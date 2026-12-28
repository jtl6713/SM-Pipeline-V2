import "./windows-outage-control.test.mjs";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {deskHealOutputFilter} from "./supabase-pipeline-reads.mjs";
import test from "node:test";
import { assessFreshSupabasePublish, planAuditedEarlyHoldMaeReschedule } from "./approved-publish-flow.mjs";
import { recoverAuditedOverdueMae } from "./overdue-mae-recovery.mjs";

const nowMs = Date.parse("2026-11-20T19:00:00Z");
const fresh = () => ({
  id: "rec12345678901234",
  fields: {
    Platform: "Instagram", Platform_Output_Type: "Instagram Reel",
    Review_Status: "Approved", Output_Status: "Approved for Publishing",
    Publish_Status: "Ready to Publish", Auto_Publish_Enabled: true,
    Do_Not_Publish: false, Scheduled_Post_Date: "2026-11-20T18:30:00Z",
    Publish_Asset_URL: "https://example.com/post.mp4",
    Output_Caption: "A ready caption",
  },
});
const check = row => assessFreshSupabasePublish(row, { nowMs });

test("only a genuinely fresh, due, complete output enters publisher", () => {
  assert.deepEqual(check(fresh()), { eligible: true, reason: "fresh_approved_due_unattempted" });
});
test("an ambiguous prior dispatch is verification work, never another upload", () => {
  for (const key of ["Studio_Publish_Dispatch_Count", "Publish_Attempt_Count"]) {
    const row = fresh(); row.fields[key] = 1;
    assert.equal(check(row).reason, "previous_attempt_requires_provider_reconciliation");
  }
  // Soft leftover timestamps with zero counters no longer park Past Due (NYC 7851).
  for (const key of ["Last_Publish_Attempt_At", "Publish_Started_At"]) {
    const row = fresh(); row.fields[key] = "prior-identity-or-time";
    assert.deepEqual(check(row), { eligible: true, reason: "fresh_approved_due_unattempted" }, key);
  }
  for (const key of ["Studio_Publish_Dispatch_At", "Platform_Media_ID", "Platform_Post_ID",
    "Instagram_Reel_Container_ID"]) {
    const row = fresh(); row.fields[key] = "prior-identity-or-time";
    assert.equal(check(row).reason, "prior_provider_or_dispatch_identity", key);
  }
  // Owning-type remotes still block; cross-platform leftovers do not.
  const story = fresh();
  story.fields.Platform_Output_Type = "Instagram Story";
  story.fields.IG_Story_Container_ID = "prior-container";
  assert.equal(check(story).reason, "prior_provider_or_dispatch_identity");
  const yt = fresh();
  yt.fields.Platform = "YouTube";
  yt.fields.Platform_Output_Type = "YouTube Short";
  yt.fields.YouTube_Video_ID = "prior-video";
  assert.equal(check(yt).reason, "prior_provider_or_dispatch_identity");
  const contaminated = fresh();
  contaminated.fields.IG_Story_Container_ID = "leftover";
  contaminated.fields.YouTube_Video_ID = "leftover";
  assert.deepEqual(check(contaminated), { eligible: true, reason: "fresh_approved_due_unattempted" });
});
test("never override retry prohibition, cooldown or active lock", () => {
  let row = fresh(); row.fields.Publish_Retry_Eligible = false;
  assert.equal(check(row).eligible, true, "no-retry flag must not block a never-attempted first post");
  row.fields.Studio_Publish_Dispatch_Count = 1;
  assert.equal(check(row).reason, "previous_attempt_requires_provider_reconciliation");
  row = fresh(); row.fields.Publish_Next_Retry_At = "2099-01-01T00:00:00Z";
  assert.equal(check(row).reason, "retry_cooldown");
  row = fresh(); row.fields.Publish_Locked_By = "publisher";
  assert.equal(check(row).reason, "active_publish_lock");
});
test("failed, held, unapproved and incomplete records cannot move to dispatch", () => {
  for (const [key, value] of [
    ["Publish_Status", "Failed"], ["Do_Not_Publish", true], ["Review_Status", "Changes Requested"],
    ["Output_Caption", ""], ["Publish_Asset_URL", ""], ["Published_At", "2026-11-20T18:00:00Z"]
  ]) {
    const row = fresh(); row.fields[key] = value;
    assert.equal(check(row).eligible, false, key);
  }
  const fb = fresh();
  fb.fields.Platform = "Facebook";
  fb.fields.Platform_Output_Type = "Facebook Reel";
  fb.fields.FB_Publish_Status = "Manual Fallback Required";
  fb.fields.FB_Slideshow_Status = "Ready to Render";
  assert.equal(check(fb).eligible, false, "FB_Publish_Status");
});
test("TikTok's lead window is honored and only approved fresh media may enter", () => {
  let row = fresh();
  row.fields.Platform = "TikTok";
  row.fields.Scheduled_Post_Date = "2026-11-20T19:14:00Z";
  assert.equal(check(row).eligible, true);
  row.fields.Scheduled_Post_Date = "2026-11-20T19:16:00Z";
  assert.equal(check(row).reason, "future_schedule");
});
test("carousel children and TikTok drafts with existing stage work use continuation, not a fresh create", () => {
  let row = fresh();
  row.fields.Platform_Output_Type = "Instagram Carousel";
  row.fields.IG_Carousel_Status = "Children Ready";
  row.fields.Image_Count = 4;
  row.fields.Assets_Ready_Count = 4;
  assert.equal(check(row).reason, "carousel_stage_requires_continuation");
  row = fresh();
  row.fields.Platform = "TikTok";
  row.fields.Platform_Output_Type = "TikTok Video";
  row.fields.TikTok_Draft_Status = "Processing";
  assert.equal(check(row).reason, "tiktok_stage_requires_continuation");
});

