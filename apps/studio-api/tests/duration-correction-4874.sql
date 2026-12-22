\set ON_ERROR_STOP on
-- Reuse the actual two-case rejection fixture and native claim triggers.
\ir held-terminal-rejection-4891.sql
-- Expand isolated fixture only to mirror the canonical claim fields used by
-- the reservation procedure. No production source/claim is edited by tests.
ALTER TABLE public.platform_outputs ADD COLUMN output_filename text, ADD COLUMN final_file_storage_status text;
ALTER TABLE public.studio_render_claims_4403 ADD COLUMN retry_of uuid UNIQUE REFERENCES public.studio_render_claims_4403(claim_id), ADD COLUMN group_key text, ADD COLUMN qa_checked_at timestamptz;
CREATE UNIQUE INDEX test_one_open_output ON public.studio_render_claims_4403(output_id) WHERE state IN ('claimed','attached');
CREATE UNIQUE INDEX test_one_open_group ON public.studio_render_claims_4403(group_key) WHERE state IN ('claimed','attached') AND group_key IS NOT NULL;
UPDATE public.platform_outputs SET output_filename='studio-fixture-'||output_number||'.mp4';
UPDATE public.studio_render_claims_4403 c SET payload=c.payload||jsonb_build_object('compositionId','ChicagoShiningPhotoSequence','filename',o.output_filename),
 source_snapshot=public.studio_4403_render_source(to_jsonb(o)) FROM public.platform_outputs o WHERE o.id=c.output_id;
\ir ../migrations/20261222_failed_duration_correction_4874.sql
\ir ../migrations/20261212_r4_claim_allow_recovery_fanout_hold.sql
\ir ../migrations/20261222_failed_duration_native_guard_4874.sql
\ir ../migrations/20261222_failed_duration_qa_receipt_4874.sql
UPDATE public.studio_render_claims_4403 c SET qa_checked_at='2026-12-19T06:22:53.200188+00:00'::timestamptz,
 qa_receipt=jsonb_build_object('schema','studio.render-qa.1','status','needs_review','reason','terminal_receipt_conflict',
 'claim_id',c.claim_id,'job_id',c.job_id,'output_id',c.output_id,'publishing_authorized',false,'creative_approval',false,'preview_bytes_verified',false)
 FROM public.platform_outputs o WHERE o.id=c.output_id AND o.output_number=13010;
-- Real historical stricter native function must deny *atomically*; no
-- corrective claim or output update may survive its rejection.
BEGIN;
\ir ../migrations/20261212_r4_claim_allow_submission_stamp_2531.sql
DO $$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 token uuid:='00000000-0000-4000-8000-000000000003'; denied boolean:=false;
BEGIN
 SELECT * INTO o FROM public.platform_outputs WHERE output_number=13010;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE output_id=o.id;
 BEGIN
  PERFORM public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,token,o.updated_at,'755f3e3934e5b594562b51319e1cb0529a8c68df',clock_timestamp());
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM='duration_correction_native_replay_denied' THEN denied:=true; ELSE RAISE; END IF;
 END;
 IF NOT denied OR EXISTS(SELECT 1 FROM public.studio_render_claims_4403 WHERE claim_id=token)
 OR (SELECT to_jsonb(x) FROM public.platform_outputs x WHERE id=o.id) IS DISTINCT FROM to_jsonb(o)
 THEN RAISE EXCEPTION 'native denial leaked correction'; END IF;
END $$;
ROLLBACK;
DO $$
DECLARE o public.platform_outputs%ROWTYPE; c public.studio_render_claims_4403%ROWTYPE;
 saved jsonb; old_rejection jsonb; old_payload jsonb; new_id uuid:='00000000-0000-4000-8000-000000000001';
 other_id uuid:='00000000-0000-4000-8000-000000000002'; commit_id text:='755f3e3934e5b594562b51319e1cb0529a8c68df';
