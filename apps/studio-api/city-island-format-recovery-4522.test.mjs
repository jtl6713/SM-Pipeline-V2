import test from "node:test";
import assert from "node:assert/strict";
import { resumeCityIslandFormat4522 } from "./city-island-format-recovery-4522.mjs";
import { ownerPhotoSetPlan } from "./owner-photo-set-plan-4522.mjs";
const rid="773aae0c-89eb-443d-b738-19f63a05b3e3",cid="8becb054-6751-40be-ac01-79015a134706",oid="d9a296c4-38c9-424b-adeb-430d094005c1";
const photos=["recDVUEaQoQS0LAzY","recG9uXvaMwk6CmUk","recG8DGhWiynFnMJb","recFTAB36UJbi3V66","recVAtFIlBpd7B723","rec5znYpF5O9HljiK","recBzt5XT8P91eZjz","rec0tztuBN5voBrem"];
const plan=ownerPhotoSetPlan("Photo Set",["Instagram","Facebook","TikTok"],8);
function fixture(){
  const proof={schema:"studio.city-island-format-recovery.1",request_id:rid,content_id:cid,retired_output_id:oid,ordered_photos:photos};
  const req={id:rid,airtable_record_id:"recJ0BBYDZLaHt6G0",idea_candidate_id:"idea",request_status:"Draft",production_notes:"origin=prepare-to-review\n[factory-revision-open] by=owner-confirmed-4522",master_asset_status:"Ready",master_assets:photos.map(id=>({media_asset_record_id:id,media_kind:"photo",source:"library",google_drive_file_id:"drive"})),publish_status:{Master_Content_Type:"Photo Set",Voiceover_Mode:"No",Background_Music_Mode:"No",City_Island_4522_Recovery:proof},variant_status:"None",output_plan:{}};
  const parent={id:cid,airtable_record_id:"recAXUfUCbt9VWvhp",production_request_id:rid,content_profile_id:"profile",extras:{Content_Type:"Carousel",Include_Voiceover:"No",Include_Background_Music:"No"},voiceover_status:"Not Needed"};
  const wrong={id:oid,airtable_record_id:"recuY71cqPtUJKH4W",output_number:11908,content_item_id:cid,content_profile_id:"profile",platform:"Instagram",studio_output_type:"Reel",output_status:"Skipped",do_not_publish:true,publish_status:"Not Ready",review_status:"Pending Review",auto_publish_enabled:false,publish_retry_eligible:false,error_messages:{Studio_4522_Retirement:proof}};
  const idea={airtable_record_id:"rec0b6e1f24a7f437",status:"Promoted",payload:{Production_Content_Type:"Photo Set",Promoted_Content_Record_ID:parent.airtable_record_id,Studio_Matched_Media_Assets:photos,Production_Target_Platforms:plan.platforms}};
  const rows=[],outputs=[wrong],stages=[],receipts=new Map();
  const deps={read:async path=>path.startsWith("production_requests?")?[req]:path.startsWith("content_items?")?[parent]:path.startsWith("platform_outputs?")?outputs:path.startsWith("production_request_outputs?")?rows:[idea],
    bucket:{put:async(key,value,options)=>{if(options.onlyIf&&receipts.has(key))return null;receipts.set(key,value);return {};}},
    runnerReady:async()=>true,runStage:async stage=>stages.push(stage)};
  return {req,parent,wrong,idea,rows,outputs,stages,deps};
}
test("only reviewed exact recovery advances once per verified stage",async()=>{
  const f=fixture();
  await resumeCityIslandFormat4522(f.deps);
  await resumeCityIslandFormat4522(f.deps);
  assert.deepEqual(f.stages,["plan"]);
  f.req.output_plan={items:plan.expected};f.req.output_plan_status="Ready";
  f.rows.push(...plan.expected);
  await resumeCityIslandFormat4522(f.deps);
  assert.deepEqual(f.stages,["plan","variants"]);
  f.req.variant_status="Ready";f.req.variant_manifest={complete:true};
  await resumeCityIslandFormat4522(f.deps);
  assert.deepEqual(f.stages,["plan","variants","promote"]);
});
test("no stage with old request, broken hold, changed selection, extra output or absent runner",async()=>{
  for(const change of [
    f=>delete f.req.publish_status.City_Island_4522_Recovery,
    f=>f.req.request_status="Submitted",f=>f.wrong.do_not_publish=false,
    f=>f.req.master_assets=f.req.master_assets.slice(1),f=>f.outputs.push({id:"other"}),
    f=>f.parent.extras.Content_Type="Vertical Short Video",f=>f.parent.extras.Include_Voiceover="Yes",
    f=>f.deps.runnerReady=async()=>false,
  ]){
    const f=fixture();change(f);
    assert.ok((await resumeCityIslandFormat4522(f.deps)).skipped);
    assert.deepEqual(f.stages,[]);
  }
});


