// #4324: canonical Supabase snapshot and one transactional acceptance boundary.
// No legacy provider access, independent row PATCH or fallback after RPC failure.
import {supabaseRest, airtableShapedProductionRequestFromSupabase, airtableShapedOutputFromSupabase} from "./supabase-pipeline-reads.mjs";
import {normalizeFactoryReceiptNote} from "./factory-revision-receipt.mjs";

const recordId = /^rec[A-Za-z0-9]{14}$/;
const nonceId = /^fpr-[a-f0-9]{32}$/;
const obj = v => v && typeof v === "object" && !Array.isArray(v);
const sorted = values => [...new Set(values)].sort();
const eq = (a,b) => JSON.stringify(a) === JSON.stringify(b);
export class FactoryRevisionConflict extends Error {
  constructor(reason) {
    super("Factory revision not accepted: " + reason + ". Refresh the exact content before retrying.");
    this.status = 409;
    this.factoryRevisionRejectedBeforeWrite = "atomic_conflict";
  }
}
function one(rows, label) {
  if (!Array.isArray(rows) || rows.length !== 1) throw new FactoryRevisionConflict(label + " missing or ambiguous");
  return rows[0];
}
export async function factoryRevisionIdentity(requestId, nonce, actor, note, outputIds) {
  if (!recordId.test(requestId) || !nonceId.test(nonce) || !String(actor || "").trim() ||
      !Array.isArray(outputIds) || outputIds.length > 20 || outputIds.some(id => !recordId.test(id)))
    throw new FactoryRevisionConflict("invalid request, actor or output identity");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizeFactoryReceiptNote(note)));
  return {request_record_id:requestId,revision_id:nonce,actor:String(actor),
    feedback_sha256:[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,"0")).join(""),
    requested_output_ids:sorted(outputIds)};
}
export async function readFactoryRevisionReceipt(env, identity, rest = supabaseRest) {
  const rows = await rest(env,"factory_revision_receipts_4324?revision_id=eq."+encodeURIComponent(identity.revision_id)+"&select=*&limit=2");
  if (!Array.isArray(rows)) throw Error("Factory revision receipt read unavailable");
  if (!rows.length) return null;
  const row = one(rows,"revision receipt");
  if (row.request_record_id !== identity.request_record_id || row.actor !== identity.actor ||
      row.feedback_sha256 !== identity.feedback_sha256 || !eq(sorted(row.requested_output_ids || []), identity.requested_output_ids))
    throw new FactoryRevisionConflict("revision identity belongs to different feedback or targets");
  if (!Array.isArray(row.output_ids) || !row.output_ids.length ||
      typeof row.producer_queued !== "boolean" || !row.accepted_at)
    throw Error("Factory revision receipt incomplete");
  return {production_request_id:identity.request_record_id,already_accepted:true,
    output_ids:row.output_ids,output_count:row.output_ids.length,
    producer_queued:row.producer_queued,producer_revision_id:row.producer_queued?identity.revision_id:null,
    revision_receipt_id:identity.revision_id,message:"This exact Factory revision was already accepted."};
}
export async function readFactoryRevisionProgressReceipt(env, requestId, revisionId, actor, rest = supabaseRest) {
  if (!recordId.test(requestId) || !nonceId.test(revisionId) || !String(actor || "").trim()) return null;
  const rows=await rest(env,"factory_revision_receipts_4324?revision_id=eq."+encodeURIComponent(revisionId)
    +"&request_record_id=eq."+encodeURIComponent(requestId)+"&actor=eq."+encodeURIComponent(actor)
    +"&select=revision_id,producer_queued,accepted_at&limit=2");
  if (!Array.isArray(rows)) throw Error("Factory revision receipt read unavailable");
  if (!rows.length) return null;
  const row=one(rows,"revision receipt");
  if (row.revision_id!==revisionId || typeof row.producer_queued!=="boolean" || !row.accepted_at)
    throw Error("Factory revision receipt invalid");
  return {id:row.revision_id,producer_queued:row.producer_queued,accepted_at:row.accepted_at};
}
export function factoryRevisionScopeMatches(record, authorized) {
  const links=(r,key)=>sorted(Array.isArray(r?.fields?.[key])?r.fields[key]:[]);
  return record?.id===authorized?.id && links(record,"Organization").length>0 &&
    eq(links(record,"Organization"),links(authorized,"Organization")) &&
    eq(links(record,"Brand"),links(authorized,"Brand"));
}
export async function loadFactoryRevisionSnapshot(env, requestId, rest = supabaseRest) {
  if (!recordId.test(requestId)) throw new FactoryRevisionConflict("invalid request identity");
  const request = one(await rest(env,"production_requests?airtable_record_id=eq."+encodeURIComponent(requestId)+"&select=*&limit=2"),"Production Request");
  if (request.airtable_record_id !== requestId || !request.promoted_content_item_id)
    throw new FactoryRevisionConflict("canonical promoted content link unavailable");
  const content = one(await rest(env,"content_items?id=eq."+encodeURIComponent(request.promoted_content_item_id)+"&select=id,airtable_record_id,content_profile_id&limit=2"),"Content Item");
  if (!recordId.test(String(content.airtable_record_id || "")) || !content.content_profile_id || content.id !== request.promoted_content_item_id ||
      (request.publish_status?.promoted_content_airtable_id && request.publish_status.promoted_content_airtable_id !== content.airtable_record_id))
    throw new FactoryRevisionConflict("canonical content identity mismatch");
  const rows = await rest(env,"platform_outputs?content_item_id=eq."+encodeURIComponent(content.id)+"&select=*&order=id&limit=21");
  if (!Array.isArray(rows) || rows.length > 20) throw new FactoryRevisionConflict("output package not completely verified");
  const outputs = rows.filter(row => !row.test_run_id && row.output_status !== "Skipped");
  if (!outputs.length || new Set(outputs.map(row=>row.airtable_record_id)).size !== outputs.length ||
      outputs.some(row=>!recordId.test(String(row.airtable_record_id || "")) || row.content_item_id !== content.id ||
        (row.content_item_airtable_id && row.content_item_airtable_id !== content.airtable_record_id) ||
        (row.content_profile_id && content.content_profile_id && row.content_profile_id !== content.content_profile_id)))
    throw new FactoryRevisionConflict("output package identity mismatch");
  const requestRecord = airtableShapedProductionRequestFromSupabase({...request,publish_status:{
    ...(obj(request.publish_status)?request.publish_status:{}),promoted_content_airtable_id:content.airtable_record_id}});
  return {request,outputs,contentId:content.airtable_record_id,requestRecord,
    contentOutputs:outputs.map(row=>airtableShapedOutputFromSupabase({...row,content_item_airtable_id:content.airtable_record_id}))};
}
const BAG_KEYS = new Set(["Active","Submitted_At","Updated_At","Caption_Mode","Requested_Caption",
  "Script_Mode","Requested_Script","Video_Duration_Seconds","Voiceover_Mode","Studio_Master_Asset_Count",
  "Studio_Master_Media_Assets","Studio_Master_Asset_Status","Studio_Item4_State","Studio_Variant_Updated_At","Studio_Variant_Error"]);
