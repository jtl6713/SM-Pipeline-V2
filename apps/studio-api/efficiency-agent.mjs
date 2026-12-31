/**
 * #6091: Efficiency Agent owns housekeeping admission; Judy independently
 * verifies receipts. Native producer cleanup remains with its existing owner.
 * The exact event path is inert without durable authority; never scan history.
 */
export const EFFICIENCY_AGENT = "Efficiency Agent";
export const EFFICIENCY_BATCH_LIMIT = 8;
const id = x => typeof x === "string" && /^[a-zA-Z0-9_-]{1,200}$/.test(x);
const hash = x => typeof x === "string" && /^[a-f0-9]{64}$/.test(x);
const bytes = x => Number.isSafeInteger(x) && x > 0;
const validArtifact = a => a && id(a.id) && hash(a.sha256) && bytes(a.bytes);
export function classifyEfficiencyCandidate(event) {
  if (!event || !id(event.eventId) || !validArtifact(event.artifact))
    return "invalid_identity";
  if (!["intake_duplicate", "published_output_copy", "job_private_temporary"].includes(event.kind))
    return "protected_role";
  if (event.artifact.original !== false || event.artifact.irreplaceable !== false)
    return "original_or_unknown";
  if (event.kind !== "job_private_temporary") {
    const s = event.survivor;
    if (!validArtifact(s) || s.id === event.artifact.id ||
        s.sha256 !== event.artifact.sha256 || s.bytes !== event.artifact.bytes)
      return "survivor_unverified";
  }
  if (event.kind === "published_output_copy" && event.publicationVerified !== true)
    return "publication_unverified";
  return "candidate";
}
/** Authority must enforce the exact event/revision/provider identity, durable
 * exclusive lease and acquisition fence. It owns the protected transaction
 * and immutable result, not this orchestration layer. This module must not
 * retry an ambiguous operation or certify the physical result itself.
 */
export async function runEfficiencyAgentEvents({events=[], authority, logger=()=>{}}={}) {
  const result={owner:EFFICIENCY_AGENT, examined:0, released:0, deferred:0,
    blocked:0, bytes_reconciled:0, status:"idle", independent_verification:"Judy"};
  if(!Array.isArray(events)||events.length>EFFICIENCY_BATCH_LIMIT) {
    result.status="invalid_batch"; logger(result); return result;
  }
  const seen=new Set();
  for(const event of events) {
    if(seen.has(event?.eventId))continue;
    seen.add(event?.eventId); result.examined++;
    if(classifyEfficiencyCandidate(event)!=="candidate") { result.blocked++;continue; }
    if(typeof authority?.claimAndRelease!=="function") { result.deferred++;continue; }
    try {
      const receipt=await authority.claimAndRelease(event);
      if(receipt?.eventId!==event.eventId || receipt?.artifactId!==event.artifact.id ||
         receipt?.owner!==EFFICIENCY_AGENT || receipt?.dependencyFenceVerified!==true ||
         receipt?.physicalReadbackVerified!==true || receipt?.catalogReconciliationVerified!==true ||
         receipt?.bytes!==event.artifact.bytes || receipt?.state!=="completed"){
        result.deferred++; break;
      }
      result.released++;result.bytes_reconciled+=receipt.bytes;
    } catch {result.deferred++;break;}
  }
  result.status=result.examined===0?"idle":result.deferred?"pending_authority_or_receipt":result.blocked?"protected_cases":"completed";
  logger(result);return result;
}
/** Transfer the existing scheduled post-publish callback without a second
 * schedule or extra database query. Preserve its dry-run and authority gates.
 * This only reports adapter execution: not evidence of physical reclamation.
 */
export async function runEfficiencyAgentScheduled({release,logger=()=>{}}={}) {
  if(typeof release!=="function")return {owner:EFFICIENCY_AGENT,status:"adapter_unavailable"};
  try {
    const report=await release({limit:EFFICIENCY_BATCH_LIMIT});
    const result={owner:EFFICIENCY_AGENT,status:report?.ok===true?"adapter_completed":"adapter_unavailable",
      dry_run:report?.dry_run===true,reported_results:Array.isArray(report?.released)?report.released.length:0,
      independent_verification:"Judy",physical_reclamation_verified:false};
    logger(result);return result;
  } catch { const result={owner:EFFICIENCY_AGENT,status:"adapter_unavailable",physical_reclamation_verified:false};logger(result);return result; }
}

/** R2 head errors propagate; null is the only provider-confirmed absence. */
export async function releaseVerifiedR2Object(bucket,key) {
  if(typeof bucket?.head!=="function"||typeof bucket?.delete!=="function")throw Error("R2 binding unavailable");
  const head=await bucket.head(key);
  if(head===null)return "missing";
  if(!head||typeof head!=="object")throw Error("R2 identity unverified");
  await bucket.delete(key);
  if(await bucket.head(key)!==null)throw Error("R2 deletion readback not verified");
  return "deleted";
}

/** Guarded scheduler heartbeat: this is native producer evidence, not a Drive
 * cleanup claim. No database reads, history scan, or deletion authority. */
