"""Read-only diagnostic of the deployed Governors media preparation. No media writes."""
import io,json,os,re,sys,hashlib,traceback,sqlite3
from pathlib import Path
from contextlib import nullcontext
from urllib.parse import urlsplit,urlunsplit
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
VERSION="2026-12-16-governors-source-revision-admission-4632"
PHASE="startup"
def stage(name):
    global PHASE
    PHASE=name
    print("GOV_SOURCE_PHASE="+name,flush=True)
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def diagnostic(client,parent,check_workload):
    from studio_produce.queued_governors_recovery import (
        DONOR,DONOR_HASH,SOURCES,PROFILE_REC,PROFILE,PARENT,SCRIPT,VOICE_URL,VOICE_ID,
        VOICE_SHA,MUSIC_ID,CDN,one,digest,sha,url,transfer)
    """Read-only reproduction of source checks; no upload, producer or lease mutation."""
    import requests
    from PIL import Image,ImageDraw,ImageFont
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import PipelineSettings
    from branding.watermark import apply_watermark_bytes,brand_watermark_bytes
    from audio.voiceover_duration import probe_audio_duration_bytes
    from supabase_pipeline import _rest
    cfg=client._settings;read=lambda path:_rest(cfg,path,"GET")
    def guard():check_workload()
    def download(url_,size,fmt):
        with requests.get(url_,stream=True,timeout=(5,25),allow_redirects=False) as resp:
            need(resp.status_code==200 and resp.headers.get("Content-Type","").split(";")[0].lower()==fmt,"public_media_unavailable")
            data=bytearray()
            for part in resp.iter_content(65536):
                data.extend(part);need(len(data)<=size,"public_byte_budget")
        need(len(data)==size,"public_length");return bytes(data)
    guard()
    stage("donor")
    d=one(read,"production_requests?airtable_record_id=eq."+DONOR+"&select=*&limit=2")
    need(digest(d)==DONOR_HASH,"donor_changed")
    masters={x["id"]:x for x in d["master_assets"]};variants={x["id"]:x for x in d["variant_manifest"]["assets"]}
    cover_bytes=None
    stage("photos")
    for spec in SOURCES:
        guard()
        source,oid,vid,name,drive_id,hash_,size=spec
        orig=one(read,"media_assets?airtable_record_id=eq."+oid+"&select=*&limit=2")
        v=one(read,"media_assets?airtable_record_id=eq."+vid+"&select=*&limit=2")
        for row in (orig,v):
            m=row.get("metadata") or {}
            need(row.get("active") is True and row.get("do_not_use") is False and row.get("asset_status")=="Available"
                 and m.get("rights_status")=="Owned" and m.get("content_profile_airtable_id")==PROFILE_REC
                 and "governors island" in m.get("location","").lower(),"catalog_changed")
        master=masters[source];variant=variants[source]["variants"]["9:16"]
        need(master["name"]==name and master["media_asset_record_id"]==oid and master["google_drive_file_id"]==orig["google_drive_file_id"]
             and v["google_drive_file_id"]==variant["google_drive_file_id"]==drive_id and variant["preview_url"]==url(spec)
             and v["metadata"]["studio_transfer_id"]==transfer(spec),"source_lineage_changed")
        data=download(url(spec),size,"image/jpeg");need(sha(data)==hash_,"source_bytes_changed")
        with Image.open(io.BytesIO(data)) as im:need(im.format=="JPEG" and im.size==(1080,1920),"source_geometry");im.load()
        if spec==SOURCES[3]:cover_bytes=data
    stage("narration_receipt")
    e=parent.get("extras") or {}
    need(e.get("Voiceover_Script")==SCRIPT and e.get("Voiceover_URL")==VOICE_URL
         and e.get("Voiceover_Google_Drive_File_ID")==VOICE_ID and e.get("Voiceover_Normalization_Status")=="Normalized","narration_identity")
    receipt=json.loads(str(e["Voiceover_Normalization_Details"]).split("[runner-narration-v1] ",1)[1])
    need(receipt.get("audio_sha256")==VOICE_SHA and receipt.get("file_id")==VOICE_ID and receipt.get("content_id")==PARENT
         and receipt.get("profile_id")==PROFILE and receipt.get("script_sha256")==sha(SCRIPT.encode()),"narration_receipt")
    stage("music_catalog")
    music=one(read,"media_assets?airtable_record_id=eq.recx32QBVJGH4ImlH&select=*&limit=2")
    need(music.get("google_drive_file_id")==MUSIC_ID and music.get("active") is True and music.get("do_not_use") is False
         and music.get("asset_status")=="Available" and music.get("metadata",{}).get("rights_status")=="Owned","music_authority")
    stage("drive_client")
    drive=GoogleDriveClient()
    with nullcontext():
        guard()
        stage("voice_bytes")
        voice,_=drive.download_file(VOICE_ID,timeout=60);need(sha(voice)==VOICE_SHA and abs(probe_audio_duration_bytes(voice)-5.805)<=.1,"original_narration_bytes")
        stage("music_metadata")
        meta=drive.get_file(MUSIC_ID,fields="id,size,mimeType,trashed,md5Checksum")
        need(meta.get("id")==MUSIC_ID and meta.get("trashed") is False and 0<int(meta.get("size") or 0)<=32*1024*1024
             and re.fullmatch("[a-f0-9]{32}",str(meta.get("md5Checksum") or "")),"music_metadata")
        stage("music_bytes")
        music_bytes,_=drive.download_file(MUSIC_ID,timeout=60)
        need(len(music_bytes)==int(meta["size"]) and hashlib.md5(music_bytes).hexdigest()==meta["md5Checksum"]
             and abs(probe_audio_duration_bytes(music_bytes)-29.022041)<=.2,"original_music_bytes")
    stage("cover_local")
    need(cover_bytes is not None,"cover_source_missing")
    with Image.open(io.BytesIO(cover_bytes)) as im:
        cover=im.convert("RGBA")
    draw=ImageDraw.Draw(cover,"RGBA");draw.rounded_rectangle((70,1210,1010,1630),radius=36,fill=(0,0,0,190))
    font=ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf",92)
    for line,y in (("LAZY DAY",1260),("GOVERNORS",1370),("ISLAND",1480)):
        draw.text((540,y),line,font=font,anchor="ma",fill=(255,223,120,255),stroke_width=2,stroke_fill=(0,0,0,255))
    raw=io.BytesIO();cover.convert("RGB").save(raw,"PNG")
    stage("watermark")
    mark=brand_watermark_bytes(client);need(mark,"brand_watermark_missing")
    png=apply_watermark_bytes(raw.getvalue(),mark,output_format="png");cover_sha=sha(png)
    with Image.open(io.BytesIO(png)) as im:need(im.format=="PNG" and im.size==(1080,1920),"cover_geometry");im.load()
    key="studio/previews/thumbnails/"+PARENT+"/governors-"+cover_sha+".png"
    stage("cover_storage")
    uploader=R2UploadClient(PipelineSettings(client));public=uploader.preview_url(key);need(public==CDN+key,"cover_namespace")
    origin=urlsplit(uploader._upload_url());need(origin.scheme=="https" and origin.hostname and not origin.username and not origin.password,"upload_authority")
    endpoint=urlunsplit((origin.scheme,origin.netloc,"/lifecycle/object","",""))
    def head():
        with requests.get(endpoint,params={"key":key},headers=uploader._headers(),timeout=(5,20),allow_redirects=False) as resp:
            j=resp.json()
            if resp.status_code in (200,404) and j.get("ok") is False and j.get("error")=="Not found" and j.get("key")==key:return False
            obj=j.get("object") or {};need(resp.status_code==200 and j.get("ok") is True and obj.get("key")==key and obj.get("size")==len(png),"cover_storage_conflict")
            return True
    guard()
    exists=head()
    if exists:need(sha(download(public,len(png),"image/png"))==cover_sha,"cover_public_bytes")
    return {"cover_exists":exists,"media_checks_passed":True}

