(() => {
  "use strict";
  // Display-only reads. No timer, focus, visibility or retry is permitted to
  // invoke run(); callers explicitly supply an intentional demand trigger.
  const reasons = new Set(["entry", "scope", "manual", "reload", "action"]);
  function create() {
    let active = null;
    return {
      invalidate() { active = null; },
      run(key, reason, read, accept, reject) {
        if (!reasons.has(reason)) return Promise.resolve();
        if (active?.key === key) return active.promise;
        const request = { key, promise: null };
        active = request;
        request.promise = (async () => {
          try {
            const value = await read();
            if (active === request) accept(value);
          } catch (error) {
            if (active === request) reject(error);
          } finally {
            if (active === request) active = null;
          }
        })();
        return request.promise;
      }
    };
  }
  function age(at, now = Date.now()) {
    if (!Number.isFinite(at) || at <= 0) return "Never checked";
    const minutes = Math.floor(Math.max(0, now - at) / 60000);
    return minutes === 0 ? "Checked just now" : "Checked " + minutes + " min ago";
  }
  // Each DOM surface owns its scope, checked time and (when supplied) server
  // observation time. A failure never advances either clock.
  const labels = new Map();
  let ageTimer = null;
  function note(id, scope, state, observedAt = null) {
    const previous = labels.get(id);
    const entry = previous?.scope === scope ? {...previous} : {scope, checkedAt:0, observedAt:0};
    // Ignore a late completion from a different scope once a new request starts.
    if (previous && previous.scope !== scope && state !== "loading") return;
    entry.state = state;
    if (state === "checked" || state === "verified" || state === "unverified") entry.checkedAt = Date.now();
    if (state === "verified") {
      const at = typeof observedAt === "number" ? observedAt : Date.parse(observedAt || "");
      if (Number.isFinite(at) && at > 0) entry.observedAt = at;
    }
    labels.set(id, entry);
    paint();
    if (!ageTimer && typeof window.setInterval === "function") ageTimer = window.setInterval(paint, 60000);
  }
  function paint() {
    if (typeof document === "undefined") return;
    for (const [id,entry] of labels) {
      const node = document.getElementById(id);
      if (!node) continue;
      const clock = at => new Date(at).toLocaleTimeString(undefined, {hour:"numeric",minute:"2-digit",second:"2-digit"});
      const checked = entry.checkedAt ? " · checked at " + clock(entry.checkedAt) : " · Never checked";
      const observed = entry.observedAt ? " · " + age(entry.observedAt).replace("Checked", "Updated") + " (" + clock(entry.observedAt) + ")" : "";
      const text = {
        loading: "Refreshing data…" + checked,
        verified: "Data refreshed at " + clock(entry.checkedAt),
        checked: "Data checked at " + clock(entry.checkedAt) + " · currentness not certified",
        unverified: "Incomplete / unverified at " + clock(entry.checkedAt),
        failed: "Refresh failed · showing previous data if available" + checked
      }[entry.state] || "Never checked";
      node.setAttribute?.("data-demand-status", entry.state);
      node.setAttribute?.("role", "status");
      const next = text + observed;
      if (node.textContent !== next) node.textContent = next;
    }
  }
  window.StudioDemandRefresh = Object.freeze({ create, age, note });
})();
