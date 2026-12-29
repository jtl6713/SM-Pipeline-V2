"""Resume exact existing C2837 only after atomic measured narration commit.
No provider calls, no media transfers, one exact ordinary checkpoint CAS, then native governed resume.
"""
import hashlib,json,os,re,sqlite3,sys,time,uuid
from pathlib import Path
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
PARENT="75070cfd-4eb8-4744-bfa0-4dc8e817b531"
REQUEST="86c477d7-02d1-40f0-afbe-b6db389b997e"
REQUEST_REC="recDjBvHsjWvnDhkx"
IDEA="70869994-66d2-4075-a0fd-13f5942f32f9"
IDEA_REC="receXw9ANdvNpEuDa"
PROFILE="3d0d5221-9e53-4513-972c-67b70963a97d"
JOB="spj-cf939221b517"
KEY="studio_c2837_measured_narration_recovery_v1"
IDS={"76a7a303-1a54-435d-963e-53636041de9b":14891,"bc500ea1-543d-4f95-92e3-39f0e1d17b50":14892,
     "7098782b-fdf9-4802-98df-a8a15689df56":14889,"3b787651-b8f3-4a16-8b54-e7182a23c4aa":14890,
     "609f8fee-b68f-4585-8aa6-45cd61c93411":14893,"6eb4a066-99fc-437d-a70d-d8c436567f72":14894}
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def mark(key,value="PASS"):print("RESUME2837_"+key+"="+str(value),flush=True)
def digest(text):return hashlib.sha256(text.encode()).hexdigest()
def verify_commit(p,r):
    s=p.get("recovery") or {}
    receipt=json.loads((p.get("details") or "").split("\n[runner-narration-v1] ",1)[1])
    need(p.get("content_number")==2837 and p.get("content_profile_id")==PROFILE and p.get("production_request_id")==REQUEST
         and p.get("voiceover_status")=="Generated" and p.get("voice_url") and p.get("drive_id"),"canonical_parent_not_generated")
    need(r.get("airtable_record_id")==REQUEST_REC and r.get("promoted_content_item_id")==PARENT and r.get("idea_candidate_id")==IDEA
         and r.get("request_status")=="Promoted","request_changed")
    need(s.get("state")=="committed" and s.get("producer_job")==JOB and s.get("parent_id")==PARENT and s.get("request_id")==REQUEST
         and s.get("scene_count")==10 and s.get("committed_at") and digest(r.get("production_notes") or "")==s["new_notes_sha256"]
         and digest(p.get("script") or "")==s["source_script_sha256"],"measured_commit_identity_changed")
    need(receipt.get("content_id")=="recRiGMF7I5W48ofR" and receipt.get("voice_id")=="xVQH621DS3eyBYrseRt5"
         and receipt.get("profile_id")==PROFILE and receipt.get("timeline_sha256")==s["new_timeline_sha256"]
         and receipt.get("script_sha256")==s["source_script_sha256"] and receipt.get("audio_sha256")==s["audio_sha256"]=="6b8ab96c7601e211dbf155f626131a6adfe530ba20dfe287e66a3fa6aaac09b1"
         and receipt.get("file_id")==p["drive_id"] and receipt.get("url")==p["voice_url"]
         and receipt.get("attempt")==s["original_lease"] and receipt.get("provider_receipts")==s["original_provider_receipts"]
         and len(receipt.get("provider_receipts") or [])==10,"narration_receipt_changed")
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
def local_ownerless(path,owned=None):
    with sqlite3.connect(path.resolve(strict=True).as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        db.execute("PRAGMA query_only=ON")
        db.execute("BEGIN")
        owners=db.execute("SELECT COUNT(*) FROM producer_jobs WHERE request_id IN (?,?)",(REQUEST_REC,REQUEST)).fetchone()[0]
        leases=db.execute("SELECT COUNT(*) FROM resource_leases WHERE lease_key IN (?,?,?) AND lease_until>? AND (token IS NULL OR token<>?)",(REQUEST_REC,REQUEST,IDEA_REC,time.time(),owned or "no_recovery_token")).fetchone()[0]
        receipts=db.execute("SELECT COUNT(*) FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(REQUEST_REC,JOB)).fetchone()[0]
        db.rollback()
    return owners==leases==receipts==0
def sqlite_busy(exc):
    code=getattr(exc,"sqlite_errorcode",None)
    if isinstance(code,int):return code & 255 in {sqlite3.SQLITE_BUSY,sqlite3.SQLITE_LOCKED}
    return str(exc).lower() in {"database is locked","database table is locked","database is busy"}
def check_latch(job):
    heal=job.get("heal") or {}
    need(job.get("job_id")==JOB and job.get("step")=="escalated" and job.get("route")=="uploaded:photo_sequence"
        and job.get("error")=="voiceover_claim_or_attempt_reconciliation_required" and not job.get("paused") and not job.get("lease_token")
        and "selected_photo_identity" not in job and heal.get("resume_count")==heal.get("max_resumes")==5
        and heal.get("last_step")=="blocked" and heal.get("last_block_error")==job["error"]
        and heal.get("escalated_at")=="2026-12-29T13:28:05.719Z" and job.get("updated_at")==heal["escalated_at"]
        and not heal.get("verified_c2837_narration_continuation"),"not_exact_narration_escalation")
def next_checkpoint(job,stage,step,with_step):
    check_latch(job)
    need(step=="stamp" and stage["state"]=="committed","normal_next_stage_not_stamp")
    heal={**job["heal"],"verified_c2837_narration_continuation":{
        "schema":"studio.c2837.narration-continuation.1","source_job":JOB,
        "authority":"owner_requested_verified_original_audio_repair","audio_sha256":stage["audio_sha256"],
        "timeline_sha256":stage["new_timeline_sha256"],"commit_at":stage["committed_at"],
        "previous_step":"escalated","previous_error":job["error"],"resume_count_preserved":5}}
    desired=with_step({**job,"heal":heal},step,error=None,detail="Verified original narration repaired; continue ordinary stamp")
    need(desired["job_id"]==JOB and all(desired["heal"].get(k)==v for k,v in job["heal"].items()),
        "continuation_history_changed")
    return desired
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
    def exact_snapshot():
        p=one("content_items",{"id":"eq."+PARENT,"select":"content_number,production_request_id,content_profile_id,voiceover_status,recovery:extras->"+KEY+",details:extras->>Voiceover_Normalization_Details,script:extras->>Voiceover_Script,drive_id:extras->>Voiceover_Google_Drive_File_ID,voice_url:extras->>Voiceover_URL"})
        r=one("production_requests",{"id":"eq."+REQUEST,"select":"airtable_record_id,idea_candidate_id,promoted_content_item_id,request_status,production_job,production_notes,updated_at"})
        i=one("idea_candidates",{"id":"eq."+IDEA,"select":"status,content_profile_id,hold:payload->>Studio_Hold_At"})
        need(i.get("status")=="Promoted" and i.get("content_profile_id")==PROFILE and not i.get("hold"),"idea_hold_or_identity_changed")
        verify_commit(p,r)
        mark("MEASURED_COMMIT_VERIFIED")
        o=rows("platform_outputs",{"content_item_id":"eq."+PARENT,"order":"id.asc","select":"id,output_number,platform,studio_output_type,output_status,render_status,review_status,do_not_publish,test_run_id,published_at,platform_post_url,remotion_job_id,production_approved_at,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,final_file_url,studio_preview_url,auto_publish_enabled,publish_hold_set_at,publish_hold_released_at,updated_at"})
        d=rows("production_request_outputs",{"production_request_id":"eq."+REQUEST,"enabled":"eq.true","order":"id.asc","select":"id,platform_output_id,scheduled_at,updated_at"})
        claims=rows("studio_render_claims_4403",{"output_id":"in.("+",".join(IDS)+")","state":"in.(claimed,attached)","select":"output_id"})
        available=scope(o,d,claims)
        stage=p["recovery"]
        from datetime import datetime,timezone
        stored={v["id"]:v for v in stage["destination_revisions"]}
        need(len(stored)==6 and all(x["id"] in stored and x["platform_output_id"]==stored[x["id"]]["output_id"]
              and ((x["scheduled_at"] is None and stored[x["id"]]["scheduled_at"] is None) or (x["scheduled_at"] is not None and stored[x["id"]]["scheduled_at"] is not None and datetime.fromisoformat(x["scheduled_at"].replace("Z","+00:00"))==datetime.fromisoformat(stored[x["id"]]["scheduled_at"].replace("Z","+00:00"))))
              for x in d),"posting_reservation_changed")
        job=r.get("production_job") or {}
        need(available,"output_or_claim_changed")
        check_latch(job)
        return p,r,o,d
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
    # Existing resume rejects escalated jobs even after a
    # verified technical correction. Use the ordinary exact canonical CAS
    # checkpoint exactly once, with original count/acknowledgement preserved.
    from config import load_settings
    try:
        settings=load_settings()
    except ValueError:
        need(not re.fullmatch(r"[0-9]+",os.environ.get("PORT","3350").strip()),"settings_error")
        os.environ["PORT"]="3350"  # isolated recovery child only
        settings=load_settings()
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as gov
    from studio_produce.context import load_request,load_parent,load_outputs,read_job,write_job,read_committed_fanout
    from studio_produce.job import with_step
    from studio_produce.steps import pick_resume_step
    from studio_produce.selected_photo_identity import needs_selected_photo_acceptance
    need(settings["supabase_url"]==PROJECT and gov.database_path().resolve(strict=True)==path.resolve(strict=True),"canonical_governor_path_changed")
    token=str(uuid.uuid4())
    for attempt in range(13):
        try:
            need(gov.enabled() and not gov.recovery_read_only_active() and not gov.admission_paused() and not gov.circuit_open(),"governor_health_fence")
            if not local_ownerless(path,token):
                mark("NO_FORCED_RESUME","existing_owner");return
            denial=[]
            if gov.claim_worker_heavy(IDEA_REC,token,denial=denial): break
            if denial and re.fullmatch(r"[a-z_]+",denial[0]):mark("CAPACITY_REASON",denial[0])
        except sqlite3.OperationalError as exc:
            name=getattr(exc,"sqlite_errorname","UNKNOWN")
            mark("SQLITE_ADMISSION_ERROR",name if re.fullmatch(r"[A-Z_]+",name) else "UNKNOWN")
            need(sqlite_busy(exc),"local_sqlite_nonretryable")
        if attempt==12:raise RuntimeError("governor_capacity_wait_expired")
        mark("CAPACITY_WAIT",attempt+1);time.sleep(25)
    mark("GOVERNOR_ADMITTED")
    try:
        p,r,o,d=exact_snapshot()
        job=r["production_job"]
        client=AirtableClient(settings)
        shaped=load_request(client,REQUEST_REC)
        need(read_job(shaped)==job and not needs_selected_photo_acceptance(shaped),"ordinary_request_checkpoint_identity_changed")
        parent=load_parent(client,shaped)
        need(parent and parent["id"]=="recRiGMF7I5W48ofR" and (parent.get("fields") or {}).get("Voiceover_URL")==p["voice_url"],"shaped_narration_changed")
        need(gov.renew_worker_heavy(IDEA_REC,token),"governor_lease_lost")
        outputs=load_outputs(client,REQUEST_REC,parent)
        need(len(outputs)==6 and {int(x["fields"]["Output_ID"]) for x in outputs}==set(IDS.values())
             and read_committed_fanout(client,shaped,parent,outputs),"normal_fanout_revalidation_failed")
        step=pick_resume_step(shaped,outputs,parent=parent,route=job["route"])
        desired=next_checkpoint(job,p["recovery"],step,with_step)
        # Verify the precise family again directly before atomic CAS. No new
        # requests, no render claims, no budget reset or owner-hold release.
        need(exact_snapshot()==(p,r,o,d),"canonical_scope_changed")
        need(local_ownerless(path,token) and gov.renew_worker_heavy(IDEA_REC,token)
             and not gov.admission_paused() and not gov.circuit_open(),"checkpoint_ownership_lost")
        response=requests.patch(PROJECT+"/rest/v1/production_requests",params={"id":"eq."+REQUEST,"updated_at":"eq."+r["updated_at"],"production_job->>job_id":"eq."+JOB,"production_job->>step":"eq.escalated","select":"id,production_job"},headers={"apikey":key,"Authorization":"Bearer "+key,"Prefer":"return=representation"},json={"production_job":desired,"updated_at":desired["updated_at"]},timeout=(5,20),allow_redirects=False)
        need(response.status_code==200 and len(response.json())==1 and response.json()[0].get("id")==REQUEST and response.json()[0].get("production_job")==desired,"ordinary_checkpoint_cas_unconfirmed")
        mark("VERIFIED_CONTINUATION_COMMITTED")
    finally:
        gov.release_worker_heavy(IDEA_REC,token)
    if not local_ownerless(path):
        mark("NO_FORCED_RESUME","existing_owner");return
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
        # Historical recovery budget and escalation are retained, not reset.
        job={"job_id":JOB,"step":"escalated","route":"uploaded:photo_sequence",
             "error":"voiceover_claim_or_attempt_reconciliation_required","updated_at":"2026-12-29T13:28:05.719Z",
             "heal":{"resume_count":5,"max_resumes":5,"last_step":"blocked",
                     "last_block_error":"voiceover_claim_or_attempt_reconciliation_required","escalated_at":"2026-12-29T13:28:05.719Z"}}
        stage={"state":"committed","audio_sha256":"a","new_timeline_sha256":"b","committed_at":"now"}
        nxt=next_checkpoint(job,stage,"stamp",lambda j,step,**kw:{**j,"step":step,**kw})
        assert nxt["heal"]["resume_count"]==5 and all(nxt["heal"][k]==v for k,v in job["heal"].items())
        for changed in ({**job,"step":"done"},{**job,"error":"other"},{**job,"paused":True},{**job,"heal":nxt["heal"]}):
            try:check_latch(changed)
            except RuntimeError:pass
            else:raise AssertionError("unsafe checkpoint accepted")
        assert sqlite_busy(sqlite3.OperationalError("database is locked"))
        assert not sqlite_busy(sqlite3.OperationalError("no such table"))
        mark("SELFTEST")
    else:
        try:main()
        except Exception as e:
            reason=str(e)
            mark("STOP",reason if re.fullmatch(r"[a-z_]+",reason) else type(e).__name__)
            sys.exit(1)
