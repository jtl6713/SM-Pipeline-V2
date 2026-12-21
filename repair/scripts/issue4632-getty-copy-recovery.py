"""Bounded #4632 recovery: AI-decides copy for four actually delivered Getty videos.
No rendering, paid calls, Schedule/MAE mutation, creative approval or publication."""
import hashlib,json,os,re,sys
from pathlib import Path
from datetime import datetime,timezone
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PARENT="recduHSL1aE9tlFFB"; REQUEST="recvM3jIqO2vDNL1s"
TEXT="On this Getty texture hunt in Los Angeles, start by tracing travertine stone lines and shadow patterns."
SCRIPT_SHA="120c6c67fa9460b7308742ece90c418b481424a9f828159156f454e8f459d1e5"
AUDIO_SHA="6bb21322a1b0dba894699bab7b68ff92c2b66b5ee41a7d46bcebd06df590c612"
COVER_SHA="d4f6adaed697acb70346aa20f0d8ecfc7b126187a886ad7731a9da3910d3fc7d"
MEDIA_SHA="7d97c9f821a13bdf4c5d538a9d4939152c9e0ecd931a3c6f372988f426513707"; SIZE=4628549
CDN="https://media.chicagoshining.com/"; MARK="Studio_Getty_Copy_Recovery_4632"
TARGETS={
13006:("recS59J7z6GUtSQwA","Instagram","Reel","bb101d7c-ba88-4ee1-9b0a-78e628244fd6","Try a Getty Center texture hunt in Los Angeles. Look closely at the travertine stone lines and the patterns cast by shadows. What detail catches your eye first?"),
13024:("recM9vsDtvEGYWJ2E","TikTok","Video Draft","9a809390-4101-4808-be38-87d44fe2fd34","Next time you're at the Getty Center in Los Angeles, look closer. Trace the travertine stone lines and notice the shadow patterns. Which detail would you capture?"),
13025:("rec95bnFTmNvRTK91","Facebook","Reel","8838d6d0-424c-4d61-aafe-8cc0904ac40e","Take a closer look at the Getty Center in Los Angeles. The travertine stone lines and shadow patterns make a great starting point for an architectural texture hunt."),
13026:("rechAFV3rhdHBTzFf","YouTube","Short","d4971097-b5c5-4de9-82bf-a8144c3141e9","A closer look at the Getty Center in Los Angeles: follow the travertine stone lines and shadow patterns on this architectural texture hunt.")}
TAGS="#GettyCenter #LosAngeles #LAArchitecture #ArchitecturePhotography #LAShining"
YT="Getty Center, Los Angeles, LA Shining, architecture, travertine, texture hunt, shadow patterns, architectural photography, Los Angeles travel, Getty"
FENCES=("production_approved_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","publish_hold_reason","publish_hold_source","test_run_id")
BAG_FENCES=("Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Supabase_Approval_Receipt","Platform_Post_ID","YouTube_Video_ID","Publish_Started_At","Publish_Attempt_Count")
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def sha(b):return hashlib.sha256(b).hexdigest()
def has(x):return x not in (None,"",False,0,"false","0","null")
def validate_parent(p,r,a):
    e=p.get("extras") or {}; ev=a.get("evidence") or {}; rec=a.get("parent_receipt") or {}
    need(p.get("airtable_record_id")==PARENT and p.get("production_request_id")==r.get("id")
         and r.get("airtable_record_id")==REQUEST and r.get("request_status")=="Promoted"
         and r.get("promoted_content_item_id")==p.get("id")==a.get("parent_id")
         and e.get("Requested_Caption_Mode")=="AI decides" and e.get("Voiceover_Script")==TEXT
         and sha(TEXT.encode())==SCRIPT_SHA==rec.get("script_sha256")
         and ev.get("audio_sha256")==AUDIO_SHA==rec.get("audio_sha256")
         and ev.get("cover_sha256")==COVER_SHA and ev.get("paid_synthesis") is False
         and ev.get("paid_image_generation") is False,"parent_provenance")
    need(ev.get("cover_url")==CDN+"studio/previews/repairs/issue4632/getty/cover-9x16-"+COVER_SHA+".png","cover_identity")
