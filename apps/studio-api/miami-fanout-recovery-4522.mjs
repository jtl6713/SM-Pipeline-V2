/** Exact Miami recovery admission. Reuse the normal protected producer; no hold release here. */
const TARGETS=[
  {request:"recUnP9FmzQoYQfVK",record:"recaE609lSwD9Lq6F",number:11793},
  {request:"recvKu5Atft7gLJlM",record:"recFVNiNB1x5PHNhS",number:11811},
];
const REASON="Recovery fanout requires separate safety verification before publishing.";
const one=x=>Array.isArray(x)&&x.length===1?x[0]:null;
export async function resumeMiamiFanout4522({read,bucket,runnerReady,resume,clock=()=>new Date()}){
  if(!await runnerReady())return {skipped:"protected_runner_not_ready"};
  const results=[];
  for(const t of TARGETS){
    const key="studio/recovery/4522/fanout/"+t.record+".json";
    if(await bucket.get(key))continue;
    const req=one(await read("production_requests?airtable_record_id=eq."+t.request+"&select=id,airtable_record_id,promoted_content_item_id,request_status,variant_status,variant_manifest,production_job&limit=2"));
    if(!req||req.request_status!=="Promoted"||req.variant_status!=="Ready"||req.variant_manifest?.complete!==true||req.production_job?.step!=="done")continue;
    const row=one(await read("platform_outputs?airtable_record_id=eq."+t.record+"&select=*&limit=2"));
    if(!row||row.airtable_record_id!==t.record||row.output_number!==t.number||row.content_item_id!==req.promoted_content_item_id||row.platform!=="Facebook"||row.platform_output_type!=="Facebook Photo Set"
      ||row.output_status!=="Ready for Review"||row.render_status!=="Native Photo Route"||row.review_status!=="Pending Review"||row.publish_status!=="Not Ready"
      ||row.do_not_publish!==true||row.publish_hold_source!=="pipeline"||row.publish_hold_reason!==REASON||row.error_messages?.Publish_Hold_Reason!==REASON
      ||row.auto_publish_enabled!==false||row.publish_retry_eligible||row.test_run_id||row.scheduled_post_date||row.studio_scheduled_at||row.published_at||row.platform_post_url||row.platform_publish_response||row.publish_asset_url
      ||row.selected_assets?.authority!=="studio_owner_uploaded_exact_source"||row.selected_assets?.production_request_record_id!==t.request||row.selected_clip_count!==8||row.selected_assets?.selected_clips?.length!==8)continue;
    const slides=await read("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([t.number]))+"&select=airtable_record_id&limit=1");
    if(!Array.isArray(slides)||slides.length)continue;
    const receipt={...t,at:clock().toISOString(),state:"reserved",provider_writes:0,approval_actions:0};
    if(!await bucket.put(key,JSON.stringify(receipt),{onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json"}}))continue;
    try{
      const result=await resume(t.request);
      receipt.state=(result?.payload?.accepted===true||result?.accepted===true)?"producer_accepted":"resume_not_confirmed";
    }catch{receipt.state="uncertain_no_automatic_repeat";}
    await bucket.put(key,JSON.stringify(receipt),{httpMetadata:{contentType:"application/json"}});
    results.push(receipt);
  }
  return {results};
}
