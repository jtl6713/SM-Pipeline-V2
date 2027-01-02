import assert from "node:assert/strict";
import test from "node:test";

import {
  buildIdeaLibraryKeys,
  acquisitionPhotoLocationMatches,
  exploreIdeaNeedsApproval,
  ideaWaitsForTick,
  acquisitionPhotoLocationMatches as placeMatches6221,
  photoMatchSkippableOverlayReview,
  ideaAutoListenContentType,
  ideaLibraryFilterKeys,
  ideaLibrarySearchFilterKeys,
  ideaLibrarySearchHit,
  ideaLibraryTokens,
  ideaPhotoWaitApplies,
  ideaManagePhotoPauseActive,
  prioritizeWaitingIdeaPhotoScans,
  selectLegacyIdeaListenerCandidates,
  ideaManagePhotoPauseUntil,
  ideaProductionConfigFields,
  assertCandidateSelectionWrite,
  mergeIdeaProductionNotes,
  parseIdeaNotedMediaIds,
  mergeProductionRequestNotes,
  productionNotesForPromotionHandoff,
  productionPhotoWaitAutoOff,
  productionPhotoWaitRejectedIds,
  rankIdeaLibraryFields,
  selectMatchedPhotos,
  shouldAttachPhotoWaitAssets,
  withIdeaManagePhotoPause,
  withoutIdeaManagePhotoPause,
  withProductionPhotoWaitManual,
} from "./idea-photo-wait.mjs";

test("generated ideas always get a listen-capable content type", () => {
  assert.equal(ideaAutoListenContentType({
    suggestedFormats: ["Thread"],
  }), "Feed Post");
  assert.equal(ideaAutoListenContentType({
    suggestedFormats: ["Story"],
  }), "Feed Post");
  assert.equal(ideaAutoListenContentType({
    suggestedFormats: ["Text Post"],
  }), "Feed Post");
  assert.equal(ideaAutoListenContentType({
    suggestedFormats: ["Event / Flyer Post"],
  }), "Feed Post");
  assert.equal(ideaAutoListenContentType({
    suggestedFormats: ["Thumbnail / Promo Still"],
  }), "Feed Post");
  assert.equal(ideaAutoListenContentType({
    suggestedFormats: ["Longform Video"],
  }), "Vertical Short Video");
  assert.equal(ideaAutoListenContentType({
    suggestedFormats: ["Carousel"],
  }), "Carousel");
  assert.equal(ideaAutoListenContentType({
    suggestedFormats: ["Vertical Short Video"],
  }), "Vertical Short Video");
  assert.equal(ideaAutoListenContentType({}), "Carousel");
  assert.equal(ideaAutoListenContentType({
    productionContentType: "Photo Set",
    suggestedFormats: ["Thread"],
  }), "Photo Set");
});

test("wait-range applies only to real-photo image ideas", () => {
  assert.equal(ideaPhotoWaitApplies({
    content_type: "Carousel",
    carousel_slide_count_mode: "Target range",
    carousel_image_mode: "Manual Upload",
  }), true);
  assert.equal(ideaPhotoWaitApplies({
    content_type: "Photo Set",
    carousel_slide_count_mode: "Target range",
    carousel_image_mode: "Wait for matching photos",
  }), true);
  assert.equal(ideaPhotoWaitApplies({
    content_type: "Carousel",
    carousel_slide_count_mode: "Target range",
    carousel_image_mode: "Make AI Generated",
  }), false);
  assert.equal(ideaPhotoWaitApplies({
    content_type: "Carousel",
    carousel_slide_count_mode: "Exact",
    carousel_image_mode: "Manual Upload",
  }), false);
  assert.equal(ideaPhotoWaitApplies({
    content_type: "Vertical Short Video",
    carousel_slide_count_mode: "Target range",
    carousel_image_mode: "Manual Upload",
  }), false);
});

test("distinctive NYC places cannot match on island, bridge, park, or borough alone", () => {
  const coney = buildIdeaLibraryKeys({
    primaryLocation: "Coney Island Boardwalk",
    title: "Coney Island Snack Run",
    summary: "Three bites on the boardwalk",
  });
  const wrongIsland = rankIdeaLibraryFields({
    location: "Long Island City, Queens, New York City",
    name: "Long Island City 5",
    haystack: "Long Island City 5 urban park skyline",
    placeKeys: coney.placeKeys,
    subjectKeys: coney.subjectKeys,
    strongIdeaTokens: ideaLibraryTokens("Coney Island Snack Run"),
    ideaTokens: ideaLibraryTokens("Coney Island Snack Run"),
  });
  assert.equal(wrongIsland, null);
  const rightConey = rankIdeaLibraryFields({
    location: "Coney Island, Brooklyn, New York",
    name: "Coney Island 12 Nathan's sign",
    haystack: "Coney Island 12 Nathan's sign boardwalk snack",
    placeKeys: coney.placeKeys,
    subjectKeys: coney.subjectKeys,
    strongIdeaTokens: ideaLibraryTokens("Coney Island Snack Run"),
    ideaTokens: ideaLibraryTokens("Coney Island Snack Run"),
  });
  assert.equal(rightConey?.confidence, "high");

  const dumbo = buildIdeaLibraryKeys({
    primaryLocation: "DUMBO, Brooklyn",
    title: "DUMBO Rainy-Day Plan",
  });
  const genericBrooklyn = rankIdeaLibraryFields({
    location: "Brooklyn Bridge Park",
    name: "Brooklyn Bridge Park 10",
    haystack: "Brooklyn Bridge Park waterfront",
    placeKeys: dumbo.placeKeys,
    subjectKeys: dumbo.subjectKeys,
    strongIdeaTokens: ideaLibraryTokens("DUMBO Rainy-Day Plan"),
    ideaTokens: ideaLibraryTokens("DUMBO Rainy-Day Plan"),
  });
  assert.equal(genericBrooklyn, null);
});

