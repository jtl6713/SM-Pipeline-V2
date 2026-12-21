// Counts only. No job payload, database reads, catalog lookup or admission action.
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
const runnerHost = "https://pipeline.chicagoshining.com";

async function read(url, headers, fetchHealth) {
  try {
    const response = await fetchHealth(url, {
      method: "GET", redirect: "manual", signal: AbortSignal.timeout(4500),
      headers: {Accept:"application/json", "Cache-Control":"no-cache", ...headers}
    });
    if (response.ok) return await response.json();
  } catch { /* One unavailable host must not hide the other. */ }
  return null;
}

// A fixed-size, read-only summary of the job records already returned by /health.
// Count distinct renderer job IDs, not platform outputs or internal child retries.
// Retained records are not guaranteed to cover a process restart; do not assert complete history.
const HOUR = 3600000;
export function hourlyRenderHistory(jobs, now) {
  if (!Array.isArray(jobs) || !Number.isSafeInteger(now)) return null;
  const start = Math.floor(now / HOUR) * HOUR - 23 * HOUR;
  const buckets = Array.from({length:24}, () => [0,0,0]);
  const seen = new Set();
  function add(value, column) {
    const at = typeof value === "string" ? Date.parse(value) : NaN;
    if (!Number.isFinite(at) || at < start || at > now) return;
    buckets[Math.floor((at-start)/HOUR)][column]++;
  }
  for (const job of jobs) {
    if (typeof job?.jobId !== "string" || !job.jobId || seen.has(job.jobId)) continue;
    seen.add(job.jobId);
    add(job.createdAt, 0);
    // Public health status is receipt-aware for managed renders. Never infer a
    // terminal event from a retry, a missing job or a rejected submission.
    if (job.status === "completed") add(job.completedAt || job.updatedAt, 1);
    else if (job.status === "failed") add(job.updatedAt, 2);
  }
  return {start,buckets};
}

export async function sampleActivity(env, fetchHealth) {
  const origin = String(env.PIPELINE_RUNNER_URL || "").trim().replace(/\/+$/, "");
  const secret = String(env.PIPELINE_RUNNER_SHARED_SECRET || "").trim();
  const [r, h] = await Promise.all([
    origin === runnerHost && secret
      ? read(runnerHost + "/internal/workload/snapshot", {"X-Pipeline-Secret":secret}, fetchHealth)
      : null,
    read("https://render.chicagoshining.com/health", {}, fetchHealth)
  ]);
  const c = h?.remotionExecutionCapacity;
  const max = count(h?.remotionMaxConcurrent);
  const verified = c?.version === 1 && c.enabled === true && max > 0 && c.configured === max &&
    count(c.available) !== null && count(c.reserved) !== null && c.available + c.reserved <= max;
  const at = Date.now();
  const renderHistory = h?.ok === true ? hourlyRenderHistory(h.remotionJobs, at) : null;
  return {
    at,
    ...(renderHistory ? {renderHistory} : {}),
    render: h?.ok === true ? {
      active: count(h.remotionActiveRenders), queued: count(h.remotionQueuedRenders), max,
      free: verified && h.admissionFence?.admissionClosed === false && c.exclusive === false ? c.available : null,
      closed: h.admissionFence?.admissionClosed === true || c?.exclusive === true
    } : null,
    runner: r?.ok === true && r.enabled === true && r.scope === "single_windows_host" ? {
      availableBytes: count(r.available_physical_bytes),
      active: count(r.active_jobs), queued: count(r.queued_jobs), paused: count(r.paused_jobs),
      ready: count(r.runnable_queued_jobs), groups: count(r.active_photo_groups),
      heavy: count(r.combined_heavy_active), limit: count(r.max_jobs),
      held: r.admission_paused === true || r.recovery_read_only === true
    } : null
  };
}

// A bounded stream shares the normal admin authorization across twelve observations.
// A new request must pass Studio authorization again. Stop on cancellation or backpressure.
export function activityResponse(env, fetchHealth) {
  const encoder = new TextEncoder();
  let timer, wake, stopped = false, remaining = 12, next = 0;
  const expires = Date.now() + 180000;
  const stream = new ReadableStream({
    async pull(controller) {
      if (Date.now() < next) await new Promise(resolve => {
        wake = resolve;
        timer = setTimeout(resolve, next - Date.now());
      });
      if (stopped) return;
      if (Date.now() >= expires) return controller.close();
      next = Date.now() + 15000;
      const sample = await sampleActivity(env, fetchHealth);
      if (stopped) return;
      controller.enqueue(encoder.encode(JSON.stringify(sample) + "\n"));
      if (--remaining === 0 || (!sample.runner && !sample.render)) controller.close();
    },
    cancel() { stopped = true; clearTimeout(timer); wake?.(); }
  }, {highWaterMark:0});
  return new Response(stream, {headers:{
    "Content-Type":"application/x-ndjson; charset=utf-8",
    "Cache-Control":"private, no-store, no-transform", "X-Content-Type-Options":"nosniff"
  }});
}