test("#4038 cross-platform soft stage keys do not block a healthy Reel/Short", () => {
  const yt = fresh();
  yt.fields.Platform = "YouTube";
  yt.fields.Platform_Output_Type = "YouTube Short";
  yt.fields.IG_Story_Status = "Publishing";
  yt.fields.FB_Slideshow_Status = "Video Ready";
  yt.fields.IG_Carousel_Status = "Children Ready";
  yt.fields.IG_Story_Attempt_Count = 3;
  yt.fields.FB_Slideshow_Attempt_Count = 2;
  yt.fields.IG_Story_Response_JSON = { error: "stale" };
  yt.fields.FB_Slideshow_Response_JSON = { error: "stale" };
  yt.fields.IG_Carousel_Parent_Container_ID = "leftover";
  assert.deepEqual(check(yt), { eligible: true, reason: "fresh_approved_due_unattempted" });
  const reel = fresh();
  reel.fields.Platform = "Facebook";
  reel.fields.Platform_Output_Type = "Facebook Reel";
  reel.fields.IG_Story_Status = "Publishing";
  reel.fields.FB_Slideshow_Status = "Ready to Render";
  reel.fields.IG_Story_Attempt_Count = 1;
  reel.fields.YouTube_Response_JSON = { error: "stale" };
  assert.deepEqual(check(reel), { eligible: true, reason: "fresh_approved_due_unattempted" });
  // Chicago 3519: Slideshow Video Ready column with Ready to Render is local prep.
  reel.fields.FB_Publish_Status = "Slideshow Video Ready";
  assert.deepEqual(check(reel), { eligible: true, reason: "fresh_approved_due_unattempted" });
  // Chicago 9109: healed Video Ready + matching public CDN MP4 is FBS3 prep, not a Graph create.
  const healed = fresh();
  healed.fields.Platform = "Facebook";
  healed.fields.Platform_Output_Type = "Facebook Reel";
  healed.fields.FB_Publish_Status = "Ready for Assets";
  healed.fields.FB_Slideshow_Status = "Video Ready";
  healed.fields.Publish_Asset_URL = "https://media.chicagoshining.com/studio/previews/recJTxzoNdLj10Yan/jobs/job-20261023205912-85d84118.mp4";
  healed.fields.FB_Slideshow_Public_URL = healed.fields.Publish_Asset_URL;
  assert.deepEqual(check(healed), { eligible: true, reason: "fresh_approved_due_unattempted" });
  healed.fields.FB_Slideshow_Public_URL = "https://drive.google.com/file/d/example/view";
  assert.equal(check(healed).reason, "facebook_slideshow_stage_not_fresh");
  healed.fields.FB_Slideshow_Public_URL = healed.fields.Publish_Asset_URL;
  healed.fields.FB_Slideshow_Status = "Uploading";
  assert.equal(check(healed).reason, "facebook_slideshow_stage_not_fresh");
  healed.fields.FB_Slideshow_Status = "Video Ready";
  healed.fields.Studio_Archived_Hold_Evidence_3096 = { version: "issue-3096-archive-hold-v1" };
  assert.equal(check(healed).reason, "facebook_slideshow_stage_not_fresh");
  // Chicago 2885: YT0 prep-only JSON is not a provider create.
  const longform = fresh();
  longform.fields.Platform = "YouTube";
  longform.fields.Platform_Output_Type = "YouTube Longform";
  longform.fields.YouTube_Upload_Status = "Ready";
  longform.fields.YouTube_Response_JSON = JSON.stringify({
    prepared_by: "YT0", prepared_at: "2026-10-13T14:02:52Z",
    source_url: "https://drive.google.com/file/d/x/view",
  });
  assert.deepEqual(check(longform), { eligible: true, reason: "fresh_approved_due_unattempted" });
  // NYC 7851: stale attempt timestamps with zero counters are soft scratch.
  const nyc = fresh();
  nyc.fields.Platform = "YouTube";
  nyc.fields.Platform_Output_Type = "YouTube Short";
  nyc.fields.YouTube_Upload_Status = "Ready";
  nyc.fields.Last_Publish_Attempt_At = "2026-10-20T17:19:55.000Z";
  nyc.fields.Publish_Started_At = "2026-10-20T17:19:55.000Z";
  assert.deepEqual(check(nyc), { eligible: true, reason: "fresh_approved_due_unattempted" });
});

