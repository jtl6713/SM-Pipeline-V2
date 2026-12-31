/**
 * Incident #2670: Cloudflare -> Windows runner shared heavy-work admission.
 *
 * The Windows runner's durable SQLite governor is the SINGLE lease authority
 * for both Worker ready-production and Python producers. This path issues no
 * Supabase requests; failure to reach the broker NEVER permits heavy work.
 * Existing R2 ready-production entries are retained when admission is denied.
 */
export const WORKER_CLAIM_DENIALS = Object.freeze([
  "governor_disabled",
  "recovery_read_only",
  "maintenance_active",
  "database_probe_active",
  "preparation_active",
  "database_circuit",
  "probe_reserved",
  "lease_conflict",
  "preparation_waiting",
  "probe_busy",
  "producer_turn",
  "global_capacity",
  "worker_capacity",
  "fanout_turn_reserved"
]);
const IDEA_ID = /^rec[A-Za-z0-9]{14}$/;
const OWNER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HEARTBEAT_MS = 30_000;
const LEASE_CALL_TIMEOUT_MS = 7_000;

export async function runnerWorkerLease(
  env, action, ideaId, token,
  { transport = fetch } = {},
) {
  if (!["claim", "claim_autonomous_library_fanout", "claim_selected_vo", "confirm_selected_vo", "claim_selected_photo_fanout", "confirm_selected_photo_fanout", "renew", "release"].includes(action)
    || !IDEA_ID.test(String(ideaId || ""))
    || !OWNER_ID.test(String(token || ""))) {
    return { admitted: false, reason: "invalid_lease_identity" };
  }
  const runnerUrl = String(env?.PIPELINE_RUNNER_URL || "").trim().replace(/\/+$/, "");
  const secret = String(env?.PIPELINE_RUNNER_SHARED_SECRET || "").trim();
  if (!/^https:\/\//.test(runnerUrl) || !secret) {
    return { admitted: false, reason: "shared_admission_not_configured" };
  }
  try {
    const response = await transport(`${runnerUrl}/internal/workload/worker-lease`, {
      method: "POST",
      // Cloudflare Workers does not implement Fetch redirect mode "error";
      // constructing that request throws before the broker sees it. Observe
      // redirects without following them so the secret stays on this host.
      redirect: "manual",
      headers: { "Content-Type": "application/json", "X-Pipeline-Secret": secret },
      body: JSON.stringify({ action, idea_id: ideaId, token }),
      signal: typeof AbortSignal?.timeout === "function"
        ? AbortSignal.timeout(LEASE_CALL_TIMEOUT_MS) : undefined,
    });
    const result = await response.json().catch(() => ({}));
    if (action === "release") {
      return { released: response.ok && result?.released === true };
    }
    if (!response.ok || result?.ok !== true || result?.admitted !== true) {
      // Fixed diagnostic codes only. No response text, URL, secret or
      // remote exception is exposed. Retry only explicit, valid 429 denial.
      const code = Number(response.status);
      const reason = code === 429 && result?.ok === true && result?.admitted === false
        ? "capacity_or_circuit"
        : code >= 300 && code <= 399 ? "broker_redirect_rejected"
        : code === 401 || code === 403 ? "broker_auth_denied"
        : code === 400 || code === 413 || code === 422 ? "broker_request_rejected"
        : code >= 500 && code <= 599 ? "broker_http_unavailable"
        : response.ok ? "broker_receipt_invalid" : "broker_unavailable";
      const fanout = action === "claim_autonomous_library_fanout";
      const detail = reason === "capacity_or_circuit" && ((fanout && result.denial_reason === "fanout_turn_created") ||
          ((action === "claim" || fanout) && WORKER_CLAIM_DENIALS.includes(result?.denial_reason)))
        ? { denial_reason: result.denial_reason } : {};
      return { admitted: false, reason, ...detail, http_status: Number.isInteger(code) && code >= 100 && code <= 599 ? code : null };
    }
    const capability=result.pending_variant_admission==="studio.pending-variant-admission.1"?{pending_variant_admission:true,
      ...(result.restored_pending_variant_admission==="studio.restored-pending-variant-admission.1"?{restored_pending_variant_admission:true}:{})}:{};
    return result.recovery_probe === true ? { admitted: true, recovery_probe: true,...capability } : { admitted: true,...capability };
  } catch (error) {
    // A timeout, 502, invalid JSON or uncertain claim outcome must not
    // start new work; token-only release can be attempted by the caller.
    return { admitted: false, reason: ["TimeoutError","AbortError"].includes(error?.name) ? "broker_timeout" : "broker_transport_unavailable" };
  }
}

export function startRunnerWorkerLeaseHeartbeat(
  env, ideaId, token, { transport = fetch, heartbeatMs = HEARTBEAT_MS } = {},
) {
  let lost = false;
  let stopped = false;
  let inFlight = Promise.resolve();
  const timer = setInterval(() => {
    if (stopped || lost) return;
    inFlight = inFlight.then(async () => {
      if (stopped || lost) return;
      const result = await runnerWorkerLease(env, "renew", ideaId, token, { transport });
      if (!result.admitted) lost = true;
    }).catch(() => { lost = true; });
  }, heartbeatMs);
  return {
    assertOwned() {
      if (lost) throw new Error("shared_workload_lease_lost");
    },
    async stop() {
      stopped = true;
      clearInterval(timer);
      await inFlight;
    },
  };
}


// A Ready-production claim already owns the same Runner key. Borrow that
// exact owner; only a standalone draft admission may claim/release a new one.
export async function withIdeaDraftAdmissionLease(env, ideaId, {
  existingClaim = null, readClaim, work, fail = (message) => new Error(message),
  broker = runnerWorkerLease, uuid = () => crypto.randomUUID(), now = Date.now,
}) {
  const borrowed = existingClaim !== null;
  const token = borrowed ? existingClaim?.owner : uuid();
  if (!IDEA_ID.test(String(ideaId || "")) || !OWNER_ID.test(String(token || "")))
    throw fail("Idea production admission identity is unverified");
  const matches = job => job?.idea_id === ideaId && job.owner === token &&
    job.status === "running" && Number(job.lease_expires_ms || 0) > now();
  if (borrowed && (!matches(existingClaim.job) || typeof readClaim !== "function"))
    throw fail("Ready-production claim is unverified");
  const assertOwned = async () => {
    if (borrowed && !matches(await readClaim(ideaId)))
      throw fail("Ready-production claim lost");
    if (!(await broker(env, "renew", ideaId, token)).admitted)
      throw fail("Idea production admission lease lost");
  };
  if (!borrowed && !(await broker(env, "claim", ideaId, token)).admitted)
    throw fail("Idea production admission is busy; refresh and retry");
  try {
    if (borrowed) await assertOwned();
    return await work(assertOwned);
  } finally {
    if (!borrowed) await broker(env, "release", ideaId, token);
  }
}

