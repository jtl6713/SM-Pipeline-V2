(() => {
  const host = document.getElementById("allProfilesOverview");
  if (!host) return;

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const platformOrder = ["Facebook","Instagram","TikTok","YouTube"];
  // V6 caches approved per-output calendar dates so future/past-due boundaries
  // move with the clock, including while a durable snapshot stays cached.
  const CACHE_KEY = "studio.allProfilesOverview.v8";
  const REFRESH_KEY = "studio.allProfilesOverview.refresh.v1";
  const REFRESH_POLL_MS = 1800;
  // The Worker expires abandoned refresh operations after 120s. Keep a small
  // client grace period, then stop painting "Refreshing…" if browser storage
  // contains an orphaned operation from another tab/session.
  const REFRESH_INTENT_MAX_MS = 150000;
  const state = {
    rows: [],
    timer: 0,
    refreshTimer: 0,
    loading: false,
    deferred: false,
    followUp: false,
    cacheAt: 0,
    snapshotGeneration: "",
    summaryVersion: 0,
    ideasAt: 0,
    manualRefreshing: false,
    section: "",
    refreshOperationId: "",
    refreshMessage: "",
    refreshTone: "",
    publicationHealth: null,
  };

  function approvedCalendarCounts(row, now = Date.now()) {
    const byPlatform = {};
    let future = 0, pastDue = 0;
    for (const platform of platformOrder) {
      const slots = row?.approved_calendar_slots?.[platform] || [];
      byPlatform[platform] = slots.filter((due) => due > now).length;
      future += byPlatform[platform];
      pastDue += slots.length - byPlatform[platform];
    }
    const awaitingByPlatform = row?.awaiting_final_by_platform || {};
    const pipelineByPlatform = Object.fromEntries(platformOrder.map((platform) => [
      platform, byPlatform[platform] + (Number(awaitingByPlatform[platform]) || 0),
    ]));
    const awaiting = platformOrder.reduce((sum, platform) => sum + (Number(awaitingByPlatform[platform]) || 0), 0);
    const pipelineTotal = future + awaiting;
    return {
      byPlatform, future, pastDue, awaiting, pipelineByPlatform,
      pipelineTotal, ideasNeeded: Math.ceil(Math.max(0, 500 - pipelineTotal) / 5),
      missingDate: Number(row?.approved_missing_date) || 0,
    };
  }

  function validOverviewRows(rows) {
    if (!Array.isArray(rows) || !rows.length) return false;
    const ids = new Set();
    const cities = new Set();
    for (const row of rows) {
      const id = String(row?.id || "").trim();
      const city = String(row?.city_label || row?.name || "").trim().toLowerCase();
      if (!/^rec[A-Za-z0-9]{14}$/.test(id) || !city || ids.has(id) || cities.has(city)) return false;
      ids.add(id);
      cities.add(city);
      for (const platform of platformOrder) {
        if (!Number.isFinite(Number(row?.scheduled?.[platform]))
          || !Number.isSafeInteger(row?.ready_by_platform?.[platform])
          || row.ready_by_platform[platform] < 0) return false;
      }
      for (const kind of ["manual", "failed", "approval", "production", "ideas", "approved_unpublished", "overdue_unpublished", "approved_future", "approved_past_due", "approved_missing_date", "pipeline_total"]) {
        if (typeof row?.[kind] !== "number" || !Number.isFinite(row[kind]) || row[kind] < 0) return false;
      }
      for (const platform of platformOrder) {
        const dates = row?.approved_calendar_slots?.[platform];
        if (!Array.isArray(dates) || dates.some((due) => !Number.isFinite(due) || due <= 0)) return false;
        if (!Number.isInteger(row?.approved_future_by_platform?.[platform])) return false;
        if (!Number.isInteger(row?.awaiting_final_by_platform?.[platform])) return false;
        if (row?.pipeline_by_platform?.[platform] !== row.approved_future_by_platform[platform] + row.awaiting_final_by_platform[platform]) return false;
      }
    }
    return true;
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY) || sessionStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!validOverviewRows(parsed?.rows)) {
        localStorage.removeItem(CACHE_KEY);
        sessionStorage.removeItem(CACHE_KEY);
        return null;
      }
      return {
        rows: parsed.rows,
        at: Number(parsed.at) || 0,
        generation: String(parsed.generation || ""),
        summaryVersion: Number(parsed.summaryVersion || 0),
        ideasAt: Number(parsed.ideasAt || 0),
      };
    } catch {
      return null;
    }
  }

  function writeCache(rows, metadata = {}) {
    if (!validOverviewRows(rows)) return;
    const authoritativeAt = Number(metadata.snapshotAt || 0);
    if (authoritativeAt > 0) state.cacheAt = authoritativeAt;
    if (metadata.generation != null) state.snapshotGeneration = String(metadata.generation || "");
    if (metadata.summaryVersion != null) state.summaryVersion = Number(metadata.summaryVersion) || 0;
    if (metadata.ideasAt != null) state.ideasAt = Number(metadata.ideasAt || 0);
    const payload = JSON.stringify({
      rows,
      at: state.cacheAt,
      generation: state.snapshotGeneration,
      summaryVersion: state.summaryVersion,
      ideasAt: state.ideasAt,
    });
    try { localStorage.setItem(CACHE_KEY, payload); } catch { /* ignore quota */ }
    try { sessionStorage.setItem(CACHE_KEY, payload); } catch { /* ignore quota */ }
  }

  function readRefreshIntent() {
    try {
      const raw = localStorage.getItem(REFRESH_KEY) || sessionStorage.getItem(REFRESH_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed?.operationId) return null;
      const intent = {
        operationId: String(parsed.operationId),
        requestedAt: String(parsed.requestedAt || ""),
      };
      const requestedMs = Date.parse(intent.requestedAt);
      if (!Number.isFinite(requestedMs) || Date.now() - requestedMs >= REFRESH_INTENT_MAX_MS) {
        clearRefreshIntent();
        return null;
      }
      return intent;
    } catch {
      return null;
    }
  }

  function writeRefreshIntent(operationId, requestedAt = "") {
    const payload = JSON.stringify({ operationId: String(operationId || ""), requestedAt: String(requestedAt || "") });
    try { localStorage.setItem(REFRESH_KEY, payload); } catch { /* ignore quota */ }
    try { sessionStorage.setItem(REFRESH_KEY, payload); } catch { /* ignore quota */ }
  }

  function clearRefreshIntent() {
    try { localStorage.removeItem(REFRESH_KEY); } catch { /* ignore */ }
    try { sessionStorage.removeItem(REFRESH_KEY); } catch { /* ignore */ }
  }

  function cacheAgeLabel() {
    if (!state.cacheAt || !Number.isFinite(state.cacheAt)) return "age unavailable";
    const seconds = Math.max(0, Math.floor((Date.now() - state.cacheAt) / 1000));
    if (seconds < 60) return `${seconds}s old`;
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m old`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m old`;
    return `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h old`;
  }

  function snapshotUpdateLabel() {
    if (!state.cacheAt) return "Updated";
    const seconds = Math.max(0, Math.floor((Date.now() - state.cacheAt) / 1000));
    const age = seconds < 60 ? "Updated just now" : `Updated ${cacheAgeLabel().replace(/ old$/, "")} ago`;
    try {
      const clock = new Date(state.cacheAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      return clock ? `${age} · ${clock}` : age;
    } catch {
      return age;
    }
  }

  function isOverviewSoftFailure(error) {
    const name = String(error?.name || "");
    const message = String(error?.message || error || "");
    return name === "AbortError"
      || name === "TimeoutError"
      || /timed?\s*out|timeout after|aborted|HTTP 429|cooling down|rate.?limit|too many requests/i.test(message);
  }

  async function json(url, { timeoutMs = 8000, method = "GET", body } = {}) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : 0;
    const headers = { Accept: "application/json" };
    if (method !== "GET" && method !== "HEAD") headers["Content-Type"] = "application/json";
    try {
      const response = await fetch(url, {
        method,
        credentials: "same-origin",
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        signal: controller?.signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    } catch (error) {
      if (error?.name === "AbortError" || error?.name === "TimeoutError") {
        const soft = new Error(`Timeout after ${timeoutMs}ms`);
        soft.name = "TimeoutError";
        soft.soft = true;
        throw soft;
      }
      throw error;
    } finally {
      if (timer) window.clearTimeout(timer);
    }
  }

  function tone(value, kind) {
    const n = Number(value) || 0;
    if (kind === "approval") return n === 0 ? "ok" : n <= 5 ? "warn" : "critical";
    if ("ideas" === kind) return n === 0 ? "ok" : n <= 4 ? "warn" : "critical";
    return n === 0 ? "ok" : n <= 2 ? "warn" : "critical";
  }

  function actionCount(row, kind, label, countOverride = row?.[kind]) {
    const value = Number(countOverride) || 0;
    if (value && !row?.id && kind === "manual") return `<button type="button" class="overview-action-count" data-overview-profile="" data-overview-action="manual" aria-label="Open manual action required across all profiles">${value}</button>`;
    if (value && !row?.id && kind === "production") return `<button type="button" class="overview-action-count" data-overview-profile="" data-overview-action="production" aria-label="Inspect unfinished production outputs across all profiles">${value}</button>`;
    if (!value || !row?.id) return String(value);
    return `<button type="button" class="overview-action-count" data-overview-profile="${esc(row.id)}" data-overview-action="${esc(kind)}" aria-label="Open ${esc(label)} for ${esc(row.name)}">${value}</button>`;
  }

  function activateStudioPage(pageName) {
    document.querySelectorAll(".nav-item").forEach((button) => {
      button.classList.toggle("active", button.dataset.page === pageName);
    });
    document.querySelectorAll(".page").forEach((page) => page.classList.remove("active"));
    document.getElementById(`page-${pageName}`)?.classList.add("active");
  }

  function openOverviewAction(profileId, kind, displayedCount) {
    if (kind === "production") {
      // #3094: the ordinary Production list is manual-only. Home counts outputs
      // of every mode, so use the read-only, profile-scoped exact output drawer.
      if (typeof window.StudioOpenHomeProductionInventory === "function") {
        window.StudioOpenHomeProductionInventory(profileId, displayedCount, renderedProductionSnapshot);
      } else {
        window.alert("Production inventory is not ready. Refresh Home and try again; the manual Production list is not this inventory.");
      }
      return;
    }
    if (kind === "ideas") {
      const profile = document.getElementById("studioProfileSelect");
      if (profile && profileId && profile.value !== profileId) {
        profile.value = profileId;
        profile.dispatchEvent(new Event("change", { bubbles: true }));
      }
      document.querySelector('[data-page="ideas"]')?.click();
      activateStudioPage("ideas");
      document.getElementById("page-ideas")?.scrollIntoView({ block: "start" });
      return;
    }
    // Approval links must open the same Factory queue that owns selectable review
    // outputs. Do not independently query Pipeline/Airtable for a broader status list.
    if (kind === "approval") {
      const nav = document.querySelector('[data-page="factory"]');
      nav?.click();
      activateStudioPage("factory");
      const scope = document.getElementById("factoryProfileFilter");
      if (scope) {
        const next = profileId || "";
        if (scope.value !== next) {
          scope.value = next;
          scope.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
      // Open the real Factory review band, which is collapsed by default.
      const heading = document.getElementById("factoryLaneNeedsEyesHeading");
      const band = heading?.closest(".factory-band");
      const toggle = band?.querySelector("[data-factory-band-toggle]");
      if (toggle?.getAttribute("aria-expanded") === "false") toggle.click();
      heading?.scrollIntoView({ block: "start" });
      return;
    }
    const view = ["approved_past_due", "approved_missing_date"].includes(kind) ? kind
      : kind === "approval" ? "approval" : kind === "failed" ? "failed" : "attention";
    if (typeof window.studioOpenPipelineFilter === "function") {
      if (kind === "manual" && !profileId) {
        window.studioOpenPipelineFilter("attention", { allProfilesManual: true });
        return;
      }
      window.studioOpenPipelineFilter(view, { profileId: profileId || "" });
      return;
    }
    const profile = document.getElementById("studioProfileSelect");
    if (profile && profileId && profile.value !== profileId) {
      profile.value = profileId;
      profile.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const nav = document.querySelector('[data-page="outputs"]');
    nav?.click();
    activateStudioPage("outputs");
    const openView = () => document.querySelector(`[data-pipeline-quick-view="${view}"]`)?.click();
    window.setTimeout(openView, 150);
    window.setTimeout(openView, 700);
  }

  function refreshStatusText({ stale = false, error = "", cooling = false } = {}) {
    if (state.manualRefreshing) return "Refreshing…";
    const evidence=state.sourceVerifiedAt>=state.cacheAt&&state.sourceCurrentness==="unchanged" ? " · Supabase source unchanged when checked "+new Date(state.sourceVerifiedAt).toLocaleTimeString()+" · time-based counts as observed" : " · currentness not certified";
    if (state.refreshTone === "ok" && state.cacheAt && !stale) return snapshotUpdateLabel()+evidence;
    if (state.refreshMessage) return state.refreshMessage;
    if (error) return `Showing last good overview (${cacheAgeLabel()}; ${error}).`;
    if (cooling) return `Showing previous data (${cacheAgeLabel()}).`;
    if (stale) return `Showing cached overview (${cacheAgeLabel()}).`;
    return state.cacheAt ? snapshotUpdateLabel() + " · saved snapshot"+evidence : "Never verified · Refresh";
  }

  function publicationHealthText() {
    const h=state.publicationHealth;if(!h)return "";
    const messages=[];
    if(h.pastDue?.status==="alarm")messages.push(`Past Due alarm: ${Number(h.pastDue.count)} overdue at last verified sample; nonzero for at least 30 minutes.`);
    if(h.pastDue?.status==="unknown")messages.push("Past Due monitoring has no fresh verified sample.");
    const g=h.gallery;
    if(g?.status==="blocked"&&g.reason==="previous_gallery_receipt_unverified")messages.push("Gallery publishing blocked: previous public receipt unverified. Do not reschedule galleries.");
    else if(g?.status==="blocked")messages.push("Gallery publishing blocked: "+String(g.reason||"active receipt unresolved").replaceAll("_"," ")+".");
    else if(["stage_unconfirmed","finalization_unconfirmed_no_replay","unavailable","unknown"].includes(g?.status))messages.push("Gallery publishing receipt or lane health is not verified.");
    return messages.join(" ");
  }

  let renderedProductionSnapshot = null;
  let lastRenderOptions = {};
  window.StudioHomeProductionChanged = () => {
    const previous = state.section;
    state.section = "pipeline";
    try { render(lastRenderOptions); } finally { state.section = previous; }
  };
  function render({ stale = false, error = "", cooling = false } = {}) {
    lastRenderOptions = { stale, error, cooling };
    if (!state.rows.length && !state.manualRefreshing) {
      host.innerHTML = '<p role="status">No profile snapshot available. Refresh to show results</p>' +
        ["scheduled","issues","pipeline"].map(id => `<button class="secondary-button" type="button" data-refresh-section="${id}">Refresh ${id}</button>`).join(" ");
      return;
    }
    if (!state.rows.length) {
      if (state.manualRefreshing) {
        host.innerHTML = '<div class="all-profiles-loading">Refreshing profile counts…</div>';
        return;
      }
      if (cooling) {
        host.innerHTML = '<div class="all-profiles-loading">Waiting for the next verified profile snapshot…</div>';
        return;
      }
      host.innerHTML = error
        ? `<div class="all-profiles-loading error">Profile counts unavailable: ${esc(error)}</div>`
        : '<div class="all-profiles-loading">Loading profile counts…</div>';
      return;
    }
    const now = Date.now();
    const inventory = window.StudioHomeProductionSnapshot;
    const matchingScope = inventory?.generation && Array.isArray(inventory.records) && Array.isArray(inventory.profiles) && inventory.profiles.length === state.rows.length && state.rows.every(row => inventory.profiles.some(p => p.id === row.id));
    renderedProductionSnapshot = matchingScope ? inventory : null;
    const productionCount = (row) => !matchingScope ? null : row.id ? inventory.records.filter(record => record.profileId === row.id).length : inventory.records.length;
    const productionStatus = matchingScope ? `${inventory.stale ? "Cached" : "Verified"} production inventory · ${new Date(inventory.observedAt).toLocaleString()}${inventory.error ? " · refresh unavailable" : ""}` : inventory?.error ? "Production inventory unavailable; refresh to retry." : "Checking production inventory…";
    const total = {
      name: "Total",
      scheduled: Object.fromEntries(platformOrder.map((p) => [p, 0])),
      ready_by_platform: Object.fromEntries(platformOrder.map((p) => [p, 0])),
      approved_calendar_slots: Object.fromEntries(platformOrder.map((p) => [p, []])),
      approved_missing_date: 0,
      awaiting_final_by_platform: Object.fromEntries(platformOrder.map((p) => [p, 0])),
      manual: 0, failed: 0, approval: 0, production: 0, ideas: 0,
    };
    for (const row of state.rows) {
      for (const p of platformOrder) {
        total.scheduled[p] += Number(row.scheduled?.[p]) || 0;
        total.ready_by_platform[p] += Number(row.ready_by_platform?.[p]) || 0;
        total.approved_calendar_slots[p].push(...row.approved_calendar_slots[p]);
        total.awaiting_final_by_platform[p] += row.awaiting_final_by_platform[p];
      }
      for (const field of ["approved_missing_date", "manual", "failed", "approval", "production", "ideas"]) {
        total[field] += Number(row[field]) || 0;
      }
    }
    const profiles = [...state.rows, total];
    // A stale/incomplete generation cannot establish that an entire active
    // profile is empty. Keep other cached counts, but never imply that the
    // all-profile total is complete until the zero is verified by fresh data.
    const inventoryUnverified = stale || cooling || Boolean(error) || state.manualRefreshing
      || state.refreshTone === "error" || state.refreshTone === "warn";
    const unknownInventory = inventoryUnverified
      ? state.rows.filter(row => platformOrder.every(p => row.ready_by_platform?.[p] === 0))
      : [];
    const unknownIds = new Set(unknownInventory.map(row => row.id));
    const tableRows = {
      scheduled: profiles.map((r, i) => {
        const scheduledTotal = platformOrder.reduce((sum, p) => sum + (Number(r.ready_by_platform?.[p]) || 0), 0);
        const unknown = unknownIds.has(r.id) || (i === state.rows.length && unknownIds.size > 0);
        return `<tr class="${i === state.rows.length ? "all-profiles-total" : ""}"><th scope="row">${esc(r.name)}</th>
          ${platformOrder.map((p) => `<td data-label="${p}">${unknown ? "—" : Number(r.ready_by_platform?.[p]) || 0}</td>`).join("")}
          <td data-label="Total scheduled"><strong>${unknown ? "—" : scheduledTotal}</strong></td></tr>`;
      }).join(""),
      issues: profiles.map((r, i) => {
        const calendar = approvedCalendarCounts(r, now);
        const totalRow = i === state.rows.length;
        return `<tr class="${totalRow ? "all-profiles-total" : ""}"><th scope="row">${esc(r.name)}</th>
          <td data-label="Approved past due" class="overview-tone-${tone(calendar.pastDue, "failed")}">${actionCount(totalRow ? null : r, "approved_past_due", "approved past due", calendar.pastDue)}</td>
          <td data-label="Approved no date" class="overview-tone-${tone(calendar.missingDate, "failed")}">${actionCount(totalRow ? null : r, "approved_missing_date", "approved with no date", calendar.missingDate)}</td>
          <td data-label="Manual action required" class="overview-tone-${tone(r.manual, "manual")}">${actionCount(totalRow ? null : r, "manual", "manual action", r.manual)}</td>
          <td data-label="Failed" class="overview-tone-${tone(r.failed, "failed")}">${actionCount(totalRow ? null : r, "failed", "failed", r.failed)}</td>
          <td data-label="Total issue conditions"><strong>${calendar.pastDue + calendar.missingDate + r.manual + r.failed}</strong></td></tr>`;
      }).join(""),
      pipeline: profiles.map((r, i) => {
        const totalRow = i === state.rows.length;
        return `<tr class="${totalRow ? "all-profiles-total" : ""}"><th scope="row">${esc(r.name)}</th>
          <td data-label="Ideas not in production">${actionCount(totalRow ? null : r, "ideas", "unpromoted ideas", r.ideas)}</td>
          <td data-label="In production, not approval-ready">${productionCount(r) === null ? "—" : actionCount(totalRow ? null : r, "production", "unfinished production outputs", productionCount(r))}</td>
          <td data-label="Factory awaiting approval" class="overview-tone-${tone(r.approval, "approval")}">${actionCount(totalRow ? null : r, "approval", "Factory items awaiting your approval", r.approval)}</td>
          <td data-label="Total pipeline items"><strong>${productionCount(r) === null ? "—" : r.ideas + productionCount(r) + r.approval}</strong></td></tr>`;
      }).join(""),
    };
    const statusText = [state.section ? state.section + " · " + refreshStatusText({ stale, error, cooling }) : refreshStatusText({ stale, error, cooling }), unknownInventory.length ? `Inventory unverified for ${unknownInventory.map(r=>r.name).join(", ")}; — means unknown, not zero. All-profile totals unavailable.` : ""].filter(Boolean).join(" · ");
    const publicationWarning=publicationHealthText();
    const sectionControl = id => `<div class="home-v2-view-buttons"><button type="button" class="secondary-button" data-refresh-section="${id}" aria-label="Refresh ${id}">Refresh</button><span role="status" class="subtle">Refresh to show results</span></div>`;
    const visibleHeading = host.querySelector(".all-profiles-heading");
    const visibleBodies = [...host.querySelectorAll(".all-profiles-table-wrap tbody")];
    const ids = ["scheduled", "issues", "pipeline"];

    // Keep each existing scrollport, button focus, and touch position through
    // 12-second snapshot polling. Only patch the changed table cells.
    if (visibleHeading && visibleBodies.length === ids.length) {
      ids.forEach((id, i) => {
        if (state.section && state.section !== id) return;
        const tbody = visibleBodies[i];
        const updatedBody = document.createElement("tbody");
        updatedBody.innerHTML = tableRows[id];
        const oldRows = Array.from(tbody.rows);
        const newRows = Array.from(updatedBody.rows);
        if (oldRows.length !== newRows.length) { tbody.replaceWith(updatedBody); return; }
        for (let rowIndex = 0; rowIndex < oldRows.length; rowIndex += 1) {
          const oldCells = Array.from(oldRows[rowIndex].cells);
          const newCells = Array.from(newRows[rowIndex].cells);
          if (oldCells.length !== newCells.length) { tbody.replaceWith(updatedBody); break; }
          for (let cellIndex = 0; cellIndex < oldCells.length; cellIndex += 1) {
            if (oldCells[cellIndex].innerHTML !== newCells[cellIndex].innerHTML) {
              oldCells[cellIndex].innerHTML = newCells[cellIndex].innerHTML;
            }
            if (oldCells[cellIndex].className !== newCells[cellIndex].className) {
              oldCells[cellIndex].className = newCells[cellIndex].className;
            }
          }
        }
      });
      const productionNotice=host.querySelector(".home-production-inventory-status");
      if(productionNotice && (!state.section || state.section==="pipeline"))productionNotice.textContent=productionStatus;
      const healthWarning=host.querySelector(".home-publication-health");
      if(healthWarning && (!state.section || state.section==="issues")){healthWarning.textContent=publicationWarning;healthWarning.hidden=!publicationWarning;}
      const currentStatus = visibleHeading.querySelector(".all-profiles-stale");
      if (!statusText) currentStatus?.remove();
      else if (currentStatus) {
        if (currentStatus.textContent !== statusText) currentStatus.textContent = statusText;
      } else {
        const status = document.createElement("p");
        status.className = "subtle all-profiles-stale";
        status.setAttribute("aria-live", "polite");
        status.textContent = statusText;
        visibleHeading.firstElementChild?.appendChild(status);
      }
      host.querySelectorAll("[data-refresh-section]").forEach(button => {
        const active = button.dataset.refreshSection === state.section;
        button.disabled = state.manualRefreshing;
        button.textContent = active && state.manualRefreshing ? "Refreshing…" : "Refresh";
        if (active || !state.section) button.nextElementSibling.textContent =
          active && state.manualRefreshing ? "Checking for updates…" :
          active && !stale && !error && !cooling ? "Snapshot · " + new Date(state.cacheAt).toLocaleString() :
          "Refresh to show results";
      });
      return;
    }

    const table = (id, headers) =>
      `<div class="all-profiles-table-wrap"><table class="all-profiles-table">
        <thead><tr><th scope="col" title="Content profile">Profile</th>${headers.map(([label, title]) =>
          `<th scope="col" title="${esc(title)}">${esc(label)}</th>`).join("")}</tr></thead>
        <tbody>${tableRows[id]}</tbody></table></div>`;
    host.innerHTML = `<div class="all-profiles-heading"><div><p class="studio-hub-kicker">ALL PROFILES</p><h1>Dashboard</h1>
      ${statusText ? `<p class="subtle all-profiles-stale" aria-live="polite">${esc(statusText)}</p>` : ""}</div>
      </div>
      <div class="home-dashboard-sections">
        <section class="home-dashboard-section" aria-label="Scheduled content">
          <div class="home-dashboard-section-heading"><h2>Scheduled / ready for scheduling</h2>${sectionControl("scheduled")}<p>Final-approved, unpublished output inventory by platform, including future, past-due and undated approvals. Factory items are excluded.</p></div>
          ${table("scheduled", [
            ...platformOrder.map((p) => [p, `Final-approved, unpublished ${p} outputs: scheduled or ready for scheduling`]),
            ["Total", "Total approved, unpublished outputs across all four platforms"],
          ])}
        </section>
        <section class="home-dashboard-section" aria-label="Issues requiring attention">
          <div class="home-dashboard-section-heading"><h2>Issues requiring attention</h2>${sectionControl("issues")}<p>Click a count to inspect the affected outputs.</p></div>
          <p class="home-publication-health overview-tone-failed" role="alert"${publicationWarning?"":" hidden"}>${esc(publicationWarning)}</p>
          ${table("issues", [
            ["Approved · Past due", "Approved but unpublished after scheduled date"],
            ["Approved · No date", "Approved and unpublished without a valid scheduled date"],
            ["Manual action", "Platform outputs requiring human intervention"],
            ["Failed", "Unpublished outputs in a failed state"],
            ["Total", "Total condition flags in this row (an output can have more than one condition)"],
          ])}
        </section>
        <section class="home-dashboard-section" aria-label="Production pipeline">
          <div class="home-dashboard-section-heading"><h2>Production pipeline</h2>${sectionControl("pipeline")}<p>Ideas and unfinished production work, then items actually available for your final Factory review.</p></div>
          ${table("pipeline", [
            ["Ideas · Not promoted", "Idea candidates not yet moved into production"],
            ["In Production", "Active unfinished platform outputs, excluding failed and Factory-reviewable outputs"],
            ["Approval Factory", "Package-ready outputs in Factory Needs eyes, awaiting your final approval"],
            ["Total", "Sum of ideas, unfinished production outputs and Factory-reviewable outputs"],
          ])}
          <p class="home-production-inventory-status home-dashboard-footnote" aria-live="polite">${esc(productionStatus)}</p>
          <p class="home-dashboard-footnote">Ideas are idea records; Production and Approval Factory are individual platform outputs. The issues Total is the sum of flags, not necessarily unique outputs.</p>
        </section>
      </div>`;
  }

  // Delegate once: unchanged action buttons survive the periodic in-place updates.
  host.addEventListener("click", (event) => {
    const button = event.target?.closest?.("button");
    if (!button || !host.contains(button)) return;
    if (button.dataset.refreshSection) {
      if (state.manualRefreshing) return;
      state.section = button.dataset.refreshSection;
      if (state.section === "pipeline") window.StudioRefreshHomeProductionInventory?.(true);
      forceRefresh();
    } else if (button.classList.contains("overview-action-count")) {
      openOverviewAction(button.dataset.overviewProfile || "", button.dataset.overviewAction || "", Number(button.textContent));
    }
  });

  function mapRows(rows) {
    return (rows || []).map((row) => ({
      id: row.id,
      name: row.city_label || row.name || row.id,
      scheduled: row.scheduled || Object.fromEntries(platformOrder.map((p) => [p, 0])),
      ready_by_platform: row.ready_by_platform || Object.fromEntries(platformOrder.map((p) => [p, 0])),
      manual: Number(row.manual) || 0,
      failed: Number(row.failed) || 0,
      approval: Number(row.approval) || 0,
      production: Number(row.production) || 0,
      approved_unpublished: Number(row.approved_unpublished) || 0,
      overdue_unpublished: Number(row.overdue_unpublished) || 0,
      approved_future: Number(row.approved_future) || 0,
      approved_past_due: Number(row.approved_past_due) || 0,
      approved_missing_date: Number(row.approved_missing_date) || 0,
      pipeline_total: Number(row.pipeline_total) || 0,
      awaiting_final_by_platform: row.awaiting_final_by_platform,
      pipeline_by_platform: row.pipeline_by_platform,
      approved_future_by_platform: row.approved_future_by_platform,
      approved_calendar_slots: row.approved_calendar_slots,
      ideas: Number(row.ideas) || 0,
    }));
  }

  function adoptOverview(data) {
    const rows = Array.isArray(data?.records) ? data.records : [];
    // Reject invalid server snapshots instead of caching four fake Chicago rows.
    if (!validOverviewRows(rows)) return false;
    const nextVersion = Number(data?.summary_version || 0);
    // Reject out-of-order summary requests; legacy snapshots retain their own fallback.
    if (nextVersion > 0 && state.summaryVersion > nextVersion) return false;
    const snapshotAt = Number(data?.snapshot_at || 0);
    // Overlapping Home polls can finish out of order. Never replace a newer
    // authoritative snapshot (and its approval totals) with older cached data.
    // Match versions first; for versionless legacy snapshots use the timestamp.
    if (snapshotAt > 0 && state.cacheAt > 0 && snapshotAt < state.cacheAt
        && (nextVersion === 0 || nextVersion === state.summaryVersion)) return false;
    state.sourceCurrentness=data?.sourceCurrentness==="unchanged"&&Number.isFinite(data?.sourceVerifiedAt)&&data.sourceVerifiedAt>=snapshotAt?"unchanged":"unknown";
    state.sourceVerifiedAt=state.sourceCurrentness==="unchanged"?data.sourceVerifiedAt:null;
    state.summaryVersion = nextVersion;
    state.rows = mapRows(rows);
    state.publicationHealth=data?.publication_health||null;
    if (snapshotAt > 0) state.cacheAt = snapshotAt;
    if (data?.snapshot_generation != null) state.snapshotGeneration = String(data.snapshot_generation || "");
    if (data?.ideas_at != null) state.ideasAt = Number(data.ideas_at || 0);
    if (snapshotAt > 0) {
      writeCache(state.rows, {
        snapshotAt,
        generation: state.snapshotGeneration,
        summaryVersion: state.summaryVersion,
        ideasAt: state.ideasAt,
      });
    }
    return true;
  }

  function overviewViewActive() {
    if (document.hidden) return false;
    const page = document.getElementById("page-dashboard");
    if (!page) return true;
    return page.classList.contains("active") && !host.hidden;
  }

  function refreshMatchesSnapshot(refresh) {
    const generation = String(refresh?.snapshot_generation || "");
    const at = Number(refresh?.snapshot_at || 0);
    if (generation) return generation === state.snapshotGeneration;
    return at > 0 && state.cacheAt >= at;
  }

  function scheduleRefreshStatusPoll(delay = REFRESH_POLL_MS) {
    if (!state.refreshOperationId) return;
    if (state.refreshDeadline && Date.now() >= state.refreshDeadline) {
      state.manualRefreshing = false;
      state.refreshMessage = "Refresh still unconfirmed · check status with Refresh";
      window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all","unverified");
      render({ stale: true });
      return; // preserve durable intent, never automatically resubmit
    }
    if (state.refreshTimer) window.clearTimeout(state.refreshTimer);
    state.refreshTimer = window.setTimeout(() => {
      state.refreshTimer = 0;
      syncRefreshStatus();
    }, Math.max(250, Number(delay) || REFRESH_POLL_MS));
  }

  async function finishVerifiedRefresh(refresh) {
    await load(true, String(refresh?.snapshot_generation || ""));
    if (!refreshMatchesSnapshot(refresh)) {
      state.manualRefreshing = true;
      state.refreshMessage = "";
      render({ stale: true });
      scheduleRefreshStatusPoll();
      return;
    }
    state.manualRefreshing = false;
    state.refreshOperationId = "";
    state.refreshMessage = "";
    state.refreshTone = "ok";
    window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all","verified",state.cacheAt);
    clearRefreshIntent();
    render();
  }

  async function syncRefreshStatus({ quiet = false } = {}) {
    try {
      const data = await json(`/api/profiles/overview/refresh-status?_=${Date.now()}`, { timeoutMs: 8000 });
      const refresh = data?.refresh || {};
      const status = String(refresh.status || data?.status || "idle");
      const operationId = String(refresh.operation_id || "");

      if (status === "refreshing") {
        state.manualRefreshing = true;
        state.refreshMessage = "";
        state.refreshOperationId = operationId || state.refreshOperationId;
        if (state.refreshOperationId) writeRefreshIntent(state.refreshOperationId, refresh.requested_at || "");
        render({ stale: true });
        scheduleRefreshStatusPoll();
        return;
      }

      if (status === "completed") {
        // Durable server state is authoritative across tabs and browser restores.
        // A stale local operation id must never leave Home stuck on "Refreshing…".
        state.refreshOperationId = operationId || state.refreshOperationId;
        await finishVerifiedRefresh(refresh);
        return;
      }

      if (status === "failed") {
        state.manualRefreshing = false;
        state.refreshOperationId = "";
        state.refreshMessage = `Refresh failed · Showing previous data (${cacheAgeLabel()})`;
        window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all","failed");
        state.refreshTone = "error";
        clearRefreshIntent();
        render({ stale: true });
        return;
      }

      if (status === "cooling_down") {
        state.manualRefreshing = false;
        state.refreshOperationId = "";
        state.refreshMessage = `Refreshing temporarily unavailable · Showing previous data (${cacheAgeLabel()})`;
        window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all","unverified");
        state.refreshTone = "warn";
        clearRefreshIntent();
        render({ stale: true, cooling: true });
        return;
      }

      if (!quiet && state.manualRefreshing) {
        state.manualRefreshing = false;
        state.refreshOperationId = "";
        state.refreshMessage = `Refresh failed · Showing previous data (${cacheAgeLabel()})`;
        window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all","failed");
        clearRefreshIntent();
        render({ stale: true });
      }
    } catch (error) {
      const intent = readRefreshIntent();
      if (state.manualRefreshing || intent) {
        if (!intent && state.manualRefreshing) {
          state.manualRefreshing = false;
          state.refreshOperationId = "";
          state.refreshMessage = `Refresh status unavailable · Showing previous data (${cacheAgeLabel()})`;
          window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all","failed");
          state.refreshTone = "warn";
          clearRefreshIntent();
          render({ stale: true });
          return;
        }
        state.manualRefreshing = true;
        render({ stale: true });
        scheduleRefreshStatusPoll(3000);
      }
    }
  }

  async function forceRefresh() {
    if (state.manualRefreshing) return;
    window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all","loading");
    state.refreshDeadline = Date.now() + 120000;
    if (state.refreshOperationId || readRefreshIntent()?.operationId) {
      state.manualRefreshing = true;
      state.refreshOperationId = state.refreshOperationId || readRefreshIntent().operationId;
      return syncRefreshStatus();
    }
    state.manualRefreshing = true;
    state.refreshMessage = "";
    state.refreshTone = "";
    render({ stale: Boolean(state.cacheAt) });
    try {
      const data = await json("/api/profiles/overview/refresh", {
        timeoutMs: 10000,
        method: "POST",
        body: {},
      });
      const refresh = data?.refresh || {};
      const status = String(refresh.status || data?.status || "");
      if (status === "cooling_down") {
        state.manualRefreshing = false;
        state.refreshMessage = `Refreshing temporarily unavailable · Showing previous data (${cacheAgeLabel()})`;
        window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all","unverified");
        state.refreshTone = "warn";
        clearRefreshIntent();
        render({ stale: true, cooling: true });
        return;
      }
      if (status === "completed") {
        await finishVerifiedRefresh(refresh);
        return;
      }
      const operationId = String(refresh.operation_id || "");
      if (!operationId) throw new Error("Refresh operation was not accepted");
      state.refreshOperationId = operationId;
      writeRefreshIntent(operationId, refresh.requested_at || new Date().toISOString());
      scheduleRefreshStatusPoll(500);
    } catch (error) {
      state.manualRefreshing = false;
      state.refreshOperationId = "";
      state.refreshMessage = `Refresh failed · Showing previous data (${cacheAgeLabel()})`;
        window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all","failed");
      state.refreshTone = "error";
      clearRefreshIntent();
      render({ stale: true, error: isOverviewSoftFailure(error) ? "refresh request timed out" : String(error?.message || error || "") });
    }
  }

  async function load(force = false, minGeneration = "") {
    if (state.loading) return;
    if (!force && !overviewViewActive()) return;
    state.loading = true;
    window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all","loading");
    state.sourceCurrentness="unknown";state.sourceVerifiedAt=null;

    if (!state.rows.length) {
      const cached = readCache();
      if (cached?.rows?.length) {
        state.rows = cached.rows;
        state.cacheAt = cached.at;
        state.snapshotGeneration = cached.generation;
        state.summaryVersion = cached.summaryVersion || 0;
        state.ideasAt = cached.ideasAt;
        render({ stale: true });
      } else {
        render();
      }
    }

    try {
      // Intentional navigation reads the existing bounded snapshot; explicit Refresh owns reconstruction.
      const minGenerationQuery = minGeneration
        ? `&min_generation=${encodeURIComponent(minGeneration)}`
        : "";
      const data = await json(`/api/profiles/overview?${minGenerationQuery.replace(/^&/, "")}`, { timeoutMs: 8000 });
      const adopted = adoptOverview(data);
      if (!adopted) {
        window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all",data?.refreshing?"pending":state.rows.length?"cached":"unverified",state.cacheAt);
        if (data?.cooling || data?.refreshing) {
          render({ cooling: Boolean(data?.cooling), stale: Boolean(state.rows.length) });
          return;
        }
        if (!state.rows.length) host.innerHTML = '<div class="all-profiles-loading">No Content Profiles returned yet.</div>';
        return;
      }

      window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all",data?.refreshing?"pending":"cached",state.cacheAt);
      render({
        stale: Boolean(data?.stale || data?.cooling || state.manualRefreshing || data?.refreshing),
        error: data?.cooling ? "Airtable busy" : "",
        cooling: Boolean(data?.cooling),
      });
    } catch (error) {
      window.StudioDemandRefresh?.note("allProfilesRefreshFeedback","all","failed");
      // Timeouts and rate limits are soft: never paint a red unavailable banner when last-good data exists.
      const cooling = isOverviewSoftFailure(error);
      const cached = state.rows.length
        ? { rows: state.rows, at: state.cacheAt, generation: state.snapshotGeneration, ideasAt: state.ideasAt }
        : readCache();
      if (cached?.rows?.length) {
        state.rows = cached.rows;
        state.cacheAt = cached.at;
        state.snapshotGeneration = cached.generation || state.snapshotGeneration;
        state.ideasAt = cached.ideasAt || state.ideasAt;
        render({ stale: true, cooling, error: cooling ? "Airtable busy" : String(error?.message || error || "") });
      } else {
        render({ cooling: true, error: "" });
      }
    } finally {
      state.loading = false;
    }
  }

  const cachedNow = readCache();
  if (cachedNow?.rows?.length) {
    state.rows = cachedNow.rows;
    state.cacheAt = cachedNow.at;
    state.snapshotGeneration = cachedNow.generation;
    state.summaryVersion = cachedNow.summaryVersion || 0;
    state.ideasAt = cachedNow.ideasAt;
    render({ stale: true });
  }

  const intent = readRefreshIntent();
  if (intent?.operationId) {
    state.manualRefreshing = true;
    state.refreshOperationId = intent.operationId;
    render({ stale: Boolean(state.rows.length) });
  }

  const start = () => {
    if (state.deferred) return;
    state.deferred = true;
    load();
    if (state.refreshOperationId) { state.refreshDeadline = Date.now() + 120000; syncRefreshStatus({quiet:true}); }
  };
  // Paint the last verified snapshot before any network request starts.
  const initialCache = readCache();
  if (initialCache?.rows?.length) {
    state.rows = initialCache.rows;
    state.cacheAt = initialCache.at;
    state.snapshotGeneration = initialCache.generation;
    state.summaryVersion = initialCache.summaryVersion || 0;
    state.ideasAt = initialCache.ideasAt;
    render({ stale: true });
  }
  start();

  // No passive snapshot or visibility reads. The accepted Home entry hook
  // runs even on a repeat visit to the same view.
  window.StudioEnterLegacyHomeOverview = () => { if (!state.manualRefreshing) state.section = ""; return load(); };
})();
