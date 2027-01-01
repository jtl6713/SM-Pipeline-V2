import test from "node:test";
import assert from "node:assert/strict";
import {
  factorySupabaseApprovalRows, factorySupabaseApprovalReceiptRows, factorySupabaseReservationRows, factorySupabaseGroupPreflight,
  factorySupabaseApprovalDisposition, factorySupabaseApproveOutput, encodedMediaReviewIssue, nativeGalleryInitialReadiness,
} from "./factory-supabase-approval.mjs";
import { factoryGlobalPolicy } from "./factory-batch-global-policy.mjs";
import { maeZonedWallToUtcMs } from "./mae-schedule.mjs";

const BASE = "https://example.supabase.co";
const CDN = "https://media.chicagoshining.com/";
const PROFILE_UUID = "3d0d5221-9e53-4513-972c-67b70963a97d";
const PROFILE_ID = "recProfile1234567";
const CONTENT_UUID = "91cb9fd0-7c20-434c-b5ef-03af2832c940";
const CONTENT_ID = "recContent1234567";
const IDS = ["rec227PMjt8S8GPUh", "recmf5weGRf9qpsRS"];
const ISO = "2026-11-18T03:25:04.123456+00:00";
const env = {
  SUPABASE_URL: BASE,
  SUPABASE_SERVICE_ROLE_KEY: "fixture",
};
const policy = factoryGlobalPolicy({
  AIRTABLE_BASE_ID: "appe33zkZn35yirTL",
  FACTORY_BATCH_GLOBAL_APPROVALS_ENABLED: "true",
  FACTORY_BATCH_GLOBAL_MODE: "global_all_platforms_v2",
  FACTORY_BATCH_GLOBAL_MAX_TOTAL: "20",
  FACTORY_BATCH_GLOBAL_MAX_PER_PROFILE: "10",
  FACTORY_BATCH_GLOBAL_PRODUCTION_SIGNOFF: "explicit-review",
});
function output(id, number, state = "Ready for Review") {
  return {
    id: number === 8946 ? "04c0ce14-c783-40b5-9c9e-05503fc823fb" : "19fb3c87-53dc-44ae-bedd-a2c05767b594",
    airtable_record_id: id, output_number: number,
    content_item_id: CONTENT_UUID, content_item_airtable_id: CONTENT_ID,
    content_profile_id: PROFILE_UUID,
    platform: number === 8946 ? "Instagram" : "Facebook",
    studio_output_type: number === 8946 ? "Carousel" : "Multi-Image Post",
    output_title: "Weekend CTA Transfer Hack",
    output_status: state, review_status: state === "Ready for Review" ? "Review Sent" : "Approved",
    publish_status: state === "Ready for Review" ? "Not Ready" : "Ready to Schedule",
    render_status: "Native Photo Route", do_not_publish: false, test_run_id: null,
    output_caption: "Chicago CTA transfer advice",
    studio_preview_url: CDN + "studio/previews/lettered/1.jpg",
    thumbnail_url: CDN + "studio/previews/thumbnails/1.jpg",
    selected_clip_count: 2,
    selected_assets: { selected_clips: [1, 2].map(n => ({
      order: n, url: CDN + "studio/previews/lettered/" + n + ".jpg",
      googleDriveFileId: "google_drive_variant_id_" + n + "_123456",
      mediaAssetRecordId: "rec" + String(n).padStart(14, "A"),
    })) },
    render_clip_list: [1, 2].map(n => ({
      order: n, url: CDN + "studio/previews/lettered/" + n + ".jpg",
      googleDriveFileId: "google_drive_variant_id_" + n + "_123456",
      mediaAssetRecordId: "rec" + String(n).padStart(14, "A"),
    })),
    error_messages: {}, auto_publish_enabled: false, scheduled_post_date: null,
    studio_scheduled_at: null, youtube_scheduled_publish_at: null, published_at: null,
    updated_at: ISO,
  };
}
function mockSupabase(t, seed, { timeZone = "America/Chicago", missingSlides = false, audioIntent = null, audioLinks = [], slideRevision = ISO } = {}) {
  const rows = seed.map(row => structuredClone(row)), calls = [];
  const savedFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = savedFetch; });
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    assert.equal(u.origin, BASE, "zero Airtable or external publishing egress");
    calls.push({ method: init.method || "GET", path: u.pathname, query: u.search, body: init.body });
    if (u.pathname.endsWith("/platform_outputs")) {
      if (u.searchParams.has("scheduled_post_date") && u.searchParams.has("content_profile_id")) {
        const id = String(u.searchParams.get("content_profile_id")).replace(/^eq\./, "");
        const platform = String(u.searchParams.get("platform")).replace(/^eq\./, "");
        const lower = Date.parse(String(u.searchParams.getAll("scheduled_post_date")[0] || "").replace(/^gt\./, ""));
        const upper = Date.parse(String(u.searchParams.getAll("scheduled_post_date")[1] || "").replace(/^lt\./, ""));
        const matches = rows.filter(x => x.content_profile_id === id && x.platform === platform
          && Date.parse(x.scheduled_post_date) > lower && Date.parse(x.scheduled_post_date) < upper);
        const offset = Number(u.searchParams.get("offset") || 0);
        const limit = Number(u.searchParams.get("limit") || 500);
        return Response.json(matches.slice(offset, offset + limit));
      }
      if ((init.method || "GET") === "PATCH") {
        const row = rows.find(x => x.id === u.searchParams.get("id").slice(3));
        assert.ok(row, "only exact output can be patched");
        assert.equal(u.searchParams.get("airtable_record_id"), "eq." + row.airtable_record_id);
        assert.equal(u.searchParams.get("output_status"), "eq.Ready for Review");
        assert.equal(u.searchParams.get("updated_at"), "eq." + row.updated_at);
        assert.match(String(init.headers.Prefer), /return=representation/);
        const body = JSON.parse(init.body);
        assert.equal(body.publish_method, "Automated");
        assert.equal(body.auto_publish_enabled, true);
        assert.ok(Date.parse(body.scheduled_post_date) > Date.now(), "must reserve a future time");
        assert.equal(body.studio_scheduled_at, body.scheduled_post_date);
        assert.equal(body.error_messages.SM_Factory_Supabase_Approval_Receipt.scheduled, true);
        assert.equal(body.publish_status, "Ready to Schedule");
        Object.assign(row, body);
        return Response.json([row]);
      }
      const ids = String(u.searchParams.get("airtable_record_id")).match(/^in\.\((.*)\)$/)?.[1].split(",") || [];
      return Response.json(rows.filter(x => ids.includes(x.airtable_record_id)));
    }
    if (u.pathname.endsWith("/carousel_slides")) {
      if (missingSlides) return Response.json([]);
      const selectedNumber = Number(
        String(u.searchParams.get("fields->PO_Output_ID") || "").match(/\[(\d+)\]/)?.[1] || 0);
      const row = rows.find(item => item.output_number === selectedNumber);
      return Response.json(row ? row.selected_assets.selected_clips.map((clip, i) => ({
        airtable_record_id: "native-test-slide-" + selectedNumber + "-" + i,
        current_order: i + 1, deleted_from_carousel: false, updated_at: slideRevision,
        fields: {
          "Platform Output": [row.airtable_record_id],
          PO_Output_ID: [row.output_number],
          "Slide Number": i + 1,
          "Final Image URL": clip.url,
          "Asset_4x5_Public_URL": clip.url,
          "Asset_Family_Key": clip.mediaAssetRecordId,
          "Google Drive File ID": clip.googleDriveFileId,
          "Asset_4x5_Public_Status": "Ready",
          "Shared_Asset_Approved": true,
          "Approved For Final": true,
        },
      })) : []);
    }
    if (u.pathname.endsWith("/content_items")) {
      return Response.json([{ id: CONTENT_UUID, airtable_record_id: CONTENT_ID, content_profile_id: PROFILE_UUID, ...audioIntent }]);
    }
    if (u.pathname.endsWith("/production_request_outputs")) {
      const ids = String(u.searchParams.get("airtable_record_id")).match(/^in\.\((.*)\)$/)?.[1].split(",") || [];
      return Response.json(audioLinks.filter(x=>ids.includes(x.airtable_record_id)));
    }
    if (u.pathname.endsWith("/content_profiles")) {
      return Response.json([{ id: PROFILE_UUID, airtable_record_id: PROFILE_ID,
        market_name: timeZone === "America/Los_Angeles" ? "Los Angeles" : "Chicago",
        tz_upper: timeZone, tz_lower: null }]);
    }
    throw Error("Unexpected Supabase endpoint: " + u.pathname);
  };
  return { rows, calls };
}

