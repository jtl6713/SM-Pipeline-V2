"""One exact governed LA resume. Never delete or replace the original create-once marker."""
import json
import os
import re
import sqlite3
from pathlib import Path

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL = "http://127.0.0.1:3350"
RECORD = "recI4VVjfuoQLk1tO"
REQUEST = "ac943592-d4c9-4df4-8b58-0576a6ce46a3"
PARENT = "281ebc55-f695-4492-a1b6-9477ae90d5d2"
JOB = "spj-3ca53bcaeaaf"
EXPECTED = [11506,11507,11646,11647,11648,11649]
MARKER = ROOT / ".issue3094-la-2365-resume-v1"

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def main():
    import requests
    from dotenv import dotenv_values
    conf = dotenv_values(ROOT / ".env")
    require(str(conf.get("SUPABASE_URL", "")).rstrip("/") == PROJECT, "wrong_project")
    key = conf.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    secret = conf.get("PIPELINE_RUNNER_SHARED_SECRET") or ""
    require(len(key) >= 32 and bool(secret), "credential_unavailable")
    headers = {"apikey": key, "Authorization": "Bearer " + key}

    def health():
        values=[]
        for url in (LOCAL, "https://pipeline.chicagoshining.com"):
            r=requests.get(url+"/health",timeout=15,allow_redirects=False)
            require(r.status_code==200,"health_unavailable")
            h=r.json()
            require(h.get("ok") is True and h.get("service")=="pipeline-runner" and h.get("studio_write_source")=="supabase" and h.get("studio_runner_output_read_source")=="supabase" and h.get("workload_governor_enabled") is True,"runner_authority_unverified")
            require(h.get("recovery_read_only") is not True or (h.get("recovery_producer_only_enabled") is True and h.get("recovery_producer_scope")=="all_governed_requests"),"producer_admission_disabled")
            values.append(h.get("version"))
        require(bool(values[0]) and values[0]==values[1],"health_version_mismatch")
        return values[0]

    def rows(table, **params):
        r=requests.get(PROJECT+"/rest/v1/"+table,headers=headers,params=params,timeout=20,allow_redirects=False)
        require(r.status_code==200,"canonical_http_"+str(r.status_code))
        data=r.json()
        require(isinstance(data,list),"canonical_shape")
        return data

    def snapshot():
        parents=rows("production_requests",select="id,airtable_record_id,promoted_content_item_id,request_status,production_job,updated_at",id="eq."+REQUEST,limit=2)
        require(len(parents)==1,"parent_count")
        p=parents[0]; j=p["production_job"]
        require(p["airtable_record_id"]==RECORD and p["promoted_content_item_id"]==PARENT and p["request_status"]=="Promoted" and j.get("job_id")==JOB and j.get("step")=="stamp" and j.get("percent")==58 and not j.get("paused") and not j.get("error"),"parent_identity_changed")
        outputs=rows("platform_outputs",select="id,output_number,output_status,render_status,review_status,publish_status,do_not_publish,publish_hold_reason,auto_publish_enabled,publish_retry_eligible,remotion_job_id,final_file_url,studio_preview_url,published_at,platform_post_url,platform_publish_response,error_messages,updated_at,test_run_id",content_item_id="eq."+PARENT,order="output_number.asc",limit=8)
        require([o["output_number"] for o in outputs]==EXPECTED and len({o["id"] for o in outputs})==6,"destination_scope_changed")
        for o in outputs:
            require(o["output_status"]=="In Production" and not o["test_run_id"] and o["do_not_publish"] is False and not o["publish_hold_reason"] and o["auto_publish_enabled"] is False and o["publish_retry_eligible"] is False and o["publish_status"]=="Not Ready" and not any(o[k] for k in ("remotion_job_id","final_file_url","studio_preview_url","published_at","platform_post_url","platform_publish_response")) and o["review_status"] in (None,"","Pending Review"),"output_safety_changed")
            e=o["error_messages"] or {}
            require(e.get("Studio_3094_LA_Music_Source_Repair_v1") and e.get("Selected_Music_Media_Asset_ID")=="rectuNg9zTiPiF81G","music_repair_missing")
            if o["output_number"] in EXPECTED[2:]:
                require(o["render_status"]=="Blocked" and e.get("Studio_3094_LA_Music_Hold_Release_v1"),"released_hold_changed")
            else:
                require(o["render_status"]=="Waiting in Render Queue","story_state_changed")
        return p,outputs

    def paused():
        path=Path(str(conf.get("STUDIO_GOVERNOR_DB_PATH") or ""))
        require(path.is_absolute() and path.is_file(),"governor_path_unavailable")
        with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=5) as db:
            db.execute("PRAGMA query_only=ON")
            q=db.execute("SELECT state,token IS NOT NULL,lease_until IS NOT NULL,consecutive_yields,resume_requested FROM producer_jobs WHERE request_id=?",(RECORD,)).fetchall()
        require(q==[("paused",0,0,8,0)],"governor_state_changed")

    version=health()
    require(not MARKER.exists(),"prior_attempt_marker_present")
    before=snapshot()
    paused()
    require(snapshot()==before,"canonical_revision_changed")
    paused()
    # The same original #4436 marker is shared across every attempt.
    # Keep it on rejection, timeout or uncertain transport; never automatically retry.
    with MARKER.open("xb") as f:
        f.write((JOB+"\n").encode("ascii"));f.flush();os.fsync(f.fileno())
    print("LA_ADMISSION_MARKER_CREATED=true",flush=True)
    response=requests.post(LOCAL+"/jobs/studio-produce/resume",headers={"X-Pipeline-Secret":secret},json={"production_request_record_id":RECORD,"resume":True},timeout=45,allow_redirects=False)
    print("LA_RESUME_HTTP="+str(response.status_code),flush=True)
    require(response.status_code==202,"resume_not_accepted")
    reply=response.json()
    require(reply.get("ok") is True and reply.get("accepted") is True and reply.get("production_request_record_id")==RECORD,"exact_resume_not_accepted")
    print("LA_RESUME_RECEIPT="+json.dumps({"request":RECORD,"job":JOB,"accepted":True,"already_running":reply.get("already_running") is True,"queued":reply.get("queued") is True,"runner_version":version,"publish_actions":0}),flush=True)

if __name__=="__main__":
    try:
        main()
    except Exception as e:
        msg=str(e)
        print("LA_RESUME_STOP="+(msg if isinstance(e,ValueError) and re.fullmatch(r"[A-Za-z0-9_]+",msg) else type(e).__name__),flush=True)
        raise SystemExit(1)
