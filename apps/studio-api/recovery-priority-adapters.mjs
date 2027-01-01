import {attachIdeaAdmissionEvents} from "./idea-admission-event-runtime.mjs";
import {FACTORY_DIAGNOSTIC_COHORT,FACTORY_DIAGNOSTIC_OBSERVED_AT} from './recovery-factory-diagnostic-cohort.mjs';
import {FACTORY_RECEIPT_COHORT,FACTORY_RECEIPT_COHORT_VERSION} from './recovery-factory-receipt-cohort.mjs';
import {recordOverdueObservation} from './recovery-overdue-accountability.mjs';
import {reconcileOverdueReceipts} from './recovery-overdue-receipt-reconciliation.mjs';
import {makeOverdueProviderVerifier} from './recovery-overdue-provider-receipts.mjs';
import {overdueFenceEnabled,readHeldOverdueCreates,releaseHeldOverdueCreates} from './recovery-overdue-execution-fence.mjs';
import {historicalPastDueHandoff} from './recovery-past-due-handoff.mjs';
import {resumeRepairedStamp} from './repaired-stamp-4874.mjs';
import {PRIORITY_OWNERS} from './recovery-priority-admission.mjs';
import {repairPreDue,runPreDueNativeRepair,preDueReadinessEntrySafe,pastDueTransferProtocolAllowed,unarmedPastDueDenial} from './recovery-prevention.mjs';
import {notifyStudioProfileSummary} from './profile-summary-controller.mjs';
import {readRecoveryPreDueInventory,readRecoveryPostIncidentIdeaIds,readRecoveryFailedPhotoRouteHints,readRecoveryFailedMetadataRepairHints} from './home-dashboard-cache.mjs';
import {failedTransferProtocolAllowed,unarmedFailedDenial,failedLegacyTransferReady} from './recovery-priority-failed-contract.mjs';
import {FAILED_ROUTE_HINT_MAX,runFailedPhotoRouteTick} from './recovery-failed-photo-route.mjs';
import {runFailedMetadataRepairTick,repairFailedMetadataCandidate} from './recovery-failed-metadata-repairs.mjs';
import {repairApprovedPhotoRoute} from './quality-approved-photo-route-repair.mjs';
import {validPredueObservation} from './recovery-shadow-predue.mjs';
import {PRE_DUE_KEY} from './predue-readiness.mjs';
import {runPreDueWeedRepair} from './predue-weed.mjs';
import {factorySupabaseApprovalRows} from './factory-supabase-approval.mjs';
import {withSupabaseEgressLane} from './supabase-egress-sample.mjs';
// #4874: two fixed existing recovery adapters. Legacy and dedicated callers
// must cross the same durable admission boundary; no new producer or provider.
import {exactProductionAgentProfiles,PRODUCTION_AGENT_PROFILE_IDS,productionTransferProtocolAllowed,unarmedProductionDenial} from './recovery-priority-production-contract.mjs';
import {runPriorityAdmission,readPriorityOwnership,runIdeasNativeBusyRetry,releaseDeadPriorityClaim,preflightPriorityAdmissionDenial,reconcileReturnedPrioritySettlement} from './recovery-priority-admission.mjs';
// Keep the deployed coordinator's closed transport contract: the current tick
// started no native work. The original positive receipt remains in source R2.
async function reconcileAgentSettlement(...args){
 const result=await reconcileReturnedPrioritySettlement(...args);
 return result.status==='settlement_reconciled'?{...result,status:'blocked_before_execution',settledPreviousSlot:true}:result;
}
import {runNormalCapacityMaintenance} from './normal-capacity-maintenance.mjs';
import {reconcileAutomaticNarratedIdeas} from './automatic-narrated-idea-readiness.mjs';
import {POST_INCIDENT_IDEA_BATCH_MAX} from './recovery-ideas-incident-4874.mjs';
import {recordIdeaQualificationObservations} from './recovery-shadow-idea-qualification.mjs';
import {item4PulseStudioProduceJob,resolveStudioCronAuthorization,resolveAuthorizedContentProfiles,ideaLibraryRejectReason} from './worker-functions-01.mjs';
import {studioHealPromotedMissingFanout,studioActivePipelineSettings} from './worker-functions-03.mjs';
import {supabaseRest,studioWriteSource,studioPhase6WriteSource,studioSupabaseConfigured,supabaseCircuitOpen,listSupabaseRecoveryScopeIds,readSupabaseContentProfile,readSupabasePipelineSetting,readSupabaseExactMediaFamily} from './supabase-pipeline-reads.mjs';
import {windowsOutageState,windowsOutageProductionPaused,windowsOutageGuardedScheduler} from './windows-outage-control.mjs';
import {productionModeReleaseEnv} from './production-mode-capture.mjs';
import {concurrentRenderReleaseEnv} from './render-refill.mjs';
const PROFILES=['recT2rbKX3MF7cVFU','recF7UAn0LkMZZrWZ','recpNlNn6U6eq0M9r','recgtK8Z7eNADNtVy'].sort().join(',');
const canonicalHealthy=env=>!windowsOutageState().active&&!windowsOutageProductionPaused()
 &&studioWriteSource(env)==='supabase'&&studioPhase6WriteSource(env)==='supabase'
 &&studioSupabaseConfigured(env)&&!supabaseCircuitOpen();
