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

test("lean receipt write re-reads the stored bag once before a compare-and-set patch", async (t) => {
  const calls = [];
  const stamp = "2026-12-18T22:00:00.000Z";
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async (raw, init = {}) => {
    const uri = new URL(raw);
    calls.push({ method: init.method || "GET", url: uri, body: init.body ? JSON.parse(init.body) : null, prefer: init.headers?.Prefer || "" });
    if ((init.method || "GET") === "GET") {
      assert.equal(uri.searchParams.get("select"), "error_messages,updated_at");
      return Response.json([{
        updated_at: stamp,
        error_messages: {
          Publish_Error_Stage: "old",
          Studio_3466_Grand_Central_Rights_Responsibility_v1: { audit: true },
        },
      }]);
    }
    assert.equal(uri.searchParams.get("updated_at"), "eq." + stamp);
    return Response.json([{ ok: true }]);
  };
  const patched = await patchOutputReceipts(
    { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "test" },
    "platform_outputs?airtable_record_id=eq." + ID,
    {
      method: "PATCH",
      scannedBag: { Publish_Error_Stage: "old" },
      body: { error_messages: { Publish_Error_Stage: "", Heal: true }, updated_at: "now" },
    },
  );
  assert.equal(calls.filter((call) => call.method === "GET").length, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].method, "PATCH");
  assert.match(calls[1].prefer, /return=representation/);
  assert.deepEqual(patched, [{ ok: true }]);
  assert.deepEqual(calls[1].body.error_messages, {
    Publish_Error_Stage: "",
    Studio_3466_Grand_Central_Rights_Responsibility_v1: { audit: true },
    Heal: true,
  });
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
    if ((init.method || "GET") === "GET") {
      return Response.json([{
        updated_at: "2026-12-18T22:00:00.000Z",
        error_messages: { Publish_Error_Stage: "newer", Studio_3466_Owner_Creative_Copy_Repair_v1: { keep: true } },
      }]);
    }
    throw new Error("conflict must not patch");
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
  assert.deepEqual(calls, ["GET"]);
});

test("a compare-and-set miss between the fresh read and the patch is a conflict", async (t) => {
  const calls = [];
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async (raw, init = {}) => {
    const uri = new URL(raw);
    calls.push({ method: init.method || "GET", updatedAt: uri.searchParams.get("updated_at") });
    if ((init.method || "GET") === "GET") {
      return Response.json([{
        updated_at: "2026-12-18T22:00:00.000Z",
        error_messages: { Publish_Error_Stage: "old" },
      }]);
    }
    return Response.json([]);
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
  assert.equal(calls.filter((call) => call.method === "GET").length, 1);
  assert.equal(calls[1].updatedAt, "eq.2026-12-18T22:00:00.000Z");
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
