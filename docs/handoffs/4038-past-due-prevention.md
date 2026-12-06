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

Worker footer targets: **`0.10.1115-past-due-prevention`**, then **`0.10.1116-predue-clock-repair`**, then **`0.10.1117-mae-capacity-signal`**.

### Shipped in second prevention PR (`0.10.1116`)

1. **`predue-rebook.mjs`** — on the existing predue lease (`%5===4`), after structural scan:
   - **Clock-only 2h** (`missing_studio_clock` / `schedule_clock_mismatch`): **sync** `studio_scheduled_at` to the due stamp when still outside MAE lead (preserves timely publish); **rebook** next MAE slot only inside the 10‑minute lead window.
   - Other 2h risks (caption/media/TikTok/hold/attempts): **desk_incident** `predue_risk:<rec>:<reasons>` only.
2. Home V6 dirty after successful clock repair.
3. Still forbids provider dispatch / fresh-video / outage MAE from the predue lease.

### Publish-window / occupancy audit (2026-12-05)

Constants (`mae-schedule.mjs`): `MAE_SUGGEST_HORIZON_DAYS=30`, `MAE_SUGGEST_LEAD_MS=10m`, `MAE_SCHEDULE_GAP_MS=90m`, blackout 22:30–03:30 local. Overflow fills ~10 posts/day/platform (~296 slots / 30 days) before `maeScheduleNextSlot` returns `capacity:true`.

| Mechanism | Can it force a healthy Automated+Approved row Past Due? | Notes |
|---|---|---|
| Horizon / gap / blackout on an **already booked** non-blackout stamp | **No** | Publisher uses the existing due; blackout only blocks *new* slot picks. |
| `futureOccupancy` + `nextSlot` in `ordinary-missing-reservation.mjs` | **Yes, only on move/recovery** | Hardcodes **30** days while Factory/Approve/`studioScheduleHorizonDays` may use settings up to **90**. A packed 30-day window makes schedule-miss / predue lead-rebook throw `ordinary_missing_reservation_no_slot` even if days 31–90 are open. |
| Initial-publish fence vs schedule-only | **Mostly fixed** | `scheduleMissBypassesInitialPublishFence(kind)` + fail-closed op map (`0.10.1115`). Predue clock path never consulted the fence. |
| Publisher `scheduled-hold` / skips | **Yes, if due arrives without a live send** | Pre-due `scheduled-hold` is correct. After due: missing caption/media, stage gates, retry cooldown, outage pause, or Graph park leave the stamp sitting — not occupancy. Rate-limit parks are exceptional (desk), not weekly occupancy. |
| Lead-window rebook | **Narrow tip risk** | Outside 10m lead, clock repair **syncs** (keeps due). Inside lead, rebook needs an open 30-day slot; silent `reservation_commit_unverified` previously hid capacity exhaustion. |

**Verdict:** Occupancy/horizon does **not** systematically strand healthy rows under normal ~few-posts/day/platform load. It **can** strand recovery/pre-due *moves* when the 30-day suggest window is full (asymmetry vs 90-day Factory horizon). Do **not** widen gap/blackout or auto-rebook more aggressively yet — measure first.

### Shipped in third prevention PR (`0.10.1117`)

1. **`mae-capacity-signal.mjs`** — on `mae_capacity_exhausted` from `bookNextSlot` / `nextSlot`: R2 receipt `studio/state/4038-mae-capacity/v1/<profile>_<platform>.json` + desk `mae_capacity_exhausted:<profile>:<platform>` (measure-only; no slot invent / no allowlist).
2. Audit documented above; **no** horizon expand / gap weaken until receipts prove real density.

---

### Shipped in fourth prevention PR (`0.10.1118`)

