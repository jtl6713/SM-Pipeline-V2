import {PRIORITY_TRIAGE} from './recovery-shadow-priority-contract.mjs';
import {projectRecoveryShadowInventory,SHADOW_MAX_AGE_MS,SHADOW_MAX_ROWS} from './recovery-shadow-inventory.mjs';
// #4874 protected Cloudflare observation 51036374977: old source invocation
// 01MADC754P000000000000001A was canceled. Domain effects remain unknown.
// The exact original owner record is preserved by the source admission CAS.
// Only canonical creation strictly after the terminated slot's interval may
// enter the disjoint resumed scope. Cache creation is a selector hint only.
export const IDEAS_CANCEL_EVENT='01MADC754P000000000000001A';
export const IDEAS_CANCEL_SLOT=29964880;
export const IDEAS_CANCEL_STARTED=1797892836736;
export const IDEAS_POST_INCIDENT_START=Date.parse('2026-12-21T22:41:00Z');
export function postIncidentIdeaCreatedAt(date,now=Date.now()){
 return typeof date==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)$/.test(date)&&
  Date.parse(date)>=IDEAS_POST_INCIDENT_START&&Date.parse(date)<=now;
}
const rec=v=>typeof v==='string'&&/^rec[A-Za-z0-9]{14}$/.test(v);
function verifyIdeaSlot(scheduledAt,now){
 if(!Number.isSafeInteger(scheduledAt)||scheduledAt>now||now-scheduledAt>=60000||Math.floor(scheduledAt/60000)%5!==0)
   throw Error('restricted_ideas_slot_unverified');
}
function eligibleIdeaTuples(snapshot,index,now){
 const rows=snapshot?.buckets?.asset_ready_ideas?.rows;
 if(!Array.isArray(rows)||rows.length>SHADOW_MAX_ROWS||!index?.records)throw Error('restricted_ideas_inventory_unverified');
 const candidates=rows.filter(r=>{
   const row=index.records[r.id];
   return row?.id===r.id&&row.profileId===r.profileId&&row.status==='Generated'&&
    rec(r.id)&&postIncidentIdeaCreatedAt(row.createdAt,now);
 }).map(r=>[r.id,r.profileId,index.records[r.id].createdAt]);
 if(new Set(candidates.map(r=>r[0])).size!==candidates.length)throw Error('restricted_ideas_inventory_unverified');
 return candidates;
}
export const POST_INCIDENT_IDEA_BATCH_MAX=10;
function rotateIdeaTuples(candidates,scheduledAt,now){
 // The same sealed index and cutoff authorize only these exact IDs. Rotate
 // the bounded batch, not the whole inventory, so one profile cannot pin it.
 const ids=candidates.filter(r=>postIncidentIdeaCreatedAt(r[2],now)).map(r=>r[0]).sort();
 if(!ids.length)return [];
 const count=Math.min(POST_INCIDENT_IDEA_BATCH_MAX,ids.length);
 const offset=(Math.floor(scheduledAt/300000)*count)%ids.length;
 return Array.from({length:count},(_,i)=>ids[(offset+i)%ids.length]);
}
export function postIncidentIdeaIds(snapshot,index,scheduledAt,now=Date.now()){
 verifyIdeaSlot(scheduledAt,now);
 return rotateIdeaTuples(eligibleIdeaTuples(snapshot,index,now),scheduledAt,now);
}

// The existing warm writer already has the full index in memory. Seal only
// post-cutoff Generated IDs and their creation/scope hints after exactly the
// old four-metric membership, parity and budget checks. Never add an R2 write
// or Supabase field/query. Preserve future-stamped hints until the native
// clock check; do not let the warm clock change selection semantics.
export function makePostIncidentIdeaHead(index,aggregate){
 try{
  const {schema,scope,base,observedAt,homePastDueCount}=index;
  const snapshot=projectRecoveryShadowInventory({schema,scope,base,observedAt,aggregate,homePastDueCount},
   index,index.profiles.map(p=>p.id),observedAt);
  const candidates=eligibleIdeaTuples(snapshot,index,Number.MAX_SAFE_INTEGER);
  const selectedIds=new Set(candidates.map(r=>r[0]));
  const triageCounts=Object.fromEntries(PRIORITY_TRIAGE.asset_ready_ideas.map(k=>[k,0]));
  for(const r of snapshot.buckets.asset_ready_ideas.rows)
   if(selectedIds.has(r.id))triageCounts[Object.hasOwn(triageCounts,r.triage)?r.triage:'unobserved']++;
  return {schema:1,scope,base,observedAt,memberCount:snapshot.buckets.asset_ready_ideas.rawCount,candidates,triageCounts};
 }catch{return null;}
}
export function readPostIncidentIdeaHead(head,profiles,scheduledAt,now=Date.now()){
 verifyIdeaSlot(scheduledAt,now);
 const scopeIds=profiles.map(p=>p.id),scope=[...scopeIds].sort().join(','),row=head?.priorityPostIncidentIdeas;
 const counts=(head?.aggregate?.panels||[]).flatMap(p=>[p.total,...(p.points||[]),...(p.segments||[]),...(p.extras||[])])
   .filter(p=>p?.drilldown?.metricId==='ideas.total').map(p=>p.count);
 if(scopeIds.length!==4||new Set(scopeIds).size!==4||scopeIds.some(id=>!rec(id))||
    !row||row.schema!==1||head.schema!==1||head.scope!==scope||row.scope!==scope||row.base!==head.base||
    !Number.isFinite(row.observedAt)||row.observedAt!==head.observedAt||row.observedAt>now||now-row.observedAt>=SHADOW_MAX_AGE_MS||
    counts.length!==1||!Number.isSafeInteger(counts[0])||counts[0]<0||counts[0]>SHADOW_MAX_ROWS||row.memberCount!==counts[0]||
    !Array.isArray(row.candidates)||row.candidates.length>row.memberCount||
    row.candidates.some(r=>!Array.isArray(r)||r.length!==3||!rec(r[0])||!scopeIds.includes(r[1])||!postIncidentIdeaCreatedAt(r[2],Number.MAX_SAFE_INTEGER))||
    new Set(row.candidates.map(r=>r[0])).size!==row.candidates.length)
  throw Error('restricted_ideas_head_unverified');
 // Same generation was sealed from verified membership. No full index
 // fallback, no refresh, no stale or pre-incident data. Native canonical
 // identity and creation cutoff are still independently verified.
 return rotateIdeaTuples(row.candidates,scheduledAt,now);
}
