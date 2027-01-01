import {
  FACTORY_HANDOFF_SIGNATURE,
  scanRecentProductionFactoryHandoffs,
  matchesStaleTikTokReviewSignature,
} from "./quality-factory-handoff.mjs";
import {FACTORY_PROJECTION_KEY} from "./factory-projection-observation-5787.mjs";
import {recordDailyJudyAcceptance} from "./quality-acceptance-ledger-5787.mjs";
import {retryHeartbeatReceipt} from "./recovery-heartbeat-watchdog.mjs";
import {readCustomerRecoveryWorklist,selectCustomerRecoveryTargets,settleCustomerRecoverySignals,recordCustomerRecoverySignals,summarizeProductionAccountability,unroutedQualityProductionCases} from "./customer-production-recovery.mjs";
import {recordQualityFactoryActivity,readQualityFactoryActivity,selectRetainedQualityCases,selectPositiveFactoryProjectionTargets,selectOverdueProductionCases} from "./quality-factory-activity-5787.mjs";
import {inspectNextSettledRender} from "./quality-render-claim-4403.mjs";
import {collectQualityGovernance,GOVERNANCE_PROFILES} from "./quality-lifecycle-governance.mjs";
import {readHomeAgentActivity} from "./recovery-agent-activity-home.mjs";
import {readPriorityOwnership} from "./recovery-priority-admission.mjs";
import {readOverdueLedger} from "./recovery-overdue-accountability.mjs";
import {readDashboardHead} from "./home-dashboard-cache.mjs";

/**
 * Small on-schedule Quality Agent detection, never a second producer.
 * Stagger from Airtable retirement heartbeat and other one-minute healers.
 * The emergency kill switch is allowlisted at runtime.
 */
export function shouldRunQualityFactoryHandoffCron({
  cron, minute, source, configured, disabled=false,
}={}) {
  return cron==="* * * * *"
    && source==="supabase"
    && configured===true
    && disabled!==true
    && Number.isInteger(minute) && minute>=0 && minute<=59
    && minute % 5===2;
}

export function qualityFactoryHandoffCronReceipt(report) {
  if (!report || report.status!=="ok" || !Array.isArray(report.reports)
      || !Array.isArray(report.findings)) {
    return {
      signature:FACTORY_HANDOFF_SIGNATURE,
      status:"unavailable",outcome:"no_clearance_from_missing_evidence",
      publish_actions:0,schedule_actions:0,approval_actions:0,
    };
  }
  return {
    signature:FACTORY_HANDOFF_SIGNATURE,status:"checked",
    scanned:report.scanned,repair_required:report.incomplete_count,
    verification_required:report.verification_required_count,
    finding_count:report.findings.length,
    // No captions/URLs/media/access tokens or PII in worker logs.
    stages:[...new Set(report.findings.map(x=>String(x.stage||"unknown")))],
    checked_at:report.checked_at,
    ...(report.scope==="completed_automatic_library_fanout_recoveries"?{
      scope:report.scope,
      // Exact bounded identities and counts only; never log media or credentials.
      fanout_recovery_checks:report.reports.filter(r=>/^rec[A-Za-z0-9]{14}$/.test(r.request_id||"")).slice(0,8).map(r=>({
        request_id:r.request_id,status:r.status,stage:r.stage,
        expected_count:r.expected_count,actual_count:r.actual_count,ready_count:r.ready_count,
        publishing_authorized:false,
      })),
    }:{}),
    ...(report.story_preview_verification?{story_preview_verification:report.story_preview_verification}:{}),
    publish_actions:0,schedule_actions:0,approval_actions:0,
  };
}

/**
 * Read-only background scan for the most recent 4 production requests.
 * This loop never calls I3/I4, R4/R5, gallery generation, approval or provider
 * writes. Existing zero-output and render claim-governed healers stay separate.
 */
