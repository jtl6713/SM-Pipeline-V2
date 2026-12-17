"""#4632 one owner-authorized scene 8 replacement only; durable single-use reservation.
Preserve all original receipts; no replay or retry; preserve photo, producer and approval boundaries."""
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
def signal_metrics(samples):
    # 40ms speech frames, relative RMS, and pitch periodicity 80–300Hz.
    # This is a conservative acoustic screen, not a transcription.
    import math
    frames=[samples[i:i+640] for i in range(0,len(samples)-639,640)]
    need(len(frames)>=25,"pcm_duration")
    rms=[math.sqrt(sum(v*v for v in f)/len(f)) for f in frames]
    mx=max(rms);need(mx>0,"silent_pcm")
    db=lambda x:20*math.log10(max(x,1)/32768)
    active=[f for f,r in zip(frames,rms) if r>=mx*.12]
    voiced=0
    for f in active:
        # downsample to 8kHz, remove DC, and require normalized pitch autocorrelation.
        f=f[::2];m=sum(f)/len(f);x=[v-m for v in f]
        energy=sum(v*v for v in x);best=0
        if energy>0:
            for lag in range(27,101,2):
                a=x[:-lag];b=x[lag:];norm=math.sqrt(sum(v*v for v in a)*sum(v*v for v in b))
                if norm>0:best=max(best,sum(v*w for v,w in zip(a,b))/norm)
        if best>=.62:voiced+=1
    lo=sorted(rms)[len(rms)//10]
    return {"active_frames":len(active),"voiced_frames":voiced,"dynamic_db":round(db(mx)-db(lo),2),"rms_db":round(db(math.sqrt(sum(v*v for v in samples)/len(samples))),2)}
def quiet_signal(data,ffmpeg):
    import subprocess,array
    result=subprocess.run([ffmpeg,"-hide_banner","-nostats","-loglevel","error","-i","pipe:0","-vn","-ac","1","-ar","16000","-t","20","-f","s16le","pipe:1"],input=data,capture_output=True,timeout=30)
    need(result.returncode==0 and 32000<=len(result.stdout)<=640000,"PCM_decode_failure")
    a=array.array("h");a.frombytes(result.stdout)
    if sys.byteorder!="little":a.byteswap()
    return signal_metrics(a)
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
    import math
    voiced=[int(5000*math.sin(2*math.pi*160*j/16000)) if (j//8000)%2==0 else 0 for j in range(64000)]
    m=signal_metrics(voiced);assert m["active_frames"]>=20 and m["voiced_frames"]>=12 and m["dynamic_db"]>=9
    try:signal_metrics([0]*32000)
    except RuntimeError:pass
    else:raise AssertionError("silent accepted")
    print("PINECREST_RECEIPTED_FIXTURE_PASS")
def main():
    emit("protected_recovery_entered")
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
    from audio.speech_activity import is_quiet_speech,probe_max_volume_db
    from audio.leading_silence import ffmpeg_bin
    from studio_produce.story_history_recovery import download_receipted_history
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
        data=bytes(b);need(mpeg(data) and 1<=probe_audio_duration_bytes(data)<=20,"receipted_audio_format")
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
    health();emit("preparation_admission_wait")
    with g.exact_preparation_slot(wait_seconds=25) as owned:
        emit("preparation_slot_acquired")
        owned();health();c=checkpoint();p,r,t=no_new_source();emit("exact_parent_checkpoint_verified")
        ledger=sorted(rows("studio_4632_pinecrest_scene_recovery"),key=lambda x:x["scene"])
        need(len(ledger)==8 and [x["scene"] for x in ledger]==list(range(1,9)) and all(x["state"]=="received" for x in ledger) and not rows("studio_4632_pinecrest_recovery_audit"),"complete_receipt_ledger_required_no_replay")
        replacement_rows=rows("studio_4632_pinecrest_scene8_replacement")
        need(len(replacement_rows)<=1 and (not replacement_rows or replacement_rows[0]["state"]=="received"),"replacement_reserved_never_replay")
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
            for photo_index,(m,v) in enumerate(zip(original_assets,variants,strict=True),1):
                owned();var=v["variants"]["9:16"]
                for asset,id in ((m,m["media_asset_record_id"]),(var,var["media_asset_record_id"])):
                    row=one("media_assets",airtable_record_id=id);meta=row.get("metadata") or {}
                    need(row.get("google_drive_file_id")==asset["google_drive_file_id"] and row["active"] is True and row["do_not_use"] is False and row["asset_status"]=="Available" and meta.get("rights_status")=="Owned","photo_rights_or_identity")
                raw=read_drive(m["google_drive_file_id"],32*1024*1024);derived=read_drive(var["google_drive_file_id"],24*1024*1024)
                with Image.open(io.BytesIO(raw)) as src,Image.open(io.BytesIO(derived)) as im:
                    need(im.size==(1080,1920),"variant_size");master=ImageOps.exif_transpose(src).convert("RGB");small=im.convert("RGB").resize((54,96),Image.Resampling.LANCZOS)
                    score=min(sum(ImageStat.Stat(ImageChops.difference(ImageOps.fit(master,(54,96),method=Image.Resampling.LANCZOS,centering=(a,b)),small)).mean)/3 for a in (0,.25,.5,.75,1) for b in (0,.25,.5,.75,1))
                    need(score<=14,"variant_not_exact_owned_photo")
                emit("source_photo_verified",scene=photo_index)
        emit("eight_sources_verified")
        with content_tts_lock(PARENT):
            data={};receipts={};history_readback=[];original_receipts=[x["receipt"] for x in ledger];rejected=None;new_paid=0
            for i,txt in enumerate(TEXTS,1):
                owned();health();row=ledger[i-1];rec=row["receipt"]
                need(row["script_sha256"]==sha(txt.encode()) and rec["text_sha256"]==row["script_sha256"] and rec["provider"]=="elevenlabs" and rec["requested_voice_id"]==VOICE and rec["origin"]==row["origin"] and row["origin"]==("original_history" if i<=4 else "owner_authorized_missing_scene"),"exact_receipted_scene")
                need(all(re.fullmatch("[A-Za-z0-9_-]{8,128}",str(rec.get(k) or "")) for k in ("history_item_id","request_id")),"provider_receipt_identity")
                h=req("GET","https://api.elevenlabs.io/v1/history/"+rec["history_item_id"],eh)
                need(h.get("history_item_id")==rec["history_item_id"] and h.get("request_id")==rec["request_id"] and h.get("text")==txt and h.get("voice_id")==VOICE and h.get("model_id")==MODEL and h.get("source")=="TTS","history_receipt_mismatch")
                if i<=4:need(h.get("date_unix")==rec["date_unix"],"original_history_timestamp")
                else:
                    created=datetime.fromisoformat(row["created_at"]).timestamp();received=datetime.fromisoformat(row["received_at"]).timestamp()
                    need(type(h.get("date_unix")) is int and created-5<=h["date_unix"]<=received+5,"authorized_history_timestamp")
                raw=download_audio(rec,txt);actual=sha(raw);diff=actual!=rec["audio_sha256"]
                if diff:
                    # Provider history may repackage the audio container. Match
                    # the original request, item, voice, model, text, and time,
                    # then use the existing exact-history recovery helper and
                    # require a second independent GET to be byte-identical.
                    need(i>=5,"original_history_bytes_changed")
                    raw2=download_receipted_history(rec,txt,VOICE)
                    need(raw2==raw and mpeg(raw2),"history_container_unstable")
                    emit("provider_history_container_reconciled",scene=i,paid_response_sha256=rec["audio_sha256"],history_audio_sha256=actual)
                history_readback.append({"scene":i,"history_item_id":rec["history_item_id"],"request_id":rec["request_id"],"paid_response_sha256":rec["audio_sha256"],"history_audio_sha256":actual,"container_differs":diff,"history_date_unix":h["date_unix"]})
                peak=probe_max_volume_db(raw);seconds=probe_audio_duration_bytes(raw)
                need(peak is not None and math.isfinite(peak) and 1<=seconds<=20,"raw_audio_analysis")
                if i==8:
                    need(peak < -18 and (peak < -32 or not 3<=seconds<=12) and actual=="54acebf117e5f5f62cf24021f5e99824bdc9f08a6eff47ebcab5967fb703af41","original_last_scene_not_same_rejected_audio")
                    rejected={"original_receipt":rec,"history_audio_sha256":actual,"rejection":"quiet_scene_outside_verified_recovery_window","peak_db":peak,"seconds":seconds}
                    emit("original_scene8_rejected",peak_db=round(peak,2),seconds=round(seconds,3))
                    owned();health();checkpoint()
                    if replacement_rows:
                        rr=replacement_rows[0]
                        need(rr["state"]=="received" and rr["original_receipt"]==rec and rr["original_audio_proof"]==rejected,"existing_replacement_drift")
                        rec=rr["receipt"]
                        h=req("GET","https://api.elevenlabs.io/v1/history/"+rec["history_item_id"],eh)
                        need(h.get("history_item_id")==rec["history_item_id"] and h.get("request_id")==rec["request_id"] and h.get("text")==txt and h.get("voice_id")==VOICE and h.get("model_id")==MODEL and h.get("source")=="TTS","replacement_history_identity")
                        created=datetime.fromisoformat(rr["created_at"]).timestamp();received=datetime.fromisoformat(rr["received_at"]).timestamp()
                        need(type(h.get("date_unix")) is int and created-5<=h["date_unix"]<=received+5,"replacement_history_timestamp")
                        raw=download_audio(rec,txt);actual=sha(raw)
                        raw2=download_receipted_history(rec,txt,VOICE)
                        need(raw2==raw and mpeg(raw2),"replacement_history_unstable")
                        history_readback.append({"scene":8,"origin":rec["origin"],"history_item_id":rec["history_item_id"],"request_id":rec["request_id"],"paid_response_sha256":rec["audio_sha256"],"history_audio_sha256":actual,"container_differs":actual!=rec["audio_sha256"],"history_date_unix":h["date_unix"]})
                    else:
                        result=rpc("studio_4632_pinecrest_replace_scene8",{"p_phase":"reserve","p_original_proof":rejected,"p_receipt":None})
                        need(result.get("accepted") is True and result.get("state")=="reserved","replacement_reservation_failed_no_retry")
                        rr=one("studio_4632_pinecrest_scene8_replacement",scene=8)
                        need(rr["state"]=="reserved" and rr["original_receipt"]==rec and rr["original_audio_proof"]==rejected,"replacement_reservation_readback")
                        owned();health();checkpoint()
                        def on_receipt(provider_proof):
                            x={**provider_proof,"origin":"owner_authorized_scene8_replacement","text_sha256":sha(txt.encode())}
                            result=rpc("studio_4632_pinecrest_replace_scene8",{"p_phase":"complete","p_original_proof":rejected,"p_receipt":x})
                            need(result.get("accepted") is True and result.get("state")=="received","replacement_receipt_unconfirmed_no_retry")
                            receipts[8]=x
                        raw=synthesize_voiceover_by_id(txt,voice_id=VOICE,speed=1.0,on_provider_receipt=on_receipt)
                        new_paid=1
                        rec=receipts.get(8)
                        need(rec is not None and sha(raw)==rec["audio_sha256"],"replacement_receipt_bytes_no_retry")
                        rr=one("studio_4632_pinecrest_scene8_replacement",scene=8)
                        need(rr["state"]=="received" and rr["receipt"]==rec,"replacement_receipt_readback")
                        history_readback.append({"scene":8,"origin":rec["origin"],"history_item_id":rec["history_item_id"],"request_id":rec["request_id"],"paid_response_sha256":rec["audio_sha256"],"direct_paid_response_sha256":sha(raw)})
                    peak=probe_max_volume_db(raw);seconds=probe_audio_duration_bytes(raw)
                    need(peak is not None and math.isfinite(peak) and peak>=-18 and 1<=seconds<=20 and mpeg(raw) and not is_quiet_speech(raw),"replacement_audio_failed_no_retry")
                    emit("scene8_replacement_received",paid_calls=new_paid,peak_db=round(peak,2),seconds=round(seconds,3))
                else:
                    need(peak>=-18,"unexpected_quiet_original_scene")
                data[i]=raw;receipts[i]=rec;emit("receipt_audio_verified",scene=i,peak_db=round(peak,2),seconds=round(seconds,3))
            need(len({x["history_item_id"] for x in receipts.values()})==8 and len({x["request_id"] for x in receipts.values()})==8,"duplicate_provider_identity")
            emit("all_eight_receipts_recovered",paid_calls=new_paid)
            parts=[];dur=[];lufs=[]
            for i in range(1,9):
                owned();health();payload,b=normalize_voiceover(data[i],filename=f"2517_scene_{i:02d}.mp3",normalizer_base_url=settings.get(PIPELINE_SETTING_NORMALIZER_URL))
                seconds=probe_audio_duration_bytes(b);peak=probe_max_volume_db(b);need(1<=seconds<=20 and peak is not None and peak>=-18 and not is_quiet_speech(b),"scene_normalization_failed_no_retry")
                if i==8:
                    info=quiet_signal(b,ffmpeg_bin());need(info["active_frames"]>=20 and info["voiced_frames"]>=12 and info["dynamic_db"]>=9,"normalized_last_scene_not_voiced")
                emit("normalized_scene_verified",scene=i,seconds=round(seconds,3),peak_db=round(peak,2))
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
            proof={"provider_receipts":ordered,"original_provider_receipts":original_receipts,"rejected_scene8":rejected,"history_readback":history_readback,"audio_sha256":sha(normalized),"audio_bytes":len(normalized),"seconds":round(seconds,3),"story_seconds":story_duration,"story_receipt":story}
            owned();health();checkpoint();need(not drive.list_files(query=q,page_size=10),"normalized_parent_file_appeared")
            result=rpc("studio_4632_pinecrest_commit",{"p_phase":"reserve_upload","p_proof":proof});need(result.get("accepted") is True,"parent_upload_reservation_failed_no_retry")
            owned();uploaded=drive.upload_and_share(VOICEOVER_DRIVE_FOLDER_ID,name,normalized,"audio/mpeg")
            fid=uploaded.get("id");need(re.fullmatch("[A-Za-z0-9_-]{10,128}",str(fid or "")),"normalized_parent_file_identity")
            from urllib.parse import urlparse,parse_qs
            actual=drive_voiceover_url(uploaded,fid);parsed=urlparse(actual);need(parsed.scheme=="https" and parsed.hostname=="drive.google.com" and (parse_qs(parsed.query).get("id")==[fid] or ("/file/d/"+fid+"/") in parsed.path),"parent_url_identity")
            url="https://drive.google.com/uc?id="+fid+"&export=download"
            need(read_drive(fid,32*1024*1024)==normalized,"normalized_drive_readback")
            details=encode_receipt(normalization_details(payload)+" | Seven original scenes reused; scene 8 owner-authorized replacement recorded; no Story synthesis",narration_identity(PARENT,PROFILE,VOICE," ".join(TEXTS),measured),file_id=fid,url=url,audio=normalized,generated_at=datetime.now(timezone.utc).isoformat(),attempt=LEASE,provider_receipts=ordered)
            oldnotes=field_str(r,"Production_Notes")
            newnotes,nreplaced=re.subn(r"\[timed-script\] [^\n]+",lambda _: "[timed-script] "+json.dumps(measured,ensure_ascii=False,separators=(",",":")),oldnotes,count=1)
            need(nreplaced==1,"timed_notes_replacement")
            proof.update(narration_receipt=read_receipt(details),normalization_details=details,notes=newnotes)
            owned();health();checkpoint();result=rpc("studio_4632_pinecrest_commit",{"p_phase":"commit","p_proof":proof});need(result.get("accepted") is True,"parent_commit_unconfirmed_no_retry")
            a=one("studio_4632_pinecrest_recovery_audit",parent_id=PID);need(a["state"]=="committed" and a["evidence"]==proof,"parent_commit_readback")
            emit("parent_audio_committed",original=sum(x["origin"]=="original_history" for x in ordered),new_previous_run=sum(x["origin"]=="owner_authorized_missing_scene" for x in ordered),additional_paid_calls=new_paid,story_paid_calls=0,seconds=round(seconds,3))
    health()
    # Original producer job, not an independent renderer or new request.
    result=resume_job(REQUEST);need(result.get("accepted") is True,"producer_resume_not_accepted")
    emit("original_producer_resumed")
    stop=time.monotonic()+20
    while time.monotonic()<stop:
        outs=rows("platform_outputs",content_item_id=PID)
        need({o["output_number"]:o["airtable_record_id"] for o in outs}==FAMILY,"family_changed")
        for o in outs:
            need(o["production_approved_at"] is None and o["published_at"] is None,"unexpected_publisher_activity")
        done=[o["output_number"] for o in outs if o["output_status"]=="Ready for Review" and o["render_status"]=="Rendered" and o["final_file_url"] and o["studio_preview_url"]]
        if len(done)==6:emit("delivered",outputs=sorted(done));return
        r=one("production_requests",id=REQ);job=r["production_job"]
        if job.get("step") in ("blocked","escalated"):emit("producer_blocked",step=job["step"],delivered=sorted(done));return
        time.sleep(5)
    emit("ordinary_production_pending")
if __name__=="__main__":
    if "--self-test" in sys.argv:fixture()
    else:
        try:main()
        except Exception as exc:
            code=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[a-zA-Z0-9_]+",str(exc)) else type(exc).__name__
            emit("blocked",reason=code);sys.exit(1)
