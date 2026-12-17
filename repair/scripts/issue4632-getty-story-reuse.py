"""Getty: reuse the exact existing paid parent utterance, no synthesis.
Preserve absence of Story provider attempts; ordinary cache rearm, R4 and R5 own transitions."""
import hashlib,io,json,os,re,sys
from datetime import datetime,timezone
from pathlib import Path
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co";LOCAL="http://127.0.0.1:3350"
VERSION="2026-12-16-fb2-invalid-media-fence-975a"
PARENT="recduHSL1aE9tlFFB";PID="2ad57882-6820-4c98-9880-a72ab0caa434";REQUEST="recvM3jIqO2vDNL1s";REQID="dbb85d81-f788-45d6-a265-39b6b2978702"
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff";VOICE="hv8WzBOrsvuSUeIQGOCM"
TEXT="On this Getty texture hunt in Los Angeles, start by tracing travertine stone lines and shadow patterns."
FILE="1OMEwEDpPXJ3F94SmNqdOEKDyJXfB7ikb";SHA="6bb21322a1b0dba894699bab7b68ff92c2b66b5ee41a7d46bcebd06df590c612"
FINGERPRINT="d063acef2102031eed548c3d3311aecf53bff98ebe67b41db69bdebf8474368c"
KEY="studio/previews/story-voiceover/"+PARENT+"/"+FINGERPRINT+".mp3";CACHE="https://media.chicagoshining.com/"+KEY
TARGETS={13027:("63e453fc-afb5-45c9-8f9e-43a24cdcc36e","recoBARlwOk7loXrb","Instagram"),13028:("edcbd4e1-d233-4806-ab5a-18788002e25a","recFVEW7YM95KxZNo","Facebook")}
PRESERVE=("do_not_publish","auto_publish_enabled","publish_status","review_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_asset_url","publish_retry_eligible","platform_publish_response","platform_publish_response_text","publish_hold_reason","publish_hold_source","selected_assets","render_clip_list")
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def sha(b):return hashlib.sha256(b).hexdigest()
def emit(status,**kw):print("GETTY_STORY_4632="+json.dumps({"status":status,**kw}),flush=True)
def fn(text,voice,seconds):
    return sha(json.dumps([PARENT,voice,text,seconds],separators=(",",":")).encode())
def exact_parent_proof(receipt,text,voice,profile,raw_sha,seconds):
    return (text==TEXT and voice==VOICE and profile==PROFILE and fn(text,voice,10.0)==FINGERPRINT
        and receipt.get("content_id")==PARENT and receipt.get("profile_id")==profile and receipt.get("voice_id")==voice
        and receipt.get("file_id")==FILE and receipt.get("script_sha256")==sha(text.encode())
        and receipt.get("provider")=="elevenlabs" and receipt.get("audio_sha256")==raw_sha==SHA
        and len(receipt.get("provider_receipts") or [])==1
        and receipt["provider_receipts"][0].get("history_item_id")=="m8mxV2sml8IZKlDFT9vi"
        and receipt["provider_receipts"][0].get("request_id")=="t3yQKDwTZgSMZHSueLYc"
        and 5.8<=seconds<=6.3)
