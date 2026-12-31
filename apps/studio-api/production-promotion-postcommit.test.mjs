import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import {selectedVoHandoffClock,ideaHandoffClock,genericHandoffRequestMatches,buildHandoffEntry,projectHandoffRequestProfile} from "./idea-production-handoff-sla.mjs";
import {selectedVoDeliveryRequestMatches} from "./selected-voiceover-intake.mjs";

import {shouldTransferPhotoPreparation} from "./ready-production-short-turn.mjs";

const moduleSource = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
const entrySource = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
const start = moduleSource.indexOf("export async function finalizeProductionRequestPromotion(");
const end = moduleSource.indexOf("/*__STUDIO_WORKER_END:finalizeProductionRequestPromotion__*/", start);
assert.ok(start >= 0 && end > start, "production promotion finalizer should be extracted");
const finalizeSource = moduleSource.slice(start, end).replace(/^export /, "");

function harness({ writeFails = false, cleanupFails = false, selectedFixture=false, exactOwner=true, alreadyPromoted=false, missingProfile=false, wrongProfile=false, photoFixture=false } = {}) {
  selectedFixture=selectedFixture||photoFixture;
  const requestId = selectedFixture?"rec00000000000003":"recREQUEST00000001";
  const contentId = selectedFixture?"rec00000000000007":"recCONTENT00000001";
  const profileId="rec00000000000002",ideaId="rec00000000000001",ids=["rec00000000000005","rec00000000000006"];
  const revision="bc95ff59-9c38-4795-9934-eb7e2b709771";
  const armedAt=new Date(Date.now()-60_000).toISOString();
  const idea={id:ideaId,fields:{Candidate_Status:"Promoted",Content_Profile:[profileId],Studio_Production_Mode:"automatic",
    Studio_Production_Source:"idea",Approved_At:armedAt,Studio_Photo_Wait_Status:"Not Needed",Studio_Matched_Media_Assets:ids,
    Studio_Selected_VO_Receipt:{schema:"studio.selected-vo.1",request_id:requestId,actor_id:"rec00000000000004",
      accepted_at:armedAt,selection_revision:revision,selected_ids:ids}}};
  if(photoFixture){
    delete idea.fields.Studio_Selected_VO_Receipt;
    idea.fields.Studio_Photo_Wait_Status="Ready";
    idea.fields.Studio_Idea_Arming_Receipt={schema:"studio.idea-arming.1",source:"photo_wait_ready",idea_id:ideaId,
      profile_id:profileId,request_id:requestId,selection_revision:revision,selected_ids:ids,armed_at:armedAt};
  }
  const events = [];
  const warnings = [];
  const waiters = [];
  let resolveCleanup;
  let rejectCleanup;
  const cleanup = new Promise((resolve, reject) => {
    resolveCleanup = resolve;
    rejectCleanup = reject;
  });
  const result = { enabled_output_count: 6, routed_count: 6, blocked_count: 0, remaining: 0 };
  const context = {
    Date, Number, Boolean,
    shouldTransferPhotoPreparation,parseStudioProductionJob:()=>null,
    item4AssetManifest:()=>ids.map(media_asset_record_id=>({media_asset_record_id})),
    enqueueStudioProductionJob:async(_env,id)=>{events.push(["native_enqueue",id]);return {};},
    selectedVoHandoffClock,ideaHandoffClock,genericHandoffRequestMatches,buildHandoffEntry,selectedVoDeliveryRequestMatches,projectHandoffRequestProfile,isDirectHandoffSource:()=>false,
    console: {
      info: (...args) => events.push(args),
      warn: (...args) => warnings.push(args),
    },
    linkedContentItemRecordId: () => contentId,
    promotedContentOwner: () => null,
    PRODUCTION_REQUEST_TABLE: "request_table",
    airtableFetch: async (_env, table, id) => ({
      id,
      fields: table === "content_table"
        ? { Production_Request: [requestId] }
        : selectedFixture ? {Request_Status:alreadyPromoted?"Promoted":"Submitted",Idea_Candidate:[ideaId],Content_Profile:missingProfile?[]:[profileId],
            Production_Notes:"[selected-vo-intake.1] "+ids.join(",")+"\n[selected-vo-revision.1] "+revision}
          : { Request_Status: "Submitted", Production_Notes: "" },
    }),
    f: (record, field) => record?.fields?.[field],
    // Ordinary production fixture: it must never enter finished-upload owner binding.
    studioFinishedOriginKind: () => "",
    bindFinishedVideoPromotionOwner: async () => assert.fail("ordinary promotion must not bind a finished-video owner"),
    completeProductionRequestPromotionSideEffects: async (_env, _id, record, _contentId, options) => {
      events.push([options.routingOnly?"routing":"worker_preparation"]);
      return {requestRecord:record,directiveBridge:{},outputFanout:options.routingOnly?result:options.outputFanout};
    },
    assertProductionRequestFanoutComplete: data => {
      assert.equal(data?.routed_count, 6);
    },
    // The finalizer is executed in an isolated VM: explicitly simulate the
    // committed Supabase typed-FK readback, not an uncommitted routing count.
    readCommittedPromotionFanout: async (_env, id, parent, expected) => {
      events.push(["committed_readback", id, parent, expected]);
      assert.equal(id, requestId);
      assert.equal(parent, contentId);
      assert.equal(expected, 6);
      return { ok: true, enabled: 6, committed: 6, linked: 6, exact_owner:exactOwner, handoff_owner:{request_id:requestId,idea_id:ideaId,profile_id:wrongProfile?"rec00000000000009":profileId,content_id:contentId} };
    },
    productionRequestRevisionOpen: () => false,
    updateProductionRequestPromotionState: async (_env, id, fields) => {
      events.push(["airtable_write", fields.Request_Status, fields]);
      if (writeFails) throw new Error("Airtable write failed");
      return { id, fields: { ...(selectedFixture?{Idea_Candidate:[ideaId],Content_Profile:[profileId]}:{}), ...fields, Production_Notes: "" } };
    },
    cancelSiblingProductionRequestsForIdea: () => cleanupFails ? Promise.reject(new Error("sibling unavailable")) : cleanup,
  };
  const finalize = vm.runInNewContext(finalizeSource + "\nfinalizeProductionRequestPromotion", context);
  return {
    requestId,
    idea,
    events,
    warnings,
    waiters,
    finalize,
    release: (ids = []) => resolveCleanup(ids),
    reject: error => rejectCleanup(error),
    env: { AIRTABLE_CONTENT_TABLE_ID: "content_table" },
    ctx: { waitUntil: promise => waiters.push(promise) },
  };
}

