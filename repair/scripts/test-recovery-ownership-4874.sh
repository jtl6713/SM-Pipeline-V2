#!/usr/bin/env bash
# Ephemeral PostgreSQL CI database only; never point this at live Supabase.
set -euo pipefail
: "${PGDATABASE:?isolated database required}"
[[ "$PGDATABASE" == recovery_contract && "$PGHOST" == 127.0.0.1 ]]
psql -X -q -v ON_ERROR_STOP=1 -f repair/sql/issue4874_recovery_ownership_contract.test.sql
log=$(mktemp)
first=""
trap 'if [[ -n "$first" ]]; then kill "$first" 2>/dev/null || true; fi; rm -f "$log"' EXIT
# The first transaction holds the actual owner-row lock during pg_sleep.
# Wait until that lock is held, then compete from a distinct DB connection.
PGAPPNAME=gate_first_4874 psql -X -q -v ON_ERROR_STOP=1 >"$log" 2>&1 <<'SQL' &
BEGIN;
SET ROLE service_role;
SELECT public.assert_4874(public.studio_recovery_gate_begin_4874('asset_ready_ideas','legacy',7,'00000000-0000-4000-8000-000000000011'),'first overlapping transaction acquired');
SELECT pg_sleep(8);
COMMIT;
SQL
first=$!
ready=0
for _ in {1..40}; do
  if [[ "$(psql -X -qAt -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_stat_activity WHERE application_name='gate_first_4874' AND wait_event='PgSleep'")" == 1 ]]; then ready=1; break; fi
  sleep 0.1
done
if [[ "$ready" != 1 ]]; then cat "$log"; exit 1; fi
PGAPPNAME=gate_second_4874 psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
-- Another agent obtains a lock without waiting for Ideas to finish.
BEGIN;
SET LOCAL statement_timeout='2s';
SET ROLE service_role;
SELECT public.assert_4874(public.studio_recovery_gate_begin_4874('stuck_production','legacy',1,'00000000-0000-4000-8000-000000000012'),'independent agent under lock contention');
ROLLBACK;
-- A rolled-back start cannot leave a phantom claim.
SET ROLE service_role;
SELECT public.assert_4874(public.studio_recovery_gate_begin_4874('stuck_production','legacy',1,'00000000-0000-4000-8000-000000000012'),'aborted invocation may start fresh');
SELECT public.assert_4874(public.studio_recovery_gate_finish_4874('stuck_production','legacy',1,'00000000-0000-4000-8000-000000000012','no_action',repeat('4',64)),'independent claim settled');
SELECT public.assert_4874(NOT public.studio_recovery_gate_begin_4874('asset_ready_ideas','legacy',7,'00000000-0000-4000-8000-000000000013'),'overlapping legacy acquire rejected after serialized commit');
SQL
wait "$first"
first=""
cat "$log"
psql -X -q -v ON_ERROR_STOP=1 <<'SQL'
SET ROLE studio_recovery_gate_admin_4874;
SELECT public.assert_4874(public.studio_recovery_gate_transfer_4874('asset_ready_ideas','legacy',7,'legacy_draining',repeat('5',64)),'fence after overlapping event');
SELECT public.assert_4874(NOT public.studio_recovery_gate_transfer_4874('asset_ready_ideas','legacy_draining',8,'paused',repeat('6',64)),'persistent claim holds fence even after caller exit');
RESET ROLE;
SET ROLE service_role;
SELECT public.assert_4874(NOT public.studio_recovery_gate_begin_4874('asset_ready_ideas','recovery',8,'00000000-0000-4000-8000-000000000014'),'no overlapping new owner');
SELECT public.assert_4874(public.studio_recovery_gate_finish_4874('asset_ready_ideas','legacy',7,'00000000-0000-4000-8000-000000000011','reconciled_no_execution',repeat('7',64)),'reconciliation settles exact old claim');
RESET ROLE;
SET ROLE studio_recovery_gate_admin_4874;
SELECT public.assert_4874(public.studio_recovery_gate_transfer_4874('asset_ready_ideas','legacy_draining',8,'paused',repeat('8',64)),'safe pause');
SELECT public.assert_4874(public.studio_recovery_gate_transfer_4874('asset_ready_ideas','paused',9,'recovery',repeat('9',64)),'safe activation');
RESET ROLE;
SELECT public.assert_4874((SELECT count(*)=0 FROM studio_recovery_4874.invocation WHERE finished_at IS NULL),'no unsettled fixture claims');
SELECT 'concurrent ownership, crash persistence, rollback and independent agents passed' AS result;
SQL

psql -X -q -v ON_ERROR_STOP=1 -f repair/sql/issue4874_recovery_operation_contract.test.sql
