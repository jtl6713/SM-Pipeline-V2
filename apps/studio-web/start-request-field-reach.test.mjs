import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const app = fs.readFileSync(path.join(here, "assets", "app-item4-1008.js"), "utf8");
const deltaSource = app.slice(
  app.indexOf("function studioControlReachDelta"),
  app.indexOf("function scrollStudioControlIntoReach"),
);
const studioControlReachDelta = new Function(`${deltaSource}; return studioControlReachDelta;`)();

test("a field sitting in the sticky footer is scrolled clear", () => {
  const viewport = 813;
  const footer = 72;
  const covered = studioControlReachDelta({ top: 780, bottom: 820 }, viewport, footer);
  assert.equal(covered, 820 - (viewport - footer - 16));
  assert.equal(studioControlReachDelta({ top: 200, bottom: 240 }, viewport, footer), 0);
  assert.ok(studioControlReachDelta({ top: 20, bottom: 60 }, viewport, footer) < 0);
});

test("opening a request form or collapsed details brings the text box into reach", () => {
  const show = app.slice(app.indexOf("function ezWizardShowForm"), app.indexOf("function ezWizardHideForm"));
  assert.match(show, /requestAnimationFrame\(\(\) => scrollStudioControlIntoReach\(field\)\)/);
  const portal = app.slice(app.indexOf("function bindEzPortal"), app.indexOf("async function aspectPlanFromVideoFiles"));
  assert.match(portal, /az-optional-fields, \.ez-option-group, #ezAdvancedOptions, \.timed-script-scene/);
  assert.match(portal, /scrollStudioControlIntoReach\(field\)/);
  const content = app.slice(app.indexOf("function enterEzContentPath"), app.indexOf("function enterEzIdeaPath"));
  assert.match(content, /scrollStudioControlIntoReach\(title\)/);
});
