"""Read-only checkpoint evidence for the four #4715 targets; no stage calls or production writes."""
import json, os, re, sys
from datetime import datetime, timezone
from pathlib import Path
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
# output UUID, legacy identity, parent UUID/key, request key, job, destination, platform, kind, reservation
TARGETS={
 12942:("d99ade86-a297-4121-b365-210605340dc3","recdKKRUpLGwHs8kH","b71ec730-fa09-4709-a272-84cd2d4ae5b3","recseVMQGPX01A1J2","recHhSHLkOSAR09e4","spj-c168c0e4096c","recYepmbAVUHl8zmA","Facebook","Reel","2027-01-06T03:23:00+00:00"),
 12949:("881726aa-1047-4b67-a2eb-0207456e430d","rec9GpAjjAmLUtyzf","bc2112ab-c599-4ecd-b938-fb32d93a0415","recdpHixnIdsmc0o0","recflfnkoXRzanrIc","spj-de20a4b22fd3","recvvUM3HsIwn90ge","Facebook","Reel","2026-12-25T06:06:00+00:00"),
 12987:("e238b0f8-6c80-4450-b3bb-684ebf519917","recUhaSeUzK64B38d","2092b743-10fc-4f55-9f3a-a78fe4a25b26","recug5lfPnuDnCq3e","recgEUFaGxwxHsRs4","spj-2471d2a047ef","recj1CL3KVbDTlURy","Instagram","Reel","2026-12-30T00:33:00+00:00"),
 12988:("aae00d4c-3f5e-4a60-92ec-a0975d74156f","recIl4kFGNnRmAaOp","2092b743-10fc-4f55-9f3a-a78fe4a25b26","recug5lfPnuDnCq3e","recgEUFaGxwxHsRs4","spj-2471d2a047ef","reczzVSYDix5B8RNL","TikTok","Video Draft","2026-12-27T03:01:00+00:00"),
}
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status","review_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","production_approved_at","platform_post_url","publish_asset_url","publish_retry_eligible","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source","selected_assets","render_clip_list","output_caption")
FENCES=("Platform_Post_ID","Platform_Media_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At","YouTube_Video_ID","YouTube_Upload_ID","Publish_Attempt_Count","Studio_Publish_Dispatch_Count","Studio_Render_Review_Hold_Active","Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324","Studio_R4_Render_Claim_4403","SM_Factory_Supabase_Approval_Receipt","Studio_Story_Voiceover_Receipt_JSON","Remotion_Status_URL","Remotion_Error_Message","Timing_Status","Timing_Timeline_JSON")
def require(ok,reason):
    if not ok: raise RuntimeError(reason)
def preserve(row):
    return {k:row.get(k) for k in PRESERVE}
def instant(s):
    return datetime.fromisoformat(s.replace("Z","+00:00"))
def validate(n,o,parent,req,claims,now):
    oid,rid,pid,pk,rk,jid,dest,platform,kind,date=TARGETS[n]
    b=o.get("error_messages") or {}; s=o.get("selected_assets") or {}; prep=s.get("render_prep") or {}; job=req.get("production_job") or {}
    require((o.get("id"),o.get("airtable_record_id"),o.get("content_item_id"),o.get("platform"),o.get("studio_output_type"))==(oid,rid,pid,platform,kind) and o.get("output_number")==n and parent.get("id")==pid and parent.get("airtable_record_id")==pk and req.get("airtable_record_id")==rk and req.get("id")==parent.get("production_request_id") and req.get("promoted_content_item_id")==pid and o.get("content_profile_id")==parent.get("content_profile_id"),"identity_changed")
    require(req.get("request_status")=="Promoted" and req.get("production_notes")=="origin=autonomous" and job.get("job_id")==jid and job.get("step")=="stamp" and job.get("route")=="uploaded:photo_sequence" and job.get("detail")=="Waiting for complete committed platform destination handoff" and not job.get("paused") and not job.get("error") and all(req.get(k)=="Ready" for k in ("master_asset_status","variant_status","output_plan_status")),"producer_changed")
    require(o.get("output_status")=="In Production" and not o.get("render_status") and o.get("do_not_publish") is False and o.get("auto_publish_enabled") is not True and o.get("review_status") in (None,"") and o.get("publish_status")== (None if n==12987 else "Ready to Publish") and o.get("publish_retry_eligible")== (None if n==12987 else True),"lifecycle_fence")
    require(instant(o["scheduled_post_date"])==instant(date)>now and not any(o.get(k) for k in ("test_run_id","remotion_job_id","final_file_url","studio_preview_url","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_asset_url","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source")) and not claims,"activity_fence")
    require(all(b.get(k) in (None,"",0,False,"0","false","null") for k in FENCES),"provider_fence")
    voice=(parent.get("extras") or {}).get("Voiceover_URL")
    require(voice and b.get("Voiceover_URL")==voice and o.get("output_caption") and b.get("Asset_Selection_Status")=="Selected" and b.get("Studio_Effective_Caption_Mode")=="AI decides" and b.get("Studio_Effective_Script_Mode")=="AI decides","source_copy_or_audio_changed")
    require(s.get("authority")=="studio_owner_uploaded_exact_source" and s.get("production_request_record_id")==rk and s.get("production_request_output_record_id")==dest and s.get("platform")==platform and s.get("output_type")==kind and s.get("selection_status")=="Selected" and s.get("validation_status")=="Valid","selected_authority_changed")
    clips=o.get("render_clip_list")
    require(prep.get("validation_passed") is True and prep.get("render_status")=="Ready for Render" and prep.get("output_status")=="In Production" and prep.get("composition_id")==b.get("Composition_ID")=="ChicagoShiningPhotoSequence" and prep.get("output_filename")==b.get("Output_Filename") and prep.get("music_url")==b.get("Music_URL") and not prep.get("voiceover_url") and str(prep.get("render_total_frames"))==str(b.get("Render_Total_Frames"))=="900" and isinstance(clips,list) and len(clips)==(4 if n in (12942,12949) else 10) and json.loads(prep["render_clip_list_json"])==clips,"render_package_changed")
    require(sum(int(x["durationFrames"]) for x in clips)==900 and all(x.get("url") and int(x["durationFrames"])>0 for x in clips),"clip_timing_changed")
