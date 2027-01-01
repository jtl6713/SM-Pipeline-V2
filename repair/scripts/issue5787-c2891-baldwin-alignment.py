import hashlib,json,os,re,sqlite3,sys,time,uuid
from pathlib import Path
from datetime import datetime,timezone
from urllib.parse import unquote
ROOT=Path.cwd()
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
P="4487cdb3-3d6d-4015-8071-963305892f7a"
R="262e834c-df8e-403c-ad36-f3b35707a5de"
I="fb10a1e4-423a-4963-8d19-e3d15b15ca08"
IR="recwaUXTzNEntxXin"; RR="recamF7QNGZWnO8xX"; J="spj-b5c71a6a3b04"
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"
OLD_SHA="2dd9d7856d3f367cbf0e59fea6e7f9724d91e75e985ba1e12b52852ccf1f2d80"
SCRIPT="70c380ad8a60ad4cf2951e478e9d20f526b068ad70802fe4282658469e9e99fd"
NOTES="c5cf4b2001f9246294da267388577faa1076d097551f392325e56e2fdb3cef0c"
HIST="28oS3T09uHqx5jw68JJS"; REQ="17WBdzGEiy8brCrHsv7o"
KEY="studio_c2891_aligned_narration_recovery_v1"; LEASE="Voiceover_Normalization_Details"
IDS=dict(zip(("48811190-6c06-49d7-a2bc-b6c6e2a63ac9","0115c634-f64d-4012-82a6-48359a44a6a6","b01f590f-f2d7-4659-b1bd-87f8528ca167","3733e627-791f-4850-8af1-febc4cd6bcc6","b93570ca-e056-4737-84e8-7bfd7f0efc5a","9e4d09f2-b157-4acd-9769-cb72bfe7b2b5"),range(15225,15231)))
AUDIO="abd2a36d4772f59723f15442c652be34b8b5809d36126aa143f75b4e2ef850c6"
DURATION=33.854694
def need(ok,why):
    if not ok:raise RuntimeError(why)
def sha(s):return hashlib.sha256(s.encode()).hexdigest()
def mark(k,v="PASS"):print("ALIGNMENT2891_"+k+"="+str(v),flush=True)
def fingerprint(voice,text):return sha(voice.strip()+"\n"+" ".join(text.split()))[:16]
def texts(notes,script):
    lines=re.findall(r"(?mi)^\[timed-script\][ \t]+([^\r\n]+)",notes)
    need(len(lines)==1,"timeline_missing")
    data,_=json.JSONDecoder().raw_decode(unquote(lines[0]).lstrip())
    seg=data["segments"]; need(data["mode"]=="timed_script" and len(seg) in (7,8) and sum(not x.get("silent") for x in seg)==7 and all(not x.get("silent") for x in seg[:7]) and (len(seg)==7 or seg[-1].get("silent") is True),"timeline_changed")
    need(all(s["index"]==n for n,s in enumerate(seg,1)),"timeline_order")
    ts=[s["voiceover_text"] for s in seg if not s.get("silent")]
    need(len(ts)==7 and len(set(ts))==7 and all(t.strip() for t in ts) and " ".join(" ".join(ts).split())==" ".join(script.split()),"script_timeline_conflict")
    return ts
def words(t):return re.findall(r"\w+",t.casefold())
def proof(h,voice,script,sub,now,old):
    m=re.fullmatch(r"tts-lease:(\d{13}):[a-f0-9]{12}:([a-f0-9]{16})",old)
    need(m and sha(old)==OLD_SHA,"lease_identity_changed")
    start=int(m.group(1))//1000
    need(h.get("history_item_id")==HIST and h.get("request_id")==REQ and type(h.get("date_unix")) is int and start<=h["date_unix"]<=start+1200 and h.get("voice_id")==voice and h.get("model_id")=="eleven_multilingual_v2" and h.get("source")=="TTS" and h.get("content_type")=="audio/mpeg" and sha(h.get("text") or "")==SCRIPT and sha(script)==SCRIPT and fingerprint(voice,script)==m.group(2),"paid_receipt_not_exact")
    need(now>start+1200,"original_claim_live")
    limit,used,ext,reset=(sub.get(k) for k in ("character_limit","character_count","max_credit_limit_extension","next_character_count_reset_unix"))
    need(sub.get("status")=="active" and all(type(v)==int for v in (limit,used,ext,reset)) and ext==0 and limit-used>=20000 and used>=0 and reset>now+3600,"included_credit_or_overage_gate")
    return {"provider_history_id":HIST,"provider_request_id":REQ,"audio_sha256":AUDIO,"script_sha256":SCRIPT,"notes_sha256":NOTES,"original_lease_sha256":OLD_SHA,"included_credit_headroom":limit-used,"credit_reset":reset,"overage_extension":ext}
