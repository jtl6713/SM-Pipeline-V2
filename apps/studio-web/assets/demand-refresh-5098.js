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
    entry.state = state;
    if (state === "checked" || state === "verified") entry.checkedAt = Date.now();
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
      const base = entry.observedAt ? age(entry.observedAt).replace("Checked", "Updated") : age(entry.checkedAt);
      const suffix = {loading:" · refreshing",failed:" · refresh failed",unverified:" · incomplete / unverified",checked:" · currentness not certified",verified:""}[entry.state] || "";
      node.textContent = base + suffix;
    }
  }
  window.StudioDemandRefresh = Object.freeze({ create, age, note });
})();
