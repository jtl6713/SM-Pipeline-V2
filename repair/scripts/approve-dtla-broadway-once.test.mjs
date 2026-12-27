import test from "node:test";
import assert from "node:assert/strict";
import bridge from "./approve-dtla-broadway-once-bridge.mjs";
import { POSTS, TITLE, run } from "./approve-dtla-broadway-once.mjs";

const caption = "From silent-era palaces to reimagined landmarks, DTLA’s Broadway shows off its glow-up. Explore historic theaters, peek inside opulent lobbies, snack at a century-old market, and end the night in a revived classic. Save this for your next DTLA wander—and tell us which stop you’re hitting first.\n\n#DTLA #BroadwayLA #HistoricTheatres #LosAngeles #LAConservancy";
const ids = { recU2vQQNMCYaBWA3: "14465", recSrthuW9Dg1qtGe: "14464", recR5CKKNRLPl90hM: "14466" };

function studio(change = {}, onApprove = null) {
  const rows = Object.fromEntries(POSTS.map((p) => [p.post, {
    platform: p.platform, studio_output_type: p.type, output_title: TITLE, output_caption: caption,
    scheduled_post_date: p.iso, do_not_publish: false, publish_hold_reason: null, published_at: null, platform_post_url: null,
    output_status: "Ready for Review", render_status: "Rendered", review_status: null, auto_publish_enabled: false, ...(change[p.post] || {}),
  }]));
  const approvals = [];
  const env = { BRIDGE_TOKEN: "t", STUDIO_API: { fetch: async (request) => {
    const [, id, review] = new URL(request.url).pathname.match(/outputs\/(rec\w+)\/creative(\/review)?$/) || [];
    const row = rows[ids[id]];
    if (!review) return Response.json({ ok: true, output: row });
    const body = await request.json();
    approvals.push([ids[id], body]);
    if (onApprove) return onApprove(row, body);
    Object.assign(row, { output_status: "Approved for Publishing", review_status: "Approved", auto_publish_enabled: true, scheduled_post_date: body.scheduled_post_date });
    return Response.json({ ok: true, record: row });
  } } };
  const call = async (spec) => (await bridge.fetch(new Request("https://b.test/t", { method: "POST", body: JSON.stringify(spec) }), env)).json();
  return { approvals, call, env };
}
const quiet = () => {};

test("approves exactly the three posts on their fixed dates", async () => {
  const s = studio();
  await run(s.call, quiet);
  assert.deepEqual(s.approvals.map(([n, b]) => [n, b.scheduled_post_date]), POSTS.map((p) => [p.post, p.iso]));
  assert.ok(s.approvals.every(([, b]) => b.action === "approve_for_publishing" && b.manual_schedule_override === true && !b.publish_now));
});
test("the dates are the owner's Pacific times", () => {
  const local = (iso) => new Date(iso).toLocaleString("en-US", { timeZone: "America/Los_Angeles" });
  assert.deepEqual(POSTS.map((p) => local(p.iso)), ["1/8/2027, 5:30:00 AM", "1/17/2027, 5:30:00 AM", "1/17/2027, 7:00:00 AM"].map((v) => v.replace(" AM", local(POSTS[0].iso).slice(-3))));
});
for (const [name, change] of Object.entries({
  caption: { output_caption: "other" }, date: { scheduled_post_date: "2026-12-28T13:30:00Z" }, hold: { publish_hold_reason: "x" },
  dnp: { do_not_publish: true }, posted: { platform_post_url: "https://x" }, render: { render_status: "Rendering" },
})) test(`a ${name} mismatch on the last post approves nothing`, async () => {
  const s = studio({ 14466: change });
  await assert.rejects(run(s.call, quiet), /preflight 14466/);
  assert.equal(s.approvals.length, 0);
});
test("a refused or misdated approval stops at once without a retry", async () => {
  const refused = studio({}, () => Response.json({ ok: false, error: "conflict" }, { status: 409 }));
  await assert.rejects(run(refused.call, quiet), /approve 14465/);
  assert.equal(refused.approvals.length, 1);
  const moved = studio({}, (row) => Response.json({ ok: true, record: { ...row, output_status: "Approved for Publishing", review_status: "Approved", auto_publish_enabled: true, scheduled_post_date: "2026-12-27T20:00:00Z" } }));
  await assert.rejects(run(moved.call, quiet), /approve 14465/);
  assert.equal(moved.approvals.length, 1);
});
test("posts that are already approved are left alone", async () => {
  const done = { output_status: "Approved for Publishing", review_status: "Approved", auto_publish_enabled: true };
  const s = studio({ 14465: done, 14464: done, 14466: done });
  await run(s.call, quiet);
  assert.equal(s.approvals.length, 0);
});
test("the bridge refuses other posts, operations and paths", async () => {
  const s = studio();
  for (const spec of [{ op: "approve", post: "14460" }, { op: "approve", post: "constructor" }, { op: "delete", post: "14465" }, { op: "read" }, { path: "/api/outputs/approve-all" }]) {
    assert.equal((await s.call(spec)).error, "operation-not-allowed");
  }
  assert.equal((await bridge.fetch(new Request("https://b.test/wrong", { method: "POST", body: "{}" }), s.env)).status, 404);
  assert.equal(s.approvals.length, 0);
});
