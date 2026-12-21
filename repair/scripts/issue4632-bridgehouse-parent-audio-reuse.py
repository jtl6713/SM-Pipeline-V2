"""Bridgehouse: reuse the exact existing paid parent utterance, no synthesis.
Keep the original failed Story attempt immutable. Ordinary cache rearm/R4 own transitions."""
import hashlib,io,json,os,re,sys
from datetime import datetime,timezone
from pathlib import Path
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co";LOCAL="http://127.0.0.1:3350"
VERSION="2026-12-16-fb2-invalid-media-fence-975a"
PARENT="recgCkMZ695w57bXE";PID="5415230e-4937-46ec-8bdc-1b62ee30053e";REQUEST="rectAPP6Spws7tSHC";REQID="12ed5cb0-3163-4793-847c-bf3cd5c1d32b"
PROFILE="3d0d5221-9e53-4513-972c-67b70963a97d";VOICE="xVQH621DS3eyBYrseRt5"
TEXT="In Chicago, catch golden-hour views at the Wrigley Building clock tower by the river."
FILE="1w9vJ90TfXx4MxDnsCGvhBzCTdiHVS7lT";SHA="eab0dbceb82236a05f3a58a1be6970e166107560dd7bfbc489e55fed65b5f7aa"
FINGERPRINT="27f9fac12c22bdddd769f234d45c52e956009831fc8ca36645361e868c64c683";TOKEN="5203420c-0b58-49bc-a4e3-902524c096f0"
KEY="studio/previews/story-voiceover/"+PARENT+"/"+FINGERPRINT+".mp3";CACHE="https://media.chicagoshining.com/"+KEY
TARGETS={13071:("5c8abf1f-9b0a-496b-b687-c64c8604984e","recvTHBLvHCCZvJ7X","Instagram"),13072:("d193c0cc-3b99-49ea-9dfe-be9ea5ce428b","recq7zjvVuM2DUDR5","Facebook")}
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status","review_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_asset_url","publish_retry_eligible","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source","selected_assets","render_clip_list","output_caption")
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def sha(b):return hashlib.sha256(b).hexdigest()
def emit(status,**kw):print("BRIDGEHOUSE_4632="+json.dumps({"status":status,**kw}),flush=True)
def fn(text,voice,seconds):
    return sha(json.dumps([PARENT,voice,text,seconds],separators=(",",":")).encode())
def exact_parent_proof(receipt,text,voice,profile,raw_sha,seconds):
    return (text==TEXT and voice==VOICE and profile==PROFILE and fn(text,voice,10.0)==FINGERPRINT
        and receipt.get("content_id")==PARENT and receipt.get("profile_id")==profile and receipt.get("voice_id")==voice
        and receipt.get("file_id")==FILE and receipt.get("script_sha256")==sha(text.encode())
        and receipt.get("provider")=="elevenlabs" and receipt.get("audio_sha256")==raw_sha==SHA
        and len(receipt.get("provider_receipts") or [])==1
        and receipt["provider_receipts"][0].get("history_item_id")=="oSlrYxN4wYRfAwn0ds5Q"
        and receipt["provider_receipts"][0].get("request_id")=="wPu2bxGZGfq1ycg7kspT"
        and 5.25<=seconds<=5.80)
def preserve(o):return {k:o.get(k) for k in PRESERVE}
def selftest():
    r={"content_id":PARENT,"profile_id":PROFILE,"voice_id":VOICE,"file_id":FILE,"script_sha256":sha(TEXT.encode()),"provider":"elevenlabs","audio_sha256":SHA,
       "provider_receipts":[{"history_item_id":"oSlrYxN4wYRfAwn0ds5Q","request_id":"wPu2bxGZGfq1ycg7kspT"}]}
    assert exact_parent_proof(r,TEXT,VOICE,PROFILE,SHA,5.526)
    for args in ((r,TEXT+" changed",VOICE,PROFILE,SHA,5.526),(r,TEXT,"wrong",PROFILE,SHA,5.526),(r,TEXT,VOICE,PROFILE,"wrong",5.526),(r,TEXT,VOICE,PROFILE,SHA,10.0),(dict(r,provider_receipts=[]),TEXT,VOICE,PROFILE,SHA,5.526)):
        assert not exact_parent_proof(*args)
    assert fn(TEXT,VOICE,10.0)==FINGERPRINT
    print("BRIDGEHOUSE_AUDIO_FIXTURE_PASS")
