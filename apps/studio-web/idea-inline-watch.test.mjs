import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const app=readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
const start=app.indexOf("  const ideaRowWatchInFlight = new Set();");
const end=app.indexOf("  function ideaRowHtml(",start);
assert.ok(start>=0&&end>start);
const source=app.slice(start,end);
function fixture({reply,eligible=true,held=true,profile="recChicago"}={}) {
  let idea={id:"recIdea",candidate_photo_watch_eligible:eligible,candidate_media_editable:true,
    content_profile_links:[profile],library_asset_kinds:Object.fromEntries(Array.from({length:10},(_,i)=>["rec"+i,"photo"])),candidate_media_watch:{enabled:false},is_on_hold:held,production_mode:held?"manual":"automatic"};
  const calls=[],messages=[],rows=[];
  const ctx={candidateMediaBusy:false,activeIdea:null,selectedProfileId:profile,
    candidateMediaUiAllowed:i=>i?.candidate_media_editable===true,
    ideaFromCache:id=>id===idea.id?idea:null,escapeHtml:String,dateValue:String,
    refreshIdeaListRow:r=>{idea=r;rows.push(r);},updateIdeaDrawer:()=>{},
    setIdeasAutonomousMessage:(m,k)=>messages.push({m,k}),
    api:async(path,opts)=>{const body=JSON.parse(opts.body);calls.push({path,method:opts.method,retries:opts.retries,body});return reply?reply(body,ctx,idea):{candidate_media_only:true,record:{...idea,candidate_media_watch:{enabled:body.candidate_media_watch}}};}};
  Object.assign(ctx,{ordinaryEditorGuardActive:true,
    ideaIsPromoted:idea=>idea?.status==="Promoted"||Boolean(idea?.promoted_content_record_id||idea?.content_item_links?.length),
    ideaHasProductionRequest:idea=>Boolean(idea?.production_request_id||idea?.production_request_links?.length)});
  const candidateStart=app.indexOf("  function automaticSelectedVoCandidate(");
  const candidateEnd=app.indexOf("  // The API maps this field",candidateStart);
  assert.ok(candidateStart>=0&&candidateEnd>candidateStart);
  const progress=app.slice(app.indexOf("  function ideaAutomaticProgressText("),app.indexOf("  function updateIdeaDrawer("));
  vm.createContext(ctx);vm.runInContext(source+app.slice(candidateStart,candidateEnd)+progress,ctx);
  return {ctx,calls,messages,rows,button:{disabled:false,textContent:"Listen for photos: Off"},get idea(){return idea;}};
}
for(const profile of ["recChicago","recLA","recMiami","recNYC"]) for(const held of [true,false]) test(profile+" held="+held+" inline scoped toggle",async()=>{
  const f=fixture({profile,held});
  assert.match(f.ctx.ideaInlineWatchHtml(f.idea),/aria-checked="false"/);
  await f.ctx.toggleIdeaWatchFromRow("recIdea",f.button);
  assert.deepEqual(f.calls,[{path:"/api/ideas/recIdea",method:"PATCH",retries:0,body:{content_profile_id:profile,candidate_media_watch:true}}]);
  assert.equal(f.idea.is_on_hold,held);
  assert.equal(f.idea.candidate_media_watch.enabled,true);
  assert.match(f.ctx.ideaInlineWatchHtml(f.idea),/aria-checked="true"/);
  await f.ctx.toggleIdeaWatchFromRow("recIdea",f.button);
  assert.equal(f.idea.candidate_media_watch.enabled,false);
});
test("ineligible, malformed receipt and stale profile fail closed",async()=>{
  const a=fixture({eligible:false});assert.match(a.ctx.ideaInlineWatchHtml(a.idea),/0 assigned photos/);assert.doesNotMatch(a.ctx.ideaInlineWatchHtml(a.idea),/role="switch"/);await a.ctx.toggleIdeaWatchFromRow("recIdea",a.button);assert.equal(a.calls.length,0);
  const b=fixture({reply:()=>({candidate_media_only:true,record:{id:"recWrong"}})});await b.ctx.toggleIdeaWatchFromRow("recIdea",b.button);assert.equal(b.idea.candidate_media_watch.enabled,false);assert.equal(b.messages[0].k,"error-text");
  const c=fixture({reply:(body,ctx,idea)=>{ctx.selectedProfileId="recOther";return {candidate_media_only:true,record:{...idea,candidate_media_watch:{enabled:true}}};}});await c.ctx.toggleIdeaWatchFromRow("recIdea",c.button);assert.equal(c.rows.length,0);assert.equal(c.messages.length,0);
});
test("duplicate clicks issue one mutation",async()=>{
  let resolve;const f=fixture({reply:()=>new Promise(r=>{resolve=r;})});
  const pending=f.ctx.toggleIdeaWatchFromRow("recIdea",f.button);
  await f.ctx.toggleIdeaWatchFromRow("recIdea",{disabled:false});
  assert.equal(f.calls.length,1);
  resolve({candidate_media_only:true,record:{...f.idea,candidate_media_watch:{enabled:true}}});await pending;
});
test("assigned photos alone drive assigned count; discovery status is separate",()=>{
  const f=fixture();
  const idea={...f.idea,library_asset_ids:["rec1","rec2","rec2"],candidate_media_watch:{enabled:true,match_ids:["rec3","rec4","rec5"],last_scan_at:"2026-11-29",status:"matches"}};
  const html=f.ctx.ideaInlineWatchHtml(idea);
  assert.match(html,/2 assigned photos/);
  assert.doesNotMatch(html,/matching photos|3 assigned photos/);
  assert.match(html,/Scan overdue/);
  assert.match(html,/title="2026-11-29"/);
  const recent=new Date().toISOString();
  const fresh={...idea,candidate_media_watch:{...idea.candidate_media_watch,last_scan_at:recent}};
  assert.match(f.ctx.ideaInlineWatchHtml(fresh),/Suggestions available/);
  assert.match(f.ctx.ideaInlineWatchHtml({...fresh,candidate_media_watch:{...fresh.candidate_media_watch,status:"error"}}),/Last scan failed/);
  assert.match(f.ctx.ideaInlineWatchHtml({...fresh,candidate_media_watch:{...fresh.candidate_media_watch,last_scan_at:null}}),/Awaiting first scan/);
  assert.match(f.ctx.ideaInlineWatchHtml({...fresh,library_asset_ids:[]}),/0 assigned photos/);
  assert.match(f.ctx.ideaInlineWatchHtml({...idea,library_asset_ids:["rec1"]}),/1 assigned photo · minimum not set/);
  assert.match(f.ctx.ideaInlineWatchHtml({...idea,library_asset_ids:[],candidate_media_watch:{status:"error"}}),/0 assigned photos/);
});
test("queued selected photos suspend the listening switch and reject direct toggle",async()=>{
  const f=fixture({reply:(body,ctx,idea)=>({candidate_media_only:true,record:{...idea,library_asset_ids:["rec1","rec2"],selected_vo_pending:{status:"queued"},candidate_media_watch:{enabled:true}}})});
  await f.ctx.toggleIdeaWatchFromRow("recIdea",f.button);
  const html=f.ctx.ideaInlineWatchHtml(f.idea);
  assert.match(html,/2 assigned photos/);assert.match(html,/Photo listening suspended/);assert.doesNotMatch(html,/role="switch"/);
  await f.ctx.toggleIdeaWatchFromRow("recIdea",f.button);assert.equal(f.calls.length,1);
});

