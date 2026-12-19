(() => {
  const endpoint = "/api/ai-api";
  const CACHE_KEY = "studio.ai_api_status_v1";
  let current = "OpenAI";
  let lastPayload = null;
  let revision = 0;
  let switching = false;
  let checkedAt = 0;
  let statusSuffix = "· not verified";
  const reads = window.StudioDemandRefresh.create();
  function paintAge() {
    const label = document.getElementById("aiApiFreshness");
    if (label) label.textContent = window.StudioDemandRefresh.age(checkedAt) + " " + statusSuffix;
  }

  function readCache() {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }

  function writeCache(payload) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload || {}));
    } catch {
      /* ignore */
    }
  }

  function render(payload = {}, { stale = false } = {}) {
    const host = document.getElementById("aiApiFooter");
    if (!host) return;
    lastPayload = payload;
    current = payload.preferred_provider === "Azure" ? "Azure" : "OpenAI";
    const next = current === "OpenAI" ? "Azure" : "OpenAI";
    const currentProvider = payload.current_provider === "Azure" || payload.current_provider === "OpenAI"
      ? payload.current_provider
      : null;
    const failover = Boolean(payload.failover_active);
    const failoverEnabled = Boolean(payload.failover_enabled);
    const primaryStage = String(payload.last_primary_stage || "").trim();
    const primaryKind = String(payload.last_primary_kind || "").trim();
    const primaryAt = String(payload.last_primary_at || "").trim();
    const primaryFailover = Boolean(payload.last_primary_failover);
    const primaryBits = [];
    if (primaryStage) primaryBits.push(primaryStage);
    if (primaryKind) primaryBits.push(primaryKind);
    if (primaryFailover) primaryBits.push("failover");
    const primaryLabel = primaryBits.length
      ? ('<span class="ai-api-primary-hit" title="Last PRIMARY OpenAI hit' + (primaryAt ? (" at " + primaryAt) : "") + '">PRIMARY hit: ' + primaryBits.join(" · ") + "</span>")
      : "";
    const staleNote = stale
      ? '<span class="ai-api-stale" title="Showing last known preference; current status not verified">· cached</span>'
      : "";
    host.innerHTML = [
      '<span class="ai-api-footer-label"><strong>AI API:</strong> <span class="ai-api-dot" aria-hidden="true">🟢</span> ',
      '<strong class="ai-api-provider">' + current + '</strong> <strong>Preferred</strong>' + staleNote + '</span>',
      '<span class="ai-api-failover">' + (failoverEnabled ? (next + ' Failover') : (next + ' Standby · disabled')) + '</span>',
      '<button type="button" class="ai-api-toggle" id="aiApiToggle">Make ' + next + ' Preferred</button>',
      currentProvider ? '<span class="ai-api-current" title="Provider that handled the most recent successful AI request">Current: ' + currentProvider + (failover ? ' (failover)' : '') + '</span>' : '',
      primaryLabel,
      '<span id="aiApiFreshness" role="status" class="ai-api-stale"></span> <button type="button" class="ai-api-toggle" id="aiApiRefresh">Refresh</button>'
    ].join("");
    document.getElementById("aiApiToggle")?.addEventListener("click", toggle);
    document.getElementById("aiApiRefresh")?.addEventListener("click", () => load("manual"));
    paintAge();
  }

  function load(reason = "reload") {
    const host = document.getElementById("aiApiFooter");
    if (!host || switching) return Promise.resolve();
    const startedRevision = revision;
    return reads.run("footer", reason, async () => {
      const response = await fetch(endpoint, {
        credentials: "same-origin", cache: "no-store",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw new Error("AI API status unavailable");
      const payload = await response.json();
      if (!["OpenAI", "Azure"].includes(payload?.preferred_provider)) throw new Error("Invalid provider status");
      return payload;
    }, payload => {
      if (startedRevision !== revision || switching) return;
      if (payload.settings_cached) {
        statusSuffix = "· cached / unverified";
        render(lastPayload || payload, { stale: true });
        return;
      }
      checkedAt = Date.now();
      statusSuffix = payload.runner_connected === false ? "· runner status unavailable" : "· preference checked";
      writeCache(payload);
      render(payload);
    }, () => {
      if (startedRevision !== revision || switching) return;
      statusSuffix = "· refresh failed";
      const cached = lastPayload || readCache();
      if (cached) {
        render(cached, { stale: true });
        return;
      }
      host.innerHTML = '<span id="aiApiFreshness" role="status"></span> <button type="button" class="ai-api-toggle" id="aiApiRefresh">Refresh AI API</button>';
      document.getElementById("aiApiRefresh")?.addEventListener("click", () => load("manual"));
      paintAge();
    });
  }

  async function toggle(event) {
    if(switching) return;
    const previous = lastPayload || { preferred_provider: current };
    switching = true;
    revision++;
    reads.invalidate();
    statusSuffix = "· switching";
    let button = event?.currentTarget;
    const next = current === "OpenAI" ? "Azure" : "OpenAI";
    render({ ...previous, preferred_provider: next });
    button = document.getElementById("aiApiToggle");
    if (button) {
      button.disabled = true;
      button.textContent = "Switching…";
    }
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ preferred_provider: next }),
        signal: AbortSignal.timeout(15000),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error || payload?.message || "Could not switch AI API");
      if(payload.preferred_provider !== next) throw new Error("Server did not confirm the requested AI provider");
      switching = false;
      // PATCH confirms only the preference, not the other runner fields.
      checkedAt = Date.now();
      statusSuffix = "· preference confirmed; other status unverified";
      writeCache({ ...previous, ...payload });
      render({ ...previous, ...payload }, { stale: true });
    } catch (error) {
      switching = false;
      statusSuffix = "· change unconfirmed";
      render(previous, { stale: true });
      const message = document.createElement("span");
      message.setAttribute("role", "alert");
      message.textContent = "AI preference was not confirmed: " + (error?.message || "Could not switch AI API") + ". Please try again.";
      document.getElementById("aiApiFooter")?.append(message);
    }
  }

  const boot = readCache();
  if (boot) render(boot, { stale: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => load("reload"), { once: true });
  else load();
  // Local text only; never fetch on a timer.
  window.setInterval(paintAge, 60000);
})();
