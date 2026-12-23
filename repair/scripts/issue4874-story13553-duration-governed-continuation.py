"""One-shot exact Story recovery: existing durable audio only, no synthesis."""
import copy,hashlib,json,os,re,sys,time
from urllib.parse import quote
from datetime import datetime,timezone
PINS=json.loads(r'''{"13553":{"number":13553,"output":"62326ace-515b-43fc-973e-5b5baf51a24e","output_rec":"rec2CZTpNWYFqkkmJ","parent":"1f95bf59-16d6-4b9c-8dc5-e60b4a26fab3","parent_rec":"recPs3Wh93PaVwNEe","request":"c57cc783-eded-4342-b947-3d2df9f7bf44","request_rec":"recK5cARVgMpH4YlK","idea":"621a93b1-051f-443c-9965-e9e0ba78cc60","profile":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","job":"spj-263a40bfd841","script_sha":"6bdde1ff28ddf7c6acaad10d3e174eafbc3a15cab52fb84e44efdb4555ae1bef","voice":"hv8WzBOrsvuSUeIQGOCM","fp":"5ef16b396b271e1a4576392c5829c58c2473cfc4d1e42115b54157d39292c9bb","dest":"92573ecb-c3fc-404b-9821-442dc394c0ee","slot":"2027-01-17T18:10:00+00:00","platform":"Instagram","has_provider":true}}''')
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
MARKER="SM_4874_Story_13553_Owner_Approved_11s_v1"
ASSET="reclgHudgyjh9PSYO"
DRIVE="1ARJdsAsNDWNYdZDwb_jHZIhHy1oE5aMQ"
OLD_FRAMES=300
NEW_FRAMES=330
def retime_selection(o):
    # Only the approved still-image Story. Exact source, clip and motion stay
    # byte-for-byte equivalent except the single intended duration field.
    selected=copy.deepcopy(o["selected_assets"]); clips=copy.deepcopy(o["render_clip_list"])
    prep=selected["render_prep"]; projected=json.loads(prep["render_clip_list_json"])
    chosen=selected["selected_clips"]
    need(o["render_total_frames"]==OLD_FRAMES and selected["fps"]==30
        and selected["platform"]=="Instagram" and selected["output_type"]=="Story"
        and selected["authority"]=="studio_owner_uploaded_exact_source"
        and selected["target_total_frames"]==OLD_FRAMES
        and prep["composition_id"]=="ChicagoShiningPhotoSequence" and prep["render_total_frames"]==OLD_FRAMES
        and len(chosen)==len(clips)==len(projected)==1 and projected==clips,"exact_photo_timeline_scope")
    need(chosen[0]["media_asset_record_id"]==ASSET and chosen[0]["google_drive_file_id"]==DRIVE
         and clips[0]["mediaAssetRecordId"]==ASSET and clips[0]["googleDriveFileId"]==DRIVE
         and chosen[0]["src"]==clips[0]["src"] and chosen[0]["url"]==clips[0]["url"]
         and all(c[0]["startFrame"]==0 and c[0]["durationFrames"]==OLD_FRAMES
           and c[0]["mediaKind"]=="photo" for c in (chosen,clips,projected)),"exact_still_source_scope")
    selected["target_total_frames"]=NEW_FRAMES;prep["render_total_frames"]=NEW_FRAMES
    for rows in (chosen,clips,projected): rows[0]["durationFrames"]=NEW_FRAMES
    prep["render_clip_list_json"]=json.dumps(projected,separators=(",",":"),ensure_ascii=False)
    return selected,clips
def retime_bag(o,selected,clips):
    bag=copy.deepcopy(o["error_messages"])
    need(MARKER not in bag and bag.get("Render_Total_Frames")==OLD_FRAMES
         and bag.get("Clip_1_Duration_Frames")==OLD_FRAMES
         and bag.get("Studio_Effective_Video_Duration_Seconds")==10
         and bag.get("Remotion_Error_Message")=="Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt","timeline_bag_changed")
    bag.update({"Render_Total_Frames":NEW_FRAMES,"Clip_1_Duration_Frames":NEW_FRAMES,
                 "Studio_Effective_Video_Duration_Seconds":11})
    # Harmonize legacy adapter aliases only when present and exactly equivalent.
    for name,old,new in (("Selected_Assets_JSON",o["selected_assets"],selected),
                         ("Render_Clip_List_JSON",o["render_clip_list"],clips)):
        if name in bag:
            v=bag[name]
            need((json.loads(v) if isinstance(v,str) else v)==old,"timeline_alias_disagrees")
            bag[name]=json.dumps(new,separators=(",",":"),ensure_ascii=False) if isinstance(v,str) else new
    return bag
