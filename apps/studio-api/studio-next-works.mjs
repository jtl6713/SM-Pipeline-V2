/**
 * New Studio "In the works" (#6221): every approved idea until the owner's final
 * approval, and what is ready for it. One small read-only RPC. The open page asks
 * again while something is moving, so this stays separate from the larger home read.
 */
import { studioSupabaseConfigured, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const NEXT_WORKS_ROUTE = "/api/next/works";
/** A video normally takes well under an hour. Six hours without a step forward is worth a look. */
export const STUCK_HOURS = 6;
const DOING = new Set(["finding", "photos_needed", "video_needed", "video_setup", "setup", "cropping", "changes"]);
const time = value => { const at = Date.parse(value); return Number.isFinite(at) ? at : null; };
const whole = value => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
const recordId = value => (/^rec[A-Za-z0-9]+$/.test(value || "") ? value : null);

/** Why it needs a look, in order of what would help most. Null when it is moving. */
export function problemOf(row, now) {
  if (row.doing === "photos_needed") return "photos";
  if (row.doing === "video_needed") return "video";
  if (row.failed === true) return "failed";
  const moved = time(row.moved_at);
  return moved !== null && now - moved >= STUCK_HOURS * 3600_000 ? "quiet" : null;
}
export function shapeNextWorks(raw) {
  if (!raw || !Array.isArray(raw.works) || !Array.isArray(raw.ready)) throw new Error("Progress unavailable");
  const now = time(raw.generated_at) ?? Date.now();
  const base = row => ({ id: row.id, profile_id: row.profile_id, title: String(row.title || "Untitled"), number: row.number ?? null, photo: recordId(row.photo), posts: whole(row.posts) });
  return { ok: true, generated_at: raw.generated_at || null, works_total: whole(raw.works_total), ready_total: whole(raw.ready_total),
    works: raw.works.filter(row => row?.id && [0, 1, 2].includes(row.stage)).map(row => ({ ...base(row), stage: row.stage, doing: DOING.has(row.doing) ? row.doing : null,
      request_id: recordId(row.request_id), photos: whole(row.photos), made: whole(row.made), started_at: row.started_at || null, moved_at: row.moved_at || null, problem: problemOf(row, now) })),
    ready: raw.ready.filter(row => row?.id).map(base) };
}
export async function readNextWorks(env, authorization, { rest = supabaseRest } = {}) {
  const organization = authorization?.organization?.record_id;
  if (!organization || !studioSupabaseConfigured(env)) throw new Error("Progress unavailable");
  return shapeNextWorks(await rest(env, "rpc/studio_next_works", { method: "POST", body: { p_organization: organization }, headers: { Prefer: "return=representation" } }));
}

/** One video's posts, and which can be watched already. Only for a video this organization's own list holds. */
export const nextPostsId = pathname => /^\/api\/next\/works\/(rec[A-Za-z0-9]{14})\/posts$/.exec(pathname)?.[1] || null;
const ORDER = ["Instagram Reel", "Facebook Reel", "TikTok Video", "YouTube Short", "Instagram Story", "Facebook Story"];
export function shapeNextPosts(rows) {
  if (!Array.isArray(rows)) throw new Error("Posts unavailable");
  const place = name => (ORDER.indexOf(name) + ORDER.length + 1) % (ORDER.length + 1);
  return rows.filter(row => recordId(row?.airtable_record_id)).map(row => {
    const made = row.render_status === "Rendered" && Boolean(row.studio_preview_url);
    return { id: row.airtable_record_id, name: String(row.platform_output_type || "Post"), video: made && /\.mp4(?:$|\?)/i.test(row.studio_preview_url),
      state: made ? "made" : /fail|error/i.test(row.render_status || "") ? "failed" : row.render_status === "Rendering" ? "making" : "waiting" };
  }).sort((a, b) => place(a.name) - place(b.name));
}
export async function readNextPosts(env, authorization, id, { rest = supabaseRest } = {}) {
  const { works, ready } = await readNextWorks(env, authorization, { rest });
  if (![...works, ...ready].some(row => row.id === id)) return null;
  const query = new URLSearchParams({ select: "airtable_record_id,platform_output_type,render_status,studio_preview_url,content_items!inner(airtable_record_id)", "content_items.airtable_record_id": `eq.${id}`, limit: "30" });
  return { ok: true, id, posts: shapeNextPosts(await rest(env, `platform_outputs?${query}`)) };
}
