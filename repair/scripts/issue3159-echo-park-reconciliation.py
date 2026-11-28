"""Exact incident CAS runner. Import the unchanged no-direct-write recovery probe."""
import base64
import datetime as dt
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
import requests

p=Path(__file__).with_name("issue3159-story11252-scheduled-probe.py")
spec=importlib.util.spec_from_file_location("echo_park_probe",p)
probe=importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)
from types import SimpleNamespace
TARGET,PAIR,SIBLINGS,PARENT,PROJECT,FINGERPRINT=(probe.TARGET,probe.PAIR,probe.SIBLINGS,probe.PARENT,probe.PROJECT,probe.FINGERPRINT)
require,require_receipt,receipt,target_fence=(probe.require,probe.require_receipt,probe.receipt,probe.target_fence)

# Only these two independently identified, never-approved blocked outputs.
# Archive the exact legacy values before changing the operational schedule field.
# The read-only live DO and R2 Factory audit must be fresh and complete.
LEGACY = {
    TARGET: {"uuid":"a1174675-9e19-4edb-aa75-45bafd793c6b","platform":"Instagram","date":"2026-12-21T06:16:00+00:00","revision":"2026-11-25T02:33:52.794+00:00"},
    "recfaTw6FikZZzNg5": {"uuid":"b2b76265-f655-4b8e-a923-71110afca61a","platform":"Facebook","date":"2026-12-13T06:16:00+00:00","revision":"2026-11-25T03:02:04.157+00:00"},
}
RECONCILIATION = "SM_Issue3159_Legacy_Schedule_Reconciliation"
PARENT_UUID = "665cf878-f37e-4fa1-b2e1-0b6d52b41017"
PROFILE_UUID = "aa4b857d-e588-46aa-97ba-77cdd3c25dff"
PROFILE = "recF7UAn0LkMZZrWZ"
NULL_FENCE = ("review_status","production_approved_at","studio_scheduled_at","youtube_scheduled_publish_at",
              "published_at","platform_post_url","platform_publish_response","platform_publish_response_text",
              "publish_asset_url","final_file_url","remotion_job_id","studio_preview_url","publish_next_retry_at",
              "fb_publish_status","publish_hold_reason","publish_hold_set_at")
def utc_value(v):
    return dt.datetime.fromisoformat(v.replace("Z","+00:00"))

def validate_schedule_evidence(proof, now):
    require(proof.get("schema")=="issue3159.echo-park-reconciliation-evidence.v1"
            and proof.get("read_only") is True and proof.get("production_mutations")==0
            and proof.get("factory_recent_scan_complete") is True,"schedule_evidence_contract")
    age=(now-utc_value(proof["observed_at"])).total_seconds()
    require(0<=age<=600,"schedule_evidence_expired")
    lanes=proof.get("lanes")
    require(isinstance(lanes,list) and len(lanes)==2 and
            {l.get("lane") for l in lanes}=={PROFILE+"::instagram",PROFILE+"::facebook"},"schedule_lane_identity")
    for lane in lanes:
        ident=TARGET if lane["lane"].endswith("::instagram") else "recfaTw6FikZZzNg5"
        require(lane.get("output_record_id")==ident and lane.get("output_number")==PAIR[ident]
                and lane.get("current_occupancy") is False and lane.get("active_or_waiting") is False
                and lane.get("owner_present") is False and lane.get("quarantine_present") is False
                and lane.get("waiter_count")==0 and lane.get("retention_limit_reached") is False
                and lane.get("factory_registry_present") is True and lane.get("factory_claim_present") is False
                and lane.get("factory_group_or_job_present") is False,"schedule_or_factory_evidence_conflict")
    return proof

