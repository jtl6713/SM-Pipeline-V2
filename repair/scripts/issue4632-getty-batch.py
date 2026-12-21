"""Getty: exact YouTube existing harvest and TikTok normal governed R4/R5 batch. No paid generation, approval or publication."""
import hashlib,io,json,os,re,sys
from pathlib import Path
from datetime import datetime,timezone
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co";LOCAL="http://127.0.0.1:3350"
VERSION="2026-12-16-fb2-invalid-media-fence-975a"
PARENT="recduHSL1aE9tlFFB";PID="2ad57882-6820-4c98-9880-a72ab0caa434"
REQUEST="recvM3jIqO2vDNL1s";REQID="dbb85d81-f788-45d6-a265-39b6b2978702"
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff";VOICE="hv8WzBOrsvuSUeIQGOCM"
TEXT="On this Getty texture hunt in Los Angeles, start by tracing travertine stone lines and shadow patterns."
FILE="1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb";SHA="6bb21322a1b0dba894699bab7b68ff92c2b66b5ee41a7d46bcebd06df590c612"
VOD="https://drive.google.com/uc?id="+FILE+"&export=download"
TARGETS={13006:("526732d7-f799-43ab-b30d-56a687f4e2a0","recS59J7z6GUtSQwA","Instagram","Reel"),13024:("b77febee-0909-4ecb-89bd-ecc759bf4fcb","recM9vsDtvEGYWJ2E","TikTok","Video Draft"),13025:("91eea084-c497-40ca-9a5a-da89121daf81","rec95bnFTmNvRTK91","Facebook","Reel"),13026:("6e13f26b-b3f1-448b-9f83-7d2384df71c9","rechAFV3rhdHBTzFf","YouTube","Short")}
FILES=["1_q09ii2SSga1EqK4oyF0GRWuhsveqJEV","18lTSlBIo1oHEY2Z4gUQbdpsU-w7zMLW9","1wAS-pRUueFRnMPRzqXfKWpILO7-T_dhW","1P-2hG3-kxjQHPFWhS_6Vf66fy32GD6SJ","1JrX8BxrAzsM1MYFsqjkzNKSuXXTs3zNB","1rxf2M53gREo-24B-vc9HJi4WY6Suoxx5"]
ASSETS=["reciF2rZ7JnL6nZCV","recVvz1lf2WRSOKCk","reczkuU3wSdqSM1sv","recZSblMpcqVYmw2p","recPiwQAdqMtksDTO","recruA5O8p43P7vzE"]
MUSIC="https://drive.google.com/uc?export=download&id=1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI"
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status","review_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_asset_url","publish_retry_eligible","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source","selected_assets","render_clip_list","output_caption")
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def sha(b):return hashlib.sha256(b).hexdigest()
def emit(status,**kw):print("GETTY_BATCH_4632="+json.dumps({"status":status,**kw}),flush=True)
def preserve(o):return {k:o.get(k) for k in PRESERVE}
def source_identity(clips):
    return len(clips)==6 and all(c.get("googleDriveFileId")==FILES[k] and c.get("durationFrames")==150 and c.get("startFrame")==150*k and c.get("src","").startswith("https://media.chicagoshining.com/studio/previews/item4/"+REQUEST+"/") for k,c in enumerate(clips))
CLAIM="d4971097-b5c5-4de9-82bf-a8144c3141e9"; JOB="job-20261217003012-665b0c99-0057c6c864d2095635d8c392dc1d3c91"
STATUS="http://127.0.0.1:3333/status/"+JOB
GROUP="2ad57882-6820-4c98-9880-a72ab0caa434|e62f8b57cd025a6e6528f73743da219c9476cad50ca08936b6a7a5ffd5557e16|9:16"
def exact_timeline(row):
    clips=row.get("render_clip_list") or []
    if row.get("render_total_frames")!=900 or len(clips)!=6:return False
    start=0
    for k,c in enumerate(clips):
        if c.get("googleDriveFileId")!=FILES[k] or c.get("startFrame")!=start or c.get("durationFrames",0)<=0:return False
        start+=c["durationFrames"]
    return start==900
