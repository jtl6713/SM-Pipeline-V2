import {LEGACY_YT0_SCOPE,legacyYt0Entry,legacyYt0LaneAvailable,recoverLegacyYt0Mae} from "./legacy-yt0-mae.mjs";
import {FB0_DISABLED_SCOPE,fb0DisabledEntry,fb0DisabledLaneAvailable,recoverFb0DisabledMae} from "./fb0-disabled-mae.mjs";
import {IG401_FIVE_SCOPE,ig401FiveEntry,ig401FiveLaneAvailable,recoverIg401FiveMae} from "./ig401-five-mae.mjs";
import {GALLERY_SEVEN_SCOPE,gallerySevenEntry,gallerySevenLaneAvailable,recoverGallerySevenMae} from "./gallery-seven-mae.mjs";
import {GALLERY_FOUR_SCOPE,galleryFourEntry,galleryFourLaneAvailable,recoverGalleryFourMae} from "./gallery-four-mae.mjs";
import {selectExpiredGalleryCandidates,expiredGalleryPrewriteDeferral,recoverGalleryExpiredMae,chicagoGalleryQuarantineProbe,reconcileChicagoGalleryQuarantine,galleryExpiredEntry,galleryExpiredLaneAvailable} from "./gallery-expired-mae.mjs";
import {GALLERY_10014_SCOPE,gallery10014Entry,gallery10014LaneAvailable,recoverGallery10014Mae} from "./gallery-10014-mae.mjs";
import {AUDIO_SEVEN_SCOPE,audioSevenEntry,audioSevenLaneAvailable,recoverAudioSevenMae} from "./audio-seven-mae.mjs";
import {FB0_10748_SCOPE,fb010748Entry,fb010748LaneAvailable,recoverFb010748Mae} from "./fb0-10748-mae.mjs";
import {NATIVE_PREP_SCOPE,nativePrepEntry,nativePrepLaneAvailable,recoverNativePrepMae} from "./native-prep-mae.mjs";
import { TERMINAL_YT0_SCOPE,terminalYt0Entry,terminalYt0LaneAvailable,recoverTerminalYt0Mae } from "./terminal-yt0-mae.mjs";
import { HISTORICAL_PROOF,HISTORICAL_RECEIPT,HISTORICAL_MEDIA_KEYS,historicalEvidence as generalizedHistoricalEvidence,planHistoricalMae,historicalLedgerMatches,historicalSame,historicalReleasedStoryRetry,historicalLegacyFbSentinel,isPreDueQualification,preduePriorReservation,historicalSafety,PREDUE_RECEIPT_VERSION,PREDUE_AUTHORIZATION,historicalCompanionMainId,historicalCompanionFloor,historicalCompanionPlanHorizon } from "./historical-backlog-mae.mjs";
// #3096: exact audited historical hold recovery, not a new approval or publisher.
import { recoverReviewedRepairMae,reviewedRepairEntry } from "./reviewed-repair-mae.mjs";
import { REVIEWED_REPAIR_ID,REVIEWED_REPAIR_PROFILE,reviewedRepairLedgerReceipt } from "./reviewed-repair-mae-policy.mjs";
import { archivedHoldMaeEvidence, ARCHIVED_HOLD_EVIDENCE } from "./archived-hold-mae.mjs";
import { explicitGalleryHoldMaeEvidence, verifyExplicitGalleryPackage, EXPLICIT_GALLERY_HOLD_EVIDENCE } from "./explicit-gallery-hold-mae.mjs";
import { explicitStoryHoldMaeEvidence, EXPLICIT_STORY_HOLD_EVIDENCE } from "./explicit-story-hold-mae.mjs";
import {YT0_ARCHIVE_EVIDENCE,yt0ArchiveEntryEvidence,yt0ArchivePackage} from "./yt0-archive-mae.mjs";
const historicalEvidencePresent=e=>Boolean(e?.row?.error_messages?.[YT0_ARCHIVE_EVIDENCE]||e?.row?.error_messages?.[ARCHIVED_HOLD_EVIDENCE]||e?.row?.error_messages?.[EXPLICIT_GALLERY_HOLD_EVIDENCE]||e?.row?.error_messages?.[EXPLICIT_STORY_HOLD_EVIDENCE]);
const historicalEvidence=(e,at)=>e?.row?.error_messages?.[YT0_ARCHIVE_EVIDENCE]?yt0ArchiveEntryEvidence(e,at):e?.row?.error_messages?.[EXPLICIT_GALLERY_HOLD_EVIDENCE]?explicitGalleryHoldMaeEvidence(e,at):e?.row?.error_messages?.[EXPLICIT_STORY_HOLD_EVIDENCE]?explicitStoryHoldMaeEvidence(e,at):archivedHoldMaeEvidence(e,at);
import { STORY_2915_ID } from "./story-expired-generation-2915.mjs";
import { planAuditedEarlyHoldMaeReschedule } from "./approved-publish-flow.mjs";
import { OUTAGE_MAE_RECEIPT, outageUnattemptedEvidence, planOutageUnattemptedMaeReschedule, outageMaeBodyCasSupported } from "./outage-mae-rebook.mjs";
import { factorySupabaseReservationRows } from "./factory-supabase-approval.mjs";
import { factoryBatchLock, factoryBatchUnlock } from "./factory-approval-queue.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";
import { scheduleReservationLaneEnabled, readScheduleReservationLane, scheduleReservationId, reconcileScheduleReservation, SCHEDULE_RESERVATION_AMBIGUOUS_SETTLE_MS } from "./schedule-reservation-authority.mjs";
import { supabaseRest, studioWriteSource, studioSupabaseConfigured, supabaseCircuitOpen } from "./supabase-pipeline-reads.mjs";
import { WINDOWS_OUTAGE_STARTED_AT } from "./windows-outage-control.mjs";
import { MAE_SCHEDULE_GAP_MS, maeScheduleLaneKey, maeNormalizeTimeZone } from "./mae-schedule.mjs";

const RECORD_ID = /^rec[A-Za-z0-9]{14}$/;
const RECEIPT = "Studio_Overdue_MAE_Recovery_Receipt";
const ms = value => Date.parse(String(value || ""));
const sameTime = (a,b) => Number.isFinite(ms(a)) && ms(a) === ms(b);
const skip = (id,reason) => ({id, skipped:reason});
const filter = (key,value) => key + "=" + (value == null ? "is.null" : "eq." + encodeURIComponent(typeof value === "object" ? JSON.stringify(value) : String(value)));

const EXACT_KEYS = ["id","airtable_record_id","content_profile_id","content_item_id","platform",
  "platform_output_type","updated_at","output_status","review_status","publish_status",
  "publish_method","do_not_publish","auto_publish_enabled","test_run_id","scheduled_post_date",
  "studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url",
  "platform_publish_response","publish_next_retry_at","asset_set_revision","error_messages"];
const BODY_KEYS = [...EXACT_KEYS,"render_status","final_file_url","publish_asset_url",
  "publish_hold_reason","publish_hold_released_at","publish_hold_set_at","output_number"];
const BODY_LIMIT = 256 * 1024;
function assertExactIdentity(row) {
  if (!row?.id || !row.updated_at || !RECORD_ID.test(row.airtable_record_id) ||
      !row.error_messages || typeof row.error_messages !== "object" ||
      Array.isArray(row.error_messages)) throw Error("overdue_mae_exact_identity_missing");
}
export function overdueMaeExactSelector(row) {
  // Full observed bag equality prevents losing a concurrent provider stamp even
  // if its writer did not advance updated_at. Refuse oversized requests.
  assertExactIdentity(row);
  const keys=[...BODY_KEYS,...["studio_preview_url","platform_publish_response_text"].filter(k=>Object.hasOwn(row,k)),
    ...(row.error_messages?.[YT0_ARCHIVE_EVIDENCE]?["output_title","output_caption","youtube_stage"]:[])];
  if(row.error_messages?.[YT0_ARCHIVE_EVIDENCE]&&["output_title","output_caption","youtube_stage"].some(k=>!Object.hasOwn(row,k)))throw Error("overdue_mae_yt0_projection_incomplete");
  const query = "platform_outputs?" + keys.map(k=>filter(k,row[k])).join("&") + "&select=id";
  if (query.length > 16000) throw Error("overdue_mae_exact_selector_too_large");
  return query;
}

// The body RPC is restricted to the outage recovery receipt and compares every
// observed selector value in PostgreSQL. It never accepts a generic output patch.
export function outageMaeBodyCasRequest(row, patch) {
  assertExactIdentity(row);
  if (BODY_KEYS.some(k=>!Object.hasOwn(row,k))) throw Error("overdue_mae_body_cas_incomplete_projection");
  if (!patch || !["pending_commit","committed"].includes(patch.error_messages?.[OUTAGE_MAE_RECEIPT]?.state))
    throw Error("overdue_mae_body_cas_invalid_receipt");
  const body = {p_expected:Object.fromEntries(BODY_KEYS.map(k=>[k,row[k]??null])),p_patch:patch};
  if(new TextEncoder().encode(JSON.stringify(body)).length>BODY_LIMIT)
    throw Error("overdue_mae_body_cas_payload_too_large");
  return body;
}
export async function writeExactMaeSchedule(rest,row,patch,{signal,bodyCas=false}={}) {
  let query;
  try { query=overdueMaeExactSelector(row); }
  catch(error) {
    if(!bodyCas||error?.message!=="overdue_mae_exact_selector_too_large")throw error;
    const body=outageMaeBodyCasRequest(row,patch);
    try { return await rest("rpc/studio_3159_outage_mae_body_cas",{method:"POST",body,headers:{Prefer:"return=representation"},signal}); }
    catch { throw Error("overdue_mae_body_cas_unconfirmed"); }
  }
  return rest(query,{method:"PATCH",body:patch,headers:{Prefer:"return=representation"},signal});
}

export const HISTORICAL_CAS_KEYS=Object.freeze([...new Set([...BODY_KEYS,...HISTORICAL_MEDIA_KEYS,
  "studio_preview_url","platform_publish_response_text","publish_retry_eligible","ig_carousel_status","fb_publish_status",
  "tiktok_draft_status","youtube_stage","assets_ready_count"])]);
export function historicalMaeBodyCasRequest(row,patch,preflight=false){
  assertExactIdentity(row);
  if(HISTORICAL_CAS_KEYS.some(k=>!Object.hasOwn(row,k)))throw Error("overdue_mae_historical_projection_incomplete");
  if(!preflight&&!["pending_commit","committed"].includes(patch?.error_messages?.[HISTORICAL_RECEIPT]?.state))
    throw Error("overdue_mae_historical_receipt_required");
  const body={p_expected:Object.fromEntries(HISTORICAL_CAS_KEYS.map(k=>[k,row[k]])),p_patch:patch};
  const bytes=value=>new TextEncoder().encode(JSON.stringify(value)).length;
  if(bytes(body)<=BODY_LIMIT)return body;
  // Retain the full exact expected row, but send only the receipt delta for
  // large historical requests. The SQL owner rebuilds the bag from its
  // locked row after the existing full CAS. Pre-due uses its unchanged RPC.
  const receipt=patch?.error_messages?.[HISTORICAL_RECEIPT];
  const {error_messages:bag,...clocks}=patch||{};
  const previous={...row.error_messages};delete previous[HISTORICAL_RECEIPT];
  const proposed={...bag};delete proposed[HISTORICAL_RECEIPT];
  if(!isPreDueQualification(row.error_messages[HISTORICAL_PROOF])&&
     ["pending_commit","committed"].includes(receipt?.state)&&historicalSame(previous,proposed)&&
     Object.keys(clocks).length===4&&["scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","updated_at"].every(k=>Object.hasOwn(clocks,k))){
    const compact={p_expected:body.p_expected,p_patch:{...clocks,receipt_delta:receipt}};
    if(bytes(compact)<=BODY_LIMIT)return compact;
  }
  throw Error("overdue_mae_historical_payload_too_large");
}
export function historicalMaeSelectorPreflight(entry,nowMs){
 try{
  const row=entry.row,p=row.error_messages[HISTORICAL_PROOF],iso=new Date(nowMs+86400000).toISOString();
  const plan={ok:true,scheduled_for:iso,receipt:{...(isPreDueQualification(p)?{version:PREDUE_RECEIPT_VERSION,authorization_scope:PREDUE_AUTHORIZATION}:{version:"3096-historical-mae-v1",authorization_comment:"7264651050"}),
   output_record_id:row.airtable_record_id,profile_record_id:entry.profileId,platform:row.platform,output_type:row.platform_output_type,
   original_scheduled_at:p.original_scheduled_at,original_approval_at:p.original_approval_at,qualification_run:p.workflow_run,
   qualification_commit:p.source_commit,planned_at:new Date(nowMs).toISOString(),scheduled_for:iso,time_zone:"x".repeat(128),
   historical_nonpublication_proved:false,...(isPreDueQualification(p)?{scope_source:p.scope_source}:{}),reservation_id:"x".repeat(220),owner_operation_id:"x".repeat(180),fencing_generation:Number.MAX_SAFE_INTEGER}};
  const patch=overdueMaeSchedulePatch(row,plan,"pending_commit",nowMs,HISTORICAL_RECEIPT);
  historicalMaeBodyCasRequest(row,patch);
  const pending={...row,...patch};
  historicalMaeBodyCasRequest(pending,overdueMaeSchedulePatch(pending,plan,"committed",nowMs,HISTORICAL_RECEIPT));
  return {ok:true};
 }catch{return {ok:false,reason:"historical_exact_projection_or_payload_required"};}
}
export async function writeHistoricalMaeSchedule(rest,row,patch,{signal}={}){
  const body=historicalMaeBodyCasRequest(row,patch);
  const rpc=isPreDueQualification(row.error_messages?.[HISTORICAL_PROOF])?"rpc/studio_3159_predue_mae_body_cas":"rpc/studio_3096_historical_mae_body_cas";
  try{return await rest(rpc,
    {method:"POST",body,signal,headers:{Prefer:"return=representation"}});}
  catch{throw Error("overdue_mae_historical_cas_unconfirmed");}
}

