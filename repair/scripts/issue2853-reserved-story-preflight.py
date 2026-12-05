"""Protected, read-only preflight for the three reserved NYC Stories (#2853).
No provider generation, output/approval/queue/schedule mutation or storage upload.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import tempfile
import subprocess
import requests
from dotenv import load_dotenv

BASE = Path.cwd() / "Services" / "pipeline-runner" / "service"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
TARGETS = {
    11399: ("recGIBxhrpFsFmOId", 2346, "2026-12-23T00:33:00+00:00"),
    11404: ("recGWbCjBIVt7B7nG", 2347, "2026-12-23T19:15:00+00:00"),
    11405: ("recLsIWmTB2oKGlNA", 2347, "2026-12-22T08:41:00+00:00"),
}
PARENTS = {
    2346: ("rec4dPzGEJe0WbZpv", "recWz4cmYNpDuxbsy", "spj-fc7ae4feb567"),
    2347: ("rec8vqR7UnviPMoH7", "recrGxlPy9WgeIGGu", "spj-a595651785f9"),
}
FINGERPRINT = "aab9bf8503392847c34bc90bdc5c61b1d39e764fd6bf55e364026b8aa331089a"
ORIGINAL_SHA = "0151636fb93bcd6e04f1914df25a5615d83c8ecf587201bce36992b40fa7f988"
ORIGINAL_AT = 1795672407

def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)

def get(url, headers, params=None, max_bytes=1048576):
    with requests.get(url,headers=headers,params=params,timeout=(5,25),stream=True,allow_redirects=False) as res:
        require(res.status_code==200,"read_http_failed")
        data=bytearray()
        for chunk in res.iter_content(65536):
            data.extend(chunk)
            require(len(data)<=max_bytes,"read_budget")
        return bytes(data)

def decode(value):
    for _ in range(3):
        if isinstance(value,dict):
            return value
        if not isinstance(value,str):
            break
        try:
            value=json.loads(value)
        except ValueError:
            value=json.loads(value.replace('\\\"','"'))
    return {}

def main():
    require((BASE/".env").is_file(),"runner_env_missing")
    load_dotenv(BASE/".env",override=False)
    require(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    def table(name,params):
        result=json.loads(get(PROJECT+"/rest/v1/"+name,sb,params))
        require(isinstance(result,list),"table_read_invalid")
        return result
    def one(name,params):
        rows=table(name,{**params,"limit":2})
        require(len(rows)==1,"row_identity")
        return rows[0]
    def targets():
        return {int(row["output_number"]):row for row in table("platform_outputs",{
            "output_number":"in.(11399,11404,11405)","select":"*","limit":4})}
    rows=targets()
    require(set(rows)==set(TARGETS),"target_set")
    from datetime import datetime
    for n,(ident,number,date) in TARGETS.items():
        row=rows[n]
        require(row["airtable_record_id"]==ident and row["content_number"]==number
            and row["format"]=="Story" and row["output_status"]=="In Production"
            and row["render_status"]=="Blocked"
            and datetime.fromisoformat(row["scheduled_post_date"])==datetime.fromisoformat(date)
            and not any(row.get(k) for k in ("published_at","platform_post_url","final_file_url","remotion_job_id"))
            and row.get("review_status") not in ("Approved","Final Approved"),"target_revision_drift")
        bag=row.get("error_messages") or {}
        require(not any(bag.get(k) for k in ("Platform_Post_ID","Platform_Media_ID","IG_Story_Container_ID",
            "IG_Story_Post_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At",
            "Publish_Locked_At")) and all(str(bag.get(k) or "") in ("","0") for k in
            ("Publish_Attempt_Count","Studio_Publish_Dispatch_Count")),"publish_attempt_evidence")
    parent_rows={}
    queue={}
    path=Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    require(path.is_absolute() and path.is_file(),"governor_db_missing")
    with sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        for number,(parent,request,job) in PARENTS.items():
            p=one("content_items",{"airtable_record_id":"eq."+parent,"select":"id,airtable_record_id,content_number,extras"})
            q=one("production_requests",{"airtable_record_id":"eq."+request,"select":"airtable_record_id,production_job"})
            require(p["content_number"]==number and (q["production_job"] or {}).get("job_id")==job,"parent_or_job_drift")
            parent_rows[number]=p
            local=db.execute("SELECT state FROM producer_jobs WHERE request_id=?",(request,)).fetchall()
            queue[number]={"canonical_step":q["production_job"].get("step"),"local_states":[x[0] for x in local]}
    receipt=decode((rows[11404].get("error_messages") or {}).get("Studio_Story_Voiceover_Receipt_JSON"))
    require(receipt.get("state")=="failed" and receipt.get("fingerprint")==FINGERPRINT
        and not receipt.get("sha256"),"failed_receipt_drift")
    require(not decode((rows[11405].get("error_messages") or {}).get("Studio_Story_Voiceover_Receipt_JSON")),"sibling_receipt_drift")
    extra=parent_rows[2347]["extras"]
    text=next(" ".join(s.split()) for s in re.findall(r".+?[.!?]+(?=\s|$)",extra["Voiceover_Script"].strip(),flags=re.S) if 3<=len(s.split())<=20)
    voice=extra["Voice_ID"]
    require(text=="Tiny blooms, big city.","story_script_drift")
    require(hashlib.sha256(json.dumps([PARENTS[2347][0],voice,text,10.0],separators=(",",":")).encode()).hexdigest()==FINGERPRINT,"fingerprint_drift")
    # Independent historical evidence was already registered by #3237. Re-read
    # the exact provider recording, not a new paid request or nearest match.
    headers={"xi-api-key":os.environ["ELEVENLABS_API_KEY"],"Accept":"application/json"}
    base="https://api.elevenlabs.io/v1/history"
    page=json.loads(get(base,headers,{"voice_id":voice,"model_id":"eleven_multilingual_v2",
        "source":"TTS","search":text,"date_after_unix":ORIGINAL_AT,"date_before_unix":ORIGINAL_AT+1,"page_size":20}))
    matches=[x for x in page.get("history",[]) if x.get("text")==text and x.get("voice_id")==voice
        and x.get("source")=="TTS" and x.get("model_id")=="eleven_multilingual_v2" and x.get("date_unix")==ORIGINAL_AT]
    require(page.get("has_more") is False and len(matches)==1,"provider_history_not_unique")
    item=matches[0].get("history_item_id","")
    require(re.fullmatch(r"[A-Za-z0-9_-]{8,128}",item),"provider_history_identity")
    raw=get(base+"/"+item+"/audio",{**headers,"Accept":"audio/mpeg"},max_bytes=8388608)
    require(hashlib.sha256(raw).hexdigest()==ORIGINAL_SHA,"original_sha_drift")
    # Exercise the already-deployed pitch-preserving recovery, on temporary
    # local bytes only. No normalization service, storage, or receipt write.
    sys.path.insert(0,str(BASE))
    from studio_produce.story_history_recovery import fit_short_audited_history
    fitted=fit_short_audited_history(raw,{"sha256":ORIGINAL_SHA})
    with tempfile.TemporaryDirectory(prefix="2853-reserved-story-") as d:
        path=Path(d)/"voice.mp3"
        path.write_bytes(fitted)
        duration=float(subprocess.check_output(["ffprobe","-v","error","-show_entries","format=duration","-of","default=nk=1:nw=1",str(path)],timeout=20))
        result=subprocess.run(["ffmpeg","-hide_banner","-nostats","-xerror","-i",str(path),"-af","volumedetect","-f","null",os.devnull],capture_output=True,text=True,timeout=30)
        peak=re.search(r"max_volume:\s*(-?[0-9.]+) dB",result.stderr)
        require(result.returncode==0 and peak and 2<=duration<=9.9 and float(peak.group(1))>=-24,"paced_audio_invalid")
    require(targets()==rows,"canonical_rows_changed")
    print("RESERVED_STORY_PREFLIGHT="+json.dumps({"outputs":sorted(rows),"queue":queue,
        "high_line":{"original_sha256":ORIGINAL_SHA,"paced_sha256":hashlib.sha256(fitted).hexdigest(),
        "duration":duration,"peak_db":float(peak.group(1))},
        "gantry":"prior_cancelled_sibling_and_ambiguous_attempt_do_not_recreate",
        "reservation_dates_unchanged":True,"writes":0}),flush=True)

if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__
        print("RESERVED_STORY_PREFLIGHT_ERROR="+reason,flush=True)
        sys.exit(1)