test("Supabase preflight accepts visible RFR outputs even if Airtable is unavailable", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946)]);
  const records = await factorySupabaseGroupPreflight(env, [IDS[0]], policy);
  assert.equal(records.length, 1);
  assert.equal(records[0].profile_id, PROFILE_ID);
  assert.equal(records[0].output_id, 8946);
  assert.ok(mock.calls.every(call => call.method === "GET"));
  assert.equal(mock.calls.filter(call => /platform_outputs/.test(call.path)).length, 1);
});

test("mixed already-approved and Ready-for-Review selection accepts and does not reapprove", async t => {
  const alreadyScheduled = output(IDS[0], 8946, "Approved for Publishing");
  alreadyScheduled.auto_publish_enabled = true;
  alreadyScheduled.scheduled_post_date = new Date(Date.now()+86400000).toISOString();
  alreadyScheduled.studio_scheduled_at = alreadyScheduled.scheduled_post_date;
  const mock = mockSupabase(t, [alreadyScheduled, output(IDS[1], 8948)]);
  const batch = await factorySupabaseGroupPreflight(env, IDS, policy);
  assert.deepEqual(batch.map(item => item.output_id), [8946, 8948]);
  const already = await factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
    requestId: "factory_test_mixed",
  });
  assert.equal(already.already_approved, true);
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 0);
  const fresh = await factorySupabaseApproveOutput(env, IDS[1], PROFILE_ID, {
    requestId: "factory_test_mixed",
    policy,
    verifyImages: async readiness => readiness,
  });
  assert.match(fresh.message, /Ready to Schedule/);
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 1);
  assert.equal(mock.rows[1].output_status, "Approved for Publishing");
  assert.equal(mock.rows[1].review_status, "Approved");
  assert.equal(mock.rows[1].publish_status, "Ready to Schedule");
  assert.ok(Date.parse(mock.rows[1].scheduled_post_date) > Date.now());
  assert.equal(mock.rows[1].studio_scheduled_at, mock.rows[1].scheduled_post_date);
  assert.equal(mock.rows[1].auto_publish_enabled, true);
  assert.equal(mock.rows[1].error_messages.SM_Factory_Supabase_Approval_Receipt.request_id,
    "factory_test_mixed");
});

test("hold or wrong profile fails closed without PATCH", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946)]);
  const wrong = await factorySupabaseApprovalRows(env, [IDS[0]]);
  assert.equal(factorySupabaseApprovalDisposition(wrong.get(IDS[0]), policy).eligible, true);
  await assert.rejects(
    factorySupabaseApproveOutput(env, IDS[0], "recWrongProfile01",
      { requestId: "factory_test_wrong", verifyImages: async readiness => readiness }),
    /ownership changed/,
  );
  mock.rows[0].do_not_publish = true;
  await assert.rejects(factorySupabaseGroupPreflight(env, [IDS[0]], policy), /publishing hold/);
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 0);
});

test("approval requires positive public media verification before any write", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946)]);
  await assert.rejects(
    factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
      requestId: "factory_test_unverified",
      verifyImages: async readiness => ({ ...readiness, readiness: "BLOCKED" }),
    }),
    /public review media could not be verified/,
  );
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 0);
});

test("conditional update rejects concurrent status/version change and never retries blind", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946)]);
  const prior = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (init.method === "PATCH") {
      mock.rows[0].output_status = "Changes Requested";
      mock.rows[0].updated_at = "2026-11-18T03:25:09.000000+00:00";
      return Response.json([]);
    }
    return prior(url, init);
  };
  await assert.rejects(
    factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
      requestId: "factory_test_cas",
      verifyImages: async readiness => readiness,
    }),
    /Output changed during Supabase approval/,
  );
  assert.equal(mock.rows[0].output_status, "Changes Requested");
  assert.equal(mock.rows[0].review_status, "Review Sent");
});

