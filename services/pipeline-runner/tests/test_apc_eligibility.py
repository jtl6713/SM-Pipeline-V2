from datetime import timedelta

from apc.ap2c import _pending_max_attempts
from apc.ap4c import _expired_media_error, _expired_media_park
from apc.assets import list_child_slides, list_final_slides, public_asset_url, r2_object_key, saved_public_url, source_image_url
from apc.common import expected_child_count, is_due, publish_caption, reconcile_caption
from carousel.timeutil import iso_utc, utc_now
from apc.eligibility import (
    ap0c_eligibility_reason,
    ap1c_eligibility_reason,
    ap2c_eligibility_reason,
    ap3c_eligibility_reason,
    ap3p_eligibility_reason,
    ap4c_eligibility_reason,
    ap4r_eligibility_reason,
    ap5c_eligibility_reason,
)
from stages.registry import STAGE_NAMES, is_implemented


def _record(**fields):
    return {"id": "recABCDEFGHIJKLMN", "fields": fields}


def test_instagram_carousel_stages_are_registered():
    for name in ("ap0c", "ap1c", "ap2c", "ap3c", "ap3p", "ap4c", "ap4r", "ap5c"):
        assert name in STAGE_NAMES
        assert is_implemented(name)


def test_ap0c_gates():
    ready = _record(
        Platform="Instagram",
        Platform_Output_Type="Instagram Carousel",
        Output_Status="Approved for Publishing",
        Publish_Status="Ready to Publish",
        Publish_Method="Automated",
        Auto_Publish_Enabled=True,
        IG_Carousel_Status="Ready for Asset Prep",
    )
    assert ap0c_eligibility_reason(ready) is None
    assert ap0c_eligibility_reason(_record(Platform="Facebook", Platform_Output_Type="Instagram Carousel", Output_Status="Approved for Publishing", Publish_Status="Ready to Publish", Publish_Method="Automated", Auto_Publish_Enabled=True, IG_Carousel_Status="Ready for Asset Prep")) == "not_instagram"
    assert ap0c_eligibility_reason(_record(**{**ready["fields"], "Do_Not_Publish": True})) == "do_not_publish"
    assert ap0c_eligibility_reason(_record(**{**ready["fields"], "Platform_Post_ID": "123"})) == "already_published"
    retry = _record(**{**ready["fields"], "IG_Carousel_Status": "Retry Pending", "Publish_Retry_Eligible": True})
    assert ap0c_eligibility_reason(retry) is None
    assert ap0c_eligibility_reason(_record(**{**ready["fields"], "IG_Carousel_Status": "Assets Ready"})) == "carousel_not_ready_for_assets"


