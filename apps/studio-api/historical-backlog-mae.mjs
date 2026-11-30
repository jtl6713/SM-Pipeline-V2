import {ownerReviewedMediaValid} from "./owner-reviewed-media-3096.mjs";
import {scheduleReservationId} from "./schedule-reservation-authority.mjs";
// #3096: owner-authorized rolling recovery of previously approved missed slots; never a new approval.
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
import { maeScheduleNextSlot,maeNormalizeTimeZone,maeNormalizeHorizonDays,MAE_SUGGEST_LEAD_MS } from "./mae-schedule.mjs";
export const HISTORICAL_PROOF="Studio_3096_Historical_Qualification";
export const HISTORICAL_RECEIPT="Studio_3096_Historical_MAE_Receipt";
export const HISTORICAL_AUTHORIZATION="7264651050";
export const HISTORICAL_RECENT_OPERATION_MS=3600000;
// Owner-authorized #3466: bounded one-time early inbox delivery; all media,
// exact committed reservation and immutable first-send claims still apply.
// The clock exception automatically expires at midnight Chicago time.
const CATCHUP_START=Date.parse("2026-11-30T16:00:00Z");
const CATCHUP_END=Date.parse("2026-12-01T06:00:00Z");
const catchupScope=new Map([
 ["recd1eWOYqgcw16Xi",[5656,"recgtK8Z7eNADNtVy","2027-01-07T16:30:00Z"]],
 ["recj68KLCbQR8fYlF",[6089,"recF7UAn0LkMZZrWZ","2027-01-15T00:30:00Z"]],
 ["recSBiHi3AQrDo1Ni",[6215,"recT2rbKX3MF7cVFU","2027-01-12T17:30:00Z"]],
 ["recKv9Rvbmka8uOYH",[6281,"recF7UAn0LkMZZrWZ","2027-01-14T19:30:00Z"]],
 ["recfdkm8vv4Hqt58j",[6682,"recpNlNn6U6eq0M9r","2027-01-06T10:30:00Z"]]
]);
export function historicalTikTokCatchupIds(nowMs){
 return Number.isFinite(nowMs)&&nowMs>=CATCHUP_START&&nowMs<CATCHUP_END?[...catchupScope.keys()]:[];
}
export function historicalTikTokCatchupScope(record,nowMs){
 const f=record?.fields||{},scope=catchupScope.get(record?.id);
 if(!scope||!historicalTikTokCatchupIds(nowMs).includes(record.id))return false;
 const [number,profile,slot]=scope,p=f[HISTORICAL_PROOF],r=f[HISTORICAL_RECEIPT],due=Date.parse(slot);
 return Number(f.Output_ID)===number&&f.Platform==="TikTok"&&f.Platform_Output_Type==="TikTok Video"&&
  Array.isArray(f.Content_Profile)&&f.Content_Profile.length===1&&f.Content_Profile[0]===profile&&
  f.Review_Status==="Approved"&&f.Output_Status==="Approved for Publishing"&&
  f.Auto_Publish_Enabled===true&&f.Do_Not_Publish===false&&!f.Publish_Hold_Reason&&!f.Published_At&&!f.Platform_Post_URL&&!f.Test_Run_ID&&
  !f.TikTok_Draft_Delivered_At&&!f.TikTok_Draft_Email_Sent_At&&
  p?.version==="3096-historical-qualification-v1"&&p.scope_source==="rolling_canonical_overdue"&&
  p.workflow_run==="46456972397"&&p.source_commit==="6210e046b036d96887ef5e7c23003ec6e2c58a44"&&
  p.output_record_id===record.id&&p.profile_record_id===profile&&
  Date.parse(p.original_scheduled_at)<Date.parse(p.checked_at)&&Date.parse(p.checked_at)<=nowMs&&
  p.technical?.full_decode===true&&p.technical?.geometry_duration_audio===true&&p.technical?.source_ownership===true&&
  r?.version==="3096-historical-mae-v1"&&r.state==="committed"&&r.output_record_id===record.id&&
  r.profile_record_id===profile&&r.platform==="TikTok"&&r.output_type==="TikTok Video"&&
  r.qualification_run===p.workflow_run&&r.qualification_commit===p.source_commit&&
  r.reservation_id===record.id+"::"+r.owner_operation_id&&Number.isSafeInteger(r.fencing_generation)&&r.fencing_generation>0&&
  Date.parse(r.scheduled_for)===due&&Date.parse(f.Scheduled_Post_Date)===due&&Date.parse(f.Studio_Scheduled_At)===due;
}

