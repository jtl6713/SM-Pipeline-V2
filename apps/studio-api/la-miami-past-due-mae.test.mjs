import test from "node:test";
import assert from "node:assert/strict";
import {
  LA_MIAMI_PAST_DUE_IDS,
  laMiamiPastDueMaeEvidence,
  laMiamiPastDueMaeQuery,
} from "./la-miami-past-due-mae.mjs";
import { scheduleMissClass } from "./ordinary-missing-reservation.mjs";

const NOW = Date.parse("2026-12-05T19:45:00.000Z");

function entry(n, overrides = {}) {
  const base = {
    6686: {
      profileId: "recF7UAn0LkMZZrWZ",
      profileUuid: "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
      record: { id: "recOYtHNRakWOu8ZT", fields: {} },
      row: {
        id: "bb4ed958-93ec-4712-9376-93b959bc0bf5",
        airtable_record_id: "recOYtHNRakWOu8ZT",
        output_number: 6686,
        platform: "Instagram",
        platform_output_type: "Instagram Reel",
        content_item_airtable_id: "recSqxmusuixEohFk",
        render_status: "Rendered",
        final_file_url: "https://drive.google.com/file/d/11C4hbr2-OimmaBKUe_HQRsv1eLlMIH8d/view",
        do_not_publish: false,
        auto_publish_enabled: true,
        publish_method: "Automated",
        review_status: "Approved",
        output_status: "Approved for Publishing",
        publish_status: "Ready to Schedule",
        scheduled_post_date: "2026-12-05T16:30:00.000Z",
        studio_scheduled_at: "2026-12-05T16:30:00.000Z",
        updated_at: "2026-11-21T04:08:16.272743+00",
        error_messages: {},
      },
    },
    6777: {
      profileId: "recF7UAn0LkMZZrWZ",
      profileUuid: "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
      record: { id: "recCoWqBGxvTPvZfm", fields: {
        Studio_Publish_Dispatch_Count: 1,
        Studio_Publish_Dispatch_At: "2026-10-19T23:18:13.699Z",
        Review_Decision_At: "2026-10-19T23:18:02.409Z",
      } },
      row: {
        id: "a3cf0c00-544e-4734-a3c7-7358753cbef3",
        airtable_record_id: "recCoWqBGxvTPvZfm",
        output_number: 6777,
        platform: "YouTube",
        platform_output_type: "YouTube Short",
        content_item_airtable_id: "recPkjvUJWKH6uQZr",
        render_status: "Rendered",
        final_file_url: "https://drive.google.com/file/d/13PxkiLrSM0UThGF-lMu-M_PiYSujTj4D/view",
        do_not_publish: false,
        auto_publish_enabled: true,
        publish_method: "Automated",
        review_status: "Approved",
        output_status: "Approved for Publishing",
        publish_status: "Ready to Schedule",
        scheduled_post_date: "2026-12-05T19:30:00.000Z",
        studio_scheduled_at: null,
        updated_at: "2026-10-19T21:58:39.043025+00",
        error_messages: {
          Studio_Publish_Dispatch_Count: 1,
          Studio_Publish_Dispatch_At: "2026-10-19T23:18:13.699Z",
          Review_Decision_At: "2026-10-19T23:18:02.409Z",
        },
      },
    },
    6325: {
      profileId: "recF7UAn0LkMZZrWZ",
      profileUuid: "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
      record: { id: "reczrPYhxyLKkip6k", fields: {
        Studio_Publish_Dispatch_Count: 2,
        Studio_Publish_Dispatch_At: "2026-12-05T19:43:25.723Z",
        Studio_Publish_Dispatch_Note: "target=AP1-IGS-POLL | webhook=ok | ap0=ok",
        Review_Decision_At: "2026-10-19T20:08:21.144Z",
        Publish_Attempt_Count: 1,
        IG_Story_Container_ID: "18130229137917943",
        IG_Story_Status: "Publishing",
      } },
      row: {
        id: "c6325a92-a1f2-4f0e-8aed-6853139564b3",
        airtable_record_id: "reczrPYhxyLKkip6k",
        output_number: 6325,
        platform: "Instagram",
        platform_output_type: "Instagram Story",
        content_item_airtable_id: "rec3AMY7MAQS5a9ai",
        render_status: "Rendered",
        final_file_url: "https://drive.google.com/file/d/1G3BomwYsALwUXE5oVaaxKL09HGb_h4XM/view",
        do_not_publish: false,
        auto_publish_enabled: true,
        publish_method: "Automated",
        review_status: "Approved",
        output_status: "Approved for Publishing",
        publish_status: "Ready to Publish",
        scheduled_post_date: "2026-12-05T19:40:00.000Z",
        studio_scheduled_at: "2026-12-05T19:40:00.000Z",
        updated_at: "2026-12-05T19:43:25.723Z",
        error_messages: {
          Studio_Publish_Dispatch_Count: 2,
          Studio_Publish_Dispatch_At: "2026-12-05T19:43:25.723Z",
          Studio_Publish_Dispatch_Note: "target=AP1-IGS-POLL | webhook=ok | ap0=ok",
          Review_Decision_At: "2026-10-19T20:08:21.144Z",
          Publish_Attempt_Count: 1,
          IG_Story_Container_ID: "18130229137917943",
          IG_Story_Status: "Publishing",
        },
      },
    },
    5988: {
      profileId: "recpNlNn6U6eq0M9r",
      profileUuid: "65e9071a-d2fd-4898-88a4-111bf8a3bfb5",
      record: { id: "recLKGQq64tzMfpEb", fields: {} },
      row: {
        id: "84244a92-a1f2-4f0e-8aed-6853139564b3",
        airtable_record_id: "recLKGQq64tzMfpEb",
        output_number: 5988,
        platform: "Facebook",
        platform_output_type: "Facebook Story",
        content_item_airtable_id: "recv3vjgrbPFIqdLL",
        render_status: "Rendered",
        final_file_url: "https://drive.google.com/file/d/1g6XsCbBn3Rs0NPxWnJs2iJaBHa4kjyY5/view",
        do_not_publish: false,
        auto_publish_enabled: true,
        publish_method: "Automated",
        review_status: "Approved",
        output_status: "Approved for Publishing",
        publish_status: "Ready to Schedule",
        scheduled_post_date: "2026-12-05T16:30:00.000Z",
        studio_scheduled_at: "2026-12-05T16:30:00.000Z",
        updated_at: "2026-11-21T04:08:16.272743+00",
        error_messages: {},
      },
    },
  }[n];
  return {
    ...base,
    ...overrides,
    row: { ...base.row, ...(overrides.row || {}) },
    record: { ...base.record, ...(overrides.record || {}), fields: { ...base.record.fields, ...(overrides.record?.fields || {}) } },
  };
}

