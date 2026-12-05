// #3096: explicit original Story hold proof; never claim retired-source archive provenance.
import { planAuditedEarlyHoldMaeReschedule } from "./approved-publish-flow.mjs";
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
export const EXPLICIT_STORY_HOLD_EVIDENCE="Studio_Explicit_Story_Hold_Evidence_3096";
const exact=new Map([[1953,["recQcGkNe7lhiAyzo","Facebook","recwBsoIvUJE1E3kZ"]],[4375,["recWrlgRb9HvomZPT","Instagram","recbXzQZwEFX1xrzh"]]]);
const ms=v=>Date.parse(String(v||"")),same=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const has=v=>v!=null&&String(v).trim()!=="";
const no=reason=>({ok:false,reason});
function response(v){return v!=null&&v!==false&&(typeof v==="object"?Object.keys(v).length>0:!["","null","{}","[]"].includes(String(v).trim()));}
export function explicitStoryHoldMaeEvidence(entry,nowMs){
  const r=entry?.row,f=entry?.record?.fields,b=r?.error_messages,e=b?.[EXPLICIT_STORY_HOLD_EVIDENCE],x=exact.get(r?.output_number);
  if(!r||!f||!e||!x||r.airtable_record_id!==x[0]||r.platform!==x[1]||r.content_item_airtable_id!==x[2]||
    entry.record.id!==x[0]||entry.profileId!=="recpNlNn6U6eq0M9r"||!r.content_item_id||!r.content_profile_id||
    e.version!=="issue-3096-explicit-story-hold-v1"||e.output_number!==r.output_number||e.output_record_id!==x[0]||
    e.platform!==x[1]||e.output_type!==r.platform_output_type||e.profile_record_id!==entry.profileId||e.content_item_id!==x[2]||
    e.owner_audit_run!=="46235526943"||e.owner_verified!==true||
    !/^\d{8,15}$/.test(String(e.live_fence_media_run))||e.initial_fence_observation!=="not_found"||
    e.cdn_mp4_header_and_size_verified!==true||!Number.isSafeInteger(e.media_bytes)||e.media_bytes<12)return no("explicit_story_audit_identity_unverified");
  if(r.platform_output_type!==x[1]+" Story"||r.render_status!=="Rendered"||
    r.output_status!=="Approved for Publishing"||r.review_status!=="Approved"||
    !["Ready to Schedule","Ready to Publish"].includes(r.publish_status)||r.publish_method!=="Automated"||
    r.do_not_publish!==false||r.auto_publish_enabled!==true||r.test_run_id||r.published_at||r.platform_post_url||
    r.publish_hold_reason||r.publish_hold_set_at||r.publish_hold_released_at||
    b.SM_Factory_Supabase_Approval_Receipt||b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
    b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||renderingReviewHoldPresent(k=>f[k]??b[k]))return no("explicit_story_current_approval_unverified");
  const media="https://media.chicagoshining.com/studio/previews/"+x[0]+"/current.mp4";
  if(r.publish_asset_url!==media||r.studio_preview_url!==media||e.media_url!==media||
    e.final_file_url!==r.final_file_url||!r.final_file_url||e.asset_revision!==(r.asset_set_revision??null)||
    !r.output_caption||e.approved_caption!==r.output_caption||(f.Publish_Asset_URL||f.Studio_Preview_URL)!==media)return no("explicit_story_original_media_changed");
  const note=/^held until (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)$/.exec(String(b.Studio_Publish_Dispatch_Note||""));
  const due=ms(r.scheduled_post_date),dispatch=ms(b.Studio_Publish_Dispatch_At),approved=ms(b.Review_Decision_At);
  if(!note||!Number.isFinite(nowMs)||!Number.isFinite(due)||due>=nowMs||!same(note[1],r.scheduled_post_date)||
    e.original_hold_note!==b.Studio_Publish_Dispatch_Note||!same(e.original_slot,r.scheduled_post_date)||
    (has(r.studio_scheduled_at)&&!same(r.studio_scheduled_at,r.scheduled_post_date))||
    !Number.isFinite(dispatch)||!Number.isFinite(approved)||dispatch<approved||dispatch-approved>30000||due<=dispatch+900000||
    !same(e.dispatch_at,b.Studio_Publish_Dispatch_At)||!same(e.approved_at,b.Review_Decision_At)||Number(b.Studio_Publish_Dispatch_Count)!==1||
    b.Studio_Early_Hold_Recovery_Proof!=="issue-2340-scheduled-hold-v1"||
    !same(b.Studio_Early_Hold_Original_Dispatch_At,b.Studio_Publish_Dispatch_At)||!same(b.Studio_Early_Hold_Original_Scheduled_At,r.scheduled_post_date))return no("explicit_story_original_hold_changed");
  if(response(r.platform_publish_response)||response(r.platform_publish_response_text)||
    ["Publish_Locked_By","Publish_Locked_At","IG_Story_Locked_By","IG_Story_Locked_At","Publish_Error_Stage","Publish_Error_Message","Manual_Published_URL"].some(k=>has(b[k])))return no("explicit_story_prior_native_evidence");
  const gate=planAuditedEarlyHoldMaeReschedule(entry.record,{nowMs,timeZone:entry.profileTimeZone,horizonDays:30,laneOccupiedMs:[],platformOccupiedMs:[],occupancyComplete:true});
  return gate.ok?{ok:true}:no(gate.reason);
}