const profiles=new Set(["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recgtK8Z7eNADNtVy","recpNlNn6U6eq0M9r"]);
const routes=new Map([["Facebook Reel","Facebook"],["Facebook Story","Facebook"],["Facebook Photo Set","Facebook"],
 ["Instagram Reel","Instagram"],["Instagram Story","Instagram"],["Instagram Carousel","Instagram"],
 ["YouTube Short","YouTube"],["TikTok Video","TikTok"],["TikTok Slideshow","TikTok"]]);
const id=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v||""));
const has=v=>v!=null&&String(v).trim()!=="";
const ms=v=>Date.parse(String(v||""));
const deny=reason=>({ok:false,reason});
const normalize=v=>Array.isArray(v)?v.map(normalize):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,normalize(v[k])])):v;
export const historicalSame=(a,b)=>JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
export const HISTORICAL_MEDIA_KEYS=Object.freeze(["id","airtable_record_id","output_number","content_profile_id","content_item_id",
 "content_item_airtable_id","platform","platform_output_type","studio_output_type","aspect_ratio","output_title","output_caption",
 "render_status","final_file_url","publish_asset_url","studio_preview_url","selected_assets","render_clip_list","asset_set_revision",
 "selected_clip_count","image_count","image_output_selected","studio_effective_voiceover_mode","studio_effective_background_music_mode"]);
const remoteKeys=["Platform_Post_ID","Platform_Media_ID","Manual_Published_URL","YouTube_Video_ID","YouTube_Upload_Job_ID",
 "IG_Story_Container_ID","IG_Story_Post_ID","Instagram_Reel_Container_ID","IG_Carousel_Parent_Container_ID",
 "IG_Carousel_Published_Media_ID","FB_Post_ID","FB_Photo_ID","FB_Video_ID","FB_Slideshow_Meta_Video_ID","TikTok_Draft_Publish_ID"];
const responseKeys=["Platform_Publish_Response","Platform_Publish_Response_JSON","FB_Slideshow_Response_JSON","FB_Photo_Response_JSON",
 "IG_Story_Response_JSON","IG_Carousel_Parent_Response_JSON","IG_Carousel_Publish_Response_JSON","TikTok_Draft_Response_JSON","YouTube_Response_JSON"];
