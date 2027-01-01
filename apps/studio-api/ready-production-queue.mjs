import {recordArmedReadyHint} from "./ready-production-armed-hints.mjs";
import { validHandoffClock } from "./idea-production-handoff-sla.mjs";
import { interruptedStampTurn, committedStampReceipt } from "./historical-stamp-4874.mjs";
import { WORKER_CLAIM_DENIALS } from "./worker-shared-admission.mjs";
import { formalFactoryApprovalReady, factoryApprovalHoldReleaseEligibility } from "./review-package-readiness.mjs";
/**
 * Durable Ready-to-produce dispatcher state.
 *
 * Canonical Supabase idea/request/output state remains authoritative. R2 stores only
 * idempotency, leases, retry timing and progress so overlapping cron isolates
 * cannot start the same idea twice.
 */

export const READY_PRODUCTION_PREFIX = "studio/state/ready-production/v1";
export const READY_PRODUCTION_SCHEMA = "studio.ready-production.1";
export const READY_PRODUCTION_LEASE_MS = 5 * 60 * 1000;
export const READY_PRODUCTION_MAX_CONCURRENCY = 2;
export const READY_PRODUCTION_MAX_PER_PROFILE = 1;
export const READY_PRODUCTION_RETRY_BASE_MS = 60 * 1000;
export const READY_PRODUCTION_RETRY_MAX_MS = 30 * 60 * 1000;

const ID = /^rec[A-Za-z0-9]+$/;
const ACTIVE = new Set(["queued", "retry_wait", "running", "awaiting_review"]);
// Production-only completion does not mean Factory/publication independent proof.
// Both terminal dispositions must resist rediscovery and cannot restart the producer.
const finishedProductionReason=value=>["awaiting_final_approval","production_complete_downstream_unverified"].includes(value);

// Only verified catalog failures, never transport ambiguity, capacity, or
// render/QA errors. Recheck at a bounded cadence if a catalog-only correction
// has no Idea change event. An explicit material selection change wakes early.
const ASSET_WAIT_CODES = new Set(["profile_mismatch","not_photo","not_original","asset_disabled",
  "classification_required","asset_unavailable","source_ineligible","rights_unverified",
  "master_missing","library_restricted","duplicate_master"]);
const assetWaitIdentity = value => typeof value==="string" && value.length>0 && value.length<=2000;
function assetWaitDescriptor(value) {
  if (!value || !ASSET_WAIT_CODES.has(value.code) || !/^rec[A-Za-z0-9]{14}$/.test(value.asset_id||"") ||
      !assetWaitIdentity(value.selection_identity)) return null;
  return {code:value.code,asset_id:value.asset_id,selection_identity:value.selection_identity};
}
function assetWaitDelay(count) {
  return count<=1 ? 5*60_000 : count===2 ? 30*60_000 : 120*60_000;
}
export function readyProductionAssetWaitOnSameSelection(value,identity,profileId,nowMs=Date.now()) {
  return Boolean(value?.status==="retry_wait"&&value.stage==="waiting_assets"&&!value.owner&&value.lease_expires_ms===0&&
    value.selected_photo_revision===undefined&&value.profile_id===profileId&&assetWaitDescriptor(value.asset_wait)&&
    assetWaitIdentity(identity)&&value.asset_wait.selection_identity===identity&&value.next_attempt_ms>nowMs);
}
function assetWaitCanWake(value, options, profileId, nowMs) {
  return options.canonicalIdeaDiscovery===true && value.status==="retry_wait" && value.stage==="waiting_assets" &&
    !value.owner && value.lease_expires_ms===0 && value.selected_photo_revision===undefined &&
    value.profile_id===profileId && assetWaitDescriptor(value.asset_wait) &&
    assetWaitIdentity(options.nativeSelectionIdentity) &&
    value.asset_wait.selection_identity!==options.nativeSelectionIdentity && value.next_attempt_ms>nowMs;
}
// This exact failure is a fail-closed canonical GET, not an unconfirmed write.
// Lifetime attempts can be hundreds after a previously repaired defect. Do not
// turn a single recovered read outage into another half-hour idle period.
const CANONICAL_READ_UNAVAILABLE="Canonical Supabase read unavailable; no legacy archive fallback.";
const CANONICAL_READ_RETRY_MS=2*60*1000;
// The exact Submitted read-only parent wait in processReadyProductionClaim.
// Committed-parent discovery still runs independently; an unchanged missing
// parent is not another producer attempt. Keep a periodic fallback read.
const PARENT_WAIT_UNCHANGED="I4 Content Item not yet committed; existing Submitted request preserved";
const parentWaitOutcome = outcome => outcome?.status==="retry_wait" &&
  outcome.stage==="awaiting_i4_parent" && outcome.last_error===PARENT_WAIT_UNCHANGED &&
  /^rec[A-Za-z0-9]{14}$/.test(String(outcome.production_request_id||""));
const parentWaitDelay = count => Math.min(15,5+5*count)*60_000;
function boundedCanonicalReadRetry(value) {
  const failedAt=Date.parse(value?.updated_at||"");
  if (value?.status!=="retry_wait" || value.last_error!==CANONICAL_READ_UNAVAILABLE ||
      value.owner || value.lease_expires_ms!==0 || !Number.isFinite(failedAt) ||
      !Number.isFinite(value.next_attempt_ms) || value.next_attempt_ms<=failedAt+CANONICAL_READ_RETRY_MS) return null;
  return failedAt+CANONICAL_READ_RETRY_MS;
}

function assertBucket(bucket) {
  if (!bucket?.get || !bucket?.put || !bucket?.list) {
    throw Error("STUDIO_MEDIA R2 storage required for Ready-to-produce dispatch");
  }
}

export function readyProductionJobKey(ideaId) {
  const id = String(ideaId || "").trim();
  if (!ID.test(id)) throw Error("Invalid Ready-to-produce idea ID");
  return `${READY_PRODUCTION_PREFIX}/jobs/${id}.json`;
}

async function read(bucket, key) {
  const object = await bucket.get(key);
  return object ? { value: JSON.parse(await object.text()), etag: object.etag } : null;
}

async function putAbsent(bucket, key, value) {
  return bucket.put(key, JSON.stringify(value), {
    onlyIf: new Headers({ "If-None-Match": "*" }),
    httpMetadata: { contentType: "application/json" },
    customMetadata: {
      ready_status: String(value.status || ""),
      ready_profile: String(value.profile_id || ""),
    },
  });
}

async function putMatch(bucket, key, value, etag) {
  return bucket.put(key, JSON.stringify(value), {
    onlyIf: { etagMatches: etag },
    httpMetadata: { contentType: "application/json" },
    customMetadata: {
      ready_status: String(value.status || ""),
      ready_profile: String(value.profile_id || ""),
    },
  });
}

async function cas(bucket, key, update, max = 8) {
  for (let attempt = 0; attempt < max; attempt += 1) {
    const old = await read(bucket, key);
    if (!old) throw Error("Ready-to-produce job disappeared");
    const next = update(old.value);
    if (!next) return old.value;
    if (await putMatch(bucket, key, next, old.etag)) return next;
  }
  throw Error("Concurrent Ready-to-produce update; retry on the next cron tick");
}

function validSelectedPhotoIdentity(identity) {
  return identity && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(String(identity.selection_revision||"")) &&
    /^rec[A-Za-z0-9]{14}$/.test(String(identity.production_request_id||""));
}
function selectedPhotoJobMatches(job,identity,profileId) {
  return validSelectedPhotoIdentity(identity) && job.selected_photo_revision===identity.selection_revision &&
    job.production_request_id===identity.production_request_id && job.profile_id===profileId;
}
export function readyProductionBuildJob({ ideaId, profileId = null, createdAt = null, now = new Date().toISOString(), selectedPhotoIdentity = null, handoffClock = null }) {
  const id = String(ideaId || "").trim();
  const profile = String(profileId || "").trim() || null;
  readyProductionJobKey(id);
  if (profile && !ID.test(profile)) throw Error("Invalid Ready-to-produce profile ID");
  if (selectedPhotoIdentity && (!profile || !validSelectedPhotoIdentity(selectedPhotoIdentity))) throw Error("Invalid selected-photo delivery identity");
  const identity={idea_id:id,profile_id:profile,production_request_id:selectedPhotoIdentity?.production_request_id,selected_photo_revision:selectedPhotoIdentity?.selection_revision};
  return {
    schema: READY_PRODUCTION_SCHEMA,
    ...(validHandoffClock(handoffClock,identity)?{handoff_clock:handoffClock}:{}),
    idea_id: id,
    profile_id: profile,
    status: "queued",
    stage: "discovered",
    production_request_id: selectedPhotoIdentity?.production_request_id || null,
    ...(selectedPhotoIdentity ? {selected_photo_revision:selectedPhotoIdentity.selection_revision} : {}),
    attempts: 0,
    next_attempt_ms: 0,
    owner: null,
    lease_expires_ms: 0,
    created_at: createdAt || now,
    updated_at: now,
    last_error: null,
    completed_reason: null,
  };
}

export async function readyProductionEnqueue(bucket, options) {
  const result=await readyProductionEnqueueState(bucket,options);
  // A canonical arming writer can recover a missed immediate slot without
  // scanning the database. Logging failure cannot undo a committed enqueue.
  if(options?.handoffClock)try{await recordArmedReadyHint(bucket,result.job,options.handoffClock);}catch{console.warn("Armed handoff hint unavailable");}
  return result;
}

// Work only on already-discovered exact identities. Distinct R2 keys can be
// prepared concurrently; a duplicate ID must not race its own revision. No
// canonical source discovery, claim, governor reservation or producer call.
export async function* readyProductionDiscoveryBatches(ideas, prepare, width=4) {
  const cap=Math.max(1,Math.min(4,Math.trunc(Number(width)||4)));
  let batch=[],seen=new Set();
  const settle=rows=>Promise.allSettled(rows.map(idea=>Promise.resolve().then(()=>prepare(idea))));
  for(const idea of ideas){
    if(batch.length>=cap||seen.has(idea.id)){
      const results=await settle(batch);
      for(let i=0;i<batch.length;i++)yield {idea:batch[i],prepared:results[i]};
      batch=[];seen=new Set();
    }
    batch.push(idea);seen.add(idea.id);
  }
  if(batch.length){
    const results=await settle(batch);
    for(let i=0;i<batch.length;i++)yield {idea:batch[i],prepared:results[i]};
  }
}

