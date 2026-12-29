/**
 * Factory Batch V2 — read-only Quality Agent signals from the authoritative
 * R2-backed GET /api/factory/approval-batches endpoint.
 *
 * This is NOT the Quality Agent ticket inventory. It is an operational health
 * panel scoped to Factory's optional city filter or the Operations profile.
 * No approval POST or publishing action is performed here.
 */
(() => {
  const $ = (id) => document.getElementById(id);
  const CODES = Object.freeze({
    "QA-FACTORY-BATCH-STALLED": {
      title: "Approval batch stalled",
      guidance: "Background recovery may resume after the lease expires. Refresh status before intervening.",
      severity: "warning"
    },
    "QA-FACTORY-BATCH-RECOVERY-FAILED": {
      title: "Approval recovery needs attention",
      guidance: "No successful approval after 30 minutes. Inspect the Factory processor and outstanding queue.",
      severity: "critical"
    },
    "QA-FACTORY-BATCH-STATE-MISMATCH": {
      title: "Batch status needs reconciliation",
      guidance: "The stored status and item results disagree. Check whether background reconciliation has completed.",
      severity: "warning"
    },
    "QA-FACTORY-BATCH-DUPLICATE-ITEM": {
      title: "Duplicate output IDs in batch",
      guidance: "Stop and inspect this batch. Do not retry until the duplicate ledger is investigated.",
      severity: "critical"
    },
    "QA-FACTORY-BATCH-TRANSIENT-WAIT": {
      title: "Waiting for a scheduled retry",
      guidance: "Backoff is active. Do not manually bypass the next-attempt time.",
      severity: "info"
    },
    "QA-FACTORY-BATCH-FAILED-ITEM": {
      title: "Approval item failed",
      guidance: "Inspect failed items in Factory. Only use Retry Failed after resolving the cause.",
      severity: "warning"
    }
  });

  const state = { sequence: 0, profile: "", lastRequest: 0, inFlight: false, failures: [], recovering: false, actionSummary: "", recovery: null, lastView: null, failureFilter: "attention", failureShown: 8, overdueShown: 6 };
  const esc = (value) => String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");


  // Both single-item and bulk actions use the same live, retained recovery ledger.
  // This lives outside the failure snapshot: successful items may disappear from
  // the fresh census but must not disappear from the operator's progress view.
  function recoveryResult(id) {
    return state.recovery?.results.find(row => row.id === id) || null;
  }
  function scheduleLabel(iso, item) {
    const ms = Date.parse(String(iso || ""));
    if (!Number.isFinite(ms)) return "Schedule not confirmed";
    const city = String(item?.profile_name || "").toLowerCase();
    const zone = /los angeles/.test(city) ? "America/Los_Angeles"
      : /chicago/.test(city) ? "America/Chicago"
      : /new york|miami/.test(city) ? "America/New_York" : "UTC";
    try {
      return new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium", timeStyle: "short", timeZone: zone,
        timeZoneName: "short",
      }).format(new Date(ms));
    } catch {
      return new Date(ms).toISOString() + " UTC";
    }
  }
  function recoveryProgressMarkup() {
    const r = state.recovery;
    if (!r) return "";
    const success = r.results.filter(row => row.status === "success").length;
    const blocked = r.results.filter(row => row.status === "blocked" || row.status === "failed").length;
    const uncertain = r.results.filter(row => row.status === "uncertain").length;
    const skipped = r.results.filter(row => row.status === "skipped").length;
    const finished = r.results.length;
    const title = r.bulk ? "Bulk return to Approved" : "Return to Approved";
    return '<section class="factory-quality-progress" role="status" aria-live="polite" aria-atomic="true">' +
      '<div class="factory-quality-progress-heading"><strong>' + title + '</strong><span>' +
        finished + ' of ' + r.items.length + ' completed</span></div>' +
      '<progress max="' + r.items.length + '" value="' + finished + '">' +
        finished + ' of ' + r.items.length + '</progress>' +
      '<p class="factory-quality-progress-phase">' + esc(r.phase) + '</p>' +
      '<p class="factory-quality-progress-counts">' + success + ' confirmed · ' + blocked +
        ' blocked/failed · ' + uncertain + ' needs verification · ' + skipped +
        ' not attempted' + (r.running ? ' · ' + (r.items.length - finished) + ' remaining' : '') + '</p>' +
      (r.running ? '<small>Keep this Studio tab open until this recovery completes. No immediate publishing.</small>' :
        '<button type="button" class="secondary-button" data-qa-dismiss-recovery>Dismiss results</button>') +
      '</section>';
  }
  function progressForItem(item) {
    const r = state.recovery;
    if (!r || !r.items.some(row => row.record_id === item.record_id)) return null;
    const result = recoveryResult(item.record_id);
    if (result) return {
      label: result.status === "success" ? "Approved and scheduled"
        : result.status === "skipped" ? "Not attempted"
        : result.status === "uncertain" ? "Needs verification"
        : result.status === "blocked" ? "Blocked" : "Failed",
      detail: result.status === "success"
        ? "Future schedule: " + scheduleLabel(result.scheduledAt, item)
        : result.error || "No confirmed change",
      status: result.status,
    };
    return r.activeId === item.record_id
      ? { label: "Processing", detail: r.phase, status: "processing" }
      : { label: "Waiting", detail: "Queued for sequential recovery", status: "waiting" };
  }
  function renderCurrent() {
    if (state.lastView) render(state.lastView.profileId, state.lastView.data, state.lastView.error, state.lastView.global);
  }
  function setRecoveryPhase(phase, activeId = "") {
    if (!state.recovery) return;
    state.recovery.phase = phase;
    state.recovery.activeId = activeId;
    renderCurrent();
  }
  function confirmRecoveryResponse(body) {
    const record = body?.record;
    const ms = Date.parse(String(record?.scheduled_post_date || ""));
    // A 2xx alone is not confirmation; the returned authoritative record must
    // have both approval fields and a future, non-dispatched MAE slot.
    if (record?.review_status !== "Approved"
      || record?.output_status !== "Approved for Publishing"
      || !Number.isFinite(ms) || ms <= Date.now() || body?.dispatch) {
      const error = new Error("Response did not confirm Approved status and a future schedule. Inspect the output before retrying.");
      error.uncertain = true;
      throw error;
    }
    return new Date(ms).toISOString();
  }

  const panelIds = ["factoryBatchQualitySignals", "operationsFactoryBatchQualitySignals"];
  function isFactoryView() { return $("page-factory")?.classList.contains("active") || false; }
  function selectedProfile() { return String((isFactoryView() ? $("factoryProfileFilter") : $("studioProfileSelect"))?.value || "").trim(); }
  function isVisible(id) {
    const node = $(id);
    if (!node) return false;
    if (id === "factoryBatchQualitySignals") return $("page-factory")?.classList.contains("active") || false;
    return $("operationsAgentRecapPanel")?.hidden === false && $("operationsAgentView")?.hidden === false
      && ($("page-operations")?.classList.contains("active") || false);
  }
  function failureCategory(item) {
    if (item.can_return_to_approved) return "recover";
    const recovery = String(item.recovery || "").toLowerCase();
    const error = String(item.error || "").toLowerCase();
    if (/evidence already exists|never republish|reconcile|verification|confirm.*publish/.test(error + " " + String(item.action || "")) ||
        /reconcile|verification/.test(recovery)) return "verify";
    if (/cooldown|blocked|not_failed|rate.limit|safety/.test(recovery + " " + String(item.return_to_approved_blocked || ""))) return "blocked";
    return "review";
  }
  // Same list Home counts for the Quality Agent card (?quality_attention=1).
  // Error rows keep their full census diagnosis; package-only rows are added.
  function attentionView(data, allFailures, scopedProfile, censusOk) {
    const list = data?.quality_attention;
    if (!censusOk || !Array.isArray(list?.items)) return null;
    const census = new Map(allFailures.map(item => [item.record_id, item]));
    const saved = list.items.filter(row => !scopedProfile || row.profileId === scopedProfile);
    // An error fixed since the saved check has already left the live census.
    const rows = saved.filter(row => row.package || census.has(row.id));
    const names = new Map(allFailures.map(item => [item.profile_id, item.profile_name]));
    for (const option of document.querySelectorAll?.("#factoryProfileFilter option") || []) if (option.value) names.set(option.value, option.textContent.trim());
    return {
      ids: new Set(rows.map(row => row.id)), count: rows.length, observedAt: list.observedAt,
      extra: rows.filter(row => !census.has(row.id)).map(row => ({
        record_id: row.id, output_id: row.number, profile_id: row.profileId,
        profile_name: names.get(row.profileId), platform: row.platform, output_type: row.outputType,
        output_status: row.status, error: row.package + (row.reason ? ": " + row.reason : "."),
        action: "Open the output and repair or complete its review package.", recovery: "review_package",
      })),
    };
  }
  const isSkipped = (item) => /^(skipped|cancell?ed)$/i.test(String(item.output_status || "").trim());
  const priority = Object.freeze({ review: 0, recover: 1, verify: 2, blocked: 3 });
  function failureActionLabel(item) {
    const category = failureCategory(item);
    return category === "recover" ? "Eligible for recovery"
      : category === "verify" ? "Verify publication"
      : category === "blocked" ? "Blocked / waiting" : "Investigate";
  }

  function panelMarkup({ profileId, data, error, factoryView = false }) {
    if (!factoryView && data?.scope !== "all" && !/^rec[A-Za-z0-9]+$/.test(profileId)) {
      return recoveryProgressMarkup() + '<p class="subtle">Select a Content Profile to check Factory batches.</p>';
    }
    if (!data && !error && factoryView) return recoveryProgressMarkup() + '<p class="subtle">Checking Quality Agent findings across all profiles…</p>';
    if (error) {
      return recoveryProgressMarkup() + `<p class="factory-batch-quality-unavailable">Factory batch monitoring temporarily unavailable: ${esc(error)}. Refresh to retry; do not resubmit an uncertain approval.</p>`;
    }
    if (data?.quality_status === "unavailable" || data?.ok === false) {
      return recoveryProgressMarkup() + '<p class="factory-batch-quality-unavailable">Quality Agent cannot verify authoritative batch status right now. Factory approvals are not blocked. Refresh monitoring later; do not resubmit uncertain approvals.</p>';
    }
    if (!data || !Array.isArray(data.quality_signals)) {
      return recoveryProgressMarkup() + '<p class="factory-batch-quality-unavailable">Worker has not supplied Quality Agent batch signals. Do not assume there are no findings.</p>';
    }
    // Failed platform outputs are a separate census, not Factory approval batches.
    const failures = data.output_failures;
    const censusOk = failures?.status === "ok" && Array.isArray(failures.items);
    const allFailures = censusOk ? failures.items : [];
    const scopedProfile = data.scope === "profile" ? data.profile_id : null;
    const attention = attentionView(data, allFailures, scopedProfile, censusOk);
    const visibleFailures = [...allFailures, ...(attention?.extra || [])];
    const seen = new Set(visibleFailures.map(item => item.record_id));
    // Retain the original output cards while saving and after a fresh census
    // removes successfully recovered outputs. Dismiss is an explicit action.
    for (const item of state.recovery?.items || []) {
      if ((!scopedProfile || item.profile_id === scopedProfile) && !seen.has(item.record_id)) visibleFailures.push(item);
    }
    const recoveringIds = new Set((state.recovery?.items || []).map(item => item.record_id));
    // Without the shared list, fall back to every row that is not skipped.
    const needsAttention = item => recoveringIds.has(item.record_id) ||
      (attention ? attention.ids.has(item.record_id) : !isSkipped(item));
    const attentionItems = visibleFailures.filter(needsAttention);
    const skippedCount = visibleFailures.filter(isSkipped).length;
    const categories = { review: 0, recover: 0, verify: 0, blocked: 0 };
    for (const item of attentionItems) categories[failureCategory(item)]++;
    const filteredFailures = visibleFailures
      .filter(item => state.failureFilter === "all" ||
        (state.failureFilter === "skipped" ? isSkipped(item) :
          needsAttention(item) && (state.failureFilter === "attention" ||
            failureCategory(item) === state.failureFilter)))
      .sort((a,b) => (priority[failureCategory(a)] - priority[failureCategory(b)]) ||
        String(a.profile_name || "").localeCompare(String(b.profile_name || "")) ||
        Number(a.output_id || 0) - Number(b.output_id || 0));
    const pageFailures = filteredFailures.slice(0, state.failureShown);
    const eligible = allFailures.filter(item => item.can_return_to_approved
      && /^rec[A-Za-z0-9]+$/.test(item.record_id || "")
      && !["success", "uncertain"].includes(recoveryResult(item.record_id)?.status));
    const verification = failures?.verification_recovery;
    const counts = verification?.counts;
    const verificationMarkup = censusOk && counts
      ? '<p class="factory-batch-quality-heading">Quality verification (last ' +
        esc(verification.period_days || 7) + ' days): automatically recovered ' +
        (verification.status === "ok" ? esc(counts.recovered_automatically) : 'unknown (recovery audit unavailable)') +
        ' · genuine human action ' + esc(counts.human_action_required) +
        ' · pending verification ' + esc(counts.pending_verification) +
        ' · cooldown ' + esc(counts.cooldown_waiting) +
        ' · safety blocked ' + esc(counts.safety_blocked) + '</p>'
      : '';
    const failureMarkup =
      verificationMarkup +
      (attention
        ? '<p class="factory-batch-quality-heading">Needs attention now' + (scopedProfile ? ' for this profile: ' : ' across all profiles: ') +
          attention.count + '</p><p class="factory-quality-result">Active posts with an unresolved error, plus review packages that are blocked or need repair. Home shows this same count as of the last full hour. List saved ' +
          esc(new Date(attention.observedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })) + '.</p>'
        : censusOk
        ? '<p class="factory-batch-quality-heading">' + (scopedProfile ? 'Unresolved output failures for this profile: ' : 'Unresolved output failures across all profiles: ') +
          (Number(failures.count) || 0) + '</p>'
        : '<p class="factory-batch-quality-unavailable">Failed-output Quality Agent status unavailable. Unresolved output count is unknown; do not treat this as zero.</p>') +
      recoveryProgressMarkup() +
      (censusOk && eligible.length ? '<p class="factory-quality-bulk"><button type="button" class="secondary-button" data-qa-reapprove-all ' +
        (state.recovering ? 'disabled aria-disabled="true"' : '') + '>Recover up to ' + Math.min(10, eligible.length) +
        ' eligible outputs</button><small>' + eligible.length + ' eligible across the census · batches limited to 10 · 48-hour Facebook cooldown, MAE rescheduling, no immediate posting</small></p>' : '') +
      (censusOk ? '<div class="factory-quality-filters" role="group" aria-label="Filter output failures">' +
        [['attention', 'Needs attention (' + attentionItems.length + ')'],
         ['review', 'Investigate (' + categories.review + ')'],
         ['recover', 'Recoverable (' + categories.recover + ')'],
         ['verify', 'Verify (' + categories.verify + ')'],
         ['blocked', 'Blocked (' + categories.blocked + ')'],
         ['skipped', 'Skipped / cancelled (' + skippedCount + ')'],
         ['all', 'All (' + visibleFailures.length + ')']]
          .map(([value,label]) => '<button type="button" class="secondary-button" data-qa-filter="' + value +
             '" aria-pressed="' + (state.failureFilter === value) + '">' + esc(label) + '</button>').join('') +
        '</div><p class="factory-quality-result">Showing ' + Math.min(pageFailures.length, filteredFailures.length) +
        ' of ' + filteredFailures.length + ' in this view. Select a failure to see diagnosis and next steps.</p>' : '') +
      (state.actionSummary ? '<p class="factory-quality-result" role="status">' + esc(state.actionSummary) + '</p>' : '') +
      (pageFailures.length ? '<ul class="factory-batch-quality-list">' +
        pageFailures.map(item => {
          const progress = progressForItem(item);
          const settled = progress?.status === "success";
          return '<li class="factory-batch-quality-item' + (progress ? ' factory-quality-' + progress.status : '') +
            '" data-qa-output="' + esc(item.record_id || "") + '" data-qa-profile="' + esc(item.profile_id || "") + '">' +
            '<button type="button" class="factory-quality-open" data-qa-open="' + esc(item.record_id || "") +
              '" title="Open exact output in Pipeline">' +
              esc(item.profile_name || item.profile_id || "Profile not linked") + ' · Output ' +
              esc(item.output_id || item.record_id) + ' · ' + esc(item.platform || "Unknown platform") +
              ' ' + esc(item.output_type || "") + ' ↗</button>' +
            '<span class="factory-quality-action-label">' + esc(failureActionLabel(item)) + '</span>' +
            (progress ? '<p class="factory-quality-item-status" role="status"><strong>' +
              esc(progress.label) + '</strong> · ' + esc(progress.detail) + '</p>' : '') +
            (settled ? '' : '<details class="factory-quality-diagnosis"><summary>Diagnosis & next action</summary><p>' +
              esc(item.error || "No diagnostic provided") + '</p>' +
              '<p class="factory-batch-quality-action">' + esc(item.action || "Review the failure.") + '</p>' +
              '<small>Recovery: ' + esc(item.recovery || "needs_attention") + '</small></details>') +
            (item.can_return_to_approved && !settled
              ? '<p><button type="button" class="secondary-button" data-qa-reapprove="' +
                esc(item.record_id || "") + '"' +
                (state.recovering || progress?.status === "uncertain" ? ' disabled aria-disabled="true"' : '') +
                '>Return to Approved</button></p>' : '') +
            (!settled && item.return_to_approved_blocked
              && item.return_to_approved_blocked !== "not_facebook"
              && item.return_to_approved_blocked !== "not_rate_limited"
              ? '<small class="factory-quality-blocked">Manual reset blocked: ' +
                esc(item.return_to_approved_blocked) + '</small>' : '') +
            '</li>';
        }).join("") + '</ul>' +
          (filteredFailures.length > pageFailures.length
            ? '<p><button type="button" class="secondary-button" data-qa-show-more>Show next ' +
              Math.min(8, filteredFailures.length - pageFailures.length) + ' failures</button></p>' : '')
        : censusOk ? '<p>No failures match this filter. Select All or another category.</p>' : '');
    // Separate from failures: elapsed schedule is a diagnostic, not proof of
    // remote publication failure. QA-PUBLISH-001 never provides a repost button.
    const overdue = data.approved_past_due;
    const overdueOk = overdue?.status === "ok" && Array.isArray(overdue.items);
    const overdueMarkup = overdueOk
      ? '<p class="factory-batch-quality-heading">QA-PUBLISH-001 · Approved past due, unconfirmed: ' +
        (Number(overdue.count) || 0) + '</p>' +
        (overdue.items.length ? '<details class="factory-quality-past-due"><summary>Review past-due cases (' + overdue.items.length + ' shown in census)</summary><ul class="factory-batch-quality-list">' +
          overdue.items.slice(0, state.overdueShown).map(item =>
            '<li class="factory-batch-quality-item" data-qa-output="' + esc(item.record_id || "") +
              '" data-qa-profile="' + esc(item.profile_id || "") + '">' +
              '<button type="button" class="factory-quality-open" data-qa-open="' +
                esc(item.record_id || "") + '" title="Open exact output in Pipeline">' +
                esc(item.profile_name || item.profile_id || "Profile") + ' · Output ' +
                esc(item.output_id || item.record_id) + ' · ' + esc(item.platform) +
                ' ↗</button>' +
              '<p><strong>' + esc(item.cause || "Unconfirmed publication") + '</strong> · ' +
                esc(item.minutes_past_due == null ? "Date unavailable" : item.minutes_past_due + " min past due") +
              '</p><p class="factory-batch-quality-action">' + esc(item.action) + '</p>' +
              '<small>Recovery: ' + esc(item.recovery) + ' · No blind republishing</small></li>'
          ).join("") + '</ul>' +
          (overdue.items.length > state.overdueShown ? '<button type="button" class="secondary-button" data-qa-overdue-more>Show next past-due cases</button>' : '') +
          '</details>'
          : '<p>No past-due approvals beyond the reconciliation grace window.</p>')
      : '<p class="factory-batch-quality-unavailable">Past-due Quality Agent scan unavailable. Count unknown; do not treat this as zero.</p>';
    // Quality Agent's independently bounded Production -> Factory signature.
    // Show its uncertainty explicitly: an unverified gallery is NOT a pass.
    const handoff = data.production_to_factory;
    const handoffKnown = handoff?.status === "ok" && Array.isArray(handoff.reports);
    const handoffCount = handoffKnown ? Number(handoff.incomplete_count || 0) : null;
    const handoffVerify = handoffKnown ? Number(handoff.verification_required_count || 0) : null;
    const handoffFindings = handoffKnown ? (handoff.findings || []).slice(0,12) : [];
    const handoffMarkup = !factoryView ? "" : handoffKnown
      ? '<details class="factory-quality-handoff"><summary class="factory-batch-quality-heading">' +
          'QA-PRODUCTION-FACTORY-E2E-2846 · Production → Factory · ' +
          esc(handoffCount) + ' repair required · ' + esc(handoffVerify) +
          ' deep verification required (' + esc(handoff.scanned) + ' recent plans sampled)</summary>' +
          '<p>Checks exact planned outputs, failed production, missing media, holds and Factory readiness. ' +
          'A compact scan cannot certify native slides or browser visibility. ' +
          'All validated work stops at human Factory approval; no automatic publishing.</p>' +
          (handoffFindings.length ? '<ul class="factory-batch-quality-list">' +
            handoffFindings.map(item =>
              '<li class="factory-batch-quality-item">' +
                '<strong>Content ' + esc(item.content_item_id || "unlinked") +
                (item.output_id == null ? '' : ' · Output ' + esc(item.output_id)) + '</strong>' +
                ' · ' + esc(item.stage || "unknown") + ' · ' + esc(item.reason || "Unknown") +
                '<p class="factory-batch-quality-action">' + esc(item.action || "Inspect exact output") + '</p>' +
              '</li>').join('') + '</ul>' :
            '<p>No defects were identified in the bounded stage scan; ' +
            (handoffVerify ? 'deep media/Factory verification is still required.' :
              'the current sample has no outstanding repair finding.') + '</p>') +
        '</details>'
      : '<p class="factory-batch-quality-unavailable">QA-PRODUCTION-FACTORY-E2E-2846: ' +
          'Production → Factory status unavailable; do not treat this as a clean result.</p>';
    if (!data.job_id) {
      if (data?.batch_monitor_status === "unavailable") {
        return failureMarkup + overdueMarkup + handoffMarkup +
          '<p class="factory-batch-quality-unavailable">Factory batch activity monitor is unavailable. Batch counts and findings are unknown; Supabase output and past-due findings above are independently reported.</p>';
      }
      return data?.quality_status === "partial"
        ? failureMarkup + overdueMarkup + handoffMarkup + '<p class="factory-batch-quality-unavailable">Partial batch monitoring window. No findings were returned from the scanned records; older activity was not verified.</p>'
        : failureMarkup + overdueMarkup + handoffMarkup + '<p class="subtle">No active Factory batches requiring attention in the checked window.</p>';
    }
    const global = data.scope === "all";
    const partialNotice = data?.quality_status === "partial"
      ? '<p class="factory-batch-quality-unavailable">Partial monitoring snapshot: not all older batches were checked.</p>'
      : "";
    const total = Number(data.total) || 0;
    const pending = Number(global ? data.totals?.pending : data.pending_count) || 0;
    const failed = Number(global ? data.totals?.failed : data.failed_count) || 0;
    const countMismatch = !global && total !== (
      (Number(data.approved_count) || 0) +
      (Number(data.skipped_count) || 0) + pending + failed
    );
    const signals = data.quality_signals.slice(0, 20);
    const rowMarkup = signals.map((signal) => {
      const key = String(signal?.code || "");
      const catalog = CODES[key] || {
        title: key || "Unknown Factory batch finding",
        guidance: "Inspect the batch details before attempting any manual recovery.",
        severity: "warning"
      };
      return `<li class="factory-batch-quality-item factory-batch-quality-${esc(catalog.severity)}">
        <strong>${esc(catalog.title)}</strong>
        <details class="factory-batch-quality-tech"><summary>Technical code</summary><code>${esc(key)}</code></details>
        ${signal?.detail ? `<p>${esc(signal.detail)}</p>` : ""}
        <p class="factory-batch-quality-action">${esc(catalog.guidance)}</p>
      </li>`;
    }).join("");
    return `${failureMarkup}${overdueMarkup}${handoffMarkup}${partialNotice}<p class="factory-batch-quality-meta">${global ? `${Number(data.totals?.batches)||0} active Factory batches` : `${total} latest batch outputs`} · ${pending} pending · ${failed} failed</p>
      ${countMismatch ? '<p class="factory-batch-quality-unavailable">Batch totals disagree: investigate status reconciliation.</p>' : ""}
      ${signals.length ? `<p class="factory-batch-quality-heading">${signals.length} Quality Agent finding${signals.length === 1 ? "" : "s"} for this batch</p>
        <ul class="factory-batch-quality-list">${rowMarkup}</ul>`
         : `<p class="factory-batch-quality-clear">No Quality Agent findings in ${global ? "recent Factory batches" : "the latest batch"} (approval batches only).</p>`}`;
  }

  function render(profileId, data, error = "", global = isFactoryView()) {
    state.lastView = { profileId, data, error, global };
    if (data?.output_failures?.status === "ok") state.failures = data.output_failures.items || [];
    const metric = $("factoryBatchQualityMetric");
    const shared = error ? null : attentionView(data, data?.output_failures?.items || [], data?.scope === "profile" ? data.profile_id : null, data?.output_failures?.status === "ok" && Array.isArray(data.output_failures.items));
    if (metric) metric.title = shared ? "Needs attention now. ! means another check is incomplete; open the findings for details." : "";
    const unverified = Boolean(error || data?.quality_status !== "ok"
      || data?.output_failures?.status !== "ok" || data?.approved_past_due?.status !== "ok"
      || (global && data?.production_to_factory?.status !== "ok"));
    if (metric) metric.textContent = shared ? shared.count + (unverified ? " !" : "") : unverified
      ? "!" : String((data?.quality_signals?.length || 0) +
        (data?.output_failures?.count || 0) + (data?.approved_past_due?.count || 0)
        + (global ? (data?.production_to_factory?.incomplete_count || 0) : 0));
    const html = panelMarkup({ profileId, data, error, factoryView: global });
    for (const id of panelIds) {
      const node = $(id);
      if (node) node.innerHTML = html;
    }
  }

  async function refresh(force = false, freshCensus = false) {
    const profileId = selectedProfile();
    const global = isFactoryView();
    const now = Date.now();
    const scopeKey = (global ? "all:" : "profile:") + profileId;
    if (state.inFlight && state.profile === scopeKey) {
      if (freshCensus && !state.freshCensusInFlight) state.requestedFreshScope = scopeKey;
      return;
    }
    if (!panelIds.some(isVisible)) return;
    const sequence = ++state.sequence;
    state.profile = (global ? "all:" : "profile:") + profileId;
    state.lastRequest = now;
    if (!global && !/^rec[A-Za-z0-9]+$/.test(profileId)) { render(profileId, null); return; }
    state.inFlight = true;
    state.freshCensusInFlight = freshCensus;
    window.StudioDemandRefresh?.note(global ? "factoryQualityFreshness" : "operationsFactoryQualityFreshness", scopeKey, "loading");
    try {
      const query = global ? new URLSearchParams({ scope: "all" }) : new URLSearchParams({ profile: profileId });
      if (global && profileId) query.set("factory_profile", profileId);
      query.set("quality_only", "1");
      if (freshCensus) query.set("fresh_output_failures", "1");
      const read = { method: "GET", credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } };
      const shared = Promise.resolve().then(() => fetch("/api/profiles/overview/v2?quality_attention=1", read))
        .then(r => r.ok ? r.json() : null).catch(() => null);
      const response = await fetch("/api/factory/approval-batches?" + query, read);
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();
      data.quality_attention = await shared;
      if (sequence !== state.sequence || selectedProfile() !== profileId || isFactoryView() !== global) return;
      render(profileId, data);
      window.StudioDemandRefresh?.note(global ? "factoryQualityFreshness" : "operationsFactoryQualityFreshness", scopeKey, data.quality_status === "ok" ? "checked" : "unverified");
    } catch (error) {
      if (sequence !== state.sequence || selectedProfile() !== profileId || isFactoryView() !== global) return;
      const prior=state.lastView;
      render(profileId, prior?.profileId===profileId && prior.global===global ? prior.data : null, error?.message || String(error));
      window.StudioDemandRefresh?.note(global ? "factoryQualityFreshness" : "operationsFactoryQualityFreshness", scopeKey, "failed");
    } finally {
      if (sequence === state.sequence) {
        state.inFlight = false; state.freshCensusInFlight = false;
        if (state.requestedFreshScope === scopeKey) { state.requestedFreshScope = ""; void refresh(true,true); }
      }
    }
  }

  async function openQualityOutput(recordId, profileId) {
    if (!/^rec[A-Za-z0-9]+$/.test(recordId)) return;
    const select = $("studioProfileSelect");
    if (select && /^rec[A-Za-z0-9]+$/.test(profileId) && select.value !== profileId) {
      select.value = profileId;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    try {
      if (typeof window.StudioOpenPipelineOutputById === "function") {
        await window.StudioOpenPipelineOutputById(recordId);
        return;
      }
    } catch (error) {
      state.actionSummary = "Exact-output navigation could not complete: " + (error.message || error);
    }
    document.querySelector('.nav-item[data-page="outputs"]')?.click();
  }

  async function recoverQualityOutputs(items, bulk) {
    if (state.recovering) return;
    const allowed = [...new Map((items || [])
      .filter(item => item.can_return_to_approved && /^rec[A-Za-z0-9]+$/.test(item.record_id || "")
        && !["success", "uncertain"].includes(recoveryResult(item.record_id)?.status))
      .map(item => [item.record_id, item])).values()];
    if (!allowed.length) return;
    if (bulk && !window.confirm("Return " + allowed.length + " eligible Facebook rate-limit failures to Approved? Each will receive a cooldown-paced MAE slot; nothing publishes immediately.")) return;
    state.recovering = true;
    state.actionSummary = "";
    state.recovery = {
      bulk, items: allowed, results: [], running: true, activeId: "",
      phase: "Checking Facebook cooldown and available MAE slots (read-only preflight)…",
    };
    renderCurrent();
    const route = item => "/api/operations/outputs/" + encodeURIComponent(item.record_id) + "/schedule";
    const post = async (item, payload) => {
      const response = await fetch(route(item), {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      });
      const raw = await response.text();
      let body = {};
      try { body = JSON.parse(raw); } catch { /* Cloudflare can return non-JSON on Worker failures. */ }
      if (!response.ok || body.ok === false) {
        const stage = body.stage ? " (" + body.stage + ")" : "";
        const reason = body.error || body.message || "HTTP " + response.status;
        const error = new Error(reason + stage);
        error.httpStatus = response.status;
        throw error;
      }
      return body;
    };
    try {
      // A failed preflight is strictly read-only; not a single write may begin.
      try {
        await post(allowed[0], {
          quality_rate_limit_recovery: true, quality_rate_limit_preview: true,
        });
      } catch (error) {
        state.recovery.phase = "Preflight failed. No outputs changed: " +
          (error.message || error) + ". Check the error before retrying.";
        return;
      }
      // One output at a time; concurrency would risk selecting identical
      // Facebook slots in deployments using the legacy scheduling lane.
      for (let i = 0; i < allowed.length; i++) {
        const item = allowed[i];
        setRecoveryPhase("Saving output " + (item.output_id || item.record_id) +
          " and verifying its future schedule (" + (i + 1) + "/" + allowed.length + ")…", item.record_id);
        try {
          const body = await post(item, { quality_rate_limit_recovery: true });
          const scheduledAt = confirmRecoveryResponse(body);
          state.recovery.results.push({ id: item.record_id, status: "success", scheduledAt });
        } catch (error) {
          const status = error.uncertain || !error.httpStatus || error.httpStatus >= 500
            ? "uncertain" : error.httpStatus === 409 ? "blocked" : "failed";
          state.recovery.results.push({
            id: item.record_id, status, error: error.message || String(error),
          });
          if (status === "uncertain") {
            // The server could have committed before an error. Never continue
            // after an uncertain response or blindly resubmit the output.
            for (const remaining of allowed.slice(i + 1)) {
              state.recovery.results.push({
                id: remaining.record_id, status: "skipped",
                error: "Not attempted after an uncertain server response",
              });
            }
            renderCurrent();
            break;
          }
        }
        renderCurrent();
      }
      setRecoveryPhase("Recovery requests finished. Refreshing the authoritative failed-output census…");
      await refresh(true);
      const s = state.recovery.results.filter(row => row.status === "success").length;
      const pending = state.recovery.results.filter(row => row.status === "uncertain").length;
      state.recovery.phase = s + " confirmed Approved with future schedules" +
        (pending ? "; " + pending + (pending === 1 ? " needs" : " need") + " verification before retry" : "") +
        ". Results remain visible until dismissed.";
    } finally {
      state.recovering = false;
      state.recovery.running = false;
      state.recovery.activeId = "";
      renderCurrent();
    }
  }

  document.addEventListener("click", (event) => {
    const filter = event.target.closest?.("[data-qa-filter]");
    if (filter) {
      event.preventDefault();
      if (["action", "review", "recover", "verify", "blocked", "all"].includes(filter.dataset.qaFilter)) {
        state.failureFilter = filter.dataset.qaFilter;
        state.failureShown = 8;
        renderCurrent();
      }
      return;
    }
    const more = event.target.closest?.("[data-qa-show-more]");
    if (more) {
      event.preventDefault();
      state.failureShown += 8;
      renderCurrent();
      return;
    }
    const overdueMore = event.target.closest?.("[data-qa-overdue-more]");
    if (overdueMore) {
      event.preventDefault();
      state.overdueShown += 6;
      renderCurrent();
      return;
    }
    const dismiss = event.target.closest?.("[data-qa-dismiss-recovery]");
    if (dismiss && !state.recovering) {
      event.preventDefault();
      state.recovery = null;
      renderCurrent();
      refresh(true).catch(() => {});
      return;
    }
    const bulk = event.target.closest?.("[data-qa-reapprove-all]");
    if (bulk) {
      event.preventDefault();
      recoverQualityOutputs(state.failures.filter(item => item.can_return_to_approved &&
        !["success", "uncertain"].includes(recoveryResult(item.record_id)?.status)).slice(0,10), true).catch(error => {
        state.recovering = false;
        if (state.recovery) { state.recovery.running = false; state.recovery.phase = "Recovery stopped unexpectedly: " + String(error) + ". Verify status before retrying."; }
        renderCurrent();
      });
      return;
    }
    const single = event.target.closest?.("[data-qa-reapprove]");
    if (single) {
      event.preventDefault();
      const item = state.failures.find(row => row.record_id === single.dataset.qaReapprove);
      if (item) recoverQualityOutputs([item], false).catch(error => {
        state.recovering = false;
        if (state.recovery) { state.recovery.running = false; state.recovery.phase = "Recovery stopped unexpectedly: " + String(error) + ". Verify status before retrying."; }
        renderCurrent();
      });
      return;
    }
    const title = event.target.closest?.("[data-qa-open]");
    const card = event.target.closest?.("[data-qa-output]");
    if (title || card) {
      const id = title?.dataset.qaOpen || card?.dataset.qaOutput;
      const profile = card?.dataset.qaProfile || "";
      openQualityOutput(id, profile).catch(() => {});
    }
  });

  function refreshSoon() { window.setTimeout(() => {
    if (!document.hidden && panelIds.some(isVisible)) refresh(true).catch(() => {});
  }, 0); }
  function refreshCensusSoon() { window.setTimeout(() => { refresh(true, true).catch(() => {}); }, 0); }
  $("factoryBatchQualityRefresh")?.addEventListener("click", refreshCensusSoon);
  $("operationsFactoryBatchQualityRefresh")?.addEventListener("click", refreshCensusSoon);
  // Accepted navigation and scope changes are driven by the main app/Factory.
  // Independent visibility/focus/idle timers must never start a census.
  document.addEventListener("click", (event) => {
    if (event.target.closest?.("#factoryBatchRefresh, #factoryBatchRetry, #factoryBatchSubmit")) refreshSoon();
  });
  refreshSoon(); // only if module arrives after an already-visible panel
  window.StudioFactoryBatchQuality = Object.freeze({ refresh });
})();
