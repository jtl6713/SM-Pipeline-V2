import test from "node:test";
import assert from "node:assert/strict";
import {
  PREFLIGHT_KEY, assessSchedulingPreflight, schedulingPreflightSignature,
  verifiedSchedulingPreflight, verifiedSchedulingPreflightCompact, compactSchedulingPreflightSignature, probeSchedulingMedia,
  sweepSchedulingApprovalPreflight,
} from "./scheduling-approval-preflight.mjs";
import { classifyFactoryLane, factoryCardFromRow } from "./factory-desk.mjs";

const CDN = "https://media.chicagoshining.com/";
const BASE = "https://example.supabase.co";
const stamp = "2026-11-22T04:00:00.000Z";
function output(overrides = {}) {
  return {
    id: "a1000000-0000-4000-9000-000000000001",
    airtable_record_id: "rec12345678901234",
    content_item_id: "e1000000-0000-4000-9000-000000000001",
    content_profile_id: "f1000000-0000-4000-9000-000000000001",
    platform: "TikTok", studio_output_type: "Video Draft",
    output_status: "Ready for Review", render_status: "Rendered",
    review_status: null, publish_status: null,
    do_not_publish: false, auto_publish_enabled: false, test_run_id: null,
    output_caption: "A verified Coney Island food walk. #NYC",
    studio_preview_url: CDN + "studio/previews/example/job-1.mp4",
    thumbnail_url: CDN + "studio/previews/thumbnails/cover.png",
    final_file_url: "https://drive.google.com/file/d/sample/view",
    selected_clip_count: 5, selected_assets: null, published_at: null,
    scheduled_post_date: null, studio_scheduled_at: null,
    youtube_scheduled_publish_at: null, platform_post_url: null,
    error_messages: {}, updated_at: stamp,
    ...overrides,
  };
}
// Hermetic PostgREST fixture projects only the requested JSON paths.
function preflightResponse(uri, row) {
  const select = uri.searchParams.get("select");
  if (!select?.includes("preflight_guard_0:")) return Response.json([row]);
  const projected = {};
  for (const column of select.split(",")) {
    const match = column.match(/^(\w+):(\w+)->(\w+)$/);
    if (match) projected[match[1]] = row[match[2]]?.[match[3]] ?? null;
    else projected[column] = row[column] ?? null;
  }
  assert.ok(!Object.hasOwn(projected, "selected_assets"));
  assert.ok(!Object.hasOwn(projected, "error_messages"));
  return Response.json([projected]);
}

function mediaFetch(url) {
  const mime = url.endsWith(".mp4") ? "video/mp4" : "image/png";
  return Promise.resolve(new Response(new Uint8Array([1,2,3,4]), {
    status: 206, headers: { "Content-Type": mime },
  }));
}

test("#2618: finished unheld output is prepared but never authorized for publishing", async () => {
  const row = output();
  const readiness = assessSchedulingPreflight(row);
  assert.equal(readiness.ready, true);
  assert.equal(readiness.media.length, 2);
  assert.equal((await probeSchedulingMedia(readiness, mediaFetch)).ok, true);
  assert.equal(verifiedSchedulingPreflight(row), false, "metadata alone is not a verified preflight");
  const verified = structuredClone(row);
  verified.error_messages[PREFLIGHT_KEY] = {
    status: "verified", signature: readiness.signature, requires_human_approval: true,
    publishing_authorized: false, scheduling_authorized: false,
  };
  assert.equal(verifiedSchedulingPreflight(verified), true);
  assert.equal(verifiedSchedulingPreflight({ ...verified, output_caption: "changed after QA" }), false);
  assert.equal(verifiedSchedulingPreflight({ ...verified, do_not_publish: true }), false);
  assert.equal(verifiedSchedulingPreflight({ ...verified, scheduled_post_date: stamp }), true,
    "an unapproved provisional date does not invalidate previously verified media");
  assert.equal(verifiedSchedulingPreflight({ ...verified, studio_scheduled_at: stamp }), false);
  assert.equal(verifiedSchedulingPreflight({ ...verified, youtube_scheduled_publish_at: stamp }), false);
  assert.equal(verifiedSchedulingPreflight({ ...verified, review_status: "Approved" }), false);
});

