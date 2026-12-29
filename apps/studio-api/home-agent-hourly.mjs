// Home "Pipeline agents" panel: how many items each agent has in bad condition
// at the end of each hour. Counts come from the Home snapshot that was already
// built, so this adds no database read. History is one small private R2 object.
import {dashboardScope} from './home-dashboard-cache.mjs';
export const AGENT_HOURLY_IDS=Object.freeze(['past_due','failed','ideas','production','quality']);
export const IDEA_IDLE_MS=30*60_000,PRODUCTION_IDLE_MS=60*60_000;
const HOUR=3600_000,SAMPLE_WINDOW_MS=20*60_000,KEEP_HOURS=72;
const READY_IDEAS=new Set(['native_selection_candidate','narrated_selection_candidate','selected_intent_reference']);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const ms=v=>{const n=Date.parse(String(v??''));return Number.isFinite(n)?n:null;};
export function agentAttentionCounts(index){
 const at=index.observedAt,ids=m=>index.members[m];
 const size=(...metrics)=>metrics.every(m=>Array.isArray(ids(m)))?new Set(metrics.flatMap(ids)).size:null;
 const ideas=Array.isArray(ids('ideas.total'))?ids('ideas.total').filter(id=>{
  const changed=ms(index.priorityIdeaRevisions?.[id]);
  return READY_IDEAS.has(index.priorityIdeas?.[id])&&changed!==null&&at-changed>=IDEA_IDLE_MS;
 }).length:null;
 const production=Array.isArray(ids('production.total'))?ids('production.total').filter(id=>{
  const row=index.records[id],state=row?.productionDiagnostic;
  if(!row||state?.owner==='user')return false;
  if(state?.state==='blocked')return true;
  const moved=[ms(row.lastRecordUpdateAt),ms(row.productionRequestEvidence?.jobUpdatedAt)].filter(v=>v!==null);
  return moved.length>0&&at-Math.max(...moved)>=PRODUCTION_IDLE_MS;
 }).length:null;
 return {past_due:count(index.homePastDueCount)?index.homePastDueCount:null,failed:size('attention.failed'),ideas,production,
  // The same list the Factory page shows (quality-attention.mjs).
  quality:Array.isArray(index.qualityAttention)?index.qualityAttention.length:null};
}
// Bump when a count changes meaning: older samples of it then read as missing.
const QUALITY_RULE=2;
const validCounts=c=>c&&AGENT_HOURLY_IDS.every(id=>c[id]===null||count(c[id]));
const pick=c=>Object.fromEntries(AGENT_HOURLY_IDS.map(id=>[id,c[id]]));
const keyFor=async profiles=>(await dashboardScope(profiles)).key+'/agent-hourly.json';
const validEntry=e=>Number.isSafeInteger(e?.hourEnd)&&e.hourEnd%HOUR===0&&Number.isSafeInteger(e.observedAt)&&e.observedAt>=e.hourEnd&&validCounts(e.counts);
async function load(bucket,key){
 const object=await bucket.get(key);
 if(!object)return {entries:[],etag:null};
 const data=await object.json();
 return {entries:data?.schema===1&&Array.isArray(data.entries)?data.entries.filter(validEntry):[],etag:object.etag};
}
// The first snapshot taken in the 20 minutes after an hour closes stands for
// that hour. A missed hour stays missing; it is never filled in later.
export async function recordAgentHourly(bucket,profiles,head){
 if(!bucket?.get||!bucket?.put||!head||!validCounts(head.agentAttention)||!Number.isSafeInteger(head.observedAt))return {status:'unavailable'};
 const hourEnd=Math.floor(head.observedAt/HOUR)*HOUR;
 if(head.observedAt-hourEnd>=SAMPLE_WINDOW_MS)return {status:'outside_window'};
 const key=await keyFor(profiles),{entries,etag}=await load(bucket,key);
 if(entries.some(e=>e.hourEnd>=hourEnd))return {status:'already_recorded'};
 const next=[...entries,{hourEnd,observedAt:head.observedAt,qualityRule:QUALITY_RULE,counts:pick(head.agentAttention)}].slice(-KEEP_HOURS);
 const saved=await bucket.put(key,JSON.stringify({schema:1,entries:next}),{httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'},onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:'*'}});
 return {status:saved?'recorded':'contended',hourEnd};
}
const shown=(entry,id)=>!entry||id==='quality'&&entry.qualityRule!==QUALITY_RULE?null:entry.counts[id];
export async function readAgentHourly(bucket,profiles,now=Date.now()){
 const {entries}=await load(bucket,await keyFor(profiles));
 const current=entries.filter(e=>e.hourEnd<=now).sort((a,b)=>b.hourEnd-a.hourEnd)[0]??null;
 const previous=current?entries.find(e=>e.hourEnd===current.hourEnd-HOUR)??null:null;
 return {hourEnd:current?.hourEnd??null,observedAt:current?.observedAt??null,
  // The newest hour may take a few minutes to arrive after it closes.
  late:!current||now-current.hourEnd>=HOUR+SAMPLE_WINDOW_MS,
  agents:AGENT_HOURLY_IDS.map(id=>({id,current:shown(current,id),previous:shown(previous,id)}))};
}
