import test from "node:test";
import assert from "node:assert/strict";
import {runWatchAcceptance,watchBridgeAction} from "./issue3334-ideas-live-watch.mjs";
const fixture=({existingWatch=false,failEnable=false,failStop=false,drift=false}={})=>{
 const themes=["chicago","la","miami","nyc"],numbers=[2523,2533,2543,2553];
 const profiles=themes.map((theme,i)=>({theme,id:"recProfile"+i,active:true}));
 const records=profiles.map((p,i)=>({id:"recIdea"+i,candidate_id:numbers[i],content_profile_links:[p.id],status:"On Hold",is_on_hold:true,candidate_media_editable:true,candidate_media_requires_new:true,candidate_media_watch:existingWatch&&i===0?{enabled:true,started_at:"existing"}:{enabled:false},library_asset_ids:[],production_request_links:[]}));
 const writes=[];
 const get=async path=>{
  const u=new URL(path,"https://example.test");
  if(u.pathname==="/api/profiles")return {records:profiles};
  if(u.pathname==="/api/ideas"){const i=profiles.findIndex(p=>p.id===u.searchParams.get("content_profile_id"));return {profile:profiles[i],records:[records[i]]};}
  const i=records.findIndex(r=>u.pathname==="/api/ideas/"+r.id);
  return {record:structuredClone(records[i])};
 };
 const patch=async(path,body)=>{
  const i=records.findIndex(r=>path==="/api/ideas/"+r.id);
  assert.ok(i>=0);
  assert.equal(body.content_profile_id,profiles[i].id);
  assert.deepEqual(Object.keys(body).sort(),["candidate_media_watch","content_profile_id"]);
  writes.push([i,body.candidate_media_watch]);
  if(failStop&&i===0&&!body.candidate_media_watch)throw Error("stop_failed");
  records[i].candidate_media_watch={enabled:body.candidate_media_watch,started_at:"test",status:body.candidate_media_watch?"waiting":"stopped"};
  if(drift&&i===0&&body.candidate_media_watch)records[i].status="Generated";
  if(failEnable&&i===0&&body.candidate_media_watch)throw Error("ambiguous_enable");
  return {candidate_media_only:true,record:structuredClone(records[i])};
 };
 return {records,writes,get,patch};
};
test("four exact held candidates toggle and restore disabled state",async()=>{
 const f=fixture(),r=await runWatchAcceptance(f.get,f.patch);
 assert.equal(r.ok,true);assert.deepEqual(f.writes,[[0,true],[0,false],[1,true],[1,false],[2,true],[2,false],[3,true],[3,false]]);
 assert.ok(f.records.every(x=>x.status==="On Hold"&&!x.candidate_media_watch.enabled));
});
test("existing owner watch is untouched",async()=>{
 const f=fixture({existingWatch:true}),r=await runWatchAcceptance(f.get,f.patch);
 assert.equal(r.ok,false);assert.equal(f.records[0].candidate_media_watch.started_at,"existing");
 assert.ok(f.writes.every(([i])=>i!==0));
});
test("ambiguous enable is read back and stopped, not counted as pass",async()=>{
 const f=fixture({failEnable:true}),r=await runWatchAcceptance(f.get,f.patch);
 assert.equal(r.ok,false);assert.equal(r.results[0].restored,true);assert.equal(r.results[0].pass,false);
 assert.equal(f.records[0].candidate_media_watch.enabled,false);
});
test("cleanup error or lifecycle drift stops the remaining profiles",async()=>{
 for(const options of [{failStop:true},{drift:true}]){
  const f=fixture(options),r=await runWatchAcceptance(f.get,f.patch);
  assert.equal(r.ok,false);assert.equal(r.results.length,1);assert.equal(r.results[0].restored,false);
  assert.ok(f.writes.every(([i])=>i===0));
 }
});

test("readiness and mutation require the exact token, path and method",()=>{
 const token="x".repeat(48),req=(method,path,secret=token)=>new Request("https://example.test"+path,{method,headers:{"X-3334-Acceptance-Token":secret}});
 assert.equal(watchBridgeAction(req("GET","/ready"),token),"ready");
 assert.equal(watchBridgeAction(req("POST","/acceptance"),token),"acceptance");
 for(const request of [req("POST","/ready"),req("GET","/acceptance"),req("POST","/acceptance?x=1"),req("GET","/ready","wrong"),new Request("https://example.test/ready")])assert.equal(watchBridgeAction(request,token),null);
 assert.equal(watchBridgeAction(req("GET","/ready","short"),"short"),null);
});