def pin_runner_port(env):
    # Same process-local value as the reviewed Runner launcher. A standalone
    # Ops child must not inherit a blank, malformed or unrelated service PORT.
    env["PORT"]="3350"

def self_test():
    for prior in ("", "3361", "not-a-port", None):
        env={"SUPABASE_URL":"unchanged"}
        if prior is not None:env["PORT"]=prior
        pin_runner_port(env)
        assert env=={"PORT":"3350","SUPABASE_URL":"unchanged"}
    # Exercise the actual config loader in isolation; no network or live env.
    import ast
    from typing import Any
    from functools import lru_cache
    from unittest.mock import patch
    config=Path("services/pipeline-runner/config.py")
    tree=ast.parse(config.read_text(encoding="utf-8"))
    names={"load_settings","_without_retired_make_urls","_resolve_service_version"}
    subset=ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name in names],type_ignores=[])
    scope={"os":os,"Any":Any,"lru_cache":lru_cache,"PIPELINE_RUNNER_CODE_VERSION":VERSION}
    exec(compile(subset,str(config),"exec"),scope)
    with patch.dict(os.environ,{"PORT":"not-a-port","OPENAI_ACCOUNT":"SECONDARY"},clear=True):
        try:scope["load_settings"]()
        except ValueError:pass
        else:raise AssertionError("malformed inherited port not reproduced")
        pin_runner_port(os.environ)
        assert scope["load_settings"]()["port"]==3350
    print("GOV_SOURCE_FIXTURE=PASS")

