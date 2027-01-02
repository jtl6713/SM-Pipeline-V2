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

## Jan 2 protected continuation

Fresh dashboard observation at 02:51 UTC: Healthy/Large, CPU 11%, RAM 24%, disk 58%, 16/160 connections, 173.678/250 GB egress (up to one hour lag). Admission receipt expires at 03:12 UTC. Verify the existing native governor before acquiring its single protected slot; if denied, do not query any application data. The exact #6243 DDL, 100 ms lock timeout, 45 s statement timeout, pre/post catalog and plan-only gates are unchanged. The Supabase dashboard explicitly identifies the project-specific direct endpoint and the IPv4 session pooler aws-0-us-east-1.pooler.supabase.com:5432 with postgres.<project-ref> username; official provider timeout guidance allows session settings on either direct or port 5432 session pooler, never transaction mode. Permit only the exact configured canonical direct/session credentials and force TLS verify-full, including URIs configured with require or no sslmode; no credential reset, installation, secret export, transaction pooler, or paid add-on. Discover psql from PATH or exact vendor install paths. No connection/DDL if credentials/client are absent, dashboard stale, or governor denied.

Independent 21-job evidence remains a distinct fixed cohort: one indexed canonical projected read (max 21 rows/<64 KiB), classify replacement identity for each; verify stable retained old local SHA/MD5/size with owner/receipt/intent/spool stability (max 1 GiB/150 seconds) and exact old Drive metadata via corrected authenticated #6247 route. Only when old identity is verified and distinct replacement exists, one exact indexed output UUID/job pair reservation projection (max 21 rows/<64 KiB), current Drive metadata against reservation SHA/size and exact authenticated R2 Worker object metadata (no download). Max 42 Drive metadata GETs, one token exchange, 21 R2 metadata GETs, stop on provider/systemic pressure. Actual decoded and billed bytes distinct. Neither old verified copies nor current R2 metadata prove complete dependency/acquisition/CAS or Judy verification. Zero deletion/release/application mutations, no new loop or background task, unresolved identities remain protected.
