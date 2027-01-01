-- #6124: reviewed candidate only. Not an automatic migration or release authority.
-- Must execute via a verified direct PostgreSQL session in autocommit, on the
-- canonical production target, after explicit protected DDL admission.
-- Do not run via a transaction-wrapped migration or during pressure.
\set ON_ERROR_STOP on
\set AUTOCOMMIT on
SET lock_timeout = '100ms';
SET statement_timeout = '45s';
DO $preflight$
BEGIN
  IF to_regclass('public.platform_outputs') IS NULL OR NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute a
    WHERE a.attrelid='public.platform_outputs'::regclass
      AND a.attname='remotion_job_id' AND NOT a.attisdropped
  ) THEN RAISE EXCEPTION '6124 exact canonical job column unavailable'; END IF;
  -- Existing valid, invalid, differently named or partially built leading
  -- index is a reconciliation decision, never silently skipped/rebuilt/dropped.
  IF to_regclass('public.platform_outputs_remotion_job_id_6124_idx') IS NOT NULL OR EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=i.indkey[0]
    WHERE i.indrelid='public.platform_outputs'::regclass AND a.attname='remotion_job_id'
  ) THEN RAISE EXCEPTION '6124 existing job-leading index requires exact reconciliation'; END IF;
END
$preflight$;
-- Non-unique because multiple rows may refer to the same job. Ambiguity is
-- detected by bounded projected reads, not resolved by arbitrary winner.
CREATE INDEX CONCURRENTLY platform_outputs_remotion_job_id_6124_idx
  ON public.platform_outputs USING btree (remotion_job_id);
DO $postflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_index i
    JOIN pg_catalog.pg_class c ON c.oid=i.indexrelid
    JOIN pg_catalog.pg_am am ON am.oid=c.relam
    JOIN pg_catalog.pg_attribute a ON a.attrelid=i.indrelid AND a.attnum=i.indkey[0]
    WHERE i.indrelid='public.platform_outputs'::regclass
      AND c.oid='public.platform_outputs_remotion_job_id_6124_idx'::regclass
      AND a.attname='remotion_job_id' AND am.amname='btree'
      AND i.indisvalid AND i.indisready AND i.indislive AND NOT i.indisunique
      AND i.indnkeyatts=1 AND i.indnatts=1 AND i.indpred IS NULL AND i.indexprs IS NULL
  ) THEN RAISE EXCEPTION '6124 exact index not ready'; END IF;
END
$postflight$;
RESET statement_timeout;
RESET lock_timeout;
