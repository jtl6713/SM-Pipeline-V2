"""Offline call budgets at the parked stamp dispatcher boundary."""
from unittest import TestCase
from unittest.mock import Mock, patch
from studio_produce import processor as p
from studio_produce import parked_stamp_recovery as parked
from studio_produce import prepared_parked_recovery as prepared
from studio_produce import wabash_native_recovery as wabash


class ParkedStampReads(TestCase):
    def setUp(self):
        self.governor = Mock()
        self.governor.enabled.return_value = True
        self.governor.circuit_open.return_value = False
        self.governor.producer_queue_state.return_value = "paused"
        self.parent, self.outputs = Mock(), Mock()
        self.reconcile, self.dispatch = Mock(), Mock()
        self.launch = Mock(side_effect=AssertionError("unexpected job"))
        self.load = Mock(return_value={"fields": {}})
        self.enterContext(patch.multiple(
            p, governor=self.governor, AirtableClient=Mock(), load_request=self.load,
            read_job=Mock(return_value={"step":"stamp","job_id":"existing"}),
            needs_selected_photo_acceptance=Mock(return_value=False),
            is_vibe_cut_notes=Mock(return_value=False), job_is_terminal=Mock(return_value=False),
            load_parent=self.parent, load_outputs=self.outputs, _launch=self.launch,
            reconcile_idle_parked_family=self.reconcile, _ensure_service_dispatcher=self.dispatch))
        for module in (prepared, wabash):
            self.enterContext(patch.object(module,"scoped_job",return_value=False))

    def test_ordinary_positive_and_refused_have_no_discarded_reads(self):
        for reason in ("canonical_candidate_refused","rearmed"):
            self.reconcile.return_value = reason
            result = p.start_job("recpiiBAAK7XfjEym")
            self.assertEqual(result["accepted"],reason=="rearmed")
            self.reconcile.assert_called_once_with("recpiiBAAK7XfjEym")
            self.reconcile.reset_mock()
            self.parent.assert_not_called()
            self.outputs.assert_not_called()
            self.assertEqual(self.dispatch.call_count,int(reason=="rearmed"))
        self.governor.rearm_parked_story_job.assert_not_called()

    def test_special_scope_still_reads_and_checks(self):
        key = next(iter(parked.SCOPE))
        with patch.object(parked,"committed_stamp_candidate",return_value=False) as check:
            self.assertFalse(p.start_job(key)["accepted"])
            check.assert_called_once()
        self.reconcile.assert_not_called()
        self.parent.assert_called_once()
        self.outputs.assert_called_once()
        self.dispatch.assert_not_called()

    def test_open_circuit_defers_without_database_reads(self):
        self.governor.circuit_open.return_value = True
        self.launch.side_effect = None
        self.launch.return_value = False
        self.assertTrue(p.start_job("recpiiBAAK7XfjEym")["deferred_due_to_database_circuit"])
        for fun in (self.load,self.parent,self.outputs,self.reconcile):
            fun.assert_not_called()