test("photo requirement appears inline from canonical acquisition count, independently of suggestions and slide defaults",()=>{
  const f=fixture();
  const idea={...f.idea,required_new_image_count:8,candidate_media_requires_new:true,carousel_slide_count:5,library_asset_ids:["rec1","rec2","rec3","rec3"],candidate_media_watch:{enabled:true,match_ids:["rec4","rec5","rec6","rec7","rec8"]}};
  assert.match(f.ctx.ideaInlineWatchHtml(idea),/3 assigned photos \/ 8 required · 5 more needed/);
  assert.match(f.ctx.ideaInlineWatchHtml({...idea,library_asset_ids:[]}),/0 assigned photos \/ 8 required · 8 more needed/);
  assert.match(f.ctx.ideaInlineWatchHtml({...idea,library_asset_ids:Array.from({length:8},(_,i)=>"rec"+i)}),/8 assigned photos \/ 8 required · minimum count met/);
  assert.match(f.ctx.ideaInlineWatchHtml({...idea,required_new_image_count:"8"}),/8 required/);
  assert.match(f.ctx.ideaInlineWatchHtml({...idea,required_new_image_count:null}),/3 assigned photos · minimum not set/);
  assert.match(f.ctx.ideaInlineWatchHtml({...idea,candidate_media_watch:{enabled:false}}),/8 required/);
});
test("photo ranges use the configured minimum, missing or invalid counts remain unknown",()=>{
  const f=fixture();
  const idea={...f.idea,content_type:"Carousel",carousel_slide_count_mode:"Target range",carousel_slide_count_min:3,carousel_slide_count_max:6,library_asset_ids:["rec1","rec2"]};
  assert.match(f.ctx.ideaInlineWatchHtml(idea),/2 assigned photos \/ minimum 3 \(target 3–6\) · 1 more needed/);
  assert.match(f.ctx.ideaInlineWatchHtml({...idea,carousel_slide_count_min:7}),/minimum not set/);
  assert.match(f.ctx.ideaInlineWatchHtml({...idea,carousel_slide_count_mode:"Exact",carousel_slide_count:4}),/4 required/);
  assert.match(f.ctx.ideaInlineWatchHtml({...idea,carousel_slide_count_min:null,carousel_slide_count_max:null}),/minimum not set/);
  assert.equal(f.ctx.ideaPhotoRequirement({content_type:"Longform Video",carousel_slide_count:5}),null);
});
test("API map forwards acquisition count without inferring a default; Manage uses the same target",()=>{
  const worker=readFileSync(new URL("../studio-api/worker-functions-01.mjs",import.meta.url),"utf8");
  const map=worker.slice(worker.indexOf("export function mapIdea("),worker.indexOf("/*__STUDIO_WORKER_END:mapIdea__*/"));
  assert.match(map,/required_new_image_count: f\(record, "Required_New_Image_Count"\) \?\? null/);
  assert.match(app,/heading\.textContent \+= " · " \+ ideaPhotoProgressText\(idea\)/);
});

