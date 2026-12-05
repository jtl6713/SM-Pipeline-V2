// Exact #10557 legacy approval and original terminal YT0. Owner audit 46591546431: 382 authenticated videos, zero matching original jobs or title candidates. Fence audit 46592730444; recheck live. No provider call, no new approval.
import {LEGACY_YT0_SCOPE} from "./legacy-yt0-mae-manifest.mjs";
import {factorySupabaseReservationRows} from "./factory-supabase-approval.mjs";
import {factoryBatchLock,factoryBatchUnlock} from "./factory-approval-queue.mjs";
import {withOutputApprovalLock} from "./output-approval-lease.mjs";
import {runAtomicScheduleTransaction} from "./schedule-reservation-transaction.mjs";
import {scheduleReservationLaneEnabled,readScheduleReservationLane,scheduleReservationId} from "./schedule-reservation-authority.mjs";
import {supabaseRest} from "./supabase-pipeline-reads.mjs";
import {maeScheduleNextSlot,maeScheduleLaneKey,MAE_SCHEDULE_GAP_MS} from "./mae-schedule.mjs";
import {HISTORICAL_MAE_RECOVERY_LEAD_MS,HISTORICAL_RECEIPT,historicalEvidence,historicalLedgerMatches,historicalSame} from "./historical-backlog-mae.mjs";

