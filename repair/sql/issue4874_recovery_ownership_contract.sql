-- #4874 isolated PostgreSQL ownership contract, NOT a production migration.
-- Fixture roles/schema only; no live data, credentials, provider or pipeline mutations.
-- Production integration must still prove canonical entity/revision/operation and
-- family claims, downstream receipts, and fence every overlapping legacy entrypoint.
BEGIN;
SET ROLE studio_recovery_gate_owner_4874;
CREATE SCHEMA studio_recovery_4874;
REVOKE ALL ON SCHEMA studio_recovery_4874 FROM PUBLIC, anon, authenticated, service_role, studio_recovery_gate_admin_4874;
CREATE TABLE studio_recovery_4874.agent (
  agent text PRIMARY KEY CHECK (agent IN ('asset_ready_ideas','stuck_production','failed','past_due')),
  mode text NOT NULL DEFAULT 'legacy' CHECK (mode IN ('legacy','legacy_draining','paused','recovery','recovery_draining')),
  epoch bigint NOT NULL DEFAULT 1 CHECK(epoch > 0)
);
CREATE TABLE studio_recovery_4874.invocation (
  invocation_id uuid PRIMARY KEY,
  agent text NOT NULL REFERENCES studio_recovery_4874.agent(agent),
  owner_kind text NOT NULL CHECK(owner_kind IN ('legacy','recovery')),
  epoch bigint NOT NULL CHECK(epoch > 0),
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  disposition text CHECK(disposition IN ('no_action','verified_handoff','reconciled_no_execution')),
  evidence_digest text CHECK(evidence_digest ~ '^[0-9a-f]{64}$'),
  CHECK ((finished_at IS NULL AND disposition IS NULL AND evidence_digest IS NULL)
      OR (finished_at IS NOT NULL AND disposition IS NOT NULL AND evidence_digest IS NOT NULL))
);
CREATE UNIQUE INDEX one_active_invocation_per_agent
  ON studio_recovery_4874.invocation(agent) WHERE finished_at IS NULL;
CREATE TABLE studio_recovery_4874.transition (
  agent text NOT NULL REFERENCES studio_recovery_4874.agent(agent),
  epoch bigint NOT NULL CHECK(epoch > 1),
  from_mode text NOT NULL,
  to_mode text NOT NULL,
  evidence_digest text NOT NULL CHECK(evidence_digest ~ '^[0-9a-f]{64}$'),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(agent,epoch)
);
INSERT INTO studio_recovery_4874.agent(agent) VALUES ('asset_ready_ideas'),('stuck_production'),('failed'),('past_due');
ALTER TABLE studio_recovery_4874.agent ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio_recovery_4874.invocation ENABLE ROW LEVEL SECURITY;
ALTER TABLE studio_recovery_4874.transition ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA studio_recovery_4874 FROM PUBLIC, anon, authenticated, service_role, studio_recovery_gate_admin_4874;