test("successful durable promotion returns before pending sibling cleanup; no additional fanout", async () => {
  const h = harness();
  const output = await h.finalize(h.env, h.requestId, { id: "recIDEA0000000001" }, h.ctx);
  assert.equal(output.requestRecord.fields.Request_Status, "Promoted");
  assert.equal(output.contentItemId, "recCONTENT00000001");
  assert.equal(output.sibling_cleanup_deferred, true);
  assert.equal(output.cancelled_sibling_request_ids.length, 0);
  assert.ok(h.events.find(args => args[0] === "airtable_write" && args[1] === "Promoted"));
  assert.ok(h.events.find(args => args[0] === "committed_readback"));
  assert.ok(h.events.findIndex(args => args[0] === "committed_readback") <
    h.events.findIndex(args => args[0] === "airtable_write" && args[1] === "Promoted"));
  assert.ok(h.events.find(args => args[0] === "studio_production_promotion_stage" && args[1]?.stage === "response_ready"));
  assert.equal(h.waiters.length, 2, "media continuation and sibling cleanup run via waitUntil");
  h.release(["recSIBLING0000001"]);
  await Promise.all(h.waiters);
  assert.ok(h.events.find(args => args[0] === "studio_production_promotion_stage" && args[1]?.stage === "sibling_cleanup_complete"));
});

