"""Exact read-only R5 pre-reservation evidence. No R5 submission or artifact allocation."""
import json, os, sys, re, logging
from pathlib import Path
from dotenv import load_dotenv
import requests

ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
RID="rec6NGQg3qr4aB4XP"
OID="f4d5f018-4ba5-47fe-a376-3bb8f5de3b02"
CLAIM="ced658f1-5df5-4b75-940c-39b57acc3080"
JOB="job-20261214192739-3c96d467-8b3a4e59bfe942439a23eb7e32a6f8fe"
def require(ok,reason):
    if not ok: raise RuntimeError(reason)
def emit(stage,status,reason=""):
    print("R5_PRECHECK_4632="+json.dumps({"output":13017,"stage":stage,"status":status,"reason":reason}),flush=True)
def main():
    stage="runtime"
    try:
        require((ROOT/".env").is_file(),"runtime_missing")
        os.chdir(ROOT)
        sys.path.insert(0,str(ROOT))
        load_dotenv(ROOT/".env",override=False)
        require(os.getenv("SUPABASE_URL","").rstrip("/")=="https://vkwvscgisqsbuwagdvtb.supabase.co","wrong_project")
        logging.disable(logging.CRITICAL)
        from airtable.client import AirtableClient
        from airtable.constants import PLATFORM_OUTPUTS_TABLE
        from render.concurrent_claim import snapshot,binding_from_output
        from render.concurrent_harvest import _read_bound_claim
        from render.selected_photo_harvest import read_status,read_terminal_proof,read_media
        from render.media_quality import render_contract,verify_rendered_media,MediaContractError,MediaProbeDeferred
        from render.settings import get_google_drive_folder_id
        from integrations.google_drive import GoogleDriveClient
        from studio_produce import workload_governor as governor
        emit(stage,"pass")
        def health():
            h=requests.get("http://127.0.0.1:3350/health",timeout=10).json()
            w=requests.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},timeout=10).json()
            r=requests.get("http://127.0.0.1:3333/health",timeout=10).json()
            require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False and governor.enabled(),"runner_governor")
            require(w.get("ok") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("active_jobs")==0 and w.get("active_worker_heavy")==0 and w.get("active_resource_slots",{}).get("r5_harvest",0)==0,"governor_busy")
            require(r.get("remotionActiveRenders")==0 and r.get("remotionInFlightJobs")==0 and r.get("remotionQueuedRenders")==0,"renderer_busy")
        stage="governor"
        health();emit(stage,"pass")
        stage="claim"
        client=AirtableClient()
        o=client.get_record(PLATFORM_OUTPUTS_TABLE,RID)
        row=snapshot(o)
        b=binding_from_output(o)
        c=_read_bound_claim(client,o,b)
        require(row.get("id")==OID and row.get("output_number")==13017 and row.get("render_status")=="Rendering" and row.get("output_status")=="In Production" and not row.get("final_file_url") and not row.get("studio_preview_url") and b["claim_id"]==CLAIM and b["job_id"]==JOB and c.get("artifact_reservation") is None and c.get("terminal_proof") is None,"claim_changed")
        emit(stage,"pass")
        stage="terminal"
        require(read_status(b)["status"]=="completed","not_completed")
        terminal=read_terminal_proof(b,"completed")
        require(terminal["artifact"]["size_bytes"]<=100*1024*1024,"diagnostic_size_bound")
        emit(stage,"pass")
        stage="contract"
        contract=render_contract(o)
        require(isinstance(contract,dict),"missing_media_contract")
        emit(stage,"pass")
        stage="download"
        health()
        data=read_media(b,terminal)
        emit(stage,"pass")
        stage="encoded_probe"
        health()
        # Existing shared governor mediates the bounded temporary-file probe.
        with governor.resource_slot("r5_harvest",key=RID,limit=1,wait_seconds=0):
            receipt=verify_rendered_media(o,data,job_id=JOB)
        proof=json.loads(receipt.get("Studio_Media_Contract_Receipt_JSON") or "{}")
        require(proof.get("job_id")==JOB and proof.get("sha256")==terminal["artifact"]["sha256"] and proof.get("size_bytes")==terminal["artifact"]["size_bytes"],"receipt_mismatch")
        emit(stage,"pass")
        stage="drive_folder"
        folder=get_google_drive_folder_id(client)
        require(bool(re.fullmatch(r"[A-Za-z0-9_-]{10,200}",folder)),"folder_identity_unverified")
        emit(stage,"pass")
        stage="drive_read"
        d=GoogleDriveClient().get_file(folder,fields="id,mimeType,trashed,capabilities(canAddChildren)")
        require(d.get("id")==folder and d.get("mimeType")=="application/vnd.google-apps.folder" and not d.get("trashed") and d.get("capabilities",{}).get("canAddChildren") is True,"folder_not_writable")
        emit(stage,"pass")
        stage="readback"
        current=client.get_record(PLATFORM_OUTPUTS_TABLE,RID)
        require(snapshot(current)==row and _read_bound_claim(client,current,b)==c,"canonical_drift")
        emit(stage,"pass")
    except Exception as exc:
        # Only static, non-secret categories leave the host.
        raw=str(exc)
        media_prefix="Studio encoded media integrity guard: "
        if raw.startswith(media_prefix):
            value=raw[len(media_prefix):]
            prefixes=("missing explicit audio intent","missing saved render inputs","missing planned frames/fps","saved render frame count mismatch","Story is not the independently planned duration","requested voiceover","requested music","encoded duration","encoded geometry","encoded frame count","encoded audio","expected one encoded video stream","ffprobe could not read","media probe unavailable")
            reason=next((x for x in prefixes if value.startswith(x)),"media_contract_other")
        elif raw in {"runtime_missing","wrong_project","runner_governor","governor_busy","renderer_busy","claim_changed","not_completed","diagnostic_size_bound","missing_media_contract","receipt_mismatch","folder_identity_unverified","folder_not_writable","canonical_drift"}:
            reason=raw
        elif isinstance(exc,requests.HTTPError) and exc.response is not None:
            reason="http_"+str(exc.response.status_code)
        else:
            reason=type(exc).__name__
        emit(stage,"blocked",reason)
    print("R5_PRECHECK_4632_COMPLETE=true",flush=True)
if __name__=="__main__": main()
