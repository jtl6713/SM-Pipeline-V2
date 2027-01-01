import test from "node:test";
import assert from "node:assert/strict";
import {temporaryManualBatchDiscovery as run} from "./temporary-manual-batch-release-5787.mjs";
const id="recGA0fzm6iUGKQA5", request="recmFdNCxnetrDNOE",profile="recT2rbKX3MF7cVFU",owner="recaKAksAFrEv21RO";
const r={idea_id:id,request_id:request,profile_id:profile,idea_revision:"2026-12-31T17:01:35Z",request_revision:"2026-12-31T05:57:07Z",mode:"manual"};
const auth={authorized:true,user:{record_id:owner},permissions:{ideas_promote:true,production_configure:true}};
const receipt={schema:"studio.temporary-manual-release.1",idea_id:id,request_id:request,profile_id:profile,owner_record_id:owner,audit_id:"audit"};
const idea={id,fields:{Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Candidate_Status:"Approved",Content_Profile:[profile],Studio_Temporary_Manual_Release_5787:receipt}};
const fixture=(overrides={})=>{let calls=[];return {calls,deps:{rest:async(e,path,o)=>{calls.push([path,o.body]);return path.includes("candidates")?[r]:receipt;},lease:async(e,a)=>{calls.push(a);return {admitted:true,released:a==="release"};},readJob:async()=>null,readIdea:async()=>idea,token:()=>"token",...overrides}};};
test("exact owner release claims, renews, commits, releases and reads back same Idea",async()=>{let {calls,deps}=fixture();assert.deepEqual(await run({},auth,deps),[idea]);assert.equal(calls[1],"claim");assert.equal(calls[2],"renew");assert.equal(calls[3][1].p_request,request);assert.equal(calls[4],"release");});
test("active queue ownership prevents transition",async()=>{let {calls,deps}=fixture({readJob:async()=>({status:"running",owner:"active"})});assert.deepEqual(await run({},auth,deps),[]);assert.equal(calls.length,1);});
test("different owner does not even read database",async()=>{let {calls,deps}=fixture();assert.deepEqual(await run({}, {...auth,user:{record_id:"different"}},deps),[]);assert.equal(calls.length,0);});
test("already committed release is rediscovered without write or claim",async()=>{let {deps}=fixture({rest:async()=>[{...r,mode:"automatic"}],lease:async()=>{throw Error("no lease");}});assert.deepEqual(await run({},auth,deps),[idea]);});
test("hold and wrong request readback are not admitted",async()=>{let {deps}=fixture({readIdea:async()=>({...idea,fields:{...idea.fields,Studio_Hold_At:"2026-12-31T19:05:00Z"}})});assert.deepEqual(await run({},auth,deps),[]);});
test("denied lease cannot mutate",async()=>{let {calls,deps}=fixture({lease:async(e,a)=>{calls.push(a);return {admitted:false};}});assert.deepEqual(await run({},auth,deps),[]);assert.deepEqual(calls.slice(1),["claim","release"]);});

test("verified scheduled Studio account can execute only owner-scoped RPC",async()=>{let {calls,deps}=fixture();assert.deepEqual(await run({}, {...auth,user:{record_id:"recNcGxsQXJviLCMd"}},deps),[idea]);assert.equal(calls[3][1].p_actor,owner);});

test("idle scheduled probe never resolves authorization or reads Idea, lease or media",async()=>{
  let {calls,deps}=fixture({rest:async()=>[],resolveAuthorization:async()=>assert.fail("idle auth"),lease:async()=>assert.fail("idle lease"),readIdea:async()=>assert.fail("idle read")});
  assert.deepEqual(await run({},null,deps),[]);assert.equal(calls.length,0);
});
test("nonempty scheduled probe resolves existing authorized account once",async()=>{
  let resolved=0;let {deps}=fixture({resolveAuthorization:async()=>{resolved++;return auth;}});
  assert.deepEqual(await run({},null,deps),[idea]);assert.equal(resolved,1);
});
test("scheduled probe never writes if resolved account lacks authorization",async()=>{
  let {calls,deps}=fixture({resolveAuthorization:async()=>({...auth,permissions:{}})});
  assert.deepEqual(await run({},null,deps),[]);assert.equal(calls.length,1);
});
test("ambiguous metadata lease release leaves committed transaction for natural rediscovery",async()=>{
  let {calls,deps}=fixture({lease:async(e,a)=>{calls.push(a);return {admitted:true,released:false};},readIdea:async()=>assert.fail("release unknown")});
  assert.deepEqual(await run({},auth,deps),[]);assert.equal(calls[3][1].p_request,request);
});