async function runQualityFactoryHandoffCronImpl({
  read,readPreview,logger=()=>{},limit=4,
  canaryRecordId=null,repair=null,minute=null,renderClaimQa=null,onObservation=null,onTechnicalObservation=null,onTechnicalCandidates=null,onFanoutObservations=null,onProductionIncidents=null,retainedTargets=[],
}={}) {
  // Preserve the bounded read/preview budget. Dedicated ticks inspect both
  // ends of the completed Becky recovery inventory, using the durable heal
  // resolution timestamp rather than the potentially stale request updated_at.
  // Sampling is not exhaustive or a creative approval. Other ticks retain
  // recent and unresolved producer coverage.
  const scope=retainedTargets.length?"retained_cases":minute===7||minute===37?"unresolved_oldest":
    minute===17||minute===47?"unresolved_newest":
    minute===22?"recovered_oldest":minute===52?"recovered_newest":
    minute===12?"fanout_recovered_oldest":minute===42?"fanout_recovered_newest":"recent";
  if(renderClaimQa && typeof renderClaimQa.write==="function"){
    const result=await inspectNextSettledRender({read,readPreview,...renderClaimQa});
    if(typeof onTechnicalObservation==="function")onTechnicalObservation({result,at:Date.now()});
    logger({signature:"QA-CONCURRENT-RENDER-4403",...result,
      approval_actions:0,publish_actions:0,schedule_actions:0});
  }
  // Eight bounded unresolved requests are inspected per failure tick, enough to
  // include the original Miami 2026-12-12 8-request stalled stamp cohort.
  // The ordinary recent and recovered checks keep their previous read budgets.
  const scopedLimit=scope.startsWith("unresolved_")||scope==="retained_cases"&&(minute===7||minute===37)?Math.max(8,Number(limit)||4):limit;
  const report=await scanRecentProductionFactoryHandoffs({read,readPreview,limit:scopedLimit,scope,retainedTargets:retainedTargets.map(t=>t.requestId),onTechnicalCandidates,onFanoutObservations,onProductionIncidents});
  if(typeof onObservation==="function")onObservation(report);
  const receipt=qualityFactoryHandoffCronReceipt(report);
  logger(receipt);
  // No default write authority. A protected deployment may authorize one
  // exact, independently checked candidate, not a general backlog scan.
  if(typeof repair!=="function" || !/^rec[A-Za-z0-9]{14}$/.test(String(canaryRecordId||""))) return receipt;
  let finding=report.findings.find(x=>x.record_id===canaryRecordId &&
    x.reason==="stale_tiktok_waiting_schedule_blocks_review");
  // A configured exact canary may predate the four newest plans. One bounded
  // ID-indexed lookup is permitted only for that explicit target. The adapter
  // rechecks the full parent, ownership, plan and media before any write.
  if(!finding) {
    try {
      const rows=await read("platform_outputs?airtable_record_id=eq."+encodeURIComponent(canaryRecordId)
        +"&select=airtable_record_id,output_number,content_item_id,platform,studio_output_type,"
        +"render_status,output_status,review_status,publish_status,tiktok_draft_status,"
        +"auto_publish_enabled,do_not_publish,scheduled_post_date,studio_scheduled_at,"
        +"youtube_scheduled_publish_at,published_at,platform_post_url,test_run_id&limit=2");
      if(!Array.isArray(rows)||rows.length>1)throw Error("exact canary inventory unavailable");
      const row=rows[0];
      if(row?.airtable_record_id===canaryRecordId && matchesStaleTikTokReviewSignature(row)) {
        finding={reason:"stale_tiktok_waiting_schedule_blocks_review",record_id:row.airtable_record_id,
          output_id:row.output_number,content_item_id:row.content_item_id};
      }
    } catch {
      const result={...receipt,repair:{status:"unverified",reason:"exact_canary_lookup_unavailable"}};
      logger(result);
      return result;
    }
  }
  if(!finding) {
    const result={...receipt,repair:{status:"skipped",reason:"no_matching_canary_candidate"}};
    logger(result);
    return result;
  }
  try {
    const outcome=await repair({...report,findings:[finding]});
    const result={...receipt,repair:{
      status:outcome?.status==="repaired"?"repaired":outcome?.status==="skipped"?"skipped":"unverified",
      output_id:finding.output_id,
      // The adapter returns a versioned receipt but no untrusted free-form
      // diagnostic is copied to Worker logs.
      signature:"QA-TIKTOK-STALE-SCHEDULE-RFR-v1",
      // Report actionable bounded blocker codes, not arbitrary diagnostics.
      reason: new Set(["no_documented_safe_media_rebuild","source_or_factory_claim_unverified",
        "shared_admission_denied","exact_rebuild_revision_already_attempted","media_rebuilt_review_required",
        "hold_or_prior_provider_evidence","hold_test_or_publishing_evidence",
        "not_stale_native_review_handoff","missing_protected_exact_variant_receipt",
        "current_revision_does_not_match_protected_receipt","exact_revision_already_attempted",
        "exact_parent_or_owned_variants_unverified","public_media_hash_unverified",
        "concurrent_output_revision","concurrent_owner_revision"]).has(outcome?.reason)?outcome.reason:"no_public_blocker_code",
      ...(outcome?.reason==="shared_admission_denied" ? {
        admission_reason:new Set(["capacity_or_circuit","broker_auth_denied","broker_request_rejected",
          "broker_http_unavailable","broker_receipt_invalid","broker_unavailable","broker_timeout",
          "broker_transport_unavailable","invalid_lease_identity","shared_admission_not_configured"]).has(outcome.admission_reason)
          ? outcome.admission_reason : "unknown",
        admission_http_status:Number.isInteger(outcome.admission_http_status)&&outcome.admission_http_status>=100&&outcome.admission_http_status<=599
          ? outcome.admission_http_status : null,
      } : {}),
      approval_actions:0,schedule_actions:0,publish_actions:0,
    }};
    logger(result);
    return result;
  } catch {
    // The durable reservation remains owned by the adapter. Never retry a
    // possibly committed write automatically on this same tick.
    const result={...receipt,repair:{status:"unverified",reason:"repair_requires_reconciliation",
      output_id:finding.output_id}};
    logger(result);
    return result;
  }
}