test("due Ready to Schedule records share the same fenced first-publish admission", () => {
  const row = fresh();
  row.fields.Publish_Status = "Ready to Schedule";
  assert.deepEqual(check(row), { eligible: true, reason: "fresh_approved_due_unattempted" });
  row.fields.Studio_Publish_Dispatch_Count = 8;
  assert.equal(check(row).reason, "previous_attempt_requires_provider_reconciliation");
});

const reconciledEarlyHold = () => {
  const record = fresh();
  record.fields.Publish_Status = "Ready to Schedule";
  record.fields.Studio_Publish_Dispatch_Count = 1;
  record.fields.Studio_Publish_Dispatch_At = "2026-11-18T10:30:00Z";
  record.fields.Studio_Early_Hold_Recovery_Proof = "issue-2340-scheduled-hold-v1";
  record.fields.Studio_Early_Hold_Original_Dispatch_At = record.fields.Studio_Publish_Dispatch_At;
  record.fields.Studio_Early_Hold_Original_Scheduled_At = "2026-11-19T18:30:00Z";
  record.fields.Studio_Overdue_MAE_Recovery_Receipt = {
    version: "issue-3096-mae-v1", state: "committed", output_record_id: record.id,
    platform: record.fields.Platform, output_type: record.fields.Platform_Output_Type,
    original_dispatch_at: record.fields.Studio_Publish_Dispatch_At,
    original_scheduled_at: record.fields.Studio_Early_Hold_Original_Scheduled_At,
    planned_at: "2026-11-20T10:00:00Z", scheduled_for: record.fields.Scheduled_Post_Date,
    time_zone: "America/New_York",
  };
  return record;
};

test("historical approval-time scheduled hold with exact per-record proof uses one-shot initial publisher", () => {
  assert.deepEqual(check(reconciledEarlyHold()), {
    eligible: true, reason: "audited_pre_schedule_hold_first_publish",
  });
});

test("synthetic historical hold requires exact immutable timestamp/slot identity", () => {
  for (const [key, value] of [
    ["Studio_Early_Hold_Recovery_Proof", ""],
    ["Studio_Early_Hold_Original_Dispatch_At", "2026-11-17T10:30:00Z"],
    ["Studio_Early_Hold_Original_Scheduled_At", "2026-11-20T17:30:00Z"],
    ["Studio_Publish_Dispatch_Count", 2],
    ["Publish_Attempt_Count", 1],
    ["Studio_Publish_Dispatch_At", "2026-11-20T18:31:00Z"],
    ["Publish_Started_At", "2026-11-18T10:31:00Z"],
    ["Last_Publish_Attempt_At", "2026-11-18T10:31:00Z"],
    ["Platform_Post_ID", "123_456"],
    ["Instagram_Reel_Container_ID", "123456789"],
    ["Platform_Media_ID", "123456789"],
    ["Do_Not_Publish", true],
    ["Publish_Status", "Failed"],
    ["Review_Status", "Changes Requested"],
    ["Output_Caption", ""],
  ]) {
    const record = reconciledEarlyHold();
    record.fields[key] = value;
    assert.equal(check(record).eligible, false, key);
  }
});

