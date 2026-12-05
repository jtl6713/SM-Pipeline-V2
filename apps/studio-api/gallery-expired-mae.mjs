// Exact previously approved expired native galleries; never send provider requests.
import {GALLERY_EXPIRED_SCOPE} from "./gallery-expired-mae-manifest.mjs";
import {inspectNativeGalleryPublicationPackage} from "./native-gallery-package-guard.mjs";
import {factorySupabaseReservationRows} from "./factory-supabase-approval.mjs";
import {factoryBatchLock,factoryBatchUnlock} from "./factory-approval-queue.mjs";
import {withOutputApprovalLock} from "./output-approval-lease.mjs";
import {runAtomicScheduleTransaction} from "./schedule-reservation-transaction.mjs";
import {scheduleReservationLaneEnabled,readScheduleReservationLane,scheduleReservationId,reconcileScheduleReservation,SCHEDULE_RESERVATION_AMBIGUOUS_SETTLE_MS} from "./schedule-reservation-authority.mjs";
import {supabaseRest} from "./supabase-pipeline-reads.mjs";
import {maeScheduleNextSlot,maeScheduleLaneKey,maeScheduleConflicts,MAE_SCHEDULE_GAP_MS} from "./mae-schedule.mjs";
import {HISTORICAL_MAE_RECOVERY_LEAD_MS,HISTORICAL_RECEIPT,historicalEvidence,historicalLedgerMatches,historicalSame} from "./historical-backlog-mae.mjs";