test("City Island exact continuation executes before guarded scheduler return without reopening publishing",async()=>{
  const {readFile}=await import("node:fs/promises");
  const source=await readFile(new URL("./worker.js",import.meta.url),"utf8");
  const scheduled=source.indexOf("async scheduled(event, env, ctx)");
  const recovery=source.indexOf("// #4522: continue only a separately reviewed, committed exact retirement.",scheduled);
  const guarded=source.indexOf("if (windowsOutageGuardedScheduler()) {",scheduled);
  assert.ok(scheduled>=0 && recovery>scheduled && guarded>recovery);
  assert.equal(source.indexOf("ctx.waitUntil(resumeCityIslandFormat4522(",recovery),source.lastIndexOf("ctx.waitUntil(resumeCityIslandFormat4522("));
  const lane=source.slice(recovery,guarded);
  for(const fence of ["!windowsOutageState().active","!windowsOutageProductionPaused()","!recoverySupabaseCircuitOpen()",'studioPhase6WriteSource(env) === "supabase"',"Date.now() - scheduledAt < 60000",'redirect:"manual"'])assert.ok(lane.includes(fence),fence);
  assert.ok(lane.includes("ctx.waitUntil(resumeCityIslandFormat4522("));
});


test("exact partial City Island requires returned original receipt and repairs only missing destinations once",async()=>{
  const f=fixture();
  const held={id:"f8d13bcd-14ed-4305-ba44-dd9ee10368b5",airtable_record_id:"recoo8bWtLko8elOf",output_number:11909,content_item_id:f.parent.id,content_profile_id:f.parent.content_profile_id,platform:"Instagram",studio_output_type:"Carousel",output_status:"In Production",review_status:"Pending Review",publish_status:"Not Ready",render_status:"Native Photo Route",do_not_publish:true,auto_publish_enabled:false,publish_hold_source:"pipeline",publish_hold_reason:"Recovery fanout requires separate safety verification before publishing.",error_messages:{Production_Request_Output:["recGHymjMOVmcBTdm"]}};
  f.outputs.push(held);f.req.output_plan={items:plan.expected};f.req.output_plan_status="Ready";f.req.variant_status="Ready";f.req.variant_manifest={complete:true};
  f.rows.push({airtable_record_id:"recGHymjMOVmcBTdm",platform:"Instagram",output_type:"Carousel",production_request_id:rid,enabled:true,content_item_id:cid,platform_output_id:held.id},{airtable_record_id:"recG0TMItfE3pjNON",platform:"Facebook",output_type:"Multi-Image Post",production_request_id:rid,enabled:true},{airtable_record_id:"recunFk2ueUpwVv7j",platform:"TikTok",output_type:"Multi-Photo",production_request_id:rid,enabled:true});
  const read=f.deps.read;f.deps.read=async path=>path.startsWith("studio_global_workload_leases?")?[]:read(path);
  f.deps.bucket.get=async()=>null;
  assert.equal((await resumeCityIslandFormat4522(f.deps)).skipped,"original_promotion_receipt_unsettled");
  f.deps.bucket.get=async()=>({json:async()=>({request:"recJ0BBYDZLaHt6G0",stage:"promote",status:"uncertain_no_automatic_repeat"})});
  held.do_not_publish=false;assert.ok((await resumeCityIslandFormat4522(f.deps)).skipped);held.do_not_publish=true;
  await resumeCityIslandFormat4522(f.deps);await resumeCityIslandFormat4522(f.deps);
  assert.deepEqual(f.stages,["complete-missing"]);
});


test("missing-only continuation imports its finalizer and survives a compatible Runner upgrade",async()=>{
  const {readFile}=await import("node:fs/promises");
  const source=await readFile(new URL("./worker.js",import.meta.url),"utf8");
  const start=source.indexOf("// #4522: continue only a separately reviewed, committed exact retirement.");
  const end=source.indexOf("if (windowsOutageGuardedScheduler()) {",start);
  const lane=source.slice(start,end);
  assert.match(source,/promoteProductionRequestViaI3I4,\s*finalizeProductionRequestPromotion,\s*studioNyc20261121HandoffCron,/);
  assert.ok(lane.includes('finalizeProductionRequestPromotion(env,id,idea,ctx'));
  assert.ok(!lane.includes("h.version==="));
  for(const fence of ["h.studio_native_gallery_fanout_release_4522===true",'h.studio_write_source==="supabase"',"h.supabase_pipeline_writes===true","h.workload_governor_enabled===true","h.recovery_read_only!==true"])assert.ok(lane.includes(fence),fence);
});
