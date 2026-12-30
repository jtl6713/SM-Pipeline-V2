// #4874: the Home "Issues" table reads the same five-minute count as the agent
// cards. It is written from the Home snapshot that was already built, so it adds
// no database read and starts no scan. One small private R2 object.
import {homeApprovedCalendarCounts,homeParkedCounts} from './home-approved-calendar-counts.mjs';
import {homeOutputContribution} from './profile-summary-classification.mjs';
const KEY='studio/state/home-issue-counts-v1.json';
const MAX_AGE_MS=20*60*1000,RECORD=/^rec[A-Za-z0-9]{14}$/;
const FIELDS=['approved_calendar_slots','approved_missing_date','manual','failed','held_past_due','unconfirmed'];
const scopeOf=ids=>[...ids].sort().join(',');
export function makeHomeIssueRows(outputs,profiles,at){
 return profiles.map(p=>{
  const own=(outputs||[]).filter(r=>r.profileId===p.id),calendar=homeApprovedCalendarCounts(own,at);
  let manual=0,failed=0;
  for(const r of own){const c=homeOutputContribution(r,at);manual+=c.manual_action_required;failed+=c.failed_outputs;}
  return {id:p.id,approved_calendar_slots:calendar.slots,approved_missing_date:calendar.missing_date,manual,failed,...homeParkedCounts(own,at)};
 });
}
export async function writeHomeIssueRows(bucket,scope,rows,observedAt){
 return bucket.put(KEY,JSON.stringify({schema:1,scope,observedAt,rows}),{httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}});
}
export async function readHomeIssueRows(bucket,ids,now=Date.now()){
 if(!bucket?.get)return null;
 const object=await bucket.get(KEY);if(!object)return null;
 const d=await object.json();
 if(d?.schema!==1||d.scope!==scopeOf(ids)||!Number.isSafeInteger(d.observedAt)||d.observedAt>now||now-d.observedAt>MAX_AGE_MS||!Array.isArray(d.rows))return null;
 const byId=new Map(d.rows.filter(r=>RECORD.test(r?.id||'')).map(r=>[r.id,r]));
 if(byId.size!==ids.size||[...ids].some(id=>!byId.has(id)||!FIELDS.every(f=>byId.get(id)[f]!==undefined)))return null;
 return {observedAt:d.observedAt,byId};
}
/** Newer issue counts replace only the issue columns; names stay as saved. */
export function overlayHomeIssueRows(rows,issue){
 return rows.map(row=>({...row,...Object.fromEntries(FIELDS.map(f=>[f,issue.byId.get(row.id)[f]]))}));
}
/** Fields to add to a full overview answer, or null when it is already as new. */
export async function currentHomeIssueRows(bucket,body,now=Date.now()){
 const rows=body?.records;if(!Array.isArray(rows)||!rows.length)return null;
 const issue=await readHomeIssueRows(bucket,new Set(rows.map(r=>r.id)),now).catch(()=>null);
 if(!issue||issue.observedAt<=Number(body.snapshot_at||0))return null;
 return {records:overlayHomeIssueRows(rows,issue),issues_at:issue.observedAt};
}
