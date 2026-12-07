// #4286: proactively reconcile only abandoned moves of already-published outputs.
import {readScheduleReservationLane,scheduleReservationLaneEnabled,SCHEDULE_RESERVATION_AMBIGUOUS_SETTLE_MS} from "./schedule-reservation-authority.mjs";
import {recoverFinishedVideoReservation} from "./az-finished-reservation-recovery.mjs";
import {readSupabaseShapedOutput,studioWriteSource,studioSupabaseConfigured} from "./supabase-pipeline-reads.mjs";
const norm=x=>String(x||"").trim().toLowerCase();
const iso=x=>Number.isFinite(Date.parse(x))?new Date(x).toISOString():"";
export function publishedReservationLanes(allowlist,scheduledMs){
  if(!Number.isFinite(scheduledMs))return [];
  const lanes=[...new Set(String(allowlist||"").split(",").map(x=>x.trim()).filter(x=>/^rec[A-Za-z0-9]{14}::(?:facebook|instagram|tiktok|youtube)$/.test(x)))].sort();
  if(!lanes.length||lanes.length>16)return [];
  const first=(Math.floor(scheduledMs/60000)*4)%lanes.length;
  return Array.from({length:Math.min(4,lanes.length)},(_,i)=>lanes[(first+i)%lanes.length]).map(x=>{const [profileId,platform]=x.split("::");return {profileId,platform};});
}
export function publishedMoveCandidate(s,lane,now){
  const a=s?.active_reservation,l=s?.lock,q=s?.quarantine;
  if(s?.ok!==true||s.schema!=="studio.schedule-reservation-lane.1"||s.lane?.content_profile_id!==lane.profileId||norm(s.lane?.platform)!==lane.platform||!q||
    l?.state!=="Recovery Required"||a?.state!=="Recovery Required"||a.action!=="move"||a.committed!==false||l.external_commit_possible!==true||
    !a.reservation_id||a.reservation_id!==l.reservation_id||a.reservation_id!==q.reservation_id||!Number.isSafeInteger(l.fencing_generation)||l.fencing_generation<=0||
    a.fencing_generation!==l.fencing_generation||q.fencing_generation!==l.fencing_generation||!/^rec[A-Za-z0-9]{14}$/.test(a.platform_output_record_id||"")||a.platform_output_record_id!==l.platform_output_record_id||
    !iso(a.previous_iso)||!iso(a.selected_iso)||iso(a.previous_iso)===iso(a.selected_iso)||!iso(a.commit_started_timestamp)||now-Date.parse(a.commit_started_timestamp)<SCHEDULE_RESERVATION_AMBIGUOUS_SETTLE_MS)return false;
  const op=("qa-recovery:"+a.reservation_id).replace(/[^A-Za-z0-9._:-]+/g,"_").slice(0,180);
  return l.lease_expired===true||(l.owner_operation_id===op&&a.recovery_probe?.observation==="not_committed"&&iso(a.recovery_probe.authoritative_iso)===iso(a.previous_iso));
}
export function publishedMoveRow(row,s,lane){
  const a=s.active_reservation,f=row?.fields;
  if(row?.id!==a.platform_output_record_id||!f||f.Test_Run_ID||f.Do_Not_Publish===true||norm(f.Output_Status)!=="published"||norm(f.Publish_Status)!=="published"||
    !iso(f.Published_At)||!(f.Platform_Post_ID||f.Platform_Post_URL||f.YouTube_Video_ID)||!Array.isArray(f.Content_Profile)||f.Content_Profile.length!==1||f.Content_Profile[0]!==lane.profileId||norm(f.Platform)!==lane.platform)return false;
  const prior=iso(a.previous_iso),clocks=[f.Scheduled_Post_Date,f.Studio_Scheduled_At,f.YouTube_Scheduled_Publish_At].filter(x=>String(x||"").trim());
  return !!prior&&!!f.Scheduled_Post_Date&&!!f.Studio_Scheduled_At&&clocks.every(x=>iso(x)===prior);
}
export async function runPublishedReservationRecovery(env,{scheduledMs,healthy=()=>true,now=Date.now}={},deps={}){
  const enabled=deps.enabled||((e,p,k)=>studioWriteSource(e)==="supabase"&&studioSupabaseConfigured(e)&&scheduleReservationLaneEnabled(e,p,k));
  const readLane=deps.readLane||readScheduleReservationLane,readOutput=deps.readOutput||readSupabaseShapedOutput,recover=deps.recover||recoverFinishedVideoReservation;
  const lanes=publishedReservationLanes(env.STUDIO_SCHEDULE_RESERVATION_LANE_ALLOWLIST,scheduledMs),rows=[];
  let attempted=false;
  for(const lane of lanes){
    if(!healthy())break;
    if(!enabled(env,lane.profileId,lane.platform))continue;
    const key={content_profile_id:lane.profileId,platform:lane.platform};
    const s=await readLane(env,key);
    const row={...lane,quarantine:!!s?.quarantine,lock_state:s?.lock?.state||null,owner:s?.active_reservation?.platform_output_record_id||null,generation:s?.lock?.fencing_generation||null,status:"observed"};
    rows.push(row);
    if(attempted||!publishedMoveCandidate(s,lane,now()))continue;
    const first=await readOutput(env,s.active_reservation.platform_output_record_id);
    if(!publishedMoveRow(first,s,lane)){row.status="published_prior_not_proven";continue;}
    if(!healthy())break;
    attempted=true;
    // Reuse the existing atomic compare-and-fence helper. Its own fresh status
    // and canonical read must still match the same observed exact generation.
    const result=await recover(env,{...lane,error:{code:"lane_quarantined"}},{
      enabled,readLane:async(e,k)=>{
        const fresh=await readLane(e,k);
        return publishedMoveCandidate(fresh,lane,now())&&fresh.lock.fencing_generation===s.lock.fencing_generation&&fresh.lock.reservation_id===s.lock.reservation_id?fresh:null;
      },readOutput:async(e,id)=>{
        const fresh=await readOutput(e,id);
        return healthy()&&publishedMoveRow(fresh,s,lane)&&fresh.fields.Published_At===first.fields.Published_At&&(fresh.fields.Platform_Post_ID||fresh.fields.Platform_Post_URL||fresh.fields.YouTube_Video_ID)===(first.fields.Platform_Post_ID||first.fields.Platform_Post_URL||first.fields.YouTube_Video_ID)?fresh:null;
      },...(deps.reconcile?{reconcile:deps.reconcile}:{})
    });
    row.status=result.status;row.committed=result.committed??null;
    const after=await readLane(env,key);
    row.after_quarantine=!!after?.quarantine;row.after_lock_state=after?.lock?.state||null;row.after_generation=after?.lock?.fencing_generation||null;
  }
  return {status:"observed",rows,provider_writes:0,output_writes:0};
}
