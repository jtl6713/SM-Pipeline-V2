"""Harvest only Getty existing render and share its verified equivalent artifact. No launch, no paid generation, no approval or publishing."""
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
def emit(status,**kw):print("GETTY_4632="+json.dumps({"status":status,**kw}),flush=True)
def preserve(o):return {k:o.get(k) for k in PRESERVE}
def source_identity(clips):
    return len(clips)==6 and all(c.get("googleDriveFileId")==FILES[k] and c.get("durationFrames")==150 and c.get("startFrame")==150*k and c.get("src","").startswith("https://media.chicagoshining.com/studio/previews/item4/"+REQUEST+"/") for k,c in enumerate(clips))
CLAIM="bb101d7c-ba88-4ee1-9b0a-78e628244fd6"; JOB="job-20261217000422-90c3ee23-fd80229cdb7a3abc2038ce7c84bd618b"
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
    def lead():
        o=one("platform_outputs",id=TARGETS[13006][0]);c=one("studio_render_claims_4403",claim_id=CLAIM)
        need(o["airtable_record_id"]==TARGETS[13006][1] and o["content_item_id"]==PID and o["content_profile_id"]==PROFILE
             and o["thumbnail_url"]==proof["cover_url"] and o["error_messages"].get("Voiceover_URL")==VOD
             and c["output_id"]==o["id"] and c["group_key"]==GROUP and c["job_id"]==JOB and c["status_url"]==STATUS
             and o["remotion_job_id"]==JOB and exact_timeline(o),"lead_identity")
        return o,c
    # Observe only the one admitted job. R5 is invoked only on a confirmed
    # completed provider response and unchanged canonical claim; no R4 here.
    end=time.monotonic()+90
    while True:
        o,c=lead()
        if c["state"]=="settled":
            need(c["terminal_proof"]["status"]=="completed" and o["render_status"]=="Rendered","lead_not_completed")
            break
        need(c["state"]=="attached" and o["render_status"]=="Rendering" and o["output_status"]=="In Production" and no_authority(o) and not o["final_file_url"],"lead_fence")
        status=get(STATUS)
        route=_classify_status(status);payload=_status_payload(status)
        need(payload.get("jobId")==JOB,"provider_identity")
        emit("lead_observed",output=13006,route=route)
        if route=="complete":
            health();fresh,cl=lead();need(fresh==o and cl==c,"lead_changed_before_harvest")
            row=client.get_record(PLATFORM_OUTPUTS_TABLE, o["airtable_record_id"])
            marker=claim_marker(row)
            need(marker and marker.get("claim_id")==CLAIM and marker.get("job_id")==JOB,"lead_claim_marker")
            result=process_one_output(client,row)
            after,cl=lead()
            if cl["state"]=="settled" and after["render_status"]=="Rendered":
                emit("lead_harvested",output=13006);break
            need(result.get("reason")=="r5_harvest_capacity_deferred","lead_harvest_unconfirmed")
        elif route!="pending":
            # Exact status classification can differ by current renderer;
            # all non-completed states are observed, never re-launched.
            need(route not in ("failed","fail","error"),"lead_terminal_failure")
        need(time.monotonic()<end,"lead_pending_no_replay");time.sleep(8)
    o,c=lead();need(c["state"]=="settled" and c["terminal_proof"]["status"]=="completed"
         and o["output_status"] in ("Ready for Review","Approved for Publishing") and o["final_file_storage_status"]=="Uploaded"
         and o["studio_preview_url"] and o["final_file_url"],"lead_handoff")
    # Independent Quality Agent check is required here as a second proof.
    end=time.monotonic()+90
    while (c.get("qa_receipt") or {}).get("status")!="technical_verified":
        need(time.monotonic()<end,"lead_qa_pending");time.sleep(6);o,c=lead()
    qa=c["qa_receipt"];artifact=c["terminal_proof"]["artifact"]
    need(qa["job_id"]==JOB and qa["claim_id"]==CLAIM and qa["sha256"]==artifact["sha256"] and qa["size_bytes"]==artifact["size_bytes"] and qa["preview_bytes_verified"] is True
         and qa["publishing_authorized"] is False and qa["creative_approval"] is False,"lead_qa_unverified")
    emit("lead_verified",output=13006,sha256=qa["sha256"],size_bytes=qa["size_bytes"])
    with g.exact_preparation_slot(wait_seconds=90) as owned:
        for n,(oid,rid,platform,kind) in TARGETS.items():
            if n==13006:continue
            owned();health();o,c=lead();target=one("platform_outputs",id=oid)
            need(target["airtable_record_id"]==rid and target["platform"]==platform and target["studio_output_type"]==kind
                 and target["content_item_id"]==PID and target["content_profile_id"]==PROFILE,"target_identity")
            if target["render_status"]=="Rendered" and target["final_file_url"]:
                emit("already_delivered",output=n);continue
            if target["remotion_job_id"] or rows("studio_render_claims_4403",output_id=oid):
                emit("already_owned",output=n);continue
            if target["output_status"]!="In Production" or target["render_status"] not in ("Ready for Render","Waiting in Render Queue") or not no_authority(target):
                emit("target_fenced",output=n);continue
            need(target["thumbnail_url"]==proof["cover_url"] and target["error_messages"].get("Voiceover_URL")==VOD
                 and target["error_messages"].get("Music_URL")==MUSIC and exact_timeline(target)
                 and [(x["src"],x["startFrame"],x["durationFrames"]) for x in target["render_clip_list"]]==[(x["src"],x["startFrame"],x["durationFrames"]) for x in o["render_clip_list"]],"exact_target_media")
            src=client.get_record(PLATFORM_OUTPUTS_TABLE,o["airtable_record_id"])
            dst=client.get_record(PLATFORM_OUTPUTS_TABLE,rid)
            plan=build_shared_render_plan([src,dst])
            if _group(src)!=GROUP or _group(dst)!=GROUP or plan.get(rid,{}).get("canonical_id")!=src["id"]:
                emit("not_shared_equivalent",output=n);continue
            owned();need(one("platform_outputs",id=oid)==target,"target_drift")
            result=propagate_render_result(client,src,[rid])
            after=one("platform_outputs",id=oid)
            if result==[rid]:
                receipt=after["error_messages"].get("Studio_Shared_Render_Receipt_4403") or {}
                need(after["output_status"]=="Ready for Review" and after["render_status"]=="Rendered"
                     and after["final_file_url"]==o["final_file_url"] and after["studio_preview_url"]==o["studio_preview_url"]
                     and publication(after)==publication(target) and receipt.get("source_claim_id")==CLAIM and receipt.get("sha256")==qa["sha256"]
                     and receipt.get("publishing_authorized") is False,"shared_readback")
                emit("shared_delivery",output=n)
            else:emit("share_unconfirmed_no_replay",output=n)
def selftest():
    clips=[{"googleDriveFileId":f,"durationFrames":150,"startFrame":k*150} for k,f in enumerate(FILES)]
    assert exact_timeline({"render_clip_list":clips,"render_total_frames":900})
    assert not exact_timeline({"render_clip_list":clips[::-1],"render_total_frames":900})
    assert not exact_timeline({"render_clip_list":clips,"render_total_frames":899})
    assert no_authority({"do_not_publish":False})
    assert not no_authority({"do_not_publish":True})
    assert not no_authority({"do_not_publish":False,"production_approved_at":"now"})
    print("GETTY_SHARED_FIXTURE_PASS")
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-zA-Z0-9_]+",str(exc)) else type(exc).__name__
            print("GETTY_BLOCKED="+reason,flush=True);sys.exit(1)
