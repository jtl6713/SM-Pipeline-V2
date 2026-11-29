// Read-only cohort planning. Never a scheduler or publication authorization.
const validId=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v??""));
const platforms=new Set(["Facebook","Instagram","TikTok","YouTube"]);
const profiles=new Set(["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recgtK8Z7eNADNtVy","recpNlNn6U6eq0M9r"]);
const result=(r,queue)=>({output:r.output,record_id:r.record_id,profile_id:r.profile_id,platform:r.platform,queue,actions_enabled:false});
const bools=["is_test","has_hold_reason","has_public_receipt","lock_present","manual_required","quality_hold","factory_receipt","legacy_approval","direct_media","final_media","preview_media","source_manifest","encoded_receipt","saved_remote_identity","response_present"];
const valid=r=>Number.isSafeInteger(r?.output)&&r.output>0&&validId(r.record_id)&&profiles.has(r.profile_id)&&platforms.has(r.platform);
export function historicalBulkPlan(manifest,rows,{nowMs,batchSize=50}={}){
  if(manifest?.schema!=="3096-historical-backlog-inventory-v1"||
     manifest.owner_authorization_comment!==7264651050||
     !Array.isArray(manifest.targets)||!manifest.targets.length||
     !Array.isArray(rows)||rows.length!==manifest.targets.length||
     !Number.isFinite(nowMs)||!Number.isInteger(batchSize)||batchSize<25||batchSize>50)
    throw Error("complete_frozen_cohort_and_readback_required");
  const byId=new Map(),nums=new Set();
  for(const r of rows){
    if(!valid(r)||byId.has(r.record_id)||nums.has(r.output)||
       bools.some(k=>typeof r[k]!=="boolean")||
       typeof r.do_not_publish!=="boolean"||typeof r.auto_publish_enabled!=="boolean"||
       ![null,true,false].includes(r.publish_retry_eligible)||
       ![null,true,false].includes(r.cooldown)||
       !Number.isFinite(Date.parse(r.scheduled_post_date??""))||
       !Number.isFinite(Date.parse(r.updated_at??"")))
      throw Error("canonical_identity_or_readback_fields_invalid");
    byId.set(r.record_id,r);nums.add(r.output);
  }
  const seen=new Set(),cases=[];
  for(const t of manifest.targets){
    const r=byId.get(t.record_id);
    if(!valid(t)||seen.has(t.record_id)||!r||r.output!==t.output||
       r.profile_id!==t.profile_id||r.platform!==t.platform||
       !["missing_remote_identity_requires_publisher_preflight","inflight_requires_lock_and_receipt_preflight"].includes(t.recovery_lane))
      throw Error("frozen_identity_mismatch");
    seen.add(t.record_id);
    let queue;
    if(r.has_public_receipt)queue="preserve_recorded_publication";
    else if(r.do_not_publish||r.has_hold_reason||r.quality_hold||r.manual_required||
            !r.auto_publish_enabled||r.publish_retry_eligible===false)queue="preserve_hold_or_disable";
    else if(t.recovery_lane==="inflight_requires_lock_and_receipt_preflight"||r.lock_present||r.cooldown||
            r.publish_status==="Publishing"||r.saved_remote_identity||r.response_present)queue="reconcile_operation_or_receipt";
    else if(r.is_test||r.output_status!=="Approved for Publishing"||r.review_status!=="Approved"||
            r.publish_method!=="Automated"||Date.parse(r.scheduled_post_date)>nowMs)
      queue="no_longer_current_overdue";
    else if(!r.factory_receipt&&!r.legacy_approval)queue="original_approval_evidence_check";
    else if(!["Ready to Schedule","Ready to Publish"].includes(r.publish_status))queue="stage_state_review";
    else if(r.render_status==="Native Photo Route")queue="verify_native_gallery_package";
    else if(r.render_status!=="Rendered")queue="render_state_review";
    else if(!r.final_media||!r.direct_media)queue="verify_media_staging";
    else queue="verify_original_encoded_media";
    cases.push(result(r,queue));
  }
  // Historic attempt counts deliberately do not classify a public receipt.
  // All media queues still require live provider/fence/MAE checks. The batches
  // are worklists, not mutation batches or lists of cleared outputs.
  const counts={},groups=new Map();
  for(const c of cases){
    counts[c.queue]=(counts[c.queue]||0)+1;
    const key=c.profile_id+"|"+c.platform+"|"+c.queue;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(c);
  }
  const batches=[];
  for(const [key,group] of groups)
    for(let i=0;i<group.length;i+=batchSize)batches.push({key,outputs:group.slice(i,i+batchSize).map(c=>c.output),actions_enabled:false});
  return {status:"read_only_work_plan",count:cases.length,counts,batches,cases,schedule_authorized:false,provider_writes:0,output_writes:0};
}