test("exact force-refresh Past Due quartet is allowlisted", () => {
  assert.deepEqual([...LA_MIAMI_PAST_DUE_IDS], [
    "recOYtHNRakWOu8ZT",
    "recCoWqBGxvTPvZfm",
    "reczrPYhxyLKkip6k",
    "recLKGQq64tzMfpEb",
  ]);
  assert.ok(laMiamiPastDueMaeQuery(NOW).includes("reczrPYhxyLKkip6k"));
  assert.ok(laMiamiPastDueMaeQuery(NOW).includes("limit=4"));
});

test("LA 6686 / 6325 / YT 6777 / Miami 5988 pass schedule-only evidence", () => {
  for (const n of [6686, 6777, 6325, 5988]) {
    const evidence = laMiamiPastDueMaeEvidence(entry(n), NOW);
    assert.equal(evidence?.kind, "la_miami_allowlisted");
    assert.equal(scheduleMissClass(entry(n), NOW).kind, "la_miami_past_due_allowlist");
  }
  const scrub = laMiamiPastDueMaeEvidence(entry(6325), NOW);
  assert.equal(scrub.clear_stale_remotes, true);
  assert.equal(scrub.reset_publish_status, true);
});

test("remote scratch or drifted due fails closed", () => {
  assert.equal(laMiamiPastDueMaeEvidence(entry(6686, {
    row: { error_messages: { Platform_Media_ID: "x" } },
    record: { fields: { Platform_Media_ID: "x" } },
  }), NOW), null);
  assert.equal(laMiamiPastDueMaeEvidence(entry(6325, {
    row: { error_messages: {
      Studio_Publish_Dispatch_Count: 2,
      Studio_Publish_Dispatch_At: "2026-12-05T19:43:25.723Z",
      Studio_Publish_Dispatch_Note: "target=AP1-IGS-POLL | webhook=ok | ap0=ok",
      Review_Decision_At: "2026-10-19T20:08:21.144Z",
      Publish_Attempt_Count: 1,
      IG_Story_Container_ID: "other",
      IG_Story_Status: "Publishing",
    } },
    record: { fields: { IG_Story_Container_ID: "other", IG_Story_Status: "Publishing" } },
  }), NOW), null);
  assert.equal(laMiamiPastDueMaeEvidence(entry(6777, {
    row: { scheduled_post_date: "2026-12-06T19:30:00.000Z" },
  }), NOW), null);
  assert.equal(laMiamiPastDueMaeEvidence(entry(5988, {
    row: { scheduled_post_date: "2026-12-06T16:30:00.000Z" },
  }), Date.parse("2026-12-05T10:00:00.000Z")), null);
});
