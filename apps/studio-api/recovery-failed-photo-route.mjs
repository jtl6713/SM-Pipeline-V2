// #4874: first Failed ownership slice. Select only existing approved TikTok
// route failures from the already-warmed Home index. Hints are NOT authority;
// the native metadata-only repair repeats the exact canonical checks under its
// existing approval lock and CAS. No new provider/render/schedule capability.
const rec=v=>typeof v==='string'&&/^rec[A-Za-z0-9]{14}$/.test(v);
const stamp=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)$/.test(v)&&Number.isFinite(Date.parse(v));
const allowedStage=new Set(['TTD0_ROUTE','TTD0_ASSETS']);
const allowedDraft=new Set(['Failed','Retry Pending','Needs Asset Repair']);
const attemptsPrefix='studio/state/recovery-4874/failed-photo-route-v1/';
export const FAILED_ROUTE_HINT_MAX=128;
const EXAMINE_LIMIT=8;
const metadata={httpMetadata:{contentType:'application/json',cacheControl:'private,no-store'}};
const key=id=>attemptsPrefix+id+'.json';
const present=v=>v!=null&&v!==false&&v!==0&&v!==''&&v!=='0';
export function failedPhotoRouteHint(row,profileId){
 const b=row?.error_messages;
 if(!rec(row?.airtable_record_id)||!rec(profileId)||!stamp(row.updated_at)||!stamp(row.scheduled_post_date)||
   row.platform!=='TikTok'||row.platform_output_type!=='TikTok Slideshow'||row.render_status!=='Native Photo Route'||
   row.publish_method!=='Automated'||row.output_status!=='Approved for Publishing'||row.review_status!=='Approved'||
   row.publish_status!=='Failed'||!allowedDraft.has(row.tiktok_draft_status)||!allowedStage.has(b?.Publish_Error_Stage)||
   row.do_not_publish!==false||row.auto_publish_enabled!==true||row.test_run_id||row.publish_hold_reason||
   row.published_at||row.platform_post_url||!stamp(row.studio_scheduled_at)||
   Date.parse(row.studio_scheduled_at)!==Date.parse(row.scheduled_post_date)||
   b?.Studio_3466_Autonomous_Photo_Route_Repair_v1||
   ['Platform_Post_ID','Platform_Media_ID','Manual_Published_URL','TikTok_Draft_Publish_ID','TikTok_Draft_Response_JSON',
    'TikTok_Draft_Delivered_At','TikTok_Draft_Email_Sent_At','Publish_Locked_By','Publish_Locked_At'].some(k=>present(b?.[k])))
  return null;
 return {id:row.airtable_record_id,profileId,revision:row.updated_at,due:row.scheduled_post_date};
}
const validHint=h=>rec(h?.id)&&rec(h?.profileId)&&stamp(h?.revision)&&stamp(h?.due)&&Object.keys(h).length===4;
export function verifiedFailedPhotoRouteHints(hints,failedRows){
 if(!Array.isArray(hints)||hints.length>FAILED_ROUTE_HINT_MAX||!Array.isArray(failedRows))
  throw Error('failed_route_hints_unavailable');
 const ids=new Map(failedRows.map(r=>[r.id,r.profileId]));
 if(ids.size!==failedRows.length||new Set(hints.map(h=>h?.id)).size!==hints.length||
   hints.some(h=>!validHint(h)||ids.get(h.id)!==h.profileId))
  throw Error('failed_route_hint_scope_mismatch');
 return [...hints].sort((a,b)=>Date.parse(a.due)-Date.parse(b.due)||a.id.localeCompare(b.id));
}
// #4874: private generation-bound projection. The existing Home writer
// proves membership while its index is already in memory. A natural Failed
// tick reads only the smaller head (never the whole inventory index).
function failedMemberCount(aggregate){
 const panels=aggregate?.panels;
 if(!Array.isArray(panels))throw Error('failed_route_head_unavailable');
 const counts=panels.flatMap(p=>[p.total,...(p.points||[]),...(p.segments||[]),...(p.extras||[])])
  .filter(p=>p?.drilldown?.metricId==='attention.failed').map(p=>p.count);
 if(counts.length!==1||!Number.isSafeInteger(counts[0])||counts[0]<0)throw Error('failed_route_head_count');
 return counts[0];
}
export function makeFailedPhotoRouteHead(index,aggregate){
 try{
  const members=index.members['attention.failed'],profileIds=new Set(index.profiles.map(p=>p.id));
  const count=failedMemberCount(aggregate);
  if(!Array.isArray(members)||members.length!==count||new Set(members).size!==count)throw Error('failed_route_head_membership');
  const rows=members.map(id=>{
   const row=index.records[id];
   if(!rec(id)||row?.id!==id||row.entity!=='output'||!profileIds.has(row.profileId))throw Error('failed_route_head_membership');
   return {id,profileId:row.profileId};
  });
  const hints=verifiedFailedPhotoRouteHints(index.priorityFailedPhotoRoutes,rows);
  return {schema:1,scope:index.scope,base:index.base,observedAt:index.observedAt,memberCount:count,hints};
 }catch{return null;} // never let a private recovery hint break Home itself
}
export function readFailedPhotoRouteHead(head,profiles){
 const row=head?.priorityFailedPhotoRoutes,ids=new Set(profiles.map(p=>p.id)),scope=[...ids].sort().join(',');
 if(!row||row.schema!==1||head.scope!==scope||row.scope!==head.scope||row.base!==head.base||row.observedAt!==head.observedAt||
   row.memberCount!==failedMemberCount(head.aggregate)||!Array.isArray(row.hints)||row.hints.length>Math.min(FAILED_ROUTE_HINT_MAX,row.memberCount)||
   row.hints.some(h=>!validHint(h)||!ids.has(h.profileId))||new Set(row.hints.map(h=>h.id)).size!==row.hints.length)
  throw Error('failed_route_head_unverified');
 // Membership was sealed while the same exact generation was built. No index
 // fallback, DB query, refresh or new R2 object write; native scope/CAS remain.
 return [...row.hints].sort((a,b)=>Date.parse(a.due)-Date.parse(b.due)||a.id.localeCompare(b.id));
}
const safeSkip=new Set(['cached_revision_changed','cached_profile_changed','scope_or_health_unverified','no_exact_current_approval_or_missing_metadata',
 'source_ownership_unverified','approved_photo_bytes_or_claim_unverified','revision_changed','prior_handoff_claim','prior_first_send_fence','approval_lock_busy']);
