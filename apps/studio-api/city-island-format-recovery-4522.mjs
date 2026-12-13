/** Exact same-parent continuation of the reviewed City Island correction.
 * No generic recovery admission, no provider calls, no approval bypass. */
import { isRetiredCityIslandOutput } from "./production-promotion-readback.mjs";
import { ownerPhotoSetPlan, ownerPhotoSetPlanMatches } from "./owner-photo-set-plan-4522.mjs";
const REQUEST="recJ0BBYDZLaHt6G0";
const RID="773aae0c-89eb-443d-b738-19f63a05b3e3";
const CID="8becb054-6751-40be-ac01-79015a134706";
const photos=["recDVUEaQoQS0LAzY","recG9uXvaMwk6CmUk","recG8DGhWiynFnMJb","recFTAB36UJbi3V66","recVAtFIlBpd7B723","rec5znYpF5O9HljiK","recBzt5XT8P91eZjz","rec0tztuBN5voBrem"];
const plan=ownerPhotoSetPlan("Photo Set",["Instagram","Facebook","TikTok"],8);
const partialInstagram={id:"f8d13bcd-14ed-4305-ba44-dd9ee10368b5",record:"recoo8bWtLko8elOf",pro:"recGHymjMOVmcBTdm",number:11909};
const remainingRows={"Facebook::Multi-Image Post":"recG0TMItfE3pjNON","TikTok::Multi-Photo":"recunFk2ueUpwVv7j"};
const safeHeldSeed=o=>o?.do_not_publish===true&&o.auto_publish_enabled===false&&o.output_status==="In Production"&&o.review_status==="Pending Review"&&o.publish_status==="Not Ready"&&o.render_status==="Native Photo Route"&&o.publish_hold_source==="pipeline"&&o.publish_hold_reason==="Recovery fanout requires separate safety verification before publishing."&&!o.test_run_id&&!o.published_at&&!o.platform_post_url&&!o.platform_publish_response&&!o.platform_publish_response_text&&!o.remotion_job_id&&!o.final_file_url&&!o.studio_preview_url&&!o.publish_asset_url&&!o.scheduled_post_date&&!o.studio_scheduled_at&&!o.youtube_scheduled_publish_at&&!o.publish_retry_eligible&&!(["Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At","Platform_Post_ID","Platform_Media_ID","IG_Carousel_Parent_Container_ID","SM_Factory_Supabase_Approval_Receipt"].some(k=>o.error_messages?.[k]))&&Number(o.error_messages?.Publish_Attempt_Count||0)===0&&Number(o.error_messages?.Studio_Publish_Dispatch_Count||0)===0;
function exactPartial(req,parent,rows,outputs){
  if(!Array.isArray(outputs)||outputs.length!==2||rows.length!==3||req.production_job?.job_id)return false;
  const o=outputs.find(x=>x.id===partialInstagram.id);
  if(!safeHeldSeed(o)||o.airtable_record_id!==partialInstagram.record||o.output_number!==partialInstagram.number||o.content_item_id!==CID||o.content_profile_id!==parent.content_profile_id||o.platform!=="Instagram"||o.studio_output_type!=="Carousel"||!same(o.error_messages?.Production_Request_Output,[partialInstagram.pro]))return false;
  const ig=rows.find(x=>x.airtable_record_id===partialInstagram.pro);
  if(!ig||ig.platform!=="Instagram"||ig.output_type!=="Carousel"||ig.production_request_id!==RID||ig.enabled!==true||ig.content_item_id!==CID||ig.platform_output_id!==o.id)return false;
  return Object.entries(remainingRows).every(([key,id])=>{
    const p=rows.find(x=>x.airtable_record_id===id);
    return p&&p.enabled===true&&p.production_request_id===RID&&p.platform+"::"+p.output_type===key&&!p.content_item_id&&!p.platform_output_id;
  });
}
const one=rows=>Array.isArray(rows)&&rows.length===1?rows[0]:null;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export async function resumeCityIslandFormat4522({read,bucket,runnerReady,runStage,clock=()=>new Date()}) {
  if(!bucket||!await runnerReady())return {skipped:"protected_runner_not_ready"};
  const req=one(await read("production_requests?id=eq."+RID+"&select=*&limit=2"));
  if(!req||req.airtable_record_id!==REQUEST||req.request_status!=="Draft"||req.promoted_content_item_id
    ||!String(req.production_notes||"").split("\n").includes("[factory-revision-open] by=owner-confirmed-4522")
    ||!["Photo Set","Carousel"].includes(req.publish_status?.Master_Content_Type)
    ||req.publish_status?.Voiceover_Mode!=="No"||req.publish_status?.Background_Music_Mode!=="No"
    ||req.master_asset_status!=="Ready"||!same(req.master_assets?.map(a=>a.media_asset_record_id),photos)
    ||req.master_assets?.some(a=>a.media_kind!=="photo"||a.source!=="library"||!a.google_drive_file_id)
    ||!same(req.publish_status?.City_Island_4522_Recovery?.ordered_photos,photos))return {skipped:"exact_revision_receipt_unavailable"};
  const [parentRows,outputs,rows,ideas]=await Promise.all([
    read("content_items?production_request_id=eq."+RID+"&select=id,airtable_record_id,production_request_id,content_profile_id,extras,voiceover_status&limit=2"),
    read("platform_outputs?content_item_id=eq."+CID+"&select=*&limit=5"),
    read("production_request_outputs?production_request_id=eq."+RID+"&enabled=eq.true&select=*&limit=5"),
    read("idea_candidates?id=eq."+encodeURIComponent(req.idea_candidate_id)+"&select=id,airtable_record_id,status,payload&limit=2"),
  ]);
  const parent=one(parentRows),idea=one(ideas),wrong=Array.isArray(outputs)?outputs.find(o=>isRetiredCityIslandOutput(req,parent,o)):null;
  if(parent?.id!==CID||parent.airtable_record_id!=="recAXUfUCbt9VWvhp"||!wrong||!isRetiredCityIslandOutput(req,parent,wrong)
    ||parent.extras?.Content_Type!=="Carousel"||parent.extras?.Include_Voiceover!=="No"||parent.extras?.Include_Background_Music!=="No"||parent.voiceover_status!=="Not Needed"
    ||idea?.airtable_record_id!=="rec0b6e1f24a7f437"||idea.status!=="Promoted"
    ||idea.payload?.Production_Content_Type!=="Photo Set"
    ||idea.payload?.Promoted_Content_Record_ID!==parent.airtable_record_id
    ||!same(idea.payload?.Studio_Matched_Media_Assets,photos)
    ||!same(idea.payload?.Production_Target_Platforms,plan.platforms)||!Array.isArray(rows))return {skipped:"same_parent_revision_changed"};
  const nativePlan=ownerPhotoSetPlanMatches(req.output_plan?.items,plan.expected);
  const nativeRows=ownerPhotoSetPlanMatches(rows.map(r=>({platform:r.platform,output_type:r.output_type})),plan.expected);
  let stage;
  if(exactPartial(req,parent,rows,outputs)&&nativePlan&&nativeRows&&req.output_plan_status==="Ready"&&req.variant_status==="Ready"&&req.variant_manifest?.complete===true){
    // Only after the original attempt has returned and the existing IG row
    // has an independently verified reciprocal link. This is not replay.
    const priorObject=await bucket.get("studio/recovery/4522/city-island/promote.json");
    const prior=priorObject?await priorObject.json():null;
    if(prior?.request!==REQUEST||prior.stage!=="promote"||!["returned_readback_required","uncertain_no_automatic_repeat"].includes(prior.status))return {skipped:"original_promotion_receipt_unsettled"};
    const leases=await read("studio_global_workload_leases?lease_until=gt."+encodeURIComponent(clock().toISOString())+"&select=lease_until&limit=1");
    if(!Array.isArray(leases)||leases.length)return {skipped:"workload_active_or_unverified"};
    stage="complete-missing";
  }else if(outputs.length!==1||rows.some(row=>row.platform_output_id))return {skipped:"same_parent_revision_changed"};
  else if(!nativePlan&&!rows.length&&!req.output_plan?.items?.length&&req.variant_status==="None")stage="plan";
  else if(nativePlan&&nativeRows&&req.output_plan_status==="Ready"&&req.variant_status==="None")stage="variants";
  else if(nativePlan&&nativeRows&&req.output_plan_status==="Ready"&&req.variant_status==="Ready"&&req.variant_manifest?.complete===true)stage="promote";
  else return {skipped:"waiting_for_verified_native_plan_or_variants"};
  const key="studio/recovery/4522/city-island/"+stage+".json";
  const receipt={request:REQUEST,stage,at:clock().toISOString(),status:"reserved",provider_actions:0,final_approval_actions:0};
  if(!await bucket.put(key,JSON.stringify(receipt),{onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json"}}))return {skipped:"stage_already_reserved"};
  try {
    await runStage(stage,plan);
    receipt.status="returned_readback_required";
  }catch(error){receipt.status="uncertain_no_automatic_repeat";receipt.error=String(error?.message||error).slice(0,250);}
  await bucket.put(key,JSON.stringify(receipt),{httpMetadata:{contentType:"application/json"}});
  return receipt;
}
