import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describeRestrictedIdeaAsset } from "./idea-library-restriction-display.mjs";

test("Geneva QA restriction evidence remains explicit without relaxing eligibility", () => {
  const review = describeRestrictedIdeaAsset({Do_Not_Use:true, Raw_Source_Eligibility:"Ineligible", Exclusion_Reasons:["Other"], Potential_Match_Notes:"QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW [none]"});
  assert.ok(review.includes("Do Not Use"));
  assert.ok(review.includes("Visual QA review required"));
  const watermark = describeRestrictedIdeaAsset({Do_Not_Use:true, Raw_Source_Eligibility:"Ineligible", Exclusion_Reasons:["Watermarked/Branded"], Potential_Match_Notes:"QA-ASSET-THIRD-PARTY-OVERLAY: BLOCKED [watermark]"});
  assert.ok(watermark.includes("Third-party overlay blocked"));
  assert.ok(watermark.includes("Watermarked/Branded"));
});
test("Conflicting classification flags are surfaced rather than silently overridden", () => {
  for (const reasons of [["Wrong Subject","Low Quality"],["Wrong Subject","Burned-in Text/Captions"]]) {
    const result = describeRestrictedIdeaAsset({Raw_Source_Eligibility:"Eligible",Exclusion_Reasons:reasons,Potential_Match_Notes:"QA-ASSET-THIRD-PARTY-OVERLAY: CLEAN"});
    assert.ok(result.includes("Classification flags conflict; review required"));
    // The owner removed the Low Quality label, so it is never shown as a restriction.
    for (const reason of reasons) assert.equal(result.includes(reason), reason !== "Low Quality");
  }
});
test("Low Quality alone is not a restriction", () => {
  const result = describeRestrictedIdeaAsset({Raw_Source_Eligibility:"Eligible",Exclusion_Reasons:["Low Quality"]});
  assert.deepEqual(result, ["Not eligible under current library selection rules"]);
});
test("Restricted candidate results are isolated from selection and automatic suggestions", () => {
  const worker = readFileSync(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  const route = worker.slice(worker.indexOf("export async function getIdeaLibrarySuggestions("), worker.indexOf("/*__STUDIO_WORKER_END:getIdeaLibrarySuggestions__*/"));
  assert.ok(route.includes('candidateOnly && firstLinkedRecordId(f(record, "Content_Profile")) !== profileId'));
  assert.ok(route.includes("if (!eligible) {"));
  assert.ok(route.includes("if (candidateOnly && operatorSearch &&"));
  assert.ok(route.includes("restricted.push({ name:"));
  assert.ok(route.includes("restricted_count: restricted.length"));
  assert.ok(route.includes("suggested: operatorSearch ? []"));
  assert.ok(route.indexOf("restricted.push") < route.indexOf("ranked.push"));
  const web = readFileSync(new URL("../studio-web/assets/app-item4-1008.js", import.meta.url), "utf8");
  assert.ok(!web.includes("Restricted matches — unavailable for selection"));
  assert.ok(web.includes("title.textContent=item.name"));
  assert.ok(web.includes("ideaLibraryPickerItems = quoted.items;"));
  assert.ok(web.includes("ideaLibraryRestrictionPack = null; // Restricted media"));
  assert.ok(web.includes("if (!ideaLibraryPickerItems.length)"));
});


test("typed candidate search preserves exclusion evidence but does not render restricted records in Ideas", () => {
  const worker = readFileSync(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  assert.ok(worker.includes("includeActiveHeld: candidateOnly && operatorSearch"));
  assert.ok(worker.includes("includeActiveHeld: canonicalOnly && includeActiveHeld"));
  const reads = readFileSync(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");
  assert.ok(reads.includes('includeActiveHeld ? "active=eq.true"'));
  assert.ok(reads.includes("Restricted media search requires an exact scoped profile"));
  const web = readFileSync(new URL("../studio-web/assets/app-item4-1008.js", import.meta.url), "utf8");
  assert.doesNotMatch(web, /Restricted matches — unavailable for selection/);
  assert.match(web, /\/api\/operations\/media-eligibility/);
});
