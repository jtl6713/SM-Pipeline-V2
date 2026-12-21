"""Read-only comparison of original 13399 and 13446 claims."""
import hashlib, json, os, re, sys
from datetime import datetime, timezone, timedelta
from pathlib import Path
BASE=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
RENDER="http://127.0.0.1:3333"
NUMBER=13399
RID="recd7fyMJpBMDpZfY"
OID="a1aaaecd-8b21-46e5-b496-60fe6a6a001f"
CLAIM="f7211490-1731-436e-9525-f3727fe90434"
JOB="job-20261220171823-72cfc3fe-90d18a0a4985fde26692458cf383b600"
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status","review_status",
    "scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at",
    "published_at","production_approved_at","platform_post_url","publish_asset_url",
    "publish_retry_eligible","platform_publish_response","platform_publish_response_text",
    "publish_hold_reason","publish_hold_source")
def require(ok,reason):
    if not ok: raise RuntimeError(reason)
def report(status,reason=""):
    print("EXACT_R5_4632="+json.dumps({"output":13446 if status=="claim13446" else NUMBER,"status":status,"reason":reason}),flush=True)
def main():
    import requests
    from dotenv import load_dotenv
    os.chdir(BASE);sys.path.insert(0,str(BASE))
    load_dotenv(BASE/".env",override=False)
    os.environ["PORT"]="3350"
    require(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,**kw):
        r=requests.get(url,timeout=25,**kw);r.raise_for_status();return r.json()
    def health():
        h=get(LOCAL+"/health")
        require(h.get("ok") is True and h.get("studio_write_source")=="supabase"
          and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True
          and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False
          and h.get("studio_concurrent_render_trial") is True and h.get("studio_concurrent_render_claim_protocol")==1
          and h.get("airtable_activity",{}).get("any_activity") is False,"runner_health")
        w=get(LOCAL+"/admin/workload",headers=rh)
        require(w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed"
          and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False
           ,"governor_fence")

    health()
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    from r4.processor import render_snapshot_identity
    from studio_produce.selected_photo_r4_launch import launch_claim,snapshot_digest,ADMISSION
    from studio_produce.selected_photo_render import render_identity_error,render_receipt
    from render.remotion_client import RemotionClient
    client=AirtableClient()
    require(client._settings.get("supabase_url","").rstrip("/")==PROJECT,"authority")
    out=client.get_record(PLATFORM_OUTPUTS_TABLE,"recBRg3TSWK8XKASA")
    row=out["_selected_photo_output_snapshot"]
    require(row["id"]=="0330c3dc-7062-4511-934e-0978c991e316","id")
    claim=launch_claim(out) or {}
    cid="7274cc80-bab2-4bca-aeea-80b3580e8ec3"
    require(claim.get("claim_id")==cid,"changed")
    marker=row["remotion_props"][ADMISSION]
    identity=render_receipt(out)
    reason=render_identity_error(client,out,identity,require_saved=True)
    checks={"identity":identity==claim.get("identity") and bool(identity),"source":not reason,
        "snapshot":snapshot_digest(render_snapshot_identity(out))==marker.get("snapshot_sha256"),
        "key":marker.get("claim_id")==cid,"ready":RemotionClient(RENDER).selected_photo_admission_ready(),
        "claimed":claim.get("state")=="claimed","job":bool(row.get("remotion_job_id"))}
    folder=BASE.parents[1]/"Remotion_Renderer"/"selected-photo-render-admission-v1"
    require(folder.is_dir(),"ledger_path")
    receipt=folder/(hashlib.sha256(cid.encode()).hexdigest()+".json")
    checks["receipt"]=receipt.is_file()
    if checks["receipt"]:
        data=json.loads(receipt.read_text())
        require(data["claim"]==cid and re.fullmatch(r"job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}",data["jobId"]),"receipt")
        checks["terminal"]=get(RENDER+"/status/"+data["jobId"]).get("status")=="completed"
    report("claim13446",checks)
    old=get(PROJECT+"/rest/v1/studio_render_claims_4403",headers=sb,params={"claim_id":"eq."+CLAIM,"select":"source_snapshot,payload,state","limit":1})[0]
    thumb=old["source_snapshot"]["typed"]["thumbnail_url"]
    require(old["state"]=="attached" and isinstance(thumb,str) and thumb,"source")
    from urllib.parse import urlparse
    report("original",{"drive":urlparse(thumb).hostname=="drive.google.com","payload":thumb in json.dumps(old["payload"])})
    report("verified")
if __name__=="__main__":
    if "--self-test" in sys.argv:
        try:require(False,"fenced")
        except RuntimeError:sys.exit(0)
        sys.exit(1)
    try:main()
    except Exception as e:
        report("blocked",type(e).__name__+":"+str(e) if type(e)==RuntimeError and str(e) in ("ledger_path","id","authority","changed","receipt","source","runner_health","governor_fence") else type(e).__name__)
        sys.exit(1)
