import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
const start = source.indexOf("export async function studioReconcileFacebookReels(");
const end = source.indexOf("/*__STUDIO_WORKER_END:studioReconcileFacebookReels__*/", start);
assert.ok(start >= 0 && end > start);
const body = source.slice(start, end).replace("export async function", "async function");
const row = (id, platform, type) => ({ id, fields: { Platform: platform, Platform_Output_Type: type } });

test("Facebook Reel reconciliation rejects over-returned records and does not stamp preflight skips", async () => {
  const valid = row("valid", "Facebook", "Facebook Reel");
  const skipped = row("skip", "Facebook", "Facebook Reel");
  const youtube = row("yt", "YouTube", "YouTube Short");
  const tiktok = row("tt", "TikTok", "TikTok Video");
  const photo = row("photo", "Facebook", "Facebook Photo Set");
  const calls = [], stamps = [], formulas = [];
  const reconcile = new Function("pipelineStageBackend", "studioFacebookGraphPublishHeld", "listRecords", "f", "studioPublishCanDispatchNow", "studioPulseFbs3", "studioPulseFbs4", "studioStampPublishDispatch", body + "\nreturn studioReconcileFacebookReels;")(
    () => ({ mode: "python" }), () => false,
    async (_env, _table, options) => {
      formulas.push(options.filterFormula);
      return options.filterFormula.includes("Published Pending Finalize") ? [youtube, tiktok, photo, valid] :
        options.filterFormula.includes("Reel Processing") ? [] : [youtube, tiktok, photo, skipped, valid];
    },
    (record, key) => record.fields[key], () => true,
    async (_env, record) => { calls.push(["create", record.id]); return record.id === "skip" ? { ok: true, skipped: "slideshow_status_not_ready" } : { ok: true, video_id: "v1" }; },
    async (_env, record) => { calls.push(["poll", record.id]); return { ok: true }; },
    async (_env, record) => { stamps.push(record.id); }
  );
  await reconcile({}, { limit: 5 });
  assert.deepEqual(calls, [["create","skip"],["create","valid"],["poll","valid"]]);
  assert.deepEqual(stamps, ["valid"]);
  assert.ok(formulas.every(formula => formula.includes('{Platform}="Facebook"') && formula.includes('{Platform_Output_Type}="Facebook Reel"')));
});

test("FBS3 and native fallback fail closed on authoritative platform/format mismatch", () => {
  const file = readFileSync(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
  for (const name of ["studioPulseFbs3", "studioPublishFacebookReelNative"]) {
    const start = file.indexOf("function " + name + "(");
    const end = file.indexOf("/*__STUDIO_WORKER_END:" + name + "__*/", start);
    const section = file.slice(start, end);
    assert.match(section, /f\(latest, "Platform"\) !== "Facebook"/);
    assert.match(section, /f\(latest, "Platform_Output_Type"\) !== "Facebook Reel"/);
    assert.match(section, /wrong-facebook-reel-output/);
  }
});


test("native Reel title uses conservative UTF-8 budget without truncating description (#4056)", () => {
  const file = readFileSync(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
  const start = file.indexOf("  const titleSource =", file.indexOf("export async function studioPublishFacebookReelNative("));
  const end = file.indexOf("  const location =", start);
  assert.ok(start >= 0 && end > start);
  const title = new Function("record", "f", file.slice(start, end) + "\nreturn title;");
  const f = (record, key) => record[key];
  const caption = "Washington Square Arch Symbols " + "history ".repeat(65);
  assert.ok(title({Output_Caption:caption},f).startsWith("Washington Square Arch Symbols"));
  assert.ok(new TextEncoder().encode(title({Output_Caption:caption},f)).length <= 80);
  assert.equal(title({Output_Title:"🗽".repeat(100)},f), "🗽".repeat(20));
  assert.equal(title({Output_Title:"  ",Title_Text:"Approved title"},f), "Approved title");
});

test("Reel create never reposts a Reel already recorded as published (#4874)", async () => {
  assert.match(body, /\{Do_Not_Publish\}=0,\{Publish_Status\}!="Published",\{Publish_Error_Stage\}!="FBS3_RATE_LIMIT"/);
  const file = readFileSync(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
  const from = file.indexOf("export async function studioPulseFbs3(");
  const to = file.indexOf("/*__STUDIO_WORKER_END:studioPulseFbs3__*/", from);
  assert.ok(from >= 0 && to > from);
  const id = "recJZ4Zp7EkxviK7D";
  const run = async (fields) => {
    let creates = 0;
    const pulse = new Function("STUDIO_AP0_RECORD_ID", "airtableFetch", "f", "item4PulsePipelineStage", "studioPublishFacebookReelNative",
      file.slice(from, to).replace("export async function", "async function") + "\nreturn studioPulseFbs3;")(
      /^rec[A-Za-z0-9]{14}$/,
      async () => ({ id, fields: { Platform: "Facebook", Platform_Output_Type: "Facebook Reel", FB_Slideshow_Status: "Video Ready", ...fields } }),
      (record, key) => record.fields[key],
      async () => { creates++; return { response: { ok: true, status: 200 }, payload: { status: "ok", details: { run: { video_id: "v1" } } } }; },
      async () => { creates++; return { ok: true }; }
    );
    // The scanned row is stale and unpublished; the re-read row is authoritative.
    return { result: await pulse({ OUTPUT: 1 }, { id, fields: {} }), creates };
  };
  for (const fields of [{ Publish_Status: "Published" }, { Publish_Status: "Ready to Publish", Published_At: "2026-12-25T00:33:10Z" }]) {
    const { result, creates } = await run(fields);
    assert.equal(result.skipped, "already-published");
    assert.equal(creates, 0);
  }
  const fresh = await run({ Publish_Status: "Ready to Publish" });
  assert.equal(fresh.creates, 1);
  assert.equal(fresh.result.video_id, "v1");
});
