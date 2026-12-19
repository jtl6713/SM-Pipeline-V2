/** Single-output copy correction coordinator. It never publishes or touches siblings.
 * The injected commit must atomically vacate the authoritative schedule and apply
 * the review hold under the same reservation transaction and output CAS. */
const REC=/^rec[A-Za-z0-9]{14}$/;
const clean=x=>String(x??'').trim();
const fail=reason=>({status:'deferred',reason});
export async function correctOneOutput({id,profileId,caption,hashtags,operationId,ops}={}) {
  if(!REC.test(clean(id))||!REC.test(clean(profileId))||!clean(caption)||!clean(hashtags)||
     !/^[A-Za-z0-9_-]{8,120}$/.test(clean(operationId))) throw Error('invalid correction request');
  for(const method of ['withOutputLock','readOutput','resolveProviderOutcome','commitVacateAndHold','readReceipt'])
    if(typeof ops?.[method]!=='function') throw Error('missing protected correction adapter');
  return ops.withOutputLock(id,async()=>{
    const before=await ops.readOutput(id);
    if(!before || before.airtable_record_id!==id || before.profileId!==profileId || !before.id || !before.updated_at)
      return fail('identity_unverified');
    if(before.published_at || before.platform_post_url || /^(published|publishing|uploading)$/i.test(clean(before.publish_status)))
      return fail('already_published_or_in_flight');
    if(before.do_not_publish!==false || before.auto_publish_enabled!==false || before.test_run_id || !before.final_file_url ||
       !['Ready for Review','Approved for Publishing'].includes(clean(before.output_status)))
      return fail('held_test_or_media_missing');
    const evidence=await ops.resolveProviderOutcome(before);
    if(evidence?.outcome!=='confirmed_no_external_post') return fail('provider_outcome_unresolved');
    const current=await ops.readOutput(id);
    if(!current || current.id!==before.id || current.updated_at!==before.updated_at)
      return fail('output_changed');
    const result=await ops.commitVacateAndHold({id,profileId,operationId,expected:before,
      caption:clean(caption),hashtags:clean(hashtags),providerEvidence:evidence});
    if(result?.status!=='committed') return fail('commit_unverified');
    const after=await ops.readOutput(id);
    if(!after || after.id!==before.id || after.output_caption!==clean(caption) || after.output_hashtags!==clean(hashtags) ||
       after.do_not_publish!==true || after.auto_publish_enabled!==false || after.review_status==='Approved' ||
       after.scheduled_post_date || after.studio_scheduled_at || after.youtube_scheduled_publish_at ||
       after.final_file_url!==before.final_file_url || after.published_at || after.platform_post_url)
      return fail('readback_unverified');
    const receipt=await ops.readReceipt(operationId);
    if(receipt?.output_id!==id || receipt?.profile_id!==profileId || receipt?.publishing_authorized!==false ||
       receipt?.caption!==clean(caption) || receipt?.hashtags!==clean(hashtags) || receipt?.review_required!==true)
      return fail('receipt_unverified');
    return {status:'corrected_for_review',output_id:id,publishing_authorized:false};
  });
}
