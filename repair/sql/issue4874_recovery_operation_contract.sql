-- #4874 ISOLATED TEST FIXTURE ONLY. Not production schema or permission grant.
-- Existing native claims remain authoritative; this binds a recovery decision
-- to the exact verified claim without implementing a second native executor.
-- canonical_case_fixture is deliberately synthetic: production must map the
-- actual typed canonical lineage, revisions, holds, state and existing claims.
BEGIN;
SET ROLE studio_recovery_gate_owner_4874;
CREATE TABLE studio_recovery_4874.family_fixture (
 family_id uuid PRIMARY KEY
);
CREATE TABLE studio_recovery_4874.canonical_case_fixture (
 entity_id uuid PRIMARY KEY,
 family_id uuid NOT NULL REFERENCES studio_recovery_4874.family_fixture,
 profile_id uuid NOT NULL,
 revision bigint NOT NULL CHECK(revision>0),
 lifecycle text NOT NULL CHECK(lifecycle IN ('idea','preapproval','failed','approved')),
 held boolean NOT NULL,
 automatic_authorized boolean NOT NULL,
 native_claim_id uuid,
 native_claim_active boolean NOT NULL
);
CREATE TABLE studio_recovery_4874.operation_ticket (
 ticket_id uuid PRIMARY KEY,
 invocation_id uuid NOT NULL REFERENCES studio_recovery_4874.invocation,
 entity_id uuid NOT NULL,
 family_id uuid NOT NULL REFERENCES studio_recovery_4874.family_fixture,
 profile_id uuid NOT NULL,
 revision bigint NOT NULL,
 operation text NOT NULL CHECK(operation IN ('idea_intent','production_fanout','production_stage_resume','failed_stage_reconcile','approved_booking_reconcile')),
 native_claim_id uuid NOT NULL,
 family_exclusive boolean NOT NULL,
 opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 settled_at timestamptz,
 disposition text CHECK(disposition IN ('verified_handoff','reconciled_no_execution')),
 evidence_digest text CHECK(evidence_digest ~ '^[0-9a-f]{64}$'),
 CHECK ((settled_at IS NULL AND disposition IS NULL AND evidence_digest IS NULL) OR
  (settled_at IS NOT NULL AND disposition IS NOT NULL AND evidence_digest IS NOT NULL)),
 UNIQUE(native_claim_id,entity_id,revision,operation)
);
CREATE UNIQUE INDEX one_active_ticket_per_entity_4874 ON studio_recovery_4874.operation_ticket(entity_id) WHERE settled_at IS NULL;
CREATE INDEX open_tickets_by_family_4874 ON studio_recovery_4874.operation_ticket(family_id) WHERE settled_at IS NULL;
ALTER TABLE studio_recovery_4874.family_fixture ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio_recovery_4874.canonical_case_fixture ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio_recovery_4874.operation_ticket ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA studio_recovery_4874 FROM PUBLIC,anon,authenticated,service_role,studio_recovery_gate_admin_4874;

CREATE FUNCTION studio_recovery_4874.case_allows(c studio_recovery_4874.canonical_case_fixture,p_agent text,p_operation text,p_revision bigint,p_profile uuid,p_claim uuid,p_family uuid)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT COALESCE(c.revision=p_revision AND c.profile_id=p_profile AND c.family_id=p_family
  AND NOT c.held AND c.automatic_authorized AND c.native_claim_active AND c.native_claim_id=p_claim
  AND CASE c.lifecycle
   WHEN 'failed' THEN p_agent='failed' AND p_operation='failed_stage_reconcile'
   WHEN 'idea' THEN p_agent='asset_ready_ideas' AND p_operation='idea_intent'
   WHEN 'preapproval' THEN p_agent='stuck_production' AND p_operation IN ('production_fanout','production_stage_resume')
   WHEN 'approved' THEN p_agent='past_due' AND p_operation='approved_booking_reconcile'
   ELSE false END,false)
$$;
REVOKE ALL ON FUNCTION studio_recovery_4874.case_allows(studio_recovery_4874.canonical_case_fixture,text,text,bigint,uuid,uuid,uuid) FROM PUBLIC;