async function readyProductionEnqueueState(bucket, options) {
  assertBucket(bucket);
  const job = readyProductionBuildJob(options);
  const key = readyProductionJobKey(job.idea_id);
  if (await putAbsent(bucket, key, job)) return { job, created: true };
  const prior = await read(bucket, key);
  if (!prior) throw Error("Ready-to-produce enqueue is still committing");
  if (prior.value.schema !== READY_PRODUCTION_SCHEMA || prior.value.idea_id !== job.idea_id) {
    throw Error("Ready-to-produce key is bound to invalid state");
  }
  // A bound delivery can only be reused by its exact canonical revision. A
  // legacy discovery caller may observe it but cannot revive or relabel it.
  if (prior.value.selected_photo_revision!==undefined) {
    if (!options.selectedPhotoIdentity) return {job:prior.value,created:false};
    if (!selectedPhotoJobMatches(prior.value,options.selectedPhotoIdentity,job.profile_id))
      throw Error("Selected-photo delivery identity conflicts with existing job");
  } else if (options.selectedPhotoIdentity) {
    // Existing unbound work is verified/bound under its actual claim. Never
    // steal a live owner, replace its request, or create a second R2 key.
    if ((prior.value.profile_id && prior.value.profile_id!==job.profile_id) ||
        (prior.value.production_request_id && prior.value.production_request_id!==job.production_request_id))
      throw Error("Selected-photo delivery request conflicts with existing job");
    if (ACTIVE.has(prior.value.status)) return {job:prior.value,created:false};
    if (prior.value.status==="completed" && finishedProductionReason(prior.value.completed_reason))
      return {job:prior.value,created:false};
    const adopted=await cas(bucket,key,value=>{
      if (value.selected_photo_revision!==undefined || ACTIVE.has(value.status) ||
          (value.status==="completed"&&finishedProductionReason(value.completed_reason)) ||
          (value.owner&&Number(value.lease_expires_ms||0)>Date.now()) ||
          (value.profile_id&&value.profile_id!==job.profile_id) ||
          (value.production_request_id&&value.production_request_id!==job.production_request_id)) return null;
      return {...value,profile_id:job.profile_id,production_request_id:job.production_request_id,
        selected_photo_revision:job.selected_photo_revision,...(job.handoff_clock?{handoff_clock:job.handoff_clock}:{}),status:"queued",stage:"rediscovered",
        next_attempt_ms:0,owner:null,lease_expires_ms:0,updated_at:job.updated_at,last_error:null,completed_reason:null};
    });
    if (!selectedPhotoJobMatches(adopted,options.selectedPhotoIdentity,job.profile_id))
      throw Error("Selected-photo delivery binding requires reconciliation");
    return {job:adopted,created:false,revived:true};
  }
  // Existing bounded canonical Idea discovery has the exact saved selection.
  // A material change is a wake, not authorization or a second producer.
  const observedAt=Date.parse(job.updated_at);
  if (assetWaitCanWake(prior.value,options,job.profile_id,observedAt)) {
    const next=await cas(bucket,key,value=>{
      if (!assetWaitCanWake(value,options,job.profile_id,observedAt) ||
          value.updated_at!==prior.value.updated_at || value.attempts!==prior.value.attempts ||
          value.production_request_id!==prior.value.production_request_id ||
          value.next_attempt_ms!==prior.value.next_attempt_ms) return null;
      return {...value,status:"queued",stage:"selected_media_changed",next_attempt_ms:0,
        asset_wait:null,last_error:null,updated_at:job.updated_at};
    });
    return {job:next,created:false,revived:next.status==="queued"&&next.stage==="selected_media_changed"};
  }
  // Reconcile the exact old read-only failure's excessive retry delay during
  // ordinary eligible discovery. Preserve its failure evidence and attempts;
  // the real shared admission/circuit and all canonical checks still apply.
  if (options.canonicalIdeaDiscovery===true && boundedCanonicalReadRetry(prior.value)!==null) {
    const recovered=await cas(bucket,key,value=>{
      const deadline=boundedCanonicalReadRetry(value);
      if (deadline===null || (value.selected_photo_revision!==undefined&&!selectedPhotoJobMatches(value,options.selectedPhotoIdentity,job.profile_id)) ||
          value.updated_at!==prior.value.updated_at || value.attempts!==prior.value.attempts ||
          value.production_request_id!==prior.value.production_request_id ||
          value.profile_id!==prior.value.profile_id || value.next_attempt_ms!==prior.value.next_attempt_ms ||
          value.profile_id!==job.profile_id) return null;
      return {...value,next_attempt_ms:deadline};
    });
    return {job:recovered,created:false,revived:recovered.next_attempt_ms<prior.value.next_attempt_ms};
  }
  // Incident #907: the split Worker briefly omitted PR_PLATFORMS, giving every
  // planned claim a 30-minute permanent-error backoff. Once the deployment
  // contains the corrected import, the regular Airtable eligibility discovery
  // may release ONLY that exact obsolete error, with CAS and lease fencing.
  // All other retry delays and human gates remain untouched.
  if (prior.value.status === "retry_wait" && prior.value.last_error === "PR_PLATFORMS is not defined") {
    const recovered = await cas(bucket, key, (value) => {
      if ((value.selected_photo_revision!==undefined && !selectedPhotoJobMatches(value,options.selectedPhotoIdentity,job.profile_id)) || value.status !== "retry_wait" || value.last_error !== "PR_PLATFORMS is not defined"
          || (value.owner && Number(value.lease_expires_ms || 0) > Date.now())) return null;
      return {
        ...value,
        status: "queued",
        stage: "recovered_platform_registry",
        owner: null,
        lease_expires_ms: 0,
        next_attempt_ms: 0,
        last_error: null,
        updated_at: new Date().toISOString(),
      };
    });
    return { job: recovered, created: false, revived: recovered.status === "queued" && recovered.stage === "recovered_platform_registry" };
  }
  // P0 #907: recover the legacy "Ready but no output plan items" backoff
  // once after the Item4 destination/empty-plan fix. Persistent marker means
  // a newly failing plan won't be requeued every minute; CAS and owner lease
  // checks keep concurrent Worker ticks from duplicating claims.
  const obsoleteEmptyPlanError = "Build a complete platform output plan before preparing platform media";
  if (prior.value.status === "retry_wait"
      && prior.value.last_error === obsoleteEmptyPlanError
      && !prior.value.empty_plan_recovered_at) {
    const recovered = await cas(bucket, key, (value) => {
      if ((value.selected_photo_revision!==undefined && !selectedPhotoJobMatches(value,options.selectedPhotoIdentity,job.profile_id)) || value.status !== "retry_wait"
          || value.last_error !== obsoleteEmptyPlanError
          || value.empty_plan_recovered_at
          || (value.owner && Number(value.lease_expires_ms || 0) > Date.now())) return null;
      return {
        ...value,
        status: "queued",
        stage: "recovered_empty_item4_plan",
        owner: null,
        lease_expires_ms: 0,
        next_attempt_ms: 0,
        last_error: null,
        empty_plan_recovered_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    });
    return {
      job: recovered,
      created: false,
      revived: recovered.status === "queued" && recovered.stage === "recovered_empty_item4_plan",
    };
  }
  // #2574: recover exactly the obsolete phantom Ready plan error once.
  // No unrelated provider retries, user holds or leases are reset.
  const missingDestinationError =
    "No enabled platform destinations were found. Rebuild the platform plan before Prepare.";
  if (prior.value.status === "retry_wait"
      && String(prior.value.last_error || "").trim() === missingDestinationError
      && !prior.value.missing_destinations_recovered_at) {
    const recovered = await cas(bucket, key, (value) => {
      if ((value.selected_photo_revision!==undefined && !selectedPhotoJobMatches(value,options.selectedPhotoIdentity,job.profile_id)) || value.status !== "retry_wait"
          || String(value.last_error || "").trim() !== missingDestinationError
          || value.missing_destinations_recovered_at
          || (value.owner && Number(value.lease_expires_ms || 0) > Date.now())) return null;
      return {
        ...value, status: "queued", stage: "recovered_missing_item4_destinations",
        owner: null, lease_expires_ms: 0, next_attempt_ms: 0, last_error: null,
        missing_destinations_recovered_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    });
    return {
      job: recovered, created: false,
      revived: recovered.status === "queued"
        && recovered.stage === "recovered_missing_item4_destinations",
    };
  }
  // A prior nonterminal observation may have gone dormant (hold, missing assets,
  // etc.). Fresh Airtable eligibility revives it. Truly completed promoted work
  // never appears in the discovery query again.
  if (!ACTIVE.has(prior.value.status) && !finishedProductionReason(prior.value.completed_reason)) {
    const revived = await cas(bucket, key, (value) => {
      if (ACTIVE.has(value.status)||finishedProductionReason(value.completed_reason))return null;
      if (value.selected_photo_revision!==undefined &&
          (!selectedPhotoJobMatches(value,options.selectedPhotoIdentity,job.profile_id) || ACTIVE.has(value.status) ||
           finishedProductionReason(value.completed_reason) || (value.owner&&Number(value.lease_expires_ms||0)>Date.now()))) return null;
      return {
      ...value,
      profile_id: job.profile_id || value.profile_id || null,
      // A released manual Draft often has an older blocked R2 key. Retain the
      // new exact receipt in the *same* fenced revival, not on a later sweep.
      ...(!value.handoff_clock&&!value.handoff_entry&&options.canonicalIdeaDiscovery===true&&
        validHandoffClock(job.handoff_clock,{...value,profile_id:job.profile_id||value.profile_id})?{handoff_clock:job.handoff_clock}:{}),
      status: "queued",
      stage: "rediscovered",
      next_attempt_ms: 0,
      owner: null,
      lease_expires_ms: 0,
      updated_at: job.updated_at,
      last_error: null,
      completed_reason: null,
    }; });
    return { job: revived, created: false, revived: revived.status==="queued" && revived.stage==="rediscovered" };
  }
  // Attach evidence once after ordinary recovery logic. Existing retry_wait
  // jobs also retain the original clock without resetting their retry deadline.
  // Enrich only the very same accepted clock from a canonical rediscovery.
  // Do not change the original acceptance or retry deadline; a previously
  // verified earlier arming receipt is immutable for this revision.
  const earlierArmingEnrichment=(previous,next)=>previous?.source==="selected_vo_acceptance" &&
    next?.source==="selected_vo_acceptance" && validHandoffClock(previous) &&
    previous.automatic_library_arming?.status!=="verified" &&
    next.automatic_library_arming?.status==="verified" &&
    ["schema","source","idea_id","profile_id","request_id","selection_revision","approved_at",
      "armed_at","eligible_at","deadline_at"].every(key=>previous[key]===next[key]);
  const attachable=value=>["queued","retry_wait"].includes(value.status) && !value.owner &&
    value.lease_expires_ms===0 && !value.handoff_entry && validHandoffClock(job.handoff_clock,value) &&
    (!value.handoff_clock || (options.canonicalIdeaDiscovery===true && earlierArmingEnrichment(value.handoff_clock,job.handoff_clock)) ||
      (options.canonicalIdeaDiscovery===true && job.handoff_clock.source!=="selected_vo_acceptance" &&
      value.handoff_clock.source===job.handoff_clock.source && value.handoff_clock.selection_revision!==job.handoff_clock.selection_revision &&
      Date.parse(job.handoff_clock.armed_at)>Date.parse(value.handoff_clock.armed_at)));
  if (job.handoff_clock && attachable(prior.value)) {
    const enriched=await cas(bucket,key,value=>attachable(value)?{...value,handoff_clock:job.handoff_clock}:null);
    return {job:enriched,created:false};
  }
  return { job: prior.value, created: false };
}


/**
 * One-time release of the exact obsolete Vibe bridge snapshot error after the
 * source has independently become a fully verified single-video Ready draft.
 * The caller must revalidate the actual request; this helper never trusts the
 * stale R2 job as media/approval authority. Preserve all normal claim gates.
 */
export async function readyProductionRecoverVerifiedVibeBridge(bucket, ideaId) {
  assertBucket(bucket);
  const key = readyProductionJobKey(ideaId);
  const initial = await read(bucket, key);
  if (!initial) return { job: null, revived: false };
  const obsolete = "Autonomous bridge not ready: Master media must be Ready before source-to-production handoff.";
  if (initial.value.selected_photo_revision!==undefined || initial.value.status !== "retry_wait"
      || !String(initial.value.last_error || "").startsWith(obsolete)
      || initial.value.vibe_bridge_snapshot_recovered_at
      || (initial.value.owner && Number(initial.value.lease_expires_ms || 0) > Date.now())) {
    return { job: initial.value, revived: false };
  }
  const recovered = await cas(bucket, key, (value) => {
    if (value.selected_photo_revision!==undefined || value.status !== "retry_wait"
        || !String(value.last_error || "").startsWith(obsolete)
        || value.vibe_bridge_snapshot_recovered_at
        || (value.owner && Number(value.lease_expires_ms || 0) > Date.now())) return null;
    return {
      ...value,
      status: "queued",
      stage: "recovered_vibe_bridge_snapshot",
      next_attempt_ms: 0,
      owner: null,
      lease_expires_ms: 0,
      last_error: null,
      vibe_bridge_snapshot_recovered_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  });
  return { job: recovered,
    revived: recovered.status === "queued" && recovered.stage === "recovered_vibe_bridge_snapshot" };
}

/** Retire an obsolete, unbound discovery job only while the caller owns the
 * shared Runner lease and has verified the canonical exact selected-photo
 * intent and absence of any Production request. A bound/leased/review job
 * is never superseded. Keep the same R2 key so accepted delivery can adopt it.
 */
export async function retireUnownedReadyDiscovery(bucket,{ideaId,profileId,snapshot,nowMs=Date.now()}){
  assertBucket(bucket);
  const key=readyProductionJobKey(ideaId);
  const safe=value=>value?.schema===READY_PRODUCTION_SCHEMA&&value.idea_id===ideaId&&
    value.profile_id===profileId&&!value.production_request_id&&!value.selected_photo_revision&&
    ["queued","retry_wait","running"].includes(value.status)&&
    (!value.owner||Number(value.lease_expires_ms||0)<=nowMs)&&
    !finishedProductionReason(value.completed_reason);
  if(!safe(snapshot))return {retired:false,job:snapshot};
  const job=await cas(bucket,key,value=>{
    if(!safe(value)||value.updated_at!==snapshot.updated_at||value.owner!==snapshot.owner||
        value.status!==snapshot.status||value.attempts!==snapshot.attempts||
        Number(value.lease_expires_ms||0)!==Number(snapshot.lease_expires_ms||0))return null;
    return {...value,status:"blocked",stage:"selected_photo_intake_owns_idea",
      completed_reason:"selected_photo_intake_owns_idea",owner:null,lease_expires_ms:0,
      next_attempt_ms:0,updated_at:new Date(nowMs).toISOString()};
  });
  return {retired:job?.status==="blocked"&&job.completed_reason==="selected_photo_intake_owns_idea"&&job.profile_id===profileId&&!job.production_request_id&&!job.selected_photo_revision,job};
}

// A new successful canonical photo match can supersede only the old
// catalog-mismatch retry for the same Idea/request. Normal claim, governor,
// profile, rights, and promotion checks run unchanged on its next attempt.
export async function readyProductionRecoverPhotoReadyRematch(bucket,snapshot,proof,nowMs=Date.now()) {
  assertBucket(bucket);
  const valid=(v)=>Boolean(v && proof && v.schema===READY_PRODUCTION_SCHEMA &&
    v.idea_id===proof.idea_id && v.profile_id===proof.profile_id &&
    v.production_request_id===proof.request_id && v.status==="retry_wait" &&
    !v.owner && v.lease_expires_ms===0 && v.selected_photo_revision===undefined &&
    v.last_error==="Photo-ready media needs correction: "+proof.failed_asset &&
    /^rec[A-Za-z0-9]{14}$/.test(proof.failed_asset||"") &&
    Number.isFinite(v.next_attempt_ms) && v.next_attempt_ms>nowMs &&
    Number.isFinite(Date.parse(v.updated_at)) &&
    Number.isFinite(Date.parse(proof.receipt_at)) && Number.isFinite(Date.parse(proof.request_updated_at)) &&
    Date.parse(proof.receipt_at)>Date.parse(v.updated_at) &&
    Date.parse(proof.request_updated_at)>Date.parse(v.updated_at) &&
    Date.parse(proof.receipt_at)<=nowMs+5000 && Date.parse(proof.request_updated_at)<=nowMs+5000);
  if(!valid(snapshot))return {revived:false,job:snapshot};
  const key=readyProductionJobKey(snapshot.idea_id);
  let applied=false;
  const job=await cas(bucket,key,v=>{
    applied=false;
    if(!valid(v)||v.updated_at!==snapshot.updated_at||v.attempts!==snapshot.attempts||
        v.last_error!==snapshot.last_error||v.next_attempt_ms!==snapshot.next_attempt_ms) return null;
    applied=true;
    return {...v,status:"queued",stage:"verified_photo_rematch_retry",next_attempt_ms:0,
      updated_at:new Date(nowMs).toISOString(),last_error:null};
  });
  return {revived:applied&&job?.stage==="verified_photo_rematch_retry",job};
}

// An operator may correct an exact held, untouched ordinary Draft even when
// a previous release left an unowned selection-mismatch retry. This is NOT a
// completed handoff or generic queue retirement. Preserve its original clock,
// attempts, request and error; do not claim or consume renderer capacity.
export function heldDraftAdmissionCanPark(job,{ideaId,profileId,requestId,holdAt}) {
  const heldAt=Date.parse(holdAt||"");
  const updatedAt=Date.parse(job?.updated_at||"");
  return Boolean(job && job.schema===READY_PRODUCTION_SCHEMA &&
    job.idea_id===ideaId && job.profile_id===profileId && job.production_request_id===requestId &&
    job.status==="retry_wait" && job.stage==="retry" && job.last_error==="Photo-ready operator selection changed or incomplete" &&
    !job.owner && !job.claim_id && job.lease_expires_ms===0 && job.selected_photo_revision===undefined &&
    !job.handoff_entry && !job.factory_boundary_receipt && !job.downstream_publication_observation &&
    !job.completed_reason && !job.expected_output_count && !job.output_count &&
    Number.isFinite(heldAt) && Number.isFinite(updatedAt) && updatedAt<=heldAt);
}

// Caller holds the exact Idea media mutex, has just verified the actual hold,
// reciprocal active Draft and absence of materialized outputs. Never mutate
// on GET, never take a live owner and never clear the previous failure proof.
export async function parkHeldDraftAdmission(bucket,snapshot,identity,nowMs=Date.now()) {
  assertBucket(bucket);
  if(!heldDraftAdmissionCanPark(snapshot,identity))return false;
  let applied=false;
  const job=await cas(bucket,readyProductionJobKey(identity.ideaId),value=>{
    applied=false;
    if(!heldDraftAdmissionCanPark(value,identity) || JSON.stringify(value)!==JSON.stringify(snapshot))return null;
    applied=true;
    return {...value,status:"blocked",stage:"held_operator_media_curation",
      completed_reason:"held_operator_media_curation",next_attempt_ms:0,
      held_media_curation:{hold_at:identity.holdAt,parked_at:new Date(nowMs).toISOString(),
        prior_updated_at:value.updated_at,prior_next_attempt_ms:value.next_attempt_ms,prior_status:value.status,prior_stage:value.stage},
      updated_at:new Date(nowMs).toISOString()};
  });
  return applied && job?.status==="blocked" && job.stage==="held_operator_media_curation" &&
    job.held_media_curation?.hold_at===identity.holdAt && !job.owner && job.lease_expires_ms===0;
}

export async function readyProductionRead(bucket, ideaId) {
  assertBucket(bucket);
  return (await read(bucket, readyProductionJobKey(ideaId)))?.value || null;
}

/**
 * A broker denial occurs before a production claim. Retain the original job,
 * record the specific safe diagnostic, and yield one minute tick so another
 * eligible idea can be considered. Do not spend a production attempt or clear
 * a lease, retry, identity, human gate or terminal outcome.
 */
const ADMISSION_DEFERRAL_REASONS = new Set([
  ...WORKER_CLAIM_DENIALS,
  "capacity_or_circuit", "global_rpc_unconfirmed", "global_capacity_denied",
  "invalid_lease_identity", "shared_admission_not_configured",
  "broker_redirect_rejected", "broker_auth_denied", "broker_request_rejected",
  "broker_http_unavailable", "broker_receipt_invalid", "broker_unavailable",
  "broker_timeout", "broker_transport_unavailable",
]);
export async function readyProductionRecordAdmissionDeferral(bucket, snapshot, reason, nowMs = Date.now(), completionReceiptGeneration = null) {
  assertBucket(bucket);
  if (!snapshot?.idea_id) return null;
  const key = readyProductionJobKey(snapshot.idea_id);
  const safeReason = ADMISSION_DEFERRAL_REASONS.has(reason) ? reason : "unknown_admission_denial";
  const existing = await read(bucket, key);
  if (!existing) return null;
  return cas(bucket, key, value => {
    if (!ACTIVE.has(value.status) || value.status !== snapshot.status ||
        value.updated_at !== snapshot.updated_at || value.attempts !== snapshot.attempts ||
        value.profile_id !== snapshot.profile_id ||
        value.production_request_id !== snapshot.production_request_id ||
        value.selected_photo_revision !== snapshot.selected_photo_revision ||
        value.completion_receipt_only_4874!==snapshot.completion_receipt_only_4874 ||
        (completionReceiptGeneration&&JSON.stringify(value)!==JSON.stringify(snapshot)) ||
        value.owner !== snapshot.owner ||
        Number(value.lease_expires_ms || 0) !== Number(snapshot.lease_expires_ms || 0) ||
        (value.owner && Number(value.lease_expires_ms || 0) > nowMs) ||
        Number(value.next_attempt_ms || 0) !== Number(snapshot.next_attempt_ms || 0) ||
        Number(value.next_attempt_ms || 0) > nowMs) return null;
    return {
      ...value,
      ...(completionReceiptGeneration?{completion_receipt_only_4874:completionReceiptGeneration}:{}),
      last_admission_denial: safeReason,
      last_admission_denied_at: new Date(nowMs).toISOString(),
      consecutive_admission_deferrals: Number(value.consecutive_admission_deferrals || 0) + 1,
      next_attempt_ms: Math.max(Number(value.next_attempt_ms || 0), nowMs + 90_000),
      updated_at: new Date(nowMs).toISOString(),
    };
  });
}

// #5787: a rotating queue page can miss the Runner's short ready-turn
// window. Preserve one journaled candidate per profile in the same bounded
// R2 key, rather than dropping the second profile's denial. A hint is only
// discovery/order: it does not reserve a Runner slot or change any deadline.
const CAPACITY_RETRY_HINT_KEY = `${READY_PRODUCTION_PREFIX}/capacity-retry-hint.json`;
const CAPACITY_RETRY_WINDOW_MS = 155_000;
const CAPACITY_RETRY_COOLDOWN_MS = 600_000;
const CAPACITY_RETRY_MAX_PROFILES = 4;
const CAPACITY_RETRY_MAX_EXACT_READS = 2;
const capacityId = value => /^rec[A-Za-z0-9]{14}$/.test(value||"");
function capacityRetrySnapshot(job, deniedMs) {
  const unowned = job?.owner===null && job.lease_expires_ms===0;
  const monitor = job?.status==="awaiting_review" && job.stage==="production_render_qa" &&
    capacityId(job.production_request_id) && Number.isSafeInteger(job.attempts) && job.attempts>0;
  return capacityId(job?.idea_id) && capacityId(job?.profile_id) &&
    unowned && (["queued","retry_wait"].includes(job.status)||monitor) &&
    !job.completion_receipt_only_4874 && job.last_admission_denial==="global_capacity" &&
    Date.parse(job.last_admission_denied_at||"")===deniedMs &&
    Number.isSafeInteger(job.next_attempt_ms) && job.next_attempt_ms===deniedMs+90_000;
}
function validCapacityHint(hint) {
  return hint?.schema==="studio.ready-capacity-retry.1" &&
    capacityId(hint.idea_id) && capacityId(hint.profile_id) &&
    Number.isSafeInteger(hint.denied_at_ms) && hint.retry_at_ms===hint.denied_at_ms+90_000 &&
    hint.expires_at_ms===hint.denied_at_ms+CAPACITY_RETRY_WINDOW_MS &&
    (hint.refresh_from_denied_at_ms===undefined ||
      (Number.isSafeInteger(hint.refresh_from_denied_at_ms) &&
        hint.refresh_from_denied_at_ms<hint.denied_at_ms &&
        hint.expires_at_ms<=hint.refresh_from_denied_at_ms+CAPACITY_RETRY_WINDOW_MS+CAPACITY_RETRY_COOLDOWN_MS));
}
const capacityHintCooldownUntil=hint=>(hint.refresh_from_denied_at_ms??hint.denied_at_ms)+
    CAPACITY_RETRY_WINDOW_MS+CAPACITY_RETRY_COOLDOWN_MS;
// A second real denial makes the previous exact generation unselectable.
// Allow one successor within that profile's original cooldown, only for the
// same unclaimed work and exactly one further admission denial. This is an
// R2 discovery hint, not a new Runner reservation or an earlier retry.
function capacityHintSuccessor(old,hint){
  return old.refresh_from_denied_at_ms===undefined &&
    hint.idea_id===old.idea_id && hint.profile_id===old.profile_id &&
    hint.request_id===old.request_id && hint.selection_revision===old.selection_revision &&
    hint.status===old.status && hint.stage===old.stage &&
    hint.attempts===old.attempts &&
    Number.isSafeInteger(old.consecutive_admission_deferrals) &&
    hint.consecutive_admission_deferrals===old.consecutive_admission_deferrals+1 &&
    hint.denied_at_ms>=old.retry_at_ms &&
    hint.expires_at_ms<=capacityHintCooldownUntil(old);
}
function capacityHintEntries(value) {
  // The original singleton remains readable during rollout; keep the first
  // entry as the top-level compatibility projection for existing observers.
  const candidates=Array.isArray(value?.entries)?value.entries.slice(0,CAPACITY_RETRY_MAX_PROFILES):[value];
  const seen=new Set();
  return candidates.filter(entry=>validCapacityHint(entry) && !seen.has(entry.profile_id) && seen.add(entry.profile_id));
}
export async function recordReadyCapacityRetryHint(bucket, job, deniedMs) {
  if (!Number.isSafeInteger(deniedMs)||!capacityRetrySnapshot(job,deniedMs))return false;
  const hint={schema:"studio.ready-capacity-retry.1",idea_id:job.idea_id,profile_id:job.profile_id,
    denied_at_ms:deniedMs,retry_at_ms:job.next_attempt_ms,expires_at_ms:deniedMs+CAPACITY_RETRY_WINDOW_MS,
    request_id:job.production_request_id??null,selection_revision:job.selected_photo_revision??null,
    attempts:job.attempts,consecutive_admission_deferrals:job.consecutive_admission_deferrals,
    status:job.status,stage:job.stage,updated_at:job.updated_at};
  // Cooldown stays exact per profile; a different profile's denial must not
  // overwrite or extend it. Bound concurrent R2 CAS retries and storage.
  for(let attempt=0;attempt<CAPACITY_RETRY_MAX_PROFILES;attempt++){
    const prior=await read(bucket,CAPACITY_RETRY_HINT_KEY);
    const entries=capacityHintEntries(prior?.value).filter(entry=>
      deniedMs<capacityHintCooldownUntil(entry));
    const index=entries.findIndex(entry=>entry.profile_id===job.profile_id);
    if(index>=0){
      const old=entries[index];
      if(!capacityHintSuccessor(old,hint))return false;
      entries[index]={...hint,refresh_from_denied_at_ms:old.denied_at_ms};
    }else{
      if(entries.length>=CAPACITY_RETRY_MAX_PROFILES)return false;
      entries.push(hint);
    }
    entries.sort((a,b)=>a.retry_at_ms-b.retry_at_ms||a.idea_id.localeCompare(b.idea_id));
    const value={...entries[0],entries};
    if(prior?await putMatch(bucket,CAPACITY_RETRY_HINT_KEY,value,prior.etag):
      await putAbsent(bucket,CAPACITY_RETRY_HINT_KEY,value))return true;
  }
  return false;
}
export async function readReadyCapacityRetryHint(bucket,jobs,nowMs=Date.now()) {
  const value=(await read(bucket,CAPACITY_RETRY_HINT_KEY))?.value;
  const candidates=capacityHintEntries(value).filter(hint=>nowMs>=hint.retry_at_ms&&nowMs<hint.expires_at_ms)
    .sort((a,b)=>a.expires_at_ms-b.expires_at_ms||a.idea_id.localeCompare(b.idea_id));
  let exactReads=0;
  for(const hint of candidates){
    let job=jobs.find(row=>row.idea_id===hint.idea_id);
    if(!job){
      if(exactReads>=CAPACITY_RETRY_MAX_EXACT_READS)continue;
      exactReads++;
      job=await readyProductionRead(bucket,hint.idea_id);
    }
    if(!capacityRetrySnapshot(job,hint.denied_at_ms)||job.profile_id!==hint.profile_id||
        (job.production_request_id??null)!==hint.request_id||(job.selected_photo_revision??null)!==hint.selection_revision||
        job.attempts!==hint.attempts||job.consecutive_admission_deferrals!==hint.consecutive_admission_deferrals||
        (hint.status!==undefined&&(job.status!==hint.status||job.stage!==hint.stage||job.updated_at!==hint.updated_at))||
        !readyProductionClaimDue(job,nowMs))continue;
    return job;
  }
  return null;
}

// Retain one exact oldest monitor per profile, including its initial unobserved
// output coverage, across the
// existing rotating R2 scan. This is selection evidence only, not a claim,
// capacity reservation, retry shortening, or new source query.
const AGED_MONITOR_KEY=`${READY_PRODUCTION_PREFIX}/aged-monitor-hint.json`;
const AGED_MONITOR_MAX_PROFILES=4,AGED_MONITOR_MAX_EXACT=2;
function readyMonitorIdentity(job){
  return job?.status==="awaiting_review"&&job.stage==="production_render_qa"&&job.owner===null&&job.lease_expires_ms===0&&
    capacityId(job.idea_id)&&capacityId(job.profile_id)&&capacityId(job.production_request_id)&&
    Number.isSafeInteger(job.attempts)&&job.attempts>0&&!job.completed_reason&&
    !job.completion_receipt_only_4874;
}
function readyMaterializedMonitor(job){
  return readyMonitorIdentity(job)&&Number.isSafeInteger(job.expected_output_count)&&job.expected_output_count>0&&job.expected_output_count<=20&&
    job.output_count===job.expected_output_count&&Array.isArray(job.missing_output_routes)&&job.missing_output_routes.length===0;
}
// A first transition after promotion has no coverage read yet. Retain only
// this exact unknown state; known partial/failed coverage gets no new priority.
function readyMonitorObservationCandidate(job){
  return readyMaterializedMonitor(job)||(readyMonitorIdentity(job)&&job.output_count==null&&job.expected_output_count==null&&
    job.plan_check_reason==null&&job.missing_output_routes==null&&job.pending_output_routes==null&&!job.last_error);
}
const monitorHint=(job,nowMs)=>{
  if(!readyMonitorObservationCandidate(job)||!Number.isSafeInteger(job.next_attempt_ms)||job.next_attempt_ms<=0||
      job.next_attempt_ms>nowMs-15*60_000||!Number.isFinite(Date.parse(job.updated_at||""))||Date.parse(job.updated_at)>nowMs||
      !readyProductionClaimDue(job,nowMs))return null;
  return {idea_id:job.idea_id,profile_id:job.profile_id,request_id:job.production_request_id,attempts:job.attempts,
    updated_at:job.updated_at,due_at_ms:job.next_attempt_ms,output_count:job.output_count??null};
};
const agedMonitorOrder=(a,b)=>a.due_at_ms-b.due_at_ms||a.idea_id.localeCompare(b.idea_id);
function validAgedMonitorHint(h,nowMs){
  return h&&capacityId(h.idea_id)&&capacityId(h.profile_id)&&capacityId(h.request_id)&&Number.isSafeInteger(h.attempts)&&h.attempts>0&&
    Number.isFinite(Date.parse(h.updated_at||""))&&Date.parse(h.updated_at)<=nowMs&&
    Number.isSafeInteger(h.due_at_ms)&&h.due_at_ms>0&&h.due_at_ms<=nowMs-15*60_000&&
    (h.output_count===null||(Number.isSafeInteger(h.output_count)&&h.output_count>0&&h.output_count<=20));
}
export async function observeReadyAgedMonitor(bucket,jobs,nowMs=Date.now()){
  const prior=await read(bucket,AGED_MONITOR_KEY);
  const rows=prior?.value?.entries;
  // Never replace malformed state or enumerate outside the already-scanned page.
  if(prior&&(!Array.isArray(rows)||prior.value.schema!==1||rows.length>AGED_MONITOR_MAX_PROFILES||
      rows.some(h=>!validAgedMonitorHint(h,nowMs))||new Set(rows.map(h=>h.profile_id)).size!==rows.length))return null;
  const available=Array.isArray(jobs)?jobs:[];
  const byId=new Map(available.map(job=>[job.idea_id,job]));
  const hints=new Map();
  const add=h=>{
    if(!h)return;
    const old=hints.get(h.profile_id);
    if(!old||agedMonitorOrder(h,old)<0)hints.set(h.profile_id,h);
  };
  for(const h of rows||[]){
    if(!byId.has(h.idea_id))add(h);
    else add(monitorHint(byId.get(h.idea_id),nowMs));
  }
  for(const job of available)add(monitorHint(job,nowMs));
  const eligible=[...hints.values()].sort(agedMonitorOrder).slice(0,AGED_MONITOR_MAX_PROFILES);
  let reads=0,candidate=null;
  for(const h of eligible){
    let job=byId.get(h.idea_id);
    if(!job){
      if(reads>=AGED_MONITOR_MAX_EXACT)break;
      reads++;
      job=await readyProductionRead(bucket,h.idea_id);
    }
    const current=monitorHint(job,nowMs);
    if(!current||JSON.stringify(current)!==JSON.stringify(h)){
      // A changed generation must be reobserved rather than inherited.
      hints.delete(h.profile_id);
      if(current&&current.profile_id===h.profile_id&&current.request_id===h.request_id)add(current);
      continue;
    }
    candidate=job;break;
  }
  const entries=[...hints.values()].sort(agedMonitorOrder).slice(0,AGED_MONITOR_MAX_PROFILES);
  if(JSON.stringify(entries)!==JSON.stringify(rows||[])){
    const state={schema:1,entries};
    if(prior)await putMatch(bucket,AGED_MONITOR_KEY,state,prior.etag);
    else await putAbsent(bucket,AGED_MONITOR_KEY,state);
  }
  // Canonical claim, due time, owner and Runner/global governor still recheck
  // the exact job before any native operation, even if the hint CAS lost.
  return candidate;
}

/**
 * Scan one bounded segment of the durable job index. A persistent cursor in the
 * dispatcher rotates segments between minutes; always reading the first 500
 * objects stranded jobs once the index grew beyond that size.
 */
export async function readyProductionListPage(bucket, { maxScan = 500, cursor = null } = {}) {
  assertBucket(bucket);
  const prefix = `${READY_PRODUCTION_PREFIX}/jobs/`;
  const jobs = [];
  const cap = Math.max(1, Math.min(1000, Math.trunc(Number(maxScan) || 500)));
  let scanCursor = String(cursor || "").trim() || null;
  let nextCursor = null;
  let scanned = 0;
  do {
    const page = await bucket.list({
      prefix,
      limit: Math.min(1000, cap - scanned),
      ...(scanCursor ? { cursor: scanCursor } : {}),
    });
    const objects = page.objects || [];
    scanned += objects.length;
    const loaded = await Promise.all(objects.map((object) => read(bucket, object.key)));
    for (const entry of loaded) {
      if (entry?.value?.schema === READY_PRODUCTION_SCHEMA) jobs.push(entry.value);
    }
    if (!page.truncated) {
      nextCursor = null; // Full pass completed; next minute starts at the head.
      break;
    }
    if (!page.cursor || page.cursor === scanCursor) {
      throw Error("Ready-to-produce R2 listing cursor stalled");
    }
    scanCursor = page.cursor;
    nextCursor = scanCursor;
  } while (scanned < cap);
  jobs.sort((left, right) => {
    const a = Date.parse(left.created_at || left.updated_at || "") || 0;
    const b = Date.parse(right.created_at || right.updated_at || "") || 0;
    return a - b || String(left.idea_id).localeCompare(String(right.idea_id));
  });
  return { jobs, nextCursor, scanned };
}

/** Backwards-compatible list for callers that need the first bounded page. */
export async function readyProductionList(bucket, options = {}) {
  return (await readyProductionListPage(bucket, options)).jobs;
}

// A persisted running label is not a live owner. Lease and retry deadlines,
// not the label, decide whether the exact durable job may be claimed again.
export function readyProductionClaimDue(job, nowMs = Date.now()) {
  if (!ACTIVE.has(String(job?.status || ""))) return false;
  const lease=Number(job.lease_expires_ms || 0), retry=Number(job.next_attempt_ms || 0);
  return Number.isFinite(lease)&&Number.isFinite(retry)&&lease<=nowMs&&retry<=nowMs;
}

// #3334: Canonically discovered photo-ready jobs are due after 30 minutes,
// including abandoned running leases. Never prioritize a live or backed-off
// job, a terminal job, or a render/QA monitor as new planning work.
export function overduePhotoReadyClaim(job, nowMs = Date.now()) {
  return ["queued","retry_wait","running"].includes(String(job?.status||"")) &&
    readyProductionClaimDue(job,nowMs) &&
    Date.parse(job.created_at||"")<=nowMs-30*60*1000;
}

// Within an existing priority lane, order by how long the current attempt
// has actually been eligible, not how old the original Idea is. A deferral
// moves its next eligible deadline forward; repeatedly retrying an older
// blocked Idea must not monopolize the one per-profile planning slot.
// Never change deadlines or ownership; the due filter/claim remain binding.
function readyProductionDueSince(job) {
  const deadline=Math.max(Number(job?.next_attempt_ms||0),Number(job?.lease_expires_ms||0));
  if (Number.isFinite(deadline)&&deadline>0) return deadline;
  const stamp=job?.attempts>0 ? (job.updated_at||job.created_at) : (job.created_at||job.updated_at);
  const time=Date.parse(stamp||"");
  return Number.isFinite(time)?time:Number.POSITIVE_INFINITY;
}

// #4874: when one profile has both a due new Idea and an overdue render check,
// they share its single slot by turns. Checks used to win every time, so a
// profile with many finished videos never started another Idea. The turn comes
// from the minute, mixed so it cannot line up with the rotating 100-job scan.
export function readyProductionMonitorTurn(nowMs = Date.now()) {
  let mixed = Math.floor(Number(nowMs) / 60_000) | 0;
  mixed = Math.imul(mixed ^ (mixed >>> 15), 0x2c1b3c6d);
  mixed = Math.imul(mixed ^ (mixed >>> 12), 0x297a2d39);
  return ((mixed ^ (mixed >>> 15)) & 1) === 1;
}

export function readyProductionSelectJobs(jobs, {
  nowMs = Date.now(),
  maxConcurrency = READY_PRODUCTION_MAX_CONCURRENCY,
  maxPerProfile = READY_PRODUCTION_MAX_PER_PROFILE,
  priorityIdeaIds = [],
  selectedReadyIds = [],
  exactFirstClaimIds = [],
  preparedLibraryIdeaIds = [],
  armedHintIdeaIds = [],
  capacityRetryIdeaId = null,
  allowArmedSameProfileSpare = false,
} = {}) {
  const selected = [];
  const selectedIds = new Set();
  const perProfile = new Map();
  // A newly verified user-uploaded Vibe must not wait indefinitely behind
  // older photo-ready planning claims. Priority changes scheduling order only:
  // the same lease, eligibility, media, revision and human-approval gates apply.
  const priority = new Set([...(priorityIdeaIds || []), ...(selectedReadyIds || [])]);
  const armedHints=new Set(armedHintIdeaIds||[]);
  const preparedLibrary = new Set(preparedLibraryIdeaIds || []);
  const exactFirst = new Set(exactFirstClaimIds || []);
  // A due I4 commitment has already consumed the intake reservation.
  // Drain it before admitting another draft; exact request/owner checks
  // still run when the job is claimed. Keep overdue owner-upload priority.
  const committed = job => ID.test(String(job.production_request_id || "")) &&
    (job.stage === "awaiting_i4" || (job.status === "running" && job.prior_stage === "awaiting_i4") ||
     (job.last_error===PARENT_WAIT_UNCHANGED && interruptedStampTurn(job)));
  // Promoted Ideas leave new-Idea discovery. A transient pre-monitor
  // failure can therefore leave the same due job below fresh drafts forever.
  // Age the actual retry deadline, never the original Idea or its attempt count.
  const agedRetry = job => job.status==="retry_wait" && job.stage==="retry" &&
    Number.isSafeInteger(job.attempts) && job.attempts>0 &&
    Number.isSafeInteger(job.next_attempt_ms) && job.next_attempt_ms>0 &&
    readyProductionDueSince(job)<=nowMs-30*60_000;
  // A revision-bound accepted narration can leave the discovery page before
  // its first claim. Give it one first turn, then share oldest-due ordering
  // on denial. This changes neither the claim gate nor its deadline.
  // A newly accepted revision may adopt an old unbound discovery key.
  // Its previous attempt count belongs to discovery. Preserve that count
  // and give the verified handoff one turn until claim changes its stage.
  const acceptedFirst = job => job.status==="queued" && !job.owner &&
    ((job.stage==="discovered" && job.attempts===0) ||
     (job.stage==="rediscovered" && Number.isSafeInteger(job.attempts) && job.attempts>=0 &&
      job.lease_expires_ms===0 && job.completed_reason===null && job.last_error===null)) &&
    validSelectedPhotoIdentity({
      selection_revision:job.selected_photo_revision, production_request_id:job.production_request_id
    });
  // Attaching masters takes a selected Idea out of new-Idea discovery.
  // Keep its existing request in oldest-due planning across that transition.
  // A denial moves the deadline forward, so other due work gets a turn.
  // Ranking alone cannot certify variants or authorize a promotion.
  const continuingDraft = job => job.status==="retry_wait" && !job.owner &&
    job.lease_expires_ms===0 && Number.isSafeInteger(job.attempts) && job.attempts>0 &&
    Number.isSafeInteger(job.next_attempt_ms) && job.next_attempt_ms>0 &&
    /^rec[A-Za-z0-9]{14}$/.test(String(job.production_request_id||"")) &&
    (job.stage==="waiting_variants" || job.stage==="production_backpressure");
  // #4874: a previously admitted family can leave discovery after a 423
  // scheduling quarantine, then remain at this stale R2 stage even after its
  // canonical request is Promoted. Give only overdue, unowned, request-bound
  // retries the same oldest-due planning rank; the normal claim re-reads the
  // canonical request and can monitor the existing family without new intake.
  // A fresh denial must age again. No early retry, lane release, or extra slot.
  const agedScheduleReconciliation = job => job.status==="retry_wait" &&
    job.stage==="awaiting_schedule_reconciliation" && job.owner===null &&
    job.lease_expires_ms===0 && Number.isSafeInteger(job.attempts) && job.attempts>0 &&
    /^rec[A-Za-z0-9]{14}$/.test(String(job.production_request_id||"")) &&
    Number.isSafeInteger(job.next_attempt_ms) && job.next_attempt_ms>0 &&
    readyProductionDueSince(job)<=nowMs-30*60_000;
  // A variant-completion check should not sit behind an endless stream
  // of unrelated historical retries. Age the current deadline only. After
  // any fresh wait/denial it must age again, even on a very old Idea.
  const overdueVariants = job => continuingDraft(job) && job.stage==="waiting_variants" &&
    readyProductionDueSince(job)<=nowMs-5*60_000;
  // Ordinary durable first claims can disappear from the bounded discovery
  // page after attaching masters. Give an aged, still-due first claim the
  // same oldest-due lane as retries, without another Supabase discovery read.
  // Admission denial moves its deadline forward; it must age again. This is
  // ranking only: claim ownership, profile cap, eligibility and governor stay.
  const agedFirstClaim = job => job.status==="queued" && job.owner===null &&
    (job.stage==="discovered" || job.stage==="rediscovered") && job.attempts===0 &&
    job.lease_expires_ms===0 && Number.isSafeInteger(job.next_attempt_ms) &&
    job.next_attempt_ms>=0 && readyProductionDueSince(job)<=nowMs-15*60_000;
  // #5787: reserve a fair first-claim turn before the 30-minute handoff
  // objective expires. The R2 enqueue/rediscovery update is the earliest
  // verified queue observation; the source Idea's creation date is not an
  // arming timestamp. A fresh capacity denial moves the deadline forward.
  // This is ordering only: canonical eligibility, holds, owner/revision,
  // governor and the same claim/lease remain binding.
  const firstHandoffSince = job => {
    // Canonical deadline never resets on a retry. The existing due filter
    // still enforces backoff and no lease is shortened.
    if (validHandoffClock(job.handoff_clock,job) && !job.handoff_entry &&
        ["queued","retry_wait"].includes(job.status) && !job.owner &&
        job.lease_expires_ms===0 &&
        ["discovered","rediscovered","retry","waiting_variants","production_backpressure","selected_media_changed"].includes(job.stage)) {
      const clock=job.handoff_clock;
      return Date.parse(clock.automatic_library_arming?.status==="verified"
        ? clock.automatic_library_arming.armed_at : clock.eligible_at);
    }
    if (job.status!=="queued" || job.owner!==null ||
        !["discovered","rediscovered"].includes(job.stage) || job.attempts!==0 ||
        job.lease_expires_ms!==0 || !Number.isSafeInteger(job.next_attempt_ms) ||
        job.next_attempt_ms<0) return Number.POSITIVE_INFINITY;
    const queuedAt=Date.parse(job.updated_at||"");
    return Number.isFinite(queuedAt) ? Math.max(queuedAt,job.next_attempt_ms) : Number.POSITIVE_INFINITY;
  };
  const approachingHandoffSla = job => firstHandoffSince(job)<=nowMs-25*60_000;
  // The 60s objective is a real recovery threshold for authoritative clocks;
  // unclocked legacy jobs retain the original ageing rule. Never reset the
  // retry deadline, preempt committed I4, or acquire an extra producer lease.
  const missedFastHandoff = job => validHandoffClock(job.handoff_clock,job)&&firstHandoffSince(job)<=nowMs-60_000;
  // #4874: an independently verified, still-unclaimed incident key receives
  // one first-admission turn, on par with accepted first narration. The
  // caller supplies only the expiring exact cohort; original committed I4,
  // overdue monitoring, global/profile caps and admission guards remain.
  // A denied, previously attempted or leased key immediately loses this rank.
  const exactFirstTurn = job => exactFirst.has(job.idea_id) && priority.has(job.idea_id) &&
    job.status==="queued" && job.stage==="discovered" && job.attempts===0 && job.owner===null &&
    job.lease_expires_ms===0 && job.next_attempt_ms===0 && !job.consecutive_admission_deferrals;
  // A verified denial has only 65 seconds to use the Runner's existing ready-turn window.
  // Honor at most one exact, still-due journaled retry ahead of ordinary planning;
  // committed I4 work, all leases/caps and the original cooldown remain binding.
  const capacityWindow = job => job.idea_id===capacityRetryIdeaId &&
    capacityRetrySnapshot(job,Date.parse(job.last_admission_denied_at||"")) &&
    nowMs>=job.next_attempt_ms && nowMs<Date.parse(job.last_admission_denied_at)+CAPACITY_RETRY_WINDOW_MS;
  const rank = job => committed(job) ? 4 : capacityWindow(job) ? 3.75 : approachingHandoffSla(job) ? 3.5 : missedFastHandoff(job) ? 3.4 : armedHints.has(job.idea_id) ? 3.25 : (overdueVariants(job) || exactFirstTurn(job)) ? 3 : acceptedFirst(job) ?
    (job.next_attempt_ms===0 && !job.consecutive_admission_deferrals ? 3 : 2) : (priority.has(job.idea_id) || agedFirstClaim(job) || agedRetry(job) || continuingDraft(job) || agedScheduleReconciliation(job))
    ? job.status==="running" && overduePhotoReadyClaim(job,nowMs) ? 3 : 2
    : preparedLibrary.has(job.idea_id) ? 1 : 0;
  const cap = Math.max(0, Math.min(8, Math.trunc(maxConcurrency) || 0));
  const profileCap = Math.max(1, Math.min(4, Math.trunc(maxPerProfile) || 1));
  const available = (Array.isArray(jobs) ? jobs : []).filter(job=>readyProductionClaimDue(job,nowMs));
  // Planning and rendering are separate lanes. Reserve one slot for a due
  // render/QA monitor, but never let oldest awaiting_review jobs consume both
  // global slots and block new photo-ready planning indefinitely.
  const oldestDue=(left,right)=>readyProductionDueSince(left)-readyProductionDueSince(right);
  const planning = available.filter((job) => job.status !== "awaiting_review")
    .sort((left, right) => rank(right)-rank(left) ||
      ((approachingHandoffSla(left) && approachingHandoffSla(right)) || (missedFastHandoff(left) && missedFastHandoff(right))
        ? firstHandoffSince(left)-firstHandoffSince(right) : oldestDue(left,right)));
  const monitoring = available.filter((job) => job.status === "awaiting_review")
    .sort((left,right)=>Number(capacityWindow(right))-Number(capacityWindow(left))||oldestDue(left,right));
  const take = (candidates, quota) => {
    let taken = 0;
    for (const job of candidates) {
      if (selected.length >= cap || taken >= quota) break;
      const profile = String(job.profile_id || "unscoped");
      if (selectedIds.has(job.idea_id) || (perProfile.get(profile) || 0) >= profileCap) continue;
      selected.push(job);
      selectedIds.add(job.idea_id);
      perProfile.set(profile, (perProfile.get(profile) || 0) + 1);
      taken += 1;
    }
  };
  if (planning.length && monitoring.length && cap >= 2) {
    // With the normal one-claim-per-profile cap, planning first could starve
    // a due QA/Factory continuation of the same profile indefinitely. Give
    // one demonstrably overdue monitor its turn (then plan other profiles),
    // on alternating turns so new Ideas also keep moving, but never preempt an exact committed I4 handoff. A successful monitor
    // receives its existing next deadline, allowing planning to resume.
    const firstPlan=planning[0];
    const sameProfile=job=>String(job.profile_id||"unscoped")===String(firstPlan.profile_id||"unscoped");
    const agedMonitor=job=>readyProductionMonitorTurn(nowMs)&&Number.isSafeInteger(job.next_attempt_ms)&&
      job.next_attempt_ms>0&&readyProductionDueSince(job)<=nowMs-15*60_000;
    // A selected second job may never start: this dispatch loop stops after
    // a failed or long first operation. Apply the existing alternating first
    // turn across profiles for exact request families with complete or not-yet-observed coverage.
    // Preserve committed I4 and approaching authoritative handoff priority,
    // exact capacity-turn ownership, and the same ordinary canonical claim.
    const observationMonitor=readyMonitorObservationCandidate;
    const blockedMonitor=profileCap===1 && !committed(firstPlan) && !capacityWindow(firstPlan) && monitoring.find(job=>
      sameProfile(job)?(capacityWindow(job)||agedMonitor(job)):
        (capacityWindow(job)||(!approachingHandoffSla(firstPlan)&&agedMonitor(job)&&observationMonitor(job))));
    if (blockedMonitor) {
      take([blockedMonitor],1);
      take(planning,cap-1);
    } else {
      take(planning,cap-1);
      take(monitoring,1);
    }
    take(planning, cap);
    take(monitoring, cap);
  } else {
    take(planning, cap);
    take(monitoring, cap);
  }
  // With one city arming a batch, the ordinary profile cap can leave the
  // second *sequential* Worker turn empty despite verified recent or overdue arming.
  // Only fill an otherwise unused second slot; never displace another
  // profile, any due monitor of this profile, or the original rank/lease.
  if(allowArmedSameProfileSpare && cap===2 && profileCap===1 && selected.length===1){
    const recentOrOverdue=job=>armedHints.has(job.idea_id) && !job.handoff_entry &&
      ["queued","retry_wait"].includes(job.status) && job.owner===null &&
      job.lease_expires_ms===0 && validHandoffClock(job.handoff_clock,job) &&
      nowMs>=Date.parse(job.handoff_clock.eligible_at) &&
      (nowMs-Date.parse(job.handoff_clock.eligible_at)<5*60_000 ||
        approachingHandoffSla(job));
    const first=selected[0];
    if(recentOrOverdue(first) && !committed(first) && !capacityWindow(first) &&
        !monitoring.some(job=>job.profile_id===first.profile_id)){
      const spare=planning.find(job=>job.idea_id!==first.idea_id && job.profile_id===first.profile_id &&
        recentOrOverdue(job) && !committed(job) && !capacityWindow(job));
      if(spare)selected.push(spare);
    }
  }
  // A spare round can observe a second exact, overdue same-profile
  // Factory family, without creating another producer turn. This never
  // displaces a different profile or a fresh eligible second planner.
  if(allowArmedSameProfileSpare && cap===2 && profileCap===1 && selected.length===1){
    const first=selected[0];
    if(!capacityWindow(first)){
      const spare=monitoring.find(job=>job.idea_id!==first.idea_id&&job.profile_id===first.profile_id&&
        readyMonitorObservationCandidate(job)&&Number.isSafeInteger(job.next_attempt_ms)&&job.next_attempt_ms>0&&
        readyProductionDueSince(job)<=nowMs-15*60_000);
      if(spare)selected.push(spare);
    }
  }
  return selected;
}

export async function readyProductionClaim(bucket, ideaId, owner, nowMs = Date.now(), leaseMs = READY_PRODUCTION_LEASE_MS, expectedSnapshot = null, completionReceiptGeneration = null) {
  assertBucket(bucket);
  const key = readyProductionJobKey(ideaId);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const old = await read(bucket, key);
    if (!old) return null;
    const value = old.value;
    if (expectedSnapshot && JSON.stringify(value)!==JSON.stringify(expectedSnapshot)) return null;
    if (completionReceiptGeneration && !expectedSnapshot) return null;
    if (value.completion_receipt_only_4874 && value.completion_receipt_only_4874!==completionReceiptGeneration &&
        !(completionReceiptGeneration && expectedSnapshot?.completion_receipt_only_4874===value.completion_receipt_only_4874 &&
          expectedSnapshot.stage==="completion_receipt_reconciliation_required" &&
          expectedSnapshot.last_error==="exact_completion_coverage_unverified")) return null;
    if (!readyProductionClaimDue(value,nowMs)) return null;
    const next = {
      ...value,
      status: "running",
      stage: "claimed",
      prior_stage: value.stage || null,
      ...(value.canonical_preparation_required===true?{canonical_preparation_required:false}:{}),
      ...(completionReceiptGeneration?{completion_receipt_only_4874:completionReceiptGeneration}:{}),
      ...(value.pressure_change_witness!==undefined ? {pressure_change_witness:null} : {}),
      ...(value.pressure_denial_witness!==undefined ? {pressure_denial_witness:null} : {}),
      attempts: Number(value.attempts || 0) + 1,
      consecutive_admission_deferrals: 0,
      owner,
      // A pressure deferral refunds the attempt number; owner may be reused.
      // A distinct claim nonce fences every lease, including same-owner reclaims.
      claim_id: crypto.randomUUID(),
      lease_expires_ms: nowMs + leaseMs,
      updated_at: new Date(nowMs).toISOString(),
    };
    if (await putMatch(bucket, key, next, old.etag)) return { key, owner, job: next };
  }
  return null;
}

// Bind a preexisting unversioned delivery only after the caller has verified
// the canonical accepted revision and exact request, while this claim owns it.
function sameReadyProductionClaim(value, lease) {
  // Older in-flight leases without a nonce remain compatible only until the
  // next newly claimed job installs a nonce. Never match across that boundary.
  return value.owner === lease.owner && (value.claim_id ?? null) === (lease.job?.claim_id ?? null);
}

export async function readyProductionBindSelectedPhotoClaim(bucket,lease,identity,profileId,nowMs=Date.now()) {
  if (!lease?.key || !lease?.owner || !validSelectedPhotoIdentity(identity) || !ID.test(String(profileId||"")))
    throw Error("Selected-photo claim identity is unverified");
  const bound=await cas(bucket,lease.key,value=>{
    if (!sameReadyProductionClaim(value,lease) || value.status!=="running" || Number(value.lease_expires_ms||0)<=nowMs ||
        (value.profile_id&&value.profile_id!==profileId) ||
        (value.production_request_id&&value.production_request_id!==identity.production_request_id) ||
        (value.selected_photo_revision!==undefined&&value.selected_photo_revision!==identity.selection_revision)) return null;
    if (selectedPhotoJobMatches(value,identity,profileId)) return null;
    return {...value,profile_id:profileId,production_request_id:identity.production_request_id,
      selected_photo_revision:identity.selection_revision,updated_at:new Date(nowMs).toISOString()};
  });
  if (!sameReadyProductionClaim(bound,lease) || bound.status!=="running" || Number(bound.lease_expires_ms||0)<=nowMs || !selectedPhotoJobMatches(bound,identity,profileId))
    throw Error("Selected-photo claim owner or revision changed");
  return bound;
}

// Only the metadata lane's initial, pre-mutation authority rejection can
// return this exact claim to ordinary preparation. The caller must first
// confirm release of the separate Runner metadata permit. A changed, expired
// or replaced R2 snapshot is never overwritten; no request/clock is rebuilt.
export async function readyProductionReturnUnstartedCanonicalClaim(bucket,lease,nowMs=Date.now()){
  if(!lease?.key||!lease?.owner||!lease.job?.claim_id)return null;
  const old=await read(bucket,lease.key);
  const value=old?.value;
  if(!value||value.status!=="running"||value.lease_expires_ms<=nowMs||
      !sameReadyProductionClaim(value,lease)||JSON.stringify(value)!==JSON.stringify(lease.job))return null;
  const next={...value,status:"queued",stage:value.prior_stage||"rediscovered",owner:null,claim_id:null,
    lease_expires_ms:0,next_attempt_ms:0,canonical_preparation_required:true,
    // Preserve original clock, selection revision, request and attempt count.
    last_error:null,updated_at:new Date(nowMs).toISOString()};
  return await putMatch(bucket,lease.key,next,old.etag)?next:null;
}

export function readyProductionRetryDelayMs(attempts) {
  const exponent = Math.max(0, Math.min(10, Number(attempts || 1) - 1));
  return Math.min(READY_PRODUCTION_RETRY_MAX_MS, READY_PRODUCTION_RETRY_BASE_MS * (2 ** exponent));
}

export function readyProductionFailure(error) {
  const status = Number(error?.status || error?.statusCode || 0);
  const message = String(error?.message || error || "Ready-to-produce dispatch failed").slice(0, 500);
  // An exact reservation quarantine is not a media or renderer failure.
  // Leave the lane fenced; its existing authority must reconcile the owner.
  if (message === "Scheduling lane requires reconciliation before another reservation can proceed")
    return {message,transient:false,stage:"awaiting_schedule_reconciliation",retryDelayMs:30*60*1000};
  const transient = [408, 409, 425, 429].includes(status)
    || status >= 500
    || /timeout|rate limit|temporar|cooldown|prepar|render|queue|network|fetch|variant|awaiting/i.test(message);
  return { message, transient, ...(message===CANONICAL_READ_UNAVAILABLE?{retryDelayMs:CANONICAL_READ_RETRY_MS}:{}) };
}

export async function readyProductionFinishClaim(bucket, lease, outcome = {}, nowMs = Date.now()) {
  if (!lease?.key || !lease?.owner) return null;
  const status = String(outcome.status || "retry_wait");
  const {pressure_denial_observation: denialObservation, asset_blocker:assetBlocker, ...safeOutcome}=outcome;
  // A late ordinary pressure denial is not a completion by a current owner.
  // Return an explicit unconfirmed result instead of echoing newer R2 state.
  const ordinaryPressureOutcome = status==="retry_wait" && outcome.stage==="production_backpressure"
    && !lease.job?.production_request_id && !lease.job?.selected_photo_revision && !outcome.production_request_id;
  let stalePressure = false;
  // Only subsequent identical observations on an already bound request are
  // eligible. Never refund initial binding, an uncertain response, or I4
  // destination progress. The original request and revision stay untouched.
  const repeatedParentWait=parentWaitOutcome(outcome) &&
    lease.job?.prior_stage==="awaiting_i4_parent" &&
    lease.job?.last_error===PARENT_WAIT_UNCHANGED &&
    lease.job?.production_request_id===outcome.production_request_id;
  let staleParentWait=false;
  const completed = await cas(bucket, lease.key, (value) => {
    if (ordinaryPressureOutcome && (!sameReadyProductionClaim(value,lease) || value.status!=="running" ||
        Number(value.lease_expires_ms||0)<=nowMs || value.production_request_id || value.selected_photo_revision ||
        !Number.isSafeInteger(value.attempts) || value.attempts<=0 || value.attempts!==lease.job?.attempts)) {
      stalePressure = true;
      return null;
    }
    if (repeatedParentWait && (!sameReadyProductionClaim(value,lease) ||
        value.status!=="running" || value.prior_stage!=="awaiting_i4_parent" ||
        value.last_error!==PARENT_WAIT_UNCHANGED ||
        Number(value.lease_expires_ms||0)<=nowMs ||
        value.production_request_id!==outcome.production_request_id ||
        value.selected_photo_revision!==lease.job.selected_photo_revision ||
        !Number.isSafeInteger(value.attempts) || value.attempts<=0 || value.attempts!==lease.job.attempts)) {
      staleParentWait=true;
      return null;
    }
    if (!sameReadyProductionClaim(value,lease)) return null;
    if (value.selected_photo_revision!==undefined &&
        ((outcome.production_request_id!==undefined && outcome.production_request_id!==value.production_request_id) ||
         (outcome.selected_photo_revision!==undefined && outcome.selected_photo_revision!==value.selected_photo_revision) ||
         (outcome.profile_id!==undefined && outcome.profile_id!==value.profile_id)))
      throw Error("Selected-photo claim cannot replace its bound delivery identity");
    // A claimed ordinary new-intake candidate can be denied by the later
    // canonical inventory gate before a request is created. This is not a
    // production attempt. Never undo a claim with an existing/bound request,
    // expired owner, or changed claim identity. Keep the existing retry window
    // until a durable canonical eligibility + capacity wake signal is wired.
    const pressureDeferral = status === "retry_wait" && outcome.stage === "production_backpressure"
      && !value.production_request_id && !value.selected_photo_revision
      && value.status === "running" && Number(value.lease_expires_ms || 0) > nowMs
      && Number.isSafeInteger(value.attempts) && value.attempts > 0
      && value.attempts === lease.job?.attempts && !outcome.production_request_id;
    const deterministic = status==="retry_wait" && outcome.stage==="waiting_assets"
      && value.selected_photo_revision===undefined ? assetWaitDescriptor(assetBlocker) : null;
    const oldWait = value.asset_wait;
    const sameFailure = deterministic && oldWait && deterministic.code===oldWait.code &&
      deterministic.asset_id===oldWait.asset_id && deterministic.selection_identity===oldWait.selection_identity &&
      String(outcome.last_error||"").slice(0,500)===value.last_error;
    const count = deterministic ? (sameFailure ? Math.min(1000,Math.max(1,Number(oldWait.count)||1)+1) : 1) : 0;
    const parentWaitCount=repeatedParentWait
      ? Math.min(1000, Math.max(0, Number.isSafeInteger(value.consecutive_parent_wait_observations)
          ? value.consecutive_parent_wait_observations : 0)+1) : 0;
    // A verified master+plan handoff is a distinct ready transition, not
    // failed processing. Preserve its exact signal through the durable CAS;
    // the broker and canonical preflight still independently own admission.
    const clock=value.handoff_clock;
    const metadataYield = status==="retry_wait" && outcome.stage==="waiting_variants" &&
      outcome.admission_turn_yield==="verified_master_plan_pending_variants" &&
      outcome.last_error==="canonical_metadata_admission" && value.status==="running" &&
      Number(value.lease_expires_ms||0)>nowMs &&
      validHandoffClock(clock,value) && clock.request_id===outcome.production_request_id &&
      JSON.stringify(clock)===JSON.stringify(lease.job?.handoff_clock) &&
      (outcome.handoff_clock===undefined||JSON.stringify(clock)===JSON.stringify(outcome.handoff_clock)) &&
      Date.parse(clock.eligible_at)<=nowMs &&
      (clock.source==="temporary_manual_release" ||
        clock.source==="selected_vo_acceptance"&&clock.automatic_library_arming?.status==="verified");
    const retryDelay = status === "retry_wait"
      ? (repeatedParentWait ? parentWaitDelay(parentWaitCount) : deterministic ? assetWaitDelay(count) : Number(outcome.retry_delay_ms || readyProductionRetryDelayMs(value.attempts)))
      : status === "awaiting_review"
        ? (outcome.plan_check_reason === "planned_output_operator_hold" ? 5 * 60 * 1000 : Math.max(60 * 1000, Math.min(5 * 60 * 1000, Number(outcome.review_poll_delay_ms) || 3 * 60 * 1000)))
        : 0;
    const next = {
      ...value,
      ...safeOutcome,
      ...(value.admission_turn_yield!==undefined || safeOutcome.admission_turn_yield!==undefined?{
        admission_turn_yield:status==="retry_wait"&&(
          metadataYield ||
          outcome.stage==="waiting_variants"&&outcome.admission_turn_yield==="verified_variant_queue"||
          outcome.stage==="awaiting_i4"&&outcome.admission_turn_yield==="submitted_i4_readback"
        )?outcome.admission_turn_yield:null}:{}),
      // A reopened/recompleted case must not inherit a historical Factory
      // boundary receipt from a different observation or revision.
      ...(value.factory_boundary_receipt!==undefined || safeOutcome.factory_boundary_receipt!==undefined ?
        {factory_boundary_receipt:status==="completed" ? safeOutcome.factory_boundary_receipt??null : null} : {}),
      ...(value.downstream_publication_observation!==undefined || safeOutcome.downstream_publication_observation!==undefined ?
        {downstream_publication_observation:status==="completed" ? safeOutcome.downstream_publication_observation??null : null} : {}),
      ...(deterministic || value.asset_wait!==undefined ? {asset_wait: deterministic ? {...deterministic,count} : null} : {}),
      pressure_change_witness:null,
      pressure_denial_witness:null,
      ...(pressureDeferral ? {
        attempts: value.attempts - 1,
        consecutive_pressure_deferrals: Number(value.consecutive_pressure_deferrals || 0) + 1,
        last_pressure_deferral_at: new Date(nowMs).toISOString(),
      } : {consecutive_pressure_deferrals: 0}),
      ...(repeatedParentWait || value.consecutive_parent_wait_observations!==undefined ? {
        consecutive_parent_wait_observations:parentWaitCount,
        ...(repeatedParentWait ? {attempts:value.attempts-1,last_parent_wait_observed_at:new Date(nowMs).toISOString()} : {}),
      } : {}),
      status,
      owner: null,
      claim_id: null,
      lease_expires_ms: 0,
      next_attempt_ms: metadataYield ? nowMs : retryDelay > 0 ? nowMs + retryDelay : 0,
      updated_at: new Date(nowMs).toISOString(),
      last_error: outcome.last_error == null ? null : String(outcome.last_error).slice(0, 500),
    };
    // The future trusted adapter must capture generation WITH the actual
    // denial, not reconstruct it from a later change-feed observation.
    if (pressureDeferral && denialObservation?.denial_kind==="capacity" &&
        denialObservation.denial_owner===value.owner &&
        typeof value.claim_id==="string" && denialObservation.denial_claim_id===value.claim_id &&
        denialObservation.denial_attempt===value.attempts &&
        denialObservation.denial_reason===outcome.pressure_reason &&
        ["global_production_pressure","profile_production_pressure",
         "committed_production_pressure","committed_profile_production_pressure"].includes(outcome.pressure_reason) &&
        denialObservation.observed_at_ms>=Date.parse(value.updated_at)) {
      next.pressure_denial_witness=pressureWitnessFingerprint(next,denialObservation,nowMs);
    }
    return next;
  });
  return stalePressure || staleParentWait ? null : completed;
}

// #5098 contract for a future canonical change-feed adapter. NOT a polling
// optimization by itself: no caller may use "unchanged" until the adapter
// proves material event coverage, continuity, and expiry for every scope.
const PRESSURE_WITNESS_FIELDS = [
  "idea_generation", "profile_generation", "asset_generation",
  "request_generation", "recovery_owner_generation",
  "physical_global_generation", "physical_profile_generation",
  "submitted_global_generation", "submitted_profile_generation",
];
const PRESSURE_WITNESS_MAX_FRESH_MS = 5 * 60 * 1000;
function ordinaryPressureDeferral(job) {
  return job?.schema===READY_PRODUCTION_SCHEMA && job.status==="retry_wait" &&
    job.stage==="production_backpressure" && !job.owner && job.lease_expires_ms===0 &&
    !job.production_request_id && job.selected_photo_revision===undefined &&
    ID.test(String(job.idea_id||"")) && ID.test(String(job.profile_id||""));
}
function pressureWitnessFingerprint(job, proof, nowMs) {
  if (!ordinaryPressureDeferral(job) || proof?.schema!=="studio.ready-pressure-witness.1" ||
      proof.idea_id!==job.idea_id || proof.profile_id!==job.profile_id ||
      proof.complete_material_event_coverage!==true || proof.contiguous!==true ||
      typeof proof.epoch!=="string" || !/^[a-zA-Z0-9:_-]{1,100}$/.test(proof.epoch) ||
      !Number.isSafeInteger(proof.observed_at_ms) || !Number.isSafeInteger(proof.valid_until_ms) ||
      proof.observed_at_ms>nowMs || proof.valid_until_ms<=nowMs ||
      proof.valid_until_ms-proof.observed_at_ms>PRESSURE_WITNESS_MAX_FRESH_MS ||
      PRESSURE_WITNESS_FIELDS.some(k=>!Number.isSafeInteger(proof[k])||proof[k]<0))
    return null;
  return {epoch:proof.epoch,...Object.fromEntries(PRESSURE_WITNESS_FIELDS.map(k=>[k,proof[k]]))};
}

function samePressureFingerprint(a,b) {
  return !!a && !!b && a.epoch===b.epoch &&
    PRESSURE_WITNESS_FIELDS.every(k=>Number.isSafeInteger(a[k]) && a[k]===b[k]);
}

// Any missing, stale, discontinuous or regressed generation falls through
// to the existing governed path. A change is a wake, NEVER permission to
// admit, skip canonical eligibility, create requests or retire an owner.
export function readyProductionPressureWitnessDecision(job, proof, nowMs=Date.now()) {
  const current=pressureWitnessFingerprint(job,proof,nowMs);
  const prior=job?.pressure_denial_witness;
  if (!current || !prior || prior.epoch!==current.epoch ||
      PRESSURE_WITNESS_FIELDS.some(k=>!Number.isSafeInteger(prior[k])||prior[k]<0||current[k]<prior[k]))
    return "normal";
  if (!samePressureFingerprint(current,prior)) return "wake";
  return samePressureFingerprint(job.pressure_change_witness,prior) ? "unchanged" : "normal";
}

// Attach only to the exact ordinary denial snapshot after the source
// adapter has supplied complete canonical evidence. A CAS loser must NOT
// replay a stale record or overwrite a newer claim.
export async function readyProductionRecordPressureWitness(bucket,snapshot,proof,nowMs=Date.now()) {
  const fingerprint=pressureWitnessFingerprint(snapshot,proof,nowMs);
  if (!fingerprint || !snapshot.pressure_denial_witness) return {recorded:false,reason:"unverified"};
  if (!samePressureFingerprint(fingerprint,snapshot.pressure_denial_witness))
    return {recorded:false,reason:"denial_generation_changed"};
  const key=readyProductionJobKey(snapshot.idea_id);
  const old=await read(bucket,key);
  if (!old || JSON.stringify(old.value)!==JSON.stringify(snapshot))
    return {recorded:false,reason:"snapshot_changed"};
  if (snapshot.pressure_change_witness)
    return {recorded:false,reason:"already_recorded"};
  const next={...old.value,pressure_change_witness:fingerprint};
  return await putMatch(bucket,key,next,old.etag)
    ? {recorded:true,job:next} : {recorded:false,reason:"snapshot_changed"};
}

// Wake only the exact observed deferral, once, by shortening its existing
// deadline. The ordinary claim, governor and fresh canonical checks remain
// mandatory; never invent a success or modify attempts/owner/request.
export async function readyProductionWakePressureWitness(bucket,snapshot,proof,nowMs=Date.now()) {
  if (readyProductionPressureWitnessDecision(snapshot,proof,nowMs)!=="wake")
    return {woke:false,reason:"no_verified_change"};
  const key=readyProductionJobKey(snapshot.idea_id);
  const old=await read(bucket,key);
  if (!old || JSON.stringify(old.value)!==JSON.stringify(snapshot))
    return {woke:false,reason:"snapshot_changed"};
  const next={...old.value,next_attempt_ms:0,pressure_change_witness:null,pressure_denial_witness:null,
    updated_at:new Date(nowMs).toISOString()};
  return await putMatch(bucket,key,next,old.etag)
    ? {woke:true,job:next} : {woke:false,reason:"snapshot_changed"};
}

/** Metadata prerequisite only: never retire the durable production monitor
 * on a status label alone. Factory and independent QA retain their own gates.
 */
export function readyProductionOutputsAwaitingFinalApproval(outputs) {
  const rows = Array.isArray(outputs) ? outputs : [];
  if (!rows.length) return false;
  return rows.every((row) => {
    if (!row?.id) return false;
    const source = row.fields || row;
    // Preserve all shaped fields, including review/QA holds; canonical compact
    // rows use snake_case for the same typed metadata.
    const fields = {...source};
    for (const key of ["Output_Status","Review_Status","Publish_Status","Render_Status",
      "Do_Not_Publish","Test_Run_ID","Published_At","Platform_Post_ID","Platform_Post_URL",
      "Output_Caption","Final_File_URL","Final_File_ID","Thumbnail_URL","Studio_Output_Type",
      "Format","Platform","Studio_Preview_URL","Selected_Clip_Count","Selected_Assets_JSON",
      "Studio_Render_Review_Hold_Active"]) {
      if (fields[key] == null) fields[key] = source[key.toLowerCase()];
    }
    const publish=String(fields.Publish_Status || "").trim().toLowerCase();
    if (["ready to schedule","ready to publish"].includes(publish)) return false;
    return formalFactoryApprovalReady({...row,fields});
  });
}


// An output that the owner has already formally approved has crossed the
// review boundary. Require the actual approval receipt, not an Approved label.
// This is retirement evidence only; it never authorizes a publish or hold release.
function readyProductionPriorApproval(row) {
  const a=row?.fields||row||{};
  const read=(k)=>a[k]??a[k.toLowerCase()];
  const stamp=Date.parse(read("Review_Decision_At")||"");
  if(!row?.id||!Number.isFinite(stamp)||read("Review_Status")!=="Approved"||
      !["Approved for Publishing","Published"].includes(read("Output_Status"))||
      read("Do_Not_Publish")===true||read("Studio_Render_Review_Hold_Active")===true||read("Test_Run_ID"))return false;
  // Native canonical approvals have an authenticated structured receipt rather
  // than the historical free-text note. This is retirement evidence only.
  const profile=read("Content_Profile");
  const profileId=Array.isArray(profile)&&profile.length===1?profile[0]:
    (profile==null?read("content_profile_airtable_id"):null);
  const receipt=read("SM_Factory_Supabase_Approval_Receipt");
  const n=Number(read("Output_ID"));
  if(receipt&&typeof receipt==="object"&&!Array.isArray(receipt)&&receipt.authority==="supabase"&&
      !read("Publish_Hold_Reason")&&
      Number.isSafeInteger(n)&&n>0&&receipt.output_number===n&&receipt.output_record_id===row.id&&
      typeof profileId==="string"&&/^rec[A-Za-z0-9]{14}$/.test(profileId)&&receipt.profile_record_id===profileId&&
      typeof receipt.request_id==="string"&&/^[A-Za-z0-9_-]{12,128}$/.test(receipt.request_id)&&
      receipt.actor_provenance==="authenticated_factory_submission"&&
      typeof receipt.approval_actor_record_id==="string"&&/^rec[A-Za-z0-9]{14}$/.test(receipt.approval_actor_record_id)&&
      Date.parse(receipt.approved_at||"")===stamp&&receipt.scheduled===true&&
      Number.isFinite(Date.parse(receipt.scheduled_for||""))&&
      ["Rendered","Native Photo Route"].includes(read("Render_Status")))return true;
  return String(read("Review_Notes")||"").split(/\r?\n/).some(line=>{
    const found=/^Studio Pipeline approved for publishing at (.+)\.$/.exec(line.trim());
    return found&&Date.parse(found[1])===stamp;
  });
}

// Reconcile the already-loaded immutable saved plan against the request's
// linked physical outputs. A partial, duplicate, unexpected, absent, or
// malformed route must not retire its production monitor. No additional reads.
export function readyProductionPlanCoverage(requestRecord, outputs, getField, isReady=readyProductionOutputsAwaitingFinalApproval) {
  const rows=Array.isArray(outputs)?outputs:[];
  const ids=new Set(rows.map(row=>row?.id).filter(Boolean));
  const result={complete:false,output_count:ids.size,expected_output_count:null,missing_output_routes:[],pending_output_routes:[],plan_check_reason:"plan_unverified"};
  let plan;
  try {const raw=getField(requestRecord,"Studio_Output_Plan_JSON");plan=typeof raw==="string"?JSON.parse(raw):raw;}catch{return result;}
  if(getField(requestRecord,"Studio_Output_Plan_Status")!=="Ready" ||
      plan?.schema_version!=="item4.output-plan.1" || plan.production_request_record_id!==requestRecord?.id ||
      !Array.isArray(plan.items)||!plan.items.length||plan.items.length>20)return result;
  const clean=v=>typeof v==="string"?v.trim():"";
  const route=(platform,type)=>{const p=clean(platform),t=clean(type);return p&&t?{key:JSON.stringify([p.toLowerCase(),t.toLowerCase()]),label:p+" / "+t}:null;};
  const planned=new Map();
  for(const item of plan.items){
    const r=route(item?.platform,item?.output_type);
    if(!r||planned.has(r.key))return {...result,plan_check_reason:"plan_route_missing_or_duplicate"};
    planned.set(r.key,r.label);
  }
  result.expected_output_count=planned.size;
  const present=new Map();
  let ambiguous=ids.size!==rows.length;
  for(const row of rows){
    const source=row?.fields||row||{};
    const r=route(source.Platform??source.platform,source.Studio_Output_Type||source.studio_output_type||source.Format||source.format);
    if(!row?.id||!r||!planned.has(r.key)||present.has(r.key)){ambiguous=true;continue;}
    present.set(r.key,row);
  }
  let operatorHeld=0;
  for(const [key,label] of planned){
    if(!present.has(key))result.missing_output_routes.push(label);
    else if(!isReady([present.get(key)])&&!readyProductionPriorApproval(present.get(key))){
      const row=present.get(key);
      result.pending_output_routes.push(label);
      // A complete package with an explicit, operator-releasable publishing
      // hold is not a render/producer failure. Reuse the existing conservative
      // release preflight solely for classification, never for authorization.
      if(factoryApprovalHoldReleaseEligibility(row).eligible)operatorHeld++;
    }
  }
  result.plan_check_reason=ambiguous?"output_identity_or_route_conflict":result.missing_output_routes.length?"planned_output_missing":
    result.pending_output_routes.length?(operatorHeld===result.pending_output_routes.length
      ?"planned_output_operator_hold":"planned_output_not_factory_ready"):"all_planned_outputs_factory_ready";
  result.complete=result.plan_check_reason==="all_planned_outputs_factory_ready";
  return result;
}

// Change only the observation stage once a previously uncertain commit is proven.
// The new stage cannot enter historicalStamp. Normal leases and finalization still apply.
export async function wakeCommittedStamp(bucket,job,rest){
 if(!await committedStampReceipt(bucket,job,rest))return job;
 const key=readyProductionJobKey(job.idea_id),old=await read(bucket,key);
 if(!old || JSON.stringify(old.value)!==JSON.stringify(job))return job;
 const next={...job,...(job.status==="blocked"?{committed_selection_rechecked:true,committed_acceptance_rechecked:job.stage==="selected_vo_acceptance_unverified"}:{}),status:"retry_wait",completed_reason:null,stage:"awaiting_i4",last_error:null,next_attempt_ms:0,updated_at:new Date().toISOString()};
 return await putMatch(bucket,key,next,old.etag)?next:job;
}
