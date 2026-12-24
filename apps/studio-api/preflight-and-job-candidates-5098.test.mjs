import test from "node:test";
import assert from "node:assert/strict";
import {
  PREFLIGHT_KEY, assessSchedulingPreflight, compactSchedulingPreflightSignature, schedulingPreflightSignature,
  sweepSchedulingApprovalPreflight, verifiedSchedulingPreflightCompact,
} from "./scheduling-approval-preflight.mjs";
import {
  airtableShapedProductionRequestFromSupabase, listSupabaseRequestsWithProductionJob, resetSupabaseCircuitForTests,
} from "./supabase-pipeline-reads.mjs";

// #5098: two list reads stop transferring JSON that their callers never use.
const CDN = "https://media.chicagoshining.com/";
const env = { STUDIO_WRITE_SOURCE: "supabase", STUDIO_PHASE6_WRITE_SOURCE: "supabase",
  SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test" };
const stamp = "2026-12-20T04:00:00.000Z";
const uuid = (n) => "a1000000-0000-4000-9000-" + String(n).padStart(12, "0");
const rec = (n) => "rec" + String(n).padStart(14, "0");
const clip = (n, base = CDN) => ({ url: `${base}clip-${n}.png`, analysis: "x".repeat(2000) });

function output(n, patch = {}) {
  return { id: uuid(n), airtable_record_id: rec(n), content_item_id: uuid(9001), content_profile_id: uuid(9002),
    platform: "Instagram", studio_output_type: "Reel", output_status: "Ready for Review", render_status: "Rendered",
    review_status: null, publish_status: null, do_not_publish: false, auto_publish_enabled: false, test_run_id: null,
    output_caption: "Caption " + n, studio_preview_url: CDN + n + ".mp4", thumbnail_url: CDN + n + "-t.png",
    final_file_url: "https://drive.google.com/x", selected_clip_count: 2, selected_assets: { selected_clips: [clip(1), clip(2)] },
    published_at: null, scheduled_post_date: null, studio_scheduled_at: null, youtube_scheduled_publish_at: null,
    platform_post_url: null, error_messages: {}, updated_at: stamp, ...patch };
}
const native = (n, patch = {}) => output(n, { render_status: "Native Photo Route", final_file_url: null, studio_preview_url: CDN + n + ".png", ...patch });
async function verified(row) {
  return { ...row, error_messages: { [PREFLIGHT_KEY]: { status: "verified", requires_human_approval: true,
    native_source_count: row.selected_clip_count,
    signature: await compactSchedulingPreflightSignature(schedulingPreflightSignature(row)) } } };
}

// Minimal PostgREST: ordering, limit, id filters, `alias:column->key` projection.
function serve(t, table) {
  const reads = [], patched = [];
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; resetSupabaseCircuitForTests(); });
  resetSupabaseCircuitForTests();
  globalThis.fetch = async (raw, init = {}) => {
    const q = new URL(raw).searchParams, path = new URL(raw).pathname;
    if (path.endsWith("/content_items")) return Response.json([{ id: uuid(9001), airtable_record_id: rec(9001) }]);
    const id = q.get("id") || "";
    if (init.method === "PATCH") {
      const row = table.find((r) => "eq." + r.id === id);
      patched.push(row.id); Object.assign(row, JSON.parse(init.body));
      return Response.json([{ id: row.id, airtable_record_id: row.airtable_record_id }]);
    }
    let rows = id.startsWith("eq.") ? table.filter((r) => "eq." + r.id === id)
      : id.startsWith("in.") ? table.filter((r) => id.includes(r.id)) : [...table];
    if ((q.get("order") || "").includes(".desc")) rows.reverse();
    rows = rows.slice(0, Number(q.get("limit"))).map((row) => Object.fromEntries(q.get("select").split(",").map((column) => {
      const m = column.match(/^(\w+):(\w+)->(\w+)$/);
      return m ? [m[1], row[m[2]]?.[m[3]] ?? null] : [column, row[column] ?? null];
    })));
    const body = JSON.stringify(rows);
    reads.push({ q, id, rows: rows.length, bytes: body.length });
    return new Response(body, { headers: { "content-type": "application/json" } });
  };
  return { reads, patched };
}
const media = async (url) => new Response(new Uint8Array([1]), { status: 206, headers: { "Content-Type": url.endsWith(".mp4") ? "video/mp4" : "image/png" } });
// The rule before this change: the full clip list was present on every row.
async function expectedAdmissions(table, max) {
  const ids = [];
  for (const row of table) {
    if (ids.length >= max) break;
    if (assessSchedulingPreflight(row).ready && !await verifiedSchedulingPreflightCompact(row)) ids.push(row.id);
  }
  return ids;
}

