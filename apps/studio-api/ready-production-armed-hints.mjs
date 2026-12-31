import {validHandoffClock} from "./idea-production-handoff-sla.mjs";

// Bounded private R2 selector for verified arming events. This is not a
// claim, capacity reservation, approval, or new Supabase discovery.
export const ARMED_HINT_KEY="studio/state/ready-production/v1/armed-handoff-hints.json";
export const ARMED_HINT_MAX=16;
// A missed SLA is an unresolved obligation, not a reason to delete its
// exact dispatch pointer. Keep overdue jobs visible during the next hour
// without expanding the existing 16-key cap or fresh-write/wake window.
const TTL=90*60_000, FRESH_WRITE=5*60_000;
const id=v=>typeof v==="string"&&/^rec[A-Za-z0-9]{14}$/.test(v);
const rev=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
const sources=new Set(["selected_vo_acceptance","photo_wait_ready","native_selected_ready","library_selection_ready","storyboard_acceptance","automatic_ez_acceptance","direct_vibe_upload","direct_finished_video_upload","temporary_manual_release"]);
const date=v=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const valid=h=>h&&id(h.idea_id)&&id(h.profile_id)&&(h.request_id===null||id(h.request_id))&&
  sources.has(h.source)&&rev(h.selection_revision)&&date(h.armed_at)&&date(h.eligible_at)&&
  Date.parse(h.eligible_at)>=Date.parse(h.armed_at)&&(!["selected_vo_acceptance","temporary_manual_release"].includes(h.source)||id(h.request_id));
const sameIdentity=(a,b)=>a.idea_id===b.idea_id&&a.profile_id===b.profile_id&&a.request_id===b.request_id&&a.selection_revision===b.selection_revision&&a.source===b.source;
const live=(h,now)=>valid(h)&&Date.parse(h.eligible_at)<=now&&now-Date.parse(h.eligible_at)<TTL;
function validHead(value){return value?.schema===1&&Array.isArray(value.entries)&&value.entries.length<=ARMED_HINT_MAX&&value.entries.every(valid)&&new Set(value.entries.map(h=>h.idea_id)).size===value.entries.length;}
const oldFirst=(a,b)=>Date.parse(a.eligible_at)-Date.parse(b.eligible_at)||a.idea_id.localeCompare(b.idea_id);
function compatible(job,h){
  if(!job||job.schema!=="studio.ready-production.1"||job.idea_id!==h.idea_id||job.profile_id!==h.profile_id||
      (h.request_id&&job.production_request_id&&job.production_request_id!==h.request_id)||
      (job.selected_photo_revision!==undefined&&(h.source!=="selected_vo_acceptance"||job.selected_photo_revision!==h.selection_revision)))return false;
  const c=job.handoff_clock;
  return !c||sameIdentity(c,h);
}
function eligibleJob(job,h,now){
  return compatible(job,h)&&!job.handoff_entry&&["queued","retry_wait"].includes(job.status)&&
    job.owner===null&&job.lease_expires_ms===0&&Number.isSafeInteger(job.next_attempt_ms)&&job.next_attempt_ms<=now;
}
async function readHead(bucket){
  const prior=await bucket.get(ARMED_HINT_KEY);
  if(!prior)return {prior:null,value:{schema:1,entries:[]}};
  const value=JSON.parse(await prior.text());
  if(!prior.etag||!validHead(value))return null;
  return {prior,value};
}
const putHead=(bucket,head,entries)=>bucket.put(ARMED_HINT_KEY,JSON.stringify({schema:1,entries}),{
  httpMetadata:{contentType:"application/json",cacheControl:"private,no-store"},
  onlyIf:head.prior?{etagMatches:head.prior.etag}:{etagDoesNotMatch:"*"},
});
export async function recordArmedReadyHint(bucket,job,clock,now=Date.now()){
  if(!validHandoffClock(clock)||!Number.isFinite(now))return false;
  const h={idea_id:clock.idea_id,profile_id:clock.profile_id,request_id:clock.request_id??null,
    source:clock.source,selection_revision:clock.selection_revision,armed_at:clock.armed_at,eligible_at:clock.eligible_at};
  // Record only recent canonical events, not old discovery timestamps.
  if(!live(h,now)||now-Date.parse(h.eligible_at)>=FRESH_WRITE||!compatible(job,h)||job.handoff_entry||
      !["queued","retry_wait"].includes(job.status)||job.owner!==null||job.lease_expires_ms!==0)return false;
  for(let i=0;i<3;i++){
    const head=await readHead(bucket);if(!head)return false;
    const entries=head.value.entries.filter(x=>live(x,now)),prior=entries.find(x=>x.idea_id===h.idea_id);
    // An unchanged revision never resets its original clock; a changed
    // revision must have a strictly later authoritative arming event.
    if(prior&&(sameIdentity(prior,h)||Date.parse(h.armed_at)<=Date.parse(prior.armed_at)))return sameIdentity(prior,h);
    const next=[...entries.filter(x=>x.idea_id!==h.idea_id),h].sort(oldFirst).slice(0,ARMED_HINT_MAX);
    if(!next.some(x=>sameIdentity(x,h)))return false;
    if(await putHead(bucket,head,next))return true;
  }
  return false;
}
export async function readFreshArmedWakeHint(bucket,identity,now=Date.now()){
  const head=await readHead(bucket);
  return head?.value.entries.find(h=>live(h,now)&&h.source==="selected_vo_acceptance"&&
    h.idea_id===identity?.idea_id&&h.request_id===identity?.request_id&&h.selection_revision===identity?.selection_revision&&
    now-Date.parse(h.armed_at)<60000)||null;
}
export function freshUnboundArmedWake(job,identity,h,now=Date.now()){
  return Boolean(live(h,now)&&h.source==="selected_vo_acceptance"&&h.idea_id===identity?.idea_id&&
    h.request_id===identity?.request_id&&h.selection_revision===identity?.selection_revision&&
    now-Date.parse(h.armed_at)<60000&&job?.selected_photo_revision===undefined&&
    !job.handoff_clock&&eligibleJob(job,h,now));
}
export async function readArmedReadyHints(bucket,jobs,readJob,now=Date.now()){
  const head=await readHead(bucket);if(!head)return [];
  const entries=head.value.entries.filter(x=>live(x,now)),known=new Map((jobs||[]).map(job=>[job.idea_id,job]));
  const settled=new Set(),eligible=[];
  // At most 16 exact R2 keys, four concurrent; use current page snapshots
  // when already present. No canonical read until the normal claim wins.
  for(let i=0;i<entries.length;i+=4){
    const observations=await Promise.allSettled(entries.slice(i,i+4).map(async h=>({h,job:known.get(h.idea_id)||await readJob(h.idea_id)})));
    for(const r of observations){
      if(r.status!=="fulfilled")continue;
      const {h,job}=r.value;
      if(!job)continue; // unknown read is not settlement
      if(!compatible(job,h)||job.handoff_entry||["completed","awaiting_review","blocked"].includes(job.status)){
        settled.add(h.idea_id);continue;
      }
      if(eligibleJob(job,h,now))eligible.push(job);
    }
  }
  const next=entries.filter(h=>!settled.has(h.idea_id));
  // CAS pruning is opportunistic. A concurrent accepted revision always wins.
  if(next.length!==head.value.entries.length)try{await putHead(bucket,head,next);}catch{/* normal queue remains authoritative */}
  return eligible;
}
