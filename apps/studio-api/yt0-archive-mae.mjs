// #3096: exact historical YT0 preparation proof, never a generic retry bypass.
import {YT0_ARCHIVE_ROWS} from "./yt0-archive-mae-manifest.mjs";
import {renderingReviewHoldPresent} from "./rendering-review-publication-hold.mjs";
import {MAE_SUGGEST_LEAD_MS,maeNormalizeTimeZone,maeIsBlackoutLocalTime} from "./mae-schedule.mjs";
export const YT0_ARCHIVE_EVIDENCE="Studio_YT0_Preparation_Evidence_3096";
const exact=new Map(YT0_ARCHIVE_ROWS.map(x=>[x.rid,x]));
const ms=x=>Date.parse(String(x??""));
const same=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const has=x=>x!=null&&String(x).trim()!=="";
const present=x=>x!=null&&x!==false&&(typeof x==="object"?Object.keys(x).length>0:!["","null","{}","[]"].includes(String(x).trim()));
const no=reason=>({ok:false,reason});
export function yt0ArchiveMarker(x){
  return {version:"3096-yt0-archive-v1",archive_hash:x.hash,output_record_id:x.rid,media_bytes:x.bytes,
    owner_audit_run:"46278684711",media_fence_run:x.media_fence_run??"46279659619",legacy_key_audit_run:"46279898082",...(x.rebook_event?{rebook_event:x.rebook_event,historical_slot:x.historical_slot}:{})};
}
export function yt0ArchiveRecordEvidence(record,nowMs,{planning=false}={}){
  const f=record?.fields||{},x=exact.get(record?.id),e=f[YT0_ARCHIVE_EVIDENCE];
  if(!x||!e||Object.entries(yt0ArchiveMarker(x)).some(([k,v])=>e[k]!==v))return no("yt0_archive_identity_unverified");
  if(Number(f.Output_ID)!==x.n||f.Platform!=="YouTube"||f.Platform_Output_Type!=="YouTube Short"||
    !Array.isArray(f.Content_Profile)||f.Content_Profile.length!==1||f.Content_Profile[0]!==x.profile||
    !Array.isArray(f.Content_Item)||f.Content_Item.length!==1||f.Content_Item[0]!==x.item||
    f.Output_Status!=="Approved for Publishing"||f.Review_Status!=="Approved"||f.Render_Status!=="Rendered"||
    f.Publish_Method!=="Automated"||!["Ready to Schedule","Ready to Publish"].includes(f.Publish_Status)||
    f.Do_Not_Publish!==false||f.Auto_Publish_Enabled!==true||has(f.Test_Run_ID)||has(f.Published_At)||
    has(f.Platform_Post_URL)||has(f.Manual_Published_URL)||has(f.Publish_Hold_Reason)||has(f.Publish_Hold_Set_At)||
    has(f.Publish_Hold_Released_At)||f.SM_Factory_Supabase_Approval_Receipt!=null||f.SM_3159_Outage_MAE_Receipt!=null||
    f.SM_2618_Creative_QA_Hold?.publishing_permitted===false||renderingReviewHoldPresent(k=>f[k]))
    return no("yt0_archive_approval_or_owner_changed");
  if(f.Output_Title!==x.title||f.Output_Caption!==x.caption||f.Final_File_URL!==x.final||
    f.Publish_Asset_URL!==x.media||f.Studio_Preview_URL!==x.media||(f.Asset_Set_Revision??null)!==x.revision||
    f.YouTube_Stage!=="YT1"||f.YouTube_Package_Status!=="Ready"||f.YouTube_Upload_Status!=="Ready")
    return no("yt0_archive_approved_package_changed");
  if(!same(f.Review_Decision_At,x.approval)||!same(f.Publish_Started_At,x.prep)||
    !same(f.Last_Publish_Attempt_At,x.prep)||!same(f.Studio_Publish_Dispatch_At,x.dispatch)||
    Number(f.Studio_Publish_Dispatch_Count)!==1||ms(x.dispatch)<ms(x.prep)||ms(x.slot)-ms(x.dispatch)<=6*3600000||ms(x.yt_slot)-ms(x.dispatch)<=6*3600000)
    return no("yt0_archive_original_preparation_changed");
  if(x.rebook_event&&(x.rebook_event!=="https://github.com/jtl6713/SM-Pipeline-V2/issues/2670#issuecomment-7087126233"||!(ms(x.historical_slot)-ms(x.dispatch)>6*3600000)||!(ms(x.historical_slot)<=ms("2026-11-22T22:18:51.653878Z"))))return no("yt0_archive_rebook_lineage_unverified");
  // Only the original YT0 package response is allowed, and only exact source
  // values can be restored. Any saved remote/native response or lock blocks.
  for(const [k,v] of Object.entries(x.pkg)){
    if(planning&&f[k]==null)continue;
    if(f[k]!==v)return no("yt0_archive_package_metadata_changed");
  }
  for(const k of ["YouTube_Video_ID","YouTube_Upload_Job_ID","YouTube_Upload_Started_At","YouTube_Upload_Completed_At",
    "YouTube_Last_Checked_At","YouTube_Published_At","YouTube_Processing_Status","YouTube_Upload_Progress_Percent",
    "YouTube_Processing_Progress_Percent","YouTube_Error_Message","YouTube_Processing_Failure_Reason","YouTube_Rejection_Reason",
    "Platform_Post_ID","Platform_Media_ID","Platform_Publish_Response","Platform_Publish_Response_JSON","Platform_Publish_Status_URL",
    "Publish_Locked_By","Publish_Locked_At","Publish_Error_Stage","Publish_Error_Message","Publish_Next_Retry_At",
    "Replace_Transaction_ID","Replace_Fingerprint"])
    if(present(f[k]))return no("yt0_archive_native_evidence_present");
  const due=ms(f.Scheduled_Post_Date),r=f.Studio_Overdue_MAE_Recovery_Receipt;
  if(!Number.isFinite(nowMs)||!Number.isFinite(due))return no("yt0_archive_schedule_unverified");
  if(planning){
    if(r!=null||due>=nowMs||!same(f.Scheduled_Post_Date,x.slot)||
      (x.secondary==null?has(f.Studio_Scheduled_At):!same(f.Studio_Scheduled_At,x.secondary))||
      !same(f.YouTube_Scheduled_Publish_At,x.yt_slot))return no("yt0_archive_original_slot_changed");
  }else{
    const planned=ms(r?.planned_at);
    if(r?.version!=="issue-3096-mae-v1"||r?.preparation_kind!=="yt0"||r?.state!=="committed"||
      r.output_record_id!==x.rid||r.platform!=="YouTube"||r.output_type!=="YouTube Short"||
      !same(r.original_dispatch_at,x.dispatch)||!same(r.original_scheduled_at,x.slot)||
      !same(r.scheduled_for,f.Scheduled_Post_Date)||!same(f.Studio_Scheduled_At,f.Scheduled_Post_Date)||
      !same(f.YouTube_Scheduled_Publish_At,f.Scheduled_Post_Date)||!Number.isFinite(planned)||planned<ms(x.slot)||
      planned>nowMs||due<=planned+MAE_SUGGEST_LEAD_MS||typeof r.time_zone!=="string"||
      r.time_zone!==maeNormalizeTimeZone(r.time_zone)||maeIsBlackoutLocalTime(due,r.time_zone))
      return no("yt0_archive_committed_reservation_required");
  }
  return {ok:true,proof:x};
}
export function yt0ArchiveEntryEvidence(entry,nowMs){
  const r=entry?.row,g=yt0ArchiveRecordEvidence(entry?.record,nowMs,{planning:true});
  if(!g.ok)return g;
  const x=g.proof;
  if(!r||r.airtable_record_id!==x.rid||r.output_number!==x.n||entry.profileId!==x.profile||
    !entry.profileUuid||r.content_profile_id!==entry.profileUuid||r.content_item_airtable_id!==x.item||!r.content_item_id||
    r.platform!=="YouTube"||r.platform_output_type!=="YouTube Short"||r.youtube_stage!=="YT1"||
    r.render_status!=="Rendered"||r.do_not_publish!==false||r.auto_publish_enabled!==true||
    r.publish_hold_reason||r.publish_hold_set_at||r.publish_hold_released_at||r.test_run_id||r.published_at||r.platform_post_url||
    present(r.platform_publish_response)||present(r.platform_publish_response_text)||
    r.output_title!==x.title||r.output_caption!==x.caption||r.final_file_url!==x.final||r.publish_asset_url!==x.media||
    r.studio_preview_url!==x.media||(r.asset_set_revision??null)!==x.revision)
    return no("yt0_archive_canonical_state_changed");
  return g;
}
export function yt0ArchivePackage(row){
  const x=exact.get(row?.airtable_record_id),e=row?.error_messages?.[YT0_ARCHIVE_EVIDENCE];
  if(!x||!e||Object.entries(yt0ArchiveMarker(x)).some(([k,v])=>e[k]!==v))throw Error("overdue_mae_yt0_archive_marker_unverified");
  for(const [k,v] of Object.entries(x.pkg))if(row.error_messages[k]!=null&&row.error_messages[k]!==v)
    throw Error("overdue_mae_yt0_archive_package_changed");
  return x.pkg;
}
