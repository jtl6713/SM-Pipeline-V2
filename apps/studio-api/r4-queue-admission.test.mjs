import test from "node:test";
import assert from "node:assert/strict";
import { r4StartConfirmed, rotateR4CandidatesAfterCursor, fairR4ProfileOrder, r4DeferredClaimCursorAllowed, r4QueueAdmissionHoldEligible, r4ExactOwnerMixEligible, r4StoryPreparationSkipped } from "./r4-queue-admission.mjs";

test("HTTP 200 skipped or deferred Runner stage is never counted as Remotion admission", () => {
  for (const status of ["skipped", "deferred", "error"]) {
    assert.equal(r4StartConfirmed({stage:"r4", status, details:{run:{processed:false,reason:"waiting_for_voiceover"}}}), false);
  }
  assert.equal(r4StartConfirmed({stage:"r4", status:"ok", details:{run:{processed:false}}}), false);
  assert.equal(r4StartConfirmed({stage:"r4", status:"ok", details:{run:{processed:true}}}), false);
  assert.equal(r4StartConfirmed({status:"ok", details:{run:{processed:true,job_id:"job-1"}}}), false);
  assert.equal(r4StartConfirmed({stage:"r4", status:"ok", details:{run:{processed:true,job_id:"job-1"}}}), true);
});

test("skipped head rotates fairly and wraps without mutating candidate records", () => {
  const rows = [{id:"a"},{id:"b"},{id:"c"}];
  assert.deepEqual(rotateR4CandidatesAfterCursor(rows, "a").map(x=>x.id), ["b","c","a"]);
  assert.deepEqual(rotateR4CandidatesAfterCursor(rows, "c").map(x=>x.id), ["a","b","c"]);
  assert.deepEqual(rotateR4CandidatesAfterCursor(rows, "missing").map(x=>x.id), ["a","b","c"]);
  assert.deepEqual(rows.map(x=>x.id), ["a","b","c"]);
});

test("operator priority is never overridden by automatic skip cursor", () => {
  const rows = [{id:"priority"},{id:"other"}];
  assert.equal(rotateR4CandidatesAfterCursor(rows,"priority",{render_priority:["priority"]}),rows);
});

test("Studio R4 dispatcher gates success on the verified job receipt and bounds retries", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  assert.match(source, /if \(r4StartConfirmed\(started\)\)/);
  assert.match(source, /Math\.min\(4, queueOrder\.length\)/);
  assert.match(source, /reason: "r4_launch_not_confirmed"/);
  assert.match(source, /safeSkippedReasons\.has\(skipReason\)/);
  assert.match(source, /env\.STUDIO_MEDIA\.put\(cursorKey, head\.id\)/);
});

test("Cloudflare R2 cursor object is decoded rather than passed as an object identity", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  assert.match(source, /const \[cursorObject, profileObject\] = await Promise\.all\(/);
  assert.match(source, /env\.STUDIO_MEDIA\.get\(cursorKey\)/);
  assert.match(source, /env\.STUDIO_MEDIA\.get\(profileCursorKey\)/);
  assert.match(source, /cursorObject\.text\(\)/);
  assert.match(source, /profileObject\.text\(\)/);
  assert.doesNotMatch(source, /const cursor = await env\.STUDIO_MEDIA\.get\(cursorKey\)/);
});

test("completed render priorities must not disable durable Story queue rotation", () => {
  const rows = [{id:"old-head"},{id:"story-one"},{id:"story-two"}];
  const stale = {render_priority:["finished-a","finished-b"]};
  assert.deepEqual(rotateR4CandidatesAfterCursor(rows,"old-head",stale).map(x=>x.id),
    ["story-one","story-two","old-head"]);
  assert.deepEqual(rotateR4CandidatesAfterCursor(rows,"story-one",stale).map(x=>x.id),
    ["story-two","old-head","story-one"]);
  assert.equal(rotateR4CandidatesAfterCursor(rows,"old-head",{render_priority:["story-one"]}),rows);
});

test("R4 single-attempt operator fence applies only to live candidates", async () => {
  const {readFileSync} = await import("node:fs");
  const source = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url),"utf8");
  assert.match(source,/const eligibleAdmitIds = new Set/);
  assert.match(source,/controls\.render_priority\.some\(id => eligibleAdmitIds\.has/);
  assert.match(source,/const maxAttempts = manualPriority \? 1 : Math\.min\(4, queueOrder\.length\)/);
});

