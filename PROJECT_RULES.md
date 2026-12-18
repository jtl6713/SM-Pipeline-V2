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
