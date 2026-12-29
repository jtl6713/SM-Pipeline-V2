import {historicalTikTokCatchupScope} from "./tiktok-inbox-schedule.mjs";
export {historicalTikTokCatchupScope,historicalTikTokCatchupIds} from "./tiktok-inbox-schedule.mjs";
import {ownerReviewedMediaValid} from "./owner-reviewed-media-3096.mjs";
import {scheduleReservationId,priorReservationOutputTypeMatches} from "./schedule-reservation-authority.mjs";
// #3096: owner-authorized rolling recovery of previously approved missed slots; never a new approval.
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
import { maeScheduleNextSlot,maeNormalizeTimeZone,maeNormalizeHorizonDays,MAE_SUGGEST_LEAD_MS,maeScheduleConflicts,maeIsBlackoutLocalTime,maeZonedDateTimeParts,MAE_PRIORITY_SCHEDULE_WINDOWS,MAE_SCHEDULE_HORIZON_MAX } from "./mae-schedule.mjs";
export const HISTORICAL_PROOF="Studio_3096_Historical_Qualification";
export const HISTORICAL_RECEIPT="Studio_3096_Historical_MAE_Receipt";
export const HISTORICAL_AUTHORIZATION="7264651050";
export const HISTORICAL_RECENT_OPERATION_MS=3600000;
// PostgreSQL historical pending-commit CAS requires strictly more than 30
// minutes at write time. Reserve an additional five minutes for lock/IO latency.
// This applies only to historical recovery, not ordinary new approvals.
export const HISTORICAL_MAE_RECOVERY_LEAD_MS=35*60000;

const profiles=new Set(["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recgtK8Z7eNADNtVy","recpNlNn6U6eq0M9r"]);
const routes=new Map([["Facebook Reel","Facebook"],["Facebook Story","Facebook"],["Facebook Photo Set","Facebook"],
 ["Instagram Reel","Instagram"],["Instagram Story","Instagram"],["Instagram Carousel","Instagram"],
 ["YouTube Short","YouTube"],["TikTok Video","TikTok"],["TikTok Slideshow","TikTok"]]);
const id=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v||""));
const has=v=>v!=null&&String(v).trim()!=="";
const ms=v=>Date.parse(String(v||""));
const deny=reason=>({ok:false,reason});
// Airtable / Studio typography often rewrites ASCII ' " - into curly quotes or
// en/em dashes after historical qualification. Treat those as the same media
// revision so virgin Past Due tips (LA 6543) are not forever blocked.
const foldPunct=s=>String(s)
  .replace(/[\u2018\u2019\u201A\u201B]/g,"'")
  .replace(/[\u201C\u201D\u201E\u201F]/g,'"')
  .replace(/[\u2010-\u2015\u2212]/g,"-");
const normalize=v=>Array.isArray(v)?v.map(normalize):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,normalize(v[k])])):typeof v==="string"?foldPunct(v):v;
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
// #11196 only: the formal review release intentionally disabled retries,
// but a later authenticated approval and exact audio proof supersede that
// disposition. Never use this exception for publication or a different row.
// Exact owner-reviewed Brickell revisions; reuse scheduling-only released-retry
// finalization. Never restore eligibility until durable future reservation.
const brickellRetryScope=new Map([[11246,["rechGp2O1CBjGyetM","Instagram","Instagram Reel","2026-11-29T17:01:31.740Z","2026-11-29T19:21:00Z"]],[11247,["recKuxwvLaWscxH96","Facebook","Facebook Reel","2026-11-29T17:01:34.699Z","2026-11-30T03:18:00Z"]],[11249,["recgr10CGfPa5AsIM","YouTube","YouTube Short","2026-11-29T17:01:28.881Z","2026-11-30T03:01:00Z"]]]);
function historicalBrickellReleasedRetry(row){
 const s=brickellRetryScope.get(row?.output_number),b=row?.error_messages,a=b?.SM_Factory_Supabase_Approval_Receipt,p=b?.[HISTORICAL_PROOF],e=b?.Studio_3096_Brickell_Repair_Proof_v1;
 return !!s&&row.airtable_record_id===s[0]&&row.platform===s[1]&&row.platform_output_type===s[2]&&
 row.content_profile_id==="65e9071a-d2fd-4898-88a4-111bf8a3bfb5"&&row.content_item_airtable_id==="recAdiURMeoS8VJnJ"&&
 row.publish_retry_eligible===false&&row.publish_hold_reason==null&&row.publish_next_retry_at==null&&
 a?.authority==="supabase"&&a.actor_provenance==="authenticated_factory_submission"&&a.output_record_id===s[0]&&a.profile_record_id==="recpNlNn6U6eq0M9r"&&a.request_id==="45cd739a-9cdb-4e1a-bd04-6a96c2e1168e"&&a.approved_at===s[3]&&a.scheduled===true&&a.published===false&&
 e?.archive_run==="47480305826"&&e.candidate_run==="47479590218"&&e.fence_run==="47480588147"&&e.sha256==="bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78"&&e.voice_verified===true&&e.music_verified===true&&e.visual_packet_identical===true&&e.technical_hold_resolved===true&&e.retry_remains_disabled===true&&
 p?.original_approval_at===s[3]&&ms(p.original_scheduled_at)===ms(s[4])&&ownerReviewedMediaValid(row,p)&&
 !["Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Error_Stage","Publish_Error_Message","Publish_Locked_By","Publish_Locked_At"].some(k=>has(b[k]))&&Number(b.Publish_Attempt_Count||0)===0&&Number(b.Studio_Publish_Dispatch_Count||0)===0;
}

