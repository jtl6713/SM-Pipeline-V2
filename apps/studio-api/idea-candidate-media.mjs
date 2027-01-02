import {emitIdeaAdmissionEvent} from "./idea-admission-event-hook.mjs";
import { canonicalArmingReceipt } from "./idea-production-handoff-sla.mjs";
import {existingLibraryNativeSelection,existingLibraryNarratedSelection} from './existing-library-auto-selection.mjs';
import { studioSupabaseConfigured, studioWriteSource, studioPhase6WriteSource, supabaseRest, resolveSupabaseProfileId, airtableShapedIdeaFromSupabase, listSupabaseOpenProductionRequestsForIdea, listSupabaseOpenProductionRequestRefsForIdea, listSupabaseAssetLibraryRecords } from "./supabase-pipeline-reads.mjs";
import { ideaProductionModeSelect } from "./production-mode-capture.mjs";
import { candidatePhotoWatchEligible } from "./candidate-photo-watch-default.mjs";
import { USABLE_PHOTO_RIGHTS } from "./web-photo-search.mjs";
import { mergeIdeaProductionNotes, parseIdeaNotedMediaIds } from "./idea-photo-wait.mjs";

const ID = /^rec[A-Za-z0-9]+$/;
// Each minute the listener ranks this many ideas, oldest scan first. Twelve
// turns a queue of about thirty listening ideas in roughly three minutes.
// Ideas that already have a Production request are inspected but do not use
// one of these rank slots.
export const CANDIDATE_WATCH_MINUTE_RANK_LIMIT = 12;
// #5098 (owner direction 2026-12-20): scheduled re-ranking of a watched Idea
// each pulls up to 500 media rows; it ran every minute. Re-rank every 25 min:
// within the owner's 30-minute allowance and inside the 30-minute presentation
// staleness window, so current matches are never hidden as stale. The first
// scan on enable stays immediate, and "Find images now" remains the manual,
// per-Idea search for urgent cases.
export const CANDIDATE_WATCH_RESCAN_MS = 25 * 60 * 1000;
const EDITABLE = new Set(["Generated", "Sent for Review", "Tune Requested", "On Hold"]);
const fail = (status, message) => Object.assign(new Error(message), {status});
const arr = value => Array.isArray(value) ? value : [];
const str = value => String(value ?? "").trim();
// "Low Quality" never blocks a photo (owner decision, Jan 1 2027).
const blockingExclusions = value => (Array.isArray(value) ? value : [value]).flatMap(v => str(v?.name ?? v).split(","))
  .map(v => v.trim().toLowerCase()).filter(v => v && v !== "low quality");
const ids = value => [...new Set(arr(value).map(str).filter(id => ID.test(id)))];

