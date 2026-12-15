"""Bounded ordinary R4 admission of two never-launched Adler destinations.
No new narration, direct DB write, shared artifact adoption or publishing.
The existing durable claim ledger, R4 and R5 own all media changes.
"""
import json,os,re,sys
from pathlib import Path
from datetime import datetime,timezone
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
TARGETS={
 13102:("85f1c7df-d45b-433f-93ac-e14c74b7f356","recT1IJWl7X9PUIt4","TikTok","Video Draft"),
 13103:("58fa220b-258e-4d03-8b92-d74ce15b57ce","rechK5kZHrfeAdmpp","YouTube","Short"),
}
SOURCE="356dda51-3abe-4d90-9d97-ee3d75a71960"
SOURCE_CLAIM="4bd8ff51-9951-4e2a-b913-86d361a9339e"
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status","review_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","production_approved_at","platform_post_url","publish_asset_url","publish_retry_eligible","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source")
FENCES=("Platform_Post_ID","Platform_Media_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At","YouTube_Video_ID","YouTube_Upload_ID","Publish_Attempt_Count","Studio_Publish_Dispatch_Count","Studio_Render_Review_Hold_Active","Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324","Studio_R4_Render_Claim_4403","SM_Factory_Supabase_Approval_Receipt")
def require(ok,reason):
    if not ok: raise RuntimeError(reason)
def preserve(o): return {k:o.get(k) for k in PRESERVE}
def validate(n,o,source,claim,prior):
    oid,rid,platform,kind=TARGETS[n]
    b=o.get("error_messages") or {}; sb=source.get("error_messages") or {}
    require((o.get("id"),o.get("airtable_record_id"),o.get("platform"),o.get("studio_output_type"))==(oid,rid,platform,kind) and o.get("output_number")==n and o.get("content_number")==2482,"identity_changed")
    require(o.get("output_status")=="In Production" and o.get("render_status")=="Ready for Render" and o.get("publish_status")=="Not Ready" and o.get("review_status") in (None,"") and o.get("do_not_publish") is False and o.get("auto_publish_enabled") is False,"lifecycle_fence")
    require(not any(o.get(k) for k in ("test_run_id","remotion_job_id","final_file_url","studio_preview_url","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_asset_url","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source")) and not prior,"existing_activity")
    require(all(b.get(k) in (None,"",0,False,"0","false","null") for k in FENCES) and not b.get("Remotion_Status_URL") and not b.get("Remotion_Error_Message"),"provider_fence")
    require(source.get("id")==SOURCE and source.get("content_number")==2482 and source.get("render_status")=="Rendered" and source.get("output_status") in ("Ready for Review","Approved for Publishing","Published") and claim.get("claim_id")==SOURCE_CLAIM and claim.get("output_id")==SOURCE and claim.get("state")=="settled" and claim.get("job_id")==source.get("remotion_job_id") and (claim.get("terminal_proof") or {}).get("status")=="completed","source_completion_unverified")
    require(source.get("final_file_url") and source.get("studio_preview_url") and source.get("output_caption") and o.get("output_caption")==source.get("output_caption"),"copy_changed")
    require(b.get("Timing_Status")=="Ready" and str(b.get("Render_Total_Frames"))=="900" and b.get("Composition_ID")=="ChicagoShiningPhotoSequence" and b.get("Voiceover_URL") and b.get("Voiceover_URL")==sb.get("Voiceover_URL"),"prepared_audio_timing_changed")
    require(isinstance(o.get("render_clip_list"),list) and len(o["render_clip_list"])==4 and o["render_clip_list"]==source.get("render_clip_list"),"prepared_clips_changed")
    require((o.get("selected_assets") or {}).get("authority")=="studio_owner_uploaded_exact_source","source_authority_changed")
def selftest():
    n=13102;oid,rid,platform,kind=TARGETS[n]
    b={"Timing_Status":"Ready","Render_Total_Frames":900,"Composition_ID":"ChicagoShiningPhotoSequence","Voiceover_URL":"existing"}
    o={"id":oid,"airtable_record_id":rid,"platform":platform,"studio_output_type":kind,"output_number":n,"content_number":2482,"output_status":"In Production","render_status":"Ready for Render","publish_status":"Not Ready","do_not_publish":False,"auto_publish_enabled":False,"output_caption":"caption","error_messages":b,"render_clip_list":[{"i":i} for i in range(4)],"selected_assets":{"authority":"studio_owner_uploaded_exact_source"}}
    source={**o,"id":SOURCE,"render_status":"Rendered","output_status":"Ready for Review","remotion_job_id":"original","final_file_url":"existing","studio_preview_url":"existing"}
    c={"claim_id":SOURCE_CLAIM,"output_id":SOURCE,"state":"settled","job_id":"original","terminal_proof":{"status":"completed"}}
    validate(n,o,source,c,[])
    for patch in ({"do_not_publish":True},{"scheduled_post_date":"date"},{"render_clip_list":[]},{"remotion_job_id":"old"},{"production_approved_at":"date"},{"output_caption":"changed"},{"auto_publish_enabled":True}):
        try:validate(n,{**o,**patch},source,c,[])
        except RuntimeError:pass
        else:raise AssertionError("unsafe fixture admitted")
    try:validate(n,o,source,c,[{"claim_id":"old"}])
    except RuntimeError:pass
    else:raise AssertionError("claim already present")
    print("ADLER_R4_4632_SELFTEST=PASS")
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
        return o,src,c
    def health():
        h=get(LOCAL+"/health");w=get(LOCAL+"/admin/workload",headers=rh)
        require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False and h.get("studio_concurrent_render_trial") is True and h.get("studio_concurrent_render_claim_protocol")==1 and h.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
        require(w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("queued_jobs")==0 and w.get("active_jobs")==0,"governor_fence")
        r=get("http://127.0.0.1:3333/health")
        require(r.get("ok") is True and isinstance(r.get("remotionExecutionCapacity"),dict) and r["remotionExecutionCapacity"].get("available",0)>=1,"renderer_capacity")
    for n in TARGETS:
        before=state(n)
        health()
        require(state(n)==before,"canonical_drift")
        marker=RUNNER/("issue4632-adler-r4-"+str(n)+"-once.json")
        with marker.open("x",encoding="utf-8") as f:
            json.dump({"output":n,"at":datetime.now(timezone.utc).isoformat()},f);f.flush();os.fsync(f.fileno())
        with requests.Session() as session:
            session.trust_env=False
            response=session.post(LOCAL+"/stages/r4",headers=rh,json={"output_record_id":TARGETS[n][1],"extra":{"dry_run":False}},timeout=180,allow_redirects=False)
        require(response.ok,"r4_http_unconfirmed")
        result=response.json().get("details",{}).get("run") or {}
        after=one("platform_outputs","id",TARGETS[n][0]);c=rows("studio_render_claims_4403","output_id",TARGETS[n][0])
        require(preserve(after)==preserve(before[0]),"publication_fields_changed")
        require(len(c)==1 and c[0].get("state") in ("attached","settled") and c[0].get("job_id")==after.get("remotion_job_id")==result.get("job_id") and result.get("processed") is True,"r4_claim_unconfirmed")
        print("ADLER_R4_4632="+json.dumps({"output":n,"status":"original_prepared_package_admitted","job_id":c[0]["job_id"]}),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("ADLER_R4_4632_BLOCKED="+reason,flush=True);sys.exit(1)
