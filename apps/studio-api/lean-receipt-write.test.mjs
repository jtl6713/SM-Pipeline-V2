import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  leanReceiptExpectedTyped,
  readSupabaseExactOutputFamily,
  readSupabaseExactMediaFamily,
  studioSideTableRead,
  mergeScannedReceiptWrite,
  patchOutputReceipts,
  scannedReceiptConflict,
} from "./supabase-pipeline-reads.mjs";

const BASE = "https://example.supabase.co";
const ID = "rec12345678901234";
const SCANNED = {
  airtable_record_id: ID,
  published_at: null,
  platform_post_url: null,
  do_not_publish: false,
  publish_hold_reason: null,
  review_status: "Approved",
  output_status: "Approved for Publishing",
  publish_status: "Ready to Schedule",
  auto_publish_enabled: true,
  scheduled_post_date: "2026-12-18T22:30:00.000Z",
};

test("lean receipt merge keeps historical keys and concurrent stored values", () => {
  const stored = {
    Publish_Error_Stage: "FBS3_FINISH",
    Studio_3466_Owner_Creative_Copy_Repair_v1: { audit: "keep" },
    Concurrent_Receipt: { at: "later" },
    Unchanged: "scan",
  };
  const scanned = {
    Publish_Error_Stage: "FBS3_FINISH",
    Unchanged: "scan",
    Removed_By_Heal: "yes",
  };
  const written = {
    Publish_Error_Stage: "",
    Unchanged: "scan",
    Studio_Heal_Receipt: { ok: true },
  };
  assert.deepEqual(mergeScannedReceiptWrite(stored, scanned, written), {
    Publish_Error_Stage: "",
    Studio_3466_Owner_Creative_Copy_Repair_v1: { audit: "keep" },
    Concurrent_Receipt: { at: "later" },
    Unchanged: "scan",
    Studio_Heal_Receipt: { ok: true },
  });
});

test("lean receipt write merges changed keys and returns only the record id", async (t) => {
  const calls = [];
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async (raw, init = {}) => {
    const uri = new URL(raw);
    calls.push({ method: init.method || "GET", url: uri, body: init.body ? JSON.parse(init.body) : null, prefer: init.headers?.Prefer || "" });
    assert.equal(uri.pathname, "/rest/v1/rpc/studio_lean_receipt_write");
    assert.equal(uri.searchParams.get("select"), null);
    return Response.json(ID);
  };
  const patched = await patchOutputReceipts(
    { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "test" },
    "platform_outputs?airtable_record_id=eq." + ID + "&published_at=is.null",
    {
      method: "PATCH",
      scannedBag: { Publish_Error_Stage: "old", FB_Slideshow_Status: "Ready to Render" },
      scannedRow: SCANNED,
      body: { error_messages: { Publish_Error_Stage: "", Heal: true, FB_Slideshow_Status: "Ready to Render" }, updated_at: "now", publish_status: "Ready to Publish" },
    },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls.filter((call) => call.method === "GET").length, 0);
  assert.doesNotMatch(calls[0].prefer, /return=representation/);
  assert.deepEqual(patched, [{ airtable_record_id: ID }]);
  assert.equal(Object.hasOwn(patched[0], "error_messages"), false);
  assert.deepEqual(calls[0].body.p_error_set, { Publish_Error_Stage: "", Heal: true });
  assert.deepEqual(calls[0].body.p_expected_present, {
    Publish_Error_Stage: "old",
    FB_Slideshow_Status: "Ready to Render",
  });
  assert.equal(calls[0].body.p_expected_absent[0], "Heal");
  for (const key of [
    "Studio_Publish_Dispatch_Count",
    "Publish_Attempt_Count",
    "YouTube_Video_ID",
    "YouTube_Upload_Job_ID",
    "Platform_Post_ID",
  ]) {
    assert.equal(calls[0].body.p_expected_absent.includes(key), true, key);
  }
  assert.equal(calls[0].body.p_expected_absent.includes("FB_Slideshow_Status"), false);
  assert.equal(calls[0].body.p_expected_typed.publish_status, "Ready to Schedule");
  assert.equal(calls[0].body.p_expected_typed.published_at, null);
  assert.equal(calls[0].body.p_expected_typed.do_not_publish, false);
  assert.equal(calls[0].body.p_columns.publish_status, "Ready to Publish");
  assert.equal(Object.hasOwn(calls[0].body.p_columns, "error_messages"), false);
  const migration = readFileSync(new URL("./migrations/20261218_lean_receipt_eligibility_fence.sql", import.meta.url), "utf8");
  assert.match(migration, /RETURNING stored\.airtable_record_id/);
  assert.match(migration, /studio_lean_receipt_typed_matches/);
  assert.match(migration, /publish_hold_reason/);
  assert.match(migration, /ig_carousel_status/);
  assert.match(migration, /youtube_stage/);
  assert.match(migration, /render_status/);
  assert.doesNotMatch(migration, /SELECT \*/);
});

