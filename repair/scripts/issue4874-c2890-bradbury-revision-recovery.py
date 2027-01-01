"""Exact Bradbury changed-script recovery using prior governed C2857 protocol."""
import hashlib,json,os,re,sqlite3,sys,time,uuid
from pathlib import Path
from datetime import datetime,timezone
from urllib.parse import unquote
ROOT=Path.cwd()
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
P="89f0324a-c5e0-4b75-9c90-96c2a1a2b7a7"
R="03dad4cb-a332-4616-9810-16014401e1a4"
I="f5d01cd5-a7bc-4df1-9958-0a260c444392"
IR="recEBSV140rQNUyzd"; RR="recnLOrmi6XyR3F3E"; J="spj-97cb226282fc"
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"
OLD_SHA="724aa151a61c19469f1a7724dc1df24d22eaf1b132f26c6c2ac6cc58ba14d013"
SCRIPT="30cf3752df65448204f3dca2a66db84ba574af7bd44a87f4988df2c604e5d068"
NOTES="73ba6b1cc0295b6c74afa3be7fbdf8204d1561f448539110f933b7f0866845ac"
HIST="Idgn286xoYZCCNfz0cto"; REQ="HgR2Vzvgtxzoo6gDrJiQ"
KEY="studio_c2890_narration_revision_recovery_v1"; LEASE="Voiceover_Normalization_Details"
IDS=dict(zip(("98fa95d1-5fb8-40dc-a8ce-f3c6db457aab","b5c7a4e1-ad7f-4d68-a2ed-c57542ed43ba","64a626a6-f71e-4be0-b416-25f367c9b245","1d605366-01dc-498c-b0fd-dfb0b082921c","07c5e1af-d579-4964-9a2e-2232c6ccd5d1","97f3b880-4ba3-489c-9d92-ccc31350e2ca"),range(15219,15225)))
def need(ok,why):
    if not ok:raise RuntimeError(why)
def sha(s):return hashlib.sha256(s.encode()).hexdigest()
def mark(k,v="PASS"):print("RECOVERY2890_"+k+"="+str(v),flush=True)
def fingerprint(voice,text):return sha(voice.strip()+"\n"+" ".join(text.split()))[:16]
def texts(notes,script):
    lines=re.findall(r"(?mi)^\[timed-script\][ \t]+([^\r\n]+)",notes)
    need(len(lines)==1,"timeline_missing")
    data,_=json.JSONDecoder().raw_decode(unquote(lines[0]).lstrip())
    seg=data["segments"]; need(data["mode"]=="timed_script" and len(seg)==9 and seg[-1].get("silent") is True and all(x.get("silent") is not True for x in seg[:-1]),"timeline_changed")
    need(all(s["index"]==n for n,s in enumerate(seg,1)),"timeline_order")
    ts=[s["voiceover_text"] for s in seg if not s.get("silent")]
    need(len(ts)==8 and len(set(ts))==8 and all(t.strip() for t in ts) and " ".join(" ".join(ts).split())==" ".join(script.split()),"script_timeline_conflict")
    return ts