test("single-profile Factory pilot cannot approve a Carousel after preflight", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946)]);
  const pilotRollout = {
    enabled: true, mode: "chicago_ig_reel_v1", profile_id: PROFILE_ID,
    platform: "Instagram", output_type: "Reel", max_items: 1,
  };
  await assert.rejects(
    factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
      requestId: "factory_test_pilot_scope", pilotRollout,
      verifyImages: async readiness => readiness,
    }),
    /outside the authorized Factory pilot/,
  );
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 0);
});

test("Supabase Factory reports only genuinely reached live stages", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946)]);
  const seen = [];
  const approved = await factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
    requestId: "factory_live_stages_20261120",
    verifyImages: async readiness => readiness,
    onStage: async phase => {
      seen.push({ phase, writes: mock.calls.filter(call => call.method === "PATCH").length });
    },
  });
  assert.match(approved.message, /Ready to Schedule/);
  assert.deepEqual(seen.map(row => row.phase), ["validating", "approving", "verifying"]);
  assert.deepEqual(seen.map(row => row.writes), [0, 0, 1]);
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 1);
});

test("Supabase Factory never reports Approving or Verifying when creative validation fails", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946)]);
  const stages = [];
  await assert.rejects(factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
    requestId: "factory_live_no_unsafe_write_20261120",
    verifyImages: async readiness => ({ ...readiness, readiness: "BLOCKED" }),
    onStage: async phase => stages.push(phase),
  }), /public review media could not be verified/);
  assert.deepEqual(stages, ["validating"]);
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 0);
});


test("Factory cannot commit Approved without a publisher-capable platform", async t => {
  const row = output(IDS[0], 8946);
  row.platform = "X";
  const mock = mockSupabase(t, [row]);
  await assert.rejects(factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
    requestId: "unsupported-publisher", verifyImages: async readiness => readiness,
  }), /no supported automated publisher/);
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 0);
});

test("Factory approval writes future profile-local MAE date in the SAME Supabase CAS", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946)], { timeZone: "America/Los_Angeles" });
  const approved = await factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
    requestId: "factory-atomic-profile-local", verifyImages: async readiness => readiness,
  });
  const row = mock.rows[0];
  assert.ok(approved.scheduled_ms > Date.now());
  assert.equal(approved.scheduled_ms, Date.parse(row.scheduled_post_date));
  assert.equal(row.auto_publish_enabled, true);
  assert.equal(row.publish_status, "Ready to Schedule");
  assert.equal(row.error_messages.SM_Factory_Supabase_Approval_Receipt.scheduled_timezone,
    "America/Los_Angeles");
  assert.equal(row.error_messages.SM_Factory_Supabase_Approval_Receipt.scheduled_for,
    row.scheduled_post_date);
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 1,
    "no intermediate Approved/no-date update may exist");
  assert.ok(mock.calls.some(call => call.path.endsWith("/platform_outputs")
    && call.query.includes("scheduled_post_date=gt.")), "must read actual Supabase occupancy");
});


test("explicit manual method cannot be silently converted to automatic publication", async t => {
  const row = output(IDS[0], 8946);
  row.publish_method = "Manual";
  const mock = mockSupabase(t, [row]);
  await assert.rejects(factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
    requestId: "manual-method-held", verifyImages: async readiness => readiness,
  }), /explicitly configured for manual publishing/);
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 0);
});


test("issue #2294: Factory preflight and final approval both reject missing 8-image native slide packages", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946)], { missingSlides: true });
  await assert.rejects(
    factorySupabaseGroupPreflight(env, [IDS[0]], policy),
    error => /Output #8946: Native gallery publication blocked: native_gallery_slide_count_mismatch/.test(error.message)
      && /No new batch was accepted/.test(error.message)
      && /Repair native gallery media before approval/.test(error.message),
  );
  await assert.rejects(
    factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
      requestId: "issue2294-no-slides",
      verifyImages: async readiness => readiness,
    }),
    /native_gallery_slide_count_mismatch/,
  );
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 0);
});

test("#2618: unresolved media QA blocks exact Supabase Factory approval even without Do_Not_Publish", async t => {
  const row = output(IDS[0], 8946);
  row.do_not_publish = false;
  row.error_messages = { SM_2618_Creative_QA_Hold: {
    state: "unresolved_requires_creative_correction", publishing_permitted: false
  }};
  const mock = mockSupabase(t, [row]);
  const entries = await factorySupabaseApprovalRows(env, [IDS[0]]);
  const disposition = factorySupabaseApprovalDisposition(entries.get(IDS[0]), policy);
  assert.equal(disposition.eligible, false);
  assert.match(disposition.reason, /unresolved creative QA media correction/);
  await assert.rejects(factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
    requestId: "blocked-by-creative-review",
    verifyImages: async readiness => readiness,
  }), /unresolved creative QA media correction/);
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 0);
});

test("#2618: future Factory receipt includes authenticated submission actor; legacy stays unverified", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946),output(IDS[1],8948)]);
  await factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
    requestId:"factory_provenance_explicit", approvedByUserRecordId:"recAuthUser123456",
    verifyImages: async r => r,
  });
  const proven = mock.rows[0].error_messages.SM_Factory_Supabase_Approval_Receipt;
  assert.equal(proven.approval_actor_record_id,"recAuthUser123456");
  assert.equal(proven.actor_provenance,"authenticated_factory_submission");
  await factorySupabaseApproveOutput(env, IDS[1], PROFILE_ID, {
    requestId:"factory_provenance_legacy", verifyImages: async r => r,
  });
  const legacy = mock.rows[1].error_messages.SM_Factory_Supabase_Approval_Receipt;
  assert.equal(legacy.approval_actor_record_id,null);
  assert.equal(legacy.actor_provenance,"legacy_batch_actor_not_captured");
});


