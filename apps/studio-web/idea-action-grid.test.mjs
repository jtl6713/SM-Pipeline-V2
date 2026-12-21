import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
const css=readFileSync(new URL("./assets/idea-inline-watch.css",import.meta.url),"utf8");
const mode=app.slice(app.indexOf("  function ideaInlineModeHtml("),app.indexOf("  async function changeIdeaModeFromRow("));
const row=app.slice(app.indexOf("  function ideaRowHtml("),app.indexOf("  function upsertIdeaInCache("));
test("mode is in Status, not in the actions card; suppress redundant hold badge only when selector exists",()=>{
 assert.match(row,/<td class="idea-row-status">\$\{ideaInlineModeHtml\(r\)\}/);
 assert.match(row,/r\.is_on_hold && ideaInlineModeAllowed\(r\) \? ""/);
 assert.match(row,/idea-lifecycle-status.*badge\(ideaStatusLabel\(r\)\)/);
 const actions=row.slice(row.indexOf('class="idea-action-grid"')>=0?row.indexOf('class="idea-action-grid"'):row.indexOf("idea-row-action-stack idea-action-grid"));
 assert.doesNotMatch(actions,/ideaInlineModeHtml/);
 assert.match(actions,/Manage.*findImages.*more/);
 assert.match(row,/const secondary = deleteAction\+promote\+timeline/);
 assert.match(row,/idea-more-actions.*More actions/);
 assert.match(row,/ideaInlineWatchHtml\(r,\{showProgress:false,compact:true\}\)/);
});
test("mode controls preserve eligibility, selected value and lifecycle hold note",()=>{
 const c=vm.createContext({ideaInlineModeAllowed:()=>true,ideaModeInFlight:new Set(),escapeHtml:String});
 vm.runInContext(mode,c);
 const idea={id:"abc",production_mode:"manual",production_mode_manual_eligible:true,production_mode_auto_eligible:false,is_on_hold:true};
 const h=c.ideaInlineModeHtml(idea);
 assert.match(h,/value="manual"[^>]* checked/);
 assert.match(h,/value="automatic"[^>]* disabled/);
 assert.match(h,/Auto unavailable: release lifecycle hold in Manage/);
 assert.match(h,/idea-mode-segments/);
 c.ideaModeInFlight.add("abc");
 assert.match(c.ideaInlineModeHtml(idea),/Saving…/);
});
test("compact action strip has responsive tap targets and visible selection",()=>{
 assert.match(css,/idea-row-action-stack\.idea-action-grid\{display:flex;flex-wrap:wrap/);
 assert.match(css,/idea-more-actions > summary.*width:44px;height:44px/);
 assert.match(css,/input\[value=manual\]:checked/);
 assert.match(css,/input\[value=automatic\]:checked/);
 assert.match(css,/input:focus-visible/);
 assert.match(css,/min-height:44px/);
});

test("slider distinguishes saved mode from effective legacy hold and blocked Auto",()=>{
 const c=vm.createContext({ideaInlineModeAllowed:()=>true,ideaModeInFlight:new Set(),escapeHtml:String});
 vm.runInContext(mode,c);
 const base={id:"abc",production_mode_manual_eligible:true,production_mode_auto_eligible:true};
 let h=c.ideaInlineModeHtml({...base,production_mode:"automatic"});
 assert.match(h,/data-mode="automatic"/);assert.match(h,/value="automatic"[^>]* checked/);
 assert.doesNotMatch(h,/value="automatic"[^>]* disabled/);
 h=c.ideaInlineModeHtml({...base,production_mode:null,is_on_hold:true,asset_readiness:"Needs new media",production_mode_auto_eligible:false});
 assert.match(h,/data-mode="manual"/);assert.doesNotMatch(h,/value="manual"[^>]* checked/);
 assert.match(h,/Auto unavailable: release lifecycle hold in Manage/);assert.doesNotMatch(h,/Auto unavailable: new media required/);assert.match(h,/No production mode saved/);
 assert.match(h,/value="automatic"[^>]* disabled/);
 h=c.ideaInlineModeHtml({...base,production_mode:null});
 assert.match(h,/data-mode="unset"/);
 assert.match(css,/data-mode=automatic.*translateX\(100%\)/);
});

test("historical media readiness is not a mode denial and saved automatic remains truthful",()=>{
 const c=vm.createContext({ideaInlineModeAllowed:()=>true,ideaModeInFlight:new Set(),escapeHtml:String});
 vm.runInContext(mode,c);
 const base={id:"abc",production_mode:"automatic",production_mode_manual_eligible:true,
   production_mode_auto_eligible:true,asset_readiness:"Needs new media",candidate_media_requires_new:true};
 let h=c.ideaInlineModeHtml(base);
 assert.match(h,/value="automatic"[^>]* checked/);
 assert.doesNotMatch(h,/value="automatic"[^>]* disabled|Auto unavailable: new media required/);
 h=c.ideaInlineModeHtml({...base,production_mode_auto_eligible:false});
 assert.match(h,/value="automatic"[^>]* checked[^>]* disabled/);
 assert.match(h,/Automatic Production saved; mode change unavailable/);
 assert.doesNotMatch(h,/Auto unavailable: new media required/);
 h=c.ideaInlineModeHtml({...base,production_mode_auto_eligible:false,is_on_hold:true});
 assert.match(h,/value="automatic"[^>]* checked[^>]* disabled/);
 assert.match(h,/release lifecycle hold in Manage/);
 assert.match(h,/Lifecycle hold still blocks production/);
 c.ideaInlineModeAllowed=()=>false;
 h=c.ideaInlineModeHtml(base);
 assert.match(h,/Automatic Production saved/);
 assert.doesNotMatch(h,/type="radio"/);
});
