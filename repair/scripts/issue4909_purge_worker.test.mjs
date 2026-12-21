import test from "node:test";
import assert from "node:assert/strict";
import worker from "./issue4909_purge_worker.mjs";
const master="studio/master-assets/rec2Gnk1EiGSfrcQY/38e10757ebf44c93a1-43387C10-A64E-4C1B-9464-5FA4DF67B1EE.mov";
const poster="studio/previews/clip-posters/rec2Gnk1EiGSfrcQY/38e10757ebf44c93a1.jpg";
function setup(){
 const data=new Map([[master,{size:44255186}],[poster,{size:29740}]]),calls=[];
 const env={TOKEN:"test",STUDIO_MEDIA:{head:async k=>data.get(k)||null,delete:async keys=>{calls.push(keys);for(const k of keys)data.delete(k);}}};
 const request=(action,token="test")=>new Request("https://test/",{method:"POST",headers:{"x-qa-token":token,"x-qa-action":action}});
 return {data,calls,env,request};
}
test("only exact authorized inspect then delete removes the old original and poster",async()=>{
 const x=setup();assert.equal((await worker.fetch(x.request("inspect"),x.env)).status,200);assert.equal(x.calls.length,0);
 const result=await (await worker.fetch(x.request("delete"),x.env)).json();
 assert.deepEqual(result,{ok:true,request:"rec2Gnk1EiGSfrcQY",removed:2,remaining:0});
 assert.deepEqual(x.calls,[[master,poster]]);
});
test("wrong token, method, action or changed object prevents deletion",async()=>{
 const x=setup();assert.equal((await worker.fetch(x.request("delete","wrong"),x.env)).status,404);
 assert.equal((await worker.fetch(x.request("unknown"),x.env)).status,404);
 assert.equal((await worker.fetch(new Request("https://test/"),x.env)).status,404);
 x.data.set(poster,{size:1});assert.equal((await worker.fetch(x.request("delete"),x.env)).status,409);
 assert.equal(x.calls.length,0);
});
