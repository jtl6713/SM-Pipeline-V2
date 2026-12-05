// Exact five original NYC carousel AP1C HTTP401 failures. No provider call, no new approval.
import {IG401_FIVE_SCOPE} from "./ig401-five-mae-manifest.mjs";
import {inspectNativeGalleryPublicationPackage} from "./native-gallery-package-guard.mjs";
import {factorySupabaseReservationRows} from "./factory-supabase-approval.mjs";
import {factoryBatchLock,factoryBatchUnlock} from "./factory-approval-queue.mjs";
import {withOutputApprovalLock} from "./output-approval-lease.mjs";
import {runAtomicScheduleTransaction} from "./schedule-reservation-transaction.mjs";
import {scheduleReservationLaneEnabled,readScheduleReservationLane,scheduleReservationId} from "./schedule-reservation-authority.mjs";
import {supabaseRest} from "./supabase-pipeline-reads.mjs";
import {maeScheduleNextSlot,maeScheduleLaneKey,MAE_SCHEDULE_GAP_MS} from "./mae-schedule.mjs";
import {HISTORICAL_MAE_RECOVERY_LEAD_MS,HISTORICAL_RECEIPT,historicalEvidence,historicalLedgerMatches,historicalSame} from "./historical-backlog-mae.mjs";