// Check BOTH the current exact selector and a conservative upper-bound
// estimate for the pending receipt selector before taking a durable lane.
export function outageMaeSelectorPreflight(row,{bodyCas=false}={}){
  try {
    assertExactIdentity(row);
    const yt0=row.error_messages?.[YT0_ARCHIVE_EVIDENCE]?yt0ArchivePackage(row):null;
    const preview={...row,error_messages:{...row.error_messages,...(yt0||{}),[OUTAGE_MAE_RECEIPT]:{
      version:"3159-outage-mae-v1",output_record_id:row.airtable_record_id,
      profile_record_id:"rec00000000000000",platform:row.platform,output_type:row.platform_output_type,
      original_scheduled_at:"2026-11-28T00:00:00.000Z",original_approval_request_id:"00000000-0000-0000-0000-000000000000",
      original_approved_at:"2026-11-28T00:00:00.000Z",planned_at:"2026-11-29T00:00:00.000Z",
      scheduled_for:"2027-01-01T00:00:00.000Z",time_zone:"America/Los_Angeles",state:"pending_commit",
      reservation_id:"x".repeat(220),owner_operation_id:"x".repeat(180),fencing_generation:Number.MAX_SAFE_INTEGER
    }}};
    try { overdueMaeExactSelector(row); overdueMaeExactSelector(preview); }
    catch(error) {
      if(!bodyCas||error?.message!=="overdue_mae_exact_selector_too_large")throw error;
      const pending=preview.error_messages[OUTAGE_MAE_RECEIPT];
      const patch={scheduled_post_date:pending.scheduled_for,studio_scheduled_at:pending.scheduled_for,
        youtube_scheduled_publish_at:row.platform==="YouTube"?pending.scheduled_for:null,updated_at:pending.planned_at,
        error_messages:preview.error_messages};
      outageMaeBodyCasRequest(row,patch);
      outageMaeBodyCasRequest(preview,{...patch,error_messages:{...preview.error_messages,[OUTAGE_MAE_RECEIPT]:{...pending,state:"committed"}}});
    }
    return {ok:true};
  } catch(error) {
    return {ok:false,reason:error?.message==="overdue_mae_exact_selector_too_large"?"exact_bag_requires_body_cas":
      error?.message==="overdue_mae_body_cas_payload_too_large"?"body_cas_payload_too_large":"exact_selector_unverified"};
  }
}
const safeMaePhases=new Set(["acquire","plan","reserve","heartbeat","begin_verify","write","verify","commit","release","after_commit"]);
export function outageMaeSafeFailure(error){
  const phase=safeMaePhases.has(error?.schedule_reservation_phase)?error.schedule_reservation_phase:"unknown";
  const reason=typeof error?.message==="string"&&/^(overdue_mae_|gallery_expired_|chicago_gallery_)[a-z0-9_]{1,70}$/.test(error.message)?error.message:
    typeof error?.code==="string"&&/^(schedule_reservation|reservation|lane|fencing|schedule|predue_prior|expired_gallery)_[a-z0-9_]{1,65}$/.test(error.code)?error.code:
    typeof error?.message==="string"&&/^Expired gallery recovery requires the atomic authority$/.test(error.message)?"gallery_expired_atomic_required":
    "transaction_requires_reconciliation";
  return {phase,reason};
}

export function overdueMaeSchedulePatch(row, plan, state, nowMs, receiptKey=RECEIPT) {
  const iso = plan.scheduled_for;
  if (!plan.ok || !Number.isFinite(ms(iso)) || !["pending_commit","committed"].includes(state)) throw Error("overdue_mae_invalid_plan");
  return { scheduled_post_date:iso, studio_scheduled_at:iso,
    youtube_scheduled_publish_at:row.platform==="YouTube" ? iso : null,
    updated_at:new Date(nowMs).toISOString(),
    error_messages:{...row.error_messages,...(plan.receipt?.preparation_kind==="yt0"?yt0ArchivePackage(row):{}),[receiptKey]:{...plan.receipt,state}} };
}

function verify(entry, original, plan, state, receiptKey=RECEIPT) {
  const row = entry?.row, receipt = row?.error_messages?.[receiptKey];
  if (!row || row.id !== original.id || row.airtable_record_id !== original.airtable_record_id
      || row.content_profile_id !== original.content_profile_id || row.platform !== original.platform
      || row.platform_output_type !== original.platform_output_type
      || row.output_status !== original.output_status || row.review_status !== original.review_status
      || row.publish_status !== original.publish_status || row.auto_publish_enabled !== true
      || row.publish_method !== "Automated" || row.do_not_publish !== false
      || row.asset_set_revision !== original.asset_set_revision || row.published_at || row.platform_post_url
      || !sameTime(row.scheduled_post_date, plan.scheduled_for)
      || !sameTime(row.studio_scheduled_at, plan.scheduled_for)
      || (row.platform==="YouTube" && !sameTime(row.youtube_scheduled_publish_at, plan.scheduled_for))
      || receipt?.state !== state || Object.entries(plan.receipt).some(([k,v])=>receipt[k]!==v)
      || Object.entries(original.error_messages).some(([k,v])=>k!==receiptKey && JSON.stringify(row.error_messages[k])!==JSON.stringify(v)))
    throw Error("overdue_mae_authoritative_readback_failed");
  if(plan.receipt?.preparation_kind==="yt0"&&(row.youtube_stage!==original.youtube_stage||row.output_title!==original.output_title||row.output_caption!==original.output_caption||
    row.final_file_url!==original.final_file_url||row.publish_asset_url!==original.publish_asset_url||row.studio_preview_url!==original.studio_preview_url||
    Object.entries(yt0ArchivePackage(original)).some(([k,v])=>row.error_messages[k]!==v)))throw Error("overdue_mae_yt0_package_readback_failed");
  return row;
}

/** Bounded single-output operation. No provider calls or approval/hold changes.
 * Uses both the Factory profile claim and shared output lease, then the existing
 * atomic reservation lane. An ambiguous schedule write leaves a pending receipt
 * and the reservation quarantined, never a second publish authorization.
 */
