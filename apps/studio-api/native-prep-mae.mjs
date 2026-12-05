// Exact nine approved native prep packages. No provider call, no new approval.
import {ownerReviewed10711Valid} from "./owner-reviewed-media-3096.mjs";
import {NATIVE_PREP_SCOPE} from "./native-prep-mae-manifest.mjs";
import {inspectNativeGalleryPublicationPackage} from "./native-gallery-package-guard.mjs";
import {factorySupabaseReservationRows} from "./factory-supabase-approval.mjs";
import {factoryBatchLock,factoryBatchUnlock} from "./factory-approval-queue.mjs";
import {withOutputApprovalLock} from "./output-approval-lease.mjs";
import {runAtomicScheduleTransaction} from "./schedule-reservation-transaction.mjs";
import {scheduleReservationLaneEnabled,readScheduleReservationLane,scheduleReservationId} from "./schedule-reservation-authority.mjs";
import {supabaseRest} from "./supabase-pipeline-reads.mjs";
import {maeScheduleNextSlot,maeScheduleLaneKey,MAE_SCHEDULE_GAP_MS} from "./mae-schedule.mjs";
import {HISTORICAL_MAE_RECOVERY_LEAD_MS,HISTORICAL_RECEIPT,historicalEvidence,historicalLedgerMatches,historicalSame} from "./historical-backlog-mae.mjs";