test("#2915 approved labels without current schedule proof cannot report success or trigger a new approval",async t=>{
  const row=output(IDS[0],8946,"Approved for Publishing");
  const mock=mockSupabase(t,[row]);
  const verify=async()=>factorySupabaseApprovalDisposition((await factorySupabaseApprovalRows(env,[IDS[0]])).get(IDS[0]),policy);
  assert.equal((await verify()).eligible,false);
  mock.rows[0].auto_publish_enabled=true;
  mock.rows[0].scheduled_post_date=new Date(Date.now()+86400000).toISOString();
  mock.rows[0].publish_hold_released_at="2026-11-23T04:47:51Z";
  mock.rows[0].error_messages={SM_Factory_Supabase_Approval_Receipt:{approved_at:"2026-11-21T15:17:15Z"}};
  assert.equal((await verify()).eligible,false,"pre-release receipt cannot satisfy current approval");
  mock.rows[0].error_messages.SM_Factory_Supabase_Approval_Receipt.approved_at="2026-11-24T12:00:00Z";
  assert.equal((await verify()).already_satisfied,true);
  mock.rows[0].publish_status="Failed";
  assert.equal((await verify()).eligible,false);
  await assert.rejects(factorySupabaseApproveOutput(env,IDS[0],PROFILE_ID,{requestId:"factory_2915_failed"}),/reconcile before retrying/);
  mock.rows[0].output_status="Published";mock.rows[0].publish_status="Published";
  assert.equal((await verify()).eligible,false);
  mock.rows[0].published_at="2026-11-24T12:00:00Z";mock.rows[0].platform_post_url="https://example.invalid/post/1";
  assert.equal((await verify()).already_satisfied,true);
  assert.equal(mock.calls.filter(c=>c.method==="PATCH").length,0);
});


test("#2959 Supabase timings separate media, occupancy, MAE computation, commit and readback", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946)]);
  const phases = [], timings = [];
  await factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
    requestId: "factory_timing_2959",
    verifyImages: async readiness => readiness,
    onStage: async phase => phases.push(phase),
    onTiming: async state => timings.push({ state, writes: mock.calls.filter(c => c.method === "PATCH").length }),
  });
  assert.deepEqual(phases, ["validating", "approving", "verifying"]);
  const expected = ["canonical_read", "disposition", "gallery_preflight", "review_media", "mae_occupancy", "mae_slot_calculation", "supabase_commit", "supabase_readback"];
  for (const stage of expected) {
    const start = timings.findIndex(x => x.state === stage + "_started");
    const finish = timings.findIndex(x => x.state === stage + "_finished");
    assert.ok(start >= 0 && finish > start, stage);
  }
  assert.equal(timings.find(x => x.state === "supabase_commit_started").writes, 0);
  assert.equal(timings.find(x => x.state === "supabase_commit_finished").writes, 1);
  assert.equal(timings.find(x => x.state === "supabase_readback_finished").writes, 1);
});


test("#2970 rejects wrong Story frame totals and stale audio/preview proof", () => {
  const row = {studio_output_type:"Story", selected_assets:{target_total_frames:300},render_total_frames:1257};
  assert.match(encodedMediaReviewIssue(row),/Story render duration/);
  row.render_total_frames=300;
  row.studio_preview_url="https://media.chicagoshining.com/studio/previews/job.mp4";
  row.final_file_url="https://drive.google.com/file/d/drive123/view";
  row.studio_effective_voiceover_mode="Yes";
  row.studio_effective_background_music_mode="Yes";
  const proof={version:1,sha256:"a".repeat(64),preview_url:row.studio_preview_url,drive_file_id:"drive123",
    encoded:{duration_seconds:10},contract:{frames:300,required_audio:{voiceover:true,music:true}}};
  row.error_messages={Studio_Media_Contract_Receipt_JSON:JSON.stringify(proof)};
  assert.equal(encodedMediaReviewIssue(row),null);
  proof.contract.required_audio.voiceover=false;
  row.error_messages.Studio_Media_Contract_Receipt_JSON=JSON.stringify(proof);
  assert.match(encodedMediaReviewIssue(row),/audio intent/);
  proof.contract.required_audio.voiceover=true;
  proof.preview_url="https://media.chicagoshining.com/studio/previews/old.mp4";
  row.error_messages.Studio_Media_Contract_Receipt_JSON=JSON.stringify(proof);
  assert.match(encodedMediaReviewIssue(row),/no longer matches/);
});


test("#2972 original audio intent rejects self-consistent silent render and honors exact explicit opt-out", async t => {
  const row=output(IDS[0],8946);
  const request="recNfBTrDYdmyhka2",linkId="rec5oq8VsdYzju0T8";
  Object.assign(row,{studio_output_type:"Reel",render_status:"Rendered",
    studio_effective_voiceover_mode:"No",studio_effective_background_music_mode:"No",
    selected_assets:{authority:"studio_owner_uploaded_exact_source",production_request_record_id:request},
    error_messages:{Studio_Output_Directives_JSON:JSON.stringify({
      production_request_record_id:request,production_request_output_record_id:linkId,
      platform:row.platform,output_type:"Reel",pipeline_family:"Video",
      voiceover_mode:"No",background_music_mode:"No"})}});
  const link={airtable_record_id:linkId,production_request_airtable_id:request,content_item_id:row.content_item_id,
    platform_output_id:row.id,platform:row.platform,output_type:"Reel",effective_resolution:{}};
  const mock=mockSupabase(t,[row],{audioIntent:{voiceover_intent:"Yes",music_intent:"Yes"},audioLinks:[link]});
  let entry=(await factorySupabaseApprovalRows(env,[IDS[0]])).get(IDS[0]);
  assert.match(entry.originalAudioIssue,/voiceover differs from original Yes/);
  await assert.rejects(factorySupabaseGroupPreflight(env,[IDS[0]],policy),/original Yes/);
  assert.ok(mock.calls.every(c=>c.method==="GET"));
  link.effective_resolution={Voiceover_Mode_Override:"No",Background_Music_Mode_Override:"No"};
  entry=(await factorySupabaseApprovalRows(env,[IDS[0]])).get(IDS[0]);
  assert.equal(entry.originalAudioIssue,null);
  link.effective_resolution={Voiceover_Mode_Override:"AI decides",Background_Music_Mode_Override:"Yes"};
  entry=(await factorySupabaseApprovalRows(env,[IDS[0]])).get(IDS[0]);
  assert.match(entry.originalAudioIssue,/background music differs from original Yes/);
  link.platform_output_id="wrong-id";
  entry=(await factorySupabaseApprovalRows(env,[IDS[0]])).get(IDS[0]);
  assert.match(entry.originalAudioIssue,/could not be reconciled/);
});