export function factoryRevisionParentPatch(fields) {
  const patch = {}, bag = {};
  for (const [key,value] of Object.entries(fields)) {
    if (BAG_KEYS.has(key)) bag[key] = value ?? null;
    if (key === "Request_Status") {if (value !== "Draft") throw Error("Invalid Factory revision transition");continue;}
    if (key === "Production_Notes") patch.production_notes = value;
    else if (key === "Studio_Production_Job_JSON") patch.production_job = value ? JSON.parse(value) : {};
    else if (key === "Studio_Master_Assets_JSON") patch.master_assets = JSON.parse(value);
    else if (key === "Studio_Master_Asset_Status") patch.master_asset_status = value;
    else if (key === "Studio_Variant_Status") patch.variant_status = value;
    else if (key === "Studio_Variant_Manifest_JSON") patch.variant_manifest = value ? JSON.parse(value) : {};
    else if (!BAG_KEYS.has(key)) throw Error("Unsupported Factory parent patch field: " + key);
  }
  patch.publish_status_patch = bag;
  return patch;
}
export async function acceptFactoryRevisionAtomic(env, {snapshot,identity,patches,parentFields}, rest = supabaseRest) {
  const expected = sorted(snapshot.outputs.map(row=>row.airtable_record_id));
  const actual = sorted(patches.map(row=>row.id));
  if (actual.length !== patches.length || !eq(expected,actual) ||
      identity.requested_output_ids.some(id=>!actual.includes(id)))
    throw new FactoryRevisionConflict("full-content package is not exactly selected");
  const reviewNotes = {};
  for (const {id,fields} of patches) {
    if (fields.Review_Status !== "Changes Requested" || fields.Output_Status !== "Changes Requested" ||
        fields.Publish_Status !== "Not Ready" || fields.Render_Status !== "Needs Changes" || fields.Do_Not_Publish !== true)
      throw Error("Unsafe Factory revision output patch");
    reviewNotes[id] = String(fields.Review_Notes || "");
  }
  const parentPatch = factoryRevisionParentPatch(parentFields);
  const result = await rest(env,"rpc/studio_4324_accept_factory_revision",{
    method:"POST",headers:{Prefer:"return=representation"},body:{
      p_expected_request:snapshot.request,p_expected_outputs:snapshot.outputs,
      p_parent_patch:parentPatch,p_output_review_notes:reviewNotes,p_identity:identity,
    }});
  if (result?.accepted === false) throw new FactoryRevisionConflict(String(result.reason || "snapshot changed"));
  if (result?.accepted !== true || result.revision_id !== identity.revision_id ||
      result.request_record_id !== identity.request_record_id || !eq(sorted(result.output_ids || []),actual) ||
      result.producer_queued !== Boolean(parentPatch.production_job?.job_id))
    throw Error("Factory atomic revision acknowledgement unconfirmed");
  return result;
}
