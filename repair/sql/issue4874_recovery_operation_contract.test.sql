\set ON_ERROR_STOP on
\ir issue4874_recovery_operation_contract.sql
CREATE FUNCTION public.fixture_uuid_4874(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
-- Canonical conditions below are fixture-only; the runtime role cannot write them.
INSERT INTO studio_recovery_4874.family_fixture VALUES(public.fixture_uuid_4874(400)),(public.fixture_uuid_4874(401));
INSERT INTO studio_recovery_4874.canonical_case_fixture VALUES
 (public.fixture_uuid_4874(500),public.fixture_uuid_4874(400),public.fixture_uuid_4874(600),1,'idea',false,true,public.fixture_uuid_4874(700),true),
 (public.fixture_uuid_4874(501),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),1,'preapproval',false,true,public.fixture_uuid_4874(701),true),
 (public.fixture_uuid_4874(502),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),1,'preapproval',false,true,public.fixture_uuid_4874(702),true);
SELECT public.assert_4874(NOT has_table_privilege('service_role','studio_recovery_4874.canonical_case_fixture','SELECT,INSERT,UPDATE,DELETE'),'runtime cannot forge canonical fixture evidence');
SELECT public.assert_4874(NOT has_function_privilege('anon','public.studio_recovery_operation_begin_4874(text,text,bigint,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid)','EXECUTE'),'anonymous operation denied');
SET ROLE service_role;
SELECT public.assert_4874(public.studio_recovery_gate_begin_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101)),'Ideas invocation');
SELECT public.assert_4874(public.studio_recovery_gate_begin_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102)),'Production invocation');
SELECT public.assert_4874(public.studio_recovery_gate_begin_4874('failed','legacy',1,public.fixture_uuid_4874(103)),'Failed invocation');
SELECT public.assert_4874(public.studio_recovery_gate_begin_4874('past_due','legacy',1,public.fixture_uuid_4874(104)),'Past Due invocation');
SELECT public.assert_4874(NOT public.studio_recovery_operation_begin_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101),public.fixture_uuid_4874(200),public.fixture_uuid_4874(500),public.fixture_uuid_4874(400),public.fixture_uuid_4874(600),2,'idea_intent',public.fixture_uuid_4874(700)),'wrong canonical revision denied');
SELECT public.assert_4874(NOT public.studio_recovery_operation_begin_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101),public.fixture_uuid_4874(200),public.fixture_uuid_4874(500),public.fixture_uuid_4874(400),public.fixture_uuid_4874(601),1,'idea_intent',public.fixture_uuid_4874(700)),'wrong profile denied');
SELECT public.assert_4874(NOT public.studio_recovery_operation_begin_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101),public.fixture_uuid_4874(200),public.fixture_uuid_4874(500),public.fixture_uuid_4874(400),public.fixture_uuid_4874(600),1,'idea_intent',public.fixture_uuid_4874(701)),'wrong native claim denied');
SELECT public.assert_4874(NOT public.studio_recovery_operation_begin_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101),public.fixture_uuid_4874(200),public.fixture_uuid_4874(500),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),1,'idea_intent',public.fixture_uuid_4874(700)),'wrong family denied');
SELECT public.assert_4874(public.studio_recovery_operation_begin_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101),public.fixture_uuid_4874(200),public.fixture_uuid_4874(500),public.fixture_uuid_4874(400),public.fixture_uuid_4874(600),1,'idea_intent',public.fixture_uuid_4874(700)),'Ideas exact ticket');
SELECT public.assert_4874(public.studio_recovery_operation_check_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101),public.fixture_uuid_4874(200)),'Ideas exact ticket check');
DO $$ BEGIN
 PERFORM public.studio_recovery_gate_finish_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101),'verified_handoff',repeat('a',64));
 RAISE EXCEPTION 'premature invocation settlement unexpectedly succeeded';
 EXCEPTION WHEN SQLSTATE '55000' THEN NULL;
