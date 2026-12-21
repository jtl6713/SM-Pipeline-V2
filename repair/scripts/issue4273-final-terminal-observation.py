"""Read-only exact parent/governor and media observations; no approval or recovery authority."""
import hashlib
import json
import re
import sqlite3
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlparse

PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
REQUEST="rec6z2XqfKNBebQty"
JOB="spj-d20c8c7bcecf"
TARGETS={
    11439:("recpMq6F8OTaR3Znv","job-20261210041920-e6a83cbf-01605e86a371ca76582764e8c889857a",11600503,"abbb67f7df3e29e658197192dacfbd0b8685c43dbc78b33f067656d89373eec8",300),
    11629:("recpFyEvEMCB37NoH","job-20261209053750-3e3be0a8-be086d61c72ac4533b65bc5fe29bc5a8",12875065,"d530ec321adccdc7034c1681a5f14479584db02a7c6d4525d913b0a079901750",900),
    11666:("recbxH6ugLXhvTbQM","job-20261209055830-b9eab304-121d753239e96eda19fac16ceb2c1da1",11654591,"b7421a49bc3b6d77c75f49b9745f73b767e3ea2d9b01d71dd90976e56d42d069",300),
}

def need(ok,reason):
    if not ok:
        raise ValueError(reason)

def reason(exc):
    return str(exc) if isinstance(exc,ValueError) and re.fullmatch(r"[a-z_]+",str(exc)) else type(exc).__name__

def obj(v):
    return json.loads(v) if isinstance(v,str) else v or {}

def process(args):
    p=subprocess.run(args,capture_output=True,text=True,timeout=90)
    need(p.returncode==0,"decoder_failed")
    return p.stdout