def ranges(alignment,scenes,duration):
    import math
    def compact(t):return "".join(c.casefold() for c in t if c.isalnum())
    chars=alignment.get("characters")
    need(isinstance(chars,list) and 0<len(chars)<4000,"alignment_characters_missing")
    loss=alignment.get("loss")
    need(type(loss) in (int,float) and math.isfinite(loss) and 0<=loss<=0.5,"alignment_loss_gate")
    timeline=[]; txt=[];prev=0.0
    for c in chars:
        v=c.get("text","");start=c.get("start");end=c.get("end")
        if not compact(v):continue
        need(len(v)==1 and type(start) in (int,float) and type(end) in (int,float) and math.isfinite(start) and math.isfinite(end) and 0<=start<=end<=duration+0.05 and start>=prev-0.01,"invalid_alignment_time")
        prev=end;txt.append(compact(v));timeline.append((start,end))
    expected=[compact(x) for x in scenes]
    need("".join(txt)=="".join(expected) and len(txt)==sum(map(len,expected)),"alignment_transcript_mismatch")
    offsets=[];n=0
    for t in expected:
        need(len(t)>0,"empty_scene")
        begin=n;n+=len(t);offsets.append((timeline[begin][0],timeline[n-1][1]))
    need(all(b>a for a,b in offsets) and all(offsets[i][1]<=offsets[i+1][0]+0.01 for i in range(len(offsets)-1)),"alignment_scene_overlap")
    cuts=[0.0]+[(offsets[i][1]+offsets[i+1][0])/2 for i in range(len(offsets)-1)]+[duration]
    need(all(b-a>=1 for a,b in zip(cuts,cuts[1:])),"alignment_scene_too_short")
    return [[round(a,6),round(b,6)] for a,b in zip(cuts,cuts[1:])]
def durable(path,value,exclusive=False):
    data=json.dumps(value,ensure_ascii=False,separators=(",",":"))
    tmp=path if exclusive else path.with_suffix(".tmp")
    with tmp.open("x" if exclusive else "w",encoding="utf-8") as w:
        w.write(data);w.flush();os.fsync(w.fileno())
    if not exclusive:os.replace(tmp,path)
