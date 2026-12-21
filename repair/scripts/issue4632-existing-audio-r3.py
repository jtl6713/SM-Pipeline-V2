"""Exact original-audio R3 preparation; never invokes TTS, R4 or publishing."""
import json, os, re, sys, time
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
def align_local_runner_port(environ):
    from urllib.parse import urlsplit
    endpoint=urlsplit(LOCAL)
    require(endpoint.scheme=="http" and endpoint.hostname=="127.0.0.1" and endpoint.port==3350,"unexpected_runner_endpoint")
    environ["PORT"]=str(endpoint.port)

def workload_idle(w):
    # A malformed response, closed admission, maintenance, or a database
    # circuit event is NOT ordinary capacity contention. Never wait through
    # those gates or attempt to change their state.
    require(w.get("ok") is True and w.get("enabled") is True
            and w.get("database_circuit_phase")=="closed"
            and w.get("admission_paused") is False
            and w.get("smv1_maintenance_active") is False,"governor_fence")
    counts={k:w.get(k) for k in ("queued_jobs","active_jobs","active_worker_heavy")}
    require(all(type(v) is int and v>=0 for v in counts.values()),"governor_counts_unverified")
    return not any(counts.values()),counts

def wait_for_idle(check, deadline, *, clock=time.monotonic, sleep=time.sleep, report=lambda _:None):
    while True:
        idle,counts=check()
        if idle:
            return
        report(counts)
        remaining=deadline-clock()
        require(remaining>0,"governor_capacity_deferred")
        sleep(min(5,remaining))

def selftest():
    # Deterministic checks: contention clears, timeout refuses, unsafe
    # governor state refuses immediately rather than being treated as busy.
    base={"ok":True,"enabled":True,"database_circuit_phase":"closed","admission_paused":False,
          "smv1_maintenance_active":False,"queued_jobs":0,"active_jobs":0,"active_worker_heavy":0}
    assert workload_idle(base)[0]
    for key in ("queued_jobs","active_jobs","active_worker_heavy"):
        assert not workload_idle({**base,key:1})[0]
    for patch in ({"database_circuit_phase":"open"},{"admission_paused":True},
                  {"smv1_maintenance_active":True},{"queued_jobs":None}):
        try:workload_idle({**base,**patch})
        except RuntimeError:pass
        else:raise AssertionError("unsafe governor admitted")
    now=[0];observations=[]
    def advance(seconds):now[0]+=seconds
    def observe():return workload_idle({**base,"queued_jobs":int(now[0]<5)})
    wait_for_idle(observe,10,clock=lambda:now[0],sleep=advance,report=observations.append)
    assert now[0]==5 and len(observations)==1
    now[0]=0
    try:wait_for_idle(lambda:workload_idle({**base,"queued_jobs":1}),10,clock=lambda:now[0],sleep=advance)
    except RuntimeError as exc:assert str(exc)=="governor_capacity_deferred" and now[0]==10
    else:raise AssertionError("busy governor admitted")
    for inherited in ("invalid-port-context","9999","3350",""):
        env={"PORT":inherited,"UNRELATED":"preserved"}
        align_local_runner_port(env)
        assert env=={"PORT":"3350","UNRELATED":"preserved"}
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
        require(h.get("version")=="2026-12-15-exact-r3-canonical-4632","expected_runner_release_unverified")
        require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False and h.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
        return workload_idle(w)
    # One shared budget across the entire operation. Only read-only health
    # checks are repeated; there is no second mutation or claim retry.
    capacity_deadline=time.monotonic()+90
    def capacity():
        wait_for_idle(health,capacity_deadline,report=lambda counts:print("R3_WORKLOAD_4632="+json.dumps(counts),flush=True))
    def require_idle():
        idle,counts=health()
        if not idle:
            print("R3_WORKLOAD_4632="+json.dumps(counts),flush=True)
        require(idle,"governor_capacity_deferred")
    def stage(n,dry):
        with requests.Session() as session:
            session.trust_env=False
            res=session.post(LOCAL+"/stages/r3",headers=rh,json={"output_record_id":TARGETS[n][1],"extra":{"dry_run":dry,"max_runs":1}},timeout=90,allow_redirects=False)
        if not res.ok:
            print("R3_STAGE_HTTP_4632="+json.dumps({"output":n,"dry_run":dry,"http_status":res.status_code}),flush=True)
            raise RuntimeError("r3_http_unconfirmed")
        runs=res.json().get("details",{}).get("runs")
        require(isinstance(runs,list) and len(runs)==1 and runs[0].get("output_record_id")==TARGETS[n][1],"r3_response_unverified")
        return runs[0]
    # Prove all original markers absent before the first mutation; never
    # reset or replace an existing attempt marker. The atomic open below
    # is still the final authority if another process races this preflight.
    for n in TARGETS:
        marker=RUNNER/("issue4632-existing-audio-r3-"+str(n)+"-once.json")
        present=os.path.lexists(marker)
        print("R3_MARKER_4632="+json.dumps({"output":n,"present":present}),flush=True)
        require(not present,"prior_attempt_marker_present")
    for n in TARGETS:
        capacity()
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
        dry=stage(n,True)
        require(dry.get("dry_run") is True and dry.get("render_status")=="Ready for Render" and "Render_Status" in dry.get("would_update",[]),"r3_dry_run_unverified")
        # Do not repeat a mutation after uncertain delivery. Original family,
        # parent, request and target must still match after the read-only work.
        capacity()
        require(state(n)==before and load_request(client,r["id"])==r and load_parent(client,r)==p and read_committed_fanout(client,r,p,family),"canonical_drift")
        require_idle()
        marker=RUNNER/("issue4632-existing-audio-r3-"+str(n)+"-once.json")
        with marker.open("x",encoding="utf-8") as f:
            json.dump({"output":n,"at":datetime.now(timezone.utc).isoformat()},f);f.flush();os.fsync(f.fileno())
        result=stage(n,False)
        after=one("platform_outputs","id",TARGETS[n][0]);bag=after.get("error_messages") or {}
        require(result.get("processed") is True and after.get("render_status")=="Ready for Render" and after.get("output_status")=="In Production" and preserve(after)==preserve(before[0]) and bag.get("Voiceover_URL")==link and not rows("studio_render_claims_4403","output_id",after["id"]),"r3_preparation_unconfirmed")
        print("EXISTING_AUDIO_R3_4632="+json.dumps({"output":n,"status":"prepared_original_audio"}),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("EXISTING_AUDIO_R3_4632_BLOCKED="+reason,flush=True);sys.exit(1)
