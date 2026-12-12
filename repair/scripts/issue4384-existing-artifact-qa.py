"""Independent, bounded GET-only encoded-media audit of the exact #4384 cohort."""
import base64
import hashlib
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import zlib
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler

PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
PROFILE = "3d0d5221-9e53-4513-972c-67b70963a97d"
NUMBERS = list(range(11692,11710)) + list(range(11722,11764))
PIN = "ffceeb7a119dfd99205640591c1f799bd6a19dfc44af0e1b939e483a721ce45d"
MAX_BYTES = 64 * 1024 * 1024
TOTAL_BYTES = 1100 * 1024 * 1024

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

OPENER = build_opener(NoRedirect())

def require(condition, reason):
    if not condition:
        raise ValueError(reason)

def obj(value):
    return json.loads(value) if isinstance(value, str) else value

def receipt(row):
    return obj(row["error_messages"]["Studio_Media_Contract_Receipt_JSON"])

def binding(row):
    p = receipt(row)
    return "|".join(str(x) for x in (row["output_number"],row["airtable_record_id"],
        row["content_item_id"],p["sha256"],p["size_bytes"]))

def validate_rows(rows):
    require(sorted(r["output_number"] for r in rows)==NUMBERS,"cohort_identity")
    require(len({r["content_item_id"] for r in rows})==10,"parent_identity")
    require(all(r["content_profile_id"]==PROFILE and not r.get("test_run_id")
                and r["render_status"]=="Rendered" and r["review_status"]=="Approved"
                for r in rows),"lifecycle_identity")
    digest=hashlib.sha256("\n".join(binding(r) for r in sorted(rows,key=lambda r:r["output_number"])).encode()).hexdigest()
    require(digest==PIN,"artifact_identity_changed")
    require(sum(receipt(r)["size_bytes"] for r in rows)<=TOTAL_BYTES,"cohort_byte_budget")
    return sorted(rows,key=lambda r:r["output_number"])

def read_rows():
    require(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"project_unverified")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    require(bool(key),"credential_unavailable")
    query=urlencode({"select":"output_number,airtable_record_id,content_item_id,content_profile_id,render_status,review_status,test_run_id,studio_preview_url,error_messages,render_total_frames",
                    "output_number":"in.("+",".join(map(str,NUMBERS))+")","limit":"61"})
    req=Request(PROJECT+"/rest/v1/platform_outputs?"+query,
                headers={"apikey":key,"Authorization":"Bearer "+key},method="GET")
    with OPENER.open(req,timeout=30) as response:
        data=response.read(32*1024*1024+1)
    require(len(data)<=32*1024*1024,"canonical_response_budget")
    return validate_rows(json.loads(data))

def validate_url(url):
    u=urlsplit(url)
    require(u.scheme=="https" and u.netloc=="media.chicagoshining.com"
            and bool(u.path) and not u.query and not u.fragment,"preview_url_identity")

def download(url,path,size,digest):
    validate_url(url)
    require(type(size) is int and 0<size<=MAX_BYTES and re.fullmatch(r"[0-9a-f]{64}",digest),"receipt_bytes_identity")
    req=Request(url,headers={"User-Agent":"chicagoshining-studio-api/publish-dispatch"},method="GET")
    h=hashlib.sha256(); count=0
    with OPENER.open(req,timeout=45) as response, path.open("wb") as f:
        require(response.status==200,"preview_http")
        while chunk:=response.read(128*1024):
            count+=len(chunk)
            require(count<=size,"preview_size_exceeded")
            h.update(chunk);f.write(chunk)
    require(count==size and h.hexdigest()==digest,"preview_checksum_mismatch")

def command(args):
    p=subprocess.run(args,capture_output=True,text=True,timeout=150,check=False)
    require(p.returncode==0,"decoder_failed")
    return p.stdout,p.stderr

def probe(path, contract):
    meta=json.loads(command(["ffprobe","-v","error","-count_frames","-show_streams",
                              "-show_format","-of","json",str(path)])[0])
    video=[s for s in meta["streams"] if s["codec_type"]=="video"]
    audio=[s for s in meta["streams"] if s["codec_type"]=="audio"]
    require(len(video)==1,"video_stream_count")
    v=video[0]
    require(v["width"]==contract["width"] and v["height"]==contract["height"],"geometry_mismatch")
    require(int(v["nb_read_frames"])==contract["frames"],"frame_count_mismatch")
    seconds=float(v.get("duration") or meta["format"]["duration"])
    require(math.isfinite(seconds) and abs(seconds-contract["seconds"])<=max(1/contract["fps"],0.035)+0.005,"duration_mismatch")
    required=any(contract["required_audio"].values())
    require(not required or len(audio)==1,"required_audio_missing")
    args=["ffmpeg","-nostdin","-hide_banner","-xerror","-i",str(path),
          "-map","0:v:0","-vf","blackdetect=d=0.5:pix_th=0.10,freezedetect=n=-60dB:d=2"]
    if audio:
        args+=["-map","0:a:0","-af","silencedetect=n=-40dB:d=1,volumedetect"]
    log=command(args+["-f","null","-"])[1]
    def db(name):
        m=re.search(name+r":\s*(-?\d+(?:\.\d+)?)\s*dB",log)
        return float(m.group(1)) if m else None
    peak,mean=db("max_volume"),db("mean_volume")
    require(not required or (peak is not None and mean is not None and peak>-35 and mean>-50),"encoded_audio_too_quiet")
    return {"frames":contract["frames"],"seconds":round(seconds,3),"width":v["width"],
            "height":v["height"],"audio_streams":len(audio),"peak_db":peak,"mean_db":mean,
            "black_segments":len(re.findall(r"black_start:",log)),
            "freeze_segments":len(re.findall(r"freeze_start:",log)),
            "silent_segments":len(re.findall(r"silence_start:",log)),
            "individual_stems_verified":False,"creative_visual_review_verified":False}

