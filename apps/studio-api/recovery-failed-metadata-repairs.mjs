// #4874: expanded Failed recovery classes (metadata-only, zero provider side effects).
// Hints are private, generation-bound projections from the already-warmed Home index
// (zero extra DB reads on idle or unchanged ticks). Every native repair repeats all
// canonical checks under withOutputApprovalLock, strict CAS, and post-write readback.
import {renderingReviewHoldPresent} from './rendering-review-publication-hold.mjs';
import {withOutputApprovalLock} from './output-approval-lease.mjs';
import {supabaseRest} from './supabase-pipeline-reads.mjs';
import {FAILED_ROUTE_HINT_MAX} from './recovery-failed-photo-route.mjs';

const rec=v=>typeof v==='string'&&/^rec[A-Za-z0-9]{14}$/.test(v);
const stamp=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|\+00:00)$/.test(v)&&Number.isFinite(Date.parse(v));
const present=v=>v!=null&&v!==false&&v!==0&&v!==''&&v!=='0';
const numericId=v=>typeof v==='string'&&/^\d{6,30}$/.test(v.trim());
const hex64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const JOB_RE=/^job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}$/;
const CLAIM_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[45][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const RENDER_BASE='http://127.0.0.1:3333';
const eq=(k,v)=>k+'=eq.'+encodeURIComponent(v);
const one=a=>Array.isArray(a)&&a.length===1?a[0]:null;
const stableJson=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const same=(a,b)=>stableJson(a)===stableJson(b);
const no=reason=>({status:'skipped',reason,publish_actions:0,schedule_actions:0});

export const FAILED_METADATA_REPAIR_KINDS=Object.freeze([
 'fb_package_revision',
 'fb_reel_poll_reconcile',
 'selected_photo_r5_job_id',
]);
const kindSet=new Set(FAILED_METADATA_REPAIR_KINDS);
const attemptsPrefix='studio/state/recovery-4874/failed-metadata-repair-v1/';
const EXAMINE_LIMIT=8;
const metadata={httpMetadata:{contentType:'application/json',cacheControl:'private,no-store'}};
const attemptKey=id=>attemptsPrefix+id+'.json';

const FB_PKG_RECEIPT='Studio_4874_Failed_FB_Package_Revision_Repair_v1';
const FB_REEL_RECEIPT='Studio_4874_Failed_FB_Reel_Poll_Reconcile_v1';
const R5_JOB_RECEIPT='Studio_4874_Failed_Selected_Photo_R5_Restore_v1';
const BLOCKED_FB_REEL_STAGES=new Set(['FBS4','FBS3_RATE_LIMIT','FB_GRAPH_RATE_LIMIT','FACEBOOK_STORY_RATE_LIMIT_368']);

function renderServerUrlMatchesJob(url,jobId){
 if(typeof url!=='string'||!JOB_RE.test(jobId))return false;
 const prefix=RENDER_BASE+'/out/managed-v1-'+jobId+'-';
 return url.startsWith(prefix)&&/^[a-f0-9]{32}\.mp4$/.test(url.slice(prefix.length));
}

function existingFbReelVideoId(bag){
 const a=String(bag?.FB_Slideshow_Meta_Video_ID||'').trim();
 if(numericId(a))return a;
 const b=String(bag?.Platform_Post_ID||'').trim();
 if(numericId(b))return b;
 return '';
}

export function failedMetadataRepairHint(row,profileId){
 const b=row?.error_messages;
 if(!rec(row?.airtable_record_id)||!rec(profileId)||!stamp(row.updated_at)||!b||typeof b!=='object')return null;
 if(row.test_run_id||row.publish_hold_reason||row.published_at||row.platform_post_url)return null;
 const locked=present(b.Publish_Locked_By)||present(b.Publish_Locked_At);

 // Class 1: Facebook Photo Set stuck at FB2_PUBLISH because FB_Package_Revision is blank
 // while carousel slides already carry ready photos with a single package revision.
 if(row.platform==='Facebook'&&row.platform_output_type==='Facebook Photo Set'&&
   row.render_status==='Native Photo Route'&&row.publish_method==='Automated'&&
   row.output_status==='Approved for Publishing'&&row.review_status==='Approved'&&
   row.publish_status==='Failed'&&row.fb_publish_status==='Retry Pending'&&
   row.do_not_publish===false&&row.auto_publish_enabled===true&&
   !locked&&b.Publish_Error_Stage==='FB2_PUBLISH'&&
   !present(b.FB_Package_Revision)&&!present(b.Platform_Post_ID)&&!b[FB_PKG_RECEIPT]){
  return {id:row.airtable_record_id,profileId,revision:row.updated_at,kind:'fb_package_revision'};
 }

 // Class 2: Facebook Reel Failed/Retry Pending with an existing Meta video ID.
 // Route to read-only FBS4 Graph status polling instead of creating or looping FBS3.
 const reelStage=String(b.Publish_Error_Stage||'').trim().toUpperCase();
 if(row.platform==='Facebook'&&row.platform_output_type==='Facebook Reel'&&
   row.publish_method==='Automated'&&row.output_status==='Approved for Publishing'&&
   row.review_status==='Approved'&&row.publish_status==='Failed'&&
   row.do_not_publish===false&&row.auto_publish_enabled===true&&
   !locked&&(b.FB_Slideshow_Status==='Retry Pending'||b.FB_Slideshow_Status==='Failed')&&
   !BLOCKED_FB_REEL_STAGES.has(reelStage)&&Boolean(existingFbReelVideoId(b))&&!b[FB_REEL_RECEIPT]){
  return {id:row.airtable_record_id,profileId,revision:row.updated_at,kind:'fb_reel_poll_reconcile'};
 }

 // Class 3: Selected-photo render marked Failed during transient R5 upload error with
 // error_messages.Remotion_Job_ID cleared to "" while column remotion_job_id and local
 // status/render URLs remain intact (excluding #4891 rejected completed renders).
 if(row.output_status==='In Production'&&row.render_status==='Failed'&&
   row.do_not_publish!==true&&!row.final_file_url&&!row.studio_preview_url&&
   typeof row.remotion_job_id==='string'&&JOB_RE.test(row.remotion_job_id)&&
   b.Remotion_Job_ID===''&&
   b.Remotion_Status_URL===RENDER_BASE+'/status/'+row.remotion_job_id&&
   renderServerUrlMatchesJob(b.Render_Server_URL,row.remotion_job_id)&&
   b.Final_File_Storage_Status==='Uploading'&&
   !present(b.Remotion_Error_Message)&&
   !b.Studio_4891_Rejected_Completed_Attempt&&!b[R5_JOB_RECEIPT]){
  return {id:row.airtable_record_id,profileId,revision:row.updated_at,kind:'selected_photo_r5_job_id'};
 }

 return null;
}

const validHint=h=>rec(h?.id)&&rec(h?.profileId)&&stamp(h?.revision)&&kindSet.has(h?.kind)&&Object.keys(h).length===4;

export function verifiedFailedMetadataRepairHints(hints,failedRows){
 if(!Array.isArray(hints)||hints.length>FAILED_ROUTE_HINT_MAX||!Array.isArray(failedRows))
  throw Error('failed_metadata_hints_unavailable');
 const ids=new Map(failedRows.map(r=>[r.id,r.profileId]));
 if(ids.size!==failedRows.length||new Set(hints.map(h=>h?.id)).size!==hints.length||
   hints.some(h=>!validHint(h)||ids.get(h.id)!==h.profileId))
  throw Error('failed_metadata_hint_scope_mismatch');
 return [...hints].sort((a,b)=>a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
}

function failedMemberCount(aggregate){
 const panels=aggregate?.panels;
 if(!Array.isArray(panels))throw Error('failed_metadata_head_unavailable');
 const counts=panels.flatMap(p=>[p.total,...(p.points||[]),...(p.segments||[]),...(p.extras||[])])
  .filter(p=>p?.drilldown?.metricId==='attention.failed').map(p=>p.count);
 if(counts.length!==1||!Number.isSafeInteger(counts[0])||counts[0]<0)throw Error('failed_metadata_head_count');
 return counts[0];
}

export function makeFailedMetadataRepairHead(index,aggregate){
 try{
  const members=index.members['attention.failed'],profileIds=new Set(index.profiles.map(p=>p.id));
  const count=failedMemberCount(aggregate);
  if(!Array.isArray(members)||members.length!==count||new Set(members).size!==count)throw Error('failed_metadata_head_membership');
  const rows=members.map(id=>{
   const row=index.records[id];
   if(!rec(id)||row?.id!==id||row.entity!=='output'||!profileIds.has(row.profileId))throw Error('failed_metadata_head_membership');
   return {id,profileId:row.profileId};
  });
  const hints=verifiedFailedMetadataRepairHints(index.priorityFailedMetadataRepairs,rows);
  return {schema:1,scope:index.scope,base:index.base,observedAt:index.observedAt,memberCount:count,hints};
 }catch{return null;}
}

export function readFailedMetadataRepairHead(head,profiles){
 if(head?.priorityFailedMetadataRepairs===undefined)return []; // rollout grace before first warm
 const row=head?.priorityFailedMetadataRepairs,ids=new Set(profiles.map(p=>p.id)),scope=[...ids].sort().join(',');
 if(!row||row.schema!==1||head.scope!==scope||row.scope!==head.scope||row.base!==head.base||row.observedAt!==head.observedAt||
   row.memberCount!==failedMemberCount(head.aggregate)||!Array.isArray(row.hints)||row.hints.length>Math.min(FAILED_ROUTE_HINT_MAX,row.memberCount)||
   row.hints.some(h=>!validHint(h)||!ids.has(h.profileId))||new Set(row.hints.map(h=>h.id)).size!==row.hints.length)
  throw Error('failed_metadata_head_unverified');
 return [...row.hints].sort((a,b)=>a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
}

const safeSkip=new Set([
 'invalid_identity','cached_revision_changed','cached_profile_changed','scope_or_health_unverified',
 'precondition_not_met','slides_unverified','package_revision_mismatch','selected_photo_claim_unverified',
 'revision_changed','approval_lock_busy',
]);
const validState=(s,h)=>s?.schema===1&&s.id===h.id&&s.profileId===h.profileId&&s.kind===h.kind&&stamp(s.revision)&&
 typeof s.token==='string'&&s.token.length>0&&Number.isSafeInteger(s.startedAt)&&
 (s.state==='in_flight'||(s.state==='settled'&&Number.isSafeInteger(s.settledAt)&&
  ((s.outcome==='metadata_repaired'&&Number.isSafeInteger(s.output)&&s.output>0)||
   (s.outcome==='skipped'&&safeSkip.has(s.reason)))));

async function readAttempt(bucket,h){
 const o=await bucket.get(attemptKey(h.id));
 if(!o)return null;
 const s=await o.json();
 if(!o.etag||!validState(s,h))throw Error('failed_metadata_attempt_invalid');
 return {s,e:o.etag};
}
async function writeAttempt(bucket,h,s,etag){
 return Boolean(await bucket.put(attemptKey(h.id),JSON.stringify(s),{...metadata,
  onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:'*'}}));
}

export async function runFailedMetadataRepairTick({bucket,hints,scheduledAt,repair,verifyScope,healthy=()=>true,now=Date.now,uuid=()=>crypto.randomUUID(),examineBudget=EXAMINE_LIMIT}){
 if(!bucket?.get||!bucket?.put||!Array.isArray(hints)||hints.length>FAILED_ROUTE_HINT_MAX||
   hints.some(h=>!validHint(h))||new Set(hints.map(h=>h.id)).size!==hints.length||
   typeof repair!=='function'||typeof verifyScope!=='function'||!healthy()||
   !Number.isSafeInteger(scheduledAt)||scheduledAt>now()||now()-scheduledAt>=60000||
   !Number.isSafeInteger(examineBudget)||examineBudget<0||examineBudget>EXAMINE_LIMIT)
  return {status:'scope_or_health_unverified'};
 const receipt={status:'checked',eligible:hints.length,examined:0,attempted:0,metadataRepaired:[]};
 if(!hints.length||examineBudget===0)return receipt;
 const offset=Math.floor(scheduledAt/300000)%hints.length;
 for(let i=0;i<Math.min(examineBudget,hints.length);i++){
  if(!healthy())return {status:'scope_or_health_unverified'};
  const h=hints[(offset+i)%hints.length];
  let prior;
  try{prior=await readAttempt(bucket,h);}catch{return {status:'scope_or_health_unverified'};}
  receipt.examined++;
  if(prior&&(prior.s.state==='in_flight'||prior.s.revision===h.revision||prior.s.outcome==='metadata_repaired'))continue;
  try{if(!await verifyScope()||!healthy())return {status:'scope_or_health_unverified'};}
  catch{return {status:'scope_or_health_unverified'};}
  const claim={schema:1,id:h.id,profileId:h.profileId,kind:h.kind,revision:h.revision,token:uuid(),startedAt:now(),state:'in_flight'};
  if(!validState(claim,h))return {status:'scope_or_health_unverified'};
  if(!await writeAttempt(bucket,h,claim,prior?.e))return receipt;
  const confirmed=await readAttempt(bucket,h);
  if(!confirmed||JSON.stringify(confirmed.s)!==JSON.stringify(claim))throw Error('failed_metadata_claim_unconfirmed');
  let native;
  try{
   if(!healthy())native=no('scope_or_health_unverified');
   else{receipt.attempted++;native=await repair(h);}
  }catch(error){
   if(error?.code!=='OUTPUT_APPROVAL_LOCK_BUSY')throw Error('failed_metadata_native_unconfirmed');
   native=no('approval_lock_busy');
  }
  if(native?.publish_actions!==0||native?.schedule_actions!==0)throw Error('failed_metadata_native_unconfirmed');
  let settled;
  if(native.status==='repaired_metadata'&&native.rearm_authorized===false&&Number.isSafeInteger(native.output)&&native.output>0){
   settled={...claim,state:'settled',settledAt:now(),outcome:'metadata_repaired',output:native.output};
   receipt.metadataRepaired.push(h.id);
  }else if(native.status==='skipped'&&safeSkip.has(native.reason)){
   settled={...claim,state:'settled',settledAt:now(),outcome:'skipped',reason:native.reason};
  }else throw Error('failed_metadata_native_unconfirmed');
  const latest=await readAttempt(bucket,h);
  if(!latest||JSON.stringify(latest.s)!==JSON.stringify(claim)||!await writeAttempt(bucket,h,settled,latest.e))
   throw Error('failed_metadata_settlement_unconfirmed');
  const back=await readAttempt(bucket,h);
  if(!back||JSON.stringify(back.s)!==JSON.stringify(settled))throw Error('failed_metadata_settlement_unconfirmed');
  return receipt;
 }
 return receipt;
}

const OUTPUT_SELECT='id,airtable_record_id,output_number,content_profile_id,platform,platform_output_type,render_status,publish_method,output_status,review_status,publish_status,fb_publish_status,selected_clip_count,do_not_publish,auto_publish_enabled,test_run_id,publish_hold_reason,published_at,platform_post_url,final_file_url,studio_preview_url,remotion_job_id,remotion_props,publish_next_retry_at,error_messages,updated_at,content_profiles(airtable_record_id)';

async function readCanonicalOutput(rest,rid){
 const rows=await rest('platform_outputs?'+eq('airtable_record_id',rid)+'&select='+encodeURIComponent(OUTPUT_SELECT)+'&limit=2');
 const row=one(rows);
 return row?{row,profileId:row.content_profiles?.airtable_record_id||null}:null;
}

async function sha256Hex(text){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}

function stableWithout(row,keys){
 const skip=new Set(keys);
 return Object.fromEntries(Object.entries(row).filter(([k])=>!skip.has(k)));
}

export async function repairFailedFbPackageRevision(env,hint,{
 rest=(q,o)=>supabaseRest(env,q,o),
 lock=fn=>withOutputApprovalLock(env.STUDIO_MEDIA,hint?.id,fn),
 now=Date.now,healthy=()=>true,
}={}){
 if(!validHint(hint)||hint.kind!=='fb_package_revision')return no('invalid_identity');
 if(!healthy())return no('scope_or_health_unverified');
 return lock(async()=>{
  if(!healthy())return no('scope_or_health_unverified');
  const before=await readCanonicalOutput(rest,hint.id);
  if(!before||before.row.updated_at!==hint.revision)return no('cached_revision_changed');
  if(before.profileId!==hint.profileId)return no('cached_profile_changed');
  const r=before.row,b=r.error_messages||{};
  if(!failedMetadataRepairHint(r,before.profileId)||failedMetadataRepairHint(r,before.profileId)?.kind!=='fb_package_revision')
   return no('precondition_not_met');
  if(renderingReviewHoldPresent(k=>b[k])||b.SM_2618_Creative_QA_Hold?.publishing_permitted===false)
   return no('precondition_not_met');
  const slidesQuery='carousel_slides?deleted_from_carousel=eq.false&fields=cs.'+
   encodeURIComponent(JSON.stringify({'Platform Output':[hint.id]}))+
   '&select=id,airtable_record_id,current_order,deleted_from_carousel,fields&order=current_order.asc&limit=40';
  const slides=await rest(slidesQuery);
  if(!Array.isArray(slides)||slides.length<1||slides.length>=40)return no('slides_unverified');
  if(Number.isInteger(r.selected_clip_count)&&r.selected_clip_count>0&&slides.length!==r.selected_clip_count)
   return no('slides_unverified');
  const revisions=new Set(),fragments=[];
  for(const s of slides){
   const f=s?.fields||{};
   if(s?.deleted_from_carousel===true||f['Deleted From Carousel']===true)return no('slides_unverified');
   if(!Array.isArray(f['Platform Output'])||!f['Platform Output'].includes(hint.id))return no('slides_unverified');
   if(f.FB_Photo_Status!=='Ready'||!numericId(String(f.FB_Photo_ID||'')))return no('slides_unverified');
   const rev=String(f.FB_Photo_Package_Revision||'').trim();
   if(!hex64(rev))return no('slides_unverified');
   const frag=String(f.Shared_Asset_Revision||'').trim()||String(f.Asset_4x5_Public_URL||'').trim();
   if(!frag||(!String(f.Shared_Asset_Revision||'').trim()&&!frag.startsWith('https://media.chicagoshining.com/')))
    return no('slides_unverified');
   revisions.add(rev);
   fragments.push(frag);
  }
  if(revisions.size!==1)return no('package_revision_mismatch');
  const [slideRevision]=revisions;
  const computed=await sha256Hex(fragments.join('|'));
  if(computed!==slideRevision)return no('package_revision_mismatch');
  if(!healthy())return no('scope_or_health_unverified');
  const latest=await readCanonicalOutput(rest,hint.id);
  if(!latest||!same(latest,before))return no('revision_changed');
  const at=new Date(now()).toISOString();
  const receipt={
   version:'4874-failed-fb-package-revision-v1',at,output_record_id:hint.id,
   slide_count:slides.length,package_revision:slideRevision,provider_writes:0,rearm_authorized:false,
  };
  const mutation={
   publish_next_retry_at:at,
   error_messages:{...b,FB_Package_Revision:slideRevision,[FB_PKG_RECEIPT]:receipt},
   updated_at:at,
  };
  const path='platform_outputs?'+eq('id',r.id)+'&'+eq('airtable_record_id',hint.id)+'&'+eq('updated_at',r.updated_at)+
   '&publish_status=eq.Failed&fb_publish_status=eq.Retry%20Pending&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing'+
   '&do_not_publish=eq.false&publish_hold_reason=is.null&published_at=is.null&platform_post_url=is.null&test_run_id=is.null&select=id';
  if(!healthy())return no('scope_or_health_unverified');
  const changed=await rest(path,{method:'PATCH',body:mutation,headers:{Prefer:'return=representation'}});
  if(one(changed)?.id!==r.id)return no('commit_not_confirmed');
  const after=await readCanonicalOutput(rest,hint.id);
  if(!after||!same(stableWithout(after.row,['publish_next_retry_at','error_messages','updated_at']),stableWithout(r,['publish_next_retry_at','error_messages','updated_at']))||
    !same(after.row.error_messages,mutation.error_messages))throw Error('fb_package_revision_readback_unconfirmed');
  return {status:'repaired_metadata',output:r.output_number,publish_actions:0,schedule_actions:0,rearm_authorized:false};
 });
}

export async function repairFailedFbReelPollReconcile(env,hint,{
 rest=(q,o)=>supabaseRest(env,q,o),
 lock=fn=>withOutputApprovalLock(env.STUDIO_MEDIA,hint?.id,fn),
 now=Date.now,healthy=()=>true,
}={}){
 if(!validHint(hint)||hint.kind!=='fb_reel_poll_reconcile')return no('invalid_identity');
 if(!healthy())return no('scope_or_health_unverified');
 return lock(async()=>{
  if(!healthy())return no('scope_or_health_unverified');
  const before=await readCanonicalOutput(rest,hint.id);
  if(!before||before.row.updated_at!==hint.revision)return no('cached_revision_changed');
  if(before.profileId!==hint.profileId)return no('cached_profile_changed');
  const r=before.row,b=r.error_messages||{};
  if(failedMetadataRepairHint(r,before.profileId)?.kind!=='fb_reel_poll_reconcile')return no('precondition_not_met');
  if(renderingReviewHoldPresent(k=>b[k])||b.SM_2618_Creative_QA_Hold?.publishing_permitted===false)
   return no('precondition_not_met');
  const videoId=existingFbReelVideoId(b);
  if(!numericId(videoId))return no('precondition_not_met');
  const latest=await readCanonicalOutput(rest,hint.id);
  if(!latest||!same(latest,before))return no('revision_changed');
  const at=new Date(now()).toISOString();
  const receipt={
   version:'4874-failed-fb-reel-poll-reconcile-v1',at,output_record_id:hint.id,
   video_id:videoId,prior_slideshow_status:b.FB_Slideshow_Status,prior_stage:b.Publish_Error_Stage||'',
   provider_writes:0,rearm_authorized:false,
  };
  const mutation={
   error_messages:{...b,FB_Slideshow_Status:'Reel Processing',[FB_REEL_RECEIPT]:receipt},
   updated_at:at,
  };
  const path='platform_outputs?'+eq('id',r.id)+'&'+eq('airtable_record_id',hint.id)+'&'+eq('updated_at',r.updated_at)+
   '&publish_status=eq.Failed&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing'+
   '&do_not_publish=eq.false&publish_hold_reason=is.null&published_at=is.null&platform_post_url=is.null&test_run_id=is.null&select=id';
  if(!healthy())return no('scope_or_health_unverified');
  const changed=await rest(path,{method:'PATCH',body:mutation,headers:{Prefer:'return=representation'}});
  if(one(changed)?.id!==r.id)return no('commit_not_confirmed');
  const after=await readCanonicalOutput(rest,hint.id);
  if(!after||!same(stableWithout(after.row,['error_messages','updated_at']),stableWithout(r,['error_messages','updated_at']))||
    !same(after.row.error_messages,mutation.error_messages))throw Error('fb_reel_poll_reconcile_readback_unconfirmed');
  return {status:'repaired_metadata',output:r.output_number,publish_actions:0,schedule_actions:0,rearm_authorized:false};
 });
}

export async function repairFailedSelectedPhotoR5JobId(env,hint,{
 rest=(q,o)=>supabaseRest(env,q,o),
 lock=fn=>withOutputApprovalLock(env.STUDIO_MEDIA,hint?.id,fn),
 now=Date.now,healthy=()=>true,
}={}){
 if(!validHint(hint)||hint.kind!=='selected_photo_r5_job_id')return no('invalid_identity');
 if(!healthy())return no('scope_or_health_unverified');
 return lock(async()=>{
  if(!healthy())return no('scope_or_health_unverified');
  const before=await readCanonicalOutput(rest,hint.id);
  if(!before||before.row.updated_at!==hint.revision)return no('cached_revision_changed');
  if(before.profileId!==hint.profileId)return no('cached_profile_changed');
  const r=before.row,b=r.error_messages||{},props=r.remotion_props;
  if(failedMetadataRepairHint(r,before.profileId)?.kind!=='selected_photo_r5_job_id')return no('precondition_not_met');
  if(renderingReviewHoldPresent(k=>b[k]))return no('precondition_not_met');
  const claim=b.Studio_Selected_Photo_Render_Claim;
  const marker=props?.studio_selected_photo_admission_v1;
  if(!claim||typeof claim!=='object'||!marker||typeof marker!=='object'||
    claim.schema!=='studio.selected-photo.render-claim.1'||claim.state!=='attached'||
    claim.job_id!==r.remotion_job_id||claim.status_url!==b.Remotion_Status_URL||
    typeof claim.claim_id!=='string'||!CLAIM_RE.test(claim.claim_id)||
    marker.claim_id!==claim.claim_id||!hex64(marker.snapshot_sha256))
   return no('selected_photo_claim_unverified');
  const latest=await readCanonicalOutput(rest,hint.id);
  if(!latest||!same(latest,before))return no('revision_changed');
  const at=new Date(now()).toISOString();
  const receipt={
   version:'4874-failed-selected-photo-r5-restore-v1',at,output_record_id:hint.id,
   job_id:r.remotion_job_id,claim_id:claim.claim_id,provider_writes:0,rearm_authorized:false,
  };
  const mutation={
   render_status:'Rendering',
   error_messages:{...b,Remotion_Job_ID:r.remotion_job_id,[R5_JOB_RECEIPT]:receipt},
   updated_at:at,
  };
  const path='platform_outputs?'+eq('id',r.id)+'&'+eq('airtable_record_id',hint.id)+'&'+eq('updated_at',r.updated_at)+
   '&render_status=eq.Failed&output_status=eq.In%20Production&final_file_url=is.null&studio_preview_url=is.null'+
   '&or=(do_not_publish.is.null,do_not_publish.eq.false)&publish_hold_reason=is.null&published_at=is.null&platform_post_url=is.null&test_run_id=is.null&select=id';
  if(!healthy())return no('scope_or_health_unverified');
  const changed=await rest(path,{method:'PATCH',body:mutation,headers:{Prefer:'return=representation'}});
  if(one(changed)?.id!==r.id)return no('commit_not_confirmed');
  const after=await readCanonicalOutput(rest,hint.id);
  if(!after||after.row.render_status!=='Rendering'||
    !same(stableWithout(after.row,['render_status','error_messages','updated_at']),stableWithout(r,['render_status','error_messages','updated_at']))||
    !same(after.row.error_messages,mutation.error_messages))throw Error('selected_photo_r5_restore_readback_unconfirmed');
  return {status:'repaired_metadata',output:r.output_number,publish_actions:0,schedule_actions:0,rearm_authorized:false};
 });
}

export async function repairFailedMetadataCandidate(env,hint,options={}){
 if(!validHint(hint))return no('invalid_identity');
 if(hint.kind==='fb_package_revision')return repairFailedFbPackageRevision(env,hint,options);
 if(hint.kind==='fb_reel_poll_reconcile')return repairFailedFbReelPollReconcile(env,hint,options);
 if(hint.kind==='selected_photo_r5_job_id')return repairFailedSelectedPhotoR5JobId(env,hint,options);
 return no('invalid_identity');
}
