import { readStudioWorkerSource } from "./worker-source-reader.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));

test("Pipeline open-pack uses the stored Studio_Pipeline_Open index", async () => {
  const worker = readStudioWorkerSource();
  assert.match(worker, /studio_pipeline_open_index_v1: true/);
  assert.match(worker, /const STUDIO_PIPELINE_OPEN_FIELD_FORMULA = "\{Studio_Pipeline_Open\}=1"/);
  assert.match(worker, /legacy \? STUDIO_PIPELINE_OPEN_LEGACY_FORMULA : STUDIO_PIPELINE_OPEN_FIELD_FORMULA/);
  assert.match(worker, /allowRefresh: url.searchParams.get\("refresh"\) !== "0"/);
  assert.match(worker, /if \(allowRefresh && !fresh\) scheduleMappedListRefresh/);
  assert.match(worker, /version: "0\.10\.\d+(?:-[\w.-]+)?"/);
});

test("Home reads the existing bounded snapshot route on demand without timed rebuilds", async () => {
  const app = await readFile(path.join(here, "../studio-web/assets/app-item4-1008.js"), "utf8");
  assert.match(app, /BUILD_ID = "item4-0[.]6[.][0-9]+[-a-zA-Z0-9.]*"/);
  const schedule = app.slice(app.indexOf("function scheduleDashboardPoll("), app.indexOf("function ensureDashboardPoll("));
  assert.match(schedule, /stopDashboardPoll\(\)/);
  assert.doesNotMatch(schedule, /setTimeout|setInterval|loadDashboard\(/);
  assert.match(app, /api\(`\/api\/outputs\?limit=250`/);
  assert.match(app, /async function loadDashboard\(force = false, \{ snapshotOnly = false \} = \{\}\)/);
});