const agentTick=t=>Number.isSafeInteger(t)&&Math.floor(t/60000)%5===0;
const exactAgentScope=async env=>{
 const profiles=await listSupabaseRecoveryScopeIds(env,{});
 return Array.isArray(profiles)&&profiles.length===4&&profiles.map(p=>p.id).sort().join(',')===PROFILES;
};
const effective=env=>concurrentRenderReleaseEnv(productionModeReleaseEnv(env));
export async function runRecoveryPriorityIdeas(env,ctx,scheduledAt,{actor='legacy',candidateWatchHealthy=()=>true}={}){
 env=attachIdeaAdmissionEvents(withSupabaseEgressLane(effective(env),actor==='agent'?'ideas_agent':'ideas_legacy'),ctx);
 const healthy=()=>canonicalHealthy(env)&&env.STUDIO_CANDIDATE_MEDIA_WATCH_DISABLED!=='true'
  &&env.STUDIO_PRODUCTION_MODE_ROUTING==='true'&&candidateWatchHealthy()
  &&(actor!=='agent'||(windowsOutageGuardedScheduler()&&agentTick(scheduledAt)));
 // A dedicated caller must prove the live scope and authorization before it
 // can even initiate an epoch transfer. Native checks are repeated at action.
 if(actor==='agent'){
  try{
   if(!healthy())return {status:'unavailable'};
   if(await releaseDeadPriorityClaim(env.STUDIO_MEDIA,'asset_ready_ideas',scheduledAt))return {status:'draining'};
   const denial=await preflightPriorityAdmissionDenial(env.STUDIO_MEDIA,'asset_ready_ideas',actor,scheduledAt,{guardedIdeas:true});
   if(denial?.status==='settlement_recovery_available')return reconcileAgentSettlement(env.STUDIO_MEDIA,'asset_ready_ideas',actor,scheduledAt,{guardedIdeas:true});
   if(denial)return denial;
   if(!await exactAgentScope(env))return {status:'unavailable'};
   const auth=await resolveStudioCronAuthorization(env);
   if(!auth?.authorized||!auth.permissions?.ideas_promote||!auth.permissions?.production_configure)return {status:'unavailable'};
  }catch{return {status:'unavailable'};}
 }
 const invoke=async(scope)=>{
  const authorization=await resolveStudioCronAuthorization(env);
  const authorizedProfiles=await resolveAuthorizedContentProfiles(env,authorization);
  let exactIdeaIds=null;
  if(scope?.postIncidentOnly===true){
   try{exactIdeaIds=await readRecoveryPostIncidentIdeaIds(env.STUDIO_MEDIA,PROFILES.split(',').map(id=>({id})),scheduledAt);}
   catch{return {status:'scope_or_health_unverified'};}
   if(!healthy())return {status:'scope_or_health_unverified'};
  }
  const observations=[];
  const result=await reconcileAutomaticNarratedIdeas(env,{authorization,authorizedProfiles,rejectReason:ideaLibraryRejectReason,
   healthy,exactIdeaIds,readAssetFamily:readSupabaseExactMediaFamily,limit:exactIdeaIds?exactIdeaIds.length:POST_INCIDENT_IDEA_BATCH_MAX,observeQualification:r=>{if(observations.length<64)observations.push(r);}});
  if(observations.length)try{await recordIdeaQualificationObservations(env.STUDIO_MEDIA,'narrated',observations);}catch{/* observation is not a mutation receipt */}
  return result;
 };
 return runPriorityAdmission(env.STUDIO_MEDIA,'asset_ready_ideas',actor,scheduledAt,async(scope)=>{
  if(actor==='legacy')return invoke(); // existing outer candidate-media-watch lease owns this caller
  // Preserve the exact existing native watch lease instead of racing
  // original-photo assignment. Only proven busy arbitration may be rechecked
  // inside the same priority slot, without replaying any native callback.
  return runIdeasNativeBusyRetry(scheduledAt,async()=>{
   if(!await exactAgentScope(env)||!healthy())return {status:'scope_or_health_unverified'};
   // Scope validation is asynchronous; recheck the original slot before the native lease attempt.
   const now=Date.now();
   if(now<scheduledAt||now-scheduledAt>=60000)return {status:'unavailable'};
   return runNormalCapacityMaintenance(env.STUDIO_MEDIA,'candidate-media-watch',()=>invoke(scope),{healthy});
  },{healthy});
 },{healthy,guardedIdeas:actor==='agent'});
}
export async function runRecoveryPriorityProduction(env,ctx,scheduledAt,{actor='legacy',guarded=true,limit=4,transferProtocol=null}={}){
 env=withSupabaseEgressLane(effective(env),actor==='agent'?'production_agent':'production_legacy');
 // Prior target canary requested Production only to prove denial. It must
 // not transfer while the source deployment is still under verification.
 if(actor==='agent'&&!productionTransferProtocolAllowed(transferProtocol))
  return unarmedProductionDenial(await readPriorityOwnership(env.STUDIO_MEDIA,'stuck_production'));
 const healthy=()=>canonicalHealthy(env)&&(actor!=='agent'||(guarded&&windowsOutageGuardedScheduler()&&agentTick(scheduledAt)));
 const verifyAgentAuthorization=async()=>{
  if(!healthy()||!await exactAgentScope(env))return false;
  const auth=await resolveStudioCronAuthorization(env);
  if(!auth?.authorized||!auth.permissions?.ideas_promote||!auth.permissions?.production_configure)return false;
  const authorized=await resolveAuthorizedContentProfiles(env,auth);
  return Array.isArray(authorized)&&exactProductionAgentProfiles(authorized.map(p=>p.id))&&healthy();
 };
 // Scope/authorization must be proven before the dedicated caller may even
 // initiate durable ownership transfer. Recheck before native evaluation.
 if(actor==='agent')try{
  if(!healthy())return {status:'unavailable'};
  const denial=await preflightPriorityAdmissionDenial(env.STUDIO_MEDIA,'stuck_production',actor,scheduledAt,{guardedProduction:guarded===true});
   if(denial?.status==='settlement_recovery_available')return reconcileAgentSettlement(env.STUDIO_MEDIA,'stuck_production',actor,scheduledAt,{guardedProduction:guarded===true});
  if(denial)return denial;
  if(!await verifyAgentAuthorization())return {status:'unavailable'};
 }
 catch{return {status:'unavailable'};}
 const admission=await runPriorityAdmission(env.STUDIO_MEDIA,'stuck_production',actor,scheduledAt,async(scope)=>{
  if(actor==='agent'){
   if(!await verifyAgentAuthorization())return {status:'scope_or_health_unverified'};
   const evaluated=await studioHealPromotedMissingFanout(env,{limit:4,ctx,guardedSelectedPhotoOnly:true,
    postIncidentOnly:scope?.postIncidentOnly===true,agentRecoveryProfiles:PRODUCTION_AGENT_PROFILE_IDS,agentRecoveryHealthy:healthy});
   // Hand-approved sets whose posts were only partly created have no origin
   // tag, so guarded discovery never returns them. Same gate, only when this
   // turn did nothing else, and still at most one verified set.
   if(evaluated?.status==='adapter_evaluated'&&!evaluated.attempted&&healthy())
    await studioHealPromotedMissingFanout(env,{limit:4,ctx,manualSubmittedOnly:true});
   if(!scope?.postIncidentOnly||!env.PIPELINE_RUNNER_SHARED_SECRET||!env.PIPELINE_RUNNER_URL)return evaluated;
   return resumeRepairedStamp(evaluated,{
    bucket:env.STUDIO_MEDIA,healthy,
    read:()=>supabaseRest(env,'rpc/studio_repaired_stamp_4874',{method:'POST',body:{}}),
    resume:id=>item4PulseStudioProduceJob(env,id,{resume:true}),
   });
  }
  // Existing legacy call behavior and the ordinary producer remain unchanged.
  await studioHealPromotedMissingFanout(env,{limit,ctx,guardedSelectedPhotoOnly:guarded,postIncidentOnly:scope?.postIncidentOnly===true});
  return {status:'adapter_returned'};
 },{healthy,guardedProduction:guarded===true});
 if(actor==='legacy'&&guarded)console.info('4874 Production admission',JSON.stringify({slot:Math.floor(scheduledAt/60000),status:admission.status}));
 return admission;
}
export async function readRecoveryPriorityOwnership(env){
 return Object.fromEntries(await Promise.all(['asset_ready_ideas','stuck_production'].map(async lane=>[lane,await readPriorityOwnership(env.STUDIO_MEDIA,lane)])));
}

