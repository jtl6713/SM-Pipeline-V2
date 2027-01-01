import {pendingVariantAdmissionEnabled,pendingVariantAdmissionScope} from "./canonical-admission-batch.mjs";
import {ideaHandoffClock} from "./idea-production-handoff-sla.mjs";
import { calendarStore, runKeyDates } from "./key-dates.mjs";
import { commitKeyDateIdea } from "./supabase-pipeline-reads.mjs";
import { resumeStamp, resumeHistoricalStamp } from "./historical-stamp-4874.mjs";
import { promotionReadAttempts } from "./submitted-approval-recovery.mjs";
import {mayYieldReadyVariantTurn,scheduledPhotoPromotionOptions,verifiedPhotoAdmissionEntry} from "./ready-production-short-turn.mjs";
import { selectedCommittedRoute, restoredCommittedRoute, photoReadyCommittedContinuation, ordinaryPhotoReadyDraft, photoReadyDraftEvidence, photoReadyRoutePlan, photoReadyRoutePlanMatches, verifyPhotoReadyCatalog, photoReadyRematchDecision, photoReadyUnmaterializedPlanRows, recordVerifiedPhotoReadySelection } from "./photo-ready-auto-route.mjs";
import { readProductionPressure, ordinaryDraftPressureCandidate } from "./production-intake-pressure.mjs";
import { automaticSelectedIdeaAdmission, readyProductionIdeaPlan as selectedAdmissionPlan, validateAutomaticSelection, monitorReadyProductionRequest as monitorReadyProductionRequestImpl } from "./idea-auto-selected-admission.mjs";
import {factoryCreativeQaState} from "./factory-creative-qa-2593.mjs";
import { resolveReadyProductionRequest, verifyReadyProductionDelivery,recoverExistingAutomaticLibrary,reconcileAutonomousPlanOutputSpilloverImpl,discoverAssetReadyProductionDraftsImpl, preparedLibraryDraftPriority } from "./ready-production-delivery.mjs";
import { hasSelectedVoMarker, selectedVoAcceptedMarker, selectedVoReady, selectedVoDeliveryIdentity } from "./selected-voiceover-intake.mjs";
import { runStagedPublicReceiptRecovery } from "./staged-public-receipt-recovery.mjs";
import { factoryProfileBatchStatus } from "./factory-profile-quality-census.mjs";
import { windowsOutageGuardedScheduler, windowsOutagePublishBlock, guardedTiktokEmailEligible } from "./windows-outage-control.mjs";
import {ordinaryTikTokSchedule} from "./staged-fresh-video-policy.mjs";
import { newIdeaProductionCapture, isExplicitManualIdea } from "./production-mode-capture.mjs";
import { storyFirstAutomaticHandoffEnabled, hasStoryHandoffApproval } from "./story-first-automatic-handoff.mjs";
import { automaticEzIdeaKind, automaticEzAcceptanceMarked, automaticEzAcceptedContext, automaticEzIntakeEnabled, hasAutomaticEzIntakeMarker, automaticEzDestinationPlanMatches } from "./automatic-ez-intake.mjs";
import { productionModeRoutingEnabled, assertManualListSchemaReady } from "./manual-production-list.mjs";
import { carouselCronCandidateAdmission } from "./carousel-cron-legacy-admission.mjs";
import { pulseBlankParentCarouselRepair } from "./carousel-blank-parent-repair.mjs";
import {listReconcileDeskOrAirtable,clearFreshYoutubeRetryCooldown} from "./reconcile-desk-or-airtable.mjs";
import { runnerWorkerLease, startRunnerWorkerLeaseHeartbeat } from "./worker-shared-admission.mjs";
import { globalWorkloadEnabled, globalWorkloadAdmission, globalWorkloadRpc, startGlobalWorkloadHeartbeat } from "./global-workload-coordinator.mjs";
import { protectedMediaReworkSummary } from "./factory-protected-media-rework.mjs";
import {
  FACTORY_HANDOFF_SIGNATURE,
  scanRecentProductionFactoryHandoffs,
  auditFactoryCardProjection,
} from "./quality-factory-handoff.mjs";
import { metaReviewRecoverySummary } from "./meta-review-recovery-attention.mjs";
import { matchNewlyCreatedIdeaPhotos } from "./worker-functions-03.mjs";
import { readIgPublishLease, markIgLeaseRecovered, igPublishLeaseEnabled } from "./qa-ig-publish-lease.mjs";
import { evaluateReviewPackage, verifyReviewImages, factoryReviewVisibility, factoryApprovalHoldReleaseEligibility } from "./review-package-readiness.mjs";
import { PREFLIGHT_KEY, verifiedSchedulingPreflight } from "./scheduling-approval-preflight.mjs";
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
import { autonomousPlanOutputSpilloverRepair } from "./autonomous-plan-output-recovery.mjs";
import { item4DestinationParity } from "./item4-plan-integrity.mjs";
import { ownerPhotoSetPlan, ownerPhotoSetPlanMatches, ownerPhotoSetResumeType, ownerPhotoSetReplanContext, ownerPhotoPrepareEvidence, enqueueOwnerPhotoPrepare } from "./owner-photo-set-plan-4522.mjs";
import { vibeAutoReviewVerifiedSource } from "./vibe-auto-review.mjs";
import { verifyFactoryRenderedMedia } from "./factory-producer-render-evidence.mjs";
import { appendVerifiedLibraryAssets } from "./factory-producer-library-append.mjs";
import { applyGroundedMediaEdits } from "./factory-producer-media-edits.mjs";
import { validateProducerPlan, planSelectiveRework } from "./conversational-producer-plan.mjs";
import { interpretFactoryProducerFeedback } from "./factory-producer-feedback.mjs";
import { factoryRevisionReplay, normalizeFactoryReceiptNote, factoryRevisionActiveRender } from "./factory-revision-receipt.mjs";
import { factoryRevisionIdentity, readFactoryRevisionReceipt, loadFactoryRevisionSnapshot, acceptFactoryRevisionAtomic, factoryRevisionScopeMatches } from "./factory-revision-atomic.mjs";
import { summarizeAutonomousVerification } from "./autonomous-verification-recovery.mjs";
import { FACEBOOK_PENDING_FINALIZE_FORMULA, fb3FinalizeEligible, selectFb3FinalizeBatch } from "./facebook-photo-finalize-priority.mjs";
import { FACEBOOK_REEL_POLL_FORMULA, facebookReelPollVideoId, facebookReelPollEligible, selectFacebookReelPollBatch } from "./facebook-reel-finalize-priority.mjs";
import { scanApprovedPastDueOutputs, classifyApprovedPastDue, STALE_PUBLISHED_RECEIPT_FORMULA, publishedReceiptRepairReason } from "./approved-past-due-quality.mjs";
import { QUALITY_RECOVERY_LEDGER_TABLE, persistVerifiedRecoveryInAirtable } from "./qa-recovery-ledger.mjs";
import { scanOutstandingFailedOutputs, describeFailedOutput, facebookRateLimitResetReason, facebookSpamHeldRescheduleReason } from "./failed-output-monitor.mjs";
import { META_SPAM_HELD_CANDIDATES, runMetaSpamHeldSchedule } from "./meta-spam-autonomous-schedule.mjs";
import { buildExceptionRecoveryCenter } from "./exception-recovery-center.mjs";
import { classifyApprovedPastDueOutput } from "./approved-past-due-recovery-triage.mjs";
import { assessFreshSupabasePublish } from "./approved-publish-flow.mjs";
import { recoverAuditedOverdueMae } from "./overdue-mae-recovery.mjs";
import { STORY_2915_ID, story2915DispatchFence, verifyStory2915Bytes } from "./story-expired-generation-2915.mjs";
import { EXCEPTION_MESSAGES_TABLE, RECOVERY_RECORD_ID, prepareRecoveryConversationMessage, normalizeRecoveryConversation } from "./exception-recovery-conversation.mjs";
import { assessRecoveryPreflight } from "./exception-recovery-preflight.mjs";
import { withExceptionConversationLock } from "./exception-recovery-lock.mjs";
import { verifyExistingProviderReceipt } from "./exception-recovery-receipt.mjs";
import { reconcileExceptionCensus } from "./exception-recovery-counts.mjs";
import { buildFrozenCensusPartition, buildFrozenQaPartition } from "./exception-observation-partitions.mjs";
import { QA_HOME_FAILED_CANDIDATE_FORMULA, qaHomePastDueCandidateFormula, classifyQualityAgentHomeBuckets } from "./quality-agent-home-parity.mjs";
import { compareHomeSnapshotToExceptionCensus } from "./exception-recovery-home-parity.mjs";
import { readExceptionRecoveryCensusCache, persistExceptionRecoveryCensusCache } from "./exception-recovery-census-cache.mjs";
import { FB3_ACTION, RECEIPT_REPAIR_ACTION, executeFb3AdminRecovery, executeApprovedReceiptRepair } from "./exception-recovery-actions.mjs";
import { actionApprovalAudit, actionOutcomeAudit } from "./exception-recovery-action-audit.mjs";
import { exceptionRecoveryMutationsEnabled } from "./exception-recovery-rollout.mjs";
import { verifyAuthenticatedYouTubeReceipt, verifyAuthenticatedInstagramReceipt } from "./exception-recovery-authenticated-receipt.mjs";
import {isExactFbs4,readExactFbs4} from "./fbs4-exact-receipt-3096.mjs";
import { contentIdForRecoveryOutput, verifyRecoveryProfileChain, withVerifiedRecoveryProfile, verifiedRecoveryChannelId } from "./exception-recovery-profile-chain.mjs";
import { runPublicationRecovery, publicationRecoveryStatus, readRecoveryState, recoveryStateKey } from "./exception-recovery-background.mjs";
import { recoveryAuditFields, normalizeRecoveryHistory } from "./exception-recovery-history.mjs";
import { RECOVERY_SIGNATURE, recoverySnapshot, recoveryBlock, receiptBlock } from "./exception-recovery-autonomous.mjs";
import { studioIdeaTitleKey, studioFindRecentDuplicateTitle } from "./idea-title-uniqueness.mjs";
import { selectTargetedScheduleOverages } from "./targeted-schedule-selection.mjs";
import { readStudioProfileSummary, validVerifiedStudioSummary } from "./profile-summary-controller.mjs";
import { homeOutputContribution, homeIdeaContribution, homeApprovedUpcomingAt, combineHomeContributions } from "./profile-summary-classification.mjs";
import { homeApprovedCalendarCounts } from "./home-approved-calendar-counts.mjs";
import { instagramStoryReplyAllowsContinuation, instagramStoryRateLimitScratch } from "./instagram-story-reconcile-reply.mjs";
import { countPendingPlatformDispatch } from "./overview-dispatch-counts.mjs";
import {
  claimProfilesOverviewRefresh,
  patchProfilesOverviewRefreshState,
  publicProfilesOverviewRefreshState,
  readProfilesOverviewRefreshStateRecord,
  publishProfilesOverviewGeneration,
} from "./profiles-overview-refresh.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { reconcileCreativeMasterAtFactoryApproval } from "./creative-master-factory-guard.mjs";
import { creativeSettingName, parseCreativeGuidance, resolveCreativeGuidance, validateCreativeGuidancePatch } from "./profile-creative-guidance.mjs";
import { ownerGenerationSettingName, parseOwnerGenerationGuidance, validateOwnerGenerationPrompt, effectiveGenerationLayers, effectiveGenerationPrompt } from "./owner-generation-guidance.mjs";
import { resolveOwnerOrganizationForProfile, loadOwnerGenerationForProfile } from "./owner-generation-supabase.mjs";
import {
  reconcileScheduleReservation,
  scheduleReservationAuthorityEnabled,
  scheduleReservationLaneEnabled,
  SCHEDULE_RESERVATION_STATES,
} from "./schedule-reservation-authority.mjs";
import { runAtomicScheduleTransaction } from "./schedule-reservation-transaction.mjs";
import {
  listScheduleReservationSnapshots,
  readScheduleReservationQualityLatest,
  scheduleReservationAuthoritativeIso,
  scheduleReservationDriftFinding,
  scheduleReservationRecoveryObservation,
  scheduleReservationSnapshotFindings,
  writeScheduleReservationQualityLatest,
} from "./schedule-reservation-quality.mjs";
import { factoryBatchRolloutPolicy, factoryBatchRolloutAcceptsOutput, factoryBatchRolloutAcceptsIds } from "./factory-batch-rollout.mjs";
import {
  factoryBatchEnqueue, factoryBatchRead, factoryBatchList, factoryBatchListGlobal,
  factoryBatchDrain, factoryBatchRetry, factoryBatchSummary, factoryBatchCounts,
  factoryBatchQualitySignals, factoryBatchNeedsAttention, factoryBatchReconcile, factoryBatchCronScan,
  factoryBatchReadProfileClaim,
  factoryBatchCronSelectJobs, factoryBatchCronReceiptCandidates, factoryBatchFailureRouted, factoryBatchFailure,
  factoryBatchMarkRemoved, factoryBatchMarkAlreadySatisfied,
  factoryBatchMarkExceptionRouted, factoryBatchRetryTransientOnce, factoryBatchRetryOriginalIntentOnce,
  factoryBatchReconcileSupabaseApprovalReceipts,
  factoryBatchLock, factoryBatchUnlock,
  factoryBatchActiveIndexProfiles, factoryBatchActiveIndexCandidates, factoryBatchIndexRemember,
} from "./factory-approval-queue.mjs";
import {
  READY_PRODUCTION_MAX_CONCURRENCY,
  readyProductionClaim,
  readyProductionRecordAdmissionDeferral,
  readyProductionRead,
  readyProductionEnqueue,
  readyProductionRecoverVerifiedVibeBridge,
  readyProductionFailure,
  readyProductionFinishClaim,
  readyProductionListPage,
  readyProductionOutputsAwaitingFinalApproval,
  readyProductionSelectJobs,
} from "./ready-production-queue.mjs";
import { factoryGlobalPolicy, factoryGlobalAcceptsOutput } from "./factory-batch-global-policy.mjs";
import {
  factorySupabaseApprovalRows, factorySupabaseApprovalDisposition,
  factorySupabaseGroupPreflight, factorySupabaseApproveOutput,
} from "./factory-supabase-approval.mjs";
import { factoryHeldReviewDecision } from "./factory-held-review.mjs";
import { releaseFactoryHoldInSupabase } from "./factory-hold-release.mjs";
import {reviewResolveCandidate,reviewResolvePilotOutput,resolveFactoryGalleryReview} from "./factory-review-resolve.mjs";
import { assertFactoryCreativeQaDeleteSafe } from "./factory-creative-qa-delete-gate.mjs";
import { assertSupabaseNativeGalleryPublicationPackage, preflightNycOwnerGalleryApproval } from "./native-gallery-package-guard.mjs";
import { originalFactoryIntent, originalIntentCoversGallery, isOriginalIntentFailure } from "./factory-original-intent.mjs";
import { factoryObservedApprovalProgress, factoryCanonicalCompletedReceiptRead } from "./factory-approval-observed-progress.mjs";
import { factoryBoundedActiveDiscovery } from "./factory-approval-active-discovery.mjs";
import { readFactoryGlobalRolloutHealth } from "./factory-global-rollout-health.mjs";
import {
  factoryOutputClaimInspect, factoryOutputClaimReserve, factoryOutputClaimReclaimIfSafe,
  factoryOutputClaimAssertNotTransferred,
} from "./factory-approval-output-claims.mjs";
import {
  factoryApprovalGroupPlan, factoryApprovalGroupEnqueue, factoryApprovalGroupRead,
  factoryApprovalGroupResume, factoryApprovalGroupStatus, factoryApprovalGroupRetryFailures,
  factoryApprovalGroupCanReuseForNewSubmission,
  factoryApprovalGroupList, factoryApprovalGroupCronScan,
} from "./factory-approval-groups.mjs";
import { createProfileOnboarding } from "./profile-onboarding.mjs";
import {
  studioFactoryOpsReadSource,
  studioHomeReadSource,
  studioWriteSource,
  studioAssetsReadSource,
  studioPhase6WriteSource,
  studioSupabaseConfigured,
  listSupabaseAssetLibraryRecords,
  readSupabaseMaeOutput,
  readSupabaseCreativeMasterContent,
  listSupabaseOutputCensusPage,
  captureSupabaseExceptionObservation,
  readSupabaseExceptionObservation,
  bindSupabaseExceptionObservationHome,
  listSupabaseExceptionObservationPage,
  listSupabaseDeskHealOutputs,
  listSupabaseDeskInventoryRequests,
  listSupabaseQualityRecoveryPage,
  listSupabasePipelineOutputs,
  listSupabaseScheduleGrid,
  listSupabaseContentItems,
  listSupabaseOverviewPack,
  listSupabaseIdeasForProfile,
  listSupabaseFactoryDeskPack,
  listSupabaseContentProfiles,
  listSupabaseOpsPublishOutputs,
  listSupabaseA3ClassifyMedia,
  listSupabaseOversizedMedia,
  listSupabaseIdeaLane,
  listSupabaseAutonomousDraftRequests,
  listSupabaseReadyAutomaticLibraryDrafts,
  listOpenSupabaseIdeaBatches,
  listSupabaseOpenProductionRequestsForIdea,
  readSupabasePipelineSetting,
  listSupabasePipelineSettingsByNames,
  readSupabaseShapedOutput,
  readSupabaseShapedContentItem,
  readSupabaseContentProfile,
  readSupabaseExactMediaFamily,
  studioUpsertSettingOnSupabase,
  syncAllProfilesPipelineToSupabase,
  syncProfilePipelineToSupabase,
  syncAirtableOutputRowToSupabase,
  supabaseRest,
  STUDIO_SUPABASE_PIPELINE_READ_ROUTES,
  STUDIO_SUPABASE_PHASE4_READ_ROUTES,
  STUDIO_SUPABASE_READ_ROUTES,
} from "./supabase-pipeline-reads.mjs";
import {
  classifyPromotedOrphanIdea,
  isPromotedOrphanIdea,
  PROMOTED_ORPHAN_HEAL_LIMIT,
  PROMOTED_ORPHAN_MIN_AGE_MS,
} from "./promoted-orphan-ideas.mjs";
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
  classifyUnclassifiedRenderedReadyForReview,
  classifyPublishedStatusDrift,
  classifyPhantomRerender,
  classifyPreparingGap,
  classifyProduceJob,
  classifyPromotedNotRfr,
  classifyPublishDispatch,
  classifyPublishFailed,
  classifyPublishLiveFailedStatus,
  classifyTtd0RouteBlankDraft,
  classifyFacebookPublishRateLimit,
  classifyFacebookStoryRateLimit,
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
  azOutputLockHeld,
  azOutputLockIsFresh,
  azOutputLockToken,
  canonicalFinishedDestinationKey,
  capFinishedPlanItems,
  finishedCompanionStoryFields,
  finishedStoryTeaserClipFlags,
  isHorizontalFinishedAspect,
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
  AUTONOMOUS_EXPECTED_OUTPUTS_PER_IDEA,
  GLOBAL_IDEA_TARGET_SETTING,
  parseGlobalIdeaTarget,
  globalIdeaPipelineLoad,
  globalAutomaticIdeaBudget,
  autonomousIdeasForOutputDeficit,
  autonomousDailyIdeaBudget,
  loadVerifiedAutonomousCityScores,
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
  autonomousLibraryRecoveryEvidence,
  autonomousCanonicalContentType,
  autonomousPlanExtras,
  autonomousPlanOverrides,
  autonomousItem4Platforms,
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
  pickNarrationVoiceFromProfiles,
  resolveAutonomousNarrationVoice,
  parseAutonomousPick,
  parseRssItemTitles,
  summarizeObservations,
  youtubePublishedAfterIso,
} from "./autonomous-produce.mjs";
import { exploreIdeaNeedsApproval, ideaAutoListenContentType, ideaManagePhotoPauseActive, ideaProductionConfigFields, mergeIdeaProductionNotes, mergeProductionRequestNotes, parseIdeaMachineNotes, parseIdeaNotedMediaIds, productionNotesForPromotionHandoff, productionPhotoWaitAutoOff, productionPhotoWaitRejectedIds, shouldAttachPhotoWaitAssets, withIdeaManagePhotoPause, withoutIdeaManagePhotoPause, withProductionPhotoWaitManual } from "./idea-photo-wait.mjs";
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
  isOpsRenderQueueCandidate,
  isRenderQueueWaitingStatus,
  remotionHealthLooksBusy,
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
  maeScheduleConflicts,
  maeScheduleLaneKey,
  maeScheduleNextSlot,
  maeTimeZoneFromTheme,
  maeZonedDateTimeParts,
} from "./mae-schedule.mjs";
import {
  SCHEDULE_REGEN_JOBS_SETTING,
  SCHEDULE_REGEN_OVERNIGHT_SETTING,
  SCHEDULE_REGEN_OVERNIGHT_PLATFORMS,
  SCHEDULE_REGEN_OVERNIGHT_OUTPUT_TYPES,
  SCHEDULE_REGEN_POSTS_PER_SLICE,
  SCHEDULE_REGEN_PLAN_SLOTS_PER_SLICE,
  SCHEDULE_REGEN_MAX_SLICES_PER_DRAIN,
  SCHEDULE_REGEN_LIVE_LEASE_MS,
  SCHEDULE_REGEN_DRAIN_LEASE_MS,
  SCHEDULE_REGEN_DRAIN_LEASE_HEARTBEAT_MS,
  scheduleRegenDrainLeaseIsLive,
  createScheduleRegenJob,
  scheduleRegenCandidateFilterFormula,
  emptyScheduleRegenJobStore,
  parseScheduleRegenJobStore,
  pruneScheduleRegenJobStore,
  scheduleRegenCombinationKey,
  scheduleRegenJobCounts,
  scheduleRegenProgressMessage,
  summarizeScheduleRegenJob,
  canonicalizeScheduleRegenPlatform,
  canonicalizeScheduleRegenOutputType,
  scheduleRegenJobIsStale,
  reclaimStaleScheduleRegenJob,
  scheduleRegenComboHasRemainingPlan,
  scheduleRegenComboPlanComplete,
  scheduleRegenComboNeedsPlanning,
  scheduleRegenComboNeedsWork,
  scheduleRegenComboIsOrphanProcessing,
  scheduleRegenComboIsEmptyLane,
  preferScheduleRegenJobStore,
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
  anotherCutFromUnused,
  capVibeCutPlanItems,
  defaultVibeCutConfig,
  isHorizontalVibeCutAspect,
  isVibeCutNotes,
  mergeVibeCutIntoNotes,
  parseVibeCutDirective,
  proposeVibeCuts,
  provisionalSelectsFromDuration,
  selectsFromSceneTimestamps,
  vibeCutProductionDefaults,
  vibeCutRenderSettings,
  validateVibeCutSourceAssets,
} from "./vibe-cut.mjs";
import {
  capabilityMatrixResponse,
  studioApplyEngagementAction,
  studioEngagementCron,
  studioEngagementInsights,
  studioListEngagementRecommendations,
  studioLoadEngagementSettings,
  studioRunEngagementDiscovery,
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
  HttpError,
  AIRTABLE_SLOT_FAIL_FAST_MS,
  ITEM4_MEDIA_ASSET_TABLE,
  STUDIO_OCCUPIED_LIST_LIMIT,
  ITEM4_VARIANT_QUEUE_TABLE,
  STUDIO_P1_SCENARIO_ID,
  PRODUCTION_REQUEST_TABLE,
  PRODUCTION_REQUEST_OUTPUT_TABLE,
  PR_PLATFORMS,
  STUDIO_YOUTUBE_AUTONOMOUS_HARVEST_SETTING,
  STUDIO_YOUTUBE_AUTONOMOUS_HARVEST_TTL_MS,
  OUTPUT_LIST_FIELDS,
  PHASE6_DEFAULT_VOICE_ID,
  STUDIO_RENDER_QUEUE_ACTIVE_FORMULA,
  STUDIO_CONTINUATION_CANDIDATE_FORMULA,
  STUDIO_PUBLISH_RECONCILE_FORMULA,
  STUDIO_OVERDUE_SCHEDULED_FORMULA,
  STUDIO_PROFILES_OVERVIEW_CACHE_MS,
  STUDIO_PROFILES_OVERVIEW_SUPABASE_CACHE_MS,
  STUDIO_PROFILES_OVERVIEW_IDEAS_REFRESH_MS,
  STUDIO_PROFILES_OVERVIEW_SNAPSHOT_KEY,
  STUDIO_PROFILES_OVERVIEW_BUILD_BUDGET_MS,
  STUDIO_PROFILES_OVERVIEW_RESOLVE_BUDGET_MS,
  STUDIO_PROFILES_OVERVIEW_OUTPUT_LIMIT,
  STUDIO_PROFILES_OVERVIEW_IDEA_LIMIT,
  studioProfilesOverviewCache,
  REPAIR_LEASE_NOTE_PREFIX,
  REPAIR_LEASE_TABLE_ID,
  REPAIR_CONTROL_SCENARIOS,
  REPAIR_LEASE_MAX_MS,
  REPAIR_LEASE_MIN_MS,
  ITEM7_EXACT_STAGE_CONFIG,
  ITEM6_REPLACE_ACTIVE_STATES,
  ITEM6_REPLACE_COMMON_FIELDS,
  ITEM6_REPLACE_PLATFORM_FIELDS,
  STUDIO_IDEA_I1_SCENARIO_ID,
  STUDIO_A1S_SCENARIO_ID,
  STUDIO_A1M_SCENARIO_ID,
  STUDIO_A2_SCENARIO_ID,
  STUDIO_A2B_SCENARIO_ID,
  STUDIO_A3_SCENARIO_ID,
  STUDIO_A4_SCENARIO_ID,
  STUDIO_A3_CLASSIFY_VIEW_ID,
  STUDIO_A2_EMPTY_MAX_OPERATIONS,
  STUDIO_PIPELINE_SETTINGS_TABLE_ID,
  STUDIO_PUB1_VIEW_ID,
  STUDIO_PUB2_VIEW_ID,
  STUDIO_PUB3_VIEW_ID,
  STUDIO_A1S_OVERSIZE_BYTES,
  STUDIO_I1_LAST_DAILY_SETTING,
  STUDIO_AUTONOMOUS_LAST_SETTING,
  STUDIO_IDEA_PROFILE_TABLE_ID,
  STUDIO_IDEA_BATCH_TABLE_ID,
  STUDIO_IDEA_MIN_COUNT,
  STUDIO_IDEA_MAX_COUNT,
  STUDIO_IDEA_ALLOWED_QUALITIES,
  DESK_OUTPUT_IDENTITY_KINDS,
  studioAiApiPreferenceCache,
  AUTONOMOUS_OPEN_IDEAS_FORMULA,
  TIKTOK_COMPLETE_ERRORS,
  YOUTUBE_COMPLETE_ERRORS,
} from "./worker.js";
import {
  resolveStudioCronAuthorization,
  corsHeaders,
  respond,
  readJsonBody,
  requirePermission,
  requireAnyPermission,
  airtableCooldownWaitMs,
  studioSupabaseWriteThroughOutput,
  airtableBatchUpdate,
  listRecords,
  listRecordsPage,
  f,
  studioOutputIsNativePhoto,
  studioYoutubePublicSourceUrl,
  mapYoutubePrivateSourceDeskRow,
  studioPublishHandoffFields,
  studioEnsureNativePublishSlides,
  pulseAp0cSlides,
  normalizedOutputState,
  mapIdea,
  mapContent,
  outputCreativeAvailable,
  mapOutput,
  googleDriveFileId,
  requestedProfileId,
  studioContentProfileRecordIdForOutput,
  studioThemeForProfile,
  studioCityLabel,
  studioScheduleTimeZoneForProfile,
  studioScheduleTimeZoneForRecord,
  normalizeStudioBackgroundColor,
  studioBackgroundColorForRecord,
  mapStudioContentProfile,
  contentProfileFilterFormula,
  studioApproveAllCandidateFormula,
  listContentProfileRecords,
  resolveAuthorizedContentProfiles, membershipAllowsBrand,
  resolveFactoryReviewResolveAuthorization,
  resolveWorkingContentProfile,
  outputRowsForProductionRequest,
  item4SyncPlanOutputs,
  item4ParseJson,
  item4AssetManifest,
  item4PlanHasVideo,
  loadAuthorizedIdea,
  studioPickSharedAudioMixFields,
  studioSharedRenderRerenderFields,
  studioPatchSiblingVerticalShortOutputs,
  studioSiblingVerticalShortOutputs,
  ideaLibraryFilterFormula,
  ideaLibraryIntakeDate,
  ideaLibraryIsEligibleImage,
  item4ProductionProfileRecord,
  ideaLibraryRejectReason,
  studioProfileRequiresChicagoWatermark,
  studioAssetHasChicagoWatermark,
  studioAssetSourceDriveId,
  attachItem4LibraryAssetIds,
  studioScheduleMs,
  studioOccupiedRowMatchesProfile,
  studioOccupiedFilterFormula,
  studioReadCoalesce,
  studioLoadOccupiedScheduleRows,
  studioInvalidateOccupiedScheduleCache,
  studioOccupiedMsFromRow,
  studioPublishScheduleFields,
  studioResolveStoryPublishIso,
  studioPublishIsDue,
  studioPublishCanDispatchNow,
  studioPromoteDuePublishStatus,
  studioPublishHeldUntilIso,
  buildItem4OutputPlan,
  studioFacebookGraphPublishHeld,
  pipelineStageBackend,
  parseStudioProductionJob,
  studioRequestNotesText,
  enqueueStudioProductionJob,
  studioOutputProductionRequestId,
  loadStudioProductionJobsForOutputs,
  studioLastModifiedStaleFormula,
  studioOutputVoiceoverRequired,
} from "./worker-functions-01.mjs";
import {
  item4PulsePipelineStage,
  readOpsQueueControls,
  readFactoryDeskControls,
  writeFactoryDeskControls,
  loadFactoryIdeaCandidates,
  writeOpsQueueControls,
  studioLoadRenderQueueCandidates,
  item4PulseLetterPython,
  item4PulseP1Python,
  item4DrainAllPendingWork,
  item4VariantManifestPlanComplete,
  item4ReconcileVariants,
  prepareItem4Variants,
  prepareItem4VariantsForScheduledHandoff,
  item4ResumePendingVariants,
  canonicalProductionPlatforms,
  cleanProductionRequestPayload,
  productionRequestDefaultsFromIdea,
  listOpenProductionRequests,
  existingDraftForIdea,
  createDraftForIdea,
  item4SourceToProductionBridgePreflight,
  stripFactoryRevisionNote,
  withFactoryRevisionOpen,
  productionRequestRevisionOpen,
  loadContentPlatformOutputs,
  outputAlreadyApprovedForPublishing,
  arrayOrEmpty,
  studioScheduleHorizonDays,
  studioOccupiedForPlatform,
  studioOccupiedForLane,
  studioSuggestedLocalDatetime,
  studioOccupiedSchedulesOrEmpty,
  studioInsightsLoadObservations,
  studioReadSimilarWatchlist,
  finalizeProductionRequestPromotion,
  promoteProductionRequestViaI3I4,
  loadAuthorizedProductionRequest,
  promotionCompleted,
  waitForPromotionResult,
  ideaPhotoWatchRange,
  ideaPhotoAutoListenContentType,
  ideaHasExplicitPhotoProductionConfig,
} from "./worker-functions-02.mjs";
import {
  evaluateAndMaybeAttachWaitingIdeaPhotos,
  readLibraryCrossScopeSetting,
  mediaAssetProfileScopeForId,
  phase6RecordIdFromPath,
  phase6ParseJson,
  phase6AudioMixFieldsFromPayload,
  phase6ProductionMixAction,
  phase6AssertProductionAudioMixAllowed,
  phase6Text,
  phase6SlidesForOutput,
  phase6FindModule,
  mapPhase6CreativeOutput,
  phase6TitleLockView,
  phase6SlidesWithTitleRenderInput,
  phase6BuildPreviewRenderPackage,
  phase6ScenarioState,
  phase6SetScenarioActive,
  phase6RunAlreadyActiveError,
  phase6PulseOnDemandScenario,
  phase6WaitForOutputStatus,
  phase6StopScenarioVerified,
  phase6CreativeHandoffStatus,
  phase6MakeApiJson,
  cadenceScheduleSync,
  studioFirstLinkedId,
  advanceStudioProductionOutputs,
  listStudioContinuationCandidates,
  pulseOnDemandR2B,
  pulseOnDemandM1,
  pulseOnDemandMakeAdminBridge,
  phase6RunScenario,
  phase6StopExactScenarioExecution,
  phase6WaitForScenarioExecution,
  phase6AdvanceVoicePrepShort,
  studioOutputReadyForPublishApproval,
  studioActivePipelineSettings,
  studioFacebookVideoId,
  studioFacebookNativeCoverRequired,
  studioFacebookNativeCoverUrl,
  studioFacebookCoverAlreadyAttached,
  studioAttachFacebookNativeCover,
  studioFacebookPublicMakeEligible,
  studioPulseAp0PublicAsset,
  studioPulseAp1IgReel,
  studioPulseFbs1,
  studioPulseFbs2,
  studioPulseFbs3,
  studioPulseFbs4,
  studioPulseYtRecord,
  studioPulseTtd0,
  studioPulseTtd1,
  studioPulseTtd2,
  studioPulseTtd3,
  studioPulseFb0,
  studioPulseFb1,
  studioPulseFb2,
  studioPulseFb2r,
  studioPulseFb3,
  studioPulseAp0c,
  studioPulseAp1c,
  studioPulseAp2c,
  studioPulseAp3c,
  studioPulseAp3p,
  studioPulseAp4c,
  studioPulseAp4r,
  studioPulseAp5c,
  studioPulseAp1IgsPoll,
  studioDispatchApprovedPublishNow,
  studioDispatchApprovedPublishTail,
  studioPublishDispatchNote,
  studioStampPublishDispatch,
  studioDispatchApprovedPublishAndSchedule,
  studioHealFailedYoutubeSourceDownloads,
  studioParkStaleYoutubeQuotaPolls,
  overlayLiveTikTokPublishRows,
} from "./worker-functions-03.mjs";

