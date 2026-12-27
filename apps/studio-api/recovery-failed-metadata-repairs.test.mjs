import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
 failedMetadataRepairHint,
 verifiedFailedMetadataRepairHints,
 makeFailedMetadataRepairHead,
 readFailedMetadataRepairHead,
 runFailedMetadataRepairTick,
 repairFailedFbPackageRevision,
 repairFailedFbReelPollReconcile,
 repairFailedSelectedPhotoR5JobId,
 repairFailedMetadataCandidate,
} from './recovery-failed-metadata-repairs.mjs';
import {sanitizeFailedPhotoRouteReceipt} from './recovery-failed-photo-route.mjs';

const at=Date.parse('2026-12-27T15:45:00Z');
const profileId='recF7UAn0LkMZZrWZ';
const id1='recYwmeX3Oke0hYXR';
const id2='reciXxpJGeslcmiu2';
const id3='recpmplI5A2tF54Si';
const rev='2026-12-27T15:00:01.123456Z';
const jobId='job-20261223231534-c6b7d898-cb2f538691eb0f356c8f6d681de84c3b';
const claimId='15c49ba7-10d0-438a-b2d2-32a4a6f7f5fa';
const sha64='cc45b2c74f6d71ff5a3e5ef1f2a2daf5879c482121c7013d7150f91b079ea577';
const sha256=s=>crypto.createHash('sha256').update(s).digest('hex');

const fbPhotoRow=(over={})=>({
 id:'00000000-0000-4000-8000-000000000001',
 airtable_record_id:id1,
 output_number:10746,
 content_profile_id:'aa4b857d-e588-46aa-97ba-77cdd3c25dff',
 content_profiles:{airtable_record_id:profileId},
 updated_at:rev,
 platform:'Facebook',
 platform_output_type:'Facebook Photo Set',
 render_status:'Native Photo Route',
 publish_method:'Automated',
 output_status:'Approved for Publishing',
 review_status:'Approved',
 publish_status:'Failed',
 fb_publish_status:'Retry Pending',
 selected_clip_count:2,
 do_not_publish:false,
 auto_publish_enabled:true,
 test_run_id:null,
 publish_hold_reason:null,
 published_at:null,
 platform_post_url:null,
 publish_next_retry_at:null,
 error_messages:{Publish_Error_Stage:'FB2_PUBLISH',Publish_Error_Message:'FB2 expected 2 ready Facebook photo IDs; found 0.'},
 ...over,
});

const fbReelRow=(over={})=>({
 id:'00000000-0000-4000-8000-000000000002',
 airtable_record_id:id2,
 output_number:13887,
 content_profile_id:'aa4b857d-e588-46aa-97ba-77cdd3c25dff',
 content_profiles:{airtable_record_id:profileId},
 updated_at:rev,
 platform:'Facebook',
 platform_output_type:'Facebook Reel',
 render_status:'Rendered',
 publish_method:'Automated',
 output_status:'Approved for Publishing',
 review_status:'Approved',
 publish_status:'Failed',
 fb_publish_status:'Retry Pending',
 do_not_publish:false,
 auto_publish_enabled:true,
 test_run_id:null,
 publish_hold_reason:null,
 published_at:null,
 platform_post_url:null,
 error_messages:{
  FB_Slideshow_Status:'Retry Pending',
  FB_Slideshow_Meta_Video_ID:'1513134713651695',
  Platform_Post_ID:'1513134713651695',
  Publish_Error_Stage:'RESCUE_SKIP',
 },
 ...over,
});

const r5Row=(over={})=>({
 id:'00000000-0000-4000-8000-000000000003',
 airtable_record_id:id3,
 output_number:14177,
 content_profile_id:'63c2e81b-0cd1-423d-a033-11366e69bdee',
 content_profiles:{airtable_record_id:profileId},
 updated_at:rev,
 platform:'Facebook',
 platform_output_type:'Facebook Story',
 output_status:'In Production',
 render_status:'Failed',
 review_status:null,
 publish_status:'Not Ready',
 do_not_publish:false,
 test_run_id:null,
 publish_hold_reason:null,
 published_at:null,
 platform_post_url:null,
 final_file_url:null,
 studio_preview_url:null,
 remotion_job_id:jobId,
 remotion_props:{studio_selected_photo_admission_v1:{claim_id:claimId,snapshot_sha256:sha64}},
 error_messages:{
  Remotion_Job_ID:'',
  Remotion_Status_URL:'http://127.0.0.1:3333/status/'+jobId,
  Render_Server_URL:'http://127.0.0.1:3333/out/managed-v1-'+jobId+'-19ca0f2c940e354a20b9a8dcf1f862b5.mp4',
  Final_File_Storage_Status:'Uploading',
  Final_File_Error_Message:'database is locked',
  Studio_Selected_Photo_Render_Claim:{
   schema:'studio.selected-photo.render-claim.1',
   state:'attached',
   claim_id:claimId,
   job_id:jobId,
   status_url:'http://127.0.0.1:3333/status/'+jobId,
  },
 },
 ...over,
});

