import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mergeTimedScriptNotes, timedScriptFromNotes, buildTimelineFromScenes, ideaTimedScriptReady } from "./idea-timed-script.mjs";
import {
  selectedVoCandidate, selectedVoAcceptedMarker, selectedVoReady, exactSelectedVoIds, selectedVoMarker, selectedVoMarkerMatches,
  selectedVoSceneIdsMatch, selectedVoManifestMatches, selectedVoRevisionMarker, selectedVoRevisionMatches, selectedVoDeliveryIdentity, selectedVoDeliveryRequestMatches,
} from "./selected-voiceover-intake.mjs";

const ids = Array.from({length: 6}, (_, i) => "rec" + String(i + 1).padStart(14, "0"));
const fields = {
  Candidate_Title: "Geneva: Chicago's Charming Escape",
  Candidate_Status: "Generated",
  Asset_Readiness: "Needs new media",
  Required_Assets: "Required new images (8)",
  Idea_Summary: "Shining Beyond Downtown — Geneva. Candidate intake only; no production until separately authorized.",
  Studio_Matched_Media_Assets: ids,
  Studio_Photo_Wait_Status: "Not Needed",
  Studio_Candidate_Photo_Watch: {enabled: true, match_ids: ids.slice(0, 3)},
};
test("Geneva acquisition target of eight is not a gate on six explicitly assigned photos", () => {
  assert.equal(selectedVoCandidate(fields), true);
  assert.deepEqual(exactSelectedVoIds(fields, ids), ids);
  assert.deepEqual(exactSelectedVoIds({...fields, Studio_Production_Mode: "automatic", Studio_Production_Source: "idea"}, [...ids].reverse()), ids);
});
test("release hold does not silently convert manual or dedicated ideas", () => {
  for (const extra of [
    {Candidate_Status: "On Hold"}, {Studio_Hold_At: "2026-12-05T20:00:00Z"},
    {Studio_Production_Mode: "manual", Studio_Production_Source: "idea"},
    {Studio_Production_Source: "script_a_short"}, {Studio_Production_Source: "vibe_cut"},
    {Production_Config_Notes: "origin=az-finished-video"},
    {Production_Config_Notes: "[automatic-ez-intake.1]"},
    {Candidate_Status: "Promoted"}, {"Content Items": [ids[0]]},
    {Test_Run_ID: "test"}, {Studio_Photo_Wait_Status: "Waiting"}
  ]) assert.equal(selectedVoCandidate({...fields, ...extra}), false, JSON.stringify(extra));
});
test("exact saved selection only: stale, duplicate, partial, extra and malformed selections fail", () => {
  const other = "rec99999999999999";
  for (const invalid of [[], [ids[0]], ids.slice(0, 5), [...ids, other], [...ids.slice(0,5), ids[0]], [...ids.slice(0,5), other], [...ids.slice(0,5), "bad"]])
    assert.throws(() => exactSelectedVoIds(fields, invalid), /assigned photos/);
  assert.throws(() => exactSelectedVoIds({...fields, Studio_Matched_Media_Assets: [ids[0]]}, [ids[0]]));
});
test("timeline and master manifest must contain every selected photo once, with no substitute", () => {
  const order = [...ids].reverse();
  const timeline = {segments: order.map(asset_id => ({asset_id}))};
  assert.equal(selectedVoSceneIdsMatch(timeline, ids), true);
  assert.equal(selectedVoSceneIdsMatch({segments: timeline.segments.slice(0,5)}, ids), false);
  assert.equal(selectedVoSceneIdsMatch({segments: [...timeline.segments.slice(0,5), timeline.segments[0]]}, ids), false);
  const assets = order.map(media_asset_record_id => ({media_asset_record_id, google_drive_file_id: "drive", media_kind: "photo"}));
  assert.equal(selectedVoManifestMatches(assets, order), true);
  assert.equal(selectedVoManifestMatches(assets, ids), false);
  assert.equal(selectedVoManifestMatches([{...assets[0], google_drive_file_id: ""}, ...assets.slice(1)], order), false);
  assert.equal(selectedVoManifestMatches([{...assets[0], media_kind: "video"}, ...assets.slice(1)], order), false);
});
test("partial draft retry is fenced to the same exact selection", () => {
  const marker = selectedVoMarker(ids);
  assert.equal(selectedVoMarkerMatches("some notes\n" + marker + "\nother notes", ids), true);
  assert.equal(selectedVoMarkerMatches(marker, ids.slice(1)), false);
  assert.equal(selectedVoMarkerMatches("untrusted prefix " + marker, ids), false);
});
test("browser and API handoff preserve permission, canonical CAS and automatic queue boundary", () => {
  const ui = readFileSync(new URL("../studio-web/assets/app-item4-1008.js", import.meta.url), "utf8");
  const worker = readFileSync(new URL("./worker.js", import.meta.url), "utf8");
  const route = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  const automatic = route.slice(route.indexOf("if (body.automatic_selected_media === true)"), route.indexOf("// Create VO timeline is distinct"));
  assert.ok(automatic.length > 500);
  assert.match(ui, /automatic_selected_media: true, library_asset_ids: ids/);
  assert.match(ui, /if \(automaticSelectedVoCandidate\(activeIdea\)\) \{ await createAutomaticSelectedVo/);
  assert.match(worker, /automatic_selected_media === true\) requirePermission\(authorization, "ideas_promote"\)/);
  assert.match(automatic, /exactSelectedVoIds\(idea.fields, body.library_asset_ids\)/);
  assert.match(automatic, /requireAll: true, allowLowQuality: true/);
  assert.match(automatic, /updated_at=eq\./);
  assert.match(automatic, /readyProductionEnqueue\(env.STUDIO_MEDIA/);
  assert.match(automatic, /runnerWorkerLease\(env, "release"/);
  assert.doesNotMatch(automatic, /publishPlatform|approveFactory|schedulePlatform|openProductionRequestForIdea/);
  assert.ok(automatic.indexOf('status: "Approved", updated_at:') < automatic.indexOf('readyProductionEnqueue(env.STUDIO_MEDIA'));
});

test("automatic claim requires exact canonical actor, request and media acceptance; a draft marker alone is insufficient", () => {
  const requestId = "rec12345678901234";
  const approved = {...fields, Candidate_Status: "Approved", Studio_Selected_VO_Receipt: {
    schema: "studio.selected-vo.1", request_id: requestId, actor_id: "rec00000000000099",
    selected_ids: ids, accepted_at: "2026-12-05T23:00:00Z",
  }};
  const marker = selectedVoMarker(ids);
  assert.equal(selectedVoAcceptedMarker(fields, marker, requestId), false);
  assert.equal(selectedVoAcceptedMarker({...fields, Candidate_Status: "Approved"}, marker, requestId), false);
  assert.equal(selectedVoAcceptedMarker(approved, marker, requestId), true);
  assert.equal(selectedVoAcceptedMarker(approved, marker, "rec99999999999999"), false);
  assert.equal(selectedVoAcceptedMarker({...approved, Studio_Production_Mode: "manual"}, marker, requestId), false);
  assert.equal(selectedVoAcceptedMarker({...approved, Studio_Matched_Media_Assets: ids.slice(1)}, marker, requestId), false);
  const producer = readFileSync(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(producer, /selectedVoAcceptedMarker\(idea.fields, notes, requestRecord.id\)/);
  assert.match(producer, /selected_vo_acceptance_unverified/);
  assert.match(readFileSync(new URL("./worker-functions-06.mjs", import.meta.url), "utf8"), /selectedVoReady\(canonical, current, timedScriptFromNotes/);
});

test("worker readiness rejects incomplete or changed prepared manifests", () => {
  const requestId = "rec12345678901234";
  const idea = {fields: {...fields, Candidate_Status: "Approved", Studio_Selected_VO_Receipt: {
    schema: "studio.selected-vo.1", request_id: requestId, actor_id: "rec00000000000099",
    selected_ids: ids, accepted_at: "2026-12-05T23:00:00Z",
  }}};
  const request = {id: requestId, fields: {Production_Notes: selectedVoMarker(ids)}};
  const timeline = {segments: ids.map(asset_id => ({asset_id}))};
  const manifest = ids.map(media_asset_record_id => ({media_asset_record_id, google_drive_file_id: "drive", media_kind: "photo"}));
  assert.equal(selectedVoReady(idea, request, timeline, manifest), true);
  assert.equal(selectedVoReady(idea, request, timeline, manifest.slice(1)), false);
  assert.equal(selectedVoReady(idea, request, null, manifest), false);
  assert.equal(selectedVoReady(idea, {...request, id: ids[0]}, timeline, manifest), false);
});


test("half-open selected-photo checkpoint is verified before heavy work",()=>{
 const route=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
 const a=route.slice(route.indexOf("if (body.automatic_selected_media === true)"),route.indexOf("// Create VO timeline is distinct"));
 assert.match(a,/pendingIntentId \? "claim_selected_vo" : "claim"/);
 assert.ok(a.indexOf("writeSelectedVoIntent(env, selectedVoRest, before.row") < a.indexOf('runnerWorkerLease(env, "confirm_selected_vo"'));
 assert.ok(a.indexOf('runnerWorkerLease(env, "confirm_selected_vo"') < a.indexOf("pulseIdeaTimedScriptWriter"));
 assert.match(a,/if \(!confirmation.admitted\) return pendingResponse/);
});


test("#4090 completed narration survives initial draft save and asset preparation failure", () => {
  const timeline = buildTimelineFromScenes(ids.map((asset_id, i) => ({asset_id, voiceover_text: "Explore place " + i + ".", suggested_visual: "Photo " + i})));
  const persisted = mergeTimedScriptNotes(selectedVoMarker(ids), timeline) + "\nIdea creative direction";
  const resumed = timedScriptFromNotes(persisted);
  assert.equal(ideaTimedScriptReady(resumed), true);
  assert.deepEqual(resumed, timeline);
  assert.equal(selectedVoMarkerMatches(persisted, ids), true);
  assert.equal(selectedVoSceneIdsMatch(resumed, ids), true);
  assert.equal(selectedVoManifestMatches([], ids), false); // Not ready merely because narration was saved.
  const route = readFileSync(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  const automatic = route.slice(route.indexOf("if (body.automatic_selected_media === true)"), route.indexOf("// Create VO timeline is distinct"));
  const checkpoint = automatic.indexOf("production_notes: mergeTimedScriptNotes(selectedVoMarker(ids), timeline)");
  const create = automatic.indexOf("draft = await createDraftForIdea", checkpoint);
  const verify = automatic.indexOf("JSON.stringify(savedTimeline) !== JSON.stringify(timeline)", create);
  const prepare = automatic.indexOf("await applyLibraryAssetsToProductionRequest", verify);
  assert.ok(checkpoint >= 0 && checkpoint < create && create < verify && verify < prepare);
  assert.match(automatic, /if \(!ideaTimedScriptReady\(timeline\) \|\| !selectedVoSceneIdsMatch\(timeline, ids, orderedSelection\)\)/);
  assert.match(automatic, /let timeline = draft && timedScriptFromNotes/);
  assert.ok(automatic.indexOf('status: "Approved", updated_at:') > prepare);
});


test("#4090 revision-bound acceptance rejects reordered scenes, missing or foreign revision and substituted masters", () => {
  const requestId = "rec12345678901234";
  const revision = "aabbccdd-1234-4abc-8abc-123456789012";
  const foreign = "aabbccdd-1234-4abc-8abc-123456789013";
  const receipt = {schema:"studio.selected-vo.1", request_id:requestId,
    actor_id:"rec00000000000099", accepted_at:"2026-12-06T00:00:00Z", selected_ids:ids,
    selection_revision:revision};
  const idea = {fields:{...fields, Candidate_Status:"Approved", Studio_Selected_VO_Receipt:receipt}};
  const notes = selectedVoMarker(ids) + "\n" + selectedVoRevisionMarker(revision);
  const request = {id:requestId, fields:{Production_Notes:notes}};
  const timeline = order => ({segments:order.map(asset_id=>({asset_id}))});
  const manifest = order => order.map(media_asset_record_id=>({media_asset_record_id, google_drive_file_id:"drive", media_kind:"photo"}));
  const reverse = [...ids].reverse();
  assert.equal(selectedVoReady(idea,request,timeline(ids),manifest(ids)),true);
  assert.equal(selectedVoReady(idea,request,timeline(reverse),manifest(reverse)),false);
  assert.equal(selectedVoReady(idea,request,timeline(ids),manifest(reverse)),false);
  assert.equal(selectedVoRevisionMatches(notes,foreign),false);
  assert.equal(selectedVoRevisionMatches(notes,undefined),false);
  assert.equal(selectedVoRevisionMatches(selectedVoMarker(ids),revision),false);
  assert.equal(selectedVoRevisionMatches(notes+"\n"+selectedVoRevisionMarker(revision),revision),false);
  assert.equal(selectedVoAcceptedMarker({...idea.fields,Studio_Selected_VO_Receipt:{...receipt,selection_revision:undefined}},notes,requestId),false);
  assert.equal(selectedVoAcceptedMarker({...idea.fields,Studio_Matched_Media_Assets:reverse},notes,requestId),false);
  assert.equal(selectedVoRevisionMatches(selectedVoMarker(ids),undefined),true);
});


test("#4090 checkpoint route cannot expose a partial manifest as Ready",()=>{
 const route=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
 const a=route.slice(route.indexOf("if (body.automatic_selected_media === true)"),route.indexOf("// Create VO timeline is distinct"));
 assert.match(a,/selectedPhotoCheckpoint: checkpoint/);
 assert.match(a,/current\.queued_at !== attempt/);
 assert.match(a,/selectedVoPreparedAssetMatches\(cached,currentIdentity\)/);
 assert.match(a,/appendSelectedVoPreparation\(current,requestId,asset\)/);
 assert.match(a,/!selectedVoPreparationEqual\(checked\.assets,assets\)/);
 assert.match(a,/intent\.preparation = pending\.preparation/);
 const worker=readFileSync(new URL("./worker-functions-03.mjs",import.meta.url),"utf8");
 const section=worker.slice(worker.indexOf("export async function applyLibraryAssetsToProductionRequest("),worker.indexOf("/*__STUDIO_WORKER_END:applyLibraryAssetsToProductionRequest__*/"));
 const saved=section.indexOf("await selectedPhotoCheckpoint.save(preparedAsset, media)");
 const partial=section.indexOf("if (requireAll &&");
 const commit=section.indexOf("await selectedPhotoCheckpoint.commit");
 const write=section.indexOf("await item4UpdateRequestState");
 assert.ok(saved>=0&&saved<partial&&partial<commit&&commit<write);
 assert.match(section,/selectedPhotoCheckpoint\s*\? await selectedPhotoCheckpoint\.commit\(latest, assets, existingAll\)\s*: await item4UpdateRequestState/);
 assert.match(a,/await commitSelectedPhotoManifest\(env,selectedVoRest,/);
 assert.match(section,/if \(cached\) \{\s*appended\.push\(cached\);\s*already\.add\(mediaId\);\s*continue;/);
});


test("#4090 delivery identity remains exact after internal promotion but does not imply new acceptance",()=>{
 const revision="aabbccdd-1234-4abc-8abc-123456789012",requestId="rec12345678901234";
 const receipt={schema:"studio.selected-vo.1",request_id:requestId,actor_id:"rec00000000000099",
  accepted_at:"2026-12-06T00:00:00Z",selected_ids:ids,selection_revision:revision};
 const promoted={...fields,Candidate_Status:"Promoted",Promoted_Content_Record_ID:"rec00000000000088",Studio_Selected_VO_Receipt:receipt};
 const request={id:requestId,fields:{Production_Notes:selectedVoMarker(ids)+"\n"+selectedVoRevisionMarker(revision)}};
 assert.deepEqual(selectedVoDeliveryIdentity(promoted),{selection_revision:revision,production_request_id:requestId});
 assert.equal(selectedVoDeliveryRequestMatches(promoted,request),true);
 assert.equal(selectedVoAcceptedMarker(promoted,request.fields.Production_Notes,requestId),false);
 assert.equal(selectedVoDeliveryRequestMatches(promoted,{...request,id:ids[0]}),false);
 assert.equal(selectedVoDeliveryRequestMatches(promoted,{...request,fields:{Production_Notes:selectedVoMarker(ids)}}),false);
 assert.throws(()=>selectedVoDeliveryIdentity({...promoted,Studio_Selected_VO_Receipt:{...receipt,selected_ids:[ids[0],ids[0]]}}),/unverified/);
 assert.equal(selectedVoDeliveryIdentity(fields),null);
 const worker=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
 const claim=worker.slice(worker.indexOf("async function processReadyProductionClaim("),worker.indexOf("async function studioReadyProductionCronResume("));
 const gate=claim.indexOf("await verifyReadyProductionDelivery");
 assert.ok(gate>=0&&gate<claim.indexOf("await monitorReadyProductionRequest"));
 assert.ok(gate<claim.indexOf("await createDraftForIdea"));
 const delivery=readFileSync(new URL("./ready-production-delivery.mjs",import.meta.url),"utf8");
 assert.match(delivery,/await readyProductionBindSelectedPhotoClaim/);
 assert.match(delivery,/selectedVoReady\(idea,requestRecord/);
});
