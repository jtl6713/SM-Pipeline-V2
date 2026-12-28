import {restoredTikTokPhotoCount} from "./native-tiktok-restored-guard.mjs";
import {ordinaryTikTokPhotoCount,ordinaryTikTokPhotoMatches,recoveredOrdinaryTikTokPhoto} from "./ordinary-tiktok-photo-guard.mjs";
import {WINDOWS_OUTAGE_RESUMED_AT} from "./windows-outage-control.mjs";
import {HISTORICAL_RECEIPT,historicalEvidence,historicalRecordEvidence,historicalLedgerMatches,historicalTikTokCatchupScope} from "./historical-backlog-mae.mjs";
// #3159 fresh, already-approved video admission. Never a backlog drain.
import { REVIEWED_REPAIR_ID, REVIEWED_REPAIR_KEY, reviewedRepairEvidence, reviewedRepairLedgerReceipt } from "./reviewed-repair-mae-policy.mjs";
import { armNoteUnpublishedFirstSend, assessFreshSupabasePublish, exactOriginalScheduledHold } from "./approved-publish-flow.mjs";
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
import { maeZonedDateTimeParts, maeZonedWallToUtcMs } from "./mae-schedule.mjs";
import { CALENDAR_PAST_DUE_RECEIPT } from "./calendar-past-due-mae.mjs";
import {explicitPublishNowApprovalAligned,explicitPublishNowReceiptAligned,PUBLISH_NOW_RECEIPT} from "./publish-now-command.mjs";
export const FRESH_VIDEO_CUTOFF = Date.parse("2026-11-29T01:15:00Z");
export const FRESH_VIDEO_FENCE_PREFIX = "studio/state/initial-publish-fence/v1/";
export const FRESH_VIDEO_TICK_PREFIX = "studio/state/3159-gallery-v1/tick/";
export const FRESH_VIDEO_MAX_PER_TICK=4;
/** Virgin first-send lookback stays short; older Past Due tips rebook via calendar MAE (90d). */
export const VIRGIN_PAST_DUE_LOOKBACK_MS = 72 * 60 * 60 * 1000;
// Bounded capacity trial; keep old durable tick keys and provider fences.
export function freshVideoTickBudget(env={}){return env.STUDIO_3159_VIDEO_FOURTH_SLOT_DISABLED==="true"?3:FRESH_VIDEO_MAX_PER_TICK;}
export function freshVideoTickKey(slot,index=0){
  if(!Number.isInteger(slot)||!Number.isInteger(index)||index<0||index>=FRESH_VIDEO_MAX_PER_TICK)throw Error("invalid_fresh_video_budget");
  return FRESH_VIDEO_TICK_PREFIX+slot+(index===0?"":"-video-"+index)+".json";
}
const routes=new Map([["Facebook Reel",["Facebook","FBS3",["AP0","FBS1","FBS3"]]],["Facebook Story",["Facebook","FB-STORY-GRAPH",[]]],["Instagram Reel",["Instagram","AP1-IG",["AP0","AP1_IG"]]],["Instagram Story",["Instagram","AP1-IGS",["AP0","AP1_IGS"]]],["Instagram Feed Post",["Instagram","IG-FEED-GRAPH",[]]],["YouTube Short",["YouTube","YT0",["AP0","YT0"]]],["YouTube Longform",["YouTube","YT0",["AP0","YT0"]]],["TikTok Video",["TikTok","TTD0",["AP0","TTD0"]]],["TikTok Slideshow",["TikTok","TTD0",["TTD0","TTD1","TTD2","TTD3"]]]]);
/** Fresh-video discovery + virgin Past Due lookback (not galleries — those use Make APCAR after calendar immediate). */
export const FRESH_VIDEO_OUTPUT_TYPES=Object.freeze([
  "Facebook Reel","Facebook Story","Instagram Reel","Instagram Story","Instagram Feed Post","YouTube Short","YouTube Longform",
]);
const INSTAGRAM_FEED_CDN_STILL=/^https:\/\/media\.chicagoshining\.com\/.+\.(?:jpe?g|png|webp)(?:\?.*)?$/i;
export function instagramFeedPublicStill(fields={}){
  const url=String(fields.Publish_Asset_URL||fields.Studio_Preview_URL||"").trim();
  return INSTAGRAM_FEED_CDN_STILL.test(url)?url:"";
}
// Original canonical receipts created before actor provenance was recorded.
// The last observed such scheduled approval was Nov 22 21:11 UTC. Never
// synthesize an actor or ignore an invalid receipt on a modern approval.
const LEGACY_APPROVAL_CUTOFF=Date.parse("2026-11-23T00:00:00Z");
const id=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v||""));
const ms=v=>Date.parse(String(v||""));
const has=v=>v!=null&&String(v).trim()!=="";
const no=reason=>({ok:false,reason});
export const TIKTOK_INBOX_LEAD_MS=15*60000;
// New authenticated approvals remain ordinary even when their due window passes.
// The historical recovery lane and prior provider evidence remain separate.
export function ordinaryTikTokSchedule(record,nowMs=Date.now()){
 if(recoveredOrdinaryTikTokPhoto(record,nowMs))return true;
 const f=record?.fields||{},a=f.SM_Factory_Supabase_Approval_Receipt,due=ms(f.Scheduled_Post_Date),approved=ms(a?.approved_at);
 return f.Platform==="TikTok"&&["TikTok Video","TikTok Slideshow"].includes(f.Platform_Output_Type)&&
   (a?.tiktok_forward_schedule==="ordinary-tiktok-v1"||a?.tiktok_photo_package?.version==="ordinary-tiktok-photo-v1")&&
   a?.authority==="supabase"&&a.actor_provenance==="authenticated_factory_submission"&&id(a.approval_actor_record_id)&&
   a.output_record_id===record.id&&a.scheduled===true&&a.published===false&&
   Array.isArray(f.Content_Profile)&&f.Content_Profile.length===1&&a.profile_record_id===f.Content_Profile[0]&&
   Number.isFinite(approved)&&approved>=ms(WINDOWS_OUTAGE_RESUMED_AT)&&approved<=due&&(ms(a.scheduled_for)===due||explicitPublishNowApprovalAligned(record))&&
   [HISTORICAL_RECEIPT,"Studio_3096_Historical_Qualification","Studio_3096_TikTok_Original_Links_v1","Studio_Overdue_MAE_Recovery_Receipt","SM_3159_Outage_MAE_Receipt",REVIEWED_REPAIR_KEY].every(k=>f[k]==null);
}
export function ordinaryTikTokTickKey(slot,profile,type){
 if(!Number.isInteger(slot)||!id(profile)||!["TikTok Video","TikTok Slideshow"].includes(type))throw Error("invalid_ordinary_tiktok_lane");
 return "studio/state/tiktok-ordinary/v1/tick/"+slot+"/"+profile+"/"+(type==="TikTok Video"?"video":"photo")+".json";
}
// #3096 durable ordinary first-send eligibility. No old reservations,
// historical recovery, previous attempt, hold-release reconstruction or
// provider identity becomes eligible merely because the due window elapsed.
export const ORDINARY_FRESH_VIDEO_GRACE_MS=30*60000;
export function ordinaryFreshVideoSchedule(record){
  const f=record?.fields||{},a=f.SM_Factory_Supabase_Approval_Receipt,due=ms(f.Scheduled_Post_Date),approved=ms(a?.approved_at);
  return id(record?.id)&&record.id!==REVIEWED_REPAIR_ID&&["Facebook","Instagram","YouTube"].includes(f.Platform)&&
    routes.get(f.Platform_Output_Type)?.[0]===f.Platform&&
    a?.authority==="supabase"&&a.actor_provenance==="authenticated_factory_submission"&&id(a.approval_actor_record_id)&&
    a.output_record_id===record.id&&a.scheduled===true&&a.published===false&&has(a.request_id)&&
    Array.isArray(f.Content_Profile)&&f.Content_Profile.length===1&&id(f.Content_Profile[0])&&a.profile_record_id===f.Content_Profile[0]&&
    Number.isFinite(approved)&&approved>=ms(WINDOWS_OUTAGE_RESUMED_AT)&&approved<=due&&(ms(a.scheduled_for)===due||explicitPublishNowApprovalAligned(record))&&ms(f.Studio_Scheduled_At)===due&&
    [HISTORICAL_RECEIPT,"Studio_3096_Historical_Qualification","Studio_Overdue_MAE_Recovery_Receipt","SM_3159_Outage_MAE_Receipt",REVIEWED_REPAIR_KEY,
     "Studio_Archived_Hold_Evidence_3096","Studio_Early_Hold_Recovery_Proof"].every(k=>f[k]==null)&&
    !has(f.Studio_Publish_Dispatch_At)&&!has(f.Studio_Publish_Dispatch_Note)&&Number(f.Studio_Publish_Dispatch_Count||0)===0&&Number(f.Publish_Attempt_Count||0)===0;
}
// #3096: exact committed historical non-TikTok video may catch its already-due slot
// during the same Chicago day, never acquire a new schedule or override a fence.
export function historicalCatchupDayStart(nowMs){
  const p=maeZonedDateTimeParts(new Date(nowMs),"America/Chicago");
  return maeZonedWallToUtcMs(p.year,p.month,p.day,0,0,"America/Chicago");
}
function committedHistoricalSameDay(record,due,nowMs){
  const f=record?.fields||{};
  return ["Facebook","Instagram","YouTube"].includes(f.Platform)&&
    f[HISTORICAL_RECEIPT]?.state==="committed"&&Number.isFinite(due)&&Number.isFinite(nowMs)&&
    due<=nowMs&&due>=historicalCatchupDayStart(nowMs)&&historicalRecordEvidence(record,nowMs).ok;
}
export function freshVideoRecordGate(record,nowMs=Date.now()){
  const f=record?.fields||{},route=routes.get(f.Platform_Output_Type),due=ms(f.Scheduled_Post_Date);
  const nativePhoto=f.Platform_Output_Type==="TikTok Slideshow",ordinaryPhoto=nativePhoto?ordinaryTikTokPhotoCount(record):0;
  const photoCount=nativePhoto?(ordinaryPhoto||restoredTikTokPhotoCount(record)):0;
  const nativeFeed=f.Platform_Output_Type==="Instagram Feed Post";
  if(!id(record?.id)||!route||f.Platform!==route[0]||
    f.Output_Status!=="Approved for Publishing"||f.Review_Status!=="Approved"||
    (nativePhoto?!photoCount:nativeFeed?(f.Render_Status!=="Native Photo Route"||!instagramFeedPublicStill(f)):f.Render_Status!=="Rendered"||!has(f.Final_File_URL))||f.Publish_Method!=="Automated"||
    f.Auto_Publish_Enabled!==true||f.Do_Not_Publish!==false||
    renderingReviewHoldPresent(key=>f[key])||f.SM_2618_Creative_QA_Hold?.publishing_permitted===false)
    return no("fresh_approved_video_required");
  const originalHold=exactOriginalScheduledHold(record);
  const tikTokCatchup=historicalTikTokCatchupScope(record,nowMs),ordinaryTiktok=ordinaryTikTokSchedule(record,nowMs);
  const ordinaryVideo=ordinaryFreshVideoSchedule(record);
  const committedCatchup=committedHistoricalSameDay(record,due,nowMs);
  // Untouched approved tips that already missed the 5-minute due window must
  // still publish (LA 6783/6543). Do not require another far MAE rebook first.
  const untouchedDispatch=Number(f.Studio_Publish_Dispatch_Count||0)===0&&Number(f.Publish_Attempt_Count||0)===0
    &&!has(f.Studio_Publish_Dispatch_Note)&&!has(f.Studio_Publish_Dispatch_At);
  const virginPastDue=Number.isFinite(due)&&Number.isFinite(nowMs)&&due<=nowMs
    && nowMs-due<VIRGIN_PAST_DUE_LOOKBACK_MS&&due>FRESH_VIDEO_CUTOFF
    && (untouchedDispatch || armNoteUnpublishedFirstSend(record))
    &&["Facebook","Instagram","YouTube"].includes(f.Platform);
  if(route[1]==="FB-STORY-GRAPH"&&!/^https:\/\/media\.chicagoshining\.com\//.test(String(f.Publish_Asset_URL||f.Studio_Preview_URL||"")))
    return no("facebook_story_public_preview_required");
  if(route[1]==="IG-FEED-GRAPH"&&!instagramFeedPublicStill(f))
    return no("instagram_feed_public_preview_required");
  // A blank studio clock is not a different due time. Requiring it kept
  // approved Stories out of the virgin scan after the scheduled date passed.
  const studioClockPresent=has(f.Studio_Scheduled_At);
  if(!Number.isFinite(nowMs)||!Number.isFinite(due)||due<=FRESH_VIDEO_CUTOFF||
    (!tikTokCatchup&&(due>nowMs+(f.Platform==="TikTok"?TIKTOK_INBOX_LEAD_MS:0)||(!ordinaryTiktok&&!ordinaryVideo&&!committedCatchup&&!virginPastDue&&nowMs-due>=300000)))||(studioClockPresent&&due!==ms(f.Studio_Scheduled_At)&&!(originalHold&&!studioClockPresent)))
    return no("outside_fresh_due_window");
  const a=f.SM_Factory_Supabase_Approval_Receipt, rebook=f.SM_3159_Outage_MAE_Receipt;
  const calendarRebook=f[CALENDAR_PAST_DUE_RECEIPT];
  const historical=f.Studio_Overdue_MAE_Recovery_Receipt;
  const profile=Array.isArray(f.Content_Profile)&&f.Content_Profile.length===1?f.Content_Profile[0]:null;
  const scheduleRebookAligned=(receipt)=>receipt?.state==="committed"&&ms(receipt.scheduled_for)===due;

  if(!id(profile))return no("exact_factory_approval_required");
  const release=ms(f.Publish_Hold_Released_At);
  const reviewed=record.id===REVIEWED_REPAIR_ID||f[REVIEWED_REPAIR_KEY]!=null;
  if(f[HISTORICAL_RECEIPT]!=null){
    // Explicit arm / calendar rebook can move due past a committed historical
    // booking (LA 6543). Virgin stamps + mismatched scheduled_for must not
    // forever-fail historical_mae_commit_unverified — fall through to assess.
    const histDue=ms(f[HISTORICAL_RECEIPT]?.scheduled_for);
    const virginMisalignedHistorical=Number.isFinite(due)&&Number.isFinite(histDue)&&histDue!==due
      && Number(f.Studio_Publish_Dispatch_Count||0)===0&&Number(f.Publish_Attempt_Count||0)===0
      &&!has(f.Studio_Publish_Dispatch_Note)&&!has(f.Studio_Publish_Dispatch_At);
    if(!virginMisalignedHistorical&&!historicalRecordEvidence(record,nowMs).ok)
      return no("historical_mae_commit_unverified");
  }else if(reviewed){
    if(!reviewedRepairEvidence(record,{committed:true}).ok)return no("reviewed_repair_commit_unverified");
  }else if(a==null){
    // Canonical approved row + exact committed reservation (checked under
    // output lease by the caller) is sufficient for an untouched legacy row.
    // No fallback from an existing malformed receipt, rebook or released hold.
    // Calendar MAE receipt alone is OK (virgin Past Due tips).
    if(rebook!=null||has(f.Publish_Hold_Released_At)||has(f.Publish_Hold_Set_At)||
      (historical!=null&&historical.state!=="committed"))return no("exact_factory_approval_required");
  }else{
    const approved=ms(a.approved_at);
    const actorVerified=a.actor_provenance==="authenticated_factory_submission"&&id(a.approval_actor_record_id);
    const legacy=a.actor_provenance==null&&a.approval_actor_record_id==null&&approved<LEGACY_APPROVAL_CUTOFF;
    // Calendar MAE rebook aligns due without rewriting Factory until 1129; accept
    // committed calendar receipt scheduled_for===due like outage MAE rebook.
    if(a.authority!=="supabase"||a.scheduled!==true||a.published!==false||
      a.output_record_id!==record.id||a.profile_record_id!==profile||
      (!actorVerified&&!legacy)||!has(a.request_id)||!Number.isFinite(approved)||approved>due||
      (ms(a.scheduled_for)!==due&&!scheduleRebookAligned(rebook)&&!scheduleRebookAligned(calendarRebook)&&!explicitPublishNowApprovalAligned(record)))
      return no("exact_factory_approval_required");
    if(Number.isFinite(release)&&approved<release)return no("approval_predates_hold_release");
  }
  if(has(f.Publish_Locked_By)||has(f.Publish_Locked_At)||has(f.Publish_Error_Stage)||has(f.Publish_Error_Message))
    return no("saved_attempt_or_error_evidence");
  const gate=assessFreshSupabasePublish(record,{nowMs,originalFutureHoldCutoff:FRESH_VIDEO_CUTOFF,allowTikTokCatchup:tikTokCatchup});
  const auditedYt0=historical?.state==="committed"&&gate.reason==="audited_yt0_preparation_first_publish";
  const generalized=gate.reason==="qualified_historical_mae_recovery";
  const auditedRebook=historical?.state==="committed"&&(gate.reason==="audited_pre_schedule_hold_first_publish"||auditedYt0);
  if(!gate.eligible||!(["fresh_approved_due_unattempted","original_scheduled_hold_first_publish"].includes(gate.reason)||auditedRebook||generalized))return no(gate.reason);
  if(historical!=null&&!auditedRebook)return no("historical_mae_commit_unverified");
  return {ok:true,due,target:route[1],backends:route[2],profile,...(tikTokCatchup?{tikTokCatchup:true}:{}),...(photoCount?{photoCount}:{}),...(ordinaryPhoto?{ordinaryPhoto:true}:{}),...(ordinaryTiktok?{ordinaryTiktok:true}:{}),...(ordinaryVideo?{ordinaryVideo:true}:{}),...(virginPastDue?{virginPastDue:true}:{}),originalHold:gate.reason==="original_scheduled_hold_first_publish",...(auditedRebook?{auditedRebook:true}:{}),...(auditedYt0?{auditedYt0:true}:{}),...(generalized?{historicalRecovery:true}:{})};
}
export function freshVideoEntryGate(entry,nowMs=Date.now()){
  const r=entry?.row,record=entry?.record,g=freshVideoRecordGate(record,nowMs);
  if(!g.ok)return g;
  if(g.historicalRecovery&&!historicalEvidence(entry,nowMs,{committed:true}).ok)return no("historical_canonical_state_changed");
  if(!r||r.airtable_record_id!==record.id||entry.profileId!==g.profile||r.do_not_publish!==false||
    r.auto_publish_enabled!==true||r.publish_method!=="Automated"||r.render_status!==(g.photoCount||g.target==="IG-FEED-GRAPH"?"Native Photo Route":"Rendered")||
    r.platform!==record.fields.Platform||r.platform_output_type!==record.fields.Platform_Output_Type||
    r.output_status!=="Approved for Publishing"||r.review_status!=="Approved"||
    r.published_at||r.platform_post_url||r.publish_hold_reason||
    r.platform_publish_response&&Object.keys(r.platform_publish_response).length||
    ms(r.scheduled_post_date)!==g.due||((!has(r.studio_scheduled_at)!==!has(record.fields.Studio_Scheduled_At)||(has(r.studio_scheduled_at)&&ms(r.studio_scheduled_at)!==g.due))&&!(g.originalHold&&!has(r.studio_scheduled_at)))||
    (r.platform==="YouTube"&&ms(r.youtube_scheduled_publish_at)!==g.due)||
    (g.auditedYt0&&(r.youtube_stage!=="YT1"||r.publish_asset_url!==record.fields.Publish_Asset_URL||r.studio_preview_url!==record.fields.Studio_Preview_URL||r.output_caption!==record.fields.Output_Caption||r.output_title!==record.fields.Output_Title||r.platform_publish_response_text))||
    (!g.photoCount&&g.target!=="IG-FEED-GRAPH"&&r.final_file_url!==record.fields.Final_File_URL)||
    (g.target==="IG-FEED-GRAPH"&&String(r.publish_asset_url||r.studio_preview_url||"")!==String(record.fields.Publish_Asset_URL||record.fields.Studio_Preview_URL||""))||
    (g.photoCount&&(r.image_count!==g.photoCount||r.selected_clip_count!==g.photoCount||(!g.ordinaryPhoto&&r.tiktok_9x16_ready_count!==g.photoCount)||r.image_output_selected!==true||r.asset_aspect_family!=="9:16"||r.tiktok_draft_type!==(g.ordinaryPhoto&&g.photoCount===1?"Single Photo":"Photo Carousel")))||
    (g.ordinaryPhoto&&!ordinaryTikTokPhotoMatches(entry))||
    (g.target==="FB-STORY-GRAPH"&&String(r.publish_asset_url||r.studio_preview_url||"")!==String(record.fields.Publish_Asset_URL||record.fields.Studio_Preview_URL||""))||
    (record.fields.SM_Factory_Supabase_Approval_Receipt!=null&&Number(record.fields.SM_Factory_Supabase_Approval_Receipt.output_number)!==Number(r.output_number))||
    (record.fields.SM_Factory_Supabase_Approval_Receipt==null&&record.id!==REVIEWED_REPAIR_ID&&(r.publish_hold_set_at||r.publish_hold_released_at)))
    return no("canonical_video_state_changed");
  return g;
}
// The canonical legacy schedule predates the newer reservation ledger on
// some lanes. Accept only a real, exact older Factory receipt or the explicit
// original held-until proof; never synthesize a missing approval or reservation.
// #3466: genuine authenticated Factory receipts from before ordinary
// TikTok admission went live. Neither missing provider evidence nor an old
// approval label alone constitutes authority. Keep the historic same-slot
// fallback limited to existing TikTok inventory, with the same lane collision
// check and first-send fence as before.
const TIKTOK_AUTHENTICATED_PRE_ROLLOUT=Date.parse("2026-11-30T19:00:36Z");
function released11261Proof(entry){
 const r=entry?.row,b=r?.error_messages,a=b?.SM_Factory_Supabase_Approval_Receipt,p=b?.Studio_3466_Stale_Music_Hold_Resolution_v1;
 return r?.output_number===11261&&r.airtable_record_id==="recCdUyGSbCgELtlD"&&entry.profileId==="recF7UAn0LkMZZrWZ"&&
 r.content_item_airtable_id==="rec0gE5IoTuSoqy5E"&&r.platform==="TikTok"&&r.platform_output_type==="TikTok Video"&&
 r.publish_hold_reason==null&&r.publish_hold_source==="pipeline"&&r.publish_hold_release_actor==="chatgpt_assistant_owner_requested_release_3017"&&
 ms(r.publish_hold_set_at)===ms("2026-11-25T02:55:05.917248Z")&&ms(r.publish_hold_released_at)===ms("2026-11-25T20:18:31.152119Z")&&
 a?.request_id==="7871ea2c-aa48-44f3-be0b-697f11975974"&&ms(a.approved_at)>ms(r.publish_hold_released_at)&&
 r.final_file_url==="https://drive.google.com/file/d/1Li-6FcUa5UtNHw9MrCKSfBeDJY-7Nh68/view"&&
 r.studio_preview_url==="https://media.chicagoshining.com/studio/previews/recv2FiOR2Cirmjq2/jobs/job-20261125132612-6ac29309.mp4"&&r.render_total_frames===900&&
 p?.version==="3466-stale-music-hold-resolution-v1"&&p.audio_proof_run==="46577895066"&&p.duration_verified===true&&
 p.original_audio_preserved===true&&p.creative_changed===false&&p.schedule_authority_changed===false&&p.provider_writes===0&&
 p.final_sha256==="25a850c8aec0926f8fbc9bbaaf66ae399864345579ae970767918f22daf749f5"&&
 ms(p.original_hold_set_at)===ms(r.publish_hold_set_at)&&ms(p.original_hold_released_at)===ms(r.publish_hold_released_at)&&ms(p.original_approval_at)===ms(a.approved_at);
}
// Exact, previously formally released duration-only holds, independently
// checked against original approved final bytes and both selected audio signals.
// Raw source and render-input hash representations remain distinct evidence.
const RELEASED_AUDIO_3466=[{"n":11232,"rid":"rec6guUOaK2BWOI5U","profile":"recpNlNn6U6eq0M9r","content":"recG0b34XYwYWggTp","held":"2026-11-25T02:11:51.870Z","released":"2026-11-25T20:18:31.117Z","approved":"2026-11-26T13:22:16.354Z","request":"070f376b-0754-4cbd-83a7-6acf69190004","due":"2026-12-13T08:31:00.000Z","final":"https://drive.google.com/file/d/1LsOKr-i0vgCEZ1Y17NzqRptDzzI2HFUa/view","preview":"https://media.chicagoshining.com/studio/previews/rec9QBtII1D3mQize/jobs/job-20261125065416-b41da04f.mp4","sha":"f2aac0c9ef21e3d36eb283ea1247cc2ef90d9a895e20d284c55ceabf7fb7336a","music":"recu1x77Gy50AlYLI","voice":"https://drive.google.com/uc?id=1kC3r_zk6lcMQZRXUnT22mkaSmDOCmt19&export=download","music_sha":"ea5905d81dfa46d2a038164bff112a5713fd445d4bf658218f7ec7b179e757f8","voice_sha":"ee4a5ebc745c6d2342aebcf54ae001581d4a25fb5a5466cef462607c6b0b274a"},{"n":11266,"rid":"recdQfNKS3NDaeu5a","profile":"recgtK8Z7eNADNtVy","content":"rec1LmWHV6VvfdXp0","held":"2026-11-25T03:00:22.300Z","released":"2026-11-25T20:18:31.158Z","approved":"2026-11-26T13:23:31.158Z","request":"070f376b-0754-4cbd-83a7-6acf69190004","due":"2026-12-19T08:31:00.000Z","final":"https://drive.google.com/file/d/17WH3ddVp-qvcmoCDGLjfP-aVgVPhLCmr/view","preview":"https://media.chicagoshining.com/studio/previews/recB1EBNPlsSH2wic/jobs/job-20261125132434-a0b2afff.mp4","sha":"c120da85c993d9aba6b663734faf711787ff81c111576d2d848f8d514dae3a44","music":"recu1x77Gy50AlYLI","voice":"https://drive.google.com/uc?id=1lHPNwvW95PSxfXnPYIVqLdOVX4V0qsh3&export=download","music_sha":"ea5905d81dfa46d2a038164bff112a5713fd445d4bf658218f7ec7b179e757f8","voice_sha":"5dc920352c6c9179e2dc9f34c3da7a30e6842b15297c5862b9e7a4eade6f1e4d"},{"n":11279,"rid":"recLDCj7yGlQdInJJ","profile":"recF7UAn0LkMZZrWZ","content":"recgBtukVbv5vAMzS","held":"2026-11-25T03:05:04.319Z","released":"2026-11-25T20:18:31.165Z","approved":"2026-11-26T06:22:47.948Z","request":"7871ea2c-aa48-44f3-be0b-697f11975974","due":"2026-12-02T06:15:00.000Z","final":"https://drive.google.com/file/d/1xJcIkByaLsAU_U9tZprAA8zfNlaTfYfO/view","preview":"https://media.chicagoshining.com/studio/previews/recIPUcKbblldktuo/jobs/job-20261125120138-0cd73f47.mp4","sha":"8c03e92a49c65edc11fb6c77bff49920527e678842b56a3d5ab9c3620171e512","music":"receQJXFhy6T5Q2XT","voice":"https://drive.google.com/uc?id=1ZNKQ45eAYT_ZiHZ-S6e3D3sjUbgIucDz&export=download","music_sha":"23cbddf6e7f04ec7f9308c55830314507cec1ea077123bca0887741b01433931","voice_sha":"2ac21f5975f08a7826b600aaa2d4c19de6c54abd131e4a7bb5bb511c49a04af2"},{"n":11314,"rid":"rectAMY2i0IqdJijk","profile":"recpNlNn6U6eq0M9r","content":"recQnOwB4Qg9FHIup","held":"2026-11-25T04:00:33.373Z","released":"2026-11-25T20:18:31.187Z","approved":"2026-11-26T13:27:31.895Z","request":"0f84471f-514e-4c8f-8096-345b4828111f","due":"2026-12-17T08:31:00.000Z","final":"https://drive.google.com/file/d/16Gtwzi_U9f27o6iET6x3fb09JeFZbGYy/view","preview":"https://media.chicagoshining.com/studio/previews/recdO6F0E2rIsoUu6/jobs/job-20261125144127-c91288c5.mp4","sha":"49b8dfea9eef9f0e2ace5b36212ae667ddd6438d87f040c277c5443b2748fd18","music":"rec2Tv0guQNHkcACP","voice":"https://drive.google.com/uc?id=152c2-Ot0kEab3mP9IzHWRXlAUdKxtulo&export=download","music_sha":"2452b616bec92e45e03d6d60be9c5f6775dae75d9696c27c0a38c404a70edd4b","voice_sha":"a1e93c69d3010b3640eefa9483bfde3ccc340ccaef7c588a4ea91cb6c5ba454f"},{"n":11339,"rid":"reccS9JI9e5j0nKUp","profile":"recpNlNn6U6eq0M9r","content":"recs0vBdT1jmUIWL0","held":"2026-11-25T04:01:42.566Z","released":"2026-11-25T20:18:31.230Z","approved":"2026-11-26T13:22:57.193Z","request":"0f84471f-514e-4c8f-8096-345b4828111f","due":"2026-12-14T08:31:00.000Z","final":"https://drive.google.com/file/d/13ihaa4b8iSrxBv2adbHWcxRUBsWOudu5/view","preview":"https://media.chicagoshining.com/studio/previews/recrYAgLe1h1HIWzs/jobs/job-20261125145346-0b0386cd.mp4","sha":"cd86ecce9c3f01c117b6fa8fd3e3b70237ac2a778f15fa8f68ea29163eb80da8","music":"rec2Tv0guQNHkcACP","voice":"https://drive.google.com/uc?id=1PJlDeoK6J7xJ_PnZLoJkXywKoxpe1gLi&export=download","music_sha":"2452b616bec92e45e03d6d60be9c5f6775dae75d9696c27c0a38c404a70edd4b","voice_sha":"64d218de4d00c5330494d87b798f6088009b564f5cd35e0362fe703ee67c81af"}];
function releasedFiveAudioProof(entry){
 const r=entry?.row,b=r?.error_messages||{},a=b.SM_Factory_Supabase_Approval_Receipt,p=b.Studio_3466_Stale_Music_Hold_Resolution_v2;
 const x=RELEASED_AUDIO_3466.find(x=>x.n===r?.output_number);
 return !!x&&r.airtable_record_id===x.rid&&entry.profileId===x.profile&&r.content_item_airtable_id===x.content&&
 r.platform==="TikTok"&&r.platform_output_type==="TikTok Video"&&r.publish_hold_reason==null&&
 r.publish_hold_source==="pipeline"&&r.publish_hold_release_actor==="chatgpt_assistant_owner_requested_release_3017"&&
 ms(r.publish_hold_set_at)===ms(x.held)&&ms(r.publish_hold_released_at)===ms(x.released)&&
 a?.request_id===x.request&&ms(a.approved_at)===ms(x.approved)&&ms(a.approved_at)>ms(r.publish_hold_released_at)&&
 ms(r.scheduled_post_date)===ms(x.due)&&r.final_file_url===x.final&&r.studio_preview_url===x.preview&&r.render_total_frames===900&&
 b.Selected_Music_Media_Asset_ID===x.music&&b.Voiceover_URL===x.voice&&
 p?.version==="3466-five-released-audio-v1"&&p.evidence_commit==="ba5b5bc922b7131d3b4e7c967c40ecea010e1f68"&&p.audio_proof_run==="46584030981"&&
 p.duration_verified===true&&p.music_signal_proven===true&&p.voiceover_signal_proven===true&&p.original_audio_preserved===true&&
 p.creative_changed===false&&p.schedule_authority_changed===false&&p.provider_writes===0&&
 p.raw_render_input_hash_equivalence_proved===false&&p.final_sha256===x.sha&&p.music_sha256===x.music_sha&&p.original_voice_sha256===x.voice_sha&&
 ms(p.original_hold_set_at)===ms(x.held)&&ms(p.original_hold_released_at)===ms(x.released)&&ms(p.original_approval_at)===ms(x.approved);
}
// #3466 exact owner-reviewed replacement, not a new Factory approval.
// The original source hold was formally released before the genuine Factory
// approval. Only the exact corrected master plus verified immutable preview
// can use this one historical same-slot admission.
const METROMOVER_APPROVED_SHA="07d36cb552fd0e051c6c5a0b3ac785ab80f703194de87c29a0d956b80abbfe32";
const METROMOVER_APPROVED_FILE="1Y-2fbH2bfKZDRusYsf3aKSbuyHgLK3An";
const METROMOVER_PREVIEW="https://media.chicagoshining.com/studio/previews/rec5Uan8VDPoYosN5/approved-repair/"+METROMOVER_APPROVED_SHA+".mp4";
const METROMOVER_VOICE="1RZ2Mjg97XOJ9nCfHNkIinRa_JICmQGV2";
const METROMOVER_VOICE_SHA="3965724e804537538d2a2023cf3e37000f35e400d90d854c013cad3a317a7fcb";
const METROMOVER_SCENES=[["recz9142WxC5qA5pi","1pqXXgO5S1pozj1ffACqfJbOJdnS04RYQ",0,86],["recrcih1PuLImLHr2","1nG8w5u5G-x0i3lHvxx8MWq-6qwwAcTbe",86,97],["recxaJwmf1psfKSYy","1CKaWsror-Etgm3UvGgjiJ4xQ0bnKEYDe",183,84],["rectS4r7n24u4Vz7T","1ZrQ-uvlXKg6dWx84j9KEpJYtaafyQiTy",267,97],["recHi77HuixtLIYCs","1Ojj9sdYsEFFAMcSmqU60lu2ONbjT0417",364,85],["recBOMT5QwhVc7OgU","10rMP14qiYBchz4HqNr9bs-PxVLllariS",449,96],["reccqlSsdFW4k5rc3","1CYHvul5gwUr8UzUjSTlweVwBaDdczsNj",545,86],["recrod8Yah8rhDDdF","1M847skUYddHF6ckcWmskAxnc608Q-8UP",631,85],["recTOcMAH5ucqbZ8M","19FbkcuscI2eCtm4w8t7jh6HuXD_pFqry",716,96],["recJj7SlRQEWhMuLg","1BiSbCrQvq-PgFpzvKP5rKoZd3gosFmlz",812,88]];
function releasedMetromoverProof(entry){
 const r=entry?.row,b=r?.error_messages||{},a=b.SM_Factory_Supabase_Approval_Receipt,p=b.Studio_3466_Metromover_Promotion_Proof_v1,o=b.Studio_3466_Metromover_Owner_Acceptance_v1,c=b.Studio_3466_Metromover_Render_v1;
 const selected=r?.selected_assets?.selected_clips,render=r?.render_clip_list;
 const exactSceneOrder=Array.isArray(selected)&&Array.isArray(render)&&
 JSON.stringify(selected.map(x=>[x.media_asset_record_id,x.google_drive_file_id]))===JSON.stringify(METROMOVER_SCENES.map(x=>x.slice(0,2)))&&
 JSON.stringify(render.map(x=>[x.mediaAssetRecordId,x.googleDriveFileId,x.startFrame,x.durationFrames]))===JSON.stringify(METROMOVER_SCENES);
 return r?.output_number===11307&&r.airtable_record_id==="rec5Uan8VDPoYosN5"&&entry.profileId==="recpNlNn6U6eq0M9r"&&
 r.content_item_airtable_id==="recKTD3ZnQpNxxvgH"&&r.platform==="TikTok"&&r.platform_output_type==="TikTok Video"&&
 r.publish_hold_reason==null&&r.publish_hold_source==="pipeline"&&r.publish_hold_release_actor==="chatgpt_assistant_owner_requested_release_3017"&&
 ms(r.publish_hold_set_at)===ms("2026-11-25T04:00:17.177494Z")&&ms(r.publish_hold_released_at)===ms("2026-11-25T20:18:31.176663Z")&&
 a?.request_id==="c926cf36-e993-42c9-816c-b0366265641f"&&ms(a.approved_at)===ms("2026-11-26T13:21:49.974Z")&&ms(a.approved_at)>ms(r.publish_hold_released_at)&&
 ms(r.scheduled_post_date)===ms("2026-12-12T08:31:00Z")&&ms(r.studio_scheduled_at)===ms(r.scheduled_post_date)&&
 r.final_file_url==="https://drive.google.com/file/d/"+METROMOVER_APPROVED_FILE+"/view"&&r.studio_preview_url===METROMOVER_PREVIEW&&
 r.output_title==="Miami Metromover: A 30-Second Guide"&&r.render_total_frames===900&&r.selected_clip_count===10&&exactSceneOrder&&
 b.Final_File_ID===METROMOVER_APPROVED_FILE&&b.Voiceover_URL==="https://drive.google.com/uc?id="+METROMOVER_VOICE+"&export=download"&&
 b.Selected_Music_Media_Asset_ID==="recu1x77Gy50AlYLI"&&
 o?.creative_accepted===true&&o.source==="owner_chat_review"&&o.factory_submission_claimed===false&&o.file_id===METROMOVER_APPROVED_FILE&&o.sha256===METROMOVER_APPROVED_SHA&&
 c?.state==="private_review_ready"&&c.video?.file_id===METROMOVER_APPROVED_FILE&&c.video?.sha256===METROMOVER_APPROVED_SHA&&c.audio?.file_id===METROMOVER_VOICE&&c.audio?.sha256===METROMOVER_VOICE_SHA&&
 c.new_voice_signal_proven===true&&c.old_voice_signal_proven===false&&c.music_signal_proven===true&&c.visual_order_preserved===true&&
 p?.version==="3466-metromover-promotion-proof-v1"&&p.state==="promoted"&&p.output_record_id===r.airtable_record_id&&p.file_id===METROMOVER_APPROVED_FILE&&p.sha256===METROMOVER_APPROVED_SHA&&
 p.voice_file_id===METROMOVER_VOICE&&p.voice_sha256===METROMOVER_VOICE_SHA&&p.preview_url===METROMOVER_PREVIEW&&p.bytes===5335660&&
 p.full_byte_match===true&&p.range_verified===true&&p.frames===900&&p.duration_seconds===30&&p.original_backup_verified===true&&
 p.stage_commit==="5bd62634beb6edc441a4b7c8dbe77efef104f2bb"&&/^[0-9]+$/.test(String(p.stage_run_id||""))&&p.creative_accepted===true&&p.provider_writes===0&&p.schedule_changed===false&&
 p.original_final_sha256==="251f1f52afcfccdcb53327c5384b72ba7ae387619258ab99933e7c8113e6eea8"&&
 ms(p.original_hold_set_at)===ms(r.publish_hold_set_at)&&ms(p.original_hold_released_at)===ms(r.publish_hold_released_at)&&ms(p.original_approval_at)===ms(a.approved_at);
}
function releasedHistoricalTikTokProof(entry){return released11261Proof(entry)||releasedFiveAudioProof(entry)||releasedMetromoverProof(entry);}

function authenticatedPreRolloutTikTok(entry,due){
 const r=entry?.row,b=r?.error_messages||{},a=b.SM_Factory_Supabase_Approval_Receipt,approved=ms(a?.approved_at);
 return r?.platform==="TikTok"&&["TikTok Video","TikTok Slideshow"].includes(r.platform_output_type)&&
 a?.authority==="supabase"&&a.actor_provenance==="authenticated_factory_submission"&&id(a.approval_actor_record_id)&&
 a.output_record_id===r.airtable_record_id&&a.profile_record_id===entry.profileId&&Number(a.output_number)===Number(r.output_number)&&
 a.scheduled===true&&a.published===false&&a.tiktok_forward_schedule==null&&a.tiktok_photo_package==null&&
 /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(a.request_id||""))&&
 Number.isFinite(approved)&&approved<TIKTOK_AUTHENTICATED_PRE_ROLLOUT&&approved<=due&&ms(b.Review_Decision_At)===approved&&
 ms(a.scheduled_for)===due&&ms(r.studio_scheduled_at)===due&&
 Number(b.Studio_Publish_Dispatch_Count||0)===0&&!has(b.Studio_Publish_Dispatch_At)&&
 (!r.publish_hold_set_at&&!r.publish_hold_released_at||releasedHistoricalTikTokProof(entry));
}
// #3466: the original frozen archival record is reconciled once against
// canonical Supabase. The production runtime never reads the archive.
// The exact original same-slot hold note is positive pre-provider evidence;
// no note-less historical record can enter this compatibility route.
export function archivedFutureTikTokHold(entry,due){
 const r=entry?.row,b=r?.error_messages||{},p=b.Studio_3466_Archived_Future_Hold_Evidence_v1;
 const dispatch=ms(b.Studio_Publish_Dispatch_At),approved=ms(b.Review_Decision_At);
 const note=/^held until (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)$/.exec(String(b.Studio_Publish_Dispatch_Note||""));
 return r?.platform==="TikTok"&&["TikTok Video","TikTok Slideshow"].includes(r.platform_output_type)&&
 p?.version==="3466-future-archived-hold-v1"&&p.source==="frozen_archive_exact_match"&&/^[a-f0-9]{40}$/.test(p.evidence_commit||"")&&
 p.output_record_id===r.airtable_record_id&&p.output_number===r.output_number&&p.profile_record_id===entry.profileId&&
 p.content_item_id===r.content_item_airtable_id&&p.output_type===r.platform_output_type&&
 p.archived_dispatch_note===b.Studio_Publish_Dispatch_Note&&!!note&&ms(note[1])===due&&ms(p.scheduled_for)===due&&
 (!has(r.studio_scheduled_at)||ms(r.studio_scheduled_at)===due)&&
 Number.isFinite(dispatch)&&Number.isFinite(approved)&&dispatch>=approved&&dispatch-approved<=30000&&dispatch+900000<due&&
 ms(p.dispatch_at)===dispatch&&ms(p.approved_at)===approved&&Number(b.Studio_Publish_Dispatch_Count)===1&&
 b.SM_Factory_Supabase_Approval_Receipt==null&&p.archive_native_evidence_absent===true&&
 p.approved_title===r.output_title&&p.approved_caption===r.output_caption&&
 p.final_file_url===(r.final_file_url??null)&&p.studio_preview_url===(r.studio_preview_url??null)&&p.asset_revision===(r.asset_set_revision??null)&&
 (r.platform_output_type!=="TikTok Slideshow"||(p.selected_url===b.Selected_Clip_1_URL&&p.clip_url===b.Clip_1_URL))&&
 p.historical_nonpublication_proved===false&&p.schedule_authority_changed===false;
}
// Four exact historical rebookings: current canonical approved clocks are
// adopted under the owner's current reconciliation request. Never represent
// the archived hold's original date as the current slot or a modern ledger.
const REBOOKED_TIKTOK_3466=[{"n":5817,"rid":"recjpDrGA3jWxACKZ","profile":"recpNlNn6U6eq0M9r","content":"recDlEZVG98aSV33Z","due":"2026-12-10T08:31:00.000Z","rebooked":"2026-11-22T22:49:49.558Z","archiveLast":"2026-11-22T17:30:00.000Z","approval":"2026-10-18T15:17:23.049Z","dispatch":"2026-10-18T15:17:29.804Z","note":"held until 2026-11-17T16:30:00.000Z","final":"https://drive.google.com/file/d/1A-PKIhSaH6-LMfAF1L_d9DNQun-xzlsF/view","preview":"https://media.chicagoshining.com/studio/previews/recuuu8DJovkRRDQu/jobs/job-20261018071219-dce7462a.mp4","title":"Wynwood Walls Color Rush","caption":"Craving a burst of Miami color? Wynwood Walls is an open-air gallery of world-class murals—perfect for a quick photo walk and fresh inspo. Save this for your next trip and tell me which artist you’re hunting down first.\n\n#Miami #WynwoodWalls #Wynwood #StreetArt #MiamiTravel","assetRevision":null},{"n":5952,"rid":"rec20LJhZOlq36cbM","profile":"recgtK8Z7eNADNtVy","content":"reclg1EfpCswFCgSh","due":"2026-12-16T08:31:00.000Z","rebooked":"2026-11-22T22:49:20.696Z","archiveLast":"2026-11-22T16:30:00.000Z","approval":"2026-10-18T16:53:08.217Z","dispatch":"2026-10-18T16:53:10.410Z","note":"held until 2026-11-17T21:30:00.000Z","final":"https://drive.google.com/file/d/1fPM4bwucRrxF3Z0srC7GgOVZNhUqwt-N/view","preview":"https://media.chicagoshining.com/studio/previews/reckgVpvslt6VRCsy/jobs/job-20261018092903-78233f18.mp4","title":"High Line, Big Change","caption":"From rail line to sky garden—the west side glow-up is real. Walk the High Line and then dive into world-class art, markets, parks, and skyline views all around it. Save this for your next NYC day and tell me which stop you’re hitting first.\n\n#HighLine #NewYorkCity #HudsonYards #LittleIsland #ChelseaMarket","assetRevision":null},{"n":6049,"rid":"recprnyq5vijzhyL7","profile":"recgtK8Z7eNADNtVy","content":"recPvnnBNqmtBT4aJ","due":"2026-12-17T08:31:00.000Z","rebooked":"2026-11-22T22:49:20.699Z","archiveLast":"2026-11-22T21:30:00.000Z","approval":"2026-10-18T16:38:35.192Z","dispatch":"2026-10-18T16:38:38.158Z","note":"held until 2026-11-18T10:30:00.000Z","final":"https://drive.google.com/file/d/18BKFnJQoO3Z1j7Zb4j7wtOy8KTvV20x2/view","preview":"https://media.chicagoshining.com/studio/previews/recn7JCYveBzFHKqw/jobs/job-20261018145643-499b7848.mp4","title":"Museum Mile Architecture","caption":"🏛️ NYC’s Museum Mile is a showcase of grand facades—from Beaux-Arts icons to bold modern statements. Stroll Fifth Ave and look up; the details tell the city’s story.\nWhich building stops you in your tracks? Save this for your next architecture walk.\n\n#NewYorkCity #MuseumMile #NYCArchitecture #UpperEastSide #TravelNYC","assetRevision":null},{"n":6645,"rid":"reciRJvbNuaHH8bFP","profile":"recpNlNn6U6eq0M9r","content":"rec4Qk4XyEbawqIAq","due":"2026-12-11T08:31:00.000Z","rebooked":"2026-11-22T22:49:49.559Z","archiveLast":"2026-11-22T21:30:00.000Z","approval":"2026-10-19T21:01:42.070Z","dispatch":"2026-10-19T21:01:44.082Z","note":"held until 2026-11-22T21:30:00.000Z","final":"https://drive.google.com/file/d/1pYAKFJ6FfblJySAM77GgxakumN8Uo_Cl/view","preview":"https://media.chicagoshining.com/studio/previews/recGTZ3sGyx9KfUTd/jobs/job-20261019202356-d1166e22.mp4","title":"Vizcaya Museum and Gardens, Miami, Florida 4","caption":"Escape into Old World glamour at Vizcaya Museum and Gardens—bayfront views, ornate rooms, and lush Italian-style terraces make it a dreamy break from Miami’s buzz. Save this for your next Miami day trip and share your favorite spot when you visit.\n\n#Miami #VizcayaMuseum #CoconutGrove #MiamiTravel #HistoricHomes","assetRevision":null}];
function rebookedFutureTikTokHold(entry,due){
 const r=entry?.row,b=r?.error_messages||{},p=b.Studio_3466_Rebooked_Future_Hold_Evidence_v1;
 const x=REBOOKED_TIKTOK_3466.find(x=>x.n===r?.output_number);
 if(!x)return false;
 const originalHold=ms(x.note.slice(11)),dispatch=ms(x.dispatch),approved=ms(x.approval),last=ms(x.archiveLast),rebooked=ms(x.rebooked);
 return r.airtable_record_id===x.rid&&entry.profileId===x.profile&&r.content_item_airtable_id===x.content&&
 r.platform==="TikTok"&&r.platform_output_type==="TikTok Video"&&r.render_status==="Rendered"&&
 ms(x.due)===due&&ms(r.studio_scheduled_at)===due&&
 Number.isFinite(originalHold)&&dispatch>=approved&&dispatch-approved<=30000&&originalHold>dispatch+900000&&last>=originalHold&&rebooked>last&&due>rebooked&&
 Number(b.Studio_Publish_Dispatch_Count)===1&&ms(b.Studio_Publish_Dispatch_At)===dispatch&&ms(b.Review_Decision_At)===approved&&b.Studio_Publish_Dispatch_Note===x.note&&
 b.SM_Factory_Supabase_Approval_Receipt==null&&r.final_file_url===x.final&&r.studio_preview_url===x.preview&&r.output_title===x.title&&r.output_caption===x.caption&&(r.asset_set_revision??null)===x.assetRevision&&
 p?.version==="3466-current-slot-reconciliation-v1"&&p.evidence_commit==="c83ed72d44bf9db9de93a3027f50e3870bc4d837"&&
 p.source==="owner_requested_current_slot_reconciliation"&&p.fence_lane_audit==="46583376984"&&
 p.output_record_id===x.rid&&p.output_number===x.n&&p.profile_record_id===x.profile&&p.content_item_id===x.content&&
 p.archived_dispatch_note===x.note&&ms(p.archived_last_schedule)===last&&ms(p.observed_canonical_rebook_at)===rebooked&&ms(p.scheduled_for)===due&&
 p.archive_native_evidence_absent===true&&p.historical_nonpublication_proved===false&&p.original_rebook_receipt_recovered===false&&p.schedule_changed===false;
}
export function originalLegacyScheduleAuthority(entry,lane,{existingTikTok=false}={}) {
  const r=entry?.row,f=entry?.record?.fields||{},a=f.SM_Factory_Supabase_Approval_Receipt;
  const due=ms(r?.scheduled_post_date),approved=ms(a?.approved_at);
  if(!r||!id(r.airtable_record_id)||entry.record?.id!==r.airtable_record_id||
    !id(entry.profileId)||!id(r.content_item_airtable_id)||!Array.isArray(f.Content_Profile)||f.Content_Profile.length!==1||f.Content_Profile[0]!==entry.profileId||
    r.do_not_publish!==false||r.auto_publish_enabled!==true||r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||
    r.publish_method!=="Automated"||r.publish_hold_reason||((r.publish_hold_set_at||r.publish_hold_released_at)&&!(existingTikTok&&releasedHistoricalTikTokProof(entry)))||
    r.test_run_id||r.published_at||r.platform_post_url||!Number.isFinite(due)||ms(f.Scheduled_Post_Date)!==due||
    f.SM_3159_Outage_MAE_Receipt!=null||f.Studio_Overdue_MAE_Recovery_Receipt!=null||
    !lane?.ok||lane.bypass||lane.quarantine||lane.lane?.content_profile_id!==entry.profileId||
    lane.lane?.platform!==String(r.platform).toLowerCase()||lane.lock?.owner_operation_id||
    (lane.active_reservation&&lane.active_reservation.committed!==true)||!Array.isArray(lane.recent_reservations)||
    lane.recent_reservations.some(x=>x.platform_output_record_id===r.airtable_record_id||ms(x.scheduled_iso)===due))
    return false;
  const originalHold=exactOriginalScheduledHold(entry.record,{existingTikTok})&&
    (!has(r.studio_scheduled_at)||ms(r.studio_scheduled_at)===due);
  const legacyReceipt=a?.authority==="supabase"&&a.scheduled===true&&a.published===false&&
    a.output_record_id===r.airtable_record_id&&a.profile_record_id===entry.profileId&&
    Number(a.output_number)===Number(r.output_number)&&a.actor_provenance==null&&a.approval_actor_record_id==null&&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(a.request_id||""))&&
    Number.isFinite(approved)&&approved<LEGACY_APPROVAL_CUTOFF&&approved<=due&&
    ms(a.scheduled_for)===due&&ms(r.studio_scheduled_at)===due&&
    (r.platform!=="YouTube"||ms(r.youtube_scheduled_publish_at)===due);
  return originalHold||legacyReceipt||(existingTikTok&&(authenticatedPreRolloutTikTok(entry,due)||archivedFutureTikTokHold(entry,due)||rebookedFutureTikTokHold(entry,due)));
}
export function freshVideoReservationMatches(entry,lane,{existingTikTok=false}={}){
  const r=entry?.row;
  if(!r||lane?.ok!==true||lane.bypass||lane.quarantine||
    lane.lane?.content_profile_id!==entry.profileId||lane.lane?.platform!==String(r.platform).toLowerCase()||
    !Array.isArray(lane.recent_reservations))return false;
  if(r.error_messages?.[HISTORICAL_RECEIPT])return historicalLedgerMatches(entry,lane,r.error_messages[HISTORICAL_RECEIPT]);
  if(r.airtable_record_id===REVIEWED_REPAIR_ID){
    const proof=reviewedRepairEvidence(entry.record,{committed:true});
    return proof.ok&&!!reviewedRepairLedgerReceipt(entry,lane,proof.receipt);
  }
  const matches=lane.recent_reservations.filter(x=>x.platform_output_record_id===r.airtable_record_id);
  // An authenticated explicit command must have its own exact committed
  // ledger entry; never use a stale Factory slot or virgin bypass.
  if(explicitPublishNowReceiptAligned(entry.record)){
    const command=entry.record.fields[PUBLISH_NOW_RECEIPT];
    return !lane.lock?.owner_operation_id&&matches.filter(x=>
      x.output_type===r.platform_output_type&&x.content_item_id===r.content_item_airtable_id&&
      ms(x.scheduled_iso)===ms(r.scheduled_post_date)&&
      x.reservation_id===r.airtable_record_id+"::"+command.operation_id&&
      Number(x.fencing_generation)>0&&Number.isFinite(ms(x.committed_timestamp))).length===1;
  }
  if(matches.length===0)return originalLegacyScheduleAuthority(entry,lane,{existingTikTok});
  // Chicago/calendar MAE can leave several ledger rows for one output. Admit when
  // exactly one row matches the current due (3519/2885 chicago@01:23 + due@03:27).
  const dueAligned=matches.filter(x=>x.output_type===r.platform_output_type&&
    x.content_item_id===r.content_item_airtable_id&&
    ms(x.scheduled_iso)===ms(r.scheduled_post_date)&&
    has(x.reservation_id)&&Number(x.fencing_generation)>0&&
    Number.isFinite(ms(x.committed_timestamp)));
  return dueAligned.length===1;
}
export function freshVideoMarker(entry,gate,at,budgetIndex=0){
  return {version:"3159-fresh-video-v1",output_record_id:entry.row.airtable_record_id,profile_id:entry.profileId,
    due_ms:gate.due,asset_revision:entry.row.asset_set_revision??null,
    revision:entry.row.updated_at,target:gate.target,started_ms:at,state:"dispatch_entered",
    ...(budgetIndex===0?{}:{budget_index:budgetIndex}),
    ...(gate.originalHold?{original_scheduled_hold:true}:{}),
    ...(gate.photoCount?{native_photo_count:gate.photoCount}:{}),
    ...(gate.ordinaryPhoto?{ordinary_tiktok_photo:true}:{}),
    ...(gate.ordinaryTiktok?{ordinary_tiktok_lane:true}:{}),
    ...(gate.auditedRebook?{audited_mae_rebook:true}:{}),
    ...(gate.auditedYt0?{audited_yt0_preparation:true}:{}),
    ...(gate.tikTokCatchup?{tiktok_inbox_catchup_3466:true}:{}),
    requires_provider_reconciliation_before_reentry:true};
}
