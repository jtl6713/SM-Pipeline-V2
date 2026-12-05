// #3096: positive retired-source evidence is copied once by the guarded
// recovery admission, never fetched by the production runtime.
import { planAuditedEarlyHoldMaeReschedule } from "./approved-publish-flow.mjs";
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
export const ARCHIVED_HOLD_EVIDENCE="Studio_Archived_Hold_Evidence_3096";
const rid=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v||""));
const sha=v=>/^[a-f0-9]{40}$/.test(String(v||""));
const run=v=>/^\d{8,15}$/.test(String(v||""));
const has=v=>v!=null&&String(v).trim()!=="";
const ms=v=>Date.parse(String(v||""));
const equalTime=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const no=reason=>({ok:false,reason});
const routes=new Map([["Facebook",new Set(["Facebook Reel","Facebook Story"])],["Instagram",new Set(["Instagram Reel","Instagram Story"])],["TikTok",new Set(["TikTok Video"])]]);
const cdn=/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/rec[A-Za-z0-9]{14}\/(?:current\.mp4|jobs\/job-[A-Za-z0-9-]+\.mp4)$/;
function responsePresent(v){
  if(v==null||v===false)return false;
  if(typeof v==="object")return Object.keys(v).length>0;
  return !["","null","{}","[]"].includes(String(v).trim());
}
export function archivedHoldMaeEvidence(entry,nowMs){
  const r=entry?.row,f=entry?.record?.fields,b=r?.error_messages,e=b?.[ARCHIVED_HOLD_EVIDENCE];
  if(!r||!f||!e||e.version!=="issue-3096-archive-hold-v1"||!rid(r.airtable_record_id)||
    entry.record.id!==r.airtable_record_id||!rid(entry.profileId)||!r.content_profile_id||!r.content_item_id||
    e.output_record_id!==r.airtable_record_id||e.output_number!==r.output_number||e.profile_record_id!==entry.profileId||
    e.platform!==r.platform||e.output_type!==r.platform_output_type||e.content_item_id!==r.content_item_airtable_id||
    !sha(e.archive_evidence_commit)||!run(e.live_fence_media_run)||!run(e.owner_audit_run)||
    e.initial_fence_observation!=="not_found"||e.owner_verified!==true||e.cdn_mp4_header_and_size_verified!==true||
    !Number.isSafeInteger(e.media_bytes)||e.media_bytes<12)
    return no("archived_hold_identity_or_audit_unverified");
  const media=r.publish_asset_url||r.studio_preview_url;
  if(!routes.get(r.platform)?.has(r.platform_output_type)||r.render_status!=="Rendered"||
    r.output_status!=="Approved for Publishing"||r.review_status!=="Approved"||
    !["Ready to Schedule","Ready to Publish"].includes(r.publish_status)||r.publish_method!=="Automated"||
    r.do_not_publish!==false||r.auto_publish_enabled!==true||r.test_run_id||r.published_at||r.platform_post_url||
    r.publish_hold_reason||r.publish_hold_set_at||r.publish_hold_released_at||
    b.SM_Factory_Supabase_Approval_Receipt||b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
    b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||renderingReviewHoldPresent(k=>f[k]??b[k]))
    return no("archived_hold_current_approval_unverified");
  if(!cdn.test(media||"")||e.media_url!==media||!r.final_file_url||e.final_file_url!==r.final_file_url||
    e.asset_revision!==(r.asset_set_revision??null)||!r.output_caption||e.approved_caption!==r.output_caption||
    media!==(f.Publish_Asset_URL||f.Studio_Preview_URL))
    return no("archived_hold_media_changed");
  const note=/^held until (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)$/.exec(String(e.archived_dispatch_note||""));
  const due=ms(r.scheduled_post_date),dispatch=ms(e.dispatch_at),approved=ms(e.approved_at);
  if(!note||!Number.isFinite(nowMs)||!Number.isFinite(due)||due>=nowMs||
    !equalTime(e.archived_last_scheduled_at,r.scheduled_post_date)||
    !equalTime(e.canonical_missed_slot,r.scheduled_post_date)||
    (has(r.studio_scheduled_at)&&!equalTime(r.studio_scheduled_at,r.scheduled_post_date))||
    !Number.isFinite(dispatch)||!Number.isFinite(approved)||dispatch<approved||dispatch-approved>30000||
    ms(note[1])<=dispatch+900000||!equalTime(e.original_held_until,note[1])||
    !equalTime(b.Review_Decision_At,e.approved_at)||!equalTime(b.Studio_Publish_Dispatch_At,e.dispatch_at)||
    Number(b.Studio_Publish_Dispatch_Count)!==1||has(b.Studio_Publish_Dispatch_Note)||
    b.Studio_Early_Hold_Recovery_Proof!=="issue-2340-scheduled-hold-v1"||
    !equalTime(b.Studio_Early_Hold_Original_Dispatch_At,e.dispatch_at)||
    !equalTime(b.Studio_Early_Hold_Original_Scheduled_At,r.scheduled_post_date))
    return no("archived_hold_clock_or_schedule_changed");
  if(responsePresent(r.platform_publish_response)||responsePresent(r.platform_publish_response_text)||
    ["Publish_Locked_By","Publish_Locked_At","IG_Story_Locked_By","IG_Story_Locked_At",
     "Publish_Error_Stage","Publish_Error_Message","Manual_Published_URL"].some(k=>has(b[k])))
    return no("archived_hold_prior_native_evidence");
  // The existing production gate checks the full native attempt/response/identity
  // family, current caption, retry cooldown and exact audit proof. This is just a
  // plan with empty occupancy; actual occupancy is read under the atomic lane.
  const gate=planAuditedEarlyHoldMaeReschedule(entry.record,{nowMs,timeZone:entry.profileTimeZone,horizonDays:30,laneOccupiedMs:[],platformOccupiedMs:[],occupancyComplete:true});
  if(!gate.ok)return no(gate.reason);
  return {ok:true};
}