export function candidateMediaEligible(fields = {}) {
  if (!EDITABLE.has(str(fields.Candidate_Status)) || fields.Promoted_Content_Record_ID || arr(fields["Content Items"]).length) return false;
  if (fields.Studio_Production_Source && fields.Studio_Production_Source !== "idea") return false;
  const notes = [fields.Production_Config_Notes, fields.Idea_Summary].map(str).join("\n");
  return !/\[story-first|\[automatic-ez-|origin\s*=\s*(?:az-finished-video|scripted-short|vibe-cut)|ez-input\s*=\s*vibe-cut/i.test(notes);
}

// The legacy acquisition brief requires genuinely new photos, not substitutes
// from the preexisting library. Preserve that rule independently of Hold/mode.
export function candidateRequiresNewMedia(fields = {}) {
  const brief = [fields.Candidate_Title, fields.Idea_Summary, fields.Required_Assets,
    fields.Production_Config_Notes, ...arr(fields.Required_Asset_Checklist)].map(str).join("\n");
  return /shining beyond downtown|no (?:pre)?existing[- ]library (?:dependencies|assets|photos)|new (?:original|authentic) (?:photos|images) only/i.test(brief);
}

export function candidateMediaIds(fields = {}) {
  return [...new Set([...parseIdeaNotedMediaIds(fields.Production_Config_Notes),
    ...ids(fields.Studio_Matched_Media_Assets)])];
}

export function candidateAssetIsNew(fields, asset) {
  if (!candidateRequiresNewMedia(fields)) return true;
  // Do not treat a user-submitted receipt or prior association as proof of new intake.
  // New intake must have a timestamp strictly later than the Idea, not an
  // assumed date or an undated existing asset. The owner still selects it.
  const acquired = Date.parse(asset?.fields?.Intake_Date || asset?.fields?.Added_At || "");
  const created = Date.parse(fields.Create_Date || "");
  return Number.isFinite(acquired) && Number.isFinite(created) && acquired > created;
}

// Supabase never stored Intake_Status, so an absent value is normal. The
// server-issued LIB- transfer ID and an intake later than the Idea prove a new
// upload; any other explicit status is still refused.
export function candidateUploadEligible(fields, asset, profileId) {
  const a=asset?.fields || {};
  const intake=Date.parse(a.Intake_Date || "");
  const created=Date.parse(fields.Create_Date || "");
  const exclusions=blockingExclusions(a.Exclusion_Reasons).length>0;
  return Boolean(asset?.id && arr(a.Content_Profile).length===1 && arr(a.Content_Profile)[0]===profileId && a.Media_Class==="Image" && str(a["Google Drive File ID"]) && a.Active!==false && !a.Do_Not_Use && USABLE_PHOTO_RIGHTS.has(a.Rights_Status) && a.Asset_Status==="Available" && a.Raw_Source_Eligibility!=="Ineligible" && !exclusions && !/__\\d+x\\d+__|fill-crop-v\\d+/i.test(str(a["Asset Name"])) && /^LIB-[A-Za-z0-9]+$/.test(str(a.Studio_Transfer_ID)) && ["","Created"].includes(str(a.Intake_Status)) && Number.isFinite(intake) && Number.isFinite(created) && intake>created);
}

export function validateCandidateSelection(value) {
  if (!Array.isArray(value) || value.length > 50 || value.some(id => typeof id !== "string" || !ID.test(id)))
    throw fail(400, "Select up to 50 valid media assets");
  return [...new Set(value)];
}

// Called only after the ordinary native/narrated catalog qualifier verifies
// a count-sufficient ordered set of distinct, usable original photos. Keep
// the existing sourcing vocabulary; Verified_Library_Asset_IDs distinguishes
// committed verified media from the generator's suggestion-only candidates.
export function verifiedExistingPhotoAttributes(selected) {
  return {Asset_Readiness:"Library candidates",Verified_Library_Asset_IDs:[...selected]};
}

export function candidateMediaPatch(fields, selected, {uploaded = false} = {}) {
  if (!candidateMediaEligible(fields)) throw fail(409, "This Idea is locked or belongs to a dedicated workflow");
  const next = uploaded ? [...new Set([...candidateMediaIds(fields), ...selected])] : selected;
  if (next.length > 50) throw fail(400, "Candidate media is limited to 50 assets");
  const patch = {Production_Config_Notes: mergeIdeaProductionNotes(fields.Production_Config_Notes, undefined, next), Studio_Candidate_Auto_Assigned_Ids: null};
  if (fields.Studio_Idea_Arming_Receipt && JSON.stringify(candidateMediaIds(fields)) !== JSON.stringify(next))
    patch.Studio_Idea_Arming_Receipt=null;
  // A changed selection invalidates prior verified catalog evidence. The
  // existing qualification owner will stamp it again once the minimum is met.
  if (Array.isArray(fields.Verified_Library_Asset_IDs) &&
      JSON.stringify(candidateMediaIds(fields)) !== JSON.stringify(next)) {
    patch.Verified_Library_Asset_IDs = [];
    if (fields.Asset_Readiness === "Library candidates") patch.Asset_Readiness = next.length ? "Partial" : "Needs new media";
  }
  // Explicit candidate selection takes ownership from the legacy acquisition
  // matcher. Keep both existing projections in the exact chosen order and
  // retire only the legacy acquisition wait, not the Idea lifecycle or mode.
  if (!uploaded || fields.Studio_Candidate_Manual_Selection === true) {
    patch.Studio_Candidate_Manual_Selection = true;
    patch.Studio_Matched_Media_Assets = next;
    patch.Studio_Photo_Match_JSON = null;
    patch.Studio_Photo_Wait_Status = "Not Needed";
  }
  if (uploaded) patch.Studio_Candidate_Upload_Ids = [...new Set([...ids(fields.Studio_Candidate_Upload_Ids), ...selected])];
  return patch;
}

/**
 * Supabase-only candidate mutation. Compare-and-set the exact canonical row
 * revision; never create a row or change typed mode, Idea lifecycle status,
 * request links, content, leases, jobs, approvals or publication. Explicit
 * selection retires the legacy acquisition wait, without admitting production.
 */
export async function commitCandidateMedia(env, {ideaId, profileId, selected, expectedIds, expectedRevision = null, uploaded = false, validateAsset, validateAssetFamily = null, prepareSelection = null}, deps = {}) {
  const rest = deps.rest || supabaseRest;
  const resolveProfile = deps.resolveProfile || resolveSupabaseProfileId;
  const openRequests = deps.openRequests || listSupabaseOpenProductionRequestRefsForIdea;
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase" || studioPhase6WriteSource(env) !== "supabase")
    throw fail(503, "Candidate media requires canonical Supabase storage");
  if (!ID.test(ideaId) || !ID.test(profileId)) throw fail(400, "Idea/profile identity is required");
  const selectedIds = validateCandidateSelection(selected);
  const profileUuid = await resolveProfile(env, profileId);
  if (!profileUuid) throw fail(403, "Idea profile is not available");
  const select = "airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,updated_at" + ideaProductionModeSelect(env);
  const scope = "idea_candidates?airtable_record_id=eq." + encodeURIComponent(ideaId) + "&content_profile_id=eq." + encodeURIComponent(profileUuid);
  const rows = await rest(env, scope + "&select=" + select + "&limit=2");
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].airtable_record_id !== ideaId || rows[0].content_profile_id !== profileUuid)
    throw fail(404, "Idea not found in the authorized profile");
  const row = rows[0];
  if (expectedRevision !== null && row.updated_at !== expectedRevision)
    throw fail(409, "Idea changed before automatic preparation; reconcile the new revision");
  if (!row.updated_at || !row.payload || typeof row.payload !== "object" || Array.isArray(row.payload))
    throw fail(409, "Idea revision is unavailable; reload before editing");
  const record = airtableShapedIdeaFromSupabase(row);
  const fields = record.fields;
  if (!candidateMediaEligible(fields)) throw fail(409, "This Idea is locked or belongs to a dedicated workflow");
  if (fields.Studio_Selected_VO_Pending?.status === "queued")
    throw fail(409, "Media selection is locked while preparation is queued");
  const current = candidateMediaIds(fields);
  if (!uploaded) {
    const expected = validateCandidateSelection(expectedIds);
    if (expected.length !== current.length || expected.some(id => !current.includes(id)))
      throw fail(409, "Idea assets changed; reopen Manage and review the current selection");
  }
  // Existing production requests have separate media authority. Do not race a
  // producer, update its manifest, or implicitly transition into that editor.
  const requests = await openRequests(env, ideaId);
  if (!Array.isArray(requests)) throw fail(503, "Could not verify active Production requests");
  if (requests.length || arr(fields["Production Requests"]).length)
    throw fail(409, "This Idea already has a Production request. Candidate media is locked while that request owns the media.");
  // An internal automatic preparation can revalidate the same exact family
  // in one indexed catalog read, after current revision and request ownership.
  // Keep human saves/uploads on their original per-source authorization path.
  if (validateAssetFamily !== null) {
    if (typeof validateAssetFamily !== "function" || !prepareSelection || uploaded || !selectedIds.length)
      throw fail(409, "Invalid automatic media family validation");
    await validateAssetFamily(selectedIds, fields, profileId);
  } else for (const id of selectedIds) {
    if (current.includes(id) && !prepareSelection) continue; // revalidate retained assets for an explicit production handoff
    await validateAsset(id, fields, profileId, uploaded);
  }
  const patch = candidateMediaPatch(fields, selectedIds, {uploaded});
  const next = candidateMediaIds({...fields, ...patch});
  // Only an authenticated explicit Save & prepare action supplies this callback.
  // The exact selected media, route and durable intent share one revision CAS.
  // No production admission or external work runs inside the save.
  const preparation = prepareSelection ? await prepareSelection({...record,fields:{...fields,...patch}},next) : null;
  const payload = {...row.payload, ...patch, ...(preparation||{})};
  if (JSON.stringify(row.payload) === JSON.stringify(payload)) return record;
  const saved = await rest(env, scope + "&updated_at=eq." + encodeURIComponent(row.updated_at) + "&select=" + select, {
    method: "PATCH", body: {payload, updated_at: new Date().toISOString()}, headers: {Prefer: "return=representation"},
  });
  if (!Array.isArray(saved) || saved.length !== 1 || saved[0].airtable_record_id !== ideaId || saved[0].content_profile_id !== profileUuid)
    throw fail(409, "Idea changed before the save was confirmed; reload before retrying");
  const result = airtableShapedIdeaFromSupabase(saved[0]);
  const actual = candidateMediaIds(result.fields);
  if (actual.length !== next.length || next.some((id,index) => actual[index] !== id) ||
      saved[0].status !== row.status || saved[0].production_mode !== row.production_mode || saved[0].production_source !== row.production_source ||
      result.fields.Studio_Photo_Wait_Status !== (patch.Studio_Photo_Wait_Status ?? fields.Studio_Photo_Wait_Status) ||
      (preparation && (result.fields.Production_Content_Type!==preparation.Production_Content_Type ||
        JSON.stringify(result.fields.Production_Target_Platforms)!==JSON.stringify(preparation.Production_Target_Platforms) ||
        (Object.hasOwn(preparation,"Verified_Library_Asset_IDs") &&
          (result.fields.Asset_Readiness!==preparation.Asset_Readiness ||
           JSON.stringify(result.fields.Verified_Library_Asset_IDs)!==JSON.stringify(preparation.Verified_Library_Asset_IDs))) ||
        result.fields.Studio_Selected_VO_Pending?.id!==preparation.Studio_Selected_VO_Pending.id ||
        result.fields.Studio_Selected_VO_Pending?.status!=="queued" ||
        result.fields.Studio_Selected_VO_Pending?.selection_revision!==preparation.Studio_Selected_VO_Pending.selection_revision ||
        JSON.stringify(result.fields.Studio_Selected_VO_Pending?.selected_ids)!==JSON.stringify(next) ||
        (preparation.Studio_Automatic_Selected_VO_Source &&
          JSON.stringify(result.fields.Studio_Automatic_Selected_VO_Source?.collected_ids)!==JSON.stringify(preparation.Studio_Automatic_Selected_VO_Source.collected_ids)))) ||
      (patch.Studio_Candidate_Manual_Selection === true &&
        (result.fields.Studio_Candidate_Manual_Selection !== true ||
         JSON.stringify(result.fields.Studio_Matched_Media_Assets) !== JSON.stringify(next))))
    throw fail(409, "Candidate media readback did not match; reload before retrying");
  return result;
}

