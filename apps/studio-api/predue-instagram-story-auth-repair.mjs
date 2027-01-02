// #5787: a future approved Story can retain a definite pre-container
// authorization rejection forever. Repair only that proven non-create state;
// not a timeout, ambiguous publish, container, receipt, or manual hold.
// No provider mutation, reschedule, approval or attempt-counter reset here.
import { factorySupabaseReservationRows } from "./factory-supabase-approval.mjs";
import { readScheduleReservationLane } from "./schedule-reservation-authority.mjs";
import { freshVideoReservationMatches } from "./staged-fresh-video-policy.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { readSupabaseContentProfile, studioSupabaseConfigured, studioWriteSource, supabaseRest } from "./supabase-pipeline-reads.mjs";
import { withSupabaseEgressLane } from "./supabase-egress-sample.mjs";

export const STORY_AUTH_REPAIR = "Studio_PreDue_IG_Story_Auth_Repair_v1";
const RECORD = /^rec[A-Za-z0-9]{14}$/;
const ERROR = /^IG Story container create failed\. HTTP status: 400\. Response: (Error validating access token: The session has been invalidated because the user changed their password or Facebook has changed the session for security reasons\.|You cannot access the app till you log in to www\.facebook\.com and follow the instructions given\.)$/;
const NOTE = "overdue-rescue: skipped: graph_create_failed";
const HOUR = 3600000;
const text = v => String(v ?? "").trim();
const ms = v => Date.parse(text(v));
const present = v => v != null && v !== false && !["","null","{}","[]"].includes(typeof v === "object" ? JSON.stringify(v) : text(v));
const REMOTE = ["Platform_Post_ID","Platform_Media_ID","Platform_Post_URL","Manual_Published_URL","Published_At","IG_Story_Container_ID","IG_Story_Post_ID","IG_Story_Published_Media_ID","IG_Story_Publish_Response_JSON","Instagram_Reel_Container_ID"];
const ARCHIVE = ["IG_Story_Status","IG_Story_Error_Message","IG_Story_Response_JSON","IG_Story_Attempt_Count","IG_Story_Last_Attempt_At","IG_Story_Locked_By","IG_Story_Locked_At","IG_Story_Next_Retry_At","Publish_Attempt_Count","Last_Publish_Attempt_At","Publish_Locked_By","Publish_Locked_At","Publish_Started_At","Publish_Next_Retry_At","Studio_Publish_Dispatch_Count","Studio_Publish_Dispatch_At","Studio_Publish_Dispatch_Note","Publish_Error_Stage","Publish_Error_Message"];
const REJECT = reason => ({ok:false,reason});
const video = url => /^https:\/\/media\.chicagoshining\.com\/studio\/previews\/rec[A-Za-z0-9]{14}\/jobs\/[A-Za-z0-9_-]+\.mp4$/.test(text(url));

