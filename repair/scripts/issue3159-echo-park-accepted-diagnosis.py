"""Read-only diagnosis of the accepted Echo Park recovery. No replay or writes."""
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import subprocess
import sys
import tempfile
from collections import Counter

import requests
from dotenv import load_dotenv

BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
REQUEST="recp4apT5iDDfphbh"
PARENT="recnsuB2LUYKwygWI"
PAIR={"recuqi61cNXruBSlf":11252,"recfaTw6FikZZzNg5":11253}
DIGEST="74db136af97d9f28c27cc8f95fc8248d316546b35bd54b0649c295eb5446c293"
SHA="58f4f2d485d0131a77f8beadcaebe1749a0c0dd3a7bbd844fdfe3229d22f76f7"
CREATED=1795633269
STAGES={"storage_preflight","original_provider_get","audited_pitch_preserving_pace","normalize",
        "normalized_duration_and_peak","revision_readback","persist_prepared_checksum","checksum_bound_storage",
        "cache_or_identity"}
def require(v,reason):
    if not v: raise RuntimeError(reason)

def summarize_log(path):
    if not path.is_file():return {"present":False,"stages":[]}
    with path.open("rb") as f:
        f.seek(max(0,path.stat().st_size-4*1024*1024))
        tail=f.read(4*1024*1024).decode("utf-8","replace")
    counts=Counter()
    for line in tail.splitlines():
        match=re.search(r"story_rearm_deferred output=(rec[A-Za-z0-9]{14}) stage=([a-z_]+) error_type=([A-Za-z0-9_]+)",line)
        if match and match[1] in PAIR and match[2] in STAGES:
            counts[(PAIR[match[1]],match[2],match[3] if match[3] in {"StoryVoiceoverError","RuntimeError","ValueError","RequestException","TimeoutError","HTTPError"} else "Other")]+=1
    return {"present":True,"stages":[{"output":n,"stage":s,"error_type":t,"count":c} for (n,s,t),c in sorted(counts.items())]}

