-- ISOLATED FIXTURE PROTOTYPE ONLY. Never apply to production or include
-- in the migration runner. No production writer integration or backfill.
CREATE SCHEMA efficiency_6091_prototype;
REVOKE ALL ON SCHEMA efficiency_6091_prototype FROM PUBLIC, anon, authenticated;
CREATE TABLE efficiency_6091_prototype.source_identity (
    provider text NOT NULL CHECK (provider = 'google_drive'),
    file_id text NOT NULL CHECK (length(file_id) BETWEEN 20 AND 200),
    provider_revision text NOT NULL,
    sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}
    state text NOT NULL DEFAULT 'protected' CHECK (state IN ('protected','fenced','retired')),
    fence_epoch bigint NOT NULL DEFAULT 0 CHECK (fence_epoch >= 0),
    fence_id text,
    survivor_file_id text,
    survivor_revision text,
    PRIMARY KEY (provider,file_id),
    CHECK (state <> 'fenced' OR (fence_id IS NOT NULL AND fence_epoch > 0 AND survivor_file_id IS NOT NULL AND survivor_revision IS NOT NULL))
);
CREATE TABLE efficiency_6091_prototype.consumer_reference (
    provider text NOT NULL,
    file_id text NOT NULL,
    scope text NOT NULL CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    consumer_id text NOT NULL,
    consumer_revision text NOT NULL,
    PRIMARY KEY (provider,file_id,scope,consumer_id,consumer_revision),
    FOREIGN KEY (provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
CREATE TABLE efficiency_6091_prototype.scope_coverage (
    scope text PRIMARY KEY CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    generation bigint NOT NULL CHECK (generation > 0),
    fence_epoch bigint NOT NULL CHECK (fence_epoch > 0),
    complete boolean NOT NULL DEFAULT false,
    writer_coverage_verified boolean NOT NULL DEFAULT false
);
ALTER TABLE efficiency_6091_prototype.source_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.consumer_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.scope_coverage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA efficiency_6091_prototype FROM PUBLIC, anon, authenticated;
-- Compact index-backed shape: for an exact source in an already-held fence,
-- return nine scalar scope counts with explicit coverage. The prototype
-- itself cannot prove writer fencing or coverage; absent rows never clear.
CREATE FUNCTION efficiency_6091_prototype.read_exact_reference_counts(
    p_file_id text,p_fence_epoch bigint,p_fence_id text
) RETURNS TABLE(scope text,reference_count bigint,coverage_complete boolean,generation bigint)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT expected.scope,
      (SELECT count(*) FROM efficiency_6091_prototype.consumer_reference r
       WHERE r.provider='google_drive' AND r.file_id=p_file_id AND r.scope=expected.scope),
      COALESCE(c.complete AND c.writer_coverage_verified AND c.fence_epoch=p_fence_epoch,false),
      c.generation
    FROM (VALUES ('media_assets'),('studio_media_transfer_queue'),('production_requests'),('content_items'),('platform_outputs'),('idea_candidates'),('carousel_slides'),('intake'),('external_inflight')) expected(scope)
    LEFT JOIN efficiency_6091_prototype.scope_coverage c ON c.scope=expected.scope
    WHERE EXISTS (SELECT 1 FROM efficiency_6091_prototype.source_identity i
      WHERE i.provider='google_drive' AND i.file_id=p_file_id AND i.state='fenced'
        AND i.fence_epoch=p_fence_epoch AND i.fence_id=p_fence_id);
$$;
REVOKE ALL ON FUNCTION efficiency_6091_prototype.read_exact_reference_counts(text,bigint,text) FROM PUBLIC, anon, authenticated;
-- No grants, no trigger, no activation, no provider deletion. Production
-- migration MUST come after all writer paths and fence/backfill are reviewed.

-- Transactional contract for fixture testing. Real canonical writer transactions
-- have not yet been wired into this private ledger. No production grants.
CREATE INDEX source_identity_fenced_survivor_idx
 ON efficiency_6091_prototype.source_identity(provider,survivor_file_id)
 WHERE state='fenced';
CREATE TABLE efficiency_6091_prototype.approved_candidate (
 provider text NOT NULL CHECK (provider='google_drive'),
 file_id text NOT NULL,
 survivor_file_id text NOT NULL CHECK (survivor_file_id<>file_id),
 manifest_digest text NOT NULL CHECK (manifest_digest ~ '^[0-9a-f]{64} (
 provider text NOT NULL,
 file_id text NOT NULL,
 fence_epoch bigint NOT NULL,
 fence_id text NOT NULL,
 receipt_digest text NOT NULL CHECK (receipt_digest ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK (outcome IN ('completed','ambiguous')),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,file_id,fence_epoch),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.retirement_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.retirement_receipt FROM PUBLIC,anon,authenticated;

CREATE FUNCTION efficiency_6091_prototype.guard_reference_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s text;
BEGIN
 IF TG_OP='UPDATE' THEN
   RAISE EXCEPTION 'reference revision replacement must use explicit release/acquire transaction';
 END IF;
 SELECT state INTO s FROM efficiency_6091_prototype.source_identity
 WHERE provider=NEW.provider AND file_id=NEW.file_id FOR UPDATE;
 IF s IS DISTINCT FROM 'protected' THEN
   RAISE EXCEPTION 'source acquisition fenced or unknown';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_reference_acquisition BEFORE INSERT OR UPDATE
 ON efficiency_6091_prototype.consumer_reference FOR EACH ROW
 EXECUTE FUNCTION efficiency_6091_prototype.guard_reference_acquisition();

-- Same transaction as a canonical writer's consumer mutation, never a
-- separate eventual-consistency event. No automatic expiry or wildcard release.
CREATE FUNCTION efficiency_6091_prototype.register_reference(
 p_file_id text,p_scope text,p_consumer_id text,p_consumer_revision text
) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 VALUES('google_drive',p_file_id,p_scope,p_consumer_id,p_consumer_revision)
 ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION efficiency_6091_prototype.claim_retirement(
 p_file_id text,p_provider_revision text,p_survivor_id text,p_survivor_revision text,
 p_fence_epoch bigint,p_fence_id text,p_manifest_digest text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE;
 survivor efficiency_6091_prototype.source_identity%ROWTYPE;
 c efficiency_6091_prototype.approved_candidate%ROWTYPE;
 coverage_count integer;
BEGIN
 IF p_file_id IS NULL OR p_survivor_id IS NULL OR p_file_id=p_survivor_id
   OR p_provider_revision IS NULL OR p_survivor_revision IS NULL OR p_fence_epoch IS NULL OR p_fence_epoch<=0
   OR p_manifest_digest IS NULL OR p_manifest_digest !~ '^[0-9a-f]{64} RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 SELECT * INTO c FROM efficiency_6091_prototype.approved_candidate WHERE provider='google_drive' AND file_id=p_file_id FOR SHARE;
 IF c.approved IS DISTINCT FROM true OR c.manifest_digest IS DISTINCT FROM p_manifest_digest OR c.survivor_file_id IS DISTINCT FROM p_survivor_id
   OR src.disposable_verified IS DISTINCT FROM true OR src.sha256 IS DISTINCT FROM c.sha256 OR survivor.sha256 IS DISTINCT FROM c.sha256
   OR src.size_bytes IS DISTINCT FROM c.size_bytes OR survivor.size_bytes IS DISTINCT FROM c.size_bytes THEN RETURN false; END IF;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;
),
    size_bytes bigint CHECK (size_bytes > 0),
    disposable_verified boolean NOT NULL DEFAULT false,
    state text NOT NULL DEFAULT 'protected' CHECK (state IN ('protected','fenced','retired')),
    fence_epoch bigint NOT NULL DEFAULT 0 CHECK (fence_epoch >= 0),
    fence_id text,
    survivor_file_id text,
    survivor_revision text,
    PRIMARY KEY (provider,file_id),
    CHECK (state <> 'fenced' OR (fence_id IS NOT NULL AND fence_epoch > 0 AND survivor_file_id IS NOT NULL AND survivor_revision IS NOT NULL))
);
CREATE TABLE efficiency_6091_prototype.consumer_reference (
    provider text NOT NULL,
    file_id text NOT NULL,
    scope text NOT NULL CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    consumer_id text NOT NULL,
    consumer_revision text NOT NULL,
    PRIMARY KEY (provider,file_id,scope,consumer_id,consumer_revision),
    FOREIGN KEY (provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
CREATE TABLE efficiency_6091_prototype.scope_coverage (
    scope text PRIMARY KEY CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    generation bigint NOT NULL CHECK (generation > 0),
    fence_epoch bigint NOT NULL CHECK (fence_epoch > 0),
    complete boolean NOT NULL DEFAULT false,
    writer_coverage_verified boolean NOT NULL DEFAULT false
);
ALTER TABLE efficiency_6091_prototype.source_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.consumer_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.scope_coverage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA efficiency_6091_prototype FROM PUBLIC, anon, authenticated;
-- Compact index-backed shape: for an exact source in an already-held fence,
-- return nine scalar scope counts with explicit coverage. The prototype
-- itself cannot prove writer fencing or coverage; absent rows never clear.
CREATE FUNCTION efficiency_6091_prototype.read_exact_reference_counts(
    p_file_id text,p_fence_epoch bigint,p_fence_id text
) RETURNS TABLE(scope text,reference_count bigint,coverage_complete boolean,generation bigint)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT expected.scope,
      (SELECT count(*) FROM efficiency_6091_prototype.consumer_reference r
       WHERE r.provider='google_drive' AND r.file_id=p_file_id AND r.scope=expected.scope),
      COALESCE(c.complete AND c.writer_coverage_verified AND c.fence_epoch=p_fence_epoch,false),
      c.generation
    FROM (VALUES ('media_assets'),('studio_media_transfer_queue'),('production_requests'),('content_items'),('platform_outputs'),('idea_candidates'),('carousel_slides'),('intake'),('external_inflight')) expected(scope)
    LEFT JOIN efficiency_6091_prototype.scope_coverage c ON c.scope=expected.scope
    WHERE EXISTS (SELECT 1 FROM efficiency_6091_prototype.source_identity i
      WHERE i.provider='google_drive' AND i.file_id=p_file_id AND i.state='fenced'
        AND i.fence_epoch=p_fence_epoch AND i.fence_id=p_fence_id);
$$;
REVOKE ALL ON FUNCTION efficiency_6091_prototype.read_exact_reference_counts(text,bigint,text) FROM PUBLIC, anon, authenticated;
-- No grants, no trigger, no activation, no provider deletion. Production
-- migration MUST come after all writer paths and fence/backfill are reviewed.

-- Transactional contract for fixture testing. Real canonical writer transactions
-- have not yet been wired into this private ledger. No production grants.
CREATE INDEX source_identity_fenced_survivor_idx
 ON efficiency_6091_prototype.source_identity(provider,survivor_file_id)
 WHERE state='fenced';
CREATE TABLE efficiency_6091_prototype.retirement_receipt (
 provider text NOT NULL,
 file_id text NOT NULL,
 fence_epoch bigint NOT NULL,
 fence_id text NOT NULL,
 receipt_digest text NOT NULL CHECK (receipt_digest ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK (outcome IN ('completed','ambiguous')),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,file_id,fence_epoch),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.retirement_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.retirement_receipt FROM PUBLIC,anon,authenticated;

CREATE FUNCTION efficiency_6091_prototype.guard_reference_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s text;
BEGIN
 IF TG_OP='UPDATE' THEN
   RAISE EXCEPTION 'reference revision replacement must use explicit release/acquire transaction';
 END IF;
 SELECT state INTO s FROM efficiency_6091_prototype.source_identity
 WHERE provider=NEW.provider AND file_id=NEW.file_id FOR UPDATE;
 IF s IS DISTINCT FROM 'protected' THEN
   RAISE EXCEPTION 'source acquisition fenced or unknown';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_reference_acquisition BEFORE INSERT OR UPDATE
 ON efficiency_6091_prototype.consumer_reference FOR EACH ROW
 EXECUTE FUNCTION efficiency_6091_prototype.guard_reference_acquisition();

-- Same transaction as a canonical writer's consumer mutation, never a
-- separate eventual-consistency event. No automatic expiry or wildcard release.
CREATE FUNCTION efficiency_6091_prototype.register_reference(
 p_file_id text,p_scope text,p_consumer_id text,p_consumer_revision text
) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 VALUES('google_drive',p_file_id,p_scope,p_consumer_id,p_consumer_revision)
 ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION efficiency_6091_prototype.claim_retirement(
 p_file_id text,p_provider_revision text,p_survivor_id text,p_survivor_revision text,
 p_fence_epoch bigint,p_fence_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE;
 survivor efficiency_6091_prototype.source_identity%ROWTYPE;
 coverage_count integer;
BEGIN
 IF p_file_id IS NULL OR p_survivor_id IS NULL OR p_file_id=p_survivor_id
   OR p_provider_revision IS NULL OR p_survivor_revision IS NULL OR p_fence_epoch IS NULL OR p_fence_epoch<=0
   OR p_fence_id IS NULL OR length(p_fence_id)<20 THEN RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;
),
 sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64} (
 provider text NOT NULL,
 file_id text NOT NULL,
 fence_epoch bigint NOT NULL,
 fence_id text NOT NULL,
 receipt_digest text NOT NULL CHECK (receipt_digest ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK (outcome IN ('completed','ambiguous')),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,file_id,fence_epoch),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.retirement_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.retirement_receipt FROM PUBLIC,anon,authenticated;

CREATE FUNCTION efficiency_6091_prototype.guard_reference_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s text;
BEGIN
 IF TG_OP='UPDATE' THEN
   RAISE EXCEPTION 'reference revision replacement must use explicit release/acquire transaction';
 END IF;
 SELECT state INTO s FROM efficiency_6091_prototype.source_identity
 WHERE provider=NEW.provider AND file_id=NEW.file_id FOR UPDATE;
 IF s IS DISTINCT FROM 'protected' THEN
   RAISE EXCEPTION 'source acquisition fenced or unknown';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_reference_acquisition BEFORE INSERT OR UPDATE
 ON efficiency_6091_prototype.consumer_reference FOR EACH ROW
 EXECUTE FUNCTION efficiency_6091_prototype.guard_reference_acquisition();

-- Same transaction as a canonical writer's consumer mutation, never a
-- separate eventual-consistency event. No automatic expiry or wildcard release.
CREATE FUNCTION efficiency_6091_prototype.register_reference(
 p_file_id text,p_scope text,p_consumer_id text,p_consumer_revision text
) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 VALUES('google_drive',p_file_id,p_scope,p_consumer_id,p_consumer_revision)
 ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION efficiency_6091_prototype.claim_retirement(
 p_file_id text,p_provider_revision text,p_survivor_id text,p_survivor_revision text,
 p_fence_epoch bigint,p_fence_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE;
 survivor efficiency_6091_prototype.source_identity%ROWTYPE;
 coverage_count integer;
BEGIN
 IF p_file_id IS NULL OR p_survivor_id IS NULL OR p_file_id=p_survivor_id
   OR p_provider_revision IS NULL OR p_survivor_revision IS NULL OR p_fence_epoch IS NULL OR p_fence_epoch<=0
   OR p_fence_id IS NULL OR length(p_fence_id)<20 THEN RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;
),
    size_bytes bigint CHECK (size_bytes > 0),
    disposable_verified boolean NOT NULL DEFAULT false,
    state text NOT NULL DEFAULT 'protected' CHECK (state IN ('protected','fenced','retired')),
    fence_epoch bigint NOT NULL DEFAULT 0 CHECK (fence_epoch >= 0),
    fence_id text,
    survivor_file_id text,
    survivor_revision text,
    PRIMARY KEY (provider,file_id),
    CHECK (state <> 'fenced' OR (fence_id IS NOT NULL AND fence_epoch > 0 AND survivor_file_id IS NOT NULL AND survivor_revision IS NOT NULL))
);
CREATE TABLE efficiency_6091_prototype.consumer_reference (
    provider text NOT NULL,
    file_id text NOT NULL,
    scope text NOT NULL CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    consumer_id text NOT NULL,
    consumer_revision text NOT NULL,
    PRIMARY KEY (provider,file_id,scope,consumer_id,consumer_revision),
    FOREIGN KEY (provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
CREATE TABLE efficiency_6091_prototype.scope_coverage (
    scope text PRIMARY KEY CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    generation bigint NOT NULL CHECK (generation > 0),
    fence_epoch bigint NOT NULL CHECK (fence_epoch > 0),
    complete boolean NOT NULL DEFAULT false,
    writer_coverage_verified boolean NOT NULL DEFAULT false
);
ALTER TABLE efficiency_6091_prototype.source_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.consumer_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.scope_coverage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA efficiency_6091_prototype FROM PUBLIC, anon, authenticated;
-- Compact index-backed shape: for an exact source in an already-held fence,
-- return nine scalar scope counts with explicit coverage. The prototype
-- itself cannot prove writer fencing or coverage; absent rows never clear.
CREATE FUNCTION efficiency_6091_prototype.read_exact_reference_counts(
    p_file_id text,p_fence_epoch bigint,p_fence_id text
) RETURNS TABLE(scope text,reference_count bigint,coverage_complete boolean,generation bigint)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT expected.scope,
      (SELECT count(*) FROM efficiency_6091_prototype.consumer_reference r
       WHERE r.provider='google_drive' AND r.file_id=p_file_id AND r.scope=expected.scope),
      COALESCE(c.complete AND c.writer_coverage_verified AND c.fence_epoch=p_fence_epoch,false),
      c.generation
    FROM (VALUES ('media_assets'),('studio_media_transfer_queue'),('production_requests'),('content_items'),('platform_outputs'),('idea_candidates'),('carousel_slides'),('intake'),('external_inflight')) expected(scope)
    LEFT JOIN efficiency_6091_prototype.scope_coverage c ON c.scope=expected.scope
    WHERE EXISTS (SELECT 1 FROM efficiency_6091_prototype.source_identity i
      WHERE i.provider='google_drive' AND i.file_id=p_file_id AND i.state='fenced'
        AND i.fence_epoch=p_fence_epoch AND i.fence_id=p_fence_id);
$$;
REVOKE ALL ON FUNCTION efficiency_6091_prototype.read_exact_reference_counts(text,bigint,text) FROM PUBLIC, anon, authenticated;
-- No grants, no trigger, no activation, no provider deletion. Production
-- migration MUST come after all writer paths and fence/backfill are reviewed.

-- Transactional contract for fixture testing. Real canonical writer transactions
-- have not yet been wired into this private ledger. No production grants.
CREATE INDEX source_identity_fenced_survivor_idx
 ON efficiency_6091_prototype.source_identity(provider,survivor_file_id)
 WHERE state='fenced';
CREATE TABLE efficiency_6091_prototype.retirement_receipt (
 provider text NOT NULL,
 file_id text NOT NULL,
 fence_epoch bigint NOT NULL,
 fence_id text NOT NULL,
 receipt_digest text NOT NULL CHECK (receipt_digest ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK (outcome IN ('completed','ambiguous')),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,file_id,fence_epoch),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.retirement_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.retirement_receipt FROM PUBLIC,anon,authenticated;

CREATE FUNCTION efficiency_6091_prototype.guard_reference_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s text;
BEGIN
 IF TG_OP='UPDATE' THEN
   RAISE EXCEPTION 'reference revision replacement must use explicit release/acquire transaction';
 END IF;
 SELECT state INTO s FROM efficiency_6091_prototype.source_identity
 WHERE provider=NEW.provider AND file_id=NEW.file_id FOR UPDATE;
 IF s IS DISTINCT FROM 'protected' THEN
   RAISE EXCEPTION 'source acquisition fenced or unknown';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_reference_acquisition BEFORE INSERT OR UPDATE
 ON efficiency_6091_prototype.consumer_reference FOR EACH ROW
 EXECUTE FUNCTION efficiency_6091_prototype.guard_reference_acquisition();

-- Same transaction as a canonical writer's consumer mutation, never a
-- separate eventual-consistency event. No automatic expiry or wildcard release.
CREATE FUNCTION efficiency_6091_prototype.register_reference(
 p_file_id text,p_scope text,p_consumer_id text,p_consumer_revision text
) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 VALUES('google_drive',p_file_id,p_scope,p_consumer_id,p_consumer_revision)
 ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION efficiency_6091_prototype.claim_retirement(
 p_file_id text,p_provider_revision text,p_survivor_id text,p_survivor_revision text,
 p_fence_epoch bigint,p_fence_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE;
 survivor efficiency_6091_prototype.source_identity%ROWTYPE;
 coverage_count integer;
BEGIN
 IF p_file_id IS NULL OR p_survivor_id IS NULL OR p_file_id=p_survivor_id
   OR p_provider_revision IS NULL OR p_survivor_revision IS NULL OR p_fence_epoch IS NULL OR p_fence_epoch<=0
   OR p_fence_id IS NULL OR length(p_fence_id)<20 THEN RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;
),
 size_bytes bigint NOT NULL CHECK (size_bytes>0),
 approved boolean NOT NULL DEFAULT false,
 PRIMARY KEY(provider,file_id),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id),
 FOREIGN KEY(provider,survivor_file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.approved_candidate ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.approved_candidate FROM PUBLIC,anon,authenticated;
CREATE TABLE efficiency_6091_prototype.retirement_receipt (
 provider text NOT NULL,
 file_id text NOT NULL,
 fence_epoch bigint NOT NULL,
 fence_id text NOT NULL,
 receipt_digest text NOT NULL CHECK (receipt_digest ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK (outcome IN ('completed','ambiguous')),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,file_id,fence_epoch),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.retirement_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.retirement_receipt FROM PUBLIC,anon,authenticated;

CREATE FUNCTION efficiency_6091_prototype.guard_reference_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s text;
BEGIN
 IF TG_OP='UPDATE' THEN
   RAISE EXCEPTION 'reference revision replacement must use explicit release/acquire transaction';
 END IF;
 SELECT state INTO s FROM efficiency_6091_prototype.source_identity
 WHERE provider=NEW.provider AND file_id=NEW.file_id FOR UPDATE;
 IF s IS DISTINCT FROM 'protected' THEN
   RAISE EXCEPTION 'source acquisition fenced or unknown';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_reference_acquisition BEFORE INSERT OR UPDATE
 ON efficiency_6091_prototype.consumer_reference FOR EACH ROW
 EXECUTE FUNCTION efficiency_6091_prototype.guard_reference_acquisition();

-- Same transaction as a canonical writer's consumer mutation, never a
-- separate eventual-consistency event. No automatic expiry or wildcard release.
CREATE FUNCTION efficiency_6091_prototype.register_reference(
 p_file_id text,p_scope text,p_consumer_id text,p_consumer_revision text
) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 VALUES('google_drive',p_file_id,p_scope,p_consumer_id,p_consumer_revision)
 ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION efficiency_6091_prototype.claim_retirement(
 p_file_id text,p_provider_revision text,p_survivor_id text,p_survivor_revision text,
 p_fence_epoch bigint,p_fence_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE;
 survivor efficiency_6091_prototype.source_identity%ROWTYPE;
 coverage_count integer;
BEGIN
 IF p_file_id IS NULL OR p_survivor_id IS NULL OR p_file_id=p_survivor_id
   OR p_provider_revision IS NULL OR p_survivor_revision IS NULL OR p_fence_epoch IS NULL OR p_fence_epoch<=0
   OR p_fence_id IS NULL OR length(p_fence_id)<20 THEN RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;
),
    size_bytes bigint CHECK (size_bytes > 0),
    disposable_verified boolean NOT NULL DEFAULT false,
    state text NOT NULL DEFAULT 'protected' CHECK (state IN ('protected','fenced','retired')),
    fence_epoch bigint NOT NULL DEFAULT 0 CHECK (fence_epoch >= 0),
    fence_id text,
    survivor_file_id text,
    survivor_revision text,
    PRIMARY KEY (provider,file_id),
    CHECK (state <> 'fenced' OR (fence_id IS NOT NULL AND fence_epoch > 0 AND survivor_file_id IS NOT NULL AND survivor_revision IS NOT NULL))
);
CREATE TABLE efficiency_6091_prototype.consumer_reference (
    provider text NOT NULL,
    file_id text NOT NULL,
    scope text NOT NULL CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    consumer_id text NOT NULL,
    consumer_revision text NOT NULL,
    PRIMARY KEY (provider,file_id,scope,consumer_id,consumer_revision),
    FOREIGN KEY (provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
CREATE TABLE efficiency_6091_prototype.scope_coverage (
    scope text PRIMARY KEY CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    generation bigint NOT NULL CHECK (generation > 0),
    fence_epoch bigint NOT NULL CHECK (fence_epoch > 0),
    complete boolean NOT NULL DEFAULT false,
    writer_coverage_verified boolean NOT NULL DEFAULT false
);
ALTER TABLE efficiency_6091_prototype.source_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.consumer_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.scope_coverage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA efficiency_6091_prototype FROM PUBLIC, anon, authenticated;
-- Compact index-backed shape: for an exact source in an already-held fence,
-- return nine scalar scope counts with explicit coverage. The prototype
-- itself cannot prove writer fencing or coverage; absent rows never clear.
CREATE FUNCTION efficiency_6091_prototype.read_exact_reference_counts(
    p_file_id text,p_fence_epoch bigint,p_fence_id text
) RETURNS TABLE(scope text,reference_count bigint,coverage_complete boolean,generation bigint)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT expected.scope,
      (SELECT count(*) FROM efficiency_6091_prototype.consumer_reference r
       WHERE r.provider='google_drive' AND r.file_id=p_file_id AND r.scope=expected.scope),
      COALESCE(c.complete AND c.writer_coverage_verified AND c.fence_epoch=p_fence_epoch,false),
      c.generation
    FROM (VALUES ('media_assets'),('studio_media_transfer_queue'),('production_requests'),('content_items'),('platform_outputs'),('idea_candidates'),('carousel_slides'),('intake'),('external_inflight')) expected(scope)
    LEFT JOIN efficiency_6091_prototype.scope_coverage c ON c.scope=expected.scope
    WHERE EXISTS (SELECT 1 FROM efficiency_6091_prototype.source_identity i
      WHERE i.provider='google_drive' AND i.file_id=p_file_id AND i.state='fenced'
        AND i.fence_epoch=p_fence_epoch AND i.fence_id=p_fence_id);
$$;
REVOKE ALL ON FUNCTION efficiency_6091_prototype.read_exact_reference_counts(text,bigint,text) FROM PUBLIC, anon, authenticated;
-- No grants, no trigger, no activation, no provider deletion. Production
-- migration MUST come after all writer paths and fence/backfill are reviewed.

-- Transactional contract for fixture testing. Real canonical writer transactions
-- have not yet been wired into this private ledger. No production grants.
CREATE INDEX source_identity_fenced_survivor_idx
 ON efficiency_6091_prototype.source_identity(provider,survivor_file_id)
 WHERE state='fenced';
CREATE TABLE efficiency_6091_prototype.retirement_receipt (
 provider text NOT NULL,
 file_id text NOT NULL,
 fence_epoch bigint NOT NULL,
 fence_id text NOT NULL,
 receipt_digest text NOT NULL CHECK (receipt_digest ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK (outcome IN ('completed','ambiguous')),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,file_id,fence_epoch),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.retirement_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.retirement_receipt FROM PUBLIC,anon,authenticated;

CREATE FUNCTION efficiency_6091_prototype.guard_reference_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s text;
BEGIN
 IF TG_OP='UPDATE' THEN
   RAISE EXCEPTION 'reference revision replacement must use explicit release/acquire transaction';
 END IF;
 SELECT state INTO s FROM efficiency_6091_prototype.source_identity
 WHERE provider=NEW.provider AND file_id=NEW.file_id FOR UPDATE;
 IF s IS DISTINCT FROM 'protected' THEN
   RAISE EXCEPTION 'source acquisition fenced or unknown';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_reference_acquisition BEFORE INSERT OR UPDATE
 ON efficiency_6091_prototype.consumer_reference FOR EACH ROW
 EXECUTE FUNCTION efficiency_6091_prototype.guard_reference_acquisition();

-- Same transaction as a canonical writer's consumer mutation, never a
-- separate eventual-consistency event. No automatic expiry or wildcard release.
CREATE FUNCTION efficiency_6091_prototype.register_reference(
 p_file_id text,p_scope text,p_consumer_id text,p_consumer_revision text
) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 VALUES('google_drive',p_file_id,p_scope,p_consumer_id,p_consumer_revision)
 ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION efficiency_6091_prototype.claim_retirement(
 p_file_id text,p_provider_revision text,p_survivor_id text,p_survivor_revision text,
 p_fence_epoch bigint,p_fence_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE;
 survivor efficiency_6091_prototype.source_identity%ROWTYPE;
 coverage_count integer;
BEGIN
 IF p_file_id IS NULL OR p_survivor_id IS NULL OR p_file_id=p_survivor_id
   OR p_provider_revision IS NULL OR p_survivor_revision IS NULL OR p_fence_epoch IS NULL OR p_fence_epoch<=0
   OR p_fence_id IS NULL OR length(p_fence_id)<20 THEN RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;

   OR p_fence_id IS NULL OR length(p_fence_id)<20 THEN RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;
),
    size_bytes bigint CHECK (size_bytes > 0),
    disposable_verified boolean NOT NULL DEFAULT false,
    state text NOT NULL DEFAULT 'protected' CHECK (state IN ('protected','fenced','retired')),
    fence_epoch bigint NOT NULL DEFAULT 0 CHECK (fence_epoch >= 0),
    fence_id text,
    survivor_file_id text,
    survivor_revision text,
    PRIMARY KEY (provider,file_id),
    CHECK (state <> 'fenced' OR (fence_id IS NOT NULL AND fence_epoch > 0 AND survivor_file_id IS NOT NULL AND survivor_revision IS NOT NULL))
);
CREATE TABLE efficiency_6091_prototype.consumer_reference (
    provider text NOT NULL,
    file_id text NOT NULL,
    scope text NOT NULL CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    consumer_id text NOT NULL,
    consumer_revision text NOT NULL,
    PRIMARY KEY (provider,file_id,scope,consumer_id,consumer_revision),
    FOREIGN KEY (provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
CREATE TABLE efficiency_6091_prototype.scope_coverage (
    scope text PRIMARY KEY CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    generation bigint NOT NULL CHECK (generation > 0),
    fence_epoch bigint NOT NULL CHECK (fence_epoch > 0),
    complete boolean NOT NULL DEFAULT false,
    writer_coverage_verified boolean NOT NULL DEFAULT false
);
ALTER TABLE efficiency_6091_prototype.source_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.consumer_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.scope_coverage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA efficiency_6091_prototype FROM PUBLIC, anon, authenticated;
-- Compact index-backed shape: for an exact source in an already-held fence,
-- return nine scalar scope counts with explicit coverage. The prototype
-- itself cannot prove writer fencing or coverage; absent rows never clear.
CREATE FUNCTION efficiency_6091_prototype.read_exact_reference_counts(
    p_file_id text,p_fence_epoch bigint,p_fence_id text
) RETURNS TABLE(scope text,reference_count bigint,coverage_complete boolean,generation bigint)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT expected.scope,
      (SELECT count(*) FROM efficiency_6091_prototype.consumer_reference r
       WHERE r.provider='google_drive' AND r.file_id=p_file_id AND r.scope=expected.scope),
      COALESCE(c.complete AND c.writer_coverage_verified AND c.fence_epoch=p_fence_epoch,false),
      c.generation
    FROM (VALUES ('media_assets'),('studio_media_transfer_queue'),('production_requests'),('content_items'),('platform_outputs'),('idea_candidates'),('carousel_slides'),('intake'),('external_inflight')) expected(scope)
    LEFT JOIN efficiency_6091_prototype.scope_coverage c ON c.scope=expected.scope
    WHERE EXISTS (SELECT 1 FROM efficiency_6091_prototype.source_identity i
      WHERE i.provider='google_drive' AND i.file_id=p_file_id AND i.state='fenced'
        AND i.fence_epoch=p_fence_epoch AND i.fence_id=p_fence_id);
$$;
REVOKE ALL ON FUNCTION efficiency_6091_prototype.read_exact_reference_counts(text,bigint,text) FROM PUBLIC, anon, authenticated;
-- No grants, no trigger, no activation, no provider deletion. Production
-- migration MUST come after all writer paths and fence/backfill are reviewed.

-- Transactional contract for fixture testing. Real canonical writer transactions
-- have not yet been wired into this private ledger. No production grants.
CREATE INDEX source_identity_fenced_survivor_idx
 ON efficiency_6091_prototype.source_identity(provider,survivor_file_id)
 WHERE state='fenced';
CREATE TABLE efficiency_6091_prototype.retirement_receipt (
 provider text NOT NULL,
 file_id text NOT NULL,
 fence_epoch bigint NOT NULL,
 fence_id text NOT NULL,
 receipt_digest text NOT NULL CHECK (receipt_digest ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK (outcome IN ('completed','ambiguous')),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,file_id,fence_epoch),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.retirement_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.retirement_receipt FROM PUBLIC,anon,authenticated;

CREATE FUNCTION efficiency_6091_prototype.guard_reference_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s text;
BEGIN
 IF TG_OP='UPDATE' THEN
   RAISE EXCEPTION 'reference revision replacement must use explicit release/acquire transaction';
 END IF;
 SELECT state INTO s FROM efficiency_6091_prototype.source_identity
 WHERE provider=NEW.provider AND file_id=NEW.file_id FOR UPDATE;
 IF s IS DISTINCT FROM 'protected' THEN
   RAISE EXCEPTION 'source acquisition fenced or unknown';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_reference_acquisition BEFORE INSERT OR UPDATE
 ON efficiency_6091_prototype.consumer_reference FOR EACH ROW
 EXECUTE FUNCTION efficiency_6091_prototype.guard_reference_acquisition();

-- Same transaction as a canonical writer's consumer mutation, never a
-- separate eventual-consistency event. No automatic expiry or wildcard release.
CREATE FUNCTION efficiency_6091_prototype.register_reference(
 p_file_id text,p_scope text,p_consumer_id text,p_consumer_revision text
) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 VALUES('google_drive',p_file_id,p_scope,p_consumer_id,p_consumer_revision)
 ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION efficiency_6091_prototype.claim_retirement(
 p_file_id text,p_provider_revision text,p_survivor_id text,p_survivor_revision text,
 p_fence_epoch bigint,p_fence_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE;
 survivor efficiency_6091_prototype.source_identity%ROWTYPE;
 coverage_count integer;
BEGIN
 IF p_file_id IS NULL OR p_survivor_id IS NULL OR p_file_id=p_survivor_id
   OR p_provider_revision IS NULL OR p_survivor_revision IS NULL OR p_fence_epoch IS NULL OR p_fence_epoch<=0
   OR p_fence_id IS NULL OR length(p_fence_id)<20 THEN RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;
),
 sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64} (
 provider text NOT NULL,
 file_id text NOT NULL,
 fence_epoch bigint NOT NULL,
 fence_id text NOT NULL,
 receipt_digest text NOT NULL CHECK (receipt_digest ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK (outcome IN ('completed','ambiguous')),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,file_id,fence_epoch),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.retirement_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.retirement_receipt FROM PUBLIC,anon,authenticated;

CREATE FUNCTION efficiency_6091_prototype.guard_reference_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s text;
BEGIN
 IF TG_OP='UPDATE' THEN
   RAISE EXCEPTION 'reference revision replacement must use explicit release/acquire transaction';
 END IF;
 SELECT state INTO s FROM efficiency_6091_prototype.source_identity
 WHERE provider=NEW.provider AND file_id=NEW.file_id FOR UPDATE;
 IF s IS DISTINCT FROM 'protected' THEN
   RAISE EXCEPTION 'source acquisition fenced or unknown';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_reference_acquisition BEFORE INSERT OR UPDATE
 ON efficiency_6091_prototype.consumer_reference FOR EACH ROW
 EXECUTE FUNCTION efficiency_6091_prototype.guard_reference_acquisition();

-- Same transaction as a canonical writer's consumer mutation, never a
-- separate eventual-consistency event. No automatic expiry or wildcard release.
CREATE FUNCTION efficiency_6091_prototype.register_reference(
 p_file_id text,p_scope text,p_consumer_id text,p_consumer_revision text
) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 VALUES('google_drive',p_file_id,p_scope,p_consumer_id,p_consumer_revision)
 ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION efficiency_6091_prototype.claim_retirement(
 p_file_id text,p_provider_revision text,p_survivor_id text,p_survivor_revision text,
 p_fence_epoch bigint,p_fence_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE;
 survivor efficiency_6091_prototype.source_identity%ROWTYPE;
 coverage_count integer;
BEGIN
 IF p_file_id IS NULL OR p_survivor_id IS NULL OR p_file_id=p_survivor_id
   OR p_provider_revision IS NULL OR p_survivor_revision IS NULL OR p_fence_epoch IS NULL OR p_fence_epoch<=0
   OR p_fence_id IS NULL OR length(p_fence_id)<20 THEN RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;
),
    size_bytes bigint CHECK (size_bytes > 0),
    disposable_verified boolean NOT NULL DEFAULT false,
    state text NOT NULL DEFAULT 'protected' CHECK (state IN ('protected','fenced','retired')),
    fence_epoch bigint NOT NULL DEFAULT 0 CHECK (fence_epoch >= 0),
    fence_id text,
    survivor_file_id text,
    survivor_revision text,
    PRIMARY KEY (provider,file_id),
    CHECK (state <> 'fenced' OR (fence_id IS NOT NULL AND fence_epoch > 0 AND survivor_file_id IS NOT NULL AND survivor_revision IS NOT NULL))
);
CREATE TABLE efficiency_6091_prototype.consumer_reference (
    provider text NOT NULL,
    file_id text NOT NULL,
    scope text NOT NULL CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    consumer_id text NOT NULL,
    consumer_revision text NOT NULL,
    PRIMARY KEY (provider,file_id,scope,consumer_id,consumer_revision),
    FOREIGN KEY (provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
CREATE TABLE efficiency_6091_prototype.scope_coverage (
    scope text PRIMARY KEY CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    generation bigint NOT NULL CHECK (generation > 0),
    fence_epoch bigint NOT NULL CHECK (fence_epoch > 0),
    complete boolean NOT NULL DEFAULT false,
    writer_coverage_verified boolean NOT NULL DEFAULT false
);
ALTER TABLE efficiency_6091_prototype.source_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.consumer_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.scope_coverage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA efficiency_6091_prototype FROM PUBLIC, anon, authenticated;
-- Compact index-backed shape: for an exact source in an already-held fence,
-- return nine scalar scope counts with explicit coverage. The prototype
-- itself cannot prove writer fencing or coverage; absent rows never clear.
CREATE FUNCTION efficiency_6091_prototype.read_exact_reference_counts(
    p_file_id text,p_fence_epoch bigint,p_fence_id text
) RETURNS TABLE(scope text,reference_count bigint,coverage_complete boolean,generation bigint)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT expected.scope,
      (SELECT count(*) FROM efficiency_6091_prototype.consumer_reference r
       WHERE r.provider='google_drive' AND r.file_id=p_file_id AND r.scope=expected.scope),
      COALESCE(c.complete AND c.writer_coverage_verified AND c.fence_epoch=p_fence_epoch,false),
      c.generation
    FROM (VALUES ('media_assets'),('studio_media_transfer_queue'),('production_requests'),('content_items'),('platform_outputs'),('idea_candidates'),('carousel_slides'),('intake'),('external_inflight')) expected(scope)
    LEFT JOIN efficiency_6091_prototype.scope_coverage c ON c.scope=expected.scope
    WHERE EXISTS (SELECT 1 FROM efficiency_6091_prototype.source_identity i
      WHERE i.provider='google_drive' AND i.file_id=p_file_id AND i.state='fenced'
        AND i.fence_epoch=p_fence_epoch AND i.fence_id=p_fence_id);
$$;
REVOKE ALL ON FUNCTION efficiency_6091_prototype.read_exact_reference_counts(text,bigint,text) FROM PUBLIC, anon, authenticated;
-- No grants, no trigger, no activation, no provider deletion. Production
-- migration MUST come after all writer paths and fence/backfill are reviewed.

-- Transactional contract for fixture testing. Real canonical writer transactions
-- have not yet been wired into this private ledger. No production grants.
CREATE INDEX source_identity_fenced_survivor_idx
 ON efficiency_6091_prototype.source_identity(provider,survivor_file_id)
 WHERE state='fenced';
CREATE TABLE efficiency_6091_prototype.retirement_receipt (
 provider text NOT NULL,
 file_id text NOT NULL,
 fence_epoch bigint NOT NULL,
 fence_id text NOT NULL,
 receipt_digest text NOT NULL CHECK (receipt_digest ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK (outcome IN ('completed','ambiguous')),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,file_id,fence_epoch),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.retirement_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.retirement_receipt FROM PUBLIC,anon,authenticated;

CREATE FUNCTION efficiency_6091_prototype.guard_reference_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s text;
BEGIN
 IF TG_OP='UPDATE' THEN
   RAISE EXCEPTION 'reference revision replacement must use explicit release/acquire transaction';
 END IF;
 SELECT state INTO s FROM efficiency_6091_prototype.source_identity
 WHERE provider=NEW.provider AND file_id=NEW.file_id FOR UPDATE;
 IF s IS DISTINCT FROM 'protected' THEN
   RAISE EXCEPTION 'source acquisition fenced or unknown';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_reference_acquisition BEFORE INSERT OR UPDATE
 ON efficiency_6091_prototype.consumer_reference FOR EACH ROW
 EXECUTE FUNCTION efficiency_6091_prototype.guard_reference_acquisition();

-- Same transaction as a canonical writer's consumer mutation, never a
-- separate eventual-consistency event. No automatic expiry or wildcard release.
CREATE FUNCTION efficiency_6091_prototype.register_reference(
 p_file_id text,p_scope text,p_consumer_id text,p_consumer_revision text
) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 VALUES('google_drive',p_file_id,p_scope,p_consumer_id,p_consumer_revision)
 ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION efficiency_6091_prototype.claim_retirement(
 p_file_id text,p_provider_revision text,p_survivor_id text,p_survivor_revision text,
 p_fence_epoch bigint,p_fence_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE;
 survivor efficiency_6091_prototype.source_identity%ROWTYPE;
 coverage_count integer;
BEGIN
 IF p_file_id IS NULL OR p_survivor_id IS NULL OR p_file_id=p_survivor_id
   OR p_provider_revision IS NULL OR p_survivor_revision IS NULL OR p_fence_epoch IS NULL OR p_fence_epoch<=0
   OR p_fence_id IS NULL OR length(p_fence_id)<20 THEN RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;
),
 size_bytes bigint NOT NULL CHECK (size_bytes>0),
 approved boolean NOT NULL DEFAULT false,
 PRIMARY KEY(provider,file_id),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id),
 FOREIGN KEY(provider,survivor_file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.approved_candidate ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.approved_candidate FROM PUBLIC,anon,authenticated;
CREATE TABLE efficiency_6091_prototype.retirement_receipt (
 provider text NOT NULL,
 file_id text NOT NULL,
 fence_epoch bigint NOT NULL,
 fence_id text NOT NULL,
 receipt_digest text NOT NULL CHECK (receipt_digest ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK (outcome IN ('completed','ambiguous')),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,file_id,fence_epoch),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.retirement_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.retirement_receipt FROM PUBLIC,anon,authenticated;

CREATE FUNCTION efficiency_6091_prototype.guard_reference_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s text;
BEGIN
 IF TG_OP='UPDATE' THEN
   RAISE EXCEPTION 'reference revision replacement must use explicit release/acquire transaction';
 END IF;
 SELECT state INTO s FROM efficiency_6091_prototype.source_identity
 WHERE provider=NEW.provider AND file_id=NEW.file_id FOR UPDATE;
 IF s IS DISTINCT FROM 'protected' THEN
   RAISE EXCEPTION 'source acquisition fenced or unknown';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_reference_acquisition BEFORE INSERT OR UPDATE
 ON efficiency_6091_prototype.consumer_reference FOR EACH ROW
 EXECUTE FUNCTION efficiency_6091_prototype.guard_reference_acquisition();

-- Same transaction as a canonical writer's consumer mutation, never a
-- separate eventual-consistency event. No automatic expiry or wildcard release.
CREATE FUNCTION efficiency_6091_prototype.register_reference(
 p_file_id text,p_scope text,p_consumer_id text,p_consumer_revision text
) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 VALUES('google_drive',p_file_id,p_scope,p_consumer_id,p_consumer_revision)
 ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION efficiency_6091_prototype.claim_retirement(
 p_file_id text,p_provider_revision text,p_survivor_id text,p_survivor_revision text,
 p_fence_epoch bigint,p_fence_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE;
 survivor efficiency_6091_prototype.source_identity%ROWTYPE;
 coverage_count integer;
BEGIN
 IF p_file_id IS NULL OR p_survivor_id IS NULL OR p_file_id=p_survivor_id
   OR p_provider_revision IS NULL OR p_survivor_revision IS NULL OR p_fence_epoch IS NULL OR p_fence_epoch<=0
   OR p_fence_id IS NULL OR length(p_fence_id)<20 THEN RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;
),
    size_bytes bigint CHECK (size_bytes > 0),
    disposable_verified boolean NOT NULL DEFAULT false,
    state text NOT NULL DEFAULT 'protected' CHECK (state IN ('protected','fenced','retired')),
    fence_epoch bigint NOT NULL DEFAULT 0 CHECK (fence_epoch >= 0),
    fence_id text,
    survivor_file_id text,
    survivor_revision text,
    PRIMARY KEY (provider,file_id),
    CHECK (state <> 'fenced' OR (fence_id IS NOT NULL AND fence_epoch > 0 AND survivor_file_id IS NOT NULL AND survivor_revision IS NOT NULL))
);
CREATE TABLE efficiency_6091_prototype.consumer_reference (
    provider text NOT NULL,
    file_id text NOT NULL,
    scope text NOT NULL CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    consumer_id text NOT NULL,
    consumer_revision text NOT NULL,
    PRIMARY KEY (provider,file_id,scope,consumer_id,consumer_revision),
    FOREIGN KEY (provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
CREATE TABLE efficiency_6091_prototype.scope_coverage (
    scope text PRIMARY KEY CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','idea_candidates','carousel_slides','intake','external_inflight')),
    generation bigint NOT NULL CHECK (generation > 0),
    fence_epoch bigint NOT NULL CHECK (fence_epoch > 0),
    complete boolean NOT NULL DEFAULT false,
    writer_coverage_verified boolean NOT NULL DEFAULT false
);
ALTER TABLE efficiency_6091_prototype.source_identity ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.consumer_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE efficiency_6091_prototype.scope_coverage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA efficiency_6091_prototype FROM PUBLIC, anon, authenticated;
-- Compact index-backed shape: for an exact source in an already-held fence,
-- return nine scalar scope counts with explicit coverage. The prototype
-- itself cannot prove writer fencing or coverage; absent rows never clear.
CREATE FUNCTION efficiency_6091_prototype.read_exact_reference_counts(
    p_file_id text,p_fence_epoch bigint,p_fence_id text
) RETURNS TABLE(scope text,reference_count bigint,coverage_complete boolean,generation bigint)
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT expected.scope,
      (SELECT count(*) FROM efficiency_6091_prototype.consumer_reference r
       WHERE r.provider='google_drive' AND r.file_id=p_file_id AND r.scope=expected.scope),
      COALESCE(c.complete AND c.writer_coverage_verified AND c.fence_epoch=p_fence_epoch,false),
      c.generation
    FROM (VALUES ('media_assets'),('studio_media_transfer_queue'),('production_requests'),('content_items'),('platform_outputs'),('idea_candidates'),('carousel_slides'),('intake'),('external_inflight')) expected(scope)
    LEFT JOIN efficiency_6091_prototype.scope_coverage c ON c.scope=expected.scope
    WHERE EXISTS (SELECT 1 FROM efficiency_6091_prototype.source_identity i
      WHERE i.provider='google_drive' AND i.file_id=p_file_id AND i.state='fenced'
        AND i.fence_epoch=p_fence_epoch AND i.fence_id=p_fence_id);
$$;
REVOKE ALL ON FUNCTION efficiency_6091_prototype.read_exact_reference_counts(text,bigint,text) FROM PUBLIC, anon, authenticated;
-- No grants, no trigger, no activation, no provider deletion. Production
-- migration MUST come after all writer paths and fence/backfill are reviewed.

-- Transactional contract for fixture testing. Real canonical writer transactions
-- have not yet been wired into this private ledger. No production grants.
CREATE INDEX source_identity_fenced_survivor_idx
 ON efficiency_6091_prototype.source_identity(provider,survivor_file_id)
 WHERE state='fenced';
CREATE TABLE efficiency_6091_prototype.retirement_receipt (
 provider text NOT NULL,
 file_id text NOT NULL,
 fence_epoch bigint NOT NULL,
 fence_id text NOT NULL,
 receipt_digest text NOT NULL CHECK (receipt_digest ~ '^[0-9a-f]{64}$'),
 outcome text NOT NULL CHECK (outcome IN ('completed','ambiguous')),
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(provider,file_id,fence_epoch),
 FOREIGN KEY(provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
ALTER TABLE efficiency_6091_prototype.retirement_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON efficiency_6091_prototype.retirement_receipt FROM PUBLIC,anon,authenticated;

CREATE FUNCTION efficiency_6091_prototype.guard_reference_acquisition() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE s text;
BEGIN
 IF TG_OP='UPDATE' THEN
   RAISE EXCEPTION 'reference revision replacement must use explicit release/acquire transaction';
 END IF;
 SELECT state INTO s FROM efficiency_6091_prototype.source_identity
 WHERE provider=NEW.provider AND file_id=NEW.file_id FOR UPDATE;
 IF s IS DISTINCT FROM 'protected' THEN
   RAISE EXCEPTION 'source acquisition fenced or unknown';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER guard_reference_acquisition BEFORE INSERT OR UPDATE
 ON efficiency_6091_prototype.consumer_reference FOR EACH ROW
 EXECUTE FUNCTION efficiency_6091_prototype.guard_reference_acquisition();

-- Same transaction as a canonical writer's consumer mutation, never a
-- separate eventual-consistency event. No automatic expiry or wildcard release.
CREATE FUNCTION efficiency_6091_prototype.register_reference(
 p_file_id text,p_scope text,p_consumer_id text,p_consumer_revision text
) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 INSERT INTO efficiency_6091_prototype.consumer_reference(provider,file_id,scope,consumer_id,consumer_revision)
 VALUES('google_drive',p_file_id,p_scope,p_consumer_id,p_consumer_revision)
 ON CONFLICT DO NOTHING;
$$;

CREATE FUNCTION efficiency_6091_prototype.claim_retirement(
 p_file_id text,p_provider_revision text,p_survivor_id text,p_survivor_revision text,
 p_fence_epoch bigint,p_fence_id text
) RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE;
 survivor efficiency_6091_prototype.source_identity%ROWTYPE;
 coverage_count integer;
BEGIN
 IF p_file_id IS NULL OR p_survivor_id IS NULL OR p_file_id=p_survivor_id
   OR p_provider_revision IS NULL OR p_survivor_revision IS NULL OR p_fence_epoch IS NULL OR p_fence_epoch<=0
   OR p_fence_id IS NULL OR length(p_fence_id)<20 THEN RETURN false; END IF;
 -- Lock both exact identities in deterministic order. A candidate used as
 -- any unresolved claim's survivor is protected. A second claim cannot pass.
 PERFORM file_id FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id IN(p_file_id,p_survivor_id)
 ORDER BY file_id FOR UPDATE;
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_file_id;
 SELECT * INTO survivor FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive' AND file_id=p_survivor_id;
 IF src.state IS DISTINCT FROM 'protected' OR survivor.state IS DISTINCT FROM 'protected'
   OR src.provider_revision IS DISTINCT FROM p_provider_revision OR survivor.provider_revision IS DISTINCT FROM p_survivor_revision
   OR p_fence_epoch<=src.fence_epoch THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND state='fenced' AND survivor_file_id=p_file_id) THEN RETURN false; END IF;
 -- Lock coverage rows during claim. Completion of a real epoch must also
 -- attest all actual writer paths; no fixture or empty ledger establishes it.
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 SELECT count(*) INTO coverage_count FROM efficiency_6091_prototype.scope_coverage
 WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch;
 IF coverage_count<>9 OR EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference
 WHERE provider='google_drive' AND file_id=p_file_id) THEN RETURN false; END IF;
 UPDATE efficiency_6091_prototype.source_identity SET state='fenced',fence_epoch=p_fence_epoch,
 fence_id=p_fence_id,survivor_file_id=p_survivor_id,survivor_revision=p_survivor_revision
 WHERE provider='google_drive' AND file_id=p_file_id;
 RETURN true;
END; $$;

-- A completed receipt describes an independently verified provider result +
-- surviving source and canonical reconciliation. No Drive calls here. Ambiguity
-- permanently retains the fence until a separately authorized reconciliation.
CREATE FUNCTION efficiency_6091_prototype.record_result(
 p_file_id text,p_fence_epoch bigint,p_fence_id text,p_receipt_digest text,
 p_provider_trashed boolean,p_survivor_verified boolean,p_catalog_verified boolean
) RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE src efficiency_6091_prototype.source_identity%ROWTYPE; outcome text;
BEGIN
 SELECT * INTO src FROM efficiency_6091_prototype.source_identity
 WHERE provider='google_drive' AND file_id=p_file_id FOR UPDATE;
 IF src.state IS DISTINCT FROM 'fenced' OR src.fence_epoch IS DISTINCT FROM p_fence_epoch OR src.fence_id IS DISTINCT FROM p_fence_id
  OR p_receipt_digest IS NULL OR p_receipt_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'claim mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM efficiency_6091_prototype.retirement_receipt
 WHERE provider='google_drive' AND file_id=p_file_id AND fence_epoch=p_fence_epoch) THEN RAISE EXCEPTION 'receipt already recorded; reconcile independently'; END IF;
 PERFORM scope FROM efficiency_6091_prototype.scope_coverage ORDER BY scope FOR SHARE;
 outcome:=CASE WHEN (SELECT count(*) FROM efficiency_6091_prototype.scope_coverage WHERE complete AND writer_coverage_verified AND fence_epoch=p_fence_epoch)=9
  AND p_provider_trashed IS TRUE AND p_survivor_verified IS TRUE AND p_catalog_verified IS TRUE
  AND NOT EXISTS(SELECT 1 FROM efficiency_6091_prototype.consumer_reference WHERE provider='google_drive' AND file_id=p_file_id)
  AND EXISTS(SELECT 1 FROM efficiency_6091_prototype.source_identity WHERE provider='google_drive'
   AND file_id=src.survivor_file_id AND state='protected' AND provider_revision=src.survivor_revision)
  THEN 'completed' ELSE 'ambiguous' END;
 INSERT INTO efficiency_6091_prototype.retirement_receipt(provider,file_id,fence_epoch,fence_id,receipt_digest,outcome)
 VALUES('google_drive',p_file_id,p_fence_epoch,p_fence_id,p_receipt_digest,outcome);
 IF outcome='completed' THEN UPDATE efficiency_6091_prototype.source_identity SET state='retired'
 WHERE provider='google_drive' AND file_id=p_file_id; END IF;
 RETURN outcome;
END; $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA efficiency_6091_prototype FROM PUBLIC,anon,authenticated;