def words(t):return re.findall(r"\w+",t.casefold())
def proof(h,voice,script,sub,now,old):
    t=h.get("text") or ""
    m=re.fullmatch(r"tts-lease:(\d{13}):[a-f0-9]{12}:([a-f0-9]{16})",old)
    need(m and sha(old)==OLD_SHA,"lease_identity_changed")
    start=int(m.group(1))//1000
    need(h.get("history_item_id")==HIST and h.get("request_id")==REQ and type(h.get("date_unix")) is int and start<=h["date_unix"]<=start+1200 and h.get("voice_id")==voice and h.get("model_id")=="eleven_multilingual_v2" and h.get("source")=="TTS" and h.get("content_type")=="audio/mpeg" and fingerprint(voice,t)==m.group(2) and sha(t)=="2667897ef0227aab1651ef6b8751d83bfe59e40c804c0ae3e6a705577b6bd141" and words(script)!=words(t) and fingerprint(voice,script)!=fingerprint(voice,t),"old_receipt_not_exact_or_word_equivalent")
    need(now>start+1200,"original_claim_live")
    limit,used,ext,reset=(sub.get(k) for k in ("character_limit","character_count","max_credit_limit_extension","next_character_count_reset_unix"))
    need(sub.get("status")=="active" and all(type(v)==int for v in (limit,used,ext,reset)) and ext==0 and limit-used>=20000 and used>=0 and reset>now+3600,"included_credit_or_overage_gate")
    return {"old_provider_history_id":HIST,"old_provider_request_id":REQ,"old_provider_script_sha256":sha(t),"old_provider_timestamp":h["date_unix"],"old_provider_audio_sha256":"3d90df6cc72fd5f7d69274cf68520b0e5a625192601dff4852c35f14a6dc1eb4","included_credit_headroom_at_check":limit-used,"overage_extension":ext,"credit_reset":reset}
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
        plan={15219:("Facebook","Reel","03-26T14:00"),15220:("TikTok","Video Draft","02-14T13:30"),15221:("YouTube","Short","03-08T13:30"),15222:("Instagram","Reel","03-30T12:30"),15223:("Instagram","Story","03-30T12:40"),15224:("Facebook","Story","03-26T14:10")}
        expected=plan.get(x["output_number"])
        revision="2027-01-01T07:27:"+("18.047454" if x["output_number"]>=15223 else "17.940984")+"+00:00"
        pinned=(expected is not None and (x["platform"],x["studio_output_type"])==expected[:2]
          and exact_time(planned,"2027-"+expected[2]+":00+00:00") and exact_time(drow.get("updated_at"),revision))
        if any(x.get(k) for k in ("studio_scheduled_at","youtube_scheduled_publish_at","scheduled_post_date")) or (planned and not pinned):bad.append("schedule")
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
        need(p["airtable_record_id"]=="rec75ZlfietWJ7Z1h" and p["content_number"]==2890 and p["production_request_id"]==R and p["content_profile_id"]==PROFILE and p["voiceover_status"]=="Ready" and sha(old)==OLD_SHA and sha(script)==SCRIPT and not any(e.get(k) for k in ("Voiceover_URL","Voiceover_Google_Drive_File_ID","Test_Run_ID",KEY)),"parent_changed")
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
        wanted={tuple(words(t)) for t in [script,*ts]}
        page=get("https://api.elevenlabs.io/v1/history","provider",provider,{"voice_id":voice,"model_id":"eleven_multilingual_v2","source":"TTS","page_size":100,"date_after_unix":int(old.split(":")[1])//1000-1},bound=2*1024*1024)
        need(isinstance(page.get("history"),list) and page.get("has_more") is False,"history_incomplete")
        need(all(tuple(words(row.get("text") or "")) not in wanted for row in page["history"] if row.get("voice_id")==voice and row.get("model_id")=="eleven_multilingual_v2" and row.get("source")=="TTS"),"current_narration_already_paid")
        mark("CURRENT_SCRIPT_HISTORY_ABSENT")
        mark("INCLUDED_CREDIT_GATE")
        need(gov.renew_worker_heavy(IR,token) and ownerless(path,token) and not gov.admission_paused() and not gov.circuit_open(),"ownership_lost")
        need(family()==before and one("production_requests",R,"id,airtable_record_id,idea_candidate_id,promoted_content_item_id,request_status,production_notes,production_job")==r and one("idea_candidates",I,"id,status,content_profile_id,hold:payload->>Studio_Hold_At")==idea and one("content_profiles",PROFILE,"id,voice:platform_setup->>Default_Narration_Voice_ID")["voice"]==voice,"precommit_family_changed")
        marker={**receipt,"state":"old_revision_reconciled","source_job":J,"parent_id":P,"request_id":R,"idea_id":I,"profile_id":PROFILE,"original_lease":old,"canonical_script_sha256":SCRIPT,"canonical_notes_sha256":NOTES,"scene_count":8,"committed_at":datetime.now(timezone.utc).isoformat()}
        new={**e,KEY:marker,LEASE:"reconciled_prior_script:"+HIST}
        url=PROJECT+"/rest/v1/content_items"
        params={"id":"eq."+P,"updated_at":"eq."+p["updated_at"],"voiceover_status":"eq.Ready","extras":"eq."+json.dumps(e,separators=(",",":"),ensure_ascii=False),"select":"id"}
        prepared=requests.Request("PATCH",url,params=params).prepare()
        if len(prepared.url)>7800:
            mark("CAS_URL_BYTES",len(prepared.url));mark("STATE","atomic_sql_required")
            return
        answer=pack(s.patch(url,params=params,headers={**headers,"Prefer":"return=representation"},json={"extras":new},timeout=(5,20),allow_redirects=False,stream=True),"supabase",4096)
        need(answer==[{"id":P}],"atomic_cas_not_committed")
        got=one("content_items",P,"id,receipt:extras->"+KEY+",lease:extras->>"+LEASE)
        need(got["receipt"]==marker and got["lease"]!=old,"postcommit_receipt_unverified")
        mark("OLD_REVISION_RECONCILED")
    finally:
        gov.release_worker_heavy(IR,token)
        mark("CALLS",json.dumps(counts)); mark("BYTES",json.dumps(sizes))
    if not ownerless(path):
        mark("STATE","existing_producer_owner");return
    response=pack(s.post("http://127.0.0.1:3350/jobs/studio-produce/resume",headers=local,json={"production_request_record_id":RR},timeout=(5,30),allow_redirects=False,stream=True),"local",8192,202)
    need(response.get("accepted") is True and response.get("queued") is True and response.get("production_request_record_id")==RR,"resume_unverified")
    mark("STATE","governed_resume_accepted")
if __name__=="__main__":
    try:
        if "--self-test" in sys.argv: # SELFTEST_START
            assert len(IDS)==6 and len(set(IDS.values()))==6
            raw=[{"index":i,"voiceover_text":str(i),"silent":i==9} for i in range(1,10)]
            assert texts("[timed-script] "+json.dumps({"mode":"timed_script","segments":raw}),"1 2 3 4 5 6 7 8")==list("12345678")
            try:texts("[timed-script] "+json.dumps({"mode":"timed_script","segments":raw[:-1]}),"1 2 3 4 5 6 7 8")
            except RuntimeError:pass
            else:raise AssertionError("missing exact closing scene accepted")
            assert fingerprint("v","a b")!=fingerprint("v","b a")
            for args in [({}, "v","script",{},time.time(),"invalid")]:
                try:proof(*args)
                except RuntimeError:pass
                else:raise AssertionError("unverified receipt accepted")
            out=[{"id":k,"output_number":v,"platform":str(v),"studio_output_type":"Video","output_status":"In Production","render_status":None,"review_status":None} for k,v in IDS.items()]
            d=[{"platform_output_id":k} for k in IDS]
            scope(out,d,[])
            fb=[dict(x,platform="Facebook",studio_output_type="Story") if x["output_number"]==15224 else x for x in out]
            plan=[dict(x,scheduled_at="2027-03-26T14:10:00+00:00",updated_at="2027-01-01T07:27:18.047454+00:00") if IDS[x["platform_output_id"]]==15224 else x for x in d]
            scope(fb,plan,[])
            vals=[("Facebook","Reel","03-26T14:00"),("TikTok","Video Draft","02-14T13:30"),("YouTube","Short","03-08T13:30"),("Instagram","Reel","03-30T12:30"),("Instagram","Story","03-30T12:40"),("Facebook","Story","03-26T14:10")]
            for x in out:
                x["platform"],x["studio_output_type"],_=vals[x["output_number"]-15219]
            allplan=[dict(x,scheduled_at="2027-"+vals[IDS[x["platform_output_id"]]-15219][2]+":00+00:00",updated_at="2027-01-01T07:27:"+("18.047454" if IDS[x["platform_output_id"]]>=15223 else "17.940984")+"+00:00") for x in d]
            scope(out,allplan,[])
            try:scope(fb,[dict(x,scheduled_at="2027-03-26T14:11:00+00:00") if x.get("scheduled_at") else x for x in plan],[])
            except RuntimeError:pass
            else:raise AssertionError("changed planned slot accepted")
            for changed,c in [([dict(out[0],do_not_publish=True),*out[1:]],[]),(out,[{"output_id":out[0]["id"]}]),([dict(out[0],production_approved_at="now"),*out[1:]],[])]:
                try:scope(changed,d,c)
                except RuntimeError:pass
                else:raise AssertionError("unsafe output accepted")
            for amended in [dict(out[0],yt_id="provider-id"),dict(out[0],yt_job="pending-job"),dict(out[0],post_id="posted"),dict(out[0],yt_receipt="provider-response"),dict(out[0],youtube_scheduled_publish_at="2027-01-01T13:00:00Z")]:
                try:scope([amended,*out[1:]],d,[])
                except RuntimeError:pass
                else:raise AssertionError("unsafe publication state accepted")
            mark("SELFTEST")
        else:main() # SELFTEST_END
    except Exception as e:
        why=str(e);mark("STOP",why if re.fullmatch(r"[a-z_]+",why) else type(e).__name__);sys.exit(1)
