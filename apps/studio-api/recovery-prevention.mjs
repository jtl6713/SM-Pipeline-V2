// #4874. A proposal requests canonical verification, never permission to publish.
// Only a previously validated Home snapshot may enter this selector.
export function preDueRiskPlan(snapshot, now) {
  const {failed, past_due} = snapshot.buckets;
  const failedIds = new Set(failed.rows.map(r => r.id));
  const overdue = new Set(past_due.rows.map(r => r.id));
  const receipt = snapshot.predueObservation;
  const risks = receipt && receipt.observedAt <= now && now - receipt.observedAt < 600000
    ? receipt.rows.filter(r => !failedIds.has(r.id) && !overdue.has(r.id) &&
        r.dueAt > now && r.dueAt <= now + 3600000 &&
        r.reasons.length === 1 && r.reasons[0] === 'ready_to_schedule_unarmed')
      .sort((a,b) => a.dueAt - b.dueAt || a.id.localeCompare(b.id)) : [];
  return {checkReadiness: risks.length,reconcileDelivery:past_due.rows.filter(r=>!failedIds.has(r.id)).length,risks};
}
export function preventionPlan(snapshot, now) {
  const {failed,asset_ready_ideas,stuck_production}=snapshot.buckets;
  const failedIds=new Set(failed.rows.map(r=>r.id));
  const qualified = new Set((snapshot.ideaQualifications?.rows ?? [])
    .filter(q => q.outcome === 'catalog_route_qualified' && q.observedAt <= now &&
      now - q.observedAt < 600000).map(q => q.ideaId));
  const excluded = new Set((snapshot.ideaQualifications?.rows ?? [])
    .filter(q => q.outcome === 'existing_request').map(q => q.ideaId));
  return {
    past_due: preDueRiskPlan(snapshot,now),
    failed: {verifySignature: failedIds.size},
    asset_ready_ideas: {verifyHandoff: asset_ready_ideas.rows.filter(r =>
      qualified.has(r.id) && !excluded.has(r.id) &&
      ['selected_intent_reference','native_selection_candidate','narrated_selection_candidate'].includes(r.triage)).length},
    stuck_production: {verifyLease: stuck_production.rows.filter(r => !failedIds.has(r.id) &&
      ['reconciliation_indicated','recorded_blocker'].includes(r.triage)).length}
  };
}


/** Fixed overlap shared by both admission owners. A legacy readiness receipt
 * without output_type remains eligible only for the original Facebook lane.
 * Do not broaden to TikTok drafts, IG containers, or saved provider identities. */
