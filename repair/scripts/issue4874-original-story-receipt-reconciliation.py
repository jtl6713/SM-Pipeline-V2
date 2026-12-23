"""One-shot exact Story recovery: existing durable audio only, no synthesis."""
import hashlib,json,os,re,sys,time
from urllib.parse import quote
from datetime import datetime,timezone
PINS=json.loads(r'''{"13553":{"number":13553,"output":"62326ace-515b-43fc-973e-5b5baf51a24e","output_rec":"rec2CZTpNWYFqkkmJ","parent":"1f95bf59-16d6-4b9c-8dc5-e60b4a26fab3","parent_rec":"recPs3Wh93PaVwNEe","request":"c57cc783-eded-4342-b947-3d2df9f7bf44","request_rec":"recK5cARVgMpH4YlK","idea":"621a93b1-051f-443c-9965-e9e0ba78cc60","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","job":"spj-263a40bfd841","script_sha":"6bdde1ff28ddf7c6acaad10d3e174eafbc3a15cab52fb84e44efdb4555ae1bef","voice":"hv8WzBOrsvuSUeIQGOCM","fp":"5ef16b396b271e1a4576392c5829c58c2473cfc4d1e42115b54157d39292c9bb","dest":"92573ecb-c3fc-404b-9821-442dc394c0ee","slot":"2027-01-17T18:10:00+00:00","platform":"Instagram","has_provider":true}}''')
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
def same_reserved_date(o,p):
    value=o.get("scheduled_post_date")
    if p["number"]==13553:
        return bool(value) and datetime.fromisoformat(value.replace("Z","+00:00"))==datetime.fromisoformat(p["slot"])
    return not value
def need(ok,why):
    if not ok:raise RuntimeError(why)
def sha(x):return hashlib.sha256(x.encode() if isinstance(x,str) else x).hexdigest()
def mark(k,v="PASS"):print("STORIES4874_"+k+"="+str(v),flush=True)
def canonical_gate(o,p):
    need(o["id"]==p["output"] and o["airtable_record_id"]==p["output_rec"] and o["output_number"]==p["number"]
         and o["content_item_id"]==p["parent"] and o["content_profile_id"]==p["profile"] and o["platform"]==p["platform"]
         and o["studio_output_type"]=="Story" and o["render_total_frames"]==300
         and o["output_status"]=="In Production" and o["render_status"]=="Blocked" and o["review_status"] in (None,"","Pending Review")
         and o["do_not_publish"] is False and o["auto_publish_enabled"] in (False,None) and same_reserved_date(o,p)
         and not any(o.get(k) for k in ("test_run_id","remotion_job_id","final_file_url","studio_preview_url","publish_hold_reason","publish_hold_source",
           "production_approved_at","published_at","platform_post_url","studio_scheduled_at","youtube_scheduled_publish_at","platform_publish_response","publish_asset_url"))
         and (not o.get("publish_hold_set_at") or (o.get("publish_hold_released_at") and o["publish_hold_released_at"]>=o["publish_hold_set_at"])),
         "canonical_story_scope_changed")
