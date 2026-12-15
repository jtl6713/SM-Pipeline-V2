"""Two fixed, previously completed ordinary claims, through existing governed stages only."""
import json, os, re, sys, hashlib, stat
from datetime import datetime, timezone
from pathlib import Path
BASE=Path(r"D:\Content Creation\ChicagoShining Pipeline")
RUNNER=BASE/"Services"/"pipeline-runner"/"service"
JOURNAL=BASE/"Services"/"Remotion_Renderer"/"selected-photo-render-admission-v1"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
RENDER="http://127.0.0.1:3333"
TARGETS={
 12925:("rectRcm1Lbp8Ht6gw","24bdb991-de8a-48dc-b997-90f2435fb6b5",2477,"648e8733-4ac4-449c-a525-c5b102334ec0","job-20261215062427-0afd13fa-e5974224f30d1790260dd32982b162d4","2027-01-12T15:00:00+00:00"),
 12932:("recoAfzH56VazUKFQ","356dda51-3abe-4d90-9d97-ee3d75a71960",2482,"4bd8ff51-9951-4e2a-b913-86d361a9339e","job-20261215055345-bb15ba3a-d90f67d92c12eddfa42ee77d30d90d0f","2027-01-07T20:00:00+00:00")
}
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status","review_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","production_approved_at","platform_post_url","publish_asset_url","publish_retry_eligible","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source")
FENCES=("Platform_Post_ID","Platform_Media_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At","YouTube_Video_ID","YouTube_Upload_ID","Publish_Attempt_Count","Studio_Publish_Dispatch_Count","Studio_Render_Review_Hold_Active","Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324")
def require(ok,reason):
    if not ok: raise RuntimeError(reason)
def preserved(row): return {k:row.get(k) for k in PRESERVE}
def emit(n,status,reason=""):
    print("EXACT_REELS_4632="+json.dumps({"output":n,"status":status,"reason":reason}),flush=True)
def validate(n,o,c):
    rid,oid,parent,token,job,reservation=TARGETS[n]
    b=o.get("error_messages") or {}; m=b.get("Studio_R4_Render_Claim_4403") or {}
    require(o.get("id")==oid and o.get("output_number")==n and o.get("content_number")==parent and o.get("airtable_record_id")==rid and o.get("platform")=="Instagram" and o.get("studio_output_type")=="Reel" and c.get("output_id")==oid and c.get("claim_id")==token and m.get("claim_id")==token and m.get("state")==c.get("state"),"identity_changed")
    require(datetime.fromisoformat(o["scheduled_post_date"].replace("Z","+00:00"))==datetime.fromisoformat(reservation),"reservation_changed")
    require(o.get("do_not_publish") is False and not o.get("publish_hold_reason") and not o.get("publish_hold_source") and o.get("auto_publish_enabled") is not True and not any(o.get(k) for k in ("test_run_id","production_approved_at","published_at","platform_post_url","studio_scheduled_at","youtube_scheduled_publish_at","publish_asset_url","platform_publish_response","platform_publish_response_text")),"publication_fence")
    require(o.get("review_status") in (None,"","Pending Review","Review Sent") and o.get("publish_status") in (None,"","Not Ready","Ready to Publish","Not Scheduled","Draft","Pending"),"review_fence")
    require(all(b.get(k) in (None,"",0,False,"0","false","null") for k in FENCES),"provider_fence")
    s=c.get("source_snapshot")
    require(isinstance(s,dict) and isinstance(s.get("typed"),dict) and isinstance(s.get("bag"),dict) and all(o.get(k)==v for k,v in s["typed"].items()) and all(b.get(k)==v for k,v in s["bag"].items()),"source_changed")
    require(isinstance(c.get("payload"),dict) and c["payload"].get("filename")==o.get("output_filename"),"payload_changed")
    state=c["state"]
    if state=="claimed":
        require(o.get("output_status")=="In Production" and o.get("render_status")=="Ready for Render" and not any(o.get(k) for k in ("remotion_job_id","final_file_url","studio_preview_url")) and not c.get("job_id") and not b.get("Remotion_Status_URL"),"not_exact_unattached_claim")
    elif state in ("attached","settled"):
        require(c.get("job_id")==o.get("remotion_job_id")==m.get("job_id")==job and c.get("status_url")==b.get("Remotion_Status_URL")==RENDER+"/status/"+job and c.get("render_url")==b.get("Render_Server_URL") and c.get("payload")==o.get("remotion_props"),"binding_changed")
        if state=="attached":
            require(o.get("render_status")=="Rendering" and o.get("output_status")=="In Production" and not o.get("final_file_url") and not o.get("studio_preview_url"),"not_exact_attached_claim")
        else:
            require(o.get("render_status")=="Rendered" and o.get("output_status")=="Ready for Review" and o.get("final_file_url") and o.get("studio_preview_url") and (c.get("terminal_proof") or {}).get("status")=="completed","settlement_unverified")
    else: raise RuntimeError("unexpected_claim_state")
    return state
def receipt(n):
    _,_,_,token,job,_=TARGETS[n]
    root=JOURNAL.resolve(strict=True)
    require(root==JOURNAL.absolute() and root.is_dir() and not JOURNAL.is_symlink(),"journal_root")
    p=root/(hashlib.sha256(token.encode()).hexdigest()+".json")
    st=p.lstat()
    require(stat.S_ISREG(st.st_mode) and not p.is_symlink() and st.st_nlink==1 and 0<st.st_size<=4096 and p.resolve(strict=True)==p,"journal_path")
    a=json.loads(p.read_bytes())
    require(a.get("schema")==1 and a.get("claim")==token and a.get("jobId")==job and a.get("recoveryProtocol")==1 and re.fullmatch(r"[a-f0-9]{64}",a.get("digest","")) and re.fullmatch("managed-v1-"+re.escape(job)+r"-[a-f0-9]{32}\.mp4",a.get("filename","")),"journal_identity")
    return {"claim_id":token,"job_id":job,"filename":a["filename"],"status_url":RENDER+"/status/"+job,"render_url":RENDER+"/out/"+a["filename"]}
