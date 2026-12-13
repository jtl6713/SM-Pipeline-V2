import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { verifyPromotionReadback } from "./production-promotion-readback.mjs";
import { airtableShapedProOutputFromSupabase } from "./supabase-pipeline-reads.mjs";

const good = () => ({
  request: { id: "request-uuid", promoted_content_item_id: null },
  content: { id: "content-uuid", production_request_id: "request-uuid", content_profile_id: "profile-uuid" },
  plans: [
    { id: "pro-1", enabled: true, production_request_id: "request-uuid", content_item_id: "content-uuid", platform_output_id: "po-1", platform: "Instagram", output_type: "Carousel" },
    { id: "pro-2", enabled: true, production_request_id: "request-uuid", content_item_id: "content-uuid", platform_output_id: "po-2", platform: "Facebook", output_type: "Multi-Image Post" },
  ],
  outputs: [
    { id: "po-1", content_item_id: "content-uuid", content_profile_id: "profile-uuid", platform: "Instagram", studio_output_type: "Carousel" },
    { id: "po-2", content_item_id: "content-uuid", content_profile_id: "profile-uuid", platform: "Facebook", studio_output_type: "Multi-Image Post" },
  ],
  expected: 2,
});

test("2/2 committed I3/I4 routing verifies typed owner, platform, type and profile", () => {
  assert.deepEqual(verifyPromotionReadback(good()), { ok: true, enabled: 2, committed: 2, linked: 2 });
});

test("0/N, partial fanout, and unlinked output never appear promoted", () => {
  const absent = good(); absent.outputs = [];
  assert.equal(verifyPromotionReadback(absent).reason, "committed_output_count_mismatch");
  const partial = good(); partial.outputs.pop();
  assert.equal(verifyPromotionReadback(partial).reason, "committed_output_count_mismatch");
  const unlinked = good(); unlinked.plans[0].platform_output_id = null;
  assert.equal(verifyPromotionReadback(unlinked).reason, "committed_plan_fk_missing");
});

test("existing outputs missing PRO links must not be regenerated or falsely accepted", () => {
  const g = good(); g.plans[1].platform_output_id = null;
  assert.equal(verifyPromotionReadback(g).ok, false);
  const swapped = good(); swapped.plans[0].platform_output_id = "po-2";
  assert.equal(verifyPromotionReadback(swapped).reason, "platform_type_or_profile_mismatch");
  const duplicate = good(); duplicate.plans[1].platform_output_id = "po-1";
  assert.equal(verifyPromotionReadback(duplicate).reason, "missing_or_duplicate_output_link");
});

test("reject foreign parent, foreign output profile, wrong output type and extra rows", () => {
  const parent = good(); parent.content.production_request_id = "other-request";
  assert.equal(verifyPromotionReadback(parent).reason, "parent_owner_mismatch");
  const pro = good(); pro.plans[1].production_request_id = "other-request";
  assert.equal(verifyPromotionReadback(pro).reason, "plan_request_owner_mismatch");
  const po = good(); po.outputs[0].content_profile_id = "other-profile";
  assert.equal(verifyPromotionReadback(po).reason, "platform_type_or_profile_mismatch");
  const format = good(); format.outputs[0].studio_output_type = "Story";
  assert.equal(verifyPromotionReadback(format).reason, "platform_type_or_profile_mismatch");
  const extra = good(); extra.outputs.push({ ...extra.outputs[0], id:"po-3" });
  assert.equal(verifyPromotionReadback(extra).reason, "committed_output_count_mismatch");
  const none = good(); none.expected = 0;
  assert.equal(verifyPromotionReadback(none).reason, "invalid_expected_count");
});