-- All operations serialize on the per-agent owner row; a durable open invocation
-- blocks transfer even if its process died. No TTL or clock makes a claim safe.
CREATE FUNCTION public.studio_recovery_gate_begin_4874(p_agent text,p_owner text,p_epoch bigint,p_invocation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a studio_recovery_4874.agent%ROWTYPE;
BEGIN
  IF p_owner IS NULL OR p_owner NOT IN ('legacy','recovery') OR p_epoch IS NULL OR p_invocation IS NULL THEN RETURN false; END IF;
  SELECT * INTO a FROM studio_recovery_4874.agent WHERE agent=p_agent FOR UPDATE;
  IF NOT FOUND OR a.mode<>p_owner OR a.epoch<>p_epoch THEN RETURN false; END IF;
  INSERT INTO studio_recovery_4874.invocation(invocation_id,agent,owner_kind,epoch) VALUES(p_invocation,p_agent,p_owner,p_epoch)
    ON CONFLICT DO NOTHING;
  RETURN FOUND; -- exact replay, even after completion, never acquires again
END; $$;

-- A successful check is NOT a receipt or permission to bypass native claims.
-- Already-authorized in-flight actions can settle during drain; no new action
-- can be authorized after the transfer fence. Transfer waits for settlement.
CREATE FUNCTION public.studio_recovery_gate_check_4874(p_agent text,p_owner text,p_epoch bigint,p_invocation uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a studio_recovery_4874.agent%ROWTYPE;
BEGIN
  IF p_owner IS NULL OR p_owner NOT IN ('legacy','recovery') OR p_epoch IS NULL OR p_invocation IS NULL THEN RETURN false; END IF;
  SELECT * INTO a FROM studio_recovery_4874.agent WHERE agent=p_agent FOR SHARE;
  IF NOT FOUND OR a.mode<>p_owner OR a.epoch<>p_epoch THEN RETURN false; END IF;
  RETURN EXISTS(SELECT 1 FROM studio_recovery_4874.invocation WHERE invocation_id=p_invocation AND agent=p_agent AND owner_kind=p_owner AND epoch=p_epoch AND finished_at IS NULL);
END; $$;

-- The future narrowly scoped adapter must verify the actual receipt before
-- invoking finish. A digest is only an audit linkage, not proof of execution.
CREATE FUNCTION public.studio_recovery_gate_finish_4874(p_agent text,p_owner text,p_epoch bigint,p_invocation uuid,p_disposition text,p_digest text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a studio_recovery_4874.agent%ROWTYPE;
BEGIN
  IF p_owner IS NULL OR p_owner NOT IN ('legacy','recovery') OR p_epoch IS NULL OR p_invocation IS NULL
    OR p_disposition IS NULL OR p_disposition NOT IN ('no_action','verified_handoff','reconciled_no_execution')
    OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
  SELECT * INTO a FROM studio_recovery_4874.agent WHERE agent=p_agent FOR UPDATE;
  IF NOT FOUND OR NOT ((a.mode=p_owner AND a.epoch=p_epoch)
    OR (a.mode=(p_owner||'_draining') AND a.epoch=p_epoch+1)) THEN RETURN false; END IF;
  UPDATE studio_recovery_4874.invocation
    SET finished_at=clock_timestamp(),disposition=p_disposition,evidence_digest=p_digest
    WHERE invocation_id=p_invocation AND agent=p_agent AND owner_kind=p_owner AND epoch=p_epoch AND finished_at IS NULL;
  RETURN FOUND;
END; $$;

-- Separate control-plane privilege. Both forward transfer and rollback must
-- drain the active owner then pause; paused can be activated by either owner.
CREATE FUNCTION public.studio_recovery_gate_transfer_4874(p_agent text,p_expected_mode text,p_epoch bigint,p_next text,p_digest text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a studio_recovery_4874.agent%ROWTYPE;
BEGIN
  IF p_expected_mode IS NULL OR p_epoch IS NULL OR p_next IS NULL OR p_digest IS NULL OR p_digest !~ '^[0-9a-f]{64}$' THEN RETURN false; END IF;
  SELECT * INTO a FROM studio_recovery_4874.agent WHERE agent=p_agent FOR UPDATE;
  IF NOT FOUND OR a.mode<>p_expected_mode OR a.epoch<>p_epoch THEN RETURN false; END IF;
  IF NOT ((a.mode='legacy' AND p_next='legacy_draining') OR (a.mode='recovery' AND p_next='recovery_draining')
       OR (a.mode IN ('legacy_draining','recovery_draining') AND p_next='paused')
       OR (a.mode='paused' AND p_next IN ('legacy','recovery'))) THEN RETURN false; END IF;
  IF p_next IN ('paused','legacy','recovery') AND EXISTS(SELECT 1 FROM studio_recovery_4874.invocation WHERE agent=p_agent AND finished_at IS NULL) THEN RETURN false; END IF;
  UPDATE studio_recovery_4874.agent SET mode=p_next,epoch=a.epoch+1 WHERE agent=p_agent;
  INSERT INTO studio_recovery_4874.transition(agent,epoch,from_mode,to_mode,evidence_digest) VALUES(p_agent,a.epoch+1,a.mode,p_next,p_digest);
  RETURN true;
END; $$;

CREATE FUNCTION public.studio_recovery_gate_state_4874(p_agent text)
RETURNS TABLE(mode text,epoch bigint,active_invocation uuid) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT a.mode,a.epoch,i.invocation_id FROM studio_recovery_4874.agent a
    LEFT JOIN studio_recovery_4874.invocation i ON i.agent=a.agent AND i.finished_at IS NULL WHERE a.agent=p_agent;
$$;

REVOKE ALL ON FUNCTION public.studio_recovery_gate_begin_4874(text,text,bigint,uuid), public.studio_recovery_gate_check_4874(text,text,bigint,uuid), public.studio_recovery_gate_finish_4874(text,text,bigint,uuid,text,text), public.studio_recovery_gate_transfer_4874(text,text,bigint,text,text), public.studio_recovery_gate_state_4874(text) FROM PUBLIC,anon,authenticated,service_role,studio_recovery_gate_admin_4874;
GRANT EXECUTE ON FUNCTION public.studio_recovery_gate_begin_4874(text,text,bigint,uuid), public.studio_recovery_gate_check_4874(text,text,bigint,uuid), public.studio_recovery_gate_finish_4874(text,text,bigint,uuid,text,text),public.studio_recovery_gate_state_4874(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.studio_recovery_gate_transfer_4874(text,text,bigint,text,text),public.studio_recovery_gate_state_4874(text) TO studio_recovery_gate_admin_4874;
RESET ROLE;
COMMIT;