test("#2618 fair R4 admission alternates NYC and Miami, retaining source FIFO", () => {
  const row = (id, profile) => ({ id, fields: { Content_Profile: [profile] } });
  const entries = [
    row("miami1", "recMiami"), row("miami2", "recMiami"), row("miami3", "recMiami"),
    row("nyc1", "recNYC"), row("nyc2", "recNYC"), row("nyc3", "recNYC"),
  ];
  assert.deepEqual(fairR4ProfileOrder(entries, "recMiami").map(r => r.id),
    ["nyc1", "miami1", "nyc2", "miami2", "nyc3", "miami3"]);
  assert.deepEqual(fairR4ProfileOrder(entries, "recNYC").map(r => r.id),
    ["miami1", "nyc1", "miami2", "nyc2", "miami3", "nyc3"]);
  assert.deepEqual(fairR4ProfileOrder(entries, null).map(r => r.id),
    ["miami1", "nyc1", "miami2", "nyc2", "miami3", "nyc3"]);
  assert.deepEqual(entries.map(r => r.id),
    ["miami1", "miami2", "miami3", "nyc1", "nyc2", "nyc3"]);
});

test("#2618 operator priority and single-profile flows retain their original order", () => {
  const entries = [
    { id:"a", fields:{Content_Profile:["recMiami"]}},
    { id:"b", fields:{Content_Profile:["recNYC"]}},
    { id:"c", fields:{Content_Profile:["recMiami"]}},
  ];
  assert.equal(fairR4ProfileOrder(entries,"recMiami",{render_priority:["b"]}), entries);
  assert.equal(fairR4ProfileOrder(entries,"recMiami",{render_priority:["finished"]}).length,3);
  assert.deepEqual(fairR4ProfileOrder(entries,"recMiami",{render_priority:["finished"]}).map(x=>x.id), ["b","a","c"]);
  assert.deepEqual(fairR4ProfileOrder(entries.filter(x=>x.id!=="b"), "recMiami").map(x=>x.id), ["a","c"]);
});

test("#2618 Worker R4 uses profile fairness only after exact real job receipt", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  const start = src.indexOf("export async function studioAdmitRenderQueue(");
  const end = src.indexOf("/*__STUDIO_WORKER_END:studioAdmitRenderQueue__*/",start);
  const body = src.slice(start,end);
  assert.match(body,/fairR4ProfileOrder\(admitCandidates, lastProfile, controls, f\)/);
  assert.match(body,/const profileCursorKey = "ops\/r4-last-confirmed-profile-v1"/);
  assert.match(body,/if \(r4StartConfirmed\(started\)\)/);
  const postConfirmation = body.slice(body.indexOf("if (r4StartConfirmed(started))"));
  assert.match(postConfirmation,/env\.STUDIO_MEDIA\.put\(profileCursorKey, startedProfile\)/);
  assert.doesNotMatch(body.slice(0,body.indexOf("if (r4StartConfirmed(started))")),
    /env\.STUDIO_MEDIA\.put\(profileCursorKey/);
});

