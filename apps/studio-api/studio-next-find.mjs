/**
 * New Studio "Let Studio find ideas" (#6221).
 *
 * Uses the existing idea batch records and the existing durable queue on the
 * production machine. That queue takes at most 10 ideas per job and runs one
 * job at a time, so a larger request is split here and worked through in order.
 */
import { studioSupabaseConfigured, supabaseRest } from "./supabase-pipeline-reads.mjs";

export const NEXT_FIND_ROUTE = "/api/next/find";
const JOB_MAX = 10, NEW_MAX = 20, REFRESH_MAX = 50, TOTAL_MAX = 50;
const OPEN_MS = 20 * 60 * 1000;
const count = value => (Number.isInteger(value) && value >= 0 ? value : NaN);

/** New ideas and photo ideas stay separate jobs, so the split is exact. */
export function findPlan(body) {
  const fresh = count(body?.new), refresh = count(body?.refresh);
  if (!(fresh <= NEW_MAX && refresh <= REFRESH_MAX && fresh + refresh >= 1 && fresh + refresh <= TOTAL_MAX)) return null;
  const split = (total, mode) => Array.from({ length: Math.ceil(total / JOB_MAX) }, (_, i) => ({ mode, count: Math.min(JOB_MAX, total - i * JOB_MAX) }));
  return [...split(refresh, "existing"), ...split(fresh, "explore")];
}

/** The newest request only: its jobs are all created within a minute of each other. */
export function searchProgress(rows, now = Date.now()) {
  const dated = (rows || []).map(row => ({ ...row, at: Date.parse(row.requested_at) })).filter(row => Number.isFinite(row.at));
  const newest = Math.max(0, ...dated.map(row => row.at));
  const run = dated.filter(row => newest - row.at <= 60_000);
  const sum = key => run.reduce((total, row) => total + (Number(row[key]) || 0), 0);
  const open = run.filter(row => ["Pending", "Running"].includes(row.status));
  // Ideas from a search without the marker went straight into production.
  const auto = run.filter(row => row.waits !== true).reduce((total, row) => total + (Number(row.generated_count) || 0), 0);
  return { ok: true, auto, started_at: newest ? new Date(newest).toISOString() : null, requested: sum("requested_count"), found: sum("generated_count"),
    searching: open.length > 0 && now - newest < OPEN_MS, unfinished: open.length > 0 && now - newest >= OPEN_MS };
}

const readRuns = (env, profileId, rest) => rest(env,
  `idea_batches?content_profile_airtable_id=eq.${encodeURIComponent(profileId)}&requested_at=gte.${encodeURIComponent(new Date(Date.now() - 60 * 60 * 1000).toISOString())}`
  + "&select=status,requested_count,generated_count,requested_at,waits:fields->Waits_For_Tick&order=requested_at.desc&limit=10");

export async function readSearch(env, profileId, { rest = supabaseRest } = {}) {
  if (!studioSupabaseConfigured(env)) throw new Error("Search status unavailable");
  const rows = await readRuns(env, profileId, rest);
  if (!Array.isArray(rows)) throw new Error("Search status unavailable");
  return searchProgress(rows);
}

async function queueJob(env, batch, profileId, job, send) {
  const base = String(env.PIPELINE_RUNNER_URL || "").trim().replace(/\/+$/, "");
  const secret = String(env.PIPELINE_RUNNER_SHARED_SECRET || "");
  let response;
  try {
    response = await send(base + "/jobs/i1-durable", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Pipeline-Secret": secret }, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ batch_record_id: batch.id, profile_record_id: profileId, requested_count: job.count, quality: "Highest Quality", asset_sourcing_mode: job.mode }),
    });
  } catch { return "unknown"; } // The queue may have it. Never send the job again.
  const receipt = await response.json().catch(() => null);
  if (response.status === 202) return receipt?.accepted ? "queued" : "unknown";
  return "refused";
}

export async function startSearch(env, { profile, body, authorization }, { HttpError, createBatch, updateBatch, rest = supabaseRest, send = fetch }) {
  const plan = findPlan(body);
  if (!plan) throw new HttpError(400, `Choose up to ${NEW_MAX} new ideas and ${REFRESH_MAX} refresh ideas, ${TOTAL_MAX} at most in all`);
  const name = profile.fields.Brand_Name || "This profile";
  // Photos are matched by place. A subject profile cannot be refreshed from them yet.
  if (body.refresh > 0 && String(profile.fields.Subject || "").trim()) throw new HttpError(409, `${name} has no photos to refresh from yet. Choose New ideas`);
  if (!/^https:\/\//.test(String(env.PIPELINE_RUNNER_URL || "")) || !env.PIPELINE_RUNNER_SHARED_SECRET) throw new HttpError(503, "Studio can't look for ideas right now");
  if ((await readSearch(env, profile.id, { rest })).searching) throw new HttpError(409, "Studio is already finding ideas. Wait for it to finish");
  // Every idea waits for the user's tick. Auto approve skips it for refresh
  // ideas only, and only when this request asks and the profile has it saved.
  const auto = body.auto_approve === true && profile.fields.Studio_Next_Auto_Approve === true;
  let queued = 0;
  for (const job of plan) {
    const waits = !(auto && job.mode === "existing");
    const batch = await createBatch(env, profile, job.count, "Highest Quality", authorization, job.mode, waits ? { Waits_For_Tick: true } : {});
    // Without the saved marker these ideas would go straight into production.
    if (waits && batch?.fields?.Waits_For_Tick !== true) {
      await updateBatch(env, batch.id, { Status: "Failed", Completed_At: new Date().toISOString(), Error: "The tick marker was not saved" }).catch(() => {});
      break;
    }
    const result = await queueJob(env, batch, profile.id, job, send);
    if (result !== "refused") { queued += job.count; continue; }
    await updateBatch(env, batch.id, { Status: "Failed", Completed_At: new Date().toISOString(), Error: "The idea queue refused this request" }).catch(() => {});
    break;
  }
  if (!queued) throw new HttpError(503, "Studio can't look for ideas right now. Try again in a few minutes");
  return { ok: true, requested: queued, asked: plan.reduce((total, job) => total + job.count, 0) };
}
