// #3159 preventive structural inventory, never publication authorization.
const HOUR=3600000, LIMIT=600;
export const PRE_DUE_KEY="studio/state/predue-readiness-v1/latest.json";
const ms=v=>v==null||v===""?NaN:Date.parse(String(v));
const nonempty=v=>v!=null&&v!==""&&(!Array.isArray(v)||v.length>0)&&
  (typeof v!=="object"||Object.keys(v).length>0);
const profiles=new Set(["Facebook","Instagram","YouTube","TikTok"]);
const gallery=new Set(["Instagram Carousel","Facebook Photo Set","TikTok Slideshow"]);
export function preDueTick({cron,scheduledMs,nowMs,healthy,disabled}={}){
  return healthy===true&&!disabled&&cron==="* * * * *"&&Number.isFinite(scheduledMs)&&
    Number.isFinite(nowMs)&&nowMs>=scheduledMs&&nowMs-scheduledMs<60000&&
    new Date(scheduledMs).getUTCMinutes()%15===9;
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
  if(gallery.has(row.platform_output_type)&&(!nonempty(row.selected_assets)||!nonempty(row.render_clip_list)))
    reasons.push("missing_gallery_manifest");
  if(!gallery.has(row.platform_output_type)&&!row.final_file_url&&!row.publish_asset_url)
    reasons.push("missing_video_pointer");
  const manual=String(row.manual_status||"").toLowerCase();
  if(row.platform==="TikTok"&&(manual==="required"||row.tiktok_draft_status))
    reasons.push("tiktok_handoff_reconciliation");
  const hours=(due-at)/HOUR;
  return {id:row.airtable_record_id,output:row.output_number,profile:row.content_profile_id,
    platform:row.platform,due:row.scheduled_post_date,window:hours<=2?"2h":hours<=24?"24h":"48h",reasons};
}
export async function runPreDueReadiness({read,bucket,now=Date.now,healthy=()=>false}={}){
  if(typeof read!=="function"||!bucket?.put||!healthy())return {status:"unavailable"};
  const at=now();
  if(!Number.isFinite(at))return {status:"unavailable"};
  const fields=["airtable_record_id","output_number","content_profile_id","platform","platform_output_type","review_status",
    "output_status","do_not_publish","auto_publish_enabled","test_run_id","published_at","platform_post_url","publish_status",
    "scheduled_post_date","studio_scheduled_at","publish_hold_reason","selected_assets","render_clip_list","final_file_url",
    "publish_asset_url","tiktok_draft_status","dispatch_at:error_messages->>Studio_Publish_Dispatch_At",
    "attempt_count:error_messages->>Publish_Attempt_Count","manual_status:error_messages->>Manual_Completion_Status"];
  const query=new URLSearchParams({select:fields.join(","),review_status:"eq.Approved",output_status:"eq.Approved for Publishing",
    do_not_publish:"eq.false",auto_publish_enabled:"eq.true",test_run_id:"is.null",published_at:"is.null",
    publish_status:"not.in.(Published,Failed)",scheduled_post_date:"gt."+new Date(at).toISOString(),
    and:"(scheduled_post_date.lte."+new Date(at+48*HOUR).toISOString()+")",
    or:"(platform_post_url.is.null,platform_post_url.eq.)",order:"scheduled_post_date.asc,airtable_record_id.asc",limit:String(LIMIT+1)});
  const rows=await read("platform_outputs?"+query.toString());
  if(!Array.isArray(rows)||rows.length>LIMIT||!healthy())return {status:"unavailable",reason:"scope_incomplete_or_circuit"};
  const seen=new Set(),items=[];
  for(const row of rows){
    const item=classifyPreDue(row,at);
    if(!item||seen.has(item.id))return {status:"unavailable",reason:"scope_or_identity_changed"};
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
  return summary;
}