test("#2959 authenticated group may approve a longer Story while exact media snapshot is unchanged",async t=>{
  const row=output(IDS[0],8946);
  Object.assign(row,{studio_output_type:"Story",render_status:"Rendered",render_total_frames:900,
    selected_assets:{target_total_frames:300,fps:30},studio_preview_url:CDN+"studio/previews/story-current.mp4",
    final_file_url:"https://drive.google.com/file/d/storyCurrent/view"});
  const mock=mockSupabase(t,[row]);
  const actor="recActor123456789";
  await assert.rejects(factorySupabaseGroupPreflight(env,[IDS[0]],policy),/Story render duration/);
  const records=await factorySupabaseGroupPreflight(env,[IDS[0]],policy,{approvedByUserRecordId:actor});
  const creativeReview=records[0].creative_review;
  assert.match(creativeReview.revision_sha256,/^[a-f0-9]{64}$/);
  assert.match(creativeReview.warnings[0],/planned 300 frames, rendered 900/);
  assert.ok(mock.calls.every(c=>c.method==="GET"));
  const opts={requestId:"factory_creative_review_2959",policy,approvedByUserRecordId:actor,
    creativeReview,verifyImages:async readiness=>readiness};
  await assert.rejects(factorySupabaseApproveOutput(env,IDS[0],PROFILE_ID,{...opts,approvedByUserRecordId:null}),/authenticated/);
  mock.rows[0].studio_preview_url=CDN+"studio/previews/changed.mp4";
  await assert.rejects(factorySupabaseApproveOutput(env,IDS[0],PROFILE_ID,opts),/changed after submission/);
  mock.rows[0].studio_preview_url=row.studio_preview_url;
  mock.rows[0].do_not_publish=true;
  await assert.rejects(factorySupabaseApproveOutput(env,IDS[0],PROFILE_ID,opts),/publishing hold/);
  mock.rows[0].do_not_publish=false;
  assert.equal(mock.calls.filter(c=>c.method==="PATCH").length,0);
  const approved=await factorySupabaseApproveOutput(env,IDS[0],PROFILE_ID,opts);
  assert.match(approved.message,/Ready to Schedule/);
  assert.deepEqual(mock.rows[0].error_messages.SM_Factory_Supabase_Approval_Receipt.creative_review,creativeReview);
  assert.equal(mock.rows[0].render_total_frames,900);
  assert.equal(mock.rows[0].selected_assets.target_total_frames,300);
  assert.equal(mock.calls.filter(c=>c.method==="PATCH").length,1);
});
test("#2959 creative override never excuses stale encoded proof or missing technical review asset",async t=>{
  const row=output(IDS[0],8946);
  Object.assign(row,{studio_output_type:"Story",render_status:"Rendered",render_total_frames:900,
    selected_assets:{target_total_frames:300,fps:30},studio_preview_url:CDN+"studio/previews/story-current.mp4",
    final_file_url:"https://drive.google.com/file/d/storyCurrent/view",
    error_messages:{Studio_Media_Contract_Receipt_JSON:JSON.stringify({
      version:1,sha256:"a".repeat(64),preview_url:CDN+"studio/previews/stale.mp4",
      drive_file_id:"storyCurrent",encoded:{duration_seconds:30},contract:{frames:900}
    })}});
  const mock=mockSupabase(t,[row]);
  const opts={approvedByUserRecordId:"recActor123456789"};
  await assert.rejects(factorySupabaseGroupPreflight(env,[IDS[0]],policy,opts),/no longer matches/);
  mock.rows[0].error_messages={};
  mock.rows[0].final_file_url=null;
  await assert.rejects(factorySupabaseGroupPreflight(env,[IDS[0]],policy,opts),/Final_File_URL/);
  assert.ok(mock.calls.every(c=>c.method==="GET"));
});
test("#2959 reconciled audio preference mismatch is advisory but broken source linkage remains a gate",async t=>{
  const row=output(IDS[0],8946);
  const request="recNfBTrDYdmyhka2",linkId="rec5oq8VsdYzju0T8";
  Object.assign(row,{studio_output_type:"Reel",render_status:"Rendered",render_total_frames:900,
    final_file_url:"https://drive.google.com/file/d/reelCurrent/view",
    studio_effective_voiceover_mode:"No",studio_effective_background_music_mode:"No",
    selected_assets:{authority:"studio_owner_uploaded_exact_source",production_request_record_id:request},
    error_messages:{Studio_Output_Directives_JSON:JSON.stringify({
      production_request_record_id:request,production_request_output_record_id:linkId,
      platform:row.platform,output_type:"Reel",pipeline_family:"Video",
      voiceover_mode:"No",background_music_mode:"No"})}});
  const link={airtable_record_id:linkId,production_request_airtable_id:request,content_item_id:row.content_item_id,
    platform_output_id:row.id,platform:row.platform,output_type:"Reel",effective_resolution:{}};
  const mock=mockSupabase(t,[row],{audioIntent:{voiceover_intent:"Yes",music_intent:"Yes"},audioLinks:[link]});
  const opts={approvedByUserRecordId:"recActor123456789"};
  const records=await factorySupabaseGroupPreflight(env,[IDS[0]],policy,opts);
  assert.match(records[0].creative_review.warnings[0],/voiceover differs/);
  link.platform_output_id="wrong-id";
  await assert.rejects(factorySupabaseGroupPreflight(env,[IDS[0]],policy,opts),/could not be reconciled/);
  assert.ok(mock.calls.every(c=>c.method==="GET"));
});