def scope(o,d,c):
    need(len(o)==len(d)==6 and {x["id"] for x in o}==set(IDS) and {x["platform_output_id"] for x in d}==set(IDS) and len({(x["platform"],x["studio_output_type"]) for x in o})==6 and not c,"family_or_claim_changed")
    dest={x["platform_output_id"]:x for x in d}
    for x in o:
        bad=[k for k in ("do_not_publish","test_run_id","published_at","platform_post_url","remotion_job_id","production_approved_at","final_file_url","studio_preview_url","youtube_stage","yt_id","yt_job","post_id","yt_receipt") if x.get(k)]
        if x.get("publish_status") not in (None,"","Not Ready"):bad.append("publish_status")
        # The six preexisting unapproved destination plans are not actual
        # output schedules. Pin original values and revisions, preserve
        # it across both family reads; all actual schedules remain disallowed.
        drow=dest[x["id"]]
        def exact_time(value,want):
            try:return datetime.fromisoformat(str(value).replace("Z","+00:00"))==datetime.fromisoformat(want)
            except (TypeError,ValueError):return False
        planned=drow.get("scheduled_at")
        plan={15225:("Instagram","Reel","03-30T18:30"),15226:("Facebook","Reel","03-27T14:00"),15227:("TikTok","Video Draft","02-14T19:30"),15228:("YouTube","Short","03-08T19:30"),15229:("Instagram","Story","03-30T18:40"),15230:("Facebook","Story","03-27T14:10")}
        expected=plan.get(x["output_number"])
        revision="2027-01-01T07:51:"+("59.701821" if x["output_number"]>=15229 else "59.675762")+"+00:00"
        pinned=(expected is not None and (x["platform"],x["studio_output_type"])==expected[:2]
          and exact_time(planned,"2027-"+expected[2]+":00+00:00") and exact_time(drow.get("updated_at"),revision))
        if any(x.get(k) for k in ("studio_scheduled_at","youtube_scheduled_publish_at","scheduled_post_date")) or not pinned:bad.append("schedule")
        if x.get("publish_hold_set_at") and not (x.get("publish_hold_released_at") and x["publish_hold_released_at"]>=x["publish_hold_set_at"]):bad.append("hold")
        if x["output_number"]!=IDS[x["id"]] or x["output_status"]!="In Production" or x["render_status"] not in (None,"Ready for Render") or x["review_status"] not in (None,"Pending Review"):bad.append("status")
        if bad:
            mark("OUTPUT_GATE",json.dumps({"output":x["output_number"],"fields":bad},separators=(",",":")));raise RuntimeError("output_state_changed")
def ownerless(path,token=""):
    with sqlite3.connect(path.resolve(strict=True).as_uri()+"?mode=ro",uri=True,timeout=3) as db:
        db.execute("PRAGMA query_only=ON")
        return not db.execute("SELECT 1 FROM producer_jobs WHERE request_id IN (?,?) LIMIT 1",(RR,R)).fetchone() and not db.execute("SELECT 1 FROM resource_leases WHERE lease_key IN (?,?,?) AND lease_until>? AND (token IS NULL OR token<>?) LIMIT 1",(RR,R,IR,time.time(),token)).fetchone()
