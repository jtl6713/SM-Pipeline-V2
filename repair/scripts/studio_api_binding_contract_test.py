from __future__ import annotations

import unittest

from studio_api_binding_contract import (
    CORE_BINDINGS,
    GOOGLE_DRIVE_OAUTH_BINDINGS,
    OPTIONAL_BINDINGS,
    RESERVATION_BINDINGS,
    assert_production_supabase_target,
    assert_live_contract,
    assert_qa_preview_binding,
    canonical_qa_preview_bucket,
    evaluate_bindings,
    historical_mae_manifest_values,
    validate_mae_profile_wave_release,
    validate_idea_mode_release,
)


class StudioApiBindingContractTest(unittest.TestCase):
    def legacy_core(self):
        return dict(CORE_BINDINGS)


    def test_canonical_qa_preview_bucket_and_preserved_studio_binding(self):
        upload = [{"name": "MEDIA", "type": "r2_bucket", "bucket_name": "render-previews"}]
        self.assertEqual(canonical_qa_preview_bucket(upload), "render-previews")
        for bad in ([], upload+upload, [{"type":"r2_bucket","bucket_name":""}]):
            with self.assertRaises(SystemExit):
                canonical_qa_preview_bucket(bad)
        got = dict(CORE_BINDINGS, **RESERVATION_BINDINGS)
        got["QA_RENDER_PREVIEWS"] = "r2_bucket"
        self.assertTrue(assert_live_contract(got)["ok"])
        got["QA_RENDER_PREVIEWS"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got)
        live = [{"name":"STUDIO_MEDIA","type":"r2_bucket","bucket_name":"studio-state"},
                {"name":"QA_RENDER_PREVIEWS","type":"r2_bucket","bucket_name":"render-previews"}]
        assert_qa_preview_binding(live, "render-previews", "studio-state")
        with self.assertRaises(SystemExit):
            assert_qa_preview_binding(live, "studio-state", "studio-state")
        with self.assertRaises(SystemExit):
            assert_qa_preview_binding(live[:1], "render-previews", "studio-state")

    def test_retired_airtable_ids_are_optional_and_types_still_checked(self):
        names = (
            "AIRTABLE_BASE_ID", "AIRTABLE_CONTENT_TABLE_ID", "AIRTABLE_IDEA_TABLE_ID",
            "AIRTABLE_MEDIA_TABLE_ID", "AIRTABLE_MUSIC_VIEW_ID", "AIRTABLE_OUTPUT_TABLE_ID",
        )
        self.assertTrue(all(name not in CORE_BINDINGS for name in names))
        self.assertTrue(all(OPTIONAL_BINDINGS[name] == "plain_text" for name in names))
        got = dict(CORE_BINDINGS)
        got.update(RESERVATION_BINDINGS)
        self.assertTrue(assert_live_contract(got, "post-retirement")["ok"])
        got.update({name: "plain_text" for name in names})
        self.assertTrue(assert_live_contract(got, "transitional")["ok"])
        got["AIRTABLE_BASE_ID"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "wrong type")

    def test_production_target_requires_approved_supabase_ref(self):
        good = "p" * 20
        self.assertEqual(assert_production_supabase_target(f"https://{good}.supabase.co", good), good)
        self.assertEqual(
            assert_production_supabase_target(
                "https://vkwvscgisqsbuwagdvtb.supabase.co",
                "vkwvscgisqsbuwagdvtb",
            ),
            "vkwvscgisqsbuwagdvtb",
        )
        for ref in (None, "", "bad", "yxhfaksetrxdezoodibq"):
            with self.subTest(ref=ref), self.assertRaises(SystemExit):
                assert_production_supabase_target(f"https://{good}.supabase.co", ref)
        for url in (
            f"https://{'q'*20}.supabase.co", f"http://{good}.supabase.co",
            f"https://{good}.supabase.co.other.test",
            f"https://{good}.supabase.co/rest/v1",
            f"https://{good}.supabase.co/?key=abc",
        ):
            with self.subTest(url=url), self.assertRaises(SystemExit):
                assert_production_supabase_target(url, good)

    def test_default_contract_requires_reservation_bindings(self):
        result = evaluate_bindings(self.legacy_core())
        self.assertFalse(result["ok"])
        self.assertEqual(result["reservation_missing"], RESERVATION_BINDINGS)

    def test_bootstrap_allows_both_reservation_bindings_to_be_absent(self):
        result = assert_live_contract(
            self.legacy_core(),
            "bootstrap",
            allow_reservation_absent=True,
        )
        self.assertTrue(result["ok"])
        self.assertTrue(result["reservation_bootstrap_absent"])

    def test_bootstrap_never_allows_partial_reservation_contract(self):
        partial = self.legacy_core()
        partial["STUDIO_SCHEDULE_RESERVATION_AUTHORITY_ENABLED"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(
                partial,
                "partial bootstrap",
                allow_reservation_absent=True,
            )

    def test_postbootstrap_contract_requires_exact_types(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        result = assert_live_contract(got, "postbootstrap")
        self.assertTrue(result["ok"])
        self.assertTrue(result["reservation_ok"])
        self.assertFalse(result["reservation_bootstrap_absent"])

    def test_scoped_scheduling_allowlist_is_approved_plain_text_only(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["STUDIO_SCHEDULE_RESERVATION_LANE_ALLOWLIST"] = "plain_text"
        result = assert_live_contract(got, "one scoped scheduling lane")
        self.assertTrue(result["ok"])
        self.assertTrue(result["optional_present"]["STUDIO_SCHEDULE_RESERVATION_LANE_ALLOWLIST"])

        got["STUDIO_SCHEDULE_RESERVATION_LANE_ALLOWLIST"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "wrong scheduling allowlist binding type")

    def test_publication_recovery_bindings_are_exact_type_allowlisted(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        names = (
            "PUBLICATION_RECONCILIATION_SCAN_ENABLED",
            "PUBLICATION_RECONCILIATION_ENABLED",
            "PUBLICATION_RECONCILIATION_BOUNDED_ENABLED",
            "PUBLICATION_RECONCILIATION_CANARY_RECORD",
            "PUBLICATION_RECONCILIATION_BATCH_SIZE",
            "PUBLICATION_RECONCILIATION_INTERVAL_MINUTES",
            "PUBLICATION_RECONCILIATION_COOLDOWN_MINUTES",
            "PUBLICATION_RECONCILIATION_MAX_ATTEMPTS",
        )
        for name in names:
            got[name] = "plain_text"
        self.assertTrue(assert_live_contract(got, "guarded autonomous recovery")["ok"])
        got["PUBLICATION_RECONCILIATION_ENABLED"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "wrong recovery gate binding type")
        got["PUBLICATION_RECONCILIATION_UNSAFE_BYPASS"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unauthorized recovery binding")

    def test_exact_chicago_review_secret_bindings_are_type_allowlisted_only(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        pilot_names = (
            "RENDERING_REVIEW_ENROLL_WRITES_ENABLED",
            "RENDERING_REVIEW_MANUAL_ADMISSION_ENABLED",
            "RENDERING_REVIEW_INTEGRATION_VERIFIED",
            "RENDERING_REVIEW_SCHEDULER_VACATE_VERIFIED",
            "RENDERING_REVIEW_EXACT_OUTPUT_ID",
            "RENDERING_REVIEW_RENDER_JOB_SHARED_SECRET",
            "RENDERING_REVIEW_DISPATCH_SHARED_SECRET",
            "RENDERING_REVIEW_REMOTION_BASE_URL",
        )
        got.update({name: "secret_text" for name in pilot_names})
        self.assertTrue(assert_live_contract(got, "single Reel canary")["ok"])
        got["RENDERING_REVIEW_EXACT_OUTPUT_ID"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "wrong pilot binding type")
        got["RENDERING_REVIEW_UNSAFE_BYPASS"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unapproved pilot binding")

    def test_durable_i1_activation_secret_is_preserved_with_exact_type(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        self.assertTrue(assert_live_contract(got, "durable I1 absent")["ok"])
        got["STUDIO_I1_DURABLE_JOBS"] = "secret_text"
        result = assert_live_contract(got, "durable I1 enabled")
        self.assertTrue(result["ok"])
        self.assertTrue(result["optional_present"]["STUDIO_I1_DURABLE_JOBS"])

        got["STUDIO_I1_DURABLE_JOBS"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "durable I1 must remain secret")
        del got["STUDIO_I1_DURABLE_JOBS"]
        got["STUDIO_I1_DURABLE_JOBS_UNSAFE"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unexpected I1 binding")

    def test_google_drive_oauth_tuple_is_exact_and_all_or_none(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        absent = assert_live_contract(got, "initial provisioning pending")
        self.assertFalse(absent["google_drive_oauth_ready"])
        self.assertEqual(absent["google_drive_oauth_missing"], {})
        for name in GOOGLE_DRIVE_OAUTH_BINDINGS:
            with self.subTest(name=name):
                partial = dict(got, **{name: "secret_text"})
                with self.assertRaises(SystemExit):
                    assert_live_contract(partial, "partial Google OAuth tuple")
        got.update(GOOGLE_DRIVE_OAUTH_BINDINGS)
        self.assertTrue(assert_live_contract(got, "provisioned")["google_drive_oauth_ready"])
        for name in GOOGLE_DRIVE_OAUTH_BINDINGS:
            with self.subTest(name=name):
                invalid = dict(got, **{name: "plain_text"})
                with self.assertRaises(SystemExit):
                    assert_live_contract(invalid, "Google credentials must be secret_text")
        got["GOOGLE_DRIVE_OAUTH_UNSAFE"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unknown Google binding")

    def test_dedicated_video_key_is_optional_secret_and_cannot_replace_narration(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["ELEVENLABS_API_KEY"] = "secret_text"
        self.assertTrue(assert_live_contract(got, "tts only")["ok"])
        got["ELEVENLABS_VIDEO_API_KEY"] = "secret_text"
        result = assert_live_contract(got, "separate video key")
        self.assertTrue(result["ok"])
        self.assertTrue(result["optional_present"]["ELEVENLABS_API_KEY"])
        self.assertTrue(result["optional_present"]["ELEVENLABS_VIDEO_API_KEY"])
        got["ELEVENLABS_VIDEO_API_KEY"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "video key must be secret_text")
        got.pop("ELEVENLABS_VIDEO_API_KEY")
        got["ELEVENLABS_VIDEO_API_KEY_UNSAFE"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "arbitrary video API secret name rejected")

    def test_restricted_video_canary_price_bindings_are_optional_secrets_only(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["ELEVENLABS_API_KEY"] = "secret_text"
        got["ELEVENLABS_VIDEO_API_KEY"] = "secret_text"
        for name in (
            "STUDIO_ELEVENLABS_VIDEO_PRICE_REVIEWED_AT",
            "STUDIO_ELEVENLABS_VIDEO_CREDITS_4S_720P_9X16",
        ):
            got[name] = "secret_text"
        self.assertTrue(assert_live_contract(got, "reviewed video price only")["ok"])
        for name in (
            "STUDIO_ELEVENLABS_VIDEO_PRICE_REVIEWED_AT",
            "STUDIO_ELEVENLABS_VIDEO_CREDITS_4S_720P_9X16",
        ):
            self.assertTrue(assert_live_contract(got)["optional_present"][name])
            got[name] = "plain_text"
            with self.assertRaises(SystemExit):
                assert_live_contract(got, "never leak reviewed video price binding")
            got[name] = "secret_text"
        got["STUDIO_ELEVENLABS_VIDEO_ENABLED"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unreviewed paid enablement blocked")

    def test_operator_video_canary_flags_are_exact_plain_text_bindings_only(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        names = (
            "STUDIO_ELEVENLABS_VIDEO_ENABLED",
            "STUDIO_ELEVENLABS_VIDEO_RIGHTS_VERIFIED",
            "STUDIO_ELEVENLABS_VIDEO_WATERMARK_VERIFIED",
        )
        # Never invent an enabled flag during deploy: all three are optional.
        self.assertTrue(assert_live_contract(got, "video flags absent")["ok"])
        for name in names:
            got[name] = "plain_text"
        approved = assert_live_contract(got, "operator verified video flags")
        self.assertTrue(approved["ok"])
        for name in names:
            self.assertTrue(approved["optional_present"][name])
            got[name] = "secret_text"
            with self.assertRaises(SystemExit):
                assert_live_contract(got, "wrong video flag type rejected")
            got[name] = "plain_text"
        got["STUDIO_ELEVENLABS_VIDEO_UNREVIEWED_OPTION"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unknown video config stays blocked")

    def test_b2_content_list_read_flag_is_optional_secret_only(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        self.assertTrue(assert_live_contract(got, "B2 flag absent")["ok"])
        got["STUDIO_CONTENT_READ_SOURCE"] = "secret_text"
        result = assert_live_contract(got, "B2 flag present")
        self.assertTrue(result["ok"])
        self.assertTrue(result["optional_present"]["STUDIO_CONTENT_READ_SOURCE"])
        got["STUDIO_CONTENT_READ_SOURCE"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "B2 flag type mismatch")
        got.pop("STUDIO_CONTENT_READ_SOURCE")
        got["STUDIO_CONTENT_READ_SOURCE_BYPASS"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unknown B2 flag")

    def test_b3_factory_ops_read_flag_is_optional_secret_and_keeps_b2(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["STUDIO_CONTENT_READ_SOURCE"] = "secret_text"
        self.assertTrue(assert_live_contract(got, "B3 flag absent")["ok"])
        got["STUDIO_FACTORY_OPS_READ_SOURCE"] = "secret_text"
        result = assert_live_contract(got, "B3 flag present")
        self.assertTrue(result["ok"])
        self.assertTrue(result["optional_present"]["STUDIO_CONTENT_READ_SOURCE"])
        self.assertTrue(result["optional_present"]["STUDIO_FACTORY_OPS_READ_SOURCE"])
        got["STUDIO_FACTORY_OPS_READ_SOURCE"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "B3 flag type mismatch")
        got.pop("STUDIO_FACTORY_OPS_READ_SOURCE")
        got["STUDIO_FACTORY_OPS_READ_SOURCE_BYPASS"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unknown B3 flag")

    def test_home_read_flag_is_optional_secret_and_keeps_earlier_flags(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["STUDIO_CONTENT_READ_SOURCE"] = "secret_text"
        got["STUDIO_FACTORY_OPS_READ_SOURCE"] = "secret_text"
        self.assertTrue(assert_live_contract(got, "Home flag absent")["ok"])
        got["STUDIO_HOME_READ_SOURCE"] = "secret_text"
        result = assert_live_contract(got, "Home flag present")
        self.assertTrue(result["ok"])
        self.assertTrue(result["optional_present"]["STUDIO_CONTENT_READ_SOURCE"])
        self.assertTrue(result["optional_present"]["STUDIO_FACTORY_OPS_READ_SOURCE"])
        self.assertTrue(result["optional_present"]["STUDIO_HOME_READ_SOURCE"])
        got["STUDIO_HOME_READ_SOURCE"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "Home flag type mismatch")
        got.pop("STUDIO_HOME_READ_SOURCE")
        got["STUDIO_HOME_READ_SOURCE_BYPASS"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unknown Home flag")

    def test_write_source_flag_is_optional_secret_and_keeps_read_flags(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["STUDIO_CONTENT_READ_SOURCE"] = "secret_text"
        got["STUDIO_FACTORY_OPS_READ_SOURCE"] = "secret_text"
        got["STUDIO_HOME_READ_SOURCE"] = "secret_text"
        self.assertTrue(assert_live_contract(got, "write source absent")["ok"])
        got["STUDIO_WRITE_SOURCE"] = "secret_text"
        result = assert_live_contract(got, "write source present")
        self.assertTrue(result["ok"])
        self.assertTrue(result["optional_present"]["STUDIO_WRITE_SOURCE"])
        self.assertTrue(result["optional_present"]["STUDIO_HOME_READ_SOURCE"])
        got["STUDIO_WRITE_SOURCE"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "write source type mismatch")
        got.pop("STUDIO_WRITE_SOURCE")
        got["STUDIO_WRITE_SOURCE_BYPASS"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unknown write source flag")

    def test_phase6_write_source_flag_is_optional_secret_and_keeps_write_source(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["STUDIO_CONTENT_READ_SOURCE"] = "secret_text"
        got["STUDIO_FACTORY_OPS_READ_SOURCE"] = "secret_text"
        got["STUDIO_HOME_READ_SOURCE"] = "secret_text"
        got["STUDIO_WRITE_SOURCE"] = "secret_text"
        self.assertTrue(assert_live_contract(got, "phase6 write source absent")["ok"])
        got["STUDIO_PHASE6_WRITE_SOURCE"] = "secret_text"
        result = assert_live_contract(got, "phase6 write source present")
        self.assertTrue(result["ok"])
        self.assertTrue(result["optional_present"]["STUDIO_PHASE6_WRITE_SOURCE"])
        self.assertTrue(result["optional_present"]["STUDIO_WRITE_SOURCE"])
        got["STUDIO_PHASE6_WRITE_SOURCE"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "phase6 write source type mismatch")
        got.pop("STUDIO_PHASE6_WRITE_SOURCE")
        got["STUDIO_PHASE6_WRITE_SOURCE_BYPASS"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unknown phase6 write source flag")

    def test_music_read_flag_is_optional_secret_and_keeps_earlier_flags(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["STUDIO_CONTENT_READ_SOURCE"] = "secret_text"
        got["STUDIO_FACTORY_OPS_READ_SOURCE"] = "secret_text"
        got["STUDIO_HOME_READ_SOURCE"] = "secret_text"
        got["STUDIO_WRITE_SOURCE"] = "secret_text"
        self.assertTrue(assert_live_contract(got, "Music flag absent")["ok"])
        got["STUDIO_MUSIC_READ_SOURCE"] = "secret_text"
        result = assert_live_contract(got, "Music flag present")
        self.assertTrue(result["ok"])
        self.assertTrue(result["optional_present"]["STUDIO_MUSIC_READ_SOURCE"])
        self.assertTrue(result["optional_present"]["STUDIO_HOME_READ_SOURCE"])
        self.assertTrue(result["optional_present"]["STUDIO_WRITE_SOURCE"])
        got["STUDIO_MUSIC_READ_SOURCE"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "Music flag type mismatch")
        got.pop("STUDIO_MUSIC_READ_SOURCE")
        got["STUDIO_MUSIC_READ_SOURCE_BYPASS"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unknown Music flag")

    def test_auth_read_flag_is_optional_secret_and_defaults_absent(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["STUDIO_CONTENT_READ_SOURCE"] = "secret_text"
        got["STUDIO_FACTORY_OPS_READ_SOURCE"] = "secret_text"
        got["STUDIO_HOME_READ_SOURCE"] = "secret_text"
        got["STUDIO_MUSIC_READ_SOURCE"] = "secret_text"
        got["STUDIO_WRITE_SOURCE"] = "secret_text"
        self.assertTrue(assert_live_contract(got, "Auth flag absent")["ok"])
        got["STUDIO_AUTH_READ_SOURCE"] = "secret_text"
        result = assert_live_contract(got, "Auth flag present")
        self.assertTrue(result["ok"])
        self.assertTrue(result["optional_present"]["STUDIO_AUTH_READ_SOURCE"])
        got["STUDIO_AUTH_READ_SOURCE"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "Auth flag type mismatch")
        got.pop("STUDIO_AUTH_READ_SOURCE")
        got["STUDIO_AUTH_READ_SOURCE_BYPASS"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unknown Auth flag")

    def test_assets_read_flag_is_optional_secret_and_defaults_absent(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["STUDIO_CONTENT_READ_SOURCE"] = "secret_text"
        got["STUDIO_FACTORY_OPS_READ_SOURCE"] = "secret_text"
        got["STUDIO_HOME_READ_SOURCE"] = "secret_text"
        got["STUDIO_MUSIC_READ_SOURCE"] = "secret_text"
        got["STUDIO_AUTH_READ_SOURCE"] = "secret_text"
        got["STUDIO_WRITE_SOURCE"] = "secret_text"
        self.assertTrue(assert_live_contract(got, "Assets flag absent")["ok"])
        got["STUDIO_ASSETS_READ_SOURCE"] = "secret_text"
        result = assert_live_contract(got, "Assets flag present")
        self.assertTrue(result["ok"])
        self.assertTrue(result["optional_present"]["STUDIO_ASSETS_READ_SOURCE"])
        got["STUDIO_ASSETS_READ_SOURCE"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "Assets flag type mismatch")
        got.pop("STUDIO_ASSETS_READ_SOURCE")
        got["STUDIO_ASSETS_READ_SOURCE_BYPASS"] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unknown Assets flag")

    def test_unknown_scheduling_binding_is_still_rejected(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["STUDIO_SCHEDULE_RESERVATION_LANE_ALLOWLIST_UNSAFE"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unknown scheduling binding")

    def test_wrong_durable_object_type_fails(self):
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        got["STUDIO_SCHEDULE_RESERVATIONS"] = "service"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "wrong type")

    def test_historical_mae_binding_exact_type_and_manifest(self):
        name = "STUDIO_3096_HISTORICAL_MAE_ENABLED"
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        self.assertTrue(assert_live_contract(got, "before first deploy")["ok"])
        got[name] = "plain_text"
        self.assertTrue(assert_live_contract(got, "after first deploy")["ok"])
        got[name] = "secret_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "wrong historical binding type")
        got[name] = "plain_text"
        got[name + "_BYPASS"] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got, "unapproved historical binding")
        manifest = {"schema": "3096-historical-mae-release-v1",
                    "authorization_comment": "7264651050", "enabled": False}
        self.assertEqual(historical_mae_manifest_values(manifest), {name: "false"})
        self.assertEqual(historical_mae_manifest_values({**manifest, "enabled": True}), {name: "true"})
        for patch in ({"enabled": "false"}, {"enabled": 1}, {"schema": "unknown"},
                      {"authorization_comment": "unknown"}):
            with self.subTest(patch=patch), self.assertRaises(SystemExit):
                historical_mae_manifest_values({**manifest, **patch})

    def test_mae_profile_wave_source_and_exact_trial_manifest(self):
        name = "STUDIO_3159_MAE_PROFILE_WAVE_ENABLED"
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        self.assertTrue(assert_live_contract(got)["ok"])
        for binding in ("plain_text", "secret_text"):
            got[name] = binding
            with self.assertRaises(SystemExit):
                assert_live_contract(got)
        manifest = {"schema": "3159-mae-profile-wave-trial-v1",
                    "authorization_comment": "7319929759", "enabled": True}
        on = 'export const MAE_PROFILE_WAVE_RELEASE = Object.freeze({enabled:true,marker:"3159-mae-profile-wave-trial-on-v1"});'
        off = 'export const MAE_PROFILE_WAVE_RELEASE = Object.freeze({enabled:false,marker:"3159-mae-profile-wave-trial-off-v1"});'
        self.assertTrue(validate_mae_profile_wave_release(manifest, on))
        self.assertFalse(validate_mae_profile_wave_release({**manifest, "enabled": False}, off))
        for patch in ({"enabled": "true"}, {"enabled": 1}, {"schema": "unknown"},
                      {"authorization_comment": "unknown"}, {"max_batch": 20}, {"enabled": False}):
            with self.subTest(patch=patch), self.assertRaises(SystemExit):
                validate_mae_profile_wave_release({**manifest, **patch}, on)
        with self.assertRaises(SystemExit):
            validate_mae_profile_wave_release(manifest, off)

    def test_scoped_existing_idea_mode_release_does_not_consume_binding(self):
        name = "STUDIO_IDEA_MODE_TRANSITION"
        got = self.legacy_core()
        got.update(RESERVATION_BINDINGS)
        self.assertTrue(assert_live_contract(got)["ok"])
        got[name] = "plain_text"
        with self.assertRaises(SystemExit):
            assert_live_contract(got)
        manifest = {"schema": "3334-existing-idea-mode-v1", "enabled": True}
        source = "export const EXISTING_IDEA_MODE_RELEASE = true;"
        self.assertTrue(validate_idea_mode_release(manifest, source))
        with self.assertRaises(SystemExit):
            validate_idea_mode_release({**manifest, "enabled":False}, source)
        with self.assertRaises(SystemExit):
            validate_idea_mode_release({**manifest,"global_routing":True}, source)


if __name__ == "__main__":
    unittest.main()