test("#3096 exact verified native gallery readiness is committed with human approval and MAE", async t => {
  const ig = {...output(IDS[0],8946),platform_output_type:"Instagram Carousel",
    image_count:null,assets_ready_count:null,ig_carousel_status:null};
  const fb = {...output(IDS[1],8948),platform_output_type:"Facebook Photo Set",
    image_count:2,assets_ready_count:1,fb_publish_status:null};
  const mock=mockSupabase(t,[ig,fb]);
  for (const row of [ig,fb]) {
    await factorySupabaseApproveOutput(env,row.airtable_record_id,PROFILE_ID,{
      requestId:"gallery_readiness_3096",policy,verifyImages:async readiness=>readiness,
    });
  }
  const patches=mock.calls.filter(c=>c.method==="PATCH");
  assert.equal(patches.length,2);
  for(const [i,stage,value] of [[0,"ig_carousel_status","Ready for Asset Prep"],[1,"fb_publish_status","Ready for Assets"]]){
    const fields=JSON.parse(patches[i].body);
    assert.equal(fields.image_count,2);
    assert.equal(fields.assets_ready_count,2);
    assert.equal(fields[stage],value);
    assert.equal(fields.publish_status,"Ready to Schedule");
    assert.equal(fields.published_at,undefined);
    assert.equal(fields.error_messages.Studio_Publish_Dispatch_Count,undefined);
    assert.equal(fields.error_messages.Publish_Attempt_Count,undefined);
    assert.equal(new URLSearchParams(patches[i].query).get(stage),"is.null");
    assert.equal(mock.rows[i][stage],value);
    if(i===1){
      assert.equal(fields.image_output_selected,true);
      assert.equal(fields.error_messages.SM_Quality_Native_Gallery_Count_Reconciliation_v1.previous_assets_ready_count,1);
      assert.equal(fields.error_messages.SM_Quality_Native_Gallery_Count_Reconciliation_v1.verified_slide_count,2);
      assert.equal(new URLSearchParams(patches[i].query).get("assets_ready_count"),"eq.1");
      assert.equal(new URLSearchParams(patches[i].query).get("image_output_selected"),"is.null");
      assert.equal(mock.rows[i].image_output_selected,true);
    } else assert.equal(fields.image_output_selected,undefined);
  }
});

test("#3096 initial gallery readiness repairs stale counts but refuses attempts, progressed stages, invalid counts or unverified slides",()=>{
  const row={...output(IDS[0],8946),platform_output_type:"Instagram Carousel"};
  const proof={applicable:true,eligible:true,slide_count:2};
  assert.deepEqual(nativeGalleryInitialReadiness(row,proof),{
    image_count:2,assets_ready_count:2,ig_carousel_status:"Ready for Asset Prep"});
  for(const override of [
    {ig_carousel_status:"Children Created"},
    {assets_ready_count:-1},
    {image_count:1.5},
    {error_messages:{Publish_Attempt_Count:1}},
    {error_messages:{IG_Carousel_Parent_Container_ID:"123"}},
    {error_messages:{Studio_Publish_Dispatch_At:"2026-11-18T10:00:00Z"}},
  ]) assert.throws(()=>nativeGalleryInitialReadiness({...row,...override},proof),/Native gallery/);
  assert.deepEqual(nativeGalleryInitialReadiness({...row,image_count:9,assets_ready_count:8},proof),{
    image_count:2,assets_ready_count:2,ig_carousel_status:"Ready for Asset Prep"});
  assert.throws(()=>nativeGalleryInitialReadiness(row,{...proof,eligible:false}),/verified final slide/);
  assert.deepEqual(nativeGalleryInitialReadiness({...row,platform:"YouTube"},proof),{});
});


test("#3096 approved reservation read preserves exact Factory projection in one joined canonical GET", async t => {
  const row = output(IDS[0],8946,"Approved for Publishing");
  row.error_messages={Studio_Publish_Dispatch_Count:1,Studio_Archived_Hold_Evidence_3096:{version:"test-proof"}};
  const mock=mockSupabase(t,[row],{timeZone:"America/Los_Angeles"});
  const legacy=(await factorySupabaseApprovalRows(env,[IDS[0]])).get(IDS[0]);
  const profile={id:PROFILE_UUID,airtable_record_id:PROFILE_ID,market_name:"Los Angeles",tz_upper:"America/Los_Angeles",tz_lower:null};
  const joined={...row,reservation_direct_profile:profile,reservation_content:{id:CONTENT_UUID,airtable_record_id:CONTENT_ID,content_profile_id:PROFILE_UUID,reservation_profile:profile}};
  const queries=[];
  const actual=(await factorySupabaseReservationRows(env,[IDS[0]],{rest:async q=>{queries.push(q);return [structuredClone(joined)];}})).get(IDS[0]);
  assert.equal(queries.length,1);
  assert.match(queries[0],/content_items!platform_outputs_content_item_id_fkey/);
  assert.match(queries[0],/[,=]fb_image_publish_mode,/);
  assert.ok(mock.calls.some(x=>x.path.endsWith("/platform_outputs")&&new URLSearchParams(x.query).get("select")?.split(",").includes("fb_image_publish_mode")),"legacy publisher read must include explicitly approved FB mode");
  assert.match(queries[0],/content_profiles!platform_outputs_content_profile_id_fkey/);
  assert.match(queries[0],/content_profiles!content_items_content_profile_id_fkey/);
  for (const key of ["row","record","profileId","profileUuid","profileTimeZone"])assert.deepEqual(actual[key],legacy[key],key);
  assert.ok(mock.calls.every(x=>x.method==="GET"));
  assert.equal(mock.calls.length,3,"legacy ownership path has three independent GETs");
  for(const corrupt of [
    x=>delete x.reservation_content,
    x=>x.reservation_content.id="bad",
    x=>x.reservation_content.content_profile_id="wrong",
    x=>x.reservation_content.airtable_record_id="wrong",
    x=>x.reservation_direct_profile=null,
    x=>x.reservation_direct_profile.id="wrong",
    x=>x.reservation_content.reservation_profile=null,
    x=>x.reservation_content.reservation_profile={...x.reservation_direct_profile,airtable_record_id:"rec00000000000000"},
    x=>x.reservation_content.reservation_profile={...x.reservation_direct_profile,tz_upper:"America/New_York"},
    x=>x.airtable_record_id=IDS[1],
  ]){
    const copy=structuredClone(joined);corrupt(copy);
    await assert.rejects(factorySupabaseReservationRows(env,[IDS[0]],{rest:async()=>[copy]}),/MAE canonical/);
  }
  await assert.rejects(factorySupabaseReservationRows(env,[IDS[0]],{rest:async()=>[joined,joined]}),/MAE canonical/);
  const restored=await factorySupabaseReservationRows({...env,STUDIO_3096_MAE_JOINED_READ_DISABLED:"true"},[IDS[0]],{rest:async()=>{throw Error("rollback must use legacy reader");}});
  assert.deepEqual(restored.get(IDS[0]).record,legacy.record);
});


