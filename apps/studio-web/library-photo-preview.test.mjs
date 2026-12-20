import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const s=readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
const section=(a,b)=>s.slice(s.indexOf("  function "+a+"("),s.indexOf("  function "+b+"("));
test("blocked selected photo never directs a linked draft to delete or replace library media",()=>{
 const describe=Function("candidateMediaUiAllowed",section("selectedVoQueueDescription","automaticSelectedVoEligible")+";return selectedVoQueueDescription")(idea=>idea.editable);
 const idea={selected_vo_pending:{status:"blocked",reason:"review_required",preparation_failure:{asset_id:"asset",asset_name:"Test.jpg",position:4,code:"overlay_review"}}};
 assert.match(describe(idea),/Test.jpg .*photo 4.*locked/);
 assert.doesNotMatch(describe(idea),/Save selection|Create VO timeline/);
 assert.match(describe({...idea,editable:true}),/Save selection to Idea/);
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
