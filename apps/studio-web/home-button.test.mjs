import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("./index.html", import.meta.url), "utf8");
const app = fs.readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url), "utf8");

test("top bar has an always-visible Home button that opens the home page", () => {
  const topbar = html.slice(html.indexOf('<header class="topbar">'), html.indexOf("</header>"));
  const button = topbar.match(/<button[^>]*id="studioHomeButton"[^>]*>/)?.[0] || "";
  assert.match(button, /data-open-page="home"/);
  assert.match(button, /aria-label="Home"/);
  assert.doesNotMatch(button, /\bhidden\b/);
  assert.match(html, /id="page-home"/);
});

test("Home uses the shared page opener with the unsaved-changes guard", () => {
  assert.match(app, /querySelectorAll\("\[data-open-page\]"\)[\s\S]{0,320}phase6ConfirmDiscardUnsaved\("leave this editor"\)/);
});
