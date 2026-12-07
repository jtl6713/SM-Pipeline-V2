import test from "node:test";
import assert from "node:assert/strict";
import {
  TIKTOK_HANDOFF_HOME_PAST_DUE_IDS,
  TIKTOK_HANDOFF_HOME_HEAL_RECEIPT,
  tiktokHandoffHomeHealCandidate,
  tiktokHandoffHomeHealPatch,
  studioHealTikTokEmailedHandoffPastDue,
} from "./tiktok-emailed-handoff-home-heal.mjs";
import { isTikTokEmailedManualHandoff } from "./tiktok-emailed-handoff.mjs";
import { homeApprovedExceptionKind, homeOverdueDueAt } from "./profile-summary-classification.mjs";

const NOW = Date.parse("2026-12-05T19:35:00.000Z");

function row(overrides = {}) {
  return {
    airtable_record_id: "recy41joHL5enUn3H",
    output_number: 6305,
    platform: "TikTok",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    do_not_publish: false,
    test_run_id: null,
    published_at: null,
    platform_post_url: null,
    scheduled_post_date: "2026-12-05T19:30:00.000Z",
    tiktok_draft_status: "",
    error_messages: {
      TikTok_Draft_Email_Sent_At: "2026-12-05T19:18:07Z",
      TikTok_Draft_Publish_ID: "v_inbox_url~v2.7715901124204644365",
      Studio_Publish_Dispatch_Note: "held until 2026-12-05T19:30:00.000Z",
    },
    ...overrides,
  };
}

test("exact All-Profiles 1/1/1 cohort is allowlisted", () => {
  assert.deepEqual([...TIKTOK_HANDOFF_HOME_PAST_DUE_IDS], [
    "recy41joHL5enUn3H",
    "recT4W9doHsBnKJaq",
    "recHPhtzbEP1GXHYR",
    "reczA3N29efE1nfyt",
    "recs8l0MvYBsEhmn8",
  ]);
});

test("mojibake Draft Delivered status is a Home heal dirty candidate", () => {
  const mojibake = row({
    airtable_record_id: "reczA3N29efE1nfyt",
    output_number: 7227,
    tiktok_draft_status: "Draft Delivered \u00E2\u20AC\u201D Manual Action Required",
  });
  assert.equal(tiktokHandoffHomeHealCandidate(mojibake, NOW), true);
  assert.equal(isTikTokEmailedManualHandoff({
    ...mojibake,
    tiktok_draft_email_sent_at: "2026-12-05T19:18:07Z",
  }), true);
  assert.equal(homeApprovedExceptionKind({
    ...mojibake,
    tiktok_draft_email_sent_at: "2026-12-05T19:18:07Z",
  }, NOW), "");
});

test("blank typed status with inbox email is a Home heal candidate and Past Due", () => {
  const blank = row();
  assert.equal(tiktokHandoffHomeHealCandidate(blank, NOW), true);
  assert.equal(isTikTokEmailedManualHandoff(blank), false);
  assert.equal(homeApprovedExceptionKind(blank, NOW), "approved_past_due");
  assert.ok(homeOverdueDueAt(blank) > 0);
});

test("heal patch stamps typed Draft Delivered and keeps Manual Needed exclusion", () => {
  const patch = tiktokHandoffHomeHealPatch(row(), NOW);
  assert.equal(patch.needsStamp, true);
  assert.equal(patch.body.tiktok_draft_status, "Draft Delivered — Manual Action Required");
  assert.equal(patch.body.error_messages.TikTok_Draft_Status, "Draft Delivered — Manual Action Required");
  assert.ok(patch.body.error_messages[TIKTOK_HANDOFF_HOME_HEAL_RECEIPT]);
  const after = {
    ...row(),
    tiktok_draft_status: patch.body.tiktok_draft_status,
    tiktok_draft_email_sent_at: "2026-12-05T19:18:07Z",
  };
  assert.equal(isTikTokEmailedManualHandoff(after), true);
  assert.equal(homeOverdueDueAt(after), 0);
  assert.equal(homeApprovedExceptionKind(after, NOW), "");
});

test("future or unpublished-without-email rows are not healed", () => {
  assert.equal(tiktokHandoffHomeHealCandidate(row({
    scheduled_post_date: "2026-12-06T19:30:00.000Z",
  }), NOW), false);
  assert.equal(tiktokHandoffHomeHealCandidate(row({
    error_messages: { TikTok_Draft_Publish_ID: "v_inbox_url~x" },
  }), NOW), false);
  assert.equal(tiktokHandoffHomeHealCandidate(row({
    platform: "Instagram",
  }), NOW), false);
});

test("studio heal no-ops when Supabase is unavailable", async () => {
  assert.deepEqual(await studioHealTikTokEmailedHandoffPastDue({}), { healed: [], dirtyIds: [] });
});

test("already-typed emailed draft still dirties Home Past Due", () => {
  const typed = row({
    airtable_record_id: "recPbQG4ljTvMl4qE",
    output_number: 7629,
    tiktok_draft_status: "Draft Delivered — Manual Action Required",
  });
  assert.equal(tiktokHandoffHomeHealCandidate(typed, NOW), true);
  assert.equal(isTikTokEmailedManualHandoff({
    ...typed,
    tiktok_draft_email_sent_at: "2026-12-05T19:18:07Z",
  }), true);
  const patch = tiktokHandoffHomeHealPatch(typed, NOW);
  assert.equal(patch.needsStamp, false);
});
