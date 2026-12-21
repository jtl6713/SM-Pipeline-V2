-- #3094 / #2593 / Miami 2026-12-12: fail closed at two independent
-- transitions. A 6-destination photo plan with only 3 committed PRO->PO
-- links must NEVER enter Promoted/done or reach Factory Ready for Review.
-- Read-only Quality also scans all parked/partial requests independently.
-- No provider calls, no output repair, no hold changes, no legacy backfill.
--
-- Use the exact Item4 plan schema. Legacy requests with no typed plan retain
-- their existing authorization route; existing already-Promoted historical
-- anomalies are reported by Quality rather than arbitrarily rewritten here.
CREATE OR REPLACE FUNCTION public.studio_quality_committed_fanout_20261213(
    p_request_id uuid, p_content_id uuid, p_plan jsonb
) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    expected_count integer;
    expected_distinct integer;
    pro_count integer;
    pro_distinct integer;
    po_count integer;
    po_distinct integer;
    matching_count integer;
    content_profile uuid;
    live_output_count integer;
BEGIN
    IF p_request_id IS NULL OR p_content_id IS NULL
      OR jsonb_typeof(p_plan) IS DISTINCT FROM 'object'
      OR p_plan->>'schema_version' IS DISTINCT FROM 'item4.output-plan.1'
      OR jsonb_typeof(p_plan->'items') IS DISTINCT FROM 'array' THEN
        RETURN false;
    END IF;
    SELECT count(*), count(DISTINCT (item->>'platform', item->>'output_type'))
      INTO expected_count, expected_distinct
      FROM jsonb_array_elements(p_plan->'items') AS fragment(item)
      WHERE item->>'enabled' IS DISTINCT FROM 'false';
    IF expected_count < 1 OR expected_count > 24
      OR expected_distinct <> expected_count THEN
        RETURN false;
    END IF;
    SELECT c.content_profile_id INTO content_profile
      FROM public.content_items c
      WHERE c.id=p_content_id AND c.production_request_id=p_request_id;
    IF NOT FOUND OR content_profile IS NULL THEN
        RETURN false;
    END IF;

    SELECT count(*),
           count(DISTINCT (p.platform,p.output_type)),
           count(o.id),
           count(DISTINCT p.platform_output_id),
           count(*) FILTER (
             WHERE p.content_item_id=p_content_id
               AND o.id IS NOT NULL
               AND o.content_item_id=p_content_id
               AND o.content_profile_id=content_profile
               AND o.platform=p.platform
               AND o.studio_output_type=p.output_type
               AND o.airtable_record_id IS NOT NULL
               AND EXISTS (
                  SELECT 1 FROM jsonb_array_elements(p_plan->'items') AS fragment(item)
                  WHERE item->>'enabled' IS DISTINCT FROM 'false'
                    AND item->>'platform'=p.platform
                    AND item->>'output_type'=p.output_type
               )
           )
      INTO pro_count,pro_distinct,po_count,po_distinct,matching_count
      FROM public.production_request_outputs p
      LEFT JOIN public.platform_outputs o ON o.id=p.platform_output_id
      WHERE p.production_request_id=p_request_id AND p.enabled IS TRUE;

    -- Catch unlinked/orphan sibling outputs too, not only null PRO FKs.
    SELECT count(*) INTO live_output_count FROM public.platform_outputs o
     WHERE o.content_item_id=p_content_id
       AND coalesce(o.output_status,'') NOT IN ('Skipped','Cancelled');
    RETURN expected_count=pro_count
       AND expected_count=pro_distinct
       AND expected_count=po_count
       AND expected_count=po_distinct
       AND expected_count=matching_count
       AND expected_count=live_output_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.studio_guard_fanout_promotion_20261213()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.output_plan->>'schema_version'='item4.output-plan.1'
    AND NEW.request_status='Promoted'
    AND (
      OLD.request_status IS DISTINCT FROM 'Promoted'
      OR (OLD.production_job->>'step' IS DISTINCT FROM 'done'
          AND NEW.production_job->>'step'='done')
    )
    AND NOT public.studio_quality_committed_fanout_20261213(
      NEW.id,NEW.promoted_content_item_id,NEW.output_plan
    )
  THEN
    RAISE EXCEPTION USING ERRCODE='23514',
      MESSAGE='QUALITY_FANOUT_INCOMPLETE: planned destinations are not all committed and linked; promotion remains blocked';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS studio_guard_fanout_promotion_20261213
  ON public.production_requests;
CREATE TRIGGER studio_guard_fanout_promotion_20261213
BEFORE UPDATE OF request_status, production_job ON public.production_requests
FOR EACH ROW EXECUTE FUNCTION public.studio_guard_fanout_promotion_20261213();

CREATE OR REPLACE FUNCTION public.studio_guard_fanout_factory_20261213()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE r public.production_requests%ROWTYPE;
BEGIN
  -- Never refuse a provider publication receipt after an external post:
  -- only pre-provider review and approval entry transitions are gated.
  IF NEW.output_status NOT IN ('Ready for Review','Approved for Publishing')
     OR NEW.content_item_id IS NULL THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' THEN
    IF OLD.output_status IS NOT DISTINCT FROM NEW.output_status THEN RETURN NEW; END IF;
  END IF;

  SELECT pr.* INTO r FROM public.content_items c
   JOIN public.production_requests pr ON pr.id=c.production_request_id
   WHERE c.id=NEW.content_item_id;
  -- Legacy content without a production parent follows existing legacy gates.
  IF NOT FOUND OR r.output_plan->>'schema_version' IS DISTINCT FROM 'item4.output-plan.1'
     THEN RETURN NEW; END IF;
  IF r.request_status IS DISTINCT FROM 'Promoted'
     OR NOT public.studio_quality_committed_fanout_20261213(
       r.id,r.promoted_content_item_id,r.output_plan
     ) THEN
      RAISE EXCEPTION USING ERRCODE='23514',
        MESSAGE='QUALITY_FANOUT_INCOMPLETE: cannot advance Platform Output to Factory without complete committed sibling family';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS studio_guard_fanout_factory_20261213
  ON public.platform_outputs;
CREATE TRIGGER studio_guard_fanout_factory_20261213
BEFORE INSERT OR UPDATE OF output_status ON public.platform_outputs
FOR EACH ROW EXECUTE FUNCTION public.studio_guard_fanout_factory_20261213();

-- These functions should not be a generic public RPC surface. Triggers
-- continue executing as the originating authorized writer (SECURITY INVOKER).
REVOKE ALL ON FUNCTION public.studio_quality_committed_fanout_20261213(uuid,uuid,jsonb)
FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.studio_guard_fanout_promotion_20261213()
FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.studio_guard_fanout_factory_20261213()
FROM PUBLIC,anon,authenticated;