// Shared functions stay live ESM bindings through the compatibility module.
import {
  studioProfilesOverviewAuthKey,
  buildStudioProfilesOverviewRows,
  readStudioProfilesOverviewSnapshot,
  validateStudioProfilesOverviewRows,
  studioIdeaCreateBatch,
  studioIdeaUpdateBatch,
  studioIdeaSetProfileOverrides,
  studioIdeaClearProfileOverrides,
  studioIdeaExecuteBatch,
  studioIdeaRunPythonBatch,
  chicagoNowParts,
  linkedRecordIds,
  mapOperationsProfile,
  studioSettingsByName,
  studioUpsertSetting,
  studioInternalJsonRequest, factoryBatchSubmitRoute,
  studioProfilesOverviewRowsHealthy,
  autonomousHasUsableItem4Plan,
} from "./worker-functions-04.mjs";

export async function studioSaveAutonomousLastRun(env, payload) {
  const previous = await studioLoadAutonomousLastRun(env).catch(() => ({}));
  const merged = mergeAutonomousHourProgress(previous, payload || {});
  const stored = {
    ...merged,
    at: payload?.at || new Date().toISOString(),
  };
  await studioUpsertSetting(
    env,
    STUDIO_AUTONOMOUS_LAST_SETTING,
    JSON.stringify(stored),
    String(stored.skip_reason || stored.status || "autonomous run").slice(0, 500)
  );
  return stored;
}
/*__STUDIO_WORKER_END:studioSaveAutonomousLastRun__*/

export async function studioLoadAutonomousLastRun(env) {
  const row = await studioSettingsByName(env, STUDIO_AUTONOMOUS_LAST_SETTING);
  return parseAutonomousLastRun(f(row, "Setting_Value"));
}
/*__STUDIO_WORKER_END:studioLoadAutonomousLastRun__*/

export async function studioLoadAutonomousRefillScores(env, profiles, { refresh = false, requireLive = false, target = AUTONOMOUS_SCHEDULED_TARGET } = {}) {
  const enabled = (Array.isArray(profiles) ? profiles : []).filter((row) => row?.id);
  if (!enabled.length) return { scores: {}, overview: [], source: "empty" };
  const summaryEnabled = env?.STUDIO_REFILL_PROFILE_SUMMARY_READS === "true";
  if (summaryEnabled && !requireLive) {
    try {
      const summary = await readStudioProfileSummary(env);
      if (validVerifiedStudioSummary(summary, enabled.map((row) => row.id))) {
        const overview = summary.records.filter((row) => enabled.some((profile) => profile.id === row.id));
        return {
          scores: autonomousRefillScoresFromOverview(overview, target),
          overview, source: "durable_summary", target,
        };
      }
    } catch (error) {
      console.warn("Autonomous summary unavailable; requesting authoritative fallback", error);
    }
    // A stale summary is NEVER grounds for creating more Ideas.
    // Use a fresh authoritative scan; if it fails, create nothing.
    refresh = true;
  }
  const authKey = studioProfilesOverviewAuthKey(enabled);
  let rows = [];
  let source = "snapshot";
  const snapshot = await readStudioProfilesOverviewSnapshot(env).catch(() => null);
  if (studioProfilesOverviewRowsHealthy(snapshot?.rows)) rows = snapshot.rows;
  const age = snapshot?.at ? Date.now() - snapshot.at : Infinity;
  const missingProfiles = enabled.some((profile) => !rows.some((row) => row.id === profile.id));
  const stale = !rows.length || missingProfiles || age > Math.max(STUDIO_PROFILES_OVERVIEW_CACHE_MS, 15 * 60 * 1000);
  if (refresh || requireLive || stale) {
    try {
      // The hourly runner passes display-mapped profiles. Resolve their IDs
      // back to full Airtable records before matching outputs and Ideas.
      const raw = await listContentProfileRecords(env, { airtableEgressSource: "autonomous_refill_scan" });
      const byId = new Map(raw.map((profile) => [profile.id, profile]));
      const authoritative = enabled.map((profile) => byId.get(profile.id));
      if (authoritative.some((profile) => !profile?.fields || !f(profile, "Profile_Name"))) {
        throw new Error("Hourly refill cannot resolve complete Content Profile records");
      }
      rows = await buildStudioProfilesOverviewRows(env, authoritative, { commitIdeas: false, airtableEgressSource: "autonomous_refill_scan" });
      validateStudioProfilesOverviewRows(rows, authoritative);
      // Refill scoring is a consumer, not a Home snapshot writer. Only Home's
      // own full authorized-profile build may update the shared durable snapshot.
      source = "live";
    } catch (error) {
      console.warn("autonomous refill overview load failed", error);
      if (requireLive || summaryEnabled || !rows.length) return { scores: {}, overview: [], source: "error", error: String(error?.message || error).slice(0, 180) };
      source = "stale_snapshot";
    }
  }
  const byEnabled = new Set(enabled.map((row) => String(row.id)));
  const overview = (rows || []).filter((row) => byEnabled.has(String(row?.id || "")));
  return {
    scores: autonomousRefillScoresFromOverview(overview, target),
    overview,
    source,
    target,
  };
}
/*__STUDIO_WORKER_END:studioLoadAutonomousRefillScores__*/

export async function studioGlobalAutomaticIdeaInventory(env) {
  // This setting is one shared Pipeline Settings row, not a Content Profile field.
  const setting = await studioSettingsByName(env, GLOBAL_IDEA_TARGET_SETTING);
  const target = parseGlobalIdeaTarget(setting ? f(setting, "Setting_Value") : undefined);
  if (target === null) throw new Error("Global automatic idea target is invalid; expected integer 1–10000");
  // All active city profiles contribute, even if their idea-generator toggle
  // is disabled. Otherwise disabling a profile would artificially free room.
  const profiles = (await listContentProfileRecords(env))
    .filter((record) => Boolean(f(record, "Active")))
    .map(mapOperationsProfile);
  if (!profiles.length) throw new Error("No active Content Profiles available for global idea inventory");
  const refill = await studioLoadAutonomousRefillScores(env, profiles, {
    refresh: true, requireLive: true,
  });
  if (refill.source !== "live") throw new Error("Global idea inventory live scan unavailable");
  const load = globalIdeaPipelineLoad(refill.scores, profiles.map((row) => row.id));
  if (load === null) throw new Error("Global idea inventory incomplete; generation refused");
  return { target, load, remaining_ideas: globalAutomaticIdeaBudget(load, target) };
}
/*__STUDIO_WORKER_END:studioGlobalAutomaticIdeaInventory__*/

export async function harvestAutonomousNewsHeadlines() {
  const titles = [];
  for (const feed of AUTONOMOUS_NEWS_FEEDS) {
    try {
      const response = await fetch(feed, { headers: { "User-Agent": "ChicagoShining-Studio/autonomous" } });
      if (!response.ok) continue;
      titles.push(...parseRssItemTitles(await response.text(), { limit: 8 }));
    } catch (error) {
      console.warn("autonomous news feed failed", feed, error);
    }
  }
  return [...new Set(titles)].slice(0, 8).map((title) => ({ source: "news", title }));
}
/*__STUDIO_WORKER_END:harvestAutonomousNewsHeadlines__*/