def test_later_stage_gates():
    assert ap1c_eligibility_reason(_record(IG_Carousel_Status="Assets Ready", Publish_Method="Automated", Auto_Publish_Enabled=True)) is None
    assert ap1c_eligibility_reason(_record(IG_Carousel_Status="Ready for Asset Prep", Publish_Method="Automated", Auto_Publish_Enabled=True)) == "carousel_assets_not_ready"
    ap1_future = iso_utc(utc_now() + timedelta(minutes=30))
    assert ap1c_eligibility_reason(_record(
        IG_Carousel_Status="Assets Ready",
        Publish_Method="Automated",
        Auto_Publish_Enabled=True,
        IG_Carousel_Next_Retry_At=ap1_future,
    )) == "not_due"
    assert ap2c_eligibility_reason(_record(IG_Carousel_Status="Children Processing")) is None
    assert ap2c_eligibility_reason(_record(IG_Carousel_Status="Children Processing", IG_Carousel_Due_Now=0)) is None
    future = iso_utc(utc_now() + timedelta(minutes=10))
    assert ap2c_eligibility_reason(_record(IG_Carousel_Status="Children Processing", IG_Carousel_Next_Retry_At=future)) == "not_due"
    assert ap3c_eligibility_reason(_record(IG_Carousel_Status="Children Ready", IG_Carousel_All_Children_Ready=1)) is None
    assert ap3c_eligibility_reason(_record(IG_Carousel_Status="Children Ready", IG_Carousel_Parent_Container_ID="1")) == "parent_already_created"
    assert ap3p_eligibility_reason(_record(IG_Carousel_Status="Parent Processing", IG_Carousel_Parent_Container_ID="1")) is None
    assert ap4c_eligibility_reason(_record(IG_Carousel_Status="Parent Ready", IG_Carousel_Parent_Container_ID="1")) is None
    future_sched = iso_utc(utc_now() + timedelta(hours=2))
    past_sched = iso_utc(utc_now() - timedelta(minutes=5))
    assert ap4c_eligibility_reason(_record(IG_Carousel_Status="Parent Ready", IG_Carousel_Parent_Container_ID="1", Scheduled_Post_Date=future_sched)) == "schedule_hold"
    assert ap4c_eligibility_reason(_record(IG_Carousel_Status="Parent Ready", IG_Carousel_Parent_Container_ID="1", Scheduled_Post_Date=past_sched)) is None
    assert ap4c_eligibility_reason(_record(IG_Carousel_Status="Parent Ready", IG_Carousel_Parent_Container_ID="1"), replace_transaction_id="txn") == "replace_address_mismatch"
    assert ap4r_eligibility_reason(_record(IG_Carousel_Status="Publishing", IG_Carousel_Error_Stage="AP4C Parent Publishing")) is None
    assert ap4r_eligibility_reason(_record(IG_Carousel_Status="Publishing", IG_Carousel_Published_Media_ID="1", IG_Carousel_Error_Stage="AP4C Parent Publishing")) == "already_has_published_media"
    assert ap5c_eligibility_reason(_record(IG_Carousel_Status="Publishing", IG_Carousel_Published_Media_ID="1")) is None
    assert ap5c_eligibility_reason(_record(IG_Carousel_Status="Publishing", IG_Carousel_Published_Media_ID="1", Platform_Post_URL="https://instagram.com/p/x/")) == "already_finalized"


def test_is_due_ignores_stale_due_now_formula():
    now = iso_utc()
    future = iso_utc(utc_now() + timedelta(minutes=10))
    past = iso_utc(utc_now() - timedelta(minutes=10))
    assert is_due(_record(IG_Carousel_Due_Now=0)) is True
    assert is_due(_record(IG_Carousel_Due_Now=0, IG_Carousel_Next_Retry_At=now)) is True
    assert is_due(_record(IG_Carousel_Due_Now=0, IG_Carousel_Next_Retry_At=past)) is True
    assert is_due(_record(IG_Carousel_Due_Now=0, IG_Carousel_Next_Retry_At=future)) is False
    assert is_due(_record(IG_Carousel_Due_Now=1, IG_Carousel_Next_Retry_At=future)) is False


def test_asset_and_caption_helpers():
    slide = {"fields": {"Current Image URL": "https://media.chicagoshining.com/lettered/a.jpg", "Current Order": 3}}
    assert source_image_url(slide) == "https://media.chicagoshining.com/lettered/a.jpg"
    assert source_image_url({"fields": {"Asset_4x5_Public_URL": "https://cdn/b.jpg"}}) == "https://cdn/b.jpg"
    assert source_image_url({"fields": {"IG_Public_Asset_URL": "https://cdn/lettered/c.jpg"}}) == "https://cdn/lettered/c.jpg"
    assert source_image_url({"fields": {"IG_Public_Asset_URL": "https://cdn/plain.jpg"}}) == ""
    assert source_image_url({
        "fields": {
            "Current Image URL": "https://media.chicagoshining.com/catalog/raw.jpg",
            "Watermarked Image URL": "https://media.chicagoshining.com/studio/previews/watermarked/recX/0.jpg",
        }
    }) == "https://media.chicagoshining.com/studio/previews/watermarked/recX/0.jpg"
    key = r2_object_key("ig-carousel", 224, slide)
    assert key == "ig-carousel/output-224/slide-03.jpg"
    assert public_asset_url(key) == "https://media.chicagoshining.com/ig-carousel/output-224/slide-03.jpg"
    assert saved_public_url("https://x/lettered/a.jpg", "https://generated") == "https://x/lettered/a.jpg"
    assert saved_public_url("https://x/watermarked/a.jpg", "https://generated") == "https://x/watermarked/a.jpg"
    assert saved_public_url("https://x/plain.jpg", "https://generated") == "https://generated"
    assert publish_caption(_record(Output_Caption="Hello", Output_Hashtags="#Chicago")) == "Hello\n\n#Chicago"
    assert publish_caption(_record(Output_Caption="Hello")) == "Hello"
    assert publish_caption(_record(Output_Caption="Hello\n\n#Chicago #Loop", Output_Hashtags="#Chicago #Loop")) == "Hello\n\n#Chicago #Loop"
    assert publish_caption(_record(Output_Caption="Hello #Chicago", Output_Hashtags="#Loop")) == "Hello #Chicago\n\n#Loop"
    assert reconcile_caption(_record(Output_Caption="Hello", Output_Hashtags="#Chicago")) == "Hello\n\n#Chicago"
    assert expected_child_count(_record(IG_Carousel_Child_Count=3), 3) == 3
    assert expected_child_count(_record(), 4) == 4
    assert expected_child_count(_record(IG_Carousel_Child_Count=12), 12) == 10
    assert expected_child_count(_record(Image_Count=20), 20) == 10