test("#2618: exact historical holds, old schedules, missing captions, and unfinished renders fail closed", () => {
  const blocked = [
    [output({do_not_publish:true}), "publishing_or_recovery_hold"],
    [output({auto_publish_enabled:true}), "publishing_or_recovery_hold"],
    [output({error_messages:{Publish_Locked_At:stamp}}), "historical_provider_or_review_hold"],
    [output({error_messages:{Studio_Publish_Dispatch_At:stamp}}), "historical_provider_or_review_hold"],
    [output({published_at:stamp}), "existing_schedule_or_provider_operation"],
    [output({studio_scheduled_at:stamp}), "existing_schedule_or_provider_operation"],
    [output({youtube_scheduled_publish_at:stamp}), "existing_schedule_or_provider_operation"],
    [output({scheduled_post_date:"not-a-date"}), "invalid_provisional_scheduled_date"],
    [output({publish_status:"Scheduled"}), "review_or_publication_state"],
    [output({error_messages:{Studio_Publish_Dispatch_Count:1}}), "historical_provider_or_review_hold"],
    [output({review_status:"Approved"}), "review_or_publication_state"],
    [output({output_caption:""}), "caption_missing"],
    [output({render_status:"Waiting in Render Queue"}), "render_incomplete"],
    [output({final_file_url:null}), "render_final_file_missing"],
    [output({studio_preview_url:"https://evil.test/video.mp4"}), "public_preview_or_cover_missing"],
    [output({test_run_id:"test-123"}), "test_output"],
    [output({content_item_id:null}), "unverified_output_ownership"],
  ];
  for (const [row, reason] of blocked) {
    assert.deepEqual(assessSchedulingPreflight(row), {ready:false,reason});
  }
});

test("#2618: native photo set requires real count and consistent source URLs", () => {
  const row=output({
    platform:"Facebook",studio_output_type:"Multi-Image Post",render_status:"Native Photo Route",
    final_file_url:null,studio_preview_url:CDN+"studio/previews/photo.png", selected_clip_count:2,
    selected_assets:{selected_clips:[{url:CDN+"source-a.png"},{url:CDN+"source-b.png"}]},
  });
  assert.equal(assessSchedulingPreflight(row).ready,true);
  assert.equal(assessSchedulingPreflight(row).media.length,4,"all native source bytes are required");
  assert.equal(assessSchedulingPreflight({...row,selected_assets:null}).reason,"native_photo_manifest_mismatch");
  const compact={...row,selected_assets:null,
    error_messages:{[PREFLIGHT_KEY]:{
      status:"verified",signature:schedulingPreflightSignature(row),
      native_source_count:2,requires_human_approval:true,
    }}};
  assert.equal(assessSchedulingPreflight(compact).ready,false,"compact record cannot mint its own proof");
  assert.equal(verifiedSchedulingPreflight(compact),true,"prior full-image receipt can be displayed");
  assert.equal(verifiedSchedulingPreflight({...compact,selected_clip_count:3}),false,"changed manifest count invalidates receipt");
  assert.equal(assessSchedulingPreflight({...row,selected_clip_count:3}).reason,"native_photo_manifest_mismatch");
  assert.equal(assessSchedulingPreflight({...row,selected_assets:{selected_clips:[{url:"https://unknown.example/photo.png"},{url:CDN+"source-b.png"}]}}).reason,"native_photo_manifest_mismatch");
});

test("#2618: real HTTP byte probes fail closed when media is unavailable or has wrong MIME", async () => {
  const good=assessSchedulingPreflight(output());
  const wrong=await probeSchedulingMedia(good,async () => new Response("not video",{status:200,headers:{"Content-Type":"text/html"}}));
  assert.equal(wrong.ok,false);
  assert.equal(wrong.reason,"media_http_validation_failed");
  const outage=await probeSchedulingMedia(good,async () => {throw new Error("timeout");});
  assert.equal(outage.ok,false);
  assert.equal(outage.reason,"media_http_validation_unavailable");
});

