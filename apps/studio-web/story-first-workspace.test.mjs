import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = path => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const html = read("./index.html");
const app = read("./assets/story-first-workspace.js");
const helper = read("../studio-api/worker-functions-01.mjs");
const propose = read("../studio-api/worker-functions-02.mjs");
const worker = read("../studio-api/worker.js");
const api = read("../studio-api/worker-functions-03.mjs");

test("Script a Short is the one visible story-first entry and can resume a saved Idea", () => {
  for (const id of ["storyFirstPanel","storyFirstBrief","storyFirstSaved","storyFirstShots",
    "storyFirstSave","storyFirstRefresh","storyFirstProduction"]) {
    assert.ok(html.includes('id="' + id + '"'), id);
  }
  assert.match(html, /id="scriptedShortPanel"/);
  assert.doesNotMatch(html, /id="scriptedShortPanel" hidden/);
  assert.match(app, /originalShortForm\.addEventListener\("submit"/);
  assert.match(app, /appendChild\(panel\)/);
  assert.match(html, /<h2>Storyboard &amp; Scene Media<\/h2>/);
  assert.match(app, /studio\.story_first_resume\./);
  assert.match(app, /storyboard:/);
  assert.match(app, /creative_first: true/);
});
test("Idea is authored independently before no more than three verified-profile suggestions per scene", () => {
  assert.match(propose, /creativeFirst \? \[\] : pool/);
  assert.match(propose, /candidate_asset_id: match\?\.id \|\| null/);
  assert.match(propose, /asset_id: "", shot_status: "suggestion"/);
  assert.match(app, /function credibleMatches/);
  assert.match(app, /slice\(0,3\)|slice\(0, 3\)/);
  assert.match(app, /content_profile_id === current\.profile/);
  assert.match(app, /rights_status/);
  assert.match(app, /google_drive_file_id/);
  assert.match(app, /View preview/);
  assert.match(app, /selectSceneAsset\(asset\._index,\s*asset\)/);
});

test("AI storyboard propose rejects planning text and never maps the brief into scene fields", () => {
  assert.match(propose, /assertStoryboardSceneContent\(timeline\.segments/);
  assert.match(propose, /Studio could not write a valid storyboard from that brief/);
  assert.doesNotMatch(propose, /creativeFirst \? fallbackProposalScenes\(prompt, \[\]\)/);
  assert.match(app, /planning or media-selection text instead of scene visuals/);
  assert.match(app, /Choose Media sourcing on each scene/);
  assert.match(app, /keep \? \{ \.\.\.prior, n: index \+ 1/);
});
test("On-demand AI generation has preview, accept, decline, no premature production", () => {
  assert.match(app, /Generate AI Image/);
  assert.match(app, /Accept Image/);
  assert.match(app, /Decline Image/);
  assert.match(app, /Generate Again/);
  assert.match(app, /async function decideGenerated/);
  assert.match(api, /\/jobs\/studio-ai-image/);
  assert.match(api, /studio\/story-first\/pending/);
  assert.match(api, /promoteStudioAssetToDrive/);
  assert.match(api, /"AI Generated"/);
  assert.doesNotMatch(app.slice(app.indexOf("async function generateSceneImage"),app.indexOf("function render()")), /\/production-request/);
});
test("Self-service uploads, existing library browse and guarded production handoff", () => {
  assert.match(app, /Upload Image \/ Clip Here/);
  assert.match(app, /XMLHttpRequest/);
  assert.match(app, /\/api\/library\?profile=/);
  assert.match(app, /Choose Existing Asset/);
  assert.match(app, /Save (?:&|and) open Asset Manager/i);
  assert.match(app, /selectedCount\(\) !== expectedScenes/);
  assert.match(propose, /verifiedStoryFirstProduction/);
  assert.match(propose, /validateStoryFirstSelectedMedia/);
  assert.match(worker, /isStoryFirstSceneMediaRoute/);
  assert.doesNotMatch(app, /\/api\/outputs\/.*\/publish|\/api\/production-requests\/.*\/approve/);
});
test("Canonical Airtable Ideas remain the only writable story source, other Idea paths are gated", () => {
  assert.match(helper, /normalizeStoryFirst\(payload\?\.storyboard, profile\.id\)/);
  // The same immediate matching gate excludes staged EZ intake as well as stories.
  assert.match(helper, /!vibeCut && ctx\?\.waitUntil && !atomicEzIntakeFields && !storyFirst/);
  assert.match(helper, /fields\.Production_Config_Notes = upsertStoryFirstNotes/);
  assert.match(helper, /story_first: storyFirst/);
  assert.match(helper, /storyFirstAssignedAssetIds\(storyFirst\)/);
  assert.match(helper, /story_first_media_complete: storyFirstMediaComplete\(storyFirst\)/);
  assert.match(worker, /assertWriteRequest\(request, env\)/);
});

test("Successful storyboard handoff opens the exact Production Request after verified persistence", () => {
  assert.match(html, /data-page="content">Production<\/button>/);
  assert.match(app, /StudioOpenProductionRequestById/);
  assert.match(app, /studio_master_asset_count/);
  assert.match(app, /storyboard_asset_ids/);
  assert.match(app, /persistedCount !== expectedScenes/);
  assert.doesNotMatch(app, /data-page="production"/);
  assert.match(app, /result\.created === false/);
  assert.match(app, /production_request_id/);
});

test("Open Production reconciles incomplete story-first drafts instead of opening empty media", () => {
  const opener = read("./assets/app-item4-1008.js");
  assert.match(opener, /mustReconcileStoryboard/);
  assert.match(opener, /existingCount !== storyScenes\.length \|\| orderMismatch/);
  assert.match(opener, /fetchFullProductionRequest/);
  assert.match(opener, /studio_master_media_asset_ids/);
  assert.match(opener, /input_kind: "story-first"/);
  assert.match(opener, /Storyboard handoff confirmed only/);
  assert.match(opener, /Production opened without the .* storyboard assets in Media/);
  assert.match(opener, /setProductionWorkspaceTab\("media"\)/);
  assert.match(opener, /openProd\.hidden = promoted \|\| !canOpenStoryOrDraft/);
  assert.match(opener, /storyFirstAssignedIds/);
});


test("Media completion is not approval; only the explicit button can submit the storyboard",()=>{
  const route=app.slice(app.indexOf('$("storyFirstProduction")?.addEventListener("click"'));
  const prior=app.slice(0,app.indexOf('$("storyFirstProduction")?.addEventListener("click"'));
  assert.match(route,/approve_storyboard: true/);
  assert.ok(route.indexOf("if (!confirm(resuming?")<route.indexOf("approve_storyboard: true"));
  assert.doesNotMatch(prior,/approve_storyboard:\s*true/);
});
test("An approved saved storyboard resumes the same request without PATCHing the locked Idea",()=>{
  const route=app.slice(app.indexOf('$("storyFirstProduction")?.addEventListener("click"'));
  assert.match(app,/Resume Production Handoff/);
  assert.match(route,/fresh.record.status==="Approved"/);
  assert.match(route,/record=fresh.record/);
  assert.match(route,/if\(!record\) record=await save\(\)/);
  assert.match(app,/function refreshStoryboardHandoffStatus/);
  assert.match(app,/No durable queue receipt/);
});
