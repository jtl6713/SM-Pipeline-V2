import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { listSupabaseContentPlatformOutputs, listSupabaseContentOutputRenderViews } from "./supabase-pipeline-reads.mjs";
import { partialRenderStallOutputView } from "./partial-render-stall.mjs";

const env = { STUDIO_WRITE_SOURCE: "supabase", STUDIO_PHASE6_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "mock-only" };
const CONTENT = "recContent0000001";
const rows = [
  { airtable_record_id: "recOut00000000001", created_at: "2026-12-01T00:00:00Z", output_number: 1, output_status: "In Production", render_status: "Ready for Render", final_file_url: null, remotion_job_id: null, published_at: null, do_not_publish: false, test_run_id: null,
    error_messages: { Remotion_Error_Message: "Studio Story narration integrity guard: x", Big: "b".repeat(5000) }, platform: "Facebook" },
  { airtable_record_id: "recOut00000000002", created_at: "2026-12-01T00:00:00Z", output_number: 2, output_status: "Ready for Review", render_status: "Rendered", final_file_url: "https://f/x", remotion_job_id: "j", published_at: null, do_not_publish: true, test_run_id: "t",
    error_messages: { Other: 1 }, platform: "Instagram" },
  { airtable_record_id: "recOut00000000003", created_at: null, output_number: 3, output_status: "In Production", render_status: "Blocked", final_file_url: null, remotion_job_id: null, published_at: null, do_not_publish: null, test_run_id: null,
    error_messages: null, platform: "TikTok" },
];
function install() {
  const log = []; const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url)); log.push(u.searchParams.get("select"));
    if (u.pathname.endsWith("/content_items")) return Response.json([{ id: "uuid-content", airtable_record_id: CONTENT }]);
    const select = u.searchParams.get("select");
    if (select.includes("remotion_error:error_messages->Remotion_Error_Message"))
      return Response.json(rows.map(({ error_messages, platform, ...r }) => ({ ...r, remotion_error: error_messages?.Remotion_Error_Message ?? null })));
    return Response.json(rows);
  };
  return { log, restore: () => { globalThis.fetch = original; } };
}
const f = (row, name) => row?.fields?.[name];

test("render view read yields the same stall views as the full sibling read", async () => {
  const { log, restore } = install();
  try {
    const full = (await listSupabaseContentPlatformOutputs(env, CONTENT, { limit: 40 })).map((r) => partialRenderStallOutputView(r, f));
    const narrow = (await listSupabaseContentOutputRenderViews(env, CONTENT, { limit: 40 })).map((r) => partialRenderStallOutputView(r, f));
    assert.deepEqual(narrow, full);
    const sel = log.at(-1);
    assert.doesNotMatch(sel, /error_messages[,:]|error_messages$|studio_management/);
    assert.match(sel, /remotion_error:error_messages->Remotion_Error_Message/);
  } finally { restore(); }
});

test("the partial render stall heal uses the narrow view for both reads", () => {
  const src = readFileSync(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  const heal = src.slice(src.indexOf("export async function studioHealPartialRenderStall("), src.indexOf("export async function studioHealPartialRenderStall(") + 4000);
  assert.equal((heal.match(/listSupabaseContentOutputRenderViews\(env, contentId, \{ limit: 40 \}\)/g) || []).length, 2);
  assert.doesNotMatch(heal, /listSupabaseContentPlatformOutputs\(/);
});
