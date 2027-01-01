import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const workflow = fs.readFileSync(new URL("../../.github/workflows/deploy-cloudflare-pages-production.yml", import.meta.url), "utf8");

test("Pages production blocks unchanged push releases before upload", () => {
  assert.match(workflow, /name: Reject unchanged custom-domain UI version on push/);
  assert.match(workflow, /if: github\.event_name == 'push'/);
  assert.match(workflow, /--assert-newer-than "\$LIVE_UI_VERSION"/);
  assert.match(workflow, /predeploy_live_ui=\$LIVE_UI_VERSION/);
  assert.match(workflow, /predeploy_requested_ui=\$EXPECTED_UI_VERSION/);
});

test("Pages production retries and proves exact custom-domain release identity", () => {
  assert.match(workflow, /for attempt in 1 2 3 4 5 6 7 8; do/);
  assert.match(workflow, /grep -Fq "\$EXPECTED_JS_URL" \/tmp\/custom-index\.html/);
  assert.match(workflow, /require_match "\$EXPECTED_BUILD_ID" \/tmp\/custom-app\.js "custom-domain BUILD_ID"/);
  assert.match(workflow, /custom_domain_verified_ui=\$EXPECTED_LABEL/);
  assert.match(workflow, /custom_domain_verified_build_id=\$EXPECTED_BUILD_ID/);
});


test("Owner action Pages release cannot precede the exact Worker deployment", () => {
  const guard = workflow.indexOf("Require verified owner-action Worker before dependent Pages");
  const upload = workflow.indexOf("Deploy staged files to existing Pages production branch");
  assert.ok(guard >= 0 && upload > guard);
  const section = workflow.slice(guard, upload);
  assert.ok(section.includes(String.raw`0\.6\.1111-owner-manual-action-3255`));
  assert.ok(section.includes(String.raw`0\.6\.1129-existing-photo-override`));
  assert.match(section, /grep -Eq/);
  assert.match(section, /commits\/\$GITHUB_SHA\/status/);
  assert.match(section, /production\/studio-api-worker/);
  assert.match(section, /\[\[ "\$state" == "success" \]\]/);
  assert.match(section, /Exact Worker deployment not verified; refusing Pages upload/);
});


test("Scoped mix Pages release waits for exact Worker and Worker waits for exact Runner", () => {
  const guard = workflow.indexOf("Require verified owner-action Worker before dependent Pages");
  const upload = workflow.indexOf("Deploy staged files to existing Pages production branch");
  assert.ok(guard >= 0 && upload > guard);
  assert.ok(workflow.slice(guard, upload).includes(String.raw`0\.6\.1164-scoped-mix-4324`));
  const worker = fs.readFileSync(new URL("../../.github/workflows/deploy-cloudflare-worker-production.yml", import.meta.url), "utf8");
  const runnerGuard = worker.indexOf("Require exact verified scoped mix Runner before Worker");
  assert.ok(runnerGuard >= 0 && worker.indexOf("Fail closed unless active runner exposes shared Worker admission broker") > runnerGuard);
  assert.match(worker.slice(runnerGuard, runnerGuard+2000), /production\/pipeline-runner/);
  assert.match(worker.slice(runnerGuard, runnerGuard+2000), /Exact Runner deployment not verified; refusing Worker deployment/);
});

test("Idea photo requirement Pages waits for exact Worker deployment", () => {
  const guard=workflow.indexOf("Require verified owner-action Worker before dependent Pages");
  const upload=workflow.indexOf("Deploy staged files to existing Pages production branch");
  assert.ok(guard>=0 && upload>guard);
  const section=workflow.slice(guard,upload);
  assert.ok(section.includes("0\\.6\\.1170-idea-photo-requirements"));
  assert.match(section,/commits\/\$GITHUB_SHA\/status/);
  assert.match(section,/production\/studio-api-worker/);
  assert.match(section,/Exact Worker deployment not verified; refusing Pages upload/);
});


