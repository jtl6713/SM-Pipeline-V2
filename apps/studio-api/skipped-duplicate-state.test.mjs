import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { normalizedOutputState } from "./worker-functions-01.mjs";
import { readStudioWorkerSource } from "./worker-source-reader.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(root, "../studio-web/assets/app-item4-1008.js"), "utf8");

test("a skipped rendered package does not stay Ready for Review", () => {
  const state = normalizedOutputState({
    fields: {
      Platform: "Instagram",
      Output_Status: "Skipped",
      Review_Status: "Review Sent",
      Render_Status: "Rendered",
      Publish_Status: "Not Ready",
      Final_File_URL: "https://media.chicagoshining.com/studio/previews/example/current.mp4",
      Do_Not_Publish: true,
    },
  });
  assert.equal(state, "Skipped");
});

test("a live URL still wins over a skipped status", () => {
  const state = normalizedOutputState({
    fields: {
      Platform: "TikTok",
      Output_Status: "Skipped",
      Platform_Post_URL: "https://www.tiktok.com/t/example/",
    },
  });
  assert.equal(state, "Published");
});

test("factory delete removes only the selected unpublished output and preserves siblings", () => {
  const worker = readStudioWorkerSource();
  const start = worker.indexOf("export async function factoryDeleteDeskItem");
  assert.ok(start >= 0);
  const body = worker.slice(start, worker.indexOf("/*__STUDIO_WORKER_END:factoryDeleteDeskItem__*/", start));
  assert.match(body, /new Map\(\[\[existing\.id, existing\]\]\)/);
  assert.doesNotMatch(body, /listRecords\(/);
  assert.match(body, /withOutputApprovalLock/);
  assert.match(body, /Review_Status: "Skipped"/);
  assert.match(body, /Scheduled_Post_Date: null/);
  assert.match(app, /outputStatus === "skipped" \|\| outputStatus === "cancelled" \|\| outputStatus === "rejected"/);
  assert.match(app, /if \(record\?\.do_not_publish\) return false/);
});