export async function recoverAuditedOverdueMae(env, id, {horizonDays, now=Date.now, outageUnattempted=false,historicalBacklog=false} = {}, deps = {}) {
  const receiptKey=historicalBacklog===true?HISTORICAL_RECEIPT:outageUnattempted===true?OUTAGE_MAE_RECEIPT:RECEIPT;
  const bodyCasEnabled=outageUnattempted===true&&env.STUDIO_3159_MAE_BODY_CAS_DISABLED!=="true";
  if (!RECORD_ID.test(id) || id === STORY_2915_ID) return skip(id,"invalid_or_special_generation_record");
  if (!Number.isInteger(horizonDays) || horizonDays < 1 || horizonDays > 90) return skip(id,"verified_schedule_horizon_required");
  const read = deps.read || (async()=> (await factorySupabaseReservationRows(env,[id])).get(id));
  const rest = deps.rest || ((query,options)=>supabaseRest(env,query,options));
  const bucket = env.STUDIO_MEDIA;
  const claim = deps.claim || ((profile,owner,at)=>factoryBatchLock(bucket,profile,owner,at));
  const release = deps.release || ((profile,owner)=>factoryBatchUnlock(bucket,profile,owner));
  const lock = deps.lock || ((fn)=>withOutputApprovalLock(bucket,id,fn,{owner:"overdue-mae-"+crypto.randomUUID()}));
  const enabled = deps.enabled || ((profile,platform)=>scheduleReservationLaneEnabled(env,profile,platform));
  const atomic = deps.atomic || ((args,callbacks)=>runAtomicScheduleTransaction(env,args,callbacks,{maxWaitMs:2000}));
  const before = await read();
  const checkHistorical=entry=>generalizedHistoricalEvidence(entry,now());
  const exactHistorical=(left,right)=>historicalSame(
    Object.fromEntries(HISTORICAL_CAS_KEYS.map(k=>[k,left?.[k]])),
    Object.fromEntries(HISTORICAL_CAS_KEYS.map(k=>[k,right?.[k]])));
  const writeSchedule=(row,patch,opts)=>historicalBacklog?
    writeHistoricalMaeSchedule(rest,row,patch,opts):writeExactMaeSchedule(rest,row,patch,opts);
  if(historicalBacklog){
    const evidence=checkHistorical(before);if(!evidence.ok)return skip(id,evidence.reason);
    const selector=historicalMaeSelectorPreflight(before,now());
    if(!selector.ok)return skip(id,selector.reason);
  }
  const preventive=historicalBacklog&&isPreDueQualification(before?.row?.error_messages?.[HISTORICAL_PROOF]);
  if(preventive&&env.STUDIO_3159_PREDUE_CORRECTION_DISABLED==="true")return skip(id,"predue_correction_disabled");
  const bodyCas=bodyCasEnabled&&outageMaeBodyCasSupported(before?.row);
  if (!before?.row || !RECORD_ID.test(before.profileId) || !before.profileUuid ||
      !enabled(before.profileId,before.row.platform)) return skip(id,"overdue_mae_atomic_lane_unavailable");
  if(historicalEvidencePresent(before)){
    const evidence=historicalEvidence(before,now());if(!evidence.ok)return skip(id,evidence.reason);
    const selector=outageMaeSelectorPreflight(before.row,{bodyCas:false});if(!selector.ok)return skip(id,selector.reason);
  }
  if(outageUnattempted===true){
    const evidence=outageUnattemptedEvidence(before,now());if(!evidence.ok)return skip(id,evidence.reason);
    const selector=outageMaeSelectorPreflight(before.row,{bodyCas});if(!selector.ok)return skip(id,selector.reason);
  }
  const owner = "overdue-mae-"+crypto.randomUUID();
  if (!await claim(before.profileId,owner,now())) return skip(id,"overdue_mae_factory_profile_busy");
  try {
    return await lock(async()=>{
      const current = await read();
      const row = current?.row;
      if (!row || current.profileId !== before.profileId || current.profileUuid !== before.profileUuid
          || row.platform !== before.row.platform || row.publish_method !== "Automated"
          || (row.error_messages?.[RECEIPT] || row.error_messages?.[OUTAGE_MAE_RECEIPT] || row.error_messages?.[HISTORICAL_RECEIPT]) || row.platform_publish_response && Object.keys(row.platform_publish_response).length)
        return skip(id,"overdue_mae_original_state_changed");
      if(historicalEvidencePresent(before)){
        const evidence=historicalEvidence(current,now());if(!evidence.ok)return skip(id,evidence.reason);
        const selector=outageMaeSelectorPreflight(row,{bodyCas:false});if(!selector.ok)return skip(id,selector.reason);
      }
      if(outageUnattempted===true){
        const evidence=outageUnattemptedEvidence(current,now());if(!evidence.ok)return skip(id,evidence.reason);
        const selector=outageMaeSelectorPreflight(row,{bodyCas});if(!selector.ok)return skip(id,selector.reason);
      }
      if(historicalBacklog&&(!checkHistorical(current).ok||!exactHistorical(row,before.row)))
        return skip(id,"historical_state_changed_before_lane");
      const fenceKey = "studio/state/initial-publish-fence/v1/"+id+".json";
      if (await (deps.fenceExists || (key=>bucket.get(key)))(fenceKey))
        return skip(id,"prior_fenced_dispatch_requires_provider_reconciliation");
      let priorReservation=null;
      if(preventive){
        const status=await (deps.readLane||((args)=>readScheduleReservationLane(env,args)))({content_profile_id:current.profileId,platform:row.platform});
        const candidate=preduePriorReservation(current,status);
        if(!candidate.ok)return skip(id,candidate.reason);
        priorReservation=candidate.prior;
      }
      let planned = null, original = null;
      const result = await atomic({
        content_profile_id:current.profileId, platform:row.platform,
        output_type:row.platform_output_type, platform_output_record_id:id,
        content_item_id:row.content_item_airtable_id || null,
        ...(preventive?{predue_prior_reservation:priorReservation}:{}),
        owner_operation_id:historicalBacklog?(preventive?"predue-mae-3159:":"historical-mae-3096:")+id+":"+String(row.scheduled_post_date):(outageUnattempted===true?"outage-mae-3159:":"overdue-mae-3096:")+id+":"+String(row.scheduled_post_date),
      },{
        legacy:async()=>{throw Error("overdue_mae_atomic_lane_required");},
        plan:async({occupied_reservations=[],token,reservation_id,fencing_generation,predue_prior_verified})=>{
          if(preventive&&predue_prior_verified!==true)throw Error("predue_prior_reservation_not_verified_under_lane");
          const entry = await read();
          original = entry?.row;
          if (!original || original.id !== row.id || original.updated_at !== row.updated_at
              || entry.profileId!==current.profileId || entry.profileUuid!==current.profileUuid
              || original.platform_publish_response && Object.keys(original.platform_publish_response).length)
            throw Error("overdue_mae_source_changed_under_lane");
          if(historicalBacklog&&(!checkHistorical(entry).ok||!exactHistorical(original,row)))
            throw Error("overdue_mae_historical_state_changed_under_lane");
          if(historicalEvidencePresent(before)){
            if(!historicalEvidence(entry,now()).ok||!outageMaeSelectorPreflight(original,{bodyCas:false}).ok)
              throw Error("overdue_mae_archive_evidence_changed_under_lane");
            if(original.error_messages?.[EXPLICIT_GALLERY_HOLD_EVIDENCE]&&!await verifyExplicitGalleryPackage(entry,rest))throw Error("overdue_mae_gallery_package_changed_under_lane");
          }
          if(outageUnattempted===true){
            const selector=outageMaeSelectorPreflight(original,{bodyCas});
            if(!selector.ok)throw Error("overdue_mae_selector_changed_under_lane");
          }
          const at = now(), occupied=[], lane=[];
          const laneKey = maeScheduleLaneKey(original.platform,original.platform_output_type);
          let complete=false;
          const occupiedKeys=new Set();
          for(let offset=0;offset<3000;offset+=500){
            const query="platform_outputs?content_profile_id=eq."+encodeURIComponent(entry.profileUuid)
              +"&platform=eq."+encodeURIComponent(original.platform)
              +"&scheduled_post_date=gte."+encodeURIComponent(new Date(at-MAE_SCHEDULE_GAP_MS).toISOString())
              +"&scheduled_post_date=lt."+encodeURIComponent(new Date(at+(horizonDays+2)*86400000).toISOString())
              +"&select=airtable_record_id,platform_output_type,scheduled_post_date"
              +"&order=scheduled_post_date.asc,airtable_record_id.asc&limit=500&offset="+offset;
            const rows=await rest(query);
            if(!Array.isArray(rows)||rows.length>500)throw Error("overdue_mae_occupancy_unavailable");
            for(const other of rows){
              if(other.airtable_record_id===id)continue;
              const t=ms(other.scheduled_post_date);
              if(!Number.isFinite(t))throw Error("overdue_mae_invalid_occupancy");
              occupiedKeys.add(other.airtable_record_id+"::"+t);
              occupied.push(t);
              if(maeScheduleLaneKey(original.platform,other.platform_output_type)===laneKey)lane.push(t);
            }
            if(rows.length<500){complete=true;break;}
          }
          if(preventive&&(!Array.isArray(occupied_reservations)||occupied_reservations.some(x=>x.platform_output_record_id===id)))
            throw Error("overdue_mae_predue_existing_reservation");
          for(const other of occupied_reservations){
            if(other.platform_output_record_id===id)continue;
            const t=ms(other.scheduled_iso);
            if(!Number.isFinite(t))throw Error("overdue_mae_invalid_durable_occupancy");
            // The same canonical output and same durable slot are one post, not two.
            // A differing timestamp remains an independent blocker.
            const key=other.platform_output_record_id+"::"+t;
            if(occupiedKeys.has(key))continue;
            occupiedKeys.add(key);occupied.push(t);
            if(maeScheduleLaneKey(original.platform,other.output_type)===laneKey)lane.push(t);
          }
          const companionId=historicalBacklog?historicalCompanionMainId(original):null;
          let companionMain=null,planHorizon=horizonDays;
          if(companionId){
            const matching=await rest("platform_outputs?airtable_record_id=eq."+encodeURIComponent(companionId)+"&select=airtable_record_id,platform,platform_output_type,content_item_airtable_id,content_profile_id,published_at,platform_post_url,publish_status,review_status,output_status,do_not_publish,auto_publish_enabled,publish_hold_reason,scheduled_post_date,studio_scheduled_at&limit=2");
            if(!Array.isArray(matching)||matching.length!==1)throw Error("overdue_mae_companion_main_unverified");
            companionMain=matching[0];
            const floor=historicalCompanionFloor(original,companionMain,at);
            if(!floor.ok)throw Error(floor.reason);
            planHorizon=historicalCompanionPlanHorizon(original,horizonDays,floor.minimumMs,at);
          }
          if(planHorizon>horizonDays){
            for(let offset=0;offset<3000;offset+=500){
              const query="platform_outputs?content_profile_id=eq."+encodeURIComponent(entry.profileUuid)
                +"&platform=eq."+encodeURIComponent(original.platform)
                +"&scheduled_post_date=gte."+encodeURIComponent(new Date(at+horizonDays*86400000).toISOString())
                +"&scheduled_post_date=lt."+encodeURIComponent(new Date(at+(planHorizon+2)*86400000).toISOString())
                +"&select=airtable_record_id,platform_output_type,scheduled_post_date"
                +"&order=scheduled_post_date.asc,airtable_record_id.asc&limit=500&offset="+offset;
              const rows=await rest(query);
              if(!Array.isArray(rows)||rows.length>500)throw Error("overdue_mae_occupancy_unavailable");
              for(const other of rows){
                if(other.airtable_record_id===id)continue;
                const t=ms(other.scheduled_post_date);
                if(!Number.isFinite(t))throw Error("overdue_mae_invalid_occupancy");
                const key=other.airtable_record_id+"::"+t;
                if(occupiedKeys.has(key))continue;
                occupiedKeys.add(key);occupied.push(t);
                if(maeScheduleLaneKey(original.platform,other.platform_output_type)===laneKey)lane.push(t);
              }
              if(rows.length<500)break;
            }
          }
          const planningContext={nowMs:at,timeZone:maeNormalizeTimeZone(entry.profileTimeZone),horizonDays:planHorizon,laneOccupiedMs:lane,platformOccupiedMs:occupied,occupancyComplete:complete,priorReservationVerified:preventive&&priorReservation!==null&&predue_prior_verified===true,companionMain};
          planned=historicalBacklog?planHistoricalMae(entry,planningContext):outageUnattempted===true?planOutageUnattemptedMaeReschedule(entry,planningContext):planAuditedEarlyHoldMaeReschedule(entry.record,planningContext);
          if(!planned.ok)throw Error(planned.reason);
          // Bind pending and committed evidence to the same durable operation.
          // Missing identity is a pre-write failure; never infer it from a date.
          if(!reservation_id||!Number.isSafeInteger(fencing_generation)||fencing_generation<1||
             token?.platform_output_record_id!==id||!token.owner_operation_id)
            throw Error("overdue_mae_reservation_identity_required");
          planned.receipt={...planned.receipt,reservation_id,fencing_generation,
            owner_operation_id:token.owner_operation_id};
          return {action:"move",previousIso:original.scheduled_post_date,selectedIso:planned.scheduled_for};
        },
        write:async(_plan,{signal})=>{
          if(await (deps.fenceExists || (key=>bucket.get(key)))(fenceKey))throw Error("overdue_mae_provider_fence_appeared");
          const rows=await writeSchedule(original,
            overdueMaeSchedulePatch(original,planned,"pending_commit",now(),receiptKey),{signal,bodyCas});
          if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==original.id)throw Error("overdue_mae_schedule_cas_not_verified");
          return rows[0];
        },
        verify:async()=>verify(await read(),original,planned,"pending_commit",receiptKey).scheduled_post_date,
      });
      // Never finalize an unobserved, previously committed operation here:
      // an ambiguous earlier transaction requires explicit reconciliation.
      if (!result?.atomic_schedule || result.already_committed || !planned || !original || !result.commit ||
          result.reservation_id!==planned.receipt.reservation_id ||
          result.fencing_generation!==planned.receipt.fencing_generation)
        throw Error("overdue_mae_reservation_commit_unverified");
      const pending = verify(await read(),original,planned,"pending_commit",receiptKey);
      if(historicalBacklog){
        const entry=await read(),lane=await (deps.readLane||((args)=>readScheduleReservationLane(env,args)))({
          content_profile_id:current.profileId,platform:row.platform});
        if(!historicalLedgerMatches(entry,lane,planned.receipt))
          throw Error("overdue_mae_historical_durable_commit_unverified");
      }
      if(historicalBacklog&&(historicalReleasedStoryRetry(pending)||historicalLegacyFbSentinel(pending,current.profileId))&&
         (ms(pending.scheduled_post_date)<=now()+30*60000||await (deps.fenceExists||(key=>bucket.get(key)))(fenceKey)))
        throw Error("overdue_mae_released_story_finalization_blocked");
      const updated = await writeSchedule(pending,
        overdueMaeSchedulePatch(pending,planned,"committed",now(),receiptKey),{bodyCas});
      if(!Array.isArray(updated)||updated.length!==1||updated[0].id!==pending.id)throw Error("overdue_mae_commit_receipt_cas_not_verified");
      const finalized=verify(await read(),original,planned,"committed",receiptKey);
      if(historicalBacklog&&historicalReleasedStoryRetry(original)&&finalized.publish_retry_eligible!==true)
        throw Error("overdue_mae_released_story_retry_not_restored");
      if(historicalBacklog&&historicalLegacyFbSentinel(original,current.profileId)&&finalized.publish_next_retry_at!==null)
        throw Error("overdue_mae_legacy_fb_sentinel_not_cleared");
      if(historicalBacklog&&!generalizedHistoricalEvidence(await read(),now(),{committed:true}).ok)
        throw Error("overdue_mae_historical_final_readback_failed");
      return {id,rescheduled:true,scheduled_for:planned.scheduled_for};
    });
  } finally { await release(before.profileId,owner); }
}


// Finish only a proven durable commit. This never reserves another slot or
// retries an ambiguous write. Canonical row, immutable history and ledger agree.
export async function finalizeHistoricalPendingMae(env,id,{now=Date.now}={},deps={}){
 const bucket=env.STUDIO_MEDIA,read=deps.read||(async()=>(await factorySupabaseReservationRows(env,[id])).get(id));
 const rest=deps.rest||((q,o)=>supabaseRest(env,q,o));
 const lane=deps.readLane||(args=>readScheduleReservationLane(env,args));
 const claim=deps.claim||((p,o)=>factoryBatchLock(bucket,p,o,now()));
 const release=deps.release||((p,o)=>factoryBatchUnlock(bucket,p,o));
 const lock=deps.lock||(fn=>withOutputApprovalLock(bucket,id,fn));
 const before=await read(),owner="historical-mae-finalize-"+crypto.randomUUID();
 if(!RECORD_ID.test(id)||!before?.profileId)return skip(id,"historical_pending_identity_required");
 if(!await claim(before.profileId,owner))return skip(id,"overdue_mae_factory_profile_busy");
 try{return await lock(async()=>{
   const entry=await read(),r=entry?.row,receipt=r?.error_messages?.[HISTORICAL_RECEIPT];
   if(receipt?.state!=="pending_commit")return skip(id,"historical_pending_receipt_required");
   const releasedStory=historicalReleasedStoryRetry(r),legacyFbSentinel=historicalLegacyFbSentinel(r,entry.profileId);
   if((releasedStory||legacyFbSentinel)&&ms(r.scheduled_post_date)<=now()+30*60000)return skip(id,"released_story_future_slot_required");
   const proposed={...receipt,state:"committed"},check={...entry,row:{...r,...(releasedStory?{publish_retry_eligible:true}:{}),...(legacyFbSentinel?{publish_next_retry_at:null}:{}),error_messages:{...r.error_messages,[HISTORICAL_RECEIPT]:proposed}}};
   const ledger=await lane({content_profile_id:entry.profileId,platform:r.platform});
   if(!generalizedHistoricalEvidence(check,now(),{committed:true}).ok||!historicalLedgerMatches(entry,ledger,receipt)||
      await (deps.fenceExists||(key=>bucket.get(key)))("studio/state/initial-publish-fence/v1/"+id+".json"))
     return skip(id,"historical_pending_requires_reconciliation");
   const latest=await read();
   if(!historicalSame(latest?.row,r))return skip(id,"historical_pending_state_changed");
   const rows=await writeHistoricalMaeSchedule(rest,r,{scheduled_post_date:r.scheduled_post_date,
     studio_scheduled_at:r.studio_scheduled_at,youtube_scheduled_publish_at:r.youtube_scheduled_publish_at,
     updated_at:new Date(now()).toISOString(),error_messages:{...r.error_messages,[HISTORICAL_RECEIPT]:proposed}});
   if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==r.id)throw Error("overdue_mae_historical_pending_cas_unverified");
   const after=await read(),afterLane=await lane({content_profile_id:entry.profileId,platform:r.platform});
   if((releasedStory&&after?.row?.publish_retry_eligible!==true)||(legacyFbSentinel&&after?.row?.publish_next_retry_at!==null)||!generalizedHistoricalEvidence(after,now(),{committed:true}).ok||!historicalLedgerMatches(after,afterLane,proposed))
     throw Error("overdue_mae_historical_pending_readback_failed");
   return {id,rescheduled:true,receipt_finalized:true,scheduled_for:r.scheduled_post_date};
 });}finally{await release(before.profileId,owner);}
}

// Read-only classification before consuming the scarce recovery tick or checked
// marker. The atomic transaction remains the only authority to acquire a lane.
export function outageMaeLaneObservation(entry, status, historical=false) {
  if (!status || status.ok!==true || status.bypass===true || status.schema!=="studio.schedule-reservation-lane.1")
    return {reason:"reservation_status_unavailable"};
  const lane=status.lane;
  if (lane && (lane.content_profile_id!==entry.profileId || lane.platform!==String(entry.row.platform).toLowerCase()))
    return {reason:"reservation_lane_identity_mismatch"};
  const lock=status.lock, active=status.active_reservation;
  const op=(historical==="generalized"?(isPreDueQualification(entry.row.error_messages?.[HISTORICAL_PROOF])?"predue-mae-3159:":"historical-mae-3096:"):historical?"overdue-mae-3096:":"outage-mae-3159:")+entry.row.airtable_record_id+":"+String(entry.row.scheduled_post_date);
  const exact=scheduleReservationId(entry.row.airtable_record_id,op);
  const recent=(status.recent_reservations||[]).some(r=>r.reservation_id===exact);
  const observation={
    lane_state:typeof lock?.state==="string"?lock.state:"Unoccupied",
    generation:Number.isSafeInteger(status.generation)?status.generation:0,
    exact_active:active?.reservation_id===exact,
    exact_committed:recent,
    quarantined:Boolean(status.quarantine)||lock?.state==="Recovery Required"||
      (lock?.state==="Verifying"&&lock?.lease_expired===true),
  };
  if (observation.quarantined) return {...observation,reason:"reservation_lane_quarantined"};
  if (recent) return {...observation,reason:"exact_reservation_already_committed"};
  if (lock?.owner_operation_id && lock.lease_expired!==true)
    return {...observation,reason:"reservation_lane_busy"};
  return {...observation,reason:"reservation_lane_available"};
}