def capacity_ready(snapshot):
    return snapshot.get("enabled") is True and "exact_preparation_wait_reason" in snapshot and snapshot["exact_preparation_wait_reason"] is None and snapshot.get("database_circuit_phase")=="closed" and snapshot.get("admission_paused") is False and snapshot.get("smv1_maintenance_active") is False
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
    from studio_produce.story_voiceover import (story_text_for_output,story_seconds,story_sentence_recovery_candidate,
       checked_voice,rearm_story_sentence_guard,fingerprint,exact_story_snapshot,ensure_story_voiceover,RECEIPT,STORY_CACHE_ERRORS)
    from p2.elevenlabs_client import resolve_content_voice_identity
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
    # Earlier protected job was deferred before any canonical call. Observe
    # local governor state only (SQLite, zero Supabase) and wait for a genuine
    # available ordinary preparation turn. No active reservation during wait.
    def wait_for_capacity():
        end=time.monotonic()+300
        prior=None
        allowed={"admission_paused","database_circuit","maintenance","database_probe","preparation_owned","preparation_waiter",
                 "active_producer","active_worker","external_r3_active","reserved_fanout_turn","runnable_fifo_turn"}
        observations=0
        while True:
            snapshot=g.snapshot();observations+=1
            need(snapshot.get("enabled") is True and "exact_preparation_wait_reason" in snapshot,"governor_snapshot_unavailable")
            reason=snapshot["exact_preparation_wait_reason"]
            if capacity_ready(snapshot):
                health();mark("CAPACITY_READY");mark("LOCAL_CAPACITY_OBSERVATIONS",observations);return
            tag=reason if reason in allowed else "health_or_capacity"
            if tag!=prior:mark("CAPACITY_WAIT",tag);prior=tag
            if time.monotonic()>=end:
                mark("LOCAL_CAPACITY_OBSERVATIONS",observations)
                raise RuntimeError("governed_capacity_not_available_no_db_calls")
            time.sleep(min(8,max(0,end-time.monotonic())))
    wait_for_capacity()
    failures=[]
    for n in ("13553",):
        p=PINS[n];calls=decoded=0
        def db(path,method="GET",body=None):
            nonlocal calls,decoded
            need(calls<40 and decoded<384*1024,"read_budget")
            value=_rest(cfg,path,method,body,prefer="return=representation")
            calls+=1;decoded+=len(json.dumps(value,separators=(",",":"),ensure_ascii=False).encode())
            need(isinstance(value,list) and decoded<=384*1024,"result_budget")
            return value
        def one(path):
            a=db(path);need(len(a)==1,"exact_identity");return a[0]
        outpath="platform_outputs?id=eq."+p["output"]+"&select=id,airtable_record_id,output_number,content_item_id,content_profile_id,platform,studio_output_type,render_total_frames,output_status,render_status,review_status,publish_status,do_not_publish,auto_publish_enabled,test_run_id,remotion_job_id,final_file_url,studio_preview_url,publish_hold_reason,publish_hold_source,publish_hold_set_at,publish_hold_released_at,production_approved_at,published_at,platform_post_url,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,platform_publish_response,publish_asset_url,updated_at,error_messages,selected_assets,render_clip_list&limit=2"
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
                selected,clips=retime_selection(o)
                bag=retime_bag(o,selected,clips)
                new_fp=fingerprint(parent["id"],voice,text,11.0)
                need(new_fp!=fp,"new_timeline_fingerprint")
                newclaimpath=claimpath.replace("fingerprint=eq."+fp,"fingerprint=eq."+new_fp)
                need(not db(newclaimpath),"new_timeline_already_claimed")
                # Exact original Story receipt, no speculation, no provider POST.
                from studio_produce.story_voiceover import matching_story_claims,probe_audio_duration_bytes,probe_max_volume_db
                from studio_produce.story_generation_claim import load_receipted_story_recovery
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
                    measured=checked_voice(data,11.0)
                    need(10.50<=measured<=10.70,"original_duration_changed")
                    stage="new_timeline_cache_preflight"
                    newkey="studio/previews/story-voiceover/"+parent["id"]+"/"+new_fp+".mp3"
                    newcache="https://media.chicagoshining.com/"+newkey
                    store=R2UploadClient(settings);h=sha(data)
                    need(not matching_story_claims(client,parent,output["id"],new_fp,newcache),"new_timeline_sibling_receipt")
                    exists=store.story_audio_exists(newkey)
                    if exists:need(store.read_story_audio(newkey,h)==data,"existing_new_cache_not_exact")
                    stage="canonical_recheck"
                    owned();health();need(state()==before and not db(newclaimpath),"source_changed_before_cache")
                    current=client.get_record(PLATFORM_OUTPUTS_TABLE,p["output_rec"])
                    parent=client.get_record(CONTENT_ITEMS_TABLE,p["parent_rec"])
                    need(exact_story_snapshot(current,parent["id"])==source and story_text_for_output(current,parent)==text and story_seconds(current)==cap
                       and matching_story_claims(client,parent,current["id"],fp,cache)==claims
                       and not matching_story_claims(client,parent,current["id"],new_fp,newcache)
                       and story_sentence_recovery_candidate(current,parent,cached_only=True),"source_revision_changed")
                    if not exists:
                        need(not store.story_audio_exists(newkey),"new_cache_raced")
                        store.put_object(newkey,data,"audio/mpeg")
                    stage="new_cache_readback"
                    need(store.read_story_audio(newkey,h)==data,"new_cache_checksum")
                    mark("ORIGINAL_AUDIO_VERIFIED",n);mark("NARRATION_MS",round(measured*1000))
                    # Preserve original failed 300-frame paid attempt intact.
                    # New 330-frame checksum receipt is source reuse, NOT a
                    # claim that the old provider generated for a new timeline.
                    stage="atomic_timeline_receipt"
                    owned();health();need(state()==before and not db(newclaimpath),"source_changed_after_cache")
                    prepared={"fingerprint":new_fp,"state":"prepared","url":newcache,"sha256":h,
                              "receipt_origin":"owner_approved_original_story_timeline_extension"}
                    proof={"origin":"owner_approved_original_story_timeline_extension","paid_synthesis":False,
                           "previous_claim":cl,"previous_output_receipt":claims[0],
                           "old_frames":OLD_FRAMES,"new_frames":NEW_FRAMES,"old_fingerprint":fp,
                           "new_fingerprint":new_fp,"original_history_sha256":sha(raw),"normalized_sha256":h,
                           "duration_seconds":measured,"original_source_asset":ASSET,"original_drive_file_id":DRIVE,
                           "output_revision":o["updated_at"],"original_reserved_at":d["scheduled_at"]}
                    bag.update({RECEIPT:json.dumps(prepared,separators=(",",":")),MARKER:proof})
                    path="platform_outputs?id=eq."+p["output"]+"&updated_at=eq."+quote(o["updated_at"],safe="")+"&output_status=eq.In%20Production&render_status=eq.Blocked&render_total_frames=eq.300&remotion_job_id=is.null&do_not_publish=eq.false&select=id,updated_at,render_total_frames,error_messages,selected_assets,render_clip_list"
                    done=db(path,"PATCH",{"error_messages":bag,"render_total_frames":NEW_FRAMES,
                        "selected_assets":selected,"render_clip_list":clips,"updated_at":datetime.now(timezone.utc).isoformat()})
                    need(len(done)==1 and done[0]["id"]==p["output"] and done[0]["error_messages"]==bag
                         and done[0]["render_total_frames"]==NEW_FRAMES and done[0]["selected_assets"]==selected
                         and done[0]["render_clip_list"]==clips,"receipt_cas_unconfirmed_no_replay")
                    mark("TIMELINE_COMMITTED",n)
                    stage="ordinary_rearm"
                # Installed cached-only routine verifies exact claim/source/storage,
                # preserves all prior provider attempts and re-arms ordinary R4.
                owned();health()
                current=client.get_record(PLATFORM_OUTPUTS_TABLE,p["output_rec"]);parent=client.get_record(CONTENT_ITEMS_TABLE,p["parent_rec"])
                current_source=exact_story_snapshot(current,parent["id"])
                need(story_seconds(current)==11.0 and story_text_for_output(current,parent)==text
                     and fingerprint(parent["id"],resolve_content_voice_identity(parent,client=client)[1],text,11.0)==new_fp
                     and parse_json_field(field(current,"Selected_Assets_JSON"))==selected
                     and parse_json_field(field(current,"Render_Clip_List_JSON"))==clips
                     and all(current_source[i]==source[i] for i in (0,1,2,3,7,8))
                     and parse_json_field(field(current,RECEIPT))==prepared
                     and story_sentence_recovery_candidate(current,parent,cached_only=True)
                     and field_str(current,"Remotion_Error_Message") in STORY_CACHE_ERRORS,"recached_source_changed")
                recovered=rearm_story_sentence_guard(client,current,parent)
                after=one(outpath);rr=parse_json_field(field(recovered,RECEIPT)) or {}
                need(after["render_status"] in ("Ready for Render","Waiting in Render Queue","Rendering","Rendered")
                     and rr.get("state")=="verified" and rr.get("fingerprint")==new_fp and rr.get("sha256")==h and after["render_total_frames"]==NEW_FRAMES and after["error_messages"].get(MARKER)==proof,
                     "ordinary_rearm_not_confirmed")
                need(all(after.get(k)==o.get(k) for k in ("id","content_item_id","content_profile_id","platform","studio_output_type","do_not_publish","auto_publish_enabled",
                    "production_approved_at","published_at","platform_post_url","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","publish_status"))
                     and one(destpath)==d,"approval_or_destination_changed")
                need(one(claimpath)==cl and not db(newclaimpath),"original_paid_claim_changed_or_new_claim")
                mark("REARMED",n)
        except Exception as e:
            why=str(e);mark("STOP_STAGE",locals().get("stage","canonical"));mark("STOP",n+"_"+(why if re.fullmatch(r"[a-zA-Z0-9_]+",why) else type(e).__name__));failures.append(n)
        finally:
            mark("DIRECT_CALLS",calls);mark("DIRECT_BYTES",decoded)
    need(not failures,"one_or_more_stories_unconfirmed")
    mark("ALL_REARMED")