test("historical single hold proof never overrides a 2099 cooldown or an active owner", () => {
  let record = reconciledEarlyHold();
  record.fields.Publish_Next_Retry_At = "2099-01-01T00:00:00Z";
  assert.equal(check(record).reason, "retry_cooldown");
  record = reconciledEarlyHold();
  record.fields.Publish_Locked_By = "provider_upload";
  record.fields.Publish_Locked_At = "2026-11-20T18:59:00Z";
  assert.equal(check(record).reason, "active_publish_lock");
  record = reconciledEarlyHold();
  record.fields.Scheduled_Post_Date = "2026-11-22T18:30:00Z";
  assert.equal(check(record).eligible, false, "slot changes invalidate recovery proof");
});

test("#3096 provider-specific prior operations cannot be admitted as first create with zero general counters",()=>{
 // Owning-type attempts block; foreign-type leftovers on an IG Reel do not.
 for(const value of [1,"1","invalid"]){
  const story=fresh();
  story.fields.Platform_Output_Type="Instagram Story";
  story.fields.IG_Story_Attempt_Count=value;
  assert.equal(check(story).reason,"previous_attempt_requires_provider_reconciliation",value);
 }
 const carousel=fresh();
 carousel.fields.Platform_Output_Type="Instagram Carousel";
 carousel.fields.Image_Count=4;carousel.fields.Assets_Ready_Count=4;
 carousel.fields.IG_Carousel_Status="Ready for Asset Prep";
 carousel.fields.IG_Carousel_Parent_Poll_Attempt_Count=1;
 assert.equal(check(carousel).reason,"previous_attempt_requires_provider_reconciliation");
 const tiktok=fresh();
 tiktok.fields.Platform="TikTok";tiktok.fields.Platform_Output_Type="TikTok Video";
 tiktok.fields.TikTok_Draft_Poll_Attempt_Count=1;
 assert.equal(check(tiktok).reason,"previous_attempt_requires_provider_reconciliation");
 // Cross-platform leftovers on a Reel are ignored.
 for(const key of ["IG_Story_Attempt_Count","IG_Carousel_Parent_Poll_Attempt_Count",
     "TikTok_Draft_Poll_Attempt_Count","FB_Slideshow_Attempt_Count"]){
  const row=fresh();row.fields[key]=1;
  assert.deepEqual(check(row),{eligible:true,reason:"fresh_approved_due_unattempted"},key);
 }
 for(const [key,value] of [
   ["Platform_Publish_Response",{id:"previous-operation"}],
   ["Platform_Publish_Response_JSON",'{"id":"previous-operation"}']]){
  const row=fresh();row.fields[key]=value;
  assert.equal(check(row).reason,"prior_provider_or_dispatch_identity",key);
 }
 const storyStamp=fresh();
 storyStamp.fields.Platform_Output_Type="Instagram Story";
 storyStamp.fields.IG_Story_Last_Attempt_At="2026-11-20T17:00:00Z";
 assert.equal(check(storyStamp).reason,"prior_provider_or_dispatch_identity");
 const ytJob=fresh();
 ytJob.fields.Platform="YouTube";ytJob.fields.Platform_Output_Type="YouTube Short";
 ytJob.fields.YouTube_Upload_Job_ID="existing-job";
 assert.equal(check(ytJob).reason,"prior_provider_or_dispatch_identity");
 const row=fresh();row.fields.Platform_Publish_Response_JSON="{}";
 row.fields.IG_Story_Attempt_Count=0;
 assert.equal(check(row).eligible,true);
});
test("#3096 historical early-hold proof does not supersede native provider evidence",()=>{
 const row=reconciledEarlyHold();
 // reconciledEarlyHold is an Instagram Reel — Story attempt leftovers are soft.
 row.fields.IG_Story_Attempt_Count=1;
 assert.equal(check(row).eligible,true);
 row.fields.Platform_Publish_Response_JSON='{"id":"prior"}';
 assert.equal(check(row).eligible,false);
});