def test_ap4c_expired_media_restarts_container_chain():
    payload = {
        "error": {
            "message": "Timeout",
            "code": -2,
            "error_subcode": 2207020,
            "error_user_title": "Expired Media",
            "error_user_msg": "The media you are trying to access has expired. Please try to upload again.",
        }
    }
    assert _expired_media_error(payload) is True
    assert _expired_media_error({"error": {"message": "Temporary error"}}) is False

    reset = _expired_media_park(_record(IG_Carousel_Retry_Count=4), "AP4C media_publish failed", payload)
    assert reset["IG_Carousel_Status"] == "Retry Pending"
    assert reset["Publish_Retry_Eligible"] is False
    assert reset["Publish_Next_Retry_At"] is None
    assert reset["IG_Carousel_Next_Retry_At"] is None
    assert reset["IG_Carousel_Retry_Count"] == 5
    assert "RECONCILIATION-REQUIRED" in reset["IG_Carousel_Error_Message"]
    assert "2207020" in reset["IG_Carousel_Publish_Response_JSON"]
    preserved = {"IG_Carousel_Parent_Container_ID", "IG_Carousel_Parent_Created_At",
                 "IG_Carousel_Parent_Poll_Attempt_Count", "IG_Carousel_Children_Ready_Count",
                 "IG_Carousel_Parent_Status", "IG_Carousel_Parent_Last_Checked_At",
                 "IG_Carousel_Publish_Attempt_Count", "IG_Carousel_Parent_Response_JSON",
                 "Scheduled_Post_Date", "Auto_Publish_Enabled", "Do_Not_Publish",
                 "Review_Status", "Output_Status"}
    assert not preserved.intersection(reset)
    parked = _record(Platform="Instagram", Platform_Output_Type="Instagram Carousel",
                     Output_Status="Approved for Publishing", Review_Status="Approved",
                     Publish_Status="Ready to Publish", Publish_Method="Automated",
                     Auto_Publish_Enabled=True, IG_Carousel_Parent_Container_ID="123456789",
                     **reset)
    for gate in (ap0c_eligibility_reason, ap1c_eligibility_reason, ap2c_eligibility_reason,
                 ap3c_eligibility_reason, ap3p_eligibility_reason, ap4c_eligibility_reason,
                 ap4r_eligibility_reason, ap5c_eligibility_reason):
        assert gate(parked) is not None


def test_ap1c_preserves_existing_children_and_backs_off_rate_limit():
    from pathlib import Path

    source = (Path(__file__).resolve().parents[1] / "apc" / "ap1c.py").read_text(encoding="utf-8")
    assert "retained_child_ids.append(existing_id)" in source
    assert "retained_child_ids.append(child_id)" in source
    assert "created_count = len(set(retained_child_ids))" in source
    assert "AP1C_RATE_LIMIT_RETRY_MINUTES = 30" in source
    assert '"too many actions" in text' in source
    assert "recreating already-good children caused" in source
    assert "NYC 1298" in source


class _FakeSlideClient:
    def __init__(self, rows):
        self.rows = rows
        self.max_records_seen = []

    def list_records(self, _table, *, formula=None, view=None, max_records=None):
        self.max_records_seen.append(max_records)
        return list(self.rows[:max_records])