test("min 3 max 10 takes all 7 high-confidence matches, newest first", () => {
  const matches = [
    { id: "recOld", confidence: "high", intake_date: "2026-08-01", score: 90 },
    { id: "recA", confidence: "high", intake_date: "2026-08-29", score: 10 },
    { id: "recB", confidence: "high", intake_date: "2026-08-29", score: 40 },
    { id: "recC", confidence: "high", intake_date: "2026-08-29", score: 30 },
    { id: "recD", confidence: "high", intake_date: "2026-08-29", score: 20 },
    { id: "recE", confidence: "high", intake_date: "2026-08-28", score: 80 },
    { id: "recF", confidence: "high", intake_date: "2026-08-29", score: 50 },
    { id: "recLow", confidence: "medium", intake_date: "2026-08-29", score: 99 },
  ];
  const result = selectMatchedPhotos({ matches, min: 3, max: 10 });
  assert.equal(result.action, "ready");
  assert.equal(result.selected.length, 7);
  assert.deepEqual(result.selected.map((row) => row.id), [
    "recF", "recB", "recC", "recD", "recA", "recE", "recOld",
  ]);
});

test("below min keeps waiting", () => {
  const matches = [
    { id: "rec1", confidence: "high", intake_date: "2026-08-29", score: 10 },
    { id: "rec2", confidence: "high", intake_date: "2026-08-29", score: 9 },
    { id: "rec3", confidence: "low", intake_date: "2026-08-29", score: 8 },
  ];
  const result = selectMatchedPhotos({ matches, min: 3, max: 10 });
  assert.equal(result.action, "wait");
  assert.equal(result.high_count, 2);
  assert.deepEqual(result.selected, []);
});

test("more than max keeps the newest 10", () => {
  const matches = Array.from({ length: 12 }, (_, index) => ({
    id: `rec${String(index + 1).padStart(2, "0")}`,
    confidence: "high",
    intake_date: index < 10 ? "2026-08-29" : "2026-08-01",
    score: 12 - index,
  }));
  const result = selectMatchedPhotos({ matches, min: 3, max: 10 });
  assert.equal(result.action, "ready");
  assert.equal(result.selected.length, 10);
  assert.ok(!result.selected.some((row) => row.intake_date === "2026-08-01"));
});

test("same intake batch still classifying does not lock the set", () => {
  const matches = [
    { id: "rec1", confidence: "high", intake_date: "2026-08-29", score: 30, intake_batch_id: "BATCH-7" },
    { id: "rec2", confidence: "high", intake_date: "2026-08-29", score: 20, intake_batch_id: "BATCH-7" },
    { id: "rec3", confidence: "high", intake_date: "2026-08-29", score: 10, intake_batch_id: "BATCH-7" },
  ];
  const waiting = selectMatchedPhotos({
    matches,
    min: 3,
    max: 10,
    pendingBatchIds: ["BATCH-7"],
  });
  assert.equal(waiting.action, "wait_batch");
  assert.deepEqual(waiting.selected, []);

  const forced = selectMatchedPhotos({
    matches,
    min: 3,
    max: 10,
    pendingBatchIds: ["BATCH-7"],
    force: true,
  });
  assert.equal(forced.action, "ready");
  assert.equal(forced.selected.length, 3);
});

test("completed intake photos at minimum unblock automatic promotion despite unfinished batch", () => {
  const matches = [
    {id:"recReady1",confidence:"high",score:90,intake_batch_id:"completed"},
    {id:"recPending1",confidence:"high",score:80,intake_batch_id:"unfinished"},
    {id:"recReady2",confidence:"high",score:70,intake_batch_id:"completed"},
    {id:"recReady3",confidence:"high",score:60,intake_batch_id:"completed"},
  ];
  const result=selectMatchedPhotos({matches,min:3,max:8,pendingBatchIds:["unfinished"]});
  assert.equal(result.action,"ready");
  assert.equal(result.reason,"min_met_from_completed_intake");
  assert.equal(result.high_count,4);
  assert.equal(result.usable_count,3);
  assert.deepEqual(result.selected.map(x=>x.id),["recReady1","recReady2","recReady3"]);
  const insufficient=selectMatchedPhotos({matches,min:4,max:8,pendingBatchIds:["unfinished"]});
  assert.equal(insufficient.action,"wait_batch");
  assert.equal(insufficient.usable_count,3);
  const forced=selectMatchedPhotos({matches,min:4,max:8,pendingBatchIds:["unfinished"],force:true});
  assert.equal(forced.action,"ready");
  assert.equal(forced.selected.length,4);
});

test("operator photo deletes lock photo-wait so cron cannot restore or reshuffle", () => {
  assert.equal(shouldAttachPhotoWaitAssets({ action: "wait_batch" }), false);
  assert.equal(shouldAttachPhotoWaitAssets({ action: "wait" }), false);
  assert.equal(shouldAttachPhotoWaitAssets({ action: "ready" }), true);
  assert.equal(shouldAttachPhotoWaitAssets({ action: "ready", autoOff: true }), false);
  const notes = withProductionPhotoWaitManual("", ["recAbcdefghijklm1", "not-an-id"]);
  assert.match(notes, /ez-photo-wait=off/);
  assert.deepEqual(productionPhotoWaitRejectedIds(notes), ["recAbcdefghijklm1"]);
  assert.equal(productionPhotoWaitAutoOff(notes), true);
  const again = withProductionPhotoWaitManual(notes, ["recNopqrstuvwxyz2"]);
  assert.deepEqual(productionPhotoWaitRejectedIds(again), ["recAbcdefghijklm1", "recNopqrstuvwxyz2"]);
  const locked = withProductionPhotoWaitManual("Keep the river shots", ["recAbcdefghijklm1"]);
  assert.match(mergeProductionRequestNotes(locked, "Keep the river shots"), /ez-photo-wait=off/);
  assert.equal(productionNotesForPromotionHandoff(locked), "Keep the river shots");
});