// Scheduling-only authority for the two exact owner-reviewed Reel revisions.
// Retry remains false until existing atomic future reservation finalization.
const twoReelRetryScope=new Map([[11190,["recHAiu7VkP4VRiUI","Instagram","aa4b857d-e588-46aa-97ba-77cdd3c25dff","recH2iWwVquEQUtia","recF7UAn0LkMZZrWZ","b4380e5d-5c5e-457b-a541-80d5cdc7868d","2026-11-25T02:16:14.021Z","2026-12-04T11:31:00Z","8edcf0394c449b43ef7698b2679e71323c20fe9634aafd386a5764043222ea8e",null]],[11194,["recgtoz6TcTHKgg00","Facebook","3d0d5221-9e53-4513-972c-67b70963a97d","rec9qS53G7HDoyCL5","recT2rbKX3MF7cVFU","870162cd-7e8c-44b8-9fce-3aecbb1cfe52","2026-11-25T02:07:30.130Z","2026-12-05T00:52:01.848Z","4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1",114]]]);
function historicalTwoReelReleasedRetry(row){
 const s=twoReelRetryScope.get(row?.output_number),b=row?.error_messages,a=b?.SM_Factory_Supabase_Approval_Receipt,p=b?.[HISTORICAL_PROOF],e=b?.Studio_3096_Two_Reel_Repair_Proof_v1;
 return !!s&&row.airtable_record_id===s[0]&&row.platform===s[1]&&row.platform_output_type===s[1]+" Reel"&&row.content_profile_id===s[2]&&row.content_item_airtable_id===s[3]&&
 row.publish_retry_eligible===false&&row.publish_hold_reason==null&&row.publish_next_retry_at==null&&
 a?.authority==="supabase"&&a.actor_provenance==="authenticated_factory_submission"&&a.output_record_id===s[0]&&a.profile_record_id===s[4]&&a.request_id===s[5]&&a.approved_at===s[6]&&a.scheduled===true&&a.published===false&&
 e?.archive_run==="47483016524"&&e.candidate_run==="47481557546"&&e.fence_run==="47483110000"&&e.sha256===s[8]&&e.prior_expired_reservation_generation===s[9]&&e.voice_verified===true&&e.music_verified===true&&e.scene_order_preserved===true&&e.technical_hold_resolved===true&&e.retry_remains_disabled===true&&
 p?.original_approval_at===s[6]&&ms(p.original_scheduled_at)===ms(s[7])&&ownerReviewedMediaValid(row,p)&&
 !["Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Error_Stage","Publish_Error_Message","Publish_Locked_By","Publish_Locked_At"].some(k=>has(b[k]))&&Number(b.Publish_Attempt_Count||0)===0&&Number(b.Studio_Publish_Dispatch_Count||0)===0;
}