BEGIN
 IF has_function_privilege('anon','public.studio_4874_reserve_duration_correction_guarded(uuid,uuid,uuid,timestamptz,text,timestamptz)','EXECUTE')
 OR has_function_privilege('authenticated','public.studio_4874_reserve_duration_correction_guarded(uuid,uuid,uuid,timestamptz,text,timestamptz)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.studio_4874_reserve_duration_correction_guarded(uuid,uuid,uuid,timestamptz,text,timestamptz)','EXECUTE')
 THEN RAISE EXCEPTION 'correction grants'; END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE output_number=13010;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE output_id=o.id;
 old_rejection:=o.error_messages->'Studio_4891_Rejected_Completed_Attempt'; old_payload:=c.payload;
 -- Positive, missing, changed or mismatched older QA cannot authorize repair.
 UPDATE public.studio_render_claims_4403 SET qa_receipt=NULL,qa_checked_at=NULL WHERE claim_id=c.claim_id;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at,commit_id,clock_timestamp());
 IF saved->>'reason'<>'original_claim_or_source_unverified' THEN RAISE EXCEPTION 'missing verified QA accepted'; END IF;
 UPDATE public.studio_render_claims_4403 SET qa_receipt=c.qa_receipt||'{"status":"technical_verified"}'::jsonb,qa_checked_at=c.qa_checked_at WHERE claim_id=c.claim_id;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at,commit_id,clock_timestamp());
 IF saved->>'reason'<>'original_claim_or_source_unverified' THEN RAISE EXCEPTION 'positive QA accepted'; END IF;
 UPDATE public.studio_render_claims_4403 SET qa_receipt=c.qa_receipt||'{"job_id":"changed"}'::jsonb WHERE claim_id=c.claim_id;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at,commit_id,clock_timestamp());
 IF saved->>'reason'<>'original_claim_or_source_unverified' THEN RAISE EXCEPTION 'wrong QA identity accepted'; END IF;
 UPDATE public.studio_render_claims_4403 SET qa_receipt=c.qa_receipt||'{"publishing_authorized":true}'::jsonb WHERE claim_id=c.claim_id;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at,commit_id,clock_timestamp());
 IF saved->>'reason'<>'original_claim_or_source_unverified' THEN RAISE EXCEPTION 'publishing-authorized QA accepted'; END IF;
 UPDATE public.studio_render_claims_4403 SET qa_receipt=c.qa_receipt||'{"preview_bytes_verified":true}'::jsonb WHERE claim_id=c.claim_id;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at,commit_id,clock_timestamp());
 IF saved->>'reason'<>'original_claim_or_source_unverified' THEN RAISE EXCEPTION 'contradictory QA accepted'; END IF;
 UPDATE public.studio_render_claims_4403 SET qa_receipt=c.qa_receipt,qa_checked_at=c.qa_checked_at WHERE claim_id=c.claim_id;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at,'wrong',clock_timestamp());
 IF saved->>'reason'<>'correction_evidence_unverified' THEN RAISE EXCEPTION 'bad renderer accepted'; END IF;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at,commit_id,clock_timestamp()-interval '6 minutes');
 IF saved->>'reason'<>'correction_evidence_unverified' THEN RAISE EXCEPTION 'stale proof accepted'; END IF;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at-interval '1 second',commit_id,clock_timestamp());
 IF saved->>'reason'<>'output_changed' THEN RAISE EXCEPTION 'stale generation accepted'; END IF;
 UPDATE public.platform_outputs SET selected_assets='{"different":true}' WHERE id=o.id;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at,commit_id,clock_timestamp());
 IF saved->>'reason'<>'original_claim_or_source_unverified' THEN RAISE EXCEPTION 'changed source accepted'; END IF;
 UPDATE public.platform_outputs SET selected_assets=o.selected_assets,do_not_publish=false WHERE id=o.id;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at,commit_id,clock_timestamp());
 IF saved->>'reason'<>'rejection_or_hold_fenced' THEN RAISE EXCEPTION 'lost hold accepted'; END IF;
 UPDATE public.platform_outputs SET do_not_publish=true,error_messages=o.error_messages||'{"Platform_Media_ID":"saved"}' WHERE id=o.id;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at,commit_id,clock_timestamp());
 IF saved->>'reason'<>'provider_or_other_owner_fenced' THEN RAISE EXCEPTION 'provider evidence accepted'; END IF;
 UPDATE public.platform_outputs SET error_messages=o.error_messages WHERE id=o.id;
 IF (SELECT count(*) FROM public.studio_render_claims_4403)<>2 THEN RAISE EXCEPTION 'denied requests created claim'; END IF;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,new_id,o.updated_at,commit_id,clock_timestamp());
 IF saved->>'accepted' IS DISTINCT FROM 'true' OR saved->>'claim_id' IS DISTINCT FROM new_id::text OR saved->>'publishing_authorized' IS DISTINCT FROM 'false' OR saved->>'native_claim_revalidated' IS DISTINCT FROM 'true'
 THEN RAISE EXCEPTION 'valid correction rejected: %',saved; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.studio_render_claims_4403 x WHERE x.claim_id=new_id AND x.retry_of=c.claim_id AND x.state='claimed' AND x.payload=old_payload AND x.source_snapshot=c.source_snapshot)
 OR NOT EXISTS(SELECT 1 FROM public.studio_render_claims_4403 x WHERE x.claim_id=c.claim_id AND x.state='settled' AND x.terminal_proof=c.terminal_proof AND x.payload=old_payload AND x.qa_receipt=c.qa_receipt AND x.qa_checked_at=c.qa_checked_at)
 OR NOT EXISTS(SELECT 1 FROM public.platform_outputs x WHERE x.id=o.id AND x.do_not_publish AND NOT x.auto_publish_enabled AND x.render_status='Ready for Render' AND x.error_messages->'Studio_4891_Rejected_Completed_Attempt'=old_rejection AND x.error_messages->'Studio_R4_Render_Claim_4403'->>'claim_id'=new_id::text)
 THEN RAISE EXCEPTION 'original or corrective claim violated'; END IF;
 SELECT * INTO o FROM public.platform_outputs WHERE output_number=13010;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,other_id,o.updated_at,commit_id,clock_timestamp());
 IF saved->>'accepted' IS DISTINCT FROM 'false' OR (SELECT count(*) FROM public.studio_render_claims_4403 WHERE retry_of=c.claim_id)<>1 THEN RAISE EXCEPTION 'duplicate corrective claim'; END IF;
 -- Second unique case remains independently eligible; no sibling reset.
 SELECT * INTO o FROM public.platform_outputs WHERE output_number=13018;
 SELECT * INTO c FROM public.studio_render_claims_4403 WHERE output_id=o.id;
 saved:=public.studio_4874_reserve_duration_correction_guarded(o.id,c.claim_id,other_id,o.updated_at,commit_id,clock_timestamp());
 IF saved->>'accepted' IS DISTINCT FROM 'true' OR (SELECT count(*) FROM public.studio_render_claims_4403 WHERE state='claimed')<>2 THEN RAISE EXCEPTION 'second exact correction rejected: %',saved; END IF;
 RAISE NOTICE '4874 duration corrective claim fixture PASS';
END $$;
