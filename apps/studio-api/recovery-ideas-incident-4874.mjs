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
export function postIncidentIdeaIds(snapshot,index,scheduledAt,now=Date.now()){
 if(!Number.isSafeInteger(scheduledAt)||scheduledAt>now||now-scheduledAt>=60000||Math.floor(scheduledAt/60000)%5!==0)
   throw Error('restricted_ideas_slot_unverified');
 const rows=snapshot?.buckets?.asset_ready_ideas?.rows;
 if(!Array.isArray(rows)||rows.length>1500||!index?.records)throw Error('restricted_ideas_inventory_unverified');
 const ids=rows.filter(r=>{
   const row=index.records[r.id];
   return row?.id===r.id&&row.profileId===r.profileId&&row.status==='Generated'&&
    /^rec[A-Za-z0-9]{14}$/.test(r.id)&&postIncidentIdeaCreatedAt(row.createdAt,now);
 }).map(r=>r.id).sort();
 if(new Set(ids).size!==ids.length)throw Error('restricted_ideas_inventory_unverified');
 // One exact candidate per five-minute native turn. A stable cohort rotates
 // rather than permanently favoring the first ID. No DB query on an empty hint.
 return ids.length?[ids[Math.floor(scheduledAt/300000)%ids.length]]:[];
}