def selftest():
    n=12942;oid,rid,pid,pk,rk,jid,dest,platform,kind,date=TARGETS[n]
    clips=[{"url":"https://example.invalid/"+str(i),"durationFrames":225} for i in range(4)]
    b={"Voiceover_URL":"original","Asset_Selection_Status":"Selected","Studio_Effective_Caption_Mode":"AI decides","Studio_Effective_Script_Mode":"AI decides","Composition_ID":"ChicagoShiningPhotoSequence","Output_Filename":"x.mp4","Music_URL":"music","Render_Total_Frames":900}
    prep={"validation_passed":True,"render_status":"Ready for Render","output_status":"In Production","composition_id":b["Composition_ID"],"output_filename":"x.mp4","music_url":"music","render_total_frames":900,"render_clip_list_json":json.dumps(clips)}
    o={"id":oid,"airtable_record_id":rid,"content_item_id":pid,"content_profile_id":"profile","output_number":n,"platform":platform,"studio_output_type":kind,"output_status":"In Production","do_not_publish":False,"publish_status":"Ready to Publish","publish_retry_eligible":True,"scheduled_post_date":date,"output_caption":"caption","render_clip_list":clips,"error_messages":b,"selected_assets":{"authority":"studio_owner_uploaded_exact_source","production_request_record_id":rk,"production_request_output_record_id":dest,"platform":platform,"output_type":kind,"selection_status":"Selected","validation_status":"Valid","render_prep":prep}}
    p={"id":pid,"airtable_record_id":pk,"content_profile_id":"profile","production_request_id":"request","extras":{"Voiceover_URL":"original"}}
    r={"id":"request","airtable_record_id":rk,"promoted_content_item_id":pid,"request_status":"Promoted","production_notes":"origin=autonomous","production_job":{"job_id":jid,"step":"stamp","route":"uploaded:photo_sequence","detail":"Waiting for complete committed platform destination handoff"},"master_asset_status":"Ready","variant_status":"Ready","output_plan_status":"Ready"}
    now=datetime(2026,12,15,tzinfo=timezone.utc)
    validate(n,o,p,r,[],now)
    for patch in ({"do_not_publish":True},{"scheduled_post_date":"2027-01-07T03:23:00+00:00"},{"render_clip_list":[]},{"production_approved_at":"date"},{"remotion_job_id":"old"},{"error_messages":{**b,"Voiceover_URL":"different"}}):
        try:validate(n,{**o,**patch},p,r,[],now)
        except (RuntimeError,ValueError):pass
        else:raise AssertionError("unsafe fixture admitted")
    try:validate(n,o,p,r,[{"claim_id":"old"}],now)
    except RuntimeError:pass
    else:raise AssertionError("existing claim admitted")
    print("EXISTING_AUDIO_R3_4632_SELFTEST=PASS")