test("a changed scanned key conflicts instead of overwriting the newer stored value", async (t) => {
  assert.equal(scannedReceiptConflict(
    { Publish_Error_Stage: "newer" },
    { Publish_Error_Stage: "old" },
    { Publish_Error_Stage: "" },
  ), "Publish_Error_Stage");
  const calls = [];
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async (raw, init = {}) => {
    calls.push(init.method || "GET");
    assert.match(String(raw), /rpc\/studio_lean_receipt_write/);
    return Response.json(null);
  };
  const patched = await patchOutputReceipts(
    { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "test" },
    "platform_outputs?airtable_record_id=eq." + ID,
    {
      method: "PATCH",
      scannedBag: { Publish_Error_Stage: "old" },
      scannedRow: SCANNED,
      body: { error_messages: { Publish_Error_Stage: "" } },
    },
  );
  assert.equal(patched, null);
  assert.deepEqual(calls, ["POST"]);
});

test("a zero-row lean receipt write is a conflict", async (t) => {
  const calls = [];
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async (raw, init = {}) => {
    calls.push(init.method || "GET");
    assert.match(String(raw), /rpc\/studio_lean_receipt_write/);
    const body = JSON.parse(init.body);
    assert.deepEqual(body.p_expected_present, { Publish_Error_Stage: "old" });
    assert.equal(body.p_expected_typed.review_status, "Approved");
    return Response.json(null);
  };
  const patched = await patchOutputReceipts(
    { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "test" },
    "platform_outputs?airtable_record_id=eq." + ID,
    {
      method: "PATCH",
      scannedBag: { Publish_Error_Stage: "old" },
      scannedRow: SCANNED,
      body: { error_messages: { Publish_Error_Stage: "" } },
    },
  );
  assert.equal(patched, null);
  assert.deepEqual(calls, ["POST"]);
});

test("lean receipt writes fail closed before any database call", async (t) => {
  const calls = [];
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async () => {
    calls.push("fetch");
    return Response.json(ID);
  };
  await assert.rejects(
    () => patchOutputReceipts(
      { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "test" },
      "platform_outputs?airtable_record_id=eq." + ID + "&render_status=neq.Rendered",
      { method: "PATCH", scannedBag: {}, scannedRow: { ...SCANNED, render_status: "Rendered" }, body: { error_messages: {} } },
    ),
    /rejected path filter render_status/,
  );
  await assert.rejects(
    () => patchOutputReceipts(
      { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "test" },
      "platform_outputs?airtable_record_id=eq." + ID,
      { method: "PATCH", scannedBag: {}, scannedRow: { ...SCANNED, publish_hold_reason: undefined }, body: { error_messages: {} } },
    ),
    /missing expected publish_hold_reason/,
  );
  const missingHold = { ...SCANNED };
  delete missingHold.publish_hold_reason;
  assert.throws(
    () => leanReceiptExpectedTyped("platform_outputs?airtable_record_id=eq." + ID, missingHold),
    /missing expected publish_hold_reason/,
  );
  assert.throws(
    () => leanReceiptExpectedTyped(
      "platform_outputs?airtable_record_id=eq." + ID + "&youtube_stage=eq.YT2",
      { ...SCANNED, youtube_stage: "YT0" },
    ),
    /path filter youtube_stage does not match/,
  );
  assert.deepEqual(calls, []);
});