export function storyAuthRepairGate(entry, nowMs = Date.now()) {
  const r = entry?.row, b = r?.error_messages;
  if (!r || !b || !RECORD.test(r.airtable_record_id || "") || entry.record?.id !== r.airtable_record_id
      || !RECORD.test(entry.profileId || "") || !RECORD.test(r.content_item_airtable_id || "")
      || entry.profileUuid !== r.content_profile_id || !r.id || !r.updated_at) return REJECT("story_identity_unverified");
  const due = ms(r.scheduled_post_date);
  if (r.platform !== "Instagram" || r.platform_output_type !== "Instagram Story"
      || r.publish_method !== "Automated" || r.review_status !== "Approved" || r.output_status !== "Approved for Publishing"
      || r.publish_status !== "Ready to Schedule" || r.render_status !== "Rendered"
      || r.do_not_publish !== false || r.auto_publish_enabled !== true || r.publish_retry_eligible !== true
      || r.test_run_id || r.publish_hold_reason || r.publish_hold_set_at || r.publish_hold_released_at
      || r.published_at || r.platform_post_url || present(r.platform_publish_response) || present(r.platform_publish_response_text)
      || !Number.isFinite(due) || due <= nowMs + HOUR || due > nowMs + 30*24*HOUR
      || (r.studio_scheduled_at != null && ms(r.studio_scheduled_at) !== due)
      || !video(r.publish_asset_url) || r.publish_asset_url !== r.studio_preview_url)
    return REJECT("story_not_future_approved_existing_video");
  if (b[STORY_AUTH_REPAIR] || REMOTE.some(k => present(b[k]))
      || Object.keys(b).some(k=>k.endsWith("Response_JSON") && k!=="IG_Story_Response_JSON" && present(b[k]))
      || present(b.Publish_Locked_By) || present(b.Publish_Locked_At) || present(b.Publish_Started_At)
      || String(b.IG_Story_Status) !== "Failed" || b.Publish_Error_Stage !== "RESCUE_SKIP"
      || b.Publish_Error_Message !== NOTE || b.Studio_Publish_Dispatch_Note !== NOTE
      || String(b.Publish_Attempt_Count) !== "1" || String(b.IG_Story_Attempt_Count) !== "1"
      || String(b.Studio_Publish_Dispatch_Count) !== "2" || b.IG_Story_Locked_By !== "AP1-IGS")
    return REJECT("story_remote_or_attempt_state_changed");
  const match = ERROR.exec(text(b.IG_Story_Error_Message));
  if (!match) return REJECT("story_create_rejection_not_definitive");
  const response = text(b.IG_Story_Response_JSON).replace(/\\n/g,"\n");
  const prefix = "IG Story container create failed\nStatus: 400\nResponse: " + match[1] + "\nAttempted URL: ";
  if (!response.startsWith(prefix) || !/^\?v=\d{14}$/.test(response.slice((prefix + r.publish_asset_url).length))
      || !response.startsWith(prefix + r.publish_asset_url)) return REJECT("story_native_response_not_exact");
  const approval = ms(b.Review_Decision_At), native = ms(b.IG_Story_Last_Attempt_At), dispatch = ms(b.Studio_Publish_Dispatch_At), last = ms(b.Last_Publish_Attempt_At);
  if (![approval,native,dispatch,last].every(Number.isFinite) || approval > last || last > native || native > dispatch
      || dispatch > nowMs - 24*HOUR || ms(b.IG_Story_Locked_At) !== native
      || (r.publish_next_retry_at && ms(r.publish_next_retry_at) > nowMs)
      || present(b.IG_Story_Next_Retry_At) || present(b.Publish_Next_Retry_At)) return REJECT("story_attempt_clock_unverified");
  return {ok:true,due,native};
}

/** One exact owner node read. This confirms current authentication and
 * destination, not permission to publish or actual publication. */
export async function verifyStoryRecoveryAccount({profile,settings,fetcher=fetch}) {
  const account=text(settings?.INSTAGRAM_BUSINESS_ACCOUNT_ID);
  const token=text(settings?.META_GRAPH_API_ACCESS_TOKEN);
  const supplied=text(profile?.fields?.Instagram_Business_Account_ID);
  if (!profile?.id || String(profile?.fields?.Active).toLowerCase()==="false"
      || !/^\d{6,35}$/.test(account) || !token || (supplied && supplied!==account))
    return REJECT("story_provider_account_unverified");
  const version=/^v\d{1,2}\.\d$/.test(text(settings?.META_GRAPH_API_VERSION))?settings.META_GRAPH_API_VERSION:"v26.0";
  try {
    const result=await fetcher("https://graph.facebook.com/"+version+"/"+account+"?fields=id",{
      method:"GET",redirect:"manual",signal:AbortSignal.timeout(7000),
      headers:{Authorization:"Bearer "+token,Accept:"application/json"}});
    if(result?.ok!==true) return REJECT("story_provider_auth_still_blocked");
    const data=await result.json();
    return text(data?.id)===account&&!data?.error ? {ok:true,account} : REJECT("story_provider_account_mismatch");
  } catch { return REJECT("story_provider_auth_still_blocked"); }
}

