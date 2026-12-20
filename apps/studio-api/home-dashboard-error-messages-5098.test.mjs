import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// #5098: Home dashboard rows use a Home-only error_messages projection that drops
// 10 large receipts. Guard: nothing on the Home read path may start reading a
// dropped key, and the shared projection stays unchanged for other lanes.
const read = (f) => readFileSync(new URL("./" + f, import.meta.url), "utf8");
const migration = read("migrations/20261221_home_dashboard_error_messages_5098.sql");
const DROPPED = [
  "Studio_Media_Contract_Receipt_JSON", "Studio_Output_Directives_JSON", "Timing_Timeline_JSON",
  "Timing_Analysis_JSON", "SM_Factory_Supabase_Approval_Receipt", "Studio_Story_Voiceover_Receipt_JSON",
  "Studio_Selected_Photo_R5_Artifact_Reservation", "Studio_Effective_Requested_Script",
  "Studio_Selected_Photo_Render_Claim", "Studio_R4_Render_Claim_4403",
];
const SHARED_DROPPED = ["SM_Scheduling_Approval_Preflight_v1", "Studio_3466_Owner_Creative_Copy_Repair_v1",
  "Studio_3466_Grand_Central_Rights_Responsibility_v1"];
const HOME_READ_PATH = [
  "home-dashboard-source.mjs", "home-dashboard-analytics.mjs", "home-dashboard-v2-projection.mjs",
  "home-dashboard-v2-http.mjs", "home-dashboard-cache.mjs", "home-dashboard-delta-scan.mjs",
  "home-dashboard-legacy-membership.mjs", "home-dashboard-mae-capacity.mjs", "home-dashboard-refresh-policy.mjs",
  "profile-summary-classification.mjs", "review-package-readiness.mjs", "production-output-diagnostics.mjs",
  "production-mode-policy.mjs",
];

test("Home source selects the Home-only projection and nothing else does", () => {
  const src = read("home-dashboard-source.mjs");
  assert.match(src, /error_messages:studio_home_dashboard_error_messages/);
  assert.doesNotMatch(src, /studio_home_overview_error_messages/);
  for (const f of ["fb-reel-ready-public-heal.mjs", "predue-hygiene.mjs", "r4-typed-metadata-recovery.mjs"]) {
    assert.doesNotMatch(read(f), /studio_home_dashboard_error_messages/, f);
  }
});

test("migration drops exactly the shared keys plus the 10 Home-unused receipts, service_role only", () => {
  const listed = [...migration.matchAll(/^\s+'([A-Za-z0-9_]+)'/gm)].map((m) => m[1]);
  assert.deepEqual(listed.sort(), [...SHARED_DROPPED, ...DROPPED].sort());
  assert.match(migration, /stable\s+set search_path to ''/i);
  assert.match(migration, /revoke all on function public\.studio_home_dashboard_error_messages\(public\.platform_outputs\) from public, anon, authenticated;/);
  assert.match(migration, /grant execute on function public\.studio_home_dashboard_error_messages\(public\.platform_outputs\) to service_role;/);
  assert.doesNotMatch(migration, /function public\.studio_home_overview_error_messages/i, "shared projection untouched");
});

test("no Home read-path module, mapOutput or the Studio UI reads a dropped key", () => {
  const wf = read("worker-functions-01.mjs");
  const start = wf.indexOf("export function mapOutput(");
  const mapOutput = wf.slice(wf.lastIndexOf("\nfunction ", start) > 0 ? wf.lastIndexOf("\nfunction ", start) : start, wf.indexOf("/*__STUDIO_WORKER_END:mapOutput__*/", start));
  const sources = HOME_READ_PATH.map((f) => [f, read(f)]).concat([["mapOutput", mapOutput]]);
  for (const key of DROPPED) for (const [name, text] of sources) assert.ok(!text.includes(key), `${key} read in ${name}`);
});
