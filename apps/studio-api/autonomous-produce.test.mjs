import { readStudioWorkerSource } from "./worker-source-reader.mjs";
import assert from "node:assert/strict";
import test from "node:test";

import {
  autonomousInWindow,
  autonomousIncomingMediaIds,
  isDerivedLibraryStillName,
  autonomousMasterMediaIds,
  autonomousPlanOverrides,
  autonomousItem4Platforms,
  autonomousCanonicalContentType,
  autonomousPlanExtras,
  autonomousDefaultVoiceoverSeconds,
  autonomousDefaultVoiceoverTailSeconds,
  AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID,
  AUTONOMOUS_DEFAULT_VOICEOVER_TAIL_SECONDS,
  AUTONOMOUS_IDEA_CREATED_FIELD,
  AUTONOMOUS_CITY_CREATE_ATTEMPTS,
  AUTONOMOUS_CITY_CREATE_MS,
  AUTONOMOUS_IDEAS_PER_HOUR,
  AUTONOMOUS_HOUR_ASSET_DRAIN,
  AUTONOMOUS_OPEN_IDEAS_CAP,
  AUTONOMOUS_SCHEDULED_SKIP_ABOVE,
  AUTONOMOUS_SCHEDULED_TARGET,
  autonomousOpenIdeasAtCap,
  autonomousOpenIdeasCreateBudget,
  autonomousOpenIdeasRoom,
  listAutonomousResumeDrafts,
  pickAutonomousMusicAssetId,
  pickNarrationVoiceFromProfiles,
  resolveRequiredProfileNarrationVoice,
  resolveProductionNarrationVoice,
  resolveAutonomousNarrationVoice,
  autonomousRunIsBusy,
  autonomousSlot,
  autonomousAtTopOfHour,
  autonomousClockForCron,
  autonomousRefillSlot,
  autonomousSlotAlreadyClaimed,
  autonomousScheduledBand,
  autonomousScheduledTotal,
  autonomousPipelineLoadTotal,
  autonomousProfileNeedsScheduledRefill,
  autonomousProfileHourOpen,
  autonomousScheduledDeficit,
  mergeAutonomousHourProgress,
  autonomousRefillScoresFromOverview,
  autonomousProfilesNeedingRefill,
  pickAutonomousRefillProfile,
  isAutonomousOrigin,
  autonomousRequestNeedsContinue,
  firstAutonomousResumeDraft,
  productionNotesRevisionOpen,
  autonomousErrorIsFactoryRevision,
  autonomousRevisionLockReset,
  dailyIdeaProduceHasStarted,
  dailyIdeasReadyToProduce,
  stampAutonomousOrigin,
  isAutonomousResumeDeferred,
  stampAutonomousResumeDeferred,
  clearAutonomousResumeDeferred,
  shouldClearAutonomousResumeDeferred,
  photoReadySlaOverdue,
  PHOTO_READY_SLA_MS,
  autonomousProduceJobInFlight,
  autonomousWaitingIsStale,
  autonomousPreparingIsStale,
  extractJsonObject,
  mapYoutubeSearchItems,
  observationIsRecent,
  parseAutonomousLastRun,
  parseAutonomousPick,
  parseAutonomousNotedMediaIds,
  parseRssItemTitles,
  summarizeObservations,
  autonomousIdeaConflictsOccupied,
  AUTONOMOUS_RELATED_STILL_MAX,
  AUTONOMOUS_RELATED_STILL_MIN,
  autonomousUnusedLibraryAssets,
  autonomousPlaceSubjects,
  buildAutonomousPickerPrompt,
  completeRelatedStillPick,
  parseAutonomousLinkedMediaIds,
  autonomousProfileHarvestOrder,
  pickAutonomousEnabledProfile,
  pickRelatedUnusedStillCluster,
  planAutonomousHourIdeas,
  summarizeUnusedLibraryOverview,
  autonomousClusterConflictsOccupied,
  autonomousPreferredSubject,
  collectAutonomousOccupiedFromIdeas,
  collectAutonomousTopicCollisions,
  mapAutonomousOccupiedRequest,
  mergeAutonomousOccupied,
  filterAutonomousOccupiedForProfile,
  autonomousPickUsesFreshMedia,
  autonomousYoutubeQueriesForTheme,
} from "./autonomous-produce.mjs";

test("music pool picks only from profile subset and falls back", () => {
  assert.equal(pickAutonomousMusicAssetId([], AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID), AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID);
  assert.equal(pickAutonomousMusicAssetId(["not-a-rec"], AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID), AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID);
  const pool = ["recAAAAAAAAAAAAAA", "recBBBBBBBBBBBBBB"];
  assert.equal(pickAutonomousMusicAssetId(pool, AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID, () => 0), "recAAAAAAAAAAAAAA");
  assert.equal(pickAutonomousMusicAssetId(pool, AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID, () => 0.99), "recBBBBBBBBBBBBBB");
  assert.equal(
    pickAutonomousMusicAssetId(["recAAAAAAAAAAAAAA", "recAAAAAAAAAAAAAA", "bad"], AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID, () => 0.4),
    "recAAAAAAAAAAAAAA",
  );
});

test("narration voice requires exact profile default", () => {
  assert.deepEqual(
    resolveAutonomousNarrationVoice(
      { default_narration_voice_id: "voice-1", default_narration_voice_name: "Nova" },
      { voice_id: "xVQH621DS3eyBYrseRt5", voice_name: "Kate" },
    ),
    { voice_id: "voice-1", voice_name: "Nova" },
  );
  assert.deepEqual(
    resolveAutonomousNarrationVoice(
      { Default_Narration_Voice_ID: "voice-2" },
      { voice_id: "xVQH621DS3eyBYrseRt5", voice_name: "Kate" },
    ),
    { voice_id: "voice-2", voice_name: "voice-2" },
  );
  assert.deepEqual(
    resolveAutonomousNarrationVoice(
      {
        default_narration_voice_id: "6F5Zhi321D3Oq7v1oNT4",
        default_narration_voice_name: "Hank - Deep and Engaging Narrator",
      },
      { voice_id: "xVQH621DS3eyBYrseRt5", voice_name: "Kate" },
    ),
    {
      voice_id: "6F5Zhi321D3Oq7v1oNT4",
      voice_name: "Hank - Deep and Engaging Narrator",
    },
  );
  assert.throws(
    () => resolveAutonomousNarrationVoice({}, { voice_id: "global", voice_name: "Kate" }),
    /no configured default/,
  );
});

test("missing or ambiguous profile never yields to working profile", () => {
  assert.throws(() => pickNarrationVoiceFromProfiles([{}, {default_narration_voice_id: "wrong-profile"}]), /Exactly one/);
  assert.throws(() => pickNarrationVoiceFromProfiles([{}], {voice_id: "global"}), /no configured default/);
  assert.throws(() => pickNarrationVoiceFromProfiles([]), /Exactly one/);
  assert.deepEqual(pickNarrationVoiceFromProfiles([{default_narration_voice_id: "exact"}]),
    {voice_id: "exact", voice_name: "exact"});
});

test("Chicago 8am and 4pm are autonomous windows", () => {
  assert.equal(autonomousInWindow({ hour: 8 }), true);
  assert.equal(autonomousInWindow({ hour: 16 }), true);
  assert.equal(autonomousInWindow({ hour: 1 }), false);
  assert.equal(autonomousInWindow({ hour: 13 }, "0 13 * * *"), true);
});