const bucket=()=>{
 const data=new Map();let n=0;
 return {
  data,
  get:async k=>{const v=data.get(k);return v?{etag:v.etag,json:async()=>JSON.parse(v.body)}:null;},
  put:async(k,body,{onlyIf})=>{
   const old=data.get(k);
   if(onlyIf.etagMatches?old?.etag!==onlyIf.etagMatches:!!old)return null;
   data.set(k,{body,etag:String(++n)});
   return {etag:String(n)};
  },
 };
};

test('hint extraction classifies all 3 recoverable failure classes and rejects fenced/ambiguous rows',()=>{
 assert.deepEqual(failedMetadataRepairHint(fbPhotoRow(),profileId),{id:id1,profileId,revision:rev,kind:'fb_package_revision'});
 assert.deepEqual(failedMetadataRepairHint(fbReelRow(),profileId),{id:id2,profileId,revision:rev,kind:'fb_reel_poll_reconcile'});
 assert.deepEqual(failedMetadataRepairHint(r5Row(),profileId),{id:id3,profileId,revision:rev,kind:'selected_photo_r5_job_id'});

 // #13265 fence (FB2R_RECONCILE) and existing FB_Package_Revision / Platform_Post_ID must not match
 assert.equal(failedMetadataRepairHint(fbPhotoRow({error_messages:{Publish_Error_Stage:'FB2R_RECONCILE'}}),profileId),null);
 assert.equal(failedMetadataRepairHint(fbPhotoRow({error_messages:{Publish_Error_Stage:'FB2_PUBLISH',FB_Package_Revision:sha64}}),profileId),null);
 assert.equal(failedMetadataRepairHint(fbPhotoRow({error_messages:{Publish_Error_Stage:'FB2_PUBLISH',Platform_Post_ID:'12345678'}}),profileId),null);
 assert.equal(failedMetadataRepairHint(fbPhotoRow({do_not_publish:true}),profileId),null);
 assert.equal(failedMetadataRepairHint(fbPhotoRow({publish_hold_reason:'owner'}),profileId),null);

 // FBS4 terminal and rate-limit stages must never loop
 for(const stage of ['FBS4','FBS3_RATE_LIMIT','FB_GRAPH_RATE_LIMIT','FACEBOOK_STORY_RATE_LIMIT_368']){
  assert.equal(failedMetadataRepairHint(fbReelRow({error_messages:{...fbReelRow().error_messages,Publish_Error_Stage:stage}}),profileId),null,stage);
 }
 assert.equal(failedMetadataRepairHint(fbReelRow({error_messages:{FB_Slideshow_Status:'Retry Pending',Publish_Error_Stage:'FBS3'}}),profileId),null);

 // #13018 rejected completed render & Remotion terminal errors stay fenced
 assert.equal(failedMetadataRepairHint(r5Row({error_messages:{...r5Row().error_messages,Studio_4891_Rejected_Completed_Attempt:{reason:'mismatch'}}}),profileId),null);
 assert.equal(failedMetadataRepairHint(r5Row({error_messages:{...r5Row().error_messages,Remotion_Error_Message:'Chrome crashed'}}),profileId),null);
 assert.equal(failedMetadataRepairHint(r5Row({do_not_publish:true}),profileId),null);
 assert.equal(failedMetadataRepairHint(r5Row({final_file_url:'https://drive.google.com/file/d/abc/view'}),profileId),null);
 assert.equal(failedMetadataRepairHint(r5Row({error_messages:{...r5Row().error_messages,Remotion_Job_ID:jobId}}),profileId),null);
});