export function storyReservationGate(entry,lane) {
  const r=entry?.row;
  if(!r||lane?.ok!==true)return REJECT("story_schedule_lane_unavailable");
  if(lane.bypass)return REJECT("story_schedule_lane_bypassed");
  if(lane.quarantine)return REJECT("story_schedule_lane_quarantined");
  if(lane.lane?.content_profile_id!==entry.profileId||lane.lane?.platform!=="instagram"||!Array.isArray(lane.recent_reservations))
    return REJECT("story_schedule_lane_identity_unverified");
  if(lane.lock?.owner_operation_id){
    if(lane.lock.lease_expired!==true)return REJECT("story_schedule_active_owner");
    return REJECT(lane.lock.external_commit_possible===true||["Verifying","Recovery Required"].includes(lane.lock.state)
      ?"story_schedule_expired_owner_commit_ambiguous":"story_schedule_expired_owner_pending_native_release");
  }
  if(lane.active_reservation&&lane.active_reservation.committed!==true)
    return REJECT("story_schedule_uncommitted_active_reservation");
  const owned=lane.recent_reservations.filter(x=>x.platform_output_record_id===r.airtable_record_id);
  if(!owned.length)return REJECT(lane.recent_reservations.length>=512?"story_schedule_target_missing_full_recent_index":"story_schedule_target_missing_recent_index");
  const exact=owned.filter(x=>x.output_type===r.platform_output_type&&x.content_item_id===r.content_item_airtable_id
    &&ms(x.scheduled_iso)===ms(r.scheduled_post_date)&&text(x.reservation_id).startsWith(r.airtable_record_id+"::")
    &&Number.isSafeInteger(x.fencing_generation)&&x.fencing_generation>0&&Number.isFinite(ms(x.committed_timestamp)));
  if(exact.length!==1||!freshVideoReservationMatches(entry,lane))return REJECT("story_schedule_exact_commit_mismatch");
  return {ok:true};
}
export function committedStoryReservation(entry,lane) {
  return storyReservationGate(entry,lane).ok;
}
function exactFilter(key,value) {
  return "&"+key+(value==null?"=is.null":"=eq."+encodeURIComponent(typeof value==="object"?JSON.stringify(value):String(value)));
}
export function buildStoryAuthRepair(entry, account, nowMs) {
  const gate=storyAuthRepairGate(entry,nowMs);
  if(!gate.ok||!/^\d{6,35}$/.test(account||""))return null;
  const r=entry.row,b=r.error_messages;
  const archive=Object.fromEntries(ARCHIVE.filter(k=>Object.hasOwn(b,k)).map(k=>[k,b[k]]));
  const receipt={version:1,output_record_id:r.airtable_record_id,profile_record_id:entry.profileId,
    account_id:account,checked_at:new Date(nowMs).toISOString(),scheduled_for:r.scheduled_post_date,
    proof:"exact_pre_container_http_400_auth_rejection_owner_get",publication_verified:false,publish_calls:0,
    original_publish_status:r.publish_status,original_studio_scheduled_at:r.studio_scheduled_at,
    original_publish_next_retry_at:r.publish_next_retry_at,original_attempt:archive};
  const nextBag={...b,[STORY_AUTH_REPAIR]:receipt,IG_Story_Status:"Ready",
    IG_Story_Error_Message:"",IG_Story_Response_JSON:"",Publish_Error_Stage:"",Publish_Error_Message:"",
    IG_Story_Locked_By:"",IG_Story_Locked_At:"",Studio_Publish_Dispatch_Note:"predue-auth-repair: exact rejected create; original schedule retained"};
  const body={studio_scheduled_at:r.scheduled_post_date,publish_status:"Ready to Publish",publish_next_retry_at:null,
    updated_at:new Date(nowMs).toISOString(),error_messages:nextBag};
  // Full JSONB equality plus every decision-bearing typed column: no concurrent
  // Runner receipt may be overwritten even if its updated_at did not advance.
  // This path is intentionally bounded to compact legacy bags.
  const keys=["id","airtable_record_id","updated_at","content_item_airtable_id","content_profile_id","platform","platform_output_type",
    "review_status","output_status","publish_status","publish_method","render_status","do_not_publish","auto_publish_enabled",
    "publish_retry_eligible","test_run_id","publish_hold_reason","publish_hold_set_at","publish_hold_released_at","published_at","platform_post_url",
    "platform_publish_response","platform_publish_response_text","scheduled_post_date","studio_scheduled_at","publish_next_retry_at",
    "publish_asset_url","studio_preview_url","error_messages"];
  const query="platform_outputs?"+keys.map(k=>exactFilter(k,r[k])).join("").slice(1)
    +"&select=id,airtable_record_id,publish_status,studio_scheduled_at";
  if(query.length>14000)return null;
  return {query,body,receipt};
}
const sameJson=(a,b)=>{
  if(a===b)return true;
  if(!a||!b||typeof a!=="object"||typeof b!=="object")return false;
  const ak=Object.keys(a).sort(),bk=Object.keys(b).sort();
  return ak.length===bk.length&&ak.every((k,i)=>k===bk[i]&&sameJson(a[k],b[k]));
};