test("photo-wait tokens stay off the timed-script JSON line", () => {
  const timed = '[timed-script] {"mode":"timed_script","timing_mode":"authoritative","timing_source":"timed_script","duration_seconds":7,"force_exact_voiceover":true,"segments":[{"index":1,"start_seconds":0,"end_seconds":7,"duration_seconds":7,"voiceover_text":"Hello","suggested_visual":"Sign","asset_id":"still-1","speech_rate":1,"force_exact_voiceover":true}]}';
  const locked = withProductionPhotoWaitManual(timed, ["recAbcdefghijklm1"]);
  assert.match(locked, /\[timed-script\] \{/);
  assert.doesNotMatch(locked, /\[timed-script\][^\n]*ez-photo-wait/);
  assert.match(locked, /\nez-photo-wait=off/);
  assert.match(locked, /\nez-photo-reject=recAbcdefghijklm1/);
  const jsonLine = locked.split(/\n/).find((line) => line.startsWith("[timed-script]"));
  assert.ok(jsonLine);
  JSON.parse(jsonLine.replace(/^\[timed-script\]\s*/, ""));
});

test("CTA idea keys ignore cars/ride and keep train subject words", () => {
  const keys = buildIdeaLibraryKeys({
    primaryLocation: "Chicago",
    title: "Ride the CTA: Chicago trains from the platform",
    summary: "Show visitors how Chicago’s trains actually look — CTA cars at the station, tracks, and the platform crush.",
  });
  assert.ok(!keys.placeKeys.includes("chicago"));
  assert.ok(!keys.subjectKeys.includes("cars"));
  assert.ok(!keys.subjectKeys.includes("ride"));
  assert.ok(keys.subjectKeys.includes("trains") || keys.subjectKeys.includes("train"));
  assert.ok(keys.subjectKeys.includes("platform"));
  assert.ok(keys.subjectKeys.includes("cta"));
});

test("Metra idea with Ogilvie location still scans metra brand photos", () => {
  const keys = buildIdeaLibraryKeys({
    primaryLocation: "Ogilvie Station",
    title: "Metra Or The L?",
    summary: "Quick thread clarifying when to choose Metra versus the L.",
  });
  assert.ok(keys.placeKeys.includes("ogilvie"));
  assert.ok(keys.subjectKeys.includes("metra"));
  const filter = ideaLibraryFilterKeys(keys.placeKeys, keys.subjectKeys);
  assert.ok(filter.includes("ogilvie"));
  assert.ok(filter.includes("metra"), "brand subject must stay in Airtable FIND with place keys");
  assert.ok(!filter.includes("versus"));
  assert.ok(!filter.includes("thread"));

  const metraStill = rankIdeaLibraryFields({
    location: "West Chicago Metra Station, West Chicago, Illinois",
    name: "Metra 6",
    haystack: "Metra 6, metra, train station, West Chicago, commuter rail",
    ...keys,
    strongIdeaTokens: keys.subjectKeys,
    ideaTokens: ["metra", "ogilvie", "choose"],
    queryTokens: [],
    today: "2026-10-10",
    intakeDate: "2026-10-10",
  });
  assert.equal(metraStill.confidence, "high");
  assert.ok(metraStill.match_reasons.some((reason) => reason.includes("metra")));
});

test("parked-car Andersonville still is not high for a CTA idea", () => {
  const keys = buildIdeaLibraryKeys({
    primaryLocation: "Chicago",
    title: "Ride the CTA: Chicago trains from the platform",
    summary: "CTA cars at the station and the platform crush",
  });
  const patio = rankIdeaLibraryFields({
    location: "Andersonville",
    name: "Andersonville 3.jpg",
    haystack: "andersonville restaurant patio parked cars chicago street scene",
    ...keys,
    strongIdeaTokens: keys.subjectKeys,
    ideaTokens: ["chicago", "trains", "platform", "cars"],
    queryTokens: [],
  });
  assert.equal(patio, null);

  const train = rankIdeaLibraryFields({
    location: "Chicago",
    name: "CTA Train 14.jpeg",
    haystack: "cta train 14 chicago commuter train rail station train platform public transit",
    ...keys,
    strongIdeaTokens: keys.subjectKeys,
    ideaTokens: ["chicago", "trains", "platform"],
    queryTokens: [],
    today: "2026-08-29",
    intakeDate: "2026-08-29",
  });
  assert.equal(train.confidence, "high");
  assert.ok(train.match_reasons.some((reason) => reason.startsWith("asset_name:") || reason.startsWith("subject:")));
});

test("neighborhood place on Location or Asset Name stays high", () => {
  const keys = buildIdeaLibraryKeys({
    primaryLocation: "Pilsen",
    title: "Pilsen murals — color on 18th Street",
    summary: "Color on 18th Street",
  });
  const mural = rankIdeaLibraryFields({
    location: "Pilsen",
    name: "Pilsen mural 4.jpg",
    haystack: "pilsen mural 18th street chicago",
    ...keys,
    strongIdeaTokens: keys.subjectKeys,
    ideaTokens: ["pilsen", "murals", "color"],
    queryTokens: [],
  });
  assert.equal(mural.confidence, "high");
  assert.ok(mural.match_reasons.includes("location:pilsen"));
});

test("operator library search keeps museu and Museum hits", () => {
  const hay = "american museum of natural history nyc ceiling";
  assert.equal(ideaLibrarySearchHit(hay, "museu"), true);
  assert.equal(ideaLibrarySearchHit(hay, "museum"), true);
  assert.equal(ideaLibrarySearchHit(hay, "Museum"), true);
  assert.equal(ideaLibrarySearchHit(hay, "ceiling"), true);
  assert.equal(ideaLibrarySearchHit(hay, "zzz"), false);

  // "museum" is weak for place ranking but must stay an Airtable FIND key when typed.
  assert.deepEqual(ideaLibrarySearchFilterKeys(ideaLibraryTokens("Museum")), ["museum"]);
  assert.deepEqual(ideaLibrarySearchFilterKeys(ideaLibraryTokens("museu")), ["museu"]);

  const hit = rankIdeaLibraryFields({
    location: "New York",
    name: "Museum ceiling 2.jpg",
    haystack: hay,
    placeKeys: [],
    subjectKeys: [],
    strongIdeaTokens: [],
    ideaTokens: [],
    queryTokens: ["museu"],
  });
  assert.ok(hit);
  assert.equal(hit.confidence, "low");
  assert.ok(hit.match_reasons.includes("search_hit"));

  const full = rankIdeaLibraryFields({
    location: "New York",
    name: "Museum ceiling 2.jpg",
    haystack: hay,
    placeKeys: [],
    subjectKeys: [],
    strongIdeaTokens: [],
    ideaTokens: [],
    queryTokens: ["museum"],
  });
  assert.ok(full);
  assert.ok(full.match_reasons.includes("search_hit"));
});


test("ordinary idea save preserves a ready photo handoff when the selected photos meet the minimum", () => {
  const input = {
    save_production_config: true,
    platforms: ["Instagram", "Facebook"],
    content_type: "Feed Post",
    carousel_slide_count_mode: "Target range",
    carousel_slide_count_min: 1,
    carousel_slide_count_max: 4,
    carousel_image_mode: "Wait for matching photos",
    library_asset_ids: ["recPhotoA", "recPhotoB", "recPhotoC", "recPhotoD"],
    production_notes: "",
  };
  const photoWait = { status: "Ready", selectedAssetCount: 4, minimum: 1 };
  const ready = ideaProductionConfigFields(input, "", photoWait);
  assert.equal(ready.Studio_Photo_Wait_Status, undefined, "do not revert an already-ready candidate to Waiting");
  assert.deepEqual(ready.Studio_Matched_Media_Assets, input.library_asset_ids);

  const insufficient = ideaProductionConfigFields(
    { ...input, carousel_slide_count_min: 3, library_asset_ids: ["recPhotoA"] }, "", photoWait
  );
  assert.equal(insufficient.Studio_Photo_Wait_Status, "Waiting",
    "re-arm only if operator changes the selection below the new minimum");

  const initial = ideaProductionConfigFields(input, "", { status: "Waiting", selectedAssetCount: 0 });
  assert.equal(initial.Studio_Photo_Wait_Status, "Waiting");
});

test("idea save persists platforms and exact slide count", () => {
  assert.deepEqual(ideaProductionConfigFields({ title: "Only title" }), {});
  const fields = ideaProductionConfigFields({
    save_production_config: true,
    content_type: "Carousel",
    platforms: ["Facebook", "Instagram", "Instagram"],
    include_voiceover: "Yes",
    include_background_music: "No",
    include_thumbnail: "Use Profile Default",
    video_duration: 30,
    video_clip_count: "Auto",
    voiceover_tail_seconds: 2,
    carousel_slide_count: 7,
    carousel_slide_count_mode: "Exact",
    carousel_image_mode: "Manual Upload",
    production_notes: "Seven slides",
  });
  assert.deepEqual(fields.Production_Target_Platforms, ["Facebook", "Instagram"]);
  assert.equal(fields.Production_Content_Type, "Carousel");
  assert.equal(fields.Production_Carousel_Slide_Count, 7);
  assert.equal(fields.Production_Carousel_Slide_Count_Mode, "Exact");
  assert.equal(fields.Production_Video_Clip_Count, null);
  assert.equal(fields.Production_Config_Notes, "Seven slides");
});

test("idea save rejects a slide count outside 1-20", () => {
  assert.throws(() => ideaProductionConfigFields({
    save_production_config: true,
    platforms: ["Instagram"],
    carousel_slide_count: 0,
  }), /Slide count must be between 1 and 20/);
  assert.throws(() => ideaProductionConfigFields({
    save_production_config: true,
    platforms: ["Threads"],
  }), /Unsupported target platforms/);
});

test("idea save keeps origin and photo ids when production notes are blank", () => {
  const existing = "origin=autonomous\nmedia_asset_ids=recPhoto1,recPhoto2\ncluster=bridge";
  const kept = mergeIdeaProductionNotes(existing, "", null);
  assert.match(kept, /origin=autonomous/);
  assert.match(kept, /media_asset_ids=recPhoto1,recPhoto2/);
  assert.match(kept, /cluster=bridge/);
  assert.deepEqual(parseIdeaNotedMediaIds(existing), ["recPhoto1", "recPhoto2"]);
  const fields = ideaProductionConfigFields({
    save_production_config: true,
    platforms: ["Instagram"],
    production_notes: "",
  }, existing);
  assert.match(fields.Production_Config_Notes, /origin=autonomous/);
  assert.match(fields.Production_Config_Notes, /media_asset_ids=recPhoto1,recPhoto2/);
});

test("idea save persists checked library stills and does not drop origin", () => {
  const fields = ideaProductionConfigFields({
    save_production_config: true,
    platforms: ["Instagram"],
    production_notes: "Keep the river light",
    library_asset_ids: ["recStillA", "recStillA", "recStillB"],
  }, "origin=autonomous\nmedia_asset_ids=recOld");
  assert.deepEqual(fields.Studio_Matched_Media_Assets, ["recStillA", "recStillB"]);
  assert.match(fields.Production_Config_Notes, /origin=autonomous/);
  assert.match(fields.Production_Config_Notes, /media_asset_ids=recStillA,recStillB/);
  assert.match(fields.Production_Config_Notes, /Keep the river light/);
  assert.doesNotMatch(fields.Production_Config_Notes, /recOld/);
});


test("explicit AI image mode stops listening and clears auto-matched library photos", () => {
  const fields = ideaProductionConfigFields({
    save_production_config: true,
    platforms: ["Instagram"],
    content_type: "Carousel",
    carousel_slide_count_mode: "Exact",
    carousel_slide_count: 6,
    carousel_image_mode: "Make AI Generated",
  }, "media_asset_ids=recOldA,recOldB\nKeep the neon look.");

  assert.equal(fields.Production_Carousel_Image_Mode, "Make AI Generated");
  assert.equal(fields.Production_Carousel_Slide_Count_Mode, "Exact");
  assert.equal(fields.Production_Carousel_Slide_Count, 6);
  assert.equal(fields.Studio_Photo_Wait_Status, null);
  assert.equal(fields.Studio_Photo_Match_JSON, null);
  assert.deepEqual(fields.Studio_Matched_Media_Assets, []);
  assert.equal(fields.Production_Config_Notes, "Keep the neon look.");
});

test("explicit listen mode keeps the automatic listener enabled", () => {
  const fields = ideaProductionConfigFields({
    save_production_config: true,
    platforms: ["Instagram"],
    content_type: "Carousel",
    carousel_slide_count_min: 3,
    carousel_slide_count_max: 8,
    carousel_image_mode: "Wait for matching photos",
  });

  assert.equal(fields.Production_Carousel_Image_Mode, "Manual Upload");
  assert.equal(fields.Production_Carousel_Slide_Count_Mode, "Target range");
  assert.equal(fields.Studio_Photo_Wait_Status, "Waiting");
});


test("Manage Idea pause token is temporary, preserved by save, and removable", () => {
  const now = Date.parse("2026-09-27T13:00:00.000Z");
  const paused = withIdeaManagePhotoPause(
    "origin=autonomous\nmedia_asset_ids=recStillA\nKeep the bridge shot.",
    { nowMs: now, ttlMinutes: 30 }
  );
  assert.equal(ideaManagePhotoPauseActive(paused, now + 5 * 60 * 1000), true);
  assert.equal(ideaManagePhotoPauseActive(paused, now + 31 * 60 * 1000), false);
  assert.equal(
    new Date(ideaManagePhotoPauseUntil(paused)).toISOString(),
    "2026-09-27T13:30:00.000Z"
  );

  const saved = mergeIdeaProductionNotes(paused, "Keep the bridge shot.", null);
  assert.match(saved, /ez-photo-manage-pause=/);
  assert.match(saved, /origin=autonomous/);
  assert.match(saved, /media_asset_ids=recStillA/);

  const resumed = withoutIdeaManagePhotoPause(saved);
  assert.doesNotMatch(resumed, /ez-photo-manage-pause=/);
  assert.match(resumed, /origin=autonomous/);
  assert.match(resumed, /Keep the bridge shot/);
});

test("Tribeca in the title is the scan key even when the location is New York", () => {
  const keys = buildIdeaLibraryKeys({
    primaryLocation: "New York City",
    title: "Tribeca cobblestones at dusk",
    summary: "Cast-iron streets and a quiet corner in lower Manhattan.",
  });
  assert.ok(keys.placeKeys.includes("tribeca"));
  const filter = ideaLibraryFilterKeys(keys.placeKeys, keys.subjectKeys);
  assert.ok(filter.includes("tribeca"));
  assert.equal(filter.includes("york"), false);
});

test("photo pause and production-note merge keep a long storyboard line intact", () => {
  const story = "[story-first.1] " + JSON.stringify({ schema: "story-first.1", scenes: [{ visual: "x".repeat(12000) }] });
  const notes = `origin=autonomous\n${story}`;
  const paused = withIdeaManagePhotoPause(notes, { nowMs: Date.parse("2026-09-27T13:00:00.000Z") });
  assert.match(paused, /ez-photo-manage-pause=/);
  assert.ok(paused.includes(story));
  assert.ok(paused.length > 12000);
  const merged = mergeIdeaProductionNotes(paused, "Keep the bridge shot.", null);
  assert.match(merged, /Keep the bridge shot/);
  assert.ok(merged.includes(story));
});

test("NYC Jazz Clubs photo uploads remain discoverable for a Greenwich Village jazz idea", () => {
  const keys = buildIdeaLibraryKeys({
    primaryLocation: "Greenwich Village",
    title: "Two-Stop Village Jazz",
    summary: "Quick route: pre-show slice, intimate set, late-night stroll.",
  });
  assert.ok(keys.placeKeys.includes("greenwich"));
  assert.ok(keys.placeKeys.includes("village"));
  assert.ok(keys.subjectKeys.includes("jazz"));
  const filter = ideaLibraryFilterKeys(keys.placeKeys, keys.subjectKeys);
  assert.ok(filter.includes("jazz"), "Distinctive title topic must survive neighborhood prefilter");
  assert.ok(!filter.includes("stroll"), "Generic narrative topics must not flood the scan");
  const match = rankIdeaLibraryFields({
    location: "New York City",
    name: "NYC Jazz Clubs 2",
    haystack: "NYC Jazz Clubs 2, New York City, jazz club, jazz singer, nightlife, stage",
    ...keys,
    strongIdeaTokens: keys.subjectKeys,
    ideaTokens: ["two", "stop", "village", "jazz", "night"],
    queryTokens: [],
    today: "2026-10-12",
    intakeDate: "2026-10-12",
  });
  assert.equal(match?.confidence, "high");
  assert.ok(match.match_reasons.some((reason) => reason === "asset_name:jazz"));

  const unrelated = rankIdeaLibraryFields({
    location: "New York City",
    name: "NYC Street Scene",
    haystack: "New York City buildings urban street nightlife",
    ...keys,
    strongIdeaTokens: keys.subjectKeys,
    ideaTokens: ["village", "jazz", "night"],
    queryTokens: [],
  });
  assert.equal(unrelated, null, "General city photos must not be high-confidence jazz matches");
});

test("photo matching rotates beyond the first eight waiting ideas instead of starving Vizcaya", () => {
  const nowMs = Date.parse("2026-10-19T16:30:00Z");
  const candidates = Array.from({length: 63}, (_, i) => ({
    id: "rec"+String(i).padStart(14, "0"),
    createdTime: new Date(Date.parse("2026-10-18T00:00:00Z") + i*1000).toISOString(),
    fields: {
      Studio_Photo_Match_JSON: i < 52 ? JSON.stringify({evaluated_at:"2026-10-19T16:00:00Z"}) : "",
      Production_Config_Notes:"",
    }
  }));
  const selected = prioritizeWaitingIdeaPhotoScans(candidates, {limit:8,nowMs});
  assert.equal(selected.length,8);
  assert.ok(selected.every(row=>!row.fields.Studio_Photo_Match_JSON),
    "unscanned ideas outrank already-evaluated rows");
  assert.deepEqual(selected.map(row=>row.id), candidates.slice(-8).reverse().map(row=>row.id));
});

test("photo wait fairness skips Manage Idea pause and picks oldest evaluated first", () => {
  const nowMs = Date.parse("2026-10-19T16:30:00Z");
  const items=[
    {id:"recPaused00000001",fields:{Production_Config_Notes:"ez-photo-manage-pause=2026-10-19T17:00:00Z"}},
    {id:"recRecentlySeen000",fields:{Studio_Photo_Match_JSON:JSON.stringify({evaluated_at:"2026-10-19T16:20:00Z"})}},
    {id:"recOldestSeen0000",fields:{Studio_Photo_Match_JSON:JSON.stringify({evaluated_at:"2026-10-18T16:20:00Z"})}},
  ];
  const selected=prioritizeWaitingIdeaPhotoScans(items,{limit:2,nowMs});
  assert.deepEqual(selected.map(row=>row.id),["recOldestSeen0000","recRecentlySeen000"]);
});

test("legacy image matching recovery rotates equitably across all city profiles", () => {
  const profiles = ["recChicago0000001", "recNewYork0000001", "recLosAngel0000001", "recMiami00000001"];
  const rows = profiles.flatMap((profile, pi) => [0, 1, 2].map((n) => ({
    id: `recIdea${pi}${n}`,
    createdTime: `2026-10-23T06:${String(pi).padStart(2, "0")}:${String(n).padStart(2, "0")}Z`,
    fields: { Content_Profile: [profile] },
  })));
  const selected = new Set();
  for (let rotation = 0; rotation < 4; rotation += 1) {
    const batch = selectLegacyIdeaListenerCandidates(rows, { limit: 2, rotation });
    assert.equal(batch.length, 2);
    const pickedProfiles = batch.map((row) => row.fields.Content_Profile[0]);
    assert.equal(new Set(pickedProfiles).size, 2, "a city's older queue must not occupy both slots");
    for (const profile of pickedProfiles) selected.add(profile);
  }
  assert.deepEqual([...selected].sort(), [...profiles].sort(), "every profile gets a recovery slot");
});

test("one repeatedly failing Idea rotates behind untouched Ideas of the same profile", () => {
  const rows = [
    { id: "recOldFailure", createdTime: "2026-10-21T00:00:00Z",
      fields: { Content_Profile: ["recChicago0000001"], Studio_Photo_Match_JSON:
        JSON.stringify({ evaluated_at: "2026-10-24T12:00:00Z", action: "error" }) } },
    { id: "recUntouched", createdTime: "2026-10-23T00:00:00Z",
      fields: { Content_Profile: ["recChicago0000001"] } },
    { id: "recOtherProfile", createdTime: "2026-10-22T00:00:00Z",
      fields: { Content_Profile: ["recMiami00000001"] } },
  ];
  const picked = selectLegacyIdeaListenerCandidates(rows, { limit: 2, rotation: 0 });
  assert.ok(picked.some((row) => row.id === "recUntouched"));
  assert.ok(!picked.some((row) => row.id === "recOldFailure"));
});

test("legacy listener ignores unresolved profile assignment and live operator pause", () => {
  const records = [
    { id: "recUnassigned", fields: {} },
    { id: "recPaused", fields: {
      Content_Profile: ["recChicago0000001"],
      Production_Config_Notes: "ez-photo-manage-pause=2026-10-24T14:00:00Z",
    } },
    { id: "recEligible", fields: { Content_Profile: ["recMiami00000001"] } },
  ];
  assert.deepEqual(
    selectLegacyIdeaListenerCandidates(records, {
      limit: 3,
      nowMs: Date.parse("2026-10-24T13:00:00Z"),
    }).map((row) => row.id),
    ["recEligible"],
  );
});


test("photo matcher skips only explicit per-asset third-party overlay holds", () => {
  assert.equal(photoMatchSkippableOverlayReview({
    status: 422,
    message: "Asset held for third-party overlay review (review): QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW [watermark, logo]",
  }), true);
  assert.equal(photoMatchSkippableOverlayReview({ status: 422, message: "Invalid image" }), false);
  assert.equal(photoMatchSkippableOverlayReview({ status: 503, message: "Asset held for third-party overlay review" }), false);
  assert.equal(photoMatchSkippableOverlayReview({ status: 422, message: "Watermark runner unreachable" }), false);
  assert.equal(photoMatchSkippableOverlayReview(null), false);
});


test("Explore sourcing does not impose intermediate approval on canonical automatic ordinary Ideas", () => {
  const explore = { sourcingMode: "Explore", candidateStatus: "Generated" };
  assert.equal(exploreIdeaNeedsApproval({ ...explore, productionMode: "automatic", productionSource: "idea" }), false);
  assert.equal(exploreIdeaNeedsApproval({ ...explore, productionMode: "manual", productionSource: "idea" }), true);
  assert.equal(exploreIdeaNeedsApproval(explore), true);
  assert.equal(exploreIdeaNeedsApproval({ ...explore, productionMode: "automatic" }), true);
  assert.equal(exploreIdeaNeedsApproval({ ...explore, productionMode: "automatic", productionSource: "script_a_short" }), true);
  assert.equal(exploreIdeaNeedsApproval({ ...explore, candidateStatus: "Approved" }), false);
  assert.equal(exploreIdeaNeedsApproval({ sourcingMode: "Balanced", candidateStatus: "Generated" }), false);
});


test("empty Manage destination controls never emit a destructive route update (#4378)", () => {
  const fields = ideaProductionConfigFields({save_production_config:true, content_type:"", platforms:[], production_notes:"Updated notes"});
  assert.equal(Object.hasOwn(fields,"Production_Content_Type"),false);
  assert.equal(Object.hasOwn(fields,"Production_Target_Platforms"),false);
  assert.equal(fields.Production_Config_Notes,"Updated notes");
});


test("#4273 confirmed candidate media survives Prepare settings save with legacy AI image-mode default", () => {
  const ids = Array.from({length:9},(_,i)=>"rec"+String(i+1).padStart(14,"0"));
  const notes = "media_asset_ids="+ids.join(",");
  const prior = {Studio_Candidate_Manual_Selection:true,Studio_Matched_Media_Assets:ids,Studio_Photo_Wait_Status:"Not Needed",Production_Config_Notes:notes};
  const payload = {save_production_config:true,content_type:"Feed Post",platforms:["Instagram","Facebook","TikTok","YouTube"],carousel_slide_count:5,carousel_slide_count_mode:"Exact",carousel_image_mode:"Make AI Generated",production_notes:"Updated notes"};
  for (const imageMode of ["Make AI Generated","Wait for matching photos","Manual Upload"]) {
    const fields=ideaProductionConfigFields({...payload,carousel_image_mode:imageMode},notes,{status:"Not Needed",selectedAssetCount:9,preserveCandidateMedia:true});
    assert.deepEqual(parseIdeaNotedMediaIds(fields.Production_Config_Notes),ids);
    assert.equal(fields.Production_Content_Type,"Feed Post");
    assert.deepEqual(fields.Production_Target_Platforms,payload.platforms);
    for(const key of ["Studio_Matched_Media_Assets","Studio_Photo_Wait_Status","Studio_Photo_Match_JSON"]) assert.equal(Object.hasOwn(fields,key),false);
    assert.doesNotThrow(()=>assertCandidateSelectionWrite(prior,fields));
  }
  const legacy=ideaProductionConfigFields(payload,notes,{status:"Not Needed",selectedAssetCount:9});
  assert.deepEqual(legacy.Studio_Matched_Media_Assets,[]);
  assert.throws(()=>assertCandidateSelectionWrite(prior,legacy));
});

test("legacy escaped machine-note separators preserve all ordered media and canonicalize on save", () => {
  const ids = ["rec00000000000001","rec00000000000002","rec00000000000003"];
  const notes = "media_asset_ids="+ids.join(",")+"\\nez-photo-manage-pause=2026-12-12T06:47:21.613Z\\norigin=prepare-to-review";
  assert.deepEqual(parseIdeaNotedMediaIds(notes), ids);
  assert.equal(ideaManagePhotoPauseActive(notes, Date.parse("2026-12-12T06:00:00Z")), true);
  assert.equal(ideaManagePhotoPauseActive(notes, Date.parse("2026-12-14T03:00:00Z")), false);
  const saved=mergeIdeaProductionNotes(notes, undefined, ids);
  assert.equal(saved, "media_asset_ids="+ids.join(",")+"\nez-photo-manage-pause=2026-12-12T06:47:21.613Z\norigin=prepare-to-review");
  assert.equal(mergeIdeaProductionNotes("Human brief: keep literal \\norigin=as text",undefined,ids),
    "media_asset_ids="+ids.join(",")+"\nHuman brief: keep literal \\norigin=as text");
});


test("automatic photo readiness requires actual named-place evidence across profiles", () => {
  const cases = [
    ["Chicago Cultural Center", "360 CHICAGO, John Hancock Center, Chicago", "Chicago Cultural Center, The Loop, Chicago"],
    ["16th Street Murals", "Wicker Park, Chicago", "16th Street, Pilsen, Chicago"],
    ["Getty Villa", "Getty Center, Los Angeles", "Getty Villa, Pacific Palisades, Los Angeles"],
    ["Echo Park Lake", "Silver Lake, Los Angeles", "Echo Park Lake, Los Angeles"],
    ["Grand Central Terminal", "Bethesda Terrace, Central Park, Manhattan", "Grand Central Terminal, Manhattan"],
    ["Coney Island Boardwalk", "City Island, Bronx, New York", "Coney Island, Brooklyn, New York"],
    ["The High Line", "Central Park, Manhattan", "High Line, Chelsea, Manhattan"],
    ["Ocean Drive", "South Beach, Miami Beach", "Ocean Drive, South Beach, Miami Beach"],
    ["Union Station", "Los Angeles, Downtown", "Los Angeles Union Station, Los Angeles"],
  ];
  for (const [target, wrong, right] of cases) {
    const idea = {Primary_Location:target};
    assert.equal(acquisitionPhotoLocationMatches(idea,{Location:wrong,"Asset Name":target}),false,target);
    assert.equal(acquisitionPhotoLocationMatches(idea,{Location:right,"Asset Name":target}),true,target);
  }
  assert.equal(acquisitionPhotoLocationMatches({Primary_Location:"16th Street Murals"},{Location:"16th Street, Pilsen, Chicago","Asset Name":"Street traffic"}),false);
  assert.equal(acquisitionPhotoLocationMatches({Primary_Location:"Chicago citywide"},{Location:"Chicago, Pilsen"}),true);
  assert.equal(acquisitionPhotoLocationMatches({Primary_Location:"Forest Hills",Initiative:"Shining Beyond Downtown"},{Location:"Forest Hills, Queens"}),true);
  assert.equal(acquisitionPhotoLocationMatches({Primary_Location:"Forest Hills",Initiative:"Shining Beyond Downtown"},{Location:"Forest Hills Gardens, Queens"}),false);
});

test("Pilsen broad mural brief admits only classified Pilsen mural subjects, not other Chicago murals",()=>{
  const brief={Primary_Location:"16th Street Murals",Neighborhood_or_Area:"Pilsen",Candidate_Title:"Pilsen Mural Color Blast",Idea_Summary:"A fast-cut tour of striking Pilsen murals and textures."};
  const correct={Location:"Pilsen, Chicago", "Asset Name":"Photo 1",Asset_Description:"Colorful painted mural"};
  assert.equal(acquisitionPhotoLocationMatches(brief,correct),true);
  assert.equal(acquisitionPhotoLocationMatches(brief,{...correct,Location:"Wicker Park, Chicago"}),false);
  assert.equal(acquisitionPhotoLocationMatches(brief,{...correct,Asset_Description:"Unrelated building"}),false);
  assert.equal(acquisitionPhotoLocationMatches(brief,{...correct,Location:"Pilsen, Prague"}),false);
  assert.equal(acquisitionPhotoLocationMatches({...brief,Idea_Summary:"Show murals on 16th Street."},correct),false);
  assert.equal(acquisitionPhotoLocationMatches({...brief,Idea_Summary:"Show murals on 16th Street."},{...correct,Location:"16th Street Murals, Pilsen, Chicago"}),true);
});
test("Tiffany Dome brief needs actual dome subject at the Cultural Center",()=>{
  const brief={Primary_Location:"Chicago Cultural Center",Candidate_Title:"Tiffany Dome Secret"};
  assert.equal(acquisitionPhotoLocationMatches(brief,{Location:"Chicago Cultural Center, The Loop",Asset_Description:"Tiffany glass dome"}),true);
  assert.equal(acquisitionPhotoLocationMatches(brief,{Location:"Chicago Cultural Center, The Loop",Asset_Description:"Building entrance"}),false);
  assert.equal(acquisitionPhotoLocationMatches(brief,{Location:"360 Chicago, John Hancock Center",Asset_Description:"Dome"}),false);
});


test("3334: broad Koreatown nightscape brief accepts classified source photos without literal intersection metadata", () => {
  const brief = {
    Primary_Location: "Wilshire and Normandie", Neighborhood_or_Area: "Koreatown",
    Candidate_Title: "K-Town Neon Nightscape", Idea_Summary: "Photo set of Koreatown neon signs and late-night energy.",
    Required_Assets: "Neon signs, street scenes, detail shots.",
    Suggested_Visuals: "Signage close-ups, street glow, food storefronts.",
    Asset_Sourcing_Mode: "existing", Content_Profile: ["recLA"],
  };
  const location = "Koreatown, Los Angeles, California";
  const source = { Location: location, Content_Profile: ["recLA"], Media_Class: "Image",
    Asset_Role: "Raw Photo", Classification_Status: "Classified", Rights_Status: "Owned" };
  // Real catalog descriptions from the December 17 read-only inventory of #2711.
  const assets = [
    ["recLhFKKnkUblLF6q", "Koreatown 20", "Nighttime photo of a colorful Koreatown street in Los Angeles with hanging paper lanterns."],
    ["recNHPM4Fe25l6TY7", "Koreatown 16", "Nighttime photo of a Koreatown storefront with a red neon OB BEAR sign and lit awning."],
    ["recjU1synsaLXVaPb", "Koreatown 13", "Night street scene in Koreatown featuring The Wiltern theater's neon sign."],
    ["rec0ktOAaldOVifXE", "Koreatown 22", "Night street scene in Koreatown showing The Wiltern neon marquee."],
    ["reczKYti5jqhxd7Xr", "Koreatown 19", "Neon-lit close-up of a bar shelf with liquor bottles and stacked glassware."],
    ["reczW479okdZ8yaKn", "Koreatown 21", "Nighttime cityscape from Koreatown looking toward the downtown Los Angeles skyline."],
    ["rec04CIH5VCOm7gma", "Koreatown 17", "Low-angle night photo of a columned rotunda-style building in Koreatown."],
  ];
  const keys = buildIdeaLibraryKeys({ primaryLocation: brief.Primary_Location, neighborhood: brief.Neighborhood_or_Area,
    title: brief.Candidate_Title, summary: brief.Idea_Summary });
  const matches = assets.map(([id, name, description]) => {
    assert.equal(acquisitionPhotoLocationMatches(brief, {...source, "Asset Name":name, Asset_Description:description}), true, id);
    const ranked = rankIdeaLibraryFields({...keys, location, name, haystack: [location,name,description].join(" ")});
    assert.equal(ranked?.confidence, "high", id);
    return {...ranked, id, intake_date:"2026-12-17"};
  });
  const result = selectMatchedPhotos({matches, min:5, max:10, force:true});
  assert.equal(result.action,"ready");
  assert.equal(result.selected.length,7);

  const photo = {...source, "Asset Name":"Koreatown 13", Asset_Description:"Night street scene and neon marquee"};
  for (const variant of [
    { ...photo, Location:"Silver Lake, Los Angeles" },
    { ...photo, Location:"Koreatown, New York City" },
    { ...photo, Content_Profile:["recNYC"] },
    { ...photo, Content_Profile:[] },
    { ...photo, Media_Class:"Graphic", Asset_Role:"Final Output" },
    { ...photo, Rights_Status:"Unknown" },
    { ...photo, Classification_Status:"Needs Review" },
    { ...photo, Asset_Description:"Daytime architecture, bright sunshine" },
  ]) assert.equal(acquisitionPhotoLocationMatches(brief, variant),false,JSON.stringify(variant));

  for (const variant of [
    { ...brief, Idea_Summary:"Visit Wilshire and Normandie for Koreatown neon signs." },
    { ...brief, Required_Assets:"Neon signage at the intersection." },
    { ...brief, Primary_Location:"Another Street and Avenue" },
    { ...brief, Candidate_Title:"Nightscape", Idea_Summary:"Photo set of neon signs." },
    { ...brief, Asset_Sourcing_Mode:"explore" },
    { ...brief, Required_New_Image_Count:5 },
    { ...brief, Initiative:"Shining Beyond Downtown" },
  ]) assert.equal(acquisitionPhotoLocationMatches(variant,photo),false,JSON.stringify(variant));
  assert.equal(acquisitionPhotoLocationMatches({...brief,Idea_Summary:"Night photos specifically at Wilshire and Normandie"},
    {...photo,Location:"Wilshire and Normandie, Koreatown, Los Angeles"}),true);
});

test("#6221 an idea waiting for the tick is left alone until its mode is automatic", async () => {
  assert.equal(ideaWaitsForTick({ Studio_Waits_For_Tick: true, Studio_Production_Mode: "manual" }), true);
  assert.equal(ideaWaitsForTick({ Studio_Waits_For_Tick: true, Studio_Production_Mode: "automatic" }), false);
  // A manual idea from the current Studio keeps its photo listening.
  for (const marker of [undefined, null, "true", false]) assert.equal(ideaWaitsForTick({ Studio_Waits_For_Tick: marker, Studio_Production_Mode: "manual" }), false);
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("./worker-functions-03.mjs", import.meta.url), "utf8");
  const body = source.slice(source.indexOf("export async function evaluateAndMaybeAttachWaitingIdeaPhotos("));
  assert.ok(body.indexOf("ideaWaitsForTick(idea.fields)") > 0);
  assert.ok(body.indexOf("ideaWaitsForTick(idea.fields)") < body.indexOf("createDraftForIdea("));
});
test("#6221 River North photos are not Chicago River photos", () => {
  const river = { Primary_Location: "Chicago River, Chicago", Candidate_Title: "River buildings" };
  for (const Location of ["Chicago, River North", "Chicago - River North", "River North, Chicago, Illinois"]) assert.equal(placeMatches6221(river, { Location }), false);
  for (const Location of ["Chicago River, Chicago", "Chicago, Downtown Riverwalk/Chicago River", "Chicago River, River North, Chicago"]) assert.equal(placeMatches6221(river, { Location }), true);
  assert.equal(placeMatches6221({ Primary_Location: "River North" }, { Location: "Chicago, River North" }), true);
});
