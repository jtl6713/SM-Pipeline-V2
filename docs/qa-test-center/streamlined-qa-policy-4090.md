# #4090 streamlined QA policy

Owner direction Dec 7: repeated images are not blockers. Preserve ordered source identity, authorization, functional media and publishing safety. Ingestion retry idempotency remains mandatory, not photo uniqueness.

Eight catalog cases are advisory, accurately recorded in history but not mandatory for release. Shared policy across HTTP, core and governance; no arbitrary severity bypass, all Critical and unlisted cases remain required, no empty required set can pass. Existing immutable history remains readable; new runs use revised catalog. No Factory approval, publishing, production or repair changes.

- QA-INS-001: Read-only analytics coverage; unrelated to production admission or publishing correctness.
- QA-INS-002: Read-only analytics filters.
- QA-MUSIC-001: Library search/preview convenience; actual music rights and render audio remain required.
- QA-PIPE-002: Read-only filter/sort presentation; canonical pipeline and Factory identity/count integrity remain required.
- QA-REG-001: Historical regression reporting; canonical evidence, immutable history and actual release failures remain required.
- QA-RUN-003: Manual Fail recording overlaps retained critical QA-GATE-001 and ledger CI.
- QA-RUN-004: Manual Blocked recording overlaps retained critical gate, evidence and history checks.
- QA-GATE-002: Blocked-test visibility; actual blocked required cases remain enforced.
