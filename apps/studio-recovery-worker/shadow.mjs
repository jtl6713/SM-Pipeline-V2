import {PRIORITY_TRIAGE,validPriorityTriage,validFamilyInventory,validIdeaQualificationInventory} from '../studio-api/recovery-shadow-priority-contract.mjs';
import {validPredueObservation,summarizePredueObservation} from '../studio-api/recovery-shadow-predue.mjs';
// Observation only: neither this module nor its input has an execution adapter.
export const AGENTS=Object.freeze(['past_due','failed','asset_ready_ideas','stuck_production']);
const POLICY=Object.freeze({past_due:'RECOVERY_PAST_DUE_MODE',failed:'RECOVERY_FAILED_MODE',asset_ready_ideas:'RECOVERY_IDEAS_MODE',stuck_production:'RECOVERY_PRODUCTION_MODE'});
const COVERAGE=Object.freeze({past_due:'home_exception_membership',failed:'home_exception_membership',asset_ready_ideas:'unpromoted_inventory_only',stuck_production:'active_inventory_only'});
const CADENCE=300000,MAX_AGE=600000,MAX_ROWS=1500;
const idOk=id=>typeof id==='string'&&/^rec[A-Za-z0-9]{14}$/.test(id);
export function agentModes(env) {
  return Object.fromEntries(AGENTS.map(agent=>[agent,env.RECOVERY_SHADOW_ENABLED==='true'&&['shadow','action'].includes(env[POLICY[agent]])?env[POLICY[agent]]:'paused']));
}
export function validateInventory(snapshot,now) {
  if(snapshot?.schema!==1||snapshot.source!=='supabase_home_cache'||typeof snapshot.generation!=='string'||
     !/^\d{13}-[0-9a-f-]{36}$/i.test(snapshot.generation)||!Number.isFinite(snapshot.observedAt)||
     snapshot.observedAt>now||now-snapshot.observedAt>=MAX_AGE||!Array.isArray(snapshot.profiles)||
     snapshot.profiles.length!==4||new Set(snapshot.profiles).size!==4||snapshot.profiles.some(id=>!idOk(id)))throw Error('snapshot_invalid');
  let total=0;
  for(const agent of AGENTS) {
    const bucket=snapshot.buckets?.[agent],unit=agent==='asset_ready_ideas'?'idea':'output';
    if(bucket?.coverage!==COVERAGE[agent]||bucket.unit!==unit||!Array.isArray(bucket.rows)||
       bucket.rawCount!==bucket.rows.length||new Set(bucket.rows.map(row=>row.id)).size!==bucket.rows.length||
       bucket.rows.some(row=>!idOk(row.id)||row.entity!==unit||!snapshot.profiles.includes(row.profileId)||(row.triage!==undefined&&!validPriorityTriage(agent,row.triage))))throw Error('bucket_invalid');
    total+=bucket.rawCount;
  }
  if(total>MAX_ROWS)throw Error('snapshot_budget_exceeded');
  if(snapshot.familyInventory!=null&&!validFamilyInventory(snapshot.familyInventory,snapshot.profiles,now))snapshot={...snapshot,familyInventory:null};
  if(snapshot.ideaQualifications!=null&&(!validIdeaQualificationInventory(snapshot.ideaQualifications,snapshot.profiles,now)||snapshot.ideaQualifications.rows.some(r=>!snapshot.buckets.asset_ready_ideas.rows.some(m=>m.id===r.ideaId&&m.profileId===r.profileId))))snapshot={...snapshot,ideaQualifications:null};
  if(snapshot.predueObservation!=null&&!validPredueObservation(snapshot.predueObservation,snapshot.profiles,now))snapshot={...snapshot,predueObservation:null};
  return snapshot;
}
export function summarizeAgent(agent,snapshot,previous,now) {
  const current=snapshot.buckets[agent];
  const rows=current.rows.map(({id,profileId,triage})=>({id,profileId,...(triage?{triage}:{})}));
  const sameScope=previous?.profiles?.join(',')===snapshot.profiles.join(',');
  const compare=sameScope&&previous.generation!==snapshot.generation&&previous.observedAt<snapshot.observedAt;
  const key=row=>row.profileId+':'+row.id;
  const prevIds=new Set(compare?previous.rows.map(key):[]),currentIds=new Set(rows.map(key));
  const byProfile=Object.fromEntries(snapshot.profiles.map(id=>[id,rows.filter(row=>row.profileId===id).length]));
  const failureIds=new Set(snapshot.buckets.failed.rows.map(key));
    let triageByReason=null;
    if(Object.hasOwn(PRIORITY_TRIAGE,agent)){
      triageByReason=Object.fromEntries(PRIORITY_TRIAGE[agent].map(reason=>[reason,0]));
      for(const row of rows){
        const reason=agent==='stuck_production'&&failureIds.has(key(row))?'failed_precedence':row.triage||'unobserved';
        triageByReason[reason]++;
      }
    }
  const qualification=agent==='asset_ready_ideas'?snapshot.ideaQualifications??null:null;
  const qualificationSummary=qualification?{coverage:qualification.coverage,observedRoutes:qualification.observedRoutes,routeObservationCount:qualification.rows.length,matchedIdeaCount:new Set(qualification.rows.map(r=>r.ideaId)).size,catalogRouteQualifiedIdeas:new Set(qualification.rows.filter(r=>r.outcome==='catalog_route_qualified').map(r=>r.ideaId)).size,oldestMatchedAt:qualification.rows.length?Math.min(...qualification.rows.map(r=>r.observedAt)):null}:null;
  const families=agent==='stuck_production'?snapshot.familyInventory??null:null;
  const familySummary=families?{coverage:families.coverage,observedAt:families.observedAt,complete:families.complete,
    familyCount:families.rows.length,verifiedPlanCount:families.rows.filter(f=>f.verifiedPlan).length,
    reservedDestinations:families.rows.reduce((sum,f)=>sum+f.reservedDestinations,0)}:null;
  const predue=agent==='past_due'?snapshot.predueObservation??null:null;
  return {agent,status:'shadow',heartbeatAt:now,nextExpectedAt:now+CADENCE,source:'supabase_home_cache',
    generation:snapshot.generation,observedAt:snapshot.observedAt,profiles:snapshot.profiles,coverage:current.coverage,
    rawCount:rows.length,unit:current.unit,byProfile,rows,
    // A raw membership is not proof of authorization or failure resolution.
    failedOverlap:agent==='failed'?0:rows.filter(row=>failureIds.has(key(row))).length,
    triageByReason,predueSummary:summarizePredueObservation(predue,snapshot.buckets.failed.rows),predueRows:predue?.rows??null,qualificationSummary,qualificationRows:qualification?.rows??null,familySummary,families:families?.rows??null,actionableCount:null,mutationOwner:'legacy',mutationsEnabled:false,
    arrivalsObserved:compare?rows.filter(row=>!prevIds.has(key(row))).length:null,
    departuresObserved:compare?previous.rows.filter(row=>!currentIds.has(key(row))).length:null,
    verifiedRecoveries:null,prevented:null,incidentsTransferred:null};
}
export function slotFor(scheduledTime,now) {
  if(!Number.isSafeInteger(scheduledTime)||scheduledTime>now||now-scheduledTime>=CADENCE)return null;
  return Math.floor(scheduledTime/CADENCE);
}
export function shadowTimeout(promise,ms=12000) {
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('source_timeout')),ms);})]).finally(()=>clearTimeout(timer));
}
