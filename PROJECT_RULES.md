# SM Pipeline V2 Project Rules

## Chat continuity / transition safeguard

- Treat chat continuity as an operational safety concern.
- Before a long SM Pipeline V2 work session is at meaningful risk of filling or truncating, create a **transition ZIP** proactively; do not wait for the chat to fail.
- The transition ZIP must be self-contained enough for a new ChatGPT project chat to resume without re-learning the system.
- Include at minimum: current objective, exact completed checkpoint, active blockers, next actions in priority order, production/test record IDs, scenario IDs and module names involved, current GitHub branch/commit references, deployment/Worker state, safety leases/allowlists/budgets, evidence locations, and any files needed for the immediate next work.
- Do **not** place plaintext secrets/tokens/API keys in the transition ZIP. Reference the approved encrypted/managed credential source and connection method instead.
- Verify live state at the beginning of the new chat before making changes.

## Operating style

- Keep progress updates concise so the chat does not fill unnecessarily.
- Continue working autonomously when safe instead of stopping for routine approvals.
- Prefer exact, bounded, reversible changes over broad scenario activation or broad end-to-end reruns.
- When referring to Make, include scenario name plus module number/name.
- Preserve the exact source images/order and Google Drive media authority.

## Repair-test safety

- Production repairs require activation leases, operation/run budgets, exact allowlists, negative fixtures, deterministic cleanup, and an independent watchdog where scenario activation is involved.
- Public publishing is denied by default during repair tests unless explicitly authorized for that test.
- Never use a broad selector when an exact Platform Output / record address is available or can be added safely.

## Quality Agent signature catalog

- The Quality Agent must consult `docs/handoffs/Quality-Agent-Signatures.md` on every health/recovery scan.
- Treat signature IDs in that catalog as durable operational contracts: check them proactively, not only after a row reaches Failed.
- When a signature marks an automatic repair as safe, use the bounded repair described there and preserve authoritative media/order. If any safety precondition is missing, escalate rather than guessing.
- Current signature: `QA-TT-DUPLICATE-SLIDES` detects the TikTok native-photo 2× linked-slide duplication pattern first observed on Platform Output 997.

## Mandatory Supabase workload efficiency and availability (owner directive 2026-12-18)

Applies to every contributor, human or AI, scheduled ChatGPT task, Worker, Runner, UI, QA/recovery agent, migration, incident diagnostic, and new integration. Supabase remains the sole canonical transaction authority. Reliability is not achieved by repeatedly scanning history.

- **Exception-driven first:** use existing durable events, claims, queue/heartbeat receipts, or changed-state watermarks. Keep a single owner per recovery lane; share authoritative evidence rather than duplicate polls. An idle observer should perform no SQL if no new signal or unresolved claim needs verification. Never skip safety-critical admission or silently drop overdue work; maintain durable cursors, overlap/deduplication, and explicit stale-claim handling.
- **Bound every routine read:** filter in the database by exact primary key, verified indexed status/due-time/updated-time conditions or indexed receipt identity; project only required columns. No recurring unbounded historical/Published census, `SELECT *`, large offset pagination, unindexed JSON scans, N+1 per-row reads, or re-reading unchanged historical records merely to restate counts. A LIMIT alone does not guarantee low database cost. Use deterministic keyset progression and independently verify complete acceptance where necessary.
- **Default external observer budget:** at most two targeted reads per hourly invocation, at most 25 rows each; zero reads when existing evidence suffices. This is an observer budget, not a blanket reduction of the existing governed production throughput. Larger legitimate runtime batches need a documented per-invocation row/request/time budget, index-backed execution plan, and reviewed exception. Do not split a broad census into repeated capped queries to evade this rule. Historical census is not a default daily job; one-off diagnosis requires an explicit reason, safe bounded plan and owner approval before executing expensive production scans.
- **Protect availability:** share concurrency/load limits and existing governor; set query/connection timeouts; use bounded exponential backoff with jitter or circuit breaker on connection errors, throttling, timeouts or database pressure. Never fail open to a broader query, polling loop, connection storm or legacy store. Avoid competing protected operations; preserve truthful blocked states and provider/owner holds.
- **Measure:** record workload identity, query fingerprint/scope (not secrets or personal data), request count, rows returned, duration, errors/backoff and time window; distinguish rows returned, scanned, and query executions. Compare before/after workload and query-plan evidence for material database changes; do not run an expensive EXPLAIN ANALYZE on production merely to validate a proposal. Prefer existing metrics, safe plan-only inspection and isolated fixtures.
- **Required review evidence:** Every PR introducing/changing a database access path, recurring task, or retry policy must document its trigger/frequency, indexed selector and projected columns, maximum calls/rows/time, concurrency/backoff, cursor/idempotency, and test proving idle/no-change cost plus successful recovery under a genuine eligible case. Reviewers must reject unsupported budgets, broad scans, duplicated ownership, unsafe retries, or missing evidence. Document any owner-approved exception with reason, expiry/review date, and measured impact. Do not weaken existing safety or release gates.
- **Acceptance:** verify actual downstream outcomes, not dashboard counts. A bounded result or unavailable query cannot establish global zero; distinguish no eligible events observed from complete population proof. Prioritize low-impact queries on exact IDs for incident work, and use known receipts rather than repeatedly re-verifying completed cases.