def publication(row):return {k:row.get(k) for k in PRESERVE if k not in ("render_clip_list","selected_assets")}
def no_authority(row):
    return row.get("do_not_publish") is False and row.get("auto_publish_enabled") is not True and row.get("review_status") in (None,"","Pending Review","Review Sent") and row.get("publish_status") in (None,"","Not Ready","Not Scheduled","Draft","Pending") and not any(row.get(k) for k in ("production_approved_at","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","publish_hold_reason","publish_hold_source","test_run_id"))
def main():
    import requests
    from PIL import Image
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_ITEMS_TABLE,PLATFORM_OUTPUTS_TABLE
    from config import PIPELINE_RUNNER_CODE_VERSION
    from studio_produce import workload_governor as g
    from studio_produce.context import load_request,load_parent,load_outputs,read_committed_fanout
    from studio_produce.timed_script import timed_script_from_request
    from studio_produce.story_voiceover import checked_voice
    from p2.narration_provenance import read_receipt,narration_identity,receipt_matches
    from p2.elevenlabs_client import resolve_content_voice_identity
    from p2.voiceover_claim import drive_voiceover_url
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    from supabase_pipeline import _rest,studio_write_source
    from render.fields import field_str
    from audio.voiceover_duration import probe_audio_duration_bytes
    from r5.processor import process_one_output, _classify_status, _status_payload
    from studio_produce.shared_render import build_shared_render_plan, propagate_render_result
    from render.concurrent_claim import _group, claim_marker

    client=AirtableClient();cfg=client._settings
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and studio_write_source(cfg)=="supabase" and g.enabled() and not g.recovery_read_only_active(),"runner_version_or_authority")
    sb={"apikey":os.environ["SUPABASE_SERVICE_ROLE_KEY"],"Authorization":"Bearer "+os.environ["SUPABASE_SERVICE_ROLE_KEY"]}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,headers=None,params=None,raw=False):
        with requests.Session() as session:
            session.trust_env=False
            res=session.get(url,headers=headers,params=params,timeout=(10,60),allow_redirects=False)
            need(res.status_code==200,"readback_http_"+str(res.status_code));return res.content if raw else res.json()
    def rows(table,**filters):
        v=get(PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":10,**{k:"eq."+val for k,val in filters.items()}})
        need(isinstance(v,list),"canonical_readback");return v
    def one(table,**filters):
        v=rows(table,**filters);need(len(v)==1,"canonical_identity");return v[0]
    def health():
        h=get(LOCAL+"/health");w=get(LOCAL+"/admin/workload",rh)
        need(h.get("ok") is True and h.get("version")==VERSION and h.get("studio_write_source")=="supabase"
             and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True
             and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False
             and h.get("airtable_activity",{}).get("any_activity") is False and w.get("ok") is True and w.get("enabled") is True
             and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False
             and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id(),"health_or_governor")
    import time
    health()
    audit=one("studio_4632_getty_editorial_audit",parent_id=PID);proof=audit["evidence"]
    need(proof["cover_sha256"]=="d4f6adaed697acb70346aa20f0d8ecfc7b126187a886ad7731a9da3910d3fc7d" and proof["audio_sha256"]==SHA
         and proof["paid_synthesis"] is False and proof["paid_image_generation"] is False,"original_binding")
    from r4.processor import process_one
    def output(n):
        oid,rid,platform,kind=TARGETS[n];r=one("platform_outputs",id=oid)
        need(r["airtable_record_id"]==rid and r["platform"]==platform and r["studio_output_type"]==kind
            and r["content_item_id"]==PID and r["content_profile_id"]==PROFILE
            and r["thumbnail_url"]==proof["cover_url"] and r["error_messages"].get("Voiceover_URL")==VOD
            and r["error_messages"].get("Music_URL")==MUSIC and exact_timeline(r)
            and r["error_messages"].get("Timing_Status")=="Ready","output_identity")
        return r
    def owner(n):
        o=output(n);claims=rows("studio_render_claims_4403",output_id=o["id"])
        need(len(claims)<=1,"claim_count")
        c=claims[0] if claims else None
        if c:
            if n==13026:need(c["claim_id"]==CLAIM and c["job_id"]==JOB,"youtube_original_claim")
            j=c["job_id"]
            need(re.fullmatch(r"job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}",j or "") and c["output_id"]==o["id"]
                 and c["group_key"]==GROUP and c["status_url"]=="http://127.0.0.1:3333/status/"+j
                 and o["remotion_job_id"]==j,"claim_identity")
        else:need(not o["remotion_job_id"] and n==13024,"missing_claim")
        return o,c
    def harvest(n,seconds):
        deadline=time.monotonic()+seconds
        while True:
            o,c=owner(n);need(c is not None,"claim_missing")
            if c["state"]=="settled":
                need(c["terminal_proof"]["status"]=="completed" and o["render_status"]=="Rendered"
                    and o["output_status"]=="Ready for Review" and o["final_file_storage_status"]=="Uploaded"
                    and o["final_file_url"] and o["studio_preview_url"],"settled_not_delivered")
                emit("delivered",output=n,job_id=c["job_id"]);return True
            need(c["state"]=="attached" and o["render_status"]=="Rendering" and o["output_status"]=="In Production"
                 and no_authority(o) and not o["final_file_url"],"attached_fence")
            status=get(c["status_url"]);route=_classify_status(status);payload=_status_payload(status)
            need(payload.get("jobId")==c["job_id"],"provider_identity")
            if route=="complete":
                health();fresh,cl=owner(n)
                if fresh!=o or cl!=c:
                    need(cl["state"]=="settled","claim_drift");continue
                row=client.get_record(PLATFORM_OUTPUTS_TABLE,o["airtable_record_id"])
                marker=claim_marker(row)
                need(marker and marker.get("claim_id")==c["claim_id"] and marker.get("job_id")==c["job_id"],"claim_marker")
                result=process_one_output(client,row)
                after,cl=owner(n)
                if cl["state"]=="settled" and after["render_status"]=="Rendered":continue
                need(result.get("reason")=="r5_harvest_capacity_deferred" and after==o and cl==c,"harvest_unconfirmed")
            elif route!="pending":
                emit("terminal_or_unknown",output=n,route=route);return False
            if time.monotonic()>=deadline:
                emit("pending",output=n);return False
            time.sleep(10)
    # Old YouTube claim was attached 00:30Z. No re-submit.
    harvest(13026,120)
    # For TikTok, re-check live ownership including active producer races.
    # Retry ONLY a proven pre-mutation admission deferral. Never replay an
    # ambiguous R4 response, a paid generation, a claim, or a committed launch.
    for attempt in range(3):
        o,c=owner(13024)
        if c:break
        need(o["output_status"]=="In Production" and o["render_status"] in ("Ready for Render","Waiting in Render Queue")
             and no_authority(o) and not o["final_file_url"] and not o["studio_preview_url"],"tiktok_fence")
        try:
            with g.exact_preparation_slot(wait_seconds=45) as owned:
                owned();health();fresh,claim=owner(13024)
                if claim:break
                need(fresh==o,"tiktok_revision_changed")
                result=process_one(output_record_id=o["airtable_record_id"])
                after,claim=owner(13024)
                if claim:break
                need(after==o and result.get("reason") in ("waiting_for_remotion_slot","render_capacity_deferred","workload_admission_deferred"),"r4_unconfirmed_no_replay")
        except g.AdmissionDeferred:
            after,claim=owner(13024)
            if claim:break
            need(after==o,"admission_drift_no_replay")
        emit("admission_deferred",output=13024,attempt=attempt+1)
        time.sleep(10)
    o,c=owner(13024)
    if c:
        emit("tiktok_owned",output=13024,job_id=c["job_id"])
        harvest(13024,240)
    else:emit("pending_admission",output=13024)
def selftest():
    clips=[{"googleDriveFileId":f,"durationFrames":150,"startFrame":k*150} for k,f in enumerate(FILES)]
    assert exact_timeline({"render_clip_list":clips,"render_total_frames":900})
    assert not exact_timeline({"render_clip_list":clips[::-1],"render_total_frames":900})
    assert not exact_timeline({"render_clip_list":clips,"render_total_frames":899})
    assert no_authority({"do_not_publish":False})
    assert not no_authority({"do_not_publish":True})
    assert not no_authority({"do_not_publish":False,"production_approved_at":"now"})
    print("GETTY_BATCH_FIXTURE_PASS")
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-zA-Z0-9_]+",str(exc)) else type(exc).__name__
            print("GETTY_BATCH_BLOCKED="+reason,flush=True);sys.exit(1)
