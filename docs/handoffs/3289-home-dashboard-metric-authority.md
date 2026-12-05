# #3289 — Home metric authority mapping (checkpoint 2)

## Existing Home inventory
The current renderer is `apps/studio-web/assets/all-profiles-overview-1007.js`.
Its twelve-second poll reads `/api/profiles/overview`; explicit Refresh is a durable operation. Preserve its last-good snapshot, version ordering, polling, refresh messages, and Table View.

| Existing Home metric | Unit | Canonical definition / stored projection | New contract |
| --- | --- | --- | --- |
| Ideas not promoted | Idea | homeIdeaContribution.ideas_not_in_production; excludes status Promoted or promotion links | ideas.unpromoted |
| In Production | Output | homeOutputInProduction; excludes held, approved, failed, test and Factory-visible outputs | production.active |
| Factory awaiting approval | Output | homeAwaitingApprovalVisible with review-package-readiness.mjs | factory.awaiting_approval |
| Approved unpublished by platform | Output | homeApprovedUnpublished; ready_by_platform | publishing.approved_unpublished |
| Untouched dispatch queue | Output | isQueuedForPlatformDispatch; scheduled by platform | publishing.dispatch_queue |
| Approved future calendar | Output | indexed approved_future_at > observedAt | publishing.future_calendar |
| Approved past due calendar | Output | indexed approved_future_at > 0 and <= observedAt | publishing.past_due_calendar |
| Approved no date | Output | approved_missing_date contribution | publishing.no_date |
| Manual action | Output | homeOwnerManualActionReason | attention.manual |
| Failed | Output | homeIsUnpublishedFailure | attention.failed |
| Overdue diagnostic | Output | indexed overdue_due_at > 0 and <= observedAt | attention.overdue_evidence |
| Distinct legacy exceptions | Output | union of manual, failed, missing date, past due | attention.unique_legacy_flags |

Do not conflate untouched dispatch queue, approved unpublished inventory, future calendar and overdue diagnostic. The current UI "Total issue conditions" is a sum of overlapping flags; new distinct exception total is a different measure. The old Ideas+Production+Factory sum combines unlike units; retain it as an explicitly labeled legacy Table View number only.

## Critical authority findings
- `profile-summary-do.mjs` has record-level ledger contributions and stable IDs. The existing controller can fall back to historical listRecords if listProfileSummaryRecords does not return an array. The ledger does not establish Supabase provenance by itself. **Do not pass its rows into the new membership contract as source=supabase unless authoritative provenance has actually been established.** Prefer a new direct Supabase-only projection, or a separately reviewed provenance-fenced ledger rebuild.
- `listSupabaseOverviewPack` has useful paging safeguards but can return partial profile resolution and excludes nonfailed held rows. Its idea projection strips typed production-mode fields. It is insufficient as the entire V2 inventory without explicit completeness/projection work.
- `homeApprovedCalendarCounts`, indexed `homeApprovedUpcomingAt` and `homeApprovedExceptionKind` have different historical exclusion rules. Existing focused Supabase exception route applies the latter. The current Home past-due calendar must be reconciled against that route using exact record identities; do not assume equal counts or silently swap definitions.
- `production-mode-policy.mjs` distinguishes unknown legacy intent from Manual or Automatic. Unknown cannot be assigned a default during reporting. Dedicated flows are operationally visible without ordinary editor eligibility.

## V2 panel gaps
| Panel | Remaining source work |
| --- | --- |
| Ideas | Canonical typed production mode/source, created timestamps; explicit unclassified bucket if needed |
| Production | Exact lifecycle/lease/repair evidence and canonical parent mode; active vs failed separate; output vs content |
| Factory | Existing approval visibility plus separately proven quality/repair/block categories |
| Publishing | Owner hold, in-flight provider evidence and failed approval inventory; prove disjoint classification or use separate bars |
| Upcoming | Authoritative MAE reservations and opportunities by date/window/timezone/profile/platform/type; no UI-derived scheduling |
| Needs Attention | Exact distinct union and additional failure/repair/service categories with evidence |
| Analytics | Recorded attempts/events/publication timestamps, not dispatch dates |
| Agents / recovery / health | Durable cases, events and freshness; unknown if absent |

## Implemented
`home-dashboard-legacy-membership.mjs` provides exact shared aggregate/identity membership and paginated records for twelve legacy metric definitions, with explicit snapshot revision + pinned observation time, authorized profile scope, platform scope, unsupported-filter rejection, duplicate-ID rejection and fail-closed incomplete/unverified inputs. It is currently a pure module, not an authenticated route or production integration. It returns identity references; record hydration and authorization at query boundary remain necessary.

No publishing, scheduling, production or recovery actions are permitted in this reporting path. Keep Chart View activation behind verified complete data and count-to-list parity.
