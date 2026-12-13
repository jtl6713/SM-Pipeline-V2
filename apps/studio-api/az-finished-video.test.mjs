import vm from "node:vm";
import { airtableShapedProductionRequestFromSupabase } from "./supabase-pipeline-reads.mjs";
import { readStudioWorkerSource } from "./worker-source-reader.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  AZ_EXPECTED_OUTPUT_COUNT,
  AZ_EXTRAS,
  AZ_OUTPUT_LOCK_MS,
  AZ_OVERRIDES,
  FINISHED_DESTINATION_KEYS,
  FINISHED_STORY_TEASER_SECONDS,
  azDefaultPlanPayload,
  azOriginStamp,
  azOutputLockHeld,
  azOutputLockIsFresh,
  azOutputLockToken,
  azRequestDefaults,
  canonicalFinishedDestinationKey,
  capFinishedPlanItems,
  finishedCompanionStoryFields,
  finishedStoryTeaserClipFlags,
  isAzFinishedVideoOrigin,
  mergeAzOutputLock,
  mergeAzProductionNotes,
  pickDuplicateOutputKeepers,
  pickPlatformOutputSeedKeeper,
  shouldCreateFinishedOutput,
  uniquePlanItems,
  azExpectedOutputCount,
  isHorizontalFinishedAspect,
  FINISHED_HORIZONTAL_KEYS,
} from "./az-finished-video.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const worker = readStudioWorkerSource();

test("AZ origin stamp keeps finished-video passthrough and auto-queue", () => {
  const stamp = azOriginStamp();
  assert.match(stamp, /origin=az-finished-video/);
  assert.match(stamp, /ez-input=finished-video/);
  assert.match(stamp, /az-auto-queue=1/);
  assert.equal(isAzFinishedVideoOrigin(stamp), true);
});

test("AZ defaults lock no VO, no music, thumbnail yes, four platforms plus stories", () => {
  const defaults = azRequestDefaults({ title: "Navy Pier" });
  assert.equal(defaults.voiceover_mode, "No");
  assert.equal(defaults.background_music_mode, "No");
  assert.equal(defaults.thumbnail_mode, "Yes");
  assert.deepEqual(defaults.platforms, ["Instagram", "Facebook", "TikTok", "YouTube"]);
  const plan = azDefaultPlanPayload();
  assert.equal(plan.overrides.YouTube, AZ_OVERRIDES.YouTube);
  assert.deepEqual(plan.extras, [...AZ_EXTRAS]);
  assert.equal(AZ_EXPECTED_OUTPUT_COUNT, 6);
  assert.equal(FINISHED_STORY_TEASER_SECONDS, 10);
  const story = finishedCompanionStoryFields();
  assert.equal(story.Background_Music_Mode_Override, "No");
  assert.equal(story.Video_Duration_Seconds_Override, 10);
  assert.deepEqual(finishedStoryTeaserClipFlags(), { keepSourceAudio: true, muted: false });
});

test("uniquePlanItems keeps one row per platform and output type", () => {
  const items = uniquePlanItems([
    { platform: "Instagram", output_type: "Reel" },
    { platform: "Instagram", output_type: "Reel" },
    { platform: "Instagram", output_type: "Story" },
    { platform: "Facebook", output_type: "Reel" },
    { platform: "Facebook", output_type: "Story" },
    { platform: "TikTok", output_type: "Video Draft" },
    { platform: "YouTube", output_type: "Short" },
    { platform: "YouTube", output_type: "Short" },
  ]);
  assert.deepEqual(items.map((item) => `${item.platform}::${item.output_type}`), [
    "Instagram::Reel",
    "Instagram::Story",
    "Facebook::Reel",
    "Facebook::Story",
    "TikTok::Video Draft",
    "YouTube::Short",
  ]);
});

test("shouldCreateFinishedOutput normalizes scalar and object existing keys", () => {
  assert.equal(shouldCreateFinishedOutput("Instagram::Reel", "Instagram::Reel"), false);
  assert.equal(shouldCreateFinishedOutput("Instagram::Reel", "Facebook::Reel"), true);
  assert.equal(shouldCreateFinishedOutput({ first: "Instagram::Reel" }, "Instagram::Reel"), false);
  assert.equal(shouldCreateFinishedOutput(new Set(["Instagram::Reel"]), "Facebook::Reel"), true);
  assert.equal(shouldCreateFinishedOutput(null, "YouTube::Short"), true);
});

test("pickDuplicateOutputKeepers disables extra same-key rows", () => {
  const { keepers, extras } = pickDuplicateOutputKeepers([
    { id: "recIG2", platform: "Instagram", output_type: "Reel", has_platform_output: true, output_order: 1, created_at: "2026-09-20T15:23:47Z" },
    { id: "recIG1", platform: "Instagram", output_type: "Reel", has_platform_output: true, output_order: 1, created_at: "2026-09-20T15:23:44Z" },
    { id: "recIG3", platform: "Instagram", output_type: "Reel", has_platform_output: false, output_order: 1, created_at: "2026-09-20T15:23:48Z" },
    { id: "recFB", platform: "Facebook", output_type: "Reel", has_platform_output: true, output_order: 2, created_at: "2026-09-20T15:23:45Z" },
  ]);
  assert.deepEqual(keepers.map((row) => row.id).sort(), ["recFB", "recIG1"]);
  assert.deepEqual(extras.map((row) => row.id).sort(), ["recIG2", "recIG3"]);
});

test("platform output seed race keeps one deterministic canonical row", () => {
  const ordinary = pickPlatformOutputSeedKeeper([
    { id: "recLater", output_id: 751, created_at: "2026-09-21T13:04:19.900Z", published: false },
    { id: "recEarlier", output_id: 750, created_at: "2026-09-21T13:04:19.100Z", published: false },
  ]);
  assert.equal(ordinary.keeper.id, "recEarlier");
  assert.deepEqual(ordinary.extras.map((row) => row.id), ["recLater"]);

  const publishedWins = pickPlatformOutputSeedKeeper([
    { id: "recDraft", output_id: 800, created_at: "2026-09-21T13:00:00Z", published: false },
    { id: "recPublished", output_id: 801, created_at: "2026-09-21T13:00:01Z", published: true },
  ]);
  assert.equal(publishedWins.keeper.id, "recPublished");
  assert.deepEqual(publishedWins.extras.map((row) => row.id), ["recDraft"]);
});

test("merge keeps an existing AZ stamp", () => {
  const first = mergeAzProductionNotes("", { title: "A" });
  assert.equal(mergeAzProductionNotes(first, { title: "B" }), first);
});

test("canonical keys collapse reel-family types onto the six destinations", () => {
  assert.equal(canonicalFinishedDestinationKey("Instagram", "Reel"), "Instagram::Reel");
  assert.equal(canonicalFinishedDestinationKey("Instagram", "Slideshow Reel"), "Instagram::Reel");
  assert.equal(canonicalFinishedDestinationKey("Facebook", "Reel"), "Facebook::Reel");
  assert.equal(canonicalFinishedDestinationKey("TikTok", "Short"), "TikTok::Video Draft");
  assert.equal(canonicalFinishedDestinationKey("TikTok", "Video Draft"), "TikTok::Video Draft");
  assert.equal(canonicalFinishedDestinationKey("YouTube", "Standard Video"), "YouTube::Short");
  assert.equal(canonicalFinishedDestinationKey("YouTube", "Short"), "YouTube::Short");
  assert.equal(canonicalFinishedDestinationKey("Instagram", "Story"), "Instagram::Story");
  assert.equal(canonicalFinishedDestinationKey("Instagram", "Instagram Story"), "Instagram::Story");
  assert.equal(canonicalFinishedDestinationKey("Facebook", "Facebook Story"), "Facebook::Story");
  assert.equal(canonicalFinishedDestinationKey("Facebook", "Story"), "Facebook::Story");
  assert.deepEqual([...FINISHED_DESTINATION_KEYS], [
    "Instagram::Reel",
    "Facebook::Reel",
    "TikTok::Video Draft",
    "YouTube::Short",
    "Instagram::Story",
    "Facebook::Story",
  ]);
});

test("horizontal finished aspect caps to YouTube Standard Video only", () => {
  const notes = "origin=az-finished-video; ez-input=finished-video; source-aspect=horizontal; az-auto-queue=1";
  assert.equal(isHorizontalFinishedAspect(notes), true);
  assert.equal(azExpectedOutputCount(notes), 1);
  const capped = capFinishedPlanItems([
    { platform: "Instagram", output_type: "Reel" },
    { platform: "YouTube", output_type: "Standard Video" },
    { platform: "YouTube", output_type: "Short" },
  ], { notes });
  assert.deepEqual(capped.map((item) => `${item.platform}::${item.output_type}`), [...FINISHED_HORIZONTAL_KEYS]);
});

