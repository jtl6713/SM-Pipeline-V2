import { studioSupabaseConfigured, studioWriteSource, studioPhase6WriteSource, supabaseRest, resolveSupabaseProfileId, airtableShapedIdeaFromSupabase, listSupabaseOpenProductionRequestsForIdea } from "./supabase-pipeline-reads.mjs";
import { ideaProductionModeSelect } from "./production-mode-capture.mjs";
import { candidatePhotoWatchEligible } from "./candidate-photo-watch-default.mjs";
import { mergeIdeaProductionNotes, parseIdeaNotedMediaIds } from "./idea-photo-wait.mjs";

const ID = /^rec[A-Za-z0-9]+$/;
const EDITABLE = new Set(["Generated", "Sent for Review", "Tune Requested", "On Hold"]);
const fail = (status, message) => Object.assign(new Error(message), {status});
const arr = value => Array.isArray(value) ? value : [];
const str = value => String(value ?? "").trim();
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

export function candidateUploadEligible(fields, asset, profileId) {
  const a=asset?.fields || {};
  const intake=Date.parse(a.Intake_Date || "");
  const created=Date.parse(fields.Create_Date || "");
  const exclusions=arr(a.Exclusion_Reasons).length || (!Array.isArray(a.Exclusion_Reasons) && str(a.Exclusion_Reasons));
  return Boolean(asset?.id && arr(a.Content_Profile).length===1 && arr(a.Content_Profile)[0]===profileId && a.Media_Class==="Image" && str(a["Google Drive File ID"]) && a.Active!==false && !a.Do_Not_Use && a.Rights_Status==="Owned" && a.Asset_Status==="Available" && a.Raw_Source_Eligibility!=="Ineligible" && !exclusions && !/__\\d+x\\d+__|fill-crop-v\\d+/i.test(str(a["Asset Name"])) && /^LIB-[A-Za-z0-9]+$/.test(str(a.Studio_Transfer_ID)) && a.Intake_Status==="Created" && Number.isFinite(intake) && Number.isFinite(created) && intake>created);
}

export function validateCandidateSelection(value) {
  if (!Array.isArray(value) || value.length > 50 || value.some(id => typeof id !== "string" || !ID.test(id)))
    throw fail(400, "Select up to 50 valid media assets");
  return [...new Set(value)];
}

export function candidateMediaPatch(fields, selected, {uploaded = false} = {}) {
  if (!candidateMediaEligible(fields)) throw fail(409, "This Idea is locked or belongs to a dedicated workflow");
  const next = uploaded ? [...new Set([...candidateMediaIds(fields), ...selected])] : selected;
  if (next.length > 50) throw fail(400, "Candidate media is limited to 50 assets");
  const matched = ids(fields.Studio_Matched_Media_Assets);
  if (!uploaded && matched.some(id => !next.includes(id)))
    throw fail(409, "An existing matched asset belongs to the photo workflow; remove it there before saving this selection");
  const patch = {Production_Config_Notes: mergeIdeaProductionNotes(fields.Production_Config_Notes, undefined, next)};
  if (uploaded) patch.Studio_Candidate_Upload_Ids = [...new Set([...ids(fields.Studio_Candidate_Upload_Ids), ...selected])];
  return patch;
}

/**
 * Supabase-only candidate mutation. Compare-and-set the exact canonical row
 * revision; never create a row or change typed mode, status, photo-wait,
 * request links, content, leases, jobs, approvals or publication.
 */
