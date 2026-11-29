import test from "node:test";
import assert from "node:assert/strict";
import {runReadback} from "./issue3334-ideas-live-readonly.mjs";
const profiles=["chicago","la","miami","nyc"].map((theme,i)=>({theme,id:"recProfile"+i,active:true}));
const ids=[2523,2533,2543,2553];
function fixture({restrict=false,mutate=false}={}) {
 const reads=[];
 const records=profiles.map((p,i)=>({id:"recIdea"+i,candidate_id:ids[i],title:"Acquisition",content_profile_links:[p.id],candidate_media_editable:true,candidate_media_requires_new:!restrict,production_mode:"manual",status:"On Hold",is_on_hold:true,candidate_media_watch:{enabled:false},library_asset_ids:[]}));
 const get=async path=>{
  reads.push(path);
  const u=new URL(path,"https://example.test");
  if(u.pathname==="/api/profiles")return {records:profiles};
  if(u.pathname==="/api/ideas"){const i=profiles.findIndex(p=>p.id===u.searchParams.get("content_profile_id"));return {profile:profiles[i],records:[records[i]]};}
  const i=records.findIndex(r=>u.pathname.startsWith("/api/ideas/"+r.id));
  if(u.pathname.endsWith("/library-suggestions")){if(mutate)records[i].status="Generated";return {ok:true,idea_id:records[i].id,suggested:[{id:"recOld",candidate_media_new:false}],matches:[]};}
  return {record:structuredClone(records[i])};
 };
 return {get,reads};
}
test("fixed four-profile GET-only verification reports genuine acquisition restrictions",async()=>{
 const f=fixture();const r=await runReadback(f.get);
 assert.equal(r.ok,true);assert.deepEqual(r.results.map(x=>x.candidate),ids);
 assert.equal(r.results.every(x=>x.held&&x.lifecycle_unchanged&&x.suggested_search.restricted===1),true);
 assert.equal(f.reads.filter(x=>x.includes("candidate_only=1")).length,8);
});
test("missing acquisition requirement or altered lifecycle fails acceptance",async()=>{
 for(const options of [{restrict:true},{mutate:true}])assert.equal((await runReadback(fixture(options).get)).ok,false);
});