test("capFinishedPlanItems refuses a seventh destination and same-key aliases", () => {
  const capped = capFinishedPlanItems([
    { platform: "Instagram", output_type: "Reel" },
    { platform: "Instagram", output_type: "Slideshow Reel" },
    { platform: "Facebook", output_type: "Reel" },
    { platform: "TikTok", output_type: "Video Draft" },
    { platform: "TikTok", output_type: "Short" },
    { platform: "YouTube", output_type: "Short" },
    { platform: "Instagram", output_type: "Story" },
    { platform: "Facebook", output_type: "Story" },
    { platform: "LinkedIn", output_type: "Video" },
    { platform: "YouTube", output_type: "Standard Video" },
  ]);
  assert.deepEqual(capped.map((item) => `${item.platform}::${item.output_type}`), [...FINISHED_DESTINATION_KEYS]);
});

test("shouldCreateFinishedOutput hard-caps at six unique destinations", () => {
  const live = [];
  for (const key of FINISHED_DESTINATION_KEYS) {
    assert.equal(shouldCreateFinishedOutput(live, key), true);
    live.push(key);
    assert.equal(shouldCreateFinishedOutput(live, key), false);
  }
  assert.equal(live.length, AZ_EXPECTED_OUTPUT_COUNT);
  assert.equal(shouldCreateFinishedOutput(live, "Instagram::Reel"), false);
  assert.equal(shouldCreateFinishedOutput(live, "YouTube::Standard Video"), false);
  assert.equal(shouldCreateFinishedOutput(["Instagram::Reel"], "Instagram::Story"), true);
});

test("pickDuplicateOutputKeepers can collapse by canonical finished key", () => {
  const { keepers, extras } = pickDuplicateOutputKeepers([
    { id: "recReel", platform: "Instagram", output_type: "Reel", has_platform_output: true, output_order: 1, created_at: "2026-09-20T17:11:40Z" },
    { id: "recSlide", platform: "Instagram", output_type: "Slideshow Reel", has_platform_output: false, output_order: 2, created_at: "2026-09-20T17:11:41Z" },
    { id: "recStory2", platform: "Instagram", output_type: "Story", has_platform_output: false, output_order: 6, created_at: "2026-09-20T17:11:50Z" },
    { id: "recStory1", platform: "Instagram", output_type: "Story", has_platform_output: true, output_order: 5, created_at: "2026-09-20T17:11:45Z" },
  ], { keyOf: (row) => canonicalFinishedDestinationKey(row.platform, row.output_type) });
  assert.deepEqual(keepers.map((row) => row.id).sort(), ["recReel", "recStory1"]);
  assert.deepEqual(extras.map((row) => row.id).sort(), ["recSlide", "recStory2"]);
});

test("az output lock is last-writer token and expires", () => {
  const now = 1_779_000_000_000;
  const token = azOutputLockToken(now);
  const notes = mergeAzOutputLock("origin=az-finished-video; ez-input=finished-video", token);
  assert.equal(azOutputLockHeld(notes, token), true);
  assert.equal(azOutputLockIsFresh(notes, now + 1_000), true);
  assert.equal(azOutputLockIsFresh(notes, now + AZ_OUTPUT_LOCK_MS), false);
  const later = azOutputLockToken(now + 10);
  const overwritten = mergeAzOutputLock(notes, later);
  assert.equal(azOutputLockHeld(overwritten, token), false);
  assert.equal(azOutputLockHeld(overwritten, later), true);
});


test("promotion repairs missing Production Request Outputs from the saved plan", () => {
  const reconcile = worker.slice(
    worker.indexOf("async function item4ReconcileEnabledPlanOutputs"),
    worker.indexOf("async function acquireAzOutputLock"),
  );
  assert.match(reconcile, /if \(!enabledRows\.length\)/);
  assert.match(reconcile, /Studio_Output_Plan_JSON/);
  assert.match(reconcile, /await item4SyncPlanOutputs\(env, requestRecord, planItems\)/);
});

test("finished-video output sync preserves a fresh single-owner lock", () => {
  const sync = worker.slice(
    worker.indexOf("async function item4SyncPlanOutputs"),
    worker.indexOf("async function buildItem4OutputPlan"),
  );
  assert.match(sync, /if \(!azLock\.acquired\)/);
  assert.match(sync, /item4CollapseDuplicatePlanOutputs/);
  assert.match(sync, /return;/);
  assert.doesNotMatch(sync, /if \(!lockedRows\.length\)/);
});


