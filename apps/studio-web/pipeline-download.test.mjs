import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source = readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url),"utf8");
const scope = { URL };
vm.runInNewContext(source.slice(source.indexOf("    function pipelineFinishedFile("),source.indexOf("    const pipelineRow =")), scope);
test("Pipeline Photos actions use finished files only", () => {
  const resolve = scope.pipelineFinishedFile;
  const id = "1Wabw_9x7vEeJsiuIn0j9QTegKeggAf-4";
  const asset = "https://media.chicagoshining.com/publish/platform-output-11730/" + id + ".mp4";
  const direct = "https://drive.google.com/uc?export=download&id="+id;
  assert.equal(resolve({publish_asset_url:asset,output_url:"https://drive.google.com/open?id="+id}),direct);
  assert.equal(resolve({final_file_url:"https://drive.google.com/file/d/"+id+"/view",publish_asset_url:asset}), direct);
  assert.equal(resolve({final_file_id:id}), "https://drive.google.com/uc?export=download&id="+id);
  assert.equal(resolve({publish_asset_url:asset}),asset);
  assert.equal(resolve({studio_preview_url:asset,thumbnail_url:asset}),"");
  assert.equal(resolve({file_released:true,final_file_id:id}),"");
  assert.equal(resolve({final_file_url:"https://drive.google.com.example.org/file/d/"+id+"/view",output_url:"javascript:alert(1)"}),"");
});

test("11730 and gallery images share a File after a fresh tap, without forced download", async () => {
  for (const [type,ext,action] of [["video/mp4","mp4","Save Video"],["image/jpeg","jpg","Save Image"]]) {
    let shared, dialog;
    const node = () => ({append(...children){this.children=children},setAttribute(){},showModal(){this.open=true},close(){this.open=false;this.onclose()},remove(){}});
    Object.assign(scope,{File,AbortController,document:{createElement:node,body:{append(d){dialog=d}}},
      navigator:{canShare:({files})=>files[0] instanceof File,share:p=>{shared=p}},
      fetch:async()=>new Response(new Blob(["media"],{type}))});
    await scope.savePipelineMedia("https://media.chicagoshining.com/publish/platform-output-11730/1Wabw_9x7vEeJsiuIn0j9QTegKeggAf-4.mp4","output-11730");
    const [note,actions] = dialog.children;
    assert.ok(note.textContent.includes(action));
    assert.equal(shared,undefined);
    await actions.children[0].onclick();
    assert.equal(shared.files[0].name,"output-11730."+ext);
    assert.equal(shared.files[0].type,type);
    assert.equal(dialog.open,false);
    scope.fetch=async()=>new Response("partial",{status:206});
    await scope.savePipelineMedia("https://media.chicagoshining.com/publish/platform-output-11730/1Wabw_9x7vEeJsiuIn0j9QTegKeggAf-4.mp4","output-11730");
    assert.equal(dialog.children[1].children[0].hidden,true);
    assert.equal(dialog.children[1].children[1].href,"https://media.chicagoshining.com/publish/platform-output-11730/1Wabw_9x7vEeJsiuIn0j9QTegKeggAf-4.mp4");
  }
});
