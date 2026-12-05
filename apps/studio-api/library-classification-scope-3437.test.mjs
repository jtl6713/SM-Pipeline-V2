import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { listSupabaseAssetLibraryRecords } from "./supabase-pipeline-reads.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
test("classification requires explicit authorized profile and scope", () => {
  const text = read("./worker-functions-03.mjs");
  const start = text.indexOf("export async function classifyAllLibraryAssets(");
  const end = text.indexOf("/*__STUDIO_WORKER_END:classifyAllLibraryAssets__*/", start);
  const fn = text.slice(start, end);
  assert.match(fn, /\["search", "profile"\]\.includes\(scope\)/);
  assert.match(fn, /resolveWorkingContentProfile\(env, authorization, profileId\)/);
  assert.match(fn, /selection\?\.confirm_all !== true/);
  assert.match(fn, /classificationPending: true/);
  assert.match(fn, /owner\[0\] === profileId/);
  assert.match(fn, /!f\(row, "Do_Not_Use"\)/);
  assert.match(fn, /\["Needs Classification", "Classification Error"\]\.includes\(status\)/);
});
test("UI sends distinct scope, profile, and search filters without optimistic global card stamp", () => {
  const ui = read("../studio-web/assets/app-item4-1008.js");
  const html = read("../studio-web/index.html");
  const start = ui.indexOf('async function classifyAllLibraryAssets(scope = "profile")');
  const end = ui.indexOf("function bindLibraryClassifyButtons", start);
  const fn = ui.slice(start, end);
  assert.match(html, /id="libraryClassifySearch"[^>]*>Classify search results/);
  assert.match(html, /id="libraryClassifyAll"[^>]*>Classify all in profile/);
  assert.match(fn, /scope, profile_id: profileId, confirm_all:/);
  assert.match(fn, /query, kind, added_from: addedFrom, added_to: addedTo/);
  assert.match(fn, /window\.confirm/);
  assert.doesNotMatch(fn, /markLibraryCardsClassifying/);
});
test("canonical pending-only list refuses unassigned profile", async () => {
  await assert.rejects(listSupabaseAssetLibraryRecords({}, { classificationPending: true }), /Classification requires a profile/);
});