// Public discovery state must not claim old suggestions are current when the
// authoritative Idea/Production boundary has moved. Do not alter persisted
// watch state or start/stop the Production owner's separate media workflow.
export function candidateWatchPresentation(fields={},now=Date.now()){
  const watch=candidateWatchState(fields);
  if(!watch.enabled)return watch;
  if(!candidatePhotoWatchEligible(fields)||arr(fields["Production Requests"]).length||arr(fields.Production_Request).length)
    return {...watch,enabled:false,status:"production_owned",match_ids:[]};
  const last=Date.parse(watch.last_scan_at||"");
  if((Number.isFinite(last)&&now-last>30*60000)||(watch.match_ids.length&&(!Number.isFinite(last)||last>now+60000)))return {...watch,status:"stale",match_ids:[]};
  return watch;
}

// Suggestion-only exact contextual phrases. They may retrieve original food or
// venue imagery even when a more specific location field was not classified.
// They NEVER establish geographic truth or authorize automatic admission.
const reviewWords=value=>str(value).normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const reviewSuffix=new Set(["order","tips","tip","guide","plan","map","moment","check","facts","hacks","hack","sunset","sunrise","nightscape","crawl","under","after","before","explained","how","why","best","view","views","photo","photos","mini"]);
export function candidateLocationReviewPhrases(fields={}){
  if(candidateRequiresNewMedia(fields)||fields.Asset_Sourcing_Mode==="explore")return [];
  const place=reviewWords(str(fields.Primary_Location).split(",")[0]);
  const title=reviewWords(fields.Candidate_Title).split(" ").filter(Boolean);
  const stop=title.findIndex(word=>reviewSuffix.has(word));
  const topic=(stop<0?title:title.slice(0,stop)).slice(0,5).join(" ");
  return [...new Set([place,topic].filter(p=>p.length>=7&&p.split(" ").length>=2&&p.split(" ").length<=6))].slice(0,2);
}
export function candidateLocationReviewEvidence(fields,record,phrases=candidateLocationReviewPhrases(fields)){
  if(!Array.isArray(phrases)||!phrases.length)return null;
  const a=record?.fields||{};
  if(a.Media_Class!=="Image"||a.Asset_Role!=="Raw Photo"||a.Active!==true||a.Do_Not_Use===true||
    a.Asset_Status!=="Available"||a.Classification_Status!=="Classified"||a.Raw_Source_Eligibility==="Ineligible"||
    !["owned","licensed","public domain","cleared"].includes(str(a.Rights_Status).toLowerCase())||
    !str(a["Google Drive File ID"]))return null;
  const fieldsToCheck=[a["Asset Name"],a.Location,a.Asset_Description,a.Description,a.Topic,a.Subtopic,a.Visible_Subjects].map(v=>" "+reviewWords(v)+" ");
  const phrase=phrases.find(p=>fieldsToCheck.some(v=>v.includes(" "+p+" ")));
  return phrase?{phrase}:null;
}

