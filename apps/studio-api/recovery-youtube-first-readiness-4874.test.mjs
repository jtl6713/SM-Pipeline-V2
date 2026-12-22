import test from 'node:test';
import assert from 'node:assert/strict';
import {priorityReadinessScope,youtubeVirginReadinessReceiptCandidate,preDueReadinessEntrySafe,repairPreDue,runPreDueNativeRepair} from './recovery-prevention.mjs';
const now=1800000000000, id='rec00000000000001', due=new Date(now+1800000).toISOString();
const item={id,platform:'YouTube',output_type:'YouTube Short',first_readiness_candidate:true,profile:'profile-a',output:123,window:'2h',due,reasons:['ready_to_schedule_unarmed']};
const receipt=()=>({checked_at:new Date(now).toISOString(),status:'structural_scan_only',publication_authorized:false,output_writes:0,provider_writes:0,scanned:1,risk_count:1,items:[structuredClone(item)]});
const snapshot=()=>({observedAt:now,predueObservation:{observedAt:now,rows:[{id,dueAt:Date.parse(due),reasons:item.reasons}]},buckets:{failed:{rows:[]},past_due:{rows:[]},asset_ready_ideas:{rows:[]},stuck_production:{rows:[]}}});
const row={airtable_record_id:id,platform:'YouTube',platform_output_type:item.output_type,content_profile_id:item.profile,output_number:item.output,review_status:'Approved',output_status:'Approved for Publishing',publish_status:'Ready to Schedule',publish_method:'Automated',do_not_publish:false,auto_publish_enabled:true,scheduled_post_date:due,studio_scheduled_at:due,publish_asset_url:'https://media.chicagoshining.com/approved.mp4',youtube_stage:'YT0',error_messages:{}};
test('only exact YouTube Shorts receipt expands Facebook scope; old, long form and other providers remain legacy',()=>{
 assert.equal(priorityReadinessScope(item),true);
 assert.equal(priorityReadinessScope({platform:'Facebook'}),true);
 for(const v of [{platform:'YouTube'},{...item,output_type:'YouTube Long'},{...item,first_readiness_candidate:false},{...item,platform:'Instagram'},{...item,platform:'TikTok'}])assert.equal(priorityReadinessScope(v),false);
});
test('eligible approved virgin YouTube Short; no saved identity, provider response, attempt, hold or schedule discrepancy',()=>{
 assert.equal(preDueReadinessEntrySafe({row},item,now),true);
 for(const fields of [
  {platform_output_type:'YouTube Long'},{publish_asset_url:'https://external.invalid/video.mp4'},{studio_scheduled_at:null},
  {youtube_stage:'YT1'},{youtube_scheduled_publish_at:due},{platform_publish_response:{provider:'video'}},{platform_publish_response_text:'saved'},
  {publish_hold_reason:'hold'},{publish_hold_released_at:due},{auto_publish_enabled:false},
  {error_messages:{YouTube_Video_ID:'saved'}},{error_messages:{YouTube_Upload_Job_ID:'saved'}},
  {error_messages:{YouTube_Upload_Status:'Uploaded'}},{error_messages:{YouTube_Upload_Response_JSON:'saved'}},
  {error_messages:{YouTube_Privacy_Status:'private'}},{error_messages:{YouTube_Upload_Attempt_Count:1}},
  {error_messages:{Studio_Publish_Dispatch_Count:1}},{error_messages:{Studio_4038_PreDue_Weed_Repair_Receipt:{state:'committed'}}},
  {error_messages:{Publish_Locked_At:due}},{error_messages:{Publish_Attempt_Count:1}},
  {error_messages:{Publish_Error_Message:'ambiguous'}},{publish_next_retry_at:due},
  {published_at:due},{review_status:'Pending Review'},{content_profile_id:'other'}
 ])assert.equal(preDueReadinessEntrySafe({row:{...row,...fields}},item,now),false,JSON.stringify(fields));
});
test('new eligible candidate takes existing one-item native path; idle and multi-reason require no mutation',async()=>{
 let arms=0;
 const opts={now:()=>now,healthy:()=>true,admit:f=>f(),readSnapshot:snapshot,readReadiness:receipt,
  repair:async r=>{arms++;assert.deepEqual(r.items,[item]);return {status:'repaired',output_writes:1,provider_calls:0,repaired:[{output_record_id:id}]};}};
 assert.deepEqual(await repairPreDue(opts),{status:'readiness_repaired',id});
 const empty=snapshot();empty.predueObservation.rows=[];
 assert.equal((await repairPreDue({...opts,readSnapshot:()=>empty,readReadiness:()=>assert.fail()})).status,'idle');
 const multi=receipt();multi.items[0].reasons.push('attempt_history_requires_reconciliation');
 assert.equal((await repairPreDue({...opts,readReadiness:()=>multi})).status,'blocked_before_execution');
 assert.equal(arms,1);
});
const query='platform_outputs?id=eq.canonical&airtable_record_id=eq.'+id+'&updated_at=eq.'+encodeURIComponent(new Date(now-1000).toISOString())+'&scheduled_post_date=eq.'+encodeURIComponent(due)+'&published_at=is.null&platform_post_url=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&publish_method=eq.Automated&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_hold_set_at=is.null&test_run_id=is.null';
const body={publish_status:'Ready to Publish',publish_retry_eligible:true,updated_at:new Date(now).toISOString(),error_messages:{Studio_4038_PreDue_Weed_Repair_Receipt:{output_record_id:id,platform:'YouTube',output_type:item.output_type,actions:['arm_ready_to_publish']}}};
const returnReceipt={status:'repaired',provider_calls:0,output_writes:1,repaired:[{output_record_id:id}]};
const native=()=>({readiness:receipt(),healthy:()=>true,now:()=>now,readReadiness:receipt,acquire:async f=>({status:'returned',result:await f()}),notify:()=>{},rest:()=>assert.fail('unexpected write'),execute:()=>assert.fail('unexpected execution')});
test('new Shorts arm only admits exact existing guarded CAS with minimal representation; no publish request',async()=>{
 let changes=0;
 const args=native();
 const result=await runPreDueNativeRepair({...args,rest:(selector,options)=>{
  assert.equal(selector,query+'&select=airtable_record_id,publish_status');assert.deepEqual(options.body,body);changes++;
  return [{airtable_record_id:id,publish_status:'Ready to Publish'}];
 },execute:async(r,rest)=>{await rest(query,{method:'PATCH',body});return returnReceipt;}});
 assert.equal(result.output_writes,1);assert.equal(changes,1);
 for(const bad of [
  {selector:query.replace('&do_not_publish=eq.false',''),body},
  {selector:query,body:{...body,published_at:due}},
  {selector:query,body:{...body,auto_publish_enabled:true}},
  {selector:query,body:{...body,error_messages:{Studio_4038_PreDue_Weed_Repair_Receipt:{...body.error_messages.Studio_4038_PreDue_Weed_Repair_Receipt,actions:['clear_yt_wrong_stage']}}}}
 ])await assert.rejects(runPreDueNativeRepair({...args,execute:async(r,rest)=>{await rest(bad.selector,{method:'PATCH',body:bad.body});return returnReceipt;}}),/predue_youtube_exact_cas_denied/);
 const changed=receipt();changed.items[0].output_type='YouTube Long';
 assert.equal((await runPreDueNativeRepair({...args,readReadiness:()=>changed})).status,'unavailable');
});

test('readiness scope is proposed only from an existing CDN MP4 and an unattempted, clock-aligned receipt',()=>{
 assert.equal(youtubeVirginReadinessReceiptCandidate(row,item.reasons),true);
 for(const change of [{publish_asset_url:'https://drive.google.com/file'},{youtube_video_id:'video'},
  {youtube_upload_job_id:'job'},{attempt_count:1},{dispatch_at:due},{studio_scheduled_at:null},{youtube_stage:'YT2'}])
  assert.equal(youtubeVirginReadinessReceiptCandidate({...row,...change},item.reasons),false);
});