test("sibling cleanup rejection after Promoted does not fail HTTP finalization", async () => {
  const h = harness({ cleanupFails: true });
  const output = await h.finalize(h.env, h.requestId, {}, h.ctx);
  assert.equal(output.requestRecord.fields.Request_Status, "Promoted");
  await Promise.all(h.waiters);
  assert.ok(h.warnings.some(args => String(args[0]).includes("sibling sweep failed")));
});

test("without execution context the finalizer still awaits sibling cancellation", async () => {
  const h = harness();
  let finished = false;
  const operation = h.finalize(h.env, h.requestId, {}, null).then(result => {
    finished = true;
    return result;
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false);
  h.release(["recSIBLING0000001"]);
  const result = await operation;
  assert.equal(result.sibling_cleanup_deferred, false);
  assert.equal(result.cancelled_sibling_request_ids[0], "recSIBLING0000001");
});

test("a failed Airtable Promoted write remains an error; no success is fabricated", async () => {
  const h = harness({ writeFails: true });
  await assert.rejects(h.finalize(h.env, h.requestId, {}, h.ctx), /Airtable write failed/);
  assert.equal(h.waiters.length, 0);
  h.release();
});

test("HTTP handler protects persisted success from best-effort continuation registration failure", () => {
  assert.match(entrySource, /response = await promoteProductionRequestViaI3I4/);
  assert.match(entrySource, /studio_production_promotion_http_error/);
  assert.match(entrySource, /Studio production continuation registration failed after promotion/);
  assert.match(entrySource, /0\.10\.\d+(?:-[\w.-]+)?/);
  assert.match(moduleSource, /output_routing_verified/);
  assert.match(moduleSource, /promoted_write_complete/);
});

test("selected soundtrack is checked before the first irreversible promotion write", async () => {
  const start=moduleSource.indexOf("  // Validate explicit soundtrack identity before I3");
  // Isolate the soundtrack check; the following Photo Set fence has its own behavioral tests.
  const end=moduleSource.indexOf("  const photoPrepareConflict = ownerPhotoPreparePromotionConflict",start);
  assert.ok(start>=0 && end>start);
  const submitted=moduleSource.indexOf("  // Mark Submitted before firing I3.",end);
  assert.ok(submitted>end);
  const check=vm.runInNewContext("(async (env,requestRecord,admission=null)=>{"+moduleSource.slice(start,end)+"})",{
    f:(r,k)=>r.fields[k],arrayOrEmpty:a=>Array.isArray(a)?a:[],
    outputRowsForProductionRequest:async()=>[
      {fields:{Enabled:true,Platform:"Instagram"}},
      {fields:{Enabled:true,Platform:"Facebook"}}
    ],
    airtableFetch:async()=>({id:"recMusic",fields:{}}),
    preferredMusicForProductionRequestOutput:async()=>({url:"verified-url",duration_seconds:0}),
    HttpError:class extends Error{constructor(status,message){super(message);this.status=status;}},
  });
  await assert.rejects(check({}, {id:"recRequest",fields:{Background_Music_Mode:"Yes",Selected_Music_Asset:["recMusic"]}}), /duration is not verified/);
  await assert.rejects(check({}, {id:"recRequest",fields:{Background_Music_Mode:"Yes",Selected_Music_Asset:["recMusic"]}}, {token:"exact-admission"}), /canonical_admission_music_requires_ordinary_preflight/);
  await check({}, {id:"recRequest",fields:{Background_Music_Mode:"No",Selected_Music_Asset:["recMusic"]}});
});

test("#5787 only exact first committed promotion stamps entry in the same authoritative write",async()=>{
  for(const [opts,expected] of [[{selectedFixture:true},true],[{selectedFixture:true,exactOwner:false},false],[{selectedFixture:true,alreadyPromoted:true},false],[{selectedFixture:true,missingProfile:true},true],[{selectedFixture:true,missingProfile:true,wrongProfile:true},false]]){
    const h=harness(opts);
    const output=await h.finalize(h.env,h.requestId,h.idea,h.ctx);
    const write=h.events.find(args=>args[0]==="airtable_write");
    assert.equal(write[1],"Promoted");
    const receipt=write[2].Studio_Production_Handoff_Receipt;
    assert.equal(Boolean(receipt),expected);
    if(expected){
      assert.equal(receipt.request_id,h.requestId);
      assert.equal(receipt.content_item_id,output.contentItemId);
      assert.equal(receipt.output_count,6);
      assert.equal(output.requestRecord.fields.Studio_Production_Handoff_Receipt,receipt);
    }
    h.release();await Promise.all(h.waiters);
  }
});

test("SLA owner scope is derived from the four committed typed reads, not compatibility bags",async()=>{
  const source=readFileSync(new URL("./production-promotion-readback.mjs",import.meta.url),"utf8");
  const start=source.indexOf("export async function readCommittedPromotionFanout(");
  assert.ok(start>=0);
  const request="rec00000000000003",content="rec00000000000007",idea="rec00000000000001",profile="rec00000000000002";
  for(const mismatch of [false,true]){
    const paths=[];
    const r={id:"r",airtable_record_id:request,promoted_content_item_id:"p",idea_candidate_id:"i",idea_candidates:{id:"i",airtable_record_id:idea,content_profile_id:mismatch?"wrong":"profile"},publish_status:{}};
    const c={id:"p",airtable_record_id:content,production_request_id:"r",content_profile_id:"profile",content_profiles:{airtable_record_id:profile}};
    const scope=vm.runInNewContext(source.slice(start).replace(/^export /,"")+"\nreadCommittedPromotionFanout",{
      validRecord:id=>/^rec[A-Za-z0-9]{14}$/.test(id),studioSupabaseConfigured:()=>true,studioPhase6WriteSource:()=>"supabase",
      supabaseRest:async(_env,path)=>{paths.push(path);return path.startsWith("production_requests?")?[r]:path.startsWith("content_items?")?[c]:[];},
      verifyPromotionReadback:()=>({ok:true,enabled:1,linked:1,committed:1})
    });
    const result=await scope({},request,content,1);
    assert.equal(paths.length,4);
    assert.match(paths[0],/idea_candidates\(id,airtable_record_id,content_profile_id\)/);
    assert.match(paths[1],/content_profiles\(airtable_record_id\)/);
    assert.equal(result.exact_owner,true);
    assert.equal(result.handoff_owner?.profile_id,mismatch?undefined:profile);
    assert.equal(result.handoff_owner?.request_id,mismatch?undefined:request);
  }
});


test("automatic photo promotion commits exact full fanout before single native enqueue, not Worker preparation",async()=>{
  for(const exactOwner of [true,false]){
    const h=harness({photoFixture:true,exactOwner});
    const output=await h.finalize(h.env,h.requestId,h.idea,h.ctx,{producerOwnsPreparation:true});
    h.release();await Promise.all(h.waiters);
    assert.equal(output.requestRecord.fields.Request_Status,"Promoted");
    assert.equal(Boolean(output.requestRecord.fields.Studio_Production_Handoff_Receipt),exactOwner);
    assert.equal(h.events.filter(x=>x[0]==="native_enqueue").length,exactOwner?1:0);
    assert.equal(h.events.filter(x=>x[0]==="worker_preparation").length,exactOwner?0:1);
    if(exactOwner)assert(h.events.findIndex(x=>x[0]==="airtable_write")<h.events.findIndex(x=>x[0]==="native_enqueue"));
  }
});

