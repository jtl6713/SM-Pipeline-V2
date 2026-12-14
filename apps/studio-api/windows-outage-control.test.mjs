import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { windowsOutageState, windowsOutagePublishBlock, windowsOutageProductionPaused, windowsOutageCronInventoryAllowed, WINDOWS_OUTAGE_STARTED_AT, windowsOutageMaintenancePlan, windowsOutageRetiredRequest, windowsOutageGuardedScheduler, windowsOutageFreshCutoff, WINDOWS_OUTAGE_RESUMED_AT, guardedTiktokEmailEligible } from "./windows-outage-control.mjs";

const start = Date.parse(WINDOWS_OUTAGE_STARTED_AT);
const resume = "2026-11-26T15:00:00.000Z";
const resumed = Date.parse(resume);
test("outage is fail-closed until a valid recovery watermark", () => {
  for (const value of [null, "", "bad", "2026-11-26T08:59:59Z", "2026-11-27T00:00:00Z"]) {
    assert.equal(windowsOutageState(resumed, value).active, true);
    assert.equal(windowsOutagePublishBlock(start, resumed, value), "windows_outage_paused");
  }
  assert.equal(windowsOutageState(resumed, resume).active, false);
});
test("missed slots and old backlog stay blocked after recovery, future slots do not", () => {
  for (const due of [start-1,start,resumed-1,resumed]) {
    assert.equal(windowsOutagePublishBlock(due,resumed+3600000,resume), "outage_overdue_requires_mae_reschedule");
  }
  assert.equal(windowsOutagePublishBlock(resumed+1,resumed+3600000,resume),null);
  assert.equal(windowsOutagePublishBlock(NaN,resumed,resume),"schedule_required");
});
test("emergency guard runs before scheduled mutating work, direct enqueue/render and fresh provider fence", () => {
  const source = name => readFileSync(new URL(name,import.meta.url),"utf8");
  const worker=source("worker.js");
  const scheduled=worker.slice(worker.indexOf("async scheduled(event, env, ctx)"));
  assert.ok(scheduled.indexOf("WINDOWS_OUTAGE_SCHEDULED_ADMISSION_PAUSED") < scheduled.indexOf("resumeStaleStudioProductionJobs"));
  const producer=source("worker-functions-01.mjs").split("export async function enqueueStudioProductionJob")[1];
  assert.ok(producer.indexOf("windows_outage_paused") < producer.indexOf("options.force"));
  const render=source("worker-functions-02.mjs").split("export async function studioAdmitRenderQueue")[1];
  assert.ok(render.indexOf("windows_outage_paused") < render.indexOf("studioLoadRenderQueueCandidates"));
  const pub=source("worker-functions-04.mjs").split("export async function studioReconcileApprovedPublishes")[1];
  assert.ok(pub.indexOf("windowsOutagePublishBlock") < pub.indexOf("rows.push(candidate)"));
  assert.ok(pub.indexOf("windowsOutagePublishBlock",pub.indexOf("const preflight = assessFreshSupabasePublish")) < pub.indexOf("initial-publish-fence/v1/"));
});

test("common publisher defers before preparation and does not stamp outage deferrals", () => {
  const source=readFileSync(new URL("worker-functions-03.mjs",import.meta.url),"utf8");
  const primary=source.split("export async function studioDispatchApprovedPublishNow")[1];
  assert.ok(primary.indexOf("windowsOutagePublishBlock") < primary.indexOf("studioPromoteDuePublishStatus"));
  const schedule=source.split("export async function studioDispatchApprovedPublishAndSchedule")[1];
  assert.ok(schedule.indexOf("windowsOutagePublishBlock") < schedule.indexOf("studioPublishDispatchTarget"));
  const stamp=source.split("export async function studioStampPublishDispatch")[1];
  assert.ok(stamp.indexOf("windows_outage_paused|outage_overdue_requires_mae_reschedule") < stamp.indexOf("publishDispatchAttemptStampFields"));
});