// Only existing scheduled callers use this wrapper. Manual canaries cannot
// counterfeit the autonomous heartbeat. Recording failures do not trigger repairs.
export async function runQualityFactoryHandoffCron({activityBucket,...options}={}) {
  if(!activityBucket)return runQualityFactoryHandoffCronImpl(options);
  const startedAt=Date.now();
  let report=null,receipt=null,technicalObservation=null,technicalCandidates=null,fanoutObservations=null,productionIncidents=[],retainedTargets=[],customerTargets=[];
  // Replace four existing bounded slots; do not add Supabase queries or a schedule.
  // The small fixed R2 activity receipt provides a fair exact-ID worklist.
  if([2,7,32,37].includes(options.minute)){
    try{
      const n=options.minute===7||options.minute===37?8:4;
      const existing=(await readQualityFactoryActivity(activityBucket,startedAt))?.state;
      const regular=selectRetainedQualityCases(existing,n,{now:startedAt,minReinspectionAge:24*60*60_000,uninspectedOnly:options.minute===7||options.minute===37});
      try{
        const worklist=await readCustomerRecoveryWorklist(activityBucket,startedAt);
        customerTargets=selectCustomerRecoveryTargets(worklist.cases,2,startedAt);
      }catch{console.warn("CUSTOMER_RECOVERY_WORKLIST unavailable");}
      // At most two of the existing exact slots. Never grow the Supabase
      // request limit or let new customer cases starve historical inspection.
      // A newly observed positive Factory card is an evidence-driven priority
      // for the same retained request, not an extra database scan. At most one
      // extra bounded fixed-key R2 read in these four existing slots.
      let projected=[];
      try{
        const object=await activityBucket.get(FACTORY_PROJECTION_KEY);
        if(object&&Number.isSafeInteger(object.size)&&object.size<=24576)
          projected=selectPositiveFactoryProjectionTargets(existing,await object.json(),startedAt);
      }catch{console.warn("JUDY_POSITIVE_FACTORY_PRIORITY unavailable");}
      const overdue=selectOverdueProductionCases(existing,startedAt);
      const exactTarget=t=>{
        const hits=existing?.cases?.filter(c=>c.requestId===t.requestId)??[];
        return hits.length===1?{requestId:t.requestId,contentId:hits[0].contentId??null}:t;
      };
      const priority=[...new Map([...projected,...customerTargets.map(exactTarget),...overdue].map(t=>[t.requestId,t])).values()];
      retainedTargets=[...priority,...regular.filter(r=>!priority.some(t=>t.requestId===r.requestId))].slice(0,n);
    }catch{console.warn("QUALITY_RETAINED_CASE_WORKLIST unavailable");}
  }
  try {
    receipt=await runQualityFactoryHandoffCronImpl({...options,retainedTargets,onObservation:value=>{report=value;},onTechnicalObservation:value=>{technicalObservation=value;},onTechnicalCandidates:value=>{technicalCandidates=value;},onFanoutObservations:value=>{fanoutObservations=value;},onProductionIncidents:value=>{productionIncidents=value;}});
    return receipt;
  } finally {
    try {
      // Oversee the existing correction owners using their already-persisted
      // receipts even when the narrow Production/Factory sample failed.
      // No additional Supabase reads, provider actions or scheduled trigger.
      let governance=null;
      try {
        const profiles=GOVERNANCE_PROFILES.map(id=>({id}));
        governance=await collectQualityGovernance(activityBucket,{
          readActivity:(bucket,now,onEvidence)=>readHomeAgentActivity(bucket,profiles,{},now,{readOwner:readPriorityOwnership,readLedger:readOverdueLedger,onEvidence}),
          readHome:(bucket,now)=>readDashboardHead(bucket,profiles,now),
          report,receipt,fanoutObservations,
        });
      } catch {console.warn("QUALITY_LIFECYCLE_GOVERNANCE unavailable");}
      // Capture terminal requests from the existing authoritative sampler, even
      // when they fell out of the producer retry query before this release.
      let productionAccountability=null;
      try{
        const signals=productionIncidents??[];
        if(signals.length){
          const recorded=await recordCustomerRecoverySignals(activityBucket,signals);
          if(recorded.some(r=>r.status==="capacity_limited"))console.warn("PRODUCTION_SLA_P0","worklist_capacity_limited");
        }
        const worklist=await readCustomerRecoveryWorklist(activityBucket);
        productionAccountability=summarizeProductionAccountability(worklist.cases);
        const q=(await readQualityFactoryActivity(activityBucket))?.state;
        productionAccountability.unroutedKnownProductionRequests=unroutedQualityProductionCases(q,worklist.cases).length;
        if(productionAccountability.executionUnconfirmed||productionAccountability.unroutedKnownProductionRequests)console.warn("PRODUCTION_SLA_P0",JSON.stringify(productionAccountability));
      }catch{console.warn("PRODUCTION_SLA_P0","accountability_unavailable");}
      const observation={startedAt,settledAt:Date.now(),report,receipt,technicalObservation,technicalCandidates,governance,fanoutObservations,retainedTargets,productionAccountability};
      const status=await retryHeartbeatReceipt(()=>recordQualityFactoryActivity(activityBucket,observation,Date.now(),async state=>{
        const daily=await recordDailyJudyAcceptance(activityBucket,state);
        console.info("JUDY_ACCEPTANCE_DAY_5787",daily);
      }),outcome=>console.info("QA_HEARTBEAT_RETRY_5787",JSON.stringify(outcome)));
      if(status!=="recorded")console.warn("QA_FACTORY_ACTIVITY_5787",status);
      else if(customerTargets.length){
        try{
          const results=await settleCustomerRecoverySignals(activityBucket,{targets:customerTargets,report,observations:fanoutObservations,governance});
          console.info("JUDY_CUSTOMER_RECOVERY_5787",JSON.stringify(results));
        }catch{console.warn("JUDY_CUSTOMER_RECOVERY_5787 unavailable");}
      }
    } catch { console.warn("QA_FACTORY_ACTIVITY_5787","unavailable"); }
  }
}