def main():
    import requests
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER))
    load_dotenv(RUNNER/".env",override=False)
    # Ops inherits its own PORT (potentially nonnumeric). Match the live Runner.
    os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")=="https://vkwvscgisqsbuwagdvtb.supabase.co","wrong_project")
    stage("runtime_settings")
    pin_runner_port(os.environ)
    from config import PIPELINE_RUNNER_CODE_VERSION,load_settings
    from airtable.client import AirtableClient
    from supabase_pipeline import _rest,studio_write_source
    from studio_produce.queued_governors_recovery import REQUEST,JOB,CANDIDATE,PARENT_UUID
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION,"wrong_version")
    settings=load_settings()
    need(settings.get("port")==3350,"runner_port_unverified")
    stage("canonical_client")
    client=AirtableClient(settings=settings)
    need(studio_write_source(client._settings)=="supabase","wrong_authority")
    stage("queue")
    dbpath=Path(os.environ["STUDIO_GOVERNOR_DB_PATH"])
    need(dbpath.is_absolute() and dbpath.is_file(),"queue_db_missing")
    with sqlite3.connect(dbpath.resolve().as_uri()+"?mode=ro",uri=True,timeout=5) as db:
        row=db.execute("SELECT state,token IS NOT NULL,consecutive_yields FROM producer_jobs WHERE request_id=?",(REQUEST,)).fetchone()
        old=db.execute("SELECT count(*) FROM producer_story_recovery_admissions WHERE request_id=? AND job_id=?",(REQUEST,JOB)).fetchone()[0]
        revision=db.execute("SELECT count(*) FROM producer_source_revision_admissions WHERE request_id=? AND job_id=? AND revision=?",(REQUEST,JOB,CANDIDATE)).fetchone()[0]
    print("GOV_SOURCE_QUEUE="+json.dumps({"state":row[0] if row and row[0] in ("paused","queued","running","done","failed") else "other","owned":bool(row and row[1]),"yields":row[2] if row else None,"original_receipts":old,"revision_receipts":revision}),flush=True)
    need(not row or (row[0]!="running" and not row[1]),"original_producer_active")
    headers={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    with requests.Session() as session:
        session.trust_env=False
        def get(path):
            res=session.get("http://127.0.0.1:3350"+path,headers=headers,timeout=15,allow_redirects=False)
            res.raise_for_status();return res.json()
        h=get("/health")
        need(h.get("ok") is True and h.get("version")==VERSION and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("airtable_activity",{}).get("any_activity") is False,"live_authority")
        def check_workload():
            w=get("/admin/workload")
            need(w.get("ok") is True and w.get("enabled") is True and w.get("smv1_maintenance_active") is False and w.get("exact_preparation_wait_reason") not in {"database_circuit","database_probe","maintenance","admission_paused","preparation_owned"},"workload_fence")
            slots=w.get("active_resource_slots") or {}
            need(type(slots.get("transfer")) is int and slots["transfer"]==0,"transfer_busy")
        check_workload()
        parent=_rest(client._settings,"content_items?id=eq."+PARENT_UUID+"&select=*&limit=2","GET")
        need(isinstance(parent,list) and len(parent)==1,"parent_missing")
        result=diagnostic(client,parent[0],check_workload)
        print("GOV_SOURCE_RESULT="+json.dumps(result),flush=True)
if __name__=="__main__":
    if "--self-test" in sys.argv:
        self_test()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z_]{1,80}",str(exc)) else type(exc).__name__
            frames=[{"file":Path(f.filename).name,"line":f.lineno,"function":f.name} for f in traceback.extract_tb(exc.__traceback__) if Path(f.filename).name in {"issue4632-governors-source-diagnostic.py","watermark.py","google_drive.py","leading_silence.py","voiceover_duration.py","r2_upload.py","client.py","supabase_pipeline.py","settings.py"}]
            print("GOV_SOURCE_FAILURE="+json.dumps({"phase":PHASE,"reason":reason,"frames":frames[-6:]}),flush=True)
            sys.exit(1)
