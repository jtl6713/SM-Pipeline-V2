// Production fanout must not acquire a publishing lane to write null clocks.
// Reuse only an exact, untouched, held autonomous seed; never mutate or
// reconcile the reservation ledger here. Publication remains separately fenced.
import { safeUnapprovedSeed } from "./selected-photo-fanout-review.mjs";
const rec=x=>/^rec[A-Za-z0-9]{14}$/.test(String(x||""));
const uuid=x=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(x||""));
const one=rows=>Array.isArray(rows)&&rows.length===1?rows[0]:null;
const parse=x=>{try{return typeof x==="string"?JSON.parse(x):x;}catch{return null;}};
const blank=x=>x==null||x==="";
const fail=reason=>({ok:false,reason});
const eqTime=(a,b)=>Number.isFinite(Date.parse(a))&&Date.parse(a)===Date.parse(b);
const exactRef=(xs,id)=>Array.isArray(xs)&&xs.length===1&&xs[0]===id;
const query=(table,id,select="*")=>table+"?airtable_record_id=eq."+encodeURIComponent(id)+"&select="+select+"&limit=2";
const hold="Recovery fanout requires separate safety verification before publishing.";

function clipIdentity(clips,render=false){
 if(!Array.isArray(clips)||!clips.length)return null;
 const rows=clips.map(c=>{
  const asset=render?(c.mediaAssetRecordId||c.media_asset_record_id):c.media_asset_record_id;
  const url=String(c.url||c.src||"");
  if(!rec(asset)||!/^https:\/\//.test(url)||!Number.isFinite(Number(c.order))||
    !Number.isFinite(Number(c.durationFrames))||Number(c.durationFrames)<=0)return null;
  return [asset,url,Number(c.order),Number(c.startFrame||0),Number(c.durationFrames)];
 });
 return rows.every(Boolean)?JSON.stringify(rows):null;
}
function sourceMatches(row,seed,t){
 const actual=parse(row.selected_assets), planned=parse(seed.Selected_Assets_JSON);
 const actualRender=parse(row.render_clip_list), plannedRender=parse(seed.Render_Clip_List_JSON);
 for(const x of [actual,planned]){
  if(!x||x.authority!=="studio_owner_uploaded_exact_source"||x.selection_status!=="Selected"||
    x.validation_status!=="Valid"||x.production_request_record_id!==t.request||
    x.production_request_output_record_id!==t.destination||x.platform!==t.platform||x.output_type!==t.type)return false;
 }
 const a=clipIdentity(actual.selected_clips),b=clipIdentity(planned.selected_clips);
 const c=clipIdentity(actualRender,true),d=clipIdentity(plannedRender,true);
 return !!a&&!!c&&a===b&&c===d&&actual.aspect_ratio===planned.aspect_ratio;
}
function reservationRefusal(lane,t){
 // Preserve the original acceptance predicate, but persist actionable,
 // bounded reason codes instead of conflating independent safety checks.
 if(lane?.ok!==true||lane.schema!=="studio.schedule-reservation-lane.1")return "lane_status_unverified";
 if(lane.lane?.content_profile_id!==t.profile||lane.lane?.platform!==String(t.platform||"").trim().toLowerCase())return "lane_identity_unverified";
 if(!Array.isArray(lane.recent_reservations)||!Array.isArray(lane.waiters))return "lane_ledger_unverified";
 if((lane.lock?.owner_operation_id||lane.quarantine)&&
    (!lane.active_reservation?.platform_output_record_id||
      (lane.lock?.platform_output_record_id&&lane.lock.platform_output_record_id!==lane.active_reservation.platform_output_record_id)))return "lane_active_owner_unverified";
 // Waiting records are non-owning acquisition-refusal telemetry, not booked
 // occupancy. The authority creates them only on a denied acquire, prunes
 // them after 30 minutes, and never automatically grants them ownership.
 // The caller is already inside the exact output approval lock and only
 // repairs the typed backlink of the untouched, held, unscheduled seed.
 // Never clear a waiter or bypass the actual scheduling authority.
 if([lane.lock,lane.active_reservation,...lane.recent_reservations]
   .some(x=>x?.platform_output_record_id===t.output))return "exact_reservation_present";
 const exactWaiters=lane.waiters.filter(x=>x?.platform_output_record_id===t.output);
 for(const w of exactWaiters){
   const first=Date.parse(w.first_waiting_timestamp),last=Date.parse(w.last_waiting_timestamp);
   if(w.state!=="Waiting"||typeof w.owner_operation_id!=="string"||!w.owner_operation_id.trim()||
      typeof w.reservation_id!=="string"||!w.reservation_id.trim()||
      !Number.isFinite(first)||!Number.isFinite(last)||first>last||
      !Number.isSafeInteger(w.attempt_count)||w.attempt_count<1||
      [lane.lock,lane.active_reservation,lane.quarantine,...lane.recent_reservations]
       .some(x=>x&&(x.reservation_id===w.reservation_id||x.owner_operation_id===w.owner_operation_id)))
     return "exact_waiter_identity_unverified";
 }
 return null;
}
export async function verifyExistingAutonomousHeldSeed(t,seed,{read,readLane,readFence}){
 if(![t.request,t.destination,t.parent,t.output,t.profile].every(rec)||!t.platform||!t.type)return fail("identity");
 try{
  const [request,parent,dest,row,profile]=await Promise.all([
   read(query("production_requests",t.request,"id,airtable_record_id,request_status,production_notes,publish_status")),
   read(query("content_items",t.parent,"id,airtable_record_id,production_request_id,content_profile_id")),
   read(query("production_request_outputs",t.destination,"id,airtable_record_id,production_request_id,content_item_id,platform_output_id,platform,output_type,enabled")),
   read(query("platform_outputs",t.output)),
   read(query("content_profiles",t.profile,"id,airtable_record_id"))
  ]).then(xs=>xs.map(one));
  if(![request,parent,dest,row,profile].every(x=>x&&uuid(x.id))||
    request.airtable_record_id!==t.request||parent.airtable_record_id!==t.parent||dest.airtable_record_id!==t.destination||
    row.airtable_record_id!==t.output||profile.airtable_record_id!==t.profile||
    request.request_status!=="Submitted"||!/^origin=autonomous(?: cited_trend=library)?$/m.test(String(request.production_notes||""))||
    parent.production_request_id!==request.id||parent.content_profile_id!==profile.id||
    dest.production_request_id!==request.id||(dest.content_item_id&&dest.content_item_id!==parent.id)||
    dest.enabled!==true||dest.platform!==t.platform||dest.output_type!==t.type||
    !blank(dest.platform_output_id)||row.content_item_id!==parent.id||row.content_profile_id!==profile.id||
    row.platform!==t.platform||row.studio_output_type!==t.type||
    !exactRef(row.error_messages?.Production_Request_Output,t.destination))return fail("canonical_owner");
  // production_approved_at here is the exact internal Submitted_At stamp,
  // not final Factory approval; never clear it or accept any other timestamp.
  if(row.production_approved_at&&!eqTime(row.production_approved_at,request.publish_status?.Submitted_At))return fail("approval_stamp");
  if(row.do_not_publish!==true||row.publish_hold_reason!==hold||
    row.publish_hold_source!=="pipeline"||row.publish_hold_actor!=="system"||row.publish_hold_released_at||
    row.review_status!=="Pending Review"||row.publish_status!=="Not Ready"||row.auto_publish_enabled!==false||
    ![row.scheduled_post_date,row.studio_scheduled_at,row.youtube_scheduled_publish_at,row.platform_publish_response,row.platform_publish_response_text,row.publish_next_retry_at].every(blank)||
    !safeUnapprovedSeed({...row,production_approved_at:null,do_not_publish:false,publish_hold_reason:null}))return fail("not_untouched_held_seed");
  if(!sourceMatches(row,seed,t))return fail("source_package_changed");
  const siblings=await read("platform_outputs?content_item_id=eq."+encodeURIComponent(parent.id)+"&platform=eq."+encodeURIComponent(t.platform)+"&studio_output_type=eq."+encodeURIComponent(t.type)+"&select=id,airtable_record_id&limit=2");
  if(one(siblings)?.id!==row.id)return fail("duplicate_or_unknown_output");
  const [lane,fence]=await Promise.allSettled([readLane(t),readFence(t.output)]);
  const prefix="reservation_or_publish_fence_unverified:";
  if(fence.status!=="fulfilled")return fail(prefix+"publish_fence_read_failed");
  if(fence.value!==null)return fail(prefix+"publish_fence_present_or_unknown");
  if(lane.status!=="fulfilled")return fail(prefix+"lane_read_failed");
  const refusal=reservationRefusal(lane.value,t);
  if(refusal)return fail(prefix+refusal);
  return {ok:true,outputUuid:row.id,destinationUuid:dest.id,parentUuid:parent.id};
 }catch{return fail("evidence_unavailable");}
}