test("Mixed-media Ideas release requires the exact Worker before Pages", () => {
  const guard=workflow.indexOf("Require verified owner-action Worker before dependent Pages");
  const upload=workflow.indexOf("Deploy staged files to existing Pages production branch");
  assert.ok(guard>=0 && upload>guard);
  const section=workflow.slice(guard,upload);
  assert.equal(section.split(String.raw`0\.6\.1172-idea-mixed-media-progress`).length,3);
  assert.match(section,/production\/studio-api-worker/);
  assert.match(section,/Exact Worker deployment not verified; refusing Pages upload/);
});

test("Ideas scoped handoff Pages waits for verified four-profile Worker contract", () => {
  const guard=workflow.indexOf("Require verified owner-action Worker before dependent Pages");
  const upload=workflow.indexOf("Deploy staged files to existing Pages production branch");
  assert.ok(guard>=0&&upload>guard);
  const section=workflow.slice(guard,upload);
  assert.ok(section.includes("0\\.6\\.1200-profile-handoff-4632"));
  assert.match(section,/production\/studio-api-worker/);
  assert.match(workflow,/ideas_handoff_custom_domain_asset_verify=PASS/);
  const worker=fs.readFileSync(new URL("../../.github/workflows/deploy-cloudflare-worker-production.yml",import.meta.url),"utf8");
  const probe=worker.indexOf('"/$TOKEN/ideas-handoff-4632"');
  assert.ok(probe>=0);
  const bounded=worker.slice(probe,worker.indexOf("// #4612",probe));
  assert.match(bounded,/method:"GET"/);
  assert.match(bounded,/handoff_profile_id=/);
  assert.match(bounded,/data\.profile_id===profile/);
  assert.match(worker,/ideas_handoff_four_profile_contract=PASS/);
});

