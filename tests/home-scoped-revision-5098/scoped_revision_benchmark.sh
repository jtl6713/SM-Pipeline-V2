#!/usr/bin/env bash
set -euo pipefail
# Disposable fixture only. Both targets have equivalent row schema, FK, PK.
psql -X -v ON_ERROR_STOP=1 -c 'ALTER TABLE public.unrelated_outputs ADD FOREIGN KEY (content_profile_id) REFERENCES public.content_profiles(id)'
logdir=$(mktemp -d)
# Three paired rounds; 16 client single-row transactions, slightly wider data,
# alternating order to reduce cold-cache/order bias. No production inference.
for round in 1 2 3; do
  order=(unrelated_outputs platform_outputs)
  if (( round % 2 == 0 )); then order=(platform_outputs unrelated_outputs); fi
  for table in "${order[@]}"; do
    cat > "$logdir/bench.sql" <<SQL
INSERT INTO public.${table}(content_profile_id,irrelevant) VALUES ('00000000-0000-4000-8000-000000000001',repeat('x',2048));
SQL
    echo "fixture_benchmark=${table} round=${round}"
    before=$(psql -X -qAt -c 'SELECT pg_current_wal_lsn()')
    pgbench -n -c 16 -j 4 -t 300 -f "$logdir/bench.sql" -r -l --log-prefix="$logdir/${table}-${round}"
    psql -X -qAt -v ON_ERROR_STOP=1 -c "SELECT 'fixture_wal_bytes='||pg_wal_lsn_diff(pg_current_wal_lsn(),'${before}'::pg_lsn)"
    python3 - "$logdir/${table}-${round}" <<'PY'
import glob, sys, math
values = sorted(int(line.split()[2]) for path in glob.glob(sys.argv[1]+".*") for line in open(path) if line.strip())
assert len(values) == 4800, len(values)
print("fixture_p95_ms=%.3f" % (values[math.ceil(len(values)*.95)-1]/1000))
PY
  done
done
psql -X -v ON_ERROR_STOP=1 -c "SELECT public.test_assert(NOT EXISTS(SELECT 1 FROM studio_home_revision_5098.quarantine),'16 concurrent clients did not quarantine');"
psql -X -v ON_ERROR_STOP=1 -c "SELECT count(*) AS fixed_revision_cells, pg_total_relation_size('studio_home_revision_5098.stripes') AS fixture_metadata_bytes FROM studio_home_revision_5098.stripes;"