export function candidateWatchState(fields = {}) {
  const state = fields.Studio_Candidate_Photo_Watch;
  if (!state || typeof state !== "object" || Array.isArray(state)) return {enabled:false};
  return {
    enabled: state.enabled === true,
    started_at: state.started_at || null,
    last_scan_at: state.last_scan_at || null,
    status: state.status || "waiting",
    match_ids: ids(state.match_ids).slice(0,20),
  };
}

function candidateStorageAvailable(env) {
  return studioSupabaseConfigured(env) && studioWriteSource(env) === "supabase" &&
    studioPhase6WriteSource(env) === "supabase";
}

const candidateSelect = env => "airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,updated_at" + ideaProductionModeSelect(env);

async function writeCandidateWatchRow(env, row, next, rest, mediaPatch = {}) {
  const select = candidateSelect(env);
  if (!row.updated_at || !row.content_profile_id || !row.payload) throw fail(409, "Idea watch revision unavailable");
  const result = await rest(env,
    "idea_candidates?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id) +
    "&content_profile_id=eq." + encodeURIComponent(row.content_profile_id) +
    "&updated_at=eq." + encodeURIComponent(row.updated_at) + "&select=" + select, {
    method:"PATCH", body:{payload:{...row.payload,...mediaPatch,Studio_Candidate_Photo_Watch:next},updated_at:new Date().toISOString()},
    headers:{Prefer:"return=representation"},
  });
  if (!Array.isArray(result) || result.length !== 1 || result[0].airtable_record_id !== row.airtable_record_id ||
      result[0].content_profile_id !== row.content_profile_id || result[0].status !== row.status ||
      result[0].production_mode !== row.production_mode || result[0].production_source !== row.production_source)
    throw fail(409, "Idea watch changed before save; reload to verify");
  const record = airtableShapedIdeaFromSupabase(result[0]);
  const verified = candidateWatchState(record.fields);
  if (verified.enabled !== next.enabled || verified.status !== next.status ||
      verified.last_scan_at !== (next.last_scan_at || null) ||
      JSON.stringify(verified.match_ids || []) !== JSON.stringify(next.match_ids || []))
    throw fail(409, "Idea watch readback did not match; reload to verify");
  if (Object.hasOwn(mediaPatch,"Studio_Candidate_Auto_Assigned_Ids") &&
      (JSON.stringify(candidateMediaIds(record.fields)) !== JSON.stringify(mediaPatch.Studio_Candidate_Auto_Assigned_Ids) ||
       JSON.stringify(record.fields.Studio_Candidate_Auto_Assigned_Ids) !== JSON.stringify(mediaPatch.Studio_Candidate_Auto_Assigned_Ids) ||
       record.fields.Studio_Candidate_Manual_Selection !== true ||
       record.fields.Studio_Photo_Wait_Status !== "Not Needed" ||
       record.fields.Asset_Readiness !== (mediaPatch.Asset_Readiness ?? row.payload.Asset_Readiness) ||
       (Object.hasOwn(mediaPatch,"Verified_Library_Asset_IDs") &&
        JSON.stringify(record.fields.Verified_Library_Asset_IDs) !== JSON.stringify(mediaPatch.Verified_Library_Asset_IDs))))
    throw fail(409, "Candidate automatic assignment readback did not match");
  return record;
}

