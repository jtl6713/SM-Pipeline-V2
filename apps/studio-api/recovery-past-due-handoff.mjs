// #4874 historical Past Due priority handoff. This is ordering evidence only:
// no authorization, new provider call, query, mutation or retry is granted here.
const RECORD=/^rec[A-Za-z0-9]{14}$/;
const PLATFORM=['Facebook','Instagram','TikTok','YouTube'];
export const HISTORICAL_PAST_DUE_MAX=64;
const OWNERSHIP_KEY='studio/state/recovery-4874/priority-admission-v1/past_due.json';
const age=600000;
const unique=values=>new Set(values).size===values.length;
function validRows(rows,profiles,observedAt){
 return Array.isArray(rows)&&rows.length<=HISTORICAL_PAST_DUE_MAX&&unique(rows.map(r=>r?.id))&&
  rows.every(r=>RECORD.test(r?.id||'')&&profiles.includes(r.profileId)&&PLATFORM.includes(r.platform)&&
   Number.isFinite(r.dueAt)&&r.dueAt>0&&r.dueAt<=observedAt);
}
export function makeHistoricalPastDueMembership(index,ids){
 const profiles=index.profiles.map(p=>p.id).sort();
 const rows=ids.map(id=>{
  const r=index.records[id];
  return {id,profileId:r.profileId,platform:r.platform,dueAt:Date.parse(r.scheduledAt)};
 });
 return validRows(rows,profiles,index.observedAt)?rows.sort((a,b)=>a.id.localeCompare(b.id)):null;
}
export function historicalPastDueHandoff(snapshot,now){
 const rows=snapshot.historicalPastDueRows,profiles=snapshot.profiles,
  observedAt=snapshot.observedAt,generation=snapshot.generation;
 const ids=snapshot.buckets.past_due.rows.map(r=>r.id).sort();
 const failed=new Set(snapshot.buckets.failed.rows.map(r=>r.id));
 if(!Array.isArray(profiles)||profiles.length!==4||!unique(profiles)||!profiles.every(p=>RECORD.test(p))||
    typeof generation!=='string'||generation.length===0||generation.length>150||
    !Number.isSafeInteger(observedAt)||observedAt>now||now-observedAt>=age||
    !validRows(rows,profiles,observedAt)||rows.length!==ids.length||ids.some(id=>failed.has(id))||
    rows.map(r=>r.id).sort().some((id,i)=>id!==ids[i]))return null;
 // Exact complete cached membership; no inference of publication from departure.
 return {schema:1,generation,observedAt,profiles:[...profiles].sort(),rows:rows.map(r=>({...r}))};
}
export function sanitizeHistoricalPastDueHandoff(handoff,now){
 if(handoff?.schema!==1||!Array.isArray(handoff.profiles)||handoff.profiles.length!==4||
   !unique(handoff.profiles)||!handoff.profiles.every(p=>RECORD.test(p))||
   typeof handoff.generation!=='string'||handoff.generation.length===0||handoff.generation.length>150||
   !Number.isSafeInteger(handoff.observedAt)||handoff.observedAt>now||now-handoff.observedAt>=age||
   !validRows(handoff.rows,handoff.profiles,handoff.observedAt))return null;
 return {schema:1,generation:handoff.generation,observedAt:handoff.observedAt,
  profiles:[...handoff.profiles],rows:handoff.rows.map(({id,profileId,platform,dueAt})=>({id,profileId,platform,dueAt}))};
}
export async function readHistoricalPastDuePriority(bucket,now=Date.now()){
 if(!bucket?.get)return null;
 try{
  const object=await bucket.get(OWNERSHIP_KEY);
  if(!object||(Number.isFinite(object.size)&&object.size>128000))return null;
  const state=await object.json();
  const receipt=state?.lastReceipt;
  if(state?.schema!==1||state.owner!=='agent'||state.epoch!==2||state.inFlight!==null||
   receipt?.owner!=='agent'||receipt.epoch!==2||receipt.outcome!=='returned'||
   receipt.slot!==state.lastSlot||!Number.isSafeInteger(receipt.at)||receipt.at>now||now-receipt.at>=age||
   receipt.native?.historical?.observedAt>receipt.at)return null;
  return sanitizeHistoricalPastDueHandoff(receipt.native?.historical,now);
 }catch{return null;}
}
// Prioritize exactly the same already-admitted rows. Never expand a legacy
// selector or create placeholders for a missing ID. Recheck the platform and
// exact original scheduled clock; a moved tip is not this handoff.
export function historicalPastDueRank(handoff,row){
 const match=handoff?.rows.find(r=>r.id===row?.airtable_record_id);
 return match&&match.platform===row.platform&&match.dueAt===Date.parse(row.scheduled_post_date)?0:1;
}
export function orderHistoricalPastDueRows(rows,handoff){
 if(!handoff?.rows.length)return rows;
 return [...rows].sort((a,b)=>historicalPastDueRank(handoff,a)-historicalPastDueRank(handoff,b));
}
