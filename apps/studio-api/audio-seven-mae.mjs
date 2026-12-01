// Exact seven original approved audio outputs; source identity, both stems, decoded geometry and duration verified. No provider call.
import {AUDIO_SEVEN_SCOPE} from "./audio-seven-mae-manifest.mjs";
import {factorySupabaseReservationRows} from "./factory-supabase-approval.mjs";
import {factoryBatchLock,factoryBatchUnlock} from "./factory-approval-queue.mjs";
import {withOutputApprovalLock} from "./output-approval-lease.mjs";
import {runAtomicScheduleTransaction} from "./schedule-reservation-transaction.mjs";
import {scheduleReservationLaneEnabled,readScheduleReservationLane,scheduleReservationId} from "./schedule-reservation-authority.mjs";
import {supabaseRest} from "./supabase-pipeline-reads.mjs";
import {maeScheduleNextSlot,maeScheduleLaneKey,MAE_SCHEDULE_GAP_MS} from "./mae-schedule.mjs";
import {HISTORICAL_MAE_RECOVERY_LEAD_MS,HISTORICAL_RECEIPT,historicalEvidence,historicalLedgerMatches,historicalSame} from "./historical-backlog-mae.mjs";

export {AUDIO_SEVEN_SCOPE};
export const AUDIO_SEVEN_PENDING="Studio_3096_Audio_Seven_MAE_Pending_v1";
// Original media verification 46723047257. Exact live fence and lane required.
const archiveKey="Studio_3096_Audio_Seven_Archived_v1";
const scope=new Map(AUDIO_SEVEN_SCOPE.map(x=>[x.rid,x]));
const checkedAt=Date.parse("2026-12-01T19:10:52Z");
const ms=v=>Date.parse(String(v??""));
const same=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const present=v=>v!=null&&v!==false&&!["","null","{}","[]"].includes(typeof v==="object"?JSON.stringify(v):String(v).trim());
const skip=(x,reason)=>({status:"deferred",output:x?.n??null,reason});
const bad=reason=>({ok:false,reason});
const op=x=>"audio-seven-mae-3096:"+x.rid+":"+x.hashes[0];
export function audioSevenEntry(entry,nowMs=Date.now()){
 const r=entry?.row,x=scope.get(r?.airtable_record_id),b=r?.error_messages,s=b?.[AUDIO_SEVEN_PENDING];
 if(!x||!r||!b||entry.record?.id!==x.rid||r.id!==x.id||r.output_number!==x.n||
    entry.profileId!==x.profile||entry.profileUuid!==x.uuid||entry.profileTimeZone!==x.tz||
    r.content_item_airtable_id!==x.item||r.content_profile_id!==x.uuid||r.platform!==x.platform||
    r.platform_output_type!==x.type||r.aspect_ratio!=="9:16"||r.render_total_frames!==x.frames||
    r.final_file_url!==x.final||r.studio_preview_url!==x.preview||r.publish_asset_url!=null||
    r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||r.publish_status!=="Ready to Schedule"||r.render_status!=="Rendered"||r.publish_method!=="Automated"||
    r.auto_publish_enabled!==(s?false:x.auto)||r.publish_retry_eligible!==(s?false:x.retry)||r.do_not_publish!==false||r.test_run_id||
    r.publish_hold_reason!==x.hold||r.publish_hold_source!=="pipeline"||!same(r.publish_hold_set_at,x.held)||!same(r.publish_hold_released_at,x.released)||
    r.published_at||r.platform_post_url||present(r.platform_publish_response)||present(r.platform_publish_response_text)||
    b[HISTORICAL_RECEIPT]||b.Studio_3096_Historical_Qualification||b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
    b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||b.Studio_Render_Review_Hold_Active||b.Manual_Fallback_Required||b[archiveKey]||
    b.Review_Decision_At!==x.approval||b.Selected_Music_Media_Asset_ID!==x.asset||b.Music_URL!==x.music||b.Voiceover_URL!==x.voice||
    b.SM_Factory_Supabase_Approval_Receipt?.request_id!==x.approval_request||b.SM_Factory_Supabase_Approval_Receipt?.approved_at!==x.approval||
    b.SM_Factory_Supabase_Approval_Receipt?.actor_provenance!=="authenticated_factory_submission"||b.SM_Factory_Supabase_Approval_Receipt?.authority!=="supabase"||
    ["Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Attempt_Count","Studio_Publish_Dispatch_Count","Publish_Locked_By","Publish_Locked_At","IG_Story_Locked_By","IG_Story_Locked_At","Platform_Post_ID","Platform_Media_ID","Manual_Published_URL","IG_Story_Container_ID","IG_Story_Post_ID","Instagram_Reel_Container_ID","YouTube_Video_ID","FB_Post_ID","Replace_Transaction_ID","Replace_Fingerprint"].some(k=>present(b[k]))||
    Object.keys(b).some(k=>k.endsWith("Response_JSON")&&present(b[k])))
  return bad("audio_seven_scope_or_revision_changed");
 if(!s){
   if(!same(r.scheduled_post_date,x.slot)||
      (x.secondary==null?r.studio_scheduled_at!=null:!same(r.studio_scheduled_at,x.secondary))||
      (x.yt==null?r.youtube_scheduled_publish_at!=null:!same(r.youtube_scheduled_publish_at,x.yt))||!Number.isFinite(nowMs)||nowMs<checkedAt||nowMs-checkedAt>86400000||ms(x.slot)>=nowMs)
     return bad("audio_seven_original_slot_or_proof_changed");
   return {ok:true,state:"bound",scope:x};
 }
 if(s.version!=="3096-historical-mae-v1"||s.state!=="pending_commit"||s.output_record_id!==x.rid||
    s.profile_record_id!==x.profile||s.platform!==x.platform||s.output_type!==x.type||
    s.authorization_comment!=="7264651050"||s.qualification_run!=="46723047257"||
    s.qualification_commit!=="84f1c761c2a48c5159d5f65cb2b32e7acb7e4ca7"||
    s.historical_nonpublication_proved!==false||s.original_approval_at!==x.approval||!same(s.original_scheduled_at,x.slot)||
    s.owner_operation_id!==op(x)||s.reservation_id!==scheduleReservationId(x.rid,op(x))||
    !Number.isSafeInteger(s.fencing_generation)||s.fencing_generation<1||s.time_zone!==x.tz||
    !Number.isFinite(ms(s.planned_at))||ms(s.planned_at)<checkedAt||ms(s.planned_at)>nowMs||
    ms(s.scheduled_for)<=ms(s.planned_at)+HISTORICAL_MAE_RECOVERY_LEAD_MS||
    !same(r.scheduled_post_date,s.scheduled_for)||!same(r.studio_scheduled_at,s.scheduled_for)||(x.platform==="YouTube"&&!same(r.youtube_scheduled_publish_at,s.scheduled_for)))
  return bad("audio_seven_pending_commit_changed");
 return {ok:true,state:"pending_commit",scope:x,receipt:s};
}
export function audioSevenLaneAvailable(entry,lane){
 const x=scope.get(entry?.row?.airtable_record_id);
 return !!x&&lane?.ok===true&&lane.schema==="studio.schedule-reservation-lane.1"&&!lane.bypass&&!lane.quarantine&&
  !lane.lock?.owner_operation_id&&(!lane.active_reservation||lane.active_reservation.committed===true)&&
  lane.lane?.content_profile_id===x.profile&&lane.lane?.platform===x.platform.toLowerCase()&&
  !lane.recent_reservations?.some(r=>r.platform_output_record_id===x.rid);
}
export async function recoverAudioSevenMae(env,id,{horizonDays,now=Date.now}={},deps={}){
 const x=scope.get(id);if(!x)return skip(x,"audio_seven_outside_scope");
 const bucket=env.STUDIO_MEDIA,rest=deps.rest||((q,o)=>supabaseRest(env,q,o));
 const read=deps.read|| (async()=> (await factorySupabaseReservationRows(env,[id])).get(id));
 const readLane=deps.readLane||(()=>readScheduleReservationLane(env,{content_profile_id:x.profile,platform:x.platform}));
 const claim=deps.claim||((owner)=>factoryBatchLock(bucket,x.profile,owner,now()));
 const release=deps.release||((owner)=>factoryBatchUnlock(bucket,x.profile,owner));
 const lock=deps.lock||(fn=>withOutputApprovalLock(bucket,id,fn,{owner:"audio-seven-"+crypto.randomUUID()}));
 const fence=deps.fence||(()=>bucket.get("studio/state/initial-publish-fence/v1/"+id+".json"));
 const packageReady=deps.packageReady|| (async entry=>{
   const assets=await rest("media_assets?airtable_record_id=eq."+encodeURIComponent(x.asset)+"&select=airtable_record_id,active,do_not_use,asset_role,media_class,asset_status,google_drive_file_id,file_size_bytes,metadata&limit=2");
   const a=assets?.[0],m=a?.metadata,p=m?.music_duration_probe_v1;
   return Array.isArray(assets)&&assets.length===1&&a.active===true&&a.do_not_use===false&&a.asset_role==="Music"&&a.media_class==="Audio"&&a.asset_status==="Available"&&a.google_drive_file_id===x.drive&&a.file_size_bytes===x.bytes&&["Owned","Licensed","Public Domain"].includes(m?.rights_status)&&!m.exclusion_reasons?.length&&p?.sha256===x.music_sha&&p.drive_file_id===x.drive&&p.method==="ffprobe"&&Number(p.duration_seconds)>=x.seconds&&Math.abs(Number(p.duration_seconds)-x.source_seconds)<.15;
 });
 const atomic=deps.atomic||((args,cbs)=>runAtomicScheduleTransaction(env,args,cbs,{maxWaitMs:2000}));
 if(!Number.isInteger(horizonDays)||horizonDays<1||horizonDays>90||
    !(deps.enabled?deps.enabled():scheduleReservationLaneEnabled(env,x.profile,x.platform)))
   return skip(x,"audio_seven_atomic_lane_unavailable");
 const owner="audio-seven-"+crypto.randomUUID();
 if(!await claim(owner))return skip(x,"audio_seven_profile_busy");
 const cas=async(entry,phase,receipt,signal)=>{
   const rows=await rest("rpc/studio_3096_audio_seven_mae_cas",{method:"POST",signal,
     body:{p_id:entry.row.id,p_expected_updated_at:entry.row.updated_at,p_expected_bag:entry.row.error_messages,p_phase:phase,p_receipt:receipt},
     headers:{Prefer:"return=representation"}});
   if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==x.id)throw Error("audio_seven_cas_unverified");
 };
 try{return await lock(async()=>{
   let entry=await read(),g=audioSevenEntry(entry,now());
   if(!g.ok)return skip(x,g.reason);
   if(await fence()||!await packageReady(entry))return skip(x,"audio_seven_provider_or_package_unverified");
   const finish=async()=>{
     const latest=await read(),s=audioSevenEntry(latest,now());
     if(!s.ok||s.state!=="pending_commit"||await fence()||!await packageReady(latest))return skip(x,"audio_seven_pending_state_changed");
     if(ms(s.receipt.scheduled_for)<=now()+30*60000||!historicalLedgerMatches(latest,await readLane(),s.receipt))
       return skip(x,"audio_seven_durable_commit_unverified");
     if(await fence())return skip(x,"audio_seven_provider_fence_present");
     const committed={...s.receipt,state:"committed"};
     await cas(latest,"finalize",committed);
     const v=await read(),b=v?.row?.error_messages||{},old=latest.row.error_messages;
     if(!historicalEvidence(v,now(),{committed:true}).ok||v.row.auto_publish_enabled!==true||
        v.row.publish_retry_eligible!==true||b[AUDIO_SEVEN_PENDING]!=null||
        !historicalSame(b[HISTORICAL_RECEIPT],committed)||
        !historicalSame(b.Publish_Attempt_Count,old.Publish_Attempt_Count)||!historicalSame(b.Studio_Publish_Dispatch_Count,old.Studio_Publish_Dispatch_Count)||
        !historicalSame(b.Review_Decision_At,old.Review_Decision_At)||!historicalSame(b[archiveKey]?.original_bag,Object.fromEntries(Object.entries(old).filter(([k])=>k!==AUDIO_SEVEN_PENDING)))||
        !historicalLedgerMatches(v,await readLane(),committed)||await fence())throw Error("audio_seven_final_readback_unverified");
     return {status:"rescheduled",output:x.n,id,rescheduled:true,scheduled_for:committed.scheduled_for,committed_count:1};
   };
   if(g.state==="pending_commit")return finish();
   if(!audioSevenLaneAvailable(entry,await readLane()))return skip(x,"audio_seven_lane_busy");
   const original=entry.row;let pending;
   const result=await atomic({content_profile_id:x.profile,platform:x.platform,output_type:x.type,
     platform_output_record_id:id,content_item_id:x.item,owner_operation_id:op(x)},{
     legacy:async()=>{throw Error("audio_seven_atomic_required");},
     plan:async({token,occupied_reservations=[],reservation_id,fencing_generation})=>{
       entry=await read();g=audioSevenEntry(entry,now());
       if(!g.ok||g.state!=="bound"||!historicalSame(entry.row,original)||await fence()||!await packageReady(entry))
         throw Error("audio_seven_original_changed");
       const at=now(),occupied=[],lane=[],key=maeScheduleLaneKey(x.platform,x.type);
       let complete=false;
       for(let offset=0;offset<3000;offset+=500){
         const rows=await rest("platform_outputs?content_profile_id=eq."+encodeURIComponent(x.uuid)+
           "&platform=eq."+encodeURIComponent(x.platform)+"&scheduled_post_date=gte."+encodeURIComponent(new Date(at-MAE_SCHEDULE_GAP_MS).toISOString())+
           "&scheduled_post_date=lt."+encodeURIComponent(new Date(at+(horizonDays+2)*86400000).toISOString())+
           "&select=airtable_record_id,platform_output_type,scheduled_post_date&order=scheduled_post_date.asc,airtable_record_id.asc&limit=500&offset="+offset);
         if(!Array.isArray(rows)||rows.length>500)throw Error("audio_seven_occupancy_unverified");
         for(const other of rows){if(other.airtable_record_id===id)continue;const t=ms(other.scheduled_post_date);
           if(!Number.isFinite(t))throw Error("audio_seven_invalid_occupancy");occupied.push(t);
           if(maeScheduleLaneKey(x.platform,other.platform_output_type)===key)lane.push(t);}
         if(rows.length<500){complete=true;break;}
       }
       if(!complete||!Array.isArray(occupied_reservations))throw Error("audio_seven_occupancy_incomplete");
       for(const other of occupied_reservations){if(other.platform_output_record_id===id)continue;const t=ms(other.scheduled_iso);
         if(!Number.isFinite(t))throw Error("audio_seven_ledger_occupancy_invalid");occupied.push(t);
         if(maeScheduleLaneKey(x.platform,other.output_type)===key)lane.push(t);}
       const pick=maeScheduleNextSlot({timeZone:x.tz,now:new Date(at),horizonDays,laneOccupiedMs:lane,platformOccupiedMs:occupied,leadMs:HISTORICAL_MAE_RECOVERY_LEAD_MS});
       if(!pick.ok||ms(pick.iso)<=at+HISTORICAL_MAE_RECOVERY_LEAD_MS||token?.platform_output_record_id!==id||
         token.owner_operation_id!==op(x)||reservation_id!==scheduleReservationId(id,op(x))||!Number.isSafeInteger(fencing_generation)||fencing_generation<1)
         throw Error("audio_seven_reservation_unverified");
       pending={version:"3096-historical-mae-v1",state:"pending_commit",authorization_comment:"7264651050",
         output_record_id:id,profile_record_id:x.profile,platform:x.platform,output_type:x.type,
         original_scheduled_at:x.slot,original_approval_at:x.approval,qualification_run:"46723047257",qualification_commit:"84f1c761c2a48c5159d5f65cb2b32e7acb7e4ca7",
         planned_at:new Date(at).toISOString(),scheduled_for:pick.iso,time_zone:x.tz,historical_nonpublication_proved:false,
         reservation_id,owner_operation_id:op(x),fencing_generation};
       return {action:"move",previousIso:original.scheduled_post_date,selectedIso:pick.iso};
     },
     write:async(_plan,{signal})=>{if(await fence()||!await packageReady(entry))throw Error("audio_seven_provider_or_package_changed");await cas(entry,"reserve",pending,signal);return true;},
     verify:async()=>{const v=await read(),s=audioSevenEntry(v,now());if(!s.ok||s.state!=="pending_commit"||!historicalSame(s.receipt,pending)||await fence())
       throw Error("audio_seven_pending_readback_unverified");return v.row.scheduled_post_date;}
   });
   if(!result?.atomic_schedule||result.already_committed||!pending||!result.commit||
      result.reservation_id!==pending.reservation_id||result.fencing_generation!==pending.fencing_generation)
     throw Error("audio_seven_atomic_commit_unverified");
   return finish();
 });}finally{await release(owner);}
}