export async function runPreDueStoryAuthRepair(env,{
  now=Date.now,healthy=()=>true,readSettings,
  rest=(q,o)=>supabaseRest(withSupabaseEgressLane(env,"predue_ig_story_auth"),q,o),
  read=async id=>(await factorySupabaseReservationRows(env,[id],{bagCache:null})).get(id),
  readProfile=(id,uuid)=>readSupabaseContentProfile(env,id,{expectedUuid:uuid}),
  reservation=entry=>readScheduleReservationLane(env,{content_profile_id:entry.profileId,platform:"Instagram"}),
  verifyAccount=verifyStoryRecoveryAccount,
  lock=(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
  sourceOk=()=>studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env),
  inventory=null,
}={}) {
  if(!sourceOk()||!env?.STUDIO_MEDIA||!healthy()||typeof readSettings!=="function")return {status:"unavailable",repaired:[],blocked:[]};
  const at=now(),selected=inventory ?? await rest("platform_outputs?"+new URLSearchParams({
    select:"airtable_record_id,output_number",platform:"eq.Instagram",platform_output_type:"eq.Instagram Story",
    review_status:"eq.Approved",output_status:"eq.Approved for Publishing",publish_status:"eq.Ready to Schedule",
    auto_publish_enabled:"eq.true",do_not_publish:"eq.false",test_run_id:"is.null",published_at:"is.null",platform_post_url:"is.null",
    scheduled_post_date:"gt."+new Date(at+HOUR).toISOString(),and:"(scheduled_post_date.lte."+new Date(at+30*24*HOUR).toISOString()+")",
    "error_messages->>IG_Story_Status":"eq.Failed","error_messages->>Publish_Error_Stage":"eq.RESCUE_SKIP",
    "error_messages->>Studio_Publish_Dispatch_Note":"eq."+NOTE,order:"scheduled_post_date.asc,airtable_record_id.asc",limit:"4",
  }).toString());
  if(!Array.isArray(selected)||!healthy())return {status:"unavailable",repaired:[],blocked:[]};
  const repaired=[],blocked=[],seen=new Set();
  for (const item of selected.slice(0,4)) {
    const id=item.airtable_record_id;
    if(!RECORD.test(id||"")||!healthy()||seen.has(id))continue;
    seen.add(id);
    let stage="output_lease";
    try {
      const result=await lock(id,async()=>{
        stage="canonical_read";
        const entry=await read(id),g=storyAuthRepairGate(entry,now());
        if(!g.ok)return g;
        stage="reservation_read";
        const lane=await reservation(entry),authority=storyReservationGate(entry,lane);
        if(!authority.ok)return authority;
        stage="profile_read";
        const profile=await readProfile(entry.profileId,entry.profileUuid);
        if(profile?.id!==entry.profileId)return REJECT("story_owning_profile_unverified");
        stage="settings_read";
        const settings=await readSettings(["META_GRAPH_API_ACCESS_TOKEN","META_GRAPH_API_VERSION","INSTAGRAM_BUSINESS_ACCOUNT_ID"],profile);
        stage="account_get";
        const account=await verifyAccount({profile,settings});
        if(!account.ok)return account;
        if(!healthy())return REJECT("story_repair_capacity_unavailable");
        const built=buildStoryAuthRepair(entry,account.account,now());
        if(!built)return REJECT("story_compact_cas_unavailable");
        stage="compact_cas";
        const saved=await rest(built.query,{method:"PATCH",body:built.body,headers:{Prefer:"return=representation"}});
        if(!Array.isArray(saved)||saved.length!==1||saved[0].airtable_record_id!==id
          ||saved[0].publish_status!=="Ready to Publish"||ms(saved[0].studio_scheduled_at)!==g.due)return REJECT("story_repair_cas_miss");
        stage="independent_readback";
        const v=await read(id),b=v?.row?.error_messages;
        if(!b||!sameJson(b[STORY_AUTH_REPAIR],built.receipt)||!sameJson(b,built.body.error_messages)
           ||ms(v.row.scheduled_post_date)!==g.due||ms(v.row.studio_scheduled_at)!==g.due
           ||v.row.publish_status!=="Ready to Publish"||!committedStoryReservation(v,await reservation(v)))
          return REJECT("story_independent_readback_unverified");
        return {ok:true};
      });
      if(result?.ok)repaired.push({output_record_id:id,output_number:item.output_number});
      else blocked.push({output_record_id:id,output_number:item.output_number,reason:result?.reason||"story_repair_deferred"});
    }catch{blocked.push({output_record_id:id,output_number:item.output_number,reason:"story_"+stage+"_unavailable"});}
  }
  return {status:repaired.length?"repaired":"no_verified_repair",repaired,blocked,provider_publish_calls:0};
}