def main():
    import requests
    from PIL import Image
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_ITEMS_TABLE,PLATFORM_OUTPUTS_TABLE
    from config import PIPELINE_RUNNER_CODE_VERSION
    from studio_produce import workload_governor as g
    from studio_produce.context import load_request,load_parent,load_outputs,read_committed_fanout
    from studio_produce.timed_script import timed_script_from_request
    from studio_produce.story_voiceover import story_text_for_output,story_seconds,story_sentence_recovery_candidate,checked_voice,rearm_story_sentence_guard
    from p2.narration_provenance import read_receipt,narration_identity,receipt_matches
    from p2.elevenlabs_client import resolve_content_voice_identity
    from p2.voiceover_claim import drive_voiceover_url
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    from supabase_pipeline import _rest,studio_write_source
    from render.fields import field_str,field,parse_json_field
    from r4.processor import process_one
    client=AirtableClient();cfg=client._settings
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and studio_write_source(cfg)=="supabase" and g.enabled() and not g.recovery_read_only_active(),"runner_version_or_authority")
    sb={"apikey":os.environ["SUPABASE_SERVICE_ROLE_KEY"],"Authorization":"Bearer "+os.environ["SUPABASE_SERVICE_ROLE_KEY"]}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,headers=None,params=None,raw=False):
        with requests.Session() as session:
            session.trust_env=False
            res=session.get(url,headers=headers,params=params,timeout=(10,60),allow_redirects=False)
            need(res.status_code==200,"readback_http_"+str(res.status_code));return res.content if raw else res.json()
    def rows(table,**filters):
        v=get(PROJECT+"/rest/v1/"+table,sb,{"select":"*","limit":10,**{k:"eq."+val for k,val in filters.items()}})
        need(isinstance(v,list),"canonical_readback");return v
    def one(table,**filters):
        v=rows(table,**filters);need(len(v)==1,"canonical_identity");return v[0]
    def health():
        h=get(LOCAL+"/health");w=get(LOCAL+"/admin/workload",rh)
        need(h.get("ok") is True and h.get("version")==VERSION and h.get("studio_write_source")=="supabase"
             and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True
             and h.get("workload_governor_enabled") is True and h.get("recovery_read_only") is False
             and h.get("airtable_activity",{}).get("any_activity") is False and w.get("ok") is True and w.get("enabled") is True
             and w.get("database_circuit_phase")=="closed" and w.get("admission_paused") is False
             and w.get("smv1_maintenance_active") is False and w.get("coordination_store_id")==g.coordination_store_id(),"health_or_governor")
    def state():
        need(not rows("studio_4632_bridgehouse_audio_reuse_audit",parent_id=PID),"prior_attempt_do_not_replay")
        p=one("content_items",id=PID);r=one("production_requests",id=REQID);i=one("idea_candidates",id=r["idea_candidate_id"])
        c=one("studio_story_narration_claims",content_record_id=PARENT,fingerprint=FINGERPRINT)
        need(c["state"]=="failed" and c["claim_token"]==TOKEN and c["provider_receipt"] is None and c["normalized_sha256"] is None,"original_story_claim_changed")
        os_={}
        for n,(oid,rid,platform) in TARGETS.items():
            o=one("platform_outputs",id=oid);b=o["error_messages"]
            need(o["airtable_record_id"]==rid and o["platform"]==platform and o["studio_output_type"]=="Story"
                 and o["output_number"]==n and o["content_item_id"]==PID and o["content_profile_id"]==PROFILE
                 and o["output_status"]=="In Production" and o["render_status"]=="Blocked" and o["render_total_frames"]==300
                 and o["do_not_publish"] is False and o["auto_publish_enabled"] is not True and o["publish_status"]=="Ready to Publish"
                 and not any(o.get(k) for k in ("review_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_hold_reason","publish_hold_source","test_run_id","final_file_url","studio_preview_url","remotion_job_id","remotion_props"))
                 and not b.get("Voiceover_URL") and not rows("studio_render_claims_4403",output_id=oid),"output_fence")
            os_[str(n)]=o
        return p,r,i,c,os_
    health();before=state()
    p,r,i,c,os_=before
    req=load_request(client,REQUEST);parent=load_parent(client,req);family=load_outputs(client,req["id"],parent)
    need(parent and parent["id"]==PARENT and read_committed_fanout(client,req,parent,family),"committed_fanout_unverified")
    profile,voice=resolve_content_voice_identity(parent,client=client)
    text=field_str(parent,"Voiceover_Script");receipt=read_receipt(field_str(parent,"Voiceover_Normalization_Details"))
    fid=field_str(parent,"Voiceover_Google_Drive_File_ID");drive=GoogleDriveClient()
    need(fid==FILE,"parent_file_changed");meta=drive.get_file(fid);need(not meta.get("trashed"),"parent_file_trashed")
    link=drive_voiceover_url(meta,fid);audio,_=drive.download_file(fid)
    identity=narration_identity(PARENT,profile,voice,text,timed_script_from_request(req))
    measured=checked_voice(audio,10.0)
    need(receipt_matches(receipt,identity,file_id=fid,url=link,audio=audio)
         and link==field_str(parent,"Voiceover_URL") and exact_parent_proof(receipt,text,voice,profile,sha(audio),measured),"parent_utterance_unverified")
    # Read-only original clip, cover and rights proof; no creative replacements.
    a=one("media_assets",airtable_record_id="recFbhx46PCmUacj7")
    need(a["active"] is True and a["do_not_use"] is False and a["asset_status"]=="Available" and a["metadata"]["rights_status"]=="Owned","source_rights")
    clip=os_["13071"]["render_clip_list"][0];url=clip["src"];clip_id=clip["googleDriveFileId"]
    need(clip==os_["13072"]["render_clip_list"][0] and clip["mediaAssetRecordId"]=="recFbhx46PCmUacj7"
         and url.startswith("https://media.chicagoshining.com/studio/previews/item4/"+REQUEST+"/") and clip_id=="19F3B0xQ5eeRwB38yV9RainyXV4zwFfA5","source_manifest")
    raw=get(url,raw=True);need(raw==get(LOCAL+"/internal/drive-media/"+clip_id,rh,raw=True),"source_bytes")
    with Image.open(io.BytesIO(raw)) as im:
        need(im.width*16==im.height*9,"source_aspect");im.verify()
    cover=os_["13071"]["thumbnail_url"];need(cover==os_["13072"]["thumbnail_url"] and cover.startswith("https://media.chicagoshining.com/studio/previews/thumbnails/"+PARENT+"/"),"cover_identity")
    cover_bytes=get(cover,raw=True)
    with Image.open(io.BytesIO(cover_bytes)) as im:im.verify()
    music=one("media_assets",airtable_record_id="rectJvatjcniq3ufW")
    need(music["active"] is True and music["do_not_use"] is False and music["asset_status"]=="Available" and music["metadata"]["rights_status"]=="Owned","music_rights")
    for n,(_,rid,_) in TARGETS.items():
        o=client.get_record(PLATFORM_OUTPUTS_TABLE,rid)
        need(story_sentence_recovery_candidate(o,parent,cached_only=True) and story_text_for_output(o,parent)==TEXT and story_seconds(o)==10.0,"story_source_identity")
    storage=R2UploadClient(pipeline_settings(client))
    # Shared governor prevents racing the ordinary producer or any Story cache writer.
    with g.exact_preparation_slot(wait_seconds=90) as owned:
        owned();health();need(state()==before,"canonical_drift")
        with g.resource_slot("story_voiceover",key=PARENT,limit=1,wait_seconds=0):
            owned();need(state()==before,"canonical_drift_under_story_slot")
            if not storage.story_audio_exists(KEY):
                storage.put_object(KEY,audio,"audio/mpeg")
            need(storage.read_story_audio(KEY,SHA)==audio,"cache_readback_unverified")
            owned();health();need(state()==before,"canonical_drift_after_cache")
            proof={"origin":"verified_parent_narration_reuse","sha256":SHA,"cache_url":CACHE,"fingerprint":FINGERPRINT,
                   "script_sha256":sha(text.encode()),"seconds":measured,"cache_readback_verified":True,"paid_synthesis":False,
                   "parent_receipt":receipt,"source_sha256":sha(raw),"cover_sha256":sha(cover_bytes),"checked_at":datetime.now(timezone.utc).isoformat()}
            res=_rest(cfg,"rpc/studio_4632_bridgehouse_audio_reuse","POST",{"p_outputs":os_,"p_parent":p,"p_request":r,"p_idea":i["payload"],"p_claim":c,"p_proof":proof},prefer="return=representation")
            need(isinstance(res,dict) and res.get("accepted") is True and res.get("outputs")==[13071,13072],"atomic_cache_receipt_unconfirmed_"+str(res.get("reason","unknown") if isinstance(res,dict) else "unknown"))
            audit=one("studio_4632_bridgehouse_audio_reuse_audit",parent_id=PID)
            need(audit["previous_claim"]==c and audit["previous_outputs"]==os_ and audit["parent_receipt"]==receipt and audit["evidence"]["sha256"]==SHA,"audit_readback")
            emit("parent_cache_bound",outputs=[13071,13072],paid_synthesis=False)
        # Existing ordinary cache-only rearm verifies the same bytes and text.
        for n,(oid,rid,platform) in TARGETS.items():
            owned();health()
            current=client.get_record(PLATFORM_OUTPUTS_TABLE,rid);parent=client.get_record(CONTENT_ITEMS_TABLE,PARENT)
            recovered=rearm_story_sentence_guard(client,current,parent)
            after=one("platform_outputs",id=oid);bag=after["error_messages"]
            rr=json.loads(bag["Studio_Story_Voiceover_Receipt_JSON"])
            need(after["render_status"]=="Ready for Render" and preserve(after)==preserve(os_[str(n)])
                 and rr["state"]=="verified" and rr["sha256"]==SHA and rr["fingerprint"]==FINGERPRINT and bag["Voiceover_URL"]==CACHE,"cache_rearm_unconfirmed")
            emit("rearmed",output=n)
        # Only normal exact R4, no custom render claim or retry. Existing governor/
        # capacity check may defer the second destination to its ordinary producer.
        for n,(oid,rid,platform) in TARGETS.items():
            owned();health();current=one("platform_outputs",id=oid)
            if current["remotion_job_id"]:
                emit("already_owned",output=n);continue
            result=process_one(output_record_id=rid)
            after=one("platform_outputs",id=oid)
            if result.get("processed") is True and after["render_status"]=="Rendering" and after["remotion_job_id"]:
                emit("render_attached",output=n,job_id=after["remotion_job_id"])
            else:
                emit("ordinary_deferred",output=n,reason=str(result.get("reason","unknown"))[:80])
    need(one("studio_story_narration_claims",content_record_id=PARENT,fingerprint=FINGERPRINT)==c,"original_claim_changed")
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-zA-Z0-9_]+",str(exc)) else type(exc).__name__
            print("BRIDGEHOUSE_BLOCKED="+reason,flush=True);sys.exit(1)
