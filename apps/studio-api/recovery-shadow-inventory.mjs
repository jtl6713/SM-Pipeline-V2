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
