import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("#2574 Ideas displays truthful saved autonomous handoff failures separately from the countdown", async () => {
  const page = await readFile(new URL("./index.html", import.meta.url), "utf8");
  const ui = await readFile(new URL("./assets/autonomous-handoff-health-1201.js", import.meta.url), "utf8");
  assert.match(page, /id="ideasHandoffHealth"/);
  assert.match(page, /assets\/autonomous-handoff-health-1201\.js/);
  assert.match(page, /id="ideasNextPullCountdown"/);
  // #4632: Ideas must read the authorized profile projection, not the
  // organization-wide historical Operations counter. Keep the countdown
  // independent and do not treat an unverified response as healthy.
  assert.match(ui, /\/api\/operations\?handoff_profile_id=/);
  assert.match(ui, /result\.profile_id!==profile/);
  assert.match(ui, /result\.handoff/);
  assert.match(ui, /could not be verified/);
  assert.doesNotMatch(ui, /result\.last_autonomous_run/);
  assert.match(ui, /No enabled platform destinations were found/);
  assert.match(ui, /Supabase read unavailable/);
  assert.match(ui, /no user action is required/);
  assert.doesNotMatch(ui, /setInterval\([^\n]*refresh/);
  assert.match(ui, /setInterval\(paintAge, 60000\)/);
  assert.doesNotMatch(ui, /fetch\([^)]*method:\s*["']POST/);
});

import { runInNewContext } from "node:vm";
async function classifier() {
  const source = await readFile(new URL("./assets/autonomous-handoff-health-1201.js", import.meta.url), "utf8");
  const window = { location: { origin: "https://studio.example" } };
  runInNewContext(source, {window, document: {readyState: "loading", addEventListener() {}}, setInterval() {}});
  return window.studioAutonomousHandoffSummary;
}
test("hourly target met is not a production failure (exact midnight live fixture)", async () => {
  const summary = await classifier();
  for (const slot of ["2026-11-29:h00", "2026-11-29:h01"]) {
    assert.equal(summary({status:"skipped", skipped:"global_idea_target_met", skip_reason:"global_idea_target_met", slot, global_pipeline_load:4410, per_profile_target:1000}), "");
  }
  for (const reason of ["open_ideas_cap", "scheduled_target_met", "scheduled_over_1009", "hour_quota_met", "already_ran_slot", "resume_only_idle", "not_top_of_hour", "in_flight"]) {
    assert.equal(summary({status:"skipped",skip_reason:reason}), "",reason);
  }
  assert.equal(summary({status:"skipped",resumed:[{status:"skipped",skip_reason:"manual_production"}]}),"");
});
test("real failures remain visible, including mixed success and intentional skips", async () => {
  const summary = await classifier();
  assert.match(summary({status:"skipped",skip_reason:"global_inventory_unavailable"}), /global inventory unavailable/);
  assert.match(summary({status:"skipped"}), /no request details recorded/);
  assert.match(summary({status:"failed",skip_reason:"global_idea_target_met"}), /Production handoff problem/);
  assert.match(summary({status:"skipped",skip_reason:"global_idea_target_met",resumed:[{status:"skipped",skip_reason:"Canonical Supabase read unavailable"}]}), /1 Supabase read errors/);
  assert.match(summary({status:"producing",resumed:[{status:"producing"},{status:"skipped",skip_reason:"No enabled platform destinations were found"},{status:"error",error:"timeout"}]}), /1 missing platform destinations, 1 failed or skipped requests/);
});