def audit_row(row):
    p=receipt(row); c=p["contract"]; url=row["studio_preview_url"]
    require(url==p["preview_url"] and c["frames"]==row["render_total_frames"],"receipt_preview_or_plan_mismatch")
    require(isinstance(c["required_audio"],dict) and set(c["required_audio"])=={"music","voiceover"} and
            all(type(v) is bool for v in c["required_audio"].values()),"audio_contract_invalid")
    require(c["width"]==1080 and c["height"]==1920 and 0<c["frames"]<=3600 and c["fps"]==30,
            "video_contract_invalid")
    with tempfile.TemporaryDirectory(prefix="qa4384-") as tmp:
        path=Path(tmp)/"existing.mp4"
        download(url,path,p["size_bytes"],p["sha256"])
        result=probe(path,c)
    return {"output":row["output_number"],"technical":"verified",**result}

def export_manifest():
    # Only on the already-authorized Ops host. Never export credentials or the full error bag.
    from dotenv import load_dotenv
    load_dotenv(Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service\.env"),override=False)
    rows=read_rows()
    clean=[]
    for row in rows:
        p=receipt(row)
        clean.append({**{k:v for k,v in row.items() if k!="error_messages"},
            "error_messages":{"Studio_Media_Contract_Receipt_JSON":{
                k:p[k] for k in ("sha256","size_bytes","contract","preview_url")}}})
    print(base64.b64encode(zlib.compress(json.dumps(clean,separators=(",",":")).encode())).decode())

def audit_rows():
    if os.environ.get("SUPABASE_SERVICE_ROLE_KEY"):
        return read_rows()
    from issue4384_protected_manifest import collect
    return validate_rows(collect(Path(__file__)))

def main():
    rows=audit_rows()
    results=[]
    for row in rows:
        try:
            result=audit_row(row)
        except Exception as exc:
            reason=str(exc)
            result={"output":row["output_number"],"technical":"unverified",
                    "reason":reason if isinstance(exc,ValueError) and re.fullmatch(r"[a-z_]+",reason) else type(exc).__name__}
        results.append(result)
        print("QA4384_OUTPUT="+json.dumps(result,sort_keys=True),flush=True)
    after=audit_rows()
    stable=all((binding(a),a["studio_preview_url"],receipt(a)["contract"])==
               (binding(b),b["studio_preview_url"],receipt(b)["contract"]) for a,b in zip(rows,after))
    passed=sum(r["technical"]=="verified" for r in results)
    summary={"count":len(results),"technical_verified":passed,"artifact_binding_stable":stable,
             "production_writes":0,"render_submissions":0,"approval_changes":0,"publication_changes":0,
             "individual_stems_verified":False,"creative_visual_review_verified":False}
    print("QA4384_SUMMARY="+json.dumps(summary,sort_keys=True),flush=True)
    require(stable and passed==60,"technical_acceptance_incomplete")

def self_test():
    assert len(NUMBERS)==60 and len(set(NUMBERS))==60 and 11710 not in NUMBERS
    for url in ("http://media.chicagoshining.com/a","https://media.chicagoshining.com.evil/a",
                "https://media.chicagoshining.com/a?token=x"):
        try: validate_url(url)
        except ValueError: pass
        else: raise AssertionError("invalid URL accepted")
    validate_url("https://media.chicagoshining.com/a")
    with tempfile.TemporaryDirectory(prefix="qa4384-test-") as tmp:
        path=Path(tmp)/"fixture.mp4"
        command(["ffmpeg","-nostdin","-v","error","-f","lavfi","-i","color=c=red:s=1080x1920:r=30:d=1",
                 "-f","lavfi","-i","sine=frequency=440:duration=1","-c:v","libx264","-pix_fmt","yuv420p",
                 "-c:a","aac","-shortest",str(path)])
        c={"width":1080,"height":1920,"frames":30,"fps":30,"seconds":1,"required_audio":{"music":True,"voiceover":False}}
        assert probe(path,c)["frames"]==30
        try: probe(path,{**c,"frames":31})
        except ValueError as e: assert str(e)=="frame_count_mismatch"
        else: raise AssertionError("bad frame count accepted")
    print("QA4384_SELF_TEST=PASS")

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]: self_test()
    elif sys.argv[1:]==["--export-manifest"]: export_manifest()
    elif not sys.argv[1:]: main()
    else: raise SystemExit("invalid arguments")