test("#3096 native provider response survives reset general counters and forbids first create",()=>{
 const typed=[
  ["Facebook Reel","FB_Slideshow_Response_JSON"],
  ["Instagram Story","IG_Story_Response_JSON"],
  ["Instagram Carousel","IG_Carousel_Parent_Response_JSON"],
  ["Instagram Carousel","IG_Carousel_Publish_Response_JSON"],
  ["TikTok Video","TikTok_Draft_Response_JSON"],
  ["YouTube Short","YouTube_Response_JSON"],
 ];
 for(const [type,key] of typed){
  const row=fresh();
  if(type.startsWith("Facebook")){row.fields.Platform="Facebook";row.fields.FB_Slideshow_Status="Ready to Render";}
  if(type.startsWith("TikTok"))row.fields.Platform="TikTok";
  if(type.startsWith("YouTube"))row.fields.Platform="YouTube";
  row.fields.Platform_Output_Type=type;
  if(type==="Instagram Carousel"){row.fields.Image_Count=4;row.fields.Assets_Ready_Count=4;row.fields.IG_Carousel_Status="Ready for Asset Prep";}
  row.fields[key]="{'error': {'message': 'Error validating access token'}}";
  assert.equal(check(row).reason,"prior_provider_or_dispatch_identity",key);
 }
 // Foreign response JSON on an IG Reel must not block.
 for(const key of ["FB_Slideshow_Response_JSON","IG_Story_Response_JSON","IG_Carousel_Parent_Response_JSON",
  "IG_Carousel_Publish_Response_JSON","TikTok_Draft_Response_JSON","YouTube_Response_JSON"]){
  const row=fresh();
  row.fields[key]="{'error': {'message': 'Error validating access token'}}";
  assert.deepEqual(check(row),{eligible:true,reason:"fresh_approved_due_unattempted"},key);
 }
 const fbAttempt=fresh();
 fbAttempt.fields.Platform="Facebook";fbAttempt.fields.Platform_Output_Type="Facebook Reel";
 fbAttempt.fields.FB_Slideshow_Status="Ready to Render";
 fbAttempt.fields.FB_Slideshow_Attempt_Count=1;
 assert.equal(check(fbAttempt).reason,"previous_attempt_requires_provider_reconciliation");
 const carAttempt=fresh();
 carAttempt.fields.Platform_Output_Type="Instagram Carousel";
 carAttempt.fields.Image_Count=4;carAttempt.fields.Assets_Ready_Count=4;
 carAttempt.fields.IG_Carousel_Status="Ready for Asset Prep";
 carAttempt.fields.IG_Carousel_Publish_Attempt_Count=1;
 assert.equal(check(carAttempt).reason,"previous_attempt_requires_provider_reconciliation");
 const row=fresh();row.fields.FB_Slideshow_Response_JSON="{}";
 assert.equal(check(row).eligible,true);
});

test("#3096 expired audited hold requires a new MAE slot, not immediate publication", () => {
  const row = reconciledEarlyHold();
  row.fields.Scheduled_Post_Date = row.fields.Studio_Early_Hold_Original_Scheduled_At;
  delete row.fields.Studio_Overdue_MAE_Recovery_Receipt;
  assert.equal(check(row).reason, "overdue_recovery_requires_mae_reschedule");
  const options = { nowMs, timeZone:"America/New_York", horizonDays:30,
    laneOccupiedMs:[], platformOccupiedMs:[Date.parse("2026-11-20T21:30:00Z")], occupancyComplete:true };
  const plan = planAuditedEarlyHoldMaeReschedule(row, options);
  assert.equal(plan.ok, true);
  assert.equal(plan.scheduled_for, "2026-11-21T10:30:00.000Z");
  assert.equal(row.fields.Studio_Publish_Dispatch_Count, 1);
  assert.equal(row.fields.Scheduled_Post_Date, "2026-11-19T18:30:00Z");
  assert.equal(plan.receipt.original_scheduled_at, "2026-11-19T18:30:00.000Z");
  row.fields.Scheduled_Post_Date = plan.scheduled_for;
  row.fields.Studio_Overdue_MAE_Recovery_Receipt = {...plan.receipt, state:"pending_commit"};
  assert.equal(assessFreshSupabasePublish(row, { nowMs: Date.parse(plan.scheduled_for) }).eligible, false);
  row.fields.Studio_Overdue_MAE_Recovery_Receipt = {...plan.receipt, state:"committed"};
  assert.equal(check(row).reason, "future_schedule");
  assert.equal(assessFreshSupabasePublish(row, { nowMs: Date.parse(plan.scheduled_for) }).eligible, true);
  row.fields.Studio_Overdue_MAE_Recovery_Receipt = {...plan.receipt, state:"committed", output_record_id:"rec00000000000000"};
  assert.equal(assessFreshSupabasePublish(row, { nowMs: Date.parse(plan.scheduled_for) }).eligible, false);
});
test("#3096 MAE plan fails closed on incomplete occupancy, receipt or prior provider evidence", () => {
  const original = () => {const r=reconciledEarlyHold();
    r.fields.Scheduled_Post_Date=r.fields.Studio_Early_Hold_Original_Scheduled_At;
    delete r.fields.Studio_Overdue_MAE_Recovery_Receipt; return r;};
  const options={nowMs,timeZone:"America/New_York",horizonDays:30,laneOccupiedMs:[],platformOccupiedMs:[],occupancyComplete:true};
  assert.equal(planAuditedEarlyHoldMaeReschedule(original(),{...options,occupancyComplete:false}).ok,false);
  assert.equal(planAuditedEarlyHoldMaeReschedule(original(),{...options,timeZone:"bad-zone"}).ok,false);
  for (const key of ["Platform_Post_ID","Instagram_Reel_Container_ID","Publish_Locked_By","Last_Publish_Attempt_At"]) {
    const row=original();row.fields[key]="existing";
    assert.equal(planAuditedEarlyHoldMaeReschedule(row,options).ok,false,key);
  }
  const row=original();row.fields.Do_Not_Publish=true;
  assert.equal(planAuditedEarlyHoldMaeReschedule(row,options).ok,false);
});

