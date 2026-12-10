import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const handoff = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
const library = readFileSync(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
function body(source, start, end) {
  const a = source.indexOf(start);
  const b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, "expected function boundary missing");
  return source.slice(a, b);
}
const ensure = body(handoff, "export async function ensureStoryFirstProductionMedia(", "/*__STUDIO_WORKER_END:ensureStoryFirstProductionMedia__*/");
const attach = body(library, "export async function applyLibraryAssetsToProductionRequest(", "/*__STUDIO_WORKER_END:applyLibraryAssetsToProductionRequest__*/");

test("story-first handoff requests atomic library attachment", () => {
  assert.match(ensure, /replaceAll:true,allowVideo:true,requireAll:true,approvedStoryboard:true/);
  assert.match(attach, /if \(requireAll && \(blockedAssetIds\.length \|\| appended\.length !== \[\.\.\.new Set\(mediaIds\)\]\.length\)\)/);
  const guard = attach.indexOf("if (requireAll &&");
  const atomicWrite = attach.indexOf("await selectedPhotoCheckpoint.commit(latest, assets, existingAll)");
  const ordinaryWrite = attach.indexOf("await item4UpdateRequestState(env, requestRecord.id,");
  assert.ok(guard >= 0 && atomicWrite > guard && ordinaryWrite > guard,
    "partial manifest must be rejected before either writer");
  assert.match(attach, /const updated = selectedPhotoCheckpoint\s*\? await selectedPhotoCheckpoint\.commit\(latest, assets, existingAll\)\s*: await item4UpdateRequestState/);
  assert.match(attach, /selectedPhotoCheckpoint && \([^\n]*approvedStoryboard/);
});

test("scene handoff checks exact IDs rather than just asset count", () => {
  assert.match(ensure, /const matchesStoryboard = \(record\) =>/);
  assert.match(ensure, /item4AssetManifest\(record\)/);
  assert.match(ensure, /actual\.length === ids\.length/);
  assert.match(ensure, /actual\.every\(\(id, index\) => id === ids\[index\]\)/);
  assert.match(ensure, /await airtableFetch\(env, PRODUCTION_REQUEST_TABLE, requestRecord\.id\)/);
  assert.match(ensure, /for \(let attempt = 0; attempt < 2; attempt\+\+\)/);
  assert.match(ensure, /if \(matchesStoryboard\(current\)\) \{\s*confirmed = current;/);
});

test("confirmed storyboard handoff syncs Idea matched-media links in scene order", () => {
  assert.match(ensure, /Studio_Matched_Media_Assets: ids/);
  assert.match(ensure, /mergeIdeaProductionNotes\(ideaNotes, undefined, ids\)/);
  assert.match(ensure, /story-first idea matched-media sync deferred/);
  assert.ok(
    ensure.indexOf("Studio_Matched_Media_Assets: ids") >
      ensure.indexOf("const updated = await item4UpdateRequestState"),
    "Idea matched-media sync must follow Production confirmation",
  );
});

test("story-first preserves ordered scene voiceover, time and selected asset ID", () => {
  assert.match(ensure, /time:row\.time, voiceover:row\.voiceover, visual:row\.visual, media:row\.media/);
  assert.match(ensure, /asset_id:row\.assigned_asset_id/);
  assert.match(ensure, /Script_Mode: "Force exact", Requested_Script: script/);
  assert.ok(ensure.indexOf("const updated = await item4UpdateRequestState") > ensure.indexOf("if (!confirmed)"), "creative directives must be committed after asset validation");
});

test("seven-scene editorial metadata survives the handoff into the Production draft", () => {
  for (const key of ["scene_label","on_screen_text","on_screen_text_instagram",
    "voiceover_instagram","music_only_last_seconds"]) {
    assert.ok(ensure.includes(key+":row."+key) ||
      ensure.includes(key+":Number(row."+key), "Producer handoff omitted "+key);
  }
});

test("explicitly approved storyboard media uses a guarded classification exception", () => {
  const policy = readFileSync(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  assert.match(policy, /approvedStoryboard = false/);
  assert.match(policy, /if \(approvedStoryboard\)/);
  assert.match(policy, /has uncleared rights/);
  assert.match(policy, /requires third-party overlay review/);
  assert.match(policy, /is missing its Drive master/);
  assert.match(ensure, /approvedStoryboard: true/);
  assert.match(attach, /ideaLibraryRejectReason\(media, \{ allowVideo, approvedStoryboard \}\)/);
});

test("approved storyboard bypasses first-party watermark runner but retains third-party policy", () => {
  assert.match(attach, /const storyboardBrandingPending = approvedStoryboard/);
  assert.match(attach, /if \(!approvedStoryboard && !selectedPhotoOriginalReviewRelease\) \{\s*media = await ensureChicagoWatermarkedLibraryAsset/);
  assert.match(attach, /selectedPhotoCheckpoint\.ownerReviewedSource\(media,mediaId,appended\.length\+1\)/);
  assert.match(attach, /source_overlay_screen: "operator_release_original_not_rescanned"/);
  assert.match(attach, /branding_status: "chicagoshining_watermark_unverified"/);
  assert.match(attach, /branding_status: storyboardBrandingPending/);
  assert.match(attach, /branding_warning: storyboardBrandingPending/);
  assert.ok(attach.indexOf("ideaLibraryRejectReason(media, { allowVideo, approvedStoryboard })") <
    attach.indexOf("const storyboardBrandingPending"), "third-party overlay preflight must precede watermark warning");
  assert.match(attach, /if \(requireAll &&/);
});

test("production handoff explicitly imports its media eligibility validator", () => {
  const importEnd = handoff.indexOf('from "./worker-functions-01.mjs";');
  assert.ok(importEnd > 0, "production worker must import its shared policy functions");
  const importStart = handoff.lastIndexOf("import {", importEnd);
  const importNames = handoff.slice(importStart, importEnd);
  assert.ok(importNames.split(",").some(name => name.trim() === "ideaLibraryRejectReason"),
    "story-first preflight must not reference an undefined validator");
  const policy = readFileSync(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  assert.ok(policy.includes("export function ideaLibraryRejectReason("));
});

test("approved storyboard soft exclusions keep Low Quality and Watermarked/Branded selectable", () => {
  const policy = readFileSync(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  const start = policy.indexOf("export function ideaLibraryRejectReason(");
  const end = policy.indexOf("/*__STUDIO_WORKER_END:ideaLibraryRejectReason__*/", start);
  const body = policy.slice(start, end);
  assert.match(body, /softStoryboardExclusions/);
  assert.match(body, /"low quality"/);
  assert.match(body, /"watermarked\/branded"/);
  assert.match(body, /hardExclusions/);
  assert.ok(body.includes("/QA-ASSET-THIRD-PARTY-OVERLAY:\\s*(?:REVIEW|Review required)/i"),
    "third-party overlay regex must use a real whitespace escape");
  assert.ok(body.includes("/__\\d+x\\d+__/i") && body.includes("/fill-crop-v\\d+/i"),
    "derived-asset regexes must use real digit escapes");
  assert.ok(!body.includes("/QA-ASSET-THIRD-PARTY-OVERLAY:\\\\s"),
    "double-escaped overlay regex must not return");
});

test("getOrCreate returns verified storyboard asset IDs after successful handoff", () => {
  const start = handoff.indexOf("export async function getOrCreateProductionRequestForIdea(");
  const end = handoff.indexOf("/*__STUDIO_WORKER_END:getOrCreateProductionRequestForIdea__*/", start);
  const body = handoff.slice(start, end);
  assert.match(body, /storyboard_verified: true/);
  assert.match(body, /storyboard_asset_ids: approvedStory\.ids/);
  assert.match(body, /storyboard_asset_count: approvedStory\.ids\.length/);
});

test("both original AI-video registration paths assign a Production-compatible video role", () => {
  const recovery = readFileSync(new URL("./story-first-video-recovery-route.mjs", import.meta.url), "utf8");
  const acceptSource = readFileSync(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
  const acceptStart = acceptSource.indexOf('if (videoAction === "decline" || videoAction === "accept")');
  const acceptEnd = acceptSource.indexOf('if (action.startsWith("preview/"))', acceptStart);
  assert.ok(acceptStart > 0 && acceptEnd > acceptStart, "original AI video acceptance route missing");
  const accept = acceptSource.slice(acceptStart, acceptEnd);
  for (const [name, source] of [["recovery",recovery],["normal acceptance",accept]]) {
    assert.match(source, /Asset_Role:\s*"Raw Footage"/, name + " must register production-eligible original MP4");
    assert.match(source, /Capture_Source:\s*"AI Generated"/, name + " must preserve synthetic provenance");
    assert.match(source, /Raw_Source_Eligibility:\s*"Not Applicable"/, name + " must preserve source classification");
    assert.match(source, /Rights_Status:\s*"Licensed"/, name + " must preserve licensed-rights gate");
  }
});