def main():
    import requests
    from dotenv import load_dotenv
    require((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False)
    require(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key};rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,**kw):
        with requests.Session() as session:
            session.trust_env=False
            res=session.get(url,timeout=25,allow_redirects=False,**kw);res.raise_for_status();return res.json()
    def rows(table,field,value):
        result=get(PROJECT+"/rest/v1/"+table,headers=sb,params={"select":"*","limit":2,field:"eq."+value})
        require(isinstance(result,list),"readback_unverified");return result
    def one(table,field,value):
        result=rows(table,field,value);require(len(result)==1,"canonical_identity");return result[0]
    def state(n):
        oid,_,pid,_,rk,*_=TARGETS[n]
        o=one("platform_outputs","id",oid);p=one("content_items","id",pid);r=one("production_requests","airtable_record_id",rk)
        validate(n,o,p,r,rows("studio_render_claims_4403","output_id",oid),datetime.now(timezone.utc))
        return o,p,r
    import sqlite3, time
    # Strictly read-only queue observation. Do not load the governor module
    # or mutate its persisted state just to diagnose a blocked admission.
    path=Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    require(path.is_absolute() and path.is_file(),"governor_path_unverified")
    with sqlite3.connect(path.resolve(strict=True).as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        now=time.time()
        counts=dict(db.execute("SELECT state,COUNT(*) FROM producer_jobs GROUP BY state").fetchall())
        runnable=db.execute("SELECT COUNT(*) FROM producer_jobs WHERE state='queued' AND available_at<=?",(now,)).fetchone()[0]
        next_at=db.execute("SELECT MIN(available_at) FROM producer_jobs WHERE state='queued'").fetchone()[0]
        circuit=bool(db.execute("SELECT 1 FROM governor_control WHERE name='database'").fetchone())
        scan=db.execute("SELECT next_at FROM producer_parked_scan WHERE singleton=1").fetchone()
        db.rollback()
    h=get(LOCAL+"/health")
    w=get(LOCAL+"/admin/workload",headers=rh)
    queue={"counts":counts,"runnable":runnable,"next_queued_seconds":round(next_at-now) if next_at is not None else None,
        "circuit_row":circuit,"scan_due_seconds":round(scan[0]-now) if scan else None,
        "circuit_closed":w.get("database_circuit_phase")=="closed","admission_paused":w.get("admission_paused") is True,
        "maintenance":w.get("smv1_maintenance_active") is True,"runner_healthy":h.get("ok") is True}
    print("R3_PREFLIGHT_QUEUE_4632="+json.dumps(queue,separators=(",",":")),flush=True)
    checkpoint="startup"
    try:
        checkpoint="airtable_import"
        from airtable.client import AirtableClient
        checkpoint="context_import"
        from studio_produce.context import load_request,load_parent,load_outputs,read_committed_fanout
        checkpoint="timed_script_import"
        from studio_produce.timed_script import timed_script_from_request
        checkpoint="fields_import"
        from render.fields import field_str
        checkpoint="provenance_import"
        from p2.narration_provenance import narration_identity,read_receipt,receipt_matches
        checkpoint="voice_import"
        from p2.elevenlabs_client import resolve_content_voice_identity
        checkpoint="voice_claim_import"
        from p2.voiceover_claim import drive_voiceover_url
        checkpoint="drive_import"
        from integrations.google_drive import GoogleDriveClient
        checkpoint="supabase_import"
        from supabase_pipeline import studio_write_source
        checkpoint="client_initialization"
        client=AirtableClient()
        checkpoint="canonical_authority"
        require(studio_write_source(client._settings)=="supabase","canonical_authority")
    except Exception as exc:
        print("R3_PREFLIGHT_STARTUP_4632="+json.dumps({"checkpoint":checkpoint,"error_type":type(exc).__name__,"port_is_decimal":os.getenv("PORT","3350").strip().isdigit()},separators=(",",":")),flush=True)
        raise
    print("R3_PREFLIGHT_STARTUP_4632="+json.dumps({"checkpoint":"complete","status":"pass"}),flush=True)
    for n in TARGETS:
        checkpoint="marker"
        marker=RUNNER/("issue4632-existing-audio-r3-"+str(n)+"-once.json")
        report={"output":n,"marker_present":os.path.lexists(marker)}
        try:
            checkpoint="canonical_state"
            before=state(n)
            checkpoint="load_request"
            r=load_request(client,TARGETS[n][4])
            checkpoint="load_parent"
            p=load_parent(client,r)
            checkpoint="load_family"
            family=load_outputs(client,r["id"],p)
            checkpoint="fanout"
            require(p and p.get("id")==TARGETS[n][3] and read_committed_fanout(client,r,p,family),"fanout_unverified")
            checkpoint="voice_identity"
            profile,voice=resolve_content_voice_identity(p,client=client)
            checkpoint="narration_receipt"
            fid=field_str(p,"Voiceover_Google_Drive_File_ID")
            receipt=read_receipt(field_str(p,"Voiceover_Normalization_Details"))
            identity=narration_identity(p["id"],profile,voice,field_str(p,"Voiceover_Script"),timed_script_from_request(r))
            checkpoint="drive_metadata"
            drive=GoogleDriveClient();meta=drive.get_file(fid)
            require(not meta.get("trashed"),"original_audio_unavailable")
            checkpoint="drive_url"
            link=drive_voiceover_url(meta,fid)
            checkpoint="drive_bytes"
            audio,_=drive.download_file(fid,timeout=30)
            checkpoint="receipt_compare"
            require(receipt_matches(receipt,identity,file_id=fid,url=link,audio=audio) and link==field_str(p,"Voiceover_URL")==before[0]["error_messages"]["Voiceover_URL"],"original_audio_unverified")
            report["status"]="read_only_preflight_pass"
        except Exception as exc:
            report.update(status="refused",checkpoint=checkpoint,error_type=type(exc).__name__)
            if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)):
                report["reason"]=str(exc)
        print("R3_PREFLIGHT_TARGET_4632="+json.dumps(report,separators=(",",":")),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("R3_PREFLIGHT_BLOCKED_4632="+reason,flush=True);sys.exit(1)