const empty=v=>v==null||v===false||["","null","{}","[]"].includes(typeof v==="object"?JSON.stringify(v):String(v).trim());
export function historicalSnapshot(row){
 if(HISTORICAL_MEDIA_KEYS.some(k=>!Object.hasOwn(row||{},k)))throw Error("historical_media_projection_incomplete");
 return Object.fromEntries(HISTORICAL_MEDIA_KEYS.map(k=>[k,row[k]]));
}
export function historicalSafety(entry,nowMs){
 const r=entry?.row,b=r?.error_messages,f=entry?.record?.fields;
 if(!r||!b||Array.isArray(b)||!f||entry.record.id!==r.airtable_record_id||!id(r.airtable_record_id)||
    !profiles.has(entry.profileId)||entry.profileUuid!==r.content_profile_id||
    routes.get(r.platform_output_type)!==r.platform||!Number.isFinite(nowMs))return deny("historical_identity_required");
 if(r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||
    !["Ready to Schedule","Ready to Publish"].includes(r.publish_status)||r.publish_method!=="Automated"||
    r.do_not_publish!==false||r.auto_publish_enabled!==true||r.publish_retry_eligible===false||
    r.test_run_id||r.publish_hold_reason||r.published_at||r.platform_post_url||
    b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||
    renderingReviewHoldPresent(k=>f[k]??b[k])||b.Manual_Fallback_Required===true||
    b.Replace_Transaction_ID||b.Replace_Fingerprint)return deny("historical_hold_or_approval_changed");
 if(!empty(r.platform_publish_response)||!empty(r.platform_publish_response_text)||
    remoteKeys.some(k=>has(f[k]??b[k]))||responseKeys.some(k=>!empty(f[k]??b[k]))||
    ["Publish_Locked_By","Publish_Locked_At","IG_Story_Locked_By","IG_Story_Locked_At"].some(k=>has(f[k]??b[k]))||
    b.SM_FB_Original_Photo_Stories_20261122||
    (has(r.publish_next_retry_at)&&(!Number.isFinite(ms(r.publish_next_retry_at))||ms(r.publish_next_retry_at)>nowMs)))
   return deny("historical_operation_requires_reconciliation");
 if(["Publish_Started_At","Last_Publish_Attempt_At","IG_Story_Last_Attempt_At"].some(k=>{
   const value=f[k]??b[k];return has(value)&&(!Number.isFinite(ms(value))||ms(value)>=nowMs-HISTORICAL_RECENT_OPERATION_MS);
 }))return deny("historical_recent_operation_requires_reconciliation");
 if(!["Rendered","Native Photo Route"].includes(r.render_status)||!has(r.output_caption))
   return deny("historical_media_not_ready");
 return {ok:true};
}
export function historicalEvidence(entry,nowMs,{committed=false}={}){
 const safe=historicalSafety(entry,nowMs);if(!safe.ok)return safe;
 const r=entry.row,b=r.error_messages,p=b[HISTORICAL_PROOF],receipt=b[HISTORICAL_RECEIPT];
 if(!p||p.version!=="3096-historical-qualification-v1"||p.authorization_comment!==HISTORICAL_AUTHORIZATION||
    p.output_record_id!==r.airtable_record_id||p.profile_record_id!==entry.profileId||
    p.historical_nonpublication_proved!==false||p.provider_disposition!=="no_known_success_or_active_operation"||
    !/^[a-f0-9]{40}$/.test(p.source_commit||"")||!/^\d+$/.test(p.workflow_run||"")||
    !Number.isFinite(ms(p.checked_at))||ms(p.checked_at)>nowMs||
    !Number.isFinite(ms(p.original_scheduled_at))||ms(p.original_scheduled_at)>=ms(p.checked_at)||
    !Number.isFinite(ms(p.original_approval_at))||ms(p.original_approval_at)>ms(p.original_scheduled_at)||
    (p.technical?.original_approved_revision!==true&&!ownerReviewedMediaValid(r,p))||p.technical?.full_decode!==true||
    p.technical?.geometry_duration_audio!==true||p.technical?.source_ownership!==true||
    !Array.isArray(p.technical?.sha256)||!p.technical.sha256.length||
    p.technical.sha256.some(h=>!/^[a-f0-9]{64}$/.test(h)))
   return deny("historical_qualification_required");
 try{if(!historicalSame(historicalSnapshot(r),p.media))return deny("historical_media_revision_changed");}
 catch{return deny("historical_media_projection_incomplete");}
 // Preserve the complete observed historical bag; new stamps require reconciliation.
 const bag={...b};delete bag[HISTORICAL_PROOF];delete bag[HISTORICAL_RECEIPT];
 if(!historicalSame(bag,p.original_history))return deny("historical_attempt_history_changed");
 if(!committed){
   if(receipt||b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
      ms(r.scheduled_post_date)!==ms(p.original_scheduled_at)||ms(r.scheduled_post_date)>=nowMs||
      nowMs-ms(p.checked_at)>24*3600000)return deny("historical_original_slot_or_audit_expired");
   return {ok:true,proof:p};
 }
 if(receipt?.version!=="3096-historical-mae-v1"||receipt.state!=="committed"||
    receipt.authorization_comment!==HISTORICAL_AUTHORIZATION||receipt.output_record_id!==r.airtable_record_id||
    receipt.profile_record_id!==entry.profileId||receipt.platform!==r.platform||receipt.output_type!==r.platform_output_type||
    receipt.qualification_run!==p.workflow_run||receipt.qualification_commit!==p.source_commit||
    ms(receipt.original_scheduled_at)!==ms(p.original_scheduled_at)||receipt.original_approval_at!==p.original_approval_at||
    !has(receipt.reservation_id)||!has(receipt.owner_operation_id)||
    !Number.isSafeInteger(receipt.fencing_generation)||receipt.fencing_generation<1||
    !Number.isFinite(ms(receipt.planned_at))||ms(receipt.planned_at)<ms(p.checked_at)||ms(receipt.planned_at)>nowMs||
    ms(receipt.scheduled_for)!==ms(r.scheduled_post_date)||ms(r.studio_scheduled_at)!==ms(r.scheduled_post_date)||
    (r.platform==="YouTube"&&ms(r.youtube_scheduled_publish_at)!==ms(r.scheduled_post_date))||
    ms(receipt.scheduled_for)<=ms(receipt.planned_at)+MAE_SUGGEST_LEAD_MS||
    receipt.time_zone!==maeNormalizeTimeZone(receipt.time_zone))
   return deny("historical_mae_commit_unverified");
 return {ok:true,proof:p,receipt};
}
export function planHistoricalMae(entry,ctx){
 const e=historicalEvidence(entry,ctx?.nowMs);if(!e.ok)return e;
 const {nowMs,timeZone,horizonDays,laneOccupiedMs,platformOccupiedMs,occupancyComplete}=ctx;
 if(occupancyComplete!==true||!Array.isArray(laneOccupiedMs)||!Array.isArray(platformOccupiedMs)||
    [...laneOccupiedMs,...platformOccupiedMs].some(t=>!Number.isFinite(t))||
    timeZone!==maeNormalizeTimeZone(timeZone)||horizonDays!==maeNormalizeHorizonDays(horizonDays))
   return deny("historical_schedule_context_required");
 const pick=maeScheduleNextSlot({now:new Date(nowMs),timeZone,horizonDays,laneOccupiedMs,platformOccupiedMs,
   leadMs:entry.row.platform==="TikTok"?15*60000:MAE_SUGGEST_LEAD_MS});
 if(!pick.ok||ms(pick.iso)<=nowMs+MAE_SUGGEST_LEAD_MS)return deny("historical_no_future_mae_capacity");
 return {ok:true,scheduled_for:pick.iso,receipt:{version:"3096-historical-mae-v1",authorization_comment:HISTORICAL_AUTHORIZATION,
   output_record_id:entry.row.airtable_record_id,profile_record_id:entry.profileId,platform:entry.row.platform,
   output_type:entry.row.platform_output_type,original_scheduled_at:e.proof.original_scheduled_at,
   original_approval_at:e.proof.original_approval_at,qualification_run:e.proof.workflow_run,qualification_commit:e.proof.source_commit,
   planned_at:new Date(nowMs).toISOString(),scheduled_for:pick.iso,time_zone:timeZone,historical_nonpublication_proved:false}};
}
export function historicalLedgerMatches(entry,lane,receipt){
 if(!receipt||receipt.reservation_id!==scheduleReservationId(entry.row.airtable_record_id,receipt.owner_operation_id)||lane?.ok!==true||lane.bypass||lane.quarantine||lane.lock?.owner_operation_id||
   lane.lane?.content_profile_id!==entry.profileId||lane.lane?.platform!==String(entry.row.platform).toLowerCase()||
   !Array.isArray(lane.recent_reservations))return false;
 const hits=lane.recent_reservations.filter(x=>x.reservation_id===receipt.reservation_id);
 return hits.length===1&&hits[0].platform_output_record_id===entry.row.airtable_record_id&&
   hits[0].fencing_generation===receipt.fencing_generation&&
   hits[0].output_type===entry.row.platform_output_type&&hits[0].content_item_id===entry.row.content_item_airtable_id&&
   ms(hits[0].scheduled_iso)===ms(receipt.scheduled_for)&&Number.isFinite(ms(hits[0].committed_timestamp));
}

