// #4874: two fixed existing recovery adapters. Legacy and dedicated callers
// must cross the same durable admission boundary; no new producer or provider.
import {runPriorityAdmission,readPriorityOwnership} from './recovery-priority-admission.mjs';
import {runNormalCapacityMaintenance} from './normal-capacity-maintenance.mjs';
import {reconcileAutomaticNarratedIdeas} from './automatic-narrated-idea-readiness.mjs';
import {recordIdeaQualificationObservations} from './recovery-shadow-idea-qualification.mjs';
import {resolveStudioCronAuthorization,resolveAuthorizedContentProfiles,ideaLibraryRejectReason} from './worker-functions-01.mjs';
import {studioHealPromotedMissingFanout} from './worker-functions-03.mjs';
import {studioWriteSource,studioPhase6WriteSource,studioSupabaseConfigured,supabaseCircuitOpen,listSupabaseContentProfiles} from './supabase-pipeline-reads.mjs';
import {windowsOutageState,windowsOutageProductionPaused,windowsOutageGuardedScheduler} from './windows-outage-control.mjs';
import {productionModeReleaseEnv} from './production-mode-capture.mjs';
import {concurrentRenderReleaseEnv} from './render-refill.mjs';
const PROFILES=['recT2rbKX3MF7cVFU','recF7UAn0LkMZZrWZ','recpNlNn6U6eq0M9r','recgtK8Z7eNADNtVy'].sort().join(',');
const canonicalHealthy=env=>!windowsOutageState().active&&!windowsOutageProductionPaused()
 &&studioWriteSource(env)==='supabase'&&studioPhase6WriteSource(env)==='supabase'
 &&studioSupabaseConfigured(env)&&!supabaseCircuitOpen();
const agentTick=t=>Number.isSafeInteger(t)&&Math.floor(t/60000)%5===0;
const exactAgentScope=async env=>{
 const profiles=await listSupabaseContentProfiles(env,{activeOnly:true,limit:5});
 return Array.isArray(profiles)&&profiles.length===4&&profiles.map(p=>p.id).sort().join(',')===PROFILES;
};
const effective=env=>concurrentRenderReleaseEnv(productionModeReleaseEnv(env));
export async function runRecoveryPriorityIdeas(env,ctx,scheduledAt,{actor='legacy',candidateWatchHealthy=()=>true}={}){
 env=effective(env);
 const healthy=()=>canonicalHealthy(env)&&env.STUDIO_CANDIDATE_MEDIA_WATCH_DISABLED!=='true'
  &&env.STUDIO_PRODUCTION_MODE_ROUTING==='true'&&candidateWatchHealthy()
  &&(actor!=='agent'||(windowsOutageGuardedScheduler()&&agentTick(scheduledAt)));
 // A dedicated caller must prove the live scope and authorization before it
 // can even initiate an epoch transfer. Native checks are repeated at action.
 if(actor==='agent'){
  try{
   if(!healthy()||!await exactAgentScope(env))return {status:'unavailable'};
   const auth=await resolveStudioCronAuthorization(env);
   if(!auth?.authorized||!auth.permissions?.ideas_promote||!auth.permissions?.production_configure)return {status:'unavailable'};
  }catch{return {status:'unavailable'};}
 }
 const invoke=async()=>{
  const authorization=await resolveStudioCronAuthorization(env);
  const authorizedProfiles=await resolveAuthorizedContentProfiles(env,authorization);
  const observations=[];
  const result=await reconcileAutomaticNarratedIdeas(env,{authorization,authorizedProfiles,rejectReason:ideaLibraryRejectReason,
   healthy,observeQualification:r=>{if(observations.length<64)observations.push(r);}});
  if(observations.length)try{await recordIdeaQualificationObservations(env.STUDIO_MEDIA,'narrated',observations);}catch{/* observation is not a mutation receipt */}
  return result;
 };
 return runPriorityAdmission(env.STUDIO_MEDIA,'asset_ready_ideas',actor,scheduledAt,async()=>{
  if(actor==='legacy')return invoke(); // existing outer candidate-media-watch lease owns this caller
  if(!await exactAgentScope(env)||!healthy())return {status:'scope_or_health_unverified'};
  // Preserve the exact existing native watch lease instead of racing
  // original-photo assignment. Busy is absence of admission, not failure.
  return runNormalCapacityMaintenance(env.STUDIO_MEDIA,'candidate-media-watch',invoke,{healthy});
 },{healthy});
}
export async function runRecoveryPriorityProduction(env,ctx,scheduledAt,{actor='legacy',guarded=true,limit=4}={}){
 env=effective(env);
 const healthy=()=>canonicalHealthy(env)&&(actor!=='agent'||(guarded&&windowsOutageGuardedScheduler()&&agentTick(scheduledAt)));
 return runPriorityAdmission(env.STUDIO_MEDIA,'stuck_production',actor,scheduledAt,async()=>{
  if(actor==='agent'&&(!await exactAgentScope(env)||!healthy()))return {status:'scope_or_health_unverified'};
  // The existing exact Submitted adapter owns reciprocal identity, current
  // accepted selections, native family claim, hold/QA and idempotent fanout.
  // Its return is not an independent Factory receipt.
  await studioHealPromotedMissingFanout(env,{limit:actor==='agent'?4:limit,ctx,guardedSelectedPhotoOnly:guarded});
  return {status:'adapter_returned'};
 },{healthy});
}
export async function readRecoveryPriorityOwnership(env){
 return Object.fromEntries(await Promise.all(['asset_ready_ideas','stuck_production'].map(async lane=>[lane,await readPriorityOwnership(env.STUDIO_MEDIA,lane)])));
}
