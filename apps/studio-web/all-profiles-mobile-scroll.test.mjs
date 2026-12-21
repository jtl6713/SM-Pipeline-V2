import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const source = fs.readFileSync(new URL("./assets/all-profiles-overview-1007.js", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");

test("Home Dashboard has exactly three separate stage tables in requested order", () => {
  const scheduled = source.indexOf('aria-label="Scheduled content"');
  const issues = source.indexOf('aria-label="Issues requiring attention"');
  const pipeline = source.indexOf('aria-label="Production pipeline"');
  assert.ok(scheduled >= 0 && issues > scheduled && pipeline > issues);
  assert.match(source, /table\("scheduled"/);
  assert.match(source, /table\("issues"/);
  assert.match(source, /table\("pipeline"/);
  assert.match(html, /home-dashboard-three-sections\.css\?v=/);
});

test("Scheduled/ready totals include all final-approved, unpublished outputs, never Factory", () => {
  assert.match(source, /const scheduledTotal = platformOrder\.reduce\(\(sum, p\) => sum \+ \(Number\(r\.ready_by_platform\?\.\[p\]\) \|\| 0\), 0\)/);
  assert.match(source, /Total scheduled/);
  assert.match(source, /Factory items are excluded/);
  assert.match(source, /calendar\.pastDue/);
  assert.match(source, /calendar\.missingDate/);
  assert.match(source, /"production", "unfinished production outputs"/);
  assert.match(source, /"approval", "Factory items awaiting your approval"/);
});

test("explicit section refresh updates each section without resetting its horizontal scrollport", () => {
  assert.match(source, /host\.querySelectorAll\("\.all-profiles-table-wrap tbody"\)/);
  assert.match(source, /visibleBodies\.length === ids\.length/);
  assert.ok(source.includes("if (oldRows.length !== newRows.length) { tbody.replaceWith(updatedBody); return; }"));
  assert.ok(source.includes("if (state.section && state.section !== id) return;"));
  assert.match(source, /const updatedBody = document\.createElement\("tbody"\)/);
  assert.match(source, /oldCells\[cellIndex\]\.innerHTML !== newCells\[cellIndex\]\.innerHTML/);
  assert.match(source, /oldCells\[cellIndex\]\.innerHTML = newCells\[cellIndex\]\.innerHTML/);
  assert.match(source, /tbody\.replaceWith\(updatedBody\)/);
});

test("action counts and refresh are delegated once and point to exact Factory review", () => {
  assert.equal((source.match(/host\.addEventListener\("click",/g) || []).length, 1);
  assert.match(source, /if \(button\.dataset\.refreshSection\)/);
  assert.match(source, /button\.classList\.contains\("overview-action-count"\)/);
  assert.match(source, /if \(kind === "approval"\)/);
  assert.match(source, /factoryLaneNeedsEyesHeading/);
  assert.match(source, /if \(kind === "production"\)/);
});

test("cached authoritative snapshots and intentional navigation remain intact", () => {
  assert.doesNotMatch(source, /POLL_MS = 12000|setInterval|visibilitychange/);
  assert.match(source,/StudioEnterLegacyHomeOverview/);
  assert.match(source, /validOverviewRows\(rows\)/);
  assert.match(source, /at<\(previous\?\.at\|\|state\.cacheAt\|\|0\)/);
  assert.match(source, /function overviewViewActive/);
  assert.match(source, /studio\.allProfilesOverview\.v8/);
});
