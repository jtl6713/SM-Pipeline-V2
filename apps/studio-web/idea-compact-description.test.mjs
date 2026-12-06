import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app = readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url), "utf8");
const css = readFileSync(new URL("./assets/idea-inline-watch.css", import.meta.url), "utf8");
const start = app.indexOf("  const expandedIdeaDetails = new Set();");
const end = app.indexOf("  function upsertIdeaInCache(", start);
const bindStart = app.indexOf("  function bindIdeaRowButtons(scope)");
const bindEnd = app.indexOf("  function renderIdeaSection(", bindStart);
assert.ok(start >= 0 && end > start && bindStart >= 0 && bindEnd > bindStart);
function fixture() {
  const escapeHtml = s => String(s ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const context = vm.createContext({escapeHtml, value: (s, f="—") => escapeHtml(s || f), dateValue: () => "Dec 5", ideaShowPromoteAction: () => true, candidateMediaUiAllowed: () => true, ideaIsPromoted: () => false, ideaDraftNeedsTimeline: () => false, ideaTimelineRowButtonLabel: () => "Create VO timeline", ideaInlineDeleteAllowed: () => true, ideaRowDeletesInFlight: new Set(), ideaInlineModeHtml: () => "Mode", ideaInlineModeAllowed: () => false, badge: s => s, ideaStatusLabel: () => "Ready to produce", ideaStructureLabel: () => "AI / default", ideaProductionLabel: () => "VO / Music", join: () => "Platforms", ideaInlineWatchHtml: () => "Listen for photos: On · 3 matching photos"});
  vm.runInContext(app.slice(start,end) + app.slice(bindStart,bindEnd), context);
  return context;
}
test("long idea defaults closed, exposes only a 100-character preview, and retains full escaped details", () => {
  const c = fixture();
  const summary = "a".repeat(100) + "<script>long detail</script>";
  const html = c.ideaRowHtml({id:"geneva", candidate_id:2523,title:"Geneva",summary,created_at:"2026-12-05",asset_readiness:"Needs new media",required_asset_checklist:["Historic storefront"]});
  assert.match(html, /<details class="idea-description-details" data-idea-details="geneva">/);
  assert.ok(html.includes("a".repeat(100) + "…</span>"));
  assert.match(html, /&lt;script&gt;long detail&lt;\/script&gt;/);
  assert.match(html, /Created Dec 5/);
  assert.match(html, /Historic storefront/);
  const after = html.split("</details>")[1];
  for (const text of ["Ready to produce","Manage","Listen for photos: On","3 matching photos","Find images now","Delete","Promote","Add media / pre-production"]) assert.ok(after.includes(text), text);
});
test("native toggle persists only that idea across row refresh and supports collapse", () => {
  const c = fixture();
  const idea = {id:"one",summary:"x".repeat(101)};
  const other = {...idea,id:"two"};
  let toggle;
  const details = {dataset:{ideaDetails:"one"},open:true,isConnected:true,addEventListener:(name, fn)=>{assert.equal(name,"toggle");toggle=fn;}};
  c.bindIdeaRowButtons({querySelectorAll: selector => selector === "[data-idea-details]" ? [details] : []});
  toggle();
  assert.match(c.ideaDetailsHtml(idea,""), /data-idea-details="one" open>/);
  assert.match(c.ideaDetailsHtml(other,""), /data-idea-details="two">/);
  details.open=false;toggle();
  assert.match(c.ideaDetailsHtml(idea,""), /data-idea-details="one">/);
});
test("short and absent descriptions do not create misleading expansion controls", () => {
  const c = fixture();
  assert.equal(c.ideaDetailsHtml({id:"empty"},""),"");
  assert.doesNotMatch(c.ideaDetailsHtml({id:"short",summary:"Brief & clear"},""), /<details|…/);
  assert.match(c.ideaDetailsHtml({id:"short",summary:"Brief & clear",created_at:"2026-12-05"},""), /<details/);
  assert.match(css, /\.idea-description-details:not\(\[open\]\) \.idea-description-less/);
  assert.match(css, /\.idea-description-details\[open\] \.idea-description-preview/);
  assert.match(css, /summary:focus-visible/);
});