def selftest():
    healthy={"enabled":True,"exact_preparation_wait_reason":None,"database_circuit_phase":"closed","admission_paused":False,"smv1_maintenance_active":False}
    assert capacity_ready(healthy)
    assert not capacity_ready({**healthy,"exact_preparation_wait_reason":"active_producer"})
    assert not capacity_ready({**healthy,"database_circuit_phase":"half_open"})
    assert not capacity_ready({**healthy,"smv1_maintenance_active":True})
    assert not capacity_ready({})
    assert set(PINS)=={"13553"} and PINS["13553"]["has_provider"]
    p=PINS["13553"]
    assert same_reserved_date({"scheduled_post_date":p["slot"]},p)
    assert not same_reserved_date({"scheduled_post_date":None},p)
    assert not same_reserved_date({"scheduled_post_date":"2027-01-17T18:11:00+00:00"},p)
    clip={"mediaAssetRecordId":ASSET,"googleDriveFileId":DRIVE,"src":"exact","url":"exact","startFrame":0,"durationFrames":300,"mediaKind":"photo","caption":"preserve"}
    chosen={**clip,"media_asset_record_id":ASSET,"google_drive_file_id":DRIVE}
    obj={"render_total_frames":300,"render_clip_list":[clip],"selected_assets":{"fps":30,"platform":"Instagram","output_type":"Story","authority":"studio_owner_uploaded_exact_source","target_total_frames":300,
        "selected_clips":[chosen],"render_prep":{"composition_id":"ChicagoShiningPhotoSequence","render_total_frames":300,"render_clip_list_json":json.dumps([clip])}},
        "error_messages":{"Render_Total_Frames":300,"Clip_1_Duration_Frames":300,"Studio_Effective_Video_Duration_Seconds":10,
           "Remotion_Error_Message":"Studio Story narration integrity guard: Story narration preparation failed; reconcile its exact attempt"}}
    original=copy.deepcopy(obj);sel,cl=retime_selection(obj);bag=retime_bag(obj,sel,cl)
    assert obj==original and sel["target_total_frames"]==330 and cl[0]["durationFrames"]==330 and bag["Render_Total_Frames"]==330
    assert {**cl[0],"durationFrames":300}==clip and sel["selected_clips"][0]["caption"]=="preserve"
    for mutation in ("video","duration","other_asset","other_clip","prior_marker"):
        bad=copy.deepcopy(obj)
        if mutation=="video":bad["render_clip_list"][0]["mediaKind"]="video"
        if mutation=="duration":bad["render_total_frames"]=330
        if mutation=="other_asset":bad["selected_assets"]["selected_clips"][0]["media_asset_record_id"]="other"
        if mutation=="other_clip":bad["render_clip_list"].append(copy.deepcopy(clip))
        if mutation=="prior_marker":bad["error_messages"][MARKER]=True
        try:
            v,c=retime_selection(bad);retime_bag(bad,v,c)
        except RuntimeError:pass
        else:raise AssertionError("unsafe timeline accepted")
    mark("SELFTEST")
if __name__=="__main__":
    try:selftest() if "--self-test" in sys.argv else main()
    except Exception as exc:
        reason=str(exc);mark("FAILED",reason if re.fullmatch(r"[a-zA-Z0-9_]+",reason) else type(exc).__name__);sys.exit(1)