test("finished-video destination sync skips the broad occupancy read while holding its output lock", () => {
  const sync = worker.slice(
    worker.indexOf("async function item4SyncPlanOutputs"),
    worker.indexOf("async function buildItem4OutputPlan"),
  );
  assert.match(sync, /const occupied = finishedVideo \? \{\} : await studioLoadPlanScheduleOccupancy\(env, \{/);
  assert.match(sync, /excludeRequestId: productionRequestId/);
  assert.match(sync, /profile: await item4ProductionProfileRecord\(env, requestRecord\)/);
});

test("finished-video plan rebuild keeps variants Not Needed", () => {
  const plan = worker.slice(
    worker.indexOf("async function buildItem4OutputPlan"),
    worker.indexOf("async function getItem4OutputPlan"),
  );
  assert.match(plan, /Studio_Variant_Status:finishedVideo\?"Not Needed":"None"/);
});



test("completed-video mode is explicit, with legacy fallback", async () => {
  const { finishedPublishMode } = await import("./az-finished-video.mjs");
  assert.equal(finishedPublishMode("origin=az-finished-video\naz-publish-mode=approval"), "approval");
  assert.equal(finishedPublishMode("origin=az-finished-video; az-publish-mode=immediate"), "immediate");
  assert.equal(finishedPublishMode("origin=az-finished-video; az-publish-mode=immediate."), "immediate");
  assert.equal(finishedPublishMode("origin=az-finished-video"), "legacy");
});
test("Publish Now refuses missing, duplicate, and unready destinations", async () => {
  const { finishedPublishPreflight } = await import("./az-finished-video.mjs");
  const full = FINISHED_DESTINATION_KEYS.map((key) => {
    const [platform, output_type] = key.split("::");
    return { platform, output_type, ready: true };
  });
  assert.equal(finishedPublishPreflight(full).ok, true);
  assert.deepEqual(finishedPublishPreflight(full.slice(1)).missing, ["Instagram::Reel"]);
  const blocked = finishedPublishPreflight(full.map((row, index) => index === 3 ? { ...row, ready: false } : row));
  assert.deepEqual(blocked.blocked, ["YouTube::Short"]);
  assert.equal(blocked.ok, false);
  assert.deepEqual(finishedPublishPreflight([...full, full[0]]).duplicates, ["Instagram::Reel"]);
  assert.deepEqual(finishedPublishPreflight([...full, { platform: "LinkedIn", output_type: "Video", ready: true }]).unsupported, ["LinkedIn::Video"]);
  assert.equal(finishedPublishPreflight([{ platform: "YouTube", output_type: "Standard Video", ready: true }], { notes: "source-aspect=horizontal" }).ok, true);
});
test("finished-video worker checks approval mode and complete family", () => {
  const start = worker.indexOf("async function azAutoApproveIfReady");
  assert.ok(start >= 0);
  const az = worker.slice(start, worker.indexOf("async function azEnsurePlatformOutputs", start));
  assert.ok(az.includes('publishMode === "approval"'));
  assert.ok(az.includes("finishedPublishPreflight(outputs.map"));
  assert.ok(az.includes("publish_now_preflight"));
  assert.ok(az.includes('scheduled_post_date: "immediate", publish_now: true'));
  const advanceStart = worker.indexOf("async function advanceAzFinishedVideo");
  assert.ok(advanceStart >= 0);
  const advance = worker.slice(advanceStart, worker.indexOf("async function opsForceAzNavyPierTitle", advanceStart));
  assert.ok(advance.includes('finishedPublishMode(studioRequestNotesText(record)) === "approval"'));
});

test("Publish Now uses staged approvals and releases the complete group together", () => {
  const start = worker.indexOf("async function azAutoApproveIfReady");
  const stop = worker.indexOf("async function azEnsurePlatformOutputs", start);
  assert.ok(start >= 0 && stop > start, "finished-video approval function is present");
  const approval = worker.slice(start, stop);
  assert.match(approval, /deferPublishUntilGroupRelease: true/);
  assert.match(approval, /armedCount === releasable\.length/);
  assert.match(approval, /partial_group_release/);
  assert.match(approval, /airtableBatchUpdate\(env, env\.AIRTABLE_OUTPUT_TABLE_ID/);
  assert.match(approval, /Publish_Method: "Automated"/);
  assert.match(approval, /released\.length !== releasable\.length/);
  assert.match(approval, /group_release_readback_failed/);
  // Both the atomic reservation and legacy approval write path must defer.
  const approvalWriters = fs.readFileSync(path.join(here, "worker-functions-04.mjs"), "utf8");
  const deferMatches = approvalWriters.match(/Auto_Publish_Enabled: options\.deferPublishUntilGroupRelease !== true/g) || [];
  assert.equal(deferMatches.length, 2, "both atomic and legacy approval paths must hold auto publish before group release");
});

test("Publish Now writes an explicit immediate timestamp rather than an MAE slot", () => {
  const fn = worker.slice(
    worker.indexOf("function studioPublishScheduleFields"),
    worker.indexOf("function studioStorySiblingStamp")
  );
  assert.match(fn, /String\(raw\)\.trim\(\)\.toLowerCase\(\) === "immediate"/);
  assert.match(fn, /requestedIso = new Date\(\)\.toISOString\(\)/);
  assert.match(fn, /if \(immediate && !bumped && !options\.forceWrite\) return \{\}/);
});

test("Staged Publish Now outputs cannot enter the guarded publisher before group release", () => {
  const start = worker.indexOf("function studioPublishCanDispatchNow");
  const end = worker.indexOf("function studioPromoteDuePublishStatus", start);
  assert.ok(start >= 0 && end > start);
  const guard = worker.slice(start, end);
  assert.match(guard, /az-publish-mode=immediate/);
  assert.match(guard, /Auto_Publish_Enabled/);
  assert.match(guard, /return false/);
  const dispatchStart = worker.indexOf("async function studioDispatchApprovedPublishNow");
  const dispatch = worker.slice(dispatchStart, worker.indexOf("async function studioDispatchApprovedPublishTail", dispatchStart));
  assert.ok(dispatch.includes("studioPublishCanDispatchNow(record)"));
});

test("Completed Video only records Publish Now success after a durable Airtable batch release", () => {
  const functionSource = fs.readFileSync(path.join(here, "worker-functions-01.mjs"), "utf8");
  const fn = functionSource.slice(
    functionSource.indexOf("async function azAutoApproveIfReady"),
    functionSource.indexOf("async function azEnsurePlatformOutputs")
  );
  assert.match(fn, /const markGroupReleased = async/);
  assert.match(fn, /az-publish-now-released=/);
  assert.match(fn, /airtableBatchUpdate\(env, env\.AIRTABLE_OUTPUT_TABLE_ID/);
  const release = fn.indexOf("const released = await airtableBatchUpdate");
  const marker = fn.indexOf("await markGroupReleased()", release);
  assert.ok(release >= 0 && marker > release, "receipt must be written after verified release");
});

test("Completed Video Home progress does not confuse staged approval with published release", () => {
  const browser = fs.readFileSync(path.join(here, "../studio-web/assets/app-item4-1008.js"), "utf8");
  assert.match(browser, /azFinishedGroupReleased = \/az-publish-now-released=/);
  assert.match(browser, /const released = \/az-publish-now-released=/);
  const begin = browser.indexOf("  function azProgressStage(");
  const finish = browser.indexOf("  async function pollAzFinishedProgress(", begin);
  assert.ok(begin >= 0 && finish > begin);
  const context = {
    item4WorkspaceCompressionFailed: () => false,
    item4WorkspaceNeedsCompression: () => false,
    azVerifiedUpload: () => true,
    outputHasLivePostUrl: () => false,
  };
  vm.runInNewContext(browser.slice(begin, finish), context);
  const workspace = { assets_status: "Ready" };
  const staged = [{ enabled: true, active: true, platform_output_links: ["recExample"], status: "Approved for Publishing" }];
  assert.equal(context.azProgressStage(workspace, staged, "immediate", false), "group-release");
  assert.equal(context.azProgressStage(workspace, staged, "immediate", true), "queued");
  assert.equal(context.azProgressStage(workspace, staged, "approval", false), "cover/caption");
  assert.notEqual(context.azDestinationStatus({studio_state:"Approved",publish_status:"Ready to Schedule"}), "Published");
  assert.notEqual(context.azDestinationStatus({studio_state:"Published",publish_status:"Published"}), "Published");
  assert.equal(context.azDestinationStatus({studio_state:"Published",publish_status:"Published",published_at:"2026-12-06"}), "Published");
  assert.match(browser, /No output dispatches until the complete Publish Now group is released/);
});

test("finished-video retry does not rewrite twelve retired unlinked plan rows", async () => {
  const source = fs.readFileSync(path.join(here, "worker-functions-01.mjs"), "utf8");
  const begin = source.indexOf("async function item4CollapseDuplicatePlanOutputs(");
  const end = source.indexOf("/*__STUDIO_WORKER_END:item4CollapseDuplicatePlanOutputs__*/",begin);
  assert.ok(begin >= 0 && end > begin);
  const writes = [];
  const context = {f:(row,key)=>row.fields[key], item4RowHasPlatformOutput:row=>Boolean(row.fields.Platform_Output?.length),
    pickDuplicateOutputKeepers, canonicalFinishedDestinationKey, arrayOrEmpty:x=>Array.isArray(x)?x:[],
    airtableFetch:async (...args)=>{writes.push(args);return {};}, PRODUCTION_REQUEST_OUTPUT_TABLE:"pro", STUDIO_PLATFORM_OUTPUT_TABLE:"po"};
  vm.runInNewContext(source.slice(begin,end),context);
  const rows = FINISHED_DESTINATION_KEYS.flatMap((key,index)=>{
    const [Platform,Output_Type]=key.split("::");
    return [0,1,2].map(n=>({id:"rec"+index+n,fields:{Platform,Output_Type,Enabled:n===2,Active:n===2,Created_At:"2026-12-06T00:00:0"+n+"Z",Output_Order:index+1}}));
  });
  const result=await context.item4CollapseDuplicatePlanOutputs({},rows,{finishedVideo:true});
  assert.equal(result.collapsed,0);
  assert.equal(writes.length,0);
  rows[0].fields.Enabled=true;
  rows[0].fields.Active=true;
  const next=await context.item4CollapseDuplicatePlanOutputs({},rows,{finishedVideo:true});
  assert.equal(next.collapsed,1);
  assert.equal(writes.length,1);
});
test("retired configuration cannot replace a live canonical destination",()=>{
  const {keepers}=pickDuplicateOutputKeepers([
    {id:"old",platform:"Facebook",output_type:"Story",enabled:false,created_at:"2026-01-01"},
    {id:"live",platform:"Facebook",output_type:"Story",enabled:true,created_at:"2026-01-02"}
  ]);
  assert.equal(keepers[0].id,"live");
});
test("Home finished-video uses a single original master and bounded missing-only fanout",()=>{
  const source=fs.readFileSync(path.join(here,"worker-functions-02.mjs"),"utf8");
  const packageBegin=source.indexOf("function item4FinishedSourcePackageForOutput(");
  const packageEnd=source.indexOf("/*__STUDIO_WORKER_END:item4FinishedSourcePackageForOutput__*/",packageBegin);
  assert.ok(packageBegin>=0&&packageEnd>packageBegin);
  const context={studioFinishedOriginKind:()=>"finished-video",item4AssetManifest:()=>[{id:"v1",name:"final.mp4",duration_seconds:20.266666666666666}],f:(row,k)=>row?.fields?.[k],item4ParseJson:()=>null,item4BridgePlanKey:(p,t)=>p+"::"+t,item4LooksLikeVideoAsset:()=>true,studioAzIsStory:t=>t==="Story",studioIsAzFinishedVideo:()=>true,item4FinishedMasterPlayUrl:()=>"https://media.chicagoshining.com/original.mp4"};
  vm.runInNewContext(source.slice(packageBegin,packageEnd),context);
  for(const key of FINISHED_DESTINATION_KEYS){
    const [Platform,Output_Type]=key.split("::");
    const pack=context.item4FinishedSourcePackageForOutput({id:"request"},{fields:{Platform,Output_Type}},{});
    assert.equal(pack.finished,true);
    assert.equal(pack.composition_id,null);
    assert.equal(pack.clips[0].source_asset_id,"v1");
    assert.equal(pack.clips[0].url,"https://media.chicagoshining.com/original.mp4");
  }
  assert.match(worker,/onlyMissing: true, limit: Math\.min\(2, azExpectedOutputCount/);
  assert.match(worker,/shared_original_master_not_verified/);
});


test("4208 guarded AZ resumes one explicit live request, excludes released and legacy, never falls back to archive",async()=>{
 const code=fs.readFileSync(path.join(here,"worker-functions-01.mjs"),"utf8");
 const start=code.indexOf("export async function resumeAzFinishedVideoRequests(");
 const end=code.indexOf("/*__STUDIO_WORKER_END:resumeAzFinishedVideoRequests__*/",start);
 assert.ok(start>=0&&end>start);
 const row=(id,mode,status="Submitted",extra="")=>({id,fields:{Request_Status:status,Production_Notes:"origin=az-finished-video; az-auto-queue=1; "+(mode?"az-publish-mode="+mode+"; ":"")+extra}});
 let rows=[row("legacy",""),row("done","immediate","Promoted","az-publish-now-released=2026-12-06T17:00:00Z"),row("cancelled","immediate","Cancelled"),row("normal","approval"),row("live","immediate")];
 const called=[];let auth={organization:{record_id:"org"}};
 const context={studioPhase6WriteSource:()=>"supabase",studioSupabaseConfigured:()=>true,listSupabaseDeskInventoryRequests:async()=>rows,listRecords:async()=>assert.fail("guarded must never fallback"),f:(r,k)=>r?.fields?.[k],studioRequestNotesText:r=>r.fields.Production_Notes,studioIsAzFinishedVideo:()=>true,finishedPublishMode:notes=>/az-publish-mode=(immediate|approval)/.exec(notes)?.[1]||"legacy",resolveStudioCronAuthorization:async()=>auth,advanceAzFinishedVideo:async(_env,id)=>{called.push(id);return {waiting:"outputs"};}};
 vm.runInNewContext(code.slice(start,end).replace(/^export /,""),context);
 assert.equal((await context.resumeAzFinishedVideoRequests({},null,{guarded:true,scheduledTime:60000})).resumed,1);
 assert.deepEqual(called,["live"]);
 rows=null;
 assert.equal((await context.resumeAzFinishedVideoRequests({},null,{guarded:true})).skipped,"canonical_inventory_unavailable");
 rows=[row("live","immediate")];auth=null;
 assert.equal((await context.resumeAzFinishedVideoRequests({},null,{guarded:true})).skipped,"authorization_unavailable");
 assert.deepEqual(called,["live"]);
});


test("4208 exact published sibling is reconciled without replay; missing metadata requests bounded producer resume", async () => {
  const { finishedPublishPreflight } = await import("./az-finished-video.mjs");
  const { finishedVideoStageReceipt } = await import("./az-finished-staging.mjs");
  const source=fs.readFileSync(path.join(here,"worker-functions-01.mjs"),"utf8");
  const start=source.indexOf("export async function azAutoApproveIfReady(");
  const end=source.indexOf("/*__STUDIO_WORKER_END:azAutoApproveIfReady__*/",start);
  assert.ok(start>=0 && end>start);
  const master="https://media.chicagoshining.com/studio/previews/finished-video/recRequest/d48dde9bd841468184.mp4";
  const legacy=master.replace(/\.mp4$/i,"");
  const req={id:"recRequest",fields:{Production_Notes:"origin=az-finished-video; az-publish-mode=immediate"}};
  const plans=[], rows=[];
  for (const [index,key] of FINISHED_DESTINATION_KEYS.entries()) {
    const [Platform,Output_Type]=key.split("::"), id="recOut"+index, pro="recPro"+index;
    plans.push({id:pro,fields:{Enabled:true,Platform,Output_Type,Platform_Output:[id]}});
    rows.push({id,fields:{Platform,Studio_Output_Type:Output_Type,Production_Request_Output:[pro],
      Final_File_URL:legacy,Publish_Asset_URL:legacy,Output_Status:"Ready for Review",Publish_Status:"Not Ready"}});
  }
  const published=rows.find(x=>x.fields.Platform==="YouTube");
  Object.assign(published.fields,{Output_Status:"Published",Publish_Status:"Published",
    Published_At:"2026-12-06T17:30:06Z",Platform_Post_URL:"https://www.youtube.com/watch?v=receipt"});
  const resumes=[], writes=[], releases=[];
  const helpersStart=source.indexOf("export function item4NormalizeFinishedPlayUrl(");
  const helpersEnd=source.indexOf("/*__STUDIO_WORKER_END:item4FinishedPlayUrlEquivalent__*/",helpersStart);
  assert.ok(helpersStart>=0 && helpersEnd>helpersStart);
  const context={
    PRODUCTION_REQUEST_TABLE:"req",f:(r,k)=>r?.fields?.[k],arrayOrEmpty:x=>Array.isArray(x)?x:[],
    airtableFetch:async (_env,table,id)=>table==="req"?req:rows.find(x=>x.id===id),
    studioIsAzFinishedVideo:()=>true,finishedPublishMode:()=>"immediate",
    studioRequestNotesText:r=>r.fields.Production_Notes,
    outputRowsForProductionRequest:async()=>plans,isHorizontalFinishedAspect,azExpectedOutputCount,
    canonicalFinishedDestinationKey,studioOutputTypeLabel:r=>r.fields.Studio_Output_Type,
    item4AssetManifest:()=>[{url:master}],item4LooksLikeVideoAsset:()=>true,item4FinishedMasterPlayUrl:a=>a.url,
    item4UrlIsPublicPublishCdn:x=>String(x||"").startsWith("https://media.chicagoshining.com/studio/previews/"),
    item4PlatformOutputHasPublishedIdentity:r=>Boolean(r.fields.Platform_Post_URL || r.fields.Publish_Status==="Published"),
    finishedPublishPreflight,finishedVideoStageReceipt,azOutputQueueBlockers:r=>r.fields.Output_Caption?[]:["caption"],
    studioOutputReadyForPublishApproval:()=>true,
    enqueueStudioProductionJob:async(_env,id,options)=>{resumes.push({id,resume:options.resume});return {accepted:true};},
    airtableBatchUpdate:async(_env,_table,batch)=>{writes.push(...batch);return batch;},
    item4UpdateRequestState:async(_env,id,fields)=>{releases.push({id,fields});},
  };
  vm.runInNewContext(
    source.slice(helpersStart, helpersEnd).replace(/^export /gm,"") + "\n" +
    source.slice(start,end).replace(/^export /,""),
    context,
  );
  const invoke=()=>context.azAutoApproveIfReady({AIRTABLE_OUTPUT_TABLE_ID:"out"},req.id,{skipCover:true,skipFinals:true});
  const first=await invoke();
  assert.equal(first.waiting,"publish_now_preflight");
  assert.equal(first.blocked.length,5);
  assert.equal(resumes.length,1);
  assert.equal(resumes[0].resume,true);
  assert.equal(writes.length,0);
  assert.equal(releases.length,0);
  for(const row of rows.filter(r=>r!==published)) Object.assign(row.fields,{
    Output_Caption:"Prepared caption",Review_Status:"Approved",Output_Status:"Approved for Publishing",Auto_Publish_Enabled:false,
    Final_File_URL:master,Publish_Asset_URL:master});
  delete published.fields.Published_At;
  const uncertain=await invoke();
  assert.equal(uncertain.reason,"provider_identity_requires_reconciliation");
  assert.equal(writes.length,0);
  published.fields.Published_At="2026-12-06T17:30:06Z";
  const complete=await invoke();
  assert.equal(complete.released_count,5);
  assert.equal(writes.length,5);
  assert.ok(writes.every(x=>x.id!==published.id));
  assert.equal(releases.length,1);
  assert.equal(resumes.length,1);
});

test("4208 published extensionless finished-video stamp still matches the .mp4 master", () => {
  const source=fs.readFileSync(path.join(here,"worker-functions-01.mjs"),"utf8");
  const start=source.indexOf("export function item4NormalizeFinishedPlayUrl(");
  const end=source.indexOf("/*__STUDIO_WORKER_END:item4FinishedPlayUrlEquivalent__*/",start);
  assert.ok(start>=0 && end>start);
  const context={};
  vm.runInNewContext(source.slice(start,end).replace(/^export /gm,""),context);
  const master="https://media.chicagoshining.com/studio/previews/finished-video/recm5BUfC7iJtNnBD/d48dde9bd841468184.mp4";
  const legacy=master.replace(/\.mp4$/i,"");
  assert.equal(context.item4NormalizeFinishedPlayUrl(legacy),master);
  assert.equal(context.item4FinishedPlayUrlEquivalent(legacy,master),true);
  assert.equal(context.item4FinishedPlayUrlEquivalent(master,master),true);
  assert.equal(context.item4FinishedPlayUrlEquivalent(legacy,legacy+".bak"),false);
});

test("4208 guarded promoted immediate request prioritizes exact preflight, not repeated media scans", async()=>{
  const source=fs.readFileSync(path.join(here,"worker-functions-01.mjs"),"utf8");
  const start=source.indexOf("export async function advanceAzFinishedVideo(");
  const end=source.indexOf("/*__STUDIO_WORKER_END:advanceAzFinishedVideo__*/",start);
  assert.ok(start>=0&&end>start);
  const record={id:"recRequest",fields:{Production_Notes:"origin=az-finished-video; az-publish-mode=immediate",Request_Status:"Promoted",Studio_Output_Plan_Status:"Ready",Studio_Variant_Status:"Not Needed"}};
  const plans=FINISHED_DESTINATION_KEYS.map((key,i)=>({id:"recPro"+i,fields:{Enabled:true,Platform_Output:["recOut"+i]}}));
  let response={ok:true,approved_count:1}, approvals=0, covers=0, finals=0;
  const context={PRODUCTION_REQUEST_TABLE:"req",f:(r,k)=>r?.fields?.[k],
    airtableFetch:async()=>record,studioIsAzFinishedVideo:()=>true,
    studioRequestNotesText:r=>r.fields.Production_Notes,finishedPublishMode:()=> "immediate",
    item4AssetManifest:()=>[{}],item4AssetsNeedStudioCompress:()=>false,item4FinishedVideoMastersReady:()=>true,
    outputRowsForProductionRequest:async()=>plans,finishedEnabledKeysFromRows:()=>new Set(FINISHED_DESTINATION_KEYS),
    azExpectedOutputCount:()=>6,studioIsFinishedPassthrough:()=>true,arrayOrEmpty:x=>Array.isArray(x)?x:[],
    azAutoApproveIfReady:async(_env,id,opts)=>{approvals++;assert.equal(id,record.id);assert.equal(opts.canonicalGroupRead,true);assert.equal(opts.skipCover,true);assert.equal(opts.skipFinals,true);return response;},
    azEnsurePublicCovers:async()=>{covers++;return {ok:true};},
    azEnsurePublicFinalFiles:async()=>{finals++;return {ok:true};},
    azRestampFinishedStories:async()=>assert.fail("Home never needs Story rerender")};
  vm.runInNewContext(source.slice(start,end).replace(/^export /,""),context);
  const run=()=>context.advanceAzFinishedVideo({},record.id,{organization:{record_id:"org"}},null,{guarded:true});
  assert.equal((await run()).approved_count,1);
  assert.equal(approvals,1);assert.equal(covers,0);assert.equal(finals,0);
  response={waiting:"publish_now_preflight",reason:"shared_original_master_not_verified"};
  await run();assert.equal(finals,1);assert.equal(covers,0);
  response={waiting:"publish_now_preflight",metadata_missing:true};
  await run();assert.equal(covers,1);assert.equal(finals,1);
  response={waiting:"publish_now_preflight",reason:"provider_identity_requires_reconciliation"};
  await run();assert.equal(covers,1);assert.equal(finals,1);
});

test("4208 exact guarded inventory fails closed on missing linked output; no serial fallback", async()=>{
  const source=fs.readFileSync(path.join(here,"worker-functions-01.mjs"),"utf8");
  const start=source.indexOf("export async function azAutoApproveIfReady(");
  const end=source.indexOf("/*__STUDIO_WORKER_END:azAutoApproveIfReady__*/",start);
  const req={id:"recRequest",fields:{Production_Notes:"origin=az-finished-video; az-publish-mode=immediate",Promoted_Content_Item:["recParent"]}};
  const plans=FINISHED_DESTINATION_KEYS.map((key,i)=>{const [Platform,Output_Type]=key.split("::");return {id:"recPro"+i,fields:{Enabled:true,Platform,Output_Type,Platform_Output:["recOut"+i]}};});
  let groupReads=0;
  const context={PRODUCTION_REQUEST_TABLE:"req",f:(r,k)=>r?.fields?.[k],arrayOrEmpty:x=>Array.isArray(x)?x:[],
    airtableFetch:async(_env,table)=>{assert.equal(table,"req");return req;},
    studioIsAzFinishedVideo:()=>true,studioRequestNotesText:r=>r.fields.Production_Notes,
    finishedPublishMode:()=> "immediate",outputRowsForProductionRequest:async()=>plans,
    isHorizontalFinishedAspect,azExpectedOutputCount,studioFirstLinkedId:x=>x?.[0],
    listSupabaseContentPlatformOutputs:async(_env,id,opts)=>{groupReads++;assert.equal(id,"recParent");assert.equal(opts.limit,30);return [];},
    canonicalFinishedDestinationKey,studioOutputTypeLabel:r=>r.fields.Studio_Output_Type};
  vm.runInNewContext(source.slice(start,end).replace(/^export /,""),context);
  const result=await context.azAutoApproveIfReady({AIRTABLE_OUTPUT_TABLE_ID:"out"},req.id,{skipCover:true,skipFinals:true,canonicalGroupRead:true});
  assert.equal(result.reason,"canonical_linked_output_missing");assert.equal(groupReads,1);
});

test("4208 C2351 partial release preserves existing TikTok owner and stages remaining exact destinations", async()=>{
  const { finishedPublishPreflight } = await import("./az-finished-video.mjs");
  const { finishedVideoStageReceipt, stageFinishedVideoGroupMember } = await import("./az-finished-staging.mjs");
  const source=fs.readFileSync(path.join(here,"worker-functions-01.mjs"),"utf8");
  const start=source.indexOf("export async function azAutoApproveIfReady(");
  const end=source.indexOf("/*__STUDIO_WORKER_END:azAutoApproveIfReady__*/",start);
  const req={id:"rec12345678901234",fields:{Production_Notes:"origin=az-finished-video; az-publish-mode=immediate"}};
  const master="https://media.chicagoshining.com/studio/previews/finished-video/recRequest/file.mp4";
  const plans=[], rows=[];
  for(const [i,key] of FINISHED_DESTINATION_KEYS.entries()){
    const [Platform,Output_Type]=key.split("::");
    const outputId="rec"+String(i+100).padStart(14,"0");
    plans.push({id:"recPro"+i,fields:{Enabled:true,Platform,Output_Type,Platform_Output:[outputId]}});
    rows.push({id:outputId,fields:{Platform,Studio_Output_Type:Output_Type,Production_Request_Output:["recPro"+i],Output_Notes:"az-publish-mode=immediate",Final_File_URL:master,Publish_Asset_URL:master,Output_Status:"Ready for Review",Publish_Status:"Ready to Publish",Output_Caption:"caption"}});
  }
  const yt=rows.find(r=>r.fields.Platform==="YouTube"),tt=rows.find(r=>r.fields.Platform==="TikTok");
  Object.assign(yt.fields,{Output_Status:"Published",Publish_Status:"Published",Published_At:"2026-12-07T00:08:14Z",Platform_Post_URL:"https://www.youtube.com/watch?v=existing"});
  Object.assign(tt.fields,{Output_Status:"Approved for Publishing",Review_Status:"Approved",Auto_Publish_Enabled:true,Review_Notes:"Completed Video — all-outputs Publish Now\\n\\nStudio Pipeline approved for publishing at 2026-12-07T00:09:01Z.",Publish_Attempt_Count:1,TikTok_Draft_Status:"Ready for Delivery"});
  const untouched=JSON.stringify([yt,tt]),stages=[],writes=[],markers=[];
  let loseApprovalReadback=false;
  const ctx={PRODUCTION_REQUEST_TABLE:"req",f:(r,k)=>r?.fields?.[k],arrayOrEmpty:x=>Array.isArray(x)?x:[],
    airtableFetch:async(_e,table,id,options)=>{
      if(table==="req")return req;
      const row=rows.find(r=>r.id===id);
      if(options?.method==="PATCH"){assert.notEqual(row,yt);assert.notEqual(row,tt);stages.push(id);Object.assign(row.fields,JSON.parse(options.body).fields);}
      return row;
    },
    studioIsAzFinishedVideo:()=>true,finishedPublishMode:()=>"immediate",studioRequestNotesText:r=>r.fields.Production_Notes,
    outputRowsForProductionRequest:async()=>plans,isHorizontalFinishedAspect,azExpectedOutputCount,canonicalFinishedDestinationKey,
    studioOutputTypeLabel:r=>r.fields.Studio_Output_Type,item4AssetManifest:()=>[{url:master}],item4LooksLikeVideoAsset:()=>true,
    item4FinishedMasterPlayUrl:a=>a.url,item4UrlIsPublicPublishCdn:x=>x===master,item4NormalizeFinishedPlayUrl:x=>x,
    item4FinishedPlayUrlEquivalent:(x,y)=>x===y,item4PlatformOutputHasPublishedIdentity:r=>Boolean(r.fields.Platform_Post_URL),
    finishedPublishPreflight,azOutputQueueBlockers:()=>[],studioOutputReadyForPublishApproval:r=>r.fields.Output_Status==="Ready for Review",
    studioAzIsStory:x=>x==="Story",item4ProductionProfileRecord:async()=>null,studioFlattenOccupiedByPlatform:()=>[],
    studioScheduleTimeZoneForRecord:async()=>"America/Chicago",studioOccupiedForPlatform:()=>[],studioAzScheduleKey:(p,t)=>p+"::"+t,
    studioScheduleMs:Date.parse,finishedVideoStageReceipt,stageFinishedVideoGroupMember,
    withOutputApprovalLock:async(_bucket,_id,execute)=>execute(),
    approveOutputRecordForPublishing:async(_e,row,_n,stamp,_p,opts)=>{
      assert.notEqual(row,tt);assert.notEqual(row,yt);assert.equal(opts.deferPublishUntilGroupRelease,true);
      assert.equal(stages.length,4,"every remaining member staged before reservation");
      if(loseApprovalReadback) return {...row,fields:{...row.fields,Review_Status:"Approved"}};
      Object.assign(row.fields,{Review_Status:"Approved",Output_Status:"Approved for Publishing",Auto_Publish_Enabled:false,Publish_Status:"Ready to Publish",Scheduled_Post_Date:stamp});return row;
    },
    airtableBatchUpdate:async(_e,_t,batch)=>{writes.push(...batch);return batch;},
    item4UpdateRequestState:async(_e,_id,fields)=>markers.push(fields)};
  vm.runInNewContext(source.slice(start,end).replace(/^export /,""),ctx);
  const run=()=>ctx.azAutoApproveIfReady({AIRTABLE_OUTPUT_TABLE_ID:"out"},req.id,{skipCover:true,skipFinals:true});
  const unexpected=rows.find(r=>r!==yt&&r!==tt);
  unexpected.fields.Auto_Publish_Enabled=true;
  assert.equal((await run()).reason,"partial_group_release");
  assert.equal(stages.length,0);assert.equal(writes.length,0);
  delete unexpected.fields.Auto_Publish_Enabled;
  for(let i=0;i<4;i++){const res=await run();assert.equal(res.staged_count,1);assert.equal(writes.length,0);}
  loseApprovalReadback=true;
  assert.equal((await run()).reason,"staged_approval_readback_mismatch");
  assert.equal(writes.length,0);assert.equal(markers.length,0);
  loseApprovalReadback=false;
  for(let i=0;i<4;i++){const res=await run();assert.equal(res.approved_count,1);assert.equal(writes.length,0);}
  const done=await run();assert.equal(done.released_count,4);assert.equal(new Set(stages).size,4);
  assert.equal(writes.length,4);assert.ok(writes.every(x=>x.id!==tt.id&&x.id!==yt.id&&x.fields.Auto_Publish_Enabled===true&&!("Scheduled_Post_Date" in x.fields)));
  assert.equal(JSON.stringify([yt,tt]),untouched);assert.equal(markers.length,1);
  tt.fields.Review_Notes="unrelated manual approval";
  assert.equal((await run()).reason,"partial_group_release");
  assert.equal(writes.length,4);
});

test("4208 technical staging is a verified non-scheduling receipt",async()=>{
  const {stageFinishedVideoGroupMember,finishedVideoStageReceipt}=await import("./az-finished-staging.mjs");
  const requestId="rec12345678901234",id="rec12345678901235";
  const row={id,fields:{Output_Notes:"az-publish-mode=immediate",Output_Status:"Ready for Review",Publish_Status:"Ready to Publish"}};
  let patches=0,reads=0;
  const args={requestId,outputId:id,ready:()=>true,lock:async(_id,fn)=>fn(),read:async()=>{reads++;return row;},
    patch:async(_id,fields)=>{patches++;assert.equal(fields.Auto_Publish_Enabled,false);assert.equal(fields.Publish_Status,"Not Ready");
      assert.ok(!("Scheduled_Post_Date" in fields));assert.ok(!("Review_Status" in fields));Object.assign(row.fields,fields);}};
  await stageFinishedVideoGroupMember(args);
  assert.equal(reads,2);assert.equal(patches,1);assert.equal(row.fields.Output_Status,"Ready for Review");
  assert.ok(finishedVideoStageReceipt(row.fields.Review_Notes,requestId));
  assert.ok(finishedVideoStageReceipt("old\\n\\naz-group-stage-v2="+requestId,requestId));
  row.fields.Auto_Publish_Enabled=true;
  await assert.rejects(()=>stageFinishedVideoGroupMember(args),/unarmed/);
  assert.equal(patches,1);
});

test("4208 explicit held Publish Now reserves the immediate timestamp without a calendar scan",async()=>{
  const source=fs.readFileSync(path.join(here,"worker-functions-04.mjs"),"utf8");
  const start=source.indexOf("async function studioApproveOutputRecordAtomic(");
  const end=source.indexOf("export async function approveOutputRecordForPublishing(",start);
  assert.ok(start>=0&&end>start);
  let scans=0,planned;
  const profile={id:"rec12345678901234"},row={id:"rec12345678901235",fields:{Platform:"Instagram",Studio_Output_Type:"Reel",Final_File_URL:"original.mp4"}};
  const due="2026-12-07T00:59:00.000Z";
  const ctx={f:(r,k)=>r?.fields?.[k],studioEnsureNativePublishSlides:async(_e,r)=>r,
    studioFirstLinkedId:()=>null,studioInvalidateOccupiedScheduleCache:()=>{},
    studioOccupiedSchedulesOrEmpty:async()=>{scans++;throw Error("calendar unavailable");},
    studioOccupiedForLane:()=>[],studioOccupiedForPlatform:()=>[],
    studioPublishScheduleFields:(payload,_r,options)=>{assert.equal(payload.scheduled_post_date,"immediate");assert.equal(options.forceWrite,true);return {Scheduled_Post_Date:due,Publish_Status:"Ready to Publish"};},
    studioPublishHandoffFields:()=>({}),runAtomicScheduleTransaction:async(_e,op,callbacks)=>{
      assert.equal(op.platform_output_record_id,row.id);
      planned=await callbacks.plan({occupied_reservations:[]});return {value:row};
    }};
  vm.runInNewContext(source.slice(start,end),ctx);
  const invoke=(defer)=>ctx.studioApproveOutputRecordAtomic({},row,"Completed Video — all-outputs Publish Now",due,{publish_now:true,scheduled_post_date:"immediate"},{profile,horizonDays:30,timeZone:"America/Chicago",deferPublishUntilGroupRelease:defer});
  await invoke(true);
  assert.equal(scans,0);assert.equal(planned.selectedIso,due);
  assert.equal(planned.patchFields.Auto_Publish_Enabled,false);
  assert.equal(planned.patchFields.Review_Status,"Approved");
  await assert.rejects(()=>invoke(false),/calendar unavailable/);
  assert.equal(scans,1);
});

test("4208 guarded immediate approval can reconcile only the exact fenced schedule owner",async()=>{
  const {recoverFinishedVideoReservation}=await import("./az-finished-reservation-recovery.mjs");
  const profileId="rec12345678901234",id="rec12345678901235";
  const lane={content_profile_id:profileId,platform:"instagram"};
  const due="2026-12-07T01:00:00.000Z";
  const lock={state:"Recovery Required",owner_operation_id:"old",reservation_id:"res-1",fencing_generation:4,platform_output_record_id:id};
  const active={reservation_id:"res-1",fencing_generation:4,platform_output_record_id:id,action:"reserve",selected_iso:due};
  const snapshot={ok:true,lane,lock,active_reservation:active};
  const row={id,fields:{Content_Profile:[profileId],Platform:"Instagram"}};
  let calls=0,reads=0,wait=true;
  const deps={enabled:()=>true,readLane:async()=>snapshot,readOutput:async()=>{reads++;return row;},
    reconcile:async(_e,args)=>{calls++;assert.equal(args.expected_reservation_id,"res-1");assert.equal(args.expected_fencing_generation,4);assert.equal(args.expected_platform_output_record_id,id);
      assert.equal(args.observation,row.fields.Scheduled_Post_Date?"committed":"not_committed");
      if(wait)throw Object.assign(new Error("pending stable read"),{code:"recovery_still_ambiguous"});
      return {reconciled:true,committed:!!row.fields.Scheduled_Post_Date};}};
  const invoke=(code="lane_quarantined")=>recoverFinishedVideoReservation({}, {profileId,platform:"Instagram",error:{code}},deps);
  assert.equal((await invoke("other")).status,"not_recoverable");assert.equal(calls,0);
  lock.state="Verifying";lock.lease_expired=false;
  assert.equal((await invoke()).status,"owner_live_or_prewrite");assert.equal(reads,0);
  lock.state="Recovery Required";
  row.fields.Content_Profile=["wrong"];
  assert.equal((await invoke()).status,"canonical_owner_mismatch");assert.equal(calls,0);
  row.fields.Content_Profile=[profileId];
  row.fields.Auto_Publish_Enabled=true;
  assert.equal((await invoke()).status,"possible_external_commit");assert.equal(calls,0);
  row.fields.Auto_Publish_Enabled=false;
  assert.equal((await invoke()).status,"stable_read_pending");assert.equal(calls,1);
  wait=false;assert.equal((await invoke()).status,"reconciled");assert.equal(calls,2);
  row.fields.Scheduled_Post_Date=due;
  assert.equal((await invoke()).committed,true);assert.equal(calls,3);
  row.fields.Studio_Scheduled_At="2026-12-07T01:01:00Z";
  assert.equal((await invoke()).status,"ambiguous_authoritative_schedule");assert.equal(calls,3);
});

test("4296 MAE authorization is explicit, not a legacy or manual-review alias", async()=>{
  const { finishedPublishMode } = await import("./az-finished-video.mjs");
  assert.equal(finishedPublishMode("origin=az-finished-video; az-publish-mode=mae"),"invalid");
  assert.equal(finishedPublishMode("origin=az-finished-video; az-publish-mode=mae; az-mae-authorized=1"),"mae");
  assert.equal(finishedPublishMode("az-publish-mode=mae; az-mae-authorized=1; az-publish-mode=immediate"),"invalid");
  assert.equal(finishedPublishMode("az-publish-mode=approval"),"approval");
});
test("4296 exact MAE group waits for metadata, reserves one future slot per tick, never replays booked siblings", async()=>{
  const {finishedPublishMode,finishedPublishPreflight}=await import("./az-finished-video.mjs");
  const source=fs.readFileSync(path.join(here,"worker-functions-01.mjs"),"utf8");
  const start=source.indexOf("export async function azAutoApproveIfReady(");
  const end=source.indexOf("/*__STUDIO_WORKER_END:azAutoApproveIfReady__*/",start);
  const master="https://media.chicagoshining.com/studio/previews/finished-video/recRequest/original.mp4";
  const req={id:"recRequest",fields:{Production_Notes:"origin=az-finished-video; az-publish-mode=mae; az-mae-authorized=1"}};
  const plans=[],rows=[],calls=[],resumes=[],canonicalReads=[];
  let blockCanonicalRequest=false;
  for(const [i,key] of FINISHED_DESTINATION_KEYS.entries()){
    const [Platform,Output_Type]=key.split("::"),id="recOut"+i,pro="recPro"+i;
    plans.push({id:pro,fields:{Enabled:true,Platform,Output_Type,Platform_Output:[id]}});
    rows.push({id,fields:{Platform,Studio_Output_Type:Output_Type,Production_Request_Output:[pro],Content_Profile:["recProfile"],Final_File_URL:master,Publish_Asset_URL:master,Output_Status:"Ready for Review",Publish_Status:"Not Ready",Output_Caption:"caption"}});
  }
  const context={
    PRODUCTION_REQUEST_TABLE:"req",f:(r,k)=>r?.fields?.[k],arrayOrEmpty:x=>Array.isArray(x)?x:[],
    airtableFetch:async(_e,t,id)=>t==="req"?req:rows.find(r=>r.id===id),
    finishedVideoCanonicalRead:async(_e,t,id)=>{
      canonicalReads.push([t,id]);
      return t==="Production Requests"?(blockCanonicalRequest?null:req):rows.find(r=>r.id===id);
    },
    studioIsAzFinishedVideo:()=>true,finishedPublishMode,studioRequestNotesText:r=>r.fields.Production_Notes,
    outputRowsForProductionRequest:async()=>plans,isHorizontalFinishedAspect,azExpectedOutputCount,canonicalFinishedDestinationKey,
    studioOutputTypeLabel:r=>r.fields.Studio_Output_Type,studioAzIsStory:t=>/story/i.test(t),
    item4AssetManifest:()=>[{url:master}],item4LooksLikeVideoAsset:()=>true,item4FinishedMasterPlayUrl:a=>a.url,
    item4NormalizeFinishedPlayUrl:u=>u,item4FinishedPlayUrlEquivalent:(a,b)=>a===b,item4UrlIsPublicPublishCdn:()=>true,
    item4PlatformOutputHasPublishedIdentity:r=>Boolean(r.fields.Platform_Post_URL),
    finishedPublishPreflight,azOutputQueueBlockers:r=>r.fields.Output_Caption?[]:["caption"],
    studioOutputReadyForPublishApproval:r=>r.fields.Output_Status==="Ready for Review",
    item4ProductionProfileRecord:async()=>({id:"recProfile"}),
    enqueueStudioProductionJob:async(_e,id)=>resumes.push(id),
    approveOutputRecordForPublishing:async(_e,row,note,_stamp,payload,options)=>{
      assert.equal(payload.publish_now,undefined);
      assert.equal(payload.scheduled_post_date,undefined);
      assert.equal(options.recheckBestSlot,true);
      assert.equal(options.requireFutureSchedule,true);
      calls.push(row.id);
      Object.assign(row.fields,{Review_Status:"Approved",Output_Status:"Approved for Publishing",Publish_Status:"Ready to Schedule",Auto_Publish_Enabled:true,Publish_Method:"Automated",Review_Notes:note,Scheduled_Post_Date:"2099-01-01T16:00:00Z"});
      return row;
    },
    item4UpdateRequestState:async(_e,_id,fields)=>Object.assign(req.fields,fields),
    finishedReservationRecoveryError:()=>false
  };
  vm.runInNewContext(source.slice(start,end).replace(/^export /,""),context);
  const run=()=>context.azAutoApproveIfReady({AIRTABLE_OUTPUT_TABLE_ID:"out"},req.id,{skipCover:true,skipFinals:true});
  rows[1].fields.Output_Caption="";
  assert.equal((await run()).reason,"destination_not_ready");
  assert.equal(calls.length,0);assert.equal(resumes.length,1);
  rows[1].fields.Output_Caption="caption";
  for(let i=0;i<6;i++) assert.equal((await run()).scheduled_count,i+1);
  assert.equal(new Set(calls).size,6);
  blockCanonicalRequest=true;
  assert.equal((await run()).reason,"canonical_request_readback_unverified");
  assert.doesNotMatch(req.fields.Production_Notes,/az-mae-scheduled=/);
  blockCanonicalRequest=false;
  assert.equal((await run()).skipped,"already_queued");
  assert.equal(canonicalReads.filter(([t])=>t==="Platform Outputs").length,6);
  assert.equal(canonicalReads.filter(([t])=>t==="Production Requests").length,2);
  assert.match(req.fields.Production_Notes,/az-mae-scheduled=/);
  assert.equal(calls.length,6);
});


// #4604: C2438/C2440 reached a real Content Item but were stranded at 0/6.
// The existing request must retain Submitted and delivery intent until all
// destinations have passed committed readback.
test("finished video binds only exact reciprocal Submitted owner before fanout", async () => {
  const source = fs.readFileSync(path.join(here,"worker-functions-02.mjs"),"utf8");
  const start = source.indexOf("export async function bindFinishedVideoPromotionOwner(");
  const end = source.indexOf("/*__STUDIO_WORKER_END:bindFinishedVideoPromotionOwner__*/",start);
  assert.ok(start>=0 && end>start);
  for (const mode of ["immediate","mae","approval"]) {
    const requestId="recn1FP0Mu2C9adWS", parentId="rece3kCGhyvRdu2HD", ideaId="rec5QsmVMfTtdHcOk";
    let request={id:"request-uuid",airtable_record_id:requestId,idea_candidate_id:"idea-uuid",
      request_status:"Submitted",production_notes:"origin=az-finished-video; az-publish-mode="+mode,
      publish_status:{Active:true,Other:"preserve"},promoted_content_item_id:null,updated_at:"2026-12-13T21:18:35Z"};
    const idea={id:"idea-uuid",airtable_record_id:ideaId,status:"Promoted",content_profile_id:"profile",
      payload:{Promoted_Content_Record_ID:parentId,"Production Requests":[requestId]}};
    const parent={id:"parent-uuid",airtable_record_id:parentId,production_request_id:request.id,
      content_profile_id:"profile",content_status:"Idea Approved",extras:{Production_Request:[requestId]}};
    let writes=0, conflict=false;
    const context={isAzFinishedVideoOrigin,finishedPublishMode:notes=>/az-publish-mode=(immediate|mae|approval)/.exec(notes)?.[1],
      HttpError:class extends Error {constructor(status,message){super(message);this.status=status;}},
      selectedVoRest:async(_env,path,options)=>{
        if(path.startsWith("idea_candidates?"))return [idea];
        if(path.startsWith("content_items?"))return [parent];
        if(options?.method==="PATCH"){
          writes++;
          assert.match(path,/request_status=eq.Submitted/);
          assert.match(path,request.promoted_content_item_id ? /promoted_content_item_id=eq\./ : /promoted_content_item_id=is.null/);
          assert.match(path,/publish_status=eq./);
          assert.equal(JSON.stringify(Object.keys(options.body).sort()),JSON.stringify(["promoted_content_item_id","publish_status","updated_at"]));
          assert.equal(options.body.publish_status.Other,"preserve");
          if(conflict)return [];
          request={...request,...options.body};
        }
        return [request];
      }};
    vm.runInNewContext(source.slice(start,end).replace(/^export /,""),context);
    const bind=()=>context.bindFinishedVideoPromotionOwner({},requestId,ideaId,parentId);
    parent.content_profile_id="wrong-profile";
    await assert.rejects(bind(),/reciprocal parent identity/);
    assert.equal(writes,0);
    parent.content_profile_id="profile";
    request.request_status="Cancelled";
    await assert.rejects(bind(),/active exact Submitted/);
    assert.equal(writes,0);
    request.request_status="Submitted";
    request.promoted_content_item_id="wrong-parent";
    await assert.rejects(bind(),/conflicts with existing authority/);
    assert.equal(writes,0);
    request.promoted_content_item_id=null;
    conflict=true;
    await assert.rejects(bind(),/binding changed/);
    assert.equal(request.promoted_content_item_id,null);
    conflict=false;
    await bind();
    assert.equal(request.promoted_content_item_id,parent.id);
    assert.equal(request.request_status,"Submitted");
    assert.equal(request.production_notes,"origin=az-finished-video; az-publish-mode="+mode);
    assert.equal(JSON.stringify(request.publish_status.Promoted_Content_Item),JSON.stringify([parentId]));
    assert.equal(request.publish_status.promoted_content_airtable_id,parentId);
    assert.equal(JSON.stringify(airtableShapedProductionRequestFromSupabase(request).fields.Promoted_Content_Item),JSON.stringify([parentId]));
    const before=writes;
    await bind();
    assert.equal(writes,before);
    // A typed and display-array binding alone is not sufficient for the runtime adapter.
    delete request.publish_status.promoted_content_airtable_id;
    assert.equal(airtableShapedProductionRequestFromSupabase(request).fields.Promoted_Content_Item.length,0);
    await bind();
    assert.equal(writes,before+1);
    assert.equal(JSON.stringify(airtableShapedProductionRequestFromSupabase(request).fields.Promoted_Content_Item),JSON.stringify([parentId]));
    request.publish_status.promoted_content_airtable_id="recWrongParent";
    await assert.rejects(bind(),/conflicts with existing authority/);
    assert.equal(writes,before+1);
  }
  const finalizer=source.slice(source.indexOf("export async function finalizeProductionRequestPromotion("),
    source.indexOf("/*__STUDIO_WORKER_END:finalizeProductionRequestPromotion__*/"));
  assert.ok(finalizer.indexOf("await bindFinishedVideoPromotionOwner(")<finalizer.indexOf("await completeProductionRequestPromotionSideEffects("));
  assert.ok(finalizer.indexOf("await readCommittedPromotionFanout(")<finalizer.indexOf('Request_Status: "Promoted"'));
});


test("4604 finished master is seeded in production until parent fanout is promoted; never synthesize new media",()=>{
  const source=fs.readFileSync(path.join(here,"worker-functions-02.mjs"),"utf8");
  const start=source.indexOf("export function studioFinishedSeedOverlay(");
  const end=source.indexOf("/*__STUDIO_WORKER_END:studioFinishedSeedOverlay__*/",start);
  const ctx={studioFinishedOriginKind:()=>"finished-video",studioIsAzFinishedVideo:()=>true,finishedPublishMode:()=>"immediate",
    studioRequestNotesText:()=>"",f:(r,k)=>r.fields[k],item4UrlIsPublicPublishCdn:()=>true};
  vm.runInNewContext(source.slice(start,end).replace(/^export /,""),ctx);
  const master="https://media.chicagoshining.com/original.mp4";
  for(const status of ["Submitted","Promoted"]){
    const seed=ctx.studioFinishedSeedOverlay({fields:{Request_Status:status}},[{url:master}],false);
    assert.equal(seed.Output_Status,status==="Submitted"?"In Production":"Ready for Review");
    assert.equal(seed.Render_Status,"Rendered");
    assert.equal(seed.Final_File_URL,master);
    assert.equal(seed.Publish_Asset_URL,master);
    assert.equal(seed.Composition_ID,null);
    if(status==="Submitted"){assert.equal(seed.Auto_Publish_Enabled,false);assert.equal(seed.Publish_Status,"Not Ready");}
  }
});

test("4604 final stamp advances exact staged masters only after promoted fanout and preserves held or published rows",async()=>{
  const source=fs.readFileSync(path.join(here,"worker-functions-01.mjs"),"utf8");
  const start=source.indexOf("export async function azEnsurePublicFinalFiles(");
  const end=source.indexOf("/*__STUDIO_WORKER_END:azEnsurePublicFinalFiles__*/",start);
  const master="https://media.chicagoshining.com/original.mp4";
  const req={id:"request",fields:{Request_Status:"Submitted"}};
  const row=(id,extra={})=>({id,fields:{Output_Status:"In Production",Review_Status:"Pending Review",Publish_Status:"Not Ready",
    Final_File_URL:master,Studio_Preview_URL:master,Publish_Asset_URL:master,Render_Status:"Rendered",...extra}});
  const rows=[row("staged"),row("held",{Do_Not_Publish:true}),row("published",{Output_Status:"Published"}),
    row("ready",{Output_Status:"Ready for Review"}),row("revision",{Review_Status:"Changes Requested"})];
  const writes=[];
  const ctx={PRODUCTION_REQUEST_TABLE:"requests",f:(r,k)=>r.fields[k],studioIsAzFinishedVideo:()=>true,item4AssetManifest:()=>[{}],
    item4LooksLikeVideoAsset:()=>true,item4NormalizeFinishedPlayUrl:u=>u,item4FinishedMasterPlayUrl:()=>master,
    item4UrlIsPublicPublishCdn:()=>true,azPlatformOutputsForRequest:async()=>rows,item4PlatformOutputHasPublishedIdentity:()=>false,
    airtableFetch:async(_env,table,id,opts)=>{if(table==="requests")return req;writes.push(id);Object.assign(rows.find(r=>r.id===id).fields,JSON.parse(opts.body).fields);}};
  vm.runInNewContext(source.slice(start,end).replace(/^export /,""),ctx);
  const run=()=>ctx.azEnsurePublicFinalFiles({AIRTABLE_OUTPUT_TABLE_ID:"outputs"},"request");
  assert.equal((await run()).waiting,"committed_fanout");
  assert.equal(writes.length,0);
  req.fields.Request_Status="Promoted";
  assert.equal((await run()).stamped,1);
  assert.deepEqual(writes,["staged"]);
  assert.equal(rows[0].fields.Output_Status,"Ready for Review");
  assert.equal((await run()).stamped,0);
});


test("4604 Pipeline omits cancelled empty duplicates but retains cancelled parents with historical outputs",async()=>{
  const source=fs.readFileSync(path.join(here,"supabase-pipeline-reads.mjs"),"utf8");
  const start=source.indexOf("export async function listSupabasePipelineContentPage(");
  const end=source.indexOf("\nexport ",start+1);
  const fn=source.slice(start,end);
  const contents=[{id:"live",airtable_record_id:"recLive",content_number:2440,production_request_id:"liveRequest"},
    {id:"duplicate",airtable_record_id:"recDuplicate",content_number:2438,production_request_id:"cancelRequest",platform_output_count:0},
    {id:"history",airtable_record_id:"recHistory",content_number:2400,production_request_id:"historyRequest",platform_output_count:0},
    {id:"next",content_number:2399}];
  const ctx={studioSupabaseConfigured:()=>true,resolveSupabaseProfileId:async()=>"profile",
    flattenOutputRow:r=>r,airtableShapedOutputFromSupabase:r=>r,OUTPUT_SELECT:"id",
    supabaseRest:async(_env,url)=>{
      if(url.startsWith("content_profiles?"))return [{market_name:"Chicago"}];
      if(url.startsWith("content_items?"))return contents;
      if(url.startsWith("production_requests?"))return [{id:"liveRequest",request_status:"Submitted"},{id:"cancelRequest",request_status:"Cancelled"},{id:"historyRequest",request_status:"Cancelled"}];
      if(url.startsWith("production_request_outputs?"))return [{production_request_id:"liveRequest",platform_output_id:null}];
      if(url.startsWith("platform_outputs?"))return [{id:"historic-output",fields:{Content_Item:["recHistory"]}}];
      assert.fail(url);
    }};
  vm.runInNewContext(fn.replace(/^export /,""),ctx);
  const result=await ctx.listSupabasePipelineContentPage({}, {profileAirtableId:"profile",limit:3});
  assert.equal(JSON.stringify(result.content_ids),JSON.stringify([2440,2400]));
  assert.equal(JSON.stringify(result.content_groups.map(c=>c.content_id)),JSON.stringify([2440,2400]));
  assert.equal(result.records.length,1);
  assert.equal(result.has_more,true);
  assert.equal(result.next_offset,3);
});
