#!/usr/bin/env bash
set -euo pipefail
# Disposable fixture only. Both target tables have equivalent row schema and PK;
# mirror the test profile FK on baseline to make write cost more comparable.
psql -X -v ON_ERROR_STOP=1 -c 'ALTER TABLE public.unrelated_outputs ADD FOREIGN KEY (content_profile_id) REFERENCES public.content_profiles(id)'
for table in unrelated_outputs platform_outputs; do
  cat > /tmp/home-bench.sql <<SQL
INSERT INTO public.${table}(content_profile_id,irrelevant) VALUES ('00000000-0000-4000-8000-000000000001',repeat('x',128));
SQL
  echo "fixture_benchmark=${table}"
  # WAL difference is fixture-wide, not extrapolated production/billed egress.
  before=$(psql -X -qAt -c 'SELECT pg_current_wal_lsn()')
  pgbench -n -c 16 -j 4 -t 100 -f /tmp/home-bench.sql -r
  psql -X -qAt -v ON_ERROR_STOP=1 -c "SELECT 'fixture_wal_bytes='||pg_wal_lsn_diff(pg_current_wal_lsn(),'${before}'::pg_lsn)"
done
psql -X -v ON_ERROR_STOP=1 -c "SELECT public.test_assert(NOT EXISTS(SELECT 1 FROM studio_home_revision_5098.quarantine),'16 concurrent clients did not quarantine');"
psql -X -v ON_ERROR_STOP=1 -c 'SELECT count(*) AS fixed_stripes, pg_total_relation_size('"'studio_home_revision_5098.stripes'"') AS fixture_metadata_bytes FROM studio_home_revision_5098.stripes;'
