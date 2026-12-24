// Pure transition contract. A missing Home member is not resolution evidence.
// The caller must persist this under the existing fenced owner CAS.
import {sanitizeHistoricalPastDueHandoff} from './recovery-past-due-handoff.mjs';
export function reconcileOverdueAccountability(previous, handoff, now) {
 const fresh=sanitizeHistoricalPastDueHandoff(handoff,now);
 if(!fresh) return null;
 if(!Array.isArray(previous)||previous.length>256) return null;
 const entries=new Map();
 for(const row of previous){
  if(!/^rec[A-Za-z0-9]{14}$/.test(row?.id||'')||entries.has(row.id)||
     !Number.isSafeInteger(row.firstSeen)||row.firstSeen>now||
     !Number.isSafeInteger(row.lastSeen)||row.lastSeen<row.firstSeen||row.lastSeen>now||
     !['overdue','verification_required'].includes(row.state))return null;
  entries.set(row.id,{...row,state:'verification_required'});
 }
 for(const row of fresh.rows){
  const prior=entries.get(row.id);
  if(prior&&(prior.profileId!==row.profileId||prior.platform!==row.platform))return null;
  entries.set(row.id,{id:row.id,profileId:row.profileId,platform:row.platform,
   dueAt:row.dueAt,firstSeen:prior?.firstSeen??fresh.observedAt,
   lastSeen:Math.max(prior?.lastSeen??0,fresh.observedAt),state:'overdue'});
 }
 if(entries.size>256)return null;
 return [...entries.values()].sort((a,b)=>a.firstSeen-b.firstSeen||a.id.localeCompare(b.id));
}
