// Sends owner-approved ideas to Production, the same way Studio's "Prepare to
// Ready for Review" button does. The approved list is deploy/ideas-to-production.json.
//
// It only saves the queue request on each idea, using Studio's own functions.
// The Worker then repeats its permission, photo and capacity checks before any
// work starts. Nothing here approves, schedules or publishes a post.
// Every idea is checked before the first save, and no save is ever retried.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { SELECTED_VO_PENDING, PENDING_SELECT, buildSelectedVoIntent, writeSelectedVoIntent } from "../../apps/studio-api/selected-voiceover-pending.mjs";

const ID = /^rec[A-Za-z0-9]{14}$/;
export const MAX_IDEAS = 10;
const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);

export function validateBatch(batch) {
  const ideas = batch?.ideas;
  if (!batch?.batch || !batch.approval || !ID.test(batch.approved_by || "")) throw new Error("batch needs a name, an approver's Studio user id and the approval");
  if (!Array.isArray(ideas) || !ideas.length || ideas.length > MAX_IDEAS) throw new Error(`batch needs 1 to ${MAX_IDEAS} ideas`);
  if (new Set(ideas.map((i) => i.id)).size !== ideas.length) throw new Error("batch repeats an idea");
  for (const idea of ideas) {
    if (!ID.test(idea.id || "") || !idea.title) throw new Error("idea needs an id and a title");
    const photos = idea.photos;
    if (!Array.isArray(photos) || photos.length < 2 || photos.length > 10 || new Set(photos).size !== photos.length || !photos.every((p) => ID.test(p))) {
      throw new Error(`${idea.id} needs 2 to 10 different photos`);
    }
  }
  return batch;
}

export async function run({ batch, env, rest, shape, openRequests, authorize, defaults, log = console.log, uuid = randomUUID, now = () => new Date().toISOString() }) {
  validateBatch(batch);
  const authorization = await authorize(batch.approved_by);
  if (!authorization?.authorized || !authorization.permissions?.ideas_promote || !authorization.permissions?.production_configure) {
    throw new Error(`approver cannot send ideas to Production: ${authorization?.authorization_error || "permission missing"}`);
  }
  if (authorization.user?.record_id !== batch.approved_by) throw new Error("approver identity does not match");
  const ready = [];
  for (const want of batch.ideas) {
    const rows = await rest(env, `idea_candidates?airtable_record_id=eq.${want.id}&select=${PENDING_SELECT}&limit=2`);
    const row = rows?.[0];
    const stop = (why) => { throw new Error(`${want.id} ${want.title}: ${why}. Nothing was sent.`); };
    if (!Array.isArray(rows) || rows.length !== 1 || row.airtable_record_id !== want.id || !row.updated_at || !row.payload) stop("idea not verified");
    if (row.candidate_title !== want.title) stop("title changed");
    const idea = shape(row);
    const f = idea.fields;
    if (!same(f.Studio_Matched_Media_Assets, want.photos)) stop("saved photos changed since approval");
    const sent = row.payload[SELECTED_VO_PENDING]?.status || (row.payload.Studio_Selected_VO_Receipt ? "accepted" : null);
    if (sent) { log(`skip ${want.title}: already ${sent}`); continue; }
    if (row.production_mode !== "automatic" || row.production_source !== "idea") stop("not on the automatic route");
    if (f.Production_Content_Type !== "Vertical Short Video" || f.Production_Include_Voiceover === "No") stop("not a narrated short");
    if (!Array.isArray(f.Content_Profile) || f.Content_Profile.length !== 1) stop("profile not verified");
    const open = await openRequests(env, want.id);
    if (!Array.isArray(open) || open.length || f["Production Requests"]?.length) stop("already has a Production request");
    const platforms = defaults(idea).platforms;
    const saved = f.Production_Target_Platforms || [];
    // No saved platforms means the standard set, the same as Studio's automatic route.
    if (!platforms.length || (saved.length && (platforms.length !== new Set(saved).size || saved.some((p) => !platforms.includes(p))))) stop("platforms not verified");
    // Throws for a held, promoted or photo-waiting idea, or a changed photo selection.
    const intent = buildSelectedVoIntent({ idea, authorization, ids: want.photos, profileId: f.Content_Profile[0], id: uuid(), now: now() });
    ready.push({ want, row, intent, productionRoute: { content_type: "Vertical Short Video", platforms } });
    log(`check ${want.title}: ok, ${want.photos.length} photos, ${platforms.join("/")}`);
  }
  for (const { want, row, intent, productionRoute } of ready) {
    await writeSelectedVoIntent(env, rest, row, intent, { productionRoute });
    log(`sent ${want.title}`);
  }
  return ready.length;
}

async function main() {
  const batch = JSON.parse(readFileSync(new URL("../../deploy/ideas-to-production.json", import.meta.url), "utf8"));
  const env = { SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY };
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("database key is missing");
  const reads = await import("../../apps/studio-api/supabase-pipeline-reads.mjs");
  const { ROLE_PERMISSIONS } = await import("../../apps/studio-api/worker.js");
  const { loadAuthorizationFromSupabase } = await import("../../apps/studio-api/supabase-auth-mirror.mjs");
  const { productionRequestDefaultsFromIdea } = await import("../../apps/studio-api/worker-functions-02.mjs");
  const count = await run({
    batch, env, rest: reads.supabaseRest, shape: reads.airtableShapedIdeaFromSupabase,
    openRequests: reads.listSupabaseOpenProductionRequestRefsForIdea,
    authorize: async (userId) => {
      const users = await reads.supabaseRest(env, `studio_users?airtable_record_id=eq.${userId}&select=email&limit=2`);
      if (users?.length !== 1 || !users[0].email) throw new Error("approver not verified");
      const email = users[0].email;
      return loadAuthorizationFromSupabase(env, email, { email, source: "github-ideas-to-production" }, { rolePermissions: ROLE_PERMISSIONS });
    },
    defaults: productionRequestDefaultsFromIdea, log: (line) => console.log(`IDEAS ${line}`),
  });
  console.log(`IDEAS done: sent=${count}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main();
    process.exit(0);
  } catch (error) {
    // GitHub logs are public: one short line, with no address or link in it.
    const reason = String(error?.message || error).replace(/\S+@\S+|https?:\S+/g, "[hidden]").replace(/[^\x20-\x7e]/g, " ").slice(0, 200);
    console.log(`IDEAS stopped: ${reason}`);
    process.exit(1);
  }
}
