import {productionPriorityTriage,validPriorityTriage} from './recovery-shadow-priority-contract.mjs';
// #4874: consume the existing pinned Home index; do not reclassify lifecycle rows.
export const RECOVERY_METRICS = Object.freeze({
  past_due: {metric:'attention.past_due', entity:'output', coverage:'home_exception_membership'},
  failed: {metric:'attention.failed', entity:'output', coverage:'home_exception_membership'},
  asset_ready_ideas: {metric:'ideas.total', entity:'idea', coverage:'unpromoted_inventory_only'},
  stuck_production: {metric:'production.total', entity:'output', coverage:'active_inventory_only'},
});
export const SHADOW_CADENCE_MS = 300000;
export const SHADOW_MAX_AGE_MS = 2 * SHADOW_CADENCE_MS;
export const SHADOW_MAX_ROWS = 1500;
const idPattern = /^rec[A-Za-z0-9]{14}$/;

export function projectRecoveryShadowInventory(head,index,profileIds,now=Date.now()) {
  const scope=[...profileIds].sort().join(',');
  if (profileIds.length!==4 || new Set(profileIds).size!==4 || profileIds.some(id=>!idPattern.test(id)))
    throw Error('recovery_profile_scope_unverified');
  if (!head || !index || head.schema!==1 || index.schema!==1 || head.scope!==scope || index.scope!==scope ||
      head.base!==index.base || head.observedAt!==index.observedAt || !Number.isFinite(head.observedAt) ||
      head.observedAt>now || now-head.observedAt>=SHADOW_MAX_AGE_MS)
    throw Error('recovery_snapshot_unavailable_or_stale');
  if (!Array.isArray(index.profiles) || index.profiles.map(p=>p.id).sort().join(',')!==scope)
    throw Error('recovery_index_scope_mismatch');
  const points=(head.aggregate?.panels||[]).flatMap(p=>[p.total,...(p.points||[]),...(p.segments||[]),...(p.extras||[])].filter(Boolean));
  const buckets={}; let rowsTotal=0;
  for(const [agent,spec] of Object.entries(RECOVERY_METRICS)) {
    const countPoints=points.filter(p=>p.drilldown?.metricId===spec.metric);
    const ids=index.members?.[spec.metric];
    if(countPoints.length!==1 || !Array.isArray(ids) || countPoints[0].count!==ids.length ||
       new Set(ids).size!==ids.length || ids.some(id=>!idPattern.test(id)))
      throw Error('recovery_incomplete_metric_'+agent);
    rowsTotal+=ids.length;
    if(rowsTotal>SHADOW_MAX_ROWS)throw Error('recovery_snapshot_over_budget');
    const rows=ids.map(id=>{
      const row=index.records?.[id];
      if(!row || row.id!==id || row.entity!==spec.entity || !profileIds.includes(row.profileId))
        throw Error('recovery_record_identity_mismatch');
      const value=agent==='asset_ready_ideas'?index.priorityIdeas?.[id]:agent==='stuck_production'?productionPriorityTriage(row):null;
      const triage=validPriorityTriage(agent,value)?value:undefined;
      return {id,profileId:row.profileId,entity:spec.entity,...(triage?{triage}:{})};
    });
    buckets[agent]={coverage:spec.coverage,unit:spec.entity,rawCount:rows.length,rows};
  }
  if(head.homePastDueCount!==buckets.past_due.rawCount)throw Error('recovery_past_due_home_parity_mismatch');
  return {schema:1,source:'supabase_home_cache',generation:head.base,observedAt:head.observedAt,profiles:[...profileIds].sort(),buckets};
}

/** Receipt-first preflight: stale/missing/incomplete Home data cannot authorize
 * an observation. Check it before spending the existing canonical scope read.
 * The snapshot remains private until live canonical profile scope is verified.
 * No cache-only authorization or fallback; never refresh, retry, or widen. */
// The complete private observation (including independent family, qualification
// and pre-due receipts) is the change signal. Never treat matching Home head
// alone as proof of unchanged downstream state. A digest is only a no-data
// sentinel; it cannot authorize a read or mutation.
async function recoverySnapshotFingerprint(snapshot) {
  const encoded=JSON.stringify(snapshot);
  if(encoded.length>1024*1024)return null; // no extra large allocation
  const bytes=new TextEncoder().encode(encoded);
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function readScopeVerifiedRecoveryInventory(profileIds,{readInventory,readProfiles,circuitOpen=()=>false,now=Date.now,previousFingerprint=undefined}){
  const profiles=profileIds.map(id=>({id}));
  const snapshot=await readInventory(profiles);
  if(!snapshot||!Number.isFinite(snapshot.observedAt)||snapshot.observedAt>now()||now()-snapshot.observedAt>=SHADOW_MAX_AGE_MS)
    throw Error('recovery_home_snapshot_stale');
  if(circuitOpen())throw Error('recovery_scope_circuit_open');
  let fingerprint=null;
  if(previousFingerprint===null||/^[a-f0-9]{64}$/.test(previousFingerprint??'')){
    try{fingerprint=await recoverySnapshotFingerprint(snapshot);}catch{/* full verification remains the safe default */}
    if(fingerprint&&fingerprint===previousFingerprint){
      if(snapshot.observedAt>now()||now()-snapshot.observedAt>=SHADOW_MAX_AGE_MS)throw Error('recovery_home_snapshot_stale');
      return {unchanged:true,fingerprint};
    }
  }
  let rows;
  try{rows=await readProfiles();}catch{throw Error('recovery_live_scope_unavailable');}
  if(!Array.isArray(rows))throw Error('recovery_live_scope_unavailable');
  if(rows.length!==profileIds.length||rows.map(row=>row.id).sort().join(',')!==[...profileIds].sort().join(','))
    throw Error('recovery_profile_scope_unverified');
  // The live scope read can take time; never hand off an expired generation.
  if(snapshot.observedAt>now()||now()-snapshot.observedAt>=SHADOW_MAX_AGE_MS)
    throw Error('recovery_home_snapshot_stale');
  return fingerprint?{...snapshot,sourceFingerprint:fingerprint}:snapshot;
}
export function recoveryInventoryFailureReason(error){
 const reason=error?.message;
 if(['recovery_canonical_source_unavailable','recovery_home_snapshot_unavailable','recovery_home_snapshot_stale',
 'recovery_home_index_unavailable','recovery_scope_circuit_open','recovery_live_scope_unavailable','recovery_profile_scope_unverified',
 'recovery_snapshot_unavailable_or_stale','recovery_index_scope_mismatch','recovery_snapshot_over_budget',
 'recovery_record_identity_mismatch','recovery_past_due_home_parity_mismatch',
 ...Object.keys(RECOVERY_METRICS).map(agent=>'recovery_incomplete_metric_'+agent)].includes(reason))return reason;
 return 'recovery_inventory_unavailable';
}
