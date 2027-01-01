# #6124 legacy exact mapping prerequisite (reviewed source, not activation)

The first 25 legacy managed local job owners returned no claim rows. The Jan 1
catalog receipt found no leading remotion_job_id index on platform_outputs,
and no leading job_id index on the R5 reservation table. The 255 missing-spool
snapshot is not a fresh backlog census. Never repeat the former claim scope or
use an unindexed job-only lookup. The 21 canonical-job-changed protected cases
verified by #6241 are distinct; do not feed them to this scope.

Proposed non-unique full B-tree index on public.platform_outputs(remotion_job_id).
A duplicate owner is allowed to exist and is protected, not arbitrarily selected.
No writer, publisher, service, RLS, permission, trigger or recurring lane changes.
The SQL is purposely in repair/sql, not an auto-applied migration. The existing
PR workflow runs only isolated PostgreSQL/fixture checks; it cannot touch a
production database. The Python mapping module is an injected-read prototype,
not connected to the production scheduler. No candidate is release-authorized.

Activation prerequisites (all pending independently verified production evidence):

1. Verify canonical project identity vkwvscgisqsbuwagdvtb through the existing
   protected authority, current maintenance/governor admission, no other
   protected work, no database/quota pressure, and exact schema/index catalog.
   Reuse confirmed existing valid leading index if appropriate, rather than
   creating a second index. A conflicting/invalid index is an explicit blocker.
2. Verify a protected direct PostgreSQL session with autocommit support. A
   transaction-wrapped Supabase migration will not safely execute CREATE INDEX
   CONCURRENTLY. Do not convert this to a blocking CREATE INDEX or bypass
   authorization. The build performs internal table passes and creates index
   storage; this is one-time maintenance work, not a low-cost routine lookup.
   Confirm headroom and reviewed execution budget using existing metrics first.
3. Apply the exact reviewed SQL once with lock_timeout 100ms and
   statement_timeout 45s. Stop on failure/pressure. Concurrent build may
   leave an invalid index; reconcile exact catalog and existing operation before
   any further action. No blind retry or automatic drop. No app-data export.
4. Independently verify ready/valid/live exact non-unique B-tree index in catalog
   and plan-only EXPLAIN for the bounded projected selector (never ANALYZE on
   production). Do not execute even a bounded legacy read until both verified.
5. Existing protected local lane selects a new exact, immutable, missing-spool
   owner cohort by durable cursor; max 12 jobs. No historical directory census.
   Recheck current immutable owner/intent/receipt state and governor before
   each phase. Without exact signal or index/capacity proof, zero app DB calls.
   Phase 1: one indexed GET, remotion_job_id IN exact 12 IDs, eight scalar/JSON
   key fields (id, airtable_record_id, remotion_job_id, final_file_url,
   final_file_storage_status, studio_preview_url, drive_id, preview_key).
   At most 25 rows and <64KiB decoded; 25 rows is incomplete/saturated, protect
   entire batch without widening or pagination. Duplicate current owners,
   missing rows and inconsistent artifact identity stay protected.
   Phase 2: only exact identified UUID/job pairs; one projected primary-key
   reservation lookup <=12 rows/<64KiB (request cap 25). Missing or conflicting
   reservation stays protected. Report counts, hashed job and reason only;
   private returned canonical/provider identities must stay on host.
   Stop on pressure, transport errors or invalid shapes; no automatic retry,
   no fallback scan, no cursor advancement without durable classification.
6. Even a complete mapping does not authorize release or enqueue. Require
   fresh local final SHA, Drive SHA/MD5/size, retained canonical final and R2
   preview identity, current acquisition/dependency/CAS proof, exact receipt
   reconciliation, and independent Judy proof through the existing native
   authority. An old superseded job requires its own separately reviewed proof.

Budget: 0 application reads idle/unchanged/admission denied; maximum two
indexed GETs, each <=25 rows and <64KiB decoded, <128KiB per invocation
(unknown on failed result), no provider content transfer by this prototype.
No scheduled recurring queries or production writes. At most 22 finite
12-job batches for the old 255 snapshot if no new changes and all classified,
not an authorization to loop; stop each phase for pressure or ambiguity.
No monthly recurring egress increase planned; actual billed usage unknown.
SQL fixture runs only against synthetic PostgreSQL, exercises duplicate/missing
identities and confirms plan use. Production DDL/admission/readback pending.
