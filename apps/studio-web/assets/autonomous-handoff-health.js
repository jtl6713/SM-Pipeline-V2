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

  const profileId = () => String(document.getElementById("studioProfileSelect")?.value || "").trim();
  function scopedMessage(health) {
    if (health?.state === "clear") return {message:"",error:false};
    if (health?.state === "unresolved" && Number(health.unresolved)>0) {
      const n=Number(health.unresolved);
      const count=n+" production request"+(n===1?"":"s");
      const detail=Number(health.schedule_blocked)===n
        ? " awaiting scheduling reconciliation"
        : " with unresolved production handoff";
      return {message:count+detail+". Studio owns recovery; no user action is required."+
        (Number(health.unknown)>0?" Some last-run results could not be verified.":""),error:Number(health.schedule_blocked)!==n};
    }
    return {message:"Production handoff status for this profile could not be verified. See Operations for the last-run history.",error:false};
  }

  let busy = false, generation=0;
  const paint=({message,error})=>{
    const target=node();
    if(!target)return;
    target.hidden=!message;
    target.textContent=message;
    target.classList.toggle("error-text",Boolean(error));
  };
  async function refresh(force=false) {
    if ((busy&&!force) || !visible() || !node()) return;
    const profile=profileId();
    if(!profile){paint({message:"",error:false});return;}
    const token=++generation;
    busy=true;
    try {
      const response = await fetch(base+"/api/operations?handoff_profile_id="+encodeURIComponent(profile), {
        credentials: "same-origin", cache: "no-store",
        signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined,
      });
      if (!response.ok) throw Error("HTTP "+response.status);
      const result = await response.json();
      if (result?.ok !== true || result.profile_id!==profile || !result.handoff) throw Error("Scoped status unavailable");
      if(token===generation&&profileId()===profile&&visible())paint(scopedMessage(result.handoff));
    } catch {
      if(token===generation&&profileId()===profile&&visible())paint(scopedMessage(null));
    } finally {
      if(token===generation)busy=false;
    }
  }

  document.addEventListener("change",event=>{
    if(event.target?.id!=="studioProfileSelect")return;
    generation++;busy=false;paint({message:"",error:false});
    void refresh(true);
  });
  document.addEventListener("click", (event) => {
    if (event.target?.closest?.('[data-page="ideas"]')) setTimeout(()=>refresh(), 0);
  });
  setInterval(()=>refresh(), 60000);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", refresh, { once: true });
  } else {
    void refresh();
  }
  window.studioAutonomousHandoffSummary = summary;
  window.studioScopedAutonomousHandoffMessage = scopedMessage;
})();