export async function harvestAutonomousYoutube(env, options = {}) {
  const queries = autonomousYoutubeQueriesForTheme(options.theme);
  const force = options.force === true;
  if (!force) {
    const cacheRow = await studioSettingsByName(env, STUDIO_YOUTUBE_AUTONOMOUS_HARVEST_SETTING).catch(() => null);
    const raw = String(cacheRow?.fields?.Setting_Value || cacheRow?.fields?.Value || "").trim();
    if (raw) {
      try {
        const cached = JSON.parse(raw);
        const atMs = Date.parse(String(cached?.at || ""));
        if (Number.isFinite(atMs) && Date.now() - atMs < STUDIO_YOUTUBE_AUTONOMOUS_HARVEST_TTL_MS && Array.isArray(cached?.items)) {
          return cached.items;
        }
      } catch {
        /* fall through to live search */
      }
    }
  }
  const settings = await studioActivePipelineSettings(env, ["YOUTUBE_API_KEY"]).catch(() => ({}));
  const youtubeKey = settings.YOUTUBE_API_KEY || env.YOUTUBE_API_KEY;
  if (!youtubeKey) return [];
  const publishedAfter = youtubePublishedAfterIso();
  const query = queries[Math.floor((crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000) * queries.length)];
  const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=date&maxResults=8&publishedAfter=${encodeURIComponent(publishedAfter)}&q=${encodeURIComponent(query)}&key=${encodeURIComponent(youtubeKey)}`;
  try {
    const response = await fetch(searchUrl);
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body?.error) {
      // Stamp empty attempts to avoid quota burn.
      await studioUpsertSetting(
        env,
        STUDIO_YOUTUBE_AUTONOMOUS_HARVEST_SETTING,
        JSON.stringify({ at: new Date().toISOString(), query, items: [], error: true }),
        "Cached YouTube autonomous harvest (search.list ~100 units; 12h TTL)."
      ).catch(() => {});
      return [];
    }
    const items = mapYoutubeSearchItems(body);
    await studioUpsertSetting(
      env,
      STUDIO_YOUTUBE_AUTONOMOUS_HARVEST_SETTING,
      JSON.stringify({ at: new Date().toISOString(), query, items }),
      "Cached YouTube autonomous harvest (search.list ~100 units; 12h TTL)."
    ).catch((error) => console.warn("youtube autonomous harvest cache failed", error));
    return items;
  } catch (error) {
    console.warn("autonomous youtube harvest failed", error);
    return [];
  }
}
/*__STUDIO_WORKER_END:harvestAutonomousYoutube__*/

export async function harvestAutonomousLibraryCatalog(env, subject = "", profileId = "", { refillOnly = false } = {}) {
  if (refillOnly && !/^rec[A-Za-z0-9]{14}$/.test(String(profileId || ""))) throw new Error("Pipeline Refresh profile unavailable");
  const pin = autonomousPreferredSubject(subject);
  // Unattended inventory refill uses only the profile's own library.
  const crossScope = refillOnly ? false : await readLibraryCrossScopeSetting(env);
  const scopeFormula = await mediaAssetProfileScopeForId(env, profileId, { crossScope, includeUnscoped: false });
  let records = null;
  if (studioSupabaseConfigured(env) && (
    studioAssetsReadSource(env) === "supabase"
    || (studioWriteSource(env) === "supabase" && studioPhase6WriteSource(env) === "supabase")
  )) {
    try {
      // Asset-library SoR pages at 500; autonomous harvest still wants up to
      // AUTONOMOUS_LIBRARY_SCAN_CAP rows, so walk offsets until exhausted.
      const want = Math.max(1, Number(AUTONOMOUS_LIBRARY_SCAN_CAP) || 500);
      const pageSize = 500;
      const collected = [];
      let pageOffset = null;
      while (collected.length < want) {
        const packed = await listSupabaseAssetLibraryRecords(env, {
          limit: Math.min(pageSize, want - collected.length),
          offset: pageOffset,
          kind: "photo",
          automaticOriginalPhotos: refillOnly,
          profileId: crossScope ? "" : (profileId || ""),
          query: pin ? String(pin).toLowerCase() : "",
          sortField: "Added_At",
          sortDirection: "desc",
        });
        if (!Array.isArray(packed?.records)) {
          if (refillOnly) throw new Error("Pipeline Refresh inventory unavailable");
          break;
        }
        collected.push(...packed.records);
        if (!packed.has_more || !packed.offset) break;
        pageOffset = packed.offset;
      }
      if (refillOnly || collected.length) records = collected;
    } catch (error) {
      if (refillOnly) throw error;
      console.warn("supabase autonomous library catalog failed; falling back to Airtable", profileId, error);
    }
  }
  // No legacy fallback or unverified inventory for autonomous refill.
  if (refillOnly && !records) throw new Error("Pipeline Refresh inventory unavailable");
  if (!records) {
    try {
      records = await listRecords(env, env.AIRTABLE_MEDIA_TABLE_ID || ITEM4_MEDIA_ASSET_TABLE, {
        limit: AUTONOMOUS_LIBRARY_SCAN_CAP,
        sortField: LIBRARY_ADDED_AT_FIELD,
        sortDirection: "desc",
        fields: [
          "Asset Name",
          "Location",
          "Topic",
          "Subtopic",
          "Media_Class",
          "MIME_Type",
          "Classification_Status",
          "Raw_Source_Eligibility",
          "Asset_Status",
          "Do_Not_Use",
          "Active",
          "Google Drive File ID",
          "Google Drive URL",
          LIBRARY_ADDED_AT_FIELD,
          "Intake_Date",
        ],
        filterFormula: combineAirtableFormulas(ideaLibraryFilterFormula(pin ? [pin.toLowerCase()] : []), scopeFormula),
      });
    } catch (error) {
      console.warn("autonomous library catalog failed", profileId, error);
      throw error;
    }
  }
  const rows = [];
  for (const record of records || []) {
    if (!ideaLibraryIsEligibleImage(record)) continue;
    if (refillOnly && (
      String(f(record, "Media_Class") || "").trim().toLowerCase() !== "image"
      || String(f(record, "Asset_Role") || "").trim().toLowerCase() !== "raw photo"
      || !Array.isArray(f(record, "Content_Profile")) || f(record, "Content_Profile").length !== 1 || f(record, "Content_Profile")[0] !== profileId
      || String(f(record, "Classification_Status") || "").trim().toLowerCase() !== "classified"
      || String(f(record, "Raw_Source_Eligibility") || "").trim().toLowerCase() !== "eligible"
      || String(f(record, "Asset_Status") || "").trim().toLowerCase() !== "available"
      || f(record, "Active") !== true
      || !["owned", "licensed", "public domain", "cleared"].includes(String(f(record, "Rights_Status") || "").trim().toLowerCase())
    )) continue;
    const topic = f(record, "Topic");
    rows.push({
      id: record.id,
      drive_id: refillOnly ? googleDriveFileId(record) : undefined,
      name: f(record, "Asset Name"),
      location: f(record, "Location") || null,
      topic: Array.isArray(topic) ? topic.join(", ") : (topic || null),
      subtopic: f(record, "Subtopic") || null,
      intake_date: ideaLibraryIntakeDate(record) || null,
    });
  }
  return rows;
}
/*__STUDIO_WORKER_END:harvestAutonomousLibraryCatalog__*/

export async function harvestAutonomousRecentTitles(env) {
  const rows = await listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, {
    limit: 12,
    sortField: "Published_At",
    sortDirection: "desc",
    filterFormula: 'AND({Test_Run_ID}=BLANK(),{Published_At}!="")',
  }).catch(() => []);
  return (rows || [])
    .map((row) => String(f(row, "Output_Title") || f(row, "Output_Caption") || "").trim())
    .filter(Boolean)
    .slice(0, 8);
}
/*__STUDIO_WORKER_END:harvestAutonomousRecentTitles__*/

export async function harvestAutonomousOccupiedTopics(env, profileId = "") {
  const ideaQuery = {
    limit: 200,
    sortField: AUTONOMOUS_IDEA_CREATED_FIELD,
    sortDirection: "desc",
    filterFormula: "{Test_Run_ID}=BLANK()",
  };
  let ideas = await listRecords(env, env.AIRTABLE_IDEA_TABLE_ID, ideaQuery).catch(() => null);
  if (!ideas) {
    ideas = await listRecords(env, env.AIRTABLE_IDEA_TABLE_ID, {
      ...ideaQuery,
      sortField: undefined,
    }).catch(() => []);
  }
  const requests = (await listRecords(env, PRODUCTION_REQUEST_TABLE, {
    limit: 100,
    sortField: "Created_At",
    sortDirection: "desc",
    filterFormula: "AND({Test_Run_ID}=BLANK(),{Request_Status}!='Cancelled')",
  }).catch(() => [])) || [];
  const published = await harvestAutonomousRecentTitles(env);
  return filterAutonomousOccupiedForProfile(mergeAutonomousOccupied([
    collectAutonomousOccupiedFromIdeas(ideas || []),
    (requests || []).map(mapAutonomousOccupiedRequest),
    published.map((title) => ({ source: "recent", title, location: "", media_asset_ids: [] })),
  ]), profileId);
}
/*__STUDIO_WORKER_END:harvestAutonomousOccupiedTopics__*/

export async function studioAutonomousOpenAiPick(env, prompt) {
  const runnerUrl = String(env.PIPELINE_RUNNER_URL || "").trim().replace(/\/+$/, "");
  if (!runnerUrl) throw new HttpError(503, "Pipeline runner is required for autonomous produce");
  const secret = String(env.PIPELINE_RUNNER_SHARED_SECRET || "");
  const response = await fetch(`${runnerUrl}/jobs/autonomous-pick`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(secret ? { "X-Pipeline-Secret": secret } : {}),
    },
    body: JSON.stringify({ prompt }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new HttpError(
      response.status >= 400 ? response.status : 502,
      payload?.error || payload?.message || "I1 OpenAI pick failed"
    );
  }
  const parsed = payload?.parsed && typeof payload.parsed === "object" ? payload.parsed : payload;
  return parseAutonomousPick(parsed);
}
/*__STUDIO_WORKER_END:studioAutonomousOpenAiPick__*/

export async function createAutonomousIdea(env, profile, pick, ctx = null) {
  // Key Dates and explicit/manual callers retain their separate contracts.
  if (pick.pipeline_refresh === true && (pick.needs_assets ||
      !Array.isArray(pick.media_asset_ids) ||
      new Set(pick.media_asset_ids.filter(id => /^rec[A-Za-z0-9]+$/.test(id))).size < AUTONOMOUS_RELATED_STILL_MIN)) {
    throw new HttpError(409, "Pipeline Refresh requires enough existing images");
  }
  const duplicateTitle = await studioFindRecentDuplicateTitle(pick.candidate_title, (kind, formula, field) => {
    const table = kind === "idea" ? env.AIRTABLE_IDEA_TABLE_ID : env.AIRTABLE_CONTENT_TABLE_ID;
    if (!table) throw new HttpError(503, "Title history unavailable: autonomous creation blocked");
    return listRecords(env, table, { filterFormula: formula, fields: [field], limit: 1001 });
  });
  if (duplicateTitle) throw new HttpError(409,
    `Title already used within 365 days (${duplicateTitle.source}); selecting a different subject.`);
  const fields = {
    Candidate_Title: pick.candidate_title,
    Candidate_Status: "Generated",
    ...(pick.pipeline_refresh === true ? { Asset_Sourcing_Mode: "existing", Asset_Readiness: "Library candidates", Suggested_Library_Asset_IDs: pick.media_asset_ids } : {}),
    ...newIdeaProductionCapture(env, "idea"),
    Batch_Date: chicagoNowParts().date,
    Content_Profile: [profile.id],
    Idea_Summary: pick.idea_summary,
    Hook: pick.hook || null,
    Primary_Location: pick.primary_location || null,
    Neighborhood_or_Area: pick.neighborhood_or_area || null,
    Suggested_Visuals: pick.suggested_visuals || null,
    Required_Assets: pick.required_assets || null,
    Why_This_Should_Work: pick.why_this_should_work || null,
    Suggested_Format: [pick.content_type],
    Suggested_Platforms: [...AUTONOMOUS_STANDARD_PLATFORMS],
    Production_Content_Type: pick.content_type,
    Production_Target_Platforms: [...AUTONOMOUS_STANDARD_PLATFORMS],
    Production_Include_Voiceover: "Yes",
    Production_Include_Background_Music: "Yes",
    Production_Include_Thumbnail: "Yes",
    Production_Config_Notes: `origin=autonomous\nmedia_asset_ids=${(pick.media_asset_ids || []).join(",")}\ncited_trend=${pick.cited_trend || ""}\ncluster=${pick.cluster_label || ""}\n${pick.why_this_should_work || ""}`.slice(0, 3000),
  };
  const missingLibraryAssets = !(pick.media_asset_ids || []).length;
  if (pick.needs_assets || missingLibraryAssets) {
    fields.Studio_Photo_Wait_Status = "Waiting";
    fields.Production_Carousel_Image_Mode = "Manual Upload";
    fields.Production_Carousel_Slide_Count_Mode = "Target range";
    fields.Production_Carousel_Slide_Count_Min = pick.content_type === "Feed Post" ? 1 : 5;
    fields.Production_Carousel_Slide_Count_Max = pick.content_type === "Carousel" ? 8 : 10;
    fields.Production_Carousel_Slide_Count = fields.Production_Carousel_Slide_Count_Max;
  }
  const created = pick.keyDate ? await commitKeyDateIdea(env,fields,pick.keyDate) : await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, "", {
    method: "POST",
    body: JSON.stringify({ fields, typecast: true }),
  });
  // Preserve any explicitly picked media. An idea with no library assets
  // gets an immediate search; the Waiting queue retries in case of cooldown.
  if (missingLibraryAssets && ctx?.waitUntil) {
    ctx.waitUntil((async () => {
      const authorization = await resolveStudioCronAuthorization(env);
      return matchNewlyCreatedIdeaPhotos(env, created, authorization);
    })().catch((error) => {
      console.warn("Autonomous new Idea photo match failed", created.id, String(error?.message || error).slice(0, 180));
    }));
  }
  return created;
}
/*__STUDIO_WORKER_END:createAutonomousIdea__*/

export function autonomousPlanVariantsReady(record, reconciled = null) {
  const current = reconciled?.record || record;
  if (String(f(current, "Studio_Variant_Status") || "").trim() === "Ready") return true;
  if (reconciled?.status === "Ready") return true;
  const manifest = reconciled?.manifest || item4ParseJson(f(current, "Studio_Variant_Manifest_JSON"), null);
  const plan = item4ParseJson(f(current, "Studio_Output_Plan_JSON"), null);
  return item4VariantManifestPlanComplete(manifest, plan, item4AssetManifest(current));
}
/*__STUDIO_WORKER_END:autonomousPlanVariantsReady__*/

export async function waitAutonomousVariantsReady(env, recordId, ctx, maxMs = 80000) {
  const deadline = Date.now() + maxMs;
  let record = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, recordId);
  while (Date.now() < deadline) {
    const reconciled = await item4ReconcileVariants(env, recordId, record).catch(() => null);
    if (reconciled?.record) record = await airtableFetch(env,PRODUCTION_REQUEST_TABLE,recordId);
    if (String(f(record, "Studio_Variant_Status") || "").trim() === "Error" || reconciled?.status === "Error") {
      throw new HttpError(409, String(f(record, "Studio_Variant_Error") || reconciled?.error || "Platform variants failed"));
    }
    if (autonomousPlanVariantsReady(record, reconciled)) return record;
    try { await item4ResumePendingVariants(env, recordId, record); } catch {}
    try { await item4DrainAllPendingWork(env, { maxMs: 15000 }); } catch {}
    await new Promise((resolve) => setTimeout(resolve, 4000));
    record = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, recordId);
  }
  if (ctx?.waitUntil) {
    ctx.waitUntil(item4ResumePendingVariants(env, recordId, record).catch((error) => {
      console.warn("autonomous variant resume deferred", error);
    }));
  }
  return record;
}
/*__STUDIO_WORKER_END:waitAutonomousVariantsReady__*/

export async function finishAutonomousProductionRequest(env, authorization, ctx, idea, requestRecord, pick, options = {}) {
  const requestId = requestRecord.id;
  const verifyAutomaticMode = async current => {
    if (String(f(current, "Request_Status") || "").trim() === "Promoted") return;
    if (productionModeRoutingEnabled(env)) {
      assertManualListSchemaReady(env);
      const owner = firstLinkedRecordId(f(current, "Idea_Candidate"));
      if (!owner || owner !== idea?.id) throw new HttpError(409, "Automatic Production owner unverified");
      const canonical = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, owner);
      if (!canonical?.id || canonical.id !== owner || isExplicitManualIdea(canonical))
        throw new HttpError(409, "Automatic Production not authorized for this Idea");
      if (hasSelectedVoMarker(f(current, "Production_Notes")) &&
          !selectedVoReady(canonical, current, timedScriptFromNotes(f(current, "Production_Notes")), item4AssetManifest(current)))
        throw new HttpError(409, "Selected voiceover acceptance or exact source manifest changed");
      if(hasAutomaticEzIntakeMarker(canonical)&&(!automaticEzIntakeEnabled(env)||f(canonical,"Candidate_Status")!=="Approved"||!automaticEzAcceptedContext(current,canonical)))
        throw new HttpError(409,"Verified automatic EZ intake acceptance is required");
      if(storyFirstAutomaticHandoffEnabled(env)&&f(canonical,"Studio_Production_Source")==="script_a_short"&&
          (f(canonical,"Candidate_Status")!=="Approved"||!hasStoryHandoffApproval(current)))
        throw new HttpError(409,"Saved storyboard authoring approval is required");
    } else if (isExplicitManualIdea(idea)) {
      throw new HttpError(409, "Manual Production requires intermediate approval");
    }
  };
  await verifyAutomaticMode(requestRecord);
  // Every ordinary listener-owned photo-ready Draft follows its saved Idea
  // format, not the legacy autonomous reels default. Recheck original source
  // evidence before any plan or promotion work (also on hourly resume).
  let photoReadyPlan = null, photoReadyRoute = null;
  if (ordinaryPhotoReadyDraft(idea.fields,requestRecord.fields,item4AssetManifest(requestRecord)) ||
      selectedCommittedRoute(idea,requestRecord,item4AssetManifest(requestRecord)) ||
      restoredCommittedRoute(idea,requestRecord,item4AssetManifest(requestRecord))) {
    const canonical = await listSupabaseOpenProductionRequestsForIdea(env,idea.id);
    if (!Array.isArray(canonical)||canonical.length!==1||canonical[0].id!==requestId)
      throw new HttpError(409,"Photo-ready canonical request ownership requires reconciliation");
    // Both exact readbacks follow the verified one-request topology, use
    // independent keys, and must settle before any qualification/mutation.
    [idea,requestRecord]=await Promise.all([
      airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,idea.id),
      airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestId),
    ]);
    // A Submitted request already crossed the I3 admission boundary. Never
    // validate it as a Draft or rerun plan/master attachment. The existing
    // committed branch uses only the existing fenced I4 finalizer, never I3.
    const committedPhoto=photoReadyCommittedContinuation(idea,requestRecord,item4AssetManifest(requestRecord));
    if(committedPhoto){
      if(committedPhoto.blocked)throw new HttpError(409,committedPhoto.reason);
      if(promotionCompleted(idea)){
        // Keep precisely the same automatic-mode and bridge gates as a
        // normal promotion; this committed branch can only finalize positive
        // I4 evidence, never call the draft/I3 submission handler.
        if(productionRequestRevisionOpen(requestRecord))
          throw new HttpError(409,"Submitted photo revision is open");
        if(!autonomousPlanVariantsReady(requestRecord))
          return {waiting:true,waiting_reason:"awaiting_i4",retry_delay_ms:committedPhoto.retry_delay_ms,production_request_id:requestId,idea_id:idea.id};
        await verifyAutomaticMode(requestRecord);
        const preflight=await item4SourceToProductionBridgePreflight(env,requestRecord,idea);
        if(!preflight.ready)
          throw new HttpError(409,`Submitted photo bridge not ready: ${preflight.issues.join(" ")}`);
        const rows=await outputRowsForProductionRequest(env,requestId,{includeInactive:true});
        const parity=item4DestinationParity(item4ParseJson(f(requestRecord,"Studio_Output_Plan_JSON"),null)?.items,rows.map(row=>({
          platform:f(row,"Platform"),output_type:f(row,"Output_Type"),enabled:Boolean(f(row,"Enabled")),
        })));
        if(!parity.ok)throw new HttpError(409,"Submitted photo destination plan changed before finalization");
        const latest=await airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestId);
        const latestIdea=await airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,idea.id);
        const latestProof=photoReadyCommittedContinuation(latestIdea,latest,item4AssetManifest(latest),{boundRequestId:requestId});
        if(!latestProof||latestProof.blocked||productionRequestRevisionOpen(latest)||!promotionCompleted(latestIdea)||
            ["Content Items","Promoted_Content_Record_ID"].some(k=>JSON.stringify(f(latestIdea,k))!==JSON.stringify(f(idea,k)))||
            ["Studio_Master_Assets_JSON","Studio_Output_Plan_JSON","Studio_Variant_Manifest_JSON","Production_Notes"].some(k=>f(latest,k)!==f(requestRecord,k)))
          throw new HttpError(409,"Submitted photo ownership or source changed before finalization");
        await verifyAutomaticMode(latest);
        await finalizeProductionRequestPromotion(env,requestId,latestIdea,ctx,{recoveryHold:true,promotionReadbackRecovery:true,producerOwnsPreparation:options.readyAdmissionTurn?.shortReadback===true,
          ...(latestProof.restored===true?{resumeExistingProducerOnly:true,skipDirectiveSync:true}:{})});
        const after=await airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestId);
        if(f(after,"Request_Status")==="Promoted"){
          const evidence=options.readyAdmissionTurn?.shortReadback===true?verifiedPhotoAdmissionEntry(ideaHandoffClock(latestIdea,after),after):null;
          return {waiting:false,production_request_id:requestId,idea_id:idea.id,...(evidence?{admission_entry:evidence}:{})};
        }
      }
      return {waiting:true,waiting_reason:"awaiting_i4",retry_delay_ms:committedPhoto.retry_delay_ms,production_request_id:requestId,idea_id:idea.id};
    }
    // A reopened match remains in the existing listener lane; do not build
    // a plan from its previous (invalid) selection while it is being repaired.
    if (f(idea,"Studio_Photo_Wait_Status")==="Waiting")
      return {waiting:true,waiting_reason:"waiting_assets",production_request_id:requestId,idea_id:idea.id};
    photoReadyRoute=photoReadyDraftEvidence(idea.fields,requestRecord.fields,item4AssetManifest(requestRecord),{ideaId:idea.id});
    if (!photoReadyRoute) throw new HttpError(409,"Photo-ready draft evidence changed");
    const profileId=firstLinkedRecordId(f(idea,"Content_Profile"));
    const profile=await airtableFetch(env,STUDIO_IDEA_PROFILE_TABLE_ID,profileId);
    if (!f(profile,"Active") || !f(profile,"Autonomous_Produce_Enabled"))
      throw new HttpError(409,"Photo-ready profile automatic production disabled");
    // Same exact selected catalog projection as individual reads; one
    // indexed family request in the canonical Supabase lane. Never let a
    // missing or ambiguous selected source trigger an invented rematch.
    const assets=studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env)&&studioPhase6WriteSource(env)==="supabase"
      ? await readSupabaseExactMediaFamily(env,photoReadyRoute.ids)
      : await Promise.all(photoReadyRoute.ids.map(id=>airtableFetch(env,env.AIRTABLE_MEDIA_TABLE_ID,id)));
    if(!Array.isArray(assets)||assets.length!==photoReadyRoute.ids.length||
        assets.some((asset,index)=>asset?.id!==photoReadyRoute.ids[index]))
      throw new HttpError(409,"Photo-ready exact catalog readback unverified");
    // Only the durable ready-production claim can reopen this selection.
    // The existing photo listener, not a second producer, replaces wait-owned
    // masters and rebuilds the plan through ordinary provenance checks.
    if (options.repairPhotoReadySelection) {
      const outputRows=await outputRowsForProductionRequest(env,requestId,{includeInactive:true});
      const initial=photoReadyRematchDecision(idea.fields,requestRecord.fields,item4AssetManifest(requestRecord),assets,profileId,ideaLibraryRejectReason,{
        ideaId:idea.id,requestId,rows:outputRows,job:parseStudioProductionJob(requestRecord),
      });
      if (initial) {
        const owners=await listSupabaseOpenProductionRequestsForIdea(env,idea.id);
        const [latestRequest,latestIdea,latestRows]=await Promise.all([
          airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestId),
          airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,idea.id),
          outputRowsForProductionRequest(env,requestId,{includeInactive:true}),
        ]);
        const latest=photoReadyRematchDecision(latestIdea.fields,latestRequest.fields,item4AssetManifest(latestRequest),assets,profileId,ideaLibraryRejectReason,{
          ideaId:idea.id,requestId,rows:latestRows,job:parseStudioProductionJob(latestRequest),
        });
        if (!Array.isArray(owners)||owners.length!==1||owners[0].id!==requestId||!latest||
            JSON.stringify(initial)!==JSON.stringify(latest) ||
            JSON.stringify(item4AssetManifest(latestRequest))!==JSON.stringify(item4AssetManifest(requestRecord)) ||
            f(latestRequest,"Production_Notes")!==f(requestRecord,"Production_Notes") ||
            f(latestRequest,"Studio_Output_Plan_JSON")!==f(requestRecord,"Studio_Output_Plan_JSON") ||
            ["Candidate_Title","Idea_Summary","Primary_Location","Neighborhood_or_Area","Production_Config_Notes"].some(k=>f(latestIdea,k)!==f(idea,k)))
          throw new HttpError(409,"Photo-ready rematch ownership or evidence changed");
        await airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,idea.id,{
          method:"PATCH",body:JSON.stringify({fields:{
            Studio_Photo_Wait_Status:"Waiting",
            Studio_Photo_Match_JSON:JSON.stringify({...latest.receipt,action:"wait",reason:"catalog_relevance_rematch",
              rematch_request_id:requestId,invalid_asset_ids:latest.invalid, evaluated_at:new Date().toISOString()}),
          },typecast:true}),
        });
        return {waiting:true,waiting_reason:"waiting_assets",production_request_id:requestId,idea_id:idea.id};
      }
    }
    verifyPhotoReadyCatalog(photoReadyRoute,idea.fields,assets,profileId,ideaLibraryRejectReason);
    if(studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env))
      await recordVerifiedPhotoReadySelection(env,idea,requestRecord,item4AssetManifest(requestRecord),photoReadyRoute,{
        rest:supabaseRest,assets,profileId,rejectReason:ideaLibraryRejectReason,
      });
    photoReadyPlan=photoReadyRoutePlan(photoReadyRoute);
    pick={...pick,content_type:photoReadyRoute.type,media_asset_ids:photoReadyRoute.ids};
  }
  const acceptedEz=hasAutomaticEzIntakeMarker(idea)?automaticEzAcceptedContext(requestRecord,idea):null;
  if(hasAutomaticEzIntakeMarker(idea)&&!acceptedEz)throw new HttpError(409,"Verified automatic EZ destination receipt required");
  let current = await ensureAutonomousSelectedMusic(env, requestRecord);
  const incoming = autonomousIncomingMediaIds(
    item4ParseJson(f(current, "Studio_Master_Assets_JSON"), []),
    pick.media_asset_ids
  );
  if(hasAutomaticEzIntakeMarker(idea)&&incoming.length)throw new HttpError(409,"Automatic EZ cannot substitute accepted media");
  // Vibe Cut must never acquire additional library stills or a second source.
  if (incoming.length && !vibeAutoReviewVerifiedSource({
    notes: f(current, "Production_Notes"),
    assets: item4AssetManifest(current),
    masterStatus: f(current, "Studio_Master_Asset_Status"),
    masterCount: f(current, "Studio_Master_Asset_Count"),
  })) {
    await attachItem4LibraryAssetIds(env, requestId, incoming, authorization);
    current = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId);
  }
  const photo = acceptedEz || photoReadyRoute ? {} : await ownerPhotoSetReplanContext(env,current,idea,pick,{f,canonicalProductionPlatforms,item4AssetManifest,item4PlanHasVideo,item4ParseJson,autonomousHasUsableItem4Plan,airtableFetch,PRODUCTION_REQUEST_TABLE,outputRowsForProductionRequest,linkedRecordIds,productionNotesRevisionOpen,parseStudioProductionJob,HttpError,alignAutonomousDraftContentType});
  const {ownerPhotoPlan,ownerPlanMismatch}=photo;
  current=photo.current||current;
  const photoReadyTypeMatches = record => !photoReadyRoute ||
    f(record,"Master_Content_Type")===photoReadyRoute.type ||
    (photoReadyRoute.type==="Photo Set" && ["Carousel","Feed Post"].includes(f(record,"Master_Content_Type")));
  const photoReadyMatches = record => !photoReadyPlan ||
    (photoReadyTypeMatches(record) && photoReadyRoutePlanMatches(item4ParseJson(f(record,"Studio_Output_Plan_JSON"),null)?.items,photoReadyPlan));
  const photoReadyMismatch = Boolean(photoReadyPlan && !photoReadyMatches(current));
  if (photoReadyMismatch || (photoReadyPlan && !autonomousHasUsableItem4Plan(current))) {
    const [latest,latestIdea,rows]=await Promise.all([
      airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestId),
      airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,idea.id),
      outputRowsForProductionRequest(env,requestId,{includeInactive:true}),
    ]);
    const latestRoute=photoReadyDraftEvidence(latestIdea.fields,latest.fields,item4AssetManifest(latest),{ideaId:idea.id});
    if (!latestRoute || JSON.stringify(latestRoute)!==JSON.stringify(photoReadyRoute) ||
        String(f(latest,"Request_Status")||"")!=="Draft" ||
        Object.keys(parseStudioProductionJob(latest)||{}).length ||
        !photoReadyUnmaterializedPlanRows(rows,requestId) ||
        String(f(latest,"Studio_Output_Plan_JSON")||"")!==String(f(current,"Studio_Output_Plan_JSON")||""))
      throw new HttpError(409,"Photo-ready plan mismatch; existing production changes preserved");
    current=await alignAutonomousDraftContentType(env,latest,photoReadyRoute.type);
  }
  // A non-empty saved plan is insufficient evidence of a full default video package.
  const standardVideo = !acceptedEz && !ownerPhotoPlan && !photoReadyPlan &&
    pick.content_type==="Vertical Short Video" && f(idea,"Studio_Production_Mode")==="automatic" &&
    f(idea,"Studio_Production_Source")==="idea" && f(current,"Request_Status")==="Draft" &&
    !/ez-package=|factory-revision/i.test(String(f(current,"Production_Notes")||"")) &&
    [f(idea,"Production_Target_Platforms"),f(current,"Target_Platforms")].every(values=>
      !values || (Array.isArray(values) && (!values.length || (values.length===4 &&
        AUTONOMOUS_STANDARD_PLATFORMS.every(p=>values.includes(p))))));
  const fullPlan=standardVideo ? photoReadyRoutePlan({type:"Vertical Short Video",platforms:[...AUTONOMOUS_STANDARD_PLATFORMS]}) : null;
  const fullMatches=record=>!fullPlan || photoReadyRoutePlanMatches(item4ParseJson(f(record,"Studio_Output_Plan_JSON"),null)?.items,fullPlan);
  const partialVideo=standardVideo && !fullMatches(current) && autonomousHasUsableItem4Plan(current);
  if (partialVideo) {
    const latest=await airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestId);
    const liveIdea=await airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,idea.id);
    const rows=await outputRowsForProductionRequest(env,requestId,{includeInactive:true});
    const oldItems=item4ParseJson(f(current,"Studio_Output_Plan_JSON"),null)?.items;
    if (!Array.isArray(oldItems) || oldItems.length>=6 ||
        oldItems.some(item=>!fullPlan.expected.some(x=>x.platform===item.platform && x.output_type===item.output_type)) ||
        new Set(oldItems.map(item=>item.platform+"/"+item.output_type)).size!==oldItems.length ||
        !f(latest,"Active") || f(latest,"Request_Status")!=="Draft" ||
        !/^origin=(autonomous|prepare-to-review)\s*$/m.test(String(f(latest,"Production_Notes")||"")) ||
        productionRequestRevisionOpen(latest) || promotionCompleted(liveIdea) || f(liveIdea,"Studio_Hold_At") ||
        f(liveIdea,"Test_Run_ID") || f(latest,"Test_Run_ID") || Object.keys(parseStudioProductionJob(latest)||{}).length ||
        JSON.stringify(linkedRecordIds(f(latest,"Idea_Candidate")))!==JSON.stringify([idea.id]) ||
        linkedRecordIds(f(latest,"Promoted_Content_Item")).length ||
        ["Production_Target_Platforms","Production_Content_Type","Studio_Production_Mode","Studio_Production_Source","Candidate_Status","Production_Config_Notes"].some(k=>JSON.stringify(f(liveIdea,k))!==JSON.stringify(f(idea,k))) ||
        ["Target_Platforms","Master_Content_Type","Studio_Master_Assets_JSON","Studio_Output_Plan_JSON","Production_Notes","Studio_Variant_Manifest_JSON"].some(k=>JSON.stringify(f(latest,k))!==JSON.stringify(f(current,k))) ||
        !photoReadyUnmaterializedPlanRows(rows,requestId) || rows.some(row=>!f(row,"Enabled") || f(row,"Scheduled_At")) ||
        (rows.length && !item4DestinationParity(oldItems,rows.map(row=>({platform:f(row,"Platform"),output_type:f(row,"Output_Type"),enabled:true}))).ok))
      throw new HttpError(409,"Incomplete six-output video plan. Existing work or changed selections require review.");
    await verifyAutomaticMode(latest);
    current=latest;
  }
  if (!autonomousHasUsableItem4Plan(current) || ownerPlanMismatch || photoReadyMismatch || partialVideo) {
    const planCall = studioInternalJsonRequest(`/api/production-requests/${requestId}/plan`, {
      platforms: acceptedEz?acceptedEz.destination.platforms:[...AUTONOMOUS_STANDARD_PLATFORMS],
      overrides: acceptedEz?acceptedEz.destination.overrides:autonomousPlanOverrides(pick.content_type),
      extras: acceptedEz?acceptedEz.destination.extras:autonomousPlanExtras(),
      ...(fullPlan ? {package:"video"} : {}),
      ...(ownerPhotoPlan ? {platforms:ownerPhotoPlan.platforms,package:ownerPhotoPlan.package,overrides:ownerPhotoPlan.overrides,extras:ownerPhotoPlan.extras} : {}),
      ...(photoReadyPlan ? {platforms:photoReadyPlan.platforms,package:photoReadyPlan.package,overrides:photoReadyPlan.overrides,extras:photoReadyPlan.extras} : {}),
      skip_fbs1_guard: true,
    });
    await buildItem4OutputPlan(planCall.request, env, planCall.url, authorization);
    current = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId);
  }
  if(acceptedEz&&!automaticEzDestinationPlanMatches(current,acceptedEz.destination))
    throw new HttpError(409,"Saved automatic EZ destination plan does not match acceptance");
  if (ownerPhotoPlan && !ownerPhotoSetPlanMatches(item4ParseJson(f(current,"Studio_Output_Plan_JSON"),null)?.items,ownerPhotoPlan.expected))
    throw new HttpError(409,"Photo Set destination plan not verified");
  if (!fullMatches(current)) throw new HttpError(409,"Expected four short videos and two Stories before promotion");
  if (photoReadyPlan && !photoReadyMatches(current))
    throw new HttpError(409,"Photo-ready destination plan not verified");
  if (pick.content_type && !ownerPhotoPlan && !photoReadyPlan) {
    current = await alignAutonomousDraftContentType(env, current, pick.content_type);
  }

  // #2574: repair phantom Ready plans only on untouched drafts; preserve ownership, outputs and MAE.
  const savedPlan = item4ParseJson(f(current, "Studio_Output_Plan_JSON"), null);
  if (String(f(current, "Studio_Output_Plan_Status") || "").trim() === "Ready"
      && Array.isArray(savedPlan?.items) && savedPlan.items.length) {
    const rows = await outputRowsForProductionRequest(env, requestId, { includeInactive: true });
    let parity = item4DestinationParity(savedPlan.items, rows.map((row) => ({
      platform: f(row, "Platform"), output_type: f(row, "Output_Type"),
      enabled: Boolean(f(row, "Enabled")),
    })));
    if (!parity.ok) {
      const latest = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId);
      const originalUntouchedDraft = !rows.length
        && String(f(latest, "Request_Status") || "").trim() === "Draft"
        && Boolean(f(latest, "Active"))
        && /(?:^|\n)origin=autonomous(?:\n|$)/i.test(String(f(latest, "Production_Notes") || ""))
        && !productionNotesRevisionOpen(f(latest, "Production_Notes"))
        && !linkedRecordIds(f(latest, "Promoted_Content_Item")).length
        && String(f(latest, "Studio_Output_Plan_Status") || "").trim() === "Ready"
        && String(f(latest, "Studio_Output_Plan_JSON") || "")
          === String(f(current, "Studio_Output_Plan_JSON") || "");
      if (!originalUntouchedDraft) {
        throw new HttpError(409,
          "Saved platform plan and enabled destinations differ; preserved existing changes for review.");
      }
      await item4SyncPlanOutputs(env, latest, savedPlan.items);
      const verifiedRows = await outputRowsForProductionRequest(env, requestId);
      parity = item4DestinationParity(savedPlan.items, verifiedRows.map((row) => ({
        platform: f(row, "Platform"), output_type: f(row, "Output_Type"),
        enabled: Boolean(f(row, "Enabled")),
      })));
      if (!parity.ok) throw new HttpError(503,
        `Autonomous destination repair uncommitted (${parity.enabled_count}/${parity.expected_count}); retry with Supabase available.`);
      current = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId);
    }
  }

  const continueAfterPlan = async () => {
    let current = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId);
    // Transfer the initial turn directly to the exact canonical metadata
    // lane, before creating/cropping any variant. Repeated or rejected turns
    // retain the ordinary repair path instead of indefinitely yielding.
    const admissionJob=options.canonicalJob;
    if(options.readyAdmissionTurn?.firstVariantTurn===true &&
        pendingVariantAdmissionEnabled(env,options.pendingVariantSupported) && admissionJob &&
        pendingVariantAdmissionScope(admissionJob,idea,current,
          item4ParseJson(f(current,"Studio_Output_Plan_JSON"),null),item4AssetManifest(current),
          {restoredSupported:options.restoredPendingVariantSupported===true}) &&
        (admissionJob.handoff_clock?.source==="temporary_manual_release" ||
          selectedVoReady(idea,current,timedScriptFromNotes(f(current,"Production_Notes")),item4AssetManifest(current)))){
      return {waiting:true,waiting_reason:"canonical_metadata_admission",
        admission_turn_yield:"verified_master_plan_pending_variants",retry_delay_ms:1000,
        production_request_id:requestId,idea_id:idea.id};
    }
    let reconciled = await item4ReconcileVariants(env, requestId, current).catch(() => null);
    if (reconciled?.record) current = await airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestId);
    if (!autonomousPlanVariantsReady(current, reconciled)) {
      const queued = Array.isArray(reconciled?.queue_rows) && reconciled.queue_rows.length;
      if (!queued) {
        if(options.readyAdmissionTurn?.firstVariantTurn===true){
          const prepared=await prepareItem4VariantsForScheduledHandoff(env,requestId,authorization,ctx);
          reconciled=prepared.reconciled;
        } else {
          const variantsCall = studioInternalJsonRequest(`/api/production-requests/${requestId}/variants`, {});
          await prepareItem4Variants(variantsCall.request, env, variantsCall.url, authorization, ctx);
        }
      }
      if(mayYieldReadyVariantTurn(options.readyAdmissionTurn,reconciled))
        return {waiting:true,waiting_reason:"variants_still_preparing",admission_turn_yield:"verified_variant_queue",production_request_id:requestId,idea_id:idea.id};
      if (reconciled?.status!=="Ready") {
        current = await waitAutonomousVariantsReady(
          env,
          requestId,
          ctx,
          options.scheduled ? 8000 : 80000
        );
        if (!autonomousPlanVariantsReady(current)) {
          return { waiting: true, production_request_id: requestId, idea_id: idea.id };
        }
      }
    }
    // Phase 6 variant reconciliation may echo only patched status fields.
    // Load the complete persisted master/plan/variant state before strict
    // source-to-production preflight. Recheck Ready rather than bypass a gate.
    current = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId);
    if (!autonomousPlanVariantsReady(current)) {
      return { waiting: true, waiting_reason: "variants_still_preparing",
        production_request_id: requestId, idea_id: idea.id };
    }
    await verifyAutomaticMode(current);
    if(acceptedEz&&!automaticEzDestinationPlanMatches(current,acceptedEz.destination))
      throw new HttpError(409,"Automatic EZ destination plan changed before promotion");
    if(ownerPhotoPlan && !ownerPhotoSetPlanMatches(item4ParseJson(f(current,"Studio_Output_Plan_JSON"),null)?.items,ownerPhotoPlan.expected))
      throw new HttpError(409,"Photo Set destination plan changed before promotion");
    if (photoReadyPlan) {
      const latestIdea=await airtableFetch(env,env.AIRTABLE_IDEA_TABLE_ID,idea.id);
      const latestRoute=photoReadyDraftEvidence(latestIdea.fields,current.fields,item4AssetManifest(current),{ideaId:idea.id});
      if (!latestRoute || JSON.stringify(latestRoute)!==JSON.stringify(photoReadyRoute) || !photoReadyMatches(current))
        throw new HttpError(409,"Photo-ready source or destination changed before promotion");
    }
    const preflight = await item4SourceToProductionBridgePreflight(env, current, idea);
    if (!preflight.ready) {
      const blockers = (preflight.issues || []).filter((issue) => !/preview image is still catching up/i.test(String(issue || "")));
      if (blockers.length) {
        throw new HttpError(409, `Autonomous bridge not ready: ${blockers.join(" ")}`);
      }
    }
    // Existing draft creation is not admission to I3/I4. Preserve all
    // submitted commitments and explicit owner workflows; only ordinary
    // scheduled, not-yet-admitted drafts wait for current capacity.
    if(ordinaryDraftPressureCandidate({
      scheduled:options.scheduled===true,status:String(f(current,"Request_Status")||"").trim(),
      mode:f(idea,"Studio_Production_Mode"),source:f(idea,"Studio_Production_Source"),
      notes:f(current,"Production_Notes"),promoted:linkedRecordIds(f(current,"Promoted_Content_Item")).length>0,
      producerStep:parseStudioProductionJob(current)?.step,
      ownerAccepted:Boolean(acceptedEz||hasSelectedVoMarker(f(current,"Production_Notes"))||ownerPhotoPrepareEvidence(idea,current,f,item4ParseJson)),
    })){
      const pressure=await readProductionPressure(env,firstLinkedRecordId(f(idea,"Content_Profile")),path=>supabaseRest(env,path),{
        readyDraft:{recordId:requestId,expectedPlan:item4ParseJson(f(current,"Studio_Output_Plan_JSON"),null)?.items},
      });
      console.info("4632 pre-promotion draft pressure",JSON.stringify({request_id:requestId,...pressure}));
      if(pressure.defer)return {waiting:true,waiting_reason:"production_backpressure",
        production_request_id:requestId,idea_id:idea.id,
        pressure_reason:pressure.reason,pressure_global:pressure.global??null,
        pressure_profile:pressure.profile??null};
    }
    const promoteCall = studioInternalJsonRequest(`/api/production-requests/${requestId}/promote`, {});
    let resent = false;
    if (resumeStamp(idea, current) && !globalWorkloadEnabled(env)) {
      try {
        resent = await resumeHistoricalStamp({ idea, request: current, bucket: env.STUDIO_MEDIA,
          rest: path => supabaseRest(env, path), readClaim: () => readyProductionRead(env.STUDIO_MEDIA, idea.id),
          lease: (action, token) => runnerWorkerLease(env, action, idea.id, token),
          promote: reserve => promoteProductionRequestViaI3I4(promoteCall.request, env, promoteCall.url, authorization, ctx, reserve) });
      } catch (error) {
        const reason = String(error?.message || "").match(/^stamp_4874_[a-z_]+$/)?.[0] || "stamp_4874_handoff_unconfirmed";
        console.warn("STAMP_4874_RESUME", requestId, reason);
        return { waiting: true, waiting_reason: "awaiting_i4", production_request_id: requestId, idea_id: idea.id };
      }
    }
    // The selected-VO timeline and manifest already passed the canonical
    // automatic-mode and bridge gates. Only a verified machine-library
    // arming clock authorizes this shorter handoff, never a human acceptance.
    const promotionOptions=scheduledPhotoPromotionOptions(options.readyAdmissionTurn,photoReadyRoute,
      ideaHandoffClock(idea,current),
      selectedVoReady(idea,current,timedScriptFromNotes(f(current,"Production_Notes")),item4AssetManifest(current)));
    if (!resent) await promoteProductionRequestViaI3I4(promoteCall.request, env, promoteCall.url, authorization, ctx,null,promotionOptions);
    let after = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId);
    if (String(f(after, "Request_Status") || "").trim() === "Submitted" && (!promotionOptions.deferPendingReadback || resent)) {
      let ideaNow = await waitForPromotionResult(env, idea.id, promotionReadAttempts(f(after, "Submitted_At"), 24), 1250);
      if (promotionCompleted(ideaNow)) {
        await finalizeProductionRequestPromotion(env, requestId, ideaNow);
        after = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId);
      }
    }
    if (String(f(after, "Request_Status") || "").trim() === "Submitted") {
      return {
        waiting: true,
        waiting_reason: "awaiting_i4",
        ...(promotionOptions.deferPendingReadback&&!resent?{admission_turn_yield:"submitted_i4_readback"}:{}),
        production_request_id: requestId,
        idea_id: idea.id,
      };
    }
    // Reuse the existing exact post-promotion read. The finalizer registered
    // native delivery; never start a second enqueue/advance under the
    // admission lease. The existing monitor/orphan drain retains ownership.
    const admissionEntry=promotionOptions.deferPendingReadback&&!resent
      ?verifiedPhotoAdmissionEntry(ideaHandoffClock(idea,after),after):null;
    if(admissionEntry)return {waiting:false,deferred_produce:true,production_request_id:requestId,
      idea_id:idea.id,admission_entry:admissionEntry};
    // Prior Remotion/produce still running — promote now, enqueue on a later tick
    // (orphan kick / FIFO advance) so two heavy renders do not collide.
    if (options.deferProduce) {
      return {
        waiting: false,
        deferred_produce: true,
        production_request_id: requestId,
        idea_id: idea.id,
      };
    }
    try { await enqueueStudioProductionJob(env, requestId); } catch (error) {
      console.warn("autonomous studio-produce enqueue failed", requestId, error);
    }
    try {
      await advanceStudioProductionOutputs(env, { requestRecordId: requestId, waitMs: 0 });
    } catch (error) {
      console.warn("autonomous continuation after produce enqueue failed", requestId, error);
    }
    return { waiting: false, production_request_id: requestId, idea_id: idea.id };
  };

  current = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId);
  const variantsReady = autonomousPlanVariantsReady(current);
  if (variantsReady || options.awaitFinish || !ctx?.waitUntil) {
    return continueAfterPlan();
  }

  if (ctx?.waitUntil) {
    ctx.waitUntil(continueAfterPlan().then(async (finished) => {
      await studioSaveAutonomousLastRun(env, {
        status: finished.waiting
          ? (finished.waiting_reason === "production_backpressure" ? "production_backpressure" : finished.waiting_reason === "awaiting_i4" ? "awaiting_i4" : "waiting_variants")
          : "producing",
        skip_reason: finished.waiting
          ? (finished.waiting_reason === "production_backpressure" ? "production_backpressure" : finished.waiting_reason === "awaiting_i4" ? "awaiting_i4" : "variants_still_preparing")
          : null,
        idea_id: idea.id,
        production_request_id: requestId,
      });
    }).catch(async (error) => {
      console.warn("autonomous continue after plan failed", requestId, error);
      try {
        await studioSaveAutonomousLastRun(env, {
          status: "skipped",
          skip_reason: String(error?.message || error).slice(0, 180),
          idea_id: idea.id,
          production_request_id: requestId,
        });
      } catch {}
    }));
    return { waiting: true, production_request_id: requestId, idea_id: idea.id };
  }

  return continueAfterPlan();
}
/*__STUDIO_WORKER_END:finishAutonomousProductionRequest__*/

export function ideaMatchedMediaIds(idea) {
  const raw = f(idea, "Studio_Matched_Media_Assets");
  const rows = Array.isArray(raw) ? raw : [];
  return rows
    .map((row) => String(row || "").trim())
    .filter((id) => /^rec[A-Za-z0-9]+$/.test(id));
}
/*__STUDIO_WORKER_END:ideaMatchedMediaIds__*/

export async function selectValidAutonomousMusicAssetId(env, configuredIds, fallbackId) {
  const ids = [...new Set([
    ...(Array.isArray(configuredIds) ? configuredIds : []),
    fallbackId,
  ].map((id) => String(id || "").trim()).filter((id) => /^rec[A-Za-z0-9]+$/.test(id)))];
  // Preserve variety without trusting a stale profile link. Every candidate
  // is re-read from the authoritative media catalog before it can be stamped.
  if (ids.length > 1) {
    const offset = Math.floor(Math.random() * ids.length);
    ids.push(...ids.splice(0, offset));
  }
  for (const id of ids) {
    const asset = await airtableFetch(env, env.AIRTABLE_MEDIA_TABLE_ID, id).catch(() => null);
    if (!asset?.id) continue;
    const mediaClass = String(f(asset, "Media_Class") || f(asset, "Asset Type") || "").toLowerCase();
    const role = String(f(asset, "Asset_Role") || "").toLowerCase();
    const status = String(f(asset, "Asset_Status") || "").trim();
    const rights = String(f(asset, "Rights_Status") || "").trim();
    if ((mediaClass.includes("audio") || role === "music")
      && role === "music"
      && status === "Available"
      && ["Owned", "Licensed"].includes(rights)
      && !Boolean(f(asset, "Do_Not_Use"))
      && String(f(asset, "Google Drive File ID") || "").trim()) return id;
  }
  throw new HttpError(409, "No verified available music asset is configured for autonomous production");
}
/*__STUDIO_WORKER_END:selectValidAutonomousMusicAssetId__*/

export async function ensureAutonomousSelectedMusic(env, requestRecord, profileRecord = null) {
  if (!requestRecord?.id) return requestRecord;
  if (linkedRecordIds(f(requestRecord, "Selected_Music_Asset")).length) return requestRecord;
  let profile = profileRecord;
  if (!profile) {
    const profileId = firstLinkedRecordId(f(requestRecord, "Content_Profile"));
    if (!profileId) return requestRecord;
    profile = await airtableFetch(env, STUDIO_IDEA_PROFILE_TABLE_ID, profileId).catch(() => null);
  }
  if (!profile?.id) return requestRecord;
  const musicAssetId = await selectValidAutonomousMusicAssetId(env,
    mapOperationsProfile(profile).autonomous_music_asset_ids,
    AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID,
  );
  const fields = {
    Selected_Music_Asset: [musicAssetId],
    Background_Music_Mode: "Yes",
  };
  return airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id, {
    method: "PATCH",
    body: JSON.stringify({ fields, typecast: true }),
  });
}
/*__STUDIO_WORKER_END:ensureAutonomousSelectedMusic__*/

export async function stampPhotoReadyIdeaForAutonomousProduce(env, idea, requestRecord) {
  if (!idea?.id || !requestRecord?.id || isExplicitManualIdea(idea)) return requestRecord;
  const alreadyAutonomous = isAutonomousOrigin(f(requestRecord, "Production_Notes"));
  const profileId = firstLinkedRecordId(f(idea, "Content_Profile"))
    || firstLinkedRecordId(f(requestRecord, "Content_Profile"));
  if (!profileId) return requestRecord;
  const profile = await airtableFetch(env, STUDIO_IDEA_PROFILE_TABLE_ID, profileId).catch(() => null);
  if (!f(profile, "Active") || !f(profile, "Autonomous_Produce_Enabled")) return requestRecord;
  const fields = {};
  if (!alreadyAutonomous) {
    fields.Production_Notes = stampAutonomousOrigin(f(requestRecord, "Production_Notes"));
  }
  if (!linkedRecordIds(f(requestRecord, "Selected_Music_Asset")).length) {
    fields.Selected_Music_Asset = [await selectValidAutonomousMusicAssetId(env,
      mapOperationsProfile(profile).autonomous_music_asset_ids,
      AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID,
    )];
    fields.Background_Music_Mode = "Yes";
  }
  if (!Object.keys(fields).length) return requestRecord;
  return airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id, {
    method: "PATCH",
    body: JSON.stringify({ fields, typecast: true }),
  });
}
/*__STUDIO_WORKER_END:stampPhotoReadyIdeaForAutonomousProduce__*/

export async function adoptNextReadyDailyIdea(env, authorization, { limit = 8 } = {}) {
  const profiles = (await listContentProfileRecords(env))
    .filter((record) => Boolean(f(record, "Active")) && Boolean(f(record, "Autonomous_Produce_Enabled")))
    .map(mapOperationsProfile);
  const enabledIds = profiles.map((row) => row.id).filter(Boolean);
  if (!enabledIds.length) return [];

  let ideas = null;
  if (studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)) {
    ideas = await listSupabaseIdeaLane(env, { lane: "photo_ready", limit: 40 }).catch(() => null);
  }
  if (!Array.isArray(ideas)) {
    if (productionModeRoutingEnabled(env)) throw new HttpError(503, "Canonical automatic Idea adoption unavailable");
    ideas = await listRecords(env, env.AIRTABLE_IDEA_TABLE_ID, {
      limit: 40,
      sortField: "Create_Date",
      sortDirection: "asc",
      filterFormula: "AND({Studio_Photo_Wait_Status}='Ready',{Promoted_Content_Record_ID}=BLANK(),{Candidate_Status}!='On Hold',{Candidate_Status}!='Rejected')",
      fields: [
        "Candidate_Title",
        "Content_Profile",
        "Studio_Photo_Wait_Status",
        "Promoted_Content_Record_ID",
        "Candidate_Status",
        "Studio_Matched_Media_Assets",
      ],
    });
  }
  if (!ideas.length) return [];

  const open = await listOpenProductionRequests(env, { limit: 100 });
  const draftByIdea = new Map();
  for (const record of open) {
    const ideaId = firstLinkedRecordId(f(record, "Idea_Candidate"));
    const status = String(f(record, "Request_Status") || "").trim();
    if (!ideaId || draftByIdea.has(ideaId)) continue;
    if (!["Draft", "Ready", "Submitted"].includes(status)) continue;
    if (!f(record, "Active")) continue;
    draftByIdea.set(ideaId, record);
  }

  const plain = ideas.filter(idea => !isExplicitManualIdea(idea)).map((idea) => {
    const draft = draftByIdea.get(idea.id) || null;
    return {
      id: idea.id,
      profile_id: firstLinkedRecordId(f(idea, "Content_Profile")),
      photo_wait_status: String(f(idea, "Studio_Photo_Wait_Status") || "").trim(),
      promoted: Boolean(String(f(idea, "Promoted_Content_Record_ID") || "").trim()),
      candidate_status: String(f(idea, "Candidate_Status") || "").trim(),
      sourcing_mode: String(f(idea, "Asset_Sourcing_Mode") || "").trim(),
      production_mode: f(idea, "Studio_Production_Mode"),
      production_source: f(idea, "Studio_Production_Source"),
      already_autonomous: isAutonomousOrigin(draft ? f(draft, "Production_Notes") : ""),
      draft,
      matched_ids: ideaMatchedMediaIds(idea),
    };
  });

  const adopted = [];
  const max = Math.max(1, Number(limit) || 8);
  for (const idea of dailyIdeasReadyToProduce(plain.filter((row) =>
    !exploreIdeaNeedsApproval({
      productionMode: row.production_mode,
      productionSource: row.production_source,
      sourcingMode: row.sourcing_mode,
      candidateStatus: row.candidate_status,
    })
  ), enabledIds)) {
    if (adopted.length >= max) break;
    // Refresh incomplete legacy projections instead of adding unsupported fields (HTTP 422).
    if (!idea.sourcing_mode || productionModeRoutingEnabled(env)) {
      const liveIdea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, idea.id).catch(() => null);
      if (!liveIdea || isExplicitManualIdea(liveIdea) || exploreIdeaNeedsApproval({
        productionMode: f(liveIdea, "Studio_Production_Mode"),
        productionSource: f(liveIdea, "Studio_Production_Source"),
        sourcingMode: f(liveIdea, "Asset_Sourcing_Mode"),
        candidateStatus: f(liveIdea, "Candidate_Status"),
      })) continue;
    }
    const draft = idea.draft;
    if (!draft?.id) continue;
    const assetCount = Number(f(draft, "Studio_Master_Asset_Count") || 0);
    if (assetCount < 1) {
      if (!idea.matched_ids.length || !authorization) continue;
      try {
        await attachItem4LibraryAssetIds(env, draft.id, idea.matched_ids, authorization);
      } catch (error) {
        console.warn("daily idea asset attach failed", idea.id, error);
        continue;
      }
    }
    const profile = profiles.find((row) => row.id === idea.profile_id) || null;
    const profileRecord = profile?.id
      ? await airtableFetch(env, STUDIO_IDEA_PROFILE_TABLE_ID, profile.id).catch(() => null)
      : null;
    const fields = {
      Production_Notes: stampAutonomousOrigin(f(draft, "Production_Notes")),
    };
    if (!linkedRecordIds(f(draft, "Selected_Music_Asset")).length) {
      fields.Selected_Music_Asset = [pickAutonomousMusicAssetId(
        (profile?.autonomous_music_asset_ids?.length
          ? profile.autonomous_music_asset_ids
          : mapOperationsProfile(profileRecord || {}).autonomous_music_asset_ids),
        AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID,
      )];
      fields.Background_Music_Mode = "Yes";
    }
    await airtableFetch(env, PRODUCTION_REQUEST_TABLE, draft.id, {
      method: "PATCH",
      body: JSON.stringify({ fields, typecast: true }),
    });
    adopted.push({ idea_id: idea.id, production_request_id: draft.id });
  }
  return adopted;
}
/*__STUDIO_WORKER_END:adoptNextReadyDailyIdea__*/

export async function listAutonomousDraftRequests(env) {
  const limit = Math.max(40, AUTONOMOUS_HOUR_ASSET_DRAIN + 10);
  if (studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)) {
    const rows = await listSupabaseAutonomousDraftRequests(env, { limit }).catch(() => null);
    if (Array.isArray(rows)) return rows;
  }
  return listRecords(env, PRODUCTION_REQUEST_TABLE, {
    limit,
    // Autonomous harvest + operator Prepare-to-Review both need Draft/Ready/Submitted resume.
    // More than one row so a Chicago/LA draft cannot block the next Miami or NYC draft.
    filterFormula: "AND(OR({Request_Status}='Draft',{Request_Status}='Ready',{Request_Status}='Submitted'),OR(FIND('origin=autonomous',{Production_Notes}&'')>0,FIND('origin=prepare-to-review',{Production_Notes}&'')>0))",
    sortField: "Created_At",
    sortDirection: "asc",
  });
}
/*__STUDIO_WORKER_END:listAutonomousDraftRequests__*/

export async function annotateAutonomousResumeDrafts(env, drafts) {
  const profiles = (await listContentProfileRecords(env))
    .filter((record) => Boolean(f(record, "Active")) && Boolean(f(record, "Autonomous_Produce_Enabled")))
    .map(mapOperationsProfile);
  const enabled = new Set(profiles.map((row) => row.id));
  const annotated = [];
  const nowMs = Date.now();
  for (let requestRecord of drafts || []) {
    let notes = String(f(requestRecord, "Production_Notes") || "");
    // Factory revision is an operator hold. Skip it before undefer: Ready
    // variants would clear a deferred stamp and this draft would lock FIFO again.
    if (productionNotesRevisionOpen(notes)) continue;
    let profileId = "";
    if (isAutonomousOrigin(notes) || productionModeRoutingEnabled(env)) {
      const ideaId = firstLinkedRecordId(f(requestRecord, "Idea_Candidate"));
      const idea = ideaId
        ? await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, ideaId).catch(() => null)
        : null;
      if (isExplicitManualIdea(idea) || (productionModeRoutingEnabled(env) && !idea?.id)) continue;
      if (isAutonomousOrigin(notes)) profileId = firstLinkedRecordId(idea ? f(idea, "Content_Profile") : "");
    }
    let variantStatus = String(f(requestRecord, "Studio_Variant_Status") || "").trim();
    let variantUpdatedAt = f(requestRecord, "Studio_Variant_Updated_At") || requestRecord.createdTime || "";
    const draftCreatedAt = f(requestRecord, "Created_At") || requestRecord.createdTime || "";
    // Crops can finish while the parent stays Preparing (reconcile gap). Reconcile
    // before parking so Ready drafts are not deferred forever.
    if (isAutonomousOrigin(notes) && (variantStatus === "Preparing" || variantStatus === "Error")) {
      try {
        const resumed = await item4ResumePendingVariants(env, requestRecord.id, requestRecord);
        if (resumed?.record) {
          // Variant writes may return a sparse PATCH projection. Never
          // feed that response into the manifest, note or ownership logic.
          requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id);
          variantStatus = String(f(requestRecord, "Studio_Variant_Status") || "").trim();
          variantUpdatedAt = f(requestRecord, "Studio_Variant_Updated_At") || requestRecord.createdTime || "";
          notes = String(f(requestRecord, "Production_Notes") || notes);
        }
      } catch (error) {
        console.warn("autonomous prepare reconcile before resume failed", requestRecord.id, error);
      }
    }
    // 30m SLA: re-enter FIFO when Ready (or non-Preparing overdue), not only after reconcile.
    if (isAutonomousOrigin(notes)
      && shouldClearAutonomousResumeDeferred(notes, variantStatus, draftCreatedAt, nowMs)) {
      try {
        const cleared = clearAutonomousResumeDeferred(notes);
        await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id, {
          method: "PATCH",
          body: JSON.stringify({ fields: { Production_Notes: cleared }, typecast: true }),
        });
        requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id);
        notes = String(f(requestRecord,"Production_Notes")||"");
      } catch (error) {
        console.warn("autonomous undefer for SLA drain failed", requestRecord.id, error);
      }
    }
    // Auto-park long-Preparing drafts so FIFO can reach the next city.
    if (isAutonomousOrigin(notes) && !isAutonomousResumeDeferred(notes)
      && autonomousPreparingIsStale(variantStatus, variantUpdatedAt, nowMs, 12 * 60 * 1000, draftCreatedAt)) {
      try {
        await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id, {
          method: "PATCH",
          body: JSON.stringify({
            fields: { Production_Notes: stampAutonomousResumeDeferred(notes, "preparing_stale") },
            typecast: true,
          }),
        });
      } catch (error) {
        console.warn("autonomous defer preparing draft failed", requestRecord.id, error);
      }
      continue;
    }
    annotated.push({
      requestRecord,
      notes,
      profile_id: profileId,
      variant_status: variantStatus,
      variant_updated_at: variantUpdatedAt,
      created_at: draftCreatedAt,
    });
  }
  return { annotated, enabledIds: [...enabled], nowMs };
}
/*__STUDIO_WORKER_END:annotateAutonomousResumeDrafts__*/

export async function selectAutonomousResumeDraft(env, drafts) {
  const { annotated, enabledIds, nowMs } = await annotateAutonomousResumeDrafts(env, drafts);
  const chosen = firstAutonomousResumeDraft(annotated, enabledIds, nowMs);
  return chosen?.requestRecord || null;
}
/*__STUDIO_WORKER_END:selectAutonomousResumeDraft__*/

export async function selectAutonomousResumeDraftBatch(env, drafts, { limit = AUTONOMOUS_HOUR_ASSET_DRAIN } = {}) {
  const { annotated, enabledIds, nowMs } = await annotateAutonomousResumeDrafts(env, drafts);
  return listAutonomousResumeDrafts(annotated, enabledIds, { limit, nowMs })
    .map((row) => row?.requestRecord)
    .filter(Boolean);
}
/*__STUDIO_WORKER_END:selectAutonomousResumeDraftBatch__*/

export async function alignAutonomousDraftContentType(env, requestRecord, contentType) {
  const current = String(f(requestRecord, "Master_Content_Type") || "").trim();
  if (!contentType || current === contentType) return requestRecord;
  return airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id, {
    method: "PATCH",
    body: JSON.stringify({ fields: { Master_Content_Type: contentType }, typecast: true }),
  });
}
/*__STUDIO_WORKER_END:alignAutonomousDraftContentType__*/

export async function resumeAutonomousDrafts(env, authorization, ctx, drafts, chicago, slot, options = {}) {
  const drainLimit = Math.max(
    1,
    Number(options.drainLimit) || (options.hourAssetDrain ? AUTONOMOUS_HOUR_ASSET_DRAIN : 1),
  );
  const batch = await selectAutonomousResumeDraftBatch(env, drafts, { limit: Math.max(drainLimit * 2, drainLimit) });
  if (!batch.length) {
    return { status: "no_enabled_profile", chicago_date: chicago.date, slot, resumed: [] };
  }
  // Prefer drafts with masters; park empty ones.
  const withAssets = [];
  for (const candidate of batch) {
    if (withAssets.length >= drainLimit) break;
    // Exact full canonical read before interpreting missing master assets.
    const requestRecord=await airtableFetch(env,PRODUCTION_REQUEST_TABLE,candidate.id);
    if(requestRecord?.id!==candidate.id||!f(requestRecord,"Active")||
      productionNotesRevisionOpen(f(requestRecord,"Production_Notes"))||
      !["Draft","Ready","Submitted"].includes(String(f(requestRecord,"Request_Status")||"")))continue;
    const mediaAssetIds = autonomousMasterMediaIds(item4ParseJson(f(requestRecord, "Studio_Master_Assets_JSON"), []));
    if (!mediaAssetIds.length) {
      await parkAutonomousResumeDraft(env, requestRecord, "resume_missing_assets");
      continue;
    }
    withAssets.push({ requestRecord, mediaAssetIds });
  }
  if (!withAssets.length) {
    return { status: "no_enabled_profile", chicago_date: chicago.date, slot, resumed: [], skip_reason: "resume_missing_assets" };
  }
  drafts = withAssets.map((row) => row.requestRecord);
  const ids = drafts.map((row) => row.id);
  const ideaIds = drafts.map((row) => firstLinkedRecordId(f(row, "Idea_Candidate"))).filter(Boolean);
  const baseDeferProduce = Boolean(options.deferProduce);

  const runAll = async () => {
    const results = [];
    let enqueuedProduce = false;
    for (let index = 0; index < withAssets.length; index += 1) {
      const { requestRecord, mediaAssetIds } = withAssets[index];
      const ideaId = firstLinkedRecordId(f(requestRecord, "Idea_Candidate"));
      if (!ideaId) {
        results.push({ production_request_id: requestRecord.id, status: "skipped", skip_reason: "missing_idea" });
        continue;
      }
      const idea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, ideaId);
      if (isExplicitManualIdea(idea)) {
        results.push({production_request_id:requestRecord.id,status:"skipped",skip_reason:"manual_production"});
        continue;
      }
      const contentType = ownerPhotoSetResumeType(f(requestRecord,"Production_Notes"), f(idea,"Production_Content_Type"), f(requestRecord,"Master_Content_Type"), autonomousCanonicalContentType(
        String(f(idea, "Production_Content_Type") || "Vertical Short Video").trim()
      ));
      // Serialize Remotion: only the first asset-ready draft enqueues produce in this pass.
      const deferProduce = baseDeferProduce || enqueuedProduce || index > 0;
      try {
        if(contentType!=="Photo Set" && !ordinaryPhotoReadyDraft(idea.fields,requestRecord.fields,item4AssetManifest(requestRecord)))
          await alignAutonomousDraftContentType(env, requestRecord, contentType);
        const finished = await finishAutonomousProductionRequest(env, authorization, ctx, idea, requestRecord, {
          content_type: contentType,
          media_asset_ids: mediaAssetIds,
        }, {
          awaitFinish: true,
          scheduled: Boolean(options.scheduled),
          deferProduce,
        });
        if (!finished.waiting && !finished.deferred_produce) enqueuedProduce = true;
        results.push({
          production_request_id: finished.production_request_id,
          idea_id: finished.idea_id,
          status: finished.waiting
            ? (finished.waiting_reason === "production_backpressure" ? "production_backpressure" : finished.waiting_reason === "awaiting_i4" ? "awaiting_i4" : "waiting_variants")
            : (finished.deferred_produce ? "promoted_deferred_produce" : "producing"),
        });
      } catch (error) {
        console.warn("autonomous draft resume failed", requestRecord.id, error);
        if (autonomousErrorIsFactoryRevision(error)) {
          results.push({
            production_request_id: requestRecord.id,
            idea_id: ideaId,
            status: "reset",
            skip_reason: "skip_factory_revision_open",
          });
        } else {
          results.push({
            production_request_id: requestRecord.id,
            idea_id: ideaId,
            status: "skipped",
            skip_reason: String(error?.message || error).slice(0, 180),
          });
        }
      }
    }
    if (results.length && results.every((row) => row.skip_reason === "skip_factory_revision_open")) {
      await releaseAutonomousRevisionLock(env, chicago, {
        productionRequestId: results[0].production_request_id,
        ideaId: results[0].idea_id,
      });
      return results;
    }
    const waitingI4 = results.some((row) => row.status === "awaiting_i4");
    const waiting = results.some((row) => row.status === "waiting_variants");
    const producing = results.some((row) => row.status === "producing" || row.status === "promoted_deferred_produce");
    await studioSaveAutonomousLastRun(env, {
      status: waitingI4 ? "awaiting_i4" : (waiting ? "waiting_variants" : (producing ? "producing" : "skipped")),
      skip_reason: waitingI4
        ? "awaiting_i4"
        : (waiting ? "variants_still_preparing" : (baseDeferProduce ? "deferred_produce_prior_in_flight" : null)),
      chicago_date: chicago.date,
      slot,
      idea_id: ideaIds[ideaIds.length - 1] || null,
      production_request_id: ids[ids.length - 1] || null,
      production_request_ids: ids,
      resumed: results,
      hour_asset_drain: drainLimit,
      deferred_produce: baseDeferProduce || undefined,
      prior_produce_request_id: options.priorProduceRequestId || null,
    });
    return results;
  };

  await studioSaveAutonomousLastRun(env, {
    status: "resuming",
    skip_reason: null,
    chicago_date: chicago.date,
    slot,
    idea_id: ideaIds[0] || null,
    production_request_id: ids[0] || null,
    production_request_ids: ids,
    hour_asset_drain: drainLimit,
    prior_produce_request_id: options.priorProduceRequestId || null,
  });

  if (ctx?.waitUntil) {
    ctx.waitUntil(runAll().catch((error) => {
      console.warn("autonomous draft resume failed", error);
    }));
    return {
      status: "resuming",
      chicago_date: chicago.date,
      slot,
      resumed: drafts.map((row, index) => ({
        production_request_id: row.id,
        idea_id: ideaIds[index] || null,
      })),
    };
  }

  const results = await runAll();
  return {
    status: results.some((row) => row.status === "awaiting_i4")
      ? "awaiting_i4"
      : (results.some((row) => row.status === "waiting_variants") ? "waiting_variants" : "producing"),
    chicago_date: chicago.date,
    slot,
    resumed: results,
  };
}
/*__STUDIO_WORKER_END:resumeAutonomousDrafts__*/

export async function studioHealAutonomousRevisionLock(env) {
  const last = await studioLoadAutonomousLastRun(env);
  const requestId = String(last?.production_request_id || "").trim();
  if (!requestId) return { healed: 0 };
  const requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId).catch(() => null);
  const finding = classifyAutonomousRevisionLock(last, f(requestRecord, "Production_Notes"));
  if (!finding) return { healed: 0 };
  await releaseAutonomousRevisionLock(env, chicagoNowParts(), {
    productionRequestId: requestId,
    ideaId: last?.idea_id || null,
  });
  return { healed: 1, fingerprint: finding.fingerprint, record_id: requestId };
}
/*__STUDIO_WORKER_END:studioHealAutonomousRevisionLock__*/

/**
 * Delete Promoted Idea Candidates that never got a Content Item id.
 * Daily heavy :00 — orphans do not need a 5-minute tick.
 */
export async function listPromotedOrphanIdeas(env, {
  limit = PROMOTED_ORPHAN_HEAL_LIMIT,
  minAgeMs = PROMOTED_ORPHAN_MIN_AGE_MS,
  nowMs = Date.now(),
} = {}) {
  if (!studioSupabaseConfigured(env)) return [];
  const cap = Math.max(1, Math.min(200, Number(limit) || PROMOTED_ORPHAN_HEAL_LIMIT));
  const rows = await supabaseRest(
    env,
    "idea_candidates?status=eq.Promoted"
      + "&or=(payload->>Promoted_Content_Record_ID.is.null,payload->>Promoted_Content_Record_ID.eq.)"
      + "&select=airtable_record_id,candidate_title,status,payload,created_at"
      + `&order=created_at.asc.nullslast&limit=${cap}`,
  ).catch(() => []);
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => isPromotedOrphanIdea(row, { nowMs, minAgeMs }));
}
/*__STUDIO_WORKER_END:listPromotedOrphanIdeas__*/

export async function studioHealPromotedOrphanIdeas(env, {
  limit = PROMOTED_ORPHAN_HEAL_LIMIT,
  minAgeMs = PROMOTED_ORPHAN_MIN_AGE_MS,
  nowMs = Date.now(),
} = {}) {
  if (studioWriteSource(env) !== "supabase" || !studioSupabaseConfigured(env)) {
    return { healed: 0, skipped: "supabase_write_required" };
  }
  const orphans = await listPromotedOrphanIdeas(env, { limit, minAgeMs, nowMs });
  const deleted = [];
  for (const row of orphans) {
    const id = String(row.airtable_record_id || "").trim();
    if (!/^rec[A-Za-z0-9]+$/.test(id)) continue;
    try {
      await supabaseRest(env, `idea_candidates?airtable_record_id=eq.${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
      deleted.push(id);
    } catch (error) {
      console.warn("promoted orphan idea delete failed", id, error);
    }
  }
  if (deleted.length) {
    console.info("promoted orphan ideas deleted", JSON.stringify({ count: deleted.length, ids: deleted.slice(0, 20) }));
  }
  return { healed: deleted.length, deleted };
}
/*__STUDIO_WORKER_END:studioHealPromotedOrphanIdeas__*/

