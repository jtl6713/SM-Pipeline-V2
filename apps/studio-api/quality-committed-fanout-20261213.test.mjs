import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {committedItem4FamilyIssue} from "./quality-committed-fanout-20261213.mjs";

const UUID="11111111-1111-4111-8111-111111111111";
const PARENT="22222222-2222-4222-8222-222222222222";
const PROFILE="33333333-3333-4333-8333-333333333333";
const TYPES=[["Facebook","Reel"],["Facebook","Story"],["Instagram","Reel"],
  ["Instagram","Story"],["TikTok","Video Draft"],["YouTube","Short"]];
const uid=i=>"00000000-0000-4000-8000-"+String(i).padStart(12,"0");
function family(){
  const outputs=TYPES.map(([platform,studio_output_type],i)=>({
    id:uid(100+i),content_item_id:PARENT,content_profile_id:PROFILE,
    platform,studio_output_type,output_status:"Ready for Review",
  }));
  const plans=TYPES.map(([platform,output_type],i)=>({
    id:uid(i),production_request_id:UUID,content_item_id:PARENT,
    platform,output_type,enabled:true,platform_output_id:outputs[i].id,
  }));
  return {id:UUID,request_status:"Promoted",promoted_content_item_id:PARENT,
    output_plan:{schema_version:"item4.output-plan.1",
      items:TYPES.map(([platform,output_type])=>({platform,output_type}))},
    parent:{id:PARENT,production_request_id:UUID,content_profile_id:PROFILE,outputs},
    plans};
}
test("valid six-of-six production family independently permits original Factory review",()=>{
  assert.equal(committedItem4FamilyIssue(family()),null);
});
test("6 planned / 3 PO links can NEVER pass Factory",()=>{
  const f=family();
  f.parent.outputs=f.parent.outputs.slice(0,4);
  f.plans[3].platform_output_id=null;
  f.plans[4].platform_output_id=null;
  f.plans[5].platform_output_id=null;
  assert.ok(committedItem4FamilyIssue(f));
});
test("six existing POs but missing one PRO link still fails (Miami orphaned #11903)",()=>{
  const f=family();
  f.plans[0].platform_output_id=null;
  assert.equal(committedItem4FamilyIssue(f),"planned_destination_missing_duplicate_or_unlinked");
});
test("every erroneous owner, plan, duplicate, unplanned or unpromoted sibling fails",()=>{
  for(const mutate of [
    f=>{f.request_status="Submitted";},
    f=>{f.promoted_content_item_id=uid(999);},
    f=>{f.parent.production_request_id=uid(999);},
    f=>{f.parent.outputs[2].content_profile_id=uid(999);},
    f=>{f.plans[2].platform="Facebook";},
    f=>{f.plans[2].platform_output_id=f.plans[0].platform_output_id;},
    f=>{f.plans.pop();},
    f=>{f.parent.outputs.pop();},
    f=>{f.parent.outputs.push({...f.parent.outputs[0],id:uid(999)});},
    f=>{f.output_plan.items[1].platform="Facebook";f.output_plan.items[1].output_type="Reel";},
  ]){
    const f=family();mutate(f);
    assert.ok(committedItem4FamilyIssue(f));
  }
});
test("legacy sources are not authorized by this Item4-specific check",()=>{
  const f=family();f.output_plan={schema_version:"legacy"};
  assert.equal(committedItem4FamilyIssue(f),null);
});
test("Factory native batch approval is wired to full family readback and has no Airtable fallback",()=>{
  const s=readFileSync(new URL("./factory-supabase-approval.mjs",import.meta.url),"utf8");
  const fn=s.slice(s.indexOf("export async function factorySupabaseApprovalRows("),
    s.indexOf("// #3096: already-approved reservations",s.indexOf("export async function factorySupabaseApprovalRows(")));
  assert.match(fn,/committedItem4FamilyIssue\(family\)/);
  assert.match(fn,/production_request_outputs!production_request_outputs_production_request_id_fkey/);
  assert.match(fn,/platform_outputs!platform_outputs_content_item_id_fkey/);
  assert.match(fn,/Cannot approve: incomplete committed output family/);
  assert.doesNotMatch(fn,/airtable\.com|AIRTABLE_BASE/);
});