test("confirmed output copy mismatch prevents approval before the canonical write", async t => {
  const mock = mockSupabase(t, [output(IDS[0], 8946)]);
  await assert.rejects(factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
    requestId: "factory_copy_mismatch", policy,
    reviewCopy: async () => ({status:"confirmed_mismatch",reason:"Chicago copy on LA output"}),
    verifyImages: async readiness => readiness,
  }), /caption or hashtags conflict with its profile/);
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 0);
});

test("#4891 LA Broadway incident passes exact selected sources to reviewer and stops Factory before a write", async t => {
  const requestId="d58cbf2f-cf39-43b2-9c56-13cfb6f86c31";
  const incident=output(IDS[0],8946);
  incident.output_title="Broadway Then/Now";
  incident.output_caption="Broadway Then/Now in Chicago: a quick look at how our legendary theater scene evolved—from opulent movie palaces to today’s showstopping stages lighting up the Loop.";
  incident.output_hashtags="#Chicago #BroadwayInChicago #ChicagoTheatre #Travel #History";
  const sources=[
    {id:"source-1",location:"Los Angeles, Downtown Los Angeles",description:"Sixth Street Viaduct"},
    {id:"source-2",location:"Los Angeles, Downtown Los Angeles, Sixth Street Viaduct",description:"Sixth Street Viaduct"},
    {id:"source-3",location:"Downtown Los Angeles, California",description:"Broadway Theatre District"},
    {id:"source-4",location:"Downtown Los Angeles - Broadway Theater District",description:"Broadway Theater District"},
  ];
  incident.selected_clip_count=4;
  incident.selected_assets.selected_clips=sources.map((source,i)=>({source_asset_id:source.id,order:i+1,url:CDN+"studio/previews/lettered/"+(i+1)+".jpg",googleDriveFileId:"google_drive_variant_id_"+(i+1)+"_123456",mediaAssetRecordId:"rec"+String(i+1).padStart(14,"A")}));
  incident.render_clip_list=incident.selected_assets.selected_clips;
  const mock=mockSupabase(t,[incident],{timeZone:"America/Los_Angeles",audioIntent:{production_request_id:requestId}});
  const delegated=globalThis.fetch; let seen;
  globalThis.fetch=async (url,init={})=>{
    const u=new URL(url);
    if(u.origin===BASE && u.pathname.endsWith('/production_requests')) {
      assert.equal(init.method || 'GET','GET','request source is read-only');
      const filter=u.searchParams.get('id');
      if(filter==='in.('+requestId+')') {
        const item={platform:incident.platform,output_type:incident.studio_output_type};
        return Response.json([{id:requestId,request_status:'Promoted',promoted_content_item_id:CONTENT_UUID,output_plan:{schema_version:'item4.output-plan.1',items:[item]},parent:{id:CONTENT_UUID,production_request_id:requestId,content_profile_id:PROFILE_UUID,outputs:[{id:incident.id,content_item_id:CONTENT_UUID,content_profile_id:PROFILE_UUID,platform:item.platform,studio_output_type:item.output_type,output_status:incident.output_status}]},plans:[{id:'plan-1',enabled:true,production_request_id:requestId,content_item_id:CONTENT_UUID,platform_output_id:incident.id,platform:item.platform,output_type:item.output_type}]}]);
      }
      assert.equal(filter,'eq.'+requestId);
      return Response.json([{id:requestId,origin:null,production_notes:null,master_assets:sources}]);
    }
    if(u.origin==='https://runner.example' && u.pathname==='/stages/sai1') {
      assert.equal(init.method,'POST'); seen=JSON.parse(init.body);
      return Response.json({details:{copy_alignment:{status:'confirmed_mismatch',field:'caption',reason:'Chicago caption conflicts with Los Angeles sources'}}});
    }
    return delegated(url,init);
  };
  await assert.rejects(factorySupabaseApproveOutput({...env,PIPELINE_RUNNER_URL:'https://runner.example',PIPELINE_RUNNER_SHARED_SECRET:'fixture'},IDS[0],PROFILE_ID,{requestId:'factory-real-case',policy,verifyImages:async r=>r}),/caption or hashtags conflict/);
  assert.equal(seen.market,'Los Angeles');
  assert.equal(seen.assets.length,4);
  assert.match(seen.caption,/Broadway Then\/Now in Chicago/);
  assert.equal(mock.calls.filter(call=>call.method==='PATCH').length,0);
});

test("#2959 outage recovery cannot approve K-Town Chicago copy for LA when reviewer is unavailable", async t => {
  const row=output(IDS[0],8946);
  row.output_title="K-Town Neon Night";
  row.output_caption="K-Town Neon Night in Chicago";
  row.output_hashtags="#Chicago #ChicagoNightlife";
  const mock=mockSupabase(t,[row],{timeZone:"America/Los_Angeles"});
  for (const mode of [{supabaseOutageRecovery:true},{supabaseOutageWait:true}]) {
    await assert.rejects(factorySupabaseApproveOutput(env,IDS[0],PROFILE_ID,{
      ...mode,policy,requestId:"factory-outage-recovery",approvedByUserRecordId:"recActor123456789",
      submittedAt:"2026-12-18T00:39:18Z",
      reviewCopy:async()=>{throw Error("offline reviewer must not be needed to fence suspect copy")},
      verifyImages:async readiness=>readiness,
    }),/output copy may conflict with its profile; fresh review required/);
  }
  assert.equal(mock.calls.filter(call=>call.method==="PATCH").length,0);
});

