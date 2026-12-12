"""One bounded owner-directed operational resume of the two existing requests.
Use only the deployed normal producer API. Never write output or approval state.
"""
import json
import os
import re
import sqlite3
from pathlib import Path

ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
LOCAL="http://127.0.0.1:3350"
PUBLIC="https://pipeline.chicagoshining.com"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
EXPECTED="5eb754d6be8f5c92df75a35a329b34abe859c8ca"
REASON="Recovery fanout requires separate safety verification before publishing."
TARGETS=[
 (11795,"recJE7BVpbljA81GJ","recXnqQlYlirl8rq3","238adf1d-beba-45ad-9805-04b58a236b10","69d861aa-72c1-473e-902f-4aa066ab1d98","spj-b3893866f208"),
 (11799,"rec06a8dT0K7pUtLs","reckg3BEi1io8ccaS","11808f3a-35e7-47d6-a314-aac2fe45b330","09ccb0f2-f498-496e-b3fe-6bb53eed0fd1","spj-044dd57ee7df"),
 (11807,"recqZzvvUa8SGmLgD","rece11x39EIwqowrT","5d7430bd-88e1-4f60-a0bd-472469ea2f73","4305c0f7-2807-46f2-801c-7a8254cfc8e4","spj-e4fd94296196"),
]

def require(ok,reason):
    if not ok:
        raise ValueError(reason)

def main():
    import requests
    from dotenv import dotenv_values
    conf=dotenv_values(ROOT/".env")
    require(str(conf.get("SUPABASE_URL","")).rstrip("/")==PROJECT,"wrong_project")
    secret=conf.get("PIPELINE_RUNNER_SHARED_SECRET")
    key=conf.get("SUPABASE_SERVICE_ROLE_KEY")
    require(bool(secret) and bool(key),"credential_unavailable")
    headers={"apikey":key,"Authorization":"Bearer "+key}
    versions=[]
    for host in (LOCAL,PUBLIC):
        response=requests.get(host+"/health",timeout=15,allow_redirects=False)
        require(response.status_code==200,"health_unavailable")
        h=response.json()
        require(h.get("ok") is True and h.get("studio_native_gallery_fanout_release_4522") is True
          and h.get("studio_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True
          and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False
          and h.get("recovery_producer_only_enabled") is not True,"runner_not_authoritative")
        versions.append(h.get("version"))
    require(bool(versions[0]) and versions[0]==versions[1],"runner_version_mismatch")
    path=Path(str(conf.get("STUDIO_GOVERNOR_DB_PATH") or ""))
    require(path.is_absolute() and path.is_file(),"governor_path_unavailable")
    def rows(table,**params):
        response=requests.get(PROJECT+"/rest/v1/"+table,headers=headers,params=params,timeout=20,allow_redirects=False)
        require(response.status_code==200,"canonical_read_failed")
        value=response.json()
        require(isinstance(value,list),"canonical_shape")
        return value
    def queue(rid):
        with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=5) as db:
            db.execute("PRAGMA query_only=ON")
            return db.execute("SELECT state,token IS NOT NULL,lease_until IS NOT NULL FROM producer_jobs WHERE request_id=?",(rid,)).fetchall()
    results=[]
    for n,oid,rid,uuid,parent,job_id in TARGETS:
        req=rows("production_requests",id="eq."+uuid,select="id,airtable_record_id,promoted_content_item_id,request_status,variant_status,production_job,variant_manifest",limit=2)
        out=rows("platform_outputs",airtable_record_id="eq."+oid,select="*",limit=2)
        require(len(req)==len(out)==1,"exact_identity_missing")
        q=req[0];o=out[0];j=q.get("production_job") or {};bag=o.get("error_messages") or {}
        require(q.get("airtable_record_id")==rid and q.get("promoted_content_item_id")==parent and o.get("content_item_id")==parent and o.get("output_number")==n and o.get("platform")=="Facebook" and o.get("platform_output_type")=="Facebook Photo Set","identity_changed")
        if o.get("do_not_publish") is False and bag.get("SM_4522_Fanout_Media_Verification"):
            results.append({"output":n,"result":"already_released"});continue
        state=queue(rid)
        if state and state[0][0] in ("running","queued"):
            results.append({"output":n,"result":"already_admitted","queue":state[0][0]});continue
        require(state in ([],[("paused",0,0)]),"unexpected_governor_state")
        require(q.get("request_status")=="Promoted" and q.get("variant_status")=="Ready" and q.get("variant_manifest",{}).get("complete") is True and j.get("job_id")==job_id and j.get("step")=="done","production_request_changed")
        require(o.get("do_not_publish") is True and o.get("publish_hold_reason")==REASON and o.get("publish_hold_source")=="pipeline" and bag.get("Publish_Hold_Reason")==REASON
          and o.get("output_status")=="Ready for Review" and o.get("render_status")=="Native Photo Route" and o.get("review_status")=="Pending Review" and o.get("publish_status")=="Not Ready"
          and o.get("auto_publish_enabled") is False and o.get("publish_retry_eligible") is False
          and not any(o.get(k) for k in ("test_run_id","scheduled_post_date","studio_scheduled_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","publish_asset_url"))
          and o.get("selected_assets",{}).get("production_request_record_id")==rid and o.get("selected_clip_count")==({11795:4,11799:4,11807:8}[n]),"held_output_changed")
        link=rows("production_request_outputs",platform_output_id="eq."+o["id"],select="production_request_id,content_item_id,platform,enabled,aspect_ratio",limit=2)
        require(len(link)==1 and link[0]=={"production_request_id":uuid,"content_item_id":parent,"platform":"Facebook","enabled":True,"aspect_ratio":"4:5"},"destination_changed")
        marker=ROOT/(".issue4522-exact-resume-"+rid)
        if marker.exists():
            results.append({"output":n,"result":"prior_explicit_admission_requires_reconciliation"});continue
        # Existing producer governor also deduplicates concurrent cron admission.
        try:
            with marker.open("x",encoding="ascii") as f:
                f.write(job_id+"\n");f.flush();os.fsync(f.fileno())
        except FileExistsError:
            results.append({"output":n,"result":"prior_explicit_admission_requires_reconciliation"});continue
        response=requests.post(LOCAL+"/jobs/studio-produce/resume",headers={"X-Pipeline-Secret":secret},json={"production_request_record_id":rid},timeout=45,allow_redirects=False)
        require(response.status_code==202,"resume_http_"+str(response.status_code))
        reply=response.json()
        require(reply.get("ok") is True and reply.get("accepted") is True and reply.get("production_request_record_id")==rid,"resume_not_accepted")
        results.append({"output":n,"result":"admitted","queued":reply.get("queued") is True,"already_running":reply.get("already_running") is True})
        print("MIAMI4522_ADMISSION="+json.dumps(results[-1]),flush=True)
    print("MIAMI4522_RECEIPT="+json.dumps({"results":results,"runner_version":versions[0],"approval_actions":0,"provider_actions":0}),flush=True)

if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        msg=str(exc)
        print("MIAMI4522_STOP="+(msg if isinstance(exc,ValueError) and re.fullmatch(r"[A-Za-z0-9_]+",msg) else type(exc).__name__),flush=True)
        raise SystemExit(1)