export async function releaseAutonomousRevisionLock(env, chicago, { productionRequestId = null, ideaId = null } = {}) {
  return studioSaveAutonomousLastRun(env, autonomousRevisionLockReset({
    chicagoDate: chicago?.date || null,
    productionRequestId,
    ideaId,
  }));
}
/*__STUDIO_WORKER_END:releaseAutonomousRevisionLock__*/

export async function parkAutonomousResumeDraft(env, requestRecord, reason) {
  if (!requestRecord?.id) return;
  try {
    const fresh=await airtableFetch(env,PRODUCTION_REQUEST_TABLE,requestRecord.id);
    if(fresh?.id!==requestRecord.id||!f(fresh,"Active")||productionNotesRevisionOpen(f(fresh,"Production_Notes")))return;
    const notes=String(f(fresh,"Production_Notes")||"");
    if(isAutonomousResumeDeferred(notes))return;
    if(reason==="resume_missing_assets"&&autonomousMasterMediaIds(item4ParseJson(f(fresh,"Studio_Master_Assets_JSON"),[])).length)return;
    if(reason==="resume_missing_assets"&&String(f(fresh,"Studio_Master_Asset_Status")||"")==="Ready")
      throw new HttpError(503,"Ready master manifest unavailable; preserve request for retry");
    await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestRecord.id, {
      method: "PATCH",
      body: JSON.stringify({
        fields: { Production_Notes: stampAutonomousResumeDeferred(notes, reason) },
        typecast: true,
      }),
    });
  } catch (error) {
    console.warn("autonomous park draft failed", requestRecord.id, error);
  }
}
/*__STUDIO_WORKER_END:parkAutonomousResumeDraft__*/

