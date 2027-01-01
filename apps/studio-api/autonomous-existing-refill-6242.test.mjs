import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { planAutonomousHourIdeas } from "./autonomous-produce.mjs";
import { pipelineRefreshReceipt } from "./autonomous-refill-receipt.mjs";

const sources = [4, 6].map(n => readFileSync(new URL("./worker-functions-0" + n + ".mjs", import.meta.url), "utf8"));
function extract(name) {
  for (const source of sources) {
    const start = source.indexOf("export async function " + name + "(");
    if (start === -1) continue;
    const end = source.indexOf("/*__STUDIO_WORKER_END:" + name + "__*/", start);
    assert.ok(end > start, name);
    return source.slice(start, end).replace("export async function", "async function");
  }
  throw Error("Missing " + name);
}
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const f = (row, key) => row?.fields?.[key];

test("6242: the hourly plan needs five distinct same-place originals, never new-media or loose fillers", () => {
  const photos = Array.from({length: 6}, (_, i) => ({
    id: "recPhoto" + i, drive_id: "drive" + i, location: "Millennium Park", name: "Photo " + i + ".jpeg"
  }));
  assert.deepEqual(planAutonomousHourIdeas(photos.slice(0, 4)), []);
  assert.deepEqual(planAutonomousHourIdeas(photos.map(p => ({...p, location: "Chicago"}))), []);
  assert.deepEqual(planAutonomousHourIdeas(photos.map(p => ({...p, drive_id: "same"}))), []);
  assert.deepEqual(planAutonomousHourIdeas(photos.map((p, i) => ({...p, location: i < 4 ? "Millennium Park" : "Navy Pier"}))), []);
  assert.deepEqual(planAutonomousHourIdeas(photos.map(p => ({...p, name: "photo__1080x1920__variant.jpg"}))), []);
  const [one] = planAutonomousHourIdeas(photos);
  assert.equal(one.pipeline_refresh, true);
  assert.equal(one.needs_assets, false);
  assert.equal(one.media_asset_ids.length, 6);
});
test("6242: an insufficient refill cannot reach duplicate detection or persistence", async () => {
  const create = runInNewContext(extract("createAutonomousIdea") + "\ncreateAutonomousIdea", { HttpError, AUTONOMOUS_RELATED_STILL_MIN: 5 });
  await assert.rejects(create({}, {id:"recProfile"}, {pipeline_refresh:true, media_asset_ids:["recOnly"]}), /requires enough existing images/);
});
test("6242: catalog scopes to the exact profile, excludes unknown rights, and never falls back to an unverified library", async () => {
  const good = {id:"rec1", fields:{Media_Class:"Image",Asset_Role:"Raw Photo",Content_Profile:["rec12345678901234"],Classification_Status:"Classified",Raw_Source_Eligibility:"Eligible",
    Asset_Status:"Available",Active:true,Rights_Status:"Owned",Location:"Navy Pier","Google Drive File ID":"drive1"}};
  const bad = {id:"rec2", fields:{...good.fields,Rights_Status:null}};
  let fallback=0, options;
  const globals = {
    autonomousPreferredSubject: () => "", readLibraryCrossScopeSetting: async () => {throw Error("not consulted");},
    mediaAssetProfileScopeForId: async (_e, id, opts) => {assert.equal(id,"rec12345678901234");assert.equal(opts.crossScope,false);return "";},
    studioSupabaseConfigured: () => true, studioAssetsReadSource: () => "supabase",
    AUTONOMOUS_LIBRARY_SCAN_CAP:500, listSupabaseAssetLibraryRecords: async (_e, opts) => {options=opts;return {records:[good,bad]};},
    listRecords: async () => {fallback++;return [good];}, ideaLibraryIsEligibleImage: () => true,
    f, googleDriveFileId: r => f(r,"Google Drive File ID"), ideaLibraryIntakeDate: () => null, console:{warn(){}},
  };
  const run = () => runInNewContext(extract("harvestAutonomousLibraryCatalog") + "\nharvestAutonomousLibraryCatalog", globals);
  const rows = await run()({}, "", "rec12345678901234", {refillOnly:true});
  assert.equal(rows.length,1);assert.equal(rows[0].drive_id,"drive1");assert.equal(options.profileId,"rec12345678901234");assert.equal(options.automaticOriginalPhotos,true);assert.equal(fallback,0);
  globals.listSupabaseAssetLibraryRecords = async () => {throw Error("unavailable");};
  await assert.rejects(run()({}, "", "rec12345678901234", {refillOnly:true}), /unavailable/);
  assert.equal(fallback,0);
});
function runner(run) {
  const calls=[];
  const fn = runInNewContext(extract("studioIdeaRunPythonBatch") + "\nstudioIdeaRunPythonBatch", {
    HttpError, pipelineRefreshReceipt, studioIdeaUpdateBatch:async (_e,_id,p)=>calls.push(p),
    item4PulsePipelineStage:async (_e,_s,o)=>{calls.push(o.extra);return {response:{ok:true},payload:{details:{run}}};},
    studioIdeaStartPhotoListening:async (_e,_a,ids)=>{calls.push({listening:ids});return [];},
  });
  return {calls, fn};
}
test("6242: cadence asks only existing; genuine zero and partial inventories are settled without replacement exploration", async () => {
  for (const run of [
    {asset_sourcing_mode:"existing",processed:false,reason:"no_eligible_existing_photos"},
    {asset_sourcing_mode:"existing",processed:true,created_count:1,created_record_ids:["recOne"],insufficient_existing_photos:3},
  ]) {
    const {fn,calls}=runner(run);
    const out=await fn({}, {}, {id:"recProfile"}, {id:"recBatch"}, 5, "Balanced", "existing", {pipelineRefresh:true});
    assert.equal(out.created,run.created_count||0);
    assert.equal(calls.find(x=>x.asset_sourcing_mode).asset_sourcing_mode,"existing");
    assert.equal(calls.at(-1).Status,"Complete");assert.equal(calls.at(-1).Generated_Count,out.created);
    assert.ok(out.shortfallReason);
  }
});
test("6242: wrong mode, unavailable inventory or ambiguous receipt fails closed, manual generation is unaffected", async () => {
  for(const run of [
    {asset_sourcing_mode:"balanced",processed:true,created_count:5,created_record_ids:["rec1","rec2","rec3","rec4","rec5"]},
    {asset_sourcing_mode:"existing",processed:false,reason:"existing_photo_inventory_unavailable"},
    {asset_sourcing_mode:"existing",processed:true,created_count:1,created_record_ids:["recOne"],retry_requires_reconciliation:true},
  ]) {
    const {fn,calls}=runner(run);
    await assert.rejects(fn({}, {}, {id:"recProfile"}, {id:"recBatch"}, 5,"Balanced","existing",{pipelineRefresh:true}));
    assert.ok(!calls.some(x=>x.Status==="Complete"));
  }
  const {fn,calls}=runner({asset_sourcing_mode:"balanced",processed:true,created_count:1,created_record_ids:["rec1"]});
  await assert.rejects(fn({}, {}, {id:"recProfile"}, {id:"recBatch"}, 1,"Balanced","balanced",{pipelineRefresh:true}),/requires existing/);
  assert.equal(calls.length,0);
  assert.equal((await fn({}, {}, {id:"recProfile"}, {id:"recBatch"}, 1,"Balanced","balanced")).created,1);
});
