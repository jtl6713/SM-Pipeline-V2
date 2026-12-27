/** Explicit authorized formal-review release. No approval or provider action. */
import {story2915ReleaseReady,story2915ReleasePatch,verifyStory2915Bytes} from "./story-expired-generation-2915.mjs";
import {factorySupabaseApprovalRows} from "./factory-supabase-approval.mjs";
import {supabaseRest} from "./supabase-pipeline-reads.mjs";
import {classifyAdminPublishingHold} from "./admin-publishing-holds.mjs";
import {evaluateReviewPackage, factoryApprovalHoldReleaseEligibility, verifyReviewImages} from "./review-package-readiness.mjs";
import {scopedMixQuality} from "./factory-scoped-mix-4324.mjs";
import {assertSupabaseNativeGalleryPublicationPackage} from "./native-gallery-package-guard.mjs";

const REC=/^rec[A-Za-z0-9]{14}$/;
const deny=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const eq=(key,v)=>key+"="+(v==null?"is.null":"eq."+encodeURIComponent(String(v)));
const noSchedule=row=>!row.scheduled_post_date&&!row.studio_scheduled_at&&!row.youtube_scheduled_publish_at&&!row.published_at&&!row.platform_post_url;
// A missing narration source is a pre-render prerequisite, not proof
// that an already encoded, owner-reviewed video is missing narration.
// Only recognize the exact retired pipeline reason, not other safety holds.
const MISSING_NARRATION_REASON="Voiceover URL missing; repair before rendering.";
function renderedNarrationSourceHold(row){
  const bag=row?.error_messages||{};
  if(row?.publish_hold_source!=="pipeline"||row.publish_hold_reason!==MISSING_NARRATION_REASON||
    (bag.Publish_Hold_Reason&&bag.Publish_Hold_Reason!==MISSING_NARRATION_REASON))return false;
  return renderedVideoProven(row);
}
// Studio's automatic release reads the ordinary render ledger, which a
// selected-photo video never enters. Recognize that exact recovery hold only
// when this output's own attached claim and finished file are proven.
const RECOVERY_REASON="Recovery fanout requires separate safety verification before publishing.";
function recoveredSelectedPhotoVideo(row){
  const bag=row?.error_messages||{},claim=bag.Studio_Selected_Photo_Render_Claim;
  if(row?.publish_hold_source!=="pipeline"||row.publish_hold_reason!==RECOVERY_REASON||
    (bag.Publish_Hold_Reason&&bag.Publish_Hold_Reason!==RECOVERY_REASON)||
    claim?.schema!=="studio.selected-photo.render-claim.1"||claim.state!=="attached"||
    !claim.claim_id||!claim.job_id||claim.job_id!==row.remotion_job_id||!renderedVideoProven(row))return false;
  let proof=bag.Studio_Media_Contract_Receipt_JSON;
  if(typeof proof==="string")proof=JSON.parse(proof);
  return proof.renderer_terminal_proof.claim_id===claim.claim_id;
}
function renderedVideoProven(row){
  const bag=row?.error_messages||{};
  if(row?.render_status!=="Rendered"||row.test_run_id)return false;
  let proof=bag.Studio_Media_Contract_Receipt_JSON;
  try{if(typeof proof==="string")proof=JSON.parse(proof);}catch{return false;}
  const digest=proof?.sha256,bytes=proof?.size_bytes,job=row.remotion_job_id,drive=proof?.drive_file_id;
  const key="studio/previews/"+row.airtable_record_id+"/jobs/"+job+".mp4";
  const terminal=proof?.renderer_terminal_proof,preview=proof?.r2_preview_proof,encoded=proof?.encoded;
  return Boolean(proof?.version===1&&typeof job==="string"&&job.startsWith("job-")&&proof.job_id===job&&
    /^[a-f0-9]{64}$/.test(digest||"")&&Number.isSafeInteger(bytes)&&bytes>1000&&
    drive&&bag.Final_File_ID===drive&&row.final_file_url==="https://drive.google.com/file/d/"+drive+"/view"&&
    row.studio_preview_url==="https://media.chicagoshining.com/"+key&&proof.preview_url===row.studio_preview_url&&
    terminal?.ok===true&&terminal.schema==="studio.selected-photo-terminal.1"&&terminal.status==="completed"&&
    terminal.job_id===job&&terminal.artifact?.sha256===digest&&terminal.artifact?.size_bytes===bytes&&
    preview?.schema==="studio.r2-render-preview.1"&&preview.key===key&&bag.Studio_Preview_R2_Key===key&&
    preview.sha256===digest&&preview.size_bytes===bytes&&proof.contract?.required_audio?.voiceover===true&&
    /^[a-f0-9]{64}$/.test(proof.contract?.input_source_hashes?.voiceover||"")&&
    encoded&&Number.isInteger(encoded.width)&&encoded.width>0&&Number.isInteger(encoded.height)&&encoded.height>0&&
    encoded.width===proof.contract.width&&encoded.height===proof.contract.height&&
    encoded.audio_streams===1&&Number.isFinite(encoded.peak_db)&&encoded.peak_db>-35&&
    Number.isFinite(encoded.mean_db)&&encoded.mean_db>-50&&Number.isFinite(encoded.duration_seconds)&&encoded.duration_seconds>0);
}
export function formalReleaseBlock(row) {
  if(!row||row.do_not_publish!==true)return "Output has no active publishing hold";
  if(row.output_status!=="Ready for Review"||!["","Review Sent","Pending Review"].includes(String(row.review_status||""))||row.publish_status!=="Not Ready")return "Output is not awaiting formal review";
  if(row.auto_publish_enabled===true||!noSchedule(row)||row.platform_publish_response)return "Existing schedule or provider evidence requires reconciliation";
  const bag=row.error_messages||{};
  if(row.publish_hold_source==="issue2915_review_and_provider_reconciliation"||bag.SM_Issue2915_Story_Audio_Repair?.new_upload_authorized===false)
    return story2915ReleaseReady(row)?null:"Corrected Story: exact expired-container recovery or corrected-media evidence is incomplete. No hold released.";
  if(bag.SM_2618_Creative_QA_Hold?.publishing_permitted===false)return "Unresolved creative QA media correction";
  // Ignore only the exact obsolete missing-source reason for this explicit
  // human review release. All other protected markers and dispatch evidence
  // are still evaluated by the existing classifier. No source URL is required.
  const staleNarration=renderedNarrationSourceHold(row);
  const recovered=recoveredSelectedPhotoVideo(row);
  const decision=classifyAdminPublishingHold(staleNarration||recovered?{
    ...row,...(recovered?{publish_hold_source:null,publish_hold_reason:null}:{}),error_messages:Object.fromEntries(Object.entries(bag).filter(([k])=>k!=="Publish_Hold_Reason"))
  }:row);
  if(row.publish_hold_source==="pipeline"&&row.publish_hold_reason===MISSING_NARRATION_REASON&&!staleNarration)
    return "Current rendered narration evidence is unavailable; verify the exact finished video before release";
  return decision.releasable?null:decision.block_reason;
}
export async function releaseFactoryHoldInSupabase(env,id,auth,{
  read=factorySupabaseApprovalRows,rest=supabaseRest,verifyImages=verifyReviewImages,verifyGallery=assertSupabaseNativeGalleryPublicationPackage,verifyStory=verifyStory2915Bytes,
}={}) {
  if(!REC.test(String(id||"")))deny("Exact platform output required",400);
  if(!auth?.authenticated||!auth.authorized||auth.permissions?.outputs_review!==true||
    !(auth.permissions.publishing_control===true||auth.permissions.tenant_admin===true)||
    !REC.test(String(auth.user?.record_id||"")))deny("Authorized reviewer with hold control required",403);
  const entry=(await read(env,[id])).get(id),row=entry?.row,actor=auth.user.record_id;
  if(!row||row.airtable_record_id!==id||!Array.isArray(auth.authorized_profile_ids)||!auth.authorized_profile_ids.includes(entry.profileId))deny("Output not available in authorized profiles",404);
  const blocker=formalReleaseBlock(row);if(blocker)deny(blocker);
  const current=entry.record,readiness=evaluateReviewPackage(current);
  const eligible=factoryApprovalHoldReleaseEligibility(current, readiness);
  if(!eligible.eligible)deny(eligible.reason);
  await verifyGallery(env,row);
  const verified=await verifyImages(readiness);
  if(verified?.readiness!=="READY")deny("Review media could not be verified; no hold released");
  if(!row.id||!row.updated_at)deny("Output revision missing");
  const storyReplacement=story2915ReleaseReady(row);
  if(storyReplacement)await verifyStory();
  // A completed scoped remix still belongs to its revision ledger until
  // reconciliation. A normal PATCH cannot release it. An explicit authorized
  // Factory click should perform the existing exact completion transaction
  // immediately, rather than waiting for a scheduled QA scan.
  if(row.publish_hold_source==="factory-scoped-mix-4324"){
    const revision=row.error_messages?.Studio_Scoped_Mix_4324?.revision_id;
    if(!/^[a-f0-9-]{36}$/.test(String(revision||"")))deny("Exact mix revision unavailable; refresh Factory");
    const exact=await rest(env,"platform_outputs?id=eq."+encodeURIComponent(row.id)+"&select=*&limit=2");
    if(!Array.isArray(exact)||exact.length!==1||exact[0].airtable_record_id!==id||
      exact[0].updated_at!==row.updated_at||exact[0].publish_hold_set_at!==row.publish_hold_set_at||
      exact[0].content_profile_id!==row.content_profile_id||!noSchedule(exact[0])||
      exact[0].platform_publish_response||formalReleaseBlock(exact[0]))deny("Output changed; refresh Factory before releasing");
    const full=exact[0];
    const revisions=await rest(env,"factory_scoped_mix_4324?revision_id=eq."+encodeURIComponent(revision)+
      "&output_id=eq."+encodeURIComponent(row.id)+"&select=*&limit=2");
    if(!Array.isArray(revisions)||revisions.length!==1||revisions[0].revision_id!==revision||
      revisions[0].output_id!==row.id||!scopedMixQuality(full,revisions[0]))
      deny("Current mix revision is not complete or requires separate corrective-media acceptance");
    let result;
    try{
      result=await rest(env,"rpc/studio_4324_reconcile_scoped_mix",{method:"POST",headers:{Prefer:"return=representation"},
        body:{p_revision:revision,p_expected:full,p_action:"complete"}});
    }catch{
      deny("Could not confirm mix release. Refresh Factory to check its current status.",503);
    }
    if(result?.accepted!==true||result.revision_id!==revision||result.action!=="complete")
      deny("Mix revision changed; refresh Factory before releasing");
    const after=(await read(env,[id])).get(id)?.row;
    if(!after||after.id!==row.id||after.do_not_publish!==false||after.auto_publish_enabled!==false||
      after.publish_retry_eligible!==false||!noSchedule(after)||after.platform_publish_response||
      after.output_status!=="Ready for Review"||after.review_status!=="Review Sent"||after.publish_status!=="Not Ready"||
      after.error_messages?.Studio_Scoped_Mix_4324?.revision_id!==revision||
      after.error_messages?.Studio_Scoped_Mix_4324?.state!=="completed"||!after.publish_hold_released_at)
      deny("Mix release readback incomplete; refresh Factory before taking another action",503);
    return {id,released:true,auto_publish_enabled:false,approved:false,scheduled:false,published:false,
      message:"Publishing hold released for formal review. Nothing was approved, scheduled or published."};
  }
  const stamp=new Date().toISOString();
  const note=renderedNarrationSourceHold(row)
    ?"Factory owner review: exact rendered audio artifact supersedes missing narration source URL. No approval, schedule or publication authorized."
    :recoveredSelectedPhotoVideo(row)
    ?"Factory owner review: exact recovered video render verified. No approval, schedule or publication authorized."
    :"Factory formal-review release. No approval, schedule or publication authorized.";
  const selector="platform_outputs?"+[
    eq("id",row.id),eq("airtable_record_id",id),eq("updated_at",row.updated_at),eq("publish_hold_set_at",row.publish_hold_set_at),
    eq("output_status",row.output_status),eq("review_status",row.review_status),eq("publish_status",row.publish_status),
    "do_not_publish=eq.true",eq("auto_publish_enabled",row.auto_publish_enabled),
    "scheduled_post_date=is.null","studio_scheduled_at=is.null","youtube_scheduled_publish_at=is.null","published_at=is.null","platform_post_url=is.null",
  ].join("&");
  let changed;
  try{changed=await rest(env,selector,{method:"PATCH",headers:{Prefer:"return=representation"},body:{
    do_not_publish:false,auto_publish_enabled:false,publish_retry_eligible:false,updated_at:stamp,
    publish_hold_release_actor:actor,publish_hold_release_note:note,
    ...(storyReplacement?story2915ReleasePatch(row,actor,stamp):{}),
  }});}catch{deny("Could not confirm hold release. Refresh Factory to check its current status.",503);}
  if(!Array.isArray(changed)||changed.length!==1||changed[0].airtable_record_id!==id)deny("Hold revision changed; no release confirmed");
  const after=(await read(env,[id])).get(id)?.row;
  if(!after||after.id!==row.id||after.do_not_publish!==false||after.auto_publish_enabled!==false||
    after.publish_retry_eligible!==false||!noSchedule(after)||after.output_status!==row.output_status||
    after.review_status!==row.review_status||after.publish_status!==row.publish_status||
    after.publish_hold_release_actor!==actor||!after.publish_hold_released_at||
    (storyReplacement&&(!after.error_messages?.SM_Issue2915_Story_Replacement_Generation||after.error_messages?.IG_Story_Container_ID||after.publish_asset_url!==row.studio_preview_url)))
    deny("Supabase release readback incomplete; inspect status before retrying",503);
  return {id,released:true,auto_publish_enabled:false,approved:false,scheduled:false,published:false,
    message:"Publishing hold released for formal review in Supabase. Preview and separately approve. Nothing was scheduled or published."};
}
