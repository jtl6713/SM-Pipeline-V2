"""Hermetic lost acknowledgement and isolated shared-render contracts."""
from copy import deepcopy
import unittest
from render.scoped_mix_4324 import KEY, launch_scoped_mix, isolated, attached_binding

REV = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
ID = "rec11111111111111"
JOB = "job-20261207123456-aaaaaaaa-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"


class FakeRenderer:
    def __init__(self):
        self.calls = []
        self.lose_ack = True

    def selected_photo_admission_ready(self):
        return True

    def post_selected_photo_render(self, body, claim):
        self.calls.append((deepcopy(body), claim))
        if self.lose_ack:
            self.lose_ack = False
            raise TimeoutError("lost acknowledgement after acceptance")
        return {"jobId": JOB, "statusUrl": "http://127.0.0.1:3333/status/" + JOB,
                "renderUrl": "http://127.0.0.1:3333/out/managed-v1-" + JOB + "-" + "c"*32 + ".mp4"}


class ScopedMixTests(unittest.TestCase):
    def setUp(self):
        self.row = {"id": "uuid", "airtable_record_id": ID, "render_status": "Ready for Render",
                    "do_not_publish": True, "publish_hold_source": "factory-scoped-mix-4324",
                    "publish_status": "Not Ready", "auto_publish_enabled": False,
                    "output_filename": "studio-mix.mp4", "error_messages": {KEY: {"revision_id": REV, "state": "accepted"}}}
        self.receipt = {"revision_id": REV, "output_id": "uuid", "output_record_id": ID, "state": "accepted",
                        "mix": {"music": .5, "ducked": .1, "voice": .8, "ducking": True, "fade": 6}}
        self.payload = {"filename": "studio-mix.mp4", "music": {"url": "test-music"},
                        "voiceover": {"url": "test-voice", "volume": 1}}
        self.renderer = FakeRenderer()
        self.phases = []

    def output(self):
        return {"id": ID, "fields": deepcopy(self.row["error_messages"])}

    def commit(self, _client, revision, row, phase, payload, response=None):
        assert revision == REV and row == self.row
        self.phases.append(phase)
        if phase == "claim":
            self.receipt.update(state="claimed", payload=deepcopy(payload))
            self.row["error_messages"][KEY]["state"] = "claimed"
        elif phase == "attach":
            assert payload == self.receipt["payload"] and response["jobId"] == JOB
            self.receipt.update(state="attached", job_id=JOB)
            self.row.update(remotion_job_id=JOB, render_status="Rendering")
            self.row["error_messages"][KEY].update(state="attached", job_id=JOB)

    def launch(self, payload=None):
        return launch_scoped_mix(None, self.renderer, self.output(), payload,
                                 rest_output=lambda *_: deepcopy(self.row),
                                 rest_receipt=lambda *_: deepcopy(self.receipt), commit=self.commit)

    def test_lost_provider_ack_reuses_same_claim_and_payload(self):
        assert not self.launch(self.payload)["processed"]
        assert self.phases == ["claim"]
        assert self.receipt["state"] == "claimed"
        assert self.launch()["processed"]
        assert self.phases == ["claim", "attach"]
        assert self.renderer.calls[0] == self.renderer.calls[1]
        assert self.renderer.calls[1][0]["music"]["duckingMultiplier"] == .2
        assert self.renderer.calls[1][0]["voiceover"]["volume"] == .8
        assert not self.launch()["processed"]
        assert len(self.renderer.calls) == 2

    def test_wrong_owner_or_released_hold_never_calls_provider(self):
        self.row["do_not_publish"] = False
        assert not self.launch(self.payload)["processed"]
        self.row["do_not_publish"] = True
        self.receipt["output_id"] = "wrong"
        assert not self.launch(self.payload)["processed"]
        assert not self.renderer.calls

    def test_attached_binding_requires_exact_receipt_and_hold(self):
        status = "http://127.0.0.1:3333/status/" + JOB
        url = "http://127.0.0.1:3333/out/managed-v1-" + JOB + "-" + "c"*32 + ".mp4"
        self.row.update(remotion_job_id=JOB, remotion_props=self.payload)
        self.row["error_messages"].update(Remotion_Status_URL=status, Render_Server_URL=url)
        self.row["error_messages"][KEY].update(state="attached",job_id=JOB)
        self.receipt.update(state="attached",job_id=JOB,status_url=status,payload=self.payload)
        read_output=lambda *_: deepcopy(self.row)
        read_receipt=lambda *_: deepcopy(self.receipt)
        # Provider binding must preserve the original claim and job.
        binding=attached_binding(None,self.output(),JOB,status,rest_output=read_output,rest_receipt=read_receipt)
        assert binding["claim_id"]==REV and binding["render_url"]==url
        self.row["do_not_publish"]=False
        with self.assertRaisesRegex(RuntimeError,"authority conflicts"):
            attached_binding(None,self.output(),JOB,status,rest_output=read_output,rest_receipt=read_receipt)

    def test_selected_story_remix_uses_exact_old_props_and_new_claim(self):
        identity = {"selected_ids": ["recAAAAAAAAAAAAAA"], "selection_revision": "old"}
        old_props = {**self.payload, "filename": "studio-old.mp4",
                     "selected_photo_render_identity": identity,
                     "studio_selected_photo_admission_v1": {"claim_id": "old"},
                     "clips": [{"src": "exact-photo", "durationFrames": 300}],
                     "durationInFrames": 300, "voiceover": {"url": "exact-voice", "volume": 1}}
        self.row.update(studio_output_type="Story", selected_assets={"selected_photo_render_identity": identity})
        self.row["error_messages"][KEY].update(source_identity=identity, previous_claim_id="old")
        self.receipt["source_snapshot"] = {"identity": identity, "props": deepcopy(old_props), "prior_claim_id": "old"}
        assert not self.launch({"filename":"studio-mix.mp4", "clips":[]})["processed"]
        assert self.receipt["state"] == "claimed"
        assert self.launch()["processed"]
        body, claim = self.renderer.calls[-1]
        assert claim == REV
        assert body["clips"] == old_props["clips"]
        assert body["voiceover"]["url"] == "exact-voice"
        assert body["voiceover"]["volume"] == .8
        assert body["music"]["volume"] == .5
        assert body["filename"] == "studio-mix.mp4"
        assert "studio_selected_photo_admission_v1" not in body
        assert body["selected_photo_render_identity"] == identity
        assert self.renderer.calls[0] == self.renderer.calls[1]
        assert self.receipt["source_snapshot"]["props"] == old_props

    def test_selected_story_remix_fences_mismatched_or_live_prior_source(self):
        identity = {"selected_ids": ["recAAAAAAAAAAAAAA"]}
        self.row.update(studio_output_type="Story", selected_assets={"selected_photo_render_identity": identity})
        self.row["error_messages"][KEY].update(source_identity=identity, previous_claim_id="old")
        self.receipt["source_snapshot"] = {"identity": identity, "props": {**self.payload, "selected_photo_render_identity": identity}, "prior_claim_id": "old"}
        self.row["error_messages"]["Studio_Selected_Photo_Render_Claim"] = {"claim_id":"old"}
        assert not self.launch()["processed"]
        del self.row["error_messages"]["Studio_Selected_Photo_Render_Claim"]
        self.row["selected_assets"]["selected_photo_render_identity"] = {"selected_ids":["different"]}
        assert not self.launch()["processed"]
        assert not self.renderer.calls

    def test_corrective_remix_frozen_body_and_lost_ack(self):
        body = {**self.payload, "clips": [{"src": "canonical-master", "durationFrames": 900}], "durationInFrames": 900}
        selection = {"selected_clips": [{"id": "same-source"}]}
        self.row.update(selected_assets=selection, render_clip_list=body["clips"], render_total_frames=900,
                        studio_effective_voiceover_mode="Yes", studio_effective_background_music_mode="Yes")
        self.row["error_messages"][KEY]["corrective"] = True
        self.receipt.update(actor="operator", previous_job="old-render")
        self.receipt["mix"]["corrective"] = {"selected_assets": deepcopy(selection), "plan": {
            "revision_id": REV, "output_record_id": ID, "expected_job_id": "old-render", "actor": "operator",
            "required_audio": {"music": True, "voiceover": True}, "payload": deepcopy(body)}}
        assert not self.launch({"filename": "tampered.mp4"})["processed"]
        assert self.receipt["state"] == "claimed"
        assert self.launch()["processed"]
        assert self.renderer.calls == [(body, REV), (body, REV)]
        assert isolated(self.output())

    def test_corrective_remix_refuses_changed_source_or_audio(self):
        body = {**self.payload, "clips": [{"src": "canonical-master"}], "durationInFrames": 900}
        self.row.update(selected_assets={"selected_clips": []}, render_clip_list=body["clips"], render_total_frames=900,
                        studio_effective_voiceover_mode="No", studio_effective_background_music_mode="Yes")
        self.row["error_messages"][KEY]["corrective"] = True
        self.receipt.update(actor="operator", previous_job="old-render")
        self.receipt["mix"]["corrective"] = {"selected_assets": deepcopy(self.row["selected_assets"]), "plan": {
            "revision_id": REV, "output_record_id": ID, "expected_job_id": "old-render", "actor": "operator",
            "required_audio": {"music": True, "voiceover": True}, "payload": body}}
        assert not self.launch()["processed"]
        assert not self.renderer.calls

    def test_completed_revision_stays_isolated_from_old_shared_plans(self):
        from studio_produce.shared_render import is_shared_render_eligible, propagate_render_result
        output = {"id": ID, "fields": {"Aspect_Ratio": "9:16", "Studio_Output_Type": "Reel",
                   "Render_Status": "Rendered", "Composition_ID": "studio", KEY: {"revision_id": REV, "state": "completed"}}}
        assert isolated(output)
        assert not is_shared_render_eligible(output)
        class Client:
            def get_record(self, *_):
                return output
            def update_record(self, *_args, **_kwargs):
                raise AssertionError("shared plan may not mutate isolated output")
        sibling = {"id": "rec22222222222222", "fields": {}}
        assert propagate_render_result(Client(), output, [sibling["id"]]) == []
        assert propagate_render_result(Client(), sibling, [output["id"]]) == []


if __name__ == "__main__":
    unittest.main()