END $$;
SELECT public.assert_4874(public.studio_recovery_operation_begin_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(201),public.fixture_uuid_4874(501),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),1,'production_fanout',public.fixture_uuid_4874(701)),'Production separate family fanout');
SELECT public.assert_4874(NOT public.studio_recovery_operation_begin_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(202),public.fixture_uuid_4874(502),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),1,'production_stage_resume',public.fixture_uuid_4874(702)),'fanout blocks sibling operation');
SELECT public.assert_4874(public.studio_recovery_operation_finish_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(201),'verified_handoff',repeat('b',64)),'exact fanout settlement');
SELECT public.assert_4874(NOT public.studio_recovery_operation_begin_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(203),public.fixture_uuid_4874(501),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),1,'production_fanout',public.fixture_uuid_4874(701)),'same native operation replay denied');
SELECT public.assert_4874(public.studio_recovery_operation_begin_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(203),public.fixture_uuid_4874(501),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),1,'production_stage_resume',public.fixture_uuid_4874(701)),'first sibling stage');
SELECT public.assert_4874(public.studio_recovery_operation_begin_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(202),public.fixture_uuid_4874(502),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),1,'production_stage_resume',public.fixture_uuid_4874(702)),'second independent sibling stage');
RESET ROLE;
-- Explicit failure arrives after old admission; re-check blocks old owner and
-- Failed must not race the ambiguous existing operation.
UPDATE studio_recovery_4874.canonical_case_fixture SET lifecycle='failed',revision=2,native_claim_id=public.fixture_uuid_4874(703) WHERE entity_id=public.fixture_uuid_4874(501);
SET ROLE service_role;
SELECT public.assert_4874(NOT public.studio_recovery_operation_check_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(203)),'new Failed state fences old check');
SELECT public.assert_4874(NOT public.studio_recovery_operation_begin_4874('failed','legacy',1,public.fixture_uuid_4874(103),public.fixture_uuid_4874(204),public.fixture_uuid_4874(501),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),2,'failed_stage_reconcile',public.fixture_uuid_4874(703)),'Failed cannot race old ambiguous ticket');
SELECT public.assert_4874(NOT public.studio_recovery_operation_finish_4874('failed','legacy',1,public.fixture_uuid_4874(103),public.fixture_uuid_4874(203),'verified_handoff',repeat('c',64)),'wrong invocation cannot settle');
SELECT public.assert_4874(public.studio_recovery_operation_finish_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(203),'reconciled_no_execution',repeat('c',64)),'old exact ticket reconciled');
SELECT public.assert_4874(NOT public.studio_recovery_operation_begin_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(204),public.fixture_uuid_4874(501),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),2,'production_stage_resume',public.fixture_uuid_4874(703)),'Production cannot reacquire explicit Failed');
SELECT public.assert_4874(public.studio_recovery_operation_begin_4874('failed','legacy',1,public.fixture_uuid_4874(103),public.fixture_uuid_4874(204),public.fixture_uuid_4874(501),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),2,'failed_stage_reconcile',public.fixture_uuid_4874(703)),'Failed obtains exact independent sibling after reconciliation');
SELECT public.assert_4874(public.studio_recovery_operation_check_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(202)),'unrelated sibling remains valid');
RESET ROLE;
UPDATE studio_recovery_4874.canonical_case_fixture SET held=true WHERE entity_id=public.fixture_uuid_4874(502);
UPDATE studio_recovery_4874.canonical_case_fixture SET native_claim_active=false WHERE entity_id=public.fixture_uuid_4874(500);
SET ROLE service_role;
SELECT public.assert_4874(NOT public.studio_recovery_operation_check_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(202)),'hold fences next action after admission');
SELECT public.assert_4874(NOT public.studio_recovery_operation_check_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101),public.fixture_uuid_4874(200)),'native lease lost fences next action');
SELECT public.assert_4874(NOT public.studio_recovery_operation_finish_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101),public.fixture_uuid_4874(200),'ambiguous',repeat('e',64)),'ambiguous ticket cannot settle');
SELECT public.assert_4874(public.studio_recovery_operation_finish_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101),public.fixture_uuid_4874(200),'verified_handoff',repeat('e',64)),'exact prior operation can settle despite lost native claim');
SELECT public.assert_4874(public.studio_recovery_operation_finish_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),public.fixture_uuid_4874(202),'reconciled_no_execution',repeat('f',64)),'held sibling reconciled');
SELECT public.assert_4874(public.studio_recovery_operation_finish_4874('failed','legacy',1,public.fixture_uuid_4874(103),public.fixture_uuid_4874(204),'verified_handoff',repeat('1',64)),'failure reconciled');
SELECT public.assert_4874(public.studio_recovery_gate_finish_4874('asset_ready_ideas','recovery',10,public.fixture_uuid_4874(101),'verified_handoff',repeat('2',64)),'Ideas outer invocation now settles');
SELECT public.assert_4874(public.studio_recovery_gate_finish_4874('stuck_production','legacy',1,public.fixture_uuid_4874(102),'verified_handoff',repeat('3',64)),'Production outer invocation now settles');
SELECT public.assert_4874(public.studio_recovery_gate_finish_4874('failed','legacy',1,public.fixture_uuid_4874(103),'verified_handoff',repeat('4',64)),'Failed invocation settles');
RESET ROLE;
UPDATE studio_recovery_4874.canonical_case_fixture SET lifecycle='approved',revision=3,native_claim_id=public.fixture_uuid_4874(704) WHERE entity_id=public.fixture_uuid_4874(501);
SET ROLE service_role;
SELECT public.assert_4874(public.studio_recovery_operation_begin_4874('past_due','legacy',1,public.fixture_uuid_4874(104),public.fixture_uuid_4874(205),public.fixture_uuid_4874(501),public.fixture_uuid_4874(401),public.fixture_uuid_4874(600),3,'approved_booking_reconcile',public.fixture_uuid_4874(704)),'Past Due scope approved fixture only');
SELECT public.assert_4874(public.studio_recovery_operation_finish_4874('past_due','legacy',1,public.fixture_uuid_4874(104),public.fixture_uuid_4874(205),'verified_handoff',repeat('5',64)),'Past Due fixture reconciled');
SELECT public.assert_4874(public.studio_recovery_gate_finish_4874('past_due','legacy',1,public.fixture_uuid_4874(104),'verified_handoff',repeat('6',64)),'Past Due invocation settles');
RESET ROLE;
SELECT public.assert_4874((SELECT count(*)=0 FROM studio_recovery_4874.operation_ticket WHERE settled_at IS NULL),'all exact tickets settled');
SELECT 'operation scope, native claim binding, revision, sibling/family ownership and Failed precedence passed' AS result;
