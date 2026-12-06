import { readStudioWorkerSource } from "./worker-source-reader.mjs";
import { windowsOutageCronInventoryAllowed } from "./windows-outage-control.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const here = path.dirname(fileURLToPath(import.meta.url));
const worker = readStudioWorkerSource();
const deployWorkflow = fs.readFileSync(
  path.join(here, "../../.github/workflows/deploy-cloudflare-worker-production.yml"),
  "utf8"
);

function loadCadenceHelper() {
  const start = worker.indexOf("function studioCronAirtableCadence");
  assert.ok(start >= 0, "studioCronAirtableCadence missing");
  const end = worker.indexOf("\nclass HttpError", start);
  assert.ok(end > start, "HttpError marker missing after cadence helper");
  const snippet = `${worker.slice(start, end)}\n; studioCronAirtableCadence;`;
  return vm.runInNewContext(snippet, Object.create(null));
}

function scheduledBody() {
  return worker.slice(
    worker.indexOf("async scheduled(event, env, ctx)"),
    worker.indexOf("class HttpError")
  );
}

test("Worker health advertises airtable burn-kill cron build", () => {
  assert.match(worker, /version: "0\.10\.\d+(?:-[\w.-]+)?"/);
  assert.match(worker, /studio_airtable_low_burn_cron_v1: true/);
  assert.match(worker, /studio_airtable_burn_kill_v1: true/);
  assert.match(worker, /studioCronAirtableCadence/);
  assert.match(worker, /airtableCooldownWaitMs/);
  assert.match(worker, /airtableDataWaitMs/);
});

