"""#4632 exact Pinecrest continuation: four existing scenes plus at most four owner-authorized missing scenes.
Full script and original ordered owned photos preserved. No publish, approval, schedule change or new Story TTS."""
import hashlib,json,os,re,sys,time,math
from datetime import datetime,timezone
from pathlib import Path
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"; LOCAL="http://127.0.0.1:3350"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PARENT="recVuxNADc4DJ6Zjb";PID="aa0ed831-ac8b-4324-8637-ac84e958e942";REQUEST="recAPc7latcrSRAI6";REQ="ea7acfc7-938d-44df-8068-72a76aedb64d"
PROFILE="65e9071a-d2fd-4898-88a4-111bf8a3bfb5";VOICE="hv8WzBOrsvuSUeIQGOCM";LEASE="tts-lease:1797390512767:e92b31d29706:adc02407705a08d9";MODEL="eleven_multilingual_v2"
TEXTS=["Pinecrest: Miami’s tropical paradise, where evenings glow under palms and string lights.","Start your morning at the village market, overflowing with fresh South Florida flavors.","Cruise leafy canals between waterfront homes, a quiet world minutes from the city.","Landmarks and clocktowers anchor the neighborhood with small-town charm and sunny skies.","Inside, breezy spaces open to palms, bringing the tropical garden feel indoors.","From above, lush canopies and backyard pools shimmer in Pinecrest’s green oasis.","Stroll shady streets lined with modern homes and whispering royal palms.","Before you head out, snap the sign—proof you found Miami’s serene side."]
ASSETS=["recuNkjmsQdC29g7b","recPWIwHGboTFsFIx","recfv7XLvsGF4Fxp9","recmf47aktTHA2P66","recsTQIAvfwoZd35o","recvu9dY6rIAJqF7P","recjGsA7OXhiKWBo1","recrusyMjyJ1lbjvi"]
FAMILY={13224:"recJyehHEPGiJBE7Y",13225:"recl7NKC80xsAt2pn",13226:"recE47u9pDxfOUAnd",13227:"recV3ERJX3Lhe1YnC",13228:"recAo98Ugi8Vi8oju",13229:"rece5DXyHOWzJamru"}
def need(ok,why):
    if not ok:raise RuntimeError(why)
def sha(b):return hashlib.sha256(b).hexdigest()
def emit(status,**kw):print("PINECREST_4632="+json.dumps({"status":status,**kw},separators=(",",":")),flush=True)
def mpeg(b):return len(b)>=1024 and (b[:3]==b"ID3" or b[0]==255 and b[1]&224==224)
def hist(page,text,start,end):
    need(isinstance(page,dict) and page.get("has_more") is False and isinstance(page.get("history"),list),"history_page_incomplete")
    rows=[r for r in page["history"] if isinstance(r,dict) and r.get("text")==text and r.get("voice_id")==VOICE and r.get("model_id")==MODEL and r.get("source")=="TTS"]
    need(len(rows)<=1,"ambiguous_exact_history")
    if not rows:return None
    x=rows[0];need(type(x.get("date_unix")) is int and start<=x["date_unix"]<=end and all(re.fullmatch("[A-Za-z0-9_-]{8,128}",str(x.get(k) or "")) for k in ("history_item_id","request_id")),"history_outside_original_lease")
    return {k:x[k] for k in ("history_item_id","request_id","date_unix")}
def validate_timeline(t):
    need(len(t.get("segments") or [])==8 and [s["voiceover_text"] for s in t["segments"]]==TEXTS and [s["asset_id"] for s in t["segments"]]==ASSETS,"exact_timeline")
def fixture():
    start=1797390512;end=start+1200
    row=dict(text=TEXTS[0],voice_id=VOICE,model_id=MODEL,source="TTS",date_unix=start+1,history_item_id="history123456",request_id="request123456")
    assert hist({"has_more":False,"history":[row]},TEXTS[0],start,end)["request_id"]=="request123456"
    assert hist({"has_more":False,"history":[]},TEXTS[4],start,end) is None
    for bad in ({"has_more":True,"history":[]},{"has_more":False,"history":[row,row]},{"has_more":False,"history":[{**row,"date_unix":end+1}]}):
        try:hist(bad,TEXTS[0],start,end)
        except RuntimeError:pass
        else:raise AssertionError("unsafe_history")
    validate_timeline({"segments":[{"voiceover_text":x,"asset_id":a} for x,a in zip(TEXTS,ASSETS)]})
    print("PINECREST_FIXTURE_PASS")
