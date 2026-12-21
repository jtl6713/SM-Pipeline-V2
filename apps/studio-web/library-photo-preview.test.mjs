import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const s=readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
const section=(a,b)=>s.slice(s.indexOf("  function "+a+"("),s.indexOf("  function "+b+"("));
test("blocked selected photo offers the swap only where the API can admit it, never deletion",()=>{
 const describe=Function("candidateMediaUiAllowed","flaggedPhotoSwapRoute",section("selectedVoQueueDescription","automaticSelectedVoEligible")+";return selectedVoQueueDescription")(idea=>idea.editable,(idea)=>idea.swap||"");
 const idea={selected_vo_pending:{status:"blocked",reason:"review_required",preparation_failure:{asset_id:"asset",asset_name:"Test.jpg",position:4,code:"overlay_review"}}};
 // Request has started work: no swap here, point to Production, never delete.
 assert.match(describe(idea),/Test.jpg .*photo 4.*can't be swapped here.*Change its media in Production.*Do not delete/);
 assert.doesNotMatch(describe(idea),/Save selection|Create VO timeline|Replace image/);
 // Untouched automatic-preparation Draft (#5272): the drawer offers Replace image.
 assert.match(describe({...idea,swap:"draft"}),/Open Manage and use Replace image.*retries Automatic Production/);
 assert.doesNotMatch(describe({...idea,swap:"draft"}),/Save selection/);
 assert.match(describe({...idea,editable:true}),/Save selection to Idea/);
});

test("flagged swap route: ordinary selection, untouched draft, hold and multi-request locks",()=>{
 const {flaggedPhotoSwapRoute}=Function("candidateMediaUiAllowed",
   section("flaggedIdeaPhoto","openFlaggedPhotoPicker")+";return {flaggedPhotoSwapRoute}")(idea=>idea.candidate_media_editable===true&&!idea.production_request_links?.length);
 const base={candidate_media_editable:true,library_asset_ids:["a","b","c","d"],
   selected_vo_pending:{status:"blocked",preparation_failure:{code:"overlay_review",asset_id:"d",position:4}}};
 assert.equal(flaggedPhotoSwapRoute(base,"d"),"selection");
 assert.equal(flaggedPhotoSwapRoute({...base,production_request_links:["recX"]},"d"),"draft");
 assert.equal(flaggedPhotoSwapRoute({...base,production_request_links:["recX"]},"c"),"");
 assert.equal(flaggedPhotoSwapRoute({...base,production_request_links:["recX","recY"]},"d"),"");
 assert.equal(flaggedPhotoSwapRoute({...base,production_request_links:["recX"],is_on_hold:true},"d"),"");
 assert.equal(flaggedPhotoSwapRoute({...base,production_request_links:["recX"],candidate_media_editable:false},"d"),"");
 assert.equal(flaggedPhotoSwapRoute({...base,selected_vo_pending:{...base.selected_vo_pending,status:"queued"},production_request_links:["recX"]},"d"),"");
});
test("name, thumbnail and Preview open the loaded photo, bound retries and reset Drive link",()=>{
 const el=()=>({addEventListener(_,fn){this.click=fn},removeAttribute(key){delete this[key]},classList:{toggle(){},remove(){}}});
 const img=el(), drive=el(), status=el(), backdrop={querySelector:el};
 const elements={libraryPreviewImage:img,libraryPreviewStatus:status,libraryPreviewDrive:drive,libraryPreviewBackdrop:backdrop};
 const name=el(),button=el(),thumb={currentSrc:"good",naturalWidth:1,dataset:{driveId:"file"}};
 const card={querySelectorAll:()=>[name,button],querySelector:()=>({href:"https://drive.google.com/file/d/example/view"})};
 const node={...el(),dataset:{libraryPreview:"image",libraryImage:"bad"},querySelector:()=>thumb,closest:()=>card};
 const {bindLibraryPreview,closeLibraryPreview}=Function("$","item4DriveThumbnailUrl",section("closeLibraryPreview","bindLibraryCard")+";return {bindLibraryPreview,closeLibraryPreview}")(id=>elements[id],()=>"fallback");
 bindLibraryPreview({querySelectorAll:()=>[node]});
 for (const target of [node,name,button]) {
   target.click({target:{closest:()=>null}});
   assert.equal(img.src,"good");
   img.onload();
   assert.equal(status.hidden,true);
   closeLibraryPreview();
   assert.equal(drive.href,undefined);
 }
 thumb.naturalWidth=0;
 name.click();
 assert.equal(img.src,"bad");
 img.onerror();
 assert.equal(img.src,"fallback");
 img.onerror();
 assert.match(status.textContent,/Preview unavailable/);
 assert.equal(drive.hidden,false);
 assert.equal(drive.href,card.querySelector().href);
});

test("flagged swap preserves order and unrelated evidence, rejects stale, duplicate and locked edits",()=>{
 const {flaggedIdeaPhoto, replacementSelection}=Function("candidateMediaUiAllowed",
   section("sameOrderedIdeaMedia","managedCandidateMediaDirty")+section("flaggedIdeaPhoto","openFlaggedPhotoPicker")+
   ";return {flaggedIdeaPhoto,replacementSelection}")(idea=>idea.editable);
 const ids=["a","b","c","d","e"];
 const flagged=(id,position)=>({editable:true,library_asset_ids:ids,selected_vo_pending:{status:"blocked",
   preparation_failure:{code:"overlay_review",asset_id:id,position}}});
 const idea=flagged("b",2);
 assert.match(flaggedIdeaPhoto(idea,"b"),/Photo 2 .*external watermark/);
 assert.equal(flaggedIdeaPhoto(idea,"a"),"");
 assert.equal(flaggedIdeaPhoto(flagged("b",3),"b"),"");
 const next=replacementSelection(idea,"b","x",ids);
 assert.deepEqual(next,["a","x","c","d","e"]);
 assert.equal(idea.library_asset_ids[1],"b");
 assert.match(flaggedIdeaPhoto({...flagged("d",4),library_asset_ids:next},"d"),/Photo 4/);
 assert.throws(()=>replacementSelection({...idea,editable:false},"b","x",ids));
 assert.throws(()=>replacementSelection(idea,"b","x",ids.toReversed()));
 assert.throws(()=>replacementSelection(idea,"b","d",ids));
});

test("picker open and cancel do no search or write, rejected save keeps original available",async()=>{
 const ids=["a","b","c","d","e"];
 const idea={id:"idea",library_asset_ids:ids,selected_vo_pending:{status:"blocked",preparation_failure:{asset_id:"b",position:2,code:"overlay_review"}}};
 let writes=0, closed=false;
 const elements={}, card={dataset:{libraryId:"x"},querySelector:()=>({})};
 const dialog={style:{},querySelector:key=>elements[key]??={},querySelectorAll:key=>key==="img"?[{},{}]:[],
   showModal(){},close(){closed=true},remove(){}};
 const deps={document:{createElement:()=>dialog,body:{append(){}}},activeIdea:idea,selectedProfileId:"profile",
   candidateMediaUiAllowed:()=>true,automaticSelectedVoEligible:()=>false,ideaLibraryPreviewUrl:item=>item.id,
   managedIdeaDraftDirty:()=>false,managedIdeaProductionDirty:()=>false,managedCandidateMediaDirty:()=>false,candidateMediaBusy:false,ideaDirectUploadBusy:false,
   selectedVoInFlight:new Set(),prepareReviewInFlight:new Set(),syncIdeaLibraryContinue(){},syncPrepareReviewControl(){},
   fetchIdeaLibrarySuggested:async()=>({matches:[{id:"x",media_kind:"photo"}]}),
   mergeLibraryPickerItems:(_,matches)=>matches,renderLibraryPickerSections:()=>"",bindLibraryPickerPreviews(){},
   commitManagedCandidateSelection:async(_,next)=>{writes++;assert.deepEqual(next,["a","x","c","d","e"]);throw Error("Uncleared rights")}};
 const open=Function(...Object.keys(deps),section("sameOrderedIdeaMedia","managedCandidateMediaDirty")+
   section("flaggedIdeaPhoto","renderIdeaMatchedPhotos")+";return openFlaggedPhotoPicker")(...Object.values(deps));
 open(idea,{id:"b"});
 elements["[data-cancel]"].onclick();
 assert.ok(closed); assert.equal(writes,0);
 closed=false;
 open(idea,{id:"b"});
 Object.assign(elements["[data-results]"],{replaceChildren(){},querySelectorAll:()=>[card]});
 elements["[type=search]"]={value:"lake"};
 elements.form.onsubmit({preventDefault(){}});
 await new Promise(resolve=>setImmediate(resolve));
 card.onclick();
 await elements["[data-save]"].onclick();
 assert.equal(writes,1); assert.equal(closed,false);
 assert.equal(elements["[role=status]"].textContent,"Uncleared rights");
 assert.equal(idea.library_asset_ids[1],"b");
});

test("resume is offered only for the same blocked revision owning one Draft, never for a flagged photo",()=>{
 const {selectedVoDraftResume,selectedVoOwnsSelection}=Function(section("selectedVoOwnsSelection","candidateMediaUiAllowed")+
   section("automaticSelectedVoIds","selectedVoQueueDescription")+";return {selectedVoDraftResume,selectedVoOwnsSelection}")();
 const ids=["recAAAAAAAAAAAAA1","recAAAAAAAAAAAAA2","recAAAAAAAAAAAAA3"];
 const base={candidate_media_editable:true,production_mode:"automatic",production_source:"idea",production_request_links:["recDRAFTAAAAAAAAA"],
   library_asset_ids:ids,photo_wait_status:"Waiting",selected_vo_pending:{status:"blocked",reason:"idea_changed"}};
 assert.deepEqual(JSON.parse(JSON.stringify(selectedVoDraftResume(base))),{route:"selected-vo",ids,resume:true,releasePhotoWait:true});
 assert.equal(selectedVoDraftResume({...base,photo_wait_status:"Not Needed"}).releasePhotoWait,false);
 assert.equal(selectedVoDraftResume({...base,selected_vo_pending:{status:"blocked",preparation_failure:{asset_id:ids[1]}}}),null);
 assert.equal(selectedVoDraftResume({...base,selected_vo_pending:{status:"queued"}}),null);
 assert.equal(selectedVoDraftResume({...base,production_request_links:[]}),null);
 assert.equal(selectedVoDraftResume({...base,production_request_links:["a","b"]}),null);
 assert.equal(selectedVoDraftResume({...base,production_mode:"manual"}),null);
 assert.equal(selectedVoDraftResume({...base,library_asset_ids:ids.slice(0,1)}),null);
 assert.equal(selectedVoOwnsSelection(base),true);
 assert.equal(selectedVoOwnsSelection({...base,selected_vo_pending:null}),false);
});
