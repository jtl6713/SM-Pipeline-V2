"""Exact nonmutating diagnostic of #4632 King Tides and live capacity."""
import hashlib
import json
import os
from pathlib import Path
import sys
import time

PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL = "http://127.0.0.1:3350"
RENDER = "http://127.0.0.1:3333"
TARGET = "0ef706df-d6f5-4211-af79-2435162789d2"
JOB = "job-20261214035703-e29a1b79-43e9e135b96ec5135b7f75893027a23c"
DRIVE = "1Qu1gA4_EIJ2de6ldrbziwq_vequ8tkkt"
SHA = "cda438d4459cdbdf668d9c4c07ace7b4df65b555127292acc835bfece520337f"
CDN = "https://media.chicagoshining.com/studio/previews/item4/recZpT0I3h9BnmdMF/ITEM4-VARIANT-fill-crop-v2-recZpT0I3h9BnmdMF-b8f6c763c9274a2991-9x16-" + DRIVE + ".jpg"

def require(ok, why):
    if not ok:
        raise RuntimeError(why)

def terminal(payload):
    return (isinstance(payload, dict) and payload.get("jobId") == JOB
        and payload.get("status") == "failed" and not payload.get("childPid")
        and payload.get("holdsRemotionSlot") is not True
        and DRIVE in str(payload.get("error") or "")
        and "Download failed 500" in str(payload.get("error") or ""))

def digest(data):
    return len(data) == 387239 and hashlib.sha256(data).hexdigest() == SHA

def emit(tag, data):
    print(tag + "=" + json.dumps(data, separators=(",", ":")), flush=True)

def main():
    import requests
    from dotenv import load_dotenv
    path = Path.cwd() / "Services" / "pipeline-runner" / "service" / ".env"
    require(path.is_file(), "runner_env_missing")
    load_dotenv(path, override=False)
    require(os.environ.get("SUPABASE_URL","").rstrip("/") == PROJECT, "wrong_project")
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb = {"apikey": key, "Authorization": "Bearer " + key}
    rh = {"X-Pipeline-Secret": os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def read(url, headers=None, params=None, limit=2*1024*1024):
        with requests.get(url, headers=headers, params=params, timeout=(5,15), stream=True, allow_redirects=False) as res:
            status = res.status_code
            if status != 200:
                return status, b""
            body = bytearray()
            for chunk in res.iter_content(65536):
                body.extend(chunk)
                require(len(body) <= limit, "response_limit")
            return status, bytes(body)
    def obj(url, headers=None, params=None):
        status, data = read(url, headers, params)
        require(status == 200, "read_http_" + str(status))
        return json.loads(data)
    rows = obj(PROJECT+"/rest/v1/platform_outputs", sb,
        {"id":"eq."+TARGET,"select":"id,output_number,content_number,render_status,remotion_job_id,output_status,publish_status,do_not_publish,production_approved_at,published_at,studio_scheduled_at,scheduled_post_date,platform_post_url,platform_publish_response,render_clip_list,final_file_url,studio_preview_url","limit":2})
    require(len(rows)==1 and rows[0]["output_number"]==12838 and rows[0]["content_number"]==2451, "identity_changed")
    row=rows[0]
    if row["render_status"]!="Failed" or row["remotion_job_id"]!=JOB:
        emit("KING_TIDES_PREFLIGHT",{"state":"changed_reconcile","render_status":row["render_status"]})
        return
    require(row["output_status"]=="In Production" and row["publish_status"]=="Not Ready" and row["do_not_publish"] is False
        and not any(row.get(k) for k in ("production_approved_at","published_at","studio_scheduled_at","scheduled_post_date","platform_post_url","platform_publish_response","final_file_url","studio_preview_url")), "publication_or_artifact_fence")
    clips=row["render_clip_list"]
    matches=[c for c in clips if c.get("googleDriveFileId")==DRIVE and c.get("src")==CDN and c.get("mediaAssetRecordId")=="recqCr35Snur1JWv5"]
    require(len(clips)==10 and len(matches)==1,"source_manifest_changed")
    claims=obj(PROJECT+"/rest/v1/studio_render_claims_4403",sb,{"output_id":"eq."+TARGET,"select":"claim_id,state","limit":2})
    require(not claims,"new_claim_present_reconcile")
    status, raw=read(RENDER+"/status/"+JOB)
    proved=False
    if status==200:
        payload=json.loads(raw)
        proved=terminal(payload)
    proxy_status, proxy_bytes=read(LOCAL+"/internal/drive-media/"+DRIVE,rh,limit=1024*1024)
    cdn_status, cdn_bytes=read(CDN,limit=1024*1024)
    emit("KING_TIDES_PREFLIGHT",{"output":12838,"terminal_proof":proved,"renderer_http":status,
        "proxy_http":proxy_status,"proxy_exact_bytes":digest(proxy_bytes),"cdn_http":cdn_status,"cdn_exact_bytes":digest(cdn_bytes),
        "production_mutations":0})
    for i in range(12):
        h=obj(RENDER+"/health")
        c=h.get("remotionExecutionCapacity") or {}
        emit("RENDER_CAPACITY_SAMPLE",{"sample":i+1,"active":h.get("remotionActiveRenders"),"preparing":h.get("remotionPreparingJobs"),"configured":c.get("configured"),"effective":c.get("effective"),"reserved":c.get("reserved"),"available":c.get("available"),"reason":str(c.get("reason") or "")[:80]})
        if i<11:
            time.sleep(5)

if __name__ == "__main__":
    if "--self-test" in sys.argv:
        good={"jobId":JOB,"status":"failed","childPid":None,"holdsRemotionSlot":False,"error":"Download failed 500: "+DRIVE}
        assert terminal(good)
        for change in ({"status":"completed"},{"childPid":4},{"holdsRemotionSlot":True},{"jobId":"other"},{"error":"unknown"}):
            assert not terminal(dict(good,**change))
        assert not digest(b"")
        print("KING_TIDES_READ_ONLY_CONTRACT_PASS")
    else:
        try:
            main()
        except Exception as exc:
            print("KING_TIDES_DIAGNOSTIC_STOP="+type(exc).__name__)
            sys.exit(1)