def main():
    import requests
    from dotenv import dotenv_values
    env=dotenv_values(ROOT/".env"); key=env.get("SUPABASE_SERVICE_ROLE_KEY"); secret=env.get("PIPELINE_RUNNER_SHARED_SECRET"); el=env.get("ELEVENLABS_API_KEY")
    path=Path(env.get("STUDIO_GOVERNOR_DB_PATH") or "")
    need(key and secret and el and path.is_absolute() and str(env.get("SUPABASE_URL")).rstrip("/")==PROJECT,"environment_gate")
    s=requests.Session(); s.trust_env=False
    counts={"supabase":0,"provider":0,"local":0}; sizes=dict(counts)
    headers={"apikey":key,"Authorization":"Bearer "+key}; local={"X-Pipeline-Secret":secret}; provider={"xi-api-key":el,"Accept":"application/json"}
    def pack(response,category,bound=131072,code=200):
        counts[category]+=1
        with response:
            if response.status_code!=code:mark("HTTP",category+":"+str(response.status_code));raise RuntimeError(category+"_http_failed")
            b=bytearray()
            for chunk in response.iter_content(4096):
                b.extend(chunk);sizes[category]+=len(chunk);need(len(b)<=bound,"response_bound")
            return json.loads(b)
    def get(url,category,h,params=None,bound=131072):
        return pack(s.get(url,headers=h,params=params,timeout=(5,20),allow_redirects=False,stream=True),category,bound)
    def rows(table,params):
        rec=get(PROJECT+"/rest/v1/"+table,"supabase",headers,{**params,"limit":7})
        need(isinstance(rec,list) and len(rec)<=7,"result_bound");return rec
    def one(table,id,select):
        rec=rows(table,{"id":"eq."+id,"select":select});need(len(rec)==1,"identity_not_unique");return rec[0]
    def family():
        o=rows("platform_outputs",{"content_item_id":"eq."+P,"select":"id,output_number,platform,studio_output_type,output_status,render_status,review_status,do_not_publish,test_run_id,published_at,platform_post_url,publish_status,youtube_stage,yt_id:error_messages->>YouTube_Video_ID,yt_job:error_messages->>YouTube_Upload_Job_ID,post_id:error_messages->>Platform_Post_ID,yt_receipt:error_messages->>Platform_Publish_Response,remotion_job_id,production_approved_at,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,final_file_url,studio_preview_url,publish_hold_set_at,publish_hold_released_at,updated_at"})
        d=rows("production_request_outputs",{"production_request_id":"eq."+R,"enabled":"eq.true","select":"id,platform_output_id,scheduled_at,updated_at"})
        c=rows("studio_render_claims_4403",{"output_id":"in.("+",".join(IDS)+")","state":"in.(claimed,attached)","select":"output_id"})
        scope(o,d,c)
        return sorted(o,key=lambda x:x["id"]),sorted(d,key=lambda x:x["id"])
    def gates():
        h=get("http://127.0.0.1:3350/health","local",{})
        w=get("http://127.0.0.1:3350/admin/workload","local",local)
        need(h.get("ok") and h.get("studio_write_source")=="supabase" and h.get("supabase_pipeline_writes") and h.get("workload_governor_enabled") and h.get("i1_durable_jobs") and not h.get("recovery_read_only") and w.get("ok") and w.get("enabled") and w.get("database_circuit_phase")=="closed" and not w.get("admission_paused") and not w.get("smv1_maintenance_active"),"runner_health_fence")
    gates()
    from config import load_settings
    try:settings=load_settings()
    except ValueError:
        need(not re.fullmatch(r"[0-9]+",os.environ.get("PORT","3350").strip()),"settings_error")
        os.environ["PORT"]="3350"; settings=load_settings()
    need(settings["supabase_url"]==PROJECT,"settings_project_gate")
    from studio_produce import workload_governor as gov
    need(gov.database_path().resolve(strict=True)==path.resolve(strict=True),"governor_path_changed")
    token=str(uuid.uuid4())
    for n in range(5):
        need(gov.enabled() and not gov.recovery_read_only_active() and not gov.admission_paused() and not gov.circuit_open() and ownerless(path,token),"governor_or_owner_gate")
        if gov.claim_worker_heavy(IR,token,denial=[]):break
        if n==4:raise RuntimeError("capacity_wait_expired")
        time.sleep(15)
    try:
        p=one("content_items",P,"id,airtable_record_id,content_number,production_request_id,content_profile_id,updated_at,voiceover_status,extras")
        e=p["extras"]; script=e.get("Voiceover_Script") or ""; old=e.get(LEASE) or ""
        need(p["airtable_record_id"]=="recZQgylBRQlWVrM8" and p["content_number"]==2891 and p["production_request_id"]==R and p["content_profile_id"]==PROFILE and p["voiceover_status"]=="Ready" and sha(old)==OLD_SHA and sha(script)==SCRIPT and not any(e.get(k) for k in ("Voiceover_URL","Voiceover_Google_Drive_File_ID","Test_Run_ID",KEY)),"parent_changed")
        r=one("production_requests",R,"id,airtable_record_id,idea_candidate_id,promoted_content_item_id,request_status,production_notes,production_job")
        j=r["production_job"]
        need(r["airtable_record_id"]==RR and r["idea_candidate_id"]==I and r["promoted_content_item_id"]==P and r["request_status"]=="Promoted" and sha(r["production_notes"])==NOTES and j.get("job_id")==J and j.get("step")=="escalated" and j.get("error")=="voiceover_claim_or_attempt_reconciliation_required" and not j.get("paused") and not j.get("selected_photo_identity") and j.get("route")=="uploaded:photo_sequence","request_changed")
        ts=texts(r["production_notes"],script); need(sum(map(len,ts))<=1000,"credit_bound")
        idea=one("idea_candidates",I,"id,status,content_profile_id,hold:payload->>Studio_Hold_At")
        need(idea["status"]=="Promoted" and idea["content_profile_id"]==PROFILE and not idea["hold"],"idea_hold_or_identity_changed")
        voice=one("content_profiles",PROFILE,"id,voice:platform_setup->>Default_Narration_Voice_ID")["voice"]
        before=family()
        h=get("https://api.elevenlabs.io/v1/history/"+HIST,"provider",provider,bound=65536)
        sub=get("https://api.elevenlabs.io/v1/user/subscription","provider",provider,bound=65536)
        receipt=proof(h,voice,script,sub,time.time(),old)
        with s.get("https://api.elevenlabs.io/v1/history/"+HIST+"/audio",headers={"xi-api-key":el,"Accept":"audio/mpeg"},timeout=(5,30),allow_redirects=False,stream=True) as response:
            counts["provider"]+=1;need(response.status_code==200,"paid_audio_fetch_failed")
            wave=bytearray()
            for chunk in response.iter_content(65536):
                wave.extend(chunk);sizes["provider"]+=len(chunk);need(len(wave)<=1048576,"audio_bound")
        wave=bytes(wave);need(hashlib.sha256(wave).hexdigest()==AUDIO and len(wave)==559447,"paid_audio_changed")
        from audio.voiceover_duration import probe_audio_duration_bytes
        duration=probe_audio_duration_bytes(wave);need(abs(duration-DURATION)<0.01,"paid_duration_changed")
        journal=path.with_name("p2-baldwin-2891-align-v1.json")
        need(gov.renew_worker_heavy(IR,token) and ownerless(path,token) and not gov.admission_paused() and not gov.circuit_open(),"ownership_lost")
        if journal.exists():
            record=json.loads(journal.read_text(encoding="utf-8"))
            need(record.get("state")=="aligned" and all(record.get(k)==receipt[k] for k in ("provider_history_id","audio_sha256","script_sha256","notes_sha256","original_lease_sha256")),"prior_alignment_attempt_requires_reconciliation")
            cuts=ranges(record["alignment"],ts,duration)
            need(cuts==record["cuts"],"persisted_alignment_changed")
            mark("STATE","alignment_receipt_reused")
        else:
            need(family()==before and one("production_requests",R,"id,airtable_record_id,idea_candidate_id,promoted_content_item_id,request_status,production_notes,production_job")==r and one("content_items",P,"id,airtable_record_id,content_number,production_request_id,content_profile_id,updated_at,voiceover_status,extras")==p,"pre_alignment_identity_changed")
            record={**receipt,"state":"attempt_started","started_at":datetime.now(timezone.utc).isoformat()}
            durable(journal,record,True)
            alignment=pack(s.post("https://api.elevenlabs.io/v1/forced-alignment",headers=provider,files={"file":("narration.mp3",wave,"audio/mpeg")},data={"text":script},timeout=(5,90),allow_redirects=False,stream=True),"provider",1048576)
            record={**record,"state":"response_received","alignment":alignment}
            durable(journal,record)
            cuts=ranges(alignment,ts,duration)
            record.update(state="aligned",cuts=cuts,duration=duration,completed_at=datetime.now(timezone.utc).isoformat())
            durable(journal,record);mark("STATE","alignment_receipt_persisted")
        mark("EVIDENCE",json.dumps({"content":2891,"sceneCount":len(cuts),"loss":record["alignment"]["loss"],"cuts":cuts,"audioSha256":AUDIO,"scriptSha256":SCRIPT,"ttsCalls":0},separators=(",",":")))
    finally:
        gov.release_worker_heavy(IR,token);mark("CALLS",json.dumps(counts));mark("BYTES",json.dumps(sizes))
if __name__=="__main__":
    try:
        if "--self-test" in sys.argv: # SELFTEST_START
            assert len(IDS)==6
            a={"loss":0.1,"characters":[{"text":"a","start":0.1,"end":0.2},{"text":"b","start":2.1,"end":2.2}]}
            assert ranges(a,["a","b"],4)==[[0.0,1.15],[1.15,4]]
            for bad in [dict(a,loss=0.9),dict(a,characters=a["characters"][:1]),dict(a,characters=list(reversed(a["characters"])))]:
                try:ranges(bad,["a","b"],4)
                except RuntimeError:pass
                else:raise AssertionError("unsafe alignment accepted")
            mark("SELFTEST")
        else:main() # SELFTEST_END
    except Exception as e:
        why=str(e);mark("STOP",why if re.fullmatch(r"[a-z_]+",why) else type(e).__name__);sys.exit(1)