def test_ap2c_orders_all_linked_children_before_graph_clamp():
    # Reproduce NYC Output 1298: an overflow slide can arrive before a required
    # first-10 slide unless we fetch beyond 10, sort, and then clamp.
    rows = [
        _record(**{"Current Order": 11, "Slide Number": 11, "IG_Child_Container_ID": "child-11"}),
        *[
            _record(**{
                "Current Order": order,
                "Slide Number": order,
                "IG_Child_Container_ID": f"child-{order}",
            })
            for order in range(1, 11)
        ],
    ]
    client = _FakeSlideClient(rows)
    selected = list_child_slides(client, "1298")
    assert client.max_records_seen[0] >= 11
    assert [row["fields"]["Current Order"] for row in selected] == list(range(1, 11))


def test_ap2c_timeout_counts_only_unfinished_required_children():
    slides = [
        _record(IG_Child_Container_Status="FINISHED", IG_Child_Container_Attempt_Count=18),
        _record(IG_Child_Container_Status="FINISHED", IG_Child_Container_Attempt_Count=18),
        _record(IG_Child_Container_Status="IN_PROGRESS", IG_Child_Container_Attempt_Count=15),
    ]
    assert _pending_max_attempts(slides) == 15
    assert _pending_max_attempts([
        _record(IG_Child_Container_Status="FINISHED", IG_Child_Container_Attempt_Count=18),
    ]) == 0


def test_ap1c_orders_final_slides_before_graph_clamp():
    rows = [
        _record(**{"Current Order": 11, "Slide Number": 11}),
        *[_record(**{"Current Order": order, "Slide Number": order}) for order in range(1, 11)],
    ]
    client = _FakeSlideClient(rows)
    selected = list_final_slides(client, "1298")
    assert client.max_records_seen[0] >= 11
    assert [row["fields"]["Current Order"] for row in selected] == list(range(1, 11))


def test_ap1c_doubled_slide_mismatch_is_fenced_not_replayed_forever():
    from apc.ap1c import _reset_parent

    class CapturingClient:
        def __init__(self):
            self.last = None

        def update_record(self, table, record_id, fields, *, typecast=False):
            self.last = dict(fields)

    fake = CapturingClient()
    output = _record(IG_Carousel_Retry_Count=31)
    _reset_parent(
        fake, output,
        "QA-IG-AP1C-DUPLICATE-SLIDE-SETS: final view 8, public-ready 8, expected 4",
        park_for_quality=True,
    )
    fields = fake.last
    assert fields["IG_Carousel_Status"] == "Retry Pending"
    assert fields["Publish_Retry_Eligible"] is False
    assert fields["Publish_Next_Retry_At"] is None
    assert fields["IG_Carousel_Next_Retry_At"] is None
    assert fields["IG_Carousel_Retry_Count"] == 32
    assert "QA-IG-AP1C-RETRY-FENCED" in fields["IG_Carousel_Error_Message"]


def test_ap1c_transient_retry_is_bounded_and_not_a_new_publication():
    from apc.ap1c import _reset_parent

    class CapturingClient:
        last = None

        def update_record(self, table, record_id, fields, *, typecast=False):
            self.last = dict(fields)

    fake = CapturingClient()
    _reset_parent(fake, _record(IG_Carousel_Retry_Count=0), "Temporary network error")
    assert fake.last["IG_Carousel_Status"] == "Assets Ready"
    assert fake.last["Publish_Retry_Eligible"] is True
    assert fake.last["IG_Carousel_Retry_Count"] == 1
    _reset_parent(fake, _record(IG_Carousel_Retry_Count=4), "Temporary network error")
    assert fake.last["IG_Carousel_Status"] == "Retry Pending"
    assert fake.last["Publish_Retry_Eligible"] is False


def test_ap3c_ambiguous_parent_outcome_never_recreates_unverified_container():
    from apc.ap3c import ap3c_requires_reconciliation

    assert ap3c_requires_reconciliation(
        500, {"error": {"code": 2, "is_transient": True}}, 1,
    ) is True
    assert ap3c_requires_reconciliation(0, {}, 1) is True
    assert ap3c_requires_reconciliation(
        400, {"error": {"error_subcode": 2207020}}, 1,
    ) is True
    assert ap3c_requires_reconciliation(429, {}, 1) is False
    assert ap3c_requires_reconciliation(429, {}, 5) is True
    assert ap3c_requires_reconciliation(400, {}, 1) is True


