/** #3096: explicit audit-only immutable source, Home and QA observation. */
import {captureExceptionObservation, readExceptionObservation, releaseExceptionObservation, listExceptionObservationPage, validExceptionObservationId} from "./supabase-pipeline-reads.mjs";
import {scanOutstandingFailedOutputs} from "./failed-output-monitor.mjs";
import {reconcileExceptionCensus} from "./exception-recovery-counts.mjs";
import {compareHomeSnapshotToExceptionCensus} from "./exception-recovery-home-parity.mjs";

const PIN_KEY="studio/state/exception-observation-home-v1.json";
export async function pinHomeExceptionObservation(env,verified,exceptionObservation){
  if(!exceptionObservation)return;
  if(verified.exception_observation_id!==exceptionObservation.id || verified.exception_observed_at!==exceptionObservation.observed_at)
    throw new Error("Home observation binding not verified");
  // Pin the actual published Home generation, not a recomputed counter.
  await env.STUDIO_MEDIA.put(PIN_KEY,JSON.stringify(verified),{httpMetadata:{contentType:"application/json"}});
  const pinned=await env.STUDIO_MEDIA.get(PIN_KEY);
  const proof=pinned?await pinned.json():null;
  if(JSON.stringify(proof)!==JSON.stringify(verified))throw new Error("Pinned Home observation readback failed");
}

export async function handleExceptionObservationRequest(request,env,{respond,mapOutput,HttpError}){
  const url=new URL(request.url);
  const fresh=url.searchParams.get("fresh")==="1";
  const observationId=url.searchParams.get("observation_id");
  if(request.method==="POST") {
    const action=url.searchParams.get("observation_action");
    if(action==="capture"&&!observationId)return respond(request,env,{observation:await captureExceptionObservation(env)});
    if(action==="release"&&validExceptionObservationId(observationId))return respond(request,env,{released:await releaseExceptionObservation(env,observationId)});
    throw new HttpError(400,"Invalid exception observation action");
  }
  if(observationId!==null&&!fresh)throw new HttpError(400,"Pinned census requires fresh=1");
  if(observationId!==null){
    const observation=await readExceptionObservation(env,observationId);
    const rows=await scanOutstandingFailedOutputs(options=>listExceptionObservationPage(env,observation,"source",options),{pageSize:100,requireUnique:true});
    if(rows.length!==observation.source_count)throw new Error("Atomic source census incomplete");
    const atMs=Date.parse(observation.observed_at);
    const counts=reconcileExceptionCensus(rows,mapOutput,{atMs,source:"supabase"});
    const pinnedObject=await env.STUDIO_MEDIA.get(PIN_KEY);
    const pinned=pinnedObject?await pinnedObject.json():null;
    if(pinned?.exception_observation_id!==observationId||pinned?.exception_observed_at!==observation.observed_at||pinned?.readSource!=="supabase")throw new HttpError(409,"Matching published Home observation unavailable");
    const publishedAt=Number(pinned.at);
    if(!Number.isFinite(publishedAt)||publishedAt<atMs||publishedAt>Date.parse(observation.expires_at)
      ||Date.now()>=Date.parse(observation.expires_at)||Date.parse(counts.scan_completed_at)!==atMs)
      throw new HttpError(409,"Pinned Home observation timestamp or expiry invalid");
    const comparison=compareHomeSnapshotToExceptionCensus(counts,pinned,pinned,{scanAtMs:publishedAt,maxSnapshotAgeMs:0});
    comparison.note=comparison.status==="counts_match_stable_generation"
      ?"The published Home generation and complete source census share one immutable Supabase observation."
      :"The pinned Home and source projections disagree on the same observation; no action is authorized.";
    comparison.observation_age_ms=Date.now()-atMs;
    return respond(request,env,{...counts,observation_id:observationId,observation_at:observation.observed_at,
      home_snapshot_comparison:{...comparison,observation_id:observationId,observation_at:observation.observed_at},census_cache_status:"pinned_audit_only"});
  }

  throw new HttpError(400,"Invalid audit observation request");
}
