"""Three more stops that were not about capacity or photos (#5787)."""
import json

import pytest

from studio_produce import prepared_parked_recovery as prepared, processor, queue, steps

REQUEST = "rec12345678901234"
PLAN = {"items": [{"platform": "Instagram", "aspect_ratio": "4:5"}, {"platform": "YouTube", "aspect_ratio": "9:16"}]}
PHOTO = {"id": "a", "name": "Photo", "order": 1, "google_drive_file_id": "d", "media_asset_record_id": "recAAAAAAAAAAAAAA"}


class PartialUpdates:
    """Like the live client, an update answers with the written fields only."""
    def list_records(self, *a, **k):
        return []

    def update_record(self, table, rid, fields, typecast=True):
        return {"id": rid, "fields": dict(fields)}


def test_saving_photos_keeps_the_plan_so_feed_crops_are_queued():
    request = {"id": REQUEST, "fields": {"Studio_Master_Assets_JSON": json.dumps([PHOTO]),
                                         "Studio_Output_Plan_JSON": json.dumps(PLAN)}}
    after = queue.reconcile_master_authority(PartialUpdates(), REQUEST, request)
    assert json.loads(after["fields"]["Studio_Output_Plan_JSON"]) == PLAN
    assert after["fields"]["Studio_Master_Asset_Status"] == "Ready"
    assert "4:5" in queue.required_ratios(json.loads(after["fields"]["Studio_Output_Plan_JSON"]))


def family(step, held=False):
    rid, scope = next(iter(prepared.SCOPE.items()))
    row = {"id": "recCCCCCCCCCCCCCC", "fields": {"Do_Not_Publish": held}}
    client = type("C", (), {"get_record": lambda self, table, i: row})()
    return client, {"request": {"id": rid, "fields": {}}, "job": {"job_id": scope[0], "step": step}, "outputs": [row]}


@pytest.mark.parametrize("step,held,expected", [
    ("stamp", False, True), ("render", False, True), ("stamp", True, False), ("audio", False, False)])
def test_released_family_packages_normally(monkeypatch, step, held, expected):
    monkeypatch.setattr(prepared, "claremont_scoped", lambda *a: False)
    client, ctx = family(step, held)
    assert prepared.holds_lifted(client, ctx) is expected


def test_held_family_still_waits_at_packaging(monkeypatch):
    monkeypatch.setattr(prepared, "claremont_scoped", lambda *a: False)
    client, ctx = family("stamp", held=True)
    with pytest.raises(steps.PreparedRecoveryWait):
        steps.step_stamp(client, ctx)


@pytest.mark.parametrize("text,expected", [
    ("Supabase record lookup unsupported or unavailable for tbl/rec; no Airtable fallback", True),
    ("Supabase list query unsupported or unavailable for tbl; no Airtable fallback", True),
    # A write with an unknown result must still stop.
    ("Supabase update uncommitted for tbl/rec; no Airtable fallback", False),
    ("Supabase create uncommitted for tbl; no Airtable fallback", False),
])
def test_only_failed_reads_are_retried(text, expected):
    assert processor.brief_read_failure(RuntimeError(text)) is expected


def test_paid_narration_is_not_retried_by_this_rule():
    assert "audio" not in processor.RETRY_BRIEF_READ_STEPS
