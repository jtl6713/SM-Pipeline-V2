import {readScheduleReservationLane,reconcileScheduleReservation,scheduleReservationLaneEnabled} from "./schedule-reservation-authority.mjs";
import {scheduleReservationRecoveryObservation} from "./schedule-reservation-quality.mjs";
import {readSupabaseShapedOutput,studioWriteSource,studioSupabaseConfigured} from "./supabase-pipeline-reads.mjs";

const REC=/^rec[A-Za-z0-9]{14}$/;
const recoverable=new Set(["lane_quarantined","recovery_required","authoritative_verification_mismatch","lease_expired","fenced_owner","schedule_reservation_wait_timeout"]);
const norm=x=>String(x||"").trim().toLowerCase();
export const finishedReservationRecoveryError=error=>recoverable.has(error?.code);
export async function recoverFinishedVideoReservation(env,{profileId,platform,error},deps={}){
  if(!finishedReservationRecoveryError(error))return {status:"not_recoverable"};
  const enabled=deps.enabled||((e,p,k)=>studioWriteSource(e)==="supabase"&&studioSupabaseConfigured(e)&&scheduleReservationLaneEnabled(e,p,k));
  const lane={content_profile_id:profileId,platform:norm(platform)};
  if(!REC.test(profileId)||!lane.platform||!enabled(env,profileId,lane.platform))return {status:"canonical_lane_unavailable"};
  const readLane=deps.readLane||readScheduleReservationLane,readOutput=deps.readOutput||readSupabaseShapedOutput,reconcile=deps.reconcile||reconcileScheduleReservation;
  const snapshot=await readLane(env,lane);
  const lock=snapshot?.lock,active=snapshot?.active_reservation;
  if(snapshot?.ok!==true||snapshot.lane?.content_profile_id!==profileId||norm(snapshot.lane?.platform)!==lane.platform||!lock||!active)return {status:"no_exact_recovery_target"};
  if(!lock.owner_operation_id||!lock.reservation_id||lock.reservation_id!==active.reservation_id||!Number.isSafeInteger(lock.fencing_generation)||lock.fencing_generation<=0||lock.fencing_generation!==active.fencing_generation||!REC.test(active.platform_output_record_id)||lock.platform_output_record_id!==active.platform_output_record_id)return {status:"reservation_identity_mismatch"};
  if(lock.state!=="Recovery Required"&&!(lock.lease_expired===true&&["Verifying","Committed"].includes(lock.state)))return {status:"owner_live_or_prewrite"};
  if(!["reserve","move","vacate"].includes(norm(active.action)))return {status:"reservation_action_unknown"};
  const row=await readOutput(env,active.platform_output_record_id),f=row?.fields;
  if(row?.id!==active.platform_output_record_id||!f||!Array.isArray(f.Content_Profile)||f.Content_Profile.length!==1||f.Content_Profile[0]!==profileId||norm(f.Platform)!==lane.platform||f.Test_Run_ID)return {status:"canonical_owner_mismatch"};
  const schedules=[f.Scheduled_Post_Date,f.YouTube_Scheduled_Publish_At,f.Studio_Scheduled_At].filter(x=>String(x||"").trim());
  if(schedules.some(x=>!Number.isFinite(Date.parse(x))))return {status:"invalid_authoritative_schedule"};
  // Follow the shared schedule field precedence; a divergent secondary marker
  // is ambiguous, not evidence to clear a possible provider commitment.
  if(new Set(schedules.map(x=>new Date(x).toISOString())).size>1)return {status:"ambiguous_authoritative_schedule"};
  const observation=scheduleReservationRecoveryObservation(snapshot,schedules[0]||"");
  if(observation.observation==="ambiguous")return {status:"ambiguous_authoritative_schedule"};
  if(observation.observation==="not_committed"&&!schedules.length&&(
    norm(f.Review_Status)==="approved"||norm(f.Output_Status)==="approved for publishing"||f.Auto_Publish_Enabled===true||f.Published_At||f.Platform_Post_ID||f.Platform_Post_URL||Number(f.Publish_Attempt_Count||0)>0||Number(f.Studio_Publish_Dispatch_Count||0)>0))return {status:"possible_external_commit"};
  const operation=("qa-recovery:"+active.reservation_id).replace(/[^A-Za-z0-9._:-]+/g,"_").slice(0,180);
  try{
    const result=await reconcile(env,{...lane,recovery_operation_id:operation,...observation,expected_reservation_id:active.reservation_id,expected_fencing_generation:lock.fencing_generation,expected_platform_output_record_id:active.platform_output_record_id});
    return {status:result?.reconciled===true?"reconciled":"unconfirmed",committed:result?.committed===true};
  }catch(err){
    if(err?.code==="recovery_still_ambiguous")return {status:"stable_read_pending"};
    if(["recovery_target_changed","owner_still_live","no_recovery_target"].includes(err?.code))return {status:"recovery_target_changed"};
    throw err;
  }
}