export async function countAutonomousOpenIdeas(env, { cap = AUTONOMOUS_OPEN_IDEAS_CAP } = {}) {
  if (!env?.AIRTABLE_IDEA_TABLE_ID) return 0;
  const limit = Math.max(1, Number(cap) || AUTONOMOUS_OPEN_IDEAS_CAP) + 1;
  const rows = await listRecords(env, env.AIRTABLE_IDEA_TABLE_ID, {
    limit,
    fields: ["Candidate_Status", "Promoted_Content_Record_ID"],
    filterFormula: AUTONOMOUS_OPEN_IDEAS_FORMULA,
  }).catch(() => []);
  return Array.isArray(rows) ? rows.length : 0;
}
/*__STUDIO_WORKER_END:countAutonomousOpenIdeas__*/

export async function fillAutonomousCityIdeas(env, authorization, {
  ctx = null,
  chicago,
  slot,
  profileId,
  counts,
  skips,
  preferredSubject,
  refillScores,
  createBudget = AUTONOMOUS_IDEAS_PER_HOUR,
}) {
  const deficit = refillScores?.[profileId]?.deficit;
  // Never produce more estimated ideas than the remaining output gap.
  // The five-output multiplier is for planning, not an inventory counter.
  const estimatedNeeded = deficit == null
    ? AUTONOMOUS_IDEAS_PER_HOUR
    : autonomousIdeasForOutputDeficit(deficit);
  const hourGoal = Math.min(AUTONOMOUS_IDEAS_PER_HOUR, estimatedNeeded);
  let count = Math.max(0, Number(counts?.[profileId]) || 0);
  const budget = Math.max(0, Number(createBudget) || 0);
  const goal = Math.min(hourGoal, count + budget);
  const profile = await airtableFetch(env, STUDIO_IDEA_PROFILE_TABLE_ID, profileId);
  const profileSettings = mapOperationsProfile(profile);
  let saved = await studioSaveAutonomousLastRun(env, {
    status: "picking",
    skip_reason: null,
    chicago_date: chicago.date,
    chicago_hour: chicago.hour,
    slot,
    preferred_subject: preferredSubject || null,
    scheduled_target: AUTONOMOUS_SCHEDULED_TARGET,
    open_ideas_cap: AUTONOMOUS_OPEN_IDEAS_CAP,
    ideas_per_hour: hourGoal,
    refill_profile_id: profileId,
    ideas_by_profile: { ...counts, [profileId]: count },
    hour_profile_skip: { ...skips },
    refill: refillScores ? Object.values(refillScores) : null,
  });
  let created = 0;
  const receipts = [];
  let failures = 0, unresolved = 0, errorClass = null;
  const recordFailure = error => {
    failures++;
    errorClass = ["TypeError","ReferenceError","SyntaxError","RangeError","HttpError"].includes(error?.name) ? error.name : "Error";
  };
  const persist = async (status, skipReason) => {
    saved = await studioSaveAutonomousLastRun(env, {
      status,
      skip_reason: skipReason || null,
      chicago_date: chicago.date,
      chicago_hour: chicago.hour,
      slot,
      ideas_by_profile: { ...counts, [profileId]: count },
      hour_profile_skip: { ...skips },
      ideas_per_hour: hourGoal,
      open_ideas_cap: AUTONOMOUS_OPEN_IDEAS_CAP,
      ideas_created_this_pass: created,
      hour_creation_receipts: {[profileId]:receipts},
      hour_profile_failures: {[profileId]:{attempts:failures,unresolved,error_class:errorClass}},
      refill_profile_id: profileId,
      scheduled_target: AUTONOMOUS_SCHEDULED_TARGET,
      scheduled_skip_above: AUTONOMOUS_SCHEDULED_SKIP_ABOVE,
    });
    return saved;
  };
  if (budget <= 0) {
    await persist("skipped", "open_ideas_cap");
    return { created_count: 0, last: saved, counts, skips, stop: true };
  }
  if (count >= goal) {
    await persist("skipped", "hour_quota_met");
    return { created_count: 0, last: saved, counts, skips, stop: false };
  }
  let catalog = [];
  try {
    catalog = await harvestAutonomousLibraryCatalog(env, "", profileId, { refillOnly: true });
  } catch (error) {
    console.warn("autonomous library catalog failed", profileId, error);
    try {
      catalog = await harvestAutonomousLibraryCatalog(env, "", profileId, { refillOnly: true });
    } catch (retryError) {
      console.warn("autonomous library catalog retry failed", profileId, retryError);
      recordFailure(retryError); unresolved++;
      catalog = [];
    }
  }
  const planned = planAutonomousHourIdeas(catalog, {
    // Try more distinct library clusters when historical titles are exhausted.
    goal: Math.min(40, Math.max(0, goal - count) * 4),
    profileName: String(f(profile, "Profile_Name") || "").trim(),
    startIndex: count,
  });
  for (const plannedPick of planned) {
    if (count >= goal) break;
    const pick = {
      ...plannedPick,
      content_type: autonomousCanonicalContentType(plannedPick.content_type),
    };
    let idea = null;
    let requestRecord = null;
    let savedThis = false, duplicate = false;
    for (let attempt = 0; attempt < 3 && !savedThis; attempt += 1) {
      try {
        if (!idea) {
          idea = await createAutonomousIdea(env, profile, pick, ctx);
          if (!idea?.id) { idea = null; throw new Error("Idea creation receipt missing"); }
          count++; created++; counts[profileId] = count;
          receipts.push(idea.id);
          await persist("producing", null);
        }
        if ((pick.media_asset_ids || []).length) {
          if (!requestRecord) {
            const defaults = productionRequestDefaultsFromIdea(idea);
            const narration = resolveAutonomousNarrationVoice(profileSettings, {
              voice_id: PHASE6_DEFAULT_VOICE_ID,
              voice_name: "Kate",
            });
            const musicAssetId = pickAutonomousMusicAssetId(
              profileSettings.autonomous_music_asset_ids,
              AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID,
            );
            const input = await cleanProductionRequestPayload({
              ...defaults,
              content_type: pick.content_type,
              platforms: [...AUTONOMOUS_STANDARD_PLATFORMS],
              voiceover_mode: "Yes",
              background_music_mode: "Yes",
              thumbnail_mode: "Yes",
              video_duration_seconds: null,
              voiceover_duration_seconds: null,
              voiceover_tail_seconds: 0,
              music_start_seconds: 0,
              selected_music_asset_id: musicAssetId,
              voice_id: narration.voice_id || PHASE6_DEFAULT_VOICE_ID,
              voice_name: narration.voice_name || "Kate",
              carousel_image_mode: "Manual Upload",
              caption_mode: pick.post_caption ? "AI improve" : "AI decides",
              requested_caption: pick.post_caption || "",
              production_notes: `origin=autonomous cited_trend=${pick.cited_trend || ""}`.slice(0, 3000),
              primary_location: pick.primary_location || defaults.primary_location,
            }, env);
            requestRecord = await existingDraftForIdea(env, idea.id, authorization)
              || await createDraftForIdea(env, idea, authorization, input);
          }
          await attachItem4LibraryAssetIds(env, requestRecord.id, pick.media_asset_ids, authorization);
        }
        saved = await studioSaveAutonomousLastRun(env, {
          status: "producing",
          skip_reason: null,
          chicago_date: chicago.date,
          chicago_hour: chicago.hour,
          slot,
          idea_id: idea.id,
          production_request_id: requestRecord?.id || null,
          ideas_by_profile: { ...counts },
          hour_profile_skip: { ...skips },
          ideas_per_hour: hourGoal,
          open_ideas_cap: AUTONOMOUS_OPEN_IDEAS_CAP,
          ideas_created_this_pass: created,
          hour_creation_receipts: {[profileId]:receipts},
          refill_profile_id: profileId,
          scheduled_target: AUTONOMOUS_SCHEDULED_TARGET,
          scheduled_skip_above: AUTONOMOUS_SCHEDULED_SKIP_ABOVE,
        });
        savedThis = true;
      } catch (error) {
        if (!idea && error?.status === 409 && /already used within 365 days/.test(String(error?.message || ""))) {
          duplicate = true;
          console.warn("autonomous hour skipped repeat subject", profileId, pick.candidate_title);
          break;
        }
        recordFailure(error);
        console.warn("autonomous hour idea failed", profileId, attempt, errorClass);
      }
    }
    if (!savedThis && !duplicate) unresolved++;
  }
  // A genuine inventory/unique-subject shortfall is an ordinary per-hour stop,
  // not a reason to rescan unchanged photos or generate capture tasks.
  if (!unresolved && count < goal) skips[profileId] = "existing_images_or_unique_subjects_exhausted";
  await persist(unresolved ? "failed" : created ? "producing" : "skipped",
    unresolved ? "hour_creation_failed" : count < goal ? "existing_images_or_unique_subjects_exhausted" : created ? null : "hour_create_short");
  return { created_count: created, last: saved, counts, skips, stop: false };
}
/*__STUDIO_WORKER_END:fillAutonomousCityIdeas__*/