function recoveryHarness({existingFence=false,failCommit=false,changed=false,profileBusy=false,missingIdentity=false,wrongGeneration=false}={}) {
  const original=reconciledEarlyHold();
  delete original.fields.Studio_Overdue_MAE_Recovery_Receipt;
  original.fields.Scheduled_Post_Date=original.fields.Studio_Early_Hold_Original_Scheduled_At;
  const id=original.id, profileId="rec11111111111111", profileUuid="11111111-1111-4111-8111-111111111111";
  let row={id:"22222222-2222-4222-8222-222222222222",airtable_record_id:id,content_profile_id:profileUuid,
    content_item_id:"33333333-3333-4333-8333-333333333333",platform:"Instagram",platform_output_type:"Instagram Reel",
    updated_at:"2026-11-20T10:00:00Z",review_status:"Approved",output_status:"Approved for Publishing",
    publish_status:"Ready to Schedule",publish_method:"Automated",do_not_publish:false,auto_publish_enabled:true,
    scheduled_post_date:original.fields.Scheduled_Post_Date,studio_scheduled_at:original.fields.Scheduled_Post_Date,
    youtube_scheduled_publish_at:null,published_at:null,platform_post_url:null,platform_publish_response:null,
    publish_next_retry_at:null,test_run_id:null,asset_set_revision:"r1",
    error_messages:Object.fromEntries(Object.entries(original.fields).filter(([k])=>k.startsWith("Studio_")))};
  const events=[], writes=[];
  const entry=()=>({row:structuredClone(row),profileId,profileUuid,profileTimeZone:"America/New_York",
    record:{id,fields:{...original.fields,...row.error_messages,Scheduled_Post_Date:row.scheduled_post_date}}});
  const deps={
    read:async()=>entry(),enabled:()=>true,
    claim:async()=>{events.push("profile_claim");return !profileBusy;},
    release:async()=>events.push("profile_release"),
    lock:async fn=>{events.push("output_lock");return fn();},
    fenceExists:async()=>existingFence,
    rest:async (query,options)=>{
      if(!options)return [{airtable_record_id:"rec44444444444444",platform_output_type:"Instagram Reel",scheduled_post_date:"2026-11-20T21:30:00Z"}];
      assert.equal(options.method,"PATCH");assert.ok(query.includes("error_messages=eq."));
      writes.push(options.body);
      if(changed)return [];
      row={...row,...options.body};return [{id:row.id}];
    },
    atomic:async (args,cb)=>{
      events.push("atomic_reserve");
      assert.equal(args.content_profile_id,profileId);
      const reservation_id=id+"::"+args.owner_operation_id, fencing_generation=7;
      const plan=await cb.plan(missingIdentity?{occupied_reservations:[]}:{
        occupied_reservations:[],reservation_id,fencing_generation,
        token:{...args,reservation_id,fencing_generation}});

      await cb.write(plan,{});
      const pending=entry().record;
      assert.equal(assessFreshSupabasePublish(pending,{nowMs:Date.parse(plan.selectedIso)}).eligible,false);
      assert.equal(Date.parse(await cb.verify()),Date.parse(plan.selectedIso));
      if(failCommit)throw Error("test_commit_failed");
      events.push("atomic_commit");
      return {atomic_schedule:true,commit:{committed:true},reservation_id,
        fencing_generation:wrongGeneration?fencing_generation+1:fencing_generation};
    },
  };
  return {id,events,writes,entry,deps};
}
test("#3096 exact atomic recovery reserves then independently confirms committed future MAE slot",async()=>{
  const h=recoveryHarness();
  const result=await recoverAuditedOverdueMae({},h.id,{horizonDays:30,now:()=>nowMs},h.deps);
  assert.equal(result.rescheduled,true);
  assert.equal(result.scheduled_for,"2026-11-21T10:30:00.000Z");
  assert.deepEqual(h.events,["profile_claim","output_lock","atomic_reserve","atomic_commit","profile_release"]);
  assert.equal(h.writes.length,2);
  const first=h.writes[0].error_messages.Studio_Overdue_MAE_Recovery_Receipt;
  const second=h.writes[1].error_messages.Studio_Overdue_MAE_Recovery_Receipt;
  assert.equal(first.state,"pending_commit");assert.equal(second.state,"committed");
  assert.equal(h.entry().row.error_messages.Studio_Publish_Dispatch_Count,1);
  assert.equal(h.entry().row.review_status,"Approved");
  assert.equal(assessFreshSupabasePublish(h.entry().record,{nowMs:Date.parse(result.scheduled_for)}).eligible,true);
  for(const patch of h.writes)for(const field of ["review_status","output_status","publish_status","auto_publish_enabled","do_not_publish","published_at","platform_post_url"])
    assert.ok(!(field in patch),field);
});
test("#3096 receipts bind the exact reservation and reject missing or mismatched generations",async()=>{
  const good=recoveryHarness();
  await recoverAuditedOverdueMae({},good.id,{horizonDays:30,now:()=>nowMs},good.deps);
  const [pending,committed]=good.writes.map(p=>p.error_messages.Studio_Overdue_MAE_Recovery_Receipt);
  assert.equal(pending.reservation_id,committed.reservation_id);
  assert.equal(pending.fencing_generation,7);
  assert.equal(committed.fencing_generation,7);
  assert.equal(pending.owner_operation_id,committed.owner_operation_id);
  assert.ok(pending.reservation_id.endsWith(pending.owner_operation_id));
  const missing=recoveryHarness({missingIdentity:true});
  await assert.rejects(recoverAuditedOverdueMae({},missing.id,{horizonDays:30,now:()=>nowMs},missing.deps),/reservation_identity_required/);
  assert.equal(missing.writes.length,0);
  const wrong=recoveryHarness({wrongGeneration:true});
  await assert.rejects(recoverAuditedOverdueMae({},wrong.id,{horizonDays:30,now:()=>nowMs},wrong.deps),/reservation_commit_unverified/);
  assert.equal(wrong.writes.length,1);
  assert.equal(wrong.entry().row.error_messages.Studio_Overdue_MAE_Recovery_Receipt.state,"pending_commit");
});

