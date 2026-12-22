import {youtubeVirginReadinessReceiptCandidate} from './recovery-prevention.mjs';
// #3159 preventive structural inventory, never publication authorization.
import { appendPreDueWeedReasons } from "./predue-weed.mjs";
import { scanDashboardOutputs } from "./home-dashboard-delta-scan.mjs";
const HOUR=3600000, LIMIT=600;
export const PRE_DUE_KEY="studio/state/predue-readiness-v1/latest.json";
const ms=v=>v==null||v===""?NaN:Date.parse(String(v));
const nonempty=v=>v!=null&&v!==""&&(!Array.isArray(v)||v.length>0)&&
  (typeof v!=="object"||Object.keys(v).length>0);
const profiles=new Set(["Facebook","Instagram","YouTube","TikTok"]);
const gallery=new Set(["Instagram Carousel","Facebook Photo Set","TikTok Slideshow"]);
/**
 * #4038 true prevention: run the predue lease every collector minute while
 * healthy (not every 5th). Gallery admission stays on %5===0; this lease uses
 * runNormalCapacityMaintenance("predue") so it does not collide with that path.
 * Worst lag before a 2h clock repair / predue_risk desk is ~1 minute.
 */
export function preDueTick({cron,scheduledMs,nowMs,healthy,disabled}={}){
  return healthy===true&&!disabled&&cron==="* * * * *"&&Number.isFinite(scheduledMs)&&
    Number.isFinite(nowMs)&&nowMs>=scheduledMs&&nowMs-scheduledMs<60000;
}
export function classifyPreDue(row,at){
  const due=ms(row?.scheduled_post_date);
  if(!Number.isFinite(at)||!Number.isFinite(due)||due<=at||due>at+48*HOUR||
     !/^rec[A-Za-z0-9]{14}$/.test(row.airtable_record_id||"")||
     !Number.isSafeInteger(row.output_number)||row.output_number<=0||
     !row.content_profile_id||!profiles.has(row.platform)||
     row.review_status!=="Approved"||row.output_status!=="Approved for Publishing"||
     row.do_not_publish!==false||row.auto_publish_enabled!==true||row.test_run_id||
     row.published_at||row.platform_post_url||/published|posted|failed/i.test(row.publish_status||""))
    return null;
  const reasons=[],clock=ms(row.studio_scheduled_at),dispatch=ms(row.dispatch_at),attempts=Number(row.attempt_count||0);
  if(!Number.isFinite(clock))reasons.push("missing_studio_clock");
  else if(clock!==due)reasons.push("schedule_clock_mismatch");
  if(Number.isFinite(dispatch)&&dispatch<due-24*HOUR&&attempts===0)reasons.push("historical_dispatch_without_native_attempt");
  if(!Number.isFinite(attempts)||attempts<0||attempts>0)reasons.push("attempt_history_requires_reconciliation");
  if(row.publish_hold_reason)reasons.push("existing_hold");
  // Independent of clock parity and technical media verification: a blank
  // canonical approved caption requires approval-owner reconciliation.
  if(typeof row.output_caption!=="string"||!row.output_caption.trim())
    reasons.push("approved_caption_missing");
  if(gallery.has(row.platform_output_type)&&(!nonempty(row.selected_assets)||!nonempty(row.render_clip_list)))
    reasons.push("missing_gallery_manifest");
  if(!gallery.has(row.platform_output_type)
    &&!row.final_file_url&&!row.publish_asset_url&&!row.studio_preview_url)
    reasons.push("missing_video_pointer");
  const manual=String(row.manual_status||"").toLowerCase();
  if(row.platform==="TikTok"&&(manual==="required"||row.tiktok_draft_status))
    reasons.push("tiktok_handoff_reconciliation");
  // #4038 weed arms: wrong FB/YT stage + TikTok typed handoff (schedule-only repair).
  appendPreDueWeedReasons(row,reasons);
  const hours=(due-at)/HOUR;
  // 2h tip with assets still Ready to Schedule (LA 6835/6839) — arm Ready to Publish.
  // Only the tip window: earlier Ready to Schedule is intentional.
  if(hours<=2&&String(row.publish_status||"").trim()==="Ready to Schedule"
    &&(row.final_file_url||row.publish_asset_url||row.studio_preview_url||nonempty(row.selected_assets))){
    reasons.push("ready_to_schedule_unarmed");
  }
  return {id:row.airtable_record_id,output:row.output_number,profile:row.content_profile_id,
    platform:row.platform,output_type:row.platform_output_type??null,
    ...(youtubeVirginReadinessReceiptCandidate(row,reasons)?{first_readiness_candidate:true}:{}),due:row.scheduled_post_date,window:hours<=2?"2h":hours<=24?"24h":"48h",reasons};
}
export async function runPreDueReadiness({read,bucket,now=Date.now,healthy=()=>false,deltaCache=null}={}){
  if(typeof read!=="function"||!bucket?.put||!healthy())return {status:"unavailable"};
  const at=now();
  if(!Number.isFinite(at))return {status:"unavailable"};
  const fields=["airtable_record_id","output_number","content_profile_id","platform","platform_output_type","review_status",
    "output_status","do_not_publish","auto_publish_enabled","test_run_id","published_at","platform_post_url","publish_status",
    "scheduled_post_date","studio_scheduled_at","publish_hold_reason","selected_assets","render_clip_list","final_file_url",
    "publish_asset_url","studio_preview_url","ig_carousel_status","output_caption","tiktok_draft_status","youtube_stage",
    "dispatch_at:error_messages->>Studio_Publish_Dispatch_At",
    "attempt_count:error_messages->>Publish_Attempt_Count","manual_status:error_messages->>Manual_Completion_Status",
    "fb_slideshow_status:error_messages->>FB_Slideshow_Status",
    "youtube_video_id:error_messages->>YouTube_Video_ID",
    "youtube_upload_job_id:error_messages->>YouTube_Upload_Job_ID",
    "tiktok_email_sent_at:error_messages->>TikTok_Draft_Email_Sent_At",
    "tiktok_draft_publish_id:error_messages->>TikTok_Draft_Publish_ID",
    "publish_error_stage:error_messages->>Publish_Error_Stage",
    "ig_carousel_error:error_messages->>IG_Carousel_Error_Message",
    "platform_post_id:error_messages->>Platform_Post_ID"];
  const scope={review_status:"eq.Approved",output_status:"eq.Approved for Publishing",
    do_not_publish:"eq.false",auto_publish_enabled:"eq.true",test_run_id:"is.null",published_at:"is.null",
    publish_status:"not.in.(Published,Failed)",scheduled_post_date:"gt."+new Date(at).toISOString(),
    and:"(scheduled_post_date.lte."+new Date(at+48*HOUR).toISOString()+")",
    or:"(platform_post_url.is.null,platform_post_url.eq.)"};
  const order="scheduled_post_date.asc,airtable_record_id.asc";
  // #5098: with an R2 cache, read only id/version for the same scope and
  // fetch full columns for changed rows (identical rows and order; full
  // rescan hourly or on any doubt). Without one, the original single read.
  const rows=deltaCache
    ? (await scanDashboardOutputs({get:read,
        scan:async(get,path)=>{
          const page=await get(path+"&order="+order+"&limit="+(LIMIT+1));
          if(!Array.isArray(page)||page.length>LIMIT+1)throw new Error("Invalid pre-due readiness page");
          return page;
        },
        basePath:"platform_outputs?"+new URLSearchParams(scope).toString(),select:fields.join(","),ownerPart:"",
        profileUuid:null,cacheKey:"latest",cache:deltaCache,now:at})).rows
    : await read("platform_outputs?"+new URLSearchParams({select:fields.join(","),...scope,order,limit:String(LIMIT+1)}).toString());
  if(!Array.isArray(rows)||rows.length>LIMIT||!healthy())return {status:"unavailable",reason:"scope_incomplete_or_circuit"};
  const seen=new Set(),items=[];
  for(const row of rows){
    const item=classifyPreDue(row,at);
    if(!item||seen.has(item.id)||!Object.hasOwn(row,"output_caption"))return {status:"unavailable",reason:"scope_or_identity_changed"};
    seen.add(item.id);items.push(item);
  }
  const windows={"2h":0,"24h":0,"48h":0},risk_windows={"2h":0,"24h":0,"48h":0},reasons={};
  for(const item of items){
    windows[item.window]++;
    if(item.reasons.length)risk_windows[item.window]++;
    for(const reason of item.reasons)reasons[reason]=(reasons[reason]||0)+1;
  }
  const summary={status:"structural_scan_only",checked_at:new Date(at).toISOString(),scanned:items.length,
    risk_count:items.filter(x=>x.reasons.length).length,windows,risk_windows,reasons,
    publication_authorized:false,output_writes:0,provider_writes:0};
  if(!healthy())return {status:"unavailable",reason:"circuit"};
  const saved=await bucket.put(PRE_DUE_KEY,JSON.stringify({...summary,items}),{httpMetadata:{contentType:"application/json"}});
  if(!saved)return {status:"unavailable",reason:"receipt_not_persisted"};
  // #4038: return items so the same lease can clock-repair / desk-ticket
  // 2h risks before tip (runPreDueClockRebook). R2 receipt stays canonical.
  return {...summary,items};
}