test("a YT2 heal fences missing dispatch and attempt keys on the same write", async (t) => {
  const calls = [];
  const before = globalThis.fetch;
  t.after(() => { globalThis.fetch = before; });
  globalThis.fetch = async (raw, init = {}) => {
    const uri = new URL(raw);
    calls.push({ method: init.method || "GET", url: uri, body: init.body ? JSON.parse(init.body) : null });
    assert.equal(uri.pathname, "/rest/v1/rpc/studio_lean_receipt_write");
    return Response.json(ID);
  };
  const scanned = {
    ...SCANNED,
    youtube_stage: "YT2",
    render_status: "Rendered",
    platform: "YouTube",
    platform_output_type: "YouTube Short",
  };
  const scannedBag = { YouTube_Stage: "YT2" };
  await patchOutputReceipts(
    { SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: "test" },
    "platform_outputs?airtable_record_id=eq." + ID + "&published_at=is.null&youtube_stage=eq.YT2",
    {
      method: "PATCH",
      scannedBag,
      scannedRow: scanned,
      body: {
        youtube_stage: null,
        error_messages: {
          YouTube_Stage: "",
          YouTube_Upload_Job_ID: "",
          YouTube_Video_ID: "",
          Studio_YouTube_Stale_Yt2_Virgin_Heal_v1: { prior_youtube_stage: "YT2" },
        },
      },
    },
  );
  assert.equal(calls.length, 1);
  assert.equal(calls.filter((call) => call.method === "GET").length, 0);
  assert.equal(calls[0].body.p_expected_present.YouTube_Stage, "YT2");
  for (const key of [
    "Studio_Publish_Dispatch_Count",
    "Publish_Attempt_Count",
    "YouTube_Upload_Job_ID",
    "YouTube_Video_ID",
  ]) {
    assert.equal(calls[0].body.p_expected_absent.includes(key), true, key);
  }
  const projection = readFileSync(new URL("./migrations/20261218_home_overview_lean_receipts_3289.sql", import.meta.url), "utf8");
  for (const key of ["Studio_Publish_Dispatch_Count", "Publish_Attempt_Count", "YouTube_Video_ID", "YouTube_Upload_Job_ID", "Platform_Post_ID"]) {
    assert.doesNotMatch(projection, new RegExp(key));
  }
});

