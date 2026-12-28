import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, "index.html"), "utf8");
const js = fs.readFileSync(path.join(here, "assets/factory-desk.js"), "utf8");
const css = fs.readFileSync(path.join(here, "assets/factory-layout-0680.css"), "utf8");

test("Factory batch UI has selection, activity, refresh, inspect and failed-only retry", () => {
  new Function(js); // Parse the production browser script without executing browser globals.
  assert.doesNotMatch(js, /no longer eligible/i, "Stale selection history must not appear in the Factory toolbar");
  for (const id of ["factoryBatchActivity", "factoryBatchSummary", "factoryBatchDetails",
    "factoryBatchSelectionCount", "factoryBatchSubmit", "factoryBatchClear",
    "factoryBatchInspect", "factoryBatchRetry", "factoryBatchRefresh"]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(js, /data-factory-select-content/);
  assert.match(js, /data-factory-select-output/);
  assert.match(js, /new Set\(\)/);
  assert.match(js, /localStorage\.setItem\(FACTORY_SELECTION_KEY/);
  assert.match(js, /record_ids: ready\.map/);
  assert.match(js, /request_id: requestId/);
  assert.match(js, /already_running && !batch\.already_submitted/);
  assert.match(js, /refreshFactoryBatchActivity\(true\)\.catch/);
  assert.match(js, /factoryHasActiveReceiptWork\(\)\) refreshFactoryBatchActivity\(false, true\)/);
  assert.doesNotMatch(js, /addEventListener\("visibilitychange"/);
  assert.match(js, /action: batch.group \? "retry_group" : "retry"/);
  assert.match(css, /position:sticky/);
  assert.match(css, /@media\(max-width:560px\)/);
});

test("Submit Approvals enables immediately while rollout configuration is loading", () => {
  assert.match(js, /state\.batchApprovalsEnabled === false/);
  assert.doesNotMatch(js, /state\.batchApprovalsEnabled !== true/);
});

test("Factory submit returns after durable enqueue rather than awaiting 20 approvals", () => {
  const start = js.indexOf("async function submitFactoryBatchApprovals");
  const end = js.indexOf("async function retryFactoryBatchFailures", start);
  assert.ok(start > 0 && end > start);
  const submit = js.slice(start, end);
  assert.match(submit, /await fetchJson\("\/api\/factory\/approval-batches"/);
  assert.doesNotMatch(submit, /await watchApproveAll/);
  assert.match(submit, /Never wait for all approvals/);
  assert.match(html, /factory-desk\.js\?v=0\.6\.\d+(?:-[a-z0-9-]+)?/i);
});

test("Finished durable batches reconcile the live Needs Eyes desk and clear selected row checkboxes", () => {
  const start = js.indexOf("async function reconcileFinishedBatchDesk(batch)");
  const end = js.indexOf("async function refreshFactoryBatchActivity(", start);
  assert.ok(start > 0 && end > start, "Terminal-state Desk reconciliation must be implemented");
  const reconcile = js.slice(start, end);
  assert.match(reconcile, /\["completed", "failed"\]\.includes\(batch\.status\)/);
  assert.match(reconcile, /item\.status === "approved" \|\| item\.status === "already_satisfied"/);
  assert.match(reconcile, /fetchJson\("\/api\/factory\/desk", \{ cache: "no-store" \}\)/);
  assert.match(reconcile, /renderDesk\(desk\)/);
  assert.match(reconcile, /confirmed\.every\(\(id\) => !stillReviewing\.has\(id\)\)/,
    "Stale read copies must be retried, not considered successfully reconciled");
  assert.match(js, /renderFactoryBatchActivity\(batch\);[\s\S]{0,550}reconcileFinishedBatchDesk\(batch\?\.batches\?\.\[0\] \|\| batch\)\.catch/);
  assert.match(js, /ready\.forEach\(\(card\) => state\.selectedOutputs\.delete\(card\.id\)\);\s*saveFactorySelection\(\);[\s\S]{0,220}if \(state\.desk\) renderDesk\(state\.desk\);/,
    "Submitting must repaint DOM selection once the accepted IDs leave selectedOutputs");
});

test("Global group UI is gated and follows the server-signed platform matrix", () => {
  assert.match(js,/state\.batchGlobal\?\.enabled/);
  assert.match(js,/state\.batchGlobal\.allowed_platforms/);
  assert.match(js,/allowed_output_types_by_platform/);
  assert.match(js,/action: "start_group"/);
  assert.match(js,/action: "start"/);
  assert.match(js,/readyFactoryOutputs\(true\)/);
  assert.match(js,/max_per_profile/);
  assert.match(js,/profile_ids/);
  assert.match(js,/retry_group/);
  assert.match(js,/supported outputs per backend batch/);
  assert.match(js,/profile_id: card\.profile_id \|\| null/);
  assert.match(js,/Factory desk timed out or failed/);
});
test("Story v3 UI remains dormant while Reel v2 restricts selection", () => {
  const fn = js.slice(js.indexOf("function canSelectBatchOutput("),
    js.indexOf("function factoryProfileId(", js.indexOf("function canSelectBatchOutput(")));
  assert.match(fn, /chicago_ig_reel_story_v3/);
  assert.match(fn, /rollout.mode === "chicago_ig_reel_story_v3" && type === "Story"/);
  assert.match(fn, /String\(card\?\.profile_id \|\| ""\) === String\(rollout.profile_id \|\| ""\)/);
  assert.match(fn, /String\(card\?\.platform \|\| ""\) === "Instagram"/);
  assert.match(js, /Chicago Instagram pilot: select up to five Reels or Stories per batch/);
});

function extractNamedFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `Missing ${name}`);
  // Function parameters can destructure an options object. Locate the body
  // after the balanced argument list, not the first "{" in the signature.
  let paramsDepth = 0;
  let brace = -1;
  for (let i = source.indexOf("(", start); i < source.length; i++) {
    if (source[i] === "(") paramsDepth++;
    else if (source[i] === ")") {
      paramsDepth--;
      if (paramsDepth === 0) { brace = source.indexOf("{", i + 1); break; }
    }
  }
  assert.ok(brace >= 0, `Missing body for ${name}`);
  let depth = 0;
  for (let i = brace; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") {
      depth--;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`Unterminated ${name}`);
}

test("Large global selections are partitioned instead of disabling Submit", () => {
  const fn = extractNamedFunction(js, "planFactoryApprovalBatches");
  const planFactoryApprovalBatches = new Function(`${fn}; return planFactoryApprovalBatches;`)();
  const chicago = Array.from({length:27}, (_,i)=>({id:`recChi${i}`,profile_id:"recChicago"}));
  const chunks = planFactoryApprovalBatches(chicago,20,10);
  assert.deepEqual(chunks.map(x=>x.length),[10,10,7]);
  assert.equal(chunks.flat().length,27);
  assert.equal(new Set(chunks.flat().map(x=>x.id)).size,27);

  const mixed = [
    ...Array.from({length:12},(_,i)=>({id:`recA${i}`,profile_id:"recA"})),
    ...Array.from({length:12},(_,i)=>({id:`recB${i}`,profile_id:"recB"})),
    ...Array.from({length:3},(_,i)=>({id:`recC${i}`,profile_id:"recC"})),
  ];
  const mixedChunks = planFactoryApprovalBatches(mixed,20,10);
  assert.equal(mixedChunks.flat().length,27);
  for (const chunk of mixedChunks) {
    assert.ok(chunk.length <= 20);
    const counts = new Map();
    for (const row of chunk) counts.set(row.profile_id,(counts.get(row.profile_id)||0)+1);
    assert.ok([...counts.values()].every(x=>x<=10));
  }
  assert.match(js,/will submit as \$\{planned\} batches/);
  assert.match(js,/submitFactoryGlobalApprovalBatches/);
  assert.match(js,/persistRemaining\(planned\)/);
  assert.match(js,/All \$\{ready\.length\} outputs accepted as/);
});

test("Ambiguous global POST responses reconcile only an exact durable Activity match", () => {
  const rowsFn = extractNamedFunction(js, "factoryActivityRows");
  const matchFn = extractNamedFunction(js, "factoryActivityMatchesPlan");
  const factoryActivityMatchesPlan = new Function(`${rowsFn}; ${matchFn}; return factoryActivityMatchesPlan;`)();
  const plan = {request_id:"req_ambiguous_123456",ids:["recOne","recTwo"]};
  const activity = {batches:[{
    job_id:"fg_req_ambiguous_123456",request_id:"req_ambiguous_123456",
    items:[{id:"recTwo"},{id:"recOne"}],status:"running",
  }]};
  assert.equal(factoryActivityMatchesPlan(activity,plan)?.status,"running");
  assert.equal(factoryActivityMatchesPlan({batches:[{
    request_id:"req_ambiguous_123456",items:[{id:"recOne"},{id:"recOther"}],
  }]},plan),null);
  assert.equal(factoryActivityMatchesPlan({batches:[{
    request_id:"different_request",items:[{id:"recOne"},{id:"recTwo"}],
  }]},plan),null);
  assert.match(js,/retrySavedFactoryPlan\(saved, recoveryKey, plan\)/);
  assert.match(js,/reconcilePendingGlobalSelection\(batch\)/);
  assert.match(js,/Recovered a confirmed server submission after a connection error/);
});

test("A rejected submission stays visible across the intentional Desk refresh", () => {
  assert.match(js, /batchSubmissionError: null/);
  assert.match(js, /FACTORY_SUBMISSION_ERROR_KEY = "studio\.factory\.submission-error\.v1"/);
  assert.match(js, /sessionStorage\.setItem\(FACTORY_SUBMISSION_ERROR_KEY/);
  assert.match(js, /setBatchSubmissionError\(`Confirmed \$\{acceptedOutputs\} of \$\{ready\.length\} outputs accepted/);
  assert.match(js, /if \(state\.batchSubmissionError\) setStatus\(state\.batchSubmissionError, true\);\s*else setStatus\(desk\.warning \|\| "Factory Desk ready · refresh on demand\."\);/);
  assert.match(js, /submitFactoryBatchApprovals\(\)[\s\S]{0,100}\.catch\(\(error\) => setBatchSubmissionError/);
});

test("Retryable Factory failures retain an exact payload for bounded background retry", () => {
  assert.match(js, /JSON.stringify\(plan.payload\)/);
  assert.match(js, /auto_retry: true/);
  assert.match(js, /Math.min\(60000, 15000 \* saved.attempts\)/);
  assert.match(js, /saved.next_retry_ms/);
});

test("Expired browser-only submissions clear only after an authoritative exact-ID miss", () => {
  const missingFn = extractNamedFunction(js, "factoryActivityProvesPlanMissing");
  const factoryActivityProvesPlanMissing = new Function(
    `${missingFn}; return factoryActivityProvesPlanMissing;`,
  )();
  const plan = {request_id: "req_stale_browser_only_123", ids: ["recOne"]};
  assert.equal(factoryActivityProvesPlanMissing({
    ok: true, exact_request_id: plan.request_id, batches: [],
  }, plan), true);
  assert.equal(factoryActivityProvesPlanMissing({
    ok: true, exact_request_id: "req_different_123456", batches: [],
  }, plan), false);
  assert.equal(factoryActivityProvesPlanMissing({
    ok: false, exact_request_id: plan.request_id, batches: [],
  }, plan), false);
  assert.equal(factoryActivityProvesPlanMissing({
    ok: true, exact_request_id: plan.request_id, batches: [{request_id: plan.request_id}],
  }, plan), false);
  const clearFn = extractNamedFunction(js, "clearAuthoritativelyMissingGlobalPlans");
  let stored = JSON.stringify({
    profile_id: "global", ids: plan.ids, batches: [plan], saved_ms: 1_000,
  });
  const localStorage = {
    getItem: () => stored,
    setItem: (_key, value) => { stored = value; },
    removeItem: () => { stored = null; },
  };
  let clearedErrors = 0;
  const clearAuthoritativelyMissingGlobalPlans = new Function(
    "localStorage", "pendingFactoryApproval", "setStatus", "setBatchSubmissionError",
    "FACTORY_PENDING_REQUEST_KEY", "FACTORY_PENDING_MISSING_GRACE_MS",
    `${clearFn}; return clearAuthoritativelyMissingGlobalPlans;`,
  )(localStorage, () => stored ? JSON.parse(stored) : null, () => {},
    message => { if (message === null) clearedErrors++; }, "pending", 90_000);
  assert.equal(clearAuthoritativelyMissingGlobalPlans(new Set([plan.request_id]), 90_999), 0,
    "A request inside the grace period must stay locked");
  assert.ok(stored);
  assert.equal(clearAuthoritativelyMissingGlobalPlans(new Set([plan.request_id]), 91_000), 1);
  assert.equal(stored, null, "An expired exact-ID miss must release the stale browser lock");
  assert.equal(clearedErrors, 1, "Reconciled request must also clear its stale failure banner");
  assert.match(js, /FACTORY_PENDING_MISSING_GRACE_MS = 90 \* 1000/);
  assert.match(js, /await reconcileFactorySubmissionFence\(saved, key\)/);
  assert.match(js, /Factory confirmed was never created/);
});

test("Factory removes submitted outputs from the checkable Needs Eyes lane immediately", () => {
  assert.match(js, /submissionIntentIds: new Set\(\)/);
  assert.match(js, /function factorySubmittedApprovalIds\(\)/);
  assert.match(js, /function factoryVisibleNeedsEyes\(cards\)/);
  assert.match(js, /const visibleNeedsEyes = factoryVisibleNeedsEyes\(desk\.lanes\?\.needs_eyes\)/);
  assert.equal((js.match(/needs_eyes: filtered\(visibleNeedsEyes\)\.length/g) || []).length, 2,
    "Both global and profile-filtered counts must use the visible list");
  assert.match(js, /renderLane\("factoryLaneNeedsEyes", filtered\(visibleNeedsEyes\)/);
  assert.match(js, /for \(const id of clicked\) state\.submissionIntentIds\.add\(id\)/);
  assert.match(js, /if \(clicked\.length && state\.desk\) renderDesk\(state\.desk\)/);
  assert.match(js, /submitFactoryBatchApprovals\(\)[\s\S]{0,260}\.finally\(\(\) => \{/);
  assert.match(js, /const selected = readyFactoryOutputs\(true, true\)/,
    "The original selection must remain available to the POST after the optimistic hide");
  assert.doesNotMatch(js, /localStorage\.removeItem\(FACTORY_ACCEPTED_OUTPUTS_KEY\)/,
    "Clear selection must not bring previously submitted outputs back");
});

test("Factory submitted-output projection covers click, durable queue, reload and Active Approvals", () => {
  const names = ["factoryActivityRows", "factorySubmittedApprovalIds", "factoryActiveSubmissionIds", "isProductionRecoveryHold", "factoryHasHumanReviewAction", "factoryVisibleNeedsEyes"];
  const sources = names.map(name => extractNamedFunction(js, name)).join("\n");
  const A = "recAAAA1111AAAA11", B = "recBBBB2222BBBB22";
  const C = "recCCCC3333CCCC33", D = "recDDDD4444DDDD44";
  const E = "recEEEE5555EEEE55", F = "recFFFF6666FFFF66";
  const G = "recGGGG7777GGGG77", H = "recHHHH8888HHHH88";
  const state = {
    submissionIntentIds: new Set([A]),
    submittingOutputIds: new Set([B]),
    batch: { batches: [{
      status: "running", items: [{id: F, status: "failed"}, {id: G, status: "pending"}],
    }]},
  };
  const submitted = new Function(
    "state", "recentFactoryAccepted", "pendingFactoryApproval", "factoryRecoveryEntries",
    "canReviewActions", "canReviewHeldOutput", "canRejectHeldOutput",
    sources + "\nreturn {factorySubmittedApprovalIds, factoryVisibleNeedsEyes};",
  )(state, () => ({[C]: Date.now()}), () => ({ids: [D]}),
    () => [{ saved: { ids: [E] } }], () => true, () => false, () => false);
  assert.deepEqual([...submitted.factorySubmittedApprovalIds()].sort(), [A,B,C,D,E,F,G].sort());
  const cards = [A,B,C,D,E,F,G,H].map(id => ({id, kind: "output"}));
  cards.push({id: "request-1", kind: "request"});
  assert.deepEqual(submitted.factoryVisibleNeedsEyes(cards).map(card => card.id),
    [H], "Only never-submitted, eligible outputs should remain selectable");

  const noBatch = new Function("state", "recentFactoryAccepted",
    "pendingFactoryApproval", "factoryRecoveryEntries",
    "canReviewActions", "canReviewHeldOutput", "canRejectHeldOutput",
    sources + "\nreturn factoryVisibleNeedsEyes;",
  )({submissionIntentIds: new Set(), submittingOutputIds: null, batch: null},
    () => ({}), () => null, () => [], () => true, () => false, () => false);
  assert.deepEqual(noBatch(cards).map(card => card.id), cards.filter(card => card.kind === "output").map(card => card.id),
    "Explicit preflight refusal without a saved request restores only approvable outputs");
});

test("Global Factory selects Instagram Stories with backend-normalized metadata", () => {
  const helpers = ["resolveFactoryCardProfileId", "withResolvedFactoryProfile", "canSelectBatchOutput"]
    .map((name) => extractNamedFunction(js, name)).join("\n");
  const state = {
    batchApprovalsEnabled: true,
    batchGlobal: {
      enabled: true,
      allowed_platforms: ["Instagram", "Facebook"],
      allowed_output_types_by_platform: {
        Instagram: ["Reel", "Story", "Single Image", "Carousel"],
        Facebook: ["Reel", "Story"],
      },
    },
  };
  const eligible = new Function("state", "recentFactoryAccepted", "$",
    `${helpers}; return canSelectBatchOutput;`)(state, () => ({}), () => ({ options: [] }));
  const story = {
    id: "recStory9393", profile_id: "recChicago",
    platform: "Instagram ", studio_output_type: "Story ",
  };
  assert.equal(eligible(story), true, "Story #9393 must be selectable like the backend's trimmed fields");
  assert.equal(eligible({...story, studio_output_type: "Reel"}), true);
  assert.equal(eligible({...story, studio_output_type: "Unsupported"}), false);
  assert.equal(eligible({...story, platform: "TikTok"}), false);
  state.batchGlobal.enabled = false;
  state.batchRollout = {mode: "chicago_ig_reels_v2", profile_id: "recChicago"};
  assert.equal(eligible({...story, profile_id: "recChicago"}), false,
    "Legacy Reel-only policy must remain fail-closed for Stories");
});


test("Factory counts only visible review rows and tolerates one empty active poll", () => {
  assert.match(js, /needs_eyes: filtered\(visibleNeedsEyes\)\.length/);
  assert.match(js, /state\.emptyActivityPolls = emptyActive/);
  assert.match(js, /emptyActive && state\.emptyActivityPolls < 2 \? state\.batch : fetched/);
  assert.match(js, /batch === fetched && previousActive\.some/);
});

function factoryPendingRecoveryHarness(saved, fetchJson) {
  let stored = saved ? JSON.stringify(saved) : null;
  const calls = [], accepted = [], messages = [];
  const state = { selectedOutputs: new Set(["recExistingA", "recExistingB", "recNewChicago"]), desk: null };
  const localStorage = {
    getItem: () => stored, setItem: (_key, value) => { stored = value; },
    removeItem: () => { stored = null; },
  };
  const rowsFn = extractNamedFunction(js, "factoryActivityRows");
  const matchesFn = extractNamedFunction(js, "factoryActivityMatchesPlan");
  const missingFn = extractNamedFunction(js, "factoryActivityProvesPlanMissing");
  const terminalFn = extractNamedFunction(js, "factoryTerminalEligibilityError");
  const unrecoverableFn = extractNamedFunction(js, "factoryUnrecoverableSubmitError");
  const dropFn = extractNamedFunction(js, "dropFactoryRecoveryEntry");
  // The generic extractor starts at "function" and omits the async modifier.
  const recoveryFn = "async " + extractNamedFunction(js, "reconcileFactorySubmissionFence");
  const rows = new Function(rowsFn + "; return factoryActivityRows;")();
  const matches = new Function("factoryActivityRows",
    matchesFn + "; return factoryActivityMatchesPlan;")(rows);
  const missing = new Function(missingFn + "; return factoryActivityProvesPlanMissing;")();
  const factoryTerminalEligibilityError = new Function(
    terminalFn + "; return factoryTerminalEligibilityError;")();
  const factoryUnrecoverableSubmitError = new Function(
    unrecoverableFn + "; return factoryUnrecoverableSubmitError;")();
  const dropFactoryRecoveryEntry = new Function(
    "localStorage", "FACTORY_WAITING_SELECTION_KEY", "waitingFactorySelection",
    "state", "saveFactorySelection", "factoryRecoveryEntries", "setBatchSubmissionError",
    "rememberFactoryPreflightRejection",
    dropFn + "; return dropFactoryRecoveryEntry;",
  )(localStorage, "waiting", () => [], state, () => {}, () => [], () => {}, () => {});
  const reconcile = new Function(
    "pendingFactoryApproval", "FACTORY_PENDING_MISSING_GRACE_MS",
    "fetchJson", "localStorage", "FACTORY_PENDING_REQUEST_KEY",
    "factoryActivityMatchesPlan", "factoryActivityProvesPlanMissing",
    "rememberFactoryAccepted", "state", "saveFactorySelection",
    "setBatchSubmissionError", "renderDesk", "updateFactoryBatchToolbar", "setStatus",
    "factorySavedPayloadMatchesPlan", "retrySavedFactoryPlan", "factoryRecoveryEntries",
    "factoryTerminalEligibilityError", "factoryUnrecoverableSubmitError", "dropFactoryRecoveryEntry",
    "rememberFactoryVerifiedAbsent", "factoryPreflightRejectionHistory", "factoryVerifiedAbsentHistory",
    recoveryFn + "; return reconcileFactorySubmissionFence;",
  )(
    () => stored ? JSON.parse(stored) : null, 90_000,
    (url, options) => { calls.push({url, options}); return fetchJson(url); },
    localStorage, "pending", matches, missing,
    ids => accepted.push(...ids), state, () => {},
    () => {}, () => {}, () => {}, message => messages.push(message), () => false, async () => null, () => [],
    factoryTerminalEligibilityError, factoryUnrecoverableSubmitError, dropFactoryRecoveryEntry,
    () => {}, () => [], () => [],
  );
  return { reconcile, state, calls, accepted, messages, pending: () => stored ? JSON.parse(stored) : null };
}

test("Factory reconciles legacy profile-local saved approvals by exact ID before new global submission", async () => {
  const request_id = "legacy_factory_chicago_20261102";
  const saved = {profile_id:"recChicago", request_id, ids:["recExistingA"], saved_ms:Date.now()-120_000};
  const fixture = factoryPendingRecoveryHarness(saved, async url => {
    assert.match(url, /profile=recChicago&request_id=legacy_factory_chicago_20261102/);
    return {ok:true,batch:true,job_id:"fb_"+request_id,request_id,profile_id:"recChicago",
      status:"completed",items:[{id:"recExistingA",status:"approved"}]};
  });
  const result = await fixture.reconcile();
  assert.equal(result.resolved,true);
  assert.deepEqual(fixture.accepted,["recExistingA"]);
  assert.equal(fixture.pending(),null);
  assert.ok(!fixture.state.selectedOutputs.has("recExistingA"));
  assert.ok(fixture.state.selectedOutputs.has("recNewChicago"));
  assert.equal(fixture.calls.length,1);
  assert.deepEqual(fixture.calls[0].options,{cache:"no-store"});
});

test("Factory releases only positively absent legacy request after 90-second grace", async () => {
  const request_id="legacy_factory_missing_20261102";
  const old = factoryPendingRecoveryHarness(
    {profile_id:"recChicago",request_id,ids:["recExistingA"],saved_ms:Date.now()-120_000},
    async () => ({ok:true,batch:true,status:"idle",job_id:null,items:[]}));
  assert.equal((await old.reconcile()).resolved,true);
  assert.equal(old.pending(),null);
  assert.equal(old.state.selectedOutputs.has("recExistingA"),true);
  const recent = factoryPendingRecoveryHarness(
    {profile_id:"recChicago",request_id,ids:["recExistingA"],saved_ms:Date.now()-1_000},
    async () => ({ok:true,batch:true,status:"idle",job_id:null,items:[]}));
  assert.equal((await recent.reconcile()).resolved,false);
  assert.ok(recent.pending(),"an in-flight commit must retain its original ID");
});

test("Factory recovers committed global groups, including completed and failed rows", async () => {
  const request_id="global_factory_committed_20261102";
  const plan={request_id,ids:["recExistingB","recExistingA"]};
  const old=factoryPendingRecoveryHarness(
    {profile_id:"global",ids:plan.ids,batches:[plan],saved_ms:Date.now()-120_000},
    async url => {
      assert.match(url,/scope=all&request_id=global_factory_committed_20261102/);
      return {ok:true,exact_request_id:request_id,batches:[{
        job_id:"fg_"+request_id,request_id,status:"completed",
        items:[{id:"recExistingA",status:"approved"},{id:"recExistingB",status:"failed"}]}]};
    });
  assert.equal((await old.reconcile()).resolved,true);
  assert.equal(old.pending(),null);
  assert.deepEqual(old.accepted,plan.ids);
  assert.ok(old.state.selectedOutputs.has("recNewChicago"));
});

test("Factory preserves original fence when status unavailable or identity conflicts", async () => {
  const request_id="legacy_factory_ambiguous_20261102";
  const pending={profile_id:"recChicago",request_id,ids:["recExistingA"],saved_ms:Date.now()-120_000};
  const cases = [
    async () => { throw Error("429 Airtable cooling down"); },
    async () => ({ok:false,batch:true,status:"idle",job_id:null}),
    async () => ({ok:true,batch:true,job_id:"fb_"+request_id,request_id,
      profile_id:"recOther",items:[{id:"recExistingA"}]}),
    async () => ({ok:true,batch:true,job_id:"fb_"+request_id,request_id,
      profile_id:"recChicago",items:[{id:"recDifferent"}]}),
  ];
  for (const response of cases) {
    const h=factoryPendingRecoveryHarness(pending,response);
    const result=await h.reconcile();
    assert.equal(result.resolved,false);
    assert.ok(h.pending(),"unverified job identity must not be discarded");
    assert.equal(h.accepted.length,0);
  }
  assert.match(js,/await reconcileFactorySubmissionFence\(saved, key\)/);
  assert.doesNotMatch(html,/id="factoryBatchRecoverPending"/);
  assert.match(html,/UI build \d+\.\d+\.\d+/);
});

test("Factory partly committed global groups preserve unsubmitted selection", async () => {
  const planA={request_id:"factory_group_committed_A",ids:["recExistingA"]};
  const planB={request_id:"factory_group_uncommitted_B",ids:["recExistingB"]};
  const h=factoryPendingRecoveryHarness({
    profile_id:"global",ids:["recExistingA","recExistingB"],
    batches:[planA,planB],saved_ms:Date.now()-120_000,
  },async url => url.includes(planA.request_id)
    ? {ok:true,exact_request_id:planA.request_id,batches:[{
        request_id:planA.request_id,job_id:"fg_"+planA.request_id,
        items:[{id:"recExistingA"}],status:"completed"}]}
    : {ok:true,exact_request_id:planB.request_id,batches:[]});
  assert.equal((await h.reconcile()).resolved,true);
  assert.deepEqual(h.accepted,["recExistingA"]);
  assert.ok(h.state.selectedOutputs.has("recExistingB"));
  assert.ok(h.state.selectedOutputs.has("recNewChicago"));
});

test("Foreground submission has one POST and background retry preserves request identity", () => {
  const retry=extractNamedFunction(js,"retrySavedFactoryPlan");
  assert.match(retry,/JSON.stringify\(plan.payload\)/);
  assert.doesNotMatch(retry,/newFactoryRequestId/);
  assert.match(retry,/\[400, 401, 403, 409, 422\]/);
  const submit=extractNamedFunction(js,"submitFactoryGlobalApprovalBatches");
  assert.equal((submit.match(/batch = await submitPlan\(\)/g)||[]).length,1,"one foreground POST per plan");
});


test("Factory recovery never disables Submit or Clear", () => {
  const fn = extractNamedFunction(js, "updateFactoryBatchToolbar");
  const make = (saved, busy = false) => {
    const nodes = new Map();
    const el = (id) => {
      if (!nodes.has(id)) nodes.set(id,{
        hidden:false,disabled:false,textContent:"",title:"",
        removeAttribute(name){if(name==="title")this.title="";}
      });
      return nodes.get(id);
    };
    // The browser may retain 12 selected IDs from earlier city filters while
    // only two remain actively reviewable. The toolbar counts eligible rows.
    const selectedOutputs = new Set([
      "recSelectedA", "recSelectedB",
      ...Array.from({length:10},(_,i)=>"recLegacy"+i),
    ]);
    const state = {
      selectedOutputs, submittingBatch:false,
      batchGlobal:{enabled:true,max_total:20,max_per_profile:10,stage:"expanded",
        allowed_platforms:["Instagram"]},
      batchRollout:null,batchApprovalsEnabled:true,
    };
    const available = [{id:"recSelectedA",profile_id:"recChicago"},
      {id:"recSelectedB",profile_id:"recChicago"}];
    const compile = new Function("$","readyFactoryOutputs","state",
      "planFactoryApprovalBatches","pendingFactoryApproval",
      "factoryRecoveringIds", "factoryRecoveryEntries",
      fn+"; return updateFactoryBatchToolbar;");
    const call = compile(el,()=>available,state,(cards)=>[cards],()=>saved,
      () => new Set(saved?.ids || []), () => saved ? [{saved}] : []);
    call();
    return {get:el,state};
  };
  const saved = {profile_id:"global",ids:["recSelectedA","recSelectedB"],
    batches:[{ids:["recSelectedA","recSelectedB"],request_id:"saved_global_20261102"}],
    saved_ms:Date.now()-300_000};
  const pending=make(saved);
  assert.match(pending.get("factoryBatchSelectionCount").textContent,/^2 outputs selected/);
  assert.equal(pending.get("factoryBatchSubmit").disabled,false);
  assert.equal(pending.get("factoryBatchClear").disabled,false);
  assert.match(pending.get("factoryBatchPendingNotice").textContent,/2 outputs awaiting server acceptance/);
  const recovering=make(saved,true);
  assert.equal(recovering.get("factoryBatchSubmit").disabled,false);
  assert.equal(recovering.get("factoryBatchClear").disabled,false);
  const absent=make(null);
  assert.equal(absent.get("factoryBatchPendingNotice").hidden,true);
  assert.equal(absent.get("factoryBatchSubmit").disabled,false);

});

test("Factory errors count the current attempted outputs only, not saved cross-city selection", () => {
  assert.match(js,/const remaining = ready\.filter\(card => state\.selectedOutputs\.has\(card\.id\)\)\.length/);
  assert.doesNotMatch(js,/const remaining = state\.selectedOutputs\.size/);
  assert.match(js,/Unconfirmed outputs are checked automatically in the background/);
  assert.doesNotMatch(js,/Use Recover saved submission/);
  assert.match(html,/id="factoryBatchPendingNotice"/);
  assert.match(html,/UI build \d+\.\d+\.\d+/);
});


test("Factory recovery is automatic with no recovery button", () => {
  assert.doesNotMatch(html, /id="factoryBatchRecoverPending"/);
  assert.doesNotMatch(js, /Recover saved submission first/);
  assert.match(js, /state.loading = true;[\s\S]*?reconcilePersistedFactoryPending\(true\)/);
});


test("Factory does not restore a stale HTTP 500 banner after request is reconciled", () => {
  assert.match(js, /if \(!pendingFactoryApproval\(\)\) \{\s*sessionStorage\.removeItem\(FACTORY_SUBMISSION_ERROR_KEY\);/,
    "Hydration must clear session errors when no exact-ID pending fence exists");
  assert.match(js, /if \(!pendingFactoryApproval\(\)\) setBatchSubmissionError\(null\)/,
    "Confirmed-absent automatic reconciliation must clear the saved error");
  assert.match(js, /if \(!pendingFactoryApproval\(\)\) \{\s*setBatchSubmissionError\(null\);\s*setStatus\("Previous Factory request verified in batch history/,
    "Confirmed-committed automatic reconciliation must clear the saved error");
  assert.match(js, /if \(savedError\?\.message && Date\.now\(\) - Number\(savedError\.saved_ms \|\| 0\) < 30 \* 60 \* 1000\)/,
    "A real pending submission should retain its last error within the normal time window");
});

function automaticRecoveryHarness(saved, response) {
  const store = new Map();
  if (saved) store.set('pending', JSON.stringify(saved));
  const localStorage = { get length(){return store.size;}, key(i){return [...store.keys()][i];},
    getItem(k){return store.get(k) ?? null;}, setItem(k,v){store.set(k,v);}, removeItem(k){store.delete(k);} };
  const state = {submittingBatch:false, selectedOutputs:new Set(['recExistingA','recNewChicago']),
    batchApprovalsEnabled:true,batchGlobal:{enabled:true,max_total:20},desk:null};
  const submitted=[],messages=[];
  const functions = ['resolveFactoryCardProfileId','withResolvedFactoryProfile',
    'pendingFactoryApproval','factoryRecoveryEntries','archiveFactoryPending',
    'factoryRecoveringIds','waitingFactorySelection','factoryActivityRows','factoryActivityMatchesPlan',
    'factoryActivityProvesPlanMissing','factorySavedPayloadMatchesPlan','factoryTerminalEligibilityError',
    'factoryUnrecoverableSubmitError','clearFactoryRecoveryFences','pruneFactorySelectionToNeedsEyes',
    'dropFactoryRecoveryEntry','factoryRejectedOutputId'].map(n=>extractNamedFunction(js,n)).join('\n');
  const asyncFunctions=['retrySavedFactoryPlan','reconcileFactorySubmissionFence','reconcilePersistedFactoryPending',
    'submitFactoryBatchApprovals'].map(n=>'async '+extractNamedFunction(js,n)).join('\n');
  const compile=new Function('localStorage','state','fetchJson','submitFactoryGlobalApprovalBatches','messages',`
    const FACTORY_PENDING_REQUEST_KEY='pending', FACTORY_RECOVERY_PREFIX='recovery.',
      FACTORY_WAITING_SELECTION_KEY='waiting', FACTORY_PENDING_MISSING_GRACE_MS=90000;
    let factoryPendingReconcileAt=0, factoryPendingReconcileRunning=false;
    let recoverySeq=0; const newFactoryRequestId=()=> 'factory_recovered_'+(++recoverySeq)+'_20261125';
    const $=()=>({options:[]});
    const setBatchSubmissionError=message=>messages.push(message),setStatus=message=>messages.push(message),
      updateFactoryBatchToolbar=()=>{},
      saveFactorySelection=()=>{},renderDesk=()=>{},rememberFactoryAccepted=()=>{};
    const rememberFactoryVerifiedAbsent=()=>{}, rememberFactoryPreflightRejection=()=>{};
    const factoryPreflightRejectionHistory=()=>JSON.parse(localStorage.getItem("studio.factory.preflight-rejected-requests.v1") || "[]");
    const factoryVerifiedAbsentHistory=()=>JSON.parse(localStorage.getItem("studio.factory.verified-absent-requests.v1") || "[]");
    const refreshFactoryApprovalPolicy=async()=>{};
    const readyFactoryOutputs=()=>[...state.selectedOutputs].map(id=>({id,profile_id:'recChicago'}));
    ${functions}\n${asyncFunctions}
    return {archiveFactoryPending,factoryRecoveryEntries,reconcilePersistedFactoryPending,submitFactoryBatchApprovals,
      factoryUnrecoverableSubmitError,clearFactoryRecoveryFences};
  `);
  const api=compile(localStorage,state,response,async rows=>{submitted.push(rows.map(x=>x.id));},messages);
  return {...api,store,state,submitted,messages};
}
const interrupted = () => ({profile_id:'recChicago', request_id:'saved_request_20261104',
  ids:['recExistingA'],saved_ms:Date.now()-120000});

test('503 recovery does not block a new selection and preserves both intents', async()=>{
  const h=automaticRecoveryHarness(interrupted(),async()=>{throw Error('503');});
  await h.reconcilePersistedFactoryPending(true);
  await h.submitFactoryBatchApprovals();
  assert.deepEqual(h.submitted,[['recNewChicago']]);
  assert.deepEqual(JSON.parse(h.store.get('waiting')),['recExistingA']);
  assert.equal(h.factoryRecoveryEntries()[0].saved.request_id,'saved_request_20261104');
  assert.equal(h.store.has('pending'),false);
});
test('queued overlapping selection proceeds automatically after authoritative absence',async()=>{
  const h=automaticRecoveryHarness(interrupted(),async()=>({ok:true,batch:true,status:'idle',job_id:null}));
  h.archiveFactoryPending();
  h.store.set('waiting',JSON.stringify(['recExistingA']));
  await h.reconcilePersistedFactoryPending(true);
  assert.deepEqual(h.submitted,[['recExistingA']]);
  assert.equal(h.factoryRecoveryEntries().length,0);
});
test('confirmed prior submission is never submitted again',async()=>{
  const saved=interrupted();
  const h=automaticRecoveryHarness(saved,async()=>({ok:true,job_id:'fb_'+saved.request_id,
    request_id:saved.request_id,profile_id:saved.profile_id,items:[{id:'recExistingA'}]}));
  h.archiveFactoryPending();h.store.set('waiting',JSON.stringify(saved.ids));
  await h.reconcilePersistedFactoryPending(true);
  assert.deepEqual(h.submitted,[]);
  assert.equal(h.state.selectedOutputs.has('recExistingA'),false);
});
test('one unresolved recovery cannot overwrite or starve another saved request',async()=>{
  const h=automaticRecoveryHarness(interrupted(),async url=>{
    if(url.includes('saved_request_20261104'))throw Error('503');
    return {ok:true,batch:true,status:'idle',job_id:null};
  });
  h.archiveFactoryPending();
  h.store.set('pending',JSON.stringify({...interrupted(),request_id:'second_request_20261104',ids:['recNewChicago']}));
  h.archiveFactoryPending();
  assert.equal(h.factoryRecoveryEntries().length,2);
  await h.reconcilePersistedFactoryPending(true);
  assert.equal(h.factoryRecoveryEntries().length,1);
  assert.equal(h.factoryRecoveryEntries()[0].saved.request_id,'saved_request_20261104');
});

function savedGlobalEnvelope() {
  const ids=['recExistingA'];
  const request_id='durable_factory_request_20261104';
  return {profile_id:'global',ids,saved_ms:Date.now()-120000,auto_retry:true,
    batches:[{request_id,ids,payload:{action:'start_group',request_id,record_ids:ids,
      items:[{id:ids[0],profile_id:'recChicago',platform:'Instagram',format:'Reel'}]}}]};
}
test('transient POST failure retains the full original submission and automatically retries the same ID',async()=>{
  const saved=savedGlobalEnvelope(), posts=[];
  let fail=true;
  const h=automaticRecoveryHarness(saved,async(url,options)=>{
    if(options.method==='POST'){
      const body=JSON.parse(options.body);posts.push(body);
      if(fail)throw Object.assign(Error('Airtable busy'),{status:503,retryAfterSeconds:2});
      return {accepted:true,items:body.record_ids.map(id=>({id}))};
    }
    return {ok:true,exact_request_id:saved.batches[0].request_id,batches:[]};
  });
  await h.reconcilePersistedFactoryPending(true);
  assert.equal(posts.length,1);
  let row=h.factoryRecoveryEntries()[0];
  assert.ok(row.saved.batches[0].payload,'absence must never erase original submit intent');
  assert.equal(row.saved.last_error,'Airtable busy');
  fail=false;row.saved.next_retry_ms=0;h.store.set(row.key,JSON.stringify(row.saved));
  await h.reconcilePersistedFactoryPending(true);
  assert.equal(posts.length,2);
  assert.deepEqual(posts[0],posts[1]);
  assert.equal(h.factoryRecoveryEntries().length,0);
  assert.equal(h.state.selectedOutputs.has('recExistingA'),false);
});
test('lost acceptance response is reconciled without another POST or new request ID',async()=>{
  const saved=savedGlobalEnvelope();let posts=0;
  const h=automaticRecoveryHarness(saved,async(url,options)=>{
    if(options.method==='POST'){posts++;throw Object.assign(Error('Connection lost'),{status:504});}
    return {ok:true,exact_request_id:saved.batches[0].request_id,batches:posts ? [{
      request_id:saved.batches[0].request_id,job_id:'fg_'+saved.batches[0].request_id,
      items:saved.ids.map(id=>({id})),status:'queued'}] : []};
  });
  await h.reconcilePersistedFactoryPending(true);
  await h.reconcilePersistedFactoryPending(true);
  assert.equal(posts,1);assert.equal(h.factoryRecoveryEntries().length,0);
});
test('validation errors stay visible; exact absence retires rejected intent after grace without POST loops',async()=>{
  const saved=savedGlobalEnvelope();let posts=0;
  const h=automaticRecoveryHarness(saved,async(url,options)=>{
    if(options.method==='POST'){posts++;throw Object.assign(Error('Output is held'),{status:409});}
    return {ok:true,exact_request_id:saved.batches[0].request_id,batches:[]};
  });
  await h.reconcilePersistedFactoryPending(true);
  const row=h.factoryRecoveryEntries()[0];
  assert.equal(posts,1);assert.equal(row.saved.retry_blocked,true);
  assert.equal(row.saved.last_error,'Output is held');
  assert.ok(h.messages.some(message=>message?.includes('Output is held')), 'actual blocker must be displayed, not swallowed');
  await h.reconcilePersistedFactoryPending(true);
  assert.equal(posts,1);
  assert.equal(h.factoryRecoveryEntries().length,0);
  assert.equal(h.state.selectedOutputs.has('recExistingA'),false);
  assert.deepEqual(h.submitted,[]);
  assert.ok(h.messages.some(message=>String(message||'').includes('no accepted request')));
});
test('past_review recovery is dropped so a new Ready-for-Review selection can submit',async()=>{
  const saved=savedGlobalEnvelope();let posts=0;
  const h=automaticRecoveryHarness(saved,async(url,options)=>{
    if(options.method==='POST'){
      posts++;
      throw Object.assign(Error('Output #9693: past_review. No new batch was accepted.'),{status:409});
    }
    return {ok:true,exact_request_id:saved.batches[0].request_id,batches:[]};
  });
  await h.reconcilePersistedFactoryPending(true);
  assert.equal(posts,1);
  assert.equal(h.factoryRecoveryEntries().length,0);
  assert.equal(h.state.selectedOutputs.has('recExistingA'),false);
  assert.ok(h.messages.some(message=>/already left Ready for Review|past_review/i.test(String(message||''))));
  h.state.selectedOutputs.add('recNewChicago');
  await h.submitFactoryBatchApprovals();
  assert.deepEqual(h.submitted,[['recNewChicago']]);
});

test('deleted-output global preflight 409 is dropped so remaining RFR selection can submit',async()=>{
  const saved=savedGlobalEnvelope();let posts=0;
  const h=automaticRecoveryHarness(saved,async(url,options)=>{
    if(options.method==='POST'){
      posts++;
      throw Object.assign(Error(
        'At least one selected output could not be loaded for global batch approval'),{status:409});
    }
    return {ok:true,exact_request_id:saved.batches[0].request_id,batches:[]};
  });
  await h.reconcilePersistedFactoryPending(true);
  assert.equal(posts,1);
  assert.equal(h.factoryRecoveryEntries().length,0);
  assert.ok(h.factoryUnrecoverableSubmitError(
    'At least one selected output could not be loaded for global batch approval'));
  h.state.selectedOutputs.add('recNewChicago');
  await h.submitFactoryBatchApprovals();
  assert.deepEqual(h.submitted,[['recNewChicago']]);
});

test('stale unrecoverable recovery fences clear without another POST',async()=>{
  const saved={...savedGlobalEnvelope(), last_error:
    'At least one selected output could not be loaded for global batch approval',
    retry_blocked:true, terminal_eligibility:true};
  const h=automaticRecoveryHarness(saved,async()=>{
    throw new Error('network should not be required to drop poisoned recovery');
  });
  h.archiveFactoryPending();
  assert.equal(h.factoryRecoveryEntries().length,1);
  await h.reconcilePersistedFactoryPending(true);
  assert.equal(h.factoryRecoveryEntries().length,0);
  assert.ok(h.messages.some(message=>/Resolved 1 saved Factory submission/i.test(String(message||''))));
});

test('submitted approvals stay outside Needs Eyes even with a stale Ready-for-Review snapshot',()=>{
  assert.match(js,/function factorySubmittedApprovalIds\(\)/);
  assert.match(js,/clearFactoryRecoveryFences\(\{ onlyUnrecoverable: false \}\)/);
  assert.match(js,/factoryUnrecoverableSubmitError/);
  const readyFn=extractNamedFunction(js,'readyFactoryOutputs');
  const compile=new Function('state','factorySubmittedApprovalIds','factoryMatchesProfile',
    'canReviewActions','canSelectBatchOutput','withResolvedFactoryProfile',
    readyFn+'; return readyFactoryOutputs;');
  const card={id:'recTribune',kind:'output',output_status:'Ready for Review',profile_id:'recChicago'};
  const state={desk:{lanes:{needs_eyes:[card]}},submissionIntentIds:new Set()};
  const submitted=new Set(['recTribune']);
  const ready=compile(state,()=>submitted,()=>true,
    row=>row.output_status==='Ready for Review',()=>true,c=>c);
  assert.deepEqual(ready(true).map(row=>row.id),[],
    'A stale Ready-for-Review row must not be resubmitted while batch-owned');
  submitted.clear();
  assert.deepEqual(ready(true).map(row=>row.id),['recTribune'],
    'A proven preflight refusal may release a card into Needs Eyes');
  submitted.add('recTribune');
  state.submissionIntentIds.add('recTribune');
  assert.deepEqual(ready(true,true).map(row=>row.id),['recTribune'],
    'The original click must still be able to reach its first POST');
  const gone={...card,output_status:'Approved for Publishing'};
  state.desk.lanes.needs_eyes=[gone];
  assert.deepEqual(ready(true).map(row=>row.id),[]);
});

// Runs the real foreground submit path against a fake server.
function foregroundSubmitHarness(cards,respond) {
  const storage=new Map(), posts=[], errors=[], statuses=[];
  const localStorage={get length(){return storage.size;},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
  const state={batchGlobal:{max_total:20,max_per_profile:10},selectedOutputs:new Set(cards.map(c=>c.id)),desk:null,submittingBatch:false};
  const source=["planFactoryApprovalBatches","pendingFactoryApproval","factoryRecoveryEntries","archiveFactoryPending",
    "factoryTerminalEligibilityError","factoryRejectedOutputId","factorySkipRejectedMember","submitFactoryGlobalApprovalBatches"].map(n=>
      (n==="submitFactoryGlobalApprovalBatches"?"async ":"")+extractNamedFunction(js,n)).join("\n");
  const cap=js.match(/const FACTORY_MAX_FOREGROUND_SKIPS = \d+;/)[0];
  const build=new Function("localStorage","state","fetchJson","errors","statuses","retired",`
    const FACTORY_PENDING_REQUEST_KEY="pending",FACTORY_RECOVERY_PREFIX="recovery.",FACTORY_LAST_BATCH_KEY="last";
    ${cap}
    let sequence=0;
    const newFactoryRequestId=()=>"request_2959_"+(++sequence);
    const setBatchSubmissionError=m=>{if(m)errors.push(m);};
    const setStatus=m=>statuses.push(m),updateFactoryBatchToolbar=()=>{},rememberFactoryAccepted=()=>{},
      rememberFactoryPreflightRejection=(saved,id)=>retired.push([saved.batches[0].request_id,id]),
      saveFactorySelection=()=>{},rememberFactoryGroupRequest=()=>{},renderFactoryBatchActivity=()=>{},
      factoryBatchMergeAcceptedActivity=()=>({}),closeFactoryPreview=()=>{},
      factoryMarkSubmissionUnconfirmed=()=>{},refreshFactoryAcceptedReceipt=async()=>{},
      refreshFactoryBatchActivity=async()=>{},reconcilePersistedFactoryPending=async()=>{};
    ${source}
    return submitFactoryGlobalApprovalBatches;
  `);
  const retired=[];
  const run=build(localStorage,state,async(url,opts)=>{
    const body=JSON.parse(opts.body);posts.push(body);
    assert.ok(storage.has("recovery."+body.request_id),"persist exact plan before POST");
    assert.deepEqual(body.items.map(i=>i.id),body.record_ids,"items match the submitted outputs");
    const refusal=respond(body,posts.length,storage);
    if(refusal)throw refusal;
    return {accepted:true,job_id:"fg_"+body.request_id,items:body.record_ids.map(id=>({id}))};
  },errors,statuses,retired);
  const pending=()=>[...storage.entries()].filter(([k])=>k.startsWith("recovery.")).map(([,v])=>JSON.parse(v));
  return {run,posts,errors,statuses,retired,state,storage,pending};
}
const refuse=(message,status=409)=>Object.assign(Error(message),{status});
const refuseFirstBad=(bad,reason)=>body=>{
  const hit=body.items.find(i=>bad.includes(i.output_id));
  return hit?refuse("Output #"+hit.output_id+": "+reason+". No new batch was accepted."):null;
};
const AUDIO_REASON="Original generated-video audio instructions could not be reconciled; retry review after verification";

test("19 across three profiles: a fenced rejection of first 16 does not suppress remaining three",async()=>{
  const cards=[...Array.from({length:13},(_,i)=>({id:"recLA"+i,profile_id:"recLA",output_id:i+1})),
    ...Array.from({length:4},(_,i)=>({id:"recCHI"+i,profile_id:"recCHI"})),
    ...Array.from({length:2},(_,i)=>({id:"recNY"+i,profile_id:"recNY"}))];
  // Creative-only vetoes are revalidated later, so the saved intent must stay whole.
  const h=foregroundSubmitHarness(cards,(_,n)=>n===1
    ?refuse("Output #1: Story render duration differs; creative discrepancy. No new batch was accepted."):null);
  await h.run(cards);
  const {posts}=h, pending=h.pending();
  assert.deepEqual(posts.map(p=>p.record_ids.length),[16,3]);
  assert.equal(new Set(posts.flatMap(p=>p.record_ids)).size,19);
  assert.equal(pending.length,1);
  assert.equal(pending[0].batches[0].request_id,posts[0].request_id);
  assert.equal(pending[0].retry_blocked,true);
  assert.equal(pending[0].ids.length,16);
  assert.ok(h.errors.some(e=>e.includes("Confirmed 3 of 19")&&e.includes("creative discrepancy")));
});

test("two unreconcilable Reels are skipped and the other 14 outputs are accepted in the same click",async()=>{
  // Production 2026-12-24 09:18 CT: groups of 11 and 5 were refused for #10191 and #10523.
  const cards=[{id:"recBadNY",profile_id:"recNY",output_id:10191},
    ...Array.from({length:14},(_,i)=>({id:"recCHI"+i,profile_id:"recCHI",output_id:14400+i})),
    {id:"recBadCHI",profile_id:"recCHI",output_id:10523}];
  const h=foregroundSubmitHarness(cards,refuseFirstBad([10191,10523],AUDIO_REASON));
  await h.run(cards);
  assert.deepEqual(h.posts.map(p=>p.record_ids.length),[11,5,10,4]);
  assert.equal(new Set(h.posts.map(p=>p.request_id)).size,4,"a refused request ID is never reused");
  const accepted=h.posts.slice(2).flatMap(p=>p.record_ids);
  assert.equal(new Set(accepted).size,14);
  assert.ok(!accepted.includes("recBadNY")&&!accepted.includes("recBadCHI"));
  assert.deepEqual(h.retired,[[h.posts[0].request_id,"recBadNY"],[h.posts[1].request_id,"recBadCHI"]]);
  assert.equal(h.pending().length,0);
  assert.equal(h.state.selectedOutputs.size,0);
  assert.deepEqual(h.errors,[]);
  const last=h.statuses.at(-1);
  assert.match(last,/Accepted 14 of 16 outputs\. Skipped 2, not approved/);
  assert.match(last,/#10191/);assert.match(last,/#10523/);
});

test("a skip is refused unless the server names one member and confirms nothing was accepted",async()=>{
  const cards=Array.from({length:3},(_,i)=>({id:"recCHI"+i,profile_id:"recCHI",output_id:i+1}));
  for(const error of [
    refuse("Selected outputs overlap another live Factory approval (x). No new batch was created."),
    refuse("Output #999: publishing hold is active. No new batch was accepted."),
    refuse("Output #1: publishing hold is active. No new batch was accepted.",503),
    refuse("Request timed out",504),
  ]){
    const h=foregroundSubmitHarness(cards,()=>error);
    await h.run(cards);
    assert.equal(h.posts.length,1,error.message);
    assert.deepEqual(h.pending().map(p=>p.ids.length),[3]);
    assert.deepEqual(h.retired,[]);
    assert.equal(h.state.selectedOutputs.size,3);
  }
});

test("foreground skips are bounded and the remainder stays fenced",async()=>{
  const cards=Array.from({length:9},(_,i)=>({id:"recCHI"+i,profile_id:"recCHI",output_id:i+1}));
  const h=foregroundSubmitHarness(cards,refuseFirstBad(cards.map(c=>c.output_id),"publishing hold is active"));
  await h.run(cards);
  assert.equal(h.posts.length,6);
  assert.deepEqual(h.pending().map(p=>p.ids.length),[4]);
  assert.ok(h.errors.some(e=>e.includes("Confirmed 0 of 9")&&e.includes("4 not confirmed")));
});

test("a survivor request with a lost response is verified by ID and never replayed in background",async()=>{
  const cards=Array.from({length:3},(_,i)=>({id:"recCHI"+i,profile_id:"recCHI",output_id:i+1}));
  const h=foregroundSubmitHarness(cards,(_,n)=>n===1
    ?refuse("Output #1: publishing hold is active. No new batch was accepted."):refuse("Network lost",504));
  await h.run(cards);
  const [saved]=h.pending();
  assert.equal(h.pending().length,1);
  assert.deepEqual(saved.ids,["recCHI1","recCHI2"]);
  assert.equal(saved.previous_rejected_request_id,h.posts[0].request_id);
  const posts=[];
  const background=automaticRecoveryHarness(saved,async(url,options)=>{
    if(options.method==='POST')posts.push(options.body);
    return {ok:true,exact_request_id:saved.batches[0].request_id,batches:[]};
  });
  await background.reconcilePersistedFactoryPending(true);
  assert.deepEqual(posts,[]);
});

test("legacy shared rejection is scoped only to an exactly identified plan",()=>{
  const first=savedGlobalEnvelope();
  first.batches[0].payload.items[0].output_id=11187;
  const second={request_id:"request_2959_second",ids:["recNewChicago"],payload:{
    action:"start_group",request_id:"request_2959_second",record_ids:["recNewChicago"],
    items:[{id:"recNewChicago",output_id:10854}]}};
  const saved={...first,ids:[...first.ids,...second.ids],batches:[...first.batches,second],
    last_error:"Output #11187: Story duration differs. No new batch was accepted.",retry_blocked:true};
  const h=automaticRecoveryHarness(saved,async()=>{throw Error("not required");});
  h.archiveFactoryPending();
  const entries=h.factoryRecoveryEntries().map(e=>e.saved);
  assert.equal(entries.length,2);
  assert.equal(entries.find(e=>e.ids.includes("recExistingA")).retry_blocked,true);
  assert.equal(entries.find(e=>e.ids.includes("recNewChicago")).retry_blocked,undefined);
});

test("already archived legacy multi-plan envelope migrates without replacing backend identities",()=>{
  const first=savedGlobalEnvelope();
  first.batches[0].payload.items[0].output_id=11187;
  const next={request_id:"request_2959_archived_other",ids:["recNewChicago"],payload:{
    action:"start_group",request_id:"request_2959_archived_other",record_ids:["recNewChicago"],
    items:[{id:"recNewChicago",output_id:10854}]}};
  const legacy={...first,ids:[...first.ids,...next.ids],batches:[...first.batches,next],
    retry_blocked:true,last_error:"Output #11187: Story duration differs. No new batch was accepted."};
  const h=automaticRecoveryHarness(null,async()=>{throw Error("not required");});
  h.store.set("recovery."+first.batches[0].request_id,JSON.stringify(legacy));
  h.archiveFactoryPending();
  assert.equal(h.factoryRecoveryEntries().length,2);
  h.archiveFactoryPending();
  const rows=h.factoryRecoveryEntries().map(e=>e.saved);
  assert.equal(rows.length,2);
  assert.equal(rows.find(e=>e.ids.includes("recExistingA")).retry_blocked,true);
  assert.equal(rows.find(e=>e.ids.includes("recNewChicago")).retry_blocked,undefined);
});

test('definitive creative-only rejection retires original intent even if the review has not changed',async()=>{
  const saved=savedGlobalEnvelope(), plan=saved.batches[0], posts=[];
  saved.retry_blocked=true;
  saved.last_error='Output #11187: Story render duration differs from its planned package. No new batch was accepted.';
  plan.payload.items[0].output_id=11187;
  const h=automaticRecoveryHarness(saved,async(url,options)=>{
    if(options.method==='POST'){posts.push(JSON.parse(options.body));throw Error('Rejected batch must never POST again');}
    return {ok:true,exact_request_id:plan.request_id,batches:[]};
  });
  await h.reconcilePersistedFactoryPending(true);
  assert.deepEqual(posts,[]);
  assert.equal(h.factoryRecoveryEntries().length,0);
  assert.equal(h.state.selectedOutputs.has(saved.ids[0]),false);
});
test('ambiguous absence or missing grace keeps a definitive rejection fenced without replay',async()=>{
  for(const exact of [false,true]){
    const saved=savedGlobalEnvelope(),plan=saved.batches[0],posts=[];
    saved.saved_ms=Date.now()-1000;
    saved.retry_blocked=true;
    saved.last_error='Output #11187: Story render duration differs from its planned package. No new batch was accepted.';
    plan.payload.items[0].output_id=11187;
    const h=automaticRecoveryHarness(saved,async(url,options)=>{
      if(options.method==='POST'){posts.push(JSON.parse(options.body));throw Error('No replay');}
      return {ok:true,...(exact?{exact_request_id:plan.request_id}:{}),batches:[]};
    });
    // The normal startup classifier may retire an exact terminal 409 before
    // GET; irrespective of that classification, no automatic POST is allowed.
    await h.reconcilePersistedFactoryPending(true);
    assert.deepEqual(posts,[]);
  }
});
test('a definitive rejected member never creates a replacement batch for surviving members',async()=>{
  const saved=savedGlobalEnvelope(),plan=saved.batches[0],posts=[];
  saved.ids.push('recNewChicago');plan.payload.record_ids=saved.ids;plan.ids=saved.ids;
  plan.payload.items[0].output_id=11187;
  plan.payload.items.push({id:'recNewChicago',output_id:10854,profile_id:'recChicago'});
  saved.retry_blocked=true;
  saved.last_error='Output #11187: missing technical media. No new batch was accepted.';
  const h=automaticRecoveryHarness(saved,async(url,options)=>{
    if(options.method==='POST'){posts.push(JSON.parse(options.body));throw Error('No derived replay');}
    return {ok:true,exact_request_id:new URL(url,'https://example.test').searchParams.get('request_id'),batches:[]};
  });
  h.store.set('waiting',JSON.stringify(saved.ids));
  await h.reconcilePersistedFactoryPending(true);
  await h.reconcilePersistedFactoryPending(true);
  assert.deepEqual(posts,[]);
  assert.deepEqual(h.submitted,[]);
  assert.equal(h.factoryRecoveryEntries().length,0);
  assert.deepEqual(JSON.parse(h.store.get('waiting')),[]);
});
test('archived rejection and legacy derived survivor requests cannot automatically replay',async()=>{
  for(const derived of [false,true]){
    const saved=savedGlobalEnvelope(),plan=saved.batches[0],posts=[];
    if(derived) saved.previous_rejected_request_id='old_rejected_request_11446';
    const h=automaticRecoveryHarness(saved,async(url,options)=>{
      if(options.method==='POST'){posts.push(JSON.parse(options.body));throw Error('Historical replay');}
      return {ok:true,exact_request_id:plan.request_id,batches:[]};
    });
    if(!derived) h.store.set('studio.factory.preflight-rejected-requests.v1',JSON.stringify([{request_id:plan.request_id,preflight_rejected:true}]));
    await h.reconcilePersistedFactoryPending(true);
    assert.deepEqual(posts,[]);
    assert.equal(h.factoryRecoveryEntries().length,0);
  }
});

test("only confirmed partial acceptance expires, preserving newer errors and desk warnings", () => {
  assert.match(js, /outputs\.\$\{skippedNote\}`, false, true\);/);
  const node = {classList:{toggle(_, value){node.error=value}}};
  const state = {desk:{warning:"Desk warning"}};
  let timer;
  const status = new Function("$","state","setTimeout","clearTimeout",
    js.slice(js.indexOf("let skipNoticeTimer;"),js.indexOf("function setBatchSubmissionError"))+"return setStatus;"
  )(()=>node,state,(fn,ms)=>{assert.equal(ms,30000);return timer=fn},id=>{if(timer===id)timer=null});
  status("4 skipped",false,true);
  assert.equal(node.error,false);
  timer();
  assert.equal(node.textContent,"Desk warning");
  status("4 skipped",false,true);
  status("Unconfirmed",true);
  assert.equal(timer,null);
  assert.equal(node.error,true);
  assert.equal(node.textContent,"Unconfirmed");
});