/** #3159 measure newly crossed scheduled deadlines still unresolved at scan.
 * This is a bounded canonical operational indicator, NOT Home count parity
 * and NOT proof of every transient exception between observations.
 */
export const PRE_DUE_CROSSING_KEY="studio/state/predue-readiness-v1/crossing.json";
const CROSSING_MINUTES=15, MAX_GAP_MS=60*60000;
export async function runPreDueCrossingEvidence({read,bucket,now=Date.now,healthy=()=>false}={}){
  if(typeof read!=="function"||!bucket?.get||!bucket?.put||!healthy())return {status:"unavailable"};
  const at=now();if(!Number.isFinite(at))return {status:"unavailable"};
  const object=await bucket.get(PRE_DUE_CROSSING_KEY);
  let previous=null;
  if(object){
    try{previous=JSON.parse(await object.text());}catch{return {status:"unavailable",reason:"prior_receipt_invalid"};}
    if(previous?.version!==1||!Number.isFinite(ms(previous.checked_at))||ms(previous.checked_at)>=at||
      !Array.isArray(previous.recent_windows)||previous.recent_windows.length>96)
      return {status:"unavailable",reason:"prior_receipt_invalid"};
  }
  const priorAt=ms(previous?.checked_at),gap=Number.isFinite(priorAt)&&at-priorAt>MAX_GAP_MS;
  const from=previous&&!gap?priorAt:at-CROSSING_MINUTES*60000;
  const fields=["airtable_record_id","output_number","content_profile_id","platform","review_status","output_status",
    "publish_status","auto_publish_enabled","do_not_publish","test_run_id","published_at","platform_post_url",
    "scheduled_post_date","studio_scheduled_at","publish_hold_reason","tiktok_draft_status",
    "attempt_count:error_messages->>Publish_Attempt_Count",
    "manual_status:error_messages->>Manual_Completion_Status"];
  const q=new URLSearchParams({select:fields.join(","),review_status:"eq.Approved",output_status:"eq.Approved for Publishing",
    auto_publish_enabled:"eq.true",do_not_publish:"eq.false",test_run_id:"is.null",published_at:"is.null",
    publish_status:"not.in.(Published,Failed)",scheduled_post_date:"gt."+new Date(from).toISOString(),
    and:"(scheduled_post_date.lte."+new Date(at).toISOString()+")",
    or:"(platform_post_url.is.null,platform_post_url.eq.)",order:"scheduled_post_date.asc,airtable_record_id.asc",limit:String(LIMIT+1)});
  const rows=await read("platform_outputs?"+q.toString());
  if(!Array.isArray(rows)||rows.length>LIMIT||!healthy())return {status:"unavailable",reason:"scope_incomplete_or_circuit"};
  const ids=new Set(),items=[];
  for(const r of rows){
    const due=ms(r.scheduled_post_date);
    if(!Number.isFinite(due)||due<=from||due>at||!/^rec[A-Za-z0-9]{14}$/.test(r.airtable_record_id||"")||
      ids.has(r.airtable_record_id)||!Number.isSafeInteger(r.output_number)||r.output_number<=0||
      !r.content_profile_id||!profiles.has(r.platform)||r.review_status!=="Approved"||
      r.output_status!=="Approved for Publishing"||r.auto_publish_enabled!==true||r.do_not_publish!==false||
      r.test_run_id||r.published_at||r.platform_post_url||/published|posted|failed/i.test(r.publish_status||""))
      return {status:"unavailable",reason:"scope_or_identity_changed"};
    ids.add(r.airtable_record_id);
    items.push({id:r.airtable_record_id,output:r.output_number,profile:r.content_profile_id,platform:r.platform,
      due:r.scheduled_post_date,held:!!r.publish_hold_reason,clock_matches:ms(r.studio_scheduled_at)===due,
      tiktok_draft_status:r.tiktok_draft_status||null,
      manual_status:r.manual_status||null,
      attempt_count:Number(r.attempt_count||0)||0});
  }
  const window={from_exclusive:new Date(from).toISOString(),through_inclusive:new Date(at).toISOString(),
    observed_unresolved_crossings:items.length,coverage:gap?"gap_before_window":previous?"continuous_scan_windows":"initial_window"};
  const receipt={version:1,status:"unresolved_deadline_crossings_only",checked_at:window.through_inclusive,window,
    recent_windows:[...(previous?.recent_windows||[]).slice(-95),window],items,
    home_count_parity:false,all_arrivals_proved:false,publication_authorized:false,output_writes:0,provider_writes:0};
  if(!healthy())return {status:"unavailable",reason:"circuit"};
  const saved=await bucket.put(PRE_DUE_CROSSING_KEY,JSON.stringify(receipt),{httpMetadata:{contentType:"application/json"}});
  // #4038: return items so crossings can be classified + desk-ticketed in-lease.
  return saved?{...window,status:receipt.status,items,home_count_parity:false,all_arrivals_proved:false}:{status:"unavailable",reason:"receipt_not_persisted"};
}