test("slot keys are once per morning and afternoon", () => {
  assert.equal(autonomousSlot({ date: "2026-08-30", hour: 8 }), "2026-08-30:am");
  assert.equal(autonomousSlot({ date: "2026-08-30", hour: 16 }), "2026-08-30:pm");
  assert.equal(autonomousSlot({ date: "2026-08-30", hour: 9 }), null);
  assert.equal(autonomousRunIsBusy({ status: "picking", at: "2026-08-30T13:27:00Z" }, Date.parse("2026-08-30T13:27:14Z")), true);
  assert.equal(autonomousRunIsBusy({ status: "reset" }), false);
  assert.equal(autonomousSlotAlreadyClaimed({ slot: "2026-08-30:am", status: "waiting_variants" }, "2026-08-30:am"), false);
  assert.equal(autonomousSlotAlreadyClaimed({ slot: "2026-08-30:am", status: "awaiting_i4" }, "2026-08-30:am"), false);
  assert.equal(autonomousSlotAlreadyClaimed({ slot: "2026-08-30:am", status: "reset" }, "2026-08-30:am"), false);
  assert.equal(autonomousSlotAlreadyClaimed({
    slot: "2026-09-07:pm",
    status: "skipped",
    idea_id: "recdGHU0uHq3ktPje",
    skip_reason: "variants_still_preparing",
  }, "2026-09-07:pm"), false);
  assert.equal(autonomousSlotAlreadyClaimed({
    slot: "2026-09-07:pm",
    status: "skipped",
    skip_reason: "no_library_stills",
  }, "2026-09-07:pm"), false);
  assert.equal(autonomousSlotAlreadyClaimed({
    slot: "2026-08-30:am",
    status: "producing",
    hour_complete: true,
  }, "2026-08-30:am"), true);
});

test("open ideas cap is 100 and hour drain advances asset-ready drafts", () => {
  assert.equal(AUTONOMOUS_OPEN_IDEAS_CAP, 100);
  assert.equal(AUTONOMOUS_HOUR_ASSET_DRAIN, 20);
  assert.equal(autonomousOpenIdeasRoom(0), 100);
  assert.equal(autonomousOpenIdeasRoom(19), 81);
  assert.equal(autonomousOpenIdeasRoom(20), 80);
  assert.equal(autonomousOpenIdeasRoom(200), 0);
  assert.equal(autonomousOpenIdeasAtCap(19), false);
  assert.equal(autonomousOpenIdeasAtCap(20), false);
  assert.equal(autonomousOpenIdeasAtCap(74), false);
  assert.equal(autonomousOpenIdeasCreateBudget(15, 0), 85);
  assert.equal(autonomousOpenIdeasCreateBudget(15, 5), 80);
  assert.equal(autonomousOpenIdeasCreateBudget(20, 0), 80);
  assert.equal(autonomousOpenIdeasCreateBudget(10, 3), 87);
  const drafts = Array.from({ length: 25 }, (_, index) => ({
    notes: "origin=autonomous",
    profile_id: "recChi",
    variant_status: "Ready",
    requestRecord: { id: `recDraft${String(index).padStart(10, "0")}` },
  }));
  const batch = listAutonomousResumeDrafts(drafts, ["recChi"], { limit: AUTONOMOUS_HOUR_ASSET_DRAIN });
  assert.equal(batch.length, 20);
  assert.equal(batch[0].requestRecord.id, "recDraft0000000000");
  assert.equal(batch[19].requestRecord.id, "recDraft0000000019");
});

test("hourly refill creates up to 10 ideas under 1,000 and skips above 1,009", () => {
  assert.equal(AUTONOMOUS_SCHEDULED_TARGET, 1000);
  assert.equal(AUTONOMOUS_SCHEDULED_SKIP_ABOVE, 1009);
  assert.equal(AUTONOMOUS_IDEAS_PER_HOUR, 10);
  assert.equal(AUTONOMOUS_CITY_CREATE_MS, 180000);
  assert.equal(AUTONOMOUS_CITY_CREATE_ATTEMPTS, 40);
  assert.equal(autonomousAtTopOfHour({ date: "2026-10-14", hour: 9, minute: 0 }), true);
  assert.equal(autonomousAtTopOfHour({ date: "2026-10-14", hour: 9, minute: 5 }), false);
  assert.equal(autonomousAtTopOfHour({ date: "2026-10-14", hour: 9, minute: 30 }), false);
  assert.equal(autonomousAtTopOfHour({ date: "2026-10-14", hour: 9 }), false);
  const cronClock = autonomousClockForCron({ date: "2026-10-14", hour: 17, minute: 12 }, 0);
  assert.equal(cronClock.minute, 0);
  assert.equal(cronClock.hour, 17);
  assert.equal(autonomousAtTopOfHour(cronClock), true);
  assert.equal(autonomousClockForCron({ date: "2026-10-14", hour: 17, minute: 4 }).minute, 4);
  assert.equal(autonomousClockForCron({ date: "2026-10-14", hour: 17, minute: 4 }, "nope").minute, 4);
  assert.equal(autonomousRefillSlot({ date: "2026-10-14", hour: 9 }), "2026-10-14:h09");
  assert.equal(autonomousRefillSlot({ date: "2026-10-14", hour: 16 }), "2026-10-14:h16");
  assert.equal(autonomousRefillSlot({ date: "2026-10-14", hour: 0 }), "2026-10-14:h00");
  assert.equal(autonomousRefillSlot({ hour: 9 }), null);
  assert.equal(
    autonomousScheduledTotal({ Facebook: 14, Instagram: 20, TikTok: 17, YouTube: 16 }),
    67,
  );
  assert.equal(autonomousScheduledTotal({ Facebook: 14, Instagram: 20 }), 34);
  assert.equal(autonomousScheduledBand(67), "refill");
  assert.equal(autonomousScheduledBand(999), "refill");
  assert.equal(autonomousScheduledBand(1000), "hold");
  assert.equal(autonomousScheduledBand(1009), "hold");
  assert.equal(autonomousScheduledBand(1010), "skip");
  assert.equal(autonomousPipelineLoadTotal(67, 140), 207);
  assert.equal(autonomousPipelineLoadTotal(199, 1), 200);
  assert.equal(autonomousProfileNeedsScheduledRefill(67, 0), true);
  assert.equal(autonomousProfileNeedsScheduledRefill(500, 0), true);
  assert.equal(autonomousProfileNeedsScheduledRefill(1000, 0), false);
  assert.equal(autonomousProfileNeedsScheduledRefill(1009, 0), false);
  assert.equal(autonomousProfileNeedsScheduledRefill(1010, 0), false);
  assert.equal(autonomousProfileNeedsScheduledRefill(67, 440), true);
  assert.equal(autonomousProfileNeedsScheduledRefill(999, 0), true);
  assert.equal(autonomousProfileNeedsScheduledRefill(150, 360), true);
  assert.equal(autonomousScheduledDeficit(67, 0), 933);
  assert.equal(autonomousScheduledDeficit(67, 440), 493);
  assert.equal(autonomousScheduledDeficit(150, 20), 830);
  assert.equal(autonomousScheduledDeficit(1010, 0), 0);
  const slot = "2026-10-14:h09";
  const oneIdea = {
    slot,
    status: "producing",
    idea_id: "recIdea0000000001",
    ideas_by_profile: { recChi: 1 },
  };
  assert.equal(autonomousSlotAlreadyClaimed(oneIdea, slot), false);
  assert.equal(autonomousSlotAlreadyClaimed(oneIdea, slot, ["recChi"]), false);
  assert.equal(autonomousProfileHourOpen(oneIdea, slot, "recChi"), true);
  const fullHour = {
    slot,
    status: "producing",
    ideas_by_profile: { recChi: 10, recLA: 9 },
  };
  assert.equal(autonomousProfileHourOpen(fullHour, slot, "recChi"), false);
  assert.equal(autonomousProfileHourOpen(fullHour, slot, "recLA"), true);
  assert.equal(autonomousSlotAlreadyClaimed(fullHour, slot, ["recChi"]), true);
  assert.equal(autonomousSlotAlreadyClaimed(fullHour, slot, ["recChi", "recLA"]), false);
  assert.equal(autonomousSlotAlreadyClaimed({
    slot,
    status: "skipped",
    skip_reason: "scheduled_target_met",
  }, slot), false);
  const kept = mergeAutonomousHourProgress(fullHour, {
    status: "reset",
    slot: null,
    idea_id: null,
    skip_reason: "prior_job_done_advance_fifo",
  });
  assert.equal(kept.slot, slot);
  assert.equal(kept.ideas_by_profile.recChi, 10);
  assert.equal(kept.ideas_by_profile.recLA, 9);
  const nextHour = mergeAutonomousHourProgress(fullHour, {
    status: "picking",
    slot: "2026-10-14:h10",
    ideas_by_profile: { recMia: 1 },
  });
  assert.equal(nextHour.slot, "2026-10-14:h10");
  assert.equal(nextHour.ideas_by_profile.recChi, undefined);
  assert.equal(nextHour.ideas_by_profile.recMia, 1);
});