test("mixed selection counts photos and clips separately and never treats unknown types or suggestions as photos",()=>{
  const f=fixture();
  const idea={...f.idea,required_new_image_count:8,library_asset_ids:["rec1","rec2","rec3","rec3","rec4"],library_asset_kinds:{rec1:"photo",rec2:"photo",rec3:"clip",rec4:"clip",rec5:"photo"},candidate_media_watch:{enabled:true,match_ids:["rec5"]}};
  assert.match(f.ctx.ideaInlineWatchHtml(idea),/2 assigned photos \/ 8 required · 6 more needed · 2 clips/);
  const unknown={...idea,library_asset_kinds:{rec1:"photo",rec2:"photo",rec3:"clip"}};
  assert.match(f.ctx.ideaInlineWatchHtml(unknown),/photo count unverified/);
  assert.doesNotMatch(f.ctx.ideaInlineWatchHtml(unknown),/minimum count met|more needed/);
  assert.match(f.ctx.ideaInlineWatchHtml({...idea,library_asset_ids:["rec3","rec4"]}),/0 assigned photos \/ 8 required · 8 more needed · 2 clips/);
});


test("Ideas workflow labels distinguish mode, saved route, and accepted media without guessing from assigned clips",()=>{
  const f=fixture();
  const label=f.ctx.ideaWorkflowDescription;
  const base={production_mode:"automatic",production_source:"idea",content_type:"Vertical Short Video",candidate_media_editable:true};
  assert.match(label(base),/Automatic · Narrated photo video · Accepts: Stills only/);
  assert.match(label({...base,library_asset_ids:["recClip"],library_asset_kinds:{recClip:"clip"}}),/Saved clips require a clip-capable workflow/);
  assert.match(label({...base,production_mode:"manual",production_notes:"origin=ez-wizard; ez-input=photos-and-clips"}),/Manual · Photos \+ clips video · Accepts: Stills and video clips/);
  assert.match(label({...base,production_notes:"ez-input=video-clips"}),/Video clips only/);
  assert.match(label({...base,production_notes:"ez-input=mixed"}),/Existing \+ AI images · Accepts: Stills only/);
  assert.match(label({...base,production_source:"vibe_cut"}),/Vibe Cut · Accepts: Source video only/);
  assert.match(label({...base,production_source:"finished_video"}),/Finished video only/);
  assert.match(label({...base,production_source:"script_a_short"}),/Scene-specific media/);
  assert.match(label({...base,production_mode:null,production_request_id:"recDraft"}),/Mode not set · Workflow not set · Accepts: Not verified/);
  assert.match(label({...base,production_notes:"ez-input=video-clips; ez-input=multiple-photos"}),/Conflicting workflow markers · Accepts: Not verified/);
  assert.match(app,/\$\{ideaWorkflowMarkup\(r,\{watchMarkup\}\)\}/);
  assert.match(app,/workflow\.innerHTML = ideaWorkflowMarkup\(idea\)/);
  assert.match(readFileSync(new URL("./index.html",import.meta.url),"utf8"),/id="ideaWorkflowSummary"/);
});