/** Independent Worker observation of actual protected qualification, not
 * structural readiness or successful scheduling/delivery. No provider calls. */
export const PRE_DUE_HEARTBEAT_KEY="studio/state/predue-readiness-v1/qualification-heartbeat.json";
export function classifyQualificationHeartbeat(rows,at){
 const missing=reason=>({status:"qualification_heartbeat_unverified",reason,alert:true});
 if(!Array.isArray(rows)||rows.length>1||!Number.isFinite(at))return missing("invalid_readback");
 if(!rows.length)return missing("no_durable_qualification_event");
 const r=rows[0],observed=ms(r.observed_at),recorded=ms(r.recorded_at);
 if(!/^[0-9]{1,20}$/.test(r.workflow_run||"")||!/^[a-f0-9]{40}$/.test(r.source_commit||"")||
    !Number.isFinite(observed)||!Number.isFinite(recorded)||observed>recorded+5000||recorded-observed>30*60000||recorded>at)
   return missing("invalid_event_identity_or_clock");
 const evidence={workflow_run:r.workflow_run,source_commit:r.source_commit,recorded_at:r.recorded_at,
    observed_at:r.observed_at,age_minutes:Math.floor((at-recorded)/60000)};
 if(r.phase==="started"&&r.state==="started"&&[r.selected,r.inspected,r.qualification_writes].every(x=>x===null)){
   const stale=at-recorded>20*60000;
   return {...evidence,status:stale?"qualification_heartbeat_stalled":"qualification_running",alert:stale};
 }
 if(r.phase!=="finished"||!["complete","partial","unconfirmed"].includes(r.state)||
    ![r.selected,r.inspected,r.qualification_writes].every(Number.isInteger)||r.selected<0||r.selected>12||
    r.inspected<0||r.inspected>r.selected||r.qualification_writes<0||r.qualification_writes>r.inspected||
    (r.state==="complete"&&r.inspected!==r.selected)||(r.state==="partial"&&r.inspected>=r.selected))
   return missing("invalid_terminal_event");
 const status=r.state==="complete"?(at-recorded>75*60000?"qualification_heartbeat_stale":"qualification_heartbeat_fresh"):"qualification_"+r.state;
 return {...evidence,status,alert:status!=="qualification_heartbeat_fresh",selected:r.selected,inspected:r.inspected,qualification_writes:r.qualification_writes};
}
export async function runQualificationWatchdog({read,bucket,now=Date.now,healthy=()=>false}={}){
 if(typeof read!=="function"||!bucket?.put||!healthy())return {status:"unavailable",alert:true,reason:"canonical_health_required"};
 let result;
 try{
   const rows=await read("studio_3159_predue_heartbeat?select=workflow_run,source_commit,phase,state,observed_at,recorded_at,selected,inspected,qualification_writes&order=recorded_at.desc,phase.asc,workflow_run.desc&limit=1");
   result=classifyQualificationHeartbeat(rows,now());
 }catch{result={status:"qualification_heartbeat_unverified",alert:true,reason:"canonical_heartbeat_read_failed"};}
 const receipt={...result,checked_at:new Date(now()).toISOString(),publication_authorized:false,output_writes:0,provider_writes:0};
 if(!healthy())return {status:"unavailable",alert:true,reason:"canonical_health_changed"};
 const saved=await bucket.put(PRE_DUE_HEARTBEAT_KEY,JSON.stringify(receipt),{httpMetadata:{contentType:"application/json"}});
 return saved?receipt:{status:"unavailable",alert:true,reason:"watchdog_receipt_not_persisted"};
}
