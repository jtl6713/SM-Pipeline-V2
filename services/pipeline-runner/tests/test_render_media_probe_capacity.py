"""#4403: bounded encoded-media probes, never label capacity as corruption."""
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch, Mock

from render import media_quality as mq
from studio_produce import workload_governor as governor


class RenderMediaProbeCapacityTest(unittest.TestCase):
    def test_trial_requires_governor(self):
        with patch("render.concurrent_claim.trial_enabled",return_value=True), patch.object(governor,"enabled",return_value=False):
            with self.assertRaises(mq.MediaProbeDeferred):
                with mq._media_probe_slot():
                    self.fail("probe admitted without governor")

    def test_busy_slot_never_enters_probe(self):
        @contextmanager
        def busy(*args,**kwargs):
            self.assertEqual(args,("render_media_probe_4403",))
            self.assertEqual(kwargs,{"limit":1,"wait_seconds":0})
            raise governor.AdmissionDeferred("busy")
            yield
        with patch("render.concurrent_claim.trial_enabled",return_value=True), patch.object(governor,"enabled",return_value=True), patch.object(governor,"resource_slot",busy):
            with self.assertRaises(mq.MediaProbeDeferred):
                with mq._media_probe_slot():
                    self.fail("probe admitted while busy")

    def test_bounded_threads_and_release(self):
        events=[]
        @contextmanager
        def slot(*args,**kwargs):
            events.append("acquired")
            try:
                yield
            finally:
                events.append("released")
        with patch("render.concurrent_claim.trial_enabled",return_value=True), patch.object(governor,"enabled",return_value=True), patch.object(governor,"resource_slot",slot), patch.object(mq,"ffprobe_bin",return_value="ffprobe"), patch.object(mq,"ffmpeg_bin",return_value="ffmpeg"), patch.object(mq.subprocess,"run",side_effect=[Mock(returncode=0,stdout="{}"),Mock(returncode=0,stderr="max_volume: -3 dB\\nmean_volume: -12 dB")]) as run:
            with mq._media_probe_slot() as bounded:
                self.assertTrue(bounded)
                mq._probe_file(Path("fixture.mp4"),True,bounded=bounded)
                self.assertEqual(events,["acquired"])
            self.assertEqual(events,["acquired","released"])
            for call in run.call_args_list:
                args=call.args[0]
                self.assertEqual(args[args.index("-threads")+1],"1")
            self.assertIn("-filter_threads",run.call_args_list[1].args[0])

    def test_rollback_retains_legacy_behavior(self):
        with patch("render.concurrent_claim.trial_enabled",return_value=False), patch.object(governor,"resource_slot") as slot:
            with mq._media_probe_slot() as bounded:
                self.assertFalse(bounded)
            slot.assert_not_called()
