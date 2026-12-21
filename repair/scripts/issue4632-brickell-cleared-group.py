"""Bounded ordinary R4 admission of the unclaimed Brickell YouTube destination after original group settlement.
No new narration, direct DB write, shared artifact adoption or publishing.
The existing durable claim ledger, R4 and R5 own all media changes.
"""
import json,os,re,sys,stat,hashlib,time
from pathlib import Path
from datetime import datetime,timezone
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
TARGETS={
 12991:("f1968de6-24b9-4ab8-8a71-879661bef1af","rec3eGAQQbjKTb80W","YouTube","Short"),
}
SOURCE="996c0ae9-64b5-4572-826a-a1400b702fc9"
SOURCE_CLAIM="46b8683b-93ca-45de-a1c8-84d7cdb28f25"
PARENT="45f8af46-964d-42d9-a801-3488bd08f9bb"
GROUP=PARENT+"|"+hashlib.sha256(b"ChicagoShiningPhotoSequence").hexdigest()+"|9:16"
PREVIOUS="19c826c0-e2b3-4773-8063-42c97aae1f17"
VERSION="2026-12-15-gallery-original-cover-reconcile-4632"
def instant(value):
    t=datetime.fromisoformat(str(value).replace("Z","+00:00"))
    require(t.tzinfo is not None,"unverified_time")
    return t
def original_marker():
    p=RUNNER/"issue4632-brickell-r4-12991-once.json"
    st=p.lstat()
    require(stat.S_ISREG(st.st_mode) and not p.is_symlink() and st.st_nlink==1 and 0<st.st_size<=1024,"original_marker_unverified")
    with p.open("rb") as f: data=f.read(1025)
    require(len(data)<=1024,"original_marker_unverified")
    m=json.loads(data)
    require(set(m)=={"output","at"} and m["output"]==12991 and instant("2026-12-15T20:06:55Z")<=instant(m["at"])<=instant("2026-12-15T20:07:13Z"),"original_marker_identity")
    return data
def cleared_group(o,c,open_claims):
    require(o.get("content_item_id")==PARENT and instant(o.get("updated_at"))==instant("2026-12-14T14:36:55.556Z") and o.get("remotion_props") is None,"original_revision_changed")
    require(c.get("claim_id")==PREVIOUS and c.get("output_id")=="44631a2d-265a-4438-866f-12de12489534" and c.get("group_key")==GROUP and c.get("state")=="settled" and (c.get("terminal_proof") or {}).get("status")=="completed" and (c.get("qa_receipt") or {}).get("status")=="technical_verified" and not open_claims,"prior_group_unresolved")
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status","review_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","production_approved_at","platform_post_url","publish_asset_url","publish_retry_eligible","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source")
FENCES=("Platform_Post_ID","Platform_Media_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At","YouTube_Video_ID","YouTube_Upload_ID","Publish_Attempt_Count","Studio_Publish_Dispatch_Count","Studio_Render_Review_Hold_Active","Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324","Studio_R4_Render_Claim_4403","SM_Factory_Supabase_Approval_Receipt")
def require(ok,reason):
    if not ok: raise RuntimeError(reason)
