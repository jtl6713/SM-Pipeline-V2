import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  mergeScannedReceiptWrite,
  patchOutputReceipts,
  scannedReceiptConflict,
} from "./supabase-pipeline-reads.mjs";

const BASE = "https://example.supabase.co";
const ID = "rec12345678901234";

test("lean receipt merge keeps historical keys and concurrent stored values", () => {
  const stored = {
    Publish_Error_Stage: "FBS3_FINISH",
    Studio_3466_Owner_Creative_Copy_Repair_v1: { audit: "keep" },
    Concurrent_Receipt: { at: "later" },
    Unchanged: "scan",
  };
  const scanned = {
    Publish_Error_Stage: "FBS3_FINISH",
    Unchanged: "scan",
    Removed_By_Heal: "yes",
  };
  const written = {
    Publish_Error_Stage: "",
    Unchanged: "scan",
    Studio_Heal_Receipt: { ok: true },
  };
  assert.deepEqual(mergeScannedReceiptWrite(stored, scanned, written), {
    Publish_Error_Stage: "",
    Studio_3466_Owner_Creative_Copy_Repair_v1: { audit: "keep" },
    Concurrent_Receipt: { at: "later" },
    Unchanged: "scan",
    Studio_Heal_Receipt: { ok: true },
  });
});

test("lean receipt write merges changed keys and returns only the record id", async (t) => {
  const calls = [];
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async (raw, init = {}) => {
    const uri = new URL(raw);
    calls.push({ method: init.method || "GET", url: uri, body: init.body ? JSON.parse(init.body) : null, prefer: init.headers?.Prefer || "" });
    assert.equal(uri.pathname, "/rest/v1/rpc/studio_lean_receipt_write");
    assert.equal(uri.searchParams.get("select"), null);
    return Response.json(ID);
  };
  const patched = await patchOutputReceipts(
    { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "test" },
    "platform_outputs?airtable_record_id=eq." + ID,
    {
      method: "PATCH",
      scannedBag: { Publish_Error_Stage: "old" },
      body: { error_messages: { Publish_Error_Stage: "", Heal: true }, updated_at: "now", publish_status: "Ready to Publish" },
    },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls.filter((call) => call.method === "GET").length, 0);
  assert.doesNotMatch(calls[0].prefer, /return=representation/);
  assert.deepEqual(patched, [{ airtable_record_id: ID }]);
  assert.equal(Object.hasOwn(patched[0], "error_messages"), false);
  assert.deepEqual(calls[0].body.p_error_set, { Publish_Error_Stage: "", Heal: true });
  assert.deepEqual(calls[0].body.p_expected_present, { Publish_Error_Stage: "old" });
  assert.deepEqual(calls[0].body.p_expected_absent, ["Heal"]);
  assert.equal(calls[0].body.p_columns.publish_status, "Ready to Publish");
  assert.equal(Object.hasOwn(calls[0].body.p_columns, "error_messages"), false);
  const migration = readFileSync(new URL("./migrations/20261218_lean_receipt_write.sql", import.meta.url), "utf8");
  assert.match(migration, /RETURNING stored\.airtable_record_id/);
  assert.match(migration, /error_messages -> expected\.key IS DISTINCT FROM expected\.value/);
  assert.doesNotMatch(migration, /SELECT \*/);
});

test("a changed scanned key conflicts instead of overwriting the newer stored value", async (t) => {
  assert.equal(scannedReceiptConflict(
    { Publish_Error_Stage: "newer" },
    { Publish_Error_Stage: "old" },
    { Publish_Error_Stage: "" },
  ), "Publish_Error_Stage");
  const calls = [];
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async (raw, init = {}) => {
    calls.push(init.method || "GET");
    assert.match(String(raw), /rpc\/studio_lean_receipt_write/);
    return Response.json(null);
  };
  const patched = await patchOutputReceipts(
    { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "test" },
    "platform_outputs?airtable_record_id=eq." + ID,
    {
      method: "PATCH",
      scannedBag: { Publish_Error_Stage: "old" },
      body: { error_messages: { Publish_Error_Stage: "" } },
    },
  );
  assert.equal(patched, null);
  assert.deepEqual(calls, ["POST"]);
});

test("a zero-row lean receipt write is a conflict", async (t) => {
  const calls = [];
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async (raw, init = {}) => {
    calls.push(init.method || "GET");
    assert.match(String(raw), /rpc\/studio_lean_receipt_write/);
    const body = JSON.parse(init.body);
    assert.deepEqual(body.p_expected_present, { Publish_Error_Stage: "old" });
    return Response.json(null);
  };
  const patched = await patchOutputReceipts(
    { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "test" },
    "platform_outputs?airtable_record_id=eq." + ID,
    {
      method: "PATCH",
      scannedBag: { Publish_Error_Stage: "old" },
      body: { error_messages: { Publish_Error_Stage: "" } },
    },
  );
  assert.equal(patched, null);
  assert.deepEqual(calls, ["POST"]);
});

test("recovery scans use lean receipts and exact action reads stay full", () => {
  const files = [
    "fb-reel-ready-public-heal.mjs",
    "tiktok-emailed-handoff-home-heal.mjs",
    "youtube-stale-yt2-virgin-heal.mjs",
    "stale-music-duration-hold-heal.mjs",
    "stale-missing-slideshow-heal.mjs",
    "carousel-parent-ready-restore.mjs",
    "carousel-ap1c-image-url-heal.mjs",
    "predue-hygiene.mjs",
    "r4-typed-metadata-recovery.mjs",
  ];
  for (const file of files) {
    const source = readFileSync(new URL("./" + file, import.meta.url), "utf8");
    assert.match(source, /error_messages:studio_home_overview_error_messages/, file);
    assert.doesNotMatch(source, /"error_messages"/, file);
  }
  for (const file of [
    "fb-reel-ready-public-heal.mjs",
    "tiktok-emailed-handoff-home-heal.mjs",
    "youtube-stale-yt2-virgin-heal.mjs",
    "stale-music-duration-hold-heal.mjs",
    "stale-missing-slideshow-heal.mjs",
    "carousel-parent-ready-restore.mjs",
    "carousel-ap1c-image-url-heal.mjs",
  ]) {
    const source = readFileSync(new URL("./" + file, import.meta.url), "utf8");
    assert.match(source, /patchOutputReceipts/, file);
  }
  const finish = readFileSync(new URL("./facebook-saved-finish-cron.mjs", import.meta.url), "utf8");
  assert.match(finish, /listColumns/);
  assert.match(finish, /select="\+columns\+"/);
  const approval = readFileSync(new URL("./factory-supabase-approval.mjs", import.meta.url), "utf8");
  assert.match(approval, /"error_messages", "updated_at"/);
  const reads = readFileSync(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");
  assert.match(reads, /error_messages:studio_home_overview_error_messages,content_item_id/);
});
