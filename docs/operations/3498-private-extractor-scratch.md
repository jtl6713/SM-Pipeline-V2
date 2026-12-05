# #3498 private extractor working copies

New inline extraction has no public frame URL or catalog consumer. Its downloaded
source copy is distinct from the retained Drive original and is confined to a
new sibling directory, outside legacy TTL roots. A durable local SQLite receipt
reserves a unique token before file creation; successful synchronous extraction
releases it and attempts immediate removal. Failure copies are held for at
least 48 hours (configurable upward using FRAME_EXTRACTOR_FAILED_RETENTION_HOURS).
Hourly bounded housekeeping retries only explicitly released copies. Unknown,
unreleased/crashed active records and changed identities are retained. Durable
intent precedes unlink, absence is reconciled on retry, and provider/filesystem
failures back off. The receipt is retained after cleanup. GET /cleanup/report
includes counts, bytes, pending age and eligible tokens without performing
deletion. No original, public frame, or historical file is registered in this
ledger. This local ledger is not the shared Drive/R2 catalog lifecycle system.

Legacy age-based Frame Extractor and cloud sidecar frame/Remotion sweeps are
report-only in this change; historical public and renderer files are not
classified by age. Existing explicit legacy cleanup routes remain unchanged
pending consumer contract migration. The Remotion service's own stale sweep
still requires separate hardening. No historical purge or production deployment
is authorized by this code change alone.
