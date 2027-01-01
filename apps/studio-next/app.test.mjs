import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getHome, groupIdeas, jarView } from "./app.js";

const profile = (count, target = 400) => ({ count, target, in_production: 0, ready_for_approval: 0, scheduled: count });
test("status follows fill against the target", () => {
  assert.deepEqual([400, 240, 239, 120, 119, 0].map(n => jarView(profile(n)).state), ["Full", "Healthy", "Getting low", "Getting low", "Running low", "Running low"]);
});
test("layers stack to the count, reach the goal line at target and never overflow", () => {
  const view = jarView({ count: 200, target: 400, in_production: 50, ready_for_approval: 50, scheduled: 100 });
  assert.deepEqual(view.parts.map(p => p.bottom), [0, 11, 22]);
  assert.equal(view.surface, 44);
  assert.equal(Math.round(jarView(profile(400)).surface), 88);
  assert.equal(Math.round(jarView(profile(900)).surface), 88);
});
test("ideas are grouped by type in the approved order", () => {
  assert.deepEqual(groupIdeas([{ type: "own" }, { type: "refresh" }]).map(g => [g.type, g.rows.length]), [["refresh", 1], ["new", 0], ["own", 1], ["script", 0]]);
});
test("an expired sign-in and a failed read are errors, never an empty pipeline", async () => {
  await assert.rejects(getHome(async () => ({ type: "opaqueredirect", status: 0 })), e => e.signIn === true);
  await assert.rejects(getHome(async () => ({ ok: false, status: 503, json: async () => ({ error: "Down" }) })), /Down/);
  await assert.rejects(getHome(async () => ({ ok: true, status: 200, json: async () => ({}) })));
});
test("view only: one GET, no writes, no timers", () => {
  const source = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.equal(source.match(/"\/api\//g).length, 1);
  assert.doesNotMatch(source, /method:|setInterval|localStorage|innerHTML/);
});
