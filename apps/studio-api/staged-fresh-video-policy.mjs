// #3159 fresh, already-approved video admission. Never a backlog drain.
import { assessFreshSupabasePublish } from "./approved-publish-flow.mjs";
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
export const FRESH_VIDEO_CUTOFF = Date.parse("2026-11-29T01:15:00Z");
export const FRESH_VIDEO_FENCE_PREFIX = "studio/state/initial-publish-fence/v1/";
export const FRESH_VIDEO_TICK_PREFIX = "studio/state/3159-gallery-v1/tick/";
export const FRESH_VIDEO_MAX_PER_TICK=3;
export function freshVideoTickKey(slot,index=0){
  if(!Number.isInteger(slot)||!Number.isInteger(index)||index<0||index>=FRESH_VIDEO_MAX_PER_TICK)throw Error("invalid_fresh_video_budget");
  return FRESH_VIDEO_TICK_PREFIX+slot+(index===0?"":"-video-"+index)+".json";
}
const routes=new Map([["Facebook Reel",["Facebook","FBS3",["AP0","FBS1","FBS3"]]],["Instagram Reel",["Instagram","AP1-IG",["AP0","AP1_IG"]]],["Instagram Story",["Instagram","AP1-IGS",["AP0","AP1_IGS"]]],["YouTube Short",["YouTube","YT0",["AP0","YT0"]]],["TikTok Video",["TikTok","TTD0",["AP0","TTD0"]]]]);
// Original canonical receipts created before actor provenance was recorded.
// The last observed such scheduled approval was Nov 22 21:11 UTC. Never
// synthesize an actor or ignore an invalid receipt on a modern approval.
const LEGACY_APPROVAL_CUTOFF=Date.parse("2026-11-23T00:00:00Z");
const id=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v||""));
const ms=v=>Date.parse(String(v||""));
const has=v=>v!=null&&String(v).trim()!=="";
const no=reason=>({ok:false,reason});
export function freshVideoRecordGate(record,nowMs=Date.now()){
  const f=record?.fields||{},route=routes.get(f.Platform_Output_Type),due=ms(f.Scheduled_Post_Date);
  if(!id(record?.id)||!route||f.Platform!==route[0]||
    f.Output_Status!=="Approved for Publishing"||f.Review_Status!=="Approved"||
    f.Render_Status!=="Rendered"||f.Publish_Method!=="Automated"||
    f.Auto_Publish_Enabled!==true||f.Do_Not_Publish!==false||!has(f.Final_File_URL)||
    renderingReviewHoldPresent(key=>f[key])||f.SM_2618_Creative_QA_Hold?.publishing_permitted===false)
    return no("fresh_approved_video_required");
  if(!Number.isFinite(nowMs)||!Number.isFinite(due)||due<=FRESH_VIDEO_CUTOFF||
    due>nowMs||nowMs-due>=300000||due!==ms(f.Studio_Scheduled_At))
    return no("outside_fresh_due_window");
  const a=f.SM_Factory_Supabase_Approval_Receipt, rebook=f.SM_3159_Outage_MAE_Receipt;
  const profile=Array.isArray(f.Content_Profile)&&f.Content_Profile.length===1?f.Content_Profile[0]:null;

  if(!id(profile))return no("exact_factory_approval_required");
  const release=ms(f.Publish_Hold_Released_At);
  if(a==null){
    // Canonical approved row + exact committed reservation (checked under
    // output lease by the caller) is sufficient for an untouched legacy row.
    // No fallback from an existing malformed receipt, rebook or released hold.
    if(rebook!=null||has(f.Publish_Hold_Released_At)||has(f.Publish_Hold_Set_At)||
      f.Studio_Overdue_MAE_Recovery_Receipt!=null)return no("exact_factory_approval_required");
  }else{
    const approved=ms(a.approved_at);
    const actorVerified=a.actor_provenance==="authenticated_factory_submission"&&id(a.approval_actor_record_id);
    const legacy=a.actor_provenance==null&&a.approval_actor_record_id==null&&approved<LEGACY_APPROVAL_CUTOFF;
    if(a.authority!=="supabase"||a.scheduled!==true||a.published!==false||
      a.output_record_id!==record.id||a.profile_record_id!==profile||
      (!actorVerified&&!legacy)||!has(a.request_id)||!Number.isFinite(approved)||approved>due||
      (ms(a.scheduled_for)!==due&&!(rebook?.state==="committed"&&ms(rebook.scheduled_for)===due)))
      return no("exact_factory_approval_required");
    if(Number.isFinite(release)&&approved<release)return no("approval_predates_hold_release");
  }
  if(has(f.Publish_Locked_By)||has(f.Publish_Locked_At)||has(f.Publish_Error_Stage)||has(f.Publish_Error_Message))
    return no("saved_attempt_or_error_evidence");
  const gate=assessFreshSupabasePublish(record,{nowMs});
  if(!gate.eligible||gate.reason!=="fresh_approved_due_unattempted")return no(gate.reason);
  return {ok:true,due,target:route[1],backends:route[2],profile};
}
export function freshVideoEntryGate(entry,nowMs=Date.now()){
  const r=entry?.row,record=entry?.record,g=freshVideoRecordGate(record,nowMs);
  if(!g.ok)return g;
  if(!r||r.airtable_record_id!==record.id||entry.profileId!==g.profile||r.do_not_publish!==false||
    r.auto_publish_enabled!==true||r.publish_method!=="Automated"||r.render_status!=="Rendered"||
    r.platform!==record.fields.Platform||r.platform_output_type!==record.fields.Platform_Output_Type||
    r.output_status!=="Approved for Publishing"||r.review_status!=="Approved"||
    r.published_at||r.platform_post_url||r.publish_hold_reason||
    r.platform_publish_response&&Object.keys(r.platform_publish_response).length||
    ms(r.scheduled_post_date)!==g.due||ms(r.studio_scheduled_at)!==g.due||
    (r.platform==="YouTube"&&ms(r.youtube_scheduled_publish_at)!==g.due)||
    r.final_file_url!==record.fields.Final_File_URL||
    (record.fields.SM_Factory_Supabase_Approval_Receipt!=null&&Number(record.fields.SM_Factory_Supabase_Approval_Receipt.output_number)!==Number(r.output_number))||
    (record.fields.SM_Factory_Supabase_Approval_Receipt==null&&(r.publish_hold_set_at||r.publish_hold_released_at)))
    return no("canonical_video_state_changed");
  return g;
}
export function freshVideoReservationMatches(entry,lane){
  const r=entry?.row;
  if(!r||lane?.ok!==true||lane.bypass||lane.quarantine||
    lane.lane?.content_profile_id!==entry.profileId||lane.lane?.platform!==String(r.platform).toLowerCase()||
    !Array.isArray(lane.recent_reservations))return false;
  const matches=lane.recent_reservations.filter(x=>x.platform_output_record_id===r.airtable_record_id);
  return matches.length===1&&matches[0].output_type===r.platform_output_type&&
    matches[0].content_item_id===r.content_item_airtable_id&&
    ms(matches[0].scheduled_iso)===ms(r.scheduled_post_date)&&
    has(matches[0].reservation_id)&&Number(matches[0].fencing_generation)>0&&
    Number.isFinite(ms(matches[0].committed_timestamp));
}
export function freshVideoMarker(entry,gate,at,budgetIndex=0){
  return {version:"3159-fresh-video-v1",output_record_id:entry.row.airtable_record_id,profile_id:entry.profileId,
    due_ms:gate.due,asset_revision:entry.row.asset_set_revision??null,
    revision:entry.row.updated_at,target:gate.target,started_ms:at,state:"dispatch_entered",
    ...(budgetIndex===0?{}:{budget_index:budgetIndex}),
    requires_provider_reconciliation_before_reentry:true};
}