test("#2618: live cron preparation writes only technical receipt; no approval, schedule, provider write", async t => {
  const row=output();
  const calls=[];
  const before=globalThis.fetch;
  t.after(()=>{globalThis.fetch=before;});
  globalThis.fetch=async (raw,init={})=>{
    const uri=new URL(raw);assert.equal(uri.origin,BASE);
    calls.push({url:uri,init});
    if((init.method||"GET")==="GET" && uri.pathname.endsWith("/content_items")) {
      assert.equal(uri.searchParams.get("id"),"eq."+row.content_item_id);
      assert.equal(uri.searchParams.get("content_profile_id"),"eq."+row.content_profile_id);
      return Response.json([{id:row.content_item_id,airtable_record_id:"recContent1234567"}]);
    }
    if((init.method||"GET")==="GET") return preflightResponse(uri,row);
    assert.equal(init.method,"PATCH");
    assert.equal(uri.pathname,"/rest/v1/platform_outputs");
    assert.equal(uri.searchParams.get("id"),"eq."+row.id);
    assert.equal(uri.searchParams.get("updated_at"),"eq."+stamp);
    assert.equal(uri.searchParams.get("do_not_publish"),"eq.false");
    assert.equal(uri.searchParams.get("scheduled_post_date"),"is.null");
    const body=JSON.parse(init.body);
    assert.deepEqual(Object.keys(body).sort(),["error_messages","updated_at"]);
    assert.equal(body.error_messages[PREFLIGHT_KEY].scheduling_authorized,false);
    assert.equal(body.error_messages[PREFLIGHT_KEY].publishing_authorized,false);
    assert.equal(body.error_messages[PREFLIGHT_KEY].requires_human_approval,true);
    Object.assign(row,body);
    return Response.json([row]);
  };
  const env={SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:"test"};
  const one=await sweepSchedulingApprovalPreflight(env,{
    limit:1,fetchImpl:mediaFetch,clock:()=>new Date("2026-11-22T04:10:00.000Z"),
  });
  assert.equal(one.verified,1);
  assert.equal(row.output_status,"Ready for Review");
  assert.equal(row.review_status,null);
  assert.equal(row.publish_status,null);
  assert.equal(row.scheduled_post_date,null);
  assert.equal(row.auto_publish_enabled,false);
  assert.equal(verifiedSchedulingPreflight(row),true);
  const twice=await sweepSchedulingApprovalPreflight(env,{limit:1,fetchImpl:mediaFetch});
  assert.equal(twice.verified,0,"idempotent second pass");
  assert.equal(calls.filter(c=>c.init.method==="PATCH").length,1);
});

test("#2618: Studio-held records never masquerade as active render or ready to publish", () => {
  const held={id:"rec12345678901234",kind:"output",output_status:"In Production",
    render_status:"Native Photo Route",studio_state:"In Production",
    do_not_publish:true,review_package_ready:false};
  assert.equal(classifyFactoryLane(held),"manual");
  const card=factoryCardFromRow(held);
  assert.equal(card.studio_owned_exception,true);
  assert.equal(card.can_approve,false);
  assert.match(card.studio_state,/Studio-owned safety hold/);
  const prepared={...held,do_not_publish:false,output_status:"Ready for Review",
    render_status:"Rendered",review_package_ready:true,scheduling_approval_ready:true,
    studio_state:"Scheduling approval ready · Media verified"};
  assert.equal(classifyFactoryLane(prepared),"needs_eyes");
  assert.equal(factoryCardFromRow(prepared).scheduling_approval_ready,true);
});