// The old target cannot initiate transfer. The separately protected target
// release must present the exact source protocol; the durable owner still
// drains and CASes the named lane on a natural tick, without executing it.
// Runs after the priority claim has settled, and never inside it: a slow or
// killed provider GET can neither hold Past Due ownership nor delay the other
// agents, which must start within the same natural minute.
async function settleOverdueAccountability(env,historical,healthy){
 try{
  const bucket=env.STUDIO_MEDIA;
  const observation=historical?await recordOverdueObservation(bucket,historical,Date.now()):{status:'not_observed'};
  const held=overdueFenceEnabled(env)?await readHeldOverdueCreates(bucket)??[]:[];
  const receipts=await reconcileOverdueReceipts({bucket,healthy,held,factoryCohort:{rows:FACTORY_RECEIPT_COHORT,version:FACTORY_RECEIPT_COHORT_VERSION},factoryDiagnostics:{rows:FACTORY_DIAGNOSTIC_COHORT,observedAt:FACTORY_DIAGNOSTIC_OBSERVED_AT},
   readRows:query=>supabaseRest(env,query),
   verify:makeOverdueProviderVerifier({
    readProfile:(id,uuid)=>readSupabaseContentProfile(env,id,{expectedUuid:uuid}),
    readSettings:(names,profile)=>studioActivePipelineSettings(env,names,profile,{requireSupabase:true}),
    fallbackSecret:async name=>env[name]||(await readSupabasePipelineSetting(env,name,{activeOnly:true}))?.fields?.Setting_Value||'',
   })});
  if(held.length&&receipts.resolved?.length)await releaseHeldOverdueCreates(bucket,receipts.resolved);
  console.info('4874 overdue accountability',JSON.stringify({observation,receipts,held:held.length}));
 }catch{console.warn('4874 overdue accountability unavailable; ledger unchanged');}
}
export async function runRecoveryPreDue(env,scheduledAt,transferProtocol=null,{defer=null}={}){
 const policy=PRIORITY_OWNERS.past_due;
 if(policy.owner!=='agent'||!pastDueTransferProtocolAllowed(transferProtocol))
   return unarmedPastDueDenial(await readPriorityOwnership(env.STUDIO_MEDIA,'past_due'));
 env=withSupabaseEgressLane(effective(env),'past_due_agent');
 const healthy=()=>env.STUDIO_PREDUE_READINESS_DISABLED!=='true'&&canonicalHealthy(env)&&
   windowsOutageGuardedScheduler()&&agentTick(scheduledAt)&&Date.now()>=scheduledAt&&Date.now()-scheduledAt<60000;
 const bucket=env.STUDIO_MEDIA;
 const after=async seen=>{
   const work=settleOverdueAccountability(env,seen,()=>canonicalHealthy(env)&&windowsOutageGuardedScheduler());
   if(defer)defer(work);else await work;
 };
 // Prove live scope before even transferring ownership, but do not add a
 // database lookup to each idle epoch-2 tick. A real eligible correction
 // repeats the exact scope check inside the existing native lease.
 try{
   if(!healthy())return {status:'unavailable'};
   if(await releaseDeadPriorityClaim(bucket,'past_due',scheduledAt))return {status:'draining'};
   const denial=await preflightPriorityAdmissionDenial(bucket,'past_due','agent',scheduledAt);
   if(denial?.status==='settlement_recovery_available')return reconcileAgentSettlement(bucket,'past_due','agent',scheduledAt);
   // An unsettled claim blocks recovery actions, not read-only verification.
   if(denial?.status==='unsettled'&&denial.owner==='agent')await after(null);
   if(denial)return denial;
   const ownership=await readPriorityOwnership(bucket,'past_due');
   if(!ownership||ownership.inFlight)return {status:'unavailable'};
   if(ownership.owner!==policy.owner||ownership.epoch!==policy.epoch){
     if(!await exactAgentScope(env)||!healthy())return {status:'unavailable'};
   }
 }catch{return {status:'unavailable'};}
 let historical=null;
 const outcome=await repairPreDue({
   healthy,
   admit:execute=>runPriorityAdmission(bucket,'past_due','agent',scheduledAt,async()=>{
     const result=await execute();
     return historical&&healthy()?{...result,historical}:result;
   },{healthy}),
   readSnapshot:async()=>{
     // Existing Home writer seals complete membership; read only its exclusions.
     const snapshot=await readRecoveryPreDueInventory(bucket,PROFILES.split(',').map(id=>({id})));
     historical=historicalPastDueHandoff(snapshot,Date.now());
     if(!validPredueObservation(snapshot.predueObservation,snapshot.profiles,Date.now()))
       return {...snapshot,predueObservation:null};
     return snapshot;
   },
   readReadiness:async()=> (await bucket.get(PRE_DUE_KEY))?.json(),
   repair:readiness=>runPreDueNativeRepair({
     readiness,healthy,
     acquire:fn=>runIdeasNativeBusyRetry(scheduledAt,()=>runNormalCapacityMaintenance(bucket,'predue',fn,{healthy}),{healthy}),
     readReadiness:async()=> (await bucket.get(PRE_DUE_KEY))?.json(),
     rest:(query,options)=>supabaseRest(env,query,options),
     notify:id=>notifyStudioProfileSummary(env,env.AIRTABLE_OUTPUT_TABLE_ID,'PATCH',{records:[{id}]}),
     execute:async(readiness,rest)=>{
       try{if(!healthy()||!await exactAgentScope(env)||!healthy())return {status:'unavailable',provider_calls:0,output_writes:0};}
       catch{return {status:'unavailable',provider_calls:0,output_writes:0};}
       return runPreDueWeedRepair(env,{
         readiness,healthy,rest,
         ticket:async()=>({ok:false}),ticketBlocked:async()=>({ok:false}),
         read:async id=>{
           const [item]=readiness.items;
           if(!healthy()||item.id!==id)return null;
           const entry=(await factorySupabaseApprovalRows(env,[id])).get(id);
           if(!healthy()||!preDueReadinessEntrySafe(entry,item,Date.now()))return null;
           return entry;
         }
       });
     }
   })
 });
 if(outcome?.status==='returned')await after(historical);
 return outcome;
}