export async function setCandidateMediaWatch(env, {ideaId,profileId,enabled}, deps = {}) {
  if (!candidateStorageAvailable(env)) throw fail(503, "Candidate listening requires canonical Supabase storage");
  if (!ID.test(ideaId) || !ID.test(profileId) || typeof enabled !== "boolean")
    throw fail(400, "Exact Idea, profile and listening choice are required");
  const rest = deps.rest || supabaseRest;
  const resolveProfile = deps.resolveProfile || resolveSupabaseProfileId;
  const profileUuid = await resolveProfile(env, profileId);
  if (!profileUuid) throw fail(403, "Idea profile not available");
  const rows = await rest(env, "idea_candidates?airtable_record_id=eq." + encodeURIComponent(ideaId) +
    "&content_profile_id=eq." + encodeURIComponent(profileUuid) + "&select=" + candidateSelect(env) + "&limit=2");
  if (!Array.isArray(rows) || rows.length !== 1 || rows[0].airtable_record_id !== ideaId || rows[0].content_profile_id !== profileUuid)
    throw fail(404, "Idea not found in the authorized profile");
  const row = rows[0], record = airtableShapedIdeaFromSupabase(row);
  const current = candidateWatchState(record.fields);
  if (enabled) {
    if (!candidateMediaEligible(record.fields) || !candidatePhotoWatchEligible(record.fields))
      throw fail(409, "Photo listening is not available for this Idea or dedicated workflow");
    const requests = await (deps.openRequests || listSupabaseOpenProductionRequestRefsForIdea)(env, ideaId);
    if (!Array.isArray(requests)) throw fail(503, "Could not verify active Production requests");
    if (requests.length) throw fail(409, "This Idea already has a Production request");
  } else if (!current.enabled) {
    return record;
  }
  if (current.enabled === enabled) return record;
  return writeCandidateWatchRow(env,row,{
    enabled, started_at:enabled?new Date().toISOString():current.started_at,
    last_scan_at:null,status:enabled?"waiting":"stopped",match_ids:[],
  },rest);
}

// For explicit new-photo acquisition briefs, a shared topic or city token is
// not enough: demand the same structured locality in the classified asset.
const locality = value => str(value).split(",")[0].replace(/\([^)]*\)/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
export function candidateWatchLocationMatches(fields, asset) {
  if (!candidateRequiresNewMedia(fields)) return true;
  const place = locality(fields.Primary_Location);
  return Boolean(place && locality(asset?.fields?.Location) === place);
}