test("idle preflight: one read, no clips, a fraction of the bytes", async (t) => {
  const table = await Promise.all([1, 2, 3, 4].map((n) => verified(output(n))));
  table.push(await verified(native(5)));
  const { reads, patched } = serve(t, table);
  const report = await sweepSchedulingApprovalPreflight(env, { limit: 8, fetchImpl: media });
  assert.deepEqual([report.scanned, report.skipped, report.eligible], [5, 5, 0]);
  assert.equal(reads.length, 1, "a short first window makes the second redundant");
  assert.doesNotMatch(reads[0].q.get("select"), /selected_assets/);
  assert.ok(reads[0].bytes * 2 < JSON.stringify(table).length);
  assert.equal(patched.length, 0);
});

test("unverified native photo sets are still judged on their complete clip list", async (t) => {
  const table = [native(1, { selected_clip_count: 3 }), native(2, { selected_assets: { selected_clips: [clip(1), clip(2, "https://evil.test/")] } }),
    native(3, { selected_assets: null }), native(4, { do_not_publish: true }), await verified(native(5)), native(6), output(7)];
  const expected = await expectedAdmissions(table, 1);
  assert.deepEqual(expected, [uuid(6)]);
  const { reads, patched } = serve(t, table);
  const report = await sweepSchedulingApprovalPreflight(env, { limit: 1, fetchImpl: media });
  assert.deepEqual(patched, expected, "failing sets never use up the cycle's limit");
  assert.equal(report.verified, 1);
  const clips = reads.filter((r) => r.id.startsWith("in."));
  assert.equal(clips.length, 1);
  assert.equal(clips[0].rows, 4, "only unverified native rows that pass the other checks");
});

test("a full first window still reads the newest window, and decisions match the full rows", async (t) => {
  const table = [];
  for (let n = 1; n <= 130; n++) {
    const row = n % 3 === 0 ? native(n, n % 2 ? { selected_clip_count: 5 } : {}) : output(n);
    table.push(n < 128 ? await verified(row) : row);
  }
  const expected = await expectedAdmissions([...table.slice(0, 100), ...[...table].reverse()], 8);
  const { reads, patched } = serve(t, table);
  const report = await sweepSchedulingApprovalPreflight(env, { limit: 8, fetchImpl: media });
  assert.equal(report.scanned, 130);
  assert.equal(reads.filter((r) => r.q.has("order")).length, 2);
  assert.deepEqual(patched.sort(), [...new Set(expected)].sort());
  assert.ok(patched.length > 0);
});

test("job-only requests carry the same values as the full read, and nothing unread", async (t) => {
  const heavy = "y".repeat(9000);
  const table = [1, 2, 3].map((n) => ({ id: uuid(n), airtable_record_id: rec(n), request_status: "Promoted", production_notes: heavy,
    master_assets: [{ a: heavy }], output_plan: { heavy }, variant_manifest: { heavy },
    production_job: { step: "render", job_id: "j" + n, updated_at: stamp, error: null, paused: false, selected_photo_identity: n === 3 ? { id: 1 } : undefined },
    publish_status: { heavy, ...(n === 2 ? {} : { promoted_content_airtable_id: rec(50 + n) }) } }));
  const { reads } = serve(t, table);
  const slim = await listSupabaseRequestsWithProductionJob(env, { limit: 100, statuses: ["Promoted"], unfinishedOnly: true, jobOnly: true });
  const full = table.map(airtableShapedProductionRequestFromSupabase);
  assert.deepEqual(slim, full.map(({ id, fields }) => ({ id, fields: { Request_Status: fields.Request_Status,
    Studio_Production_Job_JSON: fields.Studio_Production_Job_JSON, Promoted_Content_Item: fields.Promoted_Content_Item } })));
  assert.equal(reads[0].q.get("select"),
    "airtable_record_id,request_status,production_job,promoted_content_airtable_id:publish_status->promoted_content_airtable_id");
  assert.ok(reads[0].bytes * 20 < JSON.stringify(table).length);
});
