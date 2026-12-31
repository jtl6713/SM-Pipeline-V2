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