def preserve(o):return {k:o.get(k) for k in PRESERVE}
def selftest():
    r={"content_id":PARENT,"profile_id":PROFILE,"voice_id":VOICE,"file_id":FILE,"script_sha256":sha(TEXT.encode()),"provider":"elevenlabs","audio_sha256":SHA,
       "provider_receipts":[{"history_item_id":"m8mxV2sml8IZKlDFT9vi","request_id":"t3yQKDwTZgSMZHSueLYc"}]}
    assert exact_parent_proof(r,TEXT,VOICE,PROFILE,SHA,6.037)
    for args in ((r,TEXT+" changed",VOICE,PROFILE,SHA,6.037),(r,TEXT,"wrong",PROFILE,SHA,6.037),(r,TEXT,VOICE,PROFILE,"wrong",6.037),(r,TEXT,VOICE,PROFILE,SHA,10.0),(dict(r,provider_receipts=[]),TEXT,VOICE,PROFILE,SHA,6.037)):
        assert not exact_parent_proof(*args)
    assert fn(TEXT,VOICE,10.0)==FINGERPRINT
    print("GETTY_STORY_FIXTURE_PASS")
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
    from r5.processor import process_one_output, _classify_status, _status_payload
    from render.concurrent_claim import claim_marker
    import time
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
        need(not rows("studio_4632_getty_story_reuse_audit",parent_id=PID),"prior_attempt_do_not_replay")
        p=one("content_items",id=PID);r=one("production_requests",id=REQID);i=one("idea_candidates",id=r["idea_candidate_id"])
        c=rows("studio_story_narration_claims",content_record_id=PARENT)
        need(c==[],"unexpected_story_claim")
        os_={}
        for n,(oid,rid,platform) in TARGETS.items():
            o=one("platform_outputs",id=oid);b=o["error_messages"]
            need(o["airtable_record_id"]==rid and o["platform"]==platform and o["studio_output_type"]=="Story"
                 and o["output_number"]==n and o["content_item_id"]==PID and o["content_profile_id"]==PROFILE
                 and o["output_status"]=="In Production" and o["render_status"]=="Blocked" and o["render_total_frames"]==300
                 and o["do_not_publish"] is False and o["auto_publish_enabled"] is not True and o["publish_status"]=="Ready to Publish"
                 and o["review_status"] in (None,"","Pending Review","Review Sent")
                 and not any(o.get(k) for k in ("scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","production_approved_at","published_at","platform_post_url","publish_hold_reason","publish_hold_source","test_run_id","final_file_url","studio_preview_url","remotion_job_id","remotion_props"))
                 and not o["thumbnail_url"] and not o["output_caption"]
                 and b.get("Remotion_Error_Message")=="Studio Story narration integrity guard: Story needs a complete concise narration sentence"
                 and not b.get("Studio_Story_Voiceover_Receipt_JSON") and not b.get("Voiceover_URL") and not rows("studio_render_claims_4403",output_id=oid),"output_fence")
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
    a=one("media_assets",airtable_record_id="recD9JwoQUmrjD5ew")
    need(a["active"] is True and a["do_not_use"] is False and a["asset_status"]=="Available" and a["metadata"]["rights_status"]=="Owned","source_rights")
    clip=os_["13027"]["render_clip_list"][0];url=clip["src"];clip_id=clip["googleDriveFileId"]
    need(clip==os_["13028"]["render_clip_list"][0] and clip["mediaAssetRecordId"]=="recD9JwoQUmrjD5ew"
         and url.startswith("https://media.chicagoshining.com/studio/previews/item4/"+REQUEST+"/") and clip_id=="1_q09ii2SSga1EqK4oyF0GRWuhsveqJEV","source_manifest")
    raw=get(url,raw=True);need(raw==get(LOCAL+"/internal/drive-media/"+clip_id,rh,raw=True),"source_bytes")
    with Image.open(io.BytesIO(raw)) as im:
        need(im.width*16==im.height*9,"source_aspect");im.verify()
    editorial=one("studio_4632_getty_editorial_audit",parent_id=PID)
    proof0=editorial["evidence"]
    cover=proof0["cover_url"];cover_bytes=get(cover,raw=True)
    need(editorial["parent_receipt"]==receipt and proof0["audio_sha256"]==SHA
         and proof0["cover_sha256"]==sha(cover_bytes)=="d4f6adaed697acb70346aa20f0d8ecfc7b126187a886ad7731a9da3910d3fc7d"
         and proof0["source_hashes"][0]["file"]==clip_id and proof0["source_hashes"][0]["sha256"]==sha(raw)=="54abcb11f7f01bcab35c9232eb4cf5b2299c8fcef21fb303518237052fa72642"
         and proof0["paid_synthesis"] is False and proof0["paid_image_generation"] is False,"editorial_source_proof")
    with Image.open(io.BytesIO(cover_bytes)) as im:
        need(im.width*16==im.height*9,"cover_aspect");im.verify()
    music=one("media_assets",airtable_record_id="recGi7dAEYQpjJE1Y")
    need(music["active"] is True and music["do_not_use"] is False and music["asset_status"]=="Available" and music["metadata"]["rights_status"]=="Owned","music_rights")
    for n,(_,rid,_) in TARGETS.items():
        o=client.get_record(PLATFORM_OUTPUTS_TABLE,rid)
        need(story_sentence_recovery_candidate(o,parent,cached_only=False) and story_text_for_output(o,parent)==TEXT and story_seconds(o)==10.0,"story_source_identity")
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
                   "parent_receipt":receipt,"source_sha256":sha(raw),"cover_sha256":sha(cover_bytes),"cover_url":cover,"cover_readback_verified":True,"checked_at":datetime.now(timezone.utc).isoformat()}
            res=_rest(cfg,"rpc/studio_4632_getty_story_reuse","POST",{"p_outputs":os_,"p_parent":p,"p_request":r,"p_idea":i["payload"],"p_claim":c,"p_proof":proof},prefer="return=representation")
            need(isinstance(res,dict) and res.get("accepted") is True and res.get("outputs")==[13027,13028],"atomic_cache_receipt_unconfirmed_"+str(res.get("reason","unknown") if isinstance(res,dict) else "unknown"))
            audit=one("studio_4632_getty_story_reuse_audit",parent_id=PID)
            need(audit["previous_story_claims"]==c and audit["previous_outputs"]==os_ and audit["parent_receipt"]==receipt and audit["evidence"]["sha256"]==SHA,"audit_readback")
            emit("parent_cache_bound",outputs=[13027,13028],paid_synthesis=False)
        # Existing ordinary cache-only rearm verifies the same bytes and text.
        for n,(oid,rid,platform) in TARGETS.items():
            owned();health()
            current=client.get_record(PLATFORM_OUTPUTS_TABLE,rid);parent=client.get_record(CONTENT_ITEMS_TABLE,PARENT)
            recovered=rearm_story_sentence_guard(client,current,parent)
            after=one("platform_outputs",id=oid);bag=after["error_messages"]
            rr=json.loads(bag["Studio_Story_Voiceover_Receipt_JSON"])
            need(after["render_status"]=="Ready for Render" and preserve(after)==preserve(os_[str(n)])
                 and after["thumbnail_url"]==cover and after["output_caption"]=="Look closer at the Getty Center in Los Angeles: follow the travertine stone lines and shadow patterns."
                 and rr["state"]=="verified" and rr["sha256"]==SHA and rr["fingerprint"]==FINGERPRINT and bag["Voiceover_URL"]==CACHE,"cache_rearm_unconfirmed")
            emit("rearmed",output=n)
    # Normal independent Story claims. Never hold the preparation slot while
    # the renderer is running. Harvest only a confirmed terminal exact job.
    def observed(n):
        oid,rid,platform=TARGETS[n];o=one("platform_outputs",id=oid)
        claims=rows("studio_render_claims_4403",output_id=oid)
        need(len(claims)<=1 and o["airtable_record_id"]==rid and o["platform"]==platform
             and o["content_item_id"]==PID and o["content_profile_id"]==PROFILE and o["studio_output_type"]=="Story"
             and o["render_total_frames"]==300 and o["thumbnail_url"]==cover
             and o["output_caption"]=="Look closer at the Getty Center in Los Angeles: follow the travertine stone lines and shadow patterns.","story_output_identity")
        rr=json.loads(o["error_messages"]["Studio_Story_Voiceover_Receipt_JSON"])
        need(rr.get("sha256")==SHA and rr.get("fingerprint")==FINGERPRINT and rr.get("state")=="verified"
             and rr.get("url")==CACHE and o["error_messages"].get("Voiceover_URL")==CACHE,"story_audio_identity")
        c=claims[0] if claims else None
        if c:
            j=c.get("job_id")
            need(re.fullmatch(r"job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}",j or "") and c["output_id"]==oid
                 and c["group_key"] is None and c["status_url"]=="http://127.0.0.1:3333/status/"+j
                 and j==o["remotion_job_id"],"story_job_identity")
        else:need(not o["remotion_job_id"],"unclaimed_job")
        return o,c
    def mutable(o):
        return o["output_status"]=="In Production" and o["do_not_publish"] is False and o["auto_publish_enabled"] is not True and o["review_status"] in (None,"","Pending Review","Review Sent") and o["publish_status"] in ("Ready to Publish","Not Ready") and not any(o.get(k) for k in ("production_approved_at","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","publish_hold_reason","publish_hold_source","test_run_id","final_file_url"))
    for n in TARGETS:
        for attempt in range(3):
            o,c=observed(n)
            if c:break
            need(mutable(o) and o["render_status"]=="Ready for Render","story_admission_fence")
            try:
                with g.exact_preparation_slot(wait_seconds=45) as owned:
                    owned();health();fresh,cl=observed(n)
                    if cl:break
                    need(fresh==o,"story_admission_drift")
                    result=process_one(output_record_id=o["airtable_record_id"])
                    after,cl=observed(n)
                    if cl:break
                    need(after==o,"story_admission_unconfirmed")
                    if result.get("reason") not in ("waiting_for_remotion_slot","render_capacity_deferred","workload_admission_deferred"):
                        emit("ordinary_deferred",output=n);break
            except g.AdmissionDeferred:
                after,cl=observed(n)
                if cl:break
                need(after==o,"story_admission_drift")
            time.sleep(10)
        o,c=observed(n)
        if not c:emit("pending_admission",output=n);continue
        emit("render_owned",output=n,job_id=c["job_id"])
        deadline=time.monotonic()+180
        while True:
            o,c=observed(n)
            if c["state"]=="settled":
                need(c["terminal_proof"]["status"]=="completed" and o["render_status"]=="Rendered"
                     and o["output_status"]=="Ready for Review" and o["final_file_storage_status"]=="Uploaded"
                     and o["final_file_url"] and o["studio_preview_url"],"story_settlement")
                emit("delivered",output=n);break
            need(c["state"]=="attached" and o["render_status"]=="Rendering" and mutable(o),"story_harvest_fence")
            status=get(c["status_url"]);route=_classify_status(status)
            need(_status_payload(status).get("jobId")==c["job_id"],"story_provider_identity")
            if route=="complete":
                health();fresh,cl=observed(n)
                if fresh!=o or cl!=c:
                    need(cl["state"]=="settled","story_claim_drift");continue
                row=client.get_record(PLATFORM_OUTPUTS_TABLE,o["airtable_record_id"]);marker=claim_marker(row)
                need(marker and marker.get("claim_id")==c["claim_id"] and marker.get("job_id")==c["job_id"],"story_marker")
                result=process_one_output(client,row)
                after,cl=observed(n)
                if cl["state"]=="settled":continue
                need(result.get("reason")=="r5_harvest_capacity_deferred" and after==o and cl==c,"story_harvest_unconfirmed")
            elif route not in ("pending","processing"):
                emit("terminal_or_unknown",output=n,route=route);break
            if time.monotonic()>deadline:emit("pending",output=n);break
            time.sleep(8)
    need(rows("studio_story_narration_claims",content_record_id=PARENT)==[],"unexpected_paid_Story_claim")
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-zA-Z0-9_]+",str(exc)) else type(exc).__name__
            print("GETTY_STORY_BLOCKED="+reason,flush=True);sys.exit(1)
