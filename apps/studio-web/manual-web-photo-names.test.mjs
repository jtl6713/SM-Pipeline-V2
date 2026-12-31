import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = fs.readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url), "utf8");
const extract = (name) => {
  const start = source.indexOf("  function " + name + "(");
  assert.ok(start >= 0, name);
  const end = source.indexOf("\n  }", start);
  return source.slice(start, end + 4);
};
const context = vm.createContext({ ideaWebPhotos: { names: new Map() } });
const oneLine = name => source.match(new RegExp("  function " + name + "\\([^\\n]+"))[0];
vm.runInContext([
  extract("ideaLinkId"), extract("ideaIdFromRequest"), extract("ideaIsPromoted"),
  extract("ideaHasProductionRequest"), oneLine("selectedVoOwnsSelection"),
  oneLine("candidateMediaUiAllowed"), extract("ideaWebPhotoMode"),
  extract("ideaWebPhotoName"), extract("verifiedManualWebPhotoDraft"),
].join("\n"), context);
const idea = { id: "recIdea", production_mode: "manual", production_source: "idea",
  production_request_links: ["recDraft"], content_profile_links: ["recProfile"] };
// The full GET returns request identity/status; production mode belongs to the idea.
const draft = { id: "recDraft", idea_record_id: "recIdea", idea_candidate_links: ["recIdea"],
  status: "Draft", active: true, promoted_content_item_links: [] };

test("released manual Ideas use web alongside existing while automatic, held, ambiguous and promoted owners stay fenced", () => {
  assert.equal(context.ideaWebPhotoMode(idea), "draft");
  assert.equal(context.ideaWebPhotoMode({ ...idea, is_on_hold: true }), "");
  assert.equal(context.ideaWebPhotoMode({ ...idea, production_mode: "automatic" }), "");
  assert.equal(context.ideaWebPhotoMode({ ...idea, production_request_links: ["recDraft", "recOther"] }), "");
  assert.equal(context.ideaWebPhotoMode({ ...idea, promoted_content_record_id: "recContent" }), "");
  assert.equal(context.ideaWebPhotoMode({ ...idea, selected_vo_pending: {status: "queued"} }), "");
  assert.equal(context.ideaWebPhotoMode({ id: "recIdea", candidate_media_editable: true }), "candidate");
});

test("exact Draft ownership is required before any import to its masters", () => {
  assert.equal(context.verifiedManualWebPhotoDraft(idea, draft), true);
  for (const change of [{ id: "recOther" }, { idea_record_id: "recOther" }, { status: "Ready" }, { active: false }, { idea_candidate_links: ["recIdea", "recOther"] }, { promoted_content_item_links: ["recContent"] }])
    assert.equal(context.verifiedManualWebPhotoDraft(idea, { ...draft, ...change }), false);
});

test("each photo can carry its own edited name independent of source title", () => {
  const photo = { key: "a", title: "Original", suggested_asset_name: "Suggested" };
  assert.equal(context.ideaWebPhotoName(photo), "Suggested");
  context.ideaWebPhotos.names.set("a", "Operator title 7");
  assert.equal(context.ideaWebPhotoName(photo), "Operator title 7");
  assert.equal(context.ideaWebPhotoName({ key: "b", title: "Other" }), "Other");
  assert.match(source, /asset_name: ideaWebPhotoName\(photo\)\.trim\(\)/);
});