test("#2618: Worker five-minute cron and Factory projection wire technical preflight without publishing", async () => {
  const { readFileSync } = await import("node:fs");
  const worker=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
  const factory=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  assert.match(worker,/ctx\.waitUntil\(sweepSchedulingApprovalPreflight\(env, \{ limit: 4 \}\)/);
  assert.match(factory,/await verifiedSchedulingPreflightCompact\(\{/);
  assert.match(factory,/scheduling_approval_ready: schedulingTechnicalReady === true/);
  assert.match(factory,/Scheduling approval ready/);
  const scan=readFileSync(new URL("./scheduling-approval-preflight.mjs",import.meta.url),"utf8");
  assert.match(scan,/PREFLIGHT_SIGNATURE_MAX_BYTES = 4096/);
  assert.doesNotMatch(scan,/PREFLIGHT_SIGNATURE_MAX_CHARS/);
  assert.doesNotMatch(scan,/\b(?:auto_publish_enabled|scheduled_post_date|review_status|output_status|publish_status)\s*:\s*["'](?:Approved|Ready to Schedule|Scheduled|Published)/);
});

test("#2618: NYC provisional schedule is technically verified, not approved or published",async()=>{
  const row=output({
    platform:"Instagram",studio_output_type:"Reel",review_status:"Review Sent",
    publish_status:"Ready to Publish",auto_publish_enabled:null,
    scheduled_post_date:"2026-12-13T19:05:00.000Z",
  });
  const result=assessSchedulingPreflight(row);
  assert.equal(result.ready,true);
  assert.equal((await probeSchedulingMedia(result,mediaFetch)).ok,true);
  const receipt={status:"verified",signature:result.signature,requires_human_approval:true,
    scheduling_authorized:false,publishing_authorized:false};
  const verified={...row,error_messages:{[PREFLIGHT_KEY]:receipt}};
  assert.equal(verifiedSchedulingPreflight(verified),true);
  assert.equal(verified.scheduled_post_date,row.scheduled_post_date);
  assert.equal(verified.review_status,"Review Sent");
  assert.equal(verified.auto_publish_enabled,null);
  assert.equal(verified.error_messages[PREFLIGHT_KEY].publishing_authorized,false);
  assert.equal(verifiedSchedulingPreflight({...verified,auto_publish_enabled:true}),false);
  assert.equal(verifiedSchedulingPreflight({...verified,review_status:"Approved"}),false);
  assert.equal(verifiedSchedulingPreflight({...verified,error_messages:{
    [PREFLIGHT_KEY]:receipt,Studio_Publish_Dispatch_Count:2,
  }}),false);
  assert.equal(verifiedSchedulingPreflight({...verified,studio_scheduled_at:stamp}),false);
});

test("#2618: provisional date stays unchanged after actual Supabase CAS PATCH and media verification",async t=>{
  const proposed="2026-12-13T19:05:00+00:00";
  const row=output({
    platform:"Instagram",studio_output_type:"Reel",review_status:"Review Sent",
    scheduled_post_date:proposed,publish_status:null,auto_publish_enabled:null,
  });
  const before=globalThis.fetch;
  t.after(()=>{globalThis.fetch=before;});
  let patches=0,reads=0;
  globalThis.fetch=async (raw,init={})=>{
    const uri=new URL(raw);
    assert.equal(uri.origin,BASE);
    if((init.method||"GET")==="GET" && uri.pathname.endsWith("/content_items")) {
      return Response.json([{id:row.content_item_id,airtable_record_id:"recContent1234567"}]);
    }
    if((init.method||"GET")==="GET") {
      reads++;
      assert.equal(uri.pathname,"/rest/v1/platform_outputs");
      if (uri.searchParams.has("id")) assert.equal(uri.searchParams.get("limit"),"1");
      else assert.match(uri.searchParams.get("order")||"",/^created_at\.(asc|desc)\.nullslast$/);
      return preflightResponse(uri,row);
    }
    patches++;
    assert.equal(uri.searchParams.get("scheduled_post_date"),"eq."+proposed);
    assert.equal(uri.searchParams.get("updated_at"),"eq."+stamp);
    assert.equal(uri.searchParams.get("review_status"),"eq.Review Sent");
    assert.equal(uri.searchParams.get("publish_status"),"is.null");
    assert.equal(uri.searchParams.get("studio_scheduled_at"),"is.null");
    assert.equal(uri.searchParams.get("published_at"),"is.null");
    const body=JSON.parse(init.body);
    assert.deepEqual(Object.keys(body).sort(),["error_messages","updated_at"]);
    assert.equal(body.error_messages[PREFLIGHT_KEY].scheduling_authorized,false);
    assert.equal(body.error_messages[PREFLIGHT_KEY].publishing_authorized,false);
    Object.assign(row,body);
    return Response.json([row]);
  };
  const result=await sweepSchedulingApprovalPreflight(
    {SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:"test"},
    {limit:4,fetchImpl:mediaFetch,clock:()=>new Date("2026-11-22T05:25:00Z")}
  );
  assert.equal(result.verified,1);
  assert.equal(patches,1,"dual scan must not double-write the same record");
  assert.equal(reads,2,"one short discovery window plus exactly one admitted hydration");
  assert.equal(row.scheduled_post_date,proposed,"provisional date is untouched");
  assert.equal(row.review_status,"Review Sent");
  assert.equal(row.publish_status,null);
  assert.equal(row.auto_publish_enabled,null);
  assert.equal(verifiedSchedulingPreflight(row),true);
});

test("#5098 exact UTF-8 byte limit, including Unicode, without truncation", async () => {
  const {createHash} = await import("node:crypto");
  for (const [value,digested] of [
    ["a".repeat(4096),false], ["a".repeat(4097),true],
    ["é".repeat(2048),false], ["é".repeat(2049),true],
    ["🌆".repeat(1024),false], ["🌆".repeat(1025),true],
  ]) {
    const receipt = await compactSchedulingPreflightSignature(value);
    assert.equal(receipt, digested ? "sha256:"+createHash("sha256").update(value,"utf8").digest("hex") : value);
  }
});

test("#5098 existing large legacy receipt projection preserves exact review readiness", async () => {
  const {createHash} = await import("node:crypto");
  const long=output({output_caption:"🌆".repeat(1100)});
  const signature=schedulingPreflightSignature(long);
  assert.ok(signature.length < 4096);
  assert.ok(Buffer.byteLength(signature,"utf8") > 4096);
  const receipt={status:"verified",signature,requires_human_approval:true,publishing_authorized:false,scheduling_authorized:false};
  const full={...long,error_messages:{[PREFLIGHT_KEY]:receipt}};
  assert.equal(verifiedSchedulingPreflight(full),true);
  assert.equal(await verifiedSchedulingPreflightCompact(full),true);
  const projected={...long,error_messages:{[PREFLIGHT_KEY]:{...receipt,signature:"sha256:"+createHash("sha256").update(signature,"utf8").digest("hex")}}};
  assert.ok(Buffer.byteLength(JSON.stringify(projected.error_messages)) < 300);
  assert.equal(await verifiedSchedulingPreflightCompact(projected),true);
  for (const changes of [
    {output_caption:long.output_caption+"changed"}, {studio_preview_url:CDN+"different.mp4"},
    {do_not_publish:true}, {auto_publish_enabled:true}, {review_status:"Approved"},
    {error_messages:{...projected.error_messages,Publish_Locked_At:stamp}},
    {error_messages:{[PREFLIGHT_KEY]:{...projected.error_messages[PREFLIGHT_KEY],requires_human_approval:false}}},
    {error_messages:{[PREFLIGHT_KEY]:{...projected.error_messages[PREFLIGHT_KEY],signature:"sha256:bad"}}},
  ]) assert.equal(await verifiedSchedulingPreflightCompact({...projected,...changes}),false);
  assert.equal(receipt.signature,signature,"canonical receipt is not mutated");
});

test("#5098 compact native proof still requires the existing verified exact fingerprint and source count", async () => {
  const native=output({render_status:"Native Photo Route",studio_preview_url:CDN+"photo.png",
    final_file_url:null,selected_clip_count:2,output_caption:"é".repeat(2400)});
  assert.equal(assessSchedulingPreflight(native).ready,false);
  const digest=await compactSchedulingPreflightSignature(schedulingPreflightSignature(native));
  const receipt={status:"verified",signature:digest,native_source_count:2,requires_human_approval:true};
  const row={...native,error_messages:{[PREFLIGHT_KEY]:receipt}};
  assert.equal(assessSchedulingPreflight(row).ready,false,"compact row cannot mint evidence");
  assert.equal(await verifiedSchedulingPreflightCompact(row),true);
  assert.equal(await verifiedSchedulingPreflightCompact({...row,selected_clip_count:3}),false);
  assert.equal(await verifiedSchedulingPreflightCompact({...row,selected_assets:{selected_clips:[{url:"bad"},{url:CDN+"b.png"}]}}),false);
});

test("#5098 fresh oversized eligible row is verified and compactly written by bounded sweep", async t => {
  const row=output({output_caption:"🌆".repeat(1100)});
  let patches=0,reads=0,parents=0;
  t.mock.method(globalThis,"fetch",async (raw,init={})=>{
    const uri=new URL(raw); assert.equal(uri.origin,BASE);
    if(init.method==="GET" && uri.pathname.endsWith("/content_items")) {
      parents++; return Response.json([{id:row.content_item_id,airtable_record_id:"recContent1234567"}]);
    }
    if(init.method==="GET") { reads++; assert.equal(uri.searchParams.get("limit"),uri.searchParams.has("id")?"1":"100"); return preflightResponse(uri,row); }
    assert.equal(init.method,"PATCH"); patches++;
    assert.equal(uri.searchParams.get("id"),"eq."+row.id);
    assert.equal(uri.searchParams.get("updated_at"),"eq."+stamp);
    const body=JSON.parse(init.body);
    assert.deepEqual(Object.keys(body).sort(),["error_messages","updated_at"]);
    const receipt=body.error_messages[PREFLIGHT_KEY];
    assert.match(receipt.signature,/^sha256:[0-9a-f]{64}$/);
    assert.equal(receipt.requires_human_approval,true);
    assert.equal(receipt.publishing_authorized,false);
    assert.equal(receipt.scheduling_authorized,false);
    Object.assign(row,body);
    return Response.json([row]);
  });
  const env={SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:"test"};
  const first=await sweepSchedulingApprovalPreflight(env,{limit:1,fetchImpl:mediaFetch,clock:()=>new Date("2026-11-22T04:10:00Z")});
  assert.equal(first.verified,1);
  assert.equal(await verifiedSchedulingPreflightCompact(row),true);
  const second=await sweepSchedulingApprovalPreflight(env,{limit:1,fetchImpl:mediaFetch});
  assert.equal(second.verified,0);
  assert.equal(reads,3,"one short window per sweep plus one hydration");assert.equal(parents,1);assert.equal(patches,1);
  assert.equal(row.review_status,null);assert.equal(row.auto_publish_enabled,false);
});

test("#5098 SQL projection hashes legacy signature bytes without modifying canonical rows", async () => {
  const {readFileSync}=await import("node:fs");
  const sql=readFileSync(new URL("./migrations/20261218_management_preflight_digest.sql",import.meta.url),"utf8");
  assert.match(sql,/CREATE OR REPLACE FUNCTION public\.studio_management_scan_error_messages/);
  assert.match(sql,/pg_catalog\.octet_length\([^\n]+\) <= 4096/);
  assert.match(sql,/pg_catalog\.sha256\(pg_catalog\.convert_to\(/);
  assert.match(sql,/'UTF8'/);
  assert.match(sql,/pg_catalog\.jsonb_set\(/);
  assert.match(sql,/SECURITY INVOKER/);
  assert.match(sql,/TO service_role/);
  assert.doesNotMatch(sql,/\b(?:UPDATE|DELETE FROM|INSERT INTO)\s+public\.platform_outputs/i);
});


test("#5098 verified, held and malformed native candidates never hydrate; an eligible native output preserves the full receipt bag", async t => {
  const native = output({render_status:"Native Photo Route", platform:"Facebook",
    final_file_url:null, studio_preview_url:CDN+"photo.png", selected_clip_count:2,
    selected_assets:{selected_clips:[{url:CDN+"a.png"},{url:CDN+"b.png"}], unused:"x".repeat(100000)},
    error_messages:{Unrelated_Durable_Receipt:{identity:"keep",detail:"x".repeat(100000)}}});
  const verified = {...native, id:"v", error_messages:{[PREFLIGHT_KEY]:{
    status:"verified", signature:schedulingPreflightSignature(native),native_source_count:2,requires_human_approval:true}}};
  const held = {...native,id:"h",error_messages:{Publish_Locked_At:stamp}};
  const malformed = {...native,id:"m",selected_assets:{selected_clips:[{url:"bad"},{url:CDN+"b.png"}]}};
  const rows=[verified,held,malformed,native];
  let discoveries=0, clipReads=0, hydrations=0, writes=0, parents=0, probes=0;
  t.mock.method(globalThis,"fetch",async (raw,init={})=>{
    const uri=new URL(raw);
    if(uri.pathname.endsWith("/content_items")) {parents++;return Response.json([{id:native.content_item_id,airtable_record_id:"recContent1234567"}]);}
    if(init.method==="PATCH") {
      writes++;
      assert.equal(uri.searchParams.get("select"),"id,airtable_record_id");
      const patch=JSON.parse(init.body);
      assert.deepEqual(patch.error_messages.Unrelated_Durable_Receipt,native.error_messages.Unrelated_Durable_Receipt);
      assert.equal(patch.error_messages[PREFLIGHT_KEY].publishing_authorized,false);
      return Response.json([{id:native.id,airtable_record_id:native.airtable_record_id}]);
    }
    if(uri.searchParams.get("select")==="id,preflight_clips:selected_assets->selected_clips") {
      clipReads++;
      assert.equal(uri.searchParams.get("id"),"in.(m,"+native.id+")","verified and held rows need no clips");
      return Response.json([malformed,native].map(row=>({id:row.id,preflight_clips:row.selected_assets.selected_clips})));
    }
    if(uri.searchParams.has("id")) {
      hydrations++;
      assert.equal(uri.searchParams.get("id"),"eq."+native.id);
      return Response.json([native]);
    }
    discoveries++;
    const select=uri.searchParams.get("select");
    assert.ok(!select.split(",").includes("error_messages"));
    assert.ok(!select.split(",").includes("selected_assets"));
    return Response.json(await Promise.all(rows.map(async row=>(await preflightResponse(uri,row).json())[0])));
  });
  const result=await sweepSchedulingApprovalPreflight({SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:"test"},{
    limit:1,fetchImpl:async url=>{probes++;return mediaFetch(url);}
  });
  assert.deepEqual([discoveries,clipReads,hydrations,parents,writes,probes],[1,1,1,1,1,4]);
  assert.equal(result.verified,1);
  assert.equal(result.skipped,3);
});

test("#5098 stale admitted candidate has no media probes or writes", async t=>{
  const row=output(); let reads=0;
  t.mock.method(globalThis,"fetch",async(raw,init={})=>{
    const uri=new URL(raw);
    assert.equal(init.method,"GET");assert.ok(uri.pathname.endsWith("/platform_outputs"));
    if(uri.searchParams.has("id")){reads++;return Response.json([{...row,updated_at:"changed",do_not_publish:true}]);}
    return preflightResponse(uri,row);
  });
  const result=await sweepSchedulingApprovalPreflight({SUPABASE_URL:BASE,SUPABASE_SERVICE_ROLE_KEY:"test"},{
    limit:1,fetchImpl:()=>assert.fail("must not probe stale candidate")
  });
  assert.equal(reads,1);assert.equal(result.races,1);assert.equal(result.verified,0);
});
