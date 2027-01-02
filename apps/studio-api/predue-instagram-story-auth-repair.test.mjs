import {test} from "node:test";
import assert from "node:assert/strict";
import {pastDueGuardedCreateLane} from "./past-due-guarded-finish.mjs";
import {storyAuthRepairGate,verifyStoryRecoveryAccount,buildStoryAuthRepair,runPreDueStoryAuthRepair,STORY_AUTH_REPAIR} from "./predue-instagram-story-auth-repair.mjs";
const now=Date.parse("2027-01-01T20:00:00Z"), id="rec5X6C2s3CQy3SsV", profile="recpNlNn6U6eq0M9r", account="178414000000001", due="2027-01-13T10:40:00Z";
const url="https://media.chicagoshining.com/studio/previews/recW8uiQUm2aHkruv/jobs/job-20261117014444-3139b3b7.mp4";
const error="Error validating access token: The session has been invalidated because the user changed their password or Facebook has changed the session for security reasons.";
function entry(){return {profileId:profile,profileUuid:"63c2e81b-0cd1-423d-a033-11366e69bdee",record:{id,fields:{Content_Profile:[profile]}},row:{
  id:"b89b8723-78f9-45cb-a806-25bb1afab559",airtable_record_id:id,content_item_airtable_id:"rec7Af3AJzhDPUxok",content_profile_id:"63c2e81b-0cd1-423d-a033-11366e69bdee",
  platform:"Instagram",platform_output_type:"Instagram Story",updated_at:"2026-11-18T21:36:57Z",scheduled_post_date:due,studio_scheduled_at:null,
  review_status:"Approved",output_status:"Approved for Publishing",publish_status:"Ready to Schedule",publish_method:"Automated",render_status:"Rendered",
  auto_publish_enabled:true,do_not_publish:false,publish_retry_eligible:true,publish_asset_url:url,studio_preview_url:url,
  publish_next_retry_at:"2026-11-18T22:03:17Z",error_messages:{Review_Decision_At:"2026-11-17T02:59:24Z",
  IG_Story_Status:"Failed",IG_Story_Error_Message:"IG Story container create failed. HTTP status: 400. Response: "+error,
  IG_Story_Response_JSON:"IG Story container create failed\\nStatus: 400\\nResponse: "+error+"\\nAttempted URL: "+url+"?v=20261118153315",
  IG_Story_Attempt_Count:1,IG_Story_Last_Attempt_At:"2026-11-18T21:33:16Z",IG_Story_Locked_By:"AP1-IGS",IG_Story_Locked_At:"2026-11-18T21:33:16Z",
  Publish_Attempt_Count:1,Last_Publish_Attempt_At:"2026-11-18T21:33:15Z",
  Studio_Publish_Dispatch_Count:2,Studio_Publish_Dispatch_At:"2026-11-18T21:33:17Z",Publish_Error_Stage:"RESCUE_SKIP",
  Publish_Error_Message:"overdue-rescue: skipped: graph_create_failed",Studio_Publish_Dispatch_Note:"overdue-rescue: skipped: graph_create_failed", Unrelated_Receipt:{keep:true}}}};}
function lane(){return {ok:true,lane:{content_profile_id:profile,platform:"instagram"},recent_reservations:[{
  platform_output_record_id:id,output_type:"Instagram Story",content_item_id:"rec7Af3AJzhDPUxok",scheduled_iso:due,reservation_id:id+"::existing",fencing_generation:1,committed_timestamp:"2026-11-17T03:00:00Z"}]};}
