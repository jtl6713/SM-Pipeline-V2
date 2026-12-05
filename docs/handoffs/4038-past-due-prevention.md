# #4038 — Keep Home APPROVED · PAST DUE at zero (prevention)

**Opened:** 2026-12-05 (America/Chicago)  
**Successor to:** [#3096](https://github.com/jtl6713/SM-Pipeline-V2/issues/3096) (recovery complete; closed)  
**Issue:** [#4038](https://github.com/jtl6713/SM-Pipeline-V2/issues/4038)

Past Due must stay **0** except true exceptions (network/provider outage, Graph/YouTube hard fail with park + alert). Tip-ups are prevention failures, not a weekly cleanup chore.

---

## Acceptance window

- **N = 7 calendar days** of normal publish days with daily Home force-refresh evidence at **APPROVED · PAST DUE = 0**.
- First tip after day 0 does not reopen #3096; classify under this issue.

---

## 14-day tip autopsy (closure of #3096 → start of #4038)

Classified from the recovery wave that cleared Home to zero. Expand with live tip evidence as it appears.

| Class | What happened | Prevention lever | Status |
|---|---|---|---|
| 1. Calendar tip without live send | Approved + Automated sat on a due stamp and never published | Pre-due T−N clock sync/rebook; occupancy/horizon audit | Clock repair shipped `0.10.1116`; occupancy still open |
| 2. Initial-publish fence vs schedule-only MAE | Fence blocked calendar moves | Fence bypass by **schedule-miss kind** (not ID list) | Shipped Worker `0.10.1115` |
| 3. Wrong MAE operation identity | `la_miami` → `gallery-unreserved:` | Shared `scheduleMissOperationPrefix` + contract test | Shipped `0.10.1115` |
| 4. TikTok emailed drafts as Past Due | Missing typed draft + V6 dirty | Light-cron handoff heal (Worker `0.10.1111`) | Shipped earlier |
| 5. Stale / in-flight provider scratch | IG Story Publishing, no `published_at` | Poll complete / fail→park; scrub only as recovery | Partial (heal paths) |
| 6. Home V6 ledger lag | Schedule write without dirty | Dirty after every schedule-miss commit | Shipped `0.10.1115` |
| 7. Allowlist recovery does not scale | Fingerprints clear today, tip tomorrow | Desk on sustained Past Due; no new allowlists by default | Shipped desk alarm `0.10.1115` |

### Known tip cohort (SoR at #3096 zero)

| Output | Profile / type | Class | Disposition |
|---|---|---|---|
| 6325 | LA IG Story | 5 + 1 | Scrub + MAE |
| 5988 | Miami FB Story | 1 | MAE |
| 6686 | LA IG Reel | 1 / 3 | MAE (op-prefix fix) |
| 6777 | LA YT Short | 1 | Historical MAE |
| 6305 / 7245 / 7731 | LA/Miami/NYC TikTok | 4 | Typed draft + dirty |

---

## Shipped in first prevention PR

1. **Contract tests** — `schedule-miss-allowlist-contract.test.mjs`: every kind has prefix, clearHold, fence bypass, cron order.
2. **Fail-closed op map** — unmapped kinds refuse to book (no silent gallery fallthrough).
3. **Fence by kind** — schedule-only miss kinds bypass initial-publish fence.
4. **Home dirty** — `scheduleMissCommittedIds` → `notifyStudioProfileSummary` after rebook.
5. **Desk incident** — Home Past Due sustained **> 5 minutes** (one light-cron cycle) → `desk_incident` fingerprint `home_past_due_sustained:all_profiles:count_N`.

Worker footer targets: **`0.10.1115-past-due-prevention`**, then **`0.10.1116-predue-clock-repair`**.

### Shipped in second prevention PR (`0.10.1116`)

1. **`predue-rebook.mjs`** — on the existing predue lease (`%5===4`), after structural scan:
   - **Clock-only 2h** (`missing_studio_clock` / `schedule_clock_mismatch`): **sync** `studio_scheduled_at` to the due stamp when still outside MAE lead (preserves timely publish); **rebook** next MAE slot only inside the 10‑minute lead window.
   - Other 2h risks (caption/media/TikTok/hold/attempts): **desk_incident** `predue_risk:<rec>:<reasons>` only.
2. Home V6 dirty after successful clock repair.
3. Still forbids provider dispatch / fresh-video / outage MAE from the predue lease.

---

## Next engineering (same issue)

1. **Publish-window / occupancy audit** — measure whether `MAE_SUGGEST_HORIZON_DAYS`, spacing, and cooldowns strand healthy rows; ship policy changes.
2. **Crossing → classification** — when `runPreDueCrossingEvidence` sees unresolved crossings, attach a root-cause class + fingerprint before Home tips.
3. Expand auto-repair beyond clock-only only with explicit safe predicates (never caption/media/TikTok by default).
4. Keep TikTok handoff light heal green; do not let emailed drafts re-enter Past Due.
5. Hold Past Due = 0 for **7 calendar days** with daily force-refresh evidence.

---

## Out of scope

- New fingerprint allowlists as the default response.
- Fabricating publications / Do_Not_Publish cosmetics.
- Counting Manual Needed or Failed as Past Due wins.
