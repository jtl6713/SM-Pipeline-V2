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
  const context = vm.createContext({escapeHtml, value: (s, f="—") => escapeHtml(s || f), dateValue: () => "Dec 5", ideaShowPromoteAction: () => true, candidateMediaUiAllowed: () => true, ideaIsPromoted: () => false, ideaHasProductionRequest: i => Boolean(i?.production_request_id || i?.production_request_links?.length), ideaDraftNeedsTimeline: () => false, ideaTimelineRowButtonLabel: () => "Create VO timeline", ideaInlineDeleteAllowed: () => true, ideaRowDeletesInFlight: new Set(), ideaInlineModeHtml: () => "Mode", ideaInlineModeAllowed: () => false, badge: s => s, ideaStatusLabel: () => "Ready to produce", ideaStructureLabel: () => "AI / default", ideaProductionLabel: () => "VO / Music", join: () => "Platforms", ideaInlineWatchHtml: () => "Listen for photos: On · 3 matching photos"});
  const photoStart=app.indexOf("  function ideaPhotoRequirement("),photoEnd=app.indexOf("  function ideaInlineWatchHtml(",photoStart);
  const progress=app.slice(app.indexOf("  function ideaAutomaticProgressText("),app.indexOf("  function updateIdeaDrawer("));
  vm.runInContext(progress+app.slice(photoStart,photoEnd)+app.slice(start,end) + app.slice(bindStart,bindEnd), context);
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
  for (const text of ["Ready to produce","Manage","Find media","Delete","Promote","Add media / pre-production"]) assert.ok(after.includes(text), text);
  assert.match(html.split("</details>")[0],/Listen for photos: On · 3 matching photos/);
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

test("Ideas rows show exactly three columns; populated type and platforms appear only in details", () => {
  const c = fixture();
  const html = c.ideaRowHtml({id:"one",title:"Geneva",content_type:"Carousel",platforms:["Instagram","<Facebook>"],include_voiceover:"Yes"});
  assert.equal((html.match(/<td(?:\s|>)/g)||[]).length,3);
  assert.match(html,/Content type: Carousel/);
  assert.match(html,/Platforms: Instagram, &lt;Facebook&gt;/);
  const after = html.split("</details>")[1];
  assert.doesNotMatch(after,/Carousel|Facebook|AI \/ default|VO \/ Music/);
  assert.match(after,/Manage/);
  assert.doesNotMatch(c.ideaDetailsHtml({id:"empty",title:"Empty",platforms:[]},""),/Content type:|Platforms:/);
});
test("Idea section headers and empty rows match three columns; production fields remain in Manage", () => {
  const a=app.indexOf("  function renderIdeaSection("),b=app.indexOf("  function renderIdeasTable(",a);
  const ctx=vm.createContext({escapeHtml:String,ideaRowHtml:()=>"<tr><td>Idea</td><td>Status</td><td>Actions</td></tr>",ideaSortHeader:(k,v)=>"<th>"+v+"</th>"});
  vm.runInContext(app.slice(a,b),ctx);
  const html=ctx.renderIdeaSection({key:"current",title:"Current ideas",records:[],open:true,meta:"0 ideas"});
  assert.equal((html.match(/<th(?:\s|>)/g)||[]).length,3);
  assert.match(html,/colspan="3"/);
  assert.match(html,/<th scope="col">Actions<\/th>/);
  assert.doesNotMatch(html,/<th>(Type|Platforms|Structure|Production)<\/th>/);
  assert.match(app,/\["Voiceover", idea\?\.include_voiceover\]/);
  assert.match(app,/\["Music", idea\?\.include_background_music\]/);
  assert.match(app,/\["Thumbnail", idea\?\.include_thumbnail\]/);
  assert.match(css,/\.idea-col-title\{width:46%\}/);
  assert.doesNotMatch(css,/nth-child\([3-6]\)::before\{content:"(Type|Platforms|Structure|Production)"/);
});