// Only an exact, unchanged #3159 missed-slot transaction may be observed as
// not committed. The durable authority itself requires two stable observations
// after the ambiguity settle window. No schedule write or provider call here.
export function outageMaeNotCommittedProbe(entry,status,nowMs,{historicalBacklog=false}={}) {
  // Only the generalized historical path with unchanged qualification, all
  // original clocks (including legacy null mirrors, preserved exactly across
  // reads) and no pending receipt may use this recovery observation. A modern
  // successful commit writes both clocks and the receipt atomically.
  const evidence=historicalBacklog?generalizedHistoricalEvidence(entry,nowMs):outageUnattemptedEvidence(entry,nowMs);
  if(!evidence.ok)return {ok:false,reason:evidence.reason};
  const r=entry.row,lock=status?.lock,a=status?.active_reservation,q=status?.quarantine;
  const original=historicalBacklog?ms(evidence.proof.original_scheduled_at):evidence.original;
  if(historicalBacklog&&((r.studio_scheduled_at!=null&&!sameTime(r.studio_scheduled_at,r.scheduled_post_date))||
     (r.platform==="YouTube"&&r.youtube_scheduled_publish_at!=null&&!sameTime(r.youtube_scheduled_publish_at,r.scheduled_post_date))||
     (status?.recent_reservations||[]).some(x=>x.platform_output_record_id===r.airtable_record_id)))
    return {ok:false,reason:"historical_quarantine_original_clocks_or_ledger_changed"};
  const suffix=r.airtable_record_id+":"+String(r.scheduled_post_date),recoverySuffix=r.airtable_record_id+":"+new Date(original).toISOString();
  const families=historicalBacklog?
    [{originalOp:(isPreDueQualification(evidence.proof)?"predue-mae-3159:":"historical-mae-3096:")+suffix,
      recoveryId:(isPreDueQualification(evidence.proof)?"predue-mae-reconcile-3159:":"historical-mae-reconcile-3096:")+recoverySuffix},
     // Qualification may land after an exact outage transaction entered the
     // ambiguous-commit fence. Keep that original reservation identity and
     // reconcile it before the qualified historical lane attempts a new slot.
     ...(!isPreDueQualification(evidence.proof)?[{originalOp:"outage-mae-3159:"+suffix,
       recoveryId:"outage-mae-reconcile-3159:"+recoverySuffix}]:[])]:
    [{originalOp:"outage-mae-3159:"+suffix,recoveryId:"outage-mae-reconcile-3159:"+recoverySuffix}];
  const observed=families.map(x=>({...x,reservationId:scheduleReservationId(r.airtable_record_id,x.originalOp)})).find(x=>
    lock?.reservation_id===x.reservationId&&a?.reservation_id===x.reservationId&&q?.reservation_id===x.reservationId&&
    [x.originalOp,x.recoveryId].includes(lock?.owner_operation_id));
  const g=lock?.fencing_generation;
  if(status?.ok!==true||status.bypass||status.schema!=="studio.schedule-reservation-lane.1"||
     status.lane?.content_profile_id!==entry.profileId||status.lane?.platform!==r.platform.toLowerCase()||
     lock?.state!=="Recovery Required"||a?.state!=="Recovery Required"||!q||
     !Number.isSafeInteger(g)||g<=0||a.fencing_generation!==g||q.fencing_generation!==g||
     !observed||
     lock.platform_output_record_id!==r.airtable_record_id||a.platform_output_record_id!==r.airtable_record_id||
     a.content_profile_id!==entry.profileId||a.platform!==r.platform.toLowerCase()||
     a.output_type!==r.platform_output_type||a.content_item_id!==r.content_item_airtable_id||
     a.action!=="move"||a.committed!==false||lock.external_commit_possible!==true||
     !sameTime(a.previous_iso,r.scheduled_post_date)||!Number.isFinite(ms(a.selected_iso))||
     sameTime(a.selected_iso,a.previous_iso)||!Number.isFinite(ms(a.commit_started_timestamp))||
     nowMs-ms(a.commit_started_timestamp)<SCHEDULE_RESERVATION_AMBIGUOUS_SETTLE_MS||
     (lock.owner_operation_id!==observed.recoveryId&&lock.lease_expired!==true))
    return {ok:false,reason:"exact_quarantine_evidence_unverified"};
  return {ok:true,args:{content_profile_id:entry.profileId,platform:r.platform,
    recovery_operation_id:observed.recoveryId,observation:"not_committed",
    authoritative_iso:new Date(original).toISOString(),
    expected_reservation_id:observed.reservationId,expected_fencing_generation:g,
    expected_platform_output_record_id:r.airtable_record_id}};
}

export async function reconcileOutageMaeQuarantine(env,id,{now=Date.now,historicalBacklog=false}={},deps={}) {
  if(historicalBacklog&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED!=="true")return {status:"reconciliation_deferred",reason:"historical_recovery_disabled"};
  const probeOptions={historicalBacklog};
  const sameHistoricalRow=(a,b)=>!historicalBacklog||HISTORICAL_CAS_KEYS.every(k=>Object.hasOwn(a.row,k)&&Object.hasOwn(b.row,k)&&historicalSame(a.row[k],b.row[k]));
  const bucket=env.STUDIO_MEDIA;
  const read=deps.read|| (async()=> (await factorySupabaseReservationRows(env,[id])).get(id));
  const readLane=deps.readLane||(args=>readScheduleReservationLane(env,args));
  const reconcile=deps.reconcile||(args=>reconcileScheduleReservation(env,args));
  const claim=deps.claim||((profile,owner,at)=>factoryBatchLock(bucket,profile,owner,at));
  const release=deps.release||((profile,owner)=>factoryBatchUnlock(bucket,profile,owner));
  const lock=deps.lock||(fn=>withOutputApprovalLock(bucket,id,fn,{owner:"outage-mae-reconcile-"+crypto.randomUUID()}));
  const fenceExists=deps.fenceExists||(key=>bucket.get(key));
  const before=await read();
  if(!RECORD_ID.test(id)||before?.row?.airtable_record_id!==id||!RECORD_ID.test(before.profileId))
    return {status:"reconciliation_deferred",reason:"canonical_output_identity_required"};
  const owner="outage-mae-reconcile-"+crypto.randomUUID();
  if(!await claim(before.profileId,owner,now()))return {status:"reconciliation_deferred",reason:"overdue_mae_factory_profile_busy"};
  try{return await lock(async()=>{
    const entry=await read();
    if(!entry||entry.profileId!==before.profileId||entry.row.id!==before.row.id||
       entry.row.updated_at!==before.row.updated_at||!sameHistoricalRow(entry,before))
      return {status:"reconciliation_deferred",reason:"overdue_mae_original_state_changed"};
    const status=await readLane({content_profile_id:entry.profileId,platform:entry.row.platform});
    const probe=outageMaeNotCommittedProbe(entry,status,now(),probeOptions);
    if(!probe.ok)return {status:"reconciliation_deferred",reason:probe.reason};
    const fence="studio/state/initial-publish-fence/v1/"+id+".json";
    if(await fenceExists(fence))return {status:"reconciliation_deferred",reason:"prior_fenced_dispatch_requires_provider_reconciliation"};
    // Re-read the canonical row immediately before fencing the reservation.
    const latest=await read();
    if(!latest||latest.profileId!==entry.profileId||latest.row.id!==entry.row.id||
      latest.row.updated_at!==entry.row.updated_at||
      JSON.stringify(latest.row.error_messages)!==JSON.stringify(entry.row.error_messages)||
      !sameHistoricalRow(latest,entry)||!outageMaeNotCommittedProbe(latest,status,now(),probeOptions).ok||await fenceExists(fence))
      return {status:"reconciliation_deferred",reason:"overdue_mae_original_state_changed"};
    let result;
    try{result=await reconcile(probe.args);}
    catch(error){
      if(error?.code==="recovery_still_ambiguous")return {status:"reconciliation_probe_recorded",reason:"awaiting_second_stable_observation"};
      return {status:"reconciliation_deferred",reason:"exact_reservation_reconciliation_unverified"};
    }
    const readback=await readLane({content_profile_id:entry.profileId,platform:entry.row.platform});
    const after=await read();
    if(result?.reconciled!==true||result.committed!==false||
       result.reservation?.reservation_id!==probe.args.expected_reservation_id||
       readback?.ok!==true||readback.quarantine||readback.lock?.owner_operation_id||
       !after||after.row.id!==entry.row.id||after.row.updated_at!==entry.row.updated_at||
       !sameHistoricalRow(after,entry)||!(historicalBacklog?generalizedHistoricalEvidence(after,now()):outageUnattemptedEvidence(after,now())).ok)
      return {status:"reconciliation_deferred",reason:"exact_reservation_reconciliation_unverified"};
    return {status:"reservation_reconciled_not_committed",reason:"two_stable_canonical_observations"};
  });}finally{await release(before.profileId,owner);}
}