def legacy_patch(row, ident, proof):
    spec=LEGACY[ident]
    require(row.get("id")==spec["uuid"] and row.get("airtable_record_id")==ident and row.get("output_number")==PAIR[ident]
            and row.get("content_item_id")==PARENT_UUID and row.get("content_profile_id")==PROFILE_UUID
            and row.get("platform")==spec["platform"] and row.get("studio_output_type")=="Story"
            and row.get("output_status")=="In Production" and row.get("render_status")=="Blocked"
            and row.get("render_total_frames")==300 and row.get("output_caption")=="Let the lake breathe."
            and row.get("output_hashtags") is None and row.get("do_not_publish") is False
            and row.get("auto_publish_enabled") is None and row.get("publish_retry_eligible") is True
            and row.get("publish_status")=="Ready to Publish"
            and all(row.get(k) is None for k in NULL_FENCE)
            and utc_value(row["updated_at"])==utc_value(spec["revision"])
            and utc_value(row["scheduled_post_date"])==utc_value(spec["date"]),"legacy_revision_changed")
    bag=row.get("error_messages") or {}
    require(isinstance(bag,dict) and RECONCILIATION not in bag
            and not any(re.search(r"approval|approv|publish|schedul|container|post_id|media_id|factory|attempt",k,re.I) for k in bag),
            "legacy_publication_evidence_changed")
    require(bag.get("Remotion_Error_Message")==(
        "Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt" if ident==TARGET else
        "Studio Story narration integrity guard: Story narration attempt already recorded on a sibling; reconcile before retrying paid generation"),
        "legacy_narration_error_changed")
    require_receipt(row)
    rec=receipt(row)
    require((ident==TARGET and rec.get("state")=="failed" and not rec.get("sha256")) or
            (ident!=TARGET and not rec),"legacy_narration_claim_changed")
    clip=(row.get("selected_assets") or {}).get("selected_clips")
    require(isinstance(clip,list) and len(clip)==1 and
            clip[0].get("asset_name")=="LA_Echo_Park_10738_01_Echo-Park-Lake_4x5_AIgenerated__9x16__fill-crop-v2.jpg","legacy_source_changed")
    archive={"schema":"issue3159.legacy-schedule-reconciliation.v1","output_number":PAIR[ident],
             "prior_scheduled_post_date":row["scheduled_post_date"],"prior_publish_status":row["publish_status"],
             "prior_auto_publish_enabled":row["auto_publish_enabled"],"prior_publish_retry_eligible":row["publish_retry_eligible"],
             "prior_updated_at":row["updated_at"],"evidence_observed_at":proof["observed_at"],
             "current_reservation_absent":True,"factory_claim_absent":True,"historical_reservation_absence_not_asserted":True,
             "approved":False,"publication_authorized":False,"actor":"issue3159-protected-reconciliation"}
    return {"scheduled_post_date":None,"publish_status":"Not Ready","auto_publish_enabled":False,
            "publish_retry_eligible":False,"error_messages":{**bag,RECONCILIATION:archive}}

def reconcile_legacy_pair(before, read_rows, patch_row, proof, now):
    # Both candidates are validated before the first write. CAS all identity,
    # exact revision, date and publication fences. A partial write is safe
    # (not publishable) but no resume occurs until both rows read back.
    validate_schedule_evidence(proof,now)
    patches={i:legacy_patch(before[i],i,proof) for i in PAIR}
    for ident in PAIR:
        live=read_rows()
        require(live==before if ident==TARGET else
                all(live[i]==before[i] for i in SIBLINGS|{ident}),"legacy_baseline_drift")
        row=before[ident]
        selector={"id":"eq."+row["id"],"airtable_record_id":"eq."+ident,"updated_at":"eq."+row["updated_at"],
                  "content_item_id":"eq."+PARENT_UUID,"content_profile_id":"eq."+PROFILE_UUID,
                  "scheduled_post_date":"eq."+row["scheduled_post_date"],"output_status":"eq.In Production",
                  "render_status":"eq.Blocked","publish_status":"eq.Ready to Publish","do_not_publish":"eq.false",
                  "auto_publish_enabled":"is.null","publish_retry_eligible":"eq.true",
                  **{k:"is.null" for k in NULL_FENCE}}
        changed=patch_row(selector,{**patches[ident],"updated_at":dt.datetime.now(dt.timezone.utc).isoformat()})
        require(isinstance(changed,list) and len(changed)==1 and changed[0].get("id")==row["id"],"legacy_cas_not_confirmed")
    after=read_rows()
    require(all(after[i]==before[i] for i in SIBLINGS),"legacy_sibling_changed")
    for ident in PAIR:
        target_fence(after[ident])
        require(all(after[ident].get(k)==v for k,v in patches[ident].items()),"legacy_readback_changed")
    return after


def reconcile(before,rows,job,queue_state,sb):
    encoded=os.environ.get("ISSUE3159_LA_SCHEDULE_EVIDENCE","")
    require(bool(encoded),"fresh_schedule_evidence_required")
    require(len(encoded)<=16000,"schedule_evidence_size")
    proof=json.loads(base64.b64decode(encoded,validate=True))
    require(job()["step"]=="render" and queue_state()[0]==[("paused",)],"legacy_job_changed")
    require(all(before[i]["output_status"]=="Approved for Publishing" and before[i]["review_status"]=="Approved"
                and before[i]["render_status"]=="Rendered" and before[i].get("final_file_url")
                and before[i].get("thumbnail_url") for i in SIBLINGS),"legacy_approved_siblings_changed")
    def patch_row(selector,body):
        response=requests.patch(PROJECT+"/rest/v1/platform_outputs",params=selector,
            headers={**sb,"Prefer":"return=representation"},json=body,timeout=20)
        require(response.status_code==200,"legacy_cas_http")
        return response.json()
    probe.PHASE="legacy_reconciliation"
    before=reconcile_legacy_pair(before,rows,patch_row,proof,dt.datetime.now(dt.timezone.utc))
    print("STORY3159_LEGACY_RECONCILIATION="+json.dumps({"outputs":[11252,11253],"archived_dates":True,
          "factory_claim_absent":True,"current_reservation_absent":True,"approval":False,
          "auto_publish":False,"retry":False,"siblings_unchanged":4}),flush=True)
    return before

if __name__=="__main__":
    try:
        probe.main(reconcile=reconcile)
    except Exception as exc:
        print("STORY3159_ERROR="+probe.PHASE+"_"+(str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__),flush=True)
        sys.exit(1)