// #4874 Native Failed photo-route action. Separate actor gate, same exact
// operation receipt, approval lock and native metadata CAS. No rearm or
// provider side effect; no canonical reads for idle/unchanged candidates.
export async function runRecoveryPriorityFailedLegacy(env,scheduledAt){
 return runRecoveryPriorityFailed(env,scheduledAt,{actor:'legacy'});
}
export async function runRecoveryPriorityFailed(env,scheduledAt,{actor='agent',transferProtocol=null}={}){
 const bucket=env.STUDIO_MEDIA,policy=PRIORITY_OWNERS.failed;
 if(actor==='agent'&&(policy.owner!=='agent'||!failedTransferProtocolAllowed(transferProtocol)))
  return unarmedFailedDenial(await readPriorityOwnership(bucket,'failed'));
 env=withSupabaseEgressLane(effective(env),actor==='agent'?'failed_agent':'failed_quality_due');
 const healthy=()=>canonicalHealthy(env)&&env.STUDIO_FAILED_PHOTO_ROUTE_RECOVERY_DISABLED!=='true'&&
   Number.isSafeInteger(scheduledAt)&&Date.now()>=scheduledAt&&Date.now()-scheduledAt<60000&&
   (actor==='legacy'?Math.floor(scheduledAt/60000)%5===4:windowsOutageGuardedScheduler()&&agentTick(scheduledAt));
 if(!healthy())return {status:'unavailable'};
 if(actor==='agent')try{
  const denial=await preflightPriorityAdmissionDenial(bucket,'failed',actor,scheduledAt,{guardedFailed:true});
   if(denial?.status==='settlement_recovery_available')return reconcileAgentSettlement(bucket,'failed',actor,scheduledAt,{guardedFailed:true});
  if(denial)return denial;
  const ownership=await readPriorityOwnership(bucket,'failed');
  if(!ownership||ownership.inFlight)return {status:'unavailable'};
  if(ownership.owner!==policy.owner||ownership.epoch!==policy.epoch){
   if(!failedLegacyTransferReady(ownership,scheduledAt)||!await exactAgentScope(env)||!healthy())return {status:'unavailable'};
  }
 }catch{return {status:'unavailable'};}
 const admission=await runPriorityAdmission(bucket,'failed',actor,scheduledAt,async()=>{
  const scopedProfiles=PROFILES.split(',').map(id=>({id}));
  let hints,metaHints;
  try{
   hints=await readRecoveryFailedPhotoRouteHints(bucket,scopedProfiles);
   metaHints=await readRecoveryFailedMetadataRepairHints(bucket,scopedProfiles);
  }
  catch{return {status:'scope_or_health_unverified'};}
  const verifyScope=async()=>healthy()&&await exactAgentScope(env)&&healthy();
  const photoResult=await runFailedPhotoRouteTick({bucket,hints,scheduledAt,healthy,verifyScope,
   repair:h=>repairApprovedPhotoRoute(env,h.id,{expectedRevision:h.revision,expectedProfile:h.profileId,failedOnly:true,healthy})});
  if(photoResult?.status!=='checked'||photoResult.attempted>0||!metaHints.length)return photoResult;
  const metaResult=await runFailedMetadataRepairTick({bucket,hints:metaHints,scheduledAt,healthy,verifyScope,
   examineBudget:Math.max(0,8-photoResult.examined),
   repair:h=>repairFailedMetadataCandidate(env,h,{healthy})});
  if(metaResult?.status!=='checked')return metaResult;
  return {
   status:'checked',
   eligible:Math.min(FAILED_ROUTE_HINT_MAX,photoResult.eligible+metaResult.eligible),
   examined:photoResult.examined+metaResult.examined,
   attempted:photoResult.attempted+metaResult.attempted,
   metadataRepaired:[...photoResult.metadataRepaired,...metaResult.metadataRepaired],
  };
 },{healthy,guardedFailed:actor==='agent'});
 console.info('4874 Failed route admission',JSON.stringify({slot:Math.floor(scheduledAt/60000),status:admission.status}));
 return admission;
}

