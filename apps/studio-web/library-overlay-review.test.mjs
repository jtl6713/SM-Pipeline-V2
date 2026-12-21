import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const code=readFileSync(new URL("./assets/app-item4-1008.js",import.meta.url),"utf8");
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.listeners={};}
 setAttribute(name,value){this[name]=value;}
 append(...children){this.children.push(...children);}
 replaceChildren(){this.children=[];}
 addEventListener(event,fn){this.listeners[event]=fn;}
 querySelectorAll(){return this.children.flatMap(c=>typeof c==="object"?(c.tag==="input"&&c.checked?[c]:c.querySelectorAll()):[]);}
}
test("asset import overlay review selects exact individual files and retains unchecked holds",()=>{
 const elements=Object.fromEntries(["libraryOverlayOverridePanel","libraryOverlayOverrideHint","libraryOverlayOverrideList","libraryOverlayOverrideBtn"].map(id=>[id,new Element(id)]));
 const revoked=[],uploads=[];
 const context=vm.createContext({
  $:id=>elements[id],URL:{createObjectURL:file=>"blob:"+file.name,revokeObjectURL:url=>revoked.push(url)},
  document:{createElement:tag=>new Element(tag),createTextNode:v=>v},item4FileLooksLikeVideo:()=>false,
  restoreLibraryViewMode(){},restoreLibraryClassifyWatch(){},libraryFileInputs:()=>[],libraryUploadMessageBusy:()=>false,
  setLibraryUploadMessage(){},uploadLibraryFiles:(files,options)=>uploads.push({files,options}),
 });
 const start=code.indexOf("  let libraryOverlayOverridePending = null;");
 const end=code.indexOf("  function summarizeLibraryUploadErrors",start);
 const bindStart=code.indexOf("  function bindLibraryUpload() {");
 const bindEnd=code.indexOf("    if (!inputs.length || (zone && zone.dataset.bound)) return;",bindStart);
 assert.ok(start>=0&&end>start&&bindEnd>bindStart);
 vm.runInContext(code.slice(start,end)+code.slice(bindStart,bindEnd)+"}\n bindLibraryUpload()",context);
 const a={name:"First.jpg"},b={name:"Second.jpg"};
 context.pending={files:[a,b],reasons:["possible watermark","possible credit"],location:"LA",batchName:"Beach",profileId:"la"};
 vm.runInContext("setLibraryOverlayOverridePanel(pending)",context);
 const list=elements.libraryOverlayOverrideList,btn=elements.libraryOverlayOverrideBtn;
 assert.equal(list.children.length,2);assert.equal(list.children[0].children[0].src,"blob:First.jpg");
 assert.equal(btn.disabled,true);btn.listeners.click();assert.equal(uploads.length,0);
 assert.equal(list.children[1].children[1].children[3]["aria-label"],"Remove Second.jpg from upload review");
 const check=list.children[1].children[1].children[2].children[0];
 assert.equal(check.checked,false);check.checked=true;check.listeners.change();
 assert.equal(btn.disabled,false);assert.match(btn.textContent,/1 selected/);btn.listeners.click();
 assert.equal(uploads.length,1);assert.equal(uploads[0].files.length,1);assert.equal(uploads[0].files[0],b);
 assert.equal(uploads[0].options.overrideOverlayHold,true);assert.equal(uploads[0].options.profileId,"la");
 assert.equal(uploads[0].options.remainingOverlayPending.files[0],a);
 assert.equal(uploads[0].options.remainingOverlayPending.reasons[0],"possible watermark");
 assert.deepEqual(revoked,["blob:First.jpg","blob:Second.jpg"]);
});
