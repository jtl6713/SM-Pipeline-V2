"""#4632 restore the two original Griffith Story leases with proved identical media.
No new TTS, renderer admission, publishing, approval, schedule or hold change."""
import hashlib,json,os,re,sys,time
from pathlib import Path
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co";LOCAL="http://127.0.0.1:3350"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
CDN="https://media.chicagoshining.com/"
RAW_ID="1wLx87AhYhITSPfNETEBM7hqp4JDHnyWx";VAR_ID="18LRhtxqBbKf-1RLcOEDBo9nD0iQx6_8h"
RAW_SHA="c808871cd96b0c75a69d8c3111fad1059bbc959e607526ab5abdd0fb5e619cfd";VAR_SHA="b257d057ec68130e747b7c4fcec4ab3b2605a8d44a033590c759db27a25a48e8"
VOICE_SHA="c70ee7b2f96130e0222d9d5e2a0479d98ff480d58c4bde6c865b68f39645f011"
SRC=CDN+"studio/previews/item4/recCFtow0jnViXhfz/ITEM4-VARIANT-fill-crop-v2-recCFtow0jnViXhfz-d5f000ec466d4a219f-9x16-"+VAR_ID+".jpg"
VOICE=CDN+"studio/previews/story-voiceover/recvsiz4kbA8kNdip/6099194866dd4d63299139868fcac662216edefddc9fe0ddd4cdac5d7a8a26c8.mp3"
TARGETS=[(13137,"recpCGngnl4aEwblR","cc49ca7f-fa76-40d7-8246-da3921a5c25c","job-20261215024636-5a6fbce9-8217f9c782ba980352bffef1fcfbf025"),(13138,"rec5apWcNrffLEoGy","0484ea5f-255c-4484-b020-6e22e9aa6cab","job-20261215025735-569d1555-2fb582aaaa2946c414f7ad5b3e49ada4")]
def need(ok,why):
    if not ok:raise RuntimeError(why)
def sha(data):return hashlib.sha256(data).hexdigest()
def emit(status,**kw):print("GRIFFITH_4632="+json.dumps({"status":status,**kw},separators=(",",":")),flush=True)
def binding(c,job,cid):
    b={k:c[k] for k in ("job_id","claim_id","status_url","render_url")};b["filename"]=b["render_url"].rsplit("/",1)[-1]
    need(b["job_id"]==job and b["claim_id"]==cid and b["status_url"]=="http://127.0.0.1:3333/status/"+job and re.fullmatch("managed-v1-"+job+"-[a-f0-9]{32}\\.mp4",b["filename"]) and b["render_url"]=="http://127.0.0.1:3333/out/"+b["filename"],"exact_managed_binding")
    return b
def fixture():
    _,_,cid,job=TARGETS[0];c={"job_id":job,"claim_id":cid,"status_url":"http://127.0.0.1:3333/status/"+job,"render_url":"http://127.0.0.1:3333/out/managed-v1-"+job+"-"+"f"*32+".mp4"}
    assert binding(c,job,cid)["job_id"]==job
    try:binding({**c,"render_url":"https://unrelated.example/x"},job,cid)
    except RuntimeError:pass
    else:raise AssertionError("unsafe_binding")
    print("GRIFFITH_FIXTURE_PASS")
