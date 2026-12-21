/* Durable Factory Producer activity. The authoritative progress is read from the
 * tenant-scoped Production Request, not inferred from a Factory desk refresh.
 * No notes, media URLs, or credentials are stored in localStorage.
 */
(() => {
  const STORAGE_KEY = "studio.factory.producer-progress.v1";
  const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
  const POLL_MS = 10000;
  const UNCONFIRMED_LIMIT_MS = 15 * 60 * 1000;
  const unconfirmedStatus = status => ["submitting","uncertain","unconfirmed_expired"].includes(status);
  const retryDelay = row => Math.min(60000, POLL_MS * Math.pow(2, Math.min(3, Math.floor(Math.max(0, Date.now()-row.started_at)/60000))));
  const idOk = value => /^rec[A-Za-z0-9]+$/.test(String(value || ""));
  const revisionOk = value => /^fpr-[a-f0-9]+$/.test(String(value || ""));
  const $ = id => document.getElementById(id);
  const text = value => String(value ?? "");
  const esc = value => text(value).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const ended = status => ["completed", "needs_attention", "manual", "superseded", "rejected", "unconfirmed_expired", "retired_unconfirmed"].includes(status);
  const checkedExpired = new Set();
  let checking = false;
  let entries = [];
  function restore() {
    try {
      const rows = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      if (!Array.isArray(rows)) return [];
      return rows.filter(row => idOk(row?.request_id) &&
        Number(row.started_at) > Date.now() - MAX_AGE_MS &&
        Number(row.started_at) <= Date.now() + 60000)
        .slice(0, 12).map(row => ({
          request_id: row.request_id,
          title: text(row.title).slice(0, 160),
          started_at: Number(row.started_at),
          status: text(row.status).slice(0, 50),
          revision_id: revisionOk(row.revision_id) ? row.revision_id : "",
          phase: Math.max(0, Math.min(5, Number(row.phase) || 0)),
          detail: text(row.detail).slice(0, 240),
          checked_at: Number(row.checked_at) || 0,
          error: text(row.error).slice(0, 240),
        }));
    } catch { return []; }
  }
  entries = restore();
  function persist() {
    // A matching authoritative retirement is closed, not live Factory activity.
    // Keep unresolved, rejected, completed and other actionable outcomes visible.
    entries = entries.filter(row => row.status !== "retired_unconfirmed")
      .sort((a,b) => b.started_at - a.started_at).slice(0, 12);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(entries)); } catch {}
  }
  // Also clean up already-retired entries saved by older UI builds on reload.
  if (entries.some(row => row.status === "retired_unconfirmed")) persist();
  const STEPS = ["Received", "Producer prep", "Production / render", "Quality Agent", "Ready for review"];
  function statusText(row) {
    return ({
      submitting: "Sending request — confirmation pending",
      uncertain: "Submission status unconfirmed",
      unconfirmed_expired: "Unconfirmed · operator attention required",
      rejected: "Revision not accepted",
      queued: "Accepted · waiting for Producer",
      preparing: "Producer preparing changes",
      rendering: "Production / rendering underway",
      quality: "Quality Agent verification underway",
      completed: "Ready for your review · QA passed",
      needs_attention: "Needs attention",
      manual: "Saved · manual Producer edits required",
      superseded: "A newer Producer revision exists",
      retired_unconfirmed: "Closed without confirmation · existing creative retained",
    })[row.status] || "Checking Producer status";
  }
  function render() {
    const panel = $("factoryProducerProgress");
    const list = $("factoryProducerProgressList");
    if (!panel || !list) return;
    panel.hidden = entries.length === 0;
    if (!entries.length) { list.replaceChildren(); return; }
    list.innerHTML = entries.map(row => {
      const phase = (unconfirmedStatus(row.status) || row.status === "rejected") ? 0 : Number(row.phase) || 0;
      const waiting = !ended(row.status);
      const stages = STEPS.map((step, index) => {
        const position = index + 1;
        const cls = position < phase ? " is-done" : position === phase ? " is-current" : "";
        return `<li class="factory-producer-step${cls}">${esc(step)}</li>`;
      }).join("");
      const checked = row.checked_at ? "Checked " + new Date(row.checked_at).toLocaleTimeString() : "Awaiting first status check";
      const started = new Date(row.started_at).toLocaleString();
      const detail = row.error || row.detail ||
        (row.status === "uncertain" || row.status === "submitting"
          ? "Do not resubmit until the saved Production Request has been checked."
          : "Your existing video is preserved. Nothing publishes automatically.");
      return `<article class="factory-producer-job" data-factory-producer-request="${esc(row.request_id)}">
        <div class="factory-producer-job-top">
          <div><strong>${esc(row.title || "Production change request")}</strong>
            <small>Requested ${esc(started)}</small></div>
          <strong class="factory-producer-job-state${["needs_attention", "uncertain", "rejected", "unconfirmed_expired"].includes(row.status) ? " is-warning" : ""}">${esc(statusText(row))}</strong>
        </div>
        ${waiting ? '<progress class="factory-producer-wait" aria-label="Producer revision processing; duration unknown"></progress>' : ""}
        <ol class="factory-producer-steps" aria-label="Revision stages">${stages}</ol>
        <p class="factory-producer-job-detail">${esc(detail)}</p>
        <div class="factory-producer-job-actions"><small>${esc(checked)}</small>
          <button type="button" class="secondary-button" data-producer-progress-refresh="${esc(row.request_id)}">Check status</button>
          <button type="button" class="secondary-button" data-producer-progress-open="${esc(row.request_id)}">Open Production</button>
          ${ended(row.status) ? `<button type="button" class="text-button" data-producer-progress-dismiss="${esc(row.request_id)}">Dismiss</button>` : ""}
        </div>
      </article>`;
    }).join("");
  }
  function upsert(requestId, changes) {
    if (!idOk(requestId)) return;
    const before = entries.find(row => row.request_id === requestId);
    const now = Date.now();
    const next = {request_id:requestId, title:changes.title || before?.title || "Production change request",
      started_at:changes.started_at || before?.started_at || now,
      status:changes.status || before?.status || "submitting",
      phase:changes.phase ?? before?.phase ?? 0,
      revision_id:changes.revision_id ?? before?.revision_id ?? "",
      detail:changes.detail ?? before?.detail ?? "",
      error:changes.error ?? before?.error ?? "",
      checked_at:changes.checked_at ?? before?.checked_at ?? 0};
    entries = [next, ...entries.filter(row => row.request_id !== requestId)];
    persist(); render();
  }
  function begin({requestId, title}) {
    if (!idOk(requestId)) return;
    // Mint the exact revision identity before the POST. Store only the opaque
    // identifier, never the note, media, or credentials.
    const revisionId = typeof window.crypto?.randomUUID === "function"
      ? "fpr-" + window.crypto.randomUUID().replace(/-/g, "") : "";
    upsert(requestId,{title,started_at:Date.now(),status:"submitting",phase:0,
      revision_id:revisionId,detail:"Sending your feedback to Producer. Waiting for an authoritative receipt.",
      error:"",checked_at:0});
    return revisionId;
  }
  function accept({requestId,title,result}) {
    if (!idOk(requestId)) return;
    const queued = result?.producer_queued === true;
    const expected = entries.find(row => row.request_id === requestId)?.revision_id;
    if (typeof result?.producer_queued !== "boolean" || (queued && (!revisionOk(result?.producer_revision_id) || (expected && result.producer_revision_id !== expected))) ||
        (expected && ((!queued && result?.revision_receipt_id !== expected) || (result?.revision_receipt_id && result.revision_receipt_id !== expected)))) {
      uncertain({requestId,title,message:"The response did not include a verified revision receipt."});
      refresh(true);
      return;
    }
    upsert(requestId,{title,status:queued?"queued":"manual",phase:1,
      revision_id:queued?result.producer_revision_id:(result.revision_receipt_id || ""),
      detail:queued
        ? "Change request accepted by Studio. Automatic Producer work is queued; this panel checks its progress."
        : result?.producer_reason || "Feedback was saved. Open Production to make guided edits and approve a rerender.",
      error:"",checked_at:0});
    if (queued) refresh(true);
  }
  function uncertain({requestId, title, message}) {
    if (!idOk(requestId)) return;
    upsert(requestId,{title,status:"uncertain",phase:0,
      detail:"Submission may have been received. Check the authoritative Production Request before sending again.",
      error:text(message).slice(0,240),checked_at:0});
  }
  function reject({requestId, title, message}) {
    if (!idOk(requestId)) return;
    upsert(requestId,{title,status:"rejected",phase:0,revision_id:"",
      detail:"The full-content revision was rejected before any outputs were changed.",
      error:text(message).slice(0,240),checked_at:Date.now()});
  }
  function reconcile(row, record) {
    if (row.status === "rejected") return;
    const marker = record?.revision;
    const job = record?.job;
    const expected = row.revision_id;
    // Exact identity is the only proof for a lost acknowledgement. An older
    // marker must never be adopted as this submission or called a newer one.
    const unconfirmed = unconfirmedStatus(row.status) || !expected;
    const exactReceipt = expected && record?.receipt?.id === expected;
    if (unconfirmed && !record?.receipt && !marker &&
        record?.historical_disposition?.status === "retired_unconfirmed" &&
        record.historical_disposition.started_epoch_second === Math.floor(row.started_at/1000)) {
      row.status="retired_unconfirmed";row.phase=0;
      row.detail="The owner elected to retain the existing creative. The historical change request was never confirmed; no revision, render, approval or QA success is inferred.";
    } else if (exactReceipt && record.receipt.producer_queued === false) {
      row.status="manual";row.phase=1;row.detail="Exact saved feedback verified. Open Production for guided edits; nothing publishes automatically.";
    } else if (exactReceipt && record.receipt.producer_queued === true && !revisionOk(marker?.id)) {
      row.status="needs_attention";row.phase=1;row.detail="Revision acceptance is verified, but its current job marker is missing. Reconcile the saved request in Production.";
    } else if (exactReceipt && revisionOk(marker?.id) && marker.id !== expected) {
      row.status="superseded";row.phase=1;row.detail="The exact receipt exists, but the current revision differs. Open Production to inspect it.";
    } else if (!unconfirmed && expected && revisionOk(marker?.id) && marker.id !== expected) {
      row.status = "superseded";row.phase = 1;
      row.detail = "Another revision was submitted later. Open Production to inspect the current version.";
    } else if (row.revision_id && marker?.id === row.revision_id && (!unconfirmed || exactReceipt || !Object.hasOwn(record,"receipt"))) {
      if (marker.state === "completed") {
        row.status = "completed";row.phase = 5;
        row.detail = "The authoritative Producer revision and Quality Agent validation completed. Review the new output before approving.";
      } else if (marker.state === "needs_attention" || (job?.id === row.revision_id && job.step === "blocked")) {
        row.status = "needs_attention";row.phase = 4;
        row.detail = "Producer work requires attention. Open Production for the error and next steps.";
        row.error = text(job?.error || job?.quality_errors?.[0] || "").slice(0,240);
      } else if (marker.state === "pending") {
        const matchingJob = job?.id === row.revision_id ? job : null;
        const step = text(matchingJob?.step).toLowerCase();
        if (step === "done") {
          row.status = "quality";row.phase = 4;
          row.detail = "Render work has finished; the independent Quality Agent is validating the revision.";
        } else if (matchingJob && /render|frame|queue|output/.test(step)) {
          row.status = "rendering";row.phase = 3;
          row.detail = "Production is running. Current stage: " + (matchingJob?.detail || matchingJob?.step || "render processing") + ".";
        } else if (matchingJob) {
          row.status = "preparing";row.phase = 2;
          row.detail = "Producer has the change request; preparing revised assets and production steps.";
        } else {
          row.status = "queued";row.phase = 1;
          row.detail = "The exact revision receipt is verified. Waiting for its Producer job.";
        }
      }
    } else if (unconfirmed) {
      row.status = "uncertain";row.phase = 0;
      row.detail = "No matching revision receipt has been verified. Check Production before retrying.";
    }
    row.checked_at = Date.now();
    if (row.status !== "needs_attention") row.error = "";
  }
  function escalateUnconfirmed(row) {
    if (!unconfirmedStatus(row.status) || Date.now()-row.started_at < UNCONFIRMED_LIMIT_MS) return;
    checkedExpired.add(row.request_id);
    row.status = "unconfirmed_expired";row.phase = 0;
    row.detail = "Automatic receipt checks ended after 15 minutes without confirmation. No retry was submitted. Open Production to reconcile the exact request, or use Check status to check again.";
    row.error = "";
  }
  async function refresh(force = false, requestId = "") {
    if (checking || (!force && (document.hidden || !$("page-factory")?.classList.contains("active")))) return;
    const pending = entries.filter(row => requestId ? row.request_id === requestId :
      (!ended(row.status) || (row.status === "unconfirmed_expired" && !checkedExpired.has(row.request_id))))
      .filter(row => force || !unconfirmedStatus(row.status) || Date.now()-row.checked_at >= retryDelay(row))
      .sort((a,b) => a.checked_at - b.checked_at || a.started_at - b.started_at).slice(0, 4);
    if (!pending.length) return;
    checking = true;
    try {
      for (const row of pending) {
        if (row.status === "unconfirmed_expired") checkedExpired.add(row.request_id);
        // Keep each request independent; one busy status read must not hide
        // all other receipts or replace a previously observed good state.
        try {
          const response = await fetch("/api/production-requests/" + encodeURIComponent(row.request_id) + "?fields=producer-progress&started_at="+encodeURIComponent(row.started_at) + (row.revision_id ? "&revision_id="+encodeURIComponent(row.revision_id) : ""), {
            credentials:"same-origin", cache:"no-store", headers:{Accept:"application/json"}
          });
          const body = await response.json().catch(() => ({}));
          if (!response.ok || body.ok !== true || body.record?.id !== row.request_id)
            throw new Error(body.error || body.message || "Status could not be verified");
          reconcile(row,body.record);
        } catch (error) {
          row.checked_at = Date.now();
          row.error = "Progress check unavailable: " + text(error.message || error).slice(0,180) +
            ". Your request has not been marked failed; try Check status.";
        }
        escalateUnconfirmed(row);
        persist();render();
      }
    } finally { checking = false; }
  }
  document.addEventListener("click", event => {
    const button = event.target.closest?.("#factoryProducerProgress [data-producer-progress-refresh], #factoryProducerProgress [data-producer-progress-open], #factoryProducerProgress [data-producer-progress-dismiss]");
    if (!button) return;
    const id = button.getAttribute("data-producer-progress-refresh") ||
      button.getAttribute("data-producer-progress-open") ||
      button.getAttribute("data-producer-progress-dismiss");
    if (!idOk(id)) return;
    if (button.hasAttribute("data-producer-progress-refresh")) {
      // Checking a completed revision must never clear a verified result.
      refresh(true, id);
    } else if (button.hasAttribute("data-producer-progress-open")) {
      if (typeof window.StudioOpenProductionRequestById === "function")
        Promise.resolve(window.StudioOpenProductionRequestById(id)).catch(error => {
          const row = entries.find(entry => entry.request_id === id);
          if (row) {row.error = "Could not open Production: " + text(error?.message || error);render();}
        });
      else document.getElementById("navContent")?.click();
    } else {
      entries = entries.filter(entry => entry.request_id !== id);persist();render();
    }
  });
  render();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
  setInterval(() => refresh(), POLL_MS);
  window.StudioFactoryProducerProgress = {begin,accept,uncertain,reject,refresh,render};
})();