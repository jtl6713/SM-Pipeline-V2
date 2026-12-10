"""Exact legacy locator quarantine: no terminal-failure assertion, replay, publish or artifact deletion."""
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3333"
RUNNER="http://127.0.0.1:3350"
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services")
OUT="a5a8d654-fc8c-47a4-aa23-6e8b7eed072c"
JOB="job-20261125052526-923be5ce"
NAME="studio-PR-20261125013420-T2WFQA-instagram-reel.mp4"
HOLD="Music duration not verified; repair before rendering."
REV=datetime.fromisoformat("2026-12-09T21:27:04.003093+00:00")
ARCHIVE_SHA="a17a5d2568d2528283b152726874808850a884c35ab97210f1318d3d70eeb527"
OBS="48537183068/149119494208"
MARK="Studio_Legacy_Render_Quarantine_4403"
STATUS_URL="https://render.chicagoshining.com/status/"+JOB
RENDER_URL="https://render.chicagoshining.com/out/"+NAME
EMPTY=(None,"",False,0,"0","false","null")
FENCES=("production_approved_at","scheduled_post_date","studio_scheduled_at",
        "youtube_scheduled_publish_at","published_at","platform_post_url",
        "platform_publish_response","platform_publish_response_text","publish_asset_url",
        "platform_post_id","platform_media_id","publish_started_at","last_publish_attempt_at",
        "studio_publish_dispatch_at","publish_locked_at","publish_attempt_count",
        "studio_publish_dispatch_count","publish_next_retry_at","test_run_id",
        "final_file_url","studio_preview_url","review_status")
COUNTERS=("remotionActiveRenders","remotionInFlightJobs","remotionPreparingJobs","remotionQueuedRenders")
def need(value,reason):
    if not value: raise RuntimeError(reason)
def identity(row):
    need(row.get("id")==OUT and row.get("output_number")==11204
         and row.get("content_number")==2314 and row.get("airtable_record_id")=="reckOrfC0x6Ya652s"
         and row.get("platform")=="Instagram" and row.get("studio_output_type")=="Reel",
         "wrong_output")
    need(row.get("render_status")=="Blocked" and row.get("output_status")=="In Production"
         and row.get("publish_status")=="Not Ready" and row.get("do_not_publish") is True
         and row.get("auto_publish_enabled") is False and row.get("publish_retry_eligible") in (None,False)
         and row.get("publish_hold_reason")==HOLD and not any(row.get(k) not in EMPTY for k in FENCES),
         "hold_or_consumer_changed")
    b=row.get("error_messages")
    need(isinstance(b,dict) and b.get("Output_Filename")==NAME and b.get("Render_Status") in EMPTY
         and not any(b.get(k) not in EMPTY for k in ("Studio_R4_Render_Claim_4403",
             "Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324",
             "Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Studio_Render_Review_Hold_Active",
             "Final_File_ID","Studio_Preview_R2_Key","Remotion_Job_ID")),
         "unexpected_execution_owner")
    need(not any(v not in EMPTY for k,v in b.items() if re.search(
        r"container_id|media_id|post_id|approval_receipt|review_decision|publish.*attempt|publish.*dispatch|publish.*lock|publish_started|youtube_video_id|youtube_upload_id",k,re.I)),
         "provider_or_approval_evidence")
    return b
def receipt(at):
    return {"schema":"studio.legacy-render-quarantine.1","output_id":OUT,"output_number":11204,
            "original_job_id":JOB,"original_status_url":STATUS_URL,"original_render_url":RENDER_URL,
            "original_filename":NAME,"original_revision":REV.isoformat(),
            "classification":"missing_unverified_terminal","terminal_failure_proven":False,
            "replay_authorized":False,"publishing_authorized":False,"music_hold_preserved":True,
            "archive_sha256":ARCHIVE_SHA,"prior_observation":OBS,
            "observed_status_http":404,"archive_job_count":0,"archive_filename_count":0,
            "local_mp4_present":False,"local_props_present":False,"quarantined_at":at}
def patch_for(row,at):
    b=identity(row)
    need(MARK not in b and row.get("remotion_job_id")==JOB
         and b.get("Remotion_Status_URL")==STATUS_URL and b.get("Render_Server_URL")==RENDER_URL
         and datetime.fromisoformat(row["updated_at"])==REV,"original_revision_or_locator_changed")
    next_b=dict(b)
    next_b.pop("Remotion_Status_URL")
    next_b.pop("Render_Server_URL")
    next_b[MARK]=receipt(at)
    return {"remotion_job_id":None,"error_messages":next_b,"updated_at":at}
def already_quarantined(row):
    b=identity(row)
    m=b.get(MARK)
    if not isinstance(m,dict): return False
    at=m.get("quarantined_at")
    need(isinstance(at,str) and datetime.fromisoformat(at).tzinfo is not None,"invalid_quarantine_timestamp")
    need(m==receipt(at) and row.get("remotion_job_id") is None
         and "Remotion_Status_URL" not in b and "Render_Server_URL" not in b,
         "conflicting_quarantine_receipt")
    return True