export const EFFICIENCY_RECEIPT_KEY="studio/state/efficiency-agent-6091/latest.json";
export const EFFICIENCY_JUDY_KEY="studio/state/efficiency-agent-6091/judy.json";
export function efficiencyTick({cron,scheduledMs,nowMs=Date.now(),offset=1}={}){
  return cron==="* * * * *"&&Number.isSafeInteger(scheduledMs)&&scheduledMs>1e12&&
    Number.isFinite(nowMs)&&scheduledMs<=nowMs&&nowMs-scheduledMs<60000&&
    new Date(scheduledMs).getUTCMinutes()%5===offset;
}
async function readSmallReceipt(bucket,key){
  const object=await bucket.get(key);
  if(!object)return {object:null,value:null};
  if(!Number.isSafeInteger(object.size)||object.size<1||object.size>4096)throw Error("invalid_receipt_size");
  return {object,value:JSON.parse(await object.text())};
}
async function writeReceipt(bucket,key,prior,value){
  const result=await bucket.put(key,JSON.stringify(value),{
    onlyIf:prior.object?{etagMatches:prior.object.etag}:new Headers({"If-None-Match":"*"}),
    httpMetadata:{contentType:"application/json"}});
  return result!==null&&result!==undefined;
}
const counts=["examined","released","blocked","files_removed","bytes_removed"];
function validEfficiencyReceipt(r){
  return r?.schema===1&&r.owner===EFFICIENCY_AGENT&&r.scope==="renderer_private_temp_evidence"&&
    Number.isSafeInteger(r.scheduled_ms)&&Number.isSafeInteger(r.finished_ms)&&
    r.finished_ms>=r.scheduled_ms&&r.finished_ms-r.scheduled_ms<120000&&
    typeof r.native_status==="string"&&r.native_status.length<=100&&
    r.deletion_authority===false&&r.historical_release==="pending_protected_authority"&&
    typeof r.observed_sweep==="boolean"&&typeof r.physical_cleanup_verified==="boolean"&&
    counts.every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)&&
    (!r.physical_cleanup_verified||(r.observed_sweep&&r.native_status==="private_temp_sweep_verified"&&r.files_removed>0));
}
export async function runGuardedEfficiencyAgent({bucket,scheduledMs,observeNative,now=Date.now}={}){
  if(!bucket?.get||!bucket?.put||typeof observeNative!=="function")return {status:"unavailable"};
  const prior=await readSmallReceipt(bucket,EFFICIENCY_RECEIPT_KEY);
  if(prior.object&&!validEfficiencyReceipt(prior.value))return {status:"invalid_prior_receipt"};
  if(prior.value?.scheduled_ms>=scheduledMs)return {status:"already_observed"};
  const native=await observeNative();
  const result={schema:1,owner:EFFICIENCY_AGENT,scope:"renderer_private_temp_evidence",
    scheduled_ms:scheduledMs,finished_ms:now(),native_status:native?.status,
    deletion_authority:false,historical_release:"pending_protected_authority",
    observed_sweep:native?.observed_sweep===true,physical_cleanup_verified:native?.physical_cleanup_verified===true};
  for(const k of counts)result[k]=native?.[k];
  if(!validEfficiencyReceipt(result))return {status:"invalid_native_evidence"};
  return {status:await writeReceipt(bucket,EFFICIENCY_RECEIPT_KEY,prior,result)?"receipt_recorded":"receipt_conflict",receipt:result};
}
/** Judy independently checks the committed record; missing/old/idle never
 * becomes a claim of deletion. Does not acquire housekeeping ownership. */
export async function verifyEfficiencyAgentReceipt({bucket,scheduledMs,now=Date.now}={}){
  if(!bucket?.get||!bucket?.put)return {status:"unavailable"};
  const prior=await readSmallReceipt(bucket,EFFICIENCY_JUDY_KEY);
  if(prior.object&&(prior.value?.schema!==1||prior.value?.owner!=="Judy"||!Number.isSafeInteger(prior.value?.scheduled_ms)))return {status:"invalid_prior_receipt"};
  if(prior.value?.scheduled_ms>=scheduledMs)return {status:"already_observed"};
  const {value:r}=await readSmallReceipt(bucket,EFFICIENCY_RECEIPT_KEY);
  const at=now();
  const fresh=validEfficiencyReceipt(r)&&r.finished_ms<=at&&at-r.finished_ms<7*60000;
  const result={schema:1,owner:"Judy",subject:EFFICIENCY_AGENT,scheduled_ms:scheduledMs,checked_ms:at,
    status:fresh?"autonomous_receipt_observed":r?"stale_or_invalid":"missing",
    efficiency_scheduled_ms:fresh?r.scheduled_ms:null,native_status:fresh?r.native_status:null,
    native_physical_cleanup_reported:fresh&&r.physical_cleanup_verified,
    independent_provider_deletion_verified:false};
  return {status:await writeReceipt(bucket,EFFICIENCY_JUDY_KEY,prior,result)?"receipt_recorded":"receipt_conflict",receipt:result};
}