def selftest():
    n=12925;rid,oid,parent,token,job,reservation=TARGETS[n]
    o={"id":oid,"output_number":n,"content_number":parent,"airtable_record_id":rid,"platform":"Instagram","studio_output_type":"Reel","scheduled_post_date":reservation,"do_not_publish":False,"output_status":"In Production","render_status":"Ready for Render","output_filename":"test.mp4","error_messages":{"Studio_R4_Render_Claim_4403":{"claim_id":token,"state":"claimed"}},"render_clip_list":[{"id":"original"}]}
    c={"output_id":oid,"claim_id":token,"state":"claimed","source_snapshot":{"typed":{"render_clip_list":o["render_clip_list"]},"bag":{}},"payload":{"filename":"test.mp4"}}
    assert validate(n,o,c)=="claimed"
    for change in ({"do_not_publish":True},{"scheduled_post_date":"2027-02-01T00:00:00+00:00"},{"render_clip_list":[]},{"remotion_job_id":"wrong"},{"studio_scheduled_at":reservation},{"production_approved_at":reservation},{"output_number":12932}):
        try: validate(n,{**o,**change},c)
        except (RuntimeError,ValueError): pass
        else: raise AssertionError("unsafe row admitted")
    print("EXACT_REELS_4632_SELFTEST=PASS")
def main():
    import requests
    from dotenv import load_dotenv
    require((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER); sys.path.insert(0,str(RUNNER)); load_dotenv(RUNNER/".env",override=False)
    require(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from render.selected_photo_harvest import read_status,read_terminal_proof
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,**kw):
        with requests.Session() as s:
            s.trust_env=False
            res=s.get(url,timeout=25,allow_redirects=False,**kw);res.raise_for_status();return res.json()
    def one(table,field,value):
        rows=get(PROJECT+"/rest/v1/"+table,headers=sb,params={"select":"*","limit":2,field:"eq."+value})
        require(isinstance(rows,list) and len(rows)==1,"canonical_identity")
        return rows[0]
    def state(n):
        _,oid,_,token,_,_=TARGETS[n]
        o=one("platform_outputs","id",oid); c=one("studio_render_claims_4403","claim_id",token)
        return o,c,validate(n,o,c)
    def health():
        h=get(LOCAL+"/health");w=get(LOCAL+"/admin/workload",headers=rh)
        require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False and h.get("studio_concurrent_render_trial") is True and h.get("studio_concurrent_render_claim_protocol")==1 and h.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
        require(w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("active_resource_slots",{}).get("r5_harvest",0)==0,"governor_fence")
    def stage(n,name,dry=False):
        require(name in ("r4","r5") and not (name=="r4" and dry),"stage_scope")
        rid,_,_,_,job,_=TARGETS[n]
        with requests.Session() as session:
            session.trust_env=False
            res=session.post(LOCAL+"/stages/"+name,headers=rh,json={"output_record_id":rid,"extra":{"max_runs":1,"dry_run":dry,"expected_existing_job_id":job}},timeout=420,allow_redirects=False)
        require(res.ok,"stage_http_unconfirmed")
        d=res.json().get("details",{})
        if name=="r4":
            run=d.get("run")
            require(isinstance(run,dict),"r4_response_unverified")
            return run
        runs=d.get("runs")
        require(isinstance(runs,list) and len(runs)==1,"r5_response_unverified")
        return runs[0]
    def once(n,name):
        marker=RUNNER/("issue4632-exact-reels-"+str(n)+"-"+name+"-once.json")
        with marker.open("x",encoding="utf-8") as f:
            json.dump({"output":n,"stage":name,"job":TARGETS[n][4],"at":datetime.now(timezone.utc).isoformat()},f)
            f.flush();os.fsync(f.fileno())
    for n in TARGETS:
        before,claim,s=state(n)
        if s=="settled": emit(n,"already_harvested");continue
        health()
        b=receipt(n)
        require(read_status(b)["status"]=="completed","original_not_completed")
        proof=read_terminal_proof(b,"completed")
        require(proof.get("status")=="completed","original_terminal_unverified")
        if s=="claimed":
            # R4's existing claim route replays only the persisted token/body.
            # Do not call if the exact original receipt or canonical snapshot changed.
            require(state(n)==(before,claim,s),"canonical_drift_before_r4")
            once(n,"r4")
            result=stage(n,"r4")
            current,c,s=state(n)
            require(s=="attached" and result.get("processed") is True and result.get("job_id")==TARGETS[n][4] and preserved(current)==preserved(before),"original_attach_unconfirmed")
            emit(n,"attached","original_provider_job_preserved")
        else: current,c=before,claim
        health()
        dry=stage(n,"r5",True)
        require(dry.get("dry_run") is True and dry.get("reason")=="canonical_terminal_proof_verified" and dry.get("status")=="completed" and dry.get("output_record_id")==TARGETS[n][0],"r5_terminal_preflight")
        require(state(n)==(current,c,"attached"),"canonical_drift_before_r5")
        once(n,"r5")
        stage(n,"r5")
        after,_,s=state(n)
        require(s=="settled" and preserved(after)==preserved(before),"original_harvest_unconfirmed")
        emit(n,"harvested","original_job_and_reservation_preserved")
if __name__=="__main__":
    if "--self-test" in sys.argv: selftest()
    else:
        try: main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("EXACT_REELS_4632_BLOCKED="+reason,flush=True);sys.exit(1)