test("staged production never unblocks publishing or other cron inventory", () => {
  assert.equal(windowsOutageProductionPaused(resumed,null,false),true);
  assert.equal(windowsOutageProductionPaused(resumed,null,true),false);
  assert.equal(windowsOutagePublishBlock(resumed+1,resumed,null),"windows_outage_paused");
  assert.equal(windowsOutageCronInventoryAllowed([],resumed,null,false),true);
  assert.equal(windowsOutageCronInventoryAllowed(["* * * * *"],resumed,null,false),false);
  assert.equal(windowsOutageCronInventoryAllowed(["* * * * *"],resumed,null,true),true);
  assert.equal(windowsOutageCronInventoryAllowed(["*/5 * * * *"],resumed,null,true),false);
  assert.equal(windowsOutageCronInventoryAllowed(["* * * * *","0 6 * * *"],resumed,null,true),false);
  const worker=readFileSync(new URL("worker.js",import.meta.url),"utf8");
  const block=worker.split('console.info("WINDOWS_OUTAGE_SCHEDULED_ADMISSION_PAUSED");')[1].split("// #2853: verified independent")[0];
  assert.match(block,/collectorCron === "\* \* \* \* \*"/);
  assert.match(block,/resumeStaleStudioProductionJobs\(env, \{ maxCandidates: 25,/);
  assert.match(block,/!recoverySupabaseCircuitOpen\(\)/);
  assert.match(block,/ctx\.waitUntil\(resumeStaleStudioProductionJobs/);
  assert.match(block,/ctx\.waitUntil\(studioReadyProductionCronResume/);
  assert.match(block,/studioReadyProductionCronResume/);
  assert.match(block,/factoryBatchCronResume/);
  assert.doesNotMatch(block,/studioReconcileApprovedPublishes|studioDispatchApprovedPublish/);
  // The minute lane may only verify existing provider receipts; historical
  // fallback remains on its original fifth-minute cadence.
  assert.match(block,/if \(!recoverySupabaseCircuitOpen\(\)\) \{\s*ctx\.waitUntil\(studioPublicationRecoveryCron\(env, \{ stagedPublicReceipts: true, accelerated:true, recentOnly:collectorMinute % 5 !== 4 \}\)/);
  const receiptLane=block.split("// #3096: poll exact recent saved provider IDs")[1].split("// Stage 2:")[0];
  assert.match(receiptLane,/if\(result\.status!=="verified_public_reconciled"\|\|recoverySupabaseCircuitOpen\(\)\)return;/);
  assert.match(receiptLane,/refreshStudioProfilesOverviewSnapshot\(env,null\)/);
  assert.match(receiptLane,/refreshDashboardCache\(env,profiles,\{force:true\}\)/);
  assert.doesNotMatch(receiptLane,/studioDispatchApprovedPublish|runStagedFreshVideoPublish|runOutageMaeRebookCron/);
  assert.doesNotMatch(block,/studioPublicationRecoveryCron\(env\)/);
  assert.match(block,/collectorMinute % 5 === 0[\s\S]*?runStagedGalleryRecovery\(env\)/);
  assert.match(worker,/native_gallery_recovery_enabled: env\.STUDIO_3159_GALLERY_DISABLED !== "true", public_receipt_recovery_enabled: true/);
  assert.match(block,/return;/);
});

test("stage two restores staggered render and read-only Quality work without publisher admission", () => {
  const worker=readFileSync(new URL("worker.js",import.meta.url),"utf8");
  const stage=worker.split('console.info("WINDOWS_OUTAGE_SCHEDULED_ADMISSION_PAUSED");')[1].split("// #2853: verified independent")[0];
  assert.match(stage,/collectorMinute % 5 === 1[\s\S]*?sweepR4TypedMetadataRecovery\(env, \{ limit: 2 \}\)/);
  assert.match(stage,/collectorMinute % 5 === 3 && r4CronAdmissionAllowed\([\s\S]*?studioAdmitRenderQueue\(env, \{ limit: 80 \}\)/);
  assert.match(stage,/collectorMinute % 5 === 4[\s\S]*?runQualityFactoryHandoffCron/);
  assert.match(stage,/QUALITY_FACTORY_HANDOFF_CRON_DISABLED !== "true"/);
  assert.match(stage,/sweepSchedulingApprovalPreflight\(env, \{ limit: 2 \}\)/);
  // #4038: bounded AP0C–AP5C / FB0–FB3 / FBS4 reconcile is required inside the
  // guarded minute path — the legacy light/heavy owner is unreachable while
  // guarded returns (carousels, FB photo sets, already-dispatched FB Reels).
  assert.match(stage,/studioReconcileInstagramCarousels\(env, \{ limit: 4 \}\)/);
  assert.match(stage,/studioHealIgCarouselParentReadyRestore\(env, \{ limit: 4 \}\)/);
  assert.match(stage,/studioReconcileFacebookPhotos\(env, \{ limit: 2 \}\)/);
  assert.match(stage,/studioReconcileFacebookReelFinalizes\(env, \{ limit: 3 \}\)/);
  assert.match(stage,/studioHealIgCarouselChildPollFailure\(env, \{ limit: 4 \}\)/);
  // Email-only drafts and the past-due TTD0/TTD1 admission (limit 2, already
  // past the slot) are the only TikTok draft calls allowed in this block.
  assert.match(stage,/studioReconcileTiktokDrafts\(env, \{ limit: 2, pastDueAdmission: true \}\)/);
  assert.doesNotMatch(stage,/repair:|canaryRecordId:|studioReconcileApprovedPublishes|studioDispatchApprovedPublish|studioReconcileTiktokDrafts\(env, \{(?! limit: 4, guardedEmailOnly: true \}| limit: 2, pastDueAdmission: true \})/);
  assert.equal(windowsOutagePublishBlock(resumed+1,resumed,null),"windows_outage_paused");
  assert.equal(windowsOutageCronInventoryAllowed(["* * * * *"],resumed,null,true),true);
  assert.equal(windowsOutageCronInventoryAllowed(["*/5 * * * *"],resumed,null,true),false);
});


test("stage four restores exact original cron inventory only, without lifting publishing fence", () => {
  const saved = ["* * * * *", "*/5 * * * *", "0 6 * * *"];
  assert.equal(windowsOutageCronInventoryAllowed(saved, resumed, null, true, true), true);
  assert.equal(windowsOutageCronInventoryAllowed([...saved].reverse(), resumed, null, true, true), true);
  assert.equal(windowsOutageCronInventoryAllowed(saved, resumed, null, true, false), false);
  assert.equal(windowsOutageCronInventoryAllowed(saved, resumed, null, false, true), false);
  assert.equal(windowsOutageCronInventoryAllowed([saved[0],saved[1]], resumed, null, true, true), false);
  assert.equal(windowsOutageCronInventoryAllowed([saved[0],saved[1],saved[1]], resumed, null, true, true), false);
  assert.equal(windowsOutagePublishBlock(resumed+1,resumed,null),"windows_outage_paused");
  const at=minute=>Date.parse("2026-11-28T06:"+String(minute).padStart(2,"0")+":00Z");
  assert.equal(windowsOutageMaintenancePlan(saved[0],at(0)),null);
  assert.equal(windowsOutageMaintenancePlan(saved[1],at(0)),"hourly");
  assert.equal(windowsOutageMaintenancePlan(saved[1],at(5)),"receipts");
  assert.equal(windowsOutageMaintenancePlan(saved[1],at(10)),"assets");
  assert.equal(windowsOutageMaintenancePlan(saved[1],at(11)),null);
  assert.equal(windowsOutageMaintenancePlan(saved[2],at(0)),"daily");
  assert.equal(windowsOutageMaintenancePlan(saved[2],at(5)),null);
  assert.equal(windowsOutageMaintenancePlan(saved[1],at(0),false),null);
  assert.equal(windowsOutageMaintenancePlan(saved[1],NaN),null);
  const worker=readFileSync(new URL("worker.js",import.meta.url),"utf8");
  const block=worker.split("const maintenance = windowsOutageMaintenancePlan")[1].split("// #2853: verified independent")[0];
  for(const fn of ["runStudioDailyIdeas","runStudioAutonomousProduce","item4DrainAllPendingWork","runWaitingIdeaPhotoMatches","studioReconcileTiktokProcessing","studioReconcileYoutubeUploadProcessing"])assert.ok(block.includes(fn));
  assert.doesNotMatch(block,/studioDispatchApprovedPublish|studioReconcileApprovedPublishes|studioReconcileTiktokDrafts\(env, \{(?! limit: 4, guardedEmailOnly: true \}| limit: 2, pastDueAdmission: true \})|studioReconcileInstagramCarousels/);
  assert.match(block,/studioWriteSource\(env\) === "supabase"/);
  assert.match(block,/return;/);
});

test("exact retired incident requests cannot reenter producer enqueue", () => {
  for(const id of ["rec2yYRS9aVFeK1r3","recCvbE76r6zKUV1l","recp4apT5iDDfphbh","recvvIEptTyAi39IF","recWz4cmYNpDuxbsy","recrGxlPy9WgeIGGu"]) assert.equal(windowsOutageRetiredRequest(id),true);
  assert.equal(windowsOutageRetiredRequest("recAAAAAAAAAAAAAA"),false);
  const source=readFileSync(new URL("worker-functions-01.mjs",import.meta.url),"utf8").split("export async function enqueueStudioProductionJob")[1];
  assert.ok(source.indexOf("windowsOutageRetiredRequest")<source.indexOf("options.force"));
});

 test("fresh-video minute scan preserves one shared provider budget and avoids duplicate five-minute scan", () => {
  const source=readFileSync(new URL("worker.js",import.meta.url),"utf8");
  const block=source.split('console.info("WINDOWS_OUTAGE_SCHEDULED_ADMISSION_PAUSED");')[1].split("// #2853: verified independent")[0];
  const [minute,maintenance]=block.split("const maintenance = windowsOutageMaintenancePlan");
  assert.match(minute,/collectorCron === "\* \* \* \* \*"/);
  assert.match(minute,/WINDOWS_OUTAGE_MAINTENANCE_ENABLED && !recoverySupabaseCircuitOpen\(\)/);
  assert.match(minute,/runStagedFreshVideoPublish\(env\)/);
  assert.doesNotMatch(maintenance,/runStagedFreshVideoPublish/);
  const provider=readFileSync(new URL("staged-fresh-video-publish.mjs",import.meta.url),"utf8");
  assert.match(provider,/freshVideoTickKey\(slot,budgetIndex\)/);
  assert.match(provider,/const lane=entry\.profileId\+"\|"\+\(ordinaryOnly\?entry\.row\.platform_output_type:entry\.row\.platform\)/);
  assert.match(provider,/usedLanes\.has\(lane\)/);
  assert.match(provider,/const laneTick=ordinaryOnly\?ordinaryTikTokTickKey\(slot,entry\.profileId,entry\.row\.platform_output_type\):tick/);
  assert.match(provider,/const claimKey=ordinaryOnly\?ordinaryTikTokTickKey\(claimSlot,entry\.profileId,entry\.row\.platform_output_type\):laneTick/);
  assert.match(provider,/await claim\(bucket,claimKey,/);
  assert.match(provider,/await claim\(bucket,key,marker\)/);
  assert.match(provider,/Math\.floor\(enteredAt\/300000\)!==slot/);
  // #4038 1145: virgin Past Due must clear a stale initial fence before skip.
  assert.match(provider,/staleVirginFence=gate\.virginPastDue===true/);
  assert.match(provider,/await bucket\.delete\(key\)/);
});

 test("operational recovery ends emergency pause but keeps a single guarded scheduler and immutable missed-slot cutoff", () => {
  const verified=Date.parse(WINDOWS_OUTAGE_RESUMED_AT);
  assert.ok(Number.isFinite(verified));
  assert.equal(windowsOutageState(verified+1).active,false);
  assert.equal(windowsOutageProductionPaused(verified+1),false);
  assert.equal(windowsOutageGuardedScheduler(verified+1),true);
  assert.equal(windowsOutageGuardedScheduler(verified+1,null,false),true);
  assert.equal(windowsOutagePublishBlock(verified,verified+1),"outage_overdue_requires_mae_reschedule");
  assert.equal(windowsOutagePublishBlock(verified+1,verified+1),null);
  assert.equal(windowsOutageFreshCutoff(start),verified);
  assert.equal(windowsOutageFreshCutoff(verified+1000),verified+1000);
  const read=name=>readFileSync(new URL(name,import.meta.url),"utf8");
  assert.match(read("worker.js"),/if \(windowsOutageGuardedScheduler\(\)\) \{/);
  assert.match(read("worker-functions-04.mjs"),/if \(windowsOutageGuardedScheduler\(\)\) return \[\]/);
  assert.match(read("staged-fresh-video-publish.mjs"),/gate\.due<=cutoff/);
  assert.match(read("staged-gallery-recovery.mjs"),/decision\.initial&&decision\.due<=cutoff/);
});


test("3159 resumed guarded cron can notify a confirmed TikTok draft without a new upload", () => {
  const worker = readFileSync(new URL("worker.js",import.meta.url),"utf8");
  const block = worker.split("const maintenance = windowsOutageMaintenancePlan")[1].split("// #2853: verified independent")[0];
  assert.match(block,/studioReconcileTiktokProcessing\(env, \{ limit: 2, deferEmail: true \}\)/);
  assert.match(block,/if \(!windowsOutageState\(\).active\) \{[\s\S]*?studioReconcileTiktokDrafts\(env, \{ limit: 4, guardedEmailOnly: true \}\)/);
  const functions=readFileSync(new URL("worker-functions-04.mjs",import.meta.url),"utf8");
  const guarded=functions.split("export async function studioReconcileTiktokDrafts")[1].split("const limit = Number(options.limit || 3);")[0];
  assert.match(guarded,/windowsOutageGuardedScheduler\(\) \|\| options.guardedEmailOnly/);
  assert.match(guarded,/withOutputApprovalLock/);
  assert.match(guarded,/factorySupabaseApprovalRows/);
  assert.match(guarded,/guardedTiktokEmailEligible/);
  assert.match(guarded,/studioPulseTtd3/);
  assert.doesNotMatch(guarded,/studioPulseTtd[012]\(/);
  const id="recAAAAAAAAAAAAAA", profile="recBBBBBBBBBBBBBB",at=Date.parse("2026-11-29T14:00:00Z");
  for(const type of ["TikTok Video","TikTok Slideshow"]){
    const entry={profileId:profile,row:{airtable_record_id:id,platform:"TikTok",platform_output_type:type,do_not_publish:false,
      output_status:"Approved for Publishing",review_status:"Approved",tiktok_draft_status:"Draft Delivered — Manual Action Required"},
      record:{id,fields:{Platform:"TikTok",Platform_Output_Type:type,Content_Profile:[profile],Do_Not_Publish:false,Manual_Completion_Status:"Required",
        TikTok_Draft_Publish_ID:"saved-draft-id",TikTok_Draft_Delivered_At:"2026-11-29T13:59:00Z"}}};
    assert.equal(guardedTiktokEmailEligible(entry,at),true);
    for(const mutate of [
      e=>e.row.do_not_publish=true,e=>e.row.publish_hold_reason="manual hold",e=>e.row.published_at="2026-11-29T13:59:30Z",
      e=>e.record.fields.TikTok_Draft_Email_Sent_At="2026-11-29T13:59:30Z",e=>e.record.fields.Operational_Email_Sent_At="2026-11-29T13:59:30Z",
      e=>delete e.record.fields.TikTok_Draft_Publish_ID,e=>delete e.record.fields.TikTok_Draft_Delivered_At,
      e=>e.record.fields.Content_Profile=["recCCCCCCCCCCCCCC"],e=>e.row.tiktok_draft_status="Ready for Delivery",
      e=>e.row.publish_next_retry_at="2026-11-29T14:10:00Z",e=>e.record.fields.Manual_Completion_Status="Completed",
    ]){const x=structuredClone(entry);mutate(x);assert.equal(guardedTiktokEmailEligible(x,at),false);}
  }
});
