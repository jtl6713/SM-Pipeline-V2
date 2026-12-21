import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const js = readFileSync(new URL("./assets/factory-desk.js", import.meta.url), "utf8");
const start = js.indexOf("  function factoryRepairOwnership(");
const end = js.indexOf("  function renderLane(", start);
assert.ok(start >= 0 && end > start);
const groups = new Function("isProductionRecoveryHold", js.slice(start, end) + "\nreturn factoryRepairGroups;")(card => card.recovery === true);
test("repair ownership is explicit and accounts for every card", () => {
  const cards = [
    { id: "meta-system", meta_repair_required: true, meta_repair_user_action_required: false },
    { id: "meta-human", meta_repair_required: true, meta_repair_user_action_required: true },
    { id: "studio-hold", studio_owned_exception: true, review_resolve_available: true },
    { id: "human-review", review_resolve_available: true },
    { id: "unknown" },
    { id: "recovery-hold", recovery: true },
  ];
  const result = groups(cards);
  assert.deepEqual(result.map(g => [g.key, g.cards.map(c => c.id)]), [
    ["human", ["meta-human", "human-review"]],
    ["studio", ["meta-system", "studio-hold", "recovery-hold"]],
    ["unknown", ["unknown"]],
  ]);
  assert.equal(result.flatMap(g => g.cards).length, cards.length);
  assert.deepEqual(result.flatMap(g => g.cards).map(c => c.id).sort(), cards.map(c => c.id).sort());
});
test("109 Studio-owned Meta rows are still 109 unresolved Repair rows", () => {
  const cards = Array.from({ length: 109 }, (_, i) => ({ id: String(i), meta_repair_required: true, meta_repair_user_action_required: false }));
  assert.deepEqual(groups(cards).map(g => g.cards.length), [0, 109, 0]);
  assert.doesNotMatch(js, /if \(state\.metaRecoveryOnly\) summary\.manual = metaCount/);
  assert.match(js, /Showing affected Meta outputs only; total includes all Repair records/);
  assert.match(js, /groupRepair: true/);
});