test("per-profile ready inventory controls refill even when Factory awaits approval", () => {
  const ready = (a, b, c, d) => ({ Facebook: a, Instagram: b, TikTok: c, YouTube: d });
  const scores = autonomousRefillScoresFromOverview([
    { id: "recChi", name: "Chicago", ready_by_platform: ready(300, 350, 150, 150), approval: 80 },
    { id: "recLA", name: "Los Angeles", ready_by_platform: ready(350, 350, 150, 140), approval: 40 },
    { id: "recMia", name: "Miami", ready_by_platform: ready(350, 350, 160, 150), approval: 0 },
  ]);
  assert.equal(scores.recChi.pipeline_load, 950);
  assert.equal(scores.recChi.awaiting_approval, 80);
  assert.equal(scores.recChi.deficit, 50);
  assert.equal(scores.recChi.estimated_ideas_needed, 10);
  assert.equal(scores.recChi.needed, true);
  assert.equal(scores.recLA.pipeline_load, 990);
  assert.equal(scores.recLA.deficit, 10);
  assert.equal(scores.recLA.estimated_ideas_needed, 2);
  assert.equal(scores.recMia.pipeline_load, 1010);
  assert.equal(scores.recMia.band, "skip");
  assert.equal(scores.recMia.needed, false);
  assert.equal(scores.recChi.ready_inventory_verified, true);
  const profiles = [
    { id: "recChi", name: "Chicago" },
    { id: "recLA", name: "Los Angeles" },
    { id: "recMia", name: "Miami" },
  ];
  assert.deepEqual(autonomousProfilesNeedingRefill(profiles, scores).map((p) => p.id), ["recChi", "recLA"]);
  assert.equal(pickAutonomousRefillProfile(profiles, scores).id, "recChi");
});

test("RSS parser reads CDATA titles", () => {
  const xml = `<?xml version="1.0"?><rss><channel>
    <item><title><![CDATA[Pilsen mural walk draws a crowd]]></title></item>
    <item><title>Cubs night at Wrigley</title></item>
  </channel></rss>`;
  assert.deepEqual(parseRssItemTitles(xml), [
    "Pilsen mural walk draws a crowd",
    "Cubs night at Wrigley",
  ]);
});

test("recent observations drop older posts", () => {
  const now = Date.parse("2026-08-30T12:00:00Z");
  const rows = summarizeObservations([
    { caption: "old", published_at: "2026-08-20T12:00:00Z", engagement_score: 99 },
    { caption: "hot pilsen", published_at: "2026-08-30T10:00:00Z", engagement_score: 4, handle: "chi" },
  ], { nowMs: now, limit: 5 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].caption, "hot pilsen");
  assert.equal(observationIsRecent("2026-08-20T12:00:00Z", now), false);
});