export {IG401_FIVE_SCOPE};
export const IG401_FIVE_PENDING="Studio_3096_IG401_Five_MAE_Pending_v1";
// Historical owner inventory 44884608568: no caption candidate, not nonpublication proof. Current owner GET 46659952097; exact original media 46659079159. Live fence rechecked under lock.
const proofKey="Studio_3096_Legacy_Approved_Gallery_Provenance_v1";
const scope=new Map(IG401_FIVE_SCOPE.map(x=>[x.rid,x]));
const checkedAt=Date.parse("2026-12-01T14:05:55.252546Z");
const ms=v=>Date.parse(String(v??""));
const same=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const present=v=>v!=null&&v!==false&&!["","null","{}","[]"].includes(typeof v==="object"?JSON.stringify(v):String(v).trim());
const skip=(x,reason)=>({status:"deferred",output:x?.n??null,reason});
const bad=reason=>({ok:false,reason});
const op=x=>"ig401-five-mae-3096:"+x.rid+":"+x.hashes[0];
export function ig401FiveEntry(entry,nowMs=Date.now()){
 const r=entry?.row,x=scope.get(r?.airtable_record_id),b=r?.error_messages,m=b?.[proofKey],s=b?.[IG401_FIVE_PENDING];
 if(!x||!r||!b||entry.record?.id!==x.rid||r.id!==x.id||r.output_number!==x.n||
    entry.profileId!==x.profile||entry.profileUuid!==x.uuid||entry.profileTimeZone!==x.tz||
    r.content_item_airtable_id!==x.item||r.content_profile_id!==x.uuid||r.platform!==x.platform||
    r.platform_output_type!==x.type||r.aspect_ratio!=="4:5"||r.selected_assets?.aspect_ratio!=="4:5"||
    r.selected_clip_count!==x.count||r.image_count!==x.count||r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||
    r.publish_status!=="Ready to Publish"||r.render_status!=="Native Photo Route"||r.publish_method!=="Automated"||
    r.auto_publish_enabled!==false||r.publish_retry_eligible!==false||r.do_not_publish!==false||r.test_run_id||
    r.publish_hold_reason||r.published_at||r.platform_post_url||present(r.platform_publish_response)||present(r.platform_publish_response_text)||
    b[HISTORICAL_RECEIPT]||b.Studio_3096_Historical_Qualification||b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
    b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||b.Studio_Render_Review_Hold_Active||b.Manual_Fallback_Required||
    m?.audit_run!=="46659079159"||m.publication_authorized!==false||m.original_approval_at!==x.approval||m.slide_count!==x.count||
    b.Studio_Overdue_Provider_Readonly_Reconciled_20261121?.exact_owner_audit_run!==44884608568||
    b.Studio_Overdue_Provider_Readonly_Reconciled_20261121?.saved_publication_receipt!==false||
    b.Review_Decision_At!==x.approval||b.Studio_Publish_Dispatch_Note!==x.note||
    String(b.Publish_Attempt_Count)!==x.attempts||String(b.Studio_Publish_Dispatch_Count)!==x.dispatch_count||
    r.ig_carousel_status!=="Assets Ready"||b.IG_Carousel_Error_Stage!=="AP1C Child Creation"||
    !String(b.IG_Carousel_Error_Message||"").includes("HTTP 401")||b.Publish_Locked_At!==x.lock_at||
    ["Publish_Locked_By","Platform_Post_ID","Platform_Media_ID","Manual_Published_URL","IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID","FB_Photo_ID","FB_Post_ID","Replace_Transaction_ID","Replace_Fingerprint"].some(k=>present(b[k]))||
    Object.keys(b).some(k=>k.endsWith("Response_JSON")&&present(b[k])))
  return bad("ig401_five_scope_or_revision_changed");
 if(!s){
   if(!same(r.scheduled_post_date,x.slot)||
      (x.secondary==null?r.studio_scheduled_at!=null:!same(r.studio_scheduled_at,x.secondary))||
      !Number.isFinite(nowMs)||nowMs<checkedAt||nowMs-checkedAt>86400000||ms(x.slot)>=nowMs)
     return bad("ig401_five_original_slot_or_proof_changed");
   return {ok:true,state:"bound",scope:x};
 }
 if(s.version!=="3096-historical-mae-v1"||s.state!=="pending_commit"||s.output_record_id!==x.rid||
    s.profile_record_id!==x.profile||s.platform!==x.platform||s.output_type!==x.type||
    s.authorization_comment!=="7264651050"||s.qualification_run!=="46659079159"||
    s.qualification_commit!=="49d1676b335fe80b48390ed8c73414a0094fc084"||
    s.historical_nonpublication_proved!==false||s.original_approval_at!==x.approval||!same(s.original_scheduled_at,x.slot)||
    s.owner_operation_id!==op(x)||s.reservation_id!==scheduleReservationId(x.rid,op(x))||
    !Number.isSafeInteger(s.fencing_generation)||s.fencing_generation<1||s.time_zone!==x.tz||
    !Number.isFinite(ms(s.planned_at))||ms(s.planned_at)<checkedAt||ms(s.planned_at)>nowMs||
    ms(s.scheduled_for)<=ms(s.planned_at)+HISTORICAL_MAE_RECOVERY_LEAD_MS||
    !same(r.scheduled_post_date,s.scheduled_for)||!same(r.studio_scheduled_at,s.scheduled_for))
  return bad("ig401_five_pending_commit_changed");
 return {ok:true,state:"pending_commit",scope:x,receipt:s};
}
export function ig401FiveLaneAvailable(entry,lane){
 const x=scope.get(entry?.row?.airtable_record_id);
 return !!x&&lane?.ok===true&&lane.schema==="studio.schedule-reservation-lane.1"&&!lane.bypass&&!lane.quarantine&&
  !lane.lock?.owner_operation_id&&(!lane.active_reservation||lane.active_reservation.committed===true)&&
  lane.lane?.content_profile_id===x.profile&&lane.lane?.platform===x.platform.toLowerCase()&&
  !lane.recent_reservations?.some(r=>r.platform_output_record_id===x.rid);
}
export async function recoverIg401FiveMae(env,id,{horizonDays,now=Date.now}={},deps={}){
 const x=scope.get(id);if(!x)return skip(x,"ig401_five_outside_scope");
 const bucket=env.STUDIO_MEDIA,rest=deps.rest||((q,o)=>supabaseRest(env,q,o));
 const read=deps.read|| (async()=> (await factorySupabaseReservationRows(env,[id])).get(id));
 const readLane=deps.readLane||(()=>readScheduleReservationLane(env,{content_profile_id:x.profile,platform:x.platform}));
 const claim=deps.claim||((owner)=>factoryBatchLock(bucket,x.profile,owner,now()));
 const release=deps.release||((owner)=>factoryBatchUnlock(bucket,x.profile,owner));
 const lock=deps.lock||(fn=>withOutputApprovalLock(bucket,id,fn,{owner:"ig401-five-"+crypto.randomUUID()}));
 const fence=deps.fence||(()=>bucket.get("studio/state/initial-publish-fence/v1/"+id+".json"));
 const packageReady=deps.packageReady|| (async entry=>{
   const slides=await rest("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([x.n]))+"&select=airtable_record_id,current_order,deleted_from_carousel,ig_child_container_id,fields&order=current_order.asc,airtable_record_id.asc&limit=12");
   if(!inspectNativeGalleryPublicationPackage(entry.row,slides).eligible||slides.length!==x.count)return false;
   for(let i=0;i<slides.length;i++){const s=slides[i],f=s.fields||{},v=x.slides[i],p=f.Studio_3096_Legacy_Approved_Gallery_Provenance_v1;
     if(s.airtable_record_id!==v.id||present(s.ig_child_container_id)||present(f.IG_Child_Container_ID)||
       f.IG_Public_Asset_Status!=="Ready"||f.IG_Public_Asset_URL!==f["Final Image URL"]||
       f["Google Drive File ID"]!==v.drive||f.Asset_Family_Key!==v.family||p?.approved_public_sha256!==v.sha256)return false;
     if(i===0){let failure;try{failure=JSON.parse(f.IG_Child_Container_Response_JSON);}catch{return false;}
       if(failure?.error?.code!==190||failure?.error?.type!=="OAuthException"||failure.id||f.IG_Child_Container_Status!=="Retry Pending")return false;}
     else if(present(f.IG_Child_Container_Response_JSON))return false;
     if(["IG_Carousel_Child_Container_ID","FB_Photo_ID","Platform_Media_ID"].some(k=>present(f[k])))return false;
   }
   const assets=await rest("media_assets?airtable_record_id=in.("+x.slides.map(v=>v.family).join(",")+")&select=airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,metadata&limit=5");
   return Array.isArray(assets)&&assets.length===x.count&&x.slides.every(v=>assets.some(a=>a.airtable_record_id===v.family&&a.google_drive_file_id===v.drive&&a.active===true&&a.do_not_use===false&&a.asset_status==="Available"&&a.metadata?.rights_status==="Owned"&&a.metadata?.content_profile_airtable_id===x.profile));
 });
 const atomic=deps.atomic||((args,cbs)=>runAtomicScheduleTransaction(env,args,cbs,{maxWaitMs:2000}));
 if(!Number.isInteger(horizonDays)||horizonDays<1||horizonDays>90||
    !(deps.enabled?deps.enabled():scheduleReservationLaneEnabled(env,x.profile,x.platform)))
   return skip(x,"ig401_five_atomic_lane_unavailable");
 const owner="ig401-five-"+crypto.randomUUID();
 if(!await claim(owner))return skip(x,"ig401_five_profile_busy");
 const cas=async(entry,phase,receipt,signal)=>{
   const rows=await rest("rpc/studio_3096_ig401_five_mae_cas",{method:"POST",signal,
     body:{p_id:entry.row.id,p_expected_updated_at:entry.row.updated_at,p_expected_bag:entry.row.error_messages,p_phase:phase,p_receipt:receipt},
     headers:{Prefer:"return=representation"}});
   if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==x.id)throw Error("ig401_five_cas_unverified");
 };
 try{return await lock(async()=>{
   let entry=await read(),g=ig401FiveEntry(entry,now());
   if(!g.ok)return skip(x,g.reason);
   if(await fence()||!await packageReady(entry))return skip(x,"ig401_five_provider_or_package_unverified");
   const finish=async()=>{
     const latest=await read(),s=ig401FiveEntry(latest,now());
     if(!s.ok||s.state!=="pending_commit"||await fence()||!await packageReady(latest))return skip(x,"ig401_five_pending_state_changed");
     if(ms(s.receipt.scheduled_for)<=now()+30*60000||!historicalLedgerMatches(latest,await readLane(),s.receipt))
       return skip(x,"ig401_five_durable_commit_unverified");
     if(await fence())return skip(x,"ig401_five_provider_fence_present");
     const committed={...s.receipt,state:"committed"};
     await cas(latest,"finalize",committed);
     const v=await read(),b=v?.row?.error_messages||{},old=latest.row.error_messages;
     if(!historicalEvidence(v,now(),{committed:true}).ok||v.row.auto_publish_enabled!==true||
        v.row.publish_retry_eligible!==true||b[IG401_FIVE_PENDING]!=null||
        !historicalSame(b[HISTORICAL_RECEIPT],committed)||
        !historicalSame(b.Publish_Attempt_Count,old.Publish_Attempt_Count)||!historicalSame(b.Studio_Publish_Dispatch_Count,old.Studio_Publish_Dispatch_Count)||
        !historicalSame(b.Review_Decision_At,old.Review_Decision_At)||b.Publish_Locked_At!=null||b.Studio_3096_IG401_Archived_Attempt_v1?.original_bag?.Publish_Locked_At!==x.lock_at||
        !historicalLedgerMatches(v,await readLane(),committed)||await fence())throw Error("ig401_five_final_readback_unverified");
     return {status:"rescheduled",output:x.n,id,rescheduled:true,scheduled_for:committed.scheduled_for,committed_count:1};
   };
   if(g.state==="pending_commit")return finish();
   if(!ig401FiveLaneAvailable(entry,await readLane()))return skip(x,"ig401_five_lane_busy");
   const original=entry.row;let pending;
   const result=await atomic({content_profile_id:x.profile,platform:x.platform,output_type:x.type,
     platform_output_record_id:id,content_item_id:x.item,owner_operation_id:op(x)},{
     legacy:async()=>{throw Error("ig401_five_atomic_required");},
     plan:async({token,occupied_reservations=[],reservation_id,fencing_generation})=>{
       entry=await read();g=ig401FiveEntry(entry,now());
       if(!g.ok||g.state!=="bound"||!historicalSame(entry.row,original)||await fence()||!await packageReady(entry))
         throw Error("ig401_five_original_changed");
       const at=now(),occupied=[],lane=[],key=maeScheduleLaneKey(x.platform,x.type);
       let complete=false;
       for(let offset=0;offset<3000;offset+=500){
         const rows=await rest("platform_outputs?content_profile_id=eq."+encodeURIComponent(x.uuid)+
           "&platform=eq."+encodeURIComponent(x.platform)+"&scheduled_post_date=gte."+encodeURIComponent(new Date(at-MAE_SCHEDULE_GAP_MS).toISOString())+
           "&scheduled_post_date=lt."+encodeURIComponent(new Date(at+(horizonDays+2)*86400000).toISOString())+
           "&select=airtable_record_id,platform_output_type,scheduled_post_date&order=scheduled_post_date.asc,airtable_record_id.asc&limit=500&offset="+offset);
         if(!Array.isArray(rows)||rows.length>500)throw Error("ig401_five_occupancy_unverified");
         for(const other of rows){if(other.airtable_record_id===id)continue;const t=ms(other.scheduled_post_date);
           if(!Number.isFinite(t))throw Error("ig401_five_invalid_occupancy");occupied.push(t);
           if(maeScheduleLaneKey(x.platform,other.platform_output_type)===key)lane.push(t);}
         if(rows.length<500){complete=true;break;}
       }
       if(!complete||!Array.isArray(occupied_reservations))throw Error("ig401_five_occupancy_incomplete");
       for(const other of occupied_reservations){if(other.platform_output_record_id===id)continue;const t=ms(other.scheduled_iso);
         if(!Number.isFinite(t))throw Error("ig401_five_ledger_occupancy_invalid");occupied.push(t);
         if(maeScheduleLaneKey(x.platform,other.output_type)===key)lane.push(t);}
       const pick=maeScheduleNextSlot({timeZone:x.tz,now:new Date(at),horizonDays,laneOccupiedMs:lane,platformOccupiedMs:occupied,leadMs:HISTORICAL_MAE_RECOVERY_LEAD_MS});
       if(!pick.ok||ms(pick.iso)<=at+HISTORICAL_MAE_RECOVERY_LEAD_MS||token?.platform_output_record_id!==id||
         token.owner_operation_id!==op(x)||reservation_id!==scheduleReservationId(id,op(x))||!Number.isSafeInteger(fencing_generation)||fencing_generation<1)
         throw Error("ig401_five_reservation_unverified");
       pending={version:"3096-historical-mae-v1",state:"pending_commit",authorization_comment:"7264651050",
         output_record_id:id,profile_record_id:x.profile,platform:x.platform,output_type:x.type,
         original_scheduled_at:x.slot,original_approval_at:x.approval,qualification_run:"46659079159",qualification_commit:"49d1676b335fe80b48390ed8c73414a0094fc084",
         planned_at:new Date(at).toISOString(),scheduled_for:pick.iso,time_zone:x.tz,historical_nonpublication_proved:false,
         reservation_id,owner_operation_id:op(x),fencing_generation};
       return {action:"move",previousIso:original.scheduled_post_date,selectedIso:pick.iso};
     },
     write:async(_plan,{signal})=>{if(await fence()||!await packageReady(entry))throw Error("ig401_five_provider_or_package_changed");await cas(entry,"reserve",pending,signal);return true;},
     verify:async()=>{const v=await read(),s=ig401FiveEntry(v,now());if(!s.ok||s.state!=="pending_commit"||!historicalSame(s.receipt,pending)||await fence())
       throw Error("ig401_five_pending_readback_unverified");return v.row.scheduled_post_date;}
   });
   if(!result?.atomic_schedule||result.already_committed||!pending||!result.commit||
      result.reservation_id!==pending.reservation_id||result.fencing_generation!==pending.fencing_generation)
     throw Error("ig401_five_atomic_commit_unverified");
   return finish();
 });}finally{await release(owner);}
}
