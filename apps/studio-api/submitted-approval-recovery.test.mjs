import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { submittedApprovalAge, verifySubmittedPromotionOwnership, verifySubmittedAutonomousOrphan, orderSubmittedRecoveryRequests, SUBMITTED_RECOVERY_GRACE_MS, guardedSelectedPhotoRecoveryEligible, commitGuardedFanoutProbe } from "./submitted-approval-recovery.mjs";
import { CHICAGO_PROFILE_ID, REVIEW_PILOT, reviewEligibility } from "./rendering-review-policy.mjs";

const requestId = "rec9xNB230bZy3I6K";
const ideaId = "recT6KYjDwCVTsP51";
const parentId = "recPFH9PAvFcFmk6k";
const submittedAt = "2026-10-30T04:37:30.453Z";
const nowMs = Date.parse("2026-10-30T05:08:00.000Z");
const approved = {
  requestId, requestStatus:"Submitted", requestIdeaIds:[ideaId],
  requestParentIds:[], submittedAt, ideaId, ideaContentIds:[parentId],
  ideaPromotedContentId:parentId, ideaRequestIds:[requestId],
  parentId, parentRequestIds:[requestId], nowMs,
};
const probe = change => verifySubmittedPromotionOwnership({ ...approved, ...change });

test("failure injection: I4 committed but PR backlink write was lost; exactly one repair is safe", () => {
  assert.deepEqual(probe({}), {safe:true,reason:"confirmed",parentId,repairLink:true});
  assert.equal(probe({requestParentIds:[parentId]}).repairLink,false);
});
test("failure injection: I4 Content Items update was lost but exact promoted ID survived", () => {
  assert.equal(probe({ideaContentIds:[]}).safe,true);
  assert.equal(probe({ideaContentIds:[],ideaPromotedContentId:""}).reason,"unconfirmed_or_ambiguous_i4_parent");
});
test("failure injection: no I4 result must never submit a second I3 approval", () => {
  assert.equal(probe({ideaContentIds:[],ideaPromotedContentId:""}).safe,false);
  assert.equal(probe({requestStatus:"Ready"}).reason,"not_submitted");
});
test("failure injection: conflicting or duplicate parent identity fails closed", () => {
  assert.equal(probe({ideaContentIds:[parentId,"rec0uVrVeiUM6shp9"]}).safe,false);
  assert.equal(probe({ideaPromotedContentId:"rec0uVrVeiUM6shp9"}).reason,"conflicting_i4_parent");
  assert.equal(probe({requestParentIds:["rec0uVrVeiUM6shp9"]}).reason,"conflicting_request_parent");
  assert.equal(probe({requestParentIds:[parentId,parentId]}).safe,false);
});
test("failure injection: conflicting owner or reverse idea link blocks duplicate output fanout", () => {
  assert.equal(probe({parentRequestIds:["rec0uVrVeiUM6shp9"]}).reason,"ambiguous_parent_owner");
  assert.equal(probe({parentRequestIds:[]}).safe,false);
  assert.equal(probe({parentRequestIds:[requestId,"rec0uVrVeiUM6shp9"]}).safe,false);
  assert.equal(probe({ideaRequestIds:["rec0uVrVeiUM6shp9"]}).reason,"idea_request_mismatch");
  assert.equal(probe({requestIdeaIds:[ideaId,"rec0uVrVeiUM6shp9"]}).safe,false);
});
test("failure injection: fresh submission, missing timestamp, clock skew do not recover", () => {
  assert.equal(probe({nowMs:Date.parse(submittedAt)+SUBMITTED_RECOVERY_GRACE_MS-1}).reason,"within_grace_period");
  assert.equal(probe({nowMs:Date.parse(submittedAt)-1}).reason,"missing_submission_timestamp");
  assert.equal(probe({submittedAt:null}).reason,"missing_submission_timestamp");
  assert.equal(submittedApprovalAge(submittedAt,nowMs)>SUBMITTED_RECOVERY_GRACE_MS,true);
});
test("Supabase-origin Cloud Gate I4 orphan uniquely proves missing reciprocal owner and Submitted timestamp", () => {
  const params = {
    requestId: "recWwDHWDqLCt5R9x", requestStatus: "Submitted",
    requestIdeaIds: ["reca5y3ZPwFkgCPN1"], requestParentIds: [],
    submittedAt: null, requestCreatedAt: "2026-11-16T14:04:51.663Z",
    requestNotes: "origin=autonomous\norigin=prepare-to-review\\nez-photo-wait=off",
    ideaId: "reca5y3ZPwFkgCPN1", ideaStatus: "Promoted",
    ideaContentIds: ["recJZpW6lLIy621oY"],
    ideaPromotedContentId: "recJZpW6lLIy621oY",
    ideaRequestIds: ["recWwDHWDqLCt5R9x"],
    parentId: "recJZpW6lLIy621oY", parentRequestIds: [],
    parentIdeaIds: ["reca5y3ZPwFkgCPN1"],
    nowMs: Date.parse("2026-11-17T02:05:00Z"),
  };
  const result = verifySubmittedAutonomousOrphan(params);
  assert.deepEqual(result, {
    safe: true, reason: "uniquely_confirmed_autonomous_i4",
    parentId: params.parentId, repairLink: true, repairParentOwner: true,
  });
  const rebound = verifySubmittedAutonomousOrphan({
    ...params, parentRequestIds: [params.requestId], requestParentIds: [params.parentId],
  });
  assert.equal(rebound.safe, true);
  assert.equal(rebound.repairLink, false);
  assert.equal(rebound.repairParentOwner, false);
});