test("YouTube mapper keeps titles and picker requires assets", () => {
  const videos = mapYoutubeSearchItems({
    items: [{ snippet: { title: "Chicago river kayak", channelTitle: "Local", publishedAt: "2026-08-30T01:00:00Z" } }],
  });
  assert.equal(videos[0].title, "Chicago river kayak");
  assert.equal(parseAutonomousPick({ skip: true, reason: "no_distinct_subject" }).reason, "no_distinct_subject");
  const libraryFirst = buildAutonomousPickerPrompt({
    profile: { name: "Chicago" },
    trends: { news: [{ title: "Heat wave" }] },
    assets: [{ media_asset_id: "recAsset1234567890", name: "Navy Pier.jpeg" }],
    occupiedIdeas: [{ title: "Pilsen Murals: Color on 18th Street", location: "18th Street, Pilsen" }],
  });
  assert.equal(autonomousPreferredSubject("  Chicago Theatre  "), "Chicago Theatre");
  const pinned = buildAutonomousPickerPrompt({
    profile: { name: "Chicago" },
    trends: {},
    assets: [{ media_asset_id: "recTheatre12345678", name: "Chicago Theatre 7.jpeg" }],
    preferredSubject: "Chicago Theatre",
  });
  assert.match(pinned, /OPERATOR PIN/);
  assert.match(pinned, /Chicago Theatre/);
  assert.match(libraryFirst, /Start from library stills/);
  assert.match(libraryFirst, /5 to 10/);
  assert.match(libraryFirst, /post_caption/);
  assert.match(libraryFirst, /no_distinct_subject/);
  assert.match(libraryFirst, /Reusing a photo that already appeared on another post is OK/);
  assert.equal(libraryFirst.includes("no_asset_backed_trend"), false);
  assert.deepEqual(autonomousUnusedLibraryAssets([
    { id: "recAsset1234567890" },
    { id: "recfgniLGTG1tTviX" },
  ], [{ media_asset_ids: ["recfgniLGTG1tTviX"] }]).map((row) => row.id), ["recAsset1234567890"]);
  assert.equal(parseAutonomousPick({ candidate_title: "Hi", idea_summary: "There" }).skip, true);
  const picked = parseAutonomousPick({
    candidate_title: "Pilsen mural walk",
    idea_summary: "See the new wall before the weekend crowd.",
    suggested_format: "Vertical Short Video",
    post_caption: "Pilsen walls are loud this week. Walk 18th before the weekend crowd.",
    media_asset_ids: ["recAsset1234567890"],
  });
  assert.equal(picked.skip, false);
  assert.equal(picked.media_asset_ids[0], "recAsset1234567890");
  assert.match(picked.post_caption, /Pilsen walls/);
  assert.deepEqual(autonomousPlanOverrides("Vertical Short Video"), {
    Instagram: "Reel",
    Facebook: "Reel",
    TikTok: "Video Draft",
    YouTube: "Short",
  });
  assert.deepEqual(autonomousPlanOverrides("Carousel"), autonomousPlanOverrides("Vertical Short Video"));
  assert.equal(autonomousCanonicalContentType("Carousel"), "Vertical Short Video");
  assert.deepEqual(autonomousPlanExtras(), [
    { platform: "Instagram", output_type: "Story" },
    { platform: "Facebook", output_type: "Story" },
  ]);
  assert.equal(autonomousDefaultVoiceoverSeconds(30), 15);
  assert.equal(autonomousDefaultVoiceoverSeconds(6), 4);
  assert.equal(AUTONOMOUS_DEFAULT_VOICEOVER_TAIL_SECONDS, 2);
  assert.equal(autonomousDefaultVoiceoverTailSeconds(), 2);
  assert.equal(autonomousDefaultVoiceoverTailSeconds(30 - 15), 2);
  assert.equal(autonomousDefaultVoiceoverTailSeconds(0), 0);
  assert.equal(AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID, "recT49crfrhMVfZAQ");
  assert.equal(isAutonomousOrigin("origin=autonomous cited_trend=Pilsen"), true);
  assert.equal(autonomousRequestNeedsContinue("Submitted", "origin=autonomous cited_trend=Heat"), true);
  assert.equal(autonomousRequestNeedsContinue("Draft", "origin=autonomous"), true);
  assert.equal(autonomousRequestNeedsContinue("Submitted", "manual studio request"), false);
  assert.equal(autonomousRequestNeedsContinue("Promoted", "origin=autonomous"), false);
  const miami = "recpNlNn6U6eq0M9r";
  const nyc = "recgtK8Z7eNADNtVy";
  const la = "recF7UAn0LkMZZrWZ";
  const enabled = [miami, nyc];
  assert.equal(firstAutonomousResumeDraft([
    { id: "la", notes: "origin=autonomous", profile_id: la },
    { id: "miami", notes: "origin=autonomous", profile_id: miami },
  ], enabled)?.id, "miami");
  assert.equal(firstAutonomousResumeDraft([
    { id: "prepare", notes: "origin=prepare-to-review", profile_id: la },
    { id: "miami", notes: "origin=autonomous", profile_id: miami },
  ], enabled)?.id, "prepare");
  assert.equal(firstAutonomousResumeDraft([
    { id: "la", notes: "origin=autonomous", profile_id: la },
    { id: "chicago", notes: "origin=autonomous", profile_id: "recChicago" },
  ], enabled), null);
  assert.equal(firstAutonomousResumeDraft([
    {
      id: "stuck-nyc",
      notes: "origin=autonomous\nautonomous_resume=deferred reason=preparing_stale",
      profile_id: nyc,
    },
    { id: "miami", notes: "origin=autonomous", profile_id: miami },
  ], enabled)?.id, "miami");
  const chicago = "recT2rbKX3MF7cVFU";
  const walkNotes = "origin=autonomous\n[factory-revision-open] at=2026-10-14T05:15:25.634Z by=joseph.t.logan@gmail.com";
  assert.equal(productionNotesRevisionOpen(walkNotes), true);
  assert.equal(productionNotesRevisionOpen("origin=autonomous"), false);
  assert.equal(autonomousErrorIsFactoryRevision(
    new Error("This content is open for Factory revision. Make your changes in Production, then click Approve."),
  ), true);
  assert.equal(firstAutonomousResumeDraft([
    { id: "walk", notes: walkNotes, profile_id: la, variant_status: "Ready" },
    { id: "chicago", notes: "origin=autonomous", profile_id: chicago },
  ], [la, chicago])?.id, "chicago");
  const revisionReset = autonomousRevisionLockReset({
    chicagoDate: "2026-10-14",
    productionRequestId: "rec64MuB8YqdXJ0El",
    ideaId: "recpQ0ZyzTNlWPs0m",
  });
  assert.equal(revisionReset.status, "reset");
  assert.equal(revisionReset.skip_reason, "skip_factory_revision_open");
  assert.equal(revisionReset.production_request_id, null);
  assert.equal(revisionReset.idea_id, null);
  assert.equal(revisionReset.parked_production_request_id, "rec64MuB8YqdXJ0El");
  assert.equal(revisionReset.parked_idea_id, "recpQ0ZyzTNlWPs0m");
  assert.equal(firstAutonomousResumeDraft([
    {
      id: "preparing-nyc",
      notes: "origin=autonomous",
      profile_id: nyc,
      variant_status: "Preparing",
      variant_updated_at: "2026-10-13T12:00:00.000Z",
    },
    { id: "miami", notes: "origin=autonomous", profile_id: miami },
  ], enabled, Date.parse("2026-10-13T12:20:00.000Z"))?.id, "miami");
  assert.equal(isAutonomousResumeDeferred("origin=autonomous\nautonomous_resume=deferred reason=x"), true);
  assert.equal(isAutonomousResumeDeferred("origin=autonomous\nqueue=deferred\nWas waiting"), true);
  assert.equal(isAutonomousResumeDeferred("origin=autonomous"), false);
  assert.match(stampAutonomousResumeDeferred("origin=autonomous", "preparing_stale"), /autonomous_resume=deferred reason=preparing_stale/);
  assert.equal(
    clearAutonomousResumeDeferred("origin=autonomous\nautonomous_resume=deferred reason=preparing_stale\nParked note"),
    "origin=autonomous\nParked note",
  );
  assert.equal(
    clearAutonomousResumeDeferred("origin=autonomous\nqueue=deferred\nDeferred behind Miami"),
    "origin=autonomous\nDeferred behind Miami",
  );
  assert.equal(autonomousWaitingIsStale({
    status: "waiting_variants",
    at: "2026-10-13T12:00:00.000Z",
  }, Date.parse("2026-10-13T12:15:00.000Z")), true);
  assert.equal(autonomousWaitingIsStale({
    status: "waiting_variants",
    at: "2026-10-13T12:10:00.000Z",
  }, Date.parse("2026-10-13T12:15:00.000Z")), false);
  assert.equal(autonomousWaitingIsStale({
    status: "resuming",
    at: "2026-10-13T16:34:57.233Z",
  }, Date.parse("2026-10-13T18:35:00.000Z")), true);
  assert.equal(autonomousWaitingIsStale({
    status: "resuming",
    at: "2026-10-13T18:34:00.000Z",
  }, Date.parse("2026-10-13T18:35:00.000Z")), false);
  assert.equal(autonomousPreparingIsStale("Preparing", "2026-10-13T12:00:00.000Z", Date.parse("2026-10-13T12:13:00.000Z")), true);
  assert.equal(autonomousPreparingIsStale("Ready", "2026-10-13T12:00:00.000Z", Date.parse("2026-10-13T12:20:00.000Z")), false);
  // Fresh variant stamp must not hide a draft that has been Preparing for hours.
  assert.equal(autonomousPreparingIsStale(
    "Preparing",
    "2026-10-13T19:00:00.000Z",
    Date.parse("2026-10-13T19:05:00.000Z"),
    12 * 60 * 1000,
    "2026-10-13T05:31:55.000Z",
  ), true);
  assert.equal(autonomousPreparingIsStale(
    "Preparing",
    "2026-10-13T19:00:00.000Z",
    Date.parse("2026-10-13T19:05:00.000Z"),
    12 * 60 * 1000,
    "2026-10-13T18:50:00.000Z",
  ), false);
  assert.equal(dailyIdeaProduceHasStarted({ hour: 1 }), false);
  assert.equal(dailyIdeaProduceHasStarted({ hour: 8 }), true);
  assert.equal(dailyIdeaProduceHasStarted({ hour: 1 }, { force: true }), true);
  assert.equal(PHOTO_READY_SLA_MS, 30 * 60 * 1000);
  assert.equal(photoReadySlaOverdue("2026-10-13T12:00:00.000Z", Date.parse("2026-10-13T12:29:00.000Z")), false);
  assert.equal(photoReadySlaOverdue("2026-10-13T12:00:00.000Z", Date.parse("2026-10-13T12:30:00.000Z")), true);
  assert.equal(photoReadySlaOverdue("", Date.now()), false);
  assert.equal(autonomousProduceJobInFlight("Promoted", "render"), true);
  assert.equal(autonomousProduceJobInFlight("Promoted", "done"), false);
  assert.equal(autonomousProduceJobInFlight("Promoted", "blocked"), false);
  assert.equal(autonomousProduceJobInFlight("Draft", "themes"), false);
  assert.equal(shouldClearAutonomousResumeDeferred(
    "origin=autonomous\nautonomous_resume=deferred reason=x",
    "Ready",
    "2026-10-13T12:00:00.000Z",
    Date.parse("2026-10-13T12:05:00.000Z"),
  ), true);
  assert.equal(shouldClearAutonomousResumeDeferred(
    "origin=autonomous\nautonomous_resume=deferred reason=x",
    "Preparing",
    "2026-10-13T12:00:00.000Z",
    Date.parse("2026-10-13T13:00:00.000Z"),
  ), false);
  assert.equal(shouldClearAutonomousResumeDeferred(
    "origin=autonomous\nautonomous_resume=deferred reason=x",
    "Error",
    "2026-10-13T12:00:00.000Z",
    Date.parse("2026-10-13T12:35:00.000Z"),
  ), true);
  assert.equal(shouldClearAutonomousResumeDeferred("origin=autonomous", "Ready", "2026-10-13T12:00:00.000Z"), false);
  const morning = dailyIdeasReadyToProduce([
    { id: "wait", profile_id: miami, photo_wait_status: "Waiting" },
    { id: "la-ready", profile_id: la, photo_wait_status: "Ready" },
    { id: "hold", profile_id: nyc, photo_wait_status: "Ready", candidate_status: "On Hold" },
    { id: "queued", profile_id: miami, photo_wait_status: "Ready", already_autonomous: true },
    { id: "miami-ready", profile_id: miami, photo_wait_status: "Ready", candidate_status: "Generated" },
    { id: "nyc-ready", profile_id: nyc, photo_wait_status: "Ready", candidate_status: "Sent for Review" },
  ], enabled);
  assert.deepEqual(morning.map((row) => row.id), ["miami-ready", "nyc-ready"]);
  assert.equal(stampAutonomousOrigin("Keep the river shots"), "origin=autonomous\nKeep the river shots");
  assert.equal(stampAutonomousOrigin("origin=autonomous\nKeep"), "origin=autonomous\nKeep");
  assert.equal(isDerivedLibraryStillName("Pilsen-Murals-9__9x16__fill-crop-v2.jpg"), true);
  assert.equal(isDerivedLibraryStillName("Pilsen Murals 1.jpg"), false);
  assert.deepEqual(autonomousMasterMediaIds([
    { name: "Pilsen Murals 1.jpg", media_asset_record_id: "recfgniLGTG1tTviX" },
    { name: "Pilsen-Murals-9__9x16__fill-crop-v2.jpg", media_asset_record_id: "rec95rcrMXUBXJryK" },
  ]), ["recfgniLGTG1tTviX"]);
  assert.deepEqual(autonomousIncomingMediaIds([
    { name: "Pilsen Murals 1.jpg", media_asset_record_id: "recfgniLGTG1tTviX" },
  ], ["recfgniLGTG1tTviX", "recAsset1234567890"]), ["recAsset1234567890"]);
  assert.deepEqual(autonomousIncomingMediaIds(
    Array.from({ length: 12 }, (_, i) => ({ name: `still-${i}.jpg`, media_asset_record_id: `recAlready${String(i).padStart(10, "0")}` })),
    ["recAsset1234567890"]
  ), []);
});