export async function fillAutonomousScheduledHour(env, authorization, {
  ctx = null,
  chicago,
  slot,
  last,
  profiles,
  preferredSubject = "",
}) {
  const openIdeasCount = await countAutonomousOpenIdeas(env);
  const openIdeasRoom = autonomousOpenIdeasRoom(openIdeasCount);
  const sameSlot = String(last?.slot || "") === String(slot || "");
  if (autonomousOpenIdeasAtCap(openIdeasCount)) {
    if (sameSlot && last?.status === "skipped" && last?.skip_reason === "open_ideas_cap") {
      return { terminal: true, created_count: 0, last, result: last };
    }
    const saved = await studioSaveAutonomousLastRun(env, {
      skipped: "open_ideas_cap",
      chicago_date: chicago.date,
      chicago_hour: chicago.hour,
      slot,
      status: "skipped",
      skip_reason: "open_ideas_cap",
      open_ideas_count: openIdeasCount,
      open_ideas_cap: AUTONOMOUS_OPEN_IDEAS_CAP,
      scheduled_target: AUTONOMOUS_SCHEDULED_TARGET,
      ideas_per_hour: AUTONOMOUS_IDEAS_PER_HOUR,
    });
    return { terminal: true, created_count: 0, last: saved, result: saved };
  }
  const {scores: verifiedScores, unavailable} = await loadVerifiedAutonomousCityScores(
    (rows, opts) => studioLoadAutonomousRefillScores(env, rows, opts), profiles, AUTONOMOUS_SCHEDULED_TARGET);
  profiles = profiles.filter(p => verifiedScores[p.id]);
  if (unavailable.length) console.warn("Hourly inventory unavailable", unavailable);
  if (!profiles.length) {
    const saved = await studioSaveAutonomousLastRun(env, {
      status: "failed", skip_reason: "global_inventory_unavailable", slot,
      chicago_date: chicago.date, chicago_hour: chicago.hour, unavailable,
    });
    return {terminal:false, created_count:0, last:saved, result:saved};
  }
  const globalInventory = {
    target: AUTONOMOUS_SCHEDULED_TARGET,
    load: profiles.reduce((sum, profile) => sum + verifiedScores[profile.id].pipeline_load, 0),
    remaining_ideas: profiles.reduce(
      (sum, profile) => sum + verifiedScores[profile.id].estimated_ideas_needed, 0),
  };
  if (globalInventory.remaining_ideas <= 0) {
    const saved = await studioSaveAutonomousLastRun(env, {
      status: unavailable.length ? "failed" : "skipped",
      skip_reason: unavailable.length ? "profile_inventory_unavailable" : "global_idea_target_met",
      unavailable, slot, chicago_date: chicago.date, chicago_hour: chicago.hour,
      global_pipeline_load: globalInventory.load,
      per_profile_target: globalInventory.target,
    });
    return { terminal: unavailable.length === 0, created_count: 0, last: saved, result: saved };
  }
  const refillScores = verifiedScores;
  const needing = autonomousProfilesNeedingRefill(profiles, refillScores);
  const open = autonomousRefillProfilesStillOpen(profiles, refillScores, last, slot);
  if (!open.length) {
    const exhausted = needing.length > 0 && needing.every((row) => sameSlot && last?.hour_profile_skip?.[row.id]);
    const skipReason = exhausted ? "no_distinct_subject" : "hour_quota_met";
    if (!unavailable.length && sameSlot && last?.status === "skipped" && last?.skip_reason === skipReason) {
      return { terminal: true, created_count: 0, last, result: last };
    }
    const saved = await studioSaveAutonomousLastRun(env, {
      unavailable,
      skipped: unavailable.length ? null : skipReason,
      chicago_date: chicago.date,
      chicago_hour: chicago.hour,
      slot,
      status: unavailable.length ? "failed" : "skipped",
      skip_reason: unavailable.length ? "profile_inventory_unavailable" : skipReason,
      scheduled_target: globalInventory.target,
      ideas_per_hour: AUTONOMOUS_IDEAS_PER_HOUR,
      hour_complete: !unavailable.length && skipReason === "hour_quota_met",
      ideas_by_profile: sameSlot ? (last?.ideas_by_profile || {}) : {},
      hour_profile_skip: sameSlot ? (last?.hour_profile_skip || {}) : {},
      refill: refillScores ? Object.values(refillScores) : null,
    });
    return { terminal: unavailable.length === 0, created_count: 0, last: saved, result: saved };
  }
  const picked = pickAutonomousRefillProfile(open, refillScores) || open[0];
  const order = autonomousProfileHarvestOrder(open, picked?.id, refillScores);
  const counts = sameSlot && last?.ideas_by_profile ? { ...last.ideas_by_profile } : {};
  const skips = sameSlot && last?.hour_profile_skip ? { ...last.hour_profile_skip } : {};
  let createdCount = 0;
  let workingLast = last;
  const failedProfiles = [];
  const pressureDeferrals = [];
  for (const candidate of order) {
    const createBudget = Math.min(
      autonomousOpenIdeasCreateBudget(openIdeasCount, createdCount),
      Math.max(0, globalInventory.remaining_ideas - createdCount),
    );
    if (createBudget <= 0) break;
    if (!candidate?.id || !autonomousProfileHourOpen({ slot, ideas_by_profile: counts, hour_profile_skip: skips }, slot, candidate.id)) {
      continue;
    }
    // This hourly lane creates an Idea AND its Production draft. Defer only
    // the speculative new pair; existing drafts were drained before this call.
    const pressure=await readProductionPressure(env,candidate.id,path=>supabaseRest(env,path));
    console.info("4632 hourly intake pressure",JSON.stringify({profile_id:candidate.id,...pressure}));
    if(pressure.defer){
      pressureDeferrals.push({profile_id:candidate.id,reason:pressure.reason});
      continue;
    }
    let outcome;
    try { outcome = await fillAutonomousCityIdeas(env, authorization, {
      ctx,
      chicago,
      slot,
      profileId: candidate.id,
      counts,
      skips,
      preferredSubject,
      refillScores,
      createBudget,
    }); } catch (error) {
      failedProfiles.push(candidate.id);
      workingLast = await studioSaveAutonomousLastRun(env, {slot, status:"failed",
        skip_reason:"hour_city_failed", refill_profile_id:candidate.id,
        hour_profile_failures:{[candidate.id]:{attempts:1,unresolved:1,error_class:"Error"}},
        ideas_by_profile:counts, hour_profile_skip:skips});
      continue;
    }
    if (outcome.last?.status === "failed") failedProfiles.push(candidate.id);
    workingLast = outcome.last || workingLast;
    createdCount += outcome.created_count || 0;
    if (outcome.stop || autonomousOpenIdeasCreateBudget(openIdeasCount, createdCount) <= 0) break;
  }
  if (unavailable.length || failedProfiles.length) workingLast = await studioSaveAutonomousLastRun(env, {
    ...workingLast, status: "failed",
    skip_reason: unavailable.length ? "profile_inventory_unavailable" : "hour_creation_failed", unavailable, failed_profiles:failedProfiles, hour_complete: false,
  });
  if(pressureDeferrals.length && !unavailable.length && !failedProfiles.length){
    workingLast=await studioSaveAutonomousLastRun(env,{
      ...workingLast,slot,status:createdCount?"producing":"skipped",
      skip_reason:createdCount?null:"production_backpressure",
      production_pressure_deferrals:pressureDeferrals,hour_complete:false,
      ideas_by_profile:counts,hour_profile_skip:skips,
    });
  }
  const stillOpen = autonomousRefillProfilesStillOpen(profiles, refillScores, workingLast, slot);
  // Preserve the global open-Idea cap.
  const cappedOut = (openIdeasRoom > 0 && autonomousOpenIdeasCreateBudget(openIdeasCount, createdCount) <= 0)
    || createdCount >= globalInventory.remaining_ideas;
  return {
    terminal: unavailable.length === 0 && failedProfiles.length === 0 && pressureDeferrals.length===0 && (stillOpen.length === 0 || cappedOut),
    created_count: createdCount,
    last: workingLast,
    result: workingLast,
  };
}
/*__STUDIO_WORKER_END:fillAutonomousScheduledHour__*/

