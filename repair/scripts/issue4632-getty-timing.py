"""Run exact ordinary T1 then R4 for four Getty outputs with committed editorial audit. No rebind, no paid generation, no publishing."""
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
    from t1.processor import process_one as t1
    from r4.processor import process_one as r4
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
    def binding(o,prior,audit):
        proof=audit["evidence"]
        return (o["content_item_id"]==PID and o["content_profile_id"]==PROFILE and o["output_status"]=="In Production"
                and o["render_status"]=="Ready for Render" and o["do_not_publish"] is False and o["auto_publish_enabled"] is not True
                and o["publish_status"] in (None,"","Not Ready") and o["review_status"] in (None,"","Pending Review")
                and not any(o.get(k) for k in ("scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_hold_reason","publish_hold_source","test_run_id","final_file_url","studio_preview_url","remotion_job_id","remotion_props"))
                and o["thumbnail_url"]==proof["cover_url"] and o["error_messages"].get("Voiceover_URL")==VOD
                and o["error_messages"].get("Studio_4632_Getty_Editorial_Receipt")==proof
                and o["error_messages"].get("Music_URL")==MUSIC
                and all(o.get(k)==prior.get(k) for k in PRESERVE if k not in ("render_clip_list",))
                and not rows("studio_render_claims_4403",output_id=o["id"]) and not rows("studio_r5_final_artifact_reservations",output_id=o["id"]))
    def timeline_ok(o):
        clips=o["render_clip_list"];start=0
        if len(clips)!=6 or o["render_total_frames"]!=900:return False
        for k,c in enumerate(clips):
            if c.get("googleDriveFileId")!=FILES[k] or c.get("startFrame")!=start or c.get("durationFrames",0)<=0:return False
            start+=c["durationFrames"]
        return start==900 and o["error_messages"].get("Timing_Status") in ("Ready","Skipped")
    health()
    audit=one("studio_4632_getty_editorial_audit",parent_id=PID)
    proof=audit["evidence"]
    need(proof["cover_sha256"]=="d4f6adaed697acb70346aa20f0d8ecfc7b126187a886ad7731a9da3910d3fc7d"
         and proof["audio_sha256"]==SHA and proof["paid_synthesis"] is False and proof["paid_image_generation"] is False,"original_binding")
    need(get(proof["cover_url"],raw=True) and sha(get(proof["cover_url"],raw=True))==proof["cover_sha256"],"cover_readback")
    r=one("production_requests",id=REQID)
    need(r==audit["previous_request"],"original_provider_job_changed")
    music=one("media_assets",airtable_record_id="recGi7dAEYQpjJE1Y")
    need(music["active"] is True and music["do_not_use"] is False and music["asset_status"]=="Available" and music["metadata"]["rights_status"]=="Owned" and music["metadata"]["google_drive_url"]==MUSIC,"music_identity")
    drive=GoogleDriveClient()
    audio,_=drive.download_file("1C1TXynRXZHvVro0YiA6pazh9ceMMUBZI")
    duration=probe_audio_duration_bytes(audio)
    need(duration and duration>=30.05,"music_too_short")
    emit("timing_preflight",outputs=list(TARGETS),music_seconds=round(duration,3))
    # No replay of T1: only an untouched missing timing status; existing ready
    # timing is recovered only when its original exact source/timeline pass.
    with g.exact_preparation_slot(wait_seconds=90) as owned:
        for n,(oid,rid,platform,kind) in TARGETS.items():
            owned();health();o=one("platform_outputs",id=oid);prior=audit["previous_outputs"][str(n)]
            if o["remotion_job_id"] or o["output_status"]=="Ready for Review":
                emit("ordinary_owned",output=n);continue
            need(o["airtable_record_id"]==rid and o["platform"]==platform and o["studio_output_type"]==kind and binding(o,prior,audit),"output_fence")
            status=o["error_messages"].get("Timing_Status")
            if status in ("Ready","Skipped"):
                need(timeline_ok(o),"existing_timeline_mismatch")
            else:
                need(not status and source_identity(o["render_clip_list"]),"timing_already_attempted_or_source_changed")
                preview=t1(output_record_id=rid,dry_run=True)
                request=preview.get("timing_request") or {}
                need(preview.get("dry_run") is True and request.get("music_duration_seconds")==30 and request.get("clip_count")==6 and request.get("music_start_seconds")==0,"timing_preflight")
                owned();need(one("platform_outputs",id=oid)==o,"timing_drift")
                result=t1(output_record_id=rid)
                after=one("platform_outputs",id=oid)
                need(result.get("processed") is True and binding(after,prior,audit) and timeline_ok(after),"timing_readback_failed")
            emit("timed",output=n)
        for n,(oid,rid,_,_) in TARGETS.items():
            owned();health();o=one("platform_outputs",id=oid);prior=audit["previous_outputs"][str(n)]
            if o["remotion_job_id"] or o["output_status"]=="Ready for Review":
                emit("ordinary_owned",output=n);continue
            need(binding(o,prior,audit) and timeline_ok(o),"prelaunch_fence")
            result=r4(output_record_id=rid)
            after=one("platform_outputs",id=oid)
            if result.get("processed") is True and after["render_status"]=="Rendering" and after["remotion_job_id"]:
                emit("render_attached",output=n,job_id=after["remotion_job_id"])
            else:emit("ordinary_deferred",output=n,reason=str(result.get("reason","unknown"))[:80])
    need(one("production_requests",id=REQID)==r,"original_provider_job_changed")
def selftest():
    good=[{"googleDriveFileId":f,"durationFrames":150,"startFrame":k*150,"src":"https://media.chicagoshining.com/studio/previews/item4/"+REQUEST+"/test.jpg"} for k,f in enumerate(FILES)]
    assert source_identity(good)
    assert not source_identity(good[::-1])
    assert not source_identity(good[:-1])
    print("GETTY_TIMING_FIXTURE_PASS")
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-zA-Z0-9_]+",str(exc)) else type(exc).__name__
            print("GETTY_BLOCKED="+reason,flush=True);sys.exit(1)