test("occupied ideas block the same stills or the same place and subject", () => {
  assert.deepEqual(
    parseAutonomousNotedMediaIds("origin=autonomous\nmedia_asset_ids=recfgniLGTG1tTviX,rec1nTwk171jxI4sA\n"),
    ["recfgniLGTG1tTviX", "rec1nTwk171jxI4sA"]
  );
  const occupied = [{
    source: "in_flight",
    title: "Pilsen Murals: Color on 18th Street",
    location: "18th Street, Pilsen",
    media_asset_ids: ["recfgniLGTG1tTviX", "rec1nTwk171jxI4sA", "recCKj0QBKLwnqlpL"],
  }];
  const sameStills = autonomousIdeaConflictsOccupied({
    candidate_title: "Pilsen’s 18th Street Murals, Right Now",
    idea_summary: "Walk the walls before the weekend crowd.",
    primary_location: "18th Street, Pilsen",
    media_asset_ids: ["recfgniLGTG1tTviX", "rec1nTwk171jxI4sA", "recVEPxw7nJTcXvbH"],
  }, occupied);
  assert.equal(sameStills.conflict, true);
  assert.equal(sameStills.reason, "similar_to_in_flight");
  const different = autonomousIdeaConflictsOccupied({
    candidate_title: "Navy Pier sunset sail",
    idea_summary: "Catch the lake light after work.",
    primary_location: "Navy Pier",
    media_asset_ids: ["recPierAsset000001"],
  }, occupied);
  assert.equal(different.conflict, false);
  const zooOccupied = [{
    source: "recent",
    title: "Lincoln Park Zoo: Quick Stroll",
    location: "Lincoln Park Zoo",
    media_asset_ids: ["recZooStill0000001"],
  }];
  const anotherZooAngle = autonomousIdeaConflictsOccupied({
    candidate_title: "Free Zoo Escape",
    idea_summary: "A quick urban nature break near the lake.",
    primary_location: "Lincoln Park Zoo",
    neighborhood_or_area: "Lincoln Park",
    media_asset_ids: ["recZooStill0000002"],
  }, zooOccupied);
  assert.equal(anotherZooAngle.conflict, true);
  assert.equal(anotherZooAngle.reason, "similar_to_recent");
  const reusedPhotoNewPlace = autonomousIdeaConflictsOccupied({
    candidate_title: "Navy Pier sunset sail",
    idea_summary: "Catch the lake light after work.",
    primary_location: "Navy Pier",
    media_asset_ids: ["recZooStill0000001", "recZooStill0000001", "recZooStill0000001"],
  }, zooOccupied);
  assert.equal(reusedPhotoNewPlace.conflict, false);
  assert.deepEqual(autonomousPlaceSubjects("Free Zoo Escape Lincoln Park Zoo"), [
    "lincoln park zoo",
    "lincoln park",
  ]);
  assert.deepEqual(autonomousUnusedLibraryAssets([
    { id: "recZooStill0000002", name: "Zoo rhino.jpeg", location: "Lincoln Park Zoo" },
    { id: "recPierAsset000001", name: "Navy Pier.jpeg", location: "Navy Pier" },
  ], zooOccupied).map((row) => row.id), ["recZooStill0000002", "recPierAsset000001"]);
  assert.equal(autonomousClusterConflictsOccupied({
    label: "Lincoln Park Zoo",
    assets: [{ id: "recZooStill0000002", location: "Lincoln Park Zoo" }],
  }, zooOccupied), true);
  assert.equal(autonomousClusterConflictsOccupied({
    label: "Lincoln Park Zoo",
    assets: [{ id: "recZooStill0000001", location: "Lincoln Park Zoo" }],
  }, zooOccupied), true);
  assert.deepEqual(pickRelatedUnusedStillCluster([
    { id: "recZooStill0000002", location: "Lincoln Park Zoo" },
    { id: "recZooStill0000003", location: "Lincoln Park Zoo" },
    { id: "recZooStill0000004", location: "Lincoln Park Zoo" },
    { id: "recZooStill0000005", location: "Lincoln Park Zoo" },
    { id: "recZooStill0000006", location: "Lincoln Park Zoo" },
    { id: "recPierAsset000001", location: "Navy Pier" },
    { id: "recPierAsset000002", location: "Navy Pier" },
    { id: "recPierAsset000003", location: "Navy Pier" },
    { id: "recPierAsset000004", location: "Navy Pier" },
    { id: "recPierAsset000005", location: "Navy Pier" },
  ], { occupied: zooOccupied })?.key, "place:navy pier");
  assert.equal(AUTONOMOUS_IDEA_CREATED_FIELD, "Create_Date");
  const occupiedFromAirtable = collectAutonomousOccupiedFromIdeas([
    {
      createdTime: "2026-09-07T21:05:56.000Z",
      fields: {
        Candidate_Title: "Free Zoo Escape",
        Candidate_Status: "Approved",
        Primary_Location: "Lincoln Park Zoo",
        Neighborhood_or_Area: "Lincoln Park",
      },
    },
    {
      createdTime: "2026-09-07T11:36:41.000Z",
      fields: {
        Candidate_Title: "Lincoln Park Zoo - Worth the trip?",
        Candidate_Status: "Promoted",
        Primary_Location: "Lincoln Park Zoo",
      },
    },
    {
      createdTime: "2026-09-07T21:00:00.000Z",
      fields: {
        Candidate_Title: "Rejected zoo extra",
        Candidate_Status: "Rejected",
        Primary_Location: "Lincoln Park Zoo",
      },
    },
  ], Date.parse("2026-09-07T22:00:00.000Z"));
  assert.deepEqual(occupiedFromAirtable.map((row) => row.title), [
    "Free Zoo Escape",
    "Lincoln Park Zoo - Worth the trip?",
  ]);
  const merged = mergeAutonomousOccupied([
    occupiedFromAirtable,
    [mapAutonomousOccupiedRequest({
      fields: {
        Request_Status: "Promoted",
        Primary_Location: "Lincoln Park Zoo",
        Production_Notes: "origin=autonomous cited_trend=library",
        Production_Request_ID: "PR-20260907213117-QP78NY",
      },
    })],
  ]);
  assert.equal(merged.some((row) => row.location === "Lincoln Park Zoo"), true);
  const collisions = collectAutonomousTopicCollisions([
    {
      id: "recEMuJACqAnqsRPu",
      title: "Lincoln Park Zoo - Worth the trip?",
      location: "Lincoln Park Zoo",
      notes: "manual library stills",
      createdTime: "2026-09-07T11:36:41.000Z",
    },
    {
      id: "recdGHU0uHq3ktPje",
      title: "Free Zoo Escape",
      location: "Lincoln Park Zoo",
      notes: "origin=autonomous cited_trend=library",
      createdTime: "2026-09-07T21:05:56.000Z",
    },
    {
      id: "recPy3fzh3rdnsVta",
      title: "Lincoln Park Zoo Stroll: Birds to Rhinos",
      location: "Lincoln Park Zoo",
      notes: "origin=autonomous",
      createdTime: "2026-09-07T21:31:00.000Z",
    },
    {
      id: "recNavyPierOnly",
      title: "Navy Pier sunset sail",
      location: "Navy Pier",
      notes: "origin=autonomous",
      createdTime: "2026-09-07T21:40:00.000Z",
    },
  ]);
  assert.equal(collisions.length, 1);
  assert.equal(collisions[0].place, "lincoln park zoo");
  assert.equal(collisions[0].keep.id, "recEMuJACqAnqsRPu");
  assert.deepEqual(collisions[0].extras.map((row) => row.id), [
    "recdGHU0uHq3ktPje",
    "recPy3fzh3rdnsVta",
  ]);
});