export async function executeStudioAutonomousProduce(env, ctx, options = {}) {
  const chicago = autonomousClockForCron(chicagoNowParts(), options.cronMinute);
  // Hourly refill slot (date:hHH). Legacy am/pm slots still match claimed hours at 8/16.
  const slot = autonomousRefillSlot(chicago) || autonomousSlot(chicago);
  const topOfHour = autonomousAtTopOfHour(chicago);
  const harvestThisHour = Boolean(
    options.scheduled && !options.force && !options.dry_run && !options.resume_only && topOfHour
  );
  let last = await studioLoadAutonomousLastRun(env);
  let authorization = options.authorization;
  if (!authorization?.user?.record_id) {
    authorization = await resolveStudioCronAuthorization(env);
  }

  // A stuck Preparing / I4 wait / hung resuming must not monopolize FIFO
  // (Color Rush status=resuming for hours left Needs eyes empty).
  const lastStatus = String(last?.status || "").trim();
  // Prior job already finished → clear the lock and take the next draft.
  // Do not park Promoted+done rows as deferred (that was parking Color Rush).
  if (last.production_request_id) {
    const prior = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, last.production_request_id).catch(() => null);
    const priorStatus = String(f(prior, "Request_Status") || "").trim();
    const priorJob = prior ? parseStudioProductionJob(prior) : null;
    const priorStep = String(priorJob?.step || "").trim();
    if (priorStatus === "Promoted" && (priorStep === "done" || priorStep === "blocked")) {
      last = await studioSaveAutonomousLastRun(env, {
        status: "reset",
        skip_reason: priorStep === "done" ? "prior_job_done_advance_fifo" : "prior_job_blocked_advance_fifo",
        chicago_date: chicago.date,
        slot: null,
        idea_id: null,
        production_request_id: null,
        completed_production_request_id: last.production_request_id,
        completed_idea_id: last.idea_id || null,
      });
    }
  }
  const waitingStale = autonomousWaitingIsStale(last) || (
    Boolean(options.force)
    && ["waiting_variants", "awaiting_i4", "resuming", "picking"].includes(lastStatus)
  );
  if (waitingStale && last.production_request_id) {
    const stuck = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, last.production_request_id).catch(() => null);
    const stuckStatus = String(f(stuck, "Request_Status") || "").trim();
    // Only park drafts still waiting on variants / I4 — never park finished produce.
    if (stuckStatus !== "Promoted") {
      await parkAutonomousResumeDraft(env, stuck, String(last.skip_reason || last.status || "waiting_stale"));
    }
    last = await studioSaveAutonomousLastRun(env, {
      status: "reset",
      skip_reason: "skip_stuck_waiting_for_next_draft",
      chicago_date: chicago.date,
      slot: null,
      idea_id: null,
      production_request_id: null,
      parked_production_request_id: last.production_request_id,
      parked_idea_id: last.idea_id || null,
    });
  }

  // An open draft must not swallow the top-of-hour create. :05 ticks still
  // finish that draft. The hour itself always creates its 10 ideas first.
  if (!harvestThisHour && last.production_request_id && last.idea_id) {
    const idea = await airtableFetch(env, env.AIRTABLE_IDEA_TABLE_ID, last.idea_id).catch(() => null);
    const requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, last.production_request_id).catch(() => null);
    const requestStatus = String(f(requestRecord, "Request_Status") || "").trim();
    const notes = f(requestRecord, "Production_Notes");
    const job = requestRecord ? parseStudioProductionJob(requestRecord) : null;
    const jobStep = String(job?.step || "").trim();
    const variantStatus = String(f(requestRecord, "Studio_Variant_Status") || "").trim();
    const variantUpdatedAt = f(requestRecord, "Studio_Variant_Updated_At") || requestRecord?.createdTime || "";
    const draftCreatedAt = f(requestRecord, "Created_At") || requestRecord?.createdTime || "";
    if (
      isAutonomousResumeDeferred(notes)
      || autonomousPreparingIsStale(variantStatus, variantUpdatedAt, Date.now(), 12 * 60 * 1000, draftCreatedAt)
    ) {
      if (!isAutonomousResumeDeferred(notes) && requestRecord) {
        await parkAutonomousResumeDraft(env, requestRecord, "preparing_stale");
      }
      last = await studioSaveAutonomousLastRun(env, {
        status: "reset",
        skip_reason: isAutonomousResumeDeferred(notes) ? "skip_deferred_draft" : "skip_preparing_stale_draft",
        chicago_date: chicago.date,
        idea_id: null,
        production_request_id: null,
        parked_production_request_id: requestRecord?.id || last.production_request_id,
      });
    } else if (productionNotesRevisionOpen(notes)) {
      // Operator hold. Fall through to the next draft. Do not keep this request id.
      last = await releaseAutonomousRevisionLock(env, chicago, {
        productionRequestId: requestRecord?.id || last.production_request_id,
        ideaId: last.idea_id || null,
      });
    } else {
    const lastNeedsResume = ["waiting_variants", "awaiting_i4", "skipped", "reset", "picking", "resuming"].includes(String(last.status || "").trim())
      || autonomousRequestNeedsContinue(requestStatus, notes)
      || (isAutonomousOrigin(notes) && requestStatus === "Promoted" && !jobStep);
    if (["waiting_variants", "awaiting_i4"].includes(String(last.status || "").trim()) && (!idea || !requestRecord)) {
      return studioSaveAutonomousLastRun(env, { ...last, status: "reset", skip_reason: "waiting_record_gone" });
    }
    if (idea && requestRecord && lastNeedsResume && (
      autonomousRequestNeedsContinue(requestStatus, notes)
      || (isAutonomousOrigin(notes) && requestStatus === "Promoted" && !jobStep)
    )) {
    const pick = {
      content_type: String(f(idea, "Production_Content_Type") || "Vertical Short Video").trim() || "Vertical Short Video",
      media_asset_ids: autonomousMasterMediaIds(item4ParseJson(f(requestRecord, "Studio_Master_Assets_JSON"), [])),
    };
    if (!pick.media_asset_ids.length) {
      await parkAutonomousResumeDraft(env, requestRecord, "resume_missing_assets");
      last = await studioSaveAutonomousLastRun(env, {
        status: "reset",
        skip_reason: "resume_missing_assets",
        chicago_date: chicago.date,
        slot,
        idea_id: null,
        production_request_id: null,
        parked_production_request_id: requestRecord.id,
        parked_idea_id: idea?.id || last.idea_id || null,
      });
    } else {
    let finished = null;
    try {
      finished = await finishAutonomousProductionRequest(env, authorization, ctx, idea, requestRecord, pick, {
        awaitFinish: true,
        scheduled: Boolean(options.scheduled),
      });
    } catch (error) {
      if (autonomousErrorIsFactoryRevision(error)) {
        last = await releaseAutonomousRevisionLock(env, chicago, {
          productionRequestId: requestRecord?.id || last.production_request_id,
          ideaId: last.idea_id || null,
        });
      } else {
        return studioSaveAutonomousLastRun(env, {
          ...last,
          status: "skipped",
          skip_reason: String(error?.message || error).slice(0, 180),
          chicago_date: chicago.date,
        });
      }
    }
    if (finished?.waiting && finished.waiting_reason === "production_backpressure") {
      // Pressure is a normal admission deferral, never an SLA failure.
      // Release only the telemetry pointer so committed work can advance.
      last = await studioSaveAutonomousLastRun(env, {
        ...last,status:"reset",skip_reason:"production_backpressure",chicago_date:chicago.date,
        idea_id:null,production_request_id:null,
        deferred_production_request_id:requestRecord.id,
      });
    } else if (finished?.waiting) {
      // Force or 30m SLA breach on the same waiting PR → park and advance FIFO.
      const slaOverdue = photoReadySlaOverdue(draftCreatedAt) || photoReadySlaOverdue(last.at);
      if ((options.force || slaOverdue) && ["waiting_variants", "awaiting_i4"].includes(String(last.status || "").trim())) {
        await parkAutonomousResumeDraft(env, requestRecord, finished.waiting_reason || "variants_still_preparing");
        last = await studioSaveAutonomousLastRun(env, {
          status: "reset",
          skip_reason: options.force ? "force_skip_stuck_waiting" : "sla_skip_stuck_waiting",
          chicago_date: chicago.date,
          idea_id: null,
          production_request_id: null,
          parked_production_request_id: requestRecord.id,
        });
      } else {
        return studioSaveAutonomousLastRun(env, {
          ...last,
          status: finished.waiting_reason === "production_backpressure" ? "production_backpressure" : finished.waiting_reason === "awaiting_i4" ? "awaiting_i4" : "waiting_variants",
          skip_reason: finished.waiting_reason === "production_backpressure" ? "production_backpressure" : finished.waiting_reason === "awaiting_i4" ? "awaiting_i4" : "variants_still_preparing",
          chicago_date: chicago.date,
        });
      }
    } else if (finished) {
      return studioSaveAutonomousLastRun(env, {
        ...last,
        status: "promoted",
        skip_reason: null,
        chicago_date: chicago.date,
        idea_id: finished.idea_id,
        production_request_id: finished.production_request_id,
      });
    }
    }
    }
    }
  }

  // Remotion/produce in flight must NOT block adopt + prepare of the next matched
  // draft (that was the day-long Needs eyes stall). Only defer the next enqueue.
  let priorProduceInFlight = false;
  let priorProduceRequestId = String(last.prior_produce_request_id || "").trim() || null;
  const produceProbeIds = [...new Set([
    last.production_request_id,
    priorProduceRequestId,
  ].filter(Boolean))];
  for (const probeId of produceProbeIds) {
    const requestRecord = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, probeId).catch(() => null);
    const requestStatus = String(f(requestRecord, "Request_Status") || "").trim();
    const job = requestRecord ? parseStudioProductionJob(requestRecord) : null;
    const step = String(job?.step || "").trim();
    if (autonomousProduceJobInFlight(requestStatus, step)) {
      priorProduceInFlight = true;
      priorProduceRequestId = probeId;
      break;
    }
    if (probeId === last.production_request_id
      && ["producing", "promoted", "resuming"].includes(String(last.status || "").trim())
      && requestStatus === "Promoted"
      && (!job || step === "done" || step === "blocked")) {
      // Promoted produce finished — free the lock so the next Draft can resume.
      last = await studioSaveAutonomousLastRun(env, {
        status: "reset",
        skip_reason: step === "done" ? "prior_job_done_advance_fifo" : "prior_promoted_advance_fifo",
        chicago_date: chicago.date,
        slot: null,
        idea_id: null,
        production_request_id: null,
        prior_produce_request_id: null,
        completed_production_request_id: last.production_request_id,
      });
      priorProduceRequestId = null;
    }
  }
  if (!priorProduceInFlight) priorProduceRequestId = null;

  if (autonomousRunIsBusy(last) && !priorProduceInFlight && !harvestThisHour) {
    return { skipped: "in_flight", chicago_date: chicago.date, slot, last };
  }

  // Light + heavy: stamp photo-ready daily ideas after 8am CT so matched drafts
  // never sit past the 30m SLA waiting for the next heavy harvest tick.
  if (dailyIdeaProduceHasStarted(chicago, { force: Boolean(options.force) })) {
    await adoptNextReadyDailyIdea(env, authorization).catch((error) => {
      console.warn("daily idea produce adopt failed", error);
    });
  }

  const pendingDrafts = await listAutonomousDraftRequests(env);
  const activeRecords=(await listContentProfileRecords(env))
    .filter((record) => Boolean(f(record, "Active")) && Boolean(f(record, "Autonomous_Produce_Enabled")));
  const profiles=activeRecords.map(mapOperationsProfile);
  if (!profiles.length) {
    const result = { skipped: "no_enabled_profiles", chicago_date: chicago.date, slot, status: "skipped", skip_reason: "no_enabled_profiles" };
    if (options.scheduled) await studioSaveAutonomousLastRun(env, result);
    return result;
  }

  // Hourly: up to 10 ideas per city below 1,000 approved unpublished outputs.
  // At cap, drain asset-ready drafts; :05/:30 resume one draft. Cities qualify independently.
  if (harvestThisHour && studioWriteSource(env)==="supabase" && studioSupabaseConfigured(env)
      && studioPhase6WriteSource(env)==="supabase" && !priorProduceInFlight) {
    try {
      const org=authorization.organization?.record_id;
      const rest=(path,options)=>supabaseRest(env,path,options);
      const calendar=await calendarStore(rest,org);
      const scoped=activeRecords.filter(record=>{
        const orgs=linkedRecordIds(f(record,"Organization"));
        return (!orgs.length||orgs.includes(org))&&membershipAllowsBrand(authorization,linkedRecordIds(f(record,"Brand")));
      }).map(mapOperationsProfile);
      const state=await runKeyDates({profiles:scoped,org,calendar,rest,
        create:async (profile,pick)=>{
          const allowed=await resolveWorkingContentProfile(env,authorization,profile.id);
          if(allowed?.id!==profile.id) throw Error("Key Date profile unavailable");
          const pressure=await readProductionPressure(env,profile.id,rest);
          if(pressure.defer||autonomousOpenIdeasAtCap(await countAutonomousOpenIdeas(env)))
            throw Error("Key Date waiting for governed capacity");
          const saved=await createAutonomousIdea(env,allowed,pick,ctx);
          if(saved?.id!==pick.keyDate.id)throw Error("Key Date receipt missing");
        },
        submit:async (receipt,outputs,policy)=>{
          requirePermission(authorization,"outputs_review");
          const payload={action:"start_group",request_id:"keydate_"+receipt.id+"_"+policy.revision,
            record_ids:outputs.map(o=>o.airtable_record_id),
            items:outputs.map(o=>({id:o.airtable_record_id,expected_review_updated_at:o.updated_at})),
            notes:"Key Dates delegated publication "+receipt.date+" / "+receipt.name};
          const {request}=studioInternalJsonRequest("/api/factory/approval-batches",payload);
          await factoryBatchSubmitRoute(request,env,authorization,ctx);
        }});
      if(state!=="idle")console.info("Key Dates",state);
      if(state==="prepared")return {status:"key_date_prepared",slot};
    } catch(error) {
      console.warn("Key Dates deferred",String(error?.message||error).slice(0,120));
    }
  }
  if (harvestThisHour) {
    // Work already committed to Production is more valuable than speculative
    // refill. The bounded existing governor and per-profile gates still apply.
    if(pendingDrafts.length){
      const priority=await resumeAutonomousDrafts(env,authorization,ctx,pendingDrafts,chicago,slot,{
        scheduled:true,force:false,deferProduce:priorProduceInFlight,priorProduceRequestId,
        hourAssetDrain:true,drainLimit:AUTONOMOUS_HOUR_ASSET_DRAIN
      });
      if(priority?.status!=="no_enabled_profile")return priority;
    }
    const openIdeasCount = await countAutonomousOpenIdeas(env);
    const skipCreate = autonomousOpenIdeasAtCap(openIdeasCount);
    let hourPass = null;
    if (!skipCreate) {
      hourPass = await fillAutonomousScheduledHour(env, authorization, {
        ctx,
        chicago,
        slot,
        last,
        profiles,
        preferredSubject: autonomousPreferredSubject(options.preferred_subject || last.preferred_subject),
      });
      if (hourPass?.last) last = hourPass.last;
    } else {
      last = await studioSaveAutonomousLastRun(env, {
        skipped: "open_ideas_cap",
        chicago_date: chicago.date,
        chicago_hour: chicago.hour,
        slot,
        status: "skipped",
        skip_reason: "open_ideas_cap",
        open_ideas_count: openIdeasCount,
        open_ideas_cap: AUTONOMOUS_OPEN_IDEAS_CAP,
        hour_asset_drain: AUTONOMOUS_HOUR_ASSET_DRAIN,
        scheduled_target: AUTONOMOUS_SCHEDULED_TARGET,
        ideas_per_hour: AUTONOMOUS_IDEAS_PER_HOUR,
      });
      hourPass = { terminal: true, created_count: 0, last, result: last };
    }
    const draftsNow = hourPass?.created_count
      ? await listAutonomousDraftRequests(env)
      : (skipCreate ? await listAutonomousDraftRequests(env) : pendingDrafts);
    if (draftsNow.length) {
      const resumed = await resumeAutonomousDrafts(env, authorization, ctx, draftsNow, chicago, slot, {
        scheduled: true,
        force: false,
        deferProduce: priorProduceInFlight,
        priorProduceRequestId,
        hourAssetDrain: true,
        drainLimit: AUTONOMOUS_HOUR_ASSET_DRAIN,
      });
      if (resumed?.status !== "no_enabled_profile") return resumed;
    }
    return hourPass?.result || {
      skipped: "resume_only_idle",
      chicago_date: chicago.date,
      slot,
      last,
    };
  }

  if (pendingDrafts.length) {
    const resumed = await resumeAutonomousDrafts(env, authorization, ctx, pendingDrafts, chicago, slot, {
      scheduled: Boolean(options.scheduled),
      force: Boolean(options.force),
      deferProduce: priorProduceInFlight,
      priorProduceRequestId,
      // Photo-ready SLA: four bounded handoffs per five-minute resume tick.
      // The existing runAll guard still enqueues only one active Remotion job;
      // later handoffs are staged/deferred, never an uncontrolled publish burst.
      drainLimit: options.resume_only ? 4 : undefined,
    });
    if (resumed?.status !== "no_enabled_profile") return resumed;
  }

  if (options.resume_only || (options.scheduled && !options.force && !options.dry_run)) {
    return {
      skipped: options.resume_only ? "resume_only_idle" : "not_top_of_hour",
      chicago_date: chicago.date,
      slot,
      last,
    };
  }

  // Manual / dry-run: one idea. Scheduled hours already returned above.
  // The global cap is a background-automation backlog brake only. A deliberate
  // operator run (`force`) bypasses it and also avoids the Airtable count request.
  if (!options.force) {
    const openIdeasCount = await countAutonomousOpenIdeas(env);
    if (autonomousOpenIdeasAtCap(openIdeasCount)) {
      const result = {
        skipped: "open_ideas_cap",
        chicago_date: chicago.date,
        chicago_hour: chicago.hour,
        slot,
        status: "skipped",
        skip_reason: "open_ideas_cap",
        open_ideas_count: openIdeasCount,
        open_ideas_cap: AUTONOMOUS_OPEN_IDEAS_CAP,
        scheduled_target: AUTONOMOUS_SCHEDULED_TARGET,
      };
      if (options.scheduled) await studioSaveAutonomousLastRun(env, result);
      return result;
    }
  }
  let refillScores = null;
  let refillMeta = null;
  if (options.scheduled && !options.force) {
    refillMeta = await studioLoadAutonomousRefillScores(env, profiles);
    const loadedScores = refillMeta?.scores || {};
    const scoreCount = Object.keys(loadedScores).length;
    if (!scoreCount || refillMeta?.source === "error" || refillMeta?.source === "empty") {
      // Fail open — do not freeze harvest when overview counts are unavailable.
      console.warn("autonomous refill scores unavailable; harvesting without target gate", refillMeta?.source || "missing");
      refillScores = null;
    } else {
      refillScores = loadedScores;
      const needing = autonomousProfilesNeedingRefill(profiles, refillScores);
      if (!needing.length) {
        const bands = Object.values(refillScores).map((row) => row?.band);
        const skipReason = bands.length && bands.every((band) => band === "skip")
          ? "scheduled_over_1009"
          : "scheduled_target_met";
        const result = {
          skipped: skipReason,
          chicago_date: chicago.date,
          chicago_hour: chicago.hour,
          slot,
          status: "skipped",
          skip_reason: skipReason,
          scheduled_target: AUTONOMOUS_SCHEDULED_TARGET,
          scheduled_skip_above: AUTONOMOUS_SCHEDULED_SKIP_ABOVE,
          refill: Object.values(refillScores || {}),
          refill_source: refillMeta.source,
        };
        await studioSaveAutonomousLastRun(env, result);
        return result;
      }
    }
  } else if (options.scheduled || options.force) {
    refillMeta = await studioLoadAutonomousRefillScores(env, profiles).catch(() => null);
    refillScores = Object.keys(refillMeta?.scores || {}).length ? refillMeta.scores : null;
  }

  if (autonomousSlotAlreadyClaimed(last, slot)) {
    return { skipped: "already_ran_slot", chicago_date: chicago.date, slot, last };
  }

  const preferredSubject = autonomousPreferredSubject(options.preferred_subject || last.preferred_subject);
  const refillPick = pickAutonomousRefillProfile(profiles, refillScores);
  const selected = pickAutonomousEnabledProfile(
    profiles,
    options.content_profile_id || refillPick?.id,
  );
  if (!selected) {
    const result = { skipped: "no_enabled_profiles", chicago_date: chicago.date, slot, status: "skipped", skip_reason: "no_enabled_profiles" };
    if (options.scheduled) await studioSaveAutonomousLastRun(env, result);
    return result;
  }

  const harvestProfiles = options.scheduled && !options.force && refillScores
    ? autonomousProfilesNeedingRefill(profiles, refillScores)
    : profiles;
  if (options.scheduled && !options.force && refillScores && !harvestProfiles.length) {
    const result = {
      skipped: "scheduled_target_met",
      chicago_date: chicago.date,
      slot,
      status: "skipped",
      skip_reason: "scheduled_target_met",
      scheduled_target: AUTONOMOUS_SCHEDULED_TARGET,
    };
    await studioSaveAutonomousLastRun(env, result);
    return result;
  }

  if (!options.dry_run) {
    await studioSaveAutonomousLastRun(env, {
      status: "picking",
      skip_reason: null,
      chicago_date: chicago.date,
      slot,
      preferred_subject: preferredSubject || null,
      scheduled_target: AUTONOMOUS_SCHEDULED_TARGET,
      refill_profile_id: selected.id,
      refill: refillScores ? Object.values(refillScores) : null,
    });
  }

  const profileTheme = studioThemeForProfile(await airtableFetch(env, STUDIO_IDEA_PROFILE_TABLE_ID, selected.id).catch(() => selected));
  const observations = await studioInsightsLoadObservations(env, { profile: profileTheme, limit: 80 }).catch(() => []);
  const similar = summarizeObservations(observations);
  const [news, youtube, occupiedIdeas] = await Promise.all([
    profileTheme === "chicago" ? harvestAutonomousNewsHeadlines() : Promise.resolve([]),
    harvestAutonomousYoutube(env, { theme: profileTheme }),
    harvestAutonomousOccupiedTopics(env, selected.id),
  ]);
  const recentTitles = occupiedIdeas.map((row) => row.title);
  let profile = null;
  let catalog = [];
  let unusedAssets = [];
  let overview = { unused_count: 0, cluster_count: 0, clusters: [] };
  let cluster = null;
  for (const candidate of autonomousProfileHarvestOrder(harvestProfiles, selected.id, refillScores)) {
    const nextCatalog = await harvestAutonomousLibraryCatalog(env, preferredSubject, candidate.id);
    const nextUnused = nextCatalog;
    const nextOverview = summarizeUnusedLibraryOverview(nextCatalog);
    const nextCluster = pickRelatedUnusedStillCluster(nextCatalog, { occupied: occupiedIdeas });
    if (!catalog.length || nextUnused.length > unusedAssets.length) {
      catalog = nextCatalog;
      unusedAssets = nextUnused;
      overview = nextOverview;
    }
    if (!nextCluster) continue;
    profile = await airtableFetch(env, STUDIO_IDEA_PROFILE_TABLE_ID, candidate.id);
    catalog = nextCatalog;
    unusedAssets = nextUnused;
    overview = nextOverview;
    cluster = nextCluster;
    break;
  }
  if (!profile) {
    profile = await airtableFetch(env, STUDIO_IDEA_PROFILE_TABLE_ID, selected.id);
  }
  const trends = { similar, news, youtube };
  if (!unusedAssets.length) {
    const result = {
      skipped: preferredSubject ? "no_matching_subject_stills" : "no_library_stills",
      chicago_date: chicago.date,
      slot,
      status: "skipped",
      skip_reason: preferredSubject ? "no_matching_subject_stills" : "no_library_stills",
      harvest: {
        similar: similar.length,
        news: news.length,
        youtube: youtube.length,
        assets: catalog.length,
        unused: unusedAssets.length,
        profile_id: profile?.id || selected.id,
      },
    };
    await studioSaveAutonomousLastRun(env, result);
    return result;
  }
  if (!cluster) {
    const result = {
      skipped: "no_distinct_subject",
      chicago_date: chicago.date,
      slot,
      status: "skipped",
      skip_reason: "no_distinct_subject",
      harvest: {
        similar: similar.length,
        news: news.length,
        youtube: youtube.length,
        assets: unusedAssets.length,
        unused_clusters: overview.cluster_count,
      },
    };
    await studioSaveAutonomousLastRun(env, result);
    return result;
  }

  const prompt = buildAutonomousPickerPrompt({
    profile: {
      name: f(profile, "Profile_Name"),
      brand_voice: f(profile, "Brand_Voice"),
      avoid_topics: f(profile, "Avoid_Topics"),
    },
    trends,
    assets: cluster.assets.map((row) => ({
      media_asset_id: row.id,
      name: row.name,
      location: row.location,
      topic: row.topic,
      subtopic: row.subtopic,
    })),
    recentTitles,
    occupiedIdeas,
    preferredSubject,
    overview,
    clusterLabel: cluster.label,
  });

  if (options.dry_run) {
    return {
      dry_run: true,
      chicago_date: chicago.date,
      slot,
      harvest: {
        similar: similar.length,
        news: news.length,
        youtube: youtube.length,
        assets: unusedAssets.length,
        unused_clusters: overview.cluster_count,
        cluster: cluster.label,
        cluster_count: cluster.assets.length,
      },
      overview,
      prompt,
    };
  }

  const pick = await studioAutonomousOpenAiPick(env, prompt);
  if (pick.skip) {
    const result = {
      skipped: pick.reason,
      chicago_date: chicago.date,
      slot,
      status: "skipped",
      skip_reason: pick.reason,
    };
    await studioSaveAutonomousLastRun(env, result);
    return result;
  }

  pick.media_asset_ids = completeRelatedStillPick(pick.media_asset_ids, cluster.assets);
  pick.cluster_label = cluster.label;
  pick.content_type = autonomousCanonicalContentType(pick.content_type);
  if (pick.media_asset_ids.length < AUTONOMOUS_RELATED_STILL_MIN) {
    const result = {
      skipped: "picker_assets_not_in_harvest",
      chicago_date: chicago.date,
      slot,
      status: "skipped",
      skip_reason: "picker_assets_not_in_harvest",
    };
    await studioSaveAutonomousLastRun(env, result);
    return result;
  }

  const conflict = autonomousIdeaConflictsOccupied(pick, occupiedIdeas);
  if (conflict.conflict) {
    const result = {
      skipped: conflict.reason,
      chicago_date: chicago.date,
      slot,
      status: "skipped",
      skip_reason: `${conflict.reason}:${conflict.match}`.slice(0, 180),
    };
    await studioSaveAutonomousLastRun(env, result);
    return result;
  }

  const idea = await createAutonomousIdea(env, profile, pick, ctx);
  const defaults = productionRequestDefaultsFromIdea(idea);
  const profileSettings = mapOperationsProfile(profile);
  const narration = resolveAutonomousNarrationVoice(profileSettings, {
    voice_id: PHASE6_DEFAULT_VOICE_ID,
    voice_name: "Kate",
  });
  const musicAssetId = pickAutonomousMusicAssetId(
    profileSettings.autonomous_music_asset_ids,
    AUTONOMOUS_DEFAULT_MUSIC_ASSET_ID,
  );
  const input = await cleanProductionRequestPayload({
    ...defaults,
    content_type: pick.content_type,
    platforms: [...AUTONOMOUS_STANDARD_PLATFORMS],
    voiceover_mode: "Yes",
    background_music_mode: "Yes",
    thumbnail_mode: "Yes",
    video_duration_seconds: null,
    voiceover_duration_seconds: null,
    voiceover_tail_seconds: 0,
    music_start_seconds: 0,
    selected_music_asset_id: musicAssetId,
    voice_id: narration.voice_id || PHASE6_DEFAULT_VOICE_ID,
    voice_name: narration.voice_name || "Kate",
    carousel_image_mode: "Manual Upload",
    caption_mode: pick.post_caption ? "AI improve" : "AI decides",
    requested_caption: pick.post_caption || "",
    production_notes: `origin=autonomous cited_trend=${pick.cited_trend || ""}`.slice(0, 3000),
    primary_location: pick.primary_location || defaults.primary_location,
  }, env);
  const requestRecord = await createDraftForIdea(env, idea, authorization, input);
  const finished = await finishAutonomousProductionRequest(env, authorization, ctx, idea, requestRecord, pick);
  if (finished.waiting) {
    return studioSaveAutonomousLastRun(env, {
      status: "waiting_variants",
      skip_reason: "variants_still_preparing",
      chicago_date: chicago.date,
      slot,
      idea_id: idea.id,
      production_request_id: finished.production_request_id,
    });
  }
  return studioSaveAutonomousLastRun(env, {
    status: "producing",
    skip_reason: null,
    chicago_date: chicago.date,
    slot,
    idea_id: idea.id,
    production_request_id: finished.production_request_id,
  });
}
/*__STUDIO_WORKER_END:executeStudioAutonomousProduce__*/