def validate(n,o,c,p,a):
    rid,platform,kind,claim,caption=TARGETS[n]; b=o.get("error_messages") or {}
    need((o.get("output_number"),o.get("airtable_record_id"),o.get("platform"),o.get("studio_output_type"))==(n,rid,platform,kind)
         and o.get("content_item_id")==p.get("id") and o.get("content_profile_id")==p.get("content_profile_id")
         and o.get("output_title")=="Getty Texture Hunt" and b.get("Studio_Effective_Caption_Mode")=="AI decides","identity_or_copy_mode")
    need(o.get("output_status")=="Ready for Review" and o.get("render_status")=="Rendered"
         and o.get("publish_status") in (None,"","Not Ready") and o.get("review_status") in (None,"","Pending Review","Review Sent")
         and o.get("do_not_publish") is False and o.get("auto_publish_enabled") is not True
         and not any(has(o.get(k)) for k in FENCES) and not any(has(b.get(k)) for k in BAG_FENCES),"lifecycle_fence")
    need(not has(o.get("output_caption")) and not has(o.get("output_hashtags")) and MARK not in b,"already_has_copy_no_overwrite")
    qa=c.get("qa_receipt") or {}; t=c.get("terminal_proof") or {}; ar=c.get("artifact_reservation") or {}; art=t.get("artifact") or {}
    job=c.get("job_id"); preview=o.get("studio_preview_url")
    need(c.get("state")=="settled" and c.get("output_id")==o.get("id") and c.get("claim_id")==claim
         and re.fullmatch(r"job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}",job or "")
         and t.get("ok") is True and t.get("job_id")==job and t.get("claim_id")==claim and t.get("status")=="completed"
         and qa.get("status")=="technical_verified" and qa.get("preview_bytes_verified") is True
         and qa.get("job_id")==job and qa.get("claim_id")==claim and qa.get("output_id")==o.get("id")
         and qa.get("creative_approval") is False and qa.get("publishing_authorized") is False
         and art.get("sha256")==ar.get("sha256")==qa.get("sha256")==MEDIA_SHA
         and art.get("size_bytes")==ar.get("size_bytes")==qa.get("size_bytes")==SIZE
         and preview==CDN+str(qa.get("preview_key")) and o.get("remotion_job_id")==job
         and o.get("final_file_storage_status")=="Uploaded" and o.get("final_file_url")
         and o.get("thumbnail_url")==a["evidence"]["cover_url"],"artifact_or_independent_qa")
    need(o.get("updated_at") and isinstance(o.get("error_messages"),dict),"revision_missing")
def patch(n,o,c):
    _,_,kind,claim,caption=TARGETS[n]
    tags=YT if kind=="Short" else TAGS
    b=dict(o["error_messages"])
    b[MARK]={"origin":"ai_decides_verified_parent_editorial_copy","parent_script_sha256":SCRIPT_SHA,
        "render_claim_id":claim,"job_id":c["job_id"],"artifact_sha256":MEDIA_SHA,
        "previous_caption":o.get("output_caption"),"previous_hashtags":o.get("output_hashtags"),
        "creative_approval":False,"publishing_authorized":False,"recorded_at":datetime.now(timezone.utc).isoformat()}
    return {"output_caption":caption+"\n\n"+tags if kind!="Short" else caption,"output_hashtags":tags,"error_messages":b}
def unchanged(o,after,delta):
    return all(after.get(k)==v for k,v in delta.items()) and {k:v for k,v in after.items() if k not in (*delta,"updated_at")}=={k:v for k,v in o.items() if k not in (*delta,"updated_at")}
def self_test():
    n=13006; rid,pl,kind,claim,_=TARGETS[n];job="job-20261217000422-90c3ee23-fd80229cdb7a3abc2038ce7c84bd618b"
    cover=CDN+"studio/previews/repairs/issue4632/getty/cover-9x16-"+COVER_SHA+".png"
    p=dict(id="p",airtable_record_id=PARENT,production_request_id="r",content_profile_id="profile",extras={"Requested_Caption_Mode":"AI decides","Voiceover_Script":TEXT})
    r=dict(id="r",airtable_record_id=REQUEST,request_status="Promoted",promoted_content_item_id="p")
    a=dict(parent_id="p",parent_receipt={"script_sha256":SCRIPT_SHA,"audio_sha256":AUDIO_SHA},evidence={"audio_sha256":AUDIO_SHA,"cover_sha256":COVER_SHA,"cover_url":cover,"paid_synthesis":False,"paid_image_generation":False})
    o=dict(id="o",output_number=n,airtable_record_id=rid,platform=pl,studio_output_type=kind,content_item_id="p",content_profile_id="profile",output_title="Getty Texture Hunt",output_status="Ready for Review",render_status="Rendered",do_not_publish=False,final_file_url="drive",final_file_storage_status="Uploaded",studio_preview_url=CDN+"preview",thumbnail_url=cover,remotion_job_id=job,updated_at="revision",output_caption=None,output_hashtags=None,error_messages={"Studio_Effective_Caption_Mode":"AI decides"})
    artifact={"sha256":MEDIA_SHA,"size_bytes":SIZE};qa={**artifact,"status":"technical_verified","preview_bytes_verified":True,"job_id":job,"claim_id":claim,"output_id":"o","creative_approval":False,"publishing_authorized":False,"preview_key":"preview"}
    c=dict(state="settled",output_id="o",claim_id=claim,job_id=job,terminal_proof=dict(ok=True,job_id=job,claim_id=claim,status="completed",artifact=artifact),artifact_reservation=artifact,qa_receipt=qa)
    validate_parent(p,r,a);validate(n,o,c,p,a)
    delta=patch(n,o,c);assert unchanged(o,{**o,**delta,"updated_at":"new"},delta)
    assert not unchanged(o,{**o,**delta,"output_status":"Approved for Publishing"},delta)
    assert len(TAGS.split())==5 and len(YT.split(","))==10
    for bad in (dict(output_caption="human copy"),dict(output_hashtags="existing"),dict(do_not_publish=True),dict(production_approved_at="yes"),dict(scheduled_post_date="date"),dict(render_status="Rendering"),dict(studio_preview_url="unverified"),dict(error_messages={"Studio_Effective_Caption_Mode":"Manual"})):
        try:validate(n,{**o,**bad},c,p,a)
        except RuntimeError:pass
        else:raise AssertionError("unsafe row accepted")
    for bad in (dict(state="attached"),dict(qa_receipt={**qa,"creative_approval":True}),dict(qa_receipt={**qa,"sha256":"wrong"}),dict(qa_receipt={})):
        try:validate(n,o,{**c,**bad},p,a)
        except RuntimeError:pass
        else:raise AssertionError("unsafe claim accepted")
    print("GETTY_COPY_FIXTURE_PASS")