export async function commitCandidateMedia(env, {ideaId, profileId, selected, expectedIds, uploaded = false, validateAsset}, deps = {}) {
  const rest = deps.rest || supabaseRest;
  const resolveProfile = deps.resolveProfile || resolveSupabaseProfileId;
  const openRequests = deps.openRequests || listSupabaseOpenProductionRequestsForIdea;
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
  if (!row.updated_at || !row.payload || typeof row.payload !== "object" || Array.isArray(row.payload))
    throw fail(409, "Idea revision is unavailable; reload before editing");
  const record = airtableShapedIdeaFromSupabase(row);
  const fields = record.fields;
  if (!candidateMediaEligible(fields)) throw fail(409, "This Idea is locked or belongs to a dedicated workflow");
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
  for (const id of selectedIds) {
    if (current.includes(id)) continue; // retained association, idempotent receipt, not newly attached
    await validateAsset(id, fields, profileId, uploaded);
  }
  const patch = candidateMediaPatch(fields, selectedIds, {uploaded});
  const payload = {...row.payload, ...patch};
  const next = candidateMediaIds({...fields, ...patch});
  if (JSON.stringify(row.payload) === JSON.stringify(payload)) return record;
  const saved = await rest(env, scope + "&updated_at=eq." + encodeURIComponent(row.updated_at) + "&select=" + select, {
    method: "PATCH", body: {payload, updated_at: new Date().toISOString()}, headers: {Prefer: "return=representation"},
  });
  if (!Array.isArray(saved) || saved.length !== 1 || saved[0].airtable_record_id !== ideaId || saved[0].content_profile_id !== profileUuid)
    throw fail(409, "Idea changed before the save was confirmed; reload before retrying");
  const result = airtableShapedIdeaFromSupabase(saved[0]);
  const actual = candidateMediaIds(result.fields);
  if (actual.length !== next.length || next.some(id => !actual.includes(id)) ||
      saved[0].status !== row.status || saved[0].production_mode !== row.production_mode || saved[0].production_source !== row.production_source ||
      result.fields.Studio_Photo_Wait_Status !== fields.Studio_Photo_Wait_Status)
    throw fail(409, "Candidate media readback did not match; reload before retrying");
  return result;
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

async function writeCandidateWatchRow(env, row, next, rest) {
  const select = candidateSelect(env);
  if (!row.updated_at || !row.content_profile_id || !row.payload) throw fail(409, "Idea watch revision unavailable");
  const result = await rest(env,
    "idea_candidates?airtable_record_id=eq." + encodeURIComponent(row.airtable_record_id) +
    "&content_profile_id=eq." + encodeURIComponent(row.content_profile_id) +
    "&updated_at=eq." + encodeURIComponent(row.updated_at) + "&select=" + select, {
    method:"PATCH", body:{payload:{...row.payload,Studio_Candidate_Photo_Watch:next},updated_at:new Date().toISOString()},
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
    const requests = await (deps.openRequests || listSupabaseOpenProductionRequestsForIdea)(env, ideaId);
    if (!Array.isArray(requests)) throw fail(503, "Could not verify active Production requests");
    if (requests.length) throw fail(409, "This Idea already has a Production request");
  } else if (!current.enabled) {
    return record;
  }
  let saved = record;
  if (current.enabled !== enabled) {
    saved = await writeCandidateWatchRow(env,row,{
      enabled, started_at:enabled?new Date().toISOString():current.started_at,
      last_scan_at:null,status:enabled?"waiting":"stopped",match_ids:[],
    },rest);
  }
  // The exact Idea is searched on activation, not whichever row is next in the cron.
  if (enabled && !candidateWatchState(saved.fields).last_scan_at && typeof deps.rank === "function") {
    const fresh = await rest(env, "idea_candidates?airtable_record_id=eq." + encodeURIComponent(ideaId) +
      "&content_profile_id=eq." + encodeURIComponent(profileUuid) + "&select=" + candidateSelect(env) + "&limit=2");
    if (!Array.isArray(fresh) || fresh.length !== 1 || fresh[0].airtable_record_id !== ideaId ||
        fresh[0].content_profile_id !== profileUuid) throw fail(409,"Idea watch activation could not be verified");
    const outcome = await scanCandidateWatchRow(env,fresh[0],{rank:deps.rank,now:Date.now()},deps);
    if (outcome.record) return outcome.record;
  }
  return saved;
}

// Every minute, not one Idea per five-minute tick. Bounded parallelism
// prevents a slow profile or large inventory from monopolizing the scanner.
export const CANDIDATE_WATCH_INTERVAL_MS = 60_000;
export const CANDIDATE_WATCH_BATCH_LIMIT = 64;
export const CANDIDATE_WATCH_CONCURRENCY = 6;

async function scanCandidateWatchRow(env,row,{rank,now},deps={}) {
  const rest = deps.rest || supabaseRest;
  const resolveProfile = deps.resolveProfile || resolveSupabaseProfileId;
  const record=airtableShapedIdeaFromSupabase(row), fields=record.fields;
  const current=candidateWatchState(fields);
  if(!current.enabled || !candidateMediaEligible(fields) || !candidatePhotoWatchEligible(fields) || !row.updated_at)
    return {scanned:0,errors:0};
  const profileId=arr(fields.Content_Profile)[0];
  try {
    if (!profileId || await resolveProfile(env,profileId)!==row.content_profile_id) return {scanned:0,errors:0};
    const requests=await (deps.openRequests || listSupabaseOpenProductionRequestsForIdea)(env,row.airtable_record_id);
    if (!Array.isArray(requests)) return {scanned:0,errors:1};
    if (requests.length) return {scanned:0,errors:0};
  } catch {return {scanned:0,errors:1};}
  let matchIds=[],status="waiting",errors=0;
  try {
    const matches=await rank(record);
    matchIds=[...new Set(arr(matches).filter(m=>m?.confidence==="high" &&
      arr(m.record?.fields?.Content_Profile)[0]===profileId &&
      candidateAssetIsNew(fields,m.record)).map(m=>m.id).filter(id=>ID.test(id)))].slice(0,20);
    if(matchIds.length) status="matches";
  } catch {status="error";errors++;}
  try {
    const saved=await writeCandidateWatchRow(env,row,{...current,last_scan_at:new Date(now).toISOString(),status,match_ids:matchIds},rest);
    return {scanned:1,errors,record:saved};
  } catch {return {scanned:0,errors:errors+1};} // a stop/edit wins via CAS
}

/** Candidate-only discovery: no selection, drafts, production or publishing. */
export async function scanCandidateMediaWatches(env,{rank,limit=CANDIDATE_WATCH_BATCH_LIMIT,now=Date.now()}={},deps={}) {
  if (!candidateStorageAvailable(env)) return {scanned:0};
  const rest = deps.rest || supabaseRest;
  const rows = await rest(env,"idea_candidates?payload->Studio_Candidate_Photo_Watch->>enabled=eq.true" +
    "&status=in.(Generated,Sent%20for%20Review,Tune%20Requested,On%20Hold)" +
    "&select=" + candidateSelect(env) + "&order=updated_at.asc&limit=1000");
  if (!Array.isArray(rows)) throw fail(503,"Candidate listener inventory unavailable");
  const last = row => Date.parse(candidateWatchState(row.payload).last_scan_at || "") || 0;
  const due = rows.filter(row=>{
    const watch = candidateWatchState(row.payload);
    const fields=airtableShapedIdeaFromSupabase(row).fields;
    return watch.enabled && candidateMediaEligible(fields) && candidatePhotoWatchEligible(fields) &&
      (!last(row) || now-last(row)>=CANDIDATE_WATCH_INTERVAL_MS);
  }).sort((a,b)=>last(a)-last(b) || String(a.airtable_record_id).localeCompare(String(b.airtable_record_id)))
    .slice(0,Math.min(CANDIDATE_WATCH_BATCH_LIMIT,Math.max(0,Number(limit)||0)));
  let scanned=0,errors=0;
  for(let i=0;i<due.length;i+=CANDIDATE_WATCH_CONCURRENCY) {
    const outcomes=await Promise.all(due.slice(i,i+CANDIDATE_WATCH_CONCURRENCY)
      .map(row=>scanCandidateWatchRow(env,row,{rank,now},deps)));
    for(const o of outcomes){scanned+=o.scanned;errors+=o.errors;}
  }
  return {scanned,errors,due:due.length};
}

/** Use the independent minute trigger even during guarded normal-capacity
 * operation, preserving outage, pause, canonical-store and circuit gates. */
export function shouldRunCandidateMediaWatchCron({cron,minute,guarded,paused,source,phase6,configured,circuitOpen,disabled}={}) {
  if (paused || circuitOpen || disabled || !configured || source!=="supabase" || phase6!=="supabase") return false;
  if (cron!=="* * * * *" || !Number.isInteger(minute) || minute<0 || minute>59) return false;
  return guarded===true || guarded===false;
}
