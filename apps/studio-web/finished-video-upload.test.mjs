import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, "index.html"), "utf8");
const app = fs.readFileSync(path.join(here, "assets", "app-item4-1008.js"), "utf8");

test("finished-video quick publish offers exact optional copy", () => {
  const details = html.slice(
    html.indexOf('class="az-optional-fields"'),
    html.indexOf('id="azFinishedZone"'),
  );
  assert.ok(details.indexOf('id="azFinishedCaption"') < details.indexOf('id="azFinishedLocation"'));
  assert.match(details, /id="azFinishedNotes"/);
  assert.match(app, /azFinishedCaption[\s\S]*ezCaptionMode"\)\.value = "Force exact"/);
  assert.match(app, /azFinishedLocation[\s\S]*primaryLocationUserEdited = true/);
});

test("finished-video quick publish uploads before workspace refreshes", () => {
  const start = app.slice(
    app.indexOf("async function startEzProduction"),
    app.indexOf("function bindEzWizard"),
  );
  const upload = start.indexOf("await uploadItem4Files(nextFiles");
  const outputRefresh = start.indexOf("await loadProductionRequestOutputs(created.record)");
  assert.ok(upload > 0 && outputRefresh > upload);
  const dedicated = start.slice(start.indexOf("populateProductionRequestForm(created.record, { reveal: false })"), start.indexOf("// Vibe uploads are the priority operation"));
  assert.match(dedicated, /rememberAzProgressRequest\(created.record\?\.id\)/);
  assert.match(dedicated, /const uploadResult = await uploadItem4Files\(nextFiles/);
  assert.match(dedicated, /if \(!uploadResult\?\.ok \|\| !azUploadProgress\?\.verified\)\s*\{\s*throw new Error/);
  assert.ok(dedicated.indexOf("throw new Error") < dedicated.indexOf("startAzFinishedProgressPolling()"));
});

test("every finished video uses resumable multipart upload", () => {
  const decision = app.slice(
    app.indexOf("function item4ShouldUseLargeFinishedUpload"),
    app.indexOf("async function postItem4MasterFile"),
  );
  assert.match(decision, /ezIsFinishedVideo\(\) \|\| ezIsAzFinishedPath\(\)/);
  assert.doesNotMatch(decision, /ITEM4_DIRECT_UPLOAD_MAX_BYTES/);
  assert.match(app, /Array\.isArray\(result\?\.assets\)[\s\S]*item4ApplyAssetsLocally\(result\.assets, \{ assetsStatus: result\.authority_status \}\)/);
});


test("finished-video production save keeps a video content type", () => {
  const infer = app.slice(
    app.indexOf("function inferredMasterContentType"),
    app.indexOf("function syncHiddenMasterContentType"),
  );
  assert.match(infer, /ezIsFinishedVideo\(\) \|\| ezIsClipRequest\(\)/);
  assert.match(infer, /return "Vertical Short Video"/);
});

test("finished-video production player can use the persisted public MP4", () => {
  const playable = app.slice(
    app.indexOf("function item4PlayableClipSrc"),
    app.indexOf("function item4ClipDurationBadgeHtml"),
  );
  assert.match(playable, /preview_public_url \|\| asset\?\.url/);
  assert.match(playable, /media\\\.chicagoshining\\\.com/);
});



test("Completed Video offers one all-output Publish Now or MAE scheduling decision", () => {
  const section = html.slice(html.indexOf('id="azFinishedDrop"'), html.indexOf('id="ezWizard"'));
  assert.ok(section.includes('name="azFinishedPublishMode" value="mae" checked'));
  assert.ok(section.includes('name="azFinishedPublishMode" value="immediate"'));
  assert.ok(section.includes("Publish Now — All Outputs"));
  assert.ok(section.includes("Schedule with MAE"));
  const begin = app.slice(app.indexOf("async function beginAzFinishedVideo"), app.indexOf("function bindAzFinishedDrop"));
  assert.ok(begin.includes('mode === "immediate" && !window.confirm') && begin.includes('mode === "mae" && !window.confirm'));
  assert.ok(app.includes("az-publish-mode="));
  assert.ok(app.includes('if (/az-publish-mode=approval/i.test(notes)) return false;'));
});

test("Completed Video publish question is fully inside the panel, never a clipped fieldset legend", () => {
  const block = html.slice(html.indexOf('<div class="az-publish-choices"'), html.indexOf('id="azFinishedZone"'));
  assert.match(block, /<div class="az-publish-choices" role="group" aria-labelledby="azFinishedPublishHeading">/);
  assert.match(block, /<h3 class="az-publish-heading" id="azFinishedPublishHeading">How would you like to publish\?<\/h3>/);
  assert.doesNotMatch(block, /<legend>/);
  assert.match(block, /name="azFinishedPublishMode" value="mae" checked/);
  assert.match(block, /name="azFinishedPublishMode" value="immediate"/);

  const styles = fs.readFileSync(path.join(here, "assets", "finished-upload-contrast-0927.css"), "utf8");
  assert.match(styles, /#azFinishedDrop \.az-publish-choices\{[^}]*display:grid;grid-template-columns:minmax\(0,1fr\)/);
  assert.match(styles, /#azFinishedDrop \.az-publish-choices > \.az-publish-heading\{[^}]*margin:0 0 3px/);
  assert.match(styles, /@media \(max-width:600px\)/);
});

test("Completed Video title is vivid cyan on the dark upload panel", () => {
  const styles = fs.readFileSync(path.join(here, "assets", "finished-upload-contrast-0927.css"), "utf8");
  assert.match(styles, /#azFinishedDrop > h2\{color:#9be7ff!important/);
  assert.match(styles, /#azFinishedDrop\{background:#101d42/);
});

test("4296 capture confirmed MAE choice before intake, require Worker support and saved intent", () => {
  const begin = app.slice(app.indexOf("async function beginAzFinishedVideo"), app.indexOf("function bindAzFinishedDrop"));
  assert.match(begin,/const mode = azFinishedPublishMode\(\)/);
  assert.match(begin,/caps\.finished_video_mae_enabled !== true/);
  assert.match(begin,/lockAzFinishedDefaults\(mode\)/);
  assert.match(app,/finished_publish_mode:"mae", finished_publish_confirmed:true/);
  assert.match(app,/azStoredPublishMode\(result\.record\?\.production_notes\) !== mode/);
});
