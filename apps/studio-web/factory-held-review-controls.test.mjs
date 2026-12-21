import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const factory = readFileSync(join(here,"assets/factory-desk.js"),"utf8");
const worker = readFileSync(join(here,"../studio-api/worker-functions-04.mjs"),"utf8");
const api = readFileSync(join(here,"../studio-api/factory-held-review.mjs"),"utf8");

test("held rendered items have human review and rejection actions while publish hold stays active",()=>{
  assert.match(factory,/function canReviewHeldOutput\(/);
  assert.match(factory,/function canRejectHeldOutput\(/);
  assert.match(factory,/data-factory-held-review="approve:/);
  assert.match(factory,/data-factory-held-review="reject:/);
  assert.match(factory,/filter\(c=>!c\.review_resolve_available&&canReviewHeldOutput\(c\)\)/);
  assert.match(factory,/ready for held creative review/);
  assert.match(factory,/Publishing safety hold/);
  assert.match(factory,/Approve creative review only; publishing stays blocked/);
  assert.match(factory,/action: decision === "approve" \? "approve_held_review" : "reject_held_review"/);
});
test("held review API is explicitly Supabase-only and never grants publication",()=>{
  assert.match(worker,/factoryHeldReviewDecision\(env, id, actor,/);
  assert.match(worker,/action === "approve_held_review" \|\| action === "reject_held_review"/);
  assert.match(api,/do_not_publish: true, auto_publish_enabled: false/);
  assert.match(api,/publish_status: "Not Ready"/);
  assert.match(api,/publishing_authorized: false/);
  assert.doesNotMatch(api,/airtableFetch\(/);
  assert.doesNotMatch(api,/scheduled_post_date: [^n]/);
});

 test("production recovery has an actionable verification message and no redundant release action",()=>{
 assert.match(factory,/function isProductionRecoveryHold\(/);
 assert.match(factory,/if \(isProductionRecoveryHold\(card\)\) return false;/);
 assert.match(factory,/Studio is verifying the recovered video/);
 assert.match(factory,/card\.publish_hold_reason \|\| "Reason not recorded/);
 });
