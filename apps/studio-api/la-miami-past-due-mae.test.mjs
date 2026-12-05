import test from "node:test";
import assert from "node:assert/strict";
import {
  LA_MIAMI_PAST_DUE_IDS,
  LA_MIAMI_PAST_DUE_RECEIPT,
  laMiamiPastDueMaeEvidence,
  laMiamiPastDueMaeQuery,
} from "./la-miami-past-due-mae.mjs";
import { scheduleMissClass, planRepeatStoryCompanion, commitScheduleMiss } from "./ordinary-missing-reservation.mjs";

const NOW = Date.parse("2026-12-05T21:50:00.000Z");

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
    7265: {
      profileId: "recpNlNn6U6eq0M9r",
      profileUuid: "65e9071a-d2fd-4898-88a4-111bf8a3bfb5",
      record: { id: "recneirvKhrqDRtiZ", fields: {
        Studio_Publish_Dispatch_Count: 2,
        Studio_Publish_Dispatch_At: "2026-12-05T21:44:24.954Z",
        Studio_Publish_Dispatch_Note: "target=AP1-IGS-POLL | webhook=ok | ap0=ok",
        Review_Decision_At: "2026-10-20T14:27:11.163Z",
        Publish_Attempt_Count: 1,
        IG_Story_Container_ID: "18119889413139610",
        IG_Story_Status: "Publishing",
      } },
      row: {
        id: "9ee4848a-9c42-44d3-9143-448ee9d98cb2",
        airtable_record_id: "recneirvKhrqDRtiZ",
        output_number: 7265,
        platform: "Instagram",
        platform_output_type: "Instagram Story",
        content_item_airtable_id: "rec96EbVxIuK1ECwc",
        render_status: "Rendered",
        final_file_url: "https://drive.google.com/file/d/1cEtOYtKx4hGQvcxdyTushzugXEfRwkZE/view",
        do_not_publish: false,
        auto_publish_enabled: true,
        publish_method: "Automated",
        review_status: "Approved",
        output_status: "Approved for Publishing",
        publish_status: "Ready to Publish",
        scheduled_post_date: "2026-12-05T21:40:00.000Z",
        studio_scheduled_at: "2026-12-05T21:40:00.000Z",
        updated_at: "2026-12-05T21:44:24.99Z",
        error_messages: {
          Studio_Publish_Dispatch_Count: 2,
          Studio_Publish_Dispatch_At: "2026-12-05T21:44:24.954Z",
          Studio_Publish_Dispatch_Note: "target=AP1-IGS-POLL | webhook=ok | ap0=ok",
          Review_Decision_At: "2026-10-20T14:27:11.163Z",
          Publish_Attempt_Count: 1,
          IG_Story_Container_ID: "18119889413139610",
          IG_Story_Status: "Publishing",
        },
      },
    },
    7697: {
      profileId: "recgtK8Z7eNADNtVy",
      profileUuid: "63c2e81b-0cd1-423d-a033-11366e69bdee",
      record: { id: "receHiNiRHqlZkGK6", fields: {
        Studio_Publish_Dispatch_Count: 2,
        Studio_Publish_Dispatch_At: "2026-12-05T21:42:33.662Z",
        Studio_Publish_Dispatch_Note: "target=AP1-IGS-POLL | webhook=ok | ap0=ok",
        Review_Decision_At: "2026-10-20T21:05:52.712Z",
        Publish_Attempt_Count: 1,
        IG_Story_Container_ID: "18137435632783117",
        IG_Story_Status: "Publishing",
      } },
      row: {
        id: "4259d694-4cc7-4996-a7ed-9cc5c229e4aa",
        airtable_record_id: "receHiNiRHqlZkGK6",
        output_number: 7697,
        platform: "Instagram",
        platform_output_type: "Instagram Story",
        content_item_airtable_id: "recaTl3LJCJJKG0Fw",
        render_status: "Rendered",
        final_file_url: "https://drive.google.com/file/d/1S1XF4K-zVco60Umnxpzwo4vRFGinOCOj/view",
        do_not_publish: false,
        auto_publish_enabled: true,
        publish_method: "Automated",
        review_status: "Approved",
        output_status: "Approved for Publishing",
        publish_status: "Ready to Publish",
        scheduled_post_date: "2026-12-05T21:40:00.000Z",
        studio_scheduled_at: "2026-12-05T21:40:00.000Z",
        updated_at: "2026-12-05T21:42:33.781Z",
        error_messages: {
          Studio_Publish_Dispatch_Count: 2,
          Studio_Publish_Dispatch_At: "2026-12-05T21:42:33.662Z",
          Studio_Publish_Dispatch_Note: "target=AP1-IGS-POLL | webhook=ok | ap0=ok",
          Review_Decision_At: "2026-10-20T21:05:52.712Z",
          Publish_Attempt_Count: 1,
          IG_Story_Container_ID: "18137435632783117",
          IG_Story_Status: "Publishing",
        },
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

test("exact force-refresh Past Due set is allowlisted", () => {
  assert.deepEqual([...LA_MIAMI_PAST_DUE_IDS], [
    "recOYtHNRakWOu8ZT",
    "recCoWqBGxvTPvZfm",
    "reczrPYhxyLKkip6k",
    "recLKGQq64tzMfpEb",
    "recneirvKhrqDRtiZ",
    "receHiNiRHqlZkGK6",
  ]);
  assert.ok(laMiamiPastDueMaeQuery(NOW).includes("recneirvKhrqDRtiZ"));
  assert.ok(laMiamiPastDueMaeQuery(NOW).includes("receHiNiRHqlZkGK6"));
  assert.ok(laMiamiPastDueMaeQuery(NOW).includes("limit=6"));
});

test("LA 6686 / 6325 / YT 6777 / Miami 5988 / Stories 7265+7697 pass schedule-only evidence", () => {
  for (const n of [6686, 6777, 6325, 5988, 7265, 7697]) {
    const evidence = laMiamiPastDueMaeEvidence(entry(n), NOW);
    assert.equal(evidence?.kind, "la_miami_allowlisted", String(n));
    assert.equal(scheduleMissClass(entry(n), NOW).kind, "la_miami_past_due_allowlist", String(n));
  }
  for (const n of [6325, 7265, 7697]) {
    const scrub = laMiamiPastDueMaeEvidence(entry(n), NOW);
    assert.equal(scrub.clear_stale_remotes, true, String(n));
    assert.equal(scrub.reset_publish_status, true, String(n));
  }
  // Soft-scratch correctly refuses the live Publishing scratch; allowlist wins first.
  assert.equal(scheduleMissClass(entry(7265), NOW).kind, "la_miami_past_due_allowlist");
  assert.equal(scheduleMissClass(entry(7697), NOW).kind, "la_miami_past_due_allowlist");
});

test("Miami 7265 and NYC 7697 scrub Publishing scratch and rebook without provider calls", async () => {
  for (const n of [7265, 7697]) {
    const current = entry(n);
    const platform = String(current.row.platform).toLowerCase();
    const writes = [];
    const lane = {
      ok: true,
      lane: { content_profile_id: current.profileId, platform },
      recent_reservations: [],
    };
    const booked = await commitScheduleMiss({}, current, lane, {
      nowMs: NOW,
      rest: async (query, options) => {
        if (options?.method === "PATCH") {
          writes.push(options.body);
          return [{ ...current.row, ...options.body, airtable_record_id: current.row.airtable_record_id }];
        }
        if (String(query).includes("id=eq.")) {
          const body = writes.at(-1) || {};
          return [{
            ...current.row,
            ...body,
            airtable_record_id: current.row.airtable_record_id,
            error_messages: body.error_messages || current.row.error_messages,
          }];
        }
        return [];
      },
      atomic: async (_env, args, callbacks) => {
        assert.match(args.operation_id, /^la-miami-past-due:/);
        const plan = await callbacks.plan({ occupied_reservations: [] });
        const written = await callbacks.write(plan, {});
        assert.equal(await callbacks.verify(written, plan), plan.selectedIso);
        return { atomic_schedule: true };
      },
    });
    assert.equal(booked.ok, true, String(n));
    assert.equal(booked.provider_calls, 0, String(n));
    assert.equal(booked.kind, "la_miami_past_due_allowlist", String(n));
    assert.ok(Date.parse(booked.scheduled_for) > NOW, String(n));
    const bag = writes[0].error_messages;
    assert.equal(writes[0].publish_status, "Ready to Schedule", String(n));
    assert.equal(bag.Studio_Publish_Dispatch_Note, "", String(n));
    assert.equal(bag.Studio_Publish_Dispatch_Count, 0, String(n));
    assert.equal(bag.Publish_Attempt_Count, 0, String(n));
    assert.equal(bag.IG_Story_Container_ID, "", String(n));
    assert.equal(bag.IG_Story_Status, "", String(n));
    assert.equal(bag.IG_Story_Locked_By, "", String(n));
    assert.equal(bag[LA_MIAMI_PAST_DUE_RECEIPT].state, "committed", String(n));
    assert.equal(bag[LA_MIAMI_PAST_DUE_RECEIPT].output_record_id, current.row.airtable_record_id, String(n));
  }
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

test("repeat 6325 rebook preserves prior container receipt and follows booked companion",async()=>{
  const e=entry(6325);
  const now=Date.parse("2026-12-05T20:16:25Z"), due="2026-12-05T20:03:00.000Z";
  const preview="https://media.chicagoshining.com/studio/previews/reczrPYhxyLKkip6k/jobs/job-20261019161312-28fbbf3c.mp4";
  const prior={state:"committed",output_record_id:e.row.airtable_record_id,profile_record_id:e.profileId,
    scheduled_for:due,original_ig_story_container_id:"18130229137917943"};
  const bag={Review_Decision_At:"2026-10-19T20:08:21.144Z",Studio_Publish_Dispatch_Count:0,
    Publish_Attempt_Count:0,Studio_LA_Miami_Past_Due_MAE_Receipt_v1:prior,
    Studio_3096_Historical_Qualification:{output_record_id:e.row.airtable_record_id,profile_record_id:e.profileId,
      workflow_run:"47390733184",media:{final_file_url:e.row.final_file_url,studio_preview_url:preview},
      technical:{full_decode:true,source_ownership:true,geometry_duration_audio:true,original_approved_revision:true}}};
  e.row={...e.row,publish_status:"Ready to Schedule",scheduled_post_date:due,studio_scheduled_at:due,studio_preview_url:preview,error_messages:bag};
  e.record.fields=bag;
  const miss=scheduleMissClass(e,now);
  assert.equal(miss.ok,true);
  assert.equal(miss.approval.repeat_companion,true);
  assert.deepEqual(miss.approval.receipt.prior_mae_receipt,prior);
  assert.equal(miss.approval.receipt.provider_retry_authorized,false);
  const rid="rechL1SjXCqTUQRzT",at="2027-02-11T13:30:00.000Z";
  const main={airtable_record_id:rid,content_profile_id:e.profileUuid,content_item_airtable_id:e.row.content_item_airtable_id,
    platform:"Instagram",platform_output_type:"Instagram Reel",review_status:"Approved",output_status:"Approved for Publishing",
    publish_status:"Ready to Schedule",publish_method:"Automated",auto_publish_enabled:true,do_not_publish:false,
    scheduled_post_date:at,studio_scheduled_at:at,error_messages:{Studio_3096_Historical_MAE_Receipt:{state:"committed",
      output_record_id:rid,profile_record_id:e.profileId,scheduled_for:at}}};
  const rest=async path=>path.includes("airtable_record_id=eq.")?[main]:[{airtable_record_id:rid,scheduled_post_date:at}];
  const plan=await planRepeatStoryCompanion(e,miss.approval.receipt,rest,[],now,"America/Los_Angeles");
  assert.equal(plan,"2027-02-11T13:40:00.000Z");
  await assert.rejects(()=>planRepeatStoryCompanion(e,miss.approval.receipt,rest,[{platform_output_record_id:"recOtherStory00001",scheduled_iso:plan}],now,"America/Los_Angeles"),/conflict/);
  bag.IG_Story_Container_ID="new-active-container";
  assert.equal(laMiamiPastDueMaeEvidence(e,now),null);
});
