import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { withSupabaseEgressLane } from "./supabase-egress-sample.mjs";

// #5098: telemetry only. Each media_assets read reports its own egress lane so the
// hourly self-report can attribute the shared media projection (f1858782).
const LANES = { listSupabaseAssetLibraryRecords: ["media_library_ids", "media_library_search"], listSupabaseA3ClassifyMedia: ["media_classify"],
  listSupabaseUnfinishedIntakeBatches: ["media_intake"], listSupabaseMediaByFormula: ["media_formula"], listSupabaseOversizedMedia: ["media_oversized"],
  listSupabaseMusicRecords: ["media_music_ids", "media_music_list"], readMediaRow: ["media_row"] };

test("every media read lane is allowlisted and wired into its function", () => {
  const src = readFileSync(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  for (const [fn, lanes] of Object.entries(LANES)) {
    const s = src.search(new RegExp("^(export )?(async )?function " + fn + "\\(", "m"));
    const rest = src.slice(s + 1); const body = src.slice(s, s + 1 + rest.search(/^(export )?(async )?function /m));
    const used = [...body.matchAll(/withSupabaseEgressLane\(env, "([a-z_]+)"\)/g)].map((m) => m[1]);
    assert.deepEqual(used, lanes, fn);
    assert.equal((body.match(/supabaseRest\(/g) || []).length, lanes.length, fn + ": every read tagged");
    for (const lane of lanes) assert.doesNotThrow(() => withSupabaseEgressLane({}, lane), lane);
  }
});