-- Serialize parent fanout against every sibling ticket. Distinct independently
-- eligible siblings may proceed when no family-exclusive operation is open.
CREATE FUNCTION public.studio_recovery_operation_begin_4874(p_agent text,p_owner text,p_epoch bigint,p_invocation uuid,p_ticket uuid,p_entity uuid,p_family uuid,p_profile uuid,p_revision bigint,p_operation text,p_native_claim uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c studio_recovery_4874.canonical_case_fixture%ROWTYPE;
DECLARE exclusive boolean;
BEGIN
 IF p_ticket IS NULL OR p_entity IS NULL OR p_family IS NULL OR p_profile IS NULL OR p_revision IS NULL OR p_operation IS NULL OR p_native_claim IS NULL THEN RETURN false; END IF;
 IF NOT public.studio_recovery_gate_check_4874(p_agent,p_owner,p_epoch,p_invocation) THEN RETURN false; END IF;
 PERFORM 1 FROM studio_recovery_4874.family_fixture WHERE family_id=p_family FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO c FROM studio_recovery_4874.canonical_case_fixture WHERE entity_id=p_entity FOR SHARE;
 IF NOT FOUND OR NOT studio_recovery_4874.case_allows(c,p_agent,p_operation,p_revision,p_profile,p_native_claim,p_family) THEN RETURN false; END IF;
 exclusive:=p_operation IN ('idea_intent','production_fanout');
 IF EXISTS (SELECT 1 FROM studio_recovery_4874.operation_ticket WHERE family_id=p_family AND settled_at IS NULL AND (exclusive OR family_exclusive OR entity_id=p_entity)) THEN RETURN false; END IF;
 INSERT INTO studio_recovery_4874.operation_ticket(ticket_id,invocation_id,entity_id,family_id,profile_id,revision,operation,native_claim_id,family_exclusive)
 VALUES(p_ticket,p_invocation,p_entity,p_family,p_profile,p_revision,p_operation,p_native_claim,exclusive) ON CONFLICT DO NOTHING;
 RETURN FOUND;
END; $$;

CREATE FUNCTION public.studio_recovery_operation_check_4874(p_agent text,p_owner text,p_epoch bigint,p_invocation uuid,p_ticket uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE t studio_recovery_4874.operation_ticket%ROWTYPE;
DECLARE c studio_recovery_4874.canonical_case_fixture%ROWTYPE;
BEGIN
 IF NOT public.studio_recovery_gate_check_4874(p_agent,p_owner,p_epoch,p_invocation) THEN RETURN false; END IF;
 SELECT * INTO t FROM studio_recovery_4874.operation_ticket WHERE ticket_id=p_ticket AND invocation_id=p_invocation AND settled_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO c FROM studio_recovery_4874.canonical_case_fixture WHERE entity_id=t.entity_id FOR SHARE;
 RETURN FOUND AND studio_recovery_4874.case_allows(c,p_agent,t.operation,t.revision,t.profile_id,t.native_claim_id,t.family_id);
END; $$;

-- Only the matching original invocation may settle a ticket during drain.
-- Future trusted adapters must independently verify the receipt before this.
CREATE FUNCTION public.studio_recovery_operation_finish_4874(p_agent text,p_owner text,p_epoch bigint,p_invocation uuid,p_ticket uuid,p_disposition text,p_digest text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a studio_recovery_4874.agent%ROWTYPE;
BEGIN
 IF p_owner NOT IN ('legacy','recovery') OR p_owner IS NULL OR p_epoch IS NULL OR p_invocation IS NULL OR p_ticket IS NULL OR
  p_disposition IS NULL OR p_disposition NOT IN ('verified_handoff','reconciled_no_execution') OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
 SELECT * INTO a FROM studio_recovery_4874.agent WHERE agent=p_agent FOR UPDATE;
 IF NOT FOUND OR NOT ((a.mode=p_owner AND a.epoch=p_epoch) OR (a.mode=(p_owner||'_draining') AND a.epoch=p_epoch+1)) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM studio_recovery_4874.invocation WHERE invocation_id=p_invocation AND agent=p_agent AND owner_kind=p_owner AND epoch=p_epoch AND finished_at IS NULL) THEN RETURN false; END IF;
 UPDATE studio_recovery_4874.operation_ticket SET settled_at=clock_timestamp(),disposition=p_disposition,evidence_digest=p_digest
 WHERE ticket_id=p_ticket AND invocation_id=p_invocation AND settled_at IS NULL;
 RETURN FOUND;
END; $$;

-- A caller cannot close its outer invocation while an operation is ambiguous.
CREATE FUNCTION studio_recovery_4874.block_unsettled_invocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.finished_at IS NOT NULL AND OLD.finished_at IS NULL AND EXISTS(SELECT 1 FROM studio_recovery_4874.operation_ticket WHERE invocation_id=OLD.invocation_id AND settled_at IS NULL)
 THEN RAISE EXCEPTION 'recovery operation not settled' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION studio_recovery_4874.block_unsettled_invocation() FROM PUBLIC;
CREATE TRIGGER invocation_requires_all_operations_settled BEFORE UPDATE ON studio_recovery_4874.invocation FOR EACH ROW EXECUTE FUNCTION studio_recovery_4874.block_unsettled_invocation();

REVOKE ALL ON FUNCTION public.studio_recovery_operation_begin_4874(text,text,bigint,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid),public.studio_recovery_operation_check_4874(text,text,bigint,uuid,uuid),public.studio_recovery_operation_finish_4874(text,text,bigint,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role,studio_recovery_gate_admin_4874;
GRANT EXECUTE ON FUNCTION public.studio_recovery_operation_begin_4874(text,text,bigint,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid),public.studio_recovery_operation_check_4874(text,text,bigint,uuid,uuid),public.studio_recovery_operation_finish_4874(text,text,bigint,uuid,uuid,text,text) TO service_role;
RESET ROLE;
COMMIT;