test("live legacy Woodstock and Frankfort shape names the available narrated-photo route on the initial list and Manage",()=>{
  const f=fixture();
  const idea={production_mode:null,production_source:null,content_type:null,production_request_id:null,production_request_links:[],status:"Generated",candidate_media_editable:true,candidate_media_requires_new:true,required_new_image_count:8,photo_wait_status:"Not Needed",summary:"Acquire exactly eight new photographs. Create original narration, captions and storytelling later."};
  const label=f.ctx.ideaWorkflowDescription;
  for(const count of [5,7,8]) {
    const ids=Array.from({length:count},(_,i)=>"rec"+String(i).padStart(14,"0"));
    const record={...idea,library_asset_ids:ids,library_asset_kinds:Object.fromEntries(ids.map(id=>[id,"photo"]))};
    assert.equal(f.ctx.automaticSelectedVoCandidate(record),true);
    assert.equal(label(record),"Available workflow: Automatic narrated photo video · Stills only");
  }
  assert.match(label({...idea,library_asset_ids:["recClip"],library_asset_kinds:{recClip:"clip"}}),/Saved clips require a clip-capable workflow/);
  assert.match(label({...idea,summary:"Acquire photos"}),/^Photo acquisition planned/);
  assert.match(label({...idea,is_on_hold:true}),/On hold/);
  assert.match(label({...idea,production_mode:"manual",production_source:"idea"}),/Manual Production; workflow not selected/);
  assert.match(label({...idea,production_notes:"ez-input=photos-and-clips"}),/Accepts: Stills and video clips/);
  assert.match(label({...idea,required_new_image_count:null}),/Accepts: Not verified/);
  assert.match(label({...idea,production_request_id:"recDraft"}),/Accepts: Not verified/);
  assert.doesNotMatch(label({...idea,production_request_links:["recDraft"]}),/Available workflow/);
  assert.doesNotMatch(label({...idea,candidate_media_editable:false}),/Available workflow/);
  f.ctx.ordinaryEditorGuardActive=false;
  assert.doesNotMatch(label(idea),/Available workflow/);
  const list=app.slice(app.indexOf("  async function loadIdeasOnce("),app.indexOf("  function productionPageActive()"));
  assert.ok(list.indexOf("ordinaryEditorGuardActive=caps?.ok===true")>=0);
  assert.ok(list.indexOf("ordinaryEditorGuardActive=caps?.ok===true")<list.indexOf("renderIdeasTable(target, records)"));
});