export function historicalRecordEvidence(record,nowMs){
 const f=record?.fields||{},p=f[HISTORICAL_PROOF];
 if(!p?.media||!p.original_history)return deny("historical_qualification_required");
 const mapping={platform:"Platform",platform_output_type:"Platform_Output_Type",studio_output_type:"Studio_Output_Type",
  aspect_ratio:"Aspect_Ratio",output_title:"Output_Title",output_caption:"Output_Caption",render_status:"Render_Status",
  final_file_url:"Final_File_URL",publish_asset_url:"Publish_Asset_URL",studio_preview_url:"Studio_Preview_URL",
  asset_set_revision:"Asset_Set_Revision",selected_clip_count:"Selected_Clip_Count",image_count:"Image_Count"};
 const row={...p.media,error_messages:{...p.original_history,[HISTORICAL_PROOF]:p,[HISTORICAL_RECEIPT]:f[HISTORICAL_RECEIPT]}};
 for(const [k,name] of Object.entries(mapping))if(Object.hasOwn(f,name))row[k]=f[name];
 for(const k of Object.keys(p.original_history))row.error_messages[k]=f[k];
 if(historicalTikTokCatchupScope(record,nowMs)&&p.original_history.TikTok_Draft_Status==="Waiting for Schedule"&&
    f.TikTok_Draft_Status==="Ready for Assets")
  row.error_messages.TikTok_Draft_Status=p.original_history.TikTok_Draft_Status;
 for(const k of ["Studio_Publish_Dispatch_Count","Studio_Publish_Dispatch_At","Publish_Attempt_Count",
  "Publish_Started_At","Last_Publish_Attempt_At","IG_Story_Attempt_Count","FB_Slideshow_Attempt_Count",
  "IG_Carousel_Publish_Attempt_Count","IG_Carousel_Parent_Poll_Attempt_Count","TikTok_Draft_Poll_Attempt_Count"])
  if(Object.hasOwn(f,k))row.error_messages[k]=f[k];
 Object.assign(row,{airtable_record_id:record.id,review_status:f.Review_Status,output_status:f.Output_Status,publish_status:f.Publish_Status,
  publish_method:f.Publish_Method,do_not_publish:f.Do_Not_Publish,auto_publish_enabled:f.Auto_Publish_Enabled,
  publish_retry_eligible:f.Publish_Retry_Eligible,test_run_id:f.Test_Run_ID,publish_hold_reason:f.Publish_Hold_Reason,
  published_at:f.Published_At,platform_post_url:f.Platform_Post_URL,publish_next_retry_at:f.Publish_Next_Retry_At,
  scheduled_post_date:f.Scheduled_Post_Date,studio_scheduled_at:f.Studio_Scheduled_At,
  youtube_scheduled_publish_at:f.YouTube_Scheduled_Publish_At,platform_publish_response:f.Platform_Publish_Response,
  platform_publish_response_text:f.Platform_Publish_Response_JSON});
 const profile=Array.isArray(f.Content_Profile)&&f.Content_Profile.length===1?f.Content_Profile[0]:null;
 return historicalEvidence({row,record,profileId:profile,profileUuid:row.content_profile_id},nowMs,{committed:true});
}