// Assignment is pre-production curation only. It does not certify checklist
// coverage, dimensions, rights evidence beyond catalog status, or readiness.
// Ordinary or held candidates remain suggestion-only; explicit selection,
// including an empty selection, always takes precedence over the listener.
export function candidateAutoAssignmentPatch(fields, matches, profileId) {
  const cap = Number(fields.Required_New_Image_Count);
  if (fields.Candidate_Status !== "Generated" || !candidateMediaEligible(fields) ||
      !candidatePhotoWatchEligible(fields) || !candidateWatchState(fields).enabled ||
      !candidateRequiresNewMedia(fields) || fields.Asset_Readiness !== "Needs new media" ||
      !Number.isInteger(cap) || cap < 1 || cap > 20) return {};
  const prior = candidateMediaIds(fields);
  const priorAuto = ids(fields.Studio_Candidate_Auto_Assigned_Ids);
  if (fields.Studio_Candidate_Manual_Selection === true ?
      !prior.length || JSON.stringify(prior) !== JSON.stringify(priorAuto) : prior.length) return {};
  if (prior.length >= cap) return {};
  const eligible = arr(matches).filter(m => {
    const a = m?.record?.fields || {};
    const excluded = blockingExclusions(a.Exclusion_Reasons).length > 0;
    return m?.confidence === "high" && ID.test(m.id || "") && m.id === m.record?.id &&
      arr(a.Content_Profile).length === 1 && a.Content_Profile[0] === profileId &&
      a.Media_Class === "Image" && a.Asset_Role === "Raw Photo" && a.Asset_Status === "Available" &&
      a.Active === true && a.Do_Not_Use === false && a.Classification_Status === "Classified" &&
      a.Raw_Source_Eligibility === "Eligible" && a.Rights_Status === "Owned" && !excluded &&
      !/__\d+x\d+__|fill-crop-v\d+/i.test(str(a["Asset Name"])) &&
      !/QA-ASSET-THIRD-PARTY-OVERLAY:\s*(?:REVIEW|Review required)/i.test(str(a.Potential_Match_Notes)) &&
      Boolean(str(a["Google Drive File ID"])) && candidateAssetIsNew(fields,m.record) &&
      candidateWatchLocationMatches(fields,m.record);
  });
  const byId = new Map(eligible.map(m => [m.id,m]));
  // Do not append if earlier selections cannot be revalidated from this scan.
  if (prior.some(id => !byId.has(id))) return {};
  const seen = new Set(prior.map(id => str(byId.get(id).record.fields["Google Drive File ID"])));
  const next = [...prior];
  for (const m of eligible) {
    if (next.length >= cap) break;
    const source = str(m.record.fields["Google Drive File ID"]);
    if (next.includes(m.id) || seen.has(source)) continue;
    seen.add(source);next.push(m.id);
  }
  if (next.length === prior.length) return {};
  return {...candidateMediaPatch(fields,next),Studio_Candidate_Auto_Assigned_Ids:next};
}

/** Bounded candidate listener. New-photo acquisition briefs can collect
 * eligible assets; ordinary/held candidates retain suggestions. No drafts,
 * jobs or production admission. A changed/stopped watch wins by row CAS. */