test('generation-bound head seals membership, rejects tampering, and handles pre-upgrade rollout gracefully',()=>{
 const profiles=[{id:profileId}],scope=profileId,base=String(at)+'-00000000-0000-4000-8000-000000000001';
 const aggregate={panels:[{segments:[{count:2,drilldown:{metricId:'attention.failed'}}]}]};
 const h1=failedMetadataRepairHint(fbPhotoRow(),profileId);
 const h2=failedMetadataRepairHint(fbReelRow(),profileId);
 const index={
  schema:1,scope,base,observedAt:at,profiles,
  records:{[id1]:{id:id1,entity:'output',profileId},[id2]:{id:id2,entity:'output',profileId}},
  members:{'attention.failed':[id1,id2]},
  priorityFailedMetadataRepairs:[h2,h1],
 };
 const projected=makeFailedMetadataRepairHead(index,aggregate);
 assert.deepEqual(projected.hints,[h1,h2]);
 const head={schema:1,scope,base,observedAt:at,aggregate,priorityFailedMetadataRepairs:projected};
 assert.deepEqual(readFailedMetadataRepairHead(head,profiles),[h1,h2]);
 // Pre-upgrade head without priorityFailedMetadataRepairs returns [] cleanly
 assert.deepEqual(readFailedMetadataRepairHead({schema:1,scope,base,observedAt:at,aggregate},profiles),[]);
 // Explicit null or tampered head throws
 for(const bad of [
  {...head,priorityFailedMetadataRepairs:null},
  {...head,base:'changed'},
  {...head,priorityFailedMetadataRepairs:{...projected,memberCount:1}},
  {...head,priorityFailedMetadataRepairs:{...projected,hints:[{...h1,kind:'unknown'}]}},
  {...head,priorityFailedMetadataRepairs:{...projected,hints:[h1,h1]}},
 ])assert.throws(()=>readFailedMetadataRepairHead(bad,profiles));
 assert.throws(()=>verifiedFailedMetadataRepairHints([h1],[{id:id1,profileId:'recCCCCCCCCCCCCCC'}]),/scope_mismatch/);
});

test('tick machine honors examine budget, zero DB reads on unchanged skips, and no-replay on ambiguous failure',async()=>{
 const b=bucket(),h1=failedMetadataRepairHint(fbPhotoRow(),profileId),h2=failedMetadataRepairHint(fbReelRow(),profileId);
 let scopes=0,repairs=0;
 const verifyScope=async()=>{scopes++;return true;};
 const skip={status:'skipped',reason:'precondition_not_met',publish_actions:0,schedule_actions:0};
 const ok={status:'repaired_metadata',output:10746,publish_actions:0,schedule_actions:0,rearm_authorized:false};

 // Zero examine budget performs no reads or actions
 const zero=await runFailedMetadataRepairTick({bucket:b,hints:[h1],scheduledAt:at,now:()=>at,verifyScope,repair:()=>assert.fail('no work'),examineBudget:0});
 assert.deepEqual(zero,{status:'checked',eligible:1,examined:0,attempted:0,metadataRepaired:[]});
 assert.equal(scopes,0);

 // First run skips -> settles; second run with same revision does zero scope reads
 const r1=await runFailedMetadataRepairTick({bucket:b,hints:[h1],scheduledAt:at,now:()=>at,verifyScope,repair:async()=>{repairs++;return skip;}});
 assert.equal(r1.attempted,1);assert.equal(scopes,1);assert.equal(repairs,1);
 const r2=await runFailedMetadataRepairTick({bucket:b,hints:[h1],scheduledAt:at,now:()=>at,verifyScope,repair:async()=>{repairs++;return skip;}});
 assert.equal(r2.attempted,0);assert.equal(scopes,1);assert.equal(repairs,1);

 // Positive repair records ID and sanitizes cleanly under shared Failed receipt sanitizer
 const b2=bucket();
 const r3=await runFailedMetadataRepairTick({bucket:b2,hints:[h1,h2],scheduledAt:at,now:()=>at,verifyScope:async()=>true,repair:async()=>ok});
 assert.equal(r3.attempted,1);assert.equal(r3.metadataRepaired.length,1);
 assert.equal(sanitizeFailedPhotoRouteReceipt(r3).status,'checked');

 // Ambiguous throw leaves claim in_flight and blocks replay even on revision change
 const b3=bucket();
 await assert.rejects(runFailedMetadataRepairTick({bucket:b3,hints:[h1],scheduledAt:at,now:()=>at,verifyScope:async()=>true,repair:async()=>{throw Error('network lost');}}),/unconfirmed/);
 const r4=await runFailedMetadataRepairTick({bucket:b3,hints:[{...h1,revision:'2026-12-27T15:05:00Z'}],scheduledAt:at,now:()=>at,verifyScope:async()=>true,repair:()=>assert.fail('no replay')});
 assert.equal(r4.attempted,0);
});