test("#3096 recovery never replays a prior dispatch or an ambiguous schedule transaction",async()=>{
  for(const flags of [{existingFence:true},{profileBusy:true}]){
    const h=recoveryHarness(flags);const result=await recoverAuditedOverdueMae({},h.id,{horizonDays:30,now:()=>nowMs},h.deps);
    assert.ok(result.skipped);assert.equal(h.writes.length,0);
  }
  const ambiguous=recoveryHarness({failCommit:true});
  await assert.rejects(()=>recoverAuditedOverdueMae({},ambiguous.id,{horizonDays:30,now:()=>nowMs},ambiguous.deps),/test_commit_failed/);
  assert.equal(ambiguous.writes.length,1);
  assert.equal(ambiguous.entry().row.error_messages.Studio_Overdue_MAE_Recovery_Receipt.state,"pending_commit");
  assert.equal(assessFreshSupabasePublish(ambiguous.entry().record,{nowMs:Date.parse(ambiguous.entry().row.scheduled_post_date)}).eligible,false);
  const conflict=recoveryHarness({changed:true});
  await assert.rejects(()=>recoverAuditedOverdueMae({},conflict.id,{horizonDays:30,now:()=>nowMs},conflict.deps),/schedule_cas_not_verified/);
  assert.equal(conflict.writes.length,1);
  assert.equal(conflict.entry().row.error_messages.Studio_Overdue_MAE_Recovery_Receipt,undefined);
});

