import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  mergeScannedReceiptWrite,
  patchOutputReceipts,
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

test("lean receipt write re-reads the stored bag before patching", async (t) => {
  const calls = [];
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async (raw, init = {}) => {
    const uri = new URL(raw);
    calls.push({ method: init.method || "GET", url: uri, body: init.body ? JSON.parse(init.body) : null });
    if ((init.method || "GET") === "GET") {
      assert.equal(uri.searchParams.get("select"), "error_messages");
      return Response.json([{
        error_messages: {
          Publish_Error_Stage: "old",
          Studio_3466_Grand_Central_Rights_Responsibility_v1: { audit: true },
        },
      }]);
    }
    return Response.json([{ ok: true }]);
  };
  await patchOutputReceipts(
    { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "test" },
    "platform_outputs?airtable_record_id=eq." + ID,
    {
      method: "PATCH",
      scannedBag: { Publish_Error_Stage: "old" },
      body: { error_messages: { Publish_Error_Stage: "", Heal: true }, updated_at: "now" },
    },
  );
  assert.equal(calls.length, 2);
  assert.equal(calls[1].method, "PATCH");
  assert.deepEqual(calls[1].body.error_messages, {
    Publish_Error_Stage: "",
    Studio_3466_Grand_Central_Rights_Responsibility_v1: { audit: true },
    Heal: true,
  });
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