test("acquisition cards and Manage show truthful photo readiness and never offer generic promotion when short",()=>{
  const f=fixture();
  const begin=app.indexOf("  function ideaStatusLabel("),end=app.indexOf("  function ideaIsPromoted(",begin);
  const promoteBegin=app.indexOf("  function ideaCanPromote("),promoteEnd=app.indexOf("  function ideaIsVibeVideo(",promoteBegin);
  const readyBegin=app.indexOf("  function syncIdeaPhotosReadyStatus("),readyEnd=app.indexOf("  function updateIdeaDrawer(",readyBegin);
  const rowBegin=app.indexOf("  function ideaRowHtml("),rowEnd=app.indexOf("  function upsertIdeaInCache(",rowBegin);
  const controls=new Map();
  Object.assign(f.ctx,{$:id=>{if(!controls.has(id))controls.set(id,{});return controls.get(id);},
    ideaCanModify:()=>true,ideaInlineModeAllowed:()=>false,ideaInlineModeHtml:()=>"",ideaInlineDeleteAllowed:()=>true,
    ideaRowDeletesInFlight:new Set(),ideaDraftNeedsTimeline:()=>false,ideaTimelineRowButtonLabel:()=>"Create VO timeline",
    badge:String,value:String});
  vm.runInContext(app.slice(begin,end)+app.slice(promoteBegin,promoteEnd)+app.slice(readyBegin,readyEnd)+app.slice(rowBegin,rowEnd),f.ctx);
  const base={id:"recIdea",title:"Woodstock",candidate_id:2524,status:"Generated",candidate_media_requires_new:true,candidate_media_editable:true,
    required_new_image_count:8,photo_wait_status:"Not Needed",summary:"Create original narration.",asset_readiness:"Needs new media"};
  function withCount(n){const ids=Array.from({length:n},(_,i)=>"rec"+String(i).padStart(14,"0"));return {...base,library_asset_ids:ids,library_asset_kinds:Object.fromEntries(ids.map(id=>[id,"photo"]))};}
  for(const n of [0,3,7]){
    const idea=withCount(n);
    assert.equal(f.ctx.ideaStatusLabel(idea),"Acquiring photos");
    assert.equal(f.ctx.ideaShowPromoteAction(idea),false);
    const row=f.ctx.ideaRowHtml(idea);
    assert.match(row,/Acquiring photos/);assert.doesNotMatch(row,/Ready to produce|data-idea-action="promote"|data-idea-timeline=/);
    assert.match(row,/data-idea-id="recIdea">Add media \/ pre-production/);
    assert.equal(f.ctx.syncIdeaPhotosReadyStatus(idea,true),false);
    assert.equal(f.ctx.$("promoteIdeaButton").hidden,true);
  }
  const full=withCount(8);
  assert.equal(f.ctx.ideaStatusLabel(full),"Photo requirement met");
  assert.match(f.ctx.ideaRowHtml(full),/Review media \/ prepare video/);
  assert.equal(f.ctx.syncIdeaPhotosReadyStatus(full,true),true);
  assert.equal(f.ctx.$("ideaPhotosReadyStatus").textContent,"Photo requirement met");
  assert.equal(f.ctx.ideaShowPromoteAction(full),false);
  const mixed={...full,library_asset_kinds:{...full.library_asset_kinds,[full.library_asset_ids[0]]:"clip"}};
  assert.equal(f.ctx.ideaStatusLabel(mixed),"Acquiring photos");
  assert.equal(f.ctx.ideaStatusLabel({...full,library_asset_kinds:{}}),"Photo requirement unverified");
  assert.equal(f.ctx.ideaStatusLabel({...full,is_on_hold:true}),"On Hold");
  assert.equal(f.ctx.ideaStatusLabel({...full,selected_vo_pending:{status:"queued"}}),"Queued for production");
  assert.equal(f.ctx.ideaShowPromoteAction({...full,production_mode:"manual"}),true);
  assert.equal(f.ctx.ideaStatusLabel({...base,candidate_media_requires_new:false}),"Ready to produce");
});


test("compact layout presents both media types, verified progress and warnings",()=>{
 const f=fixture(); const render=f.ctx.ideaWorkflowMarkup;
 const base={production_mode:"automatic",production_source:"idea",content_type:"Vertical Short Video",candidate_media_editable:true,required_new_image_count:8,library_asset_ids:["rec1","rec2","rec3"],library_asset_kinds:{rec1:"photo",rec2:"photo",rec3:"photo"}};
 const stills=render(base);
 assert.match(stills,/class="idea-workflow-name">Automatic · Narrated photo video<\/div>/);
 assert.match(stills,/data-media-capability="stills".*data-supported="true" aria-label="Stills: supported".*data-supported="false" aria-label="Clips: not supported"/);
 assert.match(stills,/class="idea-media-meter"[^>]*value="3" max="8"/);
 assert.match(stills,/5 more photos needed/);
 assert.match(render({...base,production_mode:"manual",production_notes:"ez-input=photos-and-clips"}),/data-media-capability="mixed".*aria-label="Stills: supported".*aria-label="Clips: supported"/);
 assert.match(render({...base,production_notes:"ez-input=video-clips"}),/data-media-capability="clips".*aria-label="Stills: not supported".*aria-label="Clips: supported"/);
 assert.match(render({...base,library_asset_kinds:{rec1:"photo",rec2:"photo",rec3:"clip"}}),/class="idea-workflow-warning">Saved clips require a clip-capable workflow/);
 assert.match(render({}),/data-media-capability="unknown".*data-media-icon="unknown".*Not verified/);
 assert.doesNotMatch(render({...base,library_asset_kinds:{}}),/<progress/);
 assert.match(render({...base,library_asset_kinds:{}}),/Saved media · confirming photo types/);
 assert.match(render({...base,library_asset_kinds:{}}),/3 assigned assets/);
 assert.doesNotMatch(render({...base,library_asset_kinds:{}}),/0 confirmed stills/);
 assert.match(render({...base,production_source:"finished_video"}),/Finished video only/);
 assert.doesNotMatch(render({...base,production_source:"finished_video"}),/aria-label="Clips: supported"/);
 assert.doesNotMatch(f.ctx.ideaInlineWatchHtml(base,{showProgress:false}),/assigned photos/);
 assert.match(f.ctx.ideaInlineWatchHtml({...f.idea,candidate_media_watch:{enabled:true}},{showProgress:false,compact:true}),/● Listening/);
});