test('repairFailedFbPackageRevision verifies SHA-256 against slide URLs and backfills FB_Package_Revision under CAS',async()=>{
 const urls=[
  'https://media.chicagoshining.com/studio/previews/lettered/recYwmeX3Oke0hYXR/0.jpg',
  'https://media.chicagoshining.com/studio/previews/lettered/recYwmeX3Oke0hYXR/1.jpg',
 ];
 const expectedRev=sha256(urls.join('|'));
 let row=fbPhotoRow();
 const slides=urls.map((u,i)=>({
  id:'slide-'+i,airtable_record_id:'recSlide'+String(i).padStart(9,'0'),current_order:i+1,deleted_from_carousel:false,
  fields:{'Platform Output':[id1],FB_Photo_Status:'Ready',FB_Photo_ID:'12214469654146705'+i,Asset_4x5_Public_URL:u,FB_Photo_Package_Revision:expectedRev},
 }));
 const rest=async(q,o={})=>{
  if(q.startsWith('platform_outputs?')&&o.method==='PATCH'){
   assert.match(q,/publish_status=eq\.Failed/);
   assert.match(q,/fb_publish_status=eq\.Retry%20Pending/);
   row={...row,...o.body};
   return [{id:row.id}];
  }
  if(q.startsWith('platform_outputs?'))return [structuredClone(row)];
  if(q.startsWith('carousel_slides?'))return slides;
  throw Error('unexpected query '+q);
 };
 const hint=failedMetadataRepairHint(row,profileId);
 const res=await repairFailedFbPackageRevision({},hint,{rest,lock:fn=>fn(),now:()=>at});
 assert.deepEqual(res,{status:'repaired_metadata',output:10746,publish_actions:0,schedule_actions:0,rearm_authorized:false});
 assert.equal(row.error_messages.FB_Package_Revision,expectedRev);
 assert.equal(row.error_messages.Studio_4874_Failed_FB_Package_Revision_Repair_v1.package_revision,expectedRev);

 // Mismatched slide revision hash is rejected without writing
 const badSlides=slides.map(s=>({...s,fields:{...s.fields,FB_Photo_Package_Revision:'0'.repeat(64)}}));
 let wrote=false;
 const badRest=async(q,o={})=>{
  if(o.method==='PATCH'){wrote=true;return [];}
  if(q.startsWith('platform_outputs?'))return [fbPhotoRow()];
  if(q.startsWith('carousel_slides?'))return badSlides;
 };
 const skipped=await repairFailedFbPackageRevision({},hint,{rest:badRest,lock:fn=>fn(),now:()=>at});
 assert.equal(skipped.status,'skipped');assert.equal(skipped.reason,'package_revision_mismatch');assert.equal(wrote,false);
});

test('repairFailedFbReelPollReconcile routes existing Meta video ID to read-only FBS4 without clearing video ID',async()=>{
 let row=fbReelRow();
 const rest=async(q,o={})=>{
  if(q.startsWith('platform_outputs?')&&o.method==='PATCH'){
   row={...row,...o.body};
   return [{id:row.id}];
  }
  if(q.startsWith('platform_outputs?'))return [structuredClone(row)];
  throw Error('unexpected query '+q);
 };
 const hint=failedMetadataRepairHint(row,profileId);
 const res=await repairFailedFbReelPollReconcile({},hint,{rest,lock:fn=>fn(),now:()=>at});
 assert.deepEqual(res,{status:'repaired_metadata',output:13887,publish_actions:0,schedule_actions:0,rearm_authorized:false});
 assert.equal(row.error_messages.FB_Slideshow_Status,'Reel Processing');
 assert.equal(row.error_messages.FB_Slideshow_Meta_Video_ID,'1513134713651695');
 assert.equal(row.error_messages.Platform_Post_ID,'1513134713651695');
});

test('repairFailedSelectedPhotoR5JobId verifies full keyed claim binding and restores Rendering + Remotion_Job_ID',async()=>{
 let row=r5Row();
 const rest=async(q,o={})=>{
  if(q.startsWith('platform_outputs?')&&o.method==='PATCH'){
   assert.match(q,/render_status=eq\.Failed/);
   assert.match(q,/output_status=eq\.In%20Production/);
   row={...row,...o.body};
   return [{id:row.id}];
  }
  if(q.startsWith('platform_outputs?'))return [structuredClone(row)];
  throw Error('unexpected query '+q);
 };
 const hint=failedMetadataRepairHint(row,profileId);
 const res=await repairFailedMetadataCandidate({},hint,{rest,lock:fn=>fn(),now:()=>at});
 assert.deepEqual(res,{status:'repaired_metadata',output:14177,publish_actions:0,schedule_actions:0,rearm_authorized:false});
 assert.equal(row.render_status,'Rendering');
 assert.equal(row.error_messages.Remotion_Job_ID,jobId);
 assert.equal(row.error_messages.Studio_Selected_Photo_Render_Claim.claim_id,claimId);

 // Mismatched claim_id in remotion_props is rejected without writing
 const mismatched=r5Row({remotion_props:{studio_selected_photo_admission_v1:{claim_id:'00000000-0000-4000-8000-000000000099',snapshot_sha256:sha64}}});
 let wrote=false;
 const skip=await repairFailedSelectedPhotoR5JobId({},hint,{
  rest:async(q,o={})=>{if(o.method==='PATCH')wrote=true;return [mismatched];},
  lock:fn=>fn(),now:()=>at,
 });
 assert.equal(skip.status,'skipped');assert.equal(skip.reason,'selected_photo_claim_unverified');assert.equal(wrote,false);
});
