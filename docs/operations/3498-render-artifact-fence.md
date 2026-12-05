# Issue 3498: renderer release and filename fence

Managed runner requests opt into artifactLifecycle=1. The renderer generates
an opaque job ID and independent per-job physical MP4 filename; the logical
delivery filename is unchanged in the runner. Old callers continue to receive
their existing logical render filenames, but cleanup is fail-closed for them.
Old renderer versions are never called for cleanup by the updated runner.

All renderer age-based sweeps become report-only, including unowned temp
profiles. Explicit cleanup cannot delete files. New managed completed jobs may
record an immutable release receipt only with an explicitly configured shared
REMOTION_CLEANUP_TOKEN (no default) and exact job, filename, canonical final ID,
preview key, SHA-256, length and Drive size/MD5 readback. Receipt conflicts and
restart-unknown jobs remain protected. This is an intent/eligibility input, not
proof of all consumer releases. No autonomous renderer deletion is enabled yet.
The durable dependency fence, provider preview verification, shared consumer
lease checks and controlled deployment are required before deletion. No legacy
or historical files are removed. This intentionally favors retention rather
than jeopardizing a retry, review, or finished deliverable.

Deployment: the current Remotion push workflow automatically restarts the
renderer, without an admission drain. Do not merge this renderer-changing PR
until a safe cutover is established. Configure the same high-entropy cleanup
token in both service environments before enabling release receipts.