test("autonomous library photo draft retains verified workflow after request handoff (Idea 2601)",()=>{
  const f=fixture(),label=f.ctx.ideaWorkflowDescription,render=f.ctx.ideaWorkflowMarkup;
  const ids=Array.from({length:10},(_,i)=>"rec"+String(i).padStart(14,"0"));
  const base={production_mode:"automatic",production_source:"idea",production_request_id:"recDraft",candidate_media_editable:false,content_type:"Vertical Short Video",include_voiceover:"Yes",production_notes:"origin=autonomous\nmedia_asset_ids="+ids.join(",")+"\ncited_trend=library",library_asset_ids:ids,library_asset_kinds:Object.fromEntries(ids.map(id=>[id,"photo"]))};
  assert.equal(label(base),"Automatic · Narrated photo video · Accepts: Stills only");
  assert.match(render(base),/aria-label="Stills: supported".*aria-label="Clips: not supported"/);
  assert.match(render(base),/10 confirmed stills/);
  assert.doesNotMatch(render(base),/<progress/);
  for(const override of [{production_mode:"manual"},{production_notes:""},{production_notes:"origin=autonomous"},{include_voiceover:"No"},{library_asset_kinds:{}},{library_asset_ids:[]},{library_asset_kinds:{...base.library_asset_kinds,[ids[0]]:"clip"}}]){
    assert.match(label({...base,...override}),/Accepts: Not verified/);
  }
  assert.match(label({...base,production_notes:base.production_notes+"\nez-input=photos-and-clips"}),/Stills and video clips/);
  assert.match(label({...base,production_source:"vibe_cut"}),/Source video only/);
  assert.match(label({...base,production_notes:base.production_notes+"\nez-input=video-clips\nez-input=multiple-photos"}),/Conflicting workflow markers/);
});

test("verified existing library plan renders complete selection without inventing a minimum",()=>{
  const f=fixture(),render=f.ctx.ideaMediaCollectionMarkup;
  const ids=Array.from({length:10},(_,i)=>"rec"+String(i).padStart(14,"0"));
  const base={production_mode:"automatic",production_source:"idea",production_request_id:"recDraft",library_asset_ids:ids,library_asset_kinds:Object.fromEntries(ids.map(id=>[id,"photo"])),library_media_receipt:{request_id:"recDraft",asset_ids:ids}};
  const html=render(base);
  assert.match(html,/>10 stills</);
  assert.match(html,/Media ready · Existing library media selected automatically/);
  assert.match(html,/aria-label="Existing library media selection complete" value="1" max="1"/);
  assert.doesNotMatch(html,/minimum not set|10 \/ 10/);
  assert.match(f.ctx.ideaPhotoProgressText(base),/10 assigned photos · Media ready/);
  for(const bad of [{library_media_receipt:null},{production_request_id:"recOther"},{library_media_receipt:{request_id:"recDraft",asset_ids:ids.slice(1)}},{library_asset_kinds:{}},{candidate_media_requires_new:true},{photo_wait_status:"Waiting"},{production_mode:"manual"}]){
    const h=render({...base,...bad});assert.doesNotMatch(h,/Media ready|<progress/);
  }
  const acquisition=render({...base,required_new_image_count:12,candidate_media_requires_new:true});
  assert.match(acquisition,/value="10" max="12"/);
  assert.match(acquisition,/2 more photos needed/);
  assert.doesNotMatch(acquisition,/Media ready/);
  const mixed=render({...base,library_asset_kinds:{...base.library_asset_kinds,[ids[0]]:"clip"}});
  assert.match(mixed,/1 clip assigned/);assert.doesNotMatch(mixed,/Media ready|<progress/);
});
