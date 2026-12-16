"""Staged #4632 activation: original-audio R3 under atomic local governor.
Not invoked by a production workflow until the exact Runner release is verified.
No TTS, R4, R5, publication, hold, or schedule mutations.
"""
import json, os, re, sys, time
from datetime import datetime, timezone
from pathlib import Path
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
EXPECTED_VERSION="2026-12-16-governors-generated-column-4632"
# output UUID, legacy identity, parent UUID/key, request key, job, destination, platform, kind, reservation
TARGETS={
 12892:("c46ad5f0-82ae-48a4-902e-c4b2a79ac172","recT5B8R0r3CxTPTq","b66b4e8d-a037-4996-84eb-0d5c0b35d034","recNr0Y3Ek9Asz2vI","recUeYnYIXND2T7uu","spj-c40fa63aff10","recMvhGY4v0YcLIyY","Instagram","Reel","2027-01-04T06:06:00+00:00"),
 12911:("f7cec60d-d04f-4b3b-8bbb-51a451647388","recdByGFn23l145Cv","09dbc670-3f33-4e9e-879c-bc68d52e70b3","rec2OlTufD60stpRE","recXedpTCnqPb2tMv","spj-6d3c40da7e9f","recE6itxTml6LHQiW","Facebook","Reel","2026-12-21T06:06:00+00:00"),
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
    require(o.get("output_status")=="In Production" and not o.get("render_status") and o.get("do_not_publish") is False and o.get("auto_publish_enabled") is not True and o.get("review_status") in (None,"") and o.get("publish_status")== (None if n==12892 else "Ready to Publish") and o.get("publish_retry_eligible")== (None if n==12892 else True),"lifecycle_fence")
    require(instant(o["scheduled_post_date"])==instant(date)>now and not any(o.get(k) for k in ("test_run_id","remotion_job_id","final_file_url","studio_preview_url","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_asset_url","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source")) and not claims,"activity_fence")
    require(all(b.get(k) in (None,"",0,False,"0","false","null") for k in FENCES),"provider_fence")
    voice=(parent.get("extras") or {}).get("Voiceover_URL")
    require(voice and b.get("Voiceover_URL")==voice and o.get("output_caption") and b.get("Asset_Selection_Status")=="Selected" and b.get("Studio_Effective_Caption_Mode")=="AI decides" and b.get("Studio_Effective_Script_Mode")=="AI decides","source_copy_or_audio_changed")
    require(s.get("authority")=="studio_owner_uploaded_exact_source" and s.get("production_request_record_id")==rk and s.get("production_request_output_record_id")==dest and s.get("platform")==platform and s.get("output_type")==kind and s.get("selection_status")=="Selected" and s.get("validation_status")=="Valid","selected_authority_changed")
    clips=o.get("render_clip_list")
    require(prep.get("validation_passed") is True and prep.get("render_status")=="Ready for Render" and prep.get("output_status")=="In Production" and prep.get("composition_id")==b.get("Composition_ID")=="ChicagoShiningPhotoSequence" and prep.get("output_filename")==b.get("Output_Filename") and prep.get("music_url")==b.get("Music_URL") and not prep.get("voiceover_url") and str(prep.get("render_total_frames"))==str(b.get("Render_Total_Frames"))=="900" and isinstance(clips,list) and len(clips)==(2 if n==12892 else 4) and json.loads(prep["render_clip_list_json"])==clips,"render_package_changed")
    require(sum(int(x["durationFrames"]) for x in clips)==900 and all(x.get("url") and int(x["durationFrames"])>0 for x in clips),"clip_timing_changed")
def align_local_runner_port(environ):
    from urllib.parse import urlsplit
    endpoint=urlsplit(LOCAL)
    require(endpoint.scheme=="http" and endpoint.hostname=="127.0.0.1" and endpoint.port==3350,"unexpected_runner_endpoint")
    environ["PORT"]=str(endpoint.port)

def workload_authority(w, store_id):
    # Advisory read only; never reserve from a snapshot or treat a queued
    # row as ownership. The deployed governor transaction owns admission.
    require(w.get("ok") is True and w.get("enabled") is True
            and w.get("database_circuit_phase")=="closed"
            and w.get("admission_paused") is False
            and w.get("smv1_maintenance_active") is False,"governor_fence")
    require(isinstance(store_id,str) and re.fullmatch(r"[a-f0-9]{64}",store_id)
            and w.get("coordination_store_id")==store_id,"governor_store_unverified")
    counts={k:w.get(k) for k in ("queued_jobs","runnable_queued_jobs","active_jobs",
                                 "active_worker_heavy","active_exact_preparation")}
    require(all(type(v) is int and v>=0 for v in counts.values())
            and counts["runnable_queued_jobs"]<=counts["queued_jobs"]
            and counts["active_exact_preparation"]<=1,"governor_counts_unverified")
    return counts

def selftest():
    store="a"*64
    base={"ok":True,"enabled":True,"database_circuit_phase":"closed","admission_paused":False,
          "smv1_maintenance_active":False,"coordination_store_id":store,
          "queued_jobs":8,"runnable_queued_jobs":2,"active_jobs":0,
          "active_worker_heavy":0,"active_exact_preparation":0}
    assert workload_authority(base,store)["queued_jobs"]==8
    # Active counts are reported, never used to grant or bypass the lease.
    assert workload_authority({**base,"active_jobs":1},store)["active_jobs"]==1
    for patch in ({"database_circuit_phase":"open"},{"database_circuit_phase":"half_open"},
                  {"admission_paused":True},{"smv1_maintenance_active":True},
                  {"queued_jobs":None},{"runnable_queued_jobs":9},
                  {"active_exact_preparation":2},{"coordination_store_id":"b"*64}):
        try:workload_authority({**base,**patch},store)
        except RuntimeError:pass
        else:raise AssertionError("unverified governor authority")
    for inherited in ("invalid-port-context","9999","3350",""):
        env={"PORT":inherited,"UNRELATED":"preserved"}
        align_local_runner_port(env)
        assert env=={"PORT":"3350","UNRELATED":"preserved"}
    n=12911;oid,rid,pid,pk,rk,jid,dest,platform,kind,date=TARGETS[n]
    clips=[{"url":"https://example.invalid/"+str(i),"durationFrames":225} for i in range(4)]
    b={"Voiceover_URL":"original","Asset_Selection_Status":"Selected","Studio_Effective_Caption_Mode":"AI decides","Studio_Effective_Script_Mode":"AI decides","Composition_ID":"ChicagoShiningPhotoSequence","Output_Filename":"x.mp4","Music_URL":"music","Render_Total_Frames":900}
    prep={"validation_passed":True,"render_status":"Ready for Render","output_status":"In Production","composition_id":b["Composition_ID"],"output_filename":"x.mp4","music_url":"music","render_total_frames":900,"render_clip_list_json":json.dumps(clips)}
    o={"id":oid,"airtable_record_id":rid,"content_item_id":pid,"content_profile_id":"profile","output_number":n,"platform":platform,"studio_output_type":kind,"output_status":"In Production","do_not_publish":False,"publish_status":"Ready to Publish","publish_retry_eligible":True,"scheduled_post_date":date,"output_caption":"caption","render_clip_list":clips,"error_messages":b,"selected_assets":{"authority":"studio_owner_uploaded_exact_source","production_request_record_id":rk,"production_request_output_record_id":dest,"platform":platform,"output_type":kind,"selection_status":"Selected","validation_status":"Valid","render_prep":prep}}
    p={"id":pid,"airtable_record_id":pk,"content_profile_id":"profile","production_request_id":"request","extras":{"Voiceover_URL":"original"}}
    r={"id":"request","airtable_record_id":rk,"promoted_content_item_id":pid,"request_status":"Promoted","production_notes":"origin=autonomous","production_job":{"job_id":jid,"step":"stamp","route":"uploaded:photo_sequence","detail":"Waiting for complete committed platform destination handoff"},"master_asset_status":"Ready","variant_status":"Ready","output_plan_status":"Ready"}
    now=datetime(2026,12,15,tzinfo=timezone.utc)
    validate(n,o,p,r,[],now)
    # The second destination has a different source count and pristine publish fields.
    n2=12892; a,ak,ap,apk,ar,aj,ad,apl,at,dt=TARGETS[n2]
    clips2=[{"url":"https://example.invalid/"+str(i),"durationFrames":450} for i in range(2)]
    p2={**p,"id":ap,"airtable_record_id":apk}
    r2={**r,"airtable_record_id":ar,"promoted_content_item_id":ap,"production_job":{**r["production_job"],"job_id":aj}}
    s2={**o["selected_assets"],"production_request_record_id":ar,"production_request_output_record_id":ad,"platform":apl,"output_type":at,"render_prep":{**prep,"render_clip_list_json":json.dumps(clips2)}}
    o2={**o,"id":a,"airtable_record_id":ak,"content_item_id":ap,"output_number":n2,"platform":apl,"studio_output_type":at,"publish_status":None,"publish_retry_eligible":None,"scheduled_post_date":dt,"render_clip_list":clips2,"selected_assets":s2}
    validate(n2,o2,p2,r2,[],now)
    for bad in ({**o2,"render_clip_list":clips},{**o2,"publish_status":"Ready to Publish"},{**o2,"scheduled_post_date":"2026-12-14T00:00:00+00:00"}):
        try:validate(n2,bad,p2,r2,[],now)
        except RuntimeError:pass
        else:raise AssertionError("unsafe second destination admitted")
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
    # Ops shell can inherit a nonnumeric PORT from another service. This
    # standalone script never listens on a socket; its exact API target is
    # LOCAL. Align only this Python process with the fixed Runner endpoint,
    # before load_settings is first evaluated by the compatibility client.
    align_local_runner_port(os.environ)
    from airtable.client import AirtableClient
    from studio_produce.context import load_request,load_parent,load_outputs,read_committed_fanout
    from studio_produce.timed_script import timed_script_from_request
    from render.fields import field_str
    from p2.narration_provenance import narration_identity,read_receipt,receipt_matches
    from p2.elevenlabs_client import resolve_content_voice_identity
    from p2.voiceover_claim import drive_voiceover_url
    from integrations.google_drive import GoogleDriveClient
    from supabase_pipeline import studio_write_source
    from studio_produce import workload_governor as governor
    from r3.processor import process_governed_exact_recovery
    from config import PIPELINE_RUNNER_CODE_VERSION
    require(PIPELINE_RUNNER_CODE_VERSION==EXPECTED_VERSION and governor.enabled()
            and not governor.recovery_read_only_active(),"local_runner_release_unverified")
    store_id=governor.coordination_store_id()
    client=AirtableClient()
    require(studio_write_source(client._settings)=="supabase","canonical_authority")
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
    def health():
        h=get(LOCAL+"/health");w=get(LOCAL+"/admin/workload",headers=rh)
        require(h.get("version")==EXPECTED_VERSION,"expected_runner_release_unverified")
        require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False and h.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
        return workload_authority(w,store_id)
    health()
    capacity_deadline=time.monotonic()+90
    unresolved=[]
    for n in TARGETS:
        marker=RUNNER/("issue4632-existing-audio-r3-"+str(n)+"-once.json")
        present=os.path.lexists(marker)
        print("R3_MARKER_4632="+json.dumps({"output":n,"present":present}),flush=True)
        if present:
            # An old or ambiguous attempt must never be replayed. Other
            # independent targets may still be validated and recovered.
            unresolved.append(n)
            print("EXISTING_AUDIO_R3_4632="+json.dumps({"output":n,"status":"prior_attempt_reconciliation_required"}),flush=True)
            continue
        health()
        before=state(n)
        r=load_request(client,TARGETS[n][4]);p=load_parent(client,r)
        family=load_outputs(client,r["id"],p)
        require(p and p.get("id")==TARGETS[n][3] and read_committed_fanout(client,r,p,family),"fanout_unverified")
        profile,voice=resolve_content_voice_identity(p,client=client)
        fid=field_str(p,"Voiceover_Google_Drive_File_ID")
        receipt=read_receipt(field_str(p,"Voiceover_Normalization_Details"))
        identity=narration_identity(p["id"],profile,voice,field_str(p,"Voiceover_Script"),timed_script_from_request(r))
        drive=GoogleDriveClient();meta=drive.get_file(fid)
        require(not meta.get("trashed"),"original_audio_unavailable")
        link=drive_voiceover_url(meta,fid);audio,_=drive.download_file(fid)
        require(receipt_matches(receipt,identity,file_id=fid,url=link,audio=audio) and link==field_str(p,"Voiceover_URL")==before[0]["error_messages"]["Voiceover_URL"],"original_audio_unverified")
        # The local processor uses exactly the same installed canonical
        # implementation and SQLite store as the healthy Runner. The
        # governor takes ownership before dry-run and marker creation.
        def validate_current():
            health()
            require(state(n)==before and load_request(client,r["id"])==r and load_parent(client,r)==p and read_committed_fanout(client,r,p,family),"canonical_drift")
        def record_attempt():
            with marker.open("x",encoding="utf-8") as f:
                json.dump({"output":n,"at":datetime.now(timezone.utc).isoformat(),"coordinator":"atomic-preparation-v1"},f);f.flush();os.fsync(f.fileno())
        def verify_result(result):
            after=one("platform_outputs","id",TARGETS[n][0]);bag=after.get("error_messages") or {}
            require(result.get("processed") is True and after.get("render_status")=="Ready for Render" and after.get("output_status")=="In Production" and preserve(after)==preserve(before[0]) and bag.get("Voiceover_URL")==link and not rows("studio_render_claims_4403","output_id",after["id"]),"r3_preparation_unconfirmed")
        try:
            process_governed_exact_recovery(TARGETS[n][1],validate_current=validate_current,
                record_attempt=record_attempt,verify_result=verify_result,
                wait_seconds=max(0,capacity_deadline-time.monotonic()))
        except governor.AdmissionDeferred:
            # Capacity refusal before marker is safe to defer. A lost
            # lease after marker is ambiguous; stop without new mutations.
            require(not os.path.lexists(marker),"prior_attempt_reconciliation_required")
            counts=health()
            print("R3_WORKLOAD_4632="+json.dumps(counts),flush=True)
            print("EXISTING_AUDIO_R3_4632="+json.dumps({"output":n,"status":"capacity_deferred"}),flush=True)
            unresolved.append(n)
            continue
        print("EXISTING_AUDIO_R3_4632="+json.dumps({"output":n,"status":"prepared_original_audio"}),flush=True)
    require(not unresolved,"remaining_recovery_targets")
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("EXISTING_AUDIO_R3_4632_BLOCKED="+reason,flush=True);sys.exit(1)