test("recovery scans use lean receipts and exact action reads stay full", () => {
  const files = [
    "fb-reel-ready-public-heal.mjs",
    "tiktok-emailed-handoff-home-heal.mjs",
    "youtube-stale-yt2-virgin-heal.mjs",
    "stale-music-duration-hold-heal.mjs",
    "stale-missing-slideshow-heal.mjs",
    "carousel-parent-ready-restore.mjs",
    "carousel-failed-parent-recreate.mjs",
    "carousel-failed-parent-child-recreate.mjs",
    "carousel-ap1c-image-url-heal.mjs",
    "predue-hygiene.mjs",
    "r4-typed-metadata-recovery.mjs",
  ];
  for (const file of files) {
    const source = readFileSync(new URL("./" + file, import.meta.url), "utf8");
    assert.match(source, /error_messages:studio_home_overview_error_messages/, file);
    assert.doesNotMatch(source, /"error_messages"/, file);
  }
  for (const file of [
    "fb-reel-ready-public-heal.mjs",
    "tiktok-emailed-handoff-home-heal.mjs",
    "youtube-stale-yt2-virgin-heal.mjs",
    "stale-music-duration-hold-heal.mjs",
    "stale-missing-slideshow-heal.mjs",
    "carousel-parent-ready-restore.mjs",
    "carousel-failed-parent-recreate.mjs",
    "carousel-failed-parent-child-recreate.mjs",
    "carousel-ap1c-image-url-heal.mjs",
  ]) {
    const source = readFileSync(new URL("./" + file, import.meta.url), "utf8");
    assert.match(source, /patchOutputReceipts/, file);
    assert.match(source, /scannedRow: row/, file);
    for (const column of [
      "do_not_publish",
      "publish_hold_reason",
      "review_status",
      "output_status",
      "publish_status",
      "auto_publish_enabled",
      "scheduled_post_date",
      "published_at",
      "platform_post_url",
    ]) {
      assert.match(source, new RegExp(`"${column}"`), `${file} ${column}`);
    }
  }
  const finish = readFileSync(new URL("./facebook-saved-finish-cron.mjs", import.meta.url), "utf8");
  assert.match(finish, /listColumns/);
  assert.match(finish, /select="\+columns\+"/);
  const approval = readFileSync(new URL("./factory-supabase-approval.mjs", import.meta.url), "utf8");
  assert.match(approval, /"error_messages", "updated_at"/);
  const reads = readFileSync(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");
  assert.match(reads, /error_messages:studio_home_overview_error_messages,content_item_id/);
});

test("AP1C guarded receipt writes fence exact lock and package evidence without expanding other lanes",async(t)=>{
 const prior=globalThis.fetch;const calls=[];t.after(()=>{globalThis.fetch=prior;});
 globalThis.fetch=async(_url,init)=>{calls.push(JSON.parse(init.body));return Response.json(ID);};
 const args={method:"PATCH",scannedBag:{IG_Carousel_Package_Revision:"rev1"},scannedRow:SCANNED,
  body:{error_messages:{IG_Carousel_Package_Revision:"rev1",Healed:true}},
  guardReceiptKeys:["Publish_Locked_By","IG_Carousel_Package_Revision","Studio_Review_Hold_ID","SM_Creative_QA_Hold_2593","IG_Carousel_Parent_Poll_Attempt_Count"]};
 assert.deepEqual(await patchOutputReceipts({SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:"test"},
   "platform_outputs?airtable_record_id=eq."+ID,args),[{airtable_record_id:ID}]);
 assert.equal(calls[0].p_expected_present.IG_Carousel_Package_Revision,"rev1");
 for(const key of ["Publish_Locked_By","Studio_Review_Hold_ID","SM_Creative_QA_Hold_2593","IG_Carousel_Parent_Poll_Attempt_Count"])assert.ok(calls[0].p_expected_absent.includes(key));
 await assert.rejects(()=>patchOutputReceipts({SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:"test"},
   "platform_outputs?airtable_record_id=eq."+ID,{...args,guardReceiptKeys:["unknown"]}),/rejected additional guard key/);
 assert.equal(calls.length,1);
});

test("exact six-output family is one bounded indexed read with unchanged individual proof shape", async t => {
  const ids=Array.from({length:6},(_,i)=>"rec"+String(i+1).padStart(14,"0"));
  const env={SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:"test",STUDIO_WRITE_SOURCE:"supabase",AIRTABLE_OUTPUT_TABLE_ID:"tblOutputs"};
  const rows=ids.map((id,i)=>({airtable_record_id:id,output_number:110+i,platform:i%2?"Facebook":"Instagram",
    studio_output_type:i<2?"Story":"Reel",output_status:"Ready for Review",render_status:"Rendered",review_status:"Pending Review",
    publish_status:"Not Ready",do_not_publish:i===0,publish_hold_reason:i===0?"Owner hold":null,
    selected_assets:[{id:"asset-"+i}],error_messages:{Studio_Output_Notes:"preserve",Publish_Hold_Reason:"stale",Studio_Review_Package_Receipt:{ok:true}},
    content_items:{airtable_record_id:"rec00000000000099",content_number:99,content_title:"Fixture"},
    content_profiles:{airtable_record_id:"rec00000000000098"}}));
  const paths=[];
  t.mock.method(globalThis,"fetch",async url=>{
    const u=new URL(url); paths.push(u);
    assert.equal(u.pathname,"/rest/v1/platform_outputs");
    const filter=u.searchParams.get("airtable_record_id");
    const result=filter.startsWith("in.")?[...rows].reverse():rows.filter(r=>filter==="eq."+r.airtable_record_id);
    return new Response(JSON.stringify(result),{status:200});
  });
  const batch=await readSupabaseExactOutputFamily(env,ids);
  assert.equal(paths.length,1);
  assert.equal(paths[0].searchParams.get("airtable_record_id"),"in.("+ids.join(",")+")");
  assert.equal(paths[0].searchParams.get("limit"),"6");
  assert.deepEqual(batch.map(r=>r.id),ids);
  const individual=await Promise.all(ids.map(id=>studioSideTableRead(env,env.AIRTABLE_OUTPUT_TABLE_ID,id)));
  assert.deepEqual(batch,individual);
  assert.equal(paths.length,7);
  assert.equal(paths[0].searchParams.get("select"),paths[1].searchParams.get("select"));
  assert.equal(batch[0].fields.Publish_Hold_Reason,"Owner hold");
  assert.equal(batch[1].fields.Publish_Hold_Reason,null);
  assert.equal(batch[0].fields.Selected_Assets_JSON,JSON.stringify(rows[0].selected_assets));
});
test("exact family fails closed on duplicate, missing, unrelated and transport results",async t=>{
  const ids=["rec00000000000001","rec00000000000002"];
  const env={SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:"test",STUDIO_WRITE_SOURCE:"supabase"};
  let result=[],calls=0,status=200;
  t.mock.method(globalThis,"fetch",async()=>{calls++;return new Response(JSON.stringify(result),{status});});
  assert.deepEqual(await readSupabaseExactOutputFamily(env,[]),[]);
  for(const bad of [[ids[0],ids[0]],["recBAD"],Array.from({length:21},(_,i)=>"rec"+String(i+1).padStart(14,"0"))])
    await assert.rejects(readSupabaseExactOutputFamily(env,bad),/identity is invalid/);
  await assert.rejects(readSupabaseExactOutputFamily({},ids),/unavailable/);
  assert.equal(calls,0);
  for(const malformed of [[],[{airtable_record_id:ids[0]}], [{airtable_record_id:ids[0]},{airtable_record_id:ids[0]}],
      [{airtable_record_id:ids[0]},{airtable_record_id:"rec00000000000009"}],{error:"invalid"}]){
    result=malformed;
    await assert.rejects(readSupabaseExactOutputFamily(env,ids),/incomplete|mismatch/);
  }
  status=503;result={error:"unavailable"};
  await assert.rejects(readSupabaseExactOutputFamily(env,ids),/503/);
  assert.equal(calls,6);
});

test("exact ten-image media family uses one indexed read and unchanged canonical projection",async t=>{
 const ids=Array.from({length:10},(_,i)=>"rec"+String(i+1).padStart(14,"0"));
 const env={SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:"test",STUDIO_WRITE_SOURCE:"supabase",STUDIO_PHASE6_WRITE_SOURCE:"supabase",AIRTABLE_MEDIA_TABLE_ID:"tblMedia"};
 const rows=ids.map((id,i)=>({airtable_record_id:id,asset_name:"Original "+i,media_class:"Image",asset_role:"Raw Photo",
   active:true,do_not_use:i===1,asset_status:"Available",google_drive_file_id:"drive-"+i,
   mk_content_profile_airtable_id:"rec00000000000099",mk_rights_status:i===2?"Unknown":"Owned",mk_classification_status:"Classified"}));
 const paths=[];
 t.mock.method(globalThis,"fetch",async url=>{
  const u=new URL(url);paths.push(u);assert.equal(u.pathname,"/rest/v1/media_assets");
  const filter=u.searchParams.get("airtable_record_id"),result=filter.startsWith("in.")?[...rows].reverse():rows.filter(r=>filter==="eq."+r.airtable_record_id);
  return Response.json(result);
 });
 const result=await readSupabaseExactMediaFamily(env,ids);
 assert.equal(paths.length,1);assert.equal(paths[0].searchParams.get("airtable_record_id"),"in.("+ids.join(",")+")");
 assert.equal(paths[0].searchParams.get("limit"),"10");assert.deepEqual(result.map(a=>a.id),ids);
 const individual=await Promise.all(ids.map(id=>studioSideTableRead(env,env.AIRTABLE_MEDIA_TABLE_ID,id)));
 assert.deepEqual(result,individual);assert.equal(paths.length,11);
 assert.equal(paths[0].searchParams.get("select"),paths[1].searchParams.get("select"));
 assert.equal(result[1].fields.Do_Not_Use,true);
 assert.equal(result[2].fields.Rights_Status,"Unknown");
});
test("media batch rejects malformed or ambiguous authority, slot-maps genuine absence and never widens",async t=>{
 const ids=["rec00000000000001","rec00000000000002"];
 const env={SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:"test",STUDIO_WRITE_SOURCE:"supabase",STUDIO_PHASE6_WRITE_SOURCE:"supabase"};
 let rows=[],calls=0,status=200;
 t.mock.method(globalThis,"fetch",async()=>{calls++;return Response.json(rows,{status});});
 assert.deepEqual(await readSupabaseExactMediaFamily(env,[]),[]);
 for(const bad of [[ids[0],ids[0]],["recBAD"],Array.from({length:51},(_,i)=>"rec"+String(i+1).padStart(14,"0"))])
   await assert.rejects(readSupabaseExactMediaFamily(env,bad),/identity is invalid/);
 await assert.rejects(readSupabaseExactMediaFamily({},ids),/unavailable/);assert.equal(calls,0);
 rows=[{airtable_record_id:ids[1]}];const result=await readSupabaseExactMediaFamily(env,ids);
 assert.equal(result[0],null);assert.equal(result[1].id,ids[1]);
 for(const invalid of [[{airtable_record_id:ids[0]},{airtable_record_id:ids[0]}],[{airtable_record_id:"rec00000000000009"}],{error:"invalid"}]){
   rows=invalid;await assert.rejects(readSupabaseExactMediaFamily(env,ids),/response invalid|identity mismatch/);
 }
 status=503;rows={error:"unavailable"};await assert.rejects(readSupabaseExactMediaFamily(env,ids),/503/);
 assert.equal(calls,5);
});