test("Supabase autonomous orphan recovery refuses missing identity, ambiguity, and fresh requests", () => {
  const valid = {
    requestId, requestStatus:"Submitted", requestIdeaIds:[ideaId],
    requestParentIds:[], submittedAt:null, requestCreatedAt:submittedAt,
    requestNotes:"origin=autonomous\norigin=prepare-to-review",
    ideaId, ideaStatus:"Promoted", ideaContentIds:[parentId],
    ideaPromotedContentId:parentId, ideaRequestIds:[requestId],
    parentId, parentRequestIds:[], parentIdeaIds:[ideaId], nowMs,
  };
  assert.equal(verifySubmittedAutonomousOrphan(valid).safe,true);
  // Real production notes contain line breaks, not the two-character \\n
  // sequence. Never mistake a serialized escape for an actual note line.
  assert.equal(verifySubmittedAutonomousOrphan({ ...valid,
    requestNotes: String.raw`origin=autonomous\\norigin=prepare-to-review`,
  }).safe, false);
  assert.equal(verifySubmittedAutonomousOrphan({ ...valid,
    requestNotes: "origin=autonomous\r\norigin=prepare-to-review",
  }).safe, true);
  for (const wrong of [
    { requestNotes:"origin=manual" },
    { requestStatus:"Ready" },
    { ideaStatus:"Approved" },
    { requestCreatedAt:null },
    { nowMs: Date.parse(submittedAt)+SUBMITTED_RECOVERY_GRACE_MS-1 },
    { requestIdeaIds:[] },
    { requestIdeaIds:[ideaId,"rec0uVrVeiUM6shp9"] },
    { ideaRequestIds:[] },
    { ideaRequestIds:[requestId,"rec0uVrVeiUM6shp9"] },
    { ideaContentIds:[] },
    { ideaContentIds:[parentId,"rec0uVrVeiUM6shp9"] },
    { ideaPromotedContentId:"rec0uVrVeiUM6shp9" },
    { parentIdeaIds:[] },
    { parentIdeaIds:["rec0uVrVeiUM6shp9"] },
    { parentRequestIds:["rec0uVrVeiUM6shp9"] },
    { parentRequestIds:[requestId,"rec0uVrVeiUM6shp9"] },
    { requestParentIds:["rec0uVrVeiUM6shp9"] },
  ]) {
    assert.equal(verifySubmittedAutonomousOrphan({ ...valid,...wrong }).safe,false,JSON.stringify(wrong));
  }
});