export {NATIVE_PREP_SCOPE};
export const NATIVE_PREP_PENDING="Studio_3096_Native_Prep_MAE_Pending_v1";
const proofKey="Studio_3096_Native_Original_Ratio_Proof_v1";
const scope=new Map(NATIVE_PREP_SCOPE.map(x=>[x.rid,x]));
const checkedAt=x=>Date.parse(x.checked_at||"2026-12-01T04:42:01.0002965Z");
const run=x=>x.qualification_run||"46577399068",commit=x=>x.qualification_commit||"b45986a158172918bd28d5f81b52b988c4d1ab35";
const reviewedKey="Studio_3096_10711_Owner_Reviewed_Slide_v1";
const reviewedProof=(r,x)=>({original_approval_at:x.approval,original_scheduled_at:x.slot,checked_at:x.checked_at,technical:{sha256:x.hashes,owner_reviewed_repair:r.error_messages[reviewedKey]}});
const ms=v=>Date.parse(String(v??""));
const same=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const present=v=>v!=null&&v!==false&&!["","null","{}","[]"].includes(typeof v==="object"?JSON.stringify(v):String(v).trim());
const skip=(x,reason)=>({status:"deferred",output:x?.n??null,reason});
const bad=reason=>({ok:false,reason});
const op=x=>"native-prep-mae-3096:"+x.rid+":"+x.hashes[0];
export function nativePrepEntry(entry,nowMs=Date.now()){
 const r=entry?.row,x=scope.get(r?.airtable_record_id),b=r?.error_messages,m=b?.[proofKey],s=b?.[NATIVE_PREP_PENDING];
 if(!x||!r||!b||entry.record?.id!==x.rid||r.id!==x.id||r.output_number!==x.n||
    entry.profileId!==x.profile||entry.profileUuid!==x.uuid||entry.profileTimeZone!==x.tz||
    r.content_item_airtable_id!==x.item||r.content_profile_id!==x.uuid||r.platform!==x.platform||
    r.platform_output_type!==x.type||r.aspect_ratio!=="4:5"||r.selected_assets?.aspect_ratio!=="4:5"||
    r.selected_clip_count!==x.count||r.image_count!==x.count||r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||
    r.publish_status!=="Ready to Schedule"||r.render_status!=="Native Photo Route"||r.publish_method!=="Automated"||
    r.auto_publish_enabled!==true||r.publish_retry_eligible!==false||r.do_not_publish!==false||r.test_run_id||
    r.publish_hold_reason||r.published_at||r.platform_post_url||present(r.platform_publish_response)||present(r.platform_publish_response_text)||
    b[HISTORICAL_RECEIPT]||b.Studio_3096_Historical_Qualification||b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
    b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||b.Studio_Render_Review_Hold_Active||b.Manual_Fallback_Required||
    (x.reviewed?!ownerReviewed10711Valid(r,reviewedProof(r,x))||b.IG_Carousel_Parent_Status!=="Not Created"||b.IG_Carousel_Last_Completed_Stage!=="None":
    m?.media_run!=="46574455620"||m.renewed_media_run!=="46577399068"||m.owner_run!=="46574455639"||m.record_id!==x.rid||!historicalSame(m.sha256,x.hashes)||m.selected_count!==x.count||m.historical_nonpublication_proved!==false||m.retry_authorized!==false)||
    b.Review_Decision_At!==x.approval||b.Studio_Publish_Dispatch_Note!==x.note||
    String(b.Publish_Attempt_Count)!==x.attempts||String(b.Studio_Publish_Dispatch_Count)!==x.dispatch_count||
    (x.platform==="Facebook"?(r.fb_publish_status!=="Ready for Assets"||r.fb_resolved_publish_mode!=="Multi-Photo Collage"||r.assets_ready_count!==x.count):
      (r.ig_carousel_status!=="Ready for Asset Prep"||r.ig_carousel_child_count!==x.count||r.ig_carousel_children_ready_count!==0))||
    ["Publish_Locked_By","Publish_Locked_At","Platform_Post_ID","Platform_Media_ID","Manual_Published_URL","IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID","FB_Photo_ID","FB_Post_ID","Replace_Transaction_ID","Replace_Fingerprint"].some(k=>present(b[k]))||
    Object.keys(b).some(k=>k.endsWith("Response_JSON")&&present(b[k])))
  return bad("native_prep_scope_or_revision_changed");
 if(!s){
   if(!same(r.scheduled_post_date,x.slot)||
      (x.secondary==null?r.studio_scheduled_at!=null:!same(r.studio_scheduled_at,x.secondary))||
      !Number.isFinite(nowMs)||nowMs<checkedAt(x)||nowMs-checkedAt(x)>86400000||ms(x.slot)>=nowMs)
     return bad("native_prep_original_slot_or_proof_changed");
   return {ok:true,state:"bound",scope:x};
 }
 if(s.version!=="3096-historical-mae-v1"||s.state!=="pending_commit"||s.output_record_id!==x.rid||
    s.profile_record_id!==x.profile||s.platform!==x.platform||s.output_type!==x.type||
    s.authorization_comment!=="7264651050"||s.qualification_run!==run(x)||
    s.qualification_commit!==commit(x)||
    s.historical_nonpublication_proved!==false||s.original_approval_at!==x.approval||!same(s.original_scheduled_at,x.slot)||
    s.owner_operation_id!==op(x)||s.reservation_id!==scheduleReservationId(x.rid,op(x))||
    !Number.isSafeInteger(s.fencing_generation)||s.fencing_generation<1||s.time_zone!==x.tz||
    !Number.isFinite(ms(s.planned_at))||ms(s.planned_at)<checkedAt(x)||ms(s.planned_at)>nowMs||
    ms(s.scheduled_for)<=ms(s.planned_at)+HISTORICAL_MAE_RECOVERY_LEAD_MS||
    !same(r.scheduled_post_date,s.scheduled_for)||!same(r.studio_scheduled_at,s.scheduled_for))
  return bad("native_prep_pending_commit_changed");
 return {ok:true,state:"pending_commit",scope:x,receipt:s};
}
export function nativePrepLaneAvailable(entry,lane){
 const x=scope.get(entry?.row?.airtable_record_id);
 return !!x&&lane?.ok===true&&lane.schema==="studio.schedule-reservation-lane.1"&&!lane.bypass&&!lane.quarantine&&
  !lane.lock?.owner_operation_id&&(!lane.active_reservation||lane.active_reservation.committed===true)&&
  lane.lane?.content_profile_id===x.profile&&lane.lane?.platform===x.platform.toLowerCase()&&
  !lane.recent_reservations?.some(r=>r.platform_output_record_id===x.rid);
}
export async function recoverNativePrepMae(env,id,{horizonDays,now=Date.now}={},deps={}){
 const x=scope.get(id);if(!x)return skip(x,"native_prep_outside_scope");
 const bucket=env.STUDIO_MEDIA,rest=deps.rest||((q,o)=>supabaseRest(env,q,o));
 const read=deps.read|| (async()=> (await factorySupabaseReservationRows(env,[id])).get(id));
 const readLane=deps.readLane||(()=>readScheduleReservationLane(env,{content_profile_id:x.profile,platform:x.platform}));
 const claim=deps.claim||((owner)=>factoryBatchLock(bucket,x.profile,owner,now()));
 const release=deps.release||((owner)=>factoryBatchUnlock(bucket,x.profile,owner));
 const lock=deps.lock||(fn=>withOutputApprovalLock(bucket,id,fn,{owner:"native-prep-"+crypto.randomUUID()}));
 const fence=deps.fence||(()=>bucket.get("studio/state/initial-publish-fence/v1/"+id+".json"));
 const packageReady=deps.packageReady|| (async entry=>{
   const slides=await rest("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([x.n]))+"&select=airtable_record_id,current_order,deleted_from_carousel,fields&order=current_order.asc,airtable_record_id.asc&limit=12");
   return inspectNativeGalleryPublicationPackage(entry.row,slides).eligible&&Array.isArray(slides)&&slides.length===x.count&&
     slides.every(s=>!Object.keys(s.fields||{}).some(k=>/^(IG_.*Container_ID|FB_Photo_ID|Platform_Media_ID)$/.test(k)&&present(s.fields[k])||k.endsWith("Response_JSON")&&present(s.fields[k])));
 });
 const atomic=deps.atomic||((args,cbs)=>runAtomicScheduleTransaction(env,args,cbs,{maxWaitMs:2000}));
 if(!Number.isInteger(horizonDays)||horizonDays<1||horizonDays>90||
    !(deps.enabled?deps.enabled():scheduleReservationLaneEnabled(env,x.profile,x.platform)))
   return skip(x,"native_prep_atomic_lane_unavailable");
 const owner="native-prep-"+crypto.randomUUID();
 if(!await claim(owner))return skip(x,"native_prep_profile_busy");
 const cas=async(entry,phase,receipt,signal)=>{
   const rows=await rest("rpc/studio_3096_native_prep_mae_cas",{method:"POST",signal,
     body:{p_id:entry.row.id,p_expected_updated_at:entry.row.updated_at,p_expected_bag:entry.row.error_messages,p_phase:phase,p_receipt:receipt},
     headers:{Prefer:"return=representation"}});
   if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==x.id)throw Error("native_prep_cas_unverified");
 };
 try{return await lock(async()=>{
   let entry=await read(),g=nativePrepEntry(entry,now());
   if(!g.ok)return skip(x,g.reason);
   if(await fence()||!await packageReady(entry))return skip(x,"native_prep_provider_or_package_unverified");
   const finish=async()=>{
     const latest=await read(),s=nativePrepEntry(latest,now());
     if(!s.ok||s.state!=="pending_commit"||await fence()||!await packageReady(latest))return skip(x,"native_prep_pending_state_changed");
     if(ms(s.receipt.scheduled_for)<=now()+30*60000||!historicalLedgerMatches(latest,await readLane(),s.receipt))
       return skip(x,"native_prep_durable_commit_unverified");
     if(await fence())return skip(x,"native_prep_provider_fence_present");
     const committed={...s.receipt,state:"committed"};
     await cas(latest,"finalize",committed);
     const v=await read(),b=v?.row?.error_messages||{},old=latest.row.error_messages;
     if(!historicalEvidence(v,now(),{committed:true}).ok||v.row.auto_publish_enabled!==true||
        v.row.publish_retry_eligible!==true||b[NATIVE_PREP_PENDING]!=null||
        !historicalSame(b[HISTORICAL_RECEIPT],committed)||
        !historicalSame(b.Publish_Attempt_Count,old.Publish_Attempt_Count)||!historicalSame(b.Studio_Publish_Dispatch_Count,old.Studio_Publish_Dispatch_Count)||
        !historicalSame(b.Review_Decision_At,old.Review_Decision_At)||
        !historicalLedgerMatches(v,await readLane(),committed)||await fence())throw Error("native_prep_final_readback_unverified");
     return {status:"rescheduled",output:x.n,id,rescheduled:true,scheduled_for:committed.scheduled_for,committed_count:1};
   };
   if(g.state==="pending_commit")return finish();
   if(!nativePrepLaneAvailable(entry,await readLane()))return skip(x,"native_prep_lane_busy");
   const original=entry.row;let pending;
   const result=await atomic({content_profile_id:x.profile,platform:x.platform,output_type:x.type,
     platform_output_record_id:id,content_item_id:x.item,owner_operation_id:op(x)},{
     legacy:async()=>{throw Error("native_prep_atomic_required");},
     plan:async({token,occupied_reservations=[],reservation_id,fencing_generation})=>{
       entry=await read();g=nativePrepEntry(entry,now());
       if(!g.ok||g.state!=="bound"||!historicalSame(entry.row,original)||await fence()||!await packageReady(entry))
         throw Error("native_prep_original_changed");
       const at=now(),occupied=[],lane=[],key=maeScheduleLaneKey(x.platform,x.type);
       let complete=false;
       for(let offset=0;offset<3000;offset+=500){
         const rows=await rest("platform_outputs?content_profile_id=eq."+encodeURIComponent(x.uuid)+
           "&platform=eq."+encodeURIComponent(x.platform)+"&scheduled_post_date=gte."+encodeURIComponent(new Date(at-MAE_SCHEDULE_GAP_MS).toISOString())+
           "&scheduled_post_date=lt."+encodeURIComponent(new Date(at+(horizonDays+2)*86400000).toISOString())+
           "&select=airtable_record_id,platform_output_type,scheduled_post_date&order=scheduled_post_date.asc,airtable_record_id.asc&limit=500&offset="+offset);
         if(!Array.isArray(rows)||rows.length>500)throw Error("native_prep_occupancy_unverified");
         for(const other of rows){if(other.airtable_record_id===id)continue;const t=ms(other.scheduled_post_date);
           if(!Number.isFinite(t))throw Error("native_prep_invalid_occupancy");occupied.push(t);
           if(maeScheduleLaneKey(x.platform,other.platform_output_type)===key)lane.push(t);}
         if(rows.length<500){complete=true;break;}
       }
       if(!complete||!Array.isArray(occupied_reservations))throw Error("native_prep_occupancy_incomplete");
       for(const other of occupied_reservations){if(other.platform_output_record_id===id)continue;const t=ms(other.scheduled_iso);
         if(!Number.isFinite(t))throw Error("native_prep_ledger_occupancy_invalid");occupied.push(t);
         if(maeScheduleLaneKey(x.platform,other.output_type)===key)lane.push(t);}
       const pick=maeScheduleNextSlot({timeZone:x.tz,now:new Date(at),horizonDays,laneOccupiedMs:lane,platformOccupiedMs:occupied,leadMs:HISTORICAL_MAE_RECOVERY_LEAD_MS});
       if(!pick.ok||ms(pick.iso)<=at+HISTORICAL_MAE_RECOVERY_LEAD_MS||token?.platform_output_record_id!==id||
         token.owner_operation_id!==op(x)||reservation_id!==scheduleReservationId(id,op(x))||!Number.isSafeInteger(fencing_generation)||fencing_generation<1)
         throw Error("native_prep_reservation_unverified");
       pending={version:"3096-historical-mae-v1",state:"pending_commit",authorization_comment:"7264651050",
         output_record_id:id,profile_record_id:x.profile,platform:x.platform,output_type:x.type,
         original_scheduled_at:x.slot,original_approval_at:x.approval,qualification_run:run(x),qualification_commit:commit(x),
         planned_at:new Date(at).toISOString(),scheduled_for:pick.iso,time_zone:x.tz,historical_nonpublication_proved:false,
         reservation_id,owner_operation_id:op(x),fencing_generation};
       return {action:"move",previousIso:original.scheduled_post_date,selectedIso:pick.iso};
     },
     write:async(_plan,{signal})=>{if(await fence()||!await packageReady(entry))throw Error("native_prep_provider_or_package_changed");await cas(entry,"reserve",pending,signal);return true;},
     verify:async()=>{const v=await read(),s=nativePrepEntry(v,now());if(!s.ok||s.state!=="pending_commit"||!historicalSame(s.receipt,pending)||await fence())
       throw Error("native_prep_pending_readback_unverified");return v.row.scheduled_post_date;}
   });
   if(!result?.atomic_schedule||result.already_committed||!pending||!result.commit||
      result.reservation_id!==pending.reservation_id||result.fencing_generation!==pending.fencing_generation)
     throw Error("native_prep_atomic_commit_unverified");
   return finish();
 });}finally{await release(owner);}
}