export function historicalReleasedStoryRetry(row){
 if(historicalBrickellReleasedRetry(row)||historicalTwoReelReleasedRetry(row))return true;
 const b=row?.error_messages,a=b?.SM_Factory_Supabase_Approval_Receipt,e=b?.Studio_3096_Released_Music_Resolution_v1,p=b?.[HISTORICAL_PROOF];
 return row?.output_number===11196&&row.airtable_record_id==="recoheiAMq2vG48V3"&&
  row.content_profile_id==="3d0d5221-9e53-4513-972c-67b70963a97d"&&row.content_item_airtable_id==="rec9qS53G7HDoyCL5"&&
  row.platform==="Instagram"&&row.platform_output_type==="Instagram Story"&&row.publish_retry_eligible===false&&
  row.publish_hold_reason==null&&row.final_file_url==="https://drive.google.com/file/d/1Z-sC7OlYITKvN5GbgtPhxp0HalbL45c6/view"&&
  row.studio_preview_url==="https://media.chicagoshining.com/studio/previews/recoheiAMq2vG48V3/jobs/job-20261128072256-46060c21.mp4"&&
  row.publish_asset_url==null&&a?.authority==="supabase"&&a.actor_provenance==="authenticated_factory_submission"&&
  a.output_record_id===row.airtable_record_id&&a.profile_record_id==="recT2rbKX3MF7cVFU"&&a.request_id==="45cd739a-9cdb-4e1a-bd04-6a96c2e1168e"&&
  a.approved_at==="2026-11-29T17:01:28.880Z"&&a.scheduled===true&&a.published===false&&
  e?.audit_run==="46306529255"&&e.approval_request_id===a.request_id&&e.proof?.verified===true&&e.proof?.music_signal_proven===true&&
  e.proof?.voiceover_signal_proven===true&&e.proof?.duration_matches_plan===true&&e.proof?.frames===300&&
  e.proof?.final_sha256==="79d8aed22cb8798ef26f4525e4c2ace8e23408d393663a0f0788b2e888e2a097"&&
  historicalSame(p?.technical?.sha256,[e.proof.final_sha256])&&
  ms(p?.original_scheduled_at)===ms("2026-11-30T01:23:00Z")&&
  !["Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Error_Stage","Publish_Error_Message"].some(k=>has(b[k]))&&
  Number(b.Publish_Attempt_Count||0)===0&&Number(b.Studio_Publish_Dispatch_Count||0)===0;
}
// Exact ten historical missing-URL dispatch skips, not a general cooldown override.
// The provider batch has no positive receipt; it cannot prove nonpublication.
// Keep the 2099 fence through qualification and pending durable reservation.
const legacyFbSentinelScope=new Map([[3694,["rec7ZzKmKkikllcKY","recT2rbKX3MF7cVFU"]],[4012,["recG89hWRUOc5aPAL","recT2rbKX3MF7cVFU"]],[4144,["rec2VPxcum4SHsiZK","recT2rbKX3MF7cVFU"]],[4742,["recWnOCxpMir77Nvc","recgtK8Z7eNADNtVy"]],[4957,["recO9EfwXTIHcgjY8","recpNlNn6U6eq0M9r"]],[5307,["recbmmosIe4MmcugT","recpNlNn6U6eq0M9r"]],[5313,["recjp4TC0oUU7gUMj","recpNlNn6U6eq0M9r"]],[5379,["reclCIZTWxKRtRKeR","recF7UAn0LkMZZrWZ"]],[5570,["recPISIIpQO1KkoUS","recpNlNn6U6eq0M9r"]],[5595,["recQSo502EBsWpKfw","recpNlNn6U6eq0M9r"]]]);
export function historicalLegacyFbSentinel(row,profileId){
 const b=row?.error_messages,p=b?.[HISTORICAL_PROOF],lane=b?.Studio_Overdue_Provider_Lane_V2_20261120,audit=b?.Studio_Overdue_Evidence_Audit_20261120;
 const identity=legacyFbSentinelScope.get(row?.output_number);
 return !!identity&&identity[0]===row.airtable_record_id&&identity[1]===profileId&&
  p?.profile_record_id===profileId&&historicalSame(p.legacy_fb_sentinel,{"provider_audit_run":"47464898922","original_retry_at":"2099-01-01T00:00:00Z","provider_scan_nonpublication_proved":false})&&
  ms(row.publish_next_retry_at)===ms("2099-01-01T00:00:00Z")&&
  row.platform==="Facebook"&&row.platform_output_type==="Facebook Reel"&&row.publish_status==="Ready to Publish"&&
  row.render_status==="Rendered"&&row.aspect_ratio==="9:16"&&
  b.Backlog_Prep_20261120_Prior_Retry_At===""&&b.Studio_Publish_Dispatch_Note==="overdue-rescue: skipped: missing_slideshow_public_url"&&
  b.FB_Slideshow_Status==="Video Ready"&&has(row.publish_asset_url)&&b.FB_Slideshow_Public_URL===row.publish_asset_url&&
  !has(b.Publish_Error_Stage)&&!has(b.Publish_Error_Message)&&
  lane?.lane==="prior_dispatch_no_exact_remote_id"&&lane.new_upload_authorized===false&&lane.provider_visibility_proven===false&&
  audit?.category==="prior_dispatch_without_confirmed_remote_publication"&&audit.provider_verification==="NOT VERIFIED"&&audit.automatic_provider_retry_authorized===false;
}
export function historicalSafety(entry,nowMs,{allowReleasedStoryRetry=false,allowLegacyFbSentinel=false}={}){
 const r=entry?.row,b=r?.error_messages,f=entry?.record?.fields;
 if(!r||!b||Array.isArray(b)||!f||entry.record.id!==r.airtable_record_id||!id(r.airtable_record_id)||
    !profiles.has(entry.profileId)||entry.profileUuid!==r.content_profile_id||
    routes.get(r.platform_output_type)!==r.platform||!Number.isFinite(nowMs))return deny("historical_identity_required");
 if(r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||
    !["Ready to Schedule","Ready to Publish"].includes(r.publish_status)||r.publish_method!=="Automated"||
    r.do_not_publish!==false||r.auto_publish_enabled!==true||(r.publish_retry_eligible===false&&!(allowReleasedStoryRetry&&historicalReleasedStoryRetry(r)))||
    r.test_run_id||r.publish_hold_reason||r.published_at||r.platform_post_url||
    b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||
    renderingReviewHoldPresent(k=>f[k]??b[k])||b.Manual_Fallback_Required===true||
    b.Replace_Transaction_ID||b.Replace_Fingerprint)return deny("historical_hold_or_approval_changed");
 if(!empty(r.platform_publish_response)||!empty(r.platform_publish_response_text)||
    remoteKeys.some(k=>has(f[k]??b[k]))||responseKeys.some(k=>!empty(f[k]??b[k]))||
    ["Publish_Locked_By","Publish_Locked_At","IG_Story_Locked_By","IG_Story_Locked_At"].some(k=>has(f[k]??b[k]))||
    b.SM_FB_Original_Photo_Stories_20261122||
    (has(r.publish_next_retry_at)&&(!Number.isFinite(ms(r.publish_next_retry_at))||ms(r.publish_next_retry_at)>nowMs)&&!(allowLegacyFbSentinel&&historicalLegacyFbSentinel(r,entry.profileId))))
   return deny("historical_operation_requires_reconciliation");
 if(["Publish_Started_At","Last_Publish_Attempt_At","IG_Story_Last_Attempt_At"].some(k=>{
   const value=f[k]??b[k];return has(value)&&(!Number.isFinite(ms(value))||ms(value)>=nowMs-HISTORICAL_RECENT_OPERATION_MS);
 }))return deny("historical_recent_operation_requires_reconciliation");
 if(!["Rendered","Native Photo Route"].includes(r.render_status)||!has(r.output_caption))
   return deny("historical_media_not_ready");
 return {ok:true};
}
// #3159: exact original future clock, absent or matching with stale dispatch evidence.
export const PREDUE_SCOPE="predue_canonical_future";
export const PREDUE_PROOF_VERSION="3159-predue-qualification-v1",PREDUE_RECEIPT_VERSION="3159-predue-mae-v1",PREDUE_AUTHORIZATION="3159-prevention-owner-directive";
export function isPreDueQualification(p){return p?.scope_source===PREDUE_SCOPE;}
// #3096: one owner-reviewed future Reel with a verified historical scheduled-hold note.
// This is not a general extension of the preventive scan window or approval authority.
export function exactReviewedFutureMiami(p){
 const m=p?.media,b=p?.original_history,a=b?.Studio_3096_Owner_Reviewed_Media_v1;
 return p?.output_record_id==="recdWF4TeFQjPui5U"&&p.profile_record_id==="recpNlNn6U6eq0M9r"&&
 m?.output_number===10676&&m.content_item_airtable_id==="recKaL0AZjd9ykK1r"&&m.platform==="Instagram"&&m.platform_output_type==="Instagram Reel"&&
 p.original_studio_scheduled_at===null&&ms(p.original_scheduled_at)===ms("2027-01-07T10:30:00Z")&&
 p.original_approval_at==="2026-11-17T18:38:06.249Z"&&a?.approval_comment==="7438902101"&&
 a.source_archive_run==="47526305801"&&a.candidate_run==="47525622028"&&
 b.Studio_Publish_Dispatch_Note==="held until 2027-01-07T10:30:00.000Z"&&Number(b.Studio_Publish_Dispatch_Count)===1&&
 b.Studio_Publish_Dispatch_At==="2026-11-17T18:38:09.489Z"&&
 p.technical?.original_approved_revision===false&&ownerReviewedMediaValid({...m,error_messages:b},p);
}
function preDueProofValid(p){
 const b=p?.original_history,due=ms(p?.original_scheduled_at),checked=ms(p?.checked_at),approved=ms(p?.original_approval_at),exactMiami=exactReviewedFutureMiami(p);
 if(!isPreDueQualification(p)||p.version!==PREDUE_PROOF_VERSION||p.authorization_scope!==PREDUE_AUTHORIZATION||!Object.hasOwn(p,"original_studio_scheduled_at")||(p.original_studio_scheduled_at!==null&&
    (typeof p.original_studio_scheduled_at!=="string"||ms(p.original_studio_scheduled_at)!==due))||
    !b||typeof b!=="object"||Array.isArray(b)||b.SM_Factory_Supabase_Approval_Receipt!=null||
    b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
    !Number.isFinite(checked)||!Number.isFinite(due)||!Number.isFinite(approved)||approved>checked||
    due<=checked+30*60000||(!exactMiami&&due>checked+48*3600000)||(!exactMiami&&p.technical?.original_approved_revision!==true)||
    (!exactMiami&&/^held until /i.test(String(b.Studio_Publish_Dispatch_Note||"")))||
    ["Publish_Started_At","Last_Publish_Attempt_At","IG_Story_Last_Attempt_At","Publish_Error_Stage","Publish_Error_Message","Manual_Completion_Status"].some(k=>has(b[k]))||
    Object.entries(b).some(([k,v])=>/attempt_count$/i.test(k)&&has(v)&&!/^0+$/.test(String(v))))return false;
 const d=b.Studio_Publish_Dispatch_At;
 return (!has(d)||(Number.isFinite(ms(d))&&ms(d)<=checked-3600000))&&
   (p.original_studio_scheduled_at===null||has(d));
}
export function historicalEvidence(entry,nowMs,{committed=false}={}){
 const safe=historicalSafety(entry,nowMs,{allowReleasedStoryRetry:!committed,allowLegacyFbSentinel:!committed});if(!safe.ok)return safe;
 const r=entry.row,b=r.error_messages,p=b[HISTORICAL_PROOF],receipt=b[HISTORICAL_RECEIPT];
 const preventive=isPreDueQualification(p);
 if(!p||(preventive?(p.version!==PREDUE_PROOF_VERSION||p.authorization_scope!==PREDUE_AUTHORIZATION):(p.version!=="3096-historical-qualification-v1"||p.authorization_comment!==HISTORICAL_AUTHORIZATION))||
    p.output_record_id!==r.airtable_record_id||p.profile_record_id!==entry.profileId||
    p.historical_nonpublication_proved!==false||p.provider_disposition!=="no_known_success_or_active_operation"||
    !/^[a-f0-9]{40}$/.test(p.source_commit||"")||!/^\d+$/.test(p.workflow_run||"")||
    !Number.isFinite(ms(p.checked_at))||ms(p.checked_at)>nowMs||
    !Number.isFinite(ms(p.original_scheduled_at))||(isPreDueQualification(p)?!preDueProofValid(p):ms(p.original_scheduled_at)>=ms(p.checked_at))||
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
      ms(r.scheduled_post_date)!==ms(p.original_scheduled_at)||
      (isPreDueQualification(p)?((p.original_studio_scheduled_at===null?r.studio_scheduled_at!==null:ms(r.studio_scheduled_at)!==ms(p.original_studio_scheduled_at))||r.publish_hold_set_at||r.publish_hold_released_at||
        ms(r.scheduled_post_date)<=nowMs+10*60000):ms(r.scheduled_post_date)>=nowMs)||
      nowMs-ms(p.checked_at)>24*3600000)return deny("historical_original_slot_or_audit_expired");
   return {ok:true,proof:p};
 }
 if((preventive?(receipt?.version!==PREDUE_RECEIPT_VERSION||receipt.authorization_scope!==PREDUE_AUTHORIZATION):(receipt?.version!=="3096-historical-mae-v1"||receipt.authorization_comment!==HISTORICAL_AUTHORIZATION))||receipt.state!=="committed"||
    receipt.output_record_id!==r.airtable_record_id||
    receipt.profile_record_id!==entry.profileId||receipt.platform!==r.platform||receipt.output_type!==r.platform_output_type||
    receipt.qualification_run!==p.workflow_run||receipt.qualification_commit!==p.source_commit||
    (preventive&&(receipt.scope_source!==PREDUE_SCOPE||ms(receipt.planned_at)>=ms(p.original_scheduled_at)-10*60000||ms(receipt.scheduled_for)<ms(p.original_scheduled_at)))||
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
// A recent occupancy is only a candidate for same-slot repair. The durable
// authority must prove the full prior committed ledger atomically at acquire.
export function preduePriorReservation(entry,status){
 const r=entry?.row, lane=status?.lane;
 if(!r||status?.ok!==true||status.schema!=="studio.schedule-reservation-lane.1"||
    status.bypass||status.quarantine||status.lock?.owner_operation_id||
    lane?.content_profile_id!==entry.profileId||lane.platform!==String(r.platform).toLowerCase()||
    !Array.isArray(status.recent_reservations))return deny("predue_existing_or_unverified_reservation");
 const hits=status.recent_reservations.filter(x=>x.platform_output_record_id===r.airtable_record_id);
 const active=status.active_reservation;
 if(hits.length===0)return active?.platform_output_record_id===r.airtable_record_id?
    deny("predue_existing_or_unverified_reservation"):{ok:true,prior:null};
 const p=hits[0];
 if(hits.length!==1||!Number.isSafeInteger(p.fencing_generation)||p.fencing_generation<1||
    typeof p.reservation_id!=="string"||!p.reservation_id.startsWith(r.airtable_record_id+"::")||
    p.reservation_id===scheduleReservationId(r.airtable_record_id,"predue-mae-3159:"+r.airtable_record_id+":"+String(r.scheduled_post_date))||
    !priorReservationOutputTypeMatches(lane.platform,p.output_type,r.platform_output_type)||p.content_item_id!==r.content_item_airtable_id||
    !p.content_item_id||ms(p.scheduled_iso)!==ms(r.scheduled_post_date)||!Number.isFinite(ms(p.committed_timestamp))||
    (active?.platform_output_record_id===r.airtable_record_id&&
      (active.reservation_id!==p.reservation_id||active.committed!==true)))
   return deny("predue_existing_or_unverified_reservation");
 return {ok:true,prior:{reservation_id:p.reservation_id,fencing_generation:p.fencing_generation,
   scheduled_iso:p.scheduled_iso,committed_timestamp:p.committed_timestamp,...(p.output_type!==r.platform_output_type?{prior_output_type:p.output_type}:{})}};
}
function originalPriorityWindow(msValue,zone){
 const p=maeZonedDateTimeParts(new Date(msValue),zone),minute=p.hour*60+p.minute;
 const minutes=s=>{const [h,m]=s.split(":").map(Number);return h*60+m;};
 return MAE_PRIORITY_SCHEDULE_WINDOWS.some(w=>{const [from,to]=w.split("-").map(minutes);return minute>=from&&minute<=to;});
}
// These approved legacy companion Stories explicitly require their main post.
// Read the matching main from canonical Supabase under the same platform lane.
// A reservation can follow the main slot; it is not proof of the public link.
const historicalCompanionScope=new Map([
 ["reckXdYRLQwD7TIRh",["rechzj3ciSq5yPR47","Instagram","rectSe2AYPXEhzipZ"]],
 ["recZgLcR5l5kRyfCQ",["recNq5PSnwtUw4JPU","Instagram","recOn3KJSaUJ9EsJH"]],
 ["recbqWwoSW5uJx2BK",["recwtxxtozS2m7Fhe","Facebook","recOn3KJSaUJ9EsJH"]],
 ["recEKHTkZGNeZcPQl",["recdWF4TeFQjPui5U","Instagram","recKaL0AZjd9ykK1r"]]
]);
export function historicalCompanionMainId(row){return historicalCompanionScope.get(row?.airtable_record_id)?.[0]||null;}
export function historicalCompanionFloor(row,main,nowMs){
 const s=historicalCompanionScope.get(row?.airtable_record_id);
 if(!s)return {ok:true,minimumMs:nowMs};
 if(row.platform!==s[1]||row.platform_output_type!==s[1]+" Story"||row.content_item_airtable_id!==s[2]||
    !String(row.error_messages?.Output_Notes||"").includes("After the matching "+s[1]+" main post is live, attach that post URL as the Story link.")||
    main?.airtable_record_id!==s[0]||main.platform!==s[1]||main.platform_output_type!==s[1]+" Reel"||
    main.content_item_airtable_id!==s[2]||main.content_profile_id!==row.content_profile_id)
   return deny("historical_companion_main_identity_unverified");
 if(main.published_at&&main.platform_post_url&&main.publish_status==="Published"&&Number.isFinite(ms(main.published_at)))
   return {ok:true,minimumMs:Math.max(nowMs,ms(main.published_at)+600000)};
 if(main.published_at||main.platform_post_url||main.review_status!=="Approved"||main.output_status!=="Approved for Publishing"||
    main.do_not_publish!==false||main.auto_publish_enabled!==true||main.publish_hold_reason||
    !["Ready to Schedule","Ready to Publish"].includes(main.publish_status)||
    !Number.isFinite(ms(main.scheduled_post_date))||ms(main.scheduled_post_date)<=nowMs||
    ms(main.scheduled_post_date)!==ms(main.studio_scheduled_at))
   return deny("historical_companion_main_future_slot_unverified");
 return {ok:true,minimumMs:Math.max(nowMs,ms(main.scheduled_post_date)+600000)};
}
// Exact Chicago Story 9698 may follow its already-booked companion Reel beyond the
// shared 30-day suggest horizon, still capped at the global MAE max (90).
export function historicalCompanionPlanHorizon(row,horizonDays,minimumMs,nowMs){
 const base=maeNormalizeHorizonDays(horizonDays);
 if(!historicalCompanionMainId(row)||row?.airtable_record_id!=="reckXdYRLQwD7TIRh"||!Number.isFinite(minimumMs)||!Number.isFinite(nowMs))
  return base;
 // Live Instagram Story occupancy after Jan 11 still exhausted a +30 residual
 // tip (Retryable Failure, selected_iso null). Use the full MAE max whenever the
 // companion floor itself sits past the shared horizon.
 if(minimumMs>nowMs+base*86400000)return MAE_SCHEDULE_HORIZON_MAX;
 return base;
}

export function planHistoricalMae(entry,ctx){
 const e=historicalEvidence(entry,ctx?.nowMs);if(!e.ok)return e;
 const {nowMs,timeZone,horizonDays,laneOccupiedMs,platformOccupiedMs,occupancyComplete}=ctx;
 if(occupancyComplete!==true||!Array.isArray(laneOccupiedMs)||!Array.isArray(platformOccupiedMs)||
    [...laneOccupiedMs,...platformOccupiedMs].some(t=>!Number.isFinite(t))||
    timeZone!==maeNormalizeTimeZone(timeZone)||horizonDays!==maeNormalizeHorizonDays(horizonDays))
   return deny("historical_schedule_context_required");
 const preventive=isPreDueQualification(e.proof), original=ms(e.proof.original_scheduled_at);
 const companion=historicalCompanionFloor(entry.row,ctx.companionMain,nowMs);if(!companion.ok)return companion;
 // The caller has already validated the active shared MAE horizon (1–90).
 // Exact Chicago companion Story may extend only far enough to clear its main.
 const horizon=historicalCompanionPlanHorizon(entry.row,horizonDays,companion.minimumMs,nowMs);
 const planningNow=Math.max(nowMs,companion.minimumMs);
 // Reserve the original slot only with sufficient lead and no competing occupancy.
 const keep=preventive&&original>nowMs+HISTORICAL_MAE_RECOVERY_LEAD_MS&&
   original<=nowMs+horizon*86400000&&(ctx.priorReservationVerified===true||originalPriorityWindow(original,timeZone))&&
   !maeIsBlackoutLocalTime(original,timeZone)&&!maeScheduleConflicts(original,platformOccupiedMs)&&
   !maeScheduleConflicts(original,laneOccupiedMs);
 // Existing committed occupancy may only be repaired in place; never move it.
 if(preventive&&ctx.priorReservationVerified===true&&!keep)return deny("predue_prior_slot_conflict_or_expired");
 // Exact companion Stories intentionally sit 10 minutes after their main. The
 // shared platform 90-minute gap would otherwise treat that Reel as a blocker
 // and push the Story into a congested MAE tip (live 9698 Retryable Failure).
 const companionSlot=historicalCompanionMainId(entry.row)&&companion.minimumMs>nowMs+HISTORICAL_MAE_RECOVERY_LEAD_MS&&
   !maeIsBlackoutLocalTime(companion.minimumMs,timeZone)&&!maeScheduleConflicts(companion.minimumMs,laneOccupiedMs)
   ?{ok:true,iso:new Date(companion.minimumMs).toISOString()}:null;
 const pick=keep?{ok:true,iso:new Date(original).toISOString()}:companionSlot||maeScheduleNextSlot({now:new Date(preventive?Math.max(planningNow,original-HISTORICAL_MAE_RECOVERY_LEAD_MS):planningNow),timeZone,horizonDays:horizon,laneOccupiedMs,platformOccupiedMs,
   leadMs:HISTORICAL_MAE_RECOVERY_LEAD_MS});
 if(!pick.ok||ms(pick.iso)<=nowMs+HISTORICAL_MAE_RECOVERY_LEAD_MS||ms(pick.iso)<companion.minimumMs||(historicalCompanionMainId(entry.row)&&ms(pick.iso)>nowMs+horizon*86400000)||
   (preventive&&(ms(pick.iso)<original||ms(pick.iso)>nowMs+horizon*86400000)))return deny("historical_no_future_mae_capacity");
 return {ok:true,scheduled_for:pick.iso,receipt:{...(preventive?{version:PREDUE_RECEIPT_VERSION,authorization_scope:PREDUE_AUTHORIZATION}:{version:"3096-historical-mae-v1",authorization_comment:HISTORICAL_AUTHORIZATION}),
   output_record_id:entry.row.airtable_record_id,profile_record_id:entry.profileId,platform:entry.row.platform,
   output_type:entry.row.platform_output_type,original_scheduled_at:e.proof.original_scheduled_at,
   original_approval_at:e.proof.original_approval_at,qualification_run:e.proof.workflow_run,qualification_commit:e.proof.source_commit,
   planned_at:new Date(nowMs).toISOString(),scheduled_for:pick.iso,time_zone:timeZone,historical_nonpublication_proved:false,
   ...(preventive?{scope_source:PREDUE_SCOPE}:{})}};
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

// #4874: the projected record is not the saved history bag. These differences are
// not provider activity, so compare them as unchanged. Attempt counts, provider
// identities, responses, locks and errors still compare exactly, and the live
// schedule and retry columns are validated separately from this history.
const ISO_INSTANT=/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
const HISTORICAL_COLUMN_OWNED=new Set(["Scheduled_Post_Date","Publish_Retry_Eligible","Publish_Status"]);
export function historicalFieldValue(key,saved,live,nowMs){
 if((key==="_runner_record_projection"||key==="_airtable_links")&&live===undefined)return saved;
 if(HISTORICAL_COLUMN_OWNED.has(key))return saved;
 if(typeof saved==="string"&&typeof live==="string"&&ISO_INSTANT.test(saved)&&ISO_INSTANT.test(live)&&
    Number.isFinite(ms(saved))&&ms(saved)===ms(live))return saved;
 if(key==="IG_Carousel_Next_Retry_At"&&!has(saved)&&has(live)&&ms(live)<=nowMs)return saved;
 // Restarting photo preparation is not a send; container and media IDs are checked separately.
 if(key==="IG_Carousel_Status"&&saved==="Assets Ready"&&live==="Ready for Asset Prep")return saved;
 return live;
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
 for(const k of Object.keys(p.original_history))row.error_messages[k]=historicalFieldValue(k,p.original_history[k],f[k],nowMs);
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


