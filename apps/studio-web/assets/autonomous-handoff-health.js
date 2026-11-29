(() => {
  "use strict";
  // #2574: A time-of-day countdown is not evidence of a successful handoff.
  // Display the saved autonomous attempt's real outcomes without user action.
  const ID = "ideasHandoffHealth";
  const base = String(window.CHICAGOSHINING_STUDIO_CONFIG?.apiBase || "").replace(/\/$/, "")
    || window.location.origin;
  const node = () => document.getElementById(ID);
  const visible = () => document.getElementById("page-ideas")?.classList.contains("active");

  // Run-level capacity stops are expected, not failed handoffs. Explicit
  // failed rows still win over a benign top-level reason.
  const expectedRunSkips = new Set([
    "global_idea_target_met", "open_ideas_cap", "scheduled_target_met",
    "scheduled_over_1009", "hour_quota_met", "already_ran_slot",
    "resume_only_idle", "not_top_of_hour", "in_flight"
  ]);
  const expectedRowSkips = new Set(["manual_production", "skip_factory_revision_open"]);
  const statusOf = row => String(row?.status || "").trim().toLowerCase();
  const reasonOf = row => String(row?.skip_reason || row?.error || (typeof row?.skipped === "string" ? row.skipped : "") || "").trim();

  function summary(run) {
    const rows = Array.isArray(run?.resumed) ? run.resumed : [];
    const failed = rows.filter(row => {
      const status = statusOf(row);
      return status === "failed" || status === "error" ||
        (status === "skipped" && !expectedRowSkips.has(reasonOf(row)));
    });
    const status = statusOf(run);
    const reason = reasonOf(run);
    const generalFailure = status === "failed" || status === "error" ||
      (status === "skipped" && !expectedRunSkips.has(reason) &&
        !(rows.length && rows.every(row => statusOf(row) === "skipped" && expectedRowSkips.has(reasonOf(row)))));
    if (!failed.length && !generalFailure) return "";
    const missing = failed.filter(row => /No enabled platform destinations were found/i.test(reasonOf(row))).length;
    const read = failed.filter(row => /Supabase read unavailable|Canonical Supabase read unavailable/i.test(reasonOf(row))).length;
    const parts = [];
    if (missing) parts.push(`${missing} missing platform destinations`);
    if (read) parts.push(`${read} Supabase read errors`);
    const other = failed.length - missing - read;
    if (other > 0) parts.push(`${other} failed or skipped requests`);
    if (generalFailure && !failed.length) parts.push(reason ? reason.replaceAll("_", " ").slice(0, 180) : "run failure; no request details recorded");
    const slot = String(run?.slot || "").trim();
    return `Production handoff problem from last autonomous run${slot ? " (" + slot + ")" : ""}: ${parts.join(", ")}. Studio owns recovery; no user action is required.`;
  }

  let busy = false;
  async function refresh() {
    if (busy || !visible() || !node()) return;
    busy = true;
    try {
      const response = await fetch(`${base}/api/operations`, {
        credentials: "same-origin", cache: "no-store",
        signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined,
      });
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (result?.ok === false) throw Error("Operations status unavailable");
      const message = summary(result.last_autonomous_run || {});
      const target = node();
      if (!target) return;
      target.hidden = !message;
      target.textContent = message;
    } catch {
      const target = node();
      if (target) {
        target.hidden = false;
        target.textContent = "Production handoff status could not be verified. The hourly countdown does not guarantee production advanced.";
      }
    } finally {
      busy = false;
    }
  }

  document.addEventListener("click", (event) => {
    if (event.target?.closest?.('[data-page="ideas"]')) setTimeout(refresh, 0);
  });
  setInterval(refresh, 60000);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", refresh, { once: true });
  } else {
    void refresh();
  }
  window.studioAutonomousHandoffSummary = summary;
})();
