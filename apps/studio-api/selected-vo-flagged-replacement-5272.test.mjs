import test from "node:test";
import assert from "node:assert/strict";
import { replaceFlaggedSelectedVoPhoto, rebindDraftNotes, flaggedReplacementSlot } from "./selected-vo-flagged-replacement.mjs";
import { mergeTimedScriptNotes, timedScriptFromNotes } from "./idea-timed-script.mjs";
import { selectedVoMarker, selectedVoRevisionMarker, selectedVoMarkerMatches, selectedVoRevisionMatches, selectedVoSceneIdsMatch } from "./selected-voiceover-intake.mjs";
import { selectedVoIntentMatches } from "./selected-voiceover-pending.mjs";

const env = {SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test",STUDIO_PRODUCTION_MODE_CAPTURE:"true",STUDIO_WRITE_SOURCE:"supabase",STUDIO_PHASE6_WRITE_SOURCE:"supabase"};
const rec = n => "rec" + String(n).padStart(14, "A");
const IDEA = rec("IDEA"), PROFILE = rec("PROF"), REQ = rec("REQ"), NEW = rec("NEW"), USER = rec("USER"), ORG = rec("ORG");
const ids = [1,2,3,4,5].map(n => rec("P" + n));
const REV = "19839e59-845e-49a8-870c-899785ed1550";
const auth = {authorized:true,permissions:{ideas_promote:true,production_configure:true},user:{record_id:USER},organization:{record_id:ORG},email:"owner@example.test"};
const receipt = (id, i) => ({id:"att"+i,media_asset_record_id:id,order:i+1,google_drive_file_id:"drive"+i,media_kind:"photo",authoritative_storage:"google_drive"});

function timeline(list) {
  return {mode:"timed_script",timing_mode:"authoritative",segments:list.map((id,i)=>({index:i+1,asset_id:id,start_seconds:i*6,end_seconds:i*6+6,
    voiceover_text:"Line "+(i+1)+".",suggested_visual:"Photo "+(i+1)+".jpg",force_exact_voiceover:true}))};
}
function draftNotes(list) {
  return mergeTimedScriptNotes(selectedVoMarker(list), timeline(list)) + "\n" + selectedVoRevisionMarker(REV) + "\n\nIdea creative direction: river.";
}
function fixture({pending = {}, draft = {}, open = [{id:REQ}], links = [REQ]} = {}) {
  const idea = {id:"idea-uuid",airtable_record_id:IDEA,content_profile_id:"profile-uuid",candidate_title:"River Taxi Minute",idea_summary:"River ride.",
    status:"Generated",production_mode:"automatic",production_source:"idea",created_at:"2026-12-19T00:00:00Z",updated_at:"2026-12-20T08:52:13Z",
    payload:{Content_Profile:[PROFILE],"Production Requests":links,Production_Config_Notes:"media_asset_ids="+ids.join(","),
      Studio_Matched_Media_Assets:ids,Studio_Candidate_Manual_Selection:true,Studio_Photo_Wait_Status:"Not Needed",
      Studio_Selected_VO_Pending:{schema:"studio.selected-vo.pending.1",id:REV,selection_revision:REV,status:"blocked",reason:"review_required",
        idea_id:IDEA,profile_id:PROFILE,actor_id:rec("OLD"),organization_id:ORG,actor_email:"old@example.test",selected_ids:ids,
        queued_at:"2026-12-20T08:50:00Z",attempts:1,
        preparation:{schema:"studio.selected-vo.preparation.1",revision:REV,request_id:REQ,assets:ids.slice(0,3).map(receipt)},
        preparation_failure:{code:"overlay_review",asset_id:ids[3],position:4},...pending}}};
  const req = {id:"req-uuid",airtable_record_id:REQ,idea_candidate_id:"idea-uuid",request_status:"Draft",master_asset_status:"None",output_plan_status:"Needs Plan",
    master_assets:[],production_job:{},promoted_content_item_id:null,production_notes:draftNotes(ids),updated_at:"2026-12-20T08:52:12Z",
    publish_status:{Active:true,Master_Content_Type:"Vertical Short Video",Requested_Script:"Line 1. Line 2.",Test_Run_ID:null},...draft};
  const calls = [];
  let tick = 0, failIdeaPatch = false;
  const rest = async (_env, path, options = {}) => {
    calls.push({path, method: options.method || "GET"});
    const table = path.startsWith("idea_candidates") ? "idea" : path.startsWith("production_requests") ? "req" : "";
    const row = table === "idea" ? idea : req;
    if (!table) throw Error("unexpected " + path);
    if (!options.method) return [structuredClone(row)];
    const expected = decodeURIComponent(/updated_at=eq\.([^&]+)/.exec(path)?.[1] || "");
    if (expected !== row.updated_at || (table === "idea" && failIdeaPatch)) return [];
    Object.assign(row, structuredClone(options.body));
    row.updated_at = "2026-12-20T09:00:0" + (++tick) + "Z";
    return [structuredClone(row)];
  };
  const deps = {rest, resolveProfile: async () => "profile-uuid", openRequests: async () => open, now: () => "2026-12-20T09:00:00.000Z"};
  const asset = {id:NEW,fields:{"Asset Name":"Water Taxi 7.jpg"}};
  const args = (over = {}) => ({ideaId:IDEA,profileId:PROFILE,selected:ids.with(3,NEW),expectedIds:ids,original:ids[3],replacement:NEW,
    authorization:auth,validateAsset:async () => asset,...over});
  return {idea, req, calls, deps, args, setFailIdeaPatch: v => { failIdeaPatch = v; }};
}

test("swaps only the flagged slot in the untouched draft and re-queues the same revision", async () => {
  const fx = fixture();
  const before = fx.req.production_notes;
  const result = await replaceFlaggedSelectedVoPhoto(env, fx.args(), fx.deps);
  const target = ids.with(3, NEW);
  assert.equal(result.request_id, REQ); assert.equal(result.slot, 4);
  // Draft: only marker and slot 4 changed; narration, timing, revision, other lines kept.
  const notes = fx.req.production_notes, tl = timedScriptFromNotes(notes);
  assert.ok(selectedVoMarkerMatches(notes, target) && selectedVoRevisionMatches(notes, REV) && selectedVoSceneIdsMatch(tl, target, true));
  assert.deepEqual(tl.segments.map(s => s.voiceover_text), timedScriptFromNotes(before).segments.map(s => s.voiceover_text));
  assert.equal(tl.segments[3].suggested_visual, "Water Taxi 7.jpg");
  assert.deepEqual(tl.segments.filter((_, i) => i !== 3), timedScriptFromNotes(before).segments.filter((_, i) => i !== 3));
  assert.equal(notes.split("\n").length, before.split("\n").length);
  assert.match(notes, /Idea creative direction: river\./);
  assert.equal(fx.req.request_status, "Draft"); assert.deepEqual(fx.req.master_assets, []);
  assert.equal(fx.req.publish_status.Requested_Script, "Line 1. Line 2.");
  // Idea: new ordered selection, intent queued under the same revision for the current actor.
  const p = fx.idea.payload.Studio_Selected_VO_Pending;
  assert.deepEqual(fx.idea.payload.Studio_Matched_Media_Assets, target);
  assert.equal(p.status, "queued"); assert.equal(p.id, REV); assert.equal(p.selection_revision, REV);
  assert.equal(p.preparation_failure, undefined); assert.equal(p.attempts, 0);
  assert.ok(selectedVoIntentMatches(p, auth, target, IDEA, PROFILE));
  // Completed receipts before the swapped slot are kept for reuse.
  assert.deepEqual(p.preparation.assets, ids.slice(0, 3).map(receipt));
  assert.deepEqual(fx.idea.payload["Production Requests"], [REQ]);
  assert.equal(fx.calls.filter(c => c.method === "PATCH").length, 2);
});

test("a receipt at or after the swapped slot is dropped", async () => {
  const fx = fixture({pending:{preparation_failure:{code:"asset_policy_rejected",asset_id:ids[1],position:2}}});
  await replaceFlaggedSelectedVoPhoto(env, fx.args({selected:ids.with(1,NEW),original:ids[1]}), fx.deps);
  assert.deepEqual(fx.idea.payload.Studio_Selected_VO_Pending.preparation.assets, [receipt(ids[0],0)]);
});

test("refuses when the draft has started work, without any write", async () => {
  const cases = [
    {draft:{master_assets:[{id:"m"}]}}, {draft:{master_asset_status:"Ready"}}, {draft:{request_status:"Submitted"}},
    {draft:{output_plan_status:"Ready"}}, {draft:{production_job:{status:"running"}}}, {draft:{promoted_content_item_id:"x"}},
    {draft:{publish_status:{Active:true,Master_Content_Type:"Vertical Short Video",Submitted_At:"2026-12-20"}}},
    {draft:{idea_candidate_id:"other"}}, {open:[{id:REQ},{id:rec("REQ2")}]}, {open:[{id:rec("REQ2")}]}, {links:[]},
  ];
  for (const c of cases) {
    const fx = fixture(c);
    await assert.rejects(replaceFlaggedSelectedVoPhoto(env, fx.args(), fx.deps), e => e.status === 409, JSON.stringify(c));
    assert.equal(fx.calls.filter(x => x.method === "PATCH").length, 0, JSON.stringify(c));
  }
});

test("refuses stale, wrong-slot, duplicate, held and non-flagged swaps", async () => {
  const bad = [
    [{}, {expectedIds:ids.toReversed()}],
    [{}, {original:ids[2],selected:ids.with(2,NEW)}],
    [{}, {replacement:ids[0],selected:ids.with(3,ids[0])}],
    [{}, {selected:ids.with(3,NEW).with(0,rec("ZZZ"))}],
    [{pending:{status:"queued"}}, {}],
    [{pending:{preparation_failure:{code:"request_review_unverified",asset_id:ids[3],position:4}}}, {}],
    [{pending:{preparation_failure:{code:"overlay_review",asset_id:ids[3],position:3}}}, {}],
  ];
  for (const [fix, over] of bad) {
    const fx = fixture(fix);
    await assert.rejects(replaceFlaggedSelectedVoPhoto(env, fx.args(over), fx.deps), e => e.status === 409, JSON.stringify([fix, over]));
    assert.equal(fx.calls.filter(x => x.method === "PATCH").length, 0);
  }
  const held = fixture();
  held.idea.payload.Studio_Hold_At = "2026-12-20T00:00:00Z";
  await assert.rejects(replaceFlaggedSelectedVoPhoto(env, held.args(), held.deps), /hold/);
});

test("rejected replacement asset writes nothing", async () => {
  const fx = fixture();
  await assert.rejects(replaceFlaggedSelectedVoPhoto(env, fx.args({validateAsset: async () => { throw Object.assign(Error("Selected asset has uncleared rights"), {status:409}); }}), fx.deps), /uncleared rights/);
  assert.equal(fx.calls.filter(x => x.method === "PATCH").length, 0);
  assert.ok(selectedVoMarkerMatches(fx.req.production_notes, ids));
});

test("idea CAS failure leaves intent blocked; retrying the same swap completes without a second draft write", async () => {
  const fx = fixture();
  fx.setFailIdeaPatch(true);
  await assert.rejects(replaceFlaggedSelectedVoPhoto(env, fx.args(), fx.deps), /Idea changed/);
  assert.equal(fx.idea.payload.Studio_Selected_VO_Pending.status, "blocked");
  assert.ok(selectedVoMarkerMatches(fx.req.production_notes, ids.with(3, NEW)));
  const draftAfterFirst = fx.req.updated_at;
  fx.setFailIdeaPatch(false);
  await replaceFlaggedSelectedVoPhoto(env, fx.args(), fx.deps);
  assert.equal(fx.req.updated_at, draftAfterFirst);
  assert.equal(fx.idea.payload.Studio_Selected_VO_Pending.status, "queued");
  // A different replacement after a half-finished swap is refused (draft bound elsewhere).
  const other = fixture();
  other.setFailIdeaPatch(true);
  await assert.rejects(replaceFlaggedSelectedVoPhoto(env, other.args(), other.deps));
  other.setFailIdeaPatch(false);
  const THIRD = rec("THIRD");
  await assert.rejects(replaceFlaggedSelectedVoPhoto(env, other.args({replacement:THIRD,selected:ids.with(3,THIRD)}), other.deps), /no longer matches/);
});

test("pure helpers", () => {
  const fx = fixture();
  const fields = {...fx.idea.payload, Candidate_Status:"Generated"};
  assert.equal(flaggedReplacementSlot(fields, ids[3]), 3);
  assert.equal(flaggedReplacementSlot(fields, ids[2]), -1);
  assert.throws(() => rebindDraftNotes(draftNotes(ids), ids, ids.with(2, NEW).with(3, NEW), 3, ""), /no longer matches/);
  const dup = draftNotes(ids) + "\n" + selectedVoMarker(ids);
  assert.throws(() => rebindDraftNotes(dup, ids, ids.with(3, NEW), 3, ""), /ambiguous/);
});

test("an owning queued/blocked revision is detected; stale or non-revision intents are not", async () => {
  const { selectedVoIntentOwnsSelection } = await import("./selected-vo-flagged-replacement.mjs");
  const fx = fixture();
  const fields = {...fx.idea.payload, Candidate_Status:"Generated"};
  assert.equal(selectedVoIntentOwnsSelection(fields), true);
  const p = fields.Studio_Selected_VO_Pending;
  assert.equal(selectedVoIntentOwnsSelection({...fields, Studio_Selected_VO_Pending:{...p, status:"queued"}}), true);
  assert.equal(selectedVoIntentOwnsSelection({...fields, Studio_Selected_VO_Pending:{...p, status:"accepted"}}), false);
  assert.equal(selectedVoIntentOwnsSelection({...fields, Studio_Selected_VO_Pending:{...p, selection_revision:undefined}}), false);
  assert.equal(selectedVoIntentOwnsSelection({...fields, Studio_Selected_VO_Pending:{...p, selected_ids:ids.toReversed()}}), false);
  assert.equal(selectedVoIntentOwnsSelection({...fields, Candidate_Status:"Approved"}), false);
});

test("resuming the same blocked revision may release a re-armed photo wait; nothing else may", async () => {
  const { writeSelectedVoIntent } = await import("./selected-voiceover-pending.mjs");
  const prior = {schema:"studio.selected-vo.pending.1",id:REV,selection_revision:REV,status:"blocked",reason:"idea_changed",selected_ids:ids};
  const next = {...prior,status:"queued",reason:"awaiting_capacity",attempts:0};
  const row = payload => ({airtable_record_id:IDEA,content_profile_id:"p",status:"Generated",production_mode:"automatic",production_source:"idea",updated_at:"t",payload});
  let written = null;
  const rest = async (_e, _p, o) => { written = o.body.payload; return [{...row(o.body.payload)}]; };
  await writeSelectedVoIntent(env, rest, row({Studio_Photo_Wait_Status:"Waiting",Studio_Selected_VO_Pending:prior}), next, {releasePhotoWait:true});
  assert.equal(written.Studio_Photo_Wait_Status, "Not Needed");
  assert.equal(written.Studio_Selected_VO_Pending.status, "queued");
  for (const p of [{...prior,status:"queued"}, {...prior,id:"29839e59-845e-49a8-870c-899785ed1550"}, {...prior,selection_revision:undefined}]) {
    written = null;
    await assert.rejects(writeSelectedVoIntent(env, rest, row({Studio_Photo_Wait_Status:"Waiting",Studio_Selected_VO_Pending:p}), next, {releasePhotoWait:true}), /Photo wait changed/);
    assert.equal(written, null);
  }
});
