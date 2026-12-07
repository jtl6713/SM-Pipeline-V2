import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const appPath = path.join(here, "assets", "app-item4-1008.js");

test("Operational Find outputs navigates immediately without hydrating a Production editor", async () => {
  const app = await readFile(appPath, "utf8");
  const start = app.indexOf("function renderContentItemsTable(");
  const end = app.indexOf("async function loadIdeas(", start);
  assert.ok(start >= 0 && end > start);
  const table = app.slice(start, end);
  assert.match(table, /data-content-pipeline/);
  assert.match(table, /String\(r\.content_id \|\| ""\)/);
  assert.match(table, /const contentNumber = String\(button\.dataset\.contentPipeline \|\| ""\)\.trim\(\)/);
  assert.match(table, /input\.value = contentNumber/);
  assert.match(table, /input\.dispatchEvent\(new Event\("input", \{ bubbles: true \}\)\)/);
  assert.doesNotMatch(table, /data-content-request|populateProductionRequestForm|loadItem4Workspace|await api/);
});

test("Item4 Airtable cooldown is transient and does not imply photos were deleted", async () => {
  const app = await readFile(appPath, "utf8");
  assert.match(app, /function isTransientStudioError/);
  assert.match(app, /isAirtableCooldownFailure/);
  assert.match(app, /Airtable is busy — retrying\. Photos are safe\./);
  assert.doesNotMatch(app, /Your saved photos and plan were not deleted/);
});