test("promotion gates Promoted mutation on full committed FK readback", () => {
  const code = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  const start = code.indexOf("export async function finalizeProductionRequestPromotion(");
  const end = code.indexOf("/*__STUDIO_WORKER_END:finalizeProductionRequestPromotion__*/", start);
  assert.ok(start >= 0 && end > start);
  const section = code.slice(start, end);
  const fanout = section.indexOf("assertProductionRequestFanoutComplete(outputFanout)");
  const readback = section.indexOf("await readCommittedPromotionFanout(");
  const promoted = section.indexOf('Request_Status: "Promoted"');
  assert.ok(fanout >= 0 && readback > fanout && promoted > readback);
  assert.match(section, /if \(!committed\?\.ok\).*throw new HttpError\(409,/s);
  assert.doesNotMatch(section, /sendToMeta|publishNow|approveAll/);
});

test("partial handoff resumes five missing destinations without rejecting the existing one", () => {
  const source = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  const start = source.indexOf("export function assertProductionRequestFanoutComplete(");
  const end = source.indexOf("/*__STUDIO_WORKER_END:assertProductionRequestFanoutComplete__*/", start);
  assert.ok(start >= 0 && end > start);
  const check = vm.runInNewContext(source.slice(start, end).replace(/^export /, "") +
    "\nassertProductionRequestFanoutComplete", {HttpError: class extends Error {
      constructor(status, message) { super(message); this.status = status; }
    }});
  const base = {enabled_output_count:6, blocked_count:0, remaining:0};
  assert.doesNotThrow(() => check({...base, routed_count:5, previously_linked_count:1}));
  assert.doesNotThrow(() => check({...base, routed_count:4, previously_linked_count:2}));
  assert.doesNotThrow(() => check({...base, routed_count:0, previously_linked_count:6, already:true}));
  assert.doesNotThrow(() => check({...base, routed_count:6, previously_linked_count:0}));
  assert.throws(() => check({...base, routed_count:4, previously_linked_count:1}), /incomplete/);
  assert.throws(() => check({...base, routed_count:5, previously_linked_count:2}), /incomplete/);
  assert.throws(() => check({...base, routed_count:5, previously_linked_count:1, blocked_count:1}), /incomplete/);
  assert.throws(() => check({...base, routed_count:5, previously_linked_count:1, remaining:1}), /incomplete/);
  assert.throws(() => check({...base, routed_count:6, previously_linked_count:-1}), /incomplete/);
  // Attempt accounting is never sufficient: absent committed FKs still fail.
  const unlinked = good(); unlinked.plans[0].platform_output_id = null;
  assert.equal(verifyPromotionReadback(unlinked).ok, false);
  assert.match(source, /const previously_linked_count = outputRows.length - candidates.length/);
  assert.match(source, /routed_count:routed,previously_linked_count/);
});

test("finished Publish Now can read exact legacy IDs from typed PRO foreign keys", () => {
  const row = {airtable_record_id:"rec00000000000001", enabled:true, platform:"Facebook",
    output_type:"Reel", platform_output_id:"po-uuid", content_item_id:"ci-uuid",
    platform_outputs:{id:"po-uuid",airtable_record_id:"rec00000000000002",
      content_item_id:"ci-uuid",platform:"Facebook",studio_output_type:"Reel"},
    content_items:{id:"ci-uuid",airtable_record_id:"rec00000000000003"}};
  const f = airtableShapedProOutputFromSupabase(row).fields;
  assert.equal(f.Platform_Output_Exists,true);
  assert.deepEqual(f.Platform_Output,["rec00000000000002"]);
  assert.deepEqual(f.Content_Item,["rec00000000000003"]);
  for(const wrong of [{id:"wrong"},{content_item_id:"wrong"},{platform:"Instagram"},{studio_output_type:"Story"}]){
    assert.deepEqual(airtableShapedProOutputFromSupabase({...row,platform_outputs:{...row.platform_outputs,...wrong}}).fields.Platform_Output,[]);
  }
  assert.deepEqual(airtableShapedProOutputFromSupabase({...row,platform_outputs:null}).fields.Platform_Output,[]);
  assert.deepEqual(airtableShapedProOutputFromSupabase({...row,content_items:{...row.content_items,id:"wrong"}}).fields.Content_Item,[]);
});

test("City Island verified retired Reel is excluded without hiding any other extra row",()=>{
  const g=good();
  const requestId="773aae0c-89eb-443d-b738-19f63a05b3e3",contentId="8becb054-6751-40be-ac01-79015a134706",retiredId="d9a296c4-38c9-424b-adeb-430d094005c1";
  const receipt={schema:"studio.city-island-format-recovery.1",request_id:requestId,content_id:contentId,retired_output_id:retiredId};
  g.request={id:requestId,publish_status:{City_Island_4522_Recovery:receipt}};
  g.content={...g.content,id:contentId,production_request_id:requestId};
  g.plans=g.plans.map(p=>({...p,production_request_id:requestId,content_item_id:contentId}));
  g.outputs=g.outputs.map(p=>({...p,content_item_id:contentId}));
  const retired={id:retiredId,airtable_record_id:"recuY71cqPtUJKH4W",output_number:11908,content_item_id:contentId,content_profile_id:g.content.content_profile_id,platform:"Instagram",studio_output_type:"Reel",output_status:"Skipped",do_not_publish:true,publish_status:"Not Ready",review_status:"Pending Review",auto_publish_enabled:false,publish_retry_eligible:false,error_messages:{Studio_4522_Retirement:receipt}};
  assert.equal(verifyPromotionReadback({...g,outputs:[...g.outputs,retired]}).ok,true);
  for(const change of [{id:"different"},{output_status:"In Production"},{do_not_publish:false},{published_at:"2026-12-12"},{platform_publish_response:{}},{remotion_job_id:"job"},{publish_retry_eligible:true},{scheduled_post_date:"2026-12-13"},{error_messages:{}}]){
    assert.equal(verifyPromotionReadback({...g,outputs:[...g.outputs,{...retired,...change}]}).ok,false);
  }
  assert.equal(verifyPromotionReadback({...g,request:{...g.request,publish_status:{}},outputs:[...g.outputs,retired]}).ok,false);
  assert.equal(verifyPromotionReadback({...g,outputs:[...g.outputs,retired,{...retired,id:"unexpected"}]}).ok,false);
  assert.equal(verifyPromotionReadback({...g,plans:g.plans.map((p,i)=>i? p:{...p,platform_output_id:retiredId}),outputs:[...g.outputs,retired]}).ok,false);
});
