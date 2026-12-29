import { readStudioWorkerSource } from "./worker-source-reader.mjs";
import test, { mock, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { mapOutput } from "./worker-functions-01.mjs";
import { homeOutputContribution } from "./profile-summary-classification.mjs";
import {
  studioReadSource,
  studioPipelineReadSource,
  studioContentReadSource,
  studioFactoryOpsReadSource,
  studioHomeReadSource,
  studioMusicReadSource,
  studioAssetsReadSource,
  studioAuthReadSource,
  studioSupabaseConfigured,
  airtableShapedMusicFromSupabase,
  airtableShapedLibraryAssetFromSupabase,
  listSupabaseMusicRecords,
  listSupabaseAssetLibraryRecords,
  supabaseCircuitOpen,
  noteSupabaseCircuitFailure,
  noteSupabaseCircuitSuccess,
  resetSupabaseCircuitForTests,
  airtableShapedOutputFromSupabase,
  airtableShapedContentFromSupabase,
  airtableShapedIdeaFromSupabase,
  airtableShapedProductionRequestFromSupabase,
  mapAirtableOutputToSupabase,
  mapAirtableContentToSupabase,
  mapAirtableIdeaToSupabase,
  mapAirtableProductionRequestToSupabase,
  packOutputListFields,
  retainProjectionKeys,
  RUNNER_RECORD_PROJECTION,
  supabaseRestAll,
  listSupabaseFactoryDeskPack,
  listSupabaseRevisionOpenProductionRequests,
  listSupabaseContentPlatformOutputs,
  listSupabaseScheduleGrid,
  listSupabaseOverviewPack,
  validateExceptionObservation,
  listSupabaseExceptionObservationPage,
  syncAirtableContentRowToSupabase,
  syncAirtableOutputRowToSupabase,
  readSupabaseMaeOutput,
  listSupabaseDeskHealOutputs,
  listSupabaseRecoveryScopeIds,
  listSupabaseDeskHealPage,
  mapAirtableCarouselSlideToSupabase,
  airtableShapedCarouselSlide,
  mapPlanScheduleRow,
  attachPlanScheduleRequestForeignKeys,
  listSupabasePlanScheduleRows,
  mapRenderHealColumns,
  creativeMasterExtraValue,
  deskHealOutputFilter,
  deskRequestFilter,
  supabaseOutputMatchesHomeFailure,
  parseAirtableCreateFields,
  mintAirtableRecordId,
  studioPhase6WriteSource,
  studioPhase6WritesMode,
  studioPhase6LegacyExportEnabled,
  syncAirtableProductionRequestRowToSupabase,
  syncAirtableMediaAssetRowToSupabase,
  syncAirtableTransferQueueRowToSupabase,
  syncRecentMediaAssetsToSupabase,
  syncRecentTransferQueueToSupabase,
  backfillRunnerRecordProjections,
  syncAllProfilesPipelineToSupabase,
  syncProfilePipelineToSupabase,
  enqueueStudioSideEffectOutbox,
  purgeDeletedDuplicatePackages,
  purgeOrphanDuplicateOutputNumbers,
  collapseSupersededSiblingOutputs,
  stripDeletedDuplicateOutputRecords,
  homogenizeUpsertRows,
  mediaAssetBackfillRow,
  stripNullBytesDeep,
  STUDIO_SUPABASE_PIPELINE_READ_ROUTES,
  STUDIO_SUPABASE_PHASE4_READ_ROUTES,
  STUDIO_SUPABASE_MUSIC_READ_ROUTES,
  STUDIO_SUPABASE_ASSETS_READ_ROUTES,
  STUDIO_SUPABASE_READ_ROUTES,
  MEDIA_ASSET_SYNC_FIELDS,
  mapAirtableProfileToSupabase,
  airtableShapedContentProfileFromSupabase,
  listSupabaseOpsPublishOutputs,
  listSupabaseA3ClassifyMedia,
  listSupabaseOversizedMedia,
  listSupabaseIdeaLane,
  listSupabaseAutonomousDraftRequests,
  listSupabaseOpenProductionRequestsForIdea,
  listSupabaseOpenProductionRequestIdsForIdea,
  IDEA_CANDIDATES_TABLE_ID,
  readSupabasePipelineSetting,
  listSupabasePipelineSettingsByNames,
  CONTENT_PROFILES_TABLE_ID,
  PIPELINE_SETTINGS_TABLE_ID,
  studioSideTableRead,
} from "./supabase-pipeline-reads.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

test("deleted Instagram 7894 cannot resurrect from Supabase while sibling variants remain", () => {
  const rows = [
    { id: "recAlU4bLFmWDBV4H", content_item_id: "recPOI2nA8AwzLCfS" },
    { id: "recCqQ25AvLeysIlS", content_item_id: "recPOI2nA8AwzLCfS" },
    { id: "reck9cu90TsGp9JxI", content_item_id: "recPOI2nA8AwzLCfS" },
    { id: "rectXNIdVeJEQo4tZ", content_item_id: "recPOI2nA8AwzLCfS" },
  ];
  assert.deepEqual(stripDeletedDuplicateOutputRecords(rows).map(row => row.id), [
    "recCqQ25AvLeysIlS", "reck9cu90TsGp9JxI", "rectXNIdVeJEQo4tZ"
  ]);
});

test("orphan DUMBO Output_IDs 10236/10238/10240 are stripped without Airtable ids", () => {
  const rows = [
    { id: "recKeepIgReel", output_id: 10235, content_item_id: "recnOxCM4ushmXdfW", platform: "Instagram", studio_output_type: "Reel", output_status: "Ready for Review", final_file_url: "https://cdn.example/ig.mp4" },
    { id: "recGhostIg", output_id: 10236, content_item_id: "recnOxCM4ushmXdfW", platform: "Instagram", studio_output_type: "Reel", output_status: "Preparing Assets" },
    { id: "recKeepFbReel", output_id: 10237, content_item_id: "recnOxCM4ushmXdfW", platform: "Facebook", studio_output_type: "Reel", output_status: "Ready for Review", final_file_url: "https://cdn.example/fb.mp4" },
    { id: "recGhostFb", fields: { Output_ID: 10238, Content_Item: ["recnOxCM4ushmXdfW"], Platform: "Facebook", Studio_Output_Type: "Reel", Output_Status: "Preparing Assets" } },
    { id: "recKeepTt", output_id: 10239, content_item_id: "recnOxCM4ushmXdfW", platform: "TikTok", studio_output_type: "Video Draft", output_status: "Ready for Review", studio_preview_url: "https://cdn.example/tt.mp4" },
    { id: "recGhostTt", output_number: 10240, content_item_id: "recnOxCM4ushmXdfW", platform: "TikTok", studio_output_type: "Video", output_status: "Preparing Assets" },
  ];
  assert.deepEqual(
    stripDeletedDuplicateOutputRecords(rows).map((row) => row.id),
    ["recKeepIgReel", "recKeepFbReel", "recKeepTt"],
  );
});

test("collapse drops Preparing Assets sibling when Ready deliverable exists", () => {
  const rows = [
    {
      id: "recReady",
      content_item_id: "recContentSame",
      platform: "Instagram",
      studio_output_type: "Reel",
      output_status: "Ready for Review",
      final_file_url: "https://cdn.example/ready.mp4",
      output_id: 2001,
    },
    {
      id: "recGhost",
      content_item_id: "recContentSame",
      platform: "Instagram",
      studio_output_type: "Reel",
      output_status: "Preparing Assets",
      output_id: 2002,
    },
    {
      id: "recStory",
      content_item_id: "recContentSame",
      platform: "Instagram",
      studio_output_type: "Story",
      output_status: "Ready for Review",
      final_file_url: "https://cdn.example/story.jpg",
      output_id: 2003,
    },
  ];
  assert.deepEqual(collapseSupersededSiblingOutputs(rows).map((row) => row.id), [
    "recReady",
    "recStory",
  ]);
});

test("C2094 Battery Park: In Production mirror twins collapse against Ready for Review package", () => {
  const content = "recPBmCmPvWX9oj5t";
  const ready = (id, n, platform, type) => ({
    id,
    fields: {
      Output_ID: n,
      Content_Item: [content],
      Platform: platform,
      Studio_Output_Type: type,
      Output_Status: "Ready for Review",
      Render_Status: "Rendered",
      Final_File_URL: `https://cdn.example/${n}.mp4`,
    },
  });
  const ghost = (id, n, platform, type) => ({
    id,
    fields: {
      Output_ID: n,
      Content_Item: [content],
      Platform: platform,
      Studio_Output_Type: type,
      Output_Status: "In Production",
    },
  });
  const rows = [
    ready("recumjXQiNCXZWtVx", 10408, "Instagram", "Reel"),
    ghost("recUk2dHAy46NC1m1", 10409, "Instagram", "Reel"),
    ready("recAHiD1TqJQcAdMN", 10410, "Facebook", "Reel"),
    ghost("recvEyf19YgvnnYLK", 10411, "Facebook", "Reel"),
    ready("recBMNUUwwS55JRAs", 10412, "TikTok", "Video Draft"),
    ghost("recMRltdcjj1EPYVP", 10413, "TikTok", "Video Draft"),
    ready("recJAvgmZr9y0ed2g", 10414, "YouTube", "Short"),
    ready("rec5d440tAK094p5F", 10415, "Instagram", "Story"),
    ghost("recUeWwgha0wxtAqJ", 10417, "YouTube", "Short"),
    ready("recIYpA0plMhsV3xh", 10418, "Facebook", "Story"),
    ghost("rec2iCOn0znlnw7Au", 10419, "Instagram", "Story"),
    ghost("reccNV0YE7k3ntvmU", 10421, "Facebook", "Story"),
  ];
  const kept = stripDeletedDuplicateOutputRecords(rows).map((row) => row.id);
  assert.deepEqual(kept, [
    "recumjXQiNCXZWtVx",
    "recAHiD1TqJQcAdMN",
    "recBMNUUwwS55JRAs",
    "recJAvgmZr9y0ed2g",
    "rec5d440tAK094p5F",
    "recIYpA0plMhsV3xh",
  ]);
});

test("listSupabaseFactoryDeskPack strips superseded twins before lane filters", async () => {
  const source = await readFile(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");
  const start = source.indexOf("export async function listSupabaseFactoryDeskPack");
  const end = source.indexOf("export function homogenizeUpsertRows", start);
  assert.ok(start >= 0 && end > start, "factory desk pack source slice");
  const slice = source.slice(start, end);
  assert.match(slice, /stripDeletedDuplicateOutputRecords\(rawShapedOutputs\)/);
  assert.match(slice, /purgeOrphanDuplicateOutputNumbers/);
  assert.match(slice, /MANAGEMENT_OUTPUT_SELECT/);
  assert.match(source, /error_messages:studio_management_scan_error_messages/);
  assert.doesNotMatch(slice, /select=\$\{OUTPUT_SELECT\}/);
});


test("Production includes a Factory returned Draft in Supabase revision-open lookup", async () => {
  const oldFetch = globalThis.fetch;
  const calls = [];
  const requestId = "recwSzrkVi1LuwuJW";
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    calls.push(url);
    assert.equal(url.hostname, "example.supabase.co");
    assert.equal(url.pathname.endsWith("/production_requests"), true);
    assert.equal(url.searchParams.get("request_status"), "in.(Promoted,Draft,Ready)");
    assert.match(url.searchParams.get("production_notes") || "", /factory-revision-open/);
    return { ok: true, async text() { return JSON.stringify([{
      airtable_record_id: requestId,
      request_status: "Draft",
      production_notes: "Music revision\\n[factory-revision-open] at=2026-11-18T04:45:45.570Z",
      publish_status: {
        idea_candidate_airtable_id: "recOBKABTNVnxFiny",
        promoted_content_airtable_id: "recRFZDxZ1vx8Mkvn",
      },
    }]); } };
  };
  try {
    const rows = await listSupabaseRevisionOpenProductionRequests({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "secret",
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, requestId);
    assert.equal(rows[0].fields.Request_Status, "Draft");
    assert.equal(rows[0].fields.Promoted_Content_Item[0], "recRFZDxZ1vx8Mkvn");
    assert.equal(calls.length, 1, "read the Supabase authority once and never use Airtable");
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test("Factory resolves a completed review parent beyond the recent request sample", async () => {
  const oldFetch = globalThis.fetch;
  const calls = [];
  const contentId = "recCont1234567890";
  const requestId = "recReq12345678901";
  globalThis.fetch = async (url) => {
    const href = String(url);
    calls.push(href);
    let rows = [];
    if (href.includes("platform_outputs?or=(")) {
      rows = [{
        airtable_record_id: "recOut12345678901",
        content_items: { airtable_record_id: contentId },
        output_number: 9754,
        output_status: "Ready for Review",
        review_status: "Review Sent",
        do_not_publish: false,
      }];
    } else if (href.includes("production_requests?")
      && href.includes("promoted_content_airtable_id=in.")) {
      rows = [{
        airtable_record_id: requestId,
        production_request_id: "PR-9754",
        request_status: "Promoted",
        publish_status: { promoted_content_airtable_id: contentId },
      }];
    }
    return { ok: true, async text() { return JSON.stringify(rows); } };
  };
  try {
    const pack = await listSupabaseFactoryDeskPack({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "secret",
    });
    assert.equal(pack.requests.length, 0, "completed parent must not enter active production lane");
    assert.equal(pack.reviewParentRequests.length, 1);
    assert.equal(pack.reviewParentRequests[0].id, requestId);
    assert.deepEqual(pack.reviewParentRequests[0].fields.Promoted_Content_Item, [contentId]);
    assert.ok(calls.some((url) => url.includes("promoted_content_airtable_id=in.")),
      "Factory must fetch review parents from Supabase by content link");
    assert.ok(calls.every((url) => url.startsWith("https://example.supabase.co/")),
      "Factory parent lookup must not read Airtable");
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test("LA Museum Mile #2212 survives the complete Supabase Factory review pack with six safety-held outputs", async () => {
  const original = globalThis.fetch;
  const contentLegacy = "recsEpUkN36Bx6TLP";
  const profileLegacy = "recF7UAn0LkMZZrWZ";
  const contentUuid = "3ab42ced-2065-4cc3-929a-219d5515cc1c";
  const profileUuid = "aa4b857d-e588-46aa-97ba-77cdd3c25dff";
  const variants = [
    [10827, "Instagram", "Reel", "Not Ready"],
    [10828, "Instagram", "Story", "Not Ready"],
    [10829, "Facebook", "Reel", "Not Ready"],
    [10830, "Facebook", "Story", "Ready to Publish"],
    [10831, "TikTok", "Video Draft", "Ready to Publish"],
    [10832, "YouTube", "Short", "Publishing"],
  ];
  const held = variants.map(([number, platform, studioType, publish]) => ({
    id: "00000000-0000-4000-8000-" + String(number).padStart(12, "0"),
    airtable_record_id: "rec" + String(number).padStart(14, "0"),
    output_number: number,
    content_item_id: contentUuid, content_profile_id: profileUuid,
    content_items: { airtable_record_id: contentLegacy },
    content_profiles: { airtable_record_id: profileLegacy },
    output_status: "Ready for Review", review_status: null,
    render_status: "Rendered", publish_status: publish,
    do_not_publish: true, auto_publish_enabled: false,
    platform, studio_output_type: studioType,
    output_caption: "Approved source-based caption waiting for human inspection.",
    thumbnail_url: "https://media.chicagoshining.com/studio/previews/thumbnails/recsEpUkN36Bx6TLP/cover-9x16.png",
    final_file_url: "https://drive.google.com/file/d/example/view",
    studio_preview_url: "https://media.chicagoshining.com/studio/previews/example.mp4",
    error_messages: { Factory_Review_Handoff_Safety_Hold_At: "2026-11-19T17:02:40Z" },
  }));
  const urls = [];
  globalThis.fetch = async (url) => {
    const href = String(url);
    urls.push(href);
    let rows = [];
    if (href.includes("platform_outputs?or=(output_status.eq.Ready%20for%20Review")) {
      const query = new URL(href).searchParams;
      const offset = Number(query.get("offset") || 0);
      const limit = Number(query.get("limit") || 500);
      rows = held.slice(offset, offset + limit);
    } else if (href.includes("content_profiles?")) {
      rows = [{ id: profileUuid, airtable_record_id: profileLegacy, profile_name: "LA Shining", active: true }];
    } else if (href.includes("content_items?or=(")) {
      rows = [{
        id: contentUuid, airtable_record_id: contentLegacy, content_number: 2212,
        content_title: "Museum Mile Day Plan", content_profile_id: profileUuid,
        content_profiles: { airtable_record_id: profileLegacy },
      }];
    } else if (href.includes("production_requests?")
        && href.includes("promoted_content_airtable_id=in.")) {
      rows = [{
        airtable_record_id: "rectZptYzSfHtDsGt",
        production_request_id: "PR-20261118033503-LQA5WT",
        request_status: "Promoted",
        publish_status: { promoted_content_airtable_id: contentLegacy },
      }];
    }
    return { ok: true, async text() { return JSON.stringify(rows); } };
  };
  try {
    const pack = await listSupabaseFactoryDeskPack({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "redacted_fake_test_key",
    });
    assert.deepEqual(pack.reviewOutputs.map(row => row.fields.Output_ID), variants.map(row => row[0]));
    assert.equal(pack.reviewOutputs.length, 6);
    assert.ok(pack.reviewOutputs.every(row => row.fields.Do_Not_Publish === true));
    assert.ok(pack.reviewOutputs.every(row => row.fields.Content_Item[0] === contentLegacy));
    assert.ok(pack.reviewOutputs.every(row => row.fields.Content_Profile[0] === profileLegacy));
    assert.equal(pack.contentById.get(contentLegacy)?.fields.Content_ID, 2212);
    assert.equal(pack.reviewParentRequests.length, 1);
    assert.ok(urls.some(url => url.includes("platform_outputs?or=(output_status.eq.Ready%20for%20Review")));
    assert.ok(urls.every(url => url.startsWith("https://example.supabase.co/")), "No Airtable reads");
  } finally {
    globalThis.fetch = original;
  }
});

test("Factory Producer reads six linked outputs from Supabase when reciprocal Content Item links are empty", async () => {
  const oldFetch = globalThis.fetch;
  const urls = [];
  const contentId = "recRFZDxZ1vx8Mkvn";
  const contentUuid = "11111111-2222-3333-4444-555555555555";
  const outputs = [
    "recbVMreBYGm99u37", "recjotbYbkRmdSIJE", "recg02Ah7elYAdnk8",
    "recmlvNlHnUbyHVYh", "recyhFQCSLlq3ncqh", "recnUdAtZS57NqoBJ",
  ].map((airtable_record_id, i) => ({
    airtable_record_id,
    output_number: 8000 + i,
    output_status: "Ready for Review",
    review_status: "Review Sent",
    platform: ["TikTok", "Instagram", "Facebook", "Facebook", "Instagram", "YouTube"][i],
    do_not_publish: false,
    // The actual Supabase content FK, not the old Airtable reciprocal array.
    content_item_id: contentUuid,
    content_items: { airtable_record_id: contentId },
    error_messages: {},
  }));
  globalThis.fetch = async (url) => {
    const href = String(url);
    urls.push(href);
    if (href.includes("content_items?airtable_record_id=eq.")) {
      return { ok: true, async text() {
        return JSON.stringify([{ id: contentUuid, airtable_record_id: contentId }]);
      } };
    }
    if (href.includes("platform_outputs?content_item_id=eq.")) {
      return { ok: true, async text() { return JSON.stringify(outputs); } };
    }
    throw new Error("Unexpected request, possible Airtable fallback: " + href);
  };
  try {
    const rows = await listSupabaseContentPlatformOutputs({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "test_secret",
    }, contentId);
    assert.equal(rows.length, 6);
    assert.deepEqual(rows.map((row) => row.id), outputs.map((row) => row.airtable_record_id));
    assert.ok(rows.every((row) => row.fields.Content_Item[0] === contentId));
    assert.ok(rows.every((row) => row.fields.Output_Status === "Ready for Review"));
    assert.ok(urls.every((href) => href.startsWith("https://example.supabase.co/")));
    assert.ok(urls.some((href) => href.includes("error_messages:studio_management_scan_error_messages")));
    assert.ok(urls.every((href) => !href.includes("select=") || !/,error_messages,/.test(href)));
    const source = await readFile(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
    assert.match(source, /return listSupabaseContentPlatformOutputs\(env, contentId\)/);
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test("Supabase content output lookup refuses truncated sibling inventory", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const href = String(url);
    if (href.includes("content_items?")) {
      return { ok: true, async text() {
        return JSON.stringify([{ id: "11111111-2222-3333-4444-555555555555" }]);
      } };
    }
    return { ok: true, async text() {
      return JSON.stringify(Array.from({ length: 3 }, (_, index) => ({
        airtable_record_id: "rec" + String(index).padStart(14, "0"),
      })));
    } };
  };
  try {
    await assert.rejects(
      listSupabaseContentPlatformOutputs({
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "test_secret",
      }, "recRFZDxZ1vx8Mkvn", { limit: 2 }),
      /exceeds safe bound/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("all Studio storage selectors require Supabase and ignore retired Airtable rollback flags", () => {
  const configured = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const staleFlags = {
    STUDIO_READ_SOURCE: "airtable",
    STUDIO_PIPELINE_READ_SOURCE: "airtable",
    STUDIO_CONTENT_READ_SOURCE: "airtable",
    STUDIO_FACTORY_OPS_READ_SOURCE: "airtable",
    STUDIO_HOME_READ_SOURCE: "airtable",
    STUDIO_MUSIC_READ_SOURCE: "airtable",
    STUDIO_ASSETS_READ_SOURCE: "airtable",
    STUDIO_AUTH_READ_SOURCE: "airtable",
    STUDIO_WRITE_SOURCE: "airtable",
    STUDIO_PHASE6_WRITE_SOURCE: "airtable",
  };
  const selectors = [
    studioReadSource, studioPipelineReadSource, studioContentReadSource,
    studioFactoryOpsReadSource, studioHomeReadSource, studioMusicReadSource,
    studioAssetsReadSource, studioAuthReadSource, studioPhase6WriteSource,
  ];
  assert.equal(studioSupabaseConfigured({}), false);
  for (const select of selectors) {
    assert.equal(select({}), "unavailable");
    assert.equal(select(staleFlags), "unavailable");
    assert.equal(select(configured), "supabase");
    assert.equal(select({ ...configured, ...staleFlags }), "supabase");
  }
  const phase = {
    ...configured, ...staleFlags,
    AIRTABLE_PRODUCTION_REQUEST_TABLE_ID: "tblRequests",
    AIRTABLE_MEDIA_TABLE_ID: "tblMedia",
    AIRTABLE_OUTPUT_TABLE_ID: "tblOutputs",
  };
  assert.equal(studioPhase6WritesMode(phase), "supabase_sor_airtable_archived");
  assert.equal(studioPhase6LegacyExportEnabled(phase, "Production Requests"), true);
  assert.equal(studioPhase6LegacyExportEnabled(phase, "tblOutputs"), false);
  assert.ok(STUDIO_SUPABASE_MUSIC_READ_ROUTES.includes("/api/music"));
  assert.ok(STUDIO_SUPABASE_ASSETS_READ_ROUTES.includes("/api/library"));
  assert.ok(STUDIO_SUPABASE_READ_ROUTES.includes("/api/music"));
  assert.ok(STUDIO_SUPABASE_READ_ROUTES.includes("/api/library"));
  for (const field of [
    "Rights_Status", "Studio_Transfer_ID", "Content_Profile",
    "Classification_Status", "Manual_Classification_JSON", "Search_Keywords",
  ]) assert.ok(MEDIA_ASSET_SYNC_FIELDS.includes(field), field);
});

test("supabase circuit opens on repeated pool or statement timeouts", () => {
  resetSupabaseCircuitForTests();
  assert.equal(supabaseCircuitOpen(), false);
  noteSupabaseCircuitFailure(new Error("PGRST003 Timed out acquiring connection from connection pool."));
  assert.equal(supabaseCircuitOpen(), false);
  noteSupabaseCircuitFailure(new Error("canceling statement due to statement timeout 57014"));
  assert.equal(supabaseCircuitOpen(), true);
  noteSupabaseCircuitSuccess();
  assert.equal(supabaseCircuitOpen(), true);
  resetSupabaseCircuitForTests();
  assert.equal(supabaseCircuitOpen(), false);
});

test("airtable-shaped output preserves rec id for approve/creative routes", () => {
  const shaped = airtableShapedOutputFromSupabase({
    airtable_record_id: "recOutput123456789",
    output_number: 42,
    platform: "Instagram",
    output_status: "Ready for Review",
    do_not_publish: false,
    content_item_airtable_id: "recContent12345678",
    error_messages: {
      Publish_Retry_Eligible: true,
      YouTube_Video_ID: "abc123",
    },
  });
  assert.equal(shaped.id, "recOutput123456789");
  assert.equal(shaped.fields.Output_ID, 42);
  assert.deepEqual(shaped.fields.Content_Item, ["recContent12345678"]);
  assert.equal(shaped.fields.Publish_Retry_Eligible, true);
  assert.equal(shaped.fields.YouTube_Video_ID, "abc123");
});

test("overview package evidence shapes into Home Awaiting Approval", () => {
  const CDN = "https://media.chicagoshining.com";
  const ready = airtableShapedOutputFromSupabase({
    airtable_record_id: "recPkgReady000001",
    output_number: 9001,
    platform: "Instagram",
    studio_output_type: "Reel",
    output_status: "Ready for Review",
    review_status: "Review Sent",
    render_status: "Rendered",
    do_not_publish: false,
    output_caption: "Adler Point Skyline Teaser",
    final_file_url: `${CDN}/studio/previews/recPkgReady000001.mp4`,
    thumbnail_url: `${CDN}/studio/previews/recPkgReady000001.jpg`,
  });
  assert.equal(homeOutputContribution(mapOutput(ready, null)).awaiting_approval, 1);

  // When overview omits typed package columns, keep bag evidence (do not wipe
  // Final_File_URL with undefined) so Home can still match Factory Needs eyes.
  const lean = airtableShapedOutputFromSupabase({
    airtable_record_id: "recPkgLean0000001",
    output_number: 9002,
    platform: "Instagram",
    studio_output_type: "Reel",
    output_status: "Ready for Review",
    review_status: "Review Sent",
    render_status: "Rendered",
    do_not_publish: false,
    error_messages: {
      Final_File_URL: `${CDN}/studio/previews/recPkgLean0000001.mp4`,
      Thumbnail_URL: `${CDN}/studio/previews/recPkgLean0000001.jpg`,
      Output_Caption: "Buckingham After Dark",
    },
  });
  assert.match(String(lean.fields.Final_File_URL || ""), /media\.chicagoshining\.com/);
  assert.equal(homeOutputContribution(mapOutput(lean, null)).awaiting_approval, 1);
});


test("packOutputListFields drops typed and huge JSON columns", () => {
  const bag = packOutputListFields({
    Output_ID: 1,
    Platform: "TikTok",
    Publish_Retry_Eligible: true,
    Selected_Assets_JSON: "{\"huge\":true}",
    Manual_Fallback_Required: true,
  });
  assert.equal(bag.Output_ID, undefined);
  assert.equal(bag.Platform, undefined);
  assert.equal(bag.Selected_Assets_JSON, undefined);
  assert.equal(bag.Publish_Retry_Eligible, undefined);
  assert.equal(bag.Manual_Fallback_Required, true);
});

test("mapAirtableOutputToSupabase maps lean Pipeline fields into projection bag", () => {
  const row = mapAirtableOutputToSupabase(
    {
      id: "recOutABCDEFGHIJK",
      fields: {
        Output_ID: 99,
        Platform: "TikTok",
        Output_Status: "Published",
        Content_Item: ["recContentABCDEFGH"],
        Do_Not_Publish: false,
        Publish_Retry_Eligible: true,
        TikTok_Draft_Status: "Draft Delivered",
        Selected_Assets_JSON: "{\"skip\":1}",
      },
    },
    {
      profileUuid: "11111111-1111-1111-1111-111111111111",
      contentUuidByAirtableId: new Map([
        ["recContentABCDEFGH", "22222222-2222-2222-2222-222222222222"],
      ]),
    },
  );
  assert.equal(row.airtable_record_id, "recOutABCDEFGHIJK");
  assert.equal(row.platform, "TikTok");
  assert.equal(row.content_item_id, "22222222-2222-2222-2222-222222222222");
  assert.equal(row.content_profile_id, "11111111-1111-1111-1111-111111111111");
  assert.equal(row.publish_retry_eligible, true);
  assert.equal(row.tiktok_draft_status, "Draft Delivered");
  assert.equal(row.error_messages.Publish_Retry_Eligible, undefined);
  assert.equal(row.error_messages.TikTok_Draft_Status, undefined);
  assert.equal(row.error_messages.Selected_Assets_JSON, undefined);
  assert.equal(row.error_messages._runner_record_projection, undefined);
});

test("full Airtable output write-through stamps the runner record marker", () => {
  const row = mapAirtableOutputToSupabase(
    {
      id: "recOutABCDEFGHIJK",
      fields: {
        Output_ID: 99,
        Platform: "TikTok",
        Content_Item: ["recContentABCDEFGH"],
        Content_Profile: ["recProfileABCDEFGH"],
        Publish_Retry_Eligible: true,
        Selected_Assets_JSON: "{\"clips\":[1]}",
      },
    },
    {
      profileUuid: "11111111-1111-1111-1111-111111111111",
      contentUuidByAirtableId: new Map([
        ["recContentABCDEFGH", "22222222-2222-2222-2222-222222222222"],
      ]),
      fullRecord: true,
    },
  );
  assert.equal(row.error_messages._runner_record_projection, RUNNER_RECORD_PROJECTION);
  assert.deepEqual(row.error_messages._airtable_links, {
    Content_Item: "recContentABCDEFGH",
    Content_Profile: "recProfileABCDEFGH",
  });
  assert.deepEqual(row.selected_assets, { clips: [1] });
  assert.equal(row.error_messages.Selected_Assets_JSON, undefined);
  const shaped = airtableShapedOutputFromSupabase({
    ...row,
    content_item_airtable_id: "recContentABCDEFGH",
    content_profile_airtable_id: "recProfileABCDEFGH",
  });
  assert.equal(shaped.fields._runner_record_projection, undefined);
  assert.equal(shaped.fields.Publish_Retry_Eligible, true);
});

test("unresolved content link and lean sync leave the runner marker off", () => {
  const unresolved = mapAirtableOutputToSupabase(
    {
      id: "recOutABCDEFGHIJK",
      fields: {
        Output_ID: 1,
        Platform: "Instagram",
        Content_Item: ["recContentABCDEFGH"],
        Content_Profile: ["recProfileABCDEFGH"],
      },
    },
    {
      profileUuid: "11111111-1111-1111-1111-111111111111",
      contentUuidByAirtableId: new Map(),
      fullRecord: true,
    },
  );
  assert.equal(unresolved.error_messages._runner_record_projection, undefined);
  const lean = mapAirtableContentToSupabase({
    id: "recContentABCDEFGH",
    fields: { Content_ID: 3, Content_Title: "Pier", Content_Profile: ["recProfileABCDEFGH"] },
  }, "11111111-1111-1111-1111-111111111111");
  assert.equal(lean.extras._runner_record_projection, undefined);
  const full = mapAirtableContentToSupabase({
    id: "recContentABCDEFGH",
    fields: { Content_ID: 3, Content_Title: "Pier", Content_Profile: ["recProfileABCDEFGH"], Content_Type: "Reel" },
  }, "11111111-1111-1111-1111-111111111111", { fullRecord: true });
  assert.equal(full.extras._runner_record_projection, RUNNER_RECORD_PROJECTION);
  assert.equal(full.extras.Content_Type, "Reel");
});

test("content / idea / request shapings keep Airtable ids", () => {
  const content = airtableShapedContentFromSupabase({
    airtable_record_id: "recContentABCDEFGH",
    content_number: 12,
    content_title: "Navy Pier",
    content_status: "Ready",
    extras: { Content_Type: "Vertical Short Video", Asset_Match_Status: "Matched" },
    content_profile_airtable_id: "recProfileABCDEFGH",
  });
  assert.equal(content.id, "recContentABCDEFGH");
  assert.equal(content.fields.Content_Type, "Vertical Short Video");
  assert.deepEqual(content.fields.Content_Profile, ["recProfileABCDEFGH"]);

  const idea = airtableShapedIdeaFromSupabase({
    airtable_record_id: "recIdeaABCDEFGHIJK",
    candidate_title: "Sunset walk",
    status: "Ready",
    payload: {
      Promoted_Content_Record_ID: null,
      "Content Items": [],
      Studio_Photo_Wait_Status: "Waiting",
    },
    content_profile_airtable_id: "recProfileABCDEFGH",
  });
  assert.equal(idea.id, "recIdeaABCDEFGHIJK");
  assert.equal(idea.fields.Studio_Photo_Wait_Status, "Waiting");

  const request = airtableShapedProductionRequestFromSupabase({
    airtable_record_id: "recRequestABCDEFG",
    production_request_id: "PR-9",
    request_status: "Submitted",
    production_job: { step: "audio", percent: 40 },
    publish_status: {
      idea_candidate_airtable_id: "recIdeaABCDEFGHIJK",
      promoted_content_airtable_id: "recContentABCDEFGH",
      Target_Platforms: ["Instagram"],
    },
  });
  assert.equal(request.id, "recRequestABCDEFG");
  assert.deepEqual(request.fields.Idea_Candidate, ["recIdeaABCDEFGHIJK"]);
  assert.match(String(request.fields.Studio_Production_Job_JSON), /"step":"audio"/);
});

test("mapAirtableContent/Idea/Request helpers populate jsonb bags", () => {
  const content = mapAirtableContentToSupabase({
    id: "recContentABCDEFGH",
    fields: {
      Content_ID: 7,
      Content_Title: "Riverwalk",
      Content_Type: "Carousel",
      Asset_Match_Status: "Matched",
    },
  }, "11111111-1111-1111-1111-111111111111");
  assert.equal(content.extras.Content_Type, "Carousel");

  const idea = mapAirtableIdeaToSupabase({
    id: "recIdeaABCDEFGHIJK",
    fields: {
      Candidate_Title: "Bridge lights",
      Candidate_Status: "Ready",
      Content_Profile: ["recProfileABCDEFGH"],
      Studio_Photo_Wait_Status: "Waiting",
    },
  }, "11111111-1111-1111-1111-111111111111");
  assert.equal(idea.payload.Studio_Photo_Wait_Status, "Waiting");
  const shapedIdea = airtableShapedIdeaFromSupabase({
    airtable_record_id: "recIdeaABCDEFGHIJK",
    candidate_title: "Bridge lights",
    payload: { Studio_Photo_Match_JSON: "{\"action\":\"wait\"}", Candidate_Title: "Bridge lights" },
  });
  assert.match(shapedIdea.fields.Studio_Photo_Match_JSON, /wait/);

  const request = mapAirtableProductionRequestToSupabase({
    id: "recRequestABCDEFG",
    fields: {
      Request_Status: "WeirdStatus",
      Idea_Candidate: ["recIdeaABCDEFGHIJK"],
      Studio_Production_Job_JSON: "{\"step\":\"blocked\"}",
    },
  });
  assert.equal(request.request_status, "Draft");
  assert.equal(request.publish_status.idea_candidate_airtable_id, "recIdeaABCDEFGHIJK");
});

test("supabase read-route inventory includes Phase 3, Phase 4, music, and assets", () => {
  assert.ok(STUDIO_SUPABASE_PIPELINE_READ_ROUTES.includes("GET /api/outputs"));
  assert.ok(STUDIO_SUPABASE_PIPELINE_READ_ROUTES.includes("GET /api/outputs/schedule-grid"));
  assert.ok(STUDIO_SUPABASE_PHASE4_READ_ROUTES.includes("GET /api/content"));
  assert.ok(STUDIO_SUPABASE_PHASE4_READ_ROUTES.includes("GET /api/profiles/overview"));
  assert.ok(STUDIO_SUPABASE_PHASE4_READ_ROUTES.includes("GET /api/factory/desk"));
  assert.ok(STUDIO_SUPABASE_PHASE4_READ_ROUTES.includes("GET /api/operations/queue"));
  assert.ok(STUDIO_SUPABASE_MUSIC_READ_ROUTES.includes("/api/music"));
  assert.ok(STUDIO_SUPABASE_ASSETS_READ_ROUTES.includes("/api/library"));
  assert.equal(
    STUDIO_SUPABASE_READ_ROUTES.length,
    STUDIO_SUPABASE_PIPELINE_READ_ROUTES.length
      + STUDIO_SUPABASE_PHASE4_READ_ROUTES.length
      + STUDIO_SUPABASE_MUSIC_READ_ROUTES.length
      + STUDIO_SUPABASE_ASSETS_READ_ROUTES.length,
  );
});

test("supabaseRestAll pages past PostgREST max-rows so overview counts stay complete", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const offset = Number(new URL(url).searchParams.get("offset") || 0);
    const limit = Number(new URL(url).searchParams.get("limit") || 0);
    const start = offset + 1;
    const rows = [];
    for (let i = 0; i < limit && start + i <= 2500; i += 1) {
      rows.push({ id: start + i });
    }
    return {
      ok: true,
      async text() { return JSON.stringify(rows); },
    };
  };
  try {
    const rows = await supabaseRestAll(
      { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test" },
      "platform_outputs?select=id&order=output_number.desc.nullslast&limit=10000",
      { pageSize: 1000, maxRows: 10000 },
    );
    assert.equal(rows.length, 2500);
    assert.equal(calls.length, 3);
    assert.match(calls[0], /limit=1000&offset=0/);
    assert.match(calls[1], /limit=1000&offset=1000/);
    assert.match(calls[2], /limit=1000&offset=2000/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("overview pack pages open rows and keeps blank statuses", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    calls.push({ href, prefer: init?.headers?.Prefer || "", signal: init?.signal || null });
    const path = new URL(href).pathname;
    if (path.endsWith("/content_profiles")) {
      assert.match(href,/airtable_record_id=in\.\(recF7UAn0LkMZZrWZ,recpNlNn6U6eq0M9r\)/);
      return { ok: true, async text() { return JSON.stringify([
        {id:"aa4b857d-e588-46aa-97ba-77cdd3c25dff",airtable_record_id:"recF7UAn0LkMZZrWZ"},
        {id:"65e9071a-d2fd-4898-88a4-111bf8a3bfb5",airtable_record_id:"recpNlNn6U6eq0M9r"},
      ]); } };
    }
    if (path.endsWith("/platform_outputs")) {
      if (!href.includes("aa4b857d-e588-46aa-97ba-77cdd3c25dff")) {
        return { ok: true, async text() { return "[]"; } };
      }
      return {
        ok: true,
        async text() {
          return JSON.stringify([{
            airtable_record_id: "recOpenOutput00001",
            content_profile_id: "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
            output_number: 411,
            output_status: null,
            publish_status: "Scheduled",
            platform: "Instagram",
          }, ...[true,false].map((auto, i) => {
            const columns = new URL(href).searchParams.get("select").split(",");
            return {
              airtable_record_id: i ? "recManualHold00001" : "recAutoDue00000001",
              content_profile_id: "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
              output_number: 412 + i,
              output_status: "Approved for Publishing",
              review_status: "Approved",
              publish_status: "Ready to Schedule",
              platform: "Instagram",
              do_not_publish: false,
              scheduled_post_date: "2026-11-23T10:00:00Z",
              error_messages: {},
              ...(columns.includes("auto_publish_enabled") ? {auto_publish_enabled: auto} : {}),
            };
          })]);
        },
      };
    }
    return { ok: true, async text() { return "[]"; } };
  };
  try {
    const pack = await listSupabaseOverviewPack(
      { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test" },
      {
        profileAirtableIds: ["recF7UAn0LkMZZrWZ", "recpNlNn6U6eq0M9r"],
        includeIdeas: false,
      },
    );
    const profileCalls = calls.filter((call) => call.href.includes("/content_profiles"));
    assert.equal(profileCalls.length, 1);
    for (const profileCall of profileCalls) {
      assert.equal(profileCall.prefer, "count=none");
      assert.ok(profileCall.signal);
    }
    const outputCalls = calls.filter((call) => call.href.includes("/platform_outputs"));
    assert.equal(outputCalls.length, 2);
    for (const outputCall of outputCalls) {
      assert.equal(outputCall.prefer, "count=none");
      assert.match(outputCall.href, /content_profile_id=eq\./);
      assert.match(outputCall.href, /or=\(do_not_publish\.eq\.false,publish_status\.eq\.Failed,output_status\.eq\.Failed,render_status\.eq\.Failed\)/);
      assert.match(outputCall.href, /output_status\.is\.null/);
      assert.match(outputCall.href, /output_status\.neq\.Published/);
      assert.match(outputCall.href, /output_status\.neq\.Cancelled/);
      assert.match(outputCall.href, /publish_status\.is\.null/);
      assert.match(outputCall.href, /publish_status\.neq\.Published/);
      // Package evidence required so Home Awaiting Approval = Factory Needs eyes.
      assert.match(outputCall.href, /output_caption/);
      assert.match(outputCall.href, /final_file_url/);
      assert.match(outputCall.href, /thumbnail_url/);
      assert.match(outputCall.href, /selected_clip_count/);
      assert.ok(new URL(outputCall.href).searchParams.get("select").split(",").includes("auto_publish_enabled"));
      assert.doesNotMatch(outputCall.href, /content_items\(/);
    }
    assert.equal(calls.some((call) => call.href.includes("idea_candidates")), false);
    assert.equal(pack.profilesMissing, false);
    assert.equal(pack.outputs.length, 3);
    assert.equal(pack.outputs[0].id, "recOpenOutput00001");
    assert.deepEqual(pack.outputs[0].fields.Content_Profile, ["recF7UAn0LkMZZrWZ"]);
    const clock = Date.parse("2026-11-26T12:00:00Z");
    const auto = pack.outputs.find(row => row.fields.Output_ID === 412);
    const manual = pack.outputs.find(row => row.fields.Output_ID === 413);
    assert.equal(auto.fields.Auto_Publish_Enabled, true);
    assert.equal(manual.fields.Auto_Publish_Enabled, false);
    assert.equal(homeOutputContribution(mapOutput(auto, null),clock).overdue_unpublished, 1);
    assert.equal(homeOutputContribution(mapOutput(manual, null),clock).overdue_unpublished, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("overview pack ideas query excludes promoted status and blank promotion ids", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    calls.push(href);
    const path = new URL(href).pathname;
    if (path.endsWith("/content_profiles")) {
      return { ok: true, async text() { return JSON.stringify([{ id: "aa4b857d-e588-46aa-97ba-77cdd3c25dff", airtable_record_id:"recF7UAn0LkMZZrWZ" }]); } };
    }
    if (path.endsWith("/platform_outputs")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([{
            airtable_record_id: "recOpenOutput00001",
            content_profile_id: "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
            output_number: 411,
            output_status: "Ready for Review",
            publish_status: null,
            platform: "Instagram",
          }]);
        },
      };
    }
    if (path.endsWith("/idea_candidates")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([{
            airtable_record_id: "recOpenIdea0000001",
            content_profile_id: "aa4b857d-e588-46aa-97ba-77cdd3c25dff",
            status: "Generated",
            promoted: null,
            content_items: [],
          }]);
        },
      };
    }
    return { ok: true, async text() { return "[]"; } };
  };
  try {
    const pack = await listSupabaseOverviewPack(
      { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test" },
      { profileAirtableIds: ["recF7UAn0LkMZZrWZ"], includeIdeas: true },
    );
    const ideaCall = calls.find((href) => href.includes("/idea_candidates"));
    assert.ok(ideaCall);
    assert.match(ideaCall, /status\.neq\.Promoted/);
    assert.match(ideaCall, /payload-%3E%3EPromoted_Content_Record_ID\.is\.null/);
    assert.match(ideaCall, /select=.*status/);
    assert.equal(pack.ideas.length, 1);
    assert.equal(pack.ideas[0].fields.Candidate_Status, "Generated");
    assert.equal(pack.ideas[0].fields.Promoted_Content_Record_ID, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("overview pack aborts a hung profile lookup before the 26s race", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => {
    const signal = init?.signal;
    if (!signal) return;
    if (signal.aborted) {
      const error = new Error("The operation was aborted");
      error.name = "AbortError";
      reject(error);
      return;
    }
    signal.addEventListener("abort", () => {
      const error = new Error("The operation was aborted");
      error.name = "AbortError";
      reject(error);
    });
  });
  try {
    const pending = listSupabaseOverviewPack(
      { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test" },
      { profileAirtableIds: ["recF7UAn0LkMZZrWZ"], includeIdeas: false },
    );
    const rejected = assert.rejects(pending, /supabase overview pack timed out after 18s/);
    mock.timers.tick(18000);
    await rejected;
  } finally {
    globalThis.fetch = originalFetch;
    mock.timers.reset();
  }
});

test("worker wires supabase phase4 reads behind the same flag", async () => {
  const worker = readStudioWorkerSource();
  assert.match(worker, /version: "0\.10\.\d+(?:-[\w.-]+)?"/);
  assert.match(worker, /skipSupabaseWriteThrough/);
  assert.match(worker, /supabaseCircuitOpen/);
  assert.match(worker, /studio_supabase_pipeline_reads_v1: true/);
  assert.match(worker, /studio_supabase_phase3_stable_v1: true/);
  assert.match(worker, /studio_supabase_phase4_reads_v1: true/);
  assert.match(worker, /studio_supabase_schedule_writethrough_v1: true/);
  assert.match(worker, /studio_supabase_approve_writethrough_v1: true/);
  assert.match(worker, /studio_supabase_phase5_writes_v1: true/);
  assert.match(worker, /studio_supabase_phase6_writes_v1: true/);
  assert.match(worker, /studioSupabaseWriteThroughAirtableMutation/);
  assert.match(worker, /syncAirtableContentRowToSupabase/);
  assert.match(worker, /syncAirtableProductionRequestRowToSupabase/);
  assert.match(worker, /enqueueStudioSideEffectOutbox/);
  assert.match(worker, /phase5_writes: studioPhase5WritesMode\(env\)/);
  assert.match(worker, /studio_write_source: studioWriteSource\(env\)/);
  assert.match(worker, /studioLegacyExportEnabled/);
  assert.match(worker, /studioSupabaseCommitOutputContentFirst/);


  assert.match(worker, /0\.10\.995-produce-job-persist/);
  assert.match(worker, /studio_auth_airtable_cache_v1: true/);
  assert.match(worker, /studio_supabase_auth_reads_v1: true/);
  assert.match(worker, /studio_supabase_auth_prove_v1: true/);
  assert.match(worker, /studio_supabase_assets_reads_v1: true/);
  assert.match(worker, /studio_supabase_assets_densify_catchup_v1: true/);
  assert.match(worker, /studio_supabase_assets_densify_oneshot_v1: true/);
  assert.match(worker, /studio_supabase_assets_densify_media_only_v1: true/);
  assert.match(worker, /studio_supabase_assets_densify_null_sanitize_v1: true/);
  assert.match(worker, /studio_supabase_media_reconcile_v1: true/);
  assert.match(worker, /studio_auth_read_source: studioAuthReadSource\(env\)/);
  assert.match(worker, /studio_assets_read_source: studioAssetsReadSource\(env\)/);
  assert.match(worker, /phase6_writes: studioPhase6WritesMode\(env\)/);
  assert.match(worker, /phase6_write_tables: \["production_requests", "media_assets", "studio_media_transfer_queue", "studio_media_transfer_targets"\]/);
  assert.match(worker, /phase6_backfill: "media_and_queue"/);
  assert.match(worker, /phase6_backfill_tables: \["media_assets", "studio_media_transfer_queue"\]/);
  assert.match(worker, /phase5_runner_projection_backfill: true/);
  assert.match(worker, /supabase_only_crud_uncommitted/);
  assert.match(worker, /syncAirtableMediaAssetRowToSupabase/);
  assert.match(worker, /syncAirtableTransferQueueRowToSupabase/);
  const syncModule = await readFile(path.join(here, "supabase-pipeline-reads.mjs"), "utf8");
  assert.match(syncModule, /export async function syncRecentMediaAssetsToSupabase/);
  assert.match(syncModule, /export async function syncRecentTransferQueueToSupabase/);
  assert.match(syncModule, /export async function backfillRunnerRecordProjections/);
  assert.match(syncModule, /media_assets: media/);
  assert.match(syncModule, /studio_media_transfer_queue: queue/);
  assert.match(syncModule, /runner_record_projections: runnerMarkers/);
  assert.match(worker, /Canonical Supabase read unavailable; no legacy archive fallback/);
  assert.match(worker, /from "\.\/supabase-pipeline-reads\.mjs"/);
  assert.match(worker, /listSupabaseContentItems/);
  assert.match(worker, /listSupabaseOverviewPack/);
  assert.match(worker, /listSupabaseFactoryDeskPack/);
  assert.match(worker, /buildPipelineOutputsPayloadFromSupabase/);
  assert.match(worker, /listSupabaseScheduleGrid/);
  assert.match(worker, /syncAirtableOutputRowToSupabase/);
  assert.match(worker, /studioSupabaseWriteThroughOutput/);
  assert.match(worker, /supabase \$\{label\} write-through failed/);
  assert.match(worker, /\/api\/ops\/supabase\/sync/);
  assert.match(worker, /studioSyncSupabasePipelineReads/);
  assert.match(worker, /listOpenOutputs/);
  assert.match(worker, /getStudioSupabaseSyncStatus/);
  assert.match(worker, /studio_read_source: studioReadSource\(env\)/);
  assert.match(worker, /studio_pipeline_read_source: studioPipelineReadSource\(env\)/);
  assert.match(worker, /studio_content_read_source: studioContentReadSource\(env\)/);
  assert.match(worker, /studio_factory_ops_read_source: studioFactoryOpsReadSource\(env\)/);
  assert.match(worker, /studio_home_read_source: studioHomeReadSource\(env\)/);
  assert.match(worker, /studio_music_read_source: studioMusicReadSource\(env\)/);
  assert.match(worker, /studio_supabase_pipeline_read_routes: STUDIO_SUPABASE_PIPELINE_READ_ROUTES/);
  assert.match(worker, /studio_supabase_music_read_routes: STUDIO_SUPABASE_MUSIC_READ_ROUTES/);
  const release = /version: "0\.10\.(\d+)-[^"]+"/.exec(worker);
  assert.ok(release, "Worker /health must identify a versioned release");
  assert.ok(Number(release[1]) >= 819, "Assets densify oneshot cannot regress behind Worker 0.10.819");
  assert.match(
    await readFile(path.join(here, "worker-functions-03.mjs"), "utf8"),
    /auth_tables: result\?\.auth_tables/,
  );
  const pipelineFns = await readFile(path.join(here, "worker-functions-03.mjs"), "utf8");
  assert.match(pipelineFns, /media_reconcile/);
  assert.match(pipelineFns, /studioPipelineReadSource\(env\) === "supabase"/);
  assert.match(pipelineFns, /studioContentReadSource\(env\) === "supabase"/);
  assert.match(pipelineFns, /studioMusicReadSource\(env\) === "supabase"/);
  assert.match(pipelineFns, /studioAssetsReadSource\(env\) === "supabase"/);
  assert.match(pipelineFns, /listSupabaseMusicRecords/);
  assert.match(pipelineFns, /listSupabaseAssetLibraryRecords/);
  assert.match(pipelineFns, /supabase music list read failed/);
  assert.match(pipelineFns, /supabase asset library list failed/);
  assert.match(pipelineFns, /factory_ops_read_source: studioFactoryOpsReadSource\(env\)/);
  assert.match(pipelineFns, /home_read_source: studioHomeReadSource\(env\)/);
  assert.match(pipelineFns, /music_read_source: studioMusicReadSource\(env\)/);
  assert.match(pipelineFns, /assets_read_source: studioAssetsReadSource\(env\)/);
  assert.match(pipelineFns, /payload\?\.media_limit/);
  assert.match(pipelineFns, /skipMediaAssetsBackfill/);
  assert.match(pipelineFns, /mediaLimit,/);
  assert.match(pipelineFns, /payload\?\.media_only === true/);
  assert.match(pipelineFns, /options\.mediaOnly === true/);
  assert.match(pipelineFns, /syncRecentMediaAssetsToSupabase/);
  const factoryFns = await readFile(path.join(here, "worker-functions-04.mjs"), "utf8");
  const queueStart = factoryFns.indexOf("export async function getStudioOperationsQueue");
  const queueEnd = factoryFns.indexOf("export async function getFactoryDesk");
  assert.match(factoryFns.slice(queueStart, queueEnd), /studioFactoryOpsReadSource\(env\) === "supabase"/);
  assert.doesNotMatch(factoryFns.slice(queueStart, queueEnd), /studioReadSource\(env\) === "supabase"/);
  assert.doesNotMatch(factoryFns.slice(queueStart, queueEnd), /studioHomeReadSource\(env\) === "supabase"/);
  const overviewStart = factoryFns.indexOf("export async function buildStudioProfilesOverviewRows");
  const overviewEnd = factoryFns.indexOf("/*__STUDIO_WORKER_END:buildStudioProfilesOverviewRows__*/");
  assert.match(factoryFns.slice(overviewStart, overviewEnd), /studioHomeReadSource\(env\) === "supabase"/);
  assert.doesNotMatch(factoryFns.slice(overviewStart, overviewEnd), /if \(false &&/);
  assert.doesNotMatch(factoryFns.slice(overviewStart, overviewEnd), /studioReadSource\(env\) === "supabase"/);
  const deskFns = await readFile(path.join(here, "worker-functions-02.mjs"), "utf8");
  const ideaStart = deskFns.indexOf("export async function loadFactoryIdeaCandidates");
  const ideaEnd = deskFns.indexOf("/*__STUDIO_WORKER_END:loadFactoryIdeaCandidates__*/");
  assert.match(deskFns.slice(ideaStart, ideaEnd), /studioFactoryOpsReadSource\(env\) === "supabase"/);
  assert.doesNotMatch(deskFns.slice(ideaStart, ideaEnd), /studioReadSource\(env\) === "supabase"/);
  assert.doesNotMatch(
    pipelineFns.slice(pipelineFns.indexOf("listOutputScheduleGrid"), pipelineFns.indexOf("buildPipelineOutputsPayloadFromSupabase")),
    /studioReadSource\(env\) === "supabase"/,
  );
  assert.match(worker, /studio_supabase_last_sync_at/);
  assert.match(worker, /STUDIO_SUPABASE_READ_ROUTES/);
  assert.match(worker, /supabase content list read failed/);
  assert.match(worker, /supabase profiles overview read failed/);
  assert.match(worker, /supabase factory\/ops queue read failed/);
  assert.match(worker, /schemaVersion: 6/);
  assert.match(worker, /ideaLimit: options\.ideaLimit \?\? 2000/);
  assert.match(worker, /studio_supabase_sync_shrink_v1: true/);


  assert.match(worker, /0\.10\.995-produce-job-persist/);
  assert.match(worker, /skipMediaAssetsBackfill: false/);
  assert.match(pipelineFns, /auth_read_source: studioAuthReadSource\(env\)/);
  assert.match(pipelineFns, /assets_read_source: studioAssetsReadSource\(env\)/);
  assert.match(pipelineFns, /getStudioSupabaseAuthProve/);
  assert.match(pipelineFns, /proveStudioAuthorizationSources/);
  assert.match(worker, /skipTransferQueueBackfill: deferPhase6Catchup/);
  assert.match(worker, /ideaLimit: 600/);
  assert.match(worker, /mediaLimit: 600/);
  assert.match(worker, /queueLimit: 50/);
  assert.match(worker, /markerBackfillLimit: 10/);
  assert.match(worker, /mediaLimit: options\.mediaLimit/);
  assert.match(worker, /queueLimit: options\.queueLimit/);
  assert.match(worker, /markerBackfillLimit: options\.markerBackfillLimit/);
  assert.match(worker, /usedSupabaseOutputs/);
  assert.match(worker, /Reuse last-good Ideas counts/);
  assert.match(worker, /must not block that output rebuild/);
  assert.match(worker, /includeIdeas/);
  const factoryFnsHome = await readFile(path.join(here, "worker-functions-04.mjs"), "utf8");
  const homePack = factoryFnsHome.slice(
    factoryFnsHome.indexOf("export async function buildStudioProfilesOverviewRows"),
    factoryFnsHome.indexOf("/*__STUDIO_WORKER_END:buildStudioProfilesOverviewRows__*/"),
  );
  assert.match(homePack, /includeIdeas: missingIdeaCounts/);
  assert.match(homePack, /ideasSource = "supabase"/);
  assert.match(homePack, /listStudioOverviewUnpromotedIdeas/);
  const reads = await readFile(path.join(here, "supabase-pipeline-reads.mjs"), "utf8");
  assert.match(reads, /export async function supabaseRestAll/);
  assert.match(reads, /listSupabaseOverviewPack[\s\S]*supabaseRestAll/);
  assert.match(reads, /output_status\.is\.null,and\(output_status\.neq\.Published,output_status\.neq\.Cancelled\)/);
  assert.match(reads, /publish_status\.is\.null,publish_status\.neq\.Published/);
  assert.match(reads, /Prefer: "count=none"/);
  assert.match(reads, /OVERVIEW_OUTPUT_SELECT/);
  assert.match(reads, /OVERVIEW_OUTPUT_SELECT[\s\S]*?output_caption[\s\S]*?final_file_url[\s\S]*?thumbnail_url[\s\S]*?selected_clip_count/);
  assert.match(reads, /OVERVIEW_OPEN_IDEA_FILTER/);
  assert.match(reads, /status\.neq\.Promoted/);
  assert.match(reads, /payload-%3E%3EPromoted_Content_Record_ID\.is\.null/);
  assert.match(reads, /supabase overview pack timed out after 18s/);
  assert.match(reads, /const controller = new AbortController\(\);[\s\S]*const resolved = await supabaseRest\(env,[\s\S]*airtable_record_id=in\.[\s\S]*\{ signal, headers: pageHeaders \}/);
  assert.match(reads, /export async function resolveSupabaseProfileId\(env, airtableProfileId, options = \{\}\)/);
  assert.match(reads, /promoted:payload-%3E%3EPromoted_Content_Record_ID/);
  assert.match(reads, /"status"/);
  assert.match(reads, /const \[outputGroups, ideaResult\] = await Promise\.all/);
  assert.match(reads, /Keep promotion keys even on the lean fallback/);
  assert.match(reads, /"Promoted_Content_Record_ID",\s*"Content Items"/);
});

test("phase4 docs exist", async () => {
  const readme = await readFile(path.join(here, "../../docs/supabase-migration/phase4/README.md"), "utf8");
  assert.match(readme, /Phase 4/);
  assert.match(readme, /GET \/api\/content/);
  assert.match(readme, /GET \/api\/profiles\/overview/);
  assert.match(readme, /GET \/api\/factory\/desk/);
});

const supabaseEnv = {
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  AIRTABLE_OUTPUT_TABLE_ID: "tblOutputs",
  AIRTABLE_CONTENT_TABLE_ID: "tblContent",
};

test("phase 5 content write-through patches present columns when profile is unresolved", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  const canonicalId = "89f98c73-c39a-4ae4-a7ba-ec611ec91ca5";
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    const method = String(init?.method || "GET");
    calls.push({ url: href, method, body: init?.body || "" });
    if (method === "GET" && href.includes("select=id,extras")) {
      return { ok: true, async text() { return JSON.stringify([{id:canonicalId,extras:{Source_Candidate:["recSource1"]}}]); } };
    }
    if (method === "GET" && href.includes("select=airtable_record_id,extras")) {
      return { ok: true, async text() { return JSON.stringify([{airtable_record_id:"recContent1",extras:{Source_Candidate:["recSource1"]}}]); } };
    }
    if (method === "PATCH") {
      return { ok: true, async text() { return JSON.stringify([{id:canonicalId}]); } };
    }
    return { ok: true, async text() { return "[]"; } };
  };
  try {
    const result = await syncAirtableContentRowToSupabase(supabaseEnv, {
      id: "recContent1",
      fields: { Content_ID: 12, Content_Status: "Thumbnail Ready", Content_Title: "Pier" },
    });
    assert.equal(result.mode, "patch");
    const patch = calls.find((call) => call.method === "PATCH");
    assert.ok(patch);
    assert.match(patch.url, /content_items\?airtable_record_id=eq\.recContent1/);
    const body = JSON.parse(patch.body);
    assert.equal(body.content_number, 12);
    assert.equal(body.content_title, "Pier");
    assert.equal(body.content_status, "Thumbnail Ready");
    assert.equal(body.content_profile_id, undefined);
    assert.equal(body.extras, undefined, "typed-only PATCH must preserve original extras");
    assert.equal(calls.some(call => call.method === "POST"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("sparse approve fullRecord write-through patches present columns only", async () => {
  const { outputRecordHasDensifiedIdentity } = await import("./supabase-pipeline-reads.mjs");
  assert.equal(outputRecordHasDensifiedIdentity({
    id: "recSparse",
    fields: {
      Review_Status: "Approved",
      Output_Status: "Approved for Publishing",
      Publish_Status: "Ready to Schedule",
      Scheduled_Post_Date: "2027-01-11T16:30:00.000Z",
      Auto_Publish_Enabled: true,
    },
  }), false);
  assert.equal(outputRecordHasDensifiedIdentity({
    id: "recDense",
    fields: { Output_ID: 10381, Platform: "Instagram", Platform_Output_Type: "Instagram Reel" },
  }), true);

  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", body: init?.body || "" });
    if (String(url).includes("select=error_messages")) {
      return { ok: true, async text() { return JSON.stringify([{
        error_messages: { _runner_record_projection: "v1", Output_Notes: "keep" },
      }]); } };
    }
    return { ok: true, async text() { return ""; } };
  };
  try {
    const sparse = await syncAirtableOutputRowToSupabase(supabaseEnv, {
      id: "recSparseApprove",
      fields: {
        Review_Status: "Approved",
        Output_Status: "Approved for Publishing",
        Publish_Status: "Ready to Schedule",
        Scheduled_Post_Date: "2027-01-11T16:30:00.000Z",
        Auto_Publish_Enabled: true,
        Publish_Method: "Automated",
      },
    }, { fullRecord: true });
    assert.equal(sparse.mode, "patch");
    const patch = calls.find((call) => call.method === "PATCH" && call.url.includes("platform_outputs"));
    assert.ok(patch, "expected PATCH not upsert");
    const body = JSON.parse(patch.body);
    assert.equal(body.review_status, "Approved");
    assert.equal(body.output_status, "Approved for Publishing");
    assert.equal(body.publish_status, "Ready to Schedule");
    assert.equal(body.auto_publish_enabled, true);
    assert.equal(Object.hasOwn(body, "output_number"), false);
    assert.equal(Object.hasOwn(body, "platform"), false);
    assert.equal(Object.hasOwn(body, "content_item_id"), false);
    assert.equal(Object.hasOwn(body, "platform_output_type"), false);
    assert.equal(calls.some((call) => call.method === "POST"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("lean output upsert keeps a stored runner marker", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", body: init?.body || "" });
    if (String(url).includes("content_profiles")) {
      return { ok: true, async text() { return JSON.stringify([{ id: "prof-uuid" }]); } };
    }
    if (String(url).includes("error_messages") && (init?.method || "GET") === "GET") {
      return { ok: true, async text() { return JSON.stringify([{
        airtable_record_id: "recOutput1",
        error_messages: { _runner_record_projection: "v1", _airtable_links: { Content_Item: "recContent1" }, Output_Notes: "old" },
      }]); } };
    }
    return { ok: true, async text() { return ""; } };
  };
  try {
    const result = await syncAirtableOutputRowToSupabase(supabaseEnv, {
      id: "recOutput1",
      fields: {
        Output_ID: 4,
        Platform: "Instagram",
        Content_Profile: ["recProfile1"],
        Publish_Retry_Eligible: true,
        Studio_Publish_Dispatch_Note: "reconcile: ok",
      },
    });
    assert.equal(result.mode, "patch");
    const patch = calls.find((call) => call.method === "PATCH" && call.url.includes("platform_outputs"));
    const row = JSON.parse(patch.body);
    assert.equal(row.error_messages._runner_record_projection, "v1");
    assert.equal(row.publish_retry_eligible, true);
    assert.equal(row.output_number, 4);
    assert.equal(row.platform, "Instagram");
    assert.equal(Object.hasOwn(row, "scheduled_post_date"), false);
    assert.equal(Object.hasOwn(row, "publish_status"), false);
    assert.equal(row.error_messages.Publish_Retry_Eligible, undefined);
    assert.equal(row.error_messages.Output_Notes, "old");
    assert.equal(row.error_messages.Studio_Publish_Dispatch_Note, "reconcile: ok");
    assert.equal(row.error_messages._airtable_links.Content_Item, "recContent1");
    const unmarkedLean = retainProjectionKeys(
      { Output_Notes: "stale" },
      { Publish_Retry_Eligible: true },
    );
    assert.equal(unmarkedLean.Output_Notes, undefined);
    assert.equal(unmarkedLean.Publish_Retry_Eligible, true);
    const unmarkedStamp = retainProjectionKeys(
      { Output_Notes: "stale", TikTok_Draft_Publish_ID: "v_inbox_url~keep" },
      { TikTok_Draft_Last_Checked_At: "2026-11-13T04:40:00.000Z" },
      { merge: true },
    );
    assert.equal(unmarkedStamp.Output_Notes, "stale");
    assert.equal(unmarkedStamp.TikTok_Draft_Publish_ID, "v_inbox_url~keep");
    assert.equal(unmarkedStamp.TikTok_Draft_Last_Checked_At, "2026-11-13T04:40:00.000Z");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("desk heal candidate lists read Supabase and keep the note bag", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return { ok: true, async text() { return JSON.stringify([{
      airtable_record_id: "recHeal1",
      output_number: 3200,
      output_status: "In Production",
      review_status: "Changes Requested",
      render_status: "Rendered",
      publish_status: "Not Ready",
      do_not_publish: false,
      final_file_url: "https://media.chicagoshining.com/final.mp4",
      updated_at: "2026-11-12T05:00:00.000Z",
      error_messages: {
        Publish_Error_Stage: "TTD0_ROUTE",
        Review_Notes: "operator note",
        Auto_Publish_Enabled: true,
      },
    }]); } };
  };
  try {
    const rows = await listSupabaseDeskHealOutputs(
      { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "secret" },
      { kind: "phantom_rerender", limit: 24 },
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, "recHeal1");
    assert.equal(rows[0].fields.Output_Status, "In Production");
    assert.equal(rows[0].fields.Final_File_URL, "https://media.chicagoshining.com/final.mp4");
    assert.equal(rows[0].fields.Review_Notes, "operator note");
    assert.equal(rows[0].fields.Publish_Error_Stage, "TTD0_ROUTE");
    assert.equal(rows[0].fields.Updated_At, "2026-11-12T05:00:00.000Z");
    const url = calls[0];
    assert.match(url, /platform_outputs\?/);
    assert.match(url, /output_status=eq\.In%20Production/);
    assert.match(url, /review_status=eq\.Changes%20Requested/);
    assert.match(url, /render_status\.eq\.Native%20Photo%20Route/);
    assert.match(url, /order=output_number\.desc/);
    assert.doesNotMatch(url, /api\.airtable\.com/);
    const page = await listSupabaseDeskHealPage(
      { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "secret" },
      { kind: "fb_preapproval", limit: 1, offset: 0 },
    );
    assert.equal(page.records.length, 1);
    assert.equal(page.offset, "1");
    assert.match(calls.at(-1), /Publish_Error_Stage\.eq\.FBS3_RATE_LIMIT/);
    assert.match(calls.at(-1), /offset=0/);
    const stalePage = await listSupabaseDeskHealPage(
      { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "secret" },
      { kind: "ig_stale_reel", limit: 1, offset: 0, cutoffIso: "2026-11-12T06:00:00.000Z" },
    );
    assert.equal(stalePage.records.length, 1);
    assert.match(calls.at(-1), /Publish_Locked_By\.eq\.AP1-IG/);
    assert.match(calls.at(-1), /Publish_Locked_At\.lt\.2026-11-12T06%3A00%3A00\.000Z/);
    const staleAudit = await readFile(new URL("./qa-ig-stale-upload.mjs", import.meta.url), "utf8");
    assert.match(staleAudit, /kind: "ig_stale_reel"/);
    assert.match(staleAudit, /observed\.id\)/);
    const worker = readStudioWorkerSource();
    for (const marker of [
      "stale_rfr", "phantom_rerender", "live_failed",
      "ttd_processing_missing_id", "tiktok_wiped_approval",
      "native_photo", "ig_too_many", "ig_verify_race", "ig_poll_failure", "ig_rate_limit",
      "fb_story_evidenced", "fb_note_recovery",
    ]) {
      assert.match(worker, new RegExp(`studioListDeskHealOutputs\\(env, "${marker}"`));
    }
    for (const marker of ["fb_story_remote", "fb_preapproval", "failed_status"]) {
      assert.match(worker, new RegExp(`studioScanDeskHealOutputs\\(env, "${marker}"`));
    }
    // #3466: the direct Supabase-only receipt-backed adapter replaces the
    // old generic desk candidate reader and counter-reset shortcut.
    const routeRepair = worker.slice(
      worker.indexOf("async function studioHealTtd0RouteBlankDraft"),
      worker.indexOf("async function studioHealTtdProcessingMissingPublishId"),
    );
    assert.ok(routeRepair.length > 0);
    assert.match(routeRepair, /studioWriteSource\(env\) !== "supabase"/);
    assert.match(routeRepair, /supabaseRest\(env, "platform_outputs\?/);
    assert.match(routeRepair, /Publish_Error_Stage=in\.\(TTD0_ROUTE,TTD0_ASSETS\)/);
    assert.match(routeRepair, /SM_Factory_Supabase_Approval_Receipt->tiktok_photo_package=not\.is\.null/);
    assert.match(routeRepair, /repairApprovedPhotoRoute\(env, row\.airtable_record_id\)/);
    assert.doesNotMatch(routeRepair, /studioListDeskHealOutputs|listRecords\(|airtableFetch\(|Studio_Publish_Dispatch_Count\s*:|studioPulseTtd/);
    const native = worker.slice(
      worker.indexOf("async function studioHealNativePhotoReviewStrands"),
      worker.indexOf("async function studioHealAwaitingApprovalStaleRfr"),
    );
    assert.ok(native.length > 0);
    assert.match(native, /studioListDeskHealOutputs\(env, "native_photo"/);
    assert.doesNotMatch(native, /listRecords\(env, outputTable/);
    const verify = worker.slice(
      worker.indexOf("async function studioHealIgCarouselChildVerificationRace"),
      worker.indexOf("async function studioHealIgCarouselChildPollFailure"),
    );
    assert.ok(verify.length > 0);
    assert.match(verify, /studioReadCarouselSlides/);
    assert.match(verify, /PHASE6_CAROUSEL_SLIDES_TABLE/);
    const stale = worker.slice(
      worker.indexOf("async function studioHealAwaitingApprovalStaleRfr"),
      worker.indexOf("async function studioHealPhantomRerender"),
    );
    assert.ok(stale.length > 0);
    assert.doesNotMatch(stale, /listRecords\(env, outputTable/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("held reschedule patch stores the hold and the note for Supabase readback", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", body: init?.body || "" });
    if (String(url).includes("content_profiles")) {
      return { ok: true, async text() { return "[]"; } };
    }
    if (String(url).includes("select=error_messages")) {
      return { ok: true, async text() { return JSON.stringify([{
        error_messages: { _runner_record_projection: "v1", Output_Notes: "keep" },
      }]); } };
    }
    if (new URL(String(url)).searchParams.get("select")?.includes("studio_notes:error_messages->Studio_Output_Notes")) {
      return { ok: true, async text() { return JSON.stringify([{
        airtable_record_id: "recHeld1",
        platform: "Facebook",
        scheduled_post_date: "2026-11-13T15:00:00.000Z",
        publish_status: "Failed",
        do_not_publish: true,
        studio_notes: "SPAM_COOLDOWN_RESCHEDULE_PENDING_VERIFICATION | 2026-11-13T15:00:00.000Z",
        publish_error_stage: "FBS3_RATE_LIMIT",
      }]); } };
    }
    return { ok: true, async text() { return ""; } };
  };
  try {
    const patched = await syncAirtableOutputRowToSupabase(supabaseEnv, {
      id: "recHeld1",
      fields: {
        Scheduled_Post_Date: "2026-11-13T15:00:00.000Z",
        Publish_Status: "Failed",
        Do_Not_Publish: true,
        Studio_Output_Notes: "SPAM_COOLDOWN_RESCHEDULE_PENDING_VERIFICATION | 2026-11-13T15:00:00.000Z",
        Publish_Error_Stage: "FBS3_RATE_LIMIT",
      },
    });
    assert.equal(patched.mode, "patch");
    const patch = calls.find((call) => call.method === "PATCH");
    const body = JSON.parse(patch.body);
    assert.equal(body.do_not_publish, true);
    assert.equal(body.publish_status, "Failed");
    assert.match(body.error_messages.Studio_Output_Notes, /SPAM_COOLDOWN_RESCHEDULE_PENDING_VERIFICATION/);
    assert.equal(body.error_messages.Publish_Error_Stage, "FBS3_RATE_LIMIT");
    assert.equal(body.error_messages.Output_Notes, "keep");
    const read = await readSupabaseMaeOutput(supabaseEnv, "recHeld1");
    assert.equal(read.fields.Do_Not_Publish, true);
    assert.equal(read.fields.Publish_Status, "Failed");
    assert.equal(read.fields.Publish_Error_Stage, "FBS3_RATE_LIMIT");
    assert.match(read.fields.Studio_Output_Notes, /SPAM_COOLDOWN_RESCHEDULE_PENDING_VERIFICATION/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 5 content write-through patches existing row when profile resolves", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  const canonicalId = "39546953-fb70-4a7e-88ab-d66dbd22acbe";
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    const method = String(init?.method || "GET");
    calls.push({ url: href, method, body: init?.body || "" });
    if (href.includes("content_profiles")) {
      return { ok: true, async text() { return JSON.stringify([{id:"prof-uuid",airtable_record_id:"recProfile1"}]); } };
    }
    if (method === "GET" && href.includes("select=id,extras")) {
      return { ok: true, async text() { return JSON.stringify([{id:canonicalId,extras:{Source_Candidate:["recOriginalSource1"]}}]); } };
    }
    if (method === "GET" && href.includes("select=airtable_record_id,extras")) {
      return { ok: true, async text() { return JSON.stringify([{airtable_record_id:"recContent2",extras:{Source_Candidate:["recOriginalSource1"]}}]); } };
    }
    if (method === "PATCH") {
      return { ok: true, async text() { return JSON.stringify([{id:canonicalId}]); } };
    }
    return { ok: true, async text() { return "[]"; } };
  };
  try {
    const result = await syncAirtableContentRowToSupabase(supabaseEnv, {
      id: "recContent2",
      fields: {
        Content_ID: 44,
        Content_Title: "Walk",
        Content_Status: "Ready",
        Content_Profile: ["recProfile1"],
      },
    });
    assert.equal(result.mode, "patch");
    const patch = calls.find(call => call.method === "PATCH" && call.url.includes("content_items"));
    assert.ok(patch);
    const body = JSON.parse(patch.body);
    assert.equal(body.content_profile_id, "prof-uuid");
    assert.equal(body.content_number, 44);
    assert.equal(body.content_title, "Walk");
    assert.equal(calls.some(call => call.method === "POST"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 5 outbox insert skips when the table is not created yet", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 404,
    async text() {
      return JSON.stringify({ code: "PGRST205", message: "Could not find the table 'public.studio_side_effect_outbox' in the schema cache" });
    },
  });
  try {
    const result = await enqueueStudioSideEffectOutbox(supabaseEnv, {
      airtable_table: "platform_outputs",
      airtable_record_id: "recOutput1",
      mutation: "PATCH",
      payload: { publish_status: "Scheduled" },
    });
    assert.equal(result.skipped, true);
    assert.equal(result.reason, "outbox_table_missing");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 5 airtable mutation mirrors an output PATCH and ignores GET", async () => {
  const { studioSupabaseWriteThroughAirtableMutation } = await import("./worker-functions-01.mjs");
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    calls.push({ url: href, method: init?.method || "GET", body: init?.body || "" });
    if (href.includes("content_profiles")) {
      return { ok: true, async text() { return JSON.stringify([{ id: "prof-uuid" }]); } };
    }
    if (href.includes("studio_side_effect_outbox")) {
      return {
        ok: false,
        status: 404,
        async text() { return JSON.stringify({ code: "PGRST205", message: "schema cache" }); },
      };
    }
    return { ok: true, async text() { return "[]"; } };
  };
  try {
    const skipped = await studioSupabaseWriteThroughAirtableMutation(supabaseEnv, "tblOutputs", "GET", {
      id: "recOutput1",
      fields: { Output_ID: 9, Platform: "Instagram" },
    });
    assert.equal(skipped.reason, "read");
    assert.equal(calls.length, 0);
    const result = await studioSupabaseWriteThroughAirtableMutation(supabaseEnv, "tblOutputs", "PATCH", {
      records: [{
        id: "recOutput1",
        fields: {
          Output_ID: 9,
          Platform: "Instagram",
          Publish_Status: "Scheduled",
          Content_Profile: ["recProfile1"],
        },
      }],
    });
    assert.equal(result.ok, true);
    assert.equal(result.kind, "output");
    assert.equal(result.count, 1);
    assert.equal(result.results[0].outbox.reason, "outbox_table_missing");
    assert.ok(calls.some((call) => call.method === "POST" && call.url.includes("platform_outputs")));
    const incomplete = await studioSupabaseWriteThroughAirtableMutation(supabaseEnv, "tblOutputs", "PATCH", {
      id: "recPartial",
      fields: { Error_Message: "only a note" },
    });
    assert.equal(incomplete.reason, "no_records");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 production request write-through patches one present column", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", body: init?.body || "" });
    return { ok: true, async text() { return ""; } };
  };
  try {
    const result = await syncAirtableProductionRequestRowToSupabase(supabaseEnv, {
      id: "recRequest1",
      fields: { Request_Status: "Submitted" },
    });
    assert.equal(result.mode, "patch");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, "PATCH");
    assert.match(calls[0].url, /production_requests\?airtable_record_id=eq\.recRequest1/);
    assert.deepEqual(JSON.parse(calls[0].body), { request_status: "Submitted" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Supabase Submitted recovery ledger persists proof failures and roundtrips for fair retries", async () => {
  const { airtableShapedProductionRequestFromSupabase } = await import("./supabase-pipeline-reads.mjs");
  const priorFetch = globalThis.fetch;
  const calls = [];
  const oldStatus = { Active: true, Created_At: "2026-11-16T14:04:51.663Z" };
  try {
    globalThis.fetch = async (url, init) => {
      const href = String(url);
      const method = String(init?.method || "GET").toUpperCase();
      calls.push({ href, method, body: String(init?.body || "") });
      if (method === "GET" && href.includes("production_requests?") && href.includes("select=publish_status")) {
        return new Response(JSON.stringify([{ publish_status: oldStatus }]), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(null, { status: 204 });
    };
    const result = await syncAirtableProductionRequestRowToSupabase(supabaseEnv, {
      id: "recWwDHWDqLCt5R9x",
      fields: {
        Studio_Approval_Recovery_Error: "ownership proof withheld: strict=missing_submission_timestamp; autonomous=parent_source_idea_mismatch",
        Studio_Approval_Recovery_Last_Attempt_At: "2026-11-17T03:00:00.000Z",
      },
    });
    assert.equal(result.mode, "patch");
    const patch = calls.find((call) => call.method === "PATCH" && call.href.includes("/production_requests?"));
    assert.ok(patch, "diagnostics-only request mutation must not be silently dropped");
    const body = JSON.parse(patch.body);
    assert.equal(body.publish_status.Active, true, "retain prior record authority fields");
    assert.equal(body.publish_status.Studio_Approval_Recovery_Last_Attempt_At, "2026-11-17T03:00:00.000Z");
    assert.match(body.publish_status.Studio_Approval_Recovery_Error, /parent_source_idea_mismatch/);
    assert.equal("request_status" in body, false, "diagnostics never move approval state");
    const shaped = airtableShapedProductionRequestFromSupabase({
      airtable_record_id: "recWwDHWDqLCt5R9x",
      request_status: "Submitted",
      publish_status: body.publish_status,
    });
    assert.equal(shaped.fields.Studio_Approval_Recovery_Last_Attempt_At, "2026-11-17T03:00:00.000Z");
    assert.match(shaped.fields.Studio_Approval_Recovery_Error, /parent_source_idea_mismatch/);
    assert.equal(shaped.fields.Request_Status, "Submitted");
  } finally {
    globalThis.fetch = priorFetch;
  }
});

test("phase 6 create without request identity inserts a minted Supabase row", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", body: init?.body || "" });
    return { ok: true, async text() { return ""; } };
  };
  try {
    const result = await syncAirtableProductionRequestRowToSupabase(supabaseEnv, {
      id: "recRequestThin",
      fields: { Requested_Title: "Pier lights" },
    }, { create: true });
    assert.equal(result.ok, true);
    assert.equal(result.mode, "upsert");
    const body = JSON.parse(calls[0].body);
    assert.equal(body[0].production_request_id, "recRequestThin");
    assert.equal(body[0].request_status, "Draft");
    assert.equal(body[0].requested_title, "Pier lights");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 production request write-through upserts identity fields without omitted columns", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", body: init?.body || "" });
    return { ok: true, async text() { return ""; } };
  };
  try {
    const result = await syncAirtableProductionRequestRowToSupabase(supabaseEnv, {
      id: "recRequest2",
      fields: {
        Production_Request_ID: 480,
        Request_Status: "Ready",
        Requested_Title: "Pier lights",
      },
    });
    assert.equal(result.mode, "upsert");
    const post = calls.find((call) => call.method === "POST" && call.url.includes("production_requests"));
    assert.ok(post);
    assert.match(post.url, /on_conflict=airtable_record_id/);
    const rows = JSON.parse(post.body);
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0], {
      airtable_record_id: "recRequest2",
      production_request_id: "480",
      request_status: "Ready",
      requested_title: "Pier lights",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 production request write-through persists master assets and org auth bag", async () => {
  const { airtableShapedProductionRequestFromSupabase } = await import("./supabase-pipeline-reads.mjs");
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    calls.push({ url: href, method: init?.method || "GET", body: init?.body || "" });
    if (href.includes("organizations?")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([{ id: "org-uuid-1", airtable_record_id: "recOrg00000000001" }]);
        },
      };
    }
    if (href.includes("brands?")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([{ id: "brand-uuid-1", airtable_record_id: "recBrand000000001" }]);
        },
      };
    }
    if (href.includes("idea_candidates?")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([{ id: "idea-uuid-1", airtable_record_id: "recIdea0000000001" }]);
        },
      };
    }
    if (href.includes("select=publish_status")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([{ publish_status: { Active: true } }]);
        },
      };
    }
    return { ok: true, async text() { return ""; } };
  };
  try {
    const assets = [{
      id: "assethex000000001",
      order: 1,
      name: "Bow Bridge 2",
      media_asset_record_id: "recMedia000000001",
      google_drive_file_id: "drive1",
      source: "idea_photo_wait",
    }];
    const result = await syncAirtableProductionRequestRowToSupabase(supabaseEnv, {
      id: "recRequestAssets1",
      fields: {
        Production_Request_ID: "PR-TEST-ASSETS",
        Request_Status: "Ready",
        Organization: ["recOrg00000000001"],
        Brand: ["recBrand000000001"],
        Idea_Candidate: ["recIdea0000000001"],
        Voice_ID: "fixture-miami-briony",
        Voice_Name: "Briony",
        Voiceover_Mode: "Yes",
        Studio_Master_Asset_Status: "Ready",
        Studio_Master_Asset_Count: 1,
        Studio_Master_Assets_JSON: JSON.stringify(assets),
      },
    });
    assert.equal(result.ok, true);
    assert.equal(result.mode, "upsert");
    const post = calls.find((call) => call.method === "POST" && call.url.includes("production_requests"));
    assert.ok(post);
    const rows = JSON.parse(post.body);
    assert.equal(rows[0].organization_id, "org-uuid-1");
    assert.equal(rows[0].brand_id, "brand-uuid-1");
    assert.equal(rows[0].idea_candidate_id, "idea-uuid-1");
    assert.equal(rows[0].master_asset_status, "Ready");
    assert.deepEqual(rows[0].master_assets, assets);
    assert.deepEqual(rows[0].publish_status.Organization, ["recOrg00000000001"]);
    assert.deepEqual(rows[0].publish_status.Brand, ["recBrand000000001"]);
    assert.equal(rows[0].publish_status.idea_candidate_airtable_id, "recIdea0000000001");
    assert.equal(rows[0].publish_status.Active, true);
    assert.equal(rows[0].publish_status.Voice_ID, "fixture-miami-briony");
    assert.equal(rows[0].publish_status.Voice_Name, "Briony");

    const shaped = airtableShapedProductionRequestFromSupabase({
      airtable_record_id: "recRequestAssets1",
      production_request_id: "PR-TEST-ASSETS",
      request_status: "Ready",
      master_asset_status: "Ready",
      master_assets: assets,
      publish_status: rows[0].publish_status,
      organizations: { airtable_record_id: "recOrg00000000001" },
      brands: { airtable_record_id: "recBrand000000001" },
      idea_candidates: { airtable_record_id: "recIdea0000000001" },
    });
    assert.equal(shaped.fields.Voice_ID, "fixture-miami-briony");
    assert.equal(shaped.fields.Voice_Name, "Briony");
    assert.equal(shaped.fields.Voiceover_Mode, "Yes");
    assert.deepEqual(shaped.fields.Organization, ["recOrg00000000001"]);
    assert.deepEqual(shaped.fields.Brand, ["recBrand000000001"]);
    assert.deepEqual(shaped.fields.Idea_Candidate, ["recIdea0000000001"]);
    assert.equal(shaped.fields.Studio_Master_Asset_Status, "Ready");
    assert.equal(JSON.parse(shaped.fields.Studio_Master_Assets_JSON)[0].media_asset_record_id, "recMedia000000001");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 production request mutation skips other tables and a supabase failure", async () => {
  const { studioSupabaseWriteThroughAirtableMutation } = await import("./worker-functions-01.mjs");
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET" });
    return {
      ok: false,
      status: 500,
      async text() { return JSON.stringify({ message: "upsert failed" }); },
    };
  };
  try {
    const other = await studioSupabaseWriteThroughAirtableMutation(supabaseEnv, "tblMedia", "PATCH", {
      id: "recMedia1",
      fields: { Request_Status: "Ready", Production_Request_ID: 1 },
    });
    assert.equal(other.reason, "table");
    assert.equal(calls.length, 0);
    const notesOnly = await studioSupabaseWriteThroughAirtableMutation(supabaseEnv, "Production Requests", "PATCH", {
      id: "recRequestNotes",
      fields: { Production_Notes: "only a note" },
    });
    assert.equal(notesOnly.reason, "no_records");
    assert.equal(calls.length, 0);
    const failed = await studioSupabaseWriteThroughAirtableMutation(supabaseEnv, "Production Requests", "POST", {
      id: "recRequest3",
      fields: { Production_Request_ID: 481, Request_Status: "Draft" },
    });
    assert.equal(failed.ok, true);
    assert.equal(failed.kind, "request");
    assert.equal(failed.count, 1);
    assert.equal(failed.results[0].synced.ok, false);
    assert.match(failed.results[0].synced.error, /upsert failed/);
    assert.equal(failed.results[0].outbox.ok, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 media write-through patches a favorite without blanking the Drive id", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", body: init?.body || "" });
    return { ok: true, async text() { return ""; } };
  };
  try {
    const result = await syncAirtableMediaAssetRowToSupabase(supabaseEnv, {
      id: "recMedia1",
      fields: { Studio_Favorite: true },
    });
    assert.equal(result.mode, "patch");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, "PATCH");
    assert.match(calls[0].url, /media_assets\?airtable_record_id=eq\.recMedia1/);
    assert.deepEqual(JSON.parse(calls[0].body), { studio_favorite: true });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 media write-through upserts metadata and drops a non-Drive URL", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", body: init?.body || "" });
    if ((init?.method || "GET") === "GET" && String(url).includes("select=metadata")) {
      return { ok: true, async text() { return JSON.stringify([{ metadata: { rights_status: "Cleared" } }]); } };
    }
    return { ok: true, async text() { return ""; } };
  };
  try {
    const result = await syncAirtableMediaAssetRowToSupabase(supabaseEnv, {
      id: "recMedia2",
      fields: {
        "Asset Name": "Pier lights",
        Media_Class: "Image",
        Asset_Role: "Other",
        "Google Drive File ID": "drive-file-1",
        "Google Drive URL": "https://media.chicagoshining.com/studio/library/pier.jpg",
        File_Size_Bytes: 1200,
        Rights_Status: "Cleared",
        Studio_Transfer_ID: "MUSIC-abc",
      },
    });
    assert.equal(result.mode, "upsert");
    const post = calls.find((call) => call.method === "POST" && call.url.includes("media_assets"));
    assert.ok(post);
    assert.match(post.url, /on_conflict=airtable_record_id/);
    assert.deepEqual(JSON.parse(post.body), [{
      airtable_record_id: "recMedia2",
      asset_name: "Pier lights",
      media_class: "Image",
      asset_role: "Other",
      google_drive_file_id: "drive-file-1",
      file_size_bytes: 1200,
      metadata: {
        rights_status: "Cleared",
        studio_transfer_id: "MUSIC-abc",
        google_drive_url: "https://media.chicagoshining.com/studio/library/pier.jpg",
      },
    }]);
    assert.equal(JSON.parse(post.body)[0].google_drive_url, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("airtableShapedMusicFromSupabase restores studio CDN URL and library extras from metadata", () => {
  const shaped = airtableShapedMusicFromSupabase({
    airtable_record_id: "recMusic1",
    asset_name: "Night Drive",
    asset_role: "Music",
    asset_status: "Ready",
    do_not_use: false,
    studio_favorite: true,
    google_drive_file_id: null,
    google_drive_url: null,
    mime_type: "audio/mpeg",
    file_extension: "mp3",
    file_size_bytes: 3145728,
    metadata: {
      rights_status: "Cleared",
      asset_description: "Lo-fi bed",
      studio_transfer_id: "MUSIC-night",
      google_drive_url: "https://media.chicagoshining.com/studio/music-library/night.mp3",
      added_at: "2026-11-01T12:00:00.000Z",
    },
    created_at: "2026-11-01T12:00:00.000Z",
  });
  assert.equal(shaped.id, "recMusic1");
  assert.equal(shaped.fields["Asset Name"], "Night Drive");
  assert.equal(shaped.fields.Asset_Role, "Music");
  assert.equal(shaped.fields.Studio_Favorite, true);
  assert.equal(shaped.fields.Rights_Status, "Cleared");
  assert.equal(shaped.fields.Asset_Description, "Lo-fi bed");
  assert.equal(shaped.fields.Studio_Transfer_ID, "MUSIC-night");
  assert.equal(
    shaped.fields["Google Drive URL"],
    "https://media.chicagoshining.com/studio/music-library/night.mp3",
  );
  assert.equal(shaped.fields.File_Size_MB, 3);
});

test("airtableShapedLibraryAssetFromSupabase densifies profile and classification", () => {
  const shaped = airtableShapedLibraryAssetFromSupabase({
    airtable_record_id: "recLib1",
    asset_name: "Riverwalk",
    media_class: "Image",
    asset_role: null,
    metadata: {
      content_profile_airtable_id: "recProfile1",
      classification_status: "Needs Classification",
      search_keywords: "chicago river",
      asset_description: "Evening light",
      rights_status: "Owned",
    },
  });
  assert.equal(shaped.id, "recLib1");
  assert.deepEqual(shaped.fields.Content_Profile, ["recProfile1"]);
  assert.equal(shaped.fields.Classification_Status, "Needs Classification");
  assert.equal(shaped.fields.Search_Keywords, "chicago river");
  assert.equal(shaped.fields.Asset_Description, "Evening light");
});

test("listSupabaseAssetLibraryRecords filters non-music library rows", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return {
      ok: true,
      async text() {
        return JSON.stringify([{
          airtable_record_id: "recLibList1",
          asset_name: "Harbor pier",
          media_class: "Image",
          asset_role: null,
          metadata: {
            content_profile_airtable_id: "recProfile1",
            classification_status: "Classified",
          },
        }]);
      },
    };
  };
  try {
    const packed = await listSupabaseAssetLibraryRecords(supabaseEnv, {
      limit: 25,
      profileId: "recProfile1",
    });
    assert.equal(packed.read_source, "supabase");
    assert.equal(packed.records.length, 1);
    assert.equal(packed.records[0].id, "recLibList1");
    assert.match(calls[0], /media_class=in\.\(Image,Graphic,Video\)/);
    assert.match(calls[0], /content_profile_airtable_id=eq\.recProfile1/);
    assert.match(calls[0], /not\.ilike\.\*fill-crop\*/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("listSupabaseMusicRecords queries Music role and shapes rows", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push(String(url));
    return {
      ok: true,
      async text() {
        return JSON.stringify([{
          airtable_record_id: "recMusicList1",
          asset_name: "Harbor",
          asset_role: "Music",
          studio_favorite: false,
          do_not_use: false,
          metadata: { studio_transfer_id: "MUSIC-1" },
        }]);
      },
    };
  };
  try {
    const packed = await listSupabaseMusicRecords(supabaseEnv, { limit: 25 });
    assert.equal(packed.read_source, "supabase");
    assert.equal(packed.records.length, 1);
    assert.equal(packed.records[0].id, "recMusicList1");
    assert.equal(packed.records[0].fields.Studio_Transfer_ID, "MUSIC-1");
    assert.match(calls[0], /asset_role=eq\.Music/);
    assert.match(calls[0], /limit=50/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 media mutation ignores a description-only body and a supabase failure", async () => {
  const { studioSupabaseWriteThroughAirtableMutation } = await import("./worker-functions-01.mjs");
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    calls.push(1);
    return {
      ok: false,
      status: 500,
      async text() { return JSON.stringify({ message: "media upsert failed" }); },
    };
  };
  try {
    const notes = await studioSupabaseWriteThroughAirtableMutation(
      { ...supabaseEnv, AIRTABLE_MEDIA_TABLE_ID: "tblMedia" },
      "tblMedia",
      "PATCH",
      { id: "recMediaNotes", fields: { Asset_Description: "only a note" } },
    );
    assert.equal(notes.reason, "no_records");
    assert.equal(calls.length, 0);
    const failed = await studioSupabaseWriteThroughAirtableMutation(
      { ...supabaseEnv, AIRTABLE_MEDIA_TABLE_ID: "tblMedia" },
      "tblMedia",
      "POST",
      {
        id: "recMedia3",
        fields: { "Asset Name": "Lake", "Google Drive File ID": "drive-file-3" },
      },
    );
    assert.equal(failed.ok, true);
    assert.equal(failed.kind, "media");
    assert.equal(failed.results[0].synced.ok, false);
    assert.match(failed.results[0].synced.error, /media upsert failed/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 queue write-through keeps status and a Drive id and drops source URLs", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", body: init?.body || "" });
    return { ok: true, async text() { return (init?.method || "GET") === "GET" ? "[]" : ""; } };
  };
  try {
    const result = await syncAirtableTransferQueueRowToSupabase(supabaseEnv, {
      id: "recQueue1",
      fields: {
        Transfer_Status: "Ready",
        Error_Message: null,
        Source_Drive_File_ID: "drive-file-9",
        Source_URL: "https://media.chicagoshining.com/studio/library/pier.jpg",
        Source_R2_Key: "library/pier.jpg",
        Source_Media_Asset: ["recMedia9"],
        Preview_Status: "Pending",
      },
    });
    assert.equal(result.mode, "upsert");
    const post = calls.find((call) => call.method === "POST" && call.url.includes("studio_media_transfer_queue"));
    assert.ok(post);
    const body = JSON.parse(post.body);
    assert.equal(body[0].status, "Ready");
    assert.equal(body[0].error_message, null);
    assert.equal(body[0].payload.source_drive_file_id, "drive-file-9");
    assert.equal(body[0].payload.source_media_asset_id, "recMedia9");
    assert.equal(body[0].payload.preview_status, "Pending");
    assert.equal(JSON.stringify(body).includes("Source_URL"), false);
    assert.equal(JSON.stringify(body).includes("r2"), false);
    assert.equal(body[0].source_media_asset_id, undefined);
    assert.equal(calls.some((call) => call.url.includes("studio_media_transfer_targets")), false);
    assert.equal(calls.some((call) => call.url.includes("production_request_outputs")), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 queue write-through replaces transfer targets and keeps file bytes off the mirror", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const method = init?.method || "GET";
    const href = String(url);
    calls.push({ method, href, body: init?.body || "" });
    if (method === "GET" && href.includes("studio_media_transfer_queue?")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([{ id: "11111111-1111-1111-1111-111111111111", airtable_record_id: "recQueue1" }]);
        },
      };
    }
    if (method === "GET" && href.includes("production_request_outputs?")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([{ id: "22222222-2222-2222-2222-222222222222", airtable_record_id: "recProOutput1" }]);
        },
      };
    }
    return { ok: true, async text() { return ""; } };
  };
  try {
    const result = await syncAirtableTransferQueueRowToSupabase(supabaseEnv, {
      id: "recQueue1",
      fields: {
        Transfer_Status: "Ready",
        Target_Production_Request_Outputs: ["recProOutput1", "not-a-record"],
        Source_URL: "https://example.com/file.jpg",
        Source_R2_Key: "library/file.jpg",
      },
    });
    assert.equal(result.mode, "upsert");
    assert.equal(result.studio_media_transfer_targets.ok, true);
    assert.equal(result.studio_media_transfer_targets.linked, 1);
    const queuePost = calls.find((call) => call.method === "POST" && call.href.includes("studio_media_transfer_queue"));
    const queued = JSON.parse(queuePost.body);
    assert.deepEqual(queued[0].payload.target_production_request_output_ids, ["recProOutput1"]);
    assert.equal(JSON.stringify(queued).includes("Source_URL"), false);
    assert.equal(JSON.stringify(queued).includes("r2"), false);
    const anchor = calls.find((call) => call.method === "POST" && call.href.includes("production_request_outputs"));
    assert.deepEqual(JSON.parse(anchor.body), [{ airtable_record_id: "recProOutput1" }]);
    const join = calls.find((call) => call.method === "POST" && call.href.includes("studio_media_transfer_targets"));
    assert.match(join.href, /on_conflict=transfer_id,production_request_output_id/);
    assert.deepEqual(JSON.parse(join.body), [{
      transfer_id: "11111111-1111-1111-1111-111111111111",
      production_request_output_id: "22222222-2222-2222-2222-222222222222",
    }]);
    const deleted = calls.find((call) => call.method === "DELETE" && call.href.includes("studio_media_transfer_targets"));
    assert.match(deleted.href, /transfer_id=in\.\(11111111-1111-1111-1111-111111111111\)/);
    const deleteAt = calls.indexOf(deleted);
    const joinAt = calls.indexOf(join);
    assert.ok(deleteAt < joinAt);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 queue mutation survives a supabase failure and ignores a url-only body", async () => {
  const { studioSupabaseWriteThroughAirtableMutation } = await import("./worker-functions-01.mjs");
  const calls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    calls.push(1);
    return {
      ok: false,
      status: 500,
      async text() { return JSON.stringify({ message: "queue upsert failed" }); },
    };
  };
  try {
    const urlOnly = await studioSupabaseWriteThroughAirtableMutation(
      supabaseEnv,
      "tblBZLXPd1p2NRWRK",
      "PATCH",
      { id: "recQueueUrl", fields: { Source_URL: "https://example.com/file.jpg" } },
    );
    assert.equal(urlOnly.reason, "no_records");
    assert.equal(calls.length, 0);
    const failed = await studioSupabaseWriteThroughAirtableMutation(
      supabaseEnv,
      "tblBZLXPd1p2NRWRK",
      "PATCH",
      { id: "recQueue2", fields: { Transfer_Status: "Error", Error_Message: "crop failed" } },
    );
    assert.equal(failed.ok, true);
    assert.equal(failed.kind, "queue");
    assert.equal(failed.results[0].synced.ok, false);
    assert.match(failed.results[0].synced.error, /queue upsert failed/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 5 remainder marker backfill stamps full-record projections for unmarked rows", async () => {
  const posts = [];
  const listed = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    const method = init?.method || "GET";
    if (method === "GET" && href.includes("platform_outputs?")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([
            { airtable_record_id: "recOutMarked00001", error_messages: { _runner_record_projection: "v1" } },
            { airtable_record_id: "recOutUnmarked001", error_messages: { Output_Notes: "lean" } },
          ]);
        },
      };
    }
    if (method === "GET" && href.includes("content_items?") && href.includes("extras")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([
            { airtable_record_id: "recContentUnmark1", extras: { Content_Type: "Reel" } },
          ]);
        },
      };
    }
    if (method === "GET" && href.includes("content_items?") && href.includes("airtable_record_id=in.")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([
            { id: "cccccccc-cccc-cccc-cccc-cccccccccccc", airtable_record_id: "recContentLink001" },
          ]);
        },
      };
    }
    if (method === "GET" && href.includes("content_profiles?")) {
      return {
        ok: true,
        async text() {
          return JSON.stringify([{ id: "pppppppp-pppp-pppp-pppp-pppppppppppp", airtable_record_id: "recProfileABCDEFGH" }]);
        },
      };
    }
    if (method === "POST" && href.includes("platform_outputs")) {
      posts.push({ table: "platform_outputs", body: JSON.parse(init.body) });
    }
    if (method === "POST" && href.includes("content_items")) {
      posts.push({ table: "content_items", body: JSON.parse(init.body) });
    }
    return { ok: true, async text() { return method === "GET" ? "[]" : ""; } };
  };
  try {
    const result = await backfillRunnerRecordProjections({
      ...supabaseEnv,
      AIRTABLE_OUTPUT_TABLE_ID: "tblOutputs",
      AIRTABLE_CONTENT_TABLE_ID: "tblContent",
    }, {
      markerScanLimit: 20,
      markerBackfillLimit: 10,
      listRecords: async (_env, table, opts) => {
        listed.push({ table, formula: opts?.filterFormula || "" });
        if (table === "tblOutputs") {
          return [{
            id: "recOutUnmarked001",
            fields: {
              Output_ID: 501,
              Platform: "Instagram",
              Content_Item: ["recContentLink001"],
              Content_Profile: ["recProfileABCDEFGH"],
              Selected_Assets_JSON: "{\"clips\":[1]}",
            },
          }];
        }
        return [{
          id: "recContentUnmark1",
          fields: {
            Content_ID: 77,
            Content_Title: "Riverwalk",
            Content_Status: "Ready",
            Content_Profile: ["recProfileABCDEFGH"],
            Content_Type: "Reel",
          },
        }];
      },
    });
    assert.equal(result.ok, true);
    assert.equal(result.platform_outputs_marked, 1);
    assert.equal(result.content_items_marked, 1);
    assert.ok(listed.some((row) => row.table === "tblOutputs" && row.formula.includes("recOutUnmarked001")));
    const outputPost = posts.find((row) => row.table === "platform_outputs");
    assert.equal(outputPost.body[0].error_messages._runner_record_projection, RUNNER_RECORD_PROJECTION);
    assert.deepEqual(outputPost.body[0].selected_assets, { clips: [1] });
    const contentPost = posts.find((row) => row.table === "content_items");
    assert.equal(contentPost.body[0].extras._runner_record_projection, RUNNER_RECORD_PROJECTION);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("homogenizeUpsertRows pads sparse PostgREST batch keys with null", () => {
  const rows = homogenizeUpsertRows([
    { airtable_record_id: "recA", asset_name: "A", metadata: { added_at: "1" } },
    { airtable_record_id: "recB", asset_name: "B", google_drive_file_id: "drive-b" },
  ]);
  assert.deepEqual(Object.keys(rows[0]), Object.keys(rows[1]));
  assert.equal(rows[0].google_drive_file_id, null);
  assert.equal(rows[1].metadata, null);
  assert.deepEqual(rows[0].metadata, { added_at: "1" });
  assert.equal(rows[1].google_drive_file_id, "drive-b");
});

test("mediaAssetBackfillRow fills NOT NULL booleans so homogenize cannot null them", () => {
  const row = mediaAssetBackfillRow({
    id: "recMediaDefaults1",
    fields: {
      "Asset Name": "Fill crop",
      "Google Drive File ID": "drive-defaults-1",
      Added_At: "2026-11-10T21:33:41.000Z",
    },
  });
  assert.equal(row.airtable_record_id, "recMediaDefaults1");
  assert.equal(row.asset_name, "Fill crop");
  assert.equal(row.active, true);
  assert.equal(row.do_not_use, false);
  assert.equal(row.studio_favorite, false);
  assert.equal(row.google_drive_file_id, "drive-defaults-1");
  assert.equal(row.metadata.added_at, "2026-11-10T21:33:41.000Z");
  assert.equal(row.metadata.classification_status, null);
  assert.equal(row.metadata.content_profile_airtable_id, null);
  assert.equal(row.metadata.manual_classification_json, null);
  assert.equal(row.metadata.search_keywords, null);
  assert.equal(mediaAssetBackfillRow({ id: "recX", fields: { Active: true } }), null);
});

test("stripNullBytesDeep removes U+0000 from strings objects and arrays", () => {
  assert.equal(stripNullBytesDeep("a\u0000b"), "ab");
  assert.deepEqual(stripNullBytesDeep({ note: "x\u0000y", nested: { tags: ["a\u0000", "b"] } }), {
    note: "xy",
    nested: { tags: ["a", "b"] },
  });
  assert.equal(stripNullBytesDeep(12), 12);
  assert.equal(stripNullBytesDeep(null), null);
});

test("mediaAssetBackfillRow strips null bytes from densify text and JSON fields", () => {
  const row = mediaAssetBackfillRow({
    id: "recMediaNull1",
    fields: {
      "Asset Name": "Clip\u0000 Name",
      Active: true,
      Search_Keywords: "river\u0000 bridge",
      Manual_Classification_JSON: '{"topic":"lake\u0000"}',
      Asset_Description: "desc\u0000",
    },
  });
  assert.equal(row.asset_name, "Clip Name");
  assert.equal(row.metadata.search_keywords, "river bridge");
  assert.equal(row.metadata.manual_classification_json, '{"topic":"lake"}');
  assert.equal(row.metadata.asset_description, "desc");
});

test("mediaAssetBackfillRow always stamps Asset Manager densify keys when Airtable omits blanks", () => {
  const row = mediaAssetBackfillRow({
    id: "recMediaDensify1",
    fields: {
      "Asset Name": "Older clip",
      Active: true,
      Classification_Status: "Classified",
      Content_Profile: ["recProfile1"],
      Search_Keywords: "river bridge",
    },
  });
  assert.equal(row.metadata.classification_status, "Classified");
  assert.equal(row.metadata.content_profile_airtable_id, "recProfile1");
  assert.equal(row.metadata.search_keywords, "river bridge");
  assert.equal(row.metadata.manual_classification_json, null);
  assert.equal(row.metadata.manual_classification_audit, null);
  assert.equal(row.metadata.location, null);
  assert.equal(row.metadata.duration_seconds, null);
  const blank = mediaAssetBackfillRow({
    id: "recMediaDensify2",
    fields: { "Asset Name": "Blank fields omitted", Active: true },
  });
  for (const key of [
    "content_profile_airtable_id",
    "classification_status",
    "manual_classification_json",
    "manual_classification_audit",
    "search_keywords",
    "ai_tags",
    "location",
    "topic",
    "subtopic",
    "shot_type",
    "time_of_day",
    "weather",
    "visible_subjects",
    "duration_seconds",
    "intake_date",
  ]) {
    assert.ok(key in blank.metadata, key);
    assert.equal(blank.metadata[key], null);
  }
});

test("phase 6 media backfill POST bodies share identical keys across sparse rows", async () => {
  const posts = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if ((init?.method || "GET") === "POST" && String(url).includes("media_assets")) {
      posts.push(JSON.parse(init.body));
    }
    return { ok: true, async text() { return ""; } };
  };
  try {
    const result = await syncRecentMediaAssetsToSupabase({
      ...supabaseEnv,
      AIRTABLE_MEDIA_TABLE_ID: "tblMedia",
    }, {
      mediaLimit: 50,
      listRecords: async () => ([
        {
          id: "recMediaSparse1",
          fields: {
            "Asset Name": "With metadata",
            Active: true,
            Added_At: "2026-11-10T00:00:00.000Z",
            Rights_Status: "Cleared",
          },
        },
        {
          id: "recMediaSparse2",
          fields: {
            "Asset Name": "With drive id",
            Active: true,
            "Google Drive File ID": "drive-sparse-2",
            File_Size_Bytes: 2048,
          },
        },
      ]),
    });
    assert.equal(result.ok, true);
    assert.equal(posts.length, 1);
    assert.equal(posts[0].length, 2);
    assert.deepEqual(Object.keys(posts[0][0]).sort(), Object.keys(posts[0][1]).sort());
    assert.equal(posts[0][0].do_not_use, false);
    assert.equal(posts[0][1].do_not_use, false);
    assert.equal(posts[0][0].studio_favorite, false);
    assert.equal(posts[0][1].google_drive_file_id, "drive-sparse-2");
    assert.equal(posts[0][0].google_drive_file_id, null);
    assert.equal(posts[0][1].metadata.classification_status, null);
    assert.equal(posts[0][1].metadata.content_profile_airtable_id, null);
    assert.equal(posts[0][0].metadata.classification_status, null);
    assert.equal(posts[0][0].metadata.rights_status, "Cleared");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("media reconcile inserts missing named assets and keeps walking the Airtable offset", async () => {
  const posts = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const method = init?.method || "GET";
    if (method === "GET" && String(url).includes("airtable_record_id=in.")) {
      return { ok: true, async text() { return JSON.stringify([{ airtable_record_id: "recExistingMedia01" }]); } };
    }
    if (method === "POST" && String(url).includes("media_assets")) posts.push(JSON.parse(init.body));
    return { ok: true, async text() { return ""; } };
  };
  let calls = 0;
  try {
    const result = await syncRecentMediaAssetsToSupabase({
      ...supabaseEnv,
      AIRTABLE_MEDIA_TABLE_ID: "tblMedia",
      STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    }, {
      mediaReconcile: true,
      mediaReconcilePages: 2,
      listRecordsPage: async (_env, _table, options) => {
        calls += 1;
        if (!options.offset) {
          return {
            records: [
              { id: "recExistingMedia01", fields: { "Asset Name": "Kept", "Google Drive File ID": "drive-a", Content_Profile: ["recgtK8Z7eNADNtVy"] } },
              { id: "recMissingMedia0001", fields: { "Asset Name": "Tribeca 1", Location: "Tribeca", "Google Drive File ID": "drive-b", Content_Profile: ["recgtK8Z7eNADNtVy"] } },
            ],
            offset: "page2",
          };
        }
        return {
          records: [
            { id: "recMissingMedia0002", fields: { "Asset Name": "Tribeca 2", "Google Drive File ID": "drive-c" } },
          ],
          offset: null,
        };
      },
    });
    assert.equal(result.done, true);
    assert.equal(result.offset, null);
    assert.equal(result.scanned, 3);
    assert.equal(result.media_assets, 2);
    assert.equal(calls, 2);
    const inserted = posts.flat().map((row) => row.airtable_record_id).sort();
    assert.deepEqual(inserted, ["recMissingMedia0001", "recMissingMedia0002"]);
    const tribeca = posts.flat().find((row) => row.airtable_record_id === "recMissingMedia0001");
    assert.equal(tribeca.google_drive_file_id, "drive-b");
    assert.equal(tribeca.metadata.location, "Tribeca");
    assert.equal(tribeca.metadata.content_profile_airtable_id, "recgtK8Z7eNADNtVy");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("media reconcile skips a Drive file that is already stored and still returns the next offset", async () => {
  const posts = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const method = init?.method || "GET";
    const href = String(url);
    if (method === "GET" && href.includes("airtable_record_id=in.")) {
      return { ok: true, async text() { return "[]"; } };
    }
    if (method === "GET" && href.includes("google_drive_file_id=in.")) {
      return { ok: true, async text() { return JSON.stringify([{ google_drive_file_id: "drive-shared" }]); } };
    }
    if (method === "POST" && href.includes("media_assets")) posts.push(JSON.parse(init.body));
    return { ok: true, async text() { return ""; } };
  };
  try {
    const result = await syncRecentMediaAssetsToSupabase({
      ...supabaseEnv,
      AIRTABLE_MEDIA_TABLE_ID: "tblMedia",
      STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    }, {
      mediaReconcile: true,
      mediaReconcilePages: 1,
      listRecordsPage: async () => ({
        records: [
          { id: "recDupDrive0001", fields: { "Asset Name": "Tribeca 3", "Google Drive File ID": "drive-shared" } },
          { id: "recNewDrive0002", fields: { "Asset Name": "Tribeca 4", "Google Drive File ID": "drive-new" } },
          { id: "recDupDrive0003", fields: { "Asset Name": "Tribeca 4 copy", "Google Drive File ID": "drive-new" } },
        ],
        offset: "page2",
      }),
    });
    assert.equal(result.ok, true);
    assert.equal(result.mode, "reconcile");
    assert.equal(result.done, false);
    assert.equal(result.offset, "page2");
    assert.equal(result.media_assets, 1);
    assert.equal(result.skipped_duplicate_drive, 2);
    assert.deepEqual(posts.flat().map((row) => row.airtable_record_id), ["recNewDrive0002"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 half-hour media backfill upserts named assets and skips unnamed rows", async () => {
  const posts = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if ((init?.method || "GET") === "POST" && String(url).includes("media_assets")) {
      posts.push(JSON.parse(init.body));
    }
    return { ok: true, async text() { return ""; } };
  };
  try {
    const result = await syncRecentMediaAssetsToSupabase({
      ...supabaseEnv,
      AIRTABLE_MEDIA_TABLE_ID: "tblMedia",
    }, {
      mediaLimit: 50,
      listRecords: async () => ([
        {
          id: "recMediaKeep1",
          fields: {
            "Asset Name": "Navy Pier dusk",
            Active: true,
            "Google Drive File ID": "drive-keep-1",
            "Google Drive URL": "https://media.chicagoshining.com/proxy.jpg",
          },
        },
        {
          id: "recMediaSkip1",
          fields: {
            Active: true,
            "Google Drive File ID": "drive-skip-1",
          },
        },
      ]),
    });
    assert.equal(result.ok, true);
    assert.equal(result.media_assets, 1);
    assert.equal(result.skipped_unnamed, 1);
    assert.equal(posts.length, 1);
    assert.equal(posts[0][0].airtable_record_id, "recMediaKeep1");
    assert.equal(posts[0][0].asset_name, "Navy Pier dusk");
    assert.equal(posts[0][0].google_drive_file_id, "drive-keep-1");
    assert.equal(posts[0][0].google_drive_url, null);
    assert.equal(posts[0][0].do_not_use, false);
    assert.equal(posts[0][0].studio_favorite, false);
    assert.equal(
      posts[0][0].metadata?.google_drive_url,
      "https://media.chicagoshining.com/proxy.jpg",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 half-hour queue backfill upserts open rows without FK media uuids", async () => {
  const posts = [];
  const listed = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if ((init?.method || "GET") === "POST" && String(url).includes("studio_media_transfer_queue")) {
      posts.push(JSON.parse(init.body));
    }
    return { ok: true, async text() { return ""; } };
  };
  try {
    const result = await syncRecentTransferQueueToSupabase(supabaseEnv, {
      queueLimit: 40,
      listRecords: async (_env, table, opts) => {
        listed.push({ table, ...opts });
        return [{
          id: "recQueueOpen1",
          fields: {
            Transfer_ID: "TQ-100",
            Transfer_Status: "Ready",
            Source_Drive_File_ID: "drive-q-1",
            Source_Media_Asset: ["recMedia9"],
            Source_URL: "https://example.com/should-not-mirror",
          },
        }];
      },
    });
    assert.equal(result.ok, true);
    assert.equal(result.studio_media_transfer_queue, 1);
    assert.equal(listed[0].table, "tblBZLXPd1p2NRWRK");
    assert.match(String(listed[0].filterFormula || ""), /Transfer_Status/);
    assert.equal(posts[0][0].airtable_record_id, "recQueueOpen1");
    assert.equal(posts[0][0].status, "Ready");
    assert.equal(posts[0][0].payload.source_drive_file_id, "drive-q-1");
    assert.equal(posts[0][0].payload.source_media_asset_id, "recMedia9");
    assert.equal(posts[0][0].source_media_asset_id, undefined);
    assert.equal(JSON.stringify(posts).includes("Source_URL"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase 6 media and queue backfill run after production requests in the all-profile sync", async () => {
  const order = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    const method = init?.method || "GET";
    if (method === "POST") {
      if (href.includes("production_requests")) order.push("production_requests");
      if (href.includes("media_assets")) order.push("media_assets");
      if (href.includes("studio_media_transfer_queue")) order.push("studio_media_transfer_queue");
    }
    if (href.includes("content_profiles") && method === "GET") {
      return { ok: true, async text() { return JSON.stringify([{ id: "prof-uuid", airtable_record_id: "recProfile1" }]); } };
    }
    return { ok: true, async text() { return method === "GET" ? "[]" : ""; } };
  };
  try {
    const result = await syncAllProfilesPipelineToSupabase(supabaseEnv, [{
      id: "recProfile1",
      fields: { Active: true, Profile_Name: "Chicago" },
    }], {
      listRecords: async (_env, table) => {
        if (table === "tblMedia") {
          return [{ id: "recMediaA", fields: { "Asset Name": "Riverwalk", Active: true } }];
        }
        if (table === "tblBZLXPd1p2NRWRK") {
          return [{ id: "recQueueA", fields: { Transfer_Status: "Pending", Source_Drive_File_ID: "d1" } }];
        }
        if (table === "Production Requests") {
          return [{
            id: "recReqA",
            fields: { Production_Request_ID: 88, Request_Status: "Ready", Updated_At: "2026-11-10T12:00:00.000Z" },
          }];
        }
        return [];
      },
      f: (record, name) => record?.fields?.[name],
      contentProfileFilterFormula: () => '{Content_Profile}="recProfile1"',
      mediaTableId: "tblMedia",
      queueTableId: "tblBZLXPd1p2NRWRK",
      requestTableId: "Production Requests",
    });
    assert.equal(result.ok, true);
    assert.equal(result.status, "completed");
    assert.equal(result.media_assets.media_assets, 1);
    assert.equal(result.studio_media_transfer_queue.studio_media_transfer_queue, 1);
    assert.deepEqual(
      order.filter((name, index) => order.indexOf(name) === index),
      ["production_requests", "media_assets", "studio_media_transfer_queue"],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("all-profile sync can defer media and queue catch-up without failing ok", async () => {
  const listed = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    const method = init?.method || "GET";
    if (href.includes("content_profiles") && method === "GET") {
      return { ok: true, async text() { return JSON.stringify([{ id: "prof-uuid", airtable_record_id: "recProfile1" }]); } };
    }
    return { ok: true, async text() { return method === "GET" ? "[]" : ""; } };
  };
  try {
    const result = await syncAllProfilesPipelineToSupabase(supabaseEnv, [{
      id: "recProfile1",
      fields: { Active: true, Profile_Name: "Chicago" },
    }], {
      listRecords: async (_env, table) => {
        listed.push(table);
        if (table === "Production Requests") {
          return [{
            id: "recReqA",
            fields: { Production_Request_ID: 88, Request_Status: "Ready", Updated_At: "2026-11-10T12:00:00.000Z" },
          }];
        }
        return [];
      },
      f: (record, name) => record?.fields?.[name],
      contentProfileFilterFormula: () => '{Content_Profile}="recProfile1"',
      mediaTableId: "tblMedia",
      queueTableId: "tblBZLXPd1p2NRWRK",
      requestTableId: "Production Requests",
      skipMediaAssetsBackfill: true,
      skipTransferQueueBackfill: true,
    });
    assert.equal(result.ok, true);
    assert.equal(result.status, "completed");
    assert.equal(result.media_assets?.skipped, true);
    assert.equal(result.media_assets?.reason, "cron_catchup_deferred");
    assert.equal(result.studio_media_transfer_queue?.skipped, true);
    assert.equal(result.studio_media_transfer_queue?.reason, "cron_catchup_deferred");
    assert.equal(listed.includes("tblMedia"), false);
    assert.equal(listed.includes("tblBZLXPd1p2NRWRK"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("profile sync refreshes Supabase rows that left the Airtable open pack", async () => {
  const posts = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    const method = init?.method || "GET";
    if (method === "POST" && href.includes("platform_outputs")) posts.push(JSON.parse(init.body));
    if (href.includes("content_profiles") && method === "GET") {
      return { ok: true, async text() { return JSON.stringify([{ id: "prof-uuid", airtable_record_id: "recProfile1" }]); } };
    }
    if (method === "GET" && href.includes("do_not_publish=eq.false")) {
      return { ok: true, async text() { return JSON.stringify([{ airtable_record_id: "recStaleSkip00001" }]); } };
    }
    return { ok: true, async text() { return method === "GET" ? "[]" : ""; } };
  };
  try {
    const result = await syncProfilePipelineToSupabase(supabaseEnv, {
      id: "recProfile1",
      fields: { Active: true, Profile_Name: "Miami" },
    }, {
      listRecords: async (_env, _table, opts) => {
        const formula = String(opts?.filterFormula || "");
        if (!formula.includes("recStaleSkip00001")) return [];
        return [{
          id: "recStaleSkip00001",
          fields: {
            Output_ID: 3750,
            Platform: "YouTube",
            Output_Status: "Skipped",
            Publish_Status: "Not Ready",
            Review_Status: "Skipped",
            Do_Not_Publish: true,
            Output_Title: "Little Havana, Miami 3",
            Content_Profile: ["recProfile1"],
          },
        }];
      },
      f: (record, name) => record?.fields?.[name],
      contentProfileFilterFormula: () => '{Content_Profile}="recProfile1"',
    });
    assert.equal(result.reconciled_outputs, 1);
    const skipped = posts.flat().find((row) => row.airtable_record_id === "recStaleSkip00001");
    assert.ok(skipped);
    assert.equal(skipped.output_status, "Skipped");
    assert.equal(skipped.do_not_publish, true);
    assert.equal(skipped.publish_status, "Not Ready");
    assert.equal(skipped.scheduled_post_date, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("purgeOrphanDuplicateOutputNumbers deletes known ghost Output_IDs and strips NYC snapshots", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  const stored = new Map();
  stored.set("studio/state/pipeline-list-recgtK8Z7eNADNtVy-250-full.json", JSON.stringify({
    at: 1,
    payload: {
      records: [
        { id: "recGhost", output_id: 10236, content_item_id: "recnOxCM4ushmXdfW" },
        { id: "recKeep", output_id: 10235, content_item_id: "recnOxCM4ushmXdfW" },
      ],
    },
  }));
  globalThis.fetch = async (url, init) => {
    calls.push({ method: init?.method || "GET", url: String(url) });
    return { ok: true, async text() { return JSON.stringify([{ output_number: 10236 }]); } };
  };
  const env = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    STUDIO_MEDIA: {
      async get(key) {
        const text = stored.get(key);
        return text ? { async json() { return JSON.parse(text); } } : null;
      },
      async put(key, body) { stored.set(key, body); },
    },
  };
  try {
    const result = await purgeOrphanDuplicateOutputNumbers(env);
    assert.ok(result.outputs >= 1);
    assert.ok(calls.some((call) => (
      call.method === "DELETE"
      && call.url.includes("platform_outputs?output_number=in.(")
      && call.url.includes("10236")
      && call.url.includes("10238")
      && call.url.includes("10240")
    )));
    const snapshot = JSON.parse(stored.get("studio/state/pipeline-list-recgtK8Z7eNADNtVy-250-full.json"));
    assert.deepEqual(snapshot.payload.records.map((row) => row.id), ["recKeep"]);
    assert.equal(result.snapshots, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("purge deletes the removed duplicate packages from Supabase and the Pipeline snapshot", async () => {
  const calls = [];
  const originalFetch = globalThis.fetch;
  const stored = new Map();
  stored.set("studio/state/pipeline-list-recF7UAn0LkMZZrWZ-250-full.json", JSON.stringify({
    at: 1,
    payload: { records: [{ id: "recKihcIDRMvDub6c", output_title: "Huntington Beach, California" }, { id: "recKeepOutput0001", output_title: "Tar Pits To LACMA" }] },
  }));
  globalThis.fetch = async (url, init) => {
    calls.push({ method: init?.method || "GET", url: String(url) });
    return { ok: true, async text() { return JSON.stringify([{ airtable_record_id: "gone" }]); } };
  };
  const env = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    STUDIO_MEDIA: {
      async get(key) {
        const text = stored.get(key);
        return text ? { async json() { return JSON.parse(text); } } : null;
      },
      async put(key, body) { stored.set(key, body); },
    },
  };
  try {
    assert.deepEqual(
      stripDeletedDuplicateOutputRecords([
        { id: "recKihcIDRMvDub6c" },
        { id: "recKeepOutput0001" },
        { id: "recMissedSibling0001", content_item_id: "recWNbnAIsxpYNbkJ" },
        { id: "recHLNWWMarl0u2BE", content_item_id: "recxihGa49aULvnHG" },
      ]).map((row) => row.id),
      ["recKeepOutput0001"],
    );
    const result = await purgeDeletedDuplicatePackages(env);
    assert.ok(result.outputs >= 1);
    assert.ok(calls.some((call) => call.method === "DELETE" && call.url.includes("platform_outputs?airtable_record_id=in.(") && call.url.includes("recKihcIDRMvDub6c")));
    assert.ok(calls.some((call) => call.method === "DELETE" && call.url.includes("content_items?airtable_record_id=in.(") && call.url.includes("recWNbnAIsxpYNbkJ")));
    const snapshot = JSON.parse(stored.get("studio/state/pipeline-list-recF7UAn0LkMZZrWZ-250-full.json"));
    assert.deepEqual(snapshot.payload.records.map((row) => row.id), ["recKeepOutput0001"]);
    assert.equal(result.snapshots, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("phase5 docs keep Airtable as write source of truth", async () => {
  const readme = await readFile(path.join(here, "../../docs/supabase-migration/phase5/README.md"), "utf8");
  assert.match(readme, /Phase 5/);
  assert.match(readme, /Airtable remains the write source of truth/);
  assert.match(readme, /platform_outputs/);
  assert.match(readme, /content_items/);
  assert.match(readme, /studio_side_effect_outbox/);
  assert.match(readme, /legacy export/);
  assert.match(readme, /Phase 6/);
  assert.match(readme, /0\.10\.801-supabase-phase5-write-sor/);
  assert.match(readme, /deploy\/enable-studio-write-sor\.txt/);
  const phase6 = await readFile(path.join(here, "../../docs/supabase-migration/phase6/README.md"), "utf8");
  const handoff = await readFile(path.join(here, "../../docs/handoffs/supabase-phase6-handoff.md"), "utf8");
  const index = await readFile(path.join(here, "../../docs/supabase-migration/README.md"), "utf8");
  for (const doc of [phase6, handoff, index]) {
    assert.match(doc, /Airtable remains the write source of truth|Writes are still Airtable|Airtable is still the write source of truth/);
    assert.match(doc, /not started|Not started/);
    assert.match(doc, /STUDIO_WRITE_SOURCE/);
  }
  assert.match(handoff, /0\.10\.784-supabase-phase6-request-writes/);
  assert.match(phase6, /production_requests/);
  assert.match(phase6, /Media asset metadata write-through/);
  assert.match(phase6, /Transfer queue write-through/);
  assert.match(phase6, /runner Airtable client/);
  assert.match(phase6, /0\.10\.799-supabase-phase6-media-queue-backfill/);
  assert.match(phase6, /half-hour media and queue backfill ships/);
  assert.match(phase6, /mirror `studio_media_transfer_targets`/);
  assert.match(index, /Phase 7/);
  const sql = await readFile(path.join(here, "../../docs/supabase-migration/phase5/003_side_effect_outbox.sql"), "utf8");
  assert.match(sql, /create table if not exists studio_side_effect_outbox/);
});


test("Factory Needs eyes loads older review outputs beyond 800 newer scheduled posts", async () => {
  const oldFetch = globalThis.fetch;
  const urls = [];
  // Keep mock Output_IDs far above DELETED_DUPLICATE_OUTPUT_NUMBERS so strip
  // allowlists cannot eat Scheduled rows in this pagination regression.
  const newer = Array.from({ length: 800 }, (_, i) => ({
    airtable_record_id: `recSched${String(i).padStart(9, "0")}`,
    output_number: 260000 - i, output_status: "Scheduled",
    render_status: "Rendered", do_not_publish: false,
    platform: "Instagram", studio_output_type: "Reel",
  }));
  const olderReview = Array.from({ length: 30 }, (_, i) => ({
    airtable_record_id: `recReview${String(i).padStart(8, "0")}`,
    output_number: 250000 - i, output_status: "Ready for Review",
    review_status: "Review Sent", render_status: "Rendered",
    do_not_publish: false, platform: "Instagram", studio_output_type: "Reel",
    final_file_url: "https://example.test/ready.mp4",
  }));
  globalThis.fetch = async (url) => {
    const href = String(url);
    urls.push(href);
    let rows = [];
    if (href.includes("platform_outputs?or=(")) {
      const q = new URL(href).searchParams;
      rows = olderReview.slice(Number(q.get("offset") || 0),
        Number(q.get("offset") || 0) + Number(q.get("limit") || 500));
    } else if (href.includes("platform_outputs?")) {
      rows = newer;
    }
    return { ok: true, async text() { return JSON.stringify(rows); } };
  };
  try {
    const pack = await listSupabaseFactoryDeskPack(
      { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "secret" },
      { outputLimit: 800 },
    );
    assert.equal(pack.outputs.length, 830);
    assert.equal(pack.reviewOutputs.length, 30);
    assert.equal(pack.outputs.filter((row) => row.fields.Output_Status === "Ready for Review").length, 30);
    assert.equal(pack.reviewOutputs[0].fields.Output_ID, 250000);
    assert.ok(urls.some((url) => url.includes("or=(output_status.eq.Ready%20for%20Review,review_status.eq.Review%20Sent)")));
    assert.ok(urls.some((url) => url.includes("&offset=0")));
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test("Factory review-ready query errors must not become a misleading empty lane", async () => {
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("platform_outputs?or=(")) {
      return { ok: false, status: 503, async text() { return '{"message":"review scan unavailable"}'; } };
    }
    return { ok: true, async text() { return "[]"; } };
  };
  try {
    await assert.rejects(
      listSupabaseFactoryDeskPack({ SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "secret" }),
      /review scan unavailable/,
    );
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test("Output and Content creates parse fields and mint a rec id", () => {
  assert.deepEqual(
    parseAirtableCreateFields(JSON.stringify({ records: [{ fields: { Platform: "TikTok" } }, { id: "recAlready", fields: {} }] })),
    [{ Platform: "TikTok" }],
  );
  assert.deepEqual(parseAirtableCreateFields(JSON.stringify({ fields: { Content_Title: "Pier" } })), [{ Content_Title: "Pier" }]);
  assert.match(mintAirtableRecordId(), /^rec[A-Za-z0-9]{14}$/);
  const worker = readStudioWorkerSource();


  assert.match(worker, /0\.10\.995-produce-job-persist/);
  assert.match(worker, /supabase_only_crud_uncommitted/);
  assert.match(worker, /supabase phase6 create commit failed; canonical Supabase operation unconfirmed/);
  assert.match(worker, /Canonical Supabase write uncommitted; no legacy archive fallback/);
  assert.match(worker, /releaseMintedAirtableIds/);
});

test("carousel slides and plan schedules map and read Supabase", async () => {
  const slide = mapAirtableCarouselSlideToSupabase({
    id: "rec12345678901234",
    fields: {
      "Current Order": 2,
      "Deleted From Carousel": false,
      IG_Child_Container_ID: "child-1",
      Slide_Voiceover_Text: "hello",
      Creative_Directives_JSON: JSON.stringify({ include: true, overlay: { text: "gold" } }),
      "Final Image URL": "https://example.test/slide.jpg",
      "Google Drive File ID": "driveFileId123456",
      "Asset_Family_Key": "recFamily00000001",
      "Approved For Final": false,
      SM_4630_Legacy_Owned_Replacement_v1: { package_sha256: "abc", human_approval_required: true },
    },
  });
  assert.equal(slide.fields["Google Drive File ID"], "driveFileId123456");
  assert.equal(slide.fields.Asset_Family_Key, "recFamily00000001");
  assert.equal(slide.fields["Approved For Final"], false);
  assert.equal(slide.fields.SM_4630_Legacy_Owned_Replacement_v1.human_approval_required, true);
  assert.equal(slide.current_order, 2);
  assert.equal(slide.deleted_from_carousel, false);
  assert.equal(slide.ig_child_container_id, "child-1");
  assert.equal(slide.voiceover.text, "hello");
  assert.equal(slide.creative_directives.overlay.text, "gold");
  const shaped = airtableShapedCarouselSlide(slide);
  assert.equal(shaped.fields["Final Image URL"], "https://example.test/slide.jpg");
  assert.equal(shaped.fields.IG_Child_Container_ID, "child-1");
  const plan = mapPlanScheduleRow({
    id: "recPlanOutput0001",
    fields: {
      Platform: "Instagram",
      Output_Type: "Reel",
      Scheduled_At: "2026-11-20T15:30:00.000Z",
      Enabled: true,
      Brand: ["recBrand000000001"],
      Production_Request: ["recRequest0000001"],
    },
  });
  assert.equal(plan.enabled, true);
  assert.equal(plan.brand_airtable_id, "recBrand000000001");
  assert.deepEqual(plan.production_request_airtable_ids, ["recRequest0000001"]);
  const requestMap = new Map([["recRequest0000001", "91807514-7fd9-4163-a6f1-5ee3c6e46ff7"]]);
  const stamped = attachPlanScheduleRequestForeignKeys([plan], requestMap, { strict: true });
  assert.equal(stamped[0].production_request_id, "91807514-7fd9-4163-a6f1-5ee3c6e46ff7");
  assert.equal(stamped[0].production_request_airtable_id, "recRequest0000001");
  assert.equal("production_request_id" in plan, false, "do not mutate input rows");
  assert.throws(
    () => attachPlanScheduleRequestForeignKeys([plan], new Map(), { strict: true }),
    /FK unresolved/,
  );
  assert.throws(
    () => attachPlanScheduleRequestForeignKeys([{
      ...plan, production_request_airtable_ids: ["recRequest0000001", "recRequest0000002"],
    }], requestMap, { strict: true }),
    /Multiple Production Requests/,
  );
  const cleared = attachPlanScheduleRequestForeignKeys([{
    airtable_record_id: plan.airtable_record_id,
    production_request_airtable_id: null,
    production_request_airtable_ids: [],
  }], requestMap, { strict: true });
  assert.equal(cleared[0].production_request_id, null);

  const partial = mapPlanScheduleRow({
    id: "recPlanOutput0001",
    fields: { Scheduled_At: "2026-11-21T15:30:00.000Z" },
  }, { partial: true });
  assert.equal(partial.scheduled_at, "2026-11-21T15:30:00.000Z");
  assert.equal("enabled" in partial, false);
  const partialPreservesOwner = attachPlanScheduleRequestForeignKeys([partial], new Map(), { strict: true });
  assert.equal("production_request_id" in partialPreservesOwner[0], false, "schedule-only patch must not clear owner FK");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.match(String(url), /production_request_outputs\?enabled=eq\.true/);
    assert.match(String(url), /brand_airtable_ids=cs\./);
    return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const rows = await listSupabasePlanScheduleRows({
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "secret",
    }, {
      brandAirtableId: "recBrand000000001",
      startIso: "2026-11-12T00:00:00.000Z",
      endIso: "2026-12-12T00:00:00.000Z",
    });
    assert.deepEqual(rows, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
  const planSource = await readFile(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  const occupancy = planSource.slice(
    planSource.indexOf("export async function studioLoadPlanScheduleOccupancy"),
    planSource.indexOf("export function studioInsightsObservationsTable"),
  );
  assert.match(occupancy, /listSupabasePlanScheduleRows/);
  assert.match(occupancy, /pending plan schedule occupancy read failed/);
  const build = await readFile(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
  assert.match(build, /studioReadCarouselSlides\(env, ids, airtableFetch, PHASE6_CAROUSEL_SLIDES_TABLE\)/);
});

test("render heal columns and creative master registry stay off the lean marker", async () => {
  const mapped = mapRenderHealColumns({
    id: "recRenderHeal0001",
    fields: {
      Render_Clip_List_JSON: JSON.stringify([{ url: "https://example.test/a.mp4", durationFrames: 30 }]),
      Remotion_Props_JSON: JSON.stringify({ watermark: true }),
      Output_Filename: "clip.mp4",
      Render_Total_Frames: 90,
      Final_File_Storage_Status: "Uploaded",
      Voiceover_URL: "https://example.test/vo.mp3",
      Timing_Status: "Ready",
    },
  });
  assert.equal(mapped.output_filename, "clip.mp4");
  assert.equal(mapped.render_total_frames, 90);
  assert.equal(mapped.render_heal_fields.Voiceover_URL, "https://example.test/vo.mp3");
  assert.equal("error_messages" in mapped, false);
  assert.equal("_runner_record_projection" in mapped, false);
  const kept = retainProjectionKeys(
    { Studio_Creative_Masters_JSON: "{\"masters\":[]}", Output_Notes: "stale" },
    { Publish_Retry_Eligible: true },
  );
  assert.equal(kept.Studio_Creative_Masters_JSON, "{\"masters\":[]}");
  assert.equal(kept.Output_Notes, undefined);
  assert.equal(creativeMasterExtraValue({}), undefined);
  assert.equal(creativeMasterExtraValue({ Studio_Creative_Masters_JSON: "" }), "");
  assert.match(deskHealOutputFilter("render_vo"), /render_clip_list=not\.is\.null/);
  assert.match(deskHealOutputFilter("render_queue"), /render_total_frames=gt\.0/);
  const heals = await readFile(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  assert.match(heals, /studioListDeskHealOutputs\(env, "render_vo"/);
  assert.match(heals, /studioListDeskHealOutputs\(env, "render_queue"/);
  assert.match(heals, /studioScanDeskHealOutputs\(\s*env,\s*"render_failed"/);
  assert.match(heals, /studioLastModifiedStaleFormula\(15\)/);
  assert.match(heals, /studioListDeskHealOutputs\(env, "render_long"/);
  assert.match(heals, /studioReadCarouselSlides\(env, linked, airtableFetch, PHASE6_CAROUSEL_SLIDES_TABLE\)/);
  const admission = await readFile(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  assert.match(admission, /listSupabaseDeskHealOutputs\(env, \{ kind: "render_queue"/);
  assert.match(admission, /kind: "render_active"/);
  const factory = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(factory, /readSupabaseCreativeMasterContent\(env, contentId\)/);
  assert.match(factory, /studioAdoptCreativeMasterReviewMediaOnly/);
  const reviewMedia = factory.slice(
    factory.indexOf("async function studioAdoptCreativeMasterReviewMediaOnly"),
    factory.indexOf("export async function factoryApproveOutput"),
  );
  assert.doesNotMatch(reviewMedia, /skipSupabaseWriteThrough/);
  const repair = heals.slice(
    heals.indexOf("export async function studioRepairUnfetchableRenderSources"),
    heals.indexOf("/*__STUDIO_WORKER_END:studioRepairUnfetchableRenderSources__*/"),
  );
  assert.match(repair, /Render_Clip_List_JSON/);
  assert.doesNotMatch(repair, /skipSupabaseWriteThrough/);
  assert.match(factory, /listSupabaseOutputCensusPage\(env, options\)/);
  const stale = await readFile(new URL("./qa-ig-stale-upload.mjs", import.meta.url), "utf8");
  assert.match(stale, /readSupabaseShapedOutput\(env, id\)/);
  assert.match(stale, /readSupabaseQualityRecoveryEvent\(env, id\)/);
  assert.match(stale, /observed\.id\)/);
  assert.match(deskHealOutputFilter("render_long"), /updated_at=lt\./);
  const publishedDrift = deskHealOutputFilter("published_status_drift");
  assert.match(publishedDrift, /published_at=not\.is\.null/);
  assert.match(publishedDrift, /publish_status=eq\.Published/);
  assert.match(publishedDrift, /review_status=eq\.Approved/);
  assert.match(publishedDrift, /In%20Production/);
  assert.match(publishedDrift, /Ready%20for%20Review/);
  const staleProduction = deskHealOutputFilter("stale_rfr");
  assert.match(staleProduction, /In%20Production/);
  assert.match(staleProduction, /output_status\.is\.null/);
  assert.match(staleProduction, /final_file_url\.not\.is\.null/);
  assert.match(staleProduction, /thumbnail_url\.not\.is\.null/);
  assert.match(staleProduction, /output_caption\.not\.is\.null/);
  assert.match(staleProduction, /review_status\.eq\.Approved/);
  assert.match(staleProduction, /scheduled_post_date\.is\.null/);
  const staleFinal = deskHealOutputFilter("render_stale_final");
  assert.match(staleFinal, /final_file_url\.not\.is\.null/);
  assert.match(staleFinal, /render_status\.eq\.Rendered|render_status\.is\.null/);
  assert.match(staleFinal, /Waiting%20in%20Render%20Queue|Ready%20for%20Render/);
  const sharedStrand = deskHealOutputFilter("shared_render_strand");
  assert.match(sharedStrand, /studio_output_type=in\./);
  assert.match(sharedStrand, /final_file_url\.is\.null/);
  assert.match(sharedStrand, /In%20Production/);
  const sharedSource = deskHealOutputFilter("shared_render_source", {
    contentAirtableId: "recRiv920ZMycE2Bt",
  });
  assert.match(sharedSource, /content_item_airtable_id=eq\.recRiv920ZMycE2Bt/);
  assert.match(sharedSource, /final_file_url\.not\.is\.null/);
  assert.throws(
    () => deskHealOutputFilter("shared_render_source", {}),
    /contentAirtableId/,
  );
  assert.match(heals, /studioListDeskHealOutputs\(env, "shared_render_strand"/);
  assert.match(heals, /contentAirtableId: contentId/);
  assert.match(heals, /Unknown desk heal candidate list/);
  assert.match(deskHealOutputFilter("inventory_ready_no_job"), /Ready%20for%20Render/);
  assert.match(deskHealOutputFilter("inventory_unfetchable"), /render_clip_list=not\.is\.null/);
  assert.match(deskHealOutputFilter("inventory_orphan"), /In%20Production/);
  assert.match(deskHealOutputFilter("inventory_continuation"), /Production_Request_Output/);
  assert.match(deskHealOutputFilter("inventory_az_ready"), /output_caption/);
  assert.match(deskHealOutputFilter("inventory_approved_dispatch"), /platform=neq\.TikTok/);
  assert.match(deskHealOutputFilter("inventory_published_cover"), /YouTube%20Short/);
  assert.match(deskHealOutputFilter("rfr_locked"), /Ready%20for%20Review/);
  assert.match(deskHealOutputFilter("native_photo_unarmed"), /Native%20Photo%20Route/);
  assert.match(deskHealOutputFilter("youtube_private_source"), /youtube_stage\.eq\.YT1/);
  assert.match(deskHealOutputFilter("youtube_cover_quota"), /YTS2_QUOTA/);
  const catalog = readStudioWorkerSource();
  assert.match(catalog, /studioListDeskCatalogOutputs\(env, "stale_rfr"/);
  assert.match(catalog, /studioListDeskCatalogOutputs\(env, "phantom_rerender"/);
  assert.match(catalog, /studioListDeskCatalogOutputs\(env, "ig_too_many"/);
  assert.match(catalog, /studioListDeskCatalogOutputs\(env, "youtube_cover_quota"/);
  const nowMs = Date.parse("2026-11-12T22:40:00.000Z");
  const ttd0 = deskHealOutputFilter("ttd0_ready", { nowMs });
  const ttd1 = deskHealOutputFilter("ttd1_ready", { nowMs });
  const ttd2Armed = deskHealOutputFilter("ttd2_processing", { nowMs, requireAutoPublish: true });
  const ttd2Open = deskHealOutputFilter("ttd2_processing", { nowMs, requireAutoPublish: false });
  const ttd3 = deskHealOutputFilter("ttd3_email");
  assert.match(ttd0, /tiktok_draft_status\.eq\.%22Ready%20for%20Assets%22/);
  assert.match(ttd0, /%22Waiting%20for%20Schedule%22/);
  assert.match(ttd0, /scheduled_post_date\.lte\.2026-11-12T22%3A55%3A00\.000Z/);
  assert.doesNotMatch(ttd1, /%22Waiting%20for%20Schedule%22/);
  assert.match(ttd1, /%22Ready%20for%20Delivery%22/);
  const deskReads = await readFile(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");
  assert.match(deskReads, /kind === "ttd0_ready" \|\| kind === "ttd1_ready"/);
  assert.match(deskReads, /order=scheduled_post_date\.\$\{direction\}\.nullslast/);
  assert.doesNotMatch(deskReads, /kind === "ttd0_ready" \|\| kind === "ttd1_ready" \|\| kind === "overdue_scheduled"\)\s*\n\s*\? `order=scheduled_post_date\.\$\{direction\}\.nullsfirst`/);
  assert.match(ttd1, /publish_next_retry_at\.lte\.2026-11-12T22%3A40%3A00\.000Z/);
  assert.match(ttd1, /and\(tiktok_draft_status\.eq\.%22Retry%20Pending%22,or\(/);
  assert.doesNotMatch(ttd1, /or=\(error_messages->>Publish_Error_Stage/);
  assert.match(ttd2Armed, /auto_publish_enabled=eq\.true/);
  assert.match(ttd2Armed, /and=\(error_messages->>TikTok_Draft_Publish_ID/);
  assert.match(ttd2Armed, /TikTok_Draft_Last_Checked_At\.lt\./);
  assert.doesNotMatch(ttd2Open, /auto_publish_enabled=eq\.true/);
  const deskReadsOrder = await readFile(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");
  assert.match(deskReadsOrder, /kind === "ttd2_processing"/);
  assert.match(deskReadsOrder, /order=error_messages->>TikTok_Draft_Last_Checked_At\.\$\{direction\}\.nullsfirst/);
  assert.match(ttd3, /TikTok_Draft_Email_Sent_At/);
  assert.match(ttd3, /Manual_Completion_Status\.eq\.Required/);
  assert.match(ttd3, /%22Draft%20Delivered/);
  const overdue = deskHealOutputFilter("overdue_scheduled", { nowMs });
  assert.match(overdue, /publish_status=eq\.Ready%20to%20Schedule/);
  assert.match(overdue, /output_status=eq\.Approved%20for%20Publishing/);
  assert.match(overdue, /scheduled_post_date=lt\.2026-11-12T22%3A40%3A00\.000Z/);
  assert.doesNotMatch(overdue, /publish_status=eq\.%22Ready%20to%20Schedule%22/);
  const missingId = deskHealOutputFilter("ttd_processing_missing_id");
  assert.match(missingId, /tiktok_draft_status=eq\.Processing/);
  assert.match(missingId, /TikTok_Draft_Publish_ID\.is\.null/);
  const wipedApproval = deskHealOutputFilter("tiktok_wiped_approval");
  assert.match(wipedApproval, /Waiting%20for%20Schedule/);
  assert.match(wipedApproval, /or=\(output_status\.is\.null,review_status\.is\.null\)/);
  assert.match(factory, /kind: "ttd0_ready"/);
  assert.match(factory, /kind: "ttd3_email"/);
  assert.match(factory, /kind: "overdue_scheduled"/);
  assert.match(factory, /studioOverdueDispatchBudgetOpen/);
  assert.match(factory, /studioReadTiktokReconcileOutput/);
  assert.match(factory, /studioListDeskInventoryRequests\(env, "inventory_produce"/);
  assert.match(factory, /studioListDeskInventoryRequests\(env, "inventory_escalated"/);
  assert.match(deskRequestFilter("inventory_escalated"), /production_job->>step=eq\.escalated/);
  assert.match(deskRequestFilter("inventory_autonomous"), /origin%3Dautonomous/);
  const gate = await readFile(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  assert.match(gate, /kind: "inventory_ready_no_job", limit: 50/);
  assert.match(factory, /listSupabaseQualityRecoveryPage\(env, options\)/);
  assert.match(factory, /QUALITY_RECOVERY_LEDGER_TABLE/);
  assert.match(factory, /kind: "render_active"/);
  const pipeline = await readFile(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
  assert.match(pipeline, /kind: "render_active"/);
  assert.equal(supabaseOutputMatchesHomeFailure({ Render_Status: "Failed" }), true);
  assert.equal(supabaseOutputMatchesHomeFailure({ Output_Status: "Ready for Review" }), false);
});

test("studioSideTableRead serves Output and Content GETs when the row exists", async () => {
  const {
    studioSideTableRead,
    studioUpsertSettingOnSupabase,
    PLATFORM_OUTPUTS_TABLE_ID,
    CONTENT_ITEMS_TABLE_ID,
  } = await import("./supabase-pipeline-reads.mjs");
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: PLATFORM_OUTPUTS_TABLE_ID,
    AIRTABLE_CONTENT_TABLE_ID: CONTENT_ITEMS_TABLE_ID,
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const href = String(url);
    calls.push({ href, method: String(options.method || "GET").toUpperCase() });
    if (href.includes("platform_outputs") && href.includes("recOutput00000001")) {
      return new Response(JSON.stringify([{
        airtable_record_id: "recOutput00000001",
        output_number: 42,
        platform: "TikTok",
        output_status: "Ready for Review",
        do_not_publish: false,
        error_messages: {},
        selected_assets: { authority: "verified_owned_catalog_recovery_proposal", selected_clips: [{ order: 1 }] },
        content_items: { airtable_record_id: "recContent0000001" },
        content_profiles: { airtable_record_id: "recProfile0000001" },
      }]), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (href.includes("content_items") && href.includes("recContent0000001")) {
      return new Response(JSON.stringify([{
        airtable_record_id: "recContent0000001",
        content_number: 7,
        content_title: "Pier",
        content_status: "Ready",
        extras: {},
        content_profiles: { airtable_record_id: "recProfile0000001" },
      }]), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (href.includes("platform_outputs") || href.includes("content_items")) {
      return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (href.includes("engagement_settings") && String(options.method || "GET").toUpperCase() === "GET") {
      return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (href.includes("engagement_settings")) {
      return new Response(null, { status: 204 });
    }
    throw new Error(`unexpected fetch ${href}`);
  };
  try {
    const output = await studioSideTableRead(env, PLATFORM_OUTPUTS_TABLE_ID, "recOutput00000001");
    const content = await studioSideTableRead(env, CONTENT_ITEMS_TABLE_ID, "recContent0000001");
    const miss = await studioSideTableRead(env, PLATFORM_OUTPUTS_TABLE_ID, "recMissing0000001");
    assert.equal(output.id, "recOutput00000001");
    assert.equal(output.fields.Platform, "TikTok");
    const outputRead = calls.find((row) => row.href.includes("recOutput00000001"));
    assert.match(outputRead.href, /selected_assets/);
    assert.equal(JSON.parse(output.fields.Selected_Assets_JSON).authority, "verified_owned_catalog_recovery_proposal");
    assert.equal(content.id, "recContent0000001");
    assert.equal(content.fields.Content_Title, "Pier");
    assert.equal(miss, null);
    const reads = await import("./supabase-pipeline-reads.mjs");
    // Patch readSettingRows path by returning a saved row after upsert.
    let saved = null;
    globalThis.fetch = async (url, options = {}) => {
      const href = String(url);
      const method = String(options.method || "GET").toUpperCase();
      calls.push({ href, method });
      if (href.includes("engagement_settings") && method === "GET") {
        return new Response(JSON.stringify(saved ? [saved] : []), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (href.includes("engagement_settings") && (method === "POST" || method === "PATCH")) {
        const body = typeof options.body === "string" ? JSON.parse(options.body) : options.body;
        const row = Array.isArray(body) ? body[0] : body;
        saved = { airtable_record_id: row.airtable_record_id, payload: row.payload };
        return new Response(null, { status: 204 });
      }
      throw new Error(`unexpected settings fetch ${method} ${href}`);
    };
    const upserted = await studioUpsertSettingOnSupabase(env, "DESK_MODE", "observe", "test");
    assert.equal(upserted.fields.Setting_Name, "DESK_MODE");
    assert.equal(upserted.fields.Active, true);
    assert.ok(upserted.id.startsWith("rec"));
    assert.ok(calls.some((row) => row.href.includes("engagement_settings") && row.method !== "GET"));
  } finally {
    globalThis.fetch = originalFetch;
  }
  const worker = readStudioWorkerSource();


  assert.match(worker, /0\.10\.995-produce-job-persist/);
  const upsert = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(upsert, /studioUpsertSettingOnSupabase\(env, name, value, notes\)/);
  const side = await readFile(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");
  assert.match(side, /kind === "output"/);
  assert.match(side, /kind === "content"/);
  assert.match(side, /studioUpsertSettingOnSupabase/);
  assert.match(side, /readSlideRows/);
  assert.match(side, /readOutputContentListRows/);
  assert.match(side, /PO_Output_ID/);
});

test("studioSideTableRead serves slide and Output list formulas from Supabase", async () => {
  const {
    studioSideTableRead,
    PLATFORM_OUTPUTS_TABLE_ID,
    CAROUSEL_SLIDES_TABLE_ID,
  } = await import("./supabase-pipeline-reads.mjs");
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: PLATFORM_OUTPUTS_TABLE_ID,
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    const href = String(url);
    urls.push(href);
    if (href.includes("carousel_slides")) {
      return new Response(JSON.stringify([{
        airtable_record_id: "recSlide000000001",
        current_order: 1,
        deleted_from_carousel: false,
        fields: {
          PO_Output_ID: [9172],
          Shared_Asset_Approved: true,
          Asset_4x5_Public_Status: "Ready",
          Asset_4x5_Public_URL: "https://media.example/slide.jpg",
        },
      }]), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (href.includes("platform_outputs")) {
      return new Response(JSON.stringify([{
        airtable_record_id: "recOutput00000001",
        output_number: 42,
        platform: "TikTok",
        output_status: "Ready for Review",
        do_not_publish: false,
        error_messages: {},
      }]), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error(`unexpected fetch ${href}`);
  };
  try {
    const slideFormula = encodeURIComponent(
      'AND(FIND("9172",ARRAYJOIN({PO_Output_ID}))>0,{Shared_Asset_Approved}=1,{Asset_4x5_Public_Status}="Ready",{Asset_4x5_Public_URL}!=BLANK())',
    );
    const slides = await studioSideTableRead(
      env,
      CAROUSEL_SLIDES_TABLE_ID,
      `?filterByFormula=${slideFormula}&maxRecords=10`,
    );
    assert.equal(slides.records[0].id, "recSlide000000001");
    assert.ok(urls.some((url) => url.includes("fields->>PO_Output_ID.like.*9172*")));
    urls.length = 0;
    const byRec = await studioSideTableRead(
      env,
      CAROUSEL_SLIDES_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent(
        'OR(RECORD_ID()="recSlide000000001",RECORD_ID()="recSlide000000002")',
      ) + "&maxRecords=5",
    );
    assert.equal(byRec.records[0].id, "recSlide000000001");
    assert.ok(urls.some((url) => url.includes("airtable_record_id.in.(recSlide000000001,recSlide000000002)")));
    urls.length = 0;
    const cover = await studioSideTableRead(
      env,
      CAROUSEL_SLIDES_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent('{Is Cover}=1') + "&maxRecords=5",
    );
    assert.equal(cover.records[0].id, "recSlide000000001");
    assert.ok(urls.some((url) => url.includes('fields->>"Is Cover"') || url.includes("fields->>%22Is%20Cover%22")));
    urls.length = 0;
    const notDeleted = await studioSideTableRead(
      env,
      CAROUSEL_SLIDES_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent('{Deleted From Carousel}=0') + "&maxRecords=5",
    );
    assert.equal(notDeleted.records[0].id, "recSlide000000001");
    assert.ok(urls.some((url) => url.includes("deleted_from_carousel")));
    const outputs = await studioSideTableRead(
      env,
      PLATFORM_OUTPUTS_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent("{Output_ID}=42") + "&maxRecords=5",
    );
    assert.equal(outputs.records[0].fields.Output_ID, 42);
    assert.ok(urls.some((url) => url.includes("output_number.eq.42")));
    const due = await studioSideTableRead(
      env,
      PLATFORM_OUTPUTS_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent("IS_BEFORE({Scheduled_Post_Date},NOW())") + "&maxRecords=5",
    );
    assert.equal(due.records[0].fields.Output_ID, 42);
    assert.ok(urls.some((url) => url.includes("scheduled_post_date.lte.now()")));
    assert.ok(urls.some((url) => url.includes("platform_outputs?") && url.includes("error_messages:studio_management_scan_error_messages")));
    assert.ok(urls.every((url) => !url.includes("platform_outputs?") || !/,error_messages,/.test(url)));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Content Profile map/shape densifies Brand/Organization/voice/music into platform_setup", () => {
  const mapped = mapAirtableProfileToSupabase({
    id: "recProfile0000001",
    fields: {
      Profile_Name: "ChicagoShining - Chicago",
      Brand_Name: "Chicago Shining",
      Market_Name: "Chicago",
      Active: true,
      Brand: ["recBrand000000001"],
      Organization: ["recOrg00000000001"],
      Idea_Generation_Enabled: true,
      Autonomous_Produce_Enabled: true,
      Daily_Idea_Limit: 10,
      Default_Narration_Voice_ID: "voice1",
      Default_Narration_Voice_Name: "Kate",
      Autonomous_Music_Pool: ["recMusic000000001", "recMusic000000002"],
      Studio_Background_Color: "#a8a8a8",
    },
  });
  assert.equal(mapped.airtable_record_id, "recProfile0000001");
  assert.equal(mapped.profile_name, "ChicagoShining - Chicago");
  assert.equal(mapped.active, true);
  assert.deepEqual(mapped.platform_setup.Brand, ["recBrand000000001"]);
  assert.deepEqual(mapped.platform_setup.Organization, ["recOrg00000000001"]);
  assert.equal(mapped.platform_setup.Autonomous_Produce_Enabled, true);
  assert.equal(mapped.platform_setup.Default_Narration_Voice_ID, "voice1");
  assert.deepEqual(mapped.platform_setup.Autonomous_Music_Pool, [
    "recMusic000000001",
    "recMusic000000002",
  ]);
  const shaped = airtableShapedContentProfileFromSupabase(mapped);
  assert.equal(shaped.id, "recProfile0000001");
  assert.equal(shaped.fields.Profile_Name, "ChicagoShining - Chicago");
  assert.equal(shaped.fields.Active, true);
  assert.deepEqual(shaped.fields.Brand, ["recBrand000000001"]);
  assert.equal(shaped.fields.Autonomous_Produce_Enabled, true);
  assert.equal(shaped.fields.Studio_Background_Color, "#a8a8a8");
});

test("studioSideTableRead serves Content Profile lists and Ops PUB lanes from Supabase", async () => {
  const { studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_PROFILE_TABLE_ID: CONTENT_PROFILES_TABLE_ID,
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url) => {
      const href = String(url);
      urls.push(href);
      // platform_outputs select embeds content_profiles(...); match table first.
      if (href.includes("/platform_outputs?") || href.includes("/rest/v1/platform_outputs")) {
        return new Response(JSON.stringify([{
          airtable_record_id: "recOutput00000001",
          output_number: 42,
          platform: "Instagram Reel",
          publish_status: "Ready to Schedule",
          output_status: "Approved for Publishing",
          content_items: null,
          content_profiles: null,
        }]), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (href.includes("/content_profiles?") || href.includes("/rest/v1/content_profiles")) {
        return new Response(JSON.stringify([{
          airtable_record_id: "recProfile0000001",
          profile_name: "ChicagoShining - Chicago",
          brand_name: "Chicago Shining",
          market_name: "Chicago",
          active: true,
          platform_setup: {
            Brand: ["recBrand000000001"],
            Organization: ["recOrg00000000001"],
            Autonomous_Produce_Enabled: true,
            Idea_Generation_Enabled: true,
            Daily_Idea_Limit: 10,
            Default_Narration_Voice_ID: "voice1",
            Default_Narration_Voice_Name: "Kate",
            Autonomous_Music_Pool: ["recMusic000000001"],
            Studio_Background_Color: "#a8a8a8",
          },
        }, {
          airtable_record_id: "recProfile0000002",
          profile_name: "Inactive City",
          brand_name: "X",
          market_name: "X",
          active: false,
          platform_setup: { Autonomous_Produce_Enabled: false },
        }]), { status: 200, headers: { "content-type": "application/json" } });
      }
      throw new Error(`unexpected fetch ${href}`);
    };
    const all = await studioSideTableRead(env, CONTENT_PROFILES_TABLE_ID, "?maxRecords=50");
    assert.equal(all.records.length, 2);
    assert.equal(all.records[0].fields.Brand[0], "recBrand000000001");
    const active = await studioSideTableRead(
      env,
      CONTENT_PROFILES_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent("{Active}=1") + "&maxRecords=50",
    );
    assert.ok(urls.some((url) => url.includes("content_profiles") && url.includes("active=eq.true")));
    assert.equal(active.records[0].id, "recProfile0000001");
    const autonomous = await studioSideTableRead(
      env,
      CONTENT_PROFILES_TABLE_ID,
      "?filterByFormula="
        + encodeURIComponent("AND({Active}=1,{Autonomous_Produce_Enabled}=1)")
        + "&maxRecords=50",
    );
    assert.equal(autonomous.records.length, 1);
    assert.equal(autonomous.records[0].fields.Autonomous_Produce_Enabled, true);
    const refused = await studioSideTableRead(
      env,
      CONTENT_PROFILES_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent('{Profile_Name}="Chicago"'),
    );
    assert.equal(refused, null);
    const pub = await listSupabaseOpsPublishOutputs(env, { lane: "ready_to_schedule", limit: 50 });
    assert.equal(pub[0].id, "recOutput00000001");
    assert.ok(urls.some((url) => url.includes("publish_status.eq.Ready%20to%20Schedule")));
  } finally {
    globalThis.fetch = originalFetch;
  }
  const ops = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(ops, /listContentProfileRecords\(env\)/);
  assert.match(ops, /listSupabaseOpsPublishOutputs\(env, \{ lane, limit \}/);
  const profilesFn = await readFile(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  assert.match(profilesFn, /listSupabaseContentProfiles\(env, \{ limit: 100 \}/);
});

test("Ops A3 classify, oversized media, and idea lanes read from Supabase", async () => {
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url) => {
      const href = String(url);
      urls.push(href);
      if (href.includes("/media_assets?")) {
        // Match the A3 filter, not the projected metadata select key (#5098).
        if (decodeURIComponent(href).includes("metadata->>classification_status")) {
          return new Response(JSON.stringify([{
            airtable_record_id: "recMedia000000001",
            asset_name: "Pier",
            media_class: "Image",
            active: true,
            google_drive_file_id: "drive1",
            mime_type: "image/jpeg",
            file_size_bytes: 1024,
            metadata: {
              classification_status: "Needs Classification",
              content_profile_airtable_id: null,
              intake_status: "Ready",
            },
          }]), { status: 200, headers: { "content-type": "application/json" } });
        }
        return new Response(JSON.stringify([{
          airtable_record_id: "recMedia000000002",
          asset_name: "Clip",
          media_class: "Video",
          active: true,
          google_drive_file_id: "drive2",
          mime_type: "video/mp4",
          file_size_bytes: 120_000_000,
          metadata: {},
        }]), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (href.includes("/idea_candidates?")) {
        return new Response(JSON.stringify([{
          airtable_record_id: "recIdea0000000001",
          candidate_title: "Pier sunset",
          idea_summary: "",
          status: "Generated",
          payload: {
            Studio_Photo_Wait_Status: "Ready",
            Promoted_Content_Record_ID: null,
            "Content Items": [],
            content_profile_airtable_id: "recProfile0000001",
          },
          created_at: "2026-11-13T12:00:00.000Z",
          content_profiles: { airtable_record_id: "recProfile0000001" },
        }]), { status: 200, headers: { "content-type": "application/json" } });
      }
      throw new Error(`unexpected fetch ${href}`);
    };
    const classify = await listSupabaseA3ClassifyMedia(env, { limit: 25 });
    assert.equal(classify[0].id, "recMedia000000001");
    assert.equal(classify[0].fields.Classification_Status, "Needs Classification");
    assert.ok(urls.some((url) => url.includes("Needs%20Classification")));
    assert.ok(urls.some((url) => url.includes("asset_status.eq.Available")));
    assert.equal(
      urls.filter((url) => url.includes("classification_status") && url.includes("Classification%20Error")).length,
      0,
    );
    const oversized = await listSupabaseOversizedMedia(env, { limit: 50 });
    assert.equal(oversized[0].id, "recMedia000000002");
    assert.ok(oversized[0].fields.File_Size_MB > 95);
    assert.ok(urls.some((url) => url.includes("file_size_bytes=gt.")));
    const ready = await listSupabaseIdeaLane(env, { lane: "ready_production", limit: 40 });
    assert.equal(ready[0].id, "recIdea0000000001");
    assert.equal(ready[0].fields.Studio_Photo_Wait_Status, "Ready");
    assert.ok(urls.some((url) => url.includes("Studio_Photo_Wait_Status=eq.Ready")));
  } finally {
    globalThis.fetch = originalFetch;
  }
  const ops = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(ops, /listSupabaseA3ClassifyMedia\(env/);
  assert.match(ops, /listSupabaseOversizedMedia\(env/);
  assert.match(ops, /listSupabaseIdeaLane\(env, \{ lane: "ready_production"/);
  assert.match(await readFile(new URL("./worker-functions-06.mjs", import.meta.url), "utf8"), /listSupabaseIdeaLane\(env, \{ lane: "photo_ready"/);
  const factory = await readFile(new URL("./worker-functions-02.mjs", import.meta.url), "utf8");
  assert.match(factory, /listSupabaseIdeaLane\(env, \{ lane: "photo_waiting"/);
});

test("Pipeline Settings single-quote and OR name packs read from Supabase", async () => {
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_BASE_ID: "appTest",
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url) => {
      const href = String(url);
      urls.push(href);
      if (!href.includes("/engagement_settings?")) throw new Error(`unexpected ${href}`);
      return new Response(JSON.stringify([{
        airtable_record_id: "recSetting0000001",
        payload: {
          source: "pipeline",
          Setting_Name: "DESK_MODE",
          Setting_Value: "observe",
          Active: true,
        },
      }, {
        airtable_record_id: "recSetting0000002",
        payload: {
          source: "pipeline",
          Setting_Name: "GLOBAL_AUTOMATIC_IDEA_TARGET",
          Setting_Value: "500",
          Active: true,
        },
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const one = await readSupabasePipelineSetting(env, "DESK_MODE");
    assert.equal(one.id, "recSetting0000001");
    assert.equal(one.fields.Setting_Name, "DESK_MODE");
    const pack = await listSupabasePipelineSettingsByNames(env, [
      "DESK_MODE",
      "GLOBAL_AUTOMATIC_IDEA_TARGET",
    ]);
    assert.equal(pack.length, 2);
    assert.ok(urls.some((url) => url.includes("or=(") && url.includes("Setting_Name")));
    const singleQuote = await studioSideTableRead(
      env,
      PIPELINE_SETTINGS_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent("AND({Active}=1,{Setting_Name}='DESK_MODE')"),
    );
    assert.equal(singleQuote.records[0].id, "recSetting0000001");
    const orPack = await studioSideTableRead(
      env,
      PIPELINE_SETTINGS_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent(
        "AND({Active}=1,OR({Setting_Name}='DESK_MODE',{Setting_Name}=\"GLOBAL_AUTOMATIC_IDEA_TARGET\"))",
      ),
    );
    assert.equal(orPack.records.length, 2);
    const activeOnly = await studioSideTableRead(
      env,
      PIPELINE_SETTINGS_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent("{Active}=1") + "&maxRecords=50",
    );
    assert.equal(activeOnly.records.length, 2);
    assert.ok(urls.some((url) => url.includes("engagement_settings") && url.includes("payload->>source=eq.pipeline")));
  } finally {
    globalThis.fetch = originalFetch;
  }
  const settingsFn = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(settingsFn, /readSupabasePipelineSetting\(env, name/);
  const active = await readFile(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
  assert.match(active, /listSupabasePipelineSettingsByNames\(env, uniqueFetch/);
  const item4 = await readFile(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  assert.match(item4, /readSupabasePipelineSetting\(env, name/);
});

test("Phase6 Production Request and Media GETs plus autonomous drafts read from Supabase", async () => {
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_MEDIA_TABLE_ID: "tblMediaTest00001",
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url) => {
      const href = String(url);
      urls.push(href);
      if (href.includes("/production_requests?")) {
        return new Response(JSON.stringify([{
          airtable_record_id: "recRequest0000001",
          production_request_id: "42",
          request_status: "Draft",
          production_notes: "origin=autonomous",
          variant_status: "Ready",
          output_plan_status: "Ready",
          production_job: {},
          publish_status: {
            Studio_Master_Asset_Status: "Ready",
            Studio_Master_Asset_Count: 2,
            Selected_Music_Asset: ["recMusic000000001"],
            Active: true,
          },
          created_at: "2026-11-13T12:00:00.000Z",
          updated_at: "2026-11-13T12:00:00.000Z",
        }]), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (href.includes("/media_assets?")) {
        return new Response(JSON.stringify([{
          airtable_record_id: "recMedia000000003",
          asset_name: "Pier",
          media_class: "Image",
          active: true,
          google_drive_file_id: "drive3",
          mime_type: "image/jpeg",
          file_size_bytes: 2048,
          metadata: {},
        }]), { status: 200, headers: { "content-type": "application/json" } });
      }
      throw new Error(`unexpected ${href}`);
    };
    const draft = await listSupabaseAutonomousDraftRequests(env, { limit: 40 });
    assert.equal(draft[0].id, "recRequest0000001");
    assert.equal(draft[0].fields.Studio_Master_Asset_Count, 2);
    const request = await studioSideTableRead(env, "Production Requests", "recRequest0000001");
    assert.equal(request.id, "recRequest0000001");
    const media = await studioSideTableRead(env, env.AIRTABLE_MEDIA_TABLE_ID, "recMedia000000003");
    assert.equal(media.id, "recMedia000000003");
  } finally {
    globalThis.fetch = originalFetch;
  }
  const ops = await readFile(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
  assert.match(await readFile(new URL("./worker-functions-06.mjs", import.meta.url), "utf8"), /listSupabaseAutonomousDraftRequests\(env, \{ limit \}/);
  const side = await readFile(new URL("./supabase-pipeline-reads.mjs", import.meta.url), "utf8");
  assert.match(side, /kind === "request"/);
  assert.match(side, /kind === "media"/);
});

test("autonomous draft lane prioritizes asset-ready ideas over hundreds of older empty drafts", async () => {
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  const ready = (id, time) => ({
    airtable_record_id: id,
    request_status: "Draft",
    master_asset_status: "Ready",
    production_notes: "origin=autonomous",
    created_at: time,
    publish_status: { Studio_Master_Asset_Count: 10, Active: true },
  });
  try {
    globalThis.fetch = async (url) => {
      const href = String(url);
      urls.push(href);
      if (href.includes("master_asset_status=eq.Ready")) {
        // The same draft may be present in recent and oldest scans.
        return new Response(JSON.stringify([
          ready("recReadyNew", "2026-11-21T15:00:00Z"),
          ready("recReadyOld", "2026-11-20T15:00:00Z"),
        ]), { status: 200, headers: { "content-type": "application/json" } });
      }
      throw new Error("Unexpected unready fallback while ready drafts exist: " + href);
    };
    const rows = await listSupabaseAutonomousDraftRequests(env, { limit: 40 });
    assert.deepEqual(rows.map((row) => row.id), ["recReadyNew", "recReadyOld"]);
    assert.equal(urls.length, 2);
    assert.ok(urls.some((url) => url.includes("order=created_at.desc.nullslast")));
    assert.ok(urls.some((url) => url.includes("order=created_at.asc.nullslast")));
    assert.ok(urls.every((url) => url.includes("master_asset_status=eq.Ready")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("autonomous draft lane scans incomplete legacy rows only if none are asset-ready", async () => {
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      const href = String(url);
      urls.push(href);
      const rows = href.includes("master_asset_status=eq.Ready")
        ? []
        : [{ airtable_record_id: "recUnreadyLegacy", request_status: "Draft",
             production_notes: "origin=autonomous", created_at: "2026-10-18T10:00:00Z" }];
      return new Response(JSON.stringify(rows), {
        status: 200, headers: { "content-type": "application/json" },
      });
    };
    const rows = await listSupabaseAutonomousDraftRequests(env, { limit: 40 });
    assert.deepEqual(rows.map((row) => row.id), ["recUnreadyLegacy"]);
    assert.equal(urls.length, 3);
    assert.match(urls[2], /order=created_at.asc.nullslast&limit=10/);
    assert.doesNotMatch(urls[2], /master_asset_status=eq.Ready/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("library batch existing names read from Supabase under Phase6", async () => {
  const { listSupabaseLibraryBatchExistingNames } = await import("./supabase-pipeline-reads.mjs");
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url) => {
      const href = String(url);
      urls.push(href);
      return new Response(JSON.stringify([
        { asset_name: "Lurie Garden 4.jpg" },
        { asset_name: "Lurie Garden 12.mp4" },
        { asset_name: "Lurie Garden Annex" },
        { asset_name: "Lurie Garden" },
      ]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const names = await listSupabaseLibraryBatchExistingNames(env, "Lurie Garden", {
      profileId: "recProfileChicago1",
      limit: 500,
    });
    assert.deepEqual(names.sort(), ["Lurie Garden", "Lurie Garden 12", "Lurie Garden 4"].sort());
    assert.ok(urls.some((url) => url.includes("asset_name=ilike.")));
    assert.ok(!urls.some((url) => url.includes("asset_name.ilike.")));
    assert.ok(urls.some((url) => url.includes("content_profile_airtable_id=eq.recProfileChicago1")));
    assert.ok(!names.includes("Lurie Garden Annex"));
  } finally {
    globalThis.fetch = originalFetch;
  }
  const fn = await readFile(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
  assert.match(fn, /listSupabaseLibraryBatchExistingNames\(env, baseName/);
  assert.match(fn, /profileId: uploadProfile\.id/);
});

test("Media Asset Logo/name/Drive list formulas read from Supabase under Phase6", async () => {
  const { listSupabaseMediaByFormula } = await import("./supabase-pipeline-reads.mjs");
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url) => {
      const href = String(url);
      urls.push(href);
      return new Response(JSON.stringify([{
        airtable_record_id: "recMedia000000004",
        asset_name: "Official Logo",
        media_class: "Graphic",
        asset_role: "Logo",
        active: true,
        do_not_use: false,
        google_drive_file_id: "driveLogo",
        mime_type: "image/png",
        file_size_bytes: 4096,
        metadata: {},
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const logo = await listSupabaseMediaByFormula(
      env,
      "AND({Asset_Role}='Logo',NOT({Do_Not_Use}))",
      { limit: 25 },
    );
    assert.equal(logo[0].fields.Asset_Role, "Logo");
    assert.ok(urls.some((url) => url.includes("asset_role=eq.Logo")));
    const named = await listSupabaseMediaByFormula(
      env,
      'LOWER({Asset Name}&"")="official logo"',
      { limit: 15 },
    );
    assert.equal(named[0].id, "recMedia000000004");
    assert.ok(urls.some((url) => url.includes("asset_name=ilike.")));
    const drive = await listSupabaseMediaByFormula(
      env,
      '{Google Drive File ID}="driveLogo"',
      { limit: 5 },
    );
    assert.equal(drive[0].fields["Google Drive File ID"], "driveLogo");
    const refused = await listSupabaseMediaByFormula(
      env,
      'AND({Media_Class}="Video",{Active}=1)',
      { limit: 5 },
    );
    assert.equal(refused, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("FB3/FBS4 Output side fields and A4 orphan view prefer Supabase", async () => {
  const reads = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "supabase-pipeline-reads.mjs"),
    "utf8",
  );
  const views = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "../../services/pipeline-runner/supabase_views.py"),
    "utf8",
  );
  assert.match(reads, /FB_Publish_Status: "fb_publish_status"/);
  assert.match(reads, /Platform_Post_ID: "error_messages->>Platform_Post_ID"/);
  assert.match(reads, /FB_Slideshow_Status: "error_messages->>FB_Slideshow_Status"/);
  assert.match(views, /viwQv8PDtE8qXwMPk/);
});

test("R5 view and DATETIME_DIFF publish cooldown leaves prefer Supabase", async () => {
  const { translateOutputSideFormula } = await import("./supabase-pipeline-reads.mjs");
  const reads = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "supabase-pipeline-reads.mjs"),
    "utf8",
  );
  assert.match(reads, /OUTPUT_SIDE_VIEW_FILTERS/);
  assert.match(reads, /R5 - Rendering Jobs to Poll/);
  const cool = translateOutputSideFormula(
    'OR({Studio_Publish_Dispatch_At}=BLANK(),DATETIME_DIFF(NOW(),{Studio_Publish_Dispatch_At},"minutes")>=6)',
  );
  assert.ok(cool);
  assert.match(cool, /Studio_Publish_Dispatch_At/);
  const count = translateOutputSideFormula(
    "OR({Studio_Publish_Dispatch_Count}=BLANK(),{Studio_Publish_Dispatch_Count}<8)",
  );
  assert.ok(count);
  assert.match(count, /Studio_Publish_Dispatch_Count\.lt\.8/);
});

test("Place Reviews TikTok published-scan formula prefers Supabase (Do_Not_Publish=BLANK)", async () => {
  const { translateOutputSideFormula } = await import("./supabase-pipeline-reads.mjs");
  const blankBool = translateOutputSideFormula("{Do_Not_Publish}=BLANK()");
  assert.equal(blankBool, "or(do_not_publish.is.null,do_not_publish.eq.false)");
  const placeScan = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Platform}="TikTok",OR({Do_Not_Publish}=BLANK(),{Do_Not_Publish}=0),OR({Output_Status}="Published",{Publish_Status}="Published",NOT({Published_At}=BLANK()),NOT({Platform_Post_ID}=BLANK()),NOT({Platform_Post_URL}=BLANK())))',
  );
  assert.ok(placeScan, "Place Reviews scan must not fall through to Airtable");
  assert.match(placeScan, /platform\.eq\.TikTok/);
  assert.match(placeScan, /do_not_publish/);
  assert.match(placeScan, /output_status\.eq\.Published/);
});

test("Output/Content SoR record GET miss skips Airtable archive", async () => {
  const worker = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "worker.js"),
    "utf8",
  );
  assert.match(worker, /studioAirtableRecordIdPath/);
  assert.match(worker, /studioAirtableOutputOrContentTable/);
  assert.match(worker, /Platform Outputs/);
  assert.match(worker, /Content Items/);
  assert.match(worker, /supabase_only_crud_uncommitted/);
  assert.match(worker, /Canonical Supabase read unavailable; no legacy archive fallback/);
  assert.doesNotMatch(worker, /await fetch\(endpoint,/);
  assert.match(worker, /studioPhase6WriteSource\(env\) === "supabase"/);
  assert.match(worker, /studioAirtableEgressTableKind\(env, tableId\)/);


  assert.match(worker, /0\.10\.995-produce-job-persist/);
});

test("sideTableKind recognizes Platform Outputs and Content Items table names", async () => {
  const source = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "supabase-pipeline-reads.mjs"),
    "utf8",
  );
  assert.match(source, /table === "Platform Outputs"/);
  assert.match(source, /table === "Content Items"/);
});


test("Insights Learned settings SoR under STUDIO_WRITE_SOURCE=supabase", async () => {
  const fn = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "worker-functions-02.mjs"),
    "utf8",
  );
  const worker = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "worker.js"),
    "utf8",
  );
  assert.match(worker, /STUDIO_INSIGHTS_LEARNED_SETTING = "STUDIO_INSIGHTS_LEARNED_V1"/);
  assert.match(fn, /STUDIO_INSIGHTS_LEARNED_SETTING/);
  assert.match(fn, /studioWriteSource\(env\) === "supabase"/);
  assert.match(fn, /Airtable archive frozen/);


  assert.match(worker, /0\.10\.995-produce-job-persist/);
});

test("Insights Observations settings SoR under STUDIO_WRITE_SOURCE=supabase", async () => {
  const fn = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "worker-functions-02.mjs"),
    "utf8",
  );
  const worker = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "worker.js"),
    "utf8",
  );
  assert.match(worker, /STUDIO_INSIGHTS_OBSERVATIONS_SETTING = "STUDIO_INSIGHTS_OBSERVATIONS_V1"/);
  assert.match(fn, /STUDIO_INSIGHTS_OBSERVATIONS_SETTING/);
  assert.match(fn, /studioInsightsObservationsStore/);
  assert.match(fn, /studioInsightsPruneObservationStore/);
  assert.match(fn, /Airtable archive frozen/);


  assert.match(worker, /0\.10\.995-produce-job-persist/);
});



test("studioSettingsByName SoR miss skips Airtable archive", async () => {
  const fn = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "worker-functions-04.mjs"),
    "utf8",
  );
  const worker = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "worker.js"),
    "utf8",
  );
  assert.match(fn, /SoR miss: do not GET the frozen Airtable settings archive/);


  assert.match(worker, /0\.10\.995-produce-job-persist/);
});

test("P1 Content view and T1/continuation Output formulas prefer Supabase", async () => {
  const { translateOutputSideFormula } = await import("./supabase-pipeline-reads.mjs");
  const reads = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "supabase-pipeline-reads.mjs"),
    "utf8",
  );
  assert.match(reads, /CONTENT_SIDE_VIEW_FILTERS/);
  assert.match(reads, /P1 - Ready for Package Generation/);
  assert.match(reads, /content_status\.eq\.Idea%20Approved/);
  assert.doesNotMatch(reads, /kind === "content" && viewName\) return null/);
  const t1 = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),OR({Render_Status}="Ready for Render",{Render_Status}="Waiting in Render Queue"),{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",{Render_Total_Frames}>0,{Format}!="Story",{Studio_Output_Type}!="Story",OR({Timing_Status}=BLANK(),{Timing_Status}="Pending"),OR({Music_URL}!="",{Selected_Music_URL}!=""))',
  );
  assert.ok(t1);
  assert.match(t1, /Timing_Status/);
  assert.match(t1, /Music_URL/);
  assert.match(t1, /Selected_Music_URL/);
  assert.match(t1, /Waiting%20in%20Render%20Queue/);
  const cont = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Production_Request_Output}!=BLANK(),{Published_At}=BLANK(),NOT({Output_Status}="Published"),NOT({Output_Status}="Approved for Publishing"))',
  );
  assert.ok(cont);
  assert.match(cont, /production_request_output_text/);
  assert.match(cont, /output_status\.neq\.Published/);
  assert.match(cont, /Approved%20for%20Publishing/);
});

test("IG carousel heal, TikTok draft publish-id, and FB story media-id prefer Supabase", async () => {
  const { translateOutputSideFormula } = await import("./supabase-pipeline-reads.mjs");
  const ig = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Platform}="Instagram",{Published_At}=BLANK(),{Do_Not_Publish}=0,{IG_Carousel_Parent_Container_ID}="",OR({Studio_Output_Type}="Carousel",{Platform_Output_Type}="Instagram Carousel"),OR(FIND("too little or too many attachments",{IG_Carousel_Error_Message}&"")>0,AND({IG_Carousel_Child_Count}>10,{IG_Carousel_Status}="Children Ready")))',
  );
  assert.ok(ig);
  assert.match(ig, /IG_Carousel_Error_Message/);
  assert.match(ig, /ig_carousel_child_count\.gt\.10/);
  const ap1c = translateOutputSideFormula(
    'FIND("AP1C child-ID verification mismatch",{IG_Carousel_Error_Message}&"")>0',
  );
  assert.ok(ap1c);
  assert.match(ap1c, /like\.\*AP1C child-ID verification mismatch\*/);
  const tt = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Platform}="TikTok",{Do_Not_Publish}=0,{Auto_Publish_Enabled}=1,{TikTok_Draft_Status}="Processing",{TikTok_Draft_Publish_ID}=BLANK(),{Published_At}=BLANK())',
  );
  assert.ok(tt);
  assert.match(tt, /TikTok_Draft_Publish_ID/);
  const ttd0 = translateOutputSideFormula(
    'FIND("TTD0 found neither",{Publish_Error_Message}&"")>0',
  );
  assert.ok(ttd0);
  assert.match(ttd0, /Publish_Error_Message/);
  const fb = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Platform}="Facebook",{Platform_Output_Type}="Facebook Story",OR({Publish_Error_Stage}="FACEBOOK_STORY_RATE_LIMIT_368",{Publish_Error_Stage}="FACEBOOK_STORY_REMOTE_VERIFICATION_PENDING"),{Published_At}=BLANK(),{Platform_Post_ID}=BLANK(),{Platform_Media_ID}!="")',
  );
  assert.ok(fb);
  assert.match(fb, /Platform_Media_ID/);
  const blankOut = translateOutputSideFormula('{Output_Status}=BLANK()');
  assert.equal(blankOut, "or(output_status.is.null,output_status.eq.)");
  const storage = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Published_At}=BLANK(),{Do_Not_Publish}=0,OR({Render_Status}="Rendering",{Render_Status}="Ready for Render",{Render_Status}="Ready to Render",{Render_Status}="Waiting in Render Queue"),{Remotion_Job_ID}!="",{Final_File_URL}!="",{Final_File_Storage_Status}="Uploaded",OR({Output_Status}="In Production",{Output_Status}="Rendering"))',
  );
  assert.ok(storage);
  assert.match(storage, /Final_File_Storage_Status/);
  const igReel = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Platform}="Instagram",{Do_Not_Publish}=0,{Auto_Publish_Enabled}=1,{Published_At}=BLANK(),{Review_Status}="Approved",{Output_Status}="Approved for Publishing",{Publish_Method}="Automated",{Platform_Post_ID}="",{Platform_Media_ID}!="",{Platform_Output_Type}="Instagram Reel",OR({Publish_Status}="Publishing",AND({Publish_Status}="Ready to Publish",{Publish_Retry_Eligible}=1)),OR({Publish_Next_Retry_At}=BLANK(),IS_BEFORE({Publish_Next_Retry_At},NOW())),OR({Last_Publish_Attempt_At}=BLANK(),DATETIME_DIFF(NOW(),{Last_Publish_Attempt_At},"minutes")>=2))',
  );
  assert.ok(igReel);
  assert.match(igReel, /publish_method\.eq\.Automated/);
});

test("escalated PR and Content RECORD_ID/Preferred_Music formulas prefer Supabase", async () => {
  const {
    translateProductionRequestFormula,
    translateContentSideFormula,
    studioSideTableRead,
  } = await import("./supabase-pipeline-reads.mjs");
  const esc = translateProductionRequestFormula(
    'AND({Test_Run_ID}=BLANK(),{Request_Status}!="Cancelled",{Studio_Production_Job_JSON}!="",OR(FIND(\'"step":"escalated"\',{Studio_Production_Job_JSON}),FIND(\'"step": "escalated"\',{Studio_Production_Job_JSON})))',
  );
  assert.ok(esc);
  assert.match(esc, /production_job->>step=eq\.escalated/);
  const rec = translateContentSideFormula('RECORD_ID()="recContent0000001"');
  assert.equal(rec, "airtable_record_id.eq.recContent0000001");
  const orRec = translateContentSideFormula(
    'OR(RECORD_ID()="recContent0000001",RECORD_ID()="recContent0000002")',
  );
  assert.ok(orRec);
  assert.match(orRec, /^or\(/);
  const music = translateContentSideFormula(
    'FIND("recMusicAsset0001",ARRAYJOIN({Preferred_Music_Asset}))',
  );
  assert.ok(music);
  assert.match(music, /Preferred_Music_Asset/);
  const status = translateContentSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Content_Status}="Ready for Script")',
  );
  assert.ok(status);
  assert.match(status, /content_status\.eq\.Ready%20for%20Script/);
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_PRODUCTION_REQUEST_TABLE_ID: "tblProductionRequests",
    AIRTABLE_CONTENT_TABLE_ID: "tblContentItems0001",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    await studioSideTableRead(
      env,
      "tblProductionRequests",
      "?filterByFormula=" + encodeURIComponent(
        'AND({Test_Run_ID}=BLANK(),{Request_Status}!="Cancelled",{Studio_Production_Job_JSON}!="",OR(FIND(\'"step":"escalated"\',{Studio_Production_Job_JSON}),FIND(\'"step": "escalated"\',{Studio_Production_Job_JSON})))',
      ) + "&maxRecords=8",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  assert.match(calls[0], /step=eq\.escalated/);
});

test("idea lanes, Exception_Signature OR, and master-media FIND prefer Supabase", async () => {
  const {
    ideaLaneFromFormula,
    translateProductionRequestFormula,
    studioSideTableRead,
  } = await import("./supabase-pipeline-reads.mjs");
  assert.equal(
    ideaLaneFromFormula(
      "AND({Studio_Photo_Wait_Status}='Waiting',{Promoted_Content_Record_ID}=BLANK(),{Candidate_Status}!='On Hold')",
    ),
    "photo_waiting",
  );
  assert.equal(
    ideaLaneFromFormula(
      "AND({Test_Run_ID}=BLANK(),{Promoted_Content_Record_ID}=BLANK(),{Candidate_Status}!='On Hold',{Candidate_Status}!='Rejected',{Candidate_Status}!='Promoted')",
    ),
    "autonomous_open",
  );
  const master = translateProductionRequestFormula(
    'FIND("recMediaAsset0001",ARRAYJOIN({Studio_Master_Media_Assets}))',
  );
  assert.ok(master);
  assert.match(master, /Studio_Master_Media_Assets/);
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_PRODUCTION_REQUEST_TABLE_ID: "tblProductionRequests",
    AIRTABLE_IDEA_TABLE_ID: "tblTQapddqD47GOIG",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    await studioSideTableRead(
      env,
      "tblTQapddqD47GOIG",
      "?filterByFormula=" + encodeURIComponent(
        "AND({Studio_Photo_Wait_Status}='Waiting',{Promoted_Content_Record_ID}=BLANK(),{Candidate_Status}!='On Hold')",
      ) + "&maxRecords=10",
    );
    await studioSideTableRead(
      env,
      "Exception Recovery Messages",
      "?filterByFormula=" + encodeURIComponent(
        'OR({Exception_Signature}="PUBLICATION_RECOVERY",{Exception_Signature}="ADMIN_APPROVED_ACTION")',
      ) + "&maxRecords=10",
    );
    await studioSideTableRead(
      env,
      "tblProductionRequests",
      "?filterByFormula=" + encodeURIComponent(
        'FIND("recMediaAsset0001",ARRAYJOIN({Studio_Master_Media_Assets}))',
      ) + "&maxRecords=10",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 3);
  assert.match(calls[0], /Studio_Photo_Wait_Status=eq\.Waiting/);
  assert.match(calls[1], /exception_signature\.eq\.PUBLICATION_RECOVERY/);
  assert.match(calls[2], /Studio_Master_Media_Assets/);
});

test("profile-scoped schedule DATETIME_PARSE windows prefer Supabase", async () => {
  const {
    translateOutputSideFormula,
    studioSideTableRead,
  } = await import("./supabase-pipeline-reads.mjs");
  assert.equal(
    translateOutputSideFormula('IS_AFTER({Scheduled_Post_Date},DATETIME_PARSE("2026-01-01T00:00:00.000Z"))'),
    "scheduled_post_date.gt.2026-01-01T00%3A00%3A00.000Z",
  );
  assert.equal(
    translateOutputSideFormula('IS_BEFORE({Scheduled_Post_Date},DATETIME_PARSE("2026-12-01T00:00:00.000Z"))'),
    "scheduled_post_date.lt.2026-12-01T00%3A00%3A00.000Z",
  );
  const pid = "recProf0000000001";
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const href = String(url);
    calls.push(href);
    if (href.includes("content_profiles?")) {
      return new Response(JSON.stringify([{
        id: "uuid-profile-1",
        airtable_record_id: pid,
      }]), { status: 200 });
    }
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(
        `AND(FIND("${pid}",ARRAYJOIN({Content_Profile})&""),{Scheduled_Post_Date}!="",IS_AFTER({Scheduled_Post_Date},DATETIME_PARSE("2026-01-01T00:00:00.000Z")),IS_BEFORE({Scheduled_Post_Date},DATETIME_PARSE("2026-12-01T00:00:00.000Z")))`,
      ) + "&maxRecords=10",
    );
    const unknown = await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(
        `AND(FIND("${pid}",ARRAYJOIN({Content_Profile})&""),{Totally_Unknown_Field}="x")`,
      ) + "&maxRecords=10",
    );
    assert.equal(unknown, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 3);
  assert.match(calls[1], /scheduled_post_date\.gt\./);
  assert.match(calls[1], /scheduled_post_date\.lt\./);
  assert.match(calls[1], /content_profile_id\.eq\.uuid-profile-1/);
  assert.match(calls[2], /content_profiles\?/);
});

test("Content_Profile FIND scope and Studio_Pipeline_Open prefer Supabase", async () => {
  const {
    translateOutputSideFormula,
    studioSideTableRead,
  } = await import("./supabase-pipeline-reads.mjs");
  const open = translateOutputSideFormula("{Studio_Pipeline_Open}=1");
  assert.ok(open);
  assert.match(open, /do_not_publish\.eq\.false/);
  assert.match(open, /output_status\.neq\.Published/);
  const pid = "recProf0000000001";
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_CONTENT_TABLE_ID: "tblContentItems0001",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const href = String(url);
    calls.push(href);
    if (href.includes("content_profiles?")) {
      return new Response(JSON.stringify([{
        id: "uuid-profile-1",
        airtable_record_id: pid,
      }]), { status: 200 });
    }
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    await studioSideTableRead(
      env,
      "tblContentItems0001",
      "?filterByFormula=" + encodeURIComponent(
        `FIND("${pid}", ARRAYJOIN({Content_Profile})&"")`,
      ) + "&maxRecords=10",
    );
    await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(
        `AND(OR(FIND("${pid}", ARRAYJOIN({Content_Profile})&""),FIND("Chicago", ARRAYJOIN({Content_Profile})&"")),{Studio_Pipeline_Open}=1)`,
      ) + "&maxRecords=10",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 4);
  assert.match(calls[0], /content_profiles\?airtable_record_id=eq\.recProf0000000001/);
  assert.match(calls[1], /content_items\?/);
  assert.match(calls[1], /content_profile_id\.eq\.uuid-profile-1/);
  assert.match(calls[3], /platform_outputs\?/);
  assert.match(calls[3], /content_profile_id\.eq\.uuid-profile-1/);
  assert.match(calls[3], /do_not_publish\.eq\.false/);
});

test("OPEN and OPS Production Request list formulas prefer Supabase", async () => {
  const {
    translateProductionRequestFormula,
    studioSideTableRead,
  } = await import("./supabase-pipeline-reads.mjs");
  const open = translateProductionRequestFormula(
    'OR({Request_Status}="Draft",{Request_Status}="Ready",{Request_Status}="Submitted")',
  );
  assert.equal(open, "request_status=in.(Draft,Ready,Submitted)");
  const ops = translateProductionRequestFormula(
    'AND({Test_Run_ID}=BLANK(),{Request_Status}!="Cancelled",OR({Request_Status}="Draft",{Request_Status}="Ready",{Request_Status}="Submitted",AND({Studio_Production_Job_JSON}!="",FIND(\'"step":"done"\',{Studio_Production_Job_JSON}&\'\')=0)))',
  );
  assert.ok(ops);
  assert.match(ops, /request_status=neq\.Cancelled/);
  assert.match(ops, /request_status\.in\.\(Draft,Ready,Submitted\)/);
  assert.match(ops, /production_job->>step\.neq\.done/);
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_PRODUCTION_REQUEST_TABLE_ID: "tblProductionRequests",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    await studioSideTableRead(
      env,
      "tblProductionRequests",
      "?filterByFormula=" + encodeURIComponent(
        'OR({Request_Status}="Draft",{Request_Status}="Ready",{Request_Status}="Submitted")',
      ) + "&maxRecords=10",
    );
    await studioSideTableRead(
      env,
      "tblProductionRequests",
      "?filterByFormula=" + encodeURIComponent(
        'AND({Test_Run_ID}=BLANK(),{Request_Status}!="Cancelled",OR({Request_Status}="Draft",{Request_Status}="Ready",{Request_Status}="Submitted",AND({Studio_Production_Job_JSON}!="",FIND(\'"step":"done"\',{Studio_Production_Job_JSON}&\'\')=0)))',
      ) + "&maxRecords=10",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 2);
  assert.match(calls[0], /request_status=in\.\(Draft,Ready,Submitted\)/);
  assert.match(calls[1], /step\.neq\.done/);
});

test("PR music FIND, factory revision, Content_Item quotes, and media Music prefer Supabase", async () => {
  const {
    translateProductionRequestFormula,
    translateOutputSideFormula,
    studioSideTableRead,
    listSupabaseMediaByFormula,
  } = await import("./supabase-pipeline-reads.mjs");
  const prMusic = translateProductionRequestFormula(
    'FIND("recMusicAsset0001", ARRAYJOIN({Selected_Music_Asset}))',
  );
  assert.ok(prMusic);
  assert.match(prMusic, /Selected_Music_Asset/);
  const factory = translateProductionRequestFormula(
    'AND({Request_Status}="Draft",FIND("[factory-producer-revision id=",{Production_Notes})>0,FIND("state=pending]",{Production_Notes})>0)',
  );
  assert.ok(factory);
  assert.match(factory, /request_status=eq\.Draft/);
  assert.match(factory, /factory-producer-revision id=/);
  const factoryPromoted = translateProductionRequestFormula(
    'AND({Request_Status}="Promoted",FIND("[factory-producer-revision id=",{Production_Notes})>0,FIND("state=pending]",{Production_Notes})>0)',
  );
  assert.ok(factoryPromoted);
  assert.match(factoryPromoted, /request_status=eq\.Promoted/);
  assert.equal(
    translateOutputSideFormula("FIND('recContent0000001',ARRAYJOIN({Content_Item}))>0"),
    "content_item_airtable_id.eq.recContent0000001",
  );
  assert.equal(
    translateOutputSideFormula('FIND("recContent0000001",ARRAYJOIN({Content_Item})&"")'),
    "content_item_airtable_id.eq.recContent0000001",
  );
  assert.equal(
    translateOutputSideFormula('FIND(",101,",","&ARRAYJOIN({Content_Item})&",")>0'),
    "content_number.eq.101",
  );
  assert.match(
    translateOutputSideFormula("FIND(',recProOutput00001,',','&ARRAYJOIN({Production_Request_Output})&',')>0"),
    /production_request_output_text\.like\.\*recProOutput00001\*/,
  );
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_PRODUCTION_REQUEST_TABLE_ID: "tblProductionRequests",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
    AIRTABLE_MEDIA_TABLE_ID: "tblMediaAssets00001",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    await studioSideTableRead(
      env,
      "tblProductionRequests",
      "?filterByFormula=" + encodeURIComponent(
        'FIND("recMusicAsset0001", ARRAYJOIN({Selected_Music_Asset}))',
      ) + "&maxRecords=10",
    );
    await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(
        "FIND('recContent0000001',ARRAYJOIN({Content_Item}))>0",
      ) + "&maxRecords=10",
    );
    await listSupabaseMediaByFormula(
      env,
      "AND({Asset_Role}='Music',OR(FIND('studio/music-library',{Google Drive URL}),FIND('MUSIC-',{Studio_Transfer_ID})))",
      { limit: 10 },
    );
    const override = translateOutputSideFormula(
      'FIND("recMusicAsset0001", ARRAYJOIN({Selected_Music_Asset_Override}))',
    );
    assert.ok(override);
    assert.match(override, /Selected_Music_Asset_Override/);
    await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(
        'FIND("recMusicAsset0001", ARRAYJOIN({Selected_Music_Asset_Override}))',
      ) + "&maxRecords=10",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 4);
  assert.match(calls[0], /Selected_Music_Asset/);
  assert.match(calls[1], /content_item_airtable_id\.eq\.recContent0000001/);
  assert.match(calls[2], /asset_role=eq\.Music/);
  assert.match(calls[2], /studio\/music-library/);
  assert.match(calls[3], /Selected_Music_Asset_Override/);
});

test("Production Request Preparing/Error/Promoted list formulas prefer Supabase", async () => {
  const {
    translateProductionRequestFormula,
    studioSideTableRead,
  } = await import("./supabase-pipeline-reads.mjs");
  const preparing = translateProductionRequestFormula(
    'AND({Test_Run_ID}=BLANK(),{Studio_Variant_Status}="Preparing")',
  );
  assert.ok(preparing);
  assert.match(preparing, /variant_status=eq\.Preparing/);
  const both = translateProductionRequestFormula(
    'AND({Test_Run_ID}=BLANK(),OR({Studio_Variant_Status}="Preparing",{Studio_Variant_Status}="Error"))',
  );
  assert.ok(both);
  assert.match(both, /variant_status=in\.\(Preparing,Error\)/);
  const promoted = translateProductionRequestFormula(
    'AND({Test_Run_ID}=BLANK(),{Active}=1,{Request_Status}="Promoted",{Promoted_Content_Item}!=BLANK())',
  );
  assert.ok(promoted);
  assert.match(promoted, /promoted_content_airtable_id/);
  const master = translateProductionRequestFormula(
    "AND({Test_Run_ID}=BLANK(),{Active}=1,OR({Request_Status}='Draft',{Request_Status}='Ready',{Request_Status}='Submitted'),{Studio_Master_Asset_Status}='Ready',{Studio_Master_Asset_Count}>0)",
  );
  assert.ok(master);
  assert.match(master, /Studio_Master_Asset_Status=eq\.Ready/);
  const vibe = translateProductionRequestFormula(
    "AND({Test_Run_ID}=BLANK(),{Active}=1,OR({Request_Status}='Draft',{Request_Status}='Ready',{Request_Status}='Submitted'),{Studio_Master_Asset_Status}='Ready',{Studio_Master_Asset_Count}=1,FIND('ez-input=vibe-cut',{Production_Notes})>0)",
  );
  assert.ok(vibe);
  assert.match(vibe, /Studio_Master_Asset_Count=eq\.1/);
  assert.match(vibe, /ez-input=vibe-cut/);
  const timed = translateProductionRequestFormula(
    'AND({Test_Run_ID}=BLANK(),OR({Request_Status}="Draft",{Request_Status}="Ready"),{Studio_Output_Plan_Status}="Ready",OR({Studio_Variant_Status}="None",{Studio_Variant_Status}=BLANK()),OR(FIND("idea-vo-timeline=",{Production_Notes}),FIND("[timed-script]",{Production_Notes})))',
  );
  assert.ok(timed);
  assert.match(timed, /idea-vo-timeline=/);
  assert.match(timed, /timed-script/);
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_PRODUCTION_REQUEST_TABLE_ID: "tblProductionRequests",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    const listed = await studioSideTableRead(
      env,
      "tblProductionRequests",
      "?filterByFormula=" + encodeURIComponent(
        'AND({Test_Run_ID}=BLANK(),{Studio_Variant_Status}="Error")',
      ) + "&maxRecords=8",
    );
    assert.ok(listed);
    assert.equal(Array.isArray(listed.records), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  assert.match(calls[0], /variant_status=eq\.Error/);
});

test("failed-output census uses indexed candidate with exact FIND failure semantics", async () => {
  const {
    translateOutputSideFormula,
    homeFailureCensusOrFilter,
    listSupabaseOutputCensusPage,
  } = await import("./supabase-pipeline-reads.mjs");
  const {
    QA_HOME_FAILED_CANDIDATE_FORMULA,
    qaHomePastDueCandidateFormula,
  } = await import("./quality-agent-home-parity.mjs");
  const failed = translateOutputSideFormula(QA_HOME_FAILED_CANDIDATE_FORMULA);
  assert.ok(failed);
  assert.match(failed, /output_status\.ilike\.\*failed\*/);
  assert.match(failed, /Publish_Error_Message/);
  assert.match(failed, /YouTube_Rejection_Reason/);
  const pastDue = translateOutputSideFormula(
    qaHomePastDueCandidateFormula(Date.parse("2026-11-14T13:00:00.000Z")),
  );
  assert.ok(pastDue);
  assert.match(pastDue, /scheduled_post_date\.lt\.2026-11-14T13/);
  assert.match(pastDue, /review_status\.eq\.Approved/);
  const published = translateOutputSideFormula('{Published_At}>="2026-01-01T00:00:00.000Z"');
  assert.equal(published, "published_at.gte.2026-01-01T00%3A00%3A00.000Z");
  const created = translateOutputSideFormula(
    'IS_AFTER(CREATED_TIME(), DATETIME_PARSE("2026-11-01T00:00:00.000Z"))',
  );
  assert.equal(created, "created_at.gt.2026-11-01T00%3A00%3A00.000Z");
  const orFilter = homeFailureCensusOrFilter();
  assert.match(orFilter, /^or=\(/);
  assert.match(orFilter, /render_status\.ilike\.\*failed\*/);
  assert.match(orFilter, /YouTube_Error_Message/);
  const calls = [];
  const env = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    await listSupabaseOutputCensusPage(env, {
      limit: 50,
      offset: 0,
      filterFormula: QA_HOME_FAILED_CANDIDATE_FORMULA,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  // The legacy multi-ILIKE OR hit PostgreSQL statement_timeout (57014).
  // One indexed, database-generated candidate flag retains exact parity with
  // JS row-level recheck; no full-scan/archived-AirTable fallback is allowed.
  assert.match(calls[0], /test_run_id=is\.null&home_failure_candidate=eq\.true/);
  assert.doesNotMatch(calls[0], /or=\(|\.ilike/);
  assert.match(calls[0], /order=output_number\.asc\.nullslast,airtable_record_id\.asc/);
});

test("QA output census wraps complex, OR, and single-leaf formulas in a real PostgREST root filter", async () => {
  const { listSupabaseOutputCensusPage } = await import("./supabase-pipeline-reads.mjs");
  const { qaHomePastDueCandidateFormula } = await import("./quality-agent-home-parity.mjs");
  const cases = [
    [qaHomePastDueCandidateFormula(Date.parse("2026-11-23T03:50:00.000Z")), "scheduled_post_date.lt."],
    ['OR({Output_Status}="Published",{Output_Status}="Failed")', "or(output_status.eq.Published,output_status.eq.Failed)"],
    ['{Review_Status}="Approved"', "review_status.eq.Approved"],
  ];
  const env = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  const paths = [];
  globalThis.fetch = async (url) => {
    paths.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    for (const [formula, expected] of cases) {
      await listSupabaseOutputCensusPage(env, { limit: 100, offset: 10000, filterFormula: formula });
      const url = new URL(paths.at(-1));
      const params = url.searchParams;
      // Regression: ?and(...) is ignored by PostgREST as an unknown URL
      // parameter, silently returning all 10k outputs despite an AND filter.
      assert.ok(params.has("and"), "missing root and=(...) query parameter");
      assert.ok(params.get("and").includes(expected), "original predicate was lost");
      assert.ok(![...params.keys()].some((key) => /^(?:and|or)\(/.test(key)),
        "bare logical expression escaped into an unrecognized URL parameter");
      assert.equal(params.get("limit"), "100");
      assert.equal(params.get("offset"), "10000");
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(paths.length, cases.length);
});

test("publish reconcile/FBS UPPER FIND and schedule DATEADD prefer Supabase", async () => {
  const { translateOutputSideFormula } = await import("./supabase-pipeline-reads.mjs");
  const pub = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Do_Not_Publish}=0,{Auto_Publish_Enabled}=1,{Published_At}=BLANK(),{Output_Status}="Approved for Publishing",OR({Publish_Status}=BLANK(),{Publish_Status}="Not Ready",{Publish_Status}="Ready",{Publish_Status}="Ready to Schedule",{Publish_Status}="Ready to Publish"),OR({IG_Story_Status}=BLANK(),{IG_Story_Status}="Not Needed",{IG_Story_Status}="Ready"),OR({IG_Carousel_Status}=BLANK(),{IG_Carousel_Status}="Not Selected",{IG_Carousel_Status}="Ready for Asset Prep",{IG_Carousel_Status}="Assets Ready",{IG_Carousel_Status}="Children Processing",{IG_Carousel_Status}="Children Ready",{IG_Carousel_Status}="Parent Processing",{IG_Carousel_Status}="Parent Ready",{IG_Carousel_Status}="Publishing"),OR({TikTok_Draft_Status}=BLANK(),{TikTok_Draft_Status}="Not Selected",{TikTok_Draft_Status}="Ready for Assets",{TikTok_Draft_Status}="Waiting for Schedule"),OR({FB_Slideshow_Status}=BLANK(),{FB_Slideshow_Status}="Not Required",{FB_Slideshow_Status}="Ready to Render"),OR({FB_Publish_Status}=BLANK(),{FB_Publish_Status}="Ready for Assets"),OR({Scheduled_Post_Date}=BLANK(),IS_BEFORE({Scheduled_Post_Date},NOW())),OR({Studio_Publish_Dispatch_Count}=BLANK(),{Studio_Publish_Dispatch_Count}<8),OR({Studio_Publish_Dispatch_At}=BLANK(),DATETIME_DIFF(NOW(),{Studio_Publish_Dispatch_At},"minutes")>=6))',
  );
  assert.ok(pub);
  assert.match(pub, /publish_status/);
  assert.match(pub, /tiktok_draft_status/);
  assert.match(pub, /fb_publish_status/);
  const fbs1 = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Do_Not_Publish}=0,OR({Scheduled_Post_Date}=BLANK(),IS_BEFORE({Scheduled_Post_Date},NOW())),OR({FB_Slideshow_Status}="Ready to Render",AND({FB_Slideshow_Status}="Retry Pending",FIND("FBS1",UPPER({Publish_Error_Stage}&""))>0)))',
  );
  assert.ok(fbs1);
  assert.match(fbs1, /Publish_Error_Stage\.ilike\.\*FBS1\*/);
  const cover = translateOutputSideFormula(
    'FIND("facebook-cover=attached",{Studio_Publish_Dispatch_Note}&"")=0',
  );
  assert.ok(cover);
  assert.match(cover, /not\.like\.\*facebook-cover=attached\*/);
  const days = translateOutputSideFormula(
    'IS_BEFORE({Scheduled_Post_Date},DATEADD(NOW(),7,"days"))',
  );
  assert.ok(days);
  assert.match(days, /scheduled_post_date\.lte\./);
  const clip = translateOutputSideFormula(
    'FIND("/api/media-assets/",{Render_Clip_List_JSON}&"")>0',
  );
  assert.ok(clip);
  assert.match(clip, /render_clip_list_text\.like/);
});

test("RR1/RFR-cover/M1 leaves, R2B view, and LAST_MODIFIED_TIME prefer Supabase", async () => {
  const { translateOutputSideFormula } = await import("./supabase-pipeline-reads.mjs");
  const reads = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "supabase-pipeline-reads.mjs"),
    "utf8",
  );
  assert.match(reads, /R2B - Retry Asset Selection/);
  assert.match(reads, /OUTPUT_SIDE_FIND_FIELDS/);
  const rr1 = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Output_Status}="Ready for Review",{Review_Email_Sent_At}=BLANK(),OR({Review_Status}=BLANK(),{Review_Status}=""),OR(AND({Render_Status}="Rendered",{Final_File_URL}!=""),AND({Render_Status}="Native Photo Route",OR({Studio_Preview_URL}!="",{Thumbnail_URL}!="",{Selected_Assets_JSON}!="")),AND({Platform}="TikTok",{Studio_Output_Type}="Multi-Photo",{Composition_ID}="",{Render_Clip_List_JSON}!=""),AND({Platform}="Instagram",{Studio_Output_Type}="Carousel",{Composition_ID}="",{Selected_Assets_JSON}!=""),AND({Platform}="Facebook",{Studio_Output_Type}="Multi-Image Post",{Composition_ID}="",{Selected_Assets_JSON}!="")))',
  );
  assert.ok(rr1);
  assert.match(rr1, /Review_Email_Sent_At/);
  assert.match(rr1, /studio_preview_url/);
  assert.match(rr1, /thumbnail_url/);
  const rfr = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Production_Request_Output}!=BLANK(),{Published_At}=BLANK(),NOT({Output_Status}="Published"),NOT({Output_Status}="Approved for Publishing"),{Output_Status}="Ready for Review",{Output_ID}>=227,OR({Thumbnail_URL}="",FIND("ITEM4-VARIANT-fill-crop",{Thumbnail_URL}&""),{Output_Caption}=""))',
  );
  assert.ok(rfr);
  assert.match(rfr, /output_number\.gte\.227/);
  assert.match(rfr, /ITEM4-VARIANT-fill-crop/);
  assert.match(rfr, /output_caption/);
  const m1 = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Render_Status}="Rendering",{Remotion_Job_ID}!="",{Remotion_Status_URL}!="",{Render_Server_URL}!="",{Final_File_URL}="")',
  );
  assert.ok(m1);
  assert.match(m1, /Render_Server_URL/);
  const stale = translateOutputSideFormula(
    'IS_BEFORE(LAST_MODIFIED_TIME(), DATEADD(NOW(), -15, "minutes"))',
  );
  assert.ok(stale);
  assert.match(stale, /updated_at\.lt\./);
});

test("IG publish cadence and Scheduled_Post_Date leaves prefer Supabase", async () => {
  const { translateOutputSideFormula } = await import("./supabase-pipeline-reads.mjs");
  const ig = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),{Platform}="Instagram",{Auto_Publish_Enabled}=1,{Do_Not_Publish}=0,{Published_At}=BLANK(),OR({Publish_Status}="Ready to Schedule",{Publish_Status}="Ready to Publish",{Publish_Status}="Publishing",{IG_Story_Status}="Publishing"))',
  );
  assert.ok(ig);
  assert.match(ig, /IG_Story_Status/);
  const due = translateOutputSideFormula('IS_BEFORE({Scheduled_Post_Date},NOW())');
  assert.equal(due, "scheduled_post_date.lte.now()");
});

test("cadence R2/R3/R4 and TikTok draft Output formulas prefer Supabase", async () => {
  const { translateOutputSideFormula } = await import("./supabase-pipeline-reads.mjs");
  const r2 = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),NOT({Do_Not_Publish}),{Content_Item}!=BLANK(),{Output_Status}="Ready for Review",OR({Asset_Need_Status}="Not Needed",{Asset_Need_Status}="Fulfilled"),{Asset_Selection_Status}=BLANK(),{Render_Status}=BLANK(),{Remotion_Job_ID}=BLANK(),{Final_File_URL}="")',
  );
  assert.ok(r2);
  assert.match(r2, /do_not_publish/);
  assert.match(r2, /content_item_airtable_id/);
  assert.match(r2, /Asset_Need_Status/);
  const r3 = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),AND({Asset_Selection_Status}="Selected",{Selected_Assets_JSON}!="",{Render_Status}=BLANK(),{Format}!="Story",{Studio_Output_Type}!="Story",OR({Format}="Vertical Short Video",{Format}="Reel")))',
  );
  assert.ok(r3);
  assert.match(r3, /selected_assets_text/);
  assert.match(r3, /format\.neq\.Story/);
  const r4 = translateOutputSideFormula(
    'AND({Test_Run_ID}=BLANK(),AND({Render_Status}="Ready for Render",{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",{Render_Total_Frames}>0,{Final_File_URL}=""))',
  );
  assert.ok(r4);
  assert.match(r4, /Composition_ID/);
  assert.match(r4, /render_total_frames\.gt\.0/);
  const tt = translateOutputSideFormula('{TikTok_Draft_Status}="Ready for Delivery"');
  assert.equal(tt, "tiktok_draft_status.eq.Ready%20for%20Delivery");
  assert.match(r2, /Ready%20for%20Review/);
});

test("Watermark catalog and Studio_Transfer_ID media formulas prefer Supabase", async () => {
  const reads = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "supabase-pipeline-reads.mjs"),
    "utf8",
  );
  const views = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "../../services/pipeline-runner/supabase_views.py"),
    "utf8",
  );
  assert.match(reads, /Asset_Role\}="Watermark"/);
  assert.match(reads, /Studio_Transfer_ID/);
  assert.match(reads, /metadata->>studio_transfer_id/);
  assert.match(views, /viwf6dxUJrMx2yNoe/);
  assert.match(views, /C6 - Active Small Branding Watermark/);
});

test("AZ finished-video resume and densified Content Profiles prefer Supabase", async () => {
  const reads = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "supabase-pipeline-reads.mjs"),
    "utf8",
  );
  const wf01 = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "worker-functions-01.mjs"),
    "utf8",
  );
  const runner = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "../../services/pipeline-runner/supabase_reads.py"),
    "utf8",
  );
  assert.match(reads, /Asset_Filter_Tag: profileText\(f\("Asset_Filter_Tag"\)\)/);
  assert.match(reads, /origin=az-finished-video/);
  assert.match(wf01, /listSupabaseDeskInventoryRequests\(env, \{ kind: "inventory_az"/);
  assert.match(runner, /CONTENT_PROFILES_TABLE/);
  assert.match(runner, /content_profiles/);
});

test("Production Request Outputs and PR job packs prefer Supabase helpers", async () => {
  const reads = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "supabase-pipeline-reads.mjs"),
    "utf8",
  );
  const wf01 = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "worker-functions-01.mjs"),
    "utf8",
  );
  assert.match(reads, /listSupabaseProductionRequestOutputs/);
  assert.match(reads, /listSupabaseRequestsWithProductionJob/);
  assert.match(reads, /kind === "pro_output"/);
  assert.match(reads, /Unscoped Ready is the Supabase answer/);
  assert.match(wf01, /listSupabaseProductionRequestOutputs\(env, requestId/);
  assert.match(wf01, /Platform_Output/);
  assert.match(wf01, /supabaseHasPlatformOutputLinks/);
  assert.match(wf01, /listSupabaseRequestsWithProductionJob/);
  assert.match(wf01, /listSupabaseProductionRequestsByIds/);
});

test("Idea photo-wait/quality lanes and unfinished intake prefer Supabase helpers", async () => {
  const reads = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "supabase-pipeline-reads.mjs"),
    "utf8",
  );
  const wf03 = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "worker-functions-03.mjs"),
    "utf8",
  );
  assert.match(reads, /lane === "photo_quality"/);
  assert.match(reads, /listSupabaseUnfinishedIntakeBatches/);
  assert.match(reads, /Intake_Batch_ID: meta\.intake_batch_id/);
  assert.match(wf03, /listSupabaseIdeaLane\(env, \{ lane: "photo_waiting"/);
  assert.match(wf03, /listSupabaseIdeaLane\(env, \{ lane: "photo_quality"/);
  assert.match(wf03, /listSupabaseUnfinishedIntakeBatches/);
});

test("Output side-table translator covers YouTube rearm leaf predicates", async () => {
  const { studioSideTableRead, PLATFORM_OUTPUTS_TABLE_ID } = await import("./supabase-pipeline-reads.mjs");
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: PLATFORM_OUTPUTS_TABLE_ID,
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify([{
        airtable_record_id: "recYtOut000000001",
        platform: "YouTube",
        publish_status: "Manual Publish Required",
        do_not_publish: false,
        publish_retry_eligible: true,
        test_run_id: null,
        error_messages: { YouTube_Video_ID: "" },
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const formula = 'AND({Test_Run_ID}=BLANK(),{Platform}="YouTube",{Do_Not_Publish}=0,{Publish_Status}="Manual Publish Required",{Publish_Retry_Eligible}=1,{YouTube_Video_ID}="",OR({Publish_Next_Retry_At}=BLANK(),IS_BEFORE({Publish_Next_Retry_At},NOW())))';
    const listed = await studioSideTableRead(
      env,
      PLATFORM_OUTPUTS_TABLE_ID,
      `?filterByFormula=${encodeURIComponent(formula)}&maxRecords=3`,
    );
    assert.equal(listed.records[0].id, "recYtOut000000001");
    assert.ok(urls.some((url) => url.includes("platform.eq.YouTube")));
    assert.ok(urls.some((url) => url.includes("publish_retry_eligible.eq.true")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("YouTube manual live and rearm desk heal kinds filter from Supabase", async () => {
  const source = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "supabase-pipeline-reads.mjs"),
    "utf8",
  );
  assert.match(source, /kind === "youtube_manual_live"/);
  assert.match(source, /kind === "youtube_manual_rearm"/);
  const wf04 = await readFile(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "worker-functions-04.mjs"),
    "utf8",
  );
  assert.match(wf04, /kind: "youtube_manual_live"/);
  assert.match(wf04, /kind: "youtube_manual_rearm"/);
});

test("Make Admin Queue repair leases read and write from Supabase under write SoR", async () => {
  const { studioSideTableRead, studioSideTableCommit, MAKE_ADMIN_QUEUE_TABLE_ID } = await import(
    "./supabase-pipeline-reads.mjs"
  );
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url, init) => {
      const href = String(url);
      urls.push(href);
      const method = String(init?.method || "GET").toUpperCase();
      if (method === "POST" || method === "PATCH") {
        return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify([{
        airtable_record_id: "recLease000000001",
        command_id: "REPAIR-LEASE-1",
        action: "GET_SCENARIO",
        scenario_id: 5556716,
        status: "Processing",
        correlation_id: "run-1",
        notes: "REPAIR_LEASE_V1 lease-abc; exact resource allowlist enforced",
        request_json: { lease_id: "lease-abc", test_run_id: "run-1", scenario_id: 5556716 },
        result_json: { operations_used: 0, runs_used: 0 },
        fields: {},
        requested_at: "2026-11-13T00:00:00.000Z",
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const listed = await studioSideTableRead(
      env,
      MAKE_ADMIN_QUEUE_TABLE_ID,
      '?filterByFormula=AND({Status}="Processing",FIND("REPAIR_LEASE_V1", {Notes}&"")>0)&maxRecords=50',
    );
    assert.equal(listed.records[0].id, "recLease000000001");
    assert.equal(listed.records[0].fields.Status, "Processing");
    assert.ok(urls.some((url) => url.includes("make_admin_queue") && url.includes("status=eq.Processing")));
    const patched = await studioSideTableCommit(
      env,
      MAKE_ADMIN_QUEUE_TABLE_ID,
      "PATCH",
      "recLease000000001",
      JSON.stringify({ fields: { Status: "Succeeded", Result_JSON: "{\"state\":\"closed\"}" } }),
    );
    assert.equal(patched.ok, true);
    assert.equal(patched.records[0].fields.Status, "Succeeded");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Exception Recovery Messages and Pipeline Settings names read from Supabase side table", async () => {
  const {
    studioSideTableRead,
    createSupabaseExceptionRecoveryMessages,
    listSupabaseExceptionRecoveryMessages,
  } = await import("./supabase-pipeline-reads.mjs");
  const source = await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "supabase-pipeline-reads.mjs"), "utf8");
  assert.match(source, /table === "Pipeline Settings"/);
  assert.match(source, /Exception Recovery Messages/);
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url, init) => {
      const href = String(url);
      urls.push(href);
      if (String(init?.method || "GET").toUpperCase() === "POST") {
        return new Response(JSON.stringify([{
          airtable_record_id: "recExMsg0000000001",
          event_key: "erc:recOutput00000001:client1:administrator",
          output_record_id: "recOutput00000001",
          role: "administrator",
          message_text: "hello",
          actor: "ops@example.com",
          created_at: "2026-11-13T00:00:00.000Z",
          fields: {},
        }]), { status: 201, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify([{
        airtable_record_id: "recExMsg0000000001",
        event_key: "erc:recOutput00000001:client1:administrator",
        output_record_id: "recOutput00000001",
        role: "administrator",
        message_text: "hello",
        actor: "ops@example.com",
        created_at: "2026-11-13T00:00:00.000Z",
        fields: { Event_Key: "erc:recOutput00000001:client1:administrator" },
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const listed = await listSupabaseExceptionRecoveryMessages(env, "recOutput00000001");
    assert.equal(listed[0].fields.Role, "administrator");
    const created = await createSupabaseExceptionRecoveryMessages(env, [{
      fields: {
        Event_Key: "erc:recOutput00000001:client1:administrator",
        Output_Record_ID: "recOutput00000001",
        Role: "administrator",
        Message_Text: "hello",
        Actor: "ops@example.com",
        Created_At: "2026-11-13T00:00:00.000Z",
      },
    }]);
    assert.equal(created[0].fields.Event_Key, "erc:recOutput00000001:client1:administrator");
    const side = await studioSideTableRead(
      env,
      "Exception Recovery Messages",
      '?filterByFormula={Output_Record_ID}="recOutput00000001"&maxRecords=50',
    );
    assert.equal(side.records[0].id, "recExMsg0000000001");
    const byKey = await studioSideTableRead(
      env,
      "Exception Recovery Messages",
      '?filterByFormula={Event_Key}="erc:recOutput00000001:client1:administrator"&maxRecords=2',
    );
    assert.equal(byKey.records[0].fields.Event_Key, "erc:recOutput00000001:client1:administrator");
    assert.ok(urls.some((url) => url.includes("exception_recovery_messages")));
    assert.ok(urls.some((url) => url.includes("event_key=eq.")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Quality Agent Recovery Ledger Event_Key and reconciled lists prefer Supabase", async () => {
  const { studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify([{
        airtable_record_id: "recQaLed0000000001",
        event_key: "QA-AUTOVERIFY:recOutput00000001:reconciled_published",
        outcome: "reconciled_published",
        output_record_id: "recOutput00000001",
        fields: {
          Event_Key: "QA-AUTOVERIFY:recOutput00000001:reconciled_published",
          Outcome: "reconciled_published",
          Reconciled_At: "2026-11-14T00:00:00.000Z",
        },
        created_at: "2026-11-14T00:00:00.000Z",
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const byKey = await studioSideTableRead(
      env,
      "Quality Agent Recovery Ledger",
      '?filterByFormula={Event_Key}="QA-AUTOVERIFY:recOutput00000001:reconciled_published"&maxRecords=3',
    );
    assert.equal(byKey.records[0].id, "recQaLed0000000001");
    assert.match(urls[0], /quality_agent_recovery_events\?/);
    assert.match(urls[0], /event_key=eq\./);
    const reconciled = await studioSideTableRead(
      env,
      "Quality Agent Recovery Ledger",
      '?filterByFormula=AND({Outcome}="reconciled_published",{Reconciled_At}!="")&maxRecords=100',
    );
    assert.equal(reconciled.records[0].fields.Outcome, "reconciled_published");
    assert.ok(urls.some((url) => url.includes("outcome=eq.reconciled_published")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Idea library media scans prefer Supabase asset library under assets-read or Phase6", async () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const wf01 = await readFile(path.join(here, "worker-functions-01.mjs"), "utf8");
  const wf03 = await readFile(path.join(here, "worker-functions-03.mjs"), "utf8");
  const reads = await readFile(path.join(here, "supabase-pipeline-reads.mjs"), "utf8");
  assert.match(wf01, /listIdeaLibraryMediaRecords/);
  assert.match(wf01, /listSupabaseAssetLibraryRecords/);
  assert.match(wf01, /preferSupabaseIdeaLibraryMedia/);
  assert.match(wf03, /supabase idea photo-wait stills failed/);
  assert.match(wf03, /supabase idea scripted-short videos failed/);
  assert.match(reads, /Math\.min\(500, Number\(limit\)/);
});

test("Autonomous idea-library harvest prefers paged Supabase asset library under assets-read or Phase6", async () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const wf04 = await readFile(path.join(here, "worker-functions-06.mjs"), "utf8");
  const start = wf04.indexOf("export async function harvestAutonomousLibraryCatalog");
  const end = wf04.indexOf("/*__STUDIO_WORKER_END:harvestAutonomousLibraryCatalog__*/", start);
  const harvest = wf04.slice(start, end);
  assert.match(harvest, /listSupabaseAssetLibraryRecords/);
  assert.match(harvest, /studioAssetsReadSource\(env\) === "supabase"/);
  assert.match(harvest, /AUTONOMOUS_LIBRARY_SCAN_CAP/);
  assert.match(harvest, /pageOffset = packed\.offset/);
  assert.match(harvest, /supabase autonomous library catalog failed; falling back to Airtable/);
});

test("Production Request Outputs POST commit via studioSideTableCommit under write SoR", async () => {
  const { studioSideTableCommit } = await import("./supabase-pipeline-reads.mjs");
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  const bodies = [];
  try {
    globalThis.fetch = async (url, init) => {
      const href = String(url);
      const method = String(init?.method || "GET").toUpperCase();
      if (method === "POST" || method === "PATCH") {
        bodies.push({ href, method, body: String(init?.body || "") });
        return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
      }
      if (method === "GET" && href.includes("production_requests?")) {
        return new Response(JSON.stringify([{
          id: "8ab85c7e-11c2-4b9d-986c-0e5f6a397d01",
          airtable_record_id: "recEa6IAB5oBHvR2a",
        }]), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    };
    const created = await studioSideTableCommit(
      env,
      "Production Request Outputs",
      "POST",
      "",
      JSON.stringify({
        fields: {
          Platform: "Instagram",
          Output_Type: "Reel",
          Aspect_Ratio: "9:16",
          Enabled: true,
          Production_Request: ["recEa6IAB5oBHvR2a"],
        },
      }),
    );
    assert.equal(created.ok, true);
    assert.match(created.records[0].id, /^rec[A-Za-z0-9]{14}$/);
    assert.equal(created.records[0].fields.Platform, "Instagram");
    assert.equal(created.records[0].fields.Aspect_Ratio, "9:16");
    assert.ok(bodies.some((entry) => entry.href.includes("production_request_outputs")));
    assert.ok(bodies.some((entry) => entry.body.includes("recEa6IAB5oBHvR2a")));
    assert.ok(bodies.some((entry) => entry.body.includes("8ab85c7e-11c2-4b9d-986c-0e5f6a397d01")), "typed request FK must be persisted");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Quality Agent Recovery Ledger POST/PATCH commit via studioSideTableCommit under write SoR", async () => {
  const { studioSideTableCommit } = await import("./supabase-pipeline-reads.mjs");
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url, init) => {
      const href = String(url);
      urls.push(href);
      const method = String(init?.method || "GET").toUpperCase();
      if (method === "POST" || method === "PATCH") {
        return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify([{
        airtable_record_id: "recQaLed000000001",
        fields: {
          Event_Key: "QA-IG-STALE:recOutput00000001",
          Outcome: "pending",
        },
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const created = await studioSideTableCommit(
      env,
      "Quality Agent Recovery Ledger",
      "POST",
      "",
      JSON.stringify({ fields: { Event_Key: "QA-IG-STALE:recOutput00000001", Outcome: "healed" } }),
    );
    assert.equal(created.ok, true);
    assert.equal(created.records[0].fields.Outcome, "healed");
    assert.match(created.records[0].id, /^rec/);
    assert.ok(urls.some((url) => url.includes("quality_agent_recovery_events")));
    const patched = await studioSideTableCommit(
      env,
      "Quality Agent Recovery Ledger",
      "PATCH",
      "recQaLed000000001",
      JSON.stringify({ fields: { Outcome: "reconciled_published" } }),
    );
    assert.equal(patched.ok, true);
    assert.equal(patched.records[0].fields.Outcome, "reconciled_published");
    assert.equal(patched.records[0].fields.Event_Key, "QA-IG-STALE:recOutput00000001");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Variant queue Media_Asset and PR-scoped Ready lists read from Supabase under Phase6", async () => {
  const { studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url) => {
      const href = String(url);
      urls.push(href);
      // Depth probe must not run for scoped Ready formulas.
      assert.ok(!href.includes("offset=4999"), `unexpected Ready depth probe: ${href}`);
      return new Response(JSON.stringify([{
        airtable_record_id: "recQueue0000000001",
        status: "Ready",
        error_message: null,
        preview_error: null,
        attempt_count: 0,
        last_attempt_at: null,
        updated_at: "2026-11-13T00:00:00.000Z",
        payload: {
          transfer_id: "TQ-100",
          production_request_record_id: "recRequest0000001",
          media_asset_record_id: "recMedia000000005",
          preview_status: "Pending",
          asset_kind: "Master Original",
        },
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const byMedia = await studioSideTableRead(
      env,
      "tblBZLXPd1p2NRWRK",
      "?filterByFormula={Media_Asset_Record_ID}='recMedia000000005'&maxRecords=10",
    );
    assert.equal(byMedia.records[0].id, "recQueue0000000001");
    assert.equal(byMedia.records[0].fields.Media_Asset_Record_ID, "recMedia000000005");
    assert.ok(urls.some((url) => url.includes("media_asset_record_id")));
    urls.length = 0;
    const scopedReady = await studioSideTableRead(
      env,
      "tblBZLXPd1p2NRWRK",
      "?filterByFormula=AND({Production_Request_Record_ID}='recRequest0000001',{Transfer_Status}='Ready',{Preview_Status}='Pending')&maxRecords=100",
    );
    assert.equal(scopedReady.records[0].fields.Transfer_Status, "Ready");
    assert.equal(scopedReady.records[0].fields.Preview_Status, "Pending");
    assert.ok(urls.some((url) => url.includes("production_request_record_id")));
    urls.length = 0;
    const byTransfer = await studioSideTableRead(
      env,
      "tblBZLXPd1p2NRWRK",
      '?filterByFormula={Transfer_ID}="TQ-100"&maxRecords=3',
    );
    assert.equal(byTransfer.records[0].id, "recQueue0000000001");
    assert.ok(urls.some((url) => url.includes("transfer_id")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("OPS review, FAILED nested NOT, pre-factory clip count, autonomous open prefer Supabase", async () => {
  const {
    translateOutputSideFormula,
    ideaLaneFromFormula,
    studioSideTableRead,
  } = await import("./supabase-pipeline-reads.mjs");
  const { OPS_QUEUE_REVIEW_FORMULA } = await import("./ops-queue.mjs");
  const { FAILED_OUTPUT_FORMULA } = await import("./failed-output-monitor.mjs");
  const { PRE_FACTORY_READY_FORMULA } = await import("./pre-factory-ready-recovery.mjs");
  const autoOpen =
    "AND({Promoted_Content_Record_ID}=BLANK(),{Test_Run_ID}=BLANK(),{Candidate_Status}!='Rejected',{Candidate_Status}!='On Hold',{Candidate_Status}!='Promoted')";

  assert.equal(translateOutputSideFormula("{Do_Not_Publish}"), "do_not_publish.eq.true");
  assert.match(
    translateOutputSideFormula('NOT(AND({Output_Status}="Cancelled",{Review_Status}="Skipped"))'),
    /^not\.and\(/,
  );
  assert.ok(translateOutputSideFormula(OPS_QUEUE_REVIEW_FORMULA));
  assert.match(translateOutputSideFormula(OPS_QUEUE_REVIEW_FORMULA), /do_not_publish\.eq\.true/);
  assert.ok(translateOutputSideFormula(FAILED_OUTPUT_FORMULA));
  assert.match(translateOutputSideFormula(FAILED_OUTPUT_FORMULA), /not\.and\(/);
  assert.match(translateOutputSideFormula(FAILED_OUTPUT_FORMULA), /Manual_Fallback_Required/);
  assert.ok(translateOutputSideFormula(PRE_FACTORY_READY_FORMULA));
  assert.match(translateOutputSideFormula(PRE_FACTORY_READY_FORMULA), /selected_clip_count\.gt\.0/);
  assert.equal(ideaLaneFromFormula(autoOpen), "autonomous_open");
  const autoListen =
    "AND({Studio_Photo_Wait_Status}=BLANK(),{Promoted_Content_Record_ID}=BLANK(),{Content Items}=BLANK(),{Production Requests}=BLANK(),{Test_Run_ID}=BLANK(),OR({Candidate_Status}='Generated',{Candidate_Status}='Sent for Review'),{Production_Content_Type}=BLANK(),{Production_Carousel_Image_Mode}=BLANK(),{Production_Carousel_Slide_Count_Mode}=BLANK(),{Production_Carousel_Slide_Count}=BLANK(),{Production_Carousel_Slide_Count_Min}=BLANK(),{Production_Carousel_Slide_Count_Max}=BLANK())";
  assert.equal(ideaLaneFromFormula(autoListen), "photo_unconfigured");

  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
    AIRTABLE_IDEA_TABLE_ID: "tblTQapddqD47GOIG",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(OPS_QUEUE_REVIEW_FORMULA) + "&maxRecords=10",
    ));
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(FAILED_OUTPUT_FORMULA) + "&maxRecords=10",
    ));
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(PRE_FACTORY_READY_FORMULA) + "&maxRecords=10",
    ));
    assert.ok(await studioSideTableRead(
      env,
      "tblTQapddqD47GOIG",
      "?filterByFormula=" + encodeURIComponent(autoOpen) + "&maxRecords=10",
    ));
    assert.ok(await studioSideTableRead(
      env,
      "tblTQapddqD47GOIG",
      "?filterByFormula=" + encodeURIComponent(autoListen) + "&maxRecords=10",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 5);
  assert.match(calls[0], /platform_outputs\?/);
  assert.match(calls[0], /do_not_publish/);
  assert.match(calls[1], /platform_outputs\?/);
  assert.match(calls[1], /not\.and|Manual_Fallback/);
  assert.match(calls[2], /selected_clip_count/);
  assert.match(calls[3], /idea_candidates\?/);
  assert.match(calls[3], /status=neq\.Rejected/);
  assert.match(calls[3], /status=neq\.Promoted/);
  assert.match(calls[4], /idea_candidates\?/);
  assert.match(calls[4], /status=in\.\(Generated,Sent%20for%20Review\)/);
  assert.match(calls[4], /Studio_Photo_Wait_Status/);
  assert.match(calls[4], /Production_Content_Type/);
});

test("TikTok Draft Delivered_At and Last_Checked_At unlock TTD2/TTD3 Supabase", async () => {
  const { translateOutputSideFormula, studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const ttd3 =
    'AND({Test_Run_ID}=BLANK(),{Platform}="TikTok",{Do_Not_Publish}=0,'
    + '{TikTok_Draft_Delivered_At}!="",{TikTok_Draft_Email_Sent_At}="",'
    + '{Manual_Completion_Status}="Required",'
    + 'OR({TikTok_Draft_Status}="Draft Delivered — Manual Action Required",'
    + '{TikTok_Draft_Status}="Manual Completion Received",'
    + 'AND({TikTok_Draft_Status}="Retry Pending",FIND("TTD3",UPPER({Publish_Error_Stage}&""))>0)))';
  const ttd2Cool =
    'OR({TikTok_Draft_Last_Checked_At}=BLANK(),DATETIME_DIFF(NOW(),{TikTok_Draft_Last_Checked_At},"minutes")>=2)';
  const a3 = translateOutputSideFormula(ttd3);
  const a2 = translateOutputSideFormula(ttd2Cool);
  assert.ok(a3);
  assert.match(a3, /TikTok_Draft_Delivered_At/);
  assert.ok(a2);
  assert.match(a2, /TikTok_Draft_Last_Checked_At/);

  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(ttd3) + "&maxRecords=3",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  assert.match(calls[0], /TikTok_Draft_Delivered_At/);
});

test("TikTok Draft Email_Sent_At blank leaf unlocks approved-past-due Supabase", async () => {
  const { translateOutputSideFormula, studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const { approvedPastDueFormula } = await import("./approved-past-due-quality.mjs");
  assert.match(
    translateOutputSideFormula('{TikTok_Draft_Email_Sent_At}!=BLANK()'),
    /TikTok_Draft_Email_Sent_At/,
  );
  const pastDue = approvedPastDueFormula(Date.parse("2026-11-14T12:00:00.000Z"));
  const translated = translateOutputSideFormula(pastDue);
  assert.ok(translated);
  assert.match(translated, /TikTok_Draft_Email_Sent_At/);

  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(pastDue) + "&maxRecords=100",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  assert.match(calls[0], /platform_outputs\?/);
  assert.match(calls[0], /TikTok_Draft_Email_Sent_At/);
});

test("IG Carousel AP4R/AP5C Published_Media_ID and Error_Stage prefer Supabase", async () => {
  const { translateOutputSideFormula, studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const ap4r =
    'AND({Test_Run_ID}=BLANK(),{Platform}="Instagram",{Platform_Output_Type}="Instagram Carousel",'
    + '{Do_Not_Publish}=0,{Published_At}=BLANK(),{IG_Carousel_Status}="Publishing",'
    + '{IG_Carousel_Published_Media_ID}="",{IG_Carousel_Error_Stage}="AP4C Parent Publishing")';
  const ap5c =
    'AND({Test_Run_ID}=BLANK(),{Platform}="Instagram",{Platform_Output_Type}="Instagram Carousel",'
    + '{Do_Not_Publish}=0,{Published_At}=BLANK(),{IG_Carousel_Status}="Publishing",'
    + '{IG_Carousel_Published_Media_ID}!="",{Platform_Post_URL}="")';
  const a4 = translateOutputSideFormula(ap4r);
  const a5 = translateOutputSideFormula(ap5c);
  assert.ok(a4);
  assert.match(a4, /IG_Carousel_Published_Media_ID/);
  assert.match(a4, /IG_Carousel_Error_Stage/);
  assert.ok(a5);
  assert.match(a5, /IG_Carousel_Published_Media_ID/);

  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(ap4r) + "&maxRecords=5",
    ));
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(ap5c) + "&maxRecords=5",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 2);
  assert.match(calls[0], /IG_Carousel_Error_Stage/);
  assert.match(calls[1], /IG_Carousel_Published_Media_ID/);
});

test("YTS1 Upload_Job_ID and IG Story container/post blank leaves prefer Supabase", async () => {
  const { translateOutputSideFormula, studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const ytLight =
    'AND({Test_Run_ID}=BLANK(),{Platform}="YouTube",{Do_Not_Publish}=0,{Auto_Publish_Enabled}=1,'
    + '{Published_At}=BLANK(),{YouTube_Stage}="YT2",{YouTube_Upload_Job_ID}!="",{YouTube_Video_ID}="",'
    + 'OR({Publish_Next_Retry_At}=BLANK(),IS_BEFORE({Publish_Next_Retry_At},NOW())),'
    + 'OR({YouTube_Last_Checked_At}=BLANK(),DATETIME_DIFF(NOW(),{YouTube_Last_Checked_At},"minutes")>=2))';
  const igLight =
    'AND({Test_Run_ID}=BLANK(),{Platform}="Instagram",{Platform_Output_Type}="Instagram Story",'
    + '{Do_Not_Publish}=0,{Auto_Publish_Enabled}=1,{Published_At}=BLANK(),'
    + '{Review_Status}="Approved",{Output_Status}="Approved for Publishing",'
    + 'OR({Publish_Method}="Automated",{Publish_Method}=BLANK()),{IG_Story_Status}="Publishing",'
    + '{IG_Story_Container_ID}!="",{IG_Story_Post_ID}=BLANK(),{Platform_Post_ID}=BLANK(),'
    + '{Publish_Error_Stage}!="AP1_IGS_PUBLISHED_UNVERIFIED",'
    + 'OR({IG_Story_Last_Attempt_At}=BLANK(),DATETIME_DIFF(NOW(),{IG_Story_Last_Attempt_At},"minutes")>=6))';
  const yt = translateOutputSideFormula(ytLight);
  const ig = translateOutputSideFormula(igLight);
  assert.ok(yt);
  assert.match(yt, /YouTube_Upload_Job_ID/);
  assert.ok(ig);
  assert.match(ig, /IG_Story_Container_ID/);
  assert.match(ig, /IG_Story_Post_ID/);

  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(ytLight) + "&maxRecords=3",
    ));
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(igLight) + "&maxRecords=2",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 2);
  assert.match(calls[0], /platform_outputs\?/);
  assert.match(calls[0], /YouTube_Upload_Job_ID/);
  assert.match(calls[1], /IG_Story_Container_ID/);
});

test("YouTube quota FIND, Manual_Completion_Status, and LEN Platform_Post_ID prefer Supabase", async () => {
  const { translateOutputSideFormula, studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const { YOUTUBE_STALE_QUOTA_POLL_HEAL_FORMULA, YOUTUBE_MANUAL_LIVE_VIDEO_HEAL_FORMULA } =
    await import("./youtube-manual-publish.mjs");

  assert.match(
    translateOutputSideFormula('FIND("quota",LOWER({YouTube_Error_Message}&""))>0'),
    /YouTube_Error_Message\.ilike\.\*quota\*/,
  );
  assert.equal(
    translateOutputSideFormula('{Manual_Completion_Status}="Required"'),
    "error_messages->>Manual_Completion_Status.eq.Required",
  );
  assert.match(
    translateOutputSideFormula('LEN({Platform_Post_ID}&"")=11'),
    /Platform_Post_ID\.like\.___________/,
  );
  assert.ok(translateOutputSideFormula(YOUTUBE_STALE_QUOTA_POLL_HEAL_FORMULA));
  assert.match(translateOutputSideFormula(YOUTUBE_STALE_QUOTA_POLL_HEAL_FORMULA), /YouTube_Error_Message/);
  assert.ok(translateOutputSideFormula(YOUTUBE_MANUAL_LIVE_VIDEO_HEAL_FORMULA));
  assert.match(translateOutputSideFormula(YOUTUBE_MANUAL_LIVE_VIDEO_HEAL_FORMULA), /Manual_Completion_Status/);

  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(YOUTUBE_STALE_QUOTA_POLL_HEAL_FORMULA) + "&maxRecords=10",
    ));
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(YOUTUBE_MANUAL_LIVE_VIDEO_HEAL_FORMULA) + "&maxRecords=10",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 2);
  assert.match(calls[0], /YouTube_Error_Message/);
  assert.match(calls[1], /Manual_Completion_Status|Platform_Post_ID/);
});

test("Manual Action home list prefers Supabase", async () => {
  const { translateOutputSideFormula, studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const manual =
    'AND({Test_Run_ID}=BLANK(),{Do_Not_Publish}=0,{Output_Status}!="Published",{Output_Status}!="Skipped",{Publish_Status}!="Published",{Publish_Status}!="Published Privately",{Platform_Post_URL}=BLANK(),{Manual_Published_URL}=BLANK(),OR({Publish_Status}="Manual Publish Required",FIND("Manual Action",{TikTok_Draft_Status}&""),FIND("Manual Fallback",{TikTok_Draft_Status}&""),{Manual_Completion_Status}="Required",{Music_Status}="Manual Action Required",{Manual_Fallback_Required}=1))';
  assert.ok(translateOutputSideFormula(manual));
  assert.match(translateOutputSideFormula(manual), /Manual_Published_URL/);
  assert.match(translateOutputSideFormula(manual), /Music_Status\.eq\.Manual%20Action%20Required/);
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(manual) + "&maxRecords=10",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  assert.match(calls[0], /platform_outputs\?/);
  assert.match(calls[0], /Manual_Published_URL|Music_Status/);
});

test("Make Admin Pending and ASSET_LIBRARY list prefer Supabase", async () => {
  const {
    studioSideTableRead,
    MAKE_ADMIN_QUEUE_TABLE_ID,
    MEDIA_ASSETS_TABLE_ID,
  } = await import("./supabase-pipeline-reads.mjs");
  const asset =
    "AND(OR({Media_Class}='Image',{Media_Class}='Graphic',{Media_Class}='Video'),OR({Asset_Role}!='Music',{Asset_Role}=BLANK()),NOT(FIND('fill-crop',LOWER({Asset Name}&''))))";
  const blueprint =
    'AND({Scenario_ID}=5569495,{Action}="GET_BLUEPRINT",{Status}="Processing")';
  const updateOpen =
    'AND({Scenario_ID}=5531703,{Action}="UPDATE_BLUEPRINT",{Correlation_ID}="ITEM4-SINGLE-PARENT-P3",OR({Status}="Pending",{Status}="Queued",{Status}="Processing"))';
  const blueprintDone =
    'AND({Scenario_ID}=5531703,{Action}="GET_BLUEPRINT",{Status}="Succeeded",{Result_JSON}!=BLANK())';
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_MEDIA_TABLE_ID: MEDIA_ASSETS_TABLE_ID,
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      MAKE_ADMIN_QUEUE_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent('{Status}="Pending"') + "&maxRecords=10",
    ));
    assert.ok(await studioSideTableRead(
      env,
      MAKE_ADMIN_QUEUE_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent(blueprint) + "&maxRecords=10",
    ));
    assert.ok(await studioSideTableRead(
      env,
      MAKE_ADMIN_QUEUE_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent(updateOpen) + "&maxRecords=10",
    ));
    assert.ok(await studioSideTableRead(
      env,
      MAKE_ADMIN_QUEUE_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent(blueprintDone) + "&maxRecords=10",
    ));
    assert.ok(await studioSideTableRead(
      env,
      MEDIA_ASSETS_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent(asset) + "&maxRecords=10",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 5);
  assert.match(calls[0], /make_admin_queue\?/);
  assert.match(calls[0], /status=eq\.Pending/);
  assert.match(calls[1], /make_admin_queue\?/);
  assert.match(calls[1], /scenario_id=eq\.5569495/);
  assert.match(calls[1], /action=eq\.GET_BLUEPRINT/);
  assert.match(calls[1], /status=eq\.Processing/);
  assert.match(calls[2], /action=eq\.UPDATE_BLUEPRINT/);
  assert.match(calls[2], /correlation_id=eq\.ITEM4-SINGLE-PARENT-P3/);
  assert.match(calls[2], /status=in\.\(Pending,Queued,Processing\)/);
  assert.match(calls[3], /status=eq\.Succeeded/);
  assert.match(calls[3], /result_json=not\.is\.null/);
  assert.match(calls[3], /order=completed_at\.desc/);
  assert.match(calls[4], /media_assets\?/);
  assert.match(calls[4], /media_class=in\.\(Image,Graphic,Video\)/);
  assert.match(calls[4], /fill-crop/);
});

test("LIBRARY_CLASSIFY_PENDING and intake batch classification prefer Supabase", async () => {
  const { studioSideTableRead, MEDIA_ASSETS_TABLE_ID } = await import("./supabase-pipeline-reads.mjs");
  const { libraryClassifyPendingFormula } = await import("./asset-library.mjs");
  const asset =
    "AND(OR({Media_Class}='Image',{Media_Class}='Graphic',{Media_Class}='Video'),OR({Asset_Role}!='Music',{Asset_Role}=BLANK()),NOT(FIND('fill-crop',LOWER({Asset Name}&''))))";
  const pending = libraryClassifyPendingFormula(asset);
  const intake =
    "AND(OR({Intake_Batch_ID}=\"batch-a\",{Intake_Batch_ID}=\"batch-b\"),OR({Classification_Status}='Needs Classification',{Classification_Status}='Processing'))";
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_MEDIA_TABLE_ID: MEDIA_ASSETS_TABLE_ID,
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      MEDIA_ASSETS_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent(pending) + "&maxRecords=10",
    ));
    assert.ok(await studioSideTableRead(
      env,
      MEDIA_ASSETS_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent(intake) + "&maxRecords=10",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 2);
  assert.match(calls[0], /content_profile_airtable_id/);
  assert.match(calls[0], /Needs%20Classification|Classification%20Error/);
  assert.match(calls[1], /intake_batch_id\.eq\.batch-a/);
  assert.match(calls[1], /classification_status\.eq\.Processing/);
});

test("oversized video File_Size_MB media list prefers Supabase", async () => {
  const { studioSideTableRead, MEDIA_ASSETS_TABLE_ID } = await import("./supabase-pipeline-reads.mjs");
  const formula =
    'AND({File_Size_MB}>95.36,{Active}=1,OR({Media_Class}="Video",LEFT({MIME_Type}&"",6)="video/"),{Google Drive File ID}!="")';
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_MEDIA_TABLE_ID: MEDIA_ASSETS_TABLE_ID,
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      MEDIA_ASSETS_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent(formula) + "&maxRecords=10",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  assert.match(calls[0], /media_assets\?/);
  assert.match(calls[0], /file_size_bytes=gt\./);
  assert.match(calls[0], /media_class\.eq\.Video|mime_type\.like\.video/);
});

test("Studio_Render_Review hold TRUE/ID/Session leaves prefer Supabase", async () => {
  const { translateOutputSideFormula, studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const formula =
    'AND({Platform_Output_Type}="Instagram Reel",OR({Final_File_ID}!="",{Final_File_URL}!=""),OR({Studio_Render_Review_Hold_Active}=TRUE(),{Studio_Render_Review_Hold_ID}!="",{Studio_Render_Review_Session_ID}!=""))';
  assert.ok(translateOutputSideFormula(formula));
  assert.match(translateOutputSideFormula(formula), /Studio_Render_Review_Hold_Active\.eq\.true/);
  assert.match(translateOutputSideFormula(formula), /Studio_Render_Review_Hold_ID/);
  assert.match(translateOutputSideFormula(formula), /Studio_Render_Review_Session_ID/);
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(formula) + "&maxRecords=10",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  assert.match(calls[0], /platform_outputs\?/);
  assert.match(calls[0], /Studio_Render_Review_Hold/);
});

test("P020-2 Slide_Voiceover Ready formula prefers Supabase carousel_slides", async () => {
  const { studioSideTableRead, CAROUSEL_SLIDES_TABLE_ID } = await import("./supabase-pipeline-reads.mjs");
  const formula =
    'AND({Slide_Voiceover_Status}="Ready",{Deleted From Carousel}=0,'
    + '{Slide_Voiceover_Text}!="",{Slide_Voice_ID}!="",{Studio_Voice_Prep_Request_ID}!="")';
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([{
      airtable_record_id: "recSlideVoice00001",
      current_order: 2,
      deleted_from_carousel: false,
      voiceover: {
        status: "Ready",
        text: "hello",
        voice_id: "voice_1",
        prep_request_id: "prep_1",
      },
      fields: {},
    }]), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    const rows = await studioSideTableRead(
      env,
      CAROUSEL_SLIDES_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent(formula) + "&maxRecords=1",
    );
    assert.ok(rows);
    assert.equal(rows.records[0].id, "recSlideVoice00001");
    assert.equal(rows.records[0].fields.Slide_Voiceover_Status, "Ready");
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  assert.match(calls[0], /carousel_slides\?/);
  assert.match(calls[0], /voiceover->>status\.eq\.Ready/);
  assert.match(calls[0], /voiceover->>text/);
  assert.match(calls[0], /voiceover->>voice_id/);
  assert.match(calls[0], /voiceover->>prep_request_id/);
  assert.match(calls[0], /deleted_from_carousel/);
});

test("FB_Photo_IDs_JSON and YouTube_Privacy_Status bag leaves prefer Supabase", async () => {
  const { translateOutputSideFormula, studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const photoBlank = translateOutputSideFormula("{FB_Photo_IDs_JSON}=BLANK()");
  const photoPresent = translateOutputSideFormula('{FB_Photo_IDs_JSON}!=""');
  const privacy = translateOutputSideFormula('{YouTube_Privacy_Status}="private"');
  const privacyBlank = translateOutputSideFormula("{YouTube_Privacy_Status}=BLANK()");
  assert.ok(photoBlank);
  assert.match(photoBlank, /FB_Photo_IDs_JSON/);
  assert.ok(photoPresent);
  assert.match(photoPresent, /FB_Photo_IDs_JSON/);
  assert.ok(privacy);
  assert.match(privacy, /YouTube_Privacy_Status\.eq\.private/);
  assert.ok(privacyBlank);
  assert.match(privacyBlank, /YouTube_Privacy_Status/);

  const formula =
    'AND({Test_Run_ID}=BLANK(),{Platform}="YouTube",{YouTube_Privacy_Status}="private",{FB_Photo_IDs_JSON}=BLANK())';
  assert.ok(translateOutputSideFormula(formula));
  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: "tblrlPeboBthkplH0",
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      "tblrlPeboBthkplH0",
      "?filterByFormula=" + encodeURIComponent(formula) + "&maxRecords=3",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  assert.match(calls[0], /YouTube_Privacy_Status/);
  assert.match(calls[0], /FB_Photo_IDs_JSON/);
});

test("Content Voiceover_URL blank and Output heal Voiceover_URL prefer Supabase", async () => {
  const {
    translateContentSideFormula,
    translateOutputSideFormula,
    studioSideTableRead,
    CONTENT_ITEMS_TABLE_ID,
  } = await import("./supabase-pipeline-reads.mjs");
  const contentBlank = translateContentSideFormula("{Voiceover_URL}=BLANK()");
  const contentReady = translateContentSideFormula(
    'AND({Voiceover_Status}="Ready",{Voiceover_URL}=BLANK())',
  );
  const outputVo = translateOutputSideFormula("{Voiceover_URL}=BLANK()");
  assert.ok(contentBlank);
  assert.match(contentBlank, /extras->>Voiceover_URL/);
  assert.ok(contentReady);
  assert.match(contentReady, /voiceover_status\.eq\.Ready/);
  assert.match(contentReady, /extras->>Voiceover_URL/);
  assert.ok(outputVo);
  assert.match(outputVo, /render_heal_fields->>Voiceover_URL/);

  const calls = [];
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_CONTENT_TABLE_ID: CONTENT_ITEMS_TABLE_ID,
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return new Response(JSON.stringify([]), { status: 200 });
  };
  try {
    assert.ok(await studioSideTableRead(
      env,
      CONTENT_ITEMS_TABLE_ID,
      "?filterByFormula=" + encodeURIComponent(
        'AND({Voiceover_Status}="Ready",{Voiceover_URL}=BLANK())',
      ) + "&maxRecords=5",
    ));
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(calls.length, 1);
  assert.match(calls[0], /content_items\?/);
  assert.match(calls[0], /Voiceover_URL/);
  assert.match(calls[0], /voiceover_status/);
});

test("Insights_Next_Sync_At due and Studio_Render_Request_ID leaves prefer Supabase", async () => {
  const { translateOutputSideFormula } = await import("./supabase-pipeline-reads.mjs");
  const insights =
    'AND({Test_Run_ID}=BLANK(),{Published_At}!="",{Do_Not_Publish}=0,OR({Insights_Next_Sync_At}=BLANK(),IS_BEFORE({Insights_Next_Sync_At},NOW())))';
  const renderReq =
    'AND({Studio_Render_Request_ID}!="",{Render_Status}="Ready for Render",{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",{Render_Total_Frames}>0)';
  const insightsFilter = translateOutputSideFormula(insights);
  const renderFilter = translateOutputSideFormula(renderReq);
  assert.ok(insightsFilter);
  assert.match(insightsFilter, /Insights_Next_Sync_At/);
  assert.match(insightsFilter, /Insights_Next_Sync_At\.lte\.now\(\)/);
  assert.ok(renderFilter);
  assert.match(renderFilter, /Studio_Render_Request_ID/);
  assert.match(renderFilter, /render_status\.eq\.Ready%20for%20Render|render_status\.eq\."Ready for Render"|Ready%20for%20Render/);
});

test("QA-IG-STALE-UPLOAD formula and Asset_Selection_Next_Retry_At prefer Supabase", async () => {
  const { translateOutputSideFormula } = await import("./supabase-pipeline-reads.mjs");
  const { staleInstagramReelFormula } = await import("./qa-ig-stale-upload.mjs");
  const retry =
    "OR({Asset_Selection_Next_Retry_At}=BLANK(),IS_BEFORE({Asset_Selection_Next_Retry_At},NOW()))";
  const retryFilter = translateOutputSideFormula(retry);
  assert.ok(retryFilter);
  assert.match(retryFilter, /Asset_Selection_Next_Retry_At\.lte\.now\(\)/);
  const stale = translateOutputSideFormula(
    staleInstagramReelFormula(Date.parse("2026-11-14T12:00:00.000Z")),
  );
  assert.ok(stale);
  assert.match(stale, /Publish_Locked_By\.eq\.AP1-IG/);
  assert.match(stale, /Publish_Locked_At\.lt\./);
  assert.match(stale, /Publish_Started_At/);
  assert.match(stale, /Last_Publish_Attempt_At\.lt\./);
  assert.match(stale, /Output_Notes\.like\./);
});

test("Autonomous PR lists and published-library date/search prefer Supabase", async () => {
  const {
    translateProductionRequestFormula,
    translateOutputSideFormula,
  } = await import("./supabase-pipeline-reads.mjs");
  const {
    libraryAddedDateFilterFormula,
    publishedLibraryFilterFormula,
  } = await import("./asset-library.mjs");
  const open = translateProductionRequestFormula(
    "AND(OR({Request_Status}='Draft',{Request_Status}='Ready',{Request_Status}='Submitted'),FIND('origin=autonomous',{Production_Notes}&'')>0,{Test_Run_ID}=BLANK())",
  );
  const promoted = translateProductionRequestFormula(
    "AND({Test_Run_ID}=BLANK(),FIND('origin=autonomous',{Production_Notes}&'')>0,{Request_Status}='Promoted')",
  );
  assert.ok(open);
  assert.match(open, /request_status=in\.\(Draft,Ready,Submitted\)/);
  assert.match(open, /origin%3Dautonomous|origin=autonomous/);
  assert.ok(promoted);
  assert.match(promoted, /request_status=eq\.Promoted/);
  const date = translateOutputSideFormula(
    libraryAddedDateFilterFormula("2026-09-01", "2026-09-12", "Published_At"),
  );
  assert.ok(date);
  assert.match(date, /published_at\.gte\.2026-09-01/);
  assert.match(date, /published_at\.lt\.2026-09-13|published_at\.lt\.2026-09-12/);
  const search = translateOutputSideFormula(publishedLibraryFilterFormula("Instagram Reel"));
  assert.ok(search);
  assert.match(search, /output_title\.ilike\.\*instagram%20reel\*/);
});

test("C1 Ready for Carousel Planning view + Test_Run_ID blank prefer Supabase content", async () => {
  const {
    studioSideTableRead,
    CONTENT_ITEMS_TABLE_ID,
    CONTENT_LIST_SYNC_FIELDS,
  } = await import("./supabase-pipeline-reads.mjs");
  assert.ok(CONTENT_LIST_SYNC_FIELDS.includes("Carousel_Image_Mode"));
  assert.ok(CONTENT_LIST_SYNC_FIELDS.includes("Carousel Slides"));
  assert.ok(CONTENT_LIST_SYNC_FIELDS.includes("Do_Not_Produce"));
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_CONTENT_TABLE_ID: CONTENT_ITEMS_TABLE_ID,
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify([{
        airtable_record_id: "recContent00000001",
        content_number: 100,
        content_title: "Carousel plan",
        content_status: "Ready for Voiceover",
        extras: {
          Content_Type: "Carousel",
          Render_Status: "Not Ready",
          Carousel_Image_Mode: "Manual Upload",
          Carousel_Slide_Count: 5,
          Carousel_Target_Platforms: ["Instagram"],
        },
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const listed = await studioSideTableRead(
      env,
      CONTENT_ITEMS_TABLE_ID,
      "?view=viwT0B4SmJLL1qPlp&filterByFormula=" + encodeURIComponent("{Test_Run_ID}=BLANK()") + "&maxRecords=1",
    );
    assert.equal(listed.records[0].id, "recContent00000001");
    assert.match(urls[0], /content_items\?/);
    assert.match(urls[0], /Content_Type\.eq\.Carousel/);
    assert.match(urls[0], /Ready%20for%20Scene%20Planning/);
    const unknown = await studioSideTableRead(
      env,
      CONTENT_ITEMS_TABLE_ID,
      "?view=viwUnknownContentView0&filterByFormula=" + encodeURIComponent("{Test_Run_ID}=BLANK()") + "&maxRecords=1",
    );
    assert.equal(unknown, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("R2 Available Classified Music Assets view prefer Supabase media_assets", async () => {
  const {
    studioSideTableRead,
    MEDIA_ASSETS_TABLE_ID,
    MEDIA_SIDE_VIEW_FILTERS,
  } = await import("./supabase-pipeline-reads.mjs");
  assert.match(MEDIA_SIDE_VIEW_FILTERS.viwQl0aLMi6xP3Rdp, /media_class\.eq\.Audio/);
  assert.match(MEDIA_SIDE_VIEW_FILTERS.viwQl0aLMi6xP3Rdp, /asset_role\.eq\.Music/);
  assert.equal(
    MEDIA_SIDE_VIEW_FILTERS["R2 - Available Classified Music Assets"],
    MEDIA_SIDE_VIEW_FILTERS.viwQl0aLMi6xP3Rdp,
  );
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    AIRTABLE_MEDIA_TABLE_ID: MEDIA_ASSETS_TABLE_ID,
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify([{
        airtable_record_id: "recMediaR2m000001",
        asset_name: "Classified track",
        media_class: "Audio",
        asset_role: "Music",
        asset_status: "Available",
        active: true,
        do_not_use: false,
        google_drive_file_id: "driveR2m",
        google_drive_url: "https://drive.google.com/file/d/driveR2m",
        mime_type: "audio/mpeg",
        file_size_bytes: 2048,
        metadata: {
          classification_status: "Classified",
          rights_status: "Licensed",
        },
        created_at: "2026-11-14T00:00:00.000Z",
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const listed = await studioSideTableRead(
      env,
      MEDIA_ASSETS_TABLE_ID,
      "?view=viwQl0aLMi6xP3Rdp&maxRecords=75",
    );
    assert.equal(listed.records[0].id, "recMediaR2m000001");
    assert.match(urls[0], /media_assets\?/);
    assert.match(urls[0], /media_class\.eq\.Audio/);
    assert.match(urls[0], /asset_role\.eq\.Music/);
    assert.match(urls[0], /Classified/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("C6 Active Small Branding Watermark view prefer Supabase media_assets", async () => {
  const {
    studioSideTableRead,
    MEDIA_ASSETS_TABLE_ID,
    MEDIA_SIDE_VIEW_FILTERS,
  } = await import("./supabase-pipeline-reads.mjs");
  assert.match(MEDIA_SIDE_VIEW_FILTERS.viwokn4fYjXHScEos, /Watermark_Small/);
  assert.equal(
    MEDIA_SIDE_VIEW_FILTERS["C6 - Active Small Branding Watermark"],
    MEDIA_SIDE_VIEW_FILTERS.viwokn4fYjXHScEos,
  );
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    AIRTABLE_MEDIA_TABLE_ID: MEDIA_ASSETS_TABLE_ID,
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify([{
        airtable_record_id: "recMediaC60000001",
        asset_name: "Watermark_Small_Gold",
        media_class: "Graphic",
        asset_role: "Watermark",
        asset_status: "Available",
        active: true,
        do_not_use: false,
        google_drive_file_id: "driveC6",
        google_drive_url: "https://drive.google.com/file/d/driveC6",
        mime_type: "image/png",
        file_size_bytes: 512,
        metadata: {},
        created_at: "2026-11-14T00:00:00.000Z",
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const listed = await studioSideTableRead(
      env,
      MEDIA_ASSETS_TABLE_ID,
      "?view=viwokn4fYjXHScEos&maxRecords=1",
    );
    assert.equal(listed.records[0].id, "recMediaC60000001");
    assert.match(urls[0], /media_assets\?/);
    assert.match(urls[0], /asset_role\.eq\.Watermark/);
    assert.match(urls[0], /Watermark_Small/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("R2 Available Classified Video Assets view prefer Supabase media_assets", async () => {
  const {
    studioSideTableRead,
    MEDIA_ASSETS_TABLE_ID,
    MEDIA_SIDE_VIEW_FILTERS,
  } = await import("./supabase-pipeline-reads.mjs");
  assert.match(MEDIA_SIDE_VIEW_FILTERS.viwDawMj0aiPtSM4P, /Raw%20Footage/);
  assert.match(MEDIA_SIDE_VIEW_FILTERS.viwDawMj0aiPtSM4P, /classification_status\.eq\.Classified/);
  assert.equal(
    MEDIA_SIDE_VIEW_FILTERS["R2 - Available Classified Video Assets"],
    MEDIA_SIDE_VIEW_FILTERS.viwDawMj0aiPtSM4P,
  );
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    AIRTABLE_MEDIA_TABLE_ID: MEDIA_ASSETS_TABLE_ID,
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify([{
        airtable_record_id: "recMediaR20000001",
        asset_name: "Riverwalk clip",
        media_class: "Video",
        asset_role: "Raw Footage",
        asset_status: "Available",
        active: true,
        do_not_use: false,
        google_drive_file_id: "driveR2",
        google_drive_url: "https://drive.google.com/file/d/driveR2",
        mime_type: "video/mp4",
        file_size_bytes: 8192,
        metadata: {
          classification_status: "Classified",
          rights_status: "Owned",
        },
        created_at: "2026-11-14T00:00:00.000Z",
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const listed = await studioSideTableRead(
      env,
      MEDIA_ASSETS_TABLE_ID,
      "?view=viwDawMj0aiPtSM4P&maxRecords=75",
    );
    assert.equal(listed.records[0].id, "recMediaR20000001");
    assert.match(urls[0], /media_assets\?/);
    assert.match(urls[0], /media_class\.eq\.Video/);
    assert.match(urls[0], /Raw%20Footage/);
    assert.match(urls[0], /Classified/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("A4 orphan media view prefer Supabase media_assets", async () => {
  const {
    studioSideTableRead,
    MEDIA_ASSETS_TABLE_ID,
    MEDIA_SIDE_VIEW_FILTERS,
  } = await import("./supabase-pipeline-reads.mjs");
  assert.match(MEDIA_SIDE_VIEW_FILTERS.viwQv8PDtE8qXwMPk, /google_drive_file_id=neq\./);
  assert.equal(
    MEDIA_SIDE_VIEW_FILTERS["A4 - Check for orphaned media assets"],
    MEDIA_SIDE_VIEW_FILTERS.viwQv8PDtE8qXwMPk,
  );
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    AIRTABLE_MEDIA_TABLE_ID: MEDIA_ASSETS_TABLE_ID,
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify([{
        airtable_record_id: "recMediaA40000001",
        asset_name: "Orphan clip",
        media_class: "Video",
        asset_status: "Available",
        active: true,
        do_not_use: false,
        google_drive_file_id: "driveA4",
        google_drive_url: "https://drive.google.com/file/d/driveA4",
        mime_type: "video/mp4",
        file_size_bytes: 4096,
        metadata: {},
        created_at: "2026-11-14T00:00:00.000Z",
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const listed = await studioSideTableRead(
      env,
      MEDIA_ASSETS_TABLE_ID,
      "?view=viwQv8PDtE8qXwMPk&maxRecords=20",
    );
    assert.equal(listed.records[0].id, "recMediaA40000001");
    assert.match(urls[0], /media_assets\?/);
    assert.match(urls[0], /active\.eq\.true/);
    assert.match(urls[0], /google_drive_file_id=neq\./);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("A3 Needs Classification media view prefer Supabase media_assets", async () => {
  const {
    studioSideTableRead,
    MEDIA_ASSETS_TABLE_ID,
    MEDIA_SIDE_VIEW_FILTERS,
  } = await import("./supabase-pipeline-reads.mjs");
  assert.match(MEDIA_SIDE_VIEW_FILTERS.viwf6dxUJrMx2yNoe, /Needs%20Classification/);
  assert.match(MEDIA_SIDE_VIEW_FILTERS.viwf6dxUJrMx2yNoe, /asset_status\.eq\.Available/);
  assert.equal(
    MEDIA_SIDE_VIEW_FILTERS["A3 - Needs Classification"],
    MEDIA_SIDE_VIEW_FILTERS.viwf6dxUJrMx2yNoe,
  );
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    AIRTABLE_MEDIA_TABLE_ID: MEDIA_ASSETS_TABLE_ID,
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify([{
        airtable_record_id: "recMediaA30000001",
        asset_name: "Pier",
        media_class: "Image",
        asset_role: "Raw Photo",
        asset_status: "Available",
        active: true,
        do_not_use: false,
        google_drive_file_id: "driveA3",
        google_drive_url: "https://drive.google.com/file/d/driveA3",
        mime_type: "image/jpeg",
        file_size_bytes: 2048,
        metadata: {
          classification_status: "Needs Classification",
          drive_access_status: "Public",
        },
        created_at: "2026-11-14T00:00:00.000Z",
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const listed = await studioSideTableRead(
      env,
      MEDIA_ASSETS_TABLE_ID,
      "?view=viwf6dxUJrMx2yNoe&maxRecords=25",
    );
    assert.equal(listed.records[0].id, "recMediaA30000001");
    assert.match(urls[0], /media_assets\?/);
    assert.match(urls[0], /Needs%20Classification/);
    assert.match(urls[0], /media_class=in\.\(Video,Image,Audio,Graphic\)/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Music Media Assets view prefer Supabase media_assets", async () => {
  const {
    studioSideTableRead,
    MEDIA_ASSETS_TABLE_ID,
    MEDIA_SIDE_VIEW_FILTERS,
  } = await import("./supabase-pipeline-reads.mjs");
  assert.equal(MEDIA_SIDE_VIEW_FILTERS.viw51aAJeESaBpcL8, "media_class.eq.Audio");
  assert.equal(MEDIA_SIDE_VIEW_FILTERS.Music, "media_class.eq.Audio");
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    AIRTABLE_MEDIA_TABLE_ID: MEDIA_ASSETS_TABLE_ID,
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify([{
        airtable_record_id: "recMusic000000001",
        asset_name: "Love Nwantiti",
        media_class: "Audio",
        asset_role: "Music",
        active: true,
        do_not_use: false,
        studio_favorite: true,
        google_drive_file_id: "driveMusic1",
        google_drive_url: "https://drive.google.com/file/d/driveMusic1",
        mime_type: "audio/mpeg",
        file_extension: "mp3",
        file_size_bytes: 1024,
        metadata: {},
        created_at: "2026-11-14T00:00:00.000Z",
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const listed = await studioSideTableRead(
      env,
      MEDIA_ASSETS_TABLE_ID,
      "?view=viw51aAJeESaBpcL8&maxRecords=100",
    );
    assert.equal(listed.records[0].id, "recMusic000000001");
    assert.equal(listed.records[0].fields.Media_Class, "Audio");
    assert.match(urls[0], /media_assets\?/);
    assert.match(urls[0], /media_class\.eq\.Audio/);
    const unknown = await studioSideTableRead(
      env,
      MEDIA_ASSETS_TABLE_ID,
      "?view=viwUnknownMediaView01&maxRecords=1",
    );
    assert.equal(unknown, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("C2 Ready for AI Image Generation view + Test_Run_ID blank prefer Supabase carousel_slides", async () => {
  const {
    studioSideTableRead,
    CAROUSEL_SLIDES_TABLE_ID,
    CAROUSEL_SLIDE_COPY_FIELDS,
  } = await import("./supabase-pipeline-reads.mjs");
  assert.ok(CAROUSEL_SLIDE_COPY_FIELDS.includes("AI Prompt"));
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify([{
        airtable_record_id: "recSlideC20000001",
        current_order: 1,
        deleted_from_carousel: false,
        fields: {
          "Image Generation Mode": "Make AI Generated",
          "Review Status": "Generated",
          "AI Prompt": "gold lettering",
        },
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const listed = await studioSideTableRead(
      env,
      CAROUSEL_SLIDES_TABLE_ID,
      "?view=viwehZYNL17SAt7Pt&filterByFormula=" + encodeURIComponent("{Test_Run_ID}=BLANK()") + "&maxRecords=1",
    );
    assert.equal(listed.records[0].id, "recSlideC20000001");
    assert.match(urls[0], /carousel_slides\?/);
    assert.match(urls[0], /Make%20AI%20Generated/);
    assert.match(urls[0], /AI%20Prompt|AI Prompt/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("C2M Manual Uploads Ready view + Test_Run_ID blank prefer Supabase carousel_slides", async () => {
  const {
    studioSideTableRead,
    CAROUSEL_SLIDES_TABLE_ID,
    CAROUSEL_SLIDE_COPY_FIELDS,
  } = await import("./supabase-pipeline-reads.mjs");
  assert.ok(CAROUSEL_SLIDE_COPY_FIELDS.includes("Image Generation Mode"));
  assert.ok(CAROUSEL_SLIDE_COPY_FIELDS.includes("Manual Upload Image"));
  assert.ok(CAROUSEL_SLIDE_COPY_FIELDS.includes("Test_Run_ID"));
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      urls.push(String(url));
      return new Response(JSON.stringify([{
        airtable_record_id: "recSlide000000001",
        current_order: 1,
        deleted_from_carousel: false,
        fields: {
          "Image Generation Mode": "Manual Upload",
          "Manual Upload Processed": false,
          "Manual Upload Image": [{ url: "https://example.com/a.jpg" }],
        },
      }]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const listed = await studioSideTableRead(
      env,
      CAROUSEL_SLIDES_TABLE_ID,
      "?view=viwPm4Pyk0BEzLvyE&filterByFormula=" + encodeURIComponent("{Test_Run_ID}=BLANK()") + "&maxRecords=1",
    );
    assert.equal(listed.records[0].id, "recSlide000000001");
    assert.match(urls[0], /carousel_slides\?/);
    assert.match(urls[0], /Image%20Generation%20Mode|Image Generation Mode/);
    assert.match(urls[0], /Test_Run_ID/);
    const unknown = await studioSideTableRead(
      env,
      CAROUSEL_SLIDES_TABLE_ID,
      "?view=viwUnknownSlideView00&filterByFormula=" + encodeURIComponent("{Test_Run_ID}=BLANK()") + "&maxRecords=1",
    );
    assert.equal(unknown, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Schedule-regen LOWER(Platform) and Meta Studio_Output_Notes FIND prefer Supabase", async () => {
  const { translateOutputSideFormula, studioSideTableRead } = await import("./supabase-pipeline-reads.mjs");
  const { scheduleRegenCandidateFilterFormula } = await import("./schedule-regen-batch.mjs");
  const { META_SPAM_HELD_CANDIDATES } = await import("./meta-spam-autonomous-schedule.mjs");

  const leaf = translateOutputSideFormula('LOWER({Platform})="instagram"');
  assert.ok(leaf);
  assert.match(leaf, /platform\.ilike\.instagram/);

  const ytWindow = translateOutputSideFormula(
    'AND({YouTube_Scheduled_Publish_At}!="",IS_AFTER({YouTube_Scheduled_Publish_At},DATETIME_PARSE("2026-11-14T20:00:00.000Z")),IS_BEFORE({YouTube_Scheduled_Publish_At},DATETIME_PARSE("2026-12-14T20:00:00.000Z")))',
  );
  assert.ok(ytWindow);
  assert.match(ytWindow, /youtube_scheduled_publish_at\.gt\./);
  assert.match(ytWindow, /youtube_scheduled_publish_at\.lt\./);

  const noscope = scheduleRegenCandidateFilterFormula({
    nowMs: Date.parse("2026-11-14T20:00:00.000Z"),
    horizonDays: 30,
    platform: "Instagram",
    outputType: "Reel",
  });
  const translated = translateOutputSideFormula(noscope);
  assert.ok(translated);
  assert.match(translated, /platform\.ilike\.instagram/);
  assert.match(translated, /studio_scheduled_at/);

  const spam = translateOutputSideFormula(META_SPAM_HELD_CANDIDATES);
  assert.ok(spam);
  assert.match(spam, /Studio_Output_Notes/);

  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
    AIRTABLE_OUTPUT_TABLE_ID: "tblOutputs",
  };
  const urls = [];
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      const href = String(url);
      urls.push(href);
      if (href.includes("content_profiles")) {
        return new Response(JSON.stringify([{
          id: "uuid-profile-1",
          airtable_record_id: "recProfile0000001",
        }]), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
    };
    const formula = scheduleRegenCandidateFilterFormula({
      nowMs: Date.parse("2026-11-14T20:00:00.000Z"),
      horizonDays: 30,
      profileFormula: 'FIND("recProfile0000001",ARRAYJOIN({Content_Profile})&"")',
      platform: "Instagram",
      outputType: "Reel",
    });
    const listed = await studioSideTableRead(
      env,
      "tblOutputs",
      `?filterByFormula=${encodeURIComponent(formula)}&maxRecords=50`,
    );
    assert.ok(Array.isArray(listed.records));
    assert.ok(urls.some((url) => url.includes("platform.ilike.instagram")));
    assert.ok(urls.some((url) => url.includes("content_profile_id.eq.")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Supabase transfer queue retains original R2 source identity for Vibe master handoff", async () => {
  const source = await readFile(path.join(here, "supabase-pipeline-reads.mjs"), "utf8");
  assert.match(source, /"Source_R2_Key",\s*"Source_URL",\s*"Source_Drive_File_ID"/);
  assert.match(source, /copy\("Source_R2_Key", "source_r2_key", transferQueueText\(fields.Source_R2_Key\)\)/);
  assert.match(source, /copy\("Source_URL", "source_url", transferQueueText\(fields.Source_URL\)\)/);
  assert.match(source, /source_r2_key: "Source_R2_Key"/);
  assert.match(source, /source_url: "Source_URL"/);
});


test("Master Original queue write-through retains R2 locator without copying video bytes", async () => {
  const calls = [];
  const prior = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method || "GET", body: init?.body || "" });
    return { ok: true, async text() { return (init?.method || "GET") === "GET" ? "[]" : ""; } };
  };
  try {
    await syncAirtableTransferQueueRowToSupabase(supabaseEnv, {
      id: "recMasterQueue1",
      fields: {
        Transfer_ID: "ITEM4-MASTER-recReq-asset1",
        Asset_Kind: "Master Original",
        Transfer_Status: "Pending",
        Source_R2_Key: "studio/master-assets/recReq/asset1-video.mov",
        Source_URL: "https://media.chicagoshining.com/studio/previews/asset1.mp4",
      },
    });
    const post = calls.find(call => call.method === "POST" && call.url.includes("studio_media_transfer_queue"));
    assert.ok(post);
    const row = JSON.parse(post.body)[0];
    assert.equal(row.payload.source_r2_key, "studio/master-assets/recReq/asset1-video.mov");
    assert.equal(row.payload.source_url, "https://media.chicagoshining.com/studio/previews/asset1.mp4");
    assert.equal(row.status, "Pending");
    assert.equal(row.file_bytes, undefined);
  } finally {
    globalThis.fetch = prior;
  }
});

// Supabase 5xx stubs in one test must not leave this module's circuit open
// when the next independent test starts.
afterEach(() => resetSupabaseCircuitForTests());

test("#2965 Supabase variant mutations preserve active and newly raced runner claims",async()=>{
  const originalFetch=globalThis.fetch;
  const env={...supabaseEnv,STUDIO_PHASE6_WRITE_SOURCE:"supabase",STUDIO_WRITE_SOURCE:"supabase"};
  const record={id:"recQueue1",fields:{Transfer_Status:"Pending",Asset_Kind:"Platform Variant"}};
  let status="Processing", writes=0, urls=[];
  globalThis.fetch=async(url,init)=>{
    const method=init?.method||"GET";
    urls.push(String(url));
    if(method==="GET") return {ok:true,async text(){return JSON.stringify([{status,last_attempt_at:"2026-11-24T00:00:00Z",payload:{asset_kind:"Platform Variant",transfer_id:"tid"}}])}};
    writes++;
    assert.equal(method,"PATCH");
    return {ok:true,async text(){return "[]"}};
  };
  try{
    const held=await syncAirtableTransferQueueRowToSupabase(env,record);
    assert.equal(held.mode,"runner-claim-preserved");
    assert.equal(writes,0);
    status="Error";
    const raced=await syncAirtableTransferQueueRowToSupabase(env,record);
    assert.equal(raced.mode,"runner-claim-raced");
    assert.equal(writes,1);
    assert.ok(urls.some(u=>u.includes("status=eq.Error")&&u.includes("last_attempt_at=eq.")&&u.includes("payload=eq.")));
  }finally{globalThis.fetch=originalFetch}
});


test("#3014: catalog and library projections do not reuse a duration probe for a different Drive source", () => {
  const row = {
    airtable_record_id: "rec12345678901234", google_drive_file_id: "drive-original",
    metadata: { duration_seconds: 84.625, music_duration_probe_v1: {
      drive_file_id: "drive-original", duration_seconds: 84.625
    }}
  };
  for (const shape of [airtableShapedMusicFromSupabase, airtableShapedLibraryAssetFromSupabase]) {
    assert.equal(shape(row).fields.Duration_Seconds, 84.625);
    assert.equal(shape({...row, google_drive_file_id: "drive-replaced"}).fields.Duration_Seconds, null);
    assert.equal(shape({...row, metadata: {...row.metadata, duration_seconds: 10}}).fields.Duration_Seconds, null);
    assert.equal(shape({...row, metadata: {duration_seconds: "invalid"}}).fields.Duration_Seconds, null);
    assert.equal(shape({...row, metadata: {duration_seconds: 84.625}}).fields.Duration_Seconds, 84.625);
  }
});


test("production watchdog selects unfinished non-test requests before cap; other callers retain recent ordering", async () => {
  const { listSupabaseRequestsWithProductionJob, resetSupabaseCircuitForTests } = await import("./supabase-pipeline-reads.mjs");
  resetSupabaseCircuitForTests();
  const env = {
    STUDIO_WRITE_SOURCE: "supabase",
    STUDIO_PHASE6_WRITE_SOURCE: "supabase",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test",
  };
  const originalFetch = globalThis.fetch;
  const urls = [];
  try {
    globalThis.fetch = async (url) => {
      urls.push(new URL(String(url)));
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    };
    assert.deepEqual(await listSupabaseRequestsWithProductionJob(env, {
      limit: 100, statuses: ["Promoted", "Submitted"], unfinishedOnly: true,
      createdSince: "2026-11-22T12:48:45Z",
    }), []);
    assert.deepEqual(await listSupabaseRequestsWithProductionJob(env, { limit: 50 }), []);
    assert.equal(urls.length, 2);
    const watchdog = urls[0].searchParams;
    assert.equal(watchdog.get("request_status"), "in.(Promoted,Submitted)");
    assert.equal(watchdog.get("production_job"), "not.is.null");
    assert.equal(watchdog.get("and"), "(or(publish_status->>Test_Run_ID.is.null,publish_status->>Test_Run_ID.eq.),or(production_job->>step.is.null,production_job->>step.not.in.(done,escalated)))");
    assert.equal(watchdog.get("order"), "production_job->>updated_at.asc.nullsfirst,id.asc");
    assert.equal(watchdog.get("limit"), "100");
    assert.equal(watchdog.get("created_at"), "gte.2026-11-22T12:48:45.000Z");
    assert.equal(urls[1].searchParams.get("created_at"), null);
    assert.equal(urls[1].searchParams.get("and"), null);
    assert.equal(urls[1].searchParams.get("order"), "updated_at.desc.nullslast");
  } finally {
    globalThis.fetch = originalFetch;
    resetSupabaseCircuitForTests();
  }
});


test("independent production watchdog has a gated minute owner and does not duplicate the scheduled sweep", async () => {
  const worker = await readFile(new URL("./worker.js", import.meta.url), "utf8");
  const produce = await readFile(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  assert.match(worker, /env\.STUDIO_PRODUCE_WATCHDOG_INDEPENDENT_ENABLED !== "false"/);
  assert.match(worker, /if \(independentProduceWatchdog && collectorCron === "\* \* \* \* \*" && collectorMinute % 5 === 2\)/);
  assert.match(worker, /if \(!independentProduceWatchdog\) \{\s*try \{\s*await resumeStaleStudioProductionJobs/);
  assert.match(worker, /resumeStaleStudioProductionJobs\(env, \{\s*maxCandidates: 25,/);
  assert.match(produce, /createdSince: "2026-11-22T12:48:45Z"/);
  assert.match(produce, /ids\.slice\(offset, offset \+ candidateLimit\)/);
  assert.match(produce, /skipped: "request_no_longer_eligible"/);
  assert.match(produce, /enqueueStudioProductionJob\(env, requestId, \{ resume: isBlocked \}\)/);
  assert.match(worker, /studio_produce_watchdog_independent_enabled:/);
});

test("immutable observation validates expiry, row counts, and exact page identities",async()=>{
 const now=Date.now(), id="00000000-0000-4000-8000-000000000001",profile="recAAAAAAAAAAAAAA",record="recBBBBBBBBBBBBBB";
 const o={id,observed_at:new Date(now-1000).toISOString(),expires_at:new Date(now+899000).toISOString(),row_count:1,scope_counts:{failed:0,due:1,home:{[profile]:1}}};
 assert.equal(validateExceptionObservation(o,id,now),o);
 assert.throws(()=>validateExceptionObservation({...o,scope_counts:{...o.scope_counts,due:2}},id,now));
 assert.throws(()=>validateExceptionObservation(o,"wrong",now));
 assert.throws(()=>validateExceptionObservation(o,id,now+900000));
 const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test-secret"};
 const original=globalThis.fetch;
 let response=[{ordinal:1,output_record_id:record,payload:{airtable_record_id:record,platform:"Facebook",content_profiles:{airtable_record_id:profile}}}];
 let seen=[];
 globalThis.fetch=async url=>{seen.push(String(url));return Response.json(response);};
 try{
   const all=await listSupabaseExceptionObservationPage(env,o,{scope:"all"});
   assert.deepEqual(all.records.map(r=>r.id),[record]);assert.equal(all.offset,null);
   assert.match(seen[0],/observation_id=eq\.00000000-0000-4000-8000-000000000001/);
   await listSupabaseExceptionObservationPage(env,o,{scope:"home",profileId:profile});
   assert.match(seen[1],/home_open=eq\.true/);
   await listSupabaseExceptionObservationPage(env,o,{scope:"due"});
   assert.match(seen[2],/qa_due_candidate=eq\.true/);
   response=[];
   await assert.rejects(listSupabaseExceptionObservationPage(env,o,{scope:"due"}),/row count mismatch/);
   await assert.rejects(listSupabaseExceptionObservationPage(env,o,{scope:"home",profileId:profile}),/row count mismatch/);
   response=[{ordinal:1,output_record_id:record,payload:{airtable_record_id:profile}}];
   await assert.rejects(listSupabaseExceptionObservationPage(env,o,{scope:"all"}),/Invalid frozen observation row/);
 }finally{globalThis.fetch=original;}
});

test("#3096 overdue triage reads authoritative typed hold reason, including explicit null",async()=>{
 const saved=globalThis.fetch,calls=[];
 globalThis.fetch=async url=>{
  calls.push(String(url));
  return {ok:true,async text(){return JSON.stringify([
   {airtable_record_id:"recAAAAAAAAAAAAAA",output_number:101,publish_hold_reason:"Retained quality reason",error_messages:{Publish_Hold_Reason:"stale"}},
   {airtable_record_id:"recBBBBBBBBBBBBBB",output_number:102,publish_hold_reason:null,error_messages:{Publish_Hold_Reason:"stale released reason"}},
  ]);}};
 };
 try{
  const p=await listSupabaseDeskHealPage({SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture-only"},{kind:"approved_past_due_all",cutoffIso:"2026-11-29T22:00:00Z"});
  assert.match(calls[0],/select=[^&]*publish_hold_reason/);
  assert.equal(p.records[0].fields.Publish_Hold_Reason,"Retained quality reason");
  assert.equal(p.records[1].fields.Publish_Hold_Reason,null);
 }finally{globalThis.fetch=saved;}
});


test("production watchdog scans 25 per five-minute window and retains admission fences", async () => {
  const vm = await import("node:vm");
  const source = await readFile(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
  const start = source.indexOf("export async function resumeStaleStudioProductionJobs(");
  const end = source.indexOf("/*__STUDIO_WORKER_END:resumeStaleStudioProductionJobs__*/", start);
  assert.ok(start >= 0 && end > start);
  const rows = Array.from({length: 58}, (_, i) => ({
    id: "rec" + String(i).padStart(14, "0"),
    fields: {Request_Status:"Promoted", Test_Run_ID:""},
    job: {step:"stamp",job_id:"job-" + i,updated_at:"2020-01-01T00:00:00Z"},
  }));
  const byId = new Map(rows.map(row => [row.id,row]));
  const reads=[], calls=[];
  const paused = new Set();
  const run = vm.runInNewContext(source.slice(start,end).replace("export async function","async function")
    + "\n;resumeStaleStudioProductionJobs;",{
      studioPhase6WriteSource:()=> "supabase",
      studioSupabaseConfigured:()=>true,
      listSupabaseRequestsWithProductionJob:async()=>rows,
      f:(row,key)=>row.fields[key],
      parseStudioProductionJob:row=>row.job,
      readOpsQueueControls:async()=>({}),
      PRODUCTION_REQUEST_TABLE:"canonical-compatibility-requests",
      airtableFetch:async(_env,_table,id)=>{reads.push(id);return byId.get(id);},
      jobIsOpsPaused:()=>false,
      isProducePaused:(_controls,id)=>paused.has(id),
      studioProduceHealState:()=>({resume_count:0,max_resumes:5}),
      enqueueStudioProductionJob:async(_env,id,options)=>{
        calls.push(id);assert.equal(options.resume,false);return {payload:{accepted:true}};
      },
      console:{log(){},warn(){}},
    });
  const period = 300000, base = period * 6000000;
  const windows=[];
  for(let i=0;i<3;i++){
    reads.length=0;calls.length=0;
    const result=await run({}, {maxCandidates:25,scheduledTime:base+i*period});
    assert.equal(result.length,[25,25,8][i]);
    assert.equal(reads.length,result.length);
    assert.equal(calls.length,result.length);
    windows.push(...calls);
  }
  assert.deepEqual(windows,rows.map(row=>row.id));
  reads.length=0;calls.length=0;
  paused.add(rows[0].id);
  rows[1].fields.Test_Run_ID="test";
  const bounded=await run({}, {maxCandidates:1000,scheduledTime:base});
  assert.equal(bounded.length,25);
  assert.equal(reads.length,25);
  assert.equal(calls.length,23);
  assert.equal(bounded[0].skipped,"ops_paused");
  assert.equal(bounded[1].skipped,"request_no_longer_eligible");
  reads.length=0;
  await run({}, {scheduledTime:base});
  assert.equal(reads.length,25);
});

test("automatic existing-photo search uses bounded profile and eligibility filters before pagination; normal browse remains unchanged",async()=>{
 const calls=[],original=globalThis.fetch,profile="rec12345678901234";
 globalThis.fetch=async(url)=>{calls.push(new URL(String(url)));return {ok:true,text:async()=>JSON.stringify([])}};
 try {
  await listSupabaseAssetLibraryRecords(supabaseEnv,{profileId:profile,kind:"photo",automaticOriginalPhotos:true,searchTokens:["Chinatown","bakery"],limit:100,offset:"100"});
  const p=calls[0].searchParams;
  assert.ok(p.getAll("media_class").includes("eq.Image"));
  assert.equal(p.get("asset_role"),"eq.Raw Photo");
  assert.equal(p.get("asset_status"),"eq.Available");
  assert.equal(p.get("metadata->>classification_status"),"eq.Classified");
  assert.equal(p.get("metadata->>raw_source_eligibility"),"eq.Eligible");
  assert.equal(p.get("metadata->>content_profile_airtable_id"),"eq."+profile);
  assert.equal(p.get("google_drive_file_id"),"not.is.null");
  assert.equal(p.get("limit"),"101");assert.equal(p.get("offset"),"100");
  assert.ok(p.getAll("or").some(x=>x.includes("rights_status.ilike.Owned")));
  await listSupabaseAssetLibraryRecords(supabaseEnv,{profileId:profile,kind:"photo"});
  assert.equal(calls[1].searchParams.get("asset_role"),null);
  assert.equal(calls[1].searchParams.get("metadata->>raw_source_eligibility"),null);
  for(const options of [{profileId:""},{kind:"video"},{includeActiveHeld:true},{ids:[profile]}])
   await assert.rejects(listSupabaseAssetLibraryRecords(supabaseEnv,{profileId:profile,kind:"photo",automaticOriginalPhotos:true,...options}),/exact photo profile scope/);
  assert.equal(calls.length,2);
 }finally{globalThis.fetch=original}
});


test("Home past-due candidate scan pushes down exact typed public receipts without dropping any Home exception", async () => {
  const { listSupabaseOutputCensusPage } = await import("./supabase-pipeline-reads.mjs");
  const { qaHomePastDueCandidateFormula, QA_HOME_FAILED_CANDIDATE_FORMULA } = await import("./quality-agent-home-parity.mjs");
  const { homeApprovedExceptionKind } = await import("./profile-summary-classification.mjs");
  const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test" };
  const now=Date.parse("2026-12-17T21:25:00Z");
  const base={platform:"Facebook",review_status:"Approved",do_not_publish:false,scheduled_post_date:"2026-12-16T10:00:00Z",output_status:"Approved for Publishing",publish_status:"Ready"};
  const fixtures=[
    {...base,airtable_record_id:"rec00000000000001",published_at:"2026-12-16T10:10:00Z",platform_post_url:null},
    {...base,airtable_record_id:"rec00000000000002",published_at:null,platform_post_url:"https://example.invalid/posted"},
    {...base,airtable_record_id:"rec00000000000003",published_at:null,platform_post_url:null},
    {...base,airtable_record_id:"rec00000000000004",published_at:null,platform_post_url:""},
    {...base,airtable_record_id:"rec00000000000005",published_at:null,platform_post_url:null,publish_status:"Published"},
    {...base,airtable_record_id:"rec00000000000006",published_at:null,platform_post_url:null,publish_status:"Failed"},
  ];
  const paths=[],originalFetch=globalThis.fetch;
  globalThis.fetch=async(url)=>{
    const p=new URL(String(url)).searchParams;paths.push(p);
    const receiptFilter=p.get("published_at")==="is.null" && p.get("or")==="(platform_post_url.is.null,platform_post_url.eq.)";
    const rows=receiptFilter?fixtures.filter(r=>r.published_at===null && (r.platform_post_url===null||r.platform_post_url==="")):fixtures;
    return new Response(JSON.stringify(rows),{status:200});
  };
  const homeIds=rows=>rows.filter(({fields:f})=>homeApprovedExceptionKind({
    platform:f.Platform,review_status:f.Review_Status,do_not_publish:f.Do_Not_Publish,
    scheduled_post_date:f.Scheduled_Post_Date,output_status:f.Output_Status,publish_status:f.Publish_Status,
    published_at:f.Published_At,platform_post_url:f.Platform_Post_URL,manual_published_url:f.Manual_Published_URL,
  },now)==="approved_past_due").map(r=>r.id);
  try{
    const formula=qaHomePastDueCandidateFormula(now);
    const broad=await listSupabaseOutputCensusPage(env,{filterFormula:formula});
    const exact=await listSupabaseOutputCensusPage(env,{filterFormula:formula,homePastDueCandidatesOnly:true});
    assert.equal(paths[0].get("published_at"),null);
    assert.equal(paths[0].get("or"),null);
    assert.equal(paths[1].get("published_at"),"is.null");
    assert.equal(paths[1].get("or"),"(platform_post_url.is.null,platform_post_url.eq.)");
    assert.equal(paths[1].get("and"),paths[0].get("and"),"retain original authoritative due/formula constraints");
    assert.match(paths[0].get("select"),/error_messages:studio_home_overview_error_messages/);
    assert.doesNotMatch(paths[0].get("select"),/(?:^|,)error_messages(?:,|$)/);
    assert.match(paths[1].get("select"),/error_messages:studio_home_overview_error_messages/);
    assert.equal(exact.records.length,4);
    assert.deepEqual(homeIds(exact.records),homeIds(broad.records));
    assert.deepEqual(homeIds(exact.records),["rec00000000000003","rec00000000000004"]);
    // Failed, broad diagnostics, and full Home inventory retain the original scans.
    await listSupabaseOutputCensusPage(env,{filterFormula:QA_HOME_FAILED_CANDIDATE_FORMULA});
    assert.equal(paths.at(-1).get("home_failure_candidate"),"eq.true");
    assert.match(paths.at(-1).get("select"),/error_messages:studio_home_overview_error_messages/);
    assert.equal(paths.at(-1).get("published_at"),null);
    await listSupabaseOutputCensusPage(env,{filterFormula:"{Test_Run_ID}=BLANK()"});
    assert.match(paths.at(-1).get("select"),/error_messages:studio_home_overview_error_messages/);
    assert.doesNotMatch(paths.at(-1).get("select"),/(?:^|,)error_messages(?:,|$)/);
    assert.equal(paths.at(-1).get("published_at"),null);
    await assert.rejects(listSupabaseOutputCensusPage(env,{filterFormula:QA_HOME_FAILED_CANDIDATE_FORMULA,homePastDueCandidatesOnly:true}),/scoped to the Home past-due/);
  }finally{globalThis.fetch=originalFetch;}
});

test("only the ordinary QA Home due scan opts into typed publication receipt exclusion", async()=>{
  const worker=await readFile(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
  const start=worker.indexOf("async function loadStudioFailedOutputSnapshot(");
  const end=worker.indexOf("/*__STUDIO_WORKER_END:loadStudioFailedOutputSnapshot__*/",start);
  const source=worker.slice(start,end>start?end:worker.indexOf("\nexport ",start));
  assert.match(source,/scanOutstandingFailedOutputs\(options => pageOutputs\(\{ \.\.\.options, homePastDueCandidatesOnly: true \}\),\s*\{ filterFormula: qaHomePastDueCandidateFormula\(scanAtMs\), requireUnique: true \}\)/);
  assert.match(source,/scanOutstandingFailedOutputs\(pageOutputs,\s*\{ filterFormula: QA_HOME_FAILED_CANDIDATE_FORMULA, requireUnique: true \}\)/);
  assert.equal((source.match(/homePastDueCandidatesOnly: true/g)||[]).length,1);
  assert.match(source,/classifyQualityAgentHomeBuckets\(rows, overdueScan.records, mapOutput, scanAtMs\)/);
});

test("#2670 Idea reciprocal-link enrichment uses its canonical UUID and only request identities", async () => {
  const env = {
    STUDIO_WRITE_SOURCE:"supabase",STUDIO_PHASE6_WRITE_SOURCE:"supabase",
    SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"sb_secret_test",
  };
  const idea="recIdea0000000001",rid1="recRequest0000001",rid2="recRequest0000002";
  const uuid="00000000-0000-4000-8000-000000000001";
  const urls=[];let bag={},unavailable=false,missingUuid=false;
  const orig=globalThis.fetch;
  try {
    globalThis.fetch=async href=>{
      const u=new URL(String(href));urls.push(u);
      if(u.pathname.endsWith("/idea_candidates")){
        return Response.json([{id:missingUuid?null:uuid,airtable_record_id:idea,payload:bag,status:"Generated"}]);
      }
      assert.ok(u.pathname.endsWith("/production_requests"));
      assert.equal(u.searchParams.get("idea_candidate_id"),"eq."+uuid);
      assert.equal(u.searchParams.get("request_status"),"in.(Draft,Ready,Submitted,Promoted)");
      assert.equal(u.searchParams.get("order"),"created_at.desc.nullslast");
      assert.equal(u.searchParams.get("limit"),"40");
      if(unavailable)return Response.json({message:"unavailable"},{status:503});
      return Response.json([{airtable_record_id:rid1},{airtable_record_id:rid2}]);
    };
    const row=await studioSideTableRead(env,IDEA_CANDIDATES_TABLE_ID,idea);
    assert.deepEqual(row.fields["Production Requests"],[rid1,rid2]);
    assert.equal(urls.length,2);
    assert.ok(urls[0].searchParams.get("select").split(",").includes("id"));
    assert.equal(urls[1].searchParams.get("select"),"airtable_record_id");
    // Existing populated link is not overwritten or queried again.
    urls.length=0;bag={"Production Requests":[rid2]};
    assert.deepEqual((await studioSideTableRead(env,IDEA_CANDIDATES_TABLE_ID,idea)).fields["Production Requests"],[rid2]);
    assert.equal(urls.length,1);
    // No wider fallback on missing/unavailable canonical evidence.
    bag={};urls.length=0;missingUuid=true;
    assert.deepEqual((await studioSideTableRead(env,IDEA_CANDIDATES_TABLE_ID,idea)).fields["Production Requests"],[]);
    assert.equal(urls.length,1);
    urls.length=0;missingUuid=false;unavailable=true;
    assert.deepEqual((await studioSideTableRead(env,IDEA_CANDIDATES_TABLE_ID,idea)).fields["Production Requests"],[]);
    assert.equal(urls.length,2);
    // Explicit identity callers use the same bounded canonical ownership predicate.
    urls.length=0;unavailable=false;
    assert.deepEqual(await listSupabaseOpenProductionRequestIdsForIdea(env,idea),[rid1,rid2]);
    assert.equal(urls.length,2);
    assert.equal(urls[1].searchParams.get("select"),"airtable_record_id");
    // Full explicit native execution reads retain the full request projection.
    urls.length=0;unavailable=false;
    await listSupabaseOpenProductionRequestsForIdea(env,idea);
    assert.equal(urls.length,2);
    const select=urls[1].searchParams.get("select").split(",");
    for(const field of ["master_assets","output_plan","variant_manifest","production_job"])assert.ok(select.includes(field));
  } finally {globalThis.fetch=orig;}
});

test("#2670 exact settings reads preserve source fence and never download unrelated catalog", async()=>{
 const env={STUDIO_WRITE_SOURCE:"supabase",SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"sb_secret_test"};
 const id="recSetting0000001",calls=[];let wrong=false;
 const orig=globalThis.fetch;
 try{
   globalThis.fetch=async href=>{
     const u=new URL(String(href));calls.push(u);
     assert.ok(u.pathname.endsWith("/engagement_settings"));
     assert.equal(u.searchParams.get("airtable_record_id"),"eq."+id);
     assert.equal(u.searchParams.get("limit"),"1");
     assert.equal(u.searchParams.get("select"),"airtable_record_id,payload");
     return Response.json([{airtable_record_id:wrong?"recSetting0000002":id,payload:{Setting_Name:"test",Active:false}}]);
   };
   assert.equal((await studioSideTableRead(env,"Pipeline Settings",id)).id,id);
   assert.equal(calls[0].searchParams.get("payload->>source"),"eq.pipeline");
   assert.equal((await studioSideTableRead(env,"Engagement Settings",id)).id,id);
   assert.equal(calls[1].searchParams.get("payload->>source"),"eq.engagement");
   wrong=true;
   assert.equal(await studioSideTableRead(env,"Pipeline Settings",id),null);
   assert.equal(calls.length,3);
 }finally{globalThis.fetch=orig;}
});

 test("#2670 gateway 521 and quota 402 use the existing Supabase pressure circuit", () => {
  try {
    resetSupabaseCircuitForTests();
    assert.equal(noteSupabaseCircuitFailure(new Error("Supabase GET production_requests failed 521: upstream")), true);
    assert.equal(supabaseCircuitOpen(),false);
    assert.equal(noteSupabaseCircuitFailure(new Error("Supabase GET production_requests failed 402: quota")),true);
    assert.equal(supabaseCircuitOpen(),true);
    resetSupabaseCircuitForTests();
    assert.equal(noteSupabaseCircuitFailure(new Error("Provider failed 402: unrelated")),false);
    assert.equal(noteSupabaseCircuitFailure(new Error("Supabase GET production_requests failed 402: quota")),true);
    assert.equal(supabaseCircuitOpen(),true);
  } finally {resetSupabaseCircuitForTests();}
});

test("render preparation and queue discovery exclude bulky historical receipts without weakening exact heal reads", async () => {
  const calls=[];
  const old=globalThis.fetch;
  const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"secret"};
  globalThis.fetch=async url=>{
    calls.push(new URL(url));
    return {ok:true,async text(){return JSON.stringify([{
      airtable_record_id:"rec12345678901234",render_status:"Ready for Render",
      output_status:"In Production",output_number:41,platform:"Instagram",
      content_items:{airtable_record_id:"rec11111111111111"},
      content_profiles:{airtable_record_id:"rec22222222222222"},
      error_messages:{Composition_ID:"short",Studio_R4_Render_Claim_4403:{state:"pending"},Studio_Scoped_Mix_4324:{id:"owner"}},
      render_heal_fields:{Timing_Status:"Ready"},render_clip_list:["clip"],render_total_frames:60
    }]);}};
  };
  try {
    const queue=await listSupabaseDeskHealOutputs(env,{kind:"render_queue",limit:21,admissionOnly:true,queueDiscoveryOnly:true});
    const projection=calls.at(-1).searchParams.get("select");
    assert.match(projection,/error_messages:studio_home_overview_error_messages/);
    assert.doesNotMatch(projection,/render_heal_fields|render_clip_list|render_total_frames/);
    assert.equal(queue[0].fields.Composition_ID,"short");
    assert.equal(queue[0].fields.Studio_R4_Render_Claim_4403.state,"pending");
    assert.equal(queue[0].fields.Studio_Scoped_Mix_4324.id,"owner");
    assert.deepEqual(queue[0].fields.Content_Item,["rec11111111111111"]);
    for(const kind of ["render_queue","inprod_blank_render"]){
      const rows=await listSupabaseDeskHealOutputs(env,{kind,limit:21});
      const select=calls.at(-1).searchParams.get("select");
      assert.match(select,/error_messages:studio_home_overview_error_messages/);
      assert.match(select,/render_heal_fields,render_clip_list,output_filename,render_total_frames/);
      assert.equal(rows[0].fields.Timing_Status,"Ready");
    }
    await listSupabaseDeskHealOutputs(env,{kind:"render_failed",limit:2});
    assert.match(calls.at(-1).searchParams.get("select"),/error_messages:studio_home_overview_error_messages/);
    assert.doesNotMatch(calls.at(-1).searchParams.get("select"),/(?:^|,)error_messages(?:,|$)/);
  } finally {globalThis.fetch=old;}
});

test("recovering agent reads live active IDs only and refuses incomplete or expanded scope", async () => {
  const old=globalThis.fetch;
  const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"secret"};
  let records=[1,2,3,4].map(i=>({airtable_record_id:"rec"+String(i).padStart(14,"0")}));
  let calls=0;
  globalThis.fetch=async url=>{
    calls++;
    const q=new URL(url).searchParams;
    assert.equal(q.get("select"),"airtable_record_id");
    assert.equal(q.get("active"),"eq.true");
    assert.equal(q.get("limit"),"5");
    return {ok:true,async text(){return JSON.stringify(records);}};
  };
  try {
    assert.deepEqual(await listSupabaseRecoveryScopeIds(env,{strict:true}),records.map(r=>({id:r.airtable_record_id})));
    records.push({airtable_record_id:"rec55555555555555"});
    assert.equal(await listSupabaseRecoveryScopeIds(env),null);
    records.pop(); records[3]=records[0];
    await assert.rejects(listSupabaseRecoveryScopeIds(env,{strict:true}),/scope incomplete/);
    assert.equal(calls,3);
  } finally {globalThis.fetch=old;}
});


test("legacy Schedule Grid transfers only the displayed scalar fields and parent title", async () => {
  const oldFetch = globalThis.fetch;
  const urls = [];
  const row = {
    airtable_record_id: "recABCDEFGHIJKLMN", output_number: 919191,
    platform: "YouTube", output_title: "Output", scheduled_post_date: "2026-12-19T10:00:00Z",
    publish_status: "Ready to Publish", output_status: "Ready for Review",
    content_items: { airtable_record_id: "recABCDEFGHIJKLMO", content_number: 42, content_title: "Parent" },
  };
  globalThis.fetch = async (url) => {
    urls.push(new URL(String(url)));
    const rows = urls.length === 1 ? [{ id: "profile-uuid" }] : [row];
    return { ok: true, async text() { return JSON.stringify(rows); } };
  };
  try {
    const result = await listSupabaseScheduleGrid({
      SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test_secret",
    }, { profileAirtableId: "recProfile", startIso: "2026-12-18T00:00:00Z", endIso: "2026-12-20T00:00:00Z" });
    assert.equal(urls.length, 2);
    assert.equal(urls[1].searchParams.get("select"),
      "airtable_record_id,output_number,platform,output_title,scheduled_post_date,publish_status,output_status,content_items(airtable_record_id,content_number,content_title)");
    assert.equal(urls[1].searchParams.get("limit"), "500");
    assert.deepEqual(result, { profileMissing: false, records: [{
      id: row.airtable_record_id, output_id: 919191, platform: "YouTube", output_title: "Output",
      content_item_id: "recABCDEFGHIJKLMO", content_id: 42, content_title: "Parent",
      scheduled_post_date: row.scheduled_post_date, publish_status: row.publish_status, output_status: row.output_status,
    }] });
  } finally {
    globalThis.fetch = oldFetch;
  }
});


test("publishing monitor discovery only returns saved draft identity, not full JSON", async () => {
  const previous = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async url => {
    const query = new URL(String(url)).searchParams;
    seen.push(query);
    const projection = query.get("select");
    const rows = projection.includes("draft_publish_id") ? [
      { airtable_record_id: "recDraftOne", draft_publish_id: "draft-saved" },
      { airtable_record_id: "recDraftTwo", draft_publish_id: null },
    ] : projection === "airtable_record_id" ? [{ airtable_record_id: "recEmail" }] : [];
    return { ok: true, async text() { return JSON.stringify(rows); } };
  };
  try {
    const opts = { kind: "ttd2_processing", limit: 4, sortDirection: "asc", requireAutoPublish: true, ordinaryOnly: true, nowMs: Date.parse("2026-12-18T22:00:00Z") };
    await listSupabaseDeskHealOutputs(supabaseEnv, opts);
    const rows = await listSupabaseDeskHealOutputs(supabaseEnv, { ...opts, publishMonitorDiscoveryOnly: true });
    assert.deepEqual(rows, [
      { id: "recDraftOne", fields: { TikTok_Draft_Publish_ID: "draft-saved" } },
      { id: "recDraftTwo", fields: {} },
    ]);
    assert.equal(seen[1].get("select"), "airtable_record_id,draft_publish_id:error_messages->TikTok_Draft_Publish_ID");
    const withoutSelect = query => [...query.entries()].filter(([k]) => k !== "select");
    assert.deepEqual(withoutSelect(seen[0]), withoutSelect(seen[1]));
    const email = await listSupabaseDeskHealOutputs(supabaseEnv,
      { kind: "ttd3_email", limit: 2, sortDirection: "asc", publishMonitorDiscoveryOnly: true });
    assert.deepEqual(email, [{ id: "recEmail", fields: {} }]);
    assert.equal(seen[2].get("select"), "airtable_record_id");
    assert.equal(seen[2].get("limit"), "2");
    await assert.rejects(listSupabaseDeskHealOutputs(supabaseEnv,
      { kind: "fresh_publish_ready", publishMonitorDiscoveryOnly: true }), /Unsupported publishing monitor/);
    assert.equal(seen.length, 3);
  } finally {
    globalThis.fetch = previous;
  }
});

test("4874 ambiguous Reel mutation shortlist cannot be monopolized by held or already armed outputs", () => {
  const predicate = decodeURIComponent(deskHealOutputFilter("ig_reel_ambiguous_failed"));
  for (const required of [
    "platform=eq.Instagram", "platform_output_type=eq.Instagram Reel",
    "published_at=is.null", "platform_post_url=is.null", "do_not_publish=eq.false",
    "auto_publish_enabled=eq.true", "review_status=eq.Approved",
    "output_status=eq.Approved for Publishing", "publish_method=eq.Automated",
    "or=(publish_hold_reason.is.null,publish_hold_reason.eq.)",
    "or=(publish_retry_eligible.is.null,publish_retry_eligible.eq.true)",
    "error_messages->>Platform_Media_ID=not.is.null",
    "error_messages->>Studio_Publish_Dispatch_Note.is.null",
    "error_messages->>Studio_Publish_Dispatch_Note.not.ilike.*IG_REEL_AMBIGUOUS_RECONCILE*",
    "error_messages->>Studio_Publish_Dispatch_Note.not.ilike.*IG_REEL_AMBIGUOUS_REQUEUE*",
  ]) assert.ok(predicate.includes(required), required);
  assert.match(predicate, /Publish_Error_Message\.ilike/);
  assert.match(predicate, /Output_Notes\.ilike/);
});