def main():
    import requests
    from config import load_settings
    from airtable.client import AirtableClient
    from airtable.constants import CONTENT_ITEMS_TABLE,PLATFORM_OUTPUTS_TABLE
    from supabase_pipeline import _rest,studio_write_source,supabase_configured
    from studio_produce import workload_governor as g
    from studio_produce.context import load_request,load_parent,load_outputs,read_committed_fanout
    from studio_produce.timed_script import timed_script_from_request
    from studio_produce.story_voiceover import (story_text_for_output,story_seconds,story_sentence_recovery_candidate,
       checked_voice,rearm_story_sentence_guard,fingerprint,exact_story_snapshot,ensure_story_voiceover,RECEIPT,STORY_CACHE_ERRORS)
    from p2.narration_provenance import read_receipt,narration_identity,receipt_matches
    from p2.elevenlabs_client import resolve_content_voice_identity
    from p2.voiceover_claim import drive_voiceover_url
    from integrations.google_drive import GoogleDriveClient
    from integrations.r2_upload import R2UploadClient
    from item4.settings import pipeline_settings
    from render.fields import field_str,parse_json_field,field
    try:cfg=load_settings()
    except ValueError:
        need(not re.fullmatch(r"[0-9]+",os.environ.get("PORT","3350").strip()),"unexpected_settings_value_error")
        os.environ["PORT"]="3350";cfg=load_settings()
    need(supabase_configured(cfg) and cfg["supabase_url"]==PROJECT and studio_write_source(cfg)=="supabase","authority_gate")
    client=AirtableClient(cfg)
    def health():
        h=requests.get("http://127.0.0.1:3350/health",timeout=(5,10),allow_redirects=False)
        need(h.status_code==200 and h.json().get("ok") and h.json().get("studio_write_source")=="supabase"
             and h.json().get("supabase_pipeline_writes") and h.json().get("workload_governor_enabled")
             and not h.json().get("recovery_read_only") and g.enabled() and not g.admission_paused() and not g.circuit_open(),"health_governor")
    health()
    failures=[]
    for n in ("13553",):
        p=PINS[n];calls=decoded=0
        def db(path,method="GET",body=None):
            nonlocal calls,decoded
            need(calls<32 and decoded<256*1024,"read_budget")
            value=_rest(cfg,path,method,body,prefer="return=representation")
            calls+=1;decoded+=len(json.dumps(value,separators=(",",":"),ensure_ascii=False).encode())
            need(isinstance(value,list) and decoded<=256*1024,"result_budget")
            return value
        def one(path):
            a=db(path);need(len(a)==1,"exact_identity");return a[0]
        outpath="platform_outputs?id=eq."+p["output"]+"&select=id,airtable_record_id,output_number,content_item_id,content_profile_id,platform,studio_output_type,render_total_frames,output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,test_run_id,remotion_job_id,final_file_url,studio_preview_url,publish_hold_reason,publish_hold_source,publish_hold_set_at,publish_hold_released_at,production_approved_at,published_at,platform_post_url,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,platform_publish_response,publish_asset_url,updated_at,error_messages&limit=2"
        requestpath="production_requests?id=eq."+p["request"]+"&select=id,airtable_record_id,promoted_content_item_id,idea_candidate_id,request_status,production_job,production_notes,updated_at&limit=2"
        parentpath="content_items?id=eq."+p["parent"]+"&select=id,airtable_record_id,content_profile_id,production_request_id,voiceover_status,updated_at,script:extras->>Voiceover_Script,details:extras->>Voiceover_Normalization_Details,hold:extras->>Studio_Hold_At,voice_url:extras->>Voiceover_URL,drive:extras->>Voiceover_Google_Drive_File_ID&limit=2"
        ideapath="idea_candidates?id=eq."+p["idea"]+"&select=id,content_profile_id,status,hold:payload->>Studio_Hold_At&limit=2"
        destpath="production_request_outputs?id=eq."+p["dest"]+"&select=id,production_request_id,content_item_id,platform_output_id,scheduled_at,enabled,updated_at&limit=2"
        claimpath="studio_story_narration_claims?content_record_id=eq."+p["parent_rec"]+"&fingerprint=eq."+p["fp"]+"&select=content_record_id,output_record_id,fingerprint,claim_token,state,profile_id,voice_id,script_sha256,timeline_frames,provider_receipt,normalized_sha256&limit=2"
        renderpath="studio_render_claims_4403?output_id=eq."+p["output"]+"&state=in.(claimed,attached)&select=output_id&limit=1"
        def state():
            o=one(outpath);r=one(requestpath);c=one(parentpath);i=one(ideapath);d=one(destpath);cl=one(claimpath)
            canonical_gate(o,p);need(not db(renderpath),"active_render_claim")
            job=r["production_job"] or {}
            need(r["id"]==p["request"] and r["airtable_record_id"]==p["request_rec"] and r["request_status"]=="Promoted"
                 and r["promoted_content_item_id"]==p["parent"] and r["idea_candidate_id"]==p["idea"] and job.get("job_id")==p["job"]
                 and job.get("step")=="render" and not job.get("lease_token") and not job.get("paused"),"request_changed")
            need(c["id"]==p["parent"] and c["airtable_record_id"]==p["parent_rec"] and c["production_request_id"]==p["request"]
                 and c["content_profile_id"]==p["profile"] and c["voiceover_status"]=="Generated" and c["voice_url"] and c["drive"]
                 and sha(c["script"] or "")==p["script_sha"] and not c["hold"],"parent_changed")
            need(i["id"]==p["idea"] and i["content_profile_id"]==p["profile"] and i["status"]=="Promoted" and not i["hold"],"idea_changed")
            need(d["production_request_id"]==p["request"] and d["content_item_id"]==p["parent"] and d["platform_output_id"]==p["output"]
                 and d["enabled"] is True and datetime.fromisoformat(d["scheduled_at"].replace("Z","+00:00"))==datetime.fromisoformat(p["slot"]),"destination_changed")
            need(cl["content_record_id"]==p["parent_rec"] and cl["output_record_id"]==p["output_rec"] and cl["fingerprint"]==p["fp"]
                 and cl["state"]=="failed" and cl["profile_id"]==p["profile"] and cl["voice_id"]==p["voice"]
                 and cl["timeline_frames"]==300 and bool(cl["provider_receipt"])==p["has_provider"] and not cl["normalized_sha256"],"claim_changed")
            return o,r,c,i,d,cl
        try:
            health()
            with g.exact_preparation_slot(wait_seconds=90) as owned:
                owned();before=state();o,r,c,i,d,cl=before
                req=load_request(client,p["request_rec"]);parent=load_parent(client,req);family=load_outputs(client,req["id"],parent)
                need(parent and parent["id"]==p["parent_rec"] and read_committed_fanout(client,req,parent,family),"committed_fanout_unverified")
                output=next(x for x in family if x["id"]==p["output_rec"])
                need(story_sentence_recovery_candidate(output,parent,cached_only=True)
                     and field_str(output,"Remotion_Error_Message") in STORY_CACHE_ERRORS,"cached_only_candidate_rejected")
                source=exact_story_snapshot(output,parent["id"])
                profile,voice=resolve_content_voice_identity(parent,client=client)
                text=story_text_for_output(output,parent);cap=story_seconds(output)
                fp=fingerprint(parent["id"],voice,text,cap)
                need(profile==p["profile"] and voice==p["voice"] and cap==10.0 and fp==p["fp"] and sha(text)==cl["script_sha256"],"story_utterance_changed")
                # Exact original Story receipt, no speculation, no provider POST.
                from studio_produce.story_voiceover import matching_story_claims,probe_audio_duration_bytes,probe_max_volume_db
                from studio_produce.story_generation_claim import load_receipted_story_recovery,prepare_receipted_story_recovery
                from studio_produce.story_history_recovery import download_receipted_history
                from p2.normalizer_client import normalize_voiceover
                from p2.constants import PIPELINE_SETTING_NORMALIZER_URL
                stage="source"
                key="studio/previews/story-voiceover/"+parent["id"]+"/"+fp+".mp3"
                cache="https://media.chicagoshining.com/"+key
                with g.resource_slot("story_voiceover",key=parent["id"],limit=1,wait_seconds=0):
                    owned();health()
                    claims=matching_story_claims(client,parent,output["id"],fp,cache)
                    mark("MATCHING_CLAIMS",len(claims))
                    need(len(claims)==1 and claims[0].get("claim_token")==cl["claim_token"] and claims[0].get("state")=="failed","exact_failed_output_receipt")
                    stage="original_receipt"
                    durable=load_receipted_story_recovery(client,parent,claims,voice_id=voice,text=text,frames=300,fingerprint=fp)
                    need(durable.identity["output_record_id"]==p["output_rec"] and durable.provider_receipt==cl["provider_receipt"] and durable.state=="failed"
                      and durable.provider_receipt["history_item_id"]=="YleE0lxGUrNyh0Gz0BIf" and durable.provider_receipt["request_id"]=="PlSqOgbPzsGICfiXMfqB"
                      and durable.provider_receipt["audio_sha256"]=="06e7e53c66c2e05d52b8896c7fcf88e2578146e5c58f94a5fc2a9af5f7d70ba0","original_provider_pin")
                    stage="original_history_get"
                    raw=download_receipted_history(durable.provider_receipt,text,voice)
                    mark("RAW_DURATION_MS",round((probe_audio_duration_bytes(raw) or 0)*1000))
                    stage="normalize_original"
                    settings=pipeline_settings(client)
                    _,data=normalize_voiceover(raw,filename="story-history-"+fp[:16]+".mp3",normalizer_base_url=settings.get(PIPELINE_SETTING_NORMALIZER_URL))
                    mark("NORMALIZED_DURATION_MS",round((probe_audio_duration_bytes(data) or 0)*1000))
                    stage="audio_qa"
                    measured=checked_voice(data,cap)
                    stage="cache_checksum_preflight"
                    store=R2UploadClient(settings);h=sha(data)
                    exists=store.story_audio_exists(key);mark("CACHE_EXISTS",int(exists))
                    if exists:need(store.read_story_audio(key,h)==data,"existing_cache_not_exact")
                    # Only the exact originally receipted take can promote the
                    # original claim. Existing cached data is never overwritten.
                    stage="canonical_recheck"
                    owned();health();need(state()==before,"source_changed_before_claim")
                    current=client.get_record(PLATFORM_OUTPUTS_TABLE,p["output_rec"])
                    parent=client.get_record(CONTENT_ITEMS_TABLE,p["parent_rec"])
                    need(exact_story_snapshot(current,parent["id"])==source and story_text_for_output(current,parent)==text and story_seconds(current)==cap
                       and matching_story_claims(client,parent,current["id"],fp,cache)==claims
                       and story_sentence_recovery_candidate(current,parent,cached_only=True),"source_revision_changed")
                    stage="original_claim_prepare"
                    need(prepare_receipted_story_recovery(durable,raw,data,history_container_verified=sha(raw)!=durable.provider_receipt["audio_sha256"])==h,"claim_prepare_hash")
                    mark("CLAIM_PREPARED",n)
                    if not exists and not store.story_audio_exists(key):store.put_object(key,data,"audio/mpeg")
                    stage="cache_readback"
                    readback=store.read_story_audio(key,h);need(readback==data,"cache_checksum")
                    durable.verify(readback);mark("ORIGINAL_CLAIM_VERIFIED",n)
                    stage="bind_exact_output_receipt"
                    owned();health()
                    latest=one(outpath);need(latest==o,"output_changed_after_claim")
                    prepared={"fingerprint":fp,"state":"prepared","url":cache,"sha256":h,**durable.provenance()}
                    proof={"origin":"original_story_provider_receipt","paid_synthesis":False,"previous_claim":cl,"previous_output_receipt":claims[0],
                           "duration_seconds":measured,"fingerprint":fp,"sha256":h}
                    bag={**o["error_messages"],RECEIPT:json.dumps(prepared,separators=(",",":")),"SM_4874_Original_Story_Receipt_Reconciliation_v1":proof}
                    path="platform_outputs?id=eq."+p["output"]+"&updated_at=eq."+quote(o["updated_at"],safe="")+"&output_status=eq.In%20Production&render_status=eq.Blocked&remotion_job_id=is.null&do_not_publish=eq.false&select=id,updated_at,error_messages"
                    done=db(path,"PATCH",{"error_messages":bag,"updated_at":datetime.now(timezone.utc).isoformat()})
                    need(len(done)==1 and done[0]["id"]==p["output"] and done[0]["error_messages"]==bag,"receipt_cas_unconfirmed_no_replay")
                    mark("ORIGINAL_RECEIPT_BOUND",n)
                    stage="ordinary_rearm"
                # Installed cached-only routine verifies exact claim/source/storage,
                # preserves all prior provider attempts and re-arms ordinary R4.
                owned();health()
                current=client.get_record(PLATFORM_OUTPUTS_TABLE,p["output_rec"]);parent=client.get_record(CONTENT_ITEMS_TABLE,p["parent_rec"])
                need(exact_story_snapshot(current,parent["id"])==source and story_sentence_recovery_candidate(current,parent,cached_only=True)
                     and field_str(current,"Remotion_Error_Message") in STORY_CACHE_ERRORS,"recached_source_changed")
                recovered=rearm_story_sentence_guard(client,current,parent)
                after=one(outpath);rr=parse_json_field(field(recovered,RECEIPT)) or {}
                need(after["render_status"] in ("Ready for Render","Waiting in Render Queue","Rendering","Rendered")
                     and rr.get("state")=="verified" and rr.get("fingerprint")==fp and re.fullmatch(r"[a-f0-9]{64}",rr.get("sha256") or ""),
                     "ordinary_rearm_not_confirmed")
                need(all(after.get(k)==o.get(k) for k in ("id","content_item_id","content_profile_id","platform","studio_output_type","do_not_publish","auto_publish_enabled",
                    "production_approved_at","published_at","platform_post_url","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","publish_status"))
                     and one(destpath)==d,"approval_or_destination_changed")
                after_claim=one(claimpath);need(after_claim["state"]=="verified" and after_claim["provider_receipt"]==cl["provider_receipt"] and after_claim["claim_token"]==cl["claim_token"] and after_claim["normalized_sha256"]==h,"original_claim_readback")
                mark("REARMED",n)
        except Exception as e:
            why=str(e);mark("STOP_STAGE",locals().get("stage","canonical"));mark("STOP",n+"_"+(why if re.fullmatch(r"[a-zA-Z0-9_]+",why) else type(e).__name__));failures.append(n)
        finally:
            mark("DIRECT_CALLS",calls);mark("DIRECT_BYTES",decoded)
    need(not failures,"one_or_more_stories_unconfirmed")
    mark("ALL_REARMED")
def selftest():
    assert set(PINS)=={"13553"} and PINS["13553"]["has_provider"]
    p=PINS["13553"]
    assert same_reserved_date({"scheduled_post_date":p["slot"]},p)
    assert not same_reserved_date({"scheduled_post_date":None},p)
    assert not same_reserved_date({"scheduled_post_date":"2027-01-17T18:11:00+00:00"},p)
    mark("SELFTEST")
if __name__=="__main__":
    try:selftest() if "--self-test" in sys.argv else main()
    except Exception as exc:
        reason=str(exc);mark("FAILED",reason if re.fullmatch(r"[a-zA-Z0-9_]+",reason) else type(exc).__name__);sys.exit(1)
