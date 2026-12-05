// Exact owner-accepted, checksum-verified replacement generation.
// No inference of a Factory submission; normal outputs never use this route.
export const REVIEWED_REPAIR_ID="recVBua7DyEmUQs8X";
export const REVIEWED_REPAIR_PROFILE="recT2rbKX3MF7cVFU";
export const REVIEWED_REPAIR_KEY="Studio_3096_Reviewed_Repair_Candidate_v1";
export const REVIEWED_REPAIR_SHA="4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1";
export const REVIEWED_REPAIR_URL="https://media.chicagoshining.com/studio/previews/repairs/issue3096/11195/candidate-"+REVIEWED_REPAIR_SHA+".mp4";
export const REVIEWED_REPAIR_DRIVE="https://drive.google.com/file/d/1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9/view";
export const ORIGINAL_REPAIR_SLOT="2026-11-29T04:06:00.000Z";
const ms=v=>Date.parse(String(v??""));
export const sameRepairTime=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const has=v=>v!=null&&String(v).trim()!=="";
const dict=v=>{try{return typeof v==="string"?JSON.parse(v):v;}catch{return null;}};
export function reviewedRepairEvidence(record,{committed=false}={}){
  const f=record?.fields||{}, m=f[REVIEWED_REPAIR_KEY], old=f.Studio_3096_Pre_Repair_Archive_v1?.prior_factory_approval;
  const proof=dict(f.Studio_Media_Contract_Receipt_JSON),s=m?.schedule_receipt;
  if(record?.id!==REVIEWED_REPAIR_ID||f.Platform!=="Instagram"||f.Platform_Output_Type!=="Instagram Reel"||
    !Array.isArray(f.Content_Profile)||f.Content_Profile.length!==1||f.Content_Profile[0]!==REVIEWED_REPAIR_PROFILE||
    f.Final_File_URL!==REVIEWED_REPAIR_DRIVE||f.Studio_Preview_URL!==REVIEWED_REPAIR_URL||
    f.Output_Status!=="Approved for Publishing"||f.Review_Status!=="Approved"||f.Render_Status!=="Rendered"||
    f.Do_Not_Publish!==false||f.Publish_Method!=="Automated"||has(f.Test_Run_ID)||has(f.Published_At)||has(f.Platform_Post_URL)||
    m?.output_number!==11195||m.candidate_bound!==true||m.review_accepted_in_owner_chat!==true||
    m.review_provenance!=="owner_chat_acceptance_not_authenticated_factory_submission"||
    m.issue_comment_id!=="7261295345"||m.encoded_readback_run_id!=="46301410329"||
    m.candidate_sha256!==REVIEWED_REPAIR_SHA||m.candidate_drive_file_id!=="1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9"||
    m.candidate_preview_url!==REVIEWED_REPAIR_URL||m.candidate_frames!==900||m.candidate_seconds!==30||
    old?.request_id!=="870162cd-7e8c-44b8-9fce-3aecbb1cfe52"||old.actor_provenance!=="authenticated_factory_submission"||
    old.output_record_id!==record.id||old.profile_record_id!==REVIEWED_REPAIR_PROFILE||
    !sameRepairTime(old.scheduled_for,ORIGINAL_REPAIR_SLOT)||f.SM_Factory_Supabase_Approval_Receipt!=null||
    f.SM_3159_Outage_MAE_Receipt!=null||f.Studio_Overdue_MAE_Recovery_Receipt!=null||
    proof?.sha256!==REVIEWED_REPAIR_SHA||proof.drive_file_id!==m.candidate_drive_file_id||
    proof.preview_url!==REVIEWED_REPAIR_URL||proof.contract?.frames!==900||proof.encoded?.encoded_frames!==900||
    proof.encoded?.duration_seconds!==30||proof.encoded?.audio_streams!==1||
    !(proof.encoded.peak_db>-35&&proof.encoded.mean_db>-50)||
    f.SM_2618_Creative_QA_Hold?.publishing_permitted===false||
    f.Studio_Render_Review_Hold_Active===true||
    ["Publish_Locked_By","Publish_Locked_At","Publish_Error_Stage","Publish_Error_Message","Studio_Publish_Dispatch_At",
      "Studio_Publish_Dispatch_Note","Publish_Started_At","Last_Publish_Attempt_At","Platform_Post_ID","Platform_Media_ID",
      "Instagram_Reel_Container_ID","Manual_Published_URL"].some(k=>has(f[k]))||
    Number(f.Studio_Publish_Dispatch_Count||0)!==0||Number(f.Publish_Attempt_Count||0)!==0)
      return {ok:false,reason:"reviewed_repair_evidence_changed"};
  if(committed ? (m.mae_committed!==true||m.publication_authorized_by_this_receipt!==true||f.Auto_Publish_Enabled!==true||f.Publish_Asset_URL!==REVIEWED_REPAIR_URL)
    : (m.mae_committed!==false||m.publication_authorized_by_this_receipt!==false||f.Auto_Publish_Enabled!==false||has(f.Publish_Asset_URL)))
      return {ok:false,reason:"reviewed_repair_not_in_expected_generation"};
  if(s==null&&!committed)
    return sameRepairTime(f.Scheduled_Post_Date,ORIGINAL_REPAIR_SLOT)&&sameRepairTime(f.Studio_Scheduled_At,ORIGINAL_REPAIR_SLOT)
      ?{ok:true,state:"bound"}:{ok:false,reason:"reviewed_repair_original_slot_changed"};
  if(s?.version!=="3096-reviewed-repair-mae-v1"||s.state!==(committed?"committed":"pending_commit")||
    s.output_record_id!==record.id||s.profile_record_id!==REVIEWED_REPAIR_PROFILE||s.candidate_sha256!==REVIEWED_REPAIR_SHA||
    s.time_zone!=="America/Chicago"||!sameRepairTime(s.original_scheduled_at,ORIGINAL_REPAIR_SLOT)||
    !sameRepairTime(s.scheduled_for,f.Scheduled_Post_Date)||!sameRepairTime(s.scheduled_for,f.Studio_Scheduled_At)||
    !Number.isFinite(ms(s.planned_at))||!(ms(s.scheduled_for)>ms(s.planned_at)+600000)||
    !has(s.reservation_id)||!Number.isSafeInteger(s.fencing_generation)||s.fencing_generation<1||
    (committed&&!(ms(s.committed_timestamp)>=ms(s.planned_at)&&ms(s.committed_timestamp)<ms(s.scheduled_for))))
      return {ok:false,reason:"reviewed_repair_schedule_receipt_unverified"};
  return {ok:true,state:s.state,receipt:s};
}
export function reviewedRepairLedgerReceipt(entry,lane,receipt){
  if(!entry||!receipt||lane?.ok!==true||lane.bypass||lane.quarantine||
    lane.lane?.content_profile_id!==REVIEWED_REPAIR_PROFILE||lane.lane?.platform!=="instagram"||
    !Array.isArray(lane.recent_reservations))return null;
  const matches=lane.recent_reservations.filter(r=>r.platform_output_record_id===REVIEWED_REPAIR_ID);
  if(matches.length!==1)return null;
  const r=matches[0];
  if(r.reservation_id!==receipt.reservation_id||r.fencing_generation!==receipt.fencing_generation||
    r.output_type!=="Instagram Reel"||r.content_item_id!==entry.row.content_item_airtable_id||
    !sameRepairTime(r.scheduled_iso,receipt.scheduled_for)||
    !(ms(r.committed_timestamp)>=ms(receipt.planned_at)&&ms(r.committed_timestamp)<ms(receipt.scheduled_for)))return null;
  return {...receipt,state:"committed",committed_timestamp:r.committed_timestamp};
}