test("on-demand harvest uses the working profile, not the first enabled city", () => {
  const nyc = { id: "recgtK8Z7eNADNtVy", name: "NYC - New York City" };
  const chicago = { id: "recT2rbKX3MF7cVFU", name: "ChicagoShining - Chicago" };
  assert.equal(pickAutonomousEnabledProfile([chicago, nyc], "recgtK8Z7eNADNtVy").name, "NYC - New York City");
  assert.equal(pickAutonomousEnabledProfile([chicago, nyc], "").name, "ChicagoShining - Chicago");
  assert.equal(
    filterAutonomousOccupiedForProfile([
      { title: "Chicago zoo", content_profile_id: "recT2rbKX3MF7cVFU" },
      { title: "NYC pier", content_profile_id: "recgtK8Z7eNADNtVy" },
      { title: "No profile", content_profile_id: null },
    ], "recgtK8Z7eNADNtVy").length,
    2,
  );
  assert.equal(autonomousPickUsesFreshMedia(
    { media_asset_ids: ["recNew1", "recNew2"] },
    [{ media_asset_ids: ["recOld1"], title: "Lower Manhattan" }],
  ), true);
  assert.equal(autonomousYoutubeQueriesForTheme("nyc")[0], "New York City");
  assert.deepEqual(
    autonomousProfileHarvestOrder([chicago, nyc], "recgtK8Z7eNADNtVy").map((row) => row.name),
    ["NYC - New York City", "ChicagoShining - Chicago"],
  );
  const parkStills = [
    { id: "recPark00000000001", location: "Central Park, Manhattan, New York City" },
    { id: "recPark00000000002", location: "Central Park, Columbus Circle, Manhattan, New York City" },
    { id: "recPark00000000003", location: "Central Park, Upper West Side, Manhattan, New York City" },
    { id: "recPark00000000004", location: "Central Park, Manhattan, New York City" },
    { id: "recPark00000000005", location: "Central Park, Manhattan, New York City" },
  ];
  assert.equal(autonomousPlaceSubjects("Central Park, Manhattan, New York City")[0], "central park");
  const occupiedManhattan = [{
    source: "in_flight",
    title: "Lower Manhattan: Where New York Hits Different",
    location: "Lower Manhattan",
    media_asset_ids: ["recLowerManhattan01"],
  }];
  assert.deepEqual(
    autonomousUnusedLibraryAssets(parkStills, occupiedManhattan).map((row) => row.id),
    parkStills.map((row) => row.id),
  );
  const cluster = pickRelatedUnusedStillCluster(parkStills, { occupied: occupiedManhattan });
  assert.equal(cluster?.key, "place:central park");
  assert.equal(cluster?.assets.length, 5);
});

test("unused stills cluster into a related 5-10 set", () => {
  assert.equal(AUTONOMOUS_RELATED_STILL_MIN, 5);
  assert.equal(AUTONOMOUS_RELATED_STILL_MAX, 10);
  assert.deepEqual(
    parseAutonomousLinkedMediaIds(["recfgniLGTG1tTviX", { id: "rec1nTwk171jxI4sA" }]),
    ["recfgniLGTG1tTviX", "rec1nTwk171jxI4sA"],
  );
  const unused = [
    ...Array.from({ length: 7 }, (_, index) => ({
      id: `recPilsen${String(index).padStart(10, "0")}`,
      name: `Pilsen mural ${index + 1}.jpeg`,
      location: "Pilsen",
      topic: "Street art",
      intake_date: "2026-09-10",
    })),
    ...Array.from({ length: 3 }, (_, index) => ({
      id: `recRiver${String(index).padStart(11, "0")}`,
      name: `Riverwalk ${index + 1}.jpeg`,
      location: "Chicago River",
      intake_date: "2026-09-11",
    })),
  ];
  const overview = summarizeUnusedLibraryOverview(unused);
  assert.equal(overview.unused_count, 10);
  assert.equal(overview.clusters[0].label, "Pilsen");
  assert.equal(overview.clusters[0].count, 7);
  const cluster = pickRelatedUnusedStillCluster(unused);
  assert.equal(cluster.label, "Pilsen");
  assert.equal(cluster.assets.length, 7);
  assert.equal(pickRelatedUnusedStillCluster(unused.slice(7)), null);
  assert.deepEqual(
    completeRelatedStillPick(["recPilsen0000000000"], cluster.assets).length,
    7,
  );
  const occupiedRequest = mapAutonomousOccupiedRequest({
    fields: {
      Request_Status: "Promoted",
      Primary_Location: "Pilsen",
      Production_Request_ID: "PR-USED",
      Studio_Master_Media_Assets: ["recPilsen0000000000"],
    },
  });
  assert.deepEqual(occupiedRequest.media_asset_ids, ["recPilsen0000000000"]);
});