def main():
    import requests
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from studio_produce import workload_governor as g
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"];sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def req(method,url,headers=None,params=None,body=None):
        with requests.Session() as session:
            session.trust_env=False
            r=session.request(method,url,headers=headers,params=params,json=body,timeout=(10,45),allow_redirects=False)
            need(r.status_code==200,"canonical_http_"+str(r.status_code))
            return r.json()
    def one(table,**filters):
        result=req("GET",PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":2,**{k:"eq."+str(v) for k,v in filters.items()}})
        need(isinstance(result,list) and len(result)==1,"canonical_identity")
        return result[0]
    def health():
        h=req("GET","http://127.0.0.1:3350/health");w=req("GET","http://127.0.0.1:3350/admin/workload",rh)
        need(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase"
             and h.get("supabase_pipeline_writes") is True and h.get("recovery_read_only") is False and h.get("airtable_activity",{}).get("any_activity") is False
             and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed"
             and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id(),"health_or_governor")
    def source():
        p=one("content_items",airtable_record_id=PARENT);r=one("production_requests",airtable_record_id=REQUEST)
        a=one("studio_4632_getty_editorial_audit",parent_id=p["id"]);validate_parent(p,r,a)
        return p,r,a
    health()
    with g.exact_preparation_slot(wait_seconds=90) as owned:
        owned();health();p,r,a=source()
        before={}
        for n in TARGETS:
            o=one("platform_outputs",output_number=n);c=one("studio_render_claims_4403",output_id=o["id"])
            validate(n,o,c,p,a);before[n]=(o,c)
        for n,(o,c) in before.items():
            owned();health();need(source()==(p,r,a),"parent_drift")
            need(one("platform_outputs",id=o["id"])==o and one("studio_render_claims_4403",output_id=o["id"])==c,"output_or_claim_drift")
            delta=patch(n,o,c)
            result=req("PATCH",PROJECT+"/rest/v1/platform_outputs",{**sb,"Prefer":"return=representation"},
                {"id":"eq."+o["id"],"updated_at":"eq."+o["updated_at"],"output_status":"eq.Ready for Review","render_status":"eq.Rendered","output_caption":"is.null" if o.get("output_caption") is None else "eq."+o["output_caption"],"output_hashtags":"is.null" if o.get("output_hashtags") is None else "eq."+o["output_hashtags"],"production_approved_at":"is.null","publish_hold_reason":"is.null","published_at":"is.null","do_not_publish":"eq.false"},delta)
            need(len(result)==1,"cas_failed_no_retry")
            after=one("platform_outputs",id=o["id"])
            need(unchanged(o,after,delta) and one("studio_render_claims_4403",output_id=o["id"])==c,"readback_drift_no_retry")
            print("GETTY_COPY_4632="+json.dumps({"output":n,"status":"copy_complete","claim_id":c["claim_id"],"sha256":MEDIA_SHA,"creative_approval":False,"publishing_authorized":False}),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:self_test()
    else:
        try:main()
        except Exception as exc:
            code=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-zA-Z0-9_]+",str(exc)) else type(exc).__name__
            print("GETTY_COPY_BLOCKED="+code,flush=True);sys.exit(1)
