// #3289: read-only membership projection for the existing Home V6 ledger.
// These are legacy metric definitions, not a replacement lifecycle policy.
// The caller must supply a complete, authorized, Supabase-derived ledger at
// one version and one clock. No fallback or independent status inference.
import { HOME_PLATFORMS } from './profile-summary-classification.mjs';

const flag=(c,key)=>{
  if(c[key]!==0 && c[key]!==1) throw new Error('Invalid contribution: '+key);
  return c[key]===1;
};
const platformFlag=(c,key,platform)=>{
  if(!c[key] || !HOME_PLATFORMS.every(p=>c[key][p]===0||c[key][p]===1)) throw new Error('Invalid platform contribution: '+key);
  return platform ? c[key][platform]===1 : HOME_PLATFORMS.some(p=>c[key][p]===1);
};
const definitions=Object.freeze({
  'ideas.unpromoted':{kind:'idea',test:c=>flag(c,'ideas_not_in_production')},
  'production.active':{kind:'output',test:c=>flag(c,'in_production')},
  'factory.awaiting_approval':{kind:'output',test:c=>flag(c,'awaiting_approval')},
  'publishing.approved_unpublished':{kind:'output',test:(c,e,q)=>platformFlag(c,'ready_by_platform',q.platform)},
  'publishing.future_calendar':{kind:'output',test:(c,e,q)=>e.approved_future_at>q.observedAt},
  'publishing.past_due_calendar':{kind:'output',test:(c,e,q)=>e.approved_future_at>0&&e.approved_future_at<=q.observedAt},
  'publishing.no_date':{kind:'output',test:c=>flag(c,'approved_missing_date')},
  'publishing.dispatch_queue':{kind:'output',test:(c,e,q)=>platformFlag(c,'scheduled',q.platform)},
  'attention.manual':{kind:'output',test:c=>flag(c,'manual_action_required')},
  'attention.failed':{kind:'output',test:c=>flag(c,'failed_outputs')},
  'attention.overdue_evidence':{kind:'output',test:(c,e,q)=>e.overdue_due_at>0&&e.overdue_due_at<=q.observedAt},
  'attention.unique_legacy_flags':{kind:'output',test:(c,e,q)=>flag(c,'manual_action_required')||flag(c,'failed_outputs')||flag(c,'approved_missing_date')||(e.approved_future_at>0&&e.approved_future_at<=q.observedAt)},
});
export const LEGACY_HOME_METRICS=Object.freeze(Object.keys(definitions));
const id=v=>typeof v==='string'&&/^rec[A-Za-z0-9]{14}$/.test(v);
const stamp=v=>Number.isSafeInteger(v)&&v>=0;

/** Same membership function drives aggregate and paginated record identities.
 * Generation must include ledger revision AND the observation clock.
 * Unsupported scope must fail, not be silently ignored.
 * Returns identities only; canonical record hydration belongs to the caller. */
export function legacyHomeMembership(snapshot,query) {
  if(snapshot?.complete!==true || snapshot?.degraded!==false || snapshot?.source!=='supabase' ||
      !Array.isArray(snapshot.entries) || !Array.isArray(snapshot.profileIds) ||
      !stamp(snapshot.version) || !stamp(snapshot.observedAt) || !snapshot.observedAt)
    throw new Error('Complete verified Supabase ledger required');
  const generation=snapshot.version+':'+snapshot.observedAt;
  if(query?.snapshotGeneration!==generation) throw new Error('Dashboard snapshot changed; refresh required');
  for(const key of Object.keys(query))if(!['metricId','entity','snapshotGeneration','profileId','platform'].includes(key))throw new Error('Unsupported metric scope: '+key);
  const def=Object.hasOwn(definitions,query.metricId)?definitions[query.metricId]:null;
  if(!def||query.entity!==def.kind)throw new Error('Unknown metric or entity mismatch');
  const profiles=new Set(snapshot.profileIds);
  if(!profiles.size || profiles.size!==snapshot.profileIds.length || [...profiles].some(p=>!id(p)))throw new Error('Invalid authorized profiles');
  if(query.profileId!==undefined&&!profiles.has(query.profileId))throw new Error('Profile outside snapshot scope');
  if(query.platform!==undefined&&(def.kind!=='output'||!HOME_PLATFORMS.includes(query.platform)))throw new Error('Unsupported platform scope');
  const seen=new Set(), matches=[];
  for(const e of snapshot.entries){
    if(!e||!['output','idea'].includes(e.kind)||!id(e.record_id)||!profiles.has(e.profile_id)||
        !stamp(e.approved_future_at)||!stamp(e.overdue_due_at))throw new Error('Invalid ledger entry');
    const identity=e.kind+':'+e.record_id;
    if(seen.has(identity))throw new Error('Duplicate ledger identity');
    seen.add(identity);
    if(e.kind!==def.kind||(query.profileId&&query.profileId!==e.profile_id))continue;
    const c=typeof e.contribution==='string'?JSON.parse(e.contribution):e.contribution;
    if(!c||typeof c!=='object')throw new Error('Missing ledger contribution');
    if(query.platform&&c.calendar_platform!==''&&!HOME_PLATFORMS.includes(c.calendar_platform))throw new Error('Platform scope unavailable');
    if(query.platform&&query.platform!==c.calendar_platform)continue;
    if(def.test(c,e,{...query,observedAt:snapshot.observedAt}))matches.push({id:e.record_id,profileId:e.profile_id,entity:e.kind});
  }
  return matches.sort((a,b)=>a.id.localeCompare(b.id));
}
export function legacyHomeCount(snapshot,query){
  return legacyHomeMembership(snapshot,query).length;
}
export function legacyHomePage(snapshot,query,{offset=0,limit=50}={}){
  if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw new Error('Invalid pagination');
  const matches=legacyHomeMembership(snapshot,query);
  return {snapshotGeneration:query.snapshotGeneration,total:matches.length,records:matches.slice(offset,offset+limit),
    nextOffset:offset+limit<matches.length?offset+limit:null};
}