def main():
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    require(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    if not os.getenv("PORT"):os.environ["PORT"]="3350"
    sys.path.insert(0,str(BASE))
    from studio_produce.story_history_recovery import HISTORY_RECOVERY,download_audited_history
    from studio_produce.story_voiceover import story_text,fingerprint
    from studio_produce import workload_governor as g
    require(g.enabled() and not g.recovery_read_only_active() and not g.circuit_open(),"governor_unavailable")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    def read(table,params):
        r=requests.get(PROJECT+"/rest/v1/"+table,params={**params,"limit":3},headers=sb,timeout=20,allow_redirects=False)
        require(r.status_code==200,"canonical_read_failed")
        return r.json()
    rows=read("platform_outputs",{"airtable_record_id":"in.("+",".join(PAIR)+")","select":"airtable_record_id,output_number,render_status,output_status,publish_status,review_status,scheduled_post_date,auto_publish_enabled,production_approved_at,published_at,remotion_job_id,final_file_url,studio_preview_url,error_messages,render_total_frames,selected_assets"})
    require(len(rows)==2 and {r["airtable_record_id"] for r in rows}==set(PAIR),"output_identity")
    for row in rows:
        require(row["output_number"]==PAIR[row["airtable_record_id"]] and row["auto_publish_enabled"] is False
            and row["publish_status"]=="Not Ready" and row["review_status"] is None
            and all(not row[k] for k in ("scheduled_post_date","production_approved_at","published_at")),"publication_fence")
    job=read("production_requests",{"airtable_record_id":"eq."+REQUEST,"select":"production_job"})
    require(len(job)==1 and job[0]["production_job"]["job_id"]=="spj-0e8e0ebc1337","job_identity")
    marker=BASE/"outage3159-story11252-once.json"
    require(marker.is_file() and marker.stat().st_size<=16384,"accepted_marker_missing")
    data=json.loads(marker.read_text(encoding="utf-8"))
    require(data["request"]==REQUEST and data["job"]=="spj-0e8e0ebc1337" and data["sha256"]==SHA,"marker_identity")
    dbpath=Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    require(dbpath.is_absolute() and dbpath.is_file(),"queue_db_missing")
    with sqlite3.connect(dbpath.resolve().as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        queue=db.execute("SELECT state FROM producer_jobs WHERE request_id=?",(REQUEST,)).fetchall()
    w=requests.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]},timeout=15).json()
    require(w.get("ok") is True and w.get("database_circuit_phase")=="closed" and w.get("max_jobs")==2 and w.get("combined_heavy_active",99)<=2,"governor_contract")
    def receipt(row):
        v=(row.get("error_messages") or {}).get("Studio_Story_Voiceover_Receipt_JSON") or {}
        for _ in range(3):
            if isinstance(v,str):v=json.loads(v)
        require(isinstance(v,dict),"receipt_shape")
        return v
    state={"request":REQUEST,"job_step":job[0]["production_job"].get("step"),
        "queue_states":[r[0] for r in queue],"accepted_marker_present":True,
        "paused":w["paused_jobs"],"active":w["active_jobs"],"circuit":"closed",
        "outputs":[{"output":r["output_number"],"render_status":r["render_status"],"output_status":r["output_status"],
          "narration_state":receipt(r).get("state"),"has_final_file":bool(r["final_file_url"]),"has_remotion_job":bool(r["remotion_job_id"])} for r in rows]}
    print("ECHO3159_STATE="+json.dumps(state),flush=True)
    log=Path.cwd()/"Deployment Logs"/"Local Services"/"hidden-pipeline-runner.err.log"
    print("ECHO3159_LOG="+json.dumps(summarize_log(log)),flush=True)
    if all(receipt(r).get("state")=="verified" for r in rows):
        print("ECHO3159_HISTORY="+json.dumps({"status":"already_verified_no_provider_read"}),flush=True)
    else:
        p=read("content_items",{"airtable_record_id":"eq."+PARENT,"select":"extras"})
        require(len(p)==1,"parent_identity")
        e=p[0]["extras"];text=story_text(e["Voiceover_Script"]);voice=e["Voice_ID"]
        history=HISTORY_RECOVERY[PARENT]
        require(history["fingerprint"]==DIGEST and history["sha256"]==SHA and history["created_at"]==CREATED
            and fingerprint(PARENT,voice,text,10.0)==DIGEST,"history_identity")
        # Exact historical GET only. No synthesize, upload, normalization or rearm.
        raw=download_audited_history(history,text,voice)
        require(hashlib.sha256(raw).hexdigest()==SHA,"history_checksum")
        with tempfile.TemporaryDirectory(prefix="echo3159-original-") as d:
            path=Path(d)/"original.mp3";path.write_bytes(raw)
            duration=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=nk=1:nw=1",str(path)],timeout=20))
            proc=subprocess.run(["ffmpeg","-hide_banner","-nostats","-xerror","-i",str(path),"-af","volumedetect","-f","null","NUL"],capture_output=True,text=True,timeout=30)
            peak=re.search(r"max_volume:\s*(-?[0-9.]+) dB",proc.stderr)
            require(proc.returncode==0 and peak is not None,"original_decode")
        print("ECHO3159_HISTORY="+json.dumps({"status":"verified_original","sha256":SHA,"bytes":len(raw),
            "duration":duration,"peak_db":float(peak[1]),"duration_contract":2<=duration<=9.9,
            "pace_candidate":1.35<=duration<2.2 and float(peak[1])>=-24}),flush=True)
    print("ECHO3159_READONLY=PASS",flush=True)
if __name__=="__main__":
    try:main()
    except Exception as e:
        print("ECHO3159_ERROR="+(str(e) if isinstance(e,RuntimeError) and re.fullmatch(r"[a-z_]+",str(e)) else type(e).__name__),flush=True)
        sys.exit(1)
