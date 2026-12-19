import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, "index.html"), "utf8");
const config = fs.readFileSync(path.join(here, "assets", "config-0621.js"), "utf8");
const app = fs.readFileSync(path.join(here, "assets", "app-item4-1008.js"), "utf8");

test("Operations copy uses Quality Agent as the operator-facing umbrella", () => {
  assert.match(html, />Quality Agent</);
  assert.match(html, /id="operationsViewAgent">Quality Agent</);
  assert.match(html, /id="helpTabDesk"[^>]*>Quality Agent</);
  assert.match(html, /id="operationsTabCatalog"[^>]*>Catalog</);
  assert.match(html, /id="operationsAgentCatalogPanel"/);
  assert.match(html, /id="operationsTabActivity"[^>]*>Activity log</);
  assert.match(html, /id="operationsDeskChecks"/);
  assert.match(html, /id="operationsAgentDeskChecks"/);
  assert.match(html, /id="operationsAgentRecapFrom"/);
  assert.match(html, /id="operationsAgentRecapTo"/);
  assert.match(html, /id="operationsAgentRecapPlatform"/);
  assert.match(html, /id="operationsAgentProfileName"/);
  assert.match(app, /function startOperationsQualityPoll\(\) \{ stopOperationsQualityPoll\(\); \}/);
  assert.match(app, /Content Item ID .*Content Item Name .*Platform Output ID .*Platform Output Name/);
  assert.match(app, /<details class="ops-recap-card">/);
  assert.match(html, /Quality Agent — service lane/);
  assert.match(html, /HOURLY-Local-Services\.bat/);
  assert.match(html, /id="operationsTabDesk"[^>]*>Service desk</);
  assert.match(html, /href="\/docs\/Quality-Agent\.docx"/);
  assert.match(config, /Open the Quality Agent page/);
  assert.match(config, /Named Quality Agent check list/);
  assert.doesNotMatch(html, />Autonomous Service Agent</);
  assert.doesNotMatch(html, /id="helpTabDesk"[^>]*>Service desk</);
  assert.doesNotMatch(html, /id="operationsTabInventory"/);
});

test("Quality Agent regression: unsupported platform must not appear in Studio requests or API eligibility", () => {
  const api = fs.readFileSync(path.join(here, "..", "studio-api", "worker.js"), "utf8");
  assert.doesNotMatch(html, /name="prPlatform" value="Threads"/i);
  assert.doesNotMatch(api, /PR_PLATFORMS[^;]*["']Threads["']/i);
  assert.doesNotMatch(api, /STUDIO_PROMOTION_PLATFORMS[^;]*["']Threads["']/i);
});