def main():
    import requests
    from dotenv import dotenv_values
    conf=dotenv_values(ROOT/".env")
    need(str(conf.get("SUPABASE_URL","")).rstrip("/")==PROJECT,"wrong_project")
    key=conf.get("SUPABASE_SERVICE_ROLE_KEY") or ""
    need(len(key)>=32,"credentials_unavailable")
    headers={"apikey":key,"Authorization":"Bearer "+key}
    def rows(table,**params):
        response=requests.get(PROJECT+"/rest/v1/"+table,headers=headers,params=params,timeout=20,allow_redirects=False)
        need(response.status_code==200,"canonical_read_failed")
        data=response.json()
        need(isinstance(data,list),"canonical_shape_failed")
        return data
    def one(table,**params):
        data=rows(table,limit=2,**params)
        need(len(data)==1,"canonical_identity_failed")
        return data[0]
    def request():
        return one("production_requests",select="id,airtable_record_id,promoted_content_item_id,request_status,production_job,updated_at,test_run_id",airtable_record_id="eq."+REQUEST)
    def siblings(parent):
        return rows("platform_outputs",select="id,output_number,airtable_record_id,content_item_id,render_status,output_status,final_file_url,studio_preview_url,thumbnail_url,do_not_publish,updated_at,test_run_id",content_item_id="eq."+parent, test_run_id="is.null",order="output_number.asc",limit=8)
    report={"request":REQUEST,"job":JOB,"observation":"unverified","write_actions":0}
    try:
        parent=request()
        job=obj(parent["production_job"])
        need(job.get("job_id")==JOB and parent["request_status"]=="Promoted" and not parent.get("test_run_id"),"parent_identity_changed")
        children=siblings(parent["promoted_content_item_id"])
        need(len(children)==6 and len({x["id"] for x in children})==6,"destination_count_changed")
        ready=[x for x in children if x["render_status"]=="Rendered" and x["output_status"] in ("Ready for Review","Approved for Publishing","Published") and x["final_file_url"] and x["studio_preview_url"]]
        path=Path(str(conf.get("STUDIO_GOVERNOR_DB_PATH") or ""))
        need(path.is_absolute() and path.is_file(),"governor_path_unavailable")
        # Do not import the governor: its normal connector initializes/migrates SQLite.
        with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=5) as db:
            db.execute("PRAGMA query_only=ON")
            q=db.execute("SELECT state,token IS NOT NULL,lease_until IS NOT NULL,consecutive_yields,resume_requested FROM producer_jobs WHERE request_id=?",(REQUEST,)).fetchall()
        need(len(q)<=1,"duplicate_governor_identity")
        need(request()==parent and siblings(parent["promoted_content_item_id"])==children,"revision_changed")
        report.update(observation="verified",parent_step=job.get("step"),parent_percent=job.get("percent"),children=len(children),artifact_ready=len(ready),missing_cover_count=sum(not bool(x["thumbnail_url"]) for x in children),held_count=sum(x["do_not_publish"] is True for x in children),governor_state=q[0][0] if q else "absent",token_present=bool(q[0][1]) if q else False,lease_present=bool(q[0][2]) if q else False,consecutive_yields=q[0][3] if q else None,resume_requested=bool(q[0][4]) if q else None)
    except Exception as e:
        report["reason"]=reason(e)
    print("BUCKINGHAM_PARENT="+json.dumps(report),flush=True)
    for n,(rid,job,size,digest,frames) in TARGETS.items():
        report={"output":n,"technical":"unverified","factory_access_verified":False,"creative_approved":False,"write_actions":0}
        try:
            def row():
                return one("platform_outputs",select="id,airtable_record_id,output_number,remotion_job_id,render_status,output_status,studio_preview_url,final_file_url,render_total_frames,error_messages,updated_at,test_run_id",output_number="eq."+str(n))
            before=row()
            receipt=obj(obj(before["error_messages"]).get("Studio_Media_Contract_Receipt_JSON"))
            url="https://media.chicagoshining.com/studio/previews/"+rid+"/jobs/"+job+".mp4"
            need(before["airtable_record_id"]==rid and before["remotion_job_id"]==job and before["render_status"]=="Rendered" and not before.get("test_run_id") and before["studio_preview_url"]==url and before["final_file_url"] and before["render_total_frames"]==frames and receipt["sha256"]==digest and receipt["size_bytes"]==size and receipt["preview_url"]==url and receipt["job_id"]==job,"artifact_identity_changed")
            with tempfile.TemporaryDirectory(prefix="issue4273-final-qa-") as folder:
                path=Path(folder)/"video.mp4"
                h=hashlib.sha256()
                count=0
                # Existing first-party CDN read route, not an authenticated Factory bypass.
                with requests.get(url,headers={"User-Agent":"chicagoshining-studio-api/publish-dispatch"},stream=True,timeout=(10,45),allow_redirects=False) as response:
                    need(response.status_code==200,"cdn_download_unavailable")
                    with path.open("wb") as f:
                        for chunk in response.iter_content(128*1024):
                            count+=len(chunk)
                            need(count<=size,"cdn_size_exceeded")
                            h.update(chunk)
                            f.write(chunk)
                need(count==size and h.hexdigest()==digest,"cdn_checksum_mismatch")
                probe=json.loads(process(["ffprobe","-v","error","-count_frames","-show_streams","-show_format","-of","json",str(path)]))
                video=[s for s in probe["streams"] if s["codec_type"]=="video"]
                audio=[s for s in probe["streams"] if s["codec_type"]=="audio"]
                need(len(video)==1 and len(audio)==1 and video[0]["width"]==1080 and video[0]["height"]==1920 and int(video[0]["nb_read_frames"])==frames and abs(float(probe["format"]["duration"])-frames/30)<.1,"encoded_contract_mismatch")
                process(["ffmpeg","-v","error","-xerror","-i",str(path),"-map","0:v:0","-map","0:a:0","-f","null","-"])
            need(row()==before,"revision_changed")
            report.update(technical="verified",sha256=digest,bytes=size,frames=frames,decode="pass",audio_streams=1)
        except Exception as e:
            report["reason"]=reason(e)
        print("ISSUE4273_CDN_QA="+json.dumps(report),flush=True)

if __name__=="__main__":
    main()