export async function runStudioAutonomousProduce(request, env, authorization, ctx, options = {}) {
  let dryRun = Boolean(options.dry_run);
  let preferredSubject = options.preferred_subject;
  let contentProfileId = options.content_profile_id;
  if (request) {
    let payload = {};
    try {
      payload = await request.json();
    } catch {
      payload = {};
    }
    dryRun = Boolean(payload?.dry_run);
    if (payload?.preferred_subject) preferredSubject = payload.preferred_subject;
    try {
      contentProfileId = requestedProfileId(new URL(request.url), payload) || contentProfileId;
    } catch {
      if (payload?.content_profile_id) contentProfileId = payload.content_profile_id;
    }
  }
  const result = await executeStudioAutonomousProduce(env, ctx, {
    ...options,
    dry_run: dryRun,
    preferred_subject: preferredSubject,
    content_profile_id: contentProfileId,
    authorization: authorization?.user?.record_id ? authorization : null,
  });
  if (!request) return result;
  return respond(request, env, { ok: true, ...result }, result.skipped || result.dry_run ? 200 : 202);
}
/*__STUDIO_WORKER_END:runStudioAutonomousProduce__*/

export async function studioDailyCadenceRecentBatchForProfile(env, profileId) {
  const sinceMs = Date.now() - 3 * 60 * 60 * 1000;
  const rows = await listRecords(env, STUDIO_IDEA_BATCH_TABLE_ID, {
    limit: 25,
    sortField: "Requested_At",
    sortDirection: "desc",
    filterFormula: "AND({Requested_By}='studio-daily-cadence',OR({Status}='Complete',{Status}='Running',{Status}='Pending',{Status}='Failed'))",
  });
  for (const row of rows) {
    if (!linkedRecordIds(f(row, "Content_Profile")).includes(profileId)) continue;
    const stamp = Date.parse(String(f(row, "Requested_At") || row.createdTime || ""));
    if (Number.isFinite(stamp) && stamp >= sinceMs) return row;
  }
  return null;
}
/*__STUDIO_WORKER_END:studioDailyCadenceRecentBatchForProfile__*/

export async function executeStudioDailyIdeas(env, ctx, options = {}) {
  const chicago = chicagoNowParts();
  const lastDaily = await studioSettingsByName(env, STUDIO_I1_LAST_DAILY_SETTING);
  const lastDate = String(f(lastDaily, "Setting_Value") || "").trim();
  if (!options.force && options.scheduled) {
    const inWindow = chicago.hour === 1;
    if (!inWindow) return { skipped: "outside_chicago_1am_window", chicago_date: chicago.date, chicago_hour: chicago.hour };
    if (lastDate === chicago.date) return { skipped: "already_ran_today", chicago_date: chicago.date };
  }
  const profiles = (await listContentProfileRecords(env))
    .filter((record) => Boolean(f(record, "Active")) && Boolean(f(record, "Idea_Generation_Enabled")))
    .map(mapOperationsProfile);
  if (!profiles.length) {
    if (options.scheduled) await studioUpsertSetting(env, STUDIO_I1_LAST_DAILY_SETTING, chicago.date, "No enabled idea-generation profiles");
    return { skipped: "no_enabled_profiles", chicago_date: chicago.date, profiles: [] };
  }

  let refillScores = null;
  let unavailable = [];
  if (options.scheduled) {
    ({scores:refillScores, unavailable} = await loadVerifiedAutonomousCityScores(
      (rows, opts) => studioLoadAutonomousRefillScores(env, rows, opts), profiles, AUTONOMOUS_SCHEDULED_TARGET));
  }

  let authorization = options.authorization;
  if (!authorization?.user?.record_id) {
    authorization = await resolveStudioCronAuthorization(env).catch(() => authorization || null);
  }

  const started = [];
  const skipped = [];
  const errors = [];
  for (const profile of profiles) {
    if (unavailable.includes(profile.id)) {
      errors.push({profile_id:profile.id,error:"Authoritative ready inventory unavailable"});
      continue;
    }
    const requested = Math.max(1, Math.min(10, Number(profile.daily_idea_limit) || 5));
    const count = options.scheduled
      ? autonomousDailyIdeaBudget(refillScores?.[profile.id], requested, AUTONOMOUS_SCHEDULED_TARGET)
      : requested;
    if (options.scheduled && count === 0) {
      skipped.push({
        profile_id: profile.id,
        name: profile.name,
        reason: "global_idea_target_met",
        profile_ready_load: refillScores?.[profile.id]?.pipeline_load,
        per_profile_target: AUTONOMOUS_SCHEDULED_TARGET,
      });
      continue;
    }
    let batch = null;
    try {
      if (!options.force) {
        const recent = await studioDailyCadenceRecentBatchForProfile(env, profile.id);
        if (recent) {
          skipped.push({
            profile_id: profile.id,
            name: profile.name,
            batch_record_id: recent.id,
            reason: "recent_daily_batch",
          });
          continue;
        }
      }
      // The verified per-city deficit reserves this batch independently of other cities.
      const full = await airtableFetch(env, STUDIO_IDEA_PROFILE_TABLE_ID, profile.id);
      const sourcingMode = options.scheduled ? "existing" : "balanced";
      batch = await studioIdeaCreateBatch(env, full, count, "Balanced", { email: "studio-daily-cadence" }, sourcingMode);
      await studioIdeaSetProfileOverrides(env, profile.id, batch.id, count, "Balanced");
      // Use the same Python completion path as Studio Generate Ideas (marks
      // Complete, stamps Generated_Count, starts photo listening). The older
      // studioIdeaExecuteBatch Python branch returned without finishing the batch.
      const outcome = await studioIdeaRunPythonBatch(env, authorization, full, batch, count, "Balanced", sourcingMode,
        { pipelineRefresh: options.scheduled === true });
      started.push({ profile_id: profile.id, name: profile.name, batch_record_id: batch.id, requested_count: count,
        created_count: outcome.created, shortfall_reason: outcome.shortfallReason || null });
    } catch (error) {
      const message = String(error?.message || error || "Daily I1 failed").slice(0, 500);
      errors.push({ profile_id: profile.id, name: profile.name, batch_record_id: batch?.id || null, error: message });
      console.warn("daily idea cadence profile failed", profile.id, message);
      if (batch?.id) {
        try {
          await studioIdeaUpdateBatch(env, batch.id, {
            Status: "Failed",
            Completed_At: new Date().toISOString(),
            Error: message.slice(0, 10000),
          });
        } catch {}
      }
    } finally {
      try { await studioIdeaClearProfileOverrides(env, profile.id); } catch {}
    }
  }

  const pending = profiles.length - started.length - skipped.length;
  // Stamp the day only when every enabled profile either finished or already
  // had a recent daily batch. Partial failure leaves the stamp unset so later
  // hour-1 ticks can retry the remaining profiles without re-running successes.
  if (options.scheduled && pending <= 0 && errors.length === 0) {
    await studioUpsertSetting(
      env,
      STUDIO_I1_LAST_DAILY_SETTING,
      chicago.date,
      `Daily I1 started for ${started.length} profile(s); skipped ${skipped.length}`
    );
  } else if (!options.scheduled && started.length) {
    await studioUpsertSetting(env, STUDIO_I1_LAST_DAILY_SETTING, chicago.date, `Daily I1 started for ${started.length} profile(s)`);
  }

  if (!started.length && !skipped.length && errors.length) {
    return { started: false, chicago_date: chicago.date, runs: [], skipped, errors };
  }
  return {
    started: started.length > 0,
    chicago_date: chicago.date,
    runs: started,
    skipped,
    errors,
  };
}
/*__STUDIO_WORKER_END:executeStudioDailyIdeas__*/

export async function runStudioDailyIdeas(request, env, authorization, ctx, options = {}) {
  const result = await executeStudioDailyIdeas(env, ctx, options);
  if (!request) return result;
  return respond(request, env, { ok: true, ...result }, result.started ? 202 : 200);
}
/*__STUDIO_WORKER_END:runStudioDailyIdeas__*/