export {LEGACY_YT0_SCOPE};
export const LEGACY_YT0_PENDING="Studio_3096_Legacy_YT0_MAE_Pending_v1";
const proofKey="Studio_3096_YT0_10557_Original_Ratio_Proof_v1";
const scope=new Map(LEGACY_YT0_SCOPE.map(x=>[x.rid,x]));
const checkedAt=Date.parse("2026-12-01T06:44:28.6363622Z");
const ms=v=>Date.parse(String(v??""));
const same=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const present=v=>v!=null&&v!==false&&!["","null","{}","[]"].includes(typeof v==="object"?JSON.stringify(v):String(v).trim());
const skip=(x,reason)=>({status:"deferred",output:x?.n??null,reason});
const bad=reason=>({ok:false,reason});
const op=x=>"legacy-yt0-mae-3096:"+x.rid+":"+x.sha;
export function legacyYt0Entry(entry,nowMs=Date.now()){
 const r=entry?.row,x=scope.get(r?.airtable_record_id),b=r?.error_messages,m=b?.[proofKey],s=b?.[LEGACY_YT0_PENDING];
 if(!x||!r||!b||entry.record?.id!==x.rid||r.id!==x.id||r.output_number!==x.n||
    entry.profileId!==x.profile||entry.profileUuid!==x.uuid||entry.profileTimeZone!==x.tz||
    r.content_item_airtable_id!==x.item||r.content_profile_id!==x.uuid||r.platform!=="YouTube"||
    r.platform_output_type!=="YouTube Short"||r.youtube_stage!=="Terminal Error"||r.aspect_ratio!=="9:16"||
    r.selected_assets?.aspect_ratio!=="9:16"||r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||
    r.publish_status!=="Ready to Publish"||r.render_status!=="Rendered"||r.publish_method!=="Automated"||
    r.auto_publish_enabled!==true||r.publish_retry_eligible!==false||r.do_not_publish!==false||r.test_run_id||
    r.publish_hold_reason||r.published_at||r.platform_post_url||present(r.platform_publish_response)||present(r.platform_publish_response_text)||
    b[HISTORICAL_RECEIPT]||b.Studio_3096_Historical_Qualification||b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
    b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||b.Studio_Render_Review_Hold_Active||b.Manual_Fallback_Required||
    m?.media_run!=="46588787325"||m.sha256!==x.sha||m.original_approval!==x.approval||m.source_request!=="recuV9OoDo5YxZF2q"||
    m.historical_nonpublication_proved!==false||m.retry_authorized!==false||
    b.Review_Decision_At!==x.approval||b.SM_Factory_Supabase_Approval_Receipt!=null||b.Publish_Locked_At!==x.locked||String(b.Publish_Attempt_Count)!==x.attempts||String(b.Studio_Publish_Dispatch_Count)!==x.dispatch_count||
    b.Publish_Error_Stage!=="YT0"||b.YouTube_Error_Message!=="YT0 requires Output_Title and a completed Final_File_URL or Public_Publish_Asset_URL."||
    b.YouTube_Package_Status!=="Failed"||b.YouTube_Upload_Status!=="Failed"||
    ["Publish_Locked_By","YouTube_Upload_Job_ID","YouTube_Video_ID","YouTube_Idempotency_Key","YouTube_Response_JSON","Platform_Post_ID","Platform_Media_ID","Manual_Published_URL","Replace_Transaction_ID","Replace_Fingerprint"].some(k=>present(b[k])))
  return bad("legacy_yt0_scope_or_revision_changed");
 if(!s){
   if(!same(r.scheduled_post_date,x.slot)||!same(r.youtube_scheduled_publish_at,x.slot)||
      (x.secondary==null?r.studio_scheduled_at!=null:!same(r.studio_scheduled_at,x.secondary))||
      !Number.isFinite(nowMs)||nowMs<checkedAt||nowMs-checkedAt>86400000||ms(x.slot)>=nowMs)
     return bad("legacy_yt0_original_slot_or_proof_changed");
   return {ok:true,state:"bound",scope:x};
 }
 if(s.version!=="3096-historical-mae-v1"||s.state!=="pending_commit"||s.output_record_id!==x.rid||
    s.profile_record_id!==x.profile||s.platform!=="YouTube"||s.output_type!=="YouTube Short"||
    s.authorization_comment!=="7264651050"||s.qualification_run!=="46588787325"||
    s.qualification_commit!=="761d3755619a865cde2d09a409651cc2e0b43aa8"||
    s.historical_nonpublication_proved!==false||s.original_approval_at!==x.approval||!same(s.original_scheduled_at,x.slot)||
    s.owner_operation_id!==op(x)||s.reservation_id!==scheduleReservationId(x.rid,op(x))||
    !Number.isSafeInteger(s.fencing_generation)||s.fencing_generation<1||s.time_zone!==x.tz||
    !Number.isFinite(ms(s.planned_at))||ms(s.planned_at)<checkedAt||ms(s.planned_at)>nowMs||
    ms(s.scheduled_for)<=ms(s.planned_at)+HISTORICAL_MAE_RECOVERY_LEAD_MS||
    !same(r.scheduled_post_date,s.scheduled_for)||!same(r.studio_scheduled_at,s.scheduled_for)||!same(r.youtube_scheduled_publish_at,s.scheduled_for))
  return bad("legacy_yt0_pending_commit_changed");
 return {ok:true,state:"pending_commit",scope:x,receipt:s};
}
export function legacyYt0LaneAvailable(entry,lane){
 const x=scope.get(entry?.row?.airtable_record_id);
 return !!x&&lane?.ok===true&&lane.schema==="studio.schedule-reservation-lane.1"&&!lane.bypass&&!lane.quarantine&&
  !lane.lock?.owner_operation_id&&(!lane.active_reservation||lane.active_reservation.committed===true)&&
  lane.lane?.content_profile_id===x.profile&&lane.lane?.platform==="youtube"&&
  !lane.recent_reservations?.some(r=>r.platform_output_record_id===x.rid);
}
export async function recoverLegacyYt0Mae(env,id,{horizonDays,now=Date.now}={},deps={}){
 const x=scope.get(id);if(!x)return skip(x,"legacy_yt0_outside_scope");
 const bucket=env.STUDIO_MEDIA,rest=deps.rest||((q,o)=>supabaseRest(env,q,o));
 const read=deps.read|| (async()=> (await factorySupabaseReservationRows(env,[id])).get(id));
 const readLane=deps.readLane||(()=>readScheduleReservationLane(env,{content_profile_id:x.profile,platform:"YouTube"}));
 const claim=deps.claim||((owner)=>factoryBatchLock(bucket,x.profile,owner,now()));
 const release=deps.release||((owner)=>factoryBatchUnlock(bucket,x.profile,owner));
 const lock=deps.lock||(fn=>withOutputApprovalLock(bucket,id,fn,{owner:"legacy-yt0-"+crypto.randomUUID()}));
 const fence=deps.fence||(()=>bucket.get("studio/state/initial-publish-fence/v1/"+id+".json"));
 const atomic=deps.atomic||((args,cbs)=>runAtomicScheduleTransaction(env,args,cbs,{maxWaitMs:2000}));
 if(!Number.isInteger(horizonDays)||horizonDays<1||horizonDays>90||
    !(deps.enabled?deps.enabled():scheduleReservationLaneEnabled(env,x.profile,"YouTube")))
   return skip(x,"legacy_yt0_atomic_lane_unavailable");
 const owner="legacy-yt0-"+crypto.randomUUID();
 if(!await claim(owner))return skip(x,"legacy_yt0_profile_busy");
 const cas=async(entry,phase,receipt,signal)=>{
   const rows=await rest("rpc/studio_3096_legacy_yt0_mae_cas",{method:"POST",signal,
     body:{p_id:entry.row.id,p_expected_updated_at:entry.row.updated_at,p_expected_bag:entry.row.error_messages,p_phase:phase,p_receipt:receipt},
     headers:{Prefer:"return=representation"}});
   if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==x.id)throw Error("legacy_yt0_cas_unverified");
 };
 try{return await lock(async()=>{
   let entry=await read(),g=legacyYt0Entry(entry,now());
   if(!g.ok)return skip(x,g.reason);
   if(await fence())return skip(x,"legacy_yt0_provider_fence_present");
   const finish=async()=>{
     const latest=await read(),s=legacyYt0Entry(latest,now());
     if(!s.ok||s.state!=="pending_commit"||await fence())return skip(x,"legacy_yt0_pending_state_changed");
     if(ms(s.receipt.scheduled_for)<=now()+30*60000||!historicalLedgerMatches(latest,await readLane(),s.receipt))
       return skip(x,"legacy_yt0_durable_commit_unverified");
     if(await fence())return skip(x,"legacy_yt0_provider_fence_present");
     const committed={...s.receipt,state:"committed"};
     await cas(latest,"finalize",committed);
     const v=await read(),b=v?.row?.error_messages||{},old=latest.row.error_messages;
     if(!historicalEvidence(v,now(),{committed:true}).ok||v.row.youtube_stage!=="YT0"||v.row.auto_publish_enabled!==true||
        v.row.publish_retry_eligible!==true||b[LEGACY_YT0_PENDING]!=null||
        !historicalSame(b[HISTORICAL_RECEIPT],committed)||
        !historicalSame(b.Publish_Attempt_Count,old.Publish_Attempt_Count)||!historicalSame(b.Studio_Publish_Dispatch_Count,old.Studio_Publish_Dispatch_Count)||
        !historicalSame(b.Review_Decision_At,old.Review_Decision_At)||
        !historicalLedgerMatches(v,await readLane(),committed)||await fence())throw Error("legacy_yt0_final_readback_unverified");
     return {status:"rescheduled",output:x.n,id,rescheduled:true,scheduled_for:committed.scheduled_for,committed_count:1};
   };
   if(g.state==="pending_commit")return finish();
   if(!legacyYt0LaneAvailable(entry,await readLane()))return skip(x,"legacy_yt0_lane_busy");
   const original=entry.row;let pending;
   const result=await atomic({content_profile_id:x.profile,platform:"YouTube",output_type:"YouTube Short",
     platform_output_record_id:id,content_item_id:x.item,owner_operation_id:op(x)},{
     legacy:async()=>{throw Error("legacy_yt0_atomic_required");},
     plan:async({token,occupied_reservations=[],reservation_id,fencing_generation})=>{
       entry=await read();g=legacyYt0Entry(entry,now());
       if(!g.ok||g.state!=="bound"||!historicalSame(entry.row,original)||await fence())
         throw Error("legacy_yt0_original_changed");
       const at=now(),occupied=[],lane=[],key=maeScheduleLaneKey("YouTube","YouTube Short");
       let complete=false;
       for(let offset=0;offset<3000;offset+=500){
         const rows=await rest("platform_outputs?content_profile_id=eq."+encodeURIComponent(x.uuid)+
           "&platform=eq.YouTube&scheduled_post_date=gte."+encodeURIComponent(new Date(at-MAE_SCHEDULE_GAP_MS).toISOString())+
           "&scheduled_post_date=lt."+encodeURIComponent(new Date(at+(horizonDays+2)*86400000).toISOString())+
           "&select=airtable_record_id,platform_output_type,scheduled_post_date&order=scheduled_post_date.asc,airtable_record_id.asc&limit=500&offset="+offset);
         if(!Array.isArray(rows)||rows.length>500)throw Error("legacy_yt0_occupancy_unverified");
         for(const other of rows){if(other.airtable_record_id===id)continue;const t=ms(other.scheduled_post_date);
           if(!Number.isFinite(t))throw Error("legacy_yt0_invalid_occupancy");occupied.push(t);
           if(maeScheduleLaneKey("YouTube",other.platform_output_type)===key)lane.push(t);}
         if(rows.length<500){complete=true;break;}
       }
       if(!complete||!Array.isArray(occupied_reservations))throw Error("legacy_yt0_occupancy_incomplete");
       for(const other of occupied_reservations){if(other.platform_output_record_id===id)continue;const t=ms(other.scheduled_iso);
         if(!Number.isFinite(t))throw Error("legacy_yt0_ledger_occupancy_invalid");occupied.push(t);
         if(maeScheduleLaneKey("YouTube",other.output_type)===key)lane.push(t);}
       const pick=maeScheduleNextSlot({timeZone:x.tz,now:new Date(at),horizonDays,laneOccupiedMs:lane,platformOccupiedMs:occupied,leadMs:HISTORICAL_MAE_RECOVERY_LEAD_MS});
       if(!pick.ok||ms(pick.iso)<=at+HISTORICAL_MAE_RECOVERY_LEAD_MS||token?.platform_output_record_id!==id||
         token.owner_operation_id!==op(x)||reservation_id!==scheduleReservationId(id,op(x))||!Number.isSafeInteger(fencing_generation)||fencing_generation<1)
         throw Error("legacy_yt0_reservation_unverified");
       pending={version:"3096-historical-mae-v1",state:"pending_commit",authorization_comment:"7264651050",
         output_record_id:id,profile_record_id:x.profile,platform:"YouTube",output_type:"YouTube Short",
         original_scheduled_at:x.slot,original_approval_at:x.approval,qualification_run:"46588787325",qualification_commit:"761d3755619a865cde2d09a409651cc2e0b43aa8",
         planned_at:new Date(at).toISOString(),scheduled_for:pick.iso,time_zone:x.tz,historical_nonpublication_proved:false,
         reservation_id,owner_operation_id:op(x),fencing_generation};
       return {action:"move",previousIso:original.scheduled_post_date,selectedIso:pick.iso};
     },
     write:async(_plan,{signal})=>{if(await fence())throw Error("legacy_yt0_provider_fence_appeared");await cas(entry,"reserve",pending,signal);return true;},
     verify:async()=>{const v=await read(),s=legacyYt0Entry(v,now());if(!s.ok||s.state!=="pending_commit"||!historicalSame(s.receipt,pending)||await fence())
       throw Error("legacy_yt0_pending_readback_unverified");return v.row.scheduled_post_date;}
   });
   if(!result?.atomic_schedule||result.already_committed||!pending||!result.commit||
      result.reservation_id!==pending.reservation_id||result.fencing_generation!==pending.fencing_generation)
     throw Error("legacy_yt0_atomic_commit_unverified");
   return finish();
 });}finally{await release(owner);}
}