def preserve(o): return {k:o.get(k) for k in PRESERVE}
def validate(n,o,source,claim,prior):
    oid,rid,platform,kind=TARGETS[n]
    b=o.get("error_messages") or {}; sb=source.get("error_messages") or {}
    require((o.get("id"),o.get("airtable_record_id"),o.get("platform"),o.get("studio_output_type"))==(oid,rid,platform,kind) and o.get("output_number")==n and o.get("content_number")==2474,"identity_changed")
    require(o.get("output_status")=="In Production" and o.get("render_status")=="Ready for Render" and o.get("publish_status")=="Not Ready" and o.get("review_status") in (None,"") and o.get("do_not_publish") is False and o.get("auto_publish_enabled") is False,"lifecycle_fence")
    require(not any(o.get(k) for k in ("test_run_id","remotion_job_id","final_file_url","studio_preview_url","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_asset_url","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source")) and not prior,"existing_activity")
    require(all(b.get(k) in (None,"",0,False,"0","false","null") for k in FENCES) and not b.get("Remotion_Status_URL") and not b.get("Remotion_Error_Message"),"provider_fence")
    require(source.get("id")==SOURCE and source.get("content_number")==2474 and source.get("render_status")=="Rendered" and source.get("output_status") in ("Ready for Review","Approved for Publishing","Published") and claim.get("claim_id")==SOURCE_CLAIM and claim.get("output_id")==SOURCE and claim.get("state")=="settled" and claim.get("job_id")==source.get("remotion_job_id") and (claim.get("terminal_proof") or {}).get("status")=="completed" and claim.get("qa_checked_at") and claim.get("qa_receipt"),"source_completion_unverified")
    require(source.get("final_file_url") and source.get("studio_preview_url") and source.get("output_caption") and o.get("output_caption")==source.get("output_caption"),"copy_changed")
    require(b.get("Timing_Status")=="Skipped" and sb.get("Timing_Status")=="Skipped" and str(b.get("Render_Total_Frames"))=="900" and b.get("Composition_ID")=="ChicagoShiningPhotoSequence" and b.get("Voiceover_URL") and b.get("Voiceover_URL")==sb.get("Voiceover_URL"),"prepared_audio_timing_changed")
    require(isinstance(o.get("render_clip_list"),list) and len(o["render_clip_list"])==4 and o["render_clip_list"]==source.get("render_clip_list"),"prepared_clips_changed")
    require((o.get("selected_assets") or {}).get("authority")=="studio_owner_uploaded_exact_source","source_authority_changed")
def selftest():
    n=12991;oid,rid,platform,kind=TARGETS[n]
    b={"Timing_Status":"Skipped","Render_Total_Frames":900,"Composition_ID":"ChicagoShiningPhotoSequence","Voiceover_URL":"existing"}
    o={"id":oid,"airtable_record_id":rid,"platform":platform,"studio_output_type":kind,"output_number":n,"content_number":2474,"output_status":"In Production","render_status":"Ready for Render","publish_status":"Not Ready","do_not_publish":False,"auto_publish_enabled":False,"output_caption":"caption","error_messages":b,"render_clip_list":[{"i":i} for i in range(4)],"selected_assets":{"authority":"studio_owner_uploaded_exact_source"}}
    source={**o,"id":SOURCE,"render_status":"Rendered","output_status":"Ready for Review","remotion_job_id":"original","final_file_url":"existing","studio_preview_url":"existing"}
    c={"claim_id":SOURCE_CLAIM,"output_id":SOURCE,"state":"settled","job_id":"original","terminal_proof":{"status":"completed"},"qa_checked_at":"existing","qa_receipt":{"verified":True}}
    validate(n,o,source,c,[])
    for bad in ({**c,"qa_receipt":None},{**c,"qa_checked_at":None}):
        try:validate(n,o,source,bad,[])
        except RuntimeError:pass
        else:raise AssertionError("missing source QA admitted")
    for patch in ({"do_not_publish":True},{"scheduled_post_date":"date"},{"render_clip_list":[]},{"remotion_job_id":"old"},{"production_approved_at":"date"},{"output_caption":"changed"},{"auto_publish_enabled":True}):
        try:validate(n,{**o,**patch},source,c,[])
        except RuntimeError:pass
        else:raise AssertionError("unsafe fixture admitted")
    try:validate(n,o,source,c,[{"claim_id":"old"}])
    except RuntimeError:pass
    else:raise AssertionError("claim already present")
    row={"content_item_id":PARENT,"updated_at":"2026-12-14T14:36:55.556Z","remotion_props":None}
    old={"claim_id":PREVIOUS,"output_id":"44631a2d-265a-4438-866f-12de12489534","group_key":GROUP,"state":"settled","terminal_proof":{"status":"completed"},"qa_receipt":{"status":"technical_verified"}}
    cleared_group(row,old,[])
    for x,y,z in ((dict(row,updated_at="2026-12-15T00:00:00Z"),old,[]),(row,dict(old,state="attached"),[]),(row,old,[{"state":"claimed"}])):
        try:cleared_group(x,y,z)
        except RuntimeError:pass
        else:raise AssertionError("unsafe second admission")
    print("BRICKELL_R4_4632_SELFTEST=PASS")