const ownedMp4=value=>/^https:\/\/media\.chicagoshining\.com\/[^?#]+\.mp4(?:\?[^#]*)?$/i.test(String(value||''));
export function youtubeVirginReadinessReceiptCandidate(row,reasons){
  return row?.platform==='YouTube'&&/^YouTube Shorts?$/i.test(String(row.platform_output_type||''))&&
    row.publish_status==='Ready to Schedule'&&ownedMp4(row.publish_asset_url)&&
    reasons?.length===1&&reasons[0]==='ready_to_schedule_unarmed'&&
    Date.parse(row.studio_scheduled_at)===Date.parse(row.scheduled_post_date)&&
    Number(row.attempt_count||0)===0&&!row.dispatch_at&&!row.youtube_video_id&&!row.youtube_upload_job_id&&
    !row.platform_post_id&&!row.publish_error_stage&&!row.publish_hold_reason&&
    ['','YT0'].includes(String(row.youtube_stage||'').trim().toUpperCase());
}
export function priorityReadinessScope(item){
  return item?.platform==='Facebook' ||
    (item?.platform==='YouTube' && item.first_readiness_candidate===true && /^YouTube Shorts?$/i.test(String(item?.output_type||'')));
}

// Source-side only. The existing owner must acquire the shared admission
// before reading evidence. No caller-provided IDs cross the RPC boundary.
export async function repairPreDue({admit, readSnapshot, readReadiness, repair, healthy, now = Date.now}) {
  if (!healthy()) return {status:'unavailable'};
  return admit(async () => {
    let snapshot,risks;
    try{
      snapshot = await readSnapshot();
      ({risks} = preDueRiskPlan(snapshot,now()));
    }catch{return {status:'unavailable'};} // known pre-execution read failure
    if (!risks.length) return {status:'idle'};
    let receipt;
    try{receipt=await readReadiness();}catch{return {status:'unavailable'};}
    const at = now();
    const items = receipt?.items;
    if (!healthy() || receipt?.status !== 'structural_scan_only' ||
        receipt.publication_authorized !== false || receipt.output_writes !== 0 ||
        receipt.provider_writes !== 0 || !Array.isArray(items) || items.length > 600 ||
        receipt.scanned !== items.length || Date.parse(receipt.checked_at) !== snapshot.predueObservation.observedAt ||
        at - snapshot.predueObservation.observedAt >= 600000 || at - snapshot.observedAt >= 600000 ||
        at < snapshot.predueObservation.observedAt) return {status:'blocked_before_execution'};
    const scoped = new Set(items.filter(priorityReadinessScope).map(i=>i.id));
    const eligible = risks.filter(r => scoped.has(r.id) && r.dueAt > at);
    if (!eligible.length) return {status:'idle'};
    const candidate = eligible[Math.floor(at/300000) % eligible.length];
    const matches = items.filter(i => i?.id === candidate.id);
    const item = matches[0];
    if (matches.length !== 1 || item.window !== '2h' || Date.parse(item.due) !== candidate.dueAt ||
        !priorityReadinessScope(item) || item.reasons?.length !== 1 ||
        item.reasons[0] !== 'ready_to_schedule_unarmed') return {status:'blocked_before_execution'};
    const result = await repair({...receipt, scanned:1, risk_count:1, items:[item]});
    if (result?.status === 'repaired' && result.provider_calls === 0 && result.output_writes === 1 &&
        result.repaired?.length === 1 && result.repaired[0].output_record_id === item.id)
      return {status:'readiness_repaired',id:item.id};
    if (result?.output_writes !== 0 || result.provider_calls !== 0) throw Error('unconfirmed_readiness');
    if(result.status==='busy'||result.status==='unavailable')return {status:result.status};
    return {status:'no_verified_repair'};
  });
}

const noNativeRepair = status => ({status,provider_calls:0,output_writes:0});
const sameReadinessItem=(a,b)=>a?.id===b?.id&&a?.profile===b?.profile&&a?.output===b?.output&&
  a?.platform===b?.platform&&(a?.platform==='Facebook'||(a?.output_type===b?.output_type&&a?.first_readiness_candidate===b?.first_readiness_candidate))&&a?.window===b?.window&&a?.due===b?.due&&
  a?.reasons?.length===1&&b?.reasons?.length===1&&a.reasons[0]===b.reasons[0];

/** Only the separately fenced first-readiness scope may use this
 * adapter. Acquire the existing predue lease (not a new mutation lane), then
 * recheck the exact immutable source receipt before a single native CAS.
 * A lost CAS response is an unknown action, NOT a zero-write settlement.
 */
export async function runPreDueNativeRepair({readiness,acquire,readReadiness,execute,rest,notify,
  healthy,now=Date.now}) {
  const item=readiness?.items?.[0];
  if(!healthy()||readiness?.items?.length!==1||!priorityReadinessScope(item)||
     item?.window!=='2h'||item?.reasons?.length!==1||item.reasons[0]!=='ready_to_schedule_unarmed'||
     !/^rec[A-Za-z0-9]{14}$/.test(item.id)||!(Date.parse(item.due)>now()))return noNativeRepair('unavailable');
  const leased=await acquire(async()=>{
    if(!healthy())return noNativeRepair('unavailable');
    let latest;
    try{latest=await readReadiness();}catch{return noNativeRepair('unavailable');}
    const at=now(),checked=Date.parse(latest?.checked_at);
    if(!healthy()||latest?.status!=='structural_scan_only'||latest.publication_authorized!==false||
       latest.provider_writes!==0||latest.output_writes!==0||!Array.isArray(latest.items)||
       latest.scanned!==latest.items.length||latest.scanned>600||latest.checked_at!==readiness.checked_at||
       !Number.isFinite(checked)||checked>at||at-checked>=600000||!(Date.parse(item.due)>at))
      return noNativeRepair('unavailable');
    const matches=latest.items.filter(x=>x?.id===item.id);
    if(matches.length!==1||!sameReadinessItem(matches[0],item))return noNativeRepair('unavailable');
    let attempted=false,confirmed=null,uncertain=false;
    const exactRest=async(query,options)=>{
      // The one supported technical correction changes readiness only. No
      // other native REST/provider/slide/collection action is admitted.
      if(!healthy()||!(Date.parse(item.due)>now())||attempted||options?.method!=='PATCH'||
         !query.startsWith('platform_outputs?id=eq.')||
         !query.split('&').includes('airtable_record_id=eq.'+encodeURIComponent(item.id))||
         options?.body?.publish_status!=='Ready to Publish')throw Error('predue_exact_cas_denied');
      if(item.platform==='YouTube'){
        const b=options.body, parts=query.split('&'), bag=b.error_messages,
          stamp=bag?.Studio_4038_PreDue_Weed_Repair_Receipt;
        if(Object.keys(b).some(k=>!['updated_at','publish_status','publish_retry_eligible','error_messages'].includes(k))||
          b.publish_retry_eligible!==true||!Number.isFinite(Date.parse(b.updated_at))||
          !parts.some(q=>q.startsWith('updated_at=eq.'))||
          !parts.includes('scheduled_post_date=eq.'+encodeURIComponent(item.due))||
          !parts.includes('published_at=is.null')||!parts.includes('platform_post_url=is.null')||
          !parts.includes('do_not_publish=eq.false')||!parts.includes('auto_publish_enabled=eq.true')||
          !parts.includes('publish_method=eq.Automated')||!parts.includes('review_status=eq.Approved')||
          !parts.includes('output_status=eq.Approved%20for%20Publishing')||
          !parts.includes('publish_hold_set_at=is.null')||!parts.includes('test_run_id=is.null')||
          stamp?.output_record_id!==item.id||stamp?.platform!=='YouTube'||
          stamp?.output_type!==item.output_type||stamp?.actions?.length!==1||
          stamp.actions[0]!=='arm_ready_to_publish')throw Error('predue_youtube_exact_cas_denied');
      }
      attempted=true;
      uncertain=true;
      // Return only the two required commit-verification scalars, not the
      // full output document with large JSON bags.
      const rows=await rest(query+'&select=airtable_record_id,publish_status',options);
      if(!Array.isArray(rows)||rows.length>1||
         (rows.length===1&&(rows[0]?.airtable_record_id!==item.id||rows[0]?.publish_status!=='Ready to Publish')))
        throw Error('predue_cas_readback_unverified');
      confirmed=rows.length;
      uncertain=false;
      return rows;
    };
    const result=await execute(readiness,exactRest);
    // The native legacy helper may catch a transport error and report zero
    // writes. Retain the durable priority claim if the attempted outcome
    // is unknown; no replay from the cached readiness receipt.
    if(uncertain||!result||result.provider_calls!==0||
       result.output_writes!==(confirmed??0))throw Error('predue_native_outcome_unconfirmed');
    if(confirmed===1){
      if(result.status!=='repaired'||result.repaired?.length!==1||
         result.repaired[0]?.output_record_id!==item.id)throw Error('predue_native_receipt_unconfirmed');
      // Existing profile-summary dirty notification is equivalent to the
      // legacy path; it is not a provider delivery receipt.
      try{await notify(item.id);}catch{console.warn('4874 predue committed readiness; dirty notification unavailable');}
    }
    return result;
  });
  if(leased?.status==='busy'||leased?.status==='unavailable')return noNativeRepair(leased.status);
  if(leased?.status!=='returned'||!leased.result)throw Error('predue_native_lease_unconfirmed');
  return leased.result;
}

/** The agent is a first readiness arm, not a provider recovery adapter.
 * Exclude any existing provider, lock, hold or previous dispatch identity.
 * Legacy saved-ID reconciliation is responsible for those records.
 */
export function preDueReadinessEntrySafe(entry,item,now){
  const row=entry?.row,bag=row?.error_messages;
  if(!row||!bag||typeof bag!=='object'||Array.isArray(bag)||
    row.airtable_record_id!==item?.id||!priorityReadinessScope(item)||row.platform!==item.platform||
    row.content_profile_id!==item.profile||row.output_number!==item.output||
    row.review_status!=='Approved'||row.output_status!=='Approved for Publishing'||
    row.publish_status!=='Ready to Schedule'||row.publish_method!=='Automated'||
    row.do_not_publish!==false||row.auto_publish_enabled!==true||row.test_run_id||
    row.publish_hold_reason||row.publish_hold_set_at||row.platform_post_id||row.published_at||
    row.platform_post_url||row.publish_error_stage||row.publish_error_message||
    Date.parse(row.scheduled_post_date)!==Date.parse(item.due)||!(Date.parse(item.due)>now))return false;
  const has = value => value!=null && String(value).trim()!=='' && !['[]','{}','null'].includes(String(value).trim());
  if([bag.Platform_Post_ID,bag.Platform_Media_ID,bag.FB_Slideshow_Meta_Video_ID,
      bag.FB_Photo_IDs,bag.FB_Photo_IDs_JSON,bag.Publish_Hold_Reason,
      bag.Publish_Error_Stage,bag.Publish_Locked_By,bag.Publish_Locked_At,bag.Publish_Started_At,
      bag.Studio_Publish_Dispatch_At,row.publish_locked_by,row.publish_started_at].some(has)||
     Number(bag.Studio_Publish_Dispatch_Count||0)!==0)return false;
  if(row.platform==='YouTube'){
    // Additional scope is intentionally virgin Shorts only. Existing live
    // provider IDs, upload job/receipt, attempt evidence, private/draft states,
    // hold history, or a non-native package must go through reconciliation.
    if(row.platform_output_type!==item.output_type||
       !/^YouTube Shorts?$/i.test(row.platform_output_type)||
       !ownedMp4(row.publish_asset_url)||
       Date.parse(row.studio_scheduled_at)!==Date.parse(item.due)||
       !['','YT0'].includes(String(row.youtube_stage||'').trim().toUpperCase())||
       !['','YT0'].includes(String(bag.YouTube_Stage||'').trim().toUpperCase())||
       [row.platform_publish_response,row.platform_publish_response_text,row.youtube_scheduled_publish_at,
        row.publish_hold_released_at,row.publish_hold_source,bag.YouTube_Video_ID,bag.YouTube_Upload_Job_ID,
        bag.YouTube_Upload_Status,bag.YouTube_Privacy_Status,bag.YouTube_Scheduled_Publish_At,
        bag.YouTube_Upload_Response,bag.YouTube_Upload_Response_JSON,bag.YouTube_Response_JSON,
        bag.YouTube_Error_Message,bag.Publish_Error_Message,bag.Publish_Next_Retry_At,
        row.publish_next_retry_at,bag.Studio_Publish_Dispatch_Note,bag.Studio_4038_PreDue_Weed_Repair_Receipt].some(has)||
       [bag.Publish_Attempt_Count,bag.YouTube_Upload_Attempt_Count].some(x=>Number(x||0)!==0))return false;
  }
  return ![row.publish_next_retry_at,bag.Publish_Next_Retry_At].some(x=>Date.parse(x)>now);
}

// Compatibility for focused legacy Facebook contract tests. New callers use
// the fixed shared scope above, never an arbitrary provider.
export const preDueFacebookReadinessEntrySafe=(entry,item,now)=>
  item?.platform==='Facebook'&&preDueReadinessEntrySafe(entry,item,now);

export const PAST_DUE_TRANSFER_PROTOCOL='past-due-readiness-agent-epoch2-v1';
export const pastDueTransferProtocolAllowed=value=>value===PAST_DUE_TRANSFER_PROTOCOL;
export function unarmedPastDueDenial(row){
  return row?.owner==='legacy'&&row.epoch===1?{status:'not_owner',owner:'legacy',epoch:1}:{status:'unavailable'};
}