test("cron scans Submitted regardless of absent Promoted_Content_Item and readbacks before mutate", () => {
  const source=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
  const start=source.indexOf("export async function studioHealPromotedMissingFanout");
  const end=source.indexOf("/*__STUDIO_WORKER_END:studioHealPromotedMissingFanout__*/",start);
  const body=source.slice(start,end);
  assert.match(body,/\{Request_Status\}="Submitted"\)/);
  assert.doesNotMatch(body,/\{Request_Status\}="Submitted",\{Promoted_Content_Item\}!=BLANK\(\)/);
  assert.match(body,/verifySubmittedPromotionOwnership\(/);
  assert.match(body,/if \(!proof\.safe\)/);
  assert.match(body,/if \(!latestProof\.safe\) continue/);
  assert.match(body,/Promoted_Content_Item: \[latestProof\.parentId\]/);
  assert.match(body,/Promoted_Content_Item repair failed readback/);
  assert.match(body,/finalizeProductionRequestPromotion\(env, latest\.id, currentIdea, ctx\)/);
  assert.match(body,/verifySubmittedAutonomousOrphan\(/);
  assert.match(body,/Production_Request: \[latest\.id\]/);
  assert.match(body,/Content Item owner repair failed readback/);
  assert.doesNotMatch(body,/promoteProductionRequestViaI3I4\(/);
});
test("reroute only missing records and preserve already rendered siblings on repeated finalization",()=>{
  const source=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
  const start=source.indexOf("export async function completeProductionRequestPromotionSideEffects");
  const end=source.indexOf("/*__STUDIO_WORKER_END:completeProductionRequestPromotionSideEffects__*/",start);
  const body=source.slice(start,end);
  assert.match(body,/onlyMissing: !productionRequestRevisionOpen\(current\)/);
  assert.match(body,/String\(existingJob\?\.step \|\| ""\) === "escalated"/);
});
test("Rendering Review remains Chicago Instagram Reel only, never LA or auto-admitted",()=>{
  const policy={...REVIEW_PILOT,enabled:true};
  const o={id:"rec0uVrVeiUM6shp9",profile_id:CHICAGO_PROFILE_ID,
    output_type:"Instagram Reel",platform:"Instagram",render_status:"Rendered",
    final_file_id:"drive-video",review_session_exists:false};
  assert.equal(reviewEligibility(o,policy,"manual").allowed,true);
  assert.equal(reviewEligibility({...o,profile_id:"recF7UAn0LkMZZrWZ"},policy,"manual").reason,"OUTSIDE_PILOT_SCOPE");
  assert.equal(reviewEligibility({...o,output_type:"Facebook Reel"},policy,"manual").reason,"OUTSIDE_PILOT_SCOPE");
  assert.equal(reviewEligibility(o,policy,"automatic").reason,"AUTOMATIC_ENROLLMENT_DISABLED");
});

test("Submitted approval recovery is fair; Michigan Avenue never starves behind repeatedly failed older requests", () => {
  const mk = (id, submitted, tried = null) => ({ id, fields: { Submitted_At: submitted, Studio_Approval_Recovery_Last_Attempt_At: tried } });
  const older = mk("older", "2026-10-31T04:34:56.293Z");
  const middle = mk("middle", "2026-10-31T06:11:33.411Z");
  const michigan = mk("michigan", "2026-10-31T15:59:36.831Z");
  const field = (r, key) => r.fields[key];
  assert.deepEqual(orderSubmittedRecoveryRequests([older, middle, michigan], field).map(r => r.id), ["michigan", "middle", "older"]);
  michigan.fields.Studio_Approval_Recovery_Last_Attempt_At = "2026-10-31T17:10:00.000Z";
  assert.deepEqual(orderSubmittedRecoveryRequests([older, middle, michigan], field).map(r => r.id), ["middle", "older", "michigan"]);
  middle.fields.Studio_Approval_Recovery_Last_Attempt_At = "2026-10-31T17:11:00.000Z";
  older.fields.Studio_Approval_Recovery_Last_Attempt_At = "2026-10-31T17:12:00.000Z";
  assert.deepEqual(orderSubmittedRecoveryRequests([older, middle, michigan], field).map(r => r.id), ["michigan", "middle", "older"]);
});

test("Submitted recovery persists failure diagnostics but never fabricates approved status", () => {
  const source = readFileSync(new URL("./worker-functions-03.mjs",import.meta.url), "utf8");
  const body = source.split("export async function studioHealPromotedMissingFanout(")[1].split("/*__STUDIO_WORKER_END:studioHealPromotedMissingFanout__*/")[0];
  assert.match(body, /for \(const pendingRequest of orderSubmittedRecoveryRequests\(pending, f\)\)/);
  assert.match(body, /Studio_Approval_Recovery_Error: String\(error\?\.message \|\| error\)/);
  assert.match(body, /Studio_Approval_Recovery_Error: `ownership proof withheld:/);
  assert.match(body, /Studio Submitted recovery proof diagnostic failed/);
  assert.match(body, /Studio_Approval_Recovery_Last_Attempt_At: new Date\(\)\.toISOString\(\)/);
  assert.match(body, /if \(attemptedSubmitted\) break/);
  assert.match(body, /FIND\('\$\{proRec\}',ARRAYJOIN\(\{Production_Request_Output\}\)&""\)/);
  assert.doesNotMatch(body, /promoteProductionRequestViaI3I4\(/);
});

test("Submitted approval recovery owns an independent cron task, never two overlapping inline heal calls", () => {
  const entry = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  const calls = [...entry.matchAll(/studioHealPromotedMissingFanout\(env,/g)];
  assert.equal(calls.length, 2, "one invocation in each mutually exclusive guarded and legacy branch");
  const guardedStart = entry.indexOf("if (windowsOutageGuardedScheduler()) {");
  const guardedEnd = entry.indexOf("// #2853: verified independent Supabase production recovery",guardedStart);
  const guarded = entry.slice(guardedStart,guardedEnd);
  assert.match(guarded,/collectorMinute % 5 === 1 && !windowsOutageState\(\)\.active[\s\S]*?studioHealPromotedMissingFanout\(env, \{ limit: 4, ctx, guardedSelectedPhotoOnly: true \}\)/);
  assert.match(guarded,/return;\s*\}\s*$/);
  assert.ok(calls[0].index < guardedEnd && calls[1].index > guardedEnd);
  const independent = entry.indexOf("ctx.waitUntil(studioHealPromotedMissingFanout(env,");
  const publish = entry.indexOf("await studioReconcileOverdueScheduledPublishes(env");
  assert.ok(independent >= 0 && independent < publish, "recovery begins before lengthy publish maintenance");
  assert.match(entry, /studioPhase6WriteSource\(env\) === "supabase" \|\| airtableCooldownWaitMs\(\) <= AIRTABLE_SLOT_FAIL_FAST_MS\) \{\s*ctx.waitUntil\(studioHealPromotedMissingFanout/);
});

test("guarded selected-photo recovery proves exact original request, ordered media, receipt and stamp",async()=>{
  const selected=["receQLGWaNYmw24YB","recBn8siaz6xJX7kb","recCHN06osLEfjNjY"];
  const revision="fcefaddc-9097-4300-9bff-bbb709dcae04";
  const rid="rec6z2XqfKNBebQty",iid="recCVB6qbNYobDSj5",pid="recxgDvDGQJ0F872j";
  const fixture={
    request:{id:"request-uuid",airtable_record_id:rid,idea_candidate_id:"idea-uuid",
      promoted_content_item_id:null,request_status:"Submitted",publish_status:{Active:true},
      production_notes:"origin=prepare-to-review\n[selected-vo-revision.1] "+revision+"\n[selected-vo-intake.1] "+selected.join(","),
      production_job:{step:"stamp",job_id:"spj-d20c8c7bcecf",selected_photo_identity:{production_request_id:rid,selection_revision:revision,selected_ids:selected}},
      master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",
      master_assets:selected.map(media_asset_record_id=>({media_asset_record_id,google_drive_file_id:"drive-file",media_kind:"image"}))},
    idea:{id:"idea-uuid",airtable_record_id:iid,status:"Promoted",content_profile_id:"profile-uuid",
      payload:{Candidate_Status:"Promoted",Studio_Photo_Wait_Status:"Not Needed",
        Studio_Matched_Media_Assets:selected,Promoted_Content_Record_ID:pid,"Content Items":[pid],"Production Requests":[rid],
        Studio_Selected_VO_Receipt:{schema:"studio.selected-vo.1",request_id:rid,actor_id:"recaKAksAFrEv21RO",accepted_at:"2026-12-06T17:51:56Z",selection_revision:revision,selected_ids:selected}}},
    parent:{id:"parent-uuid",airtable_record_id:pid,production_request_id:"request-uuid",content_profile_id:"profile-uuid",content_status:"Ready for Voiceover",extras:{Source_Candidate:[iid]}},
  };
  assert.equal(guardedSelectedPhotoRecoveryEligible(fixture),true);
  const token="9c495032-b392-4ac1-a098-03289c530e88";
  let received;
  const proof=await commitGuardedFanoutProbe({...fixture,token,rest:async(path,options)=>{
    assert.equal(path,"rpc/studio_4090_selected_photo_job_cas"); assert.equal(options.method,"POST");
    received=options.body;return [{request_id:fixture.request.id,production_job:received.p_next_job,updated_at:"now"}];
  }});
  assert.equal(proof.token_sha256.length,64);assert.equal(proof.job_id,fixture.request.production_job.job_id);
  assert.deepEqual(received.p_expected_job,fixture.request.production_job);
  const {fanout_recovery_probe,...original}=received.p_next_job;
  assert.deepEqual(original,fixture.request.production_job);assert.deepEqual(fanout_recovery_probe,proof);
  await assert.rejects(()=>commitGuardedFanoutProbe({...fixture,token,rest:async()=>[]}),/checkpoint unverified/);
  for(const alter of [
    x=>x.request.airtable_record_id="recWz4cmYNpDuxbsy",
    x=>x.request.publish_status.Active=false,
    x=>x.request.publish_status.Test_Run_ID="test",
    x=>x.request.production_notes+="\n[factory-revision-open]",
    x=>x.request.production_notes="origin=autonomous",
    x=>x.request.production_job.step="escalated",
    x=>x.request.production_job.heal={recovery_class:"review_required"},
    x=>x.request.production_job.selected_photo_identity.selection_revision="bad",
    x=>x.request.master_assets.reverse(),
    x=>x.idea.production_mode="manual",
    x=>x.idea.payload.Studio_Hold_At="now",
    x=>x.idea.payload.Studio_Selected_VO_Receipt.request_id="recAAAAAAAAAAAAAA",
    x=>x.idea.payload.Studio_Matched_Media_Assets=[...selected].reverse(),
    x=>x.parent.production_request_id="other-request",
    x=>x.parent.content_profile_id="other-profile",
    x=>x.parent.content_status="Archived",
    x=>x.request.promoted_content_item_id="other-parent",
  ]) {const copy=structuredClone(fixture);alter(copy);assert.equal(guardedSelectedPhotoRecoveryEligible(copy),false);}
});
test("guarded sweep is scoped, leased and cannot enter the broad Promoted repair",()=>{
  const source=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
  const body=source.split("export async function studioHealPromotedMissingFanout(")[1].split("/*__STUDIO_WORKER_END:studioHealPromotedMissingFanout__*/")[0];
  assert.match(body,/production_job->>step=eq.stamp/);
  assert.match(body,/windowsOutageRetiredRequest\(pendingRequest.id\)/);
  assert.ok(body.indexOf('runnerWorkerLease(env, "claim_selected_photo_fanout"')<body.indexOf('guardedSelectedPhotoRecoveryEligible({request:'));
  assert.ok(body.indexOf('guardedSelectedPhotoRecoveryEligible({request:')<body.indexOf('finalizeProductionRequestPromotion(env, latest.id'));
  assert.match(body,/runnerWorkerLease\(env,"release",leaseIdeaId,leaseToken\)/);
  assert.ok(body.indexOf("if (guardedSelectedPhotoOnly) return [];")<body.indexOf('const requests = await listRecords'));
});

test("guarded fanout takes its turn before the competing same-minute ready queue and records denied broker receipts",()=>{
 const entry=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
 const body=entry.slice(entry.indexOf("// #4090: the guarded return"),entry.indexOf("// Scan fresh due slots",entry.indexOf("// #4090: the guarded return")));
 assert.match(body,/studioHealPromotedMissingFanout[\s\S]*?\.then\(\(\) => studioReadyProductionCronResume/);
 const source=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
 const lane=source.slice(source.indexOf("export async function studioHealPromotedMissingFanout"),source.indexOf("/*__STUDIO_WORKER_END:studioHealPromotedMissingFanout__*/"));
 assert.match(lane,/if \(!admission\.admitted\) \{[\s\S]*?attemptedSubmitted = true;[\s\S]*?throw new Error\("guarded selected-photo admission withheld: "/);
 assert.ok(lane.indexOf("commitGuardedFanoutProbe({request:")<lane.indexOf('runnerWorkerLease(env,"confirm_selected_photo_fanout"'));
 assert.ok(lane.indexOf('runnerWorkerLease(env,"confirm_selected_photo_fanout"')<lane.indexOf('finalizeProductionRequestPromotion(env, latest.id'));
 assert.match(lane,/if \(leaseToken\) await runnerWorkerLease\(env,"release",leaseIdeaId,leaseToken\)/);
});
