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
