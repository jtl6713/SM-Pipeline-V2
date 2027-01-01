import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { submittedApprovalAge, verifySubmittedPromotionOwnership, verifySubmittedAutonomousOrphan, verifySubmittedSelectedPhotoOrphan, bindSelectedPhotoOrphanOwnership, selectedPhotoOrphanPlanEligible, orderSubmittedRecoveryRequests, SUBMITTED_RECOVERY_GRACE_MS, guardedSelectedPhotoRecoveryEligible, commitGuardedFanoutProbe, guardedAutonomousLibraryRecoveryEligible, planAutonomousLibraryFanout, linkAutonomousLibraryFanout, linkAutonomousLibraryOrphanParent, repairPhotoWaitRequestBacklink, readGuardedRecoveryOutputProof, nativeSelectedReviewOrigin, recoveredSelectedPhotoProducerWakeIdentity, reserveRecoveredSelectedPhotoProducerWake } from "./submitted-approval-recovery.mjs";
import { CHICAGO_PROFILE_ID, REVIEW_PILOT, reviewEligibility } from "./rendering-review-policy.mjs";


// Simulate PostgREST's explicit projection, including null values. A wide read
// or omission of any identity, review or dispatch field must fail this fixture.
const recoveryOutputProjectionFields=[
 "id","airtable_record_id","content_item_id","content_profile_id","platform","studio_output_type","test_run_id",
 "production_request_output_text","output_status","review_status","auto_publish_enabled","published_at",
 "platform_post_url","platform_publish_response","platform_publish_response_text","final_file_url","studio_preview_url","publish_status"
];
function projectedRecoveryOutputs(path,rows){
 const params=new URLSearchParams(path.split("?")[1]);
 assert.equal(params.get("limit"),"7");
 assert.deepEqual(new Set(params.get("select").split(",")),new Set([...recoveryOutputProjectionFields,"recovery_plan_refs:error_messages->Production_Request_Output"]));
 return rows.map(row=>({...Object.fromEntries(recoveryOutputProjectionFields.map(k=>[k,row[k]??null])),
   recovery_plan_refs:row.error_messages?.Production_Request_Output??null}));
}
test("guarded output ownership proof is projected and missing dispatch evidence denies",async()=>{
 const source={id:"o",airtable_record_id:"rec00000000000001",content_item_id:"parent",content_profile_id:"profile",
   platform:"Instagram",studio_output_type:"Reel",output_status:"In Production",review_status:"Pending Review",
   auto_publish_enabled:false,error_messages:{Production_Request_Output:["rec00000000000002"],private:"large payload"},
   output_caption:"large caption",platform_publish_response:{existing:"provider"}};
 let reads=0;
 const proof=await readGuardedRecoveryOutputProof(async path=>{
   reads++;assert.match(path,/^platform_outputs\?content_item_id=eq\.parent&/);
   return projectedRecoveryOutputs(path,[source]);
 },"parent");
 assert.equal(reads,1);
 assert.deepEqual(proof[0].error_messages,{Production_Request_Output:["rec00000000000002"]});
 assert.deepEqual(proof[0].platform_publish_response,{existing:"provider"});
 assert.equal(proof[0].review_status,"Pending Review");
 assert.ok(!("output_caption" in proof[0]));
 for(const field of ["recovery_plan_refs","platform_publish_response","review_status","published_at"]){
   await assert.rejects(()=>readGuardedRecoveryOutputProof(async path=>{
      const result=projectedRecoveryOutputs(path,[source]);delete result[0][field];return result;
   },"parent"),/projection unverified/);
 }
 await assert.rejects(()=>readGuardedRecoveryOutputProof(async path=>projectedRecoveryOutputs(path,Array(8).fill(source)),"parent"),/projection unverified/);
});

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
  assert.match(body,/request_status=eq\.Submitted/);
  assert.match(body,/Waiting for complete committed platform destination handoff/);
  assert.match(body,/Submitted stamp recovery scan unverified/);
  assert.doesNotMatch(body,/filterFormula: 'AND\(\{Test_Run_ID\}=BLANK\(\),\{Active\}=1,\{Request_Status\}="Submitted"\)'/);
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
  assert.match(body, /for \(const pendingRequest of orderSubmittedRecoveryRequests\(pending, f, \{oldestFirst:guardedSelectedPhotoOnly\}\)\)/);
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
  const calls = [...entry.matchAll(/runRecoveryPriorityProduction\(env,/g)];
  assert.equal(calls.length, 2, "one invocation in each mutually exclusive guarded and legacy branch");
  assert.doesNotMatch(entry,/studioHealPromotedMissingFanout\(env,/,"native fanout cannot bypass the shared gate");
  const adapter=readFileSync(new URL("./recovery-priority-adapters.mjs",import.meta.url),"utf8");
  assert.match(adapter,/runPriorityAdmission\(env\.STUDIO_MEDIA,\x27stuck_production\x27,actor,scheduledAt,async\(scope\)=>\{[\s\S]*?studioHealPromotedMissingFanout\(env,\{limit:4,ctx,guardedSelectedPhotoOnly:true,\s*postIncidentOnly:scope\?\.postIncidentOnly===true,agentRecoveryProfiles:PRODUCTION_AGENT_PROFILE_IDS,agentRecoveryHealthy:healthy\}\)/,"agent can only call the scoped guarded producer through the shared gate");
  assert.match(adapter,/runPriorityAdmission\(env\.STUDIO_MEDIA,\x27stuck_production\x27,actor,scheduledAt,async\(scope\)=>\{[\s\S]*?await studioHealPromotedMissingFanout\(env,\{limit,ctx,guardedSelectedPhotoOnly:guarded,postIncidentOnly:scope\?\.postIncidentOnly===true\}\)/,"legacy remains behind the same gate");
  const guardedStart = entry.indexOf("if (windowsOutageGuardedScheduler()) {");
  const guardedEnd = entry.indexOf("// #2853: verified independent Supabase production recovery",guardedStart);
  const guarded = entry.slice(guardedStart,guardedEnd);
  assert.match(guarded,/collectorMinute % 5 === 1 && !windowsOutageState\(\)\.active[\s\S]*?runRecoveryPriorityProduction\(env,ctx,scheduledAt,\{actor:'legacy',guarded:true,limit:4\}\)/);
  assert.match(guarded,/return;\s*\}\s*$/);
  assert.ok(calls[0].index < guardedEnd && calls[1].index > guardedEnd);
  const independent = entry.indexOf("ctx.waitUntil(runRecoveryPriorityProduction(env,ctx,scheduledAt,{actor:'legacy',guarded:false");
  const publish = entry.indexOf("await studioReconcileOverdueScheduledPublishes(env");
  assert.ok(independent >= 0 && independent < publish, "recovery begins before lengthy publish maintenance");
  assert.match(entry, /studioPhase6WriteSource\(env\) === "supabase" \|\| airtableCooldownWaitMs\(\) <= AIRTABLE_SLOT_FAIL_FAST_MS\) \{\s*ctx.waitUntil\(runRecoveryPriorityProduction/);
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
 assert.match(body,/runRecoveryPriorityProduction[\s\S]*?\.then\(\(\) => studioReadyProductionCronResume/);
 const source=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
 const lane=source.slice(source.indexOf("export async function studioHealPromotedMissingFanout"),source.indexOf("/*__STUDIO_WORKER_END:studioHealPromotedMissingFanout__*/"));
 assert.match(lane,/if \(!admission\.admitted\) \{[\s\S]*?attemptedSubmitted = true;[\s\S]*?throw new Error\(libraryRecovery[\s\S]*?guarded selected-photo admission withheld: "/);
 assert.ok(lane.indexOf("commitGuardedFanoutProbe({request:")<lane.indexOf('runnerWorkerLease(env,"confirm_selected_photo_fanout"'));
 assert.ok(lane.indexOf('runnerWorkerLease(env,"confirm_selected_photo_fanout"')<lane.indexOf('finalizeProductionRequestPromotion(env, latest.id'));
 assert.match(lane,/if \(leaseToken\) await runnerWorkerLease\(env,"release",leaseIdeaId,leaseToken\)/);
});


test("automatic library stamp recovery preserves reverse-owned held Shorts and creates only missing Stories",async()=>{
 const rid="recs3qslILVOAx64x",iid="recyrFR5eCE8NAt32",cid="recnhR2HQBXYs7dBS";
 const destinations=[["Instagram","Reel"],["Facebook","Reel"],["TikTok","Video Draft"],["YouTube","Short"],["Instagram","Story"],["Facebook","Story"]];
 const request={id:"request",airtable_record_id:rid,idea_candidate_id:"idea",request_status:"Submitted",
  production_notes:"origin=autonomous cited_trend=library\n\nIdea creative direction",publish_status:{Active:true},
  production_job:{schema_version:"studio.production-job.1",step:"stamp",job_id:"spj",route:"uploaded:photo_sequence",detail:"Waiting for complete committed platform destination handoff"},
  master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",
  master_assets:[{media_kind:"photo",media_asset_record_id:"recxkPFegEnCK9rXL",google_drive_file_id:"drive"}],
  output_plan:{production_request_record_id:rid,source_asset_count:1,photo_count_kind:"single-photo",items:destinations.map(([platform,output_type])=>({platform,output_type}))}};
 const idea={id:"idea",airtable_record_id:iid,content_profile_id:"profile",status:"Promoted",production_mode:"automatic",production_source:"idea",
  payload:{Production_Content_Type:"Vertical Short Video",Production_Include_Voiceover:"Yes",Promoted_Content_Record_ID:cid,"Content Items":[cid],"Production Requests":[rid]}};
 const parent={id:"parent",airtable_record_id:cid,production_request_id:request.id,content_profile_id:"profile",extras:{Source_Candidate:[iid]}};
 const fixture={request,idea,parent};
 assert.equal(guardedAutonomousLibraryRecoveryEligible(fixture),true);
 // Exact unlinked I4 owner may be attached only with six empty directives,
 // no existing owner or outputs, source uniqueness and the shared lease.
 const orphan={...parent,production_request_id:null,updated_at:"2026-12-09T05:09:00Z"};
 const emptyRequest={...request,promoted_content_item_id:null,updated_at:"2026-12-09T00:08:00Z"};
 const emptyPlans=destinations.map(([platform,output_type],n)=>({id:"plan"+n,airtable_record_id:"rec"+String(n).padStart(14,"0"),production_request_id:request.id,enabled:true,platform,output_type,content_item_id:null,platform_output_id:null}));
 let attaches=0;
 function makeRest({duplicate=false,existingOutput=false,alreadyLinked=false,stale=false}={}){
   let live={...orphan};
   return async(path,opts)=>{
     if(opts){attaches++;assert.match(path,/production_request_id=is.null&updated_at=eq./);assert.deepEqual(Object.keys(opts.body).sort(),["production_request_id","updated_at"]);
       if(stale)return [];
       live={...live,production_request_id:request.id,updated_at:opts.body.updated_at};return [{id:live.id,production_request_id:live.production_request_id}];}
     if(path.startsWith("production_requests?id="))return [emptyRequest];
     if(path.startsWith("idea_candidates?"))return [idea];
     if(path.startsWith("content_items?airtable_record_id="))return [live];
     if(path.startsWith("content_items?production_request_id="))return alreadyLinked?[{id:"other"}]:[];
     if(path.startsWith("content_items?extras->Source_Candidate="))return duplicate?[{id:parent.id},{id:"other"}]:[{id:parent.id}];
     if(path.startsWith("production_requests?idea_candidate_id="))return [{id:request.id}];
     if(path.startsWith("production_request_outputs?"))return emptyPlans;
     if(path.startsWith("platform_outputs?"))return existingOutput?[{id:"other"}]:[];
     throw Error("unexpected path "+path);
   };
 }
 const args={request:emptyRequest,idea,parentId:cid,assertOwned:()=>{}};
 assert.equal((await linkAutonomousLibraryOrphanParent({...args,rest:makeRest()})).production_request_id,request.id);
 assert.equal(attaches,1);
 for(const opts of [{duplicate:true},{existingOutput:true},{alreadyLinked:true}]){
   await assert.rejects(()=>linkAutonomousLibraryOrphanParent({...args,rest:makeRest(opts)}),/already owned or has destination evidence/);
 }
 assert.equal(attaches,1);
 await assert.rejects(()=>linkAutonomousLibraryOrphanParent({...args,rest:makeRest(),assertOwned:()=>{throw Error("lease lost")}}),/lease lost/);
 assert.equal(attaches,1);
 await assert.rejects(()=>linkAutonomousLibraryOrphanParent({...args,rest:makeRest({stale:true})}),/CAS unverified/);

 for(const alter of [x=>x.idea.production_mode="manual",x=>x.idea.payload.Studio_Hold_At="now",x=>x.parent.content_profile_id="wrong",
  x=>x.request.production_job.selected_photo_identity={},x=>x.request.production_notes+="\n[factory-revision-open]",
  x=>x.request.master_assets[0].google_drive_file_id="",x=>x.request.output_plan.items.pop(),x=>x.request.publish_status.Approved_At="now"]){
  const bad=structuredClone(fixture);alter(bad);assert.equal(guardedAutonomousLibraryRecoveryEligible(bad),false);
 }
 const plans=destinations.map(([platform,output_type],i)=>({id:"plan"+i,airtable_record_id:"rec"+String(i).padStart(14,"0"),production_request_id:request.id,enabled:true,platform,output_type,updated_at:"2026-12-08T20:00:00Z",content_item_id:i<3?parent.id:null,platform_output_id:i<3?"out"+i:null}));
 const outputs=plans.slice(0,4).map((p,i)=>({id:"out"+i,airtable_record_id:"rec"+String(20+i).padStart(14,"0"),content_item_id:parent.id,content_profile_id:parent.content_profile_id,platform:p.platform,studio_output_type:p.output_type,output_status:"In Production",review_status:i===3?"Pending Review":null,do_not_publish:i===3,publish_hold_reason:i===3?"original hold":null,auto_publish_enabled:false,error_messages:{Production_Request_Output:[p.airtable_record_id]}}));
 const data={request,parent,plans,outputs}; const decision=planAutonomousLibraryFanout(data);
 assert.equal(decision.ok,true);assert.equal(decision.links.length,1);assert.equal(decision.links[0].output.id,"out3");
 assert.deepEqual(decision.missing.map(p=>p.output_type),["Story","Story"]);
 for(const alter of [x=>x.outputs[3].error_messages.Production_Request_Output=[],x=>x.outputs[3].platform="Facebook",x=>x.outputs[3].content_profile_id="wrong",x=>x.outputs[3].review_status="Approved",x=>x.outputs.push({...x.outputs[3],id:"other"}),x=>x.plans[3].platform_output_id="wrong",x=>x.plans[4].enabled=false]){
  const bad=structuredClone(data);alter(bad);assert.equal(planAutonomousLibraryFanout(bad).ok,false);
 }
 let writes=0;const before=structuredClone(outputs);
 const rest=async(path,opts)=>{
  if(opts){writes++;assert.match(path,/^production_request_outputs\?/);assert.match(path,/platform_output_id=is.null/);
   assert.deepEqual(Object.keys(opts.body).sort(),["content_item_id","platform_output_id","updated_at"]);
   assert.equal(opts.body.platform_output_id,"out3");return [{id:"plan3",content_item_id:parent.id,platform_output_id:"out3"}];}
  if(path.includes("platform_output_id=eq."))return [];
  if(path.startsWith("platform_outputs?"))return projectedRecoveryOutputs(path,outputs);
  return plans;
 };
 assert.deepEqual(await linkAutonomousLibraryFanout({request,parent,rest,assertOwned:()=>{}}),{linked:1,missing:2});
 assert.equal(writes,1);assert.deepEqual(outputs,before);
 await assert.rejects(()=>linkAutonomousLibraryFanout({request,parent,rest:async(path,opts)=>opts?[]:rest(path),assertOwned:()=>{}}),/CAS unverified/);
 await assert.rejects(()=>linkAutonomousLibraryFanout({request,parent,rest,assertOwned:()=>{throw Error("lease lost")}}),/lease lost/);
 const source=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
 assert.match(source,/rpc\/studio_guarded_production_discovery/);
 const discoverySql=readFileSync(new URL("./migrations/20261218_guarded_production_discovery.sql",import.meta.url),"utf8");
 assert.match(discoverySql,/production_job->>'route'='uploaded:photo_sequence'/);
 assert.match(discoverySql,/production_notes LIKE 'origin=autonomous cited_trend=library%'/);
 assert.match(source,/libraryRecovery\s*\? await runnerWorkerLease\(env, "claim_autonomous_library_fanout"/);
 assert.match(source,/recoveryHold:true,recoveryReviewOnly:true,skipDirectiveSync:true/);
});

test("ordinary photo-wait recovery proves exact accepted video and preserves advanced committed siblings (#3094)", async()=>{
 const rid="recs3qslILVOAx64x",iid="recyrFR5eCE8NAt32",cid="recnhR2HQBXYs7dBS";
 const assets=["recxkPFegEnCK9rXL","rec00000000000001"];
 const destinations=[["Instagram","Reel"],["Facebook","Reel"],["TikTok","Video Draft"],["YouTube","Short"],["Instagram","Story"],["Facebook","Story"]];
 const request={id:"request",airtable_record_id:rid,idea_candidate_id:"idea",promoted_content_item_id:"parent",request_status:"Submitted",
  production_notes:"origin=autonomous",publish_status:{Active:true,Master_Content_Type:"Vertical Short Video",Voiceover_Mode:"Yes"},
  production_job:{schema_version:"studio.production-job.1",step:"stamp",job_id:"spj",route:"uploaded:photo_sequence",detail:"Waiting for complete committed platform destination handoff"},
  master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",
  master_assets:assets.map((media_asset_record_id,n)=>({media_kind:"photo",media_asset_record_id,google_drive_file_id:"drive"+n,source:"idea_photo_wait",authoritative_storage:"google_drive",order:n+1})),
  output_plan:{production_request_record_id:rid,source_asset_count:2,photo_count_kind:"multiple-photos",items:destinations.map(([platform,output_type])=>({platform,output_type}))}};
 const idea={id:"idea",airtable_record_id:iid,content_profile_id:"profile",status:"Promoted",production_mode:"automatic",production_source:"idea",
  payload:{Production_Content_Type:"Vertical Short Video",Production_Include_Voiceover:"Yes",Studio_Photo_Wait_Status:"Ready",Studio_Matched_Media_Assets:assets,
   Production_Config_Notes:"Approved via I2/I3 video configuration form. Content type=Vertical Short Video; platforms=Instagram,Facebook,TikTok,YouTube; include_voiceover=Yes;",
   Promoted_Content_Record_ID:cid,"Content Items":[cid],"Production Requests":[rid]}};
 const parent={id:"parent",airtable_record_id:cid,production_request_id:request.id,content_profile_id:"profile",extras:{Source_Candidate:[iid]}};
 const fixture={request,idea,parent};
 assert.equal(guardedAutonomousLibraryRecoveryEligible(fixture),true);
 for(const alter of [
  x=>x.idea.payload.Production_Content_Type="Carousel",
  x=>x.idea.payload.Production_Config_Notes="Approved via I2/I3 carousel configuration form. Content type=Carousel;",
  x=>x.idea.payload.Studio_Photo_Wait_Status="Waiting",
  x=>x.idea.payload.Studio_Matched_Media_Assets.reverse(),
  x=>x.request.master_assets[0].source="other",
  x=>x.request.master_assets[0].authoritative_storage="other",
  x=>x.request.master_assets[0].order=2,
  x=>x.request.publish_status.Master_Content_Type="Carousel",
  x=>x.request.promoted_content_item_id=null,
  x=>x.idea.production_mode="manual",
  x=>x.idea.payload.Studio_Hold_At="now",
  x=>x.request.production_notes="origin=autonomous\n[factory-revision-open]",
  x=>x.request.publish_status.Approved_At="now",
  x=>x.parent.content_profile_id="wrong",
 ]) {
  const bad=structuredClone(fixture);alter(bad);
  assert.equal(guardedAutonomousLibraryRecoveryEligible(bad),false);
 }
 const plans=destinations.map(([platform,output_type],i)=>({id:"plan"+i,airtable_record_id:"rec"+String(i).padStart(14,"0"),production_request_id:request.id,enabled:true,platform,output_type,updated_at:"now",content_item_id:i<4?parent.id:null,platform_output_id:i<4?"out"+i:null}));
 const outputs=plans.slice(0,4).map((p,i)=>({id:"out"+i,airtable_record_id:"rec"+String(20+i).padStart(14,"0"),content_item_id:parent.id,content_profile_id:parent.content_profile_id,platform:p.platform,studio_output_type:p.output_type,
  output_status:["In Production","Ready for Review","Approved for Publishing","Published"][i],
  review_status:["Pending Review","Review Sent","Approved","Approved"][i],
  publish_status:["Not Ready","Not Ready","Ready to Publish","Published"][i],
  final_file_url:i?"existing-file":null,auto_publish_enabled:i>=2,published_at:i===3?"2026-12-12T00:00:00Z":null,
  do_not_publish:i===0,error_messages:{Production_Request_Output:[p.airtable_record_id]},production_request_output_text:JSON.stringify([p.airtable_record_id])}));
 const data={request,parent,plans,outputs};
 const decision=planAutonomousLibraryFanout(data);
 assert.equal(decision.ok,true);
 assert.equal(decision.links.length,0);
 assert.deepEqual(decision.missing.map(p=>p.id),["plan4","plan5"]);
 for(const alter of [
  x=>x.plans[3].platform_output_id=null,
  x=>x.plans[2].content_item_id=null,
  x=>x.outputs[3].review_status="Pending Review",
  x=>x.outputs[3].published_at=null,
  x=>x.outputs[1].final_file_url=null,
  x=>x.outputs[1].production_request_output_text="[]",
  x=>x.outputs[0].auto_publish_enabled=true,
  x=>x.outputs.push({...x.outputs[3],id:"duplicate"}),
  x=>x.outputs[3].content_profile_id="wrong",
  x=>x.request.production_notes="origin=autonomous cited_trend=library",
 ]) {
  const bad=structuredClone(data);alter(bad);
  assert.equal(planAutonomousLibraryFanout(bad).ok,false);
 }
 const before=structuredClone(outputs);
 let writes=0;
 const rest=async(path,opts)=>{
  if(opts){writes++;throw Error("existing sibling must not be written");}
  if(path.includes("platform_output_id=in."))return plans.slice(0,4).map(p=>({id:p.id,platform_output_id:p.platform_output_id}));
  if(path.startsWith("platform_outputs?"))return projectedRecoveryOutputs(path,outputs);
  return plans;
 };
 assert.deepEqual(await linkAutonomousLibraryFanout({request,parent,rest,assertOwned:()=>{}}),{linked:0,missing:2});
 assert.equal(writes,0);assert.deepEqual(outputs,before);
 await assert.rejects(()=>linkAutonomousLibraryFanout({request,parent,assertOwned:()=>{},rest:async(path,opts)=>path.includes("platform_output_id=in.")?[{id:"other",platform_output_id:"out0"}]:rest(path,opts)}),/already claimed/);
 // #4632: keep the old eligibility gate strict, but repair the exact
 // missing backlink without changing the request stage, sibling or hold.
 const missing={...request,promoted_content_item_id:null,updated_at:"2026-12-14T05:00:00Z"};
 for(const defect of ["none","competing","manual","reverse","changed","lost_lease"]){
  let current=structuredClone(missing), writes=[];
  const ci=structuredClone(idea), cc=structuredClone(parent), oo=structuredClone(outputs);
  if(defect==="manual")ci.production_mode="manual";
  if(defect==="reverse")oo[0].production_request_output_text="[]";
  const read=async(path,opts)=>{
    if(opts){
      assert.match(path,/request_status=eq.Submitted&promoted_content_item_id=is.null&updated_at=eq./);
      assert.deepEqual(opts.body,{promoted_content_item_id:parent.id});
      writes.push(opts.body);current={...current,...opts.body};
      return [current];
    }
    if(path.startsWith("production_requests?id=eq."))return [defect==="changed"?{...current,updated_at:"changed"}:current];
    if(path.startsWith("idea_candidates?id=eq."))return [ci];
    if(path.startsWith("content_items?id=eq."))return [cc];
    if(path.startsWith("content_items?"))return [{id:parent.id}];
    if(path.startsWith("production_requests?promoted_content_item_id="))return defect==="competing"?[{id:"other"}]:[];
    if(path.startsWith("production_requests?idea_candidate_id="))return [{id:request.id}];
    if(path.startsWith("production_request_outputs?platform_output_id=in."))return plans.slice(0,4).map(p=>({id:p.id,platform_output_id:p.platform_output_id}));
    if(path.startsWith("production_request_outputs?"))return plans;
    if(path.startsWith("platform_outputs?"))return projectedRecoveryOutputs(path,oo);
    throw Error("unexpected query");
  };
  const run=()=>repairPhotoWaitRequestBacklink({request:missing,idea,parent,rest:read,assertOwned:()=>{if(defect==="lost_lease")throw Error("lease lost");}});
  if(defect==="none"){
    const repaired=await run();
    assert.equal(repaired.request_status,"Submitted");
    assert.equal(repaired.promoted_content_item_id,parent.id);
    assert.equal(repaired.production_job.job_id,request.production_job.job_id);
    assert.equal(writes.length,1);assert.deepEqual(oo,outputs);
  }else{
    await assert.rejects(run);assert.equal(writes.length,0);
  }
 }
 const worker=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
 assert.match(worker,/rpc\/studio_guarded_production_discovery/);
 const discoverySql=readFileSync(new URL("./migrations/20261218_guarded_production_discovery.sql",import.meta.url),"utf8");
 assert.match(discoverySql,/production_notes='origin=autonomous'/);
 assert.match(worker,/libraryRecovery && latestProof\.repairParentOwner/);
 assert.match(worker,/resumeExistingProducerOnly:photoWaitRecovery/);
 const finalizer=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
 assert.match(finalizer,/options\.resumeExistingProducerOnly === true[\s\S]*?currentJob\?\.step!=="stamp"[\s\S]*?enqueueStudioProductionJob\(env, requestRecordId, \{resume:true\}\)/);
});

test("photo-wait carousel resumes its exact partially committed native-photo family", async()=>{
 const rid="recYRODQWRRkZYjHG",iid="recrCk1TIg055cLtt",cid="recguvicBU92scw6L";
 const assets=["recUpOTbrTY78qKeV","rec6qUDpKzQclxPfw"];
 const destinations=[["Instagram","Carousel"],["Facebook","Multi-Image Post"],["TikTok","Multi-Photo"]];
 const request={id:"request",airtable_record_id:rid,idea_candidate_id:"idea",promoted_content_item_id:"parent",request_status:"Submitted",
  production_notes:"origin=autonomous",publish_status:{Active:true,Master_Content_Type:"Carousel",Voiceover_Mode:"Yes"},
  production_job:{schema_version:"studio.production-job.1",step:"stamp",job_id:"spj",route:"uploaded:photo_sequence",detail:"Waiting for complete committed platform destination handoff"},
  master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",
  master_assets:assets.map((media_asset_record_id,n)=>({media_kind:"photo",media_asset_record_id,google_drive_file_id:"drive"+n,source:"idea_photo_wait",authoritative_storage:"google_drive",order:n+1})),
  output_plan:{production_request_record_id:rid,source_asset_count:2,photo_count_kind:"multiple-photos",items:destinations.map(([platform,output_type])=>({platform,output_type}))}};
 const idea={id:"idea",airtable_record_id:iid,content_profile_id:"profile",status:"Promoted",production_mode:"automatic",production_source:"idea",
  payload:{Production_Content_Type:"Carousel",Production_Include_Voiceover:"Yes",Studio_Photo_Wait_Status:"Ready",Studio_Matched_Media_Assets:assets,
   Production_Config_Notes:"Approved via I2/I3 carousel configuration form. Content type=Carousel; platforms=Instagram,Facebook,TikTok; include_voiceover=Yes;",
   Promoted_Content_Record_ID:cid,"Content Items":[cid],"Production Requests":[rid]}};
 const parent={id:"parent",airtable_record_id:cid,production_request_id:request.id,content_profile_id:"profile",extras:{Source_Candidate:[iid]}};
 const fixture={request,idea,parent};
 assert.equal(guardedAutonomousLibraryRecoveryEligible(fixture),true);
 for(const alter of [
   x=>x.idea.production_mode="manual",x=>x.idea.payload.Studio_Hold_At="now",
   x=>x.idea.payload.Studio_Photo_Wait_Status="Waiting",x=>x.idea.payload.Studio_Matched_Media_Assets.reverse(),
   x=>x.request.master_assets[0].order=2,x=>x.request.master_assets[0].authoritative_storage="other",
   x=>x.idea.payload.Production_Config_Notes="Approved via I2/I3 carousel configuration form. Content type=Carousel; platforms=Instagram; include_voiceover=Yes;",
   x=>x.request.output_plan.items[0].output_type="Reel",x=>x.request.output_plan.items.pop(),
   x=>x.parent.content_profile_id="other",x=>x.request.publish_status.Approved_At="now",
   x=>x.request.promoted_content_item_id=null,x=>x.request.production_notes="origin=autonomous cited_trend=library",
 ]) {const bad=structuredClone(fixture);alter(bad);assert.equal(guardedAutonomousLibraryRecoveryEligible(bad),false);}
 const plans=destinations.map(([platform,output_type],n)=>({id:"plan"+n,airtable_record_id:"rec"+String(n).padStart(14,"0"),production_request_id:request.id,enabled:true,platform,output_type,updated_at:"now",content_item_id:n===0?parent.id:null,platform_output_id:n===0?"out0":null}));
 const output={id:"out0",airtable_record_id:"rec0fm2C82wa0ELcG",content_item_id:parent.id,content_profile_id:"profile",platform:"Instagram",studio_output_type:"Carousel",output_status:"In Production",review_status:"Pending Review",auto_publish_enabled:false,error_messages:{Production_Request_Output:[plans[0].airtable_record_id]},production_request_output_text:JSON.stringify([plans[0].airtable_record_id])};
 const data={request,parent,plans,outputs:[output]};
 assert.deepEqual(planAutonomousLibraryFanout(data).missing.map(x=>x.id),["plan1","plan2"]);
 for(const alter of [x=>x.plans[0].platform_output_id="other",x=>x.outputs[0].content_profile_id="other",x=>x.outputs[0].production_request_output_text="[]",x=>x.plans[2].enabled=false,x=>x.outputs.push({...x.outputs[0],id:"duplicate"}),x=>x.request.output_plan.items[2].output_type="Video Draft"]) {
   const bad=structuredClone(data);alter(bad);assert.equal(planAutonomousLibraryFanout(bad).ok,false);
 }
 // #2810: a previously approved sibling must never trigger a second fanout.
 const linked=plans.map((p,n)=>({...p,content_item_id:parent.id,platform_output_id:"out"+n}));
 const existing=linked.map((p,n)=>({...output,id:p.platform_output_id,airtable_record_id:"rec"+String(100+n).padStart(14,"0"),
   platform:p.platform,studio_output_type:p.output_type,error_messages:{Production_Request_Output:[p.airtable_record_id]},
   production_request_output_text:JSON.stringify([p.airtable_record_id]),
   ...(n===1?{output_status:"Approved for Publishing",review_status:"Approved",final_file_url:"https://example.invalid/approved"}:{})}));
 const completed={request,parent,plans:linked,outputs:existing};
 assert.deepEqual(planAutonomousLibraryFanout(completed),{ok:true,links:[],missing:[]});
 linked[1].platform_output_id=null;
 assert.equal(planAutonomousLibraryFanout(completed).ok,false);
 const missing={...request,promoted_content_item_id:null,updated_at:"revision"};
 for(const defect of ["none","competing","reverse","changed","lost_lease"]){
  let current=structuredClone(missing), writes=0;const rows=structuredClone([output]);
  if(defect==="reverse")rows[0].production_request_output_text="[]";
  const rest=async(path,opts)=>{
   if(opts){writes++;assert.deepEqual(opts.body,{promoted_content_item_id:parent.id});current={...current,...opts.body};return [current];}
   if(path.startsWith("production_requests?id=eq."))return [defect==="changed"?{...current,updated_at:"changed"}:current];
   if(path.startsWith("idea_candidates?id=eq."))return [idea];
   if(path.startsWith("content_items?id=eq."))return [parent];
   if(path.startsWith("content_items?"))return [{id:parent.id}];
   if(path.startsWith("production_requests?promoted_content_item_id="))return defect==="competing"?[{id:"other"}]:[];
   if(path.startsWith("production_requests?idea_candidate_id="))return [{id:request.id}];
   if(path.startsWith("production_request_outputs?platform_output_id=in."))return [{id:plans[0].id,platform_output_id:output.id}];
   if(path.startsWith("production_request_outputs?"))return plans;
   if(path.startsWith("platform_outputs?"))return projectedRecoveryOutputs(path,rows);
   throw Error("unexpected path "+path);
  };
  const run=()=>repairPhotoWaitRequestBacklink({request:missing,idea,parent,rest,assertOwned:()=>{if(defect==="lost_lease")throw Error("lease lost");}});
  if(defect==="none"){const repaired=await run();assert.equal(repaired.promoted_content_item_id,parent.id);assert.equal(writes,1);assert.deepEqual(rows,[output]);}
  else {await assert.rejects(run);assert.equal(writes,0);}
 }
});

test("#3334 original native Feed Post with two missing reciprocal links reattaches the exact parent under lease, never creates outputs",async()=>{
 const rid="recdAmrBOcDDm8Z6k",iid="reclVjWmg8dEgeIl0",cid="rec6uqT6d6pa9185u";
 const assets=["recWpKhMTw6tYjlZ9","rec0CCpsUH5LLKHbL","recL5tN2odNHWolR4","recpfDPWr3qzoxWSF"];
 const dest=[["Instagram","Carousel"],["Facebook","Multi-Image Post"]];
 const request={id:"request",airtable_record_id:rid,idea_candidate_id:"idea",promoted_content_item_id:null,request_status:"Submitted",updated_at:"revision",
   production_notes:"origin=autonomous",publish_status:{Active:true,Master_Content_Type:"Feed Post",Voiceover_Mode:"Yes",Target_Platforms:["Instagram","Facebook"]},
   production_job:{schema_version:"studio.production-job.1",step:"stamp",job_id:"spj-1e27498f29b6",route:"uploaded:photo_sequence",detail:"Waiting for complete committed platform destination handoff"},
   master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",
   master_assets:assets.map((media_asset_record_id,n)=>({media_kind:"photo",media_asset_record_id,google_drive_file_id:"drive"+n,source:"idea_photo_wait",authoritative_storage:"google_drive",order:n+1})),
   variant_manifest:{plan_complete:true,plan_ready_count:8,plan_target_count:8,assets:assets.map((media_asset_record_id,n)=>({media_asset_record_id,variants:{"4:5":{preview_status:"Ready",google_drive_file_id:"variant"+n}}}))},
   output_plan:{production_request_record_id:rid,source_asset_count:4,photo_count_kind:"multiple-photos",items:dest.map(([platform,output_type])=>({platform,output_type,aspect_ratio:"4:5"}))}};
 const idea={id:"idea",airtable_record_id:iid,content_profile_id:"profile",status:"Promoted",production_mode:"automatic",production_source:"idea",
   payload:{Production_Content_Type:"Feed Post",Production_Include_Voiceover:"Yes",Studio_Photo_Wait_Status:"Ready",Studio_Matched_Media_Assets:assets,
   Production_Config_Notes:"Approved via I2 production config button. Content type=Feed Post; platforms=Instagram,Facebook; image mode=; slide count=; received=2026-12-17T04:17:19.831Z",
   Promoted_Content_Record_ID:cid,"Content Items":[cid],"Production Requests":[rid]}};
 const parent={id:"parent",airtable_record_id:cid,production_request_id:null,content_profile_id:"profile",content_status:"Idea Approved",updated_at:"parent-revision",extras:{Source_Candidate:[iid]}};
 const plans=dest.map(([platform,output_type],n)=>({id:"plan"+n,airtable_record_id:"rec"+String(n).padStart(14,"0"),production_request_id:request.id,enabled:true,platform,output_type,updated_at:"now",content_item_id:null,platform_output_id:null}));
 const fixture={request:{...request,promoted_content_item_id:parent.id},idea,parent:{...parent,production_request_id:request.id}};
 assert.equal(guardedAutonomousLibraryRecoveryEligible(fixture),true);
 assert.equal(guardedAutonomousLibraryRecoveryEligible({request,idea,parent}),false);
 for(const alter of [
  x=>x.request.publish_status.Target_Platforms.push("TikTok"),
  x=>x.request.output_plan.items[0].aspect_ratio="9:16",
  x=>x.request.variant_manifest.plan_complete=false,
  x=>x.request.variant_manifest.plan_ready_count=7,
  x=>x.request.variant_manifest.assets[0].variants["4:5"].google_drive_file_id="",
  x=>x.request.variant_manifest.assets.reverse(),
  x=>x.request.publish_status.Approved_At="now",
  x=>x.idea.payload.Production_Config_Notes="unapproved",
  x=>x.idea.payload.Studio_Matched_Media_Assets.reverse(),
  x=>x.idea.payload.Studio_Hold_At="now",
  x=>x.parent.content_profile_id="other",
  x=>x.request.output_plan.items.push({platform:"TikTok",output_type:"Multi-Photo",aspect_ratio:"4:5"})
 ]){const bad=structuredClone(fixture);alter(bad);assert.equal(guardedAutonomousLibraryRecoveryEligible(bad),false);}
 for(const defect of ["none","competing_backlink","duplicate_source","existing_output","linked_plan","changed_parent","lost_lease","split_retry"]){
  let req=structuredClone(request),par=structuredClone(parent),writes=[],attempts=0;
  const rest=async(path,opts)=>{
   if(opts){
    writes.push({path,body:opts.body});
    if(path.startsWith("content_items?id=")){
     assert.match(path,/production_request_id=is.null/);assert.match(path,/updated_at=eq.parent-revision/);
     if(defect==="changed_parent")return [];
     par={...par,...opts.body};return [{id:par.id,production_request_id:par.production_request_id}];
    }
    assert.match(path,/promoted_content_item_id=is.null/);assert.deepEqual(opts.body,{promoted_content_item_id:par.id});
    req={...req,...opts.body};return [req];
   }
   if(path.startsWith("production_requests?id=eq."))return [req];
   if(path.startsWith("idea_candidates?id=eq."))return [idea];
   if(path.startsWith("content_items?airtable_record_id=")||path.startsWith("content_items?id=eq."))return [par];
   if(path.startsWith("content_items?production_request_id="))return par.production_request_id?[{id:par.id}]:[];
   if(path.startsWith("content_items?extras->Source_Candidate="))return defect==="duplicate_source"?[{id:par.id},{id:"other"}]:[{id:par.id}];
   if(path.startsWith("production_requests?promoted_content_item_id="))return defect==="competing_backlink"?[{id:"other"}]:[];
   if(path.startsWith("production_requests?idea_candidate_id="))return [{id:req.id}];
   if(path.startsWith("production_request_outputs?"))return defect==="linked_plan"?[{...plans[0],platform_output_id:"other"},plans[1]]:plans;
   if(path.startsWith("platform_outputs?"))return defect==="existing_output"?[{id:"other"}]:[];
   throw Error("unexpected path "+path);
  };
  const assertOwned=()=>{attempts++;if(defect==="lost_lease")throw Error("lease lost")};
  const attach=()=>linkAutonomousLibraryOrphanParent({request:req,idea,parentId:cid,rest,assertOwned});
  if(defect==="none"||defect==="split_retry"){
   const attached=await attach();assert.equal(attached.production_request_id,req.id);
   assert.equal(req.promoted_content_item_id,null);assert.equal(writes.length,1);
   const recovered=await repairPhotoWaitRequestBacklink({request:req,idea,parent:attached,rest,assertOwned});
   assert.equal(recovered.promoted_content_item_id,par.id);assert.equal(writes.length,2);
   assert.equal(guardedAutonomousLibraryRecoveryEligible({request:recovered,idea,parent:par}),true);
  }else{await assert.rejects(attach);assert.equal(writes.length,defect==="changed_parent"?1:0);assert.equal(req.promoted_content_item_id,null);}
 }
});


test("#4874 accepted photo-wait destinations are exact per Idea, not all-platform defaults",async()=>{
 const rid="rec00000000000001",iid="rec00000000000002",cid="rec00000000000003";
 const assets=["rec00000000000004","rec00000000000005"];
 const families=[
   {type:"Photo Set",prefix:"I2 production config button.",platforms:["Instagram","Facebook"],targets:["Instagram","Facebook"],dest:[["Instagram","Carousel","4:5"],["Facebook","Multi-Image Post","4:5"]]},
   {type:"Carousel",prefix:"I2/I3 carousel configuration form.",platforms:["Instagram","Facebook"],targets:["Instagram","Facebook"],dest:[["Instagram","Carousel","4:5"],["Facebook","Multi-Image Post","4:5"]]},
   {type:"Vertical Short Video",prefix:"I2/I3 video configuration form.",platforms:["YouTube","Facebook"],targets:["YouTube","Facebook","Facebook"],dest:[["YouTube","Short","9:16"],["Facebook","Reel","9:16"],["Facebook","Story","9:16"]]},
   {type:"Vertical Short Video",prefix:"I2/I3 video configuration form.",platforms:["Instagram","TikTok","YouTube"],targets:["Instagram","TikTok","YouTube","Instagram"],dest:[["Instagram","Reel","9:16"],["TikTok","Video Draft","9:16"],["YouTube","Short","9:16"],["Instagram","Story","9:16"]]}
 ];
 for(const {type,prefix,platforms,targets,dest} of families){
  const request={id:"request",airtable_record_id:rid,idea_candidate_id:"idea",promoted_content_item_id:"parent",request_status:"Submitted",
    production_notes:"origin=autonomous",publish_status:{Active:true,Master_Content_Type:type,Voiceover_Mode:"Yes",Target_Platforms:targets},
    production_job:{schema_version:"studio.production-job.1",step:"stamp",job_id:"spj",route:"uploaded:photo_sequence",detail:"Waiting for complete committed platform destination handoff"},
    master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",
    master_assets:assets.map((media_asset_record_id,n)=>({media_kind:"photo",media_asset_record_id,google_drive_file_id:"drive"+n,source:"idea_photo_wait",authoritative_storage:"google_drive",order:n+1})),
    variant_manifest:{plan_complete:true,plan_ready_count:4,plan_target_count:4,assets:assets.map((media_asset_record_id,n)=>({media_asset_record_id,variants:{"4:5":{preview_status:"Ready",google_drive_file_id:"variant"+n}}}))},
    output_plan:{production_request_record_id:rid,source_asset_count:assets.length,photo_count_kind:"multiple-photos",items:dest.map(([platform,output_type,aspect_ratio])=>({platform,output_type,aspect_ratio}))}};
  const idea={id:"idea",airtable_record_id:iid,content_profile_id:"profile",status:"Promoted",production_mode:"automatic",production_source:"idea",
    payload:{Production_Content_Type:type,Production_Include_Voiceover:"Yes",Production_Target_Platforms:platforms,Studio_Photo_Wait_Status:"Ready",Studio_Matched_Media_Assets:assets,
     Production_Config_Notes:"Approved via "+prefix+" Content type="+type+"; platforms="+platforms.join(",")+"; include_voiceover=Yes;",
     Promoted_Content_Record_ID:cid,"Content Items":[cid],"Production Requests":[rid]}};
  const parent={id:"parent",airtable_record_id:cid,production_request_id:"request",content_profile_id:"profile",extras:{Source_Candidate:[iid]}};
  const fixture={request,idea,parent};
  assert.equal(guardedAutonomousLibraryRecoveryEligible(fixture),true,type);
  for(const alter of [
   x=>x.idea.payload.Production_Target_Platforms=["TikTok"],
   x=>delete x.idea.payload.Production_Target_Platforms,
   x=>x.idea.payload.Production_Config_Notes=x.idea.payload.Production_Config_Notes.replace(/platforms=[^;]+/,"platforms=TikTok"),
   x=>x.request.publish_status.Target_Platforms=["Unrecognized"],
   x=>delete x.request.publish_status.Target_Platforms,
   x=>x.request.output_plan.items.pop(),
   x=>x.request.output_plan.items.push({...x.request.output_plan.items[0]}),
   x=>x.request.output_plan.items[0].output_type="Unknown",
   x=>x.idea.payload.Studio_Hold_At="now",x=>x.parent.extras.Do_Not_Produce=true,
   x=>x.idea.payload.Studio_Matched_Media_Assets.reverse(),x=>x.request.publish_status.Approved_At="now",
  ]){const bad=structuredClone(fixture);alter(bad);assert.equal(guardedAutonomousLibraryRecoveryEligible(bad),false,type);}
  const plans=dest.map(([platform,output_type],n)=>({id:"plan"+n,airtable_record_id:"rec"+String(n).padStart(14,"0"),production_request_id:request.id,enabled:true,platform,output_type,updated_at:"now",content_item_id:null,platform_output_id:null}));
  const data={request,parent,plans,outputs:[]};
  assert.equal(planAutonomousLibraryFanout(data).missing.length,dest.length);
  const disabled=structuredClone(data);disabled.plans[0].enabled=false;assert.equal(planAutonomousLibraryFanout(disabled).ok,false);
  const alien=structuredClone(data);alien.plans[0].platform="TikTok";alien.plans[0].output_type="Unknown";assert.equal(planAutonomousLibraryFanout(alien).ok,false);
  // Both missing reciprocal FKs must be restored on the same original I4
  // parent, and only after the unchanged owner/plan/lease checks pass.
  for(const defect of ["none","competing_backlink","existing_output","lease_lost"]){
   let req={...structuredClone(request),promoted_content_item_id:null,updated_at:"r1"};
   let par={...structuredClone(parent),production_request_id:null,updated_at:"p1"};
   const writes=[];
   const rest=async(path,opts)=>{
    if(opts){
     writes.push({path,body:opts.body});
     if(path.startsWith("content_items?id=")){
      assert.match(path,/production_request_id=is.null/);
      par={...par,...opts.body};return [par];
     }
     assert.match(path,/promoted_content_item_id=is.null/);
     assert.deepEqual(opts.body,{promoted_content_item_id:par.id});
     req={...req,...opts.body};return [req];
    }
    if(path.startsWith("production_requests?id=eq."))return [req];
    if(path.startsWith("idea_candidates?id=eq."))return [idea];
    if(path.startsWith("content_items?airtable_record_id=")||path.startsWith("content_items?id=eq."))return [par];
    if(path.startsWith("content_items?production_request_id="))return par.production_request_id?[{id:par.id}]:[];
    if(path.startsWith("content_items?extras->Source_Candidate="))return [{id:par.id}];
    if(path.startsWith("production_requests?promoted_content_item_id="))return defect==="competing_backlink"?[{id:"other"}]:[];
    if(path.startsWith("production_requests?idea_candidate_id="))return [{id:req.id}];
    if(path.startsWith("production_request_outputs?"))return plans;
    if(path.startsWith("platform_outputs?"))return defect==="existing_output"?[{id:"other"}]:[];
    throw Error("unexpected path "+path);
   };
   const assertOwned=()=>{if(defect==="lease_lost")throw Error("lease lost")};
   const attach=()=>linkAutonomousLibraryOrphanParent({request:req,idea,parentId:cid,rest,assertOwned});
   if(defect==="none"){
    const attached=await attach();
    assert.equal(attached.production_request_id,req.id);
    assert.equal(req.promoted_content_item_id,null);
    const rebound=await repairPhotoWaitRequestBacklink({request:req,idea,parent:attached,rest,assertOwned});
    assert.equal(rebound.promoted_content_item_id,par.id);
    assert.equal(writes.length,2);
    assert.equal(guardedAutonomousLibraryRecoveryEligible({request:rebound,idea,parent:par}),true);
   }else{await assert.rejects(attach);assert.equal(writes.length,0);}
  }
 }
});

test("selected-photo orphan reuses the owner-approved revision and exact existing I4 parent only",async()=>{
 const selected=["receQLGWaNYmw24YB","recBn8siaz6xJX7kb","recCHN06osLEfjNjY"],revision="fcefaddc-9097-4300-9bff-bbb709dcae04";
 const rid="rec6z2XqfKNBebQty",iid="recCVB6qbNYobDSj5",pid="recxgDvDGQJ0F872j";
 const items=[["Instagram","Reel"],["Instagram","Story"],["Facebook","Reel"],["Facebook","Story"],["YouTube","Short"],["TikTok","Video Draft"]].map(([platform,output_type])=>({platform,output_type}));
 const fixture={
  request:{id:"request-uuid",airtable_record_id:rid,idea_candidate_id:"idea-uuid",updated_at:"2026-12-17T23:40:00Z",
    promoted_content_item_id:null,request_status:"Submitted",publish_status:{Active:true,Master_Content_Type:"Vertical Short Video",Voiceover_Mode:"Yes"},
    production_notes:"origin=prepare-to-review\n[selected-vo-revision.1] "+revision+"\n[selected-vo-intake.1] "+selected.join(","),
    production_job:{schema_version:"studio.production-job.1",step:"stamp",route:"uploaded:photo_sequence",detail:"Waiting for complete committed platform destination handoff",job_id:"spj-d20c8c7bcecf",selected_photo_identity:{production_request_id:rid,selection_revision:revision,selected_ids:selected}},
    master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",
    master_assets:selected.map(media_asset_record_id=>({media_asset_record_id,google_drive_file_id:"drive-file",media_kind:"image"})),
    output_plan:{schema_version:"item4.output-plan.1",production_request_record_id:rid,items}},
  idea:{id:"idea-uuid",airtable_record_id:iid,status:"Promoted",content_profile_id:"profile-uuid",
    payload:{Candidate_Status:"Promoted",Studio_Photo_Wait_Status:"Not Needed",
      Production_Config_Notes:"Approved via I2/I3 video configuration form. Content type=Vertical Short Video; platforms=Instagram,Facebook,TikTok,YouTube; include_voiceover=Yes;",
      Studio_Matched_Media_Assets:selected,Promoted_Content_Record_ID:pid,"Content Items":[pid],"Production Requests":[rid],
      Studio_Selected_VO_Receipt:{schema:"studio.selected-vo.1",request_id:rid,actor_id:"recaKAksAFrEv21RO",accepted_at:"2026-12-06T17:51:56Z",selection_revision:revision,selected_ids:selected}}},
  parent:{id:"parent-uuid",airtable_record_id:pid,updated_at:"2026-12-17T23:40:01Z",production_request_id:null,content_profile_id:"profile-uuid",content_status:"Idea Approved",extras:{Source_Candidate:[iid]}},
 };
 const ownership={requestId:rid,requestStatus:"Submitted",requestNotes:fixture.request.production_notes,requestIdeaIds:[iid],requestParentIds:[],submittedAt:"2026-12-17T23:00:00Z",ideaId:iid,ideaStatus:"Promoted",ideaRequestIds:[rid],ideaContentIds:[pid],ideaPromotedContentId:pid,parentId:pid,parentIdeaIds:[iid],parentRequestIds:[],nowMs:Date.parse("2026-12-18T01:00:00Z")};
 assert.equal(verifySubmittedPromotionOwnership(ownership).safe,false);
 assert.equal(verifySubmittedSelectedPhotoOrphan(ownership,fixture.idea.payload,fixture.request.production_job).reason,"selected_photo_orphan_candidate");
 for(const change of [{parentRequestIds:[rid]},{ideaRequestIds:[rid,pid]},{parentIdeaIds:[]},{requestNotes:"origin=prepare-to-review"},{submittedAt:null}]){
   assert.equal(verifySubmittedSelectedPhotoOrphan({...ownership,...change},fixture.idea.payload,fixture.request.production_job).safe,false);
 }
 assert.equal(verifySubmittedSelectedPhotoOrphan(ownership,{...fixture.idea.payload,Studio_Hold_At:"now"},fixture.request.production_job).safe,false);
 const plans=items.map((p,n)=>({...p,id:"plan-"+n,airtable_record_id:"rec"+String(n).padStart(14,"0"),production_request_id:fixture.request.id,enabled:true,content_item_id:null,platform_output_id:null}));
 assert.equal(selectedPhotoOrphanPlanEligible({request:fixture.request,parent:fixture.parent,plans,outputs:[]}),true);
 assert.equal(selectedPhotoOrphanPlanEligible({request:fixture.request,parent:fixture.parent,plans,outputs:[{}]}),false);
 const run=async (conflict,mutate)=>{
   const {request,idea,parent}=structuredClone(fixture);if(mutate)mutate({request,idea,parent});const writes=[];
   const rest=async(path,opts)=>{
     if(opts?.method==="PATCH"){writes.push({path,body:opts.body});if(conflict==="cas")return [];
       if(path.startsWith("content_items?")){Object.assign(parent,opts.body);return [structuredClone(parent)]}
       if(path.startsWith("production_requests?")){Object.assign(request,opts.body);return [structuredClone(request)]}
       throw Error("unexpected write");}
     if(path.startsWith("production_requests?id=eq."))return [structuredClone(request)];
     if(path.startsWith("idea_candidates?id=eq."))return [structuredClone(idea)];
     if(path.startsWith("content_items?airtable_record_id=eq."))return [structuredClone(parent)];
     if(path.startsWith("content_items?production_request_id=eq."))return conflict==="parent"?[{id:"other"}]:[];
     if(path.startsWith("content_items?extras->Source_Candidate"))return [{id:parent.id}];
     if(path.startsWith("production_requests?promoted_content_item_id=eq."))return [];
     if(path.startsWith("production_requests?idea_candidate_id=eq."))return conflict==="duplicate"?[{id:request.id},{id:"another"}]:[{id:request.id}];
     if(path.startsWith("production_request_outputs?production_request_id=eq."))return plans;
     if(path.startsWith("platform_outputs?content_item_id=eq."))return conflict==="output"?[{}]:[];
     if(path.startsWith("production_request_outputs?content_item_id=eq."))return [];
     throw Error("unexpected read "+path);
   };
   const go=()=>bindSelectedPhotoOrphanOwnership({request,idea,parentId:pid,rest,assertOwned:()=>{if(conflict==="lease")throw Error("lease lost")}});
   return {go,writes,request,parent};
 };
 const success=await run();const result=await success.go();
 assert.equal(result.parent.production_request_id,fixture.request.id);assert.equal(result.request.promoted_content_item_id,fixture.parent.id);
 assert.equal(success.writes.length,2);assert.deepEqual(result.request.production_job,fixture.request.production_job);
 assert.equal(success.writes[1].body.promoted_content_item_id,fixture.parent.id);
 for(const bad of ["parent","duplicate","output","lease","cas"]){const r=await run(bad);await assert.rejects(r.go);assert.equal(r.writes.length,bad==="cas"?1:0);}
 const mismatch=await run(null,x=>x.idea.payload.Studio_Selected_VO_Receipt.selection_revision="wrong");
 await assert.rejects(mismatch.go);assert.equal(mismatch.writes.length,0);
});

test("native manually-selected photo review recovers only the missing committed destination",async()=>{
 const rid="recYRODQWRRkZYjHG",iid="recrCk1TIg055cLtt",cid="recguvicBU92scw6L";
 const assets=["recUpOTbrTY78qKeV","rec6qUDpKzQclxPfw"],targets=["Instagram","TikTok"];
 const items=[{platform:"Instagram",output_type:"Carousel",aspect_ratio:"4:5"},{platform:"TikTok",output_type:"Multi-Photo",aspect_ratio:"9:16"}].map(p=>({...p,source_asset_count:2,requires_variant_review:false}));
 const request={id:"request",airtable_record_id:rid,idea_candidate_id:"idea",promoted_content_item_id:"parent",request_status:"Submitted",
  production_notes:"origin=prepare-to-review\n\nIdea creative direction",publish_status:{Active:true,Master_Content_Type:"Vertical Short Video",Target_Platforms:targets,Voiceover_Mode:"Use Profile Default"},
  production_job:{schema_version:"studio.production-job.1",step:"stamp",job_id:"spj",route:"uploaded:photo_sequence",detail:"Waiting for complete committed platform destination handoff"},
  master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",
  master_assets:assets.map((media_asset_record_id,n)=>({media_kind:"photo",media_asset_record_id,google_drive_file_id:"drive"+n,source:"library",authoritative_storage:"google_drive",order:n+1})),
  output_plan:{schema_version:"item4.output-plan.1",production_request_record_id:rid,source_asset_count:2,photo_count_kind:"multiple-photos",items},
  variant_manifest:{plan_complete:true,plan_ready_count:4,plan_target_count:4,assets:assets.map(media_asset_record_id=>({media_asset_record_id,variants:Object.fromEntries(["4:5","9:16"].map(r=>[r,{media_asset_record_id,preview_status:"Ready",google_drive_file_id:"drive"}]))}))}};
 const idea={id:"idea",airtable_record_id:iid,content_profile_id:"profile",status:"Promoted",production_mode:"automatic",production_source:"idea",
  payload:{Studio_Candidate_Manual_Selection:true,Studio_Photo_Wait_Status:"Not Needed",Studio_Matched_Media_Assets:assets,Production_Target_Platforms:targets,
   Promoted_Content_Record_ID:cid,"Content Items":[cid],"Production Requests":[rid]}};
 const parent={id:"parent",airtable_record_id:cid,production_request_id:request.id,content_profile_id:"profile",extras:{Source_Candidate:[iid]}};
 // An exact approved one-photo feed pair has one Drive master and two
 // independently ready variants, including the non-destination preview.
 {
  const single=structuredClone({request,idea,parent});
  const r=single.request,f=single.idea.payload;
  r.master_assets.length=1;r.variant_manifest.assets.length=1;
  r.variant_manifest.plan_target_count=r.variant_manifest.plan_ready_count=2;
  r.publish_status.Master_Content_Type=f.Production_Content_Type="Feed Post";
  r.publish_status.Target_Platforms=["Instagram","Facebook"];
  f.Production_Target_Platforms=["Instagram","Facebook"];
  f.Studio_Matched_Media_Assets=[assets[0]];
  f.Production_Config_Notes="Approved via I2 production config button. Content type=Feed Post; platforms=Instagram,Facebook; image mode=;";
  r.output_plan.source_asset_count=1;r.output_plan.photo_count_kind="single-photo";
  r.output_plan.items=r.publish_status.Target_Platforms.map(platform=>({platform,output_type:"Single Image",aspect_ratio:"4:5",source_asset_count:1,requires_variant_review:false}));
  assert.equal(guardedAutonomousLibraryRecoveryEligible(single),true);
  const plans=r.output_plan.items.map((p,n)=>({...p,id:"plan"+n,airtable_record_id:assets[n],production_request_id:r.id,enabled:true}));
  assert.equal(planAutonomousLibraryFanout({request:r,parent,plans,outputs:[]}).missing.length,2);
  // Historical form label, one shared 4:5 derivative, two accepted placements.
  const shared=structuredClone(single), req=shared.request;
  req.publish_status.Master_Content_Type="Vertical Short Video";
  req.master_assets[0].id="source";
  const manifest=req.variant_manifest;
  manifest.plan_target_count=manifest.plan_ready_count=1;
  Object.assign(manifest.assets[0],{id:"source",order:1});
  delete manifest.assets[0].variants["9:16"];
  Object.assign(manifest.assets[0].variants["4:5"],{aspect_ratio:"4:5",authoritative_storage:"google_drive",
    width:1080,height:1350,media_asset_record_id:"rec00000000000001"});
  assert.equal(guardedAutonomousLibraryRecoveryEligible(shared),true);
  for(const change of [
    x=>x.request.variant_manifest.assets[0].id="other",
    x=>x.request.variant_manifest.assets[0].variants["4:5"].width=720,
    x=>x.request.variant_manifest.assets[0].variants["4:5"].preview_status="Pending",
    x=>x.request.variant_manifest.assets[0].variants["4:5"].media_asset_record_id="",
    x=>x.idea.payload.Studio_Hold_At="held",
    x=>x.request.output_plan.items[1].output_type="Story",
    x=>x.idea.payload.Studio_Matched_Media_Assets=["rec00000000000001"],
  ]){const bad=structuredClone(shared);change(bad);assert.equal(guardedAutonomousLibraryRecoveryEligible(bad),false,String(change));}
  // #2776: both physical outputs exist. Only the second forward link is absent.
  const outputs=plans.map((p,n)=>({
   id:"out"+n,airtable_record_id:[iid,cid][n],content_item_id:parent.id,content_profile_id:parent.content_profile_id,
   platform:p.platform,studio_output_type:p.output_type,output_status:"In Production",review_status:"Pending Review",
   error_messages:{Production_Request_Output:[p.airtable_record_id]},production_request_output_text:JSON.stringify([p.airtable_record_id])
  }));
  for(const p of plans){p.content_item_id=parent.id;p.updated_at="2026-12-20T10:00:00Z";p.platform_output_id=null;}
  plans[0].platform_output_id=outputs[0].id;
  let writes=0,owned=false,competing=true;
  const rest=async(path,opts)=>{
   if(opts){
    assert.equal(opts.method,"PATCH");assert.ok(owned);assert.match(path,/&id=eq.plan1&platform_output_id=is.null&updated_at=eq./);
    assert.equal(opts.body.platform_output_id,"out1");writes++;
    Object.assign(plans[1],opts.body);return [plans[1]];
   }
   if(path.startsWith("platform_outputs?"))return projectedRecoveryOutputs(path,outputs);
   if(path.includes("platform_output_id=in."))return plans.filter(p=>p.platform_output_id);
   if(path.includes("platform_output_id=eq."))return competing?[{id:"foreign"}]:[];
   const fields=new URLSearchParams(path.split("?")[1]).get("select").split(",");
   assert.equal(fields.length,9);assert.ok(!fields.includes("*"));
   return plans.map(p=>Object.fromEntries(fields.map(k=>[k,p[k]])));
  };
  const link=()=>linkAutonomousLibraryFanout({request:r,parent,rest,assertOwned:()=>{owned=true;}});
  await assert.rejects(link,/already claimed/);assert.equal(writes,0);
  competing=false;
  const stamp=plans[1].updated_at;plans[1].updated_at=null;
  await assert.rejects(link,/ownership unverified/);assert.equal(writes,0);plans[1].updated_at=stamp;
  assert.deepEqual(await link(),{linked:1,missing:0});
  assert.deepEqual(await link(),{linked:0,missing:0});assert.equal(writes,1);
  const ambiguous=structuredClone(outputs);ambiguous[1].airtable_record_id=ambiguous[0].airtable_record_id;
  assert.equal(planAutonomousLibraryFanout({request:r,parent,plans,outputs:ambiguous}).ok,false);
  for(const change of [
   x=>x.idea.payload.Studio_Hold_At="held",x=>x.idea.payload.Production_Config_Notes="",
   x=>x.request.variant_manifest.assets[0].variants["9:16"].preview_status="Pending",
   x=>x.request.master_assets[0].google_drive_file_id="",x=>x.request.output_plan.items[0].output_type="Carousel",
   x=>x.request.output_plan.items[1].platform="Instagram",x=>x.request.production_job.error="stop",
   x=>x.request.output_plan.items[1].aspect_ratio="9:16",x=>x.request.variant_manifest.plan_target_count=1,
   x=>x.request.promoted_content_item_id=null,x=>x.idea.payload.Studio_Candidate_Manual_Selection=false,
   x=>x.request.output_plan.photo_count_kind="multiple-photos",x=>x.idea.payload.Production_Target_Platforms.pop()
  ]){const bad=structuredClone(single);change(bad);assert.equal(guardedAutonomousLibraryRecoveryEligible(bad),false,String(change));}
 }
 const fixture={request,idea,parent};
 assert.equal(guardedAutonomousLibraryRecoveryEligible(fixture),true);
 for(const alter of [
 x=>x.idea.payload.Studio_Candidate_Manual_Selection=false,x=>x.idea.payload.Studio_Hold_At="now",
 x=>x.idea.payload.Studio_Matched_Media_Assets.reverse(),x=>x.request.master_assets[0].source="other",
 x=>x.request.output_plan.items[1].output_type="Video Draft",x=>x.request.output_plan.items[1].aspect_ratio="4:5",
 x=>x.request.variant_manifest.assets[0].variants["9:16"].preview_status="Missing",
 x=>x.request.variant_manifest.plan_ready_count=3,x=>x.request.publish_status.Target_Platforms=["Instagram"],
 x=>x.parent.production_request_id="other",x=>x.request.promoted_content_item_id=null,
 x=>x.request.production_notes="not-authorized\norigin=prepare-to-review"
 ]){const bad=structuredClone(fixture);alter(bad);assert.equal(guardedAutonomousLibraryRecoveryEligible(bad),false);}
 const plans=items.map((p,n)=>({...p,id:"plan"+n,airtable_record_id:"rec"+String(n).padStart(14,"0"),production_request_id:request.id,enabled:true,updated_at:"now",content_item_id:n===0?parent.id:null,platform_output_id:n===0?"out0":null}));
 const output={id:"out0",airtable_record_id:"rec0fm2C82wa0ELcG",content_item_id:parent.id,content_profile_id:"profile",platform:"Instagram",studio_output_type:"Carousel",output_status:"In Production",review_status:"Pending Review",auto_publish_enabled:false,error_messages:{Production_Request_Output:[plans[0].airtable_record_id]},production_request_output_text:JSON.stringify([plans[0].airtable_record_id])};
 const result=planAutonomousLibraryFanout({request,parent,plans,outputs:[output]});
 assert.equal(result.ok,true);assert.deepEqual(result.links,[]);assert.deepEqual(result.missing.map(p=>p.id),["plan1"]);
 assert.equal(planAutonomousLibraryFanout({request,parent,plans,outputs:[{...output,production_request_output_text:"[]"}]}).ok,false);
});


test("guarded parent-evidenced fanout prioritizes the oldest unattempted request, not newer incoming work",()=>{
 const row=(id,date,attempt)=>({id,fields:{Submitted_At:date,Studio_Approval_Recovery_Last_Attempt_At:attempt}});
 const older=row("older","2026-12-20T08:00:00Z",null),newer=row("newer","2026-12-20T12:00:00Z",null),tried=row("tried","2026-12-20T07:00:00Z","2026-12-20T12:01:00Z");
 assert.deepEqual(orderSubmittedRecoveryRequests([newer,tried,older],(r,k)=>r.fields[k],{oldestFirst:true}).map(r=>r.id),["older","newer","tried"]);
});


test("ordinary committed stamp waits do not enter the Draft prep or I3 submission path",()=>{
 const source=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
 const start=source.indexOf("const submittedJob=requestRecord?parseStudioProductionJob(requestRecord):null;");
 const end=source.indexOf("if (!readyProductionIdeaEligible(idea, requestRecord,env))",start);
 assert.ok(start>0&&end>start);
 const block=source.slice(start,end);
 assert.match(block,/Request_Status"\)==="Submitted"/);
 assert.match(block,/submittedJob\?\.step==="stamp"/);
 assert.match(block,/\["Generated","Approved","Promoted"\]/);
 assert.match(block,/!f\(idea,"Studio_Hold_At"\)/);
 assert.match(block,/stage:parentCommitted\?"awaiting_i4":"awaiting_i4_parent"/);
 assert.match(block,/productionNotesRevisionOpen/);
 assert.match(block,/retry_delay_ms:5\*60\*1000/);
 assert.match(block,/I4 Content Item not yet committed/);
 assert.match(block,/I4 parent committed; awaiting guarded destination reconciliation/);
 assert.doesNotMatch(block,/attachItem4|promoteProductionRequestViaI3I4|enqueueStudioProductionJob/);
});

test("only a newly inserted turn defers without consuming the native recovery cooldown",()=>{
 const source=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
 const lane=source.slice(source.indexOf("export async function studioHealPromotedMissingFanout"),source.indexOf("/*__STUDIO_WORKER_END:studioHealPromotedMissingFanout__*/"));
 const block=lane.slice(lane.indexOf("if (!admission.admitted) {"),lane.indexOf("recoveryProbe = admission.recovery_probe"));
 assert.match(block,/attemptedSubmitted = true;[\s\S]*nativeSelectedRecovery && admission.http_status===429 &&\s*admission.denial_reason==="fanout_turn_created"[\s\S]*continue;[\s\S]*throw new Error/);
 assert.doesNotMatch(block,/PATCH|setTimeout|runnerWorkerLease/);
 assert.match(lane,/if \(attemptedSubmitted\) break/);
 assert.match(lane,/if \(leaseToken\) await runnerWorkerLease\(env,"release"/);
});

// #5787 Palm House: the shared prepare-to-review marker must not send narrated
// selected-photo work into the incompatible native-gallery recovery gate.
test("native selected gallery and versioned narration routes are disjoint",()=>{
 assert.equal(nativeSelectedReviewOrigin("origin=prepare-to-review"),true);
 for(const marker of ["[selected-vo-revision.1] 123","[selected-vo-intake.1] invalid"," [selected-vo-revision.1] malformed"]){
   assert.equal(nativeSelectedReviewOrigin("origin=prepare-to-review\n"+marker),false);
 }
});
test("selected-VO missing reciprocal request backlink preserves six committed outputs",async()=>{
 const ids=["rec00000000000001","rec00000000000002","rec00000000000003","rec00000000000004","rec00000000000005"];
 const revision="f1742885-8405-42f2-9c10-442fb74bed7d",rid="rec00000000000010",iid="rec00000000000011",pid="rec00000000000012";
 const items=[["Instagram","Reel"],["TikTok","Video Draft"],["YouTube","Short"],["Facebook","Reel"],["Instagram","Story"],["Facebook","Story"]].map(([platform,output_type])=>({platform,output_type,aspect_ratio:"9:16"}));
 const base={
 request:{id:"request",airtable_record_id:rid,idea_candidate_id:"idea",updated_at:"2027-01-01T07:32:25Z",request_status:"Submitted",promoted_content_item_id:null,master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",publish_status:{Active:true,Master_Content_Type:"Vertical Short Video",Voiceover_Mode:"Yes"},production_notes:"origin=prepare-to-review\n[selected-vo-intake.1] "+ids.join(",")+"\n[selected-vo-revision.1] "+revision,production_job:{schema_version:"studio.production-job.1",step:"stamp",route:"uploaded:photo_sequence",detail:"Waiting for complete committed platform destination handoff",job_id:"spj-test",selected_photo_identity:{production_request_id:rid,selection_revision:revision,selected_ids:ids}},master_assets:ids.map(media_asset_record_id=>({media_asset_record_id,google_drive_file_id:"drive",media_kind:"photo"})),output_plan:{schema_version:"item4.output-plan.1",production_request_record_id:rid,source_asset_count:5,photo_count_kind:"multiple-photos",items}},
 idea:{id:"idea",airtable_record_id:iid,content_profile_id:"profile",status:"Promoted",production_mode:"automatic",production_source:"idea",payload:{Studio_Photo_Wait_Status:"Not Needed",Studio_Matched_Media_Assets:ids,Promoted_Content_Record_ID:pid,"Content Items":[pid],"Production Requests":[rid],Studio_Selected_VO_Receipt:{schema:"studio.selected-vo.1",request_id:rid,actor_id:"rec00000000000013",accepted_at:"2027-01-01T05:11:32Z",selection_revision:revision,selected_ids:ids}}},
 parent:{id:"parent",airtable_record_id:pid,production_request_id:"request",content_profile_id:"profile",content_status:"Ready for Voiceover",extras:{Source_Candidate:[iid]}}
 };
 for(const defect of ["none","competing","duplicate","manual","hold","reverse","wrong_revision","changed","lease","cas"]){
  const {request,idea,parent}=structuredClone(base),writes=[];
  const plans=items.map((p,n)=>({...p,id:"plan-"+n,airtable_record_id:"rec"+String(n+100).padStart(14,"0"),production_request_id:"request",enabled:true,content_item_id:"parent",platform_output_id:"output-"+n}));
  const outputs=plans.map((p,n)=>({id:p.platform_output_id,airtable_record_id:"rec"+String(n+200).padStart(14,"0"),content_item_id:"parent",content_profile_id:"profile",platform:p.platform,studio_output_type:p.output_type,output_status:"In Production",review_status:"Pending Review",auto_publish_enabled:false,production_request_output_text:JSON.stringify([p.airtable_record_id]),error_messages:{Production_Request_Output:[p.airtable_record_id]}}));
  const unchanged=structuredClone(outputs);
  if(defect==="manual")idea.production_mode="manual";
  if(defect==="hold")idea.payload.Studio_Hold_At="now";
  if(defect==="reverse")outputs[0].production_request_output_text="[]";
  if(defect==="wrong_revision")idea.payload.Studio_Selected_VO_Receipt.selection_revision="wrong";
  const rest=async(path,opts)=>{
   if(opts){writes.push(opts.body);if(defect==="cas")return [];assert.deepEqual(opts.body,{promoted_content_item_id:"parent"});Object.assign(request,opts.body);return [structuredClone(request)];}
   if(path.startsWith("production_requests?id=eq."))return [defect==="changed"?{...request,updated_at:"changed"}:structuredClone(request)];
   if(path.startsWith("idea_candidates?id=eq."))return [idea];
   if(path.startsWith("content_items?id=eq."))return [parent];
   if(path.startsWith("content_items?"))return [{id:"parent"}];
   if(path.startsWith("production_requests?promoted_content_item_id="))return defect==="competing"?[{id:"competing"}]:[];
   if(path.startsWith("production_requests?idea_candidate_id="))return defect==="duplicate"?[{id:"request"},{id:"other"}]:[{id:"request"}];
   if(path.startsWith("production_request_outputs?platform_output_id=in."))return plans.map(p=>({id:p.id,platform_output_id:p.platform_output_id}));
   if(path.startsWith("production_request_outputs?"))return plans;
   if(path.startsWith("platform_outputs?"))return projectedRecoveryOutputs(path,outputs);
   throw Error("unexpected read "+path);
  };
  const go=()=>repairPhotoWaitRequestBacklink({request,idea,parent,rest,assertOwned:()=>{if(defect==="lease")throw Error("lease lost");},selectedVo:true});
  if(defect==="none"){
   const repaired=await go();assert.equal(repaired.promoted_content_item_id,"parent");assert.equal(repaired.request_status,"Submitted");assert.deepEqual(repaired.production_job,base.request.production_job);assert.equal(writes.length,1);assert.deepEqual(outputs,unchanged);
  }else{await assert.rejects(go);assert.equal(writes.length,defect==="cas"?1:0,defect);}
 }
});

test("recovered selected-photo complete fanout gets a single original producer wake",async()=>{
 const rid="rec00000000000010",iid="rec00000000000011",pid="rec00000000000012",profile="rec00000000000013";
 const selected=["rec00000000000001","rec00000000000002"],revision="f1742885-8405-42f2-9c10-442fb74bed7d",now=Date.parse("2027-01-01T14:27:00Z");
 const job={schema_version:"studio.production-job.1",job_id:"spj-6da4080365a0",step:"stamp",route:"uploaded:photo_sequence",detail:"Waiting for complete committed platform destination handoff",updated_at:"2027-01-01T07:32:24Z",selected_photo_identity:{production_request_id:rid,selection_revision:revision,selected_ids:selected}};
 const record={id:rid,fields:{Request_Status:"Promoted",Active:true,Idea_Candidate:[iid],Promoted_Content_Item:[pid],Content_Profile:[profile],Studio_Master_Asset_Status:"Ready",Studio_Output_Plan_Status:"Ready",Studio_Variant_Status:"Ready",Production_Notes:"origin=prepare-to-review\n[selected-vo-intake.1] "+selected.join(",")+"\n[selected-vo-revision.1] "+revision,Studio_Approval_Recovery_Last_Attempt_At:"2027-01-01T14:20:41.084Z",Studio_Production_Handoff_Receipt:{schema:"studio.idea-production-entry.1",source:"canonical_promoted_complete_fanout",request_id:rid,idea_id:iid,content_item_id:pid,profile_id:profile,selection_revision:revision,output_count:6,entered_production_at:"2027-01-01T14:20:41.010Z"}}};
 const proof=recoveredSelectedPhotoProducerWakeIdentity(record,job,now);
 assert.equal(proof.job_id,job.job_id);assert.equal(proof.request_id,rid);
 for(const mutate of [f=>{f.Request_Status="Submitted"},f=>{f.Test_Run_ID="test"},f=>{f.Studio_Approval_Recovery_Error="blocked"},f=>{f.Studio_Production_Handoff_Receipt.output_count=5},f=>{f.Studio_Production_Handoff_Receipt.selection_revision="another"},f=>{f.Promoted_Content_Item=["other"]},f=>{f.Production_Notes+="\n[factory-revision-open]" }]){
  const copy=structuredClone(record);mutate(copy.fields);assert.equal(recoveredSelectedPhotoProducerWakeIdentity(copy,job,now),null);
 }
 assert.equal(recoveredSelectedPhotoProducerWakeIdentity(record,{...job,step:"render"},now),null);
 assert.equal(recoveredSelectedPhotoProducerWakeIdentity(record,{...job,updated_at:"2027-01-01T14:21:00Z"},now),null);
 let writes=0,stored=null;const bucket={get:async()=>stored,put:async(key,value,opts)=>{assert.equal(opts.onlyIf.etagDoesNotMatch,"*");assert.match(key,/selected-photo-producer-wake-v1/);if(stored)return null;stored=value;writes++;return {etag:"one"}}};
 const both=await Promise.all([reserveRecoveredSelectedPhotoProducerWake(bucket,record,job,now),reserveRecoveredSelectedPhotoProducerWake(bucket,record,job,now)]);
 assert.equal(both.filter(Boolean).length,1);assert.equal(writes,1);
 assert.equal(await reserveRecoveredSelectedPhotoProducerWake(bucket,record,job,now),false);
 const owner=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
 assert.match(owner,/guardedSelectedPhotoOnly && selectedPhotoReviewFanout\(f\(latest,"Production_Notes"\),"Submitted"\)[\s\S]*?resumeExistingProducerOnly:true/);
 const watchdog=readFileSync(new URL("./worker-functions-01.mjs",import.meta.url),"utf8");
 assert.match(watchdog,/reserveRecoveredSelectedPhotoProducerWake\(env\.STUDIO_MEDIA,record,job,now\)[\s\S]*?const payload = recoveredSelectedWake\s*\?\s*await enqueueStudioProductionJob\(env, requestId, \{ resume: true \}\)\s*:\s*await enqueueStudioProductionJob\(env, requestId, \{ resume: isBlocked \}\)/);
});
