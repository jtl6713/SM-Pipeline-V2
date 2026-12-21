import unittest
from unittest.mock import Mock
from render.remotion_client import RemotionClient


class RenderCapacityContractTest(unittest.TestCase):
    def setUp(self):
        self.client = RemotionClient("http://127.0.0.1:3333")
        self.client.get_health = Mock()

    def test_missing_health_is_not_idle(self):
        self.client.get_health.side_effect = OSError("offline")
        self.assertTrue(self.client.slot_busy())
        self.client.get_health.side_effect = None
        self.client.get_health.return_value = {"ok": True}
        self.assertTrue(self.client.slot_busy())

    def test_legacy_preparing_counts_and_fence(self):
        h = {"ok": True, "remotionActiveRenders": 0}
        self.client.get_health.return_value = h
        self.assertEqual(self.client.available_slots(), 1)
        for extra in [{"remotionPreparingJobs": 1}, {"remotionQueuedRenders": 1},
                      {"admissionFence": {"activeAcceptedOperations": 1}},
                      {"admissionFence": {"admissionClosed": True}}]:
            self.client.get_health.return_value = {**h, **extra}
            self.assertTrue(self.client.slot_busy())

    def test_strict_trial(self):
        c = {"enabled": True, "version": 1, "configured": 3, "reserved": 1, "available": 2}
        self.client.get_health.return_value = {"ok": True, "remotionExecutionCapacity": c}
        self.assertEqual(self.client.available_slots(), 2)
        for patch in [{"available": 3}, {"available": -1}, {"available": "2"},
                      {"available": True}, {"configured": 4}, {"version": 2}]:
            self.client.get_health.return_value = {"ok": True, "remotionExecutionCapacity": {**c, **patch}}
            self.assertTrue(self.client.slot_busy())


if __name__ == "__main__":
    unittest.main()