def main():
    import requests
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing");os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    from studio_produce import workload_governor as g
    from integrations.google_drive import GoogleDriveClient
    from render.concurrent_claim import trial_enabled,claim_marker
    from render.selected_photo_harvest import read_status,read_terminal_proof,read_media
    from render.media_quality import verify_rendered_media,RECEIPT_FIELD
    from r5.processor import process_one_output
    sb={"apikey":os.environ["SUPABASE_SERVICE_ROLE_KEY"],"Authorization":"Bearer "+os.environ["SUPABASE_SERVICE_ROLE_KEY"]};rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    client=AirtableClient();drive=GoogleDriveClient()
    def req(method,url,headers=None,params=None,body=None):
        with requests.Session() as session:
            session.trust_env=False;r=session.request(method,url,headers=headers,params=params,json=body,timeout=(10,60),allow_redirects=False)
            need(r.status_code==200,"request_http_"+str(r.status_code));return r.json()
    def one(table,**filters):
        rows=req("GET",PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":2,**{k:"eq."+str(v) for k,v in filters.items()}})
        need(isinstance(rows,list) and len(rows)==1,"canonical_identity");return rows[0]
    def health():
        h=req("GET",LOCAL+"/health");w=req("GET",LOCAL+"/admin/workload",rh)
        need(h.get("ok") is True and h.get("version")=="2026-12-16-fb2-invalid-media-fence-975a" and h.get("studio_write_source")==h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("recovery_read_only") is False and h.get("airtable_activity",{}).get("any_activity") is False and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id() and trial_enabled(),"health_or_governor")
    def getbytes(url,expected,maxsize):
        with requests.Session() as s:
            s.trust_env=False
            with s.get(url,timeout=(10,60),allow_redirects=False,stream=True) as r:
                need(r.status_code==200,"source_http");b=bytearray()
                for v in r.iter_content(65536):
                    b.extend(v);need(len(b)<=maxsize,"byte_budget")
        need(sha(b)==expected,"source_sha_changed");return bytes(b)
    def getdrive(id,expected):
        m=drive.get_file(id,fields="id,size,mimeType,trashed,md5Checksum")
        need(m.get("id")==id and m.get("trashed") is False and 0<int(m.get("size") or 0)<32*1024*1024,"drive_identity")
        b,_=drive.download_file(id,timeout=60);need(len(b)==int(m["size"]) and hashlib.md5(b).hexdigest()==m["md5Checksum"] and sha(b)==expected,"drive_original_changed");return b
    health()
    for num,rec,cid,job in TARGETS:
        try:
            with g.exact_preparation_slot(wait_seconds=120) as owned:
                owned();health();o=one("platform_outputs",output_number=num);c=one("studio_render_claims_4403",claim_id=cid)
                if c["state"]=="settled":
                    need(o["output_status"]=="Ready for Review" and o["render_status"]=="Rendered" and o["final_file_url"] and o["studio_preview_url"],"unexpected_settlement")
                    emit("already_delivered",output=num);continue
                need(o["airtable_record_id"]==rec and c["output_id"]==o["id"] and c["state"]=="attached" and o["render_status"]=="Ready for Render" and o["remotion_job_id"]==job and c["payload"]==o["remotion_props"],"exact_claim")
                b=binding(c,job,cid);old=c["source_snapshot"]["typed"]["render_clip_list"];cur=o["render_clip_list"];p=c["payload"]
                need(len(old)==len(cur)==len(p["clips"])==1 and old[0]["url"]==cur[0]["url"]==p["clips"][0]["url"]==SRC and [x["mediaAssetRecordId"] for x in (old[0],cur[0],p["clips"][0])]==["rec4ZwJ5nMLjwAn4m","recMYiMOeERfHMzlP","rec4ZwJ5nMLjwAn4m"] and all(x["googleDriveFileId"]==VAR_ID and x["durationFrames"]==300 for x in (old[0],cur[0],p["clips"][0])),"same_owned_derivative")
                status=read_status(b);need(status.get("status")=="completed","original_not_completed")
                proof=read_terminal_proof(b,"completed");need(proof["artifact"]["size_bytes"]<=32*1024*1024,"terminal_size")
                with g.resource_slot("transfer",key="4632-griffith-original-"+str(num),limit=1,wait_seconds=10):
                    owned();health()
                    raw=getdrive(RAW_ID,RAW_SHA);derivative=getdrive(VAR_ID,VAR_SHA);need(len(derivative)==490473 and getbytes(SRC,VAR_SHA,1024*1024)==derivative,"immutable_derivative_readback")
                    getbytes(VOICE,VOICE_SHA,1024*1024)
                    media=read_media(b,proof)
                record=client.get_record(PLATFORM_OUTPUTS_TABLE,rec);m=claim_marker(record);need(m and m["claim_id"]==cid and m["job_id"]==job,"r5_owner")
                owned();health();qa=json.loads(verify_rendered_media(record,media,job_id=job)[RECEIPT_FIELD]);encoded=qa["encoded"]
                need(qa["sha256"]==proof["artifact"]["sha256"] and qa["size_bytes"]==proof["artifact"]["size_bytes"] and encoded["encoded_frames"]==300 and encoded["width"]==1080 and encoded["height"]==1920 and encoded["audio_streams"]==1,"ordinary_media_contract")
                owned();need(one("platform_outputs",output_number=num)==o and one("studio_render_claims_4403",claim_id=cid)==c and read_terminal_proof(b,"completed")==proof,"source_checkpoint_changed")
                result=req("POST",PROJECT+"/rest/v1/rpc/studio_4632_griffith_restore_original",sb,body={"p_expected":o,"p_terminal":proof,"p_source":{"raw_sha256":RAW_SHA,"derivative_sha256":VAR_SHA,"voice_sha256":VOICE_SHA,**encoded}})
                need(result.get("accepted") is True,"restore_rejected")
                fresh=one("platform_outputs",output_number=num);need(fresh["render_status"]=="Rendering" and fresh["selected_assets"]==c["source_snapshot"]["typed"]["selected_assets"] and fresh["render_clip_list"]==old and fresh["remotion_job_id"]==job and fresh["output_status"]=="In Production","restore_readback")
                emit("original_restored",output=num,sha256=proof["artifact"]["sha256"],frames=300)
            health()
            current=one("platform_outputs",output_number=num)
            if current["render_status"]=="Rendering":
                record=client.get_record(PLATFORM_OUTPUTS_TABLE,rec);m=claim_marker(record);need(m and m["claim_id"]==cid and m["job_id"]==job,"r5_claim_changed")
                process_one_output(client,record)
            end=time.monotonic()+45
            while time.monotonic()<end:
                c1=one("studio_render_claims_4403",claim_id=cid);o1=one("platform_outputs",output_number=num)
                if c1["state"]=="settled":
                    need(c1["terminal_proof"]==proof and o1["output_status"]=="Ready for Review" and o1["render_status"]=="Rendered" and o1["final_file_url"] and o1["studio_preview_url"] and o1["production_approved_at"] is None and o1["published_at"] is None,"delivery_receipt")
                    emit("delivered",output=num);break
                time.sleep(5)
            else:emit("ordinary_harvest_pending",output=num)
        except Exception as e:
            code=str(e) if isinstance(e,RuntimeError) and re.fullmatch("[A-Za-z0-9_]+",str(e)) else type(e).__name__
            emit("blocked",output=num,reason=code)
if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:main()