def main():
    import requests
    from dotenv import load_dotenv
    require((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);load_dotenv(RUNNER/".env",override=False)
    require(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key};rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,**kw):
        with requests.Session() as session:
            session.trust_env=False
            r=session.get(url,timeout=25,allow_redirects=False,**kw);r.raise_for_status();return r.json()
    def rows(table,field,value):
        result=get(PROJECT+"/rest/v1/"+table,headers=sb,params={"select":"*","limit":2,field:"eq."+value})
        require(isinstance(result,list),"readback_unverified");return result
    def one(table,field,value):
        result=rows(table,field,value);require(len(result)==1,"canonical_identity");return result[0]
    def state(n):
        oid=TARGETS[n][0]
        o=one("platform_outputs","id",oid);src=one("platform_outputs","id",SOURCE);c=one("studio_render_claims_4403","claim_id",SOURCE_CLAIM);prior=rows("studio_render_claims_4403","output_id",oid)
        validate(n,o,src,c,prior)
        old=one("studio_render_claims_4403","claim_id",PREVIOUS)
        active=get(PROJECT+"/rest/v1/studio_render_claims_4403",headers=sb,params={"select":"claim_id,state","group_key":"eq."+GROUP,"state":"in.(claimed,attached)","limit":2})
        require(isinstance(active,list),"group_readback")
        cleared_group(o,old,active)
        link=one("production_request_outputs","platform_output_id",oid)
        parent=one("content_items","id",PARENT)
        req=one("production_requests","id",parent["production_request_id"])
        require(link.get("airtable_record_id")=="recIBparv0UUoyeTy" and link.get("enabled") is True and link.get("platform")=="YouTube" and link.get("aspect_ratio")==o.get("aspect_ratio")=="9:16" and link.get("content_item_id")==PARENT and link.get("production_request_id")==req["id"] and req.get("airtable_record_id")=="recKcZPfzzKG8iw92" and req.get("promoted_content_item_id")==PARENT and (req.get("production_job") or {}).get("job_id")=="spj-34eb24df05c1","destination_identity")
        return o,src,c,old,link,parent,req
    def health():
        h=get(LOCAL+"/health");w=get(LOCAL+"/admin/workload",headers=rh)
        require(h.get("version")==VERSION and h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False and h.get("studio_concurrent_render_trial") is True and h.get("studio_concurrent_render_claim_protocol")==1 and h.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
        require(w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("queued_jobs")==0 and w.get("active_jobs")==0,"governor_fence")
        r=get("http://127.0.0.1:3333/health")
        require(r.get("ok") is True and isinstance(r.get("remotionExecutionCapacity"),dict) and r["remotionExecutionCapacity"].get("available",0)>=1,"renderer_capacity")
    for n in TARGETS:
        before=state(n)
        original=original_marker()
        # Existing atomic render-claim protocol persists its claim BEFORE
        # any renderer POST. The prior attempt left no claim or row revision;
        # the original sibling group has since settled. Preserve old intent.
        health()
        require(state(n)==before and original_marker()==original,"canonical_drift")
        marker=RUNNER/"issue4632-brickell-r4-12991-cleared-group-once.json"
        with marker.open("x",encoding="utf-8") as f:
            json.dump({"output":n,"at":datetime.now(timezone.utc).isoformat()},f);f.flush();os.fsync(f.fileno())
        with requests.Session() as session:
            session.trust_env=False
            response=session.post(LOCAL+"/stages/r4",headers=rh,json={"output_record_id":TARGETS[n][1],"extra":{"dry_run":False}},timeout=180,allow_redirects=False)
        require(response.ok,"r4_http_unconfirmed")
        result=response.json().get("details",{}).get("run") or {}
        after=one("platform_outputs","id",TARGETS[n][0]);c=rows("studio_render_claims_4403","output_id",TARGETS[n][0])
        require(preserve(after)==preserve(before[0]),"publication_fields_changed")
        require(original_marker()==original,"original_marker_changed")
        reason=result.get("reason")
        if not result.get("processed"):
            print("BRICKELL_R4_REFUSAL="+(reason if isinstance(reason,str) and re.fullmatch("[a-z0-9_]+",reason) else "unconfirmed"),flush=True)
        require(len(c)==1 and c[0].get("state") in ("attached","settled") and c[0].get("job_id")==after.get("remotion_job_id")==result.get("job_id") and result.get("processed") is True,"r4_claim_unconfirmed")
        print("BRICKELL_R4_4632="+json.dumps({"output":n,"status":"original_prepared_package_admitted","job_id":c[0]["job_id"]}),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("BRICKELL_R4_4632_BLOCKED="+reason,flush=True);sys.exit(1)
