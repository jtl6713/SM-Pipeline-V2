"""Resume exact existing C2645 only after atomic measured narration commit.
No provider calls, no media transfers, no direct queue/database mutation.
"""
import hashlib,json,os,re,sqlite3,sys,time
from pathlib import Path
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
PARENT="8aa53636-c01b-4c77-88cc-5041ee59c6d3"
REQUEST="311b34ad-457f-4c72-be2a-b7792212a89c"
REQUEST_REC="recNWDMB2dIIKChtH"
IDEA="3c22f263-37cd-44b4-a638-77a77f5b773a"
IDEA_REC="recJq5yUAnn4zV3xz"
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"
JOB="spj-054854ccfada"
KEY="studio_c2645_measured_narration_recovery_v1"
IDS={"2d5c1454-4846-480e-b66d-b19621593d84":13740,"e56c8992-a087-409c-a7b2-69757c5bfc23":13741,
     "8be4fbf0-1dac-484f-bad3-79b9b3daeb4b":13742,"fd7d12a9-4411-484f-be91-fef524c740a5":13743,
     "48354779-3d94-405e-b1d2-9525ec7c05e3":13744,"1977dfa2-467c-4a03-bfa8-9da0979752dc":13745}
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def mark(key,value="PASS"):print("RESUME2645_"+key+"="+str(value),flush=True)
def digest(text):return hashlib.sha256(text.encode()).hexdigest()
def verify_commit(p,r):
    s=p.get("recovery") or {}
    receipt=json.loads((p.get("details") or "").split("\n[runner-narration-v1] ",1)[1])
    need(p.get("content_number")==2645 and p.get("content_profile_id")==PROFILE and p.get("production_request_id")==REQUEST
         and p.get("voiceover_status")=="Generated" and p.get("voice_url") and p.get("drive_id"),"canonical_parent_not_generated")
    need(r.get("airtable_record_id")==REQUEST_REC and r.get("promoted_content_item_id")==PARENT and r.get("idea_candidate_id")==IDEA
         and r.get("request_status")=="Promoted","request_changed")
    need(s.get("state")=="committed" and s.get("producer_job")==JOB and s.get("parent_id")==PARENT and s.get("request_id")==REQUEST
         and s.get("scene_count")==7 and s.get("committed_at") and digest(r.get("production_notes") or "")==s["new_notes_sha256"]
         and digest(p.get("script") or "")==s["source_script_sha256"],"measured_commit_identity_changed")
    need(receipt.get("content_id")=="recfWCUmhh5Kgk0I9" and receipt.get("voice_id")=="hv8WzBOrsvuSUeIQGOCM"
         and receipt.get("profile_id")==PROFILE and receipt.get("timeline_sha256")==s["new_timeline_sha256"]
         and receipt.get("script_sha256")==s["source_script_sha256"] and receipt.get("audio_sha256")==s["audio_sha256"]
         and receipt.get("file_id")==p["drive_id"] and receipt.get("url")==p["voice_url"]
         and receipt.get("attempt")==s["original_lease"] and receipt.get("provider_receipts")==s["original_provider_receipts"]
         and len(receipt.get("provider_receipts") or [])==7,"narration_receipt_changed")
def scope(outputs,dests,claims):
    need(len(outputs)==len(dests)==6 and {o["id"] for o in outputs}==set(IDS)
         and {d["platform_output_id"] for d in dests}==set(IDS) and len({(o["platform"],o["studio_output_type"]) for o in outputs})==6,"duplicate_or_missing_outputs")
    need(all(o["output_number"]==IDS[o["id"]] and not o["do_not_publish"] and not o["test_run_id"]
             and not o["published_at"] and not o["platform_post_url"] for o in outputs),"output_identity_or_hold_changed")
    # No forced re-admission after another actor has begun work.
    available=all(o["output_status"]=="In Production" and o["review_status"]=="Pending Review" and o["render_status"] is None
                  and not any(o.get(k) for k in ("remotion_job_id","production_approved_at","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","final_file_url","studio_preview_url"))
                  and o.get("auto_publish_enabled") is False
                  and (not o.get("publish_hold_set_at") or (o.get("publish_hold_released_at") and o["publish_hold_released_at"]>=o["publish_hold_set_at"])) for o in outputs)
    return available and not claims