Immediate applications: #4056 Autonomous Recovery Watch and Studio Production Incident Recovery must check existing logs/issues first, use bounded exact/indexed lookups only for new evidence, and stop repeated historical counts. Coordinate existing #2670 (Supabase availability) and #4874 (dedicated recovery Worker) owners; no new competing production scanner.

## Mandatory Supabase egress efficiency and cost control (owner directive 2026-12-18)

**Every database byte transferred has a cost and uses a shared organization quota.** This rule applies to all Workers, Runner services, UIs, agents, scheduled jobs, diagnostics, migrations, backups and integrations. The existing workload and canonical-authority rules remain mandatory; optimizing egress must not weaken authorization, transaction safety, completeness, provider holds or independent downstream acceptance.

- **Minimize bytes, not just query counts:** select only necessary scalar columns and explicitly required JSON properties; never return a wide row, full JSON/media manifest, wildcard relationship, unrelated profile, or unchanged historical payload merely for convenience. Use an exact ID/status/version/receipt projection before a heavy detail fetch. Fetch full creative/manifest data only for a genuinely admitted operation that requires it. Avoid embedding media binaries/base64 in database payloads; use the existing authoritative Drive and governed artifact storage, references and checksums.
- **No redundant transfers:** reuse verified immutable receipts or operation-local results when valid, deduplicate independent reads, share appropriate generation-pinned summaries, and use changed-state cursors or existing durable events. Never cache authorization, secrets, mutable approval or provider state across a safety boundary without explicit invalidation and reviewed authority guarantees. Use minimal mutation responses (e.g. return=minimal) unless an exact projected returning receipt is necessary; preserve read-after-write gates where required. Compress transfer when supported, but do not count compression as a substitute for eliminating redundant data.
- **Budget both calls and bytes:** every recurring request lane must document maximum requests, rows, projected fields, expected response bytes per call/invocation/day and cadence. For external observers, aim for zero egress when unchanged; default no more than two targeted indexed reads of <=25 rows each and a combined 512 KiB decoded response budget per invocation. Larger eligible operations require a reviewed lane-specific byte/call/time budget and reason; never truncate a safety-critical result or evade budgets via repeated pages. Estimate monthly egress across all runtimes and projects, compare with the actual organization quota and current remaining budget. Treat 70%, 85% and 95% of quota as planning, escalation and urgent containment thresholds; preserve essential safe production operations and surface blocked states rather than silently dropping data or disabling safeguards.
- **Prove attribution:** provider usage by project/service is the billing source of truth. Record privacy-safe per-lane request counts and response byte estimates (distinguish decoded payload size, Content-Length when available, and actual billed egress; unknown is not zero), projected columns, row count, latency and errors. Do not log credentials, query values, response bodies or personal data. Where provider logs lack bytes, report request ranking as frequency only, not an egress attribution. Track before/after per equivalent workload and daily/weekly usage slope; no repeated production scans to obtain metrics.
- **Release review:** changes to database paths, polling, writes, media transfer or recovery must include byte-budget impact, idle/no-change regression tests, positive eligible-case and authorization/receipt parity, and measurable before/after evidence or explicit pending production acceptance. Reviewers must reject unnecessary wide projections, duplicate polling/transfer and unbounded response budgets. Exceptions require owner-approved reason, measured impact, expiry and review date. Never disable the spend cap, change compute, expand a quota or incur new charges without explicit owner approval.

### Diagnostic log-scan efficiency (owner directive 2026-12-18)

- Supabase **Log Query** measures scanned log bytes separately from database/API egress. Read the provider Usage dashboard at the existing observation cadence; neither absence of refreshed data nor a quiet chart establishes zero usage or complete incident coverage. Track both billed egress and log-query allowance from project/service and completed comparable days; do not add a log query to measure either usage meter.
- Routine observers default to **zero log queries** when existing incident receipts, native charts, and available telemetry answer the question. A new material anomaly or unresolved decision-critical evidence gap may justify one bounded aggregation over only the new relevant interval (at most one hour for the hourly infrastructure observer; at most two grouped result rows), with exact relevant error/crash indicators and no raw log payload. Share the receipt, do not re-scan overlapping windows, do not retry/widen failures, and do not confuse a row limit with scanned bytes. Other exceptional investigations require explicit reviewed scope and budget. Preserve urgent diagnostics and accurately label unverified stability rather than guessing.
- Never use broad Studio Log Explorer, management API, CLI, or connector scans for routine census or byte attribution. No duplicate observer or additional polling; existing protected operational receipts take priority. Review per-query scanned data when available and accumulated allowance at ordinary hourly readings; plan remediation before the quota is exhausted.

Immediate priority #2670: attribute uncached egress by project/service and largest payload/call fingerprints; eliminate the highest verified unnecessary transfers first. Use existing #4874 ownership and #5073 workload protections. No duplicate observers or unsafe broad scans to calculate egress.
