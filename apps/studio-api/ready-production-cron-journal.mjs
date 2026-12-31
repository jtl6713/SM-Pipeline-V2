import {handoffTimestamp,exactHandoffElapsedMs} from "./authoritative-handoff-timestamp.mjs";
// Retain only the latest meaningful completed dispatch in the existing CAS
// journal. No additional R2 object, read, write, or transaction authority.
const SCHEMA="studio.ready-production.cron.1";
const id=v=>typeof v==="string"&&/^rec[A-Za-z0-9]{14}$/.test(v);
const code=v=>typeof v==="string"&&/^[a-z_]{1,64}$/.test(v);
const time=v=>typeof v==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))?Date.parse(v):null;
const statuses=["within_target","late","awaiting_entry_verification","deadline_passed_entry_unverified","unknown"];
function settlement(row){
  if(row?.schema!==SCHEMA||row.status!=="completed"||row.stage!=="finished"||
     time(row.started_at)===null||time(row.updated_at)===null||time(row.updated_at)<time(row.started_at)||
     !Array.isArray(row.selected)||row.selected.length<1||row.selected.length>2||
     !row.selected.every(id)||new Set(row.selected).size!==row.selected.length||
     !Number.isInteger(row.claimed)||row.claimed<0||row.claimed>row.selected.length||
     !Array.isArray(row.results)||row.results.length!==row.claimed||
     !row.results.every(r=>row.selected.includes(r?.idea_id)&&code(r.status)&&(r.stage===null||code(r.stage)))||
     new Set(row.results.map(r=>r.idea_id)).size!==row.results.length||
     !Array.isArray(row.admission_deferrals)||row.admission_deferrals.length>2||
     !row.admission_deferrals.every(r=>row.selected.includes(r?.idea_id)&&code(r.reason))||
     new Set(row.admission_deferrals.map(r=>r.idea_id)).size!==row.admission_deferrals.length)return null;
  const result={schema:SCHEMA,status:"completed",stage:"finished",started_at:row.started_at,updated_at:row.updated_at,
    selected:[...row.selected],claimed:row.claimed,
    results:row.results.map(r=>({idea_id:r.idea_id,status:r.status,stage:r.stage})),
    admission_deferrals:row.admission_deferrals.map(r=>({idea_id:r.idea_id,reason:r.reason}))};
  if(typeof row.queue_only==="boolean")result.queue_only=row.queue_only;
  const h=row.selected_handoff_sla;
  if(h?.scope==="selected_queue_snapshots_only"&&h.selected===row.selected.length&&Array.isArray(h.jobs)&&
     h.jobs.length===row.selected.length&&h.jobs.every(j=>row.selected.includes(j?.idea_id)&&statuses.includes(j.status))&&
     new Set(h.jobs.map(j=>j.idea_id)).size===row.selected.length){
    const counts=Object.fromEntries(statuses.map(k=>[k,h.jobs.filter(j=>j.status===k).length]));
    if(statuses.every(k=>counts[k]===h[k]))result.selected_handoff_sla={scope:h.scope,selected:h.selected,...counts,
      jobs:h.jobs.map(j=>({idea_id:j.idea_id,status:j.status}))};
  }
  return result;
}
function latest(...rows){
  // A newer start wins irrespective of overlapping completion order. In case
  // of same-start ties retain the most recently settled exact observation.
  return rows.map(settlement).filter(Boolean).sort((a,b)=>time(b.started_at)-time(a.started_at)||time(b.updated_at)-time(a.updated_at))[0]??null;
}
// Retain enough exact, unique real admission receipts for a ten-Idea SLA
// evaluation. No extra Supabase lookup or R2 key; this is part of the existing
// bounded CAS heartbeat, independent of the older eight-sample SLA telemetry.
export function recentCanonicalAdmissions(previous,current){
  const verified=p=>{
    const armed=handoffTimestamp(p?.fully_armed_at),entered=handoffTimestamp(p?.entered_production_at);
    const elapsed=exactHandoffElapsedMs(entered,armed);
    return id(p?.idea_id)&&id(p.request_id)&&id(p.content_item_id)&&Number.isFinite(armed)&&Number.isFinite(entered)&&entered>=armed&&
      Number.isFinite(p.armed_to_production_ms)&&p.armed_to_production_ms===elapsed&&
      p.armed_fast_target_status===(elapsed<60000?"within_target":"late")&&
      Number.isSafeInteger(p.output_count)&&p.output_count>=1&&p.output_count<=20;
  };
  const old=Array.isArray(previous)?previous.slice(0,16):[];
  const fresh=current?.status==="completed"&&Array.isArray(current.canonical_admission?.results)
    ?current.canonical_admission.results.slice(0,10).filter(r=>r.status==="committed"&&r.idea_id===r.proof?.idea_id).map(r=>r.proof):[];
  const ideas=new Set(),requests=new Set();
  return [...old,...fresh].filter(verified).sort((a,b)=>handoffTimestamp(b.entered_production_at)-handoffTimestamp(a.entered_production_at))
    .filter(p=>{if(ideas.has(p.idea_id)||requests.has(p.request_id))return false;ideas.add(p.idea_id);requests.add(p.request_id);return true;})
    .slice(0,16).map(p=>({idea_id:p.idea_id,request_id:p.request_id,content_item_id:p.content_item_id,
      fully_armed_at:p.fully_armed_at,entered_production_at:p.entered_production_at,
      armed_to_production_ms:p.armed_to_production_ms,armed_fast_target_status:p.armed_fast_target_status,output_count:p.output_count}));
}
export function readyProductionCronJournal(prior,current){
  if(current?.schema!==SCHEMA||time(current.started_at)===null||time(current.updated_at)===null)return null;
  const oldStart=time(prior?.started_at),newStart=time(current.started_at);
  const previous=latest(prior,prior?.last_selected_settlement);
  const next=latest(previous,current);
  const receipts=recentCanonicalAdmissions(prior?.recent_canonical_admissions,current);
  const evidence=receipts.length?{recent_canonical_admissions:receipts}:{};
  if(oldStart!==null&&oldStart>newStart){
    // An older overlapping completion may only fill/update the historical
    // settlement, never overwrite newer live state or its timestamp.
    if((!next||JSON.stringify(next)===JSON.stringify(previous))&&JSON.stringify(receipts)===JSON.stringify(prior?.recent_canonical_admissions||[]))return null;
    return {...prior,...(next?{last_selected_settlement:next}:{}),...evidence};
  }
  // Empty completed turns, failures and in-flight stages must not erase a
  // real dispatch. No nested history or unbounded error payload is copied.
  return {...current,...(next?{last_selected_settlement:next}:{}),...evidence};
}