def local_ownerless(path):
    with sqlite3.connect(path.resolve(strict=True).as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        owners=db.execute("SELECT COUNT(*) FROM producer_jobs WHERE request_id IN (?,?)",(REQUEST_REC,REQUEST)).fetchone()[0]
        leases=db.execute("SELECT COUNT(*) FROM resource_leases WHERE lease_key IN (?,?,?) AND lease_until>?",(REQUEST_REC,REQUEST,IDEA_REC,time.time())).fetchone()[0]
        receipts=db.execute("SELECT COUNT(*) FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(REQUEST_REC,JOB)).fetchone()[0]
        db.rollback()
    return owners==leases==receipts==0
def main():
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(ROOT/".env")
    need(str(env.get("SUPABASE_URL") or "").rstrip("/")==PROJECT,"project_gate")
    key=str(env.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    secret=str(env.get("PIPELINE_RUNNER_SHARED_SECRET") or "").strip()
    path=Path(str(env.get("STUDIO_GOVERNOR_DB_PATH") or ""))
    need(key and secret and path.is_absolute(),"credential_or_governor_path_missing")
    def rows(table,params):
        response=requests.get(PROJECT+"/rest/v1/"+table,params={**params,"limit":7},
                              headers={"apikey":key,"Authorization":"Bearer "+key},timeout=(5,20),allow_redirects=False)
        need(response.status_code==200,"canonical_read_failed")
        need(len(response.content)<1024*1024,"response_bound")
        result=response.json();need(isinstance(result,list) and len(result)<=7,"result_bound")
        return result
    def one(table,params):
        found=rows(table,params);need(len(found)==1,"identity_not_unique")
        return found[0]
    p=one("content_items",{"id":"eq."+PARENT,"select":"content_number,production_request_id,content_profile_id,voiceover_status,recovery:extras->"+KEY+",details:extras->>Voiceover_Normalization_Details,script:extras->>Voiceover_Script,drive_id:extras->>Voiceover_Google_Drive_File_ID,voice_url:extras->>Voiceover_URL"})
    r=one("production_requests",{"id":"eq."+REQUEST,"select":"airtable_record_id,idea_candidate_id,promoted_content_item_id,request_status,production_job,production_notes"})
    i=one("idea_candidates",{"id":"eq."+IDEA,"select":"status,content_profile_id,hold:payload->>Studio_Hold_At"})
    need(i.get("status")=="Promoted" and i.get("content_profile_id")==PROFILE and not i.get("hold"),"idea_hold_or_identity_changed")
    verify_commit(p,r)
    mark("MEASURED_COMMIT_VERIFIED")
    o=rows("platform_outputs",{"content_item_id":"eq."+PARENT,"select":"id,output_number,platform,studio_output_type,output_status,render_status,review_status,do_not_publish,test_run_id,published_at,platform_post_url,remotion_job_id,production_approved_at,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,final_file_url,studio_preview_url,auto_publish_enabled,publish_hold_set_at,publish_hold_released_at"})
    d=rows("production_request_outputs",{"production_request_id":"eq."+REQUEST,"enabled":"eq.true","select":"id,platform_output_id,scheduled_at"})
    claims=rows("studio_render_claims_4403",{"output_id":"in.("+",".join(IDS)+")","state":"in.(claimed,attached)","select":"output_id"})
    available=scope(o,d,claims)
    stage=p["recovery"]
    from datetime import datetime,timezone
    stored={v["id"]:v for v in stage["destination_revisions"]}
    need(len(stored)==6 and all(x["id"] in stored and x["platform_output_id"]==stored[x["id"]]["output_id"]
          and datetime.fromisoformat(x["scheduled_at"].replace("Z","+00:00"))==datetime.fromisoformat(stored[x["id"]]["scheduled_at"].replace("Z","+00:00"))
          for x in d),"posting_reservation_changed")
    job=r.get("production_job") or {}
    if not available or job.get("step")!="escalated" or not local_ownerless(path):
        mark("NO_FORCED_RESUME","existing_progress_or_owner")
        return
    need(job.get("job_id")==JOB and job.get("error")=="voiceover_claim_or_attempt_reconciliation_required","job_identity_changed")
    h=requests.get("http://127.0.0.1:3350/health",timeout=(5,10),allow_redirects=False)
    need(h.status_code==200,"runner_health_unavailable")
    health=h.json()
    need(health.get("ok") and health.get("studio_write_source")=="supabase" and health.get("supabase_pipeline_writes")
         and health.get("workload_governor_enabled") and health.get("i1_durable_jobs") and not health.get("recovery_read_only"),"runner_health_fence")
    w=requests.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":secret},timeout=(5,10),allow_redirects=False)
    need(w.status_code==200,"governor_health_unavailable")
    workload=w.json()
    need(workload.get("ok") and workload.get("enabled") and workload.get("database_circuit_phase")=="closed"
         and not workload.get("admission_paused") and not workload.get("smv1_maintenance_active"),"governor_health_fence")
    need(local_ownerless(path),"owner_changed_before_resume")
    # Existing API handles the ordinary governed queue. Never retry an uncertain POST.
    response=requests.post("http://127.0.0.1:3350/jobs/studio-produce/resume",headers={"X-Pipeline-Secret":secret},
                           json={"production_request_record_id":REQUEST_REC},timeout=(5,30),allow_redirects=False)
    need(response.status_code==202,"normal_resume_not_accepted")
    result=response.json()
    need(result.get("accepted") is True and result.get("queued") is True and result.get("production_request_record_id")==REQUEST_REC,"normal_resume_receipt_unverified")
    mark("GOVERNED_RESUME_ACCEPTED")
if __name__=="__main__":
    if "--self-test" in sys.argv:
        need(len(IDS)==6 and len(set(IDS.values()))==6,"fixture")
        out=[{"id":k,"output_number":v,"platform":str(j),"studio_output_type":"Video","do_not_publish":False,"test_run_id":None,
              "published_at":None,"platform_post_url":None,"output_status":"In Production","review_status":"Pending Review","render_status":None,"auto_publish_enabled":False}
             for j,(k,v) in enumerate(IDS.items())]
        dest=[{"platform_output_id":k} for k in IDS]
        assert scope(out,dest,[])
        assert not scope(out,dest,[{}])
        assert not scope([{**out[0],"render_status":"Rendering"},*out[1:]],dest,[])
        mark("SELFTEST")
    else:
        try:main()
        except Exception as e:
            reason=str(e)
            mark("STOP",reason if re.fullmatch(r"[a-z_]+",reason) else type(e).__name__)
            sys.exit(1)