test("production Worker keeps five-minute Studio cron and isolates Factory one-minute recovery", () => {
  // #3159: a normal release must preserve the actual scheduler inventory,
  // including an intentional empty set during outage containment. Routing
  // assertions below still test the one-minute and five-minute behaviors.
  assert.match(deployWorkflow, /crons=schedules\(call\('GET'\)\)/);
  assert.ok(deployWorkflow.includes("'triggers':{'crons':json.loads(Path('/tmp/production-crons-before.json').read_text())}"));
  assert.ok(deployWorkflow.includes('if (!windowsOutageCronInventoryAllowed(JSON.parse(readFileSync("/tmp/production-crons-before.json","utf8")))) process.exit(1);'));
  const now = Date.parse("2026-11-28T14:00:00Z");
  assert.equal(windowsOutageCronInventoryAllowed([], now, null, false), true);
  assert.equal(windowsOutageCronInventoryAllowed(["* * * * *"], now, null, false), false);
  assert.equal(windowsOutageCronInventoryAllowed(["* * * * *"], now, null, true), true);
  assert.equal(windowsOutageCronInventoryAllowed(["*/5 * * * *"], now, null, true), false);
  assert.equal(windowsOutageCronInventoryAllowed(["* * * * *", "*/5 * * * *", "0 6 * * *"], now, null, true, false), false);
  assert.equal(windowsOutageCronInventoryAllowed(["* * * * *", "*/5 * * * *", "0 6 * * *"], now, null, true, true), true);
  assert.ok(deployWorkflow.includes("if schedules(call('GET')) != expected or config['triggers']['crons'] != expected:"));
  assert.ok(deployWorkflow.includes("if observed != expected:"));
  assert.doesNotMatch(deployWorkflow, /'crons':\s*\[/);
  const scheduled = scheduledBody();
  const isolated = scheduled.indexOf('String(event?.cron || "").trim() === "* * * * *"');
  const heavy = scheduled.indexOf("const cronInstant");
  assert.ok(isolated >= 0 && isolated < heavy, "Factory-only cron must dispatch before Studio heavy work");
  assert.match(scheduled, /if \(String\(event\?\.cron \|\| ""\)\.trim\(\) === "\* \* \* \* \*"\) \{[\s\S]*?await factoryBatchCronResume\(env, ctx\)/);
  assert.match(scheduled, /Factory one-minute cron continuing through Airtable cooldown/);
  assert.match(scheduled.slice(heavy), /await factoryBatchCronResume\(env, ctx\)/);
  // Five-minute Studio work still respects cooling, but Factory resume must run first.
  assert.ok(scheduled.indexOf('await factoryBatchCronResume(env, ctx)', heavy) <
    scheduled.indexOf('const coolMs = airtableCooldownWaitMs();', heavy),
    "five-minute Factory fallback must run before the Airtable cooldown return");
  assert.ok(scheduled.indexOf('runStudioAutonomousProduce(null, env,', heavy) <
    scheduled.indexOf('await factoryBatchCronResume(env, ctx)', heavy),
    "independent Idea pull starts before five-minute Factory recovery");
});

test("Idea harvest and five-minute photo-ready resume start independently of cooldown", () => {
  const scheduled = scheduledBody();
  const cronStart = scheduled.indexOf("const cadence = studioCronAirtableCadence");
  const ideaStart = scheduled.indexOf("IDEA HARVEST SLA", cronStart);
  const factoryStart = scheduled.indexOf("Fail-safe Factory recovery before", cronStart);
  const cooldown = scheduled.indexOf("const coolMs = airtableCooldownWaitMs();", factoryStart);
  assert.ok(cronStart >= 0 && ideaStart > cronStart);
  assert.ok(factoryStart > ideaStart && cooldown > factoryStart);
  const independent = scheduled.slice(ideaStart, scheduled.indexOf("Independent Idea pull failed", ideaStart));
  assert.match(independent, /ctx\.waitUntil\(\(async \(\) => \{/);
  assert.match(independent, /atHour = cadence\.heavy && Number\(cadence\.minute\) === 0/);
  assert.match(independent, /resume_only: !atHour/);
  assert.match(independent, /runStudioAutonomousProduce/);
  assert.doesNotMatch(independent, /airtableCooldownWaitMs\(\)/);
  // Exactly one normal-path owner. The staged outage branch returns before this path.
  assert.equal((scheduled.slice(cronStart).match(/runStudioAutonomousProduce\(null, env,/g) || []).length, 1);
  const staged = scheduled.slice(scheduled.indexOf("const maintenance = windowsOutageMaintenancePlan"), scheduled.indexOf("// #2853: verified independent"));
  assert.match(staged, /maintenance === "hourly"/);
  assert.match(staged, /maintenance === "receipts"/);
  assert.match(staged, /return;/);
  assert.equal((staged.match(/runStudioAutonomousProduce\(null, env,/g) || []).length, 2);
});

test("scheduled retries daily ideas throughout Chicago hour 1, not only heavy ticks", () => {
  const scheduled = scheduledBody();
  assert.match(scheduled, /chicagoNowParts\(\)/);
  assert.match(scheduled, /dailyIdeasCron/);
  assert.match(scheduled, /0 6 \* \* \*/);
  assert.match(scheduled, /chicagoIdeas\.hour === 1/);
  assert.match(scheduled, /runStudioDailyIdeas/);
  // Must not gate daily I1 solely on cadence.heavy (two chances per night).
  assert.doesNotMatch(
    scheduled,
    /if \(cadence\.heavy\) \{\s*ctx\.waitUntil\(runStudioDailyIdeas/
  );
});

test("scheduled skips cron while Airtable is cooling down", () => {
  const scheduled = scheduledBody();
  assert.match(scheduled, /airtableCooldownWaitMs\(\)/);
  assert.match(scheduled, /coolMs > AIRTABLE_SLOT_FAIL_FAST_MS/);
  assert.match(scheduled, /cron skipped: Airtable cooling down/);
  assert.doesNotMatch(scheduled, /purgeDeletedDuplicatePackages/);
});

test("light ticks run bounded existing-ID continuation; heavy owns mutating platform heals", () => {
  const scheduled = scheduledBody();
  assert.match(scheduled, /const cadence = studioCronAirtableCadence/);
  assert.match(scheduled, /if \(!cadence\.heavy\) return;/);
  assert.match(scheduled, /studioReconcileOverdueScheduledPublishes/);
  assert.match(scheduled, /studioReconcileApprovedPublishes/);
  assert.match(scheduled, /healStuckStudioRenders/);
  assert.match(scheduled, /resumeStaleStudioProductionJobs/);
  assert.match(scheduled, /startOrphanedStudioProductionJobs/);

  // Platform reconciles / heal storms must sit behind the heavy gate.
  const heavyGate = scheduled.indexOf("if (!cadence.heavy) return;");
  assert.ok(heavyGate > 0, "missing light early-return");
  const afterHeavy = scheduled.slice(heavyGate);
  assert.match(afterHeavy, /studioReconcileTiktokDrafts/);
  // Existing saved Reel container continuation was moved to independent light cadence.
  assert.match(afterHeavy, /studioReconcileFacebookReels/);
  assert.match(afterHeavy, /studioReconcileYoutubePublishes/);
  assert.match(afterHeavy, /studioHealFailedStatuses/);
  assert.match(afterHeavy, /studioHealAwaitingApprovalStaleRfr/);
  assert.match(afterHeavy, /advanceStudioProductionOutputs/);
  assert.match(afterHeavy, /studioSweepPostPublishMediaRelease/);

  // Light body (before heavy gate) must not still call platform reconcile storms.
  // Bounded TTD draft reconcile is an intentional light waitUntil so heavy
  // maintenance cannot starve Ready for Delivery after the Airtable freeze.
  const beforeHeavy = scheduled.slice(0, heavyGate);
  assert.match(beforeHeavy, /studioHealPhantomRerender/);
  assert.match(beforeHeavy, /studioHealAutonomousRevisionLock/);
  const ideaResume = beforeHeavy.indexOf("resume_only: !atHour");
  const revisionHeal = beforeHeavy.indexOf("studioHealAutonomousRevisionLock");
  assert.ok(ideaResume >= 0 && revisionHeal > ideaResume,
    "photo-ready Idea continuation must not wait for late revision healing");
  assert.match(beforeHeavy, /cronMinute: cadence\.minute/);
  assert.match(scheduled, /event\?\.scheduledTime/);
  // TTD draft / TTD2 / missing-publish-id heals are Supabase+runner SoR.
  // They must not sit behind airtableDataWaitMs (archive cooldown parked
  // Processing drafts with blank last_checked — Vizcaya 4988 / SoHo 5031).
  assert.match(scheduled, /ctx\.waitUntil\(studioReconcileTiktokProcessing\(env, \{ limit: cadence\.heavy \? 6 : 4 \}\)/);
  assert.match(scheduled, /ctx\.waitUntil\(studioReconcileTiktokDrafts\(env, \{ limit: cadence\.heavy \? 4 : 2 \}\)/);
  assert.match(scheduled, /ctx\.waitUntil\(studioHealTtdProcessingMissingPublishId\(env, \{ limit: cadence\.heavy \? 4 : 2 \}\)/);
  const ttd2Wait = scheduled.indexOf("ctx.waitUntil(studioReconcileTiktokProcessing");
  const ttdDraftWait = scheduled.indexOf("ctx.waitUntil(studioReconcileTiktokDrafts");
  const ttdHealWait = scheduled.indexOf("ctx.waitUntil(studioHealTtdProcessingMissingPublishId");
  assert.ok(ttd2Wait >= 0 && ttdDraftWait > ttd2Wait && ttdHealWait > ttdDraftWait);
  assert.doesNotMatch(
    scheduled.slice(Math.max(0, ttd2Wait - 120), ttdHealWait + 160),
    /if \(airtableDataWaitMs\(\) <= AIRTABLE_SLOT_FAIL_FAST_MS\) \{\s*ctx\.waitUntil\(studioReconcileTiktok/,
  );
  const fns01 = fs.readFileSync(path.join(here, "worker-functions-01.mjs"), "utf8");
  assert.match(fns01, /export function airtableDataWaitMs/);
  assert.match(beforeHeavy, /ctx\.waitUntil\(studioReconcilePublishingInstagramReels\(env, \{ limit: 1 \}\)/);
  // #4038: YouTube YT1+ continuation is intentional on the guarded minute path
  // (2885). Legacy light-only body before the heavy gate still must not storm it.
  const guardedReturn = beforeHeavy.indexOf("\n      return;\n    }\n    // #2853");
  const lightOnly = guardedReturn > 0 ? beforeHeavy.slice(guardedReturn) : beforeHeavy;
  assert.doesNotMatch(lightOnly, /studioReconcileYoutubePublishes/);
  assert.doesNotMatch(beforeHeavy, /studioHealFailedStatuses/);
  // Supabase-only analytics may run independently before Factory/Airtable
  // maintenance. This is read-only against providers and does not publish.
  assert.match(beforeHeavy, /if \(cadence\.insights && studioWriteSource\(env\) === "supabase"\)/);
  assert.match(beforeHeavy, /ctx\.waitUntil\(\(async \(\) => \{[\s\S]*studioSweepPublishedInsights\(env, \{ limit: 8 \}\)/);
  // #4056: exactly one dedicated saved-session-only runner call is permitted
  // in the guarded minute branch. It cannot fall through to generic FBS3
  // even with an older runner; preserve the prohibition everywhere else.
  const savedStart = beforeHeavy.indexOf("// #4056: existing finish retries");
  const savedEnd = beforeHeavy.indexOf("// #4208:", savedStart);
  assert.ok(savedStart >= 0 && savedEnd > savedStart && guardedReturn > savedEnd);
  const saved = beforeHeavy.slice(savedStart, savedEnd);
  assert.match(saved, /savedFinishTick\(/);
  assert.match(saved, /runNormalCapacityMaintenance\(env\.STUDIO_MEDIA,"facebook-saved-finish"/);
  assert.match(saved, /item4PulsePipelineStage\(env,"fbs3_saved_finish",/);
  assert.equal((saved.match(/item4PulsePipelineStage/g) || []).length, 1);
  assert.doesNotMatch(beforeHeavy.slice(0, savedStart) + beforeHeavy.slice(savedEnd), /item4PulsePipelineStage/);
});

test("scheduled gates insights and ingest to heavy cadence", () => {
  const scheduled = scheduledBody();
  assert.match(scheduled, /if \(cadence\.insights\)/);
  assert.match(scheduled, /if \(cadence\.ingest\)/);
  assert.match(scheduled, /if \(!cadence\.heavy\) return;/);
  assert.match(scheduled, /studioSweepPublishedInsights/);
  assert.match(scheduled, /item4PulsePipelineStage\(env, "a2"/);
});

test("insights Supabase backlog scan stays bounded while allowing all platforms a slot", () => {
  const sweep = worker.slice(
    worker.indexOf("async function studioSweepPublishedInsights"),
    worker.indexOf("async function studioSweepSimilarAccountTimes")
  );
  assert.match(sweep, /Math\.max\(perProfileLimit \* 12, 100\)/);
  assert.match(sweep, /const byPlatform = new Map/);
  assert.doesNotMatch(sweep, /limit:\s*250/);
});

test("studioCronAirtableCadence marks UTC :00 and :30 as heavy", () => {
  const studioCronAirtableCadence = loadCadenceHelper();
  const light = studioCronAirtableCadence(new Date("2026-09-27T18:05:00Z"), "*/5 * * * *");
  assert.equal(light.heavy, false);
  assert.equal(light.insights, false);
  assert.equal(light.ingest, false);

  const heavy = studioCronAirtableCadence(new Date("2026-09-27T18:00:00Z"), "*/5 * * * *");
  assert.equal(heavy.heavy, true);
  assert.equal(heavy.insights, true);
  assert.equal(heavy.ingest, true);

  const forced = studioCronAirtableCadence(new Date("2026-09-27T18:17:00Z"), "0 * * * *");
  assert.equal(forced.heavy, true);
});


test("Generate Ideas clears stale Manual_Idea_Batch locks", () => {
  assert.match(worker, /studioIdeaManualBatchStillRunning/);
  assert.match(worker, /studio_idea_generate_stale_lock_v1: true/);
  assert.match(worker, /Stale Complete\/Failed\/expired Manual_Idea_Batch/);
});



test("outage MAE maintenance uses the actual imported schedule horizon helper",()=>{
  const source=fs.readFileSync(path.join(here,"worker.js"),"utf8");
  assert.match(source,/import \{ studioScheduleHorizonDays as nycGalleryScheduleHorizonDays \} from/);
  assert.match(source,/runOutageMaeRebookCron\(env,\{horizonDays:await nycGalleryScheduleHorizonDays\(env\),profileWaveEnabled:MAE_PROFILE_WAVE_RELEASE\.enabled\}\)/);
  assert.doesNotMatch(source,/runOutageMaeRebookCron\(env,\{horizonDays:await studioScheduleHorizonDays\(env\)/);
});