def fixture():
    return dict(id=OUT,output_number=11204,content_number=2314,airtable_record_id="reckOrfC0x6Ya652s",
        platform="Instagram",studio_output_type="Reel",render_status="Blocked",output_status="In Production",
        publish_status="Not Ready",do_not_publish=True,auto_publish_enabled=False,publish_retry_eligible=None,
        publish_hold_reason=HOLD,remotion_job_id=JOB,updated_at=REV.isoformat(),
        remotion_props={"original":"retain"},error_messages={"Output_Filename":NAME,
            "Remotion_Status_URL":STATUS_URL,"Render_Server_URL":RENDER_URL,"Music_URL":"unchanged"})
def self_test():
    import copy
    row=fixture(); at="2026-12-10T11:40:00+00:00"; original=copy.deepcopy(row)
    p=patch_for(row,at); after={**row,**p}
    assert row==original and set(p)=={"remotion_job_id","error_messages","updated_at"}
    assert after["render_status"]=="Blocked" and after["do_not_publish"] is True
    assert after["remotion_props"]==row["remotion_props"] and after["publish_hold_reason"]==HOLD
    assert p["error_messages"]["Music_URL"]=="unchanged" and already_quarantined(after)
    assert p["error_messages"][MARK]["terminal_failure_proven"] is False
    assert p["error_messages"][MARK]["original_job_id"]==JOB
    for k,v in (("id","wrong"),("do_not_publish",False),("auto_publish_enabled",True),
                ("publish_status","Ready to Publish"),("render_status","Rendering"),
                ("updated_at",at),("platform_post_url","post"),("final_file_url","file"),
                ("remotion_job_id","other"),("publish_hold_reason","other"),("review_status","Approved")):
        try: patch_for({**row,k:v},at)
        except RuntimeError: pass
        else: raise AssertionError("accepted unsafe "+k)
    for k,v in (("Studio_R4_Render_Claim_4403",{"state":"attached"}),
                ("Studio_Selected_Photo_Render_Claim",{"state":"claimed"}),
                ("Publish_Attempt_Count",1),("Remotion_Status_URL","different")):
        bad=copy.deepcopy(row);bad["error_messages"][k]=v
        try: patch_for(bad,at)
        except RuntimeError: pass
        else: raise AssertionError("accepted unsafe "+k)
    print("QUARANTINE4403_SELF_TEST_PASS")
