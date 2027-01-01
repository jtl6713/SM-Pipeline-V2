/**
 * New Studio home (#6221).
 * Budget: one RPC per page open, manual refresh or finished action. No polling.
 * Response is four small rows plus at most 300 short idea rows.
 */
import { supabaseRest, studioSupabaseConfigured } from "./supabase-pipeline-reads.mjs";

export const NEXT_DEFAULT_TARGET = 400;
const TYPES = new Set(["refresh", "new", "own", "script"]);
const whole = value => (Number.isSafeInteger(value) && value >= 0 ? value : null);

/** One plain sentence: drop shot lists and the saved place and photo notes. */
export function ideaSentence(summary) {
  const text = String(summary || "").split(/\b(?:Suggested shots|Primary location|Await owner-)/i)[0].trim();
  return (/^.+?[.!?](?=\s|$)/s.exec(text)?.[0] || text).slice(0, 220);
}

/** Days of posts at the pace already on the calendar for the next 14 days. */
export function daysOfPosts(posts, next14) {
  return posts > 0 && next14 > 0 ? Math.round(posts / (next14 / 14)) : null;
}

export function shapeNextHome(raw) {
  if (!raw || !Array.isArray(raw.profiles) || !Array.isArray(raw.ideas)) throw new Error("Pipeline summary unavailable");
  const profiles = raw.profiles.map((row) => {
    const n = ["total", "producing", "approval", "scheduled", "posts", "next14", "target"].map(key => whole(row?.[key]));
    // A broken count must never be shown as an empty pipeline.
    if (!row?.id || n.includes(null) || n[0] !== n[1] + n[2] + n[3]) throw new Error("Pipeline summary unavailable");
    return { id: row.id, name: String(row.name || "Profile"), count: n[0], in_production: n[1],
      ready_for_approval: n[2], scheduled: n[3], days: daysOfPosts(n[4], n[5]),
      target: n[6] || NEXT_DEFAULT_TARGET, practice: row.practice === true,
      // The server decides what may be changed; the page only follows it.
      can_edit: row.can_edit === true, auto_approve: row.auto_approve === true,
      // The practice profile is about a subject, and photos are matched by place.
      can_refresh: row.practice !== true };
  });
  const known = new Map(profiles.map(row => [row.id, row]));
  const ideas = raw.ideas.filter(row => row?.id && known.has(row.profile_id)).map(row => ({
    id: row.id, profile_id: row.profile_id, title: String(row.title || "Untitled idea"),
    sentence: ideaSentence(row.summary), type: TYPES.has(row.type) ? row.type : "own", on_hold: row.held === true,
    // Full text is needed only where an idea can be acted on.
    ...(known.get(row.profile_id).can_edit ? { text: String(row.summary || row.title || "") } : {}),
  }));
  return { ok: true, generated_at: raw.generated_at || null, profiles, ideas,
    ideas_total: whole(raw.ideas_total) ?? ideas.length };
}

export async function readNextHome(env, authorization, { rest = supabaseRest } = {}) {
  const organization = authorization?.organization?.record_id;
  if (!organization || !studioSupabaseConfigured(env)) throw new Error("Pipeline summary unavailable");
  return shapeNextHome(await rest(env, "rpc/studio_next_home", {
    method: "POST", body: { p_organization: organization }, headers: { Prefer: "return=representation" },
  }));
}

/** option is "target" or "auto_approve". Returns the saved value, or null if the profile is not open. */
export async function saveNextOption(env, { organization, profileId, option, value }, { rest = supabaseRest } = {}) {
  return rest(env, "rpc/studio_next_set_option", {
    method: "POST", body: { p_organization: organization, p_profile: profileId, p_option: option, p_value: value }, headers: { Prefer: "return=representation" },
  });
}

export async function commitNextApproval(env, { ideaId, actor, profileId, mode, revision }, { rest = supabaseRest } = {}) {
  return rest(env, "rpc/studio_transition_idea_mode_3094", {
    method: "POST", headers: { Prefer: "return=representation" },
    body: { p_idea: ideaId, p_profile: profileId, p_actor: actor, p_mode: mode, p_revision: revision },
  });
}
