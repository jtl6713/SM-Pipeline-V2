-- ISOLATED FIXTURE PROTOTYPE ONLY. Never apply to production or include
-- in the migration runner. No production writer integration or backfill.
CREATE SCHEMA efficiency_6091_prototype;
REVOKE ALL ON SCHEMA efficiency_6091_prototype FROM PUBLIC, anon, authenticated;
CREATE TABLE efficiency_6091_prototype.source_identity (
    provider text NOT NULL CHECK (provider = 'google_drive'),
    file_id text NOT NULL CHECK (length(file_id) BETWEEN 20 AND 200),
    provider_revision text NOT NULL,
    state text NOT NULL DEFAULT 'protected' CHECK (state IN ('protected','fenced','retired')),
    fence_epoch bigint NOT NULL DEFAULT 0 CHECK (fence_epoch >= 0),
    fence_id text,
    PRIMARY KEY (provider,file_id),
    CHECK (state <> 'fenced' OR (fence_id IS NOT NULL AND fence_epoch > 0))
);
CREATE TABLE efficiency_6091_prototype.consumer_reference (
    provider text NOT NULL,
    file_id text NOT NULL,
    scope text NOT NULL CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','intake','external_inflight')),
    consumer_id text NOT NULL,
    consumer_revision text NOT NULL,
    PRIMARY KEY (provider,file_id,scope,consumer_id,consumer_revision),
    FOREIGN KEY (provider,file_id) REFERENCES efficiency_6091_prototype.source_identity(provider,file_id)
);
CREATE TABLE efficiency_6091_prototype.scope_coverage (
    scope text PRIMARY KEY CHECK (scope IN ('media_assets','studio_media_transfer_queue','production_requests','content_items','platform_outputs','intake','external_inflight')),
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
-- return seven scalar scope counts with explicit coverage. The prototype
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
    FROM (VALUES ('media_assets'),('studio_media_transfer_queue'),('production_requests'),('content_items'),('platform_outputs'),('intake'),('external_inflight')) expected(scope)
    LEFT JOIN efficiency_6091_prototype.scope_coverage c ON c.scope=expected.scope
    WHERE EXISTS (SELECT 1 FROM efficiency_6091_prototype.source_identity i
      WHERE i.provider='google_drive' AND i.file_id=p_file_id AND i.state='fenced'
        AND i.fence_epoch=p_fence_epoch AND i.fence_id=p_fence_id);
$$;
REVOKE ALL ON FUNCTION efficiency_6091_prototype.read_exact_reference_counts(text,bigint,text) FROM PUBLIC, anon, authenticated;
-- No grants, no trigger, no activation, no provider deletion. Production
-- migration MUST come after all writer paths and fence/backfill are reviewed.
