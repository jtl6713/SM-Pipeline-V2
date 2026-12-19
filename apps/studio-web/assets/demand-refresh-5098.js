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
  window.StudioDemandRefresh = Object.freeze({ create, age });
})();
