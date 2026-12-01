// #3159: rebook an explicitly approved, unattempted, outage-missed video.
// No provider action, approval, hold release or legacy schedule fallback.
import { assessFreshSupabasePublish } from "./approved-publish-flow.mjs";
import { WINDOWS_OUTAGE_STARTED_AT } from "./windows-outage-control.mjs";
import {normalFreshGraceScope,NORMAL_FRESH_GRACE_MS} from "./normal-fresh-grace.mjs";
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
import { maeScheduleNextSlot, maeNormalizeHorizonDays, maeNormalizeTimeZone, MAE_SUGGEST_LEAD_MS } from "./mae-schedule.mjs";

export const OUTAGE_MAE_RECEIPT = "SM_3159_Outage_MAE_Receipt";
const supported = new Map([["Facebook",new Set(["Facebook Reel","Facebook Story"])],["Instagram",new Set(["Instagram Reel","Instagram Story"])],["YouTube",new Set(["YouTube Short"])],["TikTok",new Set(["TikTok Video"])]]);
const legacyApprovalCutoff=Date.parse("2026-11-23T00:00:00Z");
const uuid=v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v||""));
// The existing SQL body CAS intentionally admits only the original four
// modern routes. Expanded candidates use the existing bounded exact PATCH,
// never a fallback after an unsuccessful or ambiguous SQL mutation.
export function outageMaeBodyCasSupported(r){
  return ["Facebook Reel","Instagram Reel","YouTube Short","TikTok Video"].includes(r?.platform_output_type)&&
    r?.error_messages?.SM_Factory_Supabase_Approval_Receipt?.actor_provenance==="authenticated_factory_submission";
}
const id = value => /^rec[A-Za-z0-9]{14}$/.test(String(value || ""));
const ms = value => Date.parse(String(value || ""));
const has = value => value !== null && value !== undefined && String(value).trim() !== "";
const deny = reason => ({ok:false,reason});

