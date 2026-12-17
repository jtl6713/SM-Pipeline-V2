"""Render-only continuation for committed #12893. No provider client, TTS, uploads, or source mutation.
Only exact established output; normal governor, T1, R4 and R5.
"""
import copy,hashlib,io,json,math,os,re,sys,time
from datetime import datetime,timezone
from pathlib import Path
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
LOCAL="http://127.0.0.1:3350"; CDN="https://media.chicagoshining.com/"
OID="20dc7cb5-ee2c-454b-b161-3676a74686fe"; RID="recmyjHSI1tcZSVHW"; NUM=12893
PARENT="b66b4e8d-a037-4996-84eb-0d5c0b35d034"; PKEY="recNr0Y3Ek9Asz2vI"
REQ="deedf7fd-8dde-4b1b-ba0f-b5554790cc2b"; RKEY="recUeYnYIXND2T7uu"; JOB="spj-c40fa63aff10"
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"; PROFILE_KEY="recF7UAn0LkMZZrWZ"; DEST="rec4h9FOMKDnGtErk"
HELD={12894,13200,13201,13202}; APPROVED=12892; BRAND="LA Shining"
OLD=(("recqspBv8vwsDNeFu","1g8cL6l7cck9PURlDmcKpjBMyuXwNWgot","Grand-Central-Market-3__9x16__fill-crop-v2.jpg"),("recRbJNRVWZ2eUqHp","13Ro5-3eZ_2FWj9nsTpk_R4t-4QX_Ure3","Grand-Central-Market-1__9x16__fill-crop-v2.jpg"))
# num, raw catalog, raw Drive, exact prepared variant, variant Drive, source ID, donor
SOURCES=((1,"recVLm053TA1VHkSr","1k8KVzEa5rR_fdTHRzMwvSybAXQ1AYIrE","recK7bpQHGjIlIv7W","17HDvegeaBG4Elt-io_XEhdjgV00XNpV3","f519f1f3ddc345ef80","recUqgcqA8ouO0Cjw"),(4,"recgi2oRREkNrMgV1","1G58v5V3OLWASsj8nqnNDx5dbRG0eNBrP","recY3zgUQQOFF2KvA","1VIsrOzpHhIyCvJkS5kjsfCtsOyG3Ga7w","5f10ece26119499b98","recNnIyUFaXyaGQI5"))
OLD_VOICE_ID="1rU4LBDQJthWaBJGQ8N8DXAZL15CjOMTO"; OLD_VOICE_URL="https://drive.google.com/uc?id="+OLD_VOICE_ID+"&export=download"
OLD_VOICE_SHA="2f76f61bd8ac8e7a330a6fb1d3ad1442022176ca26d01e8946a8ee14ffc7f2da"
OLD_SCRIPT_SHA="63b52dbd672afc1ebcbc5f058e2e8a050845b081c5b93a4f76768403eceaf151"
TEXT="Craving a Little Tokyo snack walk in Los Angeles? From fluffy sweets to savory street bites, this is your sign to explore Japanese flavors around the city. Save this for your next foodie stroll and tell me which snack you’re grabbing first!"
CAPTION=TEXT+"\n\n#LosAngeles #LittleTokyoLA #LAEats #Foodie #Travel"
VOICE="hv8WzBOrsvuSUeIQGOCM"
MUSIC_ID="1lPIWq8UD4x_3fBA0NkupYNLeEAxytK3p"; MUSIC_URL="https://drive.google.com/uc?export=download&id="+MUSIC_ID; MUSIC_ASSET="rec2Tv0guQNHkcACP"
RESERVATION="2026-12-15T06:01:00+00:00"; MARK="Studio_Little_Tokyo_Narration_Revision_4632"
FENCES=("production_approved_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","studio_scheduled_at","youtube_scheduled_publish_at","publish_hold_reason","publish_hold_source","test_run_id","publish_asset_url","remotion_job_id","final_file_url","studio_preview_url","remotion_props")
BAG_FENCES=("Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","SM_Factory_Supabase_Approval_Receipt","Platform_Post_ID","Platform_Media_ID","YouTube_Video_ID","Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Attempt_Count","TikTok_Draft_Publish_ID","Studio_R4_Render_Claim_4403","Studio_Selected_Photo_Render_Claim","Studio_Scoped_Mix_4324")
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def sha(b):return hashlib.sha256(b).hexdigest()
def digest(v):return sha(json.dumps(v,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode())
def instant(v):return datetime.fromisoformat(v.replace("Z","+00:00"))
def empty(v):return v in (None,"",False,0,"0","false","null",{},[])
def name(spec):return "Little Tokyo "+str(spec[0])+"__9x16__fill-crop-v2.jpg"
def token(v):return isinstance(v,str) and bool(re.fullmatch("[A-Za-z0-9_-]{8,128}",v))
def fences(o,initial):
    bag=o.get("error_messages") or {}
    return (o.get("do_not_publish") is False and o.get("review_status") is None and
         ((o.get("auto_publish_enabled") is None and o.get("publish_status")=="Ready to Publish" and o.get("publish_retry_eligible") is True) if initial else
          (o.get("auto_publish_enabled") is False and o.get("publish_status")=="Not Ready" and o.get("publish_retry_eligible") is False)) and
         instant(o["scheduled_post_date"])==instant(RESERVATION) and not any(not empty(o.get(k)) for k in FENCES) and not any(not empty(bag.get(k)) for k in BAG_FENCES))
def family(p,r,links,siblings):
    j=r.get("production_job") or {}
    need(p.get("id")==PARENT and p.get("airtable_record_id")==PKEY and p.get("production_request_id")==REQ and p.get("content_profile_id")==PROFILE and r.get("id")==REQ and r.get("airtable_record_id")==RKEY and r.get("promoted_content_item_id")==PARENT and r.get("request_status")=="Promoted" and r.get("production_notes")=="origin=autonomous" and j.get("job_id")==JOB and j.get("step")=="render" and j.get("detail")=="Prepared destination complete; independent expired reservation remains fenced" and not j.get("lease_token") and not j.get("selected_photo_identity"),"original_family_changed")
    enabled=[x for x in links if x.get("enabled") is True]
    need(len(links)==9 and len(enabled)==6 and len({x["platform_output_id"] for x in enabled})==6 and all(x.get("content_item_id")==PARENT and x.get("production_request_id")==REQ for x in enabled) and all(x.get("platform_output_id") is None for x in links if x.get("enabled") is not True),"fanout_changed")
    ds=[x for x in enabled if x["platform_output_id"]==OID]
    need(len(ds)==1 and ds[0].get("airtable_record_id")==DEST and ds[0].get("platform")=="TikTok" and ds[0].get("output_type")=="Video Draft" and ds[0].get("aspect_ratio")=="9:16","destination_changed")
    need({x["output_number"] for x in siblings}==HELD|{APPROVED} and all(x.get("content_item_id")==PARENT for x in siblings) and {x["id"] for x in siblings}|{OID}=={x["platform_output_id"] for x in enabled},"siblings_identity")
    for x in siblings:
        if x["output_number"]==APPROVED:
            need(x.get("airtable_record_id")=="recT5B8R0r3CxTPTq" and x.get("output_status")=="Approved for Publishing" and x.get("review_status")=="Approved" and x.get("render_status")=="Rendered" and x.get("final_file_url"),"approved_sibling_changed")
        else:need(x.get("do_not_publish") is True and x.get("publish_hold_reason"),"held_sibling_changed")
AUDIO_SHA="5a2bab6fe2d99beae9c345c0aaf9526df59047e28a7cfee615d06ee16c1209d6"
SOURCE_HASHES=("2a65dcd9658d58e794f7e69ff4f90a85186fcd9b97adc27468c0b9ccb454f4a2","85999d15e796bd9abd558585d11cc9ca82b339eee9a870829fff460f6aa2a99d")
def committed_material(o,p):
    b=o.get("error_messages") or {};m=b.get(MARK) or {};s=o.get("selected_assets") or {};c=o.get("render_clip_list") or [];prep=s.get("render_prep") or {}
    need((o.get("id"),o.get("airtable_record_id"),o.get("output_number"),o.get("content_item_id"),o.get("content_profile_id"),o.get("platform"),o.get("studio_output_type"),o.get("aspect_ratio"))==(OID,RID,NUM,PARENT,PROFILE,"TikTok","Video Draft","9:16") and o.get("output_title")=="Little Tokyo Snack Walk" and o.get("render_total_frames")==900 and o.get("output_caption")==CAPTION,"output_identity")
    need(m.get("schema")=="studio.exact-output-narration-revision.1" and m.get("state")=="committed" and m.get("output_record_id")==RID and m.get("parent_record_id")==PKEY and m.get("profile_id")==PROFILE and m.get("voice_id")==VOICE and m.get("text")==TEXT and m.get("script_sha256")==sha(TEXT.encode()) and m.get("original_script_sha256")==OLD_SCRIPT_SHA and m.get("original_narration_receipt",{}).get("audio_sha256")==OLD_VOICE_SHA and m.get("normalized_audio_sha256")==AUDIO_SHA and m.get("normalized_duration_seconds")==13.746 and m.get("authorization")=="owner_directed_single_replacement_4632" and m.get("publishing_authorized") is False,"committed_receipt_identity")
    pr=m.get("provider_receipt") or {}
    need(pr.get("provider")=="elevenlabs" and pr.get("requested_voice_id")==VOICE and token(pr.get("request_id")) and token(pr.get("history_item_id")) and re.fullmatch("[a-f0-9]{64}",pr.get("audio_sha256","")),"provider_receipt")
    need(token(m.get("file_id")) and m["file_id"]!=OLD_VOICE_ID and m.get("voiceover_url")=="https://drive.google.com/uc?id="+m["file_id"]+"&export=download" and b.get("Voiceover_URL")==m["voiceover_url"] and prep.get("voiceover_url")==m["voiceover_url"] and prep.get("brand_text")==b.get("Brand_Text")==BRAND and b.get("Music_URL")==prep.get("music_url")==MUSIC_URL,"corrected_audio_plan")
    need(sha((p.get("extras",{}).get("Voiceover_Script") or "").encode())==OLD_SCRIPT_SHA and p["extras"].get("Voiceover_URL")==OLD_VOICE_URL,"original_parent_narration_changed")
    need(s.get("authority")=="studio_owner_authorized_library_source_revision" and s.get("production_request_record_id")==RKEY and s.get("production_request_output_record_id")==DEST and s.get("selection_status")=="Selected" and s.get("validation_status")=="Valid" and s.get("target_total_frames")==900 and len(c)==len(s.get("selected_clips") or [])==len(m.get("sources") or [])==2 and json.loads(prep["render_clip_list_json"])==c and prep.get("render_status")=="Ready for Render","corrected_selection_plan")
    for i,(row,sel,ev,spec,h) in enumerate(zip(c,s["selected_clips"],m["sources"],SOURCES,SOURCE_HASHES)):
        need(ev.get("sha256")==h and ev.get("variant_id")==spec[3] and ev.get("drive_id")==spec[4] and ev.get("url")==CDN+"studio/previews/repairs/issue4632/little-tokyo/source-"+h+".jpg" and row.get("url")==sel.get("url")==ev["url"] and row.get("mediaAssetRecordId")==sel.get("media_asset_record_id")==spec[3] and row.get("googleDriveFileId")==sel.get("google_drive_file_id")==spec[4] and row.get("startFrame")==sel.get("startFrame")==i*450 and row.get("durationFrames")==sel.get("durationFrames")==450 and row.get("beatSync") is sel.get("beatSync") is False,"corrected_source_clip")
    need(len({x["pixel_sha256"] for x in m["sources"]})==2 and o.get("thumbnail_url")==m.get("cover",{}).get("url"),"source_cover_identity")
    return m
def ready_state(o,cs):
    need(o.get("output_status")=="In Production" and o.get("render_status") in ("Waiting in Render Queue","Ready for Render") and o.get("updated_at") and fences(o,False) and not cs,"not_unclaimed_preapproval")
    b=o["error_messages"]
    need(b.get("Timing_Status") in (None,"","Skipped") and not b.get("Timing_Timeline_JSON"),"not_timing_skip")
def ready_fence(o,p,cs):
    m=committed_material(o,p)
    ready_state(o,cs)
    return m

def main():
    import requests
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from studio_produce import workload_governor as g
    from airtable.client import AirtableClient
    from airtable.constants import PLATFORM_OUTPUTS_TABLE,CONTENT_ITEMS_TABLE
    from integrations.google_drive import GoogleDriveClient
    from audio.voiceover_duration import probe_audio_duration_bytes
    from t1.processor import process_one as t1
    from r4.processor import process_one as r4
    from render.concurrent_claim import trial_enabled,claim_marker
    from r5.processor import process_one_output,_classify_status,_status_payload
    from r4.render_request import choose_render_request,LITTLE_TOKYO_CORRECTED_TEXT,LITTLE_TOKYO_NARRATION_REVISION
    from config import PIPELINE_RUNNER_CODE_VERSION
    need((LITTLE_TOKYO_CORRECTED_TEXT,LITTLE_TOKYO_NARRATION_REVISION)==(TEXT,MARK),"installed_contract_changed")
    client=AirtableClient();drive=GoogleDriveClient()
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"];sb={"apikey":key,"Authorization":"Bearer "+key};rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def req(method,url,headers=None,params=None,body=None,raw=False):
        with requests.Session() as session:
            session.trust_env=False
            r=session.request(method,url,headers=headers,params=params,json=body,timeout=(10,60),allow_redirects=False)
            need(r.status_code==200,"request_http_"+str(r.status_code));return r.content if raw else r.json()
    def rows(table,**filters):
        result=req("GET",PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":12,**{k:"eq."+str(v) for k,v in filters.items()}})
        need(isinstance(result,list),"canonical_rows");return result
    def one(table,**filters):
        z=rows(table,**filters);need(len(z)==1,"canonical_identity");return z[0]
    def health():
        h=req("GET",LOCAL+"/health");w=req("GET",LOCAL+"/admin/workload",rh)
        need(h.get("ok") is True and h.get("version")==PIPELINE_RUNNER_CODE_VERSION=="2026-12-17-output-narration-revision-4632" and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("recovery_read_only") is False and h.get("airtable_activity",{}).get("any_activity") is False and w.get("ok") is True and w.get("enabled") is True and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id() and trial_enabled(),"health_or_governor")
    def checkpoint():
        p=one("content_items",id=PARENT);r=one("production_requests",id=REQ);links=rows("production_request_outputs",production_request_id=REQ);outputs=rows("platform_outputs",content_item_id=PARENT)
        siblings=sorted((x for x in outputs if x["id"]!=OID),key=lambda x:x["id"])
        family(p,r,links,siblings);return p,r,sorted(links,key=lambda x:x["id"]),siblings
    def output():return one("platform_outputs",id=OID)
    def claims():return rows("studio_render_claims_4403",output_id=OID)
    def proof(status,**extra):print("LT_RENDER_ONLY="+json.dumps({"output":NUM,"status":status,"paid_calls":0,**extra}),flush=True)
    def delivered(a,cs):
        return a.get("output_status")=="Ready for Review" and a.get("render_status")=="Rendered" and a.get("final_file_url") and a.get("studio_preview_url") and a.get("final_file_storage_status")=="Uploaded" and len(cs)==1 and cs[0].get("state")=="settled" and (cs[0].get("terminal_proof") or {}).get("status")=="completed" and a.get("production_approved_at") is None and a.get("published_at") is None and instant(a["scheduled_post_date"])==instant(RESERVATION)
    health();before=checkpoint();a=output();m=committed_material(a,before[0]);cs=claims()
    if delivered(a,cs):proof("delivered");return
    if cs:need(len(cs)==1 and cs[0].get("state") in ("attached","settled"),"existing_claim_ambiguous")
    else:
        ready_fence(a,before[0],cs)
        # Read only the exact committed source/audio bytes. No provider API,
        # normalizer, file creation, upload or paid code exists here.
        with g.resource_slot("transfer",key="4632-little-tokyo-render-only",limit=1,wait_seconds=10):
            for ev,h in zip(m["sources"],SOURCE_HASHES):need(sha(req("GET",ev["url"],raw=True))==h,"source_hash")
            raw,_=drive.download_file(m["file_id"],timeout=60)
            need(sha(raw)==AUDIO_SHA and abs(probe_audio_duration_bytes(raw)-13.746)<.15,"existing_narration_hash")
        try:
            with g.exact_preparation_slot(wait_seconds=60) as owned:
                owned();health();current=output();cs=claims();need(checkpoint()==before,"family_changed")
                if not cs:
                    ready_fence(current,before[0],cs);need(committed_material(current,before[0])==m,"committed_marker_changed")
                    # Normal queue's Waiting -> Ready transition, exact CAS
                    # under shared preparation ownership; never clear a job,
                    # claim, hold, artifact, approval or publication flag.
                    if current["render_status"]=="Waiting in Render Queue":
                        rows_=req("PATCH",PROJECT+"/rest/v1/platform_outputs",{**sb,"Prefer":"return=representation"},{"id":"eq."+OID,"updated_at":"eq."+current["updated_at"],"output_status":"eq.In Production","render_status":"eq.Waiting in Render Queue","do_not_publish":"eq.false","remotion_job_id":"is.null","final_file_url":"is.null","production_approved_at":"is.null","published_at":"is.null"},{"render_status":"Ready for Render"})
                        need(len(rows_)==1 and rows_[0].get("render_status")=="Ready for Render","ready_cas_no_retry")
                    current=output();ready_fence(current,before[0],claims());need(current["render_status"]=="Ready for Render","ordinary_queue_drift")
                    if current["error_messages"].get("Timing_Status")!="Skipped":
                        dry=t1(output_record_id=RID,dry_run=True)
                        need(dry.get("dry_run") is True and dry.get("skip") in ("beat_sync_disabled","authoritative_timing"),"timing_dry_run")
                        owned();health();need(output()==current and not claims() and checkpoint()==before,"timing_fence")
                        result=t1(output_record_id=RID)
                        need(result.get("processed") is True,"timing_unconfirmed")
                    current=output();cs=claims()
                    if not cs:
                        ready_fence(current,before[0],cs)
                        need(current.get("render_status")=="Ready for Render" and current["error_messages"].get("Timing_Status")=="Skipped" and committed_material(current,before[0])==m and checkpoint()==before,"prepared_readback")
                        route,payload=choose_render_request(client.get_record(PLATFORM_OUTPUTS_TABLE,RID),client.get_record(CONTENT_ITEMS_TABLE,PKEY),default_music=.35,default_voice=1)
                        need(route=="voiceover" and payload.get("voiceoverText")==TEXT and payload.get("voiceoverUrl")==m["voiceover_url"] and payload.get("brandText")==BRAND and payload.get("durationInFrames")==900,"installed_render_contract")
                        proof("prepared",frames=900)
                        owned();health();need(output()==current and not claims() and checkpoint()==before,"r4_fence")
                        result=r4(output_record_id=RID);cs=claims()
                        if not cs:need(result.get("reason") in ("waiting_for_remotion_slot","render_capacity_deferred","workload_admission_deferred"),"r4_unconfirmed_no_replay")
                need(len(cs)<=1,"duplicate_claim")
        except g.AdmissionDeferred:
            cs=claims();need(len(cs)<=1,"duplicate_claim")
    proof("render_owned" if cs else "pending_admission")
    end=time.monotonic()+180
    while time.monotonic()<end:
        a=output();cs=claims();need(len(cs)<=1,"duplicate_claim")
        if delivered(a,cs):
            need(committed_material(a,before[0])==m and checkpoint()[3]==before[3],"delivery_fence")
            proof("delivered");return
        if cs:
            c=cs[0];job=c.get("job_id");url=c.get("status_url")
            if c.get("state")=="attached":
                need(re.fullmatch("job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}",job or "") and url=="http://127.0.0.1:3333/status/"+job and a.get("remotion_job_id")==job and a.get("render_status")=="Rendering" and a.get("output_status")=="In Production" and a.get("production_approved_at") is None and a.get("published_at") is None and committed_material(a,before[0])==m,"exact_claim")
                state=req("GET",url);kind=_classify_status(state);need(_status_payload(state).get("jobId")==job,"provider_exact_job")
                if kind=="complete":
                    health()
                    if (output(),claims())!=(a,cs):time.sleep(2);continue
                    row=client.get_record(PLATFORM_OUTPUTS_TABLE,RID);claim=claim_marker(row)
                    need(claim and claim.get("claim_id")==c.get("claim_id") and claim.get("job_id")==job,"canonical_render_marker")
                    result=process_one_output(client,row);after=output();cc=claims()
                    if len(cc)==1 and cc[0].get("state")=="settled":continue
                    need(result.get("reason")=="r5_harvest_capacity_deferred" and after==a and cc==cs,"harvest_unconfirmed_no_replay")
                elif kind not in ("pending","processing"):break
        time.sleep(10)
    proof("pending_delivery")
if __name__=="__main__":
    if "--self-test" in sys.argv:
        assert len(SOURCE_HASHES)==2 and len(set(SOURCE_HASHES))==2 and all(re.fullmatch("[a-f0-9]{64}",x) for x in (*SOURCE_HASHES,AUDIO_SHA))
        assert "Timing_Status" not in BAG_FENCES and "Timing_Timeline_JSON" not in BAG_FENCES
        try:committed_material({},{});raise AssertionError("missing marker accepted")
        except RuntimeError:pass
        fixture={"output_status":"In Production","render_status":"Waiting in Render Queue","updated_at":"fixture",
            "do_not_publish":False,"review_status":None,"auto_publish_enabled":False,"publish_status":"Not Ready","publish_retry_eligible":False,
            "scheduled_post_date":RESERVATION,"error_messages":{}}
        ready_state(fixture,[])
        ready_state({**fixture,"render_status":"Ready for Render","error_messages":{"Timing_Status":"Skipped"}},[])
        for changed,claims in [
            ({**fixture,"do_not_publish":True},[]),({**fixture,"production_approved_at":"now"},[]),
            ({**fixture,"final_file_url":"existing"},[]),({**fixture,"remotion_job_id":"existing"},[]),
            ({**fixture,"render_status":"Rendering"},[]),({**fixture,"publish_status":"Ready to Publish"},[]),
            ({**fixture,"error_messages":{"Timing_Status":"Failed"}},[]),
            ({**fixture,"error_messages":{"Timing_Timeline_JSON":{"existing":True}}},[]),
            (fixture,[{"state":"attached"}]),
        ]:
            try:ready_state(changed,claims);raise AssertionError("unsafe continuation accepted")
            except RuntimeError:pass
        print("LT_RENDER_ONLY_SELFTEST=PASS")
    else:
        try:main()
        except Exception as exc:
            code=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch("[A-Za-z0-9_]+",str(exc)) else type(exc).__name__
            print("LT_RENDER_ONLY_BLOCKED="+code,flush=True);sys.exit(1)
