import copy

import pytest

from studio_produce.context import committed_fanout_ready, read_committed_fanout
from studio_produce.steps import StepWait, step_stamp, step_render


REQUEST = "rec12345678901234"
PARENT = "rec12345678901235"
DESTINATIONS = [
    ("Facebook", "Reel"), ("Instagram", "Reel"), ("TikTok", "Video Draft"),
    ("YouTube", "Short"), ("Facebook", "Story"), ("Instagram", "Story"),
]


def snapshot():
    outputs = [
        {"id": f"po-{i}", "airtable_record_id": f"rec{i:014d}",
         "content_item_id": "parent", "content_profile_id": "chicago",
         "platform": platform, "studio_output_type": kind}
        for i, (platform, kind) in enumerate(DESTINATIONS)
    ]
    plans = [
        {"enabled": True, "production_request_id": "request",
         "content_item_id": "parent", "platform_output_id": output["id"],
         "platform": output["platform"], "output_type": output["studio_output_type"]}
        for output in outputs
    ]
    return {"id": "request", "request_status": "Promoted", "promoted_content_item_id": "parent",
            "parent": {"id": "parent", "airtable_record_id": PARENT,
                       "production_request_id": "request", "content_profile_id": "chicago",
                       "outputs": outputs}, "plans": plans}


def output_ids(row):
    return [o["airtable_record_id"] for o in row["parent"]["outputs"]]


def test_full_canonical_destination_set_only():
    row = snapshot()
    assert committed_fanout_ready(row, PARENT, output_ids(row))
    for count in (1, 2, 5):
        partial = copy.deepcopy(row)
        partial["parent"]["outputs"] = partial["parent"]["outputs"][:count]
        for plan in partial["plans"][count:]:
            plan["platform_output_id"] = None
        assert not committed_fanout_ready(partial, PARENT, output_ids(partial))


@pytest.mark.parametrize("defect", ["submitted", "wrong_parent", "wrong_profile", "duplicate",
                                    "wrong_format", "unlinked", "stale_context", "disabled"])
def test_rejects_invalid_or_stale_destination_sets(defect):
    row = snapshot()
    ids = output_ids(row)
    if defect == "submitted":
        row["request_status"] = "Submitted"
    elif defect == "wrong_parent":
        row["parent"]["production_request_id"] = "different"
    elif defect == "wrong_profile":
        row["parent"]["outputs"][0]["content_profile_id"] = "other"
    elif defect == "duplicate":
        row["plans"][1]["platform_output_id"] = row["plans"][0]["platform_output_id"]
    elif defect == "wrong_format":
        row["plans"][0]["output_type"] = "Story"
    elif defect == "unlinked":
        row["plans"][0]["platform_output_id"] = None
    elif defect == "stale_context":
        ids.pop()
    elif defect == "disabled":
        row["plans"][0]["enabled"] = False
    assert not committed_fanout_ready(row, PARENT, ids)


def test_read_is_single_bounded_native_snapshot():
    row = snapshot()
    paths = []
    request = {"id": REQUEST, "fields": {"Request_Status": "Promoted"}}
    assert read_committed_fanout(
        None, request, {"id": PARENT}, [{"id": i} for i in output_ids(row)],
        rest=lambda path: paths.append(path) or [row],
    )
    assert len(paths) == 1
    assert "plans.enabled=eq.true" in paths[0]
    assert "plans.limit=101" in paths[0]
    assert "parent.outputs.limit=101" in paths[0]


@pytest.mark.parametrize("handler", [step_stamp, step_render])
def test_submitted_finished_upload_waits_before_any_media_or_completion_work(handler):
    ctx = {"request": {"id": REQUEST, "fields": {"Request_Status": "Submitted",
           "Production_Notes": "origin=az-finished-video; ez-input=finished-video"}},
           "parent": {"id": PARENT}, "outputs": [{"id": "rec00000000000001"}]}
    with pytest.raises(StepWait, match="complete committed platform destination handoff"):
        handler(None, ctx)

def test_city_island_only_verified_retired_video_does_not_block_native_destinations():
    row = snapshot()
    rid = "773aae0c-89eb-443d-b738-19f63a05b3e3"
    cid = "8becb054-6751-40be-ac01-79015a134706"
    oid = "d9a296c4-38c9-424b-adeb-430d094005c1"
    receipt = {"schema": "studio.city-island-format-recovery.1", "request_id": rid,
               "content_id": cid, "retired_output_id": oid}
    row.update(id=rid, promoted_content_item_id=cid, publish_status={"City_Island_4522_Recovery": receipt})
    row["parent"].update(id=cid, production_request_id=rid)
    for plan in row["plans"]:
        plan.update(production_request_id=rid, content_item_id=cid)
    for output in row["parent"]["outputs"]:
        output.update(content_item_id=cid)
    ids = output_ids(row)
    retired = {"id": oid, "airtable_record_id": "recuY71cqPtUJKH4W", "output_number": 11908,
               "content_item_id": cid, "content_profile_id": "chicago", "platform": "Instagram",
               "studio_output_type": "Reel", "output_status": "Skipped", "do_not_publish": True,
               "publish_status": "Not Ready", "review_status": "Pending Review",
               "auto_publish_enabled": False, "publish_retry_eligible": False,
               "error_messages": {"Studio_4522_Retirement": receipt}}
    row["parent"]["outputs"].append(retired)
    assert committed_fanout_ready(row, PARENT, ids)
    for change in ({"id": "other"}, {"do_not_publish": False}, {"publish_retry_eligible": True},
                   {"platform_publish_response": {}}, {"remotion_job_id": "job"}, {"error_messages": {}}):
        invalid = copy.deepcopy(row)
        invalid["parent"]["outputs"][-1].update(change)
        assert not committed_fanout_ready(invalid, PARENT, ids)
    assert not committed_fanout_ready(row, PARENT, ids + ["recuY71cqPtUJKH4W"])


def retired_family():
    """Little Tokyo Afternoon: four posts retired, two Stories still wanted."""
    row = snapshot()
    for output in row["parent"]["outputs"][:4]:
        output["output_status"] = "Skipped"
    row["plans"] = row["plans"][4:]
    return row


def test_retired_posts_do_not_block_the_rest_of_the_set():
    row, gone = retired_family(), set()
    ids = output_ids(row)
    assert committed_fanout_ready(row, PARENT, ids, gone)
    assert gone == set(ids[:4])
    # A post that is missing its plan but was not retired still blocks.
    row["parent"]["outputs"][0]["output_status"] = "In Production"
    assert not committed_fanout_ready(row, PARENT, ids)
    # A retired post that is still planned is not dropped.
    row = snapshot()
    row["parent"]["outputs"][0]["output_status"] = "Skipped"
    gone = set()
    assert committed_fanout_ready(row, PARENT, output_ids(row), gone) and not gone


def test_later_steps_only_see_wanted_posts(monkeypatch):
    from studio_produce import steps
    ids = output_ids(snapshot())
    monkeypatch.setattr(steps, "requires_committed_fanout", lambda _: True)

    def ready(*_args, retired=None):
        retired.update(ids[:4])
        return True
    monkeypatch.setattr(steps, "read_committed_fanout", ready)
    ctx = {"request": {}, "parent": {}, "outputs": [{"id": i} for i in ids]}
    steps._require_committed_destinations(object(), ctx)
    assert [row["id"] for row in ctx["outputs"]] == ids[4:]
