import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const source = readFileSync(new URL("./assets/app-item4-1008.js", import.meta.url),"utf8");
const scope = { URL };
vm.runInNewContext(source.slice(source.indexOf("    function pipelineFinishedFile("),source.indexOf("    const pipelineRow =")), scope);
test("Pipeline downloads use finished files only", () => {
  const resolve = scope.pipelineFinishedFile;
  const id = "1Wabw_9x7vEeJsiuIn0j9QTegKeggAf-4";
  const asset = "https://media.chicagoshining.com/publish/platform-output-11730/" + id + ".mp4";
  assert.equal(resolve({final_file_url:"https://drive.google.com/file/d/"+id+"/view",publish_asset_url:asset}), "https://drive.google.com/uc?export=download&id="+id);
  assert.equal(resolve({publish_asset_url:asset}),asset);
  assert.equal(resolve({studio_preview_url:asset,thumbnail_url:asset}),"");
  assert.equal(resolve({file_released:true,final_file_id:id}),"");
  assert.equal(resolve({final_file_url:"https://drive.google.com.example.org/file/d/"+id+"/view",output_url:"javascript:alert(1)"}),"");
});
