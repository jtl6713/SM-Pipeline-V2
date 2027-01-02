import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readStudioWorkerSource } from "./worker-source-reader.mjs";
import test from "node:test";

const source = readStudioWorkerSource();

test("library photos cannot override a Vibe Cut source while photo-wait is running", () => {
  assert.ok(source.includes('reason: "vibe-cut-uploaded-video-only"'));
  assert.ok(source.includes("if (studioIsVibeCut(latest))"));
  assert.ok(source.includes("if (studioIsVibeCut(requestRecord))"));
});

test("vibe source upload replaces stale photos and clears their old crop plan", () => {
  assert.ok(source.includes("JSON.stringify(vibeCut ? [draft] : [...existing, draft])"));
  assert.ok(source.includes('Studio_Master_Media_Assets: []'));
  assert.ok(source.includes('Studio_Variant_Manifest_JSON: null'));
});

test("vibe plan allows validated photo montage while retaining source guards", () => {
  assert.ok(source.includes("validateVibeCutSourceAssets(assets, { allowPhotoMontage:") && source.includes("allow-vibe-cut-photo-montage=1"));
  assert.ok(source.includes("Vibe Cut requires its original uploaded and processed video"));
  assert.ok(source.includes("if (studioIsVibeCut(record)) return false;"));
});


test("orphan Vibe Processing transfers are reclaimed only after the 45-minute master lease", () => {
  const workerModule = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  const start = workerModule.indexOf("export async function item4HealPendingVibeMasterTransfer");
  const end = workerModule.indexOf("/*__STUDIO_WORKER_END:item4HealPendingVibeMasterTransfer__*/", start);
  assert.ok(start >= 0 && end > start);
  const body = workerModule.slice(start, end);
  assert.match(body, /\{Transfer_Status\}="Processing"/);
  assert.match(body, /Date\.now\(\) - claimedAt < 45 \* 60 \* 1000/);
  assert.match(body, /item4RequeueStaleProcessing\(env, \[row\]\)/);
  assert.match(body, /item4QueueStatus\(requeued\[0\]\) !== "Pending"/);
  assert.match(body, /Source_R2_Key/);
  assert.match(body, /expired-vibe-master-processing-claim-requeued/);
  assert.doesNotMatch(body, /publish.*true/i);
});

test("a Vibe source whose compression ended after its Drive save still gets its Drive link", async () => {
  const workerModule = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  const start = workerModule.indexOf("async function item4HealPendingVibeMasterTransfer");
  const body = workerModule.slice(start, workerModule.indexOf("/*__STUDIO_WORKER_END:item4HealPendingVibeMasterTransfer__*/", start));
  const run = async (queue) => {
    const linked = [], request = { id: "recReq1", fields: { Request_Status: "Draft", Studio_Master_Asset_Status: "Ready" } };
    const deps = { studioWriteSource: () => "supabase", studioPhase6WriteSource: () => "supabase", listRecords: async () => [], ITEM4_VARIANT_QUEUE_TABLE: "q", PRODUCTION_REQUEST_TABLE: "r",
      f: (row, key) => row.fields[key], selectedVoRest: async () => [{ airtable_record_id: "recReq1" }], airtableFetch: async () => request,
      studioIsVibeCut: () => true, productionRequestRevisionOpen: () => false, item4AssetManifest: () => [{ id: "a1" }], item4MasterQueueRows: async () => [{ fields: queue }],
      item4QueueStatus: (row) => row.fields.Transfer_Status, item4ReconcileMasterAuthority: async (_env, id) => { linked.push(id); return { status: "Ready" }; } };
    await new Function(...Object.keys(deps), `return ${body}`)(...Object.values(deps))({});
    return linked;
  };
  const saved = { Transfer_ID: "ITEM4-MASTER-recReq1-a1", Transfer_Status: "Ready", Drive_File_ID: "d1", Media_Asset_Record_ID: "recM" };
  assert.deepEqual(await run(saved), ["recReq1"]);
  assert.deepEqual(await run({ ...saved, Drive_File_ID: "" }), []);
  assert.deepEqual(await run({ ...saved, Transfer_ID: "ITEM4-MASTER-recReq1-other" }), []);
});
