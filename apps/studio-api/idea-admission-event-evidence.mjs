// Exact committed arming events, not authorization. Judy reads this fixed
// bounded R2 receipt and independently joins the canonical Production proof.
import {handoffTimestamp,exactHandoffElapsedMs} from "./authoritative-handoff-timestamp.mjs";
export const IDEA_ARMING_EVENTS_KEY="studio/recovery/idea-arming-events-5787.v1.json";
export const HANDOFF_PROOF_KEY="studio/recovery/handoff-entry-observations-5787.v1.json";
const MAX=32, TTL=5*60000;
const id=v=>typeof v==="string"&&/^rec[A-Za-z0-9]{14}$/.test(v);
const revision=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const sources=new Set(["library_selection_ready","native_selected_ready","photo_wait_ready","storyboard_acceptance","automatic_ez_acceptance","selected_vo_acceptance","temporary_manual_release"]);
const exact=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
export const validArmingEvent=e=>Boolean(e&&id(e.idea_id)&&id(e.profile_id)&&revision(e.selection_revision)&&sources.has(e.source)&&
  (e.request_id===null||id(e.request_id))&&Number.isFinite(handoffTimestamp(e.armed_at)));
const key=e=>[e.idea_id,e.profile_id,e.selection_revision,e.source].join(":");
const validHead=h=>h?.schema===1&&Number.isSafeInteger(h.evicted)&&h.evicted>=0&&Array.isArray(h.events)&&h.events.length<=MAX&&h.events.every(validArmingEvent)&&new Set(h.events.map(key)).size===h.events.length;
export function freshArmingEvent(e,now=Date.now()){
 const t=handoffTimestamp(e?.armed_at);
 return validArmingEvent(e)&&t<=now&&now-t<TTL;
}
export function armingEventFromIdea(idea){
 const f=idea?.fields||{},r=f.Studio_Idea_Arming_Receipt;
 if(r?.schema!=="studio.idea-arming.1"||!validArmingEvent(r)||r.idea_id!==idea.id||!exact(f.Content_Profile,[r.profile_id])||
    f.Studio_Production_Mode!=="automatic"||f.Studio_Hold_At||f.Test_Run_ID||f.Promoted_Content_Record_ID||f["Content Items"]?.length||
    !["Generated","Sent for Review","Approved"].includes(f.Candidate_Status)||!Array.isArray(r.selected_ids)||!r.selected_ids.length||
    !r.selected_ids.every(id)||new Set(r.selected_ids).size!==r.selected_ids.length)return null;
 if(["library_selection_ready","native_selected_ready","photo_wait_ready"].includes(r.source)&&!exact(r.selected_ids,f.Studio_Matched_Media_Assets))return null;
 if(["library_selection_ready","native_selected_ready"].includes(r.source)&&!exact(r.selected_ids,f.Verified_Library_Asset_IDs))return null;
 return r;
}
export function armingEventFromClock(clock){
 if(!clock||clock.automatic_library_arming?.status==="unverified")return null;
 const orig=clock.automatic_library_arming;
 const e={idea_id:clock.idea_id,profile_id:clock.profile_id,
  request_id:orig?null:clock.request_id??null,source:orig?.source??clock.source,
  selection_revision:orig?.selection_revision??clock.selection_revision,armed_at:orig?.armed_at??clock.armed_at};
 return validArmingEvent(e)?e:null;
}
export function sameArmingEvent(a,b){
 return validArmingEvent(a)&&validArmingEvent(b)&&key(a)===key(b)&&a.request_id===b.request_id&&handoffTimestamp(a.armed_at)===handoffTimestamp(b.armed_at);
}
export async function recordIdeaArmingEvent(bucket,event){
 if(!bucket||!validArmingEvent(event))return false;
 const e=Object.fromEntries(["idea_id","profile_id","request_id","source","selection_revision","armed_at"].map(k=>[k,event[k]]));
 for(let i=0;i<3;i++){
  const prior=await bucket.get(IDEA_ARMING_EVENTS_KEY);
  if(prior&&(!prior.etag||prior.size>32768))return false;
  const old=prior?JSON.parse(await prior.text()):{schema:1,evicted:0,events:[]};
  if(!validHead(old))return false;
  const found=old.events.find(x=>key(x)===key(e));
  if(found)return false; // no duplicate exact wake, even across Worker invocations
  const events=[...old.events,e];
  const next={schema:1,evicted:old.evicted+Math.max(0,events.length-MAX),events:events.slice(-MAX)};
  if(await bucket.put(IDEA_ARMING_EVENTS_KEY,JSON.stringify(next),{httpMetadata:{contentType:"application/json"},onlyIf:prior?{etagMatches:prior.etag}:{etagDoesNotMatch:"*"}}))return true;
 }
 return false;
}
// Judy calculates exact elapsed independently. Queue acceptance, a badge,
// an attempted wake, or incomplete fanout never earns a Production pass.
export function verifyIdeaAdmissionEvents(events,proof,now,profiles){
 const unavailable={status:"not_observed",observed:0,within60s:0,late:0,overdueUnverified:0,pending:0,coverageLimited:true,cases:[]};
 if(!validHead(events))return unavailable;
 const validProof=proof?.schema===1&&proof.source==="canonical_promoted_write_response"&&
    [proof.within_target,proof.late,proof.armed_fast_successes??[]].every((a,i)=>Array.isArray(a)&&a.length<=(i===2?16:8));
 const rows=validProof?[...proof.within_target,...proof.late,...(proof.armed_fast_successes??[])]:[];
 const cases=events.events.filter(e=>profiles.includes(e.profile_id)&&handoffTimestamp(e.armed_at)<=now).map(e=>{
  const start=handoffTimestamp(e.armed_at);
  const matching=rows.filter(r=>r?.idea_id===e.idea_id&&r.profile_id===e.profile_id&&
     (!e.request_id||r.request_id===e.request_id)&&r.fully_armed_revision===e.selection_revision&&
     handoffTimestamp(r.fully_armed_at)===start&&id(r.request_id)&&id(r.content_item_id)&&
     Number.isInteger(r.output_count)&&r.output_count>0&&r.output_count<=20&&
     Number.isFinite(handoffTimestamp(r.entered_production_at))&&handoffTimestamp(r.entered_production_at)>=start&&handoffTimestamp(r.entered_production_at)<=now);
  const unique=new Map(matching.map(r=>[JSON.stringify([r.request_id,r.content_item_id,r.entered_production_at,r.output_count]),r]));
  if(unique.size!==1)return {...e,status:exactHandoffElapsedMs(now,start)>=60000?"overdue_unverified":"pending",elapsed_ms:null};
  const r=[...unique.values()][0],elapsed=exactHandoffElapsedMs(handoffTimestamp(r.entered_production_at),start);
  return {...e,request_id:r.request_id,content_item_id:r.content_item_id,output_count:r.output_count,
    entered_production_at:r.entered_production_at,elapsed_ms:elapsed,status:elapsed<60000?"within_60s":"late"};
 });
 const n=status=>cases.filter(r=>r.status===status).length;
 return {status:cases.length?"bounded_independent_receipts":"not_observed",observed:cases.length,within60s:n("within_60s"),late:n("late"),
    overdueUnverified:n("overdue_unverified"),pending:n("pending"),coverageLimited:events.evicted>0||cases.length!==events.events.length||!validProof,evicted:events.evicted,cases};
}