test("#5098 recurring receipt discovery reads no heavy package for still-pending outputs", async () => {
  let reads=0,full=0;
  const result = await factorySupabaseApprovalReceiptRows(env,IDS,{
    rest: async query => {
      reads++;
      const u=new URL("https://example.supabase.co/rest/v1/"+query);
      assert.equal(u.pathname,"/rest/v1/platform_outputs");
      assert.equal(u.searchParams.get("select"),"airtable_record_id,output_number,review_status,output_status,receipt:error_messages->SM_Factory_Supabase_Approval_Receipt");
      assert.equal(u.searchParams.get("limit"),"21");
      assert.ok(IDS.every(id=>u.searchParams.get("airtable_record_id").includes(id)));
      return [
        {airtable_record_id:IDS[0],output_number:8946,review_status:"Review Sent",output_status:"Ready for Review",receipt:null},
        {airtable_record_id:IDS[1],output_number:8947,review_status:"Approved",output_status:"Published",
          receipt:{authority:"legacy",output_record_id:IDS[1],output_number:8947,approved_at:ISO}},
      ];
    },
    readFull: async ()=>{full++;throw new Error("unexpected full approval read");}
  });
  assert.ok(result instanceof Map);
  assert.equal(result.size,0);
  assert.equal(reads,1);
  assert.equal(full,0);
});

test("#5098 any possible receipt retains unchanged exact full-batch authority; ambiguity fails closed", async ()=>{
  const positive={airtable_record_id:IDS[0],output_number:8946,review_status:"Approved",output_status:"Scheduled",
    receipt:{authority:"supabase",output_record_id:IDS[0],output_number:"8946",approved_at:ISO}};
  const negative={airtable_record_id:IDS[1],output_number:8947,review_status:"Review Sent",output_status:"Ready for Review",receipt:null};
  const full=new Map([[IDS[0],{fixture:"original exact authority"}]]);
  for(const status of ["Approved for Publishing","Scheduled","Published"]){
    let called=0;
    const result=await factorySupabaseApprovalReceiptRows(env,IDS,{
      rest:async()=>[{...positive,output_status:status},negative],
      readFull:async ids=>{called++;assert.deepEqual(ids,IDS);return full;}
    });
    assert.equal(result,full);
    assert.equal(called,1);
  }
  for(const rows of [[positive],[positive,positive],[positive,{...negative,airtable_record_id:"recOTHER000000001"}]]) {
    await assert.rejects(factorySupabaseApprovalReceiptRows(env,IDS,{
      rest:async()=>rows,readFull:async()=>{throw new Error("must not reach authority");}
    }),/identity missing or ambiguous/);
  }
  await assert.rejects(factorySupabaseApprovalReceiptRows(env,IDS,{
    rest:async()=>[positive,negative],readFull:async()=>{throw new Error("family ownership gate denied");}
  }),/family ownership gate denied/);
});

test("winter Factory approval reserves Centennial Fountain in May with one scoped occupancy read", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-27T16:00:00Z") });
  const candidate = output(IDS[0], 8946);
  candidate.output_title = "Centennial Fountain";
  candidate.output_caption = "A Chicago River water cannon";
  const mock = mockSupabase(t, [candidate], { timeZone: "America/Chicago" });
  await factorySupabaseApproveOutput(env, IDS[0], PROFILE_ID, {
    requestId: "factory-seasonal", verifyImages: async readiness => readiness,
  });
  const reads = mock.calls.filter(call => call.query.includes("scheduled_post_date=gt."));
  assert.equal(reads.length, 1);
  assert.match(decodeURIComponent(reads[0].query), /scheduled_post_date=gt\.2027-05-01T05:00/);
  assert.match(mock.rows[0].scheduled_post_date, /^2027-05-/);
  assert.equal(mock.calls.filter(call => call.method === "PATCH").length, 1);
});

test("exact Quality count retry verifies unchanged original request and final slides", async t => {
 const row={...output(IDS[1],8948),platform_output_type:"Facebook Photo Set",image_count:2,assets_ready_count:1,fb_publish_status:null};
 const mock=mockSupabase(t,[row]);
 await factorySupabaseApproveOutput(env,row.airtable_record_id,PROFILE_ID,{
   requestId:"original_gallery_request",approvedByUserRecordId:"recAuthUser123456",
   submittedAt:"2026-11-19T03:25:04Z",galleryCountRepair:true,policy,verifyImages:async r=>r,
 });
 assert.equal(mock.rows[0].assets_ready_count,2);
 assert.equal(mock.rows[0].error_messages.SM_Factory_Supabase_Approval_Receipt.request_id,"original_gallery_request");
 assert.equal(mock.calls.filter(c=>c.method==="PATCH").length,1);
});
test("Quality count retry rejects final slide changes after the original approval", async t => {
 const row={...output(IDS[1],8948),platform_output_type:"Facebook Photo Set",image_count:2,assets_ready_count:1,fb_publish_status:null};
 const mock=mockSupabase(t,[row],{slideRevision:"2026-11-20T03:25:04Z"});
 await assert.rejects(factorySupabaseApproveOutput(env,row.airtable_record_id,PROFILE_ID,{
   requestId:"original_gallery_request",approvedByUserRecordId:"recAuthUser123456",
   submittedAt:"2026-11-19T03:25:04Z",galleryCountRepair:true,policy,verifyImages:async r=>r,
 }),/unchanged original authenticated review/);
 assert.equal(mock.calls.filter(c=>c.method==="PATCH").length,0);
});


test("Factory booking does not wait until day 90 when a closer MAE closing is available",async t=>{
  t.mock.timers.enable({apis:["Date"],now:Date.parse("2027-01-01T06:17:00Z")});
  const candidate={...output(IDS[1],8948),platform_output_type:"Facebook Photo Set",image_count:2,assets_ready_count:2,fb_publish_status:null};
  const reservations=[];
  for(let day=0;day<89;day++)for(const hour of [5,11,16]){
    const d=new Date(Date.UTC(2027,0,1+day));
    const utc=maeZonedWallToUtcMs(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate(),hour,30,"America/New_York");
    reservations.push({...output("recBooked"+String(reservations.length).padStart(8,"0"),10000+reservations.length,"Approved for Publishing"),platform:"Facebook",scheduled_post_date:new Date(utc).toISOString()});
  }
  const mock=mockSupabase(t,[candidate,...reservations],{timeZone:"America/New_York"});
  await factorySupabaseApproveOutput(env,IDS[1],PROFILE_ID,{requestId:"factory_earliest_day_proof",policy,verifyImages:async r=>r});
  assert.equal(mock.rows[0].scheduled_post_date,"2027-01-01T12:00:00.000Z");
  assert.equal(mock.calls.filter(c=>c.query.includes("scheduled_post_date=gt.")).length,1);
  assert.equal(mock.calls.filter(c=>c.method==="PATCH").length,1);
});