export function outageUnattemptedEvidence(entry, nowMs) {
  const r=entry?.row, record=entry?.record, b=r?.error_messages;
  if(!r||!record||record.id!==r.airtable_record_id||!id(record.id)||!id(entry.profileId)||
      !r.content_item_id||!r.content_profile_id||!r.updated_at||!b||typeof b!=="object"||Array.isArray(b))
    return deny("canonical_output_identity_required");
  if(!supported.get(r.platform)?.has(r.platform_output_type)||r.render_status!=="Rendered"||
      !has(r.final_file_url)||r.publish_method!=="Automated"||r.do_not_publish!==false||
      r.auto_publish_enabled!==true||r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||
      r.test_run_id||r.published_at||r.platform_post_url||r.publish_hold_reason||b[OUTAGE_MAE_RECEIPT]||
      b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||
      renderingReviewHoldPresent(key=>record.fields?.[key]??b[key]))
    return deny("approved_unheld_rendered_video_required");
  if(r.platform_output_type==="Facebook Story"&&(!/^https:\/\/media\.chicagoshining\.com\//.test(String(r.publish_asset_url||r.studio_preview_url||""))||
      String(r.publish_asset_url||r.studio_preview_url||"")!==String(record.fields?.Publish_Asset_URL||record.fields?.Studio_Preview_URL||"")))
    return deny("facebook_story_public_preview_required");
  const original=ms(r.scheduled_post_date);
  if(!Number.isFinite(nowMs)||!Number.isFinite(original)||original<Date.parse(WINDOWS_OUTAGE_STARTED_AT)||
      original>=nowMs||original!==ms(r.studio_scheduled_at)||
      (r.platform==="YouTube"&&original!==ms(r.youtube_scheduled_publish_at)))
    return deny("exact_outage_missed_slot_required");
  // Keep the ordinary original slot available during its bounded grace.
  // This check also runs under the existing output lease at commit.
  if(normalFreshGraceScope(record)&&nowMs-original<NORMAL_FRESH_GRACE_MS)
    return deny("ordinary_fresh_grace_active");
  const a=b.SM_Factory_Supabase_Approval_Receipt, approved=ms(a?.approved_at), release=ms(r.publish_hold_released_at);
  // Existing genuine pre-provenance canonical receipt, not a fabricated
  // approval actor or inferred approval from a status. Never allow fallback
  // if an actor field is present but invalid or a legacy hold was changed.
  const modern=a?.actor_provenance==="authenticated_factory_submission"&&id(a?.approval_actor_record_id);
  const legacy=a?.actor_provenance==null&&a?.approval_actor_record_id==null&&
    Number.isFinite(approved)&&approved<legacyApprovalCutoff&&uuid(a?.request_id)&&
    !r.publish_hold_set_at&&!r.publish_hold_released_at;
  if(a?.authority!=="supabase"||a.scheduled!==true||a.published!==false||
      a.output_record_id!==record.id||a.profile_record_id!==entry.profileId||
      Number(a.output_number)!==Number(r.output_number)||!has(a.request_id)||
      (!modern&&!legacy)||
      ms(a.scheduled_for)!==original||!Number.isFinite(approved)||approved>original||
      (Number.isFinite(release)&&approved<release))
    return deny("original_authenticated_factory_approval_required");
  if (has(b.Publish_Locked_By)||has(b.Publish_Locked_At)||has(b.Publish_Error_Stage)||has(b.Publish_Error_Message)||
      has(b.Studio_Publish_Dispatch_Note)||has(b.IG_Story_Locked_By)||has(b.IG_Story_Locked_At)||
      (r.platform_publish_response_text!=null&&!["","null","{}","[]"].includes(String(r.platform_publish_response_text).trim()))||
      Number(b.Studio_Publish_Dispatch_Count||0)!==0||Number(b.Publish_Attempt_Count||0)!==0||
      r.platform_publish_response&&Object.keys(r.platform_publish_response).length)
    return deny("previous_attempt_requires_provider_reconciliation");
  const gate=assessFreshSupabasePublish(record,{nowMs});
  if(!gate.eligible||gate.reason!=="fresh_approved_due_unattempted")return deny(gate.reason);
  return {ok:true,original,approval:a};
}

export function planOutageUnattemptedMaeReschedule(entry,{nowMs,timeZone,horizonDays,laneOccupiedMs,platformOccupiedMs,occupancyComplete}={}) {
  const proof=outageUnattemptedEvidence(entry,nowMs);
  if(!proof.ok)return proof;
  if(occupancyComplete!==true||!Array.isArray(laneOccupiedMs)||!Array.isArray(platformOccupiedMs)||
      [...laneOccupiedMs,...platformOccupiedMs].some(t=>!Number.isFinite(t))||
      typeof timeZone!=="string"||timeZone!==maeNormalizeTimeZone(timeZone)||
      !Number.isInteger(horizonDays)||horizonDays!==maeNormalizeHorizonDays(horizonDays))
    return deny("verified_schedule_context_required");
  const r=entry.row;
  const pick=maeScheduleNextSlot({timeZone,now:new Date(nowMs),horizonDays,laneOccupiedMs,platformOccupiedMs,
    leadMs:r.platform==="TikTok"?15*60000:MAE_SUGGEST_LEAD_MS});
  if(!pick.ok||!(ms(pick.iso)>nowMs+MAE_SUGGEST_LEAD_MS))return deny("no_verified_future_mae_slot");
  return {ok:true,scheduled_for:pick.iso,receipt:{
    version:"3159-outage-mae-v1",output_record_id:r.airtable_record_id,profile_record_id:entry.profileId,
    platform:r.platform,output_type:r.platform_output_type,original_scheduled_at:new Date(proof.original).toISOString(),
    original_approval_request_id:proof.approval.request_id,original_approved_at:proof.approval.approved_at,
    planned_at:new Date(nowMs).toISOString(),scheduled_for:pick.iso,time_zone:timeZone,
  }};
}
