import {emitIdeaAdmissionEvent} from "./idea-admission-event-hook.mjs";
import {readNarratedDraftShell,adoptNarratedDraftShell} from "./automatic-narrated-draft-shell.mjs";
import { preparedCanonicalAdmission, canonicalAdmissionNotStarted, pendingVariantAdmissionEnabled, pendingVariantAdmissionScope, pendingVariantOutputSeed } from "./canonical-admission-batch.mjs";
import { directHandoffClock, directHandoffRequestMatches, isDirectHandoffSource } from "./direct-production-handoff-sla.mjs";
import { selectedVoHandoffClock, ideaHandoffClock, canonicalArmingReceipt, genericHandoffRequestMatches, buildHandoffEntry, measureHandoffSla, recordCommittedHandoffObservation, projectHandoffRequestProfile } from "./idea-production-handoff-sla.mjs";
import { selectedVoDeliveryRequestMatches, selectedVoReady } from "./selected-voiceover-intake.mjs";
import { promotionReadAttempts, promotionHandoffNotStarted } from "./submitted-approval-recovery.mjs";
import { verifiedPendingVariantHandoff,shouldTransferPhotoPreparation } from "./ready-production-short-turn.mjs";
import {withSupabaseEgressLane} from "./supabase-egress-sample.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { recoverMiamiPartialFanout20261213, MIAMI_FANOUT_TARGET_20261213 } from "./miami-partial-fanout-recovery-20261213.mjs";
import { ownerPhotoPreparePromotionConflict } from "./owner-photo-set-plan-4522.mjs";
import { isMetaGallery4522, stagedMetaGallery4522, metaGalleryStageFields4522, completedMetaGallery4522, producerOwnsMetaGallery4522 } from "./native-gallery-lifecycle-4522.mjs";
import { nativeTikTokPreparationFields } from "./native-tiktok-preparation-4522.mjs";
import { automaticSelectedIdeaAdmission } from "./idea-auto-selected-admission.mjs";
import { readFactoryRevisionProgressReceipt } from "./factory-revision-atomic.mjs";
import { secureProductionIdSuffix } from "./secure-production-id.mjs";
import { windowsOutageProductionPaused, windowsOutageState } from "./windows-outage-control.mjs";
import { supabaseCircuitOpen as renderRefillCircuitOpen } from "./supabase-pipeline-reads.mjs";
import { concurrentRenderTrial, readConcurrentCapacity, withRenderRefill, fillRenderSlots, CONCURRENT_RENDER_MAX } from "./render-refill.mjs";
import { commitSelectedPhotoManifest } from "./selected-photo-manifest-cas.mjs";
import { commitSelectedPhotoAcceptance, selectedPhotoReadyNotes } from "./selected-photo-acceptance-cas.mjs";
import { selectedPhotoReviewFanout, safeUnapprovedSeed, reviewSeedFields } from "./selected-photo-fanout-review.mjs";
import { verifiedPreparedDraft, SELECTED_VO_PENDING, selectedVoIntentMatches, buildSelectedVoIntent, writeSelectedVoIntent, selectedVoPreparationReceipts, appendSelectedVoPreparation, selectedVoPreparedAssetMatches, selectedVoPreparationEqual, selectedVoOwnerReviewedSource, selectedVoPreparationError } from "./selected-voiceover-pending.mjs";
import { runnerWorkerLease, startRunnerWorkerLeaseHeartbeat, withIdeaDraftAdmissionLease } from "./worker-shared-admission.mjs";
import { selectedVoCandidate, selectedVoAccepted, selectedVoAcceptedMarker, exactSelectedVoIds, selectedVoMarker, selectedVoMarkerMatches, selectedVoSceneIdsMatch, selectedVoManifestMatches, selectedVoRevisionMarker, selectedVoRevisionMatches, selectedVoDeliveryIdentity } from "./selected-voiceover-intake.mjs";
import { enrichIdeaAssignedMediaKinds } from "./idea-candidate-media.mjs";
import { supabaseRest as selectedVoRest, resolveSupabaseProfileId as selectedVoProfileUuid, airtableShapedIdeaFromSupabase as selectedVoIdeaShape, studioSideTableRead as selectedVoCanonicalRead, readSupabaseExactMediaFamily } from "./supabase-pipeline-reads.mjs";
import { newIdeaProductionCapture, isExplicitManualIdea, scopedIdeaModeTransitionEnabled } from "./production-mode-capture.mjs";
import { verifiedVibeDraftInput, verifiedVibeDraftReceipt } from "./vibe-dedicated-intake.mjs";
import { assertAutomaticPhotoWaitExisting } from "./automatic-photo-wait-create.mjs";
import { verifiedAutomaticEzDraftInput, verifiedAutomaticEzDraftReceipt, automaticEzExistingDraftId, automaticEzMediaContext, automaticEzAiTarget, queueAcceptedAutomaticEz } from "./automatic-ez-intake.mjs";
import { storyFirstAutomaticHandoffEnabled, queueApprovedStoryFirst, hasStoryHandoffApproval, storyFirstReviewFanout, storyboardReviewSeedFields, storyboardFanoutInventory } from "./story-first-automatic-handoff.mjs";
import { readyProductionEnqueue, readyProductionRead, retireUnownedReadyDiscovery } from "./ready-production-queue.mjs";
import { productionModeRoutingEnabled } from "./manual-production-list.mjs";
import { claimItem4PollResume } from "./item4-poll-resume.mjs";
import { readCommittedPromotionFanout } from "./production-promotion-readback.mjs";
import { NYC_20261121_EXACT_HANDOFF, selectExactNycHandoffSlot, exactNycHandoffPreflight } from "./nyc-handoff-20261121.mjs";
import { vibeAutoReviewVerifiedSource } from "./vibe-auto-review.mjs";
import { parseStoryFirstNotes, storyFirstReadiness, validateStoryFirstSelectedMedia } from "./idea-first-storyboard.mjs";
import { reconcileApprovedStoryFirstSourcePlan } from "./story-first-production-plan-integrity.mjs";
import { r4StartConfirmed, rotateR4CandidatesAfterCursor, fairR4ProfileOrder, r4DeferredClaimCursorAllowed, r4QueueAdmissionHoldEligible, r4ExactOwnerMixEligible, r4StoryPreparationSkipped } from "./r4-queue-admission.mjs";
import { storySeedRenderStatus } from "./story-render-admission.mjs";
import { ideaProducerDirection, mergeIdeaProducerDirection } from "./idea-producer-direction.mjs";
import { scriptedShortPublishableTitle, scriptedShortExplicitTitle } from "./scripted-short-title.mjs";
import { item4EffectivePlanStatus } from "./item4-plan-integrity.mjs";
import { parseScriptedShortAssetPolicy, libraryAssetSatisfiesPolicy, recoverScriptedShortAssets, validateScriptedShortAssets } from "./scripted-short-asset-policy.mjs";
import {
  normalizeScriptedShortBrief,
  buildScriptedShortProducerPlan,
  bindScriptedShortPlanToProductionAssets,
  serializeScriptedShortProducerPlan,
  scriptedShortProducerPlanFromNotes,
  validateScriptedShortProductionConstraints,
  scriptedShortExactScenes,
  scriptedShortHonorDuration,
  scriptedShortCheckBriefRequirements,
} from "./scripted-short-producer-plan.mjs";
import { parseScriptedShortFeedback, chooseScriptedShortLibraryClip, applyScriptedShortFeedback } from "./scripted-short-feedback.mjs";
import { scriptedShortSceneDirections, scriptedShortDirectedScenes, scriptedShortApplySceneDirections } from "./scripted-short-scene-directions.mjs";
import { studioReadCarouselSlides } from "./carousel-slide-read.mjs";
import { createProfileOnboarding } from "./profile-onboarding.mjs";
import { scheduleReservationAuthorityEnabled, scheduleReservationLaneEnabled, readScheduleReservationLane } from "./schedule-reservation-authority.mjs";
import { verifyExistingAutonomousHeldSeed } from "./autonomous-held-seed-reuse-4632.mjs";
import { creativeSettingName, parseCreativeGuidance } from "./profile-creative-guidance.mjs";
import { loadOwnerGenerationForProfile } from "./owner-generation-supabase.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";
import {
  studioFactoryOpsReadSource,
  studioWriteSource,
  studioPhase6WriteSource,
  studioSupabaseConfigured,
  readSupabaseMaeOutput,
  listSupabasePipelineOutputs,
  listSupabaseScheduleGrid,
  listSupabaseContentItems,
  listSupabaseContentPlatformOutputs,
  listSupabaseOverviewPack,
  listSupabaseFactoryIdeaCandidatesPack,
  listSupabasePlanScheduleRows,
  listSupabaseDeskHealOutputs,
  listSupabaseIdeaLane,
  listSupabaseOpenProductionRequestsForIdea,
  listSupabaseOpenProductionRequestRefsForIdea,
  listSupabaseEscalatedRecoveryCandidateHints,
  listSupabaseOpenProductionRequestIdsForIdea,
  listSupabaseRevisionOpenProductionRequests,
  listSupabaseManualProductionRequests,
  syncAllProfilesPipelineToSupabase,
  syncProfilePipelineToSupabase,
  syncAirtableOutputRowToSupabase,
  STUDIO_SUPABASE_PIPELINE_READ_ROUTES,
  STUDIO_SUPABASE_PHASE4_READ_ROUTES,
  STUDIO_SUPABASE_READ_ROUTES,
} from "./supabase-pipeline-reads.mjs";
import {
  DESK_SETTING_NAME,
  DESK_CAPS_SETTING_NAME,
  DESK_MODES,
  PUBLIC_HEALTH_TARGETS,
  buildDeskInventoryPayload,
  classifyAutonomousRequest,
  classifyAutonomousRevisionLock,
  classifyAutonomousRfrGate,
  classifyAutonomousTopicCollision,
  classifyAzNotAutoFinished,
  classifyCropRow,
  classifyHealthTarget,
  classifyIntakeResidue,
  classifyNativeCover,
  classifyNativePhotoReviewStrand,
  classifyNativePhotoApproveIncomplete,
  classifyAwaitingApprovalStaleRfr,
  classifyPhantomRerender,
  classifyPreparingGap,
  classifyProduceJob,
  classifyPromotedNotRfr,
  classifyPublishDispatch,
  classifyPublishFailed,
  classifyIgCarouselTooManyChildren,
  classifyIgCarouselChildVerificationRace,
  classifyIgCarouselChildPollFailure,
  classifyIgCarouselRateLimited,
  classifyTikTokAuthSignature,
  classifyRenderRow,
  deskFailedNeedsHeal,
  deskRecoverableEscalatedError,
  isDriveMusic404Error,
  isProduceStamp422Error,
  deskTransientPublishError,
  deskTransientRenderError,
  deskWorkIdentity,
  classifyRfrLockedMissingDeliverable,
  classifyTesterCatalogAssert,
  classifyTesterNightly,
  classifyYoutubeCoverQuota,
  classifyYoutubePrivateSourceFail,
  parseDeskCaps,
  parseDeskMode,
} from "./desk-inventory.mjs";
import {
  allocateLibraryBatchNames,
  allocateLibraryUploadNames,
  combineAirtableFormulas,
  firstLinkedRecordId,
  LIBRARY_ADDED_AT_FIELD,
  LIBRARY_CROSS_SCOPE_SETTING,
  libraryAddedDateFilterFormula,
  libraryBatchNameFilterFormula,
  libraryCrossScopeEnabled,
  libraryDriveFilename,
  ideaLibraryExcludeDerivedStillFormula,
  libraryClassifyPendingFormula,
  libraryRecordIdsFilterFormula,
  parseLibraryRecordIdsParam,
  mediaAssetIsHeic,
  mediaAssetProfileScopeFormula,
  normalizeLibraryBatchBase,
  parseLibraryDateParam,
  libraryAssetAddedAt,
  resolveAssetManagerCrossScopeFlag,
  resolveLibraryCrossScopeFlag,
  resolveLibraryListSort,
  resolveLibraryUploadProfileId,
  sanitizeLibraryAssetName,
  stripLibraryAssetExtension,
} from "./asset-library.mjs";
import {
  POST_PUBLISH_RELEASE_BATCH_LIMIT,
  POST_PUBLISH_RELEASE_COOLDOWN_MS,
  POST_PUBLISH_RELEASE_DRY_RUN_SETTING,
  POST_PUBLISH_RELEASE_LIST_FIELDS,
  DESK_INVENTORY_OUTPUT_FIELDS,
  DESK_INVENTORY_REQUEST_FIELDS,
  collectPublishedR2CleanupKeys,
  contentGroupReadyForMediaRelease,
  contentItemDerivedDriveIds,
  contentItemIdFromOutput,
  dryRunFlagEnabled,
  evaluatePublishedOutputRelease,
  isFillCropAssetName,
  isFillCropPreviewKey,
  postPublishReleaseCandidateFormula,
  publishedReleaseStampFields,
} from "./post-publish-release.mjs";
import { attachCompressionJobs } from "./operations-oversized.mjs";
import {
  YOUTUBE_PRIVATE_SOURCE_HEAL_INNER,
  mpuPartRanges,
  shouldUseMultipart,
  youtubePublishAssetKey,
} from "./youtube-public-mp4.mjs";
import { item4UrlIsRenderServerVideo } from "./output-preview-source.mjs";
import {
  YOUTUBE_MANUAL_LIVE_VIDEO_HEAL_FORMULA,
  YOUTUBE_STALE_QUOTA_POLL_HEAL_FORMULA,
  isYouTubePostUrl,
  manualPublishRequiredFields,
  youtubeCompleteEligibility,
  youtubeLiveVideoIdFromFields,
  youtubeCoverQuotaParkFields,
  youtubeLiveQuotaOnly,
  youtubeManualActionRequired,
  youtubeManualCloseFields,
  youtubeManualLiveVideoHealCandidate,
  youtubeOembedUrl,
  youtubeWatchUrl,
  staleManualFlagsOnPublishedFields,
} from "./youtube-manual-publish.mjs";
import {
  AZ_EXPECTED_OUTPUT_COUNT,
  FINISHED_DESTINATION_KEYS,
  FINISHED_HORIZONTAL_KEYS,
  FINISHED_STORY_TEASER_SECONDS,
  azExpectedOutputCount,
  finishedPublishMode,
  azOutputLockHeld,
  azOutputLockIsFresh,
  azOutputLockToken,
  canonicalFinishedDestinationKey,
  capFinishedPlanItems,
  finishedCompanionStoryFields,
  finishedStoryTeaserClipFlags,
  isHorizontalFinishedAspect,
  isAzFinishedVideoOrigin,
  mergeAzOutputLock,
  pickDuplicateOutputKeepers,
  pickPlatformOutputSeedKeeper,
  shouldCreateFinishedOutput,
  uniquePlanItems,
} from "./az-finished-video.mjs";
import {
  preferAuthoritativeProductionRequest,
  promotedContentOwner,
  siblingProductionRequestsToCancel,
} from "./promotion-owner.mjs";
import {
  AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID,
  AUTONOMOUS_IDEA_CREATED_FIELD,
  AUTONOMOUS_CITY_CREATE_ATTEMPTS,
  AUTONOMOUS_CITY_CREATE_MS,
  AUTONOMOUS_IDEAS_PER_HOUR,
  AUTONOMOUS_LIBRARY_SCAN_CAP,
  AUTONOMOUS_HOUR_ASSET_DRAIN,
  AUTONOMOUS_OPEN_IDEAS_CAP,
  AUTONOMOUS_RELATED_STILL_MIN,
  AUTONOMOUS_NEWS_FEEDS,
  AUTONOMOUS_SCHEDULED_SKIP_ABOVE,
  AUTONOMOUS_SCHEDULED_TARGET,
  AUTONOMOUS_STANDARD_PLATFORMS,
  AUTONOMOUS_YOUTUBE_QUERIES,
  autonomousYoutubeQueriesForTheme,
  filterAutonomousOccupiedForProfile,
  autonomousDefaultVoiceoverSeconds,
  autonomousIdeaConflictsOccupied,
  autonomousIncomingMediaIds,
  autonomousMasterMediaIds,
  autonomousCanonicalContentType,
  autonomousPlanExtras,
  autonomousPlanOverrides,
  autonomousPreferredSubject,
  autonomousProfilesNeedingRefill,
  autonomousProfileHourOpen,
  autonomousRefillProfilesStillOpen,
  autonomousRefillScoresFromOverview,
  autonomousAtTopOfHour,
  autonomousClockForCron,
  autonomousOpenIdeasAtCap,
  autonomousOpenIdeasCreateBudget,
  autonomousOpenIdeasRoom,
  autonomousRefillSlot,
  mergeAutonomousHourProgress,
  pickAutonomousEnabledProfile,
  pickAutonomousRefillProfile,
  autonomousProfileHarvestOrder,
  autonomousRequestNeedsContinue,
  firstAutonomousResumeDraft,
  listAutonomousResumeDrafts,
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
  autonomousProduceJobInFlight,
  autonomousWaitingIsStale,
  autonomousPreparingIsStale,
  autonomousRunIsBusy,
  autonomousSlot,
  autonomousSlotAlreadyClaimed,
  buildAutonomousPickerPrompt,
  completeRelatedStillPick,
  pickRelatedUnusedStillCluster,
  planAutonomousHourIdeas,
  summarizeUnusedLibraryOverview,
  collectAutonomousOccupiedFromIdeas,
  collectAutonomousTopicCollisions,
  isAutonomousOrigin,
  mapAutonomousOccupiedRequest,
  mapYoutubeSearchItems,
  mergeAutonomousOccupied,
  parseAutonomousLastRun,
  pickAutonomousMusicAssetId,
  resolveRequiredProfileNarrationVoice,
  resolveProductionNarrationVoice,
  resolveAutonomousNarrationVoice,
  parseAutonomousPick,
  parseRssItemTitles,
  summarizeObservations,
  youtubePublishedAfterIso,
} from "./autonomous-produce.mjs";
import { exploreIdeaNeedsApproval, selectLegacyIdeaListenerCandidates, ideaAutoListenContentType, ideaManagePhotoPauseActive, ideaProductionConfigFields, mergeIdeaProductionNotes, mergeProductionRequestNotes, parseIdeaMachineNotes, parseIdeaNotedMediaIds, productionNotesForPromotionHandoff, productionPhotoWaitAutoOff, productionPhotoWaitRejectedIds, shouldAttachPhotoWaitAssets, withIdeaManagePhotoPause, withoutIdeaManagePhotoPause, withProductionPhotoWaitManual } from "./idea-photo-wait.mjs";
import { preserveProducerThreadOnEdit } from "./producer-conversation.mjs";
import {
  STUDIO_PUBLISH_RECONCILE_SCHEDULE_FORMULA,
  STUDIO_TIKTOK_INBOX_DUE_FORMULA,
  studioTikTokArmedDraftStatus,
  studioTikTokInboxIsDue,
} from "./tiktok-inbox-schedule.mjs";
import {
  tiktokResendEligibility,
  tiktokResendRearmFields,
  TIKTOK_RESEND_ERRORS,
} from "./tiktok-resend.mjs";
import {
  APPROVE_ALL_BATCH_SIZE,
  APPROVE_ALL_JOBS_SETTING,
  APPROVE_ALL_MAX_SLICES_PER_INVOKE,
  approveAllJobCounts,
  approveAllProgressMessage,
  buildApproveAllJob,
  emptyApproveAllJobStore,
  finalizeApproveAllJobStatus,
  newApproveAllJobId,
  nextPendingApproveAllItems,
  parseApproveAllJobStore,
  pruneApproveAllJobStore,
  resetFailedApproveAllItems,
  summarizeApproveAllJob,
} from "./approve-all-batch.mjs";
import {
  RENDER_STATUS_READY,
  RENDER_STATUS_WAITING_QUEUE,
  assignRenderQueuePositions,
  isActiveRemotionHold,
  isRealRemotionRetryFailure,
  isRenderQueueCandidateStatus,
  isRenderQueueWaitingStatus,
  isRenderQueueWaitingStampEligible,
  remotionHealthLooksBusy,
  remotionExecutionSlots,
  sortRenderQueueCandidates,
} from "./render-queue.mjs";
import {
  OPS_QUEUE_CONTROLS_KEY,
  OPS_QUEUE_CONTENT_FIELDS,
  OPS_QUEUE_OUTPUT_FIELDS,
  OPS_QUEUE_OUTPUT_FORMULA,
  OPS_QUEUE_RENDER_FORMULA,
  OPS_QUEUE_REVIEW_FORMULA,
  OPS_QUEUE_REQUEST_FIELDS,
  OPS_QUEUE_REQUEST_FORMULA,
  opsQueueContinuationCandidatePriority,
  applyProducePauseToJob,
  buildOpsE2eStages,
  emptyOpsQueueControls,
  isProducePaused,
  isRenderPaused,
  jobIsOpsPaused,
  mergeOpsQueueOutputRecords,
  normalizeOpsQueueControls,
  opsQueueItemTitle,
  partitionOpsQueues,
  queueLaneForStudioState,
  summarizeOpsQueueRows,
} from "./ops-queue.mjs";
import {
  FACTORY_DESK_KEY,
  emptyFactoryDeskControls,
  normalizeFactoryDeskControls,
  partitionFactoryLanes,
  pinFactoryNeedsAssets,
  unpinFactoryNeedsAssets,
} from "./factory-desk.mjs";

import {
  analyticsObservationKey,
  fetchFacebookOwnedPostAnalytics,
  fetchInstagramOwnedMediaAnalytics,
  fetchTikTokOwnedVideoAnalytics,
  fetchYouTubeOwnedVideoAnalytics,
  nativePlatformId,
  normalizeAnalyticsSnapshot,
  sanitizeAnalyticsError,
} from "./first-party-analytics.mjs";
import {
  MAE_DEFAULT_TIME_ZONE,
  MAE_PRIORITY_SCHEDULE_WINDOWS,
  MAE_SCHEDULE_HORIZON_SETTING,
  MAE_STORY_COMPANION_OFFSET_MS,
  MAE_SUGGEST_HORIZON_DAYS,
  MAE_SUGGEST_LEAD_MS,
  maeAdvancePastBlackout,
  maeBuildSuggestedScheduleMap,
  maeIsBlackoutLocalTime,
  maeIsPriorityLocalTime,
  maeNextOpenScheduleIso,
  maeNormalizeHorizonDays,
  maeNormalizeTimeZone,
  maePickBalancedSuggestedIso,
  maeResolveStorySchedule,
  maeResolveSeedSchedule,
  maeScheduleConflicts,
  maeScheduleLaneKey,
  maeScheduleNextSlot,
  maeTimeZoneFromTheme,
} from "./mae-schedule.mjs";
import {
  SCHEDULE_REGEN_JOBS_SETTING,
  createScheduleRegenJob,
  parseScheduleRegenJobStore,
  pruneScheduleRegenJobStore,
  scheduleRegenCombinationKey,
  scheduleRegenJobCounts,
  scheduleRegenProgressMessage,
  summarizeScheduleRegenJob,
  SCHEDULE_REGEN_STATUS,
} from "./schedule-regen-batch.mjs";
import {
  libraryAssetNameFindFormula,
  libraryNameHasPhrase,
  libraryNameSort,
  libraryQuotedPhrase,
} from "./library-phrase.mjs";
import {
  assignOwnedScenes,
  assignScenesToStills,
  buildTimelineFromScenes,
  ensureRelevantVideoScene,
  exactVoiceoverText,
  fallbackProposalScenes,
  fallbackScenesFromStills,
  formatTimedScriptMarkdown,
  ideaTimedScriptReady,
  mergeTimedScriptNotes,
  isStillsIdeaContentType,
  normalizeIdeaLibraryAssetIds,
  pickTimelineCatalog,
  preferredIdeaLibraryAssetIds,
  scenesFromModelPayload,
  scriptedShortProposalReady,
  singleImageFeedPostIds,
  timedScriptFromNotes,
  timelineCatalogIsRelevantVideo,
  unassignedSuggestionCount,
} from "./idea-timed-script.mjs";
import {
  assertStoryboardSceneContent,
  storyboardSceneContentErrors, exactSelectedPhotoScenes,
} from "./storyboard-scene-content.mjs";
import {
  anotherCutFromUnused,
  capVibeCutPlanItems,
  defaultVibeCutConfig,
  isHorizontalVibeCutAspect,
  isVibeCutNotes,
  mergeVibeCutIntoNotes,
  parseVibeCutDirective,
  sanitizeVibeCutSourceNotes,
  proposeVibeCuts,
  provisionalSelectsFromDuration,
  selectsFromSceneTimestamps,
  vibeCutProductionDefaults,
  vibeCutRenderSettings,
  vibeCutIdeaFields,
} from "./vibe-cut.mjs";
import {
  capabilityMatrixResponse,
  studioApplyEngagementAction,
  studioApplyPlaceReviewAction,
  studioEngagementCron,
  studioEngagementInsights,
  studioListEngagementRecommendations,
  studioListPlaceReviews,
  studioLoadEngagementSettings,
  studioRunEngagementDiscovery,
  studioRunPlaceReviewDiscovery,
  studioSaveEngagementSettings,
} from "./engagement-service.mjs";
import {
  PROFILE_SETUP_DEFAULT_FORMATS,
  PROFILE_SETUP_DEFAULT_THEMES,
  PROFILE_SETUP_PLATFORMS,
  normalizeProfileSetupState,
  profileDestinationSettingName,
  profileSetupChecklist,
  profileSetupPlatformKey,
  profileSetupPublicPlatformDescriptors,
  profileSetupSelectedPlatformLabels,
  profileSetupSettingName,
  profileSetupSlug,
} from "./profile-setup.mjs";

// Functions extracted verbatim from worker.js. No route, response, or state changes.
import {
  airtableFetch,
  STUDIO_DEFAULT_MUSIC_VOLUME,
  HttpError,
  IDEA_PHOTO_WAIT_TYPES,
  PRODUCTION_REQUEST_OUTPUT_TABLE,
  ITEM4_MEDIA_PUBLIC_BASE,
  ITEM4_LARGE_UPLOAD_PART_BYTES,
  ITEM4_RATIO_SPECS,
  ITEM4_MEDIA_ASSET_TABLE,
  STUDIO_OCCUPIED_LIST_LIMIT,
  STUDIO_OCCUPIED_LOOKBACK_MS,
  STUDIO_OCCUPIED_HORIZON_MS,
  ITEM4_VARIANT_QUEUE_TABLE,
  ITEM4_SMV1_SCENARIO_ID,
  ITEM4_VARIANT_RECIPE_VERSION,
  ITEM4_DRAIN_POST_BUDGET_MS,
  ITEM4_DRAIN_STATUS_BUDGET_MS,
  ITEM4_DRAIN_BACKGROUND_BUDGET_MS,
  ITEM4_DRAIN_PROMOTE_BUDGET_MS,
  ITEM4_DRAIN_CRON_BUDGET_MS,
  ITEM4_QUEUE_DRAIN_SCAN_FORMULA,
  PRODUCTION_REQUEST_TABLE,
  PR_CONTENT_TYPES,
  PR_PLATFORMS,
  PR_PLATFORM_ALIASES,
  PR_TRISTATE,
  PR_THUMBNAIL_MODES,
  PR_COUNT_MODES,
  PR_TEXT_MODES,
  PR_CAROUSEL_IMAGE_MODES,
  PRODUCTION_REQUEST_LIST_FIELDS,
  OPEN_PRODUCTION_REQUEST_FORMULA,
  FACTORY_REVISION_NOTE_PREFIX,
  STUDIO_OUTPUT_ROUTE_SPECS,
  STUDIO_PLATFORM_OUTPUT_TABLE,
  STUDIO_SIMILAR_WATCHLIST_SETTING,
  STUDIO_SUGGEST_HORIZON_DAYS,
  STUDIO_WATCHLIST_PLATFORMS,
  STUDIO_SIMILAR_TIMED_PLATFORMS,
  STUDIO_SIMILAR_TIMES_SETTING,
  STUDIO_SIMILAR_TIMES_TTL_MS,
  STUDIO_SIMILAR_TIMES_MIN_SAMPLE,
  STUDIO_SIMILAR_ACCOUNT_STATUS_SETTING,
  STUDIO_YOUTUBE_CREATOR_DISCOVERY_LAST_SETTING,
  STUDIO_YOUTUBE_DISCOVERY_CRON_TTL_MS,
  STUDIO_INSIGHTS_OBSERVATIONS_TABLE,
  STUDIO_INSIGHTS_LEARNED_TABLE,
  STUDIO_INSIGHTS_LEARNED_SETTING,
  STUDIO_INSIGHTS_OBSERVATIONS_SETTING,
  STUDIO_INSIGHTS_OBSERVATIONS_MAX_PER_PROFILE,
  STUDIO_INSIGHTS_SEASONS,
  STUDIO_INSIGHTS_CTA_PATTERN,
  STUDIO_HEATMAP_DAYS,
  STUDIO_HEATMAP_WINDOWS,
  STUDIO_SIMILAR_SEEDS,
  STUDIO_INSIGHTS_DISCOVERY_QUERIES,
  STUDIO_PROMOTION_CONTENT_TYPES,
  STUDIO_PROMOTION_PLATFORMS,
  STUDIO_TRISTATE,
  PHASE6_DEFAULT_VOICE_ID,
  PHASE6_GEORGE_VOICE_ID,
  STUDIO_T1_WORK_FORMULA,
  STUDIO_R4_WORK_FORMULA,
  STUDIO_RENDER_QUEUE_CANDIDATE_FORMULA,
  STUDIO_RENDER_QUEUE_ACTIVE_FORMULA,
  STUDIO_IDEA_PROFILE_TABLE_ID,
} from "./worker.js";
import {
  resolveStudioCronAuthorization,
  membershipAllowsBrand,
  respond,
  studioReadCoalesce,
  airtableBatchUpdate,
  mapPool,
  clampLimit,
  listRecords,
  f,
  studioOutputIsNativePhotoRoute,
  studioClipPublicCdnUrl,
  item4UrlIsPublicPublishCdn,
  item4FinishedMasterPlayUrl,
  studioEnsureNativePublishSlides,
  mapIdea,
  ideaPhotoWaitApplies,
  sortHighConfidenceMatches,
  selectMatchedPhotos,
  extractGoogleDriveFileId,
  googleDriveFileId,
  googleDriveDownloadUrl,
  airtableFormulaEscape,
  requestedProfileId,
  studioNormalizeProfileKey,
  studioThemeForProfile,
  studioCityLabel,
  studioScheduleTimeZoneFromTheme,
  studioScheduleTimeZoneForProfile,
  mapStudioContentProfile,
  contentProfileFilterFormula,
  listContentProfileRecords,
  resolveAuthorizedContentProfiles,
  resolveWorkingContentProfile,
  ideaRecordIdFromPath,
  loadAuthorizedIdea,
  mapProductionRequestOutput,
  outputRowsForProductionRequest,
  assertEditableProductionRequest,
  item4ParseJson,
  item4RequestIdFromPath,
  item4SafeFileName,
  item4LooksLikeVideoAsset,
  item4AssetsNeedStudioCompress,
  item4HealStaleCompressionAssets,
  item4HasVideoMasters,
  item4LooksLikeImagePreviewUrl,
  item4BuildClipPostersLocally,
  item4PlayableMediaUrl,
  item4VideoStreamPath,
  item4VideoVariantReady,
  item4AssetManifest,
  item4NormalizeSlideCaptions,
  item4ApplySlideCaptions,
  item4RequestedCaptionIsSlideDump,
  item4PreferredOverlayText,
  item4FillAiOverlayFallbacks,
  item4OverlayCaptionBySourceId,
  studioSharedRenderRerenderFields,
  item4PhotoOverlayFromCaption,
  item4MasterQueueRows,
  item4UpsertMasterQueue,
  item4SanitizeStudioImageMediaAsset,
  item4ReconcileMasterAuthority,
  item4UpdateRequestState,
  ideaLibraryIsEligibleVideo,
  ideaLibraryRejectReason,
  ideaLibraryFileBytes,
  studioAssetSourceDriveId,
  item4ProductionProfileRecord,
  item4ParseEzOrigin,
  studioFinishedOriginKind,
  studioIsFinishedPassthrough,
  studioFinishedVariantsSkipped,
  studioScheduleMs,
  studioOccupiedLinkedIds,
  studioLoadOccupiedSchedules,
  item4EffectivePhotoCount,
  item4StudioDirectiveYes,
  item4ThumbnailSource,
  item4UrlIsStudioPhotoCrop,
  studioAiThumbnailUrl,
  studioNeedsAiThumbnail,
  item4StudioThumbnailPrompt,
  item4SlideImageUrl,
  item4ResolvedVideoDurationSeconds,
  item4ReconcileCreatedPlatformOutput,
  item4CollapseDuplicatePlanOutputs,
  item4ReconcileEnabledPlanOutputs,
  buildItem4OutputPlan,
  item4VariantManifest,
  item4CoverStillUrl,
  item4PlanRatios,
  item4RequiredRatios,
  item4CoverHeroAsset,
  item4ExpectedVariantKeys,
  item4VariantTargetFileName,
  item4NormalizedCrop,
  item4CropStyleToken,
  item4MergeAssetCrops,
  item4QueueTransferId,
  item4QueueStatus,
  item4QueueRowHasAuthority,
  item4QueueRowCountsReady,
  item4RequeueTransientVariantFailures,
  item4RequeueFailedVariantsForHeal,
  item4RequeueStaleProcessing,
  item4QueueMediaAssetId,
  item4QueueDriveFileId,
  item4RelinkVariantQueueOutputs,
  item4VariantQueueRows,
  item4UpsertVariantQueue,
  item4QueueRowIsOutstanding,
  pipelineStageBackend,
  parseStudioProductionJob,
  item4PulseClipPosterJob,
  item4PulseStudioCompressJob,
  studioRequestNotesText,
  studioInvalidateOccupiedScheduleCache,
  studioIsAzFinishedVideo,
  studioIsVibeCut,
  skipsProductionApprove,
  studioChicagoWeekdayShort,
  studioAzIsStory,
  advanceAzFinishedVideo,
  enqueueStudioProductionJob,
  studioProduceHealState,
  studioLastModifiedStaleFormula,
  studioChicagoWatermarkOutput,
  studioParkChicagoWatermarkRender,
  studioRemotionPrivateDriveLocalizationReady,
} from "./worker-functions-01.mjs";
import {
  findDraftProductionRequestForIdea,
  rankStillsForIdeaPhotoWait,
  rankVideosForScriptedShortProposal,
  applyLibraryAssetsToProductionRequest,
  evaluateAndMaybeAttachWaitingIdeaPhotos,
  listLibraryBatchExistingNames,
  item4PreviewPendingRows,
  item4DrainPreviewCacheWorker,
  phase6ResolveNarrationVoice,
  phase6MakeApiConfig,
  cadenceQueueHasWork,
  studioFirstLinkedId,
  studioActivePipelineSettings,
  studioMarketName,
  studioMatchKnownPlace,
} from "./worker-functions-03.mjs";
import {
  mapOperationsProfile,
  studioSettingsByName,
  studioUpsertSetting,
  firstOpsLinkedId,
  mapOpsQueueProfileName,
  factoryLatestReviewFeedback,
  studioInternalJsonRequest,
  autonomousPlanVariantsReady,
} from "./worker-functions-04.mjs";

export function studioMediaIdsFromSourcePackage(raw) {
  const parsed = item4ParseJson(raw, null);
  const ids = [];
  const push = (value) => {
    const id = String(value || "").trim();
    if (/^rec[A-Za-z0-9]{14}$/.test(id) && !ids.includes(id)) ids.push(id);
  };
  if (Array.isArray(parsed)) {
    for (const row of parsed) {
      if (typeof row === "string") push(row);
      else if (row && typeof row === "object") {
        push(row.media_asset_record_id || row.media_asset_id || row.id);
      }
    }
    return ids;
  }
  if (parsed && typeof parsed === "object") {
    for (const row of parsed.assets || parsed.selected || parsed.items || []) {
      if (typeof row === "string") push(row);
      else if (row && typeof row === "object") {
        push(row.media_asset_record_id || row.media_asset_id || row.id);
      }
    }
  }
  return ids;
}
/*__STUDIO_WORKER_END:studioMediaIdsFromSourcePackage__*/

export function studioIdeaProxyFromProduceRequest(requestRecord, parent) {
  return {
    id: requestRecord.id,
    fields: {
      Candidate_Title: f(requestRecord, "Requested_Title") || f(parent, "Content_Title") || "",
      Primary_Location: f(requestRecord, "Primary_Location") || f(parent, "Primary_Location") || "",
      Idea_Summary: f(parent, "Idea_Summary") || f(requestRecord, "Production_Notes") || "",
      Content_Profile: f(parent, "Content_Profile") || f(requestRecord, "Brand") || [],
      Production_Carousel_Slide_Count_Min: Number(f(requestRecord, "Carousel_Slide_Count_Min") || 5) || 5,
      Production_Carousel_Slide_Count_Max: Number(f(requestRecord, "Carousel_Slide_Count_Max") || 10) || 10,
    },
  };
}
/*__STUDIO_WORKER_END:studioIdeaProxyFromProduceRequest__*/

export async function studioRecoverEscalatedMasters(env, requestRecord) {
  // Vibe Cut cannot recover by matching library stills.
  if (studioIsVibeCut(requestRecord)) {
    return { ok: false, attached: 0, already: item4AssetManifest(requestRecord).length, reason: "vibe-cut-source-video-required" };
  }
  const existing = item4ParseJson(f(requestRecord, "Studio_Master_Assets_JSON"), []);
  if (Array.isArray(existing) && existing.length) {
    return { ok: true, attached: 0, already: existing.length };
  }
  const contentId = studioFirstLinkedId(f(requestRecord, "Promoted_Content_Item"))
    || studioFirstLinkedId(f(requestRecord, "Content Items"));
  let parent = null;
  if (contentId) {
    parent = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentId).catch(() => null);
  }
  const fromParent = studioMediaIdsFromSourcePackage(f(parent, "Studio_Source_Selected_Assets_JSON"));
  if (fromParent.length) {
    const attached = await applyLibraryAssetsToProductionRequest(env, requestRecord, fromParent, { replaceWaitAssets: false });
    return { ok: attached.assets.length > 0, attached: attached.appended, already: attached.assets.length - attached.appended };
  }
  const idea = studioIdeaProxyFromProduceRequest(requestRecord, parent);
  const matches = await rankStillsForIdeaPhotoWait(env, idea);
  const min = Number(idea.fields.Production_Carousel_Slide_Count_Min || 5) || 5;
  const max = Number(idea.fields.Production_Carousel_Slide_Count_Max || 10) || 10;
  const decision = selectMatchedPhotos({ matches, min, max, pendingBatchIds: [], force: true });
  const selected = (decision.action === "ready" ? decision.selected : sortHighConfidenceMatches(matches).slice(0, max))
    .map((row) => row.id)
    .filter(Boolean);
  if (!selected.length) return { ok: false, attached: 0, already: 0 };
  const attached = await applyLibraryAssetsToProductionRequest(env, requestRecord, selected, { replaceWaitAssets: false });
  return { ok: attached.assets.length > 0, attached: attached.appended, already: attached.assets.length - attached.appended };
}
/*__STUDIO_WORKER_END:studioRecoverEscalatedMasters__*/

export async function studioHealEscalatedProduce(env, options = {}) {
  const limit = Math.max(1, Math.min(6, Number(options.limit || 4)));
  const rows = await listRecords(env, PRODUCTION_REQUEST_TABLE, {
    limit,
    sortField: "Updated_At",
    sortDirection: "desc",
    filterFormula: `AND({Test_Run_ID}=BLANK(),{Request_Status}!="Cancelled",{Studio_Production_Job_JSON}!="",OR(FIND('"step":"escalated"',{Studio_Production_Job_JSON}),FIND('"step": "escalated"',{Studio_Production_Job_JSON})))`,
  }).catch(() => []);
  const pulses = [];
  // Exact release recovery: supplement the rotating escalated census, rather
  // than letting older jobs disappear behind the bounded newest-row scan.
  const correctedSeedJobs = new Map([
    ["recmUR0lU9XleGpVr", "spj-ba9deb959f23"],
    ["recaXpL3eQKuzcpqh", "spj-1f1689873c19"],
    ["recKpFezNn1iYQRES", "spj-30cdc16e3938"],
    ["recwtqi8H2qbd4nV7", "spj-479da8579df1"],
  ]);
  const exactRows = [];
  for (const id of correctedSeedJobs.keys()) {
    const fresh = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, id).catch(() => null);
    if (fresh?.id === id) exactRows.push(fresh);
  }
  const candidates = [...new Map([...(rows || []), ...exactRows].map(row => [row.id, row])).values()];
  for (const row of candidates) {
    const job = parseStudioProductionJob(row);
    if (String(job?.step || "").trim() !== "escalated") continue;
    const err = String(job?.error || job?.heal?.last_block_error || "");
    if (correctedSeedJobs.has(row.id) && err === "Outputs are stamped but none are eligible for R3/R4/letter") {
      // No Worker status patch or counter reset. Runner must revalidate exact
      // parent/child identity and readiness after acquiring its existing lease.
      if (job?.job_id !== correctedSeedJobs.get(row.id) || job?.heal?.youtube_seed_recovery_4386_at
          || job?.error !== "Outputs are stamped but none are eligible for R3/R4/letter"
          || f(row,"Request_Status") !== "Promoted" || f(row,"Test_Run_ID")) continue;
      try {
        const result = await enqueueStudioProductionJob(env, row.id, {resume:true});
        pulses.push({key:"STUDIO_ESCALATED",id:row.id,resumed:result?.payload?.accepted===true || result?.accepted===true,
          recovery:"youtube_seed_4386",payload:result?.payload || result || null});
      } catch (error) {
        pulses.push({key:"STUDIO_ESCALATED",id:row.id,error:String(error?.message || error)});
      }
      continue;
    }
    if (/clip count mismatch/i.test(err) || isDriveMusic404Error(err) || isProduceStamp422Error(err) || !deskRecoverableEscalatedError(err || "escalated")) {
      pulses.push({ key: "STUDIO_ESCALATED", id: row.id, skipped: "not_recoverable" });
      continue;
    }
    if (/no studio master photos to crop/i.test(err)) {
      try {
        const recovered = await studioRecoverEscalatedMasters(env, row);
        if (!recovered.ok) {
          pulses.push({ key: "STUDIO_ESCALATED", id: row.id, skipped: "no_masters_to_recover" });
          continue;
        }
      } catch (error) {
        pulses.push({
          key: "STUDIO_ESCALATED",
          id: row.id,
          error: error instanceof Error ? error.message : String(error),
        });
        continue;
      }
    }
    if (/no platform outputs found/i.test(err)) {
      const contentId = studioFirstLinkedId(f(row, "Promoted_Content_Item"))
        || studioFirstLinkedId(f(row, "Content Items"));
      const parent = contentId
        ? await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentId).catch(() => null)
        : null;
      const outputs = Array.isArray(f(parent, "Platform Outputs")) ? f(parent, "Platform Outputs") : [];
      if (!outputs.length) {
        pulses.push({ key: "STUDIO_ESCALATED", id: row.id, skipped: "no_outputs" });
        continue;
      }
      // Recreated held output cards can still lack licensed music. Do not
      // reopen the renderer simply because the reverse parent link now exists.
      // Await explicit media repair; the DNP/no-schedule holds remain intact.
      const live = await listSupabaseContentPlatformOutputs(env, contentId, { limit: 60 }).catch(() => null);
      if (!Array.isArray(live)) {
        pulses.push({ key: "STUDIO_ESCALATED", id: row.id, skipped: "output_readback_unavailable" });
        continue;
      }
      if (live.some(output => f(output,"Do_Not_Publish") === true
          && String(f(output,"Render_Status") || "") === "Blocked")) {
        pulses.push({ key: "STUDIO_ESCALATED", id: row.id, skipped: "held_media_not_ready" });
        continue;
      }
    }
    const heal = studioProduceHealState(job);
    const nextJob = {
      ...job,
      step: "blocked",
      attempt: 1,
      updated_at: new Date().toISOString(),
      error: null,
      detail: "Resuming after escalated heal",
      percent: Math.max(Number(job?.percent) || 0, 12),
      heal: {
        ...heal,
        resume_count: 0,
        last_resume_at: new Date().toISOString(),
        last_block_error: err || heal.last_block_error,
        last_step: "escalated",
        escalated_at: null,
      },
    };
    try {
      await airtableFetch(env, PRODUCTION_REQUEST_TABLE, row.id, {
        method: "PATCH",
        body: JSON.stringify({
          fields: { Studio_Production_Job_JSON: JSON.stringify(nextJob), Updated_At: new Date().toISOString() },
          typecast: false,
        }),
      });
      const pulsed = await enqueueStudioProductionJob(env, row.id, { resume: true });
      pulses.push({ key: "STUDIO_ESCALATED", id: row.id, resumed: true, payload: pulsed?.payload || pulsed || null });
    } catch (error) {
      pulses.push({
        key: "STUDIO_ESCALATED",
        id: row.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  if (pulses.length) {
    console.log("Studio escalated-produce heal", JSON.stringify({
      count: pulses.length,
      pulses: pulses.map((row) => ({ key: row.key, id: row.id, skipped: row.skipped || null, error: row.error || null })),
    }));
  }
  return pulses;
}
/*__STUDIO_WORKER_END:studioHealEscalatedProduce__*/

export async function resumeStalePlatformOutputs(env, options = {}) {
  const minutes = Number(
    options.staleMinutes
    || Math.max(1, Math.round(Number(options.staleAfterMs || 120000) / 60000))
  );
  const stale = studioLastModifiedStaleFormula(minutes);
  const outputTable = env.AIRTABLE_OUTPUT_TABLE_ID;
  const pulses = [];
  const jobs = [
    {
      key: "R5",
      formula: `AND({Test_Run_ID}=BLANK(),{Render_Status}="Rendering",{Remotion_Job_ID}!="",{Final_File_URL}="",${stale})`,
      run: () => item4PulseR5Python(env, { maxRuns: 5 }),
    },
    {
      key: "T1",
      formula: `AND(${STUDIO_T1_WORK_FORMULA},${stale})`,
      run: () => item4PulseT1Python(env, { maxRuns: 1 }),
    },
    {
      key: "R4",
      formula: `AND(${STUDIO_R4_WORK_FORMULA},${stale})`,
      run: () => item4PulseR4Python(env),
    },
    {
      key: "LETTER",
      formula: `AND({Test_Run_ID}=BLANK(),{Render_Status}="Native Photo Route",OR({Output_Status}="Ready for Review",{Output_Status}="In Production"),${stale})`,
      run: () => item4PulseLetterPython(env, { maxRuns: 8 }),
    },
  ];
  for (const job of jobs) {
    const hasWork = await cadenceQueueHasWork(env, outputTable, { formula: job.formula }).catch(() => false);
    if (!hasWork) {
      pulses.push({ key: job.key, skipped: "no_stale_work" });
      continue;
    }
    try {
      const payload = await job.run();
      pulses.push({ key: job.key, pulsed: true, backend: "python", stale_minutes: minutes, payload });
    } catch (error) {
      pulses.push({ key: job.key, error: error instanceof Error ? error.message : String(error) });
    }
  }
  if (pulses.some((row) => row.pulsed)) {
    console.log("Studio output watchdog", JSON.stringify({ count: pulses.length, pulses: pulses.map((row) => ({ key: row.key, pulsed: row.pulsed || false, skipped: row.skipped || null, error: row.error || null })) }));
  }
  return pulses;
}
/*__STUDIO_WORKER_END:resumeStalePlatformOutputs__*/

export async function item4PulsePipelineStage(env, stagePath, body = {}, stageKey = null) {
  const key = stageKey || String(stagePath || "").split("/")[0].trim().toUpperCase();
  const { runnerUrl } = pipelineStageBackend(env, key);
  if (!runnerUrl) throw new HttpError(503, `Pipeline runner is not configured for stage ${stagePath}`);
  const secret = String(env.PIPELINE_RUNNER_SHARED_SECRET || "");
  const response = await fetch(`${runnerUrl}/stages/${stagePath}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { "X-Pipeline-Secret": secret } : {}),
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  return { response, payload };
}
/*__STUDIO_WORKER_END:item4PulsePipelineStage__*/

export async function item4PulseSmv1Python(env, recordId, maxRuns) {
  const ownerRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, recordId);
  const testRunId = String(f(ownerRecord, "Test_Run_ID") || "").trim();
  const { response, payload } = await item4PulsePipelineStage(env, "smv1/drain", {
    production_request_record_id: recordId,
    ...(testRunId ? { test_run_id: testRunId } : {}),
    extra: { max_runs: maxRuns },
  }, "SMV1");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python SMV1 drain failed (${response.status})`
    );
  }
  if (response.status === 202 || payload?.status === "deferred") {
    console.warn("smv1_drain_admission_deferred", { request_id: recordId,
      reason: payload?.details?.reason === "governor_admission_deferred"
        ? "governor_admission_deferred" : "runner_deferred" });
    return [];
  }
  const processed = Number(payload?.details?.processed_count || 0);
  return processed > 0 ? [`python:smv1:${recordId}`] : [];
}
/*__STUDIO_WORKER_END:item4PulseSmv1Python__*/

export async function item4PulseR2BPython(env, options = {}) {
  const body = {
    extra: { max_runs: Number(options.maxRuns || 10) },
  };
  if (options.outputRecordId) body.output_record_id = options.outputRecordId;
  if (options.testRunId) body.test_run_id = options.testRunId;
  if (options.dryRun) body.extra.dry_run = true;
  const { response, payload } = await item4PulsePipelineStage(env, "r2b", body, "R2B");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python R2B failed (${response.status})`
    );
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseR2BPython__*/

export async function item4PulseR2Python(env, options = {}) {
  const body = {
    extra: { max_runs: Number(options.maxRuns || 1) },
  };
  if (options.outputRecordId) body.output_record_id = options.outputRecordId;
  if (options.testRunId) body.test_run_id = options.testRunId;
  if (options.dryRun) body.extra.dry_run = true;
  const { response, payload } = await item4PulsePipelineStage(env, "r2", body, "R2");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python R2 failed (${response.status})`
    );
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseR2Python__*/

export async function item4PulseR3Python(env, options = {}) {
  const body = {
    extra: { max_runs: Number(options.maxRuns || 10) },
  };
  if (options.outputRecordId) body.output_record_id = options.outputRecordId;
  if (options.testRunId) body.test_run_id = options.testRunId;
  if (options.dryRun) body.extra.dry_run = true;
  const { response, payload } = await item4PulsePipelineStage(env, "r3", body, "R3");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python R3 failed (${response.status})`
    );
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseR3Python__*/

export async function item4PulseT1Python(env, options = {}) {
  const body = {
    extra: { max_runs: Number(options.maxRuns || 5) },
  };
  if (options.outputRecordId) body.output_record_id = options.outputRecordId;
  if (options.testRunId) body.test_run_id = options.testRunId;
  if (options.dryRun) body.extra.dry_run = true;
  const { response, payload } = await item4PulsePipelineStage(env, "t1", body, "T1");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python T1 failed (${response.status})`
    );
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseT1Python__*/

export async function studioGateR4ForPrivateDriveWatermark(env, options = {}) {
  const rendererReady = await studioRemotionPrivateDriveLocalizationReady(env);
  if (rendererReady) return { renderer_ready: true, parked: [] };

  const parked = [];
  const parkOne = async (row) => {
    if (!row || !studioChicagoWatermarkOutput(row)) return false;
    await studioParkChicagoWatermarkRender(env, row);
    parked.push({ id: row.id, output_id: f(row, "Output_ID") || null });
    return true;
  };

  if (options.outputRecordId) {
    const row = await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, options.outputRecordId).catch(() => null);
    if (row) await parkOne(row);
    return { renderer_ready: false, parked };
  }

  // Global R4 pulses use the pipeline-runner's own selector. Park every
  // ChicagoShining Ready-for-Render row visible in the newest batch first so
  // that selector cannot accidentally launch one against the old renderer.
  const rows = (studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env))
    ? await listSupabaseDeskHealOutputs(env, { kind: "inventory_ready_no_job", limit: 50 }).catch(() => [])
    : await listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, {
      limit: 50,
      sortField: "Output_ID",
      sortDirection: "desc",
      filterFormula: 'AND({Test_Run_ID}=BLANK(),{Render_Status}="Ready for Render",{Remotion_Job_ID}="")',
    }).catch(() => []);
  for (const row of rows || []) {
    try { await parkOne(row); } catch (error) {
      console.warn("R4 private Drive watermark gate park failed", row?.id, error);
    }
  }
  return { renderer_ready: false, parked };
}
/*__STUDIO_WORKER_END:studioGateR4ForPrivateDriveWatermark__*/

export async function studioRemotionRenderBusy(env) {
  if (concurrentRenderTrial(env)) {
    // Canonical claim integration must be released before enabling this trial.
    // Old Rendering labels are not physical slot owners. Shared-group holds
    // remain independently supplied to assignRenderQueuePositions.
    // Verify the same configured Runner used for canonical R4 dispatch.
    return readConcurrentCapacity({runnerUrl:pipelineStageBackend(env,"R4").runnerUrl});
  }
  const active = (studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env))
    ? await listSupabaseDeskHealOutputs(env, { kind: "render_active", limit: 8 }).catch(() => [])
    : await listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, {
      limit: 8,
      filterFormula: STUDIO_RENDER_QUEUE_ACTIVE_FORMULA,
    }).catch(() => []);
  if (active.length) {
    return { busy: true, activeCount: active.length, source: "airtable", activeIds: active.map((row) => row.id) };
  }
  try {
    const response = await fetch("https://render.chicagoshining.com/health", {
      method: "GET",
      headers: { Accept: "application/json", "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(4000),
    });
    if (response.ok) {
      const payload = await response.json().catch(() => ({}));
      // Unverified health is never an idle capacity observation.
      if (payload?.ok !== true || remotionHealthLooksBusy(payload)) {
        return {
          busy: true,
          activeCount: Number(payload.remotionActiveRenders || 0),
          source: "health",
          queued: Number(payload.remotionQueuedRenders || 0),
        };
      }
      if (Number.isSafeInteger(payload.remotionActiveRenders) && payload.remotionActiveRenders >= 0) {
        return { busy: false, activeCount: payload.remotionActiveRenders, source: "health" };
      }
    }
  } catch {}
    return { busy: true, activeCount: null, source: "health_unverified" };
}
/*__STUDIO_WORKER_END:studioRemotionRenderBusy__*/

export async function studioStampRenderQueueWaiting(env, rowOrId) {
  const id = typeof rowOrId === "string" ? rowOrId : rowOrId?.id;
  if (!id) return null;
  // R5 may have completed since the queue candidate scan. Fail closed on a
  // fresh authoritative read rather than overwriting Rendered/Ready for Review.
  const current = await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, id);
  // The frozen revision must stay Ready for Render until its keyed R4 attaches.
  if (!isRenderQueueWaitingStampEligible(current, f)) return null;
  if (r4ExactOwnerMixEligible(current,f)) return null;
  return airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, id, {
    method: "PATCH",
    body: JSON.stringify({
      fields: {
        Render_Status: RENDER_STATUS_WAITING_QUEUE,
      },
      typecast: true,
    }),
  });
}
/*__STUDIO_WORKER_END:studioStampRenderQueueWaiting__*/

export async function readOpsQueueControls(env) {
  try {
    const object = await env.STUDIO_MEDIA?.get?.(OPS_QUEUE_CONTROLS_KEY);
    if (!object) return emptyOpsQueueControls();
    const text = await object.text();
    return normalizeOpsQueueControls(JSON.parse(text));
  } catch {
    return emptyOpsQueueControls();
  }
}
/*__STUDIO_WORKER_END:readOpsQueueControls__*/

export async function readFactoryDeskControls(env) {
  try {
    const object = await env.STUDIO_MEDIA?.get?.(FACTORY_DESK_KEY);
    if (!object) return emptyFactoryDeskControls();
    const text = await object.text();
    return normalizeFactoryDeskControls(JSON.parse(text));
  } catch {
    return emptyFactoryDeskControls();
  }
}
/*__STUDIO_WORKER_END:readFactoryDeskControls__*/

export async function writeFactoryDeskControls(env, controls, actor = null) {
  const next = normalizeFactoryDeskControls({
    ...controls,
    updated_at: new Date().toISOString(),
    updated_by: actor || null,
  });
  await env.STUDIO_MEDIA.put(FACTORY_DESK_KEY, JSON.stringify(next), {
    httpMetadata: { contentType: "application/json" },
  });
  return next;
}
/*__STUDIO_WORKER_END:writeFactoryDeskControls__*/

export async function loadFactoryIdeaCandidates(env) {
  // Canonical output writes + a missing Supabase read flag are an outage,
  // not permission to query the former Airtable idea system.
  if (studioWriteSource(env) === "supabase" && studioFactoryOpsReadSource(env) !== "supabase") {
    console.warn("Factory photo-waiting ideas suppressed: Supabase read authority required");
    return [];
  }
  if (studioFactoryOpsReadSource(env) === "supabase") {
    try {
      const pack = await listSupabaseFactoryIdeaCandidatesPack(env);
      const profileMap = new Map((pack.profiles || []).map((row) => [row.id, row]));
      return (pack.photoWaitIdeas || []).map((record) => {
        const profile = mapOpsQueueProfileName(profileMap, f(record, "Content_Profile"));
        return {
          kind: "idea",
          id: record.id,
          idea_id: record.id,
          title: String(f(record, "Candidate_Title") || `Idea ${f(record, "Candidate_ID") || ""}`).trim(),
          ...profile,
          studio_state: "Waiting for photos",
          photo_wait_status: f(record, "Studio_Photo_Wait_Status") || "Waiting",
          production_notes: f(record, "Production_Notes") || "",
          request_status: null,
          updated_at: record?.createdTime || null,
          read_source: "supabase",
        };
      });
    } catch (error) {
      // Production runs on Supabase-only authority. An unavailable ideas pack
      // must NEVER cause an Airtable list as an implicit fallback.
      console.warn("Supabase Factory idea candidates unavailable; legacy fallback forbidden", String(error?.message || error));
      return [];
    }
  }
  if (!env.AIRTABLE_IDEA_TABLE_ID) return [];
  let ideas = null;
  let ideaReadSource = "airtable";
  if (studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)) {
    ideas = await listSupabaseIdeaLane(env, { lane: "photo_waiting", limit: 40 }).catch(() => null);
    if (Array.isArray(ideas)) ideaReadSource = "supabase";
  }
  if (!Array.isArray(ideas)) {
    ideas = await listRecords(env, env.AIRTABLE_IDEA_TABLE_ID, {
      limit: 40,
      sortField: "Candidate_ID",
      sortDirection: "desc",
      fields: [
        "Candidate_ID",
        "Candidate_Title",
        "Candidate_Status",
        "Content_Profile",
        "Studio_Photo_Wait_Status",
        "Production_Notes",
      ],
      filterFormula: "AND({Studio_Photo_Wait_Status}='Waiting',{Promoted_Content_Record_ID}=BLANK(),{Candidate_Status}!='On Hold')",
    }).catch(() => []);
  }
  const profileIds = [...new Set((ideas || [])
    .map((row) => firstOpsLinkedId(f(row, "Content_Profile")))
    .filter((id) => /^rec[A-Za-z0-9]+$/.test(id)))];
  const profileMap = new Map();
  if (profileIds.length) {
    const profiles = await listContentProfileRecords(env).catch(() => []);
    for (const profile of profiles || []) profileMap.set(profile.id, profile);
  }
  return (ideas || []).map((record) => {
    const profile = mapOpsQueueProfileName(profileMap, f(record, "Content_Profile"));
    return {
      kind: "idea",
      id: record.id,
      idea_id: record.id,
      title: String(f(record, "Candidate_Title") || `Idea ${f(record, "Candidate_ID") || ""}`).trim(),
      ...profile,
      studio_state: "Waiting for photos",
      photo_wait_status: f(record, "Studio_Photo_Wait_Status") || "Waiting",
      production_notes: f(record, "Production_Notes") || "",
      request_status: null,
      updated_at: record?.createdTime || null,
      read_source: ideaReadSource,
    };
  });
}
/*__STUDIO_WORKER_END:loadFactoryIdeaCandidates__*/

export async function writeOpsQueueControls(env, controls, actor = null) {
  const next = normalizeOpsQueueControls({
    ...controls,
    updated_at: new Date().toISOString(),
    updated_by: actor || null,
  });
  await env.STUDIO_MEDIA.put(OPS_QUEUE_CONTROLS_KEY, JSON.stringify(next), {
    httpMetadata: { contentType: "application/json" },
  });
  return next;
}
/*__STUDIO_WORKER_END:writeOpsQueueControls__*/

export async function studioLoadRenderQueueCandidates(env, { limit = 80, fields = null, controls = null, admissionOnly = false } = {}) {
  const fieldList = Array.isArray(fields) ? fields.filter(Boolean) : [];
  const rows = (studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env))
    ? await listSupabaseDeskHealOutputs(env, { kind: "render_queue", limit, sortDirection: "asc", admissionOnly, queueDiscoveryOnly: true }).catch(() => [])
    : await listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, {
      limit,
      sortField: "Output_ID",
      sortDirection: "asc",
      filterFormula: STUDIO_RENDER_QUEUE_CANDIDATE_FORMULA,
      ...(fieldList.length ? { fields: fieldList } : {}),
    }).catch(() => []);
  return sortRenderQueueCandidates(rows, f, controls);
}
/*__STUDIO_WORKER_END:studioLoadRenderQueueCandidates__*/

export function studioRenderAudioPreflight(row) {
  const mode = (name) => String(f(row, name) || "").trim().toLowerCase();
  const voice = mode("Studio_Effective_Voiceover_Mode") === "yes";
  const music = mode("Studio_Effective_Background_Music_Mode") === "yes";
  if (voice) {
    const missingVoice = !String(f(row, "Voiceover_URL") || "").trim();
    const story = [f(row, "Studio_Output_Type"), f(row, "Output_Type"), f(row, "Format")]
      .some(v => /^story$/i.test(String(v || "").trim()));
    // Only generated Story work may enter R4 to prepare its own narration.
    // This is admission to preparation, not permission to render silently.
    const prepareStory = missingVoice && story && String(f(row, "Output_Filename") || "").startsWith("studio-");
    if (missingVoice && !prepareStory) return "voiceover_missing";
    const seconds = Number(f(row, "Voiceover_Duration_Seconds")
      || f(row, "Studio_Effective_Voiceover_Duration_Seconds") || 0);
    const frames = Number(f(row, "Render_Total_Frames") || 0);
    if (!prepareStory && (!(seconds > 0) || !(frames > 0) || frames / 30 < seconds + 0.1))
      return "voiceover_exceeds_video";
  }
  if (music && !String(
    f(row, "Music_URL") || f(row, "Preferred_Music_URL") || f(row, "Selected_Music_URL") || ""
  ).trim()) return "background_music_missing";
  if (music && !(Number(f(row, "Music_Volume")) > 0)) return "background_music_muted";
  return null;
}
/*__STUDIO_WORKER_END:studioRenderAudioPreflight__*/

export async function studioAdmitRenderQueue(env, options = {}) {
  const trial=concurrentRenderTrial(env) && !options.testRunId;
  if(trial){
    if(windowsOutageProductionPaused()||windowsOutageState().active||renderRefillCircuitOpen()||
       studioWriteSource(env)!=="supabase"||!studioSupabaseConfigured(env))
      return {admitted:false,reason:"render_refill_governed_pause"};
    // One cross-isolate wake owner; no DB reads while the renderer is full.
    return withRenderRefill(env.STUDIO_MEDIA, assertOwned=>fillRenderSlots({
      assertOwned, capacity:async()=>{
        if(windowsOutageProductionPaused()||windowsOutageState().active||renderRefillCircuitOpen())return 0;
        return studioRemotionRenderBusy(env);
      }, admitOne, maxStarts:CONCURRENT_RENDER_MAX,
    }));
  }
  return admitOne(async()=>{});
  async function admitOne(assertOwned) {
  if (windowsOutageProductionPaused()) return { admitted: false, reason: "windows_outage_paused", waiting: null, started: null };
  const controls = options.controls || await readOpsQueueControls(env);
  const candidates = await studioLoadRenderQueueCandidates(env, {
    limit: Number(options.limit || 80),
    controls,
    admissionOnly: trial,
  });
  if (!candidates.length) {
    return { admitted: false, reason: "no_candidates", waiting: 0, started: null, controls };
  }
  const activeHolds = (studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env))
    ? await listSupabaseDeskHealOutputs(env, { kind: "render_active", limit: 16 }).catch(error => { if(trial)throw error; return []; })
    : await listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, {
      limit: 16,
      filterFormula: STUDIO_RENDER_QUEUE_ACTIVE_FORMULA,
    }).catch(() => []);
  // A stale Airtable "Rendering" hold can block every Story indefinitely even
  // when the real renderer has zero active jobs. First run the existing R5
  // poll/reconciliation against saved job IDs, then re-check canonical holds.
  // Never infer an idle renderer alone permits a second R4 start.
  let busy = await studioRemotionRenderBusy(env);
  let staleHoldRecovery = null;
  if (busy.busy && busy.source === "airtable") {
    try {
      const recovered = await item4PulseR5Python(env, { maxRuns: 5 });
      staleHoldRecovery = { attempted: true, status: recovered?.status || null };
      busy = await studioRemotionRenderBusy(env);
    } catch (error) {
      staleHoldRecovery = {
        attempted: true,
        error: error instanceof Error ? error.message : String(error),
      };
      busy = { ...busy, busy: true };
    }
  }
  // One Remotion admission per shared 9:16 short group — siblings wait for produce
  // to copy Final_File_URL, they do not each claim a render slot.
  const { byId, total, admitCandidates } = assignRenderQueuePositions(candidates, f, {
    activeHolds,
    controls,
  });
  let stampedWaiting = 0;
  for (const row of (trial ? candidates.slice(0,4) : candidates)) {
    if (!isRenderQueueWaitingStatus(f(row, "Render_Status"))) {
      const stamped = await studioStampRenderQueueWaiting(env, row).catch(() => null);
      if (stamped) stampedWaiting += 1;
    }
  }
  if (busy.busy) {
    return {
      admitted: false,
      reason: "remotion_slot_busy",
      waiting: total,
      stamped_waiting: stampedWaiting,
      busy,
      stale_hold_recovery: staleHoldRecovery,
      queue: [...byId.values()],
      shared_siblings_waiting: Math.max(0, candidates.length - total),
      controls,
    };
  }
  const cursorKey = "ops/r4-skip-cursor-v1";
  const profileCursorKey = "ops/r4-last-confirmed-profile-v1";
  const [cursorObject, profileObject] = await Promise.all([
    env.STUDIO_MEDIA.get(cursorKey).catch(() => null),
    env.STUDIO_MEDIA.get(profileCursorKey).catch(() => null),
  ]);
  const cursor = cursorObject ? await cursorObject.text().catch(() => null) : null;
  const lastProfile = profileObject ? await profileObject.text().catch(() => null) : null;
  // Round-robin by profile but preserve FIFO inside each lane. Never change
  // the single Remotion slot, operator priorities, or shared-render ownership.
  const fairCandidates = fairR4ProfileOrder(admitCandidates, lastProfile, controls, f);
  const queueOrder = rotateR4CandidatesAfterCursor(fairCandidates, cursor, controls);
  if (!queueOrder.length) {
    return {
      admitted: false,
      reason: "shared_render_hold",
      waiting: total,
      stamped_waiting: stampedWaiting,
      busy,
      queue: [...byId.values()],
      shared_siblings_waiting: Math.max(0, candidates.length - total),
      controls,
    };
  }

  // A skipped StageResult is HTTP 200 but does not hold the Remotion slot.
  // Try a few distinct heads per tick, only for explicit no-launch reasons.
  // Never start another render after an ambiguous result or a busy slot.
  const safeSkippedReasons = new Set([
    "no_eligible_platform_output",
    "waiting_for_timing",
    "waiting_for_voiceover",
    "unfetchable_render_source",
    "stale_render_package",
    "studio_visual_integrity_blocked",
    "voiceover_exceeds_video",
    "private_drive_watermark_renderer_not_updated",
  ]);
  // Obsolete R2 priorities (#2777-#2786 are already rendered/published) are
  // not operator priority for this queue. Otherwise an old pinned list
  // keeps maxAttempts at one and suppresses the durable skip cursor forever.
  const eligibleAdmitIds = new Set(queueOrder.map(row => String(row?.id || "")));
  const manualPriority = Array.isArray(controls?.render_priority) &&
    controls.render_priority.some(id => eligibleAdmitIds.has(String(id)));
  const maxAttempts = manualPriority ? 1 : Math.min(4, queueOrder.length);
  const skipped = [];
  for (const head of queueOrder.slice(0, maxAttempts)) {
    // Candidate enumeration can predate an R5 completion or parallel cron.
    // Never turn a subsequently Rendered / reviewable output back to Ready.
    let latest;
    try {
      latest = await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, head.id);
    } catch (error) {
      return {
        admitted: false, reason: "r4_preflight_read_failed", head: head.id,
        waiting: total, skipped,
        error: error instanceof Error ? error.message : String(error),
      };
    }
    const currentRenderStatus = String(f(latest, "Render_Status") || "").trim();
    const currentOutputStatus = String(f(latest, "Output_Status") || "").trim();
    const expectedTestRun = String(options.testRunId || "").trim();
    if (
      !["Ready for Render", "Waiting in Render Queue"].includes(currentRenderStatus) ||
      ["Rendered", "Ready for Review", "Approved", "Approved for Publishing", "Published"].includes(currentOutputStatus) ||
      String(f(latest, "Test_Run_ID") || "").trim() !== expectedTestRun ||
      Boolean(String(f(latest, "Remotion_Job_ID") || "").trim()) ||
      Boolean(String(f(latest, "Final_File_URL") || "").trim())
    ) {
      skipped.push({ id: head.id, reason: "no_longer_eligible" });
      await env.STUDIO_MEDIA.put(cursorKey, head.id).catch(() => null);
      continue;
    }
    // Recheck the same canonical hold policy against the fresh record before
    // any status stamp or R4 pulse; preserve the explicit publish-only recovery hold.
    if (trial && !r4QueueAdmissionHoldEligible(latest, f)) {
      skipped.push({ id: head.id, reason: "render_hold" });
      await env.STUDIO_MEDIA.put(cursorKey, head.id).catch(() => null);
      continue;
    }
    const missingAudio = studioRenderAudioPreflight(latest);
    if (missingAudio) {
      skipped.push({ id: head.id, reason: missingAudio });
      await env.STUDIO_MEDIA.put(cursorKey, head.id).catch(() => null);
      continue;
    }
    try {
      // No ordinary status stamp on the exact already-claimed revision.
      if (!r4ExactOwnerMixEligible(latest,f)) await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, head.id, {
        method: "PATCH",
        body: JSON.stringify({
          fields: { Render_Status: RENDER_STATUS_READY },
          typecast: true,
        }),
      });
    } catch (error) {
      return {
        admitted: false, reason: "r4_ready_patch_failed", head: head.id,
        waiting: total, skipped,
        error: error instanceof Error ? error.message : String(error),
      };
    }

    let started;
    try {
      await assertOwned();
      if(trial && (windowsOutageProductionPaused()||windowsOutageState().active||renderRefillCircuitOpen()))return {admitted:false,reason:"render_refill_governed_pause"};
      started = await item4PulseR4Python(env, {
        outputRecordId: head.id,
        forceSlot: true,
        testRunId: options.testRunId,
      });
    } catch (error) {
      return {
        admitted: false, reason: "r4_start_failed", head: head.id,
        waiting: total, skipped,
        error: error instanceof Error ? error.message : String(error),
      };
    }

    if (r4StartConfirmed(started)) {
      await env.STUDIO_MEDIA.put(cursorKey, head.id).catch(() => null);
      const startedProfile = firstOpsLinkedId(f(head, "Content_Profile"));
      if (startedProfile) {
        await env.STUDIO_MEDIA.put(profileCursorKey, startedProfile).catch(() => null);
      }
      return {
        admitted: true, reason: "started_head", head: head.id,
        waiting: Math.max(0, total - 1), stamped_waiting: stampedWaiting,
        started, skipped,
        shared_siblings_waiting: Math.max(0, candidates.length - total),
      };
    }

    const skipReason = String(started?.details?.run?.reason || started?.details?.reason || "").trim();
    if ((started?.status === "skipped" && safeSkippedReasons.has(skipReason)) ||
        r4StoryPreparationSkipped(started, head.id)) {
      skipped.push({ id: head.id, reason: skipReason });
      await env.STUDIO_MEDIA.put(cursorKey, head.id).catch(() => null);
      continue;
    }

    // Never try another launch in this same wake after ambiguity. On the
    // next wake, rotate past this exact fenced owner; its claim/group
    // remains intact and the host capacity check must pass again.
    let deferredCursor=false;
    if(trial && r4DeferredClaimCursorAllowed(started,head.id,manualPriority)){
      try{
        await assertOwned();
        deferredCursor=Boolean(await env.STUDIO_MEDIA.put(cursorKey,head.id));
      }catch{}
    }
    return {
      admitted: false, reason: "r4_launch_not_confirmed", head: head.id,
      waiting: total, started, skipped, deferred_cursor:deferredCursor,
    };
  }
  return {
    admitted: false, reason: "no_render_started", waiting: total,
    attempted: skipped.length, skipped,
    stamped_waiting: stampedWaiting,
  };
  }
}
/*__STUDIO_WORKER_END:studioAdmitRenderQueue__*/

export async function item4PulseR4Python(env, options = {}) {
  const gate = await studioGateR4ForPrivateDriveWatermark(env, options);
  if (options.outputRecordId && gate.parked.length) {
    return {
      status: "skipped",
      message: "R4 parked until Remotion private Drive watermark localization is live",
      details: {
        reason: "private_drive_watermark_renderer_not_updated",
        parked: gate.parked,
      },
    };
  }

  if (!options.outputRecordId && !options.forceSlot && !options.dryRun) {
    // Global cadence pulses must use the single-slot admitter so Ready rows
    // wait in line instead of all being stamped Rendering.
    const admitted = await studioAdmitRenderQueue(env, { testRunId: options.testRunId });
    return {
      status: admitted.admitted ? "ok" : "queued",
      processed: Boolean(admitted.admitted),
      message: admitted.admitted
        ? "Started the next render from the queue"
        : "Remotion slot busy or no queue candidates",
      details: admitted,
    };
  }

  if (options.outputRecordId && !options.forceSlot) {
    const busy = await studioRemotionRenderBusy(env);
    if (busy.busy) {
      await studioStampRenderQueueWaiting(env, options.outputRecordId).catch(() => null);
      return {
        status: "queued",
        processed: false,
        message: "Waiting in render queue — Remotion slot is busy",
        details: {
          reason: "remotion_slot_busy",
          busy,
        },
      };
    }
  }

  const body = { extra: {} };
  if (options.outputRecordId) body.output_record_id = options.outputRecordId;
  if (options.testRunId) body.test_run_id = options.testRunId;
  if (options.dryRun) body.extra.dry_run = true;
  const { response, payload } = await item4PulsePipelineStage(env, "r4", body, "R4");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python R4 failed (${response.status})`
    );
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseR4Python__*/

export async function item4PulseR5Python(env, options = {}) {
  const body = {
    extra: { max_runs: Number(options.maxRuns || 5) },
  };
  if (options.outputRecordId) body.output_record_id = options.outputRecordId;
  if (options.testRunId) body.test_run_id = options.testRunId;
  if (options.dryRun) body.extra.dry_run = true;
  const { response, payload } = await item4PulsePipelineStage(env, "r5", body, "R5");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python R5 failed (${response.status})`
    );
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseR5Python__*/

export async function item4PulseLetterPython(env, options = {}) {
  const runnerUrl = String(env.PIPELINE_RUNNER_URL || "").trim().replace(/\/+$/, "");
  if (!runnerUrl) {
    console.warn("native JPEG lettering skipped: PIPELINE_RUNNER_URL is not set");
    return { skipped: "no-runner" };
  }
  const secret = String(env.PIPELINE_RUNNER_SHARED_SECRET || "");
  const body = {
    extra: { max_runs: Number(options.maxRuns || 8) },
  };
  if (options.outputRecordId) body.output_record_id = options.outputRecordId;
  if (options.testRunId) body.test_run_id = options.testRunId;
  if (options.dryRun) body.extra.dry_run = true;
  const response = await fetch(`${runnerUrl}/stages/letter`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { "X-Pipeline-Secret": secret } : {}),
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.warn("native JPEG lettering failed", response.status, payload?.message || payload?.error || "");
    return { ok: false, status: response.status, payload };
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseLetterPython__*/

export async function item4RefreshNativeLetteredSlides(env, outputId) {
  const refreshed = await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, outputId);
  await studioEnsureNativePublishSlides(env, refreshed);
  return refreshed;
}
/*__STUDIO_WORKER_END:item4RefreshNativeLetteredSlides__*/

export async function item4PulseRR2Python(env, options = {}) {
  const body = {
    extra: {},
  };
  if (options.outputRecordId) body.output_record_id = options.outputRecordId;
  if (options.decision) body.extra.decision = options.decision;
  if (options.dryRun) body.extra.dry_run = true;
  if (options.skipPublisherStart) body.extra.skip_publisher_start = true;
  const { response, payload } = await item4PulsePipelineStage(env, "rr2", body, "RR2");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python RR2 failed (${response.status})`
    );
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseRR2Python__*/

export async function handleRr2ReviewDecision(request, env, url) {
  let recordId = String(url.searchParams.get("record_id") || url.searchParams.get("output_record_id") || "").trim();
  let decision = String(url.searchParams.get("decision") || "").trim();
  if (request.method === "POST" && (!recordId || !decision)) {
    try {
      const payload = await request.clone().json();
      recordId = recordId || String(payload?.record_id || payload?.output_record_id || "").trim();
      decision = decision || String(payload?.decision || "").trim();
    } catch {}
  }
  try {
    const payload = await item4PulseRR2Python(env, {
      outputRecordId: recordId,
      decision,
    });
    const run = payload?.details?.run || {};
    const message = payload?.message || "Review decision received";
    const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;padding:24px;"><h1>Render review decision</h1><p>${message}</p><p>Output ${run.output_id || recordId}: ${run.decision_label || decision || "no decision"}</p></body></html>`;
    return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=UTF-8" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return new Response(`RR2 failed: ${message}`, { status: error instanceof HttpError ? error.status : 500, headers: { "Content-Type": "text/plain; charset=UTF-8" } });
  }
}
/*__STUDIO_WORKER_END:handleRr2ReviewDecision__*/

export async function item4PulseRR1Python(env, options = {}) {
  const body = {
    extra: { max_runs: Number(options.maxRuns || 10) },
  };
  if (options.outputRecordId) body.output_record_id = options.outputRecordId;
  if (options.testRunId) body.test_run_id = options.testRunId;
  if (options.dryRun) body.extra.dry_run = true;
  const { response, payload } = await item4PulsePipelineStage(env, "rr1", body, "RR1");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python RR1 failed (${response.status})`
    );
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseRR1Python__*/

export async function item4PulseP1Python(env, options = {}) {
  const body = {
    content_item_record_id: options.contentItemId || undefined,
    test_run_id: options.testRunId || undefined,
    extra: {
      max_runs: options.maxRuns || 1,
      ...(options.dryRun ? { dry_run: true } : {}),
      ...(options.triggerNext === false ? { trigger_next: false } : {}),
    },
  };
  const { response, payload } = await item4PulsePipelineStage(env, "p1", body, "P1");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python P1 failed (${response.status})`
    );
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseP1Python__*/

export async function item4PulseP2Python(env, contentItemId, requestRecord = {}, options = {}) {
  const testRunId = String(f(requestRecord, "Test_Run_ID") || options.testRunId || "").trim();
  const body = {
    content_item_record_id: contentItemId,
    test_run_id: testRunId || undefined,
  };
  if (options.dryRun) body.extra = { dry_run: true };
  const { response, payload } = await item4PulsePipelineStage(env, "p2", body, "P2");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python P2 failed (${response.status})`
    );
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseP2Python__*/

export async function item4PulseP3Python(env, contentItemId, requestRecord = {}, options = {}) {
  const testRunId = String(f(requestRecord, "Test_Run_ID") || options.testRunId || "").trim();
  const body = {
    content_item_record_id: contentItemId,
    test_run_id: testRunId || undefined,
  };
  if (options.dryRun) body.extra = { dry_run: true };
  const { response, payload } = await item4PulsePipelineStage(env, "p3", body, "P3");
  if (!response.ok) {
    throw new HttpError(
      response.status,
      payload?.message || payload?.error || `Python P3 failed (${response.status})`
    );
  }
  return payload;
}
/*__STUDIO_WORKER_END:item4PulseP3Python__*/

export async function item4SetSmv1SelectorFormula(env, formula) {
  const { makeApiBase, headers } = await phase6MakeApiConfig(env);
  const read = async () => {
    const r=await fetch(`${makeApiBase}/scenarios/${ITEM4_SMV1_SCENARIO_ID}/blueprint?draft=false`,{method:"GET",headers});
    const raw=await r.text(); if(!r.ok) throw new HttpError(r.status,`SMV1 selector read failed (${r.status}): ${raw.slice(0,240)}`);
    const b=raw?JSON.parse(raw):{}; const w=b?.blueprint??b?.response?.blueprint??b; return typeof w==="string"?JSON.parse(w):w;
  };
  const find=(flow,id)=>{for(const n of flow||[]){if(Number(n?.id)===Number(id))return n;for(const route of n?.routes||[]){const x=find(route?.flow||[],id);if(x)return x;}}return null;};
  const bp=await read(); const m=find(bp?.flow||[],1);
  if(!m||m.module!=="airtable:ActionSearchRecords"||String(m?.mapper?.maxRecords||"")!=="1") throw new HttpError(409,"SMV1 Module 1 selector contract drifted");
  if(String(m?.mapper?.formula||"")===formula)return false; m.mapper.formula=formula;
  const patch=await fetch(`${makeApiBase}/scenarios/${ITEM4_SMV1_SCENARIO_ID}?confirmed=true`,{method:"PATCH",headers,body:JSON.stringify({blueprint:JSON.stringify(bp)})});
  const pr=await patch.text();if(!patch.ok)throw new HttpError(patch.status,`SMV1 selector patch failed (${patch.status}): ${pr.slice(0,240)}`);
  const vb=await read();const vm=find(vb?.flow||[],1);if(String(vm?.mapper?.formula||"")!==formula||String(vm?.mapper?.maxRecords||"")!=="1")throw new HttpError(502,"SMV1 selector verification failed");return true;
}
/*__STUDIO_WORKER_END:item4SetSmv1SelectorFormula__*/

export async function item4DrainVariantWorker(env, recordId, maxRuns, options = {}) {
  // Make SMV1 is retired. Crops, Drive authority, and preview cache run on
  // the local Python runner. Do not PATCH or pulse scenario 5894885.
  void options;
  return item4PulseSmv1Python(env, recordId, maxRuns);
}
/*__STUDIO_WORKER_END:item4DrainVariantWorker__*/

export async function item4ListPendingQueueRequestIds(env) {
  const rows = await listRecords(env, ITEM4_VARIANT_QUEUE_TABLE, {
    limit: 100,
    filterFormula: ITEM4_QUEUE_DRAIN_SCAN_FORMULA,
  }).catch((error) => {
    console.warn("Item 4 pending queue scan failed", error);
    return [];
  });
  return [...new Set(
    (Array.isArray(rows) ? rows : [])
      .map((row) => String(f(row, "Production_Request_Record_ID") || "").trim())
      .filter((id) => /^rec[A-Za-z0-9]+$/.test(id))
  )];
}
/*__STUDIO_WORKER_END:item4ListPendingQueueRequestIds__*/

/**
 * Rescue a verified Vibe original whose upload and compression finished but
 * whose Google Drive authority queue never received a runner claim.
 * One bounded request per minute; only the exact existing transfer is resumed.
 * Never advances approval or publishes while the source lacks Drive authority.
 */
export async function item4HealPendingVibeMasterTransfer(env) {
  if (studioWriteSource(env) !== "supabase" || studioPhase6WriteSource(env) !== "supabase") {
    return { attempted: false, reason: "supabase-authority-required" };
  }
  const rows = await listRecords(env, ITEM4_VARIANT_QUEUE_TABLE, {
    limit: 5,
    filterFormula: 'AND({Test_Run_ID}=BLANK(),{Asset_Kind}="Master Original",{Transfer_Status}="Pending")',
  });
  for (const row of rows) {
    const id = String(f(row, "Production_Request_Record_ID") || "").trim();
    const assetId = String(f(row, "Source_Asset_ID") || "").trim();
    const transferId = String(f(row, "Transfer_ID") || "").trim();
    if (!/^rec[A-Za-z0-9]+$/.test(id) || !assetId || transferId !== `ITEM4-MASTER-${id}-${assetId}`) continue;
    const request = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, id).catch(() => null);
    if (!request || !studioIsVibeCut(request) || productionRequestRevisionOpen(request)) continue;
    if (!["Draft", "Ready"].includes(String(f(request, "Request_Status") || ""))) continue;
    const assets = item4AssetManifest(request);
    if (assets.length !== 1 || String(assets[0]?.id || "") !== assetId) continue;
    const asset = assets[0];
    if (String(asset?.upload_status || "") !== "complete"
        || !["ready", "skipped"].includes(String(asset?.compression_status || "").toLowerCase())
        || !String(asset?.r2_key || "").startsWith("studio/master-assets/")
        || String(asset.r2_key) !== String(f(row, "Source_R2_Key") || "")
        || asset.google_drive_file_id || asset.media_asset_record_id) continue;
    // Master transfer is a large, long-running operation. Let the runner
    // acknowledge immediately, and process in its deduplicated background job.
    const { response, payload } = await item4PulsePipelineStage(env, "smv1/drain", {
      production_request_record_id: id,
      extra: { max_runs: 1, async_master_recovery: true, source_asset_id: assetId },
    }, "SMV1");
    if (!response.ok) throw new HttpError(response.status,
      payload?.message || payload?.error || "Vibe master transfer was not accepted by runner");
    return { attempted: true, request_id: id, asset_id: assetId, runner_status: payload?.status || null };
  }
  // A background SMV1 job may finish after its initiating HTTP request has
  // closed. Reconcile the actual Drive/media receipts on the next minute tick;
  // this unlocks the existing automated Vibe-to-human-review dispatcher.
  const readyRows = await listRecords(env, ITEM4_VARIANT_QUEUE_TABLE, {
    limit: 10,
    filterFormula: 'AND({Test_Run_ID}=BLANK(),{Asset_Kind}="Master Original",{Transfer_Status}="Ready",{Preview_Status}="Pending")',
  });
  for (const row of readyRows) {
    const id = String(f(row, "Production_Request_Record_ID") || "").trim();
    const assetId = String(f(row, "Source_Asset_ID") || "").trim();
    if (!/^rec[A-Za-z0-9]+$/.test(id) || !assetId
      || String(f(row, "Transfer_ID") || "") !== `ITEM4-MASTER-${id}-${assetId}`
      || !String(f(row, "Drive_File_ID") || "")
      || !String(f(row, "Media_Asset_Record_ID") || "")) continue;
    const request = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, id).catch(() => null);
    if (!request || !studioIsVibeCut(request)
      || String(f(request, "Studio_Master_Asset_Status") || "") === "Ready") continue;
    const assets = item4AssetManifest(request);
    if (assets.length !== 1 || String(assets[0]?.id || "") !== assetId
      || String(assets[0]?.upload_status || "") !== "complete") continue;
    const reconciled = await item4ReconcileMasterAuthority(env, id, request);
    return { attempted: true, request_id: id,
      authority_status: reconciled.status || null, reason: "verified-drive-receipt-reconciled" };
  }
  // The original is saved to Drive while it is being compressed. When compression
  // ends last, the runner marks the source Ready, so the pass above skips it and its
  // Drive link is never attached. Find those by the missing link itself.
  const unlinked = await selectedVoRest(env, "production_requests?" + new URLSearchParams({
    select: "airtable_record_id",
    request_status: "in.(Draft,Ready)",
    production_notes: "ilike.*ez-input=vibe-cut*",
    "master_assets->0->>upload_status": "eq.complete",
    "master_assets->0->>compression_status": "in.(ready,skipped)",
    "master_assets->0->>google_drive_file_id": "is.null",
    order: "created_at.desc",
    limit: "5",
  }));
  for (const { airtable_record_id: id } of Array.isArray(unlinked) ? unlinked : []) {
    const request = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, id).catch(() => null);
    if (!request || !studioIsVibeCut(request) || productionRequestRevisionOpen(request)) continue;
    const assets = item4AssetManifest(request);
    if (assets.length !== 1) continue;
    const saved = (await item4MasterQueueRows(env, id)).some((row) =>
      String(f(row, "Transfer_ID") || "") === `ITEM4-MASTER-${id}-${assets[0].id}`
      && item4QueueStatus(row) === "Ready"
      && String(f(row, "Drive_File_ID") || "") && String(f(row, "Media_Asset_Record_ID") || ""));
    if (!saved) continue;
    const reconciled = await item4ReconcileMasterAuthority(env, id, request);
    return { attempted: true, request_id: id,
      authority_status: reconciled.status || null, reason: "compressed-source-linked-to-drive" };
  }
  // A runner deployment can terminate the daemon thread after SMV1 claimed
  // a large original. Pending-only scans would abandon that durable Processing
  // row permanently. Respect the same 45-minute master lease as SMV1 and only
  // reclaim an exact, verified Vibe source that has no Drive/media receipt.
  const processingRows = await listRecords(env, ITEM4_VARIANT_QUEUE_TABLE, {
    limit: 10,
    filterFormula: 'AND({Test_Run_ID}=BLANK(),{Asset_Kind}="Master Original",{Transfer_Status}="Processing")',
  });
  for (const row of processingRows) {
    const id = String(f(row, "Production_Request_Record_ID") || "").trim();
    const assetId = String(f(row, "Source_Asset_ID") || "").trim();
    if (!/^rec[A-Za-z0-9]+$/.test(id) || !assetId
        || String(f(row, "Transfer_ID") || "") !== `ITEM4-MASTER-${id}-${assetId}`
        || String(f(row, "Drive_File_ID") || "")
        || String(f(row, "Media_Asset_Record_ID") || "")) continue;
    const claimedAt = Date.parse(String(f(row, "Last_Attempt_At") || f(row, "Updated_At") || ""));
    if (!Number.isFinite(claimedAt) || Date.now() - claimedAt < 45 * 60 * 1000) continue;
    const request = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, id).catch(() => null);
    if (!request || !studioIsVibeCut(request) || productionRequestRevisionOpen(request)) continue;
    if (!["Draft", "Ready"].includes(String(f(request, "Request_Status") || ""))) continue;
    const assets = item4AssetManifest(request);
    if (assets.length !== 1 || String(assets[0]?.id || "") !== assetId
        || String(assets[0]?.upload_status || "") !== "complete"
        || !["ready", "skipped"].includes(String(assets[0]?.compression_status || "").toLowerCase())
        || String(assets[0]?.r2_key || "") !== String(f(row, "Source_R2_Key") || "")
        || assets[0]?.google_drive_file_id || assets[0]?.media_asset_record_id) continue;
    const requeued = await item4RequeueStaleProcessing(env, [row]);
    if (item4QueueStatus(requeued[0]) !== "Pending") continue;
    // The next scheduled tick reuses the exact existing transfer ID.
    return { attempted: true, request_id: id, asset_id: assetId,
      reason: "expired-vibe-master-processing-claim-requeued" };
  }
  return { attempted: false, reason: "no-eligible-vibe-master" };
}
/*__STUDIO_WORKER_END:item4HealPendingVibeMasterTransfer__*/

export async function item4DrainAllPendingWork(env, options = {}) {
  // Worker owns the Item 4 queue. Browser polling and HTTP timeboxes may stop;
  // cron must keep draining until every pending master/variant row is gone.
  const maxMs = Number(options.maxMs || ITEM4_DRAIN_CRON_BUDGET_MS);
  const started = Date.now();
  const requestIds = await item4ListPendingQueueRequestIds(env);
  const drained = [];
  const deferred = [];
  for (const recordId of requestIds) {
    if (Date.now() - started >= maxMs) break;
    try {
      const remaining = Math.max(4000, maxMs - (Date.now() - started));
      const rows = await item4VariantQueueRows(env, recordId);
      const outstanding = rows.filter(item4QueueRowIsOutstanding);
      if (!outstanding.length) {
        try { await item4ReconcileMasterAuthority(env, recordId); } catch {}
        try { await item4ReconcileVariants(env, recordId); } catch {}
        continue;
      }
      const executionIds = await item4DrainVariantWorker(
        env,
        recordId,
        Math.min(20, outstanding.length + 2),
        { maxMs: remaining }
      );
      try { await item4ReconcileMasterAuthority(env, recordId); } catch {}
      try { await item4ReconcileVariants(env, recordId); } catch {}
      const result = { record_id: recordId, outstanding: outstanding.length, executions: executionIds.length };
      if (executionIds.length) drained.push(result);
      else deferred.push({ ...result, reason: "no_execution_reported" });
    } catch (error) {
      // An individual request failure must not starve all later requests.
      deferred.push({ record_id: recordId, reason: "drain_or_reconcile_error" });
      console.warn("Item 4 scheduled drain deferred", recordId, error);
    }
  }
  return { request_ids: requestIds, drained, deferred };
}
/*__STUDIO_WORKER_END:item4DrainAllPendingWork__*/

export function item4BuildDriveManifest(recordId, assets, ratios, queueRows, planRatios = null) {
  const queueById = new Map(
    queueRows.map((row) => [String(f(row, "Transfer_ID") || "").trim(), row])
  );
  const planSet = new Set(Array.isArray(planRatios) && planRatios.length ? planRatios : ratios);

  const manifest = {
    schema_version: "item4.variant-manifest.2",
    recipe_version: ITEM4_VARIANT_RECIPE_VERSION,
    production_request_record_id: recordId,
    authoritative_storage: "google_drive",
    persistent_cloudflare_storage: false,
    source_asset_count: assets.length,
    required_ratios: ratios,
    plan_ratios: [...planSet],
    target_count: 0,
    plan_target_count: assets.length * planSet.size,
    ready_count: 0,
    plan_ready_count: 0,
    generated_at: new Date().toISOString(),
    assets: [],
  };

  const extras = (ratios || []).filter((ratio) => !planSet.has(ratio));
  const hero = item4CoverHeroAsset(assets);
  for (const asset of assets) {
    const isHero = Boolean(hero?.id) && String(asset?.id || "") === String(hero.id);
    const assetRatios = [...planSet, ...(isHero ? extras : [])];
    manifest.target_count += assetRatios.length;
    const row = {
      id: asset.id,
      order: asset.order,
      name: asset.name,
      google_drive_file_id: asset.google_drive_file_id || null,
      google_drive_url: asset.google_drive_url || null,
      media_asset_record_id: asset.media_asset_record_id || null,
      preview_url: asset.preview_url || null,
      source_format: asset.source_format || null,
      variants: {},
    };

    for (const ratio of assetRatios) {
      if (item4LooksLikeVideoAsset(asset)) {
        if (!item4VideoVariantReady(asset)) continue;
        const mediaId = String(asset.media_asset_record_id || "").trim();
        const driveId = String(asset.google_drive_file_id || "").trim();
        const spec = ITEM4_RATIO_SPECS[ratio];
        row.variants[ratio] = {
          aspect_ratio: ratio,
          recipe_version: "video-passthrough",
          media_kind: "video",
          width: spec.width,
          height: spec.height,
          format: "VIDEO",
          google_drive_file_id: driveId || null,
          google_drive_url: String(asset.google_drive_url || "").trim() || (driveId ? `https://drive.google.com/file/d/${driveId}/view` : null),
          media_asset_record_id: mediaId,
          preview_url: item4VideoStreamPath(asset) || item4PlayableMediaUrl(asset) || null,
          preview_status: "Ready",
          file_name: String(asset.name || "clip.mp4"),
          duration_seconds: Number(asset.duration_seconds || 0) || null,
          in_seconds: Number(asset.in_seconds || 0) || 0,
          out_seconds: Number(asset.out_seconds || 0) || null,
          authoritative_storage: "google_drive",
          persistent_cloudflare_storage: false,
        };
        row.media_kind = "video";
        manifest.ready_count += 1;
        if (planSet.has(ratio)) manifest.plan_ready_count += 1;
        continue;
      }
      const transferId = item4QueueTransferId(recordId, asset.id, ratio, asset);
      const q = queueById.get(transferId);
      if (!q || !item4QueueRowCountsReady(q)) continue;

      const driveId = item4QueueDriveFileId(q);
      const mediaAssetId = item4QueueMediaAssetId(q);
      if (!driveId || !mediaAssetId) continue;

      const previewStatus = String(f(q, "Preview_Status") || "").trim();
      const previewUrl = previewStatus === "Ready"
        ? (String(f(q, "Preview_URL") || "").trim() || null)
        : null;
      const spec = ITEM4_RATIO_SPECS[ratio];
      row.variants[ratio] = {
        aspect_ratio: ratio,
        recipe_version: ITEM4_VARIANT_RECIPE_VERSION,
        width: spec.width,
        height: spec.height,
        format: "JPEG",
        google_drive_file_id: driveId,
        google_drive_url: String(f(q, "Drive_URL") || `https://drive.google.com/file/d/${driveId}/view`),
        media_asset_record_id: mediaAssetId,
        preview_url: previewUrl,
        preview_status: previewStatus || null,
        file_name: String(f(q, "Target_File_Name") || item4VariantTargetFileName(asset, ratio, recordId)),
        presentation: item4CropStyleToken(asset, ratio) === "center"
          ? (ratio === "9:16" ? "edge-to-edge center crop" : "center crop")
          : `focal crop ${item4CropStyleToken(asset, ratio)}`,
        crop: item4NormalizedCrop(asset, ratio),
        authoritative_storage: "google_drive",
        persistent_cloudflare_storage: false,
      };
      manifest.ready_count += 1;
      if (planSet.has(ratio)) manifest.plan_ready_count += 1;
    }
    manifest.assets.push(row);
  }

  manifest.plan_complete = manifest.plan_target_count > 0 && manifest.plan_ready_count === manifest.plan_target_count;
  manifest.complete = manifest.target_count > 0 && manifest.ready_count === manifest.target_count;
  return manifest;
}
/*__STUDIO_WORKER_END:item4BuildDriveManifest__*/

export function item4VariantManifestPlanComplete(manifest, plan, masterAssets = null) {
  const planRatios = item4PlanRatios(plan);
  if (!planRatios.length) return false;
  const assets = Array.isArray(masterAssets) && masterAssets.length
    ? masterAssets
    : (Array.isArray(manifest?.assets) ? manifest.assets : []);
  if (!assets.length) return false;
  if (Number(manifest?.plan_target_count || 0) > 0) {
    return Number(manifest.plan_ready_count || 0) === Number(manifest.plan_target_count);
  }
  const rows = Array.isArray(manifest?.assets) ? manifest.assets : [];
  return assets.every((asset) => {
    const row = rows.find((item) => String(item?.id || "") === String(asset?.id || ""));
    return planRatios.every((ratio) => Boolean(row?.variants?.[ratio]));
  });
}
/*__STUDIO_WORKER_END:item4VariantManifestPlanComplete__*/

export async function item4ReconcileVariants(env, recordId, record = null, options = {}) {
  record = record || await airtableFetch(env, PRODUCTION_REQUEST_TABLE, recordId);
  const assets = item4AssetManifest(record).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const plan = item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null);
  const planRatios = item4PlanRatios(plan || {});
  const ratios = item4RequiredRatios(plan || {});
  let queueRows = await item4VariantQueueRows(env, recordId);
  queueRows = await item4RequeueTransientVariantFailures(
    env,
    await item4RequeueStaleProcessing(env, queueRows)
  );
  const expectedIds = new Set(
    item4ExpectedVariantKeys(recordId, assets, plan || {}).map((row) => row.transfer_id)
  );
  const scoped = queueRows.filter((row) => expectedIds.has(String(f(row, "Transfer_ID") || "").trim()));

  // A saved plan alone must never move Item 4 into "Preparing".
  // Only an explicit Prepare Platform Media action (or an already-existing
  // variant queue for this request) is allowed to transition the workspace into
  // the preparing/ready/error lifecycle.
  if (!scoped.length) {
    const currentStatus = String(f(record, "Studio_Variant_Status") || "").trim();
    const videoOnly = assets.length > 0 && assets.every(item4LooksLikeVideoAsset);
    // Vibe Cut explicitly promises hands-free advancement after its one
    // original video is verified on Drive. Video has no photo crop queue:
    // without this case, a Ready source whose variant state is still "None"
    // remains trapped in waiting_variants forever. Only verified, unrevised
    // single-video Vibe requests may synthesize the existing pass-through
    // manifest; all other video/photo requests retain explicit Prepare.
    const verifiedVibePassThrough = videoOnly
      && !productionRequestRevisionOpen(record)
      && ["Draft", "Ready", "Submitted"].includes(String(f(record, "Request_Status") || "").trim())
      && vibeAutoReviewVerifiedSource({
        notes: f(record, "Production_Notes"),
        assets,
        masterStatus: f(record, "Studio_Master_Asset_Status"),
        masterCount: f(record, "Studio_Master_Asset_Count"),
      });
    if (videoOnly && (currentStatus === "Preparing" || currentStatus === "Ready" || verifiedVibePassThrough)) {
      const manifest = item4BuildDriveManifest(recordId, assets, ratios, [], planRatios);
      const missing = assets.filter((asset) => !item4VideoVariantReady(asset));
      let status = "Preparing";
      let error = null;
      if (manifest.plan_complete || manifest.complete) status = "Ready";
      else if (missing.length) {
        status = "Error";
        error = missing.length === assets.length
          ? "Those clips are not linked to Google Drive yet. Wait until they appear in the strip, then click Prepare again."
          : `${missing.length} clip${missing.length === 1 ? " is" : "s are"} not linked to Google Drive yet.`;
      }
      const now = new Date().toISOString();
      const updated = await item4UpdateRequestState(env, recordId, {
        Studio_Variant_Manifest_JSON: JSON.stringify(manifest),
        Studio_Variant_Status: status,
        Studio_Variant_Updated_At: status === "Ready" ? now : null,
        Studio_Variant_Error: error,
        Studio_Platform_Variant_Assets: [...new Set(
          assets.map((asset) => String(asset.media_asset_record_id || "").trim()).filter(Boolean)
        )],
        Studio_Item4_State: status === "Error" ? "Error" : "Plan Ready",
      });
      return { record: updated, status, error, manifest, queue_rows: [] };
    }
    if (currentStatus === "Preparing") {
      const missingDrive = assets.filter((asset) =>
        !String(asset?.google_drive_file_id || "").trim() || !String(asset?.media_asset_record_id || "").trim()
      );
      // Masters still copying → Error so the UI asks the operator to wait.
      // Masters already on Drive with zero scoped queue rows is Transfer_ID /
      // payload-wipe hollow queue — stay Preparing so resume/heal recreates
      // rows. Stamping Error here + prepare-not-started parked Frames forever.
      if (!assets.length || missingDrive.length) {
        const error = !assets.length
          ? "Those photos and clips are not saved yet. Wait until they finish copying to Google Drive, then click Prepare."
          : `${missingDrive.length} file${missingDrive.length === 1 ? " has" : "s have"} not finished copying to Google Drive yet. Wait until they appear as saved, then click Prepare.`;
        const updated = await item4UpdateRequestState(env, recordId, {
          Studio_Variant_Status: "Error",
          Studio_Variant_Error: error,
          Studio_Item4_State: "Error",
        });
        return { record: updated, status: "Error", error, manifest: null, queue_rows: [] };
      }
      return {
        record,
        status: "Preparing",
        error: null,
        manifest: null,
        queue_rows: [],
      };
    }
    const updated = await item4UpdateRequestState(env, recordId, {
      Studio_Variant_Manifest_JSON: null,
      Studio_Variant_Status: "None",
      Studio_Variant_Updated_At: null,
      Studio_Variant_Error: null,
      Studio_Platform_Variant_Assets: [],
      Studio_Item4_State: "Plan Ready",
    });
    return { record: updated, status: "None", error: null, manifest: null, queue_rows: [] };
  }

  const planExpectedIds = new Set(
    assets.flatMap((asset) => planRatios.map((ratio) => item4QueueTransferId(recordId, asset.id, ratio, asset)))
  );
  const authorityHeals = scoped
    .filter((row) => item4QueueStatus(row) !== "Ready" && item4QueueRowCountsReady(row))
    .map((row) => ({
      id: row.id,
      fields: { Transfer_Status: "Ready", Error_Message: null },
      row,
    }));
  if (authorityHeals.length) {
    try {
      const healedRows = await airtableBatchUpdate(
        env,
        ITEM4_VARIANT_QUEUE_TABLE,
        authorityHeals.map(({ id, fields }) => ({ id, fields })),
        { typecast: true }
      );
      const byId = new Map(healedRows.map((row) => [row.id, row]));
      for (const item of authorityHeals) {
        const healed = byId.get(item.id);
        if (healed?.fields) Object.assign(item.row.fields || (item.row.fields = {}), healed.fields);
        else if (item.row.fields) {
          item.row.fields.Transfer_Status = "Ready";
          item.row.fields.Error_Message = null;
        }
      }
    } catch (error) {
      console.warn("Item 4 authority heal batch failed", error);
    }
  }

  const planFailed = scoped.filter((row) =>
    planExpectedIds.has(String(f(row, "Transfer_ID") || "").trim())
    && ["Failed", "Error"].includes(item4QueueStatus(row))
    && !item4QueueRowCountsReady(row)
  );
  const pending = scoped.filter((row) =>
    ["Pending", "Drive Uploaded", "Processing"].includes(item4QueueStatus(row))
  );
  const planPending = pending.filter((row) => planExpectedIds.has(String(f(row, "Transfer_ID") || "").trim()));

  // A Ready crop with a blank Preview_Status is invisible to the preview drain
  // scan, so it never gets the public CDN copy that Remotion needs. Claim it.
  const previewBackfills = scoped
    .filter((row) => item4QueueStatus(row) === "Ready" && !String(f(row, "Preview_Status") || "").trim())
    .map((row) => ({ id: row.id, fields: { Preview_Status: "Pending" }, row }));
  if (previewBackfills.length) {
    try {
      await airtableBatchUpdate(
        env,
        ITEM4_VARIANT_QUEUE_TABLE,
        previewBackfills.map(({ id, fields }) => ({ id, fields })),
        { typecast: true }
      );
      for (const item of previewBackfills) {
        if (item.row.fields) item.row.fields.Preview_Status = "Pending";
      }
    } catch (error) {
      console.warn("Item 4 preview backfill batch failed", error);
    }
  }

  const manifest = item4BuildDriveManifest(recordId, assets, ratios, scoped, planRatios);
  const mediaAssetIds = [...new Set(
    scoped.filter((row) => item4QueueRowCountsReady(row))
      .map(item4QueueMediaAssetId)
      .filter(Boolean)
  )];

  if (!options.skipSanitize && mediaAssetIds.length) {
    await mapPool(mediaAssetIds, 8, async (mediaAssetId) => {
      try {
        await item4SanitizeStudioImageMediaAsset(env, mediaAssetId);
      } catch (error) {
        console.warn("Item 4 media sanitize deferred", mediaAssetId, error);
      }
    });
  }

  const now = new Date().toISOString();
  let status = "Preparing";
  let error = null;
  if (planFailed.length && !planPending.length) {
    status = "Error";
    error = planFailed
      .map((row) => String(f(row, "Error_Message") || "Variant generation failed"))
      .filter(Boolean)
      .join(" | ")
      .slice(0, 10000);
  } else if (manifest.plan_complete) {
    // Plan ratios (usually 9:16) are enough for packaging / Remotion.
    // Extra cover ratios such as YouTube 16:9, or leftover plan rebuild jobs,
    // may stay Pending in the background. Do not block Ready / Approve on them.
    status = "Ready";
  } else if (manifest.complete) {
    status = "Ready";
  }

  const updated = await item4UpdateRequestState(env, recordId, {
    Studio_Variant_Manifest_JSON: JSON.stringify(manifest),
    Studio_Variant_Status: status,
    Studio_Variant_Updated_At: status === "Ready" ? now : null,
    Studio_Variant_Error: error,
    Studio_Platform_Variant_Assets: mediaAssetIds,
    Studio_Item4_State: status === "Error" ? "Error" : "Plan Ready",
  });

  return { record: updated, status, error, manifest, queue_rows: scoped,
    durable_pending_variant_queue:verifiedPendingVariantHandoff(recordId,item4ExpectedVariantKeys(recordId,assets,plan||{}),scoped,planRatios,status) };
}
/*__STUDIO_WORKER_END:item4ReconcileVariants__*/

async function item4FramePrepareStage(name, operation) {
  try { return await operation(); }
  catch (error) {
    if (error?.status && Number(error.status) < 500) throw error;
    // No asset names, auth tokens, Drive URLs or user notes in this log.
    console.error("studio_frame_prepare_failed", {
      stage: name,
      code: Number(error?.status || 500),
      reason: String(error?.message || "unavailable").slice(0, 180),
    });
    throw new HttpError(503,
      "Frames Prepare could not complete " + name +
      ". The original assets and approved storyboard are preserved; no automatic generation or publish was started.");
  }
}

export async function runItem4VariantPrepareCore(env, recordId, authorization, options = {}) {
  const {
    cropsPayload = {},
    ctx = null,
    syncBudgetMs = ITEM4_DRAIN_POST_BUDGET_MS,
    syncRunCap = 8,
    allowBackground = true,
    forceRetry = false,
    deferDurableQueue = false,
  } = options;

  let record = await loadAuthorizedProductionRequest(env, recordId, authorization);
  let assets = item4MergeAssetCrops(item4AssetManifest(record), cropsPayload)
    .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  if (!assets.length) {
    throw new HttpError(
      409,
      "Those photos and clips are not saved yet. Wait until they finish copying to Google Drive, then click Prepare."
    );
  }

  if (Object.keys(cropsPayload).length && assets.length) {
    // The Supabase Phase6 PATCH succeeds but its Airtable-shaped response is
    // intentionally sparse: only updated fields, not the saved output plan.
    // Never treat a mutation echo as an authorized, complete Production Request.
    const savedIdentity = assets.map((asset) => ({
      id: String(asset?.id || ""),
      media_asset_record_id: String(asset?.media_asset_record_id || ""),
      google_drive_file_id: String(asset?.google_drive_file_id || ""),
    }));
    await item4FramePrepareStage("crop settings save",
      () => item4UpdateRequestState(env, recordId, {
        Studio_Master_Assets_JSON: JSON.stringify(assets),
      }));
    record = await item4FramePrepareStage("crop save full request reload",
      () => loadAuthorizedProductionRequest(env, recordId, authorization));
    const reloadedAssets = item4AssetManifest(record)
      .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    if (reloadedAssets.length !== savedIdentity.length ||
        reloadedAssets.some((asset, index) =>
          String(asset?.id || "") !== savedIdentity[index].id ||
          String(asset?.media_asset_record_id || "") !== savedIdentity[index].media_asset_record_id ||
          String(asset?.google_drive_file_id || "") !== savedIdentity[index].google_drive_file_id)) {
      throw new HttpError(409,
        "Master source identities changed during crop save. Refresh Production; no frames were started.");
    }
    assets = reloadedAssets;
  }

  let plan = item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null);
  if (f(record, "Studio_Output_Plan_Status") !== "Ready" || !plan?.items?.length) {
    throw new HttpError(409, "Build a complete platform output plan before preparing platform media");
  }

  const integrity = reconcileApprovedStoryFirstSourcePlan(
    f(record, "Production_Notes"), assets, plan,
  );
  if (integrity.kind === "invalid")
    throw new HttpError(409, integrity.reason + "; no frame jobs were started.");
  if (integrity.kind === "repair") {
    // The approved storyboard, not a 1-photo UI default, owns the exact
    // source order. Re-read before saving so a concurrent operator edit wins.
    const latest = await item4FramePrepareStage("concurrent storyboard verification",
      () => loadAuthorizedProductionRequest(env, recordId, authorization));
    const latestAssets = item4AssetManifest(latest)
      .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    if (JSON.stringify(latestAssets) !== JSON.stringify(item4AssetManifest(record)
        .sort((a, b) => Number(a.order || 0) - Number(b.order || 0))) ||
        JSON.stringify(item4ParseJson(f(latest, "Studio_Output_Plan_JSON"), null)) !== JSON.stringify(plan) ||
        String(f(latest, "Production_Notes") || "") !== String(f(record, "Production_Notes") || "")) {
      throw new HttpError(409, "Storyboard or source media changed while preparing frames. Refresh Production; no frames started.");
    }
    await item4FramePrepareStage("approved storyboard plan reconciliation",
      () => item4UpdateRequestState(env, recordId, {
        Studio_Output_Plan_JSON: JSON.stringify(integrity.plan),
      }));
    // Read the actual saved row, not a partial PATCH echo. Fail closed if a
    // concurrent write prevents the six-scene correction from persisting.
    record = await item4FramePrepareStage("approved plan full request reload",
      () => loadAuthorizedProductionRequest(env, recordId, authorization));
    plan = item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null);
    if (reconcileApprovedStoryFirstSourcePlan(
      f(record, "Production_Notes"), item4AssetManifest(record)
        .sort((a, b) => Number(a.order || 0) - Number(b.order || 0)), plan,
    ).kind !== "ready") {
      throw new HttpError(409,
        "Approved storyboard plan could not be verified after saving. Refresh Production; no frames were started.");
    }
  }

  const ratios = item4RequiredRatios(plan);
  if (!ratios.length) throw new HttpError(409, "The platform output plan does not contain any supported image ratios");

  let masterAuthority = await item4FramePrepareStage("master verification",
    () => item4ReconcileMasterAuthority(env, recordId, record));
  record = masterAuthority.record;
  let authoritativeAssets = masterAuthority.assets.sort((a, b) => Number(a.order || 0) - Number(b.order || 0));

  const missingDrive = authoritativeAssets.filter((asset) =>
    !String(asset?.google_drive_file_id || "").trim() || !String(asset?.media_asset_record_id || "").trim()
  );
  if (missingDrive.length) {
    await item4UpsertMasterQueue(env, recordId, authoritativeAssets);
    try {
      await item4DrainVariantWorker(
        env,
        recordId,
        Math.min(syncRunCap, Math.max(2, missingDrive.length + 2)),
        { maxMs: syncBudgetMs }
      );
    } catch (error) {
      console.warn("Item 4 master-media drain deferred during platform prepare", error);
    }
    masterAuthority = await item4ReconcileMasterAuthority(env, recordId);
    record = masterAuthority.record;
    authoritativeAssets = masterAuthority.assets.sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  }

  const stillMissing = authoritativeAssets.filter((asset) =>
    !String(asset?.google_drive_file_id || "").trim() || !String(asset?.media_asset_record_id || "").trim()
  );
  if (stillMissing.length) {
    const clips = stillMissing.filter(item4LooksLikeVideoAsset).length;
    const noun = clips === stillMissing.length ? "clip" : (clips ? "file" : "photo");
    throw new HttpError(
      409,
      `${stillMissing.length} ${noun}${stillMissing.length === 1 ? " has" : "s have"} not finished copying to Google Drive yet. Wait until ${stillMissing.length === 1 ? "it appears" : "they appear"} in the strip, then click Prepare again.`
    );
  }

  authoritativeAssets = item4MergeAssetCrops(authoritativeAssets, cropsPayload);

  const outputRows = await item4FramePrepareStage("platform output lookup",
    () => outputRowsForProductionRequest(env, recordId));
  if (!outputRows.length)
    throw new HttpError(409, "No enabled platform destinations were found. Rebuild the platform plan before Prepare.");
  await item4FramePrepareStage("frame preparation checkpoint",
    () => item4UpdateRequestState(env, recordId, {
      Studio_Variant_Status: "Preparing",
      Studio_Variant_Error: null,
      Studio_Item4_State: "Plan Ready",
    }));
  // Rehydrate before variant reconciliation, which needs the full masters
  // and output plan and must never receive a sparse state-PATCH response.
  const preparingRecord = await item4FramePrepareStage("frame checkpoint full request reload",
    () => loadAuthorizedProductionRequest(env, recordId, authorization));
  if (String(f(preparingRecord, "Studio_Variant_Status") || "").trim() !== "Preparing") {
    throw new HttpError(503,
      "Frames Prepare checkpoint was not saved. No new frames were confirmed.");
  }

  const expected = await item4FramePrepareStage("frame queue creation",
    () => item4UpsertVariantQueue(
      env,
      recordId,
      authoritativeAssets,
      ratios,
      outputRows,
      plan,
      { forceRetry }
    ));
  // Under write SoR, queue creates can soft-echo without persisting. Fail closed
  // so Prepare never returns 202/None and the UI does not say "did not finish."
  if (expected.length) {
    const persisted = await item4FramePrepareStage("frame queue readback",
      () => item4VariantQueueRows(env, recordId));
    const expectedIds = new Set(expected.map((row) => String(row?.transfer_id || "").trim()).filter(Boolean));
    const scoped = (Array.isArray(persisted) ? persisted : []).filter((row) =>
      expectedIds.has(String(f(row, "Transfer_ID") || "").trim())
    );
    if (!scoped.length) {
      throw new HttpError(
        503,
        "Platform frame queue did not save. Wait a moment, then click Prepare again."
      );
    }
  }
  let reconciled = await item4FramePrepareStage("frame manifest reconciliation",
    () => item4ReconcileVariants(env, recordId, preparingRecord));

  // The scheduled Ready Production owner has already made the complete
  // exact crop queue durable. Yield this first turn to the pre-existing
  // native queue drain, without issuing a competing synchronous/background
  // SMV1 pulse. Partial, failed or unverified queues retain the normal path.
  if (deferDurableQueue && reconciled.durable_pending_variant_queue === true)
    return { record: reconciled.record || record, reconciled, authoritativeAssets, expected };

  // Prefer a short sync pulse, then finish in waitUntil/cron so Prepare returns
  // while crops continue instead of holding the HTTP request for the full budget.
  const backgroundOk = allowBackground && ctx && typeof ctx.waitUntil === "function";
  const effectiveBudgetMs = backgroundOk ? Math.min(Number(syncBudgetMs) || 0, 8000) : syncBudgetMs;
  const effectiveRunCap = backgroundOk ? Math.min(Number(syncRunCap) || 1, 2) : syncRunCap;

  if (reconciled.status === "Preparing") {
    try {
      const executionIds = await item4DrainVariantWorker(
        env,
        recordId,
        Math.min(effectiveRunCap, Math.max(2, expected.length + 2)),
        { maxMs: effectiveBudgetMs }
      );
      reconciled = await item4ReconcileVariants(env, recordId);
      reconciled.execution_ids = executionIds;
    } catch (error) {
      console.warn("Item 4 platform variant drain deferred to background/status polling", error);
    }
  }

  if (backgroundOk && reconciled.status === "Preparing") {
    ctx.waitUntil((async () => {
      try {
        await item4DrainVariantWorker(
          env,
          recordId,
          Math.min(20, Math.max(4, expected.length + 8)),
          { maxMs: ITEM4_DRAIN_BACKGROUND_BUDGET_MS }
        );
        await item4ReconcileVariants(env, recordId);
      } catch (error) {
        console.warn("Item 4 background variant drain deferred", error);
      }
    })());
  }

  if (reconciled.status === "Ready") {
    const previewWork = async () => {
      try {
        await item4DrainPreviewCacheWorker(
          env,
          recordId,
          Math.min(12, Math.max(4, reconciled.manifest.target_count + authoritativeAssets.length + 2))
        );
        await item4ReconcileMasterAuthority(env, recordId);
        await item4ReconcileVariants(env, recordId);
      } catch (error) {
        console.warn("Platform browser preview-cache creation failed without affecting Drive authority", error);
      }
    };
    // Preview CDN copies must not block Ready / Approve.
    if (backgroundOk) ctx.waitUntil(previewWork());
    else await previewWork();
  }

  return { record: reconciled.record || record, reconciled, authoritativeAssets, expected };
}
/*__STUDIO_WORKER_END:runItem4VariantPrepareCore__*/

export async function ensureItem4VariantsReadyForPromotion(env, recordId, record, authorization, ctx = null) {
  if (studioIsFinishedPassthrough(record) || studioFinishedVariantsSkipped(record)) return record;
  if (autonomousPlanVariantsReady(record)) return record;
  const variantStatus = String(f(record, "Studio_Variant_Status") || "").trim();
  if (variantStatus === "Ready" || variantStatus === "Not Needed") return record;
  if (String(f(record, "Studio_Output_Plan_Status") || "").trim() !== "Ready") return record;
  if (!item4AssetManifest(record).length) return record;

  const { reconciled } = await runItem4VariantPrepareCore(env, recordId, authorization, {
    ctx,
    syncBudgetMs: ITEM4_DRAIN_PROMOTE_BUDGET_MS,
    syncRunCap: 20,
    allowBackground: true,
  });

  let current = reconciled.record;
  if (reconciled.status === "Preparing") {
    const resumed = await item4ResumePendingVariants(env, recordId, current);
    current = resumed.record || current;
    const again = await item4ReconcileVariants(env, recordId, current);
    if (again.status === "Ready") return again.record;
    if (again.status === "Error") {
      throw new HttpError(409, again.error || "Platform media preparation failed before promotion.");
    }
    throw new HttpError(409, "Platform media preparation is still running. Wait a moment and Approve again.");
  }
  if (reconciled.status === "Error") {
    throw new HttpError(409, reconciled.error || "Platform media preparation failed before promotion.");
  }
  return reconciled.record;
}
/*__STUDIO_WORKER_END:ensureItem4VariantsReadyForPromotion__*/

// Internal call only: same request authorization/editability as the HTTP
// Prepare route. The caller already holds the ordinary Ready/Runner lease.
export async function prepareItem4VariantsForScheduledHandoff(env, recordId, authorization, ctx) {
  const record=await loadAuthorizedProductionRequest(env,recordId,authorization);
  assertEditableProductionRequest(record);
  return runItem4VariantPrepareCore(env,recordId,authorization,{ctx,deferDurableQueue:true});
}
/*__STUDIO_WORKER_END:prepareItem4VariantsForScheduledHandoff__*/

export async function prepareItem4Variants(request, env, url, authorization, ctx = null) {
  let payload = {};
  try { payload = await request.json(); } catch { payload = {}; }

  const recordId = item4RequestIdFromPath(url);
  let stage = "authorized request load";
  try {
  const record = await loadAuthorizedProductionRequest(env, recordId, authorization);
  assertEditableProductionRequest(record);

  const cropsPayload = payload?.crops && typeof payload.crops === "object" ? payload.crops : {};
  stage = "frame preparation";
  const { reconciled } = await runItem4VariantPrepareCore(env, recordId, authorization, {
    cropsPayload,
    ctx,
    syncBudgetMs: ITEM4_DRAIN_POST_BUDGET_MS,
    syncRunCap: 8,
    allowBackground: true,
    forceRetry: Boolean(payload?.retry),
  });

  const ready = reconciled.status === "Ready";
  const failed = reconciled.status === "Error";
  return respond(request, env, {
    ok: !failed,
    status: reconciled.status,
    manifest: reconciled.manifest,
    progress: {
      ready: reconciled.manifest?.ready_count || 0,
      target: reconciled.manifest?.target_count || 0,
    },
    error: reconciled.error,
    production_request: mapProductionRequest(reconciled.record),
    message: ready
      ? (item4HasVideoMasters(item4AssetManifest(reconciled.record))
        ? `${reconciled.manifest.ready_count} clip frame${reconciled.manifest.ready_count === 1 ? " is" : "s are"} ready. Clips skip photo crops.`
        : `${reconciled.manifest.ready_count} platform-ready Google Drive variants are ready.`)
      : failed
        ? (reconciled.error || "Platform media preparation failed. See error.")
        : (item4HasVideoMasters(item4AssetManifest(reconciled.record))
          ? `Attaching ${reconciled.manifest?.ready_count || 0} of ${reconciled.manifest?.target_count || 0} clip frames…`
          : "Platform media preparation is still running."),
  }, failed ? 409 : ready ? 200 : 202);
  } catch (error) {
    // Preserve ordinary validation/authorization responses and stage-specific
    // 503s. The generic Worker fallback used to obscure pre-queue exceptions
    // as "Request failed (500)" with no actionable operator diagnostic.
    const status = Number(error?.status || 500);
    if (status < 500 || status === 503) throw error;
    console.error("studio_frames_prepare_request_failed", {
      stage, status, request_id: recordId,
      error_name: String(error?.name || "Error").slice(0, 60),
      // Error messages can include remote IDs/URLs; never copy them into logs.
    });
    throw new HttpError(503,
      "Frames Prepare stopped during " + stage +
      ". No crop jobs were confirmed; exact approved assets and narration are preserved.");
  }
}
/*__STUDIO_WORKER_END:prepareItem4Variants__*/

export async function getItem4Variants(request, env, url, authorization, ctx = null) {
  const recordId = item4RequestIdFromPath(url);
  const record = await loadAuthorizedProductionRequest(env, recordId, authorization);
  const reconciled = await item4ReconcileVariants(env, recordId, record);
  // Same parked-cadence hole as GET /assets: reconcile cannot create Drive
  // checkpoints. Seed and Studio poll this route; without a resume, leftover
  // Pending crops sit forever when cron's media drain loses the subrequest race.
  if (reconciled.status === "Preparing" && ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil((async () => {
      try {
        if (!await claimItem4PollResume(env.STUDIO_MEDIA, recordId)) return;
        // Crop queue creation requires ALL masters to have Drive + Media Asset
        // authority. A failed original previously blocked every later crop,
        // while /variants polling only retried variants (not the missing master).
        const initial = item4AssetManifest(reconciled.record);
        const missingMaster = initial.some((asset) =>
          !String(asset?.google_drive_file_id || "").trim()
          || !String(asset?.media_asset_record_id || "").trim());
        const resumedMaster = missingMaster
          ? await item4ResumePendingMasterAuthority(env, recordId, reconciled.record)
          : null;
        await item4ResumePendingVariants(
          env, recordId, resumedMaster?.record || reconciled.record);
      } catch (error) {
        console.warn("Item 4 variant/master poll resume deferred", error);
      }
    })());
  }
  // Reconciliation can report a null manifest until the first crop job is
  // persisted. Always return the total from the saved output plan in that
  // window, and do not dereference a null manifest (which broke polling).
  const manifest = reconciled.manifest;
  const current = reconciled.record || record;
  const plan = item4ParseJson(f(current, "Studio_Output_Plan_JSON"), null);
  const assets = item4AssetManifest(current);
  const planRatios = item4PlanRatios(plan || {});
  const requiredRatios = item4RequiredRatios(plan || {});
  const plannedTotal = assets.length && planRatios.length
    ? assets.length * planRatios.length + Math.max(0, requiredRatios.length - planRatios.length)
    : 0;
  return respond(request, env, {
    ok: true,
    status: reconciled.status,
    updated_at: f(current, "Studio_Variant_Updated_At") || null,
    error: reconciled.error,
    manifest,
    progress: {
      ready: Number(manifest?.ready_count || 0),
      target: Number(manifest?.target_count || plannedTotal),
    },
  });
}
/*__STUDIO_WORKER_END:getItem4Variants__*/

export async function item4ResumePendingMasterAuthority(env, recordId, record = null) {
  let currentRecord = record || await airtableFetch(env, PRODUCTION_REQUEST_TABLE, recordId);
  let assets = item4AssetManifest(currentRecord).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  if (studioFinishedOriginKind(currentRecord) === "finished-video") {
    return {
      attempted: false,
      reason: "finished-video-passthrough",
      record: currentRecord,
      assets,
      execution_ids: [],
    };
  }

  const incomplete = assets.filter((asset) =>
    !String(asset?.google_drive_file_id || "").trim() ||
    !String(asset?.media_asset_record_id || "").trim()
  );

  if (!incomplete.length) {
    return {
      attempted: false,
      reason: "all-master-authority-ready",
      record: currentRecord,
      assets,
      execution_ids: [],
    };
  }

  // Recreate/re-arm any missing or failed master queue rows idempotently.
  // Existing Ready / Drive Uploaded / Processing checkpoints are preserved.
  await item4UpsertMasterQueue(env, recordId, assets);

  let rows = await item4RequeueStaleProcessing(env, await item4MasterQueueRows(env, recordId));
  const outstanding = rows.filter((row) =>
    ["Pending", "Drive Uploaded", "Processing"].includes(item4QueueStatus(row))
  );

  if (!outstanding.length) {
    const reconciled = await item4ReconcileMasterAuthority(env, recordId, currentRecord);
    return {
      attempted: false,
      reason: "no-runnable-master-queue-items",
      record: reconciled.record,
      assets: reconciled.assets,
      execution_ids: [],
    };
  }

  // Drive Uploaded masters already have the Google Drive file. SMV1's production
  // selector only matches Pending, so pulsing it here is a no-op that can 1101
  // the status request and leave Module 1 pinned to this Production Request.
  // Reconcile those rows in Studio. Only seize SMV1 when a master is still Pending.
  const needsSmv1 = outstanding.filter((row) =>
    ["Pending", "Processing"].includes(item4QueueStatus(row))
  );
  const executionIds = [];
  if (needsSmv1.length) {
    try {
      const maxRuns = Math.min(6, Math.max(1, needsSmv1.length));
      const drained = await item4DrainVariantWorker(env, recordId, maxRuns, { maxMs: ITEM4_DRAIN_STATUS_BUDGET_MS });
      if (Array.isArray(drained)) executionIds.push(...drained);
    } catch (error) {
      console.warn("Item 4 master-media drain deferred during resume", error);
    }
  }
  const reconciled = await item4ReconcileMasterAuthority(env, recordId);

  return {
    attempted: true,
    reason: "pending-master-authority-resumed",
    record: reconciled.record,
    assets: reconciled.assets,
    execution_ids: executionIds,
    authority_status: reconciled.status,
    ready_count: reconciled.ready_count,
    target_count: reconciled.target_count,
  };
}
/*__STUDIO_WORKER_END:item4ResumePendingMasterAuthority__*/

export async function item4ResumePendingVariants(env, recordId, record = null) {
  let currentRecord = record || await airtableFetch(env, PRODUCTION_REQUEST_TABLE, recordId);
  const plan = item4ParseJson(f(currentRecord, "Studio_Output_Plan_JSON"), null);
  const assets = item4AssetManifest(currentRecord).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const ratios = item4RequiredRatios(plan || {});
  if (!assets.length || !ratios.length) {
    return { attempted: false, reason: "no-variant-plan", record: currentRecord, execution_ids: [] };
  }

  // Critical guard: do not auto-create variant work here. A variant row must
  // already exist, which proves the user explicitly invoked Prepare platform
  // media (or a prior prepare run created the work). This preserves the v0.9.6
  // explicit state-transition correction.
  const queueRows = await item4VariantQueueRows(env, recordId);
  const expectedIds = new Set(
    item4ExpectedVariantKeys(recordId, assets, plan || {}).map((row) => row.transfer_id)
  );
  let scoped = queueRows.filter((row) => expectedIds.has(String(f(row, "Transfer_ID") || "").trim()));
  const parentStatus = String(f(currentRecord, "Studio_Variant_Status") || "").trim();

  // Explicit Prepare (or Error after a hollow queue) already entered the
  // Preparing lifecycle. Empty scoped rows after payload wipe / Transfer_ID
  // churn must recreate the queue — not park as prepare-not-started forever.
  if (!scoped.length) {
    if (parentStatus !== "Preparing" && parentStatus !== "Error") {
      return { attempted: false, reason: "prepare-not-started", record: currentRecord, execution_ids: [] };
    }
    const outputRows = await outputRowsForProductionRequest(env, recordId);
    await item4UpsertVariantQueue(env, recordId, assets, ratios, outputRows, plan);
    const refreshed = await item4VariantQueueRows(env, recordId);
    scoped = refreshed.filter((row) => expectedIds.has(String(f(row, "Transfer_ID") || "").trim()));
    if (!scoped.length) {
      return { attempted: false, reason: "prepare-queue-hollow", record: currentRecord, execution_ids: [] };
    }
  }

  // Photos added after Prepare can sit at 23/27 forever: drain only sees existing
  // queue rows, and this resume path used to refuse to create the missing ones.
  const missingKeys = [...expectedIds].filter((id) => !scoped.some((row) => String(f(row, "Transfer_ID") || "").trim() === id));
  if (missingKeys.length && (parentStatus === "Preparing" || parentStatus === "Error")) {
    const outputRows = await outputRowsForProductionRequest(env, recordId);
    await item4UpsertVariantQueue(env, recordId, assets, ratios, outputRows, plan);
    const refreshed = await item4VariantQueueRows(env, recordId);
    scoped = refreshed.filter((row) => expectedIds.has(String(f(row, "Transfer_ID") || "").trim()));
  }

  // Match Production "Retry remaining": Failed/Error leftovers and stalled
  // Processing claims become Pending again before we drain SMV1.
  scoped = await item4RequeueFailedVariantsForHeal(env, scoped);
  scoped = await item4RequeueStaleProcessing(env, scoped);

  if (parentStatus === "Error") {
    currentRecord = await item4UpdateRequestState(env, recordId, {
      Studio_Variant_Status: "Preparing",
      Studio_Variant_Error: null,
      Studio_Item4_State: "Plan Ready",
    });
  }

  const outstanding = scoped.filter(item4QueueRowIsOutstanding);
  if (!outstanding.length) {
    const reconciled = await item4ReconcileVariants(env, recordId, currentRecord);
    const ready = reconciled.status === "Ready";
    return {
      attempted: ready,
      reason: ready ? "reconciled-ready" : "no-pending-variants",
      record: reconciled.record,
      execution_ids: [],
      variant_status: reconciled.status,
      ready_count: Number(reconciled.manifest?.ready_count || 0),
      target_count: Number(reconciled.manifest?.target_count || 0),
    };
  }

  // Large prepare batches (many photos × ratios) need more drain slots than the
  // old 20-cap or the browser poll window expires and asks for a manual Retry.
  const maxRuns = Math.min(40, Math.max(4, outstanding.length + 4));
  const executionIds = await item4DrainVariantWorker(env, recordId, maxRuns, { maxMs: ITEM4_DRAIN_CRON_BUDGET_MS });
  const reconciled = await item4ReconcileVariants(env, recordId);
  return {
    attempted: true,
    reason: "pending-variants-resumed",
    record: reconciled.record,
    execution_ids: executionIds,
    variant_status: reconciled.status,
    ready_count: Number(reconciled.manifest?.ready_count || 0),
    target_count: Number(reconciled.manifest?.target_count || 0),
  };
}
/*__STUDIO_WORKER_END:item4ResumePendingVariants__*/

export function item4TimelineAutoPrepareEligible(record) {
  if (!record?.id) return false;
  // No narrated still timeline for Vibe Cut.
  if (studioIsVibeCut(record)) return false;
  const notes = String(f(record, "Production_Notes") || "");
  if (!/idea-vo-timeline=/i.test(notes) && !/\[timed-script\]\s*\{/i.test(notes)) return false;
  const requestStatus = String(f(record, "Request_Status") || "").trim();
  if (!["Draft", "Ready"].includes(requestStatus)) return false;
  if (productionRequestRevisionOpen(record)) return false;
  if (String(f(record, "Studio_Output_Plan_Status") || "").trim() !== "Ready") return false;
  const variantStatus = String(f(record, "Studio_Variant_Status") || "").trim() || "None";
  if (variantStatus !== "None") return false;
  const plan = item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null);
  if (!plan?.items?.length) return false;
  const assets = item4AssetManifest(record);
  return assets.length > 0;
}
/*__STUDIO_WORKER_END:item4TimelineAutoPrepareEligible__*/

export async function item4HealTimelineAutoPrepare(env, ctx = null) {
  const authorization = await resolveStudioCronAuthorization(env).catch((error) => {
    console.warn("timeline auto-prepare auth failed", error);
    return null;
  });
  if (!authorization?.authorized) return [];

  const rows = await listRecords(env, PRODUCTION_REQUEST_TABLE, {
    limit: 8,
    sortField: "Updated_At",
    sortDirection: "desc",
    filterFormula: 'AND({Test_Run_ID}=BLANK(),OR({Request_Status}="Draft",{Request_Status}="Ready"),{Studio_Output_Plan_Status}="Ready",OR({Studio_Variant_Status}="None",{Studio_Variant_Status}=BLANK()),OR(FIND("idea-vo-timeline=",{Production_Notes}),FIND("[timed-script]",{Production_Notes})))',
  }).catch(() => []);

  const pulses = [];
  for (const row of rows || []) {
    if (!item4TimelineAutoPrepareEligible(row)) continue;
    try {
      // Resume refuses to create the first queue rows (prepare-not-started).
      // Explicitly start Prepare the same way Create Timeline's waitUntil does.
      const variantsCall = studioInternalJsonRequest(`/api/production-requests/${row.id}/variants`, {});
      const result = await prepareItem4Variants(
        variantsCall.request,
        env,
        variantsCall.url,
        authorization,
        ctx
      );
      pulses.push({
        id: row.id,
        reason: "timeline-auto-prepare",
        status: result?.status || null,
        ready: result?.progress?.ready ?? null,
        target: result?.progress?.target ?? null,
      });
    } catch (error) {
      pulses.push({
        id: row.id,
        reason: "timeline-auto-prepare",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  if (pulses.length) {
    console.log("Studio timeline auto-prepare heal", JSON.stringify({ count: pulses.length, pulses }));
  }
  return pulses;
}
/*__STUDIO_WORKER_END:item4HealTimelineAutoPrepare__*/

export async function item4HealIncompletePreparingVariants(env) {
  const [preparing, errored] = await Promise.all([
    listRecords(env, PRODUCTION_REQUEST_TABLE, {
      limit: 12,
      sortField: "Updated_At",
      sortDirection: "desc",
      filterFormula: 'AND({Test_Run_ID}=BLANK(),{Studio_Variant_Status}="Preparing")',
    }).catch(() => []),
    listRecords(env, PRODUCTION_REQUEST_TABLE, {
      limit: 8,
      sortField: "Updated_At",
      sortDirection: "desc",
      filterFormula: 'AND({Test_Run_ID}=BLANK(),{Studio_Variant_Status}="Error")',
    }).catch(() => []),
  ]);
  const seen = new Set();
  const rows = [];
  for (const row of [...(preparing || []), ...(errored || [])]) {
    if (!row?.id || seen.has(row.id)) continue;
    seen.add(row.id);
    rows.push(row);
  }
  const pulses = [];
  for (const row of rows) {
    try {
      const result = await item4ResumePendingVariants(env, row.id, row);
      if (result?.attempted) {
        pulses.push({
          id: row.id,
          reason: result.reason,
          ready: result.ready_count,
          target: result.target_count,
          status: result.variant_status,
        });
      } else if (result?.reason) {
        pulses.push({ id: row.id, reason: result.reason, attempted: false });
      }
    } catch (error) {
      pulses.push({ id: row.id, error: error instanceof Error ? error.message : String(error) });
    }
  }
  if (pulses.length) console.log("Studio preparing variant-gap heal", JSON.stringify({ count: pulses.length, pulses }));
  return pulses;
}
/*__STUDIO_WORKER_END:item4HealIncompletePreparingVariants__*/

export async function getItem4WorkspaceStatus(request, env, url, authorization, ctx = null) {
  const recordId = item4RequestIdFromPath(url);

  // Workspace GET stays a fast read. If crops are still Preparing, waitUntil
  // resumes SMV1 so leftover Pending rows cannot sit at 14/15 until a human pulses.
  let makeHardening = { skipped: "workspace-read" };
  let record = await loadAuthorizedProductionRequest(env, recordId, authorization);
  let assets = item4AssetManifest(record).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));

  // Saved-state reopen: completed drafts do not need queue reconciliation,
  // Airtable mutation, preview polling, or crop relinking just to display
  // their already-authoritative frames. This also isolates the editor from
  // transient Make/Drive/queue dependency errors on mobile.
  if (url.searchParams.get("snapshot") === "1") {
    const manifest = item4VariantManifest(record);
    return respond(request, env, {
      ok: true,
      snapshot: true,
      production_request_id: record.id,
      multipart_part_size: ITEM4_LARGE_UPLOAD_PART_BYTES,
      idea_id: Array.isArray(f(record,"Idea_Candidate")) && f(record,"Idea_Candidate").length === 1 ? f(record,"Idea_Candidate")[0] : null,
      state: f(record, "Studio_Item4_State") || "Draft",
      assets_status: f(record, "Studio_Master_Asset_Status") || "None",
      assets,
      plan_status: item4EffectivePlanStatus(
      f(record, "Studio_Output_Plan_Status"),
      item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null),
      f(record, "Request_Status")
    ).status,
      plan: item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null),
      variant_status: f(record, "Studio_Variant_Status") || "None",
      variant_updated_at: f(record, "Studio_Variant_Updated_At") || null,
      variant_error: f(record, "Studio_Variant_Error") || null,
      variants: manifest,
      variant_progress: manifest ? {
        ready: Number(manifest.ready_count || 0),
        target: Number(manifest.target_count || 0),
      } : null,
      request_status: f(record, "Request_Status"),
      outputs: [],
      publish_status: item4ParseJson(f(record, "Studio_Publish_Status_JSON"), null),
    });
  }
  let masterAuthorityResume = { attempted: false, reason: "not-needed", execution_ids: [] };

  try {
    const masterAuthority = await item4ReconcileMasterAuthority(env, recordId, record);
    record = masterAuthority.record;
    assets = masterAuthority.assets.sort((a, b) => Number(a.order || 0) - Number(b.order || 0));

    // Reconciliation can only consume checkpoints that SMV1 already produced.
    // If one or more masters are still missing Google Drive + Media Asset
    // authority, actively resume the queued handoff instead of reporting
    // "Uploading" forever. This is what allows Item 4's lightweight browser
    // polling to self-heal a partially drained upload without a page reload or
    // a user retry.
    if (masterAuthority.status === "Uploading") {
      masterAuthorityResume = await item4ResumePendingMasterAuthority(env, recordId, record);
      record = masterAuthorityResume.record || record;
      assets = (masterAuthorityResume.assets || assets)
        .slice()
        .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    }
    const needsClipPoster = assets.some((asset) => item4LooksLikeVideoAsset(asset) && !item4LooksLikeImagePreviewUrl(asset?.poster_url));
    if (needsClipPoster && ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil((async () => {
        try {
          await item4BuildClipPostersLocally(env, recordId);
        } catch (error) {
          console.warn("Item 4 local clip poster deferred", error);
        }
        try {
          await item4PulseClipPosterJob(env, recordId);
        } catch (error) {
          console.warn("Item 4 clip poster job deferred", error);
        }
        try {
          await item4DrainPreviewCacheWorker(env, recordId, 4);
          await item4ReconcileMasterAuthority(env, recordId);
        } catch (error) {
          console.warn("Item 4 clip poster drain deferred", error);
        }
      })());
    }
    const staleCompression = item4HealStaleCompressionAssets(assets);
    if (staleCompression.changed) {
      assets = staleCompression.assets.slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
      const masterReady = String(f(record, "Studio_Master_Asset_Status") || "").trim() === "Ready";
      const patchFields = {
        Studio_Master_Assets_JSON: JSON.stringify(assets),
      };
      if (masterReady && !item4AssetsNeedStudioCompress(assets)) {
        patchFields.Studio_Item4_State = "Assets Ready";
      }
      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(item4UpdateRequestState(env, recordId, patchFields).catch((error) => {
          console.warn("Item 4 stale compression heal deferred", error);
        }));
      } else {
        try {
          record = await item4UpdateRequestState(env, recordId, patchFields);
        } catch (error) {
          console.warn("Item 4 stale compression heal failed", error);
        }
      }
    }
    if (item4AssetsNeedStudioCompress(assets) && ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(item4PulseStudioCompressJob(env, recordId).catch((error) => {
        console.warn("Item 4 studio-compress pulse deferred from workspace status", error);
      }));
    }
    if (studioIsAzFinishedVideo(record) && ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(advanceAzFinishedVideo(env, recordId, authorization, ctx).catch((error) => {
        console.warn("AZ finished-video advance deferred from compress workspace", recordId, error);
      }));
    }
  } catch (error) {
    masterAuthorityResume = {
      attempted: false,
      reason: "resume-deferred",
      execution_ids: [],
      error: error instanceof Error ? error.message : String(error),
    };
    console.warn("Item 4 master authority self-heal deferred from workspace status", error);
  }
  const plan = item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null);

  let variantResume = { attempted: false, reason: "not-needed", execution_ids: [] };
  if (plan?.items?.length) {
    try {
      let reconciled = await item4ReconcileVariants(env, recordId, record, { skipSanitize: true });
      record = reconciled.record;
      if (reconciled.status === "Preparing" && ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil((async () => {
          try {
            if (!await claimItem4PollResume(env.STUDIO_MEDIA, recordId)) return;
            await item4ResumePendingVariants(env, recordId, reconciled.record);
          } catch (error) {
            console.warn("Item 4 workspace variant resume deferred", error);
          }
        })());
        variantResume = { attempted: true, reason: "preparing-waituntil", execution_ids: [] };
      } else if (reconciled.status === "Ready") {
        try {
          record = await item4RelinkVariantQueueOutputs(env, reconciled.record);
        } catch (error) {
          console.warn("Item 4 destination relink deferred from Ready workspace", error);
        }
      }
    } catch (error) {
      variantResume = {
        attempted: false,
        reason: "resume-deferred",
        execution_ids: [],
        error: error instanceof Error ? error.message : String(error),
      };
      console.warn("Item 4 platform variant self-heal deferred from workspace status", error);
    }
  }

  let previewPendingCount = 0;
  try {
    const pendingPreviews = await item4PreviewPendingRows(env, recordId);
    previewPendingCount = pendingPreviews.length;
  } catch (error) {
    console.warn("Item 4 browser preview pending count failed without affecting production state", error);
  }

  const rows = await outputRowsForProductionRequest(env, recordId);
  const outputs = rows.filter((r) => Boolean(f(r, "Enabled"))).map((row) => ({
    ...mapProductionRequestOutput(row, record),
    platform_output: null,
  }));

  const assetsStatus = f(record, "Studio_Master_Asset_Status") || "None";
  const variantStatus = studioIsFinishedPassthrough(record)
    ? (String(f(record, "Studio_Variant_Status") || "") === "Ready" ? "Ready" : "Not Needed")
    : (f(record, "Studio_Variant_Status") || "None");
  if (
    ctx
    && typeof ctx.waitUntil === "function"
    && assetsStatus === "Ready"
    && (variantStatus === "Ready" || variantStatus === "Not Needed")
    && String(f(record, "Request_Status") || "").trim() === "Promoted"
  ) {
    ctx.waitUntil(enqueueStudioProductionJob(env, recordId).catch((error) => {
      console.warn("Item 4 produce enqueue after variants ready failed", recordId, error);
    }));
  }
  const previewSelfHealState = assetsStatus === "Error" || variantStatus === "Error"
    ? "error"
    : assetsStatus === "Uploading"
      ? "uploading"
      : (variantStatus === "Preparing" || previewPendingCount > 0)
        ? "preview_pending"
        : (masterAuthorityResume?.attempted || variantResume?.attempted)
          ? "retrying"
          : (assetsStatus === "Ready" && (variantStatus === "Ready" || variantStatus === "None" || variantStatus === "Not Needed"))
            ? "ready"
            : "idle";

  const manifest = item4VariantManifest(record);
  return respond(request, env, {
    ok: true,
    state: f(record, "Studio_Item4_State") || "Draft",
    assets_status: assetsStatus,
    assets,
    plan_status: item4EffectivePlanStatus(
      f(record, "Studio_Output_Plan_Status"),
      item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null),
      f(record, "Request_Status")
    ).status,
    plan,
    variant_status: variantStatus,
    variant_updated_at: f(record, "Studio_Variant_Updated_At") || null,
    variant_error: f(record, "Studio_Variant_Error") || null,
    variants: manifest,
    variant_progress: manifest ? { ready: Number(manifest.ready_count || 0), target: Number(manifest.target_count || 0) } : null,
    variant_resume: variantResume,
    make_hardening: makeHardening,
    make_hardening_worker_build: "0.10.42",
    master_authority_resume: masterAuthorityResume,
    preview_self_heal: {
      schema: "upload-preview-self-heal-v1",
      observable_state: previewSelfHealState,
      preview_pending_count: previewPendingCount,
      master_resume_attempted: Boolean(masterAuthorityResume?.attempted),
      variant_resume_attempted: Boolean(variantResume?.attempted),
      hard_refresh_required: false,
    },
    request_status: f(record, "Request_Status"),
    outputs,
    publish_status: item4ParseJson(f(record, "Studio_Publish_Status_JSON"), null),
  });
}
/*__STUDIO_WORKER_END:getItem4WorkspaceStatus__*/

export function canonicalProductionPlatform(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (PR_PLATFORMS.has(raw)) return raw;
  return PR_PLATFORM_ALIASES.get(raw.toLowerCase()) || raw;
}
/*__STUDIO_WORKER_END:canonicalProductionPlatform__*/

export function canonicalProductionPlatforms(values) {
  return [...new Set((Array.isArray(values) ? values : [])
    .map(canonicalProductionPlatform)
    .filter(Boolean))];
}/*__STUDIO_WORKER_END:canonicalProductionPlatforms__*/

export function ideaRecordIdFromProductionRequest(record) {
  const links = Array.isArray(f(record, "Idea_Candidate")) ? f(record, "Idea_Candidate") : [];
  return String(links[0] || "").trim() || null;
}
/*__STUDIO_WORKER_END:ideaRecordIdFromProductionRequest__*/

export function uniqueIdeaRecordIds(ideaIds) {
  return [...new Set((Array.isArray(ideaIds) ? ideaIds : [])
    .map((id) => String(id || "").trim())
    .filter((id) => /^rec[A-Za-z0-9]+$/.test(id)))];
}
/*__STUDIO_WORKER_END:uniqueIdeaRecordIds__*/

export async function loadIdeaListMetaByRecordId(env, ideaIds) {
  const unique = uniqueIdeaRecordIds(ideaIds);
  const titles = new Map();
  const photoWait = new Map();
  const chunks = [];
  for (let index = 0; index < unique.length; index += 40) chunks.push(unique.slice(index, index + 40));
  await Promise.all(chunks.map(async (chunk) => {
    const formula = `OR(${chunk.map((id) => `RECORD_ID()="${id}"`).join(",")})`;
    try {
      const rows = await listRecords(env, env.AIRTABLE_IDEA_TABLE_ID, {
        limit: chunk.length,
        filterFormula: formula,
        fields: ["Candidate_Title", "Studio_Photo_Wait_Status"],
      });
      for (const row of rows) {
        const title = String(f(row, "Candidate_Title") || "").trim();
        if (title) titles.set(row.id, title);
        photoWait.set(row.id, String(f(row, "Studio_Photo_Wait_Status") || "").trim());
      }
    } catch (error) {
      console.warn("Idea list meta lookup skipped", error);
    }
  }));
  return { titles, photoWait };
}
/*__STUDIO_WORKER_END:loadIdeaListMetaByRecordId__*/

export async function loadIdeaTitlesByRecordId(env, ideaIds) {
  const { titles } = await loadIdeaListMetaByRecordId(env, ideaIds);
  return titles;
}
/*__STUDIO_WORKER_END:loadIdeaTitlesByRecordId__*/

export async function loadIdeaPhotoWaitStatesByRecordId(env, ideaIds) {
  const { photoWait } = await loadIdeaListMetaByRecordId(env, ideaIds);
  return photoWait;
}
/*__STUDIO_WORKER_END:loadIdeaPhotoWaitStatesByRecordId__*/

export function mapProductionRequest(record, ideaTitle = null) {
  const links = (name) => Array.isArray(f(record, name)) ? f(record, name) : [];
  const platforms = canonicalProductionPlatforms(f(record, "Target_Platforms") || [])
    .filter((platform) => PR_PLATFORMS.has(platform));
  const rawStudioOutputPlan = item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null);
  const studioOutputPlan = rawStudioOutputPlan && Array.isArray(rawStudioOutputPlan.items)
    ? {
        ...rawStudioOutputPlan,
        items: rawStudioOutputPlan.items.filter((item) =>
          PR_PLATFORMS.has(String(item?.platform || "").trim())
        ),
      }
    : rawStudioOutputPlan;
  return {
    id: record.id,
    ...(studioIsVibeCut(record)||studioIsAzFinishedVideo(record)?{handoff_sla:measureHandoffSla(directHandoffClock(null,record),f(record,"Studio_Production_Handoff_Receipt"),Date.now(),f(record,"Request_Status")==="Promoted")}:{}),
    production_request_id: f(record, "Production_Request_ID"),
    test_run_id: f(record, "Test_Run_ID") || null,
    idea_candidate_links: links("Idea_Candidate"),
    idea_record_id: links("Idea_Candidate")[0] || null,
    idea_title: ideaTitle || String(f(record, "Idea_Title") || "").trim() || null,
    organization_links: links("Organization"),
    brand_links: links("Brand"),
    created_by_links: links("Created_By"),
    status: f(record, "Request_Status"),
    content_type: f(record, "Master_Content_Type"),
    platforms,
    voiceover_mode: f(record, "Voiceover_Mode"),
    voice_id: f(record, "Voice_ID") || null,
    voice_name: f(record, "Voice_Name") || null,
    background_music_mode: f(record, "Background_Music_Mode"),
    thumbnail_mode: f(record, "Thumbnail_Mode"),
    video_duration_seconds: f(record, "Video_Duration_Seconds"),
    voiceover_duration_seconds: f(record, "Voiceover_Duration_Seconds"),
    music_start_seconds: f(record, "Music_Start_Seconds"),
    video_clip_count_mode: f(record, "Video_Clip_Count_Mode"),
    video_clip_count_exact: f(record, "Video_Clip_Count_Exact"),
    video_clip_count_min: f(record, "Video_Clip_Count_Min"),
    video_clip_count_max: f(record, "Video_Clip_Count_Max"),
    carousel_slide_count_mode: f(record, "Carousel_Slide_Count_Mode"),
    carousel_slide_count_exact: f(record, "Carousel_Slide_Count_Exact"),
    carousel_slide_count_min: f(record, "Carousel_Slide_Count_Min"),
    carousel_slide_count_max: f(record, "Carousel_Slide_Count_Max"),
    carousel_image_mode: f(record, "Carousel_Image_Mode"),
    voiceover_tail_seconds: f(record, "Voiceover_Tail_Seconds"),
    selected_music_asset_links: links("Selected_Music_Asset"),
    title_mode: f(record, "Title_Mode"),
    requested_title: f(record, "Requested_Title"),
    caption_mode: f(record, "Caption_Mode"),
    requested_caption: f(record, "Requested_Caption"),
    script_mode: f(record, "Script_Mode"),
    requested_script: f(record, "Requested_Script"),
    primary_location: String(f(record, "Primary_Location") || "").trim() || null,
    production_notes: stripFactoryRevisionNote(f(record, "Production_Notes")),
    producer_plan: scriptedShortProducerPlanFromNotes(f(record, "Production_Notes")),
    factory_review_feedback: factoryLatestReviewFeedback(f(record, "Production_Notes")),
    revision_open: productionRequestRevisionOpen(record),
    created_at: f(record, "Created_At"),
    updated_at: f(record, "Updated_At"),
    submitted_at: f(record, "Submitted_At"),
    promoted_content_item_links: links("Promoted_Content_Item"),
    active: Boolean(f(record, "Active")),
    studio_master_assets: item4ParseJson(f(record, "Studio_Master_Assets_JSON"), []),
    studio_master_asset_count: Number(f(record, "Studio_Master_Asset_Count") || 0),
    studio_master_asset_status: f(record, "Studio_Master_Asset_Status") || "None",
    studio_output_plan: studioOutputPlan,
    studio_output_plan_status: item4EffectivePlanStatus(
      f(record, "Studio_Output_Plan_Status"),
      item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null),
      f(record, "Request_Status")
    ).status,
    studio_variant_manifest: item4ParseJson(f(record, "Studio_Variant_Manifest_JSON"), null),
    studio_variant_status: f(record, "Studio_Variant_Status") || "None",
    studio_variant_updated_at: f(record, "Studio_Variant_Updated_At") || null,
    studio_variant_error: f(record, "Studio_Variant_Error") || null,
    studio_item4_state: f(record, "Studio_Item4_State") || "Draft",
    studio_publish_batch_id: f(record, "Studio_Publish_Batch_ID") || null,
    studio_publish_requested_at: f(record, "Studio_Publish_Requested_At") || null,
    studio_publish_status: item4ParseJson(f(record, "Studio_Publish_Status_JSON"), null),
    studio_production_job: parseStudioProductionJob(record),
  };
}
/*__STUDIO_WORKER_END:mapProductionRequest__*/

export function productionRequestRecordIdFromPath(url) {
  const match = url.pathname.match(/\/api\/production-requests\/(rec[A-Za-z0-9]+)/);
  if (!match) throw new HttpError(400, "Invalid Production Request record ID");
  return match[1];
}
/*__STUDIO_WORKER_END:productionRequestRecordIdFromPath__*/

export function makeProductionRequestId() {
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  const random = secureProductionIdSuffix(6).toUpperCase();
  return `PR-${stamp}-${random}`;
}
/*__STUDIO_WORKER_END:makeProductionRequestId__*/

export async function loadAuthorizedProductionRequest(env, recordId, authorization) {
  const record = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, recordId);
  const orgLinks = Array.isArray(f(record, "Organization")) ? f(record, "Organization") : [];
  const brandLinks = Array.isArray(f(record, "Brand")) ? f(record, "Brand") : [];

  if (!orgLinks.includes(authorization?.organization?.record_id) ||
      !membershipAllowsBrand(authorization, brandLinks)) {
    throw new HttpError(403, "Production Request is not part of the authorized Studio tenant/brand");
  }
  return record;
}
/*__STUDIO_WORKER_END:loadAuthorizedProductionRequest__*/

export function normalizeChoice(value, allowed, fallback, label) {
  const normalized = String(value ?? fallback ?? "").trim() || String(fallback || "");
  if (!allowed.has(normalized)) throw new HttpError(400, `${label} is invalid`);
  return normalized;
}
/*__STUDIO_WORKER_END:normalizeChoice__*/

export function nullableInt(value, min, max, label) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || Math.trunc(n) !== n || n < min || n > max) {
    throw new HttpError(400, `${label} must be a whole number from ${min} to ${max}`);
  }
  return n;
}
/*__STUDIO_WORKER_END:nullableInt__*/

export function nullableWholeSeconds(value, min, max, label) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) {
    throw new HttpError(400, `${label} must be a whole number from ${min} to ${max}`);
  }
  const whole = Math.ceil(n - 1e-9);
  if (whole < min || whole > max) {
    throw new HttpError(400, `${label} must be a whole number from ${min} to ${max}`);
  }
  return whole;
}
/*__STUDIO_WORKER_END:nullableWholeSeconds__*/

export function nullableNumber(value, min, max, label) {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) {
    throw new HttpError(400, `${label} must be between ${min} and ${max}`);
  }
  return n;
}
/*__STUDIO_WORKER_END:nullableNumber__*/

export async function validateMusicAsset(env, recordId) {
  if (!recordId) return null;
  if (!/^rec[A-Za-z0-9]+$/.test(recordId)) throw new HttpError(400, "Selected music record ID is invalid");
  const record = await airtableFetch(env, env.AIRTABLE_MEDIA_TABLE_ID, recordId);
  if (Boolean(f(record, "Do_Not_Use"))) throw new HttpError(409, "Selected music asset is marked Do Not Use");
  const assetType = String(f(record, "Asset Type") || "").toLowerCase();
  const assetRole = String(f(record, "Asset_Role") || "").toLowerCase();
  if (!assetType.includes("audio") && assetRole !== "music") {
    throw new HttpError(409, "Selected Media Asset is not a music/audio asset");
  }
  return record;
}
/*__STUDIO_WORKER_END:validateMusicAsset__*/

export function normalizeRequestedVoice(payload, voiceoverMode) {
  if (voiceoverMode !== "Yes") return { voice_id: null, voice_name: null };
  const voiceId = String(payload?.voice_id || payload?.selected_voice_id || "").trim().slice(0, 120) || PHASE6_DEFAULT_VOICE_ID;
  const suppliedName = String(payload?.voice_name || "").trim().slice(0, 80);
  const voiceName = suppliedName
    || (voiceId === PHASE6_GEORGE_VOICE_ID ? "George" : voiceId === PHASE6_DEFAULT_VOICE_ID ? "Kate" : voiceId);
  return { voice_id: voiceId, voice_name: voiceName };
}
/*__STUDIO_WORKER_END:normalizeRequestedVoice__*/

export function requestedVoiceFromProductionRequest(record, profile) {
  const mode = String(f(record, "Voiceover_Mode") || "").trim();
  if (mode !== "Yes") return { voice_id: null, voice_name: null, voice_choice: null };
  let resolved;
  try {
    resolved = resolveProductionNarrationVoice(f(record, "Voice_ID"), f(record, "Voice_Name"),
      profile?.fields || profile, PHASE6_DEFAULT_VOICE_ID);
  } catch (error) {
    throw new HttpError(409, error.message);
  }
  const { voice_id: voiceId, voice_name: voiceName } = resolved;
  const lower = voiceName.toLowerCase();
  const voiceChoice = voiceId === PHASE6_GEORGE_VOICE_ID || lower === "george"
    ? "George"
    : (voiceId === PHASE6_DEFAULT_VOICE_ID || lower === "kate" ? "Kate" : null);
  return { voice_id: voiceId, voice_name: voiceName, voice_choice: voiceChoice };
}
/*__STUDIO_WORKER_END:requestedVoiceFromProductionRequest__*/

export async function cleanProductionRequestPayload(payload, env) {
  const vibeCut = studioIsVibeCut(payload?.production_notes);
  const vibeHorizontal = vibeCut && isHorizontalVibeCutAspect(payload?.production_notes);
  const contentTypeRaw = vibeCut ? (vibeHorizontal ? "Longform Video" : "Vertical Short Video") : String(payload?.content_type || "").trim();
  const contentType = contentTypeRaw
    ? normalizeChoice(contentTypeRaw, PR_CONTENT_TYPES, "", "Master content type")
    : null;

  const platformsRaw = Array.isArray(payload?.platforms) ? payload.platforms : [];
  const platforms = canonicalProductionPlatforms(platformsRaw);
  if (vibeCut) {
    // Preserve the generic platform canonicalization contract for non-video
    // workflows; Vibe Cut then enforces its orientation-based destinations.
    const expectedPlatforms = vibeHorizontal
      ? ["YouTube"] : ["Instagram", "Facebook", "TikTok", "YouTube"];
    platforms.splice(0, platforms.length, ...expectedPlatforms);
  }
  const invalidPlatforms = platforms.filter(v => !PR_PLATFORMS.has(v));
  if (invalidPlatforms.length) throw new HttpError(400, `Unsupported platform(s): ${invalidPlatforms.join(", ")}`);

  const voiceoverMode = vibeCut ? "No" : normalizeChoice(payload?.voiceover_mode, PR_TRISTATE, "Yes", "Voiceover mode");
  const backgroundMusicMode = vibeCut ? "Yes" : normalizeChoice(payload?.background_music_mode, PR_TRISTATE, "Yes", "Background music mode");
  const thumbnailMode = vibeCut ? "Yes" : normalizeChoice(payload?.thumbnail_mode, PR_THUMBNAIL_MODES, "Yes", "Thumbnail mode");

  const videoClipCountMode = vibeCut ? "AI decides" : normalizeChoice(payload?.video_clip_count_mode, PR_COUNT_MODES, "AI decides", "Video clip count mode");
  const slideCountApplies = ["Carousel", "Photo Set", "Feed Post"].includes(contentType);
  const carouselSlideCountMode = slideCountApplies
    ? normalizeChoice(payload?.carousel_slide_count_mode, PR_COUNT_MODES, "AI decides", "Carousel slide count mode")
    : (vibeCut ? null : "AI decides");

  const vibeTarget = vibeCut ? parseVibeCutDirective(payload?.production_notes)?.target_seconds : null;
  const videoDurationSeconds = nullableWholeSeconds(vibeTarget || payload?.video_duration_seconds, 5, 600, "Video duration");
  let voiceoverDurationSeconds = vibeCut ? null : nullableNumber(payload?.voiceover_duration_seconds, 1, 600, "Voiceover duration");
  if (voiceoverMode === "Yes" && voiceoverDurationSeconds != null && voiceoverDurationSeconds < 4) {
    voiceoverDurationSeconds = 4;
  }
  const musicStartSeconds = nullableNumber(payload?.music_start_seconds, 0, 3600, "Music start");
  const voiceoverTailSeconds = 0;

  let videoClipCountExact = vibeCut ? null : nullableInt(payload?.video_clip_count_exact, 1, 60, "Exact video clip count");
  let videoClipCountMin = vibeCut ? null : nullableInt(payload?.video_clip_count_min, 1, 60, "Minimum video clip count");
  let videoClipCountMax = vibeCut ? null : nullableInt(payload?.video_clip_count_max, 1, 60, "Maximum video clip count");

  if (videoClipCountMode === "AI decides") {
    videoClipCountExact = videoClipCountMin = videoClipCountMax = null;
  } else if (videoClipCountMode === "Exact") {
    if (videoClipCountExact === null) throw new HttpError(400, "Enter the exact video clip count");
    videoClipCountMin = videoClipCountMax = null;
  } else {
    if (videoClipCountMin === null || videoClipCountMax === null) throw new HttpError(400, "Enter both minimum and maximum video clip counts");
    if (videoClipCountMin > videoClipCountMax) throw new HttpError(400, "Minimum video clip count cannot exceed maximum");
    videoClipCountExact = null;
  }

  let carouselSlideCountExact = null;
  let carouselSlideCountMin = null;
  let carouselSlideCountMax = null;

  if (slideCountApplies) {
    const slideExactRaw = payload?.carousel_slide_count_exact;
    const slideExactCoerced = (slideExactRaw === 0 || slideExactRaw === "0") ? 1 : slideExactRaw;
    carouselSlideCountExact = nullableInt(slideExactCoerced, 1, Number.MAX_SAFE_INTEGER, "Exact carousel slide count");
    carouselSlideCountMin = nullableInt(payload?.carousel_slide_count_min, 1, Number.MAX_SAFE_INTEGER, "Minimum carousel slide count");
    carouselSlideCountMax = nullableInt(payload?.carousel_slide_count_max, 1, Number.MAX_SAFE_INTEGER, "Maximum carousel slide count");

    if (carouselSlideCountMode === "AI decides") {
      carouselSlideCountExact = carouselSlideCountMin = carouselSlideCountMax = null;
    } else if (carouselSlideCountMode === "Exact") {
      if (carouselSlideCountExact === null) throw new HttpError(400, "Enter the exact carousel slide count");
      carouselSlideCountMin = carouselSlideCountMax = null;
    } else {
      if (carouselSlideCountMin === null || carouselSlideCountMax === null) throw new HttpError(400, "Enter both minimum and maximum carousel slide counts");
      if (carouselSlideCountMin > carouselSlideCountMax) throw new HttpError(400, "Minimum carousel slide count cannot exceed maximum");
      carouselSlideCountExact = null;
    }
  }

  const carouselImageMode = vibeCut ? null : normalizeChoice(
    payload?.carousel_image_mode,
    PR_CAROUSEL_IMAGE_MODES,
    "Make AI Generated",
    "Carousel image mode"
  );

  let titleMode = normalizeChoice(payload?.title_mode, PR_TEXT_MODES, "AI decides", "Title mode");
  let captionMode = normalizeChoice(payload?.caption_mode, PR_TEXT_MODES, "AI decides", "Caption mode");
  let scriptMode = vibeCut ? "Leave blank" : normalizeChoice(payload?.script_mode, PR_TEXT_MODES, "AI decides", "Script mode");

  let requestedTitle = String(payload?.requested_title || "").trim();
  let requestedCaption = String(payload?.requested_caption || "").trim();
  let requestedScript = vibeCut ? "" : String(payload?.requested_script || "").trim();
  const productionNotes = String(payload?.production_notes || "").trim();
  const primaryLocation = String(payload?.primary_location || "").trim();

  if (requestedTitle.length > 500) throw new HttpError(400, "Requested title must be 500 characters or fewer");
  if (requestedCaption.length > 10000) throw new HttpError(400, "Requested caption must be 10000 characters or fewer");
  if (requestedScript.length > 25000) throw new HttpError(400, "Requested script must be 25000 characters or fewer");
  if (productionNotes.length > 10000) throw new HttpError(400, "Production notes must be 10000 characters or fewer");
  if (primaryLocation.length > 200) throw new HttpError(400, "Primary location must be 200 characters or fewer");

  // Pasted copy with mode left on "AI decides" is an operator footgun: P1 only
  // honors forced text when mode is Force exact. Upgrade automatically.
  if (requestedTitle && titleMode === "AI decides") titleMode = "Force exact";
  if (requestedCaption && captionMode === "AI decides") captionMode = "Force exact";
  if (requestedScript && scriptMode === "AI decides") scriptMode = "Force exact";

  if (titleMode === "Force exact" && !requestedTitle) throw new HttpError(400, "Enter a title when Title mode is Force exact");
  if (captionMode === "Force exact" && !requestedCaption) throw new HttpError(400, "Enter a caption when Caption mode is Force exact");
  if (scriptMode === "Force exact" && !requestedScript) throw new HttpError(400, "Enter a script when Script mode is Force exact");
  if (titleMode === "Leave blank") requestedTitle = "";
  if (captionMode === "Leave blank") requestedCaption = "";
  if (scriptMode === "Leave blank") requestedScript = "";

  const selectedMusicAssetId = String(payload?.selected_music_asset_id || "").trim() || null;
  if (selectedMusicAssetId) await validateMusicAsset(env, selectedMusicAssetId);

  const requestedVoice = vibeCut ? { voice_id: null, voice_name: null } : normalizeRequestedVoice(payload, voiceoverMode);

  return {
    content_type: contentType,
    platforms,
    voiceover_mode: voiceoverMode,
    background_music_mode: backgroundMusicMode,
    thumbnail_mode: thumbnailMode,
    video_duration_seconds: videoDurationSeconds,
    voiceover_duration_seconds: voiceoverDurationSeconds,
    music_start_seconds: musicStartSeconds,
    video_clip_count_mode: videoClipCountMode,
    video_clip_count_exact: videoClipCountExact,
    video_clip_count_min: videoClipCountMin,
    video_clip_count_max: videoClipCountMax,
    carousel_slide_count_mode: carouselSlideCountMode,
    carousel_slide_count_exact: carouselSlideCountExact,
    carousel_slide_count_min: carouselSlideCountMin,
    carousel_slide_count_max: carouselSlideCountMax,
    carousel_image_mode: carouselImageMode,
    voiceover_tail_seconds: voiceoverTailSeconds,
    selected_music_asset_id: selectedMusicAssetId,
    voice_id: requestedVoice.voice_id,
    voice_name: requestedVoice.voice_name,
    title_mode: titleMode,
    requested_title: requestedTitle,
    caption_mode: captionMode,
    requested_caption: requestedCaption,
    script_mode: scriptMode,
    requested_script: requestedScript,
    primary_location: primaryLocation,
    production_notes: productionNotes,
  };
}
/*__STUDIO_WORKER_END:cleanProductionRequestPayload__*/

export function productionRequestFields(input, nowIso, { status = "Draft" } = {}) {
  const notes = String(input.production_notes || "");
  const az = /origin=az-finished-video/i.test(notes);
  const vibeCut = studioIsVibeCut(notes);
  const vibeHorizontal = vibeCut && isHorizontalVibeCutAspect(notes);
  const vibeDirective = vibeCut ? parseVibeCutDirective(notes) : null;
  const vibeTargetSeconds = Number(vibeDirective?.target_seconds || 0);
  return {
    Request_Status: status,
    Master_Content_Type: vibeCut
      ? (vibeHorizontal ? "Longform Video" : "Vertical Short Video")
      : (input.content_type || null),
    Target_Platforms: vibeHorizontal
      ? ["YouTube"]
      : (input.platforms || []),
    Voiceover_Mode: (az || vibeCut) ? "No" : input.voiceover_mode,
    Background_Music_Mode: az ? "No" : (vibeCut ? "Yes" : input.background_music_mode),
    Thumbnail_Mode: (/ez-input=finished-(video|stills|carousel)/i.test(notes) || vibeCut)
      ? "Yes"
      : input.thumbnail_mode,
    // Vibe Cut expands one long master into many beat-synced trims in stamp/T1.
    // Never lock Exact=1 (I4/form defaults) — that forces a single head-of-file trim.
    Video_Clip_Count_Mode: vibeCut ? "AI decides" : input.video_clip_count_mode,
    Video_Clip_Count_Exact: vibeCut ? null : input.video_clip_count_exact,
    Video_Clip_Count_Min: vibeCut ? null : input.video_clip_count_min,
    Video_Clip_Count_Max: vibeCut ? null : input.video_clip_count_max,
    Video_Duration_Seconds: (vibeCut && vibeTargetSeconds > 0)
      ? vibeTargetSeconds
      : input.video_duration_seconds,
    Voiceover_Duration_Seconds: vibeCut ? null : input.voiceover_duration_seconds,
    Music_Start_Seconds: input.music_start_seconds,
    Carousel_Slide_Count_Mode: vibeCut ? null : input.carousel_slide_count_mode,
    Carousel_Slide_Count_Exact: vibeCut ? null : input.carousel_slide_count_exact,
    Carousel_Slide_Count_Min: vibeCut ? null : input.carousel_slide_count_min,
    Carousel_Slide_Count_Max: vibeCut ? null : input.carousel_slide_count_max,
    Carousel_Image_Mode: vibeCut ? null : input.carousel_image_mode,
    Voiceover_Tail_Seconds: input.voiceover_tail_seconds,
    Selected_Music_Asset: input.selected_music_asset_id ? [input.selected_music_asset_id] : [],
    Voice_ID: vibeCut ? null : (input.voice_id || null),
    Voice_Name: vibeCut ? null : (input.voice_name || null),
    Title_Mode: input.title_mode,
    Requested_Title: input.requested_title || null,
    Caption_Mode: studioWritableTextMode(input.caption_mode),
    Requested_Caption: input.requested_caption || null,
    Script_Mode: vibeCut ? "Leave blank" : input.script_mode,
    Requested_Script: vibeCut ? null : (input.requested_script || null),
    Primary_Location: input.primary_location || null,
    Production_Notes: input.production_notes || null,
    Updated_At: nowIso,
    Active: true,
  };
}
/*__STUDIO_WORKER_END:productionRequestFields__*/

export function productionRequestDefaultsFromIdea(idea) {
  return {
    content_type: String(f(idea, "Production_Content_Type") || "").trim() || null,
    platforms: (() => {
      // Legacy ideas can still carry retired platform suggestions. Never let
      // auto-created photo-wait drafts fail validation before matching photos.
      // This filters only inherited defaults, not explicit operator payloads.
      const supported = (values) => canonicalProductionPlatforms(values)
        .filter((platform) => PR_PLATFORMS.has(platform));
      const productionPlatforms = supported(f(idea, "Production_Target_Platforms"));
      if (productionPlatforms.length) return productionPlatforms;
      if (f(idea,"Production_Content_Type")==="Vertical Short Video") return [...AUTONOMOUS_STANDARD_PLATFORMS];
      return supported(f(idea, "Suggested_Platforms"));
    })(),
    voiceover_mode: String(f(idea, "Production_Include_Voiceover") || "Yes").trim() || "Yes",
    background_music_mode: String(f(idea, "Production_Include_Background_Music") || "Yes").trim() || "Yes",
    thumbnail_mode: String(f(idea, "Production_Include_Thumbnail") || "Yes").trim() || "Yes",
    video_duration_seconds: ["Photo Set", "Carousel", "Feed Post"].includes(String(f(idea, "Production_Content_Type") || "").trim())
      ? null
      : (f(idea, "Production_Video_Duration") || 30),
    voiceover_duration_seconds: ["Photo Set", "Carousel", "Feed Post"].includes(String(f(idea, "Production_Content_Type") || "").trim())
      ? null
      : (f(idea, "Voiceover_Duration_Seconds")
      ?? autonomousDefaultVoiceoverSeconds(f(idea, "Production_Video_Duration") || 30)),
    music_start_seconds: f(idea, "Music_Start_Seconds") ?? 0,
    video_clip_count_mode: f(idea, "Production_Video_Clip_Count") ? "Exact" : "AI decides",
    video_clip_count_exact: f(idea, "Production_Video_Clip_Count") || null,
    video_clip_count_min: null,
    video_clip_count_max: null,
    carousel_slide_count_mode: f(idea, "Production_Carousel_Slide_Count_Mode")
      || (f(idea, "Production_Carousel_Slide_Count") ? "Exact" : "AI decides"),
    carousel_slide_count_exact: f(idea, "Production_Carousel_Slide_Count") || null,
    carousel_slide_count_min: f(idea, "Production_Carousel_Slide_Count_Min") || null,
    carousel_slide_count_max: f(idea, "Production_Carousel_Slide_Count_Max") || null,
    carousel_image_mode: String(f(idea, "Production_Carousel_Image_Mode") || "Make AI Generated").trim() || "Make AI Generated",
    voiceover_tail_seconds: 0,
    selected_music_asset_id: null,
    voice_id: null,
    voice_name: null,
    title_mode: "AI decides",
    requested_title: "",
    caption_mode: "AI decides",
    requested_caption: "",
    script_mode: "AI decides",
    requested_script: "",
    primary_location: suggestPrimaryLocationFromIdea(idea).name || "",
    // Carry Idea creative direction into Production without claiming exact media.
    production_notes: ideaProducerDirection(f(idea, "Idea_Summary")),
  };
}
/*__STUDIO_WORKER_END:productionRequestDefaultsFromIdea__*/

export function suggestPrimaryLocationFromIdea(idea) {
  const primary = String(f(idea, "Primary_Location") || "").trim();
  if (primary) return { name: primary, source: "idea.Primary_Location" };
  const area = String(f(idea, "Neighborhood_or_Area") || "").trim();
  if (area) return { name: area, source: "idea.Neighborhood_or_Area" };
  const blob = [
    f(idea, "Candidate_Title"),
    f(idea, "Idea_Summary"),
    f(idea, "Hook"),
  ].filter(Boolean).join(" ");
  const matched = studioMatchKnownPlace(blob);
  if (matched) {
    let name = matched.split(" ").map((part) => (part === "the" ? "The" : part.charAt(0).toUpperCase() + part.slice(1))).join(" ");
    if (matched === "the loop") name = "The Loop";
    return { name, source: "idea_copy_match" };
  }
  const market = studioMarketName(idea);
  if (market) return { name: market, source: "idea.Market_Name" };
  return { name: "", source: "" };
}
/*__STUDIO_WORKER_END:suggestPrimaryLocationFromIdea__*/

export async function listOpenProductionRequests(env, { limit = 100, fields = PRODUCTION_REQUEST_LIST_FIELDS } = {}) {
  // Reopened promoted revisions come from the authoritative Supabase store.
  // They must not depend on an ordinary draft-list read succeeding.
  const revisions = await listSupabaseRevisionOpenProductionRequests(env, { limit });
  let drafts = [];
  try {
    drafts = await listRecords(env, PRODUCTION_REQUEST_TABLE, {
      limit,
      sortField: "Updated_At",
      sortDirection: "desc",
      filterFormula: OPEN_PRODUCTION_REQUEST_FORMULA,
      fields,
    });
  } catch (error) {
    if (!revisions.length) throw error;
    console.warn("ordinary production draft read failed; preserving reopened revisions", error);
  }
  // Reopened revisions must own the first slots, not be truncated behind up to
  // 100 ordinary drafts. Keep the authoritative revision version if IDs collide.
  // No records or output states are written here.
  const prioritized = new Map(revisions.map(row => [row.id, row]));
  for (const draft of drafts) {
    if (!prioritized.has(draft.id)) prioritized.set(draft.id, draft);
  }
  return [...prioritized.values()].slice(0, limit);
}
/*__STUDIO_WORKER_END:listOpenProductionRequests__*/

export async function existingDraftForIdea(env, ideaRecordId, authorization, loadedIdea = null) {
  // The Idea Candidate owns the reciprocal "Production Requests" link. Looking
  // up its draft through the global open-request list is both unnecessarily
  // expensive and incomplete when the list is capped/paginated. It can exhaust
  // the Worker subrequest budget and turn Open Production into HTTP 500.
  const idea = loadedIdea?.id === ideaRecordId
    ? loadedIdea
    : await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, ideaRecordId);
  let linkedIds = [...new Set(arrayOrEmpty(f(idea, "Production Requests"))
    .map(id => String(id || "").trim())
    .filter(id => /^rec[A-Za-z0-9]+$/.test(id)))];
  // Phase 6 SoR: Airtable no longer maintains the reciprocal link. Fall back to
  // production_requests.idea_candidate_id before treating this as "no draft".
  if (!linkedIds.length) {
    const fromFk = await listSupabaseOpenProductionRequestIdsForIdea(env, ideaRecordId).catch(() => null);
    if (Array.isArray(fromFk) && fromFk.length) {
      linkedIds = fromFk.filter(Boolean);
    }
  }
  if (!linkedIds.length) return null;

  // Fail closed if a linked draft cannot be read; treating that as "no draft"
  // would create a duplicate request and could produce the same idea twice.
  const records = await Promise.all(linkedIds.map(id =>
    airtableFetch(env, PRODUCTION_REQUEST_TABLE, id)
  ));
  const matches = records.filter((record) => {
    const ideaLinks = arrayOrEmpty(f(record, "Idea_Candidate"));
    const orgLinks = arrayOrEmpty(f(record, "Organization"));
    const brandLinks = arrayOrEmpty(f(record, "Brand"));
    const status = String(f(record, "Request_Status") || "").trim();
    return ideaLinks.includes(ideaRecordId) &&
      orgLinks.includes(authorization?.organization?.record_id) &&
      membershipAllowsBrand(authorization, brandLinks) &&
      ["Draft", "Ready", "Submitted"].includes(status) &&
      Boolean(f(record, "Active"));
  }).map((record) => ({
    id: record.id,
    status: String(f(record, "Request_Status") || "").trim(),
    createdAt: f(record, "Created_At") || record.createdTime || "",
    record,
  }));
  const preferred = preferAuthoritativeProductionRequest(matches);
  return preferred ? (matches.find(row => row.id === preferred.id)?.record || null) : null;
}
/*__STUDIO_WORKER_END:existingDraftForIdea__*/

export async function loadContentProfileRecord(env, authorization, profileId) {
  const id = String(profileId || "").trim();
  if (!id) return null;
  try {
    return await resolveWorkingContentProfile(env, authorization, id);
  } catch {
    try {
      return await airtableFetch(env, "Content Profiles", id);
    } catch {
      return null;
    }
  }
}
/*__STUDIO_WORKER_END:loadContentProfileRecord__*/

export async function resolveDraftNarrationVoice(env, idea, authorization, fallback = {}, preferredProfileId = null) {
  const ideaProfileId = arrayOrEmpty(f(idea, "Content_Profile"))[0]
    || arrayOrEmpty(f(idea, "Content Profiles"))[0] || "";
  const profileId = ideaProfileId || preferredProfileId;
  const record = profileId
    ? await loadContentProfileRecord(env, authorization, profileId)
    : await resolveWorkingContentProfile(env, authorization, null).catch(() => null);
  if (!record || (profileId && record.id !== profileId))
    throw new HttpError(409, "Content profile could not be resolved for narration");
  try {
    return resolveRequiredProfileNarrationVoice(record.fields || record);
  } catch (error) {
    throw new HttpError(409, error.message);
  }
}
/*__STUDIO_WORKER_END:resolveDraftNarrationVoice__*/

export function isUnsetOrKateDefaultVoice(voiceId, { explicit = false } = {}) {
  if (explicit) return false;
  const id = String(voiceId || "").trim();
  return !id || id === PHASE6_DEFAULT_VOICE_ID;
}
/*__STUDIO_WORKER_END:isUnsetOrKateDefaultVoice__*/

export async function maybeHealDraftNarrationVoice(env, record, idea, authorization, preferredProfileId = null) {
  if (String(f(record, "Voiceover_Mode") || "Yes").trim() !== "Yes") return record;
  const storedId = String(f(record, "Voice_ID") || "").trim();
  const narration = await resolveDraftNarrationVoice(env, idea, authorization, {
    voice_id: PHASE6_DEFAULT_VOICE_ID,
    voice_name: "Kate",
  }, preferredProfileId);
  if (narration.voice_id === storedId && narration.voice_name === String(f(record, "Voice_Name") || "").trim()) return record;
  try {
    return await item4UpdateRequestState(env, record.id, {
      Voice_ID: narration.voice_id,
      Voice_Name: narration.voice_name || narration.voice_id,
    });
  } catch (error) {
    console.warn("draft narration voice heal failed", record.id, error);
    return record;
  }
}
/*__STUDIO_WORKER_END:maybeHealDraftNarrationVoice__*/

export async function createDraftForIdea(env, idea, authorization, input = null, { preferredProfileId = null, directModeLease = false, finishedMaeAuthorized = false, expectedAutomaticSelection = null, requireNoExistingRequest = false, existingReadyClaim = null } = {}) {
  const now = new Date().toISOString();
  const defaults = productionRequestDefaultsFromIdea(idea);
  // HTML/EZ defaults send Kate. Treat that as unset unless the operator explicitly
  // picked a voice, so Admin profile defaults (Hank, etc.) still win.
  if (
    String((input || defaults).voiceover_mode || "Yes").trim() === "Yes"
  ) {
    const narration = await resolveDraftNarrationVoice(env, idea, authorization, {
      voice_id: PHASE6_DEFAULT_VOICE_ID,
      voice_name: "Kate",
    }, preferredProfileId);
    defaults.voice_id = narration.voice_id;
    defaults.voice_name = narration.voice_name;
    if (input && typeof input === "object") {
      input = { ...input, voice_id: defaults.voice_id, voice_name: defaults.voice_name };
    }
  }
  const cleaned = input || await cleanProductionRequestPayload(defaults, env);
  // An explicit draft payload may override defaults; never let that silently
  // drop the Idea's original human creative direction.
  cleaned.production_notes = mergeIdeaProducerDirection(cleaned.production_notes, f(idea, "Idea_Summary"));
  // #2647: A novel, media-incomplete Idea must arrive in pre-production with
  // its capture requirements; this is a Draft instruction, never an approval.
  const capturePlan = f(idea, "Required_Asset_Checklist");
  const sourcingReadiness = String(f(idea, "Asset_Readiness") || "");
  if (["Needs new media", "Partial"].includes(sourcingReadiness)
      && Array.isArray(capturePlan) && capturePlan.length) {
    const captureItems = capturePlan.map(value => String(value || "").trim().slice(0, 100))
      .filter(Boolean).slice(0, 5);
    if (captureItems.length) {
      cleaned.production_notes = [cleaned.production_notes,
        "Media to capture/upload before production: " + captureItems.join("; ")]
        .filter(Boolean).join("\n");
    }
  }
  if (!String(cleaned.primary_location || "").trim() && defaults.primary_location) {
    cleaned.primary_location = defaults.primary_location;
  }
  if (/az-mae-authorized\s*=|az-publish-mode\s*=\s*mae\b/i.test(cleaned.production_notes || "")) {
    if (!finishedMaeAuthorized || finishedPublishMode(cleaned.production_notes) !== "mae"
        || f(idea, "Studio_Production_Source") !== "finished_video"
        || f(idea, "Studio_Production_Mode") !== "automatic")
      throw new HttpError(403, "MAE upload intent requires the authorized Finished Video intake");
  } else if (finishedMaeAuthorized) {
    throw new HttpError(409, "MAE upload intent was lost before draft creation");
  }
  const ideaProfileId = arrayOrEmpty(f(idea, "Content_Profile"))[0];
  let brandId = authorization.brand.record_id;
  if (ideaProfileId) {
    try {
      const ideaProfile = await airtableFetch(env, STUDIO_IDEA_PROFILE_TABLE_ID, ideaProfileId);
      brandId = arrayOrEmpty(f(ideaProfile, "Brand"))[0] || brandId;
    } catch {}
  }
  const fields = {
    Production_Request_ID: makeProductionRequestId(),
    Idea_Candidate: [idea.id],
    Test_Run_ID: String(f(idea, "Test_Run_ID") || "").trim() || null,
    Organization: [authorization.organization.record_id],
    Brand: [brandId],
    Created_By: [authorization.user.record_id],
    Created_At: now,
    Studio_Master_Asset_Status: "None",
    Studio_Master_Asset_Count: 0,
    Studio_Output_Plan_Status: "Needs Plan",
    Studio_Item4_State: "Draft",
    ...productionRequestFields(cleaned, now),
  };

  const save = () => airtableFetch(env, PRODUCTION_REQUEST_TABLE, "", {
    method: "POST",
    body: JSON.stringify({ fields, typecast: true }),
  });
  if (existingReadyClaim !== null && !expectedAutomaticSelection)
    throw new HttpError(409,"Existing Ready-production claim requires exact automatic selection");
  if ((expectedAutomaticSelection || requireNoExistingRequest) && (!directModeLease || !scopedIdeaModeTransitionEnabled(env)))
    throw new HttpError(503,"Automatic selected-media admission lease unavailable");
  if (!directModeLease || !scopedIdeaModeTransitionEnabled(env)) return save();
  return withIdeaDraftAdmissionLease(env, idea.id, {
    existingClaim: existingReadyClaim,
    readClaim: id => readyProductionRead(env.STUDIO_MEDIA,id),
    fail: message => new HttpError(409,message),
    work: async assertOwned => {
    const current = await airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,idea.id);
    if (current?.id !== idea.id || isExplicitManualIdea(current) || f(current,"Candidate_Status") === "On Hold")
      throw new HttpError(409,"Idea mode or hold changed; refresh before production");
    if (expectedAutomaticSelection) {
      const selected = automaticSelectedIdeaAdmission(current.fields);
      if (!selected || JSON.stringify(selected)!==JSON.stringify(expectedAutomaticSelection) ||
          firstLinkedRecordId(f(current,"Content_Profile"))!==ideaProfileId)
        throw new HttpError(409,"Automatic selected media or route changed before admission");
    }
    if (expectedAutomaticSelection || requireNoExistingRequest) {
      const canonical = await listSupabaseOpenProductionRequestIdsForIdea(env, idea.id);
      if (!Array.isArray(canonical)) throw new HttpError(503,"Production ownership unavailable; check progress before retrying");
      if (canonical.length) throw new HttpError(409,"An existing Production request owns this Idea. Check its progress before retrying.");
    }
    await assertOwned();
    return await save();
    },
  });
}
/*__STUDIO_WORKER_END:createDraftForIdea__*/

/** Storyboard-only production preflight. Ordinary Ideas and Vibe Cuts are unchanged. */
export async function verifiedStoryFirstProduction(env, idea) {
  const story = parseStoryFirstNotes(f(idea, "Production_Config_Notes"));
  if (!story) return null;
  const profileId = firstLinkedRecordId(f(idea, "Content_Profile"));
  if (!profileId || story.profile_id !== profileId) throw new HttpError(403, "Story-first Content Profile mismatch");
  const ready = storyFirstReadiness(story);
  if (!ready.ready) throw new HttpError(409, "Finish selecting acceptable media for scenes " + ready.unresolved.join(", ") + " before Production");
  const ids = [...new Set(story.scenes.map(scene => scene.assigned_asset_id))];
  const rows = await Promise.all(ids.map(id => airtableFetch(env, env.AIRTABLE_MEDIA_TABLE_ID, id)));
  const checked = validateStoryFirstSelectedMedia(story, new Map(rows.map(row => [row.id,row])));
  if (!checked.ok) throw new HttpError(409, checked.problems.join("; "));
  return { story, ids };
}
/** Keep exact visual order, scene timings and narration in the editable Production draft. */
/*__STUDIO_WORKER_END:verifiedStoryFirstProduction__*/
export async function ensureStoryFirstProductionMedia(env, requestRecord, validated) {
  if (!validated) return requestRecord;
  const { story, ids } = validated;
  const marker = "[story-first-production.1] ";
  const notes = String(f(requestRecord, "Production_Notes") || "").split(/\r?\n/)
    .filter(line => !line.startsWith(marker)).join("\n");
  const sceneDirectives = { schema:"story-first-production.1", profile_id:story.profile_id,
    target_seconds:story.target_seconds, scenes:story.scenes.map(row => ({
      time:row.time, voiceover:row.voiceover, visual:row.visual, media:row.media,
      scene_label:row.scene_label || "",
      on_screen_text:row.on_screen_text || "",
      on_screen_text_instagram:row.on_screen_text_instagram || "",
      voiceover_instagram:row.voiceover_instagram || "",
      music_only_last_seconds:Number(row.music_only_last_seconds || 0),
      asset_id:row.assigned_asset_id, media_override:row.media_override===true
    }))};
  const script = story.scenes.map(row => String(row.voiceover || "").trim()).filter(Boolean).join(" ");
  // An explicitly approved storyboard must never silently lose a scene during
  // library eligibility, watermark or provenance checks. Preflight eligibility
  // before replaceAll can mutate the existing draft's asset manifest.
  const mediaRows = await Promise.all(ids.map(id => airtableFetch(env, env.AIRTABLE_MEDIA_TABLE_ID, id)));
  const blocked = new Map(mediaRows.map(row => [row.id,
    ideaLibraryRejectReason(row, { allowVideo: true, approvedStoryboard: true })]).filter(([, reason]) => Boolean(reason)));
  if (blocked.size) {
    const blockedScenes = story.scenes.flatMap((scene, index) =>
      blocked.has(scene.assigned_asset_id)
        ? ["scene " + (index + 1) + ": " + blocked.get(scene.assigned_asset_id)] : []);
    throw new HttpError(409, "Selected storyboard media requires review (" +
      blockedScenes.join("; ") + "); Production draft was not updated");
  }
  // Reconcile against Airtable itself, not the in-memory response. Retry a stale
  // draft once, but never report success for a partial or reordered storyboard.
  const matchesStoryboard = (record) => {
    const actual = item4AssetManifest(record).map(asset =>
      String(asset?.media_asset_record_id || "").trim());
    return actual.length === ids.length && actual.every((id, index) => id === ids[index]);
  };
  let current = requestRecord;
  let confirmed = null;
  // Idempotent reopen: never replaceAll wipe a draft that already matches.
  if (matchesStoryboard(current)) {
    confirmed = current;
  } else {
    for (let attempt = 0; attempt < 2; attempt++) {
      const attached = await applyLibraryAssetsToProductionRequest(env,current,ids,{
        replaceWaitAssets:true,allowManagePaused:true,replaceAll:true,allowVideo:true,requireAll:true,approvedStoryboard:true
      });
      if (attached?.skipped || !attached?.record) {
        throw new HttpError(409, "Storyboard media handoff rejected: " +
          String(attached?.reason || "asset eligibility check failed") +
          "; existing Production draft preserved");
      }
      current = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id);
      if (matchesStoryboard(current)) { confirmed = current; break; }
    }
  }
  if (!confirmed) {
    throw new HttpError(409, "Production draft did not persist all " + ids.length +
      " storyboard assets in scene order; do not render or publish");
  }
  // Commit creative directives only after the exact selected asset set is confirmed.
  // A rejected handoff must not leave the draft with new storyboard notes but
  // a stale or incomplete media manifest.
  const updated = await item4UpdateRequestState(env, confirmed.id, {
    Production_Notes: [notes,marker + JSON.stringify(sceneDirectives)].filter(Boolean).join("\n"),
    Script_Mode: "Force exact", Requested_Script: script,
    Video_Clip_Count_Mode: "Exact", Video_Clip_Count_Exact: story.scenes.length,
  });
  // Keep the Idea's matched-media links and media_asset_ids= notes aligned with the
  // confirmed storyboard order so Manage Idea / Assigned assets do not show zero
  // while Production already has the masters.
  const ideaId = firstLinkedRecordId(f(updated, "Idea_Candidate"))
    || firstLinkedRecordId(f(confirmed, "Idea_Candidate"));
  if (ideaId && env.AIRTABLE_IDEA_TABLE_ID) {
    try {
      const idea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, ideaId);
      const linked = (Array.isArray(f(idea, "Studio_Matched_Media_Assets"))
        ? f(idea, "Studio_Matched_Media_Assets") : [])
        .map((id) => String(id || "").trim()).filter(Boolean);
      const ideaNotes = String(f(idea, "Production_Config_Notes") || "");
      const noted = parseIdeaNotedMediaIds(ideaNotes);
      const sameLinks = linked.length === ids.length && linked.every((id, index) => id === ids[index]);
      const sameNotes = noted.length === ids.length && noted.every((id, index) => id === ids[index]);
      if (!sameLinks || !sameNotes) {
        await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, ideaId, {
          method: "PATCH",
          body: JSON.stringify({
            fields: {
              Studio_Matched_Media_Assets: ids,
              Production_Config_Notes: mergeIdeaProductionNotes(ideaNotes, undefined, ids),
            },
            typecast: true,
          }),
        });
      }
    } catch (error) {
      console.warn("story-first idea matched-media sync deferred", error);
    }
  }
  return updated;
}

/*__STUDIO_WORKER_END:ensureStoryFirstProductionMedia__*/
// Dedicated authoring approval; the caller owns the exact Idea lock.
export async function approveStoryFirstAutomaticHandoff(request,env,url,authorization) {
  if(!storyFirstAutomaticHandoffEnabled(env)||!env.STUDIO_MEDIA)
    throw new HttpError(503,"Automatic storyboard handoff is not enabled");
  const ideaId=ideaRecordIdFromPath(url);
  if(request.method==="GET") {
    // Status is observation only, even if the original handoff was interrupted.
    const idea=await loadAuthorizedIdea(env,ideaId,authorization);
    if(f(idea,"Studio_Production_Source")!=="script_a_short")throw new HttpError(409,"Storyboard Idea required");
    const requests=await listSupabaseOpenProductionRequestIdsForIdea(env,idea.id);
    if(!Array.isArray(requests)||requests.length>1)throw new HttpError(409,"Existing Production Request identity needs reconciliation");
    const draft=requests.length?await loadAuthorizedProductionRequest(env,requests[0],authorization):null;
    const owners=draft?f(draft,"Idea_Candidate"):null;
    if(draft&&(!Array.isArray(owners)||owners.length!==1||owners[0]!==idea.id))
      throw new HttpError(409,"Existing Production Request owner mismatch");
    const job=await readyProductionRead(env.STUDIO_MEDIA,idea.id);
    const profileId=firstLinkedRecordId(f(idea,"Content_Profile"));
    if(job&&(job.idea_id!==idea.id||(job.profile_id&&job.profile_id!==profileId)||(job.production_request_id&&job.production_request_id!==draft?.id)))
      throw new HttpError(409,"Existing Production queue identity needs reconciliation");
    return respond(request,env,{ok:true,idea_id:idea.id,candidate_status:f(idea,"Candidate_Status"),
      production_request_id:draft?.id||null,request_number:draft?f(draft,"Production_Request_ID"):null,
      request_status:draft?f(draft,"Request_Status"):null,
      master_status:draft?f(draft,"Studio_Master_Asset_Status"):null,
      plan_status:draft?f(draft,"Studio_Output_Plan_Status"):null,
      variant_status:draft?f(draft,"Studio_Variant_Status"):null,
      approval_recorded:Boolean(draft&&hasStoryHandoffApproval(draft)),
      queue_status:job?.status||null,queue_stage:job?.stage||null,attempts:job?.attempts||0,
      admission_deferred:Boolean(job?.last_admission_denial),publishing:false});
  }
  let payload;try{payload=await request.json();}catch{throw new HttpError(400,"JSON required");}
  if(!payload||Object.keys(payload).length!==1||payload.approve_storyboard!==true)
    throw new HttpError(400,"Explicit saved storyboard approval required");
  const idea=await loadAuthorizedIdea(env,ideaId,authorization);
  try {
    const receipt=await queueApprovedStoryFirst({
      idea,
      verifyStory:row=>verifiedStoryFirstProduction(env,row),
      listRequests:id=>listSupabaseOpenProductionRequestsForIdea(env,id),
      loadRequest:id=>loadAuthorizedProductionRequest(env,id,authorization),
      createDraft:async(row,approved)=>{
        const defaults=productionRequestDefaultsFromIdea(row);
        const platforms=defaults.platforms.length?defaults.platforms:[...AUTONOMOUS_STANDARD_PLATFORMS];
        const input=await cleanProductionRequestPayload({...defaults,
          content_type:"Vertical Short Video",platforms,
          video_duration_seconds:approved.story.target_seconds,
          video_clip_count_mode:"Exact",video_clip_count_exact:approved.story.scenes.length,
        },env);
        return createDraftForIdea(env,row,authorization,input,{preferredProfileId:approved.story.profile_id});
      },
      verifyDraft:async(draft,approved)=>{
        await ensureStoryFirstProductionMedia(env,draft,approved);
        const saved=await loadAuthorizedProductionRequest(env,draft.id,authorization);
        if(String(f(saved,"Studio_Master_Asset_Status")||"")!=="Ready"||
           item4AssetManifest(saved).map(asset=>String(asset?.media_asset_record_id||"")).join(",")!==approved.ids.join(","))
          throw new Error("Saved storyboard media is not ready in exact selected order");
        return saved;
      },
      commitRequestApproval:async(draft,notes)=>{
        await item4UpdateRequestState(env,draft.id,{Production_Notes:notes});
        return loadAuthorizedProductionRequest(env,draft.id,authorization);
      },
      commitIdeaAcceptance:async(row,approved,acceptedDraft)=>{
        const arming=canonicalArmingReceipt(row,{source:"storyboard_acceptance",requestId:acceptedDraft?.id,ids:approved?.ids});
        await airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,row.id,{method:"PATCH",body:JSON.stringify({fields:{
          Candidate_Status:"Approved",Approved_At:f(row,"Approved_At")||new Date().toISOString(),
          ...(arming?{Studio_Idea_Arming_Receipt:arming}:{}),
        },typecast:true})});
        return loadAuthorizedIdea(env,row.id,authorization);
      },
      readJob:id=>readyProductionRead(env.STUDIO_MEDIA,id),
      enqueue:async(id,profileId,acceptedIdea)=>{const q=await readyProductionEnqueue(env.STUDIO_MEDIA,{ideaId:id,profileId,handoffClock:ideaHandoffClock(acceptedIdea)});if(q?.job)emitIdeaAdmissionEvent(env,"ready",acceptedIdea);return q.job;},
    });
    return respond(request,env,{ok:true,...receipt},receipt.queued?202:200);
  }catch(error){
    if(error instanceof HttpError)throw error;
    throw new HttpError(409,String(error?.message||"Storyboard handoff requires reconciliation"));
  }
}
/*__STUDIO_WORKER_END:approveStoryFirstAutomaticHandoff__*/
export async function getOrCreateProductionRequestForIdea(request, env, url, authorization, ctx = null) {
  const ideaRecordId = ideaRecordIdFromPath(url);
  const idea = await loadAuthorizedIdea(env, ideaRecordId, authorization);
  if (promotionCompleted(idea)) {
    throw new HttpError(409, "This idea has already been promoted; its production configuration is locked");
  }
  if (String(f(idea, "Candidate_Status") || "").trim() === "On Hold") {
    throw new HttpError(409, "Restore this idea before configuring production");
  }

  let preferredProfileId = null;
  try { preferredProfileId = requestedProfileId(url, await request.clone().json().catch(() => ({}))); } catch { preferredProfileId = requestedProfileId(url); }
  const approvedStory = String(f(idea, "Production_Config_Notes") || "").includes("[story-first.1]")
    ? await verifiedStoryFirstProduction(env, idea) : null;
  const existing = await existingDraftForIdea(env, ideaRecordId, authorization, idea);
  if (existing) {
    const validatedDraft = approvedStory ? await ensureStoryFirstProductionMedia(env, existing, approvedStory) : existing;
    const light = mapProductionRequestLight(validatedDraft);
    return respond(request, env, {
      ok: true,
      created: false,
      record: light,
      ...(approvedStory ? {
        storyboard_verified: true,
        storyboard_asset_ids: approvedStory.ids,
        storyboard_asset_count: approvedStory.ids.length,
      } : {}),
    });
  }

  const created = await createDraftForIdea(env, idea, authorization, null, { preferredProfileId });
  const validatedCreated = approvedStory ? await ensureStoryFirstProductionMedia(env, created, approvedStory) : created;
  const lightCreated = mapProductionRequestLight(validatedCreated);
  return respond(request, env, {
    ok: true,
    created: true,
    record: lightCreated,
    ...(approvedStory ? {
      storyboard_verified: true,
      storyboard_asset_ids: approvedStory.ids,
      storyboard_asset_count: approvedStory.ids.length,
    } : {}),
  }, 201);
}
/*__STUDIO_WORKER_END:getOrCreateProductionRequestForIdea__*/

export async function createProductionRequestFromBody(request, env, authorization, url, ctx = null, { automaticEzIntake = false, automaticEzAcceptId = null, dedicatedVibe = false, dedicatedFinishedMae = false } = {}) {
  let payload;
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }
  if(automaticEzAcceptId) {
    if(!payload||Object.keys(payload).length!==1||payload.accept_intake!==true)
      throw new HttpError(400,"Explicit saved EZ intake acceptance required");
    const draft=await loadAuthorizedProductionRequest(env,automaticEzAcceptId,authorization);
    const ideaId=firstLinkedRecordId(f(draft,"Idea_Candidate"));
    const idea=await loadAuthorizedIdea(env,ideaId,authorization);
    const platforms=canonicalProductionPlatforms(f(draft,"Target_Platforms"));
    const contentType=String(f(draft,"Master_Content_Type")||"").trim();
    if(!platforms.length||!contentType)throw new HttpError(409,"Saved EZ destination settings are incomplete");
    try {
      const receipt=await queueAcceptedAutomaticEz({idea,draft,
        listRequests:id=>listSupabaseOpenProductionRequestsForIdea(env,id),
        commitDraft:async(row,notes)=>{
          await item4UpdateRequestState(env,row.id,{Production_Notes:notes});
          return loadAuthorizedProductionRequest(env,row.id,authorization);
        },
        commitIdea:async(row,acceptedDraft,acceptedContext)=>{
          const arming=canonicalArmingReceipt(row,{source:"automatic_ez_acceptance",requestId:acceptedDraft?.id,ids:acceptedContext?.ids});
          await airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,row.id,{method:"PATCH",body:JSON.stringify({fields:{
            Candidate_Status:"Approved",Approved_At:f(row,"Approved_At")||new Date().toISOString(),
            Production_Target_Platforms:platforms,Production_Content_Type:contentType,
            ...(arming?{Studio_Idea_Arming_Receipt:arming}:{}),
          },typecast:true})});
          return loadAuthorizedIdea(env,row.id,authorization);
        },
        readJob:id=>readyProductionRead(env.STUDIO_MEDIA,id),
        enqueue:async(id,profileId,acceptedIdea)=>{const q=await readyProductionEnqueue(env.STUDIO_MEDIA,{ideaId:id,profileId,handoffClock:ideaHandoffClock(acceptedIdea)});if(q?.job)emitIdeaAdmissionEvent(env,"ready",acceptedIdea);return q.job;},
      });
      return respond(request,env,{ok:true,...receipt},202);
    }catch(error){if(error instanceof HttpError)throw error;throw new HttpError(409,String(error?.message||"Automatic EZ acceptance needs reconciliation"));}
  }
  const rawFinishedNotes = String(payload?.production_notes || "");
  if (dedicatedFinishedMae) {
    if (payload.finished_publish_mode !== "mae" || payload.finished_publish_confirmed !== true
        || /az-publish-mode\s*=|az-mae-authorized\s*=|az-mae-scheduled\s*=/i.test(rawFinishedNotes))
      throw new HttpError(400, "Invalid or conflicting MAE upload intent");
    payload.production_notes = rawFinishedNotes.trim() + "\n\naz-publish-mode=mae; az-mae-authorized=1";
  } else if (payload?.finished_publish_mode === "mae" || /az-mae-authorized\s*=|az-publish-mode\s*=\s*mae\b/i.test(rawFinishedNotes)) {
    throw new HttpError(403, "Use the authorized Finished Video MAE intake");
  }
  const ideaRecordId = String(payload?.idea_record_id || "").trim();
  if (!/^rec[A-Za-z0-9]+$/.test(ideaRecordId)) throw new HttpError(400, "idea_record_id is required");

  let idea = await loadAuthorizedIdea(env, ideaRecordId, authorization);
  if (dedicatedVibe && !verifiedVibeDraftInput(idea,payload))
    throw new HttpError(409,"Dedicated Vibe Cut owner or configuration changed");
  if (automaticEzIntake && !verifiedAutomaticEzDraftInput(idea,payload))
    throw new HttpError(409,"Automatic EZ intake owner or configuration changed");
  if (promotionCompleted(idea)) throw new HttpError(409, "This idea has already been promoted");
  const preferredProfileId = requestedProfileId(url, payload);
  if ((automaticEzIntake || dedicatedVibe) && preferredProfileId!==payload.content_profile_id)
    throw new HttpError(409,"Automatic EZ intake profile mismatch");
  if (dedicatedFinishedMae && (preferredProfileId !== firstLinkedRecordId(f(idea,"Content_Profile"))
      || payload.content_profile_id !== preferredProfileId))
    throw new HttpError(409,"Finished Video MAE intake profile mismatch");
  const approvedStory = String(f(idea, "Production_Config_Notes") || "").includes("[story-first.1]")
    ? await verifiedStoryFirstProduction(env, idea) : null;
  let existing;
  if (automaticEzIntake || dedicatedVibe || dedicatedFinishedMae) {
    let existingId;
    try {
      existingId=automaticEzExistingDraftId(await listSupabaseOpenProductionRequestsForIdea(env,ideaRecordId),idea);
    } catch(error) { throw new HttpError(409,error?.message||"Automatic EZ draft ownership unverified"); }
    existing=existingId ? await loadAuthorizedProductionRequest(env,existingId,authorization) : null;
    if (existingId && existing?.id!==existingId) throw new HttpError(409,"Automatic EZ draft could not be read");
  } else existing=await existingDraftForIdea(env, ideaRecordId, authorization, idea);
  if (existing) {
    if (dedicatedFinishedMae && finishedPublishMode(f(existing, "Production_Notes")) !== "mae")
      throw new HttpError(409, "Existing Finished Video request has a different publishing choice");
    if (dedicatedVibe && !verifiedVibeDraftReceipt(existing,idea,payload))
      throw new HttpError(409,"Existing Vibe Cut draft requires reconciliation before reuse");
    if (automaticEzIntake && !verifiedAutomaticEzDraftReceipt(existing,idea,payload))
      throw new HttpError(409,"Existing draft is not the verified automatic EZ intake; reconcile before retrying");
    const validatedExisting = approvedStory
      ? await ensureStoryFirstProductionMedia(env, existing, approvedStory) : existing;
    return respond(request, env, {
      ok: true,
      created: false,
      ...(automaticEzIntake ? { automatic_ez_draft_verified: true } : {}),
      ...(dedicatedVibe ? { dedicated_vibe_draft_verified: true } : {}),
      record: mapProductionRequestLight(validatedExisting),
      ...(approvedStory ? {
        storyboard_verified: true,
        storyboard_asset_ids: approvedStory.ids,
        storyboard_asset_count: approvedStory.ids.length,
      } : {}),
    });
  }

  // Stored IDs and client booleans are not a durable owner authorization record.
  const explicitVoice = false;
  const input = await cleanProductionRequestPayload(payload, env);
  if (!explicitVoice && String(input.voiceover_mode || "Yes").trim() === "Yes") {
    input.voice_id = "";
    input.voice_name = "";
  }
  input.voice_explicit = explicitVoice;
  // A Vibe Cut wizard may create the Idea before it can inspect the video.
  // Correct that same Idea once upload orientation is available; never create a
  // second Idea or Photo Set as a side effect of the first video upload.
  if (studioIsVibeCut(input.production_notes) && isVibeCutNotes(f(idea, "Idea_Summary"))) {
    const target = vibeCutIdeaFields({
      sourceAspect: isHorizontalVibeCutAspect(input.production_notes) ? "horizontal" : "vertical",
      targetSeconds: parseVibeCutDirective(input.production_notes)?.target_seconds || input.video_duration_seconds || 15,
    });
    // The Vibe Idea create route already writes these canonical fields. Do
    // not spend a second Airtable write on every upload when they match;
    // under base-wide 429 pressure that extra PATCH can stall the video before
    // its first multipart segment. Still repair older/photo-classified Ideas.
    const needsCorrection = Object.entries(target).some(([field, expected]) => {
      const current = f(idea, field);
      if (expected == null) return current != null && current !== "";
      if (Array.isArray(expected) && expected.length === 0) {
        return Array.isArray(current) ? current.length > 0 : Boolean(current);
      }
      return JSON.stringify(current) !== JSON.stringify(expected);
    });
    if (needsCorrection) {
      idea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id, {
        method: "PATCH",
        body: JSON.stringify({ fields: target, typecast: true }),
      });
    }
  }
  const created = await createDraftForIdea(env, idea, authorization, input, { preferredProfileId, finishedMaeAuthorized: dedicatedFinishedMae });
  if (dedicatedFinishedMae) {
    const saved = await loadAuthorizedProductionRequest(env, created.id, authorization);
    if (saved?.id !== created.id || finishedPublishMode(f(saved, "Production_Notes")) !== "mae"
        || firstLinkedRecordId(f(saved, "Idea_Candidate")) !== ideaRecordId)
      throw new HttpError(409, "Saved MAE intent is not verified; reconcile before uploading");
    return respond(request, env, { ok:true, created:true, record:mapProductionRequestLight(saved) }, 201);
  }
  if (dedicatedVibe) {
    const saved=await loadAuthorizedProductionRequest(env,created.id,authorization);
    if (!verifiedVibeDraftReceipt(saved,idea,payload))throw new HttpError(409,"Vibe Cut draft receipt is unverified; reconcile before retrying");
    return respond(request,env,{ok:true,created:true,dedicated_vibe_draft_verified:true,record:mapProductionRequestLight(saved)},201);
  }
  if (automaticEzIntake) {
    const saved=await loadAuthorizedProductionRequest(env,created.id,authorization);
    if (!verifiedAutomaticEzDraftReceipt(saved,idea,payload))
      throw new HttpError(409,"Automatic EZ draft receipt is unverified; reconcile the saved Idea before retrying");
    return respond(request,env,{ok:true,created:true,automatic_ez_draft_verified:true,
      record:mapProductionRequestLight(saved)},201);
  }
  const validatedCreated = approvedStory ? await ensureStoryFirstProductionMedia(env, created, approvedStory) : created;
  return respond(request, env, {
    ok: true,
    created: true,
    record: mapProductionRequestLight(validatedCreated),
    ...(approvedStory ? {
      storyboard_verified: true,
      storyboard_asset_ids: approvedStory.ids,
      storyboard_asset_count: approvedStory.ids.length,
    } : {}),
  }, 201);
}

/*__STUDIO_WORKER_END:createProductionRequestFromBody__*/

export function mapProductionRequestLight(record, ideaTitle = null) {
  // Critical-path mapper for opening/listing Production Requests.
  // Do NOT call mapProductionRequest here: that parses multi-MB asset, plan,
  // variant and publish JSON fields before discarding them, which can exhaust
  // the Worker on large photo ideas such as Wabash Mural Spring.
  const links = (name) => Array.isArray(f(record, name)) ? f(record, name) : [];
  return {
    id: record.id,
    production_request_id: f(record, "Production_Request_ID"),
    test_run_id: f(record, "Test_Run_ID") || null,
    idea_candidate_links: links("Idea_Candidate"),
    idea_record_id: links("Idea_Candidate")[0] || null,
    idea_title: ideaTitle || String(f(record, "Idea_Title") || "").trim() || null,
    organization_links: links("Organization"),
    brand_links: links("Brand"),
    created_by_links: links("Created_By"),
    status: f(record, "Request_Status"),
    content_type: f(record, "Master_Content_Type"),
    platforms: f(record, "Target_Platforms") || [],
    voiceover_mode: f(record, "Voiceover_Mode"),
    voice_id: f(record, "Voice_ID") || null,
    voice_name: f(record, "Voice_Name") || null,
    background_music_mode: f(record, "Background_Music_Mode"),
    thumbnail_mode: f(record, "Thumbnail_Mode"),
    video_duration_seconds: f(record, "Video_Duration_Seconds"),
    voiceover_duration_seconds: f(record, "Voiceover_Duration_Seconds"),
    music_start_seconds: f(record, "Music_Start_Seconds"),
    video_clip_count_mode: f(record, "Video_Clip_Count_Mode"),
    video_clip_count_exact: f(record, "Video_Clip_Count_Exact"),
    video_clip_count_min: f(record, "Video_Clip_Count_Min"),
    video_clip_count_max: f(record, "Video_Clip_Count_Max"),
    carousel_slide_count_mode: f(record, "Carousel_Slide_Count_Mode"),
    carousel_slide_count_exact: f(record, "Carousel_Slide_Count_Exact"),
    carousel_slide_count_min: f(record, "Carousel_Slide_Count_Min"),
    carousel_slide_count_max: f(record, "Carousel_Slide_Count_Max"),
    carousel_image_mode: f(record, "Carousel_Image_Mode"),
    voiceover_tail_seconds: f(record, "Voiceover_Tail_Seconds"),
    selected_music_asset_links: links("Selected_Music_Asset"),
    title_mode: f(record, "Title_Mode"),
    requested_title: f(record, "Requested_Title"),
    caption_mode: f(record, "Caption_Mode"),
    requested_caption: f(record, "Requested_Caption"),
    script_mode: f(record, "Script_Mode"),
    requested_script: f(record, "Requested_Script"),
    primary_location: String(f(record, "Primary_Location") || "").trim() || null,
    production_notes: stripFactoryRevisionNote(f(record, "Production_Notes")),
    revision_open: productionRequestRevisionOpen(record),
    created_at: f(record, "Created_At"),
    updated_at: f(record, "Updated_At"),
    submitted_at: f(record, "Submitted_At"),
    promoted_content_item_links: links("Promoted_Content_Item"),
    active: Boolean(f(record, "Active")),
    studio_master_asset_count: Number(f(record, "Studio_Master_Asset_Count") || 0),
    studio_master_asset_status: f(record, "Studio_Master_Asset_Status") || "None",
    // Ordered Media Asset record IDs only — keeps light payloads small while
    // letting Script a Short verify scene order without parsing multi-MB JSON.
    studio_master_media_asset_ids: item4AssetManifest(record)
      .map((asset) => String(asset?.media_asset_record_id || "").trim())
      .filter((id) => /^rec[A-Za-z0-9]+$/.test(id)),
    studio_output_plan_status: f(record, "Studio_Output_Plan_Status") || "Needs Plan",
    studio_variant_status: f(record, "Studio_Variant_Status") || "None",
    studio_variant_updated_at: f(record, "Studio_Variant_Updated_At") || null,
    studio_variant_error: f(record, "Studio_Variant_Error") || null,
    studio_item4_state: f(record, "Studio_Item4_State") || "Draft",
    studio_publish_batch_id: f(record, "Studio_Publish_Batch_ID") || null,
    studio_publish_requested_at: f(record, "Studio_Publish_Requested_At") || null,
  };
}
/*__STUDIO_WORKER_END:mapProductionRequestLight__*/

export function mapProductionRequestSummary(record, ideaTitle = null) {
  const mapped = mapProductionRequestLight(record, ideaTitle);
  return {
    id: mapped.id,
    production_request_id: mapped.production_request_id,
    idea_candidate_links: mapped.idea_candidate_links,
    idea_record_id: mapped.idea_record_id,
    idea_title: mapped.idea_title,
    requested_title: mapped.requested_title,
    organization_links: mapped.organization_links,
    brand_links: mapped.brand_links,
    created_by_links: mapped.created_by_links,
    status: mapped.status,
    content_type: mapped.content_type,
    platforms: mapped.platforms,
    voiceover_mode: mapped.voiceover_mode,
    voice_id: mapped.voice_id,
    voice_name: mapped.voice_name,
    background_music_mode: mapped.background_music_mode,
    thumbnail_mode: mapped.thumbnail_mode,
    video_duration_seconds: mapped.video_duration_seconds,
    voiceover_duration_seconds: mapped.voiceover_duration_seconds,
    music_start_seconds: mapped.music_start_seconds,
    video_clip_count_mode: mapped.video_clip_count_mode,
    video_clip_count_exact: mapped.video_clip_count_exact,
    video_clip_count_min: mapped.video_clip_count_min,
    video_clip_count_max: mapped.video_clip_count_max,
    carousel_slide_count_mode: mapped.carousel_slide_count_mode,
    carousel_slide_count_exact: mapped.carousel_slide_count_exact,
    carousel_slide_count_min: mapped.carousel_slide_count_min,
    carousel_slide_count_max: mapped.carousel_slide_count_max,
    carousel_image_mode: mapped.carousel_image_mode,
    voiceover_tail_seconds: mapped.voiceover_tail_seconds,
    selected_music_asset_links: mapped.selected_music_asset_links,
    title_mode: mapped.title_mode,
    requested_title: mapped.requested_title,
    caption_mode: mapped.caption_mode,
    requested_caption: mapped.requested_caption,
    script_mode: mapped.script_mode,
    requested_script: mapped.requested_script,
    primary_location: mapped.primary_location,
    production_notes: mapped.production_notes,
    revision_open: mapped.revision_open,
    created_at: mapped.created_at,
    updated_at: mapped.updated_at,
    submitted_at: mapped.submitted_at,
    promoted_content_item_links: mapped.promoted_content_item_links,
    active: mapped.active,
    studio_master_asset_count: mapped.studio_master_asset_count,
    studio_master_asset_status: mapped.studio_master_asset_status,
    studio_output_plan_status: mapped.studio_output_plan_status,
    studio_variant_status: mapped.studio_variant_status,
    studio_variant_updated_at: mapped.studio_variant_updated_at,
    studio_variant_error: mapped.studio_variant_error,
    studio_item4_state: mapped.studio_item4_state,
  };
}
/*__STUDIO_WORKER_END:mapProductionRequestSummary__*/

export function productionRequestPhotoWaitHidden(record, ideaWait) {
  if (String(ideaWait || "").trim() !== "Waiting") return false;
  const notes = String(f(record, "Production_Notes") || "");
  if (productionPhotoWaitAutoOff(notes)) return false;
  const assetCount = Number(f(record, "Studio_Master_Asset_Count") || 0);
  if (assetCount > 0 && timedScriptFromNotes(notes)?.segments?.some(
    segment => String(segment?.voiceover_text || "").trim()
  )) return false;
  return true;
}
/*__STUDIO_WORKER_END:productionRequestPhotoWaitHidden__*/

export async function listProductionRequests(request, env, url, authorization) {
  const limit = clampLimit(url, 100, 100);
  const profile = await resolveWorkingContentProfile(env, authorization, requestedProfileId(url));
  const orgId = String(authorization?.organization?.record_id || "none");
  if (!productionModeRoutingEnabled(env)) {
    throw new HttpError(503, "Manual Production authority unavailable; no unverified requests may be opened.");
  }
  if (productionModeRoutingEnabled(env)) {
    // Ordinary editor list only. Do not use the broad cached list or
    // post-limit mode filtering. A fresh canonical FK read keeps a stale
    // manual card from surviving an authorized mode change.
    const brands = arrayOrEmpty(f(profile, "Brand"))
      .filter(id => membershipAllowsBrand(authorization, [id]));
    const manual = await listSupabaseManualProductionRequests(env, {
      profileId: profile.id, organizationId: orgId, brandIds: brands, limit,
    });
    return respond(request, env, {
      ok: true, production_mode_scope: "manual",
      records: manual.map(({record,ideaTitle}) => ({
        ...mapProductionRequestSummary(record, ideaTitle),
        production_mode: "manual", production_source: "idea",
      })),
      photo_watch_waiting_count: 0,
    });
  }
  const payload = await studioReadCoalesce(`production-requests:${orgId}:${profile.id}:${limit}`, 25000, async () => {
  const records = await listOpenProductionRequests(env, { limit });
  const profileBrandIds = new Set(arrayOrEmpty(f(profile, "Brand")));
  const filtered = records.filter(record => {
    const orgLinks = Array.isArray(f(record, "Organization")) ? f(record, "Organization") : [];
    const brandLinks = Array.isArray(f(record, "Brand")) ? f(record, "Brand") : [];
    const status = String(f(record, "Request_Status") || "").trim();
    const title = String(f(record, "Requested_Title") || "").trim();
    const ideaLinks = Array.isArray(f(record, "Idea_Candidate")) ? f(record, "Idea_Candidate") : [];
    const promotedLinks = Array.isArray(f(record, "Promoted_Content_Item")) ? f(record, "Promoted_Content_Item") : [];
    const contentLinks = Array.isArray(f(record, "Content Items")) ? f(record, "Content Items") : [];
    const detachedBlankDraft =
      status === "Draft" &&
      !title &&
      ideaLinks.length === 0 &&
      promotedLinks.length === 0 &&
      contentLinks.length === 0;
    return !detachedBlankDraft &&
      orgLinks.includes(authorization?.organization?.record_id) &&
      membershipAllowsBrand(authorization, brandLinks) &&
      (!profileBrandIds.size || brandLinks.some((id) => profileBrandIds.has(id)));
  });
  const ideaIds = filtered.map(ideaRecordIdFromProductionRequest);
  // Idea metadata is only supplementary to the Production list. If it fails,
  // leave valid requests visible, particularly promoted requests under revision.
  const { titles: ideaTitles, photoWait: photoWaitStates } = await loadIdeaListMetaByRecordId(env, ideaIds)
    .catch((error) => {
      console.warn("Production idea metadata unavailable; showing saved requests", error);
      return { titles: new Map(), photoWait: new Map() };
    });
  const visible = filtered.filter((record) => {
    if (productionRequestRevisionOpen(record)) return true;
    const ideaId = ideaRecordIdFromProductionRequest(record);
    return !ideaId || !productionRequestPhotoWaitHidden(record, photoWaitStates.get(ideaId));
  });
  return {
    records: visible.map((record) => mapProductionRequestSummary(
      record,
      ideaTitles.get(ideaRecordIdFromProductionRequest(record)) || null
    )),
    photo_watch_waiting_count: filtered.length - visible.length,
  };
  });
  return respond(request, env, { ok: true, ...payload });
}
/*__STUDIO_WORKER_END:listProductionRequests__*/

export async function getProductionRequest(request, env, url, authorization, ctx = null) {
  void ctx;
  const recordId = productionRequestRecordIdFromPath(url);
  const record = await loadAuthorizedProductionRequest(env, recordId, authorization);
  // Factory polls this small, tenant-authorized projection instead of a heavy
  // Production Request document. Supabase is the only progress authority.
  if (String(url.searchParams.get("fields") || "").trim().toLowerCase() === "producer-progress") {
    const receipt=await readFactoryRevisionProgressReceipt(env,record.id,String(url.searchParams.get("revision_id")||""),authorization?.user?.email||authorization?.email);
    const notes = String(f(record, "Production_Notes") || "");
    const marker = [...notes.matchAll(/\[factory-producer-revision id=(fpr-[a-f0-9]+) state=(pending|completed|needs_attention)\]/g)].at(-1);
    const job = parseStudioProductionJob(record);
    const started = Number(url.searchParams.get("started_at") || 0);
    const disposition = job?.factory_unconfirmed_disposition;
    // This is an owner-directed retirement of a local historical submission,
    // not a revision receipt. Never apply it to a different click or to a
    // request for which real revision evidence now exists.
    const retired = !receipt && !marker && disposition?.status === "retired_unconfirmed"
      && Number.isSafeInteger(started) && Math.floor(started/1000) === disposition.started_epoch_second
      && job?.job_id === disposition.existing_job_id && job?.step === "done"
      ? {status:"retired_unconfirmed",started_epoch_second:disposition.started_epoch_second} : null;
    const safeJob = job && /^fpr-[a-f0-9]+$/.test(String(job.job_id || ""))
      ? {
          id: job.job_id,
          step: String(job.step || "").slice(0, 60),
          detail: String(job.detail || "").slice(0, 220),
          error: String(job.error || "").slice(0, 220),
          quality_passed: job.producer_quality?.passed === true ? true
            : job.producer_quality?.passed === false ? false : null,
          quality_errors: (Array.isArray(job.producer_quality?.errors)
            ? job.producer_quality.errors : []).slice(0, 3).map(value => String(value).slice(0, 180)),
        } : null;
    return respond(request, env, {
      ok: true,
      record: {
        id: record.id,
        status: String(f(record, "Request_Status") || ""),
        updated_at: f(record, "Updated_At") || null,
        revision: marker ? {id: marker[1], state: marker[2]} : null,
        receipt,
        historical_disposition: retired,
        job: safeJob,
      },
    });
  }
  const ideaId = ideaRecordIdFromProductionRequest(record);
  const ideaTitles = await loadIdeaTitlesByRecordId(env, [ideaId]);
  const light = String(url.searchParams.get("fields") || "").trim().toLowerCase() === "light";
  return respond(request, env, {
    ok: true,
    record: light
      ? mapProductionRequestLight(record, ideaTitles.get(ideaId) || null)
      : mapProductionRequest(record, ideaTitles.get(ideaId) || null),
  });
}
/*__STUDIO_WORKER_END:getProductionRequest__*/

export async function updateProductionRequest(request, env, url, authorization) {
  let payload;
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }

  const recordId = productionRequestRecordIdFromPath(url);
  const existing = await loadAuthorizedProductionRequest(env, recordId, authorization);
  const status = String(f(existing, "Request_Status") || "").trim();
  const revisionOpen = productionRequestRevisionOpen(existing);
  if (!productionRequestEditable(existing)) {
    throw new HttpError(409, `Production Request is ${status || "locked"} and cannot be edited`);
  }

  const input = await cleanProductionRequestPayload({ ...mapProductionRequest(existing), ...payload }, env);
  const latestProductionNotes = stripFactoryRevisionNote(f(existing, "Production_Notes"));
  input.production_notes = preserveProducerThreadOnEdit(
    latestProductionNotes,
    mergeProductionRequestNotes(latestProductionNotes, input.production_notes)
  );
  const previousMae = finishedPublishMode(latestProductionNotes) === "mae";
  const nextMae = finishedPublishMode(input.production_notes);
  const machineMae = /az-mae-authorized\s*=|az-publish-mode\s*=\s*mae\b|az-mae-scheduled\s*=/i;
  if ((!previousMae && machineMae.test(input.production_notes || ""))
      || (previousMae && !["mae","legacy"].includes(nextMae))
      || (previousMae && nextMae === "legacy" && machineMae.test(input.production_notes || "")))
    throw new HttpError(409, "Finished Video MAE publishing intent is immutable after intake");
  if (previousMae) {
    // Edits may omit internal notes but may not choose a different route or
    // mint a completion receipt. Preserve the authoritative original receipt.
    const oldReceipt = String(latestProductionNotes).match(/az-mae-scheduled=[^;\s]+/i)?.[0];
    const incomingReceipt = String(input.production_notes).match(/az-mae-scheduled=[^;\s]+/i)?.[0];
    if (incomingReceipt && incomingReceipt !== oldReceipt)
      throw new HttpError(409, "Finished Video MAE scheduling receipt cannot be edited");
    const clean = String(input.production_notes || "").replace(/az-publish-mode=mae\b|az-mae-authorized=1\b|az-mae-scheduled=[^;\s]+/gi,"").trim();
    input.production_notes = [clean,"az-publish-mode=mae; az-mae-authorized=1",oldReceipt].filter(Boolean).join("\n");
  }
  if (studioIsVibeCut(input.production_notes)) {
    input.production_notes = sanitizeVibeCutSourceNotes(input.production_notes);
    // Asynchronous upload/compression and stale open tabs cannot reclassify a
    // hand-corrected city. An intentional location edit has an explicit flag.
    if (String(f(existing, "Primary_Location") || "").trim() && payload?.location_change_confirmed !== true) {
      input.primary_location = String(f(existing, "Primary_Location")).trim();
    }
  }
  if (revisionOpen) input.production_notes = withFactoryRevisionOpen(input.production_notes);
  const now = new Date().toISOString();
  const editableStatus = revisionOpen ? "Draft" : status;
  const fields = productionRequestFields(input, now, { status: editableStatus });
  const slideCaptions = item4NormalizeSlideCaptions(payload?.slide_captions);
  if (slideCaptions.length) {
    const nextAssets = item4ApplySlideCaptions(
      item4ParseJson(f(existing, "Studio_Master_Assets_JSON"), []),
      slideCaptions
    );
    fields.Studio_Master_Assets_JSON = JSON.stringify(nextAssets);
    if (item4RequestedCaptionIsSlideDump(input.requested_caption, nextAssets)) {
      fields.Caption_Mode = "AI decides";
      fields.Requested_Caption = null;
    }
  }

  const updated = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, recordId, {
    method: "PATCH",
    body: JSON.stringify({
      fields,
      typecast: true,
    }),
  });

  // Keep the Content Item location in sync when this request already has a parent.
  const contentId = studioFirstLinkedId(f(updated, "Promoted_Content_Item"));
  const location = String(f(updated, "Primary_Location") || "").trim();
  if (contentId && Object.prototype.hasOwnProperty.call(fields, "Primary_Location")) {
    await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentId, {
      method: "PATCH",
      body: JSON.stringify({
        fields: { Primary_Location: location || null },
        typecast: true,
      }),
    }).catch((error) => console.warn("primary location content sync failed", contentId, error));
  }

  const light = payload?.light === true
    || String(url.searchParams.get("fields") || "").trim().toLowerCase() === "light";

  return respond(request, env, {
    ok: true,
    updated: true,
    record: light ? mapProductionRequestLight(updated) : mapProductionRequest(updated),
  });
}


/*__STUDIO_WORKER_END:updateProductionRequest__*/

export function productionRequestBridgeRecordIdFromPath(url) {
  const match = url.pathname.match(/\/api\/production-requests\/(rec[A-Za-z0-9]+)\/bridge-preflight$/);
  if (!match) throw new HttpError(400, "Invalid Production Request bridge-preflight route");
  return match[1];
}
/*__STUDIO_WORKER_END:productionRequestBridgeRecordIdFromPath__*/

export function item4DerivedIdeaSummary(ideaRecord, requestRecord) {
  const title = String(f(ideaRecord, "Candidate_Title") || "").trim() || "Untitled production request";
  const contentType = String(f(requestRecord, "Master_Content_Type") || "content").trim() || "content";
  const platforms = arrayOrEmpty(f(requestRecord, "Target_Platforms")).map(value => String(value || "").trim()).filter(Boolean);
  const notes = String(f(requestRecord, "Production_Notes") || "").trim();

  const platformText = platforms.length ? ` for ${platforms.join(", ")}` : "";
  const base = `Studio production request for "${title}": create a ${contentType}${platformText} using the approved uploaded master media, saved platform output plan, and production directives.`;
  const withNotes = notes ? `${base} Production direction: ${notes}` : base;
  return withNotes.slice(0, 5000);
}
/*__STUDIO_WORKER_END:item4DerivedIdeaSummary__*/

export async function ensureProductionRequestIdeaSummary(env, ideaRecord, requestRecord) {
  const existing = String(f(ideaRecord, "Idea_Summary") || "").trim();
  if (existing) {
    return { record: ideaRecord, derived: false, summary: existing };
  }

  const summary = item4DerivedIdeaSummary(ideaRecord, requestRecord);
  if (!summary) {
    throw new HttpError(409, "The linked Idea Candidate requires a summary before I3/I4 promotion");
  }

  const updated = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, ideaRecord.id, {
    method: "PATCH",
    body: JSON.stringify({
      fields: { Idea_Summary: summary },
      typecast: false,
    }),
  });

  return { record: updated, derived: true, summary };
}
/*__STUDIO_WORKER_END:ensureProductionRequestIdeaSummary__*/

export function item4BridgePlanKey(platform, outputType) {
  return `${String(platform || "").trim()}::${String(outputType || "").trim()}`;
}
/*__STUDIO_WORKER_END:item4BridgePlanKey__*/

export async function item4SourceToProductionBridgePreflight(env, requestRecord, ideaRecord = null, {pendingVariantAdmission=false} = {}) {
  const variantsAlreadyReady = autonomousPlanVariantsReady(requestRecord);
  // Ready 37-still drafts already have crops. Relink + queue scans here
  // exhaust the Worker and 500 Approve.
  if (!pendingVariantAdmission) {
    if (!variantsAlreadyReady) {
      try {
        requestRecord = await item4RelinkVariantQueueOutputs(env, requestRecord);
      } catch (error) {
        console.warn("Item 4 destination relink deferred before bridge preflight", error);
      }
    }
  }

  const issues = [];
  const warnings = [];
  const checks = [];

  const addCheck = (name, ok, detail = null) => {
    checks.push({ name, ok: Boolean(ok), detail: detail || null });
    if (!ok && detail) issues.push(detail);
  };

  const masterStatus = String(f(requestRecord, "Studio_Master_Asset_Status") || "").trim();
  const planStatus = String(f(requestRecord, "Studio_Output_Plan_Status") || "").trim();
  const variantStatus = String(f(requestRecord, "Studio_Variant_Status") || "").trim();

  const masterAssets = item4ParseJson(f(requestRecord, "Studio_Master_Assets_JSON"), []);
  const plan = item4ParseJson(f(requestRecord, "Studio_Output_Plan_JSON"), null);
  const variantManifest = item4ParseJson(f(requestRecord, "Studio_Variant_Manifest_JSON"), null);

  const finishedPassthrough = studioIsFinishedPassthrough(requestRecord);
  const finishedPublicMasters = finishedPassthrough && Array.isArray(masterAssets) && masterAssets.length > 0
    && masterAssets.every((asset) => String(asset?.url || "").startsWith("https://media.chicagoshining.com/"));
  addCheck(
    "master_media_ready",
    masterStatus === "Ready" || finishedPublicMasters,
    "Master media must be Ready before source-to-production handoff."
  );
  addCheck("output_plan_ready", planStatus === "Ready", "Platform output plan must be Ready before source-to-production handoff.");
  if (!pendingVariantAdmission) addCheck(
    "platform_variants_ready",
    finishedPassthrough ? studioFinishedVariantsSkipped(requestRecord) : variantStatus === "Ready",
    finishedPassthrough ? null : "Platform-ready variants must be Ready before source-to-production handoff."
  );

  addCheck(
    "master_manifest_present",
    Array.isArray(masterAssets) && masterAssets.length > 0,
    "The authoritative master-media manifest is missing or empty."
  );

  const proposalNotes = String(f(requestRecord, "Production_Notes") || "");
  if (/scripted-short=proposal/i.test(proposalNotes)) {
    const proposalTimeline = timedScriptFromNotes(proposalNotes);
    const producerPlan = scriptedShortProducerPlanFromNotes(proposalNotes);
    addCheck(
      "scripted_short_timeline_present",
      Boolean(proposalTimeline?.segments?.length),
      "The scripted short timeline is missing. Save the scenes before Approve."
    );
    if (proposalTimeline?.segments?.length) {
      const unassigned = scriptedShortUnassignedMessage(proposalTimeline);
      addCheck("scripted_short_scenes_assigned", !unassigned, unassigned || null);
      const constraintCheck = validateScriptedShortProductionConstraints({
        plan: producerPlan,
        timeline: proposalTimeline,
        assets: masterAssets,
        profileId: String(arrayOrEmpty(f(ideaRecord, "Content_Profile"))[0] || producerPlan?.profile_id || ""),
      });
      const remediation = constraintCheck.errors?.[0]?.remediation
        || "Return to Script a short and propose again so Studio can rebuild the Producer Plan.";
      addCheck("scripted_short_producer_constraints", constraintCheck.ok, constraintCheck.ok ? null : `Quality Agent blocked production: ${remediation}`);
    }
  }

  if (Array.isArray(masterAssets) && masterAssets.length) {
    const incompleteMasters = masterAssets.filter(asset =>
      !String(asset?.google_drive_file_id || "").trim() ||
      !/^rec[A-Za-z0-9]+$/.test(String(asset?.media_asset_record_id || "").trim())
    );
    const publicReady = finishedPassthrough && masterAssets.every((asset) =>
      String(asset?.url || "").startsWith("https://media.chicagoshining.com/")
    );
    addCheck(
      "master_drive_authority_complete",
      incompleteMasters.length === 0 || publicReady,
      incompleteMasters.length && !publicReady ? `${incompleteMasters.length} master asset(s) are missing Google Drive or Media Asset authority.` : null
    );
  }

  const rawPlanItems = Array.isArray(plan?.items) ? plan.items : [];
  const planItems = rawPlanItems.filter((item) =>
    PR_PLATFORMS.has(String(item?.platform || "").trim())
  );
  const activePlan = plan ? { ...plan, items: planItems } : plan;
  const retiredPlanResidue = rawPlanItems.length !== planItems.length;
  addCheck("output_plan_items_present", planItems.length > 0, "The saved platform output plan has no items.");

  const outputRows = (await outputRowsForProductionRequest(env, requestRecord.id))
    .filter(row => Boolean(f(row, "Enabled")))
    .filter(row => PR_PLATFORMS.has(String(f(row, "Platform") || "").trim()));

  addCheck("enabled_outputs_present", outputRows.length > 0, "Choose at least one enabled Production Request Output.");

  const routeRows = [];
  for (const outputRow of outputRows) {
    const platform = String(f(outputRow, "Platform") || "").trim();
    const outputType = String(f(outputRow, "Output_Type") || "").trim();
    const route = studioOutputRouteSpec(outputRow);
    const planItem = planItems.find(item => item4BridgePlanKey(item?.platform, item?.output_type) === item4BridgePlanKey(platform, outputType)) || null;

    if (!route) {
      issues.push(`${platform} / ${outputType} does not have a proven production route.`);
    }
    if (!planItem) {
      issues.push(`${platform} / ${outputType} is enabled but missing from the saved output plan.`);
    }

    routeRows.push({
      record_id: outputRow.id,
      production_request_output_id: f(outputRow, "Production_Request_Output_ID"),
      platform,
      output_type: outputType,
      aspect_ratio: planItem?.aspect_ratio || null,
      pipeline_family: route?.pipeline_family || null,
      content_type: route?.content_type || null,
      proven_mapping: route?.proven_mapping || null,
      ready: Boolean(route && planItem),
    });
  }

  addCheck(
    "all_output_routes_proven",
    routeRows.length > 0 && routeRows.every(row => row.ready),
    routeRows.some(row => !row.ready) ? "One or more enabled outputs are not fully mapped from the Studio plan into a proven production route." : null
  );

  const variantAssets = Array.isArray(variantManifest?.assets) ? variantManifest.assets : [];
  const targetCount = Number(variantManifest?.plan_target_count || variantManifest?.target_count || 0);
  const readyCount = Number(variantManifest?.plan_ready_count || variantManifest?.ready_count || 0);
  const manifestForActivePlan = retiredPlanResidue && variantManifest
    ? { ...variantManifest, plan_target_count: 0, plan_ready_count: 0 }
    : variantManifest;
  const manifestComplete = finishedPassthrough || item4VariantManifestPlanComplete(manifestForActivePlan, activePlan, masterAssets);

  if (!pendingVariantAdmission) addCheck(
    "variant_manifest_complete",
    manifestComplete,
    finishedPassthrough ? null : "The platform-ready variant manifest is not complete."
  );

  if (!finishedPassthrough && !pendingVariantAdmission) {
  for (const routeRow of routeRows.filter(row => row.ready && row.aspect_ratio)) {
    const missing = variantAssets.filter(asset => {
      const variant = asset?.variants?.[routeRow.aspect_ratio];
      return !variant ||
        !String(variant?.google_drive_file_id || "").trim() ||
        !/^rec[A-Za-z0-9]+$/.test(String(variant?.media_asset_record_id || "").trim());
    });
    if (missing.length) {
      issues.push(`${routeRow.platform} / ${routeRow.output_type} is missing ${routeRow.aspect_ratio} authoritative variant coverage for ${missing.length} source asset(s).`);
    }
  }
  }

  const notes = [];
  if (!finishedPassthrough && !pendingVariantAdmission) {
  for (const routeRow of routeRows.filter(row => row.ready && row.aspect_ratio)) {
    const unavailable = variantAssets.filter(asset => {
      const variant = asset?.variants?.[routeRow.aspect_ratio];
      return !String(variant?.preview_url || "").trim();
    });
    if (unavailable.length) {
      notes.push("A preview image is still catching up. The platform crops are already saved.");
    }
  }

  if (!variantsAlreadyReady && !pendingVariantAdmission) {
  const queueRows = await item4VariantQueueRows(env, requestRecord.id);
  const variantQueueRows = queueRows.filter(row =>
    String(f(row, "Asset_Kind") || "").trim() === "Platform Variant" &&
    String(f(row, "Transfer_Status") || "").trim() === "Ready"
  );

  for (const routeRow of routeRows.filter(row => row.ready && row.aspect_ratio)) {
    const videoPassthrough = variantAssets.length > 0 && variantAssets.every((asset) => {
      const variant = asset?.variants?.[routeRow.aspect_ratio];
      return String(variant?.recipe_version || "") === "video-passthrough"
        && String(variant?.google_drive_file_id || "").trim()
        && /^rec[A-Za-z0-9]+$/.test(String(variant?.media_asset_record_id || "").trim());
    });
    if (videoPassthrough) continue;
    const expectedId = routeRow.record_id;
    const matching = variantQueueRows.filter(row => String(f(row, "Aspect_Ratio") || "").trim() === routeRow.aspect_ratio);
    const missingLinks = matching.filter(row => !arrayOrEmpty(f(row, "Target_Production_Request_Outputs")).includes(expectedId));
    if (!matching.length || missingLinks.length) {
      issues.push(`${routeRow.platform} / ${routeRow.output_type} is not fully linked from the ${routeRow.aspect_ratio} source variants to its Production Request Output.`);
    }
  }
  }
  } else if (finishedPassthrough) {
    notes.push("Finished file passthrough. Crops, Remotion, and lettering are skipped.");
  }

  const ideaLinks = arrayOrEmpty(f(requestRecord, "Idea_Candidate"));
  addCheck(
    "single_idea_source",
    ideaLinks.length === 1,
    "Production Request must be linked to exactly one Idea Candidate before promotion."
  );

  let resolvedIdea = ideaRecord;
  if (!resolvedIdea && ideaLinks.length === 1) {
    resolvedIdea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, ideaLinks[0]);
  }

  if (resolvedIdea) {
    const title = String(f(resolvedIdea, "Candidate_Title") || "").trim();
    addCheck("idea_title_present", Boolean(title), "The linked Idea Candidate requires a title before promotion.");
    const summary = String(f(resolvedIdea, "Idea_Summary") || "").trim();
    if (!summary && title) {
      notes.push("Studio will write a short summary automatically when you approve.");
    }
  }

  const scheduleRows = outputRows.filter(row => String(f(row, "Scheduled_At") || "").trim());
  if (scheduleRows.length) {
    const profile = await item4ProductionProfileRecord(env, requestRecord).catch(() => null);
    if (profile?.id) {
      const timeZone = studioScheduleTimeZoneForProfile(profile, MAE_DEFAULT_TIME_ZONE);
      for (const row of scheduleRows) {
        const ms = Date.parse(String(f(row, "Scheduled_At") || ""));
        if (!Number.isFinite(ms) || !maeIsBlackoutLocalTime(ms, timeZone)) continue;
        const platform = String(f(row, "Platform") || "").trim();
        const type = String(f(row, "Output_Type") || "").trim();
        const local = new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric",
          year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(ms));
        if (scheduleReservationLaneEnabled(env, profile.id, platform)) {
          notes.push(`Scheduling: ${platform} / ${type} requested ${local} inside the profile-local 10:30 PM–3:30 AM blackout. Approve will reserve the next eligible MAE slot at or after this time. Confirm the final reservation in Pipeline.`);
        } else {
          issues.push(`${platform} / ${type} requested ${local} inside the blackout. Change the requested time in Platforms & Frames before approval.`);
        }
      }
    }
  }

  const compatibility = productionRequestCompatibilityIssues(requestRecord);
  if (compatibility.length) issues.push(...compatibility);
  warnings.push(...productionRequestAudioPlatformWarnings(requestRecord, routeRows));
  if (routeRows.some((row) => row.output_type === "Story" && (row.platform === "Instagram" || row.platform === "Facebook"))) {
    notes.push("Instagram and Facebook Stories use the 9:16 crop of Photo 1 as a 10-second teaser with slight zoom and the selected music. Story duration is independent of the main video.");
  }

  return {
    ready: issues.length === 0,
    request_record_id: requestRecord.id,
    production_request_id: f(requestRecord, "Production_Request_ID"),
    master_asset_count: Array.isArray(masterAssets) ? masterAssets.length : 0,
    enabled_output_count: outputRows.length,
    route_count: routeRows.filter(row => row.ready).length,
    variant_target_count: targetCount,
    variant_ready_count: readyCount,
    routes: routeRows,
    checks,
    warnings,
    notes: [...new Set(notes.filter(Boolean))],
    issues: [...new Set(issues)],
    idea_summary_mode: resolvedIdea && String(f(resolvedIdea, "Idea_Summary") || "").trim() ? "existing" : "derive-on-promotion",
  };
}
/*__STUDIO_WORKER_END:item4SourceToProductionBridgePreflight__*/

export async function productionRequestBridgePreflightRoute(request, env, url, authorization) {
  const recordId = productionRequestBridgeRecordIdFromPath(url);
  const requestRecord = await loadAuthorizedProductionRequest(env, recordId, authorization);
  const preflight = await item4SourceToProductionBridgePreflight(env, requestRecord);

  return respond(request, env, {
    ok: true,
    bridge: "item4-source-to-production-v1",
    ...preflight,
    message: preflight.ready
      ? "Ready to approve."
      : "This request still needs a small fix before approve.",
  });
}
/*__STUDIO_WORKER_END:productionRequestBridgePreflightRoute__*/

export function productionRequestPromotionRecordIdFromPath(url) {
  const match = url.pathname.match(/\/api\/production-requests\/(rec[A-Za-z0-9]+)\/promote$/);
  if (!match) throw new HttpError(400, "Invalid Production Request promotion route");
  return match[1];
}
/*__STUDIO_WORKER_END:productionRequestPromotionRecordIdFromPath__*/

export function linkedContentItemRecordId(ideaRecord) {
  const links = Array.isArray(f(ideaRecord, "Content Items")) ? f(ideaRecord, "Content Items") : [];
  const promotedId = String(f(ideaRecord, "Promoted_Content_Record_ID") || "").trim();
  const candidate = links.find((id) => /^rec[A-Za-z0-9]+$/.test(String(id || ""))) ||
    (/^rec[A-Za-z0-9]+$/.test(promotedId) ? promotedId : null);
  return candidate || null;
}
/*__STUDIO_WORKER_END:linkedContentItemRecordId__*/

export function studioOutputSupportsStudioAudio(platform, outputType) {
  const spec = STUDIO_OUTPUT_ROUTE_SPECS[`${String(platform || "").trim()}::${String(outputType || "").trim()}`];
  const family = String(spec?.pipeline_family || "").trim();
  return family === "Video" || family === "Slideshow Video" || family === "Story";
}
/*__STUDIO_WORKER_END:studioOutputSupportsStudioAudio__*/

export function productionRequestWantsStudioAudio(record) {
  const musicMode = String(f(record, "Background_Music_Mode") || "").trim();
  const voiceMode = String(f(record, "Voiceover_Mode") || "").trim();
  const musicLinks = Array.isArray(f(record, "Selected_Music_Asset")) ? f(record, "Selected_Music_Asset") : [];
  return musicMode === "Yes" || voiceMode === "Yes" || musicLinks.length > 0;
}
/*__STUDIO_WORKER_END:productionRequestWantsStudioAudio__*/

export function productionRequestAudioPlatformWarnings(record, routeRows = []) {
  if (!productionRequestWantsStudioAudio(record)) return [];
  const rows = Array.isArray(routeRows) && routeRows.length
    ? routeRows
    : ((item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null) || {}).items || []).map((item) => ({
        platform: item?.platform,
        output_type: item?.output_type,
      }));
  const silent = rows.filter((row) => {
    const platform = String(row?.platform || "").trim();
    const outputType = String(row?.output_type || "").trim();
    return platform && outputType && !studioOutputSupportsStudioAudio(platform, outputType);
  });
  if (!silent.length) return [];
  const labels = [...new Set(silent.map((row) => `${String(row.platform).trim()} ${String(row.output_type).trim()}`))];
  return [`Music and voiceover play on video outputs. They are not used on ${labels.join(", ")}.`];
}
/*__STUDIO_WORKER_END:productionRequestAudioPlatformWarnings__*/

export function productionRequestCompatibilityIssues(record) {
  const issues = [];
  const contentType = String(f(record, "Master_Content_Type") || "").trim();
  const rawPlatforms = Array.isArray(f(record, "Target_Platforms")) ? f(record, "Target_Platforms") : [];
  // Historical platform values that are no longer part of the current Studio
  // platform registry are ignored rather than surfaced as approval blockers.
  const platforms = canonicalProductionPlatforms(rawPlatforms).filter((platform) => PR_PLATFORMS.has(platform));

  if (!contentType) issues.push("Choose a Master content type.");
  if (!platforms.length) issues.push("Choose at least one Target platform.");

  // Keep only genuinely unsupported publishing targets blocked.
  const unsupportedPlatforms = platforms.filter((platform) =>
    !["Instagram", "Facebook", "TikTok", "YouTube"].includes(String(platform || ""))
  );
  if (unsupportedPlatforms.length) {
    issues.push(`Publishing is not yet productionized for: ${unsupportedPlatforms.join(", ")}.`);
  }

  // R2/R2B now consume AI decides, Exact, and Target range clip-count directives.
  if (["Vertical Short Video", "Longform Video", "Story"].includes(contentType)) {
    const mode = String(f(record, "Video_Clip_Count_Mode") || "AI decides").trim();
    const exact = Number(f(record, "Video_Clip_Count_Exact"));
    const min = Number(f(record, "Video_Clip_Count_Min"));
    const max = Number(f(record, "Video_Clip_Count_Max"));

    if (!["AI decides", "Exact", "Target range"].includes(mode)) {
      issues.push("Video clip count mode must be AI decides, Exact, or Target range.");
    }

    if (mode === "Exact") {
      if (!Number.isInteger(exact) || exact < 1 || exact > 60) {
        issues.push("Enter an exact video clip count from 1 through 60.");
      }
    }

    if (mode === "Target range") {
      if (
        !Number.isInteger(min) ||
        !Number.isInteger(max) ||
        min < 1 ||
        max > 60 ||
        min > max
      ) {
        issues.push("Enter a valid video clip-count range from 1 through 60 with minimum less than or equal to maximum.");
      }
    }
  }

  // C1 v26 consumes AI decides, Exact, and Target range carousel slide-count directives.
  if (contentType === "Carousel") {
    const mode = String(f(record, "Carousel_Slide_Count_Mode") || "AI decides").trim();
    const exact = Number(f(record, "Carousel_Slide_Count_Exact"));
    const min = Number(f(record, "Carousel_Slide_Count_Min"));
    const max = Number(f(record, "Carousel_Slide_Count_Max"));

    if (!["AI decides", "Exact", "Target range"].includes(mode)) {
      issues.push("Carousel slide count mode must be AI decides, Exact, or Target range.");
    }

    if (mode === "Exact") {
      if (!Number.isInteger(exact) || exact < 1) {
        issues.push("Enter a valid exact carousel slide count of 1 or more.");
      }
    }

    if (mode === "Target range") {
      if (
        !Number.isInteger(min) ||
        !Number.isInteger(max) ||
        min < 1 ||
        min > max
      ) {
        issues.push("Enter a valid carousel slide-count range with minimum at least 1 and minimum less than or equal to maximum.");
      }
    }
  }

  const titleMode = String(f(record, "Title_Mode") || "AI decides").trim();
  const captionMode = String(f(record, "Caption_Mode") || "AI decides").trim();
  const scriptMode = String(f(record, "Script_Mode") || "AI decides").trim();
  const requestedTitle = String(f(record, "Requested_Title") || "").trim();
  const requestedCaption = String(f(record, "Requested_Caption") || "").trim();
  const requestedScript = String(f(record, "Requested_Script") || "").trim();

  for (const [label, mode] of [
    ["Title", titleMode],
    ["Caption", captionMode],
    ["Script", scriptMode],
  ]) {
    if (!["AI decides", "Force exact", "AI improve", "Leave blank"].includes(mode)) {
      issues.push(`${label} control must be AI decides, Force exact, AI improve, or Leave blank.`);
    }
  }

  // P1 v2.2 deterministically consumes Force exact title/caption/script.
  // Caption and Script AI improve are also persisted by P1.
  if (titleMode === "Force exact" && !requestedTitle) {
    issues.push("Enter the exact title text when Title control is Force exact.");
  }
  if (captionMode === "Force exact" && !requestedCaption) {
    issues.push("Enter the exact caption text when Caption control is Force exact.");
  }
  if (scriptMode === "Force exact" && !requestedScript) {
    issues.push("Enter the exact script text when Script control is Force exact.");
  }
  if (captionMode === "AI improve" && !requestedCaption) {
    issues.push("Enter a draft caption when Caption control is AI improve.");
  }
  if (scriptMode === "AI improve" && !requestedScript) {
    issues.push("Enter a draft script when Script control is AI improve.");
  }

  // Keep this one guard until P1 has a persisted AI-improved title output.
  // P1 v2.2 uses an AI-improve title as package direction but leaves Content_Title unchanged.
  if (titleMode === "AI improve") {
    issues.push("AI improve for Title is not fully persisted yet. Use AI decides or Force exact for Title.");
  }

  const notes = String(f(record, "Production_Notes") || "").trim();
  // Timed Script Mode stores the authoritative timeline on this field. The NYC
  // subway table is about 3.6k characters, so the old 3000 cap rejected Approve
  // after a successful Save. Match the save validator.
  if (notes.length > 10000) {
    issues.push("Production notes must be 10000 characters or fewer.");
  }

  return issues;
}
/*__STUDIO_WORKER_END:productionRequestCompatibilityIssues__*/

export function promotionThumbnailTriState(mode) {
  const raw = String(mode || "Use Profile Default").trim() || "Use Profile Default";
  if (raw === "Use Profile Default") return "Use Profile Default";
  if (item4ThumbnailSource(raw) === "none") return "No";
  return "Yes";
}
/*__STUDIO_WORKER_END:promotionThumbnailTriState__*/

export function promotionInputFromProductionRequest(record) {
  const issues = productionRequestCompatibilityIssues(record);
  if (issues.length) {
    throw new HttpError(409, `Production Request is saved, but cannot be promoted through the current I3/I4 contract yet: ${issues.join(" ")}`);
  }

  const contentType = String(f(record, "Master_Content_Type") || "").trim();
  const rawPlatforms = Array.isArray(f(record, "Target_Platforms")) ? f(record, "Target_Platforms") : [];
  const platforms = canonicalProductionPlatforms(rawPlatforms).filter((platform) => PR_PLATFORMS.has(platform));
  const videoMode = String(f(record, "Video_Clip_Count_Mode") || "AI decides").trim();
  const carouselMode = String(f(record, "Carousel_Slide_Count_Mode") || "AI decides").trim();

  return cleanPromotionPayload({
    content_type: contentType,
    platforms,
    include_voiceover: String(f(record, "Voiceover_Mode") || "Use Profile Default"),
    include_background_music: String(f(record, "Background_Music_Mode") || "Use Profile Default"),
    include_thumbnail: promotionThumbnailTriState(f(record, "Thumbnail_Mode")),
    video_duration: f(record, "Video_Duration_Seconds") ?? 30,
    video_clip_count: videoMode === "Exact" ? f(record, "Video_Clip_Count_Exact") : "Auto",
    voiceover_tail_seconds: 0,
    carousel_slide_count: carouselMode === "Exact" ? f(record, "Carousel_Slide_Count_Exact") : 5,
    carousel_image_mode: String(f(record, "Carousel_Image_Mode") || "Make AI Generated"),
    production_notes: String(f(record, "Production_Notes") || "").trim(),
  });
}
/*__STUDIO_WORKER_END:promotionInputFromProductionRequest__*/

export async function updateProductionRequestPromotionState(env, recordId, fields) {
  return airtableFetch(env, PRODUCTION_REQUEST_TABLE, recordId, {
    method: "PATCH",
    body: JSON.stringify({
      fields: {
        ...fields,
        Updated_At: new Date().toISOString(),
      },
      typecast: false,
    }),
  });
}
/*__STUDIO_WORKER_END:updateProductionRequestPromotionState__*/

export function stripFactoryRevisionNote(notes) {
  return String(notes || "")
    .split(/\r?\n/)
    .filter((line) => !String(line || "").trim().startsWith(FACTORY_REVISION_NOTE_PREFIX))
    .join("\n")
    .trim();
}
/*__STUDIO_WORKER_END:stripFactoryRevisionNote__*/

export function productionRequestRevisionOpen(record) {
  return String(f(record, "Production_Notes") || "")
    .split(/\r?\n/)
    .some((line) => String(line || "").trim().startsWith(FACTORY_REVISION_NOTE_PREFIX));
}
/*__STUDIO_WORKER_END:productionRequestRevisionOpen__*/

export function withFactoryRevisionOpen(notes, { actor = "", stamp = null } = {}) {
  const clean = stripFactoryRevisionNote(notes);
  const at = String(stamp || new Date().toISOString()).trim();
  const who = String(actor || "").trim().replace(/\s+/g, "_").slice(0, 120);
  const marker = `${FACTORY_REVISION_NOTE_PREFIX} at=${at}${who ? ` by=${who}` : ""}`;
  return [clean, marker].filter(Boolean).join("\n").slice(0, 10000);
}
/*__STUDIO_WORKER_END:withFactoryRevisionOpen__*/

export function productionRequestEditable(record) {
  const status = String(f(record, "Request_Status") || "").trim();
  return ["Draft", "Ready"].includes(status) || productionRequestRevisionOpen(record);
}

/*__STUDIO_WORKER_END:productionRequestEditable__*/

export function productionRequestSyncRecordIdFromPath(url) {
  const match = url.pathname.match(/\/api\/production-requests\/(rec[A-Za-z0-9]+)\/sync-directives$/);
  if (!match) throw new HttpError(400, "Invalid Production Request directive-sync route");
  return match[1];
}
/*__STUDIO_WORKER_END:productionRequestSyncRecordIdFromPath__*/

export function productionRequestTimedScriptRecordIdFromPath(url) {
  const match = url.pathname.match(/\/api\/production-requests\/(rec[A-Za-z0-9]+)\/timed-script$/);
  if (!match) throw new HttpError(400, "Invalid timed-script route");
  return match[1];
}
/*__STUDIO_WORKER_END:productionRequestTimedScriptRecordIdFromPath__*/

export async function loadContentPlatformOutputs(env, contentId) {
  // In Supabase SoR, Content Item reciprocal Platform Outputs links are not
  // populated. Read the authoritative FK before producer revision or rerender.
  // A failed Supabase read must fail closed, never silently read the Airtable archive.
  if (studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)) {
    return listSupabaseContentPlatformOutputs(env, contentId);
  }
  const content = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentId);
  const links = f(content, "Platform Outputs");
  const ids = [...new Set((Array.isArray(links) ? links : [])
    .map((id) => String(id || "").trim())
    .filter((id) => /^rec[A-Za-z0-9]+$/.test(id)))].slice(0, 50);
  if (!ids.length) return [];
  return Promise.all(ids.map((id) => airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, id)));
}
/*__STUDIO_WORKER_END:loadContentPlatformOutputs__*/

export function outputNeedsTimedScriptRerender(record) {
  if (outputAlreadyApprovedForPublishing(record)) return false;
  const outputStatus = String(f(record, "Output_Status") || "").trim();
  return outputStatus === "Ready for Review"
    || outputStatus === "In Production"
    || Boolean(String(f(record, "Final_File_URL") || "").trim())
    || Boolean(String(f(record, "Studio_Preview_URL") || "").trim());
}
/*__STUDIO_WORKER_END:outputNeedsTimedScriptRerender__*/

export function outputAlreadyApprovedForPublishing(record) {
  const output = String(f(record, "Output_Status") || "").trim().toLowerCase();
  const publish = String(f(record, "Publish_Status") || "").trim().toLowerCase();
  return output === "published"
    || output === "approved for publishing"
    || publish === "published"
    || publish === "publishing";
}
/*__STUDIO_WORKER_END:outputAlreadyApprovedForPublishing__*/

export async function applyPromotedTimedScriptRoute(request, env, url, authorization) {
  let payload;
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }

  const recordId = productionRequestTimedScriptRecordIdFromPath(url);
  const existing = await loadAuthorizedProductionRequest(env, recordId, authorization);
  const status = String(f(existing, "Request_Status") || "").trim();
  if (status !== "Promoted") {
    throw new HttpError(409, "Save this draft, then Approve. A timed script can replace narration only after the request is already in production.");
  }

  const notes = mergeProductionRequestNotes(
    f(existing, "Production_Notes"),
    String(payload?.production_notes || "")
  );
  if (!/\[timed-script\]/i.test(notes)) {
    throw new HttpError(400, "Paste a timed script before applying it.");
  }
  if (notes.length > 10000) throw new HttpError(400, "Production notes must be 10000 characters or fewer");

  const script = String(payload?.requested_script || "").trim();
  if (!script) throw new HttpError(400, "The timed script has no narration.");
  if (script.length > 25000) throw new HttpError(400, "Requested script must be 25000 characters or fewer");
  const videoDurationSeconds = nullableWholeSeconds(payload?.video_duration_seconds, 5, 600, "Video duration");

  const contentId = studioFirstLinkedId(f(existing, "Promoted_Content_Item"));
  if (!contentId) throw new HttpError(409, "This request has no content item to re-render.");

  // ARRAYJOIN on the linked Content Item returns the display name, not the
  // record id, so a FIND(rec...) lookup misses every finished video and the
  // resume job immediately reports done.
  const outputs = await loadContentPlatformOutputs(env, contentId);
  if (!outputs.length) {
    throw new HttpError(409, "This piece has no platform videos to render again.");
  }
  if (outputs.some(outputAlreadyApprovedForPublishing)) {
    throw new HttpError(409, "This piece is already approved for publishing, so the timed script was not changed.");
  }

  const now = new Date().toISOString();
  const updated = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, recordId, {
    method: "PATCH",
    body: JSON.stringify({
      fields: {
        Production_Notes: notes,
        Script_Mode: "Force exact",
        Requested_Script: script,
        Video_Duration_Seconds: videoDurationSeconds,
        Voiceover_Tail_Seconds: 0,
        Voiceover_Mode: "Yes",
        Updated_At: now,
      },
      typecast: true,
    }),
  });

  // Timed-script still windows are VO-driven after P2. Always discard prior audio
  // so Apply cannot restamp import/UI clocks against a shorter existing MP3
  // (NYC Subway Etiquette CI 320: 23.6s notes vs 21.4s Voiceover_URL).
  await syncProductionRequestDirectivesToContentItem(env, updated, contentId, {
    invalidateVoiceover: true,
  });

  const resetRows = outputs
    .filter((output) => outputNeedsTimedScriptRerender(output))
    .map((output) => ({
      id: output.id,
      fields: studioSharedRenderRerenderFields(),
    }));
  if (!resetRows.length) {
    throw new HttpError(409, "This piece is not waiting in review, so the timed script was not sent back to render.");
  }
  await airtableBatchUpdate(env, env.AIRTABLE_OUTPUT_TABLE_ID, resetRows, { typecast: true });

  let rerenderError = "";
  try {
    await enqueueStudioProductionJob(env, recordId, { resume: true });
  } catch (error) {
    rerenderError = error instanceof Error ? error.message : String(error || "render did not restart");
  }

  return respond(request, env, {
    ok: true,
    applied: true,
    rerender_started: !rerenderError,
    production_request: mapProductionRequestLight(updated),
    content_item_record_id: contentId,
    outputs_requeued: resetRows.length,
    message: rerenderError
      ? `Your script is saved. Rendering did not restart: ${rerenderError}`
      : "Your script is saved. This piece left Awaiting Approval and is rendering again. It does not publish.",
  });
}
/*__STUDIO_WORKER_END:applyPromotedTimedScriptRoute__*/

export async function productionRequestPreferredMusic(env, requestRecord) {
  const links = Array.isArray(f(requestRecord, "Selected_Music_Asset"))
    ? f(requestRecord, "Selected_Music_Asset")
    : [];

  if (!links.length) {
    return {
      record_id: null,
      url: null,
      google_drive_file_id: null,
      name: null,
    };
  }

  const recordId = links[0];
  const media = await airtableFetch(env, env.AIRTABLE_MEDIA_TABLE_ID, recordId);

  return {
    record_id: recordId,
    url: String(f(media, "Google Drive URL") || "").trim() || null,
    google_drive_file_id: String(f(media, "Google Drive File ID") || "").trim() || null,
    name: String(f(media, "Asset Name") || "").trim() || null,
  };
}
/*__STUDIO_WORKER_END:productionRequestPreferredMusic__*/

export function productionRequestDirectiveSnapshot(requestRecord, music) {
  return {
    production_request_record_id: requestRecord.id,
    production_request_id: f(requestRecord, "Production_Request_ID"),
    request_status: f(requestRecord, "Request_Status"),
    master_content_type: f(requestRecord, "Master_Content_Type"),
    target_platforms: f(requestRecord, "Target_Platforms") || [],
    voiceover_mode: f(requestRecord, "Voiceover_Mode"),
    voice_id: f(requestRecord, "Voice_ID") || null,
    voice_name: f(requestRecord, "Voice_Name") || null,
    background_music_mode: f(requestRecord, "Background_Music_Mode"),
    thumbnail_mode: f(requestRecord, "Thumbnail_Mode"),
    video_duration_seconds: f(requestRecord, "Video_Duration_Seconds"),
    voiceover_duration_seconds: f(requestRecord, "Voiceover_Duration_Seconds"),
    music_start_seconds: f(requestRecord, "Music_Start_Seconds"),
    video_clip_count_mode: f(requestRecord, "Video_Clip_Count_Mode"),
    video_clip_count_exact: f(requestRecord, "Video_Clip_Count_Exact"),
    video_clip_count_min: f(requestRecord, "Video_Clip_Count_Min"),
    video_clip_count_max: f(requestRecord, "Video_Clip_Count_Max"),
    carousel_slide_count_mode: f(requestRecord, "Carousel_Slide_Count_Mode"),
    carousel_slide_count_exact: f(requestRecord, "Carousel_Slide_Count_Exact"),
    carousel_slide_count_min: f(requestRecord, "Carousel_Slide_Count_Min"),
    carousel_slide_count_max: f(requestRecord, "Carousel_Slide_Count_Max"),
    carousel_image_mode: f(requestRecord, "Carousel_Image_Mode"),
    voiceover_tail_seconds: f(requestRecord, "Voiceover_Tail_Seconds"),
    selected_music: music,
    title_mode: f(requestRecord, "Title_Mode"),
    requested_title: f(requestRecord, "Requested_Title"),
    caption_mode: f(requestRecord, "Caption_Mode"),
    requested_caption: f(requestRecord, "Requested_Caption"),
    script_mode: f(requestRecord, "Script_Mode"),
    requested_script: f(requestRecord, "Requested_Script"),
    production_notes: f(requestRecord, "Production_Notes"),
    submitted_at: f(requestRecord, "Submitted_At"),
    applied_at: new Date().toISOString(),
  };
}
/*__STUDIO_WORKER_END:productionRequestDirectiveSnapshot__*/

// Production Requests support "Leave blank", but Content Items and Platform Outputs
// only define three text-mode select options. Keep the original intent in the
// directive JSON/notes; never write an unsupported select choice downstream.
export function studioWritableTextMode(mode) {
  const value = String(mode || "AI decides").trim();
  return value === "Force exact" || value === "AI improve" ? value : "AI decides";
}
/*__STUDIO_WORKER_END:studioWritableTextMode__*/

export async function syncProductionRequestDirectivesToContentItem(env, requestRecord, contentItemId, options = {}) {
  if (!/^rec[A-Za-z0-9]+$/.test(String(contentItemId || ""))) {
    throw new HttpError(409, "A promoted Content Item is required before advanced directives can be applied");
  }

  const music = await productionRequestPreferredMusic(env, requestRecord);
  const appliedAt = new Date().toISOString();
  const snapshot = productionRequestDirectiveSnapshot(requestRecord, music);
  const existingContentItem = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentItemId);
  const requestedScriptMode = String(f(requestRecord, "Script_Mode") || "AI decides").trim();
  const requestedScript = String(f(requestRecord, "Requested_Script") || "").trim();
  const previousRequestedScriptMode = String(f(existingContentItem, "Requested_Script_Mode") || "").trim();
  const previousRequestedScript = String(f(existingContentItem, "Requested_Script") || "").trim();
  const previousVoiceoverScript = String(f(existingContentItem, "Voiceover_Script") || "").trim();
  const previousNotes = String(f(existingContentItem, "Production_Request_Notes") || "").trim();
  const nextNotes = String(f(requestRecord, "Production_Notes") || "").trim();
  const timedScriptNotesChanged = /\[timed-script\]/i.test(nextNotes) && previousNotes !== nextNotes;
  const exactScriptChanged = requestedScriptMode === "Force exact"
    && Boolean(requestedScript)
    && (
      previousRequestedScriptMode !== "Force exact"
      || previousRequestedScript !== requestedScript
      || previousVoiceoverScript !== requestedScript
    );
  // Timed-script Apply can keep the same words while rewriting scene clocks.
  // Those clocks are only hints until P2 measures speech — keep prior MP3 and
  // stills desync (CI 320). Always drop VO when the timed-script directive moves
  // or when the caller forces invalidation.
  const invalidateVoiceover = Boolean(options.invalidateVoiceover)
    || exactScriptChanged
    || timedScriptNotesChanged;

  const fields = {
    Production_Request: [requestRecord.id],
    Test_Run_ID: String(f(requestRecord, "Test_Run_ID") || "").trim() || null,
    Requested_Title_Mode: studioWritableTextMode(f(requestRecord, "Title_Mode")),
    Requested_Title: String(f(requestRecord, "Requested_Title") || "").trim() || null,
    Requested_Caption_Mode: studioWritableTextMode(f(requestRecord, "Caption_Mode")),
    Requested_Caption: String(f(requestRecord, "Requested_Caption") || "").trim() || null,
    Include_Voiceover: item4StudioDirectiveYes(f(requestRecord, "Voiceover_Mode")) ? "Yes" : "No",
    Include_Background_Music: item4StudioDirectiveYes(f(requestRecord, "Background_Music_Mode")) ? "Yes" : "No",
    Carousel_Image_Mode: String(f(requestRecord, "Carousel_Image_Mode") || "").trim() || null,
    Content_Duration: f(requestRecord, "Video_Duration_Seconds") ?? null,
    Voiceover_Duration_Seconds: f(requestRecord, "Voiceover_Duration_Seconds") ?? null,
    Music_Start_Seconds: f(requestRecord, "Music_Start_Seconds") ?? 0,
    Voiceover_Tail_Seconds: f(requestRecord, "Voiceover_Tail_Seconds") ?? null,
    Carousel_Slide_Count: f(requestRecord, "Carousel_Slide_Count_Exact") ?? null,
    Requested_Script_Mode: studioWritableTextMode(f(requestRecord, "Script_Mode")),
    Requested_Script: String(f(requestRecord, "Requested_Script") || "").trim() || null,
    Production_Request_Notes: String(f(requestRecord, "Production_Notes") || "").trim() || null,
    Primary_Location: String(f(requestRecord, "Primary_Location") || "").trim() || null,
    Requested_Video_Clip_Count_Mode: String(f(requestRecord, "Video_Clip_Count_Mode") || "AI decides"),
    Requested_Video_Clip_Count_Min: f(requestRecord, "Video_Clip_Count_Min") ?? null,
    Requested_Video_Clip_Count_Max: f(requestRecord, "Video_Clip_Count_Max") ?? null,
    Requested_Carousel_Slide_Count_Mode: String(f(requestRecord, "Carousel_Slide_Count_Mode") || "AI decides"),
    Requested_Carousel_Slide_Count_Min: f(requestRecord, "Carousel_Slide_Count_Min") ?? null,
    Requested_Carousel_Slide_Count_Max: f(requestRecord, "Carousel_Slide_Count_Max") ?? null,
    Preferred_Music_Asset: music.record_id ? [music.record_id] : [],
    Preferred_Music_URL: music.url,
    Preferred_Music_Google_Drive_File_ID: music.google_drive_file_id,
    Production_Request_Directives_JSON: JSON.stringify(snapshot),
    Production_Request_Applied_At: appliedAt,
  };

  // Force exact is execution authority, not merely descriptive metadata. If the
  // exact script or timed-script timeline changed after P2 already generated
  // audio, discard that stale audio so P2 remeasures and rewrites scene windows
  // before stamp/R4 can render.
  if (requestedScriptMode === "Force exact" && requestedScript) {
    fields.Voiceover_Script = requestedScript;
    fields.Script_Status = "Generated";
    if (item4StudioDirectiveYes(f(requestRecord, "Voiceover_Mode"))) {
      fields.Voiceover_Status = "Ready";
      fields.Content_Status = "Ready for Voiceover";
    }
    if (invalidateVoiceover && String(f(existingContentItem, "Voiceover_URL") || "").trim()) {
      fields.Voiceover_URL = null;
      fields.Voiceover_Google_Drive_File_ID = null;
      fields.Voiceover_Normalization_Status = null;
      fields.Voiceover_Normalization_Details = null;
      fields.Voiceover_Normalized_At = null;
      fields.Voiceover_Duration_Seconds = null;
    }
  }

  let narrationProfile = null;
  if (String(f(requestRecord, "Voiceover_Mode") || "").trim() === "Yes") {
    const contentProfileId = studioFirstLinkedId(f(existingContentItem, "Content_Profile"));
    const requestProfileId = studioFirstLinkedId(f(requestRecord, "Content_Profile"));
    if (!contentProfileId || (requestProfileId && requestProfileId !== contentProfileId))
      throw new HttpError(409, "Content profile missing or mismatched; narration cannot be assigned");
    narrationProfile = await airtableFetch(env, STUDIO_IDEA_PROFILE_TABLE_ID, contentProfileId);
    if (narrationProfile?.id !== contentProfileId)
      throw new HttpError(409, "Could not resolve the exact content profile for narration");
  }
  const requestedVoice = requestedVoiceFromProductionRequest(requestRecord, narrationProfile);
  if (requestedVoice.voice_id) {
    const priorVoice = String(f(existingContentItem, "Voice_ID") || "").trim();
    if ((f(existingContentItem, "Voiceover_URL") || f(existingContentItem, "Voiceover_Google_Drive_File_ID"))
      && priorVoice !== requestedVoice.voice_id && !Object.prototype.hasOwnProperty.call(fields, "Voiceover_URL"))
      throw new HttpError(409, "Existing narration voice differs from the resolved profile voice; regenerate audio before rendering");
    snapshot.voice_id = requestedVoice.voice_id;
    snapshot.voice_name = requestedVoice.voice_name;
    fields.Production_Request_Directives_JSON = JSON.stringify(snapshot);
  }
  if (requestedVoice.voice_id) {
    fields.Voice_ID = requestedVoice.voice_id;
    fields.Voice_Name = requestedVoice.voice_name;
    if (requestedVoice.voice_choice) {
      fields.Voice = requestedVoice.voice_choice;
    } else {
      // Legacy Voice is Kate/George only. Clear the Airtable default Kate when the
      // authoritative voice is Mary/Hank/etc so Pipeline does not display the wrong name.
      fields.Voice = null;
    }
  }

  const contentItem = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentItemId, {
    method: "PATCH",
    body: JSON.stringify({ fields, typecast: false }),
  });

  return {
    content_item: contentItem,
    applied_at: appliedAt,
    music,
    directive_snapshot: snapshot,
  };
}
/*__STUDIO_WORKER_END:syncProductionRequestDirectivesToContentItem__*/

export async function syncProductionRequestDirectivesRoute(request, env, url, authorization) {
  try { await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }

  const requestRecordId = productionRequestSyncRecordIdFromPath(url);
  const requestRecord = await loadAuthorizedProductionRequest(env, requestRecordId, authorization);
  const requestStatus = String(f(requestRecord, "Request_Status") || "").trim();

  if (requestStatus !== "Promoted") {
    throw new HttpError(409, "Advanced directives can be synchronized only after the Production Request is Promoted");
  }

  const contentLinks = Array.isArray(f(requestRecord, "Promoted_Content_Item"))
    ? f(requestRecord, "Promoted_Content_Item")
    : [];

  const contentItemId = contentLinks.find((id) => /^rec[A-Za-z0-9]+$/.test(String(id || "")));
  if (!contentItemId) {
    throw new HttpError(409, "The Production Request does not have a linked Promoted Content Item");
  }

  const synced = await syncProductionRequestDirectivesToContentItem(env, requestRecord, contentItemId);

  return respond(request, env, {
    ok: true,
    synced: true,
    production_request_record_id: requestRecord.id,
    production_request_id: f(requestRecord, "Production_Request_ID"),
    content_item_record_id: contentItemId,
    applied_at: synced.applied_at,
    preferred_music: synced.music,
    message: "Advanced Production Request directives were synchronized to the promoted Content Item",
  });
}

/*__STUDIO_WORKER_END:syncProductionRequestDirectivesRoute__*/

export function studioOutputRouteSpec(row) {
  return STUDIO_OUTPUT_ROUTE_SPECS[
    `${String(f(row, "Platform") || "").trim()}::${String(f(row, "Output_Type") || "").trim()}`
  ] || null;
}
/*__STUDIO_WORKER_END:studioOutputRouteSpec__*/

export function stringOrNull(value) {
  const s = String(value ?? "").trim();
  return s || null;
}
/*__STUDIO_WORKER_END:stringOrNull__*/

export function arrayOrEmpty(value) {
  return Array.isArray(value) ? value : [];
}
/*__STUDIO_WORKER_END:arrayOrEmpty__*/

export function resolvedOutputTriState(outputRow, overrideField, requestRecord, requestField, profileDefault, parentIntent = null) {
  const override = String(f(outputRow, overrideField) || "Inherit").trim() || "Inherit";
  if (override === "Yes" || override === "No") return override;
  if (override === "Use Profile Default") return profileDefault ? "Yes" : "No";

  const master = String(f(requestRecord, requestField) || "").trim();
  if (master === "Yes" || master === "No") return master;
  if (master === "Use Profile Default") return profileDefault ? "Yes" : "No";
  // Phase6 older request snapshots omitted Voiceover_Mode. Do not turn a
  // parent's explicit Yes into No merely because that JSONB field is missing.
  const contentIntent = String(parentIntent ?? "").trim();
  if (contentIntent === "Yes" || contentIntent === "No") return contentIntent;
  return profileDefault ? "Yes" : "No";
}
/*__STUDIO_WORKER_END:resolvedOutputTriState__*/

export function resolvedThumbnailMode(outputRow, requestRecord, profileDefault) {
  const override = String(f(outputRow, "Thumbnail_Mode_Override") || "Inherit").trim() || "Inherit";
  if (override === "Yes" || override === "No" || item4ThumbnailSource(override) === "frame") {
    return item4ThumbnailSource(override) === "frame" ? "Use photo frame" : override;
  }
  if (override === "Use Profile Default") return profileDefault ? "Yes" : "No";
  const master = String(f(requestRecord, "Thumbnail_Mode") || "Yes").trim() || "Yes";
  if (item4ThumbnailSource(master) === "frame") return "Use photo frame";
  if (master === "Yes" || master === "No") return master;
  if (master === "Use Profile Default") return profileDefault ? "Yes" : "No";
  return profileDefault === false ? "No" : "Yes";
}
/*__STUDIO_WORKER_END:resolvedThumbnailMode__*/

export async function productionProfileDefaultsForParentContentItem(env, parentContentItem) {
  const profileLinks = arrayOrEmpty(f(parentContentItem, "Content_Profile"));
  if (!profileLinks.length) {
    return {
      include_voiceover: String(f(parentContentItem, "Include_Voiceover") || "No") === "Yes",
      include_background_music: String(f(parentContentItem, "Include_Background_Music") || "No") === "Yes",
      include_thumbnail: String(f(parentContentItem, "Include_Thumbnail") || "No") === "Yes",
      default_duration: Number(f(parentContentItem, "Content_Duration") || 30),
      default_video_clip_count: Number(f(parentContentItem, "Video_Clip_Count") || 7),
      default_carousel_slide_count: Number(f(parentContentItem, "Carousel_Slide_Count") || 5),
      default_carousel_image_mode: String(f(parentContentItem, "Carousel_Image_Mode") || "Make AI Generated"),
    };
  }

  try {
    const profile = await airtableFetch(env, "tblNYg2QB0BmmVACy", profileLinks[0]);
    const productionLinks = arrayOrEmpty(f(profile, "Production_Profile"));
    if (!productionLinks.length) throw new Error("No Production Profile");

    const production = await airtableFetch(env, "tblRT9xwcYJ8A5z4e", productionLinks[0]);
    return {
      include_voiceover: Boolean(f(production, "Include_Voiceover")),
      include_background_music: Boolean(f(production, "Include_Background_Music")),
      include_thumbnail: Boolean(f(production, "Include_Thumbnail")),
      default_duration: Number(f(production, "Default_Duration") || f(parentContentItem, "Content_Duration") || 30),
      default_video_clip_count: Number(f(production, "Default_Video_Clip_Count") || f(parentContentItem, "Video_Clip_Count") || 7),
      default_carousel_slide_count: Number(f(production, "Default_Carousel_Slide_Count") || f(parentContentItem, "Carousel_Slide_Count") || 5),
      default_carousel_image_mode: String(f(production, "Default_Carousel_Image_Mode") || f(parentContentItem, "Carousel_Image_Mode") || "Make AI Generated"),
    };
  } catch {
    return {
      include_voiceover: String(f(parentContentItem, "Include_Voiceover") || "No") === "Yes",
      include_background_music: String(f(parentContentItem, "Include_Background_Music") || "No") === "Yes",
      include_thumbnail: String(f(parentContentItem, "Include_Thumbnail") || "No") === "Yes",
      default_duration: Number(f(parentContentItem, "Content_Duration") || 30),
      default_video_clip_count: Number(f(parentContentItem, "Video_Clip_Count") || 7),
      default_carousel_slide_count: Number(f(parentContentItem, "Carousel_Slide_Count") || 5),
      default_carousel_image_mode: String(f(parentContentItem, "Carousel_Image_Mode") || "Make AI Generated"),
    };
  }
}
/*__STUDIO_WORKER_END:productionProfileDefaultsForParentContentItem__*/

export function emptyStudioMusic() {
  return {
    record_id: null,
    url: null,
    google_drive_file_id: null,
    name: null,
  };
}
/*__STUDIO_WORKER_END:emptyStudioMusic__*/

export function studioMusicFromMediaRecord(record) {
  if (!record?.id || Boolean(f(record, "Do_Not_Use"))) return emptyStudioMusic();
  const rights = String(f(record, "Rights_Status") || "").trim();
  // Catalog access and a stock filename alone do not grant publishing rights.
  if (!["Licensed", "Owned", "Public Domain"].includes(rights)) return emptyStudioMusic();
  const fileId = googleDriveFileId(record);
  const seconds = Number(f(record, "Duration_Seconds") || f(record, "Duration (seconds)") || 0);
  return {
    record_id: record.id,
    url: stringOrNull(f(record, "Google Drive URL")) || (fileId ? googleDriveDownloadUrl(fileId) : null),
    google_drive_file_id: fileId,
    name: stringOrNull(f(record, "Asset Name")),
    rights_status: rights,
    duration_seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 0,
  };
}
/*__STUDIO_WORKER_END:studioMusicFromMediaRecord__*/

export async function preferredMusicForProductionRequestOutput(env, outputRow, requestRecord, { verifyDuration = false } = {}) {
  const overrideLinks = arrayOrEmpty(f(outputRow, "Selected_Music_Asset_Override"));
  const masterLinks = arrayOrEmpty(f(requestRecord, "Selected_Music_Asset"));
  const recordId = overrideLinks[0] || masterLinks[0] || null;

  if (!recordId) return emptyStudioMusic();

  const media = await airtableFetch(env, env.AIRTABLE_MEDIA_TABLE_ID, recordId);
  const music = studioMusicFromMediaRecord(media);
  if (!verifyDuration || !music.url || music.duration_seconds > 0 || !music.google_drive_file_id) return music;
  const runner = String(env.PIPELINE_RUNNER_URL || "").trim().replace(/\/+$/, "");
  const secret = String(env.PIPELINE_RUNNER_SHARED_SECRET || "");
  if (!runner || !secret) return music;
  // One exact authenticated verification; the runner owns admission and CAS.
  // No arbitrary media URLs or replacement music are submitted.
  try {
    const response = await fetch(runner + "/internal/music-duration/verify", {
      method:"POST", headers:{"Content-Type":"application/json","X-Pipeline-Secret":secret},
      body:JSON.stringify({record_id:recordId,google_drive_file_id:music.google_drive_file_id}),
      signal:AbortSignal.timeout(60000),
    });
    const proof = await response.json().catch(()=>null);
    if (!response.ok || proof?.ok !== true || proof.record_id !== recordId ||
        proof.google_drive_file_id !== music.google_drive_file_id ||
        !Number.isFinite(proof.duration_seconds) || proof.duration_seconds <= 0) return music;
    return {...music,duration_seconds:proof.duration_seconds};
  } catch {
    return music; // retain the fail-closed duration gate
  }
}
/*__STUDIO_WORKER_END:preferredMusicForProductionRequestOutput__*/

export function studioCatalogMusicScore(record) {
  const name = String(f(record, "Asset Name") || "").toLowerCase();
  let value = 0;
  if (Boolean(f(record, "Studio_Favorite"))) value += 200;
  if (name.includes("cinematic")) value += 80;
  if (name.includes("drone")) value += 40;
  if (name.includes("epic")) value += 30;
  if (name.includes("night") || name.includes("city")) value += 20;
  if (name.includes("yoga") || name.includes("meditat") || name.includes("harp")) value -= 40;
  return value;
}
/*__STUDIO_WORKER_END:studioCatalogMusicScore__*/

export function pickCatalogFallbackMusicRecord(records, { random = Math.random, minDurationSeconds = 0 } = {}) {
  const usable = (Array.isArray(records) ? records : [])
    .filter((record) => {
      const music = studioMusicFromMediaRecord(record);
      return Boolean(music.url) && music.duration_seconds >= minDurationSeconds;
    });
  if (!usable.length) return null;
  const ranked = [...usable].sort((a, b) => studioCatalogMusicScore(b) - studioCatalogMusicScore(a));
  const topScore = studioCatalogMusicScore(ranked[0]);
  const topTier = ranked.filter((record) => studioCatalogMusicScore(record) === topScore);
  const pool = topTier.length >= 2 ? topTier : ranked.slice(0, Math.min(8, ranked.length));
  const index = Math.floor(Number(random()) * pool.length) % pool.length;
  return pool[Math.max(0, index)] || ranked[0];
}
/*__STUDIO_WORKER_END:pickCatalogFallbackMusicRecord__*/

export async function catalogFallbackMusic(env, { minDurationSeconds = 0 } = {}) {
  const records = await listRecords(env, env.AIRTABLE_MEDIA_TABLE_ID, {
    limit: 50,
    filterFormula: "AND({Asset_Role}='Music',NOT({Do_Not_Use}))",
  });
  const picked = pickCatalogFallbackMusicRecord(records, { minDurationSeconds });
  return picked ? studioMusicFromMediaRecord(picked) : emptyStudioMusic();
}
/*__STUDIO_WORKER_END:catalogFallbackMusic__*/

export async function resolveStudioRenderMusic(env, outputRow, requestRecord, effective) {
  const mode = String(effective?.background_music_mode || "").trim().toLowerCase();
  const overrideLinks = arrayOrEmpty(f(outputRow, "Selected_Music_Asset_Override"));
  const masterLinks = arrayOrEmpty(f(requestRecord, "Selected_Music_Asset"));
  if (mode !== "yes" && !overrideLinks.length && !masterLinks.length) return emptyStudioMusic();
  const preferred = await preferredMusicForProductionRequestOutput(env, outputRow, requestRecord, {verifyDuration:mode === "yes"});
  if (preferred.url) return preferred;
  if (mode !== "yes") return preferred;
  return catalogFallbackMusic(env, { minDurationSeconds: Number(effective?.video_duration_seconds) || 0 });
}
/*__STUDIO_WORKER_END:resolveStudioRenderMusic__*/

export function outputEffectiveChoice(outputRow, overrideField, requestRecord, requestField, fallback) {
  const override = String(f(outputRow, overrideField) || "Inherit").trim() || "Inherit";
  if (override !== "Inherit") return override;
  return String(f(requestRecord, requestField) || fallback).trim() || fallback;
}
/*__STUDIO_WORKER_END:outputEffectiveChoice__*/

export function outputEffectiveNumber(outputRow, overrideField, requestRecord, requestField, fallback) {
  const override = f(outputRow, overrideField);
  if (override !== null && override !== undefined && override !== "") return Number(override);
  const master = f(requestRecord, requestField);
  if (master !== null && master !== undefined && master !== "") return Number(master);
  return fallback;
}
/*__STUDIO_WORKER_END:outputEffectiveNumber__*/

export function outputEffectiveText(outputRow, overrideField, requestRecord, requestField) {
  const override = String(f(outputRow, overrideField) || "").trim();
  if (override) return override;
  return String(f(requestRecord, requestField) || "").trim();
}
/*__STUDIO_WORKER_END:outputEffectiveText__*/

export function outputWorkItemIssues(outputRow, route, effective) {
  const issues = [];

  if (!route) {
    issues.push("This platform/output pair does not yet have a proven production mapping.");
    return issues;
  }

  if (effective.video_clip_count_mode === "Exact" &&
      (!Number.isInteger(effective.video_clip_count_exact) ||
       effective.video_clip_count_exact < 1 ||
       effective.video_clip_count_exact > 60)) {
    issues.push("Exact video clip count is invalid.");
  }

  if (effective.video_clip_count_mode === "Target range" &&
      (!Number.isInteger(effective.video_clip_count_min) ||
       !Number.isInteger(effective.video_clip_count_max) ||
       effective.video_clip_count_min < 1 ||
       effective.video_clip_count_max > 60 ||
       effective.video_clip_count_min > effective.video_clip_count_max)) {
    issues.push("Video clip-count range is invalid.");
  }

  if (effective.carousel_slide_count_mode === "Exact" &&
      (!Number.isInteger(effective.carousel_slide_count_exact) ||
       effective.carousel_slide_count_exact < 1)) {
    issues.push("Exact carousel slide count is invalid.");
  }

  if (effective.carousel_slide_count_mode === "Target range" &&
      (!Number.isInteger(effective.carousel_slide_count_min) ||
       !Number.isInteger(effective.carousel_slide_count_max) ||
       effective.carousel_slide_count_min < 1 ||
       effective.carousel_slide_count_min > effective.carousel_slide_count_max)) {
    issues.push("Carousel slide-count range is invalid.");
  }

  if (effective.title_mode === "Force exact" && !effective.requested_title) {
    issues.push("Force exact title requires title text.");
  }
  if (effective.caption_mode === "Force exact" && !effective.requested_caption) {
    issues.push("Force exact caption requires caption text.");
  }
  if (effective.script_mode === "Force exact" && !effective.requested_script) {
    issues.push("Force exact script requires script text.");
  }

  return issues;
}
/*__STUDIO_WORKER_END:outputWorkItemIssues__*/

export async function buildOutputWorkItemEffective(env, outputRow, requestRecord, parentContentItem, profileDefaults, options = {}) {
  const route = studioOutputRouteSpec(outputRow);

  const videoMode = outputEffectiveChoice(
    outputRow,
    "Video_Clip_Count_Mode_Override",
    requestRecord,
    "Video_Clip_Count_Mode",
    "AI decides"
  );
  const carouselMode = outputEffectiveChoice(
    outputRow,
    "Carousel_Slide_Count_Mode_Override",
    requestRecord,
    "Carousel_Slide_Count_Mode",
    "AI decides"
  );

  const companionStory = String(f(outputRow, "Output_Type") || "").trim() === "Story";
  const effective = {
    platform: String(f(outputRow, "Platform") || "").trim(),
    output_type: String(f(outputRow, "Output_Type") || "").trim(),
    route,

    voiceover_mode: resolvedOutputTriState(
      outputRow,
      "Voiceover_Mode_Override",
      requestRecord,
      "Voiceover_Mode",
      profileDefaults.include_voiceover,
      f(parentContentItem, "Include_Voiceover")
    ),
    background_music_mode: resolvedOutputTriState(
      outputRow,
      "Background_Music_Mode_Override",
      requestRecord,
      "Background_Music_Mode",
      profileDefaults.include_background_music,
      f(parentContentItem, "Include_Background_Music")
    ),
    thumbnail_mode: studioIsFinishedPassthrough(requestRecord)
      ? "Yes"
      : resolvedThumbnailMode(
      outputRow,
      requestRecord,
      profileDefaults.include_thumbnail
    ),


    video_duration_seconds: item4ResolvedVideoDurationSeconds({
      storyTeaser: String(f(outputRow, "Output_Type") || "").trim() === "Story",
      clipCount: Number(
        outputEffectiveNumber(
          outputRow,
          "Video_Clip_Count_Exact_Override",
          requestRecord,
          "Video_Clip_Count_Exact",
          1
        )
      ) || 1,
      effective: {
        video_duration_seconds: outputEffectiveNumber(
          outputRow,
          "Video_Duration_Seconds_Override",
          requestRecord,
          "Video_Duration_Seconds",
          profileDefaults.default_duration
        ),
      },
      requestRecord,
      outputRow,
    }),
    voiceover_duration_seconds: outputEffectiveNumber(
      outputRow,
      "Voiceover_Duration_Seconds",
      requestRecord,
      "Voiceover_Duration_Seconds",
      Number(f(parentContentItem, "Voiceover_Duration_Seconds") || 0) || 0
    ),
    music_start_seconds: outputEffectiveNumber(
      outputRow,
      "Music_Start_Seconds",
      requestRecord,
      "Music_Start_Seconds",
      Number(f(parentContentItem, "Music_Start_Seconds") || 0)
    ),
    voiceover_tail_seconds: outputEffectiveNumber(
      outputRow,
      "Voiceover_Tail_Seconds_Override",
      requestRecord,
      "Voiceover_Tail_Seconds",
      Number(f(parentContentItem, "Voiceover_Tail_Seconds") || 0)
    ),

    video_clip_count_mode: videoMode,
    video_clip_count_exact: outputEffectiveNumber(
      outputRow,
      "Video_Clip_Count_Exact_Override",
      requestRecord,
      "Video_Clip_Count_Exact",
      profileDefaults.default_video_clip_count
    ),
    video_clip_count_min: outputEffectiveNumber(
      outputRow,
      "Video_Clip_Count_Min_Override",
      requestRecord,
      "Video_Clip_Count_Min",
      null
    ),
    video_clip_count_max: outputEffectiveNumber(
      outputRow,
      "Video_Clip_Count_Max_Override",
      requestRecord,
      "Video_Clip_Count_Max",
      null
    ),

    carousel_slide_count_mode: carouselMode,
    carousel_slide_count_exact: outputEffectiveNumber(
      outputRow,
      "Carousel_Slide_Count_Exact_Override",
      requestRecord,
      "Carousel_Slide_Count_Exact",
      profileDefaults.default_carousel_slide_count
    ),
    carousel_slide_count_min: outputEffectiveNumber(
      outputRow,
      "Carousel_Slide_Count_Min_Override",
      requestRecord,
      "Carousel_Slide_Count_Min",
      null
    ),
    carousel_slide_count_max: outputEffectiveNumber(
      outputRow,
      "Carousel_Slide_Count_Max_Override",
      requestRecord,
      "Carousel_Slide_Count_Max",
      null
    ),
    carousel_image_mode: outputEffectiveChoice(
      outputRow,
      "Carousel_Image_Mode_Override",
      requestRecord,
      "Carousel_Image_Mode",
      profileDefaults.default_carousel_image_mode
    ),

    title_mode: outputEffectiveChoice(outputRow, "Title_Mode_Override", requestRecord, "Title_Mode", "AI decides"),
    requested_title: outputEffectiveText(outputRow, "Requested_Title_Override", requestRecord, "Requested_Title"),
    caption_mode: outputEffectiveChoice(outputRow, "Caption_Mode_Override", requestRecord, "Caption_Mode", "AI decides"),
    requested_caption: outputEffectiveText(outputRow, "Requested_Caption_Override", requestRecord, "Requested_Caption"),
    script_mode: outputEffectiveChoice(outputRow, "Script_Mode_Override", requestRecord, "Script_Mode", "AI decides"),
    requested_script: outputEffectiveText(outputRow, "Requested_Script_Override", requestRecord, "Requested_Script"),

    output_notes: String(f(outputRow, "Output_Notes") || "").trim(),
    publish_mode: String(f(outputRow, "Publish_Mode") || "Inherit").trim() || "Inherit",
    scheduled_at: f(outputRow, "Scheduled_At") || null,
  };

  // A companion Story gets a separately measured narration at R4.
  if (companionStory) {
    effective.voiceover_duration_seconds = 0;
    effective.voiceover_tail_seconds = 0;
  }
  // Exact original narration wins over an earlier 30s request plan. Keep all
  // six approved scenes, never cut off the end of spoken audio.
  if (effective.voiceover_mode === "Yes" && !companionStory) {
    const parentSeconds = Number(f(parentContentItem, "Voiceover_Duration_Seconds") || 0);
    const validParent = Number.isFinite(parentSeconds) && parentSeconds > 0 ? parentSeconds : 0;
    effective.voiceover_duration_seconds = Math.max(
      Number(effective.voiceover_duration_seconds) || 0, validParent
    );
    if (effective.voiceover_duration_seconds > 0) {
      const tail = Math.max(0, Number(effective.voiceover_tail_seconds) || 0);
      const speechCoverage = Math.ceil((effective.voiceover_duration_seconds + tail + 0.4) * 30) / 30;
      effective.video_duration_seconds = Math.max(effective.video_duration_seconds, speechCoverage);
    }
  }
  if (studioIsAzFinishedVideo(requestRecord) && studioFinishedOriginKind(requestRecord) === "finished-video") {
    const master = item4AssetManifest(requestRecord).find(item4LooksLikeVideoAsset);
    const measured = Number(master?.duration_seconds || master?.source_duration_seconds || 0);
    if (Number.isFinite(measured) && measured > 0) effective.video_duration_seconds = measured;
    // The uploaded audio is already in the original file; no external music or narration.
    effective.voiceover_mode = "No";
    effective.background_music_mode = "No";
    effective.voiceover_duration_seconds = 0;
    effective.voiceover_tail_seconds = 0;
  }
  try {
    effective.music = await resolveStudioRenderMusic(env, outputRow, requestRecord, effective);
  } catch (error) {
    // Recover missing Platform Output identities without falsely approving or
    // rendering a silent video. Only the explicitly held recovery may defer media.
    if (options.recoveryHold !== true) throw error;
    effective.music = emptyStudioMusic();
    effective.recovery_media_issue = "Music catalog inaccessible. Select licensed music before rendering.";
  }
  const ezOrigin = String(f(requestRecord, "Production_Notes") || "").includes("origin=ez-button");
  if (ezOrigin) {
    const thumbnailOverride = String(f(outputRow, "Thumbnail_Mode_Override") || "Inherit").trim() || "Inherit";
    const thumbnailMaster = String(f(requestRecord, "Thumbnail_Mode") || "Use Profile Default").trim() || "Use Profile Default";
    if (thumbnailOverride === "No" || (thumbnailOverride === "Inherit" && thumbnailMaster === "No")) {
      effective.thumbnail_mode = "No";
    }
  }
  if (studioIsFinishedPassthrough(requestRecord)) effective.thumbnail_mode = "Yes";
  effective.issues = outputWorkItemIssues(outputRow, route, effective);
  // A missing catalog track still stops the output. A track that is present
  // but shorter than the video does not: drop the bed and continue.
  if (effective.background_music_mode === "Yes" && !String(effective.music?.url || "").trim()) {
    if (options.recoveryHold === true) effective.recovery_media_issue =
      "Music required; select a verified licensed track before rendering.";
    else effective.issues.push("Background music requested but no approved catalog URL is available.");
  } else if (effective.background_music_mode === "Yes"
      && Number(effective.video_duration_seconds || 0) > 0
      && Number(effective.music?.duration_seconds || 0) < Number(effective.video_duration_seconds || 0)) {
    effective.music_omitted_reason = "Soundtrack does not cover this video, so this output continues without background music.";
    effective.background_music_mode = "No";
    effective.music = emptyStudioMusic();
  }
  if (effective.voiceover_mode === "Yes"
      && String(f(parentContentItem, "Voiceover_Status") || "").trim() === "Generated"
      && !String(f(parentContentItem, "Voiceover_URL") || "").trim()) {
    if (options.recoveryHold === true) effective.recovery_media_issue =
      [effective.recovery_media_issue,"Voiceover URL missing; repair before rendering."].filter(Boolean).join(" ");
    else effective.issues.push("Voiceover marked Generated without a retrievable URL.");
  }
  return effective;
}
/*__STUDIO_WORKER_END:buildOutputWorkItemEffective__*/

export function copyWritableParentFields(parentContentItem) {
  const fields = {};
  const copy = (name) => {
    const value = f(parentContentItem, name);
    if (value !== null && value !== undefined && value !== "") fields[name] = value;
  };

  for (const name of [
    "Content_Profile",
    "Source_Candidate",
    "Primary_Location",
    "Neighborhood_or_Area",
    "Hook",
    "Idea_Summary",
    "Reviewer_Notes",
    "Required_Assets",
    "Suggested_Visuals",
    "Priority_Score",
    "Content_Themes",
    "Publish_Recommendation",
    "Voice",
    "Voice_ID",
    "Voice_Name",
  ]) {
    copy(name);
  }

  return fields;
}
/*__STUDIO_WORKER_END:copyWritableParentFields__*/

export async function item4ListParentCarouselSlides(env, parentId) {
  if (!/^rec[A-Za-z0-9]+$/.test(String(parentId || ""))) return [];
  // Prefer the parent Content Item's linked Carousel Slides IDs. Formula filters on
  // Deleted From Carousel were unreliable (`=0` matched nothing; concurrent cron
  // ticks also raced), which reseeded empty "Studio AI" slides forever and left
  // hundreds of links for C2 to iterate.
  try {
    const parent = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, parentId);
    const linkedIds = [...new Set((Array.isArray(f(parent, "Carousel Slides")) ? f(parent, "Carousel Slides") : [])
      .map((id) => String(id || "").trim())
      .filter((id) => /^rec[A-Za-z0-9]+$/.test(id)))];
    if (!linkedIds.length) return [];
    const rows = [];
    for (let i = 0; i < linkedIds.length; i += 40) {
      const chunk = linkedIds.slice(i, i + 40);
      rows.push(...await studioReadCarouselSlides(env, chunk, airtableFetch, "Carousel Slides"));
    }
    return rows.filter((row) => !Boolean(f(row, "Deleted From Carousel")));
  } catch (error) {
    console.warn("Studio list parent carousel slides failed", parentId, error);
    // Fail closed: never treat a list failure as "zero slides" or we reseed a storm.
    throw error;
  }
}
/*__STUDIO_WORKER_END:item4ListParentCarouselSlides__*/

export function item4StudioThemeTitle(requestRecord, parent) {
  return String(
    f(requestRecord, "Requested_Title")
    || (parent ? f(parent, "Content_Title") : "")
    || (parent ? f(parent, "Hook") : "")
    || ""
  ).trim();
}
/*__STUDIO_WORKER_END:item4StudioThemeTitle__*/

export function item4CaptionContextKey(value) {
  return String(value || "")
    .trim()
    .replace(/\.(?:jpe?g|png|gif|webp|heic|heif|mp4|mov|m4v|webm)$/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}
/*__STUDIO_WORKER_END:item4CaptionContextKey__*/

export function item4AssetCaptionForAiContext(asset, title = "") {
  const caption = String(asset?.caption || "").trim();
  if (!caption) return "";
  if (/^(?:photo|image|still|slide|clip|video)\s*(?:#|no\.?|number)?\s*\d+$/i.test(caption)) return "";
  const captionKey = item4CaptionContextKey(caption);
  if (!captionKey || captionKey === item4CaptionContextKey(title)) return "";
  const names = [asset?.name, asset?.file_name, asset?.filename, asset?.asset_name, asset?.library_asset_name]
    .map(item4CaptionContextKey)
    .filter(Boolean);
  return names.includes(captionKey) ? "" : caption;
}
/*__STUDIO_WORKER_END:item4AssetCaptionForAiContext__*/

export async function item4RequestAiSlideThemes(env, requestRecord, parent, needed) {
  if (needed < 0) return null;
  const title = item4StudioThemeTitle(requestRecord, parent);
  if (!title) return null;
  const covered = item4AssetManifest(requestRecord)
    .slice()
    .sort((a, b) => Number(a.order || 0) - Number(b.order || 0))
    .map((asset) => item4AssetCaptionForAiContext(asset, title))
    .filter(Boolean);
  // Resolve the selected profile itself. A missing lookup must never silently
  // turn an LA, NYC or Miami request into a Chicago creative package.
  const parentProfile = studioFirstLinkedId(f(parent, "Content_Profile"));
  const requestProfile = studioFirstLinkedId(f(requestRecord, "Content_Profile"));
  if (parentProfile && requestProfile && parentProfile !== requestProfile) {
    throw new Error("Creative market unavailable: parent and request profiles differ");
  }
  const profileId = parentProfile || requestProfile;
  const profile = profileId ? await airtableFetch(env, "tblNYg2QB0BmmVACy", profileId) : null;
  const marketRaw = profile ? f(profile, "Market_Name") : (!parent?.id ? f(parent, "Market_Name") : "");
  const market = (Array.isArray(marketRaw) ? String(marketRaw[0] || "") : String(marketRaw || "")).trim();
  if (!market) throw new Error("Creative market unavailable: selected profile market is required");
  const sai1Body = {
    source: "studio-ai-slide-themer",
    production_request_record_id: requestRecord.id,
    content_record_id: parent?.id || null,
    title,
    market,
    covered_text: covered.map((text, index) => `${index + 1}. ${text}`).join("\n") || "(none)",
    needed,
    total: covered.length + needed,
  };
  let parsed = null;
  {
    const { response, payload } = await item4PulsePipelineStage(env, "sai1", sai1Body, "SAI1");
    if (!response.ok) throw new Error(payload?.message || `SAI1 slide themer failed (${response.status})`);
    parsed = payload?.details?.themes || payload?.details?.run?.themes || null;
  }
  const slides = (Array.isArray(parsed?.slides) ? parsed.slides : [])
    .map((slide) => ({
      caption: String(slide?.caption || "").trim().slice(0, 120),
      imagePrompt: String(slide?.image_prompt || "").trim(),
    }))
    .filter((slide) => slide.imagePrompt);
  const themes = {
    slides,
    voiceoverScript: String(parsed?.voiceover_script || "").trim(),
    postCaption: String(parsed?.post_caption || "").trim(),
    hashtags: String(parsed?.hashtags || "").trim(),
  };
  if (needed > 0 && !slides.length) return null;
  return themes;
}
/*__STUDIO_WORKER_END:item4RequestAiSlideThemes__*/

export function item4StudioCaptionIsLocked(requestRecord) {
  return /force exact/i.test(String(f(requestRecord, "Caption_Mode") || "").trim());
}
/*__STUDIO_WORKER_END:item4StudioCaptionIsLocked__*/

export function item4StripAssetFilenameCaptionText(value) {
  const lines = String(value || "").split(/\r?\n/).map((line) => line.trim());
  return lines.filter((line) => {
    if (!line) return false;
    if (/^featuring\s*:/i.test(line)) return false;
    if (/\.(?:jpe?g|png|gif|webp|heic|heif|mp4|mov|m4v|webm)\b/i.test(line)) return false;
    if (/\b(?:photo|image|still|slide|clip|video)\s*(?:#|no\.?|number)?\s*\d+\b/i.test(line)) return false;
    return true;
  }).join("\n").trim();
}
/*__STUDIO_WORKER_END:item4StripAssetFilenameCaptionText__*/

export async function item4WriteStudioPostCaption(env, parentId, themes, parentRecord) {
  const caption = item4StripAssetFilenameCaptionText(themes?.postCaption);
  if (!parentId || !caption) return null;
  const existingParentCaption = String(f(parentRecord || {}, "Caption") || "").trim();
  if (existingParentCaption && item4StripAssetFilenameCaptionText(existingParentCaption) === existingParentCaption) return null;
  const fields = { Caption: caption };
  if (themes.hashtags && !String(f(parentRecord || {}, "Hashtags") || "").trim()) {
    fields.Hashtags = themes.hashtags;
  }
  try {
    await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, parentId, {
      method: "PATCH",
      body: JSON.stringify({ fields, typecast: true }),
    });
  } catch (error) {
    console.warn("Studio post caption write failed", parentId, error);
    return null;
  }
  // Outputs are seeded before the caption exists. Backfill blanks and replace
  // any previously leaked inventory with the newly generated AI copy.
  try {
    const outputs = await listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, {
      limit: 50,
      filterFormula: `FIND('${parentId}',ARRAYJOIN({Content_Item}))>0`,
    });
    const updates = outputs.filter((row) => {
      const current = String(f(row, "Output_Caption") || "").trim();
      return !current || item4StripAssetFilenameCaptionText(current) !== current;
    }).map((row) => ({
        id: row.id,
        fields: { Output_Caption: caption, ...(fields.Hashtags ? { Output_Hashtags: fields.Hashtags } : {}) },
      }));
    for (let i = 0; i < updates.length; i += 10) {
      await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, "", {
        method: "PATCH",
        body: JSON.stringify({ records: updates.slice(i, i + 10), typecast: true }),
      });
    }
  } catch (error) {
    console.warn("Studio post caption output backfill failed", parentId, error);
  }
  return caption;
}
/*__STUDIO_WORKER_END:item4WriteStudioPostCaption__*/

export async function item4EnsureStudioPostCaption(env, requestRecord, parentId) {
  if (!parentId || item4StudioCaptionIsLocked(requestRecord)) return null;
  const parent = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, parentId).catch(() => null);
  if (!parent) return null;
  const existingCaption = String(f(parent, "Caption") || "").trim();
  if (existingCaption && item4StripAssetFilenameCaptionText(existingCaption) === existingCaption) return null;
  let themes = null;
  try {
    themes = await item4RequestAiSlideThemes(env, requestRecord, parent, 0);
  } catch (error) {
    console.warn("Studio post caption author failed", parentId, error);
    return null;
  }
  return item4WriteStudioPostCaption(env, parentId, themes, parent);
}
/*__STUDIO_WORKER_END:item4EnsureStudioPostCaption__*/

export function item4PreProductionAiRequestedCount(record) {
  const exact = Number(f(record, "Carousel_Slide_Count_Exact") || 0);
  if (Number.isFinite(exact) && exact > 0) return Math.max(1, Math.round(exact));
  const origin = item4ParseEzOrigin(record);
  if (origin.inputKind === "single-ai") return 1;
  if (origin.aiCount) return Math.max(1, Math.round(origin.aiCount));
  return origin.inputKind === "multiple-ai" ? 5 : 1;
}
/*__STUDIO_WORKER_END:item4PreProductionAiRequestedCount__*/

export function item4PreProductionAiRatio(record) {
  const notes = String(f(record, "Production_Notes") || "");
  const contentType = String(f(record, "Master_Content_Type") || "");
  if (/ez-package=video/i.test(notes) || /vertical short video/i.test(contentType)) return "9:16";
  if (/ez-package=slides/i.test(notes) || /carousel|photo set/i.test(contentType)) return "4:5";
  return "9:16";
}
/*__STUDIO_WORKER_END:item4PreProductionAiRatio__*/

export async function item4PreProductionAiContext(env, record, profile) {
  const requested = String(f(record, "Requested_Title") || "").trim();
  let title = requested;
  let market = "";
  const ideaId = studioFirstLinkedId(f(record, "Idea_Candidate"));
  if (ideaId) {
    try {
      const idea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, ideaId);
      if (!title) title = String(f(idea, "Candidate_Title") || f(idea, "Hook") || "").trim();
      const raw = f(idea, "Market_Name");
      market = (Array.isArray(raw) ? String(raw[0] || "") : String(raw || "")).trim();
      if (!market) market = String(f(idea, "Primary_Location") || "").trim();
    } catch (error) {
      console.warn("Studio pre-production AI idea context lookup failed", ideaId, error);
    }
  }
  if (!title) title = String(f(record, "Production_Request_ID") || "Social media image set").trim();
  const profileMarket = String(f(profile, "Market_Name") || "").trim();
  if (!profileMarket) throw new Error("Creative market unavailable: selected profile market is required");
  return { title, market: profileMarket };
}
/*__STUDIO_WORKER_END:item4PreProductionAiContext__*/

export async function item4GeneratePreProductionImageBytes(env, prompt, ratio) {
  const runnerUrl = String(env.PIPELINE_RUNNER_URL || "").trim().replace(/\/+$/, "");
  if (!runnerUrl) throw new HttpError(503, "PIPELINE_RUNNER_URL is not configured");
  const secret = String(env.PIPELINE_RUNNER_SHARED_SECRET || "").trim();
  const response = await fetch(`${runnerUrl}/jobs/studio-ai-image`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { "X-Pipeline-Secret": secret } : {}),
    },
    body: JSON.stringify({ prompt, ratio, platform: "TikTok" }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new HttpError(response.status, detail.slice(0, 500) || `AI image generation failed (${response.status})`);
  }
  const type = String(response.headers.get("content-type") || "image/png").split(";")[0].trim() || "image/png";
  const bytes = await response.arrayBuffer();
  if (!bytes || bytes.byteLength < 100) throw new HttpError(502, "AI image generation returned an empty image");
  return { bytes, contentType: type };
}
/*__STUDIO_WORKER_END:item4GeneratePreProductionImageBytes__*/

export async function generateItem4PreProductionAiMaster(request, env, url, authorization, ctx = null, {automaticEzIntake=false}={}) {
  const recordId = productionRequestRecordIdFromPath(url);
  let record = await loadAuthorizedProductionRequest(env, recordId, authorization);
  const status = String(f(record, "Request_Status") || "Draft").trim();
  if (!productionRequestEditable(record)) {
    throw new HttpError(409, "AI images can only be generated while this request is editable");
  }
  const body = await request.json().catch(() => ({}));
  let automaticTarget=null;
  let automaticProfile=null;
  if(automaticEzIntake) {
    const ideaId=firstLinkedRecordId(f(record,"Idea_Candidate"));
    const idea=ideaId?await loadAuthorizedIdea(env,ideaId,authorization):null;
    const context=automaticEzMediaContext(record,idea);
    automaticProfile=context?.profileId;
    automaticTarget=context?automaticEzAiTarget(context.kind,record,body,automaticProfile):null;
    if(!automaticTarget||[url.searchParams.get("profile"),url.searchParams.get("content_profile_id")].some(id=>id!=null&&id!==automaticProfile))
      throw new HttpError(409,"AI generation must match the saved automatic EZ intake and profile");
  }
  const requestedTarget = automaticTarget || Math.round(Number(body?.target_ai_count || 0));
  const requestedAdd = Math.round(Number(body?.add_ai_count || 0));
  const promptGuidance = String(body?.prompt_guidance || "").trim().slice(0, 2000);
  // Prefer the profile the operator is currently on (UI selectedProfileId). Idea /
  // Content fallbacks only apply when the request body has no profile.
  const preferredProfileId = automaticProfile || requestedProfileId(url, body);
  let productionProfile = null;
  if (/^rec[A-Za-z0-9]+$/.test(String(preferredProfileId || "").trim())) {
    productionProfile = await resolveWorkingContentProfile(env, authorization, preferredProfileId).catch(() => null);
  }
  if (!productionProfile?.id) {
    productionProfile = await item4ProductionProfileRecord(env, record, preferredProfileId)
      || await resolveWorkingContentProfile(env, authorization, preferredProfileId || null);
  }
  if (!productionProfile?.id || (automaticProfile && productionProfile.id!==automaticProfile)) {
    throw new HttpError(409, "This Production Request does not have a verified Content Profile");
  }
  const explicitAiAdd = (Number.isFinite(requestedTarget) && requestedTarget > 0)
    || (Number.isFinite(requestedAdd) && requestedAdd > 0);
  if (String(f(record, "Carousel_Image_Mode") || "").trim() !== "Make AI Generated" && !explicitAiAdd) {
    throw new HttpError(409, "This request is not configured for automatic AI image generation");
  }
  if (!env.STUDIO_MEDIA) throw new HttpError(503, "Studio media storage is not configured");

  const reset = Boolean(body?.reset);
  let assets = item4AssetManifest(record);
  if (reset) {
    const keep = [];
    for (const asset of assets) {
      if (/^studio_ai_preproduction$/i.test(String(asset?.source || ""))) {
        const key = String(asset?.r2_key || "").trim();
        if (key) {
          try { await env.STUDIO_MEDIA.delete(key); } catch (error) {
            console.warn("Studio pre-production AI reset R2 cleanup failed", key, error);
          }
        }
      } else {
        keep.push(asset);
      }
    }
    assets = keep.map((asset, index) => ({ ...asset, order: index + 1 }));
    record = await item4UpdateRequestState(env, recordId, {
      Studio_Master_Assets_JSON: JSON.stringify(assets),
      Studio_Master_Asset_Count: assets.length,
      Studio_Master_Asset_Status: assets.length ? "Ready" : "None",
      Studio_Variant_Status: "None",
      Studio_Variant_Manifest_JSON: null,
      Studio_Variant_Updated_At: null,
      Studio_Variant_Error: null,
      Studio_Item4_State: assets.length ? "Assets Ready" : "Draft",
    });
  }

  const origin = item4ParseEzOrigin(record);
  const requestedTotal = item4PreProductionAiRequestedCount(record);
  const manualCount = assets.filter((asset) => !/^studio_ai/i.test(String(asset?.source || ""))).length;
  const generated = assets.filter((asset) => /^studio_ai/i.test(String(asset?.source || "")));
  // Six 9:16 distribution outputs are not six requests for generated images.
  // A video package with an existing user/source master must never silently
  // call image generation. Operators can still explicitly Add AI images.
  const videoPackage = /ez-package=video/i.test(String(f(record, "Production_Notes") || ""))
    || /vertical short video/i.test(String(f(record, "Master_Content_Type") || ""));
  if (!explicitAiAdd && !reset && videoPackage && manualCount > 0
      && origin.inputKind !== "mixed" && !origin.aiCount) {
    return respond(request, env, {
      ok: true, completed: true, reused_source_master: true,
      requested_count: 0, generated_count: generated.length,
      assets, production_request: mapProductionRequest(record),
      message: "Existing source master reused; no AI frames needed for 9:16 video outputs.",
    });
  }
  const desiredAiCount = Number.isFinite(requestedTarget) && requestedTarget > 0
    ? requestedTarget
    : Number.isFinite(requestedAdd) && requestedAdd > 0
      ? generated.length + requestedAdd
      : origin.inputKind === "mixed" && origin.aiCount
        ? origin.aiCount
        : Math.max(0, requestedTotal - manualCount);
  if (generated.length >= desiredAiCount) {
    return respond(request, env, {
      ok: true,
      completed: true,
      requested_count: desiredAiCount,
      generated_count: generated.length,
      assets,
      production_request: mapProductionRequest(record),
    });
  }

  const context = await item4PreProductionAiContext(env, record, productionProfile);
  const requestedAssetBase = String(body?.asset_name_base || "").trim();
  const normalizedAssetBase = normalizeLibraryBatchBase(requestedAssetBase || context.title || "Studio AI");
  if (!normalizedAssetBase.ok) throw new HttpError(400, normalizedAssetBase.error);
  const assetBase = normalizedAssetBase.name;
  const profileScope = mediaAssetProfileScopeFormula(productionProfile.id, {
    crossScope: false,
    includeUnscoped: false,
    profileName: f(productionProfile, "Profile_Name") || "",
  });
  const catalogNames = await listLibraryBatchExistingNames(env, assetBase, profileScope, {
    profileId: productionProfile.id,
  });
  const manifestNames = assets
    .map((asset) => String(asset?.library_asset_name || asset?.name || "").trim())
    .filter(Boolean);
  // Preserve the operator's trailing number (e.g. "Field Museum 9") on the
  // first AI image. Subsequent AI images advance that number, without adding
  // a second suffix; unnumbered bases retain catalog sequence allocation.
  const allocatedNames = allocateLibraryUploadNames(
    requestedAssetBase || context.title || "Studio AI",
    1,
    [...catalogNames, ...manifestNames],
  );
  const assetName = allocatedNames[0];
  if (!assetName) throw new HttpError(500, "Could not allocate the next Asset Manager name for this AI image");

  const pseudoParent = { fields: { Content_Title: context.title, Hook: context.title, Market_Name: context.market } };
  // An explicit user image prompt is authoritative: do not spend another
  // model call on slide themes that the prompt will override anyway.
  let themes = null;
  if (!promptGuidance) {
    try {
      themes = await item4RequestAiSlideThemes(env, record, pseudoParent, 1);
    } catch (error) {
      console.warn("Studio pre-production AI theme generation failed", recordId, error);
    }
  }
  const nextIndex = generated.length + 1;
  const caption = String(themes?.slides?.[0]?.caption || "").trim();
  const themedPrompt = String(themes?.slides?.[0]?.imagePrompt || "").trim();
  const prompt = promptGuidance
    ? [
        `Primary user direction: ${promptGuidance}`,
        `Context: this image supports ${context.market} social content titled "${context.title}".`,
        `Create image ${nextIndex} of ${desiredAiCount}; when generating multiple images, vary the composition while following the same user direction.`,
        themedPrompt ? `Studio suggestion, secondary to the user's direction: ${themedPrompt}` : "",
        "Follow the user's requested subject and style. No logos, watermarks, or UI. Avoid burned-in text unless the user explicitly asks for it.",
      ].filter(Boolean).join(" ")
    : themedPrompt || [
        `Photorealistic ${context.market} travel/social media photograph for "${context.title}".`,
        `Create image ${nextIndex} of ${desiredAiCount} as a distinct complementary scene.`,
        "Natural camera, realistic light and textures. No logos, watermarks, UI, or burned-in text.",
      ].join(" ");
  const ratio = item4PreProductionAiRatio(record);
  const image = await item4GeneratePreProductionImageBytes(env, prompt, ratio);

  // Image generation is slow enough that the operator can delete an AI master
  // while this request is in flight. Re-read the manifest before committing.
  // A delete stamps ez-ai-auto=off; if an asset disappeared since this request
  // started, the delete wins and this generated image is discarded.
  const latestBeforeAiCommit = automaticEzIntake
    ? await loadAuthorizedProductionRequest(env,recordId,authorization)
    : await airtableFetch(env, PRODUCTION_REQUEST_TABLE, recordId).catch(() => record);
  if(automaticEzIntake) {
    const ideaId=firstLinkedRecordId(f(latestBeforeAiCommit,"Idea_Candidate"));
    const idea=ideaId?await loadAuthorizedIdea(env,ideaId,authorization):null;
    const context=automaticEzMediaContext(latestBeforeAiCommit,idea);
    if(!context||context.profileId!==automaticProfile||
       automaticEzAiTarget(context.kind,latestBeforeAiCommit,body,automaticProfile)!==automaticTarget||
       JSON.stringify(item4AssetManifest(latestBeforeAiCommit))!==JSON.stringify(assets))
      throw new HttpError(409,"Automatic EZ intake changed during AI generation; no generated asset was committed");
  }
  const latestBeforeAiAssets = item4AssetManifest(latestBeforeAiCommit);
  const originalAssetIds = new Set(assets.map((asset) => String(asset?.id || "")).filter(Boolean));
  const latestAssetIds = new Set(latestBeforeAiAssets.map((asset) => String(asset?.id || "")).filter(Boolean));
  const aiDeleteDuringGeneration = /ez-ai-auto=off/i.test(String(f(latestBeforeAiCommit, "Production_Notes") || ""))
    && [...originalAssetIds].some((id) => !latestAssetIds.has(id));
  if (aiDeleteDuringGeneration) {
    return respond(request, env, {
      ok: true,
      completed: true,
      cancelled: true,
      requested_count: desiredAiCount,
      generated_count: latestBeforeAiAssets.filter((asset) => /^studio_ai/i.test(String(asset?.source || ""))).length,
      assets: latestBeforeAiAssets,
      production_request: mapProductionRequest(latestBeforeAiCommit),
      message: "AI generation stopped because an image was deleted.",
    });
  }

  const stamp = `${Date.now().toString(36)}${secureProductionIdSuffix(5)}`;
  const id = `aipre${stamp}`;
  const name = `${assetName}.png`;
  const key = `studio/master-assets/${recordId}/${id}-${item4SafeFileName(name)}`;
  await env.STUDIO_MEDIA.put(key, image.bytes, {
    httpMetadata: { contentType: image.contentType },
    customMetadata: { productionRequestId: recordId, assetId: id, source: "studio_ai_preproduction" },
  });
  const nextAssets = [...assets, {
    id,
    order: assets.length + 1,
    name,
    mime_type: image.contentType,
    source_format: "PNG",
    browser_preview_compatible: true,
    size_bytes: Number(image.bytes.byteLength || 0),
    focal_point: "center",
    r2_key: key,
    url: `${ITEM4_MEDIA_PUBLIC_BASE}/${key}`,
    uploaded_at: new Date().toISOString(),
    source: "studio_ai_preproduction",
    library_asset_name: assetName,
    content_profile_id: productionProfile.id,
    caption_mode: "ai",
    caption,
    ai_prompt: prompt,
  }];

  record = await item4UpdateRequestState(env, recordId, {
    Studio_Master_Assets_JSON: JSON.stringify(nextAssets),
    Studio_Master_Asset_Count: nextAssets.length,
    Studio_Master_Asset_Status: "Uploading",
    Studio_Variant_Status: "None",
    Studio_Variant_Manifest_JSON: null,
    Studio_Variant_Updated_At: null,
    Studio_Variant_Error: null,
    Studio_Item4_State: "Assets Ready",
  });

  let queued = [];
  try {
    queued = await item4UpsertMasterQueue(env, recordId, nextAssets);
  } catch (error) {
    console.warn("Studio pre-production AI master queue deferred", recordId, error);
  }
  if (queued.length && ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil((async () => {
      try {
        await item4DrainVariantWorker(
          env,
          recordId,
          Math.min(8, Math.max(2, queued.length + 2)),
          { maxMs: ITEM4_DRAIN_POST_BUDGET_MS }
        );
        await item4ReconcileMasterAuthority(env, recordId);
      } catch (error) {
        console.warn("Studio pre-production AI master preservation continued in background", recordId, error);
      }
    })());
  }

  const generatedNow = nextAssets.filter((asset) => /^studio_ai/i.test(String(asset?.source || ""))).length;
  return respond(request, env, {
    ok: true,
    completed: generatedNow >= desiredAiCount,
    requested_count: desiredAiCount,
    generated_count: generatedNow,
    assets: nextAssets,
    production_request: mapProductionRequest(record),
    content_profile_id: productionProfile.id,
    content_profile_name: String(f(productionProfile, "Profile_Name") || "").trim() || null,
    asset_name: assetName,
    asset_name_base: assetBase,
    message: generatedNow >= desiredAiCount
      ? `${generatedNow} AI image${generatedNow === 1 ? "" : "s"} ready.`
      : `${generatedNow} of ${desiredAiCount} AI images ready.`,
  });
}
/*__STUDIO_WORKER_END:generateItem4PreProductionAiMaster__*/

export async function item4SeedAiCarouselSlides(env, parentId, requestRecord, needed, targetTotal = null) {
  if (!parentId || needed < 1) return [];
  const existing = await item4ListParentCarouselSlides(env, parentId);
  const live = (existing || []).filter((row) => !Boolean(f(row, "Deleted From Carousel")));
  const assets = item4AssetManifest(requestRecord);
  // A live slide covers an AI slot if it is still empty (waiting on C2) OR it has an
  // image that has not been ingested as a master yet. Counting only empties made the
  // Worker reseed a new empty every time C2 wrote the first image URL.
  const coversAiSlot = (row) => {
    const url = item4SlideImageUrl(row);
    if (!url) return true;
    return !assets.some((asset) => String(asset?.carousel_slide_id || "") === String(row.id || ""));
  };
  const covering = live.filter(coversAiSlot);
  const emptyBudget = Math.max(needed, Number.isFinite(targetTotal) && targetTotal > 0
    ? Math.max(0, targetTotal - (live.length - covering.length))
    : needed);
  if (covering.length > emptyBudget) {
    const coveringNewestFirst = covering
      .slice()
      .sort((a, b) => String(b.createdTime || "").localeCompare(String(a.createdTime || "")));
    const surplus = covering.length - emptyBudget;
    for (const row of coveringNewestFirst.slice(0, Math.min(surplus, 100))) {
      try {
        await airtableFetch(env, "Carousel Slides", row.id, {
          method: "PATCH",
          body: JSON.stringify({
            fields: {
              "Deleted From Carousel": true,
              "AI Prompt": "",
              "Content Item": [],
            },
            typecast: true,
          }),
        });
      } catch (error) {
        console.warn("Studio AI surplus slide cleanup failed", row.id, error);
      }
    }
    try {
      const keepIds = coveringNewestFirst.slice(surplus).map((row) => row.id)
        .concat(live.filter((row) => !coversAiSlot(row)).map((row) => row.id));
      const uniqueKeep = [...new Set(keepIds.filter(Boolean))];
      await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, parentId, {
        method: "PATCH",
        body: JSON.stringify({ fields: { "Carousel Slides": uniqueKeep }, typecast: true }),
      });
    } catch (error) {
      console.warn("Studio AI parent slide pin failed", parentId, error);
    }
  }
  const afterLive = (await item4ListParentCarouselSlides(env, parentId))
    .filter((row) => !Boolean(f(row, "Deleted From Carousel")));
  const coveringAfter = afterLive.filter(coversAiSlot).length;
  const missing = Math.max(0, needed - coveringAfter);
  if (!missing) return afterLive;
  const parentRecord = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, parentId).catch(() => null);
  let themes = null;
  try {
    themes = await item4RequestAiSlideThemes(env, requestRecord, parentRecord, missing);
  } catch (error) {
    throw new Error(`Studio AI slide themer failed: ${error.message || error}`);
  }
  if (!themes || themes.slides.length < missing) throw new Error("Studio AI slide themes incomplete; no substitute images created");
  const title = item4StudioThemeTitle(requestRecord, parentRecord)
    || String(f(requestRecord, "Production_Request_ID") || "Chicago").trim();
  const caption = String(f(requestRecord, "Requested_Caption") || "").trim();
  const narration = String(f(requestRecord, "Voiceover_Mode") || "").trim() === "Yes"
    ? await phase6ResolveNarrationVoice(env, {fields: {Content_Item: [parentId]}}, parentRecord)
    : {voice_id: null, voice_name: null};
  const created = [];
  for (let i = 0; i < missing; i += 1) {
    const n = afterLive.length + created.length + 1;
    const theme = themes?.slides?.[i] || null;
    const prompt = theme.imagePrompt;
    const fields = {
      "Slide Name": theme?.caption || `Studio AI ${n}`,
      "Slide Number": n,
      "Current Order": n,
      "AI Prompt": prompt,
      "Image Generation Mode": "Make AI Generated",
      "Image Source": "Make AI Generated",
      "Content Item": [parentId],
      Slide_Voice_ID: narration.voice_id || null,
      Slide_Voice_Name: narration.voice_name || null,
    };
    if (theme?.caption) fields.Studio_Slide_Caption = theme.caption;
    const row = await airtableFetch(env, "Carousel Slides", "", {
      method: "POST",
      body: JSON.stringify({ fields, typecast: true }),
    });
    created.push(row);
  }

  // The narration has to name every slide, so it can only be written once the AI
  // slots are themed. Never overwrite a voiceover that has already been spoken.
  if (themes?.voiceoverScript && !String(f(parentRecord || {}, "Voiceover_URL") || "").trim()) {
    try {
      await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, parentId, {
        method: "PATCH",
        body: JSON.stringify({
          fields: { Voiceover_Script: themes.voiceoverScript, Script_Status: "Generated" },
          typecast: true,
        }),
      });
    } catch (error) {
      console.warn("Studio AI narration write failed", parentId, error);
    }
  }
  if (!item4StudioCaptionIsLocked(requestRecord)) {
    await item4WriteStudioPostCaption(env, parentId, themes, parentRecord);
  }
  if (created.length) {
    try {
      const pinIds = [...afterLive, ...created]
        .filter((row) => !Boolean(f(row, "Deleted From Carousel")))
        .map((row) => row.id)
        .filter(Boolean);
      await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, parentId, {
        method: "PATCH",
        body: JSON.stringify({ fields: { "Carousel Slides": pinIds }, typecast: true }),
      });
    } catch (error) {
      console.warn("Studio AI parent slide pin after seed failed", parentId, error);
    }
  }
  return [...afterLive, ...created];
}
/*__STUDIO_WORKER_END:item4SeedAiCarouselSlides__*/

export async function item4IngestAiSlideAsMaster(env, requestRecord, slide) {
  const url = item4SlideImageUrl(slide);
  if (!url || !env.STUDIO_MEDIA) return null;
  const slideId = String(slide.id || "").trim();
  const assets = item4AssetManifest(requestRecord);
  if (assets.some((asset) => String(asset?.carousel_slide_id || "") === slideId)) return requestRecord;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`AI image download failed (${response.status})`);
  const buffer = await response.arrayBuffer();
  const id = `ai${slideId.replace(/^rec/, "").slice(0, 16)}`;
  const name = `studio-ai-${assets.length + 1}.jpg`;
  const key = `studio/master-assets/${requestRecord.id}/${id}-${item4SafeFileName(name)}`;
  const mime = String(response.headers.get("content-type") || "image/jpeg").split(";")[0].trim() || "image/jpeg";
  await env.STUDIO_MEDIA.put(key, buffer, {
    httpMetadata: { contentType: mime },
    customMetadata: { productionRequestId: requestRecord.id, assetId: id, carouselSlideId: slideId },
  });
  const productionProfile = await item4ProductionProfileRecord(env, requestRecord).catch(() => null);
  const profileId = String(productionProfile?.id || "").trim();
  const nextAssets = [...assets, {
    id,
    order: assets.length + 1,
    name,
    mime_type: mime,
    source_format: "JPG",
    browser_preview_compatible: true,
    size_bytes: Number(buffer.byteLength || 0),
    focal_point: "center",
    r2_key: key,
    url: `${ITEM4_MEDIA_PUBLIC_BASE}/${key}`,
    uploaded_at: new Date().toISOString(),
    source: "studio_ai",
    carousel_slide_id: slideId,
    caption_mode: "ai",
    ...(profileId ? { content_profile_id: profileId } : {}),
    // Carry the themed caption across so Remotion burns in the thing this photo
    // actually depicts. Without it the overlay is skipped entirely.
    caption: String(f(slide, "Studio_Slide_Caption") || "").trim(),
  }];
  return item4UpdateRequestState(env, requestRecord.id, {
    Studio_Master_Assets_JSON: JSON.stringify(nextAssets),
    Studio_Master_Asset_Count: nextAssets.length,
    Studio_Master_Asset_Status: "Uploading",
    Studio_Variant_Status: "None",
    Studio_Variant_Manifest_JSON: null,
    Studio_Item4_State: "Assets Ready",
  });
}
/*__STUDIO_WORKER_END:item4IngestAiSlideAsMaster__*/

export async function item4EnsureVariantQueueForReadyMasters(env, record) {
  const plan = item4ParseJson(f(record, "Studio_Output_Plan_JSON"), null);
  if (!plan) return record;
  const assets = item4AssetManifest(record);
  if (!assets.length) return record;
  const authoritative = assets.filter((asset) =>
    String(asset?.google_drive_file_id || "").trim() && String(asset?.media_asset_record_id || "").trim()
  );
  if (authoritative.length !== assets.length) return record;
  const ratios = item4RequiredRatios(plan);
  const expectedIds = assets.flatMap((asset) =>
    ratios.map((ratio) => item4QueueTransferId(record.id, asset.id, ratio, asset))
  );
  const existing = await item4VariantQueueRows(env, record.id);
  const present = new Set(existing.map((row) => String(f(row, "Transfer_ID") || "").trim()));
  if (expectedIds.every((id) => present.has(id))) return record;
  const outputRows = await outputRowsForProductionRequest(env, record.id);
  await item4UpsertVariantQueue(env, record.id, assets, ratios, outputRows, plan);
  const reconciled = await item4ReconcileVariants(env, record.id);
  return reconciled?.record || record;
}
/*__STUDIO_WORKER_END:item4EnsureVariantQueueForReadyMasters__*/

export async function item4EnsureAiSourceMasters(env, requestRecord, parent) {
  const assets = item4AssetManifest(requestRecord);
  const expected = item4EffectivePhotoCount(requestRecord, assets);
  const needed = Math.max(0, expected - assets.length);
  if (!needed) {
    // Pre-production AI masters are reviewable from R2 before approval. Once production
    // starts, make sure any R2-only masters enter the authoritative Drive/Media Asset path.
    try {
      await item4UpsertMasterQueue(env, requestRecord.id, assets);
    } catch (error) {
      console.warn("Studio pre-production AI master queue deferred", error);
    }
    // Masters are present but may still be Drive Uploaded / not Ready.
    try {
      const reconciled = await item4ReconcileMasterAuthority(env, requestRecord.id, requestRecord);
      let settled = reconciled.record || requestRecord;
      try {
        settled = await item4EnsureVariantQueueForReadyMasters(env, settled);
      } catch (error) {
        console.warn("Studio AI variant queue backfill failed", error);
      }
      return {
        requestRecord: settled,
        needed: 0,
        waiting: Math.max(0, expected - item4AssetManifest(settled).length),
      };
    } catch (error) {
      console.warn("Studio AI master reconcile failed", error);
      return { requestRecord, needed: 0, waiting: 0 };
    }
  }
  const parentId = parent?.id || studioFirstLinkedId(f(requestRecord, "Promoted_Content_Item"));
  let slides = parentId ? await item4ListParentCarouselSlides(env, parentId) : [];
  const imagedCount = slides.filter((slide) => item4SlideImageUrl(slide)).length;
  if (parentId && imagedCount < expected) {
    try {
      await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, parentId, {
        method: "PATCH",
        body: JSON.stringify({
          fields: {
            Carousel_Image_Mode: "Make AI Generated",
            Carousel_Slide_Count: expected,
            Requested_Carousel_Slide_Count_Mode: "Exact",
          },
          typecast: true,
        }),
      });
    } catch (error) {
      console.warn("Studio AI carousel arm failed", error);
    }
    await item4SeedAiCarouselSlides(env, parentId, requestRecord, needed, expected);
    slides = await item4ListParentCarouselSlides(env, parentId);
  }
  let current = requestRecord;
  for (const slide of slides) {
    if (item4AssetManifest(current).length >= expected) break;
    if (!item4SlideImageUrl(slide)) continue;
    if (item4AssetManifest(current).some((asset) => String(asset?.carousel_slide_id || "") === slide.id)) continue;
    try {
      current = await item4IngestAiSlideAsMaster(env, current, slide) || current;
    } catch (error) {
      console.warn("Studio AI master ingest failed", slide.id, error);
    }
  }
  const after = item4AssetManifest(current);
  if (after.length > assets.length) {
    try { await item4UpsertMasterQueue(env, current.id, after); } catch (error) {
      console.warn("Studio AI master queue failed", error);
    }
    try {
      const plan = item4ParseJson(f(current, "Studio_Output_Plan_JSON"), null);
      if (plan) {
        const outputRows = await outputRowsForProductionRequest(env, current.id);
        await item4UpsertVariantQueue(env, current.id, after, item4RequiredRatios(plan), outputRows, plan);
      }
    } catch (error) {
      console.warn("Studio AI variant queue failed", error);
    }
  }
  // Drive Uploaded AI masters need Worker reconciliation even when SMV1 has no
  // Pending rows left — otherwise Master status stays Uploading forever.
  try {
    const reconciled = await item4ReconcileMasterAuthority(env, current.id, current);
    current = reconciled.record || current;
  } catch (error) {
    console.warn("Studio AI master reconcile failed", error);
  }
  try {
    current = await item4EnsureVariantQueueForReadyMasters(env, current);
  } catch (error) {
    console.warn("Studio AI variant queue backfill failed", error);
  }
  return { requestRecord: current, needed, waiting: Math.max(0, expected - item4AssetManifest(current).length) };
}
/*__STUDIO_WORKER_END:item4EnsureAiSourceMasters__*/

export function item4PublicCdnUrl(value) {
  const url = String(value || "").trim();
  return url.startsWith("https://media.chicagoshining.com/") ? url : "";
}
/*__STUDIO_WORKER_END:item4PublicCdnUrl__*/

export function item4MasterForSource(masters, source) {
  const sourceId = String(source?.id || "").trim();
  const mediaId = String(source?.media_asset_record_id || "").trim();
  return (Array.isArray(masters) ? masters : []).find((master) =>
    (sourceId && String(master?.id || "").trim() === sourceId)
    || (mediaId && String(master?.media_asset_record_id || "").trim() === mediaId)
  ) || null;
}
/*__STUDIO_WORKER_END:item4MasterForSource__*/

export function item4NormalizeAspectRatioKey(ratio) {
  return String(ratio || "").trim().toLowerCase().replace(/\s+/g, "").replace(/x/g, ":");
}
/*__STUDIO_WORKER_END:item4NormalizeAspectRatioKey__*/

export function item4VariantLooksRenderable(variant) {
  if (!variant || typeof variant !== "object") return false;
  const url = String(
    variant.preview_url
    || studioClipPublicCdnUrl(variant.google_drive_url || variant.google_drive_file_id)
    || ""
  ).trim();
  const mediaAssetId = String(variant.media_asset_record_id || variant.media_asset_record_id || "").trim();
  return Boolean(url) && /^rec[A-Za-z0-9]+$/.test(mediaAssetId);
}
/*__STUDIO_WORKER_END:item4VariantLooksRenderable__*/

export function item4PickSourceVariantForRatio(source, requestedRatio, options = {}) {
  const allowFallback = options.allowFallback !== false;
  const variants = source?.variants && typeof source.variants === "object" ? source.variants : {};
  const wanted = item4NormalizeAspectRatioKey(requestedRatio);
  const aliases = {
    "9:16": ["9:16", "9x16", "9X16"],
    "16:9": ["16:9", "16x9", "16X9"],
    "4:5": ["4:5", "4x5", "4X5"],
    "1:1": ["1:1", "1x1", "1X1"],
  };
  const tryKeys = (keys) => {
    for (const key of keys || []) {
      if (item4VariantLooksRenderable(variants[key])) {
        return { variant: variants[key], ratio: key, fallback: item4NormalizeAspectRatioKey(key) !== wanted };
      }
      const match = Object.keys(variants).find((existing) => item4NormalizeAspectRatioKey(existing) === item4NormalizeAspectRatioKey(key));
      if (match && item4VariantLooksRenderable(variants[match])) {
        return { variant: variants[match], ratio: match, fallback: item4NormalizeAspectRatioKey(match) !== wanted };
      }
    }
    return null;
  };
  const exact = tryKeys(aliases[wanted] || [requestedRatio, wanted]);
  if (exact) return exact;
  if (!allowFallback) return null;
  const fallbackOrder = wanted === "9:16"
    ? ["4:5", "1:1", "16:9"]
    : wanted === "16:9"
      ? ["1:1", "4:5", "9:16"]
      : ["9:16", "16:9", "1:1", "4:5"];
  for (const next of fallbackOrder) {
    const hit = tryKeys(aliases[next] || [next]);
    if (hit) return { ...hit, fallback: true };
  }
  for (const [key, variant] of Object.entries(variants)) {
    if (item4VariantLooksRenderable(variant)) return { variant, ratio: key, fallback: true };
  }
  return null;
}
/*__STUDIO_WORKER_END:item4PickSourceVariantForRatio__*/

export function item4FinishedSourcePackageForOutput(requestRecord, outputRow, effective, parentContentItem = null) {
  const kind = studioFinishedOriginKind(requestRecord);
  if (!kind) return null;
  const masters = item4AssetManifest(requestRecord);
  if (!masters.length) return null;
  const platform = String(f(outputRow, "Platform") || effective?.platform || "").trim();
  const outputType = String(
    f(outputRow, "Output_Type")
    || f(outputRow, "Studio_Output_Type")
    || effective?.output_type
    || ""
  ).trim();
  const plan = item4ParseJson(f(requestRecord, "Studio_Output_Plan_JSON"), null);
  const planItem = (Array.isArray(plan?.items) ? plan.items : []).find((item) =>
    item4BridgePlanKey(item?.platform, item?.output_type) === item4BridgePlanKey(platform, outputType)
  ) || {};
  let ratio = String(planItem.aspect_ratio || f(outputRow, "Aspect_Ratio") || "").trim();
  let chosen = masters;
  if (kind === "finished-video") {
    ratio = ratio || "9:16";
    const video = masters.find(item4LooksLikeVideoAsset) || masters[0];
    chosen = [video];
  } else {
    ratio = ratio || (masters.length === 1 ? "4:5" : "1:1");
    const photos = masters.filter((asset) => !item4LooksLikeVideoAsset(asset));
    chosen = photos.length ? photos : masters;
  }
  // Legacy non-Home Stories retain their existing teaser contract. Home AZ uses the original for every destination.
  if (kind === "finished-video" && studioAzIsStory(outputType) && !studioIsAzFinishedVideo(requestRecord)) {
    const master = chosen[0];
    const url = item4FinishedMasterPlayUrl(master, requestRecord);
    if (!url) return null;
    const audioFlags = finishedStoryTeaserClipFlags();
    const frames = Math.max(1, Math.round(FINISHED_STORY_TEASER_SECONDS * 30));
    const sourceDuration = Number(master?.duration_seconds || master?.source_duration_seconds || 0) || FINISHED_STORY_TEASER_SECONDS;
    const clip = {
      id: "finished-story-teaser-1",
      order: Number(master?.order || 1),
      media_asset_record_id: String(master?.media_asset_record_id || "").trim(),
      source_asset_id: String(master?.id || "").trim() || null,
      asset_name: String(master?.name || "finished-story.mp4"),
      google_drive_url: String(master?.google_drive_url || "").trim() || null,
      url,
      src: url,
      startFrame: 0,
      durationFrames: frames,
      motionStyle: "none",
      fitMode: null,
      media_kind: "video",
      mediaKind: "video",
      in_seconds: 0,
      out_seconds: FINISHED_STORY_TEASER_SECONDS,
      inSeconds: 0,
      outSeconds: FINISHED_STORY_TEASER_SECONDS,
      startFromSeconds: 0,
      sourceDurationSeconds: sourceDuration,
      source_duration_seconds: sourceDuration,
      sourceInSeconds: 0,
      sourceOutSeconds: Math.min(sourceDuration, FINISHED_STORY_TEASER_SECONDS),
      source: "finished_story_teaser",
      aspect_ratio: ratio,
      google_drive_file_id: String(master?.google_drive_file_id || "").trim() || null,
      overlay: undefined,
      caption: "",
      ...audioFlags,
    };
    const filename = `studio-${String(f(requestRecord, "Production_Request_ID") || requestRecord.id)}-${platform.toLowerCase() || "platform"}-story-teaser.mp4`;
    const clipList = [{
      id: clip.id,
      order: clip.order,
      mediaAssetRecordId: clip.media_asset_record_id || null,
      assetName: clip.asset_name,
      url: clip.url,
      src: clip.src,
      startFrame: 0,
      durationFrames: frames,
      motionStyle: "none",
      fitMode: null,
      mediaKind: "video",
      media_kind: "video",
      googleDriveFileId: clip.google_drive_file_id || null,
      inSeconds: 0,
      outSeconds: FINISHED_STORY_TEASER_SECONDS,
      startFromSeconds: 0,
      sourceDurationSeconds: sourceDuration,
      sourceInSeconds: 0,
      sourceOutSeconds: Math.min(sourceDuration, FINISHED_STORY_TEASER_SECONDS),
      overlay: null,
      caption: "",
      ...audioFlags,
    }];
    const selected = {
      schema_version: "studio.source-selection.2",
      authority: "studio_finished_story_teaser",
      production_request_record_id: requestRecord.id,
      platform,
      output_type: outputType,
      aspect_ratio: ratio,
      selection_status: "Selected",
      selected_clips: [clip],
      fps: 30,
      target_total_frames: frames,
      render_prep: {
        render_status: "Ready for Render",
        composition_id: "ChicagoShiningPhotoSequence",
        output_filename: filename,
        render_total_frames: frames,
        render_clip_list_json: JSON.stringify(clipList),
      },
    };
    return {
      status: "Ready",
      ratio,
      clips: [clip],
      clip_count: 1,
      total_frames: frames,
      composition_id: "ChicagoShiningPhotoSequence",
      output_filename: filename,
      selected_assets_json: JSON.stringify(selected),
      render_clip_list_json: JSON.stringify(clipList),
      native: false,
      finished: false,
      finished_kind: kind,
      story: true,
      story_teaser: true,
    };
  }
  const clips = [];
  for (let index = 0; index < chosen.length; index += 1) {
    const master = chosen[index];
    const url = item4FinishedMasterPlayUrl(master, requestRecord);
    if (!url) return null;
    clips.push({
      id: `finished-source-${index + 1}`,
      order: Number(master?.order || index + 1),
      media_asset_record_id: String(master?.media_asset_record_id || "").trim(),
      source_asset_id: String(master?.id || "").trim() || null,
      asset_name: String(master?.name || `finished-${index + 1}`),
      google_drive_url: String(master?.google_drive_url || "").trim() || null,
      url,
      src: url,
      startFrame: 0,
      durationFrames: 1,
      motionStyle: "none",
      source: "finished_passthrough",
      aspect_ratio: ratio,
      google_drive_file_id: String(master?.google_drive_file_id || "").trim() || null,
      overlay: undefined,
      caption: "",
    });
  }
  if (!clips.length) return null;
  const native = kind !== "finished-video";
  const selected = {
    schema_version: "studio.source-selection.2",
    authority: "studio_finished_passthrough",
    production_request_record_id: requestRecord.id,
    platform,
    output_type: outputType,
    aspect_ratio: ratio,
    selection_status: "Selected",
    selected_clips: clips,
    fps: 30,
    target_total_frames: 1,
    render_prep: {
      render_status: kind === "finished-video" ? "Rendered" : "Native Photo Route",
      composition_id: null,
      output_filename: null,
      render_total_frames: 1,
      render_clip_list_json: "[]",
    },
  };
  return {
    status: "Ready",
    ratio,
    clips,
    clip_count: clips.length,
    total_frames: 1,
    composition_id: null,
    output_filename: null,
    selected_assets_json: JSON.stringify(selected),
    render_clip_list_json: JSON.stringify(clips.map((clip) => ({
      id: clip.id,
      order: clip.order,
      mediaAssetRecordId: clip.media_asset_record_id || null,
      assetName: clip.asset_name,
      url: clip.url,
      src: clip.src,
      startFrame: 0,
      durationFrames: 1,
      motionStyle: "none",
      overlay: null,
      caption: "",
    }))),
    native,
    finished: true,
    finished_kind: kind,
  };
}
/*__STUDIO_WORKER_END:item4FinishedSourcePackageForOutput__*/

export function item4StudioSourcePackageForOutput(requestRecord, outputRow, effective, parentContentItem = null) {
  const finished = item4FinishedSourcePackageForOutput(requestRecord, outputRow, effective, parentContentItem);
  if (finished) return finished;
  if (String(f(requestRecord, "Studio_Variant_Status") || "").trim() !== "Ready") return null;
  const plan = item4ParseJson(f(requestRecord, "Studio_Output_Plan_JSON"), null);
  const manifest = item4VariantManifest(requestRecord);
  const platform = String(f(outputRow, "Platform") || effective?.platform || "").trim();
  const outputType = String(f(outputRow, "Output_Type") || effective?.output_type || "").trim();
  const planItem = (Array.isArray(plan?.items) ? plan.items : []).find(item =>
    item4BridgePlanKey(item?.platform, item?.output_type) === item4BridgePlanKey(platform, outputType)
  );
  const ratio = String(planItem?.aspect_ratio || "").trim();
  if (!ratio) return null;

  const masters = item4AssetManifest(requestRecord);
  const expected = item4EffectivePhotoCount(requestRecord, masters);
  if (masters.length < expected) return null;

  const sourceRowsAll = (Array.isArray(manifest?.assets) ? manifest.assets : [])
    .slice()
    .sort((a,b) => Number(a?.order || 0) - Number(b?.order || 0));
  const storyTeaser = String(outputType || "").trim() === "Story";
  const sourceRows = storyTeaser ? sourceRowsAll.slice(0, 1) : sourceRowsAll;
  if (!storyTeaser && sourceRows.length < expected) return null;
  const omittedSourceIds = [];
  const eligibleSources = [];
  const nativePhotoRouteEarly = studioOutputIsNativePhotoRoute(platform, outputType, null);
  const exactNativeCrop = nativePhotoRouteEarly && (platform==="TikTok" || isMetaGallery4522(platform,outputType,planItem?.mapping_type));
  for (const source of sourceRows) {
    const picked = item4PickSourceVariantForRatio(source, ratio, {
      allowFallback: !nativePhotoRouteEarly,
    });
    const variant = picked?.variant;
    const master = item4MasterForSource(masters, source);
    const looksVideo = item4LooksLikeVideoAsset(source) || item4LooksLikeVideoAsset(variant) || item4LooksLikeVideoAsset(master);
    const driveId = String(
      (!looksVideo && !storyTeaser && !exactNativeCrop && item4PublicCdnUrl(master?.preview_url)
        ? master?.google_drive_file_id
        : (variant?.google_drive_file_id || extractGoogleDriveFileId(variant?.google_drive_url) || master?.google_drive_file_id)
      )
      || ""
    ).trim();
    // Remotion must fetch real image bytes. Google Drive answers large files with
    // an HTML scan interstitial, so only a public CDN preview may back a clip.
    // Fill-crop 9:16 variants cut square/4:5 flyers, so non-story stills use the original.
    const url = String(
      looksVideo
        ? (variant?.preview_url || studioClipPublicCdnUrl(variant?.google_drive_url || variant?.google_drive_file_id) || "")
        : (
          (!storyTeaser && !exactNativeCrop && item4PublicCdnUrl(master?.preview_url))
          || variant?.preview_url
          || studioClipPublicCdnUrl(variant?.google_drive_url || variant?.google_drive_file_id)
          || ""
        )
    ).trim();
    const mediaAssetId = String(variant?.media_asset_record_id || (exactNativeCrop ? "" : master?.media_asset_record_id) || "").trim();
    if (!url || !/^rec[A-Za-z0-9]+$/.test(mediaAssetId) || (exactNativeCrop && (!variant?.google_drive_file_id || !variant?.preview_url || looksVideo))) {
      omittedSourceIds.push(String(source?.id || source?.name || "").trim() || "unknown");
      continue;
    }
    eligibleSources.push({ source, variant, url, mediaAssetId, driveId, looksVideo });
  }
  if (omittedSourceIds.length) {
    console.warn("Studio source package waiting on ratio crops", {
      production_request: requestRecord.id,
      platform,
      output_type: outputType,
      ratio,
      omitted: omittedSourceIds,
    });
    return null;
  }
  if (!eligibleSources.length) return null;

  const durationSeconds = item4ResolvedVideoDurationSeconds({
    storyTeaser,
    clipCount: eligibleSources.length,
    effective,
    requestRecord,
    outputRow,
  });
  const fps = 30;
  const totalFrames = Math.max(eligibleSources.length, Math.round(durationSeconds * fps));
  const baseFrames = Math.floor(totalFrames / eligibleSources.length);
  let remainder = totalFrames - (baseFrames * eligibleSources.length);
  let startFrame = 0;
  const clips = [];

  const captions = item4OverlayCaptionBySourceId(requestRecord);
  for (const { source, variant, url, mediaAssetId, driveId, looksVideo } of eligibleSources) {
    const frames = baseFrames + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    // Stories stay first-photo teasers, but on-image slide captions must still burn in.
    const overlayText = item4PreferredOverlayText(
      requestRecord,
      parentContentItem,
      captions.get(String(source?.id || "").trim())
        || String(source?.caption || variant?.caption || "").trim()
        || String(f(parentContentItem, "Content_Title") || "").trim()
    );
    const overlay = item4PhotoOverlayFromCaption(overlayText, { aspectRatio: ratio });
    clips.push({
      id: `studio-source-${clips.length + 1}`,
      order: Number(source?.order || clips.length + 1),
      media_asset_record_id: mediaAssetId,
      source_asset_id: String(source?.id || "").trim() || null,
      asset_name: String(variant?.file_name || source?.name || `photo-${clips.length + 1}.jpg`),
      google_drive_url: String(variant?.google_drive_url || "").trim() || null,
      url,
      src: url,
      startFrame,
      durationFrames: frames,
      motionStyle: storyTeaser ? "slowZoom" : "none",
      fitMode: looksVideo ? undefined : (storyTeaser ? "fill_crop" : "full_with_solid_background"),
      source: "studio_platform_variant",
      media_kind: looksVideo ? "video" : "photo",
      aspect_ratio: ratio,
      google_drive_file_id: driveId || String(variant?.google_drive_file_id || "").trim() || null,
      overlay: overlay || undefined,
      caption: overlay?.text || "",
    });
    startFrame += frames;
  }

  const nativePhotoRoute = studioOutputIsNativePhotoRoute(platform, outputType, null);
  const aiCover = studioAiThumbnailUrl(f(parentContentItem, "Thumbnail_URL"));
  // TikTok keeps its designed cover separate; a synthetic order-zero cover
  // is not a selected Drive source and fails the exact ordered-photo guard.
  if (aiCover && nativePhotoRoute && platform !== "TikTok" && !isMetaGallery4522(platform,outputType,planItem?.mapping_type) && clips.length) {
    const already = clips.some((clip) => String(clip.url || clip.src || "").trim() === aiCover);
    if (!already && (outputType === "Single Image" || outputType === "Single Photo")) {
      clips[0] = { ...clips[0], url: aiCover, src: aiCover, asset_name: clips[0].asset_name || "ai-grid-cover.jpg" };
    } else if (!already) {
      clips.unshift({
        id: "studio-ai-cover",
        order: 0,
        url: aiCover,
        src: aiCover,
        asset_name: "ai-grid-cover.jpg",
        motionStyle: "none",
        source: "studio_ai_grid_cover",
      });
    }
  }
  const compositionId = nativePhotoRoute ? null : "ChicagoShiningPhotoSequence";
  const titleText = storyTeaser
    ? ""
    : String(effective?.requested_title || f(parentContentItem, "Content_Title") || "").trim();
  const brandNameRaw = f(parentContentItem, "Brand_Name");
  const brandText = Array.isArray(brandNameRaw) ? String(brandNameRaw[0] || "ChicagoShining") : String(brandNameRaw || "ChicagoShining");
  const safeOutputType = outputType.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "output";
  const outputFilename = `studio-${String(f(requestRecord,"Production_Request_ID") || requestRecord.id)}-${platform.toLowerCase()}-${safeOutputType}.mp4`;
  const clipList = clips.map(c => ({
    id:c.id, order:c.order, mediaAssetRecordId:c.media_asset_record_id,
    assetName:c.asset_name, url:c.url, src:c.src, startFrame:c.startFrame,
    durationFrames:c.durationFrames, motionStyle:c.motionStyle, fitMode:c.fitMode,
    // Preserve video vs photo — Remotion saved Drive MP4 as .jpg when this was stripped (CI 242).
    mediaKind: c.mediaKind || c.media_kind || undefined,
    media_kind: c.media_kind || c.mediaKind || undefined,
    googleDriveFileId: c.google_drive_file_id || c.googleDriveFileId || undefined,
    google_drive_file_id: c.google_drive_file_id || c.googleDriveFileId || undefined,
    startFromSeconds: c.startFromSeconds ?? c.start_from_seconds ?? undefined,
    inSeconds: c.inSeconds ?? c.in_seconds ?? undefined,
    in_seconds: c.in_seconds ?? c.inSeconds ?? undefined,
    overlay: c.overlay || undefined,
    caption: c.caption || "",
  }));
  const renderPrep = {
    render_status: nativePhotoRoute ? "Native Photo Route" : "Ready for Render",
    output_status: "In Production",
    composition_id: compositionId,
    output_filename: outputFilename,
    title_text: titleText,
    brand_text: brandText,
    music_url: String(effective?.music?.url || "").trim(),
    music_volume: String(effective?.music?.url || "").trim() ? STUDIO_DEFAULT_MUSIC_VOLUME : 0,
    voiceover_url: !storyTeaser && item4StudioDirectiveYes(effective?.voiceover_mode)
      ? String(f(parentContentItem, "Voiceover_URL") || "").trim()
      : "",
    render_total_frames: totalFrames,
    render_clip_count: clips.length,
    compatibility_clip_1_url: clips[0]?.url || "",
    compatibility_clip_1_duration_frames: clips[0]?.durationFrames || 0,
    compatibility_clip_2_url: clips[1]?.url || "",
    compatibility_clip_2_duration_frames: clips[1]?.durationFrames || 0,
    compatibility_clip_3_url: clips[2]?.url || "",
    compatibility_clip_3_duration_frames: clips[2]?.durationFrames || 0,
    render_clip_list_json: JSON.stringify(clipList),
    remotion_props_json: "",
    validation_passed: true,
    validation_errors_text: "",
    prep_notes: String(effective?.music?.url || "").trim()
      ? "Studio exact-source visual package. Owner-uploaded prepared variants are immutable. Music is locked from the selected track or catalog fallback so Remotion handoff can render without waiting on R2."
      : "Studio exact-source visual package. Owner-uploaded prepared variants are immutable; R2 may choose music but must not replace, reorder, or substitute these visuals.",
  };
  const selected = {
    schema_version: "studio.source-selection.2",
    authority: "studio_owner_uploaded_exact_source",
    production_request_record_id: requestRecord.id,
    production_request_output_record_id: outputRow.id,
    platform,
    output_type: outputType,
    aspect_ratio: ratio,
    selection_status: "Selected",
    validation_status: "Valid",
    selected_clip_count: clips.length,
    target_final_length_seconds: durationSeconds,
    target_total_frames: totalFrames,
    selected_duration_frames_total: totalFrames,
    fps,
    selected_clips: clips,
    render_prep: renderPrep,
    selection_summary: `Studio exact source: ${clips.length} owner-uploaded prepared variant(s), preserved in user order.`,
    missing_asset_notes: omittedSourceIds.length
      ? `Omitted ${omittedSourceIds.length} source(s) missing ${ratio}: ${omittedSourceIds.join(", ")}`
      : "",
    confidence_score: 1,
  };
  return {
    status: "Ready",
    ratio,
    clips,
    clip_count: clips.length,
    omitted_source_ids: omittedSourceIds,
    total_frames: totalFrames,
    composition_id: compositionId,
    output_filename: compositionId ? outputFilename : null,
    selected_assets_json: JSON.stringify(selected),
    render_clip_list_json: renderPrep.render_clip_list_json,
  };
}
/*__STUDIO_WORKER_END:item4StudioSourcePackageForOutput__*/

export function outputWorkItemFields(parentContentItem, requestRecord, outputRow, effective, sourcePackage = null) {
  const route = effective.route;
  const platform = effective.platform;
  const isCarouselFamily = route?.pipeline_family === "Carousel / Photo Set" ||
                           route?.pipeline_family === "Slideshow Video";

  const exactVideoCount = effective.video_clip_count_mode === "Exact"
    ? effective.video_clip_count_exact
    : Number(f(parentContentItem, "Video_Clip_Count") || effective.video_clip_count_exact || 7);

  const legacyCarouselCount = effective.carousel_slide_count_mode === "Exact"
    ? effective.carousel_slide_count_exact
    : Number(f(parentContentItem, "Carousel_Slide_Count") || 5);

  const notes = [
    String(f(parentContentItem, "Internal_Notes") || "").trim(),
    `Studio output work item: ${platform} / ${effective.output_type}.`,
    `Pipeline family: ${route?.pipeline_family || "Blocked"}.`,
    `Proven mapping: ${route?.proven_mapping || "None"}.`,
    effective.output_notes ? `Output-specific notes: ${effective.output_notes}` : "",
  ].filter(Boolean).join("\n");

  const productionNotes = [
    String(f(requestRecord, "Production_Notes") || "").trim(),
    effective.output_notes,
  ].filter(Boolean).join("\n\n");

  const snapshot = {
    production_request_record_id: requestRecord.id,
    production_request_id: f(requestRecord, "Production_Request_ID"),
    production_request_output_record_id: outputRow.id,
    production_request_output_id: f(outputRow, "Production_Request_Output_ID"),
    platform,
    output_type: effective.output_type,
    pipeline_family: route?.pipeline_family || null,
    content_type: route?.content_type || null,
    proven_mapping: route?.proven_mapping || null,
    voiceover_mode: effective.voiceover_mode,
    background_music_mode: effective.background_music_mode,
    thumbnail_mode: effective.thumbnail_mode,
    video_duration_seconds: effective.video_duration_seconds,
    voiceover_duration_seconds: effective.voiceover_duration_seconds,
    music_start_seconds: effective.music_start_seconds,
    voiceover_tail_seconds: effective.voiceover_tail_seconds,
    video_clip_count_mode: effective.video_clip_count_mode,
    video_clip_count_exact: effective.video_clip_count_exact,
    video_clip_count_min: effective.video_clip_count_min,
    video_clip_count_max: effective.video_clip_count_max,
    carousel_slide_count_mode: effective.carousel_slide_count_mode,
    carousel_slide_count_exact: effective.carousel_slide_count_exact,
    carousel_slide_count_min: effective.carousel_slide_count_min,
    carousel_slide_count_max: effective.carousel_slide_count_max,
    carousel_image_mode: effective.carousel_image_mode,
    title_mode: effective.title_mode,
    requested_title: effective.requested_title || null,
    caption_mode: effective.caption_mode,
    requested_caption: effective.requested_caption || null,
    script_mode: effective.script_mode,
    requested_script: effective.requested_script || null,
    preferred_music: effective.music,
    publish_mode: effective.publish_mode,
    scheduled_at: effective.scheduled_at,
    output_notes: effective.output_notes || null,
    applied_at: new Date().toISOString(),
  };

  return {
    Test_Run_ID: String(f(requestRecord, "Test_Run_ID") || "").trim() || null,
    ...copyWritableParentFields(parentContentItem),

    Content_Title: String(f(parentContentItem, "Content_Title") || "").trim(),
    Content_Status: "Idea Approved",
    Render_Status: "Not Ready",
    Do_Not_Produce: false,

    Content_Type: route.content_type,
    Content_Duration: effective.video_duration_seconds,
    Include_Voiceover: effective.voiceover_mode,
    Include_Background_Music: effective.background_music_mode,
    Include_Thumbnail: effective.thumbnail_mode,
    Voiceover_Duration_Seconds: effective.voiceover_duration_seconds,
    Music_Start_Seconds: effective.music_start_seconds ?? 0,
    Voiceover_Tail_Seconds: effective.voiceover_tail_seconds,

    Voiceover_Status: effective.voiceover_mode === "Yes" ? "Not Started" : "Not Needed",
    Thumbnail_Status: effective.thumbnail_mode === "Yes" ? "Not Started" : "Not Needed",

    Video_Clip_Count: exactVideoCount,
    Requested_Video_Clip_Count_Mode: effective.video_clip_count_mode,
    Requested_Video_Clip_Count_Min: effective.video_clip_count_min ?? null,
    Requested_Video_Clip_Count_Max: effective.video_clip_count_max ?? null,

    Carousel_Image_Mode: isCarouselFamily ? effective.carousel_image_mode : null,
    Carousel_Slide_Count: isCarouselFamily ? legacyCarouselCount : null,
    Carousel_Target_Platforms: isCarouselFamily ? [platform] : [],
    Requested_Carousel_Slide_Count_Mode: effective.carousel_slide_count_mode,
    Requested_Carousel_Slide_Count_Min: effective.carousel_slide_count_min ?? null,
    Requested_Carousel_Slide_Count_Max: effective.carousel_slide_count_max ?? null,

    Production_Request: [requestRecord.id],
    Production_Request_Output: [outputRow.id],
    Parent_Content_Item: [parentContentItem.id],
    Studio_Output_Type: effective.output_type,
    Studio_Is_Output_Work_Item: true,
    Studio_Target_Platform: platform,

    Studio_Source_Authority_Status: sourcePackage?.status || null,
    Studio_Source_Clip_1_URL: sourcePackage?.clips?.[0]?.url || null,
    Studio_Source_Clip_2_URL: sourcePackage?.clips?.[1]?.url || null,
    Studio_Source_Clip_3_URL: sourcePackage?.clips?.[2]?.url || null,
    Studio_Source_Clip_1_Media_Asset_ID: sourcePackage?.clips?.[0]?.media_asset_record_id || null,
    Studio_Source_Clip_2_Media_Asset_ID: sourcePackage?.clips?.[1]?.media_asset_record_id || null,
    Studio_Source_Clip_3_Media_Asset_ID: sourcePackage?.clips?.[2]?.media_asset_record_id || null,
    Studio_Source_Selected_Assets_JSON: sourcePackage?.selected_assets_json || null,
    Studio_Source_Render_Clip_List_JSON: sourcePackage?.render_clip_list_json || null,
    Studio_Source_Selected_Clip_Count: sourcePackage?.clip_count || null,
    Studio_Source_Render_Total_Frames: sourcePackage?.total_frames || null,
    Studio_Source_Composition_ID: sourcePackage?.composition_id || null,

    Requested_Title_Mode: studioWritableTextMode(effective.title_mode),
    Requested_Title: effective.requested_title || null,
    Requested_Caption_Mode: studioWritableTextMode(effective.caption_mode),
    Requested_Caption: effective.requested_caption || null,
    Requested_Script_Mode: studioWritableTextMode(effective.script_mode),
    Requested_Script: effective.requested_script || null,
    Production_Request_Notes: productionNotes || null,

    Preferred_Music_Asset: effective.music.record_id ? [effective.music.record_id] : [],
    Preferred_Music_URL: effective.music.url,
    Preferred_Music_Google_Drive_File_ID: effective.music.google_drive_file_id,

    Production_Request_Directives_JSON: JSON.stringify(snapshot),
    Production_Request_Applied_At: snapshot.applied_at,

    Internal_Notes: notes,
  };
}

/*__STUDIO_WORKER_END:outputWorkItemFields__*/

export function item4PlanItemForOutput(requestRecord, outputRow) {
  const plan = item4ParseJson(f(requestRecord, "Studio_Output_Plan_JSON"), null);
  const platform = String(f(outputRow, "Platform") || "").trim();
  const outputType = String(f(outputRow, "Output_Type") || "").trim();
  return (Array.isArray(plan?.items) ? plan.items : []).find(item =>
    item4BridgePlanKey(item?.platform, item?.output_type) === item4BridgePlanKey(platform, outputType)
  ) || null;
}
/*__STUDIO_WORKER_END:item4PlanItemForOutput__*/

export function platformOutputSeedFields(parentContentItem, requestRecord, outputRow, effective, sourcePackage, options = {}) {
  // Review-only reconstruction is restricted to newly created, non-test,
  // non-revision outputs. Legacy/test recovery retains its existing fence.
  if (options.recoveryReviewOnly === true && (options.recoveryHold !== true
      || productionRequestRevisionOpen(requestRecord)
      || String(f(requestRecord, "Test_Run_ID") || "").trim())) {
    throw new HttpError(409, "Review-only recovery requires a new non-test output");
  }
  const selectedPhotoReview = selectedPhotoReviewFanout(f(requestRecord,"Production_Notes"),f(requestRecord,"Request_Status")) && !productionRequestRevisionOpen(requestRecord);
  const storyboardReview = storyFirstReviewFanout(f(requestRecord,"Production_Notes"),f(requestRecord,"Request_Status")) && !productionRequestRevisionOpen(requestRecord) && !f(requestRecord,"Test_Run_ID");
  const planItem = item4PlanItemForOutput(requestRecord, outputRow) || {};
  const producerPending = /\[factory-producer-revision id=fpr-[a-f0-9]+ state=pending\]/.test(
    String(f(requestRecord, "Production_Notes") || "")
  );
  const revisionReset = productionRequestRevisionOpen(requestRecord)
    ? {
        Review_Status: "Pending Review",
        Publish_Status: "Not Ready",
        // Producer requests stay held until independent post-render QA releases
        // them. Legacy human-controlled Factory revisions retain their route.
        Do_Not_Publish: producerPending,
        Review_Decision_At: null,
        Final_File_URL: null,
        Final_File_ID: null,
        Output_URL: null,
        Publish_Asset_URL: null,
        Remotion_Job_ID: null,
        Remotion_Status_URL: null,
        Remotion_Props_JSON: null,
        Remotion_Error_Message: null,
        Final_File_Error_Message: null,
        Final_File_Storage_Status: null,
        Studio_Preview_URL: null,
        Studio_Preview_R2_Key: null,
        Studio_Preview_Updated_At: null,
        Timing_Status: null,
        Timing_Timeline_JSON: null,
        Timing_Analysis_JSON: null,
        Music_BPM: null,
        Music_Duration_Seconds: null,
        Scheduled_Post_Date: null,
      }
    : {};
  const route = effective.route || {};
  const clips = sourcePackage?.clips || [];
  const perClipFrames = sourcePackage?.clip_count ? Math.round(sourcePackage.total_frames / sourcePackage.clip_count) : 0;
  const nativePhoto = studioOutputIsNativePhotoRoute(
    effective.platform,
    effective.output_type,
    planItem.mapping_type || route.proven_mapping
  );
  // Ordinary TikTok photo sets must have the package that Factory will require.
  const ordinaryTikTokNative = effective.platform === "TikTok" && nativePhoto && !sourcePackage?.finished;
  const tiktokPreparation = ordinaryTikTokNative ? nativeTikTokPreparationFields(sourcePackage) : null;
  const nativeReady = nativePhoto && clips.length > 0 && (!ordinaryTikTokNative || Boolean(tiktokPreparation));
  const nativeMissing = nativePhoto && !nativeReady;
  const stagedMetaGallery = stagedMetaGallery4522(effective.platform,effective.output_type,planItem.mapping_type || route.proven_mapping,sourcePackage);
  const remotionReady = !nativePhoto && sourcePackage?.status === "Ready" && Boolean(sourcePackage?.selected_assets_json);
  // A normal autonomous library promotion can commit before its acknowledgement.
  // The existing source authority and formal approval gate are sufficient; a
  // successful readback is not itself a creative/publishing safety incident.
  // Explicit zero-output repair, revisions, tests, unresolved media, and
  // provider/publisher recovery retain their existing hold contract.
  const ordinaryPromotionReadback = options.promotionReadbackRecovery === true
    && options.recoveryHold === true && !productionRequestRevisionOpen(requestRecord)
    && !String(f(requestRecord,"Test_Run_ID") || "").trim() && !producerPending
    && /^origin=autonomous cited_trend=library$/m.test(String(f(requestRecord,"Production_Notes") || ""))
    && ["Ready","Submitted"].includes(String(f(requestRecord,"Request_Status") || ""))
    && ["Studio_Master_Asset_Status","Studio_Output_Plan_Status","Studio_Variant_Status"].every(k=>f(requestRecord,k)==="Ready")
    && ![true,"true","Yes"].includes(f(parentContentItem,"Do_Not_Produce"))
    && !studioIsFinishedPassthrough(requestRecord) && !studioIsAzFinishedVideo(requestRecord)
    && !effective.recovery_media_issue && sourcePackage?.status === "Ready"
    && clips.length>0 && (remotionReady || nativeReady);
  // Owner decision 2026-12-27: rebuilding an output is not a reason to hold it.
  // It is still unapproved, unscheduled and disarmed below, so Factory approval
  // remains the gate. Unresolved media and test runs keep their hold.
  const recoveryNeedsHold = !ordinaryPromotionReadback && options.recoveryReviewOnly !== true
    && (Boolean(effective.recovery_media_issue) || Boolean(String(f(requestRecord,"Test_Run_ID") || "").trim()));
  const snapshot = {
    production_request_record_id: requestRecord.id,
    production_request_output_record_id: outputRow.id,
    platform: effective.platform,
    output_type: effective.output_type,
    pipeline_family: route.pipeline_family || null,
    content_type: route.content_type || null,
    title_mode: effective.title_mode,
    requested_title: effective.requested_title || null,
    caption_mode: effective.caption_mode,
    requested_caption: effective.requested_caption || null,
    script_mode: effective.script_mode,
    requested_script: effective.requested_script || null,
    voiceover_mode: effective.voiceover_mode,
    background_music_mode: effective.background_music_mode,
    thumbnail_mode: effective.thumbnail_mode,
    video_duration_seconds: effective.video_duration_seconds,
    voiceover_duration_seconds: effective.voiceover_duration_seconds,
    music_start_seconds: effective.music_start_seconds,
    voiceover_tail_seconds: effective.voiceover_tail_seconds,
    applied_at: new Date().toISOString(),
  };
  return {
    ...revisionReset,
    Test_Run_ID: String(f(requestRecord, "Test_Run_ID") || "").trim() || null,
    Content_Item: [parentContentItem.id],
    Platform: effective.platform,
    Format: String(planItem.format || route.content_type || "").trim(),
    Platform_Output_Type: String(planItem.mapping_type || route.proven_mapping || effective.output_type || "").trim(),
    Aspect_Ratio: String(planItem.aspect_ratio || sourcePackage?.ratio || "").trim(),
    // Like #4604: the database refuses a review-ready post until its whole set is
    // committed. The producer moves native photo posts to review at the render step.
    Output_Status: nativeReady && String(f(requestRecord,"Request_Status") || "").trim() !== "Submitted" ? "Ready for Review" : "In Production",
    // Stories with an authoritative, complete Remotion package must be visible to R4 immediately.
    // Otherwise the Story can remain indefinitely unqueued while its video siblings finish.
    // Keep non-Story outputs on their existing R2/R3 admission path.
    Render_Status: storySeedRenderStatus({ nativeReady, outputType: effective.output_type, remotionReady }),
    Studio_Preview_URL: nativeReady ? (String(clips[0]?.url || "").trim() || null) : null,
    Thumbnail_URL: (function thumbnailUrl() {
      const parentThumb = studioAiThumbnailUrl(f(parentContentItem, "Thumbnail_URL"));
      const source = item4ThumbnailSource(effective.thumbnail_mode);
      if (parentThumb) return parentThumb;
      if (nativePhoto) {
        return item4CoverStillUrl(requestRecord, outputRow)
          || studioClipPublicCdnUrl(clips[0])
          || String(clips[0]?.url || "").trim()
          || null;
      }
      if (source === "none") return null;
      if (source === "frame") return item4CoverStillUrl(requestRecord, outputRow) || null;
      return null;
    }()),
    Asset_Selection_Status: remotionReady ? "Selected" : null,
    Output_Title: String(f(parentContentItem,"Content_Title") || "").trim(),
    Output_Caption: effective.requested_caption || String(f(parentContentItem, "Caption") || "").trim() || null,
    Output_Hashtags: String(f(parentContentItem,"Hashtags") || "").trim() || null,
    Output_Notes: [
      `Studio single-parent output seed. Production Request Output ${String(f(outputRow,"Production_Request_Output_ID")||outputRow.id)} is the per-platform execution authority.`,
      effective.output_type === "Story"
        ? `Companion 10-second Story teaser from the first photo, slight zoom, independently timed audio per requested defaults. After the matching ${effective.platform} main post is live, attach that post URL as the Story link.`
        : "",
      effective.music_omitted_reason || "",
    ].filter(Boolean).join(" "),
    Asset_Need_Status: "Not Needed",
    Production_Request_Output: [outputRow.id],
    Studio_Output_Type: effective.output_type,
    Voiceover_Tail_Seconds: effective.voiceover_tail_seconds,
    Selected_Clip_1_URL: clips[0]?.url || null,
    Selected_Clip_2_URL: clips[1]?.url || null,
    Selected_Clip_3_URL: clips[2]?.url || null,
    Clip_1_URL: clips[0]?.url || null,
    Clip_2_URL: clips[1]?.url || null,
    Clip_3_URL: clips[2]?.url || null,
    Selected_Clip_1_Media_Asset_ID: clips[0]?.media_asset_record_id || null,
    Selected_Clip_2_Media_Asset_ID: clips[1]?.media_asset_record_id || null,
    Selected_Clip_3_Media_Asset_ID: clips[2]?.media_asset_record_id || null,
    Selected_Clip_Count: sourcePackage?.clip_count || 0,
    Selected_Assets_JSON: sourcePackage?.selected_assets_json || null,
    Render_Clip_List_JSON: sourcePackage?.render_clip_list_json || null,
    Render_Total_Frames: sourcePackage?.total_frames || 0,
    Composition_ID: sourcePackage?.composition_id || null,
    Output_Filename: sourcePackage?.composition_id ? (sourcePackage.output_filename || null) : null,
    Clip_1_Duration_Frames: clips[0] ? perClipFrames : 0,
    Clip_2_Duration_Frames: clips[1] ? perClipFrames : 0,
    Clip_3_Duration_Frames: clips[2] ? perClipFrames : 0,
    Asset_Selection_Notes: sourcePackage?.status === "Ready"
      ? "Studio exact source authority locked before R2; visuals may not be replaced or reordered."
      : (nativeMissing
        ? `Missing ${String(planItem.aspect_ratio || sourcePackage?.ratio || "").trim() || "plan"} crop for this output.`
        : null),
    Studio_Output_Override_Applied: true,
    Studio_Effective_Title_Mode: studioWritableTextMode(effective.title_mode),
    Studio_Effective_Requested_Title: effective.requested_title || null,
    Studio_Effective_Caption_Mode: studioWritableTextMode(effective.caption_mode),
    Studio_Effective_Requested_Caption: effective.requested_caption || null,
    Studio_Effective_Script_Mode: studioWritableTextMode(effective.script_mode),
    Studio_Effective_Requested_Script: effective.requested_script || null,
    Studio_Effective_Thumbnail_Mode: effective.thumbnail_mode,
    Studio_Effective_Voiceover_Mode: effective.voiceover_mode,
    Studio_Effective_Background_Music_Mode: effective.background_music_mode,
    Studio_Effective_Video_Duration_Seconds: effective.video_duration_seconds,
    Studio_Effective_Voiceover_Duration_Seconds: effective.voiceover_duration_seconds,
    Studio_Effective_Music_Start_Seconds: effective.music_start_seconds ?? 0,
    Voiceover_Duration_Seconds: effective.voiceover_duration_seconds,
    Music_Start_Seconds: effective.music_start_seconds ?? 0,
    Studio_Effective_Voiceover_Tail_Seconds: effective.voiceover_tail_seconds,
    Studio_Output_Directives_JSON: JSON.stringify(snapshot),
    Requested_Video_Clip_Count_Mode: effective.video_clip_count_mode,
    Requested_Video_Clip_Count_Exact: effective.video_clip_count_mode === "Exact" ? effective.video_clip_count_exact : null,
    Requested_Video_Clip_Count_Min: effective.video_clip_count_mode === "Target range" ? effective.video_clip_count_min : null,
    Requested_Video_Clip_Count_Max: effective.video_clip_count_mode === "Target range" ? effective.video_clip_count_max : null,
    Requested_Carousel_Slide_Count_Mode: effective.carousel_slide_count_mode,
    Requested_Carousel_Slide_Count_Exact: effective.carousel_slide_count_mode === "Exact" ? effective.carousel_slide_count_exact : null,
    Requested_Carousel_Slide_Count_Min: effective.carousel_slide_count_mode === "Target range" ? effective.carousel_slide_count_min : null,
    Requested_Carousel_Slide_Count_Max: effective.carousel_slide_count_mode === "Target range" ? effective.carousel_slide_count_max : null,
    Studio_Effective_Carousel_Image_Mode: effective.carousel_image_mode,
    Preferred_Music_Media_Asset_ID: effective.music?.record_id || null,
    // Respect per-output audio intent; finished-video passthrough keeps its separate policy.
    Preferred_Music_URL: studioIsFinishedPassthrough(requestRecord)
      ? null : (effective.music?.url || null),
    Music_URL: studioIsFinishedPassthrough(requestRecord)
      ? null : (effective.music?.url || null),
    Selected_Music_URL: studioIsFinishedPassthrough(requestRecord)
      ? null : (effective.music?.url || null),
    Selected_Music_Media_Asset_ID: studioIsFinishedPassthrough(requestRecord)
      ? null : (effective.music?.record_id || null),
    Music_Volume: studioIsFinishedPassthrough(requestRecord)
      ? 0 : (effective.music?.url ? STUDIO_DEFAULT_MUSIC_VOLUME : 0),
    Voiceover_URL: effective.output_type !== "Story" && item4StudioDirectiveYes(effective.voiceover_mode)
      ? (String(f(parentContentItem, "Voiceover_URL") || "").trim() || null)
      : null,
    ...(sourcePackage?.story_teaser ? {} : studioFinishedSeedOverlay(requestRecord, clips, nativeReady)),
    ...(ordinaryTikTokNative ? (tiktokPreparation || {
      Output_Status: "In Production", Review_Status: "Pending Review", Publish_Status: "Not Ready",
      Auto_Publish_Enabled: false, Asset_Selection_Notes: "TikTok native photo package requires complete ordered 9:16 source identity",
    }) : {}),
    ...(selectedPhotoReview ? reviewSeedFields() : {}),
    ...(storyboardReview ? storyboardReviewSeedFields() : {}),
    ...(function scheduledStamp() {
      if (selectedPhotoReview || storyboardReview || stagedMetaGallery || ordinaryTikTokNative) return {};
      if (studioIsAzFinishedVideo(requestRecord) && ["immediate", "mae"].includes(finishedPublishMode(studioRequestNotesText(requestRecord)))) return {};
      const raw = String(effective.scheduled_at || "").trim();
      if (!raw || Number.isNaN(Date.parse(raw))) return {};
      return { Scheduled_Post_Date: new Date(raw).toISOString() };
    }()),
    ...(stagedMetaGallery ? metaGalleryStageFields4522(sourcePackage) : {}),
    // An escalated zero-output reconstruction may restore output identity,
    // but source relevance and publish readiness are still unverified.
    // Last-write precedence deliberately overrides any original plan schedule.
    ...(options.recoveryHold === true ? {
      ...(effective.recovery_media_issue ? {
        Render_Status: "Blocked",
        Asset_Selection_Notes: effective.recovery_media_issue,
      } : {}),
      ...(recoveryNeedsHold ? {
        Do_Not_Publish: true,
        Publish_Hold_Reason: effective.recovery_media_issue || "Test output: permanently blocked from publishing.",
      } : {}),
      Auto_Publish_Enabled: false,
      Output_Status: "In Production",
      Review_Status: "Pending Review",
      Publish_Status: "Not Ready",
      Scheduled_Post_Date: null,
      Studio_Scheduled_At: null,
      YouTube_Scheduled_Publish_At: null,
    } : {}),
  };
}
/*__STUDIO_WORKER_END:platformOutputSeedFields__*/

async function maeVerifiedScheduleRecord(env, id, tableId) {
  if (studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)) {
    const row = await readSupabaseMaeOutput(env, id);
    if (!row?.id) throw new HttpError(503, "Supabase schedule write could not be verified");
    return row;
  }
  return airtableFetch(env, tableId, id);
}

export async function studioAtomicApplyPlatformOutputSeedSchedule(env, {
  platformOutput,
  desiredSchedule,
  vacate = false,
  operationId = "",
}) {
  const current = await airtableFetch(env, STUDIO_PLATFORM_OUTPUT_TABLE, platformOutput.id);
  const platform = String(f(current, "Platform") || "").trim();
  const outputType = String(f(current, "Studio_Output_Type") || f(current, "Format") || "").trim();
  const profile = await item4ProductionProfileRecord(env, current).catch(() => null);
  const profileId = String(profile?.id || "").trim();
  if (!profileId || !platform) {
    throw new HttpError(409, "Platform Output seed schedule cannot establish the atomic profile/platform lane");
  }
  const timeZone = studioScheduleTimeZoneForProfile(profile, MAE_DEFAULT_TIME_ZONE);
  const horizonDays = await studioScheduleHorizonDays(env).catch(() => MAE_SUGGEST_HORIZON_DAYS);
  const previousRaw = String(
    f(current, "Scheduled_Post_Date")
    || f(current, "YouTube_Scheduled_Publish_At")
    || f(current, "Studio_Scheduled_At")
    || ""
  ).trim();

  const result = await runAtomicScheduleTransaction(env, {
    content_profile_id: profileId,
    platform,
    output_type: outputType,
    platform_output_record_id: current.id,
    content_item_id: studioFirstLinkedId(f(current, "Content_Item")) || null,
    owner_operation_id: operationId || `seed-schedule:${current.id}`,
  }, {
    legacy: async () => {
      throw new HttpError(503, "Atomic schedule transaction unexpectedly entered legacy mode");
    },
    plan: async ({ occupied_reservations: durableReservations }) => {
      if (vacate) {
        return {
          action: "vacate",
          selectedIso: "",
          previousIso: previousRaw,
          patchFields: {
            Scheduled_Post_Date: null,
            YouTube_Scheduled_Publish_At: null,
            Studio_Scheduled_At: null,
          },
        };
      }

      studioInvalidateOccupiedScheduleCache();
      const occupied = await studioOccupiedSchedulesOrEmpty(env, {
        excludeIds: [current.id],
        profile,
        requireComplete: true,
      });
      const laneOccupied = studioOccupiedForLane(occupied, platform, outputType).slice();
      const platformOccupied = studioOccupiedForPlatform(occupied, platform).slice();
      for (const durable of durableReservations || []) {
        const ms = Date.parse(String(durable?.scheduled_iso || ""));
        if (!Number.isFinite(ms)) continue;
        platformOccupied.push(ms);
        if (String(durable?.output_type || "").trim().toLowerCase() === outputType.toLowerCase()) {
          laneOccupied.push(ms);
        }
      }
      const laneMs = [...new Set(laneOccupied.filter(Number.isFinite))];
      const platformMs = [...new Set(platformOccupied.filter(Number.isFinite))];
      // A companion Story deliberately follows its parent Reel by ~10 minutes.
      // Story occupancy is per profile/platform/output-type lane; the main
      // Reel and other post types may retain their cross-type platform policy.
      // Never vacate or shift an operator's explicitly requested Story time.
      const seedOccupiedMs = outputType === "Story" ? laneMs : platformMs;
      const resolved = maeResolveSeedSchedule({
        requestedIso: desiredSchedule, timeZone,
        laneOccupiedMs: laneMs, platformOccupiedMs: seedOccupiedMs, horizonDays,
      });
      if (!resolved.ok) throw new HttpError(resolved.reason === "invalid" ? 400 : 409,
        resolved.error || "No safe MAE slot is available for Platform Output seed");
      const candidate = resolved.iso;
      const candidateMs = Date.parse(candidate);
      // Verify the allocator's result again at the atomic transaction boundary.
      if (maeIsBlackoutLocalTime(candidateMs, timeZone) || maeScheduleConflicts(candidateMs, seedOccupiedMs)) {
        throw new HttpError(409, "Platform Output seed did not produce a safe, unoccupied schedule");
      }
      if (!Number.isFinite(candidateMs)) {
        throw new HttpError(409, "Platform Output seed did not produce a verifiable schedule");
      }
      const iso = new Date(candidateMs).toISOString();
      return {
        action: Number.isFinite(Date.parse(previousRaw)) ? "move" : "reserve",
        selectedIso: iso,
        previousIso: Number.isFinite(Date.parse(previousRaw))
          ? new Date(Date.parse(previousRaw)).toISOString()
          : "",
        patchFields: {
          Scheduled_Post_Date: iso,
          ...(platform === "YouTube" ? { YouTube_Scheduled_Publish_At: iso } : {}),
        },
      };
    },
    write: async (plan, { signal }) => airtableFetch(env, STUDIO_PLATFORM_OUTPUT_TABLE, current.id, {
      method: "PATCH",
      signal,
      maeSupabaseVerify: true,
      body: JSON.stringify({ fields: plan.patchFields, typecast: true }),
    }),
    verify: async (written, plan) => {
      const authoritative = await maeVerifiedScheduleRecord(env, current.id, STUDIO_PLATFORM_OUTPUT_TABLE);
      if (vacate) {
        const stillScheduled = [
          f(authoritative, "Scheduled_Post_Date"),
          f(authoritative, "YouTube_Scheduled_Publish_At"),
          f(authoritative, "Studio_Scheduled_At"),
        ].some((value) => String(value || "").trim());
        if (stillScheduled) throw new HttpError(409, "Platform Output seed vacate could not be verified");
        written.__atomic_verified_record = authoritative;
        return "";
      }
      const storedMs = Date.parse(String(f(authoritative, "Scheduled_Post_Date") || "").trim());
      const selectedMs = Date.parse(plan.selectedIso);
      if (!Number.isFinite(storedMs) || !Number.isFinite(selectedMs) || storedMs !== selectedMs) {
        throw new HttpError(409, "Platform Output seed schedule could not be verified");
      }
      if (platform === "YouTube") {
        const youtubeMs = Date.parse(String(f(authoritative, "YouTube_Scheduled_Publish_At") || "").trim());
        if (!Number.isFinite(youtubeMs) || youtubeMs !== selectedMs) {
          throw new HttpError(409, "Platform Output YouTube seed mirror could not be verified");
        }
      }
      written.__atomic_verified_record = authoritative;
      return new Date(storedMs).toISOString();
    },
    afterCommit: async () => {
      studioInvalidateOccupiedScheduleCache();
    },
  }, { maxWaitMs: 30_000 });

  return result?.already_committed
    ? airtableFetch(env, STUDIO_PLATFORM_OUTPUT_TABLE, current.id)
    : (result?.value?.__atomic_verified_record || result?.value);
}
/*__STUDIO_WORKER_END:studioAtomicApplyPlatformOutputSeedSchedule__*/

export function studioFinishedSeedOverlay(requestRecord, clips, nativeReady) {
  const kind = studioFinishedOriginKind(requestRecord);
  if (!kind) return {};
  const firstUrl = String(clips[0]?.url || "").trim() || null;
  const az = studioIsAzFinishedVideo(requestRecord);
  const mode = finishedPublishMode(studioRequestNotesText(requestRecord));
  const modeStamp = mode === "legacy" ? "" : ` az-publish-mode=${mode}.`;
  const note = az
    ? `origin=az-finished-video; ez-input=${kind}. Finished passthrough. Skip P1/voiceover/R2-R5. Generate the grid thumbnail (photorealistic scene; restrained gold / black-and-gold lettering ~80%; colorful 3D only occasionally). AI may write the post caption only; do not burn text onto the finished file. az-auto-queue=1.${modeStamp}`
    : `origin=ez-wizard; ez-input=${kind}. Finished passthrough. Skip P1/voiceover/R2-R5. Generate the grid thumbnail (photorealistic scene; restrained gold / black-and-gold lettering ~80%; colorful 3D only occasionally). AI may write the post caption only; do not burn text onto the finished file.`;
  if (kind === "finished-video") {
    return {
      // #4604: a Submitted finished upload must first commit its entire
      // destination family. The database Factory gate rejects review-ready
      // inserts until promotion and reciprocal fanout have been verified.
      Output_Status: firstUrl && String(f(requestRecord,"Request_Status") || "").trim() === "Promoted" ? "Ready for Review" : "In Production",
      ...(String(f(requestRecord,"Request_Status") || "").trim() !== "Promoted" ? {
        Review_Status: "Pending Review", Publish_Status: "Not Ready", Auto_Publish_Enabled: false,
      } : {}),
      Render_Status: firstUrl ? "Rendered" : null,
      Final_File_URL: firstUrl,
      Studio_Preview_URL: firstUrl,
      Publish_Asset_URL: firstUrl && item4UrlIsPublicPublishCdn(firstUrl) ? firstUrl : null,
      Asset_Need_Status: "Not Needed",
      Asset_Selection_Status: null,
      Composition_ID: null,
      Output_Notes: note,
    };
  }
  return {
    Output_Status: nativeReady || clips.length ? "Ready for Review" : "In Production",
    Render_Status: clips.length ? "Native Photo Route" : null,
    Asset_Need_Status: "Not Needed",
    Output_Notes: note,
  };
}
/*__STUDIO_WORKER_END:studioFinishedSeedOverlay__*/

export function studioIndustryBestWindows(platform, outputType) {
  const p = String(platform || "").toLowerCase();
  const t = String(outputType || "").toLowerCase();
  if (p.includes("tiktok")) return { days: ["Mon", "Tue", "Wed", "Thu", "Fri"], windows: ["19:00-21:00"], label: "TikTok weekday evenings" };
  if (p.includes("youtube") && (t.includes("standard") || t.includes("long"))) return { days: ["Mon", "Tue", "Wed", "Thu", "Fri"], windows: ["10:00-16:00"], label: "YouTube standard weekday daytime" };
  if (p.includes("youtube")) return { days: ["Wed", "Thu", "Fri", "Sat"], windows: ["14:00-16:00", "20:00-22:00"], label: "YouTube Short afternoon/evening" };
  if (t.includes("story")) return { days: ["Mon", "Tue", "Wed", "Thu", "Fri"], windows: ["16:00-18:00", "19:00-21:00"], label: "Stories late afternoon/evening" };
  if (t.includes("carousel") || t.includes("single") || t.includes("feed") || t.includes("multi-image") || t.includes("photo")) {
    return { days: ["Wed", "Thu"], windows: ["12:00-14:00", "18:00-20:00"], label: "Feed/carousel midday or evening" };
  }
  if (p.includes("facebook")) return { days: ["Tue", "Wed", "Thu"], windows: ["12:00-13:00", "18:00-20:00"], label: "Facebook Reel lunch/evening" };
  return { days: ["Tue", "Wed", "Thu"], windows: ["11:00-13:00", "18:00-21:00"], label: "Reel midday or evening" };
}
/*__STUDIO_WORKER_END:studioIndustryBestWindows__*/

export function studioChicagoDateTimeParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
  };
}
/*__STUDIO_WORKER_END:studioChicagoDateTimeParts__*/

export function studioChicagoWallToUtcMs(year, month, day, hour, minute) {
  const want = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let ms = want;
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  for (let i = 0; i < 8; i++) {
    const parts = fmt.formatToParts(new Date(ms));
    const get = (type) => Number(parts.find((part) => part.type === type)?.value);
    const got = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), 0, 0);
    const delta = want - got;
    if (delta === 0) return ms;
    ms += delta;
  }
  return ms;
}
/*__STUDIO_WORKER_END:studioChicagoWallToUtcMs__*/

export function studioAddCivilDays(year, month, day, delta) {
  const utc = Date.UTC(year, month - 1, day) + delta * 86400000;
  const next = new Date(utc);
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}
/*__STUDIO_WORKER_END:studioAddCivilDays__*/

export async function studioScheduleHorizonDays(env, fallback = MAE_SUGGEST_HORIZON_DAYS) {
  try {
    const settings = await studioActivePipelineSettings(env, [MAE_SCHEDULE_HORIZON_SETTING]);
    const raw = settings?.[MAE_SCHEDULE_HORIZON_SETTING];
    return maeNormalizeHorizonDays(raw, fallback);
  } catch {
    return maeNormalizeHorizonDays(fallback);
  }
}
/*__STUDIO_WORKER_END:studioScheduleHorizonDays__*/

export function studioSuggestCivilKey(year, month, day) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
/*__STUDIO_WORKER_END:studioSuggestCivilKey__*/

export function studioSuggestParseWindowStart(window) {
  const first = String(window || "12:00-13:00").split("-")[0] || "12:00";
  const [hh, mm] = first.split(":").map((n) => Number(n) || 0);
  return { hour: hh, minute: mm || 0 };
}
/*__STUDIO_WORKER_END:studioSuggestParseWindowStart__*/

export function studioSuggestHorizon(now = new Date(), horizonDays = STUDIO_SUGGEST_HORIZON_DAYS) {
  const chicago = studioChicagoDateTimeParts(now);
  const days = [];
  for (let i = 0; i < horizonDays; i++) {
    const civil = i === 0
      ? { year: chicago.year, month: chicago.month, day: chicago.day }
      : studioAddCivilDays(chicago.year, chicago.month, chicago.day, i);
    const noonMs = studioChicagoWallToUtcMs(civil.year, civil.month, civil.day, 12, 0);
    days.push({
      ...civil,
      index: i,
      weekday: studioChicagoWeekdayShort(new Date(noonMs)),
      key: studioSuggestCivilKey(civil.year, civil.month, civil.day),
    });
  }
  return days;
}
/*__STUDIO_WORKER_END:studioSuggestHorizon__*/

export function studioOccupiedOnCivilDay(occupiedMs, civil) {
  return (occupiedMs || []).filter((ms) => {
    if (!Number.isFinite(ms)) return false;
    const parts = studioChicagoDateTimeParts(new Date(ms));
    return studioSuggestCivilKey(parts.year, parts.month, parts.day) === civil.key;
  });
}
/*__STUDIO_WORKER_END:studioOccupiedOnCivilDay__*/

export function studioFlattenOccupiedByPlatform(occupiedByPlatform) {
  return Object.values(occupiedByPlatform || {}).flat().filter((ms) => Number.isFinite(ms));
}
/*__STUDIO_WORKER_END:studioFlattenOccupiedByPlatform__*/

export function studioOccupiedForPlatform(occupiedByPlatform, platform) {
  const want = String(platform || "").trim().toLowerCase();
  if (!want) return [];
  const exact = occupiedByPlatform?.[platform];
  if (Array.isArray(exact)) return exact;
  const merged = [];
  for (const [key, times] of Object.entries(occupiedByPlatform || {})) {
    const lane = String(key || "").trim().toLowerCase();
    if (lane === want || lane.startsWith(`${want}::`)) {
      for (const ms of times || []) {
        if (Number.isFinite(ms)) merged.push(ms);
      }
    }
  }
  return merged;
}
/*__STUDIO_WORKER_END:studioOccupiedForPlatform__*/

export function studioOccupiedForLane(occupiedByLane, platform, outputType) {
  const lane = maeScheduleLaneKey(platform, outputType);
  if (!lane) return [];
  if (Array.isArray(occupiedByLane?.[lane])) return occupiedByLane[lane];
  for (const [key, times] of Object.entries(occupiedByLane || {})) {
    if (String(key || "").trim().toLowerCase() === lane) return times || [];
  }
  // Legacy callers that still store bare platform keys.
  return studioOccupiedForPlatform(occupiedByLane, platform);
}
/*__STUDIO_WORKER_END:studioOccupiedForLane__*/

export function studioScheduleTimeCrowding(ms, occupiedMs, radiusMinutes = 90) {
  const target = studioChicagoDateTimeParts(new Date(ms));
  const targetMinutes = target.hour * 60 + target.minute;
  let count = 0;
  for (const other of occupiedMs || []) {
    if (!Number.isFinite(other)) continue;
    const parts = studioChicagoDateTimeParts(new Date(other));
    const otherMinutes = parts.hour * 60 + parts.minute;
    const raw = Math.abs(targetMinutes - otherMinutes);
    const distance = Math.min(raw, 1440 - raw);
    if (distance <= radiusMinutes) count += 1;
  }
  return count;
}
/*__STUDIO_WORKER_END:studioScheduleTimeCrowding__*/

export function studioScoreAnalyticsSlot({ preferred, windowIndex, crowding, platformCrowding, timeCrowding, dayIndex }) {
  let score = 100;
  score += preferred ? 18 : 0;
  score += Math.max(0, 12 - windowIndex * 5);
  score += platformCrowding === 0 ? 14 : 0;
  score += crowding === 0 ? 8 : 0;
  score -= Math.min(platformCrowding, 4) * 42;
  score -= Math.min(crowding, 8) * 12;
  score -= Math.min(timeCrowding, 6) * 8;
  score -= dayIndex * 1.5;
  return score;
}
/*__STUDIO_WORKER_END:studioScoreAnalyticsSlot__*/

export function studioPickBalancedSuggestedIso(windows, now = new Date(), options = {}) {
  return maePickBalancedSuggestedIso(windows, now, options);
}
/*__STUDIO_WORKER_END:studioPickBalancedSuggestedIso__*/

export function studioSuggestedLocalDatetime(windows, now = new Date(), options = {}) {
  return studioPickBalancedSuggestedIso(windows, now, options);
}
/*__STUDIO_WORKER_END:studioSuggestedLocalDatetime__*/

export function studioScheduleStoryRank(outputType) {
  return /story/i.test(String(outputType || "")) ? 1 : 0;
}
/*__STUDIO_WORKER_END:studioScheduleStoryRank__*/

export function studioScheduleOverridesFromPayload(payload) {
  const overrides = new Map();
  const schedules = payload?.schedules && typeof payload.schedules === "object" && !Array.isArray(payload.schedules)
    ? payload.schedules
    : {};
  for (const [key, value] of Object.entries(schedules)) {
    const iso = String(value || "").trim();
    if (!key || !iso || Number.isNaN(Date.parse(iso))) continue;
    overrides.set(String(key), new Date(iso).toISOString());
  }
  return overrides;
}
/*__STUDIO_WORKER_END:studioScheduleOverridesFromPayload__*/

export function studioBuildSuggestedScheduleMap(items, occupiedByPlatform = {}, now = new Date(), options = {}) {
  return maeBuildSuggestedScheduleMap(items, occupiedByPlatform, now, options);
}
/*__STUDIO_WORKER_END:studioBuildSuggestedScheduleMap__*/

export async function studioOccupiedSchedulesOrEmpty(env, options = {}) {
  // Only suggestions may fall back to empty. Any approval/MAE reservation must
  // explicitly require a complete, authoritative calendar and fail closed.
  if (options.requireComplete === true) {
    return studioLoadOccupiedSchedules(env, options);
  }
  try {
    return await studioLoadOccupiedSchedules(env, options);
  } catch (error) {
    console.warn("suggested schedule occupancy read failed", error);
    return {};
  }
}
/*__STUDIO_WORKER_END:studioOccupiedSchedulesOrEmpty__*/

export function studioDestinationScheduleStamp(current, key, stamps, _overrides) {
  const iso = stamps.get(key);
  if (!iso) return null;
  const currentIso = current ? String(f(current, "Scheduled_At") || "").trim() : "";
  if (!currentIso) return iso;
  const currentMs = Date.parse(currentIso);
  const nextMs = Date.parse(iso);
  const same = Number.isFinite(currentMs) && Number.isFinite(nextMs)
    && new Date(currentMs).toISOString() === new Date(nextMs).toISOString();
  // A stored 5:30 that lost its slot must be written. Matching times stay put.
  if (same) return null;
  return iso;
}
/*__STUDIO_WORKER_END:studioDestinationScheduleStamp__*/

export async function studioLoadPlanScheduleOccupancy(env, { excludeRequestId = "", profile = null } = {}) {
  const occupied = await studioOccupiedSchedulesOrEmpty(env, { profile });
  const absorb = (rows) => {
    for (const row of rows || []) {
      const requestIds = arrayOrEmpty(f(row, "Production_Request")).map((id) => String(id || "").trim());
      if (excludeRequestId && requestIds.includes(excludeRequestId)) continue;
      const brandId = studioFirstLinkedId(f(profile, "Brand"));
      if (brandId && !studioOccupiedLinkedIds(f(row, "Brand")).includes(brandId)) continue;
      const outputType = String(f(row, "Output_Type") || "").trim();
      const platform = String(f(row, "Platform") || "").trim();
      const ms = studioScheduleMs(f(row, "Scheduled_At"));
      if (!platform || ms == null) continue;
      const lane = maeScheduleLaneKey(platform, outputType) || platform.toLowerCase();
      (occupied[lane] ||= []).push(ms);
    }
  };
  if (studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)) {
    const now = Date.now();
    const rows = await listSupabasePlanScheduleRows(env, {
      brandAirtableId: studioFirstLinkedId(f(profile, "Brand")),
      startIso: new Date(now - STUDIO_OCCUPIED_LOOKBACK_MS).toISOString(),
      endIso: new Date(now + STUDIO_OCCUPIED_HORIZON_MS).toISOString(),
    });
    absorb(rows);
    return occupied;
  }
  try {
    const now = Date.now();
    const lookback = airtableFormulaEscape(new Date(now - STUDIO_OCCUPIED_LOOKBACK_MS).toISOString());
    const horizon = airtableFormulaEscape(new Date(now + STUDIO_OCCUPIED_HORIZON_MS).toISOString());
    const brandId = studioFirstLinkedId(f(profile, "Brand"));
    const brandName = String(f(profile, "Brand_Name") || "").trim();
    // ARRAYJOIN of a linked Brand field is the brand name, not the record id.
    // Matching only the id returned zero plan rows, so the next package never
    // saw the previous package and every first post landed on 5:30.
    const brandParts = [];
    if (brandId) {
      const id = airtableFormulaEscape(brandId);
      brandParts.push(`FIND("${id}",ARRAYJOIN({Brand})&"")`);
      brandParts.push(`FIND("${id}",{Brand}&"")`);
    }
    if (brandName) brandParts.push(`FIND("${airtableFormulaEscape(brandName)}",ARRAYJOIN({Brand})&"")`);
    const brandClause = brandParts.length ? `,OR(${brandParts.join(",")})` : "";
    const rows = await listRecords(env, PRODUCTION_REQUEST_OUTPUT_TABLE, {
      limit: STUDIO_OCCUPIED_LIST_LIMIT,
      sortField: "Scheduled_At",
      sortDirection: "asc",
      filterFormula: `AND({Enabled}=1,{Scheduled_At}!="",IS_AFTER({Scheduled_At},DATETIME_PARSE("${lookback}")),IS_BEFORE({Scheduled_At},DATETIME_PARSE("${horizon}"))${brandClause})`,
      fields: ["Platform", "Output_Type", "Scheduled_At", "Production_Request", "Brand"],
    });
    absorb(rows);
  } catch (error) {
    console.warn("pending plan schedule occupancy read failed", error);
  }
  return occupied;
}
/*__STUDIO_WORKER_END:studioLoadPlanScheduleOccupancy__*/

export function studioInsightsObservationsTable(env) {
  return env.STUDIO_INSIGHTS_OBSERVATIONS_TABLE_ID || STUDIO_INSIGHTS_OBSERVATIONS_TABLE;
}
/*__STUDIO_WORKER_END:studioInsightsObservationsTable__*/

export function studioInsightsLearnedTable(env) {
  return env.STUDIO_INSIGHTS_LEARNED_TABLE_ID || STUDIO_INSIGHTS_LEARNED_TABLE;
}
/*__STUDIO_WORKER_END:studioInsightsLearnedTable__*/

export function studioInsightsDbEnabled(env) {
  // Learned models can live in Pipeline Settings under write SoR without PAT.
  if (studioWriteSource(env) === "supabase") return true;
  return Boolean(env.AIRTABLE_PAT && env.AIRTABLE_BASE_ID);
}
/*__STUDIO_WORKER_END:studioInsightsDbEnabled__*/

export function studioChicagoMonthDay(iso, when = new Date()) {
  const date = new Date(iso || when);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      month: "numeric",
      day: "numeric",
    }).formatToParts(date);
    const month = Number(parts.find((part) => part.type === "month")?.value);
    const day = Number(parts.find((part) => part.type === "day")?.value);
    if (!Number.isFinite(month) || month < 1 || !Number.isFinite(day) || day < 1) return null;
    return { month, day };
  } catch {
    return null;
  }
}
/*__STUDIO_WORKER_END:studioChicagoMonthDay__*/

export function studioChicagoSeason(iso, when = new Date()) {
  const parts = studioChicagoMonthDay(iso, when);
  if (!parts) return "winter";
  const md = parts.month * 100 + parts.day;
  // Astronomical-ish Northern Hemisphere seasons in Chicago local time.
  // Month-only mapping made Sep 1–21 default to Fall while it is still summer.
  if (md >= 1221 || md < 320) return "winter";
  if (md < 621) return "spring";
  if (md < 922) return "summer";
  return "fall";
}
/*__STUDIO_WORKER_END:studioChicagoSeason__*/

export function studioNormalizeInsightsSeason(value, fallback = studioChicagoSeason()) {
  const raw = String(value || "").trim().toLowerCase();
  if (raw === "all") return "all";
  return STUDIO_INSIGHTS_SEASONS.includes(raw) ? raw : fallback;
}
/*__STUDIO_WORKER_END:studioNormalizeInsightsSeason__*/

export function studioSeasonLabel(season) {
  if (season === "winter") return "Winter";
  if (season === "spring") return "Spring";
  if (season === "summer") return "Summer";
  if (season === "fall") return "Fall";
  return "All seasons";
}
/*__STUDIO_WORKER_END:studioSeasonLabel__*/

export function studioAnalyzeCaption(caption) {
  const raw = String(caption || "").trim();
  const text = raw.slice(0, 500);
  const hashtags = (text.match(/#[\w\u0080-\uFFFF]+/g) || []).length;
  let emoji = 0;
  try {
    emoji = (text.match(/\p{Extended_Pictographic}/gu) || []).length;
  } catch {
    emoji = 0;
  }
  return {
    text: text || null,
    length: raw.length,
    hashtags,
    emoji,
    has_question: /\?/.test(text),
    has_cta: STUDIO_INSIGHTS_CTA_PATTERN.test(text),
  };
}
/*__STUDIO_WORKER_END:studioAnalyzeCaption__*/

export function studioInsightsEngagementScore(post) {
  const engagement = Number(post?.views || 0) + Number(post?.likes || 0) + Number(post?.comments || 0);
  return Math.round((1 + Math.log1p(Math.max(0, engagement)) / 10) * 1000) / 1000;
}
/*__STUDIO_WORKER_END:studioInsightsEngagementScore__*/

export function studioInsightsObservationKey(source, platform, handle, publishedAt, externalPostId) {
  const src = String(source || "similar_account").trim().toLowerCase();
  const plat = String(platform || "").trim().toLowerCase();
  const acct = String(handle || "first_party").trim().toLowerCase();
  const stamp = String(publishedAt || externalPostId || "").trim();
  const external = String(externalPostId || stamp).trim();
  return `${src}:${plat}:${acct}:${external}`.slice(0, 180);
}
/*__STUDIO_WORKER_END:studioInsightsObservationKey__*/

export function studioInsightsLearnedKey(profile, platform, outputType, season, metricType) {
  return [
    studioNormalizeSimilarProfile(profile),
    String(platform || "all").trim().toLowerCase(),
    String(outputType || "all").trim().toLowerCase(),
    studioNormalizeInsightsSeason(season, "all"),
    String(metricType || "post_time").trim().toLowerCase(),
  ].join("|");
}
/*__STUDIO_WORKER_END:studioInsightsLearnedKey__*/

export function studioInsightsNumberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
/*__STUDIO_WORKER_END:studioInsightsNumberOrNull__*/

export function studioInsightsObservationFields(post, meta = {}) {
  const publishedAt = post?.published_at || null;
  const weekdayHour = publishedAt ? studioChicagoWeekdayHour(publishedAt) : null;
  const caption = studioAnalyzeCaption(post?.caption);
  const platform = String(meta.platform || post?.platform || "").trim();
  const handle = String(meta.handle || post?.handle || "first_party").trim();
  const source = String(meta.source || post?.source || "similar_account").trim().toLowerCase();
  const externalPostId = String(post?.external_post_id || post?.platform_post_id || publishedAt || "").trim();
  const firstParty = source === "first_party";
  return {
    Observation_Key: String(meta.observation_key || "").trim()
      || studioInsightsObservationKey(source, platform, handle, publishedAt, externalPostId),
    Source: firstParty ? "first_party" : "similar_account",
    Profile: studioNormalizeSimilarProfile(meta.profile || post?.profile || "chicago"),
    Platform: platform,
    Account_Handle: handle,
    Platform_Output_Type: String(meta.output_type || post?.output_type || "").trim() || null,
    Published_At: publishedAt,
    Chicago_Weekday: weekdayHour?.day || null,
    Chicago_Hour: Number.isFinite(weekdayHour?.hour) ? weekdayHour.hour : null,
    Chicago_Season: studioChicagoSeason(publishedAt),
    Views: firstParty ? studioInsightsNumberOrNull(post?.views) : (Number(post?.views || 0) || 0),
    Likes: firstParty ? studioInsightsNumberOrNull(post?.likes) : (Number(post?.likes || 0) || 0),
    Comments: firstParty ? studioInsightsNumberOrNull(post?.comments) : (Number(post?.comments || 0) || 0),
    Engagement_Score: studioInsightsEngagementScore(post),
    Caption: caption.text || null,
    Caption_Length: caption.length,
    Hashtag_Count: caption.hashtags,
    Emoji_Count: caption.emoji,
    Caption_Has_CTA: caption.has_cta,
    Caption_Has_Question: caption.has_question,
    External_Post_ID: externalPostId || null,
    Fetched_At: meta.fetched_at || new Date().toISOString(),
    Active: true,
    ...(firstParty ? {
      Platform_Output_Record_ID: meta.platform_output_record_id || null,
      Content_Profile_Record_ID: meta.content_profile_record_id || null,
      Measurement_Bucket: meta.measurement_bucket || post?.measurement_bucket || null,
      Age_Hours: studioInsightsNumberOrNull(meta.age_hours ?? post?.age_hours),
      Shares: studioInsightsNumberOrNull(post?.shares),
      Reach: studioInsightsNumberOrNull(post?.reach),
      Saves: studioInsightsNumberOrNull(post?.saves),
      Total_Interactions: studioInsightsNumberOrNull(post?.total_interactions),
      Engaged_Views: studioInsightsNumberOrNull(post?.engaged_views),
      Watch_Time_Sec: studioInsightsNumberOrNull(post?.watch_time_sec),
      Average_View_Duration_Sec: studioInsightsNumberOrNull(post?.average_view_duration_sec),
      Average_Percentage_Viewed: studioInsightsNumberOrNull(post?.average_percentage_viewed),
      Audience_Gained: studioInsightsNumberOrNull(post?.audience_gained),
      Audience_Lost: studioInsightsNumberOrNull(post?.audience_lost),
      Duration_Sec: studioInsightsNumberOrNull(post?.duration_sec),
      Platform_Metrics_JSON: JSON.stringify(post?.platform_metrics || {}),
    } : {}),
  };
}
/*__STUDIO_WORKER_END:studioInsightsObservationFields__*/

export function studioInsightsObservationToPost(record) {
  const source = String(f(record, "Source") || "similar_account").trim().toLowerCase();
  const firstParty = source === "first_party";
  return {
    platform: String(f(record, "Platform") || "").trim().toLowerCase(),
    handle: String(f(record, "Account_Handle") || "").trim(),
    profile: studioNormalizeSimilarProfile(f(record, "Profile")),
    output_type: String(f(record, "Platform_Output_Type") || "").trim(),
    published_at: f(record, "Published_At"),
    views: firstParty ? studioInsightsNumberOrNull(f(record, "Views")) : (Number(f(record, "Views") || 0) || 0),
    likes: firstParty ? studioInsightsNumberOrNull(f(record, "Likes")) : (Number(f(record, "Likes") || 0) || 0),
    comments: firstParty ? studioInsightsNumberOrNull(f(record, "Comments")) : (Number(f(record, "Comments") || 0) || 0),
    shares: studioInsightsNumberOrNull(f(record, "Shares")),
    reach: studioInsightsNumberOrNull(f(record, "Reach")),
    saves: studioInsightsNumberOrNull(f(record, "Saves")),
    total_interactions: studioInsightsNumberOrNull(f(record, "Total_Interactions")),
    engaged_views: studioInsightsNumberOrNull(f(record, "Engaged_Views")),
    watch_time_sec: studioInsightsNumberOrNull(f(record, "Watch_Time_Sec")),
    average_view_duration_sec: studioInsightsNumberOrNull(f(record, "Average_View_Duration_Sec")),
    average_percentage_viewed: studioInsightsNumberOrNull(f(record, "Average_Percentage_Viewed")),
    audience_gained: studioInsightsNumberOrNull(f(record, "Audience_Gained")),
    audience_lost: studioInsightsNumberOrNull(f(record, "Audience_Lost")),
    duration_sec: studioInsightsNumberOrNull(f(record, "Duration_Sec")),
    age_hours: studioInsightsNumberOrNull(f(record, "Age_Hours")),
    measurement_bucket: String(f(record, "Measurement_Bucket") || "").trim() || null,
    platform_output_record_id: String(f(record, "Platform_Output_Record_ID") || "").trim() || null,
    content_profile_record_id: String(f(record, "Content_Profile_Record_ID") || "").trim() || null,
    external_post_id: String(f(record, "External_Post_ID") || "").trim() || null,
    fetched_at: f(record, "Fetched_At") || null,
    platform_metrics_json: String(f(record, "Platform_Metrics_JSON") || "").trim() || null,
    caption: String(f(record, "Caption") || "").trim(),
    source,
    season: studioNormalizeInsightsSeason(f(record, "Chicago_Season")),
    caption_length: Number(f(record, "Caption_Length") || 0) || 0,
    hashtag_count: Number(f(record, "Hashtag_Count") || 0) || 0,
    emoji_count: Number(f(record, "Emoji_Count") || 0) || 0,
    caption_has_cta: Boolean(f(record, "Caption_Has_CTA")),
    caption_has_question: Boolean(f(record, "Caption_Has_Question")),
    engagement_score: Number(f(record, "Engagement_Score") || 0) || 0,
  };
}
/*__STUDIO_WORKER_END:studioInsightsObservationToPost__*/

export function studioInsightsPlatformMatches(wanted, actual) {
  const target = String(wanted || "").trim().toLowerCase();
  const value = String(actual || "").trim().toLowerCase();
  if (!target) return true;
  if (value === target) return true;
  if (target.includes(value) || value.includes(target)) return true;
  if (target.includes("instagram") && value.includes("instagram")) return true;
  if (target.includes("youtube") && value.includes("youtube")) return true;
  if (target.includes("facebook") && value.includes("facebook")) return true;
  if (target.includes("tiktok") && value.includes("tiktok")) return true;
  return false;
}
/*__STUDIO_WORKER_END:studioInsightsPlatformMatches__*/

export function studioInsightsOutputTypeMatches(wanted, actual) {
  const target = String(wanted || "").trim().toLowerCase();
  const value = String(actual || "").trim().toLowerCase();
  if (!target) return true;
  if (!value) return true;
  if (value === target) return true;
  if (value.includes(target) || target.includes(value)) return true;
  return false;
}
/*__STUDIO_WORKER_END:studioInsightsOutputTypeMatches__*/

export function studioInsightsSeasonFilterFormula(season) {
  const normalized = studioNormalizeInsightsSeason(season, "all");
  if (normalized === "all") return null;
  return `{Chicago_Season}='${normalized}'`;
}
/*__STUDIO_WORKER_END:studioInsightsSeasonFilterFormula__*/

export async function studioInsightsObservationsStore(env) {
  const row = await studioSettingsByName(env, STUDIO_INSIGHTS_OBSERVATIONS_SETTING).catch(() => null);
  let store = {};
  try {
    const parsed = JSON.parse(String(f(row, "Setting_Value") || f(row, "Value") || "{}"));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) store = parsed;
  } catch { /* empty store */ }
  return store;
}
/*__STUDIO_WORKER_END:studioInsightsObservationsStore__*/

export function studioInsightsPruneObservationStore(store, maxPerProfile = STUDIO_INSIGHTS_OBSERVATIONS_MAX_PER_PROFILE) {
  const byProfile = new Map();
  for (const [key, fields] of Object.entries(store || {})) {
    if (!fields || typeof fields !== "object") continue;
    const profile = studioNormalizeSimilarProfile(fields.Profile || "chicago");
    if (!byProfile.has(profile)) byProfile.set(profile, []);
    byProfile.get(profile).push([key, fields]);
  }
  const next = {};
  for (const rows of byProfile.values()) {
    rows.sort((a, b) => String(b[1]?.Published_At || "").localeCompare(String(a[1]?.Published_At || "")));
    for (const [key, fields] of rows.slice(0, Math.max(20, Number(maxPerProfile) || 400))) {
      next[key] = fields;
    }
  }
  return next;
}
/*__STUDIO_WORKER_END:studioInsightsPruneObservationStore__*/

export async function studioInsightsSaveObservationsStore(env, store) {
  const pruned = studioInsightsPruneObservationStore(store);
  await studioUpsertSetting(
    env,
    STUDIO_INSIGHTS_OBSERVATIONS_SETTING,
    JSON.stringify(pruned),
    "Studio Insights observation rows (Airtable archive frozen).",
  );
  return pruned;
}
/*__STUDIO_WORKER_END:studioInsightsSaveObservationsStore__*/

export async function studioInsightsFindObservation(env, observationKey) {
  const key = String(observationKey || "").trim();
  if (!key) return null;
  if (studioWriteSource(env) === "supabase") {
    const store = await studioInsightsObservationsStore(env);
    const fields = store[key];
    if (!fields || typeof fields !== "object") return null;
    return { id: `settings:${key}`, fields: { ...fields, Observation_Key: key } };
  }
  const rows = await listRecords(env, studioInsightsObservationsTable(env), {
    limit: 1,
    filterFormula: `{Observation_Key}='${key.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`,
  }).catch(() => []);
  return rows[0] || null;
}
/*__STUDIO_WORKER_END:studioInsightsFindObservation__*/

export async function studioInsightsUpsertObservation(env, fields) {
  const key = String(fields?.Observation_Key || "").trim();
  if (!key) return null;
  if (studioWriteSource(env) === "supabase") {
    const store = await studioInsightsObservationsStore(env);
    store[key] = { ...fields, Observation_Key: key, Active: fields?.Active !== false };
    await studioInsightsSaveObservationsStore(env, store);
    return { id: `settings:${key}`, fields: store[key] };
  }
  const existing = await studioInsightsFindObservation(env, key);
  if (existing?.id) {
    return airtableFetch(env, studioInsightsObservationsTable(env), existing.id, {
      method: "PATCH",
      body: JSON.stringify({ fields, typecast: true }),
    });
  }
  const created = await airtableFetch(env, studioInsightsObservationsTable(env), "", {
    method: "POST",
    body: JSON.stringify({ records: [{ fields }], typecast: true }),
  });
  return created?.records?.[0] || null;
}
/*__STUDIO_WORKER_END:studioInsightsUpsertObservation__*/

// #5098: apply many observation rows with ONE read and ONE save of the store.
// Same per-key merge as studioInsightsUpsertObservation applied in order.
export async function studioInsightsUpsertObservationFieldsBatch(env, fieldsList) {
  const prepared = (Array.isArray(fieldsList) ? fieldsList : []).filter((fields) => String(fields?.Observation_Key || "").trim());
  if (!prepared.length) return { upserted: 0 };
  if (studioWriteSource(env) !== "supabase") {
    for (const fields of prepared) await studioInsightsUpsertObservation(env, fields);
    return { upserted: prepared.length };
  }
  const store = await studioInsightsObservationsStore(env);
  for (const fields of prepared) {
    const key = String(fields.Observation_Key).trim();
    store[key] = { ...fields, Observation_Key: key, Active: fields?.Active !== false };
  }
  await studioInsightsSaveObservationsStore(env, store);
  return { upserted: prepared.length };
}
/*__STUDIO_WORKER_END:studioInsightsUpsertObservationFieldsBatch__*/

export async function studioInsightsUpsertObservations(env, posts, meta = {}) {
  if (!studioInsightsDbEnabled(env) || !Array.isArray(posts) || !posts.length) return { upserted: 0 };
  const prepared = posts
    .map((post) => studioInsightsObservationFields(post, meta))
    .filter((fields) => String(fields?.Observation_Key || "").trim());
  if (!prepared.length) return { upserted: 0 };
  if (studioWriteSource(env) === "supabase") {
    const store = await studioInsightsObservationsStore(env);
    for (const fields of prepared) {
      const key = fields.Observation_Key;
      store[key] = { ...fields, Observation_Key: key, Active: fields?.Active !== false };
    }
    await studioInsightsSaveObservationsStore(env, store);
    return { upserted: prepared.length };
  }
  const keyClauses = prepared.map((fields) => `{Observation_Key}='${String(fields.Observation_Key).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`);
  const existingRows = await listRecords(env, studioInsightsObservationsTable(env), {
    limit: prepared.length,
    filterFormula: prepared.length === 1 ? keyClauses[0] : `OR(${keyClauses.join(",")})`,
  }).catch(() => []);
  const byKey = new Map((existingRows || []).map((row) => [String(f(row, "Observation_Key") || ""), row]));
  const toCreate = [];
  const toPatch = [];
  for (const fields of prepared) {
    const found = byKey.get(fields.Observation_Key);
    if (found?.id) toPatch.push({ id: found.id, fields });
    else toCreate.push({ fields });
  }
  let upserted = 0;
  const tableId = studioInsightsObservationsTable(env);
  for (let i = 0; i < toCreate.length; i += 10) {
    const chunk = toCreate.slice(i, i + 10);
    try {
      await airtableFetch(env, tableId, "", {
        method: "POST",
        body: JSON.stringify({ records: chunk, typecast: true }),
      });
      upserted += chunk.length;
    } catch (error) {
      console.warn("insights observation create batch failed", error);
    }
  }
  for (let i = 0; i < toPatch.length; i += 10) {
    const chunk = toPatch.slice(i, i + 10);
    try {
      await airtableFetch(env, tableId, "", {
        method: "PATCH",
        body: JSON.stringify({ records: chunk, typecast: true }),
      });
      upserted += chunk.length;
    } catch (error) {
      console.warn("insights observation patch batch failed", error);
    }
  }
  return { upserted };
}
/*__STUDIO_WORKER_END:studioInsightsUpsertObservations__*/

export async function studioInsightsLoadObservations(env, options = {}) {
  if (!studioInsightsDbEnabled(env)) return [];
  const profile = studioNormalizeSimilarProfile(options.profile || "chicago");
  const limit = Math.max(20, Math.min(500, Number(options.limit) || 250));
  let rows = [];
  if (studioWriteSource(env) === "supabase") {
    const store = await studioInsightsObservationsStore(env);
    const seasonWanted = studioNormalizeInsightsSeason(options.season, "all");
    const sourceWanted = String(options.source || "").trim().toLowerCase();
    rows = Object.entries(store)
      .map(([key, fields]) => ({ id: `settings:${key}`, fields: { ...fields, Observation_Key: key } }))
      .filter((row) => f(row, "Active") !== false)
      .filter((row) => studioNormalizeSimilarProfile(f(row, "Profile")) === profile)
      .filter((row) => seasonWanted === "all" || studioNormalizeInsightsSeason(f(row, "Chicago_Season")) === seasonWanted)
      .filter((row) => !sourceWanted || String(f(row, "Source") || "").trim().toLowerCase() === sourceWanted)
      .sort((a, b) => String(f(b, "Published_At") || "").localeCompare(String(f(a, "Published_At") || "")))
      .slice(0, limit);
  } else {
    const parts = [`{Active}=1`, `{Profile}='${profile}'`];
    const seasonFormula = studioInsightsSeasonFilterFormula(options.season);
    if (seasonFormula) parts.push(seasonFormula);
    if (options.source) parts.push(`{Source}='${String(options.source).replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`);
    rows = await listRecords(env, studioInsightsObservationsTable(env), {
      limit,
      sortField: "Published_At",
      sortDirection: "desc",
      filterFormula: `AND(${parts.join(",")})`,
    }).catch(() => []);
  }
  const filtered = (rows || [])
    .map(studioInsightsObservationToPost)
    .filter((row) => row.published_at)
    .filter((row) => studioInsightsPlatformMatches(options.platform, row.platform))
    .filter((row) => studioInsightsOutputTypeMatches(options.output_type, row.output_type));
  if (String(options.source || "").toLowerCase() === "first_party" && !options.include_history) {
    return studioInsightsLatestFirstPartyPosts(filtered);
  }
  return filtered;
}
/*__STUDIO_WORKER_END:studioInsightsLoadObservations__*/

export function parseSimilarAccountStatusCache(raw) {
  try {
    const parsed = JSON.parse(String(raw || "{}"));
    const accounts = parsed?.accounts && typeof parsed.accounts === "object" ? parsed.accounts : {};
    return { as_of: parsed?.as_of || null, accounts };
  } catch {
    return { as_of: null, accounts: {} };
  }
}
/*__STUDIO_WORKER_END:parseSimilarAccountStatusCache__*/

export async function studioLoadSimilarAccountStatusCache(env) {
  const cacheRow = await studioSettingsByName(env, STUDIO_SIMILAR_ACCOUNT_STATUS_SETTING).catch(() => null);
  if (cacheRow) return parseSimilarAccountStatusCache(f(cacheRow, "Setting_Value"));
  const legacyRow = await studioSettingsByName(env, STUDIO_SIMILAR_TIMES_SETTING).catch(() => null);
  return parseSimilarTimesCache(f(legacyRow, "Setting_Value"));
}
/*__STUDIO_WORKER_END:studioLoadSimilarAccountStatusCache__*/

export function studioSlimSimilarStatusCache(cache) {
  const accounts = {};
  for (const [key, entry] of Object.entries(cache?.accounts || {})) {
    const posts = Array.isArray(entry?.posts) ? entry.posts.length : Number(entry?.posts || 0) || 0;
    accounts[key] = {
      platform: entry?.platform || null,
      handle: entry?.handle || null,
      profile: entry?.profile || "chicago",
      status: entry?.status || "pending",
      error: entry?.error ? String(entry.error).slice(0, 160) : null,
      fetched_at: entry?.fetched_at || null,
      posts,
    };
  }
  return { as_of: cache?.as_of || null, accounts };
}
/*__STUDIO_WORKER_END:studioSlimSimilarStatusCache__*/

export async function studioSaveSimilarAccountStatusCache(env, cache) {
  await studioUpsertSetting(
    env,
    STUDIO_SIMILAR_ACCOUNT_STATUS_SETTING,
    JSON.stringify(studioSlimSimilarStatusCache(cache)),
    "Similar-account fetch status metadata. Post observations persist in Studio Insights Observations."
  );
}
/*__STUDIO_WORKER_END:studioSaveSimilarAccountStatusCache__*/

export async function studioInsightsMigrateCacheToDb(env) {
  const legacyRow = await studioSettingsByName(env, STUDIO_SIMILAR_TIMES_SETTING).catch(() => null);
  const cache = parseSimilarTimesCache(f(legacyRow, "Setting_Value"));
  let migrated = 0;
  for (const [key, entry] of Object.entries(cache.accounts || {})) {
    const posts = Array.isArray(entry?.posts) ? entry.posts : [];
    if (!posts.length) continue;
    const result = await studioInsightsUpsertObservations(env, posts.map((post) => ({
      ...post,
      platform: entry.platform,
      handle: entry.handle,
      profile: entry.profile,
      source: "similar_account",
    })), {
      platform: entry.platform,
      handle: entry.handle,
      profile: entry.profile,
      source: "similar_account",
      fetched_at: entry.fetched_at || cache.as_of || new Date().toISOString(),
    });
    migrated += result.upserted || 0;
    cache.accounts[key] = {
      platform: entry.platform,
      handle: entry.handle,
      profile: entry.profile || "chicago",
      status: entry.status,
      error: entry.error || null,
      fetched_at: entry.fetched_at || null,
      posts: posts.length,
    };
  }
  if (migrated) {
    cache.as_of = cache.as_of || new Date().toISOString();
    await studioSaveSimilarAccountStatusCache(env, cache);
  }
  return { migrated };
}
/*__STUDIO_WORKER_END:studioInsightsMigrateCacheToDb__*/

export function studioInsightsBuildCaptionLearned(posts) {
  const scored = (posts || []).filter((post) => String(post.caption || "").trim());
  if (!scored.length) return null;
  const weighted = scored.map((post) => ({
    post,
    weight: studioInsightsEngagementScore(post),
  }));
  const totalWeight = weighted.reduce((sum, row) => sum + row.weight, 0) || weighted.length;
  const avg = (selector, fallback = 0) => weighted.reduce((sum, row) => sum + selector(row.post) * row.weight, 0) / totalWeight || fallback;
  const ctaRate = weighted.filter((row) => row.post.caption_has_cta).reduce((sum, row) => sum + row.weight, 0) / totalWeight;
  const questionRate = weighted.filter((row) => row.post.caption_has_question).reduce((sum, row) => sum + row.weight, 0) / totalWeight;
  const patterns = {
    avg_caption_length: Math.round(avg((post) => post.caption_length)),
    avg_hashtags: Math.round(avg((post) => post.hashtag_count) * 10) / 10,
    avg_emojis: Math.round(avg((post) => post.emoji_count) * 10) / 10,
    cta_rate: Math.round(ctaRate * 100),
    question_rate: Math.round(questionRate * 100),
    top_captions: weighted
      .sort((a, b) => b.weight - a.weight || b.post.likes - a.post.likes)
      .slice(0, 3)
      .map((row) => ({
        caption: String(row.post.caption || "").slice(0, 220),
        likes: row.post.likes,
        views: row.post.views,
      })),
  };
  const bits = [];
  if (patterns.avg_caption_length) bits.push(`~${patterns.avg_caption_length} chars`);
  if (patterns.avg_hashtags) bits.push(`${patterns.avg_hashtags} hashtags`);
  if (patterns.avg_emojis) bits.push(`${patterns.avg_emojis} emojis`);
  if (patterns.cta_rate >= 35) bits.push("CTA language");
  if (patterns.question_rate >= 25) bits.push("questions");
  return {
    patterns,
    label: bits.length ? `Captions: ${bits.join(" · ")}` : "Captions: keep concise with local detail",
    sample_size: scored.length,
    score: Math.round(totalWeight * 10) / 10,
  };
}
/*__STUDIO_WORKER_END:studioInsightsBuildCaptionLearned__*/

export function studioInsightsLearnedFromHeatmap(heatmap, source, season, platform, outputType) {
  if (!heatmap?.suggested || heatmap.sample_size < STUDIO_SIMILAR_TIMES_MIN_SAMPLE) return null;
  const seasonLabel = studioSeasonLabel(season);
  return {
    days: heatmap.suggested.days,
    windows: heatmap.suggested.windows,
    label: `${seasonLabel} · ${heatmap.suggested.label}`,
    sample_size: heatmap.sample_size,
    score: heatmap.buckets?.[0]?.score || heatmap.sample_size,
    source,
    platform,
    output_type: outputType || "all",
    season,
    metric_type: "post_time",
  };
}
/*__STUDIO_WORKER_END:studioInsightsLearnedFromHeatmap__*/

export async function studioInsightsFindLearned(env, learnedKey) {
  const key = String(learnedKey || "").trim();
  if (!key) return null;
  // Keep helpers inside this extract so the split Worker rebuild includes them.
  const preferSettings = studioWriteSource(env) === "supabase";
  if (preferSettings) {
    const row = await studioSettingsByName(env, STUDIO_INSIGHTS_LEARNED_SETTING).catch(() => null);
    let store = {};
    try {
      const parsed = JSON.parse(String(f(row, "Setting_Value") || f(row, "Value") || "{}"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) store = parsed;
    } catch { /* empty store */ }
    const fields = store[key];
    if (!fields || typeof fields !== "object") return null;
    return { id: `settings:${key}`, fields: { ...fields, Learned_Key: key } };
  }
  const rows = await listRecords(env, studioInsightsLearnedTable(env), {
    limit: 1,
    filterFormula: `{Learned_Key}='${key.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`,
  }).catch(() => []);
  return rows[0] || null;
}
/*__STUDIO_WORKER_END:studioInsightsFindLearned__*/

export async function studioInsightsUpsertLearned(env, payload) {
  const key = studioInsightsLearnedKey(payload.profile, payload.platform, payload.output_type, payload.season, payload.metric_type);
  const fields = {
    Learned_Key: key,
    Profile: studioNormalizeSimilarProfile(payload.profile),
    Platform: String(payload.platform || "all").trim() || "all",
    Output_Type: String(payload.output_type || "all").trim() || "all",
    Season: studioNormalizeInsightsSeason(payload.season, "all"),
    Metric_Type: payload.metric_type === "caption" ? "caption" : "post_time",
    Days: Array.isArray(payload.days) ? payload.days.join(",") : null,
    Windows: Array.isArray(payload.windows) ? payload.windows.join(",") : null,
    Label: payload.label || null,
    Caption_Patterns_JSON: payload.caption_patterns ? JSON.stringify(payload.caption_patterns) : null,
    Sample_Size: Number(payload.sample_size || 0) || 0,
    Score: Number(payload.score || 0) || 0,
    Source: payload.source || "blended",
    As_Of: new Date().toISOString(),
  };
  if (studioWriteSource(env) === "supabase") {
    const row = await studioSettingsByName(env, STUDIO_INSIGHTS_LEARNED_SETTING).catch(() => null);
    let store = {};
    try {
      const parsed = JSON.parse(String(f(row, "Setting_Value") || f(row, "Value") || "{}"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) store = parsed;
    } catch { /* empty store */ }
    store[key] = fields;
    await studioUpsertSetting(
      env,
      STUDIO_INSIGHTS_LEARNED_SETTING,
      JSON.stringify(store),
      "Studio Insights learned post-time/caption models (Airtable archive frozen).",
    );
    return { id: `settings:${key}`, fields };
  }
  const existing = await studioInsightsFindLearned(env, key);
  if (existing?.id) {
    return airtableFetch(env, studioInsightsLearnedTable(env), existing.id, {
      method: "PATCH",
      body: JSON.stringify({ fields, typecast: true }),
    });
  }
  const created = await airtableFetch(env, studioInsightsLearnedTable(env), "", {
    method: "POST",
    body: JSON.stringify({ records: [{ fields }], typecast: true }),
  });
  return created?.records?.[0] || null;
}
/*__STUDIO_WORKER_END:studioInsightsUpsertLearned__*/

export async function studioInsightsLoadLearned(env, options = {}) {
  if (!studioInsightsDbEnabled(env)) return null;
  const key = studioInsightsLearnedKey(
    options.profile,
    options.platform,
    options.output_type,
    options.season,
    options.metric_type || "post_time"
  );
  const row = await studioInsightsFindLearned(env, key);
  if (!row) return null;
  let captionPatterns = null;
  try {
    captionPatterns = JSON.parse(String(f(row, "Caption_Patterns_JSON") || ""));
  } catch {
    captionPatterns = null;
  }
  const days = String(f(row, "Days") || "").split(",").map((part) => part.trim()).filter(Boolean);
  const windows = String(f(row, "Windows") || "").split(",").map((part) => part.trim()).filter(Boolean);
  return {
    profile: studioNormalizeSimilarProfile(f(row, "Profile")),
    platform: String(f(row, "Platform") || "").trim(),
    output_type: String(f(row, "Output_Type") || "").trim(),
    season: studioNormalizeInsightsSeason(f(row, "Season"), "all"),
    metric_type: String(f(row, "Metric_Type") || "post_time").trim(),
    days,
    windows,
    label: String(f(row, "Label") || "").trim(),
    caption_patterns: captionPatterns,
    sample_size: Number(f(row, "Sample_Size") || 0) || 0,
    score: Number(f(row, "Score") || 0) || 0,
    source: String(f(row, "Source") || "").trim(),
    as_of: f(row, "As_Of") || null,
  };
}
/*__STUDIO_WORKER_END:studioInsightsLoadLearned__*/

export function studioInsightsLatestFirstPartyPosts(posts) {
  const latest = new Map();
  for (const post of posts || []) {
    const key = post.platform_output_record_id || post.external_post_id || [post.platform, post.published_at, post.caption].join("|");
    const existing = latest.get(key);
    const currentTime = Date.parse(post.fetched_at || "") || 0;
    const existingTime = Date.parse(existing?.fetched_at || "") || 0;
    if (!existing || currentTime >= existingTime) latest.set(key, post);
  }
  return [...latest.values()];
}
/*__STUDIO_WORKER_END:studioInsightsLatestFirstPartyPosts__*/

export async function studioRecomputeInsightsLearned(env, options = {}) {
  if (!studioInsightsDbEnabled(env)) return { updated: 0 };
  const profile = studioNormalizeSimilarProfile(options.profile || "chicago");
  const platform = String(options.platform || "").trim();
  const outputType = String(options.output_type || "").trim();
  const seasons = options.season ? [studioNormalizeInsightsSeason(options.season)] : STUDIO_INSIGHTS_SEASONS;
  let updated = 0;
  for (const season of seasons) {
    const firstParty = await studioInsightsLoadObservations(env, {
      profile,
      platform,
      output_type: outputType,
      season,
      source: "first_party",
      limit: 250,
    });
    const similar = await studioInsightsLoadObservations(env, {
      profile,
      platform,
      season,
      source: "similar_account",
      limit: 250,
    });
    const latestFirstParty = studioInsightsLatestFirstPartyPosts(firstParty);
    const firstHeatmap = studioBuildSimilarHeatmap(latestFirstParty);
    const similarHeatmap = studioBuildSimilarHeatmap(similar);
    const firstLearned = studioInsightsLearnedFromHeatmap(firstHeatmap, "first_party", season, platform, outputType);
    const similarLearned = studioInsightsLearnedFromHeatmap(similarHeatmap, "similar_accounts", season, platform, outputType);
    if (firstLearned) {
      await studioInsightsUpsertLearned(env, { ...firstLearned, profile, metric_type: "post_time" });
      updated += 1;
    }
    if (similarLearned) {
      await studioInsightsUpsertLearned(env, { ...similarLearned, profile, metric_type: "post_time" });
      updated += 1;
    }
    const captionLearned = studioInsightsBuildCaptionLearned([...latestFirstParty, ...similar]);
    if (captionLearned) {
      await studioInsightsUpsertLearned(env, {
        profile,
        platform: platform || "all",
        output_type: outputType || "all",
        season,
        metric_type: "caption",
        label: captionLearned.label,
        caption_patterns: captionLearned.patterns,
        sample_size: captionLearned.sample_size,
        score: captionLearned.score,
        source: latestFirstParty.length && similar.length ? "blended" : latestFirstParty.length ? "first_party" : "similar_accounts",
      });
      updated += 1;
    }
  }
  return { updated, profile };
}
/*__STUDIO_WORKER_END:studioRecomputeInsightsLearned__*/

export async function studioIngestFirstPartyObservations() {
  return { upserted: 0, managed_by: "studioSweepPublishedInsights" };
}
/*__STUDIO_WORKER_END:studioIngestFirstPartyObservations__*/

export function studioInsightsResolveSeason(url) {
  return studioNormalizeInsightsSeason(url?.searchParams?.get("season") || url?.searchParams?.get("seasonal"));
}
/*__STUDIO_WORKER_END:studioInsightsResolveSeason__*/

export async function studioInsightsPostsForView(env, { accounts, theme, platform, season, cache, migrate = false }) {
  let posts = [];
  if (studioInsightsDbEnabled(env)) {
    try {
      // Migration is one-shot/admin work. Never run it on schedule suggestion reads —
      // re-upserting legacy cache posts from every Pipeline row 500s the Worker.
      if (migrate) await studioInsightsMigrateCacheToDb(env);
      posts = await studioInsightsLoadObservations(env, {
        profile: theme,
        platform,
        season,
        source: "similar_account",
        limit: 300,
      });
    } catch (error) {
      console.warn("insights observation read failed", error);
    }
  }
  if (!posts.length) {
    const timed = studioTimedWatchlistAccounts(accounts, theme, platform);
    for (const row of timed) {
      const entry = cache?.accounts?.[studioSimilarAccountKey(row.platform, row.handle)] || {};
      const rowPosts = Array.isArray(entry.posts) ? entry.posts : [];
      for (const post of rowPosts) posts.push({ ...post, platform: row.platform, handle: row.handle, profile: row.profile || theme });
    }
  }
  return posts;
}
/*__STUDIO_WORKER_END:studioInsightsPostsForView__*/

export function studioNormalizeSimilarProfile(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "chicago";
  if (raw === "la" || raw === "los angeles" || raw === "losangeles" || raw === "los-angeles") return "la";
  if (raw === "nyc" || raw === "new york" || raw === "newyork" || raw === "new-york") return "nyc";
  if (raw === "miami" || raw === "miami shining" || raw === "miamishining") return "miami";
  if (raw === "chicago" || raw === "chicago shining" || raw === "chicagoshining") return "chicago";
  return profileSetupSlug(raw) || studioNormalizeProfileKey(raw) || "chicago";
}
/*__STUDIO_WORKER_END:studioNormalizeSimilarProfile__*/

export function studioSimilarProfileLabel(theme) {
  return studioCityLabel(studioNormalizeSimilarProfile(theme), {});
}
/*__STUDIO_WORKER_END:studioSimilarProfileLabel__*/

export function parseSimilarWatchlist(raw) {
  try {
    const parsed = JSON.parse(String(raw || "[]"));
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((row) => ({
        platform: String(row?.platform || "").trim().toLowerCase(),
        handle: String(row?.handle || row?.username || row?.url || "").trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?facebook\.com\//i, "").replace(/\/$/, ""),
        source: String(row?.source || "").trim() || null,
        profile: studioNormalizeSimilarProfile(row?.profile || row?.theme || "chicago"),
      }))
      .filter((row) => row.handle && STUDIO_WATCHLIST_PLATFORMS.has(row.platform));
  } catch {
    return [];
  }
}
/*__STUDIO_WORKER_END:parseSimilarWatchlist__*/

export function studioSimilarAccountKey(platform, handle) {
  return `${String(platform || "").toLowerCase()}:${String(handle || "").toLowerCase()}`;
}
/*__STUDIO_WORKER_END:studioSimilarAccountKey__*/

export function parseSimilarTimesCache(raw) {
  try {
    const parsed = JSON.parse(String(raw || "{}"));
    const accounts = parsed?.accounts && typeof parsed.accounts === "object" ? parsed.accounts : {};
    return { as_of: parsed?.as_of || null, accounts };
  } catch {
    return { as_of: null, accounts: {} };
  }
}
/*__STUDIO_WORKER_END:parseSimilarTimesCache__*/

export function studioChicagoWeekdayHour(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    weekday: "short",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value || "";
  const weekday = get("weekday");
  const hour = Number(get("hour"));
  if (!STUDIO_HEATMAP_DAYS.includes(weekday) || !Number.isFinite(hour)) return null;
  return { day: weekday, hour };
}
/*__STUDIO_WORKER_END:studioChicagoWeekdayHour__*/

export function studioHeatmapWindow(hour) {
  const n = Number(hour);
  if (!Number.isFinite(n)) return "00:00-06:00";
  if (n < 6) return "00:00-06:00";
  const start = n - (n % 2);
  const end = (start + 2) % 24;
  const pad = (value) => String(value).padStart(2, "0");
  return `${pad(start)}:00-${pad(end)}:00`;
}
/*__STUDIO_WORKER_END:studioHeatmapWindow__*/

export function studioBuildSimilarHeatmap(posts) {
  const map = new Map();
  for (const post of posts || []) {
    const parts = studioChicagoWeekdayHour(post.published_at);
    if (!parts) continue;
    const window = studioHeatmapWindow(parts.hour);
    const key = `${parts.day}|${window}`;
    const engagement = Number(post.likes || 0) + Number(post.views || 0);
    const weight = 1 + Math.log1p(Math.max(0, engagement)) / 10;
    const current = map.get(key) || { day: parts.day, window, posts: 0, score: 0, platforms: new Set() };
    current.posts += 1;
    current.score += weight;
    if (post.platform) current.platforms.add(post.platform);
    map.set(key, current);
  }
  const buckets = [...map.values()]
    .map((row) => ({
      day: row.day,
      window: row.window,
      posts: row.posts,
      score: Math.round(row.score * 10) / 10,
      platforms: [...row.platforms],
    }))
    .sort((a, b) => b.score - a.score || b.posts - a.posts || STUDIO_HEATMAP_DAYS.indexOf(a.day) - STUDIO_HEATMAP_DAYS.indexOf(b.day));
  const top = buckets.slice(0, 3);
  const suggested = top.length
    ? {
        days: [...new Set(top.map((row) => row.day))],
        windows: [...new Set(top.map((row) => row.window))],
        label: `Similar accounts · ${top[0].day} ${top[0].window}`,
      }
    : null;
  return { buckets, suggested, sample_size: (posts || []).length };
}
/*__STUDIO_WORKER_END:studioBuildSimilarHeatmap__*/

export function studioOwnScheduleHeatmap(byPlatform) {
  const map = new Map();
  let total = 0;
  for (const [platform, times] of Object.entries(byPlatform || {})) {
    for (const ms of times || []) {
      const parts = studioChicagoWeekdayHour(new Date(ms).toISOString());
      if (!parts) continue;
      const window = studioHeatmapWindow(parts.hour);
      const key = `${parts.day}|${window}`;
      const current = map.get(key) || { day: parts.day, window, count: 0, platforms: [] };
      current.count += 1;
      if (!current.platforms.includes(platform)) current.platforms.push(platform);
      map.set(key, current);
      total += 1;
    }
  }
  return { total, buckets: [...map.values()] };
}
/*__STUDIO_WORKER_END:studioOwnScheduleHeatmap__*/

export function studioMergeSeedWatchlist(accounts) {
  const have = new Set((accounts || []).map((row) => studioSimilarAccountKey(row.platform, row.handle)));
  const extra = STUDIO_SIMILAR_SEEDS.filter((row) => !have.has(studioSimilarAccountKey(row.platform, row.handle)));
  return extra.length ? [...accounts, ...extra.map((item) => ({ ...item }))] : accounts;
}
/*__STUDIO_WORKER_END:studioMergeSeedWatchlist__*/

export async function studioReadSimilarWatchlist(env) {
  const row = await studioSettingsByName(env, STUDIO_SIMILAR_WATCHLIST_SETTING).catch(() => null);
  const existing = parseSimilarWatchlist(f(row, "Setting_Value"));
  if (existing.length) return studioMergeSeedWatchlist(existing);
  return STUDIO_SIMILAR_SEEDS.map((item) => ({ ...item }));
}
/*__STUDIO_WORKER_END:studioReadSimilarWatchlist__*/

export async function studioEnsureSimilarWatchlist(env) {
  const row = await studioSettingsByName(env, STUDIO_SIMILAR_WATCHLIST_SETTING);
  const existing = parseSimilarWatchlist(f(row, "Setting_Value"));
  const accounts = existing.length
    ? studioMergeSeedWatchlist(existing)
    : STUDIO_SIMILAR_SEEDS.map((item) => ({ ...item }));
  if (!existing.length || accounts.length !== existing.length) {
    await studioUpsertSetting(
      env,
      STUDIO_SIMILAR_WATCHLIST_SETTING,
      JSON.stringify(accounts),
      "Similar-account watchlist. YouTube is swept for public post times. Instagram timing is paused pending Meta business_discovery permission; TikTok and Facebook stay on the list for operator review."
    );
  }
  return accounts;
}
/*__STUDIO_WORKER_END:studioEnsureSimilarWatchlist__*/

export async function studioResolveSimilarTimesTheme(env, url, authorization) {
  const raw = String(url?.searchParams?.get("profile") || url?.searchParams?.get("theme") || "").trim();
  if (!raw) return "chicago";
  const normalized = studioNormalizeSimilarProfile(raw);
  if (!authorization) return normalized;
  const profiles = await resolveAuthorizedContentProfiles(env, authorization).catch(() => []);
  const found = profiles.find((record) =>
    record.id === raw
      || studioThemeForProfile(record) === normalized
      || String(f(record, "Profile_Name") || "").trim().toLowerCase() === raw.toLowerCase()
      || String(f(record, "Market_Name") || "").trim().toLowerCase() === raw.toLowerCase()
  );
  return found ? studioThemeForProfile(found) : normalized;
}
/*__STUDIO_WORKER_END:studioResolveSimilarTimesTheme__*/

export function studioTimedWatchlistAccounts(accounts, theme, platform) {
  const wantedPlatform = String(platform || "").trim().toLowerCase();
  return (accounts || []).filter((row) => {
    if (!STUDIO_SIMILAR_TIMED_PLATFORMS.has(row.platform)) return false;
    if (theme && (row.profile || "chicago") !== theme) return false;
    if (wantedPlatform && row.platform !== wantedPlatform && !wantedPlatform.includes(row.platform)) return false;
    return true;
  });
}
/*__STUDIO_WORKER_END:studioTimedWatchlistAccounts__*/

export function studioManualSweepWatchlistAccounts(accounts, theme, platform) {
  const wantedPlatform = String(platform || "").trim().toLowerCase();
  return (accounts || []).filter((row) => {
    if (row.platform !== "youtube" && row.platform !== "instagram") return false;
    if (theme && (row.profile || "chicago") !== theme) return false;
    if (wantedPlatform && row.platform !== wantedPlatform && !wantedPlatform.includes(row.platform)) return false;
    return true;
  });
}
/*__STUDIO_WORKER_END:studioManualSweepWatchlistAccounts__*/

export function studioSimilarAccountStale(entry, now = Date.now()) {
  if (!entry?.fetched_at) return true;
  const ts = Date.parse(entry.fetched_at);
  return !Number.isFinite(ts) || now - ts > STUDIO_SIMILAR_TIMES_TTL_MS;
}
/*__STUDIO_WORKER_END:studioSimilarAccountStale__*/

export function studioNormalizeSimilarStatus(entry) {
  const status = String(entry?.status || "").trim();
  const error = String(entry?.error || "");
  if (status === "needs_permission" || status === "needs_key" || status === "unavailable" || status === "ok" || status === "pending") return status;
  if (/permission|#10/i.test(error)) return "needs_permission";
  if (/YouTube API key is missing|YOUTUBE_API_KEY/i.test(error)) return "needs_key";
  return status || (entry?.fetched_at ? "ok" : "pending");
}
/*__STUDIO_WORKER_END:studioNormalizeSimilarStatus__*/

export function studioInsightsBuildOverview({ posts, accounts, timed, reference, cache, heatmap, season }) {
  const rows = Array.isArray(posts) ? posts : [];
  const likes = rows.reduce((sum, post) => sum + (Number(post.likes) || 0), 0);
  const views = rows.reduce((sum, post) => sum + (Number(post.views) || 0), 0);
  const comments = rows.reduce((sum, post) => sum + (Number(post.comments) || 0), 0);
  const withCaption = rows.filter((post) => String(post.caption || "").trim()).length;
  const byPlatform = {};
  for (const post of rows) {
    const key = String(post.platform || "unknown").toLowerCase() || "unknown";
    byPlatform[key] = (byPlatform[key] || 0) + 1;
  }
  const accountStatuses = (timed || []).map((row) => {
    const entry = cache?.accounts?.[studioSimilarAccountKey(row.platform, row.handle)] || {};
    return studioNormalizeSimilarStatus(entry);
  });
  const timedOk = accountStatuses.filter((status) => status === "ok").length;
  const top = Array.isArray(heatmap?.buckets) ? heatmap.buckets[0] : null;
  const earliest = rows
    .map((post) => Date.parse(post.published_at))
    .filter((ts) => Number.isFinite(ts))
    .sort((a, b) => a - b)[0];
  const latest = rows
    .map((post) => Date.parse(post.published_at))
    .filter((ts) => Number.isFinite(ts))
    .sort((a, b) => b - a)[0];
  return {
    posts: rows.length,
    accounts_timed: (timed || []).length,
    accounts_timed_ok: timedOk,
    accounts_reference: (reference || []).length,
    likes,
    views,
    comments,
    avg_likes: rows.length ? Math.round(likes / rows.length) : 0,
    avg_views: rows.length ? Math.round(views / rows.length) : 0,
    captions: withCaption,
    by_platform: byPlatform,
    top_window: top ? { day: top.day, window: top.window, posts: top.posts, score: top.score } : null,
    season,
    earliest_published_at: Number.isFinite(earliest) ? new Date(earliest).toISOString() : null,
    latest_published_at: Number.isFinite(latest) ? new Date(latest).toISOString() : null,
    as_of: cache?.as_of || null,
  };
}
/*__STUDIO_WORKER_END:studioInsightsBuildOverview__*/

export function studioBuildSimilarTimesView({ accounts, cache, theme, platform, season, posts: providedPosts, own_schedule: providedOwn, occupiedMs = [] }) {
  const timed = studioTimedWatchlistAccounts(accounts, theme, platform);
  const reference = (accounts || []).filter((row) => !STUDIO_SIMILAR_TIMED_PLATFORMS.has(row.platform) && (!theme || (row.profile || "chicago") === theme));
  const posts = Array.isArray(providedPosts) ? providedPosts : [];
  const accountViews = timed.map((row) => {
    const entry = cache?.accounts?.[studioSimilarAccountKey(row.platform, row.handle)] || {};
    const rowPosts = posts.filter((post) => post.platform === row.platform && String(post.handle || "").toLowerCase() === String(row.handle || "").toLowerCase());
    const cachedCount = Number(entry.posts);
    const postCount = rowPosts.length || (Number.isFinite(cachedCount) ? cachedCount : (Array.isArray(entry.posts) ? entry.posts.length : 0));
    return {
      platform: row.platform,
      handle: row.handle,
      source: row.source,
      profile: row.profile || theme,
      status: studioNormalizeSimilarStatus(entry),
      posts: postCount,
      fetched_at: entry.fetched_at || null,
      error: entry.error || null,
    };
  });
  const heatmap = studioBuildSimilarHeatmap(posts);
  const captionLearned = studioInsightsBuildCaptionLearned(posts);
  const overview = studioInsightsBuildOverview({ posts, accounts, timed, reference, cache, heatmap, season });
  const stale = timed.filter((row) => studioSimilarAccountStale(cache?.accounts?.[studioSimilarAccountKey(row.platform, row.handle)]));
  const label = studioSimilarProfileLabel(theme);
  const seasonLabel = studioSeasonLabel(season);
  let message;
  if (!timed.length) {
    message = `No Instagram or YouTube handles for ${label} yet. Add some on Operations. TikTok and Facebook handles stay listed for review; we cannot read their post times.`;
  } else if (!heatmap.sample_size) {
    const needPerm = accountViews.some((row) => row.status === "needs_permission");
    const needKey = accountViews.some((row) => row.status === "needs_key");
    if (needPerm && needKey) {
      message = `${label} watchlist is saved. Instagram needs Meta business_discovery permission. YouTube needs YOUTUBE_API_KEY. TikTok and Facebook handles stay on the list for review; those apps do not give us other accounts' post times.`;
    } else if (needPerm) {
      message = `${label} Instagram lookups are blocked by Meta permission #10 (business_discovery). TikTok and Facebook handles stay listed for review; we cannot read their post times.`;
    } else if (needKey) {
      message = `${label} YouTube timing needs YOUTUBE_API_KEY in Pipeline Settings or the Worker.`;
    } else {
      message = stale.length
        ? `Watchlist saved for ${label}. Public YouTube timing fills in after the next insights sweep; Instagram timing is paused.`
        : `Public YouTube lookup found no dated posts for the ${label} watchlist yet. Instagram timing is paused.`;
    }
  } else if (heatmap.sample_size < STUDIO_SIMILAR_TIMES_MIN_SAMPLE) {
    message = `${heatmap.sample_size} ${seasonLabel.toLowerCase()} posts so far for ${label}. Need ${STUDIO_SIMILAR_TIMES_MIN_SAMPLE} before this beats industry defaults.`;
  } else {
    message = `${seasonLabel} timing for ${label} uses historical similar-account posts stored in Studio Insights. Suggested times never auto-apply.`;
  }
  return {
    timezone: studioScheduleTimeZoneFromTheme(theme),
    profile: theme,
    profile_label: label,
    season,
    season_label: seasonLabel,
    source: heatmap.sample_size >= STUDIO_SIMILAR_TIMES_MIN_SAMPLE ? "similar_accounts" : "insufficient",
    storage: posts.length ? "database" : "cache",
    sample_size: heatmap.sample_size,
    overview,
    accounts: accountViews,
    reference_accounts: reference.map((row) => ({ platform: row.platform, handle: row.handle, source: row.source, profile: row.profile || theme })),
    buckets: heatmap.buckets,
    windows: STUDIO_HEATMAP_WINDOWS,
    own_schedule: providedOwn && typeof providedOwn === "object"
      ? { total: Number(providedOwn.total) || 0, buckets: Array.isArray(providedOwn.buckets) ? providedOwn.buckets : [] }
      : { total: 0, buckets: [] },
    suggested: heatmap.suggested,
    suggested_iso: studioSuggestedLocalDatetime(MAE_PRIORITY_SCHEDULE_WINDOWS, new Date(), {
          occupiedMs: occupiedMs || [],
          timeZone: studioScheduleTimeZoneFromTheme(theme),
        }),
    caption: captionLearned,
    as_of: cache?.as_of || null,
    remaining_to_sweep: stale.length,
    message,
  };
}
/*__STUDIO_WORKER_END:studioBuildSimilarTimesView__*/

export async function getInsightsWatchlist(request, env) {
  const accounts = await studioEnsureSimilarWatchlist(env);
  return respond(request, env, {
    ok: true,
    accounts,
    message: accounts.length
      ? "Similar-account watchlist loaded. YouTube can be timed from public posts. Instagram timing is paused pending Meta permission; TikTok and Facebook are reference only."
      : "Add a YouTube handle to start similar-account timing.",
  });
}
/*__STUDIO_WORKER_END:getInsightsWatchlist__*/

export async function putInsightsWatchlist(request, env) {
  let payload;
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }
  const accounts = parseSimilarWatchlist(JSON.stringify(payload?.accounts || payload || []));
  await studioUpsertSetting(
    env,
    STUDIO_SIMILAR_WATCHLIST_SETTING,
    JSON.stringify(accounts),
    "Similar-account watchlist. Editable. YouTube is swept for public post times. Instagram timing is paused pending Meta business_discovery permission; TikTok and Facebook stay listed for review."
  );
  return respond(request, env, { ok: true, accounts });
}
/*__STUDIO_WORKER_END:putInsightsWatchlist__*/

export async function studioLoadSimilarTimesView(env, url, authorization) {
  const theme = await studioResolveSimilarTimesTheme(env, url, authorization);
  const platform = String(url?.searchParams?.get("platform") || "").trim().toLowerCase();
  const season = studioInsightsResolveSeason(url);
  const accounts = await studioEnsureSimilarWatchlist(env);
  const cache = await studioLoadSimilarAccountStatusCache(env);
  const [posts, occupiedByPlatform] = await Promise.all([
    studioInsightsPostsForView(env, { accounts, theme, platform, season, cache }),
    studioLoadOccupiedSchedules(env, {
      profile: await (async () => {
        let profileId = null;
        try { profileId = requestedProfileId(url); } catch { profileId = null; }
        return resolveWorkingContentProfile(env, authorization, profileId).catch(() => null);
      })(),
    }).catch((error) => {
      console.warn("similar-times own schedule overlay failed", error);
      return {};
    }),
  ]);
  return studioBuildSimilarTimesView({
    accounts,
    cache,
    theme,
    platform,
    season,
    posts,
    own_schedule: studioOwnScheduleHeatmap(occupiedByPlatform),
    occupiedMs: studioFlattenOccupiedByPlatform(occupiedByPlatform),
  });
}


/*__STUDIO_WORKER_END:studioLoadSimilarTimesView__*/

export async function studioInsightsSafeJson(response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body?.error?.message || body?.error || body?.message || ("HTTP " + response.status));
    error.status = response.status;
    throw error;
  }
  return body;
}
/*__STUDIO_WORKER_END:studioInsightsSafeJson__*/

export async function studioInsightsMetaIdentity(id, token, version, fields) {
  if (!id || !token) return null;
  const url = new URL("https://graph.facebook.com/" + version + "/" + encodeURIComponent(id));
  url.searchParams.set("fields", fields);
  return studioInsightsSafeJson(await fetch(url.toString(), {
    headers: { Authorization: "Bearer " + token, Accept: "application/json" },
  }));
}
/*__STUDIO_WORKER_END:studioInsightsMetaIdentity__*/

export function studioInsightsConnectionStateFromError(error) {
  const status = Number(error?.status || 0);
  const message = sanitizeAnalyticsError(error);
  // A provider or auth-worker 5xx is a service failure, not proof that the
  // account owner needs OAuth consent. Never recommend reconnecting on 5xx.
  const auth = status >= 500 ? false : status === 400 || status === 401 || status === 403
    || /permission|oauth|token|authoriz|scope|credential/i.test(message);
  return {
    status: auth ? "needs_authorization" : "error",
    error: message,
  };
}
/*__STUDIO_WORKER_END:studioInsightsConnectionStateFromError__*/

export function studioInsightsLatestSyncByPlatform(rows) {
  const result = {};
  for (const row of rows || []) {
    const platform = String(f(row, "Platform") || "").trim();
    if (!platform) continue;
    const current = result[platform] || { last_successful_sync: null, last_attempt: null, last_error: null };
    const success = f(row, "Insights_As_Of");
    const attempt = f(row, "Insights_Last_Attempt_At");
    if (success && (!current.last_successful_sync || Date.parse(success) > Date.parse(current.last_successful_sync))) {
      current.last_successful_sync = success;
    }
    if (attempt && (!current.last_attempt || Date.parse(attempt) > Date.parse(current.last_attempt))) {
      current.last_attempt = attempt;
      current.last_error = String(f(row, "Insights_Last_Error") || "").trim() || null;
    }
    result[platform] = current;
  }
  return result;
}
/*__STUDIO_WORKER_END:studioInsightsLatestSyncByPlatform__*/

export async function getInsightsConnections(request, env, url, authorization) {
  const profile = await resolveWorkingContentProfile(env, authorization, requestedProfileId(url));
  const theme = studioThemeForProfile(profile);
  const settings = await studioActivePipelineSettings(env, [
    "FACEBOOK_PAGE_ID",
    "FACEBOOK_PAGE_ACCESS_TOKEN",
    "FACEBOOK_PAGE_ID",
    "FACEBOOK_GRAPH_API_VERSION",
    "INSTAGRAM_BUSINESS_ACCOUNT_ID",
    "YOUTUBE_CHANNEL_ID",
    "YOUTUBE_UPLOAD_SERVICE_URL",
    "YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET",
    "TIKTOK_WORKER_BASE_URL",
  ], profile).catch(() => ({}));
  const version = String(settings.FACEBOOK_GRAPH_API_VERSION || "v26.0").replace(/^\/+|\/+$/g, "");
  const token = settings.FACEBOOK_PAGE_ACCESS_TOKEN || env.FACEBOOK_PAGE_ACCESS_TOKEN || "";
  const profileFormula = contentProfileFilterFormula(profile);
  const outputRows = await listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, {
    limit: 250,
    filterFormula: "AND(" + profileFormula + ",{Published_At}!=\"\",{Test_Run_ID}=BLANK())",
    fields: [
      "Platform",
      "Platform_Post_ID",
      "Platform_Media_ID",
      "Platform_Post_URL",
      "YouTube_Video_ID",
      "TikTok_Draft_Public_Post_IDs_JSON",
      "IG_Carousel_Published_Media_ID",
      "IG_Story_Post_ID",
      "FB_Slideshow_Meta_Video_ID",
      "Manual_Published_URL",
      "Published_At",
      "Insights_As_Of",
      "Insights_Last_Attempt_At",
      "Insights_Last_Error",
    ],
    sortField: "Published_At",
    sortDirection: "desc",
  }).catch(() => []);
  const sync = studioInsightsLatestSyncByPlatform(outputRows);
  const recentOutputForPlatform = (platform) => (outputRows || []).find((row) => {
    if (String(f(row, "Platform") || "").trim() !== platform) return false;
    return Boolean(nativePlatformId(platform, studioOutputNativeIdFields(row)));
  }) || null;

  const result = {
    instagram: {
      platform: "Instagram", status: "needs_authorization", account_name: null,
      account_id: settings.INSTAGRAM_BUSINESS_ACCOUNT_ID || null, reconnect_url: null, error: null,
    },
    facebook: {
      platform: "Facebook", status: "needs_authorization", account_name: null,
      account_id: settings.FACEBOOK_PAGE_ID || null, reconnect_url: null, error: null,
    },
    youtube: {
      platform: "YouTube", status: "needs_authorization", account_name: null,
      account_id: settings.YOUTUBE_CHANNEL_ID || null, reconnect_url: null, error: null,
    },
    tiktok: {
      platform: "TikTok", status: "needs_authorization", account_name: null,
      account_id: null,
      reconnect_url: settings.TIKTOK_WORKER_BASE_URL ? String(settings.TIKTOK_WORKER_BASE_URL).replace(/\/+$/, "") + "/tiktok/connect" : null,
      error: null,
    },
  };

  await Promise.all([
    (async () => {
      if (!token || !settings.FACEBOOK_PAGE_ID) {
        result.facebook.error = "Page analytics authorization is not configured for this profile.";
        return;
      }
      try {
        const page = await studioInsightsMetaIdentity(settings.FACEBOOK_PAGE_ID, token, version, "id,name");
        result.facebook.account_name = page?.name || null;
        result.facebook.account_id = page?.id || settings.FACEBOOK_PAGE_ID;
        result.facebook.status = "connected";
        // Page identity is the authorization proof. Individual historical posts,
        // Reels, or Stories can age out or use a media-specific object ID without
        // meaning the Page token is unauthorized.
        const sample = recentOutputForPlatform("Facebook");
        if (sample) {
          try {
            await fetchFacebookOwnedPostAnalytics({
              postId: nativePlatformId("Facebook", studioOutputNativeIdFields(sample)),
              pageId: result.facebook.account_id,
              token,
              version,
            });
          } catch (sampleError) {
            result.facebook.sync_warning = sanitizeAnalyticsError(sampleError);
          }
        }
      } catch (error) {
        Object.assign(result.facebook, studioInsightsConnectionStateFromError(error));
      }
    })(),
    (async () => {
      if (!token || !settings.INSTAGRAM_BUSINESS_ACCOUNT_ID) {
        result.instagram.error = "Instagram professional-account analytics authorization is not configured for this profile.";
        return;
      }
      try {
        const ig = await studioInsightsMetaIdentity(settings.INSTAGRAM_BUSINESS_ACCOUNT_ID, token, version, "id,username,name");
        result.instagram.account_name = ig?.username ? "@" + ig.username : (ig?.name || null);
        result.instagram.account_id = ig?.id || settings.INSTAGRAM_BUSINESS_ACCOUNT_ID;
        result.instagram.status = "connected";
        // Account identity is the authorization proof. A single historical output
        // can contain a container/legacy media ID that is no longer queryable; that
        // must not paint the whole account as unauthorized.
        const sample = recentOutputForPlatform("Instagram");
        if (sample) {
          try {
            await fetchInstagramOwnedMediaAnalytics({
              postId: nativePlatformId("Instagram", studioOutputNativeIdFields(sample)),
              token,
              version,
            });
          } catch (sampleError) {
            result.instagram.sync_warning = sanitizeAnalyticsError(sampleError);
          }
        }
      } catch (error) {
        Object.assign(result.instagram, studioInsightsConnectionStateFromError(error));
      }
    })(),
    (async () => {
      const base = String(settings.YOUTUBE_UPLOAD_SERVICE_URL || "").trim().replace(/\/+$/, "");
      const secret = settings.YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET || env.YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET || "";
      if (!base) {
        result.youtube.status = "error";
        result.youtube.error = "YouTube uploader service is not configured for this profile.";
        return;
      }
      try {
        const response = await fetch(base + "/youtube/oauth/status", {
          headers: {
            Accept: "application/json",
            ...(secret ? { "X-SM-Pipeline-Key": secret } : {}),
          },
        });
        if (response.status === 404) {
          result.youtube.status = "error";
          result.youtube.error = "YouTube uploader is reachable but is running an older build without /youtube/oauth/status. Sync and restart this profile's uploader service.";
          return;
        }
        // A 401/403 at this protected *service* endpoint means the Studio
        // service key is rejected. Google consent cannot repair that key.
        if (response.status === 401 || response.status === 403) {
          result.youtube.status = "error";
          result.youtube.error = "YouTube uploader service authentication failed. Verify this profile's uploader shared secret matches the uploader service; do not reconnect Google OAuth until the service key is fixed.";
          return;
        }
        const body = await studioInsightsSafeJson(response);
        result.youtube.account_name = body?.channel_title || null;
        result.youtube.account_id = body?.channel_id || result.youtube.account_id;
        result.youtube.status = body?.refresh_ok && body?.analytics_read_ok
          ? "connected"
          : "needs_authorization";
        result.youtube.error = result.youtube.status === "connected"
          ? null
          : (body?.analytics_error || body?.error || "YouTube Analytics authorization is required.");
        if (result.youtube.status === "connected" && body?.data_api_quota_exceeded) {
          result.youtube.sync_warning = "YouTube Data API quota exceeded; analytics remain connected, but channel identity is temporarily unavailable.";
        } else if (result.youtube.status === "connected" && body?.channel_identity_error) {
          result.youtube.sync_warning = "Analytics are connected; channel identity check is temporarily unavailable: "
            + String(body.channel_identity_error).slice(0, 240);
        }
      } catch (error) {
        Object.assign(result.youtube, studioInsightsConnectionStateFromError(error));
      }
    })(),
    (async () => {
      const base = String(settings.TIKTOK_WORKER_BASE_URL || "").trim().replace(/\/+$/, "");
      if (!base) {
        result.tiktok.status = "error";
        result.tiktok.error = "TikTok auth worker is not configured for this profile.";
        return;
      }
      try {
        const body = await studioInsightsSafeJson(await fetch(base + "/tiktok/status", {
          headers: { Accept: "application/json" },
        }));
        result.tiktok.account_name = body?.creator_username ? "@" + body.creator_username : (body?.creator_nickname || null);
        result.tiktok.status = body?.authorized && body?.required_scopes_granted ? "connected" : "needs_authorization";
        result.tiktok.error = result.tiktok.status === "connected"
          ? null
          : (body?.authorized
            ? "TikTok OAuth is stored, but required permissions are missing. Reconnect this creator and grant all requested permissions, including video.list."
            : "Reconnect TikTok to grant owned-video analytics access.");
      } catch (error) {
        Object.assign(result.tiktok, studioInsightsConnectionStateFromError(error));
      }
    })(),
  ]);

  for (const item of Object.values(result)) {
    const activity = sync[item.platform] || {};
    item.last_successful_sync = activity.last_successful_sync || null;
    item.last_attempt = activity.last_attempt || null;

    // Account Connections is an account-health surface, not a per-post failure log.
    // Once the account itself is connected, historical post/story sync failures stay
    // in output diagnostics and must not appear as an account-level error.
    item.last_error = item.status === "connected"
      ? null
      : (activity.last_error || null);
  }

  return respond(request, env, {
    ok: true,
    profile: mapStudioContentProfile(profile),
    theme,
    connections: result,
  });
}
/*__STUDIO_WORKER_END:getInsightsConnections__*/

export function studioInsightsMilestoneSnapshot(snapshots, targetHours, toleranceHours) {
  const candidates = (snapshots || [])
    .filter((row) => Number.isFinite(Number(row.age_hours)))
    .map((row) => ({ row, delta: Math.abs(Number(row.age_hours) - targetHours) }))
    .filter((entry) => entry.delta <= toleranceHours)
    .sort((a, b) => a.delta - b.delta);
  const row = candidates[0]?.row;
  if (!row) return null;
  return {
    age_hours: row.age_hours,
    fetched_at: row.fetched_at,
    views: row.views,
    reach: row.reach,
    likes: row.likes,
    comments: row.comments,
    shares: row.shares,
    saves: row.saves,
    total_interactions: row.total_interactions,
    engaged_views: row.engaged_views,
    watch_time_sec: row.watch_time_sec,
    average_view_duration_sec: row.average_view_duration_sec,
    average_percentage_viewed: row.average_percentage_viewed,
    audience_gained: row.audience_gained,
    audience_lost: row.audience_lost,
    duration_sec: row.duration_sec,
  };
}
/*__STUDIO_WORKER_END:studioInsightsMilestoneSnapshot__*/

export async function getInsightsPosts(request, env, url, authorization) {
  const profile = await resolveWorkingContentProfile(env, authorization, requestedProfileId(url));
  const requested = Number(url.searchParams.get("limit") || 300);
  const limit = Math.max(1, Math.min(500, Number.isFinite(requested) ? Math.trunc(requested) : 300));
  const profileFormula = contentProfileFilterFormula(profile);
  const publishedFormula = "AND(" + profileFormula + ",{Published_At}!=\"\",{Do_Not_Publish}=0,{Test_Run_ID}=BLANK())";
  const theme = studioThemeForProfile(profile);
  const [outputs, contentRows, observations] = await Promise.all([
    listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, {
      limit,
      filterFormula: publishedFormula,
      fields: [
        "Output_ID",
        "Platform",
        "Platform_Output_Type",
        "Studio_Output_Type",
        "Output_Title",
        "Output_Caption",
        "Platform_Post_URL",
        "Published_At",
        "Content_Item",
        "Insights_Views",
        "Insights_Likes",
        "Insights_Comments",
        "Insights_Shares",
        "Insights_Reach",
        "Insights_Saves",
        "Insights_Watch_Time_Sec",
        "Insights_Total_Interactions",
        "Insights_Engaged_Views",
        "Insights_Avg_View_Duration_Sec",
        "Insights_Avg_Percentage_Viewed",
        "Insights_Audience_Gained",
        "Insights_Audience_Lost",
        "Insights_Duration_Sec",
        "Insights_Next_Sync_At",
        "Insights_Last_Attempt_At",
        "Insights_Last_Error",
        "Insights_As_Of",
        "Insights_Source",
      ],
      sortField: "Published_At",
      sortDirection: "desc",
    }),
    listRecords(env, env.AIRTABLE_CONTENT_TABLE_ID, {
      limit: 500,
      filterFormula: profileFormula,
      fields: [
        "Content_ID",
        "Content_Title",
        "Content_Type",
        "Content_Duration",
        "Primary_Location",
        "Neighborhood_or_Area",
        "Content_Themes",
        "Include_Voiceover",
        "Include_Background_Music",
        "Include_Thumbnail",
        "Video_Clip_Count",
      ],
      sortField: "Created_At",
      sortDirection: "desc",
    }),
    studioInsightsLoadObservations(env, {
      profile: theme,
      source: "first_party",
      include_history: true,
      limit: 500,
    }).catch(() => []),
  ]);
  const contentById = new Map((contentRows || []).map((row) => [row.id, row]));
  const snapshotsByOutput = new Map();
  for (const snapshot of observations || []) {
    const key = String(snapshot.platform_output_record_id || "").trim();
    if (!key) continue;
    if (!snapshotsByOutput.has(key)) snapshotsByOutput.set(key, []);
    snapshotsByOutput.get(key).push(snapshot);
  }
  const records = (outputs || []).map((row) => {
    const contentLinks = Array.isArray(f(row, "Content_Item")) ? f(row, "Content_Item") : [];
    const contentId = contentLinks[0] || null;
    const content = contentId ? contentById.get(contentId) : null;
    return {
      id: row.id,
      output_id: f(row, "Output_ID"),
      platform: f(row, "Platform"),
      platform_output_type: f(row, "Platform_Output_Type"),
      studio_output_type: f(row, "Studio_Output_Type"),
      output_title: f(row, "Output_Title"),
      output_caption: f(row, "Output_Caption"),
      platform_post_url: f(row, "Platform_Post_URL"),
      published_at: f(row, "Published_At"),
      content_item_id: contentId,
      insights_views: f(row, "Insights_Views"),
      insights_likes: f(row, "Insights_Likes"),
      insights_comments: f(row, "Insights_Comments"),
      insights_shares: f(row, "Insights_Shares"),
      insights_reach: f(row, "Insights_Reach"),
      insights_saves: f(row, "Insights_Saves"),
      insights_watch_time_sec: f(row, "Insights_Watch_Time_Sec"),
      insights_total_interactions: f(row, "Insights_Total_Interactions"),
      insights_engaged_views: f(row, "Insights_Engaged_Views"),
      insights_avg_view_duration_sec: f(row, "Insights_Avg_View_Duration_Sec"),
      insights_avg_percentage_viewed: f(row, "Insights_Avg_Percentage_Viewed"),
      insights_audience_gained: f(row, "Insights_Audience_Gained"),
      insights_audience_lost: f(row, "Insights_Audience_Lost"),
      insights_duration_sec: f(row, "Insights_Duration_Sec"),
      insights_next_sync_at: f(row, "Insights_Next_Sync_At"),
      insights_last_attempt_at: f(row, "Insights_Last_Attempt_At"),
      insights_last_error: f(row, "Insights_Last_Error"),
      insights_milestones: {
        h24: studioInsightsMilestoneSnapshot(snapshotsByOutput.get(row.id), 24, 12),
        d7: studioInsightsMilestoneSnapshot(snapshotsByOutput.get(row.id), 168, 48),
        d30: studioInsightsMilestoneSnapshot(snapshotsByOutput.get(row.id), 720, 120),
      },
      insights_as_of: f(row, "Insights_As_Of"),
      insights_source: f(row, "Insights_Source"),
      content: content ? {
        id: content.id,
        content_id: f(content, "Content_ID"),
        title: f(content, "Content_Title"),
        content_type: f(content, "Content_Type"),
        duration: f(content, "Content_Duration"),
        primary_location: String(f(content, "Primary_Location") || "").trim() || null,
        neighborhood_or_area: String(f(content, "Neighborhood_or_Area") || "").trim() || null,
        content_themes: f(content, "Content_Themes") || [],
        include_voiceover: f(content, "Include_Voiceover"),
        include_background_music: f(content, "Include_Background_Music"),
        include_thumbnail: f(content, "Include_Thumbnail"),
        video_clip_count: f(content, "Video_Clip_Count"),
      } : null,
    };
  });
  return respond(request, env, {
    ok: true,
    records,
    count: records.length,
    analytics_count: records.filter((row) => (
      row.insights_as_of || row.insights_source ||
      Number(row.insights_views || 0) || Number(row.insights_likes || 0) ||
      Number(row.insights_comments || 0) || Number(row.insights_shares || 0) ||
      Number(row.insights_reach || 0) || Number(row.insights_saves || 0)
    )).length,
    profile: mapStudioContentProfile(profile),
  });
}
/*__STUDIO_WORKER_END:getInsightsPosts__*/

export async function postInsightsChat(request, env, url, authorization) {
  void url;
  void authorization;
  let payload = {};
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }
  const question = String(payload?.question || "").trim().slice(0, 800);
  if (!question) throw new HttpError(400, "Ask a performance question");
  const context = payload?.context && typeof payload.context === "object" ? payload.context : {};
  const runnerUrl = String(env.PIPELINE_RUNNER_URL || "").trim().replace(/\/+$/, "");
  if (!runnerUrl) throw new HttpError(503, "AI analyst is not configured");
  const secret = String(env.PIPELINE_RUNNER_SHARED_SECRET || "");
  const dataText = JSON.stringify(context).slice(0, 32000);
  const prompt = [
    "You are the read-only Performance Analyst inside ChicagoShining Studio.",
    "Answer the operator's question using ONLY the supplied FIRST-PARTY analytics context for the operator's own authenticated accounts. Never invent metrics, posts, platforms, causes, audience traits, or missing values.",
    "Missing analytics are unknown, not zero. Distinguish correlation from causation. Treat groups with fewer than 3 sampled posts as directional only. If platform coverage is uneven, say so before comparing platforms.",
    "Use insights_milestones when present for 24-hour, 7-day, and 30-day growth comparisons; cite the actual measurement age because a milestone may be sampled near rather than exactly at the target.",
    "Be specific and useful. Cite post titles, sample sizes, views, interactions, engagement rates, content types, themes, or locations from the supplied data when relevant.",
    "Return a JSON object with exactly these keys: answer (string), evidence (array of short strings), caveats (array of short strings), follow_ups (array of 2 to 4 useful questions).",
    "Do not propose automatic publishing or make changes. You may recommend experiments or content ideas, but this analyst is read-only.",
    "",
    "Operator question:",
    question,
    "",
    "Analytics context:",
    dataText,
  ].join("\n");
  const response = await fetch(runnerUrl + "/jobs/autonomous-pick", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { "X-Pipeline-Secret": secret } : {}),
    },
    body: JSON.stringify({ prompt }),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new HttpError(
      response.status,
      body?.error || body?.message || ("AI analyst failed (" + response.status + ")")
    );
  }
  const parsed = body?.parsed;
  if (!parsed || typeof parsed !== "object") throw new HttpError(502, "AI analyst returned an invalid response");
  return respond(request, env, {
    ok: true,
    answer: String(parsed.answer || "").trim(),
    evidence: Array.isArray(parsed.evidence) ? parsed.evidence.map((item) => String(item)).slice(0, 8) : [],
    caveats: Array.isArray(parsed.caveats) ? parsed.caveats.map((item) => String(item)).slice(0, 6) : [],
    follow_ups: Array.isArray(parsed.follow_ups) ? parsed.follow_ups.map((item) => String(item)).slice(0, 4) : [],
    source: "openai-grounded-post-insights",
  });
}
/*__STUDIO_WORKER_END:postInsightsChat__*/

export async function getInsightsBestTimes(request, env, url, authorization) {
  const platform = String(url.searchParams.get("platform") || "").trim();
  const outputType = String(url.searchParams.get("output_type") || "").trim();
  const season = studioInsightsResolveSeason(url);
  const industry = studioIndustryBestWindows(platform, outputType);
  const seasonLabel = studioSeasonLabel(season);
  let occupancyProfile = null;
  try {
    occupancyProfile = await resolveWorkingContentProfile(env, authorization, requestedProfileId(url));
  } catch (error) {
    const themeHint = String(url.searchParams.get("profile") || "").trim().toLowerCase();
    const matches = await resolveAuthorizedContentProfiles(env, authorization).catch(() => []);
    occupancyProfile = (themeHint && matches.find((row) => studioThemeForProfile(row) === themeHint))
      || null;
    if (!occupancyProfile && error?.status !== 400) {
      occupancyProfile = await resolveWorkingContentProfile(env, authorization, null).catch(() => null);
    }
  }
  const occupiedByPlatform = await studioOccupiedSchedulesOrEmpty(env, { profile: occupancyProfile });
  const theme = await studioResolveSimilarTimesTheme(env, url, authorization).catch(() => "chicago");
  const timeZone = maeNormalizeTimeZone(
    url.searchParams.get("timezone")
      || (occupancyProfile ? studioScheduleTimeZoneForProfile(occupancyProfile) : studioScheduleTimeZoneFromTheme(theme))
  );
  const occupiedOpts = {
    occupiedMs: studioFlattenOccupiedByPlatform(occupiedByPlatform),
    platformOccupiedMs: studioOccupiedForPlatform(occupiedByPlatform, platform),
    timeZone,
  };
  const occupiedMsForClient = occupiedOpts.platformOccupiedMs;
  const maeIso = () => studioSuggestedLocalDatetime(MAE_PRIORITY_SCHEDULE_WINDOWS, new Date(), occupiedOpts);
  const industryPayload = (themeName = theme, note = null) => ({
    ok: true,
    timezone: timeZone,
    platform,
    output_type: outputType,
    season,
    season_label: seasonLabel,
    source: "mae_rotation",
    sample_size: 0,
    suggested: { days: [], windows: [...MAE_PRIORITY_SCHEDULE_WINDOWS], label: "MAE rotation (morning then afternoon then evening)" },
    suggested_iso: maeIso(),
    occupied_ms: occupiedMsForClient,
    occupied_count: occupiedMsForClient.length,
    similar: null,
    similar_sample_size: 0,
    similar_profile: themeName,
    caption: null,
    note: note || `${seasonLabel} stamps use MAE-first scheduling in ${timeZone}: Morning → Afternoon → Evening on Day 1, then Day 2 through the configured horizon (default 30). Each platform × output type is an independent lane. Once MAE is full, extras use each day's widest gap on the least-populated days. Overnight 10:30 PM–3:30 AM is never used.`,
  });

  try {
    // Keep this route cheap: Pipeline fires one request per Ready row.
    // No Airtable output dump, no legacy-cache migration, no second similar-posts pass for captions.
    const [firstParty, learned, similar, captionLearned] = await Promise.all([
      studioInsightsLoadObservations(env, {
        profile: theme,
        platform,
        output_type: outputType,
        season,
        source: "first_party",
        limit: 120,
      }).catch((error) => {
        console.warn("best-times first-party read failed", error);
        return [];
      }),
      studioInsightsLoadLearned(env, {
        profile: theme,
        platform,
        output_type: outputType,
        season,
        metric_type: "post_time",
      }).catch((error) => {
        console.warn("best-times learned read failed", error);
        return null;
      }),
      studioLoadSimilarTimesView(env, url, authorization).catch((error) => {
        console.warn("best-times similar read failed", error);
        return null;
      }),
      studioInsightsLoadLearned(env, {
        profile: theme,
        platform,
        output_type: outputType,
        season,
        metric_type: "caption",
      }).catch((error) => {
        console.warn("best-times caption learned read failed", error);
        return null;
      }),
    ]);

    const sample = (firstParty || []).filter((row) => row.views > 0 || row.likes > 0);
    const firstHeatmap = studioBuildSimilarHeatmap(sample);
    const firstSuggested = firstHeatmap.sample_size >= STUDIO_SIMILAR_TIMES_MIN_SAMPLE ? firstHeatmap.suggested : null;
    const useFirstParty = Boolean(firstSuggested);
    const useLearned = !useFirstParty && learned?.days?.length && learned?.windows?.length && learned.sample_size >= STUDIO_SIMILAR_TIMES_MIN_SAMPLE;
    const useSimilar = !useFirstParty && !useLearned && similar?.source === "similar_accounts" && similar.suggested;
    const captionFromSample = (!captionLearned?.caption_patterns && !captionLearned?.patterns)
      ? studioInsightsBuildCaptionLearned(sample)
      : null;
    const caption = captionLearned?.caption_patterns
      ? {
          label: captionLearned.label,
          patterns: captionLearned.caption_patterns,
          sample_size: captionLearned.sample_size,
          source: captionLearned.source || "historical",
        }
      : captionLearned?.patterns
        ? {
            label: captionLearned.label,
            patterns: captionLearned.patterns,
            sample_size: captionLearned.sample_size,
            source: "historical",
          }
        : captionFromSample
          ? {
              label: captionFromSample.label,
              patterns: captionFromSample.patterns,
              sample_size: captionFromSample.sample_size,
              source: "historical",
            }
          : null;

    return respond(request, env, {
      ok: true,
      timezone: timeZone,
      platform,
      output_type: outputType,
      season,
      season_label: seasonLabel,
      source: "mae_rotation",
      sample_size: useFirstParty ? firstHeatmap.sample_size : useLearned ? learned.sample_size : useSimilar ? similar.sample_size : sample.length,
      suggested: { days: [], windows: [...MAE_PRIORITY_SCHEDULE_WINDOWS], label: "MAE rotation (morning then afternoon then evening)" },
      suggested_iso: maeIso(),
      occupied_ms: occupiedMsForClient,
      occupied_count: occupiedMsForClient.length,
      similar: similar?.suggested || null,
      similar_sample_size: similar?.sample_size || 0,
      similar_profile: similar?.profile || theme,
      caption,
      note: `${seasonLabel} stamps use MAE-first scheduling in ${timeZone}: Day 1 Morning → Afternoon → Evening through the configured horizon, then balanced overflow on the least-populated days. Overnight 10:30 PM–3:30 AM is never used.`,
    });
  } catch (error) {
    console.warn("best-times failed; MAE fallback", error);
    return respond(request, env, industryPayload(theme, `Suggestion service hiccuped; MAE rotation in ${timeZone} is still applied.`));
  }
}
/*__STUDIO_WORKER_END:getInsightsBestTimes__*/

export async function getInsightsCaptions(request, env, url, authorization) {
  const platform = String(url.searchParams.get("platform") || "").trim();
  const outputType = String(url.searchParams.get("output_type") || "").trim();
  const season = studioInsightsResolveSeason(url);
  const theme = await studioResolveSimilarTimesTheme(env, url, authorization);
  let learned = await studioInsightsLoadLearned(env, {
    profile: theme,
    platform,
    output_type: outputType,
    season,
    metric_type: "caption",
  }).catch(() => null);
  const firstParty = await studioInsightsLoadObservations(env, {
    profile: theme,
    platform,
    output_type: outputType,
    season,
    source: "first_party",
    limit: 120,
  }).catch(() => []);
  const similar = await studioInsightsLoadObservations(env, {
    profile: theme,
    platform,
    season,
    source: "similar_account",
    limit: 200,
  }).catch(() => []);
  const computed = studioInsightsBuildCaptionLearned([...firstParty, ...similar]);
  if (!learned && computed) {
    learned = {
      label: computed.label,
      caption_patterns: computed.patterns,
      sample_size: computed.sample_size,
      source: firstParty.length && similar.length ? "blended" : firstParty.length ? "first_party" : similar.length ? "similar_accounts" : "insufficient",
    };
  }
  return respond(request, env, {
    ok: true,
    profile: theme,
    profile_label: studioSimilarProfileLabel(theme),
    platform,
    output_type: outputType,
    season,
    season_label: studioSeasonLabel(season),
    source: learned?.source || "insufficient",
    sample_size: learned?.sample_size || computed?.sample_size || 0,
    caption: learned?.caption_patterns ? {
      label: learned.label,
      patterns: learned.caption_patterns,
    } : computed ? {
      label: computed.label,
      patterns: computed.patterns,
    } : null,
    note: learned?.sample_size >= STUDIO_SIMILAR_TIMES_MIN_SAMPLE
      ? `${studioSeasonLabel(season)} caption guidance comes from historical posts in Studio Insights Observations.`
      : `Need more ${studioSeasonLabel(season).toLowerCase()} caption examples before learned caption guidance beats defaults.`,
  });
}
/*__STUDIO_WORKER_END:getInsightsCaptions__*/

export async function getInsightsSimilarTimes(request, env, url, authorization, ctx) {
  void ctx;
  const view = await studioLoadSimilarTimesView(env, url, authorization);
  return respond(request, env, { ok: true, ...view });
}
/*__STUDIO_WORKER_END:getInsightsSimilarTimes__*/

export async function postInsightsSimilarTimesSweep(request, env, url, authorization) {
  let payload = {};
  try { payload = await request.json(); } catch { payload = {}; }
  // A single-account button click must stay bounded. Migrating every legacy
  // cache observation here can exhaust Worker CPU before the requested sweep.
  // Reloading 300 observations + occupied schedules after the YouTube fetch
  // also 500s the isolate (subrequest/CPU) for handles with ~20 public uploads.
  const theme = payload.profile || payload.theme
    ? studioNormalizeSimilarProfile(payload.profile || payload.theme)
    : await studioResolveSimilarTimesTheme(env, url, authorization);
  const season = payload.season ? studioNormalizeInsightsSeason(payload.season) : studioInsightsResolveSeason(url);
  const platform = String(payload.platform || url.searchParams.get("platform") || "").trim().toLowerCase();
  const result = await studioSweepSimilarAccountTimes(env, {
    limit: 1,
    force: Boolean(payload.force),
    theme,
    platform,
    handle: payload.handle,
    skipRecompute: true,
  });
  const view = studioBuildSimilarTimesView({
    accounts: result.accounts || [],
    cache: result.cache || { as_of: null, accounts: {} },
    theme,
    platform,
    season,
    posts: result.posts || [],
    own_schedule: { total: 0, buckets: [] },
  });
  return respond(request, env, {
    ok: true,
    swept: result.scanned,
    updated: result.updated,
    remaining_to_sweep: result.remaining,
    account: result.account || null,
    ...view,
  });
}
/*__STUDIO_WORKER_END:postInsightsSimilarTimesSweep__*/

export function studioOutputNativeIdFields(row) {
  return {
    Platform: f(row, "Platform"),
    Platform_Post_ID: f(row, "Platform_Post_ID"),
    Platform_Media_ID: f(row, "Platform_Media_ID"),
    Platform_Post_URL: f(row, "Platform_Post_URL"),
    YouTube_Video_ID: f(row, "YouTube_Video_ID"),
    TikTok_Draft_Public_Post_IDs_JSON: f(row, "TikTok_Draft_Public_Post_IDs_JSON"),
    IG_Carousel_Published_Media_ID: f(row, "IG_Carousel_Published_Media_ID"),
    IG_Story_Post_ID: f(row, "IG_Story_Post_ID"),
    FB_Slideshow_Meta_Video_ID: f(row, "FB_Slideshow_Meta_Video_ID"),
    Manual_Published_URL: f(row, "Manual_Published_URL"),
  };
}
/*__STUDIO_WORKER_END:studioOutputNativeIdFields__*/

export function studioFirstPartySnapshotFields(snapshot) {
  return {
    Insights_Views: snapshot.views,
    Insights_Likes: snapshot.likes,
    Insights_Comments: snapshot.comments,
    Insights_Shares: snapshot.shares,
    Insights_Reach: snapshot.reach,
    Insights_Saves: snapshot.saves,
    Insights_Watch_Time_Sec: snapshot.watch_time_sec,
    Insights_Total_Interactions: snapshot.total_interactions,
    Insights_Engaged_Views: snapshot.engaged_views,
    Insights_Avg_View_Duration_Sec: snapshot.average_view_duration_sec,
    Insights_Avg_Percentage_Viewed: snapshot.average_percentage_viewed,
    Insights_Audience_Gained: snapshot.audience_gained,
    Insights_Audience_Lost: snapshot.audience_lost,
    Insights_Duration_Sec: snapshot.duration_sec,
    Insights_Platform_Metrics_JSON: JSON.stringify(snapshot.platform_metrics || {}),
    Insights_As_Of: snapshot.fetched_at,
    Insights_Source: snapshot.source || snapshot.platform,
    Insights_Next_Sync_At: snapshot.next_sync_at,
    Insights_Last_Attempt_At: snapshot.fetched_at,
    Insights_Last_Error: null,
  };
}
/*__STUDIO_WORKER_END:studioFirstPartySnapshotFields__*/

export async function studioPersistFirstPartySnapshot(env, row, snapshot, { profile, profileId, outputType, caption, collect = null }) {
  if (!studioInsightsDbEnabled(env)) return null;
  // #5098: a sweep may collect the rows and save the 2.7 MB store once.
  const persist = Array.isArray(collect) ? async (fields) => { collect.push(fields); return null; } : (fields) => studioInsightsUpsertObservation(env, fields);
  const observationKey = analyticsObservationKey({
    platform: snapshot.platform,
    profileId: profileId || profile,
    nativePostId: snapshot.native_post_id || row.id,
    publishedAt: snapshot.published_at,
    measuredAt: snapshot.fetched_at,
  });
  return persist(studioInsightsObservationFields({
    ...snapshot,
    caption,
    output_type: outputType,
    external_post_id: snapshot.native_post_id || row.id,
    source: "first_party",
  }, {
    observation_key: observationKey,
    source: "first_party",
    platform: snapshot.platform,
    handle: "first_party:" + profile,
    profile,
    output_type: outputType,
    fetched_at: snapshot.fetched_at,
    platform_output_record_id: row.id,
    content_profile_record_id: profileId || null,
    measurement_bucket: snapshot.measurement_bucket,
    age_hours: snapshot.age_hours,
  }));
}
/*__STUDIO_WORKER_END:studioPersistFirstPartySnapshot__*/

export async function studioResolveTikTokOwnedVideoId(env, row, { profile, publishedAt }) {
  const fields = studioOutputNativeIdFields(row);
  const immediate = nativePlatformId("TikTok", fields);
  if (immediate) return immediate;

  // TikTok completion commonly stores a tiktok.com/t/... share URL rather than
  // the numeric video ID. First try resolving that redirect to the canonical
  // /@user/video/<id> URL.
  const urlCandidates = [
    fields.Platform_Post_URL,
    fields.Manual_Published_URL,
    fields.Platform_Post_ID,
  ].map((value) => String(value || "").trim()).filter(Boolean);

  for (const candidate of urlCandidates) {
    const direct = candidate.match(/\/video\/(\d{8,})/);
    if (direct) return direct[1];
    if (!/^https?:\/\/(?:www\.)?tiktok\.com\/t\//i.test(candidate)) continue;
    try {
      const response = await fetch(candidate, {
        method: "GET",
        redirect: "follow",
        headers: { "User-Agent": "Mozilla/5.0" },
      });
      const resolved = String(response.url || "");
      const match = resolved.match(/\/video\/(\d{8,})/);
      if (match) return match[1];
    } catch {}
  }

  // Reliable fallback: video.list can return the creator's latest owned videos
  // without an ID. Match by publish time. This is specifically for completed
  // drafts where the short share URL never exposed the numeric post ID to us.
  try {
    const body = await fetchTikTokOwnedVideoAnalytics({
      pipelineRunnerUrl: env.PIPELINE_RUNNER_URL,
      pipelineRunnerSecret: env.PIPELINE_RUNNER_SHARED_SECRET,
      profile,
      videoIds: [],
    });
    const videos = Array.isArray(body?.videos) ? body.videos : [];
    const target = Date.parse(String(publishedAt || ""));
    if (!Number.isFinite(target)) return null;
    const candidates = videos
      .map((video) => ({
        video,
        delta: Math.abs(Date.parse(String(video?.published_at || "")) - target),
      }))
      .filter((entry) => Number.isFinite(entry.delta) && entry.delta <= 12 * 3600000)
      .sort((left, right) => left.delta - right.delta);
    return String(candidates[0]?.video?.id || "").trim() || null;
  } catch {
    return null;
  }
}
/*__STUDIO_WORKER_END:studioResolveTikTokOwnedVideoId__*/

export async function studioFetchOwnedOutputAnalytics(env, row, { platform, postId, publishedAt, profile }) {
  const settings = await studioActivePipelineSettings(env, [
    "FACEBOOK_PAGE_ACCESS_TOKEN",
    "FACEBOOK_GRAPH_API_VERSION",
    "YOUTUBE_UPLOAD_SERVICE_URL",
    "YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET",
  ], row).catch(() => ({}));
  const version = String(settings.FACEBOOK_GRAPH_API_VERSION || "v26.0").replace(/^\/+|\/+$/g, "");
  if (platform === "Instagram") {
    return fetchInstagramOwnedMediaAnalytics({
      postId,
      token: settings.FACEBOOK_PAGE_ACCESS_TOKEN || env.FACEBOOK_PAGE_ACCESS_TOKEN,
      version,
    });
  }
  if (platform === "Facebook") {
    return fetchFacebookOwnedPostAnalytics({
      postId,
      pageId: settings.FACEBOOK_PAGE_ID,
      token: settings.FACEBOOK_PAGE_ACCESS_TOKEN || env.FACEBOOK_PAGE_ACCESS_TOKEN,
      version,
    });
  }
  if (platform === "YouTube") {
    return fetchYouTubeOwnedVideoAnalytics({
      serviceBaseUrl: settings.YOUTUBE_UPLOAD_SERVICE_URL,
      serviceSecret: settings.YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET || env.YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET,
      videoId: postId,
      publishedAt,
    });
  }
  if (platform === "TikTok") {
    return fetchTikTokOwnedVideoAnalytics({
      pipelineRunnerUrl: env.PIPELINE_RUNNER_URL,
      pipelineRunnerSecret: env.PIPELINE_RUNNER_SHARED_SECRET,
      profile,
      videoIds: [postId],
    }).then((body) => {
      const match = (body?.videos || []).find((video) => String(video?.id || "") === String(postId))
        || (body?.videos || [])[0];
      if (!match) throw new Error("TikTok Display API returned no matching owned video");
      return { ...match, source: body?.source || "tiktok-display-api" };
    });
  }
  return null;
}
/*__STUDIO_WORKER_END:studioFetchOwnedOutputAnalytics__*/

export async function studioSweepPublishedInsights(env, options = {}) {
  const perProfileLimit = Math.max(1, Math.min(25, Number(options.limit) || 8));
  const profileRecords = (await listContentProfileRecords(env).catch(() => []))
    .filter((record) => Boolean(f(record, "Active")));

  let scanned = 0;
  let updated = 0;
  let failed = 0;
  let considered = 0;
  const profiles = new Set();
  const profileStats = {};
  const groups = [];

  for (const profileRecord of profileRecords) {
    const profile = studioThemeForProfile(profileRecord);
    const profileId = profileRecord.id;
    const profileFormula = contentProfileFilterFormula(profileRecord);
    const rows = await listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, {
      // Under Supabase SoR, allow enough published-date candidates to give all
      // four platforms a chance, even when Meta publishes more frequently than
      // YouTube. Still bounded; no Airtable archive reads or publish writes.
      limit: Math.max(perProfileLimit * 12, 100),
      sortField: "Published_At",
      sortDirection: "desc",
      filterFormula: 'AND(' + profileFormula + ',{Test_Run_ID}=BLANK(),{Published_At}!="",{Do_Not_Publish}=0,OR({Insights_Next_Sync_At}=BLANK(),IS_BEFORE({Insights_Next_Sync_At},NOW())))',
    }).catch(() => []);

    scanned += rows.length;
    const eligible = rows.filter((row) => {
      const platform = String(f(row, "Platform") || "").trim();
      return ["Instagram", "Facebook", "YouTube", "TikTok"].includes(platform) && Boolean(f(row, "Published_At"));
    });

    // Prioritize outputs that have never received a successful analytics snapshot,
    // then continue lifecycle refreshes. This makes backfill converge quickly while
    // retaining the age-based refresh cadence for already sampled posts.
    eligible.sort((a, b) => {
      const aMissing = f(a, "Insights_As_Of") ? 1 : 0;
      const bMissing = f(b, "Insights_As_Of") ? 1 : 0;
      if (aMissing !== bMissing) return aMissing - bMissing;
      const aNext = Date.parse(String(f(a, "Insights_Next_Sync_At") || f(a, "Published_At") || "")) || 0;
      const bNext = Date.parse(String(f(b, "Insights_Next_Sync_At") || f(b, "Published_At") || "")) || 0;
      return aNext - bNext;
    });

    // One platform's volume, expired token, or missing native IDs must not
    // monopolize every cron slot. Preserve priority within each platform.
    const byPlatform = new Map(
      ["Instagram", "Facebook", "YouTube", "TikTok"].map((platform) => [
        platform, eligible.filter((row) => String(f(row, "Platform") || "").trim() === platform),
      ]),
    );
    const selected = [];
    while (selected.length < perProfileLimit) {
      let added = false;
      for (const platform of byPlatform.keys()) {
        const next = byPlatform.get(platform).shift();
        if (!next) continue;
        selected.push(next);
        added = true;
        if (selected.length >= perProfileLimit) break;
      }
      if (!added) break;
    }
    profileStats[profile] = {
      profile_id: profileId,
      scanned: rows.length,
      eligible: eligible.length,
      selected: selected.length,
      updated: 0,
      failed: 0,
    };
    groups.push({ profile, profileId, rows: selected });
  }

  // Round-robin execution keeps provider/API work interleaved by profile even when
  // one brand has a much larger backlog.
  const queue = [];
  const maxGroupSize = Math.max(0, ...groups.map((group) => group.rows.length));
  for (let index = 0; index < maxGroupSize; index += 1) {
    for (const group of groups) {
      const row = group.rows[index];
      if (row) queue.push({ row, profile: group.profile, profileId: group.profileId });
    }
  }

  // #5098: one store read + one save per sweep instead of two 2.7 MB reads
  // and a rewrite per updated post. Rows are marked updated only once saved.
  const observationBatch = studioWriteSource(env) === "supabase" ? [] : null;
  const batchedRows = [];
  for (const candidate of queue) {
    const { row, profile, profileId } = candidate;
    const platform = String(f(row, "Platform") || "").trim();
    const publishedAt = f(row, "Published_At");
    let postId = nativePlatformId(platform, studioOutputNativeIdFields(row));
    considered += 1;
    const attemptedAt = new Date().toISOString();

    if (!postId && platform === "TikTok") {
      postId = await studioResolveTikTokOwnedVideoId(env, row, { profile, publishedAt });
      if (postId) {
        // Persist the discovered numeric ID so all future analytics pulls are
        // deterministic and do not have to resolve the short share URL again.
        await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, row.id, {
          method: "PATCH",
          body: JSON.stringify({
            fields: {
              Platform_Post_ID: postId,
              Insights_Last_Error: null,
              Insights_Next_Sync_At: null,
            },
            typecast: true,
          }),
        }).catch(() => null);
      }
    }

    if (!postId) {
      const retryAt = new Date(Date.now() + 24 * 3600000).toISOString();
      await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, row.id, {
        method: "PATCH",
        body: JSON.stringify({
          fields: {
            Insights_Last_Attempt_At: attemptedAt,
            Insights_Last_Error: "Missing native platform post ID for analytics",
            Insights_Next_Sync_At: retryAt,
          },
          typecast: true,
        }),
      }).catch(() => null);
      failed += 1;
      if (profileStats[profile]) profileStats[profile].failed += 1;
      continue;
    }

    const outputType = String(f(row, "Platform_Output_Type") || f(row, "Studio_Output_Type") || "").trim();
    const caption = String(f(row, "Output_Caption") || "").trim();
    try {
      const raw = await studioFetchOwnedOutputAnalytics(env, row, {
        platform,
        postId,
        publishedAt,
        profile,
      });
      if (!raw) continue;
      const snapshot = normalizeAnalyticsSnapshot(platform, raw, {
        nativePostId: postId,
        publishedAt: raw.published_at || publishedAt,
        measuredAt: attemptedAt,
        source: raw.source || platform.toLowerCase(),
      });
      await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, row.id, {
        method: "PATCH",
        body: JSON.stringify({ fields: studioFirstPartySnapshotFields(snapshot), typecast: true }),
      });
      const batchedBefore = observationBatch ? observationBatch.length : 0;
      await studioPersistFirstPartySnapshot(env, row, snapshot, {
        profile,
        profileId,
        outputType,
        caption,
        collect: observationBatch,
      });
      if (observationBatch && observationBatch.length > batchedBefore) {
        batchedRows.push({ row, profile, attemptedAt });
        continue;
      }
      profiles.add(profile);
      updated += 1;
      if (profileStats[profile]) profileStats[profile].updated += 1;
    } catch (error) {
      failed += 1;
      if (profileStats[profile]) profileStats[profile].failed += 1;
      const retryAt = new Date(Date.now() + 6 * 3600000).toISOString();
      await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, row.id, {
        method: "PATCH",
        body: JSON.stringify({
          fields: {
            Insights_Last_Attempt_At: attemptedAt,
            Insights_Last_Error: sanitizeAnalyticsError(error),
            Insights_Next_Sync_At: retryAt,
          },
          typecast: true,
        }),
      }).catch(() => null);
      console.warn("first-party analytics row failed", row.id, sanitizeAnalyticsError(error));
    }
  }

  if (observationBatch && observationBatch.length) {
    try {
      await studioInsightsUpsertObservationFieldsBatch(env, observationBatch);
      for (const { profile } of batchedRows) {
        profiles.add(profile);
        updated += 1;
        if (profileStats[profile]) profileStats[profile].updated += 1;
      }
    } catch (error) {
      // Same outcome per row as a failed per-row persist: failed + 6h retry.
      const retryAt = new Date(Date.now() + 6 * 3600000).toISOString();
      for (const { row, profile, attemptedAt } of batchedRows) {
        failed += 1;
        if (profileStats[profile]) profileStats[profile].failed += 1;
        await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, row.id, {
          method: "PATCH",
          body: JSON.stringify({
            fields: {
              Insights_Last_Attempt_At: attemptedAt,
              Insights_Last_Error: sanitizeAnalyticsError(error),
              Insights_Next_Sync_At: retryAt,
            },
            typecast: true,
          }),
        }).catch(() => null);
      }
      console.warn("first-party analytics observation batch failed", batchedRows.length, sanitizeAnalyticsError(error));
    }
  }

  return {
    scanned,
    considered,
    updated,
    failed,
    profiles: [...profiles],
    active_profiles: profileRecords.length,
    per_profile_limit: perProfileLimit,
    profile_stats: profileStats,
  };
}
/*__STUDIO_WORKER_END:studioSweepPublishedInsights__*/

export async function studioFetchOutputInsights(platform, postId, creds) {
  // Compatibility wrapper retained for older callers; the scheduled first-party
  // sweep above is profile-aware and uses the normalized adapters.
  if (platform === "Instagram") {
    return fetchInstagramOwnedMediaAnalytics({ postId, token: creds?.token, version: creds?.version || "v26.0" });
  }
  if (platform === "Facebook") {
    return fetchFacebookOwnedPostAnalytics({ postId, token: creds?.token, version: creds?.version || "v26.0" });
  }
  return null;
}
/*__STUDIO_WORKER_END:studioFetchOutputInsights__*/

export function studioSanitizeIgHandle(handle) {
  return String(handle || "").trim().replace(/^@/, "").replace(/[^a-zA-Z0-9._]/g, "").slice(0, 30);
}
/*__STUDIO_WORKER_END:studioSanitizeIgHandle__*/

export function studioSanitizeYtHandle(handle) {
  return String(handle || "").trim().replace(/^@/, "").replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 50);
}
/*__STUDIO_WORKER_END:studioSanitizeYtHandle__*/

export function studioTruncateInsightError(error) {
  return String(error?.message || error || "Lookup failed").replace(/\s+/g, " ").trim().slice(0, 160);
}
/*__STUDIO_WORKER_END:studioTruncateInsightError__*/

export async function studioFetchInstagramBusinessDiscovery(handle, creds) {
  const username = studioSanitizeIgHandle(handle);
  if (!username) return { status: "error", error: "Instagram handle is empty.", posts: [] };
  if (!creds.token || !creds.igUserId) return { status: "error", error: "Instagram Graph credentials are missing.", posts: [] };
  const fields = `business_discovery.username(${username}){media.limit(20){id,timestamp,like_count,comments_count,media_type,caption}}`;
  const url = `https://graph.facebook.com/${creds.version}/${encodeURIComponent(creds.igUserId)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(creds.token)}`;
  const response = await fetch(url);
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body?.error) {
    const code = Number(body?.error?.code || 0);
    const message = studioTruncateInsightError(body?.error || { message: `Instagram lookup HTTP ${response.status}` });
    const needsPermission = code === 10 || /does not have permission|permission for this action/i.test(message);
    const unavailable = !needsPermission && (code === 110 || code === 100 || /business_discovery|does not exist|not found|not a business/i.test(message));
    return {
      status: needsPermission ? "needs_permission" : unavailable ? "unavailable" : "error",
      error: needsPermission
        ? "Meta app cannot read other Instagram accounts (business_discovery permission #10)."
        : message,
      posts: [],
    };
  }
  const media = body?.business_discovery?.media?.data || [];
  const posts = media
    .map((item) => ({
      published_at: item.timestamp || null,
      likes: Number(item.like_count || 0) || 0,
      comments: Number(item.comments_count || 0) || 0,
      media_type: item.media_type || null,
      caption: String(item.caption || "").trim(),
      external_post_id: String(item.id || item.timestamp || "").trim(),
    }))
    .filter((item) => item.published_at);
  return { status: posts.length ? "ok" : "unavailable", error: posts.length ? null : "No public dated posts.", posts };
}
/*__STUDIO_WORKER_END:studioFetchInstagramBusinessDiscovery__*/

export async function studioFetchYoutubePublicUploads(handle, creds) {
  const forHandle = studioSanitizeYtHandle(handle);
  if (!forHandle) return { status: "error", error: "YouTube handle is empty.", posts: [] };
  if (!creds.youtubeKey) return { status: "needs_key", error: "Add YOUTUBE_API_KEY to Pipeline Settings or the Worker to time public YouTube uploads.", posts: [] };
  const key = encodeURIComponent(creds.youtubeKey);
  const channelUrl = `https://www.googleapis.com/youtube/v3/channels?part=contentDetails&forHandle=${encodeURIComponent(forHandle)}&key=${key}`;
  let response = await fetch(channelUrl);
  let body = await response.json().catch(() => ({}));
  if (!body?.items?.length) {
    response = await fetch(`https://www.googleapis.com/youtube/v3/channels?part=contentDetails&forUsername=${encodeURIComponent(forHandle)}&key=${key}`);
    body = await response.json().catch(() => ({}));
  }
  const uploads = body?.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) {
    return { status: "unavailable", error: studioTruncateInsightError(body?.error || { message: "YouTube channel was not found." }), posts: [] };
  }
  const itemsResponse = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${encodeURIComponent(uploads)}&maxResults=20&key=${key}`);
  const itemsBody = await itemsResponse.json().catch(() => ({}));
  const items = itemsBody?.items || [];
  const ids = items
    .map((item) => item?.snippet?.resourceId?.videoId)
    .filter(Boolean)
    .slice(0, 20);
  if (!ids.length) return { status: "unavailable", error: "No public uploads.", posts: [] };
  const statsResponse = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids.map(encodeURIComponent).join(",")}&key=${key}`);
  const statsBody = await statsResponse.json().catch(() => ({}));
  const posts = (statsBody?.items || [])
    .map((item) => ({
      published_at: item?.snippet?.publishedAt || null,
      views: Number(item?.statistics?.viewCount || 0) || 0,
      likes: Number(item?.statistics?.likeCount || 0) || 0,
      comments: Number(item?.statistics?.commentCount || 0) || 0,
      caption: String(item?.snippet?.title || "").trim(),
      external_post_id: String(item?.id || item?.snippet?.publishedAt || "").trim(),
    }))
    .filter((item) => item.published_at);
  return { status: posts.length ? "ok" : "unavailable", error: posts.length ? null : "No dated public uploads.", posts };
}
/*__STUDIO_WORKER_END:studioFetchYoutubePublicUploads__*/

export async function studioStampYoutubeCreatorDiscoveryRun(env, ranAt = new Date().toISOString()) {
  await studioUpsertSetting(
    env,
    STUDIO_YOUTUBE_CREATOR_DISCOVERY_LAST_SETTING,
    ranAt,
    "Last YouTube search.list creator discovery attempt (cron throttled to once per day)."
  ).catch((error) => console.warn("youtube discovery last-run stamp failed", error));
  return ranAt;
}
/*__STUDIO_WORKER_END:studioStampYoutubeCreatorDiscoveryRun__*/

export async function studioDiscoverYoutubeChicagoCreators(env, options = {}) {
  const theme = studioNormalizeSimilarProfile(options.theme || "chicago");
  const limit = Math.max(1, Math.min(12, Number(options.limit) || 8));
  const scheduled = options.scheduled === true;
  const force = options.force === true;
  if (scheduled && !force) {
    const lastRow = await studioSettingsByName(env, STUDIO_YOUTUBE_CREATOR_DISCOVERY_LAST_SETTING).catch(() => null);
    const lastRaw = String(lastRow?.fields?.Setting_Value || lastRow?.fields?.Value || "").trim();
    const lastMs = Date.parse(lastRaw);
    if (Number.isFinite(lastMs) && Date.now() - lastMs < STUDIO_YOUTUBE_DISCOVERY_CRON_TTL_MS) {
      return {
        ok: true,
        status: "throttled",
        added: [],
        discovered: [],
        skipped: true,
        message: `YouTube discovery skipped (cron throttle). Last run ${new Date(lastMs).toISOString()}; next after ${STUDIO_YOUTUBE_DISCOVERY_CRON_TTL_MS / 3600000}h to protect Data API quota.`,
      };
    }
  }
  const settings = await studioActivePipelineSettings(env, ["YOUTUBE_API_KEY"]).catch(() => ({}));
  const youtubeKey = settings.YOUTUBE_API_KEY || env.YOUTUBE_API_KEY;
  if (!youtubeKey) {
    return { ok: false, status: "needs_key", added: [], discovered: [], message: `Add YOUTUBE_API_KEY to discover ${studioSimilarProfileLabel(theme)} creators on YouTube.` };
  }
  const queries = STUDIO_INSIGHTS_DISCOVERY_QUERIES[theme] || STUDIO_INSIGHTS_DISCOVERY_QUERIES.chicago;
  const query = queries[Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000) * queries.length)];
  const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&maxResults=${encodeURIComponent(String(limit))}&q=${encodeURIComponent(query)}&key=${encodeURIComponent(youtubeKey)}`;
  const response = await fetch(searchUrl);
  const body = await response.json().catch(() => ({}));
  // Stamp after every search.list attempt so cron does not retry every 2 minutes on quota/error.
  const ranAt = await studioStampYoutubeCreatorDiscoveryRun(env);
  if (!response.ok || body?.error) {
    return {
      ok: false,
      status: "error",
      added: [],
      discovered: [],
      ran_at: ranAt,
      message: studioTruncateInsightError(body?.error || { message: `YouTube discovery HTTP ${response.status}` }),
    };
  }
  const discovered = [];
  for (const item of body?.items || []) {
    const channelId = String(item?.snippet?.channelId || item?.id?.channelId || "").trim();
    const title = String(item?.snippet?.channelTitle || item?.snippet?.title || "").trim();
    let handle = title.replace(/\s+/g, "");
    if (channelId) {
      const channelResponse = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet&id=${encodeURIComponent(channelId)}&key=${encodeURIComponent(youtubeKey)}`
      );
      const channelBody = await channelResponse.json().catch(() => ({}));
      const customUrl = String(channelBody?.items?.[0]?.snippet?.customUrl || "").trim().replace(/^@/, "");
      if (customUrl) handle = customUrl;
    }
    handle = studioSanitizeYtHandle(handle);
    if (!handle) continue;
    discovered.push({
      platform: "youtube",
      handle,
      source: "discovery",
      profile: theme,
      title: title || handle,
      query,
    });
  }
  const accounts = await studioEnsureSimilarWatchlist(env);
  const existing = new Set(accounts.map((row) => `${row.profile || "chicago"}:${studioSimilarAccountKey(row.platform, row.handle)}`));
  const added = [];
  for (const row of discovered) {
    const key = `${theme}:${studioSimilarAccountKey(row.platform, row.handle)}`;
    if (existing.has(key)) continue;
    accounts.push({
      platform: row.platform,
      handle: row.handle,
      source: "discovery",
      profile: theme,
    });
    existing.add(key);
    added.push(row);
  }
  if (added.length) {
    await studioUpsertSetting(
      env,
      STUDIO_SIMILAR_WATCHLIST_SETTING,
      JSON.stringify(accounts),
      `${studioSimilarProfileLabel(theme)} similar-account watchlist including YouTube discovery results.`
    );
  }
  const city = studioSimilarProfileLabel(theme);
  return {
    ok: true,
    status: "ok",
    query,
    discovered,
    added,
    ran_at: ranAt,
    message: added.length
      ? `Discovered and added ${added.length} YouTube ${city} creator(s) from “${query}”.`
      : discovered.length
        ? `Found ${discovered.length} YouTube channel(s) for “${query}”; all were already on the ${city} watchlist.`
        : `No YouTube channels found for “${query}”.`,
  };
}
/*__STUDIO_WORKER_END:studioDiscoverYoutubeChicagoCreators__*/

export async function postInsightsDiscover(request, env, url, authorization) {
  let payload = {};
  try { payload = await request.json(); } catch { payload = {}; }
  const theme = payload.profile || payload.theme
    ? studioNormalizeSimilarProfile(payload.profile || payload.theme)
    : await studioResolveSimilarTimesTheme(env, url, authorization);
  const result = await studioDiscoverYoutubeChicagoCreators(env, {
    theme,
    limit: payload.limit,
    force: payload.force !== false,
  });
  return respond(request, env, { ok: result.ok !== false, ...result, profile: theme });
}
/*__STUDIO_WORKER_END:postInsightsDiscover__*/

export function engagementThemeContextRecord(theme) {
  const city = studioSimilarProfileLabel(theme);
  const label =
    theme === "chicago" ? "ChicagoShining"
      : theme === "la" ? "Los Angeles Shining"
        : theme === "nyc" ? "New York Shining"
          : theme === "miami" ? "Miami Shining"
            : `${city} Shining`;
  return { id: `engagement-theme-${theme}`, fields: { Profile_Name: label, Market_Name: city, Brand_Name: label } };
}
/*__STUDIO_WORKER_END:engagementThemeContextRecord__*/

export function engagementDeps(theme = "chicago") {
  const contextRecord = engagementThemeContextRecord(studioNormalizeSimilarProfile(theme));
  return {
    studioSettingsByName,
    studioUpsertSetting,
    studioActivePipelineSettings: (env, names) => studioActivePipelineSettings(env, names, contextRecord),
    airtableFetch,
    listRecords,
    listContentProfileRecords,
    contentProfileFilterFormula,
    studioThemeForProfile,
  };
}
/*__STUDIO_WORKER_END:engagementDeps__*/

export async function resolveEngagementProfile(env, url, authorization, payload = {}) {
  const hint = payload.profile || payload.theme || url.searchParams.get("profile") || url.searchParams.get("theme");
  if (hint) return studioNormalizeSimilarProfile(hint);
  try {
    const working = await resolveWorkingContentProfile(env, authorization, requestedProfileId(url));
    return studioThemeForProfile(working) || "chicago";
  } catch {
    return "chicago";
  }
}
/*__STUDIO_WORKER_END:resolveEngagementProfile__*/

export async function getEngagementSettings(request, env, url, authorization) {
  const profile = await resolveEngagementProfile(env, url, authorization);
  const settings = await studioLoadEngagementSettings(env, profile, engagementDeps(profile));
  return respond(request, env, { ok: true, profile, settings, capabilities: capabilityMatrixResponse().matrix });
}
/*__STUDIO_WORKER_END:getEngagementSettings__*/

export async function putEngagementSettings(request, env, url, authorization) {
  let payload = {};
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }
  const profile = await resolveEngagementProfile(env, url, authorization, payload);
  const settings = await studioSaveEngagementSettings(env, { ...payload, profile }, engagementDeps(profile));
  return respond(request, env, { ok: true, profile, settings });
}
/*__STUDIO_WORKER_END:putEngagementSettings__*/

export async function postEngagementDiscover(request, env, url, authorization) {
  let payload = {};
  try { payload = await request.json(); } catch { payload = {}; }
  const profile = await resolveEngagementProfile(env, url, authorization, payload);
  const result = await studioRunEngagementDiscovery(env, {
    profile,
    force: payload.force !== false,
    scheduled: false,
  }, engagementDeps(profile));
  return respond(request, env, result);
}
/*__STUDIO_WORKER_END:postEngagementDiscover__*/

export async function getEngagementRecommendations(request, env, url, authorization) {
  const profile = await resolveEngagementProfile(env, url, authorization);
  const result = await studioListEngagementRecommendations(env, {
    profile,
    platform: url.searchParams.get("platform") || "",
    status: url.searchParams.get("status") || "",
  }, engagementDeps(profile));
  return respond(request, env, result);
}
/*__STUDIO_WORKER_END:getEngagementRecommendations__*/

export async function postEngagementAction(request, env, url, authorization) {
  let payload = {};
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }
  const profile = await resolveEngagementProfile(env, url, authorization, payload);
  try {
    const result = await studioApplyEngagementAction(env, { ...payload, profile }, engagementDeps(profile));
    return respond(request, env, result, 200);
  } catch (error) {
    throw new HttpError(400, error?.message || String(error));
  }
}
/*__STUDIO_WORKER_END:postEngagementAction__*/

export async function getEngagementInsights(request, env, url, authorization) {
  const profile = url.searchParams.get("profile")
    ? studioNormalizeSimilarProfile(url.searchParams.get("profile"))
    : await resolveEngagementProfile(env, url, authorization);
  const result = await studioEngagementInsights(env, profile, engagementDeps(profile));
  return respond(request, env, result);
}
/*__STUDIO_WORKER_END:getEngagementInsights__*/

export async function postPlaceReviewsDiscover(request, env, url, authorization) {
  let payload = {};
  try { payload = await request.json(); } catch { payload = {}; }
  const allProfiles = payload.all_profiles === true || String(url.searchParams.get("all_profiles") || "") === "1";
  const profile = allProfiles
    ? "chicago"
    : await resolveEngagementProfile(env, url, authorization, payload);
  try {
    const result = await studioRunPlaceReviewDiscovery(env, {
      profile,
      all_profiles: allProfiles,
      force: payload.force !== false,
    }, engagementDeps(profile));
    return respond(request, env, result);
  } catch (error) {
    return respond(request, env, {
      ok: false,
      status: "error",
      added: [],
      added_count: 0,
      error: String(error?.message || error).slice(0, 240),
      message: "Place discovery failed: " + String(error?.message || error).slice(0, 220),
    }, 500);
  }
}
/*__STUDIO_WORKER_END:postPlaceReviewsDiscover__*/

export async function getPlaceReviews(request, env, url, authorization) {
  const allProfiles = String(url.searchParams.get("all_profiles") || "") === "1";
  const profile = allProfiles
    ? "chicago"
    : await resolveEngagementProfile(env, url, authorization);
  const result = await studioListPlaceReviews(env, {
    profile,
    all_profiles: allProfiles,
    status: url.searchParams.get("status") || "",
  }, engagementDeps(profile));
  return respond(request, env, result);
}
/*__STUDIO_WORKER_END:getPlaceReviews__*/

export async function postPlaceReviewAction(request, env, url, authorization) {
  let payload = {};
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }
  const profile = await resolveEngagementProfile(env, url, authorization, payload);
  try {
    const result = await studioApplyPlaceReviewAction(env, { ...payload, profile }, engagementDeps(profile));
    return respond(request, env, result, 200);
  } catch (error) {
    throw new HttpError(400, error?.message || String(error));
  }
}
/*__STUDIO_WORKER_END:postPlaceReviewAction__*/

export async function studioSweepSimilarAccountTimes(env, options = {}) {
  const limit = Math.max(1, Math.min(10, Number(options.limit) || 3));
  const force = Boolean(options.force);
  const requestedPlatform = String(options.platform || "").trim().toLowerCase();
  const requestedHandle = String(options.handle || "").trim().replace(/^@/, "").toLowerCase();
  const accounts = await studioEnsureSimilarWatchlist(env);
  const manual = Boolean(options.force || requestedPlatform || requestedHandle);
  const timed = (manual
    ? studioManualSweepWatchlistAccounts(accounts, options.theme || null, requestedPlatform)
    : studioTimedWatchlistAccounts(accounts, options.theme || null)
  ).filter((row) => {
    if (requestedPlatform && row.platform !== requestedPlatform) return false;
    if (requestedHandle && String(row.handle || "").toLowerCase() !== requestedHandle) return false;
    return true;
  });
  const cache = await studioLoadSimilarAccountStatusCache(env);
  const stale = timed.filter((row) => force || studioSimilarAccountStale(cache.accounts[studioSimilarAccountKey(row.platform, row.handle)]));
  const sweepRank = (row) => {
    const entry = cache.accounts[studioSimilarAccountKey(row.platform, row.handle)];
    const status = studioNormalizeSimilarStatus(entry);
    const unseen = !entry?.fetched_at || status === "pending";
    if (row.platform === "youtube" && unseen) return 0;
    if (row.platform === "youtube") return 1;
    if (unseen) return 2;
    if (status === "needs_permission") return 4;
    return 3;
  };
  stale.sort((a, b) => sweepRank(a) - sweepRank(b));
  const batch = stale.slice(0, limit);
  if (!batch.length) {
    const account = timed[0]
      ? cache.accounts[studioSimilarAccountKey(timed[0].platform, timed[0].handle)] || null
      : null;
    return { scanned: 0, updated: 0, remaining: 0, cache, account, accounts, posts: [] };
  }
  const settings = await studioActivePipelineSettings(env, [
    "FACEBOOK_PAGE_ACCESS_TOKEN",
    "FACEBOOK_GRAPH_API_VERSION",
    "INSTAGRAM_BUSINESS_ACCOUNT_ID",
    "YOUTUBE_API_KEY",
  ]).catch(() => ({}));
  const creds = {
    token: settings.FACEBOOK_PAGE_ACCESS_TOKEN || env.FACEBOOK_PAGE_ACCESS_TOKEN,
    version: String(settings.FACEBOOK_GRAPH_API_VERSION || "v25.0").replace(/^\/+|\/+$/g, ""),
    igUserId: settings.INSTAGRAM_BUSINESS_ACCOUNT_ID || env.INSTAGRAM_BUSINESS_ACCOUNT_ID,
    youtubeKey: settings.YOUTUBE_API_KEY || env.YOUTUBE_API_KEY,
  };
  let updated = 0;
  let lastPosts = [];
  for (const account of batch) {
    const key = studioSimilarAccountKey(account.platform, account.handle);
    try {
      const fetched = account.platform === "instagram"
        ? await studioFetchInstagramBusinessDiscovery(account.handle, creds)
        : await studioFetchYoutubePublicUploads(account.handle, creds);
      const fetchedAt = new Date().toISOString();
      if (fetched.status === "ok") {
        lastPosts = fetched.posts || [];
        await studioInsightsUpsertObservations(env, (fetched.posts || []).map((post) => ({
          ...post,
          platform: account.platform,
          handle: account.handle,
          profile: account.profile || "chicago",
          source: "similar_account",
        })), {
          platform: account.platform,
          handle: account.handle,
          profile: account.profile || "chicago",
          source: "similar_account",
          fetched_at: fetchedAt,
        });
        updated += 1;
      }
      cache.accounts[key] = {
        platform: account.platform,
        handle: account.handle,
        profile: account.profile || "chicago",
        status: fetched.status,
        error: fetched.error || null,
        fetched_at: fetchedAt,
        posts: Array.isArray(fetched.posts) ? fetched.posts.length : Number(cache.accounts[key]?.posts || 0) || 0,
      };
    } catch (error) {
      cache.accounts[key] = {
        platform: account.platform,
        handle: account.handle,
        profile: account.profile || "chicago",
        status: "error",
        error: studioTruncateInsightError(error),
        fetched_at: new Date().toISOString(),
        posts: Number(cache.accounts[key]?.posts || 0) || 0,
      };
    }
  }
  cache.as_of = new Date().toISOString();
  try {
    await studioSaveSimilarAccountStatusCache(env, cache);
  } catch (error) {
    console.warn("similar-account status cache save failed", error);
  }
  if (!options.skipRecompute) {
    try {
      await studioRecomputeInsightsLearned(env, { profile: options.theme || "chicago" });
    } catch (error) {
      console.warn("insights learned recompute after similar sweep failed", error);
    }
  }
  const selected = batch.length === 1 ? batch[0] : null;
  const account = selected
    ? cache.accounts[studioSimilarAccountKey(selected.platform, selected.handle)] || null
    : null;
  return {
    scanned: batch.length,
    updated,
    remaining: Math.max(0, stale.length - batch.length),
    cache,
    account,
    accounts,
    posts: batch.length === 1 ? lastPosts : [],
  };
}
/*__STUDIO_WORKER_END:studioSweepSimilarAccountTimes__*/

export async function restoreParentContentItemFromStudioUmbrella(env, parentContentItem) {
  const cleaned = String(f(parentContentItem,"Internal_Notes")||"")
    .split("\n").filter(line => !line.includes("Studio master/umbrella Content Item.")).join("\n").trim();
  const patch = {Do_Not_Produce:false,Internal_Notes:cleaned||null};
  const receipt = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, parentContentItem.id, {
    method:"PATCH", body:JSON.stringify({fields:patch,typecast:false})
  });
  if (receipt?.id !== parentContentItem.id) throw new Error("Studio parent restore identity mismatch");
  // Supabase-only writes echo the changed fields, not the complete row.
  // Losing Include_Voiceover, Include_Background_Music and Content_Profile
  // here falsely converts enabled defaults into silent output directives.
  return {...parentContentItem, fields:{...parentContentItem.fields, ...patch, ...receipt.fields}};
}
/*__STUDIO_WORKER_END:restoreParentContentItemFromStudioUmbrella__*/

export async function markParentContentItemAsStudioUmbrella(env, parentContentItem, outputCount) {
  const currentNotes = String(f(parentContentItem, "Internal_Notes") || "").trim();
  const marker = `Studio master/umbrella Content Item. ${outputCount} output-specific work item(s) own production execution.`;

  return airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, parentContentItem.id, {
    method: "PATCH",
    body: JSON.stringify({
      fields: {
        Do_Not_Produce: true,
        Internal_Notes: [currentNotes, marker].filter(Boolean).join("\n"),
      },
      typecast: false,
    }),
  });
}
/*__STUDIO_WORKER_END:markParentContentItemAsStudioUmbrella__*/

export function finishedDestinationKeyFromPlatformOutput(row) {
  return canonicalFinishedDestinationKey(
    f(row, "Platform"),
    f(row, "Studio_Output_Type") || f(row, "Output_Type") || f(row, "Platform_Output_Type")
  );
}
/*__STUDIO_WORKER_END:finishedDestinationKeyFromPlatformOutput__*/

export async function listExistingFinishedPlatformOutputs(env, requestRecord, parent) {
  const requestId = String(requestRecord?.id || "").replace(/'/g, "\\'");
  const contentId = String(parent?.id || "").replace(/"/g, '\\"');
  const contentNumber = String(f(parent || {}, "Content_ID") || "").replace(/'/g, "\\'");
  const clauses = [];
  if (requestId) clauses.push(`FIND('${requestId}', {Studio_Output_Directives_JSON}&"")`);
  if (contentNumber) clauses.push(`FIND(',${contentNumber},', ',' & ARRAYJOIN({Content_Item}) & ',')`);
  if (contentId) clauses.push(`FIND("${contentId}", ARRAYJOIN({Content_Item})&"")`);
  if (!clauses.length) return [];
  return listRecords(env, STUDIO_PLATFORM_OUTPUT_TABLE, {
    limit: 50,
    filterFormula: clauses.length > 1 ? `OR(${clauses.join(",")})` : clauses[0],
  }).catch(() => []);
}
/*__STUDIO_WORKER_END:listExistingFinishedPlatformOutputs__*/

export function keepFinishedOutputRows(rows, record = null) {
  const horizontal = record ? isHorizontalFinishedAspect(studioRequestNotesText(record)) : false;
  const allowedKeys = horizontal ? FINISHED_HORIZONTAL_KEYS : FINISHED_DESTINATION_KEYS;
  const expected = record ? azExpectedOutputCount(studioRequestNotesText(record)) : AZ_EXPECTED_OUTPUT_COUNT;
  const seen = new Set();
  const keepers = [];
  for (const row of rows || []) {
    const key = canonicalFinishedDestinationKey(f(row, "Platform"), f(row, "Output_Type"), { horizontal });
    if (!allowedKeys.includes(key) || seen.has(key)) continue;
    seen.add(key);
    keepers.push(row);
    if (keepers.length >= expected) break;
  }
  return keepers;
}
/*__STUDIO_WORKER_END:keepFinishedOutputRows__*/

// Script a Short is explicitly accepted for production, not publication.
async function reconcileStoryboardSeedLinks(env,requestRecord,parentContentItemId) {
  const one=rows=>Array.isArray(rows)&&rows.length===1?rows[0]:null;
  const read=path=>selectedVoRest(env,path);
  const request=one(await read("production_requests?airtable_record_id=eq."+encodeURIComponent(requestRecord.id)
    +"&select=id,airtable_record_id,idea_candidate_id,request_status,production_notes,publish_status,production_job,output_plan,variant_manifest,master_asset_status,output_plan_status,variant_status,promoted_content_item_id&limit=2"));
  if(!request?.id||!request.idea_candidate_id)throw new HttpError(409,"Storyboard request identity unavailable");
  const [ideas,parents,plans]=await Promise.all([
    read("idea_candidates?id=eq."+encodeURIComponent(request.idea_candidate_id)+"&select=id,airtable_record_id,status,content_profile_id,production_mode,production_source,payload&limit=2"),
    read("content_items?airtable_record_id=eq."+encodeURIComponent(parentContentItemId)+"&select=id,airtable_record_id,production_request_id,content_profile_id,content_status,extras&limit=2"),
    read("production_request_outputs?production_request_id=eq."+encodeURIComponent(request.id)+"&select=id,airtable_record_id,production_request_id,content_item_id,platform_output_id,platform,output_type,enabled,updated_at&limit=101"),
  ]);
  const idea=one(ideas),parent=one(parents);
  if(!parent?.id)throw new HttpError(409,"Storyboard parent identity unavailable");
  const outputs=await read("platform_outputs?content_item_id=eq."+encodeURIComponent(parent.id)+"&select=*&limit=25");
  const scope=storyboardFanoutInventory({request,idea,parent,plans,outputs});
  if(!scope.ok)throw new HttpError(409,scope.reason);
  for(const {plan,output} of scope.orphans){
    const submitted=Date.parse(String(request.publish_status?.Submitted_At||""));
    const stamp=output.production_approved_at?Date.parse(output.production_approved_at):null;
    if((stamp!==null&&(!Number.isFinite(submitted)||stamp!==submitted))||
       !safeUnapprovedSeed({...output,production_approved_at:null})||
       output.platform_publish_response||output.scheduled_post_date||output.studio_scheduled_at||
       output.youtube_scheduled_publish_at||!output.updated_at||!plan.updated_at)
      throw new HttpError(409,"Storyboard orphan has active or independent approval evidence; preserve it");
    // A prior write may have committed before its response was lost. Never
    // restamp its media, schedule it, create another output or clear its hold.
    const patched=await selectedVoRest(env,"platform_outputs?id=eq."+encodeURIComponent(output.id)
      +"&updated_at=eq."+encodeURIComponent(output.updated_at)
      +"&published_at=is.null&select=id,review_status,publish_status,auto_publish_enabled,publish_retry_eligible",{
      method:"PATCH",headers:{Prefer:"return=representation"},body:{
        review_status:"Pending Review",publish_status:"Not Ready",auto_publish_enabled:false,
        publish_retry_eligible:false,updated_at:new Date().toISOString(),
      },
    });
    if(patched?.length!==1||patched[0].id!==output.id||patched[0].review_status!=="Pending Review"||
       patched[0].publish_status!=="Not Ready"||patched[0].auto_publish_enabled!==false||patched[0].publish_retry_eligible!==false)
      throw new HttpError(409,"Storyboard orphan preapproval receipt unverified");
    const linked=await selectedVoRest(env,"production_request_outputs?id=eq."+encodeURIComponent(plan.id)
      +"&production_request_id=eq."+encodeURIComponent(request.id)
      +"&updated_at=eq."+encodeURIComponent(plan.updated_at)
      +"&enabled=eq.true"
      +(plan.content_item_id?"&content_item_id=eq."+encodeURIComponent(plan.content_item_id):"&content_item_id=is.null")
      +(plan.platform_output_id?"&platform_output_id=eq."+encodeURIComponent(plan.platform_output_id):"&platform_output_id=is.null")
      +"&select=id,content_item_id,platform_output_id",{
      method:"PATCH",headers:{Prefer:"return=representation"},body:{
        content_item_id:parent.id,platform_output_id:output.id,updated_at:new Date().toISOString(),
      },
    });
    if(linked?.length!==1||linked[0].id!==plan.id||linked[0].content_item_id!==parent.id||linked[0].platform_output_id!==output.id)
      throw new HttpError(409,"Storyboard orphan committed link unverified");
  }
  return scope;
}

export async function fanoutProductionRequestOutputsToContentItems(env, requestRecord, parentContentItemId, options = {}) {
  // Retry GET-only canonical reads on the exact held recovery path; a
  // transient lookup 503 must not be confused with an absent linked output.
  const canonicalFanoutRead = async (label, fetcher) => {
    if (options.recoveryHold !== true) return fetcher();
    let lastError;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try { return await fetcher(); }
      catch(error) {
        lastError = error;
        if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 200));
      }
    }
    const wrapped = new Error("recovery_fanout_" + label + ": " + String(lastError?.message || lastError));
    wrapped.recoveryStage = "fanout_" + label;
    throw wrapped;
  };
  // A preceding Supabase PATCH may have returned only changed fields.
  // Read the exact authoritative request once before resolving output intent.
  const requestId = requestRecord?.id;
  if (!requestId) throw new Error("Studio fanout requires an exact production request");
  requestRecord = await canonicalFanoutRead("request_directives",
    () => airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId));
  if (requestRecord?.id !== requestId) throw new Error("Studio fanout request identity mismatch");
  const onlyMissing = Boolean(options.onlyMissing);
  const storyboardReview = onlyMissing && storyFirstReviewFanout(f(requestRecord,"Production_Notes"),f(requestRecord,"Request_Status"))
    && !productionRequestRevisionOpen(requestRecord) && !f(requestRecord,"Test_Run_ID");
  if(storyboardReview&&!options.storyboardLockHeld)
    return withOutputApprovalLock(env.STUDIO_MEDIA,requestId,()=>fanoutProductionRequestOutputsToContentItems(env,requestRecord,parentContentItemId,{...options,storyboardLockHeld:true}));
  if(storyboardReview)await reconcileStoryboardSeedLinks(env,requestRecord,parentContentItemId);
  const cityIslandMissingOnly=options.cityIslandMissingOnly===true;
  if(cityIslandMissingOnly&&(requestId!=="recJ0BBYDZLaHt6G0"||parentContentItemId!=="recAXUfUCbt9VWvhp"||!onlyMissing||options.recoveryHold!==true))throw new HttpError(409,"Exact City Island missing-only authority required");
  const selectedPhotoReview = selectedPhotoReviewFanout(f(requestRecord,"Production_Notes"),f(requestRecord,"Request_Status")) && !productionRequestRevisionOpen(requestRecord);
  if (String(f(requestRecord, "Request_Status") || "").trim() === "Cancelled") return {enabled_output_count:0,routed_count:0,blocked_count:0,remaining:0,work_items:[],single_parent_mode:true,discarded_request:true};
  const limit = Number(options.limit);
  const finishedVideo = studioFinishedOriginKind(requestRecord) === "finished-video";
  if (finishedVideo) {
    await item4CollapseDuplicatePlanOutputs(
      env,
      await outputRowsForProductionRequest(env, requestRecord.id, { includeInactive: true }),
      { finishedVideo: true }
    );
  }
  const batchLimit = Number.isFinite(limit) && limit > 0
    ? Math.floor(limit)
    : (finishedVideo ? azExpectedOutputCount(studioRequestNotesText(requestRecord)) : null);
  let outputRows=(await canonicalFanoutRead("destinations",
    () => outputRowsForProductionRequest(env,requestRecord.id))).filter(row=>Boolean(f(row,"Enabled")));
  if (finishedVideo) outputRows = keepFinishedOutputRows(outputRows, requestRecord);
  if(!outputRows.length) return {enabled_output_count:0,routed_count:0,blocked_count:0,remaining:0,work_items:[],single_parent_mode:true};
  const candidates = onlyMissing
    ? outputRows.filter((row) =>
        !Boolean(f(row, "Platform_Output_Exists"))
        && !arrayOrEmpty(f(row, "Platform_Output")).some((id) => /^rec[A-Za-z0-9]+$/.test(String(id || ""))))
    : outputRows;
  // Resume counts describe this attempt, not the entire destination set.
  // Skipped links are provisional until the finalizer verifies all typed FKs.
  const previously_linked_count = outputRows.length - candidates.length;
  if(cityIslandMissingOnly&&(outputRows.length!==3||previously_linked_count!==1||candidates.length!==2||!["recG0TMItfE3pjNON","recunFk2ueUpwVv7j"].every(id=>candidates.some(row=>row.id===id))))throw new HttpError(409,"City Island partial destination set changed");
  const batch = batchLimit == null ? candidates : candidates.slice(0, batchLimit);
  const remaining = Math.max(0, candidates.length - batch.length);
  if (!batch.length && !selectedPhotoReview) {
    return {
      enabled_output_count: outputRows.length,
      routed_count: 0,
      previously_linked_count,
      blocked_count: 0,
      remaining: 0,
      work_items: [],
      single_parent_mode: true,
      already: true,
    };
  }
  let parent=await canonicalFanoutRead("parent_content",
    () => airtableFetch(env,env.AIRTABLE_CONTENT_TABLE_ID,parentContentItemId));
  if (String(f(parent, "Content_Status") || "").trim() === "Archived") return {enabled_output_count:outputRows.length,routed_count:0,blocked_count:candidates.length,remaining:0,work_items:[],single_parent_mode:true,discarded_archived_parent:true};
  if (selectedPhotoReview) {
    // Reconcile only preapproval seed artifacts from a partial fanout.
    // Use the typed canonical parent/request and exact reverse destination
    // receipt; never infer ownership from title or platform alone.
    const requestRows=await selectedVoRest(env,"production_requests?airtable_record_id=eq."+encodeURIComponent(requestRecord.id)+"&select=id,request_status,production_notes,publish_status&limit=2");
    const parentRows=await selectedVoRest(env,"content_items?airtable_record_id=eq."+encodeURIComponent(parent.id)+"&select=id,production_request_id,content_profile_id&limit=2");
    if(requestRows?.length!==1||parentRows?.length!==1
      ||parentRows[0].production_request_id!==requestRows[0].id
      ||!selectedPhotoReviewFanout(requestRows[0].production_notes,requestRows[0].request_status))
      throw new HttpError(409,"Selected-photo partial fanout ownership changed");
    const nativeParent=parentRows[0];
    const existing=await selectedVoRest(env,"platform_outputs?content_item_id=eq."+encodeURIComponent(nativeParent.id)+"&select=*&limit=13");
    if(!Array.isArray(existing)||existing.length>12)throw new HttpError(409,"Selected-photo partial outputs unverified");
    const seen=new Set();
    for(const row of existing){
      const refs=row.error_messages?.Production_Request_Output;
      const dest=Array.isArray(refs)&&refs.length===1?outputRows.find(x=>x.id===refs[0]):null;
      if(!dest||seen.has(dest.id)||row.content_profile_id!==nativeParent.content_profile_id
        ||row.platform!==f(dest,"Platform")||row.studio_output_type!==f(dest,"Output_Type")
        ||!safeUnapprovedSeed(row,requestRows[0]))throw new HttpError(409,"Selected-photo existing output needs exact preapproval reconciliation");
      seen.add(dest.id);
      const hasClock=Boolean(row.scheduled_post_date||row.studio_scheduled_at||row.youtube_scheduled_publish_at);
      const profileId=studioFirstLinkedId(f(parent,"Content_Profile"));
      let current=row;
      if(hasClock&&scheduleReservationLaneEnabled(env,profileId,row.platform)){
        await studioAtomicApplyPlatformOutputSeedSchedule(env,{
          platformOutput:{id:row.airtable_record_id},desiredSchedule:null,vacate:true,
          operationId:"selected-photo-preapproval-vacate:"+requestRecord.id+":"+dest.id+":"+row.airtable_record_id,
        });
        const reread=await selectedVoRest(env,"platform_outputs?id=eq."+encodeURIComponent(row.id)+"&select=*&limit=2");
        if(reread?.length!==1||!safeUnapprovedSeed(reread[0],requestRows[0])||reread[0].scheduled_post_date
          ||reread[0].studio_scheduled_at||reread[0].youtube_scheduled_publish_at)
          throw new HttpError(409,"Selected-photo seed schedule release unverified");
        current=reread[0];
      }
      if(current.publish_status==="Not Ready"&&current.review_status==="Pending Review"
        &&current.auto_publish_enabled===false&&!current.scheduled_post_date
        &&!current.studio_scheduled_at&&!current.youtube_scheduled_publish_at)continue;
      // Canonical CAS, never touch a changed/approved output. Non-atomic
      // lanes have no durable reservation to release.
      const patched=await selectedVoRest(env,"platform_outputs?id=eq."+encodeURIComponent(current.id)
        +"&updated_at=eq."+encodeURIComponent(current.updated_at)
        +(current.production_approved_at ? "&production_approved_at=eq."+encodeURIComponent(current.production_approved_at) : "&production_approved_at=is.null")
        +"&published_at=is.null&select=id,review_status,publish_status,auto_publish_enabled,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at",{
        method:"PATCH",headers:{Prefer:"return=representation"},body:{
          review_status:"Pending Review",publish_status:"Not Ready",auto_publish_enabled:false,
          scheduled_post_date:null,studio_scheduled_at:null,youtube_scheduled_publish_at:null,
          updated_at:new Date().toISOString(),
        },
      });
      if(patched?.length!==1||patched[0].id!==current.id||patched[0].review_status!=="Pending Review"
        ||patched[0].publish_status!=="Not Ready"||patched[0].auto_publish_enabled!==false
        ||patched[0].scheduled_post_date||patched[0].studio_scheduled_at||patched[0].youtube_scheduled_publish_at)
        throw new HttpError(409,"Selected-photo review seed correction unverified");
    }
  }
  const filledAssets = item4FillAiOverlayFallbacks(item4ParseJson(f(requestRecord, "Studio_Master_Assets_JSON"), []), requestRecord, parent);
  if (JSON.stringify(filledAssets) !== JSON.stringify(item4ParseJson(f(requestRecord, "Studio_Master_Assets_JSON"), []))) {
    const assetPatch = { Studio_Master_Assets_JSON: JSON.stringify(filledAssets) };
    const receipt = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id, {
      method: "PATCH",
      body: JSON.stringify({ fields: assetPatch, typecast: false }),
    });
    if (receipt?.id !== requestRecord.id) throw new Error("Studio fanout master asset identity mismatch");
    requestRecord = {...requestRecord, fields:{...requestRecord.fields, ...assetPatch, ...receipt.fields}};
  }
  parent=await restoreParentContentItemFromStudioUmbrella(env,parent);
  const profileDefaults=await productionProfileDefaultsForParentContentItem(env,parent);
  const workItems=[]; let routed=0,blocked=0;
  for(const outputRow of batch){
    const effective=await buildOutputWorkItemEffective(env,outputRow,requestRecord,parent,profileDefaults,{recoveryHold:options.recoveryHold===true});
    const route=effective.route;
    if(effective.issues.length){
      blocked++;
      await airtableFetch(env,PRODUCTION_REQUEST_OUTPUT_TABLE,outputRow.id,{method:"PATCH",body:JSON.stringify({fields:{Content_Item:[parent.id],Pipeline_Family:route?.pipeline_family||null,Pipeline_Route_Status:"Blocked",Pipeline_Route_Notes:effective.issues.join(" "),Routed_At:null,Updated_At:new Date().toISOString()},typecast:false})});
      workItems.push({production_request_output_record_id:outputRow.id,routed:false,issues:effective.issues});
      continue;
    }
    // The existing Producer owns crop creation and source stamping. Never
    // seed render-ready or publish-ready rows from partially prepared media.
    const sourcePackage=options.pendingVariantAdmission===true?null:item4StudioSourcePackageForOutput(requestRecord,outputRow,effective,parent);
    let seed=platformOutputSeedFields(parent,requestRecord,outputRow,effective,sourcePackage,{
      recoveryHold:options.recoveryHold===true,
      recoveryReviewOnly:options.recoveryReviewOnly===true,
      promotionReadbackRecovery:options.promotionReadbackRecovery===true,
    });
    if(options.pendingVariantAdmission===true){
      // No user hold; these are genuine unapproved, non-renderable Production
      // identities. The normal Producer stamps a verified source package.
      seed=pendingVariantOutputSeed(seed);
    }
    let atomicSeedSchedule = null;
    let atomicSeedVacate = false;
    let atomicSeedHasScheduleMutation = false;
    // Only allowlisted profile/platform lanes use the atomic seed transaction.
    // The global flag by itself is insufficient: other lanes must keep the
    // existing seed write, otherwise the atomic adapter calls its 503 guard.
    const seedProfileId = studioFirstLinkedId(f(parent, "Content_Profile"));
    // A newly created review-only row has no reservation to vacate. Keep its
    // explicit null clocks in the canonical create and never call the scheduler.
    if(cityIslandMissingOnly&&(seed.Do_Not_Publish!==true||seed.Auto_Publish_Enabled!==false||seed.Scheduled_Post_Date!==null||seed.Studio_Scheduled_At!==null||seed.YouTube_Scheduled_Publish_At!==null))throw new HttpError(409,"City Island missing seed must be held and unscheduled");
    if (options.recoveryReviewOnly !== true
        && scheduleReservationLaneEnabled(env, seedProfileId, effective.platform)
        && Object.prototype.hasOwnProperty.call(seed, "Scheduled_Post_Date")) {
      if(!cityIslandMissingOnly){
      atomicSeedHasScheduleMutation = true;
      atomicSeedVacate = seed.Scheduled_Post_Date == null || String(seed.Scheduled_Post_Date || "").trim() === "";
      atomicSeedSchedule = atomicSeedVacate ? null : String(seed.Scheduled_Post_Date).trim();
      seed = { ...seed };
      delete seed.Scheduled_Post_Date;
      delete seed.YouTube_Scheduled_Publish_At;
      delete seed.Studio_Scheduled_At;
      }
    }
    const existingLinks=arrayOrEmpty(f(outputRow,"Platform_Output"));
    let poId=existingLinks.find(id=>/^rec[A-Za-z0-9]+$/.test(String(id||"")))||null;
    // When an atomic seed reservation rejects an explicit time, the Platform
    // Output has already been created and its reverse Airtable link exists.
    // Reuse that verified record on retry: do NOT create another Story.
    if(!poId){
      const inverseIds=[...new Set(arrayOrEmpty(f(outputRow,"Platform Outputs"))
        .map(id=>String(id||"").trim())
        .filter(id=>/^rec[A-Za-z0-9]{14}$/.test(id)))];
      if(inverseIds.length>1) throw new HttpError(409,"Multiple Platform Outputs linked to a single Production Request Output; manual deduplication required");
      if(inverseIds.length===1){
        const inverse=await airtableFetch(env,STUDIO_PLATFORM_OUTPUT_TABLE,inverseIds[0]);
        const ownerOk=arrayOrEmpty(f(inverse,"Production_Request_Output")).includes(outputRow.id)
          && arrayOrEmpty(f(inverse,"Content_Item")).includes(parent.id)
          && String(f(inverse,"Platform")||"").trim()===effective.platform
          && String(f(inverse,"Studio_Output_Type")||"").trim()===effective.output_type;
        if(!ownerOk) throw new HttpError(409,"Platform Output reverse link owner mismatch; refusing duplicate fanout");
        poId=inverse.id;
      }
    }
    if(!poId && !onlyMissing){
      const proId=String(f(outputRow,"Production_Request_Output_ID")||"").replace(/'/g,"\\'");
      if(proId){
        const found=await listRecords(env,STUDIO_PLATFORM_OUTPUT_TABLE,{limit:1,filterFormula:`FIND(',${proId},', ',' & ARRAYJOIN({Production_Request_Output}) & ',') > 0`});
        poId=found?.[0]?.id||null;
      }
    }
    // Record-id reuse: seed always writes Production_Request_Output=[PRO rec].
    // After Supabase PRO reads dropped Platform_Output, heal still sees every
    // Enabled PRO as missing (Airtable PRO lists are also densified without
    // that link). Reuse by PRO record id before POST. Formula must match
    // translateOutputSideFormula (double-quoted &"") or Supabase returns null
    // and the single-quote &'' shape never finds the existing rows.
    if(!poId){
      const proRec=String(outputRow.id||"").trim();
      if(/^rec[A-Za-z0-9]{14}$/.test(proRec)){
        const found=await listRecords(env,STUDIO_PLATFORM_OUTPUT_TABLE,{
          limit:1,
          filterFormula:`FIND('${proRec}',ARRAYJOIN({Production_Request_Output})&"")`,
        });
        poId=found?.[0]?.id||null;
      }
    }
    if(!poId && finishedVideo){
      const destKey=canonicalFinishedDestinationKey(f(outputRow,"Platform"), f(outputRow,"Output_Type"));
      const existingPos=await listExistingFinishedPlatformOutputs(env, requestRecord, parent);
      const match=existingPos.find((row) => finishedDestinationKeyFromPlatformOutput(row) === destKey);
      if(match) poId=match.id;
      else {
        const liveKeys=new Set(existingPos.map(finishedDestinationKeyFromPlatformOutput).filter(Boolean));
        if(!shouldCreateFinishedOutput(liveKeys, destKey)){
          blocked++;
          await airtableFetch(env,PRODUCTION_REQUEST_OUTPUT_TABLE,outputRow.id,{method:"PATCH",body:JSON.stringify({fields:{Content_Item:[parent.id],Pipeline_Family:route?.pipeline_family||null,Pipeline_Route_Status:"Blocked",Pipeline_Route_Notes:"Finished-video hard cap: six destinations already exist.",Routed_At:null,Updated_At:new Date().toISOString()},typecast:false})});
          workItems.push({production_request_output_record_id:outputRow.id,routed:false,issues:["finished_video_hardcap"]});
          continue;
        }
      }
    }
    // A concurrent or partial fanout must never be restamped by this new
    // zero-output-only policy, including an existing owner's hold or approval.
    if(poId && options.pendingVariantAdmission===true)throw new HttpError(409,"Pending-variant admission existing destination requires readback");
    if(poId && cityIslandMissingOnly)throw new HttpError(409,"Existing City Island missing-destination output discovered; reconcile instead");
    if(poId && storyboardReview)throw new HttpError(409,"Storyboard destination appeared after canonical reconciliation; observe and retry without restamping");
    if (poId && options.recoveryReviewOnly === true) {
      throw new HttpError(409, "Existing output discovered during review-only recovery; reconcile instead");
    }
    let po;
    let createdNewPlatformOutput=false;
    let newlyCreatedOutputId=null;
    if(poId) {
      const current=await airtableFetch(env,STUDIO_PLATFORM_OUTPUT_TABLE,poId);
      // #4632: An interrupted seed create can leave its exact reverse owner
      // present without the destination FK. A null-to-null schedule write is
      // not production work. Reconcile the existing link under the shared
      // approval lock, without restamping the output or touching the lane.
      const heldSeedRetry=atomicSeedHasScheduleMutation&&atomicSeedVacate
        && onlyMissing&&options.recoveryHold===true&&!finishedVideo
        && !studioIsAzFinishedVideo(requestRecord)&&!productionRequestRevisionOpen(requestRecord)
        && !f(requestRecord,"Test_Run_ID")&&![true,"true","Yes"].includes(f(parent,"Do_Not_Produce"))
        && studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env)
        && /^origin=autonomous(?: cited_trend=library)?$/m.test(String(f(requestRecord,"Production_Notes")||""))
        && sourcePackage?.status==="Ready"&&f(current,"Do_Not_Publish")===true
        && f(current,"Publish_Hold_Reason")==="Recovery fanout requires separate safety verification before publishing."
        && ["Scheduled_Post_Date","Studio_Scheduled_At","YouTube_Scheduled_Publish_At"].every(k=>!f(current,k));
      if(heldSeedRetry){
        await withOutputApprovalLock(env.STUDIO_MEDIA,poId,async()=>{
          const proof=await verifyExistingAutonomousHeldSeed({
            request:requestRecord.id,destination:outputRow.id,parent:parent.id,
            output:poId,profile:seedProfileId,platform:effective.platform,type:effective.output_type,
          },seed,{
            read:path=>selectedVoRest(env,path),
            readLane:t=>readScheduleReservationLane(env,{content_profile_id:t.profile,platform:t.platform}),
            readFence:id=>env.STUDIO_MEDIA.head("studio/state/initial-publish-fence/v1/"+id+".json"),
          });
          if(!proof.ok)throw new HttpError(409,"Existing held production seed needs exact reconciliation: "+proof.reason);
          const now=new Date().toISOString();
          await airtableFetch(env,PRODUCTION_REQUEST_OUTPUT_TABLE,outputRow.id,{method:"PATCH",body:JSON.stringify({fields:{Content_Item:[parent.id],Platform_Output:[poId],Pipeline_Family:route.pipeline_family,Pipeline_Route_Status:"Routed",Pipeline_Route_Notes:"Single-parent route: "+route.pipeline_family+"; exact existing held preapproval seed reused without schedule mutation; Platform Output "+poId+"; Content Item "+parent.id+".",Routed_At:now,Updated_At:now},typecast:false})});
          const linked=await selectedVoRest(env,"production_request_outputs?id=eq."+encodeURIComponent(proof.destinationUuid)+"&select=id,platform_output_id,content_item_id&limit=2");
          if(linked?.length!==1||linked[0].id!==proof.destinationUuid||linked[0].platform_output_id!==proof.outputUuid||linked[0].content_item_id!==proof.parentUuid)
            throw new HttpError(409,"Existing held seed destination link readback unverified");
        });
        routed++;
        workItems.push({production_request_output_record_id:outputRow.id,platform:effective.platform,output_type:effective.output_type,content_item_record_id:parent.id,platform_output_record_id:poId,routed:true});
        continue;
      }
      // A fanout retry is not a new creative revision. Do not replace a verified
      // gallery, a held producer-owned package, or a human-approved output.
      const cf=current?.fields || {};
      const preserveGallery=producerOwnsMetaGallery4522(cf) && (completedMetaGallery4522(cf) || cf.Do_Not_Publish===true || cf.Output_Status==="Approved for Publishing" || cf.Output_Status==="Published" || cf.Review_Status==="Approved");
      if (finishedVideo && onlyMissing) {
        // An interrupted response may leave an already-created destination.
        // Reuse only the exact reverse owner and do not reset its media or review.
        if (!arrayOrEmpty(f(current,"Production_Request_Output")).includes(outputRow.id)
            || !arrayOrEmpty(f(current,"Content_Item")).includes(parent.id)
            || String(f(current,"Platform") || "").trim()!==effective.platform
            || String(f(current,"Studio_Output_Type") || "").trim()!==effective.output_type)
          throw new HttpError(409,"Finished-video existing destination owner mismatch");
        po=current;atomicSeedHasScheduleMutation=false;
      }
      else if(preserveGallery){po=current;atomicSeedHasScheduleMutation=false;}
      else po=await airtableFetch(env,STUDIO_PLATFORM_OUTPUT_TABLE,poId,{method:"PATCH",body:JSON.stringify({fields:seed,typecast:true})});
    }
    else {
      po=await airtableFetch(env,STUDIO_PLATFORM_OUTPUT_TABLE,"",{method:"POST",body:JSON.stringify({fields:seed,typecast:true})});
      createdNewPlatformOutput=true;
      newlyCreatedOutputId=po?.id || null;
    }
    if(createdNewPlatformOutput){
      try {
        const reconciled=await item4ReconcileCreatedPlatformOutput(env,outputRow,po);
        if(reconciled?.keeper?.id) po=reconciled.keeper;
      } catch(error) {
        console.warn("Platform Output fanout post-create reconciliation failed", outputRow.id, error);
      }
    }
    let deferredScheduleMessage="";
    // #4632: A fresh, held preapproval recovery seed with no clocks has
    // nothing to vacate. Do not acquire a publishing reservation merely to
    // write nulls; a quarantined publishing lane must not block new media
    // production. The existing-held retry above has its own exact proof.
    // Ordinary library readback can deliberately omit a hold; a brand-new
    // still-unapproved output in that narrow path likewise needs no vacate.
    const freshOrdinaryPreapproval=seed.Do_Not_Publish!==true
      && options.recoveryHold===true
      && !effective.recovery_media_issue
      && seed.Output_Status==="In Production"&&seed.Review_Status==="Pending Review"
      && seed.Publish_Status==="Not Ready"&&!seed.Publish_Hold_Reason;
    if (atomicSeedHasScheduleMutation && atomicSeedVacate
        && options.recoveryHold === true && onlyMissing && !finishedVideo
        && !studioIsAzFinishedVideo(requestRecord) && !productionRequestRevisionOpen(requestRecord)
        && !f(requestRecord,"Test_Run_ID")
        && /(?:^|\n)origin=autonomous(?:\s|$)/.test(String(f(requestRecord,"Production_Notes")||""))
        && createdNewPlatformOutput && newlyCreatedOutputId === po?.id
        && (seed.Do_Not_Publish === true || freshOrdinaryPreapproval) && seed.Auto_Publish_Enabled === false) {
      const fresh=await airtableFetch(env,STUDIO_PLATFORM_OUTPUT_TABLE,po.id);
      const owners=arrayOrEmpty(f(fresh,"Production_Request_Output"));
      const parents=arrayOrEmpty(f(fresh,"Content_Item"));
      if (fresh?.id===newlyCreatedOutputId
          && owners.length===1 && owners[0]===outputRow.id
          && parents.length===1 && parents[0]===parent.id
          && f(fresh,"Platform")===effective.platform
          && f(fresh,"Studio_Output_Type")===effective.output_type
          && (seed.Do_Not_Publish===true ? f(fresh,"Do_Not_Publish")===true : f(fresh,"Do_Not_Publish")===false&&!f(fresh,"Publish_Hold_Reason")&&f(fresh,"Output_Status")==="In Production")
          && f(fresh,"Auto_Publish_Enabled")===false
          && f(fresh,"Review_Status")==="Pending Review" && f(fresh,"Publish_Status")==="Not Ready"
          && ["Scheduled_Post_Date","Studio_Scheduled_At","YouTube_Scheduled_Publish_At",
            "Review_Decision_At","Published_At","Platform_Post_URL","Platform_Post_ID",
            "Platform_Media_ID","YouTube_Video_ID","TikTok_Draft_Publish_ID",
            "Publish_Started_At","Last_Publish_Attempt_At"].every(k=>!f(fresh,k))
          && Number(f(fresh,"Publish_Attempt_Count")||0)===0) {
        po=fresh;
        atomicSeedHasScheduleMutation=false;
        deferredScheduleMessage=" Fresh preapproval seed has no schedule to vacate; scheduling remains fenced until approval.";
      }
    }
    if (atomicSeedHasScheduleMutation && po?.id) {
      try {
        po = await studioAtomicApplyPlatformOutputSeedSchedule(env, {
          platformOutput: po,
          desiredSchedule: atomicSeedSchedule,
          vacate: atomicSeedVacate,
          operationId: `production-seed:${requestRecord.id}:${outputRow.id}:${po.id}`,
        });
        const requestedMs = Date.parse(String(atomicSeedSchedule || ""));
        const reservedMs = Date.parse(String(f(po, "Scheduled_Post_Date") || ""));
        if (Number.isFinite(requestedMs) && Number.isFinite(reservedMs) && requestedMs !== reservedMs) {
          deferredScheduleMessage = ` Blackout requested time ${new Date(requestedMs).toISOString()} automatically moved to verified MAE reservation ${new Date(reservedMs).toISOString()}.`;
        }
      } catch(error) {
        // Production routing is not a publishing approval. If another output
        // owns the requested time, keep the source+Platform Output but withhold
        // scheduling until Factory review rather than continually retrying I3.
        const isConflict=Number(error?.status)===409
          && String(error?.message||"").includes("Requested Platform Output seed schedule conflicts with another output");
        if (!isConflict || atomicSeedVacate) throw error;
        const readback=await airtableFetch(env,STUDIO_PLATFORM_OUTPUT_TABLE,po.id);
        const hasReservation=Boolean(
          f(readback,"Scheduled_Post_Date") || f(readback,"Studio_Scheduled_At")
          || f(readback,"YouTube_Scheduled_Publish_At")
        );
        if(hasReservation) throw error;
        po=readback;
        deferredScheduleMessage=` Requested time ${atomicSeedSchedule} was NOT reserved (profile/platform conflict). Leave this output unscheduled until the normal approval-stage scheduler allocates an allowed MAE slot.`;
        console.warn("Studio output routed with unreserved conflicting time",requestRecord.id,outputRow.id);
      }
    }
    const now=new Date().toISOString();
    await airtableFetch(env,PRODUCTION_REQUEST_OUTPUT_TABLE,outputRow.id,{method:"PATCH",body:JSON.stringify({fields:{Content_Item:[parent.id],Platform_Output:[po.id],Pipeline_Family:route.pipeline_family,Pipeline_Route_Status:"Routed",Pipeline_Route_Notes:`Single-parent route: ${route.pipeline_family}; Platform Output ${po.id}; Content Item ${parent.id}.${deferredScheduleMessage}`,Routed_At:now,Updated_At:now},typecast:false})});
    routed++;
    workItems.push({production_request_output_record_id:outputRow.id,platform:effective.platform,output_type:effective.output_type,content_item_record_id:parent.id,platform_output_record_id:po.id,routed:true});
  }
  if (studioIsFinishedPassthrough(requestRecord) && parent?.id && routed > 0) {
    await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, parent.id, {
      method: "PATCH",
      body: JSON.stringify({
        fields: {
          Include_Thumbnail: "Yes",
          Include_Voiceover: "No",
          Voiceover_Status: "Not Needed",
          Thumbnail_Status: studioAiThumbnailUrl(f(parent, "Thumbnail_URL")) ? "Generated" : "Ready",
          Thumbnail_Prompt: item4StudioThumbnailPrompt(requestRecord, parent),
        },
        typecast: true,
      }),
    }).catch(() => null);
  }
  return {enabled_output_count:outputRows.length,routed_count:routed,previously_linked_count,blocked_count:blocked,remaining,work_items:workItems,single_parent_mode:true};
}
/*__STUDIO_WORKER_END:fanoutProductionRequestOutputsToContentItems__*/

export async function completeProductionRequestPromotionSideEffects(env, requestRecordId, requestRecord, contentItemId, options = {}) {
  let current = requestRecord;
  let directiveBridge = options.directiveBridge || null;
  let outputFanout = options.outputFanout || null;

  if (!options.skipRouting) {
    // Exact no-output recovery has a verified existing Content Item and a
    // complete source plan. Do not re-read and restamp its directives before
    // reconstructing the missing outputs; this was the failing read in v1.
    if (!(options.recoveryHold === true && options.skipDirectiveSync === true)) {
      try {
        directiveBridge = await syncProductionRequestDirectivesToContentItem(
          env, current, contentItemId
        );
      } catch (error) {
        if (options.recoveryHold === true) {
          const wrapped = new Error("recovery_directive_sync: " + String(error?.message || error));
          wrapped.recoveryStage = "directive_sync";
          throw wrapped;
        }
        throw error;
      }
    }

    // A Submitted approval may have already created some destinations before
    // a timeout. Do not restamp those existing outputs (or their Remotion jobs)
    // while completing the missing fanout. Explicit Factory revisions still
    // update their existing destinations through the normal full route.
    try {
      outputFanout = await fanoutProductionRequestOutputsToContentItems(
        env,
        current,
        contentItemId,
        studioFinishedOriginKind(current) === "finished-video"
          ? { onlyMissing: true, limit: Math.min(2, azExpectedOutputCount(studioRequestNotesText(current))) }
          : { onlyMissing: !productionRequestRevisionOpen(current) || options.cityIslandMissingOnly===true, cityIslandMissingOnly:options.cityIslandMissingOnly===true, recoveryHold: options.recoveryHold === true,
              recoveryReviewOnly: options.recoveryReviewOnly === true,
              promotionReadbackRecovery: options.promotionReadbackRecovery === true,pendingVariantAdmission:options.pendingVariantAdmission===true }
      );
    } catch (error) {
      if (options.recoveryHold === true) {
        const wrapped = new Error("recovery_fanout: " + String(error?.message || error));
        wrapped.recoveryStage = "fanout";
        throw wrapped;
      }
      throw error;
    }
  }

  if (options.routingOnly) {
    return { requestRecord: current, directiveBridge, outputFanout };
  }

  // Seed and theme the AI slots first. P2 speaks the script that arming stamps,
  // so the themed narration has to exist before either of them runs or the
  // voiceover can only ever describe the creator-supplied photos.
  if (String(f(current, "Master_Content_Type") || "").trim() === "Carousel"
    || item4EffectivePhotoCount(current) > item4AssetManifest(current).length) {
    try {
      const seeded = await item4EnsureAiSourceMasters(env, current, { id: contentItemId });
      if (seeded?.requestRecord) current = seeded.requestRecord;
    } catch (error) {
      console.warn("Studio AI source seed failed", error);
    }
  }

  // Seeding authors the caption whenever it themed AI slots. An all-manual photo set
  // never reaches that path, so it needs its own caption before arming stamps one.
  try {
    await item4EnsureStudioPostCaption(env, current, contentItemId);
  } catch (error) {
    console.warn("Studio post caption ensure failed", error);
  }

  try {
    await armStudioParentForP3Handoff(env, contentItemId, current);
  } catch (error) {
    console.warn("P3 parent arm failed", error);
  }
  const armed = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentItemId).catch(() => null);
  const finished = studioIsFinishedPassthrough(current);
  const needVoiceover = !finished
    && String(f(armed || {}, "Include_Voiceover") || "").trim() === "Yes"
    && !String(f(armed || {}, "Voiceover_URL") || "").trim();
  const needAiThumb = studioNeedsAiThumbnail(armed, current);
  try {
    if (needVoiceover || needAiThumb) await pulseStudioP2Handoff(env, contentItemId, current);
    if (!finished) await pulseStudioP3Handoff(env, contentItemId, current);
  } catch (error) {
    console.warn("Studio promote media pulse failed", error);
  }
  if (Number(outputFanout?.routed_count || 0) > 0) {
    const existingJob = parseStudioProductionJob(current);
    // An escalated job can own an in-flight or completed Remotion render.
    // Finish the approval/fanout, but never automatically replay that job:
    // an operator must first verify the existing render and local runner code.
    if (String(existingJob?.step || "") === "escalated") {
      console.warn("Studio produce remains escalated pending guarded resume", requestRecordId);
    } else {
      try { await enqueueStudioProductionJob(env, requestRecordId); } catch (error) {
        console.warn("Studio produce enqueue after output fanout failed", requestRecordId, error);
      }
    }
  }
  return { requestRecord: current, directiveBridge, outputFanout };
}
/*__STUDIO_WORKER_END:completeProductionRequestPromotionSideEffects__*/

export function assertProductionRequestFanoutComplete(outputFanout) {
  const enabled = Number(outputFanout?.enabled_output_count || 0);
  const routed = Number(outputFanout?.routed_count || 0);
  const blocked = Number(outputFanout?.blocked_count || 0);
  const remaining = Number(outputFanout?.remaining || 0);
  const already = outputFanout?.already === true;
  const prior = Number(outputFanout?.previously_linked_count ?? (already ? enabled : 0));

  if (enabled < 1) {
    throw new HttpError(409, "Promotion created the Content Item, but there are no enabled outputs to route into the Platform Pipeline.");
  }
  // This is only attempt accounting. The mandatory committed readback below
  // independently verifies every prior and newly routed destination.
  if (!Number.isInteger(prior) || prior < 0 || prior > enabled ||
      !Number.isInteger(routed) || routed < 0 || blocked > 0 || remaining > 0 ||
      prior + routed !== enabled) {
    throw new HttpError(
      409,
      `Platform Output routing is incomplete (${routed} newly routed + ${prior} previously linked / ${enabled}, ${blocked} blocked, ${remaining} remaining). ${[...new Set((outputFanout?.work_items || []).flatMap(item => item.issues || []))].join(" ").slice(0,800)} Existing content is preserved; do not create a replacement request.`
    );
  }
}
/*__STUDIO_WORKER_END:assertProductionRequestFanoutComplete__*/

export async function cancelSiblingProductionRequestsForIdea(env, ideaRecord, winnerRequestId) {
  const ideaLinks = Array.isArray(f(ideaRecord, "Production Requests"))
    ? f(ideaRecord, "Production Requests")
    : [];
  let siblingIds = [...new Set(
    ideaLinks.map((value) => String(value || "").trim()).filter((id) => /^rec[A-Za-z0-9]+$/.test(id) && id !== winnerRequestId)
  )];
  // Phase 6 SoR: Idea link bag is often empty. Cancel open siblings via FK.
  if (!siblingIds.length && ideaRecord?.id) {
    const fromFk = await listSupabaseOpenProductionRequestRefsForIdea(env, ideaRecord.id).catch(() => null);
    if (Array.isArray(fromFk) && fromFk.length) {
      siblingIds = [...new Set(
        fromFk.map((row) => String(row?.id || "").trim())
          .filter((id) => /^rec[A-Za-z0-9]+$/.test(id) && id !== winnerRequestId)
      )];
    }
  }
  if (!siblingIds.length) return [];
  const loaded = await Promise.allSettled(siblingIds.map((id) => airtableFetch(env, PRODUCTION_REQUEST_TABLE, id)));
  const rows = loaded
    .filter((entry) => entry.status === "fulfilled")
    .map((entry) => ({
      id: entry.value.id,
      status: String(f(entry.value, "Request_Status") || "").trim(),
    }));
  const toCancel = siblingProductionRequestsToCancel(winnerRequestId, rows);
  for (const siblingId of toCancel) {
    await updateProductionRequestPromotionState(env, siblingId, {
      Request_Status: "Cancelled",
      Active: false,
    }).catch((error) => {
      console.warn("Studio promote sibling cancel failed", winnerRequestId, siblingId, error);
    });
  }
  return toCancel;
}
/*__STUDIO_WORKER_END:cancelSiblingProductionRequestsForIdea__*/

export async function studioNyc20261121HandoffCron(env, ctx = null, scheduledAtMs = Date.now()) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env) || !env.STUDIO_MEDIA)
    return { skipped: "authority_unavailable" };
  // All other 17 original NYC requests have verified fanout. Focus the
  // incident-only cron on the TWO still Submitted with zero Platform Outputs.
  // The existing 19-request registry is the only trusted identity source.
  const scheduled = selectExactNycHandoffSlot(scheduledAtMs);
  if (!scheduled) return { skipped: "outside_incident_window" };
  const lastTwo = ["recF11iJFCPcRbGsk", "recNHXsBTfgfuagts"];
  const nextId = lastTwo[Math.floor(Number(scheduledAtMs) / 60000) % lastTwo.length];
  const target = NYC_20261121_EXACT_HANDOFF.find(item => item.request === nextId);
  if (!target) return { skipped: "unrecognized_incident_request" };
  const firstAttemptKey = `studio/recovery/nyc-20261121/exact/${target.request}.json`;
  const priorVersionKey = `studio/recovery/nyc-20261121/sparse-patch-v2/${target.request}.json`;
  const failedV3Key = `studio/recovery/nyc-20261121/final-two-v3/${target.request}.json`;
  const receiptKey = `studio/recovery/nyc-20261121/licensed-music-v4/${target.request}.json`;
  if (await env.STUDIO_MEDIA.get(receiptKey)) return { request: target.request, skipped: "v4_already_attempted" };
  // No replay of a previously successful or uncertain attempt. EXACT v3
  // must have failed before outputs on the proven missing music-record GET.
  const v3Object = await env.STUDIO_MEDIA.get(failedV3Key);
  if (!v3Object) return { request: target.request, skipped: "v3_missing_no_retry" };
  let v3Previous;
  try { v3Previous = JSON.parse(await v3Object.text()); }
  catch { return { request: target.request, skipped: "v3_unreadable_no_retry" }; }
  if (v3Previous?.status !== "failed_no_auto_retry"
      || String(v3Previous?.error || "") !== "NOT_FOUND"
      || v3Previous?.request !== target.request
      || Number(v3Previous?.expected) !== target.expected)
    return { request: target.request, skipped: "v3_outcome_not_exact_not_found" };
  // Preserve all prior receipts. If an earlier receipt claimed verified
  // outputs, a subsequent zero-output count would be a destructive anomaly,
  // not permission to regenerate; hold for investigation.
  let earlierStatus = null, earlierError = null, v2Status = null;
  const originalObject = await env.STUDIO_MEDIA.get(firstAttemptKey);
  if (originalObject) {
    let previous;
    try { previous = JSON.parse(await originalObject.text()); }
    catch { return { request: target.request, skipped: "unreadable_first_receipt" }; }
    earlierStatus = String(previous?.status || "").slice(0, 80);
    earlierError = String(previous?.error || "").slice(0, 240);
    if (/^verified_fanout/.test(earlierStatus))
      return { request: target.request, skipped: "prior_verified_fanout_needs_investigation" };
  }
  const v2Object = await env.STUDIO_MEDIA.get(priorVersionKey);
  if (v2Object) {
    let previous;
    try { previous = JSON.parse(await v2Object.text()); }
    catch { return { request: target.request, skipped: "unreadable_v2_receipt" }; }
    v2Status = String(previous?.status || "").slice(0, 80);
    if (/^verified_fanout/.test(v2Status))
      return { request: target.request, skipped: "prior_v2_verified_fanout_needs_investigation" };
  }

  // Each ID is from one of the two original NYC batches. An unrelated
  // request, revision, source identity or partial fanout is never recovered.
  let requestRecord, idea, parent, rows;
  try {
    [requestRecord, idea, parent] = await Promise.all([
      airtableFetch(env, PRODUCTION_REQUEST_TABLE, target.request),
      airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, target.idea),
      airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, target.content),
    ]);
    rows = await outputRowsForProductionRequest(env, target.request);
  } catch (error) {
    return { request: target.request, skipped: "authoritative_read_unavailable", error: String(error?.message || error).slice(0, 160) };
  }
  const reason = exactNycHandoffPreflight({ target, request: requestRecord, idea, parent, rows });
  if (reason) return { request: target.request, skipped: reason };
  // The original selected music recB16KVhLkAsh7rj was absent from the
  // authoritative Supabase media catalog. The two exact PRs were patched
  // transactionally to this existing Adobe Stock licensed, unrestricted
  // soundtrack while preserving the original music ID and source photos in
  // an incident audit. Never run if the operator changed the selection.
  const musicId = "rectuNg9zTiPiF81G";
  const selected = f(requestRecord, "Selected_Music_Asset");
  if (!Array.isArray(selected) || selected.length !== 1 || selected[0] !== musicId)
    return { request: target.request, skipped: "licensed_music_selection_changed" };
  let music;
  try { music = await airtableFetch(env, env.AIRTABLE_MEDIA_TABLE_ID, musicId); }
  catch { return { request: target.request, skipped: "licensed_music_asset_read_unavailable" }; }
  if (String(f(music, "Media_Class") || "") !== "Audio"
      || String(f(music, "Asset_Role") || "") !== "Music"
      || String(f(music, "Asset_Status") || "") !== "Available"
      || String(f(music, "Rights_Status") || "") !== "Licensed"
      || Boolean(f(music, "Do_Not_Use"))
      || !String(f(music, "Google Drive File ID") || "").trim()
      || (Array.isArray(f(music, "Content_Profile")) && f(music, "Content_Profile").length))
    return { request: target.request, skipped: "licensed_music_asset_failed_preflight" };
  // A partially committed fanout can have real Platform Outputs even when
  // Phase-6 PRO FKs are hollow. Checking only the PRO link would duplicate
  // those real outputs. Verify the ORIGINAL parent UUID's complete PO inventory.
  let existingOutputs;
  try {
    existingOutputs = await listSupabaseContentPlatformOutputs(env, target.content, { limit: 60 });
  } catch (error) {
    return { request: target.request, skipped: "platform_output_census_unavailable" };
  }
  if (existingOutputs.length) {
    return { request: target.request, skipped: "existing_platform_outputs_need_reconcile",
      existing_count: existingOutputs.length };
  }
  const started = new Date().toISOString();
  const receipt = { schema: "studio.nyc-20261121-licensed-music-v4.1", request: target.request,
    idea: target.idea, content: target.content, expected: target.expected, started_at: started,
    previous_receipt_status: earlierStatus, previous_receipt_error: earlierError,
    v2_receipt_status: v2Status, v3_receipt_status: v3Previous.status, v3_error: v3Previous.error,
    original_missing_music_id: "recB16KVhLkAsh7rj", music_id: musicId,
    licensed_music_verified: true, publish_actions: 0, schedule_actions: 0, status: "attempted" };
  // R2 durable receipt precedes side effects. A failure here means NO mutation.
  await env.STUDIO_MEDIA.put(receiptKey, JSON.stringify(receipt), {
    httpMetadata: { contentType: "application/json" },
  });
  try {
    const result = await finalizeProductionRequestPromotion(env, target.request, idea, ctx);
    const actual = result?.outputFanout;
    const fields = result?.requestRecord?.fields || {};
    const valid = fields.Request_Status === "Promoted"
      && !result?.supersededByRequestId
      && Number(actual?.enabled_output_count) === target.expected
      && Number(actual?.routed_count) === target.expected
      && Number(actual?.blocked_count || 0) === 0
      && Number(actual?.remaining || 0) === 0;
    let checked = false;
    let resumeAccepted = false;
    let resumeReason = "";
    if (valid) {
      try {
        const outputs = await listSupabaseContentPlatformOutputs(env, target.content, { limit: 60 });
        const links = await outputRowsForProductionRequest(env, target.request);
        const names = new Set(outputs.map(o =>
          `${String(f(o, "Platform") || "")}::${String(f(o, "Studio_Output_Type") || "")}`));
        const expected = new Set(rows.map(o =>
          `${String(f(o, "Platform") || "")}::${String(f(o, "Output_Type") || "")}`));
        checked = outputs.length === target.expected && links.length === target.expected
          && links.every(o => Boolean(f(o, "Platform_Output_Exists")))
          && names.size === expected.size && [...expected].every(name => names.has(name));
        if (!checked) resumeReason = "output_identity_or_link_readback_mismatch";
      } catch (error) {
        resumeReason = "output_owner_readback_failed";
      }
    }
    // This exact allowlist was proven to have ZERO live Platform Outputs before
    // recovery, with escalation solely caused by missing outputs. One resume of
    // the SAME job is authorized only after readback confirms all destinations.
    // The normal publisher and scheduler are never invoked here.
    if (valid && checked) {
      try {
        const resumed = await enqueueStudioProductionJob(env, target.request, { resume: true });
        resumeAccepted = resumed?.accepted === true || resumed?.ok === true;
        if (!resumeAccepted) resumeReason = String(resumed?.reason || resumed?.skipped || "resume_not_accepted").slice(0, 120);
      } catch (error) {
        resumeReason = String(error?.message || error).slice(0, 160);
      }
    }
    const done = { ...receipt,
      status: !valid || !checked ? "needs_investigation" : resumeAccepted
        ? "verified_fanout_resumed" : "verified_fanout_resume_held",
      finished_at: new Date().toISOString(), routed: Number(actual?.routed_count || 0),
      blocked: Number(actual?.blocked_count || 0), promoted: fields.Request_Status === "Promoted",
      owner_readback_verified: checked, resume_accepted: resumeAccepted, resume_reason: resumeReason };
    await env.STUDIO_MEDIA.put(receiptKey, JSON.stringify(done), {
      httpMetadata: { contentType: "application/json" },
    });
    if (!valid) console.error("NYC exact handoff verification failed", done);
    return { request: target.request, ...done };
  } catch (error) {
    const failed = { ...receipt, status: "failed_no_auto_retry",
      finished_at: new Date().toISOString(), error: String(error?.message || error).slice(0, 300) };
    await env.STUDIO_MEDIA.put(receiptKey, JSON.stringify(failed), {
      httpMetadata: { contentType: "application/json" },
    }).catch(() => {});
    console.error("NYC exact handoff failed closed", failed);
    return { request: target.request, ...failed };
  }
}
/*__STUDIO_WORKER_END:studioNyc20261121HandoffCron__*/

/**
 * Exact one-shot repair for Content #2239. Restore missing output IDENTITIES
 * using the normal I3/I4 fanout. The source images are still awaiting
 * editorial relevance verification, so restored outputs carry a hard
 * no-publish, no-auto, no-schedule hold from their initial seed.
 * No manual retry/approval/publisher endpoint is invoked.
 */
export async function studioRecoverFreeSkylineFerryFanoutCron(env, ctx = null) {
  const target = Object.freeze({
    request: "reczvqjo1xs2jYXn0",
    idea: "recBFUCFOx5hEnj0e",
    content: "recbxdvQZTDm61Ctq",
    expected: 2,
  });
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env) || !env.STUDIO_MEDIA)
    return { skipped: "authority_unavailable" };
  // v1 recorded a failed canonical GET before any PO write; its receipt must
  // remain immutable. v2 is a separately audited recovery attempt.
  const receiptKey = "studio/recovery/2593/free-skyline-ferry-hold-v2/" + target.request + ".json";
  if (await env.STUDIO_MEDIA.get(receiptKey))
    return { request: target.request, skipped: "one_shot_receipt_exists" };

  // A transient 503 on canonical Supabase GET must not permanently strand
  // an intact request. Read only; no output writes during bounded retry.
  const readExact = async (label, fetcher) => {
    let lastError;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const value = await fetcher();
        if (value == null) throw new Error("canonical record unavailable");
        return value;
      } catch (error) {
        lastError = error;
        if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 200 * attempt));
      }
    }
    throw new Error("recovery_preflight_" + label + ": " + String(lastError?.message || lastError));
  };
  let requestRecord, idea, parent, rows, originalOutputs;
  try {
    [requestRecord, idea, parent] = await Promise.all([
      readExact("request", () => airtableFetch(env, PRODUCTION_REQUEST_TABLE, target.request)),
      readExact("idea", () => airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, target.idea)),
      readExact("content", () => airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, target.content)),
    ]);
    rows = await readExact("destinations", () => outputRowsForProductionRequest(env, target.request));
    originalOutputs = await readExact("existing_outputs", () => listSupabaseContentPlatformOutputs(env, target.content, { limit: 60 }));
  } catch (error) {
    return { request: target.request, skipped: "readback_unavailable",
      error: String(error?.message || error).slice(0,160) };
  }
  const basicPreflight = exactNycHandoffPreflight({ target, request: requestRecord, idea, parent, rows });
  if (basicPreflight) return { request: target.request, skipped: basicPreflight };
  if (originalOutputs.length !== 0) return { request: target.request, skipped: "existing_outputs_reconcile_instead" };
  const plan = item4ParseJson(f(requestRecord, "Studio_Output_Plan_JSON"), null);
  const key = (platform, type) => String(platform || "") + "::" + String(type || "");
  const planned = new Set((plan?.items || []).map(x => key(x.platform, x.output_type)));
  const selected = new Set(rows.map(x => key(f(x, "Platform"), f(x, "Output_Type"))));
  if (plan?.schema_version !== "item4.output-plan.1" ||
      !Array.isArray(plan.items) || planned.size !== target.expected ||
      selected.size !== target.expected || [...planned].some(x => !selected.has(x)))
    return { request: target.request, skipped: "plan_destinations_mismatch" };
  if (String(f(requestRecord, "Production_Notes") || "").includes("origin=autonomous") !== true ||
      String(f(requestRecord, "Test_Run_ID") || "").trim())
    return { request: target.request, skipped: "non_autonomous_or_test" };

  const receipt = { schema:"studio.issue2593.free-skyline-held-fanout.2",
    ...target, at:new Date().toISOString(), status:"attempted",
    preflight:"zero_platform_outputs_and_exact_two_enabled_destinations",
    publication_authorized:false, publish_actions:0, schedule_actions:0 };
  const wrote = await env.STUDIO_MEDIA.put(receiptKey, JSON.stringify(receipt), {
    onlyIf: new Headers({ "If-None-Match": "*" }),
    httpMetadata: { contentType: "application/json" },
  });
  if (!wrote) return { request: target.request, skipped:"concurrent_receipt" };
  try {
    const result = await finalizeProductionRequestPromotion(env, target.request, idea, ctx, {
      recoveryHold: true, skipDirectiveSync: true,
    });
    const fanout = result?.outputFanout || {};
    const outputs = await listSupabaseContentPlatformOutputs(env, target.content, { limit:60 });
    const links = await outputRowsForProductionRequest(env, target.request);
    const expected = new Set(rows.map(x => key(f(x, "Platform"), f(x, "Output_Type"))));
    const actual = new Set(outputs.map(x => key(f(x, "Platform"), f(x, "Studio_Output_Type"))));
    const verified = !result?.supersededByRequestId &&
      result?.requestRecord?.fields?.Request_Status === "Promoted" &&
      Number(fanout.enabled_output_count) === target.expected &&
      Number(fanout.routed_count) === target.expected &&
      Number(fanout.blocked_count || 0) === 0 &&
      outputs.length === target.expected && links.length === target.expected &&
      links.every(x => Boolean(f(x, "Platform_Output_Exists"))) &&
      actual.size === expected.size && [...expected].every(x => actual.has(x)) &&
      outputs.every(x => f(x,"Do_Not_Publish") === true &&
        f(x,"Auto_Publish_Enabled") !== true &&
        !f(x,"Scheduled_Post_Date") && !f(x,"Studio_Scheduled_At"));
    let resumed = false, resumeReason = null;
    if (verified) {
      try {
        const response = await enqueueStudioProductionJob(env, target.request, { resume:true });
        resumed = response?.accepted === true || response?.ok === true;
        if (!resumed) resumeReason = String(response?.reason || response?.skipped || "not_accepted");
      } catch (error) { resumeReason = String(error?.message || error).slice(0,180); }
    }
    const finished = {...receipt, verified, outputs:outputs.length,
      routed:Number(fanout.routed_count || 0), resumed,
      resume_reason:resumeReason, finished_at:new Date().toISOString(),
      status:!verified ? "needs_investigation" : resumed
        ? "verified_held_outputs_resumed" : "verified_held_outputs_resume_pending" };
    await env.STUDIO_MEDIA.put(receiptKey, JSON.stringify(finished), {
      httpMetadata:{contentType:"application/json"},
    });
    return finished;
  } catch(error) {
    const failed = {...receipt, status:"failed_no_auto_retry",
      error:String(error?.message || error).slice(0,300),
      error_stage:String(error?.recoveryStage || "finalize_or_fanout").slice(0,80),
      finished_at:new Date().toISOString()};
    await env.STUDIO_MEDIA.put(receiptKey, JSON.stringify(failed), {
      httpMetadata:{contentType:"application/json"},
    }).catch(()=>{});
    console.error("issue2593 exact ferry output fanout needs investigation", failed);
    return failed;
  }
}
/*__STUDIO_WORKER_END:studioRecoverFreeSkylineFerryFanoutCron__*/

/**
 * Issue #2593 final recovery stage: after the Python Runner music-view fix
 * has deployed, resume only C2239's previously blocked Studio Produce job.
 * The two real Platform Outputs already exist and remain publication-held.
 * No manual status rewrite, render bypass, approval or posting occurs here.
 */
export async function studioResumeFreeSkylineHeldProduceCron(env) {
  const target = {
    request: "reczvqjo1xs2jYXn0",
    content: "recbxdvQZTDm61Ctq",
    expected: 2,
  };
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env) || !env.STUDIO_MEDIA)
    return { skipped: "authority_unavailable" };
  const receiptKey = "studio/recovery/2593/ferry-held-produce-resume-after-r2-music-v1/" + target.request + ".json";
  if (await env.STUDIO_MEDIA.get(receiptKey))
    return { skipped: "one_shot_receipt_exists" };

  let requestRecord, links, outputs;
  try {
    requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, target.request);
    const job = parseStudioProductionJob(requestRecord);
    if (String(f(requestRecord, "Request_Status")) !== "Promoted" ||
        studioFirstLinkedId(f(requestRecord, "Promoted_Content_Item")) !== target.content)
      return { skipped: "not_exact_promoted_owner" };
    if (!["blocked","escalated"].includes(String(job?.step || "")) ||
        !String(job?.error || "").includes("Supabase list query unsupported or unavailable for tblSITCujCsJTNcDe"))
      return { skipped: "not_exact_previous_music_catalog_block" };
    [links, outputs] = await Promise.all([
      outputRowsForProductionRequest(env, target.request),
      listSupabaseContentPlatformOutputs(env, target.content, { limit: 60 }),
    ]);
  } catch (error) {
    return { skipped: "readback_unavailable",
      error: String(error?.message || error).slice(0,160) };
  }
  if (links.length !== target.expected || outputs.length !== target.expected)
    return { skipped: "expected_two_output_links_missing" };
  const key = (platform, type) => String(platform || "").trim() + "::" + String(type || "").trim();
  const expected = new Set(["Instagram::Carousel", "Facebook::Multi-Image Post"]);
  const actual = new Set(outputs.map(po=>key(f(po, "Platform"), f(po, "Studio_Output_Type"))));
  // Supabase Phase-6 PROs are deliberately densified without the legacy
  // Platform_Output array. Their typed platform_output_id is authoritative.
  // The old array-only guard always skipped the valid 2/2 recovery, before
  // acquiring its one-shot receipt or attempting Runner resume.
  let linked;
  try {
    linked = await readCommittedPromotionFanout(env, target.request, target.content, target.expected);
  } catch (error) {
    return { skipped: "typed_link_readback_unavailable",
      error: String(error?.message || error).slice(0, 160) };
  }
  if (actual.size !== target.expected || [...expected].some(x=>!actual.has(x)) || linked?.ok !== true)
    return { skipped: "output_identity_or_link_mismatch", reason: linked?.reason || "invalid_destination_set" };
  const holds = outputs.every(po =>
    f(po, "Do_Not_Publish") === true &&
    f(po, "Auto_Publish_Enabled") !== true &&
    !f(po, "Scheduled_Post_Date") &&
    !f(po, "Studio_Scheduled_At") &&
    !f(po, "YouTube_Scheduled_Publish_At") &&
    !f(po, "Published_At") &&
    !f(po, "Platform_Post_URL"));
  if (!holds) return { skipped: "publishing_hold_not_verified" };

  const receipt = {
    schema:"studio.issue2593.ferry-held-produce-resume.1",
    request:target.request, content:target.content,
    output_ids:outputs.map(x=>x.id), status:"attempted",
    at:new Date().toISOString(),
    publication_authorized:false, publish_actions:0, schedule_actions:0,
  };
  const acquired = await env.STUDIO_MEDIA.put(receiptKey, JSON.stringify(receipt), {
    onlyIf:new Headers({"If-None-Match":"*"}),
    httpMetadata:{contentType:"application/json"},
  });
  if (!acquired) return { skipped:"concurrent_receipt" };
  try {
    const queued = await enqueueStudioProductionJob(env, target.request, { resume:true });
    const finished = {...receipt,
      status:queued?.accepted===true ? "resumed" : "resume_not_accepted",
      accepted:queued?.accepted===true,
      reason:String(queued?.reason || "").slice(0,150),
      finished_at:new Date().toISOString(),
    };
    await env.STUDIO_MEDIA.put(receiptKey, JSON.stringify(finished),{
      httpMetadata:{contentType:"application/json"},
    });
    return finished;
  } catch(error) {
    const failed = {...receipt, status:"failed_no_auto_retry",
      error:String(error?.message || error).slice(0,220),
      finished_at:new Date().toISOString()};
    await env.STUDIO_MEDIA.put(receiptKey, JSON.stringify(failed),{
      httpMetadata:{contentType:"application/json"},
    }).catch(()=>{});
    return failed;
  }
}
/*__STUDIO_WORKER_END:studioResumeFreeSkylineHeldProduceCron__*/


/**
 * Missing-fanout repair for ALL profiles. The legacy escalation watchdog
 * skips when PO count is zero, guaranteeing a UI dead end. This repair verifies
 * the original Idea/PR/Content/plan ownership and reuses standard I3/I4
 * creation. Recover only output identities; retain non-publishable lifecycle
 * states, no scheduling, and pending human review. Only the exact opt-in
 * #3017 pilot omits the discretionary hold; the legacy default is unchanged.
 */
// Exact bounded #3094 continuation. Never seed new outputs directly:
// the existing original I3/I4 production finalizer verifies PRO/PO identity.
async function studioRecoverMiamiPartialFanout20261213(env,ctx) {
  const target=MIAMI_FANOUT_TARGET_20261213;
  if(await env.STUDIO_MEDIA.get(target.key))
    return {skipped:"original_recovery_receipt_already_exists"};
  const one=rows=>Array.isArray(rows)&&rows.length===1?rows[0]:null;
  const canonical=async()=>{
    const r=one(await selectedVoRest(env,
      "production_requests?airtable_record_id=eq."+target.request
      +"&select=id,airtable_record_id,request_status,production_job,production_notes,"
      +"master_asset_status,output_plan_status,variant_status,variant_manifest,"
      +"output_plan,promoted_content_item_id,idea_candidate_id&limit=2"));
    if(!r || !r.id || !r.idea_candidate_id || !r.promoted_content_item_id)
      return null;
    const [ideas,parents,pros,outputs]=await Promise.all([
      selectedVoRest(env,"idea_candidates?id=eq."+encodeURIComponent(r.idea_candidate_id)
        +"&select=id,airtable_record_id,status,content_profile_id,production_mode,production_source,payload&limit=2"),
      selectedVoRest(env,"content_items?id=eq."+encodeURIComponent(r.promoted_content_item_id)
        +"&select=id,airtable_record_id,production_request_id,content_profile_id,content_status,extras&limit=2"),
      selectedVoRest(env,"production_request_outputs?production_request_id=eq."+encodeURIComponent(r.id)
        +"&select=id,airtable_record_id,production_request_id,platform,output_type,enabled,content_item_id,platform_output_id,scheduled_at&limit=8"),
      selectedVoRest(env,"platform_outputs?content_item_id=eq."+encodeURIComponent(r.promoted_content_item_id)
        +"&select=id,airtable_record_id,output_number,content_item_id,content_profile_id,"
        +"platform,studio_output_type,output_status,render_status,review_status,publish_status,"
        +"do_not_publish,auto_publish_enabled,remotion_job_id,final_file_url,studio_preview_url,"
        +"scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,"
        +"platform_post_url,platform_publish_response,error_messages&limit=8"),
    ]);
    if(!Array.isArray(pros)||pros.length>6||!Array.isArray(outputs)||outputs.length>6)
      return null;
    return {request:r,idea:one(ideas),parent:one(parents),plans:pros,outputs};
  };
  const report=await recoverMiamiPartialFanout20261213({
    read:canonical,
    claim:async receipt=>Boolean(await env.STUDIO_MEDIA.put(target.key,
      JSON.stringify({...receipt,state:"claimed_original_i3_i4",publish_actions:0,schedule_actions:0}),
      {onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json"}})),
    finalize:async()=>{
      const idea=await airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,target.idea);
      if(idea?.id!==target.idea)throw Error("original idea unavailable or changed");
      // Exact original promotion path: missing-only fanout, no new parent,
      // immutable source/holds, full canonical readback before Promoted.
      return finalizeProductionRequestPromotion(env,target.request,idea,ctx,{
        recoveryHold:true,recoveryReviewOnly:false,
        skipDirectiveSync:true,promotionReadbackRecovery:true,
        resumeExistingProducerOnly:true,
      });
    },
    writeReceipt:receipt=>env.STUDIO_MEDIA.put(target.key,JSON.stringify(receipt),
      {httpMetadata:{contentType:"application/json"}}),
  });
  return report;
}
// Private closure called by the existing exported recovery Cron; not a worker.js extract.

// Recover only stalled, explicitly accepted Script a Short requests. The
// ordinary finalizer is the only creator; the existing producer retains its
// job identity. A bounded durable receipt prevents unbounded replay.
async function studioRecoverStalledStoryboardFanout(env,ctx) {
  const candidates=await selectedVoRest(env,
    "production_requests?request_status=eq.Submitted"
    +"&production_job->>step=eq.stamp"
    +"&production_notes=like."+encodeURIComponent("*story-first-auto-approved=1*")
    +"&select=id,airtable_record_id,idea_candidate_id,request_status,production_notes,publish_status,production_job&limit=20");
  if(!Array.isArray(candidates))throw new Error("storyboard_stalled_scan_unavailable");
  for(const candidate of candidates){
    const job=candidate.production_job;
    if(!storyFirstReviewFanout(candidate.production_notes,candidate.request_status)||
      /\[factory-revision/i.test(candidate.production_notes)||
      job?.schema_version!=="studio.production-job.1"||job?.step!=="stamp"||
      job?.detail!=="Waiting for complete committed platform destination handoff"||
      job?.error||!job?.job_id||!candidate.idea_candidate_id||
      !Number.isFinite(Date.parse(job.updated_at||""))||Date.now()-Date.parse(job.updated_at)<5*60*1000)
      continue;
    const ideas=await selectedVoRest(env,"idea_candidates?id=eq."+encodeURIComponent(candidate.idea_candidate_id)
      +"&select=id,airtable_record_id,status,production_mode,production_source,payload&limit=2");
    const idea=ideas?.length===1?ideas[0]:null;
    if(!idea||idea.status!=="Promoted"||idea.production_mode!=="automatic"||
      idea.production_source!=="script_a_short"||idea.payload?.Studio_Hold_At||
      !/^rec[A-Za-z0-9]{14}$/.test(String(idea.payload?.Promoted_Content_Record_ID||""))||
      JSON.stringify(idea.payload?.["Production Requests"])!==JSON.stringify([candidate.airtable_record_id]))continue;
    const ideaId=idea.airtable_record_id,requestId=candidate.airtable_record_id;
    return withOutputApprovalLock(env.STUDIO_MEDIA,ideaId,async()=>{
      const queue=await readyProductionRead(env.STUDIO_MEDIA,ideaId);
      if(queue&&(queue.idea_id!==ideaId||(queue.production_request_id&&queue.production_request_id!==requestId)||
        (queue.owner&&Number(queue.lease_expires_ms||0)>Date.now())||queue.status==="blocked"))
        return {skipped:"storyboard_queue_owner_or_hold_active"};
      const request=await airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestId);
      const freshIdea=await airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,ideaId);
      const freshJob=parseStudioProductionJob(request);
      if(String(f(request,"Request_Status"))!=="Submitted"||f(request,"Test_Run_ID")||productionRequestRevisionOpen(request)||
        !storyFirstReviewFanout(f(request,"Production_Notes"),"Submitted")||
        freshJob?.job_id!==job.job_id||freshJob?.step!=="stamp"||freshJob?.error||
        freshJob?.detail!==job.detail||f(freshIdea,"Candidate_Status")!=="Promoted"||
        f(freshIdea,"Studio_Hold_At")||linkedContentItemRecordId(freshIdea)!==idea.payload.Promoted_Content_Record_ID)
        return {skipped:"storyboard_original_checkpoint_changed"};
      const key="studio/recovery/storyboard-fanout-v1/"+requestId+".json";
      const previous=await env.STUDIO_MEDIA.get(key);
      const receipt=previous?JSON.parse(await previous.text()):null;
      if(receipt&&(receipt.job!==job.job_id||receipt.status==="verified"||Number(receipt.attempt||0)>=3||
        Date.now()-Date.parse(receipt.at)<5*60*1000))return {skipped:"storyboard_recovery_receipt_or_backoff"};
      const start={request:requestId,job:job.job_id,attempt:Number(receipt?.attempt||0)+1,status:"attempted",at:new Date().toISOString(),publish_actions:0};
      const claimed=await env.STUDIO_MEDIA.put(key,JSON.stringify(start),{
        onlyIf:previous?{etagMatches:previous.etag}:new Headers({"If-None-Match":"*"}),
        httpMetadata:{contentType:"application/json"},
      });
      if(!claimed)return {skipped:"storyboard_recovery_claim_changed"};
      try{
        const result=await finalizeProductionRequestPromotion(env,requestId,freshIdea,ctx,{
          recoveryHold:true,recoveryReviewOnly:true,skipDirectiveSync:true,
          promotionReadbackRecovery:true,resumeExistingProducerOnly:true,
        });
        const expected=Number(result?.outputFanout?.enabled_output_count||0);
        const linked=await readCommittedPromotionFanout(env,requestId,idea.payload.Promoted_Content_Record_ID,expected);
        if(result?.supersededByRequestId||String(f(result?.requestRecord,"Request_Status"))!=="Promoted"||!linked?.ok)
          throw Error("storyboard_complete_fanout_unverified");
        const done={...start,status:"verified",expected,linked:linked.linked,at:new Date().toISOString()};
        await env.STUDIO_MEDIA.put(key,JSON.stringify(done),{httpMetadata:{contentType:"application/json"}});
        return done;
      }catch(error){
        const failed={...start,status:start.attempt>=3?"escalated":"retry_after_readback",error:String(error?.message||error).slice(0,160),at:new Date().toISOString()};
        await env.STUDIO_MEDIA.put(key,JSON.stringify(failed),{httpMetadata:{contentType:"application/json"}});
        console.warn("storyboard_fanout_recovery",JSON.stringify(failed));
        return failed;
      }
    });
  }
  return {skipped:"no_stalled_storyboard"};
}

export async function studioRecoverEmptyPlatformOutputCron(env, ctx = null) {
  env=withSupabaseEgressLane(env,'quality_empty_output');
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env) || !env.STUDIO_MEDIA)
    return { skipped:"authority_unavailable" };
  // Once per 5-minute guarded window. A durable R2 first-claim protects
  // uncertain downstream effects, so the original fanout never auto-replays.
  if(new Date().getUTCMinutes()%5===3){
    try {
      const receipt=await studioRecoverMiamiPartialFanout20261213(env,ctx);
      if(receipt?.status!=="skipped")
        console.info("QUALITY_MIAMI_PARTIAL_FANOUT_3094",JSON.stringify(receipt));
    } catch (error) {
      console.warn("QUALITY_MIAMI_PARTIAL_FANOUT_3094 deferred",String(error?.message||error).slice(0,160));
    }
  }
  if(new Date().getUTCMinutes()%5===2){
    try {
      const storyboard=await studioRecoverStalledStoryboardFanout(env,ctx);
      if(!storyboard?.skipped)console.info("STORYBOARD_FANOUT_3094",JSON.stringify(storyboard));
    }catch(error){console.warn("STORYBOARD_FANOUT_3094 deferred",String(error?.message||error).slice(0,160));}
  }
  let candidates;
  try {
    candidates = await listSupabaseEscalatedRecoveryCandidateHints(env);
  } catch(error) {
    return {skipped:"candidate_query_unavailable",error:String(error?.message||error).slice(0,120)};
  }
  // #3334: the exact existing Geneva job previously committed only two of
  // six destinations. Continue only after the protected runner has recovered
  // the original paid narration, never by removing its unresolved TTS claim.
  // Each bounded batch has a durable claim and independent canonical readback.
  const genevaId = "recR6L9zaB206JLnO";
  const geneva = (candidates || []).find(row => row.id === genevaId
    && parseStudioProductionJob(row)?.step === "escalated"
    && parseStudioProductionJob(row)?.error === "voiceover_claim_or_attempt_reconciliation_required");
  if (geneva) {
    const ideaId = "rec9892fa65d1ab7e", contentId = "reczgaSUWtJzvZEh0";
    const expectedPros = new Set(["rectxaJoaYsrKqt80","receRGo30xMlow0g3","recVBBu5IhN1YOBku",
      "recdGehDr3y3DvjzV","recjEWThsFoMrrA4B","rec51x9bA0pPuLw8X"]);
    const exactOriginals = new Set(["recYgzz0wObbdOJA5","recEbpSC0nU8zmxGx"]);
    const outputIds = row => arrayOrEmpty(f(row,"Platform_Output"));
    const readScope = async () => {
      const [request,idea,parent,rows,outputs] = await Promise.all([
        airtableFetch(env,PRODUCTION_REQUEST_TABLE,genevaId),
        airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,ideaId),
        airtableFetch(env,env.AIRTABLE_CONTENT_TABLE_ID,contentId),
        outputRowsForProductionRequest(env,genevaId),
        listSupabaseContentPlatformOutputs(env,contentId,{limit:12}),
      ]);
      const job = parseStudioProductionJob(request);
      let receipt;
      try { receipt=JSON.parse(String(f(parent,"Voiceover_Normalization_Details")||"").split("\n[runner-narration-v1] ")[1]||"null"); }
      catch { receipt=null; }
      const enabled=rows.filter(row=>Boolean(f(row,"Enabled")));
      const links=enabled.flatMap(outputIds);
      const actualIds=new Set(outputs.map(row=>row.id));
      const valid=String(f(request,"Request_Status"))==="Submitted" &&
        request.id===genevaId && idea.id===ideaId && parent.id===contentId &&
        job?.job_id==="spj-e6b6fb230dec" && job?.step==="escalated" &&
        job?.error==="voiceover_claim_or_attempt_reconciliation_required" &&
        !productionRequestRevisionOpen(request) && !f(request,"Test_Run_ID") &&
        String(f(request,"Studio_Master_Asset_Status"))==="Ready" &&
        String(f(request,"Studio_Output_Plan_Status"))==="Ready" &&
        String(f(request,"Studio_Variant_Status"))==="Ready" &&
        studioFirstLinkedId(f(request,"Idea_Candidate"))===ideaId &&
        studioFirstLinkedId(f(request,"Promoted_Content_Item"))===contentId &&
        studioFirstLinkedId(f(parent,"Content_Profile"))==="recT2rbKX3MF7cVFU" &&
        arrayOrEmpty(f(parent,"Production_Request")).length===1 &&
        arrayOrEmpty(f(parent,"Production_Request"))[0]===genevaId &&
        String(f(idea,"Candidate_Status"))==="Promoted" &&
        String(f(idea,"Promoted_Content_Record_ID"))===contentId && !f(idea,"Studio_Hold_At") &&
        receipt?.version===1 && receipt?.content_id===contentId &&
        receipt?.profile_id==="3d0d5221-9e53-4513-972c-67b70963a97d" &&
        receipt?.voice_id==="xVQH621DS3eyBYrseRt5" &&
        receipt?.attempt==="tts-lease:1796573165531:2ebd9d9d5efc:5609749b8ec8579e" &&
        receipt?.url===String(f(parent,"Voiceover_URL")||"") &&
        receipt?.file_id===String(f(parent,"Voiceover_Google_Drive_File_ID")||"") &&
        /^[a-f0-9]{64}$/.test(receipt?.audio_sha256||"") &&
        receipt?.provider_receipts?.length===6 &&
        enabled.length===6 && enabled.every(row=>expectedPros.has(row.id)
          && !f(row,"Scheduled_At") && outputIds(row).length<=1) &&
        links.length===outputs.length && links.length>=2 && new Set(links).size===links.length &&
        links.every(id=>actualIds.has(id)) && [...exactOriginals].every(id=>actualIds.has(id)) &&
        outputs.every(row=>String(f(row,"Review_Status"))==="Pending Review" &&
          !f(row,"Auto_Publish_Enabled") && !f(row,"Scheduled_Post_Date") &&
          !f(row,"Studio_Scheduled_At") && !f(row,"YouTube_Scheduled_Publish_At") &&
          !f(row,"Published_At") && !f(row,"Platform_Post_URL") &&
          !f(row,"Remotion_Job_ID") && !f(row,"Review_Decision_At") &&
          !f(row,"Publish_Started_At") && !f(row,"Last_Publish_Attempt_At") &&
          Number(f(row,"Publish_Attempt_Count")||0)===0 &&
          enabled.some(pro=>outputIds(pro)[0]===row.id &&
            arrayOrEmpty(f(row,"Production_Request_Output")).includes(pro.id) &&
            String(f(pro,"Platform"))===String(f(row,"Platform")) &&
            String(f(pro,"Output_Type"))===String(f(row,"Studio_Output_Type"))));
      return {valid,request,idea,parent,enabled,links,outputs};
    };
    try {
      const before=await readScope();
      if (before.valid) {
        const count=before.links.length;
        // Require the previous successful receipt before advancing any partial
        // batch. Unknown/failed writes never get a blind replay.
        const prefix="studio/recovery/geneva-3334-paid-narration/";
        if(count>2) {
          const previous=await env.STUDIO_MEDIA.get(prefix+(count-2)+".json");
          let proof;
          try {proof=previous&&JSON.parse(await previous.text());}catch{}
          if(proof?.status!=="verified"||proof?.after!==count)
            return {request:genevaId,skipped:"geneva_previous_batch_not_verified"};
        }
        const key=prefix+count+".json";
        const claim={request:genevaId,content:contentId,before:count,status:"attempted",started_at:new Date().toISOString()};
        const claimed=await env.STUDIO_MEDIA.put(key,JSON.stringify(claim),{
          onlyIf:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"},
        });
        if(!claimed)return {request:genevaId,skipped:"geneva_batch_already_attempted"};
        try {
          if(count<6) {
            const routed=await fanoutProductionRequestOutputsToContentItems(env,before.request,contentId,
              {onlyMissing:true,limit:2,recoveryHold:true,recoveryReviewOnly:true});
            const after=await readScope();
            if(!after.valid||after.links.length!==count+2||Number(routed?.routed_count)!==2||
              Number(routed?.blocked_count||0)!==0||!before.links.every(id=>after.links.includes(id)))
              throw new Error("geneva_partial_readback_incomplete");
            const done={...claim,status:"verified",after:after.links.length,finished_at:new Date().toISOString()};
            await env.STUDIO_MEDIA.put(key,JSON.stringify(done),{httpMetadata:{contentType:"application/json"}});
            return done;
          }
          // The normal finalizer independently verifies all typed FKs before
          // Promoted. Existing narration and source assets remain unchanged.
          const committed=await readCommittedPromotionFanout(env,genevaId,contentId,6);
          if(!committed?.ok)throw new Error("geneva_committed_fanout_incomplete");
          const result=await finalizeProductionRequestPromotion(env,genevaId,before.idea,ctx,
            {recoveryHold:true,recoveryReviewOnly:true,skipDirectiveSync:true});
          if(result?.supersededByRequestId||String(f(result?.requestRecord,"Request_Status"))!=="Promoted")
            throw new Error("geneva_normal_promotion_unconfirmed");
          const resumed=await enqueueStudioProductionJob(env,genevaId,{resume:true});
          const done={...claim,status:resumed?.accepted===true||resumed?.ok===true?"verified_fanout_resume_accepted":"verified_fanout_resume_pending",
            after:6,finished_at:new Date().toISOString(),resume_accepted:resumed?.accepted===true||resumed?.ok===true};
          await env.STUDIO_MEDIA.put(key,JSON.stringify(done),{httpMetadata:{contentType:"application/json"}});
          return done;
        }catch(error) {
          const failed={...claim,status:"failed_no_auto_retry",error:String(error?.message||error).slice(0,200),finished_at:new Date().toISOString()};
          await env.STUDIO_MEDIA.put(key,JSON.stringify(failed),{httpMetadata:{contentType:"application/json"}}).catch(()=>{});
          return failed;
        }
      }
    }catch(error) {console.warn("Geneva exact partial recovery preflight unavailable",String(error?.message||error).slice(0,150));}
  }
  const eligible = (candidates || []).filter(row => {
    const job = parseStudioProductionJob(row);
    return String(job?.step || "") === "escalated"
      && String(job?.error || "") === "No Platform Outputs found for this Production Request"
      && String(f(row,"Request_Status") || "") === "Submitted"
      && String(f(row,"Production_Notes") || "").includes("origin=autonomous")
      && !String(f(row,"Test_Run_ID") || "").trim();
  }).reverse();
  // Stage #3017 without activating it. Only a separately authorized exact
  // request ID can use the review-only pilot; absent/malformed/unmatched
  // configuration preserves the original held recovery for every request.
  const reviewOnlyRequestId = String(env.STUDIO_3017_ZERO_OUTPUT_REVIEW_ONLY_REQUEST_ID || "").trim();
  for (const sampled of eligible) {
    const recoveryReviewOnly = /^rec[A-Za-z0-9]{14}$/.test(reviewOnlyRequestId)
      && reviewOnlyRequestId === sampled.id;
    const receiptKey = "studio/recovery/empty-output-fanout-v1/" + sampled.id + ".json";
    if (await env.STUDIO_MEDIA.get(receiptKey)) continue;
    let requestRecord,idea,parent,rows,outputs,ideaId,contentId;
    try {
      requestRecord=await airtableFetch(env,PRODUCTION_REQUEST_TABLE,sampled.id);
      ideaId=studioFirstLinkedId(f(requestRecord,"Idea_Candidate"));
      contentId=studioFirstLinkedId(f(requestRecord,"Promoted_Content_Item"))
        || studioFirstLinkedId(f(requestRecord,"Content Items"));
      if (!ideaId || !contentId) continue;
      [idea,parent,rows,outputs]=await Promise.all([
        airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,ideaId),
        airtableFetch(env,env.AIRTABLE_CONTENT_TABLE_ID,contentId),
        outputRowsForProductionRequest(env,sampled.id),
        listSupabaseContentPlatformOutputs(env,contentId,{limit:60}),
      ]);
    } catch(error) {
      console.warn("Empty-output preflight unavailable",sampled.id,String(error?.message||error).slice(0,150));
      continue;
    }
    const job=parseStudioProductionJob(requestRecord);
    const plan=item4ParseJson(f(requestRecord,"Studio_Output_Plan_JSON"),null);
    const key=(p,t)=>String(p||"").trim()+"::"+String(t||"").trim();
    const planned=new Set((Array.isArray(plan?.items)?plan.items:[]).map(item=>key(item.platform,item.output_type)));
    const selected=new Set(rows.map(row=>key(f(row,"Platform"),f(row,"Output_Type"))));
    const owners=arrayOrEmpty(f(parent,"Production_Request"));
    const assets=item4ParseJson(f(requestRecord,"Studio_Master_Assets_JSON"),[]);
    const valid=String(f(requestRecord,"Request_Status")||"")==="Submitted"
      && String(job?.step||"")==="escalated"
      && String(job?.error||"")==="No Platform Outputs found for this Production Request"
      && String(f(requestRecord,"Production_Notes")||"").includes("origin=autonomous")
      && !productionRequestRevisionOpen(requestRecord)
      && !String(f(requestRecord,"Test_Run_ID")||"").trim()
      && (!recoveryReviewOnly || studioFinishedOriginKind(requestRecord)!=="finished-video")
      && String(f(requestRecord,"Studio_Master_Asset_Status")||"")==="Ready"
      && String(f(requestRecord,"Studio_Output_Plan_Status")||"")==="Ready"
      && String(f(requestRecord,"Studio_Variant_Status")||"")==="Ready"
      && Array.isArray(assets) && assets.length>0
      && String(f(idea,"Candidate_Status")||"")==="Promoted"
      && String(f(idea,"Promoted_Content_Record_ID")||"")===contentId
      && owners.length===1 && owners[0]===sampled.id
      && String(f(parent,"Content_Status")||"")!=="Archived"
      && Array.isArray(outputs) && outputs.length===0
      && Array.isArray(rows) && rows.length>0 && rows.length<=12
      && rows.every(row=>f(row,"Enabled")===true
        && !Boolean(f(row,"Platform_Output_Exists"))
        && arrayOrEmpty(f(row,"Platform_Output")).length===0)
      && plan?.schema_version==="item4.output-plan.1"
      && Array.isArray(plan.items) && plan.items.length===rows.length
      && planned.size===rows.length && selected.size===rows.length
      && [...planned].every(item=>selected.has(item));
    if(!valid)continue;
    const start={schema:"studio.empty-output-fanout.1",request:sampled.id,idea:ideaId,
      content:contentId,expected:rows.length,status:"attempted",
      started_at:new Date().toISOString(),publish_actions:0,schedule_actions:0,
      publication_authorized:false,...(recoveryReviewOnly?{recovery_mode:"review_only_exact_pilot"}:{})};
    const claimed=await env.STUDIO_MEDIA.put(receiptKey,JSON.stringify(start),{
      onlyIf:new Headers({"If-None-Match":"*"}),
      httpMetadata:{contentType:"application/json"},
    });
    if(!claimed)return {request:sampled.id,skipped:"concurrent_claim"};
    try{
      const result=await finalizeProductionRequestPromotion(env,sampled.id,idea,ctx,{
        recoveryHold:true,skipDirectiveSync:true,recoveryReviewOnly,
      });
      const [real,links]=await Promise.all([
        listSupabaseContentPlatformOutputs(env,contentId,{limit:60}),
        outputRowsForProductionRequest(env,sampled.id),
      ]);
      const actual=new Set(real.map(row=>key(f(row,"Platform"),f(row,"Studio_Output_Type"))));
      const verified=!result?.supersededByRequestId
        && String(f(result?.requestRecord,"Request_Status")||"")==="Promoted"
        && real.length===rows.length && links.length===rows.length
        && Number(result?.outputFanout?.routed_count)===rows.length
        && Number(result?.outputFanout?.blocked_count||0)===0
        && links.every(row=>Boolean(f(row,"Platform_Output_Exists")))
        && actual.size===planned.size && [...planned].every(item=>actual.has(item))
        && real.every(row=>(recoveryReviewOnly ? (f(row,"Do_Not_Publish")===false
          && f(row,"Output_Status")==="In Production"
          && f(row,"Review_Status")==="Pending Review"
          && f(row,"Publish_Status")==="Not Ready"
          && f(row,"Auto_Publish_Enabled")===false
          && !f(row,"Review_Decision_At") && !f(row,"Published_At")
          && !f(row,"Platform_Post_URL") && !f(row,"YouTube_Video_ID")
          && ["Platform_Post_ID","Platform_Media_ID","IG_Story_Container_ID",
            "IG_Story_Post_ID","Instagram_Reel_Container_ID","IG_Carousel_Parent_Container_ID",
            "IG_Carousel_Published_Media_ID","FB_Slideshow_Meta_Video_ID","TikTok_Draft_Publish_ID",
            "Publish_Started_At","Publish_Locked_By","Publish_Locked_At","Studio_Publish_Dispatch_At",
            "Last_Publish_Attempt_At"].every(field=>!f(row,field))
          && Number(f(row,"Publish_Attempt_Count")||0)===0
          && Number(f(row,"Studio_Publish_Dispatch_Count")||0)===0)
          : ((f(row,"Do_Not_Publish")===true || (f(row,"Output_Status")==="In Production"
            && f(row,"Review_Status")==="Pending Review" && f(row,"Publish_Status")==="Not Ready"
            && !f(row,"Published_At") && !f(row,"Platform_Post_URL")))
            && f(row,"Auto_Publish_Enabled")!==true))
          && !f(row,"Scheduled_Post_Date") && !f(row,"Studio_Scheduled_At")
          && !f(row,"YouTube_Scheduled_Publish_At"));
      const needsMedia=real.some(row=>String(f(row,"Render_Status")||"")==="Blocked");
      let resumed=false,resumeReason=null;
      if(verified&&!needsMedia){
        try {
          const response=await enqueueStudioProductionJob(env,sampled.id,{resume:true});
          resumed=response?.accepted===true||response?.ok===true;
          if(!resumed)resumeReason=String(response?.reason||response?.skipped||"not_accepted").slice(0,160);
        } catch(error){resumeReason=String(error?.message||error).slice(0,160);}
      }
      const done={...start,finished_at:new Date().toISOString(),
        routed:Number(result?.outputFanout?.routed_count||0),outputs:real.length,
        verified,needs_media:needsMedia,resumed,resume_reason:resumeReason,
        status:!verified?"needs_investigation":recoveryReviewOnly
          ? (needsMedia?"review_only_media_selection_required":resumed?"verified_review_only_outputs_resumed":"verified_review_only_outputs_resume_pending")
          : (needsMedia?"held_media_selection_required":resumed?"verified_held_outputs_resumed":"verified_held_outputs_resume_pending")};
      await env.STUDIO_MEDIA.put(receiptKey,JSON.stringify(done),{
        httpMetadata:{contentType:"application/json"},
      });
      console.info("empty output recovery",done);
      return {request:sampled.id,...done};
    } catch(error){
      const failed={...start,status:"failed_no_auto_retry",finished_at:new Date().toISOString(),
        error:String(error?.message||error).slice(0,240)};
      await env.STUDIO_MEDIA.put(receiptKey,JSON.stringify(failed),{
        httpMetadata:{contentType:"application/json"},
      }).catch(()=>{});
      console.error("empty output recovery failed",failed);
      return failed;
    }
  }
  return {skipped:"no_eligible_unattempted",scanned:(candidates||[]).length};
}
/*__STUDIO_WORKER_END:studioRecoverEmptyPlatformOutputCron__*/

// #4604: the finished producer needs the canonical parent before cover/fanout.
// Binding the already-created owner is NOT promotion or publishing authority.
export async function bindFinishedVideoPromotionOwner(env, requestId, ideaRecordId, parentRecordId) {
  const one = rows => Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
  const eq = value => encodeURIComponent(String(value));
  const requestQuery = "production_requests?airtable_record_id=eq."+eq(requestId)
    +"&select=id,airtable_record_id,idea_candidate_id,request_status,production_notes,publish_status,promoted_content_item_id,updated_at&limit=2";
  const request = one(await selectedVoRest(env,requestQuery));
  if (!request?.id || request.request_status !== "Submitted" || !request.idea_candidate_id ||
      request.publish_status?.Active === false || request.publish_status?.Test_Run_ID ||
      !isAzFinishedVideoOrigin(request.production_notes) ||
      !["immediate","mae","approval"].includes(finishedPublishMode(request.production_notes)))
    throw new HttpError(409,"Finished-video owner binding requires an active exact Submitted upload");
  const [ideas,parents] = await Promise.all([
    selectedVoRest(env,"idea_candidates?id=eq."+eq(request.idea_candidate_id)
      +"&select=id,airtable_record_id,status,content_profile_id,payload&limit=2"),
    selectedVoRest(env,"content_items?airtable_record_id=eq."+eq(parentRecordId)
      +"&select=id,airtable_record_id,production_request_id,content_profile_id,content_status,extras,updated_at&limit=2"),
  ]);
  const idea=one(ideas), parent=one(parents);
  const parentLinks=parent?.extras?.Production_Request;
  const hasParentLinks=parentLinks != null && (!Array.isArray(parentLinks) || parentLinks.length>0);
  if (!idea || !parent || idea.airtable_record_id!==ideaRecordId ||
      idea.status!=="Promoted" || idea.payload?.Studio_Hold_At ||
      idea.payload?.Promoted_Content_Record_ID!==parentRecordId ||
      JSON.stringify(idea.payload?.["Production Requests"])!==JSON.stringify([requestId]) ||
      parent.airtable_record_id!==parentRecordId || (parent.production_request_id && parent.production_request_id!==request.id) ||
      !parent.content_profile_id || parent.content_profile_id!==idea.content_profile_id ||
      parent.content_status==="Archived" || parent.extras?.Do_Not_Produce===true ||
      (hasParentLinks && JSON.stringify(parentLinks)!==JSON.stringify([requestId])))
    throw new HttpError(409,"Finished-video reciprocal parent identity could not be verified");
  // Promotion may create the content before its backlink is stamped. Establish
  // that missing backlink only for this Idea's unique request and source parent.
  // Compare the complete old content projection so concurrent changes fail closed.
  if (!parent.production_request_id || !hasParentLinks) {
    if (!parent.updated_at || !parent.extras || Array.isArray(parent.extras) ||
        JSON.stringify(parent.extras.Source_Candidate)!==JSON.stringify([ideaRecordId]))
      throw new HttpError(409,"Finished-video source parent identity could not be verified");
    const owners=await selectedVoRest(env,"production_requests?idea_candidate_id=eq."+eq(idea.id)+"&select=id&limit=2");
    if (!Array.isArray(owners) || owners.length!==1 || owners[0].id!==request.id)
      throw new HttpError(409,"Finished-video idea has competing request owners");
    const updated=one(await selectedVoRest(env,"content_items?id=eq."+eq(parent.id)
      +"&updated_at=eq."+eq(parent.updated_at)
      +(parent.production_request_id?"&production_request_id=eq."+eq(request.id):"&production_request_id=is.null")
      +"&extras=eq."+eq(JSON.stringify(parent.extras))
      +"&select=id,airtable_record_id,production_request_id,content_profile_id,content_status,extras,updated_at",{
      method:"PATCH",headers:{Prefer:"return=representation"},body:{production_request_id:request.id,
        extras:{...parent.extras,Production_Request:[requestId]},updated_at:new Date().toISOString()},
    }));
    if (updated?.id!==parent.id || updated.production_request_id!==request.id ||
        JSON.stringify(updated.extras?.Production_Request)!==JSON.stringify([requestId]))
      throw new HttpError(409,"Finished-video content owner changed; retry canonical readback");
    const fresh=one(await selectedVoRest(env,requestQuery));
    if (fresh?.id!==request.id || fresh.request_status!=="Submitted" || fresh.updated_at!==request.updated_at ||
        JSON.stringify(fresh.publish_status)!==JSON.stringify(request.publish_status))
      throw new HttpError(409,"Finished-video request changed during content binding");
  }
  const bag=request.publish_status;
  if (!bag || typeof bag!=="object" || Array.isArray(bag) || !request.updated_at ||
      (request.promoted_content_item_id && request.promoted_content_item_id!==parent.id) ||
      (bag.promoted_content_airtable_id && bag.promoted_content_airtable_id!==parentRecordId) ||
      (bag.Promoted_Content_Item?.length &&
        JSON.stringify(bag.Promoted_Content_Item)!==JSON.stringify([parentRecordId])))
    throw new HttpError(409,"Finished-video parent binding conflicts with existing authority");
  if(request.promoted_content_item_id===parent.id && bag.promoted_content_airtable_id===parentRecordId &&
      JSON.stringify(bag.Promoted_Content_Item)===JSON.stringify([parentRecordId])) return;
  const patch=await selectedVoRest(env,"production_requests?id=eq."+eq(request.id)
    +"&request_status=eq.Submitted&updated_at=eq."+eq(request.updated_at)
    +(request.promoted_content_item_id?"&promoted_content_item_id=eq."+eq(request.promoted_content_item_id):"&promoted_content_item_id=is.null")
    +"&publish_status=eq."+eq(JSON.stringify(bag))
    +"&select=id,request_status,promoted_content_item_id,publish_status",{
    method:"PATCH",headers:{Prefer:"return=representation"},body:{
      promoted_content_item_id:parent.id,publish_status:{...bag,promoted_content_airtable_id:parentRecordId,Promoted_Content_Item:[parentRecordId]},
      updated_at:new Date().toISOString(),
    },
  });
  const receipt=one(patch);
  if(receipt?.id!==request.id || receipt.request_status!=="Submitted" ||
      receipt.promoted_content_item_id!==parent.id || receipt.publish_status?.promoted_content_airtable_id!==parentRecordId ||
      JSON.stringify(receipt.publish_status?.Promoted_Content_Item)!==JSON.stringify([parentRecordId]))
    throw new HttpError(409,"Finished-video owner binding changed; retry canonical readback");
  const readback=one(await selectedVoRest(env,requestQuery));
  if(readback?.id!==request.id || readback.request_status!=="Submitted" ||
      readback.promoted_content_item_id!==parent.id || readback.publish_status?.promoted_content_airtable_id!==parentRecordId ||
      JSON.stringify(readback.publish_status?.Promoted_Content_Item)!==JSON.stringify([parentRecordId]))
    throw new HttpError(409,"Finished-video canonical owner readback unavailable");
}
/*__STUDIO_WORKER_END:bindFinishedVideoPromotionOwner__*/

export async function finalizeProductionRequestPromotion(env, requestRecordId, ideaRecord, ctx = null, options = {}) {
  const contentItemId = linkedContentItemRecordId(ideaRecord);
  const admission=options.canonicalAdmission;
  if(admission){
    await admission.assertOwned();
    if(!contentItemId || f(ideaRecord,"Studio_Hold_At") || f(ideaRecord,"Candidate_Status")==="On Hold" || isExplicitManualIdea(ideaRecord))
      throw new HttpError(409,"canonical_admission_idea_changed");
  }
  // Only exact held recovery retries canonical reads. Normal promotion
  // retains its existing behavior; retries never repeat writes.
  const canonicalRead = async (label, read) => {
    if (options.recoveryHold !== true) return read();
    let lastError;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try { return await read(); }
      catch (error) {
        lastError = error;
        if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 200));
      }
    }
    const wrapped = new Error("recovery_" + label + ": " + String(lastError?.message || lastError));
    wrapped.recoveryStage = label;
    throw wrapped;
  };
  const promotionStartedAt = Date.now();
  const promotionTrace = (stage, extra = {}) => console.info("studio_production_promotion_stage", {
    request_id: requestRecordId,
    stage,
    elapsed_ms: Date.now() - promotionStartedAt,
    ...extra,
  });
  promotionTrace("finalize_start", { has_content_item: Boolean(contentItemId) });

  // A promoted Idea has one authoritative Production Request owner. A stale
  // request may finish later, but it must not overwrite directives or fan out
  // another complete set of Platform Outputs for the same Content Item.
  if (contentItemId) {
    const parent = options.recoveryHold === true
      ? await canonicalRead("owner_content", () => airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentItemId))
      : await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentItemId).catch(() => null);
    const incumbentRequestId = promotedContentOwner(
      requestRecordId,
      parent ? f(parent, "Production_Request") : []
    );
    if (incumbentRequestId) {
      let incumbentStatus = "Unknown";
      try {
        const incumbent = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, incumbentRequestId);
        incumbentStatus = String(f(incumbent, "Request_Status") || "").trim() || "Unknown";
      } catch {}

      if (incumbentStatus !== "Cancelled") {
        if(admission)throw new HttpError(409,"canonical_admission_incumbent_owner");
        const staleRows = await outputRowsForProductionRequest(
          env,
          requestRecordId,
          { includeInactive: true }
        ).catch(() => []);
        for (const row of staleRows) {
          await airtableFetch(env, PRODUCTION_REQUEST_OUTPUT_TABLE, row.id, {
            method: "PATCH",
            body: JSON.stringify({
              fields: {
                Enabled: false,
                Active: false,
                Output_Status: "Cancelled",
                Pipeline_Route_Status: "Blocked",
                Pipeline_Route_Notes: `Superseded before fanout by authoritative Production Request ${incumbentRequestId} for Content Item ${contentItemId}.`,
              },
              typecast: true,
            }),
          }).catch(() => null);
        }
        const requestRecord = await updateProductionRequestPromotionState(env, requestRecordId, {
          Request_Status: "Cancelled",
          Active: false,
          Promoted_Content_Item: [],
        });
        return {
          requestRecord,
          contentItemId,
          directiveBridge: null,
          outputFanout: {
            enabled_output_count: staleRows.length,
            routed_count: 0,
            blocked_count: staleRows.length,
            remaining: 0,
            superseded_by_request_id: incumbentRequestId,
          },
          supersededByRequestId: incumbentRequestId,
        };
      }
    }
  }

  let requestRecord = await canonicalRead("request", () => airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecordId));
  if (String(f(requestRecord,"Request_Status") || "").trim() === "Cancelled")
    throw new HttpError(409,"Cancelled production request cannot resume promotion");
  if(admission&&(f(requestRecord,"Request_Status")!=="Submitted"||f(requestRecord,"Active")!==true||
      f(requestRecord,"Test_Run_ID")||productionRequestRevisionOpen(requestRecord)||parseStudioProductionJob(requestRecord)?.job_id||parseStudioProductionJob(requestRecord)?.step))
    throw new HttpError(409,"canonical_admission_request_changed");
  if (contentItemId && String(f(requestRecord,"Request_Status") || "").trim() === "Submitted"
      && studioFinishedOriginKind(requestRecord) === "finished-video"
      && !String(f(requestRecord,"Test_Run_ID") || "").trim()
      && ["immediate","mae","approval"].includes(finishedPublishMode(studioRequestNotesText(requestRecord)))) {
    await bindFinishedVideoPromotionOwner(env,requestRecordId,ideaRecord.id,contentItemId);
    requestRecord = await canonicalRead("finished_owner_request", () => airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestRecordId));
    if (String(f(requestRecord,"Request_Status") || "").trim() !== "Submitted" ||
        studioFirstLinkedId(f(requestRecord,"Promoted_Content_Item")) !== contentItemId)
      throw new HttpError(409,"Finished-video promotion owner changed before routing");
  }
  let directiveBridge = null;
  let outputFanout = null;
  let handoffEntry = null, handoffClock = null, handoffOwnerEvidence = null;

  if (contentItemId) {
    // Platform Pipeline routing is authoritative for a successful promotion.
    // Do it synchronously before stamping Promoted so waitUntil cannot create a
    // false-success state where the Content Item exists but has zero outputs.
    if(admission)await admission.assertOwned();
    promotionTrace("output_routing_start");
    const routing = await completeProductionRequestPromotionSideEffects(
      env,
      requestRecordId,
      requestRecord,
      contentItemId,
      { routingOnly: true, recoveryHold: options.recoveryHold === true, pendingVariantAdmission:options.pendingVariantAdmission===true,
        recoveryReviewOnly: options.recoveryReviewOnly === true,
        promotionReadbackRecovery: options.promotionReadbackRecovery === true,
        cityIslandMissingOnly:options.cityIslandMissingOnly===true,
        skipDirectiveSync: options.recoveryHold === true && options.skipDirectiveSync === true }
    );
    requestRecord = routing.requestRecord || requestRecord;
    directiveBridge = routing.directiveBridge;
    outputFanout = routing.outputFanout;
    assertProductionRequestFanoutComplete(outputFanout);
    // Never expose the Content parent as successfully Promoted based on a
    // fanout counter or uncommitted mutation echo. Verify exact typed
    // PRO->PO FK, parent owner, profile, platform/type, and count in Supabase.
    let committed = null;
    let readbackFailure = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        committed = await readCommittedPromotionFanout(
          env, requestRecordId, contentItemId, Number(outputFanout?.enabled_output_count || 0)
        );
        readbackFailure = null;
        if (committed.ok) break;
      } catch (error) {
        readbackFailure = error;
      }
      if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 200));
    }
    if (!committed?.ok) {
      const reason = committed?.reason || (readbackFailure ? "canonical_read_unavailable" : "unverified");
      console.warn("Studio promotion committed output readback incomplete", requestRecordId, reason);
      throw new HttpError(409,
        `Platform Output creation has not been verified in Supabase (${reason}). Production remains in progress; publishing is not authorized.`);
    }
    // Use the existing exact canonical fanout read and the same Promoted write.
    // The compatibility profile is a telemetry projection only; never alter
    // admission, approval, the original request, or the committed source.
    try {
      const evidenceRequest=projectHandoffRequestProfile(requestRecord,ideaRecord,contentItemId,committed);
      const clock=ideaHandoffClock(ideaRecord,evidenceRequest);
      if (clock&&(clock.source==="selected_vo_acceptance"?selectedVoDeliveryRequestMatches(ideaRecord.fields,evidenceRequest):
          isDirectHandoffSource(clock.source)?directHandoffRequestMatches(clock,evidenceRequest):
          genericHandoffRequestMatches(clock,evidenceRequest,item4AssetManifest(requestRecord).map(a=>a.media_asset_record_id))))
        handoffEntry=buildHandoffEntry(clock,evidenceRequest,contentItemId,committed);
      if(handoffEntry){handoffClock=clock;handoffOwnerEvidence=committed;}
    } catch {}
    promotionTrace("committed_output_verified", {
      enabled: committed.enabled, linked: committed.linked, committed: committed.committed,
    });
    promotionTrace("output_routing_verified", {
      enabled: Number(outputFanout?.enabled_output_count || 0),
      routed: Number(outputFanout?.routed_count || 0),
      blocked: Number(outputFanout?.blocked_count || 0),
      remaining: Number(outputFanout?.remaining || 0),
    });
  }

  const revisionOpen = productionRequestRevisionOpen(requestRecord);
  if(admission){
    await admission.assertOwned();
    if(!handoffEntry || JSON.stringify(handoffClock)!==JSON.stringify(admission.job.handoff_clock) || revisionOpen || parseStudioProductionJob(requestRecord)?.job_id)
      throw new HttpError(409,"canonical_admission_receipt_unverified");
  }
  const fields = {
    Request_Status: "Promoted",
    Active: true,
    Submitted_At: null,
    ...(handoffEntry ? {Studio_Production_Handoff_Receipt:handoffEntry} : {}),
  };
  if (revisionOpen) fields.Production_Notes = stripFactoryRevisionNote(f(requestRecord, "Production_Notes")) || null;
  if (contentItemId) fields.Promoted_Content_Item = [contentItemId];
  promotionTrace("promoted_write_start");
  requestRecord = await updateProductionRequestPromotionState(env, requestRecordId, fields);
  promotionTrace("promoted_write_complete");
  if(handoffEntry&&handoffClock&&env.STUDIO_MEDIA){
    const observation=recordCommittedHandoffObservation(env.STUDIO_MEDIA,handoffClock,handoffEntry,
      projectHandoffRequestProfile(requestRecord,ideaRecord,contentItemId,handoffOwnerEvidence))
      .catch(()=>false);
    if(typeof ctx?.waitUntil==="function"){try{ctx.waitUntil(observation);}catch{/* telemetry only */}}
    else await observation;
  }

  if (contentItemId) {
    // Photo-wait recovery already has a durable producer at stamp and may
    // include approved/published siblings. Do not repeat parent arming,
    // narration, P3 or directive stamping after filling missing destinations.
    // The existing guarded producer owns the normal continuation.
    const producerOwnsPreparation=options.producerOwnsPreparation===true && shouldTransferPhotoPreparation(true,
      handoffClock,requestRecord,handoffEntry,parseStudioProductionJob(requestRecord));
    if(admission&&!producerOwnsPreparation)throw new HttpError(409,"canonical_admission_producer_transfer_unverified");
    const continuation = (options.resumeExistingProducerOnly === true
      ? (async()=>{
          const currentJob=parseStudioProductionJob(requestRecord);
          if (currentJob?.step!=="stamp" || !currentJob.job_id) return null;
          return enqueueStudioProductionJob(env, requestRecordId, {resume:true});
        })()
      : producerOwnsPreparation
        // Native governed producer owns preparation. Never run a second
        // Worker P2/P3 or caption/script writer beside it.
        ? enqueueStudioProductionJob(env,requestRecordId)
      : completeProductionRequestPromotionSideEffects(
        env,
        requestRecordId,
        requestRecord,
        contentItemId,
        {
          skipRouting: true,
          directiveBridge,
          outputFanout,
        }
      )).catch((error) => {
      console.warn("Studio promote post-routing side-effects deferred", requestRecordId, error);
      return null;
    });
    if (ctx && typeof ctx.waitUntil === "function") {
      try { ctx.waitUntil(continuation); }
      catch (error) { console.warn("Studio promote continuation registration failed", requestRecordId, error); }
    } else await continuation;
  }

  // Duplicate Draft/Ready/Submitted PRs for the same Idea must not stay Approvals-ready
  // after one wins (Buckingham Fountain Mist: cancelled duplicate still showed Approve).
  const siblingCleanup = admission ? Promise.resolve([]) : cancelSiblingProductionRequestsForIdea(
    env,
    ideaRecord,
    requestRecordId
  ).then((ids) => {
    promotionTrace("sibling_cleanup_complete", { count: ids.length });
    return ids;
  }).catch((error) => {
    console.warn("Studio promote sibling sweep failed", requestRecordId, error);
    return [];
  });
  let cancelledSiblings = [];
  let siblingCleanupDeferred = false;
  if (ctx && typeof ctx.waitUntil === "function") {
    try {
      ctx.waitUntil(siblingCleanup);
      siblingCleanupDeferred = true;
      promotionTrace("sibling_cleanup_deferred");
    } catch (error) {
      // Once Promoted is saved, a failure to register secondary work must not
      // turn durable success into HTTP 500 or trigger another I3 handoff.
      console.warn("Studio promote sibling sweep registration failed", requestRecordId, error);
    }
  } else {
    cancelledSiblings = await siblingCleanup;
  }
  promotionTrace("response_ready", { sibling_cleanup_deferred: siblingCleanupDeferred });

  return {
    requestRecord,
    contentItemId,
    directiveBridge,
    outputFanout,
    cancelled_sibling_request_ids: cancelledSiblings,
    sibling_cleanup_deferred: siblingCleanupDeferred,
  };
}
/*__STUDIO_WORKER_END:finalizeProductionRequestPromotion__*/

export function item4StaleMediaRunClears(parent) {
  const clears = {};
  if (String(f(parent, "Thumbnail_Status") || "").trim() === "Ready"
    && !String(f(parent, "Thumbnail_URL") || "").trim()
    && String(f(parent, "Thumbnail_Google_Drive_File_ID") || "").trim()) {
    clears.Thumbnail_Google_Drive_File_ID = null;
  }
  return clears;
}
/*__STUDIO_WORKER_END:item4StaleMediaRunClears__*/

export async function armStudioParentForP3Handoff(env, contentItemId, requestRecord) {
  const parent = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentItemId);
  const requestedCaption = String(f(requestRecord, "Requested_Caption") || "").trim();
  const caption = requestedCaption
    || String(f(parent, "Caption") || "").trim()
    || String(f(parent, "Hook") || "").trim()
    || String(f(parent, "Content_Title") || "").trim();
  const finished = studioIsFinishedPassthrough(requestRecord);
  const voiceoverMode = String(f(requestRecord, "Voiceover_Mode") || f(parent, "Include_Voiceover") || "Yes").trim();
  const musicMode = String(f(requestRecord, "Background_Music_Mode") || f(parent, "Include_Background_Music") || "Yes").trim();
  const thumbnailMode = String(f(requestRecord, "Thumbnail_Mode") || f(parent, "Include_Thumbnail") || "Yes").trim();
  const voiceoverUrl = String(f(parent, "Voiceover_URL") || "").trim();
  const existingThumb = String(f(parent, "Thumbnail_URL") || "").trim();
  const existingAiThumb = existingThumb && !item4UrlIsStudioPhotoCrop(existingThumb) ? existingThumb : "";
  const frameUrl = item4CoverStillUrl(requestRecord);
  const thumbSource = item4ThumbnailSource(thumbnailMode);
  const wantThumb = thumbSource !== "none";
  const wantAiThumb = thumbSource === "ai" || finished;
  const wantFrameThumb = !finished && thumbSource === "frame";
  const wantVoiceover = !finished && item4StudioDirectiveYes(voiceoverMode);
  const script = String(f(requestRecord, "Requested_Script") || f(parent, "Voiceover_Script") || f(parent, "Requested_Script") || caption || "").trim();
  const waitingForVoiceover = wantVoiceover && !voiceoverUrl;
  const fields = {
    Caption: caption || null,
    Include_Voiceover: wantVoiceover ? "Yes" : "No",
    Include_Background_Music: finished ? "No" : (item4StudioDirectiveYes(musicMode) ? "Yes" : "No"),
    Carousel_Image_Mode: String(f(requestRecord, "Carousel_Image_Mode") || "").trim() || null,
    Carousel_Slide_Count: f(requestRecord, "Carousel_Slide_Count_Exact") ?? null,
    Include_Thumbnail: (finished || wantThumb) ? "Yes" : "No",
  };
  if (wantAiThumb) {
    fields.Thumbnail_Prompt = item4StudioThumbnailPrompt(requestRecord, parent);
    if (existingAiThumb) {
      fields.Thumbnail_URL = existingAiThumb;
      fields.Thumbnail_Status = "Generated";
    } else {
      fields.Thumbnail_URL = null;
      fields.Thumbnail_Status = "Ready";
      fields.Thumbnail_Google_Drive_File_ID = null;
    }
  } else if (wantFrameThumb) {
    fields.Thumbnail_URL = frameUrl || existingThumb || null;
    fields.Thumbnail_Status = (frameUrl || existingThumb) ? "Not Needed" : "Ready";
  } else {
    fields.Thumbnail_URL = null;
    fields.Thumbnail_Status = "Not Needed";
  }
  if (waitingForVoiceover) {
    fields.Content_Status = "Ready for Voiceover";
    fields.Voiceover_Status = "Ready";
    fields.Voiceover_Script = script || null;
    if (script) fields.Script_Status = "Generated";
  } else {
    fields.Voiceover_Status = wantVoiceover
      ? (String(f(parent, "Voiceover_Status") || "").trim() || "Generated")
      : "Not Needed";
    fields.Content_Status = "Thumbnail Ready";
  }
  return airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentItemId, {
    method: "PATCH",
    body: JSON.stringify({ fields, typecast: true }),
  });
}
/*__STUDIO_WORKER_END:armStudioParentForP3Handoff__*/

export async function pulseStudioP2Handoff(env, contentItemId, requestRecord) {
  const testRunId = String(f(requestRecord, "Test_Run_ID") || "").trim();
  // Every P2 pulse funnels through here, including continuation retries that never re-arm the
  // parent, so this is the one place guaranteed to run before P2 does paid work it cannot commit.
  try {
    const parent = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentItemId);
    const clears = item4StaleMediaRunClears(parent);
    if (Object.keys(clears).length) {
      await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentItemId, {
        method: "PATCH",
        body: JSON.stringify({ fields: clears, typecast: true }),
      });
      console.log("P2 pulse cleared superseded media run", contentItemId, Object.keys(clears).join(","));
    }
  } catch (error) {
    console.warn("P2 pulse could not clear superseded media run", error);
  }
  try {
    const result = await item4PulseP2Python(env, contentItemId, requestRecord);
    return { ok: true, status: 200, backend: "python", result };
  } catch (error) {
    console.warn("P2 python pulse failed", error);
    return { ok: false, status: error instanceof HttpError ? error.status : 500, backend: "python" };
  }
}
/*__STUDIO_WORKER_END:pulseStudioP2Handoff__*/

export async function pulseStudioP3Handoff(env, contentItemId, requestRecord) {
  const testRunId = String(f(requestRecord, "Test_Run_ID") || "").trim();
  try {
    const result = await item4PulseP3Python(env, contentItemId, requestRecord);
    return { ok: true, status: 200, backend: "python", result };
  } catch (error) {
    console.warn("P3 python pulse failed", error);
    return { ok: false, status: error instanceof HttpError ? error.status : 500, backend: "python" };
  }
}
/*__STUDIO_WORKER_END:pulseStudioP3Handoff__*/

export async function pulseStudioC2Handoff(env, contentItemId, requestRecord = null) {
  if (!/^rec[A-Za-z0-9]+$/.test(String(contentItemId || ""))) return { ok: false, skipped: "no_parent" };
  const testRunId = String(f(requestRecord || {}, "Test_Run_ID") || "").trim();
  const body = {
    source: "studio-ai-fill",
    target: "C2",
    content_record_id: contentItemId,
    content_item_record_id: contentItemId,
    test_run_id: testRunId,
    requested_at: new Date().toISOString(),
  };
  const { response, payload } = await item4PulsePipelineStage(env, "c2", {
    ...body,
    extra: { ...(body.extra || {}), background: true, trigger_c3: false },
  }, "C2");
  if (!response.ok) {
    console.warn("C2 studio AI pulse failed", response.status, String(payload?.message || "").slice(0, 300));
    return { ok: false, status: response.status };
  }
  return { ok: true, status: response.status, backend: "python", background: true };
}
/*__STUDIO_WORKER_END:pulseStudioC2Handoff__*/

export async function promoteProductionRequestViaI3I4(request, env, url, authorization, ctx = null, reserveStamp = null, internalOptions = {}) {
  const shortReadback=internalOptions.deferPendingReadback===true && !reserveStamp;
  // Keep the write contract consistent even though the saved request itself is
  // the authoritative payload.
  let promotionPayload = {};
  try { promotionPayload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }

  const requestRecordId = productionRequestPromotionRecordIdFromPath(url);
  let requestRecord = await loadAuthorizedProductionRequest(env, requestRecordId, authorization);
  const revisionOpen = productionRequestRevisionOpen(requestRecord);
  const revisionApprove = promotionPayload?.revision_approve === true;
  if (revisionOpen && !revisionApprove) {
    throw new HttpError(409, "This content is open for Factory revision. Make your changes in Production, then click Approve.");
  }
  const requestStatus = revisionOpen ? "Draft" : String(f(requestRecord, "Request_Status") || "").trim();
  const proposalNotes = String(f(requestRecord, "Production_Notes") || "");
  if (/scripted-short=proposal/i.test(proposalNotes)) {
    const proposalTimeline = timedScriptFromNotes(proposalNotes);
    if (!proposalTimeline) {
      throw new HttpError(409, "The scripted short timeline is missing. Save the scenes before Approve.");
    }
    const unassigned = scriptedShortUnassignedMessage(proposalTimeline);
    if (unassigned) throw new HttpError(409, unassigned);
    const producerPlan = scriptedShortProducerPlanFromNotes(proposalNotes);
    const constraintCheck = validateScriptedShortProductionConstraints({
      plan: producerPlan,
      timeline: proposalTimeline,
      assets: item4AssetManifest(requestRecord),
      profileId: producerPlan?.profile_id || "",
    });
    if (!constraintCheck.ok) {
      const remediation = constraintCheck.errors?.[0]?.remediation
        || "Return to Script a short and propose again so Studio can rebuild the Producer Plan.";
      throw new HttpError(409, `Quality Agent blocked production: ${remediation}`);
    }
  }

  const ideaLinks = Array.isArray(f(requestRecord, "Idea_Candidate")) ? f(requestRecord, "Idea_Candidate") : [];
  if (ideaLinks.length !== 1) {
    throw new HttpError(409, "Production Request must be linked to exactly one Idea Candidate before promotion");
  }

  const ideaRecordId = ideaLinks[0];
  let ideaRecord = await loadAuthorizedIdea(env, ideaRecordId, authorization);

  const admission=internalOptions.canonicalAdmissionOnly===true?internalOptions.canonicalAdmission:null;
  const requireAdmission=async()=>{if(admission)await admission.assertOwned();};
  // Server-controlled only. Never accept pending-source mode from the HTTP body.
  const pendingVariantAdmission=Boolean(admission && pendingVariantAdmissionEnabled(env,admission.pendingVariantSupported) &&
    pendingVariantAdmissionScope(admission.job,ideaRecord,requestRecord,
      item4ParseJson(f(requestRecord,"Studio_Output_Plan_JSON"),null),item4AssetManifest(requestRecord),
      {restoredSupported:admission.restoredPendingVariantSupported===true}));
  if(internalOptions.canonicalAdmissionOnly===true){
    if (!admission || reserveStamp || revisionApprove || !shortReadback ||
        !preparedCanonicalAdmission(admission.job,ideaRecord,requestRecord,ideaHandoffClock(ideaRecord,requestRecord),{
          variantsReady:item4VariantManifestPlanComplete(item4ParseJson(f(requestRecord,"Studio_Variant_Manifest_JSON"),null),
            item4ParseJson(f(requestRecord,"Studio_Output_Plan_JSON"),null),item4AssetManifest(requestRecord)),
          sourceMatches:admission.job.handoff_clock.source==="selected_vo_acceptance"
            ? selectedVoReady(ideaRecord,requestRecord,timedScriptFromNotes(f(requestRecord,"Production_Notes")),item4AssetManifest(requestRecord))
            : (pendingVariantAdmission && admission.job.handoff_clock.source==="temporary_manual_release") ||
              genericHandoffRequestMatches(admission.job.handoff_clock,requestRecord,item4AssetManifest(requestRecord).map(a=>a.media_asset_record_id)),
          pendingVariantScope:pendingVariantAdmission,revisionOpen,jobStarted:!!(parseStudioProductionJob(requestRecord)?.job_id||parseStudioProductionJob(requestRecord)?.step),
          automaticOrigin:skipsProductionApprove(f(requestRecord,"Production_Notes")),
        })) throw new HttpError(409,"canonical_admission_preflight_unstarted");
    await requireAdmission();
  }

  if (reserveStamp && (requestStatus!=="Submitted" || revisionOpen || !autonomousPlanVariantsReady(requestRecord) ||
      !String(f(ideaRecord,"Idea_Summary")||"").trim())) throw new HttpError(409,"stamp_4874_preflight");
  const hasItem4Source = Array.isArray(item4ParseJson(f(requestRecord, "Studio_Master_Assets_JSON"), [])) &&
    item4ParseJson(f(requestRecord, "Studio_Master_Assets_JSON"), []).length > 0;

  if (hasItem4Source) {
    // 37-still Bridge drafts already have Ready crops. Re-running plan
    // relink + variant upsert on Approve exhausts the Worker and returns 500.
    if (!pendingVariantAdmission) {
    if (!autonomousPlanVariantsReady(requestRecord)) {
      try {
        requestRecord = await item4ReconcileEnabledPlanOutputs(env, requestRecord);
        requestRecord = await ensureItem4VariantsReadyForPromotion(
          env,
          requestRecordId,
          requestRecord,
          authorization,
          ctx
        );
      } catch (error) {
        if (error instanceof HttpError) throw error;
        throw new HttpError(409, error?.message || "Could not finish platform media before approve. Wait a moment and try again.");
      }
    }
    }
    const bridgePreflight = await item4SourceToProductionBridgePreflight(env, requestRecord, ideaRecord,{pendingVariantAdmission});
    if (!bridgePreflight.ready) {
      throw new HttpError(
        409,
        `Source-to-production bridge validation failed: ${bridgePreflight.issues.join(" ")}`
      );
    }
  }

  if (!String(f(ideaRecord, "Idea_Summary") || "").trim()) {
    const summaryBackfill = await ensureProductionRequestIdeaSummary(env, ideaRecord, requestRecord);
    ideaRecord = summaryBackfill.record;
  }

  if (promotionCompleted(ideaRecord)) {
    const finalized = await finalizeProductionRequestPromotion(
      env, requestRecordId, ideaRecord, ctx, { recoveryHold: requestStatus !== "Promoted", promotionReadbackRecovery: true,producerOwnsPreparation:shortReadback }
    );
    if (finalized.supersededByRequestId) {
      return respond(request, env, {
        ok: true,
        promoted: false,
        superseded: true,
        promotion_state: "cancelled",
        handoff: "I3-to-I4",
        production_request: mapProductionRequest(finalized.requestRecord),
        idea: mapIdea(ideaRecord),
        content_item_record_id: finalized.contentItemId,
        output_fanout: finalized.outputFanout,
        superseded_by_request_id: finalized.supersededByRequestId,
        message: "This Production Request was cancelled because the promoted Content Item already belongs to another active Production Request. Open Pipeline / Open Review for that piece — do not Approve this cancelled duplicate.",
      });
    }
    return respond(request, env, {
      ok: true,
      promoted: true,
      already_promoted: requestStatus === "Promoted",
      promotion_state: "promoted",
      handoff: "I3-to-I4",
      production_request: mapProductionRequest(finalized.requestRecord),
      idea: mapIdea(ideaRecord),
      content_item_record_id: finalized.contentItemId,
      output_fanout: finalized.outputFanout,
      message: "Production Request is linked to I3/I4 and routed to Platform Outputs under the single promoted Content Item",
    });
  }

  if (requestStatus === "Promoted") {
    throw new HttpError(409, "Production Request is marked Promoted but the linked Idea Candidate has no promotion result; reconcile Airtable before retrying");
  }

  if (!reserveStamp && requestStatus === "Submitted") {
    // Manual path: wait briefly, do not resend I3. Autonomous path: I4 is not a
    // human Production Approve stop — wait long enough to attach the Content Item.
    const autonomous = skipsProductionApprove(f(requestRecord, "Production_Notes"));
    if (!shortReadback) ideaRecord = await waitForPromotionResult(env, ideaRecordId,
      promotionReadAttempts(f(requestRecord, "Submitted_At"), autonomous ? 24 : 3), autonomous ? 1250 : 750);
    if (promotionCompleted(ideaRecord)) {
      const finalized = await finalizeProductionRequestPromotion(
        env, requestRecordId, ideaRecord, ctx, { recoveryHold: true, promotionReadbackRecovery: true,producerOwnsPreparation:shortReadback }
      );
    if (finalized.supersededByRequestId) {
      return respond(request, env, {
        ok: true,
        promoted: false,
        superseded: true,
        promotion_state: "cancelled",
        handoff: "I3-to-I4",
        production_request: mapProductionRequest(finalized.requestRecord),
        idea: mapIdea(ideaRecord),
        content_item_record_id: finalized.contentItemId,
        output_fanout: finalized.outputFanout,
        superseded_by_request_id: finalized.supersededByRequestId,
        message: "This Production Request was cancelled because the promoted Content Item already belongs to another active Production Request. Open Pipeline / Open Review for that piece — do not Approve this cancelled duplicate.",
      });
    }
      return respond(request, env, {
        ok: true,
        promoted: true,
        already_promoted: false,
        promotion_state: "promoted",
        handoff: "I3-to-I4",
        production_request: mapProductionRequest(finalized.requestRecord),
        idea: mapIdea(ideaRecord),
        content_item_record_id: finalized.contentItemId,
        output_fanout: finalized.outputFanout,
        message: "I3/I4 promotion completed and requested outputs were routed to Platform Outputs under the single promoted Content Item",
      });
    }

    return respond(request, env, {
      ok: true,
      promoted: false,
      promotion_state: "processing",
      handoff: "I3-to-I4",
      production_request: mapProductionRequest(requestRecord),
      idea: mapIdea(ideaRecord),
      message: "Promotion is still processing. No duplicate I3 request was sent.",
    }, 202);
  }

  if (!reserveStamp && !["Draft", "Ready"].includes(requestStatus)) {
    throw new HttpError(409, `Production Request is ${requestStatus || "not ready"} and cannot be submitted`);
  }

  const ideaStatus = String(f(ideaRecord, "Candidate_Status") || "").trim();
  if (ideaStatus === "On Hold") throw new HttpError(409, "Restore the linked Idea Candidate before promotion");
  if (ideaStatus === "Promoted") throw new HttpError(409, "Idea is marked Promoted but its Content Item link is missing; reconcile Airtable before retrying");

  const title = String(f(ideaRecord, "Candidate_Title") || "").trim();
  const summary = String(f(ideaRecord, "Idea_Summary") || "").trim();
  if (!title) throw new HttpError(409, "Idea title is required before promotion");
  if (!summary) throw new HttpError(409, "Idea summary is required by the existing I4 promotion gate");

  // Validate explicit soundtrack identity before I3 creates a Content Item.
  // A catalog URL alone does not establish a usable audio duration.
  const plannedDestinations = (await outputRowsForProductionRequest(env, requestRecord.id))
    .filter(row => Boolean(f(row, "Enabled")));
  const checkedMusic = new Map();
  for (const row of plannedDestinations) {
    const mode = String(f(row, "Background_Music_Mode_Override") || "Inherit").trim();
    if (mode === "No" || (mode === "Inherit" && String(f(requestRecord, "Background_Music_Mode") || "") !== "Yes")) continue;
    const chosen = arrayOrEmpty(f(row, "Selected_Music_Asset_Override"))[0]
      || arrayOrEmpty(f(requestRecord, "Selected_Music_Asset"))[0];
    if (!chosen) continue; // existing catalog fallback and render checks remain authoritative
    if(admission)throw new HttpError(409,"canonical_admission_music_requires_ordinary_preflight");
    if (!checkedMusic.has(chosen)) checkedMusic.set(chosen,
      await preferredMusicForProductionRequestOutput(env, row, requestRecord, {verifyDuration:true}));
    const music = checkedMusic.get(chosen);
    if (!music.url || !(music.duration_seconds > 0)) {
      throw new HttpError(409, "Selected soundtrack is unavailable or its duration is not verified. Studio must verify the existing audio asset before creating the Content Item. Your saved photos, crops and settings are preserved.");
    }
  }
  const photoPrepareConflict = ownerPhotoPreparePromotionConflict(ideaRecord, requestRecord, plannedDestinations, f, item4ParseJson);
  if (photoPrepareConflict) throw new HttpError(409, photoPrepareConflict);
  const input = promotionInputFromProductionRequest(requestRecord);

  // Mark Submitted before firing I3. This creates an idempotency fence in Studio.
  const submittedAt = new Date().toISOString();
  await requireAdmission();
  if (reserveStamp) await reserveStamp(ideaRecord,requestRecord,input);
  else requestRecord = await updateProductionRequestPromotionState(env, requestRecordId, {
    Request_Status: "Submitted",
    Submitted_At: submittedAt,
  });

  let promotionHandoff = null;
  try {
    const webhook = promotionWebhookUrl(env, ideaRecordId, input);
    await requireAdmission();
    promotionHandoff = await fetchPromotionHandoff(env, webhook, requestRecordId, admission?.token,pendingVariantAdmission);
    if (reserveStamp) promotionHandoff.recoveryHold=true;
  } catch (error) {
    // A 5xx can happen AFTER I3/I4 committed a Content Item. Never reset that
    // transaction to Draft or repeat it just because the HTTP response failed.
    const persistedIdea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, ideaRecordId).catch(() => null);
    if (persistedIdea && promotionCompleted(persistedIdea)) {
      if(admission)throw new HttpError(503,"canonical_admission_submission_requires_readback");
      ideaRecord = persistedIdea;
      promotionHandoff = { recoveryHold: true, promotionReadbackRecovery: true };
    } else {
      if(admission){
        // A protected Runner rejection BEFORE the handler plus exact canonical
        // absence of any I4 parent permits the existing original request to
        // reopen. No replay here; ordinary admission owns the next attempt.
        if(!reserveStamp && persistedIdea && error?.handoffNotStarted===true && await promotionHandoffNotStarted({rest:path=>selectedVoRest(env,path),
            requestId:requestRecordId,ideaId:ideaRecordId,submittedAt,error})){
          await requireAdmission();
          await updateProductionRequestPromotionState(env,requestRecordId,{Request_Status:"Draft",Submitted_At:null});
          throw new HttpError(409,"canonical_admission_not_prepared");
        }
        throw new HttpError(503,"canonical_admission_submission_requires_readback");
      }
      const candidateStatus = String(f(persistedIdea || {}, "Candidate_Status") || "");
      // Exact explicit runner fence rejection cannot have started I3 writes.
      const neverStarted = candidateStatus === "Generated" &&
        String(error?.message || "").includes("runner_recovery_read_only");
      if (neverStarted && !reserveStamp) {
        try {
          requestRecord = await updateProductionRequestPromotionState(env, requestRecordId, {
            Request_Status: "Draft", Submitted_At: null,
          });
        } catch {}
        throw new HttpError(503, "The production approval service is temporarily gated. Your saved platform choices and crops are intact.");
      }
      // The runner refused admission before I3's first write. Reopen only this
      // exact submission so the ordinary Draft path can approve it again.
      if (!reserveStamp && await promotionHandoffNotStarted({ rest: path => selectedVoRest(env, path),
        requestId: requestRecordId, ideaId: ideaRecordId, submittedAt, error })) {
        try {
          requestRecord = await updateProductionRequestPromotionState(env, requestRecordId, {
            Request_Status: "Draft", Submitted_At: null,
          });
        } catch {}
        console.warn("I3_HANDOFF_NOT_STARTED", requestRecordId);
        throw new HttpError(503, "The production runner was too busy to start this approval, so nothing was created. Your saved choices are intact and it can be approved again.");
      }
      // Ambiguous or partial I3 transaction: keep Submitted, don't fabricate
      // failure or rerun I3; subsequent read-only checks show the real state.
      throw new HttpError(503, "Approval handoff is not yet verified. This request remains Submitted; check approval status to reconcile the result safely.");
    }
  }

  const autonomousSubmit = skipsProductionApprove(f(requestRecord, "Production_Notes"));
  if (!promotionCompleted(ideaRecord)) ideaRecord = await waitForPromotionResult(
    env,
    ideaRecordId,
    shortReadback ? 1 : autonomousSubmit ? 24 : 3,
    autonomousSubmit ? 1250 : 750
  );
  if (promotionCompleted(ideaRecord)) {
    const finalized = await finalizeProductionRequestPromotion(
      env, requestRecordId, ideaRecord, ctx, { recoveryHold: promotionHandoff?.recoveryHold === true,
        promotionReadbackRecovery: promotionHandoff?.promotionReadbackRecovery === true,producerOwnsPreparation:shortReadback,canonicalAdmission:admission,pendingVariantAdmission }
    );
    if (finalized.supersededByRequestId) {
      return respond(request, env, {
        ok: true,
        promoted: false,
        superseded: true,
        promotion_state: "cancelled",
        handoff: "I3-to-I4",
        production_request: mapProductionRequest(finalized.requestRecord),
        idea: mapIdea(ideaRecord),
        content_item_record_id: finalized.contentItemId,
        output_fanout: finalized.outputFanout,
        superseded_by_request_id: finalized.supersededByRequestId,
        message: "This Production Request was cancelled because the promoted Content Item already belongs to another active Production Request. Open Pipeline / Open Review for that piece — do not Approve this cancelled duplicate.",
      });
    }
    return respond(request, env, {
      ok: true,
      promoted: true,
      already_promoted: false,
      promotion_state: "promoted",
      handoff: "I3-to-I4",
      production_request: mapProductionRequest(finalized.requestRecord),
      idea: mapIdea(ideaRecord),
      content_item_record_id: finalized.contentItemId,
      output_fanout: finalized.outputFanout,
      message: "Production Request approved through I3/I4 and requested outputs were routed to Platform Outputs under the single promoted Content Item",
    });
  }

  return respond(request, env, {
    ok: true,
    promoted: false,
    promotion_state: "processing",
    handoff: "I3-to-I4",
    production_request: mapProductionRequest(requestRecord),
    idea: mapIdea(ideaRecord),
    message: "I3 accepted the Production Request; I4 promotion is still processing",
  }, 202);
}

/*__STUDIO_WORKER_END:promoteProductionRequestViaI3I4__*/

export function cleanPromotionPayload(payload) {
  const contentType = String(payload?.content_type || "").trim();
  if (!STUDIO_PROMOTION_CONTENT_TYPES.has(contentType)) {
    throw new HttpError(400, "Choose a valid production content type before promotion");
  }

  const rawPlatforms = Array.isArray(payload?.platforms) ? payload.platforms : [];
  const platforms = [...new Set(rawPlatforms.map((value) => String(value || "").trim()).filter(Boolean))];
  if (!platforms.length) throw new HttpError(400, "Choose at least one production platform before promotion");
  const unsupported = platforms.filter((platform) => !STUDIO_PROMOTION_PLATFORMS.has(platform));
  if (unsupported.length) {
    throw new HttpError(400, `Phase 2A promotion does not yet support: ${unsupported.join(", ")}`);
  }

  const tri = (value, label) => {
    const normalized = String(value || "Use Profile Default").trim() || "Use Profile Default";
    if (!STUDIO_TRISTATE.has(normalized)) throw new HttpError(400, `${label} must be Use Profile Default, Yes, or No`);
    return normalized;
  };

  const includeVoiceover = tri(payload?.include_voiceover, "Voiceover");
  const includeBackgroundMusic = tri(payload?.include_background_music, "Background music");
  const includeThumbnail = tri(payload?.include_thumbnail, "Thumbnail");
  const productionNotes = String(payload?.production_notes || "").trim();
  if (productionNotes.length > 10000) throw new HttpError(400, "Production notes must be 10000 characters or fewer");

  let videoDuration = Number(payload?.video_duration ?? 30);
  if (!Number.isFinite(videoDuration)) videoDuration = 30;
  videoDuration = Math.trunc(videoDuration);
  if (videoDuration < 5 || videoDuration > 600) throw new HttpError(400, "Video duration must be between 5 and 600 seconds");

  const clipRaw = payload?.video_clip_count;
  let videoClipCount = null;
  if (clipRaw !== null && clipRaw !== undefined && String(clipRaw).trim() !== "" && String(clipRaw).trim().toLowerCase() !== "auto") {
    const clipNumber = Number(clipRaw);
    if (!Number.isFinite(clipNumber) || clipNumber < 1 || clipNumber > 60) {
      throw new HttpError(400, "Video clip count must be Auto or between 1 and 60");
    }
    videoClipCount = Math.trunc(clipNumber);
  }

  let voiceoverTailSeconds = Number(payload?.voiceover_tail_seconds ?? 2);
  if (!Number.isFinite(voiceoverTailSeconds)) voiceoverTailSeconds = 2;
  if (voiceoverTailSeconds < 0 || voiceoverTailSeconds > 10) {
    throw new HttpError(400, "Voiceover tail must be between 0 and 10 seconds");
  }
  voiceoverTailSeconds = Math.round(voiceoverTailSeconds * 2) / 2;

  let carouselSlideCount = Number(payload?.carousel_slide_count ?? 5);
  if (!Number.isFinite(carouselSlideCount)) carouselSlideCount = 5;
  carouselSlideCount = Math.trunc(carouselSlideCount);
  if (carouselSlideCount < 1) {
    throw new HttpError(400, "Carousel slide count must be at least 1");
  }

  const carouselImageModeRaw = String(payload?.carousel_image_mode || "Make AI Generated").trim();
  const carouselImageMode = carouselImageModeRaw === "Wait for matching photos"
    ? "Manual Upload"
    : carouselImageModeRaw;
  if (!["Make AI Generated", "Manual Upload"].includes(carouselImageMode)) {
    throw new HttpError(400, "Carousel image mode must be Make AI Generated, Manual Upload, or Wait for matching photos");
  }

  let carouselSlideCountMode = String(payload?.carousel_slide_count_mode || "").trim();
  if (carouselImageModeRaw === "Wait for matching photos" && !carouselSlideCountMode) {
    carouselSlideCountMode = "Target range";
  }
  if (!carouselSlideCountMode) carouselSlideCountMode = "Exact";
  if (!["Exact", "Target range"].includes(carouselSlideCountMode)) {
    throw new HttpError(400, "Carousel slide count mode must be Exact or Target range");
  }

  let carouselSlideCountMin = nullableInt(payload?.carousel_slide_count_min, 1, Number.MAX_SAFE_INTEGER, "Minimum photo count");
  let carouselSlideCountMax = nullableInt(payload?.carousel_slide_count_max, 1, Number.MAX_SAFE_INTEGER, "Maximum photo count");
  if (carouselSlideCountMode === "Target range") {
    if (carouselSlideCountMin === null || carouselSlideCountMax === null) {
      throw new HttpError(400, "Enter both minimum and maximum photo counts");
    }
    if (carouselSlideCountMin > carouselSlideCountMax) {
      throw new HttpError(400, "Minimum photo count cannot exceed maximum");
    }
  } else {
    carouselSlideCountMin = null;
    carouselSlideCountMax = null;
  }

  return {
    content_type: contentType,
    platforms,
    include_voiceover: includeVoiceover,
    include_background_music: includeBackgroundMusic,
    include_thumbnail: includeThumbnail,
    video_duration: videoDuration,
    video_clip_count: videoClipCount,
    voiceover_tail_seconds: voiceoverTailSeconds,
    carousel_slide_count: carouselSlideCount,
    carousel_slide_count_mode: carouselSlideCountMode,
    carousel_slide_count_min: carouselSlideCountMin,
    carousel_slide_count_max: carouselSlideCountMax,
    carousel_image_mode: carouselImageMode,
    production_notes: productionNotes,
  };
}
/*__STUDIO_WORKER_END:cleanPromotionPayload__*/

export function promotionWebhookUrl(env, recordId, input) {
  const configured = String(env.I3_DECISION_WEBHOOK_URL || "").trim();
  if (!configured) throw new HttpError(503, "I3 promotion handoff is not configured");

  let webhook;
  try { webhook = new URL(configured); } catch { throw new HttpError(500, "I3 promotion handoff URL is invalid"); }
  if (webhook.protocol !== "https:") throw new HttpError(500, "I3 promotion handoff URL must use HTTPS");

  webhook.search = "";
  webhook.searchParams.set("record_id", recordId);
  webhook.searchParams.set("production_content_type", input.content_type);
  webhook.searchParams.set("production_platforms", input.platforms.join(","));
  webhook.searchParams.set("include_voiceover", input.include_voiceover);
  webhook.searchParams.set("include_background_music", input.include_background_music);
  webhook.searchParams.set("include_thumbnail", input.include_thumbnail);
  webhook.searchParams.set("voiceover_tail_seconds", String(input.voiceover_tail_seconds));
  const handoffNotes = productionNotesForPromotionHandoff(input.production_notes);
  if (handoffNotes) webhook.searchParams.set("production_config_notes", handoffNotes);

  if (input.content_type === "Carousel") {
    // Reuse the production I3 carousel-submit branch. I3 owns the Airtable
    // approval/config writes and then daisy-chains to I4.
    webhook.searchParams.set("action", "carousel_submit");
    webhook.searchParams.set("carousel_image_mode", input.carousel_image_mode);
    webhook.searchParams.set("carousel_slide_count", String(input.carousel_slide_count));
  } else if (input.content_type === "Vertical Short Video" || input.content_type === "Longform Video") {
    // Reuse the production I3 video-submit branch so duration, clip count and
    // voiceover tail are written by the same proven scenario used by email review.
    webhook.searchParams.set("action", "video_submit");
    webhook.searchParams.set("video_duration", String(input.video_duration));
    webhook.searchParams.set("video_clip_count", input.video_clip_count === null ? "Auto" : String(input.video_clip_count));
    webhook.searchParams.set("video_asset_mode", "Make/Render");
    webhook.searchParams.set("platform_label", input.platforms.join(","));
  } else {
    // Reuse I3's approved-with-production-params branch. Supplying a canonical
    // content type deliberately avoids the quick-approval branch.
    webhook.searchParams.set("action", "studio_promote");
    webhook.searchParams.set("decision", "approved");
    if (input.content_type === "Carousel") {
      webhook.searchParams.set("carousel_image_mode", input.carousel_image_mode);
      webhook.searchParams.set("carousel_slide_count", String(input.carousel_slide_count));
    }
  }

  return webhook;
}
/*__STUDIO_WORKER_END:promotionWebhookUrl__*/

export async function fetchPromotionHandoff(env, webhook, requestRecordId, admissionToken=null,pendingVariantAdmission=false) {
  const extra = Object.fromEntries(webhook.searchParams.entries());
  extra.trigger_i4 = true;
  // This is an authenticated Worker-derived request owner, never a browser
  // supplied Idea id. Recovery I3 verifies that exact Supabase relationship.
  extra.production_request_record_id = requestRecordId;
  if(admissionToken)extra.canonical_admission_token=admissionToken;
  if(admissionToken && pendingVariantAdmission)extra.canonical_pending_variants=true;
  const { response, payload } = await item4PulsePipelineStage(env, "i3", { extra }, "I3");
  if (!response.ok || payload?.status === "error") {
    const failure = new HttpError(502, payload?.message || payload?.error || `Python I3 returned HTTP ${response.status}`);
    failure.handoffNotStarted = (payload?.stage === "i3" && payload?.status === "error"
      && payload?.details?.handoff_not_started === true) || (Boolean(admissionToken) && canonicalAdmissionNotStarted(payload,response.status,admissionToken));
    throw failure;
  }
  const i4 = payload?.details?.run?.i4 || {};
  if (!/^rec[A-Za-z0-9]{14}$/.test(String(i4.content_item_id || ""))) {
    throw new HttpError(503, "I3 did not confirm an I4 Content Item. Approval remains Submitted for readback.");
  }
  return { recoveryHold: payload?.recovery_approval_hold === true, contentItemId: i4.content_item_id };
}
/*__STUDIO_WORKER_END:fetchPromotionHandoff__*/

export function promotionCompleted(record) {
  const links = Array.isArray(f(record, "Content Items")) ? f(record, "Content Items") : [];
  const promotedId = String(f(record, "Promoted_Content_Record_ID") || "").trim();
  return Boolean(promotedId || links.length);
}
/*__STUDIO_WORKER_END:promotionCompleted__*/

export async function waitForPromotionResult(env, recordId, attempts = 8, delayMs = 750) {
  let record = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, recordId);
  if (promotionCompleted(record)) return record;

  for (let attempt = 1; attempt < attempts; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    record = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, recordId);
    if (promotionCompleted(record)) return record;
  }
  return record;
}
/*__STUDIO_WORKER_END:waitForPromotionResult__*/

export async function promoteIdeaViaI3I4(request, env, url, authorization) {
  let payload;
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }

  const recordId = ideaRecordIdFromPath(url);
  const record = await loadAuthorizedIdea(env, recordId, authorization);

  if (Object.prototype.hasOwnProperty.call(payload, "automatic_photo_wait_existing")) {
    try {
      assertAutomaticPhotoWaitExisting(env, authorization, record, payload.automatic_photo_wait_existing, payload);
    } catch (error) { throw new HttpError(409, error?.message || "Invalid automatic existing-Idea photo wait"); }
  }

  if (promotionCompleted(record)) {
    return respond(request, env, {
      ok: true,
      promoted: true,
      already_promoted: true,
      promotion_state: "promoted",
      handoff: "I3-to-I4",
      record: mapIdea(record),
    });
  }

  const storyFirst = String(f(record, "Production_Config_Notes") || "").includes("[story-first.1]")
    ? parseStoryFirstNotes(f(record, "Production_Config_Notes")) : null;
  if (storyFirst) {
    const approvedStory = await verifiedStoryFirstProduction(env, record);
    const draft = await existingDraftForIdea(env, recordId, authorization, record);
    if (!draft) throw new HttpError(409, "Complete Script a Short and explicitly open its Production draft before promoting.");
    await ensureStoryFirstProductionMedia(env, draft, approvedStory);
  }
  const status = String(f(record, "Candidate_Status") || "").trim();
  if (status === "On Hold") throw new HttpError(409, "Restore this idea before approving and promoting it");
  if (status === "Promoted") throw new HttpError(409, "Idea is marked Promoted but its Content Item link is missing; reconcile the Airtable record before retrying");

  const title = String(f(record, "Candidate_Title") || "").trim();
  const summary = String(f(record, "Idea_Summary") || "").trim();
  if (!title) throw new HttpError(409, "Idea title is required before promotion");

  // #2647: Novel ideas are valuable before footage exists, but missing
  // source media must never bypass the I3/I4 handoff gate. Operators can
  // create/edit a Production Draft and attach media first; attaching verified
  // assets transitions the Idea into the normal photo-wait workflow.
  if (String(f(record, "Studio_Photo_Wait_Status") || "").trim() === "Needs new media") {
    throw new HttpError(409,
      "This idea needs new photos or clips before promotion. Open Add media / pre-production, attach the required assets, then continue.");
  }

  const input = cleanPromotionPayload(payload);
  const waitingAlready = String(f(record, "Studio_Photo_Wait_Status") || "").trim() === "Waiting";
  if (ideaPhotoWaitApplies(input) || waitingAlready || payload?.photo_wait === true) {
    if (!summary) {
      input.production_notes = [input.production_notes, `Summary pending: ${title}`].filter(Boolean).join("\n");
    }
    return approveIdeaAndWaitForPhotos(request, env, record, input, authorization);
  }
  if (isExplicitManualIdea(record)) throw new HttpError(409, "Manual Production requires intermediate review and approval");
  if (!summary) throw new HttpError(409, "Idea summary is required by the existing I4 promotion gate; add a summary before promoting");
  const webhook = promotionWebhookUrl(env, recordId, input);
  try {
    await fetchPromotionHandoff(env, webhook);
  } catch (error) {
    // I3/I4 can complete the side effects even when the interactive bridge returns
    // a transient 5xx. Reconcile against Airtable before surfacing a failure so
    // Studio does not leave a successfully promoted idea looking stuck.
    const reconciled = await waitForPromotionResult(env, recordId);
    if (promotionCompleted(reconciled)) {
      return respond(request, env, {
        ok: true,
        promoted: true,
        already_promoted: false,
        promotion_state: "promoted",
        recovered_after_handoff_error: true,
        handoff: "I3-to-I4-reconciled",
        message: "Promotion completed after a transient I3/I4 handoff error",
        record: mapIdea(reconciled),
      });
    }
    throw error;
  }

  const updated = await waitForPromotionResult(env, recordId);
  const promoted = promotionCompleted(updated);

  return respond(request, env, {
    ok: true,
    promoted,
    already_promoted: false,
    promotion_state: promoted ? "promoted" : "processing",
    handoff: "I3-to-I4",
    message: promoted
      ? "Idea approved through I3 and promoted through I4"
      : "Approval was accepted by I3; I4 promotion is still processing",
    record: mapIdea(updated),
  }, promoted ? 200 : 202);
}
/*__STUDIO_WORKER_END:promoteIdeaViaI3I4__*/

export async function ideaPhotoListeningSessionRoute(request, env, url, authorization) {
  let payload = {};
  try { payload = await request.json(); } catch { payload = {}; }
  const action = String(payload?.action || "").trim().toLowerCase();
  if (!["pause", "resume", "stop"].includes(action)) throw new HttpError(400, "action must be pause, resume, or stop");
  const recordId = ideaRecordIdFromPath(url);
  let idea = await loadAuthorizedIdea(env, recordId, authorization);
  if (action === "stop") {
    const draft = await existingDraftForIdea(env, recordId, authorization);
    if (draft && !productionPhotoWaitAutoOff(f(draft, "Production_Notes"))) {
      await item4UpdateRequestState(env, draft.id, {
        Production_Notes: withProductionPhotoWaitManual(f(draft, "Production_Notes")),
      });
    }
  }
  const waitStatus = String(f(idea, "Studio_Photo_Wait_Status") || "").trim();
  const notes = String(f(idea, "Production_Config_Notes") || "");
  if (promotionCompleted(idea) || waitStatus === "Not Needed") {
    return respond(request, env, {
      ok: true,
      paused: false,
      permanent: true,
      record: mapIdea(idea),
    });
  }

  const nextNotes = action === "pause"
    ? withIdeaManagePhotoPause(notes, { ttlMinutes: 30 })
    : withoutIdeaManagePhotoPause(notes);
  const stopping = action === "stop";
  if (stopping || nextNotes !== (notes || null)) {
    idea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, recordId, {
      method: "PATCH",
      body: JSON.stringify({
        fields: {
          ...(stopping ? { Studio_Photo_Wait_Status: "Not Needed" } : {}),
          Production_Config_Notes: nextNotes,
        },
        typecast: true,
      }),
    });
  }
  return respond(request, env, {
    ok: true,
    paused: action === "pause" && ideaManagePhotoPauseActive(f(idea, "Production_Config_Notes")),
    permanent: stopping || String(f(idea, "Studio_Photo_Wait_Status") || "").trim() === "Not Needed",
    record: mapIdea(idea),
  });
}
/*__STUDIO_WORKER_END:ideaPhotoListeningSessionRoute__*/

export async function lockIdeaPhotoListeningForProduction(env, idea, requestRecord) {
  // Critical path for Open Production: one small Idea update only.
  // The exact selected-photo transfer can involve watermarking, Drive and Airtable
  // calls, so it must never hold the browser request open.
  const configNotes = withoutIdeaManagePhotoPause(f(idea, "Production_Config_Notes"));
  const currentWaitStatus = String(f(idea, "Studio_Photo_Wait_Status") || "").trim();
  let updatedIdea = idea;
  if (currentWaitStatus !== "Not Needed" || configNotes !== (f(idea, "Production_Config_Notes") || null)) {
    try {
      updatedIdea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id, {
        method: "PATCH",
        body: JSON.stringify({
          fields: {
            Studio_Photo_Wait_Status: "Not Needed",
            Production_Config_Notes: configNotes,
          },
          typecast: true,
        }),
      });
    } catch (error) {
      // Opening the Production workspace is more important than this bookkeeping
      // write. Background hydration retries the lock and records the permanent
      // request-side ez-photo-wait=off guard.
      console.warn("idea photo-listener lock deferred after Production open", idea.id, error);
    }
  }
  return { idea: updatedIdea, request: requestRecord };
}
/*__STUDIO_WORKER_END:lockIdeaPhotoListeningForProduction__*/

export function ideaSelectedPhotoIds(idea) {
  return Array.isArray(f(idea, "Studio_Matched_Media_Assets"))
    ? [...new Set(f(idea, "Studio_Matched_Media_Assets")
      .map((id) => String(id || "").trim())
      .filter((id) => /^rec[A-Za-z0-9]+$/.test(id)))]
    : [];
}
/*__STUDIO_WORKER_END:ideaSelectedPhotoIds__*/

export function sameIdeaPhotoWaitSelection(requestRecord, selectedIds) {
  const existingWaitIds = item4AssetManifest(requestRecord)
    .filter((asset) => String(asset?.source || "") === "idea_photo_wait")
    .map((asset) => String(asset?.media_asset_record_id || "").trim())
    .filter((id) => /^rec[A-Za-z0-9]+$/.test(id));
  const expected = new Set(selectedIds || []);
  return existingWaitIds.length === expected.size && existingWaitIds.every((id) => expected.has(id));
}
/*__STUDIO_WORKER_END:sameIdeaPhotoWaitSelection__*/

export async function hydrateIdeaProductionAfterOpen(env, idea, requestRecord, authorization, preferredProfileId = null) {
  let currentIdea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id).catch(() => idea);
  let record = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id).catch(() => requestRecord);

  // Retry the lightweight lock if the foreground request could not persist it.
  const locked = await lockIdeaPhotoListeningForProduction(env, currentIdea, record);
  currentIdea = locked.idea;
  record = locked.request;

  // Permanent request-side guard prevents any photo-wait cron from restoring or
  // reshuffling the operator's chosen set after Production has opened.
  const requestNotes = String(f(record, "Production_Notes") || "").trim();
  const lockedNotes = withProductionPhotoWaitManual(requestNotes);
  if (lockedNotes !== requestNotes) {
    try {
      record = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, record.id, {
        method: "PATCH",
        body: JSON.stringify({
          fields: { Production_Notes: lockedNotes },
          typecast: true,
        }),
      });
    } catch (error) {
      console.warn("production photo-wait request lock deferred", record.id, error);
    }
  }

  // Transfer the exact set the operator sees in Manage Idea, but do it after the
  // workspace is already open. The comparison makes this safe to repeat.
  const selectedIds = ideaSelectedPhotoIds(currentIdea);
  if (!sameIdeaPhotoWaitSelection(record, selectedIds)) {
    try {
      const attached = await applyLibraryAssetsToProductionRequest(
        env,
        record,
        selectedIds,
        { replaceWaitAssets: true }
      );
      record = attached.record;
    } catch (error) {
      console.warn("background selected-photo handoff to Production failed", currentIdea.id, error);
    }
  }

  // Voice/profile healing is also nonessential to the initial screen open.
  try {
    record = await maybeHealDraftNarrationVoice(
      env,
      record,
      currentIdea,
      authorization,
      preferredProfileId
    );
  } catch (error) {
    console.warn("background production narration voice heal failed", record.id, error);
  }
  return record;
}
/*__STUDIO_WORKER_END:hydrateIdeaProductionAfterOpen__*/

export function queueIdeaProductionAfterOpen(ctx, env, idea, requestRecord, authorization, preferredProfileId = null) {
  const task = hydrateIdeaProductionAfterOpen(
    env,
    idea,
    requestRecord,
    authorization,
    preferredProfileId
  ).catch((error) => {
    console.warn("background Production-open hydration failed", requestRecord?.id || idea?.id, error);
  });
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(task);
  } else {
    // All HTTP entry points pass ctx; keep a nonblocking fallback for direct tests
    // and internal callers rather than regressing Open Production into a wait.
    void task;
  }
}
/*__STUDIO_WORKER_END:queueIdeaProductionAfterOpen__*/

export async function getAuthorizedIdeaRoute(request, env, url, authorization) {
  const recordId = ideaRecordIdFromPath(url);
  const record = await loadAuthorizedIdea(env, recordId, authorization);
  const mapped = (await enrichIdeaAssignedMediaKinds(env, [mapIdea(record)]))[0];
  // Read-only, exact authorized Idea progress. Never expose lease tokens or
  // treat a historical or different request's job as current Factory proof.
  if (mapped.production_mode === "automatic" && ["idea","script_a_short"].includes(mapped.production_source) && env.STUDIO_MEDIA) {
    const job = await readyProductionRead(env.STUDIO_MEDIA, recordId).catch(() => null);
    if (job?.idea_id === recordId && mapped.content_profile_links?.length === 1 &&
        job.profile_id === mapped.content_profile_links[0] &&
        (!job.production_request_id || job.production_request_id === mapped.production_request_id) &&
        (job.status !== "completed" || (job.production_request_id && job.production_request_id === mapped.production_request_id))) {
      mapped.automatic_progress = {status:job.status,stage:job.stage,produce_step:job.produce_step || null,
        updated_at:job.updated_at || null,output_count:Number(job.output_count)||0,
        admission_detail:job.last_admission_denial || null,
        handoff_sla:measureHandoffSla(ideaHandoffClock(record),job.handoff_entry,Date.now(),record.fields?.Candidate_Status==="Promoted")};
    }
  }
  return respond(request, env, { ok: true, record: mapped });
}
/*__STUDIO_WORKER_END:getAuthorizedIdeaRoute__*/

export async function approveIdeaAndWaitForPhotos(request, env, record, input, authorization) {
  const waitingAlready = String(f(record, "Studio_Photo_Wait_Status") || "").trim() === "Waiting";
  const rangeWait = String(input.carousel_slide_count_mode || "").trim() === "Target range"
    && String(input.carousel_image_mode || "").trim() !== "Make AI Generated";
  if (!ideaPhotoWaitApplies(input) && !waitingAlready && !rangeWait) {
    throw new HttpError(400, "Photo wait requires a target range and real photos, not AI-generated slides");
  }
  const now = new Date().toISOString();
  const fields = {
    Candidate_Status: "Approved",
    Approved_At: f(record, "Approved_At") || now,
    Production_Content_Type: input.content_type,
    Production_Target_Platforms: input.platforms,
    Production_Include_Voiceover: input.include_voiceover,
    Production_Include_Background_Music: input.include_background_music,
    Production_Include_Thumbnail: input.include_thumbnail,
    Production_Carousel_Image_Mode: "Manual Upload",
    Production_Carousel_Slide_Count_Mode: "Target range",
    Production_Carousel_Slide_Count_Min: input.carousel_slide_count_min,
    Production_Carousel_Slide_Count_Max: input.carousel_slide_count_max,
    Production_Carousel_Slide_Count: input.carousel_slide_count_max,
    Production_Config_Notes: input.production_notes || null,
    Voiceover_Tail_Seconds: input.voiceover_tail_seconds,
    Studio_Photo_Wait_Status: String(f(record, "Studio_Photo_Wait_Status") || "").trim() === "Ready"
      ? "Ready"
      : "Waiting",
  };
  if (!String(f(record, "Idea_Summary") || "").trim()) {
    fields.Idea_Summary = String(f(record, "Candidate_Title") || "Photo wait").trim();
  }
  const updatedIdea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, record.id, {
    method: "PATCH",
    body: JSON.stringify({ fields, typecast: true }),
  });
  const draft = await existingDraftForIdea(env, record.id, authorization)
    || await createDraftForIdea(env, updatedIdea, authorization);
  // Do not scan the full library on this request. Matching runs from cron / Match photos now.
  return respond(request, env, {
    ok: true,
    promoted: false,
    waiting: true,
    photo_wait: {
      action: "wait",
      reason: "deferred_scan",
      high_count: 0,
      selected: [],
    },
    promotion_state: "waiting_for_photos",
    handoff: "photo-wait",
    message: `Approved. Listening for at least ${input.carousel_slide_count_min} high-confidence photos in the Studio media library (will take up to ${input.carousel_slide_count_max}).`,
    record: mapIdea(updatedIdea),
    production_request: mapProductionRequest(draft),
  }, 202);
}
/*__STUDIO_WORKER_END:approveIdeaAndWaitForPhotos__*/

export function ideaPhotoWatchContentType(idea) {
  const configured = String(f(idea, "Production_Content_Type") || "").trim();
  if (IDEA_PHOTO_WAIT_TYPES.has(configured)) return configured;
  const suggested = arrayOrEmpty(f(idea, "Suggested_Format"))
    .map((value) => String(value || "").trim())
    .find((value) => IDEA_PHOTO_WAIT_TYPES.has(value));
  return suggested || "Carousel";
}
/*__STUDIO_WORKER_END:ideaPhotoWatchContentType__*/

export function ideaPhotoWatchRange(idea, contentType) {
  const storedMin = Number(f(idea, "Production_Carousel_Slide_Count_Min") || 0);
  const storedMax = Number(f(idea, "Production_Carousel_Slide_Count_Max") || 0);
  if (storedMin > 0 && storedMax >= storedMin) return { min: storedMin, max: storedMax };
  if (contentType === "Feed Post") return { min: 1, max: 4 };
  if (contentType === "Carousel") return { min: 5, max: 8 };
  return { min: 5, max: 10 };
}
/*__STUDIO_WORKER_END:ideaPhotoWatchRange__*/

export function ideaPhotoAutoListenContentType(idea) {
  // Generated media ideas listen only to Studio Media Assets already uploaded
  // by the user; this never accesses a device photo library or camera roll.
  // Story / Thread / Text / Flyer / Thumbnail map to Feed Post so I1 variety
  // still starts Listening for photos instead of staying Ready to produce.
  return ideaAutoListenContentType({
    productionContentType: f(idea, "Production_Content_Type"),
    suggestedFormats: arrayOrEmpty(f(idea, "Suggested_Format")),
  });
}
/*__STUDIO_WORKER_END:ideaPhotoAutoListenContentType__*/

export function ideaHasExplicitPhotoProductionConfig(idea) {
  return Boolean(
    String(f(idea, "Production_Content_Type") || "").trim()
    || String(f(idea, "Production_Carousel_Image_Mode") || "").trim()
    || String(f(idea, "Production_Carousel_Slide_Count_Mode") || "").trim()
    || Number(f(idea, "Production_Carousel_Slide_Count") || 0)
    || Number(f(idea, "Production_Carousel_Slide_Count_Min") || 0)
    || Number(f(idea, "Production_Carousel_Slide_Count_Max") || 0)
  );
}
/*__STUDIO_WORKER_END:ideaHasExplicitPhotoProductionConfig__*/

export async function autoListenOpenPhotoIdeas(env, { limit = 12, initializeOnly = false } = {}) {
  const candidates = await listRecords(env, env.AIRTABLE_IDEA_TABLE_ID, {
    // Query a lean shared set first; choose a tiny fair per-profile slice
    // afterwards. LIMIT 2 directly on the oldest global records starved
    // Chicago/Miami when the same older candidates repeatedly errored.
    limit: Math.min(250, Math.max(80, (Number(limit) || 2) * 40)),
    fields: ["Content_Profile", "Studio_Photo_Match_JSON", "Production_Config_Notes"],
    sortField: "Create_Date",
    // New Ideas are kicked immediately. Drain the oldest legacy unscanned
    // backlog first so a steady influx cannot starve months-old Ideas.
    sortDirection: "asc",
    // Exclude operator-configured candidates before LIMIT so old manually
    // configured rows cannot indefinitely crowd out newer unscanned Ideas.
    filterFormula: "AND({Studio_Photo_Wait_Status}=BLANK(),{Promoted_Content_Record_ID}=BLANK(),{Content Items}=BLANK(),{Production Requests}=BLANK(),{Test_Run_ID}=BLANK(),OR({Candidate_Status}='Generated',{Candidate_Status}='Sent for Review'),{Production_Content_Type}=BLANK(),{Production_Carousel_Image_Mode}=BLANK(),{Production_Carousel_Slide_Count_Mode}=BLANK(),{Production_Carousel_Slide_Count}=BLANK(),{Production_Carousel_Slide_Count_Min}=BLANK(),{Production_Carousel_Slide_Count_Max}=BLANK())",
  });

  const eligible = selectLegacyIdeaListenerCandidates(candidates, {
    limit, rotation: Math.floor(Date.now() / 60000),
  });
  if (!eligible.length) return { evaluated: candidates.length, started: 0, ready: 0 };

  const authorization = initializeOnly ? null : await resolveStudioCronAuthorization(env);
  const results = [];
  for (const idea of eligible) {
    try {
      // Re-check just before mutating: an operator may have attached selected
      // media, opened Production, or placed a hold after discovery.
      const live = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id);
      const liveStatus = String(f(live, "Candidate_Status") || "").trim();
      // Explore is an editorial-only generation choice. Never silently
      // start an asset search or production handoff before approval.
      if (exploreIdeaNeedsApproval({
        productionMode: f(live, "Studio_Production_Mode"),
        productionSource: f(live, "Studio_Production_Source"),
        sourcingMode: f(live, "Asset_Sourcing_Mode"),
        candidateStatus: liveStatus,
      })) continue;
      if (String(f(live, "Studio_Photo_Wait_Status") || "").trim()
          || liveStatus === "On Hold" || liveStatus === "Rejected"
          || liveStatus === "Promoted"
          || String(f(live, "Promoted_Content_Record_ID") || "").trim()
          || firstLinkedRecordId(f(live, "Content Items"))
          || firstLinkedRecordId(f(live, "Production Requests"))
          || ideaManagePhotoPauseActive(f(live, "Production_Config_Notes"))
          || ideaHasExplicitPhotoProductionConfig(live)) continue;
      const contentType = ideaPhotoAutoListenContentType(live);
      const range = ideaPhotoWatchRange(live, contentType);
      const updatedIdea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id, {
        method: "PATCH",
        body: JSON.stringify({
          fields: {
            Production_Content_Type: contentType,
            Production_Carousel_Image_Mode: "Manual Upload",
            Production_Carousel_Slide_Count_Mode: "Target range",
            Production_Carousel_Slide_Count_Min: range.min,
            Production_Carousel_Slide_Count_Max: range.max,
            Production_Carousel_Slide_Count: range.max,
            Studio_Photo_Wait_Status: "Waiting",
          },
          typecast: true,
        }),
      });
      // The one-minute safe backlog sweep ONLY initializes matching. The
      // existing waiting matcher performs ranking, source verification, and
      // idempotent production enqueue on its own bounded cadence.
      if (initializeOnly) {
        results.push({ action: "listening", idea_id: updatedIdea.id });
        continue;
      }
      const draft = await findDraftProductionRequestForIdea(env, idea.id)
        || await createDraftForIdea(env, updatedIdea, authorization);
      results.push(await evaluateAndMaybeAttachWaitingIdeaPhotos(env, updatedIdea, {
        authorization,
        force: false,
        productionRequest: draft,
      }));
    } catch (error) {
      console.warn("idea automatic photo listening failed", idea.id, error);
      // Persist only a class/stage, never a raw provider response. This
      // advances failed Ideas behind unattempted Ideas in the SAME city, so
      // one bad record cannot occupy that city's next recovery slot forever.
      try {
        const latest = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id);
        if (!String(f(latest, "Studio_Photo_Wait_Status") || "").trim()
          && ["Generated", "Sent for Review"].includes(String(f(latest, "Candidate_Status") || "").trim())
          && !firstLinkedRecordId(f(latest, "Production Requests"))
          && !firstLinkedRecordId(f(latest, "Content Items"))
          && !ideaManagePhotoPauseActive(f(latest, "Production_Config_Notes"))) {
          await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id, {
            method: "PATCH",
            body: JSON.stringify({ fields: {
              Studio_Photo_Match_JSON: JSON.stringify({
                evaluated_at: new Date().toISOString(),
                action: "error", reason: "listener_error",
                error_stage: "initialize_listener",
                error_name: ["TypeError", "ReferenceError", "SyntaxError", "HttpError"].includes(error?.name)
                  ? error.name : "Error",
                error_http_status: Number(error?.status || error?.statusCode || 0) || null,
              }),
            } }),
          });
        }
      } catch (diagnosticError) {
        console.warn("Idea listener failure diagnostic unavailable", idea.id, diagnosticError?.name || "Error");
      }
      results.push({ action: "error", idea_id: idea.id, error_name: error?.name || "Error" });
    }
  }
  return {
    evaluated: candidates.length,
    started: results.length,
    ready: results.filter((row) => row.action === "ready").length,
  };
}
/*__STUDIO_WORKER_END:autoListenOpenPhotoIdeas__*/

export async function watchIdeaPhotosRoute(request, env, url, authorization) {
  let payload = {};
  try { payload = await request.json(); } catch { payload = {}; }
  const recordId = ideaRecordIdFromPath(url);
  const idea = await loadAuthorizedIdea(env, recordId, authorization);
  if (promotionCompleted(idea)) throw new HttpError(409, "This idea is already in production");
  if (String(f(idea, "Candidate_Status") || "").trim() === "On Hold") {
    throw new HttpError(409, "Restore this idea before listening for photos");
  }

  const contentType = IDEA_PHOTO_WAIT_TYPES.has(String(payload?.content_type || "").trim())
    ? String(payload.content_type).trim()
    : ideaPhotoWatchContentType(idea);
  const defaults = ideaPhotoWatchRange(idea, contentType);
  const requestedMin = Number(payload?.min);
  const requestedMax = Number(payload?.max);
  const min = Number.isFinite(requestedMin) && requestedMin >= 1
    ? Math.trunc(requestedMin)
    : defaults.min;
  const maxCandidate = Number.isFinite(requestedMax) && requestedMax >= min
    ? Math.trunc(requestedMax)
    : defaults.max;
  const max = Math.max(min, maxCandidate);

  const fields = {
    Production_Content_Type: contentType,
    Production_Carousel_Image_Mode: "Manual Upload",
    Production_Carousel_Slide_Count_Mode: "Target range",
    Production_Carousel_Slide_Count_Min: min,
    Production_Carousel_Slide_Count_Max: max,
    Production_Carousel_Slide_Count: max,
    Studio_Photo_Wait_Status: "Waiting",
  };
  if (!String(f(idea, "Idea_Summary") || "").trim()) {
    fields.Idea_Summary = String(f(idea, "Candidate_Title") || "Photo-based idea").trim();
  }

  const updatedIdea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id, {
    method: "PATCH",
    body: JSON.stringify({ fields, typecast: true }),
  });
  const draft = await existingDraftForIdea(env, updatedIdea.id, authorization)
    || await createDraftForIdea(env, updatedIdea, authorization);
  const result = await evaluateAndMaybeAttachWaitingIdeaPhotos(env, updatedIdea, {
    authorization,
    force: false,
    productionRequest: draft,
  });
  return respond(request, env, {
    ok: true,
    watching: result.action !== "ready",
    photo_wait: { ...result, min, max },
    record: mapIdea(result.idea || updatedIdea),
    production_request: result.action === "ready" && result.production_request
      ? mapProductionRequest(result.production_request)
      : null,
    message: result.action === "ready"
      ? "Matching photos are ready. Open Production to set rules and approve."
      : `Studio is listening for ${min}–${max} matching photos already in the Studio media library.`,
  }, result.action === "ready" ? 200 : 202);
}
/*__STUDIO_WORKER_END:watchIdeaPhotosRoute__*/

export async function matchIdeaPhotosRoute(request, env, url, authorization) {
  let payload = {};
  try { payload = await request.json(); } catch { payload = {}; }
  const recordId = ideaRecordIdFromPath(url);
  const idea = await loadAuthorizedIdea(env, recordId, authorization);
  const waitStatus = String(f(idea, "Studio_Photo_Wait_Status") || "").trim();
  if (waitStatus !== "Waiting" && waitStatus !== "Ready") {
    throw new HttpError(409, "This idea is not listening for matching photos");
  }
  let result;
  try {
    result = await evaluateAndMaybeAttachWaitingIdeaPhotos(env, idea, {
      authorization,
      force: Boolean(payload?.force),
    });
  } catch (error) {
    console.warn("idea manual photo match failed", idea.id, error);
    // Surface a terminal diagnostic on the idea instead of leaving an
    // unscanned 0/N row with no explanation after the request fails.
    try {
      await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id, {
        method: "PATCH",
        body: JSON.stringify({ fields: { Studio_Photo_Match_JSON: JSON.stringify({
          evaluated_at: new Date().toISOString(),
          action: "error",
          reason: "manual_match_failed",
          // Operator-visible diagnostic: preserve the failing service/step
          // without persisting stacks, headers or authentication credentials.
          error_detail: String(error?.message || error || "Unexpected photo matching error")
            .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
            .slice(0, 350),
          http_status: Number(error?.status || 500),
        }) } }),
      });
    } catch (diagnosticError) {
      console.warn("idea manual match diagnostic write failed", idea.id, diagnosticError);
    }
    throw error;
  }
  return respond(request, env, {
    ok: true,
    photo_wait: result,
    record: mapIdea(result.idea || idea),
    production_request: result.production_request ? mapProductionRequest(result.production_request) : null,
  });
}
/*__STUDIO_WORKER_END:matchIdeaPhotosRoute__*/

export function ideaTimedScriptCatalogRow(row) {
  const record = row?.record || row;
  const mimeType = String(f(record, "MIME_Type") || row?.media_type || row?.mime_type || "").trim().toLowerCase();
  const video = row?.media_kind === "video" || ideaLibraryIsEligibleVideo(record) || mimeType.startsWith("video/");
  return {
    id: row?.id || record?.id,
    name: String(f(record, "Asset Name") || row?.name || "").trim(),
    location: String(f(record, "Location") || row?.location || "").trim(),
    topic: String(f(record, "Topic") || row?.topic || "").trim(),
    description: String(f(record, "Asset_Description") || row?.description || "").trim().slice(0, 180),
    score: Number(row?.score || 0) || 0,
    confidence: String(row?.confidence || "none"),
    media_kind: video ? "video" : "photo",
    media_type: mimeType || (video ? "video" : "image"),
    duration_seconds: Number(f(record, "Duration_Seconds") || row?.duration_seconds || 0) || null,
    profile_id: firstLinkedRecordId(f(record, "Content_Profile")),
  };
}
/*__STUDIO_WORKER_END:ideaTimedScriptCatalogRow__*/

export async function pulseIdeaTimedScriptWriter(env, idea, catalog, { creativeFirst = false, requiredSceneCount = null, orderedSelection = false } = {}) {
  const title = String(f(idea, "Candidate_Title") || "").trim();
  const summary = String(f(idea, "Idea_Summary") || "").trim();
  const location = String(f(idea, "Primary_Location") || f(idea, "Neighborhood_or_Area") || "").trim();
  const profileId = firstLinkedRecordId(f(idea, "Content_Profile"));
  if (!profileId || !/^rec[A-Za-z0-9]{14}$/.test(profileId))
    throw new HttpError(409, "Creative market unavailable: select a content profile before generating a script.");
  const selectedProfile = await airtableFetch(env, "tblNYg2QB0BmmVACy", profileId);
  const marketRaw = f(selectedProfile, "Market_Name");
  const market = (Array.isArray(marketRaw) ? String(marketRaw[0] || "") : String(marketRaw || "")).trim();
  if (!market) throw new HttpError(409, "Creative market unavailable: selected profile has no market.");
  let creativeGuidance = {};
  if (profileId && /^rec[A-Za-z0-9]{14}$/.test(profileId)) {
    // Global and profile directions are read from Supabase only. A profile
    // whose brand cannot be matched uniquely gets no other owner's text.
    try {
      const [global, setting] = await Promise.all([
        loadOwnerGenerationForProfile(env, profileId),
        studioSettingsByName(env, creativeSettingName(profileId)),
      ]);
      creativeGuidance = {
        ...parseCreativeGuidance(f(setting, "Setting_Value")),
        owner_global_direction: global.prompt || "",
      };
      // Python prompt construction applies owner_global_direction before the
      // profile-wide and narration-specific layers; do not concatenate twice.
    } catch (error) {
      console.warn("Supabase generation guidance read failed; using script defaults", profileId, error);
    }
  }
  const compact = (catalog || []).map((row) => ({
    id: row.id,
    name: row.name,
    location: row.location || "",
    topic: row.topic || "",
    description: row.description || "",
    media_kind: row.media_kind || "photo",
    media_type: row.media_type || null,
    duration_seconds: Number(row.duration_seconds || 0) || null,
  }));
  try {
    const { response, payload } = await item4PulsePipelineStage(env, "its1", {
      source: creativeFirst ? "studio-story-first-creative" : "studio-idea-timed-script",
      title,
      summary: orderedSelection ? summary + "\nUse each confirmed photo in exactly this scene order (one scene per ID): " + compact.map(row => row.id).join(", ") + ". Do not reorder or substitute photos." : summary,
      location,
      market,
      catalog: creativeFirst ? [] : compact,
      creative_guidance: creativeGuidance,
      creative_first: creativeFirst === true,
      required_scene_count: Number.isInteger(requiredSceneCount) ? requiredSceneCount : null,
    }, "ITS1");
    if (response.ok && payload?.status === "ok") {
      const scenes = payload?.details?.run?.scenes || payload?.details?.themes?.scenes;
      const parsed = scenesFromModelPayload({ scenes }, creativeFirst ? [] : catalog);
      if (parsed.length >= 2 && (!requiredSceneCount || parsed.length === requiredSceneCount)) {
        if(orderedSelection&&requiredSceneCount&&!creativeFirst){
          const verified=exactSelectedPhotoScenes(parsed,catalog,{brief:summary||title});
          if(verified.length===requiredSceneCount)return {source:"its1",scenes:verified};
          console.warn("ITS1 exact selected-photo scene identity rejected",idea?.id);
          return {source:"failed",scenes:[]};
        }
        const contentErrors = storyboardSceneContentErrors(parsed, { brief: summary || title });
        if (!contentErrors.length) return { source: "its1", scenes: parsed };
        console.warn("ITS1 storyboard scene content rejected", idea?.id, contentErrors.slice(0, 3));
      }
    }
  } catch (error) {
    console.warn("ITS1 idea timed script pulse failed", idea?.id, error);
  }
  // Story-first authoring must never fall through to SAI1 slide themes or the
  // prompt-embedding proposal fallback. Those paths put planning text into
  // Required Visual / Voiceover.
  if (creativeFirst || requiredSceneCount) {
    // A generic fallback cannot satisfy an operator-specified exact scene count.
    return { source: "failed", scenes: [] };
  }
  try {
    const covered = compact.map((row, index) => `${index + 1}. ${row.name}${row.location ? ` — ${row.location}` : ""}`).join("\n");
    const { response, payload } = await item4PulsePipelineStage(env, "sai1", {
      source: "studio-idea-timed-script",
      title,
      market,
      covered_text: covered || "(none)",
      needed: 0,
      total: compact.length,
      creative_guidance: creativeGuidance,
    }, "SAI1");
    if (response.ok) {
      const themes = payload?.details?.themes || payload?.details?.run?.themes || {};
      const parsed = scenesFromModelPayload(themes, catalog);
      if (parsed.length >= 2) return { source: "sai1", scenes: parsed };
    }
  } catch (error) {
    console.warn("SAI1 idea timed script fallback failed", idea?.id, error);
  }
  return {
    source: "fallback",
    scenes: fallbackScenesFromStills({ title, summary, location }, catalog),
  };
}
/*__STUDIO_WORKER_END:pulseIdeaTimedScriptWriter__*/

export function scriptedShortUnassignedMessage(timeline) {
  const count = unassignedSuggestionCount(timeline);
  if (!count) return "";
  const sceneNumbers = (timeline?.segments || [])
    .map((segment, index) => !String(segment?.asset_id || segment?.media_asset_id || "").trim() ? index + 1 : null)
    .filter(Boolean);
  const sceneLabel = sceneNumbers.length === 1 ? `scene ${sceneNumbers[0]}` : `scenes ${sceneNumbers.join(", ")}`;
  return `Assign media to ${sceneLabel} in Rendering before Approve, or use “Match stills in order.” Relevant media may be reused when there are more scenes than assets. This does not publish.`;
}
/*__STUDIO_WORKER_END:scriptedShortUnassignedMessage__*/

export async function proposeScriptedShortRoute(request, env, authorization, url = null) {
  let payload = {};
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }
  let creativeBrief = "";
  try { creativeBrief = normalizeScriptedShortBrief(payload?.prompt); }
  catch (error) { throw new HttpError(400, error?.message || "Creative brief is too long"); }
  const prompt = creativeBrief.replace(/\s+/g, " ").trim();
  if (prompt.length < 3) throw new HttpError(400, "Describe the short in a sentence.");
  const assetPolicy = parseScriptedShortAssetPolicy(prompt);
  const creativeFirst = payload?.creative_first === true;
  const sceneDirections = scriptedShortSceneDirections(creativeBrief);
  if (sceneDirections.explicit_count && sceneDirections.header_count >= 2 &&
      sceneDirections.header_count !== sceneDirections.explicit_count) {
    throw new HttpError(409, "The brief requests " + sceneDirections.explicit_count +
      " scenes, but provides " + sceneDirections.header_count +
      " numbered scene headings. Correct the conflicting instructions before proposing.");
  }
  const directedScenes = creativeFirst ? scriptedShortDirectedScenes(creativeBrief) : null;
  const synthetic = {
    id: "scripted-short-proposal",
    fields: {
      Candidate_Title: prompt.slice(0, 160),
      // Writer receives the full, line-preserving human brief (up to 5,000).
      // Flattening/truncating it loses Scene 4+ and breaks numbered VO blocks.
      Idea_Summary: creativeBrief,
      ...(assetPolicy.subject ? { Primary_Location: assetPolicy.subject } : {}),
    },
  };
  const profile = await resolveWorkingContentProfile(env, authorization, requestedProfileId(url, payload));
  if (profile?.id) synthetic.fields.Content_Profile = [profile.id];
  // The active Studio profile must also drive the writer market, never default to Chicago.
  const profileMarket = String(f(profile, "Market_Name") || "").trim();
  if (profileMarket) synthetic.fields.Market_Name = profileMarket;
  // Only the legacy proposal path queries inventory before writing. Story-first
  // authors creative scenes against an EMPTY catalog; the browser searches each
  // finished scene afterward without changing required visuals or narration.
  let catalog = [];
  if (!creativeFirst) {
    try {
      catalog.push(...(await rankStillsForIdeaPhotoWait(env, synthetic)).map(ideaTimedScriptCatalogRow));
    } catch (error) { console.warn("scripted short library rank failed", error); }
    try {
      catalog.push(...(await rankVideosForScriptedShortProposal(env, synthetic)).map(ideaTimedScriptCatalogRow));
    } catch (error) { console.warn("scripted short video discovery failed", error); }
  }
  const seen = new Set();
  catalog = catalog.filter((row) => {
    if (!row.id || seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
  // Required uploaded-location instructions are hard constraints. A file ID
  // alone is not a valid scene match; unscoped assets need place evidence.
  catalog = catalog.filter((row) => libraryAssetSatisfiesPolicy(row, assetPolicy, profile?.id));
  if (!creativeFirst && assetPolicy.required && !catalog.length) {
    throw new HttpError(409, "No verified " + assetPolicy.location +
      " assets were found in this profile's library. Check asset names, location tags and profile assignments. Unrelated assets will not be substituted.");
  }
  const picked = pickTimelineCatalog(catalog);
  const selectedIds = new Set(picked.selected.map((row) => row.id));
  const pool = [
    ...picked.selected,
    ...picked.catalog.filter((row) => !selectedIds.has(row.id) && (row.media_kind !== "video" || timelineCatalogIsRelevantVideo(row))),
  ];
  let source = directedScenes ? "explicit-scene-directions" : "fallback";
  let scenes = directedScenes || [];
  // A named all-clips list plus exact voiceover is executable direction, not
  // an AI suggestion. Preserve every clip and every word, even if the writer
  // proposes a shorter story.
  try {
    const exact = creativeFirst ? null : scriptedShortExactScenes(creativeBrief, pool);
    if (exact) {
      source = "exact-brief";
      scenes = exact;
    }
  } catch (error) {
    throw new HttpError(409, error.message || "Required clips are unavailable.");
  }
  if (source !== "exact-brief" && source !== "explicit-scene-directions") {
    try {
      // Story is authored against an empty inventory. Matching is a SECOND step.
      const writer = await pulseIdeaTimedScriptWriter(env, synthetic, creativeFirst ? [] : pool, {
        creativeFirst,
        requiredSceneCount: sceneDirections.requested_count,
      });
      source = writer.source && writer.source !== "fallback" && writer.source !== "failed"
        ? writer.source : (creativeFirst ? "failed" : "fallback");
      const authoredScenes = (writer.scenes || []).map((scene) => ({
        voiceover_text: scene.voiceover_text,
        suggested_visual: scene.suggested_visual,
      }));
      scenes = creativeFirst ? authoredScenes : assignOwnedScenes(authoredScenes, pool);
      if (!creativeFirst) scenes = ensureRelevantVideoScene(scenes, pool);
    } catch (error) {
      console.warn("scripted short writer failed", error);
    }
    if (!scriptedShortProposalReady(buildTimelineFromScenes(scenes))) {
      // Creative-first must fail closed. Embedding the conversational brief into
      // Required Visual / Voiceover is the defect that made storyboards unusable.
      if (creativeFirst) {
        throw new HttpError(502,
          "Studio could not write a valid storyboard from that brief. The writer could not produce exactly " + (sceneDirections.requested_count || "the required number of") +
          " valid, distinct scenes after a bounded retry. Your original brief is unchanged; retry Propose.");
      }
      if (sceneDirections.requested_count) {
        throw new HttpError(502,
          "Studio could not write a valid storyboard from that brief. The writer could not produce exactly " +
          sceneDirections.requested_count + " valid, distinct scenes after a bounded retry. Your original brief is unchanged; retry Propose.");
      }
      source = "fallback";
      scenes = assignOwnedScenes(fallbackProposalScenes(prompt, pool), pool);
      scenes = ensureRelevantVideoScene(scenes, pool);
    }
  }
  // The original numbered storyboard is creative authority. Where a complete
  // set of per-scene directions exists, overwrite AI narration/visual drift
  // without inventing assets or accepting a reduced scene count.
  if (creativeFirst && sceneDirections.requested_count && scenes.length === sceneDirections.requested_count) {
    if (sceneDirections.voiceovers?.every(Boolean) || sceneDirections.visuals?.every(Boolean)) {
      scenes = scenes.map((scene, index) => ({
        ...scene,
        ...(sceneDirections.voiceovers?.every(Boolean) ? { voiceover_text: sceneDirections.voiceovers[index] } : {}),
        ...(sceneDirections.visuals?.every(Boolean) ? { suggested_visual: sceneDirections.visuals[index] } : {}),
      }));
    }
  }
  // Independent Quality Agent guard: repair only from the eligible catalog,
  // otherwise mark a scene as missing rather than reporting a false match.
  const recovery = recoverScriptedShortAssets(buildTimelineFromScenes(scenes), pool, assetPolicy, profile?.id);
  const timeline = scriptedShortApplySceneDirections(creativeBrief,
    scriptedShortHonorDuration(buildTimelineFromScenes(recovery.timeline.segments), creativeBrief));
  if (creativeFirst) {
    // A library candidate is NOT a confirmed match. Preserve the author-required visual.
    const candidatePool = pool.filter(row => row.confidence === "high" || row.confidence === "medium");
    const usedCandidateIds = new Set();
    timeline.segments = timeline.segments.map((segment) => {
      const tokens = new Set(String(segment.suggested_visual || "").toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length >= 5));
      const match = candidatePool.find(row => !usedCandidateIds.has(row.id) &&
        String(row.name || "").toLowerCase().split(/[^a-z0-9]+/).some(t => tokens.has(t) && t.length >= 5));
      if (match) usedCandidateIds.add(match.id);
      return { ...segment, asset_id: "", shot_status: "suggestion", candidate_asset_id: match?.id || null };
    });
  }
  const constraints = scriptedShortCheckBriefRequirements(creativeBrief, timeline, pool);
  // A named uploaded clip cannot be demanded from an empty library at creative
  // authoring time; exact narration and duration requirements still apply.
  const blockingConstraints = creativeFirst
    ? constraints.errors.filter(error => !/required uploaded clip/i.test(error))
    : constraints.errors;
  if (blockingConstraints.length) throw new HttpError(409, blockingConstraints.join(" "));
  const assetValidation = validateScriptedShortAssets(timeline, pool, assetPolicy, profile?.id);
  if (!assetValidation.ok) {
    throw new HttpError(409, "Quality Agent blocked a mismatched library asset. No proposal was accepted.");
  }
  if (!scriptedShortProposalReady(timeline)) {
    throw new HttpError(502, "Studio could not write a scripted short from that prompt.");
  }
  if (creativeFirst) {
    try {
      // Numbered storyboards already contain each scene's text in the brief.
      // Overlap checks use the brief only for freeform / AI-authored proposes.
      assertStoryboardSceneContent(timeline.segments, {
        brief: source === "explicit-scene-directions" ? "" : creativeBrief,
      });
    } catch (error) {
      throw new HttpError(422, error?.message
        || "Storyboard fields contained planning text instead of scene visuals and narration.");
    }
  }
  const owned = assetValidation.verified;
  const suggestions = assetValidation.unassigned;
  const producerPlan = buildScriptedShortProducerPlan({
    brief: creativeBrief,
    timeline,
    catalog: pool,
    assetPolicy,
    profileId: profile?.id,
    profileName: profileMarket,
  });
  return respond(request, env, {
    ok: true,
    source,
    creative_first: creativeFirst,
    prompt,
    creative_brief: creativeBrief,
    markdown: formatTimedScriptMarkdown(timeline),
    timeline,
    duration_seconds: timeline.duration_seconds,
    scene_count: timeline.segments.length,
    suggested_title: scriptedShortPublishableTitle(creativeBrief, timeline, profileMarket),
    owned_count: owned,
    suggestion_count: suggestions,
    asset_policy: assetPolicy,
    asset_validation: { ...assetValidation, recovered_count: recovery.recovered, unresolved_count: recovery.unresolved },
    producer_plan: producerPlan,
    message: creativeFirst
      ? `${timeline.segments.length} story-first scenes. Library candidates are only suggestions; choose AI, capture or confirm a valid match before rendering. Save the idea to keep it across sessions.`
      : suggestions
      ? `${timeline.segments.length} scenes. ${owned} verified library matches. ${suggestions} still need an appropriate photo. ${assetPolicy.required ? "Only " + assetPolicy.location + " images are allowed. " : ""}Estimated times are hints. The recorded voiceover sets the real length.`
      : `${timeline.segments.length} scenes, all verified against ${assetPolicy.required ? assetPolicy.location : "the selected profile"} and matched to library files. Estimated times are hints. The recorded voiceover sets the real length.`,
  });
}
/*__STUDIO_WORKER_END:proposeScriptedShortRoute__*/

export async function reviseScriptedShortRoute(request, env, authorization, url = null) {
  let payload;
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }
  let creativeBrief, directive;
  try {
    creativeBrief = normalizeScriptedShortBrief(payload?.creative_brief || payload?.prompt);
    directive = parseScriptedShortFeedback(payload?.feedback, payload?.timeline);
  } catch (error) {
    throw new HttpError(400, error?.message || "Invalid proposal feedback");
  }
  if (creativeBrief.length < 3 || !scriptedShortProposalReady(payload?.timeline)) {
    throw new HttpError(400, "Submit and review a complete Script a Short proposal before revising.");
  }
  const profile = await resolveWorkingContentProfile(env, authorization, requestedProfileId(url, payload));
  const policy = parseScriptedShortAssetPolicy(creativeBrief);
  const profileMarket = String(f(profile, "Market_Name") || "").trim();
  const operations = Array.isArray(directive.actions) ? directive.actions : [directive];
  const uniqueClips = [...new Set(operations.filter(x=>x.action==="replace").map(x=>x.asset_name))];
  if (uniqueClips.length > 12) throw new HttpError(400,"Replace at most twelve clips in one revision.");
  const clips = new Map();
  // Every title is resolved against authoritative Airtable, exactly and in the selected profile.
  // Never accept file metadata or an identity asserted by the browser.
  for (const name of uniqueClips) {
    const formula = libraryAssetNameFindFormula(name);
    const table = env.AIRTABLE_MEDIA_TABLE_ID || ITEM4_MEDIA_ASSET_TABLE;
    let offset = "", all = [];
    for (let page = 0; page < 3; page++) {
      const params = new URLSearchParams({ filterByFormula: formula, pageSize: "100" });
      if (offset) params.set("offset", offset);
      const response = await airtableFetch(env, table, "?" + params.toString());
      all.push(...(Array.isArray(response?.records) ? response.records : []));
      offset = String(response?.offset || "");
      if (!offset) break;
    }
    if (offset) throw new HttpError(409, "Too many matching library files. Rename the clip uniquely, then try again.");
    try { clips.set(name, chooseScriptedShortLibraryClip(all, name, profile.id)); }
    catch (error) { throw new HttpError(409, error.message); }
  }
  const authorized = operations.map(op=>op.action==="replace" ? {...op,clip:clips.get(op.asset_name)} : op);
  let updated;
  try { updated = applyScriptedShortFeedback(payload.timeline, {actions:authorized}); }
  catch (error) { throw new HttpError(400, error.message); }
  const timeline = buildTimelineFromScenes(updated.segments);
  if (!scriptedShortProposalReady(timeline)) {
    throw new HttpError(409, "This change would make an invalid storyboard. Keep at least five scenes.");
  }
  // Check ALL surviving scene media, not only the newly replaced clips.
  const ids = [...new Set(timeline.segments.map(row=>String(row.asset_id||"").trim()).filter(Boolean))];
  if (ids.some(id=>!/^rec[A-Za-z0-9]+$/.test(id))) {
    throw new HttpError(409, "A scene references an invalid library record. Please propose again.");
  }
  const records = await Promise.all(ids.map(id=>airtableFetch(env,env.AIRTABLE_MEDIA_TABLE_ID||ITEM4_MEDIA_ASSET_TABLE,id)));
  const catalog = records.map(ideaTimedScriptCatalogRow);
  const validation = validateScriptedShortAssets(timeline,catalog,policy,profile.id);
  if (!validation.ok) {
    throw new HttpError(409, "Quality Agent blocked missing, wrong-profile or wrong-location media. No revisions were applied.");
  }
  const plan = buildScriptedShortProducerPlan({
    brief:creativeBrief,timeline,catalog,assetPolicy:policy,
    profileId:profile.id,profileName:profileMarket,
  });
  const summary = authorized.map(op=>{
    if (op.action==="replace") return "Replaced slide "+op.scene+" with '"+op.clip.name+"'";
    if (op.action==="remove") return "Removed slide "+op.scene;
    if (op.action==="move") return "Moved slide "+op.scene+" "+op.position+" slide "+op.target_scene;
    if (op.action==="narration") return "Updated narration on slide "+op.scene;
    return "Adjusted duration on slide "+op.scene;
  });
  const publicOperations = authorized.map(({clip,...op})=>({
    ...op,...(clip?{asset_id:clip.id,asset_name:clip.name}:{}),
  }));
  return respond(request,env,{
    ok:true,source:"proposal-feedback",prompt:creativeBrief.replace(/\s+/g," "),
    creative_brief:creativeBrief,timeline,markdown:formatTimedScriptMarkdown(timeline),
    duration_seconds:timeline.duration_seconds,scene_count:timeline.segments.length,
    owned_count:validation.verified,suggestion_count:validation.unassigned,
    asset_policy:policy,asset_validation:validation,producer_plan:plan,
    revision:{... (publicOperations.length===1?publicOperations[0]:{}),actions:publicOperations},
    message:summary.join("; ")+". Review the updated proposal before Accept.",
  });
}
/*__STUDIO_WORKER_END:reviseScriptedShortRoute__*/

export async function acceptScriptedShortRoute(request, env, authorization, ctx = null, url = null) {
  let payload = {};
  try { payload = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }
  let creativeBrief = "";
  try { creativeBrief = normalizeScriptedShortBrief(payload?.creative_brief || payload?.prompt); }
  catch (error) { throw new HttpError(400, error?.message || "Creative brief is too long"); }
  const prompt = creativeBrief.replace(/\s+/g, " ").trim();
  if (prompt.length < 3) throw new HttpError(400, "Describe the short in a sentence.");
  const incoming = payload?.timeline;
  if (!scriptedShortProposalReady(incoming)) {
    throw new HttpError(400, "Accept needs the proposal timeline.");
  }
  const timeline = scriptedShortHonorDuration(buildTimelineFromScenes(incoming.segments), creativeBrief);
  const profile = await resolveWorkingContentProfile(env, authorization, requestedProfileId(url, payload));
  // Validate against authoritative Airtable media before any draft is created.
  // This prevents edited or stale proposals bypassing the Quality Agent.
  const acceptPolicy = parseScriptedShortAssetPolicy(prompt);
  const selectedMediaIds = [...new Set(timeline.segments.map((segment) =>
    String(segment?.asset_id || "").trim()).filter(Boolean))];
  if (acceptPolicy.required && !selectedMediaIds.length) {
    throw new HttpError(409, "This proposal requires uploaded location-specific images, but none are selected. Propose again after reviewing the library.");
  }
  let authoritativeCatalog = [];
  if (selectedMediaIds.length) {
    const mediaRows = await Promise.all(selectedMediaIds.map((id) => {
      if (!/^rec[A-Za-z0-9]+$/.test(id)) {
        throw new HttpError(409, "Invalid or stale proposal asset ID. Propose again.");
      }
      return airtableFetch(env, env.AIRTABLE_MEDIA_TABLE_ID || ITEM4_MEDIA_ASSET_TABLE, id);
    }));
    authoritativeCatalog = mediaRows.map(ideaTimedScriptCatalogRow);
    const constraints = scriptedShortCheckBriefRequirements(creativeBrief, timeline, authoritativeCatalog);
    if (!constraints.ok) throw new HttpError(409, constraints.errors.join(" "));
    const qa = validateScriptedShortAssets(timeline, authoritativeCatalog, acceptPolicy, profile?.id);
    if (!qa.ok) {
      throw new HttpError(409, "Quality Agent blocked a missing, wrong-profile, or wrong-location library asset. Propose again to repair the assignments.");
    }
  }
  // Also block a zero-asset proposal whenever the brief specified footage or VO.
  if (!selectedMediaIds.length) {
    const constraints = scriptedShortCheckBriefRequirements(creativeBrief, timeline, []);
    if (!constraints.ok) throw new HttpError(409, constraints.errors.join(" "));
  }
  // The prompt is creative direction. Persist a concise title based on the
  // actual narration; preserve the full instructions in Idea_Summary.
  const profileMarket = String(f(profile, "Market_Name") || "").trim();
  let producerPlan = buildScriptedShortProducerPlan({
    brief: creativeBrief,
    timeline,
    catalog: authoritativeCatalog,
    assetPolicy: acceptPolicy,
    profileId: profile?.id,
    profileName: profileMarket,
  });
  const title = scriptedShortPublishableTitle(creativeBrief, timeline, profileMarket);
  const explicitTitle = scriptedShortExplicitTitle(creativeBrief);
  const idea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, "", {
    method: "POST",
    body: JSON.stringify({
      fields: {
        Candidate_Title: title,
        Idea_Summary: creativeBrief,
        Candidate_Status: "Approved",
        ...newIdeaProductionCapture(env, "script_a_short"),
        Batch_Date: new Date().toISOString().slice(0, 10),
        Content_Profile: [profile.id],
        Production_Content_Type: "Vertical Short Video",
        Production_Include_Voiceover: "Yes",
        Production_Include_Background_Music: "Yes",
        Production_Include_Thumbnail: "Yes",
        Production_Video_Clip_Count: timeline.segments.length,
        Suggested_Platforms: producerPlan.target_platforms,
        Production_Target_Platforms: producerPlan.target_platforms,
      },
      typecast: true,
    }),
  });
  let requestRecord = await createDraftForIdea(env, idea, authorization, null, { preferredProfileId: profile.id });
  const mediaIds = [...new Set(timeline.segments
    .map((segment) => String(segment.asset_id || "").trim())
    .filter((id) => /^rec[A-Za-z0-9]+$/.test(id)))];
  if (mediaIds.length) {
    const attached = await applyLibraryAssetsToProductionRequest(env, requestRecord, mediaIds, {
      replaceWaitAssets: true,
      allowManagePaused: true,
      replaceAll: true,
      allowVideo: true,
    });
    requestRecord = attached.record;
    const orderedAssets = item4AssetManifest(requestRecord)
      .slice()
      .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    const byMedia = new Map(orderedAssets.map((asset) => [String(asset?.media_asset_record_id || "").trim(), asset]));
    timeline.segments.forEach((segment) => {
      const matched = byMedia.get(String(segment.asset_id || "").trim());
      if (matched?.id) {
        segment.asset_id = String(matched.id);
        segment.shot_status = "owned";
      } else {
        segment.asset_id = "";
        segment.shot_status = "suggestion";
      }
    });
    producerPlan = bindScriptedShortPlanToProductionAssets(producerPlan, orderedAssets);
  } else {
    timeline.segments.forEach((segment) => {
      segment.asset_id = "";
      segment.shot_status = "suggestion";
    });
  }
  const script = exactVoiceoverText(timeline);
  const notes = withProductionPhotoWaitManual(mergeTimedScriptNotes("", timeline));
  const feedbackLines = (Array.isArray(payload?.proposal_feedback) ? payload.proposal_feedback : [])
    .slice(-5).map(line => String(line || "").trim().slice(0, 220)).filter(Boolean);
  const feedbackAudit = feedbackLines.length ? `\n[proposal-feedback]\n${feedbackLines.join("\n")}\n[/proposal-feedback]` : "";
  const stampedNotes = `${notes}\n${serializeScriptedShortProducerPlan(producerPlan)}${feedbackAudit}\nidea-vo-timeline=1\nscripted-short=proposal`.trim();
  if (stampedNotes.length > 10000) {
    throw new HttpError(409, "The detailed Producer Plan is too large to save safely. Shorten the brief or scene count, then propose again.");
  }
  const duration = Math.max(5, Math.round(Number(timeline.duration_seconds) || 0));
  const missing = unassignedSuggestionCount(timeline);
  const scriptedMusicId = pickAutonomousMusicAssetId(
    mapOperationsProfile(profile).autonomous_music_asset_ids,
    AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID,
  );
  requestRecord = await item4UpdateRequestState(env, requestRecord.id, {
    Master_Content_Type: "Vertical Short Video",
    Voiceover_Mode: "Yes",
    Background_Music_Mode: "Yes",
    Thumbnail_Mode: "Yes",
    Selected_Music_Asset: [scriptedMusicId],
    Script_Mode: "Force exact",
    Requested_Script: script,
    Title_Mode: explicitTitle ? "Force exact" : "AI decides",
    Requested_Title: title,
    Video_Duration_Seconds: duration,
    Voiceover_Tail_Seconds: 0,
    Video_Clip_Count_Mode: "Exact",
    Video_Clip_Count_Exact: timeline.segments.length,
    Carousel_Image_Mode: "Manual Upload",
    Production_Notes: stampedNotes.slice(0, 10000),
    Request_Status: "Draft",
    Studio_Item4_State: "Draft",
  });
  // A human-specified title has higher authority than generated settings.
  // Verify Airtable retained the lock before allowing platform output fanout.
  if (explicitTitle) {
    requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id);
    if (String(f(requestRecord, "Title_Mode") || "").trim() !== "Force exact" ||
        String(f(requestRecord, "Requested_Title") || "").trim() !== explicitTitle) {
      throw new HttpError(409, "Exact short title was not saved; production was stopped before output creation.");
    }
  }
  try {
    const planCall = studioInternalJsonRequest(`/api/production-requests/${requestRecord.id}/plan`, {
      platforms: producerPlan.target_platforms,
      overrides: autonomousPlanOverrides("Vertical Short Video"),
      extras: autonomousPlanExtras().filter((extra) => producerPlan.target_platforms.includes(extra.platform)),
      package: "video",
      skip_fbs1_guard: true,
    });
    await buildItem4OutputPlan(planCall.request, env, planCall.url, authorization);
    requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id);
  } catch (error) {
    console.warn("scripted short plan failed", requestRecord.id, error);
  }
  if (!missing && String(f(requestRecord, "Studio_Output_Plan_Status") || "").trim() === "Ready") {
    try {
      const variantsCall = studioInternalJsonRequest(`/api/production-requests/${requestRecord.id}/variants`, {});
      await prepareItem4Variants(variantsCall.request, env, variantsCall.url, authorization, ctx);
      requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id);
    } catch (error) {
      console.warn("scripted short variant prepare failed", requestRecord.id, error);
    }
  }
  requestRecord = await item4UpdateRequestState(env, requestRecord.id, {
    Request_Status: "Draft",
    Studio_Item4_State: String(f(requestRecord, "Studio_Output_Plan_Status") || "").trim() === "Ready" ? "Plan Ready" : "Draft",
  });
  return respond(request, env, {
    ok: true,
    suggestion_count: missing,
    scene_count: timeline.segments.length,
    creative_brief: creativeBrief,
    producer_plan: producerPlan,
    record: mapIdea(idea),
    production_request: mapProductionRequest(requestRecord),
    message: missing
      ? `Draft saved. ${missing} scene${missing === 1 ? "" : "s"} still need a photo. Attach those stills, then Approve. Estimated times are hints. This does not publish.`
      : "Draft saved with the six short outputs, default voice, and default music. Approve on Production when you are ready. This does not publish.",
  }, 201);
}
/*__STUDIO_WORKER_END:acceptScriptedShortRoute__*/

export function feedPostNotesWithoutTimeline(notes) {
  return String(notes || "")
    .replace(/(?:^|\n)\[timed-script\]\s*[^\n]*/g, "")
    .replace(/\n?idea-vo-timeline=\S+/g, "")
    .trim();
}
/*__STUDIO_WORKER_END:feedPostNotesWithoutTimeline__*/

export async function acceptSingleImageFeedPost(request, env, idea, mediaId, authorization, ctx) {
  return acceptStillsIdeaPackage(request, env, idea, [mediaId], authorization, ctx);
}
/*__STUDIO_WORKER_END:acceptSingleImageFeedPost__*/

export async function acceptStillsIdeaPackage(request, env, idea, mediaIds, authorization, ctx) {
  const ids = normalizeIdeaLibraryAssetIds(mediaIds);
  if (!ids.length) {
    throw new HttpError(409, "Attach at least one library photo before accepting this stills idea.");
  }
  const single = ids.length === 1;
  const masterType = single ? "Feed Post" : "Photo Set";
  let requestRecord = await existingDraftForIdea(env, idea.id, authorization)
    || await findDraftProductionRequestForIdea(env, idea.id)
    || await createDraftForIdea(env, idea, authorization);
  const attached = await applyLibraryAssetsToProductionRequest(env, requestRecord, ids, {
    replaceWaitAssets: true,
    allowManagePaused: true,
    replaceAll: true,
  });
  requestRecord = attached.record;
  const notes = feedPostNotesWithoutTimeline(f(requestRecord, "Production_Notes"));
  const stampedNotes = /ez-package=slides/i.test(notes) ? notes : `${notes}\nez-package=slides`.trim();
  requestRecord = await item4UpdateRequestState(env, requestRecord.id, {
    Master_Content_Type: masterType,
    Voiceover_Mode: "No",
    Background_Music_Mode: "No",
    Thumbnail_Mode: "No",
    Script_Mode: "AI decides",
    Requested_Script: null,
    Voiceover_Tail_Seconds: 0,
    Video_Clip_Count_Mode: "Exact",
    Video_Clip_Count_Exact: single ? 1 : null,
    Carousel_Image_Mode: "Manual Upload",
    Carousel_Slide_Count_Mode: "Exact",
    Carousel_Slide_Count_Exact: ids.length,
    Production_Notes: stampedNotes.slice(0, 10000),
  });

  if (String(f(requestRecord, "Studio_Output_Plan_Status") || "").trim() !== "Ready") {
    try {
      const planCall = studioInternalJsonRequest(`/api/production-requests/${requestRecord.id}/plan`, {
        platforms: ["Instagram", "Facebook", "TikTok"],
        package: "slides",
        skip_fbs1_guard: true,
      });
      await buildItem4OutputPlan(planCall.request, env, planCall.url, authorization);
      requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id);
    } catch (error) {
      console.warn("stills idea package plan failed", requestRecord.id, error);
    }
  }

  let variantStatus = String(f(requestRecord, "Studio_Variant_Status") || "").trim();
  if (variantStatus !== "Ready" && variantStatus !== "Not Needed" && ctx?.waitUntil) {
    ctx.waitUntil((async () => {
      try {
        let current = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id);
        let reconciled = await item4ReconcileVariants(env, current.id, current).catch(() => null);
        if (reconciled?.record) current = reconciled.record;
        const queued = Array.isArray(reconciled?.queue_rows) && reconciled.queue_rows.length;
        if (!autonomousPlanVariantsReady(current, reconciled) && !queued) {
          const variantsCall = studioInternalJsonRequest(`/api/production-requests/${current.id}/variants`, {});
          await prepareItem4Variants(variantsCall.request, env, variantsCall.url, authorization, ctx);
        }
      } catch (error) {
        console.warn("stills idea package variant prepare failed", requestRecord.id, error);
      }
    })());
  }

  const assetsCount = item4AssetManifest(requestRecord).length;
  const planReady = String(f(requestRecord, "Studio_Output_Plan_Status") || "").trim() === "Ready";
  variantStatus = String(f(requestRecord, "Studio_Variant_Status") || "").trim();
  const variantsReady = variantStatus === "Ready"
    || variantStatus === "Not Needed"
    || autonomousPlanVariantsReady(requestRecord);
  const readyForApproval = assetsCount >= 1 && planReady && variantsReady;
  requestRecord = await item4UpdateRequestState(env, requestRecord.id, {
    Request_Status: "Ready",
    Studio_Master_Asset_Status: assetsCount >= 1 ? "Ready" : (f(requestRecord, "Studio_Master_Asset_Status") || "None"),
    Studio_Item4_State: planReady ? "Plan Ready" : "Assets Ready",
  });

  const ideaNotes = mergeIdeaProductionNotes(f(idea, "Production_Config_Notes"), undefined, ids);
  idea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id, {
    method: "PATCH",
    body: JSON.stringify({
      fields: {
        Production_Content_Type: masterType,
        Production_Include_Voiceover: "No",
        Production_Include_Background_Music: "No",
        Production_Include_Thumbnail: "No",
        Production_Carousel_Image_Mode: "Manual Upload",
        Production_Carousel_Slide_Count: ids.length,
        Studio_Matched_Media_Assets: ids,
        Studio_Photo_Wait_Status: "Not Needed",
        Production_Config_Notes: ideaNotes,
        Candidate_Status: String(f(idea, "Candidate_Status") || "").trim() === "On Hold"
          ? "On Hold"
          : "Approved",
      },
      typecast: true,
    }),
  });

  const message = readyForApproval
    ? (single
      ? "The one photo is on a feed post and ready for Production Approve. No voiceover. This does not publish."
      : `${ids.length} photos are on a stills package and ready for Production Approve. No voiceover. This does not publish.`)
    : (single
      ? "The one photo is on a feed post. Platform crops may still be finishing. Approve when Ready. No voiceover. This does not publish."
      : `${ids.length} photos are attached. Platform crops may still be finishing. Approve when Ready. No voiceover. This does not publish.`);
  return respond(request, env, {
    ok: true,
    single_image_feed_post: single,
    stills_package: !single,
    source: single ? "single-image-feed-post" : "multi-image-stills-package",
    scene_count: ids.length,
    ready_for_approval: readyForApproval,
    waiting_variants: planReady && !variantsReady,
    stills: ids.map((id) => ({
      id,
      name: "",
      preview_path: `/api/media-assets/${id}/preview`,
    })),
    record: mapIdea(idea),
    production_request: mapProductionRequest(requestRecord),
    message,
  }, readyForApproval ? 200 : 202);
}
/*__STUDIO_WORKER_END:acceptStillsIdeaPackage__*/

export function vibeCutPlanFromBody(body = {}) {
  const config = defaultVibeCutConfig(body.config || body);
  let selects = Array.isArray(body.selects) ? body.selects : [];
  if (!selects.length) {
    const sceneSeconds = Array.isArray(body.scene_seconds)
      ? body.scene_seconds
      : (Array.isArray(body.sceneSeconds) ? body.sceneSeconds : []);
    const duration = Number(body.source_duration_seconds ?? body.sourceDurationSeconds ?? 0);
    if (sceneSeconds.length && duration > 0) {
      selects = selectsFromSceneTimestamps(sceneSeconds, duration);
    } else if (duration > 0) {
      selects = provisionalSelectsFromDuration(duration);
    }
  }
  if (!selects.length) {
    throw new HttpError(400, "Provide selects, scene_seconds + source_duration_seconds, or source_duration_seconds.");
  }
  const beats = Array.isArray(body.beats) ? body.beats : (Array.isArray(body.beat_map) ? body.beat_map : []);
  const beatStrengths = Array.isArray(body.beat_strengths)
    ? body.beat_strengths
    : (Array.isArray(body.beatStrengths) ? body.beatStrengths : []);
  const sections = Array.isArray(body.sections) ? body.sections : [];
  const proposal = proposeVibeCuts({
    selects,
    beats,
    beatStrengths,
    sections,
    config,
  });
  const productionDefaults = vibeCutProductionDefaults(config);
  const renderSettings = vibeCutRenderSettings(config);
  let notes = String(body.production_notes || body.notes || "").trim();
  notes = mergeVibeCutIntoNotes(notes, {
    ...config,
    cuts: proposal.cuts.map((cut) => ({
      version_index: cut.version_index,
      label: cut.label,
      theme: cut.theme,
      duration_seconds: cut.duration_seconds,
      clip_count: cut.clip_count,
      used_ranges: cut.used_ranges,
    })),
    used_ranges: proposal.used_ranges,
  });
  return {
    ok: true,
    mode: "vibe_cut",
    ...proposal,
    production_defaults: productionDefaults,
    render_settings: renderSettings,
    production_notes: notes,
    message: proposal.cut_count > 1
      ? `Proposed ${proposal.cut_count} Vibe Cuts. Preview each, then Keep, Regenerate, or Create Another from unused footage.`
      : `Proposed a ${proposal.cuts[0]?.duration_seconds || config.target_seconds}s Vibe Cut. Music drives the timeline; there is no voiceover.`,
  };
}
/*__STUDIO_WORKER_END:vibeCutPlanFromBody__*/

export async function planVibeCutRoute(request, env, authorization) {
  void env;
  void authorization;
  let body;
  try { body = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }
  return respond(request, env, vibeCutPlanFromBody(body || {}));
}
/*__STUDIO_WORKER_END:planVibeCutRoute__*/

export async function anotherVibeCutRoute(request, env, authorization) {
  void env;
  void authorization;
  let body;
  try { body = await request.json(); } catch { throw new HttpError(400, "Request body must be valid JSON"); }
  const config = defaultVibeCutConfig(body?.config || body || {});
  let selects = Array.isArray(body?.selects) ? body.selects : [];
  if (!selects.length) {
    const duration = Number(body?.source_duration_seconds ?? body?.sourceDurationSeconds ?? 0);
    const sceneSeconds = Array.isArray(body?.scene_seconds) ? body.scene_seconds : [];
    if (sceneSeconds.length && duration > 0) selects = selectsFromSceneTimestamps(sceneSeconds, duration);
    else if (duration > 0) selects = provisionalSelectsFromDuration(duration);
  }
  if (!selects.length) {
    throw new HttpError(400, "Provide selects or source_duration_seconds to create another cut.");
  }
  const usedRanges = Array.isArray(body?.used_ranges)
    ? body.used_ranges
    : (parseVibeCutDirective(body?.production_notes)?.used_ranges || []);
  const cut = anotherCutFromUnused({
    selects,
    beats: Array.isArray(body?.beats) ? body.beats : [],
    beatStrengths: Array.isArray(body?.beat_strengths) ? body.beat_strengths : [],
    sections: Array.isArray(body?.sections) ? body.sections : [],
    config,
    usedRanges,
  });
  return respond(request, env, {
    ok: true,
    mode: "vibe_cut",
    action: "create_another_from_unused",
    cut,
    used_ranges: [...usedRanges, ...(cut.used_ranges || [])],
    message: `Another cut from unused footage · ${cut.duration_seconds}s · ${cut.theme}`,
  });
}
/*__STUDIO_WORKER_END:anotherVibeCutRoute__*/

export async function createIdeaTimedScriptRoute(request, env, url, authorization, ctx = null, pendingIntentId = null, onIntakeLeaseReleased = null) {
  const recordId = ideaRecordIdFromPath(url);
  let idea = await loadAuthorizedIdea(env, recordId, authorization);
  if (parseStoryFirstNotes(f(idea, "Production_Config_Notes"))) {
    throw new HttpError(409, "Script a Short uses its own timed storyboard and verified scene selection. Return to Script a Short to continue.");
  }
  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
  // A distinct, explicit authoring action: selected photos -> narrated short ->
  // durable automatic Production. Do not grant ordinary editor access.
  if (body.automatic_selected_media === true) {
    // Persist only fixed reason codes and the verified catalog asset identity.
    // Never send provider response bodies or internal exception strings to Ideas.
    const catalogReview = (asset,id,ideaFields,profileId,stillsOnly=false) => {
      const name=String(f(asset,"Asset Name")||"");
      const links=f(asset,"Content_Profile");
      const rights=String(f(asset,"Rights_Status")||"").trim().toLowerCase();
      const code=!asset||asset.id!==id?"asset_missing":
        !Array.isArray(links)||links.length!==1||links[0]!==profileId?"asset_profile_mismatch":
        !["owned","licensed","public domain","cleared"].includes(rights)?"asset_rights_unverified":
        // Exact saved selections can include existing originals. Autonomous discovery checks freshness upstream.
        ((stillsOnly&&f(asset,"Media_Class")!=="Image")||ideaLibraryRejectReason(asset,{allowLowQuality:true}))?"asset_policy_rejected":null;
      if(code)throw selectedVoPreparationError(code,id,409,name);
    };

    if (body.create_voiceover_timeline !== true || !productionModeRoutingEnabled(env) ||
        !studioSupabaseConfigured(env) || studioWriteSource(env) !== "supabase" ||
        studioPhase6WriteSource(env) !== "supabase" || !env.STUDIO_MEDIA)
      throw new HttpError(409, "Automatic selected-photo voiceover is not available.");
    const actorId = String(authorization?.user?.record_id || "");
    if (!/^rec[A-Za-z0-9]{14}$/.test(actorId)) throw new HttpError(403, "Verified operator identity is required.");
    const profileLinks = f(idea, "Content_Profile");
    if (!Array.isArray(profileLinks) || profileLinks.length !== 1)
      throw new HttpError(409, "Idea profile is not verified. Reopen Manage.");
    const profileId = profileLinks[0];
    const profileUuid = await selectedVoProfileUuid(env, profileId);
    if (!profileUuid) throw new HttpError(409, "Idea profile is unavailable.");
    const scope = "idea_candidates?airtable_record_id=eq." + encodeURIComponent(recordId)
      + "&content_profile_id=eq." + encodeURIComponent(profileUuid);
    const select = "&select=id,airtable_record_id,content_profile_id,candidate_title,idea_summary,status,payload,created_at,updated_at,production_mode,production_source";
    const readCurrent = async () => {
      const rows = await selectedVoRest(env, scope + select + "&limit=2");
      if (!Array.isArray(rows) || rows.length !== 1 || rows[0].airtable_record_id !== recordId ||
          rows[0].content_profile_id !== profileUuid || !rows[0].updated_at || !rows[0].payload)
        throw new HttpError(409, "Idea identity or revision is unverified.");
      const row = rows[0], current = selectedVoIdeaShape(row);
      if (firstLinkedRecordId(f(current, "Content_Profile")) !== profileId)
        throw new HttpError(409, "Idea profile changed. Reopen Manage.");
      return { row, current };
    };
    // Accept the user's exact selection durably BEFORE requesting heavy capacity.
    // The interactive request never has to wait for a Producer slot.
    const intake = await readCurrent();
    const accepted = selectedVoAccepted(intake.current.fields);
    const pending = intake.row.payload[SELECTED_VO_PENDING];
    const intakeIds = exactSelectedVoIds(intake.current.fields, body.library_asset_ids);
    const pendingResponse = async (record, reason = "awaiting_capacity") => respond(request, env, {
      ok:true, automatic_selected_media:true, queued:true, pending_admission:true,
      admission_reason:reason, record:pendingIntentId ? mapIdea(record) : (await enrichIdeaAssignedMediaKinds(env,[mapIdea(record)]))[0], selected_count:intakeIds.length,
      message:"Your selected photos are saved and queued for Automatic Production. Studio will start when capacity is available. Nothing publishes.",
    },202);
    if (!pendingIntentId && !accepted) {
      const wait = String(f(intake.current,"Studio_Photo_Wait_Status") || "");
      const releasePhotoWait = body.accept_saved_photo_wait === true && ["Waiting","Ready"].includes(wait);
      const candidate = releasePhotoWait
        ? {...intake.current,fields:{...intake.current.fields,Studio_Photo_Wait_Status:"Not Needed"}}
        : intake.current;
      if (!selectedVoCandidate(candidate.fields))
        throw new HttpError(409,"Release the lifecycle hold and use an unpromoted ordinary Idea with saved photos.");
      if (pending?.status==="queued") {
        if (!selectedVoIntentMatches(pending,authorization,intakeIds,recordId,profileId))
          throw new HttpError(409,"Another selected-photo request is queued. Reopen Manage after its state is reconciled.");
        return pendingResponse(intake.current);
      }
      // Never give an existing draft a second revision/owner. Legacy drafts
      // retain their old contract until reconciled; new work is revision-bound.
      const existing = await listSupabaseOpenProductionRequestRefsForIdea(env, recordId);
      if (!Array.isArray(existing) || existing.length > 1)
        throw new HttpError(409, "Existing Production ownership requires reconciliation.");
      const hasDraft = existing.length === 1 || arrayOrEmpty(f(intake.current, "Production Requests")).length > 0;
      // #5272: a settings save could re-arm the acquisition wait after the
      // revision-bound selection already owned an empty Draft. Resuming that
      // exact blocked revision (same actor, ordered ids, single reciprocal
      // Draft, no flagged asset) may release the spurious wait again.
      const resumeOwnedDraft = hasDraft && existing.length === 1 && pending?.status === "blocked" &&
        !pending.preparation_failure?.asset_id && pending.selection_revision !== undefined && pending.selection_revision === pending.id &&
        arrayOrEmpty(f(intake.current, "Production Requests")).length === 1 &&
        arrayOrEmpty(f(intake.current, "Production Requests"))[0] === existing[0].id &&
        selectedVoIntentMatches({...pending,status:"queued"},authorization,intakeIds,recordId,profileId);
      if (releasePhotoWait) {
        if ((hasDraft || pending) && !resumeOwnedDraft || body.library_asset_ids.some((id,i)=>id!==intakeIds[i]))
          throw new HttpError(409,"Photo wait or saved selection changed; reopen Manage to verify the existing Production owner.");
        // Use the same catalog checks as ordinary admission before releasing
        // acquisition wait. Videos/dedicated flows cannot enter this path.
        for (const id of intakeIds) {
          const asset=await selectedVoCanonicalRead(env,env.AIRTABLE_MEDIA_TABLE_ID||ITEM4_MEDIA_ASSET_TABLE,id);
          catalogReview(asset,id,candidate.fields,profileId,true);
        }
      }
      const priorRevision = pending?.selection_revision;
      if (hasDraft && priorRevision !== undefined &&
          !selectedVoIntentMatches({...pending,status:"queued"},authorization,intakeIds,recordId,profileId))
        throw new HttpError(409, "Existing selected-photo revision changed; reconcile the existing draft.");
      const intent=buildSelectedVoIntent({idea:candidate,authorization,ids:intakeIds,profileId,
        id:hasDraft && priorRevision !== undefined ? priorRevision : crypto.randomUUID(),
        orderedSelection:!hasDraft || priorRevision !== undefined,now:new Date().toISOString()});
      if (hasDraft && pending?.preparation !== undefined) {
        if (existing.length !== 1 || intent.selection_revision !== priorRevision)
          throw new HttpError(409, "Prepared photos have a different Production owner.");
        selectedVoPreparationReceipts(pending,existing[0].id);
        intent.preparation = pending.preparation;
      }
      // The dedicated narrated-photo action already authorizes a vertical short.
      // Capture its effective destination configuration now, not after admission.
      // Existing drafts retain their own previously committed route.
      const defaults=productionRequestDefaultsFromIdea(candidate);
      const explicitPlatforms=arrayOrEmpty(f(candidate,"Production_Target_Platforms"));
      if (!hasDraft && explicitPlatforms.length &&
          (defaults.platforms.length!==new Set(explicitPlatforms).size || explicitPlatforms.some(p=>!defaults.platforms.includes(p))))
        throw new HttpError(409,"Saved target platforms require reconciliation before preparing.");
      const productionRoute=hasDraft ? null : {content_type:"Vertical Short Video",
        platforms:defaults.platforms.length ? defaults.platforms : [...AUTONOMOUS_STANDARD_PLATFORMS]};
      const saved=await writeSelectedVoIntent(env,selectedVoRest,intake.row,intent,{releasePhotoWait,productionRoute});
      const pendingIdea=selectedVoIdeaShape(saved);
      emitIdeaAdmissionEvent(env,"pending",pendingIdea);
      return pendingResponse(pendingIdea);
    }
    if (pendingIntentId && (pending?.id!==pendingIntentId || !selectedVoIntentMatches(pending,authorization,intakeIds,recordId,profileId) || !selectedVoCandidate(intake.current.fields)))
      throw new HttpError(409,"The queued selected-photo request changed. Reopen Manage.");
    if (windowsOutageProductionPaused()) {
      if (pendingIntentId) return pendingResponse(intake.current,"production_paused");
      throw new HttpError(503,"Production is paused. Your photos are saved.");
    }
    const token = crypto.randomUUID();
    const admission = await runnerWorkerLease(env, pendingIntentId ? "claim_selected_vo" : "claim", recordId, token);
    if (!admission.admitted) {
      // Release only this token on uncertain claims; never start heavy work.
      if (admission.reason!=="capacity_or_circuit") await runnerWorkerLease(env,"release",recordId,token);
      if (pendingIntentId) return pendingResponse(intake.current,admission.reason);
      throw new HttpError(409, "Production admission is unavailable. Your photos are saved; reopen Manage.");
    }
    const heartbeat = startRunnerWorkerLeaseHeartbeat(env, recordId, token);
    const assertLease = async () => {
      heartbeat.assertOwned();
      if (!(await runnerWorkerLease(env, "renew", recordId, token)).admitted)
        throw new HttpError(pending?.selection_revision ? 503 : 409, "Production admission was lost. The saved selection has not changed.");
    };
    try {
      if (admission.recovery_probe === true) {
        if (!pendingIntentId) throw new HttpError(409, "Recovery checkpoint requires a durable selected-photo intent.");
        const before = await readCurrent();
        const current = before.row.payload[SELECTED_VO_PENDING];
        if (current?.id !== pendingIntentId || !selectedVoCandidate(before.current.fields) ||
            !selectedVoIntentMatches(current, authorization, intakeIds, recordId, profileId))
          throw new HttpError(409, "Queued selection or authorization changed during recovery.");
        exactSelectedVoIds(before.current.fields, intakeIds);
        // This is a real, token-bound admission checkpoint, not a fake job or
        // a readiness/status change. The broker independently reads it back.
        const proof = {schema:"studio.selected-vo.recovery-probe.1", intent_id:current.id, token};
        try {
          await assertLease();
          const saved = await writeSelectedVoIntent(env, selectedVoRest, before.row, {...current, recovery_probe:proof});
          const verified = saved.payload[SELECTED_VO_PENDING]?.recovery_probe;
          if (verified?.schema !== proof.schema || verified.intent_id !== proof.intent_id || verified.token !== proof.token)
            return pendingResponse(before.current, "recovery_probe_unconfirmed");
          const confirmation = await runnerWorkerLease(env, "confirm_selected_vo", recordId, token);
          if (!confirmation.admitted) return pendingResponse(before.current, "recovery_probe_unconfirmed");
        } catch (error) {
          return pendingResponse(before.current, "recovery_probe_unconfirmed");
        }
      }
      const initial = await readCurrent();
      idea = initial.current;
      const alreadyAccepted = selectedVoAccepted(idea.fields);
      const selectionRevision = alreadyAccepted ? f(idea, "Studio_Selected_VO_Receipt")?.selection_revision : initial.row.payload[SELECTED_VO_PENDING]?.selection_revision;
      const orderedSelection = selectionRevision !== undefined;
      if (pendingIntentId && (initial.row.payload[SELECTED_VO_PENDING]?.id!==pendingIntentId ||
          !selectedVoIntentMatches(initial.row.payload[SELECTED_VO_PENDING],authorization,intakeIds,recordId,profileId)))
        throw new HttpError(409,"The queued selected-photo request changed before admission.");
      if (!selectedVoCandidate(idea.fields) && !alreadyAccepted)
        throw new HttpError(409, "Release the lifecycle hold and use an unpromoted ordinary Idea with saved photos.");
      let ids;
      try { ids = exactSelectedVoIds(idea.fields, body.library_asset_ids); }
      catch (error) { throw new HttpError(409, error.message); }
      const open = await listSupabaseOpenProductionRequestRefsForIdea(env, recordId);
      const reciprocal = arrayOrEmpty(f(idea, "Production Requests"));
      if (!Array.isArray(open) || open.length > 1 || reciprocal.some(id => !open.some(row => row.id === id)))
        throw selectedVoPreparationError("request_ownership_conflict",null,409);
      let draft = open.length ? await loadAuthorizedProductionRequest(env, open[0].id, authorization) : null;
      const emptyDraft=initial.row.payload[SELECTED_VO_PENDING]?.empty_draft;
      const shellRoute={content_type:"Vertical Short Video",platforms:arrayOrEmpty(f(idea,"Production_Target_Platforms"))};
      let adoptShell=false;
      if(emptyDraft){
        if(!pendingIntentId||alreadyAccepted||!draft||draft.id!==emptyDraft.request_id||reciprocal.length!==1||reciprocal[0]!==draft.id)
          throw selectedVoPreparationError("request_ownership_conflict",null,409);
        if(!selectedVoMarkerMatches(f(draft,"Production_Notes"),ids)||!selectedVoRevisionMatches(f(draft,"Production_Notes"),selectionRevision)){
          adoptShell=Boolean(await readNarratedDraftShell(env,selectedVoRest,initial.row,idea,ids,shellRoute,emptyDraft));
          if(!adoptShell)throw selectedVoPreparationError("request_ownership_conflict",null,409);
        }
      }
      if (draft && !adoptShell && (firstLinkedRecordId(f(draft, "Idea_Candidate")) !== recordId ||
          !selectedVoMarkerMatches(f(draft, "Production_Notes"), ids) ||
          !selectedVoRevisionMatches(f(draft, "Production_Notes"), selectionRevision) ||
          !["Draft", "Ready"].includes(String(f(draft, "Request_Status") || ""))))
        throw selectedVoPreparationError("request_ownership_conflict",null,409);
      if (alreadyAccepted && !draft)
        throw new HttpError(409, "This Idea has already been accepted. Check its existing Production progress.");
      const job = await readyProductionRead(env.STUDIO_MEDIA, recordId);
      if (job && (job.profile_id && job.profile_id !== profileId ||
          (!alreadyAccepted && ["queued", "running", "retry_wait", "awaiting_review"].includes(job.status)))) {
        // We hold the same Runner lease used by Ready-production. Recheck
        // canonical ownership and the exact pending revision before retiring
        // only a stale, unbound discovery reservation.
        const fresh=await readCurrent();
        const pending=fresh.row.payload[SELECTED_VO_PENDING];
        const currentOpen=await listSupabaseOpenProductionRequestRefsForIdea(env,recordId);
        if(alreadyAccepted||draft||!pendingIntentId||!selectedVoCandidate(fresh.current.fields)||
            !selectedVoIntentMatches(pending,authorization,exactSelectedVoIds(fresh.current.fields,ids),recordId,profileId)||
            pending.id!==pendingIntentId||pending.selection_revision!==selectionRevision||
            !Array.isArray(currentOpen)||currentOpen.length||
            arrayOrEmpty(f(fresh.current,"Production Requests")).length||
            f(fresh.current,"Studio_Selected_VO_Receipt"))
          throw selectedVoPreparationError("request_ownership_conflict",null,409);
        await assertLease();
        const retired=await retireUnownedReadyDiscovery(env.STUDIO_MEDIA,{ideaId:recordId,profileId,snapshot:job});
        if(!retired.retired)throw selectedVoPreparationError("request_ownership_conflict",null,409);
        await assertLease();
      }
      const resumeIntent=initial.row.payload[SELECTED_VO_PENDING];
      if (resumeIntent?.automatic_recovery?.prepared_request_id &&
          (!pendingIntentId || !orderedSelection || !verifiedPreparedDraft(resumeIntent,idea,[draft])))
        throw selectedVoPreparationError("request_ownership_conflict",null,409);
      let timeline = draft && timedScriptFromNotes(f(draft, "Production_Notes"));
      if (alreadyAccepted && (!draft || !selectedVoAcceptedMarker(idea.fields, f(draft, "Production_Notes"), draft.id) || !selectedVoSceneIdsMatch(timeline, ids, orderedSelection) ||
          !selectedVoManifestMatches(item4AssetManifest(draft), timeline.segments.map(segment => segment.asset_id))))
        throw new HttpError(409, "Accepted voiceover media requires reconciliation. No duplicate was created.");
      if (!alreadyAccepted) {
        if (orderedSelection && (!selectedVoIntentMatches(initial.row.payload[SELECTED_VO_PENDING],authorization,ids,recordId,profileId) ||
            initial.row.payload[SELECTED_VO_PENDING]?.selection_revision !== selectionRevision))
          throw new HttpError(409, "Selected-photo revision changed before narration.");
        const catalog = [];
        // The same canonical projected catalogue, one indexed exact-family
        // read before narration; keep all later per-asset checkpoint guards.
        const catalogAssets=await readSupabaseExactMediaFamily(env,ids);
        for (let index=0;index<ids.length;index++) {
          const id=ids[index],asset=catalogAssets[index];
          catalogReview(asset,id,idea.fields,profileId);
          catalog.push(ideaTimedScriptCatalogRow({id, record: asset, score: 100, confidence: "high"}));
        }
        if (!ideaTimedScriptReady(timeline) || !selectedVoSceneIdsMatch(timeline, ids, orderedSelection)) {
          const writer = await pulseIdeaTimedScriptWriter(env, idea, catalog, {requiredSceneCount: ids.length, orderedSelection});
          const scenes = assignScenesToStills(writer.scenes, catalog);
          timeline = buildTimelineFromScenes(scenes);
          if (!ideaTimedScriptReady(timeline) || !selectedVoSceneIdsMatch(timeline, ids, orderedSelection))
            throw new HttpError(orderedSelection ? 503 : 409, "Studio could not write a valid narration in the confirmed photo order. Your selection is saved.");
        }
        await assertLease();
        const beforeDraft = await readCurrent();
        if (!selectedVoCandidate(beforeDraft.current.fields))
          throw new HttpError(409, "Idea hold or routing changed. No automatic acceptance was committed.");
        const confirmedIds = exactSelectedVoIds(beforeDraft.current.fields, ids);
        if (orderedSelection && (!selectedVoIntentMatches(beforeDraft.row.payload[SELECTED_VO_PENDING],authorization,confirmedIds,recordId,profileId) ||
            beforeDraft.row.payload[SELECTED_VO_PENDING]?.selection_revision !== selectionRevision))
          throw new HttpError(409, "Selected-photo revision changed before draft creation.");
        const defaults = productionRequestDefaultsFromIdea(beforeDraft.current);
        const platforms = defaults.platforms.length ? defaults.platforms : [...AUTONOMOUS_STANDARD_PLATFORMS];
        const script = exactVoiceoverText(timeline);
        const duration = Math.max(5, Math.round(Number(timeline.duration_seconds) || 0));
        if (!draft || adoptShell) {
          const input = await cleanProductionRequestPayload({...defaults,
            content_type: "Vertical Short Video", platforms, voiceover_mode: "Yes",
            background_music_mode: "Yes", thumbnail_mode: "Yes",
            video_duration_seconds: duration, voiceover_duration_seconds: duration,
            video_clip_count_mode: "Exact", video_clip_count_exact: timeline.segments.length,
            carousel_image_mode: "Manual Upload", script_mode: "Force exact", requested_script: script,
            // #4090: save completed narration with the first durable draft.
            // Asset preparation may fail later; the same draft can resume
            // without calling the script writer again or adding another queue.
            production_notes: mergeTimedScriptNotes(selectedVoMarker(ids), timeline) +
              (orderedSelection ? "\n" + selectedVoRevisionMarker(selectionRevision) : ""),
          }, env);
          if(adoptShell){
            const current=beforeDraft.row.payload[SELECTED_VO_PENDING];
            if(!selectedVoPreparationEqual(current?.empty_draft,emptyDraft))throw selectedVoPreparationError("request_ownership_conflict",null,409);
            const notes=mergeIdeaProducerDirection(input.production_notes,f(beforeDraft.current,"Idea_Summary"));
            await adoptNarratedDraftShell(env,selectedVoRest,{row:beforeDraft.row,idea:beforeDraft.current,ids,route:shellRoute,expected:emptyDraft,notes,script,duration,assertLease});
          }else draft = await createDraftForIdea(env, beforeDraft.current, authorization, input, {preferredProfileId: profileId});
          draft = await loadAuthorizedProductionRequest(env, draft.id, authorization);
          const savedTimeline = timedScriptFromNotes(f(draft, "Production_Notes"));
          if (!selectedVoMarkerMatches(f(draft, "Production_Notes"), ids) ||
              !selectedVoRevisionMatches(f(draft, "Production_Notes"), selectionRevision) ||
              !ideaTimedScriptReady(savedTimeline) || !selectedVoSceneIdsMatch(savedTimeline, ids, orderedSelection) ||
              JSON.stringify(savedTimeline) !== JSON.stringify(timeline) ||
              String(f(draft, "Requested_Script") || "") !== script)
            throw new HttpError(409, "Saved draft narration receipt is unverified. No asset preparation was started.");
        }
        const sceneIds = timeline.segments.map(segment => segment.asset_id);
        // Only the existing revision-bound intent owns provisional receipts.
        // They are not masters and cannot satisfy Ready or Factory admission.
        const checkpoint = orderedSelection ? (() => {
          const requestId = draft.id;
          const attempt = initial.row.payload[SELECTED_VO_PENDING]?.queued_at;
          const snapshotNotes = String(f(draft,"Production_Notes") || "");
          const snapshotManifest = item4AssetManifest(draft);
          const guard = async () => {
            await assertLease();
            const fresh = await readCurrent();
            const current = fresh.row.payload[SELECTED_VO_PENDING];
            if (!selectedVoCandidate(fresh.current.fields) ||
                !selectedVoIntentMatches(current,authorization,exactSelectedVoIds(fresh.current.fields,ids),recordId,profileId) ||
                current.selection_revision !== selectionRevision || current.queued_at !== attempt)
              throw new HttpError(409, "Selected-photo authorization or selection changed during preparation.");
            return {fresh,current,assets:selectedVoPreparationReceipts(current,requestId)};
          };
          const identity = (media,id,order,ideaFields) => {
            catalogReview(media,id,ideaFields,profileId);
            return {media_asset_record_id:id,order,google_drive_file_id:googleDriveFileId(media),
              source_google_drive_file_id:studioAssetSourceDriveId(media)||null,
              mime_type:String(f(media,"MIME_Type")||"image/jpeg").trim()||"image/jpeg",
              size_bytes:ideaLibraryFileBytes(media)||null,
              description:String(f(media,"Asset_Description")||"").trim().slice(0,500)||null};
          };
          return {guard,
            ownerReviewedSource: async (media,id,order) => {
              const {fresh,current}=await guard();
              // A release is not trusted unless the current original catalog
              // photo and exact original selection still pass the hard policy.
              identity(media,id,order,fresh.current.fields);
              const note=String(f(media,"Potential_Match_Notes")||"");
              return selectedVoOwnerReviewedSource(current,{
                assetId:id,order,driveId:googleDriveFileId(media),
                catalogEligible: !ideaLibraryRejectReason(media,{allowLowQuality:true}),
                catalogOverlayHold:/QA-ASSET-THIRD-PARTY-OVERLAY:\s*(?:BLOCKED|REVIEW)/i.test(note),
              });
            },
            reuse: async (media,id,order) => {
              const {fresh,assets}=await guard();
              const currentIdentity=identity(media,id,order,fresh.current.fields);
              const cached=assets[order-1];
              if (!cached) return null;
              if (!selectedVoPreparedAssetMatches(cached,currentIdentity))
                throw new HttpError(409,"Previously prepared photo "+id+" has changed; no replacement was used.");
              return cached;
            },
            save: async (asset) => {
              const media=await selectedVoCanonicalRead(env,env.AIRTABLE_MEDIA_TABLE_ID||ITEM4_MEDIA_ASSET_TABLE,asset.media_asset_record_id);
              const {fresh,current}=await guard();
              if (!selectedVoPreparedAssetMatches(asset,identity(media,asset.media_asset_record_id,asset.order,fresh.current.fields)))
                throw new HttpError(409,"Prepared photo provenance could not be confirmed.");
              const next=appendSelectedVoPreparation(current,requestId,asset);
              try {
                await writeSelectedVoIntent(env,selectedVoRest,fresh.row,next);
              } catch (error) {
                // Ambiguous CAS does not authorize another write; next bounded
                // service retry must independently read the canonical receipt.
                throw new HttpError(503,"Selected-photo checkpoint save was not confirmed.");
              }
            },
            commit: async (latest,assets,existingAll) => {
              const checked=await guard();
              if (latest.id!==requestId || firstLinkedRecordId(f(latest,"Idea_Candidate"))!==recordId ||
                  !["Draft","Ready"].includes(String(f(latest,"Request_Status")||"")) ||
                  String(f(latest,"Production_Notes")||"")!==snapshotNotes ||
                  !selectedVoPreparationEqual(item4AssetManifest(latest),snapshotManifest) ||
                  !selectedVoPreparationEqual(existingAll,snapshotManifest) ||
                  !selectedVoPreparationEqual(checked.assets,assets) || !selectedVoManifestMatches(assets,ids))
                throw new HttpError(409,"Selected-photo draft or completed receipts changed before manifest commit.");
              await commitSelectedPhotoManifest(env,selectedVoRest,{
                requestId,ideaId:recordId,profileUuid,notes:snapshotNotes,
                previousAssets:snapshotManifest,assets,checked,
                refresh:guard,assertLease,
              });
              const saved=await loadAuthorizedProductionRequest(env,requestId,authorization);
              if (!selectedVoPreparationEqual(item4AssetManifest(saved),assets) ||
                  String(f(saved,"Production_Notes")||"")!==snapshotNotes ||
                  f(saved,"Studio_Master_Asset_Status")!=="Ready")
                throw new HttpError(409,"Selected-photo manifest readback could not be verified.");
              return saved;
            }};
        })() : null;
        if (!selectedVoManifestMatches(item4AssetManifest(draft), sceneIds)) {
          const applied = await applyLibraryAssetsToProductionRequest(env, draft, sceneIds, {
            replaceWaitAssets: true, allowManagePaused: true, replaceAll: true,
            requireAll: true, allowLowQuality: true, selectedPhotoCheckpoint: checkpoint,
          });
          if (applied.skipped || !selectedVoManifestMatches(item4AssetManifest(applied.record), sceneIds))
            throw new HttpError(409, "One or more assigned photos could not be prepared. No replacement photos or automatic acceptance were committed.");
          draft = applied.record;
        }
        await assertLease();
        const notes = orderedSelection ? selectedPhotoReadyNotes(f(draft,"Production_Notes")) :
          withProductionPhotoWaitManual(mergeTimedScriptNotes(String(f(draft,"Production_Notes") || ""), timeline));
        const stamped = orderedSelection || /idea-vo-timeline=/i.test(notes) ? notes : notes + "\nidea-vo-timeline=1";
        if (stamped.length > 9900) throw new HttpError(409, "Voiceover timeline is too long to save safely.");
        if (orderedSelection) {
          // The versioned path commits Ready and internal acceptance together.
          // An unconfirmed RPC never falls through to the legacy writes.
          const verifyDraft = record => {
            if (!selectedVoMarkerMatches(f(record,"Production_Notes"),ids) ||
                !selectedVoRevisionMatches(f(record,"Production_Notes"),selectionRevision) ||
                !selectedVoSceneIdsMatch(timedScriptFromNotes(f(record,"Production_Notes")),ids,true) ||
                !selectedVoManifestMatches(item4AssetManifest(record),ids) ||
                String(f(record,"Requested_Script")||"")!==script ||
                f(record,"Studio_Master_Asset_Status")!=="Ready")
              throw new HttpError(409,"Selected-photo narration or manifest changed before acceptance.");
          };
          verifyDraft(draft);
          const refreshAcceptance = async () => {
            await assertLease();
            const latest=await readCurrent();
            const intent=latest.row.payload[SELECTED_VO_PENDING];
            if (!selectedVoCandidate(latest.current.fields) ||
                !selectedVoIntentMatches(intent,authorization,exactSelectedVoIds(latest.current.fields,ids),recordId,profileId) ||
                intent.selection_revision!==selectionRevision ||
                intent.id!==pendingIntentId ||
                intent.queued_at!==initial.row.payload[SELECTED_VO_PENDING]?.queued_at ||
                !selectedVoPreparationEqual(selectedVoPreparationReceipts(intent,draft.id),item4AssetManifest(draft)))
              throw new HttpError(409,"Selected-photo authorization or completed receipts changed before acceptance.");
            return {latest,intent,configNotes:mergeIdeaProductionNotes(f(latest.current,"Production_Config_Notes"),undefined,ids)};
          };
          const readyNotes=/^origin=prepare-to-review$/im.test(stamped)?stamped:"origin=prepare-to-review\n"+stamped;
          if (readyNotes.length>9900) throw new HttpError(409,"Voiceover timeline is too long to save safely.");
          await commitSelectedPhotoAcceptance(env,selectedVoRest,{
            requestId:draft.id,ideaId:recordId,profileUuid,notes:String(f(draft,"Production_Notes")||""),
            assets:item4AssetManifest(draft),script,readyNotes,refreshAcceptance,assertLease,
          });
          draft=await loadAuthorizedProductionRequest(env,draft.id,authorization);
          verifyDraft(draft);
          const confirmed=await readCurrent();
          if (f(draft,"Request_Status")!=="Ready" ||
              String(f(draft,"Production_Notes")||"")!==readyNotes ||
              !selectedVoAcceptedMarker(confirmed.current.fields,f(draft,"Production_Notes"),draft.id) ||
              confirmed.row.payload.Studio_Selected_VO_Receipt?.actor_id!==actorId)
            throw new HttpError(409,"Atomic selected-photo acceptance readback was not confirmed.");
          idea=confirmed.current;
        } else {
          draft = await item4UpdateRequestState(env, draft.id, {
            Master_Content_Type: "Vertical Short Video", Voiceover_Mode: "Yes", Background_Music_Mode: "Yes",
            Thumbnail_Mode: "Yes", Script_Mode: "Force exact", Requested_Script: script,
            Video_Duration_Seconds: duration, Voiceover_Tail_Seconds: 0,
            Video_Clip_Count_Mode: "Exact", Video_Clip_Count_Exact: sceneIds.length,
            Carousel_Image_Mode: "Manual Upload", Production_Notes: stamped,
            Request_Status: "Ready", Studio_Master_Asset_Status: "Ready",
            Studio_Master_Asset_Count: sceneIds.length, Studio_Item4_State: "Assets Ready",
          });
          draft = await loadAuthorizedProductionRequest(env, draft.id, authorization);
          if (!selectedVoMarkerMatches(f(draft, "Production_Notes"), ids) ||
              !selectedVoRevisionMatches(f(draft, "Production_Notes"), selectionRevision) ||
              !selectedVoSceneIdsMatch(timedScriptFromNotes(f(draft, "Production_Notes")), ids, orderedSelection) ||
              !selectedVoManifestMatches(item4AssetManifest(draft), sceneIds) ||
              String(f(draft, "Requested_Script") || "") !== script ||
              f(draft, "Studio_Master_Asset_Status") !== "Ready")
            throw new HttpError(409, "Narration or selected-media receipt did not match. No acceptance was committed.");
          // Re-read immediately before the canonical CAS. A new Hold, mode change,
          // selection change or concurrent edit must win. Preserve the source brief.
          await assertLease();
          const latest = await readCurrent();
          if (!selectedVoCandidate(latest.current.fields)) throw new HttpError(409, "Idea state changed; automatic acceptance stopped.");
          const latestIds = exactSelectedVoIds(latest.current.fields, ids);
          if (orderedSelection && (!selectedVoIntentMatches(latest.row.payload[SELECTED_VO_PENDING],authorization,latestIds,recordId,profileId) ||
              latest.row.payload[SELECTED_VO_PENDING]?.selection_revision !== selectionRevision))
            throw new HttpError(409, "Selected-photo revision changed before acceptance.");
          if (pendingIntentId && (latest.row.payload[SELECTED_VO_PENDING]?.id!==pendingIntentId ||
              !selectedVoIntentMatches(latest.row.payload[SELECTED_VO_PENDING],authorization,ids,recordId,profileId)))
            throw new HttpError(409,"The queued selected-photo request changed before acceptance.");
          const payload = {...latest.row.payload, [SELECTED_VO_PENDING]:null,
            Candidate_Status: "Approved", Approved_At: new Date().toISOString(),
            Studio_Selected_VO_Receipt: {
              schema: "studio.selected-vo.1", request_id: draft.id, actor_id: actorId,
              accepted_at: new Date().toISOString(), selected_ids: ids,
              ...(orderedSelection ? {selection_revision:selectionRevision} : {}),
            },
            Production_Content_Type: "Vertical Short Video", Production_Include_Voiceover: "Yes",
            Production_Video_Clip_Count: sceneIds.length, Production_Carousel_Image_Mode: "Manual Upload",
            Studio_Matched_Media_Assets: ids, Studio_Photo_Wait_Status: "Not Needed",
            Production_Config_Notes: mergeIdeaProductionNotes(f(latest.current, "Production_Config_Notes"), undefined, ids),
            ...(latest.row.payload.Studio_Candidate_Photo_Watch ? {
              Studio_Candidate_Photo_Watch: {...latest.row.payload.Studio_Candidate_Photo_Watch, enabled: false, status: "stopped"},
            } : {}),
          };
          const saved = await selectedVoRest(env, scope + "&updated_at=eq." + encodeURIComponent(latest.row.updated_at) + select, {
            method: "PATCH", body: {payload, status: "Approved", updated_at: new Date().toISOString()},
            headers: {Prefer: "return=representation"},
          });
          if (!Array.isArray(saved) || saved.length !== 1 || saved[0].status !== "Approved" ||
              saved[0].airtable_record_id !== recordId || saved[0].content_profile_id !== profileUuid ||
              saved[0].production_mode !== latest.row.production_mode || saved[0].production_source !== latest.row.production_source)
            throw new HttpError(409, "Idea changed during acceptance. Reopen before retrying; no new draft is needed.");
          idea = selectedVoIdeaShape(saved[0]);
        }
      }
      // Mark the already-accepted draft as an explicit prepare-to-review
      // handoff. Never stamp that origin on an unaccepted acquisition brief.
      await assertLease();
      const accepted = (await readCurrent()).current;
      if (!selectedVoAcceptedMarker(accepted.fields, f(draft, "Production_Notes"), draft.id))
        throw new HttpError(409, "Idea acceptance or hold changed. No new work was queued.");
      exactSelectedVoIds(accepted.fields, ids);
      const priorNotes = String(f(draft, "Production_Notes") || "");
      if (!/(?:^|\n)origin=prepare-to-review(?:\n|$)/i.test(priorNotes)) {
        if (selectedVoDeliveryIdentity(accepted.fields))
          throw new HttpError(409,"Versioned acceptance is missing its atomic Ready handoff; reconciliation required.");
        draft = await item4UpdateRequestState(env, draft.id, {Production_Notes: "origin=prepare-to-review\n" + priorNotes});
      }
      const selectedPhotoIdentity = selectedVoDeliveryIdentity(accepted.fields);
      const queued = await readyProductionEnqueue(env.STUDIO_MEDIA, {ideaId: recordId, profileId,
        selectedPhotoIdentity, handoffClock:selectedVoHandoffClock(accepted), createdAt: f(accepted, "Create_Date") || accepted.createdTime || null});
      if (!queued?.job || queued.job.idea_id !== recordId || queued.job.profile_id !== profileId ||
          !["queued", "running", "retry_wait", "awaiting_review", "completed"].includes(queued.job.status))
        throw new HttpError(409, "Voiceover saved; automatic queue requires reconciliation. Check progress before retrying.");
      emitIdeaAdmissionEvent(env,"accepted",accepted);
      return respond(request, env, {ok: true, automatic_selected_media: true, queued: true,
        record: pendingIntentId ? mapIdea(accepted) : (await enrichIdeaAssignedMediaKinds(env,[mapIdea(accepted)]))[0], production_request_id: draft.id, scene_count: ids.length,
        message: "Voiceover timeline saved using all " + ids.length + " assigned photos. Automatic Production will prepare the outputs for Approval Factory. Nothing publishes."}, 202);
    } finally {
      await heartbeat.stop();
      const release=await runnerWorkerLease(env, "release", recordId, token);
      if(pendingIntentId&&typeof onIntakeLeaseReleased==="function")onIntakeLeaseReleased(release?.released===true);
    }
  }
  // Create VO timeline is distinct from silently accepting a Photo Set.
  const requireVoiceoverTimeline = body.create_voiceover_timeline === true;
  let convertPromotedSilent = null;
  if (String(f(idea, "Candidate_Status") || "").trim() === "On Hold") {
    throw new HttpError(409, "Restore this idea before creating a timeline.");
  }
  // QA-IDEA-TIMELINE-ORPHAN: this POST must be idempotent once a timed
  // script has been saved. Repeated Ideas clicks must never rewrite approved
  // narration, scene timing, asset assignments, or create another draft.
  const linkedProductionRequestIds = [...new Set(
    (Array.isArray(f(idea, "Production Requests")) ? f(idea, "Production Requests") : [])
      .map((value) => String(value || "").trim())
      .filter((value) => /^rec[A-Za-z0-9]+$/.test(value))
  )];
  if (linkedProductionRequestIds.length) {
    const linked = await Promise.allSettled(linkedProductionRequestIds.map((id) =>
      airtableFetch(env, PRODUCTION_REQUEST_TABLE, id)
    ));
    if (linked.some((entry) => entry.status === "rejected")) {
      throw new HttpError(503, "An existing Production Request could not be checked. Retry safely; no new timeline was created.");
    }
    const linkedRows = linked.map((entry) => entry.value);
    const preferred = preferAuthoritativeProductionRequest(linkedRows.map((record) => ({
      id: record.id,
      status: String(f(record, "Request_Status") || "").trim(),
      createdAt: f(record, "Created_At") || record.createdTime || "",
    })));
    if (preferred?.status === "Promoted") {
      const promoted = linkedRows.find((record) => record.id === preferred.id);
      const promotedNotes = String(f(promoted, "Production_Notes") || "");
      const promotedTimeline = timedScriptFromNotes(promotedNotes);
      const silentPhotoPackage = !promotedTimeline?.segments?.length && !studioIsVibeCut(promoted) && (
        isStillsIdeaContentType(String(f(promoted, "Master_Content_Type") || ""))
        || /ez-package=slides/i.test(promotedNotes)
        || String(f(promoted, "Voiceover_Mode") || "").trim() === "No"
      );
      // Create VO timeline on an unapproved silent photo package rewrites that
      // request. A package that already has narration stays put.
      if (!(requireVoiceoverTimeline && silentPhotoPackage)) {
        throw new HttpError(
          409,
          `This idea already has Production Request ${f(promoted, "Production_Request_ID") || preferred.id} in production. Open Pipeline / Open Review instead of creating another timeline.`
        );
      }
      convertPromotedSilent = promoted;
    }
    const saved = linkedRows
      .map((record) => ({ record, timeline: timedScriptFromNotes(f(record, "Production_Notes")) }))
      .filter(({ record, timeline }) => timeline?.segments?.length >= 2
        && ["Draft", "Ready", "Submitted"].includes(String(f(record, "Request_Status") || "").trim()))
      .sort((a, b) => {
        const rank = { Submitted: 0, Ready: 1, Draft: 2 };
        const aStatus = String(f(a.record, "Request_Status") || "").trim();
        const bStatus = String(f(b.record, "Request_Status") || "").trim();
        const byStatus = (rank[aStatus] ?? 9) - (rank[bStatus] ?? 9);
        if (byStatus !== 0) return byStatus;
        return (Date.parse(f(a.record, "Created_At") || "") || 0)
          - (Date.parse(f(b.record, "Created_At") || "") || 0);
      })[0];
    if (saved) {
      const { record: savedRequest, timeline } = saved;
      const reusedTitle = String(f(idea, "Candidate_Title") || "").trim() || null;
      return respond(request, env, {
        ok: true,
        reused_existing: true,
        timeline,
        markdown: formatTimedScriptMarkdown(timeline),
        requested_script: exactVoiceoverText(timeline),
        duration_seconds: timeline.duration_seconds,
        scene_count: timeline.segments.length,
        ready_for_approval: false,
        record: mapIdea(idea),
        production_request: mapProductionRequest(savedRequest, reusedTitle),
        message: "The existing voiceover timeline was reopened without changing its scenes or stills. Review it in Production / Rendering.",
      });
    }
  }
  if (promotionCompleted(idea) && !convertPromotedSilent) {
    throw new HttpError(409, "This idea is already in production, so a new timeline was not written.");
  }
  // Operator-chosen stills (Manage Idea picker) win over place-name library ranking.
  const preferredMediaIds = preferredIdeaLibraryAssetIds({
    bodyIds: body.library_asset_ids,
    matchedIds: f(idea, "Studio_Matched_Media_Assets") || [],
  });
  const contentType = String(f(idea, "Production_Content_Type") || "").trim();
  if (!requireVoiceoverTimeline && isStillsIdeaContentType(contentType)) {
    if (!preferredMediaIds.length) {
      throw new HttpError(409, "Attach at least one library photo in Manage Idea, then try again.");
    }
    return acceptStillsIdeaPackage(request, env, idea, preferredMediaIds, authorization, ctx);
  }
  const feedPhotoIds = singleImageFeedPostIds({
    contentType,
    matchedIds: preferredMediaIds,
  });
  if (!requireVoiceoverTimeline && Array.isArray(feedPhotoIds) && feedPhotoIds.length === 1) {
    return acceptSingleImageFeedPost(request, env, idea, feedPhotoIds[0], authorization, ctx);
  }
  const title = String(f(idea, "Candidate_Title") || "").trim();
  if (!title) throw new HttpError(400, "Give this idea a title before creating a timeline.");
  let summary = String(f(idea, "Idea_Summary") || "").trim();
  const location = String(f(idea, "Primary_Location") || f(idea, "Neighborhood_or_Area") || "").trim();
  if (!summary && !location && preferredMediaIds.length < 2) {
    throw new HttpError(400, "Add a short summary or place name so Studio can describe the idea, pick stills, and write the voiceover.");
  }
  if (!summary) {
    summary = location
      ? `${title}. Shot around ${location}.`
      : title;
    idea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id, {
      method: "PATCH",
      body: JSON.stringify({ fields: { Idea_Summary: summary.slice(0, 2000) }, typecast: true }),
    });
  }

  const ranked = [];
  const seenRanked = new Set();
  if (preferredMediaIds.length) {
    const preferredRows = await Promise.all(preferredMediaIds.map((id) =>
      airtableFetch(env, env.AIRTABLE_MEDIA_TABLE_ID || ITEM4_MEDIA_ASSET_TABLE, id).catch(() => null)
    ));
    for (const record of preferredRows) {
      if (!record?.id || seenRanked.has(record.id)) continue;
      seenRanked.add(record.id);
      ranked.push(ideaTimedScriptCatalogRow({
        id: record.id,
        record,
        score: 100,
        confidence: "high",
      }));
    }
  }
  if (ranked.length < 2) {
    for (const row of (await rankStillsForIdeaPhotoWait(env, idea)).map(ideaTimedScriptCatalogRow)) {
      if (!row?.id || seenRanked.has(row.id)) continue;
      seenRanked.add(row.id);
      ranked.push(row);
    }
  }
  const picked = pickTimelineCatalog(ranked);
  if (picked.selected.length < 2) {
    throw new HttpError(
      409,
      preferredMediaIds.length
        ? "Those selected photos could not be used for a voiceover timeline. Keep at least two stills selected, or switch this idea to Feed Post / Photo Set."
        : "No matching library stills yet. Add a place name to the idea or attach photos, then try again.",
    );
  }

  // Timeline creation must remain available even when the preferred AI provider is
  // unavailable/misconfigured. The selected library stills are already authoritative,
  // so fall back to deterministic scene writing instead of surfacing a provider 500.
  let writer;
  try {
    writer = await pulseIdeaTimedScriptWriter(env, idea, picked.catalog.length >= 4 ? picked.catalog : picked.selected);
  } catch (error) {
    console.warn("idea timeline writer failed; using deterministic fallback", idea.id, error);
    writer = { source: "deterministic-fallback", scenes: [] };
  }
  const assigned = assignScenesToStills(writer.scenes, picked.catalog.length ? picked.catalog : picked.selected)
    .filter((scene) => String(scene.voiceover_text || "").trim() && String(scene.media_asset_id || scene.asset_id || "").trim());
  const scenes = assigned.length >= 2 ? assigned : fallbackScenesFromStills({
    title,
    summary,
    location,
  }, picked.selected);
  const timeline = buildTimelineFromScenes(scenes);
  if (!ideaTimedScriptReady(timeline)) {
    throw new HttpError(502, "Studio could not build a voiceover timeline from the matching stills.");
  }

  const mediaIds = [...new Set(timeline.segments.map((segment) => String(segment.asset_id || "").trim()).filter((id) => /^rec[A-Za-z0-9]+$/.test(id)))];
  if (mediaIds.length < 2) {
    throw new HttpError(409, "The timeline did not resolve to library stills. Try again after more photos are classified.");
  }

  let requestRecord = convertPromotedSilent
    || await existingDraftForIdea(env, idea.id, authorization)
    || await findDraftProductionRequestForIdea(env, idea.id)
    || await createDraftForIdea(env, idea, authorization);
  const priorContentType = String(f(requestRecord, "Master_Content_Type") || "").trim();
  const previouslyPhotoOnly = isStillsIdeaContentType(priorContentType)
    || /(?:^|\n)ez-package=slides(?:\n|$)/i.test(String(f(requestRecord, "Production_Notes") || ""));
  // An explicit VO conversion must never reset a live/approved destination.
  if (requireVoiceoverTimeline && previouslyPhotoOnly) {
    const existingOutputs = await outputRowsForProductionRequest(env, requestRecord.id, { includeInactive: false });
    const lockedOutput = new Set(["Approved for Publishing", "Published", "Scheduled", "Publishing"]);
    const unsafe = existingOutputs.filter((row) => {
      const status = String(f(row, "Output_Status") || "").trim();
      const review = String(f(row, "Review_Status") || "").trim();
      return lockedOutput.has(status) || review === "Approved" || Boolean(f(row, "Published_At"));
    });
    if (unsafe.length) {
      throw new HttpError(409, "This photo package has already advanced beyond Draft. Open Production and review its outputs before converting to a voiceover timeline.");
    }
  }
  const attached = await applyLibraryAssetsToProductionRequest(env, requestRecord, mediaIds, {
    replaceWaitAssets: true,
    allowManagePaused: true,
    replaceAll: true,
  });
  requestRecord = attached.record;
  const orderedAssets = item4AssetManifest(requestRecord)
    .slice()
    .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const byMedia = new Map(orderedAssets.map((asset) => [String(asset?.media_asset_record_id || "").trim(), asset]));
  // Keep Airtable Media Asset ids on the timed-script (rec…). Item-4 internal
  // asset ids are ephemeral hex and break reopen/attach after Phase 6 SoR.
  timeline.segments.forEach((segment, index) => {
    const matched = byMedia.get(String(segment.asset_id || "").trim()) || orderedAssets[index];
    const mediaId = String(matched?.media_asset_record_id || "").trim();
    if (/^rec[A-Za-z0-9]+$/.test(mediaId)) segment.asset_id = mediaId;
  });

  const script = exactVoiceoverText(timeline);
  const markdown = formatTimedScriptMarkdown(timeline);
  // A former silent Photo Set must not retain the slides route marker once
  // the operator explicitly requests a narrated short.
  const priorNotes = String(f(requestRecord, "Production_Notes") || "")
    .split(/\r?\n/).filter((line) => !/^\s*ez-package=slides\s*$/i.test(line)).join("\n");
  const notes = withProductionPhotoWaitManual(mergeTimedScriptNotes(priorNotes, timeline));
  const stampedNotes = /idea-vo-timeline=/i.test(notes)
    ? notes
    : `${notes}\nidea-vo-timeline=1`.trim();
  const duration = Math.max(5, Math.round(Number(timeline.duration_seconds) || 0));
  requestRecord = await item4UpdateRequestState(env, requestRecord.id, {
    Master_Content_Type: "Vertical Short Video",
    Voiceover_Mode: "Yes",
    Background_Music_Mode: "Yes",
    Thumbnail_Mode: "Yes",
    Script_Mode: "Force exact",
    Requested_Script: script,
    Video_Duration_Seconds: duration,
    Voiceover_Tail_Seconds: 0,
    Video_Clip_Count_Mode: "Exact",
    Video_Clip_Count_Exact: timeline.segments.length,
    Carousel_Image_Mode: "Manual Upload",
    Production_Notes: stampedNotes.slice(0, 10000),
  });

  // Accept the idea all the way to Production Approve: plan + crops, stills already attached.
  // Do not I3/I4 promote — Joseph still taps Approve on Production.
  // Plan failures must not 500 after the timeline/stills are already saved.
  // A prior Photo Set plan can say Ready while containing only native still
  // destinations. Rebuild that plan for VO shorts and deactivate old draft
  // photo outputs rather than opening a timed script with a silent plan.
  if (previouslyPhotoOnly || String(f(requestRecord, "Studio_Output_Plan_Status") || "").trim() !== "Ready") {
    try {
      const planCall = studioInternalJsonRequest(`/api/production-requests/${requestRecord.id}/plan`, {
        platforms: [...AUTONOMOUS_STANDARD_PLATFORMS],
        overrides: autonomousPlanOverrides("Vertical Short Video"),
        extras: autonomousPlanExtras(),
        package: "video",
        skip_fbs1_guard: true,
      });
      await buildItem4OutputPlan(planCall.request, env, planCall.url, authorization);
      requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id);
    } catch (error) {
      console.warn("idea timeline plan failed after stills saved", requestRecord.id, error);
      requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id).catch(() => requestRecord);
      // Do not leave an old photo-only plan labelled Ready after VO conversion.
      if (previouslyPhotoOnly) requestRecord = await item4UpdateRequestState(env, requestRecord.id, {
        Studio_Output_Plan_Status: "Needs Review",
        Studio_Item4_State: "Assets Ready",
      });
    }
  }

  let variantStatus = String(f(requestRecord, "Studio_Variant_Status") || "").trim();
  if (variantStatus !== "Ready" && variantStatus !== "Not Needed") {
    // Create Timeline is an interactive request. Variant preparation can be expensive
    // (Drive reads + crop queue writes) and must not make this request fail after the
    // timeline/stills have already been saved. Leave variants queued for the normal
    // continuation/cron path and return the production draft immediately.
    if (ctx?.waitUntil) {
      ctx.waitUntil((async () => {
        try {
          let current = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id);
          let reconciled = await item4ReconcileVariants(env, current.id, current).catch(() => null);
          if (reconciled?.record) current = reconciled.record;
          const queued = Array.isArray(reconciled?.queue_rows) && reconciled.queue_rows.length;
          if (!autonomousPlanVariantsReady(current, reconciled) && !queued) {
            const variantsCall = studioInternalJsonRequest(`/api/production-requests/${current.id}/variants`, {});
            await prepareItem4Variants(variantsCall.request, env, variantsCall.url, authorization, ctx);
          }
        } catch (error) {
          console.warn("idea timeline async variant prepare failed", requestRecord.id, error);
        }
      })());
    }
  }

  const assetsCount = item4AssetManifest(requestRecord).length;
  const planReady = String(f(requestRecord, "Studio_Output_Plan_Status") || "").trim() === "Ready";
  variantStatus = String(f(requestRecord, "Studio_Variant_Status") || "").trim();
  const variantsReady = variantStatus === "Ready"
    || variantStatus === "Not Needed"
    || autonomousPlanVariantsReady(requestRecord);
  const readyForApproval = assetsCount >= 2 && planReady && variantsReady;
  requestRecord = await item4UpdateRequestState(env, requestRecord.id, {
    Request_Status: convertPromotedSilent ? "Promoted" : "Ready",
    Studio_Master_Asset_Status: assetsCount >= 2 ? "Ready" : (f(requestRecord, "Studio_Master_Asset_Status") || "None"),
    Studio_Item4_State: readyForApproval ? "Plan Ready" : (planReady ? "Plan Ready" : "Assets Ready"),
  });
  if (convertPromotedSilent) {
    try {
      const contentId = studioFirstLinkedId(f(requestRecord, "Promoted_Content_Item"))
        || studioFirstLinkedId(f(idea, "Content Items"))
        || String(f(idea, "Promoted_Content_Record_ID") || "").trim();
      if (contentId) {
        await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentId, {
          method: "PATCH",
          body: JSON.stringify({
            fields: { Content_Type: "Vertical Short Video" },
            typecast: true,
          }),
        });
        await syncProductionRequestDirectivesToContentItem(env, requestRecord, contentId, { invalidateVoiceover: true });
        const content = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentId);
        const outputIds = (Array.isArray(f(content, "Platform Outputs")) ? f(content, "Platform Outputs") : [])
          .map((id) => String(id || "").trim())
          .filter((id) => /^rec[A-Za-z0-9]+$/.test(id));
        for (const outputId of outputIds) {
          const output = await airtableFetch(env, STUDIO_PLATFORM_OUTPUT_TABLE, outputId).catch(() => null);
          const renderStatus = String(f(output, "Render_Status") || "");
          const outputStatus = String(f(output, "Output_Status") || "");
          const review = String(f(output, "Review_Status") || "");
          const locked = ["Approved for Publishing", "Published", "Scheduled", "Publishing"].includes(outputStatus)
            || review === "Approved"
            || Boolean(f(output, "Published_At"));
          if (!output || locked || !/native photo/i.test(renderStatus)) continue;
          await airtableFetch(env, STUDIO_PLATFORM_OUTPUT_TABLE, outputId, {
            method: "PATCH",
            body: JSON.stringify({ fields: { Do_Not_Publish: true }, typecast: false }),
          }).catch((error) => console.warn("silent photo output retire failed", outputId, error));
        }
      }
      await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id, {
        method: "PATCH",
        body: JSON.stringify({ fields: { Studio_Production_Job_JSON: null }, typecast: false }),
      });
      const resume = enqueueStudioProductionJob(env, requestRecord.id).catch((error) => {
        console.warn("voiceover conversion produce enqueue failed", requestRecord.id, error);
      });
      if (ctx?.waitUntil) ctx.waitUntil(resume);
      else await resume;
    } catch (error) {
      console.warn("promoted silent package voiceover handoff failed", requestRecord.id, error);
    }
  }

  const ideaNotes = mergeIdeaProductionNotes(f(idea, "Production_Config_Notes"), undefined, mediaIds);
  idea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id, {
    method: "PATCH",
    body: JSON.stringify({
      fields: {
        Production_Content_Type: "Vertical Short Video",
        Production_Include_Voiceover: "Yes",
        Production_Video_Clip_Count: timeline.segments.length,
        Production_Carousel_Image_Mode: "Manual Upload",
        Studio_Matched_Media_Assets: mediaIds,
        Studio_Photo_Wait_Status: "Not Needed",
        Production_Config_Notes: ideaNotes,
        Candidate_Status: convertPromotedSilent
          ? "Promoted"
          : (String(f(idea, "Candidate_Status") || "").trim() === "On Hold" ? "On Hold" : "Approved"),
      },
      typecast: true,
    }),
  });

  return respond(request, env, {
    ok: true,
    source: writer.source,
    markdown,
    requested_script: script,
    duration_seconds: timeline.duration_seconds,
    scene_count: timeline.segments.length,
    ready_for_approval: readyForApproval,
    waiting_variants: planReady && !variantsReady,
    stills: mediaIds.map((id) => {
      const row = (picked.catalog.find((item) => item.id === id) || picked.selected.find((item) => item.id === id) || {});
      return {
        id,
        name: row.name || "",
        location: row.location || "",
        preview_path: `/api/media-assets/${id}/preview`,
      };
    }),
    timeline,
    record: mapIdea(idea),
    // Stamp Candidate_Title onto the response. Airtable has no Idea_Title field,
    // and partial update payloads can omit Idea_Candidate — Studio needs this for
    // the Production heading. This is not Requested_Title / the on-post title.
    production_request: mapProductionRequest(requestRecord, title),
    message: readyForApproval
      ? `Ready for Production Approve: ${timeline.segments.length} scenes, ${Number(timeline.duration_seconds).toFixed(0)} seconds, named stills attached. Open Production and tap Approve. This does not publish.`
      : `Timeline and stills are on Production (${timeline.segments.length} scenes). Platform crops are still finishing — open Production and Approve when crops say Ready. This does not publish.`,
  }, readyForApproval ? 200 : 202);
}
/*__STUDIO_WORKER_END:createIdeaTimedScriptRoute__*/