test("Ideas recovery release uses a fresh physical script URL and verifies exact deployed bytes", () => {
  const html=fs.readFileSync(new URL("./index.html",import.meta.url),"utf8");
  const cacheKey=html.match(/assets\/app-item4-1008\.js\?v=([^"&\s]+)/)?.[1];
  assert.ok(cacheKey,"current app release cache key required");
  assert.ok(html.includes("/assets/autonomous-handoff-health-1201.js?v="+cacheKey),"scoped handoff must use the current release cache key");
  assert.doesNotMatch(html,/assets\/autonomous-handoff-health\.js\?/);
  assert.match(workflow,/cmp apps\/studio-web\/assets\/autonomous-handoff-health-1201\.js \/tmp\/custom-ideas-handoff\.js/);
  const guard=workflow.indexOf("Require verified owner-action Worker before dependent Pages");
  const upload=workflow.indexOf("Deploy staged files to existing Pages production branch");
  assert.ok(workflow.slice(guard,upload).includes(String.raw`0\.6\.1201-profile-handoff-4632`));
  assert.ok(workflow.slice(guard,upload).includes(String.raw`0\.6\.1202-hialeah-photo-picker-3334`));
  assert.match(workflow,/if grep -Fq '\/assets\/autonomous-handoff-health-1201\.js\?'/);
});

test("Mode-media Pages #4615 requires the already deployed exact Worker and unchanged API source", () => {
  const guard=workflow.indexOf("Require exact verified #4615 Worker before mode-media Pages");
  const upload=workflow.indexOf("Deploy staged files to existing Pages production branch");
  assert.ok(guard>=0&&upload>guard);
  const section=workflow.slice(guard,upload);
  assert.match(section,/0\.6\.1204-idea-mode-media-separation/);
  assert.match(section,/worker_sha=9ba2a41a1a2bf423aa89a1d62e6316cf46cf5cc9/);
  assert.match(section,/git diff --quiet "\$worker_sha" "\$GITHUB_SHA" -- apps\/studio-api/);
  assert.match(section,/commits\/\$worker_sha\/status/);
  assert.match(section,/production\/studio-api-worker/);
  assert.match(section,/if \[\[ "\$state" != "success" \]\]/);
  assert.match(section,/refusing Pages upload/);
});

test("Render history waits for exact Worker and verifies both deployed panel assets", () => {
  const guard=workflow.indexOf("Require verified owner-action Worker before dependent Pages");
  const upload=workflow.indexOf("Deploy staged files to existing Pages production branch");
  const section=workflow.slice(guard,upload);
  assert.ok(guard>=0&&upload>guard);
  assert.ok(section.includes(String.raw`0\.6\.1226-render-history`));
  assert.match(section,/commits\/\$GITHUB_SHA\/status/);
  assert.match(section,/production\/studio-api-worker/);
  assert.match(workflow,/for asset in work-activity\.mjs work-activity\.css/);
  assert.match(workflow,/cmp "apps\/studio-web\/assets\/\$asset" "\/tmp\/custom-\$asset"/);
  assert.match(workflow,/render_history_custom_domain_assets=PASS/);
});

test('Home section refresh requires exact Worker and verifies both deployed section scripts',()=>{
 assert.match(workflow,/0\\.6\\.1227-home-section-refresh/);
 assert.match(workflow,/home_section_refresh_custom_domain_assets=PASS/);
 assert.match(workflow,/for asset in home-dashboard-v2.mjs all-profiles-overview-1007.js/);
});

test('Scoped Home production verification checks actual route and exact prior Worker source',()=>{
 assert.match(workflow,/\/api\/profiles\/overview\?section=/);
 assert.match(workflow,/Obsolete whole Home refresh route served/);
 assert.match(workflow,/home_section_worker_verified/);
 assert.match(workflow,/819e373518621e624c76d22c2b0746179979dc49/);
 assert.match(workflow,/git diff --quiet "\$worker_sha" "\$GITHUB_SHA" -- apps\/studio-api/);
});


test("Factory owner retirement Pages requires previously verified exact Worker",()=>{
 const start=workflow.indexOf("Require exact verified Factory owner-retirement Worker before Pages");
 const end=workflow.indexOf("Deploy staged files to existing Pages production branch",start);
 assert.ok(start>=0&&end>start);const gate=workflow.slice(start,end);
 assert.match(gate,/0\.6\.1235-factory-owner-retirement-4630/);assert.match(gate,/1d6a35c4e0089192f24545efdfde6db77d0ca668/);assert.match(gate,/git diff --quiet/);assert.match(gate,/production\/studio-api-worker/);assert.match(gate,/test "\$state" = success/);
 assert.match(workflow,/apps\/studio-web\/factory-owner-retirement\.test\.mjs/);
 assert.match(workflow,/factory_owner_retirement_custom_domain_exact_bytes=PASS/);
});

test("Manual web photo names Pages release waits for its exact Worker", () => {
  const guard = workflow.indexOf("Require verified owner-action Worker before dependent Pages");
  const upload = workflow.indexOf("Deploy staged files to existing Pages production branch");
  assert.ok(guard >= 0 && upload > guard);
  assert.ok(workflow.slice(guard, upload).includes(String.raw`0\.6\.1251-manual-web-photo-names`));
});

test("Manual Draft media save requires exact Worker before Pages", () => {
  const guard = workflow.indexOf("Require verified owner-action Worker before dependent Pages");
  const upload = workflow.indexOf("Deploy staged files to existing Pages production branch");
  assert.ok(guard >= 0 && upload > guard);
  assert.ok(workflow.slice(guard, upload).includes(String.raw`0\.6\.1252-manual-draft-media-save`));
});

test("Idea lifecycle status Pages only deploys after matching Worker",()=>{const a=workflow.indexOf("Require verified owner-action Worker before dependent Pages"),b=workflow.indexOf("Deploy staged files to existing Pages production branch");assert.ok(a>=0&&b>a);assert.ok(workflow.slice(a,b).includes(String.raw`0\.6\.1257-idea-lifecycle-reconcile`));});


test("Factory gallery Repair & Retry Pages waits for same-commit Worker", () => {
  const guard=workflow.indexOf("Require verified owner-action Worker before dependent Pages");
  const next=workflow.indexOf("Require exact verified #5348 Worker",guard);
  const section=workflow.slice(guard,next);
  assert.ok(section.includes(String.raw`0\.6\.1258-factory-gallery-repair`));
  assert.match(section,/commits\/\$GITHUB_SHA\/status/);
  assert.match(section,/production\/studio-api-worker/);
  assert.match(section,/Dependent Worker deployment failed; refusing Pages upload/);
});
