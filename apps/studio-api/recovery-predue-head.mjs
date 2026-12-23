// #4874: seal the same complete Home membership proof at its existing warm.
// The Past Due prevention owner only needs exact Failed/Past Due exclusions
// and the four canonical UUID mappings. Never refetch the large Home index.
import {projectRecoveryShadowInventory,SHADOW_MAX_AGE_MS,SHADOW_MAX_ROWS} from './recovery-shadow-inventory.mjs';
import {makeHistoricalPastDueMembership} from './recovery-past-due-handoff.mjs';
const record=v=>typeof v==='string'&&/^rec[A-Za-z0-9]{14}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const validScope=ids=>ids.length===4&&new Set(ids).size===4&&ids.every(record);
function validMap(map,ids){
 return Array.isArray(map)&&map.length===4&&new Set(map.map(p=>p?.id)).size===4&&
  new Set(map.map(p=>String(p?.uuid).toLowerCase())).size===4&&
  map.every(p=>ids.includes(p?.id)&&uuid(p?.uuid));
}
function countFor(aggregate,metric){
 const panels=aggregate?.panels;if(!Array.isArray(panels))throw Error('predue_head_metric');
 const points=panels.flatMap(p=>[p.total,...(p.points||[]),...(p.segments||[]),...(p.extras||[])]).filter(Boolean);
 const counts=points.filter(p=>p.drilldown?.metricId===metric).map(p=>p.count);
 if(counts.length!==1||!Number.isSafeInteger(counts[0])||counts[0]<0)throw Error('predue_head_metric');
 return counts[0];
}
const validList=ids=>Array.isArray(ids)&&ids.length<=SHADOW_MAX_ROWS&&new Set(ids).size===ids.length&&ids.every(record);
export function makePreDueMembershipHead(index,aggregate){
 try{
  const ids=index.profiles.map(p=>p.id);
  if(!validScope(ids)||!validMap(index.recoveryProfileMap,ids))return null;
  const head={schema:1,scope:index.scope,base:index.base,observedAt:index.observedAt,aggregate,homePastDueCount:index.homePastDueCount};
  // Keep all existing membership/count/profile/parity checks, but do them
  // while the original writer has the complete index already in memory.
  const snapshot=projectRecoveryShadowInventory(head,index,ids,index.observedAt);
  return {schema:1,scope:index.scope,base:index.base,observedAt:index.observedAt,
   failedIds:snapshot.buckets.failed.rows.map(r=>r.id).sort(),
   pastDueIds:snapshot.buckets.past_due.rows.map(r=>r.id).sort(),
   historicalPastDueRows:makeHistoricalPastDueMembership(index,snapshot.buckets.past_due.rows.map(r=>r.id)),
   profileMap:index.recoveryProfileMap.map(p=>({id:p.id,uuid:p.uuid})).sort((a,b)=>a.id.localeCompare(b.id))};
 }catch{return null;} // a missing private seal must not break Home
}
export function readPreDueMembershipHead(head,profiles,now){
 const ids=profiles.map(p=>p.id).sort(),scope=ids.join(','),row=head?.priorityPreDueMembership;
 if(!validScope(ids)||!row||head.schema!==1||head.scope!==scope||row.schema!==1||row.scope!==scope||
    row.base!==head.base||row.observedAt!==head.observedAt||
    !Number.isSafeInteger(head.observedAt)||head.observedAt>now||now-head.observedAt>=SHADOW_MAX_AGE_MS||
    !validMap(row.profileMap,ids)||!validList(row.failedIds)||!validList(row.pastDueIds)||
    row.failedIds.length+row.pastDueIds.length>SHADOW_MAX_ROWS||
    row.failedIds.length!==countFor(head.aggregate,'attention.failed')||
    row.pastDueIds.length!==countFor(head.aggregate,'attention.past_due')||
    row.pastDueIds.length!==head.homePastDueCount)
  throw Error('predue_head_unverified');
 return {observedAt:head.observedAt,generation:head.base,profiles:ids,profileMap:row.profileMap,historicalPastDueRows:row.historicalPastDueRows,
   buckets:{failed:{rows:row.failedIds.map(id=>({id}))},past_due:{rows:row.pastDueIds.map(id=>({id}))}}};
}