// Guarded cadence runs two minutes later than ordinary QA; retain the same
// logical scope rotation, not an additional scan or a default recent scan.
export function guardedQualityFactoryHandoffMinute(minute) {
  if (!Number.isInteger(minute) || minute<0 || minute>59 || minute%5!==4)
    throw Error("Invalid guarded Quality handoff minute");
  return minute-2;
}

// Both schedulers use the same bounded, conditional R2 object read. No
// arbitrary URL, producer mutation or provider publication is authorized.
export async function readQualityFactoryPreview(media,key,size) {
  if(!media || !/^studio\/previews\/rec[A-Za-z0-9]{14}\/jobs\/job-[A-Za-z0-9-]+\.mp4$/.test(key)
      || !Number.isSafeInteger(size) || size<1 || size>32*1024*1024) return null;
  const head=await media.head(key);
  if(!head || head.size!==size || !head.etag) return null;
  const object=await media.get(key,{onlyIf:{etagMatches:head.etag}});
  if(!object || object.size!==size || !object.body || typeof object.arrayBuffer!=="function") return null;
  return await object.arrayBuffer();
}

 
// The upload Worker owns the same revision-specific object used by R5. Its
// authenticated conditional full-byte read is a separate transport from the
// Studio binding. Never follow redirects with the upload credential, accept
// arbitrary URLs, or treat a successful GET as a technical QA pass: the
// caller must still match every byte against the immutable terminal SHA.
export async function readAuthenticatedQualityPreview(key,size,{secret,fetcher=fetch}={}){
  if(!/^studio\/previews\/rec[A-Za-z0-9]{14}\/jobs\/job-[A-Za-z0-9-]+\.mp4$/.test(key)
      || !Number.isSafeInteger(size) || size<1 || size>32*1024*1024
      || typeof secret!=="string" || !secret.trim()) return null;
  const url=new URL("https://chicagoshining-r2-upload.joseph-t-logan.workers.dev/internal/render-preview");
  url.searchParams.set("key",key);
  url.searchParams.set("size",String(size));
  // Older Workers reject redirect:error before I/O. Manual mode also
  // never follows a redirect; the exact HTTP 200 check rejects it.
  let response,reader;
  try{
    response=await fetcher(url.toString(),{method:"GET",redirect:"manual",
      headers:{"x-pipeline-secret":secret.trim(),"Cache-Control":"no-cache"},
      signal:AbortSignal.timeout(15000)});
    // Cloudflare may omit Content-Length for streamed responses. Reject a
    // contradictory header, but always enforce the exact bounded byte count
    // below and the independent terminal SHA-256 in the owning QA verifier.
    const declaredLength=response.headers.get("Content-Length");
    if(response.status!==200 || response.redirected
      || response.headers.get("Content-Type")!=="video/mp4"
      || (declaredLength!==null && declaredLength!==String(size))
      || !response.body) { await response.body?.cancel(); return null; }
    reader=response.body.getReader();
    const bytes=new Uint8Array(size);
    let offset=0;
    while(true){
      const {done,value}=await reader.read();
      if(done) break;
      if(!(value instanceof Uint8Array)||offset+value.byteLength>size){
        await reader.cancel(); return null;
      }
      bytes.set(value,offset);
      offset+=value.byteLength;
    }
    return offset===size?bytes.buffer:null;
  }catch{
    try{if(reader)await reader.cancel();else await response?.body?.cancel();}catch{}
    return null;
  }finally{reader?.releaseLock();}
}

export async function readClaimQualityPreview(media,key,size,{previewBucket,getSecret,fetcher}={}){
  if(!/^studio\/previews\/rec[A-Za-z0-9]{14}\/jobs\/job-[A-Za-z0-9-]+\.mp4$/.test(key)
    || !Number.isSafeInteger(size)||size<1||size>32*1024*1024) return null;
  // R5 stores the immutable render previews in the upload Worker's bucket.
  // Studio's separate state/asset bucket must not be substituted for it.
  // Keep older Studio-only objects readable during migration; never fall back
  // after a successful full-byte read (the independent SHA check owns conflict).
  for(const bucket of new Set([previewBucket,media].filter(Boolean))){
    try{
      const bytes=await readQualityFactoryPreview(bucket,key,size);
      if(bytes instanceof ArrayBuffer && bytes.byteLength===size)return bytes;
    }catch{}
  }
  if(typeof getSecret!=="function")return null;
  try{return await readAuthenticatedQualityPreview(key,size,{secret:await getSecret(),fetcher});}
  catch{return null;}
}