1. **Crossing → classification** — `predue-crossing-classify.mjs` on the predue lease after `runPreDueCrossingEvidence`: hold / TikTok handoff / clock mismatch / provider attempts / default calendar tip. Desk `predue_crossing:<rec>:<class>:<due>`.
2. **Zero streak evidence** — `past-due-zero-streak.mjs` records America/Chicago calendar days with Home Past Due = 0 into R2 `studio/state/4038-past-due-zero-streak/v1.json`. `acceptance_met` when **streak_days ≥ 7**.

### Shipped in fifth prevention PR (`0.10.1119`)

1. **Return `items` from `runPreDueReadiness`** — R2 already had them; the in-lease return did not, so `runPreDueClockRebook` always saw `readiness_required` and never armed clock sync / `predue_risk` before tip.

### Shipped in sixth prevention PR (`0.10.1120` true prevention)

1. **Every-minute predue lease** — `preDueTick` runs on each healthy `* * * * *` collector minute (was `%5===4` only → ~5 min lag).
2. **Multi clock-sync per minute** — up to **12** cheap `sync_clock` repairs + **1** MAE lead rebook per tick (today’s dual YouTube tip needed more than one).
3. **Soft-scratch scrub** — 2h rows with `attempt_history` / `historical_dispatch` and **no** remote IDs/errors/locks clear soft attempt+dispatch stamps **and sync clock in the same PATCH** (up to **8**/min) so publishers can still fire before tip.
4. **Soft-scratch tip MAE** — once due, the same class (`soft_scratch_tip`) is schedule-miss eligible: clear soft stamps + move to next MAE slot (batch on the miss cron). Proven Home tip set 2026-12-05: Miami **7265** IG Story + **7198** YT; NYC **7697** IG Story + **7702** YT (Home total 4 while Worker still on 0.10.1118).
5. **Desk blocked repairs once** — gated/CAS-failed clock/scrub repairs desk as `predue_risk:<rec>:clock_repair_blocked:<gate>:<due>`; R2 `desk-sent.json` prevents every-minute re-escalation.

### Proactive check cadence (live)

| Signal | Cadence | What it does |
|---|---|---|
| Pre-due structural scan + clock repair + `predue_risk` desk | **Every minute** (healthy collector) | 48h inventory; **2h** risks sync/rebook or desk |
| Pre-due **weed** (`predue-weed.mjs`, Worker `0.10.1155`) | **Every minute** (same lease, before clock) | Schedule-only: wrong FB → Video Ready + Ready to Publish (admits FBS3 at due); virgin YT1/YT2 → clear + Ready to Publish (admits yt0); gallery rebuild; TikTok typed Delivered; clear stale `graph_failed`; recover caption/media from bag only. Cap **6**/min. No provider pulse. |
| Pre-due **stamp hygiene** (`predue-hygiene.mjs`) | **Every minute** (same lease) | Failed+live evidence → Published; YouTube Publishing/Failed with `YouTube_Video_ID` → Published. Cap **4**/min. No provider pulse. |
| Crossing classify | **Every minute** (same lease) | Newly crossed dues → root class + desk |
| Home Past Due health / sustained desk | **Every 5 min** (`minute % 5 === 0` light cron) | Alarm if Past Due > 0 for > ~5 min |
| Past Due zero streak | Daily (with Home sample) | N=7 Chicago days at 0 |

Worst lag from “clock drift appears” → repair attempt: **~1 minute**.

---

## Remaining to close #4038

1. **Observation only:** wait until `HOME_PAST_DUE_ZERO_STREAK_4038` shows `acceptance_met:true` (7 Chicago calendar days at 0). Then close the issue.
2. If capacity receipts fire in production: align `futureOccupancy`/`nextSlot` horizon with `studioScheduleHorizonDays` (settings, ≤90).
3. Keep TikTok handoff light heal green; do not let emailed drafts re-enter Past Due.
4. Optional: filter `do_not_publish` / published ghosts from `futureOccupancy` if `occupied_count` proves density inflation.

---

## Out of scope

- New fingerprint allowlists as the default response.
- Fabricating publications / Do_Not_Publish cosmetics.
- Counting Manual Needed or Failed as Past Due wins.
