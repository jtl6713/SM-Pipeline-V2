import { initialProductionMode, productionRouting } from "./production-mode-policy.mjs";

// Capture is intentionally separate from routing/activation. Enabling this
// flag only records mode metadata on newly created Ideas.
export const PRODUCTION_MODE_CAPTURE_FLAG = "STUDIO_PRODUCTION_MODE_CAPTURE";
export const NEW_IDEA_MODE_CAPTURE_RELEASE = true;
export const MODE_FIELD = "Studio_Production_Mode";
export const SOURCE_FIELD = "Studio_Production_Source";
export function productionModeCaptureEnabled(env) {
  return env?.[PRODUCTION_MODE_CAPTURE_FLAG] === "true" ||
    (NEW_IDEA_MODE_CAPTURE_RELEASE && /^https:\/\/vkwvscgisqsbuwagdvtb\.supabase\.co\/?$/.test(String(env?.SUPABASE_URL || "")));
}
// #3334 uses a reviewed source release, not an additional Cloudflare binding.
export const EXISTING_IDEA_MODE_RELEASE = true;
export function scopedIdeaModeTransitionEnabled(env) {
  return env?.STUDIO_IDEA_MODE_TRANSITION === "true" ||
    (EXISTING_IDEA_MODE_RELEASE && /^https:\/\/vkwvscgisqsbuwagdvtb\.supabase\.co\/?$/.test(String(env?.SUPABASE_URL || "")));
}
export function ideaProductionModeSelect(env) {
  return productionModeCaptureEnabled(env) || scopedIdeaModeTransitionEnabled(env) ? ",production_mode,production_source" : "";
}

// Only enable explicit human opt-in when the complete runtime boundaries
// have been independently validated. No default changes on existing records.
export function manualIdeaCaptureEnabled(env) {
  return productionModeCaptureEnabled(env)&&env?.STUDIO_PRODUCTION_MODE_ROUTING==="true"&&
    env?.STUDIO_PRODUCTION_EDITOR_GUARD==="true"&&env?.STUDIO_MANUAL_IDEA_CREATE==="true";
}
// The caller is a trusted, authorized server creation entrypoint. Model
// generated Ideas and dedicated callers use the automatic-only default.
export function newIdeaProductionCapture(env, source, {requestedMode,humanChoice=false}={}) {
  if(requestedMode==="manual"&&!manualIdeaCaptureEnabled(env)) throw new Error("Manual Production opt-in is not yet enabled");
  if (!productionModeCaptureEnabled(env)) return {};
  return {[MODE_FIELD]:initialProductionMode({source,requestedMode,humanChoice}),[SOURCE_FIELD]:source};
}

// Only new POST rows can carry this internal capture marker. Generic edits,
// retries, and legacy JSON bags cannot overwrite typed authority.
export function splitIdeaProductionCapture(env, fields, {creating=false}={}) {
  const clean={...(fields||{})};
  const mode=clean[MODE_FIELD],source=clean[SOURCE_FIELD];
  delete clean[MODE_FIELD];
  delete clean[SOURCE_FIELD];
  let typed={};
  if (productionModeCaptureEnabled(env) && creating &&
      (mode!==undefined || source!==undefined)) {
    if (mode==="manual" && (!manualIdeaCaptureEnabled(env)||source!=="idea"))
      throw new Error("Invalid new Idea Production capture");
    if (mode!==initialProductionMode({source,requestedMode:mode,humanChoice:mode==="manual"}))
      throw new Error("Invalid new Idea Production capture");
    typed={production_mode:mode,production_source:source};
  }
  return {fields:clean,typed};
}

// Never trust a legacy JSON bag or a half-populated typed pair. Projection is
// read-only; no routing or scheduling authority is granted here.
export function projectIdeaProductionMode(row, fields={}) {
  const clean={...fields};
  delete clean[MODE_FIELD];
  delete clean[SOURCE_FIELD];
  const route=productionRouting({source:row?.production_source,persistedMode:row?.production_mode});
  if (route.source && route.mode && route.mode===row?.production_mode) {
    clean[MODE_FIELD]=route.mode;
    clean[SOURCE_FIELD]=route.source;
  }
  return clean;
}

/** Only the canonical shaped record can veto legacy automatic admission.
 * Null legacy mode grants no new authority; existing eligibility remains intact.
 */
export function isExplicitManualIdea(idea) {
  return idea?.fields?.[SOURCE_FIELD]==="idea" && idea.fields[MODE_FIELD]==="manual";
}

/** Coordinated #3094 runtime cutover, no additional Cloudflare bindings.
 * Only the reviewed production target receives this capability bundle.
 * Legacy rows remain unchanged and existing operational queues are not filtered.
 */
export const GLOBAL_PRODUCTION_MODE_RELEASE = true;
export function productionModeReleaseEnv(env) {
  if (!GLOBAL_PRODUCTION_MODE_RELEASE ||
      !/^https:\/\/vkwvscgisqsbuwagdvtb\.supabase\.co\/?$/.test(String(env?.SUPABASE_URL || ""))) return env;
  return {...env,
    STUDIO_PRODUCTION_MODE_CAPTURE:"true",
    STUDIO_PRODUCTION_MODE_ROUTING:"true",
    STUDIO_PRODUCTION_EDITOR_GUARD:"true",
    STUDIO_MANUAL_IDEA_CREATE:"true",
    STUDIO_DEDICATED_PRODUCTION_ROUTES:"true",
    STUDIO_AUTOMATIC_EZ_INTAKE:"true",
    STUDIO_STORYBOARD_AUTO_HANDOFF:"true",
    STUDIO_DEDICATED_VIBE_INTAKE:"true",
  };
}
