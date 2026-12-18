import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {savedFinishTick,savedFinishEligible,runSavedFacebookFinishCron} from "./facebook-saved-finish-cron.mjs";
const now=Date.parse("2026-12-06T18:01:05Z"), due="2026-12-06T17:00:00Z", id="recABCDEFGHIJKLMN", video="123456789012345";
const deny=()=>null;
const row={airtable_record_id:id,output_number:1,platform:"Facebook",platform_output_type:"Facebook Reel",review_status:"Approved",
  output_status:"Approved for Publishing",render_status:"Rendered",publish_method:"Automated",auto_publish_enabled:true,
  do_not_publish:false,publish_status:"Failed",publish_retry_eligible:true,publish_next_retry_at:due,
  scheduled_post_date:due,studio_scheduled_at:due,updated_at:due,publish_asset_url:"https://media.chicagoshining.com/publish/a.mp4",
  error_messages:{FB_Slideshow_Meta_Video_ID:video,Publish_Error_Stage:"FBS3_FINISH",FB_Slideshow_Status:"Retry Pending",
    SM_Factory_Supabase_Approval_Receipt:{authority:"supabase",scheduled:true,published:false,output_record_id:id,output_number:1,scheduled_for:due,request_id:"fixture"}}};
const poll={...row,publish_retry_eligible:false,error_messages:{...row.error_messages,Publish_Error_Stage:"FBS3_FINISH_VERIFY_ONLY",FB_Slideshow_Status:"Reel Processing",
  QA_FBS3_Saved_Finish_v1:{state:"finish_attempted_no_replay",video_id:video,claim_id:"fixture"}}};
test("normal guarded minute admission does not reopen outage or accept stale ticks",()=>{
  const args={cron:"* * * * *",scheduledMs:now-5000,nowMs:now,healthy:true};
  assert.equal(savedFinishTick(args),true);
  for(const change of [{healthy:false},{disabled:true},{scheduledMs:now-70000},{cron:"*/5 * * * *"},{scheduledMs:now+1000}])
    assert.equal(savedFinishTick({...args,...change}),false);
});
test("only exact approved due saved finish or GET-only claim can pass",()=>{
  assert.equal(savedFinishEligible(row,"finish",now,deny),true);
  assert.equal(savedFinishEligible(poll,"poll",now,deny),true);
  assert.equal(savedFinishEligible(poll,"finish",now,deny),false);
  assert.equal(savedFinishEligible(row,"finish",now,()=>"outage"),false);
  for(const change of [{do_not_publish:true},{auto_publish_enabled:false},{test_run_id:"fixture"},{publish_hold_reason:"hold"},
      {publish_status:"Published"},{platform:"Instagram"},{published_at:due},{publish_next_retry_at:"2026-12-07T00:00:00Z"}])
    assert.equal(savedFinishEligible({...row,...change},"finish",now,deny),false);
  for(const change of [{Publish_Error_Stage:"FBS3_RATE_LIMIT"},{Publish_Locked_By:"FBS3"},{FB_Slideshow_Meta_Video_ID:""},
      {Platform_Post_ID:"wrong"},{SM_Factory_Supabase_Approval_Receipt:null},{QA_FBS3_Saved_Finish_v1:{state:"claimed_no_replay"}}])
    assert.equal(savedFinishEligible({...row,error_messages:{...row.error_messages,...change}},"finish",now,deny),false);
});
test("actual cron scans canonical exact rows, rechecks revisions and calls only saved stage",async()=>{
  const calls=[],queries=[];
  const result=await runSavedFacebookFinishCron({healthy:()=>true,now:()=>now,outageBlock:deny,
    read:async path=>{queries.push(path);if(path.startsWith("platform_outputs?airtable_record_id"))return [row];
      return path.includes("FBS3_FINISH_VERIFY_ONLY")?[]:[{...row,do_not_publish:true},row];},
    pulse:async(mode,rid)=>{calls.push([mode,rid]);return {status:"ok"};}});
  assert.deepEqual(calls,[["finish",id]]);
  assert.equal(result.results[1].status,"ok");
  assert.ok(queries[0].includes("FBS3_FINISH_VERIFY_ONLY"));
  assert.ok(queries[0].includes("error_messages:studio_home_overview_error_messages"));
  assert.ok(queries[1].includes("publish_retry_eligible=eq.true"));
  assert.ok(queries.some(path=>path.startsWith("platform_outputs?airtable_record_id")&&path.includes("select=")&&path.includes(",error_messages,")&&!path.includes("studio_home_overview_error_messages")));
  const changed=await runSavedFacebookFinishCron({healthy:()=>true,now:()=>now,outageBlock:deny,
    read:async path=>path.startsWith("platform_outputs?airtable_record_id")?[{...row,updated_at:"different"}]:
      path.includes("FBS3_FINISH_VERIFY_ONLY")?[]:[row],pulse:async()=>assert.fail("changed row must not pulse")});
  assert.equal(changed.results[1].status,"state_changed");
});
test("guarded Worker wires the narrow endpoint before legacy unreachable path",()=>{
  const source=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
  const guarded=source.indexOf("if (windowsOutageGuardedScheduler())");
  const start=source.indexOf("4056: existing finish retries",guarded);
  const end=source.indexOf("// #4208:",start);
  assert.ok(guarded>=0&&start>guarded&&end>start);
  const block=source.slice(start,end);
  assert.match(block,/runNormalCapacityMaintenance\(env.STUDIO_MEDIA,"facebook-saved-finish"/);
  assert.match(block,/item4PulsePipelineStage\(env,"fbs3_saved_finish"/);
  assert.match(block,/SAVED_FINISH_HEARTBEAT/);
  assert.doesNotMatch(block,/studioStampPublishDispatch|studioReconcileFacebookReels\(/);
});