test("#2618 Supabase R4 admission is independent of retired Airtable cooldown, while legacy remains fenced", async () => {
  const { r4CronAdmissionAllowed } = await import("./r4-queue-admission.mjs");
  assert.equal(r4CronAdmissionAllowed({writeSource:"supabase",supabaseConfigured:true,airtableCooldownMs:900000,failFastMs:1500}),true);
  assert.equal(r4CronAdmissionAllowed({writeSource:"supabase",supabaseConfigured:false,airtableCooldownMs:900000,failFastMs:1500}),false);
  assert.equal(r4CronAdmissionAllowed({writeSource:"airtable",supabaseConfigured:true,airtableCooldownMs:900000,failFastMs:1500}),false);
  assert.equal(r4CronAdmissionAllowed({writeSource:"airtable",supabaseConfigured:false,airtableCooldownMs:1500,failFastMs:1500}),true);
  assert.equal(r4CronAdmissionAllowed({writeSource:"airtable",airtableCooldownMs:Infinity,failFastMs:1500}),false);
  const {readFileSync} = await import("node:fs");
  const worker = readFileSync(new URL("./worker.js",import.meta.url),"utf8");
  const r4Start = worker.indexOf("// Render admission must not wait");
  const r4End = worker.indexOf("// Independently prepare real finished media",r4Start);
  const body = worker.slice(r4Start,r4End);
  assert.match(body,/r4CronAdmissionAllowed\(\{/);
  assert.match(body,/writeSource: studioWriteSource\(env\)/);
  assert.match(body,/supabaseConfigured: studioSupabaseConfigured\(env\)/);
  assert.match(body,/studioAdmitRenderQueue\(env, \{ limit: 80 \}\)/);
  assert.doesNotMatch(body,/if \(airtableCooldownWaitMs\(\) <= AIRTABLE_SLOT_FAIL_FAST_MS\)/);
});

test("#4403 ambiguous exact claim yields only the next wake, never another same-wake launch",async()=>{
  const payload={stage:"r4",status:"skipped",details:{run:{processed:false,output_record_id:"head",reason:"canonical_render_launch_requires_reconciliation"}}};
  assert.equal(r4DeferredClaimCursorAllowed(payload,"head"),true);
  assert.equal(r4DeferredClaimCursorAllowed(payload,"head",true),false);
  assert.equal(r4DeferredClaimCursorAllowed(payload,"other"),false);
  assert.equal(r4DeferredClaimCursorAllowed({...payload,status:"error"},"head"),false);
  assert.equal(r4StartConfirmed(payload),false);
  const rows=[{id:"head"},{id:"other"}];
  assert.deepEqual(rotateR4CandidatesAfterCursor(rows,"head").map(x=>x.id),["other","head"]);
  const {readFileSync}=await import("node:fs");
  const source=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
  const tail=source.slice(source.indexOf("let deferredCursor=false;"),source.indexOf("/*__STUDIO_WORKER_END:studioAdmitRenderQueue__*/"));
  assert.match(tail,/await assertOwned\(\)/);
  assert.match(tail,/admitted: false, reason: "r4_launch_not_confirmed"/);
  assert.doesNotMatch(tail,/\bcontinue\b|item4PulseR4Python\(/);
});

test("#4273 excludes real render holds but preserves review-only recovery fanout", () => {
  const row = (held, reason) => ({fields:{Do_Not_Publish:held,Publish_Hold_Reason:reason}});
  assert.equal(r4QueueAdmissionHoldEligible(row(false,null)),true);
  assert.equal(r4QueueAdmissionHoldEligible(row(true,"Recovery fanout requires separate safety verification before publishing.")),true);
  assert.equal(r4QueueAdmissionHoldEligible(row(true,null)),false);
  assert.equal(r4QueueAdmissionHoldEligible(row(false,"Music duration not verified; repair before rendering.")),false);
  assert.equal(r4QueueAdmissionHoldEligible(row(true,"Voiceover URL missing; repair before rendering.")),false);
});
test("#4273 exact Story preparation deferrals yield without counting a render", () => {
  for(const reason of ["waiting_for_story_voiceover","story_voiceover_blocked"]){
    const p={stage:"r4",status:"skipped",details:{run:{processed:false,output_record_id:"story",reason}}};
    assert.equal(r4StoryPreparationSkipped(p,"story"),true);
    assert.equal(r4StoryPreparationSkipped(p,"other"),false);
    assert.equal(r4StartConfirmed(p),false);
    assert.equal(r4StoryPreparationSkipped({...p,status:"error"},"story"),false);
  }
  assert.equal(r4StoryPreparationSkipped({stage:"r4",status:"skipped",details:{run:{processed:false,output_record_id:"story",reason:"canonical_render_launch_requires_reconciliation"}}},"story"),false);
});
test("#4273 queue hold exclusion is scoped to admission, not inventory",async()=>{
  const {deskHealOutputFilter}=await import("./supabase-pipeline-reads.mjs");
  const scan=decodeURIComponent(deskHealOutputFilter("render_queue",{admissionOnly:true}));
  assert.match(scan,/output_status=eq\.In Production/);
  assert.match(scan,/published_at=is\.null/);
  assert.ok(scan.includes('publish_hold_reason.eq."Recovery fanout requires separate safety verification before publishing."'));
  assert.ok(scan.includes('or(do_not_publish.is.null,do_not_publish.eq.false)'));
  assert.ok(!deskHealOutputFilter("render_queue").includes("publish_hold_reason"));
});


test("#4324 exact frozen Miami mix claims are render-only candidates, not generic hold exceptions", async () => {
  const {sharedRenderGroupKey}=await import("./render-queue.mjs");
  for (const [id,revision] of [["recq0605L8XrZbODp","cf7c8c13-6c65-4b37-a2a1-2f2b40af1179"],["receTWWl1nYV8rB0b","cf7c8c13-6c65-4b37-a2a1-2f2b40af1177"]]) {
    const fields={Render_Status:"Ready for Render",Output_Status:"In Production",Review_Status:"Changes Requested",
      Publish_Status:"Not Ready",Do_Not_Publish:true,Auto_Publish_Enabled:false,
      Publish_Hold_Source:"factory-scoped-mix-4324",Publish_Hold_Reason:"Selected-output mix requires independent QA",
      Studio_Output_Type:"Reel",Aspect_Ratio:"9:16",Content_Item:["parent"],Composition_ID:"ChicagoShiningPhotoSequence",
      Studio_Scoped_Mix_4324:{revision_id:revision,state:"claimed",mix:{music:.57,voice:1.5,ducked:.1995,ducking:true,fade:6,owner_feedback_recovery:{schema:"studio.owner-mix-recovery.1"}}}};
    const row={id,fields};
    assert.equal(r4ExactOwnerMixEligible(row),true);
    assert.equal(r4QueueAdmissionHoldEligible(row),true);
    assert.equal(sharedRenderGroupKey(row),null);
    assert.equal(r4QueueAdmissionHoldEligible({...row,id:"recOtherUnrelated"}),false);
    for (const patch of [{Do_Not_Publish:false},{Auto_Publish_Enabled:true},{Review_Status:"Approved"},{Render_Status:"Waiting in Render Queue"},{Publish_Hold_Source:"manual"},{Scheduled_Post_Date:"2026-12-13"},{Remotion_Job_ID:"job-existing"},{Final_File_URL:"https://example.invalid/file"},{Studio_Scoped_Mix_4324:{...fields.Studio_Scoped_Mix_4324,state:"attached"}},{Studio_Scoped_Mix_4324:{...fields.Studio_Scoped_Mix_4324,revision_id:"unrelated"}}]) {
      assert.equal(r4QueueAdmissionHoldEligible({id,fields:{...fields,...patch}}),false);
    }
  }
});


test("#4324 consolidated scoped admission accepts serialized exact claims and keeps all scoped revisions isolated", async () => {
  const { sharedRenderGroupKey, isSharedRenderEligible } = await import("./render-queue.mjs");
  const { deskHealOutputFilter } = await import("./supabase-pipeline-reads.mjs");
  const fields={Do_Not_Publish:true,Auto_Publish_Enabled:false,Publish_Hold_Source:"factory-scoped-mix-4324",
    Publish_Hold_Reason:"Selected-output mix requires independent QA",Publish_Status:"Not Ready",
    Output_Status:"In Production",Review_Status:"Changes Requested",Render_Status:"Ready for Render",
    Studio_Output_Type:"Short",Aspect_Ratio:"9:16",Content_Item:["recParent"],Composition_ID:"ChicagoShiningPhotoSequence",
    Studio_Scoped_Mix_4324:{revision_id:"cf7c8c13-6c65-4b37-a2a1-2f2b40af1179",state:"claimed",
      mix:{music:.57,voice:1.5,ducked:.1995,ducking:true,fade:6,owner_feedback_recovery:{schema:"studio.owner-mix-recovery.1"}}}};
  const row={id:"recq0605L8XrZbODp",fields};
  assert.equal(r4ExactOwnerMixEligible({...row,fields:{...fields,Studio_Scoped_Mix_4324:JSON.stringify(fields.Studio_Scoped_Mix_4324)}}),true);
  for(const marker of [{...fields.Studio_Scoped_Mix_4324,state:"completed"}, {...fields.Studio_Scoped_Mix_4324,state:"attached"}, "invalid-json"]){
    const scoped={id:"recUnrelated",fields:{...fields,Studio_Scoped_Mix_4324:marker}};
    assert.equal(isSharedRenderEligible(scoped),false);
    assert.equal(sharedRenderGroupKey(scoped),null);
    assert.equal(r4ExactOwnerMixEligible(scoped),false);
  }
  const scan=decodeURIComponent(deskHealOutputFilter("render_queue",{admissionOnly:true}));
  assert.ok(scan.includes("airtable_record_id.in.(recq0605L8XrZbODp,receTWWl1nYV8rB0b)"));
  assert.ok(scan.includes("publish_hold_source.eq.factory-scoped-mix-4324"));
  assert.ok(!deskHealOutputFilter("render_queue").includes("recq0605L8XrZbODp"));
});
