# #3096 closure handoff — Home APPROVED · PAST DUE = 0

**Closed:** 2026-12-05 (America/Chicago)  
**Proof:** Owner Home screenshot — Chicago / LA / Miami / New York **APPROVED · PAST DUE = 0**, Worker **0.10.1114**, UI **0.6.1134**.  
**Follow-up (prevention only):** [#4038 — Keep Home APPROVED · PAST DUE at zero](https://github.com/jtl6713/SM-Pipeline-V2/issues/4038).

This handoff ends the **historical recovery** era of #3096. Do not reopen #3096 for ordinary tip-ups. New Past Due work belongs on the prevention issue.

---

## What “zero” means

- Home **Issues requiring attention → APPROVED · PAST DUE** is **0** for all four profiles and Total.
- That is the product acceptance gate Joseph cares about — not “every overdue SQL row in Supabase,” and not Pipeline Failed / Manual Needed.
- TikTok **emailed inbox drafts** belong in **Manual Needed**, not Past Due (typed `tiktok_draft_status` + V6 ledger dirty).

---

## How we got here (execution summary)

| Wave | What cleared | Mechanism |
|---|---|---|
| Chicago allowlist MAE batches | Chicago Past Due (incl. stale IG/FB scratch, Factory receipt keep for 10152) | Exact fingerprint MAE + Worker heals; PRs through ~0.10.1110 |
| TikTok handoff | LA/Miami/NYC 6305 / 7245 / 7731 | Stamp emailed inbox + light-cron Home dirty — **#4033** / Worker **0.10.1111** |
| LA/Miami schedule-only MAE | 6686, 6777, 5988, tipped 6325 | Allowlist MAE + fence bypass — **#4035** / **0.10.1113**; op-prefix fix **#4036** / **0.10.1114** |
| NYC / historical | Remaining tip-ups (e.g. 6777 via historical MAE receipt) | Existing NYC ambiguous + historical MAE paths |

Supabase is SoR. Drive remains DAM. No fabricated Factory receipts. No Do_Not_Publish flips for count cosmetics.

### Final allowlisted LA/Miami dispositions (SoR at closure)

| Output | Profile / type | Disposition |
|---|---|---|
| 6325 | LA Instagram Story | MAE → `2026-12-05T20:03:00Z` (scrubbed AP1-IGS Publishing scratch) |
| 5988 | Miami Facebook Story | MAE → `2026-12-06T00:33:00Z` |
| 6686 | LA Instagram Reel | MAE → `2026-12-28T11:31:00Z` |
| 6777 | LA YouTube Short | Historical MAE → `2027-01-28T13:30:00Z` |

---

## Root-cause classes that kept regenerating Past Due

These are the **prevention** targets — not more allowlists.

1. **Calendar tip without a live send**  
   Approved + Automated + due slot in the past, still unpublished → Home counts Past Due. Occupancy / fence / handoff skips leave rows sitting on the due minute.

2. **Initial-publish fence vs schedule-only MAE**  
   Fence correctly blocks provider replay; it incorrectly blocked **schedule-only** reschedule until allowlist fence-bypass (#4035/#4036). Prevention: fence must distinguish “no provider send” MAE from publish dispatch.

3. **Wrong MAE operation identity**  
   `la_miami_past_due_allowlist` fell through to `gallery-unreserved:` op IDs (#4036). Silent tryBook failures. Prevention: every allowlist kind needs explicit op prefix / kind / clearHold wiring + a contract test.

4. **TikTok inbox drafts counted as Past Due**  
   Emailed handoff without typed draft status + V6 dirty left Approved calendar stamps overdue. Prevention: handoff stamp + ledger dirty is mandatory on the light cron, not heavy-only.

5. **Stale / in-flight provider scratch**  
   IG Story `Publishing` + container with no `published_at` (6325). Scrub+MAE is recovery; prevention is poll completion, failure→park, and never leave Home counting a half-finished Graph story as a healthy due slot.

6. **Ledger / snapshot lag**  
   Force-refresh vs V6 `approved_future_at` can disagree briefly after direct Supabase writes. Prevention: every schedule mutation that moves `scheduled_post_date` must dirty Home.

7. **Allowlist recovery does not scale**  
   Exact fingerprints cleared zero. They do not stop tomorrow’s tip. Prevention issue owns systemic pre-due readiness, publish-window capacity, and fail-closed alerts — not another fingerprint spreadsheet.

---

## What must NOT happen next

- Reopening #3096 for “a few more tipped.”
- New fingerprint allowlists as the default response to Past Due &gt; 0.
- Counting Manual Needed TikToks or Failed publishes as Past Due wins/losses.
- Fabricating `published_at`, clearing remotes without nonpublication proof, or Do_Not_Publish to hide counts.
- Claiming deploy success without Home force-refresh evidence (Worker version in footer).

---

## Handoff to the prevention issue

**Mission:** Past Due stays **0** except true infrastructure / provider exceptions (outage, Graph/YouTube hard fail with park+alert).  

**First work:**

1. Classify every Past Due tip in the last 14 days into the root-cause classes above (or new classes).  
2. Instrument: pre-due T−N detection → repair/rebook **before** Home tip; alert if tip occurs.  
3. Publish-window / occupancy: measure whether ordinary MAE horizon + spacing + fence leave Automated rows unable to send or move before due.  
4. Contract tests: every schedule-miss allowlist kind has op prefix + fence policy + cron preference mocks.  
5. Product rule: unexplained Past Due &gt; 0 for &gt; one light-cron cycle is a P0 desk incident, not a weekly cleanup chore.

**Coordinate with:** #3159 (capacity/outage), #3466 (TikTok MAE inbox), Quality Agent / Becky autonomous heals — without duplicating historical recovery scope.

---

## Evidence pointers

- PRs: #4033 (TikTok handoff), #4035 (LA/Miami MAE + 6325), #4036 (op-prefix / fence bypass)  
- Workers: `0.10.1111` → `0.10.1113` → `0.10.1114`  
- Home proof: owner screenshot 2026-12-05 ~13:57 CT, Past Due column all zeros, Worker 0.10.1114  

---

## Close statement

#3096 accepted when Home Approved · Past Due reached **0** with durable SoR schedule moves and Worker **0.10.1114** live. Remaining work is **prevention of recurrence**, tracked on the successor issue.