// Up to two sequential distinct-lane reservations per five-minute window, no provider calls. The exact
// original authenticated approval is retained; pending commits are never replayed.
// An unused expired preventive proof must not strand an output outside both
// normal eligibility and the rolling historical qualification process.
// Archive it only under the existing leases, exact CAS, and no ledger/fence.
export function unusedExpiredPreDueQualification(entry,at){
 const r=entry?.row,p=r?.error_messages?.[HISTORICAL_PROOF],checked=ms(p?.checked_at);
 if(!Number.isFinite(checked)||checked>at||!historicalSafety(entry,at).ok||
    !generalizedHistoricalEvidence(entry,checked).ok||r.error_messages[HISTORICAL_RECEIPT])return false;
 if(isPreDueQualification(p))return at-checked>24*3600000||ms(r.scheduled_post_date)<=at-20*60000;
 // Reuse the immutable archive owner for stale historical proofs, not receipts.
 // Exact original slot, unchanged history and media, and a fresh no-fence/lane
 // check remain mandatory. The next rolling run must fully decode again.
 return at-checked>24*3600000&&ms(r.scheduled_post_date)<=at-20*60000&&
   [null,undefined,"rolling_canonical_overdue"].includes(p.scope_source)&&
   (r.studio_scheduled_at==null||ms(r.studio_scheduled_at)===ms(r.scheduled_post_date));
}
// Selection-only guard: avoid consuming the immutable tick on an expired proof
// already known to have a reservation/fence. The existing locked CAS rechecks
// all of these conditions independently; this helper never authorizes a write.
export function expiredPreDueLaneClear(entry,status,fenced){
 const row=entry?.row;
 return !!row&&status?.ok===true&&!status.bypass&&!status.quarantine&&!status.lock?.owner_operation_id&&
   status.lane?.content_profile_id===entry.profileId&&status.lane?.platform===row.platform.toLowerCase()&&
   status.active_reservation?.platform_output_record_id!==row.airtable_record_id&&Array.isArray(status.recent_reservations)&&
   !status.recent_reservations.some(x=>x.platform_output_record_id===row.airtable_record_id)&&fenced===false;
}
export async function archiveUnusedPreDueQualification(env,id,{now=Date.now}={},deps={}){
 const bucket=env.STUDIO_MEDIA,read=deps.read||(async()=>(await factorySupabaseReservationRows(env,[id])).get(id));
 const rest=deps.rest||((q,o)=>supabaseRest(env,q,o));
 const claim=deps.claim||((p,o,at)=>factoryBatchLock(bucket,p,o,at));
 const release=deps.release||((p,o)=>factoryBatchUnlock(bucket,p,o));
 const lock=deps.lock||(fn=>withOutputApprovalLock(bucket,id,fn));
 const lane=deps.readLane||(args=>readScheduleReservationLane(env,args));
 const fence=deps.fenceExists||(key=>bucket.get(key));
 const before=await read(),owner="predue-expired-"+crypto.randomUUID();
 if(!RECORD_ID.test(id)||before?.row?.airtable_record_id!==id||!unusedExpiredPreDueQualification(before,now()))
   return skip(id,"predue_expired_proof_not_exact");
 if(!await claim(before.profileId,owner,now()))return skip(id,"overdue_mae_factory_profile_busy");
 try{return await lock(async()=>{
  const e=await read(),row=e?.row;
  if(!unusedExpiredPreDueQualification(e,now())||!historicalSame(row,before.row))return skip(id,"predue_expired_revision_changed");
  const status=await lane({content_profile_id:e.profileId,platform:row.platform});
  if(status?.ok!==true||status.bypass||status.quarantine||status.lock?.owner_operation_id||
     status.lane?.content_profile_id!==e.profileId||status.lane?.platform!==row.platform.toLowerCase()||
     status.active_reservation?.platform_output_record_id===id||!Array.isArray(status.recent_reservations)||
     status.recent_reservations.some(x=>x.platform_output_record_id===id)||
     await fence("studio/state/initial-publish-fence/v1/"+id+".json"))
    return skip(id,"predue_expired_provider_or_ledger_unverified");
  if(HISTORICAL_CAS_KEYS.some(k=>!Object.hasOwn(row,k)))return skip(id,"predue_expired_projection_incomplete");
  const result=await rest("rpc/studio_3159_archive_unused_predue_qualification",{method:"POST",
    body:{p_expected:Object.fromEntries(HISTORICAL_CAS_KEYS.map(k=>[k,row[k]]))},headers:{Prefer:"return=representation"}});
  if(!Array.isArray(result)||result.length!==1||result[0].id!==row.id)throw Error("overdue_mae_predue_archive_unconfirmed");
  const after=(await read())?.row;
  const expected={...row,error_messages:row.error_messages[HISTORICAL_PROOF].original_history};
  for(const k of HISTORICAL_CAS_KEYS)if(k!=="updated_at"&&!historicalSame(after?.[k],expected[k]))throw Error("overdue_mae_predue_archive_readback_failed");
  return {id,status:"expired_qualification_archived",output:row.output_number,schedule_writes:0,provider_writes:0};
 });}finally{await release(before.profileId,owner);}
}
// Only one immutable tick owner; each archive repeats exact row/lease/lane/fence
// checks and uses the existing archive CAS. Stop on any ambiguous mutation.
export function shouldDrainExpiredProofs(selected,expired,slot,at){
 if(!expired.length)return false;
 if(!selected.length)return true;
 return Number.isSafeInteger(slot)&&slot%2===0&&selected.every(x=>ms(x.entry?.row?.scheduled_post_date)>at);
}
export async function drainExpiredPreDueArchives(ids,{now=Date.now,healthy=()=>true,maxBatch=1,archive}){
 const outcomes=[],started=now();
 for(const id of [...new Set(ids)].slice(0,Math.min(8,maxBatch))){
  if(!healthy()||now()-started>=30000)break;
  try{outcomes.push(await archive(id));}
  catch(error){return {status:"transaction_unconfirmed_no_replay",archive_outcomes:outcomes,...outageMaeSafeFailure(error)};}
 }
 const archived_count=outcomes.filter(o=>o.status==="expired_qualification_archived").length;
 return {status:archived_count?"expired_qualification_archived":"deferred",archive_outcomes:outcomes,archived_count,schedule_writes:0,provider_writes:0};
}
// Independent profile locks are stronger than distinct platform lanes: the
// existing Factory profile claim is shared by all platforms in that profile.
// The opt-in wave never admits archive-special cases or duplicate profiles.
export const MAE_PROFILE_WAVE_RELEASE = Object.freeze({enabled:true,marker:"3159-mae-profile-wave-trial-on-v1"});
export function selectMaeProfileWave(batch,eligible,limit=4){
  if(!Array.isArray(batch)||!batch.length||!eligible(batch[0]))return [];
  const profiles=new Set(),ids=new Set(),wave=[];
  for(const candidate of batch){
    const profile=candidate?.entry?.profileId,id=candidate?.id;
    if(!RECORD_ID.test(profile||"")||!RECORD_ID.test(id||"")||profiles.has(profile)||ids.has(id)||!eligible(candidate))continue;
    profiles.add(profile);ids.add(id);wave.push(candidate);
    if(wave.length>=Math.min(4,Math.max(1,limit)))break;
  }
  return wave;
}
export async function runOutageMaeRebookCron(env,{horizonDays,profileWaveEnabled=env.STUDIO_3159_MAE_PROFILE_WAVE_ENABLED==="true",now=Date.now,rest=(q,o)=>supabaseRest(env,q,o),read=ids=>factorySupabaseReservationRows(env,ids),recover=(id,opts)=>recoverAuditedOverdueMae(env,id,opts),sourceOk=()=>studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env),laneEnabled=(profile,platform)=>scheduleReservationLaneEnabled(env,profile,platform),readLane=args=>readScheduleReservationLane(env,args),reconcileQuarantine=(id,opts)=>reconcileOutageMaeQuarantine(env,id,opts),healthy=()=>!supabaseCircuitOpen(now()),finalizePending=(id,opts)=>finalizeHistoricalPendingMae(env,id,opts),recoverChicagoGallery=(id,opts)=>recoverGalleryExpiredMae(env,id,opts),reconcileChicagoGallery=(id,opts,deps)=>reconcileChicagoGalleryQuarantine(env,id,opts,deps)}={}) {
  const maxBatch=env.STUDIO_3159_MAE_SINGLE_TRANSACTION==="true"?1:env.STUDIO_3096_MAE_BATCH_DISABLED==="true"?2:8;
  const scanLimit=120;
  const bodyCasFor=row=>env.STUDIO_3159_MAE_BODY_CAS_DISABLED!=="true"&&outageMaeBodyCasSupported(row);
  if(env.STUDIO_3159_OUTAGE_MAE_DISABLED==="true"||!sourceOk()||!env.STUDIO_MEDIA)return {status:"unavailable",reason:"canonical_source_required"};
  const at=now(),bucket=env.STUDIO_MEDIA,prefix="studio/state/3159-outage-mae/v1/";
  if(!Number.isFinite(at)||!Number.isInteger(horizonDays)||horizonDays<1||horizonDays>90)return {status:"unavailable",reason:"verified_schedule_context_required"};
  const upper=new Date(at-20*60000).toISOString();
  const query="platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&render_status=eq.Rendered&published_at=is.null&studio_scheduled_at=not.is.null&scheduled_post_date=gte."+encodeURIComponent(WINDOWS_OUTAGE_STARTED_AT)+"&scheduled_post_date=lte."+encodeURIComponent(upper)+"&platform_output_type=in.(Facebook%20Reel,Facebook%20Story,Instagram%20Reel,Instagram%20Story,YouTube%20Short,TikTok%20Video)&error_messages->SM_Factory_Supabase_Approval_Receipt=not.is.null&error_messages->"+OUTAGE_MAE_RECEIPT+"=is.null&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit="+scanLimit;
  // Pending future reservations need receipt finalization, not another rebook.
  if(env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"){
    const pending=await rest("platform_outputs?error_messages->"+HISTORICAL_RECEIPT+"->>state=eq.pending_commit&select=airtable_record_id&order=updated_at.asc&limit=20");
    if(!Array.isArray(pending))return {status:"unavailable",reason:"historical_pending_inventory_unavailable"};
    for(const target of pending){
      if(!RECORD_ID.test(target.airtable_record_id))continue;
      const entry=(await read([target.airtable_record_id])).get(target.airtable_record_id);
      const receipt=entry?.row?.error_messages?.[HISTORICAL_RECEIPT];
      if(!receipt||!historicalLedgerMatches(entry,await readLane({content_profile_id:entry.profileId,platform:entry.row.platform}),receipt))continue;
      const tick=Math.floor(at/300000),key=prefix+"tick/"+tick+".json";
      const result=await bucket.put(key,JSON.stringify({id:target.airtable_record_id,slot:tick}),{onlyIf:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"}});
      if(!result)return {status:"budget_used"};
      try{return await finalizePending(target.airtable_record_id,{now});}
      catch(error){return {status:"transaction_unconfirmed_no_replay",...outageMaeSafeFailure(error)};}
    }
  }
  const list=await rest(query);
  if(!Array.isArray(list)||list.length>scanLimit)return {status:"unavailable",reason:"inventory_unverified"};
  // A finite archived cohort shares this same immutable recovery tick. Read
  // only IDs, rotate a bounded window to avoid permanently blocked rows
  // monopolizing the first page, and never add another dispatch owner.
  let archived=[],archiveInventoryAvailable=true;
  if(env.STUDIO_3096_ARCHIVE_MAE_DISABLED!=="true"){
    const aq="platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&render_status=in.(Rendered,Native%20Photo%20Route)&published_at=is.null&scheduled_post_date=lte."+encodeURIComponent(upper)+"&or=(error_messages->"+ARCHIVED_HOLD_EVIDENCE+".not.is.null,error_messages->"+EXPLICIT_GALLERY_HOLD_EVIDENCE+".not.is.null,error_messages->"+EXPLICIT_STORY_HOLD_EVIDENCE+".not.is.null,error_messages->"+YT0_ARCHIVE_EVIDENCE+".not.is.null)&error_messages->"+RECEIPT+"=is.null&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=401";
    try{
      const found=await rest(aq);
      if(!Array.isArray(found)||found.length>400)throw Error("archive_inventory_unverified");
      const start=found.length?Math.floor(at/300000)*40%found.length:0;
      archived=found.slice(start).concat(found.slice(0,start)).slice(0,80);
    }catch{archiveInventoryAvailable=false;}
  }
  let qualified=[],preDue=[];
  if(env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"){
    const hq="platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&published_at=is.null&scheduled_post_date=lte."+encodeURIComponent(upper)+
      "&error_messages->"+HISTORICAL_PROOF+"=not.is.null&error_messages->"+HISTORICAL_RECEIPT+"=is.null&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=401";
    try{const found=await rest(hq);if(!Array.isArray(found)||found.length>400)throw Error("historical_inventory_unverified");
      const start=found.length?Math.floor(at/300000)*40%found.length:0;
      qualified=found.slice(start).concat(found.slice(0,start)).slice(0,80);
      if(env.STUDIO_3159_PREDUE_CORRECTION_DISABLED!=="true"){
        const pq="platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&published_at=is.null&scheduled_post_date=gt."+encodeURIComponent(new Date(at+10*60000).toISOString())+
          "&error_messages->"+HISTORICAL_PROOF+"->>scope_source=eq.predue_canonical_future&error_messages->"+HISTORICAL_RECEIPT+"=is.null&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=21";
        const candidates=await rest(pq.replace("limit=21","limit=81"));if(!Array.isArray(candidates)||candidates.length>81)throw Error("predue_inventory_unverified");
        // Exact row admission does not depend on inventory completeness. Keep a
        // near-deadline prefix plus rotating candidates so blocked rows cannot starve the lane.
        const bounded=candidates.slice(0,80), urgent=bounded.slice(0,10), remaining=bounded.slice(10);
        const cursor=remaining.length?Math.floor(at/300000)*10%remaining.length:0;
        preDue=urgent.concat(remaining.slice(cursor),remaining.slice(0,cursor)).slice(0,20);
      }
    }catch{archiveInventoryAvailable=false;}
  }
  const ids=[...new Set([...qualified,...list.slice(0,20),...preDue,...archived,...list].map(x=>x.airtable_record_id).filter(x=>RECORD_ID.test(x||"")))].slice(0,scanLimit);
  const generalizedFor=e=>env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&!!e?.row?.error_messages?.[HISTORICAL_PROOF];
  const evidenceFor=(entry,at)=>isPreDueQualification(entry?.row?.error_messages?.[HISTORICAL_PROOF])&&env.STUDIO_3159_PREDUE_CORRECTION_DISABLED==="true"?{ok:false,reason:"predue_correction_disabled"}:generalizedFor(entry)?generalizedHistoricalEvidence(entry,at):historicalEvidencePresent(entry)?historicalEvidence(entry,at):outageUnattemptedEvidence(entry,at);
  const historicalFor=e=>generalizedFor(e)||historicalEvidencePresent(e);
  const selectorFor=entry=>{
    if(generalizedFor(entry))return historicalMaeSelectorPreflight(entry,now());
    return outageMaeSelectorPreflight(entry.row,{bodyCas:!historicalFor(entry)&&bodyCasFor(entry.row)});
  };
  const claim=async(key,receipt)=>{
    const wrote=await bucket.put(key,JSON.stringify(receipt),{onlyIf:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"}});
    if(!wrote)return false;
    const found=await bucket.get(key);
    return !!found&&JSON.stringify(JSON.parse(await found.text()))===JSON.stringify(receipt);
  };
  // Owner-directed final Chicago galleries + companion Story: one tick owner.
  // Prioritize the two gallery lanes, then exact Story 9698, before ordinary
  // backlog. A deferred gallery must not burn the hourly marker or starve 9698.
  if(env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_GALLERY_EXPIRED_RECOVERY_DISABLED!=="true"&&healthy()){
    const candidates=[],reasons=[];
    const slot=Math.floor(at/300000),hour=Math.floor(at/3600000);
    const fence=id=>bucket.get("studio/state/initial-publish-fence/v1/"+id+".json");
    const exact=["recbzkRN1wyWoBjOn","recpycdsTXLBTD5s6"];
    const storyId="reckXdYRLQwD7TIRh";
    for(const id of exact){
      let reason="chicago_gallery_exact_read_unavailable";
      try{
        const entry=(await read([id])).get(id),g=galleryExpiredEntry(entry,at);
        if(!g.ok)reason=g.reason;
        else if(!laneEnabled(entry.profileId,entry.row.platform)||await fence(id))reason="chicago_gallery_lane_or_fence";
        else{
          const lane=await readLane({content_profile_id:entry.profileId,platform:entry.row.platform});
          const probe=chicagoGalleryQuarantineProbe(entry,lane,at);
          if(probe){candidates.push({id,g,probe});reason="chicago_gallery_reconciliation_selected";}
          else if(g.state==="pending_commit"&&ms(g.receipt.scheduled_for)>at+30*60000&&historicalLedgerMatches(entry,lane,g.receipt)){
            candidates.push({id,g});reason="chicago_gallery_finalize_selected";
          }else if(g.state==="bound"&&galleryExpiredLaneAvailable(entry,lane)&&!await bucket.get(prefix+"checked/"+id+"/"+hour+".json")){
            candidates.push({id,g});reason="chicago_gallery_booking_selected";
          }else reason="chicago_gallery_prior_or_lane_unavailable";
        }
      }catch{}
      reasons.push({output:id===exact[0]?11129:11130,reason});
    }
    let storyReason="chicago_story_not_selected",storyCandidate=null;
    try{
      const entry=(await read([storyId])).get(storyId);
      if(!entry?.row?.error_messages?.[HISTORICAL_PROOF])storyReason="chicago_story_qualification_missing";
      else if(entry.row.error_messages?.[HISTORICAL_RECEIPT])storyReason="chicago_story_receipt_present";
      else if(!laneEnabled(entry.profileId,entry.row.platform)||await fence(storyId))storyReason="chicago_story_lane_or_fence";
      else if(await bucket.get(prefix+"checked/"+storyId+"/"+hour+".json"))storyReason="chicago_story_checked_this_hour";
      else{
        const matching=await rest("platform_outputs?airtable_record_id=eq."+encodeURIComponent(historicalCompanionMainId(entry.row))+"&select=airtable_record_id,platform,platform_output_type,content_item_airtable_id,content_profile_id,published_at,platform_post_url,publish_status,review_status,output_status,do_not_publish,auto_publish_enabled,publish_hold_reason,scheduled_post_date,studio_scheduled_at&limit=2");
        const floor=historicalCompanionFloor(entry.row,Array.isArray(matching)&&matching.length===1?matching[0]:null,at);
        if(!floor.ok)storyReason=floor.reason;
        else if(floor.minimumMs>at+historicalCompanionPlanHorizon(entry.row,horizonDays,floor.minimumMs,at)*86400000)
          storyReason="historical_companion_outside_horizon";
        else{
          const lane=await readLane({content_profile_id:entry.profileId,platform:entry.row.platform});
          const observation=outageMaeLaneObservation(entry,lane,"generalized");
          if(observation.reason!=="reservation_lane_available")storyReason=observation.reason;
          else{storyCandidate={id:storyId,entry,floor};storyReason="chicago_story_booking_selected";}
        }
      }
    }catch{storyReason="chicago_story_exact_read_unavailable";}
    reasons.push({output:9698,reason:storyReason});
    if(candidates.length||storyCandidate){
      if(!await claim(prefix+"tick/"+slot+".json",{id:(storyCandidate||candidates[0]).id,slot}))
        return {status:"budget_used",gallery_expired_selection:reasons};
      const outcomes=[],started=now();
      // Book Story 9698 first so a Retryable Failure on the shared Instagram
      // lane cannot starve gallery 11129, then the two gallery lanes.
      if(storyCandidate&&healthy()&&now()-started<=45000){
        try{
          const booked=await recover(storyCandidate.id,{horizonDays,now,historicalBacklog:true});
          outcomes.push({...booked,output:9698});
          if(booked.rescheduled===true)await claim(prefix+"checked/"+storyId+"/"+hour+".json",{id:storyId,hour});
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:9698,...outageMaeSafeFailure(error)});}
      }
      for(const {id,g,probe} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        try{
          if(probe){
            const out=await reconcileChicagoGallery(id,{now},{read:async()=> (await read([id])).get(id),readLane:()=>readLane({content_profile_id:probe.content_profile_id,platform:probe.platform})});
            outcomes.push(out);
            if(!["reservation_reconciled_not_committed","reconciliation_probe_recorded"].includes(out.status))break;
            // Reconciliation itself never writes a schedule; if terminal,
            // the normal booking path may reacquire its own exclusive leases.
            if(out.status!=="reservation_reconciled_not_committed")continue;
          }
          const booked=await recoverChicagoGallery(id,{horizonDays,now});
          outcomes.push(booked);
          if(booked.rescheduled===true)await claim(prefix+"checked/"+id+"/"+hour+".json",{id,hour});
          else if(!expiredGalleryPrewriteDeferral(g,booked))break;
        }catch(error){
          // One gallery throwing must not starve the sibling lane in the same
          // tick (live 11129 → 11130 after Instagram Story 9698 booked).
          const safe=outageMaeSafeFailure(error);
          const detail=String(error?.code||error?.message||error).slice(0,160);
          outcomes.push({status:"transaction_unconfirmed_no_replay",output:id===exact[0]?11129:11130,...safe,detail});
          continue;
        }
      }
      try{await bucket.put(prefix+"chicago-final/last.json",JSON.stringify({at:new Date(at).toISOString(),reasons,outcomes}),{httpMetadata:{contentType:"application/json"}});}catch{/* best-effort diagnosis only */}
      return {status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",gallery_expired_selection:reasons,gallery_expired_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  // Same immutable global recovery tick and existing per-profile/output leases.
  // Give the exact owner-accepted replacement one transaction, never an extra
  // concurrent mutation owner. Do not consume the tick on an unavailable lane.
  if(env.STUDIO_SCHEDULE_RESERVATIONS&&env.STUDIO_3096_REVIEWED_REPAIR_MAE_DISABLED!=="true"&&healthy()&&
     laneEnabled(REVIEWED_REPAIR_PROFILE,"Instagram")){
    let candidate=null;
    try{
      const entry=(await read([REVIEWED_REPAIR_ID])).get(REVIEWED_REPAIR_ID);
      const proof=reviewedRepairEntry(entry);
      if(proof.ok&&!await bucket.get("studio/state/initial-publish-fence/v1/"+REVIEWED_REPAIR_ID+".json")){
        const lane=await readLane({content_profile_id:REVIEWED_REPAIR_PROFILE,platform:"Instagram"});
        const hour=Math.floor(at/3600000);
        if(proof.state==="pending_commit"?reviewedRepairLedgerReceipt(entry,lane,proof.receipt):
          lane?.ok===true&&!lane.bypass&&!lane.quarantine&&!lane.lock?.owner_operation_id&&
          (!lane.active_reservation||lane.active_reservation.committed===true)&&
          lane.lane?.content_profile_id===REVIEWED_REPAIR_PROFILE&&lane.lane?.platform==="instagram"&&
          !await bucket.get(prefix+"checked/"+REVIEWED_REPAIR_ID+"/"+hour+".json"))
          candidate={entry,proof,hour};
      }
    }catch{/* unavailable exact replacement does not block ordinary recovery */}
    if(candidate){
      const slot=Math.floor(at/300000),id=REVIEWED_REPAIR_ID;
      if(!await claim(prefix+"tick/"+slot+".json",{id,slot}))return {status:"budget_used"};
      if(candidate.proof.state==="bound"&&!await claim(prefix+"checked/"+id+"/"+candidate.hour+".json",{id,hour:candidate.hour}))
        return {status:"budget_used"};
      try{return await recoverReviewedRepairMae(env,{horizonDays,now});}
      catch(error){return {status:"transaction_unconfirmed_no_replay",output:11195,...outageMaeSafeFailure(error)};}
    }
  }
  const blocked={}, candidate_diagnostics=[], laneCache=new Map();
  const recordDiagnostic=(entry,reason,extra={})=>{
    blocked[reason]=(blocked[reason]||0)+1;
    if(Number.isSafeInteger(entry?.row?.output_number)&&entry.row.output_number>0)
      candidate_diagnostics.push({output:entry.row.output_number,reason,...extra});
  };
  const selectedBatch=[],selectedLanes=new Set(),archiveOverflow=[];
  // #3096: prefer distinct lanes, then fill unused serial transaction budget
  // only with positively audited archive candidates. Each later transaction
  // rereads canonical state and the lane after the previous commit; the
  // reservation engine acquires its own exclusive lane lease and rereads occupancy.
  const archiveSerialDrain=env.STUDIO_3096_ARCHIVE_SERIAL_DRAIN_DISABLED!=="true"&&maxBatch===8;
  let selectedRecovery=null;const expiredPreDue=[];
  const hour=Math.floor(at/3600000),slot=Math.floor(at/300000);
  for(let offset=0;offset<ids.length;offset+=20){
    const entries=await read(ids.slice(offset,offset+20));
    for(const id of ids.slice(offset,offset+20)){
      const entry=entries.get(id),historical=historicalFor(entry),evidence=evidenceFor(entry,at);
      if(!evidence.ok){
        if(expiredPreDue.length<maxBatch&&env.STUDIO_3159_PREDUE_CORRECTION_DISABLED!=="true"&&unusedExpiredPreDueQualification(entry,at)){
          try{
            const row=entry.row,key=entry.profileId+"::"+row.platform;
            if(!laneCache.has(key))laneCache.set(key,await readLane({content_profile_id:entry.profileId,platform:row.platform}));
            const fenced=!!await bucket.get("studio/state/initial-publish-fence/v1/"+id+".json");
            if(expiredPreDueLaneClear(entry,laneCache.get(key),fenced))expiredPreDue.push(id);
            else recordDiagnostic(entry,"predue_expired_provider_or_ledger_unverified");
          }catch{recordDiagnostic(entry,"predue_expired_authority_unavailable");}
        }
        recordDiagnostic(entry,evidence.reason);continue;
      }
      const selector=selectorFor(entry);
      if(!selector.ok){recordDiagnostic(entry,selector.reason);continue;}
      // A missing companion commitment is an eligibility deferral, not a reason
      // to spend the shared immutable recovery tick or hourly checked marker.
      // The locked reservation planner still independently rechecks this floor.
      const companionId=generalizedFor(entry)?historicalCompanionMainId(entry.row):null;
      if(companionId){
        try{
          const matching=await rest("platform_outputs?airtable_record_id=eq."+encodeURIComponent(companionId)+"&select=airtable_record_id,platform,platform_output_type,content_item_airtable_id,content_profile_id,published_at,platform_post_url,publish_status,review_status,output_status,do_not_publish,auto_publish_enabled,publish_hold_reason,scheduled_post_date,studio_scheduled_at&limit=2");
          const floor=historicalCompanionFloor(entry.row,Array.isArray(matching)&&matching.length===1?matching[0]:null,at);
          if(!floor.ok){recordDiagnostic(entry,floor.reason);continue;}
          const companionHorizon=historicalCompanionPlanHorizon(entry.row,horizonDays,floor.minimumMs,at);
          if(floor.minimumMs>at+companionHorizon*86400000){recordDiagnostic(entry,"historical_companion_outside_horizon");continue;}
        }catch{recordDiagnostic(entry,"historical_companion_main_read_unavailable");continue;}
      }
      if(!laneEnabled(entry.profileId,entry.row.platform)){
        recordDiagnostic(entry,"atomic_lane_not_enabled");continue;
      }
      const laneKey=entry.profileId+"::"+entry.row.platform;
      if(!laneCache.has(laneKey)){
        try{laneCache.set(laneKey,await readLane({content_profile_id:entry.profileId,platform:entry.row.platform}));}
        catch{laneCache.set(laneKey,null);}
      }
      const currentLane=laneCache.get(laneKey);
      if(isPreDueQualification(entry.row.error_messages?.[HISTORICAL_PROOF])){
        const prior=preduePriorReservation(entry,currentLane);
        if(!prior.ok){recordDiagnostic(entry,prior.reason);continue;}
      }
      const observation=outageMaeLaneObservation(entry,currentLane,generalizedFor(entry)?"generalized":historical);
      const {reason:laneReason,...laneDetails}=observation;
      const checked=Boolean(await bucket.get(prefix+"checked/"+id+"/"+hour+".json"));
      if(laneReason!=="reservation_lane_available"){
        recordDiagnostic(entry,laneReason,{checked_this_hour:checked,...laneDetails});
        // The exact probe verifies the lock, active reservation and quarantine
        // identity together, including an original outage reservation that
        // became historically qualified while fenced. The observation's
        // exact_active flag compares only the current scheduling family.
        if((!historical||generalizedFor(entry))&&!selectedRecovery&&laneReason==="reservation_lane_quarantined"&&
           outageMaeNotCommittedProbe(entry,laneCache.get(laneKey),at,{historicalBacklog:generalizedFor(entry)}).ok)
          selectedRecovery={id,entry,historicalBacklog:generalizedFor(entry)};
        continue;
      }
      if(checked){recordDiagnostic(entry,"checked_this_hour",laneDetails);continue;}
      if(await bucket.get("studio/state/initial-publish-fence/v1/"+id+".json")){
        recordDiagnostic(entry,"prior_fenced_dispatch_requires_provider_reconciliation",laneDetails);continue;
      }
      const first=selectedBatch.length===0;
      if(selectedBatch.length<maxBatch&&!selectedLanes.has(laneKey)){
        selectedBatch.push({id,entry,laneKey,historical});selectedLanes.add(laneKey);
      }else if(archiveSerialDrain&&historical&&archiveOverflow.length<maxBatch){
        archiveOverflow.push({id,entry,laneKey,historical});
      }
      recordDiagnostic(entry,first?"selected_for_atomic_recovery":"eligible_next_tick",laneDetails);
    }
  }
  // Distinct lanes always have precedence. A repeated lane is permitted only
  // for a different archived output, never a second attempt at the same ID.
  if(archiveSerialDrain)selectedBatch.push(...archiveOverflow.slice(0,maxBatch-selectedBatch.length));
  const selected=selectedBatch[0];
  const diagnostics={inspected:ids.length,archive_inventory_available:archiveInventoryAvailable,blocked,candidate_diagnostics};
  if(selectedRecovery){
    const {id,entry}=selectedRecovery;
    if(!await claim(prefix+"tick/"+slot+".json",{id,slot}))return {status:"budget_used",...diagnostics};
    // Do not mark the candidate checked for an entire hour: this is a read/
    // fence reconciliation probe, not an external schedule attempt.
    try{
      const result=await reconcileQuarantine(id,{now,historicalBacklog:selectedRecovery.historicalBacklog});
      return {...result,output:entry.row.output_number,...diagnostics};
    }catch{return {status:"reconciliation_deferred",reason:"exact_reservation_reconciliation_unverified",output:entry.row.output_number,...diagnostics};}
  }
  // Reserve alternate existing ticks for safe unused-proof archive when no
  // currently overdue reservation is selected. Preventive bookings retain the
  // other ticks and must never starve expired qualification repair.
  if(shouldDrainExpiredProofs(selectedBatch,expiredPreDue,slot,at)){
    if(!await claim(prefix+"tick/"+slot+".json",{id:expiredPreDue[0],slot}))return {status:"budget_used",...diagnostics};
    return {...diagnostics,...await drainExpiredPreDueArchives(expiredPreDue,{now,healthy,maxBatch,archive:id=>archiveUnusedPreDueQualification(env,id,{now},{rest,read:async()=> (await read([id])).get(id),readLane})})};
  }
  // #3096: prioritize already-qualified expired gallery packages ahead of
  // exhausted historical fallback cohorts, without preempting ordinary MAE.
  if(!selected&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_GALLERY_EXPIRED_RECOVERY_DISABLED!=="true"&&healthy()){
    const {candidates,reasons}=await selectExpiredGalleryCandidates({
      at,read,readLane,laneEnabled,
      fence:id=>bucket.get("studio/state/initial-publish-fence/v1/"+id+".json"),
      checked:id=>bucket.get(prefix+"checked/"+id+"/"+hour+".json")
    });
    diagnostics.gallery_expired_selection=reasons;
    for(const row of reasons)candidate_diagnostics.push(row);
    if(candidates.length){
      if(!await claim(prefix+"tick/"+slot+".json",{id:candidates[0].x.rid,slot}))return {status:"budget_used",...diagnostics};
      const outcomes=[],started=now();
      for(const {x,g} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        if(g.state==="bound"&&!await claim(prefix+"checked/"+x.rid+"/"+hour+".json",{id:x.rid,hour}))continue;
        try{
          const out=await recoverGalleryExpiredMae(env,x.rid,{horizonDays,now});
          outcomes.push(out);
          if(out.rescheduled!==true&&!expiredGalleryPrewriteDeferral(g,out))break;
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:x.n,...outageMaeSafeFailure(error)});break;}
      }
      return {...diagnostics,status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",gallery_expired_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  // Exact five audited terminal YT0 packages are still disabled. Only use
  // the same global tick once ordinary historical candidates are exhausted.
  // Pending writes are never replayed: only the matching durable ledger can
  // finalize. No new provider or scheduling owner is introduced.
  if(!selected&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_TERMINAL_YT0_DISABLED!=="true"&&healthy()){
    const candidates=[];
    try{
      const entries=await read(TERMINAL_YT0_SCOPE.map(x=>x.rid));
      for(const x of TERMINAL_YT0_SCOPE){
        const entry=entries.get(x.rid),g=terminalYt0Entry(entry,at);
        if(!g.ok||!laneEnabled(x.profile,"YouTube")||await bucket.get("studio/state/initial-publish-fence/v1/"+x.rid+".json"))continue;
        const lane=await readLane({content_profile_id:x.profile,platform:"YouTube"});
        if(g.state==="pending_commit"?(ms(g.receipt.scheduled_for)>at+30*60000&&historicalLedgerMatches(entry,lane,g.receipt)):
          (terminalYt0LaneAvailable(entry,lane)&&!await bucket.get(prefix+"checked/"+x.rid+"/"+hour+".json")))candidates.push({x,g});
      }
    }catch{/* Do not consume global tick on an incomplete exact read. */candidates.length=0;}
    candidates.sort((a,b)=>Number(b.g.state==="pending_commit")-Number(a.g.state==="pending_commit"));
    if(candidates.length){
      if(!await claim(prefix+"tick/"+slot+".json",{id:candidates[0].x.rid,slot}))return {status:"budget_used",...diagnostics};
      const outcomes=[],started=now();
      for(const {x,g} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        if(g.state==="bound"&&!await claim(prefix+"checked/"+x.rid+"/"+hour+".json",{id:x.rid,hour}))continue;
        try{
          const out=await recoverTerminalYt0Mae(env,x.rid,{horizonDays,now});
          outcomes.push(out);if(out.rescheduled!==true)break;
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:x.n,...outageMaeSafeFailure(error)});break;}
      }
      return {...diagnostics,status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",terminal_yt0_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  if(!selected&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_LEGACY_YT0_DISABLED!=="true"&&healthy()){
    const candidates=[];
    try{
      const entries=await read(LEGACY_YT0_SCOPE.map(x=>x.rid));
      for(const x of LEGACY_YT0_SCOPE){
        const entry=entries.get(x.rid),g=legacyYt0Entry(entry,at);
        if(!g.ok||!laneEnabled(x.profile,"YouTube")||await bucket.get("studio/state/initial-publish-fence/v1/"+x.rid+".json"))continue;
        const lane=await readLane({content_profile_id:x.profile,platform:"YouTube"});
        if(g.state==="pending_commit"?(ms(g.receipt.scheduled_for)>at+30*60000&&historicalLedgerMatches(entry,lane,g.receipt)):
          (legacyYt0LaneAvailable(entry,lane)&&!await bucket.get(prefix+"checked/"+x.rid+"/"+hour+".json")))candidates.push({x,g});
      }
    }catch{/* Do not consume global tick on an incomplete exact read. */candidates.length=0;}
    candidates.sort((a,b)=>Number(b.g.state==="pending_commit")-Number(a.g.state==="pending_commit"));
    if(candidates.length){
      if(!await claim(prefix+"tick/"+slot+".json",{id:candidates[0].x.rid,slot}))return {status:"budget_used",...diagnostics};
      const outcomes=[],started=now();
      for(const {x,g} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        if(g.state==="bound"&&!await claim(prefix+"checked/"+x.rid+"/"+hour+".json",{id:x.rid,hour}))continue;
        try{
          const out=await recoverLegacyYt0Mae(env,x.rid,{horizonDays,now});
          outcomes.push(out);if(out.rescheduled!==true)break;
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:x.n,...outageMaeSafeFailure(error)});break;}
      }
      return {...diagnostics,status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",legacy_yt0_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  if(!selected&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_NATIVE_PREP_DISABLED!=="true"&&healthy()){
    const candidates=[];
    try{
      const entries=await read(NATIVE_PREP_SCOPE.map(x=>x.rid));
      for(const x of NATIVE_PREP_SCOPE){
        const entry=entries.get(x.rid),g=nativePrepEntry(entry,at);
        if(!g.ok||!laneEnabled(x.profile,x.platform)||await bucket.get("studio/state/initial-publish-fence/v1/"+x.rid+".json"))continue;
        const lane=await readLane({content_profile_id:x.profile,platform:x.platform});
        if(g.state==="pending_commit"?(ms(g.receipt.scheduled_for)>at+30*60000&&historicalLedgerMatches(entry,lane,g.receipt)):
          (nativePrepLaneAvailable(entry,lane)&&!await bucket.get(prefix+"checked/"+x.rid+"/"+hour+".json")))candidates.push({x,g});
      }
    }catch{/* Do not consume global tick on an incomplete exact read. */candidates.length=0;}
    candidates.sort((a,b)=>Number(b.g.state==="pending_commit")-Number(a.g.state==="pending_commit"));
    if(candidates.length){
      if(!await claim(prefix+"tick/"+slot+".json",{id:candidates[0].x.rid,slot}))return {status:"budget_used",...diagnostics};
      const outcomes=[],started=now();
      for(const {x,g} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        if(g.state==="bound"&&!await claim(prefix+"checked/"+x.rid+"/"+hour+".json",{id:x.rid,hour}))continue;
        try{
          const out=await recoverNativePrepMae(env,x.rid,{horizonDays,now});
          outcomes.push(out);if(out.rescheduled!==true)break;
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:x.n,...outageMaeSafeFailure(error)});break;}
      }
      return {...diagnostics,status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",native_prep_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  if(!selected&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_FB0_DISABLED_RECOVERY_DISABLED!=="true"&&healthy()){
    const candidates=[];
    try{
      const entries=await read(FB0_DISABLED_SCOPE.map(x=>x.rid));
      for(const x of FB0_DISABLED_SCOPE){
        const entry=entries.get(x.rid),g=fb0DisabledEntry(entry,at);
        if(!g.ok||!laneEnabled(x.profile,x.platform)||await bucket.get("studio/state/initial-publish-fence/v1/"+x.rid+".json"))continue;
        const lane=await readLane({content_profile_id:x.profile,platform:x.platform});
        if(g.state==="pending_commit"?(ms(g.receipt.scheduled_for)>at+30*60000&&historicalLedgerMatches(entry,lane,g.receipt)):
          (fb0DisabledLaneAvailable(entry,lane)&&!await bucket.get(prefix+"checked/"+x.rid+"/"+hour+".json")))candidates.push({x,g});
      }
    }catch{/* Do not consume global tick on an incomplete exact read. */candidates.length=0;}
    candidates.sort((a,b)=>Number(b.g.state==="pending_commit")-Number(a.g.state==="pending_commit"));
    if(candidates.length){
      if(!await claim(prefix+"tick/"+slot+".json",{id:candidates[0].x.rid,slot}))return {status:"budget_used",...diagnostics};
      const outcomes=[],started=now();
      for(const {x,g} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        if(g.state==="bound"&&!await claim(prefix+"checked/"+x.rid+"/"+hour+".json",{id:x.rid,hour}))continue;
        try{
          const out=await recoverFb0DisabledMae(env,x.rid,{horizonDays,now});
          outcomes.push(out);if(out.rescheduled!==true)break;
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:x.n,...outageMaeSafeFailure(error)});break;}
      }
      return {...diagnostics,status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",fb0_disabled_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  if(!selected&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_IG401_FIVE_RECOVERY_DISABLED!=="true"&&healthy()){
    const candidates=[];
    try{
      const entries=await read(IG401_FIVE_SCOPE.map(x=>x.rid));
      for(const x of IG401_FIVE_SCOPE){
        const entry=entries.get(x.rid),g=ig401FiveEntry(entry,at);
        if(!g.ok||!laneEnabled(x.profile,x.platform)||await bucket.get("studio/state/initial-publish-fence/v1/"+x.rid+".json"))continue;
        const lane=await readLane({content_profile_id:x.profile,platform:x.platform});
        if(g.state==="pending_commit"?(ms(g.receipt.scheduled_for)>at+30*60000&&historicalLedgerMatches(entry,lane,g.receipt)):
          (ig401FiveLaneAvailable(entry,lane)&&!await bucket.get(prefix+"checked/"+x.rid+"/"+hour+".json")))candidates.push({x,g});
      }
    }catch{/* Do not consume global tick on an incomplete exact read. */candidates.length=0;}
    candidates.sort((a,b)=>Number(b.g.state==="pending_commit")-Number(a.g.state==="pending_commit"));
    if(candidates.length){
      if(!await claim(prefix+"tick/"+slot+".json",{id:candidates[0].x.rid,slot}))return {status:"budget_used",...diagnostics};
      const outcomes=[],started=now();
      for(const {x,g} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        if(g.state==="bound"&&!await claim(prefix+"checked/"+x.rid+"/"+hour+".json",{id:x.rid,hour}))continue;
        try{
          const out=await recoverIg401FiveMae(env,x.rid,{horizonDays,now});
          outcomes.push(out);if(out.rescheduled!==true)break;
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:x.n,...outageMaeSafeFailure(error)});break;}
      }
      return {...diagnostics,status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",ig401_five_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  if(!selected&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_AUDIO_SEVEN_RECOVERY_DISABLED!=="true"&&healthy()){
    const candidates=[];
    try{
      const entries=await read(AUDIO_SEVEN_SCOPE.map(x=>x.rid));
      for(const x of AUDIO_SEVEN_SCOPE){
        const entry=entries.get(x.rid),g=audioSevenEntry(entry,at);
        if(!g.ok||!laneEnabled(x.profile,x.platform)||await bucket.get("studio/state/initial-publish-fence/v1/"+x.rid+".json"))continue;
        const lane=await readLane({content_profile_id:x.profile,platform:x.platform});
        if(g.state==="pending_commit"?(ms(g.receipt.scheduled_for)>at+30*60000&&historicalLedgerMatches(entry,lane,g.receipt)):
          (audioSevenLaneAvailable(entry,lane)&&!await bucket.get(prefix+"checked/"+x.rid+"/"+hour+".json")))candidates.push({x,g});
      }
    }catch{/* Do not consume global tick on an incomplete exact read. */candidates.length=0;}
    candidates.sort((a,b)=>Number(b.g.state==="pending_commit")-Number(a.g.state==="pending_commit"));
    if(candidates.length){
      if(!await claim(prefix+"tick/"+slot+".json",{id:candidates[0].x.rid,slot}))return {status:"budget_used",...diagnostics};
      const outcomes=[],started=now();
      for(const {x,g} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        if(g.state==="bound"&&!await claim(prefix+"checked/"+x.rid+"/"+hour+".json",{id:x.rid,hour}))continue;
        try{
          const out=await recoverAudioSevenMae(env,x.rid,{horizonDays,now});
          outcomes.push(out);if(out.rescheduled!==true)break;
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:x.n,...outageMaeSafeFailure(error)});break;}
      }
      return {...diagnostics,status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",audio_seven_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  if(!selected&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_GALLERY_SEVEN_RECOVERY_DISABLED!=="true"&&healthy()){
    const candidates=[];
    try{
      const entries=await read(GALLERY_SEVEN_SCOPE.map(x=>x.rid));
      for(const x of GALLERY_SEVEN_SCOPE){
        const entry=entries.get(x.rid),g=gallerySevenEntry(entry,at);
        if(!g.ok||!laneEnabled(x.profile,x.platform)||await bucket.get("studio/state/initial-publish-fence/v1/"+x.rid+".json"))continue;
        const lane=await readLane({content_profile_id:x.profile,platform:x.platform});
        if(g.state==="pending_commit"?(ms(g.receipt.scheduled_for)>at+30*60000&&historicalLedgerMatches(entry,lane,g.receipt)):
          (gallerySevenLaneAvailable(entry,lane)&&!await bucket.get(prefix+"checked/"+x.rid+"/"+hour+".json")))candidates.push({x,g});
      }
    }catch{/* Do not consume global tick on an incomplete exact read. */candidates.length=0;}
    candidates.sort((a,b)=>Number(b.g.state==="pending_commit")-Number(a.g.state==="pending_commit"));
    if(candidates.length){
      if(!await claim(prefix+"tick/"+slot+".json",{id:candidates[0].x.rid,slot}))return {status:"budget_used",...diagnostics};
      const outcomes=[],started=now();
      for(const {x,g} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        if(g.state==="bound"&&!await claim(prefix+"checked/"+x.rid+"/"+hour+".json",{id:x.rid,hour}))continue;
        try{
          const out=await recoverGallerySevenMae(env,x.rid,{horizonDays,now});
          outcomes.push(out);if(out.rescheduled!==true)break;
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:x.n,...outageMaeSafeFailure(error)});break;}
      }
      return {...diagnostics,status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",gallery_seven_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  if(!selected&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_GALLERY_FOUR_RECOVERY_DISABLED!=="true"&&healthy()){
    const candidates=[];
    try{
      const entries=await read(GALLERY_FOUR_SCOPE.map(x=>x.rid));
      for(const x of GALLERY_FOUR_SCOPE){
        const entry=entries.get(x.rid),g=galleryFourEntry(entry,at);
        if(!g.ok||!laneEnabled(x.profile,x.platform)||await bucket.get("studio/state/initial-publish-fence/v1/"+x.rid+".json"))continue;
        const lane=await readLane({content_profile_id:x.profile,platform:x.platform});
        if(g.state==="pending_commit"?(ms(g.receipt.scheduled_for)>at+30*60000&&historicalLedgerMatches(entry,lane,g.receipt)):
          (galleryFourLaneAvailable(entry,lane)&&!await bucket.get(prefix+"checked/"+x.rid+"/"+hour+".json")))candidates.push({x,g});
      }
    }catch{/* Do not consume global tick on an incomplete exact read. */candidates.length=0;}
    candidates.sort((a,b)=>Number(b.g.state==="pending_commit")-Number(a.g.state==="pending_commit"));
    if(candidates.length){
      if(!await claim(prefix+"tick/"+slot+".json",{id:candidates[0].x.rid,slot}))return {status:"budget_used",...diagnostics};
      const outcomes=[],started=now();
      for(const {x,g} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        if(g.state==="bound"&&!await claim(prefix+"checked/"+x.rid+"/"+hour+".json",{id:x.rid,hour}))continue;
        try{
          const out=await recoverGalleryFourMae(env,x.rid,{horizonDays,now});
          outcomes.push(out);if(out.rescheduled!==true)break;
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:x.n,...outageMaeSafeFailure(error)});break;}
      }
      return {...diagnostics,status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",gallery_four_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  if(!selected&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_GALLERY_10014_RECOVERY_DISABLED!=="true"&&healthy()){
    const candidates=[];
    try{
      const entries=await read(GALLERY_10014_SCOPE.map(x=>x.rid));
      for(const x of GALLERY_10014_SCOPE){
        const entry=entries.get(x.rid),g=gallery10014Entry(entry,at);
        if(!g.ok||!laneEnabled(x.profile,x.platform)||await bucket.get("studio/state/initial-publish-fence/v1/"+x.rid+".json"))continue;
        const lane=await readLane({content_profile_id:x.profile,platform:x.platform});
        if(g.state==="pending_commit"?(ms(g.receipt.scheduled_for)>at+30*60000&&historicalLedgerMatches(entry,lane,g.receipt)):
          (gallery10014LaneAvailable(entry,lane)&&!await bucket.get(prefix+"checked/"+x.rid+"/"+hour+".json")))candidates.push({x,g});
      }
    }catch{/* Do not consume global tick on an incomplete exact read. */candidates.length=0;}
    candidates.sort((a,b)=>Number(b.g.state==="pending_commit")-Number(a.g.state==="pending_commit"));
    if(candidates.length){
      if(!await claim(prefix+"tick/"+slot+".json",{id:candidates[0].x.rid,slot}))return {status:"budget_used",...diagnostics};
      const outcomes=[],started=now();
      for(const {x,g} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        if(g.state==="bound"&&!await claim(prefix+"checked/"+x.rid+"/"+hour+".json",{id:x.rid,hour}))continue;
        try{
          const out=await recoverGallery10014Mae(env,x.rid,{horizonDays,now});
          outcomes.push(out);if(out.rescheduled!==true)break;
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:x.n,...outageMaeSafeFailure(error)});break;}
      }
      return {...diagnostics,status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",gallery_10014_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  if(!selected&&env.STUDIO_3096_HISTORICAL_MAE_ENABLED==="true"&&env.STUDIO_3096_FB0_10748_RECOVERY_DISABLED!=="true"&&healthy()){
    const candidates=[];
    try{
      const entries=await read(FB0_10748_SCOPE.map(x=>x.rid));
      for(const x of FB0_10748_SCOPE){
        const entry=entries.get(x.rid),g=fb010748Entry(entry,at);
        if(!g.ok||!laneEnabled(x.profile,x.platform)||await bucket.get("studio/state/initial-publish-fence/v1/"+x.rid+".json"))continue;
        const lane=await readLane({content_profile_id:x.profile,platform:x.platform});
        if(g.state==="pending_commit"?(ms(g.receipt.scheduled_for)>at+30*60000&&historicalLedgerMatches(entry,lane,g.receipt)):
          (fb010748LaneAvailable(entry,lane)&&!await bucket.get(prefix+"checked/"+x.rid+"/"+hour+".json")))candidates.push({x,g});
      }
    }catch{/* Do not consume global tick on an incomplete exact read. */candidates.length=0;}
    candidates.sort((a,b)=>Number(b.g.state==="pending_commit")-Number(a.g.state==="pending_commit"));
    if(candidates.length){
      if(!await claim(prefix+"tick/"+slot+".json",{id:candidates[0].x.rid,slot}))return {status:"budget_used",...diagnostics};
      const outcomes=[],started=now();
      for(const {x,g} of candidates.slice(0,maxBatch)){
        if(!healthy()||now()-started>45000)break;
        if(g.state==="bound"&&!await claim(prefix+"checked/"+x.rid+"/"+hour+".json",{id:x.rid,hour}))continue;
        try{
          const out=await recoverFb010748Mae(env,x.rid,{horizonDays,now});
          outcomes.push(out);if(out.rescheduled!==true)break;
        }catch(error){outcomes.push({status:"transaction_unconfirmed_no_replay",output:x.n,...outageMaeSafeFailure(error)});break;}
      }
      return {...diagnostics,status:outcomes.some(o=>o.rescheduled===true)?"rescheduled":"deferred",fb0_10748_outcomes:outcomes,committed_count:outcomes.filter(o=>o.rescheduled===true).length};
    }
  }
  if(!selected)return {status:"no_eligible_missed_video",...diagnostics};
  const {id,entry}=selected;
  if(!await claim(prefix+"tick/"+slot+".json",{id,slot}))return {status:"budget_used",...diagnostics};
  if(!await claim(prefix+"checked/"+id+"/"+hour+".json",{id,hour}))return {status:"budget_used",...diagnostics};
  const attempt=async (candidate)=>{
    try{
      const result=await recover(candidate.id,{horizonDays,now,outageUnattempted:!candidate.historical,historicalBacklog:generalizedFor(candidate.entry)});
      return {status:result.rescheduled===true?"rescheduled":"deferred",id:candidate.id,output:candidate.entry.row.output_number,reason:result.skipped||null,scheduled_for:result.scheduled_for||null};
    }catch(error){return {status:"transaction_unconfirmed_no_replay",id:candidate.id,output:candidate.entry.row.output_number,...outageMaeSafeFailure(error)};}
  };
  // Start the mutation budget after discovery. Keep the immutable five-minute
  // tick and the same serial lane/transaction guards; discovery is not a write.
  const executionStarted=now();
  // #3159 controlled opt-in: a single existing immutable tick can launch one
  // independent transaction per profile. All claims and revalidation happen
  // before launch; after this wave, never enter the serial tail or replay.
  // Existing output/profile leases, atomic lane occupancy and CAS remain final
  // authorities. An ambiguous transaction cannot authorize more work.
  if(profileWaveEnabled===true&&maxBatch===8){
    const wave=selectMaeProfileWave(selectedBatch,c=>!isPreDueQualification(c.entry.row.error_messages?.[HISTORICAL_PROOF])&&(!c.historical||(generalizedFor(c.entry)&&!historicalReleasedStoryRetry(c.entry.row))));
    const healthyWindow=()=>sourceOk()&&healthy()&&now()>=executionStarted&&now()-executionStarted<30000&&Math.floor(now()/300000)===slot;
    if(wave.length>1&&healthyWindow()){
      const ready=[selected],deferrals=[];
      for(const candidate of wave.slice(1)){
        if(!healthyWindow())break;
        try{
          const fresh=(await read([candidate.id])).get(candidate.id);
          if(!fresh||fresh.profileId!==candidate.entry.profileId||fresh.row.platform!==candidate.entry.row.platform||
             fresh.row.id!==candidate.entry.row.id||fresh.row.updated_at!==candidate.entry.row.updated_at||
             historicalFor(fresh)!==candidate.historical||!evidenceFor(fresh,now()).ok||!selectorFor(fresh).ok||
             !laneEnabled(fresh.profileId,fresh.row.platform)||
             outageMaeLaneObservation(fresh,await readLane({content_profile_id:fresh.profileId,platform:fresh.row.platform}),generalizedFor(fresh)?"generalized":candidate.historical).reason!=="reservation_lane_available"||
             await bucket.get("studio/state/initial-publish-fence/v1/"+candidate.id+".json")||!healthyWindow()){
            deferrals.push({output:candidate.entry.row.output_number,reason:"profile_wave_revalidation_blocked"});continue;
          }
          if(!await claim(prefix+"checked/"+candidate.id+"/"+hour+".json",{id:candidate.id,hour}))continue;
          ready.push({...candidate,entry:fresh});
        }catch{deferrals.push({output:candidate.entry.row.output_number,reason:"profile_wave_revalidation_unavailable"});break;}
      }
      if(!healthyWindow())return {status:"deferred",reason:"profile_wave_window_closed",...diagnostics,committed_count:0,batch_preflight_deferrals:deferrals};
      // No subsequent transaction starts after these independent admissions.
      const results=await Promise.all(ready.map(candidate=>attempt(candidate)));
      return {...results[0],...diagnostics,profile_wave:true,profile_wave_width:ready.length,
        batch_attempts:results,batch_preflight_deferrals:deferrals,committed_count:results.filter(x=>x.status==="rescheduled").length,
        discovery_ms:executionStarted-at,execution_budget_ms:30000};
    }
  }
  const first=await attempt(selected);
  const response={...first,...diagnostics,discovery_ms:executionStarted-at,committed_count:first.status==="rescheduled"?1:0};
  // One immutable global tick owner, serial transactions: distinct lanes first,
  // then bounded archive-only reuse with a fresh lane and row check.
  // Stop on ambiguity, unknown deferral, circuit or elapsed budget. Exact pre-mutation
  // lane deferrals may be isolated; no provider calls or attempt resets.
  // Only explicit pre-mutation exits from recoverAuditedOverdueMae may allow another independent lane.
  // Unknown skips and any possibly committed transaction still end the entire tick.
  const safePreMutationDeferral=result=>result.status==="deferred"&&[
    "overdue_mae_atomic_lane_unavailable","overdue_mae_factory_profile_busy",
    "overdue_mae_original_state_changed","prior_fenced_dispatch_requires_provider_reconciliation",
  ].includes(result.reason);
  const isolateDeferrals=env.STUDIO_3096_MAE_LANE_ISOLATION_DISABLED!=="true"&&maxBatch===8;
  const canContinue=result=>result.status==="rescheduled"||(isolateDeferrals&&safePreMutationDeferral(result));
  if(!canContinue(first)||selectedBatch.length<2)return response;
  // Archive-only ticks are currently spending their 30-second start budget
  // on four to six serial transactions. Preserve the original eight-transaction
  // cap and immutable five-minute owner. Never extend a mixed/ordinary tick,
  // rollback mode, or a tick carrying an unattempted outage candidate.
  const archiveDrainExtended=archiveSerialDrain&&env.STUDIO_3096_ARCHIVE_EXTENDED_BUDGET_DISABLED!=="true"&&selectedBatch.every(c=>c.historical);
  const executionBudgetMs=archiveDrainExtended?60000:30000;
  response.execution_budget_ms=executionBudgetMs;
  const withinBudget=()=>Math.floor(now()/300000)===slot&&now()-executionStarted<executionBudgetMs&&now()>=executionStarted&&healthy()&&sourceOk();
  const batchAttempts=[first];
  for(const candidate of selectedBatch.slice(1)){
    if(!withinBudget())break;
    try{
      const fresh=(await read([candidate.id])).get(candidate.id);
      if(!fresh||fresh.profileId!==candidate.entry.profileId||fresh.row.platform!==candidate.entry.row.platform||
         fresh.row.id!==candidate.entry.row.id||fresh.row.updated_at!==candidate.entry.row.updated_at||
         historicalFor(fresh)!==candidate.historical||!evidenceFor(fresh,now()).ok||
         !selectorFor(fresh).ok||
         !laneEnabled(fresh.profileId,fresh.row.platform)||
         outageMaeLaneObservation(fresh,await readLane({content_profile_id:fresh.profileId,platform:fresh.row.platform}),generalizedFor(fresh)?"generalized":candidate.historical).reason!=="reservation_lane_available"||
         await bucket.get("studio/state/initial-publish-fence/v1/"+candidate.id+".json")||
         !withinBudget()){
        if(!isolateDeferrals||!withinBudget())break;
        // No checked marker, claim, schedule or provider operation has occurred for this candidate.
        (response.batch_preflight_deferrals??=[]).push({output:candidate.entry.row.output_number,reason:"candidate_revalidation_blocked"});
        continue;
      }
      if(!await claim(prefix+"checked/"+candidate.id+"/"+hour+".json",{id:candidate.id,hour}))break;
      if(!withinBudget())break;
      const result=await attempt({...candidate,entry:fresh});
      batchAttempts.push(result);
      if(!canContinue(result))break;
    }catch{
      batchAttempts.push({status:"deferred",output:candidate.entry.row.output_number,reason:"second_lane_revalidation_unavailable"});
      break;
    }
  }
  if(batchAttempts.length>1){
    response.additional_attempt=batchAttempts[1];
    response.batch_attempts=batchAttempts;
    response.committed_count=batchAttempts.filter(x=>x.status==="rescheduled").length;
  }
  return response;
}