export async function scanCandidateMediaWatches(env,{rank,limit=1,now=Date.now(),initialIdeaId=null,initialProfileId=null,minuteCadence=false,healthy=()=>true,existingLibraryRejectReason,authorizeExistingAssignment,validateExistingAssignment}={},deps={}) {
  if (!candidateStorageAvailable(env) || !healthy()) return {scanned:0};
  const rest = deps.rest || supabaseRest;
  const resolveProfile = deps.resolveProfile || resolveSupabaseProfileId;
  const exact = initialIdeaId !== null || initialProfileId !== null;
  if (exact && (!ID.test(initialIdeaId || "") || !ID.test(initialProfileId || "")))
    throw fail(400,"Exact Idea and profile required for initial scan");
  const profileUuid = exact ? await resolveProfile(env,initialProfileId) : null;
  if (exact && !profileUuid) throw fail(403,"Idea profile not available");
  const scope = exact ? "&airtable_record_id=eq."+encodeURIComponent(initialIdeaId)+"&content_profile_id=eq."+encodeURIComponent(profileUuid) : "";
  let rows;
  try {
    rows = await rest(env,"idea_candidates?payload->Studio_Candidate_Photo_Watch->>enabled=eq.true" + scope +
      "&status=in.(Generated,Sent%20for%20Review,Tune%20Requested,On%20Hold)" +
      "&select=" + candidateSelect(env) + (exact?"&limit=2":"&order=updated_at.asc&limit=100"));
    if (!Array.isArray(rows)) throw fail(503,"Candidate listener inventory unavailable");
  } catch(error) {
    // A scheduled inventory read failed BEFORE any candidate mutation. Return
    // explicit unavailability rather than retain a false 30-minute native
    // lease. Exact interactive scans retain their existing error semantics.
    if(exact)throw error;
    return {status:"inventory_unavailable",scanned:0,errors:1};
  }
  if (exact && (rows.length > 1 || rows.some(row=>row.airtable_record_id!==initialIdeaId || row.content_profile_id!==profileUuid))) throw fail(409,"Initial scan identity could not be verified");
  const maxRank = Math.min(exact?1:CANDIDATE_WATCH_MINUTE_RANK_LIMIT,Math.max(0,Number(limit)||0));
  if (!maxRank) return {scanned:0,errors:0};
  const lastScan = row => {
    const value=Date.parse(candidateWatchState(row.payload).last_scan_at || "");
    return Number.isFinite(value)?value:-Infinity;
  };
  // A title edit, media save or unrelated timestamp must not reset queue priority.
  // Exclude non-listening and non-candidate rows before allocating scan capacity.
  const due = rows.filter(row=>{
    const watch = candidateWatchState(row.payload);
    const fields = airtableShapedIdeaFromSupabase(row).fields;
    return watch.enabled && (exact ? !watch.last_scan_at : now-lastScan(row)>=CANDIDATE_WATCH_RESCAN_MS) &&
      candidateMediaEligible(fields) && candidatePhotoWatchEligible(fields) && Boolean(row.updated_at);
  }).sort((a,b)=>lastScan(a)-lastScan(b)||String(a.airtable_record_id).localeCompare(String(b.airtable_record_id)));
  let scanned=0, errors=0, ranked=0, initialRecord=null;
  // Bound authority checks as well as expensive rankings. Locked or already
  // owned requests do not consume a rank slot.
  for(const row of due.slice(0, exact?1:maxRank*4)) {
    if(ranked>=maxRank || !healthy())break;
    const record=airtableShapedIdeaFromSupabase(row), fields=record.fields;
    if(!candidateMediaEligible(fields) || !candidatePhotoWatchEligible(fields) || !row.updated_at) continue;
    const profileId=arr(fields.Content_Profile)[0];
    if (!profileId) continue;
    try {if(await resolveProfile(env,profileId)!==row.content_profile_id)continue;}
    catch(error){if(exact)throw error;errors++;continue;}
    if(!healthy())break;
    // The production request FK is authoritative even if its reciprocal JSON
    // link has not yet been written. Never rank media for a producer's Idea.
    let requests;
    try {
      requests = await (deps.openRequests || listSupabaseOpenProductionRequestRefsForIdea)(env,row.airtable_record_id);
    } catch {errors++;continue;}
    if (!Array.isArray(requests)) {errors++;continue;}
    if (requests.length) continue;
    const current=candidateWatchState(fields);
    let matchIds=[],status="waiting",mediaPatch={};
    try {
      if (!healthy()) break;
      ranked++;
      const matches=await rank(record);
      matchIds=[...new Set(arr(matches).filter(m=>m?.confidence==="high" &&
        arr(m.record?.fields?.Content_Profile)[0]===profileId &&
        (!candidateRequiresNewMedia(fields) || m.record?.fields?.Media_Class==="Image") &&
        candidateAssetIsNew(fields,m.record) && candidateWatchLocationMatches(fields,m.record)).map(m=>m.id).filter(id=>ID.test(id)))].slice(0,20);
      if(matchIds.length) status="matches";
      mediaPatch=candidateAutoAssignmentPatch(fields,matches,profileId);
      // The existing candidate watcher owns selection; the normal governed
      // ready-production path remains the sole producer. Never infer rights
      // or override the acquisition contract or explicit owner's selection.
      if(!Object.keys(mediaPatch).length&&!candidateRequiresNewMedia(fields)&&typeof authorizeExistingAssignment==='function'){
        const selectionPolicy=fields.Production_Content_Type==='Vertical Short Video'?existingLibraryNarratedSelection:existingLibraryNativeSelection;
        const chosen=selectionPolicy(fields,matches,profileId,{rejectReason:existingLibraryRejectReason,now});
        if(chosen&&healthy()&&typeof validateExistingAssignment==='function'){
          const proposed={...candidateMediaPatch(fields,chosen),...verifiedExistingPhotoAttributes(chosen),Studio_Candidate_Auto_Assigned_Ids:chosen};
          if(validateExistingAssignment({...fields,...proposed})&&await authorizeExistingAssignment(profileId)){
            const arming=canonicalArmingReceipt(record,{source:"library_selection_ready",ids:chosen});
            if(arming)proposed.Studio_Idea_Arming_Receipt=arming;
            mediaPatch=proposed;
          }
        }
      }
    } catch {status="error";errors++;}
    try {
      if (!healthy()) break;
      if (Object.keys(mediaPatch).length) {
        const freshRequests=await (deps.openRequests || listSupabaseOpenProductionRequestRefsForIdea)(env,row.airtable_record_id);
        if (!Array.isArray(freshRequests) || freshRequests.length || !healthy()) continue;
      }
      const saved=await writeCandidateWatchRow(env,row,{...current,last_scan_at:new Date(now).toISOString(),status,match_ids:matchIds},rest,mediaPatch);
      if (mediaPatch.Studio_Idea_Arming_Receipt &&
          saved?.fields?.Studio_Idea_Arming_Receipt?.selection_revision===mediaPatch.Studio_Idea_Arming_Receipt.selection_revision)
        emitIdeaAdmissionEvent(env,"arming",saved);
      if (exact) initialRecord=saved;
      scanned++;
    } catch {errors++;} // stale/ambiguous write: never retry the mutation
  }
  return exact ? {scanned,errors,record:initialRecord} : {scanned,errors};
}

/** Suggestion-only discovery uses the existing minute trigger after the
 * verified outage-resume watermark. Never re-enable the broad legacy publisher.
 * During an active outage retain the original restricted asset lane. */