def main():
    import requests
    from dotenv import dotenv_values
    runner=ROOT/"pipeline-runner"/"service"
    renderer=ROOT/"Remotion_Renderer"
    config=dotenv_values(runner/".env")
    need(str(config.get("SUPABASE_URL","")).rstrip("/")==PROJECT,"wrong_project")
    key=config.get("SUPABASE_SERVICE_ROLE_KEY","") or ""
    secret=config.get("PIPELINE_RUNNER_SHARED_SECRET","") or ""
    need(len(key)>=32 and len(secret)>=16,"credentials_unavailable")
    sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":secret}
    endpoint=PROJECT+"/rest/v1/platform_outputs"
    def get(url,**kw):
        z=requests.get(url,timeout=15,allow_redirects=False,**kw)
        need(z.status_code==200,"readback_http")
        return z.json()
    def row():
        rows=get(endpoint,headers=sb,params={"select":"*","id":"eq."+OUT,"limit":2})
        need(isinstance(rows,list) and len(rows)==1,"canonical_identity")
        return rows[0]
    def inventory():
        z=requests.post(PROJECT+"/rest/v1/rpc/studio_4403_pretrial_inventory",
            headers=sb,json={},timeout=15,allow_redirects=False)
        need(z.status_code==200,"inventory_http")
        d=z.json()
        need(d.get("schema")=="studio.render-pretrial-inventory.1" and d.get("read_only") is True
             and d.get("activation_authorized") is False,"inventory_contract")
        return d
    def governor_idle():
        h=get(RUNNER+"/health")
        need(h.get("ok") is True and h.get("studio_write_source")=="supabase"
             and h.get("supabase_pipeline_writes") is True and h.get("workload_governor_enabled") is True
             and h.get("recovery_read_only") is False,"runner_not_ready")
        w=get(RUNNER+"/admin/workload",headers=rh)
        need(w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed"
             and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False
             and all(w.get(k)==0 for k in ("active_jobs","queued_jobs","active_worker_heavy")),"governor_busy")
        x=get(LOCAL+"/health")
        need(x.get("ok") is True and x.get("version")=="2026-12-09-4403-concurrent-memory-v1"
             and x.get("remotionMaxConcurrent")==1 and x.get("remotionExecutionCapacity",{}).get("enabled") is False
             and x.get("admissionFence",{}).get("admissionClosed") is False
             and all(x.get(k)==0 for k in COUNTERS)
             and x.get("admissionFence",{}).get("activeAcceptedOperations")==0,"renderer_busy_or_changed")
        need(isinstance(x.get("remotionJobs"),list) and not any(j.get("jobId")==JOB or j.get("filename")==NAME
                for j in x["remotionJobs"]),"historical_job_reappeared")
    def plain(p):
        return p.resolve()==p.absolute() and not p.is_symlink() and not getattr(p.stat(),"st_file_attributes",0)&0x400
    def exact_missing():
        props=renderer/"render-props";out=renderer/"out"
        need(all(p.is_dir() and plain(p) for p in (renderer,props,out)),"runtime_layout")
        a=props/"terminal-status-handoff-4403.json"
        need(a.is_file() and plain(a) and 0<a.stat().st_size<=32*1024*1024,"archive_unverified")
        raw=a.read_bytes()
        need(hashlib.sha256(raw).hexdigest()==ARCHIVE_SHA,"archive_hash_changed")
        d=json.loads(raw)
        need(d.get("schema")==1 and len(d.get("jobs",[]))==276 and len(d.get("evidence",[]))==276
             and not any(j.get("jobId")==JOB or j.get("filename")==NAME for j in d["jobs"])
             and not any(e.get("jobId")==JOB for e in d["evidence"]),"archive_identity_reappeared")
        x=requests.get(LOCAL+"/status/"+JOB,timeout=10,allow_redirects=False)
        need(x.status_code==404,"original_status_not_missing")
        need(not any(p.exists() or p.is_symlink() for p in (out/NAME,props/(JOB+".json"))),"original_file_reappeared")
    def claims_absent():
        c=get(PROJECT+"/rest/v1/studio_render_claims_4403",headers=sb,
              params={"select":"claim_id","output_id":"eq."+OUT,"limit":1})
        need(c==[],"canonical_claim_exists")
    before=row()
    if already_quarantined(before):
        i=inventory()
        print("QUARANTINE4403="+json.dumps({"state":"already_quarantined","output":11204,
            "canonical_quiescent":i["canonical_quiescent"],"no_render_or_publish":True}),flush=True)
        return
    at=datetime.now(timezone.utc).isoformat()
    patch=patch_for(before,at)
    governor_idle();exact_missing();claims_absent()
    i=inventory()
    need(i.get("active_outputs")==1 and i.get("other_unresolved")==1 and i.get("open_ledger")==0
         and all(i.get(k)==0 for k in ("ordinary_open_markers","ungrouped_selected","grouped_selected","orphan_markers","orphan_ledger")),
         "canonical_inventory_changed")
    same=get(endpoint,headers=sb,params={"select":"id","or":"(remotion_job_id.eq."+JOB+
             ",error_messages->>Output_Filename.eq."+NAME+")","limit":2})
    need(same==[{"id":OUT}],"legacy_identity_not_unique")
    need(row()==before,"canonical_row_changed")
    governor_idle();exact_missing()
    params={"id":"eq."+OUT,"output_number":"eq.11204","updated_at":"eq."+before["updated_at"],
        "remotion_job_id":"eq."+JOB,"render_status":"eq.Blocked","output_status":"eq.In Production",
        "publish_status":"eq.Not Ready","do_not_publish":"eq.true","auto_publish_enabled":"eq.false",
        "publish_hold_reason":"eq."+HOLD,"final_file_url":"is.null","studio_preview_url":"is.null",
        "production_approved_at":"is.null","studio_scheduled_at":"is.null","published_at":"is.null",
        "platform_post_url":"is.null","select":"*"}
    z=requests.patch(endpoint,headers={**sb,"Prefer":"return=representation"},params=params,
        json=patch,timeout=20,allow_redirects=False)
    need(z.status_code==200,"quarantine_cas_http_no_retry")
    changed=z.json()
    need(isinstance(changed,list) and len(changed)==1,"quarantine_cas_lost")
    after=row()
    expected={**before,**patch,"updated_at":after.get("updated_at")}
    need(after==expected and changed[0]==after and already_quarantined(after),"quarantine_readback_mismatch")
    claims_absent()
    i=inventory()
    print("QUARANTINE4403="+json.dumps({"state":"quarantined_missing_unverified_terminal",
        "output":11204,"original_job_id_preserved":True,"music_hold_preserved":True,
        "publication_fields_preserved":True,"canonical_quiescent":i["canonical_quiescent"],
        "active_outputs":i["active_outputs"],"open_ledger":i["open_ledger"],
        "no_render_or_publish":True}),flush=True)
    need(i["canonical_quiescent"] is True,"quarantine_recorded_other_inventory_not_quiescent")
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:self_test()
        elif not sys.argv[1:]:main()
        else:raise RuntimeError("unexpected_argument")
    except Exception as exc:
        reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__
        print("QUARANTINE4403_BLOCKED="+reason,flush=True)
        sys.exit(1)
