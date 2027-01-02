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
// Cloud admission is deliberately fail-closed. Provider references are
// separate from opaque artifact IDs, and are never inferred from URLs.
// Only immutable preview revisions and disposable working copies qualify.
const CLOUD_KINDS=new Set(["intake_duplicate","published_output_copy","superseded_preview"]);
const PREVIEW_REV=/^studio\/previews\/(?!item4\/)[A-Za-z0-9_-]+\/jobs\/[A-Za-z0-9_.-]+\.mp4$/;
const PREVIEW_CURRENT=/^studio\/previews\/(?!item4\/)[A-Za-z0-9_-]+\/(?:current|jobs\/[A-Za-z0-9_.-]+)\.mp4$/;
const DELIVERY=/^publish\/platform-output-[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+\.mp4$/;
const revision=x=>typeof x==="string"&&x.length>=1&&x.length<=200&&/^[A-Za-z0-9_.:-]+$/.test(x);
// Drive files.version is a monotonically increasing int64 string, not an ETag.
const driveVersion=x=>typeof x==="string"&&/^[1-9][0-9]{0,18}$/.test(x)&&BigInt(x)<=9223372036854775807n;
const advancedDriveVersion=(before,after)=>driveVersion(before)&&driveVersion(after)&&BigInt(after)>BigInt(before);
function providerIdentity(a) {
  if(!validArtifact(a)||!revision(a.providerRevision))return false;
  if(a.provider==="google_drive")return id(a.providerId)&&driveVersion(a.providerRevision);
  if(a.provider!=="r2"||typeof a.providerId!=="string"||a.providerId.length>512||a.providerId.includes(".."))return false;
  return PREVIEW_CURRENT.test(a.providerId)||DELIVERY.test(a.providerId);
}
const sameProvider=(a,b)=>a?.provider===b?.provider&&a?.providerId===b?.providerId;
const sameRevision=(a,b)=>!!a&&!!b&&sameProvider(a,b)&&a.providerRevision===b.providerRevision&&a.id===b.id&&a.sha256===b.sha256&&a.bytes===b.bytes&&a.role===b.role;
function cloudIdentity(event){
  const a=event.artifact,s=event.survivor;
  if(event.schema!==2||!id(event.ownerId)||!hash(event.producerReceiptSha256)||!providerIdentity(a)||!providerIdentity(s)||sameProvider(a,s))return false;
  if(a.role!=="disposable_working_copy"&&a.role!=="superseded_preview_revision")return false;
  if(event.kind==="superseded_preview"){
    if(a.provider!=="r2"||a.role!=="superseded_preview_revision"||!PREVIEW_REV.test(a.providerId)||
       s.provider!=="r2"||!PREVIEW_CURRENT.test(s.providerId)||s.role!=="retained_current_preview"||
       a.providerId.split("/")[2]!==event.ownerId||s.providerId.split("/")[2]!==event.ownerId)return false;
  }else if(a.role!=="disposable_working_copy"||s.role!=="retained_final")return false;
  // Current preview keys are never deletion candidates, even if mislabeled.
  if(a.provider==="r2"&&!PREVIEW_REV.test(a.providerId)&&!DELIVERY.test(a.providerId))return false;
  if(event.kind!=="superseded_preview"&&a.provider==="r2"&&!DELIVERY.test(a.providerId))return false;
  if(event.kind==="intake_duplicate"&&a.provider!=="google_drive")return false;
  return true;
}
export function classifyEfficiencyCandidate(event) {
  if (!event || !id(event.eventId) || !validArtifact(event.artifact))
    return "invalid_identity";
  if (!CLOUD_KINDS.has(event.kind)&&event.kind!=="job_private_temporary")return "protected_role";
  if (event.artifact.original !== false || event.artifact.irreplaceable !== false)
    return "original_or_unknown";
  if (event.kind !== "job_private_temporary") {
    const s = event.survivor;
    if (!validArtifact(s) || s.id === event.artifact.id ||
        s.sha256 !== event.artifact.sha256 || s.bytes !== event.artifact.bytes)
      return "survivor_unverified";
    if(event.kind!=="intake_duplicate"&&event.publicationVerified!==true)return "publication_unverified";
    if(!cloudIdentity(event))return "exact_cloud_identity_unverified";
  }
  return "candidate";
}
/** Check the independently produced exact claim, not a producer's assertions.
 * No historical cohort, general scanner, or provider mutation is performed
 * here. The registered authority must hold the same exclusive fence through
 * new committed intent and provider/catalog reconciliation. An empty shadow
 * ledger or a heartbeat can never supply this proof. */
export function validateCloudCandidateClaim(event,p,now=Date.now()){
  if(classifyEfficiencyCandidate(event)!=="candidate"||!CLOUD_KINDS.has(event.kind))return false;
  if(p?.schema!==2||p.owner!==EFFICIENCY_AGENT||p.eventId!==event.eventId||p.ownerId!==event.ownerId||
     p.producerReceiptSha256!==event.producerReceiptSha256||!hash(p.manifestDigest)||
     !sameRevision(p.artifact,event.artifact)||!sameRevision(p.survivor,event.survivor)||
     !id(p.fenceId)||!Number.isSafeInteger(p.fenceEpoch)||p.fenceEpoch<1||
     !Number.isSafeInteger(now)||!Number.isSafeInteger(p.observedAt)||!Number.isSafeInteger(p.expiresAt)||
     p.observedAt>now||now-p.observedAt>60000||p.expiresAt<=now||
     !hash(p.dependencyCoverageDigest)||p.dependencyCoverageComplete!==true||p.acquisitionFenceVerified!==true||
     p.exclusiveFenceVerified!==true||p.canonicalCasVerified!==true||p.disposableVerified!==true||
     p.hold!==false||p.original!==false||p.irreplaceable!==false||p.sharedItem4!==false||
     p.currentPreview!==false||p.canonicalDelivery!==false||p.activeDependency!==false||
     p.providerIdentityVerified!==true||p.survivorIdentityVerified!==true)return false;
  // R2 delete has no documented conditional ETag option. An observed HEAD
  // is not a write fence: every writer, including in-flight multipart/PUT,
  // must be excluded until retirement is durable, with recreation forbidden.
  if(event.artifact.provider==="r2"&&(p.providerWriteFenceVerified!==true||
     !hash(p.providerWriteFenceDigest)||p.inflightProviderWrites!==0||p.recreationFenced!==true))return false;
  if(event.artifact.provider==="google_drive"&&p.conditionalProviderVerified!==true)return false;
  // A verified remote ID alone is not evidence that these exact bytes were
  // dispatched. Require the independently resolved publication and its
  // immutable dispatch receipt to bind to the same owner and an exact
  // artifact revision in this claim. Legacy output-only receipts stay protected.
  if(event.kind!=="intake_duplicate"){
    const q=p.publicationProof;
    if(!hash(p.publicationReceiptSha256)||p.independentPublicationVerified!==true||
       q?.ownerId!==event.ownerId||q.receiptSha256!==p.publicationReceiptSha256||
       !hash(q.dispatchReceiptSha256)||!id(q.profileId)||!id(q.platform)||
       !revision(q.remoteId)||q.canonicalOwnerVerified!==true||
       !providerIdentity(q.publishedArtifact)||
       !(sameRevision(q.publishedArtifact,event.artifact)||sameRevision(q.publishedArtifact,event.survivor)||
         (event.kind==="superseded_preview"&&sameRevision(q.publishedArtifact,p.retainedDriveFinal))))return false;
  }
  if(event.kind==="superseded_preview"){
    const f=p.retainedDriveFinal;
    if(!hash(p.recoveryManifestSha256)||p.recoveryCopyVerified!==true||p.retainedDriveFinalVerified!==true||
       !providerIdentity(f)||f.provider!=="google_drive"||f.role!=="retained_final"||
       f.sha256!==event.artifact.sha256||f.bytes!==event.artifact.bytes)return false;
  }
  return true;
}
function cloudExecutionMatches(event,claim,receipt,now){
  return receipt?.eventId===event.eventId&&receipt.artifactId===event.artifact.id&&
    receipt.owner===EFFICIENCY_AGENT&&receipt.dependencyFenceVerified===true&&
    receipt.physicalReadbackVerified===true&&receipt.catalogReconciliationVerified===true&&
    receipt.bytes===event.artifact.bytes&&receipt.state==="completed"&&
    receipt.manifestDigest===claim.manifestDigest&&receipt.fenceId===claim.fenceId&&
    receipt.fenceEpoch===claim.fenceEpoch&&hash(receipt.attemptDigest)&&hash(receipt.executorReceiptSha256)&&
    sameRevision(receipt.artifact,event.artifact)&&sameRevision(receipt.survivor,event.survivor)&&
    receipt.survivorVerified===true&&receipt.newIntentVerified===true&&
    Number.isSafeInteger(receipt.intentCommittedAt)&&Number.isSafeInteger(receipt.finishedAt)&&
    receipt.intentCommittedAt>=claim.observedAt&&receipt.intentCommittedAt<claim.expiresAt&&
    receipt.finishedAt>=receipt.intentCommittedAt&&receipt.finishedAt<=now&&
    receipt.providerOutcome===(event.artifact.provider==="r2"?"absent":"recoverably_trashed")&&
    (event.artifact.provider==="r2"?receipt.providerOutcomeRevision==null:
      advancedDriveVersion(event.artifact.providerRevision,receipt.providerOutcomeRevision))&&
    (event.kind==="intake_duplicate"||
      (receipt.publicationReceiptSha256===claim.publicationReceiptSha256&&
       receipt.publicationDispatchReceiptSha256===claim.publicationProof.dispatchReceiptSha256))&&
    (event.kind!=="superseded_preview"||sameRevision(receipt.retainedDriveFinal,claim.retainedDriveFinal));
}

/** No mutation is authorized by the classifier. For cloud events require a
 * separately read exact, fresh fenced claim and a receipt bound to that
 * claim. The authority must recheck the fence atomically before new intent;
 * never call a provider on ambiguous/replayed acceptance. Judy independently
 * verifies physical absence/trash and survival after the executor receipt. */
// Validate the whole bounded event batch before admitting any cloud mutation.
// A producer alias cannot turn an object retained by another event into a
// disposal candidate. Likewise, contradictory event/provider identities
// must not be resolved by whichever entry happens to be processed first.
// This is only an in-batch guard, not a substitute for the durable fence.
function cloudBatchConflict(events){
  const byEvent=new Map(),byProvider=new Map(),candidates=new Set(),survivors=new Set();
  const exact=a=>a?[a.id,a.provider,a.providerId,a.providerRevision,a.role,a.sha256,a.bytes,a.original,a.irreplaceable]:null;
  const key=a=>a.provider+":"+a.providerId;
  for(const e of events){
    const cloud=CLOUD_KINDS.has(e?.kind);
    const signature=cloud?JSON.stringify([e.schema,e.kind,e.ownerId,e.producerReceiptSha256,e.publicationVerified,exact(e.artifact),exact(e.survivor)]):null;
    if(id(e?.eventId)){
      if(byEvent.has(e.eventId)&&byEvent.get(e.eventId)!==signature)return true;
      byEvent.set(e.eventId,signature);
    }
    if(!cloud)continue;
    if(providerIdentity(e.survivor))survivors.add(key(e.survivor));
    if(!providerIdentity(e.artifact))continue;
    const k=key(e.artifact);
    if(byProvider.has(k)&&byProvider.get(k)!==signature)return true;
    byProvider.set(k,signature);
    if(classifyEfficiencyCandidate(e)==="candidate")candidates.add(k);
  }
  return [...candidates].some(k=>survivors.has(k));
}

export async function runEfficiencyAgentEvents({events=[], authority, logger=()=>{}, now=Date.now}={}) {
  const result={owner:EFFICIENCY_AGENT, examined:0, released:0, deferred:0,
    blocked:0, bytes_reconciled:0, status:"idle", independent_verification:"Judy"};
  if(!Array.isArray(events)||events.length>EFFICIENCY_BATCH_LIMIT) {
    result.status="invalid_batch"; logger(result); return result;
  }
  if(cloudBatchConflict(events)){
    result.examined=events.length;result.blocked=events.length;
    result.status="conflicting_batch_identity";logger(result);return result;
  }
  const seen=new Set(), cloudSeen=new Set();
  for(const event of events) {
    if(seen.has(event?.eventId))continue;
    seen.add(event?.eventId); result.examined++;
    if(classifyEfficiencyCandidate(event)!=="candidate") { result.blocked++;continue; }
    const cloud=CLOUD_KINDS.has(event.kind);
    if(cloud){
      const key=event.artifact.provider+":"+event.artifact.providerId;
      if(cloudSeen.has(key)){result.blocked++;continue;}
      cloudSeen.add(key);
    }
    if(typeof authority?.claimAndRelease!=="function"||(cloud&&typeof authority.readExactClaim!=="function")) { result.deferred++;continue; }
    try {
      const claim=cloud?await authority.readExactClaim(event):undefined;
      if(cloud&&!validateCloudCandidateClaim(event,claim,now())){result.deferred++;break;}
      const receipt=cloud?await authority.claimAndRelease(event,claim):await authority.claimAndRelease(event);
      if(receipt?.eventId!==event.eventId || receipt?.artifactId!==event.artifact.id ||
         receipt?.owner!==EFFICIENCY_AGENT || receipt?.dependencyFenceVerified!==true ||
         receipt?.physicalReadbackVerified!==true || receipt?.catalogReconciliationVerified!==true ||
         receipt?.bytes!==event.artifact.bytes || receipt?.state!=="completed"||
         (cloud&&!cloudExecutionMatches(event,claim,receipt,now()))){
        result.deferred++; break;
      }
      result.released++;result.bytes_reconciled+=receipt.bytes;
    } catch {result.deferred++;break;}
  }
  result.status=result.examined===0?"idle":result.deferred?"pending_authority_or_receipt":result.blocked?"protected_cases":"completed";
  logger(result);return result;
}
/** Existing STUDIO_MEDIA receipt storage: Judy owns immutable per-provider
 * outcomes, not a second queue or scheduler. The key deliberately excludes
 * event ID and revision: an alias or recreated object must never be counted
 * as another retirement. Every access is exact; no list or Supabase call.
 * This adapter is not an executor or evidence of writer coverage. */
const JUDY_CLOUD_PREFIX="studio/state/efficiency-agent-6091/cloud-independent/";
function independentIdentity(p){
  if(p?.schema!==2||p.owner!=="Judy"||!id(p.eventId)||!id(p.ownerId)||
     !hash(p.manifestDigest)||!id(p.fenceId)||!Number.isSafeInteger(p.fenceEpoch)||p.fenceEpoch<1||
     !hash(p.attemptDigest)||!hash(p.executorReceiptSha256)||!providerIdentity(p.artifact)||
     !providerIdentity(p.survivor)||sameProvider(p.artifact,p.survivor)||
     p.artifact.sha256!==p.survivor.sha256||p.artifact.bytes!==p.survivor.bytes||
     p.bytes!==p.artifact.bytes||!Number.isSafeInteger(p.observedAt)||p.observedAt<=0||
     p.providerOutcome!==(p.artifact.provider==="r2"?"absent":"recoverably_trashed"))return null;
  if(p.artifact.provider==="google_drive"?!advancedDriveVersion(p.artifact.providerRevision,p.providerOutcomeRevision):p.providerOutcomeRevision!=null)return null;
  if(p.retainedDriveFinal!=null&&(!providerIdentity(p.retainedDriveFinal)||
     p.retainedDriveFinal.provider!=="google_drive"||p.retainedDriveFinal.role!=="retained_final"||
     p.retainedDriveFinal.sha256!==p.artifact.sha256||p.retainedDriveFinal.bytes!==p.artifact.bytes))return null;
  // Fixed field order; no arbitrary metadata, secrets, or oversized payload.
  const exact=a=>[a.id,a.provider,a.providerId,a.providerRevision,a.role,a.sha256,a.bytes];
  return [p.schema,p.owner,p.eventId,p.ownerId,p.manifestDigest,p.fenceId,p.fenceEpoch,
    p.attemptDigest,p.executorReceiptSha256,exact(p.artifact),exact(p.survivor),
    p.providerOutcome,p.providerOutcomeRevision??null,p.bytes,p.retainedDriveFinal?exact(p.retainedDriveFinal):null];
}
async function independentKey(artifact){
  const input=new TextEncoder().encode(JSON.stringify([artifact.provider,artifact.providerId]));
  const digest=await crypto.subtle.digest("SHA-256",input);
  return JUDY_CLOUD_PREFIX+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")+".json";
}
export function createEfficiencyCloudJudyReceiptStore({bucket}={}){
  if(typeof bucket?.get!=="function"||typeof bucket?.put!=="function")throw Error("judy_receipt_store_unavailable");
  return {async recordIndependentReceipt(proof){
    const identity=independentIdentity(proof);
    if(!identity)return "invalid_independent_receipt";
    const key=await independentKey(proof.artifact);
    const equal=p=>JSON.stringify(independentIdentity(p))===JSON.stringify(identity);
    const prior=await readSmallReceipt(bucket,key);
    if(prior.object)return equal(prior.value)?"already_verified":"receipt_identity_conflict";
    const exact=a=>({id:a.id,provider:a.provider,providerId:a.providerId,providerRevision:a.providerRevision,
      role:a.role,sha256:a.sha256,bytes:a.bytes});
    const raw=JSON.stringify({schema:2,owner:"Judy",eventId:proof.eventId,ownerId:proof.ownerId,
      manifestDigest:proof.manifestDigest,fenceId:proof.fenceId,fenceEpoch:proof.fenceEpoch,
      attemptDigest:proof.attemptDigest,executorReceiptSha256:proof.executorReceiptSha256,
      artifact:exact(proof.artifact),survivor:exact(proof.survivor),providerOutcome:proof.providerOutcome,
      bytes:proof.bytes,observedAt:proof.observedAt,
      ...(proof.artifact.provider==="google_drive"?{providerOutcomeRevision:proof.providerOutcomeRevision}:{}),
      ...(proof.retainedDriveFinal?{retainedDriveFinal:exact(proof.retainedDriveFinal)}:{})});
    if(new TextEncoder().encode(raw).length>4096)return "invalid_independent_receipt";
    let saved;
    try{
      saved=await bucket.put(key,raw,{onlyIf:new Headers({"If-None-Match":"*"}),
        httpMetadata:{contentType:"application/json"}});
    }catch{
      // A timeout could have committed. Never retry a conditional mutation
      // here or report new bytes from an uncertain acknowledgement.
      return "receipt_acceptance_ambiguous";
    }
    const actual=await readSmallReceipt(bucket,key);
    if(!actual.object||!equal(actual.value))return "receipt_identity_conflict";
    if(!saved)return "already_verified";
    if(typeof saved.etag!=="string"||saved.etag!==actual.object.etag||
       actual.value.observedAt!==proof.observedAt)return "receipt_acceptance_ambiguous";
    return "new";
  }};
}

/** Exact native provider metadata readback for Judy. Use the origin binding,
 * never a public cache or arbitrary URL. A missing native SHA protects the
 * artifact; ETag and user-supplied metadata are not checksums. No downloads,
 * list, retry, mutation or Supabase read. */
export function createEfficiencyCloudProviderReader({bucket,readDriveMetadata}={}){
  return async function readProvider({provider,providerId}={}){
    if(provider==="r2"){
      if(typeof providerId!=="string"||providerId.length>512||providerId.includes("..")||
         !(PREVIEW_CURRENT.test(providerId)||DELIVERY.test(providerId))||
         typeof bucket?.head!=="function")throw Error("exact_r2_reader_unavailable");
      const m=await bucket.head(providerId);
      if(m===null)return null;
      if(!m||m.key!==providerId||!revision(m.version)||!bytes(m.size))
        throw Error("r2_identity_unverified");
      const native=m.checksums?.sha256;
      if(!(native instanceof ArrayBuffer)||native.byteLength!==32)
        throw Error("r2_native_sha256_missing");
      const sha256=Array.from(new Uint8Array(native),b=>b.toString(16).padStart(2,"0")).join("");
      return {provider,providerId,providerRevision:m.version,sha256,bytes:m.size,state:"retained"};
    }
    if(provider!=="google_drive"||!id(providerId)||typeof readDriveMetadata!=="function")
      throw Error("exact_drive_reader_unavailable");
    const m=await readDriveMetadata(providerId,"id,version,size,sha256Checksum,md5Checksum,trashed,explicitlyTrashed,mimeType");
    if(!m||m.id!==providerId||!driveVersion(m.version)||
       typeof m.size!=="string"||!/^[1-9][0-9]*$/.test(m.size)||!bytes(Number(m.size))||
       !hash(m.sha256Checksum)||typeof m.md5Checksum!=="string"||!/^[a-f0-9]{32}$/.test(m.md5Checksum)||
       typeof m.trashed!=="boolean"||typeof m.explicitlyTrashed!=="boolean"||
       (!m.trashed&&m.explicitlyTrashed)||typeof m.mimeType!=="string"||!m.mimeType||
       m.mimeType.startsWith("application/vnd.google-apps."))
      throw Error("drive_identity_unverified");
    return {provider,providerId,providerRevision:m.version,sha256:m.sha256Checksum,
      bytes:Number(m.size),state:m.trashed?(m.explicitlyTrashed?"recoverably_trashed":"parent_trashed"):"retained"};
  };
}

/** Judy's exact per-event verification, to be bound to the existing
 * protected committed-receipt reader and independent provider readers.
 * The inputs are durable event IDs, never a provider list or arbitrary URL.
 * No delete adapter is accepted. At idle no authority or provider calls.
 * recordIndependentReceipt must CAS a unique provider/revision outcome,
 * return "new" only for a newly durable verification, and never re-count
 * replayed outcomes. Missing/ambiguous executor receipts stay protected. */
export async function verifyEfficiencyCloudOutcome({eventId,authority,readProvider,now=Date.now}={}){
  const out={owner:"Judy",status:"idle",verified:0,bytes:0,providerCalls:0,
    independentPhysicalVerified:false};
  if(eventId==null)return out;
  if(!id(eventId)||typeof authority?.readCommittedExecution!=="function"||
     typeof authority?.recordIndependentReceipt!=="function"||typeof readProvider!=="function")
    return {...out,status:"authority_unavailable"};
  try{
    const record=await authority.readCommittedExecution(eventId);
    const {event,claim,receipt}=record||{};
    const at=now();
    if(event?.eventId!==eventId||!receipt||!validateCloudCandidateClaim(event,claim,receipt.intentCommittedAt)||
       !cloudExecutionMatches(event,claim,receipt,at))return {...out,status:"execution_unverified"};
    // These reads are separate from the executor's recorded assertions.
    const read=async a=>{out.providerCalls++;return readProvider({provider:a.provider,providerId:a.providerId});};
    const actual=await read(event.artifact);
    const matchesBytes=(v,a)=>!!v&&v.provider===a.provider&&v.providerId===a.providerId&&
      v.sha256===a.sha256&&v.bytes===a.bytes;
    const retained=(v,a)=>matchesBytes(v,a)&&v.providerRevision===a.providerRevision&&v.state==="retained";
    const absent=event.artifact.provider==="r2"?actual===null:
      matchesBytes(actual,event.artifact)&&actual.providerRevision===receipt.providerOutcomeRevision&&
      actual.state==="recoverably_trashed";
    if(!absent)return {...out,status:"candidate_outcome_unverified"};
    if(!retained(await read(event.survivor),event.survivor))return {...out,status:"survivor_unverified"};
    if(event.kind==="superseded_preview"&&!retained(await read(claim.retainedDriveFinal),claim.retainedDriveFinal))
      return {...out,status:"retained_final_unverified"};
    const observedAt=now();
    if(!Number.isSafeInteger(observedAt)||observedAt<at)return {...out,status:"verification_time_unverified"};
    const independent={schema:2,owner:"Judy",eventId,ownerId:event.ownerId,manifestDigest:claim.manifestDigest,
      fenceId:claim.fenceId,fenceEpoch:claim.fenceEpoch,attemptDigest:receipt.attemptDigest,
      executorReceiptSha256:receipt.executorReceiptSha256,artifact:event.artifact,survivor:event.survivor,
      providerOutcome:receipt.providerOutcome,bytes:event.artifact.bytes,observedAt,
      ...(event.artifact.provider==="google_drive"?{providerOutcomeRevision:receipt.providerOutcomeRevision}:{}),
      ...(event.kind==="superseded_preview"?{retainedDriveFinal:claim.retainedDriveFinal}:{})};
    const durable=await authority.recordIndependentReceipt(independent);
    if(durable==="new")return {...out,status:"verified",verified:1,bytes:event.artifact.bytes,independentPhysicalVerified:true};
    if(durable==="already_verified")return {...out,status:"already_verified",independentPhysicalVerified:true};
    return {...out,status:"independent_receipt_unverified"};
  }catch{return {...out,status:"independent_readback_unavailable"};}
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