test("definite rejection preserves counters, media, date and unrelated bag; guards complete revision",()=>{
 const e=entry();assert.equal(storyAuthRepairGate(e,now).ok,true);
 const p=buildStoryAuthRepair(e,account,now);assert.ok(p);assert.equal(p.body.studio_scheduled_at,due);assert.equal(p.body.publish_status,"Ready to Publish");assert.equal(p.body.scheduled_post_date,undefined);
 assert.equal(p.body.error_messages.Publish_Attempt_Count,1);assert.equal(p.body.error_messages.Studio_Publish_Dispatch_Count,2);assert.equal(p.body.error_messages.IG_Story_Attempt_Count,1);assert.deepEqual(p.body.error_messages.Unrelated_Receipt,{keep:true});
 assert.equal(p.receipt.original_attempt.IG_Story_Response_JSON,e.row.error_messages.IG_Story_Response_JSON);assert.equal(p.receipt.original_attempt.IG_Story_Locked_By,"AP1-IGS");assert.equal(p.receipt.publication_verified,false);assert.equal(p.receipt.publish_calls,0);
 assert.ok(p.query.includes("error_messages=eq."));assert.ok(p.query.includes("published_at=is.null"));assert.ok(p.query.includes("updated_at=eq."));
 const rearmed={...e.row,...p.body};
 assert.equal(pastDueGuardedCreateLane(rearmed,Date.parse(due)-1),null);
 assert.equal(pastDueGuardedCreateLane(rearmed,Date.parse(due)),"ig_story_create");
});
test("ambiguity, changed media, remote ID, live claim, hold and too-close dates fail closed",()=>{
 for(const mutate of [e=>e.row.error_messages.IG_Story_Response_JSON="timeout",e=>e.row.error_messages.IG_Story_Container_ID="123456789012",e=>e.row.error_messages.Platform_Post_ID="123456789012",e=>e.row.error_messages.Platform_Media_ID="123456789012",e=>e.row.error_messages.Publish_Locked_By="AP1-IGS",e=>e.row.publish_hold_reason="operator",e=>e.row.scheduled_post_date=new Date(now+60000).toISOString(),e=>e.row.publish_asset_url="https://media.chicagoshining.com/other.mp4",e=>e.row.error_messages.Studio_Publish_Dispatch_Count=3,e=>e.row.error_messages[STORY_AUTH_REPAIR]={state:"old"}]){
  const e=entry();mutate(e);assert.equal(storyAuthRepairGate(e,now).ok,false);
 }
});
test("GET only, exact current account",async()=>{
 let calls=0;const p={id:profile,fields:{Active:true,Instagram_Business_Account_ID:account}};
 const settings={INSTAGRAM_BUSINESS_ACCOUNT_ID:account,META_GRAPH_API_ACCESS_TOKEN:"secret"};
 const ok=await verifyStoryRecoveryAccount({profile:p,settings,fetcher:async(url,opts)=>{calls++;assert.equal(opts.method,"GET");assert.ok(url.endsWith(account+"?fields=id"));return {ok:true,json:async()=>({id:account})};}});
 assert.equal(ok.ok,true);assert.equal(calls,1);
 assert.equal((await verifyStoryRecoveryAccount({profile:p,settings,fetcher:async()=>({ok:false})})).ok,false);
 assert.equal((await verifyStoryRecoveryAccount({profile:p,settings,fetcher:async()=>({ok:true,json:async()=>({id:"178414000000002"})})})).ok,false);
});
test("native sweep requires reservation, owner and full canonical readback",async()=>{
 let e=entry(),writes=0,reads=0;
 const args={now:()=>now,inventory:[{airtable_record_id:id,output_number:10619}],sourceOk:()=>true,healthy:()=>true,lock:async(_id,fn)=>fn(),
  read:async()=>{reads++;return structuredClone(e);},readProfile:async()=>({id:profile}),readSettings:async()=>({}),
  verifyAccount:async()=>({ok:true,account}),reservation:async()=>lane(),rest:async(q,opt)=>{writes++;assert.equal(opt.method,"PATCH");Object.assign(e.row,opt.body);return [{airtable_record_id:id,publish_status:"Ready to Publish",studio_scheduled_at:due}];}};
 const env={STUDIO_MEDIA:{}};
 assert.equal((await runPreDueStoryAuthRepair(env,{...args,reservation:async()=>({ok:false})})).repaired.length,0);assert.equal(writes,0);
 assert.equal((await runPreDueStoryAuthRepair(env,{...args,verifyAccount:async()=>({ok:false})})).repaired.length,0);assert.equal(writes,0);
 assert.equal((await runPreDueStoryAuthRepair(env,args)).repaired.length,1);assert.equal(writes,1);assert.ok(reads>=4);
 assert.equal((await runPreDueStoryAuthRepair(env,args)).repaired.length,0);assert.equal(writes,1);
});
