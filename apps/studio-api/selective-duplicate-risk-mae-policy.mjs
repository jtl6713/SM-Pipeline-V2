// #3096 owner-authorized selective duplicate-risk canary, planning only.
// Historical ambiguity is the ONLY relaxed predicate. This module never writes,
// creates a provider operation, alters an approval, or activates a canary.
// Callers must supply trusted protected evidence, not user-editable output bags.
import { maeScheduleNextSlot, maeNormalizeTimeZone, maeNormalizeHorizonDays, MAE_SUGGEST_LEAD_MS, maeIsBlackoutLocalTime } from "./mae-schedule.mjs";
export const CANARY_AUTHORIZATION = Object.freeze({
  issue_comment: "7263301867", limit: 5,
  // The initial exact scope recorded in the coordinated #3096 ledger.
  ids: Object.freeze({
    recqtFaNF31vpwVDg: 6096, recihhBFBVmNvvKl0: 6330,
    recVSCpE6R1cJUREd: 7052, recXkErYPz9yQVynr: 7071,
    rec0DFc1iYQcrZSlp: 7819
  })
});
const version="3096-selective-duplicate-risk-v1";
const no=reason=>({ok:false,reason});
const ms=v=>Date.parse(String(v??""));
const same=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const present=v=>v!=null&&String(v).trim()!=="";
const digest=v=>/^[a-f0-9]{64}$/.test(String(v??""));
const receipt=v=>v!=null&&v!==false&&(typeof v==="object"?Object.keys(v).length>0:!["","{}","[]","null"].includes(String(v).trim()));
const rec=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v??""));
const exactScope=(ids)=>Array.isArray(ids)&&ids.length===CANARY_AUTHORIZATION.limit&&new Set(ids).size===ids.length&&ids.every(x=>Object.hasOwn(CANARY_AUTHORIZATION.ids,x));
const activeFields=["Publish_Locked_By","Publish_Locked_At","IG_Story_Locked_By","IG_Story_Locked_At","YouTube_Upload_Job_ID","Platform_Post_ID","Platform_Media_ID","YouTube_Video_ID","IG_Story_Container_ID","Instagram_Reel_Container_ID","IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID","TikTok_Draft_Publish_ID","FB_Slideshow_Meta_Video_ID","Manual_Published_URL","Publish_Error_Stage","Publish_Error_Message"];
export function assessSelectiveDuplicateRisk(entry,evidence,{nowMs,enabled=false,scopeIds=[],committedIds=[]}={}){
  const r=entry?.row,b=r?.error_messages;
  if(enabled!==true)return no("canary_disabled");
  if(!exactScope(scopeIds)||!Array.isArray(committedIds)||new Set(committedIds).size!==committedIds.length||committedIds.length>=CANARY_AUTHORIZATION.limit||committedIds.some(id=>!scopeIds.includes(id)))return no("canary_scope_invalid_or_exhausted");
  const id=r?.airtable_record_id;
  if(!rec(id)||!scopeIds.includes(id)||CANARY_AUTHORIZATION.ids[id]!==r.output_number||committedIds.includes(id)||
     entry.record?.id!==id||!rec(entry.profileId)||!rec(r.content_item_airtable_id)||!r.id||!r.updated_at||!b||typeof b!=="object"||Array.isArray(b))
    return no("exact_canary_identity_required");
  const due=ms(r.scheduled_post_date),approved=ms(b.Review_Decision_At);
  if(!Number.isFinite(nowMs)||!Number.isFinite(due)||due>=nowMs||!Number.isFinite(approved)||approved>due||
     r.platform!=="YouTube"||r.platform_output_type!=="YouTube Short"||
     r.output_status!=="Approved for Publishing"||r.review_status!=="Approved"||
     r.publish_status!=="Ready to Schedule"||r.publish_method!=="Automated"||r.render_status!=="Rendered"||
     r.auto_publish_enabled!==true||r.do_not_publish!==false||r.publish_retry_eligible===false||r.test_run_id||
     r.publish_hold_reason||r.publish_hold_set_at||r.publish_hold_released_at||r.publish_next_retry_at||
     !present(r.final_file_url)||!present(r.publish_asset_url)||!present(r.output_title)||!present(r.output_caption)||
     b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||b.Studio_Render_Review_Hold_Active===true||
     b.SM_Factory_Supabase_Approval_Receipt||b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
     b.Studio_3096_Selective_Duplicate_Risk_Receipt)
    return no("canary_original_approval_or_state_changed");
  if(r.published_at||r.platform_post_url||receipt(r.platform_publish_response)||receipt(r.platform_publish_response_text)||
     activeFields.some(k=>present(b[k])||present(entry.record?.fields?.[k]))||receipt(b.YouTube_Response_JSON))
    return no("saved_provider_identity_or_operation");
  const check=evidence?.checked_at,checkMs=ms(check);
  if(evidence?.authorization_issue_comment!==CANARY_AUTHORIZATION.issue_comment||
     evidence?.output_record_id!==id||evidence?.profile_record_id!==entry.profileId||
     evidence?.content_item_id!==r.content_item_airtable_id||evidence?.row_updated_at!==r.updated_at||
     evidence?.original_approved_at!==b.Review_Decision_At||!same(evidence?.original_scheduled_at,r.scheduled_post_date)||
     !Number.isFinite(checkMs)||checkMs>nowMs||nowMs-checkMs>5*60000)
    return no("fresh_protected_exact_evidence_required");
  const p=evidence.provider,m=evidence.media;
  if(p?.owner_inventory_complete!==true||p?.owner_verified!==true||p?.historical_reconciliation_completed!==true||
     p?.known_successful!==false||p?.saved_remote_id!==false||p?.unresolved_remote_candidates!==0||
     p?.active_operations_verified_absent!==true||p?.initial_fence_observation!=="not_found"||
     p?.original_jobstore_scanned!==true||p?.matching_original_job_count!==0)
    return no("provider_or_active_operation_unverified");
  // An inconclusive historical outcome is explicitly allowed, never interpreted
  // as proof of non-delivery. A positive remote receipt is handled elsewhere.
  if(p.historical_outcome!=="inconclusive")return no("not_selective_duplicate_risk_case");
  if(m?.final_url!==r.final_file_url||m?.publish_asset_url!==r.publish_asset_url||
     !digest(m?.sha256)||m?.drive_cdn_byte_match!==true||m?.complete_decode!==true||
     m?.approved_revision_verified!==true||m?.duration_verified!==true||
     m?.profile_narrator_verified!==true||m?.selected_music_verified!==true||
     m?.original_ordered_source_manifest_verified!==true||m?.full_quality_verified!==true)
    return no("full_media_quality_unverified");
  return {ok:true,output_record_id:id,original_approval:b.Review_Decision_At,media_sha256:m.sha256,original_scheduled_at:r.scheduled_post_date};
}
export function planSelectiveDuplicateRiskMae(entry,evidence,options={}){
  const gate=assessSelectiveDuplicateRisk(entry,evidence,options);
  if(!gate.ok)return gate;
  const {nowMs,timeZone,horizonDays,laneOccupiedMs,platformOccupiedMs,occupancyComplete}=options;
  if(occupancyComplete!==true||!Array.isArray(laneOccupiedMs)||!Array.isArray(platformOccupiedMs)||
     [...laneOccupiedMs,...platformOccupiedMs].some(x=>!Number.isFinite(x))||
     typeof timeZone!=="string"||!timeZone||maeNormalizeTimeZone(timeZone)!==timeZone||
     !Number.isInteger(horizonDays)||maeNormalizeHorizonDays(horizonDays)!==horizonDays)
    return no("verified_schedule_context_required");
  const s=maeScheduleNextSlot({timeZone,now:new Date(nowMs),horizonDays,laneOccupiedMs,platformOccupiedMs});
  if(!s.ok||!(ms(s.iso)>nowMs+MAE_SUGGEST_LEAD_MS)||maeIsBlackoutLocalTime(ms(s.iso),timeZone))return no("no_verified_future_mae_slot");
  return {ok:true,scheduled_for:s.iso,receipt:{version,state:"planned",authorization_issue_comment:CANARY_AUTHORIZATION.issue_comment,
    output_record_id:gate.output_record_id,profile_record_id:entry.profileId,content_item_id:entry.row.content_item_airtable_id,
    platform:entry.row.platform,output_type:entry.row.platform_output_type,output_number:entry.row.output_number,
    canonical_row_id:entry.row.id,original_approved_at:gate.original_approval,
    approved_final_url:entry.row.final_file_url,approved_publish_asset_url:entry.row.publish_asset_url,
    approved_title:entry.row.output_title,approved_caption:entry.row.output_caption,asset_revision:entry.row.asset_set_revision??null,
    original_scheduled_at:gate.original_scheduled_at,original_last_attempt_at:entry.row.error_messages.Last_Publish_Attempt_At??null,
    original_publish_started_at:entry.row.error_messages.Publish_Started_At??null,
    media_sha256:gate.media_sha256,provider_outcome:"inconclusive",planned_at:new Date(nowMs).toISOString(),
    scheduled_for:s.iso,time_zone:timeZone,publication_authorized:false}};
}
// A plan is NOT a commit. An atomic reservation owner must bind its token,
// write a pending receipt under exact CAS, and read back the committed ledger.
// No caller may count this helper's planning result as recovery.
export function verifySelectiveDuplicateRiskCommit(entry,plan,ledger){
  const r=entry?.row,p=plan?.receipt,c=r?.error_messages?.Studio_3096_Selective_Duplicate_Risk_Receipt;
  if(!plan?.ok||p?.version!==version||p.state!=="planned"||!r||!c||c.state!=="committed"||
     c.publication_authorized!==false||r.airtable_record_id!==p.output_record_id||entry.record?.id!==p.output_record_id||entry.profileId!==p.profile_record_id||
     r.id!==p.canonical_row_id||r.output_number!==p.output_number||CANARY_AUTHORIZATION.ids[p.output_record_id]!==p.output_number||
     r.content_item_airtable_id!==p.content_item_id||r.platform!==p.platform||r.platform_output_type!==p.output_type||
     r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||r.publish_status!=="Ready to Schedule"||r.publish_method!=="Automated"||
     r.render_status!=="Rendered"||r.do_not_publish!==false||r.auto_publish_enabled!==true||r.publish_retry_eligible===false||r.test_run_id||
     r.publish_hold_reason||r.publish_hold_set_at||r.publish_hold_released_at||r.publish_next_retry_at||
     r.error_messages.SM_2618_Creative_QA_Hold?.publishing_permitted===false||r.error_messages.Studio_Render_Review_Hold_Active===true||
     r.final_file_url!==p.approved_final_url||r.publish_asset_url!==p.approved_publish_asset_url||r.output_title!==p.approved_title||
     r.output_caption!==p.approved_caption||(r.asset_set_revision??null)!==p.asset_revision||
     r.published_at||r.platform_post_url||receipt(r.platform_publish_response)||receipt(r.platform_publish_response_text)||
     activeFields.some(k=>present(r.error_messages[k])||present(entry.record?.fields?.[k]))||receipt(r.error_messages.YouTube_Response_JSON)||
     r.error_messages.Review_Decision_At!==p.original_approved_at||
     (r.error_messages.Last_Publish_Attempt_At??null)!==p.original_last_attempt_at||
     (r.error_messages.Publish_Started_At??null)!==p.original_publish_started_at||
     !same(r.scheduled_post_date,p.scheduled_for)||!same(r.studio_scheduled_at,p.scheduled_for)||!same(r.youtube_scheduled_publish_at,p.scheduled_for)||
     Object.entries(p).some(([k,v])=>k!=="state"&&c[k]!==v)||
     !present(c.reservation_id)||!Number.isSafeInteger(c.fencing_generation)||c.fencing_generation<=0||
     ledger?.ok!==true||ledger.bypass||ledger.quarantine||ledger.lane?.content_profile_id!==entry.profileId||
     ledger.lane?.platform!=="youtube"||!Array.isArray(ledger.recent_reservations))return false;
  const matches=ledger.recent_reservations.filter(x=>x.platform_output_record_id===p.output_record_id);
  return matches.length===1&&matches[0].reservation_id===c.reservation_id&&matches[0].fencing_generation===c.fencing_generation&&
    matches[0].content_item_id===p.content_item_id&&matches[0].output_type===p.output_type&&same(matches[0].scheduled_iso,p.scheduled_for)&&
    same(matches[0].committed_timestamp,c.committed_timestamp)&&ms(c.committed_timestamp)>=ms(p.planned_at)&&ms(c.committed_timestamp)<ms(p.scheduled_for);
}