def test_ap1c_rebuilds_finished_children_only_after_confirmed_ap4c_parent_expiration():
    from apc.ap1c import _requires_fresh_children_after_expired_parent
    expired = _record(
        IG_Carousel_Error_Stage="AP4C Parent Publishing",
        IG_Carousel_Error_Message=(
            "AP4C media_publish failed. Instagram reported expired media; "
            "AP1C will recreate fresh child containers."
        ),
        IG_Carousel_Parent_Container_ID="",
    )
    assert _requires_fresh_children_after_expired_parent(expired) is True
    assert _requires_fresh_children_after_expired_parent(_record(
        **{**expired["fields"], "Platform_Post_ID": "media123"}
    )) is False
    assert _requires_fresh_children_after_expired_parent(_record(
        **{**expired["fields"], "IG_Carousel_Parent_Container_ID": "parent123"}
    )) is False
    assert _requires_fresh_children_after_expired_parent(_record(
        **{**expired["fields"], "IG_Carousel_Error_Stage": "AP3C Parent Creation"}
    )) is False
    assert _requires_fresh_children_after_expired_parent(_record(
        **{**expired["fields"], "IG_Carousel_Error_Message": "HTTP500 transient"}
    )) is False


def test_ap1c_do_not_reuse_finished_children_after_ap4c_expiry_source():
    from pathlib import Path
    source=(Path(__file__).resolve().parents[1] / "apc" / "ap1c.py").read_text(encoding="utf-8")
    assert "and not force_fresh_children" in source
    assert 'force_fresh_children = _requires_fresh_children_after_expired_parent(output)' in source
    assert '"recovered_expired_parent_children": force_fresh_children' in source


def test_3159_terminal_carousel_poll_is_parked_without_erasing_identity():
    # Regression of the actual mutation dictionaries, not a mock provider call.
    import ast
    from pathlib import Path
    root = Path(__file__).resolve().parents[1] / "apc"
    for name, expected in (("ap2c.py", 2), ("ap3p.py", 1)):
        tree = ast.parse((root / name).read_text(encoding="utf-8"))
        patches = []
        for node in ast.walk(tree):
            if isinstance(node, ast.Dict):
                pairs = {key.value: val for key, val in zip(node.keys, node.values) if isinstance(key, ast.Constant) and isinstance(key.value, str)}
                state = pairs.get("IG_Carousel_Status")
                if isinstance(state, ast.Name) and state.id == "STATUS_RETRY":
                    patches.append(pairs)
        assert len(patches) == expected
        for fields in patches:
            assert ast.literal_eval(fields["Publish_Retry_Eligible"]) is False
            assert ast.literal_eval(fields["Publish_Next_Retry_At"]) is None
            assert ast.literal_eval(fields["IG_Carousel_Next_Retry_At"]) is None
            assert not {"IG_Carousel_Parent_Container_ID", "IG_Carousel_Parent_Created_At", "IG_Carousel_Parent_Last_Checked_At", "IG_Carousel_Parent_Poll_Attempt_Count", "IG_Carousel_Parent_Response_JSON", "Do_Not_Publish", "Auto_Publish_Enabled", "Review_Status", "Output_Status"}.intersection(fields)
            assert "RECONCILIATION-REQUIRED" in ast.unparse(fields["IG_Carousel_Error_Message"])
    parked = _record(Platform="Instagram", Platform_Output_Type="Instagram Carousel", Output_Status="Approved for Publishing", Publish_Status="Ready to Publish", Publish_Method="Automated", Auto_Publish_Enabled=True, IG_Carousel_Status="Retry Pending", Publish_Retry_Eligible=False, IG_Carousel_Parent_Container_ID="123456789")
    for gate in (ap0c_eligibility_reason, ap1c_eligibility_reason, ap2c_eligibility_reason, ap3c_eligibility_reason, ap3p_eligibility_reason, ap4c_eligibility_reason):
        assert gate(parked) is not None