const validState=(s,h)=>s?.schema===1&&s.id===h.id&&s.profileId===h.profileId&&stamp(s.revision)&&
 typeof s.token==='string'&&s.token.length>0&&Number.isSafeInteger(s.startedAt)&&
 (s.state==='in_flight'||(s.state==='settled'&&Number.isSafeInteger(s.settledAt)&&
  ((s.outcome==='metadata_repaired'&&Number.isSafeInteger(s.output)&&s.output>0)||
   (s.outcome==='skipped'&&safeSkip.has(s.reason)))));
async function readAttempt(bucket,h){
 const o=await bucket.get(key(h.id));
 if(!o)return null;
 const s=await o.json();
 if(!o.etag||!validState(s,h))throw Error('failed_route_attempt_invalid');
 return {s,e:o.etag};
}
async function writeAttempt(bucket,h,s,etag){
 return Boolean(await bucket.put(key(h.id),JSON.stringify(s),{...metadata,
  onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:'*'}}));
}
const empty=(eligible=0)=>({status:'checked',eligible,examined:0,attempted:0,metadataRepaired:[]});
/** At most 8 small R2 attempt reads and one native action. No blind replays;
 * an ambiguous operation remains fenced even if its revision changes. A
 * settled skip may be reconsidered only on a genuinely changed row revision.
 * A metadata repair is not a verified publication/failure-category exit. */