export function shouldRunCandidateMediaWatchCron({cron,minute,guarded,maintenance,paused,source,phase6,configured,circuitOpen,disabled,outageActive=true}={}) {
  if (paused || circuitOpen || disabled || !configured || source!=="supabase" || phase6!=="supabase") return false;
  if (!Number.isInteger(minute) || minute<0 || minute>59) return false;
  if (outageActive===false) return cron==="* * * * *" && typeof guarded==="boolean";
  if (cron!=="*/5 * * * *" || minute%5!==0) return false;
  return guarded===true ? maintenance==="assets" : guarded===false;
}

// Resolve actual selected IDs from the canonical catalog in one batched read.
 // Missing or mismatched profile/type metadata remains unknown; never infer a
 // photo from an association alone or consult transient suggestions.
export async function enrichIdeaAssignedMediaKinds(env, ideas, {list = listSupabaseAssetLibraryRecords, rest = supabaseRest} = {}) {
  const selected = [...new Set(ideas.flatMap(idea => ids(idea.library_asset_ids)))];
  let records = [];
  if (selected.length) {
    try {
      const result = await list(env, {ids:selected});
      records = Array.isArray(result?.records) ? result.records : [];
    } catch { /* selection remains intact; counts are explicitly unverified */ }
  }
  const catalog = new Map(records.map(record => [record.id,record.fields || {}]));
  const enriched = ideas.map(idea => {
    const kinds = {};
    const profiles = arr(idea.content_profile_links);
    for (const id of ids(idea.library_asset_ids)) {
      const a = catalog.get(id);
      if (!a || profiles.length !== 1 || arr(a.Content_Profile).length !== 1 || a.Content_Profile[0] !== profiles[0]) continue;
      const type = str(a.Media_Class).toLowerCase(), mime = str(a.MIME_Type).toLowerCase();
      if (type === "video" || mime.startsWith("video/")) kinds[id] = "clip";
      else if (type === "image") kinds[id] = "photo";
      else if (type === "graphic") kinds[id] = "other";
    }
    return {...idea,library_asset_kinds:kinds};
  });
  return enrichVerifiedLibraryMedia(env,enriched,rest);
}

// Display-only evidence from canonical Production Requests. A selected
// library count alone does not prove that a production plan was completed.
export async function enrichVerifiedLibraryMedia(env, ideas, rest = supabaseRest) {
  const eligible = ideas.filter(idea =>
    idea.production_source === "idea" && idea.production_mode === "automatic" &&
    idea.content_type === "Vertical Short Video" &&
    idea.include_voiceover === "Yes" &&
    !idea.candidate_media_requires_new && idea.photo_wait_status !== "Waiting" &&
    /^origin=autonomous\r?$/m.test(String(idea.production_notes || "")) &&
    /^rec[A-Za-z0-9]{14}$/.test(String(idea.production_request_id || "")) &&
    ids(idea.production_request_links).length === 1 &&
    ids(idea.production_request_links)[0] === idea.production_request_id &&
    ids(idea.library_asset_ids).length > 0 &&
    ids(idea.library_asset_ids).every(id => idea.library_asset_kinds?.[id] === "photo"));
  const requested = [...new Set(eligible.map(i => i.production_request_id))];
  const byRequest = new Map();
  for (let start=0;start<requested.length;start+=40) {
    const chunk=requested.slice(start,start+40);
    try {
      const rows=await rest(env,"production_requests?airtable_record_id=in.("+chunk.map(encodeURIComponent).join(",")+
        ")&select=airtable_record_id,request_status,master_asset_status,output_plan_status,master_assets,output_plan,idea_candidates(airtable_record_id)&limit=40");
      if (!Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!chunk.includes(row?.airtable_record_id)) continue;
        if (byRequest.has(row.airtable_record_id)) byRequest.set(row.airtable_record_id,null);
        else byRequest.set(row.airtable_record_id,row);
      }
    } catch { /* No verified receipt; never manufacture readiness. */ }
  }
  const allowed=new Set(eligible);
  return ideas.map(idea => {
    const row=allowed.has(idea)?byRequest.get(idea.production_request_id):null;
    const selected=ids(idea.library_asset_ids);
    const assets=arr(row?.master_assets);
    const plan=row?.output_plan;
    const masterIds=assets.map(a=>a?.media_asset_record_id);
    const ready=Boolean(row && row.idea_candidates?.airtable_record_id===idea.id &&
      ["Draft","Ready","Submitted","Promoted"].includes(row.request_status) &&
      row.master_asset_status==="Ready" && row.output_plan_status==="Ready" &&
      plan?.production_request_record_id===row.airtable_record_id &&
      ["single-photo","multiple-photos"].includes(plan?.photo_count_kind) &&
      plan.source_asset_count===selected.length && arr(plan.items).length>0 &&
      assets.length===selected.length && new Set(masterIds).size===selected.length &&
      assets.every(a=>a?.media_kind==="photo" && selected.includes(a.media_asset_record_id)));
    return {...idea,library_media_receipt:ready?{request_id:row.airtable_record_id,asset_ids:selected}:null};
  });
}
