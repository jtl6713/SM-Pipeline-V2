import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const source = fs.readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url),"utf8");
test("removing a held clip preserves neighboring overrides, reasons and previews",()=>{
  class Element {
    children=[]; dataset={};
    append(...nodes){for(const n of nodes){n.parent=this;this.children.push(n);}}
    contains(n){return this.children.includes(n);}
    remove(){this.parent.children=this.parent.children.filter(x=>x!==this);}
    replaceChildren(){this.children=[];}
    setAttribute(k,v){this[k]=v;}
    addEventListener(k,v){this[k]=v;}
    querySelectorAll(q){return this.children.map(c=>c.children[1].children[2].children[0]).filter(x=>q!=="input:checked"||x.checked);}
  }
  const els={}, revoked=[];
  const render=new Function("$","document","URL","item4FileLooksLikeVideo",
    source.slice(source.indexOf("let libraryOverlayOverridePending"),source.indexOf("function summarizeLibraryUploadErrors"))+";return setLibraryOverlayOverridePanel;")(
    id=>els[id]??=new Element(),{createElement:()=>new Element(),createTextNode:()=>new Element()},
    {createObjectURL:f=>f.url,revokeObjectURL:u=>revoked.push(u)},()=>true);
  const pending={files:[1,2,3].map(url=>({name:"same.mp4",url})),reasons:["a","b","c"]};
  render(pending);
  const list=els.libraryOverlayOverrideList,btn=els.libraryOverlayOverrideBtn;
  const remove=i=>list.children[i].children[1].children[3].click();
  const inputs=list.querySelectorAll("input");
  inputs[1].checked=inputs[2].checked=true;
  remove(1);
  assert.deepEqual(pending.reasons,["a","c"]);
  assert.deepEqual(list.querySelectorAll("input:checked").map(x=>x.dataset.overlayIndex),["1"]);
  assert.equal(btn.textContent,"Override and upload 1 selected");
  remove(1);
  assert.equal(btn.disabled,true);
  remove(0);
  assert.equal(els.libraryOverlayOverridePanel.hidden,true);
  assert.deepEqual(revoked,[2,3,1]);
});