test("hourly planner creates only distinct subjects, never numbered or filler duplicates", () => {
  const thin = [
    {id: "recThin0000000001", name: "Pool 1.jpeg", location: "Venetian Pool"},
    {id: "recThin0000000002", name: "Pool 2.jpeg", location: "Venetian Pool"},
  ];
  const planned = planAutonomousHourIdeas(thin, {profileName: "Miami", goal: 10});
  assert.equal(planned.length, 0, "Two photos cannot support the five-photo unattended route");
  assert.deepEqual(planAutonomousHourIdeas([], {profileName:"Chicago",goal:10}), []);
  const many=Array.from({length:12},(_,i)=>({
    id:`recPark${String(i).padStart(12,"0")}`, name:`Park ${i}.jpeg`,location:"Millennium Park",
  }));
  const split=planAutonomousHourIdeas(many,{profileName:"Chicago",goal:10});
  assert.equal(split.length,1,"second image packet is not a new content idea");
  assert.equal(split[0].candidate_title,"Millennium Park");
  assert.equal(split[0].media_asset_ids.length,10);
  assert.equal(split[0].pipeline_refresh,true);
  assert.equal(split[0].needs_assets,false);
  assert.deepEqual(planAutonomousHourIdeas(many.slice(0,4).concat([{...many[4],location:"Navy Pier"}])), [], "Never mix places to fill a route");
  assert.deepEqual(planAutonomousHourIdeas(many.map(x=>({...x,drive_id:"duplicate-drive"}))), [], "Duplicate source files cannot fill a route");
  assert.deepEqual(planAutonomousHourIdeas(many.map(x=>({...x,location:"Chicago"}))), [], "City-wide inventory is not a specific subject");
  assert.doesNotMatch(split.map(x=>x.candidate_title).join(","), /stills needed|park 2/i);
});

test("JSON fences unwrap and last-run notes stay readable", () => {
  assert.equal(extractJsonObject("```json\n{\"skip\":true}\n```").skip, true);
  assert.equal(parseAutonomousLastRun("not-json").notes, "not-json");
  assert.equal(parseAutonomousLastRun('{"slot":"2026-08-30:am"}').slot, "2026-08-30:am");
});

test("Worker stamps photo-ready ideas and drains the 30m SLA on light ticks", async () => {
  const { readFile } = await import("node:fs/promises");
  const { fileURLToPath } = await import("node:url");
  const path = await import("node:path");
  const here = path.dirname(fileURLToPath(import.meta.url));
  const worker = readStudioWorkerSource();
  assert.match(worker, /version: "0\.10\.\d+(?:-[\w.-]+)?"/);
  assert.match(worker, /studio_autonomous_ten_ideas_anyway_v1: true/);
  assert.match(worker, /planAutonomousHourIdeas/);
  const hourFill = worker.slice(
    worker.indexOf("async function fillAutonomousCityIdeas"),
    worker.indexOf("async function fillAutonomousScheduledHour"),
  );
  assert.match(hourFill, /planAutonomousHourIdeas/);
  assert.doesNotMatch(hourFill, /no_distinct_subject/);
  assert.match(worker, /Studio_Photo_Wait_Status = "Waiting"/);
  assert.match(worker, /if \(!harvestThisHour && last\.production_request_id && last\.idea_id\)/);
  assert.match(worker, /studio_autonomous_ten_per_hour_v1: true/);
  assert.match(worker, /studio_autonomous_open_ideas_cap_v1: true/);
  assert.match(worker, /studio_autonomous_manual_no_idea_cap_v1: true/);
  assert.match(worker, /studio_autonomous_hour_asset_drain_v1: true/);
  assert.match(worker, /AUTONOMOUS_IDEAS_PER_HOUR/);
  assert.match(worker, /AUTONOMOUS_OPEN_IDEAS_CAP/);
  assert.match(worker, /AUTONOMOUS_HOUR_ASSET_DRAIN/);
  assert.match(worker, /countAutonomousOpenIdeas/);
  assert.match(worker, /open_ideas_cap/);
  assert.match(
    worker,
    /AUTONOMOUS_OPEN_IDEAS_FORMULA\s*=\s*[\s\S]*Candidate_Status\}!='Promoted'/,
  );
  const manualIdeaGateStart = worker.indexOf("// Manual / dry-run: one idea.");
  const manualIdeaGate = worker.slice(
    manualIdeaGateStart,
    worker.indexOf("let refillScores = null;", manualIdeaGateStart),
  );
  assert.match(manualIdeaGate, /if \(!options\.force\) \{[\s\S]*countAutonomousOpenIdeas/);
  assert.match(manualIdeaGate, /operator run \(`force`\) bypasses it/);
  assert.match(worker, /hourAssetDrain: true/);
  assert.match(worker, /selectAutonomousResumeDraftBatch/);
  assert.match(worker, /AUTONOMOUS_CITY_CREATE_MS/);
  assert.match(worker, /AUTONOMOUS_CITY_CREATE_ATTEMPTS/);
  assert.match(worker, /scheduled_over_1009/);
  assert.match(worker, /ideas_by_profile/);
  assert.match(worker, /fillAutonomousScheduledHour/);
  assert.match(worker, /autonomousAtTopOfHour/);
  assert.match(worker, /autonomousClockForCron/);
  assert.match(worker, /cronMinute: cadence\.minute/);
  assert.match(worker, /not_top_of_hour/);
  assert.match(worker, /if \(!cadence\.heavy\)/);
  assert.doesNotMatch(worker, /rows\.length >= 180/);
  assert.match(worker, /studio_autonomous_scheduled_target_v1: true/);
  assert.match(worker, /studio_autonomous_scheduled_plus_awaiting_v1: true/);
  assert.match(worker, /studio_autonomous_music_variety_v1: true/);
  assert.match(worker, /AUTONOMOUS_SCHEDULED_TARGET/);
  assert.match(worker, /scheduled_target_met/);
  assert.match(worker, /studioLoadAutonomousRefillScores/);
  assert.match(worker, /autonomousRefillSlot/);
  assert.match(worker, /pickAutonomousRefillProfile/);
  assert.match(worker, /async function ensureAutonomousSelectedMusic/);
  assert.match(worker, /async function selectValidAutonomousMusicAssetId/);
  assert.match(worker, /No verified available music asset is configured for autonomous production/);
  assert.match(worker, /pickCatalogFallbackMusicRecord/);
  assert.match(worker, /Selected_Music_Asset/);
  assert.doesNotMatch(
    worker.slice(
      worker.indexOf("async function stampPhotoReadyIdeaForAutonomousProduce"),
      worker.indexOf("async function adoptNextReadyDailyIdea"),
    ),
    /if \(isAutonomousOrigin\(f\(requestRecord, "Production_Notes"\)\)\) return requestRecord;/,
  );
  const stampMusicBlock = worker.slice(
    worker.indexOf("async function stampPhotoReadyIdeaForAutonomousProduce"),
    worker.indexOf("async function adoptNextReadyDailyIdea"),
  );
  assert.match(stampMusicBlock, /selectValidAutonomousMusicAssetId/);
  assert.match(stampMusicBlock, /Selected_Music_Asset/);
  const adoptMusicBlock = worker.slice(
    worker.indexOf("async function adoptNextReadyDailyIdea"),
    worker.indexOf("async function listAutonomousDraftRequests"),
  );
  assert.match(adoptMusicBlock, /pickAutonomousMusicAssetId/);
  assert.match(adoptMusicBlock, /Selected_Music_Asset/);
  assert.doesNotMatch(
    worker.slice(
      worker.indexOf("async function executeStudioAutonomousProduce"),
      worker.indexOf("async function runStudioAutonomousProduce"),
    ),
    /outside_chicago_windows/,
  );
  assert.match(worker, /async function stampPhotoReadyIdeaForAutonomousProduce/);
  assert.match(worker, /productionNotesRevisionOpen\(notes\)/);
  assert.match(worker, /async function releaseAutonomousRevisionLock/);
  assert.match(worker, /skip_factory_revision_open/);
  const lockBlock = worker.slice(
    worker.indexOf("if (!harvestThisHour && last.production_request_id && last.idea_id)"),
    worker.indexOf("let priorProduceInFlight"),
  );
  const revisionIdx = lockBlock.indexOf("productionNotesRevisionOpen(notes)");
  const finishIdx = lockBlock.indexOf("finishAutonomousProductionRequest");
  assert.ok(revisionIdx >= 0 && finishIdx > revisionIdx);
  const catchStart = lockBlock.indexOf("if (autonomousErrorIsFactoryRevision(error))");
  const revisionCatch = lockBlock.slice(catchStart, lockBlock.indexOf("} else {", catchStart));
  assert.match(revisionCatch, /releaseAutonomousRevisionLock/);
  assert.doesNotMatch(revisionCatch, /status: "skipped"/);
  assert.match(worker, /stampPhotoReadyIdeaForAutonomousProduce\(env, ideaReady, requestRecord\)/);
  assert.match(worker, /IDEA HARVEST SLA/);
  assert.match(worker, /skip_stuck_waiting_for_next_draft/);
  assert.match(worker, /parkAutonomousResumeDraft/);
  assert.match(worker, /autonomousWaitingIsStale/);
  assert.match(worker, /prior_job_done_advance_fifo/);
  assert.match(worker, /priorProduceInFlight/);
  assert.match(worker, /deferProduce/);
  assert.match(worker, /sla_skip_stuck_waiting/);
  assert.match(worker, /shouldClearAutonomousResumeDeferred/);
  assert.match(worker, /resume_only: !atHour/);
  assert.match(worker, /resume_only_idle/);
  // Light ticks must adopt photo-ready ideas (not heavy-only).
  assert.doesNotMatch(
    worker.slice(
      worker.indexOf("if (dailyIdeaProduceHasStarted(chicago"),
      worker.indexOf("const pendingDrafts = await listAutonomousDraftRequests(env);"),
    ),
    /resume_only/,
  );
  assert.doesNotMatch(
    worker.slice(
      worker.indexOf("if (dailyIdeaProduceHasStarted(chicago"),
      worker.indexOf("const pendingDrafts = await listAutonomousDraftRequests(env);"),
    ),
    /if \(!queued\)/,
  );
});


