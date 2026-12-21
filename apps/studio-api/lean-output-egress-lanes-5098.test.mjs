import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { withSupabaseEgressLane } from "./supabase-egress-sample.mjs";

// #5098: telemetry only. 746d7b95 (HOME_LEAN_OUTPUT_SELECT, plain) was the top
// read at 03:00 UTC (0.733 MB/min, ~320 rows/response). Each function reading it
// reports its own egress lane so the self-report names the caller.
const LANES = {
  listSupabaseFocusedExceptionOutputs: "lean_focused_exception", listSupabaseManualActionOutputs: "lean_manual_action",
  listSupabasePipelineContentPage: "lean_content_page", listSupabasePipelineOutputs: "lean_pipeline_outputs",
  listSupabasePipelineGlobalSearch: "lean_global_search", listSupabasePipelineTitleSearch: "lean_title_search",
  listSupabaseContentItems: "lean_content_items", listSupabaseOpsPublishOutputs: "lean_ops_publish",
  listProfileSummaryRecords: "lean_profile_summary", readProfileSummaryDirtyBatch: "lean_profile_dirty",
};

test("every lean output read is lane-tagged and allowlisted", () => {
  const src = readFileSync(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  for (const [fn, lane] of Object.entries(LANES)) {
    const s = src.search(new RegExp("^(export )?(async )?function " + fn + "\\(", "m"));
    assert.ok(s >= 0, fn);
    const rest = src.slice(s + 1); const body = src.slice(s, s + 1 + rest.search(/^(export )?(async )?function /m));
    const calls = (body.match(/supabaseRest(All)?\(/g) || []).length;
    const tagged = [...body.matchAll(/supabaseRest(?:All)?\(withSupabaseEgressLane\(env, "([a-z_]+)"\)/g)].map((m) => m[1]);
    assert.ok(calls > 0, fn + ": has reads");
    assert.equal(tagged.length, calls, fn + ": every read tagged");
    assert.deepEqual([...new Set(tagged)], [lane], fn);
    assert.doesNotThrow(() => withSupabaseEgressLane({}, lane), lane);
  }
});