export {GALLERY_EXPIRED_SCOPE};
export const GALLERY_EXPIRED_PENDING="Studio_3096_Gallery_Expired_MAE_Pending_v1";
// Protected immutable R2 evidence renewed 2026-12-05; all 42 original
// approved JPEG associations matched SHA256 and predated Factory approval.
// Renewed again when live Chicago 11129/11130 still deferred after Worker
// 0.10.1100 — the 24h proof window must cover the next MAE ticks.
export const GALLERY_EXPIRED_CHECKED_AT="2026-12-05T17:40:00.000Z";
const archiveKey="Studio_3096_Gallery_Expired_Archived_v1";
const clipList=x=>x.slides.map((v,i)=>({order:i+1,url:v.url,googleDriveFileId:v.drive,mediaAssetRecordId:v.family,aspect_ratio:"4:5",source:"legacy_approved_slide_reconstruction"}));
const scope=new Map(GALLERY_EXPIRED_SCOPE.map(x=>[x.rid,x]));
const checkedAt=Date.parse(GALLERY_EXPIRED_CHECKED_AT);
const ms=v=>Date.parse(String(v??""));
const same=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const present=v=>v!=null&&v!==false&&!["","null","{}","[]"].includes(typeof v==="object"?JSON.stringify(v):String(v).trim());
const skip=(x,reason)=>({status:"deferred",output:x?.n??null,reason});
const bad=reason=>({ok:false,reason});
const op=x=>"expired-gallery-mae-3096:"+x.rid+":"+x.hashes[0];
export function galleryExpiredEntry(entry,nowMs=Date.now()){
 const r=entry?.row,x=scope.get(r?.airtable_record_id),b=r?.error_messages,s=b?.[GALLERY_EXPIRED_PENDING];
 if(!x||!r||!b||entry.record?.id!==x.rid||r.id!==x.id||r.output_number!==x.n||
    entry.profileId!==x.profile||entry.profileUuid!==x.uuid||entry.profileTimeZone!==x.tz||
    r.content_item_airtable_id!==x.item||r.content_profile_id!==x.uuid||r.platform!==x.platform||
    r.platform_output_type!==x.type||r.studio_output_type!==x.studio_type||(r.fb_image_publish_mode??null)!==x.fb_mode||(r.fb_resolved_publish_mode??null)!==x.fb_resolved||r.aspect_ratio!=="4:5"||(x.reconstruct?(r.selected_assets!=null||r.render_clip_list!=null):r.selected_assets?.aspect_ratio!=="4:5")||
    r.selected_clip_count!==x.count||r.image_count!==x.count||r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||
    r.publish_status!==x.publish_status||r.render_status!=="Native Photo Route"||r.publish_method!=="Automated"||
    r.auto_publish_enabled!==(s?false:x.auto)||r.publish_retry_eligible!==(s?false:x.retry)||r.do_not_publish!==false||r.test_run_id||
    r.publish_hold_reason||r.published_at||r.platform_post_url||present(r.platform_publish_response)||present(r.platform_publish_response_text)||
    (!!b[HISTORICAL_RECEIPT])!==x.old_historical||(!!b.Studio_3096_Historical_Qualification)!==x.old_historical||b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
    b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||b.Studio_Render_Review_Hold_Active||b.Manual_Fallback_Required||
    b[archiveKey]||b.Review_Decision_At!==x.approval||(b.Studio_Publish_Dispatch_Note??null)!==x.note||
    (b.Publish_Attempt_Count==null?null:String(b.Publish_Attempt_Count))!==x.attempts||(b.Studio_Publish_Dispatch_Count==null?null:String(b.Studio_Publish_Dispatch_Count))!==x.dispatch_count||
    (r.ig_carousel_status??null)!==x.stage||(r.fb_publish_status??null)!==x.fb_stage||
    (b.IG_Carousel_Parent_Container_ID??null)!==x.parent||
    ["Publish_Locked_By","Publish_Locked_At","Platform_Post_ID","Platform_Media_ID","Manual_Published_URL","IG_Carousel_Published_Media_ID","FB_Photo_ID","FB_Post_ID","Replace_Transaction_ID","Replace_Fingerprint"].some(k=>present(b[k]))||
    Object.keys(b).some(k=>k.endsWith("Response_JSON")&&!(k==="IG_Carousel_Parent_Response_JSON"&&x.parent)&&present(b[k])))
  return bad("gallery_expired_scope_or_revision_changed");
 if(!s){
   if(!same(r.scheduled_post_date,x.slot)||
      (x.secondary==null?r.studio_scheduled_at!=null:!same(r.studio_scheduled_at,x.secondary))||
      !Number.isFinite(nowMs)||nowMs<checkedAt||nowMs-checkedAt>86400000||ms(x.slot)>=nowMs)
     return bad("gallery_expired_original_slot_or_proof_changed");
   return {ok:true,state:"bound",scope:x};
 }
 if(s.version!=="3096-historical-mae-v1"||s.state!=="pending_commit"||s.output_record_id!==x.rid||
    s.profile_record_id!==x.profile||s.platform!==x.platform||s.output_type!==x.type||
    s.authorization_comment!=="7264651050"||s.qualification_run!==x.run||
    s.qualification_commit!==x.commit||
    (s.prior_reservation===null?(x.old_historical||!!x.prior_type):(!s.prior_reservation||(x.prior_type&&s.prior_reservation.prior_output_type!==x.prior_type)||s.prior_reservation.scheduled_iso!==x.slot||!Number.isSafeInteger(s.prior_reservation.fencing_generation)||s.prior_reservation.fencing_generation>=s.fencing_generation))||s.historical_nonpublication_proved!==false||s.original_approval_at!==x.approval||!same(s.original_scheduled_at,x.slot)||
    s.owner_operation_id!==op(x)||s.reservation_id!==scheduleReservationId(x.rid,op(x))||
    !Number.isSafeInteger(s.fencing_generation)||s.fencing_generation<1||s.time_zone!==x.tz||
    !Number.isFinite(ms(s.planned_at))||ms(s.planned_at)<checkedAt||ms(s.planned_at)>nowMs||
    ms(s.scheduled_for)<=ms(s.planned_at)+HISTORICAL_MAE_RECOVERY_LEAD_MS||
    !same(r.scheduled_post_date,s.scheduled_for)||!same(r.studio_scheduled_at,s.scheduled_for))
  return bad("gallery_expired_pending_commit_changed");
 return {ok:true,state:"pending_commit",scope:x,receipt:s};
}
// Exact interrupted gallery-unreserved moves observed by protected audit
// 47473176370/job145711038835. No external schedule or provider mutation.
const CHICAGO_INTERRUPTED=new Map([
 ["recbzkRN1wyWoBjOn",{generation:7755,priorGeneration:7690,priorId:"recbzkRN1wyWoBjOn::schedule:recbzkRN1wyWoBjOn:2026-11-30T09:31:00+00:00->immediate",selected:"2026-12-08T09:31:00.000Z"}],
 ["recpycdsTXLBTD5s6",{generation:128,priorGeneration:115,priorId:"recpycdsTXLBTD5s6::schedule:recpycdsTXLBTD5s6:2026-12-01T04:06:00+00:00->immediate",selected:"2026-12-29T04:25:00.000Z"}]
]);
const interruptedOp=x=>"gallery-unreserved:"+x.rid;
const recoveryOp=x=>"gallery-unreserved-reconcile-3096:"+x.rid;
function chicagoPriorMatches(x,lane){
 const z=CHICAGO_INTERRUPTED.get(x.rid),hits=lane?.recent_reservations?.filter(p=>p.platform_output_record_id===x.rid);
 return !!z&&Array.isArray(hits)&&hits.length===1&&hits[0].reservation_id===z.priorId&&hits[0].fencing_generation===z.priorGeneration&&hits[0].output_type===x.prior_type&&(!hits[0].content_item_id||hits[0].content_item_id===x.item)&&same(hits[0].scheduled_iso,x.slot)&&Number.isFinite(ms(hits[0].committed_timestamp));
}
export function chicagoGalleryQuarantineProbe(entry,lane,at){
 const g=galleryExpiredEntry(entry,at),x=g.scope,z=CHICAGO_INTERRUPTED.get(x?.rid);
 if(!g.ok||g.state!=="bound"||!z||!Array.isArray(lane?.recent_reservations)||!chicagoPriorMatches(x,lane))return null;
 const a=lane.active_reservation,l=lane.lock,q=lane.quarantine,id=scheduleReservationId(x.rid,interruptedOp(x)),gen=l?.fencing_generation;
 if(lane.ok!==true||lane.bypass||lane.schema!=="studio.schedule-reservation-lane.1"||lane.lane?.content_profile_id!==x.profile||lane.lane?.platform!==x.platform.toLowerCase()||
    l?.state!=="Recovery Required"||a?.state!=="Recovery Required"||!q||l.reservation_id!==id||a.reservation_id!==id||q.reservation_id!==id||
    l.platform_output_record_id!==x.rid||a.platform_output_record_id!==x.rid||a.content_profile_id!==x.profile||a.platform!==x.platform.toLowerCase()||![x.type,x.prior_type].includes(a.output_type)||a.content_item_id!==x.item||
    !Number.isSafeInteger(gen)||a.fencing_generation!==gen||q.fencing_generation!==gen||
    (l.owner_operation_id===interruptedOp(x)?gen<z.generation||l.lease_expired!==true:l.owner_operation_id!==recoveryOp(x)||gen<=z.generation||a.recovery_probe?.observation!=="not_committed"||!same(a.recovery_probe?.authoritative_iso,x.slot))||
    a.action!=="move"||a.committed!==false||l.external_commit_possible!==true||!same(a.previous_iso,x.slot)||!same(a.selected_iso,z.selected)||
    !Number.isFinite(ms(a.commit_started_timestamp))||at-ms(a.commit_started_timestamp)<SCHEDULE_RESERVATION_AMBIGUOUS_SETTLE_MS)return null;
 return {content_profile_id:x.profile,platform:x.platform,recovery_operation_id:recoveryOp(x),observation:"not_committed",authoritative_iso:x.slot,expected_reservation_id:id,expected_fencing_generation:gen,expected_platform_output_record_id:x.rid};
}
function chicagoReconciledMove(x,lane){
 const a=lane?.active_reservation,l=lane?.lock,z=CHICAGO_INTERRUPTED.get(x.rid);
 // After a successful reconcile the lock is Released; some status projections
 // clear active.owner_operation_id while preserving Reconciled identity.
 // Live Facebook 11130 kept authoritative_iso only on recovery_probe after
 // reconcile; accept that probe (or previous_iso) when it still matches the slot.
 // content_item_id may be omitted from some status projections; the exact
 // interrupted reservation id + prior ledger still bind the Content Item.
 const authoritative=a?.authoritative_iso||a?.recovery_probe?.authoritative_iso||a?.previous_iso;
 return !!z&&chicagoPriorMatches(x,lane)&&!lane.quarantine&&l?.state==="Released"&&!l.owner_operation_id&&l.external_commit_possible===false&&
    a?.state==="Reconciled"&&a.committed===false&&a.reservation_id===scheduleReservationId(x.rid,interruptedOp(x))&&
    (a.owner_operation_id===recoveryOp(x)||a.owner_operation_id==null)&&
    a.fencing_generation===l.fencing_generation&&a.fencing_generation>z.generation&&a.platform_output_record_id===x.rid&&
    (!a.content_item_id||a.content_item_id===x.item)&&same(authoritative,x.slot)&&same(a.previous_iso,x.slot)&&same(a.selected_iso,z.selected);
}
export async function reconcileChicagoGalleryQuarantine(env,id,{now=Date.now}={},deps={}){
 const x=scope.get(id);if(!x||!CHICAGO_INTERRUPTED.has(id))return skip(x,"chicago_gallery_outside_scope");
 const bucket=env.STUDIO_MEDIA,read=deps.read|| (async()=> (await factorySupabaseReservationRows(env,[id])).get(id));
 const lane=deps.readLane||(()=>readScheduleReservationLane(env,{content_profile_id:x.profile,platform:x.platform}));
 const fence=deps.fence||(()=>bucket.get("studio/state/initial-publish-fence/v1/"+id+".json"));
 const claim=deps.claim||((owner)=>factoryBatchLock(bucket,x.profile,owner,now()));
 const release=deps.release||((owner)=>factoryBatchUnlock(bucket,x.profile,owner));
 const lock=deps.lock||(fn=>withOutputApprovalLock(bucket,id,fn,{owner:"chicago-gallery-reconcile-"+crypto.randomUUID()}));
 const reconcile=deps.reconcile||(args=>reconcileScheduleReservation(env,args));
 if(!(deps.enabled?deps.enabled():scheduleReservationLaneEnabled(env,x.profile,x.platform)))return skip(x,"chicago_gallery_lane_disabled");
 const owner="chicago-gallery-reconcile-"+crypto.randomUUID();
 if(!await claim(owner))return skip(x,"chicago_gallery_profile_busy");
 try{return await lock(async()=>{
   const before=await read(),status=await lane(),probe=chicagoGalleryQuarantineProbe(before,status,now());
   if(!probe||await fence())return skip(x,"chicago_gallery_quarantine_unverified");
   const after=await read();
   if(!historicalSame(after?.row,before.row)||!chicagoGalleryQuarantineProbe(after,status,now())||await fence())return skip(x,"chicago_gallery_revision_changed");
   let result;try{result=await reconcile(probe);}catch(e){if(e?.code==="recovery_still_ambiguous")return {status:"reconciliation_probe_recorded",output:x.n};throw e;}
   const latest=await read(),ls=await lane();
   if(result?.reconciled!==true||result.committed!==false||result.reservation?.reservation_id!==probe.expected_reservation_id||!historicalSame(latest?.row,before.row)||!chicagoReconciledMove(x,ls)||await fence())throw Error("chicago_gallery_reconciliation_readback_unverified");
   return {status:"reservation_reconciled_not_committed",output:x.n};
 });}finally{await release(owner);}
}
export function galleryExpiredPrior(entry,lane){
 const x=scope.get(entry?.row?.airtable_record_id);
 if(!x||lane?.ok!==true||lane.schema!=="studio.schedule-reservation-lane.1"||lane.bypass||lane.quarantine||lane.lock?.owner_operation_id||lane.lane?.content_profile_id!==x.profile||lane.lane?.platform!==x.platform.toLowerCase()||!Array.isArray(lane.recent_reservations))return null;
 const hits=lane.recent_reservations.filter(r=>r.platform_output_record_id===x.rid),p=hits[0];
 if(hits.length!==1||p.output_type!==(x.prior_type??x.type)||(p.content_item_id&&p.content_item_id!==x.item)||p.scheduled_iso!==x.slot||!Number.isSafeInteger(p.fencing_generation)||p.fencing_generation<1||!p.reservation_id?.startsWith(x.rid+"::")||!Number.isFinite(ms(p.committed_timestamp))||
 (lane.active_reservation?.platform_output_record_id===x.rid&&(lane.active_reservation.committed!==true||lane.active_reservation.reservation_id!==p.reservation_id)&&!chicagoReconciledMove(x,lane)))return null;
 const old=entry.row.error_messages?.[HISTORICAL_RECEIPT];
 if(x.old_historical&&(!old||old.state!=="committed"||old.reservation_id!==p.reservation_id||old.fencing_generation!==p.fencing_generation||!same(old.scheduled_for,p.scheduled_iso)))return null;
 return {reservation_id:p.reservation_id,fencing_generation:p.fencing_generation,scheduled_iso:p.scheduled_iso,committed_timestamp:p.committed_timestamp,...(x.prior_type?{prior_output_type:x.prior_type}:{})};
}
// The authority's _release deliberately keeps reservation_id on the cleared
// lock. _status returns that historical reservation object, even though the
// lane has no owner. Only the exact terminal, unrelated, committed release
// shape is idle evidence. Never ignore a live, ambiguous, target-specific,
// mismatched, or uncommitted reservation; atomic acquisition rechecks absence.
function galleryReleasedUnrelated(x,lane){
 const lock=lane?.lock,r=lane?.active_reservation;
 return !!(r&&lock&&lock.owner_operation_id===null&&lock.platform_output_record_id===null&&
   lock.state==="Released"&&lock.external_commit_possible===false&&lock.lease_expired===true&&
   r.committed===true&&r.state==="Released"&&r.content_profile_id===x.profile&&
   r.platform===x.platform.toLowerCase()&&typeof r.platform_output_record_id==="string"&&
   /^rec[A-Za-z0-9]{14}$/.test(r.platform_output_record_id)&&r.platform_output_record_id!==x.rid&&
   typeof r.reservation_id==="string"&&r.reservation_id.startsWith(r.platform_output_record_id+"::")&&
   r.reservation_id===lock.reservation_id&&Number.isSafeInteger(r.fencing_generation)&&
   r.fencing_generation>0&&r.fencing_generation===lock.fencing_generation);
}
// A genuinely absent prior is distinct from a mismatched or unverified booking.
export function galleryExpiredBooking(entry,lane){
 const prior=galleryExpiredPrior(entry,lane);if(prior)return {ok:true,prior};
 const x=scope.get(entry?.row?.airtable_record_id);
 if(!x||x.old_historical||x.prior_type||lane?.ok!==true||lane.schema!=="studio.schedule-reservation-lane.1"||
    lane.bypass||lane.quarantine||lane.lock?.owner_operation_id||(lane.active_reservation&&!galleryReleasedUnrelated(x,lane))||
    lane.lane?.content_profile_id!==x.profile||lane.lane?.platform!==x.platform.toLowerCase()||
    !Array.isArray(lane.recent_reservations)||lane.recent_reservations.some(r=>r.platform_output_record_id===x.rid))return {ok:false};
 return {ok:true,prior:null};
}
export function galleryExpiredLaneAvailable(entry,lane){return galleryExpiredBooking(entry,lane).ok;}
export async function verifyExpiredGalleryBytes(x,fetcher=fetch,{bucket}={}){
 const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
 for(const v of x.slides){
   const key=String(v.url||"").replace(/^https:\/\/media\.chicagoshining\.com\//,"");
   if(bucket&&key&&key!==v.url){
     try{
       const obj=await bucket.get(key);
       if(obj){
         const bytes=await obj.arrayBuffer();
         // Exact R2 hit short-circuits HTTP. A stale/wrong object must not fail
         // closed — public media URLs remain the byte proof for these galleries
         // (live Chicago 11129/11130 shared repair JPEGs).
         if(bytes.byteLength>=100&&bytes.byteLength<=12*1024*1024&&await digest(bytes)===v.sha256)continue;
       }
     }catch{/* fall through to public HTTP verification */}
   }
   // Keep the deadline through body consumption. The Worker runtime may not
   // expose AbortSignal.timeout even when AbortController is available.
   const controller=new AbortController();
   const timer=setTimeout(()=>controller.abort(),12000);
   try{
     // Workers reject redirect:"error" unless fetch_redirect_error is enabled.
   // Manual mode still proves the public JPEG without following a bounce.
   const r=await fetcher(v.url,{redirect:"manual",signal:controller.signal,headers:{"User-Agent":"Mozilla/5.0 ChicagoShiningGalleryProof/1.0","Accept":"image/jpeg"}});
     if(controller.signal.aborted||!r.ok||r.redirected||r.type==="opaqueredirect"||(r.status>=300&&r.status<400)||
        String(r.headers.get("content-type")||"").split(";")[0].trim().toLowerCase()!=="image/jpeg")return false;
     const bytes=await r.arrayBuffer();
     // Prefer Content-Length when present, but Cloudflare/R2 public fetches
     // sometimes omit it (Number(null)===0). Exact SHA-256 remains the proof.
     const rawLength=r.headers.get("content-length");
     const declared=rawLength==null||rawLength===""?NaN:Number(rawLength);
     if(Number.isFinite(declared)&&(declared<100||declared>12*1024*1024||bytes.byteLength!==declared))return false;
     if(controller.signal.aborted||bytes.byteLength<100||bytes.byteLength>12*1024*1024)return false;
     if(controller.signal.aborted||await digest(bytes)!==v.sha256)return false;
   }finally{clearTimeout(timer);}
 }
 return true;
}
export async function recoverGalleryExpiredMae(env,id,{horizonDays,now=Date.now}={},deps={}){
 const x=scope.get(id);if(!x)return skip(x,"gallery_expired_outside_scope");
 const bucket=env.STUDIO_MEDIA,rest=deps.rest||((q,o)=>supabaseRest(env,q,o));
 const read=deps.read|| (async()=> (await factorySupabaseReservationRows(env,[id])).get(id));
 const readLane=deps.readLane||(()=>readScheduleReservationLane(env,{content_profile_id:x.profile,platform:x.platform}));
 const claim=deps.claim||((owner)=>factoryBatchLock(bucket,x.profile,owner,now()));
 const release=deps.release||((owner)=>factoryBatchUnlock(bucket,x.profile,owner));
 const lock=deps.lock||(fn=>withOutputApprovalLock(bucket,id,fn,{owner:"gallery-expired-"+crypto.randomUUID()}));
 const fence=deps.fence||(()=>bucket.get("studio/state/initial-publish-fence/v1/"+id+".json"));
 const packageReady=deps.packageReady|| (async entry=>{
   const slides=await rest("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([x.n]))+"&select=airtable_record_id,current_order,deleted_from_carousel,ig_child_container_id,fields&order=current_order.asc,airtable_record_id.asc&limit=12");
   if(!Array.isArray(slides)||slides.length!==x.count)return false;
   const projected=x.reconstruct?{...entry.row,selected_assets:{selected_clips:clipList(x)},render_clip_list:clipList(x)}:entry.row;
   const staged=x.reconstruct?slides.map((s,i)=>({...s,fields:{...s.fields,"Google Drive File ID":x.slides[i].drive,Asset_Family_Key:x.slides[i].family}})):slides;
   if(!inspectNativeGalleryPublicationPackage(projected,staged).eligible)return false;
   for(let i=0;i<slides.length;i++){const s=slides[i],f=s.fields||{},v=x.slides[i];
     if(s.airtable_record_id!==v.id||(s.ig_child_container_id??null)!==v.child||(f.IG_Child_Container_ID??null)!==v.child||
        f["Final Image URL"]!==clipList(x)[i].url||["IG_Carousel_Child_Container_ID","FB_Photo_ID","Platform_Media_ID"].some(k=>present(f[k])))return false;
     if(x.reconstruct){
       if(present(f["Google Drive File ID"])||present(f.Asset_Family_Key)||!String(f.Asset_4x5_File_URL||"").startsWith("https://drive.google.com/file/d/"+v.drive+"/view")||
          Object.keys(f).some(k=>/^(IG_Child_Container_|FB_Photo_)/.test(k)&&present(f[k])))return false;
     }else if(f["Google Drive File ID"]!==v.drive||f.Asset_Family_Key!==v.family)return false;
   }
   const assets=await rest("media_assets?airtable_record_id=in.("+x.slides.map(v=>v.family).join(",")+")&select=airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,metadata&limit=10");
   return Array.isArray(assets)&&assets.length===x.count&&x.slides.every(v=>assets.some(a=>a.airtable_record_id===v.family&&a.google_drive_file_id===v.drive&&a.active===true&&a.do_not_use===false&&a.asset_status==="Available"&&a.metadata?.rights_status==="Owned"&&a.metadata?.content_profile_airtable_id===x.profile));
 });
 const verifyBytes=deps.verifyBytes||(()=>verifyExpiredGalleryBytes(x,fetch,{bucket}));
 const atomic=deps.atomic||((args,cbs)=>runAtomicScheduleTransaction(env,args,cbs,{maxWaitMs:2000}));
 if(!Number.isInteger(horizonDays)||horizonDays<1||horizonDays>90||
    !(deps.enabled?deps.enabled():scheduleReservationLaneEnabled(env,x.profile,x.platform)))
   return skip(x,"gallery_expired_atomic_lane_unavailable");
 const owner="gallery-expired-"+crypto.randomUUID();
 if(!await claim(owner))return skip(x,"gallery_expired_profile_busy");
 const cas=async(entry,phase,receipt,signal)=>{
   const rows=await rest("rpc/studio_3096_gallery_expired_mae_cas",{method:"POST",signal,
     body:{p_id:entry.row.id,p_expected_updated_at:entry.row.updated_at,p_expected_bag:entry.row.error_messages,p_phase:phase,p_receipt:receipt},
     headers:{Prefer:"return=representation"}});
   if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==x.id)throw Error("gallery_expired_cas_unverified");
 };
 try{return await lock(async()=>{
   let entry=await read(),g=galleryExpiredEntry(entry,now());
   if(!g.ok)return skip(x,g.reason);
   let packageOk=false,bytesOk=false;
   try{packageOk=await packageReady(entry);}catch{packageOk=false;}
   try{bytesOk=await verifyBytes();}catch{bytesOk=false;}
   if(await fence()||!packageOk||!bytesOk)return skip(x,"gallery_expired_provider_or_package_unverified");
   const finish=async()=>{
     const latest=await read(),s=galleryExpiredEntry(latest,now());
     if(!s.ok||s.state!=="pending_commit"||await fence()||!await packageReady(latest))return skip(x,"gallery_expired_pending_state_changed");
     if(ms(s.receipt.scheduled_for)<=now()+30*60000||!historicalLedgerMatches(latest,await readLane(),s.receipt))
       return skip(x,"gallery_expired_durable_commit_unverified");
     if(await fence())return skip(x,"gallery_expired_provider_fence_present");
     const committed={...s.receipt,state:"committed"};
     await cas(latest,"finalize",committed);
     const v=await read(),b=v?.row?.error_messages||{},old=latest.row.error_messages;
     const finalSlides=await rest("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([x.n]))+"&select=airtable_record_id,current_order,deleted_from_carousel,ig_child_container_id,fields&order=current_order.asc,airtable_record_id.asc&limit=12");
     if(!inspectNativeGalleryPublicationPackage(v?.row,finalSlides).eligible||finalSlides.length!==x.count||finalSlides.some((z,i)=>z.airtable_record_id!==x.slides[i].id||present(z.ig_child_container_id)||present(z.fields?.IG_Child_Container_ID)))throw Error("gallery_expired_final_package_unverified");
     if(!historicalEvidence(v,now(),{committed:true}).ok||v.row.auto_publish_enabled!==true||
        v.row.publish_retry_eligible!==true||b[GALLERY_EXPIRED_PENDING]!=null||
        !historicalSame(b[HISTORICAL_RECEIPT],committed)||
        !historicalSame(b.Publish_Attempt_Count,old.Publish_Attempt_Count)||!historicalSame(b.Studio_Publish_Dispatch_Count,old.Studio_Publish_Dispatch_Count)||
        !historicalSame(b.Review_Decision_At,old.Review_Decision_At)||!historicalSame(b[archiveKey]?.original_bag,Object.fromEntries(Object.entries(old).filter(([k])=>k!==GALLERY_EXPIRED_PENDING)))||
        !historicalLedgerMatches(v,await readLane(),committed)||await fence())throw Error("gallery_expired_final_readback_unverified");
     return {status:"rescheduled",output:x.n,id,rescheduled:true,scheduled_for:committed.scheduled_for,committed_count:1};
   };
   if(g.state==="pending_commit")return finish();
   const booking=galleryExpiredBooking(entry,await readLane());if(!booking.ok)return skip(x,"gallery_expired_prior_ledger_unverified");
   const prior=booking.prior;
   const original=entry.row;let pending;
   const result=await atomic({content_profile_id:x.profile,platform:x.platform,output_type:x.type,
     platform_output_record_id:id,content_item_id:x.item,owner_operation_id:op(x),expired_gallery_prior_reservation:prior},{
     legacy:async()=>{throw Error("gallery_expired_atomic_required");},
     plan:async({token,occupied_reservations=[],reservation_id,fencing_generation,expired_gallery_prior_verified})=>{
       entry=await read();g=galleryExpiredEntry(entry,now());
       if(expired_gallery_prior_verified!==true||!g.ok||g.state!=="bound"||!historicalSame(entry.row,original)||await fence()||!await packageReady(entry))
         throw Error("gallery_expired_original_changed");
       const at=now(),occupied=[],lane=[],key=maeScheduleLaneKey(x.platform,x.type);
       let complete=false;
       for(let offset=0;offset<3000;offset+=500){
         const rows=await rest("platform_outputs?content_profile_id=eq."+encodeURIComponent(x.uuid)+
           "&platform=eq."+encodeURIComponent(x.platform)+"&scheduled_post_date=gte."+encodeURIComponent(new Date(at-MAE_SCHEDULE_GAP_MS).toISOString())+
           "&scheduled_post_date=lt."+encodeURIComponent(new Date(at+(horizonDays+2)*86400000).toISOString())+
           "&select=airtable_record_id,platform_output_type,scheduled_post_date&order=scheduled_post_date.asc,airtable_record_id.asc&limit=500&offset="+offset);
         if(!Array.isArray(rows)||rows.length>500)throw Error("gallery_expired_occupancy_unverified");
         for(const other of rows){if(other.airtable_record_id===id)continue;const t=ms(other.scheduled_post_date);
           if(!Number.isFinite(t))throw Error("gallery_expired_invalid_occupancy");occupied.push(t);
           if(maeScheduleLaneKey(x.platform,other.platform_output_type)===key)lane.push(t);}
         if(rows.length<500){complete=true;break;}
       }
       if(!complete||!Array.isArray(occupied_reservations))throw Error("gallery_expired_occupancy_incomplete");
       for(const other of occupied_reservations){if(other.platform_output_record_id===id)continue;const t=ms(other.scheduled_iso);
         if(!Number.isFinite(t))throw Error("gallery_expired_ledger_occupancy_invalid");occupied.push(t);
         if(maeScheduleLaneKey(x.platform,other.output_type)===key)lane.push(t);}
       // Reuse the already-selected future iso from a released Reconciled move
       // (live 11130 → 2026-12-29) instead of searching MAE again.
       const live=await readLane(),active=live?.active_reservation;
       const reconciledIso=chicagoReconciledMove(x,live)&&Number.isFinite(ms(active?.selected_iso))&&ms(active.selected_iso)>at+HISTORICAL_MAE_RECOVERY_LEAD_MS&&
         !maeScheduleConflicts(ms(active.selected_iso),lane)&&!maeScheduleConflicts(ms(active.selected_iso),occupied)
         ?active.selected_iso:null;
       const pick=reconciledIso?{ok:true,iso:reconciledIso}:maeScheduleNextSlot({timeZone:x.tz,now:new Date(at),horizonDays,laneOccupiedMs:lane,platformOccupiedMs:occupied,leadMs:HISTORICAL_MAE_RECOVERY_LEAD_MS});
       if(!pick.ok||ms(pick.iso)<=at+HISTORICAL_MAE_RECOVERY_LEAD_MS||token?.platform_output_record_id!==id||
         token.owner_operation_id!==op(x)||reservation_id!==scheduleReservationId(id,op(x))||!Number.isSafeInteger(fencing_generation)||fencing_generation<1)
         throw Error("gallery_expired_reservation_unverified");
       pending={version:"3096-historical-mae-v1",state:"pending_commit",authorization_comment:"7264651050",
         output_record_id:id,profile_record_id:x.profile,platform:x.platform,output_type:x.type,
         original_scheduled_at:x.slot,original_approval_at:x.approval,qualification_run:x.run,qualification_commit:x.commit,prior_reservation:prior,
         planned_at:new Date(at).toISOString(),scheduled_for:pick.iso,time_zone:x.tz,historical_nonpublication_proved:false,
         reservation_id,owner_operation_id:op(x),fencing_generation};
       // Always move from the immutable scope slot, not a Supabase wall-clock
       // projection that may stringify with a space offset.
       return {action:"move",previousIso:x.slot,selectedIso:pick.iso};
     },
     write:async(_plan,{signal})=>{if(await fence()||!await packageReady(entry))throw Error("gallery_expired_provider_or_package_changed");await cas(entry,"reserve",pending,signal);return true;},
     verify:async()=>{const v=await read(),s=galleryExpiredEntry(v,now());if(!s.ok||s.state!=="pending_commit"||!historicalSame(s.receipt,pending)||await fence())
       throw Error("gallery_expired_pending_readback_unverified");return v.row.scheduled_post_date;}
   });
   if(result?.already_committed===true){
     // A prior DO commit without Supabase finalize must resume finish only.
     entry=await read();g=galleryExpiredEntry(entry,now());
     if(g.ok&&g.state==="pending_commit")return finish();
     throw Error("gallery_expired_already_committed_without_pending");
   }
   if(!result?.atomic_schedule||!pending||!result.commit||
      result.reservation_id!==pending.reservation_id||result.fencing_generation!==pending.fencing_generation)
     throw Error("gallery_expired_atomic_commit_unverified");
   return finish();
 });}finally{await release(owner);}
}

/** Each immutable candidate independently proves eligibility. A single failed
 * canonical read must not suppress another exact approved gallery. No writes. */
export async function selectExpiredGalleryCandidates({at,read,readLane,laneEnabled,fence,checked}){
 const candidates=[],reasons=[];
 let entries=null;
 try{entries=await read(GALLERY_EXPIRED_SCOPE.map(x=>x.rid));}catch{/* independently retry exact reads */}
 for(const x of GALLERY_EXPIRED_SCOPE){
   let reason="gallery_expired_selected";
   try{
     const entry=entries?.get(x.rid)??(await read([x.rid])).get(x.rid);
     const g=galleryExpiredEntry(entry,at);
     if(!g.ok)reason=g.reason;
     else if(!laneEnabled(x.profile,x.platform))reason="gallery_expired_lane_disabled";
     else if(await fence(x.rid))reason="gallery_expired_initial_fence";
     else{
       const lane=await readLane({content_profile_id:x.profile,platform:x.platform});
       if(g.state==="pending_commit"){
         if(ms(g.receipt.scheduled_for)<=at+30*60000||!historicalLedgerMatches(entry,lane,g.receipt))
           reason="gallery_expired_pending_ledger_unverified";
         else candidates.push({x,g});
       }else if(!galleryExpiredLaneAvailable(entry,lane))reason="gallery_expired_prior_or_lane_unverified";
       else if(await checked(x.rid))reason="gallery_expired_checked_this_hour";
       else candidates.push({x,g});
     }
   }catch{reason="gallery_expired_exact_read_unavailable";}
   reasons.push({output:x.n,reason});
 }
 candidates.sort((a,b)=>Number(b.g.state==="pending_commit")-Number(a.g.state==="pending_commit"));
 return {candidates,reasons};
}
/** Only known prewrite returns can permit a different output to proceed.
 * Never continue after a pending/ambiguous transaction, thrown error, or
 * unverified commit. Each next output reacquires its own existing leases. */
export function expiredGalleryPrewriteDeferral(g,out){
 return g?.state==="bound"&&out?.status==="deferred"&&[
  "gallery_expired_atomic_lane_unavailable","gallery_expired_profile_busy",
  "gallery_expired_scope_or_revision_changed","gallery_expired_original_slot_or_proof_changed",
  "gallery_expired_provider_or_package_unverified","gallery_expired_prior_ledger_unverified"
 ].includes(out.reason);
}