test("P0 #907 platform suggestions cannot produce zero Item4 outputs", () => {
  const defaults = ["Instagram", "Facebook", "TikTok", "YouTube"];
  // Old still/Feed Post recommendations may have only destinations that do
  // not have Item4 mappings. Do not silently persist a zero-item Ready plan.
  assert.deepEqual(autonomousItem4Platforms(["X"]), defaults);
  assert.deepEqual(autonomousItem4Platforms(["Threads", "X"]), defaults);
  assert.deepEqual(autonomousItem4Platforms([]), defaults);
  assert.deepEqual(autonomousItem4Platforms(["Instagram", "X", "YouTube"]), ["Instagram", "YouTube"]);
  assert.deepEqual(autonomousItem4Platforms(["Facebook", "Facebook", "TikTok"]), ["Facebook", "TikTok"]);
  // Operator explicitly requesting only an unsupported destination should
  // fail validation instead of being silently expanded to four platforms.
  assert.deepEqual(autonomousItem4Platforms(["X"], { fallback: false }), []);
});


test("profile defaults are authoritative for missing and legacy-placeholder narration IDs", () => {
  const kate = "fixture-kate", briony = "fixture-briony";
  const miami = { Default_Narration_Voice_ID: briony, Default_Narration_Voice_Name: "Briony" };
  const chicago = { Default_Narration_Voice_ID: kate, Default_Narration_Voice_Name: "Kate" };
  for (const stored of [null, "", kate, "stale-non-kate"]) {
    assert.deepEqual(resolveProductionNarrationVoice(stored, "Kate", miami, kate),
      { voice_id: briony, voice_name: "Briony" });
    assert.deepEqual(resolveProductionNarrationVoice(stored, "", chicago, kate),
      { voice_id: kate, voice_name: "Kate" });
  }
  assert.deepEqual(resolveRequiredProfileNarrationVoice({default_narration_voice_id:"new-default"}),
    {voice_id:"new-default",voice_name:"new-default"});
  assert.deepEqual(resolveProductionNarrationVoice("explicit-id","Explicit",miami,kate),
    {voice_id:briony,voice_name:"Briony"});
  assert.throws(() => resolveRequiredProfileNarrationVoice({}), /no configured default/);
  assert.throws(() => resolveProductionNarrationVoice("", "", null, kate), /no configured default/);
});


test("exact autonomous library recovery cannot adopt manual, held, duplicate, mixed or incomplete work",async()=>{
  const {autonomousLibraryRecoveryEvidence}=await import("./autonomous-produce.mjs");
  const a="rec11111111111111",b="rec22222222222222",id="rec33333333333333",req="rec44444444444444";
  const idea={id,fields:{Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Candidate_Status:"Generated",Production_Content_Type:"Vertical Short Video",Production_Include_Voiceover:"Yes",Content_Profile:["recProfile"],Production_Config_Notes:"origin=autonomous\nmedia_asset_ids="+a+","+b+"\ncited_trend=library"}};
  const request={id:req,fields:{Active:true,Idea_Candidate:[id],Request_Status:"Draft",Production_Notes:"autonomous_resume=deferred reason=resume_missing_assets",Studio_Master_Asset_Status:"Ready",Studio_Master_Asset_Count:2,Studio_Output_Plan_Status:"Ready",Studio_Master_Assets_JSON:JSON.stringify([a,b].map(media_asset_record_id=>({media_asset_record_id,media_kind:"photo",google_drive_file_id:"drive"}))),Studio_Output_Plan_JSON:JSON.stringify({production_request_record_id:req,source_asset_count:2,photo_count_kind:"multiple-photos",items:[{}]})}};
  const verify=(ip={},rp={})=>autonomousLibraryRecoveryEvidence({...idea,fields:{...idea.fields,...ip}},{...request,fields:{...request.fields,...rp}});
  assert.deepEqual(verify(),{request_id:req,profile_id:"recProfile",asset_ids:[a,b],orphan:true});
  assert.equal(verify({}, {Production_Notes:"origin=autonomous cited_trend=library"}).orphan,false);
  for(const patch of [{Studio_Production_Mode:"manual"},{Studio_Production_Source:"script_a_short"},{Candidate_Status:"On Hold"},{Studio_Photo_Wait_Status:"Waiting"},{Test_Run_ID:"test"},{Promoted_Content_Record_ID:"recContent"}])assert.equal(verify(patch),null);
  for(const patch of [{Active:false},{Idea_Candidate:["recOther"]},{Request_Status:"Cancelled"},{Studio_Master_Asset_Count:1},{Studio_Master_Assets_JSON:"[]"},{Production_Notes:"autonomous_resume=deferred reason=other"},{Production_Notes:"origin=autonomous\n[factory-revision-open]"},{Studio_Output_Plan_JSON:"{}"},{Promoted_Content_Item:["recContent"]}])assert.equal(verify({},patch),null);
  const masters=JSON.parse(request.fields.Studio_Master_Assets_JSON);
  assert.equal(verify({}, {Studio_Master_Assets_JSON:JSON.stringify([masters[0],masters[0]])}),null);
  assert.equal(verify({}, {Studio_Master_Assets_JSON:JSON.stringify([masters[0],{...masters[1],google_drive_file_id:""}])}),null);
});