export async function runFailedPhotoRouteTick({bucket,hints,scheduledAt,repair,verifyScope,healthy=()=>true,now=Date.now,uuid=()=>crypto.randomUUID()}){
 if(!bucket?.get||!bucket?.put||!Array.isArray(hints)||hints.length>FAILED_ROUTE_HINT_MAX||
   hints.some(h=>!validHint(h))||new Set(hints.map(h=>h.id)).size!==hints.length||
   typeof repair!=='function'||typeof verifyScope!=='function'||!healthy()||
   !Number.isSafeInteger(scheduledAt)||scheduledAt>now()||now()-scheduledAt>=60000)return {status:'scope_or_health_unverified'};
 const candidates=hints.filter(h=>Date.parse(h.due)>now()+900000);
 const receipt=empty(candidates.length);
 if(!candidates.length)return receipt;
 const offset=Math.floor(scheduledAt/300000)%candidates.length;
 for(let i=0;i<Math.min(EXAMINE_LIMIT,candidates.length);i++){
  if(!healthy())return {status:'scope_or_health_unverified'};
  const h=candidates[(offset+i)%candidates.length];
  let prior;
  try{prior=await readAttempt(bucket,h);}catch{return {status:'scope_or_health_unverified'};}
  receipt.examined++;
  if(prior&&(prior.s.state==='in_flight'||prior.s.revision===h.revision||prior.s.outcome==='metadata_repaired'))continue;
  // No canonical reads on unchanged hints or idle ticks. Recheck live scope
  // only for the one changed candidate before reserving native work.
  try{if(!await verifyScope()||!healthy())return {status:'scope_or_health_unverified'};}
  catch{return {status:'scope_or_health_unverified'};}
  const claim={schema:1,id:h.id,profileId:h.profileId,revision:h.revision,token:uuid(),startedAt:now(),state:'in_flight'};
  if(!validState(claim,h))return {status:'scope_or_health_unverified'};
  if(!await writeAttempt(bucket,h,claim,prior?.e))return receipt;
  const confirmed=await readAttempt(bucket,h);
  if(!confirmed||JSON.stringify(confirmed.s)!==JSON.stringify(claim))throw Error('failed_route_claim_unconfirmed');
  let native;
  try{
   if(!healthy())native={status:'skipped',reason:'scope_or_health_unverified',publish_actions:0,schedule_actions:0};
   else{receipt.attempted++;native=await repair(h);}
  }
  catch(error){
   // Exact documented busy code is emitted before the native callback
   // starts; all other thrown outcomes stay unsettled, no retry.
   if(error?.code!=='OUTPUT_APPROVAL_LOCK_BUSY')throw Error('failed_route_native_unconfirmed');
   native={status:'skipped',reason:'approval_lock_busy',publish_actions:0,schedule_actions:0};
  }
  if(native?.publish_actions!==0||native?.schedule_actions!==0)throw Error('failed_route_native_unconfirmed');
  let settled;
  if(native.status==='repaired_metadata'&&native.rearm_authorized===false&&Number.isSafeInteger(native.output)&&native.output>0){
   settled={...claim,state:'settled',settledAt:now(),outcome:'metadata_repaired',output:native.output};
   receipt.metadataRepaired.push(h.id);
  }else if(native.status==='skipped'&&safeSkip.has(native.reason))
   settled={...claim,state:'settled',settledAt:now(),outcome:'skipped',reason:native.reason};
  else throw Error('failed_route_native_unconfirmed');
  // An uncertain result or CAS leaves the original claim intact; never
  // repeat the native callback. The operation-specific receipt is durable.
  const latest=await readAttempt(bucket,h);
  if(!latest||JSON.stringify(latest.s)!==JSON.stringify(claim)||!await writeAttempt(bucket,h,settled,latest.e))
   throw Error('failed_route_settlement_unconfirmed');
  const back=await readAttempt(bucket,h);
  if(!back||JSON.stringify(back.s)!==JSON.stringify(settled))throw Error('failed_route_settlement_unconfirmed');
  return receipt;
 }
 return receipt;
}
export function sanitizeFailedPhotoRouteReceipt(result){
 if(!result||result.status!=='checked'||!Number.isSafeInteger(result.eligible)||result.eligible<0||result.eligible>FAILED_ROUTE_HINT_MAX||
   !Number.isSafeInteger(result.examined)||result.examined<0||result.examined>Math.min(EXAMINE_LIMIT,result.eligible)||
   !Number.isSafeInteger(result.attempted)||result.attempted<0||result.attempted>Math.min(1,result.examined)||
   !Array.isArray(result.metadataRepaired)||result.metadataRepaired.length>result.attempted||result.metadataRepaired.some(id=>!rec(id)))
  return {status:'unverified'};
 return {status:'checked',eligible:result.eligible,examined:result.examined,attempted:result.attempted,
  metadataRepaired:result.metadataRepaired,downstreamCompletionVerified:false};
}
