import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { withSupabaseEgressLane } from "./supabase-egress-sample.mjs";

// #5098: telemetry only. Each production_requests REQUEST_SELECT read reports its
// own egress lane so the hourly self-report can attribute e3b94789 (~17 KB/row).
const LANES = {
  listSupabaseProductionRequestsByIds: ["request_by_ids"], readOpenProductionRequestRowsForIdea: ["request_open_for_idea"],
  listSupabaseRequestsWithProductionJob: ["request_with_job"], listSupabaseDeskInventoryRequests: ["request_desk"],
  exactRequestRows: ["request_exact"], readRequestRow: ["request_row"],
  listSupabaseAutonomousDraftRequests: ["request_autonomous_draft", "request_autonomous_draft", "request_autonomous_draft"],
  listSupabaseRevisionOpenProductionRequests: ["request_revision_open"], listSupabaseManualProductionRequests: ["request_manual"],
  listSupabaseProductionRequestsByFormulaDelta: ["request_delta"], listSupabaseProductionRequestsByFormula: ["request_by_formula"],
};

test("every REQUEST_SELECT read lane is allowlisted and wired into its function", () => {
  const src = readFileSync(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  for (const [fn, lanes] of Object.entries(LANES)) {
    const s = src.search(new RegExp("^(export )?(async )?function " + fn + "\\(", "m"));
    assert.ok(s >= 0, fn);
    const rest = src.slice(s + 1); const body = src.slice(s, s + 1 + rest.search(/^(export )?(async )?function /m));
    const used = [...body.matchAll(/withSupabaseEgressLane\(env, "([a-z_]+)"\)/g)].map((m) => m[1]);
    assert.deepEqual(used, lanes, fn);
    assert.equal((body.match(/supabaseRest\(/g) || []).length, lanes.length, fn + ": every read tagged");
    for (const lane of lanes) assert.doesNotThrow(() => withSupabaseEgressLane({}, lane), lane);
  }
});
