import test from "node:test";
import assert from "node:assert/strict";
import {ideaLifecycleStatusIds,readIdeaLifecycleStatuses} from "./idea-lifecycle-status.mjs";
const rec=n=>"rec"+String(n).padStart(14,"0"),profile=rec(50),ids=[rec(1),rec(2)],uuid="00000000-0000-4000-8000-000000000001";
test("exact authorized profile status projection is bounded and never infers removal",async()=>{
 let calls=0;
 const opts={resolveProfile:async(_e,id)=>{assert.equal(id,profile);return uuid;},rest:async(_e,path)=>{calls++;assert.match(path,/content_profile_id=eq\./);assert.match(path,/airtable_record_id=in\.\(/);assert.match(path,/&limit=2$/);assert.match(path,/select=airtable_record_id,status,promoted_record_id:payload->>Promoted_Content_Record_ID/);return [{airtable_record_id:ids[0],status:"Promoted",promoted_record_id:rec(10)}];}};
 assert.deepEqual(ideaLifecycleStatusIds(ids.join(",")),ids);
 for(const invalid of ["",ids[0]+","+ids[0],Array.from({length:26},(_,i)=>rec(i)).join(","),"not-an-id"])assert.equal(ideaLifecycleStatusIds(invalid),null);
 const result=await readIdeaLifecycleStatuses({},profile,ids,opts);assert.equal(result.live,true);assert.equal(calls,1);assert.deepEqual(result.records,[{id:ids[0],status:"Promoted",promoted_content_record_id:rec(10)}]);
 await assert.rejects(readIdeaLifecycleStatuses({},profile,ids,{...opts,rest:async()=>[{airtable_record_id:rec(99)}]}));
});