test("Instagram Feed Post with a public still is media-ready for first publish", () => {
  const row = fresh();
  row.fields.Platform_Output_Type = "Instagram Feed Post";
  delete row.fields.Publish_Asset_URL;
  row.fields.Studio_Preview_URL = "https://media.chicagoshining.com/studio/previews/lettered/rec12345678901234/0.jpg";
  assert.deepEqual(check(row), { eligible: true, reason: "fresh_approved_due_unattempted" });
  row.fields.Studio_Preview_URL = "";
  assert.equal(check(row).reason, "media_not_ready");
});

test("#3159 original Facebook partial Page side-effects survive new approval and zero counters", () => {
  for (const row of [fresh(), reconciledEarlyHold()]) {
    row.fields.Platform="Facebook";
    row.fields.Platform_Output_Type="Facebook Photo Set";
    row.fields.SM_FB_Original_Photo_Stories_20261122={verified_page_story_ids:["123_456"],combined_album_post_verified:false,do_not_duplicate_parent:true};
    assert.equal(check(row).reason,"prior_provider_or_dispatch_identity");
  }
});

// #3334: typed hold outranks mutable DNP/auto/approval/scheduled state.
test("retained pipeline or creative publishing hold denies fresh provider admission", () => {
  for (const reason of ["Recovery fanout requires separate safety verification before publishing.", "Geographic mismatch"]) {
    const row = fresh(); row.fields.Publish_Hold_Reason = reason;
    assert.deepEqual(check(row), { eligible: false, reason: "retained_publish_hold" });
    row.fields.Publish_Hold_Reason = null;
    row.error_messages = {Publish_Hold_Reason: reason};
    assert.equal(check(row).eligible, true);
  }
});

test("fresh and carousel-create selectors exclude retained holds without widening any scan", () => {
  for (const kind of ["fresh_publish_ready","instagram_ap0c_ready","instagram_ap1c_ready"]) {
    const filter=deskHealOutputFilter(kind,{nowMs});
    assert.match(filter,/or=\(publish_hold_reason\.is\.null,publish_hold_reason\.eq\.\)/);
    assert.match(filter,/do_not_publish=eq\.false/);
  }
});
test("retained hold prevents the actual worker approval and native creation entry points", async () => {
  const worker = (part) => readFileSync(new URL("./worker-functions-"+part+".mjs",import.meta.url),"utf8");
  const extract = (part,name) => {
    const src=worker(part);
    const start=src.indexOf("export ",src.lastIndexOf("\n",src.indexOf("function "+name+"(")));
    const end=src.indexOf("/*__STUDIO_WORKER_END:"+name+"__*/",start);
    assert.ok(start>=0&&end>start,name);
    return src.slice(start,end).replace(/^export /,"").trim();
  };
  const lookup=(row,key)=>row.fields[key];
  const held=fresh(); held.fields.Publish_Hold_Reason="Recovery fanout requires separate safety verification before publishing.";
  const run = (part,name,extra={}) => {
    const defines={f:lookup,...extra};
    return new Function(...Object.keys(defines),extract(part,name)+"\nreturn "+name)(...Object.values(defines));
  };
  assert.equal(run("01","studioPublishCanDispatchNow")(held),false);
  assert.equal(await run("01","studioPromoteDuePublishStatus")({},held),held);
  assert.equal(run("03","studioOutputReadyForPublishApproval")(held),false);
  assert.equal(run("03","studioPublishDispatchTarget")(held),null);
  assert.equal((await run("03","studioDispatchApprovedPublishNow")({},held)).skipped,"retained_publish_hold");
  assert.equal((await run("03","studioDispatchApprovedPublishAndSchedule")(null,{},held)).skipped,"retained_publish_hold");
  let pulses=0;
  const extras={STUDIO_AP0_RECORD_ID:/^rec/,item4PulsePipelineStage:async()=>{pulses++;return {response:{ok:true},payload:{status:"ok"}}}};
  const carousel=run("03","studioPulseApcRecord",extras);
  const facebook=run("03","studioPulseFbRecord",extras);
  for(const stage of ["ap0c","ap1c","ap3c","ap4c"])
    assert.equal((await carousel({},stage,stage.toUpperCase(),held)).skipped,"retained_publish_hold");
  for(const stage of ["fb0","fb1","fb2"])
    assert.equal((await facebook({},stage,stage.toUpperCase(),held)).skipped,"retained_publish_hold");
  assert.equal(pulses,0);
  // Existing remote reconciliation and finalization are not fresh creates.
  await carousel({},"ap5c","AP5C",held);await facebook({},"fb3","FB3",held);
  assert.equal(pulses,2);
});
