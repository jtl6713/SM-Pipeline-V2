#!/usr/bin/env bash
set -euo pipefail
# Disposable fixture only. Fixed transaction counts: no latency-limit, no
# skipped/suppressed workload. 16 clients, 4 profile scopes, two source writes
# per transaction. 250 and 1000 offered transactions/s are synthetic points,
# not a measured production rate.
psql -X -v ON_ERROR_STOP=1 <<'SQL'
INSERT INTO public.content_profiles VALUES ('00000000-0000-4000-8000-000000000003','rec00000000000003'),('00000000-0000-4000-8000-000000000004','rec00000000000004');
CREATE TABLE public.unrelated_ideas (LIKE public.idea_candidates INCLUDING ALL);
ALTER TABLE public.unrelated_ideas ADD FOREIGN KEY (content_profile_id) REFERENCES public.content_profiles(id);
SQL
logdir=$(mktemp -d)
for rate in 250 1000; do
  for variant in baseline tracked; do
    case "$variant" in baseline) output=unrelated_outputs; idea=unrelated_ideas;; tracked) output=platform_outputs; idea=idea_candidates;; esac
    cat > "$logdir/bench.sql" <<SQL
\set profile random(1,4)
BEGIN;
INSERT INTO public.${output}(content_profile_id,irrelevant) VALUES (('00000000-0000-4000-8000-00000000000'||:profile::text)::uuid,repeat('x',2048));
INSERT INTO public.${idea}(content_profile_id,payload) VALUES (('00000000-0000-4000-8000-00000000000'||:profile::text)::uuid,jsonb_build_object('fixture',repeat('x',512)));
COMMIT;
SQL
    echo "paced_fixture=${variant} rate=${rate}"
    before=$(psql -X -qAt -c 'SELECT pg_current_wal_lsn()')
    # 4000 transactions per arm; no skips or retry.
    pgbench -n -c 16 -j 4 -t 250 --rate="$rate" -f "$logdir/bench.sql" -r -l --log-prefix="$logdir/${variant}-${rate}"
    psql -X -qAt -v ON_ERROR_STOP=1 -c "SELECT 'paced_fixture_wal_bytes='||pg_wal_lsn_diff(pg_current_wal_lsn(),'${before}'::pg_lsn)"
    python3 - "$logdir/${variant}-${rate}" <<'PY'
import glob, sys, math
values = sorted(int(line.split()[2]) for path in glob.glob(sys.argv[1]+".*") for line in open(path) if line.strip())
assert len(values) == 4000, len(values)
print("paced_fixture_p95_ms=%.3f" % (values[math.ceil(len(values)*.95)-1]/1000))
PY
  done
done
psql -X -v ON_ERROR_STOP=1 -c "SELECT public.test_assert(NOT EXISTS(SELECT 1 FROM studio_home_revision_5098.quarantine),'paced mixed load did not quarantine');"
