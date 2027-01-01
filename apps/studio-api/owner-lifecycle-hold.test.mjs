import {test} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const source=fs.readFileSync(new URL("./worker-functions-01.mjs",import.meta.url),"utf8");
const start=source.indexOf("export async function restoreIdea(");
const end=source.indexOf("/*__STUDIO_WORKER_END:restoreIdea__*/",start);
const route=source.slice(start,end).replace("export async function","async function");
const owner={authorized:true,user:{record_id:"recaKAksAFrEv21RO"}};
const idea={id:"recFixture",revision:"2027-01-01T00:01:00Z",fields:{Candidate_Status:"On Hold",Studio_Hold_At:"2027-01-01T00:00:00Z",Studio_Hold_By:"owner",Studio_PreHold_Status:"Generated",Studio_Production_Mode:"manual",Studio_Production_Source:"idea",Studio_Matched_Media_Assets:["recPhoto"]}};
class HttpError extends Error{constructor(status,message){super(message);this.status=status;}}
const request=(token,method="POST")=>new Request("https://studio.example.invalid/api/ideas/recFixture/restore",{method,headers:token?{"Cf-Access-Jwt-Assertion":token}:{},...(method==="POST"?{body:"{}"}:{})});
function setup(result,error){
  let calls=[],invalidations=0;
  const ctx=vm.createContext({HttpError,ideaRecordIdFromPath:()=>idea.id,loadAuthorizedIdea:async()=>structuredClone(idea),
    assertIdeaUnpromoted:()=>{},f:(r,k)=>r.fields[k],heldOperatorSelection:()=>null,operatorSelectionMarker:()=>null,heldAutomaticIdea:()=>false,
    supabaseRest:async(e,p,o)=>{calls.push({p,o});if(error)throw error;return result;},
    studioInvalidateHotReads:()=>invalidations++,respond:(_r,_e,v)=>v,enrichIdeaAssignedMediaKinds:async(_e,r)=>r,mapIdea:r=>r});
  vm.runInContext(route+";globalThis.restore=restoreIdea",ctx);
  return {restore:(req,auth)=>ctx.restore(req,{},new URL(req.url),auth),calls,invalidations:()=>invalidations};
}
test("ordinary cron owner resolution and nonowner browser cannot release",async()=>{
  const s=setup(null);
  await assert.rejects(s.restore(request(null),owner),e=>e.status===403);
  await assert.rejects(s.restore(request("fixture"),{authorized:true,user:{record_id:"recOther"}}),e=>e.status===403);
  assert.equal(s.calls.length,0);
});
test("owner route delegates exact hold and revision to DB; retains selected media and mode",async()=>{
  const s=setup({airtable_record_id:idea.id,status:"Generated",updated_at:"new-revision",hold_at:null,hold_by:null,pre_hold_status:null,production_mode:"manual",production_source:"idea"});
  const out=await s.restore(request("signed-fixture"),owner);
  assert.equal(s.calls.length,1);
  assert.equal(s.calls[0].p,"rpc/studio_release_idea_lifecycle_hold");
  assert.equal(s.calls[0].o.body.p_expected_revision,idea.revision);
  assert.equal(s.calls[0].o.body.p_expected_hold_at,idea.fields.Studio_Hold_At);
  assert.equal(s.calls[0].o.body.p_access_assertion,"signed-fixture");
  assert.equal(out.record.fields.Studio_Matched_Media_Assets[0],"recPhoto");
  assert.equal(out.record.fields.Studio_Production_Mode,"manual");
  assert.equal(s.invalidations(),1);
  assert.doesNotMatch(route,/await airtableFetch/);
});
test("DB authorization errors and stale-hold conflict fail closed",async()=>{
  for(const status of [403,409,500]){
    const s=setup(null,{status});
    await assert.rejects(s.restore(request("signed-fixture"),owner),e=>e.status===(status===500?503:status));
    assert.equal(s.calls.length,1);
    assert.equal(s.invalidations(),0);
  }
});