def main():
    import requests
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_ITEMS_TABLE,PRODUCTION_REQUESTS_TABLE,PLATFORM_OUTPUTS_TABLE
    from studio_produce import workload_governor as g
    from studio_produce.context import load_request,load_parent,load_outputs,read_committed_fanout
    from studio_produce.timed_script import timed_script_from_request,apply_measured_durations,notes_with_timed_script
    from studio_produce.story_voiceover import fingerprint,checked_voice,story_text
    from p2.elevenlabs_client import resolve_content_voice_identity,synthesize_voiceover_by_id
    from p2.constants import VOICEOVER_DRIVE_FOLDER_ID,PIPELINE_SETTING_NORMALIZER_URL
    from p2.narration_provenance import encode_receipt,narration_identity,read_receipt
    from p2.voiceover_claim import content_tts_lock,drive_voiceover_url
    from p2.normalizer_client import normalize_voiceover,normalization_details
    from audio.voiceover_duration import probe_audio_duration_bytes
    from audio.speech_activity import is_quiet_speech
    from audio.concat_mp3 import concat_mp3_bytes
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    from config import load_settings
    from render.fields import field_str
    from studio_produce.processor import resume_job
    client=AirtableClient();drive=GoogleDriveClient();settings=pipeline_settings(client);storage=R2UploadClient(settings)
    sb={"apikey":os.environ["SUPABASE_SERVICE_ROLE_KEY"],"Authorization":"Bearer "+os.environ["SUPABASE_SERVICE_ROLE_KEY"]}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    api_key=str(load_settings().get("elevenlabs_api_key") or "").strip().strip('"').strip("'");need(api_key,"elevenlabs_credential")
    eh={"xi-api-key":api_key,"Accept":"application/json"}
    def req(method,url,headers=None,params=None,body=None):
        with requests.Session() as session:
            session.trust_env=False;r=session.request(method,url,headers=headers,params=params,json=body,timeout=(10,60),allow_redirects=False)
            need(r.status_code==200,"request_http_"+str(r.status_code));return r.json()
    def rpc(name,body):return req("POST",PROJECT+"/rest/v1/rpc/"+name,sb,body=body)
    def rows(table,**filters):
        x=req("GET",PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":20,**{k:"eq."+str(v) for k,v in filters.items()}})
        need(isinstance(x,list),"canonical_rows");return x
    def one(table,**filters):
        x=rows(table,**filters);need(len(x)==1,"canonical_identity");return x[0]
    def health():
        h=req("GET",LOCAL+"/health");w=req("GET",LOCAL+"/admin/workload",rh)
        need(h.get("ok") is True and h.get("version")=="2026-12-16-fb2-invalid-media-fence-975a" and h.get("studio_write_source")==h.get("studio_phase6_write_source")=="supabase"
             and h.get("supabase_pipeline_writes") is True and h.get("recovery_read_only") is False and h.get("airtable_activity",{}).get("any_activity") is False
             and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False
             and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id(),"health_or_governor")
    def fetch_history(text):
        start=1797390512;end=start+1200
        page=req("GET","https://api.elevenlabs.io/v1/history",eh,{"voice_id":VOICE,"model_id":MODEL,"source":"TTS","search":text,"date_after_unix":start-1,"date_before_unix":int(time.time()),"page_size":100})
        h=hist(page,text,start,end)
        if h:
            m=req("GET","https://api.elevenlabs.io/v1/history/"+h["history_item_id"],eh)
            need(hist({"has_more":False,"history":[m]},text,start,end)==h,"history_metadata_changed")
        return h
    def download_audio(h,text):
        with requests.Session() as session:
            session.trust_env=False
            with session.get("https://api.elevenlabs.io/v1/history/"+h["history_item_id"]+"/audio",headers={**eh,"Accept":"audio/mpeg"},stream=True,timeout=(10,60),allow_redirects=False) as r:
                need(r.status_code==200,"history_audio_http");b=bytearray()
                for chunk in r.iter_content(65536):
                    b.extend(chunk);need(len(b)<=8*1024*1024,"history_byte_budget")
        data=bytes(b);need(mpeg(data) and probe_audio_duration_bytes(data)>0 and not is_quiet_speech(data),"original_scene_not_audible")
        return data
    def checkpoint():
        c=rpc("studio_4632_pinecrest_checkpoint",{})
        p,r=c["parent"],c["request"]
        need(p["id"]==PID and r["id"]==REQ and p["extras"]["Voiceover_Script"]==" ".join(TEXTS) and p["extras"]["Voiceover_Normalization_Details"]==LEASE
             and {o["output_number"]:o["airtable_record_id"] for o in c["outputs"]}==FAMILY,"exact_parent_or_family")
        return c
    def no_new_source():
        r=load_request(client,REQUEST);p=load_parent(client,r);fs=load_outputs(client,REQUEST,p)
        need(p["id"]==PARENT and read_committed_fanout(client,r,p,fs) and resolve_content_voice_identity(p,client=client)==(PROFILE,VOICE),"committed_fanout_or_voice")
        t=timed_script_from_request(r);validate_timeline(t)
        need(story_text(" ".join(TEXTS))==TEXTS[0],"story_opening_mismatch")
        return p,r,t
    health()
    with g.exact_preparation_slot(wait_seconds=180) as owned:
        owned();health();c=checkpoint();p,r,t=no_new_source()
        need(not rows("studio_4632_pinecrest_scene_recovery") and not rows("studio_4632_pinecrest_recovery_audit"),"previous_recovery_evidence_no_replay")
        name="2517_voice_normalized.mp3"
        names={name,PARENT+"_voice_normalized.mp3"}
        legacy=field_str(p,"Content_ID")
        if re.fullmatch("[A-Za-z0-9_-]{1,40}",legacy):names.add(legacy+"_voice_normalized.mp3")
        q="trashed = false and '"+VOICEOVER_DRIVE_FOLDER_ID+"' in parents and ("+" or ".join("name = '"+x+"'" for x in sorted(names))+")"
        need(not drive.list_files(query=q,page_size=10),"already_existing_normalized_parent_file")
        # Validate all eight physical catalog authorities before ANY new paid call.
        original_assets=c["request"]["master_assets"];variants=c["request"]["variant_manifest"]["assets"]
        need([x["media_asset_record_id"] for x in original_assets]==ASSETS and [x["media_asset_record_id"] for x in variants]==ASSETS,"selected_photo_order")
        from PIL import Image,ImageOps,ImageChops,ImageStat
        import io
        def read_drive(id,limit):
            m=drive.get_file(id,fields="id,size,mimeType,trashed,md5Checksum")
            need(m.get("id")==id and m.get("trashed") is False and 0<int(m.get("size") or 0)<=limit and re.fullmatch("[0-9a-f]{32}",str(m.get("md5Checksum") or "")),"drive_media_identity")
            b,_=drive.download_file(id,timeout=60);need(len(b)==int(m["size"]) and hashlib.md5(b).hexdigest()==m["md5Checksum"],"drive_media_readback")
            return b
        with g.resource_slot("transfer",key="4632-pinecrest-original-photos",limit=1,wait_seconds=10):
            for m,v in zip(original_assets,variants,strict=True):
                owned();var=v["variants"]["9:16"]
                for asset,id in ((m,m["media_asset_record_id"]),(var,var["media_asset_record_id"])):
                    row=one("media_assets",airtable_record_id=id);meta=row.get("metadata") or {}
                    need(row.get("google_drive_file_id")==asset["google_drive_file_id"] and row["active"] is True and row["do_not_use"] is False and row["asset_status"]=="Available" and meta.get("rights_status")=="Owned","photo_rights_or_identity")
                raw=read_drive(m["google_drive_file_id"],32*1024*1024);derived=read_drive(var["google_drive_file_id"],24*1024*1024)
                with Image.open(io.BytesIO(raw)) as src,Image.open(io.BytesIO(derived)) as im:
                    need(im.size==(1080,1920),"variant_size");master=ImageOps.exif_transpose(src).convert("RGB");small=im.convert("RGB").resize((54,96),Image.Resampling.LANCZOS)
                    score=min(sum(ImageStat.Stat(ImageChops.difference(ImageOps.fit(master,(54,96),method=Image.Resampling.LANCZOS,centering=(a,b)),small)).mean)/3 for a in (0,.25,.5,.75,1) for b in (0,.25,.5,.75,1))
                    need(score<=14,"variant_not_exact_owned_photo")
        emit("eight_sources_verified")
        with content_tts_lock(PARENT):
            observed=[];data={};receipts={}
            for i,txt in enumerate(TEXTS,1):
                owned();health();h=fetch_history(txt);observed.append(h)
                if h:
                    raw=download_audio(h,txt);data[i]=raw
                    receipts[i]={"provider":"elevenlabs","requested_voice_id":VOICE,"origin":"original_history","text_sha256":sha(txt.encode()),"audio_sha256":sha(raw),**h}
            need(all(observed[:4]) and len({h["request_id"] for h in observed if h})==sum(x is not None for x in observed) and len({h["history_item_id"] for h in observed if h})==sum(x is not None for x in observed),"original_scene_identity_missing")
            need(all(a["date_unix"]<=b["date_unix"] for a,b in zip([h for h in observed if h],[h for h in observed if h][1:])),"history_order")
            emit("original_history_verified",reused=len(data),missing=8-len(data))
            for i in sorted(receipts):
                owned();need(rpc("studio_4632_pinecrest_scene",{"p_scene":i,"p_phase":"reuse","p_receipt":receipts[i]}).get("accepted") is True,"existing_receipt_write_conflict")
            for i,txt in enumerate(TEXTS,1):
                if i in data:continue
                owned();health();checkpoint();need(i>=5 and fetch_history(txt) is None,"new_history_found_or_unsafe_paid_index")
                result=rpc("studio_4632_pinecrest_scene",{"p_scene":i,"p_phase":"reserve","p_receipt":None})
                need(result.get("accepted") is True and result["state"]=="reserved","paid_scene_reservation_conflict_no_retry")
                current=one("studio_4632_pinecrest_scene_recovery",scene=i);need(current["state"]=="reserved" and current["script_sha256"]==sha(txt.encode()),"paid_claim_not_durable")
                owned();health();checkpoint()
                def on_receipt(proof):
                    x={**proof,"origin":"owner_authorized_missing_scene","text_sha256":sha(txt.encode())}
                    need(all(re.fullmatch("[A-Za-z0-9_-]{8,128}",str(x.get(k) or "")) for k in ("history_item_id","request_id")),"paid_receipt_identity")
                    result=rpc("studio_4632_pinecrest_scene",{"p_scene":i,"p_phase":"complete","p_receipt":x})
                    need(result.get("accepted") is True,"paid_receipt_unconfirmed_no_retry");receipts[i]=x
                # Exactly one call, no quiet-TTS retry loop. The reservation remains
                # durable if the response is missing or the call fails.
                raw=synthesize_voiceover_by_id(txt,voice_id=VOICE,speed=1.0,on_provider_receipt=on_receipt)
                need(i in receipts and sha(raw)==receipts[i]["audio_sha256"] and mpeg(raw) and not is_quiet_speech(raw),"new_audio_failed_no_retry")
                data[i]=raw;emit("missing_scene_received",scene=i)
            need(len(data)==len(receipts)==8,"incomplete_original_and_authorized_scenes")
            parts=[];dur=[];lufs=[]
            for i in range(1,9):
                owned();health();payload,b=normalize_voiceover(data[i],filename=f"2517_scene_{i:02d}.mp3",normalizer_base_url=settings.get(PIPELINE_SETTING_NORMALIZER_URL))
                seconds=probe_audio_duration_bytes(b);need(1<=seconds<=20 and not is_quiet_speech(b),"scene_normalization_failed_no_retry")
                parts.append(b);dur.append(seconds);lufs.append(float(payload["metrics"]["output_integrated_lufs"]))
            need(max(lufs)-min(lufs)<=6,"scene_loudness_spread")
            payload,normalized=normalize_voiceover(concat_mp3_bytes(parts),filename="2517_voice.mp3",normalizer_base_url=settings.get(PIPELINE_SETTING_NORMALIZER_URL))
            seconds=probe_audio_duration_bytes(normalized);need(15<=seconds<=90 and not is_quiet_speech(normalized),"complete_voice_invalid")
            scaled=[max(1.0,x*seconds/sum(dur)) for x in dur];scaled[-1]+=seconds-sum(scaled)
            measured=apply_measured_durations(t,scaled);validate_timeline(measured)
            story_duration=checked_voice(parts[0],10.0);fp=fingerprint(PARENT,VOICE,TEXTS[0],10.0);key=f"studio/previews/story-voiceover/{PARENT}/{fp}.mp3";cache="https://media.chicagoshining.com/"+key;sh=sha(parts[0])
            with g.resource_slot("story_voiceover",key=PARENT,limit=1,wait_seconds=0):
                owned();health();checkpoint()
                if not storage.story_audio_exists(key):storage.put_object(key,parts[0],"audio/mpeg")
                need(storage.read_story_audio(key,sh)==parts[0],"story_cache_readback")
            story={"fingerprint":fp,"state":"prepared","url":cache,"sha256":sh,"text":TEXTS[0],"receipt_origin":"owner_authorized_original_scene_reuse","original_scene_receipt":receipts[1]}
            ordered=[receipts[i] for i in range(1,9)]
            proof={"provider_receipts":ordered,"audio_sha256":sha(normalized),"audio_bytes":len(normalized),"seconds":round(seconds,3),"story_seconds":story_duration,"story_receipt":story}
            owned();health();checkpoint();need(not drive.list_files(query=q,page_size=10),"normalized_parent_file_appeared")
            result=rpc("studio_4632_pinecrest_commit",{"p_phase":"reserve_upload","p_proof":proof});need(result.get("accepted") is True,"parent_upload_reservation_failed_no_retry")
            owned();uploaded=drive.upload_and_share(VOICEOVER_DRIVE_FOLDER_ID,name,normalized,"audio/mpeg")
            fid=uploaded.get("id");need(re.fullmatch("[A-Za-z0-9_-]{10,128}",str(fid or "")),"normalized_parent_file_identity")
            url=drive_voiceover_url(uploaded,fid);need(url=="https://drive.google.com/uc?id="+fid+"&export=download","parent_url")
            need(read_drive(fid,32*1024*1024)==normalized,"normalized_drive_readback")
            details=encode_receipt(normalization_details(payload)+" | Owner-authorized original four scene recovery; no Story synthesis",narration_identity(PARENT,PROFILE,VOICE," ".join(TEXTS),measured),file_id=fid,url=url,audio=normalized,generated_at=datetime.now(timezone.utc).isoformat(),attempt=LEASE,provider_receipts=ordered)
            oldnotes=field_str(r,"Production_Notes")
            newnotes,nreplaced=re.subn(r"\[timed-script\] [^\n]+",lambda _: "[timed-script] "+json.dumps(measured,ensure_ascii=False,separators=(",",":")),oldnotes,count=1)
            need(nreplaced==1,"timed_notes_replacement")
            proof.update(narration_receipt=read_receipt(details),normalization_details=details,notes=newnotes)
            owned();health();checkpoint();result=rpc("studio_4632_pinecrest_commit",{"p_phase":"commit","p_proof":proof});need(result.get("accepted") is True,"parent_commit_unconfirmed_no_retry")
            a=one("studio_4632_pinecrest_recovery_audit",parent_id=PID);need(a["state"]=="committed" and a["evidence"]==proof,"parent_commit_readback")
            emit("parent_audio_committed",original=sum(x["origin"]=="original_history" for x in ordered),new=sum(x["origin"]=="owner_authorized_missing_scene" for x in ordered),story_paid_calls=0,seconds=round(seconds,3))
    health()
    # Original producer job, not an independent renderer or new request.
    result=resume_job(REQUEST);need(result.get("accepted") is True,"producer_resume_not_accepted")
    emit("original_producer_resumed")
    stop=time.monotonic()+480
    while time.monotonic()<stop:
        outs=rows("platform_outputs",content_item_id=PID)
        need({o["output_number"]:o["airtable_record_id"] for o in outs}==FAMILY,"family_changed")
        for o in outs:
            need(o["production_approved_at"] is None and o["published_at"] is None,"unexpected_publisher_activity")
        done=[o["output_number"] for o in outs if o["output_status"]=="Ready for Review" and o["render_status"]=="Rendered" and o["final_file_url"] and o["studio_preview_url"]]
        if len(done)==6:emit("delivered",outputs=sorted(done));return
        r=one("production_requests",id=REQ);job=r["production_job"]
        if job.get("step") in ("blocked","escalated"):emit("producer_blocked",step=job["step"],delivered=sorted(done));return
        time.sleep(15)
    emit("ordinary_production_pending")
if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:
        try:main()
        except Exception as exc:
            code=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-zA-Z0-9_]+",str(exc)) else type(exc).__name__
            emit("blocked",reason=code);sys.exit(1)
