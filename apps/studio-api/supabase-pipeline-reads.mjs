import { USABLE_PHOTO_RIGHTS } from "./web-photo-search.mjs";
import { HISTORICAL_RETIREMENT_PROOF,historicalCurrentProof } from './recovery-historical-exception-retirement.mjs';
import { FACTORY_TERMINAL_RETIREMENT, verifyFactoryTerminalRetirement } from "./factory-terminal-retirement-exits.mjs";
import { FROZEN_OBSERVATION_MAX_ROWS } from "./exception-observation-limits.mjs";
import { scanDashboardOutputs, makeDashboardRowCache } from "./home-dashboard-delta-scan.mjs";
import { readExactRowsReusingBags } from "./exact-row-bag-reuse-5098.mjs";
import {recordSupabaseEgressSample,withSupabaseEgressLane} from "./supabase-egress-sample.mjs";
import {FACTORY_2593_IDS,factory2593InspectionSourceRow} from "./factory-creative-qa-2593.mjs";
import {historicalTikTokCatchupIds} from "./historical-backlog-mae.mjs";
import { newCandidatePhotoWatch } from "./candidate-photo-watch-default.mjs";
import { assertCandidateSelectionWrite } from "./idea-photo-wait.mjs";
/**
 * Phase 3–4: Studio list reads from Supabase.
 * Airtable remains write SoR. Default source is airtable until
 * STUDIO_READ_SOURCE=supabase and SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are set.
 *
 * Phase 3 routes:
 * - GET /api/outputs (full Pipeline list + mode=review)
 * - GET /api/outputs?mode=latest
 * - GET /api/outputs/schedule-grid
 *
 * Phase 4 routes:
 * - GET /api/content
 * - GET /api/profiles/overview
 * - GET /api/factory/desk (via operations-queue + idea candidates)
 * - GET /api/operations/queue (same output/request pack as Factory)
 *
 * Phase 5 write-through (Airtable remains write SoR):
 * - After a successful Airtable PATCH/POST on Platform Outputs or Content Items,
 *   upsert the returned row into Supabase.
 * - studio_side_effect_outbox inserts are best-effort and no-op when the table
 *   is not created yet. Make and pipeline-runner still read Airtable.
 *
 * Sync: heavy cron Airtable→Supabase upsert (studioSyncSupabasePipelineReads)
 * and POST/GET /api/ops/supabase/sync.
 *
 * Extra Airtable list fields ride in jsonb bags (no schema migrate required):
 * - platform_outputs.error_messages → lean OUTPUT_LIST_FIELDS projection
 * - content_items.extras → Content list fields
 * - idea_candidates.payload → overview / Factory idea fields
 * - production_requests.publish_status → request link bag for Factory
 */

import { IDEA_TITLE_FLAG_DAYS, IDEA_TITLE_UNIQUENESS_DAYS, studioIdeaTitleYearFormula } from "./idea-title-uniqueness.mjs";
import { ideaProductionModeSelect, splitIdeaProductionCapture, projectIdeaProductionMode } from "./production-mode-capture.mjs";
import { vibeIdeaIntakeMatches } from "./vibe-idea-idempotency.mjs";
import { assertManualListSchemaReady, productionModeRoutingEnabled, manualProductionListQuery, manualProductionRowVerified } from "./manual-production-list.mjs";
import {
  protectedMediaReworkSourceRow,
  protectedMediaReworkShapedRecord,
} from "./factory-protected-media-rework.mjs";
import {
  metaReviewRecoverySourceRow,
  metaReviewRecoveryShapedRecord,
} from "./meta-review-recovery-attention.mjs";

export const STUDIO_SUPABASE_PIPELINE_READ_ROUTES = Object.freeze([
  "GET /api/outputs",
  "GET /api/outputs?mode=latest",
  "GET /api/outputs?mode=review",
  "GET /api/outputs/schedule-grid",
]);

export const STUDIO_SUPABASE_PHASE4_READ_ROUTES = Object.freeze([
  "GET /api/content",
  "GET /api/profiles/overview",
  "GET /api/factory/desk",
  "GET /api/operations/queue",
]);

/** Library music list — GET /api/music only. Independent of Pipeline/Content/Home. */
export const STUDIO_SUPABASE_MUSIC_READ_ROUTES = Object.freeze([
  "/api/music",
]);

/** Asset Manager library list — GET /api/library only (not published). */
export const STUDIO_SUPABASE_ASSETS_READ_ROUTES = Object.freeze([
  "/api/library",
]);

export const STUDIO_SUPABASE_READ_ROUTES = Object.freeze([
  ...STUDIO_SUPABASE_PIPELINE_READ_ROUTES,
  ...STUDIO_SUPABASE_PHASE4_READ_ROUTES,
  ...STUDIO_SUPABASE_MUSIC_READ_ROUTES,
  ...STUDIO_SUPABASE_ASSETS_READ_ROUTES,
]);

/** Large / unused-on-list Airtable columns — never pack into jsonb projection. */
export const SUPABASE_OUTPUT_LIST_EXCLUDE = Object.freeze([
  "Selected_Assets_JSON",
  "Creative_Render_Manifest_JSON",
  "Render_Clip_List_JSON",
  "Remotion_Props_JSON",
  "Platform_Publish_Response_JSON",
  "Insights_Platform_Metrics_JSON",
]);

const OUTPUT_JSON_COLUMNS = Object.freeze({
  Selected_Assets_JSON: "selected_assets",
  Creative_Render_Manifest_JSON: "creative_render_manifest",
  Render_Clip_List_JSON: "render_clip_list",
  Remotion_Props_JSON: "remotion_props",
  Platform_Publish_Response_JSON: "platform_publish_response",
  Insights_Platform_Metrics_JSON: "insights_metrics",
});

export const RUNNER_RECORD_PROJECTION = "v1";

export const CONTENT_LIST_SYNC_FIELDS = Object.freeze([
  "Content_ID",
  "Content_Title",
  "Content_Status",
  "Content_Profile",
  "Content_Type",
  "Primary_Location",
  "Neighborhood_or_Area",
  "Voiceover_Status",
  "Thumbnail_URL",
  "Created_At",
  "Asset_Match_Status",
  "Script_Status",
  "Thumbnail_Status",
  "Render_Status",
  "Review_Status",
  "Carousel_Review_Status",
  // C1 - Ready for Carousel Planning view densify.
  "Do_Not_Produce",
  "Carousel_Image_Mode",
  "Carousel_Slide_Count",
  "Carousel_Target_Platforms",
  "Carousel Slides",
  "Content_Duration",
  "Content_Themes",
  "Include_Voiceover",
  "Include_Background_Music",
  "Include_Thumbnail",
  "Video_Clip_Count",
  "Music_URL",
  "Voiceover_URL",
  "Platform Outputs",
  "Production Requests",
  "Production_Request",
  "Brand_Name",
  "Market_Name",
]);

export const IDEA_LIST_SYNC_FIELDS = Object.freeze([
  "Candidate_ID",
  "Candidate_Title",
  "Idea_Summary",
  "Candidate_Status",
  "Content_Profile",
  "Content Items",
  "Promoted_Content_Record_ID",
  "Create_Date",
  "Studio_Photo_Wait_Status",
  "Production_Notes",
  "Production_Config_Notes",
]);

export const PRODUCTION_REQUEST_SYNC_FIELDS = Object.freeze([
  "Production_Request_ID",
  "Request_Status",
  "Production_Notes",
  "Studio_Production_Job_JSON",
  "Studio_Variant_Status",
  "Studio_Output_Plan_Status",
  "Master_Content_Type",
  "Target_Platforms",
  "Requested_Title",
  "Idea_Candidate",
  "Promoted_Content_Item",
  "Created_At",
  "Updated_At",
  "Test_Run_ID",
]);

/** Phase 6 half-hour media backfill — scalar metadata only; Drive stays DAM. */
export const MEDIA_ASSET_SYNC_FIELDS = Object.freeze([
  "Asset Name",
  "Media_Class",
  "Asset_Role",
  "Asset_Status",
  "Active",
  "Do_Not_Use",
  "Studio_Favorite",
  "Google Drive File ID",
  "Google Drive URL",
  "MIME_Type",
  "File_Extension",
  "File_Size_Bytes",
  "Added_At",
  // Library extras densified into media_assets.metadata (no DDL).
  "Rights_Status",
  "Asset_Description",
  "Studio_Transfer_ID",
  // Asset Manager list densify (profile / classification / search).
  "Content_Profile",
  "Classification_Status",
  "Manual_Classification_JSON",
  "Manual_Classification_Audit",
  "Search_Keywords",
  "AI_Tags",
  "Location",
  "Topic",
  "Subtopic",
  "Shot_Type",
  "Time_Of_Day",
  "Weather",
  "Visible_Subjects",
  "Duration_Seconds",
  "Intake_Date",
]);

/** Phase 6 half-hour queue backfill — status + Drive id payload; no file bytes. */
export const TRANSFER_QUEUE_SYNC_FIELDS = Object.freeze([
  "Transfer_ID",
  "Transfer_Status",
  "Error_Message",
  "Preview_Error",
  "Production_Request_Record_ID",
  "Asset_Kind",
  "Source_Asset_ID",
  "Source_Name",
  "Source_R2_Key",
  "Source_URL",
  "Source_Drive_File_ID",
  "Source_Media_Asset",
  "Generated_Media_Asset",
  "Aspect_Ratio",
  "Preview_Status",
  "Test_Run_ID",
  "Target_Production_Request_Outputs",
]);

export const PHASE6_TRANSFER_QUEUE_TABLE_ID = "tblBZLXPd1p2NRWRK";

export function studioSupabaseConfigured(env) {
  return Boolean(String(env?.SUPABASE_URL || "").trim() && String(env?.SUPABASE_SERVICE_ROLE_KEY || "").trim());
}

/**
 * Single-authority storage mode. Airtable source flags are ignored, including
 * any stale deployment secrets. Missing Supabase credentials are unavailable,
 * never a reason to request the archived Airtable database.
 */
function studioOnlySupabaseSource(env) {
  return studioSupabaseConfigured(env) ? "supabase" : "unavailable";
}

export function studioReadSource(env) { return studioOnlySupabaseSource(env); }
export function studioPipelineReadSource(env) { return studioOnlySupabaseSource(env); }
export function studioContentReadSource(env) { return studioOnlySupabaseSource(env); }
export function studioFactoryOpsReadSource(env) { return studioOnlySupabaseSource(env); }
export function studioHomeReadSource(env) { return studioOnlySupabaseSource(env); }
export function studioMusicReadSource(env) { return studioOnlySupabaseSource(env); }
export function studioAssetsReadSource(env) { return studioOnlySupabaseSource(env); }
export function studioAuthReadSource(env) { return studioOnlySupabaseSource(env); }
export function studioWriteSource(env) { return studioOnlySupabaseSource(env); }

export function studioPhase5WritesMode(env) {
  return studioWriteSource(env) === "supabase"
    ? "supabase_sor_airtable_archived"
    : "supabase_unavailable";
}

export function studioLegacyExportEnabled(env, tableId) {
  if (studioWriteSource(env) !== "supabase") return false;
  const table = String(tableId || "");
  // Cloudflare deployments may omit legacy Airtable table-ID bindings after
  // Supabase becomes the authority. The stable table IDs and logical names
  // must still be routed to Supabase; otherwise POST falls through to a fake
  // local echo and silently loses Content Items / Platform Outputs.
  return Boolean(
    (env?.AIRTABLE_OUTPUT_TABLE_ID && table === env.AIRTABLE_OUTPUT_TABLE_ID)
    || (env?.AIRTABLE_CONTENT_TABLE_ID && table === env.AIRTABLE_CONTENT_TABLE_ID)
    || table === PLATFORM_OUTPUTS_TABLE_ID
    || table === CONTENT_ITEMS_TABLE_ID
    || table === "Platform Outputs"
    || table === "Content Items",
  );
}

/** Phase 6 uses the same Supabase-only authority as other Studio writes. */
export function studioPhase6WriteSource(env) {
  return studioOnlySupabaseSource(env);
}

export function studioPhase6WritesMode(env) {
  return studioPhase6WriteSource(env) === "supabase"
    ? "supabase_sor_airtable_archived"
    : "supabase_unavailable";
}

export const MEDIA_ASSETS_TABLE_ID = "tblSITCujCsJTNcDe";

export function phase6TableKind(env, tableId) {
  const table = String(tableId || "");
  const requestTable = String(env?.AIRTABLE_PRODUCTION_REQUEST_TABLE_ID || "");
  const mediaTable = String(env?.AIRTABLE_MEDIA_TABLE_ID || MEDIA_ASSETS_TABLE_ID);
  if (table === "Production Requests" || (requestTable && table === requestTable)) return "request";
  if (table === "Media Assets" || table === MEDIA_ASSETS_TABLE_ID || (mediaTable && table === mediaTable)) {
    return "media";
  }
  if (table === "Studio Media Transfer Queue" || table === "tblBZLXPd1p2NRWRK") return "queue";
  return "";
}

export function studioPhase6LegacyExportEnabled(env, tableId) {
  return studioPhase6WriteSource(env) === "supabase" && Boolean(phase6TableKind(env, tableId));
}

export function parseAirtableMutationRecords(pathOrParams, rawBody) {
  let parsed = rawBody;
  if (typeof rawBody === "string") {
    try { parsed = JSON.parse(rawBody); } catch { return []; }
  }
  if (!parsed || typeof parsed !== "object") return [];
  if (Array.isArray(parsed.records)) {
    return parsed.records.filter((row) => row?.id && row?.fields && typeof row.fields === "object");
  }
  if (parsed.fields && typeof parsed.fields === "object") {
    const id = String(pathOrParams || "").replace(/^\//, "").split("?")[0].trim();
    if (id.startsWith("rec")) return [{ id, fields: parsed.fields }];
  }
  return [];
}

export function parseAirtableCreateFields(rawBody) {
  let parsed = rawBody;
  if (typeof rawBody === "string") {
    try { parsed = JSON.parse(rawBody); } catch { return []; }
  }
  if (!parsed || typeof parsed !== "object") return [];
  if (Array.isArray(parsed.records)) {
    return parsed.records
      .filter((row) => row?.fields && typeof row.fields === "object" && !row.id)
      .map((row) => row.fields);
  }
  if (parsed.fields && typeof parsed.fields === "object" && !parsed.id) return [parsed.fields];
  return [];
}

export function mintAirtableRecordId() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  let id = "rec";
  for (const byte of bytes) id += alphabet[byte % alphabet.length];
  return id;
}

export async function releaseMintedAirtableIds(env, tableId, ids) {
  const clean = (Array.isArray(ids) ? ids : [])
    .map((id) => String(id || ""))
    .filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id));
  if (!clean.length || !studioSupabaseConfigured(env)) return { skipped: true, reason: "empty" };
  const table = String(tableId || "");
  const phase6Kind = phase6TableKind(env, tableId);
  const supabaseTable = env?.AIRTABLE_OUTPUT_TABLE_ID && table === env.AIRTABLE_OUTPUT_TABLE_ID
    ? "platform_outputs"
    : env?.AIRTABLE_CONTENT_TABLE_ID && table === env.AIRTABLE_CONTENT_TABLE_ID
      ? "content_items"
      : phase6Kind === "request"
        ? "production_requests"
        : phase6Kind === "media"
          ? "media_assets"
          : phase6Kind === "queue"
            ? "studio_media_transfer_queue"
            : "";
  if (!supabaseTable) return { skipped: true, reason: "table" };
  await supabaseRest(env, `${supabaseTable}?airtable_record_id=in.(${clean.map(encodeURIComponent).join(",")})`, {
    method: "DELETE",
  });
  return { ok: true, count: clean.length };
}


/**
 * Phase 6 Media Asset creates first reserve a provisional Supabase record ID,
 * then Airtable returns the canonical ID. Re-key the *same* media_assets row
 * before upserting the authoritative response. A second INSERT cannot work:
 * media_assets_drive_file_uidx uniquely owns the Drive file already.
 *
 * Fail closed if any immutable identity (Drive file, transfer ID, profile,
 * asset name) differs. Never delete provisional media before adoption.
 */
export async function adoptMintedPhase6MediaIds(env, tableId, provisional, canonical) {
  if (phase6TableKind(env, tableId) !== "media") return { skipped: true, reason: "not_media" };
  const minted = Array.isArray(provisional) ? provisional : [];
  const saved = Array.isArray(canonical) ? canonical : [];
  if (!minted.length || minted.length !== saved.length) return { ok: false, reason: "record_count_mismatch" };
  let adopted = 0, already = 0;
  for (let index = 0; index < minted.length; index++) {
    const from = minted[index], to = saved[index];
    const source = from?.fields || {}, target = to?.fields || {};
    const drive = String(source["Google Drive File ID"] || "").trim();
    const transfer = String(source.Studio_Transfer_ID || "").trim();
    const profile = firstLink(source.Content_Profile);
    const name = String(source["Asset Name"] || "").trim();
    if (!/^rec[A-Za-z0-9]{14}$/.test(String(from?.id || ""))
      || !/^rec[A-Za-z0-9]{14}$/.test(String(to?.id || ""))
      || from.id === to.id || !drive || !transfer || !profile || !name
      || drive !== String(target["Google Drive File ID"] || "").trim()
      || transfer !== String(target.Studio_Transfer_ID || "").trim()
      || profile !== firstLink(target.Content_Profile)
      || name !== String(target["Asset Name"] || "").trim()) {
      return { ok: false, reason: "immutable_media_identity_mismatch", index };
    }

    const selector = "select=id,airtable_record_id,asset_name,google_drive_file_id,metadata&limit=1";
    const existing = await supabaseRest(env,
      "media_assets?airtable_record_id=eq." + encodeURIComponent(from.id) + "&" + selector);
    const matches = row => row?.google_drive_file_id === drive
      && row?.asset_name === name
      && row?.metadata?.studio_transfer_id === transfer
      && row?.metadata?.content_profile_airtable_id === profile;
    if (!Array.isArray(existing) || existing.length > 1) {
      return { ok: false, reason: "provisional_ambiguous", index };
    }
    if (!existing.length) {
      // Read-back after a successful prior adoption: no repeated mutation.
      const current = await supabaseRest(env,
        "media_assets?airtable_record_id=eq." + encodeURIComponent(to.id) + "&" + selector);
      if (current?.length !== 1 || !matches(current[0])) {
        return { ok: false, reason: "provisional_missing", index };
      }
      already++;
      continue;
    }
    if (!matches(existing[0])) return { ok: false, reason: "provisional_metadata_mismatch", index };
    const updated = await supabaseRest(env,
      "media_assets?id=eq." + encodeURIComponent(existing[0].id)
      + "&airtable_record_id=eq." + encodeURIComponent(from.id)
      + "&google_drive_file_id=eq." + encodeURIComponent(drive), {
        method: "PATCH",
        body: { airtable_record_id: to.id },
        headers: { Prefer: "return=representation" },
      });
    if (!Array.isArray(updated) || updated.length !== 1
      || updated[0]?.airtable_record_id !== to.id || !matches(updated[0])) {
      return { ok: false, reason: "adoption_unconfirmed", index };
    }
    adopted++;
  }
  return { ok: true, count: saved.length, adopted, already };
}

export async function studioSupabaseCommitOutputContentFirst(env, tableId, records, options = {}) {
  const rows = Array.isArray(records) ? records.filter((row) => row?.id && row?.fields) : [];
  if (!rows.length) return { skipped: true, reason: "no_records" };
  const table = String(tableId || "");
  const kind = ((env?.AIRTABLE_OUTPUT_TABLE_ID && table === env.AIRTABLE_OUTPUT_TABLE_ID)
    || table === PLATFORM_OUTPUTS_TABLE_ID || table === "Platform Outputs")
    ? "output"
    : ((env?.AIRTABLE_CONTENT_TABLE_ID && table === env.AIRTABLE_CONTENT_TABLE_ID)
      || table === CONTENT_ITEMS_TABLE_ID || table === "Content Items")
      ? "content"
      : "";
  if (!kind) return { skipped: true, reason: "table" };
  const results = [];
  for (const record of rows) {
    const synced = kind === "output"
      ? await syncAirtableOutputRowToSupabase(env, record, { fullRecord: false, create: options.create === true })
      : await syncAirtableContentRowToSupabase(env, record, { fullRecord: false, create: options.create === true });
    if (synced?.ok) results.push({ id: record.id, synced });
  }
  return { ok: results.length === rows.length, kind, count: results.length, results };
}

export function studioSupabaseBaseUrl(env) {
  return String(env?.SUPABASE_URL || "").trim().replace(/\/+$/, "");
}

const SUPABASE_CIRCUIT_OPEN_MS = 15 * 60 * 1000;
const SUPABASE_CIRCUIT_FAIL_THRESHOLD = 2;
const supabaseCircuitState = {
  openUntil: 0,
  failures: 0,
  lastError: "",
};

export function supabasePoolErrorMessage(error) {
  return String(error?.message || error || "");
}

export function isSupabasePoolOrTimeoutError(error) {
  // Native AbortSignal.timeout() failures can carry only a DOMException name.
  // Do not classify a plain caller-driven AbortError as database overload.
  if (error?.name === "TimeoutError") return true;
  const message = supabasePoolErrorMessage(error);
  return /PGRST003|57014|statement timeout|connection pool|Timed out acquiring|circuit open|signal timed out|connection terminated due to connection timeout|Supabase request timed out/i.test(message)
    || /Supabase\s+\w+\s+.+\s+failed\s+(?:402|429|500|502|503|504|521|522):/i.test(message);
}

export function supabaseCircuitSnapshot(now = Date.now()) {
  const openUntil = Number(supabaseCircuitState.openUntil || 0);
  return {
    open: openUntil > Number(now),
    open_until: openUntil || 0,
    failures: Number(supabaseCircuitState.failures || 0),
    last_error: String(supabaseCircuitState.lastError || ""),
  };
}

export function supabaseCircuitOpen(now = Date.now()) {
  return Boolean(supabaseCircuitSnapshot(now).open);
}

export function noteSupabaseCircuitFailure(error, now = Date.now()) {
  if (!isSupabasePoolOrTimeoutError(error)) return false;
  supabaseCircuitState.failures = Number(supabaseCircuitState.failures || 0) + 1;
  supabaseCircuitState.lastError = supabasePoolErrorMessage(error).slice(0, 240);
  if (supabaseCircuitState.failures >= SUPABASE_CIRCUIT_FAIL_THRESHOLD
      || /Supabase\s+\w+\s+.+\s+failed\s+402:/i.test(supabasePoolErrorMessage(error))) {
    supabaseCircuitState.openUntil = Math.max(
      Number(supabaseCircuitState.openUntil || 0),
      Number(now) + SUPABASE_CIRCUIT_OPEN_MS,
    );
  }
  return true;
}

export function noteSupabaseCircuitSuccess() {
  supabaseCircuitState.failures = 0;
}

export function resetSupabaseCircuitForTests() {
  supabaseCircuitState.openUntil = 0;
  supabaseCircuitState.failures = 0;
  supabaseCircuitState.lastError = "";
}

export function assertSupabaseCircuitAllowsTraffic() {
  if (!supabaseCircuitOpen()) return;
  const snap = supabaseCircuitSnapshot();
  throw new Error(`Supabase circuit open (${snap.last_error || "pool/timeout"}); try again later`);
}

export async function supabaseRest(env, pathAndQuery, { method = "GET", body = null, headers = {}, signal = null, redirect = null } = {}) {
  const base = studioSupabaseBaseUrl(env);
  const key = String(env?.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!base || !key) throw new Error("Supabase is not configured");
  // Unit tests use example.supabase.co and bypass the production circuit.
  if (!base.includes("example.supabase.co")) {
    assertSupabaseCircuitAllowsTraffic();
  }
  const url = pathAndQuery.startsWith("http") ? pathAndQuery : `${base}/rest/v1/${pathAndQuery.replace(/^\//, "")}`;
  let res;
  const deadline = signal || (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
    ? AbortSignal.timeout(20000)
    : null);
  try {
    res = await fetch(url, {
      method,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        // count=exact makes PostgREST count the whole match before returning
        // the page. Idea and session reads were dying as "signal timed out".
        Prefer: method === "GET" ? "return=representation" : "resolution=merge-duplicates,return=minimal",
        ...headers,
      },
      body: body == null ? undefined : (typeof body === "string" ? body : JSON.stringify(body)),
      signal: deadline || undefined,
      ...(redirect === "manual" || redirect === "error" ? {redirect} : {}),
    });
  } catch (error) {
    noteSupabaseCircuitFailure(error);
    const message = String(error?.message || error || "");
    if (error?.name === "TimeoutError" || error?.name === "AbortError" || /signal timed out|aborted/i.test(message)) {
      throw new Error("Supabase request timed out");
    }
    throw error;
  }
  const text = await res.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  if (!base.includes("example.supabase.co")) recordSupabaseEgressSample(env,{url,method,response:res,text,parsed});
  if (!res.ok) {
    const detail = typeof parsed === "string" ? parsed.slice(0, 400) : JSON.stringify(parsed).slice(0, 400);
    const error = new Error(`Supabase ${method} ${url} failed ${res.status}: ${detail}`);
    error.status = res.status;
    noteSupabaseCircuitFailure(error);
    throw error;
  }
  if (!base.includes("example.supabase.co")) noteSupabaseCircuitSuccess();
  return parsed;
}

/**
 * PostgREST/Supabase caps a single response (often 1000 rows) even when limit=10000.
 * Page with offset until exhausted or maxRows is reached.
 */
export async function supabaseRestAll(env, pathAndQuery, { pageSize = 1000, maxRows = 10000, headers = {}, signal = null, requireArray = false } = {}) {
  const size = Math.max(1, Math.min(1000, Number(pageSize) || 1000));
  const ceiling = Math.max(1, Math.min(50000, Number(maxRows) || 10000));
  const stripped = String(pathAndQuery || "")
    .replace(/([?&])(limit|offset)=\d+/gi, "$1")
    .replace(/[?&]$/, "")
    .replace(/\?&/, "?")
    .replace(/&&+/g, "&");
  const joiner = stripped.includes("?") ? "&" : "?";
  const rows = [];
  let offset = 0;
  while (rows.length < ceiling) {
    const take = Math.min(size, ceiling - rows.length);
    const page = await supabaseRest(env, `${stripped}${joiner}limit=${take}&offset=${offset}`, { headers, signal });
    if (requireArray && !Array.isArray(page)) throw new Error("Supabase overview output page is not an array");
    const batch = Array.isArray(page) ? page : [];
    rows.push(...batch);
    if (batch.length < take) break;
    offset += batch.length;
  }
  return rows;
}

function firstLink(value) {
  if (Array.isArray(value) && value.length) {
    const row = value[0];
    return typeof row === "string" ? row : (row?.id || null);
  }
  return null;
}

function selectName(value) {
  if (value == null || value === "") return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "object" && value.name != null) return value.name;
  return null;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

const TYPED_OUTPUT_FIELD_KEYS = new Set([
  "Output_ID", "Platform", "Format", "Platform_Output_Type", "Studio_Output_Type", "Aspect_Ratio",
  "Output_Status", "Render_Status", "Review_Status", "Publish_Status", "Publish_Method",
  "Do_Not_Publish", "Test_Run_ID", "Output_Title", "Output_Caption", "Output_Hashtags",
  "Thumbnail_URL", "Final_File_URL", "Publish_Asset_URL", "Studio_Preview_URL", "Platform_Post_URL",
  "Scheduled_Post_Date", "Studio_Scheduled_At", "YouTube_Scheduled_Publish_At", "Published_At",
  "Remotion_Job_ID", "Selected_Clip_Count", "Content_Item", "Content_Profile",
  "Publish_Next_Retry_At", "YouTube_Stage", "TikTok_Draft_Status", "Auto_Publish_Enabled",
  "TikTok_Draft_Type", "Asset_Aspect_Family", "Image_Count", "Image_Output_Selected",
  "FB_Publish_Status", "FB_Image_Publish_Mode", "Studio_Effective_Voiceover_Mode",
  "Studio_Effective_Background_Music_Mode", "Publish_Retry_Eligible", "IG_Carousel_Status",
  "IG_Carousel_Next_Retry_At", "IG_Carousel_Child_Count", "IG_Carousel_Children_Ready_Count",
  "Assets_Ready_Count", "Asset_Set_Revision", "TikTok_9x16_Ready_Count", "FB_Resolved_Publish_Mode",
]);

const TYPED_CONTENT_FIELD_KEYS = new Set([
  "Content_ID", "Content_Title", "Content_Status", "Primary_Location",
  "Voiceover_Status", "Thumbnail_URL", "Created_At", "Content_Profile",
]);

const OUTPUT_EXCLUDE = new Set(SUPABASE_OUTPUT_LIST_EXCLUDE);

/** Pack non-typed list fields into jsonb (platform_outputs.error_messages). */
export function packOutputListFields(fields = {}) {
  const bag = {};
  for (const [key, value] of Object.entries(fields || {})) {
    if (!key || TYPED_OUTPUT_FIELD_KEYS.has(key) || OUTPUT_EXCLUDE.has(key)) continue;
    if (value == null || value === "") continue;
    bag[key] = value;
  }
  return bag;
}

export function packContentExtras(fields = {}) {
  const bag = {};
  for (const [key, value] of Object.entries(fields || {})) {
    if (!key || TYPED_CONTENT_FIELD_KEYS.has(key)) continue;
    if (value == null || value === "") continue;
    bag[key] = value;
  }
  return bag;
}

export function mergePresentContentBagFields(existing, fields = {}) {
  // Sparse I3/I4 Content Item PATCHes contain only production directives:
  // preserve original Idea, media provenance and runner projection metadata.
  const bag = isPlainObject(existing) ? { ...existing } : {};
  for (const [key, value] of Object.entries(fields || {})) {
    if (!key || key.startsWith("_") || key === "__proto__"
        || key === "prototype" || key === "constructor"
        || TYPED_CONTENT_FIELD_KEYS.has(key)) continue;
    if (value == null || value === "") delete bag[key];
    else bag[key] = value;
  }
  return bag;
}

function jsonColumn(value) {
  if (value && typeof value === "object") return value;
  if (typeof value === "string") {
    const text = value.trim();
    if (text.startsWith("{") || text.startsWith("[")) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object") return parsed;
      } catch {
        return null;
      }
    }
  }
  return null;
}

function publicProjectionBag(bag) {
  const out = {};
  for (const [key, value] of Object.entries(bag || {})) {
    if (!key || key.startsWith("_")) continue;
    out[key] = value;
  }
  return out;
}

function stampRunnerProjection(bag, links, complete) {
  if (!complete) return bag;
  return {
    ...bag,
    _runner_record_projection: RUNNER_RECORD_PROJECTION,
    _airtable_links: links,
  };
}

export function retainProjectionKeys(existing, next, options = {}) {
  const incoming = isPlainObject(next) ? next : {};
  if (!isPlainObject(existing)) return { ...incoming };
  const marked = existing._runner_record_projection === RUNNER_RECORD_PROJECTION;
  // Partial Output stamps (TTD1 publish_id) must merge even when unmarked.
  // Replacing unmarked bags wiped siblings and left Processing rows with
  // bag_keys=1 so TTD2 fell back to frozen Airtable. Lean half-hour upserts
  // keep the replace-unmarked path (options.merge !== true).
  const merge = options.merge === true || marked;
  const bag = merge ? { ...existing } : { ...incoming };
  if (merge) {
    for (const [key, value] of Object.entries(incoming)) {
      if (!key || key.startsWith("_") || value == null || value === "") continue;
      bag[key] = value;
    }
    return bag;
  }
  for (const [key, value] of Object.entries(existing)) {
    if (String(key).startsWith("_") && value != null) bag[key] = value;
  }
  // The half-hour content copy never sends this registry. Keep the separate
  // copy so a lean upsert does not wipe it or mark the row complete.
  if (existing.Studio_Creative_Masters_JSON != null && incoming.Studio_Creative_Masters_JSON == null) {
    bag.Studio_Creative_Masters_JSON = existing.Studio_Creative_Masters_JSON;
  }
  return bag;
}

/**
 * Supabase is the Platform Output write authority in Phase 7. Re-arm PATCHes
 * intentionally clear stale TikTok publish IDs, inbox receipts and email keys.
 * packOutputListFields omits blanks for full-record projection, but a partial
 * PATCH must honor explicitly present empty/null fields as deletions.
 *
 * Never wipe unrelated runner-projection metadata or empty fields which were
 * simply absent from the PATCH.
 */
export function mergePresentOutputBagFields(existing, fields = {}) {
  const merged = retainProjectionKeys(existing, packOutputListFields(fields), { merge: true });
  for (const [key, value] of Object.entries(fields || {})) {
    if (!key || key.startsWith("_") || TYPED_OUTPUT_FIELD_KEYS.has(key) || OUTPUT_EXCLUDE.has(key)) continue;
    if (value === "" || value == null) delete merged[key];
  }
  return merged;
}

function receiptObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function receiptEqual(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * Apply only the receipt keys a lean scan actually changed. Keys omitted from
 * the scan, including the historical documents the Home projection drops, stay
 * on the stored bag. An unchanged scanned key does not overwrite a concurrent
 * stored value.
 */
export function mergeScannedReceiptWrite(stored, scanned, written) {
  const merged = { ...receiptObject(stored) };
  const before = receiptObject(scanned);
  const after = receiptObject(written);
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const inBefore = Object.prototype.hasOwnProperty.call(before, key);
    const inAfter = Object.prototype.hasOwnProperty.call(after, key);
    if (inBefore && !inAfter) delete merged[key];
    else if (inAfter && (!inBefore || !receiptEqual(before[key], after[key]))) merged[key] = after[key];
  }
  return merged;
}

/** Return the first scanned key the heal changed whose stored value no longer matches the scan. */
export function scannedReceiptConflict(stored, scanned, written) {
  const current = receiptObject(stored);
  const before = receiptObject(scanned);
  const after = receiptObject(written);
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const inBefore = Object.prototype.hasOwnProperty.call(before, key);
    const inAfter = Object.prototype.hasOwnProperty.call(after, key);
    const changed = inBefore !== inAfter || (inBefore && inAfter && !receiptEqual(before[key], after[key]));
    if (!changed) continue;
    const inStored = Object.prototype.hasOwnProperty.call(current, key);
    if (inBefore !== inStored || (inBefore && !receiptEqual(before[key], current[key]))) return key;
  }
  return "";
}

const LEAN_RECEIPT_REQUIRED = Object.freeze([
  "airtable_record_id",
  "published_at",
  "platform_post_url",
  "do_not_publish",
  "publish_hold_reason",
  "review_status",
  "output_status",
  "publish_status",
  "auto_publish_enabled",
  "scheduled_post_date",
]);

const LEAN_RECEIPT_FENCE = Object.freeze([
  ...LEAN_RECEIPT_REQUIRED,
  "test_run_id",
  "platform",
  "platform_output_type",
  "render_status",
  "ig_carousel_status",
  "youtube_stage",
  "final_file_url",
  "publish_asset_url",
  "tiktok_draft_status",
  "studio_preview_url",
  "publish_retry_eligible",
  "publish_hold_set_at",
  "publish_hold_released_at",
]);

const LEAN_RECEIPT_WRITABLE = Object.freeze([
  "auto_publish_enabled",
  "do_not_publish",
  "ig_carousel_status",
  "publish_asset_url",
  "publish_hold_reason",
  "publish_hold_released_at",
  "publish_hold_set_at",
  "publish_retry_eligible",
  "publish_status",
  "tiktok_draft_status",
  "youtube_stage",
]);

const LEAN_RECEIPT_EVIDENCE = Object.freeze([
  "Publish_Error_Stage",
  "Publish_Error_Message",
  "FB_Slideshow_Status",
  "FB_Slideshow_Public_URL",
  "Publish_Asset_URL",
  "Final_File_URL",
  "Studio_Preview_URL",
  "TikTok_Draft_Email_Sent_At",
  "TikTok_Draft_Publish_ID",
  "TikTok_Draft_Status",
  "YouTube_Video_ID",
  "YouTube_Upload_Job_ID",
  "YouTube_Stage",
  "IG_Carousel_Parent_Container_ID",
  "IG_Carousel_Published_Media_ID",
  "IG_Carousel_Error_Message",
  "IG_Carousel_Error_Stage",
  "Studio_Publish_Dispatch_Note",
  "Studio_Publish_Dispatch_Count",
  "Publish_Attempt_Count",
  "Platform_Post_ID",
  "FB_Slideshow_Meta_Video_ID",
]);

// studio_home_overview_error_messages drops only these historical documents.
// Every evidence key above stays in the lean bag when the stored row has it,
// so a missing evidence key is a real absence and must be fenced.
const LEAN_RECEIPT_PROJECTION_DROPS = Object.freeze([
  "SM_Scheduling_Approval_Preflight_v1",
  "Studio_3466_Owner_Creative_Copy_Repair_v1",
  "Studio_3466_Grand_Central_Rights_Responsibility_v1",
]);

function decodeQueryPart(value) {
  try {
    return decodeURIComponent(String(value || ""));
  } catch {
    throw new Error("lean receipt write path filter is not valid");
  }
}

function leanReceiptPathPredicates(pathAndQuery) {
  const raw = String(pathAndQuery || "");
  const query = raw.includes("?") ? raw.slice(raw.indexOf("?") + 1) : "";
  if (!query) throw new Error("lean receipt write requires the original path filters");
  const predicates = [];
  let recordId = "";
  for (const part of query.split("&")) {
    if (!part) continue;
    const split = part.indexOf("=");
    if (split < 1) throw new Error("lean receipt write rejected path filter");
    const key = decodeQueryPart(part.slice(0, split));
    const value = decodeQueryPart(part.slice(split + 1));
    if (key === "airtable_record_id") {
      if (!value.startsWith("eq.") || recordId) throw new Error("lean receipt write rejected path filter airtable_record_id");
      recordId = value.slice(3);
      continue;
    }
    if (!LEAN_RECEIPT_FENCE.includes(key)) {
      throw new Error(`lean receipt write rejected path filter ${key}`);
    }
    if (value === "is.null") predicates.push({ key, op: "null" });
    else if (value.startsWith("eq.")) predicates.push({ key, op: "eq", value: value.slice(3) });
    else throw new Error(`lean receipt write rejected path filter ${key}`);
  }
  if (!/^rec[A-Za-z0-9]{14}$/.test(recordId)) {
    throw new Error("lean receipt write requires an exact record id");
  }
  return { recordId, predicates };
}

function scannedTypedValue(row, key) {
  if (!row || typeof row !== "object" || Array.isArray(row) || !Object.prototype.hasOwnProperty.call(row, key)) {
    throw new Error(`lean receipt write missing expected ${key}`);
  }
  const value = row[key];
  if (value === undefined) throw new Error(`lean receipt write missing expected ${key}`);
  return value;
}

function pathPredicateMatches(scanned, predicate) {
  if (predicate.op === "null") return scanned == null;
  if (scanned == null) return false;
  if (typeof scanned === "boolean") return String(scanned) === predicate.value;
  return String(scanned) === predicate.value;
}

export function leanReceiptExpectedTyped(pathAndQuery, scannedRow, columns = {}) {
  const { recordId, predicates } = leanReceiptPathPredicates(pathAndQuery);
  if (scannedTypedValue(scannedRow, "airtable_record_id") !== recordId) {
    throw new Error("lean receipt write scanned record id does not match the path");
  }
  const expected = {};
  for (const key of LEAN_RECEIPT_REQUIRED) expected[key] = scannedTypedValue(scannedRow, key);
  for (const key of LEAN_RECEIPT_FENCE) {
    if (Object.prototype.hasOwnProperty.call(scannedRow, key) && scannedRow[key] !== undefined) {
      expected[key] = scannedRow[key];
    }
  }
  for (const key of LEAN_RECEIPT_WRITABLE) {
    if (Object.prototype.hasOwnProperty.call(columns || {}, key)) {
      expected[key] = scannedTypedValue(scannedRow, key);
    }
  }
  for (const predicate of predicates) {
    const scanned = scannedTypedValue(scannedRow, predicate.key);
    if (!pathPredicateMatches(scanned, predicate)) {
      throw new Error(`lean receipt write path filter ${predicate.key} does not match the scanned row`);
    }
    expected[predicate.key] = scanned;
  }
  return expected;
}

function fenceScannedReceiptEvidence(scannedBag, expectedPresent, expectedAbsent, guardReceiptKeys = []) {
  const approvedExtra = new Set(["Publish_Locked_At","Publish_Locked_By","Publish_Started_At","Last_Publish_Attempt_At","Manual_Published_URL","Platform_Media_ID",
    "IG_Carousel_Published_At","IG_Carousel_Package_Revision","IG_Carousel_Children_Ready_Count",
    "IG_Carousel_Children_JSON","IG_Carousel_Retry_Count","IG_Carousel_Next_Retry_At","Manual_Fallback_Required","Studio_Render_Review_Hold_Active",
    "Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Studio_Render_Review_Hold_Owner","Studio_Render_Review_Session_ID","Studio_Review_Hold_Owner",
    "SM_Creative_QA_Hold","SM_Creative_QA_Hold_2593","IG_Carousel_Child_Container_ID","IG_Carousel_Child_Container_IDs",
    "IG_Carousel_Parent_Poll_Attempt_Count","IG_Carousel_Publish_Attempt_Count","Studio_Publish_Dispatch_At","IG_Carousel_Parent_ID"]);
  if(!Array.isArray(guardReceiptKeys)||guardReceiptKeys.length>approvedExtra.size||
      !guardReceiptKeys.every(key=>approvedExtra.has(key)))throw Error("lean receipt write rejected additional guard key");
  const bag = receiptObject(scannedBag);
  const absent = new Set(expectedAbsent);
  for (const key of new Set([...LEAN_RECEIPT_EVIDENCE,...guardReceiptKeys])) {
    if (LEAN_RECEIPT_PROJECTION_DROPS.includes(key)) {
      throw new Error(`lean receipt write cannot fence dropped evidence ${key}`);
    }
    if (Object.prototype.hasOwnProperty.call(expectedPresent, key) || absent.has(key)) continue;
    if (Object.prototype.hasOwnProperty.call(bag, key)) {
      expectedPresent[key] = bag[key];
      continue;
    }
    // Missing means the scan treated the key as absent. A competing writer
    // that creates it must make this write return no row.
    expectedAbsent.push(key);
    absent.add(key);
  }
}

function receiptWriteDelta(scanned, written) {
  const before = receiptObject(scanned);
  const after = receiptObject(written);
  const set = {};
  const remove = [];
  const expectedPresent = {};
  const expectedAbsent = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const inBefore = Object.prototype.hasOwnProperty.call(before, key);
    const inAfter = Object.prototype.hasOwnProperty.call(after, key);
    const changed = inBefore !== inAfter || (inBefore && inAfter && !receiptEqual(before[key], after[key]));
    if (!changed) continue;
    if (inBefore) expectedPresent[key] = before[key];
    else expectedAbsent.push(key);
    if (inAfter) set[key] = after[key];
    else remove.push(key);
  }
  return { set, remove, expectedPresent, expectedAbsent };
}

/**
 * Merge only the receipt keys a lean scan changed. updated_at is not advanced
 * by every writer, so the write fences those scanned key values in SQL and
 * returns the record id. A key conflict or zero-row write returns null.
 */
export async function patchOutputReceipts(env, pathAndQuery, options = {}) {
  const body = options.body;
  if (!body || !Object.prototype.hasOwnProperty.call(body, "error_messages")) {
    return supabaseRest(env, pathAndQuery, options);
  }
  if (!options.scannedBag || typeof options.scannedBag !== "object" || Array.isArray(options.scannedBag)) {
    throw new Error("lean receipt write requires the scanned receipt bag");
  }
  const columns = { ...body };
  delete columns.error_messages;
  const expectedTyped = leanReceiptExpectedTyped(pathAndQuery, options.scannedRow, columns);
  const recordId = expectedTyped.airtable_record_id;
  const delta = receiptWriteDelta(options.scannedBag, body.error_messages);
  fenceScannedReceiptEvidence(options.scannedBag, delta.expectedPresent, delta.expectedAbsent, options.guardReceiptKeys);
  const writtenId = await supabaseRest(env, "rpc/studio_lean_receipt_write", {
    method: "POST",
    body: {
      p_record_id: recordId,
      p_columns: columns,
      p_error_set: delta.set,
      p_error_remove: delta.remove,
      p_expected_present: delta.expectedPresent,
      p_expected_absent: delta.expectedAbsent,
      p_expected_typed: expectedTyped,
    },
  });
  if (writtenId !== recordId) return null;
  return [{ airtable_record_id: writtenId }];
}

async function applyStoredProjection(env, table, rows, column) {
  const ids = [...new Set(rows.map((row) => row?.airtable_record_id).filter(Boolean))];
  if (!ids.length) return rows;
  const existing = new Map();
  try {
    for (let index = 0; index < ids.length; index += 100) {
      const quoted = ids.slice(index, index + 100).map((id) => encodeURIComponent(id)).join(",");
      const found = await supabaseRest(
        env,
        `${table}?airtable_record_id=in.(${quoted})&select=airtable_record_id,${column}&limit=100`,
      );
      for (const row of found || []) {
        if (row?.airtable_record_id) existing.set(row.airtable_record_id, row[column]);
      }
    }
  } catch (error) {
    console.warn("supabase projection marker read failed", table, error);
    return rows.map((row) => {
      const copy = { ...row };
      delete copy[column];
      return copy;
    });
  }
  return rows.map((row) => ({
    ...row,
    [column]: retainProjectionKeys(existing.get(row.airtable_record_id), row[column]),
  }));
}

/** Build an Airtable-shaped record so existing mapOutput / f() keep working. */
export function airtableShapedOutputFromSupabase(row) {
  const contentAirtableId = row.content_item_airtable_id || null;
  const bag = publicProjectionBag(isPlainObject(row.error_messages) ? row.error_messages : {});
  const shaped = {
    id: row.airtable_record_id,
    createdTime: row.created_at || undefined,
    fields: {
      ...bag,
      Output_ID: row.output_number,
      Platform: row.platform,
      Format: row.format,
      Platform_Output_Type: row.platform_output_type || null,
      Studio_Output_Type: row.studio_output_type,
      Aspect_Ratio: row.aspect_ratio,
      Output_Status: row.output_status,
      Render_Status: row.render_status,
      Review_Status: row.review_status,
      Publish_Status: row.publish_status,
      Publish_Method: row.publish_method || null,
      Do_Not_Publish: Boolean(row.do_not_publish),
      ...(Object.hasOwn(row,"publish_hold_reason") ? { Publish_Hold_Reason: row.publish_hold_reason } : {}),
      ...(Object.hasOwn(row,"publish_hold_source") ? { Publish_Hold_Source: row.publish_hold_source } : {}),
      Test_Run_ID: row.test_run_id || null,
      // An output-specific title wins; for blank TikTok titles, inherit the
      // linked Content Item title from the same Supabase read. TTD1 requires
      // a title and must not create a provider draft with a generic label.
      Output_Title: row.output_title || (
        String(row.platform || "").trim().toLowerCase() === "tiktok"
          ? (row.content_title || row.content_items?.content_title || null)
          : null
      ),
      // Undefined (column not selected) must not wipe package evidence from the
      // error_messages bag — that zeroed Home Awaiting Approval after #2030.
      ...(row.output_caption !== undefined ? { Output_Caption: row.output_caption } : {}),
      ...(row.output_hashtags !== undefined ? { Output_Hashtags: row.output_hashtags } : {}),
      ...(row.thumbnail_url !== undefined ? { Thumbnail_URL: row.thumbnail_url } : {}),
      ...(row.final_file_url !== undefined ? { Final_File_URL: row.final_file_url } : {}),
      ...(row.publish_asset_url !== undefined ? { Publish_Asset_URL: row.publish_asset_url } : {}),
      ...(row.studio_preview_url !== undefined ? { Studio_Preview_URL: row.studio_preview_url } : {}),
      Platform_Post_URL: row.platform_post_url,
      Scheduled_Post_Date: row.scheduled_post_date,
      Studio_Scheduled_At: row.studio_scheduled_at,
      YouTube_Scheduled_Publish_At: row.youtube_scheduled_publish_at,
      Published_At: row.published_at,
      Remotion_Job_ID: row.remotion_job_id,
      ...(row.selected_clip_count !== undefined ? { Selected_Clip_Count: row.selected_clip_count } : {}),
      Content_Item: contentAirtableId ? [contentAirtableId] : (Array.isArray(bag.Content_Item) ? bag.Content_Item : []),
      Content_Profile: row.content_profile_airtable_id
        ? [row.content_profile_airtable_id]
        : (Array.isArray(bag.Content_Profile) ? bag.Content_Profile : []),
    },
  };
  const queueColumns = [
    ["publish_next_retry_at", "Publish_Next_Retry_At", "value"],
    ["youtube_stage", "YouTube_Stage", "value"],
    ["tiktok_draft_status", "TikTok_Draft_Status", "value"],
    ["auto_publish_enabled", "Auto_Publish_Enabled", "bool"],
    ["tiktok_draft_type", "TikTok_Draft_Type", "value"],
    ["asset_aspect_family", "Asset_Aspect_Family", "value"],
    ["image_count", "Image_Count", "value"],
    ["image_output_selected", "Image_Output_Selected", "bool"],
    ["fb_publish_status", "FB_Publish_Status", "value"],
    ["fb_image_publish_mode", "FB_Image_Publish_Mode", "value"],
    ["studio_effective_voiceover_mode", "Studio_Effective_Voiceover_Mode", "value"],
    ["studio_effective_background_music_mode", "Studio_Effective_Background_Music_Mode", "value"],
    ["publish_retry_eligible", "Publish_Retry_Eligible", "bool"],
    ["ig_carousel_status", "IG_Carousel_Status", "value"],
    ["ig_carousel_next_retry_at", "IG_Carousel_Next_Retry_At", "value"],
    ["ig_carousel_child_count", "IG_Carousel_Child_Count", "value"],
    ["ig_carousel_children_ready_count", "IG_Carousel_Children_Ready_Count", "value"],
    ["assets_ready_count", "Assets_Ready_Count", "value"],
    ["asset_set_revision", "Asset_Set_Revision", "value"],
    ["tiktok_9x16_ready_count", "TikTok_9x16_Ready_Count", "value"],
    ["fb_resolved_publish_mode", "FB_Resolved_Publish_Mode", "value"],
  ];
  for (const [column, key, kind] of queueColumns) {
    if (row[column] == null || row[column] === "") continue;
    shaped.fields[key] = kind === "bool" ? row[column] === true : row[column];
  }
  return shaped;
}

export function airtableShapedContentFromSupabase(row) {
  const bag = publicProjectionBag(isPlainObject(row.extras) ? row.extras : {});
  const profileId = row.content_profile_airtable_id || null;
  return {
    id: row.airtable_record_id,
    createdTime: row.created_at || undefined,
    fields: {
      ...bag,
      Content_ID: row.content_number,
      Content_Title: row.content_title,
      Content_Status: row.content_status,
      Primary_Location: row.primary_location,
      Voiceover_Status: row.voiceover_status,
      Thumbnail_URL: row.thumbnail_url,
      Created_At: row.created_at,
      Content_Profile: profileId
        ? [profileId]
        : (Array.isArray(bag.Content_Profile) ? bag.Content_Profile : []),
    },
  };
}

/**
 * Shape a media_assets row for mapMusic / music helpers.
 * Drive ids stay on columns; library extras and studio CDN URLs live in metadata
 * because google_drive_url intentionally drops media.chicagoshining.com values.
 */
function projectedMediaDuration(row, meta) {
  const duration = Number(meta.duration_seconds || 0);
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const proof = meta.music_duration_probe_v1;
  if (proof != null) {
    const measured = Number(proof.duration_seconds || 0);
    if (!isPlainObject(proof) || !row?.google_drive_file_id ||
        proof.drive_file_id !== row.google_drive_file_id ||
        !Number.isFinite(measured) || measured <= 0 ||
        Math.abs(measured - duration) > 0.05) return null;
  }
  return duration;
}

export function airtableShapedMusicFromSupabase(row) {
  const meta = mediaMetadataFromRow(row);
  const bytes = row?.file_size_bytes != null && Number.isFinite(Number(row.file_size_bytes))
    ? Number(row.file_size_bytes)
    : null;
  const sizeMb = bytes != null
    ? bytes / (1024 * 1024)
    : (meta.file_size_mb != null && Number.isFinite(Number(meta.file_size_mb))
      ? Number(meta.file_size_mb)
      : null);
  const driveUrl = row?.google_drive_url || meta.google_drive_url || null;
  return {
    id: row.airtable_record_id,
    createdTime: row.created_at || meta.added_at || undefined,
    fields: {
      "Asset Name": row.asset_name || null,
      Media_Class: row.media_class || null,
      Asset_Role: row.asset_role || "Music",
      Asset_Status: row.asset_status || null,
      Active: row.active !== false,
      Do_Not_Use: Boolean(row.do_not_use),
      Studio_Favorite: Boolean(row.studio_favorite),
      "Google Drive File ID": row.google_drive_file_id || null,
      "Google Drive URL": driveUrl,
      MIME_Type: row.mime_type || null,
      File_Extension: row.file_extension || null,
      File_Size_Bytes: bytes,
      File_Size_MB: sizeMb,
      Rights_Status: meta.rights_status || null,
      Duration_Seconds: projectedMediaDuration(row, meta),
      Asset_Description: meta.asset_description || null,
      Studio_Transfer_ID: meta.studio_transfer_id || null,
      Added_At: meta.added_at || row.created_at || null,
    },
  };
}

/**
 * #5098: every media_assets.metadata key read by airtableShapedLibraryAssetFromSupabase,
 * airtableShapedMusicFromSupabase and projectedMediaDuration. A guard test fails
 * if a shaper reads a key that is not listed here.
 */
export const MEDIA_METADATA_KEYS = Object.freeze([
  "added_at", "ai_tags", "asset_description", "classification_execution_state",
  "classification_status", "content_profile_airtable_id", "drive_access_status",
  "duration_seconds", "exclusion_reasons", "existing_overlay_override", "file_size_mb",
  "google_drive_url", "intake_batch_id", "intake_date", "intake_source_drive_id",
  "intake_status", "location", "manual_classification_audit", "manual_classification_json",
  "music_duration_probe_v1", "potential_match_notes", "raw_source_eligibility",
  "rights_status", "search_keywords", "shot_type", "studio_transfer_id", "subtopic",
  "time_of_day", "topic", "visible_subjects", "weather",
]);
const MEDIA_METADATA_ALIAS = "mk_";
function mediaMetadataSelectParts() {
  return MEDIA_METADATA_KEYS.map((key) => `${MEDIA_METADATA_ALIAS}${key}:metadata->${key}`);
}
/** Whole metadata when a row carries it; otherwise rebuilt from projected keys. */
export function mediaMetadataFromRow(row) {
  if (isPlainObject(row?.metadata)) return row.metadata;
  const meta = {};
  if (!row || typeof row !== "object") return meta;
  for (const key of MEDIA_METADATA_KEYS) {
    const value = row[MEDIA_METADATA_ALIAS + key];
    if (value !== undefined && value !== null) meta[key] = value;
  }
  return meta;
}

const MEDIA_MUSIC_SELECT = [
  "airtable_record_id",
  "asset_name",
  "media_class",
  "asset_role",
  "asset_status",
  "active",
  "do_not_use",
  "studio_favorite",
  "google_drive_file_id",
  "google_drive_url",
  "mime_type",
  "file_extension",
  "file_size_bytes",
  // #5098: only the metadata keys the media shapers read, not the whole jsonb
  // (e.g. artifact_lifecycle_v1 was ~43% of sampled metadata bytes, unused here).
  ...mediaMetadataSelectParts(),
  "created_at",
  "updated_at",
].join(",");

const MEDIA_LIBRARY_SELECT = MEDIA_MUSIC_SELECT;

/**
 * Shape a media_assets row for mapLibraryAsset / Asset Manager helpers.
 * Profile, classification, and search fields live in metadata (no DDL).
 */
export function airtableShapedLibraryAssetFromSupabase(row) {
  const meta = mediaMetadataFromRow(row);
  const bytes = row?.file_size_bytes != null && Number.isFinite(Number(row.file_size_bytes))
    ? Number(row.file_size_bytes)
    : null;
  const driveUrl = row?.google_drive_url || meta.google_drive_url || null;
  const profileId = meta.content_profile_airtable_id || null;
  return {
    id: row.airtable_record_id,
    createdTime: row.created_at || meta.added_at || undefined,
    fields: {
      "Asset Name": row.asset_name || null,
      Media_Class: row.media_class || null,
      Asset_Role: row.asset_role || null,
      Asset_Status: row.asset_status || null,
      Active: row.active !== false,
      Do_Not_Use: Boolean(row.do_not_use),
      Studio_Favorite: Boolean(row.studio_favorite),
      "Google Drive File ID": row.google_drive_file_id || null,
      "Google Drive URL": driveUrl,
      MIME_Type: row.mime_type || null,
      File_Extension: row.file_extension || null,
      File_Size_Bytes: bytes,
      File_Size_MB: bytes != null ? bytes / (1024 * 1024) : (meta.file_size_mb != null ? Number(meta.file_size_mb) : null),
      Rights_Status: meta.rights_status || null,
      Asset_Description: meta.asset_description || null,
      Studio_Transfer_ID: meta.studio_transfer_id || null,
      Added_At: meta.added_at || row.created_at || null,
      Content_Profile: profileId ? [profileId] : [],
      Classification_Status: meta.classification_status || null,
      Classification_Execution_State: meta.classification_execution_state || null,
      Drive_Access_Status: meta.drive_access_status || null,
      Raw_Source_Eligibility: meta.raw_source_eligibility || null,
      Exclusion_Reasons: meta.exclusion_reasons || null,
      Intake_Status: meta.intake_status || null,
      Manual_Classification_JSON: meta.manual_classification_json || null,
      Manual_Classification_Audit: meta.manual_classification_audit || null,
      Search_Keywords: meta.search_keywords || null,
      AI_Tags: meta.ai_tags || null,
      Location: meta.location || null,
      Topic: meta.topic || null,
      Subtopic: meta.subtopic || null,
      Shot_Type: meta.shot_type || null,
      Time_Of_Day: meta.time_of_day || null,
      Weather: meta.weather || null,
      Visible_Subjects: meta.visible_subjects || null,
      Duration_Seconds: projectedMediaDuration(row, meta),
      Intake_Date: meta.intake_date || null,
      Intake_Batch_ID: meta.intake_batch_id || null,
      Potential_Match_Notes: meta.potential_match_notes || null,
      Intake_Source_Drive_ID: meta.intake_source_drive_id || null,
      Asset_Record_ID: row.airtable_record_id,
      Asset_Revision: row.updated_at || null,
      Existing_Overlay_Override: meta.existing_overlay_override || null,
    },
  };
}

function encodePostgrestValue(value) {
  return encodeURIComponent(String(value ?? ""));
}

export function libraryAssetSearchOrFilter(query, searchTokens = null) {
  const raw = String(query || "").trim().toLowerCase();
  if (!raw && !Array.isArray(searchTokens)) return null;
  const quoted = raw.match(/^"([^"]+)"$/);
  // Structured idea keys may be multiword neighborhoods. Preserve them as
  // one retrieval clause rather than expanding "Brooklyn Heights" to city-wide ORs.
  const tokens = Array.isArray(searchTokens)
    ? [...new Set(searchTokens.map(part => String(part || "").trim().toLowerCase()).filter(Boolean))].slice(0, 10)
    : (quoted ? [quoted[1].trim()].filter(Boolean)
      : raw.split(/[\s,]+/).map((part) => part.trim()).filter(Boolean).slice(0, 10));
  if (!tokens.length) return null;
  const columns = [
    "asset_name",
    "metadata->>search_keywords",
    "metadata->>ai_tags",
    "metadata->>manual_classification_json",
    "metadata->>location",
    "metadata->>topic",
    "metadata->>subtopic",
    "metadata->>asset_description",
    "metadata->>visible_subjects",
  ];
  const clauses = [];
  for (const token of tokens) {
    const pattern = `*${token.replace(/[*]/g, "").replace(/\s+/g, Array.isArray(searchTokens) ? "*" : " ")}*`;
    if (pattern === "**") continue;
    for (const column of columns) {
      clauses.push(`${column}.ilike.${encodePostgrestValue(pattern)}`);
    }
  }
  if (!clauses.length) return null;
  return `or=(${clauses.join(",")})`;
}

/**
 * GET /api/library Supabase path. Returns Airtable-shaped Media Asset rows
 * for mapLibraryAsset. Mirrors ASSET_LIBRARY_LIST_FORMULA (non-music image/
 * graphic/video, no fill-crop) plus optional profile/kind/search filters.
 * Offset is a numeric skip token (string), not an Airtable opaque cursor.
 */
export async function listSupabaseAssetLibraryRecords(env, {
  limit = 50,
  offset = null,
  ids = null,
  query = "",
  searchTokens = null,
  classificationPending = false,
  includeActiveHeld = false,
  automaticOriginalPhotos = false,
  usableOriginals = false,
  everyWord = [],
  kind = "",
  needsProfile = false,
  profileId = "",
  addedFrom = null,
  addedTo = null,
  sortField = "Added_At",
  sortDirection = "desc",
} = {}) {
  // Idea-library scans need up to IDEA_LIBRARY_SCAN_LIMIT (500); Asset Manager
  // pages stay well under that.
  if (automaticOriginalPhotos && (Array.isArray(ids) || includeActiveHeld || classificationPending || needsProfile || !/^rec[A-Za-z0-9]{14}$/.test(String(profileId || "")) || kind!=="photo"))
    throw new Error("Automatic original-photo search requires an exact photo profile scope");
  const capped = Math.max(1, Math.min(500, Number(limit) || 50));
  if (Array.isArray(ids) && ids.length) {
    const unique = [...new Set(ids.map((id) => String(id || "").trim()).filter(Boolean))];
    const records = [];
    for (let i = 0; i < unique.length; i += 40) {
      const batch = unique.slice(i, i + 40);
      const orParts = batch.map((id) => `airtable_record_id.eq.${id}`).join(",");
      const rows = await supabaseRest(
        withSupabaseEgressLane(env, "media_library_ids"),
        `media_assets?or=(${orParts})&select=${MEDIA_LIBRARY_SELECT}&limit=${batch.length}`,
      );
      for (const row of rows || []) {
        if (!row?.airtable_record_id) continue;
        const shaped = airtableShapedLibraryAssetFromSupabase(row);
        const mediaClass = String(shaped.fields.Media_Class || "");
        const role = String(shaped.fields.Asset_Role || "");
        const name = String(shaped.fields["Asset Name"] || "");
        if (!["Image", "Graphic", "Video"].includes(mediaClass)) continue;
        if (role === "Music") continue;
        if (/fill-crop/i.test(name)) continue;
        records.push(shaped);
      }
    }
    return {
      records,
      offset: null,
      has_more: false,
      read_source: "supabase",
    };
  }

  if (includeActiveHeld && (classificationPending || needsProfile || !/^rec[A-Za-z0-9]+$/.test(String(profileId || ""))))
    throw new Error("Restricted media search requires an exact scoped profile");
  const filters = [
    "media_class=in.(Image,Graphic,Video)",
    "or=(asset_role.is.null,asset_role.eq.,asset_role.neq.Music)",
    "asset_name=not.ilike.*fill-crop*",
    // Keep explicitly retired assets available by ID, but not in ordinary browse.
    includeActiveHeld ? "active=eq.true" : "or=(active.is.null,active.eq.true,do_not_use.is.null,do_not_use.eq.false)",
  ];
  if (automaticOriginalPhotos) filters.push("media_class=eq.Image","asset_role=eq.Raw%20Photo","asset_status=eq.Available","active=eq.true","do_not_use=not.is.true",
    "metadata->>classification_status=eq.Classified","metadata->>raw_source_eligibility=eq.Eligible","google_drive_file_id=not.is.null",
    "or=(metadata->>rights_status.ilike.Owned,metadata->>rights_status.ilike.Licensed,metadata->>rights_status.ilike.Public%20Domain,metadata->>rights_status.ilike.Cleared)");
  // Every original photo a person may choose. Photos added before eligibility was
  // recorded have no value there and are fine; only "Ineligible" is not.
  if (usableOriginals) {
    if (!/^rec[A-Za-z0-9]{14}$/.test(String(profileId || ""))) throw new Error("Original photos require an exact profile");
    filters.push("media_class=eq.Image", "asset_role=eq.Raw%20Photo", "asset_status=eq.Available", "active=eq.true", "do_not_use=not.is.true", "google_drive_file_id=not.is.null",
      "or=(metadata->>raw_source_eligibility.is.null,metadata->>raw_source_eligibility.neq.Ineligible)");
  }
  for (const word of everyWord) { const match = libraryAssetSearchOrFilter("", [word]); if (match) filters.push(match); }
  if (classificationPending) {
    filters.push("active=eq.true", "do_not_use=not.is.true",
      "asset_status=eq.Available",
      "metadata->>classification_status=in.(Needs%20Classification,Classification%20Error)",
      "metadata->>drive_access_status=eq.Public");
    if (!/^rec[A-Za-z0-9]+$/.test(String(profileId || ""))) throw new Error("Classification requires a profile");
  }
  const normalizedKind = String(kind || "").trim().toLowerCase();
  if (normalizedKind === "video") filters.push("media_class=eq.Video");
  if (normalizedKind === "photo" || normalizedKind === "image") {
    filters.push("media_class=in.(Image,Graphic)");
  }
  const needsProfileFlag = needsProfile || normalizedKind === "needs_profile";
  if (needsProfileFlag) {
    filters.push("or=(metadata->>content_profile_airtable_id.is.null,metadata->>content_profile_airtable_id.eq.)");
    filters.push(
      "or=(metadata->>classification_status.eq.Needs%20Classification,"
      + "metadata->>classification_status.eq.Classification%20Error)",
    );
  }
  const scopedProfile = String(profileId || "").trim();
  if (scopedProfile && !needsProfileFlag) {
    filters.push(`metadata->>content_profile_airtable_id=eq.${encodePostgrestValue(scopedProfile)}`);
  }
  if (addedFrom) {
    filters.push(`metadata->>added_at=gte.${encodePostgrestValue(addedFrom)}`);
  }
  if (addedTo) {
    filters.push(`metadata->>added_at=lte.${encodePostgrestValue(`${addedTo}T23:59:59.999Z`)}`);
  }
  const searchFilter = libraryAssetSearchOrFilter(query, searchTokens);
  if (searchFilter) filters.push(searchFilter);

  const sortKey = String(sortField || "Added_At");
  const direction = String(sortDirection || "desc").toLowerCase() === "asc" ? "asc" : "desc";
  let order = `created_at.${direction}.nullslast`;
  if (sortKey === "Asset Name") {
    order = `asset_name.${direction}.nullslast`;
  } else if (sortKey === "Added_At") {
    order = `created_at.${direction}.nullslast`;
  }

  const skipRaw = String(offset || "").trim();
  const skip = /^\d+$/.test(skipRaw) ? Number(skipRaw) : 0;
  const fetchLimit = capped + 1;
  if (Array.isArray(searchTokens) || usableOriginals) order += ",airtable_record_id.asc";
  const path = `media_assets?${filters.join("&")}&select=${MEDIA_LIBRARY_SELECT}`
    + `&order=${order}&limit=${fetchLimit}&offset=${skip}`;
  const rows = await supabaseRest(withSupabaseEgressLane(env, "media_library_search"), path);
  if (!Array.isArray(rows)) throw new Error("Invalid media asset library response");
  const page = rows.filter((row) => row?.airtable_record_id).slice(0, capped);
  const hasMore = (rows || []).length > capped;
  const records = page.map(airtableShapedLibraryAssetFromSupabase);
  return {
    records,
    offset: hasMore ? String(skip + page.length) : null,
    has_more: hasMore,
    read_source: "supabase",
  };
}

/**
 * Existing Asset Manager names for upload sequencing (batch_name / AI base).
 * Prefix-scans media_assets, then keeps only exact / "base N" / contiguous baseN
 * stems — same membership as libraryBatchNameFilterFormula.
 */
export async function listSupabaseLibraryBatchExistingNames(env, baseName, {
  profileId = "",
  limit = 500,
} = {}) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const { matchesLibraryBatchName, stripLibraryAssetExtension } = await import("./asset-library.mjs");
  const base = stripLibraryAssetExtension(baseName);
  if (!base) return [];
  const cap = Math.max(1, Math.min(500, Number(limit) || 500));
  // `asset_name.ilike.<encoded name>` is dropped by PostgREST when the name
  // contains spaces. The request then returns unrelated rows, the series
  // filter keeps none, and every upload is numbered 1. `column=ilike.value`
  // keeps a multi-word prefix such as "Chicago Speakeasy - The Berkshire Room".
  const filters = [`asset_name=ilike.${encodePostgrestValue(`${base}*`)}`];
  const scopedProfile = String(profileId || "").trim();
  if (/^rec[A-Za-z0-9]+$/.test(scopedProfile)) {
    filters.push(`metadata->>content_profile_airtable_id=eq.${encodePostgrestValue(scopedProfile)}`);
  }
  const rows = await supabaseRest(
    env,
    `media_assets?${filters.join("&")}&select=asset_name&limit=${cap}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows
    .map((row) => stripLibraryAssetExtension(row?.asset_name))
    .filter((name) => name && matchesLibraryBatchName(name, base));
}

/** Ops / intake A3 classify — Meta view viwf6dxUJrMx2yNoe gates. */
export async function listSupabaseA3ClassifyMedia(env, { limit = 25 } = {}) {
  if (!studioSupabaseConfigured(env)) return null;
  const cap = Math.max(1, Math.min(100, Number(limit) || 25));
  const filter = MEDIA_SIDE_VIEW_FILTERS.viwf6dxUJrMx2yNoe;
  const rows = await supabaseRest(
    withSupabaseEgressLane(env, "media_classify"),
    `media_assets?${filter}`
      + `&select=${MEDIA_LIBRARY_SELECT}&order=created_at.desc.nullslast&limit=${cap}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.map(airtableShapedLibraryAssetFromSupabase).filter((row) => row?.id);
}

/** Intake batches still Needs Classification / Processing. */
export async function listSupabaseUnfinishedIntakeBatches(env, batchIds, { limit = 100 } = {}) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const unique = [...new Set((batchIds || []).map((id) => String(id || "").trim()).filter(Boolean))];
  if (!unique.length) return [];
  const cap = Math.max(1, Math.min(100, Number(limit) || 100));
  const orParts = unique
    .map((id) => `metadata->>intake_batch_id.eq.${encodeURIComponent(id)}`)
    .join(",");
  const rows = await supabaseRest(
    withSupabaseEgressLane(env, "media_intake"),
    `media_assets?or=(${orParts})`
      + `&or=(metadata->>classification_status.eq.Needs%20Classification,metadata->>classification_status.eq.Processing)`
      + `&select=${MEDIA_LIBRARY_SELECT}&limit=${cap}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.map(airtableShapedLibraryAssetFromSupabase).filter((row) => row?.id);
}

/** Airtable Meta Media Assets views → PostgREST. Unknown views fail closed. */
export const MEDIA_SIDE_VIEW_FILTERS = {
  // Meta snapshot of viw51aAJeESaBpcL8 — Music (Media_Class=Audio).
  viw51aAJeESaBpcL8: "media_class.eq.Audio",
  // Meta snapshot of viwf6dxUJrMx2yNoe — A3 Needs Classification.
  viwf6dxUJrMx2yNoe:
    "metadata->>classification_status.eq.Needs%20Classification"
    + "&active.eq.true"
    + "&or=(do_not_use.is.null,do_not_use.eq.false)"
    + "&asset_status.eq.Available"
    + "&metadata->>drive_access_status.eq.Public"
    + "&google_drive_url=neq."
    + "&media_class=in.(Video,Image,Audio,Graphic)",
  // Runner + Meta A4 orphan check — Active + Drive id; Last_Match_Checked_On stays client-side.
  viwQv8PDtE8qXwMPk:
    "active.eq.true"
    + "&or=(do_not_use.is.null,do_not_use.eq.false)"
    + "&google_drive_file_id=neq.",
  // Runner R2 classified video candidates — client re-filters eligibility after densify.
  viwDawMj0aiPtSM4P:
    "media_class.eq.Video"
    + "&asset_role.eq.Raw%20Footage"
    + "&asset_status.eq.Available"
    + "&metadata->>classification_status.eq.Classified"
    + "&active.eq.true"
    + "&or=(do_not_use.is.null,do_not_use.eq.false)"
    + "&google_drive_url=neq."
    + "&or=(metadata->>rights_status.eq.Owned,metadata->>rights_status.eq.Licensed,"
    + "metadata->>rights_status.eq.Public%20Domain)",
  // Runner C6 small branding watermark.
  viwokn4fYjXHScEos:
    "asset_role.eq.Watermark"
    + "&asset_status.eq.Available"
    + "&active.eq.true"
    + "&or=(do_not_use.is.null,do_not_use.eq.false)"
    + "&asset_name.ilike.*Watermark_Small*"
    + "&google_drive_file_id=not.is.null",
  // Runner R2 classified music candidates.
  viwQl0aLMi6xP3Rdp:
    "media_class.eq.Audio"
    + "&asset_role.eq.Music"
    + "&asset_status.eq.Available"
    + "&metadata->>classification_status.eq.Classified"
    + "&active.eq.true"
    + "&or=(do_not_use.is.null,do_not_use.eq.false)"
    + "&google_drive_url=neq."
    + "&or=(metadata->>rights_status.eq.Owned,metadata->>rights_status.eq.Licensed,"
    + "metadata->>rights_status.eq.Public%20Domain)",
};
MEDIA_SIDE_VIEW_FILTERS.Music = MEDIA_SIDE_VIEW_FILTERS.viw51aAJeESaBpcL8;
MEDIA_SIDE_VIEW_FILTERS["A3 - Needs Classification"] = MEDIA_SIDE_VIEW_FILTERS.viwf6dxUJrMx2yNoe;
MEDIA_SIDE_VIEW_FILTERS["A4 - Check for orphaned media assets"] = MEDIA_SIDE_VIEW_FILTERS.viwQv8PDtE8qXwMPk;
MEDIA_SIDE_VIEW_FILTERS["R2 - Available Classified Video Assets"] = MEDIA_SIDE_VIEW_FILTERS.viwDawMj0aiPtSM4P;
MEDIA_SIDE_VIEW_FILTERS["C6 - Active Small Branding Watermark"] = MEDIA_SIDE_VIEW_FILTERS.viwokn4fYjXHScEos;
MEDIA_SIDE_VIEW_FILTERS["R2 - Available Classified Music Assets"] = MEDIA_SIDE_VIEW_FILTERS.viwQl0aLMi6xP3Rdp;

/** Exact Asset Name / Logo role / Drive file id media lookups used by Studio. */
export async function listSupabaseMediaByFormula(env, formula, { limit = 25, viewName = "" } = {}) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const cleaned = compactFormula(formula);
  const viewKey = String(viewName || "").trim();
  const viewFilter = viewKey ? (MEDIA_SIDE_VIEW_FILTERS[viewKey] || null) : null;
  if (viewKey && !viewFilter) return null;
  const cap = Math.max(1, Math.min(100, Number(limit) || 25));
  let filter = "";
  const logo = cleaned === "AND({Asset_Role}='Logo',NOT({Do_Not_Use}))"
    || cleaned === 'AND({Asset_Role}="Logo",NOT({Do_Not_Use}))';
  const music = cleaned === "AND({Asset_Role}='Music',NOT({Do_Not_Use}))"
    || cleaned === 'AND({Asset_Role}="Music",NOT({Do_Not_Use}))';
  // compactFormula strips spaces in {Google Drive URL} → {GoogleDriveURL}.
  const musicLibrary = cleaned === "AND({Asset_Role}='Music',OR(FIND('studio/music-library',{GoogleDriveURL}),FIND('MUSIC-',{Studio_Transfer_ID})))"
    || cleaned === 'AND({Asset_Role}="Music",OR(FIND("studio/music-library",{GoogleDriveURL}),FIND("MUSIC-",{Studio_Transfer_ID})))';
  const nameMatch = cleaned.match(/^LOWER\(\{AssetName\}&""\)=(["'])([^"']*)\1$/i)
    || cleaned.match(/^LOWER\(\{AssetName\}&\"\"\)=(["'])([^"']*)\1$/i)
    || cleaned.match(/^\{AssetName\}=(["'])([^"']*)\1$/i);
  // compactFormula removes spaces inside {Asset Name} → {AssetName}.
  const driveMatch = cleaned.match(/^\{GoogleDriveFileID\}=(["'])([^"']*)\1$/)
    || cleaned.match(/^AND\(\{GoogleDriveFileID\}=(["'])([^"']*)\1\)$/);
  const watermark = cleaned === 'AND({Asset_Role}="Watermark",{Asset_Status}="Available")'
    || cleaned === "AND({Asset_Role}='Watermark',{Asset_Status}='Available')";
  const transferMatch = cleaned.match(/^\{Studio_Transfer_ID\}=(["'])([^"']*)\1$/);
  // ASSET_LIBRARY_LIST_FORMULA — non-music Image/Graphic/Video, exclude fill-crop.
  // compactFormula collapses {Asset Name} → {AssetName}.
  const assetLibraryCore =
    "AND(OR({Media_Class}='Image',{Media_Class}='Graphic',{Media_Class}='Video'),OR({Asset_Role}!='Music',{Asset_Role}=BLANK()),NOT(FIND('fill-crop',LOWER({AssetName}&''))))";
  const assetLibraryCoreDq =
    'AND(OR({Media_Class}="Image",{Media_Class}="Graphic",{Media_Class}="Video"),OR({Asset_Role}!="Music",{Asset_Role}=BLANK()),NOT(FIND("fill-crop",LOWER({AssetName}&""))))';
  const assetLibrary = cleaned === assetLibraryCore || cleaned === assetLibraryCoreDq;
  // LIBRARY_CLASSIFY_PENDING_FORMULA = asset library + profile + pending/error/blank-keywords.
  // compactFormula strips spaces inside quoted status literals (Needs Classification → NeedsClassification).
  const classifyPending = cleaned === `AND(${assetLibraryCore},{Content_Profile}!=BLANK(),OR({Classification_Status}='NeedsClassification',{Classification_Status}='ClassificationError',AND(OR({Classification_Status}='Classified',{Classification_Status}=BLANK()),{Search_Keywords}=BLANK())))`
    || cleaned === `AND(${assetLibraryCoreDq},{Content_Profile}!=BLANK(),OR({Classification_Status}="NeedsClassification",{Classification_Status}="ClassificationError",AND(OR({Classification_Status}="Classified",{Classification_Status}=BLANK()),{Search_Keywords}=BLANK())))`;
  // Intake unfinished: AND(OR({Intake_Batch_ID}="…",…),OR({Classification_Status}=…))
  const intakeBatch = cleaned.match(
    /^AND\(OR\((.+)\),OR\(\{Classification_Status\}=(['"])NeedsClassification\2,\{Classification_Status\}=(['"])Processing\3\)\)$/,
  );
  const intakeIds = [];
  if (intakeBatch) {
    for (const part of splitQueueArgs(intakeBatch[1]) || []) {
      const id = part.match(/^\{Intake_Batch_ID\}=(["'])([^"']+)\1$/);
      if (!id) {
        intakeIds.length = 0;
        break;
      }
      intakeIds.push(id[2]);
    }
  }
  if (logo) {
    filter = "asset_role=eq.Logo&or=(do_not_use.is.null,do_not_use.eq.false)";
  } else if (music) {
    filter = "asset_role=eq.Music&or=(do_not_use.is.null,do_not_use.eq.false)";
  } else if (musicLibrary) {
    filter = "asset_role=eq.Music"
      + "&or=(google_drive_url.ilike.*studio/music-library*,metadata->>studio_transfer_id.ilike.*MUSIC-*)";
  } else if (watermark) {
    filter = "asset_role=eq.Watermark&asset_status=eq.Available"
      + "&or=(do_not_use.is.null,do_not_use.eq.false)";
  } else if (assetLibrary || classifyPending) {
    filter = "media_class=in.(Image,Graphic,Video)"
      + "&or=(asset_role.is.null,asset_role.eq.,asset_role.neq.Music)"
      + "&asset_name=not.ilike.*fill-crop*";
    if (classifyPending) {
      filter += "&and=(metadata->>content_profile_airtable_id.not.is.null,"
        + "metadata->>content_profile_airtable_id.neq.)"
        + "&or=(metadata->>classification_status.eq.Needs%20Classification,"
        + "metadata->>classification_status.eq.Classification%20Error,"
        + "and(or(metadata->>classification_status.eq.Classified,"
        + "metadata->>classification_status.is.null,metadata->>classification_status.eq.),"
        + "or(metadata->>search_keywords.is.null,metadata->>search_keywords.eq.)))";
    }
  } else if (intakeIds.length) {
    const orParts = intakeIds
      .map((id) => `metadata->>intake_batch_id.eq.${encodeURIComponent(id)}`)
      .join(",");
    filter = `or=(${orParts})`
      + "&or=(metadata->>classification_status.eq.Needs%20Classification,"
      + "metadata->>classification_status.eq.Processing)";
  } else if (
    // Ops oversized video: Active video > ~95.36 MB with a Drive file id.
    // compactFormula strips spaces in {Google Drive File ID}.
    cleaned === 'AND({File_Size_MB}>95.36,{Active}=1,OR({Media_Class}="Video",LEFT({MIME_Type}&"",6)="video/"),{GoogleDriveFileID}!="")'
    || cleaned === "AND({File_Size_MB}>95.36,{Active}=1,OR({Media_Class}='Video',LEFT({MIME_Type}&'',6)='video/'),{GoogleDriveFileID}!='')"
  ) {
    const minBytes = Math.ceil(95.36 * 1024 * 1024);
    filter = `active=eq.true&file_size_bytes=gt.${minBytes}`
      + "&google_drive_file_id=neq.&or=(media_class.eq.Video,mime_type.like.video/*)";
  } else if (transferMatch) {
    filter = `metadata->>studio_transfer_id=eq.${encodeURIComponent(transferMatch[2])}`;
  } else if (nameMatch) {
    filter = `asset_name=ilike.${encodeURIComponent(nameMatch[2])}`;
  } else if (driveMatch) {
    filter = `google_drive_file_id=eq.${encodeURIComponent(driveMatch[2])}`;
  } else if (viewFilter && !cleaned) {
    // Catalog view with no formula (listMusic Music view).
    filter = viewFilter;
  } else {
    return null;
  }
  if (viewFilter && cleaned) filter = `${viewFilter}&${filter}`;
  const rows = await supabaseRest(
    withSupabaseEgressLane(env, "media_formula"),
    `media_assets?${filter}&select=${MEDIA_LIBRARY_SELECT}&order=created_at.desc.nullslast&limit=${cap}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.map(airtableShapedLibraryAssetFromSupabase).filter((row) => row?.id);
}

/** Ops oversized video lane — Active video > ~95.36 MB with a Drive file id. */
export async function listSupabaseOversizedMedia(env, { limit = 50 } = {}) {
  if (!studioSupabaseConfigured(env)) return null;
  const cap = Math.max(1, Math.min(100, Number(limit) || 50));
  const minBytes = Math.ceil(95.36 * 1024 * 1024);
  const rows = await supabaseRest(
    withSupabaseEgressLane(env, "media_oversized"),
    `media_assets?active=eq.true&file_size_bytes=gt.${minBytes}`
      + `&google_drive_file_id=neq.&or=(media_class.eq.Video,mime_type.like.video/*)`
      + `&select=${MEDIA_LIBRARY_SELECT}&order=file_size_bytes.desc.nullslast&limit=${cap}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.map(airtableShapedLibraryAssetFromSupabase).filter((row) => row?.id);
}

/**
 * Idea Candidates lanes used by autonomous/ready-production discovery.
 * Fields live in payload; status/title are top-level columns.
 */
export async function listSupabaseIdeaLane(env, { lane, limit = 100 } = {}) {
  if (!studioSupabaseConfigured(env)) return null;
  // Photo-wait fair queue scans up to 2000 lean rows.
  const cap = Math.max(1, Math.min(2000, Number(limit) || 100));
  const select = "airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,content_profiles(airtable_record_id)" + ideaProductionModeSelect(env);
  let filter = "or=(payload->>Test_Run_ID.is.null,payload->>Test_Run_ID.eq.)";
  if (lane === "ready_production" || lane === "photo_ready") {
    if (productionModeRoutingEnabled(env)) {
      assertManualListSchemaReady(env);
      // Only dispatch discovery: do not filter Home, photo-wait or QA reads.
      // Legacy rows retain their existing gates; manual opt-in is excluded.
      filter += "&or=(production_mode.is.null,production_mode.neq.manual)";
    }
    if (lane === "ready_production" && productionModeRoutingEnabled(env)) {
      // Candidate Save retires photo-wait to Not Needed; include only the
      // typed automatic selected-media lane for downstream strict validation.
      filter += `&or=(payload->>Studio_Photo_Wait_Status.eq.Ready,and(payload->>Studio_Photo_Wait_Status.eq.${encodeDeskFilterValue("Not Needed")},production_mode.eq.automatic,production_source.eq.idea,payload->>Studio_Candidate_Manual_Selection.eq.true))`;
    } else filter += `&payload->>Studio_Photo_Wait_Status=eq.${encodeDeskFilterValue("Ready")}`;
    filter += "&or=(payload->>Promoted_Content_Record_ID.is.null,payload->>Promoted_Content_Record_ID.eq.)";
    filter += "&status=neq.On Hold&status=neq.Rejected";
    if (lane === "ready_production") filter += "&status=neq.Promoted";
  } else if (lane === "photo_waiting") {
    filter += `&payload->>Studio_Photo_Wait_Status=eq.${encodeDeskFilterValue("Waiting")}`;
    // Ideas waiting for the user's tick are skipped, so they must not hold queue slots (#6221).
    if (productionModeRoutingEnabled(env)) filter += "&or=(payload->>Studio_Waits_For_Tick.is.null,payload->>Studio_Waits_For_Tick.neq.true,production_mode.is.null,production_mode.neq.manual)";
    filter += "&or=(payload->>Promoted_Content_Record_ID.is.null,payload->>Promoted_Content_Record_ID.eq.)";
    filter += "&status=neq.On Hold";
  } else if (lane === "photo_quality") {
    filter += "&or=(payload->>Promoted_Content_Record_ID.is.null,payload->>Promoted_Content_Record_ID.eq.)";
    filter += "&status=neq.On Hold&status=neq.Rejected&status=neq.Promoted";
  } else if (lane === "autonomous_open") {
    // Match AUTONOMOUS_OPEN_IDEAS_FORMULA — Ideas UI treats Promoted as
    // in-production even when Promoted_Content_Record_ID is blank.
    filter += "&or=(payload->>Promoted_Content_Record_ID.is.null,payload->>Promoted_Content_Record_ID.eq.)";
    filter += "&status=neq.On Hold&status=neq.Rejected&status=neq.Promoted";
  } else if (lane === "photo_unconfigured") {
    // autoListenOpenPhotoIdeas — wait blank, no promote links, no production config.
    filter += "&or=(payload->>Studio_Photo_Wait_Status.is.null,payload->>Studio_Photo_Wait_Status.eq.)";
    filter += "&or=(payload->>Promoted_Content_Record_ID.is.null,payload->>Promoted_Content_Record_ID.eq.)";
    filter += "&status=in.(Generated,Sent%20for%20Review)";
    for (const field of [
      "Production_Content_Type",
      "Production_Carousel_Image_Mode",
      "Production_Carousel_Slide_Count_Mode",
      "Production_Carousel_Slide_Count",
      "Production_Carousel_Slide_Count_Min",
      "Production_Carousel_Slide_Count_Max",
    ]) {
      filter += `&or=(payload->>${field}.is.null,payload->>${field}.eq.)`;
    }
  } else {
    throw new Error("Unknown idea lane");
  }
  const rows = await supabaseRest(
    env,
    `idea_candidates?${filter}&select=${select}&order=created_at.asc.nullslast&limit=${cap}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  let openIdeaIds = null;
  if (lane === "photo_unconfigured") {
    // Payload link bags stay empty under Phase 6 SoR; use the FK so auto-listen
    // does not keep minting Draft Production Requests for the same Idea.
    openIdeaIds = await listSupabaseIdeaIdsWithOpenProductionRequests(
      env,
      rows.map((row) => row?.airtable_record_id).filter(Boolean),
    ).catch(() => null);
  }
  return rows
    .map((row) => airtableShapedIdeaFromSupabase(flattenIdeaRow(row)))
    .filter((row) => {
      if (!row?.id) return false;
      if (lane === "autonomous_open") return true;
      const items = row.fields?.["Content Items"];
      if (Array.isArray(items) && items.length) return false;
      if (lane === "photo_unconfigured") {
        const requests = row.fields?.["Production Requests"];
        if (Array.isArray(requests) && requests.length) return false;
        if (openIdeaIds instanceof Set && openIdeaIds.has(row.id)) return false;
      }
      return true;
    });
}

/**
 * GET /api/music Supabase path. Returns Airtable-shaped Music role rows.
 * Prefer favorites then name; caller applies sortMusicRecords + mapMusic.
 */
export async function listSupabaseMusicRecords(env, { limit = 100, ids = null } = {}) {
  if (Array.isArray(ids) && ids.length) {
    const unique = [...new Set(ids.map((id) => String(id || "").trim()).filter(Boolean))];
    const records = [];
    for (let i = 0; i < unique.length; i += 40) {
      const batch = unique.slice(i, i + 40);
      const orParts = batch.map((id) => `airtable_record_id.eq.${id}`).join(",");
      const rows = await supabaseRest(
        withSupabaseEgressLane(env, "media_music_ids"),
        `media_assets?or=(${orParts})&asset_role=eq.Music&select=${MEDIA_MUSIC_SELECT}&limit=${batch.length}`,
      );
      for (const row of rows || []) {
        if (row?.airtable_record_id) records.push(airtableShapedMusicFromSupabase(row));
      }
    }
    return { records, read_source: "supabase" };
  }

  const capped = Math.max(1, Math.min(500, Number(limit) || 100));
  // Airtable merges view + uploaded slices (up to 2× limit). Pull a wider
  // Music-role page so studio-library uploads missing from the view still appear.
  const fetchLimit = Math.min(500, Math.max(capped, capped * 2));
  const rows = await supabaseRest(
    withSupabaseEgressLane(env, "media_music_list"),
    `media_assets?asset_role=eq.Music&select=${MEDIA_MUSIC_SELECT}`
      + `&order=studio_favorite.desc,asset_name.asc.nullslast&limit=${fetchLimit}`,
  );
  const records = (rows || [])
    .filter((row) => row?.airtable_record_id)
    .map(airtableShapedMusicFromSupabase);
  return { records, read_source: "supabase" };
}

export function airtableShapedIdeaFromSupabase(row) {
  const bag = isPlainObject(row.payload) ? row.payload : {};
  const profileId = row.content_profile_airtable_id || bag.content_profile_airtable_id || null;
  const fields = projectIdeaProductionMode(row, bag);
  delete fields.content_profile_airtable_id;
  fields.Candidate_ID = bag.Candidate_ID ?? null;
  fields.Candidate_Title = row.candidate_title || bag.Candidate_Title || null;
  fields.Idea_Summary = row.idea_summary || bag.Idea_Summary || null;
  fields.Candidate_Status = row.status || bag.Candidate_Status || null;
  fields.Content_Profile = profileId ? [profileId] : (Array.isArray(bag.Content_Profile) ? bag.Content_Profile : []);
  fields["Content Items"] = Array.isArray(bag["Content Items"]) ? bag["Content Items"] : [];
  fields["Production Requests"] = Array.isArray(bag["Production Requests"]) ? bag["Production Requests"] : [];
  fields.Promoted_Content_Record_ID = bag.Promoted_Content_Record_ID || null;
  fields.Create_Date = bag.Create_Date || row.created_at || null;
  fields.Studio_Photo_Wait_Status = bag.Studio_Photo_Wait_Status || null;
  fields.Production_Notes = bag.Production_Notes || null;
  fields.Production_Config_Notes = bag.Production_Config_Notes || null;
  return {
    id: row.airtable_record_id,
    revision: row.updated_at || null,
    createdTime: bag.Create_Date || row.created_at || undefined,
    fields,
  };
}

export function airtableShapedProductionRequestFromSupabase(row) {
  const bag = isPlainObject(row.publish_status) ? row.publish_status : {};
  const ideaId = bag.idea_candidate_airtable_id
    || row.idea_candidates?.airtable_record_id
    || (Array.isArray(bag.Idea_Candidate) ? firstLink(bag.Idea_Candidate) : null)
    || null;
  const contentId = bag.promoted_content_airtable_id || null;
  const profileId = bag.content_profile_airtable_id || row.content_profile_airtable_id || null;
  const orgId = firstLink(bag.Organization) || row.organizations?.airtable_record_id || null;
  const brandId = firstLink(bag.Brand) || row.brands?.airtable_record_id || null;
  const masterAssets = Array.isArray(row.master_assets) ? row.master_assets : [];
  const masterCount = bag.Studio_Master_Asset_Count ?? masterAssets.length;
  let jobJson = row.production_job;
  if (jobJson && typeof jobJson === "object") {
    try { jobJson = JSON.stringify(jobJson); } catch { jobJson = ""; }
  }
  let planJson = "";
  if (row.output_plan && typeof row.output_plan === "object") {
    try { planJson = JSON.stringify(row.output_plan); } catch { planJson = ""; }
  } else if (typeof bag.Studio_Output_Plan_JSON === "string") {
    planJson = bag.Studio_Output_Plan_JSON;
  }
  let variantJson = "";
  if (row.variant_manifest && typeof row.variant_manifest === "object") {
    try { variantJson = JSON.stringify(row.variant_manifest); } catch { variantJson = ""; }
  } else if (typeof bag.Studio_Variant_Manifest_JSON === "string") {
    variantJson = bag.Studio_Variant_Manifest_JSON;
  }
  return {
    id: row.airtable_record_id,
    createdTime: bag.Created_At || row.created_at || undefined,
    fields: {
      Production_Request_ID: row.production_request_id || bag.Production_Request_ID || null,
      Request_Status: row.request_status || null,
      Production_Notes: row.production_notes || null,
      Studio_Production_Job_JSON: typeof jobJson === "string" ? jobJson : (bag.Studio_Production_Job_JSON || ""),
      Studio_Variant_Status: row.variant_status || bag.Studio_Variant_Status || null,
      Studio_Output_Plan_Status: row.output_plan_status || bag.Studio_Output_Plan_Status || null,
      Studio_Output_Plan_JSON: planJson || null,
      Studio_Variant_Manifest_JSON: variantJson || null,
      Studio_Variant_Updated_At: bag.Studio_Variant_Updated_At || null,
      Studio_Master_Assets_JSON: JSON.stringify(masterAssets),
      Studio_Master_Asset_Status: row.master_asset_status || bag.Studio_Master_Asset_Status || null,
      Studio_Master_Asset_Count: masterCount,
      Selected_Music_Asset: Array.isArray(bag.Selected_Music_Asset) ? bag.Selected_Music_Asset : [],
      Studio_Master_Media_Assets: Array.isArray(bag.Studio_Master_Media_Assets)
        ? bag.Studio_Master_Media_Assets
        : [],
      // Supabase never kept this choice. A Vibe Cut always has a thumbnail, and its
      // upload is refused without it, so every saved Vibe Cut could never get its video.
      Thumbnail_Mode: bag.Thumbnail_Mode || (/\bez-input=vibe-cut\b/.test(row.production_notes || "") ? "Yes" : null),
      Background_Music_Mode: bag.Background_Music_Mode || null,
      Voiceover_Mode: bag.Voiceover_Mode || null,
      Voice_ID: bag.Voice_ID ?? null,
      Voice_Name: bag.Voice_Name ?? null,
      Script_Mode: bag.Script_Mode || null,
      Requested_Script: bag.Requested_Script || null,
      Caption_Mode: bag.Caption_Mode || null,
      Requested_Caption: bag.Requested_Caption || null,
      Video_Duration_Seconds: bag.Video_Duration_Seconds ?? null,
      Voiceover_Duration_Seconds: bag.Voiceover_Duration_Seconds ?? null,
      Music_Start_Seconds: bag.Music_Start_Seconds ?? null,
      Voiceover_Tail_Seconds: bag.Voiceover_Tail_Seconds ?? null,
      Video_Clip_Count_Mode: bag.Video_Clip_Count_Mode || null,
      Video_Clip_Count_Exact: bag.Video_Clip_Count_Exact ?? null,
      Active: bag.Active !== false,
      Master_Content_Type: bag.Master_Content_Type || null,
      Target_Platforms: Array.isArray(bag.Target_Platforms) ? bag.Target_Platforms : [],
      Requested_Title: row.requested_title || bag.Requested_Title || null,
      Organization: orgId ? [orgId] : [],
      Brand: brandId ? [brandId] : [],
      Idea_Candidate: ideaId ? [ideaId] : [],
      Promoted_Content_Item: contentId ? [contentId] : [],
      Content_Profile: profileId ? [profileId] : [],
      Created_By: Array.isArray(bag.Created_By) ? bag.Created_By : [],
      Created_At: bag.Created_At || row.created_at || null,
      Updated_At: bag.Updated_At || row.updated_at || null,
      Test_Run_ID: bag.Test_Run_ID || null,
      Submitted_At: bag.Submitted_At || null,
      Studio_Production_Handoff_Receipt: bag.Studio_Production_Handoff_Receipt || null,
      Studio_Direct_Upload_Acceptance: bag.Studio_Direct_Upload_Acceptance || null,
      Studio_Direct_Arming_Receipt: bag.Studio_Direct_Arming_Receipt || null,
      Studio_Approval_Recovery_Error: bag.Studio_Approval_Recovery_Error || null,
      Studio_Approval_Recovery_Last_Attempt_At: bag.Studio_Approval_Recovery_Last_Attempt_At || null,
    },
  };
}

export async function resolveSupabaseProfileId(env, airtableProfileId, options = {}) {
  const id = String(airtableProfileId || "").trim();
  if (!id) return null;
  const rows = await supabaseRest(
    env,
    `content_profiles?airtable_record_id=eq.${encodeURIComponent(id)}&select=id,airtable_record_id&limit=1`,
    {
      signal: options?.signal || null,
      headers: options?.headers || {},
    },
  );
  return Array.isArray(rows) && rows[0]?.id ? rows[0].id : null;
}

const OUTPUT_SELECT = [
  "publish_hold_reason",
  "publish_hold_source",
  "id",
  "airtable_record_id",
  "output_number",
  "content_item_id",
  "content_profile_id",
  "platform",
  "format",
  "platform_output_type",
  "studio_output_type",
  "aspect_ratio",
  "output_status",
  "render_status",
  "review_status",
  "publish_status",
  "publish_method",
  "do_not_publish",
  "test_run_id",
  "output_title",
  "output_caption",
  "output_hashtags",
  "thumbnail_url",
  "final_file_url",
  "publish_asset_url",
  "studio_preview_url",
  "platform_post_url",
  "scheduled_post_date",
  "studio_scheduled_at",
  "youtube_scheduled_publish_at",
  "published_at",
  "remotion_job_id",
  "selected_clip_count",
  "publish_next_retry_at",
  "youtube_stage",
  "tiktok_draft_status",
  "auto_publish_enabled",
  "tiktok_draft_type",
  "asset_aspect_family",
  "image_count",
  "image_output_selected",
  "fb_publish_status",
  "fb_image_publish_mode",
  "studio_effective_voiceover_mode",
  "studio_effective_background_music_mode",
  "publish_retry_eligible",
  "ig_carousel_status",
  "ig_carousel_next_retry_at",
  "ig_carousel_child_count",
  "ig_carousel_children_ready_count",
  "assets_ready_count",
  "asset_set_revision",
  "tiktok_9x16_ready_count",
  "fb_resolved_publish_mode",
  "error_messages",
  "created_at",
  "updated_at",
  "content_items(airtable_record_id,content_number,content_title)",
  "content_profiles(airtable_record_id)",
].join(",");

// Management scans classify and heal from operational receipt keys. The three
// historical documents Home already strips can be tens of megabytes and are
// not inputs to Past Due, Failure, or In Production recovery. Exact action
// reads keep OUTPUT_SELECT. Factory review still needs a compact preflight.
const HOME_LEAN_OUTPUT_SELECT = OUTPUT_SELECT.replace(
  ",error_messages,",
  ",error_messages:studio_home_overview_error_messages,",
);
const MANAGEMENT_OUTPUT_SELECT = OUTPUT_SELECT.replace(
  ",error_messages,",
  ",error_messages:studio_management_scan_error_messages,",
);

// Factory Quality Agent scans potentially thousands of rows. Avoid pulling
// render/media fields and long text for each candidate page. Keep every status,
// schedule, receipt, ID and JSON evidence field used by the canonical Home
// classification; linked profile/content IDs remain available for navigation.
export const QA_CENSUS_OUTPUT_SELECT = OUTPUT_SELECT.split(",").filter((field) =>
  !new Set([
    "output_caption", "output_hashtags", "thumbnail_url", "studio_preview_url",
    "remotion_job_id", "selected_clip_count", "asset_aspect_family",
    "image_output_selected", "fb_image_publish_mode",
    "studio_effective_voiceover_mode", "studio_effective_background_music_mode",
    "asset_set_revision", "tiktok_9x16_ready_count", "assets_ready_count",
  ]).has(field)).join(",").replace(
    ",error_messages,",
    ",error_messages:studio_home_overview_error_messages,",
  ) + ",publish_hold_actor,publish_hold_set_at,publish_hold_released_at";
// These three scalar hold-generation fields are used only by the existing
// QA census, to recognize exact audited owner retirements. No extra request.

// Home omits hashtags and content-item joins (those blew the 26s overview
// budget). Package-evidence scalars MUST stay: Awaiting Approval uses the same
// Factory Needs eyes gate (caption + CDN final/preview/cover + selected count).
// Omitting them made every Ready for Review row fail formalFactoryApprovalReady
// after #2030, so Overview showed 0 while Factory Needs eyes still showed 14.
const OVERVIEW_OUTPUT_SELECT = [
  "airtable_record_id",
  "output_number",
  "content_profile_id",
  "platform",
  "format",
  "platform_output_type",
  "studio_output_type",
  "aspect_ratio",
  "output_status",
  "render_status",
  "review_status",
  "publish_status",
  "publish_method",
  "do_not_publish",
  "test_run_id",
  "output_title",
  "output_caption",
  "thumbnail_url",
  "final_file_url",
  "studio_preview_url",
  "selected_clip_count",
  "platform_post_url",
  "scheduled_post_date",
  "studio_scheduled_at",
  "youtube_scheduled_publish_at",
  "published_at",
  "remotion_job_id",
  // Typed TikTok draft column — often absent from error_messages after lean stamps.
  // Home Manual Action needs it when Manual_Completion_Status is also missing.
  "tiktok_draft_status",
  // Home Past Due calendar excludes typed publish_hold_reason. Omitting this
  // column made held tips keep inflating Approved Past Due after SoR unheld hit 0.
  "publish_hold_reason",
  // #3096: Home must not mistake untouched auto-approved outputs for manual holds.
  "auto_publish_enabled",
  // Keep the same typed publisher/readiness evidence as the canonical QA
  // census; a missing projection must not change a derived exception state.
  "publish_asset_url", "publish_next_retry_at", "publish_retry_eligible",
  "youtube_stage", "tiktok_draft_type", "image_count", "image_output_selected",
  "fb_publish_status", "ig_carousel_status", "ig_carousel_next_retry_at",
  "ig_carousel_child_count", "ig_carousel_children_ready_count", "fb_resolved_publish_mode",
  // Only Home uses the canonical server-side read projection; no receipt is mutated.
  // #5098: the Home-only projection also drops 10 large receipts no Home/overview
  // path reads (home-dashboard-error-messages-5098.test.mjs guards this).
  "error_messages:studio_home_dashboard_error_messages",
  "created_at",
].join(",");

const OVERVIEW_IDEA_SELECT = [
  "airtable_record_id",
  "content_profile_id",
  "status",
  "promoted:payload-%3E%3EPromoted_Content_Record_ID",
  "content_items:payload-%3EContent%20Items",
].join(",");

/** Home Ideas: exclude already-promoted candidates at the PostgREST source.
 * Filter on real columns / JSON paths — select aliases like `promoted:` are not
 * valid PostgREST filter targets.
 */
const OVERVIEW_OPEN_IDEA_FILTER = [
  "or=(status.is.null,status.neq.Promoted)",
  "or=(payload-%3E%3EPromoted_Content_Record_ID.is.null,payload-%3E%3EPromoted_Content_Record_ID.eq.)",
].join("&");

const CONTENT_SELECT = [
  "id",
  "airtable_record_id",
  "content_number",
  "content_title",
  "content_status",
  "content_profile_id",
  "primary_location",
  "voiceover_status",
  "thumbnail_url",
  "created_at",
  "extras",
  "content_profiles(airtable_record_id)",
].join(",");

const IDEA_SELECT = [
  "id",
  "airtable_record_id",
  "content_profile_id",
  "candidate_title",
  "idea_summary",
  "status",
  "payload",
  "created_at",
  "updated_at",
  "content_profiles(airtable_record_id)",
].join(",");

const REQUEST_SELECT = [
  "id",
  "airtable_record_id",
  "production_request_id",
  "organization_id",
  "brand_id",
  "idea_candidate_id",
  "request_status",
  "requested_title",
  "production_notes",
  "master_asset_status",
  "output_plan_status",
  "variant_status",
  "master_assets",
  "output_plan",
  "variant_manifest",
  "production_job",
  "publish_status",
  "created_at",
  "updated_at",
  "organizations(airtable_record_id)",
  "brands(airtable_record_id)",
  "idea_candidates(airtable_record_id)",
].join(",");

// Factory only renders job state, request identity, status and links. It never
// reads master assets, the output plan or the variant manifest from this pack.
// Keep the legacy status bag and current job intact for admission/pause parity.
const FACTORY_ACTIVE_REQUEST_SELECT = REQUEST_SELECT.split(",")
  .filter(field => !["master_assets","output_plan","variant_manifest"].includes(field)).join(",");
// Historical review parents contribute only their identity, title and promoted-content link.
const FACTORY_REVIEW_PARENT_SELECT = "airtable_record_id,production_request_id,requested_title,publish_status";

function flattenOutputRow(row) {
  return {
    ...row,
    content_item_airtable_id: row.content_items?.airtable_record_id || null,
    content_number: row.content_items?.content_number ?? null,
    content_title: row.content_items?.content_title || null,
    content_profile_airtable_id: row.content_profiles?.airtable_record_id || null,
  };
}

function flattenContentRow(row) {
  return {
    ...row,
    content_profile_airtable_id: row.content_profiles?.airtable_record_id || null,
  };
}

function flattenIdeaRow(row) {
  return {
    ...row,
    content_profile_airtable_id: row.content_profiles?.airtable_record_id || null,
  };
}


/**
 * Exact Home Past Due / Failed Pipeline drill-down candidates, Supabase only.
 * Server-side filtering reduces work; the shared Home classifier is the final
 * authority. No provider writes, Airtable requests, or side-effect purges.
 */
export function supabaseFocusedExceptionFilter(mode, nowIso) {
  const modes = ["approved_exceptions", "approved_past_due", "approved_missing_date", "failed", "held_past_due", "unconfirmed"];
  if (!modes.includes(mode)) throw new Error("Unknown Home exception mode");
  const base = "test_run_id=is.null";
  if (mode === "failed") {
    // Failed can be derived from any of these four statuses in mapOutput.
    return base + "&or=(output_status.eq.Failed,render_status.eq.Failed,"
      + "publish_status.eq.Failed,error_messages->>Studio_State.eq.Failed)";
  }
  const clock = String(nowIso || "");
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}/.test(clock)
    || !Number.isFinite(Date.parse(clock))) throw new Error("Invalid Home snapshot clock");
  const due = encodeDeskFilterValue(clock);
  const approved = base + "&review_status=eq.Approved&do_not_publish=eq.false";
  if (mode === "approved_past_due") return approved + "&scheduled_post_date=lte." + due;
  // Both parked buckets exclude published rows, so never transfer that history.
  if (mode === "held_past_due") return approved + "&published_at=is.null&scheduled_post_date=lte." + due;
  // Unconfirmed is a stage, not a date: a rebooked row can still be unconfirmed.
  if (mode === "unconfirmed") return approved + "&published_at=is.null&platform=in.(Facebook,Instagram)&or=(scheduled_post_date.lte." + due
    + ",error_messages->>Publish_Error_Stage.in.(FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING,AP1_IGS_PUBLISHED_UNVERIFIED))";
  if (mode === "approved_missing_date") return approved + "&scheduled_post_date=is.null";
  return approved + "&or=(scheduled_post_date.is.null,scheduled_post_date.lte." + due + ")";
}

export async function listSupabaseFocusedExceptionOutputs(env, {
  profileAirtableId, mode, nowIso = new Date().toISOString(),
} = {}) {
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase Home exception source unavailable");
  const profileId = await resolveSupabaseProfileId(env, profileAirtableId);
  if (!profileId) throw new Error("Supabase Home exception profile missing");
  const filter = supabaseFocusedExceptionFilter(mode, nowIso);
  const pageSize = 100;
  const maxCandidates = 5000;
  const all = [];
  const seen = new Set();
  let complete = false;
  for (let offset = 0; offset < maxCandidates; offset += pageSize) {
    const page = await supabaseRest(withSupabaseEgressLane(env, "lean_focused_exception"), "platform_outputs?content_profile_id=eq."
      + encodeURIComponent(profileId) + "&" + filter
      + "&select=" + HOME_LEAN_OUTPUT_SELECT
      + "&order=output_number.desc.nullslast,airtable_record_id.asc"
      + "&limit=" + pageSize + "&offset=" + offset);
    if (!Array.isArray(page)) throw new Error("Supabase Home exception page unavailable");
    for (const row of page) {
      if (!row?.airtable_record_id) throw new Error("Supabase Home exception record lacks stable identity");
      if (seen.has(row.airtable_record_id)) throw new Error("Supabase Home exception scan duplicated identity");
      seen.add(row.airtable_record_id);
      all.push(airtableShapedOutputFromSupabase(flattenOutputRow(row)));
    }
    if (page.length < pageSize) { complete = true; break; }
  }
  if (!complete) throw new Error("Supabase Home exception scan hit full-census safety limit");
  return stripDeletedDuplicateOutputRecords(all);
}

/**
 * Profile-scoped Manual Action candidates for Pipeline rescue + Home click-through.
 * Mirrors the Airtable loadManualActionPipelineOutputs formula against typed
 * columns + error_messages bag fields. Callers still run mapOutput /
 * studio_state === "Manual Action Required" for the final badge gate.
 */
export async function listSupabaseManualActionOutputs(env, { profileAirtableId, limit = 100, strict = false } = {}) {
  const profileId = await resolveSupabaseProfileId(env, profileAirtableId);
  if (!profileId) {
    if (strict) throw new Error("Manual action profile unavailable");
    return [];
  }
  const capped = Math.max(1, Math.min(500, Number(limit) || 100));
  const manualPublish = encodeDeskLogicValue("Manual Publish Required");
  const musicManual = encodeDeskLogicValue("Manual Action Required");
  const completionRequired = encodeDeskLogicValue("Required");
  const published = encodeDeskLogicValue("Published");
  const publishedPrivately = encodeDeskLogicValue("Published Privately");
  const skipped = encodeDeskLogicValue("Skipped");
  const manualFlags = [
    `publish_status.eq.${manualPublish}`,
    "tiktok_draft_status.ilike.*Manual Action*",
    "tiktok_draft_status.ilike.*Manual Fallback*",
    "tiktok_draft_status.ilike.*Manual Completion Received*",
    `error_messages->>Manual_Completion_Status.eq.${completionRequired}`,
    `error_messages->>Music_Status.eq.${musicManual}`,
    "error_messages->>Manual_Fallback_Required.eq.true",
    "error_messages->>Manual_Fallback_Required.eq.1",
  ].join(",");
  const openStatus = `or=(output_status.is.null,and(output_status.neq.${published},output_status.neq.${skipped}))`;
  const openPublish = `or=(publish_status.is.null,and(publish_status.neq.${published},publish_status.neq.${publishedPrivately}))`;
  const blankPost = "or=(platform_post_url.is.null,platform_post_url.eq.)";
  const blankManualUrl = blankErrorMessage("Manual_Published_URL");
  const path = `platform_outputs?content_profile_id=eq.${profileId}`
    + "&do_not_publish=eq.false&test_run_id=is.null"
    + `&${openStatus}&${openPublish}&${blankPost}&${blankManualUrl}`
    + `&or=(${manualFlags})`
    + `&select=${HOME_LEAN_OUTPUT_SELECT}&order=output_number.desc.nullslast,id.asc&limit=${capped}`;
  let rows = [];
  try {
    if (strict) {
      // Focused owner queue cannot silently return an empty or truncated
      // census. Read deterministic bounded pages; fail visibly if incomplete.
      for (let offset = 0; offset < 2000; offset += capped) {
        const page = await supabaseRest(withSupabaseEgressLane(env, "lean_manual_action"), path + "&offset=" + offset);
        if (!Array.isArray(page)) throw new Error("Manual action census unavailable");
        rows.push(...page);
        if (page.length < capped) break;
        if (offset + capped >= 2000) throw new Error("Manual action census exceeds safe scan budget");
      }
    } else {
      rows = await supabaseRest(withSupabaseEgressLane(env, "lean_manual_action"), path);
    }
  } catch (error) {
    if (strict) throw error;
    console.warn("supabase manual-action scan failed", error);
    return [];
  }
  return stripDeletedDuplicateOutputRecords(
    (rows || []).map((row) => airtableShapedOutputFromSupabase(flattenOutputRow(row))).filter((row) => row?.id),
  );
}

/**
 * #2531: complete, profile-scoped Pipeline history via deterministic Supabase
 * pages. Never apply the calendar's schedule-week filter to this inventory.
 * The cursor is a numeric offset; the caller must walk until has_more=false.
 */
export function pipelineLocalMidnightUtc(day, zone) {
    const target = Date.parse(day + "T00:00:00Z");
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    });
    let utc = target;
    for (let attempt = 0; attempt < 3; attempt++) {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(utc))
        .filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
      const observed = Date.UTC(parts.year, parts.month - 1, parts.day,
        parts.hour, parts.minute, parts.second);
      utc += target - observed;
    }
    return new Date(utc).toISOString();
}

export async function listSupabasePipelineContentPage(env, {
  profileAirtableId, offset = 0, limit = 10, createdFrom = "", createdTo = "",
} = {}) {
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase Pipeline unavailable");
  const profileId = await resolveSupabaseProfileId(env, profileAirtableId);
  if (!profileId) throw new Error("Supabase Pipeline profile missing");
  const skip = Math.max(0, Math.floor(Number(offset) || 0));
  const size = Math.max(1, Math.min(50, Math.floor(Number(limit) || 10)));
  for (const date of [createdFrom, createdTo]) {
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date + "T00:00:00Z")) || new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date)) {
      throw new Error("Invalid creation date");
    }
  }
  if (createdFrom && createdTo && createdFrom > createdTo) throw new Error("Creation date range is reversed");
  // Resolve the profile's market to its IANA zone; never treat local calendar
  // days as UTC days (DST boundaries can have 23 or 25 hours).
  const profileRows = await supabaseRest(withSupabaseEgressLane(env, "lean_content_page"),
    `content_profiles?id=eq.${profileId}&select=profile_name,market_name&limit=1`);
  const market = String(profileRows?.[0]?.market_name || profileRows?.[0]?.profile_name || "").toLowerCase();
  const zone = /los angeles|\bla\b/.test(market) ? "America/Los_Angeles"
    : /chicago/.test(market) ? "America/Chicago"
    : /miami|new york|nyc/.test(market) ? "America/New_York" : null;
  if (!zone) throw new Error("Pipeline profile timezone unavailable");
  const localMidnightUtc = (day) => pipelineLocalMidnightUtc(day, zone);
  let filter = `content_profile_id=eq.${profileId}`;
  if (createdFrom) filter += `&created_at=gte.${encodeURIComponent(localMidnightUtc(createdFrom))}`;
  if (createdTo) {
    const nextDay = new Date(Date.parse(createdTo + "T00:00:00Z") + 86400000)
      .toISOString().slice(0, 10);
    filter += `&created_at=lt.${encodeURIComponent(localMidnightUtc(nextDay))}`;
  }
  const contents = await supabaseRest(withSupabaseEgressLane(env, "lean_content_page"),
    `content_items?${filter}&select=id,airtable_record_id,content_number,content_title,created_at,production_request_id,platform_output_count`
    + `&order=content_number.desc.nullslast,id.desc&limit=${size + 1}&offset=${skip}`);
  const page = (contents || []).slice(0, size);
  const requestIds = [...new Set(page.map(row => row.production_request_id).filter(Boolean))];
  const requestById = new Map();
  const planProgressByRequest = new Map();
  if (requestIds.length) {
    const requestRows = await supabaseRest(withSupabaseEgressLane(env, "lean_content_page"),
      `production_requests?id=in.(${requestIds.join(",")})&select=id,request_status,production_job,airtable_record_id&limit=${requestIds.length}`);
    for (const row of requestRows || []) requestById.set(row.id, row);
    const planRows = await supabaseRest(withSupabaseEgressLane(env, "lean_content_page"),
      `production_request_outputs?production_request_id=in.(${requestIds.join(",")})&enabled=eq.true`
      + `&select=production_request_id,platform_output_id&limit=500`);
    for (const row of planRows || []) {
      const progress = planProgressByRequest.get(row.production_request_id) || { planned_count:0, created_count:0 };
      progress.planned_count += 1;
      if (row.platform_output_id) progress.created_count += 1;
      planProgressByRequest.set(row.production_request_id, progress);
    }
  }
  const contentByAirtableId = new Map(page.filter(c => c.airtable_record_id).map(c => [
    c.airtable_record_id, { id: c.airtable_record_id, createdTime: c.created_at,
      fields: { Content_ID: c.content_number, Content_Title: c.content_title } },
  ]));
  const uuids = page.map(c => c.id);
  let outputs = [];
  if (uuids.length) {
    // Query every output of the selected content IDs, not a fixed output count per page.
    // Fail closed on unusually large groups rather than silently truncate them.
    const rows = await supabaseRest(withSupabaseEgressLane(env, "lean_content_page"),
      `platform_outputs?content_item_id=in.(${uuids.join(",")})&test_run_id=is.null`
      + `&select=${HOME_LEAN_OUTPUT_SELECT}&order=output_number.desc.nullslast,id.desc&limit=2001`);
    if (rows.length > 2000) throw new Error("Pipeline content page exceeds output safety bound");
    outputs = rows.map(flattenOutputRow).map(airtableShapedOutputFromSupabase);
  }
  // A cancelled, never-created duplicate is not active production. Preserve
  // cancelled parents with any historical outputs, and advance the raw page
  // cursor even when an inactive duplicate is omitted.
  const activePage = page.filter(c => requestById.get(c.production_request_id)?.request_status !== "Cancelled"
    || Number(c.platform_output_count || 0)>0
    || outputs.some(o => o.fields?.Content_Item?.includes(c.airtable_record_id)));
  return {
    records: outputs, contentByAirtableId,
    content_ids: activePage.map(c => c.content_number),
    // Include content without generated outputs so a 10-ID page really shows 10 groups.
    content_groups: activePage.map(c => {
      const request = requestById.get(c.production_request_id) || null;
      const progress = planProgressByRequest.get(c.production_request_id) || {
        planned_count:0, created_count:Number(c.platform_output_count || 0),
      };
      const step = String(request?.production_job?.step || "").trim().toLowerCase();
      const state = progress.planned_count > 0 && progress.created_count >= progress.planned_count
        ? "Created" : ["blocked","escalated"].includes(step) ? "Blocked" : "Creating";
      return { id: c.airtable_record_id || c.id,
        content_id: c.content_number, title: c.content_title, created_at: c.created_at,
        production_request_record_id: request?.airtable_record_id || null,
        platform_output_progress: { ...progress, state, job_step:step || null,
          error:String(request?.production_job?.error || "").trim() || null } };
    }),
    has_more: (contents || []).length > size,
    next_offset: (contents || []).length > size ? skip + page.length : null,
    read_source: "supabase",
  };
}

export async function listSupabasePipelineHistoryPage(env, {
  profileAirtableId, offset = 0, limit = 150,
} = {}) {
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase Pipeline history unavailable");
  const profileId = await resolveSupabaseProfileId(env, profileAirtableId);
  if (!profileId) throw new Error("Supabase Pipeline profile missing");
  const skip = Math.max(0, Math.floor(Number(offset) || 0));
  const size = Math.max(1, Math.min(200, Math.floor(Number(limit) || 150)));
  // Database-maintained approval stamp is indexed and sorted before LIMIT/OFFSET.
  // Null stamps (historical requests lacking proof) are placed last.
  const historySelect = HOME_LEAN_OUTPUT_SELECT + ",production_approved_at";
  const rows = await supabaseRest(env,
    `platform_outputs?content_profile_id=eq.${profileId}&test_run_id=is.null`
    + `&select=${historySelect}&order=production_approved_at.desc.nullslast,created_at.desc.nullslast,output_number.desc.nullslast,id.desc`
    + `&limit=${size + 1}&offset=${skip}`);
  const page = (rows || []).slice(0, size).map(flattenOutputRow);
  const contentByAirtableId = new Map();
  for (const row of page) {
    if (row.content_item_airtable_id) contentByAirtableId.set(row.content_item_airtable_id, {
      id: row.content_item_airtable_id,
      fields: { Content_ID: row.content_number, Content_Title: row.content_title },
    });
  }
  return {
    records: page.map((row) => {
      const shaped = airtableShapedOutputFromSupabase(row);
      shaped.fields.Production_Approved_At = row.production_approved_at;
      return shaped;
    }),
    contentByAirtableId,
    has_more: (rows || []).length > size,
    next_offset: (rows || []).length > size ? skip + page.length : null,
    read_source: "supabase",
  };
}

export async function listSupabasePipelineOutputs(env, { profileAirtableId, limit = 250, reviewOnly = false } = {}) {
  const profileId = await resolveSupabaseProfileId(env, profileAirtableId);
  if (!profileId) return { records: [], contentByAirtableId: new Map(), profileMissing: true };

  let filter = `content_profile_id=eq.${profileId}`;
  if (reviewOnly) {
    filter += `&do_not_publish=eq.false&or=(output_status.eq.Ready%20for%20Review,review_status.eq.Review%20Sent)&review_status=neq.Approved&output_status=neq.Approved%20for%20Publishing&output_status=neq.Published`;
  }

  const newest = await supabaseRest(withSupabaseEgressLane(env, "lean_pipeline_outputs"),
    `platform_outputs?${filter}&select=${HOME_LEAN_OUTPUT_SELECT}&order=created_at.desc.nullslast&limit=${Math.max(1, Math.min(500, Number(limit) || 250))}`,
  );

  let open = [];
  if (!reviewOnly) {
    // PostgREST `neq` excludes nulls. Ready-for-Delivery TikToks often have a
    // blank Output_Status; dropping them left Home Manual counts with an empty
    // Pipeline click-through once they aged past newest-250.
    const openStatus = "or=(output_status.is.null,and(output_status.neq.Published,output_status.neq.Cancelled))";
    const openRaw = await supabaseRest(withSupabaseEgressLane(env, "lean_pipeline_outputs"),
      `platform_outputs?content_profile_id=eq.${profileId}&do_not_publish=eq.false&${openStatus}&select=${HOME_LEAN_OUTPUT_SELECT}&order=output_number.desc.nullslast&limit=1000`,
    ).catch(() => []);
    open = (openRaw || []).filter((row) => !String(row?.test_run_id || "").trim());
  }

  // #2563: Pipeline also excludes held outputs from its normal open-output
  // scan. Resolve the exact still-held, audited Meta repairs independently;
  // a hidden/unavailable recovery set is an error, not "no work".
  let heldMetaRepairs = [];
  if (!reviewOnly) {
    const recoveryRows = await supabaseRestAll(withSupabaseEgressLane(env, "lean_pipeline_outputs"),
      `platform_outputs?content_profile_id=eq.${profileId}&do_not_publish=eq.true`
        + `&or=(platform.eq.Facebook,platform.eq.Instagram)`
        + `&error_messages->>SM_False_Changes_Requested_Recovery_2563=not.is.null`
        + `&select=${HOME_LEAN_OUTPUT_SELECT}&order=output_number.desc.nullslast`,
      { pageSize: 200, maxRows: 2000 },
    );
    if (recoveryRows.length >= 2000) {
      throw Error("Meta repair inventory exceeded Pipeline recovery scan bound");
    }
    heldMetaRepairs = recoveryRows.filter(metaReviewRecoverySourceRow);
  }

  const byId = new Map();
  for (const row of [...(newest || []), ...(open || []), ...heldMetaRepairs]) {
    if (!row?.airtable_record_id) continue;
    byId.set(row.airtable_record_id, flattenOutputRow(row));
  }
  const flat = [...byId.values()].sort((a, b) => {
    const createdDiff = Date.parse(b.created_at || "") - Date.parse(a.created_at || "");
    if (Number.isFinite(createdDiff) && createdDiff !== 0) return createdDiff;
    return Number(b.output_number || 0) - Number(a.output_number || 0);
  });
  const contentByAirtableId = new Map();
  for (const row of flat) {
    if (row.content_item_airtable_id) {
      contentByAirtableId.set(row.content_item_airtable_id, {
        id: row.content_item_airtable_id,
        fields: {
          Content_ID: row.content_number,
          Content_Title: row.content_title,
        },
      });
    }
  }
  const records = stripDeletedDuplicateOutputRecords(flat.map(airtableShapedOutputFromSupabase));
  // Number-keyed DELETE only — never the heavy airtable-id purge from the read path.
  if (flat.some((row) => deletedDuplicateOutputNumberSet.has(Number(row?.output_number || 0)))) {
    purgeOrphanDuplicateOutputNumbers(env).catch((error) => {
      console.warn("orphan output number purge failed", error);
    });
  }
  return {
    records,
    contentByAirtableId,
    profileMissing: false,
  };
}

/** Quoted phrases and a trailing plural still match the title words. */
export function pipelineTitleSearchTokens(raw) {
  const text = String(raw || "").trim().replace(/^["']+|["']+$/g, "").trim().toLowerCase();
  return text.split(/\s+/).filter((token) => token.length >= 2).map((token) => (
    token.length > 4 && token.endsWith("s") ? token.slice(0, -1) : token
  )).slice(0, 6);
}

export function pipelineTitleSearchLike(raw) {
  const tokens = pipelineTitleSearchTokens(raw);
  if (!tokens.length) return "";
  return `*${tokens.join("*")}*`;
}

/**
 * Content ID or Platform Output ID from a Pipeline search box.
 * Accepts bare digits plus light prefixes (content 1074, output 5963, #1074).
 */
export function pipelineSearchNumericId(raw) {
  const text = String(raw || "").trim().replace(/^["']+|["']+$/g, "").trim();
  if (!text) return null;
  const prefixed = /^(?:#|content(?:\s*id)?\s*|ci\s*|output(?:\s*id)?\s*|po\s*|platform(?:\s*output)?\s*)(\d{1,9})$/i.exec(text);
  if (prefixed) return Number(prefixed[1]);
  if (/^\d{1,9}$/.test(text)) return Number(text);
  return null;
}

function pipelineSearchContentGroupFromRow(c, requestById = new Map(), planProgressByRequest = new Map()) {
  const request = requestById.get(c.production_request_id) || null;
  const progress = planProgressByRequest.get(c.production_request_id) || {
    planned_count: 0,
    created_count: Number(c.platform_output_count || 0),
  };
  const step = String(request?.production_job?.step || "").trim().toLowerCase();
  const state = progress.planned_count > 0 && progress.created_count >= progress.planned_count
    ? "Created" : ["blocked", "escalated"].includes(step) ? "Blocked" : "Creating";
  return {
    id: c.airtable_record_id || c.id,
    content_id: c.content_number,
    title: c.content_title,
    created_at: c.created_at,
    production_request_record_id: request?.airtable_record_id || null,
    platform_output_progress: {
      ...progress,
      state,
      job_step: step || null,
      error: String(request?.production_job?.error || "").trim() || null,
    },
  };
}

/**
 * Profile-wide Pipeline search: content ID, output ID, or title.
 * Returns every Platform Output sibling for each matched Content Item so the
 * UI can paint the full package, not only the title-matched row.
 */
export async function listSupabasePipelineGlobalSearch(env, {
  profileAirtableId, query, limit = 40,
} = {}) {
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase Pipeline unavailable");
  const profileId = await resolveSupabaseProfileId(env, profileAirtableId);
  if (!profileId) return { records: [], content_groups: [], content_ids: [], profileMissing: true, emptyQuery: false };
  const cappedGroups = Math.max(1, Math.min(40, Number(limit) || 40));
  const numericId = pipelineSearchNumericId(query);
  const like = pipelineTitleSearchLike(query);
  if (numericId == null && !like) {
    return {
      records: [], content_groups: [], content_ids: [], profileMissing: false,
      emptyQuery: true, matched_by: null,
    };
  }

  let contentRows = [];
  let matchedBy = null;

  if (numericId != null) {
    contentRows = await supabaseRest(withSupabaseEgressLane(env, "lean_global_search"),
      `content_items?content_profile_id=eq.${profileId}&content_number=eq.${numericId}`
      + `&select=id,airtable_record_id,content_number,content_title,created_at,production_request_id,platform_output_count`
      + `&order=content_number.desc.nullslast&limit=${cappedGroups}`);
    if ((contentRows || []).length) matchedBy = "content_id";
    else {
      const hitOutputs = await supabaseRest(withSupabaseEgressLane(env, "lean_global_search"),
        `platform_outputs?content_profile_id=eq.${profileId}&output_number=eq.${numericId}&test_run_id=is.null`
        + `&select=content_item_id&limit=20`);
      const uuids = [...new Set((hitOutputs || []).map((row) => row.content_item_id).filter(Boolean))];
      if (uuids.length) {
        contentRows = await supabaseRest(withSupabaseEgressLane(env, "lean_global_search"),
          `content_items?id=in.(${uuids.join(",")})&content_profile_id=eq.${profileId}`
          + `&select=id,airtable_record_id,content_number,content_title,created_at,production_request_id,platform_output_count`
          + `&order=content_number.desc.nullslast&limit=${cappedGroups}`);
        matchedBy = "output_id";
      }
    }
  }

  if (!(contentRows || []).length && like) {
    const pattern = encodeURIComponent(like);
    const titleContents = await supabaseRest(withSupabaseEgressLane(env, "lean_global_search"),
      `content_items?content_profile_id=eq.${profileId}&content_title=ilike.${pattern}`
      + `&select=id,airtable_record_id,content_number,content_title,created_at,production_request_id,platform_output_count`
      + `&order=content_number.desc.nullslast&limit=${cappedGroups}`);
    let titleOutputUuids = [];
    try {
      const titleOutputs = await supabaseRest(withSupabaseEgressLane(env, "lean_global_search"),
        `platform_outputs?content_profile_id=eq.${profileId}&test_run_id=is.null`
        + `&or=(output_title.ilike.${pattern},content_items.content_title.ilike.${pattern})`
        + `&select=content_item_id&order=output_number.desc.nullslast&limit=200`);
      titleOutputUuids = [...new Set((titleOutputs || []).map((row) => row.content_item_id).filter(Boolean))];
    } catch (error) {
      console.warn("pipeline global title search embed failed; retrying output title", error);
      const titleOutputs = await supabaseRest(withSupabaseEgressLane(env, "lean_global_search"),
        `platform_outputs?content_profile_id=eq.${profileId}&test_run_id=is.null&output_title=ilike.${pattern}`
        + `&select=content_item_id&order=output_number.desc.nullslast&limit=200`);
      titleOutputUuids = [...new Set((titleOutputs || []).map((row) => row.content_item_id).filter(Boolean))];
    }
    const byId = new Map((titleContents || []).map((row) => [row.id, row]));
    const missing = titleOutputUuids.filter((id) => !byId.has(id)).slice(0, cappedGroups);
    if (missing.length) {
      const extra = await supabaseRest(withSupabaseEgressLane(env, "lean_global_search"),
        `content_items?id=in.(${missing.join(",")})&content_profile_id=eq.${profileId}`
        + `&select=id,airtable_record_id,content_number,content_title,created_at,production_request_id,platform_output_count`
        + `&limit=${missing.length}`);
      for (const row of extra || []) byId.set(row.id, row);
    }
    contentRows = [...byId.values()]
      .sort((a, b) => Number(b.content_number || 0) - Number(a.content_number || 0))
      .slice(0, cappedGroups);
    matchedBy = contentRows.length ? "title" : null;
  }

  const page = contentRows || [];
  if (!page.length) {
    return {
      records: [], content_groups: [], content_ids: [], profileMissing: false,
      emptyQuery: false, matched_by: matchedBy,
    };
  }

  const requestIds = [...new Set(page.map((row) => row.production_request_id).filter(Boolean))];
  const requestById = new Map();
  const planProgressByRequest = new Map();
  if (requestIds.length) {
    const requestRows = await supabaseRest(withSupabaseEgressLane(env, "lean_global_search"),
      `production_requests?id=in.(${requestIds.join(",")})&select=id,request_status,production_job,airtable_record_id&limit=${requestIds.length}`);
    for (const row of requestRows || []) requestById.set(row.id, row);
    const planRows = await supabaseRest(withSupabaseEgressLane(env, "lean_global_search"),
      `production_request_outputs?production_request_id=in.(${requestIds.join(",")})&enabled=eq.true`
      + `&select=production_request_id,platform_output_id&limit=500`);
    for (const row of planRows || []) {
      const progress = planProgressByRequest.get(row.production_request_id) || { planned_count: 0, created_count: 0 };
      progress.planned_count += 1;
      if (row.platform_output_id) progress.created_count += 1;
      planProgressByRequest.set(row.production_request_id, progress);
    }
  }

  const contentByAirtableId = new Map(page.filter((c) => c.airtable_record_id).map((c) => [
    c.airtable_record_id, {
      id: c.airtable_record_id,
      createdTime: c.created_at,
      fields: { Content_ID: c.content_number, Content_Title: c.content_title },
    },
  ]));
  const uuids = page.map((c) => c.id);
  let outputs = [];
  if (uuids.length) {
    const rows = await supabaseRest(withSupabaseEgressLane(env, "lean_global_search"),
      `platform_outputs?content_item_id=in.(${uuids.join(",")})&test_run_id=is.null`
      + `&select=${HOME_LEAN_OUTPUT_SELECT}&order=output_number.desc.nullslast,id.desc&limit=2001`);
    if ((rows || []).length > 2000) throw new Error("Pipeline search exceeds output safety bound");
    outputs = (rows || []).map(flattenOutputRow).map(airtableShapedOutputFromSupabase);
  }

  const activePage = page.filter(c => requestById.get(c.production_request_id)?.request_status !== "Cancelled"
    || Number(c.platform_output_count || 0)>0
    || outputs.some(o => o.fields?.Content_Item?.includes(c.airtable_record_id)));
  return {
    profileMissing: false,
    emptyQuery: false,
    matched_by: matchedBy,
    records: outputs,
    contentByAirtableId,
    content_ids: activePage.map((c) => c.content_number),
    content_groups: activePage.map((c) => pipelineSearchContentGroupFromRow(c, requestById, planProgressByRequest)),
    read_source: "supabase",
  };
}

/**
 * Title search with no schedule window. Pipeline's 7-day calendar must not
 * hide a post whose publish time is another week.
 */
export async function listSupabasePipelineTitleSearch(env, { profileAirtableId, query, limit = 200 } = {}) {
  const like = pipelineTitleSearchLike(query);
  if (!like) return { records: [], profileMissing: false, emptyQuery: true };
  const profileId = await resolveSupabaseProfileId(env, profileAirtableId);
  if (!profileId) return { records: [], profileMissing: true };
  const capped = Math.max(1, Math.min(200, Number(limit) || 200));
  const pattern = encodeURIComponent(like);
  const select = `&select=${HOME_LEAN_OUTPUT_SELECT}&order=output_number.desc.nullslast&limit=${capped}`;
  const scoped = `platform_outputs?content_profile_id=eq.${profileId}`;
  let rows;
  try {
    rows = await supabaseRest(withSupabaseEgressLane(env, "lean_title_search"),
      `${scoped}&or=(output_title.ilike.${pattern},content_items.content_title.ilike.${pattern})${select}`,
    );
  } catch (error) {
    console.warn("pipeline title search embed failed; retrying output title", error);
    rows = await supabaseRest(withSupabaseEgressLane(env, "lean_title_search"), `${scoped}&output_title=ilike.${pattern}${select}`);
  }
  return {
    profileMissing: false,
    records: (rows || []).map((row) => airtableShapedOutputFromSupabase(flattenOutputRow(row))).filter((row) => row?.id),
  };
}

export async function listSupabaseScheduleGrid(env, { profileAirtableId, startIso, endIso, strict = false } = {}) {
  const profileId = await resolveSupabaseProfileId(env, profileAirtableId);
  if (!profileId) return { records: [], profileMissing: true };
  // The restored workspace reads the complete selected-profile window, not
  // the content list page or legacy 500-row calendar projection.
  if (strict) {
    const start = encodeURIComponent(startIso);
    const end = encodeURIComponent(endIso);
    const range = `or=(and(scheduled_post_date.gt.${start},scheduled_post_date.lt.${end}),and(platform.eq.YouTube,youtube_scheduled_publish_at.gt.${start},youtube_scheduled_publish_at.lt.${end}))`;
    const select = "id,airtable_record_id,output_number,platform,output_title,format,platform_output_type,studio_output_type,scheduled_post_date,youtube_scheduled_publish_at,studio_scheduled_at,publish_status,output_status,review_status,render_status,do_not_publish,published_at,platform_post_url,content_items(airtable_record_id,content_number,content_title)";
    const rows = [];
    const size = 500;
    for (let offset = 0; offset <= 6000; offset += size) {
      const batch = await supabaseRest(env, `platform_outputs?content_profile_id=eq.${profileId}&do_not_publish=eq.false&test_run_id=is.null&${range}&select=${select}&order=scheduled_post_date.asc.nullslast,id.asc&limit=${size}&offset=${offset}`);
      if (!Array.isArray(batch)) throw new Error("Schedule grid returned an invalid page");
      if (rows.length + batch.length > 6000) throw new Error("Schedule grid exceeds safety ceiling");
      rows.push(...batch);
      if (batch.length < size) {
        const records = rows.map(flattenOutputRow).map(row => {
          const uploadedYoutube = String(row.platform || "").toLowerCase() === "youtube"
            && (row.output_status === "Published" || row.publish_status === "Published" || Boolean(row.published_at) || Boolean(row.platform_post_url));
          const scheduled = uploadedYoutube && row.youtube_scheduled_publish_at
            ? row.youtube_scheduled_publish_at : row.scheduled_post_date;
          return {
            id: row.airtable_record_id || row.id,
            output_id: row.output_number,
            platform: row.platform,
            output_title: row.output_title,
            content_item_id: row.content_item_airtable_id,
            content_id: row.content_number,
            content_title: row.content_title || row.output_title,
            scheduled_post_date: scheduled,
            youtube_scheduled_publish_at: row.youtube_scheduled_publish_at,
            studio_scheduled_at: row.studio_scheduled_at,
            publish_status: row.publish_status,
            output_status: row.output_status,
            review_status: row.review_status,
            render_status: row.render_status,
            do_not_publish: row.do_not_publish,
            published_at: row.published_at,
            platform_post_url: row.platform_post_url,
            format: row.format,
            platform_output_type: row.platform_output_type,
            studio_output_type: row.studio_output_type,
          };
        }).filter(row => row.id && Date.parse(row.scheduled_post_date) > Date.parse(startIso)
          && Date.parse(row.scheduled_post_date) < Date.parse(endIso));
        return { profileMissing: false, records: stripDeletedDuplicateOutputRecords(records) };
      }
    }
    throw new Error("Schedule grid completeness could not be verified");
  }
  const rows = await supabaseRest(
    env,
    `platform_outputs?content_profile_id=eq.${profileId}`
      + `&scheduled_post_date=gt.${encodeURIComponent(startIso)}`
      + `&scheduled_post_date=lt.${encodeURIComponent(endIso)}`
      + `&select=airtable_record_id,output_number,platform,output_title,scheduled_post_date,publish_status,output_status,content_items(airtable_record_id,content_number,content_title)`
      + `&order=scheduled_post_date.asc&limit=500`,
  );
  const flat = (rows || []).map(flattenOutputRow);
  return {
    profileMissing: false,
    records: stripDeletedDuplicateOutputRecords(flat.map((row) => ({
      id: row.airtable_record_id,
      output_id: row.output_number,
      platform: row.platform,
      output_title: row.output_title,
      content_item_id: row.content_item_airtable_id || null,
      content_id: row.content_number ?? null,
      content_title: row.content_title || row.output_title,
      scheduled_post_date: row.scheduled_post_date,
      publish_status: row.publish_status,
      output_status: row.output_status,
    }))),
  };
}

function maeScheduleFieldsFromSupabase(row, profileAirtableId) {
  return {
    id: row.airtable_record_id,
    fields: {
      Platform: row.platform || "",
      Scheduled_Post_Date: row.scheduled_post_date || "",
      YouTube_Scheduled_Publish_At: row.youtube_scheduled_publish_at || "",
      Studio_Scheduled_At: row.studio_scheduled_at || "",
      Publish_Status: row.publish_status || "",
      Output_Status: row.output_status || "",
      Review_Status: row.review_status || "",
      Studio_Output_Type: row.studio_output_type || "",
      Format: row.format || "",
      Do_Not_Publish: row.do_not_publish === true,
      Studio_Output_Notes: bagText(row.error_messages, "Studio_Output_Notes"),
      Publish_Error_Stage: bagText(row.error_messages, "Publish_Error_Stage"),
      Content_Profile: profileAirtableId ? [profileAirtableId] : [],
    },
  };
}

function bagText(bag, key) {
  if (!bag || typeof bag !== "object") return "";
  return String(bag[key] || "");
}

/**
 * Complete MAE window from platform_outputs. Fail closed: a missing profile
 * or a short page must not look like an empty calendar.
 */
export async function listSupabaseOccupiedScheduleRows(env, { profileAirtableId, platform = "", startIso, endIso } = {}) {
  const profileId = await resolveSupabaseProfileId(env, profileAirtableId);
  if (!profileId) throw new Error("Supabase profile missing for MAE occupancy");
  const start = encodeURIComponent(startIso);
  const end = encodeURIComponent(endIso);
  const platformClause = String(platform || "").trim()
    ? `&platform=eq.${encodeURIComponent(String(platform).trim())}`
    : "";
  const window = `or=(and(scheduled_post_date.gte.${start},scheduled_post_date.lte.${end}),and(youtube_scheduled_publish_at.gte.${start},youtube_scheduled_publish_at.lte.${end}),and(studio_scheduled_at.gte.${start},studio_scheduled_at.lte.${end}))`;
  const select = "airtable_record_id,platform,scheduled_post_date,youtube_scheduled_publish_at,studio_scheduled_at,publish_status,output_status,review_status,studio_output_type,format";
  const rows = [];
  const pageSize = 500;
  for (let offset = 0; offset < 6000; offset += pageSize) {
    const page = await supabaseRest(
      env,
      `platform_outputs?content_profile_id=eq.${profileId}&do_not_publish=eq.false&test_run_id=is.null${platformClause}&${window}&select=${select}&order=scheduled_post_date.asc.nullslast&limit=${pageSize}&offset=${offset}`,
    );
    const batch = Array.isArray(page) ? page : [];
    if (!batch.length) break;
    rows.push(...batch.filter((row) => row?.airtable_record_id));
    if (rows.length > 6000) throw new Error("Supabase MAE occupancy scan exceeded safety ceiling");
    if (batch.length < pageSize) break;
  }
  return rows.map((row) => maeScheduleFieldsFromSupabase(row, profileAirtableId));
}

export const CAROUSEL_SLIDE_COPY_FIELDS = Object.freeze([
  "Current Order",
  "Slide Number",
  "Deleted From Carousel",
  "IG_Child_Container_ID",
  "IG_Child_Container_Status",
  "IG_Child_Container_Status",
  // C2M / C2 carousel cadence view densify.
  "Image Generation Mode",
  "Manual Upload Processed",
  "Manual Upload Image",
  "AI Prompt",
  "Test_Run_ID",
  "Slide_Voiceover_Status",
  "Slide_Voiceover_Text",
  "Slide_Voiceover_URL",
  "Slide_Voiceover_Duration_Seconds",
  "Slide_Voice_ID",
  "Slide_Voice_Name",
  "Slide_Voice",
  "Studio_Voice_Prep_Request_ID",
  "Creative_Directives_JSON",
  "Slide Name",
  "Is Cover",
  "Review Status",
  "Platform Output",
  "PO_Output_ID",
  "Shared_Asset_Approved",
  "Shared_Asset_Revision",
  "Asset_4x5_Public_URL",
  "Asset_4x5_Public_Status",
  "Asset_4x5_File_URL",
  "Asset_9x16_Public_URL",
  "Asset_9x16_File_URL",
  "Asset_1x1_Public_URL",
  "Asset_1x1_File_URL",
  "FB_Photo_ID",
  "FB_Photo_Status",
  "FB_Photo_Package_Revision",
  "Current Image URL",
  "Final Image URL",
  "Watermarked Image URL",
  "AI Image URL",
  "TikTok_9x16_Safe_Zone_Status",
  "TikTok_9x16_Safe_Zone_Notes",
]);

export const PLAN_SCHEDULE_COPY_FIELDS = Object.freeze([
  "Platform",
  "Output_Type",
  "Scheduled_At",
  "Enabled",
  "Brand",
  "Production_Request",
]);

function recordLinkIds(value) {
  const ids = [];
  for (const item of Array.isArray(value) ? value : []) {
    const id = String(item?.id || item || "").trim();
    if (/^rec[A-Za-z0-9]{14}$/.test(id)) ids.push(id);
  }
  return ids;
}

function checkboxOn(value) {
  if (value === true || value === 1) return true;
  const text = String(value ?? "").trim().toLowerCase();
  return text === "1" || text === "true" || text === "yes";
}

function parseCreativeDirectives(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value;
  const text = String(value || "").trim();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function mapAirtableCarouselSlideToSupabase(record) {
  if (!record?.id) return null;
  const fields = record.fields || {};
  const order = Number(fields["Current Order"]);
  // Supabase is the slide authority. A write-through must keep gallery proof,
  // source identity, and review fields that the old Airtable copy list omitted.
  const copied = { ...fields };
  return {
    airtable_record_id: record.id,
    current_order: Number.isFinite(order) ? order : null,
    deleted_from_carousel: checkboxOn(fields["Deleted From Carousel"]),
    ig_child_container_id: String(fields.IG_Child_Container_ID || "").trim() || null,
    voiceover: {
      status: fields.Slide_Voiceover_Status ?? null,
      text: fields.Slide_Voiceover_Text ?? null,
      url: fields.Slide_Voiceover_URL ?? null,
      duration_seconds: fields.Slide_Voiceover_Duration_Seconds ?? null,
      voice_id: fields.Slide_Voice_ID ?? null,
      voice_name: fields.Slide_Voice_Name ?? null,
      voice: fields.Slide_Voice ?? null,
      prep_request_id: fields.Studio_Voice_Prep_Request_ID ?? null,
    },
    creative_directives: parseCreativeDirectives(fields.Creative_Directives_JSON),
    fields: copied,
    updated_at: new Date().toISOString(),
  };
}

export function airtableShapedCarouselSlide(row) {
  const fields = { ...(row?.fields || {}) };
  if (row?.current_order != null) fields["Current Order"] = row.current_order;
  fields["Deleted From Carousel"] = row?.deleted_from_carousel === true;
  if (row?.ig_child_container_id) fields.IG_Child_Container_ID = row.ig_child_container_id;
  const voice = row?.voiceover || {};
  if (voice.status != null) fields.Slide_Voiceover_Status = voice.status;
  if (voice.text != null) fields.Slide_Voiceover_Text = voice.text;
  if (voice.url != null) fields.Slide_Voiceover_URL = voice.url;
  if (voice.duration_seconds != null) fields.Slide_Voiceover_Duration_Seconds = voice.duration_seconds;
  if (voice.voice_id != null) fields.Slide_Voice_ID = voice.voice_id;
  if (voice.voice_name != null) fields.Slide_Voice_Name = voice.voice_name;
  if (voice.voice != null) fields.Slide_Voice = voice.voice;
  if (voice.prep_request_id != null) fields.Studio_Voice_Prep_Request_ID = voice.prep_request_id;
  if (row?.creative_directives && Object.keys(row.creative_directives).length) {
    fields.Creative_Directives_JSON = JSON.stringify(row.creative_directives);
  }
  return { id: row.airtable_record_id, fields };
}

export async function syncCarouselSlideRecordsToSupabase(env, records) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured", ok: true, updated: 0 };
  const rows = (records || []).map(mapAirtableCarouselSlideToSupabase).filter(Boolean);
  for (let index = 0; index < rows.length; index += 40) {
    await upsertChunk(env, "carousel_slides", rows.slice(index, index + 40));
  }
  return { ok: true, updated: rows.length };
}

/**
 * Factory's authenticated, read-only native-photo slide inventory.
 * Resolve the exact output through Supabase and match BOTH the output number
 * and its original record ID. Never fall back to Airtable or to a cover URL.
 * Return only vetted public CDN images, never source Drive IDs or slide metadata.
 */
/**
 * #2294: An output's selected clips are NOT native Carousel Slides. However,
 * an exact, DNP-held draft may be shown to its authorized reviewer as a
 * clearly UNVERIFIED candidate gallery when there are zero linked slide rows.
 * This is a read-only UX aid, never a publication package or QC attestation.
 */
export async function readSupabaseUnverifiedNativeGalleryCandidates(env, parent) {
  if (parent?.do_not_publish !== true || parent?.auto_publish_enabled === true ||
      parent?.scheduled_post_date || parent?.studio_scheduled_at ||
      parent?.published_at || parent?.platform_post_url ||
      parent?.output_status !== "Ready for Review") {
    throw new Error("Missing canonical native slides; source preview not authorized");
  }
  const id = String(parent.airtable_record_id || "");
  const clips = parent.selected_assets?.selected_clips;
  const render = parent.render_clip_list;
  const count = Number(parent.selected_clip_count);
  if (!Array.isArray(clips) || !Array.isArray(render) ||
      !Number.isInteger(count) || count < 2 || count > 10 ||
      clips.length !== count || render.length !== count) {
    throw new Error("Missing canonical native slides and exact selected media inventory");
  }
  const cdn = /^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.(?:jpg|jpeg|png|webp)$/i;
  const families = new Set(), seenUrls = new Set(), seenSources = new Set();
  const draft = clips.map((clip, index) => {
    const rendered = render[index];
    const image = String(clip?.url || clip?.src || "").trim();
    const source = String(clip?.googleDriveFileId || clip?.google_drive_file_id || "").trim();
    const family = String(clip?.mediaAssetRecordId || clip?.media_asset_record_id || "").trim();
    if (Number(clip?.order) !== index + 1 || Number(rendered?.order) !== index + 1 ||
        !/^rec[A-Za-z0-9]{14}$/.test(family) ||
        !/^[A-Za-z0-9_-]{15,}$/.test(source) ||
        !cdn.test(image) || image !== String(rendered?.url || rendered?.src || "").trim() ||
        seenUrls.has(image) || seenSources.has(source)) {
      throw new Error("Missing canonical native slides; selected source identity is ambiguous");
    }
    // A lettered output-specific image or the exact Item4 production request
    // directory is required; cross-output media URLs must not become previews.
    const ownedLettered = image.startsWith(
      "https://media.chicagoshining.com/studio/previews/lettered/" + id + "/")
      && image.endsWith("/" + index + ".jpg");
    const requestId = String(parent.error_messages?.Studio_Output_Directives_JSON || "");
    let plannedRequest = "";
    try { plannedRequest = JSON.parse(requestId)?.production_request_record_id || ""; }
    catch { /* no trustworthy production request */ }
    const ownedItem4 = /^rec[A-Za-z0-9]{14}$/.test(plannedRequest)
      && image.startsWith("https://media.chicagoshining.com/studio/previews/item4/" + plannedRequest + "/")
      && image.includes(source);
    if (!ownedLettered && !ownedItem4) {
      throw new Error("Missing canonical native slides; preview source is not owned by output");
    }
    seenUrls.add(image);
    seenSources.add(source);
    families.add(family);
    return { order: index + 1, image_url: image };
  });
  const ids = [...families];
  const assets = await supabaseRest(env,
    "media_assets?airtable_record_id=in.(" + ids.map(encodeURIComponent).join(",") + ")"
    + "&select=airtable_record_id,asset_name,active,do_not_use,asset_status,metadata&limit=10");
  if (!Array.isArray(assets) || assets.length !== ids.length ||
      assets.some(asset => !families.has(String(asset?.airtable_record_id || "")) ||
        asset?.active !== true || asset?.do_not_use !== false ||
        asset?.asset_status !== "Available" || !USABLE_PHOTO_RIGHTS.has(asset?.metadata?.rights_status))) {
    throw new Error("Missing canonical native slides; linked source assets unavailable or disabled");
  }
  return {
    output_id: id, output_number: parent.output_number, count,
    slides: draft, do_not_publish: true, source: "unverified-selected-source-images",
    provisional: true, publication_authorized: false,
    warning: "Source images only — canonical native slides missing. Do not approve, schedule or publish.",
  };
}

export async function readSupabaseFactoryGallerySlides(env, outputRecordId) {
  const id = String(outputRecordId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)) throw new Error("Invalid Factory gallery output ID");
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase Factory gallery read is unavailable");
  const parents = await supabaseRest(env,
    `platform_outputs?airtable_record_id=eq.${encodeURIComponent(id)}`
    + "&select=airtable_record_id,output_number,platform_output_type,studio_output_type,do_not_publish,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,published_at,platform_post_url,output_status,render_clip_list,selected_assets,selected_clip_count,error_messages&limit=1");
  const parent = Array.isArray(parents) ? parents[0] : null;
  if (!parent || !Number.isInteger(parent.output_number)) return null;
  if (!/carousel|photo set|multi.image/i.test(
    `${parent.platform_output_type || ""} ${parent.studio_output_type || ""}`)) {
    return { output_id: id, output_number: parent.output_number, slides: [], reason: "not_a_native_gallery" };
  }
  const slides = await supabaseRest(env,
    `carousel_slides?deleted_from_carousel=eq.false`
    + `&fields->PO_Output_ID=cs.${encodeURIComponent(JSON.stringify([parent.output_number]))}`
    + "&select=airtable_record_id,current_order,deleted_from_carousel,fields"
    + "&order=current_order.asc,airtable_record_id.asc&limit=12");
  if (!Array.isArray(slides)) throw new Error("Factory slide inventory was unavailable");
  if (slides.length === 0) {
    return readSupabaseUnverifiedNativeGalleryCandidates(env, parent);
  }
  if (slides.length > 10) throw new Error("Factory gallery exceeds safe slide limit");
  const seen = new Set();
  const publicUrl = /^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.(?:jpg|jpeg|png|webp)$/i;
  const result = slides.map((slide) => {
    const fields = slide?.fields || {};
    const linkedIds = fields["Platform Output"];
    const linkedNumbers = fields.PO_Output_ID;
    const order = Number(slide?.current_order);
    const imageUrl = String(fields["Final Image URL"] || "").trim();
    if (slide.deleted_from_carousel !== false
        || !Array.isArray(linkedIds) || !linkedIds.includes(id)
        || !Array.isArray(linkedNumbers) || !linkedNumbers.includes(parent.output_number)
        || !Number.isInteger(order) || order < 1 || order > 10 || seen.has(order)
        || !publicUrl.test(imageUrl)) {
      throw new Error("Native gallery slide identity or CDN image failed verification");
    }
    seen.add(order);
    return { order, image_url: imageUrl };
  });
  if (result.length < 2 || result.some((slide, index) => slide.order !== index + 1)) {
    throw new Error("Native gallery has incomplete or noncontiguous slides");
  }
  // Distinguish real, linked but *pending approval* Supabase-native draft
  // slide associations from earlier creative-approved source galleries.
  // A pending gallery can be inspected, never described as publication-ready.
  const drafts = slides.filter(slide =>
    slide?.fields?.SM_Native_Gallery_Draft_Repair_2294?.publishing_authorized === false
      && slide?.fields?.SM_Native_Gallery_Draft_Repair_2294?.final_creative_approved !== true);
  if (drafts.length) {
    const selected = parent?.selected_assets?.selected_clips;
    const render = parent?.render_clip_list;
    if (drafts.length !== slides.length || parent.do_not_publish !== true ||
        parent.auto_publish_enabled !== false || parent.scheduled_post_date ||
        parent.studio_scheduled_at || parent.published_at || parent.platform_post_url ||
        parent.output_status !== "Ready for Review" ||
        !Array.isArray(selected) || !Array.isArray(render) ||
        selected.length !== result.length || render.length !== result.length ||
        Number(parent.selected_clip_count) !== result.length) {
      throw new Error("Incomplete draft native gallery or publication hold drift");
    }
    for (let index = 0; index < slides.length; index++) {
      const fields = slides[index].fields || {};
      const marker = fields.SM_Native_Gallery_Draft_Repair_2294;
      const candidate = selected[index];
      const manifest = render[index];
      const originalSource = String(manifest?.googleDriveFileId || "").trim();
      const sourceFamily = String(manifest?.mediaAssetRecordId || "").trim();
      // Source candidates staged for a human inspection do not acquire
      // fabricated HTTP, geometry, copyright or watermark verification.
      // Existing verified drafts still require their complete byte evidence.
      const verifiedEvidence = /^[a-f0-9]{64}$/.test(String(marker?.public_sha256 || ""))
        && marker?.verified_dimensions === "1080x1350"
        && marker?.image_http_verified === true && marker?.image_geometry_verified === true;
      const unverifiedEvidence = marker?.image_http_verified === false
        && marker?.image_geometry_verified === false
        && marker?.rights_status === "Unverified"
        && !marker?.public_sha256 && !marker?.verified_dimensions;
      if (slides[index].airtable_record_id !==
          "sb-native:2294:" + parent.output_number + ":" + String(index + 1).padStart(2, "0")
          || Number(marker?.output_number) !== parent.output_number ||
          Number(marker?.slide_order) !== index + 1 ||
          (!verifiedEvidence && !unverifiedEvidence) ||
          marker?.final_creative_approved !== false || marker?.publishing_authorized !== false ||
          fields["Approved For Final"] !== false ||
          fields.Shared_Asset_Approved !== false ||
          fields["Review Status"] !== "Pending Review" ||
          fields["Asset_4x5_Public_URL"] !== result[index].image_url ||
          Number(candidate?.order) !== index + 1 || Number(manifest?.order) !== index + 1 ||
          String(candidate?.url || candidate?.src || "") !== result[index].image_url ||
          String(manifest?.url || manifest?.src || "") !== result[index].image_url ||
          String(fields["Google Drive File ID"] || "") !== originalSource ||
          String(fields.Asset_Family_Key || "") !== sourceFamily ||
          String(candidate?.google_drive_file_id || candidate?.googleDriveFileId || "") !== originalSource ||
          String(candidate?.media_asset_record_id || candidate?.mediaAssetRecordId || "") !== sourceFamily) {
        throw new Error("Draft native gallery source identity, order or pending approval changed");
      }
    }
    const allByteVerified = slides.every(slide =>
      slide?.fields?.SM_Native_Gallery_Draft_Repair_2294?.image_http_verified === true
      && slide?.fields?.SM_Native_Gallery_Draft_Repair_2294?.image_geometry_verified === true);
    return {
      output_id: id, output_number: parent.output_number,
      do_not_publish: true, count: result.length, slides: result,
      source: "unverified-native-draft-slides",
      provisional: true, publication_authorized: false,
      candidate_bytes_verified: allByteVerified,
      warning: allByteVerified
        ? "Linked native draft slides await creative approval. Do not approve, schedule or publish."
        : "Unverified source candidates for visual inspection only. Image/branding/rights approval and publishing are blocked.",
    };
  }
  return {
    output_id: id,
    output_number: parent.output_number,
    do_not_publish: parent.do_not_publish === true,
    count: result.length,
    slides: result,
    source: "supabase-native-carousel-slides",
  };
}

export async function listSupabaseCarouselSlidesByIds(env, ids) {
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase carousel slide read is not configured");
  const wanted = [...new Set((ids || []).map((id) => String(id || "").trim()).filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id)))];
  const select = "airtable_record_id,current_order,deleted_from_carousel,ig_child_container_id,voiceover,creative_directives,fields";
  const rows = [];
  for (let index = 0; index < wanted.length; index += 40) {
    const chunk = wanted.slice(index, index + 40);
    const page = await supabaseRest(
      env,
      `carousel_slides?airtable_record_id=in.(${chunk.map(encodeURIComponent).join(",")})&select=${select}&limit=40`,
    );
    rows.push(...(Array.isArray(page) ? page : []).filter((row) => row?.airtable_record_id));
  }
  return rows.map(airtableShapedCarouselSlide);
}

export const PRO_AUDIO_OVERRIDE_FIELDS = Object.freeze([
  "Voiceover_Mode_Override", "Background_Music_Mode_Override",
  "Video_Duration_Seconds_Override", "Voiceover_Duration_Seconds",
  "Music_Start_Seconds", "Voiceover_Tail_Seconds_Override",
  "Selected_Music_Asset_Override",
  "Pipeline_Family", "Pipeline_Route_Status", "Pipeline_Route_Notes", "Routed_At",
]);

export function mapPlanScheduleRow(record, { partial = false } = {}) {
  const fields = record?.fields || {};
  if (!record?.id) return null;
  const row = { airtable_record_id: record.id };
  const present = (name) => !partial || Object.prototype.hasOwnProperty.call(fields, name);
  if (present("Platform")) row.platform = String(fields.Platform || "").trim() || null;
  if (present("Output_Type")) row.output_type = String(fields.Output_Type || "").trim() || null;
  if (present("Aspect_Ratio")) row.aspect_ratio = String(fields.Aspect_Ratio || "").trim() || null;
  if (present("Scheduled_At")) {
    const ms = Date.parse(String(fields.Scheduled_At || ""));
    row.scheduled_at = Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  if (present("Enabled")) row.enabled = checkboxOn(fields.Enabled);
  if (present("Notes")) row.notes = String(fields.Notes || "").trim() || null;
  // Overrides have no typed columns. Preserve them in the PRO JSONB
  // effective_resolution rather than silently losing explicit Yes/No choices.
  const overrides = {};
  for (const name of PRO_AUDIO_OVERRIDE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(fields, name)) overrides[name] = fields[name] ?? null;
  }
  if (Object.keys(overrides).length) row.effective_resolution = overrides;
  if (present("Brand")) {
    const brands = recordLinkIds(fields.Brand);
    row.brand_airtable_id = brands[0] || null;
    row.brand_airtable_ids = brands;
  }
  if (present("Production_Request")) {
    const requests = recordLinkIds(fields.Production_Request);
    row.production_request_airtable_id = requests[0] || null;
    row.production_request_airtable_ids = requests;
  }
  if (Object.keys(row).length < 2) return null;
  return row;
}

export function airtableShapedPlanScheduleRow(row) {
  const requests = Array.isArray(row?.production_request_airtable_ids) ? row.production_request_airtable_ids : [];
  const brands = Array.isArray(row?.brand_airtable_ids) ? row.brand_airtable_ids : [];
  return {
    id: row.airtable_record_id,
    fields: {
      Platform: row.platform || "",
      Output_Type: row.output_type || "",
      Scheduled_At: row.scheduled_at || "",
      Enabled: row.enabled === true,
      Brand: brands.length ? brands : (row.brand_airtable_id ? [row.brand_airtable_id] : []),
      Production_Request: requests.length ? requests : (row.production_request_airtable_id ? [row.production_request_airtable_id] : []),
    },
  };
}

const PRO_OUTPUT_SELECT = [
  "airtable_record_id",
  "platform",
  "output_type",
  "aspect_ratio",
  "enabled",
  "notes",
  "effective_resolution",
  "scheduled_at",
  "created_at",
  "platform_output_id",
  "content_item_id",
  // Exact native FK joins, never infer a Platform Output from title/type.
  "platform_outputs!production_request_outputs_platform_output_id_fkey(id,airtable_record_id,content_item_id,platform,studio_output_type)",
  "content_items!production_request_outputs_content_item_id_fkey(id,airtable_record_id)",
  "production_request_airtable_id",
  "production_request_airtable_ids",
  "brand_airtable_id",
  "brand_airtable_ids",
].join(",");

/** Airtable-shaped Production Request Output from densified plan/schedule columns. */
export function airtableShapedProOutputFromSupabase(row) {
  if (!row?.airtable_record_id) return null;
  const requests = Array.isArray(row.production_request_airtable_ids)
    ? row.production_request_airtable_ids.map((id) => String(id || "").trim()).filter(Boolean)
    : [];
  if (row.production_request_airtable_id && !requests.includes(row.production_request_airtable_id)) {
    requests.unshift(String(row.production_request_airtable_id));
  }
  const brands = Array.isArray(row.brand_airtable_ids)
    ? row.brand_airtable_ids.map((id) => String(id || "").trim()).filter(Boolean)
    : [];
  if (row.brand_airtable_id && !brands.includes(row.brand_airtable_id)) {
    brands.unshift(String(row.brand_airtable_id));
  }
  const enabled = row.enabled === true;
  return {
    id: row.airtable_record_id,
    createdTime: row.created_at || undefined,
    fields: {
      Platform: row.platform || "",
      Output_Type: row.output_type || "",
      Aspect_Ratio: row.aspect_ratio || "",
      Enabled: enabled,
      // Phase-6 typed FK is authoritative even when inverse Airtable links
      // are absent. Never treat a previously routed PRO as a fresh output.
      Platform_Output_Exists: Boolean(row.platform_output_id),
      Content_Item_Exists: Boolean(row.content_item_id),
      // Immediate release must be able to read exact typed links as well as
      // their existence. Do not expose a mismatched join as a usable link.
      Platform_Output: row.platform_output_id &&
        row.platform_outputs?.id === row.platform_output_id &&
        row.content_item_id && row.platform_outputs?.content_item_id === row.content_item_id &&
        row.platform_outputs?.platform === row.platform &&
        row.platform_outputs?.studio_output_type === row.output_type &&
        /^rec[A-Za-z0-9]{14}$/.test(String(row.platform_outputs?.airtable_record_id || ""))
        ? [row.platform_outputs.airtable_record_id] : [],
      Content_Item: row.content_item_id &&
        row.content_items?.id === row.content_item_id &&
        /^rec[A-Za-z0-9]{14}$/.test(String(row.content_items?.airtable_record_id || ""))
        ? [row.content_items.airtable_record_id] : [],
      // Active is not a typed column; schedule densify uses Enabled as the gate.
      Active: enabled,
      Output_Order: 0,
      Notes: row.notes || "",
      Scheduled_At: row.scheduled_at || "",
      Production_Request: requests,
      Brand: brands,
      ...Object.fromEntries(PRO_AUDIO_OVERRIDE_FIELDS
        .filter((name) => Object.prototype.hasOwnProperty.call(row.effective_resolution || {}, name))
        .map((name) => [name, row.effective_resolution[name]])),
    },
  };
}

/** Production Request Outputs for one parent request (Phase 6 SoR). */
export async function listSupabaseProductionRequestOutputs(env, productionRequestId, {
  includeInactive = false,
  limit = 200,
} = {}) {
  const requestId = String(productionRequestId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(requestId)) return null;
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const cap = Math.max(1, Math.min(500, Number(limit) || 200));
  const enabledFilter = includeInactive ? "" : "&enabled=eq.true";
  const rows = await supabaseRest(
    env,
    `production_request_outputs?or=(production_request_airtable_id.eq.${encodeURIComponent(requestId)}`
      + `,production_request_airtable_ids.cs.${encodeURIComponent(JSON.stringify([requestId]))})`
      + `&select=${PRO_OUTPUT_SELECT}${enabledFilter}`
      + `&order=created_at.asc.nullslast&limit=${cap}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.map(airtableShapedProOutputFromSupabase).filter((row) => row?.id);
}

export async function listSupabaseProductionRequestOutputsByIds(env, ids) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const wanted = [...new Set((ids || []).map((id) => String(id || "").trim()).filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id)))];
  if (!wanted.length) return [];
  const rows = [];
  for (let index = 0; index < wanted.length; index += 40) {
    const chunk = wanted.slice(index, index + 40);
    const page = await supabaseRest(
      env,
      `production_request_outputs?airtable_record_id=in.(${chunk.map(encodeURIComponent).join(",")})`
        + `&select=${PRO_OUTPUT_SELECT}&limit=40`,
    ).catch(() => null);
    if (!Array.isArray(page)) return null;
    rows.push(...page.filter((row) => row?.airtable_record_id));
  }
  return rows.map(airtableShapedProOutputFromSupabase).filter((row) => row?.id);
}

async function readProOutputRow(env, id) {
  const rows = await listSupabaseProductionRequestOutputsByIds(env, [id]);
  if (!Array.isArray(rows)) return null;
  return rows[0] || null;
}

/** Production Requests by RECORD_ID pack (Phase 6 SoR). */
export async function listSupabaseProductionRequestsByIds(env, ids) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const wanted = [...new Set((ids || []).map((id) => String(id || "").trim()).filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id)))];
  if (!wanted.length) return [];
  const rows = [];
  for (let index = 0; index < wanted.length; index += 40) {
    const chunk = wanted.slice(index, index + 40);
    const page = (await exactRequestRows(env, chunk, 40)) || await supabaseRest(
      withSupabaseEgressLane(env, "request_by_ids"),
      `production_requests?airtable_record_id=in.(${chunk.map(encodeURIComponent).join(",")})`
        + `&select=${REQUEST_SELECT}&limit=40`,
    ).catch(() => null);
    if (!Array.isArray(page)) return null;
    rows.push(...page.filter((row) => row?.airtable_record_id));
  }
  return rows.map(airtableShapedProductionRequestFromSupabase).filter((row) => row?.id);
}

/** Dedicated canonical discovery for existing automatic library work.
 * The exact lost-origin marker is only a discovery hint; the fenced claim
 * must verify the reciprocal Idea, actual masters and plan before recovery.
 */
export async function listSupabaseReadyAutomaticLibraryDrafts(env,{limit=100}={}) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env)!=="supabase") return null;
  const cap=Math.max(1,Math.min(100,Number(limit)||100));
  // This is the ready-library discovery list, not an execution read. Ranking
  // consumes variant STATUS, while reciprocal eligibility consumes masters,
  // plan, notes, identity and the legacy bag. A Ready master/plan cannot
  // qualify for the empty-selected-draft gate (which alone checks these
  // two heavy JSON documents). Canonical claimed work re-reads exact rows.
  // Do not change REQUEST_SELECT for ordinary execution/authorization.
  const select=REQUEST_SELECT.split(",").filter(column=>column!=="variant_manifest"&&column!=="production_job").join(",")
    .replace("idea_candidates(airtable_record_id)","idea_candidates!inner(airtable_record_id,production_mode,production_source)");
  const rows=await supabaseRest(env,
    "production_requests?request_status=in.(Draft,Ready,Submitted)&master_asset_status=eq.Ready&output_plan_status=eq.Ready"+
    "&idea_candidates.production_mode=eq.automatic&idea_candidates.production_source=eq.idea"+
    "&or=(production_notes.ilike.*origin=autonomous*,production_notes.eq."+encodeURIComponent("autonomous_resume=deferred reason=resume_missing_assets")+")"+
    "&"+REQUEST_ACTIVE+"&"+REQUEST_TEST_RUN_QUIET+"&select="+select+
    "&order=created_at.asc.nullslast&limit="+cap);
  if(!Array.isArray(rows))return null;
  return rows.map(airtableShapedProductionRequestFromSupabase).filter(r=>r?.id);
}

/**
 * Open Draft/Ready/Submitted Production Requests for one Idea via the FK.
 * Phase 6 SoR no longer maintains Airtable's reciprocal "Production Requests"
 * link on the Idea, so draft idempotency must query idea_candidate_id.
 */
async function readOpenProductionRequestRowsForIdea(env, ideaAirtableId, select) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const ideaId = String(ideaAirtableId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(ideaId)) return [];
  const ideaUuid = await resolveSupabaseLinkedId(env, "idea_candidates", ideaId);
  // No resolved canonical Idea identity is not proof of absent ownership.
  if (!ideaUuid) return null;
  const rows = await supabaseRest(
    withSupabaseEgressLane(env, "request_open_for_idea"),
    `production_requests?idea_candidate_id=eq.${encodeURIComponent(ideaUuid)}`
      // Include Promoted so ready-claim / sibling cleanup see the Idea owner
      // when the reciprocal Production Requests bag is hollow under Phase 6.
      + `&request_status=in.(Draft,Ready,Submitted,Promoted)`
      + `&${REQUEST_ACTIVE}`
      + `&select=${select}&order=created_at.desc.nullslast&limit=40`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows;
}

/** Identity-only ownership lookup: never transfer the request manifest just to retrieve IDs. */
export async function listSupabaseOpenProductionRequestIdsForIdea(env, ideaAirtableId) {
  const rows = await readOpenProductionRequestRowsForIdea(env, ideaAirtableId, "airtable_record_id");
  return Array.isArray(rows) ? rows.map((row) => row?.airtable_record_id).filter(Boolean) : null;
}

/**
 * #5098: ownership-only lookup with the same scope as
 * listSupabaseOpenProductionRequestsForIdea, returning [{id}] (null when
 * unavailable). For callers that only count open requests or compare their
 * IDs; never transfers master_assets/output_plan/variant_manifest (~18 KB/row).
 */
export async function listSupabaseOpenProductionRequestRefsForIdea(env, ideaAirtableId) {
  const ids = await listSupabaseOpenProductionRequestIdsForIdea(env, ideaAirtableId);
  return Array.isArray(ids) ? ids.map((id) => ({ id })) : null;
}

export async function listSupabaseOpenProductionRequestsForIdea(env, ideaAirtableId) {
  const rows = await readOpenProductionRequestRowsForIdea(env, ideaAirtableId, REQUEST_SELECT);
  return Array.isArray(rows) ? rows.map(airtableShapedProductionRequestFromSupabase).filter((row) => row?.id) : null;
}

/** Idea airtable ids that already have an open Production Request (FK). */
export async function listSupabaseIdeaIdsWithOpenProductionRequests(env, ideaAirtableIds) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const wanted = [...new Set((ideaAirtableIds || [])
    .map((id) => String(id || "").trim())
    .filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id)))];
  if (!wanted.length) return new Set();
  const open = new Set();
  for (let index = 0; index < wanted.length; index += 40) {
    const chunk = wanted.slice(index, index + 40);
    const ideaRows = await supabaseRest(
      env,
      `idea_candidates?airtable_record_id=in.(${chunk.map(encodeURIComponent).join(",")})`
        + `&select=id,airtable_record_id&limit=40`,
    ).catch(() => null);
    if (!Array.isArray(ideaRows) || !ideaRows.length) continue;
    const byUuid = new Map(ideaRows
      .filter((row) => row?.id && row?.airtable_record_id)
      .map((row) => [row.id, row.airtable_record_id]));
    if (!byUuid.size) continue;
    const uuids = [...byUuid.keys()];
    const prRows = await supabaseRest(
      env,
      `production_requests?idea_candidate_id=in.(${uuids.map(encodeURIComponent).join(",")})`
        + `&request_status=in.(Draft,Ready,Submitted,Promoted)`
        + `&${REQUEST_ACTIVE}`
        + `&select=idea_candidate_id&limit=200`,
    ).catch(() => null);
    if (!Array.isArray(prRows)) return null;
    for (const row of prRows) {
      const ideaRec = byUuid.get(row?.idea_candidate_id);
      if (ideaRec) open.add(ideaRec);
    }
  }
  return open;
}

/** Persist the reciprocal Idea → Production Request link Airtable no longer writes. */
export async function appendIdeaProductionRequestLink(env, ideaAirtableId, requestAirtableId) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured" };
  const ideaId = String(ideaAirtableId || "").trim();
  const requestId = String(requestAirtableId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(ideaId) || !/^rec[A-Za-z0-9]{14}$/.test(requestId)) {
    return { skipped: true, reason: "bad_id" };
  }
  const rows = await supabaseRest(
    env,
    `idea_candidates?airtable_record_id=eq.${encodeURIComponent(ideaId)}&select=airtable_record_id,payload,updated_at&limit=2`,
  ).catch(() => null);
  const existing = Array.isArray(rows) ? rows[0] : null;
  if (!existing) return { skipped: true, reason: "missing_idea" };
  if (rows.length !== 1 || existing.airtable_record_id !== ideaId || !existing.updated_at || !isPlainObject(existing.payload)) throw new Error("Idea link revision unavailable; reload");
  const prior = isPlainObject(existing.payload) ? existing.payload : {};
  const links = Array.isArray(prior["Production Requests"])
    ? prior["Production Requests"].map((id) => String(id || "").trim()).filter(Boolean)
    : [];
  if (links.includes(requestId)) return { ok: true, unchanged: true };
  const payload = { ...prior, "Production Requests": [...new Set([...links, requestId])] };
  const receipt = await supabaseRest(env, `idea_candidates?airtable_record_id=eq.${encodeURIComponent(ideaId)}&updated_at=eq.${encodeURIComponent(existing.updated_at)}&select=airtable_record_id,updated_at,payload`, {
    method: "PATCH",
    body: { payload, updated_at: new Date().toISOString() },
    headers: { Prefer: "return=representation" },
  });
  if (!Array.isArray(receipt) || receipt.length !== 1 || receipt[0].airtable_record_id !== ideaId ||
      !receipt[0].updated_at || !receipt[0].payload?.["Production Requests"]?.includes(requestId)) {
    throw new Error("Idea link revision changed or write unverified; reconcile existing request");
  }
  return { ok: true };
}

// #5098: callers that only pick candidates by job state read these four values
// (about 1 KB) instead of the full request (about 23 KB of assets, plan and notes).
const REQUEST_JOB_ONLY_SELECT = "airtable_record_id,request_status,production_job,promoted_content_airtable_id:publish_status->promoted_content_airtable_id";
function shapeRequestJobOnly(row) {
  const { id, fields } = airtableShapedProductionRequestFromSupabase({
    ...row, publish_status: { promoted_content_airtable_id: row.promoted_content_airtable_id },
  });
  // Expose only what was read, so an unread field is never mistaken for an empty one.
  return { id, fields: {
    Request_Status: fields.Request_Status,
    Studio_Production_Job_JSON: fields.Studio_Production_Job_JSON,
    Promoted_Content_Item: fields.Promoted_Content_Item,
  } };
}

/** Recent Production Requests with a non-blank Studio_Production_Job_JSON.
 * jobOnly rows carry the id, status, job and promoted content link, nothing else. */
export async function listSupabaseRequestsWithProductionJob(env, { limit = 50, statuses = null, unfinishedOnly = false, createdSince = null, jobOnly = false } = {}) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const cap = Math.max(1, Math.min(100, Number(limit) || 50));
  const allowed = (Array.isArray(statuses) ? statuses : [])
    .map((status) => String(status || "").trim())
    .filter((status) => ["Draft", "Ready", "Submitted", "Promoted", "Cancelled"].includes(status));
  const statusFilter = allowed.length
    ? `&request_status=in.(${allowed.map(encodeURIComponent).join(",")})`
    : "";
  // Watchdog must exclude terminal and synthetic requests BEFORE applying the cap.
  // Order by persisted job heartbeat, not the unrelated request row timestamp.
  // Other consumers retain their existing recent-record listing semantics.
  const watchdogFilter = unfinishedOnly
    ? "&and=(or(publish_status->>Test_Run_ID.is.null,publish_status->>Test_Run_ID.eq.),or(production_job->>step.is.null,production_job->>step.not.in.(done,escalated)))"
    : "";
  const cutoff = createdSince == null ? "" : new Date(createdSince).toISOString();
  const createdFilter = cutoff ? `&created_at=gte.${encodeURIComponent(cutoff)}` : "";
  const order = unfinishedOnly
    ? "production_job->>updated_at.asc.nullsfirst,id.asc"
    : "updated_at.desc.nullslast";
  const rows = await supabaseRest(
    withSupabaseEgressLane(env, "request_with_job"),
    `production_requests?production_job=not.is.null${statusFilter}${watchdogFilter}${createdFilter}`
      + `&select=${jobOnly ? REQUEST_JOB_ONLY_SELECT : REQUEST_SELECT}&order=${order}&limit=${cap}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows
    .map(jobOnly ? shapeRequestJobOnly : airtableShapedProductionRequestFromSupabase)
    .filter((row) => row?.id && String(row.fields?.Studio_Production_Job_JSON || "").trim());
}

/** Translate legacy Airtable link ids into authoritative Postgres FKs.
 * Never write a detached PRO during Supabase write SoR. Partial patches without
 * Production_Request preserve the existing FK, and an explicit empty link clears it.
 */
export function attachPlanScheduleRequestForeignKeys(rows, requestIdMap, { strict = false } = {}) {
  const mapped = [];
  for (const source of rows || []) {
    const row = { ...source };
    if (!Object.prototype.hasOwnProperty.call(row, "production_request_airtable_id")) {
      mapped.push(row);
      continue;
    }
    const refs = Array.isArray(row.production_request_airtable_ids) ? row.production_request_airtable_ids : [];
    if (strict && refs.length > 1) throw new Error("Multiple Production Requests link one output");
    const key = String(row.production_request_airtable_id || "").trim();
    if (!key) {
      row.production_request_id = null;
    } else {
      const uuid = requestIdMap.get(key);
      if (!uuid && strict) throw new Error("Production Request FK unresolved; refusing orphan output");
      if (uuid) row.production_request_id = uuid;
    }
    mapped.push(row);
  }
  return mapped;
}

export async function syncPlanScheduleRowsToSupabase(env, records, options = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured", ok: true, updated: 0 };
  const rows = (records || []).map((record) => mapPlanScheduleRow(record, options)).filter(Boolean);
  const keys = [...new Set(rows
    .map((row) => String(row.production_request_airtable_id || "").trim())
    .filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id)))];
  const requestIdMap = new Map();
  for (let i = 0; i < keys.length; i += 40) {
    const batch = keys.slice(i, i + 40);
    const linked = await supabaseRest(
      env, `production_requests?airtable_record_id=in.(${batch.map(encodeURIComponent).join(",")})`
        + `&select=id,airtable_record_id&limit=${batch.length}`,
    );
    if (!Array.isArray(linked)) throw new Error("Production Request FK lookup unavailable");
    for (const row of linked) {
      if (row?.id && row?.airtable_record_id) requestIdMap.set(row.airtable_record_id, row.id);
    }
  }
  const linkedRows = attachPlanScheduleRequestForeignKeys(rows, requestIdMap, {
    strict: studioPhase6WriteSource(env) === "supabase",
  });
  // Do not replace existing JSONB overrides with a sparse PATCH. A failed
  // existing-row read must stop the write instead of erasing explicit No.
  for (const row of linkedRows) {
    if (!row.effective_resolution) continue;
    const prior = await supabaseRest(env,
      `production_request_outputs?airtable_record_id=eq.${encodeURIComponent(row.airtable_record_id)}&select=effective_resolution&limit=1`);
    if (!Array.isArray(prior)) throw new Error("PRO audio override readback unavailable");
    row.effective_resolution = {
      ...(isPlainObject(prior[0]?.effective_resolution) ? prior[0].effective_resolution : {}),
      ...row.effective_resolution,
    };
  }
  const size = options.partial === true ? 1 : 40;
  for (let index = 0; index < linkedRows.length; index += size) {
    await upsertChunk(env, "production_request_outputs", linkedRows.slice(index, index + size));
  }
  return { ok: true, updated: linkedRows.length };
}

export async function listSupabasePlanScheduleRows(env, { brandAirtableId = "", startIso, endIso } = {}) {
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase plan occupancy read is not configured");
  const start = encodeURIComponent(startIso);
  const end = encodeURIComponent(endIso);
  const brand = /^rec[A-Za-z0-9]{14}$/.test(String(brandAirtableId || ""))
    ? `&brand_airtable_ids=cs.${encodeURIComponent(JSON.stringify([brandAirtableId]))}`
    : "";
  const select = "airtable_record_id,platform,output_type,scheduled_at,enabled,brand_airtable_id,brand_airtable_ids,production_request_airtable_id,production_request_airtable_ids";
  const rows = [];
  const pageSize = 500;
  for (let offset = 0; offset < 6000; offset += pageSize) {
    const page = await supabaseRest(
      env,
      `production_request_outputs?enabled=eq.true&scheduled_at=gte.${start}&scheduled_at=lt.${end}${brand}&select=${select}&order=scheduled_at.asc.nullslast&limit=${pageSize}&offset=${offset}`,
    );
    const batch = Array.isArray(page) ? page : [];
    if (!batch.length) break;
    rows.push(...batch.filter((row) => row?.airtable_record_id));
    if (rows.length > 6000) throw new Error("Supabase plan occupancy scan exceeded safety ceiling");
    if (batch.length < pageSize) break;
  }
  return rows.map(airtableShapedPlanScheduleRow);
}

async function syncAirtableCatalog(env, deps, table, fields, onRecords, maxPages) {
  const listRecordsPage = deps.listRecordsPage;
  if (typeof listRecordsPage !== "function") {
    return { skipped: true, reason: "listRecordsPage_missing", ok: true, updated: 0 };
  }
  let offset = null;
  let updated = 0;
  let pages = 0;
  while (pages < maxPages) {
    await deps.assertLease?.();
    const page = await listRecordsPage(env, table, { limit: 100, offset, fields: [...fields] });
    if (!page?.valid) throw new Error(`${table} catalog page was not valid`);
    const records = page.records || [];
    if (records.length) updated += await onRecords(records);
    pages += 1;
    offset = page.offset || null;
    if (!offset || !records.length) return { ok: true, updated, pages, done: true };
  }
  console.warn("Supabase catalog copy stopped at the page cap", table, maxPages);
  return { ok: true, updated, pages, done: false };
}

export async function syncCarouselSlideCatalogToSupabase(env, deps = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured", ok: true };
  const result = await syncAirtableCatalog(env, deps, "Carousel Slides", CAROUSEL_SLIDE_COPY_FIELDS, async (records) => {
    const saved = await syncCarouselSlideRecordsToSupabase(env, records);
    return saved.updated || 0;
  }, 80);
  return result;
}

export async function syncPlanScheduleCatalogToSupabase(env, deps = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured", ok: true };
  return syncAirtableCatalog(env, deps, "Production Request Outputs", PLAN_SCHEDULE_COPY_FIELDS, async (records) => {
    const saved = await syncPlanScheduleRowsToSupabase(env, records);
    return saved.updated || 0;
  }, 120);
}

const RENDER_HEAL_COPY_FIELDS = [
  "Render_Clip_List_JSON",
  "Remotion_Props_JSON",
  "Output_Filename",
  "Render_Total_Frames",
  "Final_File_Storage_Status",
  "Timing_Status",
  "Timing_Timeline_JSON",
  "Voiceover_URL",
  "Studio_Effective_Voiceover_Mode",
];
const RENDER_HEAL_COPY_FORMULA = 'AND({Test_Run_ID}=BLANK(),OR({Render_Status}="Blocked",{Render_Status}="Failed",{Render_Status}="Ready for Render",{Render_Status}="Ready to Render",{Render_Status}="Waiting in Render Queue",{Render_Status}="Rendering"))';
const RENDER_HEAL_FIELD_KEYS = [
  "Timing_Status",
  "Timing_Timeline_JSON",
  "Voiceover_URL",
  "Studio_Effective_Voiceover_Mode",
];

/** Columns only. Does not write error_messages, so the lean projection marker stays unset. */
export function mapRenderHealColumns(record) {
  const id = String(record?.id || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)) return null;
  const fields = record?.fields || {};
  const row = { airtable_record_id: id };
  const clips = jsonColumn(fields.Render_Clip_List_JSON);
  const props = jsonColumn(fields.Remotion_Props_JSON);
  if (clips != null) row.render_clip_list = clips;
  if (props != null) row.remotion_props = props;
  const filename = String(fields.Output_Filename || "").trim();
  if (filename) row.output_filename = filename;
  const frames = Number(fields.Render_Total_Frames);
  if (Number.isFinite(frames) && frames > 0) row.render_total_frames = Math.round(frames);
  const storage = String(fields.Final_File_Storage_Status || "").trim();
  if (storage) row.final_file_storage_status = storage;
  const healFields = {};
  for (const key of RENDER_HEAL_FIELD_KEYS) {
    const value = fields[key];
    if (value != null && value !== "") healFields[key] = value;
  }
  if (Object.keys(healFields).length) row.render_heal_fields = healFields;
  return Object.keys(row).length > 1 ? row : null;
}

async function patchRenderHealColumns(env, record) {
  if (!studioSupabaseConfigured(env)) return { updated: 0 };
  const row = mapRenderHealColumns(record);
  if (!row) return { updated: 0 };
  const { airtable_record_id: id, ...body } = row;
  await supabaseRest(env, `platform_outputs?airtable_record_id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
    headers: { Prefer: "return=minimal" },
  });
  return { updated: 1 };
}

export async function syncRenderHealColumnRecords(env, records) {
  let updated = 0;
  for (const record of records || []) {
    updated += (await patchRenderHealColumns(env, record)).updated || 0;
  }
  return { ok: true, updated };
}

export function creativeMasterExtraValue(fields = {}) {
  if (!Object.prototype.hasOwnProperty.call(fields, "Studio_Creative_Masters_JSON")) return undefined;
  const raw = fields.Studio_Creative_Masters_JSON;
  if (raw == null || raw === "") return "";
  return typeof raw === "string" ? raw : JSON.stringify(raw);
}

/** Merge the registry into extras. Does not stamp the lean projection marker. */
export async function mergeCreativeMasterExtras(env, records, options = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured", ok: true, updated: 0 };
  const rows = (records || []).filter((record) => /^rec[A-Za-z0-9]{14}$/.test(String(record?.id || "")));
  let updated = 0;
  for (let index = 0; index < rows.length; index += 40) {
    const chunk = rows.slice(index, index + 40);
    const ids = chunk.map((record) => encodeURIComponent(record.id)).join(",");
    const existing = await supabaseRest(
      env,
      `content_items?airtable_record_id=in.(${ids})&select=airtable_record_id,extras`,
    );
    const byId = new Map((existing || []).map((row) => [row.airtable_record_id, row.extras]));
    for (const record of chunk) {
      const value = options.blankWhenMissing === true
        ? (creativeMasterExtraValue(record.fields || {}) ?? "")
        : creativeMasterExtraValue(record.fields || {});
      if (value === undefined) continue;
      const extras = isPlainObject(byId.get(record.id)) ? { ...byId.get(record.id) } : {};
      if (extras.Studio_Creative_Masters_JSON === value) continue;
      extras.Studio_Creative_Masters_JSON = value;
      await supabaseRest(env, `content_items?airtable_record_id=eq.${encodeURIComponent(record.id)}`, {
        method: "PATCH",
        body: { extras },
        headers: { Prefer: "return=minimal" },
      });
      updated += 1;
    }
  }
  return { ok: true, updated };
}

export async function readSupabaseCreativeMasterContent(env, airtableId) {
  const id = String(airtableId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)) return null;
  const rows = await supabaseRest(
    env,
    `content_items?airtable_record_id=eq.${encodeURIComponent(id)}&select=airtable_record_id,content_number,content_title,content_status,primary_location,voiceover_status,thumbnail_url,created_at,content_profile_airtable_id,extras&limit=1`,
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row || !Object.prototype.hasOwnProperty.call(row.extras || {}, "Studio_Creative_Masters_JSON")) return null;
  return airtableShapedContentFromSupabase(row);
}

async function syncFilteredCatalog(env, deps, table, fields, filterFormula, onRecords, maxPages, sortField) {
  const listRecordsPage = deps.listRecordsPage;
  if (typeof listRecordsPage !== "function") {
    return { skipped: true, reason: "listRecordsPage_missing", ok: true, updated: 0 };
  }
  let offset = null;
  let updated = 0;
  let pages = 0;
  while (pages < maxPages) {
    await deps.assertLease?.();
    const page = await listRecordsPage(env, table, {
      limit: 100,
      offset,
      fields: [...fields],
      ...(filterFormula ? { filterFormula } : {}),
      ...(sortField ? { sortField, sortDirection: "desc" } : {}),
    });
    if (!page?.valid) throw new Error(`${table} catalog page was not valid`);
    const records = page.records || [];
    if (records.length) updated += await onRecords(records);
    pages += 1;
    offset = page.offset || null;
    if (!offset || !records.length) return { ok: true, updated, pages, done: true };
  }
  console.warn("Supabase catalog copy stopped at the page cap", table, maxPages);
  return { ok: true, updated, pages, done: false };
}

const RECOVERY_LEDGER_COPY_FIELDS = [
  "Event_Key", "Outcome", "Output_Record_ID", "Output_ID", "Reconciled_At",
  "Profile_ID", "Platform", "Output_Type", "Evidence_Source", "Post_ID",
  "Verified_At", "Actor", "Media_ID", "Details_JSON",
];

export async function syncQualityRecoveryCatalogToSupabase(env, deps = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured", ok: true };
  return syncFilteredCatalog(
    env,
    deps,
    "Quality Agent Recovery Ledger",
    RECOVERY_LEDGER_COPY_FIELDS,
    'AND({Outcome}="reconciled_published",{Reconciled_At}!="")',
    async (records) => {
      let updated = 0;
      for (const record of records) {
        await mirrorQualityRecoveryEvent(env, record);
        updated += 1;
      }
      return updated;
    },
    8,
    "",
  );
}

export async function syncRenderHealCatalogToSupabase(env, deps = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured", ok: true };
  const table = deps.outputTable || "Platform Outputs";
  return syncFilteredCatalog(env, deps, table, RENDER_HEAL_COPY_FIELDS, RENDER_HEAL_COPY_FORMULA, async (records) => {
    const saved = await syncRenderHealColumnRecords(env, records);
    return saved.updated || 0;
  }, 4, "Output_ID");
}

export async function syncCreativeMasterCatalogToSupabase(env, deps = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured", ok: true };
  const table = deps.contentTable || "Content Items";
  return syncFilteredCatalog(env, deps, table, ["Studio_Creative_Masters_JSON"], "", async (records) => {
    const saved = await mergeCreativeMasterExtras(env, records, { blankWhenMissing: true });
    return saved.updated || 0;
  }, 25, "");
}

function encodeDeskFilterValue(value) {
  return encodeURIComponent(String(value));
}

/**
 * PostgREST values used inside or=(...) / and=(...) must be double-quoted when
 * they contain spaces, or the logic-tree parser splits on the space (PGRST100).
 */
function encodeDeskLogicValue(value) {
  return encodeURIComponent(`"${String(value)}"`);
}

/** Blank jsonb bag field (missing or empty string). */
function blankErrorMessage(field) {
  return `or=(error_messages->>${field}.is.null,error_messages->>${field}.eq.)`;
}

/** Present jsonb bag field (not null and not empty). Top-level needs and=. */
function presentErrorMessage(field) {
  return `and=(error_messages->>${field}.not.is.null,error_messages->>${field}.neq.)`;
}

/**
 * TikTok draft reconcile clocks that used to be Airtable NOW()/DATEADD formulas.
 * Inbox drafts become due 15 minutes before Scheduled_Post_Date.
 */
function tiktokReconcileClockFilters(options = {}) {
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
  const inboxDueIso = encodeDeskFilterValue(new Date(nowMs + 15 * 60 * 1000).toISOString());
  const retryDueIso = encodeDeskFilterValue(new Date(nowMs).toISOString());
  const checkedBeforeIso = encodeDeskFilterValue(new Date(nowMs - 2 * 60 * 1000).toISOString());
  return {
    inboxDue: `or=(scheduled_post_date.is.null,scheduled_post_date.lte.${inboxDueIso})`,
    retryDue: `or=(publish_next_retry_at.is.null,publish_next_retry_at.lte.${retryDueIso})`,
    // Flatten blank + stale checks; nested or= inside or= is invalid PostgREST.
    lastCheckedDue: "or=(error_messages->>TikTok_Draft_Last_Checked_At.is.null,"
      + "error_messages->>TikTok_Draft_Last_Checked_At.eq.,"
      + `error_messages->>TikTok_Draft_Last_Checked_At.lt.${checkedBeforeIso})`,
  };
}

function tiktokReconcileOutputFilter(kind, options = {}) {
  const ordinary=options.ordinaryOnly===true?"&or=(error_messages->SM_Factory_Supabase_Approval_Receipt->>tiktok_forward_schedule.eq.ordinary-tiktok-v1,error_messages->SM_Factory_Supabase_Approval_Receipt->tiktok_photo_package->>version.eq.ordinary-tiktok-photo-v1)":"";
  const quiet = "test_run_id=is.null&do_not_publish=eq.false&platform=eq.TikTok"+ordinary;
  const armed = "auto_publish_enabled=eq.true";
  const blankPublishId = blankErrorMessage("TikTok_Draft_Publish_ID");
  const hasPublishId = presentErrorMessage("TikTok_Draft_Publish_ID");
  const clocks = tiktokReconcileClockFilters(options);
  const readyAssets = encodeDeskLogicValue("Ready for Assets");
  const readyDelivery = encodeDeskLogicValue("Ready for Delivery");
  const waitingSchedule = encodeDeskLogicValue("Waiting for Schedule");
  const processing = encodeDeskLogicValue("Processing");
  const retryPending = encodeDeskLogicValue("Retry Pending");
  const delivered = encodeDeskLogicValue("Draft Delivered — Manual Action Required");
  const completionReceived = encodeDeskLogicValue("Manual Completion Received");
  const ttd0 = encodeDeskLogicValue("*TTD0*");
  const ttd1 = encodeDeskLogicValue("*TTD1*");
  const ttd2 = encodeDeskLogicValue("*TTD2*");
  const ttd3 = encodeDeskLogicValue("*TTD3*");
  if (kind === "ttd0_ready") {
    // Due Waiting for Schedule promotes to Ready for Assets inside TTD0 reconcile.
    const status = `or=(tiktok_draft_status.eq.${readyAssets},tiktok_draft_status.eq.${waitingSchedule},`
      + `and(tiktok_draft_status.eq.${retryPending},error_messages->>Publish_Error_Stage.ilike.${ttd0}))`;
    return `${quiet}&${armed}&${blankPublishId}&${clocks.inboxDue}&${status}`;
  }
  if (kind === "ttd1_ready") {
    // Nested operators inside or= must be or(...)/and(...), not or= / and=.
    // Waiting for Schedule belongs on TTD0 (promote → assets), not TTD1 init.
    const status = `or=(tiktok_draft_status.eq.${readyDelivery},`
      + `and(tiktok_draft_status.eq.${retryPending},or(error_messages->>Publish_Error_Stage.ilike.${ttd1},`
      + "error_messages->>Publish_Error_Stage.eq.TTD_CAPACITY)))";
    return `${quiet}&${armed}&${blankPublishId}&${clocks.inboxDue}&${clocks.retryDue}&${status}`;
  }
  if (kind === "ttd2_processing") {
    const status = `or=(tiktok_draft_status.eq.${processing},`
      + `and(tiktok_draft_status.eq.${retryPending},error_messages->>Publish_Error_Stage.ilike.${ttd2}))`;
    // #3466: only poll already-created provider IDs for the exact five
    // early-inbox candidates; never widen initial TTD0/TTD1 admission.
    const scopedIds=historicalTikTokCatchupIds(Number.isFinite(Number(options.nowMs))?Number(options.nowMs):Date.now());
    const inboxDue=scopedIds.length?clocks.inboxDue.slice(0,-1)+",airtable_record_id.in.("+scopedIds.join(",")+"))":clocks.inboxDue;
    const base = `${quiet}&${hasPublishId}&${inboxDue}&${clocks.retryDue}&${status}`;
    if (options.requireAutoPublish !== false) {
      return `${base}&${armed}&published_at=is.null&${clocks.lastCheckedDue}`;
    }
    return base;
  }
  if (kind === "ttd3_email") {
    const status = `or=(tiktok_draft_status.eq.${delivered},tiktok_draft_status.eq.${completionReceived},`
      + `and(tiktok_draft_status.eq.${retryPending},error_messages->>Publish_Error_Stage.ilike.${ttd3}))`;
    return `${quiet}&${presentErrorMessage("TikTok_Draft_Delivered_At")}&${blankErrorMessage("TikTok_Draft_Email_Sent_At")}`
      + `&error_messages->>Manual_Completion_Status.eq.${encodeDeskFilterValue("Required")}&${status}`;
  }
  throw new Error("Unknown TikTok reconcile candidate list");
}

function igOpenCarouselFilter() {
  return "test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&platform=eq.Instagram"
    + `&or=(studio_output_type.eq.Carousel,platform_output_type.eq.${encodeDeskFilterValue("Instagram Carousel")})`;
}

/**
 * Candidate pages for desk heals that used to list Platform Outputs from Airtable.
 * Typed columns and the error-message bag are filtered here. The classifier still
 * decides whether a row is healed. The patch stays on the existing Airtable export.
 * Render heals read the clip-list columns. Those columns are not part of the lean row.
 */
export function deskHealOutputFilter(kind, options = {}) {
  const quiet = "test_run_id=is.null&do_not_publish=eq.false";
  if (kind === "approved_past_due_all") {
    // Include both dated clocks and ALL unconfirmed statuses, even when
    // Do_Not_Publish or retry-ineligible. These rows need visible decisions,
    // not automatic dispatch. Provider actions are never driven by this query.
    const clock = String(options.cutoffIso || new Date().toISOString());
    if (!/^\d{4}-\d{2}-\d{2}T/.test(clock)) throw new Error("Approved past-due scan needs a UTC clock");
    const at = encodeDeskFilterValue(clock);
    return `test_run_id=is.null&review_status=eq.Approved&output_status=eq.${encodeDeskFilterValue("Approved for Publishing")}`
      + `&publish_status=neq.Published&or=(scheduled_post_date.lt.${at},studio_scheduled_at.lt.${at})`;
  }
  if (kind === "native_photo") {
    const statuses = ["Ready for Review", "Approved for Publishing", "Published"]
      .map(encodeDeskFilterValue)
      .join(",");
    return `${quiet}&published_at=is.null&render_status=eq.${encodeDeskFilterValue("Native Photo Route")}`
      + `&output_status=in.(${statuses})`;
  }
  if (kind === "ig_too_many") {
    // Spaced ilike values inside or=() must be double-quoted (PGRST100).
    const error = `error_messages->>IG_Carousel_Error_Message.ilike.${encodeDeskLogicValue("*too little or too many attachments*")}`;
    const overflow = `and(error_messages->>IG_Carousel_Status.eq.${encodeDeskLogicValue("Children Ready")},error_messages->IG_Carousel_Child_Count.gt.10)`;
    const parentBlank = "or=(error_messages->>IG_Carousel_Parent_Container_ID.is.null,error_messages->>IG_Carousel_Parent_Container_ID.eq.)";
    return `${igOpenCarouselFilter()}&${parentBlank}&or=(${error},${overflow})`;
  }
  if (kind === "ig_verify_race") {
    return `${igOpenCarouselFilter()}&error_messages->>IG_Carousel_Error_Message.ilike.${encodeDeskLogicValue("*AP1C child-ID verification mismatch*")}`;
  }
  if (kind === "ig_poll_failure") {
    // #4038 1145: spaced AP2C messages inside or=() were unquoted → empty scan
    // → 8128/1076 never reached recreate_required_children_once_ap1c.
    const terminal = `error_messages->>IG_Carousel_Error_Message.ilike.${encodeDeskLogicValue("*AP2C verified terminal child failure or poll timeout*")}`;
    const mismatch = `error_messages->>IG_Carousel_Error_Message.ilike.${encodeDeskLogicValue("*AP2C verified child-count mismatch*")}`;
    return `${igOpenCarouselFilter()}&or=(${terminal},${mismatch})`;
  }
  if (kind === "ig_rate_limit") {
    return `${igOpenCarouselFilter()}&error_messages->>IG_Carousel_Error_Message.ilike.${encodeDeskLogicValue("*User is performing too many actions*")}`;
  }
  if (kind === "stale_rfr") {
    const armed = ["Ready to Schedule", "Ready to Publish", "Scheduled", "Publishing"]
      .map(encodeDeskFilterValue)
      .join(",");
    const approved = `review_status.eq.Approved,publish_status.in.(${armed})`;
    const withFile = "final_file_url.not.is.null,final_file_url.neq.";
    const withCover = "thumbnail_url.not.is.null,thumbnail_url.neq.";
    const withCaption = "output_caption.not.is.null,output_caption.neq.";
    // Three verified branches; never mutate a hold, revision, or unpublished
    // incomplete render. Past recoveries only scanned Ready for Review and
    // permanently missed approved In Production + rendered blank-status rows.
    return `${quiet}&published_at=is.null&or=(`
      + `and(output_status.eq.${encodeDeskFilterValue("Ready for Review")},${approved}),`
      + `and(output_status.eq.${encodeDeskFilterValue("In Production")},${approved},${withFile}),`
      + `and(output_status.is.null,render_status.eq.Rendered,review_status.is.null,publish_status.is.null,`
      + `${withFile},${withCover},${withCaption},scheduled_post_date.is.null,studio_scheduled_at.is.null))`;
  }
  if (kind === "published_status_drift") {
    const stale = ["Ready for Review", "Approved for Publishing", "In Production"]
      .map(encodeDeskFilterValue).join(",");
    return `${quiet}&published_at=not.is.null&publish_status=eq.Published&review_status=eq.Approved`
      + `&output_status=in.(${stale})`;
  }
  if (kind === "phantom_rerender") {
    const nativeOrFile = `or=(render_status.eq.${encodeDeskFilterValue("Native Photo Route")},`
      + "and(final_file_url.not.is.null,final_file_url.neq.))";
    return `${quiet}&published_at=is.null&output_status=eq.${encodeDeskFilterValue("In Production")}`
      + `&review_status=eq.${encodeDeskFilterValue("Changes Requested")}&${nativeOrFile}`;
  }
  if (kind === "live_failed") {
    const live = [
      "published_at.not.is.null",
      "and(platform_post_url.not.is.null,platform_post_url.neq.)",
      "error_messages->>Platform_Post_ID.not.is.null",
      "error_messages->>YouTube_Video_ID.not.is.null",
    ].join(",");
    return `${quiet}&publish_status=eq.Failed&or=(${live})`;
  }
  if (kind === "ttd0_blank_draft") {
    const route = "or=(error_messages->>Publish_Error_Stage.eq.TTD0_ROUTE,"
      + `error_messages->>Publish_Error_Message.ilike.${encodeDeskFilterValue("*TTD0 found neither*")})`;
    return `${quiet}&platform=eq.TikTok&publish_status=eq.Failed&${route}`;
  }
  if (kind === "ttd_processing_missing_id") {
    const blankPublishId = "or=(error_messages->>TikTok_Draft_Publish_ID.is.null,error_messages->>TikTok_Draft_Publish_ID.eq.)";
    return `${quiet}&platform=eq.TikTok&auto_publish_enabled=eq.true&published_at=is.null`
      + `&tiktok_draft_status=eq.Processing&${blankPublishId}`;
  }
  if (kind === "tiktok_wiped_approval") {
    const blankApproval = "or=(output_status.is.null,review_status.is.null)";
    return `${quiet}&platform=eq.TikTok&auto_publish_enabled=eq.true&published_at=is.null`
      + `&publish_status=eq.${encodeDeskFilterValue("Ready to Schedule")}`
      + `&tiktok_draft_status=eq.${encodeDeskFilterValue("Waiting for Schedule")}`
      + `&${blankApproval}`;
  }
  if (kind === "ttd0_ready" || kind === "ttd1_ready" || kind === "ttd2_processing" || kind === "ttd3_email") {
    return tiktokReconcileOutputFilter(kind, options);
  }
  if (kind === "fresh_publish_ready") {
    // Supabase SoR initial-publication lane. Keep historical attempts blocked
    // except explicitly audited, single approval-time scheduled-hold markers.
    // The per-output second preflight validates original timestamps, current
    // approved state, zero native attempts and absence of provider identity.
    // The R2 one-shot fence still prevents a second external create.
    const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
    const due = encodeDeskFilterValue(new Date(nowMs).toISOString());
    const tiktokLead = encodeDeskFilterValue(new Date(nowMs + 15 * 60000).toISOString());
    const auditedEarlyHold = "and(error_messages->>Studio_Publish_Dispatch_Count.eq.1,"
      + "error_messages->>Studio_Early_Hold_Recovery_Proof.eq.issue-2340-scheduled-hold-v1)";
    const neverDispatched = "or=(error_messages->>Studio_Publish_Dispatch_Count.is.null,"
      + "error_messages->>Studio_Publish_Dispatch_Count.eq.0," + auditedEarlyHold + ")";
    // A never-attempted approved row may have retry=false; the per-record
    // preflight rejects any prior remote attempt or ID. Honor cooldowns.
    const retryDue = `or=(publish_next_retry_at.is.null,publish_next_retry_at.lte.${due})`;
    const scheduled = `or=(scheduled_post_date.lte.${due},and(platform.eq.TikTok,scheduled_post_date.lte.${tiktokLead}))`;
    return `${quiet}&auto_publish_enabled=eq.true&review_status=eq.Approved&published_at=is.null`
      + `&output_status=eq.${encodeDeskFilterValue("Approved for Publishing")}`
      + `&publish_status=in.(${["Ready to Publish", "Ready to Schedule"].map(encodeDeskFilterValue).join(",")})`
      + `&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)`
      + `&${neverDispatched}&${retryDue}&${scheduled}`;
  }
  if (kind === "overdue_scheduled") {
    const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now();
    const dueIso = encodeDeskFilterValue(new Date(nowMs).toISOString());
    // Top-level eq filters use plain URL encoding; quoted logic values are for or=/and= only.
    return `${quiet}&auto_publish_enabled=eq.true&published_at=is.null`
      + `&output_status=eq.${encodeDeskFilterValue("Approved for Publishing")}`
      + `&review_status=eq.Approved`
      + `&publish_status=eq.${encodeDeskFilterValue("Ready to Schedule")}`
      + `&scheduled_post_date=not.is.null&scheduled_post_date=lt.${dueIso}`;
  }
  if (kind === "fb_story_remote") {
    const stage = "or=(error_messages->>Publish_Error_Stage.eq.FACEBOOK_STORY_RATE_LIMIT_368,"
      + "error_messages->>Publish_Error_Stage.eq.FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING)";
    const postBlank = "or=(error_messages->>Platform_Post_ID.is.null,error_messages->>Platform_Post_ID.eq.)";
    const mediaPresent = "and(error_messages->>Platform_Media_ID.not.is.null,error_messages->>Platform_Media_ID.neq.)";
    return `test_run_id=is.null&platform=eq.Facebook&platform_output_type=eq.${encodeDeskFilterValue("Facebook Story")}`
      + `&published_at=is.null&${stage}&${postBlank}&${mediaPresent}`;
  }
  if (kind === "fb_story_evidenced") {
    const stale = "or=(publish_status.neq.Published,output_status.neq.Published,"
      + "and(error_messages->>Publish_Error_Stage.not.is.null,error_messages->>Publish_Error_Stage.neq.))";
    return `test_run_id=is.null&platform=eq.Facebook&platform_output_type=eq.${encodeDeskFilterValue("Facebook Story")}`
      + `&published_at=not.is.null&and(error_messages->>Platform_Post_ID.not.is.null,error_messages->>Platform_Post_ID.neq.)&${stale}`;
  }
  if (kind === "fb_preapproval") {
    const stage = "or=(error_messages->>Publish_Error_Stage.eq.FACEBOOK_STORY_RATE_LIMIT_368,"
      + "error_messages->>Publish_Error_Stage.eq.FBS3_RATE_LIMIT,"
      + "error_messages->>Publish_Error_Stage.eq.FB_GRAPH_RATE_LIMIT)";
    return `${quiet}&platform=eq.Facebook&${stage}`;
  }
  if (kind === "fb_note_recovery") {
    return `test_run_id=is.null&platform=eq.Facebook&platform_output_type=eq.${encodeDeskFilterValue("Facebook Story")}`
      + "&publish_status=eq.Published&output_status=eq.Published"
      + "&and(error_messages->>Platform_Post_ID.not.is.null,error_messages->>Platform_Post_ID.neq.)"
      + `&error_messages->>Studio_Publish_Dispatch_Note.ilike.${encodeDeskFilterValue("*QA-AUTOVERIFY-RECOVERED:*")}`;
  }
  if (kind === "ig_stale_reel") {
    const cutoff = String(options.cutoffIso || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}T/.test(cutoff)) throw new Error("Instagram stale reel scan needs a cutoff");
    const before = encodeDeskFilterValue(cutoff);
    const reel = `platform=eq.Instagram&platform_output_type=eq.${encodeDeskFilterValue("Instagram Reel")}&publish_status=eq.Publishing`;
    const locked = `and(error_messages->>Publish_Locked_By.eq.AP1-IG,error_messages->>Publish_Locked_At.lt.${before})`;
    const blankLock = "or=(error_messages->>Publish_Locked_By.is.null,error_messages->>Publish_Locked_By.eq.)";
    const blankLockAt = "or=(error_messages->>Publish_Locked_At.is.null,error_messages->>Publish_Locked_At.eq.)";
    const blankStarted = "or=(error_messages->>Publish_Started_At.is.null,error_messages->>Publish_Started_At.eq.)";
    const proof = "or=("
      + `error_messages->>Output_Notes.ilike.${encodeDeskFilterValue("*QA-IG-STALE-UPLOAD: AP1-IG review guard refused continuation*")},`
      + "and(error_messages->>Platform_Post_ID.not.is.null,error_messages->>Platform_Post_ID.neq.),"
      + "and(error_messages->>Platform_Media_ID.not.is.null,error_messages->>Platform_Media_ID.neq.))";
    const unlocked = `and(${blankLock},${blankLockAt},${blankStarted},error_messages->>Last_Publish_Attempt_At.lt.${before},${proof})`;
    return `${reel}&or=(${locked},${unlocked})`;
  }
  if (kind === "failed_status") {
    const message = "and(error_messages->>Publish_Error_Message.not.is.null,error_messages->>Publish_Error_Message.neq.,"
      + `or=(publish_status.eq.${encodeDeskFilterValue("Ready to Publish")},publish_status.eq.Publishing))`;
    return `${quiet}&published_at=is.null&or=(publish_status.eq.Failed,${message})`;
  }
  if (kind === "ig_reel_ambiguous_failed") {
    const reel = encodeDeskFilterValue("Instagram Reel");
    const ambiguous = [
      "*ambiguous*",
      "*2207076*",
      "*2207082*",
      "*media upload has failed*",
    ].map((needle) => "error_messages->>Publish_Error_Message.ilike." + encodeDeskFilterValue(needle)).join(",");
    // Output_Notes also carries the ERROR/2207076 text after reconcile.
    const noteAmbiguous = [
      "*ambiguous*",
      "*2207076*",
      "*2207082*",
      "*media upload has failed*",
    ].map((needle) => "error_messages->>Output_Notes.ilike." + encodeDeskFilterValue(needle)).join(",");
    const publishing = encodeDeskFilterValue("Publishing");
    // #4874: this is a mutation candidate scan, not the Home Failed inventory.
    // Apply the same retained-hold and approved authority fences before LIMIT,
    // so a permanently held or attempted saved ID cannot starve eligible work.
    // No extra requests or wider projection; the independent provider lane
    // owns rows with a prior ambiguous arm until its outcome is reconciled.
    const note = "error_messages->>Studio_Publish_Dispatch_Note";
    const notArmed = `or=(${note}.is.null,and(${note}.not.ilike.${encodeDeskFilterValue("*IG_REEL_AMBIGUOUS_RECONCILE*")},${note}.not.ilike.${encodeDeskFilterValue("*IG_REEL_AMBIGUOUS_REQUEUE*")}))`;
    return `${quiet}&platform=eq.Instagram&platform_output_type=eq.${reel}`
      + `&publish_status=in.(Failed,${publishing})&published_at=is.null&platform_post_url=is.null`
      + `&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.${encodeDeskFilterValue("Approved for Publishing")}&publish_method=eq.Automated`
      + "&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)"
      + "&or=(publish_retry_eligible.is.null,publish_retry_eligible.eq.true)"
      + "&error_messages->>Platform_Media_ID=not.is.null"
      + `&${notArmed}&or=(${ambiguous},${noteAmbiguous})`;
  }
  if (kind === "render_vo") {
    return "test_run_id=is.null&render_status=eq.Blocked&render_clip_list=not.is.null"
      + `&error_messages->>Remotion_Error_Message.ilike.${encodeDeskFilterValue("*Spoken audio must never run past the video end*")}`;
  }
  if (kind === "render_private_drive") {
    const msg = `or=(error_messages->>Remotion_Error_Message.ilike.${encodeDeskFilterValue("*PRIVATE_DRIVE_WATERMARK*")},`
      + `error_messages->>Final_File_Error_Message.ilike.${encodeDeskFilterValue("*PRIVATE_DRIVE_WATERMARK*")},`
      + `error_messages->>Remotion_Error_Message.ilike.${encodeDeskFilterValue("*watermark*")})`;
    return "test_run_id=is.null&render_status=in.(Blocked,Failed)"
      + `&or=(remotion_job_id.is.null,remotion_job_id.eq.)&or=(final_file_url.is.null,final_file_url.eq.)&${msg}`;
  }
  if (kind === "render_unfetchable") {
    return `test_run_id=is.null&render_status=in.(${encodeDeskFilterValue("Ready for Render")},Failed)`
      + "&or=(remotion_job_id.is.null,remotion_job_id.eq.)&or=(final_file_url.is.null,final_file_url.eq.)"
      + "&render_clip_list=not.is.null";
  }
  if (kind === "render_ready_typo") {
    return `test_run_id=is.null&render_status=eq.${encodeDeskFilterValue("Ready to Render")}`
      + "&or=(remotion_job_id.is.null,remotion_job_id.eq.)&render_clip_list=not.is.null"
      + "&output_filename=not.is.null&render_total_frames=gt.0"
      + `&format=neq.Story&studio_output_type=neq.Story`
      + "&and(error_messages->>Composition_ID.not.is.null,error_messages->>Composition_ID.neq.)";
  }
  if (kind === "render_queue") {
    // #4273: match the ordinary claim's hold fence before selecting its queue heads.
    // A recovery-fanout publish-only hold intentionally permits review rendering.
    // Do not clear holds or remove these rows from the diagnostic inventory.
    const admission = options.admissionOnly
      ? `&output_status=eq.${encodeDeskFilterValue("In Production")}&published_at=is.null&or=(publish_hold_reason.eq.${encodeDeskLogicValue("Recovery fanout requires separate safety verification before publishing.")},and(or(do_not_publish.is.null,do_not_publish.eq.false),or(publish_hold_reason.is.null,publish_hold_reason.eq.)),and(airtable_record_id.in.(recq0605L8XrZbODp,receTWWl1nYV8rB0b),render_status.eq.${encodeDeskLogicValue("Ready for Render")},review_status.eq.${encodeDeskLogicValue("Changes Requested")},publish_status.eq.${encodeDeskLogicValue("Not Ready")},do_not_publish.eq.true,auto_publish_enabled.eq.false,publish_hold_source.eq.factory-scoped-mix-4324,publish_hold_reason.eq.${encodeDeskLogicValue("Selected-output mix requires independent QA")},scheduled_post_date.is.null,studio_scheduled_at.is.null,youtube_scheduled_publish_at.is.null,error_messages->Studio_Scoped_Mix_4324->>state.eq.claimed))`
      : "";
    return `test_run_id=is.null&render_status=in.(${encodeDeskFilterValue("Ready for Render")},${encodeDeskFilterValue("Waiting in Render Queue")})`
      + "&or=(remotion_job_id.is.null,remotion_job_id.eq.)&render_clip_list=not.is.null"
      + "&output_filename=not.is.null&render_total_frames=gt.0&or=(final_file_url.is.null,final_file_url.eq.)"
      + "&and(error_messages->>Composition_ID.not.is.null,error_messages->>Composition_ID.neq.)" + admission;
  }
  if (kind === "inprod_blank_render") {
    // Blank Render_Status + Selected package never matched Ready|Waiting queue.
    // Waiting without Remotion_Job_ID is included so heal can stamp Ready.
    const statuses = [
      encodeDeskFilterValue("Ready for Render"),
      encodeDeskFilterValue("Ready to Render"),
      encodeDeskFilterValue("Waiting in Render Queue"),
    ].join(",");
    return "test_run_id=is.null&published_at=is.null&do_not_publish=eq.false"
      + `&output_status=eq.${encodeDeskFilterValue("In Production")}`
      + `&error_messages->>Asset_Selection_Status.eq.${encodeDeskFilterValue("Selected")}`
      + `&or=(render_status.is.null,render_status.eq.,render_status.in.(${statuses}))`
      + "&or=(remotion_job_id.is.null,remotion_job_id.eq.)&render_clip_list=not.is.null"
      + "&output_filename=not.is.null&render_total_frames=gt.0&or=(final_file_url.is.null,final_file_url.eq.)"
      + "&and(error_messages->>Composition_ID.not.is.null,error_messages->>Composition_ID.neq.)";
  }
  if (kind === "render_stale_final") {
    // Match Airtable: uploaded final + live Remotion status, OR blank/Rendered
    // Render_Status with Final_File_URL while Output_Status is still In Production.
    const live = ["Rendering", "Ready for Render", "Ready to Render", "Waiting in Render Queue"]
      .map(encodeDeskFilterValue)
      .join(",");
    const withJobUploaded = `and(render_status.in.(${live}),remotion_job_id.not.is.null,remotion_job_id.neq.,final_file_storage_status.eq.Uploaded)`;
    const blankOrRendered = "or(render_status.is.null,render_status.eq.,render_status.eq.Rendered)";
    return "test_run_id=is.null&published_at=is.null&do_not_publish=eq.false"
      + "&and(final_file_url.not.is.null,final_file_url.neq.)"
      + `&output_status=in.(${encodeDeskFilterValue("In Production")},Rendering)`
      + `&or=(${withJobUploaded},${blankOrRendered})`;
  }
  if (kind === "shared_render_strand") {
    const types = ["Reel", "Short", "Video Draft", "Story"].map(encodeDeskFilterValue).join(",");
    return `${quiet}&published_at=is.null`
      + `&output_status=in.(${encodeDeskFilterValue("In Production")},Rendering)`
      + "&or=(final_file_url.is.null,final_file_url.eq.)"
      + `&studio_output_type=in.(${types})`;
  }
  if (kind === "shared_render_source") {
    const contentId = String(options.contentAirtableId || "").trim();
    if (!/^rec[A-Za-z0-9]{14}$/.test(contentId)) {
      throw new Error("shared_render_source needs contentAirtableId");
    }
    const types = ["Reel", "Short", "Video Draft", "Story"].map(encodeDeskFilterValue).join(",");
    const finished = `or=(render_status.eq.Rendered,output_status.eq.${encodeDeskFilterValue("Ready for Review")},output_status.eq.${encodeDeskFilterValue("Approved for Publishing")})`;
    return `${quiet}&content_item_airtable_id=eq.${encodeURIComponent(contentId)}`
      + "&and(final_file_url.not.is.null,final_file_url.neq.)"
      + `&studio_output_type=in.(${types})&${finished}`;
  }
  if (kind === "render_failed") {
    // Include Failed rows that still hold a stale Remotion_Job_ID. Blank-job
    // Failed tips are the classic R4_FAILED_REQUEUE shape; Home also parks
    // Download-failed-500 / mutation-not-confirmed tips with a dead job id and
    // blank Final_File_URL — those must enter the same heal loop.
    return "test_run_id=is.null&render_status=eq.Failed"
      + "&or=(final_file_url.is.null,final_file_url.eq.)";
  }
  if (kind === "render_active") {
    return "test_run_id=is.null&render_status=eq.Rendering"
      + "&and(remotion_job_id.not.is.null,remotion_job_id.neq.)&or=(final_file_url.is.null,final_file_url.eq.)";
  }
  if (kind === "render_long") {
    const cutoff = encodeURIComponent(new Date(Date.now() - 15 * 60 * 1000).toISOString());
    return "test_run_id=is.null&render_status=eq.Rendering"
      + "&and(remotion_job_id.not.is.null,remotion_job_id.neq.)&or=(final_file_url.is.null,final_file_url.eq.)"
      + `&updated_at=lt.${cutoff}`;
  }
  if (kind === "inventory_ready_no_job") {
    return `test_run_id=is.null&render_status=eq.${encodeDeskFilterValue("Ready for Render")}`
      + "&or=(remotion_job_id.is.null,remotion_job_id.eq.)";
  }
  if (kind === "inventory_unfetchable") {
    const statuses = [encodeDeskFilterValue("Ready for Render"), "Rendering", "Failed"].join(",");
    return `test_run_id=is.null&render_status=in.(${statuses})&render_clip_list=not.is.null`;
  }
  if (kind === "inventory_orphan") {
    return `test_run_id=is.null&output_status=eq.${encodeDeskFilterValue("In Production")}`
      + "&published_at=is.null&or=(remotion_job_id.is.null,remotion_job_id.eq.)";
  }
  if (kind === "inventory_continuation") {
    const cutoff = encodeURIComponent(new Date(Date.now() - 15 * 60 * 1000).toISOString());
    const closed = ["Published", encodeDeskFilterValue("Approved for Publishing"), encodeDeskFilterValue("Ready for Review")].join(",");
    return "test_run_id=is.null&published_at=is.null"
      + `&output_status=not.in.(${closed})`
      + "&error_messages->Production_Request_Output=not.is.null"
      + `&updated_at=lt.${cutoff}`;
  }
  if (kind === "inventory_az_ready") {
    return `test_run_id=is.null&output_status=eq.${encodeDeskFilterValue("Ready for Review")}`
      + "&and(final_file_url.not.is.null,final_file_url.neq.)"
      + "&and(output_caption.not.is.null,output_caption.neq.)"
      + "&and(thumbnail_url.not.is.null,thumbnail_url.neq.)"
      + `&or=(review_status.is.null,review_status.eq.,review_status.eq.${encodeDeskFilterValue("Review Sent")})`;
  }
  if (kind === "inventory_approved_dispatch") {
    const cutoff = encodeURIComponent(new Date(Date.now() - 15 * 60 * 1000).toISOString());
    return `test_run_id=is.null&output_status=eq.${encodeDeskFilterValue("Approved for Publishing")}`
      + `&published_at=is.null&platform=neq.TikTok&updated_at=lt.${cutoff}`;
  }
  if (kind === "inventory_published_cover") {
    const reel = ["Reel", "Short"].map(encodeDeskFilterValue).join(",");
    const named = ["Instagram Reel", "Facebook Reel", "YouTube Short"].map(encodeDeskFilterValue).join(",");
    return "test_run_id=is.null"
      + `&and=(or(output_status.eq.Published,publish_status.eq.Published),or(studio_output_type.in.(${reel}),platform_output_type.in.(${named})))`;
  }
  // Catalog scans in gatherStudioDeskInventory — same classifiers, Supabase pages.
  if (kind === "rfr_locked") {
    const statuses = ["Ready for Review"].map(encodeDeskFilterValue).join(",");
    const review = encodeDeskFilterValue("Review Sent");
    const rendered = encodeDeskFilterValue("Rendered");
    const native = encodeDeskFilterValue("Native Photo Route");
    return "test_run_id=is.null&published_at=is.null"
      + `&or=(output_status.in.(${statuses}),review_status.eq.${review},`
      + `render_status.eq.${rendered},render_status.eq.${native})`;
  }
  if (kind === "native_photo_unarmed") {
    return `${quiet}&published_at=is.null`
      + `&render_status.eq.${encodeDeskFilterValue("Native Photo Route")}`
      + `&output_status.eq.${encodeDeskFilterValue("Approved for Publishing")}`
      + `&or=(review_status.is.null,review_status.neq.Approved,publish_status.is.null,auto_publish_enabled.eq.false)`;
  }
  if (kind === "youtube_private_source") {
    const blankVideo = "or=(error_messages->>YouTube_Video_ID.is.null,error_messages->>YouTube_Video_ID.eq.)";
    const terminal = `youtube_stage.eq.${encodeDeskFilterValue("Terminal Error")}`;
    const yt1 = "youtube_stage.eq.YT1";
    const pub = ["Failed", "Manual Publish Required", "Ready to Publish"]
      .map(encodeDeskFilterValue).join(",");
    const uploadFailed = `error_messages->>YouTube_Upload_Status.eq.Failed`;
    return `${quiet}&platform=eq.YouTube&output_status=eq.${encodeDeskFilterValue("Approved for Publishing")}`
      + `&${blankVideo}&or=(${terminal},and(${yt1},or(publish_status.in.(${pub}),${uploadFailed})))`;
  }
  if (kind === "youtube_cover_quota") {
    const stages = [
      "error_messages->>Publish_Error_Stage.ilike.*YTS2_POLL*",
      "error_messages->>Publish_Error_Stage.ilike.*YTS2_THUMBNAIL*",
      "error_messages->>Publish_Error_Stage.ilike.*YTS2_QUOTA*",
      "error_messages->>Publish_Error_Stage.ilike.*YTS1*",
      "error_messages->>Publish_Error_Stage.ilike.*YTP1*",
    ].join(",");
    const quota = [
      "error_messages->>YouTube_Error_Message.ilike.*quota*",
      "error_messages->>YouTube_Error_Message.ilike.*failed 403*",
      "error_messages->>Publish_Error_Message.ilike.*quota*",
    ].join(",");
    return `${quiet}&platform=eq.YouTube&publish_status=neq.Published&or=(${stages})&or=(${quota})`;
  }
  if (kind === "youtube_manual_live") {
    const manual = encodeDeskFilterValue("Manual Publish Required");
    const required = encodeDeskFilterValue("Required");
    const hasVideo = "error_messages->>YouTube_Video_ID.not.is.null";
    const hasUrl = "and(platform_post_url.not.is.null,platform_post_url.neq.)";
    const hasPostId = "and(error_messages->>Platform_Post_ID.not.is.null,error_messages->>Platform_Post_ID.neq.)";
    return `${quiet}&platform=eq.YouTube`
      + `&publish_status=neq.Published&publish_status=neq.${encodeDeskFilterValue("Published Privately")}`
      + `&output_status=neq.Published`
      + `&or=(publish_status.eq.${manual},error_messages->>Manual_Fallback_Required.eq.true,error_messages->>Manual_Completion_Status.eq.${required})`
      + `&or=(${hasVideo},${hasUrl},${hasPostId})`;
  }
  if (kind === "youtube_manual_rearm") {
    const manual = encodeDeskFilterValue("Manual Publish Required");
    const blankVideo = "or=(error_messages->>YouTube_Video_ID.is.null,error_messages->>YouTube_Video_ID.eq.)";
    const retryDue = "or=(publish_next_retry_at.is.null,publish_next_retry_at.lte.now())";
    return `${quiet}&platform=eq.YouTube&publish_status=eq.${manual}`
      + `&publish_retry_eligible=eq.true&${blankVideo}&${retryDue}`;
  }
  // #4038: YT1 upload continuation (2885). Flat filters only. PostgREST needs
  // column=op.value (not column.op.value) or the clause is ignored and the
  // scan returns unrelated rows — guarded YT1 never saw 2885 under 1143.
  // Past-due only so future YT1 prep rows cannot steal the guarded limit.
  if (kind === "youtube_yt1_saved_job") {
    const checkedBefore = encodeDeskFilterValue(new Date(Date.now() - 2 * 60_000).toISOString());
    return `${quiet}&platform=eq.YouTube&youtube_stage=eq.YT1&auto_publish_enabled=eq.true`
      + `&review_status=eq.Approved&output_status=eq.${encodeDeskFilterValue("Approved for Publishing")}`
      + `&publish_method=eq.Automated&publish_status=in.(Publishing,Ready%20to%20Publish)&published_at=is.null&platform_post_url=is.null`
      + `&publish_hold_reason=is.null&scheduled_post_date=lte.now()&${presentErrorMessage("YouTube_Upload_Job_ID")}`
      + "&or=(error_messages->>YouTube_Video_ID.is.null,error_messages->>YouTube_Video_ID.eq.)"
      + "&or=(error_messages->>Platform_Post_ID.is.null,error_messages->>Platform_Post_ID.eq.)"
      + "&or=(publish_next_retry_at.is.null,publish_next_retry_at.lte.now())"
      + `&or=(error_messages->>YouTube_Last_Checked_At.is.null,error_messages->>YouTube_Last_Checked_At.eq.,error_messages->>YouTube_Last_Checked_At.lt.${checkedBefore})`;
  }
  // Due YouTube Shorts never reached YT0 under SoR: the Airtable formula scan
  // is retired, and this stage previously had no Supabase deskKind. Virgin
  // Ready-to-Publish Shorts then sat on Home Past Due until a runner pulse.
  if (kind === "youtube_yt0") {
    const blankVideo = "or=(error_messages->>YouTube_Video_ID.is.null,error_messages->>YouTube_Video_ID.eq.)";
    const retryDue = "or=(publish_next_retry_at.is.null,publish_next_retry_at.lte.now())";
    const stageReady = "or=(youtube_stage.is.null,youtube_stage.eq.,youtube_stage.eq.YT0)";
    const pub = ["Ready to Publish", "Publishing", "Ready to Schedule"]
      .map(encodeDeskFilterValue).join(",");
    return `${quiet}&platform=eq.YouTube&auto_publish_enabled=eq.true&published_at=is.null`
      + `&platform_post_url=is.null&review_status=eq.Approved`
      + `&publish_status=in.(${pub})&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)`
      + `&scheduled_post_date=lte.now()&${stageReady}&${blankVideo}&${retryDue}`;
  }
  if (kind === "youtube_ytp1") {
    const blankVideo = "or=(error_messages->>YouTube_Video_ID.is.null,error_messages->>YouTube_Video_ID.eq.)";
    const blankJob = "or=(error_messages->>YouTube_Upload_Job_ID.is.null,error_messages->>YouTube_Upload_Job_ID.eq.)";
    const retryDue = "or=(publish_next_retry_at.is.null,publish_next_retry_at.lte.now())";
    const pub = ["Ready to Publish", "Publishing", "Ready to Schedule"]
      .map(encodeDeskFilterValue).join(",");
    return `${quiet}&platform=eq.YouTube&youtube_stage=eq.YT1&published_at=is.null`
      + `&publish_status=in.(${pub})&publish_status=neq.${encodeDeskFilterValue("Manual Publish Required")}`
      + `&scheduled_post_date=lte.now()&${blankVideo}&${blankJob}&${retryDue}`;
  }
  // #4038: Facebook Photo Set FB0 (Miami 10944 / NYC 11045). Flat filters only.
  // Spaced values inside or=(...) must use encodeDeskLogicValue (PGRST100).
  if (kind === "facebook_fb0_ready") {
    const ready = encodeDeskLogicValue("Ready for Assets");
    const retry = encodeDeskLogicValue("Retry Pending");
    return `${quiet}&platform=eq.Facebook&auto_publish_enabled=eq.true&published_at=is.null`
      + `&platform_post_url=is.null&scheduled_post_date=lte.now()`
      + `&and=(or(publish_hold_reason.is.null,publish_hold_reason.eq.),or(fb_publish_status.eq.${ready},fb_publish_status.eq.${retry}))`;
  }
  // FB3 finalize of an existing post. The Airtable formula never reached
  // Supabase, so Pending Finalize rows stayed on Home Past Due (11111).
  if (kind === "facebook_fb3_finalize") {
    // Top-level eq. must not wrap the value in logic-tree quotes. Quoted
    // "Published Pending Finalize" matched nothing, so FB3 never saw 11111.
    const pending = encodeDeskFilterValue("Published Pending Finalize");
    return `${quiet}&platform=eq.Facebook&published_at=is.null`
      + `&fb_publish_status=eq.${pending}`
      + `&publish_status=neq.${encodeDeskFilterValue("Published")}`
      + `&${presentErrorMessage("Platform_Post_ID")}`;
  }
  // Poll an existing Story container. listRecords hits retired Airtable, so
  // Publishing containers stayed on "created and queued" (9639, 9889, 10828).
  if (kind === "instagram_story_container_poll") {
    const story = encodeDeskFilterValue("Instagram Story");
    // Top-level eq. A logic-tree quote made the value `"Publishing"` and the
    // desk returned nothing, so the poll fell through to retired Airtable.
    const publishing = encodeDeskFilterValue("Publishing");
    const cutoff = encodeDeskFilterValue(new Date(Date.now() - 6 * 60 * 1000).toISOString());
    const unverified = encodeDeskLogicValue("AP1_IGS_PUBLISHED_UNVERIFIED");
    const approved = encodeDeskFilterValue("Approved for Publishing");
    return `${quiet}&platform=eq.Instagram&platform_output_type=eq.${story}`
      + `&auto_publish_enabled=eq.true&published_at=is.null`
      + `&review_status=eq.Approved&output_status=eq.${approved}`
      + `&error_messages->>IG_Story_Status=eq.${publishing}`
      + `&${presentErrorMessage("IG_Story_Container_ID")}`
      + `&or=(error_messages->>IG_Story_Post_ID.is.null,error_messages->>IG_Story_Post_ID.eq.)`
      + `&or=(error_messages->>Platform_Post_ID.is.null,error_messages->>Platform_Post_ID.eq.)`
      + `&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)`
      + `&or=(error_messages->>Publish_Error_Stage.is.null,error_messages->>Publish_Error_Stage.eq.,error_messages->>Publish_Error_Stage.neq.${unverified})`
      + `&or=(error_messages->>IG_Story_Last_Attempt_At.is.null,error_messages->>IG_Story_Last_Attempt_At.eq.,error_messages->>IG_Story_Last_Attempt_At.lt.${cutoff})`;
  }
  // #4038: blank / Not Selected / Ready for Asset Prep → AP0C (NYC 10906).
  // Retry Pending + Publish_Retry_Eligible matches the Airtable carousel formula
  // so AP0C "no C9 final slides" tips are re-pulsed after slide materialization.
  if (kind === "instagram_ap0c_ready") {
    const pub = ["Ready to Publish", "Ready to Schedule"].map(encodeDeskFilterValue).join(",");
    const statuses = ["Not Selected", "Ready for Asset Prep"]
      .map((s) => `ig_carousel_status.eq.${encodeDeskLogicValue(s)}`).join(",");
    const retry = `and(ig_carousel_status.eq.${encodeDeskLogicValue("Retry Pending")},publish_retry_eligible.eq.true)`;
    return `${quiet}&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)&platform=eq.Instagram`
      + `&platform_output_type=eq.${encodeDeskFilterValue("Instagram Carousel")}`
      + `&review_status=eq.Approved&output_status=eq.${encodeDeskFilterValue("Approved for Publishing")}`
      + `&publish_status=in.(${pub})&auto_publish_enabled=eq.true&published_at=is.null`
      + `&platform_post_url=is.null&scheduled_post_date=lte.now()`
      + `&or=(ig_carousel_status.is.null,ig_carousel_status.eq.,${statuses},${retry})`;
  }
  if (kind === "instagram_ap1c_ready") {
    // Due-only: future Assets Ready must not starve Past Due AP1C (NYC 8926)
    // behind the guarded limit=2/4 oldest-first desk scan.
    // #4038 1150: sticky Graph "image_url is required" (NYC 10010) sits at the
    // oldest head and burns every AP1C pulse while NYC Home tips never move.
    // Exclude them from CREATE pulses; a separate heal refreshes slide CDNs.
    // #4038 1152: PostgREST rejects `not.column.ilike` inside or=() (PGRST100
    // "unexpected e expecting logic operator"). Use `column.not.ilike` instead.
    // Broken form emptied the entire AP1C desk after 1150 → Home Past Due stuck.
    const imageUrlStickyExclude = `error_messages->>IG_Carousel_Error_Message.not.ilike.${encodeDeskLogicValue("*image_url is required*")}`;
    return `${quiet}&or=(publish_hold_reason.is.null,publish_hold_reason.eq.)&platform=eq.Instagram&published_at=is.null&platform_post_url=is.null`
      + `&ig_carousel_status=eq.${encodeDeskFilterValue("Assets Ready")}`
      + `&scheduled_post_date=lte.now()`
      + `&or=(error_messages->>IG_Carousel_Error_Message.is.null,error_messages->>IG_Carousel_Error_Message.eq.,${imageUrlStickyExclude})`;
  }
  if (kind === "instagram_ap2c_ready") {
    return `${quiet}&platform=eq.Instagram&published_at=is.null`
      + `&ig_carousel_status=eq.${encodeDeskFilterValue("Children Processing")}`;
  }
  throw new Error("Unknown desk heal candidate list");
}

// Queue discovery never writes its receipt bag. Preserve every operational receipt
// except the three historical approval/owner-copy documents already excluded by
// the deployed Home projection. Full media/receipt reads still happen on exact
// records before R4 admission and before any guarded status repair.
const RENDER_QUEUE_RECEIPT_SELECT = HOME_LEAN_OUTPUT_SELECT;

function deskHealSelect(kind) {
  // Discovery only. Compatibility writes re-read the stored bag and merge
  // changed keys, so a lean scan cannot erase historical receipts.
  if (kind === "approved_past_due_all") return `${HOME_LEAN_OUTPUT_SELECT}`;
  if (kind === "render_vo" || kind === "render_unfetchable" || kind === "inventory_unfetchable") {
    return `${HOME_LEAN_OUTPUT_SELECT},render_clip_list,remotion_props`;
  }
  if (kind === "render_queue" || kind === "inprod_blank_render") {
    return `${RENDER_QUEUE_RECEIPT_SELECT},render_heal_fields,render_clip_list,output_filename,render_total_frames`;
  }
  if (kind === "render_failed") {
    return `${HOME_LEAN_OUTPUT_SELECT},render_clip_list,output_filename,render_total_frames,final_file_storage_status`;
  }
  if (kind === "render_stale_final") return `${HOME_LEAN_OUTPUT_SELECT},final_file_storage_status`;
  // AP0C "no C9 final slides" materialization (NYC 10904/10906) needs the typed
  // selected_assets jsonb — bag Selected_Clip_N_URL often stops at 3 of 4 slides.
  if (kind === "instagram_ap0c_ready" || kind === "instagram_ap1c_ready"
      || kind === "facebook_fb0_ready") {
    return `${HOME_LEAN_OUTPUT_SELECT},selected_assets`;
  }
  return HOME_LEAN_OUTPUT_SELECT;
}

function attachRenderHealFields(shaped, row) {
  if (row.render_clip_list != null) {
    shaped.fields.Render_Clip_List_JSON = typeof row.render_clip_list === "string"
      ? row.render_clip_list
      : JSON.stringify(row.render_clip_list);
  }
  if (row.remotion_props != null) {
    shaped.fields.Remotion_Props_JSON = typeof row.remotion_props === "string"
      ? row.remotion_props
      : JSON.stringify(row.remotion_props);
  }
  if (row.output_filename) shaped.fields.Output_Filename = row.output_filename;
  if (row.render_total_frames != null) shaped.fields.Render_Total_Frames = row.render_total_frames;
  if (row.final_file_storage_status) shaped.fields.Final_File_Storage_Status = row.final_file_storage_status;
  if (isPlainObject(row.render_heal_fields)) Object.assign(shaped.fields, row.render_heal_fields);
}

function shapeDeskHealRecord(row) {
  const shaped = airtableShapedOutputFromSupabase(flattenOutputRow(row));
  // Typed canonical null must also override a stale compatibility bag value.
  if (Object.hasOwn(row,"publish_hold_reason")) shaped.fields.Publish_Hold_Reason = row.publish_hold_reason;
  if (!shaped.fields.Last_Modified && !shaped.fields.Updated_At && row.updated_at) {
    shaped.fields.Updated_At = row.updated_at;
  }
  // Prefer typed selected_assets over a blank/stale bag Selected_Assets_JSON so
  // pulseAp0cSlides → studioEnsureNativePublishSlides sees the full lettered set.
  if (row.selected_assets != null) {
    shaped.fields.Selected_Assets_JSON = typeof row.selected_assets === "string"
      ? row.selected_assets
      : JSON.stringify(row.selected_assets);
  }
  attachRenderHealFields(shaped, row);
  return shaped;
}

export async function listSupabaseDeskHealOutputs(env, {
  kind,
  limit = 30,
  sortDirection = "desc",
  offset = 0,
  nowMs = undefined,
  requireAutoPublish = undefined,
  ordinaryOnly = false,
  cutoffIso = "",
  contentAirtableId = "",
  admissionOnly = false,
  queueDiscoveryOnly = false,
  publishMonitorDiscoveryOnly = false,
  rowCache,
} = {}) {
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase desk heal read is not configured");
  const capped = Math.max(1, Math.min(80, Number(limit) || 30));
  const direction = String(sortDirection || "desc").toLowerCase() === "asc" ? "asc" : "desc";
  // TTD0/TTD1 must use nullslast. nullsfirst let blank Scheduled_Post_Date
  // rows monopolize the light limit=2 slots forever and starve due dated
  // Ready for Delivery drafts (4121/5602/3971 behind 4988/5031/10457).
  // TTD2 must fair-queue by Last_Checked (nulls first). output_number.desc
  // kept pulsing the same high-ID Processing rows and never reached 4121.
  // Publisher fairness: process the oldest due slot first. Descending date
  // allowed newer content to jump ahead and left older approved outputs stuck.
  const order = kind === "fresh_publish_ready"
    || kind === "youtube_yt0"
    || kind === "youtube_ytp1"
    || kind === "youtube_yt1_saved_job"
    || kind === "facebook_fb0_ready"
    || kind === "instagram_ap0c_ready"
    || kind === "instagram_ap1c_ready"
    || kind === "instagram_ap2c_ready"
    ? `order=scheduled_post_date.asc.nullslast,output_number.asc`
    : (kind === "ttd0_ready" || kind === "ttd1_ready")
    ? `order=scheduled_post_date.${direction}.nullslast`
    : kind === "instagram_story_container_poll"
      ? `order=scheduled_post_date.asc.nullslast,output_number.asc`
      : kind === "overdue_scheduled"
      ? `order=scheduled_post_date.${direction}.nullsfirst`
      : kind === "ttd2_processing"
        ? `order=error_messages->>TikTok_Draft_Last_Checked_At.${direction}.nullsfirst`
        : `order=output_number.${direction}.nullslast`;
  // Only callers that independently reread under their existing action gate
  // may request this shape. Keep the saved provider ID for changed-draft detection.
  if (publishMonitorDiscoveryOnly && !["ttd2_processing", "ttd3_email"].includes(kind)) {
    throw new Error("Unsupported publishing monitor discovery lane");
  }
  const select = publishMonitorDiscoveryOnly
    ? (kind === "ttd2_processing"
      ? "airtable_record_id,draft_publish_id:error_messages->TikTok_Draft_Publish_ID"
      : "airtable_record_id")
    : kind === "render_queue" && queueDiscoveryOnly
      ? RENDER_QUEUE_RECEIPT_SELECT : deskHealSelect(kind);
  const filterOptions = { nowMs, requireAutoPublish, ordinaryOnly, cutoffIso, contentAirtableId, admissionOnly };
  if (kind === "render_unfetchable" || kind === "inventory_unfetchable") {
    const matches = [];
    const pageSize = 40;
    for (let offset = 0; offset < 320 && matches.length < capped; offset += pageSize) {
      const page = await supabaseRest(
        env,
        `platform_outputs?${deskHealOutputFilter(kind, filterOptions)}&select=${select}&${order}&limit=${pageSize}&offset=${offset}`,
      );
      const batch = Array.isArray(page) ? page : [];
      for (const row of batch) {
        if (!JSON.stringify(row?.render_clip_list || "").includes("/api/media-assets/")) continue;
        matches.push(row);
        if (matches.length >= capped) break;
      }
      if (batch.length < pageSize) break;
    }
    return matches.filter((row) => row?.airtable_record_id).map(shapeDeskHealRecord);
  }
  // Only the first-publish selector opts into bounded pagination, so held or
  // media-incomplete older candidates cannot monopolize every future cron tick.
  const freshOffset = kind === "fresh_publish_ready"
    ? `&offset=${Math.max(0, Math.min(480, Math.trunc(Number(offset) || 0)))}` : "";
  const basePath = `platform_outputs?${deskHealOutputFilter(kind, filterOptions)}`;
  const tail = `&${order}&limit=${capped}${freshOffset}`;
  // #5098: per-minute desk heal discovery reread the same ~11 KB lean rows.
  // Reuse unchanged rows by studio_row_version (narrow id+version+embed read
  // with the same filter/order/limit; full rows only for changed outputs;
  // hourly full rescan). Cached per kind and select; any doubt -> the original
  // read below. Rows and order are identical.
  const delta = publishMonitorDiscoveryOnly ? null : await factoryDeskDeltaRows(env, {
    namespace: "desk-heal", basePath, select,
    cacheKey: kind.replace(/_/g, "-") + (select === deskHealSelect(kind) ? "" : "-queue"),
    ...(rowCache !== undefined ? { cache: rowCache } : {}),
    scan: async (get, path) => {
      const page = await get(path + tail);
      if (!Array.isArray(page) || page.length > capped) throw new Error("Invalid desk heal page");
      return page;
    },
  });
  const rows = delta || await supabaseRest(env, `${basePath}&select=${select}${tail}`);
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.airtable_record_id)
    .map(row => publishMonitorDiscoveryOnly
      ? { id: row.airtable_record_id, fields: kind === "ttd2_processing" && row.draft_publish_id != null
          ? { TikTok_Draft_Publish_ID: row.draft_publish_id } : {} }
      : shapeDeskHealRecord(row));
}

export function deskRequestFilter(kind) {
  const quiet = "or=(publish_status->>Test_Run_ID.is.null,publish_status->>Test_Run_ID.eq.)";
  if (kind === "inventory_produce") return `${quiet}&production_job=not.is.null`;
  if (kind === "inventory_preparing") return `${quiet}&variant_status=in.(Preparing,Error)`;
  if (kind === "inventory_autonomous") {
    return `${quiet}&request_status=in.(Draft,Ready,Submitted)&production_notes=ilike.${encodeDeskFilterValue("*origin=autonomous*")}`;
  }
  if (kind === "inventory_az") {
    return `${quiet}&request_status=neq.Cancelled&production_notes=ilike.${encodeDeskFilterValue("*origin=az-finished-video*")}`;
  }
  if (kind === "inventory_promoted") return `${quiet}&request_status=eq.Promoted`;
  if (kind === "inventory_autonomous_promoted") {
    return `${quiet}&request_status=eq.Promoted&production_notes=ilike.${encodeDeskFilterValue("*origin=autonomous*")}`;
  }
  if (kind === "inventory_escalated") return `${quiet}&request_status=neq.Cancelled&production_job->>step=eq.escalated`;
  throw new Error("Unknown desk inventory request list");
}

/** Same escalated candidate population/order/cap as the prior Quality formula,
 * but only the five scalar hints consumed before the exact action reread.
 * No plan, assets, variant manifest or whole job/status JSON crosses the wire.
 * This is discovery only, never repair or publication authority. */
export async function listSupabaseEscalatedRecoveryCandidateHints(env) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase")
    throw new Error("Escalated recovery discovery unavailable");
  const rows = await supabaseRest(env,
    `production_requests?${deskRequestFilter("inventory_escalated")}`
    + "&select=airtable_record_id,request_status,production_notes,job_step:production_job->>step,job_error:production_job->>error,test_run_id:publish_status->>Test_Run_ID"
    + "&order=updated_at.desc.nullslast&limit=100");
  if (!Array.isArray(rows) || rows.length > 100)
    throw new Error("Escalated recovery discovery unavailable");
  // Keep the legacy lightweight shape for the existing candidate classifiers.
  // A malformed/mismatched response is not a successful empty observation.
  if (rows.some(row => !/^rec[A-Za-z0-9]{14}$/.test(row?.airtable_record_id || "")
    || row.job_step !== "escalated" || row.request_status === "Cancelled" || (row.test_run_id != null && row.test_run_id !== "")))
    throw new Error("Escalated recovery discovery scope mismatch");
  return rows.map(row => ({id:row.airtable_record_id,fields:{
    Request_Status:row.request_status || null,Production_Notes:row.production_notes || null,
    Studio_Production_Job_JSON:JSON.stringify({step:row.job_step,error:row.job_error}),
    Test_Run_ID:row.test_run_id || null,
  }}));
}

export async function listSupabaseDeskInventoryRequests(env, { kind, limit = 8 } = {}) {
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase desk inventory read is not configured");
  const capped = Math.max(1, Math.min(40, Number(limit) || 8));
  const order = kind === "inventory_produce" ? "created_at.desc.nullslast" : "updated_at.desc.nullslast";
  const rows = await supabaseRest(
    withSupabaseEgressLane(env, "request_desk"),
    `production_requests?${deskRequestFilter(kind)}&select=${REQUEST_SELECT}&order=${order}&limit=${capped}`,
  );
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.airtable_record_id)
    .map(airtableShapedProductionRequestFromSupabase);
}

/** One page of a full heal census. Offset is a row count, not an Airtable cursor. */
export async function listSupabaseDeskHealPage(env, { kind, limit = 100, offset = 0, cutoffIso = "" } = {}) {
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase desk heal read is not configured");
  const capped = Math.max(1, Math.min(100, Number(limit) || 100));
  const start = Math.max(0, Number(offset) || 0);
  if (start >= 2000) {
    console.warn("Supabase desk heal scan stopped at the safety ceiling", kind);
    return { records: [], offset: null };
  }
  const rows = await supabaseRest(
    env,
    `platform_outputs?${deskHealOutputFilter(kind, { cutoffIso })}&select=${deskHealSelect(kind)}&order=output_number.desc.nullslast,airtable_record_id.asc&limit=${capped}&offset=${start}`,
  );
  const batch = Array.isArray(rows) ? rows : [];
  const records = batch.filter((row) => row?.airtable_record_id).map(shapeDeskHealRecord);
  const next = start + capped;
  return { records, offset: batch.length === capped && next < 2000 ? String(next) : null };
}

export async function readSupabaseMaeOutput(env, airtableId) {
  const id = String(airtableId || "").trim();
  if (!id) return null;
  const rows = await supabaseRest(
    env,
    `platform_outputs?airtable_record_id=eq.${encodeURIComponent(id)}&select=airtable_record_id,platform,scheduled_post_date,youtube_scheduled_publish_at,studio_scheduled_at,publish_status,output_status,review_status,studio_output_type,format,do_not_publish,studio_notes:error_messages->Studio_Output_Notes,publish_error_stage:error_messages->Publish_Error_Stage&limit=1`,
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row?.airtable_record_id) return null;
  return maeScheduleFieldsFromSupabase({ ...row, error_messages: {
    Studio_Output_Notes: row.studio_notes, Publish_Error_Stage: row.publish_error_stage,
  } }, "");
}

const HOME_FAILURE_STATUSES = [
  "Output_Status", "Render_Status", "Publish_Status", "Asset_Selection_Status",
  "IG_Carousel_Status", "TikTok_Draft_Status", "FB_Publish_Status",
  "FB_Slideshow_Status", "YouTube_Package_Status", "YouTube_Upload_Status",
  "YouTube_Processing_Status",
];
const HOME_FAILURE_ERRORS = [
  "Publish_Error_Message", "Remotion_Error_Message", "Final_File_Error_Message",
  "IG_Carousel_Error_Message", "Music_Error_Message", "FB_Slideshow_Error_Message",
  "YouTube_Error_Message", "YouTube_Processing_Failure_Reason", "YouTube_Rejection_Reason",
];

/** Same superset as the Quality Agent home failure formula, applied to a shaped row. */
export function supabaseOutputMatchesHomeFailure(fields = {}) {
  for (const key of HOME_FAILURE_STATUSES) {
    const text = String(fields?.[key] || "").toLowerCase();
    if (text.includes("failed") || text.includes("error")) return true;
  }
  for (const key of HOME_FAILURE_ERRORS) {
    if (String(fields?.[key] || "").trim()) return true;
  }
  return false;
}

/**
 * Server-side PostgREST OR for the QA home failure candidate scan.
 * Avoids paging every non-test Output (~10k) and client-filtering inside the
 * deploy verify 70s budget.
 */
export function homeFailureCensusOrFilter() {
  const parts = [];
  const typed = [
    "output_status", "render_status", "publish_status",
    "ig_carousel_status", "tiktok_draft_status", "fb_publish_status",
  ];
  for (const col of typed) {
    parts.push(`${col}.ilike.*failed*`, `${col}.ilike.*error*`);
  }
  const bagStatuses = [
    "Asset_Selection_Status", "IG_Carousel_Status", "FB_Slideshow_Status",
    "YouTube_Package_Status", "YouTube_Upload_Status", "YouTube_Processing_Status",
  ];
  for (const field of bagStatuses) {
    parts.push(
      `error_messages->>${field}.ilike.*failed*`,
      `error_messages->>${field}.ilike.*error*`,
    );
  }
  for (const field of HOME_FAILURE_ERRORS) {
    parts.push(
      `and(error_messages->>${field}.not.is.null,error_messages->>${field}.neq.)`,
    );
  }
  return `or=(${parts.join(",")})`;
}

export async function readSupabaseShapedOutput(env, airtableId) {
  const id = String(airtableId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)) return null;
  const rows = await supabaseRest(
    env,
    `platform_outputs?airtable_record_id=eq.${encodeURIComponent(id)}&select=${OUTPUT_SELECT},selected_assets&limit=1`,
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row?.airtable_record_id) return null;
  const shaped = shapeDeskHealRecord(row);
  // Exact Creative reads need the canonical typed selection, not the old
  // error_messages copy. Keep the heavy manifest off list/census projections.
  if (row.selected_assets != null) {
    shaped.fields.Selected_Assets_JSON = typeof row.selected_assets === "string"
      ? row.selected_assets : JSON.stringify(row.selected_assets);
  }
  return shaped;
}

/**
 * Exact Supabase Content Item read for P1 #2340 owner-chain verification.
 * This returns a compatibility-shaped record; its profile link comes from
 * the canonical content_profiles foreign key, never an Airtable lookup.
 * An absent or broken relationship is NOT a negative provider receipt.
 */
export async function readSupabaseShapedContentItem(env, airtableId) {
  const id = String(airtableId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(id) || !studioSupabaseConfigured(env)) return null;
  return readContentRow(env, id);
}

/**
 * Read the exact Platform Outputs belonging to one Content Item using the
 * Supabase content_item_id foreign key. The former Airtable reciprocal
 * "Platform Outputs" array is not maintained by Supabase SoR.
 * Never silently fall back to an Airtable read or return a truncated set:
 * Producer send-back and post-production review must see all siblings.
 */
export async function listSupabaseContentPlatformOutputs(env, contentAirtableId, { limit = 100 } = {}) {
  const id = String(contentAirtableId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)) throw new Error("Invalid Content Item identity");
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase Content Item lookup is not configured");
  const contents = await supabaseRest(
    env,
    `content_items?airtable_record_id=eq.${encodeURIComponent(id)}&select=id,airtable_record_id&limit=1`,
  );
  const uuid = Array.isArray(contents) ? contents[0]?.id : null;
  if (!uuid) throw new Error("Content Item could not be resolved in Supabase");
  const cap = Math.max(1, Math.min(100, Number(limit) || 100));
  // Sibling inventory is a management scan. Compatibility writes re-read and
  // merge the stored bag, so the lean receipt cannot erase historical keys.
  // Keep the compact scheduling preflight; exact action reads stay full.
  const outputs = await supabaseRest(
    env,
    `platform_outputs?content_item_id=eq.${encodeURIComponent(uuid)}&select=${MANAGEMENT_OUTPUT_SELECT}`
      + `&order=airtable_record_id.asc&limit=${cap + 1}`,
  );
  if (!Array.isArray(outputs)) throw new Error("Platform Output lookup returned no inventory");
  if (outputs.length > cap) throw new Error("Platform Output inventory exceeds safe bound; refusing partial revision");
  return outputs.map((row) => airtableShapedOutputFromSupabase({
    ...flattenOutputRow(row),
    // This FK was verified by the Supabase query. Do not require a legacy
    // reciprocal Airtable link or an extra profile/content list query.
    content_item_airtable_id: id,
  })).filter((row) => row?.id);
}

/**
 * #5098: render-stall sibling view. Same content scope, order, cap and
 * fail-closed bound as listSupabaseContentPlatformOutputs, but only the
 * fields partialRenderStallOutputView reads (statuses, file/job/publish
 * evidence, hold, test run and the Remotion error, which the management
 * receipt bag passes through unchanged) instead of ~16 KB per output.
 */
const RENDER_VIEW_OUTPUT_SELECT = "airtable_record_id,created_at,output_number,output_status,render_status,final_file_url,"
  + "remotion_job_id,published_at,do_not_publish,test_run_id,remotion_error:error_messages->Remotion_Error_Message";
export async function listSupabaseContentOutputRenderViews(env, contentAirtableId, { limit = 100 } = {}) {
  const id = String(contentAirtableId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)) throw new Error("Invalid Content Item identity");
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase Content Item lookup is not configured");
  const contents = await supabaseRest(
    env,
    `content_items?airtable_record_id=eq.${encodeURIComponent(id)}&select=id,airtable_record_id&limit=1`,
  );
  const uuid = Array.isArray(contents) ? contents[0]?.id : null;
  if (!uuid) throw new Error("Content Item could not be resolved in Supabase");
  const cap = Math.max(1, Math.min(100, Number(limit) || 100));
  const outputs = await supabaseRest(
    env,
    `platform_outputs?content_item_id=eq.${encodeURIComponent(uuid)}&select=${RENDER_VIEW_OUTPUT_SELECT}`
      + `&order=airtable_record_id.asc&limit=${cap + 1}`,
  );
  if (!Array.isArray(outputs)) throw new Error("Platform Output lookup returned no inventory");
  if (outputs.length > cap) throw new Error("Platform Output inventory exceeds safe bound; refusing partial revision");
  return outputs.map(({ remotion_error, ...row }) => airtableShapedOutputFromSupabase({
    ...row,
    error_messages: remotion_error == null ? {} : { Remotion_Error_Message: remotion_error },
    content_item_airtable_id: id,
  })).filter((row) => row?.id);
}

/** Frozen production observation: internal service role only. No output writes. */
export async function captureSupabaseExceptionObservation(env, id = crypto.randomUUID()) {
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase")
    throw new Error("Supabase observation authority unavailable");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    throw new Error("Invalid observation identity");
  const receipt = await supabaseRest(env,"rpc/studio_capture_exception_observation",{
    method:"POST",body:{p_id:id},headers:{Prefer:"return=representation"},
  });
  return validateExceptionObservation(receipt,id);
}
export function validateExceptionObservation(receipt,id,now=Date.now()) {
  const observed=Date.parse(receipt?.observed_at),expires=Date.parse(receipt?.expires_at);
  if (receipt?.id!==id || !Number.isInteger(receipt.row_count) || receipt.row_count<1
      || receipt.row_count>FROZEN_OBSERVATION_MAX_ROWS || !Number.isFinite(observed) || observed>now+5000
      || !Number.isFinite(expires) || expires<=now || expires-observed!==900000
      || !receipt.scope_counts || !Number.isInteger(receipt.scope_counts.failed) || !Number.isInteger(receipt.scope_counts.due)
      || receipt.scope_counts.failed<0 || receipt.scope_counts.due<0 || receipt.scope_counts.failed>receipt.row_count || receipt.scope_counts.due>receipt.row_count
      || !receipt.scope_counts.home || typeof receipt.scope_counts.home!=="object" || Array.isArray(receipt.scope_counts.home)
      || Object.entries(receipt.scope_counts.home).some(([id,n])=>!/^rec[A-Za-z0-9]{14}$/.test(id)||!Number.isInteger(n)||n<0||n>receipt.row_count)
      || Object.values(receipt.scope_counts.home).reduce((n,v)=>n+v,0)>receipt.row_count)
    throw new Error("Incomplete or expired frozen output observation");
  return receipt;
}
export async function readSupabaseExceptionObservation(env,id) {
  if (!studioSupabaseConfigured(env) || studioWriteSource(env)!=="supabase"
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
    throw new Error("Invalid observation identity or authority");
  const rows=await supabaseRest(env,"studio_exception_observations?id=eq."+id
    +"&select=id,observed_at,expires_at,row_count,scope_counts,home_snapshot&limit=2");
  if (!Array.isArray(rows) || rows.length!==1) throw new Error("Exact observation unavailable");
  return validateExceptionObservation(rows[0],id);
}
export async function bindSupabaseExceptionObservationHome(env,observation,snapshot) {
  validateExceptionObservation(observation,observation.id);
  if (snapshot?.complete!==true || snapshot?.readSource!=="supabase"
      || snapshot?.observation_id!==observation.id || Number(snapshot.at)!==Date.parse(observation.observed_at))
    throw new Error("Home snapshot does not belong to frozen observation");
  const result=await supabaseRest(env,"studio_exception_observations?id=eq."+observation.id
    +"&home_snapshot=is.null",{method:"PATCH",body:{home_snapshot:snapshot},headers:{Prefer:"return=representation"}});
  if (!Array.isArray(result) || result.length!==1 || result[0]?.home_snapshot?.generation!==snapshot.generation)
    throw new Error("Immutable Home observation binding not verified");
}
export async function listSupabaseExceptionObservationPage(env,observation,{limit=100,offset=0,scope="all",profileId=null,signal=null}={}) {
  validateExceptionObservation(observation,observation.id);
  const size=Math.max(1,Math.min(250,Math.trunc(Number(limit)||100)));
  const start=Number(offset);
  if (!Number.isInteger(start)||start<0||start>FROZEN_OBSERVATION_MAX_ROWS) throw new Error("Invalid observation page cursor");
  const filters={all:"",home:"&home_open=eq.true",failed:"&qa_failed_candidate=eq.true",due:"&qa_due_candidate=eq.true"};
  if (!Object.hasOwn(filters,scope)) throw new Error("Invalid observation scope");
  if ((scope==="home" && !profileId) || (profileId!==null && (scope!=="home"||!/^rec[A-Za-z0-9]{14}$/.test(profileId))))
    throw new Error("Invalid observation profile scope");
  const query="studio_exception_observation_rows?observation_id=eq."+observation.id+filters[scope]
    +(profileId?"&profile_record_id=eq."+encodeURIComponent(profileId):"")
    +"&select=ordinal,output_record_id,profile_record_id,payload&order=ordinal.asc&limit="+size+"&offset="+start;
  const rows=await supabaseRest(env,query,{signal});
  if (!Array.isArray(rows)||rows.length>size) throw new Error("Invalid frozen observation page");
  let last=0;
  const records=rows.map(row=>{
    if (!Number.isInteger(row.ordinal)||row.ordinal<=last||row.ordinal>observation.row_count
        ||row.payload?.airtable_record_id!==row.output_record_id)
      throw new Error("Invalid frozen observation row");
    last=row.ordinal;
    return shapeDeskHealRecord(row.payload);
  });
  if (scope==="all" && rows.some((row,i)=>row.ordinal!==start+i+1))
    throw new Error("Incomplete frozen observation page");
  const expected=scope==="all"?observation.row_count:scope==="home"?(observation.scope_counts.home[profileId]||0):observation.scope_counts[scope];
  if (records.length!==Math.min(size,Math.max(0,expected-start)))
    throw new Error("Frozen observation row count mismatch");
  const shaped=scope==="failed"?records.filter(row=>supabaseOutputMatchesHomeFailure(row.fields)):records;
  const coverage=scope==="all"?rows.map(row=>({ordinal:row.ordinal,record_id:row.output_record_id,profile_id:row.profile_record_id,updated_at:row.payload?.updated_at})):undefined;
  return {records:shaped,offset:start+size<expected?String(start+size):null,...(coverage?{coverage}: {})};
}
/** One page of a Platform Output census. Offset is a raw row count. */
export async function listSupabaseOutputCensusPage(env, { limit = 100, offset = 0, filterFormula = "", homePastDueCandidatesOnly = false } = {}) {
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase output census is not configured");
  const capped = Math.max(1, Math.min(100, Number(limit) || 100));
  const start = Math.max(0, Number(offset) || 0);
  if (start >= 12000) throw new Error("Live output census exceeded bounded scan; complete frozen observation required");
  const formula = String(filterFormula || "");
  const pastDue = formula.includes("{Scheduled_Post_Date}");
  // QA Home failure has an EXACT, automatically-maintained Supabase
  // generated boolean with a narrow partial btree index. The old 30+ ILIKE
  // OR over typed/JSON fields caused 57014 statement timeouts (three HTTP
  // 500s on Nov 23, 2026). No unfiltered or cached fallback on DB errors.
  const failure = formula.includes("FIND(");
  if (homePastDueCandidatesOnly && (!pastDue || failure)) {
    throw new Error("Public receipt exclusion is scoped to the Home past-due candidate scan");
  }
  // Output numbers are unique when present, but hundreds of legacy outputs
  // have no number. PostgREST offset paging without a unique tie-breaker
  // can reorder those rows between pages and trigger strict duplicate-ID
  // rejection, leaving Factory Quality Agent status unavailable.
  const orderLimit = `select=${QA_CENSUS_OUTPUT_SELECT}&order=output_number.asc.nullslast,airtable_record_id.asc&limit=${capped}&offset=${start}`;
  let path = `platform_outputs?test_run_id=is.null&${orderLimit}`;
  const translated = formula ? outputContentListFilter("output", formula) : null;
  if (failure) {
    // Migration 20261123_platform_output_home_failure_candidate_2670.sql
    // must be deployed BEFORE Worker source. A missing canonical column
    // fails closed, never retries the pathological ILIKE OR or Airtable.
    path = `platform_outputs?test_run_id=is.null&home_failure_candidate=eq.true&${orderLimit}`;
  } else if (translated) {
    // The Airtable formula translator returns PostgREST *expression members*
    // like and(...), or(...), or a field.eq.value leaf. Those are only valid
    // INSIDE an explicit root logical group. As bare URL parameters they are
    // silently ignored and paginate all outputs (observed offset=10000 in
    // a past-due census with only ~5k matching records, incident #2670).
    // The shared side-table reader already wraps these exact expressions.
    path = `platform_outputs?and=(${translated})&${orderLimit}`;
  } else if (pastDue) {
    const iso = formula.match(/IS_BEFORE\(\{Scheduled_Post_Date\},"([^"]+)"\)/)?.[1];
    if (!iso) throw new Error("Supabase past-due census needs a clock");
    path = `platform_outputs?test_run_id=is.null&do_not_publish=eq.false&review_status=eq.Approved`
      + `&scheduled_post_date=lt.${encodeURIComponent(iso)}&scheduled_post_date=not.is.null`
      + `&${orderLimit}`;
  }
  if (homePastDueCandidatesOnly) {
    // These typed columns are copied unchanged to Published_At and
    // Platform_Post_URL by airtableShapedOutputFromSupabase. Home excludes
    // either truthy receipt before evaluating due dates. Keep NULL/empty URLs,
    // all raw statuses, all other signals, and the final Home classifier.
    // The broader failed/diagnostic and unfiltered scans are intentionally unchanged.
    path += "&published_at=is.null&or=(platform_post_url.is.null,platform_post_url.eq.)";
  }
  // QA census pages already request the lean Home receipt. Exact action
  // preflights stay on the full error_messages column.
  const rows = await supabaseRest(homePastDueCandidatesOnly ? withSupabaseEgressLane(env, "failed_quality_due") : env, path);
  const batch = Array.isArray(rows) ? rows : [];
  let records = batch.filter((row) => row?.airtable_record_id).map(row => {
    const shaped=shapeDeskHealRecord(row);
    // Live failure census already has the canonical UUIDs, revision and receipt
    // bag. Carry proof only on a symbol, never from user-visible compatibility fields.
    if(failure){
      const historical=historicalCurrentProof(row);
      if(historical)Object.defineProperty(shaped,HISTORICAL_RETIREMENT_PROOF,{value:historical});
      const proof=verifyFactoryTerminalRetirement(row);
      if(proof)Object.defineProperty(shaped,FACTORY_TERMINAL_RETIREMENT,{value:proof});
    }
    return shaped;
  });
  // Translated / past-due paths already bound rows. Keep the independently
  // shaped-row JS predicate as a cross-check on the indexed generated column.
  if (failure) records = records.filter((row) => supabaseOutputMatchesHomeFailure(row.fields));
  const next = start + capped;
  return { records, offset: batch.length === capped ? String(next) : null };
}

export async function mirrorQualityRecoveryEvent(env, record) {
  if (!studioSupabaseConfigured(env) || !record?.id) return { skipped: true, reason: "missing_record" };
  const fields = record.fields || {};
  await supabaseRest(env, "quality_agent_recovery_events?on_conflict=airtable_record_id", {
    method: "POST",
    body: [{
      airtable_record_id: record.id,
      event_key: fields.Event_Key || null,
      outcome: fields.Outcome || null,
      output_record_id: fields.Output_Record_ID || null,
      output_number: fields.Output_ID ?? null,
      fields,
    }],
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
  });
  return { ok: true };
}

/** One page of reconciled Quality Agent recovery events. Offset is a row count. */
export async function listSupabaseQualityRecoveryPage(env, { limit = 100, offset = 0, filterFormula = "" } = {}) {
  if (!studioSupabaseConfigured(env)) throw new Error("Supabase recovery ledger read is not configured");
  if (!String(filterFormula || "").includes("reconciled_published")) {
    throw new Error("Supabase recovery ledger scan needs the reconciled outcome");
  }
  const capped = Math.max(1, Math.min(100, Number(limit) || 100));
  const start = Math.max(0, Number(offset) || 0);
  if (start >= 4000) return { records: [], offset: null };
  const rows = await supabaseRest(
    env,
    "quality_agent_recovery_events?outcome=eq.reconciled_published"
      + "&fields->>Reconciled_At=not.is.null&fields->>Reconciled_At=neq."
      + `&select=airtable_record_id,fields&order=created_at.asc.nullslast&limit=${capped}&offset=${start}`,
  );
  const batch = Array.isArray(rows) ? rows : [];
  const records = batch.filter((row) => row?.airtable_record_id).map((row) => ({
    id: row.airtable_record_id,
    fields: isPlainObject(row.fields) ? row.fields : {},
  }));
  const next = start + capped;
  return { records, offset: batch.length === capped && next < 4000 ? String(next) : null };
}

export async function readSupabaseQualityRecoveryEvent(env, airtableId) {
  const id = String(airtableId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(id)) return null;
  const rows = await supabaseRest(
    env,
    `quality_agent_recovery_events?airtable_record_id=eq.${encodeURIComponent(id)}&select=airtable_record_id,fields&limit=1`,
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row?.airtable_record_id) return null;
  return { id: row.airtable_record_id, fields: isPlainObject(row.fields) ? row.fields : {} };
}

/** QA ledger idempotency: {Event_Key}="…". */
export async function listSupabaseQualityRecoveryByEventKey(env, eventKey, {
  limit = 3,
  offset = 0,
} = {}) {
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase") return null;
  const key = String(eventKey || "").trim();
  if (!key) return null;
  const cap = Math.max(1, Math.min(20, Number(limit) || 3));
  const skip = Math.max(0, Number(offset) || 0);
  const rows = await supabaseRest(
    env,
    `quality_agent_recovery_events?event_key=eq.${encodeURIComponent(key)}`
      + `&select=airtable_record_id,event_key,outcome,output_record_id,fields,created_at`
      + `&order=created_at.desc.nullslast&limit=${cap}&offset=${skip}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.filter((row) => row?.airtable_record_id).map((row) => ({
    id: row.airtable_record_id,
    fields: {
      ...(isPlainObject(row.fields) ? row.fields : {}),
      Event_Key: row.event_key || row.fields?.Event_Key || null,
      Outcome: row.outcome || row.fields?.Outcome || null,
      Output_Record_ID: row.output_record_id || row.fields?.Output_Record_ID || null,
    },
  }));
}

export function mergeMaeOccupancyRows(airtableRows, supabaseRows) {
  const byId = new Map();
  for (const row of airtableRows || []) {
    if (row?.id) byId.set(row.id, row);
  }
  for (const row of supabaseRows || []) {
    if (row?.id) byId.set(row.id, row);
  }
  return [...byId.values()];
}

export const OUTPUT_CRON_PRESERVE_COLUMNS = [
  "scheduled_post_date",
  "studio_scheduled_at",
  "youtube_scheduled_publish_at",
  "publish_status",
  "output_status",
  "review_status",
  "publish_method",
  "do_not_publish",
];

async function lookupExistingAirtableIds(env, table, ids) {
  const wanted = [...new Set((ids || []).map((id) => String(id || "").trim()).filter(Boolean))];
  const found = new Set();
  for (let i = 0; i < wanted.length; i += 80) {
    const chunk = wanted.slice(i, i + 80).map((id) => encodeURIComponent(id)).join(",");
    const rows = await supabaseRest(
      env,
      `${table}?airtable_record_id=in.(${chunk})&select=airtable_record_id&limit=80`,
    );
    for (const row of rows || []) {
      if (row?.airtable_record_id) found.add(row.airtable_record_id);
    }
  }
  return found;
}

async function lookupExistingDriveFileIds(env, ids) {
  const wanted = [...new Set((ids || []).map((id) => String(id || "").trim()).filter(Boolean))];
  const found = new Set();
  for (let i = 0; i < wanted.length; i += 80) {
    const chunk = wanted.slice(i, i + 80).map((id) => encodeURIComponent(id)).join(",");
    const rows = await supabaseRest(
      env,
      `media_assets?google_drive_file_id=in.(${chunk})&select=google_drive_file_id&limit=80`,
    );
    for (const row of rows || []) {
      const driveId = String(row?.google_drive_file_id || "").trim();
      if (driveId) found.add(driveId);
    }
  }
  return found;
}

/**
 * media_assets.google_drive_file_id is unique. Airtable has historical duplicates
 * of the same Drive file. Inserting the second record 409s and stops the page
 * walk, so a duplicate is skipped and the file already in Supabase stays.
 */
async function omitRowsWithExistingDriveFile(env, rows) {
  const list = Array.isArray(rows) ? rows : [];
  const existing = await lookupExistingDriveFileIds(
    env,
    list.map((row) => row?.google_drive_file_id),
  );
  const seen = new Set(existing);
  const kept = [];
  let skipped = 0;
  for (const row of list) {
    const driveId = String(row?.google_drive_file_id || "").trim();
    if (driveId && seen.has(driveId)) {
      skipped += 1;
      continue;
    }
    if (driveId) seen.add(driveId);
    kept.push(row);
  }
  return { rows: kept, skipped };
}

/** Keep Studio-owned schedule and approval columns when the half-hour copy hits an existing output. */
export async function splitOutputCronSorRows(env, rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (studioWriteSource(env) !== "supabase" || !list.length) return { existing: [], fresh: list };
  const existingIds = await lookupExistingAirtableIds(env, "platform_outputs", list.map((row) => row?.airtable_record_id));
  const existing = [];
  const fresh = [];
  for (const row of list) {
    if (!row?.airtable_record_id || !existingIds.has(row.airtable_record_id)) {
      fresh.push(row);
      continue;
    }
    const copy = { ...row };
    for (const key of OUTPUT_CRON_PRESERVE_COLUMNS) delete copy[key];
    existing.push(copy);
  }
  return { existing, fresh };
}

/** Phase 6 updates are already Supabase-first. The half-hour copy may insert a missing create, not overwrite one. */
export async function omitExistingPhase6CronRows(env, table, rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (studioPhase6WriteSource(env) !== "supabase" || !list.length) return list;
  const existingIds = await lookupExistingAirtableIds(env, table, list.map((row) => row?.airtable_record_id));
  return list.filter((row) => row?.airtable_record_id && !existingIds.has(row.airtable_record_id));
}

/**
 * Recover output identities omitted by the windowed Pipeline list. An older
 * all-Published Content Item can still be in the newest 100 Content Items, yet
 * have zero outputs in the 200-recent/1000-open output pack. Without its real
 * sibling states, Production can display a completed piece as unfinished.
 *
 * Supabase Content Items retain their exact Platform Outputs link IDs in extras.
 * Hydrate only those missing IDs; never guess a terminal status from parent text.
 */
export function missingLinkedOutputIdsForContentRows(contentRows = [], packedOutputs = []) {
  const present = new Set((packedOutputs || [])
    .map((row) => String(row?.airtable_record_id || "").trim())
    .filter(Boolean));
  const missing = new Set();
  for (const row of contentRows || []) {
    const links = Array.isArray(row?.extras?.["Platform Outputs"])
      ? row.extras["Platform Outputs"] : [];
    for (const link of links) {
      const id = String(typeof link === "string" ? link : (link?.id || link?.record_id || "")).trim();
      if (/^rec[A-Za-z0-9]{14}$/.test(id) && !present.has(id)) missing.add(id);
    }
  }
  return [...missing];
}

export async function listSupabaseContentItems(env, { profileAirtableId, limit = 100 } = {}) {
  const profileId = await resolveSupabaseProfileId(env, profileAirtableId);
  if (!profileId) return { records: [], outputs: [], profileMissing: true };

  const capped = Math.max(1, Math.min(500, Number(limit) || 100));
  // Two bounded output windows alone are insufficient for live Production.
  // Older unfinished outputs can have no Output_ID and their parent may have
  // no Created_At (Astoria N-Line Soundscape: four outputs, old parent).
  // An explicit active-stage lane guarantees they are included regardless of
  // age, while leaving the generic open/recent windows bounded. Ready for
  // Review is not proof of a complete review package: LA outputs can retain
  // that status while awaiting render and still count as production on Home.
  const [newest, openOutputs, activeProductionOutputs] = await Promise.all([
    supabaseRest(withSupabaseEgressLane(env, "lean_content_items"),
      `content_items?content_profile_id=eq.${profileId}&select=${CONTENT_SELECT}`
        + `&order=created_at.desc.nullslast&limit=${capped}`,
    ),
    supabaseRest(withSupabaseEgressLane(env, "lean_content_items"),
      `platform_outputs?content_profile_id=eq.${profileId}&do_not_publish=eq.false`
        + `&output_status=neq.Published&output_status=neq.Cancelled`
        + `&select=${HOME_LEAN_OUTPUT_SELECT}&order=output_number.desc.nullslast&limit=1000`,
    ).catch(() => []),
    supabaseRest(withSupabaseEgressLane(env, "lean_content_items"),
      `platform_outputs?content_profile_id=eq.${profileId}&do_not_publish=eq.false`
        + `&output_status=in.(In%20Production,Ready%20for%20Render,Rendering,Rendered,Ready%20for%20Review,Preparing%20Assets,Queued,Blocked,Changes%20Requested,Review%20Held)`
        + `&select=${HOME_LEAN_OUTPUT_SELECT}&order=updated_at.desc.nullslast&limit=500`,
    ),
  ]);
  if (!Array.isArray(activeProductionOutputs) || activeProductionOutputs.length >= 500) {
    throw new Error("Active Production output inventory exceeds safe page limit");
  }

  const openContentIds = new Set();
  for (const row of [...(openOutputs || []), ...activeProductionOutputs]) {
    const flat = flattenOutputRow(row);
    if (flat.content_item_airtable_id) openContentIds.add(flat.content_item_airtable_id);
  }

  const byId = new Map();
  for (const row of newest || []) {
    if (!row?.airtable_record_id) continue;
    byId.set(row.airtable_record_id, flattenContentRow(row));
  }

  const missing = [...openContentIds].filter((id) => !byId.has(id));
  if (missing.length) {
    for (let i = 0; i < missing.length; i += 40) {
      const batch = missing.slice(i, i + 40);
      const orParts = batch.map((id) => `airtable_record_id.eq.${id}`).join(",");
      const extra = await supabaseRest(withSupabaseEgressLane(env, "lean_content_items"),
        `content_items?or=(${orParts})&select=${CONTENT_SELECT}&limit=${batch.length}`,
      ).catch(() => []);
      for (const row of extra || []) {
        if (row?.airtable_record_id) byId.set(row.airtable_record_id, flattenContentRow(row));
      }
    }
  }

  const recentOutputs = await supabaseRest(withSupabaseEgressLane(env, "lean_content_items"),
    `platform_outputs?content_profile_id=eq.${profileId}&select=${HOME_LEAN_OUTPUT_SELECT}`
      + `&order=output_number.desc.nullslast&limit=200`,
  ).catch(() => []);

  const outputById = new Map();
  for (const row of [...(recentOutputs || []), ...(openOutputs || []), ...activeProductionOutputs]) {
    if (!row?.airtable_record_id) continue;
    outputById.set(row.airtable_record_id, flattenOutputRow(row));
  }

  // The windowed output pack intentionally favours recent/open rows, but it can
  // omit every sibling of an older Published item in the newest content page.
  // Resolve the *exact* missing links from Supabase so lifecycle rollups are
  // authoritative for Production. Never revive a Published item from stale
  // parent Content_Status or an incomplete output snapshot.
  const missingOutputIds = missingLinkedOutputIdsForContentRows([...byId.values()], [...outputById.values()]);
  for (let index = 0; index < missingOutputIds.length; index += 40) {
    const batch = missingOutputIds.slice(index, index + 40);
    const siblings = await supabaseRest(withSupabaseEgressLane(env, "lean_content_items"),
      `platform_outputs?content_profile_id=eq.${profileId}&airtable_record_id=in.(${batch.map(encodeURIComponent).join(",")})`
        + `&select=${HOME_LEAN_OUTPUT_SELECT}&limit=${batch.length}`,
    );
    for (const row of siblings || []) {
      if (row?.airtable_record_id) outputById.set(row.airtable_record_id, flattenOutputRow(row));
    }
  }

  return {
    profileMissing: false,
    records: [...byId.values()].map(airtableShapedContentFromSupabase),
    outputs: stripDeletedDuplicateOutputRecords([...outputById.values()].map(airtableShapedOutputFromSupabase)),
  };
}

/**
 * #5098: the overview's original paging (250-row offset pages ordered by
 * output_number desc, airtable_record_id asc, 10,000-row ceiling), for any select.
 */
export async function overviewOffsetScan(get,path,{outCeiling,signal=null,onProgress=()=>{}}){
  const rows=[];
  let offset=0;
  while(rows.length<outCeiling){
    if(signal?.aborted) throw new Error("Home source scan aborted");
    const limit=Math.min(250,outCeiling-rows.length);
    onProgress({offset,completed:rows.length});
    const page=await get(`${path}&order=output_number.desc.nullslast,airtable_record_id.asc&limit=${limit}&offset=${offset}`);
    if(!Array.isArray(page)||page.length>limit) throw new Error("Supabase overview output page is not an array or exceeds limit");
    rows.push(...page);
    onProgress({offset,completed:rows.length});
    if(page.length<limit)break;
    offset+=page.length;
  }
  if(rows.length>=outCeiling)throw new Error("Profiles overview outputs exceeded complete-scan safety ceiling");
  return rows;
}

export async function listSupabaseOverviewPack(env, { profileAirtableIds = [], outputLimit = 10000, ideaLimit = 10000, includeIdeas = true, observation = null } = {}) {
  const ids = (profileAirtableIds || []).map((id) => String(id || "").trim()).filter(Boolean);
  if (!ids.length) return { outputs: [], ideas: [], profilesMissing: true };

  // Start the abort before profile lookup. A wedged pool makes the 1-row
  // content_profiles read wait until the outer 26s race, and the canary then
  // only sees the generic budget error.
  const controller = new AbortController();
  const abortTimer = setTimeout(() => controller.abort(), 18000);
  const signal = controller.signal;
  const pageHeaders = { Prefer: "count=none" };
  let stage = "profile resolution";
  try {
    // Resolve the exact authorized scope in one canonical request. Four separate
    // concurrent profile reads consume Worker connections and repeat the same lookup
    // before any inventory can be scanned. Reject partial, duplicate or unexpected
    // identities before constructing the output/Ideas filter.
    const expected = new Set(ids);
    if (expected.size !== ids.length || ids.length > 100) {
      throw new Error("Supabase overview output profile resolution incomplete or ambiguous");
    }
    const resolved = await supabaseRest(env,
      `content_profiles?airtable_record_id=in.(${ids.map(encodeURIComponent).join(",")})&select=id,airtable_record_id&limit=${ids.length + 1}`,
      { signal, headers: pageHeaders },
    );
    const profileUuidByAirtable = new Map();
    if (Array.isArray(resolved) && resolved.length === expected.size) {
      for (const row of resolved) {
        if (!expected.has(row?.airtable_record_id) || !row?.id || profileUuidByAirtable.has(row.airtable_record_id)) {
          throw new Error("Supabase overview output profile resolution incomplete or ambiguous");
        }
        profileUuidByAirtable.set(row.airtable_record_id, row.id);
      }
    }
    if (profileUuidByAirtable.size !== expected.size || new Set(profileUuidByAirtable.values()).size !== profileUuidByAirtable.size) {
      throw new Error("Supabase overview output profile resolution incomplete or ambiguous");
    }

    const airtableByUuid = new Map([...profileUuidByAirtable].map(([airtableId, uuid]) => [uuid, airtableId]));
    const uuids = [...profileUuidByAirtable.values()];
    const profileFilter = uuids.length === 1
      ? `content_profile_id=eq.${uuids[0]}`
      : `content_profile_id=in.(${uuids.join(",")})`;
    const outCeiling = Math.max(1, Math.min(10000, Number(outputLimit) || 10000));
    const ideaCeiling = Math.max(1, Math.min(10000, Number(ideaLimit) || 10000));

    // Known-valid PostgREST operators only. not.eq was not proven against this
    // project's PostgREST, and a rejected filter fell through to an Airtable scan
    // that cannot finish inside the refresh budget. Blank statuses still count.
    const openOutputFilter = [
      // A safety hold prevents dispatch; it must NOT erase an unresolved
      // Failed output from Home. Include only terminal failures among held rows.
      "or=(do_not_publish.eq.false,publish_status.eq.Failed,output_status.eq.Failed,render_status.eq.Failed)",
      "or=(output_status.is.null,and(output_status.neq.Published,output_status.neq.Cancelled))",
      "or=(publish_status.is.null,publish_status.neq.Published)",
    ].join("&");
    stage = "output and Ideas scan";
    // Two output reads at most, with bounded 250-row payloads. Preserve all
    // profiles, filters, paging and Factory evidence; a failed page never
    // becomes an empty profile. A single deadline cancels every sibling read.
    const progress = new Map();
    const overviewRowCache = observation ? null : makeDashboardRowCache(env, "overview");
    let sourceVisibilityComplete=!observation&&includeIdeas;
    const outputPromise = (async()=>{
      const outputGroups=[];
      for(let index=0;index<ids.length;index+=2){
        if(signal.aborted) throw new Error("Home source scan aborted");
        const group=await Promise.all(ids.slice(index,index+2).map(async profileId=>{
          const uuid=profileUuidByAirtable.get(profileId);
          if(!observation){
            // #5098: changes-only scan. Same filter, select, page order and
            // ceiling; unchanged rows come from R2, full rescan hourly.
            const result=await scanDashboardOutputs({
              get:path=>supabaseRest(env,path,{headers:pageHeaders,signal}),
              scan:(get,path)=>overviewOffsetScan(get,path,{outCeiling,signal,onProgress:state=>progress.set(profileId,state)}),
              basePath:`platform_outputs?content_profile_id=eq.${uuid}&${openOutputFilter}`,
              select:OVERVIEW_OUTPUT_SELECT,ownerPart:"",profileUuid:uuid,cache:overviewRowCache,
            });
            if(result.witnessComplete!==true)sourceVisibilityComplete=false;
            return result.rows;
          }
          const rows=[];
          let offset=0;
          while(rows.length<outCeiling){
            if(signal.aborted) throw new Error("Home source scan aborted");
            const limit=Math.min(250,outCeiling-rows.length);
            progress.set(profileId,{offset,completed:rows.length});
            const page=await listSupabaseExceptionObservationPage(env,observation,{scope:"home",profileId,offset,limit,signal});
            const records=page.records;
            if(!Array.isArray(records)||records.length>limit) throw new Error("Supabase overview output page is not an array or exceeds limit");
            rows.push(...records);
            progress.set(profileId,{offset,completed:rows.length});
            if(page.offset===null)break;
            offset=page.offset;
          }
          if(rows.length>=outCeiling)throw new Error("Profiles overview outputs exceeded complete-scan safety ceiling");
          return rows;
        }));
        outputGroups.push(...group);
      }
      return outputGroups;
    })();
    const ideaPromise = includeIdeas
      ? supabaseRestAll(
          env,
          `idea_candidates?${profileFilter}&${OVERVIEW_OPEN_IDEA_FILTER}&select=${OVERVIEW_IDEA_SELECT}&order=created_at.desc.nullslast`,
          {pageSize:250,maxRows:ideaCeiling,headers:pageHeaders,signal,requireArray:true},
        ).catch(error=>{throw new Error("Supabase Home Ideas inventory incomplete: "+String(error?.message||error).slice(0,120));})
      : Promise.resolve([]);
    const [outputGroups, ideaResult] = await Promise.all([outputPromise,ideaPromise]).catch(error=>{
      console.warn("Home source scan incomplete",{profiles:[...progress.entries()],ideas:includeIdeas});
      throw error;
    });
    const outputRows = outputGroups.flat();
    let ideaRows = Array.isArray(ideaResult) ? ideaResult : [];
    const ideasIncomplete = includeIdeas && !Array.isArray(ideaResult);
    const seenIdeaIds=new Set();
    if(ideasIncomplete||!ideaRows.every(row=>typeof row?.airtable_record_id==="string"&&/^rec[A-Za-z0-9]{14}$/.test(row.airtable_record_id)&&airtableByUuid.has(row.content_profile_id)&&["status","promoted","content_items"].every(field=>Object.hasOwn(row,field))&&!seenIdeaIds.has(row.airtable_record_id)&&(seenIdeaIds.add(row.airtable_record_id),true)))sourceVisibilityComplete=false;

    if (outputGroups.some((group) => group.length >= outCeiling)) {
      throw new Error("Profiles overview outputs exceeded complete-scan safety ceiling");
    }
    if (includeIdeas && !ideasIncomplete && ideaRows.length >= ideaCeiling) {
      throw new Error("Profiles overview ideas exceeded complete-scan safety ceiling");
    }

    stage = "Factory review inventory";
    const reviewInventory = observation ? new Map() : await readHomeFactoryReviewInventory(env, outputRows, {read:path=>supabaseRest(env,path,{signal,headers:pageHeaders})});
    const shapeOutput = (row) => {
      const flat = flattenOutputRow(row);
      if (!flat.content_profile_airtable_id) {
        flat.content_profile_airtable_id = airtableByUuid.get(row.content_profile_id) || null;
      }
      return projectHomeFactoryReviewInventory(airtableShapedOutputFromSupabase(flat),reviewInventory);
    };
    const normalizeIdeaLinks = (linked) => {
      if (Array.isArray(linked)) return linked;
      if (typeof linked === "string" && linked.trim()) {
        try {
          const parsed = JSON.parse(linked);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      }
      return [];
    };
    const shapeIdea = (row) => {
      const promoted = row?.promoted ?? (isPlainObject(row?.payload) ? row.payload.Promoted_Content_Record_ID : null);
      const linked = row?.content_items ?? (isPlainObject(row?.payload) ? row.payload["Content Items"] : null);
      const status = row?.status
        ?? (isPlainObject(row?.payload) ? row.payload.Candidate_Status : null)
        ?? null;
      const flat = flattenIdeaRow({
        ...row,
        status,
        payload: {
          Candidate_Status: status,
          Promoted_Content_Record_ID: promoted || null,
          "Content Items": normalizeIdeaLinks(linked),
        },
      });
      if (!flat.content_profile_airtable_id) {
        flat.content_profile_airtable_id = airtableByUuid.get(row.content_profile_id) || null;
      }
      return airtableShapedIdeaFromSupabase(flat);
    };

    return {
      profilesMissing: false,
      outputs: stripDeletedDuplicateOutputRecords(observation ? outputRows : (outputRows || []).map(shapeOutput)),
      ideas: (ideaRows || []).map(shapeIdea),
      ideas_incomplete: ideasIncomplete,
      sourceVisibilityComplete,
      output_count: (outputRows || []).length,
      idea_count: ideasIncomplete ? 0 : (ideaRows || []).length,
    };
  } catch (error) {
    if (signal.aborted || error?.name === "AbortError") throw new Error(`supabase overview pack timed out after 18s during ${stage}`);
    throw error;
  } finally {
    clearTimeout(abortTimer);
    controller.abort(); // Cancel siblings on any early rejection, before ownership can be released.
  }
}

function matchesOpsQueueOutputFormula(fields = {}) {
  if (String(fields.Test_Run_ID || "").trim()) return false;
  if (fields.Do_Not_Publish) return false;
  const output = String(fields.Output_Status || "");
  const review = String(fields.Review_Status || "");
  const render = String(fields.Render_Status || "");
  const openOutput = [
    "In Production", "Ready for Render", "Rendering", "Rendered", "Ready for Review",
    "Approved", "Approved for Publishing", "Ready to Schedule", "Ready to Publish",
    "Scheduled", "Failed", "Blocked",
  ].includes(output);
  const openReview = review === "Review Sent";
  const openRender = [
    "Waiting in Render Queue", "Ready for Render", "Ready to Render", "Rendering", "Failed", "Blocked",
  ].includes(render);
  return openOutput || openReview || openRender;
}

function matchesOpsQueueRenderFormula(fields = {}) {
  if (String(fields.Test_Run_ID || "").trim()) return false;
  if (fields.Do_Not_Publish) return false;
  const render = String(fields.Render_Status || "");
  const output = String(fields.Output_Status || "");
  return [
    "Ready for Render", "Ready to Render", "Waiting in Render Queue", "Rendering", "Failed", "Blocked",
  ].includes(render) || ["Ready for Render", "Rendering"].includes(output);
}

/**
 * Supabase must mirror OPS_QUEUE_REVIEW_FORMULA (the legacy read's treatment
 * of review-only held outputs). The dedicated read query includes held RFR,
 * but filtering again here previously removed every one of those records.
 *
 * Visibility is inspection ONLY; Factory approval, scheduling, publisher
 * routes and safety-hold release have their own independent authority checks.
 */
export function matchesOpsQueueReviewFormula(fields = {}) {
  if (String(fields.Test_Run_ID || "").trim()) return false;
  const output = String(fields.Output_Status || "").trim();
  const review = String(fields.Review_Status || "").trim();
  const publish = String(fields.Publish_Status || "").trim();
  if (fields.Do_Not_Publish === true) {
    // Held outputs must remain inspectable without reopening any completed,
    // rejected, scheduled, or previously published work. In particular,
    // Publishing may be the unsafe background status being investigated.
    return output === "Ready for Review"
      && ["", "Review Sent", "Pending Review"].includes(review)
      && !["Scheduled", "Published", "Published Privately", "Draft Delivered"].includes(publish)
      && !String(fields.Published_At || "").trim()
      && !String(fields.Platform_Post_URL || "").trim()
      && !String(fields.Platform_Post_ID || "").trim();
  }
  if (output === "Ready for Review") return true;
  if (review !== "Review Sent") return false;
  return !["Approved", "Approved for Publishing", "Scheduled", "Published"].includes(output);
}

function matchesRenderActiveHold(fields = {}) {
  if (String(fields.Test_Run_ID || "").trim()) return false;
  return String(fields.Render_Status || "") === "Rendering"
    && Boolean(String(fields.Remotion_Job_ID || "").trim())
    && !String(fields.Final_File_URL || "").trim();
}

function matchesOpsQueueRequestFormula(fields = {}) {
  if (String(fields.Test_Run_ID || "").trim()) return false;
  const status = String(fields.Request_Status || "");
  if (status === "Cancelled") return false;
  if (["Draft", "Ready", "Submitted"].includes(status)) return true;
  const job = String(fields.Studio_Production_Job_JSON || "");
  return Boolean(job) && !job.includes('"step":"done"');
}

/**
 * Factory desk / Ops Queue pack from Supabase (Airtable-shaped records).
 */
// #2890: a cover and saved source manifest are not an exact native slide inventory.
// Read only the review candidates, in bounded sequential chunks; never probe
// every output or fall back to the retired source. Unknown is not ready.
export function inspectFactoryNativeSlideInventory(parent, rows) {
  const expected = Number(parent?.selected_clip_count);
  const id = String(parent?.airtable_record_id || "");
  const number = Number(parent?.output_number);
  const fail = reason => ({ verified: false, reason, expected, count: Array.isArray(rows) ? rows.length : 0 });
  if (!/^rec[A-Za-z0-9]{14}$/.test(id) || !Number.isSafeInteger(number) || number <= 0 ||
      !Number.isSafeInteger(expected) || expected < 2 || expected > 10) return fail("Invalid gallery identity or selected slide count");
  if (!Array.isArray(rows)) return fail("Native slide inventory temporarily unavailable; refresh Factory");
  if (rows.length !== expected) return fail("Native slide inventory incomplete: " + rows.length + " of " + expected + " linked slides; repair gallery");
  // #2907: an explicit human review resolves the historical draft marker,
  // NOT publishing authorization. Keep that marker false permanently. The
  // output receipt and each exact slide receipt must agree before this
  // read-only visibility projection can recognize a resolved draft.
  const receipt = parent.error_messages?.SM_Factory_Review_Resolve_2907;
  const repair = parent.error_messages?.SM_Chicago_Gallery_Repair_2890;
  const hold = parent.error_messages?.SM_Native_Gallery_Preflight_Hold_2294;
  const validSha = value => /^[a-f0-9]{64}$/.test(String(value || ""));
  const validActor = value => /^rec[A-Za-z0-9]{14}$/.test(String(value || ""));
  const resolvedReview = parent.do_not_publish === false
    && parent.auto_publish_enabled === false && parent.output_status === "Ready for Review"
    && parent.review_status === "Review Sent" && parent.publish_status === "Not Ready"
    && parent.render_status === "Native Photo Route" && !parent.test_run_id
    && !parent.scheduled_post_date && !parent.studio_scheduled_at
    && !parent.youtube_scheduled_publish_at && !parent.published_at && !parent.platform_post_url
    && receipt?.slide_count === expected && receipt.formal_approval_pending === true
    && receipt.human_images_caption_branding_rights_confirmed === true
    && receipt.publishing_authorized === false && validSha(receipt.package_sha256)
    && validActor(receipt.actor_record_id) && Number.isFinite(Date.parse(receipt.at))
    && repair?.stage === "human_review_verified" && repair.visual_qa_pending === false
    && repair.publishing_authorized === false
    && hold?.issue_number === 2294 && hold.verification_status === "resolved_for_formal_factory_review"
    && hold.publishing_authorized === false
    && !parent.error_messages?.Studio_Render_Review_Hold_Active
    && !parent.error_messages?.Factory_Review_Handoff_Safety_Hold_At;
  const seen = new Set();
  const ordered = [...rows].sort((a,b) => Number(a.current_order) - Number(b.current_order));
  for (let i = 0; i < ordered.length; i++) {
    const row = ordered[i], f = row?.fields || {};
    const image = String(f["Final Image URL"] || "").trim();
    if (row.deleted_from_carousel !== false || Number(row.current_order) !== i + 1 ||
        !Array.isArray(f["Platform Output"]) || f["Platform Output"].length !== 1 || f["Platform Output"][0] !== id ||
        !Array.isArray(f.PO_Output_ID) || f.PO_Output_ID.length !== 1 || f.PO_Output_ID[0] !== number ||
        !/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.(?:jpg|jpeg|png|webp)$/i.test(image) ||
        seen.has(image)) {
      return fail("Native slide ownership, sequence, image or review evidence is invalid; repair gallery");
    }
    const studio = parent.error_messages?.SM_Studio_Native_Gallery_2873;
    const studioSlide = f.SM_Studio_Native_Gallery_2873;
    if (studio || studioSlide) {
      if (studio?.complete !== true || studio.human_approval_required !== true
          || studio.provider_writes !== 0 || studio.slide_count !== expected
          || !validSha(studio.package_sha256) || studioSlide?.package_sha256 !== studio.package_sha256
          || studioSlide?.request_id !== studio.request_id || !validSha(studioSlide?.sha256)
          || studioSlide.owned_media_verified !== true || studioSlide.human_approval_required !== true
          || f["Is Cover"] !== (i === 0) || f.Asset_4x5_Public_Status !== "Ready"
          || f.Asset_4x5_Public_URL !== image) {
        return fail("Studio native gallery prepared revision incomplete; repair gallery");
      }
    }
    const draft = f.SM_Native_Gallery_Draft_Repair_2294;
    const slideReceipt = f.SM_Factory_Review_Resolve_2907;
    const slideRepair = f.SM_Chicago_Gallery_Repair_2890;
    if (draft?.publishing_authorized === false && !(resolvedReview
        && row.airtable_record_id === "sb-native:2294:" + number + ":" + String(i + 1).padStart(2, "0")
        && Number(f["Slide Number"]) === i + 1 && draft.output_number === number && draft.slide_order === i + 1
        && draft.final_creative_approved === true && f["Approved For Final"] === true
        && f.Shared_Asset_Approved === true && f["Review Status"] === "Final Approved"
        && f.Asset_4x5_Public_Status === "Ready" && f.Asset_4x5_Public_URL === image
        && draft.rights_status === "Owned" && draft.image_http_verified === true
        && draft.image_geometry_verified === true && draft.verified_dimensions === "1080x1350"
        && slideRepair?.brand_verified === true && slideRepair.source_owner_rights_verified === true
        && slideRepair.visual_qa_pending === false && slideRepair.publishing_authorized === false
        && validSha(draft.public_sha256) && draft.public_sha256 === slideRepair.verified_branded_sha256
        && slideReceipt?.package_sha256 === receipt.package_sha256
        && validActor(slideReceipt.actor_record_id) && Number.isFinite(Date.parse(slideReceipt.at))
        && slideReceipt.human_images_caption_branding_rights_confirmed === true
        && slideReceipt.publishing_authorized === false && slideReceipt.slide_sha256 === draft.public_sha256)) {
      return fail("Native slide ownership, sequence, image or review evidence is invalid; repair gallery");
    }
    seen.add(image);
  }
  return { verified: true, expected, count: ordered.length, reason: null };
}
export async function readFactoryNativeSlideInventory(env, parents, { read = path => supabaseRest(env, path) } = {}) {
  const result = new Map();
  const candidates = [...new Map((parents || []).filter(p =>
    p?.do_not_publish !== true && p?.render_status === "Native Photo Route" &&
    /carousel|multi[\s-]?image|photo[\s-]?set/i.test(String(p.studio_output_type || "") + " " + String(p.platform_output_type || "")) &&
    ["Ready for Review"].includes(p.output_status) && !p.test_run_id
  ).map(p => [p.airtable_record_id,p])).values()];
  // One proven contains-filter per output. The batched
  // `or=(fields->PO_Output_ID.cs.[n],...)` form does not match the filter
  // every other gallery read uses (`fields->PO_Output_ID=cs.[n]`). A full
  // page or a 400 then marked every carousel in the chunk unavailable, Home
  // kept the previous production snapshot, and these Ready-for-Review
  // galleries stayed in the In Production count while Overview still listed
  // them in Approval Factory.
  for (const parent of candidates) {
    const number = Number(parent.output_number);
    let rows = null;
    if (Number.isSafeInteger(number) && number > 0) {
      try {
        const response = await read(
          "carousel_slides?deleted_from_carousel=eq.false"
          + "&fields->PO_Output_ID=cs." + encodeURIComponent(JSON.stringify([number]))
          + "&select=airtable_record_id,current_order,deleted_from_carousel,fields"
          + "&order=current_order.asc,airtable_record_id.asc&limit=12"
        );
        // 12 is above the gallery max of 10. A full page is not this output's inventory.
        if (Array.isArray(response) && response.length < 12) rows = response;
      } catch { /* fail closed for this output only */ }
    }
    result.set(parent.airtable_record_id, inspectFactoryNativeSlideInventory(parent, rows));
  }
  return result;
}

// Home must consume the same exact gallery inventory as Factory rather than
// deriving eligibility from a compact preview and selected count. A failed
// inventory read cannot publish a verified zero to a Home snapshot.
export async function readHomeFactoryReviewInventory(env, rows, options={}) {
  const result=await readFactoryNativeSlideInventory(env,rows,options);
  if ([...result.values()].some(item=>!item.verified && /temporarily unavailable/i.test(item.reason||""))) {
    throw new Error("Home Factory review inventory unavailable; retain the last verified snapshot");
  }
  return result;
}
export function projectHomeFactoryReviewInventory(record,inventory) {
  const evidence=inventory.get(record?.id);
  return evidence ? {...record,fields:{...record.fields,SM_Factory_Native_Gallery_Inventory_2890:evidence}} : record;
}

// Factory's waiting-photo subview only consumes these two small inventories.
// Share the exact existing queries/shaping with the full operations pack,
// but never scan unrelated outputs, review parents, content or requests.
async function readFactoryIdeaProfileRows(env) {
  return Promise.all([
    supabaseRest(
      env,
      `idea_candidates?select=${IDEA_SELECT}&order=created_at.desc.nullslast&limit=80`,
    ).catch(() => []),
    supabaseRest(
      env,
      `content_profiles?active=eq.true&select=id,airtable_record_id,profile_name,brand_name,market_name,active&limit=50`,
    ).catch(() => []),
  ]);
}
function shapeFactoryIdeaProfileRows(ideaRows, profileRows) {
  const ideas = (ideaRows || []).map(flattenIdeaRow).map(airtableShapedIdeaFromSupabase);
  const photoWaitIdeas = ideas.filter((row) => {
    const wait = String(row.fields?.Studio_Photo_Wait_Status || "");
    const status = String(row.fields?.Candidate_Status || "");
    const promoted = String(row.fields?.Promoted_Content_Record_ID || "").trim();
    return wait === "Waiting" && !promoted && status !== "On Hold";
  }).slice(0, 40);
  const profiles = (profileRows || []).map((row) => ({
    id: row.airtable_record_id,
    fields: {
      Profile_Name: row.profile_name,
      Brand_Name: row.brand_name,
      Market_Name: row.market_name,
      Active: Boolean(row.active),
    },
  })).filter((row) => row.id);
  return { ideas, photoWaitIdeas, profiles };
}
export async function listSupabaseFactoryIdeaCandidatesPack(env) {
  const [ideaRows, profileRows] = await readFactoryIdeaProfileRows(env);
  return shapeFactoryIdeaProfileRows(ideaRows, profileRows);
}

// Factory/Operations use linked Content only for display title, number and
// profile association. The full extras document may contain large narration,
// creative review or asset receipts. Preserve the legacy profile fallback and
// typed-column precedence; exact Content reads for actions are unchanged.
const FACTORY_CONTENT_DISPLAY_SELECT = "airtable_record_id,content_number,content_title,content_profiles(airtable_record_id),factory_profile_legacy:extras->Content_Profile";
export function shapeFactoryContentDisplayRow(row) {
  const profile = row?.content_profiles?.airtable_record_id || null;
  return {id:row.airtable_record_id, fields:{
    Content_ID:row.content_number,
    Content_Title:row.content_title,
    Content_Profile:profile ? [profile] : (Array.isArray(row.factory_profile_legacy) ? row.factory_profile_legacy : []),
  }};
}

// #5098: the Factory desk / Operations queue reread hundreds of ~13 KB
// management rows on every load and after every desk action. Reuse unchanged
// rows by studio_row_version (narrow id+version+embed read each load, full
// rows only for changed outputs, hourly full rescan); any doubt -> null and the
// caller makes its original read. Identical rows and order.
const FACTORY_DESK_OWNER_PART = "content_items(airtable_record_id,content_number,content_title),content_profiles(airtable_record_id)";
async function factoryDeskDeltaRows(env, { namespace, basePath, scan, select = MANAGEMENT_OUTPUT_SELECT, cacheKey = "all", cache = makeDashboardRowCache(env, namespace) }) {
  if (!cache) return null;
  try {
    const { rows } = await scanDashboardOutputs({
      get: (path) => supabaseRest(env, path),
      scan, basePath, select, ownerPart: FACTORY_DESK_OWNER_PART,
      identity: "airtable_record_id", profileUuid: null, cacheKey, cache,
    });
    return Array.isArray(rows) ? rows : null;
  } catch { return null; }
}

export async function listSupabaseFactoryDeskPack(env, { outputLimit = 800, requestLimit = 120, outputCache, reviewCache } = {}) {
  const managementEnv = withSupabaseEgressLane(env, "factory_desk_management");
  const outCap = Math.max(50, Math.min(2000, Number(outputLimit) || 800));
  const reqCap = Math.max(20, Math.min(300, Number(requestLimit) || 120));
  // The global newest-output sample is NOT authoritative for Needs eyes.
  // More than 800 scheduled posts can crowd every older Ready-for-Review output
  // out of that sample (NYC had 30 actionable records while Factory showed 0).
  // Fetch the review queue independently and paginate past Supabase's 1000-row
  // response cap; do not silently convert an incomplete review scan into zero.
  // Independent exact marker-scoped lane: the ordinary output sample
  // explicitly excludes DNP=true and the Ready-for-Review scan excludes
  // Changes Requested. Without this, protected recovery media vanishes from
  // Factory even when its source images have been restored.
  let mediaReworkScanWarning = null;
  const [outputRows, reviewReadyRows, originalHeldReworkRows, newHeldReworkRows, metaHeldRows, creativeQaHeldRows, correctiveInspectionRows, requestRows, [ideaRows, profileRows]] = await Promise.all([
    (async () => {
      const basePath = "platform_outputs?do_not_publish=eq.false&output_status=neq.Published&output_status=neq.Cancelled";
      const order = `&order=output_number.desc.nullslast&limit=${outCap}`;
      const delta = await factoryDeskDeltaRows(managementEnv, {
        namespace: "factory-desk-outputs", basePath, ...(outputCache !== undefined ? { cache: outputCache } : {}),
        scan: async (get, path) => {
          const page = await get(path + order);
          if (!Array.isArray(page) || page.length > outCap) throw new Error("Invalid Factory desk output page");
          return page;
        },
      });
      if (delta) return delta;
      return supabaseRest(managementEnv, `${basePath}&select=${MANAGEMENT_OUTPUT_SELECT}${order}`).catch(() => []);
    })(),
    (async () => {
      const basePath = "platform_outputs?or=(output_status.eq.Ready%20for%20Review,review_status.eq.Review%20Sent)";
      const order = "&order=output_number.desc.nullslast";
      const all = (path) => supabaseRestAll(managementEnv, path, { pageSize: 500, maxRows: 10000 });
      const delta = await factoryDeskDeltaRows(managementEnv, {
        namespace: "factory-desk-review", basePath, ...(reviewCache !== undefined ? { cache: reviewCache } : {}),
        scan: async (get, path) => all(path + order),
      });
      const rows = delta || await all(`${basePath}&select=${MANAGEMENT_OUTPUT_SELECT}${order}`);
      if (rows.length >= 10000) throw new Error("Factory review-ready output scan exceeded safety ceiling");
      return rows;
    })(),
    supabaseRestAll(
      managementEnv,
      `platform_outputs?do_not_publish=eq.true&review_status=eq.Changes%20Requested`
        + `&output_status=eq.Changes%20Requested`
        + `&error_messages->>Studio_Overdue_Preflight_Repair_20261120=not.is.null`
        + `&select=${MANAGEMENT_OUTPUT_SELECT}&order=output_number.asc.nullslast`,
      { pageSize: 200, maxRows: 500 },
    ).catch((error) => {
      // Never fall back to Airtable if the optional recovery lane is
      // unavailable. Other Factory output/review reads can continue safely.
      mediaReworkScanWarning = "Protected media rework read unavailable; do not treat an empty repair lane as zero work";
      console.warn("Supabase Factory protected rework scan failed", String(error?.message || error));
      return [];
    }),
    supabaseRestAll(
      managementEnv,
      `platform_outputs?do_not_publish=eq.true&review_status=eq.Changes%20Requested`
        + `&output_status=eq.Changes%20Requested`
        + `&error_messages->>Studio_Overdue_UnsafeGallery_Hold_20261121=not.is.null`
        + `&select=${MANAGEMENT_OUTPUT_SELECT}&order=output_number.asc.nullslast`,
      { pageSize: 100, maxRows: 200 },
    ).catch((error) => {
      mediaReworkScanWarning = "New protected media repair source unavailable; do not treat missing cards as resolved";
      console.warn("Supabase Factory new protected media scan failed", String(error?.message || error));
      return [];
    }),
    // #2563: independent marker-scoped recovery lane. Do NOT use the old
    // "Changes Requested" review status or DNP=false as a discovery filter.
    supabaseRestAll(
      managementEnv,
      `platform_outputs?do_not_publish=eq.true&or=(platform.eq.Facebook,platform.eq.Instagram)`
        + `&error_messages->>SM_False_Changes_Requested_Recovery_2563=not.is.null`
        + `&select=${MANAGEMENT_OUTPUT_SELECT}&order=output_number.desc.nullslast`,
      { pageSize: 200, maxRows: 2000 },
    ).then(rows => {
      if (rows.length >= 2000) throw Error("Meta recovery scan exceeded full-inventory bound");
      return rows;
    }).catch(error => {
      mediaReworkScanWarning = "Meta recovery inventory unavailable; unresolved held outputs must not be treated as cleared";
      console.warn("Supabase Factory Meta recovery scan failed", String(error?.message || error));
      return [];
    }),
    // #2618: independently recover ALL explicit creative-QA held outputs,
    // including already-approved/scheduled items omitted from normal output
    // and Ready-for-Review inventories. A correction hold is NOT approval.
    supabaseRestAll(
      managementEnv,
      `platform_outputs?do_not_publish=eq.true`
        + `&error_messages->>SM_2618_Creative_QA_Hold=not.is.null`
        + `&select=${MANAGEMENT_OUTPUT_SELECT}&order=output_number.desc.nullslast`,
      { pageSize: 50, maxRows: 250 },
    ).then(rows => {
      if (rows.length >= 250) throw Error("Issue #2618 creative QA hold inventory exceeded bound");
      return rows.filter(row => row.do_not_publish === true
        && row.auto_publish_enabled === false
        && row.error_messages?.SM_2618_Creative_QA_Hold?.publishing_permitted === false
        && !row.published_at && !row.platform_post_url);
    }).catch(error => {
      const warning = "Creative QA hold inventory unavailable; held repairs are not cleared";
      mediaReworkScanWarning = mediaReworkScanWarning ? mediaReworkScanWarning + " · " + warning : warning;
      console.warn("Supabase Factory #2618 creative QA scan failed", String(error?.message || error));
      return [];
    }),
    // Exact incident discovery must not depend on the capped newest-output
    // sample or exclude an existing approved output solely because it is held.
    supabaseRest(managementEnv,
      "platform_outputs?airtable_record_id=in.("+FACTORY_2593_IDS.join(",")+")"
      +"&select="+MANAGEMENT_OUTPUT_SELECT+",publish_hold_source&limit=4"
    ).then(rows=>{
      if(!Array.isArray(rows)||rows.length>3||new Set(rows.map(r=>r.airtable_record_id)).size!==rows.length)
        throw Error("Exact corrective inspection inventory unavailable");
      return rows.filter(factory2593InspectionSourceRow);
    }).catch(error=>{
      const warning="Corrective media inspection inventory unavailable; held repairs are not cleared";
      mediaReworkScanWarning=mediaReworkScanWarning?mediaReworkScanWarning+" · "+warning:warning;
      return [];
    }),
    supabaseRest(
      env,
      `production_requests?request_status=neq.Cancelled&select=${FACTORY_ACTIVE_REQUEST_SELECT}`
        + `&order=updated_at.desc.nullslast&limit=${reqCap}`,
    ).catch(() => []),
    readFactoryIdeaProfileRows(env),
  ]);

  // #2294: unapproved, publication-held native source candidates must be
  // visible for a human's *visual inspection*, even before their publication
  // package passes caption, watermark and rights checks. Recognize only a
  // complete, exact Supabase-native draft slide inventory; never infer that
  // a Ready for Review output is automatically a creative candidate.
  const candidateGalleryByOutputId = new Map();
  try {
    const staged = await supabaseRest(env,
      "carousel_slides?airtable_record_id=like.sb-native%3A2294%3A*"
      + "&deleted_from_carousel=eq.false"
      + "&select=airtable_record_id,current_order,fields"
      + "&order=airtable_record_id.asc&limit=120");
    const grouped = new Map();
    for (const slide of staged || []) {
      const fields = slide?.fields || {};
      const marker = fields.SM_Native_Gallery_Draft_Repair_2294;
      const number = Number(fields.PO_Output_ID?.[0]);
      const parentId = String(fields["Platform Output"]?.[0] || "");
      const order = Number(slide?.current_order);
      const img = String(fields["Final Image URL"] || "");
      if (!Number.isSafeInteger(number) || number <= 0 ||
          !/^rec[A-Za-z0-9]{14}$/.test(parentId)) continue;
      const key = parentId + ":" + number;
      if (!grouped.has(key)) grouped.set(key, []);
      const valid = marker?.publishing_authorized === false
        && marker?.final_creative_approved === false
        && marker?.output_number === number
        && marker?.slide_order === order
        && Number.isSafeInteger(order) && order >= 1 && order <= 10
        && slide.airtable_record_id === "sb-native:2294:" + number + ":" + String(order).padStart(2, "0")
        && fields["Approved For Final"] === false
        && fields.Shared_Asset_Approved === false
        && fields["Review Status"] === "Pending Review"
        && fields.Asset_4x5_Public_URL === img
        && /^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.(?:jpg|jpeg|png|webp)$/i.test(img);
      grouped.get(key).push({ order, id: slide.airtable_record_id, valid });
    }
    for (const parent of reviewReadyRows || []) {
      const number = Number(parent?.output_number);
      const id = String(parent?.airtable_record_id || "");
      const slides = grouped.get(id + ":" + number) || [];
      const count = Number(parent?.selected_clip_count);
      if (parent?.do_not_publish !== true || parent?.auto_publish_enabled !== false
          || parent?.test_run_id || parent?.scheduled_post_date || parent?.studio_scheduled_at
          || parent?.youtube_scheduled_publish_at || parent?.published_at || parent?.platform_post_url
          || parent?.output_status !== "Ready for Review"
          || !["", "Review Sent", "Pending Review", "Pending"].includes(String(parent?.review_status || ""))
          || parent?.render_status !== "Native Photo Route"
          || !["", "Not Ready"].includes(String(parent?.publish_status || ""))
          || !Number.isSafeInteger(count) || count < 2 || count > 10
          || slides.length !== count) continue;
      slides.sort((a, b) => a.order - b.order);
      if (slides.some((slide, index) => !slide.valid || slide.order !== index + 1)) continue;
      candidateGalleryByOutputId.set(id, slides.map((slide) => slide.id));
    }
  } catch (error) {
    const note = "Issue 2294 candidate gallery scan unavailable; no unverified creative review was advertised";
    mediaReworkScanWarning = mediaReworkScanWarning
      ? mediaReworkScanWarning + " · " + note : note;
    console.warn("Factory held gallery candidate read unavailable", String(error?.message || error));
  }

  // Merge by authoritative output identity, retaining the independent
  // review-ready scan even when its records predate the newest-output sample.
  const outputById = new Map();
  const heldReworkRows = [...(originalHeldReworkRows || []), ...(newHeldReworkRows || [])];
  const protectedReworkRows = (heldReworkRows || []).filter(protectedMediaReworkSourceRow);
  const metaRecoveredRows = (metaHeldRows || []).filter(metaReviewRecoverySourceRow);
  const creativeQaRows = (creativeQaHeldRows || []).filter(row =>
    row?.do_not_publish === true && row?.auto_publish_enabled === false
      && row?.error_messages?.SM_2618_Creative_QA_Hold?.publishing_permitted === false
      && !row?.published_at && !row?.platform_post_url);
  // Only canonical, still-held, unpublished records with an explicit exact
  // source marker qualify. Never show test, scheduled or published candidates.
  for (const row of [...(outputRows || []), ...(reviewReadyRows || []), ...correctiveInspectionRows, ...protectedReworkRows, ...metaRecoveredRows, ...creativeQaRows]) {
    if (row?.airtable_record_id) outputById.set(row.airtable_record_id, row);
  }
  const correctiveInspectionIds=new Set(correctiveInspectionRows.map(row=>row.airtable_record_id));
  const nativeInventory = await readFactoryNativeSlideInventory(env, [...outputById.values()]);
  const rawShapedOutputs = [...outputById.values()]
    .map(flattenOutputRow)
    .filter((row) => !String(row.test_run_id || "").trim())
    .map((row) => {
      const shaped = airtableShapedOutputFromSupabase(row);
      if(correctiveInspectionIds.has(row.airtable_record_id))shaped.fields.SM_2593_Factory_Inspection=true;
      const inventory = nativeInventory.get(row.airtable_record_id);
      if (inventory) shaped.fields.SM_Factory_Native_Gallery_Inventory_2890 = inventory;
      const slideIds = candidateGalleryByOutputId.get(row.airtable_record_id);
      if (slideIds?.length) {
        shaped.fields.SM_Factory_Native_Gallery_Candidate_Review_2294 = true;
        // Display-only projection: never writes an approval or a linked
        // publication slide. It lets Factory preview the exact draft set.
        shaped.fields["Carousel Slides"] = slideIds;
      }
      return shaped;
    });
  // Number-keyed DELETE when ban-listed ghosts appear in the Factory pack
  // (before strip removes them from the returned lanes).
  if (rawShapedOutputs.some((row) => deletedDuplicateOutputNumberSet.has(Number(row?.fields?.Output_ID || 0)))) {
    purgeOrphanDuplicateOutputNumbers(env).catch((error) => {
      console.warn("factory desk orphan output number purge failed", error);
    });
  }
  // Pipeline list already strips superseded twins. Factory desk must too —
  // otherwise Airtable-deleted In Production mirrors block Approve all
  // (Content 2094: 6 ready · 6 sibling awaiting).
  const shapedOutputs = stripDeletedDuplicateOutputRecords(rawShapedOutputs);

  const outputs = shapedOutputs.filter((row) => matchesOpsQueueOutputFormula(row.fields));
  const renderLaneOutputs = shapedOutputs.filter((row) => matchesOpsQueueRenderFormula(row.fields));
  const reviewOutputs = shapedOutputs.filter((row) =>
    matchesOpsQueueReviewFormula(row.fields) || protectedMediaReworkShapedRecord(row)
    || metaReviewRecoveryShapedRecord(row)
    || row.fields?.SM_2593_Factory_Inspection===true
    || (row.fields?.Do_Not_Publish === true
      && row.fields?.SM_2618_Creative_QA_Hold?.publishing_permitted === false));
  const activeHolds = await listSupabaseDeskHealOutputs(env, { kind: "render_active", limit: 16 }).catch(() => []);

  // Factory reviews can outlive the recent Production Request window. Resolve
  // their parent from Supabase by the durable promoted-content key; do not
  // require the parent to remain an active request/production job.
  // These parents enrich review cards only, not the active production lane.
  const reviewContentIds = [...new Set([...correctiveInspectionRows, ...(reviewReadyRows || []), ...metaRecoveredRows, ...creativeQaRows]
    .map((row) => String(
      row?.content_items?.airtable_record_id
      || row?.error_messages?.Content_Item?.[0]
      || "",
    ).trim())
    .filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id)))];
  const reviewContentSet = new Set(reviewContentIds);
  const reviewParentByContent = new Map();
  for (let index = 0; index < reviewContentIds.length; index += 35) {
    const chunk = reviewContentIds.slice(index, index + 35);
    const linked = await supabaseRest(
      env,
      `production_requests?publish_status->>promoted_content_airtable_id=in.(${chunk.map(encodeURIComponent).join(",")})`
        + `&request_status=neq.Cancelled&select=${FACTORY_REVIEW_PARENT_SELECT}`
        + `&order=updated_at.desc.nullslast&limit=${chunk.length * 5}`,
    ).catch((error) => {
      console.warn("Factory review-parent lookup unavailable", String(error?.message || error));
      return [];
    });
    for (const row of linked || []) {
      const contentId = String(row?.publish_status?.promoted_content_airtable_id || "").trim();
      if (!reviewContentSet.has(contentId) || reviewParentByContent.has(contentId)
        || !/^rec[A-Za-z0-9]{14}$/.test(String(row?.airtable_record_id || ""))) continue;
      reviewParentByContent.set(contentId, airtableShapedProductionRequestFromSupabase(row));
    }
  }

  const requests = (requestRows || [])
    .map(airtableShapedProductionRequestFromSupabase)
    .filter((row) => matchesOpsQueueRequestFormula(row.fields));

  const { ideas, photoWaitIdeas, profiles } = shapeFactoryIdeaProfileRows(ideaRows, profileRows);

  const contentIds = [...new Set([
    ...shapedOutputs.map((row) => firstLink(row.fields?.Content_Item)),
    ...requests.map((row) => firstLink(row.fields?.Promoted_Content_Item)),
  ].filter((id) => /^rec[A-Za-z0-9]+$/.test(String(id || ""))))];

  const contentById = new Map();
  for (let i = 0; i < contentIds.length; i += 40) {
    const batch = contentIds.slice(i, i + 40);
    const orParts = batch.map((id) => `airtable_record_id.eq.${id}`).join(",");
    const rows = await supabaseRest(
      env,
      `content_items?or=(${orParts})&select=${FACTORY_CONTENT_DISPLAY_SELECT}&limit=${batch.length}`,
    ).catch(() => []);
    for (const row of rows || []) {
      if (!row?.airtable_record_id) continue;
      contentById.set(row.airtable_record_id, shapeFactoryContentDisplayRow(row));
    }
  }

  // Platform Output rows often omit content_profile_id while the linked Content
  // Item still has one. Stamp Content_Profile so Factory desk cards carry a
  // real rec id for global multi-profile Submit Approvals partitioning.
  const stampProfileFromContent = (rows) => {
    for (const row of rows || []) {
      if (firstLink(row?.fields?.Content_Profile)) continue;
      const contentId = firstLink(row?.fields?.Content_Item);
      const content = contentId ? contentById.get(contentId) : null;
      const profileId = firstLink(content?.fields?.Content_Profile);
      if (profileId) row.fields.Content_Profile = [profileId];
    }
  };
  stampProfileFromContent(outputs);
  stampProfileFromContent(renderLaneOutputs);
  stampProfileFromContent(reviewOutputs);



  return {
    profiles,
    outputs,
    renderLaneOutputs,
    reviewOutputs,
    mediaReworkScanWarning,
    protectedMediaReworkCount: protectedReworkRows.length,
    metaReviewRecoveryCount: metaRecoveredRows.length,
    activeHolds,
    requests,
    reviewParentRequests: [...reviewParentByContent.values()],
    contentById,
    ideas,
    photoWaitIdeas,
  };
}

/**
 * PostgREST rejects batch POST bodies when objects omit different keys
 * (PGRST102 "All object keys must match"). Media backfill and full-record
 * marker densify naturally produce sparse rows; pad missing keys with null so
 * the half-hour sync can finish completed+ok instead of partial.
 */
export function homogenizeUpsertRows(rows) {
  if (!Array.isArray(rows) || rows.length <= 1) return rows || [];
  const keys = [];
  const seen = new Set();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    for (const key of Object.keys(row)) {
      if (seen.has(key)) continue;
      seen.add(key);
      keys.push(key);
    }
  }
  if (!keys.length) return rows;
  return rows.map((row) => {
    const out = {};
    for (const key of keys) {
      out[key] = row && Object.prototype.hasOwnProperty.call(row, key) ? row[key] : null;
    }
    return out;
  });
}

/**
 * Postgres/jsonb rejects U+0000 in text. Airtable long-text / JSON fields
 * occasionally carry null bytes; strip them before PostgREST upsert so media
 * densify cannot fail the whole chunk with 22P05.
 */
export function stripNullBytesDeep(value) {
  if (typeof value === "string") return value.replace(/\u0000/g, "");
  if (Array.isArray(value)) return value.map((item) => stripNullBytesDeep(item));
  if (isPlainObject(value)) {
    const out = {};
    for (const [key, nested] of Object.entries(value)) {
      out[key] = stripNullBytesDeep(nested);
    }
    return out;
  }
  return value;
}

/** Keep missing created_at omitted during mixed Content Item bulk sync.
 * homogenizeUpsertRows intentionally fills absent keys with null for PostgREST,
 * so content rows with and without original Created_At must never share a batch.
 */
export function contentTimestampUpsertGroups(rows) {
  const withTime = [];
  const withoutTime = [];
  for (const row of rows || []) {
    if (row?.created_at != null && row.created_at !== "") {
      withTime.push(row);
    } else {
      const { created_at: _discardNull, ...preserved } = row || {};
      withoutTime.push(preserved);
    }
  }
  return [withTime, withoutTime].filter(group => group.length);
}

/**
 * PostgREST bulk inserts require a common column set. The generic
 * homogenizeUpsertRows helper fills missing keys with null. That is NOT
 * permitted for production_request_outputs.effective_resolution (JSONB
 * NOT NULL DEFAULT '{}') and can also erase sparse operator overrides.
 *
 * Preserve each row's actual key set instead. The DB can apply its defaults
 * for omitted columns, and a batch containing Reel + Story overrides
 * cannot inject a null effective_resolution into the Reel.
 */
export function homogeneousDensifiedOutputUpsertGroups(rows = []) {
  const groups = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const key = JSON.stringify(Object.keys(row).sort());
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()];
}

async function upsertChunk(env, table, rows) {
  if (!rows.length) return;
  const groups = table === "content_items"
    ? contentTimestampUpsertGroups(rows)
    : (table === "production_request_outputs"
      ? homogeneousDensifiedOutputUpsertGroups(rows) : [rows]);
  for (const group of groups) {
    const body = homogenizeUpsertRows(group).map((row) => stripNullBytesDeep(row));
    await supabaseRest(env, `${table}?on_conflict=airtable_record_id`, {
      method: "POST",
      body,
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    });
  }
}

function profileLinkIds(value) {
  return (Array.isArray(value) ? value : [])
    .map((item) => (typeof item === "string" ? item : item?.id))
    .map((id) => String(id || "").trim())
    .filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id));
}

function profileText(value) {
  if (value == null) return "";
  if (typeof value === "object" && value.name != null) return String(value.name);
  return String(value);
}

function profileMulti(value) {
  if (Array.isArray(value)) {
    return value.map((item) => (typeof item === "object" && item?.name != null ? String(item.name) : String(item || "")))
      .map((part) => part.trim())
      .filter(Boolean);
  }
  const text = profileText(value).trim();
  return text ? [text] : [];
}

export function mapAirtableProfileToSupabase(record, { organizationId = null, brandId = null } = {}) {
  const f = (name) => record?.fields?.[name];
  const platformSetup = {
    Brand: profileLinkIds(f("Brand")),
    Organization: profileLinkIds(f("Organization")),
    Market: profileLinkIds(f("Market")),
    Content_Vertical: profileLinkIds(f("Content_Vertical")),
    AI_Persona: profileLinkIds(f("AI_Persona")),
    Production_Profile: profileLinkIds(f("Production_Profile")),
    Idea_Generation_Enabled: Boolean(f("Idea_Generation_Enabled")),
    Autonomous_Produce_Enabled: Boolean(f("Autonomous_Produce_Enabled")),
    Daily_Idea_Limit: f("Daily_Idea_Limit") ?? null,
    Default_Narration_Voice_ID: String(f("Default_Narration_Voice_ID") || ""),
    Default_Narration_Voice_Name: String(f("Default_Narration_Voice_Name") || ""),
    Autonomous_Music_Pool: profileLinkIds(f("Autonomous_Music_Pool")),
    Studio_Background_Color: String(f("Studio_Background_Color") || ""),
    Asset_Filter_Tag: profileText(f("Asset_Filter_Tag")),
    Priority_Locations: profileText(f("Priority_Locations")),
    Avoid_Topics: profileText(f("Avoid_Topics")),
    Local_Context: profileText(f("Local_Context")),
    State_Region: profileText(f("State_Region")),
    Country: profileText(f("Country")),
    Timezone: profileText(f("Timezone")),
    Primary_Audience: profileText(f("Primary_Audience")),
    Brand_Voice: profileText(f("Brand_Voice")),
    Default_Platforms: profileMulti(f("Default_Platforms")),
    Default_Formats: profileMulti(f("Default_Formats")),
    Allowed_Content_Themes: profileMulti(f("Allowed_Content_Themes")),
    Default_Hashtags: profileText(f("Default_Hashtags")),
    TikTok_Handle: profileText(f("TikTok_Handle")),
    Profile_Key: profileText(f("Profile_Key")),
    // New Studio settings (#6221) must survive a profile save from the current Studio.
    ...Object.fromEntries(Object.entries(record?.fields || {}).filter(([key]) => key.startsWith("Studio_Next_"))),
  };
  return {
    airtable_record_id: record.id,
    profile_name: String(f("Profile_Name") || ""),
    brand_name: String(f("Brand_Name") || "") || null,
    market_name: String(f("Market_Name") || "") || null,
    active: Boolean(f("Active")),
    organization_id: organizationId,
    brand_id: brandId,
    platform_setup: platformSetup,
  };
}

/** Airtable-shaped Content Profile from typed columns + full platform_setup bag. */
export function airtableShapedContentProfileFromSupabase(row) {
  if (!row?.airtable_record_id) return null;
  const setup = isPlainObject(row.platform_setup) ? row.platform_setup : {};
  const fields = { ...setup };
  fields.Profile_Name = row.profile_name || setup.Profile_Name || "";
  fields.Brand_Name = row.brand_name || setup.Brand_Name || "";
  fields.Market_Name = row.market_name || setup.Market_Name || "";
  fields.Active = row.active === true;
  fields.Brand = Array.isArray(setup.Brand) ? setup.Brand : [];
  fields.Organization = Array.isArray(setup.Organization) ? setup.Organization : [];
  fields.Market = Array.isArray(setup.Market) ? setup.Market : [];
  fields.Content_Vertical = Array.isArray(setup.Content_Vertical) ? setup.Content_Vertical : [];
  fields.AI_Persona = Array.isArray(setup.AI_Persona) ? setup.AI_Persona : [];
  fields.Production_Profile = Array.isArray(setup.Production_Profile) ? setup.Production_Profile : [];
  fields.Idea_Generation_Enabled = setup.Idea_Generation_Enabled === true;
  fields.Autonomous_Produce_Enabled = setup.Autonomous_Produce_Enabled === true;
  fields.Daily_Idea_Limit = setup.Daily_Idea_Limit ?? null;
  fields.Default_Narration_Voice_ID = setup.Default_Narration_Voice_ID || "";
  fields.Default_Narration_Voice_Name = setup.Default_Narration_Voice_Name || "";
  fields.Autonomous_Music_Pool = Array.isArray(setup.Autonomous_Music_Pool) ? setup.Autonomous_Music_Pool : [];
  fields.Studio_Background_Color = setup.Studio_Background_Color || "";
  fields.Asset_Filter_Tag = setup.Asset_Filter_Tag || "";
  fields.Priority_Locations = setup.Priority_Locations || "";
  fields.Avoid_Topics = setup.Avoid_Topics || "";
  fields.Local_Context = setup.Local_Context || "";
  fields.State_Region = setup.State_Region || "";
  fields.Country = setup.Country || "";
  fields.Timezone = setup.Timezone || "";
  fields.Primary_Audience = setup.Primary_Audience || "";
  fields.Brand_Voice = setup.Brand_Voice || "";
  fields.Default_Platforms = Array.isArray(setup.Default_Platforms) ? setup.Default_Platforms : [];
  fields.Default_Formats = Array.isArray(setup.Default_Formats) ? setup.Default_Formats : [];
  fields.Allowed_Content_Themes = Array.isArray(setup.Allowed_Content_Themes) ? setup.Allowed_Content_Themes : [];
  fields.Default_Hashtags = setup.Default_Hashtags || "";
  fields.TikTok_Handle = setup.TikTok_Handle || "";
  fields.Profile_Key = setup.Profile_Key || "";
  return { id: row.airtable_record_id, fields };
}

export async function listSupabaseContentProfiles(env, { limit = 100, activeOnly = false, signal = null, strict = false } = {}) {
  if (!studioSupabaseConfigured(env)) return null;
  const cap = Math.max(1, Math.min(Number(limit) || 100, 100));
  const filter = activeOnly ? "&active=eq.true" : "";
  const rows = await supabaseRest(
    env,
    `content_profiles?select=airtable_record_id,profile_name,brand_name,market_name,active,platform_setup`
      + `${filter}&order=profile_name.asc&limit=${cap}`,
    {signal},
  ).catch(error => { if(strict) throw error; return null; });
  if (!Array.isArray(rows)) {
    if(strict) throw new Error("Canonical Home profile read returned invalid data");
    return null;
  }
  const shaped=rows.map(airtableShapedContentProfileFromSupabase).filter(row=>row?.id);
  if(strict && (!shaped.length || shaped.length!==rows.length || rows.length>=cap || new Set(shaped.map(row=>row.id)).size!==shaped.length)) {
    throw new Error("Canonical Home profile read incomplete");
  }
  return shaped;
}

// A recovery scope check consumes identities only. Do not download profile
// settings or use a cached authorization; a fifth active row fails closed.
export async function listSupabaseRecoveryScopeIds(env, { strict = false } = {}) {
  if (!studioSupabaseConfigured(env)) return null;
  try {
    const rows = await supabaseRest(env,
      "content_profiles?select=airtable_record_id&active=eq.true&order=profile_name.asc&limit=5");
    if (!Array.isArray(rows) || rows.length !== 4 ||
        rows.some(row => !/^rec[A-Za-z0-9]{14}$/.test(row?.airtable_record_id || "")) ||
        new Set(rows.map(row => row.airtable_record_id)).size !== 4) {
      throw new Error("Canonical recovery profile scope incomplete");
    }
    return rows.map(row => ({ id: row.airtable_record_id }));
  } catch (error) {
    if (strict) throw error;
    return null;
  }
}

export async function readSupabaseContentProfile(env, recordId, options = {}) {
  const id = String(recordId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(id) || !studioSupabaseConfigured(env)) return null;
  // A candidate already carries its canonical FK. Verify the Airtable identity
  // and FK in the same fresh profile read, not a separate identity request.
  const expectedUuid = options?.expectedUuid;
  const fenced = expectedUuid !== undefined;
  if (fenced && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(expectedUuid || "")) return null;
  const rows = await supabaseRest(
    env,
    `content_profiles?airtable_record_id=eq.${encodeURIComponent(id)}`
      + (fenced ? `&id=eq.${encodeURIComponent(expectedUuid)}` : "")
      + `&select=${fenced ? "id," : ""}airtable_record_id,profile_name,brand_name,market_name,active,platform_setup&limit=1`,
  ).catch(() => null);
  if (!Array.isArray(rows) || !rows[0]) return null;
  if (fenced && (rows.length !== 1 || rows[0].id !== expectedUuid || rows[0].airtable_record_id !== id)) return null;
  return airtableShapedContentProfileFromSupabase(rows[0]);
}

/**
 * Ops PUB1/PUB2/PUB3 queues — explicit publish_status filters so view=
 * cannot collapse to Test_Run_ID=BLANK under studioSideTableRead.
 */
export async function listSupabaseOpsPublishOutputs(env, { lane, limit = 50 } = {}) {
  if (!studioSupabaseConfigured(env)) return null;
  const cap = Math.max(1, Math.min(Number(limit) || 50, 100));
  const quiet = "or(test_run_id.is.null,test_run_id.eq.)";
  let filter = quiet;
  if (lane === "ready_to_schedule") {
    filter += `&publish_status.eq.${encodeDeskFilterValue("Ready to Schedule")}`;
  } else if (lane === "ready_to_publish") {
    filter += `&publish_status.eq.${encodeDeskFilterValue("Ready to Publish")}`;
  } else if (lane === "published") {
    filter += `&or=(publish_status.eq.Published,output_status.eq.Published)`;
  } else {
    throw new Error("Unknown ops publish lane");
  }
  const rows = await supabaseRest(withSupabaseEgressLane(env, "lean_ops_publish"),
    `platform_outputs?select=${HOME_LEAN_OUTPUT_SELECT}&${filter}`
      + `&order=output_number.desc.nullslast&limit=${cap}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.map((row) => shapeDeskHealRecord(row)).filter((row) => row?.id);
}

export function mapAirtableContentToSupabase(record, profileUuid, options = {}) {
  const fields = record?.fields || {};
  const profileAirtableId = firstLink(fields.Content_Profile);
  const links = {};
  let complete = Boolean(options.fullRecord);
  if (profileAirtableId) {
    if (profileUuid) links.Content_Profile = profileAirtableId;
    else complete = false;
  }
  return {
    airtable_record_id: record.id,
    content_number: fields.Content_ID ?? null,
    content_title: fields.Content_Title || null,
    content_status: selectName(fields.Content_Status),
    content_profile_id: profileUuid,
    primary_location: fields.Primary_Location || null,
    voiceover_status: selectName(fields.Voiceover_Status),
    thumbnail_url: fields.Thumbnail_URL || null,
    // Missing source time is not a NULL creation time. Omit on INSERT so
    // Postgres assigns the canonical commit timestamp; on UPSERT omission
    // also preserves a previously recorded creation timestamp.
    ...(fields.Created_At || record.createdTime
      ? { created_at: fields.Created_At || record.createdTime }
      : {}),
    extras: stampRunnerProjection(packContentExtras(fields), links, complete),
  };
}

/** Typed Supabase render selector columns must be written on sparse R3 patches.
 * Keep the legacy JSONB bag intact for older consumers; never infer missing
 * filename/frames from unrelated outputs, and explicit clears remain clears.
 */
export function studioTypedRenderColumns(fields = {}) {
  const columns = {};
  if (Object.prototype.hasOwnProperty.call(fields, "Output_Filename")) {
    columns.output_filename = String(fields.Output_Filename ?? "").trim() || null;
  }
  if (Object.prototype.hasOwnProperty.call(fields, "Render_Total_Frames")) {
    const frames = Number(fields.Render_Total_Frames);
    columns.render_total_frames = Number.isSafeInteger(frames) && frames > 0 ? frames : null;
  }
  return columns;
}

// #4522: canonical create and sparse patch must persist source identity in
// the SAME write as the lifecycle status. Lean list projection deliberately
// omits these fields; omitted values must not erase an existing package.
export function studioTypedSourcePackageColumns(fields = {}) {
  const columns = {};
  for (const key of ["Selected_Assets_JSON", "Render_Clip_List_JSON"]) {
    if (!Object.prototype.hasOwnProperty.call(fields, key)) continue;
    const raw = fields[key];
    if (raw == null || raw === "") {
      columns[OUTPUT_JSON_COLUMNS[key]] = null;
      continue;
    }
    const parsed = jsonColumn(raw);
    if (!parsed) throw Error("Invalid source package JSON: " + key);
    columns[OUTPUT_JSON_COLUMNS[key]] = parsed;
  }
  return columns;
}

export function mapAirtableOutputToSupabase(record, { profileUuid, contentUuidByAirtableId, fullRecord = false }) {
  const fields = record?.fields || {};
  const contentAirtableId = firstLink(fields.Content_Item);
  const profileAirtableId = firstLink(fields.Content_Profile);
  const bag = packOutputListFields(fields);
  const row = {
    airtable_record_id: record.id,
    output_number: fields.Output_ID ?? null,
    content_item_id: contentAirtableId ? (contentUuidByAirtableId.get(contentAirtableId) || null) : null,
    ...("Content_Item" in fields ? { content_item_airtable_id: contentAirtableId || null } : {}),
    content_profile_id: profileUuid,
    platform: selectName(fields.Platform) || "Unknown",
    format: selectName(fields.Format),
    platform_output_type: selectName(fields.Platform_Output_Type),
    studio_output_type: selectName(fields.Studio_Output_Type),
    aspect_ratio: selectName(fields.Aspect_Ratio),
    output_status: selectName(fields.Output_Status),
    render_status: selectName(fields.Render_Status),
    review_status: selectName(fields.Review_Status),
    publish_status: selectName(fields.Publish_Status),
    publish_method: selectName(fields.Publish_Method),
    do_not_publish: Boolean(fields.Do_Not_Publish),
    test_run_id: fields.Test_Run_ID || null,
    output_title: fields.Output_Title || null,
    output_caption: fields.Output_Caption || null,
    output_hashtags: fields.Output_Hashtags || null,
    thumbnail_url: fields.Thumbnail_URL || null,
    final_file_url: fields.Final_File_URL || null,
    publish_asset_url: fields.Publish_Asset_URL || null,
    studio_preview_url: fields.Studio_Preview_URL || null,
    platform_post_url: fields.Platform_Post_URL || null,
    scheduled_post_date: fields.Scheduled_Post_Date || null,
    studio_scheduled_at: fields.Studio_Scheduled_At || null,
    youtube_scheduled_publish_at: fields.YouTube_Scheduled_Publish_At || null,
    published_at: fields.Published_At || null,
    remotion_job_id: fields.Remotion_Job_ID || null,
    selected_clip_count: fields.Selected_Clip_Count ?? null,
    ...studioTypedRenderColumns(fields),
    error_messages: bag,
  };
  const present = (key) => Object.prototype.hasOwnProperty.call(fields, key);
  if (present("Publish_Next_Retry_At")) row.publish_next_retry_at = fields.Publish_Next_Retry_At || null;
  if (present("YouTube_Stage")) row.youtube_stage = selectName(fields.YouTube_Stage);
  if (present("TikTok_Draft_Status")) row.tiktok_draft_status = selectName(fields.TikTok_Draft_Status);
  if (present("Auto_Publish_Enabled")) row.auto_publish_enabled = Boolean(fields.Auto_Publish_Enabled);
  if (present("TikTok_Draft_Type")) row.tiktok_draft_type = selectName(fields.TikTok_Draft_Type);
  if (present("Asset_Aspect_Family")) row.asset_aspect_family = selectName(fields.Asset_Aspect_Family);
  if (present("Image_Count")) row.image_count = fields.Image_Count ?? null;
  if (present("Image_Output_Selected")) row.image_output_selected = Boolean(fields.Image_Output_Selected);
  if (present("FB_Publish_Status")) row.fb_publish_status = selectName(fields.FB_Publish_Status);
  if (present("FB_Image_Publish_Mode")) row.fb_image_publish_mode = selectName(fields.FB_Image_Publish_Mode);
  if (present("Studio_Effective_Voiceover_Mode")) row.studio_effective_voiceover_mode = selectName(fields.Studio_Effective_Voiceover_Mode);
  if (present("Studio_Effective_Background_Music_Mode")) row.studio_effective_background_music_mode = selectName(fields.Studio_Effective_Background_Music_Mode);
  if (present("Publish_Retry_Eligible")) row.publish_retry_eligible = Boolean(fields.Publish_Retry_Eligible);
  if (present("IG_Carousel_Status")) row.ig_carousel_status = selectName(fields.IG_Carousel_Status);
  if (present("IG_Carousel_Next_Retry_At")) row.ig_carousel_next_retry_at = fields.IG_Carousel_Next_Retry_At || null;
  if (present("IG_Carousel_Child_Count")) row.ig_carousel_child_count = fields.IG_Carousel_Child_Count ?? null;
  if (present("IG_Carousel_Children_Ready_Count")) row.ig_carousel_children_ready_count = fields.IG_Carousel_Children_Ready_Count ?? null;
  if (present("Assets_Ready_Count")) row.assets_ready_count = fields.Assets_Ready_Count ?? null;
  if (present("Asset_Set_Revision")) row.asset_set_revision = fields.Asset_Set_Revision || null;
  if (present("TikTok_9x16_Ready_Count")) row.tiktok_9x16_ready_count = fields.TikTok_9x16_Ready_Count ?? null;
  if (present("FB_Resolved_Publish_Mode")) row.fb_resolved_publish_mode = selectName(fields.FB_Resolved_Publish_Mode);
  let complete = Boolean(fullRecord);
  const links = {};
  if (contentAirtableId) {
    if (contentUuidByAirtableId?.get(contentAirtableId)) links.Content_Item = contentAirtableId;
    else complete = false;
  }
  if (profileAirtableId) {
    if (profileUuid) links.Content_Profile = profileAirtableId;
    else complete = false;
  }
  if (fullRecord) {
    for (const [airtableKey, column] of Object.entries(OUTPUT_JSON_COLUMNS)) {
      if (!Object.prototype.hasOwnProperty.call(fields, airtableKey)) continue;
      const parsed = jsonColumn(fields[airtableKey]);
      if (parsed) row[column] = parsed;
      else if (fields[airtableKey] != null && fields[airtableKey] !== "") bag[airtableKey] = fields[airtableKey];
    }
    row.error_messages = stampRunnerProjection(bag, links, complete);
  }
  return row;
}

export function mapAirtableIdeaToSupabase(record, profileUuid) {
  const fields = record?.fields || {};
  return {
    airtable_record_id: record.id,
    content_profile_id: profileUuid,
    candidate_title: fields.Candidate_Title || null,
    idea_summary: fields.Idea_Summary || null,
    status: selectName(fields.Candidate_Status),
    payload: {
      Candidate_ID: fields.Candidate_ID ?? null,
      Candidate_Title: fields.Candidate_Title || null,
      Idea_Summary: fields.Idea_Summary || null,
      Candidate_Status: selectName(fields.Candidate_Status),
      Content_Profile: fields.Content_Profile || [],
      "Content Items": fields["Content Items"] || [],
      Promoted_Content_Record_ID: fields.Promoted_Content_Record_ID || null,
      Create_Date: fields.Create_Date || record.createdTime || null,
      Studio_Photo_Wait_Status: fields.Studio_Photo_Wait_Status || null,
      Production_Notes: fields.Production_Notes || null,
      Production_Config_Notes: fields.Production_Config_Notes || null,
      content_profile_airtable_id: firstLink(fields.Content_Profile),
    },
  };
}

export function mapAirtableProductionRequestToSupabase(record, profileUuid = null) {
  const fields = record?.fields || {};
  let productionJob = {};
  const rawJob = fields.Studio_Production_Job_JSON;
  if (typeof rawJob === "string" && rawJob.trim()) {
    try { productionJob = JSON.parse(rawJob); } catch { productionJob = { raw: rawJob.slice(0, 2000) }; }
  } else if (isPlainObject(rawJob)) {
    productionJob = rawJob;
  }
  const rawStatus = selectName(fields.Request_Status) || "Draft";
  const allowedStatus = new Set(["Draft", "Ready", "Submitted", "Promoted", "Cancelled"]);
  const requestStatus = allowedStatus.has(rawStatus) ? rawStatus : "Draft";
  return {
    airtable_record_id: record.id,
    production_request_id: fields.Production_Request_ID != null ? String(fields.Production_Request_ID) : null,
    request_status: requestStatus,
    requested_title: fields.Requested_Title || null,
    production_notes: fields.Production_Notes || null,
    variant_status: selectName(fields.Studio_Variant_Status),
    output_plan_status: selectName(fields.Studio_Output_Plan_Status),
    production_job: productionJob,
    origin: null,
    publish_status: {
      Production_Request_ID: fields.Production_Request_ID ?? null,
      Studio_Variant_Status: selectName(fields.Studio_Variant_Status),
      Studio_Output_Plan_Status: selectName(fields.Studio_Output_Plan_Status),
      Studio_Variant_Updated_At: fields.Studio_Variant_Updated_At || null,
      Studio_Master_Asset_Status: selectName(fields.Studio_Master_Asset_Status) || fields.Studio_Master_Asset_Status || null,
      Studio_Master_Asset_Count: fields.Studio_Master_Asset_Count ?? null,
      Selected_Music_Asset: Array.isArray(fields.Selected_Music_Asset) ? fields.Selected_Music_Asset : [],
      Studio_Master_Media_Assets: Array.isArray(fields.Studio_Master_Media_Assets)
        ? fields.Studio_Master_Media_Assets
        : [],
      Background_Music_Mode: fields.Background_Music_Mode || null,
      Voiceover_Mode: fields.Voiceover_Mode || null,
      Script_Mode: fields.Script_Mode || null,
      Requested_Script: fields.Requested_Script || null,
      Video_Duration_Seconds: fields.Video_Duration_Seconds ?? null,
      Voiceover_Duration_Seconds: fields.Voiceover_Duration_Seconds ?? null,
      Music_Start_Seconds: fields.Music_Start_Seconds ?? null,
      Voiceover_Tail_Seconds: fields.Voiceover_Tail_Seconds ?? null,
      Video_Clip_Count_Mode: fields.Video_Clip_Count_Mode || null,
      Video_Clip_Count_Exact: fields.Video_Clip_Count_Exact ?? null,
      Active: fields.Active !== false && fields.Active !== 0,
      Master_Content_Type: fields.Master_Content_Type || null,
      Target_Platforms: Array.isArray(fields.Target_Platforms) ? fields.Target_Platforms : [],
      Requested_Title: fields.Requested_Title || null,
      idea_candidate_airtable_id: firstLink(fields.Idea_Candidate),
      promoted_content_airtable_id: firstLink(fields.Promoted_Content_Item),
      content_profile_airtable_id: firstLink(fields.Content_Profile) || null,
      Created_At: fields.Created_At || record.createdTime || null,
      Updated_At: fields.Updated_At || null,
      Test_Run_ID: fields.Test_Run_ID || null,
      Studio_Production_Job_JSON: typeof rawJob === "string" ? rawJob : "",
      profile_uuid: profileUuid,
    },
  };
}

async function listAirtableOutputsByIds(env, listRecords, tableId, ids, fields) {
  const rows = [];
  const unique = [...new Set(ids.filter((id) => /^rec[A-Za-z0-9]{14}$/.test(String(id || ""))))];
  for (let index = 0; index < unique.length; index += 20) {
    const batch = unique.slice(index, index + 20);
    const formula = batch.map((id) => `RECORD_ID()='${String(id).replace(/'/g, "")}'`).join(",");
    const found = await listRecords(env, tableId, {
      limit: batch.length,
      fields,
      filterFormula: batch.length === 1 ? formula : `OR(${formula})`,
    });
    rows.push(...(found || []));
  }
  return rows;
}

/**
 * Supabase open reads keep any row with do_not_publish=false. Skipping a
 * package removes it from the Airtable open pack, so the cron never upserts
 * it again and the old row stays on Awaiting Approval. Pull those Airtable
 * records and write the skipped state through.
 */
export async function reconcileSupabaseDroppedOpenOutputs(env, {
  profileUuid,
  keptIds,
  listRecords,
  outputFields,
  contentUuidByAirtableId,
} = {}) {
  const tableId = env?.AIRTABLE_OUTPUT_TABLE_ID;
  if (!studioSupabaseConfigured(env) || !tableId || !profileUuid || !listRecords) return 0;
  const kept = keptIds instanceof Map ? new Set(keptIds.keys()) : new Set(keptIds || []);
  let remote = [];
  try {
    remote = await supabaseRest(
      env,
      `platform_outputs?content_profile_id=eq.${profileUuid}&do_not_publish=eq.false&output_status=neq.Published&select=airtable_record_id&limit=1000`,
    );
  } catch (error) {
    console.warn("supabase dropped-open reconcile list failed", error);
    throw error;
  }
  const missing = [];
  for (const row of remote || []) {
    const id = String(row?.airtable_record_id || "");
    if (/^rec[A-Za-z0-9]{14}$/.test(id) && !kept.has(id)) missing.push(id);
  }
  if (!missing.length) return 0;
  const fresh = await listAirtableOutputsByIds(
    env,
    listRecords,
    tableId,
    missing.slice(0, 200),
    outputFields,
  );
  if (!fresh.length) return 0;
  const needContent = [];
  for (const row of fresh) {
    const contentId = firstLink(row?.fields?.Content_Item);
    if (contentId && contentUuidByAirtableId && !contentUuidByAirtableId.has(contentId)) needContent.push(contentId);
  }
  if (needContent.length && contentUuidByAirtableId) {
    const quoted = [...new Set(needContent)].map((id) => encodeURIComponent(id)).join(",");
    const found = await supabaseRest(
      env,
      `content_items?airtable_record_id=in.(${quoted})&select=id,airtable_record_id&limit=200`,
    );
    for (const row of found || []) {
      if (row?.airtable_record_id && row.id) contentUuidByAirtableId.set(row.airtable_record_id, row.id);
    }
  }
  const outputRows = fresh.map((row) => {
    const mapped = mapAirtableOutputToSupabase(row, {
      profileUuid,
      contentUuidByAirtableId: contentUuidByAirtableId || new Map(),
    });
    if (!mapped.content_item_id) delete mapped.content_item_id;
    return mapped;
  });
  for (let index = 0; index < outputRows.length; index += 200) {
    await upsertChunk(env, "platform_outputs", outputRows.slice(index, index + 200));
  }
  return outputRows.length;
}

/**
 * Upsert one profile's content items + platform outputs (+ ideas / requests) into Supabase.
 * `deps.listRecords` / `deps.f` / `deps.contentProfileFilterFormula` come from worker.js.
 */
export async function syncProfilePipelineToSupabase(env, profile, deps = {}) {
  await deps.assertLease?.();
  const listRecords = deps.listRecords;
  const f = deps.f;
  const contentProfileFilterFormula = deps.contentProfileFilterFormula;
  const outputFields = deps.outputFields || [
    "Output_ID", "Platform", "Format", "Platform_Output_Type", "Studio_Output_Type", "Aspect_Ratio",
    "Output_Status", "Render_Status", "Review_Status", "Publish_Status", "Publish_Method",
    "Do_Not_Publish", "Test_Run_ID", "Final_File_URL", "Publish_Asset_URL", "Output_Title",
    "Output_Caption", "Output_Hashtags", "Thumbnail_URL", "Scheduled_Post_Date", "Studio_Scheduled_At",
    "YouTube_Scheduled_Publish_At", "Studio_Preview_URL", "Platform_Post_URL", "Published_At",
    "Content_Item", "Content_Profile", "Selected_Clip_Count", "Remotion_Job_ID",
  ];
  if (!listRecords || !f || !contentProfileFilterFormula) {
    throw new Error("syncProfilePipelineToSupabase requires listRecords, f, contentProfileFilterFormula");
  }
  if (!studioSupabaseConfigured(env)) {
    return { skipped: true, reason: "supabase_not_configured" };
  }

  const guardedUpsert = async (table, rows) => {
    await deps.assertLease?.();
    const started = Date.now();
    await upsertChunk(env, table, rows);
    deps.onUpsert?.(table, rows.length, Date.now() - started);
  };
  await guardedUpsert("content_profiles", [mapAirtableProfileToSupabase(profile)]);
  const profileUuid = await resolveSupabaseProfileId(env, profile.id);
  if (!profileUuid) throw new Error(`Supabase profile missing after upsert for ${profile.id}`);

  const profileFormula = contentProfileFilterFormula(profile);
  const outputLimit = Math.max(50, Math.min(2000, Number(deps.outputLimit) || 1000));
  const contentLimit = Math.max(50, Math.min(1000, Number(deps.contentLimit) || 400));
  // All Profiles Ideas column needs unpromoted inventory, not only the newest 200.
  const ideaLimit = Math.max(20, Math.min(5000, Number(deps.ideaLimit) || 2000));
  const ideaTableId = deps.ideaTableId || env.AIRTABLE_IDEA_TABLE_ID;

  const leanContentFields = [
    "Content_ID", "Content_Title", "Content_Status", "Content_Profile",
    "Primary_Location", "Voiceover_Status", "Thumbnail_URL", "Created_At",
  ];
  const [contents, newest, openExtra, ideas] = await Promise.all([
    listRecords(env, env.AIRTABLE_CONTENT_TABLE_ID, {
      limit: contentLimit,
      sortField: "Created_At",
      filterFormula: profileFormula,
      fields: [...CONTENT_LIST_SYNC_FIELDS],
    }).catch(() => listRecords(env, env.AIRTABLE_CONTENT_TABLE_ID, {
      limit: contentLimit,
      sortField: "Created_At",
      filterFormula: profileFormula,
      fields: leanContentFields,
    })),
    listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, {
      limit: outputLimit,
      sortField: "Output_ID",
      sortDirection: "desc",
      filterFormula: profileFormula,
      fields: outputFields,
    }),
    typeof deps.listOpenOutputs === "function"
      ? deps.listOpenOutputs(profile)
      : Promise.resolve([]),
    ideaTableId
      ? listRecords(env, ideaTableId, {
        limit: ideaLimit,
        sortField: "Create_Date",
        sortDirection: "desc",
        filterFormula: profileFormula,
        fields: [...IDEA_LIST_SYNC_FIELDS],
      }).catch(() => listRecords(env, ideaTableId, {
        limit: ideaLimit,
        sortField: "Create_Date",
        sortDirection: "desc",
        filterFormula: profileFormula,
        // Keep promotion keys even on the lean fallback. Dropping them made
        // Home Ideas count every historical idea_candidate as still open.
        fields: [
          "Candidate_ID",
          "Candidate_Title",
          "Candidate_Status",
          "Content_Profile",
          "Create_Date",
          "Promoted_Content_Record_ID",
          "Content Items",
        ],
      }))
      : Promise.resolve([]),
  ]);

  // Newest-N alone can drop older unfinished Pipeline rows. Merge the open pack
  // so Ready for Review / Scheduled stay warm in Supabase between full imports.
  const outputsById = new Map();
  for (const row of [...(newest || []), ...(openExtra || [])]) {
    if (row?.id) outputsById.set(row.id, row);
  }
  const outputs = [...outputsById.values()];

  // Lean list fields. A full-record marker here would make a later runner get
  // treat omitted JSON and extras as empty, so this copy stays unmarked.
  const contentRows = await applyStoredProjection(
    env,
    "content_items",
    (contents || []).map((row) => mapAirtableContentToSupabase(row, profileUuid)),
    "extras",
  );
  for (let i = 0; i < contentRows.length; i += 200) {
    await guardedUpsert("content_items", contentRows.slice(i, i + 200));
  }

  await deps.assertLease?.();
  const contentUuidRows = await supabaseRest(
    env,
    `content_items?content_profile_id=eq.${profileUuid}&select=id,airtable_record_id&limit=1000`,
  );
  const contentUuidByAirtableId = new Map(
    (contentUuidRows || []).map((row) => [row.airtable_record_id, row.id]),
  );

  // Same lean list as the field request above. Leave these rows unmarked.
  const outputRows = await applyStoredProjection(env, "platform_outputs", outputs.map((row) => mapAirtableOutputToSupabase(row, {
    profileUuid,
    contentUuidByAirtableId,
  })), "error_messages");
  const outputCron = await splitOutputCronSorRows(env, outputRows);
  for (const batch of [outputCron.fresh, outputCron.existing]) {
    for (let i = 0; i < batch.length; i += 200) {
      await guardedUpsert("platform_outputs", batch.slice(i, i + 200));
    }
  }

  // A Factory skip leaves the Airtable open pack, but an older Supabase row
  // can still say do_not_publish=false. Refresh those rows from Airtable so
  // Pipeline stops listing the duplicate.
  await deps.assertLease?.();
  const reconciledOutputs = await reconcileSupabaseDroppedOpenOutputs(env, {
    profileUuid,
    keptIds: outputsById,
    listRecords,
    outputFields,
    contentUuidByAirtableId,
  });

  const ideaRows = (ideas || []).map((row) => mapAirtableIdeaToSupabase(row, profileUuid));
  for (let i = 0; i < ideaRows.length; i += 200) {
    await guardedUpsert("idea_candidates", ideaRows.slice(i, i + 200));
  }

  return {
    ok: true,
    profile_id: profile.id,
    content_items: contentRows.length,
    platform_outputs: outputRows.length,
    reconciled_outputs: reconciledOutputs,
    newest_outputs: (newest || []).length,
    open_outputs: (openExtra || []).length,
    idea_candidates: ideaRows.length,
  };
}

/** Open Production Requests are cross-profile; sync once after profile packs. */
export async function syncOpenProductionRequestsToSupabase(env, deps = {}) {
  await deps.assertLease?.();
  const listRecords = deps.listRecords;
  if (!listRecords) throw new Error("syncOpenProductionRequestsToSupabase requires listRecords");
  if (!studioSupabaseConfigured(env)) {
    return { skipped: true, reason: "supabase_not_configured" };
  }
  const requestTableId = deps.requestTableId || deps.productionRequestTable || "Production Requests";
  const requestLimit = Math.max(20, Math.min(300, Number(deps.requestLimit) || 120));
  const filterFormula = deps.requestFilterFormula
    || 'AND({Test_Run_ID}=BLANK(),{Request_Status}!="Cancelled",OR({Request_Status}="Draft",{Request_Status}="Ready",{Request_Status}="Submitted",AND({Studio_Production_Job_JSON}!="",FIND(\'"step":"done"\',{Studio_Production_Job_JSON}&\'\')=0)))';
  const requests = await listRecords(env, requestTableId, {
    limit: requestLimit,
    sortField: "Updated_At",
    sortDirection: "desc",
    fields: [...PRODUCTION_REQUEST_SYNC_FIELDS],
    filterFormula,
  });
  const requestRows = await omitExistingPhase6CronRows(
    env,
    "production_requests",
    (requests || []).map((row) => mapAirtableProductionRequestToSupabase(row, null)),
  );
  for (let i = 0; i < requestRows.length; i += 200) {
    await deps.assertLease?.();
    const started = Date.now();
    const chunk = requestRows.slice(i, i + 200);
    await upsertChunk(env, "production_requests", chunk);
    deps.onUpsert?.("production_requests", chunk.length, Date.now() - started);
  }
  return { ok: true, production_requests: requestRows.length };
}

/**
 * Phase 6 half-hour media backfill: newest Media Assets → media_assets.
 * Airtable remains SoR; Drive remains the file store. Rows without Asset Name
 * cannot insert (NOT NULL) and are skipped. Never writes file bytes.
 */
export async function syncRecentMediaAssetsToSupabase(env, deps = {}) {
  await deps.assertLease?.();
  if (!studioSupabaseConfigured(env)) {
    return { skipped: true, reason: "supabase_not_configured", ok: true };
  }
  const mediaTableId = deps.mediaTableId
    || env.AIRTABLE_MEDIA_TABLE_ID
    || null;
  if (!mediaTableId) {
    return { skipped: true, reason: "media_table_not_configured", ok: true };
  }
  if (deps.mediaReconcile === true) {
    return syncMediaAssetReconcilePages(env, deps, mediaTableId);
  }
  const listRecords = deps.listRecords;
  if (!listRecords) throw new Error("syncRecentMediaAssetsToSupabase requires listRecords");
  const mediaLimit = Math.max(20, Math.min(800, Number(deps.mediaLimit) || 200));
  const filterFormula = deps.mediaFilterFormula || null;
  const records = await listRecords(env, mediaTableId, {
    limit: mediaLimit,
    sortField: deps.mediaSortField || "Added_At",
    sortDirection: deps.mediaSortDirection || "desc",
    fields: [...MEDIA_ASSET_SYNC_FIELDS],
    ...(filterFormula ? { filterFormula } : {}),
  });
  const namedMediaRows = (records || []).map((record) => mediaAssetBackfillRow(record)).filter(Boolean);
  const mediaRows = await omitExistingPhase6CronRows(env, "media_assets", namedMediaRows);
  for (let i = 0; i < mediaRows.length; i += 200) {
    await deps.assertLease?.();
    const started = Date.now();
    const chunk = mediaRows.slice(i, i + 200);
    await upsertChunk(env, "media_assets", chunk);
    deps.onUpsert?.("media_assets", chunk.length, Date.now() - started);
  }
  return {
    ok: true,
    media_assets: mediaRows.length,
    scanned: (records || []).length,
    skipped_unnamed: Math.max(0, (records || []).length - namedMediaRows.length),
  };
}

/**
 * One page-walk of Media Assets for the catalog reconcile. Inserts named rows
 * that Supabase does not already have. A Drive file id that is already stored,
 * or repeated on the same page, is skipped so the unique index cannot 409 the
 * walk. Does not overwrite an existing row and does not change the half-hour
 * newest-N copy. Airtable reads stay on.
 */
async function syncMediaAssetReconcilePages(env, deps, mediaTableId) {
  const listRecordsPage = deps.listRecordsPage;
  if (!listRecordsPage) throw new Error("syncMediaAssetReconcilePages requires listRecordsPage");
  const pages = Math.max(1, Math.min(8, Number(deps.mediaReconcilePages) || 8));
  let offset = String(deps.mediaOffset || "").trim() || null;
  let scanned = 0;
  let inserted = 0;
  let skippedUnnamed = 0;
  let skippedDuplicateDrive = 0;
  let done = false;
  for (let pageIndex = 0; pageIndex < pages; pageIndex += 1) {
    await deps.assertLease?.();
    const page = await listRecordsPage(env, mediaTableId, {
      limit: 100,
      sortField: "Added_At",
      sortDirection: "desc",
      fields: [...MEDIA_ASSET_SYNC_FIELDS],
      offset,
    });
    const records = Array.isArray(page?.records) ? page.records : [];
    scanned += records.length;
    const namedMediaRows = records.map((record) => mediaAssetBackfillRow(record)).filter(Boolean);
    skippedUnnamed += Math.max(0, records.length - namedMediaRows.length);
    const missingMediaRows = await omitExistingPhase6CronRows(env, "media_assets", namedMediaRows);
    const driveFilter = await omitRowsWithExistingDriveFile(env, missingMediaRows);
    skippedDuplicateDrive += driveFilter.skipped;
    const mediaRows = driveFilter.rows;
    for (let i = 0; i < mediaRows.length; i += 200) {
      await deps.assertLease?.();
      const started = Date.now();
      const chunk = mediaRows.slice(i, i + 200);
      await upsertChunk(env, "media_assets", chunk);
      deps.onUpsert?.("media_assets", chunk.length, Date.now() - started);
    }
    inserted += mediaRows.length;
    offset = page?.offset || null;
    if (!offset || !records.length) {
      done = true;
      offset = null;
      break;
    }
  }
  return {
    ok: true,
    mode: "reconcile",
    media_assets: inserted,
    scanned,
    skipped_unnamed: skippedUnnamed,
    skipped_duplicate_drive: skippedDuplicateDrive,
    offset,
    done,
  };
}

/**
 * Phase 6 half-hour queue backfill: open Studio Media Transfer Queue rows →
 * studio_media_transfer_queue. Linked media stays an Airtable id in payload so
 * a missing media_assets FK cannot fail. When Target_Production_Request_Outputs
 * is present, join rows are replaced in studio_media_transfer_targets.
 */
export async function syncRecentTransferQueueToSupabase(env, deps = {}) {
  await deps.assertLease?.();
  const listRecords = deps.listRecords;
  if (!listRecords) throw new Error("syncRecentTransferQueueToSupabase requires listRecords");
  if (!studioSupabaseConfigured(env)) {
    return { skipped: true, reason: "supabase_not_configured", ok: true };
  }
  const queueTableId = deps.queueTableId
    || env.AIRTABLE_MEDIA_TRANSFER_QUEUE_TABLE_ID
    || PHASE6_TRANSFER_QUEUE_TABLE_ID;
  const queueLimit = Math.max(20, Math.min(400, Number(deps.queueLimit) || 150));
  const filterFormula = deps.queueFilterFormula
    || 'AND({Test_Run_ID}=BLANK(),OR({Transfer_Status}="Pending",{Transfer_Status}="Drive Uploaded",{Transfer_Status}="Processing",{Transfer_Status}="Ready",{Transfer_Status}="Error"))';
  const records = await listRecords(env, queueTableId, {
    limit: queueLimit,
    sortField: deps.queueSortField || "Transfer_ID",
    sortDirection: deps.queueSortDirection || "desc",
    fields: [...TRANSFER_QUEUE_SYNC_FIELDS],
    filterFormula,
  });
  const queueRows = await omitExistingPhase6CronRows(env, "studio_media_transfer_queue", (records || []).map((record) => {
    const body = transferQueueWriteThroughRow(record);
    if (!Object.keys(body).length) return null;
    return { airtable_record_id: record.id, ...body };
  }).filter(Boolean));
  for (let i = 0; i < queueRows.length; i += 200) {
    await deps.assertLease?.();
    const started = Date.now();
    const chunk = queueRows.slice(i, i + 200);
    await upsertChunk(env, "studio_media_transfer_queue", chunk);
    deps.onUpsert?.("studio_media_transfer_queue", chunk.length, Date.now() - started);
  }
  let targets = { skipped: true, reason: "target_field_absent", ok: true, linked: 0 };
  try {
    await deps.assertLease?.();
    targets = await syncTransferQueueTargetsToSupabase(env, records || []);
  } catch (error) {
    console.warn("studio_media_transfer_targets backfill failed", error);
    targets = { ok: false, error: error?.message || String(error), linked: 0 };
  }
  return {
    ok: true,
    studio_media_transfer_queue: queueRows.length,
    scanned: (records || []).length,
    studio_media_transfer_targets: targets,
  };
}

function projectionBagMarked(bag) {
  return isPlainObject(bag) && bag._runner_record_projection === RUNNER_RECORD_PROJECTION;
}

async function fetchAirtableRecordsByIds(env, tableId, ids, listRecords) {
  const unique = [...new Set((ids || []).map((id) => String(id || "").trim()).filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id)))];
  const out = [];
  for (let index = 0; index < unique.length; index += 20) {
    const batch = unique.slice(index, index + 20);
    const formula = `OR(${batch.map((id) => `RECORD_ID()="${id}"`).join(",")})`;
    // No fields filter — full Airtable bodies are required to stamp the marker.
    const rows = await listRecords(env, tableId, {
      limit: batch.length,
      filterFormula: formula,
    });
    out.push(...(rows || []));
  }
  return out;
}

/**
 * Phase 5 remainder: densify full-record markers for runner get/list reads.
 * Lean half-hour sync must not stamp markers. This bounded pass re-reads full
 * Airtable rows for unmarked open outputs / recent content and upserts with
 * fullRecord=true. Flags stay airtable until Joseph enables them.
 */
export async function backfillRunnerRecordProjections(env, deps = {}) {
  await deps.assertLease?.();
  const listRecords = deps.listRecords;
  if (!listRecords) throw new Error("backfillRunnerRecordProjections requires listRecords");
  if (!studioSupabaseConfigured(env)) {
    return { skipped: true, reason: "supabase_not_configured", ok: true };
  }
  const scanLimit = Math.max(20, Math.min(400, Number(deps.markerScanLimit) || 150));
  const backfillLimit = Math.max(5, Math.min(80, Number(deps.markerBackfillLimit) || 40));
  const outputTableId = deps.outputTableId || env.AIRTABLE_OUTPUT_TABLE_ID;
  const contentTableId = deps.contentTableId || env.AIRTABLE_CONTENT_TABLE_ID;
  if (!outputTableId || !contentTableId) {
    return { skipped: true, reason: "airtable_tables_not_configured", ok: true };
  }

  await deps.assertLease?.();
  const openOutputs = await supabaseRest(
    env,
    `platform_outputs?do_not_publish=eq.false&output_status=neq.Published&output_status=neq.Cancelled`
      + `&select=airtable_record_id,error_messages:studio_home_overview_error_messages,content_item_id`
      + `&order=output_number.desc.nullslast&limit=${scanLimit}`,
  ).catch(() => []);
  const unmarkedOutputs = (openOutputs || [])
    .filter((row) => row?.airtable_record_id && !projectionBagMarked(row.error_messages))
    .slice(0, backfillLimit);

  await deps.assertLease?.();
  const recentContent = await supabaseRest(
    env,
    `content_items?select=airtable_record_id,extras,content_profile_id`
      + `&order=content_number.desc.nullslast&limit=${scanLimit}`,
  ).catch(() => []);
  const unmarkedContent = (recentContent || [])
    .filter((row) => row?.airtable_record_id && !projectionBagMarked(row.extras))
    .slice(0, backfillLimit);

  let outputsMarked = 0;
  let contentMarked = 0;
  let outputsUnresolved = 0;
  let contentUnresolved = 0;

  if (unmarkedOutputs.length) {
    await deps.assertLease?.();
    const airtableOutputs = await fetchAirtableRecordsByIds(
      env,
      outputTableId,
      unmarkedOutputs.map((row) => row.airtable_record_id),
      listRecords,
    );
    const contentAirtableIds = [...new Set(
      airtableOutputs.map((row) => firstLink(row?.fields?.Content_Item)).filter(Boolean),
    )];
    const contentUuidByAirtableId = new Map();
    for (let index = 0; index < contentAirtableIds.length; index += 50) {
      const batch = contentAirtableIds.slice(index, index + 50);
      const found = await supabaseRest(
        env,
        `content_items?airtable_record_id=in.(${batch.map((id) => encodeURIComponent(id)).join(",")})`
          + `&select=id,airtable_record_id&limit=50`,
      ).catch(() => []);
      for (const row of found || []) {
        if (row?.airtable_record_id && row?.id) contentUuidByAirtableId.set(row.airtable_record_id, row.id);
      }
    }
    const profileCache = new Map();
    const mapped = [];
    for (const record of airtableOutputs) {
      const profileAirtableId = firstLink(record?.fields?.Content_Profile);
      let profileUuid = profileAirtableId ? profileCache.get(profileAirtableId) : null;
      if (profileAirtableId && profileUuid === undefined) {
        profileUuid = await resolveSupabaseProfileId(env, profileAirtableId);
        profileCache.set(profileAirtableId, profileUuid || null);
      }
      if (!profileUuid) {
        outputsUnresolved += 1;
        continue;
      }
      const row = mapAirtableOutputToSupabase(record, {
        profileUuid,
        contentUuidByAirtableId,
        fullRecord: true,
      });
      if (!projectionBagMarked(row.error_messages)) {
        outputsUnresolved += 1;
        continue;
      }
      mapped.push(row);
    }
    for (let index = 0; index < mapped.length; index += 50) {
      await deps.assertLease?.();
      const started = Date.now();
      const chunk = mapped.slice(index, index + 50);
      await upsertChunk(env, "platform_outputs", chunk);
      deps.onUpsert?.("platform_outputs", chunk.length, Date.now() - started);
      outputsMarked += chunk.length;
    }
  }

  if (unmarkedContent.length) {
    await deps.assertLease?.();
    const airtableContent = await fetchAirtableRecordsByIds(
      env,
      contentTableId,
      unmarkedContent.map((row) => row.airtable_record_id),
      listRecords,
    );
    const profileCache = new Map();
    const mapped = [];
    for (const record of airtableContent) {
      const profileAirtableId = firstLink(record?.fields?.Content_Profile);
      let profileUuid = profileAirtableId ? profileCache.get(profileAirtableId) : null;
      if (profileAirtableId && profileUuid === undefined) {
        profileUuid = await resolveSupabaseProfileId(env, profileAirtableId);
        profileCache.set(profileAirtableId, profileUuid || null);
      }
      if (!profileUuid) {
        contentUnresolved += 1;
        continue;
      }
      const row = mapAirtableContentToSupabase(record, profileUuid, { fullRecord: true });
      if (!projectionBagMarked(row.extras)) {
        contentUnresolved += 1;
        continue;
      }
      mapped.push(row);
    }
    for (let index = 0; index < mapped.length; index += 50) {
      await deps.assertLease?.();
      const started = Date.now();
      const chunk = mapped.slice(index, index + 50);
      await upsertChunk(env, "content_items", chunk);
      deps.onUpsert?.("content_items", chunk.length, Date.now() - started);
      contentMarked += chunk.length;
    }
  }

  return {
    ok: true,
    platform_outputs_marked: outputsMarked,
    content_items_marked: contentMarked,
    platform_outputs_scanned: (openOutputs || []).length,
    content_items_scanned: (recentContent || []).length,
    platform_outputs_unresolved: outputsUnresolved,
    content_items_unresolved: contentUnresolved,
  };
}

export async function syncAllProfilesPipelineToSupabase(env, profiles, deps = {}) {
  const results = [];
  const assertLease = async () => {
    try { await deps.assertLease?.(); }
    catch (error) {
      if (error && typeof error === "object") error.phase5_sync_lease_lost = true;
      throw error;
    }
  };
  let abortedForCircuit = false;
  for (const profile of profiles || []) {
    if (!profile?.id) continue;
    if (deps.f && !deps.f(profile, "Active")) continue;
    if (supabaseCircuitOpen()) { abortedForCircuit = true; break; }
    try {
      await assertLease();
      results.push(await syncProfilePipelineToSupabase(env, profile, { ...deps, assertLease }));
    } catch (error) {
      results.push({ ok: false, profile_id: profile.id, error: error?.message || String(error) });
      if (supabaseCircuitOpen()) { abortedForCircuit = true; break; }
      // Lost lease is never a recoverable profile-local failure.
      if (error?.phase5_sync_lease_lost) throw error;
    }
  }
  let requests = null;
  let media = null;
  let queue = null;
  let runnerMarkers = null;
  const runPhaseBackfill = async (label, runner) => {
    try {
      await assertLease();
      return await runner();
    } catch (error) {
      const failed = { ok: false, error: error?.message || String(error) };
      if (/Phase 5 sync lost lease|renewal lost CAS/.test(String(error?.message || ""))) throw error;
      console.warn(`${label} backfill failed`, error);
      return failed;
    }
  };
  if (!abortedForCircuit && !supabaseCircuitOpen()) {
    requests = await runPhaseBackfill("production_requests", () => (
      syncOpenProductionRequestsToSupabase(env, { ...deps, assertLease })
    ));
    if (deps.skipMediaAssetsBackfill === true) {
      // Phase 6 write-through covers live media mutations; cron may defer the
      // newest-N catch-up to the top of the hour to cut Airtable RPS.
      media = { skipped: true, reason: "cron_catchup_deferred", ok: true };
    } else if (!supabaseCircuitOpen()) {
      media = await runPhaseBackfill("media_assets", () => (
        syncRecentMediaAssetsToSupabase(env, { ...deps, assertLease })
      ));
    } else {
      media = { skipped: true, reason: "supabase_circuit_open" };
    }
    if (deps.skipTransferQueueBackfill === true) {
      queue = { skipped: true, reason: "cron_catchup_deferred", ok: true };
    } else if (!supabaseCircuitOpen()) {
      queue = await runPhaseBackfill("studio_media_transfer_queue", () => (
        syncRecentTransferQueueToSupabase(env, { ...deps, assertLease })
      ));
    } else {
      queue = { skipped: true, reason: "supabase_circuit_open" };
    }
    if (!supabaseCircuitOpen()) {
      runnerMarkers = await runPhaseBackfill("runner_record_projections", () => (
        backfillRunnerRecordProjections(env, { ...deps, assertLease })
      ));
    } else {
      runnerMarkers = { skipped: true, reason: "supabase_circuit_open" };
    }
  } else {
    requests = { skipped: true, reason: "supabase_circuit_open" };
    media = { skipped: true, reason: "supabase_circuit_open" };
    queue = { skipped: true, reason: "supabase_circuit_open" };
    runnerMarkers = { skipped: true, reason: "supabase_circuit_open" };
  }
  // Auth mirror is best-effort until extras DDL is applied and tables proven.
  // A soft failure must not reopen half-hour partial after media/marker fixes.
  let authTables = null;
  if (!abortedForCircuit && !supabaseCircuitOpen()) {
    try {
      const { syncAuthTablesToSupabase } = await import("./supabase-auth-mirror.mjs");
      authTables = await runPhaseBackfill("auth_tables", () => (
        syncAuthTablesToSupabase(env, { ...deps, assertLease })
      ));
    } catch (error) {
      authTables = { ok: false, error: error?.message || String(error) };
    }
  } else {
    authTables = { skipped: true, reason: "supabase_circuit_open" };
  }
  let carouselSlides = null;
  let planSchedules = null;
  let renderHealColumns = null;
  let creativeMasters = null;
  let qualityRecovery = null;
  if (!abortedForCircuit && !supabaseCircuitOpen()) {
    carouselSlides = await runPhaseBackfill("carousel_slides", () => syncCarouselSlideCatalogToSupabase(env, deps));
    planSchedules = await runPhaseBackfill("plan_schedules", () => syncPlanScheduleCatalogToSupabase(env, deps));
    renderHealColumns = await runPhaseBackfill("render_heal_columns", () => syncRenderHealCatalogToSupabase(env, deps));
    creativeMasters = await runPhaseBackfill("creative_masters", () => syncCreativeMasterCatalogToSupabase(env, deps));
    qualityRecovery = await runPhaseBackfill("quality_recovery", () => syncQualityRecoveryCatalogToSupabase(env, deps));
  } else {
    carouselSlides = { skipped: true, reason: "supabase_circuit_open" };
    planSchedules = { skipped: true, reason: "supabase_circuit_open" };
    renderHealColumns = { skipped: true, reason: "supabase_circuit_open" };
    creativeMasters = { skipped: true, reason: "supabase_circuit_open" };
    qualityRecovery = { skipped: true, reason: "supabase_circuit_open" };
  }
  const phaseOk = (row) => row?.ok === true || row?.skipped === true;
  const ok = results.length > 0 && results.every((row) => row?.ok === true)
    && phaseOk(requests) && phaseOk(media) && phaseOk(queue) && phaseOk(runnerMarkers)
    && !abortedForCircuit && !supabaseCircuitOpen();
  return {
    ok,
    status: abortedForCircuit || supabaseCircuitOpen() ? "circuit_open"
      : ok ? "completed" : "partial",
    results,
    production_requests: requests,
    media_assets: media,
    studio_media_transfer_queue: queue,
    runner_record_projections: runnerMarkers,
    auth_tables: authTables,
    carousel_slides: carouselSlides,
    plan_schedules: planSchedules,
    render_heal_columns: renderHealColumns,
    creative_masters: creativeMasters,
    quality_recovery: qualityRecovery,
  };
}

/**
 * Write-through after an Airtable schedule (or similar) PATCH so Pipeline
 * schedule-grid reads do not snap the bubble back to a stale Supabase time.
 */
/**
 * Partial Output mutations must only write columns present on the Airtable
 * field patch. Upserting a lean map used to send scheduled_post_date=null /
 * publish_status=null for every dispatch stamp and wipe live schedule data.
 */
export function buildPresentOutputColumnPatch(record, {
  profileUuid = null,
  contentUuidByAirtableId = null,
} = {}) {
  const fields = record?.fields || {};
  const present = (key) => Object.prototype.hasOwnProperty.call(fields, key);
  const body = {};
  if (present("Output_ID")) body.output_number = fields.Output_ID ?? null;
  if (present("Platform")) body.platform = selectName(fields.Platform) || "Unknown";
  if (present("Format")) body.format = selectName(fields.Format);
  if (present("Platform_Output_Type")) body.platform_output_type = selectName(fields.Platform_Output_Type);
  if (present("Studio_Output_Type")) body.studio_output_type = selectName(fields.Studio_Output_Type);
  if (present("Aspect_Ratio")) body.aspect_ratio = selectName(fields.Aspect_Ratio);
  if (present("Output_Status")) body.output_status = selectName(fields.Output_Status);
  if (present("Render_Status")) body.render_status = selectName(fields.Render_Status);
  if (present("Review_Status")) body.review_status = selectName(fields.Review_Status);
  if (present("Publish_Status")) body.publish_status = selectName(fields.Publish_Status);
  if (present("Publish_Method")) body.publish_method = selectName(fields.Publish_Method);
  if (present("Do_Not_Publish")) body.do_not_publish = Boolean(fields.Do_Not_Publish);
  if (present("Test_Run_ID")) body.test_run_id = fields.Test_Run_ID || null;
  if (present("Output_Title")) body.output_title = fields.Output_Title || null;
  if (present("Output_Caption")) body.output_caption = fields.Output_Caption || null;
  if (present("Output_Hashtags")) body.output_hashtags = fields.Output_Hashtags || null;
  if (present("Thumbnail_URL")) body.thumbnail_url = fields.Thumbnail_URL || null;
  if (present("Final_File_URL")) body.final_file_url = fields.Final_File_URL || null;
  if (present("Publish_Asset_URL")) body.publish_asset_url = fields.Publish_Asset_URL || null;
  if (present("Studio_Preview_URL")) body.studio_preview_url = fields.Studio_Preview_URL || null;
  if (present("Platform_Post_URL")) body.platform_post_url = fields.Platform_Post_URL || null;
  if (present("Scheduled_Post_Date")) body.scheduled_post_date = fields.Scheduled_Post_Date || null;
  if (present("Studio_Scheduled_At")) body.studio_scheduled_at = fields.Studio_Scheduled_At || null;
  if (present("YouTube_Scheduled_Publish_At")) {
    body.youtube_scheduled_publish_at = fields.YouTube_Scheduled_Publish_At || null;
  }
  if (present("Published_At")) body.published_at = fields.Published_At || null;
  if (present("Remotion_Job_ID")) body.remotion_job_id = fields.Remotion_Job_ID || null;
  if (present("Selected_Clip_Count")) body.selected_clip_count = fields.Selected_Clip_Count ?? null;
  Object.assign(body, studioTypedRenderColumns(fields));
  Object.assign(body, studioTypedSourcePackageColumns(fields));
  if (present("Publish_Next_Retry_At")) body.publish_next_retry_at = fields.Publish_Next_Retry_At || null;
  if (present("YouTube_Stage")) body.youtube_stage = selectName(fields.YouTube_Stage);
  if (present("TikTok_Draft_Status")) body.tiktok_draft_status = selectName(fields.TikTok_Draft_Status);
  if (present("Auto_Publish_Enabled")) body.auto_publish_enabled = Boolean(fields.Auto_Publish_Enabled);
  if (present("TikTok_Draft_Type")) body.tiktok_draft_type = selectName(fields.TikTok_Draft_Type);
  if (present("Asset_Aspect_Family")) body.asset_aspect_family = selectName(fields.Asset_Aspect_Family);
  if (present("Image_Count")) body.image_count = fields.Image_Count ?? null;
  if (present("Image_Output_Selected")) body.image_output_selected = Boolean(fields.Image_Output_Selected);
  if (present("FB_Publish_Status")) body.fb_publish_status = selectName(fields.FB_Publish_Status);
  if (present("FB_Image_Publish_Mode")) body.fb_image_publish_mode = selectName(fields.FB_Image_Publish_Mode);
  if (present("Studio_Effective_Voiceover_Mode")) {
    body.studio_effective_voiceover_mode = selectName(fields.Studio_Effective_Voiceover_Mode);
  }
  if (present("Studio_Effective_Background_Music_Mode")) {
    body.studio_effective_background_music_mode = selectName(fields.Studio_Effective_Background_Music_Mode);
  }
  if (present("Publish_Retry_Eligible")) body.publish_retry_eligible = Boolean(fields.Publish_Retry_Eligible);
  if (present("IG_Carousel_Status")) body.ig_carousel_status = selectName(fields.IG_Carousel_Status);
  if (present("IG_Carousel_Next_Retry_At")) {
    body.ig_carousel_next_retry_at = fields.IG_Carousel_Next_Retry_At || null;
  }
  if (present("IG_Carousel_Child_Count")) body.ig_carousel_child_count = fields.IG_Carousel_Child_Count ?? null;
  if (present("IG_Carousel_Children_Ready_Count")) {
    body.ig_carousel_children_ready_count = fields.IG_Carousel_Children_Ready_Count ?? null;
  }
  if (present("Assets_Ready_Count")) body.assets_ready_count = fields.Assets_Ready_Count ?? null;
  if (present("Asset_Set_Revision")) body.asset_set_revision = fields.Asset_Set_Revision || null;
  if (present("TikTok_9x16_Ready_Count")) body.tiktok_9x16_ready_count = fields.TikTok_9x16_Ready_Count ?? null;
  if (present("FB_Resolved_Publish_Mode")) {
    body.fb_resolved_publish_mode = selectName(fields.FB_Resolved_Publish_Mode);
  }
  if (present("Content_Profile") && profileUuid) body.content_profile_id = profileUuid;
  if (present("Content_Item") && contentUuidByAirtableId) {
    const contentAirtableId = firstLink(fields.Content_Item);
    const contentUuid = contentAirtableId ? contentUuidByAirtableId.get(contentAirtableId) : null;
    if (contentUuid) body.content_item_id = contentUuid;
  }
  return { body, bagPatch: packOutputListFields(fields) };
}

/**
 * True when the Airtable-shaped body carries densified list identity.
 * Factory approve / schedule under STUDIO_WRITE_SOURCE=supabase return the
 * archived PATCH body only (status + schedule). A fullRecord upsert of that
 * sparse body blanks output_number, platform, content_item_id, and media URLs
 * (proven NYC 2087/2088 on 2026-11-13).
 */
export function outputRecordHasDensifiedIdentity(record) {
  const fields = record?.fields || {};
  if (fields.Output_ID == null) return false;
  return Boolean(selectName(fields.Platform) || selectName(fields.Platform_Output_Type));
}

/**
 * Resolve platform_outputs.content_profile_id for write-through.
 * Content_Profile on Platform Outputs is an Airtable lookup that often returns
 * display names, so firstLink() misses. Prefer a real rec id, otherwise inherit
 * content_profile_id from the linked Content Item.
 */
export async function resolveOutputProfileForSupabaseSync(env, record) {
  const contentUuidByAirtableId = new Map();
  const contentAirtableId = firstLink(record?.fields?.Content_Item);
  let contentRow = null;
  let contentIdentityVerified = false;
  if (contentAirtableId) {
    const contentRows = await supabaseRest(
      env,
      `content_items?airtable_record_id=eq.${encodeURIComponent(contentAirtableId)}`
        + `&select=id,airtable_record_id,content_profile_id,content_profiles(id,airtable_record_id)&limit=1`,
    ).catch(() => []);
    contentRow = Array.isArray(contentRows) && contentRows[0] ? contentRows[0] : null;
    if (contentRow?.id) contentUuidByAirtableId.set(contentAirtableId, contentRow.id);
    contentIdentityVerified = Array.isArray(contentRows) && contentRows.length === 1 &&
      typeof contentRow?.id === "string" && Boolean(contentRow.id.trim()) &&
      contentRow.airtable_record_id === contentAirtableId;
  }
  const directProfileAirtableId = firstLink(record?.fields?.Content_Profile);
  if (directProfileAirtableId) {
    // #5098: the exact Content Item FK embed is the same authoritative
    // profile mapping. Reuse it only when both identities agree; mismatches,
    // absent/malformed embeds and failed reads retain the direct lookup.
    const parentProfileUuid = contentRow?.content_profile_id;
    const parentProfile = contentRow?.content_profiles;
    if (contentIdentityVerified && typeof parentProfileUuid === "string" &&
        parentProfileUuid.trim() && parentProfile?.id === parentProfileUuid &&
        parentProfile?.airtable_record_id === directProfileAirtableId) {
      return { profileUuid: parentProfileUuid, contentUuidByAirtableId,
        profileAirtableId: directProfileAirtableId };
    }
    const profileUuid = await resolveSupabaseProfileId(env, directProfileAirtableId);
    if (profileUuid) {
      return { profileUuid, contentUuidByAirtableId, profileAirtableId: directProfileAirtableId };
    }
  }
  const inheritedAirtableId = contentRow?.content_profiles?.airtable_record_id || null;
  const inheritedUuid = contentRow?.content_profile_id || null;
  if (inheritedUuid) {
    return {
      profileUuid: inheritedUuid,
      contentUuidByAirtableId,
      profileAirtableId: inheritedAirtableId,
    };
  }
  if (inheritedAirtableId) {
    const profileUuid = await resolveSupabaseProfileId(env, inheritedAirtableId);
    return {
      profileUuid: profileUuid || null,
      contentUuidByAirtableId,
      profileAirtableId: inheritedAirtableId,
    };
  }
  return { profileUuid: null, contentUuidByAirtableId, profileAirtableId: null };
}

// #4403/#4273: an attached selected-photo render is not a publisher retry
// before Factory approval, including after R5 transitions it to Ready for Review.
// Preserve the existing authenticated approval handler's explicit, complete
// transition packet; this compatibility check does not authorize an approval.
export function selectedPhotoPreapprovalPublishConflict(current, patch, fields = {}) {
  if (patch?.publish_status !== "Ready to Publish" && patch?.publish_retry_eligible !== true) return false;
  const bag = current?.error_messages || {};
  const claim = bag.Studio_Selected_Photo_Render_Claim;
  const rendering = current?.render_status === "Rendering" && current?.output_status === "In Production";
  const reviewReady = current?.render_status === "Rendered" && current?.output_status === "Ready for Review";
  const preapproval = (rendering || reviewReady)
    && claim?.state === "attached" && Boolean(current.remotion_job_id)
    && claim.job_id === current.remotion_job_id
    && ["", "pending review", "review sent"].includes(String(current.review_status || "").trim().toLowerCase())
    && !current.production_approved_at && !current.published_at
    && !current.platform_post_url && !bag.Platform_Post_ID && !bag.Platform_Media_ID
    && !current.scheduled_post_date && !current.studio_scheduled_at && !current.youtube_scheduled_publish_at
    && !current.publish_asset_url
    && current.auto_publish_enabled !== true
    && !bag.SM_Factory_Supabase_Approval_Receipt && !bag.Review_Decision_At;
  if (!preapproval) return false;
  const explicitApprovalTransition = reviewReady
    && Boolean(current.final_file_url && current.studio_preview_url)
    && patch.review_status === "Approved" && patch.output_status === "Approved for Publishing"
    && typeof patch.auto_publish_enabled === "boolean"
    && Number.isFinite(Date.parse(String(fields.Review_Decision_At || "")))
    && Number.isFinite(Date.parse(String(patch.scheduled_post_date || patch.studio_scheduled_at || patch.youtube_scheduled_publish_at || "")));
  return !explicitApprovalTransition;
}

export async function syncAirtableOutputRowToSupabase(env, record, options = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured" };
  if (!record?.id) return { skipped: true, reason: "missing_record" };

  if (options.create === true) {
    const { profileUuid, contentUuidByAirtableId } = await resolveOutputProfileForSupabaseSync(env, record);
    const row = mapAirtableOutputToSupabase(record, {
      profileUuid: profileUuid || null,
      contentUuidByAirtableId,
      fullRecord: false,
    });
    Object.assign(row, studioTypedSourcePackageColumns(record.fields || {}));
    row.updated_at = new Date().toISOString();
    await upsertChunk(env, "platform_outputs", [row]);
    await patchRenderHealColumns(env, record).catch((error) => {
      console.warn("render heal column copy failed", error);
    });
    return { ok: true, mode: "create" };
  }

  if (options.fullRecord === true && outputRecordHasDensifiedIdentity(record)) {
    const { profileUuid, contentUuidByAirtableId } = await resolveOutputProfileForSupabaseSync(env, record);
    let row = mapAirtableOutputToSupabase(record, {
      profileUuid,
      contentUuidByAirtableId,
      fullRecord: true,
    });
    row.updated_at = new Date().toISOString();
    await upsertChunk(env, "platform_outputs", [row]);
    await patchRenderHealColumns(env, record).catch((error) => {
      console.warn("render heal column copy failed", error);
    });
    return { ok: true, mode: "upsert" };
  }

  // Partial mutations (dispatch stamps, promote, caption backfill, and sparse
  // approve/schedule responses): PATCH only the columns present on the field
  // patch so densified identity and schedule/status stay intact.
  const { profileUuid, contentUuidByAirtableId } = await resolveOutputProfileForSupabaseSync(env, record);
  const { body } = buildPresentOutputColumnPatch(record, {
    profileUuid: profileUuid || null,
    contentUuidByAirtableId,
  });
  // Read the exact canonical state before accepting a publishing rearm.
  // Reject the whole conflicting patch, not just its status fields; otherwise
  // stale render identity and receipt fields could also be written back.
  if (body.publish_status === "Ready to Publish" || body.publish_retry_eligible === true) {
    const current = await supabaseRest(
      env,
      `platform_outputs?airtable_record_id=eq.${encodeURIComponent(record.id)}&select=render_status,output_status,review_status,production_approved_at,published_at,platform_post_url,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,final_file_url,studio_preview_url,publish_asset_url,auto_publish_enabled,remotion_job_id,error_messages&limit=2`,
    );
    if (!Array.isArray(current) || current.length !== 1) {
      throw new Error("Publish rearm canonical readback unavailable");
    }
    if (selectedPhotoPreapprovalPublishConflict(current[0], body, record.fields)) {
      console.warn("selected_photo_preapproval_publish_mutation_rejected", record.id);
      throw new Error("Selected-photo render requires finalization and review before publishing rearm");
    }
  }
  // A TikTok resend may be *only* explicit clears of prior draft receipts.
  // Do not skip those keys because packOutputListFields omits null/"".
  const presentBagKeys = Object.keys(record.fields || {}).filter((key) =>
    key && !key.startsWith("_") && !TYPED_OUTPUT_FIELD_KEYS.has(key) && !OUTPUT_EXCLUDE.has(key));
  if (presentBagKeys.length) {
    // Fail closed on a failed read instead of replacing the complete runner
    // projection bag with an empty object.
    const existing = await supabaseRest(
      env,
      `platform_outputs?airtable_record_id=eq.${encodeURIComponent(record.id)}&select=error_messages&limit=1`,
    );
    if (!Array.isArray(existing) || existing.length !== 1) {
      throw new Error("Platform Output bag readback failed; refusing partial merge");
    }
    body.error_messages = mergePresentOutputBagFields(existing[0].error_messages, record.fields);
  }
  if (!Object.keys(body).length) return { skipped: true, reason: "no_present_fields" };
  body.updated_at = new Date().toISOString();
  await supabaseRest(
    env,
    `platform_outputs?airtable_record_id=eq.${encodeURIComponent(record.id)}`,
    {
      method: "PATCH",
      body,
      headers: { Prefer: "return=minimal" },
    },
  );
  await patchRenderHealColumns(env, record).catch((error) => {
    console.warn("render heal column copy failed", error);
  });
  return { ok: true, mode: "patch" };
}

/**
 * Write-through one Content Item. Airtable stays write SoR.
 * Without a resolved profile uuid, patch columns that are present on the
 * Airtable record so a partial body cannot blank content_profile_id.
 */
export async function syncAirtableContentRowToSupabase(env, record, options = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured" };
  if (!record?.id) return { skipped: true, reason: "missing_record" };
  if (options.create === true) {
    const fields = record.fields || {};
    const profileAirtableId = firstLink(fields.Content_Profile);
    const profileUuid = profileAirtableId ? await resolveSupabaseProfileId(env, profileAirtableId) : null;
    const row = mapAirtableContentToSupabase(record, profileUuid || null, { fullRecord: false });
    // I4 Content Items carry an original Production_Request link. Its typed FK
    // is required for Factory and subsequent route/readback joins. The prior
    // create wrote only extras.Production_Request, silently orphaning parent
    // discovery despite successful output fanout (Museum Mile 2026-11-21).
    if (Object.prototype.hasOwnProperty.call(fields, "Production_Request")) {
      const ownerRecordId = firstLink(fields.Production_Request);
      row.production_request_id = ownerRecordId
        ? await resolveSupabaseLinkedId(env, "production_requests", ownerRecordId)
        : null;
      if (ownerRecordId && !row.production_request_id) {
        throw new Error("Supabase Content Item Production_Request owner cannot be resolved");
      }
    }
    await upsertChunk(env, "content_items", [row]);
    await mergeCreativeMasterExtras(env, [record]).catch((error) => {
      console.warn("creative master copy failed", error);
    });
    return { ok: true, mode: "create" };
  }
  const fields = record.fields || {};
  // Never upsert a sparse PATCH: mapAirtableContentToSupabase sets absent
  // typed title/status/parent to null. Partial writes must preserve all
  // unchanged columns and the original Idea/media JSON provenance.
  const patch = {};
  if ("Content_ID" in fields) patch.content_number = fields.Content_ID ?? null;
  if ("Content_Title" in fields) patch.content_title = fields.Content_Title || null;
  if ("Content_Status" in fields) patch.content_status = selectName(fields.Content_Status);
  if ("Primary_Location" in fields) patch.primary_location = fields.Primary_Location || null;
  if ("Voiceover_Status" in fields) patch.voiceover_status = selectName(fields.Voiceover_Status);
  if ("Thumbnail_URL" in fields) patch.thumbnail_url = fields.Thumbnail_URL || null;
  // Creation timestamps are immutable after INSERT. Do not copy a sparse
  // legacy Created_At field onto an existing content record.
  if ("Content_Profile" in fields) {
    const requestedProfile = firstLink(fields.Content_Profile);
    patch.content_profile_id = requestedProfile
      ? await resolveSupabaseProfileId(env, requestedProfile)
      : null;
    if (requestedProfile && !patch.content_profile_id) {
      throw new Error("Supabase Content Item profile cannot be resolved");
    }
  }
  if (Object.prototype.hasOwnProperty.call(fields, "Production_Request")) {
    const ownerRecordId = firstLink(fields.Production_Request);
    patch.production_request_id = ownerRecordId
      ? await resolveSupabaseLinkedId(env, "production_requests", ownerRecordId)
      : null;
    if (ownerRecordId && !patch.production_request_id) {
      throw new Error("Supabase Content Item Production_Request owner cannot be resolved");
    }
  }
  const hasBagPatch = Object.keys(fields).some(key =>
    key && !key.startsWith("_") && !TYPED_CONTENT_FIELD_KEYS.has(key));
  if (!Object.keys(patch).length && !hasBagPatch) {
    return { skipped: true, reason: "empty_patch" };
  }
  // Validate the original durable identity first, then apply only present
  // fields. An HTTP 204 on zero matching rows is NOT a successful handoff.
  const prior = await supabaseRest(env,
    `content_items?airtable_record_id=eq.${encodeURIComponent(record.id)}&select=id,extras&limit=2`);
  if (!Array.isArray(prior) || prior.length !== 1 || !prior[0]?.id) {
    throw new Error("Supabase Content Item identity missing or ambiguous");
  }
  if (hasBagPatch) {
    patch.extras = mergePresentContentBagFields(prior[0].extras, fields);
  }
  const committed = await supabaseRest(
    env,
    `content_items?airtable_record_id=eq.${encodeURIComponent(record.id)}&select=id`,
    {
      method: "PATCH",
      body: patch,
      headers: { Prefer: "return=representation" },
    },
  );
  if (!Array.isArray(committed) || committed.length !== 1 || committed[0]?.id !== prior[0].id) {
    throw new Error("Supabase Content Item sparse PATCH did not persist the original identity");
  }
  await mergeCreativeMasterExtras(env, [record]).catch((error) => {
    console.warn("creative master copy failed", error);
  });
  return { ok: true, mode: "patch" };
}

/**
 * Phase 6 first slice: mirror one Production Request after Airtable commits.
 * Only columns present on the Airtable body are sent, so a partial response
 * cannot blank title, notes, or the production job. Identity for an insert
 * is Production_Request_ID plus Request_Status. Anything thinner patches an
 * existing row, or skips when there is nothing safe to write.
 *
 * Master assets, plan/variant JSON, and Organization/Brand/Idea links must
 * densify here. Without them, Create VO timeline opens from the in-memory
 * create echo, then /item4 GET reads a hollow Supabase row (no Organization →
 * 403, empty master_assets → no photos) and Studio spins on "Still loading".
 */
function parseProductionRequestJsonField(raw, fallback) {
  if (raw == null || raw === "") return fallback;
  if (typeof raw === "string") {
    try { return JSON.parse(raw); } catch { return fallback; }
  }
  if (Array.isArray(fallback)) return Array.isArray(raw) ? raw : fallback;
  return isPlainObject(raw) ? raw : fallback;
}

function productionRequestPublishStatusPatch(fields) {
  const bag = {};
  if ("Organization" in fields) {
    const ids = profileLinkIds(fields.Organization);
    bag.Organization = ids;
  }
  if ("Brand" in fields) {
    const ids = profileLinkIds(fields.Brand);
    bag.Brand = ids;
  }
  if ("Idea_Candidate" in fields) {
    const ideaId = firstLink(fields.Idea_Candidate);
    bag.idea_candidate_airtable_id = ideaId;
    bag.Idea_Candidate = ideaId ? [ideaId] : [];
  }
  if ("Promoted_Content_Item" in fields) {
    const contentId = firstLink(fields.Promoted_Content_Item);
    bag.promoted_content_airtable_id = contentId;
    bag.Promoted_Content_Item = contentId ? [contentId] : [];
  }
  if ("Content_Profile" in fields) {
    const profileId = firstLink(fields.Content_Profile);
    bag.content_profile_airtable_id = profileId;
    bag.Content_Profile = profileId ? [profileId] : [];
  }
  if ("Studio_Master_Asset_Status" in fields) {
    bag.Studio_Master_Asset_Status = selectName(fields.Studio_Master_Asset_Status)
      || fields.Studio_Master_Asset_Status
      || null;
  }
  if ("Studio_Master_Asset_Count" in fields) {
    bag.Studio_Master_Asset_Count = fields.Studio_Master_Asset_Count ?? null;
  }
  if ("Studio_Master_Media_Assets" in fields) {
    bag.Studio_Master_Media_Assets = Array.isArray(fields.Studio_Master_Media_Assets)
      ? fields.Studio_Master_Media_Assets
      : [];
  }
  if ("Master_Content_Type" in fields) bag.Master_Content_Type = fields.Master_Content_Type || null;
  if ("Target_Platforms" in fields) {
    bag.Target_Platforms = Array.isArray(fields.Target_Platforms) ? fields.Target_Platforms : [];
  }
  for (const key of [
    "Background_Music_Mode", "Voiceover_Mode", "Voice_ID", "Voice_Name", "Script_Mode", "Requested_Script",
    "Video_Duration_Seconds", "Voiceover_Duration_Seconds", "Music_Start_Seconds",
    "Voiceover_Tail_Seconds", "Video_Clip_Count_Mode", "Video_Clip_Count_Exact",
  ]) {
    if (Object.prototype.hasOwnProperty.call(fields, key)) bag[key] = fields[key] ?? null;
  }
  if ("Selected_Music_Asset" in fields) {
    bag.Selected_Music_Asset = Array.isArray(fields.Selected_Music_Asset) ? fields.Selected_Music_Asset : [];
  }
  if ("Active" in fields) bag.Active = fields.Active !== false && fields.Active !== 0;
  if ("Created_At" in fields) bag.Created_At = fields.Created_At || null;
  if ("Updated_At" in fields) bag.Updated_At = fields.Updated_At || null;
  if ("Test_Run_ID" in fields) bag.Test_Run_ID = fields.Test_Run_ID || null;
  // Persist the Submitted recovery ledger in the authoritative Supabase bag.
  // These diagnostic writes never modify approval state or schedule/publish media.
  for (const key of ["Submitted_At", "Studio_Approval_Recovery_Error", "Studio_Approval_Recovery_Last_Attempt_At", "Studio_Production_Handoff_Receipt", "Studio_Direct_Upload_Acceptance"]) {
    if (Object.prototype.hasOwnProperty.call(fields, key)) bag[key] = fields[key] ?? null;
  }
  if ("Created_By" in fields) {
    const createdBy = firstLink(fields.Created_By);
    bag.Created_By = createdBy ? [createdBy] : [];
  }
  return bag;
}

function productionRequestWriteThroughRow(record) {
  const fields = record?.fields || {};
  const row = {};
  if ("Production_Request_ID" in fields && fields.Production_Request_ID != null) {
    row.production_request_id = String(fields.Production_Request_ID);
  }
  if ("Request_Status" in fields) {
    const rawStatus = selectName(fields.Request_Status) || "Draft";
    const allowedStatus = new Set(["Draft", "Ready", "Submitted", "Promoted", "Cancelled"]);
    row.request_status = allowedStatus.has(rawStatus) ? rawStatus : "Draft";
  }
  if ("Requested_Title" in fields) row.requested_title = fields.Requested_Title || null;
  if ("Production_Notes" in fields) row.production_notes = fields.Production_Notes || null;
  if ("Studio_Variant_Status" in fields) row.variant_status = selectName(fields.Studio_Variant_Status);
  if ("Studio_Output_Plan_Status" in fields) row.output_plan_status = selectName(fields.Studio_Output_Plan_Status);
  if ("Studio_Master_Asset_Status" in fields) {
    row.master_asset_status = selectName(fields.Studio_Master_Asset_Status)
      || String(fields.Studio_Master_Asset_Status || "").trim()
      || null;
  }
  if ("Studio_Master_Assets_JSON" in fields) {
    row.master_assets = parseProductionRequestJsonField(fields.Studio_Master_Assets_JSON, []);
  }
  if ("Studio_Output_Plan_JSON" in fields) {
    row.output_plan = parseProductionRequestJsonField(fields.Studio_Output_Plan_JSON, {});
  }
  if ("Studio_Variant_Manifest_JSON" in fields) {
    row.variant_manifest = parseProductionRequestJsonField(fields.Studio_Variant_Manifest_JSON, {});
  }
  if ("Studio_Production_Job_JSON" in fields) {
    let productionJob = {};
    const rawJob = fields.Studio_Production_Job_JSON;
    if (typeof rawJob === "string" && rawJob.trim()) {
      try { productionJob = JSON.parse(rawJob); } catch { productionJob = { raw: rawJob.slice(0, 2000) }; }
    } else if (isPlainObject(rawJob)) {
      productionJob = rawJob;
    }
    row.production_job = productionJob;
  }
  const bag = productionRequestPublishStatusPatch(fields);
  if (Object.keys(bag).length) row.publish_status_patch = bag;
  return row;
}

async function resolveSupabaseLinkedId(env, table, airtableId) {
  const id = String(airtableId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(id) || !studioSupabaseConfigured(env)) return null;
  const rows = await supabaseRest(
    env,
    `${table}?airtable_record_id=eq.${encodeURIComponent(id)}&select=id,airtable_record_id&limit=1`,
  ).catch(() => null);
  return Array.isArray(rows) && rows[0]?.id ? rows[0].id : null;
}

async function readProductionRequestPublishStatus(env, airtableId) {
  const rows = await supabaseRest(
    env,
    `production_requests?airtable_record_id=eq.${encodeURIComponent(airtableId)}&select=publish_status&limit=1`,
  ).catch(() => null);
  const bag = Array.isArray(rows) ? rows[0]?.publish_status : null;
  return isPlainObject(bag) ? bag : {};
}

/**
 * A generic Production settings save must not silently erase an approved
 * storyboard's exact script, scene order and media authority marker.
 * Only an explicit replacement carrying its own validated directive changes it.
 */
export function preserveApprovedStoryboardProductionNotes(previous, incoming) {
  const marker = "[story-first-production.1] ";
  const before = String(previous || "");
  const after = String(incoming ?? "");
  const directives = before.split(/\r?\n/).filter(line => line.startsWith(marker));
  if (!directives.length) return after;
  if (directives.length !== 1) throw new Error("Stored storyboard production directives conflict");
  let directive;
  try { directive = JSON.parse(directives[0].slice(marker.length)); }
  catch { throw new Error("Stored storyboard production directive is invalid"); }
  if (directive?.schema !== "story-first-production.1" || !Array.isArray(directive.scenes) ||
      !directive.scenes.length || directive.scenes.some(scene => !/^rec[A-Za-z0-9]{14}$/.test(String(scene?.asset_id || ""))))
    throw new Error("Stored storyboard production selection is invalid");
  if (after.includes(marker)) return after;
  return [after.trimEnd(), directives[0]].filter(Boolean).join("\n");
}

export async function syncAirtableProductionRequestRowToSupabase(env, record, options = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured" };
  if (!record?.id) return { skipped: true, reason: "missing_record" };
  const drafted = productionRequestWriteThroughRow(record);
  const bagPatch = drafted.publish_status_patch || null;
  delete drafted.publish_status_patch;
  const row = { ...drafted };
  if (options.create !== true && Object.hasOwn(row, "production_notes")) {
    // Phase6 Supabase is authoritative. Read the current directive before
    // accepting a replacement from a generic settings form. Fail closed if
    // the current row cannot be verified, rather than silently drop scenes.
    const previous = await supabaseRest(
      env,
      `production_requests?airtable_record_id=eq.${encodeURIComponent(record.id)}&select=production_notes&limit=1`,
    );
    if (!Array.isArray(previous)) throw new Error("Cannot verify original storyboard notes");
    if (previous.length) {
      row.production_notes = preserveApprovedStoryboardProductionNotes(
        previous[0].production_notes, row.production_notes,
      );
    }
  }
  if (options.create === true) {
    if (row.production_request_id == null) row.production_request_id = record.id;
    if (row.request_status == null) row.request_status = "Draft";
  }
  const fields = record?.fields || {};
  if ("Organization" in fields) {
    const orgId = await resolveSupabaseLinkedId(env, "organizations", firstLink(fields.Organization));
    if (orgId) row.organization_id = orgId;
  }
  if ("Brand" in fields) {
    const brandId = await resolveSupabaseLinkedId(env, "brands", firstLink(fields.Brand));
    if (brandId) row.brand_id = brandId;
  }
  let ideaAirtableId = null;
  if ("Idea_Candidate" in fields) {
    ideaAirtableId = firstLink(fields.Idea_Candidate);
    const ideaId = await resolveSupabaseLinkedId(env, "idea_candidates", ideaAirtableId);
    if (ideaId) row.idea_candidate_id = ideaId;
  }
  if ("Promoted_Content_Item" in fields) {
    const originalId = firstLink(fields.Promoted_Content_Item);
    row.promoted_content_item_id = originalId
      ? await resolveSupabaseLinkedId(env, "content_items", originalId)
      : null;
    if (originalId && !row.promoted_content_item_id)
      throw new Error("Production Request promoted Content Item is missing in authoritative Supabase");
  }
  if (bagPatch && Object.keys(bagPatch).length) {
    const existing = options.create === true
      ? {}
      : await readProductionRequestPublishStatus(env, record.id);
    row.publish_status = { ...existing, ...bagPatch };
  }
  if (!Object.keys(row).length) return { skipped: true, reason: "empty_patch" };
  const identity = row.production_request_id != null && row.request_status != null;
  if (options.create === true && !identity) return { ok: false, reason: "create_identity" };
  if (identity) {
    await upsertChunk(env, "production_requests", [{
      airtable_record_id: record.id,
      ...row,
    }]);
    // Airtable no longer writes the reciprocal Idea link under Phase 6 SoR.
    // Densify payload["Production Requests"] so draft lookups and auto-listen
    // stop minting duplicates every cron tick.
    if (options.create === true && ideaAirtableId) {
      await appendIdeaProductionRequestLink(env, ideaAirtableId, record.id).catch((error) => {
        console.warn("idea Production Requests link densify failed", record.id, error);
      });
    }
    return { ok: true, mode: "upsert" };
  }
  await supabaseRest(
    env,
    `production_requests?airtable_record_id=eq.${encodeURIComponent(record.id)}`,
    {
      method: "PATCH",
      body: row,
      headers: { Prefer: "return=minimal" },
    },
  );
  return { ok: true, mode: "patch" };
}

export async function studioSupabaseCommitPhase6First(env, tableId, records, options = {}) {
  if (!studioPhase6LegacyExportEnabled(env, tableId)) return { ok: false, reason: "disabled" };
  const kind = phase6TableKind(env, tableId);
  const rows = Array.isArray(records) ? records.filter((row) => row?.id && row?.fields) : [];
  if (!rows.length) return { ok: false, reason: "empty" };
  for (const record of rows) {
    const synced = kind === "request"
      ? await syncAirtableProductionRequestRowToSupabase(env, record, options)
      : kind === "media"
        ? await syncAirtableMediaAssetRowToSupabase(env, record, options)
        : await syncAirtableTransferQueueRowToSupabase(env, record, options);
    if (!synced?.ok) return { ok: false, reason: synced?.reason || "sync", id: record.id };
  }
  return { ok: true, kind, count: rows.length };
}

/**
 * Phase 6 media slice: mirror Media Asset metadata after Airtable commits.
 * Drive stays the file store. Only scalar metadata columns that are present
 * on the Airtable body are sent, and file bytes are never written. An insert
 * requires Asset Name because media_assets.asset_name is not null. A thinner
 * body patches an existing row.
 *
 * Library extras (rights, description, transfer id, added_at, profile,
 * classification, search) and studio CDN URLs densify into
 * media_assets.metadata so music + Asset Manager list reads can leave
 * Airtable without a DDL migration. google_drive_url still drops
 * media.chicagoshining.com values; the raw URL is kept under metadata.
 * Partial patches that omit library fields do not send metadata, so a
 * favorite-only PATCH cannot wipe densified keys.
 */
function mediaAssetWriteThroughRow(record) {
  const fields = record?.fields || {};
  const row = {};
  const text = (value) => {
    const trimmed = String(value || "").replace(/\u0000/g, "").trim();
    return trimmed || null;
  };
  if ("Asset Name" in fields) {
    const name = text(fields["Asset Name"]);
    if (name) row.asset_name = name;
  }
  if ("Media_Class" in fields) row.media_class = selectName(fields.Media_Class);
  if ("Asset_Role" in fields) row.asset_role = selectName(fields.Asset_Role);
  if ("Asset_Status" in fields) row.asset_status = selectName(fields.Asset_Status);
  if ("Active" in fields) row.active = Boolean(fields.Active);
  if ("Do_Not_Use" in fields) row.do_not_use = Boolean(fields.Do_Not_Use);
  if ("Studio_Favorite" in fields) row.studio_favorite = Boolean(fields.Studio_Favorite);
  if ("Google Drive File ID" in fields) {
    const driveId = text(fields["Google Drive File ID"]);
    if (driveId) row.google_drive_file_id = driveId;
  }
  if ("Google Drive URL" in fields) {
    const url = text(fields["Google Drive URL"]);
    if (url && !/^https:\/\/media\.chicagoshining\.com\//i.test(url)) row.google_drive_url = url;
  }
  if ("MIME_Type" in fields) {
    const mime = text(fields.MIME_Type);
    if (mime) row.mime_type = mime;
  }
  if ("File_Extension" in fields) {
    const extension = text(fields.File_Extension);
    if (extension) row.file_extension = extension;
  }
  if ("File_Size_Bytes" in fields && fields.File_Size_Bytes != null && fields.File_Size_Bytes !== "") {
    const size = Number(fields.File_Size_Bytes);
    if (Number.isFinite(size)) row.file_size_bytes = Math.trunc(size);
  }
  const meta = {};
  if ("Rights_Status" in fields) {
    meta.rights_status = selectName(fields.Rights_Status) || text(fields.Rights_Status);
  }
  if ("Asset_Description" in fields) {
    meta.asset_description = text(fields.Asset_Description);
  }
  if (isPlainObject(fields.Web_Photo)) meta.web_photo = stripNullBytesDeep(fields.Web_Photo);
  if ("Studio_Transfer_ID" in fields) {
    meta.studio_transfer_id = text(fields.Studio_Transfer_ID);
  }
  if ("Added_At" in fields) {
    meta.added_at = text(fields.Added_At) || fields.Added_At || null;
  }
  if ("Google Drive URL" in fields) {
    const rawUrl = text(fields["Google Drive URL"]);
    if (rawUrl) meta.google_drive_url = rawUrl;
  }
  if ("Content_Profile" in fields) {
    meta.content_profile_airtable_id = firstLink(fields.Content_Profile);
  }
  if ("Classification_Status" in fields) {
    meta.classification_status = selectName(fields.Classification_Status)
      || text(fields.Classification_Status);
  }
  if ("Drive_Access_Status" in fields) {
    meta.drive_access_status = selectName(fields.Drive_Access_Status)
      || text(fields.Drive_Access_Status);
  }
  if ("Raw_Source_Eligibility" in fields) {
    meta.raw_source_eligibility = selectName(fields.Raw_Source_Eligibility)
      || text(fields.Raw_Source_Eligibility);
  }
  if ("Exclusion_Reasons" in fields) {
    const raw = fields.Exclusion_Reasons;
    if (raw == null || raw === "") meta.exclusion_reasons = null;
    else if (Array.isArray(raw)) {
      meta.exclusion_reasons = raw.map((item) => selectName(item) || text(item)).filter(Boolean);
    } else meta.exclusion_reasons = [selectName(raw) || text(raw)].filter(Boolean);
  }
  if ("Manual_Classification_JSON" in fields) {
    const raw = fields.Manual_Classification_JSON;
    if (raw == null || raw === "") meta.manual_classification_json = null;
    else if (typeof raw === "string") meta.manual_classification_json = stripNullBytesDeep(raw);
    else if (isPlainObject(raw)) meta.manual_classification_json = stripNullBytesDeep(raw);
    else meta.manual_classification_json = stripNullBytesDeep(String(raw));
  }
  if ("Manual_Classification_Audit" in fields) {
    const raw = fields.Manual_Classification_Audit;
    if (raw == null || raw === "") meta.manual_classification_audit = null;
    else if (typeof raw === "string") meta.manual_classification_audit = stripNullBytesDeep(raw);
    else if (Array.isArray(raw)) meta.manual_classification_audit = stripNullBytesDeep(raw);
    else meta.manual_classification_audit = stripNullBytesDeep(String(raw));
  }
  if ("Search_Keywords" in fields) meta.search_keywords = text(fields.Search_Keywords);
  if ("AI_Tags" in fields) meta.ai_tags = text(fields.AI_Tags);
  if ("Location" in fields) meta.location = text(fields.Location);
  if ("Topic" in fields) meta.topic = text(fields.Topic);
  if ("Subtopic" in fields) meta.subtopic = text(fields.Subtopic);
  if ("Shot_Type" in fields) meta.shot_type = text(fields.Shot_Type);
  if ("Time_Of_Day" in fields) meta.time_of_day = text(fields.Time_Of_Day);
  if ("Weather" in fields) meta.weather = text(fields.Weather);
  if ("Visible_Subjects" in fields) meta.visible_subjects = text(fields.Visible_Subjects);
  if ("Duration_Seconds" in fields && fields.Duration_Seconds != null && fields.Duration_Seconds !== "") {
    const duration = Number(fields.Duration_Seconds);
    if (Number.isFinite(duration)) meta.duration_seconds = duration;
  }
  if ("Intake_Date" in fields) {
    meta.intake_date = text(fields.Intake_Date) || fields.Intake_Date || null;
  }
  if (Object.keys(meta).length) row.metadata = meta;
  return row;
}

/**
 * Full media upsert body for half-hour backfill. Sparse write-through patches
 * omit booleans; homogenizeUpsertRows would pad those as null and trip
 * Postgres 23502 on NOT NULL do_not_use / studio_favorite / active. Always
 * emit the same key set with schema-safe defaults.
 */
export function mediaAssetBackfillRow(record) {
  const body = mediaAssetWriteThroughRow(record);
  if (!body.asset_name) return null;
  const fields = record?.fields || {};
  const text = (value) => {
    const trimmed = String(value || "").replace(/\u0000/g, "").trim();
    return trimmed || null;
  };
  // Half-hour / oneshot backfill always stamps Asset Manager densify keys.
  // Airtable omits blank fields from `fields[]` responses; without explicit
  // nulls those keys stay absent and coverage metrics never move past the
  // newest classified slice.
  const meta = { ...(body.metadata || {}) };
  meta.content_profile_airtable_id = firstLink(fields.Content_Profile) || null;
  meta.classification_status = selectName(fields.Classification_Status)
    || text(fields.Classification_Status);
  if ("Manual_Classification_JSON" in fields) {
    const raw = fields.Manual_Classification_JSON;
    if (raw == null || raw === "") meta.manual_classification_json = null;
    else if (typeof raw === "string") meta.manual_classification_json = stripNullBytesDeep(raw);
    else if (isPlainObject(raw)) meta.manual_classification_json = stripNullBytesDeep(raw);
    else meta.manual_classification_json = stripNullBytesDeep(String(raw));
  } else {
    meta.manual_classification_json = null;
  }
  if ("Manual_Classification_Audit" in fields) {
    const raw = fields.Manual_Classification_Audit;
    if (raw == null || raw === "") meta.manual_classification_audit = null;
    else if (typeof raw === "string") meta.manual_classification_audit = stripNullBytesDeep(raw);
    else if (Array.isArray(raw)) meta.manual_classification_audit = stripNullBytesDeep(raw);
    else meta.manual_classification_audit = stripNullBytesDeep(String(raw));
  } else {
    meta.manual_classification_audit = null;
  }
  meta.search_keywords = text(fields.Search_Keywords);
  meta.ai_tags = text(fields.AI_Tags);
  meta.location = text(fields.Location);
  meta.topic = text(fields.Topic);
  meta.subtopic = text(fields.Subtopic);
  meta.shot_type = text(fields.Shot_Type);
  meta.time_of_day = text(fields.Time_Of_Day);
  meta.weather = text(fields.Weather);
  meta.visible_subjects = text(fields.Visible_Subjects);
  if (fields.Duration_Seconds != null && fields.Duration_Seconds !== "") {
    const duration = Number(fields.Duration_Seconds);
    meta.duration_seconds = Number.isFinite(duration) ? duration : null;
  } else {
    meta.duration_seconds = null;
  }
  meta.intake_date = text(fields.Intake_Date) || fields.Intake_Date || null;
  meta.drive_access_status = selectName(fields.Drive_Access_Status)
    || text(fields.Drive_Access_Status);
  meta.raw_source_eligibility = selectName(fields.Raw_Source_Eligibility)
    || text(fields.Raw_Source_Eligibility);
  if ("Exclusion_Reasons" in fields) {
    const raw = fields.Exclusion_Reasons;
    if (raw == null || raw === "") meta.exclusion_reasons = null;
    else if (Array.isArray(raw)) {
      meta.exclusion_reasons = raw.map((item) => selectName(item) || text(item)).filter(Boolean);
    } else meta.exclusion_reasons = [selectName(raw) || text(raw)].filter(Boolean);
  } else {
    meta.exclusion_reasons = null;
  }
  return {
    airtable_record_id: record.id,
    asset_name: body.asset_name,
    media_class: body.media_class ?? null,
    asset_role: body.asset_role ?? null,
    asset_status: body.asset_status ?? null,
    active: body.active ?? true,
    do_not_use: body.do_not_use ?? false,
    studio_favorite: body.studio_favorite ?? false,
    google_drive_file_id: body.google_drive_file_id ?? null,
    google_drive_url: body.google_drive_url ?? null,
    mime_type: body.mime_type ?? null,
    file_extension: body.file_extension ?? null,
    file_size_bytes: body.file_size_bytes ?? null,
    metadata: meta,
  };
}

async function mergeMediaAssetMetadata(env, recordId, patchMeta) {
  if (!patchMeta || typeof patchMeta !== "object" || !Object.keys(patchMeta).length) return null;
  const existing = await supabaseRest(
    env,
    `media_assets?airtable_record_id=eq.${encodeURIComponent(recordId)}&select=metadata&limit=1`,
  ).catch(() => []);
  const prior = isPlainObject(existing?.[0]?.metadata) ? existing[0].metadata : {};
  return { ...prior, ...patchMeta };
}

export async function syncAirtableMediaAssetRowToSupabase(env, record, options = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured" };
  if (!record?.id) return { skipped: true, reason: "missing_record" };
  const row = mediaAssetWriteThroughRow(record);
  if (options.create === true && !row.asset_name) {
    row.asset_name = `Untitled ${record.id}`;
    if (row.active == null) row.active = true;
    if (row.do_not_use == null) row.do_not_use = false;
    if (row.studio_favorite == null) row.studio_favorite = false;
  }
  if (!Object.keys(row).length) return { skipped: true, reason: "empty_patch" };
  if (options.create === true && !row.asset_name) return { ok: false, reason: "create_identity" };
  if (row.metadata) {
    row.metadata = await mergeMediaAssetMetadata(env, record.id, row.metadata) || row.metadata;
  }
  if (row.asset_name) {
    await upsertChunk(env, "media_assets", [{
      airtable_record_id: record.id,
      ...row,
    }]);
    return { ok: true, mode: "upsert" };
  }
  await supabaseRest(
    env,
    `media_assets?airtable_record_id=eq.${encodeURIComponent(record.id)}`,
    {
      method: "PATCH",
      body: row,
      headers: { Prefer: "return=minimal" },
    },
  );
  return { ok: true, mode: "patch" };
}

function transferQueueLinkId(value) {
  const item = Array.isArray(value) ? value[0] : value;
  if (item && typeof item === "object") {
    const id = String(item.id || "").trim();
    return id.startsWith("rec") ? id : null;
  }
  const text = String(item || "").trim();
  return text.startsWith("rec") ? text : null;
}

function transferQueueLinkIds(value) {
  const items = Array.isArray(value) ? value : (value == null || value === "" ? [] : [value]);
  const ids = [];
  for (const item of items) {
    const id = transferQueueLinkId(item);
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function chunkAirtableIds(ids, size = 40) {
  const out = [];
  for (let index = 0; index < ids.length; index += size) out.push(ids.slice(index, index + size));
  return out;
}

function transferQueueText(value) {
  const text = String(value || "").trim();
  return text || null;
}

/**
 * Phase 6 queue slice: mirror one Studio Media Transfer Queue row after
 * Airtable commits. Scalar status and a Drive file id only. Source URLs,
 * R2 keys, and file bytes are omitted. Linked media stays an Airtable id in
 * payload so a missing media_assets row cannot fail the foreign key.
 */
function transferQueueWriteThroughRow(record) {
  const fields = record?.fields || {};
  const row = {};
  if ("Transfer_Status" in fields) row.status = selectName(fields.Transfer_Status);
  if ("Error_Message" in fields) row.error_message = transferQueueText(fields.Error_Message);
  if ("Preview_Error" in fields) row.preview_error = transferQueueText(fields.Preview_Error);
  if ("Attempt_Count" in fields && fields.Attempt_Count != null && fields.Attempt_Count !== "") {
    const attempts = Number(fields.Attempt_Count);
    if (Number.isFinite(attempts)) row.attempt_count = Math.trunc(attempts);
  }
  if ("Last_Attempt_At" in fields) {
    const stamp = transferQueueText(fields.Last_Attempt_At);
    if (stamp) row.last_attempt_at = stamp;
  }
  const payload = {};
  const copy = (key, column, value) => {
    if (!(key in fields) || !value) return;
    payload[column] = value;
  };
  copy("Transfer_ID", "transfer_id", transferQueueText(fields.Transfer_ID));
  copy("Production_Request_Record_ID", "production_request_record_id", transferQueueText(fields.Production_Request_Record_ID));
  copy("Asset_Kind", "asset_kind", transferQueueText(fields.Asset_Kind));
  copy("Source_Asset_ID", "source_asset_id", transferQueueText(fields.Source_Asset_ID));
  copy("Source_Name", "source_name", transferQueueText(fields.Source_Name));
  // Only a Studio master-original transfer needs the private R2 source locator.
  // Generic library queue projections deliberately omit source URLs.
  if (transferQueueText(fields.Asset_Kind) === "Master Original") {
    copy("Source_R2_Key", "source_r2_key", transferQueueText(fields.Source_R2_Key));
    copy("Source_URL", "source_url", transferQueueText(fields.Source_URL));
  }
  copy("Source_MIME_Type", "source_mime_type", transferQueueText(fields.Source_MIME_Type));
  copy("Source_Extension", "source_extension", transferQueueText(fields.Source_Extension));
  copy("Source_Drive_File_ID", "source_drive_file_id", transferQueueText(fields.Source_Drive_File_ID));
  copy("Source_Media_Asset", "source_media_asset_id", transferQueueLinkId(fields.Source_Media_Asset));
  copy("Generated_Media_Asset", "generated_media_asset_id", transferQueueLinkId(fields.Generated_Media_Asset));
  copy("Aspect_Ratio", "aspect_ratio", transferQueueText(fields.Aspect_Ratio));
  copy("Target_Drive_Folder_ID", "target_drive_folder_id", transferQueueText(fields.Target_Drive_Folder_ID));
  copy("Target_File_Name", "target_file_name", transferQueueText(fields.Target_File_Name));
  copy("Variant_Style", "variant_style", transferQueueText(fields.Variant_Style));
  copy("Drive_File_ID", "drive_file_id", transferQueueText(fields.Drive_File_ID));
  copy("Drive_URL", "drive_url", transferQueueText(fields.Drive_URL));
  copy("Media_Asset_Record_ID", "media_asset_record_id", transferQueueText(fields.Media_Asset_Record_ID));
  copy("Preview_Status", "preview_status", transferQueueText(selectName(fields.Preview_Status) || fields.Preview_Status));
  copy("Preview_R2_Key", "preview_r2_key", transferQueueText(fields.Preview_R2_Key));
  copy("Preview_URL", "preview_url", transferQueueText(fields.Preview_URL));
  copy("Test_Run_ID", "test_run_id", transferQueueText(fields.Test_Run_ID));
  if ("Width" in fields && fields.Width != null && fields.Width !== "") {
    const width = Number(fields.Width);
    if (Number.isFinite(width)) payload.width = Math.trunc(width);
  }
  if ("Height" in fields && fields.Height != null && fields.Height !== "") {
    const height = Number(fields.Height);
    if (Number.isFinite(height)) payload.height = Math.trunc(height);
  }
  if ("Source_Size_Bytes" in fields && fields.Source_Size_Bytes != null && fields.Source_Size_Bytes !== "") {
    const size = Number(fields.Source_Size_Bytes);
    if (Number.isFinite(size)) payload.source_size_bytes = Math.trunc(size);
  }
  if ("Source_Order" in fields && fields.Source_Order != null && fields.Source_Order !== "") {
    const order = Number(fields.Source_Order);
    if (Number.isFinite(order)) payload.source_order = Math.trunc(order);
  }
  if ("Target_Production_Request_Outputs" in fields) {
    payload.target_production_request_output_ids = transferQueueLinkIds(fields.Target_Production_Request_Outputs);
  }
  if (Object.keys(payload).length) row.payload = payload;
  return row;
}

/**
 * Replace studio_media_transfer_targets for queue rows that include
 * Target_Production_Request_Outputs. Airtable ids stay in the queue payload.
 * production_request_outputs rows are inserted only as airtable_record_id
 * anchors so the join FK can resolve. This is not a Production Request
 * Output read cutover. A missing target field does not clear existing links.
 */
export async function syncTransferQueueTargetsToSupabase(env, records) {
  if (!studioSupabaseConfigured(env)) {
    return { skipped: true, reason: "supabase_not_configured", ok: true, linked: 0 };
  }
  const wanted = [];
  for (const record of records || []) {
    if (!record?.id || !record.fields || !("Target_Production_Request_Outputs" in record.fields)) continue;
    wanted.push({
      airtable_record_id: record.id,
      output_ids: transferQueueLinkIds(record.fields.Target_Production_Request_Outputs),
    });
  }
  if (!wanted.length) return { skipped: true, reason: "target_field_absent", ok: true, linked: 0 };

  const outputIds = [...new Set(wanted.flatMap((row) => row.output_ids))];
  for (const batch of chunkAirtableIds(outputIds)) {
    await upsertChunk(env, "production_request_outputs", batch.map((id) => ({ airtable_record_id: id })));
  }

  const queueUuid = new Map();
  for (const batch of chunkAirtableIds(wanted.map((row) => row.airtable_record_id))) {
    const rows = await supabaseRest(
      env,
      `studio_media_transfer_queue?airtable_record_id=in.(${batch.join(",")})&select=id,airtable_record_id`,
    );
    for (const row of rows || []) {
      if (row?.airtable_record_id && row?.id) queueUuid.set(row.airtable_record_id, row.id);
    }
  }
  const outputUuid = new Map();
  for (const batch of chunkAirtableIds(outputIds)) {
    const rows = await supabaseRest(
      env,
      `production_request_outputs?airtable_record_id=in.(${batch.join(",")})&select=id,airtable_record_id`,
    );
    for (const row of rows || []) {
      if (row?.airtable_record_id && row?.id) outputUuid.set(row.airtable_record_id, row.id);
    }
  }

  const inserts = [];
  const transferIds = [];
  let unresolved = 0;
  for (const row of wanted) {
    const transferId = queueUuid.get(row.airtable_record_id);
    if (!transferId) {
      unresolved += row.output_ids.length;
      continue;
    }
    transferIds.push(transferId);
    for (const outputId of row.output_ids) {
      const uuid = outputUuid.get(outputId);
      if (!uuid) {
        unresolved += 1;
        continue;
      }
      inserts.push({ transfer_id: transferId, production_request_output_id: uuid });
    }
  }
  for (const batch of chunkAirtableIds(transferIds)) {
    await supabaseRest(env, `studio_media_transfer_targets?transfer_id=in.(${batch.join(",")})`, {
      method: "DELETE",
      headers: { Prefer: "return=minimal" },
    });
  }
  for (let index = 0; index < inserts.length; index += 200) {
    await supabaseRest(
      env,
      "studio_media_transfer_targets?on_conflict=transfer_id,production_request_output_id",
      {
        method: "POST",
        body: inserts.slice(index, index + 200),
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      },
    );
  }
  return {
    ok: true,
    linked: inserts.length,
    unresolved,
    queue_rows: transferIds.length,
    output_anchors: outputIds.length,
  };
}

export async function syncAirtableTransferQueueRowToSupabase(env, record, options = {}) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured" };
  if (!record?.id) return { skipped: true, reason: "missing_record" };
  const row = transferQueueWriteThroughRow(record);
  if (!Object.keys(row).length && options.create === true) row.status = "Pending";
  if (!Object.keys(row).length) {
    return options.create === true
      ? { ok: false, reason: "create_identity" }
      : { skipped: true, reason: "empty_patch" };
  }
  // Partial Ready/claim patches must merge densified payload keys. A replace
  // drops Transfer_ID / Production_Request_Record_ID and Frames flip to Error.
  const governed = options.create !== true
    && (studioWriteSource(env) === "supabase" || studioPhase6WriteSource(env) === "supabase");
  let observed = null;
  if (governed) {
    const current = await supabaseRest(env,
      `studio_media_transfer_queue?airtable_record_id=eq.${encodeURIComponent(record.id)}&select=status,last_attempt_at,payload&limit=1`);
    if (!Array.isArray(current)) throw new Error("Transfer claim state unavailable");
    observed = current[0] || null;
  }
  const isVariant = row.payload?.asset_kind === "Platform Variant"
    || observed?.payload?.asset_kind === "Platform Variant";
  let writeMode = "upsert";
  if (governed && isVariant) {
    if (!observed || !isPlainObject(observed.payload)) {
      return {ok:false,reason:"canonical_variant_missing"};
    }
    if (observed.status === "Processing" || (observed.status === "Ready" && row.status && row.status !== "Ready")) {
      console.warn("smv1_worker_claim_preserved", {record_id:record.id,status:observed.status});
      return {ok:true,mode:"runner-claim-preserved"};
    }
    if (row.status === "Processing") return {ok:false,reason:"runner_claim_only"};
    const prior = observed.payload;
    if (isPlainObject(row.payload)) row.payload={...prior,...row.payload};
    const stamp = observed.last_attempt_at == null ? "is.null" : "eq."+encodeURIComponent(observed.last_attempt_at);
    const query = `studio_media_transfer_queue?airtable_record_id=eq.${encodeURIComponent(record.id)}&status=eq.${encodeURIComponent(observed.status)}&last_attempt_at=${stamp}&payload=eq.${encodeURIComponent(JSON.stringify(prior))}&select=airtable_record_id`;
    const changed = await supabaseRest(env,query,{method:"PATCH",body:row,headers:{Prefer:"return=representation"}});
    if (!Array.isArray(changed)) throw new Error("Transfer conditional write unverified");
    if (changed.length === 0) return {ok:true,mode:"runner-claim-raced"};
    if (changed.length !== 1 || changed[0]?.airtable_record_id !== record.id) throw new Error("Unexpected transfer write receipt");
    writeMode="conditional-patch";
  } else {
    if (isPlainObject(row.payload) && options.create !== true) {
      const existing = governed ? [observed] : await supabaseRest(
        env,
        `studio_media_transfer_queue?airtable_record_id=eq.${encodeURIComponent(record.id)}&select=payload&limit=1`,
      ).catch(() => []);
      const prior = isPlainObject(existing?.[0]?.payload) ? existing[0].payload : {};
      row.payload = {...prior,...row.payload};
    }
    await upsertChunk(env,"studio_media_transfer_queue",[{airtable_record_id:record.id,...row}]);
  }
  let targets = { skipped: true, reason: "target_field_absent", ok: true, linked: 0 };
  if (record.fields && "Target_Production_Request_Outputs" in record.fields) {
    try {
      targets = await syncTransferQueueTargetsToSupabase(env, [record]);
    } catch (error) {
      console.warn("studio_media_transfer_targets write-through failed", error);
      targets = { ok: false, error: error?.message || String(error), linked: 0 };
    }
  }
  return { ok: true, mode: writeMode, studio_media_transfer_targets: targets };
}

export function studioSideEffectOutboxMissing(error) {
  const text = String(error?.message || error || "");
  return /PGRST205|schema cache|does not exist|Could not find the table|404/.test(text);
}

/**
 * Best-effort side-effect outbox. Missing table is a skip until
 * docs/supabase-migration/phase5/003_side_effect_outbox.sql is applied.
 * Make does not consume this table in Phase 5.
 */
export async function enqueueStudioSideEffectOutbox(env, entry) {
  if (!studioSupabaseConfigured(env)) return { skipped: true, reason: "supabase_not_configured" };
  const row = {
    airtable_table: String(entry?.airtable_table || ""),
    airtable_record_id: String(entry?.airtable_record_id || ""),
    mutation: String(entry?.mutation || "PATCH"),
    payload: entry?.payload && typeof entry.payload === "object" && !Array.isArray(entry.payload) ? entry.payload : {},
    status: "pending",
  };
  if (!row.airtable_record_id || !row.airtable_table) return { skipped: true, reason: "missing_record" };
  try {
    await supabaseRest(env, "studio_side_effect_outbox", {
      method: "POST",
      body: [row],
      headers: { Prefer: "return=minimal" },
    });
    return { ok: true };
  } catch (error) {
    if (studioSideEffectOutboxMissing(error)) return { skipped: true, reason: "outbox_table_missing" };
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

// These content packages were deleted from Airtable. Supabase and the Pipeline
// R2 snapshot are read copies and do not drop a row just because Airtable did.
const DELETED_DUPLICATE_OUTPUT_IDS = [
  // Output 7894 deleted at user request; guard against a stale Supabase mirror row.
  "recAlU4bLFmWDBV4H",
  "recKihcIDRMvDub6c", "recXBDHnArAuMgUj1", "recLFFt4f8qff6BOX", "recgOAq8BEp2CKIdo", "recfluZUndAj5r1ba", "recfTLNJNxKnFVU7z",
  "recCK6MIgH5kx1KmE", "recVjxZ2wGT4ifTjf", "recfmUJxEawPLQBu8", "recQqRR2KSvQSJp4X", "reczThEQbfzBozo55", "recf8NpYdYRk2EQ6U",
  "recGZ604BJTbnnJkJ", "recLKy5NHNghaH8G0", "recaIvISU0njbjH0G", "recTi10DHWXL0KK4K", "recTfwH2D15rub7LG", "recsxyG5HgyKL9S6W",
  "rec38nhz4IGlokqgr", "recfgWqYNzwGvMjlm", "reco5BavmXllNDc5G", "recBU6dwAYmuxZpf7", "recKxDSxjcZKoyvEs", "rec6FWq1NW3aa9XpM",
  "recoKSLhTyIaPgymu", "recblcyAdbtlcWBBK", "rec4F5CmSiDOIp02Y", "recgaHRga6qY4cCRt", "rechZDpxCQDbP9KWC", "rec1Zd8rtNgz72Cxy",
  "recQjraGKDD6iNWAY", "rech2slvGcpkmJWUq", "recnPx7lXDhAcJTLT", "recMqtyHSq8MBY2rL", "recU35gRmvlaQGlya", "recv1NsDvvmJNXanC",
  "recYZNbabMilub5mF", "rec49sX2QgBdPqTNN", "rec3IPjG8LeSpJexp", "recXMcA1m4KrOmhfZ", "recj6zWOkdfRfDW4v", "recWmOYCFFbOHKcco",
  "recs511XeOM4AcOkX", "recNw5kxIJxyiGuTy", "rec9cJlKkRzDzkTZS", "recBdfzeRqVXdbIzN", "recbXWqwPEsbMXdjf", "recCtBWHqkywb7jWy",
  "rec3MR1yuUY6MkWcs", "recENnnUz0wdr2xN4", "recTfKL4GT8ZCfOgn", "rec5P4mpBfTM5vicf", "recLfQxAhgYcsmtRe", "reczAWhOErFDU8A5z",
  "recaQo4mJ1ZCsesDj", "rec10FJKKG2Zzz8iN", "recpD2wqojtWOPa2Y", "recffWZOkKQP91f0u", "recPBXJpmUUKjzqvO", "recqaN5dEzyQEno9m",
  "recHLNWWMarl0u2BE", "rec2mU4eSSypZAnsV", "recY3QsmnSYezBPxH", "recJiGlKcumTvm9uG", "recZrxFhdEuN8mgLU", "rec502RSbeQGBtBPI",
  "recGtFBjyF7yGXXrd", "recNrBf54dVemYfEj", "recMIH1XBqEPL3iTR", "recpblnf7VYM1OQ25", "recLyIydV9HkO9LYP", "rec7eL4u62wGjdI9k",
  "rec0TokEpExRcnvcA", "recLKQRVuITI13OPt", "recEeJ8CYGe0uBaOu", "recd07qHdkVpOxjYr", "recNGunJFbREuaoRJ", "reca4whOS5rVhd4t0",
  "rec0hhRd7jsYLVMFT", "recMc8Lh8odcvG1th", "recgRWUUaPJqBJz3M", "recEXQlONTKvLG438", "recn9bEbGoa3lGOla", "recWXNzsHRtqXcVfN",
  "recThBCU5DnHYH4EQ", "recygfR2IqOGCgo2F", "recUbntStNGvMLRwr", "recCjFAMbzLT03fN3", "recD5m6vVRAnfq6Wl", "recOvurro1uWO9PCC",
  "receeJ0E7i4O0JLcG", "recPiqhyUX4u2f8e5", "reci7aw84vQJNNWf2", "rec05PcImD9XwJuhf", "recttuDyMneLjJTHw", "recc7eTwCDsi2cb0q",
  "recegh4Skwh82IZ5Q", "recNyBF01kNzQT6YV", "rec7zBWrCK8TJ7a6G", "rec7fvzhK4azluKKA", "rec2d4w9Bs4qWHrqu", "reczJ977PPBdkTTyS",
  "rece24QtlCVAZucph", "recGJxsARwydzNHGL", "recJ7ybnGwLw4uWMM", "recXXAWpKYSOhXb8w", "recCIJa3NVr7DliZZ", "recpkedudmK2f7lJi",
  "rec7tJ2UVjzqHZ8sX", "recXaKSDuTNQHSvHF", "recbq1ucGXpEhaYMv", "rec7SkuTENxKdzLjk", "recj3y7TFMDYEOyV2", "recq6WwoFBaS703Jp",
  "rec9rL5BVO0N9IT01", "reccGeXy6qunpZ0dx", "recqVYNzvuDyy6eNr", "recoVRK2lK1VhNMFR", "recYElI6zGotwna6z", "rec5Z7ZRXmyn4O6h5",
  "recw7zSbvzvWpgN1V", "recsZ38sjjpxHERQt", "recSjRuhW3L0GTdd0", "recy2EtMwXcOD0AGU", "recc5318zoKnuVIDu", "rec8RbO6ptabFYGng",
  "recC3H5KZ9ipUfZJd", "recQr6mdfZmtRkUuh", "rec9d8Bj6Cg5arJ1q", "rec0IkdI7ZRmQIF7A", "rece7feNgP39EIqc0", "recFOfstRH88Vex8k",
  "recjvxhoTntTTsyBB", "rechn6oOS4x3dmuJb", "recsx6ceZVl4Oph7y", "recaZTyH4q3dMJQZL", "recIFVqMfnhwRC971", "recJLgxoyuLhGMNts",
  "recRIifAZDo73JHSJ", "recCkgdE7v0e3DGEY", "rec02cZa1vdtsjyac", "recP6EKAM5tQbmASO", "recCVJCM8yv7hvVfM", "recN0qsp86NggNTB9",
  "recvhGcUBQG04wXDS", "recIkLN9VXqvSeq2c", "recmHEqlRjCLHyjDr", "recloF1hrOMk5NwQF", "reczqwCAjkiwZ6Pa0", "recY4cB5qbhTEet2T",
  "rec7W2qFv50xntIZU", "recsBjIxp6zpEEhJh", "rec4IHcIxpJGOPmRn", "recAWsNvVig3LJRLf", "reco5xB3UyBhM3K9D", "rec1LwVaXRXRQsOdm",
  "recjUGopyS1BUipTz", "recO1zTACvJCOjpKd", "recyw7ptCodFdcINK", "recpOIDZX9zQ0C2CG", "recp1vLQA11vFqFBG", "recTcRaCLQUkBIEIM",
  "recHfsfK92u5oSiIt", "recE0EEclVF0H77pw", "recbOSlA7PdeRj4e4", "recx7sQCI6lNJBB6S", "recqI68i7D0x3iZ1o", "recEg4AriB8x9FRIO",
  "recoMgriu7rn2pHj7", "recex6i9WzOC13Wti", "rec9t91ZqbxJLxiCF", "recot50yrLl0VoETV", "recWA4cpIbqr2WSzE", "rec1UCKk1Huz788pn",
  "recHV33S4TvBOm8hD", "recbBvtb61NsmYGES", "recOUArffBQOaAfpt", "rec5azEFIRtCv0K8l", "rec4ulP5DfYM6K8MB", "recaFIU9BfcsYb1a3",
  "recb619ve9eyLpr9Y", "reco3wurWPUbKAETL", "recrA2FCy2OEJl5bT", "recG27kdXGFz6dS3f", "recr4MHDxWaoLtjgi", "recCEhemMEzksqhxW",
  "recBNzLsc7JIEoGYk", "recxwWwe5GzRDcf3G", "rec8HS8rOJ6JNFwdh", "recF7sQ6TaLLy5v9Q", "recZyw5WZAeJ9Zfjq", "recWsWcQBIV8C3r2a",
  // NYC Content 2094 Battery Park View Guide — Airtable-deleted In Production twins
  // that blocked Factory Approve all (6 ready · 6 sibling awaiting).
  "recUk2dHAy46NC1m1", "recvEyf19YgvnnYLK", "recMRltdcjj1EPYVP",
  "recUeWwgha0wxtAqJ", "rec2iCOn0znlnw7Au", "reccNV0YE7k3ntvmU",
  // Incomplete-content same-final fanout sweep 2026-11-15 (keep best parent).
  "rec19ZXmFVvs8SvaS", "recbJhaQOii1RADun", "reclMSwv9jkRbNJbO", "rec88eWtr9KrhYiy9", "recVWrkRKUi4a5MGI", "recz6ND15MMNHTC3e",
  "recqHZsfKV5OGj5GO", "recA9Bljjn261IQcF", "recQWqQ9qfNFy53CX", "recghonczRjCVueLr", "recu0iwmeotOlNRW7", "rec5jIIZHQGx9iSne",
  "recldENTzZuRFmvK5", "rechnIzH4Gu33vOtt", "recresQXTjGKHW21V", "recPp8M0dDnTlnPeO", "recx2IpCM8Ah77W3C", "reckaME5cTVdgUTzb",
  "recNO9gqg5V7ZvZYI", "rect5pnyVH0SMDYjF", "recOpChkkKld7Z8RZ", "recoIagiIMpAr6MGY", "recoBrc0bNh9YRTGQ", "reconKwIkVZ4BBU8a",
  "recquDk1lOPGKp6Oa", "recJRhtVJLfM1nKS2", "recGZRVlOgVq7hS7b", "rec9sWGAAHyNxZgvm", "recW43HmyFJq6Wedd", "rec78nhAkuuItSyxC",
  "recyvFkoLPw8BPYge", "recMDMjbcZFXJ6s9h", "recl77s62FK5UGl4d", "rec6tQLEzEXmbzEUZ", "recu0yzxApC4FvqKH", "recRbF6P9psmmRrDp",
  "recmGQ6pufeOFzVpH", "rec1m8FUEQJR3BbDa", "rec2LgaUq6mO8ZPTH", "recxPGOcHfeK3ZTr6", "recLm0zmzT94hxzyn", "recT2ceme6cIu0bVY",
  "rector7U1QbXSNYbZ", "recpnDQe2uuTQG3OD", "recyfosU0ZgWW4b69", "rechq6ESjYC0oenUK", "recjSlKSlR8MJDgzS", "recIx34f5RWQ9qMQi",
  "recA3xcUmMMY9YOkL", "rec6BfHuV4h0uFcwx", "recHd73DAb0OBDA4h", "recgVKRImnSvWkhiE", "recjEyNwGL9tgK6FL", "reciwFhoJlZejFPaq",
  "recAp4HmQabMHxfpg", "recRUTFpX3G6HBsPx", "recdmai5Ifp3In4qb", "recjEtzi3AvyKqmii", "recjXw74DO6oF83Iw", "recAPAnF24utiwO0E",
  "rec02VtH6WPdAKCpk", "recWKjBIVvt297zui", "recKQ00ijCO6Zk268", "reckqgAUl0MbKW32O", "recxwzl00OsC2MZgv", "recw7uPhfnUJhgT4J",
  "recUbuFtbeTbFhPDX", "recpScjldi4MTdI0l", "recVuoBTpzDoo6iHO", "recmEE2uBum9TKZu3", "recJj7ICIF7MEuqeX", "recN3YNs8JUupTYbY",
  "recVKfkcmalwRWJX1", "recSCXBOr3PVpfjAn", "recxETi5b1Qt9ptop", "recxxoWe8clTIlNAu", "reckR0W1xbY4AJipr", "recVkPlIh3fVi596r",
  "rec6cSx2NkJTWN4E9",
];
const DELETED_DUPLICATE_CONTENT_IDS = [
  "recWNbnAIsxpYNbkJ", "recM7FoAUXSUp5x8I", "recBjFgzASl88oxdS", "recyMKQJ8p53i1HOq", "recsgloGPGs0WWkNw",
  "recFXZY3CThReGs3q", "recRds0IM5AzMDcEh", "recSTJQC2MirB2j4h", "recjNXj1zlrbvUde4", "recHyP32DgUw2ADl0",
  "recxihGa49aULvnHG", "recMovkEWUeuKp0I8", "recIEmc6CVFC07rmy", "rec5KFrURWqPLA2Kr", "reczLbQK2U0fnOLJE",
  "recAY7qGbcXhmNMQG", "recqyV2N4f5llyO1h", "recQnXWApQeeY1IEy", "recHuqjToObxqKjlC", "reccQlAWWv7uMPTQT",
  "recbCRMWwXMlKEsum", "recTTReixJg9PG7qO", "rec9X2UOtiK9y0l2f", "rec0zN4MJ95HwFKM4", "recaUrPzLg8LNfal9",
  "recsdn9wUgcDzVvyc", "recFi1QQAP1TfE74W", "rec1XDW5Htm5R0glB", "recubBNz3jUYyHW5Z", "reclrB6fQVj9ComL9",
  "recL37ltFLwTKkYOD", "rec257Yyc9gPRM7fg"
];
const DELETED_DUPLICATE_REQUEST_IDS = [
  "recNCfAJB3dcNDIsz", "reczwn80zAwOsHUJ2", "recU74F9geoinOC16", "recQUS78jC1jNvlbv", "recnKInuP4CeV3VIh",
  "recugssggS2Zl4pwO", "reck4k0RS3PeXboFR", "recXyBDBS8SHurdi7", "rec5VJBUpT0MwWHLT", "recT5KhNgKWE2PwAW",
];
const DELETED_DUPLICATE_IDEA_IDS = [
  "rec3MEcGx2f57CMjf", "recPxlSeI2GTSqQKN", "rectCnhidhH8Cpgxy", "recrJBlA3riWLsU4p", "recZ4YHN22cxgfbjq",
  "recADH46vGkP4wmF0", "recUse7oQCD9RZ5Vf", "recEnznMatnL5Ucot", "recKNaLQpFwMeDjsk", "recG1wQIPE9hJDevc",
];
const DELETED_DUPLICATE_PROFILE_IDS = [
  "recF7UAn0LkMZZrWZ",
  "recpNlNn6U6eq0M9r",
  // NYC — DUMBO Pebble Beach Sunset (content 2051) orphan mirror rows 10236/10238/10240.
  "recgtK8Z7eNADNtVy",
  // Chicago — Content 1861/1862/1864 fanout orphans purged 2026-11-15.
  "recT2rbKX3MF7cVFU",
];
// Ghost Platform Outputs that no longer exist in Airtable. Strip/purge by Output_ID
// when the Airtable record id is unknown (Supabase MCP unavailable).
const DELETED_DUPLICATE_OUTPUT_NUMBERS = [
  10236, 10238, 10240,
  // Content 2094 Battery Park View Guide mirror ghosts (10409/11/13/17/19/21).
  10409, 10411, 10413, 10417, 10419, 10421,
  // Content 1861 IG Story fanout orphans (keep approved 9398).
  9406, 9412, 9414, 9417, 9418, 9420, 9423, 9424, 9425, 9426,
  // Content 1864 IG Reel/Story fanout orphans (keep approved 9404/9411).
  9405, 9407, 9413, 9415, 9416, 9419, 9421,
  // Content 1862 IG Reel fanout orphans (keep approved 9399 + scheduled siblings).
  9428, 9429, 9430, 9431, 9432, 9433, 9434, 9435, 9436, 9442, 9443, 9444, 9445, 9448, 9449, 9450,
  9454, 9455, 9456, 9457, 9461, 9465, 9472, 9473, 9474, 9475, 9476, 9477, 9478, 9479, 9480, 9481,
  9482, 9483, 9484, 9485, 9486, 9487, 9488, 9489, 9490, 9491, 9492, 9493, 9494, 9495, 9496, 9497,
  9498, 9499, 9500, 9501, 9502, 9503, 9504, 9505, 9506, 9507, 9508, 9509, 9510, 9511, 9512, 9513,
  9514, 9515, 9516, 9517, 9518, 9519, 9520, 9521, 9522, 9523, 9524, 9525, 9526, 9527, 9528, 9529,
  9530, 9531, 9532, 9533, 9534, 9535, 9536, 9537, 9538, 9539, 9540, 9541, 9542, 9543, 9544, 9545,
  9546, 9547, 9548, 9549, 9550, 9551, 9552, 9553, 9554, 9555, 9556, 9557, 9558, 9559, 9560, 9561,
  9562, 9563, 9564, 9565, 9566, 9567, 9568, 9569, 9570, 9571, 9572, 9573, 9574, 9575, 9576, 9577,
  9578, 9579, 9580, 9581, 9582, 9583, 9584, 9585, 9586, 9587, 9588, 9589, 9590, 9591, 9592, 9599,
  // Incomplete-content same-final duplicates purged 2026-11-15 (40 contents / 79 outputs).
  4943, 4945, 5029, 5044, 5046, 5093, 5096, 5098, 5145, 5467, 5469, 5495, 5497, 5499, 5561, 5576,
  5746, 5749, 5807, 5809, 5811, 5813, 5828, 5830, 5857, 5924, 5926, 5935, 5939, 5941, 5951, 5955,
  5976, 6027, 6030, 6032, 6466, 6546, 6548, 6550, 6833, 7096, 7907, 8071, 8072, 8597, 9446, 9598,
  9608, 9630, 9710, 10080, 10082, 10084, 10190, 10192, 10195, 10197, 10199, 10316, 10360, 10361, 10363, 10365,
  10369, 10370, 10371, 10449, 10452, 10453, 10454, 10513, 10515, 10519, 10527, 10528, 10530, 10531, 10537,
];
const deletedDuplicateOutputIdSet = new Set(DELETED_DUPLICATE_OUTPUT_IDS);
const deletedDuplicateContentIdSet = new Set(DELETED_DUPLICATE_CONTENT_IDS);
const deletedDuplicateOutputNumberSet = new Set(
  DELETED_DUPLICATE_OUTPUT_NUMBERS.map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0),
);

function firstLinkedId(value) {
  return Array.isArray(value) && value.length ? String(value[0] || "") : "";
}

function recordOutputNumber(row) {
  const raw = row?.output_number ?? row?.output_id ?? row?.fields?.Output_ID ?? null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function recordContentId(row) {
  return String(
    row?.content_item_id
    || row?.content_item_airtable_id
    || firstLinkedId(row?.content_item_links)
    || firstLinkedId(row?.fields?.Content_Item)
    || "",
  );
}

function recordPlatform(row) {
  return String(row?.platform || row?.fields?.Platform || "").trim().toLowerCase();
}

function recordStudioTypeKey(row) {
  const raw = String(
    row?.studio_output_type
    || row?.platform_output_type
    || row?.fields?.Studio_Output_Type
    || row?.fields?.Platform_Output_Type
    || "",
  ).trim().toLowerCase();
  // TikTok "Video Draft" ghosts against a live "Video" sibling share one slot.
  if (raw === "video draft") return "video";
  return raw;
}

function recordHasDeliverable(row) {
  const fields = row?.fields || {};
  return Boolean(
    row?.final_file_url
    || row?.studio_preview_url
    || row?.publish_asset_url
    || fields.Final_File_URL
    || fields.Studio_Preview_URL
    || fields.Publish_Asset_URL,
  );
}

function recordOutputStatus(row) {
  return String(row?.output_status || row?.fields?.Output_Status || "").trim().toLowerCase();
}

function siblingOutputRank(row) {
  let score = 0;
  const status = recordOutputStatus(row);
  if (status === "published" || status === "scheduled" || status === "approved") score += 120;
  else if (status === "ready for review") score += 100;
  else if (status === "preparing assets" || status === "draft") score -= 10;
  if (recordHasDeliverable(row)) score += 50;
  const render = String(row?.render_status || row?.fields?.Render_Status || "").trim().toLowerCase();
  if (render === "rendered" || render === "complete" || render === "completed") score += 20;
  // Tiny tie-break so ranking is stable; never enough alone to collapse two ready rows.
  score += recordOutputNumber(row) / 1e9;
  return score;
}

/** Drop clearly weaker same-content/platform/type siblings (ghost Preparing vs Ready). */
export function collapseSupersededSiblingOutputs(records) {
  if (!Array.isArray(records) || records.length < 2) return records;
  const groups = new Map();
  records.forEach((row, index) => {
    const content = recordContentId(row);
    const platform = recordPlatform(row);
    const type = recordStudioTypeKey(row);
    if (!content || !platform || !type) return;
    const key = `${content}|${platform}|${type}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ row, index });
  });
  const drop = new Set();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    let best = members[0];
    let bestRank = siblingOutputRank(best.row);
    for (const member of members.slice(1)) {
      const rank = siblingOutputRank(member.row);
      if (rank > bestRank) {
        best = member;
        bestRank = rank;
      }
    }
    for (const member of members) {
      if (member.index === best.index) continue;
      // Require a decisive gap so two Ready siblings of the same type stay.
      if (bestRank >= siblingOutputRank(member.row) + 40) drop.add(member.index);
    }
  }
  if (!drop.size) return records;
  return records.filter((_, index) => !drop.has(index));
}

// Explicit historical deletion authority only. Never infer retirement from
// a sibling rank, status, title, missing receipt, or current publishing error.
export function deletedOutputAuthority(row) {
  if (deletedDuplicateOutputIdSet.has(String(row?.id || ""))) return "deleted_output_record_id";
  const outputNumber = recordOutputNumber(row);
  if (outputNumber && deletedDuplicateOutputNumberSet.has(outputNumber)) return "deleted_output_number";
  const contentId = recordContentId(row);
  if (deletedDuplicateContentIdSet.has(contentId)) return "deleted_parent_record_id";
  return null;
}

export function stripDeletedDuplicateOutputRecords(records) {
  if (!Array.isArray(records) || !records.length) return records;
  const filtered = records.filter((row) => !deletedOutputAuthority(row));
  const next = collapseSupersededSiblingOutputs(filtered);
  return next.length === records.length ? records : next;
}

async function deleteSupabaseByAirtableIds(env, table, ids) {
  const unique = [...new Set((ids || []).filter((id) => /^rec[A-Za-z0-9]{14}$/.test(String(id || ""))))];
  let deleted = 0;
  for (let index = 0; index < unique.length; index += 30) {
    const batch = unique.slice(index, index + 30);
    const rows = await supabaseRest(env, `${table}?airtable_record_id=in.(${batch.join(",")})`, {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    });
    deleted += Array.isArray(rows) ? rows.length : 0;
  }
  return deleted;
}

async function deleteSupabaseByOutputNumbers(env, numbers) {
  const unique = [...new Set(
    (numbers || []).map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0),
  )];
  if (!unique.length) return 0;
  const rows = await supabaseRest(env, `platform_outputs?output_number=in.(${unique.join(",")})`, {
    method: "DELETE",
    headers: { Prefer: "return=representation" },
  });
  return Array.isArray(rows) ? rows.length : 0;
}

async function stripDeletedDuplicateSnapshots(env) {
  if (!env?.STUDIO_MEDIA?.get || !env?.STUDIO_MEDIA?.put) return 0;
  let touched = 0;
  for (const profileId of DELETED_DUPLICATE_PROFILE_IDS) {
    for (const suffix of ["250-full", "250-review"]) {
      const snapshotKey = `studio/state/pipeline-list-${profileId}-${suffix}.json`;
      try {
        const object = await env.STUDIO_MEDIA.get(snapshotKey);
        if (!object) continue;
        const body = await object.json();
        const records = body?.payload?.records;
        if (!Array.isArray(records)) continue;
        const next = stripDeletedDuplicateOutputRecords(records);
        if (next === records) continue;
        body.payload = { ...body.payload, records: next };
        body.at = Date.now();
        await env.STUDIO_MEDIA.put(snapshotKey, JSON.stringify(body), {
          httpMetadata: { contentType: "application/json" },
        });
        touched += 1;
      } catch (error) {
        console.warn("purge duplicate snapshot strip failed", snapshotKey, error);
      }
    }
  }
  return touched;
}

/**
 * Lightweight orphan cleanup: delete known ghost Output_IDs and strip R2 snapshots.
 * Safe to call from Pipeline reads. Do NOT call purgeDeletedDuplicatePackages from cron.
 */
export async function purgeOrphanDuplicateOutputNumbers(env) {
  const result = { outputs: 0, snapshots: 0 };
  if (studioSupabaseConfigured(env)) {
    try {
      result.outputs = await deleteSupabaseByOutputNumbers(env, DELETED_DUPLICATE_OUTPUT_NUMBERS);
    } catch (error) {
      result.outputs_error = String(error?.message || error).slice(0, 180);
    }
  } else {
    result.skipped = "supabase_not_configured";
  }
  try {
    result.snapshots = await stripDeletedDuplicateSnapshots(env);
  } catch (error) {
    result.snapshots_error = String(error?.message || error).slice(0, 180);
  }
  return result;
}

// Do not call this from the 5-minute cron. production_request_outputs.platform_output_id
// has no index, so each DELETE scans that table until Postgres cancels it (57014)
// and the pool fills (PGRST003). The Pipeline list filter already drops these ids.
export async function purgeDeletedDuplicatePackages(env) {
  const result = { outputs: 0, requests: 0, ideas: 0, content: 0, snapshots: 0, orphan_output_numbers: 0 };
  if (studioSupabaseConfigured(env)) {
    result.outputs = await deleteSupabaseByAirtableIds(env, "platform_outputs", DELETED_DUPLICATE_OUTPUT_IDS);
    try {
      result.orphan_output_numbers = await deleteSupabaseByOutputNumbers(env, DELETED_DUPLICATE_OUTPUT_NUMBERS);
    } catch (error) {
      result.orphan_output_numbers_error = String(error?.message || error).slice(0, 180);
    }
    for (const [key, table, ids] of [
      ["requests", "production_requests", DELETED_DUPLICATE_REQUEST_IDS],
      ["ideas", "idea_candidates", DELETED_DUPLICATE_IDEA_IDS],
      ["content", "content_items", DELETED_DUPLICATE_CONTENT_IDS],
    ]) {
      try {
        result[key] = await deleteSupabaseByAirtableIds(env, table, ids);
      } catch (error) {
        result[`${key}_error`] = String(error?.message || error).slice(0, 180);
      }
    }
  } else {
    result.skipped = "supabase_not_configured";
  }
  result.snapshots = await stripDeletedDuplicateSnapshots(env);
  return result;
}

export const PIPELINE_SETTINGS_TABLE_ID = "tblpHPWeEkyJaF7ql";
export const ENGAGEMENT_SETTINGS_TABLE_ID = "tblY1wDxmrf5khAYy";
export const CAROUSEL_SLIDES_TABLE_ID = "tblcnQDBvUngpjDED";
export const IDEA_CANDIDATES_TABLE_ID = "tblTQapddqD47GOIG";
export const PLATFORM_OUTPUTS_TABLE_ID = "tblrlPeboBthkplH0";
export const CONTENT_ITEMS_TABLE_ID = "tblwzN9AXWvmKVKPs";
export const CONTENT_PROFILES_TABLE_ID = "tblNYg2QB0BmmVACy";
export const MAKE_ADMIN_QUEUE_TABLE_ID = "tbltuSt9UibYzxpah";
export const REPAIR_LEASE_NOTE_PREFIX = "REPAIR_LEASE_V1";

function sideTableKind(env, tableId) {
  const table = String(tableId || "");
  const idea = String(env?.AIRTABLE_IDEA_TABLE_ID || IDEA_CANDIDATES_TABLE_ID);
  const outputs = String(env?.AIRTABLE_OUTPUT_TABLE_ID || PLATFORM_OUTPUTS_TABLE_ID);
  const content = String(env?.AIRTABLE_CONTENT_TABLE_ID || CONTENT_ITEMS_TABLE_ID);
  const profiles = String(env?.AIRTABLE_PROFILE_TABLE_ID || CONTENT_PROFILES_TABLE_ID);
  if (
    table === outputs
    || table === PLATFORM_OUTPUTS_TABLE_ID
    || table === "Platform Outputs"
  ) return "output";
  if (
    table === content
    || table === CONTENT_ITEMS_TABLE_ID
    || table === "Content Items"
  ) return "content";
  if (table === idea || table === IDEA_CANDIDATES_TABLE_ID || table === "Idea Candidates") {
    return "idea";
  }
  if (table === "tblpCKSqcTpDtyst3" || table === "Idea Batches") return "idea_batch";
  if (table === profiles || table === CONTENT_PROFILES_TABLE_ID || table === "Content Profiles") {
    return "profile";
  }
  if (table === PIPELINE_SETTINGS_TABLE_ID || table === "Pipeline Settings") return "pipeline_settings";
  if (table === ENGAGEMENT_SETTINGS_TABLE_ID || table === "Engagement Settings") {
    return "engagement_settings";
  }
  if (table === CAROUSEL_SLIDES_TABLE_ID || table === "Carousel Slides") return "slides";
  if (table === "tbl5sq9xBrF6bgPph") return "native_gallery_jobs";
  if ([
    "tblHX3UdoNszkoquG", "tblUkZB6SMtf9Ib6I", "tbl7wPOAE26o2coMU",
    "tblalFXUJyYg5PBrz", "tbl8tuxw838DQiGKo", "tblbnKA0Cb2Mnlg5r",
  ].includes(table)) return "review_ledger";
  if (table === PHASE6_TRANSFER_QUEUE_TABLE_ID || table === "Studio Media Transfer Queue") return "queue";
  if (table === "Exception Recovery Messages") return "exception_messages";
  if (table === "Quality Agent Recovery Ledger") return "recovery_ledger";
  if (table === MAKE_ADMIN_QUEUE_TABLE_ID || table === "Make Admin Queue") return "make_admin_queue";
  if (table === "Production Request Outputs") return "pro_output";
  if (phase6TableKind(env, table) === "request") return "request";
  if (phase6TableKind(env, table) === "media") return "media";
  return "";
}

const MAKE_ADMIN_QUEUE_SELECT = [
  "airtable_record_id",
  "command_id",
  "action",
  "scenario_id",
  "scenario_name",
  "status",
  "correlation_id",
  "notes",
  "request_json",
  "result_json",
  "error_message",
  "write_approved",
  "activation_approved",
  "requested_by",
  "requested_at",
  "started_at",
  "completed_at",
  "fields",
].join(",");

function shapeMakeAdminQueueRow(row) {
  if (!row?.airtable_record_id) return null;
  const fields = isPlainObject(row.fields) ? { ...row.fields } : {};
  if (row.command_id != null) fields.Command_ID = row.command_id;
  if (row.action != null) fields.Action = row.action;
  if (row.scenario_id != null) fields.Scenario_ID = row.scenario_id;
  if (row.scenario_name != null) fields.Scenario_Name = row.scenario_name;
  if (row.status != null) fields.Status = row.status;
  if (row.correlation_id != null) fields.Correlation_ID = row.correlation_id;
  if (row.notes != null) fields.Notes = row.notes;
  if (row.request_json != null) {
    fields.Request_JSON = typeof row.request_json === "string"
      ? row.request_json
      : JSON.stringify(row.request_json);
  }
  if (row.result_json != null) {
    fields.Result_JSON = typeof row.result_json === "string"
      ? row.result_json
      : JSON.stringify(row.result_json);
  }
  if (row.error_message != null) fields.Error_Message = row.error_message;
  if (row.write_approved != null) fields.Write_Approved = row.write_approved;
  if (row.activation_approved != null) fields.Activation_Approved = row.activation_approved;
  if (row.requested_by != null) fields.Requested_By = row.requested_by;
  if (row.requested_at != null) fields.Requested_At = row.requested_at;
  if (row.started_at != null) fields.Started_At = row.started_at;
  if (row.completed_at != null) fields.Completed_At = row.completed_at;
  return { id: row.airtable_record_id, fields };
}

function parseJsonField(value) {
  if (value == null || value === "") return null;
  if (typeof value === "object") return value;
  try { return JSON.parse(String(value)); } catch { return { raw: String(value) }; }
}

function makeAdminQueueBodyFromFields(id, fields = {}) {
  return {
    airtable_record_id: id,
    command_id: String(fields.Command_ID || "").trim() || null,
    action: String(fields.Action || "").trim() || null,
    scenario_id: Number.isFinite(Number(fields.Scenario_ID)) ? Number(fields.Scenario_ID) : null,
    scenario_name: String(fields.Scenario_Name || "").trim() || null,
    status: String(fields.Status || "").trim() || null,
    correlation_id: String(fields.Correlation_ID || "").trim() || null,
    notes: String(fields.Notes || ""),
    request_json: parseJsonField(fields.Request_JSON),
    result_json: parseJsonField(fields.Result_JSON),
    error_message: String(fields.Error_Message || ""),
    write_approved: fields.Write_Approved === true,
    activation_approved: fields.Activation_Approved === true,
    requested_by: String(fields.Requested_By || "").trim() || null,
    requested_at: fields.Requested_At || null,
    started_at: fields.Started_At || null,
    completed_at: fields.Completed_At || null,
    fields,
    updated_at: new Date().toISOString(),
  };
}

function makeAdminQueueListFilter(formula) {
  const cleaned = compactFormula(formula);
  // Pending drain (STUDIO_MAKE_ADMIN_PENDING_FORMULA).
  if (cleaned === '{Status}="Pending"' || cleaned === "{Status}='Pending'") {
    return "status=eq.Pending";
  }
  // Blueprint hardening probe: Scenario + Action + Processing (no lease note).
  const blueprint = cleaned.match(
    /^AND\(\{Scenario_ID\}=(\d+),\{Action\}=(["'])([^"']*)\2,\{Status\}=(["'])Processing\4\)$/,
  );
  if (blueprint) {
    return `scenario_id=eq.${blueprint[1]}&action=eq.${encodeURIComponent(blueprint[3])}&status=eq.Processing`;
  }
  // P3 single-parent queue: UPDATE_BLUEPRINT still open (Pending/Queued/Processing).
  const updateOpen = cleaned.match(
    /^AND\(\{Scenario_ID\}=(\d+),\{Action\}=(["'])UPDATE_BLUEPRINT\2,\{Correlation_ID\}=(["'])([^"']*)\3,OR\(\{Status\}=(["'])Pending\5,\{Status\}=(["'])Queued\6,\{Status\}=(["'])Processing\7\)\)$/,
  );
  if (updateOpen) {
    return `scenario_id=eq.${updateOpen[1]}&action=eq.UPDATE_BLUEPRINT`
      + `&correlation_id=eq.${encodeURIComponent(updateOpen[4])}`
      + `&status=in.(Pending,Queued,Processing)`;
  }
  // Latest successful GET_BLUEPRINT with a Result_JSON payload.
  const blueprintDone = cleaned.match(
    /^AND\(\{Scenario_ID\}=(\d+),\{Action\}=(["'])GET_BLUEPRINT\2,\{Status\}=(["'])Succeeded\3,\{Result_JSON\}!=BLANK\(\)\)$/,
  );
  if (blueprintDone) {
    return `scenario_id=eq.${blueprintDone[1]}&action=eq.GET_BLUEPRINT&status=eq.Succeeded&result_json=not.is.null`;
  }
  if (!cleaned.includes('{Status}="Processing"') && !cleaned.includes("{Status}='Processing'")) {
    return null;
  }
  if (!cleaned.includes(`FIND("${REPAIR_LEASE_NOTE_PREFIX}"`)
    && !cleaned.includes(`FIND('${REPAIR_LEASE_NOTE_PREFIX}'`)) {
    return null;
  }
  const parts = ["status=eq.Processing", `notes.ilike.*${encodeURIComponent(REPAIR_LEASE_NOTE_PREFIX)}*`];
  const scenario = cleaned.match(/\{Scenario_ID\}=(\d+)/);
  if (scenario) parts.push(`scenario_id=eq.${scenario[1]}`);
  const correlation = cleaned.match(/\{Correlation_ID\}=(["'])([^"']*)\1/);
  if (correlation) parts.push(`correlation_id=eq.${encodeURIComponent(correlation[2])}`);
  const marker = cleaned.match(/FIND\((["'])([^"']+)\1,\{Notes\}/);
  if (marker && marker[2] !== REPAIR_LEASE_NOTE_PREFIX) {
    parts.push(`notes.ilike.*${encodeURIComponent(marker[2])}*`);
  }
  return parts.join("&");
}

async function readMakeAdminQueueRow(env, id) {
  const rows = await supabaseRest(
    env,
    `make_admin_queue?airtable_record_id=eq.${encodeURIComponent(id)}&select=${MAKE_ADMIN_QUEUE_SELECT}&limit=1`,
  ).catch(() => null);
  const row = Array.isArray(rows) ? rows[0] : null;
  return row ? shapeMakeAdminQueueRow(row) : null;
}

export async function listSupabaseMakeAdminQueue(env, formula, { limit = 50 } = {}) {
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase") return null;
  const filter = makeAdminQueueListFilter(formula);
  if (!filter) return null;
  const cap = Math.max(1, Math.min(100, Number(limit) || 50));
  // Successful GET_BLUEPRINT lookups want newest Completed_At first.
  const order = filter.includes("status=eq.Succeeded")
    ? "completed_at.desc.nullslast"
    : "requested_at.desc.nullslast";
  const rows = await supabaseRest(
    env,
    `make_admin_queue?${filter}&select=${MAKE_ADMIN_QUEUE_SELECT}`
      + `&order=${order}&limit=${cap}`,  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.map(shapeMakeAdminQueueRow).filter(Boolean);
}

async function commitMakeAdminQueueRecords(env, records, { insert = false } = {}) {
  const saved = [];
  for (const record of records) {
    const id = String(record?.id || mintAirtableRecordId());
    const existing = insert ? null : await readMakeAdminQueueRow(env, id);
    const mergedFields = { ...(existing?.fields || {}), ...(record.fields || {}) };
    const body = makeAdminQueueBodyFromFields(id, mergedFields);
    if (existing) {
      await supabaseRest(env, `make_admin_queue?airtable_record_id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        body,
        headers: { Prefer: "return=minimal" },
      });
    } else {
      await upsertChunk(env, "make_admin_queue", [body]);
    }
    saved.push({ id, fields: mergedFields });
  }
  return saved;
}

function shapeExceptionRecoveryMessage(row) {
  if (!row?.airtable_record_id && !row?.event_key) return null;
  const fields = isPlainObject(row.fields) ? { ...row.fields } : {};
  if (row.event_key) fields.Event_Key = row.event_key;
  if (row.output_record_id) fields.Output_Record_ID = row.output_record_id;
  if (row.exception_signature != null) fields.Exception_Signature = row.exception_signature;
  if (row.role) fields.Role = row.role;
  if (row.message_text != null) fields.Message_Text = row.message_text;
  if (row.actor) fields.Actor = row.actor;
  if (row.reply_to_event_key != null) fields.Reply_To_Event_Key = row.reply_to_event_key;
  if (row.intent_json != null) {
    fields.Intent_JSON = typeof row.intent_json === "string"
      ? row.intent_json
      : JSON.stringify(row.intent_json);
  }
  if (row.created_at) fields.Created_At = row.created_at;
  return {
    id: row.airtable_record_id || row.event_key,
    fields,
  };
}

/** Exception Recovery Center conversation rows for one Platform Output. */
export async function listSupabaseExceptionRecoveryMessages(env, outputRecordId, {
  limit = 1000,
  offset = 0,
} = {}) {
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase") return null;
  const outputId = String(outputRecordId || "").trim();
  if (!/^rec[A-Za-z0-9]{14}$/.test(outputId)) return null;
  const cap = Math.max(1, Math.min(1000, Number(limit) || 1000));
  const skip = Math.max(0, Number(offset) || 0);
  const rows = await supabaseRest(
    env,
    `exception_recovery_messages?output_record_id=eq.${encodeURIComponent(outputId)}`
      + `&select=airtable_record_id,event_key,output_record_id,exception_signature,role,message_text,actor,`
      + `reply_to_event_key,intent_json,fields,created_at`
      + `&order=created_at.asc&limit=${cap}&offset=${skip}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.map(shapeExceptionRecoveryMessage).filter(Boolean);
}

/** Audit idempotency: {Event_Key}="…". */
export async function listSupabaseExceptionRecoveryByEventKey(env, eventKey, {
  limit = 2,
  offset = 0,
} = {}) {
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase") return null;
  const key = String(eventKey || "").trim();
  if (!key) return null;
  const cap = Math.max(1, Math.min(20, Number(limit) || 2));
  const skip = Math.max(0, Number(offset) || 0);
  const rows = await supabaseRest(
    env,
    `exception_recovery_messages?event_key=eq.${encodeURIComponent(key)}`
      + `&select=airtable_record_id,event_key,output_record_id,exception_signature,role,message_text,actor,`
      + `reply_to_event_key,intent_json,fields,created_at`
      + `&order=created_at.desc&limit=${cap}&offset=${skip}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.map(shapeExceptionRecoveryMessage).filter(Boolean);
}

/** History feed: OR({Exception_Signature}="…",…) allowlist. */
export async function listSupabaseExceptionRecoveryBySignatures(env, signatures, {
  limit = 100,
  offset = 0,
} = {}) {
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase") return null;
  const wanted = [...new Set((signatures || []).map((s) => String(s || "").trim()).filter(Boolean))];
  if (!wanted.length) return null;
  const cap = Math.max(1, Math.min(200, Number(limit) || 100));
  const skip = Math.max(0, Number(offset) || 0);
  const orParts = wanted
    .map((sig) => `exception_signature.eq.${encodeDeskFilterValue(sig)}`)
    .join(",");
  const rows = await supabaseRest(
    env,
    `exception_recovery_messages?or=(${orParts})`
      + `&select=airtable_record_id,event_key,output_record_id,exception_signature,role,message_text,actor,`
      + `reply_to_event_key,intent_json,fields,created_at`
      + `&order=created_at.desc&limit=${cap}&offset=${skip}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.map(shapeExceptionRecoveryMessage).filter(Boolean);
}

/** Append Exception Recovery conversation rows (idempotent on event_key). */
export async function createSupabaseExceptionRecoveryMessages(env, records) {
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase") return null;
  const rows = (Array.isArray(records) ? records : []).map((record) => {
    const fields = isPlainObject(record?.fields) ? record.fields : {};
    const eventKey = String(fields.Event_Key || "").trim();
    if (!eventKey) return null;
    return {
      airtable_record_id: String(record?.id || mintAirtableRecordId()),
      event_key: eventKey,
      output_record_id: String(fields.Output_Record_ID || "").trim(),
      exception_signature: String(fields.Exception_Signature || "").trim() || null,
      role: String(fields.Role || "").trim() || null,
      message_text: String(fields.Message_Text || ""),
      actor: String(fields.Actor || "").trim() || null,
      reply_to_event_key: String(fields.Reply_To_Event_Key || "").trim() || null,
      intent_json: (() => {
        try {
          return fields.Intent_JSON ? JSON.parse(String(fields.Intent_JSON)) : null;
        } catch {
          return { raw: String(fields.Intent_JSON || "") };
        }
      })(),
      fields,
      created_at: String(fields.Created_At || new Date().toISOString()),
    };
  }).filter(Boolean);
  if (!rows.length) return null;
  await supabaseRest(env, "exception_recovery_messages?on_conflict=event_key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify(rows),
  });
  return rows.map(shapeExceptionRecoveryMessage).filter(Boolean);
}

function sideRecordId(pathOrParams) {
  const text = String(pathOrParams || "").replace(/^\//, "").split("?")[0].trim();
  return /^rec[A-Za-z0-9]{14}$/.test(text) ? text : "";
}

function sideQuery(pathOrParams) {
  const text = String(pathOrParams || "");
  const index = text.indexOf("?");
  return new URLSearchParams(index >= 0 ? text.slice(index + 1) : "");
}

function compactFormula(formula) {
  return String(formula || "").replace(/\s+/g, "");
}

function settingsListFilter(formula) {
  const text = compactFormula(formula);
  // Active-only list (destination / secret scanners).
  if (text === "{Active}=1" || text === "AND({Active}=1)") {
    return { name: "", active: true, prefix: "", names: [] };
  }
  let match = text.match(/^\{Setting_Name\}=(["'])([^"']*)\1$/);
  if (match) return { name: match[2], active: false, prefix: "", names: [] };
  match = text.match(/^AND\(\{Active\}=1,\{Setting_Name\}=(["'])([^"']*)\1\)$/);
  if (match) return { name: match[2], active: true, prefix: "", names: [] };
  if (text === "AND({Active}=1,FIND('A1_JOB_',{Setting_Name})=1)"
    || text === 'AND({Active}=1,FIND("A1_JOB_",{Setting_Name})=1)') {
    return { name: "", active: true, prefix: "A1_JOB_", names: [] };
  }
  // Active=1 AND OR({Setting_Name}='a',{Setting_Name}="b",...) — publish destination packs.
  match = text.match(/^AND\(\{Active\}=1,OR\((.+)\)\)$/);
  if (match) {
    const names = [...match[1].matchAll(/\{Setting_Name\}=(["'])([^"']*)\1/g)].map((row) => row[2]);
    if (names.length) return { name: "", active: true, prefix: "", names: [...new Set(names)] };
  }
  return null;
}

function ideaProfileIds(formula) {
  const text = compactFormula(formula);
  const ids = [...text.matchAll(/FIND\("([^"]+)",ARRAYJOIN\(\{Content_Profile\}\)(?:&"")?\)/g)]
    .map((match) => match[1])
    .filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id));
  if (!ids.length || !text.includes("ARRAYJOIN({Content_Profile})")) return null;
  return {
    ids: [...new Set(ids)],
    openOnly: text.includes("{Promoted_Content_Record_ID}=BLANK()") && text.includes("{ContentItems}=BLANK()"),
  };
}

/** Map unscoped Idea list formulas onto listSupabaseIdeaLane kinds. */
export function ideaLaneFromFormula(formula) {
  const cleaned = compactFormula(formula);
  if (!cleaned) return "";
  // compactFormula strips spaces inside status literals ("On Hold" → "OnHold").
  const waiting = cleaned.includes("{Studio_Photo_Wait_Status}='Waiting'")
    || cleaned.includes('{Studio_Photo_Wait_Status}="Waiting"');
  const ready = cleaned.includes("{Studio_Photo_Wait_Status}='Ready'")
    || cleaned.includes('{Studio_Photo_Wait_Status}="Ready"');
  const promotedBlank = cleaned.includes("{Promoted_Content_Record_ID}=BLANK()");
  const notOnHold = cleaned.includes("{Candidate_Status}!='OnHold'")
    || cleaned.includes('{Candidate_Status}!="OnHold"')
    || cleaned.includes("{Candidate_Status}!='On Hold'")
    || cleaned.includes('{Candidate_Status}!="On Hold"');
  const notRejected = cleaned.includes("{Candidate_Status}!='Rejected'")
    || cleaned.includes('{Candidate_Status}!="Rejected"');
  const notPromoted = cleaned.includes("{Candidate_Status}!='Promoted'")
    || cleaned.includes('{Candidate_Status}!="Promoted"');
  if (waiting && promotedBlank) return "photo_waiting";
  if (ready && promotedBlank) {
    if (notRejected && notPromoted) return "ready_production";
    return "photo_ready";
  }
  // Autonomous open-ideas cap + unfinished/quality share the same status
  // exclusions. Prefer autonomous_open so Content Items rows are kept (the
  // Ideas UI already treats Promoted status as in-production).
  if (!waiting && !ready && promotedBlank && notOnHold && notRejected && notPromoted) {
    return "autonomous_open";
  }
  // Legacy auto-listen: wait blank + unconfigured production + Generated/Sent for Review.
  // compactFormula collapses {Content Items} → {ContentItems}.
  if (
    cleaned.includes("{Studio_Photo_Wait_Status}=BLANK()")
    && promotedBlank
    && cleaned.includes("{ContentItems}=BLANK()")
    && cleaned.includes("{Production_Content_Type}=BLANK()")
    && cleaned.includes("{Production_Carousel_Image_Mode}=BLANK()")
    && (cleaned.includes("{Candidate_Status}='Generated'")
      || cleaned.includes('{Candidate_Status}="Generated"'))
    // compactFormula also strips spaces inside quotes → SentforReview.
    && (cleaned.includes("{Candidate_Status}='SentforReview'")
      || cleaned.includes('{Candidate_Status}="SentforReview"')
      || cleaned.includes("{Candidate_Status}='Sent for Review'")
      || cleaned.includes('{Candidate_Status}="Sent for Review"'))
  ) {
    return "photo_unconfigured";
  }
  return "";
}

function settingActive(value) {
  return value === true || value === 1 || String(value ?? "").trim().toLowerCase() === "true";
}

function shapeSetting(row) {
  const payload = isPlainObject(row?.payload) ? row.payload : {};
  return { id: row.airtable_record_id, fields: { ...payload } };
}

async function readIdeaRow(env, id) {
  const rows = await supabaseRest(
    env,
    `idea_candidates?airtable_record_id=eq.${encodeURIComponent(id)}&select=id,airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,updated_at${ideaProductionModeSelect(env)}&limit=1`,
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row?.airtable_record_id) return null;
  const shaped = airtableShapedIdeaFromSupabase(row);
  const bag = shaped.fields?.["Production Requests"];
  if (Array.isArray(bag) && bag.length) return shaped;
  // Phase 6 SoR hollow link bags: densify from production_requests.idea_candidate_id
  // so Open Production / Create VO / auto-listen see the existing draft.
  // This compatibility link only consumes request record IDs. Reuse the
  // canonical UUID already returned by the exact Idea read instead of a
  // second identity lookup and the full REQUEST_SELECT, which transfers
  // master assets, jobs, output plans and manifests unnecessarily.
  // Explicit full-request callers still use their original authoritative
  // adapter; do not substitute this projection for native execution reads.
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase"
      || row.airtable_record_id !== id || !/^rec[A-Za-z0-9]{14}$/.test(String(id))
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(row.id || ""))) return shaped;
  const open = await supabaseRest(
    env,
    `production_requests?idea_candidate_id=eq.${encodeURIComponent(row.id)}`
      + `&request_status=in.(Draft,Ready,Submitted,Promoted)&${REQUEST_ACTIVE}`
      + "&select=airtable_record_id&order=created_at.desc.nullslast&limit=40",
  ).catch(() => null);
  if (Array.isArray(open) && open.length) {
    shaped.fields["Production Requests"] = open.map(request => request?.airtable_record_id).filter(Boolean);
  }
  return shaped;
}

// #5098: exact request reads reuse unchanged master_assets / output_plan /
// variant_manifest (~18 KB of ~22 KB per row) by row version; every other
// column is live. Any doubt makes the original single read.
const REQUEST_BAGS = ["master_assets", "output_plan", "variant_manifest"];
function exactRequestRows(env, ids, limit) {
  return readExactRowsReusingBags({ get: (path) => supabaseRest(withSupabaseEgressLane(env, "request_exact"), path), table: "production_requests", ids, select: REQUEST_SELECT,
    bags: REQUEST_BAGS, cache: makeDashboardRowCache(env, "request-bags"), limit }).catch(() => null);
}

async function readRequestRow(env, id) {
  const rows = (await exactRequestRows(env, [String(id || "")], 1)) || await supabaseRest(
    withSupabaseEgressLane(env, "request_row"),
    `production_requests?airtable_record_id=eq.${encodeURIComponent(id)}&select=${REQUEST_SELECT}&limit=1`,
  ).catch(() => null);
  const row = Array.isArray(rows) ? rows[0] : null;
  return row?.airtable_record_id ? airtableShapedProductionRequestFromSupabase(row) : null;
}

async function readMediaRow(env, id) {
  const rows = await supabaseRest(
    withSupabaseEgressLane(env, "media_row"),
    `media_assets?airtable_record_id=eq.${encodeURIComponent(id)}&select=${MEDIA_LIBRARY_SELECT}&limit=1`,
  ).catch(() => null);
  const row = Array.isArray(rows) ? rows[0] : null;
  return row?.airtable_record_id ? airtableShapedLibraryAssetFromSupabase(row) : null;
}

// Exact catalog qualification reads, not asset discovery. Preserve the
// existing projected metadata and input order. A genuinely absent record is
// null at its index; malformed, unknown or unrelated responses fail closed.
export async function readSupabaseExactMediaFamily(env, ids) {
  if (!Array.isArray(ids) || ids.length > 50 ||
      ids.some(id => typeof id !== "string" || !/^rec[A-Za-z0-9]{14}$/.test(id)) ||
      new Set(ids).size !== ids.length)
    throw new Error("Exact media family identity is invalid");
  if (ids.length === 0) return [];
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase" ||
      studioPhase6WriteSource(env) !== "supabase")
    throw new Error("Canonical media family read unavailable");
  const rows = await supabaseRest(withSupabaseEgressLane(env, "media_row"),
    `media_assets?airtable_record_id=in.(${ids.map(encodeURIComponent).join(",")})&select=${MEDIA_LIBRARY_SELECT}&limit=${ids.length}`);
  if (!Array.isArray(rows) || rows.length > ids.length)
    throw new Error("Exact media family response invalid");
  const wanted = new Set(ids), byId = new Map();
  for (const row of rows) {
    const id = row?.airtable_record_id;
    if (!wanted.has(id) || byId.has(id)) throw new Error("Exact media family identity mismatch");
    const shaped = airtableShapedLibraryAssetFromSupabase(row);
    if (shaped?.id !== id) throw new Error("Exact media family shape mismatch");
    byId.set(id, shaped);
  }
  return ids.map(id => byId.get(id) ?? null);
}

/** Autonomous + prepare-to-review Draft/Ready/Submitted resume queue. */
export async function listSupabaseAutonomousDraftRequests(env, { limit = 50 } = {}) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const cap = Math.max(1, Math.min(100, Number(limit) || 50));
  const base = `production_requests?request_status=in.(Draft,Ready,Submitted)`
    + `&or=(production_notes.ilike.*origin=autonomous*,production_notes.ilike.*origin=prepare-to-review*)`
    + `&select=${REQUEST_SELECT}`;

  // Do NOT scan the oldest unready drafts first. There were 656 open autonomous
  // requests on 2026-11-21, 629 without ready masters. The old oldest-40 page
  // never contained today's 27 asset-ready drafts, including 19 matched ideas
  // waiting 4–5 hours. Give asset-ready work an SLA-priority lane.
  // Reserve a small oldest-ready slice so even earlier ready work stays visible.
  const recentLimit = Math.max(1, Math.ceil(cap * 0.8));
  const oldestLimit = Math.max(0, cap - recentLimit);
  const readyUrl = `${base}&master_asset_status=eq.Ready`;
  const [recent, oldest] = await Promise.all([
    supabaseRest(withSupabaseEgressLane(env, "request_autonomous_draft"), `${readyUrl}&order=created_at.desc.nullslast&limit=${recentLimit}`).catch(() => null),
    oldestLimit
      ? supabaseRest(withSupabaseEgressLane(env, "request_autonomous_draft"), `${readyUrl}&order=created_at.asc.nullslast&limit=${oldestLimit}`).catch(() => null)
      : Promise.resolve([]),
  ]);
  if (!Array.isArray(recent) || !Array.isArray(oldest)) return null;
  const ready = new Map();
  for (const row of [...recent, ...oldest]) {
    if (row?.airtable_record_id && !ready.has(row.airtable_record_id)) {
      ready.set(row.airtable_record_id, row);
    }
  }
  if (ready.size) {
    return [...ready.values()].slice(0, cap)
      .map(airtableShapedProductionRequestFromSupabase).filter((row) => row?.id);
  }

  // Only when no asset-ready work exists, allow a bounded pass over old
  // incomplete drafts to park/heal them. Never let them crowd out ready Ideas.
  const unready = await supabaseRest(withSupabaseEgressLane(env, "request_autonomous_draft"),
    `${base}&order=created_at.asc.nullslast&limit=${Math.min(cap, 10)}`,
  ).catch(() => null);
  if (!Array.isArray(unready)) return null;
  return unready.map(airtableShapedProductionRequestFromSupabase).filter((row) => row?.id);
}

const REQUEST_TEST_RUN_QUIET =
  "or=(publish_status->>Test_Run_ID.is.null,publish_status->>Test_Run_ID.eq.)";
const REQUEST_ACTIVE =
  "or=(publish_status->>Active.is.null,publish_status->>Active.eq.true)";

/** Translate allowlisted Production Request list formulas to PostgREST. */
export function translateProductionRequestFormula(formula) {
  const cleaned = compactFormula(formula);
  if (!cleaned) return null;
  if (cleaned === 'AND({Test_Run_ID}=BLANK(),{Studio_Variant_Status}="Preparing")') {
    return `${REQUEST_TEST_RUN_QUIET}&variant_status=eq.Preparing`;
  }
  if (cleaned === 'AND({Test_Run_ID}=BLANK(),{Studio_Variant_Status}="Error")') {
    return `${REQUEST_TEST_RUN_QUIET}&variant_status=eq.Error`;
  }
  if (cleaned === 'AND({Test_Run_ID}=BLANK(),OR({Studio_Variant_Status}="Preparing",{Studio_Variant_Status}="Error"))') {
    return deskRequestFilter("inventory_preparing");
  }
  if (cleaned === 'AND({Test_Run_ID}=BLANK(),{Request_Status}="Promoted")'
    || cleaned === "AND({Test_Run_ID}=BLANK(),{Request_Status}='Promoted')") {
    return deskRequestFilter("inventory_promoted");
  }
  // Desk autonomous open / promoted PR lists (formula path; desk heal already covers).
  if ((cleaned.includes("FIND('origin=autonomous',{Production_Notes}")
      || cleaned.includes('FIND("origin=autonomous",{Production_Notes}'))
    && cleaned.includes("{Test_Run_ID}=BLANK()")) {
    const openStatuses = cleaned.includes("{Request_Status}='Draft'")
      || cleaned.includes('{Request_Status}="Draft"');
    const promoted = cleaned.includes("{Request_Status}='Promoted'")
      || cleaned.includes('{Request_Status}="Promoted"');
    if (openStatuses
      && (cleaned.includes("{Request_Status}='Ready'") || cleaned.includes('{Request_Status}="Ready"'))
      && (cleaned.includes("{Request_Status}='Submitted'") || cleaned.includes('{Request_Status}="Submitted"'))) {
      return deskRequestFilter("inventory_autonomous");
    }
    if (promoted && !openStatuses) {
      return deskRequestFilter("inventory_autonomous_promoted");
    }
  }
  if (cleaned === 'AND({Test_Run_ID}=BLANK(),{Active}=1,{Request_Status}="Submitted")'
    || cleaned === "AND({Test_Run_ID}=BLANK(),{Active}=1,{Request_Status}='Submitted')") {
    return `${REQUEST_TEST_RUN_QUIET}&${REQUEST_ACTIVE}&request_status=eq.Submitted`;
  }
  if (cleaned === 'AND({Test_Run_ID}=BLANK(),{Active}=1,{Request_Status}="Promoted",{Promoted_Content_Item}!=BLANK())'
    || cleaned === "AND({Test_Run_ID}=BLANK(),{Active}=1,{Request_Status}='Promoted',{Promoted_Content_Item}!=BLANK())") {
    return `${REQUEST_TEST_RUN_QUIET}&${REQUEST_ACTIVE}&request_status=eq.Promoted`
      + "&and=(publish_status->>promoted_content_airtable_id.not.is.null,"
      + "publish_status->>promoted_content_airtable_id.neq.)";
  }
  if (cleaned === "AND({Test_Run_ID}=BLANK(),{Active}=1,OR({Request_Status}='Draft',{Request_Status}='Ready',{Request_Status}='Submitted'),{Studio_Master_Asset_Status}='Ready',{Studio_Master_Asset_Count}>0)"
    || cleaned === 'AND({Test_Run_ID}=BLANK(),{Active}=1,OR({Request_Status}="Draft",{Request_Status}="Ready",{Request_Status}="Submitted"),{Studio_Master_Asset_Status}="Ready",{Studio_Master_Asset_Count}>0)') {
    return `${REQUEST_TEST_RUN_QUIET}&${REQUEST_ACTIVE}&request_status=in.(Draft,Ready,Submitted)`
      + `&publish_status->>Studio_Master_Asset_Status=eq.Ready`
      + `&publish_status->Studio_Master_Asset_Count=gt.0`;
  }
  // Ready vibe-cut drafts: exactly one master + ez-input=vibe-cut note.
  if (cleaned === "AND({Test_Run_ID}=BLANK(),{Active}=1,OR({Request_Status}='Draft',{Request_Status}='Ready',{Request_Status}='Submitted'),{Studio_Master_Asset_Status}='Ready',{Studio_Master_Asset_Count}=1,FIND('ez-input=vibe-cut',{Production_Notes})>0)"
    || cleaned === 'AND({Test_Run_ID}=BLANK(),{Active}=1,OR({Request_Status}="Draft",{Request_Status}="Ready",{Request_Status}="Submitted"),{Studio_Master_Asset_Status}="Ready",{Studio_Master_Asset_Count}=1,FIND("ez-input=vibe-cut",{Production_Notes})>0)') {
    return `${REQUEST_TEST_RUN_QUIET}&${REQUEST_ACTIVE}&request_status=in.(Draft,Ready,Submitted)`
      + `&publish_status->>Studio_Master_Asset_Status=eq.Ready`
      + `&publish_status->Studio_Master_Asset_Count=eq.1`
      + `&production_notes=ilike.*ez-input=vibe-cut*`;
  }
  if (cleaned === "AND({Test_Run_ID}=BLANK(),{Request_Status}!='Cancelled')"
    || cleaned === 'AND({Test_Run_ID}=BLANK(),{Request_Status}!="Cancelled")') {
    return `${REQUEST_TEST_RUN_QUIET}&request_status=neq.Cancelled`;
  }
  // Timed-script / idea-vo ready-for-variant harvest.
  if (cleaned.includes("{Test_Run_ID}=BLANK()")
    && cleaned.includes('{Request_Status}="Draft"')
    && cleaned.includes('{Request_Status}="Ready"')
    && cleaned.includes('{Studio_Output_Plan_Status}="Ready"')
    && (cleaned.includes("idea-vo-timeline=") || cleaned.includes("[timed-script]"))) {
    return `${REQUEST_TEST_RUN_QUIET}&request_status=in.(Draft,Ready)`
      + `&output_plan_status=eq.Ready`
      + `&or=(variant_status.is.null,variant_status.eq.,variant_status.eq.None)`
      + `&or=(production_notes.ilike.*idea-vo-timeline=*,production_notes.ilike.*[timed-script]*)`;
  }
  // Escalated produce inventory (job JSON step).
  if (cleaned.includes("{Test_Run_ID}=BLANK()")
    && cleaned.includes('{Studio_Production_Job_JSON}!=""')
    && cleaned.includes('"step":"escalated"')
    && (cleaned.includes('{Request_Status}!="Cancelled"')
      || cleaned.includes("{Request_Status}!='Cancelled'"))) {
    return deskRequestFilter("inventory_escalated");
  }
  if (cleaned === 'AND({Test_Run_ID}=BLANK(),{Studio_Production_Job_JSON}!="")'
    || cleaned === "AND({Test_Run_ID}=BLANK(),{Studio_Production_Job_JSON}!=\"\")") {
    return "production_job=not.is.null";
  }
  // Open Draft/Ready/Submitted requests (idea draft fanout).
  if (cleaned === 'OR({Request_Status}="Draft",{Request_Status}="Ready",{Request_Status}="Submitted")'
    || cleaned === "OR({Request_Status}='Draft',{Request_Status}='Ready',{Request_Status}='Submitted')") {
    return "request_status=in.(Draft,Ready,Submitted)";
  }
  // Ops / Factory request queue: quiet + not Cancelled + open status OR unfinished job.
  if (cleaned.includes("{Test_Run_ID}=BLANK()")
    && (cleaned.includes('{Request_Status}!="Cancelled"')
      || cleaned.includes("{Request_Status}!='Cancelled'"))
    && cleaned.includes('{Request_Status}="Draft"')
    && cleaned.includes('{Request_Status}="Ready"')
    && cleaned.includes('{Request_Status}="Submitted"')
    && cleaned.includes('{Studio_Production_Job_JSON}!=""')
    && cleaned.includes('"step":"done"')) {
    return `${REQUEST_TEST_RUN_QUIET}&request_status=neq.Cancelled`
      + "&or=(request_status.in.(Draft,Ready,Submitted),"
      + "and(production_job.not.is.null,or(production_job->>step.is.null,production_job->>step.neq.done)))";
  }
  // Music / master-media usage FINDs in publish_status bag.
  const linkFind = cleaned.match(
    /^FIND\((["'])(rec[A-Za-z0-9]{14})\1,ARRAYJOIN\(\{(Selected_Music_Asset|Studio_Master_Media_Assets)\}\)(?:&"")?\)(?:>0)?$/,
  );
  if (linkFind) {
    const id = linkFind[2];
    const field = linkFind[3];
    const cs = `publish_status->${field}.cs.${encodeURIComponent(JSON.stringify([id]))}`;
    const text = `publish_status->>${field}.ilike.*${id}*`;
    return `or=(${cs},${text})`;
  }
  // Factory producer revision pending (Draft / Promoted).
  // compactFormula strips spaces inside FIND needles, so match loosely then
  // query the real spaced marker substrings in production_notes.
  if (cleaned.includes("[factory-producer-revision")
    && cleaned.includes("state=pending]")
    && cleaned.includes("{Production_Notes}")) {
    const draft = cleaned.includes('{Request_Status}="Draft"')
      || cleaned.includes("{Request_Status}='Draft'");
    const promoted = cleaned.includes('{Request_Status}="Promoted"')
      || cleaned.includes("{Request_Status}='Promoted'");
    if (draft !== promoted) {
      return `request_status=eq.${draft ? "Draft" : "Promoted"}`
        + `&production_notes.ilike.*[factory-producer-revision id=*`
        + `&production_notes.ilike.*state=pending]*`;
    }
  }
  return null;
}

/** Allowlisted Production Request list formulas under Phase6 SoR. */
/** Only explicitly reopened promoted productions; never page through all promoted records. */
export async function listSupabaseRevisionOpenProductionRequests(env, { limit = 100 } = {}) {
  if (!studioSupabaseConfigured(env)) return [];
  const cap = Math.max(1, Math.min(100, Number(limit) || 100));
  const rows = await supabaseRest(
    withSupabaseEgressLane(env, "request_revision_open"),
    // A sent-back Promoted request becomes Draft. Keep that revision visible
    // even after the status transition; the explicit Factory marker, not an
    // arbitrary Draft, is the authorization to show an existing promoted item.
    `production_requests?request_status=in.(Promoted,Draft,Ready)&production_notes=like.*%5Bfactory-revision-open%5D*&select=${REQUEST_SELECT}&order=updated_at.desc.nullslast&limit=${cap}`,
  );
  return (Array.isArray(rows) ? rows : [])
    .map(airtableShapedProductionRequestFromSupabase)
    .filter(row => row?.id);
}

/** Ordinary Production UI only. Internal/operational queries remain unfiltered.
 * No fallback to the legacy broad list if scope, schema or readback is unavailable.
 */
export async function listSupabaseManualProductionRequests(env, {profileId,organizationId,brandIds,limit=100}={}) {
  assertManualListSchemaReady(env);
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env)!=="supabase")
    throw new Error("Canonical Production list unavailable");
  const brands=[...new Set(brandIds||[])];
  if (!brands.length) return [];
  const [profileUuid,organizationUuid,...brandUuids]=await Promise.all([
    resolveSupabaseProfileId(env,profileId),
    resolveSupabaseLinkedId(env,"organizations",organizationId),
    ...brands.map(id=>resolveSupabaseLinkedId(env,"brands",id)),
  ]);
  const scope={profileUuid,organizationUuid,brandUuids};
  const query=manualProductionListQuery({scope,requestSelect:REQUEST_SELECT,limit});
  const rows=await supabaseRest(withSupabaseEgressLane(env, "request_manual"),query);
  if (!Array.isArray(rows)) throw new Error("Manual Production list unavailable");
  return rows.filter(row=>manualProductionRowVerified(row,scope)).map(row=>{
    const shaped=airtableShapedProductionRequestFromSupabase(row);
    // Override stale compatibility bags with the exact verified FK scope.
    shaped.fields.Idea_Candidate=[row.idea_candidates.airtable_record_id];
    shaped.fields.Content_Profile=[profileId];
    shaped.fields.Organization=[organizationId];
    shaped.fields.Brand=[brands[brandUuids.indexOf(row.brand_id)]];
    shaped.fields.Studio_Production_Mode="manual";
    shaped.fields.Studio_Production_Source="idea";
    return {record:shaped,ideaTitle:row.idea_candidates.candidate_title||null};
  });
}

/**
 * #5098: changes-only form of listSupabaseProductionRequestsByFormula for the
 * once-a-minute asset-ready draft discovery. Same filter, order, limit and
 * full REQUEST_SELECT rows; unchanged rows come from an R2 copy (row version =
 * studio_row_version(production_requests)), full re-read hourly or on any
 * doubt. Returns null when unavailable so the caller uses the original read.
 */
export async function listSupabaseProductionRequestsByFormulaDelta(env, formula, { limit = 50, cache = null } = {}) {
  if (!cache || !studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const filter = translateProductionRequestFormula(formula);
  if (!filter) return null;
  const cap = Math.max(1, Math.min(100, Number(limit) || 50));
  try {
    const { rows } = await scanDashboardOutputs({
      get: (path) => supabaseRest(withSupabaseEgressLane(env, "request_delta"), path),
      scan: async (get, path) => {
        const page = await get(path + "&order=updated_at.desc.nullslast&limit=" + cap);
        if (!Array.isArray(page) || page.length > cap) throw new Error("Invalid request discovery page");
        return page;
      },
      basePath: "production_requests?" + filter,
      select: REQUEST_SELECT,
      ownerPart: "organizations(airtable_record_id),brands(airtable_record_id),idea_candidates(airtable_record_id)",
      identity: "airtable_record_id",
      profileUuid: null,
      cacheKey: "latest",
      cache,
    });
    return rows.map(airtableShapedProductionRequestFromSupabase).filter((row) => row?.id);
  } catch { return null; }
}

export async function listSupabaseProductionRequestsByFormula(env, formula, { limit = 50 } = {}) {
  if (!studioSupabaseConfigured(env) || studioPhase6WriteSource(env) !== "supabase") return null;
  const filter = translateProductionRequestFormula(formula);
  if (!filter) return null;
  const cap = Math.max(1, Math.min(100, Number(limit) || 50));
  const rows = await supabaseRest(
    withSupabaseEgressLane(env, "request_by_formula"),
    `production_requests?${filter}&select=${REQUEST_SELECT}&order=updated_at.desc.nullslast&limit=${cap}`,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows.map(airtableShapedProductionRequestFromSupabase).filter((row) => row?.id);
}

// #5098: settings writes only need the row identity and the keys they merge;
// Setting_Value is always replaced, and one store row is ~2.7 MB.
const SETTING_SANS_VALUE_SELECT = "airtable_record_id,payload:studio_setting_payload_sans_value";
async function readSettingRows(env, source, filter, limit, { select = "airtable_record_id,payload" } = {}) {
  const parts = [`payload->>source=eq.${source}`, `select=${select}`, `limit=${limit}`];
  if (filter.id) parts.push(`airtable_record_id=eq.${encodeURIComponent(filter.id)}`);
  if (filter.name) parts.push(`payload->>Setting_Name=eq.${encodeURIComponent(filter.name)}`);
  if (filter.prefix) parts.push(`payload->>Setting_Name=like.${encodeURIComponent(filter.prefix)}*`);
  if (Array.isArray(filter.names) && filter.names.length) {
    const orParts = filter.names
      .map((name) => `payload->>Setting_Name.eq.${encodeURIComponent(String(name))}`)
      .join(",");
    parts.push(`or=(${orParts})`);
  }
  const rows = await supabaseRest(env, `engagement_settings?${parts.join("&")}`);
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.airtable_record_id)
    .map(shapeSetting)
    .filter((row) => !filter.active || settingActive(row.fields.Active));
}

/** Direct Pipeline Settings read by Setting_Name (Active preferred). */
export async function readSupabasePipelineSetting(env, name, { activeOnly = true } = {}) {
  if (!studioSupabaseConfigured(env)) return null;
  const settingName = String(name || "").trim();
  if (!settingName) return null;
  const rows = await readSettingRows(
    env,
    "pipeline",
    { name: settingName, active: Boolean(activeOnly), prefix: "", names: [] },
    5,
  ).catch(() => null);
  if (!Array.isArray(rows)) return null;
  return rows[0] || null;
}

/** Active Pipeline Settings whose Setting_Name is in names. */
export async function listSupabasePipelineSettingsByNames(env, names, { limit = 50 } = {}) {
  if (!studioSupabaseConfigured(env)) return null;
  const wanted = [...new Set((names || []).map((name) => String(name || "").trim()).filter(Boolean))];
  if (!wanted.length) return [];
  const cap = Math.max(1, Math.min(200, Number(limit) || Math.max(40, wanted.length + 10)));
  const rows = await readSettingRows(
    env,
    "pipeline",
    { name: "", active: true, prefix: "", names: wanted },
    cap,
  ).catch(() => null);
  return Array.isArray(rows) ? rows : null;
}

async function readIdeasForProfiles(env, profileIds, openOnly, limit) {
  const uuids = [];
  for (const id of profileIds) {
    const uuid = await resolveSupabaseProfileId(env, id).catch(() => null);
    if (uuid) uuids.push(uuid);
  }
  if (!uuids.length) return [];
  const rows = await supabaseRest(
    env,
    `idea_candidates?content_profile_id=in.(${uuids.map(encodeURIComponent).join(",")})&select=airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,updated_at${ideaProductionModeSelect(env)}&order=created_at.desc&limit=${limit}`,
  );
  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row?.airtable_record_id)
    .map(airtableShapedIdeaFromSupabase)
    .filter((row) => {
      if (!openOnly) return true;
      const promoted = String(row.fields.Promoted_Content_Record_ID || "").trim();
      const items = row.fields["Content Items"];
      return !promoted && (!Array.isArray(items) || items.length === 0);
    });
}

/** Ideas for one profile. Uses the indexed profile id and does not count the table. */
export async function listSupabaseIdeasForProfile(env, profileAirtableId, limit = 100, options = {}) {
  const id = String(profileAirtableId || "").trim();
  const cap = Math.max(1, Math.min(100, Number(limit) || 100));
  if (!/^rec[A-Za-z0-9]+$/.test(id)) return [];
  const uuid = await resolveSupabaseProfileId(env, id).catch((error) => {
    throw ideaListReadError(error);
  });
  if (!uuid) return [];
  const unpromotedOnly = options.unpromotedOnly === true;
  const select = "airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,updated_at" + ideaProductionModeSelect(env);
  const profileFilter = `idea_candidates?content_profile_id=eq.${encodeURIComponent(uuid)}`;
  if (!unpromotedOnly) {
    const rows = await supabaseRest(
      env,
      `${profileFilter}&select=${select}&order=created_at.desc&limit=${cap}`,
      { headers: { Prefer: "return=representation" } },
    ).catch((error) => { throw ideaListReadError(error); });
    return (Array.isArray(rows) ? rows : [])
      .filter((row) => row?.airtable_record_id)
      .map(airtableShapedIdeaFromSupabase);
  }
  // The Ideas screen shows NOT promoted. Filter status before LIMIT so 500+
  // newer promoted records cannot displace its open intake records.
  // Pagination is deliberately complete: a page of promoted-link-but-not-
  // promoted-status ideas must not hide later valid ideas.
  const eligible = [];
  const seen = new Set();
  const pageSize = 100;
  for (let offset = 0; offset < 2000; offset += pageSize) {
    const rows = await supabaseRest(
      env,
      `${profileFilter}&or=(status.is.null,status.neq.Promoted)&select=${select}&order=created_at.desc,airtable_record_id.asc&limit=${pageSize}&offset=${offset}`,
      { headers: { Prefer: "return=representation" } },
    ).catch((error) => { throw ideaListReadError(error); });
    if (!Array.isArray(rows)) throw ideaListReadError("Incomplete unpromoted ideas scan");
    for (const row of rows) {
      if (!row?.airtable_record_id || seen.has(row.airtable_record_id)) {
        throw ideaListReadError("Unpromoted ideas scan has missing or duplicate identity");
      }
      seen.add(row.airtable_record_id);
      const record = airtableShapedIdeaFromSupabase(row);
      const bag = record.fields || {};
      if (String(bag.Candidate_Status || "") === "Promoted"
          || Boolean(bag.Promoted_Content_Record_ID)
          || (Array.isArray(bag["Content Items"]) && bag["Content Items"].length)) continue;
      eligible.push(record);
    }
    if (rows.length < pageSize) return eligible;
  }
  throw ideaListReadError("Unpromoted idea census exceeded safe 2000-record limit");
}

function ideaListReadError(error) {
  const message = String(error?.message || error || "");
  if (/timed out|signal timed out|abort|circuit open/i.test(message)) {
    const wrapped = new Error("Ideas are taking too long to load. Refresh Ideas in a moment.");
    wrapped.status = 503;
    return wrapped;
  }
  const wrapped = new Error(message.slice(0, 300) || "Ideas could not be loaded");
  wrapped.status = 503;
  return wrapped;
}

const QUEUE_FILTER_FIELDS = {
  Transfer_Status: "status",
  Transfer_ID: "payload->>transfer_id",
  Asset_Kind: "payload->>asset_kind",
  Preview_Status: "payload->>preview_status",
  Test_Run_ID: "payload->>test_run_id",
  Production_Request_Record_ID: "payload->>production_request_record_id",
  Media_Asset_Record_ID: "payload->>media_asset_record_id",
  Source_Drive_File_ID: "payload->>source_drive_file_id",
  Aspect_Ratio: "payload->>aspect_ratio",
  Source_Asset_ID: "payload->>source_asset_id",
};

const QUEUE_PAYLOAD_FIELDS = {
  transfer_id: "Transfer_ID",
  production_request_record_id: "Production_Request_Record_ID",
  asset_kind: "Asset_Kind",
  source_asset_id: "Source_Asset_ID",
  source_name: "Source_Name",
  source_r2_key: "Source_R2_Key",
  source_url: "Source_URL",
  source_mime_type: "Source_MIME_Type",
  source_extension: "Source_Extension",
  source_drive_file_id: "Source_Drive_File_ID",
  source_media_asset_id: "Source_Media_Asset",
  generated_media_asset_id: "Generated_Media_Asset",
  aspect_ratio: "Aspect_Ratio",
  target_drive_folder_id: "Target_Drive_Folder_ID",
  target_file_name: "Target_File_Name",
  variant_style: "Variant_Style",
  drive_file_id: "Drive_File_ID",
  drive_url: "Drive_URL",
  preview_status: "Preview_Status",
  preview_r2_key: "Preview_R2_Key",
  preview_url: "Preview_URL",
  test_run_id: "Test_Run_ID",
  media_asset_record_id: "Media_Asset_Record_ID",
  width: "Width",
  height: "Height",
  source_size_bytes: "Source_Size_Bytes",
  source_order: "Source_Order",
};

function tightenQueueFormula(text) {
  let out = "";
  let inString = false;
  let quote = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === "\\" && i + 1 < text.length) {
        out += text[i + 1];
        i += 1;
        continue;
      }
      if (ch === quote) inString = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      quote = ch;
      out += ch;
      continue;
    }
    if (/\s/.test(ch)) continue;
    out += ch;
  }
  return out;
}

function splitQueueArgs(args) {
  const parts = [];
  let depth = 0;
  let start = 0;
  let inString = false;
  let quote = "";
  for (let i = 0; i < args.length; i += 1) {
    const ch = args[i];
    if (inString) {
      if (ch === "\\" && i + 1 < args.length) {
        i += 1;
        continue;
      }
      if (ch === quote) inString = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = true;
      quote = ch;
    } else if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth < 0) return null;
    } else if (ch === "," && depth === 0) {
      parts.push(args.slice(start, i));
      start = i + 1;
    }
  }
  if (depth !== 0 || inString) return null;
  if (start < args.length) parts.push(args.slice(start));
  return parts;
}

function queuePredicate(text) {
  if (text.startsWith("AND(") && text.endsWith(")")) return queueJoin("and", text.slice(4, -1));
  if (text.startsWith("OR(") && text.endsWith(")")) return queueJoin("or", text.slice(3, -1));
  const blank = text.match(/^\{([A-Za-z0-9_]+)\}=BLANK\(\)$/);
  if (blank) {
    const ref = QUEUE_FILTER_FIELDS[blank[1]];
    return ref ? `or(${ref}.is.null,${ref}.eq.)` : null;
  }
  const eq = text.match(/^\{([A-Za-z0-9_]+)\}=(?:"([^"]*)"|'([^']*)')$/);
  if (!eq) return null;
  const ref = QUEUE_FILTER_FIELDS[eq[1]];
  const value = eq[2] != null ? eq[2] : eq[3];
  if (!ref || /[,()"]/.test(value)) return null;
  return `${ref}.eq.${value}`;
}

function queueJoin(joiner, args) {
  const parts = splitQueueArgs(args);
  if (!parts?.length) return null;
  const filters = [];
  for (const part of parts) {
    const item = queuePredicate(part);
    if (!item) return null;
    filters.push(item);
  }
  return filters.length === 1 ? filters[0] : `${joiner}(${filters.join(",")})`;
}

function queueFormulaFilter(formula) {
  const cleaned = tightenQueueFormula(String(formula || ""));
  return cleaned ? queuePredicate(cleaned) : null;
}

function shapeQueueRow(row) {
  if (!row?.airtable_record_id) return null;
  const payload = isPlainObject(row.payload) ? row.payload : {};
  const fields = {};
  if (row.status != null) fields.Transfer_Status = row.status;
  if (row.error_message != null) fields.Error_Message = row.error_message;
  if (row.preview_error != null) fields.Preview_Error = row.preview_error;
  if (row.attempt_count != null) fields.Attempt_Count = row.attempt_count;
  if (row.last_attempt_at) fields.Last_Attempt_At = row.last_attempt_at;
  if (row.updated_at) fields.Updated_At = row.updated_at;
  for (const [column, airtableKey] of Object.entries(QUEUE_PAYLOAD_FIELDS)) {
    if (!payload[column]) continue;
    fields[airtableKey] = airtableKey === "Source_Media_Asset" || airtableKey === "Generated_Media_Asset"
      ? [payload[column]]
      : payload[column];
  }
  if (Array.isArray(payload.target_production_request_output_ids) && payload.target_production_request_output_ids.length) {
    fields.Target_Production_Request_Outputs = payload.target_production_request_output_ids;
  }
  return { id: row.airtable_record_id, fields };
}

async function readQueueRows(env, formula, limit, offset, recordId = "") {
  const translated = recordId ? "" : queueFormulaFilter(formula);
  if (!recordId && !translated) return null;
  // Unscoped Ready is the Supabase answer under Phase 6 SoR (archive frozen).
  const filter = recordId
    ? `airtable_record_id=eq.${encodeURIComponent(recordId)}`
    : `and=(${translated})`;
  const rows = await supabaseRest(
    env,
    "studio_media_transfer_queue?select=airtable_record_id,status,error_message,preview_error,attempt_count,last_attempt_at,updated_at,payload"
      + `&order=updated_at.desc&limit=${limit}&offset=${offset}&${filter}`,
  );
  if (!Array.isArray(rows)) return null;
  return rows.map(shapeQueueRow).filter(Boolean);
}

function summaryProfileIdFromFormula(formula) {
  const ids = [...String(formula || "").matchAll(/FIND\("([^"]+)",\s*ARRAYJOIN\(\{Content_Profile\}\)/g)]
    .map((match) => match[1])
    .filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id));
  return ids[0] || "";
}

/**
 * Profile-summary reconcile pages. A full page is the Supabase answer.
 */
export async function listProfileSummaryRecords(env, tableId, options = {}) {
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase") return null;
  const profileAirtableId = summaryProfileIdFromFormula(options.filterFormula);
  if (!profileAirtableId) return null;
  const profileUuid = await resolveSupabaseProfileId(env, profileAirtableId).catch(() => null);
  if (!profileUuid) return null;
  const ideaTable = String(env?.AIRTABLE_IDEA_TABLE_ID || IDEA_CANDIDATES_TABLE_ID);
  const outputTable = String(env?.AIRTABLE_OUTPUT_TABLE_ID || "");
  const limit = Math.max(1, Math.min(50000, Number(options.limit) || 50000));
  if (outputTable && String(tableId) === outputTable) {
    const rows = await supabaseRestAll(withSupabaseEgressLane(env, "lean_profile_summary"),
      `platform_outputs?content_profile_id=eq.${profileUuid}`
        + "&and=(or(output_status.is.null,output_status.neq.Published),or(publish_status.is.null,publish_status.neq.Published))"
        + `&select=${HOME_LEAN_OUTPUT_SELECT}&order=output_number.desc`,
      { pageSize: 1000, maxRows: limit },
    );
    const inventory=await readHomeFactoryReviewInventory(env,rows);
    return (rows || []).map((row) => projectHomeFactoryReviewInventory(airtableShapedOutputFromSupabase(flattenOutputRow(row)),inventory)).filter((row) => row?.id);
  }
  if (String(tableId) === ideaTable) {
    const rows = await supabaseRestAll(withSupabaseEgressLane(env, "lean_profile_summary"),
      `idea_candidates?content_profile_id=eq.${profileUuid}`
        + "&select=airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,content_profiles(airtable_record_id)" + ideaProductionModeSelect(env)
        + "&order=created_at.desc",
      { pageSize: 1000, maxRows: limit },
    );
    return (rows || [])
      .map((row) => airtableShapedIdeaFromSupabase(flattenIdeaRow(row)))
      .filter((row) => row?.id && !String(row.fields.Promoted_Content_Record_ID || "").trim()
        && (!Array.isArray(row.fields["Content Items"]) || row.fields["Content Items"].length === 0));
  }
  return null;
}

/**
 * Dirty reread by record id. Missing ids are absent from Supabase and stay out of the batch.
 */
export async function readProfileSummaryDirtyBatch(env, kind, ids) {
  const clean = [...new Set((ids || []).map((id) => String(id || "")).filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id)))];
  if (!clean.length || !studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase") return null;
  const quoted = clean.map(encodeURIComponent).join(",");
  const rows = kind === "idea"
    ? await supabaseRest(withSupabaseEgressLane(env, "lean_profile_dirty"),
      `idea_candidates?airtable_record_id=in.(${quoted})&select=airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,content_profiles(airtable_record_id)${ideaProductionModeSelect(env)}`,
    )
    : await supabaseRest(withSupabaseEgressLane(env, "lean_profile_dirty"),
      `platform_outputs?airtable_record_id=in.(${quoted})&select=${HOME_LEAN_OUTPUT_SELECT}`,
    );
  const inventory=kind==="idea" ? new Map() : await readHomeFactoryReviewInventory(env,rows);
  const shaped = (Array.isArray(rows) ? rows : []).map((row) => (
    kind === "idea"
      ? airtableShapedIdeaFromSupabase(flattenIdeaRow(row))
      : projectHomeFactoryReviewInventory(airtableShapedOutputFromSupabase(flattenOutputRow(row)),inventory)
  )).filter((row) => row?.id);
  if (!Array.isArray(rows)) return null;
  return shaped;
}

async function readOutputRow(env, id) {
  const rows = await supabaseRest(
    env,
    // Exact GET is the record lettered-slide refresh and gallery ownership
    // checks read. OUTPUT_SELECT omits selected_assets, and the compatibility
    // bag does not carry Selected_Assets_JSON, so the authority never reaches
    // legacyOwnedGalleryPendingReview4522. One extra projected column on this
    // single-row read; list scans stay on their lean selects.
    `platform_outputs?airtable_record_id=eq.${encodeURIComponent(id)}&select=${OUTPUT_SELECT},selected_assets&limit=1`,
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row?.airtable_record_id) return null;
  return shapeDeskHealRecord(row);
}

// Exact family monitoring must use the same projection as individual action
// reads. Keep the indexed ID filter and hard cap; never discover other outputs
// or infer a missing row from a transport failure. Retain typed selected assets
// already present on exact individual reads.
export async function readSupabaseExactOutputFamily(env, ids) {
  if (!Array.isArray(ids) || ids.length > 20 ||
      ids.some(id => typeof id !== "string" || !/^rec[A-Za-z0-9]{14}$/.test(id)) ||
      new Set(ids).size !== ids.length)
    throw new Error("Exact output family identity is invalid");
  if (ids.length === 0) return [];
  if (!studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase")
    throw new Error("Canonical output family read unavailable");
  const rows = await supabaseRest(env,
    `platform_outputs?airtable_record_id=in.(${ids.map(encodeURIComponent).join(",")})&select=${OUTPUT_SELECT},selected_assets&limit=${ids.length}`);
  if (!Array.isArray(rows) || rows.length !== ids.length)
    throw new Error("Exact output family read incomplete");
  const byId = new Map();
  const wanted = new Set(ids);
  for (const row of rows) {
    const id = row?.airtable_record_id;
    if (!wanted.has(id) || byId.has(id)) throw new Error("Exact output family identity mismatch");
    const shaped = shapeDeskHealRecord(row);
    if (shaped?.id !== id) throw new Error("Exact output family shape mismatch");
    byId.set(id, shaped);
  }
  return ids.map(id => byId.get(id));
}

async function readContentRow(env, id) {
  const rows = await supabaseRest(
    env,
    `content_items?airtable_record_id=eq.${encodeURIComponent(id)}&select=${CONTENT_SELECT}&limit=1`,
  );
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row?.airtable_record_id) return null;
  return airtableShapedContentFromSupabase(flattenContentRow(row));
}

function tightenSideFormula(text) {
  // Drop whitespace outside quoted string literals only — cadence formulas
  // carry values like "Ready for Review" / "Not Needed".
  let out = "";
  let quote = "";
  for (const ch of String(text || "")) {
    if (quote) {
      out += ch;
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      continue;
    }
    if (/\s/.test(ch)) continue;
    out += ch;
  }
  return out;
}

/** Cadence C2M view — Airtable Meta snapshot of viwPm4Pyk0BEzLvyE. */
const SLIDES_SIDE_VIEW_FILTERS = {
  viwPm4Pyk0BEzLvyE:
    "and(fields->>\"Image Generation Mode\".eq.Manual%20Upload,"
    + "or(fields->>\"Manual Upload Processed\".is.null,"
    + "fields->>\"Manual Upload Processed\".eq.false,"
    + "fields->>\"Manual Upload Processed\".eq.0,"
    + "fields->>\"Manual Upload Processed\".eq.False),"
    + "and(fields->\"Manual Upload Image\".not.is.null,"
    + "fields->>\"Manual Upload Image\".neq.,"
    + "fields->>\"Manual Upload Image\".neq.[]),"
    + "or(deleted_from_carousel.is.null,deleted_from_carousel.eq.false))",
};
SLIDES_SIDE_VIEW_FILTERS["C2M - Manual Uploads Ready"] = SLIDES_SIDE_VIEW_FILTERS.viwPm4Pyk0BEzLvyE;
// Airtable Meta snapshot of viwehZYNL17SAt7Pt.
SLIDES_SIDE_VIEW_FILTERS.viwehZYNL17SAt7Pt =
  "and(fields->>\"Image Generation Mode\".eq.Make%20AI%20Generated,"
  + "fields->>\"Review Status\".eq.Generated,"
  + "or(fields->>\"Current Image URL\".is.null,fields->>\"Current Image URL\".eq.),"
  + "and(fields->>\"AI Prompt\".not.is.null,fields->>\"AI Prompt\".neq.),"
  + "or(deleted_from_carousel.is.null,deleted_from_carousel.eq.false))";
SLIDES_SIDE_VIEW_FILTERS["C2 - Ready for AI Image Generation"] = SLIDES_SIDE_VIEW_FILTERS.viwehZYNL17SAt7Pt;

function slideFormulaFilter(formula) {
  const cleaned = tightenSideFormula(formula);
  if (!cleaned) return null;
  const recordId = cleaned.match(/^RECORD_ID\(\)="(rec[A-Za-z0-9]{14})"$/);
  if (recordId) return `airtable_record_id.eq.${recordId[1]}`;
  // Cadence quiet filter on slides (bag-only Test_Run_ID).
  if (cleaned === "{Test_Run_ID}=BLANK()") {
    return "or(fields->>Test_Run_ID.is.null,fields->>Test_Run_ID.eq.)";
  }
  // Native gallery / reviewListRecords: OR(RECORD_ID()="rec…",RECORD_ID()="rec…")
  if (cleaned.startsWith("OR(") && cleaned.endsWith(")")) {
    const parts = splitQueueArgs(cleaned.slice(3, -1));
    if (!parts?.length) return null;
    const ids = [];
    for (const part of parts) {
      const id = part.match(/^RECORD_ID\(\)="(rec[A-Za-z0-9]{14})"$/);
      if (!id) {
        ids.length = 0;
        break;
      }
      ids.push(id[1]);
    }
    if (ids.length === 1) return `airtable_record_id.eq.${ids[0]}`;
    if (ids.length > 1) {
      return `airtable_record_id.in.(${ids.map(encodeURIComponent).join(",")})`;
    }
  }
  const find = cleaned.match(/^FIND\("([^"]+)",ARRAYJOIN\(\{PO_Output_ID\}\)\)(?:>0)?$/);
  if (find) {
    const token = find[1];
    if (!token || /[,()*"]/.test(token)) return null;
    return `fields->>PO_Output_ID.like.*${token}*`;
  }
  if (cleaned.startsWith("AND(") && cleaned.endsWith(")")) {
    const parts = splitQueueArgs(cleaned.slice(4, -1));
    if (!parts?.length) return null;
    const filters = [];
    for (const part of parts) {
      const item = slideFormulaFilter(part);
      if (!item) return null;
      filters.push(item);
    }
    return filters.length === 1 ? filters[0] : `and(${filters.join(",")})`;
  }
  // tightenSideFormula strips spaces inside {Field Name} → {FieldName}.
  const slideField = {
    Shared_Asset_Approved: "Shared_Asset_Approved",
    IsCover: "Is Cover",
    "Is Cover": "Is Cover",
    DeletedFromCarousel: "Deleted From Carousel",
    "Deleted From Carousel": "Deleted From Carousel",
    ReviewStatus: "Review Status",
    "Review Status": "Review Status",
    Asset_4x5_Public_Status: "Asset_4x5_Public_Status",
    FB_Photo_Status: "FB_Photo_Status",
    FB_Photo_Package_Revision: "FB_Photo_Package_Revision",
    Asset_4x5_Public_URL: "Asset_4x5_Public_URL",
    FB_Photo_ID: "FB_Photo_ID",
  };
  const checkbox = cleaned.match(/^\{(Shared_Asset_Approved|IsCover|Is Cover|DeletedFromCarousel|Deleted From Carousel)\}=([01])$/);
  if (checkbox) {
    // Typed column for Deleted From Carousel; bag keys with spaces need quoting.
    if (checkbox[1] === "DeletedFromCarousel" || checkbox[1] === "Deleted From Carousel") {
      return checkbox[2] === "1"
        ? "deleted_from_carousel.eq.true"
        : "or(deleted_from_carousel.is.null,deleted_from_carousel.eq.false)";
    }
    const key = slideField[checkbox[1]];
    const ref = key.includes(" ") ? `fields->>${JSON.stringify(key)}` : `fields->>${key}`;
    return checkbox[2] === "1"
      ? `or(${ref}.eq.true,${ref}.eq.1,${ref}.eq.True)`
      : `or(${ref}.is.null,${ref}.eq.false,${ref}.eq.0,${ref}.eq.False,${ref}.eq.)`;
  }
  const eq = cleaned.match(/^\{(Asset_4x5_Public_Status|FB_Photo_Status|FB_Photo_Package_Revision|ReviewStatus|Review Status)\}="([^"]*)"$/);
  if (eq) {
    const key = slideField[eq[1]];
    const ref = key.includes(" ") ? `fields->>${JSON.stringify(key)}` : `fields->>${key}`;
    return `${ref}.eq.${eq[2]}`;
  }
  const blank = cleaned.match(/^\{(Asset_4x5_Public_URL|FB_Photo_ID|Asset_4x5_Public_Status)\}=BLANK\(\)$/);
  if (blank) return `or(fields->>${blank[1]}.is.null,fields->>${blank[1]}.eq.)`;
  const nonempty = cleaned.match(/^\{(Asset_4x5_Public_URL|FB_Photo_ID)\}!=BLANK\(\)$/);
  if (nonempty) return `and(fields->>${nonempty[1]}.not.is.null,fields->>${nonempty[1]}.neq.)`;
  // P020-2 media cadence — voiceover bag lives on the typed voiceover jsonb.
  const voiceEq = cleaned.match(/^\{Slide_Voiceover_Status\}="([^"]*)"$/);
  if (voiceEq) return `voiceover->>status.eq.${encodeDeskFilterValue(voiceEq[1])}`;
  const voicePresent = cleaned.match(
    /^\{(Slide_Voiceover_Text|Slide_Voice_ID|Studio_Voice_Prep_Request_ID)\}(?:!=""|!=BLANK\(\))$/,
  );
  if (voicePresent) {
    const col = {
      Slide_Voiceover_Text: "text",
      Slide_Voice_ID: "voice_id",
      Studio_Voice_Prep_Request_ID: "prep_request_id",
    }[voicePresent[1]];
    return `and(voiceover->>${col}.not.is.null,voiceover->>${col}.neq.)`;
  }
  const voiceBlank = cleaned.match(
    /^\{(Slide_Voiceover_Text|Slide_Voice_ID|Studio_Voice_Prep_Request_ID|Slide_Voiceover_URL)\}(?:=BLANK\(\)|="")$/,
  );
  if (voiceBlank) {
    const col = {
      Slide_Voiceover_Text: "text",
      Slide_Voice_ID: "voice_id",
      Studio_Voice_Prep_Request_ID: "prep_request_id",
      Slide_Voiceover_URL: "url",
    }[voiceBlank[1]];
    return `or(voiceover->>${col}.is.null,voiceover->>${col}.eq.)`;
  }
  return null;
}

async function readSlideRows(env, formula, limit, offset, viewName = "") {
  const viewFilter = viewName ? (SLIDES_SIDE_VIEW_FILTERS[viewName] || null) : null;
  if (viewName && !viewFilter) return null;
  const translated = formula ? slideFormulaFilter(formula) : null;
  if (formula && !translated) return null;
  if (!translated && !viewFilter) return null;
  const andParts = [viewFilter, translated].filter(Boolean);
  const andClause = andParts.length === 1 ? andParts[0] : `and(${andParts.join(",")})`;
  const select = "airtable_record_id,current_order,deleted_from_carousel,ig_child_container_id,voiceover,creative_directives,fields";
  const rows = await supabaseRest(
    env,
    `carousel_slides?select=${select}`
      + `&order=current_order.asc.nullslast&limit=${limit}&offset=${offset}`
      + `&and=(${andClause})`,
  );
  if (!Array.isArray(rows)) return null;
  return rows.map(airtableShapedCarouselSlide).filter((row) => row?.id);
}

const OUTPUT_SIDE_EQ_FIELDS = {
  Platform: "platform",
  Publish_Status: "publish_status",
  Output_Status: "output_status",
  Review_Status: "review_status",
  Render_Status: "render_status",
  YouTube_Stage: "youtube_stage",
  Platform_Output_Type: "platform_output_type",
  Studio_Output_Type: "studio_output_type",
  Format: "format",
  FB_Publish_Status: "fb_publish_status",
  FB_Slideshow_Status: "error_messages->>FB_Slideshow_Status",
  TikTok_Draft_Status: "tiktok_draft_status",
  IG_Story_Status: "error_messages->>IG_Story_Status",
  IG_Carousel_Status: "ig_carousel_status",
  // AP4R parent-publishing reconcile — stage lives in the lean bag.
  IG_Carousel_Error_Stage: "error_messages->>IG_Carousel_Error_Stage",
  Asset_Selection_Status: "error_messages->>Asset_Selection_Status",
  Asset_Need_Status: "error_messages->>Asset_Need_Status",
  Timing_Status: "error_messages->>Timing_Status",
  Publish_Error_Stage: "error_messages->>Publish_Error_Stage",
  Remotion_Job_ID: "remotion_job_id",
  Final_File_Storage_Status: "error_messages->>Final_File_Storage_Status",
  Publish_Method: "publish_method",
  // QA-IG-STALE-UPLOAD lock owner eq.
  Publish_Locked_By: "error_messages->>Publish_Locked_By",
  YouTube_Package_Status: "error_messages->>YouTube_Package_Status",
  YouTube_Upload_Status: "error_messages->>YouTube_Upload_Status",
  YouTube_Processing_Status: "error_messages->>YouTube_Processing_Status",
  // YTS package / privacy leaf — bag-only (no typed column).
  YouTube_Privacy_Status: "error_messages->>YouTube_Privacy_Status",
  Manual_Completion_Status: "error_messages->>Manual_Completion_Status",
  Music_Status: "error_messages->>Music_Status",
};

const OUTPUT_SIDE_BOOL_FIELDS = {
  Do_Not_Publish: "do_not_publish",
  Publish_Retry_Eligible: "publish_retry_eligible",
  Auto_Publish_Enabled: "auto_publish_enabled",
  Manual_Fallback_Required: "error_messages->>Manual_Fallback_Required",
  Studio_Render_Review_Hold_Active: "error_messages->>Studio_Render_Review_Hold_Active",
};

const OUTPUT_SIDE_BLANK_FIELDS = {
  Test_Run_ID: "test_run_id",
  Remotion_Job_ID: "remotion_job_id",
  Final_File_URL: "final_file_url",
  Published_At: "published_at",
  Publish_Next_Retry_At: "publish_next_retry_at",
  YouTube_Video_ID: "error_messages->>YouTube_Video_ID",
  // YTS1/YTP1 light cron — job id lives in the lean bag, not a typed column.
  YouTube_Upload_Job_ID: "error_messages->>YouTube_Upload_Job_ID",
  Platform_Post_URL: "platform_post_url",
  Manual_Published_URL: "error_messages->>Manual_Published_URL",
  Studio_Render_Review_Hold_ID: "error_messages->>Studio_Render_Review_Hold_ID",
  Studio_Render_Review_Session_ID: "error_messages->>Studio_Render_Review_Session_ID",
  // Typed column never existed; densify stores the Graph id in the bag.
  Platform_Post_ID: "error_messages->>Platform_Post_ID",
  FB_Slideshow_Meta_Video_ID: "error_messages->>FB_Slideshow_Meta_Video_ID",
  FB_Slideshow_Status: "error_messages->>FB_Slideshow_Status",
  IG_Story_Status: "error_messages->>IG_Story_Status",
  // AP1-IGS light cron — container/post ids are bag fields.
  IG_Story_Container_ID: "error_messages->>IG_Story_Container_ID",
  IG_Story_Post_ID: "error_messages->>IG_Story_Post_ID",
  IG_Carousel_Status: "ig_carousel_status",
  // AP4R/AP5C — published media id is bag-only (no typed column).
  // Parent ID is a bag field (not a typed column): needed by AP3C/AP3P/AP4C.
  IG_Carousel_Parent_Container_ID: "error_messages->>IG_Carousel_Parent_Container_ID",
  IG_Carousel_Published_Media_ID: "error_messages->>IG_Carousel_Published_Media_ID",
  Content_Item: "content_item_airtable_id",
  Render_Status: "render_status",
  Asset_Selection_Status: "error_messages->>Asset_Selection_Status",
  Composition_ID: "error_messages->>Composition_ID",
  Output_Filename: "output_filename",
  Scheduled_Post_Date: "scheduled_post_date",
  // Prefer text mirror so empty jsonb `{}` does not count as present.
  Selected_Assets_JSON: "selected_assets_text",
  Render_Clip_List_JSON: "render_clip_list",
  Remotion_Status_URL: "error_messages->>Remotion_Status_URL",
  Studio_Publish_Dispatch_At: "error_messages->>Studio_Publish_Dispatch_At",
  Studio_Publish_Dispatch_Count: "error_messages->>Studio_Publish_Dispatch_Count",
  Last_Publish_Attempt_At: "error_messages->>Last_Publish_Attempt_At",
  IG_Story_Last_Attempt_At: "error_messages->>IG_Story_Last_Attempt_At",
  YouTube_Last_Checked_At: "error_messages->>YouTube_Last_Checked_At",
  FB_Last_Checked_At: "error_messages->>FB_Last_Checked_At",
  // QA approved-past-due — TikTok emailed-handoff exclude leaf.
  TikTok_Draft_Email_Sent_At: "error_messages->>TikTok_Draft_Email_Sent_At",
  // TTD2/TTD3 light cron — delivered + last-checked cooldown.
  TikTok_Draft_Delivered_At: "error_messages->>TikTok_Draft_Delivered_At",
  TikTok_Draft_Last_Checked_At: "error_messages->>TikTok_Draft_Last_Checked_At",
  // FBS photo-id package leaf — bag-only.
  FB_Photo_IDs_JSON: "error_messages->>FB_Photo_IDs_JSON",
  YouTube_Privacy_Status: "error_messages->>YouTube_Privacy_Status",
  // Render-heal / VO copy — densifies into render_heal_fields jsonb.
  Voiceover_URL: "render_heal_fields->>Voiceover_URL",
  // Insights due scan + R4 token selector — bag-only clocks / request ids.
  Insights_Next_Sync_At: "error_messages->>Insights_Next_Sync_At",
  Studio_Render_Request_ID: "error_messages->>Studio_Render_Request_ID",
  // QA-IG-STALE-UPLOAD formula leaves — bag lock/start clocks.
  Publish_Locked_By: "error_messages->>Publish_Locked_By",
  Publish_Locked_At: "error_messages->>Publish_Locked_At",
  Publish_Started_At: "error_messages->>Publish_Started_At",
  Timing_Status: "error_messages->>Timing_Status",
  Music_URL: "error_messages->>Music_URL",
  Selected_Music_URL: "error_messages->>Selected_Music_URL",
  Production_Request_Output: "production_request_output_text",
  Review_Email_Sent_At: "error_messages->>Review_Email_Sent_At",
  Review_Status: "review_status",
  Studio_Preview_URL: "studio_preview_url",
  Thumbnail_URL: "thumbnail_url",
  Output_Caption: "output_caption",
  Render_Server_URL: "error_messages->>Render_Server_URL",
  Remotion_Props_JSON: "remotion_props_text",
  Output_URL: "error_messages->>Output_URL",
  Final_File_ID: "error_messages->>Final_File_ID",
  Asset_Selection_Attempt_Count: "error_messages->>Asset_Selection_Attempt_Count",
  Asset_Selection_Next_Retry_At: "error_messages->>Asset_Selection_Next_Retry_At",
  Asset_Need_Status: "error_messages->>Asset_Need_Status",
  Publish_Status: "publish_status",
  Publish_Method: "publish_method", // #4038/6863 blank IGS
  TikTok_Draft_Status: "tiktok_draft_status",
  FB_Publish_Status: "fb_publish_status",
  Publish_Error_Stage: "error_messages->>Publish_Error_Stage",
  Publish_Asset_URL: "publish_asset_url",
  FB_Slideshow_Public_URL: "error_messages->>FB_Slideshow_Public_URL",
  Studio_Scheduled_At: "studio_scheduled_at",
  YouTube_Scheduled_Publish_At: "youtube_scheduled_publish_at",
  IG_Carousel_Parent_Container_ID: "error_messages->>IG_Carousel_Parent_Container_ID",
  Remotion_Error_Message: "error_messages->>Remotion_Error_Message",
  Output_Status: "output_status",
  TikTok_Draft_Publish_ID: "error_messages->>TikTok_Draft_Publish_ID",
  Publish_Error_Message: "error_messages->>Publish_Error_Message",
  IG_Carousel_Error_Message: "error_messages->>IG_Carousel_Error_Message",
  IG_Carousel_Parent_Response_JSON: "error_messages->>IG_Carousel_Parent_Response_JSON",
  Platform_Media_ID: "error_messages->>Platform_Media_ID",
  IG_Carousel_Child_Count: "ig_carousel_child_count",
  Final_File_Error_Message: "error_messages->>Final_File_Error_Message",
  Music_Error_Message: "error_messages->>Music_Error_Message",
  FB_Slideshow_Error_Message: "error_messages->>FB_Slideshow_Error_Message",
  YouTube_Error_Message: "error_messages->>YouTube_Error_Message",
  YouTube_Processing_Failure_Reason: "error_messages->>YouTube_Processing_Failure_Reason",
  YouTube_Rejection_Reason: "error_messages->>YouTube_Rejection_Reason",
};

/** Text fields that support FIND("needle",{Field}&"") / >0 substring probes. */
const OUTPUT_SIDE_FIND_FIELDS = {
  Thumbnail_URL: "thumbnail_url",
  Output_Caption: "output_caption",
  Studio_Preview_URL: "studio_preview_url",
  Final_File_URL: "final_file_url",
  Remotion_Status_URL: "error_messages->>Remotion_Status_URL",
  Render_Server_URL: "error_messages->>Render_Server_URL",
  Output_URL: "error_messages->>Output_URL",
  Selected_Assets_JSON: "selected_assets_text",
  Render_Clip_List_JSON: "render_clip_list_text",
  Remotion_Props_JSON: "remotion_props_text",
  Remotion_Error_Message: "error_messages->>Remotion_Error_Message",
  Studio_Publish_Dispatch_Note: "error_messages->>Studio_Publish_Dispatch_Note",
  Publish_Error_Stage: "error_messages->>Publish_Error_Stage",
  Studio_Output_Type: "studio_output_type",
  Format: "format",
  Platform_Output_Type: "platform_output_type",
  Publish_Error_Message: "error_messages->>Publish_Error_Message",
  YouTube_Error_Message: "error_messages->>YouTube_Error_Message",
  IG_Carousel_Error_Message: "error_messages->>IG_Carousel_Error_Message",
  Output_Status: "output_status",
  Render_Status: "render_status",
  Publish_Status: "publish_status",
  Asset_Selection_Status: "error_messages->>Asset_Selection_Status",
  IG_Carousel_Status: "error_messages->>IG_Carousel_Status",
  TikTok_Draft_Status: "tiktok_draft_status",
  FB_Publish_Status: "fb_publish_status",
  FB_Slideshow_Status: "error_messages->>FB_Slideshow_Status",
  YouTube_Package_Status: "error_messages->>YouTube_Package_Status",
  YouTube_Upload_Status: "error_messages->>YouTube_Upload_Status",
  YouTube_Processing_Status: "error_messages->>YouTube_Processing_Status",
  // QA-IG-STALE-UPLOAD guard-refusal note needle.
  Output_Notes: "error_messages->>Output_Notes",
  // Meta 368 / QA-1050 hold markers densify into the notes bag.
  Studio_Output_Notes: "error_messages->>Studio_Output_Notes",
};

function outputSideTextColumn(field) {
  return OUTPUT_SIDE_FIND_FIELDS[field] || OUTPUT_SIDE_EQ_FIELDS[field] || null;
}

/** Cadence Output views Worker probes without filterByFormula trees. */
const OUTPUT_SIDE_VIEW_FILTERS = {
  "R5 - Rendering Jobs to Poll":
    "and(render_status.eq.Rendering,"
    + "and(error_messages->>Remotion_Status_URL.not.is.null,error_messages->>Remotion_Status_URL.neq.),"
    + "or(final_file_url.is.null,final_file_url.eq.))",
  viwNRXKHf0xX2GVDW:
    "and(render_status.eq.Rendering,"
    + "and(error_messages->>Remotion_Status_URL.not.is.null,error_messages->>Remotion_Status_URL.neq.),"
    + "or(final_file_url.is.null,final_file_url.eq.))",
  "R2B - Retry Asset Selection":
    "and(or(do_not_publish.is.null,do_not_publish.eq.false),"
    + "content_item_airtable_id.not.is.null,"
    + "output_status.eq.Ready%20for%20Review,"
    + "error_messages->>Asset_Selection_Status.in.(Partial%20Match,Selection%20Error),"
    + "error_messages->>Asset_Need_Status.in.(Sent%20to%20Team,Partially%20Fulfilled,Fulfilled),"
    + "or(error_messages->>Asset_Selection_Attempt_Count.is.null,"
    + "error_messages->>Asset_Selection_Attempt_Count.lt.5),"
    + "or(error_messages->>Asset_Selection_Next_Retry_At.is.null,"
    + "error_messages->>Asset_Selection_Next_Retry_At.eq.,"
    + "error_messages->>Asset_Selection_Next_Retry_At.lte.now()),"
    + "or(render_status.is.null,render_status.eq.),"
    + "or(render_clip_list.is.null,render_clip_list.eq.),"
    + "or(remotion_props_text.is.null,remotion_props_text.eq.),"
    + "or(error_messages->>Output_URL.is.null,error_messages->>Output_URL.eq.),"
    + "or(final_file_url.is.null,final_file_url.eq.),"
    + "or(error_messages->>Final_File_ID.is.null,error_messages->>Final_File_ID.eq.),"
    + "format.in.(Vertical%20Short%20Video,Story))",
};

/** Cadence Content views (runner snapshot, PostgREST-ready). */
const CONTENT_SIDE_VIEW_FILTERS = {
  "P1 - Ready for Package Generation":
    "and(or(content_status.eq.Idea%20Approved,content_status.eq.Ready%20for%20Script),"
    + "and(content_title.not.is.null,content_title.neq.),"
    + "and(extras->>Idea_Summary.not.is.null,extras->>Idea_Summary.neq.),"
    + "content_profile_id.not.is.null,"
    + "and(extras->>Source_Candidate.not.is.null,extras->>Source_Candidate.neq.),"
    + "or(extras->>Do_Not_Produce.is.null,extras->>Do_Not_Produce.eq.false),"
    + "or(extras->>Script.is.null,extras->>Script.eq.),"
    + "or(extras->>Voiceover_Script.is.null,extras->>Voiceover_Script.eq.),"
    + "or(extras->>Caption.is.null,extras->>Caption.eq.),"
    + "or(extras->>Hashtags.is.null,extras->>Hashtags.eq.),"
    + "or(extras->>Thumbnail_Concept.is.null,extras->>Thumbnail_Concept.eq.),"
    + "or(extras->>Thumbnail_Prompt.is.null,extras->>Thumbnail_Prompt.eq.),"
    + "or(or(extras->>Script.is.null,extras->>Script.eq.),"
    + "extras->>Script_Status.eq.Not%20Started,extras->>Script_Status.eq.Ready))",
  // Airtable Meta snapshot of viwT0B4SmJLL1qPlp.
  viwT0B4SmJLL1qPlp:
    "and(extras->>Content_Type.eq.Carousel,"
    + "extras->>Render_Status.in.(Not%20Ready,Ready%20for%20Scene%20Planning),"
    + "or(extras->>Do_Not_Produce.is.null,extras->>Do_Not_Produce.eq.false),"
    + "and(extras->>Carousel_Image_Mode.not.is.null,extras->>Carousel_Image_Mode.neq.),"
    + "and(extras->>Carousel_Slide_Count.not.is.null,extras->>Carousel_Slide_Count.neq.),"
    + "and(extras->Carousel_Target_Platforms.not.is.null,"
    + "extras->>Carousel_Target_Platforms.neq.,"
    + "extras->>Carousel_Target_Platforms.neq.[]),"
    + "or(extras->\"Carousel Slides\".is.null,"
    + "extras->>\"Carousel Slides\".eq.,"
    + "extras->>\"Carousel Slides\".eq.[]),"
    + "content_status.in.(Ready%20for%20Voiceover,Script%20Generated,Needs%20Assets,Thumbnail%20Ready))",
};
CONTENT_SIDE_VIEW_FILTERS["C1 - Ready for Carousel Planning"] = CONTENT_SIDE_VIEW_FILTERS.viwT0B4SmJLL1qPlp;

// PostgREST timestamp columns cannot be compared with an empty string.
// A failed Published_At != "" filter made Post Insights return zero posts and
// prevented the scheduled first-party analytics sweep from reaching due rows.
const OUTPUT_SIDE_TIMESTAMP_COLUMNS = new Set([
  "published_at", "scheduled_post_date", "studio_scheduled_at",
  "youtube_scheduled_publish_at", "publish_next_retry_at",
  "ig_carousel_next_retry_at",
]);
function outputSideBlankFilter(column) {
  if (OUTPUT_SIDE_TIMESTAMP_COLUMNS.has(column)) return `${column}.is.null`;
  return `or(${column}.is.null,${column}.eq.)`;
}

function outputSideLeafFilter(cleaned) {
  // Airtable formula field mirrored by platform_outputs_pipeline_open_idx.
  if (cleaned === "{Studio_Pipeline_Open}=1") {
    return "and(do_not_publish.eq.false,or(test_run_id.is.null,test_run_id.eq.),"
      + "output_status.neq.Published,output_status.neq.Cancelled)";
  }
  const recordId = cleaned.match(/^RECORD_ID\(\)="(rec[A-Za-z0-9]{14})"$/);
  if (recordId) return `airtable_record_id.eq.${recordId[1]}`;
  // Schedule-regen / repair occupancy: LOWER({Platform})="instagram".
  const lowerPlatform = cleaned.match(/^LOWER\(\{Platform\}\)="([^"]*)"$/);
  if (lowerPlatform) {
    const raw = String(lowerPlatform[1] || "").trim();
    if (raw && !/[,()*]/.test(raw)) {
      return `platform.ilike.${encodeDeskFilterValue(raw)}`;
    }
  }
  const outputId = cleaned.match(/^\{Output_ID\}=(\d+)$/);
  if (outputId) return `output_number.eq.${outputId[1]}`;
  const outputIdGte = cleaned.match(/^\{Output_ID\}>=(\d+)$/);
  if (outputIdGte) return `output_number.gte.${outputIdGte[1]}`;
  const outputIdGt = cleaned.match(/^\{Output_ID\}>(\d+)$/);
  if (outputIdGt) return `output_number.gt.${outputIdGt[1]}`;
  // FIND(",123,",","&ARRAYJOIN({Content_Item})&",") — padded content number.
  const contentNumber = cleaned.match(
    /^FIND\((["']),(\d+),\1,\1,\1&ARRAYJOIN\(\{Content_Item\}\)&\1,\1\)(?:>0)?$/,
  );
  if (contentNumber) return `content_number.eq.${contentNumber[2]}`;
  // Double- or single-quoted rec FIND; optional ARRAYJOIN&"" suffix (Worker variants).
  const contentRec = cleaned.match(
    /^FIND\((["'])(rec[A-Za-z0-9]{14})\1,ARRAYJOIN\(\{Content_Item\}\)(?:&"")?\)(?:>0)?$/,
  );
  if (contentRec) return `content_item_airtable_id.eq.${contentRec[2]}`;
  // Music override link on Platform Outputs (error_messages bag).
  const musicOverride = cleaned.match(
    /^FIND\((["'])(rec[A-Za-z0-9]{14})\1,ARRAYJOIN\(\{Selected_Music_Asset_Override\}\)(?:&"")?\)(?:>0)?$/,
  );
  if (musicOverride) {
    const id = musicOverride[2];
    const cs = `error_messages->Selected_Music_Asset_Override.cs.${encodeURIComponent(JSON.stringify([id]))}`;
    const textLike = `error_messages->>Selected_Music_Asset_Override.ilike.*${id}*`;
    return `or(${cs},${textLike})`;
  }
  // FIND(',rec…,',','&ARRAYJOIN({Production_Request_Output})&',')
  const requestOutPad = cleaned.match(
    /^FIND\((["']),(rec[A-Za-z0-9]{14}),\1,\1,\1&ARRAYJOIN\(\{Production_Request_Output\}\)&\1,\1\)(?:>0)?$/,
  );
  if (requestOutPad) return `production_request_output_text.like.*${requestOutPad[2]}*`;
  const requestOut = cleaned.match(
    /^FIND\((["'])(rec[A-Za-z0-9]{14})\1,ARRAYJOIN\(\{Production_Request_Output\}\)(?:&"")?\)(?:>0)?$/,
  );
  if (requestOut) return `production_request_output_text.like.*${requestOut[2]}*`;
  // Substring FIND on typed/bag text fields (bare FIND is truthy when >0).
  const findText = cleaned.match(
    /^FIND\("([^"]+)",\{([A-Za-z0-9_]+)\}(?:&"")?\)(?:>0|=0)?$/,
  );
  if (findText && outputSideTextColumn(findText[2])) {
    const needle = findText[1];
    if (needle && !/[,()*"]/.test(needle)) {
      const col = outputSideTextColumn(findText[2]);
      const like = `${col}.like.*${needle}*`;
      if (cleaned.endsWith("=0")) {
        return `or(${col}.is.null,${col}.eq.,${col}.not.like.*${needle}*)`;
      }
      return like;
    }
  }
  // Case-insensitive FIND via UPPER({Field}&"").
  const findUpper = cleaned.match(
    /^FIND\("([^"]+)",UPPER\(\{([A-Za-z0-9_]+)\}(?:&"")?\)\)(?:>0|=0)?$/,
  );
  if (findUpper && outputSideTextColumn(findUpper[2])) {
    const needle = findUpper[1];
    if (needle && !/[,()*"]/.test(needle)) {
      const col = outputSideTextColumn(findUpper[2]);
      const like = `${col}.ilike.*${needle}*`;
      if (cleaned.endsWith("=0")) {
        return `or(${col}.is.null,${col}.eq.,${col}.not.ilike.*${needle}*)`;
      }
      return like;
    }
  }
  // Case-insensitive FIND via LOWER({Field}&"") — QA home failure status scan.
  const findLower = cleaned.match(
    /^FIND\("([^"]+)",LOWER\(\{([A-Za-z0-9_]+)\}(?:&"")?\)\)(?:>0|=0)?$/,
  );
  if (findLower && outputSideTextColumn(findLower[2])) {
    const needle = findLower[1];
    if (needle && !/[,()*"]/.test(needle)) {
      const col = outputSideTextColumn(findLower[2]);
      const like = `${col}.ilike.*${needle}*`;
      if (cleaned.endsWith("=0")) {
        return `or(${col}.is.null,${col}.eq.,${col}.not.ilike.*${needle}*)`;
      }
      return like;
    }
  }
  const notBool = cleaned.match(/^NOT\(\{([A-Za-z0-9_]+)\}\)$/);
  if (notBool && OUTPUT_SIDE_BOOL_FIELDS[notBool[1]]) {
    const col = OUTPUT_SIDE_BOOL_FIELDS[notBool[1]];
    return `or(${col}.is.null,${col}.eq.false)`;
  }
  const notEq = cleaned.match(/^NOT\(\{([A-Za-z0-9_]+)\}="([^"]*)"\)$/);
  if (notEq && OUTPUT_SIDE_EQ_FIELDS[notEq[1]]) {
    return `${OUTPUT_SIDE_EQ_FIELDS[notEq[1]]}.neq.${encodeDeskFilterValue(notEq[2])}`;
  }
  const blank = cleaned.match(/^\{([A-Za-z0-9_]+)\}=BLANK\(\)$/);
  // Checkbox BLANK() means unset/false (Airtable checkbox unset). Place Reviews
  // discover uses OR({Do_Not_Publish}=BLANK(),{Do_Not_Publish}=0); without this
  // leaf the whole AND tree returns null and every scan hits Airtable.
  if (blank && OUTPUT_SIDE_BOOL_FIELDS[blank[1]]) {
    const col = OUTPUT_SIDE_BOOL_FIELDS[blank[1]];
    return `or(${col}.is.null,${col}.eq.false)`;
  }
  if (blank && OUTPUT_SIDE_BLANK_FIELDS[blank[1]]) {
    return outputSideBlankFilter(OUTPUT_SIDE_BLANK_FIELDS[blank[1]]);
  }
  const notBlank = cleaned.match(/^\{([A-Za-z0-9_]+)\}!=BLANK\(\)$/);
  if (notBlank && OUTPUT_SIDE_BOOL_FIELDS[notBlank[1]]) {
    return `${OUTPUT_SIDE_BOOL_FIELDS[notBlank[1]]}.eq.true`;
  }
  if (notBlank && OUTPUT_SIDE_BLANK_FIELDS[notBlank[1]]) {
    const col = OUTPUT_SIDE_BLANK_FIELDS[notBlank[1]];
    if (OUTPUT_SIDE_TIMESTAMP_COLUMNS.has(col)) return `${col}.not.is.null`;
    return `and(${col}.not.is.null,${col}.neq.)`;
  }
  const empty = cleaned.match(/^\{([A-Za-z0-9_]+)\}=""$/);
  if (empty && OUTPUT_SIDE_BLANK_FIELDS[empty[1]]) {
    return outputSideBlankFilter(OUTPUT_SIDE_BLANK_FIELDS[empty[1]]);
  }
  const notEmpty = cleaned.match(/^\{([A-Za-z0-9_]+)\}!=""$/);
  if (notEmpty && OUTPUT_SIDE_BLANK_FIELDS[notEmpty[1]]) {
    const col = OUTPUT_SIDE_BLANK_FIELDS[notEmpty[1]];
    if (OUTPUT_SIDE_TIMESTAMP_COLUMNS.has(col)) return `${col}.not.is.null`;
    // jsonb clip lists have no text mirror; presence is non-null.
    if (col === "render_clip_list" || col === "selected_assets") {
      return `${col}.not.is.null`;
    }
    return `and(${col}.not.is.null,${col}.neq.)`;
  }
  const boolEq = cleaned.match(/^\{([A-Za-z0-9_]+)\}=([01])$/);
  if (boolEq && OUTPUT_SIDE_BOOL_FIELDS[boolEq[1]]) {
    return `${OUTPUT_SIDE_BOOL_FIELDS[boolEq[1]]}.eq.${boolEq[2] === "1" ? "true" : "false"}`;
  }
  const boolTrueFalse = cleaned.match(/^\{([A-Za-z0-9_]+)\}=(TRUE|FALSE)\(\)$/);
  if (boolTrueFalse && OUTPUT_SIDE_BOOL_FIELDS[boolTrueFalse[1]]) {
    return `${OUTPUT_SIDE_BOOL_FIELDS[boolTrueFalse[1]]}.eq.${boolTrueFalse[2] === "TRUE" ? "true" : "false"}`;
  }
  const eq = cleaned.match(/^\{([A-Za-z0-9_]+)\}="([^"]*)"$/);
  if (eq && OUTPUT_SIDE_EQ_FIELDS[eq[1]]) {
    return `${OUTPUT_SIDE_EQ_FIELDS[eq[1]]}.eq.${encodeDeskFilterValue(eq[2])}`;
  }
  const neq = cleaned.match(/^\{([A-Za-z0-9_]+)\}!="([^"]*)"$/);
  if (neq && OUTPUT_SIDE_EQ_FIELDS[neq[1]]) {
    return `${OUTPUT_SIDE_EQ_FIELDS[neq[1]]}.neq.${encodeDeskFilterValue(neq[2])}`;
  }
  const gtNum = cleaned.match(/^\{([A-Za-z0-9_]+)\}>(\d+)$/);
  if (gtNum && gtNum[1] === "Render_Total_Frames") {
    return `render_total_frames.gt.${gtNum[2]}`;
  }
  if (gtNum && gtNum[1] === "IG_Carousel_Child_Count") {
    return `ig_carousel_child_count.gt.${gtNum[2]}`;
  }
  if (gtNum && gtNum[1] === "Selected_Clip_Count") {
    return `selected_clip_count.gt.${gtNum[2]}`;
  }
  if (gtNum && gtNum[1] === "Output_ID") {
    return `output_number.gt.${gtNum[2]}`;
  }
  // LEN({Field}&"")=N — exact text length via LIKE single-char wildcards.
  const lenEq = cleaned.match(/^LEN\(\{([A-Za-z0-9_]+)\}(?:&"")?\)=(\d+)$/);
  if (lenEq && OUTPUT_SIDE_BLANK_FIELDS[lenEq[1]]) {
    const n = Number(lenEq[2]);
    if (Number.isFinite(n) && n >= 1 && n <= 64) {
      const col = OUTPUT_SIDE_BLANK_FIELDS[lenEq[1]];
      const pattern = "_".repeat(n);
      return `and(${col}.not.is.null,${col}.neq.,${col}.like.${pattern})`;
    }
  }
  // Bare checkbox truthy: {Do_Not_Publish} inside nested AND (OPS review).
  const boolTruthy = cleaned.match(/^\{([A-Za-z0-9_]+)\}$/);
  if (boolTruthy && OUTPUT_SIDE_BOOL_FIELDS[boolTruthy[1]]) {
    return `${OUTPUT_SIDE_BOOL_FIELDS[boolTruthy[1]]}.eq.true`;
  }
  const ltNum = cleaned.match(/^\{([A-Za-z0-9_]+)\}<(\d+)$/);
  if (ltNum && OUTPUT_SIDE_BLANK_FIELDS[ltNum[1]]) {
    return `${OUTPUT_SIDE_BLANK_FIELDS[ltNum[1]]}.lt.${ltNum[2]}`;
  }
  const beforeNow = cleaned.match(/^IS_BEFORE\(\{Publish_Next_Retry_At\},NOW\(\)\)$/);
  if (beforeNow) return "publish_next_retry_at.lte.now()";
  const beforeSched = cleaned.match(/^IS_BEFORE\(\{Scheduled_Post_Date\},NOW\(\)\)$/);
  if (beforeSched) return "scheduled_post_date.lte.now()";
  // Insights due scan: bag ISO clock vs NOW().
  const beforeInsights = cleaned.match(/^IS_BEFORE\(\{Insights_Next_Sync_At\},NOW\(\)\)$/);
  if (beforeInsights) return "error_messages->>Insights_Next_Sync_At.lte.now()";
  // R2B / asset-selection retry due clock.
  const beforeAssetRetry = cleaned.match(/^IS_BEFORE\(\{Asset_Selection_Next_Retry_At\},NOW\(\)\)$/);
  if (beforeAssetRetry) return "error_messages->>Asset_Selection_Next_Retry_At.lte.now()";
  // Bag datetime cutoff: IS_BEFORE({Field},"ISO") for mapped blank fields.
  const beforeBagIso = cleaned.match(/^IS_BEFORE\(\{([A-Za-z0-9_]+)\},"([^"]+)"\)$/);
  if (beforeBagIso && OUTPUT_SIDE_BLANK_FIELDS[beforeBagIso[1]]
    && beforeBagIso[1] !== "Scheduled_Post_Date"
    && beforeBagIso[1] !== "Publish_Next_Retry_At") {
    return `${OUTPUT_SIDE_BLANK_FIELDS[beforeBagIso[1]]}.lt.${encodeDeskFilterValue(beforeBagIso[2])}`;
  }
  // Past-due census clock: IS_BEFORE({Scheduled_Post_Date},"ISO").
  const beforeSchedIso = cleaned.match(/^IS_BEFORE\(\{Scheduled_Post_Date\},"([^"]+)"\)$/);
  if (beforeSchedIso) {
    return `scheduled_post_date.lt.${encodeDeskFilterValue(beforeSchedIso[1])}`;
  }
  // Schedule grid / regen windows: IS_AFTER/IS_BEFORE({Field}, DATETIME_PARSE("ISO")).
  const afterSchedParse = cleaned.match(
    /^IS_AFTER\(\{([A-Za-z0-9_]+)\},DATETIME_PARSE\("([^"]+)"\)\)$/,
  );
  if (afterSchedParse && OUTPUT_SIDE_BLANK_FIELDS[afterSchedParse[1]]) {
    return `${OUTPUT_SIDE_BLANK_FIELDS[afterSchedParse[1]]}.gt.${encodeDeskFilterValue(afterSchedParse[2])}`;
  }
  const beforeSchedParse = cleaned.match(
    /^IS_BEFORE\(\{([A-Za-z0-9_]+)\},DATETIME_PARSE\("([^"]+)"\)\)$/,
  );
  if (beforeSchedParse && OUTPUT_SIDE_BLANK_FIELDS[beforeSchedParse[1]]) {
    return `${OUTPUT_SIDE_BLANK_FIELDS[beforeSchedParse[1]]}.lt.${encodeDeskFilterValue(beforeSchedParse[2])}`;
  }
  // Engagement / history floors: {Published_At}>="ISO".
  const publishedGte = cleaned.match(/^\{Published_At\}>="([^"]+)"$/);
  if (publishedGte) {
    return `published_at.gte.${encodeDeskFilterValue(publishedGte[1])}`;
  }
  // Asset Manager published-library day leaves (OR-composed by formula trees).
  const publishedSameDay = cleaned.match(
    /^IS_SAME\(\{Published_At\},DATETIME_PARSE\("(\d{4}-\d{2}-\d{2})"\),"day"\)$/,
  );
  if (publishedSameDay) {
    const day = publishedSameDay[1];
    const [y, m, d] = day.split("-").map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    const nextDay = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
    return `and(published_at.gte.${day},published_at.lt.${nextDay})`;
  }
  const publishedAfterDay = cleaned.match(
    /^IS_AFTER\(\{Published_At\},DATETIME_PARSE\("(\d{4}-\d{2}-\d{2})"\)\)$/,
  );
  if (publishedAfterDay) {
    return `published_at.gt.${publishedAfterDay[1]}`;
  }
  const publishedBeforeDay = cleaned.match(
    /^IS_BEFORE\(\{Published_At\},DATETIME_PARSE\("(\d{4}-\d{2}-\d{2})"\)\)$/,
  );
  if (publishedBeforeDay) {
    return `published_at.lt.${publishedBeforeDay[1]}`;
  }
  // Published-library search: FIND(needle, LOWER(CONCATENATE(title/platform/...))).
  // compactFormula collapses "' '" separators to '' inside CONCATENATE.
  const publishedSearch = cleaned.match(
    /^FIND\("([^"]+)",LOWER\(CONCATENATE\(\{Output_Title\},' ',\{Platform\},' ',\{Platform_Output_Type\},' ',\{Studio_Output_Type\},' ',\{Output_Filename\}\)\)\)$/,
  );
  if (publishedSearch) {
    const needle = publishedSearch[1];
    if (needle && !/[,()*"]/.test(needle) && needle.length <= 80) {
      const like = encodeDeskFilterValue(`*${needle}*`);
      return `or(output_title.ilike.${like},platform.ilike.${like},platform_output_type.ilike.${like},studio_output_type.ilike.${like},output_filename.ilike.${like})`;
    }
  }
  // Fresh-row windows: IS_AFTER(CREATED_TIME(), DATETIME_PARSE("ISO")).
  const createdAfter = cleaned.match(
    /^IS_AFTER\(CREATED_TIME\(\),\s*DATETIME_PARSE\("([^"]+)"\)\)$/,
  );
  if (createdAfter) {
    return `created_at.gt.${encodeDeskFilterValue(createdAfter[1])}`;
  }
  // TikTok inbox lead: due up to N minutes before Scheduled_Post_Date.
  const beforeLead = cleaned.match(
    /^IS_BEFORE\(\{Scheduled_Post_Date\},DATEADD\(NOW\(\),(\d+),'minutes'\)\)$/,
  );
  if (beforeLead) {
    const minutes = Number(beforeLead[1]);
    if (Number.isFinite(minutes) && minutes >= 0 && minutes <= 240) {
      return `scheduled_post_date.lte.${encodeDeskFilterValue(
        new Date(Date.now() + minutes * 60_000).toISOString(),
      )}`;
    }
  }
  // Near-term schedule window: due within N days.
  const beforeDays = cleaned.match(
    /^IS_BEFORE\(\{Scheduled_Post_Date\},DATEADD\(NOW\(\),(\d+),"days"\)\)$/,
  );
  if (beforeDays) {
    const days = Number(beforeDays[1]);
    if (Number.isFinite(days) && days >= 1 && days <= 30) {
      return `scheduled_post_date.lte.${encodeDeskFilterValue(
        new Date(Date.now() + days * 86_400_000).toISOString(),
      )}`;
    }
  }
  // Cooldown: DATETIME_DIFF(NOW(),{Field},"minutes")>=N → Field older than N minutes.
  const diffMin = cleaned.match(
    /^DATETIME_DIFF\(NOW\(\),\{([A-Za-z0-9_]+)\},"minutes"\)>=(\d+)$/,
  );
  if (diffMin && OUTPUT_SIDE_BLANK_FIELDS[diffMin[1]]) {
    const minutes = Number(diffMin[2]);
    if (Number.isFinite(minutes) && minutes >= 0 && minutes <= 1440) {
      const cutoff = new Date(Date.now() - minutes * 60_000).toISOString();
      const col = OUTPUT_SIDE_BLANK_FIELDS[diffMin[1]];
      return `${col}.lte.${encodeDeskFilterValue(cutoff)}`;
    }
  }
  // Stale watchdog: LAST_MODIFIED_TIME older than N minutes → updated_at.
  const lastMod = cleaned.match(
    /^IS_BEFORE\(LAST_MODIFIED_TIME\(\),DATEADD\(NOW\(\),-(\d+),"minutes"\)\)$/,
  );
  if (lastMod) {
    const minutes = Number(lastMod[1]);
    if (Number.isFinite(minutes) && minutes >= 1 && minutes <= 1440) {
      const cutoff = new Date(Date.now() - minutes * 60_000).toISOString();
      return `updated_at.lt.${encodeDeskFilterValue(cutoff)}`;
    }
  }
  return null;
}

/** Test/helper: translate an Output list formula to PostgREST (or null). */
export function translateOutputSideFormula(formula) {
  return outputContentListFilter("output", formula);
}

/** Test/helper: translate a Content list formula to PostgREST (or null). */
export function translateContentSideFormula(formula) {
  return outputContentListFilter("content", formula);
}

export function outputContentListFilter(kind, formula) {
  const cleaned = tightenSideFormula(formula);
  if (!cleaned) return null;
  if (cleaned.startsWith("AND(") && cleaned.endsWith(")")) {
    const parts = splitQueueArgs(cleaned.slice(4, -1));
    if (!parts?.length) return null;
    const filters = [];
    for (const part of parts) {
      const item = outputContentListFilter(kind, part);
      if (!item) return null;
      filters.push(item);
    }
    return filters.length === 1 ? filters[0] : `and(${filters.join(",")})`;
  }
  if (cleaned.startsWith("OR(") && cleaned.endsWith(")")) {
    const parts = splitQueueArgs(cleaned.slice(3, -1));
    if (!parts?.length) return null;
    const filters = [];
    for (const part of parts) {
      const item = outputContentListFilter(kind, part);
      if (!item) return null;
      filters.push(item);
    }
    return filters.length === 1 ? filters[0] : `or(${filters.join(",")})`;
  }
  if (cleaned.startsWith("NOT(") && cleaned.endsWith(")")) {
    // Prefer leaf NOT({bool}) / NOT({field}="x") handlers first.
    if (kind === "output") {
      const leafNot = outputSideLeafFilter(cleaned);
      if (leafNot) return leafNot;
    }
    const inner = outputContentListFilter(kind, cleaned.slice(4, -1));
    if (!inner) return null;
    if (inner.startsWith("and(")) return `not.and${inner.slice(3)}`;
    if (inner.startsWith("or(")) return `not.or${inner.slice(2)}`;
    return `not.${inner}`;
  }
  if (kind === "output") {
    return outputSideLeafFilter(cleaned);
  }
  if (kind === "content") {
    return contentSideLeafFilter(cleaned);
  }
  return null;
}

const CONTENT_SIDE_EQ_FIELDS = {
  Content_Status: "content_status",
  Voiceover_Status: "voiceover_status",
  Primary_Location: "primary_location",
};

const CONTENT_SIDE_BLANK_FIELDS = {
  // LIST sync packs Voiceover_URL into extras; typed column is status only.
  Voiceover_URL: "extras->>Voiceover_URL",
  Voiceover_Status: "voiceover_status",
  Voiceover_Script: "extras->>Voiceover_Script",
  Music_URL: "extras->>Music_URL",
};

const CONTENT_SIDE_FIND_LINK_FIELDS = {
  Preferred_Music_Asset: "extras",
  Selected_Music_Asset: "extras",
  Selected_Music_Asset_Override: "extras",
  Studio_Master_Media_Assets: "extras",
};

function contentSideBlankFilter(column) {
  return `or(${column}.is.null,${column}.eq.)`;
}

function contentSideLeafFilter(cleaned) {
  const recordId = cleaned.match(/^RECORD_ID\(\)="(rec[A-Za-z0-9]{14})"$/);
  if (recordId) return `airtable_record_id.eq.${recordId[1]}`;
  const contentId = cleaned.match(/^\{Content_ID\}=(\d+)$/);
  if (contentId) return `content_number.eq.${contentId[1]}`;
  // content_items has no test_run_id column; treat blank as always-true.
  const blank = cleaned.match(/^\{Test_Run_ID\}=BLANK\(\)$/);
  if (blank) return "id.not.is.null";
  const blankField = cleaned.match(/^\{([A-Za-z0-9_]+)\}=BLANK\(\)$/);
  if (blankField && CONTENT_SIDE_BLANK_FIELDS[blankField[1]]) {
    return contentSideBlankFilter(CONTENT_SIDE_BLANK_FIELDS[blankField[1]]);
  }
  const empty = cleaned.match(/^\{([A-Za-z0-9_]+)\}=""$/);
  if (empty && CONTENT_SIDE_BLANK_FIELDS[empty[1]]) {
    return contentSideBlankFilter(CONTENT_SIDE_BLANK_FIELDS[empty[1]]);
  }
  const notBlank = cleaned.match(/^\{([A-Za-z0-9_]+)\}!=BLANK\(\)$/);
  if (notBlank && CONTENT_SIDE_BLANK_FIELDS[notBlank[1]]) {
    const col = CONTENT_SIDE_BLANK_FIELDS[notBlank[1]];
    return `and(${col}.not.is.null,${col}.neq.)`;
  }
  const notEmpty = cleaned.match(/^\{([A-Za-z0-9_]+)\}!=""$/);
  if (notEmpty && CONTENT_SIDE_BLANK_FIELDS[notEmpty[1]]) {
    const col = CONTENT_SIDE_BLANK_FIELDS[notEmpty[1]];
    return `and(${col}.not.is.null,${col}.neq.)`;
  }
  const eq = cleaned.match(/^\{([A-Za-z0-9_]+)\}="([^"]*)"$/);
  if (eq && CONTENT_SIDE_EQ_FIELDS[eq[1]]) {
    return `${CONTENT_SIDE_EQ_FIELDS[eq[1]]}.eq.${encodeDeskFilterValue(eq[2])}`;
  }
  const neq = cleaned.match(/^\{([A-Za-z0-9_]+)\}!="([^"]*)"$/);
  if (neq && CONTENT_SIDE_EQ_FIELDS[neq[1]]) {
    return `${CONTENT_SIDE_EQ_FIELDS[neq[1]]}.neq.${encodeDeskFilterValue(neq[2])}`;
  }
  const findLink = cleaned.match(
    /^FIND\("(rec[A-Za-z0-9]{14})",ARRAYJOIN\(\{([A-Za-z0-9_]+)\}\)(?:&"")?\)(?:>0)?$/,
  );
  if (findLink && CONTENT_SIDE_FIND_LINK_FIELDS[findLink[2]]) {
    const id = findLink[1];
    const field = findLink[2];
    // Linked rec ids densify into extras as arrays or scalar text.
    const cs = `extras->${field}.cs.${encodeURIComponent(JSON.stringify([id]))}`;
    const text = `extras->>${field}.ilike.*${id}*`;
    return `or(${cs},${text})`;
  }
  return null;
}

/** Rec ids from FIND(..., ARRAYJOIN({Content_Profile})). */
function contentProfileRecIdsFromFormula(formula) {
  return [...compactFormula(formula).matchAll(
    /FIND\("(rec[A-Za-z0-9]{14})",ARRAYJOIN\(\{Content_Profile\}\)(?:&"")?\)/g,
  )].map((match) => match[1]);
}

/**
 * Split AND(...)/bare Content_Profile FIND so the profile scope can resolve to
 * content_profile_id while the remaining leaves stay on the sync translator.
 */
function splitContentProfileScope(formula) {
  const cleaned = compactFormula(formula);
  const ids = contentProfileRecIdsFromFormula(cleaned);
  if (!ids.length) return null;
  if (!cleaned.includes("ARRAYJOIN({Content_Profile})")) return null;
  // Profile-only (single FIND or OR of id+name FINDs).
  if (
    /^FIND\("(rec[A-Za-z0-9]{14})",ARRAYJOIN\(\{Content_Profile\}\)(?:&"")?\)$/.test(cleaned)
    || (/^OR\(/.test(cleaned) && cleaned.endsWith(")")
      && splitQueueArgs(cleaned.slice(3, -1))?.every((part) => part.includes("ARRAYJOIN({Content_Profile})")))
  ) {
    return { profileRecId: ids[0], restFormula: "" };
  }
  if (!(cleaned.startsWith("AND(") && cleaned.endsWith(")"))) return null;
  const parts = splitQueueArgs(cleaned.slice(4, -1));
  if (!parts?.length) return null;
  const rest = [];
  let sawProfile = false;
  for (const part of parts) {
    if (part.includes("ARRAYJOIN({Content_Profile})")) {
      sawProfile = true;
      continue;
    }
    rest.push(part);
  }
  if (!sawProfile) return null;
  return {
    profileRecId: ids[0],
    restFormula: rest.length === 0
      ? ""
      : rest.length === 1
        ? rest[0]
        : `AND(${rest.join(",")})`,
  };
}

async function readOutputContentListRows(env, kind, formula, limit, offset, viewName = "", options = {}) {
  const profileScope = splitContentProfileScope(formula);
  let profileFilter = null;
  let formulaForTranslate = formula;
  if (profileScope) {
    const uuid = await resolveSupabaseProfileId(env, profileScope.profileRecId).catch(() => null);
    if (!uuid) return null;
    profileFilter = `content_profile_id.eq.${uuid}`;
    formulaForTranslate = profileScope.restFormula;
  }
  const translated = formulaForTranslate
    ? outputContentListFilter(kind, formulaForTranslate)
    : null;
  // Never drop untranslated AND leaves after stripping Content_Profile FIND —
  // that would over-match (profile-only) vs Airtable.
  if (profileScope?.restFormula && !translated) return null;
  const viewFilter = viewName
    ? (
      kind === "output"
        ? (OUTPUT_SIDE_VIEW_FILTERS[viewName] || null)
        : kind === "content"
          ? (CONTENT_SIDE_VIEW_FILTERS[viewName] || null)
          : null
    )
    : null;
  if (viewName && kind === "output" && !viewFilter) return null;
  if (viewName && kind === "content" && !viewFilter) return null;
  if (!translated && !viewFilter && !profileFilter) return null;
  if (kind === "output") {
    const andParts = [viewFilter, translated, profileFilter].filter(Boolean);
    const andClause = andParts.length === 1
      ? andParts[0]
      : `and(${andParts.join(",")})`;
    // Respect Post Insights' published-date ordering; a numeric Output_ID
    // sort can starve newer posts and individual platforms during collection.
    const outputOrder = options.sortField === "Published_At"
      ? `published_at.${options.sortDirection === "asc" ? "asc" : "desc"}.nullslast,output_number.desc`
      : "output_number.desc.nullslast";
    // Formula lists are discovery scans for Pipeline, Failure, Past Due, and
    // In Production recovery. Exact record reads keep the full receipt.
    const rows = await supabaseRest(
      withSupabaseEgressLane(env, "management_formula"),
      `platform_outputs?select=${MANAGEMENT_OUTPUT_SELECT}`
        + `&order=${outputOrder}&limit=${limit}&offset=${offset}`
        + `&and=(${andClause})`,
    );
    if (!Array.isArray(rows)) return null;
    return rows.map((row) => shapeDeskHealRecord(row)).filter((row) => row?.id);
  }
  const andParts = [viewFilter, translated, profileFilter].filter(Boolean);
  const andClause = andParts.length === 1
    ? andParts[0]
    : `and(${andParts.join(",")})`;
  const rows = await supabaseRest(
    env,
    `content_items?select=${CONTENT_SELECT}`
      + `&order=content_number.desc.nullslast&limit=${limit}&offset=${offset}`
      + `&and=(${andClause})`,
  );
  if (!Array.isArray(rows)) return null;
  return rows
    .map((row) => airtableShapedContentFromSupabase(flattenContentRow(row)))
    .filter((row) => row?.id);
}

/**
 * Upsert a Pipeline Setting into engagement_settings and re-read it.
 * Does not print Setting_Value. Airtable is not called.
 */
export async function studioUpsertSettingOnSupabase(env, name, value, notes) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return null;
  }
  const settingName = String(name || "").trim();
  if (!settingName) throw new Error("Setting_Name is required");
  const existing = await readSettingRows(
    env,
    "pipeline",
    { name: settingName, active: false, prefix: "" },
    5,
    { select: SETTING_SANS_VALUE_SELECT },
  );
  const prior = existing[0] || null;
  const payload = {
    ...(isPlainObject(prior?.fields) ? prior.fields : {}),
    Setting_Name: settingName,
    Setting_Value: String(value ?? ""),
    Active: true,
    Notes: notes || null,
    source: "pipeline",
  };
  const recordId = prior?.id || mintAirtableRecordId();
  const body = { airtable_record_id: recordId, payload };
  if (prior?.id) {
    await supabaseRest(env, `engagement_settings?airtable_record_id=eq.${encodeURIComponent(recordId)}`, {
      method: "PATCH",
      body,
      headers: { Prefer: "return=minimal" },
    });
  } else {
    await upsertChunk(env, "engagement_settings", [body]);
  }
  const saved = await readSettingRows(
    env,
    "pipeline",
    { name: settingName, active: false, prefix: "" },
    5,
    { select: SETTING_SANS_VALUE_SELECT },
  );
  const row = saved.find((item) => item.id === recordId) || saved[0] || null;
  if (!row?.id) throw new Error(`Failed to upsert Pipeline Setting "${settingName}" on Supabase`);
  // Read back without the value; this call just wrote it.
  if (row.id === recordId) row.fields.Setting_Value = payload.Setting_Value;
  return row;
}

/**
 * Idea, settings, carousel-slide, transfer-queue, Output, Content, and
 * Content Profile reads from Supabase. Returns null when this call must stay
 * on Airtable. A missing Output/Content/Profile row stays null.
 */
// #2670: exact native-gallery C5/C6 held creative jobs (not FB0/AP0C
// publisher photo staging). Never infer these rows from Platform Outputs.
const NATIVE_GALLERY_LEDGER = "native_gallery_jobs";
const NATIVE_GALLERY_RECORD = /^rec[A-Za-z0-9]{14}$/;
const NATIVE_GALLERY_ALLOWED_FILTERS = new Set(["Job_ID", "Output_Record_ID", "Job_State"]);
function nativeGalleryLedgerRow(row) {
  const id = String(row?.airtable_record_id || "");
  if (!NATIVE_GALLERY_RECORD.test(id) || !isPlainObject(row?.fields)) {
    throw new Error("native_gallery_supabase_row_invalid");
  }
  return { id, fields: { ...row.fields }, createdTime: row.created_at || null };
}
async function readNativeGalleryLedger(env, { id = "", formula = "", limit = 30, offset = 0 } = {}) {
  let filter = "";
  if (id) {
    if (!NATIVE_GALLERY_RECORD.test(id)) throw new Error("native_gallery_record_id_invalid");
    filter = "&airtable_record_id=eq." + encodeURIComponent(id);
  } else if (formula) {
    const match = String(formula).trim().match(/^\{(Job_ID|Output_Record_ID|Job_State)\}="([A-Za-z0-9_-]{1,120})"$/);
    if (!match || !NATIVE_GALLERY_ALLOWED_FILTERS.has(match[1])) {
      throw new Error("native_gallery_filter_not_allowlisted");
    }
    filter = "&fields->>" + match[1] + "=eq." + encodeURIComponent(match[2]);
  }
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
  const safeOffset = Math.max(0, Math.min(5000, Number(offset) || 0));
  const rows = await supabaseRest(
    env, NATIVE_GALLERY_LEDGER +
      "?select=airtable_record_id,fields,created_at" + filter +
      "&order=created_at.asc&limit=" + safeLimit + "&offset=" + safeOffset
  );
  if (!Array.isArray(rows)) throw new Error("native_gallery_ledger_response_unverified");
  return rows.map(nativeGalleryLedgerRow);
}

// #2670: Six immutable Rendering Review ledgers. Worker and Windows Runner
// consume only these canonical Supabase tables, never the retired archive.
const REVIEW_LEDGER_TABLES = Object.freeze({
  tblHX3UdoNszkoquG: "rendering_review_sessions",
  tblUkZB6SMtf9Ib6I: "rendering_review_jobs",
  tbl7wPOAE26o2coMU: "rendering_review_attempts",
  tblalFXUJyYg5PBrz: "rendering_review_plans",
  tbl8tuxw838DQiGKo: "rendering_review_messages",
  tblbnKA0Cb2Mnlg5r: "rendering_review_requirements",
});
const REVIEW_LEDGER_FILTERS = new Set([
  "Output_Record_ID", "Session_ID", "Job_ID", "Attempt_ID", "Plan_Hash",
  "Message_ID", "Requirement_ID", "Job_State", "Progress_Stage", "Profile_Record_ID",
]);
function reviewLedgerRow(row) {
  const id = String(row?.airtable_record_id || "");
  if (!NATIVE_GALLERY_RECORD.test(id) || !isPlainObject(row?.fields)) {
    throw new Error("rendering_review_supabase_row_invalid");
  }
  return { id, fields: {...row.fields}, createdTime: row.created_at || null };
}
function reviewLedgerFormula(formula) {
  const cleaned = String(formula || "").trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  // Workspace sessions are restricted to membership-authorized profile IDs.
  // Accept only this exact OR shape; never broaden an unsupported predicate.
  if (cleaned.startsWith("OR(") && cleaned.endsWith(")")) {
    const clauses=splitQueueArgs(cleaned.slice(3,-1)) || [];
    const ids=clauses.map(clause=>clause.trim().match(/^\{Profile_Record_ID\}="(rec[A-Za-z0-9]{14})"$/)?.[1]);
    if(!ids.length||ids.length>20||ids.some(id=>!id)||new Set(ids).size!==ids.length)
      throw new Error("rendering_review_filter_not_allowlisted");
    return "&fields->>Profile_Record_ID=in.("+ids.map(encodeURIComponent).join(",")+")";
  }
  const parts = cleaned.startsWith("AND(") && cleaned.endsWith(")")
    ? (splitQueueArgs(cleaned.slice(4,-1)) || []) : [cleaned];
  if (!parts.length || parts.length > 3) throw new Error("rendering_review_filter_not_allowlisted");
  const filters=[];
  for (const part of parts) {
    const m = part.trim().match(/^\{([A-Za-z0-9_]+)\}=(["'])([A-Za-z0-9_-]{1,160})\2$/);
    if (!m || !REVIEW_LEDGER_FILTERS.has(m[1])) {
      throw new Error("rendering_review_filter_not_allowlisted");
    }
    filters.push("&fields->>" + m[1] + "=eq." + encodeURIComponent(m[3]));
  }
  return filters.join("");
}
async function readReviewLedger(env, tableId, { id="", formula="", limit=30, offset=0 }={}) {
  const table = REVIEW_LEDGER_TABLES[String(tableId)];
  if (!table) throw new Error("rendering_review_ledger_unknown_table");
  if (id && !NATIVE_GALLERY_RECORD.test(id)) throw new Error("rendering_review_record_id_invalid");
  const filter = id ? "&airtable_record_id=eq." + encodeURIComponent(id)
    : reviewLedgerFormula(formula);
  const safeLimit = Math.max(1, Math.min(100, Number(limit)||30));
  const safeOffset = Math.max(0, Math.min(5000, Number(offset)||0));
  const rows = await supabaseRest(env, table +
    "?select=airtable_record_id,fields,created_at" + filter +
    "&order=created_at.asc&limit=" + safeLimit + "&offset=" + safeOffset);
  if (!Array.isArray(rows)) throw new Error("rendering_review_ledger_unverified");
  return rows.map(reviewLedgerRow);
}

// Found ideas use the 365-day title guard; typed titles are checked over two weeks, only to flag them.
 // Translate ONLY its exact generated formula; all other unsupported formulas stay fail-closed.
async function readRecentTitleHistoryPage(env, kind, formula, params) {
  const field = kind === "idea" ? "Candidate_Title" : kind === "content" ? "Content_Title" : null;
  if (!field) return null;
  const prefix = formula.match(/"\^([a-z0-9]{1,8})"\)\)$/)?.[1];
  const days = prefix && [IDEA_TITLE_UNIQUENESS_DAYS, IDEA_TITLE_FLAG_DAYS].find(window => formula === studioIdeaTitleYearFormula(prefix, field, window));
  if (!days) return null;
  const limit = Math.max(1, Math.min(100, Number(params.get("pageSize") || 100)));
  const offset = Number(params.get("offset") || 0);
  if (!Number.isSafeInteger(limit) || !Number.isSafeInteger(offset) || offset < 0 || offset > 1000)
    throw new Error("Title history pagination invalid");
  const table = kind === "idea" ? "idea_candidates" : "content_items";
  const column = kind === "idea" ? "candidate_title" : "content_title";
  // Equivalent to stripping ASCII non-alphanumerics from the lowercase title
  // and testing its prefix. Restrict prefix to validated alphanumerics above.
  const pattern = "^[^a-z0-9]*" + prefix.split("").join("[^a-z0-9]*");
  const cutoff = new Date();
  cutoff.setUTCHours(0, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - days);
  const query = new URLSearchParams({
    select: "airtable_record_id," + column,
    created_at: "gt." + cutoff.toISOString(),
    [column]: "imatch." + pattern,
    order: "airtable_record_id.asc",
    limit: String(limit),
    offset: String(offset),
  });
  if (kind === "idea") query.set("or", '(payload->>Test_Run_ID.is.null,payload->>Test_Run_ID.eq."")');
  const rows = await supabaseRest(env, table + "?" + query.toString());
  if (!Array.isArray(rows) || rows.length > limit ||
      rows.some(row => !row?.airtable_record_id || typeof row[column] !== "string"))
    throw new Error("Incomplete canonical title history");
  const records = rows.map(row => ({ id: row.airtable_record_id, fields: { [field]: row[column] } }));
  return { records, ...(rows.length === limit ? { offset: String(offset + rows.length) } : {}) };
}

export async function studioSideTableRead(env, tableId, pathOrParams) {
  if (studioWriteSource(env) !== "supabase") return null;
  const kind = sideTableKind(env, tableId);
  if (!kind) return null;
  const id = sideRecordId(pathOrParams);
  if (id) {
    if (kind === "output") {
      return await readOutputRow(env, id);
    }
    if (kind === "content") {
      return await readContentRow(env, id);
    }
    if (kind === "profile") {
      return await readSupabaseContentProfile(env, id);
    }
    if (kind === "idea") {
      const row = await readIdeaRow(env, id);
      return row || null;
    }
    if (kind === "idea_batch") {
      return await readIdeaBatchRow(env, id);
    }
    if (kind === "native_gallery_jobs") {
      const rows = await readNativeGalleryLedger(env, { id, limit: 1 });
      return rows[0] || null;
    }
    if (kind === "review_ledger") {
      const rows = await readReviewLedger(env, tableId, { id, limit: 1 });
      return rows[0] || null;
    }
    if (kind === "slides") {
      const rows = await listSupabaseCarouselSlidesByIds(env, [id]);
      return rows[0] || null;
    }
    if (kind === "queue") {
      if (studioPhase6WriteSource(env) !== "supabase") return null;
      const rows = await readQueueRows(env, "", 1, 0, id);
      return rows?.[0] || null;
    }
    if (kind === "request") {
      if (studioPhase6WriteSource(env) !== "supabase") return null;
      return await readRequestRow(env, id);
    }
    if (kind === "pro_output") {
      if (studioPhase6WriteSource(env) !== "supabase") return null;
      return await readProOutputRow(env, id);
    }
    if (kind === "media") {
      if (studioPhase6WriteSource(env) !== "supabase") return null;
      return await readMediaRow(env, id);
    }
    if (kind === "pipeline_settings" || kind === "engagement_settings") {
      const source = kind === "engagement_settings" ? "engagement" : "pipeline";
      // An exact settings record read must not transfer the entire catalog,
      // including unrelated settings/credential payloads. Preserve source scope.
      const rows = await readSettingRows(env, source, { id, name: "", active: false, prefix: "" }, 1);
      return rows.find((row) => row.id === id) || null;
    }
    if (kind === "make_admin_queue") {
      if (studioWriteSource(env) !== "supabase") return null;
      return await readMakeAdminQueueRow(env, id);
    }
    if (kind === "recovery_ledger") {
      if (studioWriteSource(env) !== "supabase") return null;
      return await readSupabaseQualityRecoveryEvent(env, id);
    }
    return null;
  }
  const formula = sideQuery(pathOrParams).get("filterByFormula") || "";
  const titleHistory = await readRecentTitleHistoryPage(env, kind, formula, sideQuery(pathOrParams));
  if (titleHistory !== null) return titleHistory;
  const limit = Math.max(1, Math.min(100, Number(sideQuery(pathOrParams).get("maxRecords") || sideQuery(pathOrParams).get("pageSize") || 50)));
  if (kind === "review_ledger") {
    const offset = Math.max(0, Number(sideQuery(pathOrParams).get("offset") || 0));
    const records = await readReviewLedger(env, tableId, { formula, limit, offset });
    const result = { records };
    if (records.length === limit) result.offset = String(offset + records.length);
    return result;
  }
  if (kind === "native_gallery_jobs") {
    // Only exact job/output/state predicates are supported. A malformed
    // filter is a 503 fail-closed error, never a full-table eligibility scan.
    const offset = Math.max(0, Number(sideQuery(pathOrParams).get("offset") || 0));
    const records = await readNativeGalleryLedger(env, { formula, limit, offset });
    const result = { records };
    if (records.length === limit) result.offset = String(offset + records.length);
    return result;
  }
  if (kind === "profile") {
    const cleaned = compactFormula(formula);
    // Full list, Active=1, and Active+Autonomous_Produce_Enabled=1 are the
    // Content Profile list shapes Studio uses. Other formulas stay on Airtable.
    const activeOnly = cleaned === "{Active}=1" || cleaned === "AND({Active}=1)";
    const autonomous = cleaned === "AND({Active}=1,{Autonomous_Produce_Enabled}=1)";
    if (cleaned && !activeOnly && !autonomous) return null;
    let records = await listSupabaseContentProfiles(env, {
      limit, activeOnly: Boolean(cleaned),
    });
    if (!records) return null;
    if (autonomous) {
      records = records.filter((row) => row?.fields?.Autonomous_Produce_Enabled === true);
    }
    return { records };
  }
  if (kind === "pipeline_settings" || kind === "engagement_settings") {
    const filter = settingsListFilter(formula);
    if (!filter) return null;
    const records = await readSettingRows(env, kind === "engagement_settings" ? "engagement" : "pipeline", filter, limit);
    return { records };
  }
  if (kind === "idea") {
    const profiles = ideaProfileIds(formula);
    if (profiles) {
      const records = await readIdeasForProfiles(env, profiles.ids, profiles.openOnly, limit);
      return { records };
    }
    const lane = ideaLaneFromFormula(formula);
    if (!lane) return null;
    const records = await listSupabaseIdeaLane(env, { lane, limit }).catch(() => null);
    if (!records) return null;
    return { records };
  }
  if (kind === "queue") {
    if (studioPhase6WriteSource(env) !== "supabase") return null;
    const offset = Math.max(0, Number(sideQuery(pathOrParams).get("offset") || 0));
    const records = await readQueueRows(env, formula, limit, offset);
    if (!records) return null;
    const body = { records };
    if (records.length === limit) body.offset = String(offset + records.length);
    return body;
  }
  if (kind === "request") {
    if (studioPhase6WriteSource(env) !== "supabase") return null;
    const cleaned = compactFormula(formula);
    const recordIds = [...cleaned.matchAll(/RECORD_ID\(\)="(rec[A-Za-z0-9]{14})"/g)]
      .map((match) => match[1]);
    const recordIdOnly = recordIds.length > 0 && (
      cleaned === `RECORD_ID()="${recordIds[0]}"`
      || (cleaned.startsWith("OR(") && cleaned.endsWith(")")
        && cleaned === `OR(${recordIds.map((id) => `RECORD_ID()="${id}"`).join(",")})`)
    );
    if (recordIdOnly) {
      const records = await listSupabaseProductionRequestsByIds(env, recordIds);
      if (!records) return null;
      return { records };
    }
    const withJob = cleaned === 'AND({Test_Run_ID}=BLANK(),{Studio_Production_Job_JSON}!="")'
      || cleaned === "AND({Test_Run_ID}=BLANK(),{Studio_Production_Job_JSON}!=\"\")";
    if (withJob) {
      const records = await listSupabaseRequestsWithProductionJob(env, { limit });
      if (!records) return null;
      return { records };
    }
    const azFinished = cleaned.includes("origin=az-finished-video")
      && cleaned.includes("{Request_Status}!=\"Cancelled\"")
      && cleaned.includes("{Test_Run_ID}=BLANK()");
    if (azFinished) {
      const records = await listSupabaseDeskInventoryRequests(env, { kind: "inventory_az", limit })
        .catch(() => null);
      if (!records) return null;
      return { records };
    }
    const autonomousDraft = cleaned.includes("origin=autonomous")
      && cleaned.includes("origin=prepare-to-review")
      && cleaned.includes("{Request_Status}='Draft'")
      && cleaned.includes("{Request_Status}='Ready'")
      && cleaned.includes("{Request_Status}='Submitted'");
    if (autonomousDraft) {
      const records = await listSupabaseAutonomousDraftRequests(env, { limit });
      if (!records) return null;
      return { records };
    }
    const records = await listSupabaseProductionRequestsByFormula(env, formula, { limit });
    if (!records) return null;
    return { records };
  }
  if (kind === "pro_output") {
    if (studioPhase6WriteSource(env) !== "supabase") return null;
    const cleaned = compactFormula(formula);
    const recordIds = [...cleaned.matchAll(/RECORD_ID\(\)='(rec[A-Za-z0-9]{14})'|RECORD_ID\(\)="(rec[A-Za-z0-9]{14})"/g)]
      .map((match) => match[1] || match[2])
      .filter(Boolean);
    if (recordIds.length && (cleaned.startsWith("OR(") || cleaned.startsWith("RECORD_ID()="))) {
      const records = await listSupabaseProductionRequestOutputsByIds(env, recordIds);
      if (!records) return null;
      return { records };
    }
    const prFind = cleaned.match(/FIND\('(rec[A-Za-z0-9]{14})',ARRAYJOIN\(\{Production_Request\}\)/)
      || cleaned.match(/FIND\("(rec[A-Za-z0-9]{14})",ARRAYJOIN\(\{Production_Request\}\)/);
    if (prFind?.[1]) {
      const records = await listSupabaseProductionRequestOutputs(env, prFind[1], {
        includeInactive: true,
        limit,
      });
      if (!records) return null;
      return { records };
    }
    return null;
  }
  if (kind === "media") {
    if (studioPhase6WriteSource(env) !== "supabase") return null;
    const viewName = String(sideQuery(pathOrParams).get("view") || "").trim();
    // Unknown Media Assets views must not collapse to formula-only.
    if (viewName && !MEDIA_SIDE_VIEW_FILTERS[viewName]) return null;
    const records = await listSupabaseMediaByFormula(env, formula, { limit, viewName });
    if (!records) return null;
    return { records };
  }
  if (kind === "exception_messages") {
    if (studioWriteSource(env) !== "supabase") return null;
    const cleaned = compactFormula(formula);
    const offset = Math.max(0, Number(sideQuery(pathOrParams).get("offset") || 0));
    const match = cleaned.match(/^\{Output_Record_ID\}=(["'])(rec[A-Za-z0-9]{14})\1$/);
    if (match) {
      const records = await listSupabaseExceptionRecoveryMessages(env, match[2], { limit, offset });
      if (!records) return null;
      const body = { records };
      if (records.length === limit) body.offset = String(offset + records.length);
      return body;
    }
    const eventKeyMatch = cleaned.match(/^\{Event_Key\}=(["'])([^"']+)\1$/);
    if (eventKeyMatch) {
      const records = await listSupabaseExceptionRecoveryByEventKey(env, eventKeyMatch[2], { limit, offset });
      if (!records) return null;
      const body = { records };
      if (records.length === limit) body.offset = String(offset + records.length);
      return body;
    }
    // OR({Exception_Signature}="a",{Exception_Signature}="b",...)
    if (cleaned.startsWith("OR(") && cleaned.endsWith(")") && cleaned.includes("{Exception_Signature}=")) {
      const parts = splitQueueArgs(cleaned.slice(3, -1)) || [];
      const signatures = [];
      for (const part of parts) {
        const sig = part.match(/^\{Exception_Signature\}=(["'])([^"']*)\1$/);
        if (!sig) return null;
        signatures.push(sig[2]);
      }
      if (!signatures.length) return null;
      const records = await listSupabaseExceptionRecoveryBySignatures(env, signatures, { limit, offset });
      if (!records) return null;
      const body = { records };
      if (records.length === limit) body.offset = String(offset + records.length);
      return body;
    }
    return null;
  }
  if (kind === "recovery_ledger") {
    if (studioWriteSource(env) !== "supabase") return null;
    const cleaned = compactFormula(formula);
    const offset = Math.max(0, Number(sideQuery(pathOrParams).get("offset") || 0));
    const eventKeyMatch = cleaned.match(/^\{Event_Key\}=(["'])([^"']+)\1$/);
    if (eventKeyMatch) {
      const records = await listSupabaseQualityRecoveryByEventKey(env, eventKeyMatch[2], { limit, offset });
      if (!records) return null;
      const body = { records };
      if (records.length === limit) body.offset = String(offset + records.length);
      return body;
    }
    if (cleaned.includes('Outcome}="reconciled_published"') || cleaned.includes("Outcome}='reconciled_published'")) {
      const page = await listSupabaseQualityRecoveryPage(env, { limit, offset, filterFormula: formula })
        .catch(() => null);
      if (!page) return null;
      const body = { records: page.records || [] };
      if (page.offset != null) body.offset = String(page.offset);
      return body;
    }
    return null;
  }
  if (kind === "make_admin_queue") {
    if (studioWriteSource(env) !== "supabase") return null;
    const records = await listSupabaseMakeAdminQueue(env, formula, { limit });
    if (!records) return null;
    return { records };
  }
  if (kind === "slides") {
    const offset = Math.max(0, Number(sideQuery(pathOrParams).get("offset") || 0));
    const viewName = String(sideQuery(pathOrParams).get("view") || "").trim();
    // Unknown Carousel Slides views must not collapse to formula-only.
    if (viewName && !SLIDES_SIDE_VIEW_FILTERS[viewName]) return null;
    const records = await readSlideRows(env, formula, limit, offset, viewName);
    if (!records) return null;
    const body = { records };
    if (records.length === limit) body.offset = String(offset + records.length);
    return body;
  }
  if (kind === "output" || kind === "content") {
    const offset = Math.max(0, Number(sideQuery(pathOrParams).get("offset") || 0));
    const viewName = String(sideQuery(pathOrParams).get("view") || "").trim();
    // Unknown Output/Content views must not collapse to formula-only (false probes).
    if (kind === "output" && viewName && !OUTPUT_SIDE_VIEW_FILTERS[viewName]) {
      return null;
    }
    if (kind === "content" && viewName && !CONTENT_SIDE_VIEW_FILTERS[viewName]) {
      return null;
    }
    const query = sideQuery(pathOrParams);
    const records = await readOutputContentListRows(env, kind, formula, limit, offset, viewName, {
      sortField: query.get("sort[0][field]") || "",
      sortDirection: query.get("sort[0][direction]") || "desc",
    });
    if (!records) return null;
    const body = { records };
    if (records.length === limit) body.offset = String(offset + records.length);
    return body;
  }
  return null;
}

export async function commitKeyDateIdea(env, fields, receipt) {
  if (studioWriteSource(env)!=="supabase" || !ideaProductionModeSelect(env)
    || fields.Studio_Production_Mode!=="automatic" || fields.Studio_Production_Source!=="idea"
    || fields.Content_Profile?.[0]!==receipt.profile || !/^recKD[A-Za-z0-9]{12}$/.test(receipt.id))
    throw Error("Key Date requires canonical automatic Idea capture");
  const [saved]=await commitIdeaRecords(env,[{id:receipt.id,fields}],{creating:true,keyDate:receipt});
  return saved;
}

export async function commitIdempotentVibeIdea(env, fields, identity) {
  if(studioWriteSource(env)!=="supabase"||!ideaProductionModeSelect(env))
    throw new Error("Canonical Vibe intake is unavailable");
  const {fields:clean,typed}=splitIdeaProductionCapture(env,fields,{creating:true});
  if(typed.production_mode!=="automatic"||typed.production_source!=="vibe_cut"||
    clean.Candidate_Status!=="Generated"||!Array.isArray(clean.Content_Profile)||
    clean.Content_Profile.length!==1||clean.Content_Profile[0]!==identity.profileId)
    throw new Error("Canonical Vibe Idea creation context was not verified");
  const profileUuid=await resolveSupabaseProfileId(env,identity.profileId);
  if(!profileUuid)throw new Error("Canonical Vibe profile identity is missing");
  const select="airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,production_mode,production_source";
  const read=async()=>{
    const rows=await supabaseRest(env,"idea_candidates?airtable_record_id=eq."+encodeURIComponent(identity.recordId)+"&select="+select+"&limit=2");
    if(!Array.isArray(rows)||rows.length>1)throw new Error("Vibe Idea lookup was not verified");
    return rows[0]||null;
  };
  const verify=row=>{
    if(!vibeIdeaIntakeMatches(row,identity,profileUuid))throw new Error("Vibe intake key conflicts with an existing Idea or changed intent");
    return airtableShapedIdeaFromSupabase(row);
  };
  const existing=await read();
  if(existing)return verify(existing);
  const payload={...clean,content_profile_airtable_id:identity.profileId,Studio_Vibe_Intake_Receipt:identity.receipt};
  // Apply the same trusted opt-out normalization as the ordinary canonical writer.
  delete payload.Studio_Candidate_Photo_Watch;
  const watch=newCandidatePhotoWatch(clean,{creating:true,existing:false,source:typed.production_source});
  if(watch)payload.Studio_Candidate_Photo_Watch=watch;
  const body={airtable_record_id:identity.recordId,content_profile_id:profileUuid,candidate_title:clean.Candidate_Title,
    idea_summary:clean.Idea_Summary||null,status:"Generated",payload,...typed,updated_at:new Date().toISOString()};
  let inserted;
  try{
    inserted=await supabaseRest(env,"idea_candidates?select="+select,{
      method:"POST",body:[body],headers:{Prefer:"return=representation"},
    });
  }catch(error){
    // Unique conflict or lost insert response: read the exact identity once.
    // Never retry with a new ID and never overwrite the first committed row.
    const saved=await read();
    if(saved)return verify(saved);
    throw error;
  }
  const row=Array.isArray(inserted)&&inserted.length===1?inserted[0]:null;
  if(row)return verify(row);
  const saved=await read();
  if(saved)return verify(saved);
  throw new Error("Vibe Idea insert receipt was not confirmed");
}

async function commitIdeaRecords(env, records, { creating = false, keyDate = null } = {}) {
  const saved = [];
  for (const record of records) {
    const { fields, typed } = splitIdeaProductionCapture(env, record.fields, {creating});
    const capturing = Object.keys(typed).length > 0;
    const existingRows = await supabaseRest(
      env,
      `idea_candidates?airtable_record_id=eq.${encodeURIComponent(record.id)}&select=airtable_record_id,payload,content_profile_id,candidate_title,idea_summary,status,updated_at${ideaProductionModeSelect(env)}&limit=2`,
    );
    const existing = Array.isArray(existingRows) ? existingRows[0] : null;
    if (capturing && (!Array.isArray(existingRows) || existing)) throw new Error("New Idea mode identity is not unique");
    if (!Array.isArray(existingRows) || existingRows.length > 1) throw new Error("Idea identity/watch inventory unavailable");
    const prior = isPlainObject(existing?.payload) ? existing.payload : {};
    assertCandidateSelectionWrite(prior,fields);
    const payload = { ...prior, ...fields };
    // A generic Idea write must never erase an established production route.
    // Explicit nonempty edits remain supported; unrelated/blank payloads do not clear it.
    if (String(prior.Production_Content_Type || "").trim() && !String(payload.Production_Content_Type || "").trim())
      payload.Production_Content_Type = prior.Production_Content_Type;
    if (Array.isArray(prior.Production_Target_Platforms) && prior.Production_Target_Platforms.length &&
        (!Array.isArray(payload.Production_Target_Platforms) || !payload.Production_Target_Platforms.some(value => String(value || "").trim())))
      payload.Production_Target_Platforms = prior.Production_Target_Platforms;
    // Only the exact candidate selection CAS may establish this authority.
    delete payload.Studio_Candidate_Manual_Selection;
    if (prior.Studio_Candidate_Manual_Selection === true) payload.Studio_Candidate_Manual_Selection = true;
    delete payload.Studio_Key_Date;
    if (prior.Studio_Key_Date) payload.Studio_Key_Date=prior.Studio_Key_Date;
    else if (keyDate && creating) payload.Studio_Key_Date=keyDate;
    // The Vibe replay receipt is immutable and never supplied by generic writers.
    delete payload.Studio_Vibe_Intake_Receipt;
    if(Object.hasOwn(prior,"Studio_Vibe_Intake_Receipt"))payload.Studio_Vibe_Intake_Receipt=prior.Studio_Vibe_Intake_Receipt;
    // The watch is owned by the scoped candidate API, not generic snapshots.
    delete payload.Studio_Candidate_Photo_Watch;
    if (Object.hasOwn(prior,"Studio_Candidate_Photo_Watch"))
      payload.Studio_Candidate_Photo_Watch = prior.Studio_Candidate_Photo_Watch;
    const watch = newCandidatePhotoWatch(fields,{
      creating:creating && Array.isArray(existingRows) && existingRows.length===0,
      existing:Boolean(existing),source:typed.production_source || record.fields?.Studio_Production_Source,
    });
    if (watch) payload.Studio_Candidate_Photo_Watch=watch;
    // Remove old JSON markers: the typed columns are the only mode authority.
    delete payload.Studio_Production_Mode;
    delete payload.Studio_Production_Source;
    const profileAirtableId = firstLink(fields.Content_Profile) || prior.content_profile_airtable_id || null;
    if (profileAirtableId) payload.content_profile_airtable_id = profileAirtableId;
    const body = {
      airtable_record_id: record.id,
      candidate_title: fields.Candidate_Title || existing?.candidate_title || payload.Candidate_Title || null,
      idea_summary: fields.Idea_Summary || existing?.idea_summary || payload.Idea_Summary || null,
      status: selectName(fields.Candidate_Status) || existing?.status || selectName(payload.Candidate_Status),
      payload,
      ...typed,
      updated_at: new Date().toISOString(),
    };
    const profileUuid = profileAirtableId
      ? await resolveSupabaseProfileId(env, profileAirtableId).catch(() => null)
      : existing?.content_profile_id || null;
    if (keyDate && !profileUuid) throw Error("Key Date profile unavailable");
    if (profileUuid) body.content_profile_id = profileUuid;
    let modeRow = existing;
    if (existing) {
      if (existing.airtable_record_id !== record.id || !existing.updated_at || !isPlainObject(existing.payload)) {
        throw new Error("Idea revision unavailable; reload");
      }
      const receipt = await supabaseRest(env, `idea_candidates?airtable_record_id=eq.${encodeURIComponent(record.id)}&updated_at=eq.${encodeURIComponent(existing.updated_at)}&select=airtable_record_id,updated_at,payload${ideaProductionModeSelect(env)}`, {
        method: "PATCH", body, headers: { Prefer: "return=representation" },
      });
      if (!Array.isArray(receipt) || receipt.length !== 1 || receipt[0].airtable_record_id !== record.id || !receipt[0].updated_at) {
        throw new Error("Idea revision changed or write unverified; reload");
      }
      modeRow = receipt[0];
    } else if (capturing) {
      // Insert (not a merge-upsert): a repeated or conflicting identity must
      // never replace a previously captured mode. Read the same write receipt.
      const inserted = await supabaseRest(env, "idea_candidates?select=airtable_record_id,payload,production_mode,production_source", {
        method: "POST", body: [body], headers: {Prefer: "return=representation"},
      });
      const row = Array.isArray(inserted) && inserted.length === 1 ? inserted[0] : null;
      if (row?.airtable_record_id === record.id && row.production_mode === typed.production_mode && row.production_source === typed.production_source) modeRow = row;
      else console.warn("New Idea Production mode receipt unverified", record.id);
    } else {
      // Missing rows use insert-only, never merge-overwrite a racing creator.
      await supabaseRest(env,"idea_candidates",{method:"POST",body:[body],headers:{Prefer:"return=minimal"}});
    }
    await linkIdeaCandidateToBatch(env, record.id, firstLink(fields.Idea_Batch) || firstLink(prior.Idea_Batch)).catch((error) => {
      console.warn("idea batch link failed", String(error?.message || error));
    });
    // The numeric Candidate_ID is assigned by Supabase's insert trigger.
    // Read it back on CREATE so the first Studio save response displays the
    // real Idea number instead of falling back to the internal rec... key.
    // A temporary readback error must never turn a committed create into an
    // ambiguous failure that encourages a duplicate retry.
    let canonicalNumber = modeRow?.payload?.Candidate_ID ?? payload.Candidate_ID ?? null;
    if (!existing && (!canonicalNumber || (capturing && !modeRow))) {
      const readback = await supabaseRest(
        env,
        `idea_candidates?airtable_record_id=eq.${encodeURIComponent(record.id)}&select=payload${ideaProductionModeSelect(env)}&limit=1`,
      ).catch(() => []);
      canonicalNumber = readback?.[0]?.payload?.Candidate_ID ?? canonicalNumber;
      if (capturing && readback?.[0]?.production_mode === typed.production_mode && readback[0].production_source === typed.production_source) modeRow = readback[0];
    }
    saved.push({ id: record.id, fields: projectIdeaProductionMode(modeRow, {
      ...(isPlainObject(modeRow?.payload) ? modeRow.payload : payload),
      ...(String(canonicalNumber || "").match(/^[0-9]+$/)
        ? { Candidate_ID: Number(canonicalNumber) } : {}),
    }) });
  }
  return saved;
}

function shapeIdeaBatchRow(row) {
  if (!row?.airtable_record_id) return null;
  const fields = isPlainObject(row.fields) ? { ...row.fields } : {};
  if (row.batch_id != null) fields.Batch_ID = row.batch_id;
  if (row.status != null) fields.Status = row.status;
  if (row.requested_count != null) fields.Requested_Count = Number(row.requested_count);
  if (row.generated_count != null) fields.Generated_Count = Number(row.generated_count);
  if (row.quality != null) fields.Quality = row.quality;
  if (row.content_profile_airtable_id) fields.Content_Profile = [row.content_profile_airtable_id];
  if (row.requested_at) fields.Requested_At = row.requested_at;
  if (row.completed_at) fields.Completed_At = row.completed_at;
  return {
    id: row.airtable_record_id,
    fields,
    createdTime: row.created_at || row.requested_at || null,
  };
}

async function readIdeaBatchRow(env, id) {
  const rows = await supabaseRest(
    env,
    `idea_batches?airtable_record_id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
  ).catch(() => null);
  if (!Array.isArray(rows) || !rows[0]) return null;
  return shapeIdeaBatchRow(rows[0]);
}

async function commitIdeaBatchRecords(env, records) {
  const saved = [];
  for (const record of records) {
    const id = String(record?.id || "").trim();
    if (!id) continue;
    const existing = await readIdeaBatchRow(env, id);
    const fields = { ...(existing?.fields || {}), ...(record.fields || {}) };
    const profileId = firstLink(fields.Content_Profile);
    const body = {
      airtable_record_id: id,
      batch_id: fields.Batch_ID || null,
      status: fields.Status || null,
      requested_count: Number.isFinite(Number(fields.Requested_Count)) ? Number(fields.Requested_Count) : null,
      generated_count: Number.isFinite(Number(fields.Generated_Count)) ? Number(fields.Generated_Count) : 0,
      quality: fields.Quality || null,
      content_profile_airtable_id: profileId,
      fields,
      requested_at: fields.Requested_At || null,
      completed_at: fields.Completed_At || null,
      updated_at: new Date().toISOString(),
    };
    if (existing) {
      await supabaseRest(env, `idea_batches?airtable_record_id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        body,
        headers: { Prefer: "return=minimal" },
      });
    } else {
      await upsertChunk(env, "idea_batches", [body]);
    }
    saved.push({
      id,
      fields,
      createdTime: existing?.createdTime || fields.Requested_At || new Date().toISOString(),
    });
  }
  return saved;
}

async function linkIdeaCandidateToBatch(env, ideaId, batchId) {
  if (!ideaId || !batchId) return;
  const existing = await readIdeaBatchRow(env, batchId);
  if (!existing?.id) return;
  const links = Array.isArray(existing.fields?.["Idea Candidates"]) ? existing.fields["Idea Candidates"] : [];
  if (links.includes(ideaId)) return;
  const next = [...links, ideaId];
  await commitIdeaBatchRecords(env, [{
    id: batchId,
    fields: {
      "Idea Candidates": next,
      Generated_Count: next.length,
    },
  }]);
}

export async function listOpenSupabaseIdeaBatches(env, profileAirtableId) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) return [];
  const id = String(profileAirtableId || "").trim();
  if (!/^rec[A-Za-z0-9]+$/.test(id)) return [];
  const rows = await supabaseRest(
    env,
    `idea_batches?content_profile_airtable_id=eq.${encodeURIComponent(id)}`
      + `&status=in.(Pending,Running)&select=airtable_record_id,status,requested_at&limit=5`,
  ).catch(() => []);
  if (!Array.isArray(rows)) return [];
  // A runner that never finished used to leave Pending forever and block the next Generate.
  const freshMs = 20 * 60 * 1000;
  return rows.filter((row) => {
    const at = Date.parse(String(row?.requested_at || ""));
    return Number.isFinite(at) && Date.now() - at < freshMs;
  });
}

async function commitSettingRecords(env, source, records, { insert = false } = {}) {
  const prepared = [];
  for (const record of records) {
    const existingRows = await supabaseRest(
      env,
      `engagement_settings?airtable_record_id=eq.${encodeURIComponent(record.id)}&select=payload&limit=1`,
    ).catch(() => []);
    const existing = Array.isArray(existingRows) ? existingRows[0] : null;
    if (!existing && !insert) return null;
    const prior = isPlainObject(existing?.payload) ? existing.payload : {};
    prepared.push({
      id: record.id,
      existed: Boolean(existing),
      payload: { ...prior, ...(record.fields || {}), source },
    });
  }
  const saved = [];
  for (const record of prepared) {
    const body = { airtable_record_id: record.id, payload: record.payload };
    if (record.existed) {
      await supabaseRest(env, `engagement_settings?airtable_record_id=eq.${encodeURIComponent(record.id)}`, {
        method: "PATCH",
        body,
        headers: { Prefer: "return=minimal" },
      });
    } else {
      await upsertChunk(env, "engagement_settings", [body]);
    }
    saved.push({ id: record.id, fields: record.payload });
  }
  return saved;
}

async function commitSlideRecords(env, records) {
  const merged = [];
  for (const record of records) {
    const existing = await listSupabaseCarouselSlidesByIds(env, [record.id]).catch(() => []);
    const prior = existing[0]?.fields || {};
    merged.push({ id: record.id, fields: { ...prior, ...(record.fields || {}) } });
  }
  await syncCarouselSlideRecordsToSupabase(env, merged);
  return merged;
}

/** Persist Production Request Outputs under write SoR (minted ids on create). */
async function commitProOutputRecords(env, records, { insert = false } = {}) {
  if (!studioSupabaseConfigured(env)) return null;
  if (!Array.isArray(records) || !records.length) return null;
  const prepared = [];
  for (const record of records) {
    const id = String(record?.id || "").trim() || (insert ? mintAirtableRecordId() : "");
    if (!/^rec[A-Za-z0-9]{14}$/.test(id)) continue;
    const prior = insert
      ? null
      : await readProOutputRow(env, id).catch(() => null);
    const fields = {
      ...(isPlainObject(prior?.fields) ? prior.fields : {}),
      ...(isPlainObject(record?.fields) ? record.fields : {}),
    };
    prepared.push({ id, fields, createdTime: prior?.createdTime || new Date().toISOString() });
  }
  if (!prepared.length) return null;
  // Linking a committed output is not a plan rewrite. Re-upserting merged
  // schedule fields on a link-only PATCH can race a destination disable or
  // fail before the reciprocal FK is committed. Keep explicit plan updates
  // on their ordinary writer; route-only metadata must not change plan intent.
  const scheduleRecords=insert?prepared:prepared.flatMap(row=>{
    const input=records.find(source=>String(source?.id||"")===row.id)?.fields||{};
    const explicitPlanFields = ["Platform","Output_Type","Aspect_Ratio","Scheduled_At","Enabled","Notes","Brand","Production_Request",...PRO_AUDIO_OVERRIDE_FIELDS];
    if(!explicitPlanFields.some(key=>Object.prototype.hasOwnProperty.call(input,key)))return [];
    // Supply only explicitly changed fields, never the stale merged row.
    return [{id:row.id,fields:input,createdTime:row.createdTime}];
  });
  if(scheduleRecords.length)await syncPlanScheduleRowsToSupabase(env,scheduleRecords,{partial:!insert});
  // The plan/schedule densifier intentionally ignores linkage fields. But an
  // I4 fanout PATCH carries Content_Item + Platform_Output (the exact FK owner);
  // without this patch the PRO stays unlinked and the next recovery duplicates
  // already-created outputs. Resolve both through native Supabase identities.
  for (const row of prepared) {
    const input = records.find(source => String(source?.id || "") === row.id)?.fields || {};
    const hasParent = Object.prototype.hasOwnProperty.call(input, "Content_Item");
    const hasOutput = Object.prototype.hasOwnProperty.call(input, "Platform_Output");
    if (!hasParent && !hasOutput) continue;
    const patch = {};
    if (hasParent) {
      const links = recordLinkIds(input.Content_Item);
      if (links.length > 1) throw new Error("PRO Content_Item must have at most one parent");
      patch.content_item_id = links.length
        ? await resolveSupabaseLinkedId(env, "content_items", links[0]) : null;
      if (links.length && !patch.content_item_id)
        throw new Error("PRO Content_Item Supabase FK cannot be resolved");
    }
    if (hasOutput) {
      const links = recordLinkIds(input.Platform_Output);
      if (links.length > 1) throw new Error("PRO Platform_Output must have at most one output");
      patch.platform_output_id = links.length
        ? await resolveSupabaseLinkedId(env, "platform_outputs", links[0]) : null;
      if (links.length && !patch.platform_output_id)
        throw new Error("PRO Platform_Output Supabase FK cannot be resolved");
    }
    if (patch.platform_output_id) {
      const saved = await supabaseRest(env,
        `platform_outputs?id=eq.${encodeURIComponent(patch.platform_output_id)}`
          + "&select=id,platform,studio_output_type,content_item_id,error_messages&limit=1");
      const output = Array.isArray(saved) ? saved[0] : null;
      if (!output) throw new Error("PRO Platform_Output readback missing");
      const ownerIds = Array.isArray(output.error_messages?.Production_Request_Output)
        ? output.error_messages.Production_Request_Output : [];
      if (!ownerIds.includes(row.id)
          || output.platform !== String(input.Platform || row.fields?.Platform || "")
          || output.studio_output_type !== String(input.Output_Type || row.fields?.Output_Type || "")
          || (patch.content_item_id && output.content_item_id !== patch.content_item_id)) {
        throw new Error("PRO Platform_Output owner/plan mismatch; refusing incorrect FK");
      }
    }
    const linked=await supabaseRest(env,
      `production_request_outputs?airtable_record_id=eq.${encodeURIComponent(row.id)}&select=id,airtable_record_id,content_item_id,platform_output_id`,
      { method: "PATCH", body: patch, headers: { Prefer: "return=representation" } });
    if(!Array.isArray(linked)||linked.length!==1||linked[0].airtable_record_id!==row.id||
       Object.entries(patch).some(([key,value])=>linked[0][key]!==value))
      throw new Error("PRO reciprocal typed FK commit unverified");
  }
  return prepared;
}

/** Commit idea, settings, or slide writes. ok false leaves the Airtable call in place. */
export async function studioSideTableCommit(env, tableId, method, pathOrParams, rawBody) {
  if (studioWriteSource(env) !== "supabase") return { ok: false, reason: "airtable" };
  const kind = sideTableKind(env, tableId);
  if (!kind || kind === "output" || kind === "content") return { ok: false, reason: "table" };
  const verb = String(method || "GET").toUpperCase();
  if (verb === "PATCH" || verb === "POST") {
    const parsed = verb === "PATCH"
      ? parseAirtableMutationRecords(pathOrParams, rawBody)
      : parseAirtableCreateFields(rawBody).map((fields) => ({ id: mintAirtableRecordId(), fields }));
    if (!parsed.length) return { ok: false, reason: "no_records" };
    let records = null;
    if (kind === "idea") records = await commitIdeaRecords(env, parsed, {creating:verb === "POST"});
    else if (kind === "idea_batch") records = await commitIdeaBatchRecords(env, parsed);
    else if (kind === "slides") records = await commitSlideRecords(env, parsed);
    else if (kind === "review_ledger") {
      const table = REVIEW_LEDGER_TABLES[String(tableId)];
      if (!table) throw new Error("rendering_review_ledger_unknown_table");
      records = [];
      for (const row of parsed) {
        if (!NATIVE_GALLERY_RECORD.test(String(row?.id || "")) ||
            !isPlainObject(row.fields)) throw new Error("rendering_review_write_identity_invalid");
        const prior = verb === "PATCH"
          ? await readReviewLedger(env, tableId, {id:row.id,limit:1}) : [];
        if (verb === "PATCH" && prior.length !== 1) {
          throw new Error("rendering_review_patch_requires_existing_row");
        }
        const merged = {...(prior[0]?.fields || {}),...row.fields};
        if (verb === "PATCH" && prior[0]?.fields?.Row_Version != null &&
            row.fields?.Row_Version != null &&
            Number(row.fields.Row_Version) !== Number(prior[0].fields.Row_Version)+1) {
          throw new Error("rendering_review_row_version_advance_required");
        }
        const saved = await supabaseRest(env,
          table+"?on_conflict=airtable_record_id&select=airtable_record_id,fields,created_at",{
            method:"POST",
            headers:{Prefer:"resolution=merge-duplicates,return=representation"},
            body:[{airtable_record_id:row.id,fields:merged,updated_at:new Date().toISOString()}],
          });
        if (!Array.isArray(saved) || saved.length!==1 ||
            saved[0]?.airtable_record_id!==row.id) {
          throw new Error("rendering_review_supabase_commit_unconfirmed");
        }
        records.push(reviewLedgerRow(saved[0]));
      }
    }
    else if (kind === "native_gallery_jobs") {
      records = [];
      for (const row of parsed) {
        if (!NATIVE_GALLERY_RECORD.test(String(row?.id || "")) ||
            !isPlainObject(row.fields)) throw new Error("native_gallery_write_identity_invalid");
        const prior = verb === "PATCH"
          ? await readNativeGalleryLedger(env, { id: row.id, limit: 1 }) : [];
        if (verb === "PATCH" && prior.length !== 1)
          throw new Error("native_gallery_patch_requires_existing_row");
        const merged = { ...(prior[0]?.fields || {}), ...row.fields };
        if (!/^(ngjob_[A-Za-z0-9_-]{12,110})$/.test(String(merged.Job_ID || "")))
          throw new Error("native_gallery_job_id_invalid");
        const committed = await supabaseRest(env,
          "native_gallery_jobs?on_conflict=airtable_record_id&select=airtable_record_id,fields,created_at", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=representation" },
          body: [{ airtable_record_id: row.id, fields: merged,
            updated_at: new Date().toISOString() }],
        });
        if (!Array.isArray(committed) || committed.length !== 1 ||
            committed[0]?.airtable_record_id !== row.id) {
          throw new Error("native_gallery_supabase_commit_unconfirmed");
        }
        records.push(nativeGalleryLedgerRow(committed[0]));
      }
    }
    else if (kind === "pro_output") {
      records = await commitProOutputRecords(env, parsed, { insert: verb === "POST" });
    }
    else if (kind === "pipeline_settings" || kind === "engagement_settings") {
      records = await commitSettingRecords(
        env,
        kind === "engagement_settings" ? "engagement" : "pipeline",
        parsed,
        { insert: verb === "POST" },
      );
    } else if (kind === "exception_messages" && verb === "POST") {
      records = await createSupabaseExceptionRecoveryMessages(env, parsed);
    } else if (kind === "make_admin_queue") {
      records = await commitMakeAdminQueueRecords(env, parsed, { insert: verb === "POST" });
    } else if (kind === "recovery_ledger") {
      records = [];
      for (const row of parsed) {
        if (!row?.id) continue;
        const prior = verb === "PATCH"
          ? await readSupabaseQualityRecoveryEvent(env, row.id).catch(() => null)
          : null;
        const fields = {
          ...(isPlainObject(prior?.fields) ? prior.fields : {}),
          ...(isPlainObject(row.fields) ? row.fields : {}),
        };
        await mirrorQualityRecoveryEvent(env, { id: row.id, fields });
        records.push({ id: row.id, fields, createdTime: new Date().toISOString() });
      }
    }
    if (!records) return { ok: false, reason: "missing_row" };
    return { ok: records.length === parsed.length, records };
  }
  if (verb === "DELETE") {
    const id = sideRecordId(pathOrParams);
    if (!id) return { ok: false, reason: "no_records" };
    if (kind !== "idea" && kind !== "slides" && kind !== "pipeline_settings" && kind !== "engagement_settings") {
      return { ok: false, reason: "table" };
    }
    const table = kind === "idea" ? "idea_candidates" : kind === "slides" ? "carousel_slides" : "engagement_settings";
    const source = kind === "pipeline_settings" ? "pipeline" : kind === "engagement_settings" ? "engagement" : "";
    const filter = `airtable_record_id=eq.${encodeURIComponent(id)}`
      + (source ? `&payload->>source=eq.${source}` : "");
    const deleted = await supabaseRest(env, `${table}?${filter}&select=airtable_record_id`, {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    });
    if (!Array.isArray(deleted) || deleted.length !== 1 || deleted[0]?.airtable_record_id !== id) {
      return { ok: false, reason: "delete_not_confirmed" };
    }
    return { ok: true, records: [{ id, deleted: true }] };
  }
  return { ok: false, reason: "method" };
}
