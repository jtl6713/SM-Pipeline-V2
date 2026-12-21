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
  resolveAuthorizedContentProfiles,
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
  respondHtml,
  listPipelineSettingsForAdmin,
  pipelineSettingValue,
} from "./worker-functions-04.mjs";

export function repairJson(value, fallback = null) {
  if (!value) return fallback;
  if (typeof value === "object") return value;
  try { return JSON.parse(String(value)); } catch { return fallback; }
}
/*__STUDIO_WORKER_END:repairJson__*/

export function repairIsoMs(value) {
  const ms = Date.parse(String(value || ""));
  return Number.isFinite(ms) ? ms : NaN;
}
/*__STUDIO_WORKER_END:repairIsoMs__*/

export function repairString(value, name, max = 160) {
  const text = String(value || "").trim();
  if (!text || text.length > max) throw new HttpError(400, `${name} is required and must be <= ${max} characters`);
  return text;
}
/*__STUDIO_WORKER_END:repairString__*/

export function repairRecordIds(value, name) {
  const ids = Array.isArray(value) ? value.map((v) => String(v || "").trim()).filter(Boolean) : [];
  if (!ids.length) throw new HttpError(400, `${name} must contain at least one exact Airtable record ID`);
  if (ids.length > 20 || ids.some((id) => !/^rec[A-Za-z0-9]{14}$/.test(id))) {
    throw new HttpError(400, `${name} contains an invalid Airtable record ID`);
  }
  return [...new Set(ids)];
}
/*__STUDIO_WORKER_END:repairRecordIds__*/

export function repairLeaseState(record) {
  const contract = repairJson(record?.fields?.Request_JSON, {}) || {};
  const state = repairJson(record?.fields?.Result_JSON, {}) || {};
  return {
    record_id: record?.id || null,
    contract,
    state,
    status: String(record?.fields?.Status || ""),
    scenario_id: Number(record?.fields?.Scenario_ID || contract.scenario_id || 0),
    test_run_id: String(contract.test_run_id || record?.fields?.Correlation_ID || ""),
    lease_id: String(contract.lease_id || ""),
    expires_at: String(contract.expires_at || ""),
    operations_used: Number(state.operations_used || 0),
    runs_used: Number(state.runs_used || 0),
  };
}
/*__STUDIO_WORKER_END:repairLeaseState__*/

export async function repairLeaseRecords(env, scenarioId = null) {
  const formulas = ['{Status}="Processing"', `FIND("${REPAIR_LEASE_NOTE_PREFIX}", {Notes}&"")>0`];
  if (Number.isInteger(Number(scenarioId)) && Number(scenarioId) > 0) formulas.push(`{Scenario_ID}=${Number(scenarioId)}`);
  return listRecords(env, REPAIR_LEASE_TABLE_ID, {
    limit: 50,
    sortField: "Requested_At",
    sortDirection: "desc",
    filterFormula: `AND(${formulas.join(",")})`,
  });
}
/*__STUDIO_WORKER_END:repairLeaseRecords__*/

export async function repairClearR4LeaseToken(env, lease) {
  if (Number(lease?.scenario_id) !== 5556716) return { cleared: 0 };
  const token = String(lease?.lease_id || lease?.contract?.lease_id || "");
  if (!token) return { cleared: 0 };
  const allowed = Array.isArray(lease?.contract?.allowed_platform_output_record_ids) ? lease.contract.allowed_platform_output_record_ids : [];
  let cleared = 0;
  for (const recordId of allowed) {
    const record = await airtableFetch(env, "Platform Outputs", recordId);
    if (String(record?.fields?.Studio_Render_Request_ID || "") !== token) continue;
    await airtableFetch(env, "Platform Outputs", recordId, {
      method: "PATCH",
      body: JSON.stringify({ fields: { Studio_Render_Request_ID: "" }, typecast: true }),
    });
    cleared += 1;
  }
  return { cleared };
}
/*__STUDIO_WORKER_END:repairClearR4LeaseToken__*/

export async function repairCloseLease(env, lease, status, resultPatch = {}) {
  if (!lease?.record_id) return;
  await repairClearR4LeaseToken(env, lease);
  const state = { ...(lease.state || {}), ...resultPatch, state: status, closed_at: new Date().toISOString() };
  await airtableFetch(env, REPAIR_LEASE_TABLE_ID, lease.record_id, {
    method: "PATCH",
    body: JSON.stringify({ fields: {
      Status: status === "failed" ? "Failed" : "Succeeded",
      Result_JSON: JSON.stringify(state),
      Completed_At: new Date().toISOString(),
      Error_Message: status === "failed" ? String(resultPatch.error || "Repair lease failed") : "",
    } }),
  });
}
/*__STUDIO_WORKER_END:repairCloseLease__*/

export async function repairVerifyOutputRecord(env, recordId, allowPublicPublish = false, expectedTestRunId = null) {
  const record = await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, recordId);
  if (!record?.id) throw new HttpError(404, `Platform Output ${recordId} not found`);
  const fields = record.fields || {};
  const durableTestRunId = String(fields.Test_Run_ID || "").trim();
  if (expectedTestRunId !== null) {
    const expected = String(expectedTestRunId || "").trim();
    if (!expected) throw new HttpError(409, `Test execution requires a non-empty test_run_id for Platform Output ${recordId}`);
    if (!durableTestRunId) throw new HttpError(409, `Platform Output ${recordId} is not tagged with a durable Test_Run_ID`);
    if (durableTestRunId !== expected) {
      throw new HttpError(409, `Platform Output ${recordId} Test_Run_ID does not match this test_run_id`);
    }
  }
  if (!allowPublicPublish && fields.Do_Not_Publish !== true) {
    throw new HttpError(409, `Test mode requires Do_Not_Publish on Platform Output ${recordId}`);
  }
  return {
    id: record.id,
    output_id: fields.Output_ID ?? null,
    platform: fields.Platform?.name || fields.Platform || null,
    do_not_publish: fields.Do_Not_Publish === true,
    test_run_id: durableTestRunId || null,
    output_status: fields.Output_Status?.name || fields.Output_Status || null,
  };
}
/*__STUDIO_WORKER_END:repairVerifyOutputRecord__*/

export async function repairSweepExpiredLeases(env, scenarioId = null) {
  const records = await repairLeaseRecords(env, scenarioId);
  const results = [];
  const now = Date.now();
  for (const record of records) {
    const lease = repairLeaseState(record);
    const expiry = repairIsoMs(lease.expires_at);
    const exhausted = lease.operations_used >= Number(lease.contract.max_operations || 0) || lease.runs_used >= Number(lease.contract.max_runs || 0);
    if (!(Number.isFinite(expiry) && expiry <= now) && !exhausted) continue;
    let stopped = null;
    let error = null;
    try { stopped = await phase6StopScenarioVerified(env, lease.scenario_id, 2); }
    catch (e) { error = e instanceof Error ? e.message : String(e); }
    await repairCloseLease(env, lease, error || stopped?.inactive !== true ? "failed" : "expired", {
      reason: exhausted ? "budget-exhausted" : "lease-expired",
      scenario_stopped: stopped?.inactive === true,
      stop_result: stopped || null,
      error,
    });
    results.push({ lease_id: lease.lease_id, scenario_id: lease.scenario_id, exhausted, stopped: stopped?.inactive === true, error });
  }
  return results;
}

/*__STUDIO_WORKER_END:repairSweepExpiredLeases__*/

export async function repairVerifyContentItemRecord(env, recordId, expectedTestRunId) {
  if (!/^rec[A-Za-z0-9]{14}$/.test(String(recordId || ""))) throw new HttpError(400, "Invalid Content Item record ID");
  const record = await airtableFetch(env, "Content Items", recordId);
  const fields = record?.fields || {};
  const durableTestRunId = String(fields.Test_Run_ID || "").trim();
  if (!durableTestRunId || durableTestRunId !== String(expectedTestRunId || "").trim()) {
    throw new HttpError(403, `Content Item ${recordId} Test_Run_ID does not exactly match the repair lease`);
  }
  return record;
}
/*__STUDIO_WORKER_END:repairVerifyContentItemRecord__*/

export async function repairAcquireLease(env, input, authorization) {
  const testRunId = repairString(input.test_run_id, "test_run_id");
  const leaseId = repairString(input.lease_id, "lease_id");
  const scenarioId = Number(input.scenario_id);
  const maxRuns = Number(input.max_runs);
  const maxOperations = Number(input.max_operations);
  const expiresAt = repairString(input.expires_at, "expires_at");
  const allowedOutputs = Array.isArray(input.allowed_platform_output_record_ids) && input.allowed_platform_output_record_ids.length
    ? repairRecordIds(input.allowed_platform_output_record_ids, "allowed_platform_output_record_ids")
    : [];
  const allowedContentItems = Array.isArray(input.allowed_content_item_record_ids) && input.allowed_content_item_record_ids.length
    ? repairRecordIds(input.allowed_content_item_record_ids, "allowed_content_item_record_ids")
    : [];
  const denyFixtures = Array.isArray(input.deny_fixture_record_ids) ? input.deny_fixture_record_ids.map(String) : [];
  const allowPublicPublish = input.allow_public_publish === true;

  if (!Number.isInteger(scenarioId) || !REPAIR_CONTROL_SCENARIOS.has(scenarioId)) throw new HttpError(403, `Scenario ${scenarioId} is not repair-control allowlisted`);
  if (!Number.isInteger(maxRuns) || maxRuns < 1 || maxRuns > 5) throw new HttpError(400, "max_runs must be an integer from 1 to 5");
  if (!Number.isInteger(maxOperations) || maxOperations < 1 || maxOperations > 50) throw new HttpError(400, "max_operations must be an integer from 1 to 50");
  const expiryMs = repairIsoMs(expiresAt);
  const delta = expiryMs - Date.now();
  if (!Number.isFinite(expiryMs) || delta < REPAIR_LEASE_MIN_MS || delta > REPAIR_LEASE_MAX_MS) {
    throw new HttpError(400, "expires_at must be between 1 and 30 minutes in the future");
  }
  if (!allowedOutputs.length && !allowedContentItems.length) throw new HttpError(400, "A repair lease requires at least one exact resource allowlist");
  if (denyFixtures.some((id) => allowedOutputs.includes(id) || allowedContentItems.includes(id))) throw new HttpError(400, "deny fixture cannot also be allowlisted");
  if (allowPublicPublish) {
    if (allowedContentItems.length || allowedOutputs.length !== 1 || !repairString(input.explicit_publish_platform, "explicit_publish_platform", 40)) {
      throw new HttpError(400, "Public publish test mode requires exactly one output and explicit_publish_platform");
    }
  }

  const existingLeases = (await repairLeaseRecords(env, scenarioId)).map(repairLeaseState).filter((l) => l.lease_id !== leaseId);
  const nowMs = Date.now();
  const staleLeases = existingLeases.filter((l) => {
    const expiry = repairIsoMs(l.expires_at);
    const exhausted = l.operations_used >= Number(l.contract.max_operations || 0) || l.runs_used >= Number(l.contract.max_runs || 0);
    return (Number.isFinite(expiry) && expiry <= nowMs) || exhausted;
  });
  const activeOverlaps = existingLeases.filter((l) => !staleLeases.includes(l));
  if (activeOverlaps.length) throw new HttpError(409, `Scenario ${scenarioId} already has an active repair lease`);
  if (staleLeases.length) {
    const staleWithRuns = staleLeases.filter((l) => l.runs_used > 0);
    let stopped = null;
    if (staleWithRuns.length) {
      try { stopped = await phase6StopScenarioVerified(env, scenarioId, 2); }
      catch (e) { throw new HttpError(502, `Could not verify scenario ${scenarioId} inactive before replacing stale repair lease: ${e instanceof Error ? e.message : String(e)}`); }
      if (stopped?.inactive !== true) throw new HttpError(502, `Could not verify scenario ${scenarioId} inactive before replacing stale repair lease`);
    }
    for (const stale of staleLeases) {
      await repairCloseLease(env, stale, "expired", {
        reason: stale.runs_used > 0 ? "lease-expired-before-reacquire-scenario-stopped" : "lease-expired-before-reacquire-no-runs",
        scenario_stopped: stale.runs_used > 0 ? stopped?.inactive === true : null,
        replacement_lease_id: leaseId,
        replacement_test_run_id: testRunId,
      });
    }
  }

  const outputs = [];
  for (const id of allowedOutputs) outputs.push(await repairVerifyOutputRecord(env, id, allowPublicPublish, testRunId));
  const contentItems = [];
  for (const id of allowedContentItems) contentItems.push(await repairVerifyContentItemRecord(env, id, testRunId));

  const contract = {
    kind: REPAIR_LEASE_NOTE_PREFIX,
    lease_id: leaseId,
    test_run_id: testRunId,
    scenario_id: scenarioId,
    expires_at: new Date(expiryMs).toISOString(),
    max_runs: maxRuns,
    max_operations: maxOperations,
    allowed_platform_output_record_ids: allowedOutputs,
    allowed_content_item_record_ids: allowedContentItems,
    deny_fixture_record_ids: denyFixtures,
    allow_public_publish: allowPublicPublish,
    explicit_publish_platform: allowPublicPublish ? String(input.explicit_publish_platform) : null,
  };
  const now = new Date().toISOString();
  const created = await airtableFetch(env, REPAIR_LEASE_TABLE_ID, "", {
    method: "POST",
    body: JSON.stringify({ records: [{ fields: {
      Command_ID: `REPAIR-LEASE-${Date.now()}-${scenarioId}`,
      Action: "GET_SCENARIO",
      Scenario_ID: scenarioId,
      Scenario_Name: `Repair activation lease ${scenarioId}`,
      Request_JSON: JSON.stringify(contract),
      Write_Approved: false,
      Activation_Approved: false,
      Status: "Processing",
      Result_JSON: JSON.stringify({ kind: REPAIR_LEASE_NOTE_PREFIX, state: "active", operations_used: 0, runs_used: 0, acquired_at: now }),
      Requested_At: now,
      Started_At: now,
      Requested_By: String(authorization?.email || "studio-admin"),
      Correlation_ID: testRunId,
      Notes: `${REPAIR_LEASE_NOTE_PREFIX} ${leaseId}; exact resource allowlist enforced; standalone RUN disabled; only stage-specific guarded pulses permitted.`,
    } }], typecast: true }),
  });
  const record = created?.records?.[0];
  if (!record?.id) throw new HttpError(502, "Could not persist repair lease");
  return { lease: repairLeaseState(record), outputs, content_items: contentItems };
}
/*__STUDIO_WORKER_END:repairAcquireLease__*/

export async function repairFindLease(env, input) {
  const scenarioId = Number(input.scenario_id);
  const leaseId = repairString(input.lease_id, "lease_id");
  const testRunId = repairString(input.test_run_id, "test_run_id");
  if (!Number.isInteger(scenarioId) || !REPAIR_CONTROL_SCENARIOS.has(scenarioId)) throw new HttpError(403, `Scenario ${scenarioId} is not repair-control allowlisted`);
  const exactMarker = `${REPAIR_LEASE_NOTE_PREFIX} ${leaseId};`;
  const formula = `AND({Status}="Processing",{Scenario_ID}=${scenarioId},{Correlation_ID}=${JSON.stringify(testRunId)},FIND(${JSON.stringify(exactMarker)}, {Notes}&"")>0)`;
  const params = new URLSearchParams();
  params.set("pageSize", "2");
  params.set("maxRecords", "2");
  params.set("filterByFormula", formula);
  params.set("sort[0][field]", "Requested_At");
  params.set("sort[0][direction]", "desc");
  const body = await airtableFetch(env, REPAIR_LEASE_TABLE_ID, `?${params.toString()}`);
  const candidates = (Array.isArray(body?.records) ? body.records : []).map(repairLeaseState);
  const lease = candidates.find((l) => l.lease_id === leaseId && l.test_run_id === testRunId && l.scenario_id === scenarioId);
  if (!lease) throw new HttpError(409, "Active repair lease not found or does not match test_run_id");
  if (repairIsoMs(lease.expires_at) <= Date.now()) throw new HttpError(409, "Repair lease has expired");
  return lease;
}
/*__STUDIO_WORKER_END:repairFindLease__*/

export async function repairReserveBudget(env, lease, { operationCost = 1, runCost = 0, action = "operation" } = {}) {
  const maxOperations = Number(lease.contract.max_operations || 0);
  const maxRuns = Number(lease.contract.max_runs || 0);
  const nextOps = lease.operations_used + operationCost;
  const nextRuns = lease.runs_used + runCost;
  if (nextOps > maxOperations || nextRuns > maxRuns) {
    let stop = null;
    try { stop = await phase6StopScenarioVerified(env, lease.scenario_id, 2); } catch {}
    await repairCloseLease(env, lease, "expired", { reason: "budget-exhausted-before-operation", attempted_action: action, scenario_stopped: stop?.inactive === true });
    throw new HttpError(409, "Repair lease operation/run budget exhausted; scenario shutdown requested");
  }
  lease.operations_used = nextOps;
  lease.runs_used = nextRuns;
  lease.state = { ...(lease.state || {}), state: "active", operations_used: nextOps, runs_used: nextRuns, last_action: action, updated_at: new Date().toISOString() };
  await airtableFetch(env, REPAIR_LEASE_TABLE_ID, lease.record_id, {
    method: "PATCH",
    body: JSON.stringify({ fields: { Result_JSON: JSON.stringify(lease.state) } }),
  });
  return lease;
}

/*__STUDIO_WORKER_END:repairReserveBudget__*/

export function repairScenarioModuleById(flow, moduleId) {
  for (const node of flow || []) {
    if (Number(node?.id) === Number(moduleId)) return node;
    for (const route of node?.routes || []) {
      const found = repairScenarioModuleById(route?.flow || [], moduleId);
      if (found) return found;
    }
  }
  return null;
}
/*__STUDIO_WORKER_END:repairScenarioModuleById__*/

export function repairScenarioModuleIds(flow, out = []) {
  for (const node of flow || []) {
    out.push(Number(node?.id));
    for (const route of node?.routes || []) repairScenarioModuleIds(route?.flow || [], out);
  }
  return out;
}
/*__STUDIO_WORKER_END:repairScenarioModuleIds__*/

export async function repairReadMakeBlueprint(env, scenarioId) {
  const raw = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/blueprint?draft=false`, { method: "GET" });
  const wrapped = raw?.blueprint ?? raw?.response?.blueprint ?? raw;
  const blueprint = typeof wrapped === "string" ? repairJson(wrapped, null) : wrapped;
  if (!blueprint || typeof blueprint !== "object" || Array.isArray(blueprint)) throw new HttpError(502, `Make scenario ${scenarioId} returned an invalid blueprint`);
  return { blueprint, original_payload: typeof wrapped === "string" ? wrapped : JSON.stringify(blueprint) };
}
/*__STUDIO_WORKER_END:repairReadMakeBlueprint__*/

export function repairP1Eligibility(fields) {
  const contentStatus = String(fields?.Content_Status || "");
  const scriptStatus = String(fields?.Script_Status || "");
  const linkedProfile = Array.isArray(fields?.Content_Profile) ? fields.Content_Profile.length > 0 : Boolean(fields?.Content_Profile);
  return (
    ["Idea Approved", "Ready for Script"].includes(contentStatus) &&
    linkedProfile &&
    Boolean(String(fields?.Content_Title || "").trim()) &&
    Boolean(String(fields?.Idea_Summary || "").trim()) &&
    fields?.Do_Not_Produce !== true &&
    !String(fields?.Script || "").trim() &&
    !String(fields?.Caption || "").trim() &&
    ["", "Not Started", "Ready"].includes(scriptStatus)
  );
}
/*__STUDIO_WORKER_END:repairP1Eligibility__*/

export async function repairWaitForP1Package(env, recordId, expectedTestRunId, timeoutMs = 90000) {
  const started = Date.now();
  let last = await airtableFetch(env, "Content Items", recordId);
  while (Date.now() - started < timeoutMs) {
    const fields = last?.fields || {};
    if (String(fields.Test_Run_ID || "") !== expectedTestRunId) throw new HttpError(409, "P1 target durable Test_Run_ID changed during pulse");
    if (String(fields.Script_Status || "") === "Generated" && String(fields.Script || "").trim()) {
      return { matched: true, record: last };
    }
    await new Promise((resolve) => setTimeout(resolve, 2500));
    last = await airtableFetch(env, "Content Items", recordId);
  }
  return { matched: false, record: last };
}
/*__STUDIO_WORKER_END:repairWaitForP1Package__*/

export async function repairPulseP1TestSelector(env, lease, input, action) {
  const P1_SCENARIO_ID = STUDIO_P1_SCENARIO_ID;
  if (lease.scenario_id !== P1_SCENARIO_ID) throw new HttpError(403, `pulse_p1_test_selector is limited to P1 scenario ${P1_SCENARIO_ID}`);
  const recordId = repairString(input.content_item_record_id, "content_item_record_id", 32);
  const allowlist = Array.isArray(lease.contract.allowed_content_item_record_ids) ? lease.contract.allowed_content_item_record_ids : [];
  if (!allowlist.includes(recordId)) throw new HttpError(403, `Content Item ${recordId} is outside this test_run_id allowlist`);
  if ((lease.contract.deny_fixture_record_ids || []).includes(recordId)) throw new HttpError(403, `Content Item ${recordId} is an explicit denial fixture`);

  const target = await repairVerifyContentItemRecord(env, recordId, lease.test_run_id);
  if (!repairP1Eligibility(target?.fields || {})) throw new HttpError(409, `Content Item ${recordId} does not satisfy the P1 package eligibility contract`);

  if (pipelineStageBackend(env, "P1").mode === "python") {
    await repairReserveBudget(env, lease, { operationCost: 30, runCost: 1, action });
    let failure = null;
    let observed = null;
    try {
      try {
        await item4PulseP1Python(env, {
          contentItemId: recordId,
          testRunId: lease.test_run_id,
          maxRuns: 1,
        });
      } catch (error) {
        console.warn("P1 python pulse returned before Airtable wait", error);
      }
      observed = await repairWaitForP1Package(env, recordId, lease.test_run_id, 90000);
      if (!observed?.matched) throw new HttpError(502, `P1 did not generate a package for exact Content Item ${recordId} within 90 seconds`);
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    if (failure) {
      try { await repairCloseLease(env, lease, "failed", { reason: "p1-python-pulse-failed", error: failure }); } catch {}
      throw new HttpError(502, failure);
    }
    try { await repairCloseLease(env, lease, "released", { reason: "p1-python-one-run-complete", exact_content_item_record_id: recordId, operations_used: lease.operations_used, runs_used: lease.runs_used }); } catch {}
    const finalFields = observed?.record?.fields || {};
    return {
      action,
      lease,
      backend: "python",
      target_record_id: recordId,
      exact_selector: true,
      observed_script_status: String(finalFields.Script_Status || ""),
      script_generated: Boolean(String(finalFields.Script || "").trim()),
      durable_test_run_id: String(finalFields.Test_Run_ID || ""),
      scenario_started: false,
      scenario_stopped: true,
      selector_restored: true,
      schedule_preserved: true,
    };
  }

  const beforeState = await phase6ScenarioState(env, P1_SCENARIO_ID);
  if (beforeState.isActive) throw new HttpError(409, "P1 must be OFF before Test Mode selector pulse");
  const originalScheduling = JSON.stringify(beforeState?.scenario?.scheduling || {});
  const scheduling = beforeState?.scenario?.scheduling || {};
  if (String(scheduling.type || "") !== "on-demand") {
    throw new HttpError(409, `P1 canonical on-demand schedule is not present: ${originalScheduling}`);
  }
  if (beforeState?.scenario?.hookId != null) throw new HttpError(409, "P1 unexpectedly has a webhook identity; refusing selector pulse");

  const read = await repairReadMakeBlueprint(env, P1_SCENARIO_ID);
  const originalBlueprint = read.blueprint;
  const originalModuleIds = repairScenarioModuleIds(originalBlueprint?.flow || []).sort((a, b) => a - b);
  const root = repairScenarioModuleById(originalBlueprint?.flow || [], 1);
  const mapper = root?.mapper || {};
  if (!root || root.module !== "airtable:ActionSearchRecords") throw new HttpError(409, "P1 Module 1 is not the expected Airtable Search Records selector");
  if (String(mapper.table || "") !== "Content Items" || String(mapper.view || "") !== "P1 - Ready for Package Generation") {
    throw new HttpError(409, "P1 Module 1 table/view contract drifted");
  }
  if (String(mapper.formula || "") !== "{Test_Run_ID}=BLANK()" || String(mapper.maxRecords || "") !== "10") {
    throw new HttpError(409, `P1 production selector is not at the verified baseline; formula=${String(mapper.formula || "")}, maxRecords=${String(mapper.maxRecords || "")}`);
  }

  const patched = JSON.parse(JSON.stringify(originalBlueprint));
  const patchedRoot = repairScenarioModuleById(patched?.flow || [], 1);
  patchedRoot.mapper.formula = `AND(RECORD_ID()=${JSON.stringify(recordId)},{Test_Run_ID}=${JSON.stringify(lease.test_run_id)})`;
  patchedRoot.mapper.maxRecords = "1";

  await repairReserveBudget(env, lease, { operationCost: 30, runCost: 1, action });

  let patchedLive = false;
  let started = false;
  let stop = null;
  let restored = false;
  let failure = null;
  let observed = null;
  try {
    await phase6MakeApiJson(env, `/scenarios/${P1_SCENARIO_ID}?confirmed=true`, {
      method: "PATCH",
      body: JSON.stringify({ blueprint: JSON.stringify(patched) }),
    });
    patchedLive = true;

    const verifyPatched = await repairReadMakeBlueprint(env, P1_SCENARIO_ID);
    const verifyRoot = repairScenarioModuleById(verifyPatched.blueprint?.flow || [], 1);
    if (String(verifyRoot?.mapper?.formula || "") !== String(patchedRoot.mapper.formula) || String(verifyRoot?.mapper?.maxRecords || "") !== "1") {
      throw new HttpError(502, "P1 exact Test Mode selector did not verify live before activation");
    }
    const patchedIds = repairScenarioModuleIds(verifyPatched.blueprint?.flow || []).sort((a, b) => a - b);
    if (JSON.stringify(patchedIds) !== JSON.stringify(originalModuleIds)) throw new HttpError(502, "P1 module topology changed while installing exact selector");

    await phase6SetScenarioActive(env, P1_SCENARIO_ID, true);
    started = true;
    try { await phase6RunScenario(env, P1_SCENARIO_ID); } catch (error) {
      if (!phase6RunAlreadyActiveError(error)) throw error;
    }
    observed = await repairWaitForP1Package(env, recordId, lease.test_run_id, 90000);
    if (!observed?.matched) throw new HttpError(502, `P1 did not generate a package for exact Content Item ${recordId} within 90 seconds`);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  } finally {
    try { stop = await phase6StopScenarioVerified(env, P1_SCENARIO_ID, 4); } catch (error) {
      if (!failure) failure = error instanceof Error ? error.message : String(error);
    }
    if (patchedLive) {
      try {
        await phase6MakeApiJson(env, `/scenarios/${P1_SCENARIO_ID}?confirmed=true`, {
          method: "PATCH",
          body: JSON.stringify({ blueprint: read.original_payload }),
        });
        const verifyRestore = await repairReadMakeBlueprint(env, P1_SCENARIO_ID);
        const restoredRoot = repairScenarioModuleById(verifyRestore.blueprint?.flow || [], 1);
        const restoredIds = repairScenarioModuleIds(verifyRestore.blueprint?.flow || []).sort((a, b) => a - b);
        const finalState = await phase6ScenarioState(env, P1_SCENARIO_ID);
        restored = (
          String(restoredRoot?.mapper?.formula || "") === "{Test_Run_ID}=BLANK()" &&
          String(restoredRoot?.mapper?.maxRecords || "") === "10" &&
          JSON.stringify(restoredIds) === JSON.stringify(originalModuleIds) &&
          finalState.isActive === false &&
          JSON.stringify(finalState?.scenario?.scheduling || {}) === originalScheduling &&
          finalState?.scenario?.hookId == null
        );
        if (!restored && !failure) failure = "P1 production blueprint/state did not verify fully restored";
      } catch (error) {
        restored = false;
        if (!failure) failure = error instanceof Error ? error.message : String(error);
      }
    }

    if (stop?.inactive !== true && !failure) failure = "P1 did not verify inactive after pulse";
    if (failure || !restored) {
      try { await repairCloseLease(env, lease, "failed", { reason: "p1-test-selector-pulse-failed", scenario_stopped: stop?.inactive === true, selector_restored: restored, error: failure || "restore verification failed" }); } catch {}
    } else {
      try { await repairCloseLease(env, lease, "released", { reason: "p1-test-selector-one-run-complete", scenario_stopped: true, selector_restored: true, exact_content_item_record_id: recordId, operations_used: lease.operations_used, runs_used: lease.runs_used }); } catch {}
    }
  }

  if (failure || !restored) throw new HttpError(502, failure || "P1 Test Mode selector pulse failed restoration verification");
  const finalFields = observed?.record?.fields || {};
  return {
    action,
    lease,
    target_record_id: recordId,
    exact_selector: true,
    observed_script_status: String(finalFields.Script_Status || ""),
    script_generated: Boolean(String(finalFields.Script || "").trim()),
    durable_test_run_id: String(finalFields.Test_Run_ID || ""),
    scenario_started: started,
    scenario_stopped: stop?.inactive === true,
    selector_restored: restored,
    schedule_preserved: true,
  };
}

/*__STUDIO_WORKER_END:repairPulseP1TestSelector__*/

export function repairItem7CanonicalMaxRecords(scenarioId) {
  const sid = Number(scenarioId);
  if (sid === 5557966) return "10";
  if (sid === 5565333) return "5";
  if (sid === 5576363) return "10";
  return "1";
}
/*__STUDIO_WORKER_END:repairItem7CanonicalMaxRecords__*/

export function repairItem7StageCheckpoint(scenarioId, fields = {}) {
  if (scenarioId === 5569495) {
    return {
      complete: String(fields.Asset_Selection_Status || "") === "Selected" && Boolean(String(fields.Selected_Assets_JSON || "").trim()) && Number(fields.Selected_Clip_Count || 0) > 0,
      failed: String(fields.Asset_Selection_Status || "") === "Failed",
      summary: { asset_selection_status: fields.Asset_Selection_Status || null, selected_clip_count: Number(fields.Selected_Clip_Count || 0), selected_assets_present: Boolean(String(fields.Selected_Assets_JSON || "").trim()) },
    };
  }
  if (scenarioId === 5557966) {
    return {
      complete: String(fields.Render_Status || "") === "Ready for Render" && Boolean(String(fields.Composition_ID || "").trim()) && Boolean(String(fields.Output_Filename || "").trim()) && Boolean(String(fields.Render_Clip_List_JSON || "").trim()) && Number(fields.Render_Total_Frames || 0) > 0,
      failed: String(fields.Render_Status || "") === "Failed",
      summary: { render_status: fields.Render_Status || null, composition_id: fields.Composition_ID || null, output_filename: fields.Output_Filename || null, render_total_frames: Number(fields.Render_Total_Frames || 0), render_clip_list_present: Boolean(String(fields.Render_Clip_List_JSON || "").trim()) },
    };
  }
  if (scenarioId === 5565333) {
    return {
      complete: String(fields.Render_Status || "") === "Rendered" && Boolean(String(fields.Final_File_URL || "").trim()) && Boolean(String(fields.Final_File_ID || "").trim()),
      // R5 pre-marks Failed during upload; timeout/exhaustion is terminal.
      failed: false,
      summary: { render_status: fields.Render_Status || null, final_file_url: fields.Final_File_URL || null, final_file_id: fields.Final_File_ID || null, studio_preview_url: fields.Studio_Preview_URL || null, studio_preview_r2_key: fields.Studio_Preview_R2_Key || null },
    };
  }
  if (scenarioId === 5576363) {
    return {
      complete: String(fields.Review_Status || "") === "Review Sent" && Boolean(String(fields.Review_Email_Sent_At || "").trim()),
      failed: false,
      summary: { review_status: fields.Review_Status || null, review_email_sent_at: fields.Review_Email_Sent_At || null },
    };
  }
  throw new HttpError(403, `Scenario ${scenarioId} is not an Item 7 exact-stage scenario`);
}
/*__STUDIO_WORKER_END:repairItem7StageCheckpoint__*/

export async function repairReadItem7Output(env, recordId, testRunId) {
  const record = await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, recordId);
  if (!record?.id) throw new HttpError(404, `Platform Output ${recordId} not found`);
  const fields = record.fields || {};
  if (String(fields.Test_Run_ID || "").trim() !== testRunId) throw new HttpError(409, `Platform Output ${recordId} escaped Item 7 Test_Run_ID isolation`);
  if (fields.Do_Not_Publish !== true) throw new HttpError(409, `Platform Output ${recordId} must remain Do_Not_Publish=true during Item 7`);
  return record;
}
/*__STUDIO_WORKER_END:repairReadItem7Output__*/

export async function repairWaitItem7Checkpoint(env, scenarioId, recordId, testRunId, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  // ITEM7_SUBREQUEST_RESERVE_V4: keep the long R2/R3/RR1 wait window, but cap
  // checkpoint reads so the same Worker invocation always has capacity left for
  // exact execution stop, scenario deactivation, selector rollback, verification,
  // and lease close. Six 15s reads cover the 90s window instead of ~15 6s reads.
  const pollMs = 15000;
  while (Date.now() < deadline) {
    const record = await repairReadItem7Output(env, recordId, testRunId);
    const checkpoint = repairItem7StageCheckpoint(scenarioId, record.fields || {});
    last = { record, checkpoint };
    if (checkpoint.complete || checkpoint.failed) return last;
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    await new Promise((resolve) => setTimeout(resolve, Math.min(pollMs, remaining)));
  }
  return last;
}
/*__STUDIO_WORKER_END:repairWaitItem7Checkpoint__*/

export async function repairPulseItem7ExactStage(env, lease, input, action) {
  const scenarioId = Number(input.scenario_id);
  const config = ITEM7_EXACT_STAGE_CONFIG[scenarioId];
  if (!config || lease.scenario_id !== scenarioId) throw new HttpError(403, `pulse_item7_exact_stage is not authorized for scenario ${scenarioId}`);
  const recordId = repairString(input.platform_output_record_id, "platform_output_record_id", 32);
  const allowlist = Array.isArray(lease.contract.allowed_platform_output_record_ids) ? lease.contract.allowed_platform_output_record_ids : [];
  if (!allowlist.includes(recordId)) throw new HttpError(403, `Platform Output ${recordId} is outside this Item 7 lease allowlist`);
  if ((lease.contract.deny_fixture_record_ids || []).includes(recordId)) throw new HttpError(403, `Platform Output ${recordId} is an explicit denial fixture`);
  await repairVerifyOutputRecord(env, recordId, false, lease.test_run_id);

  const requestedCycles = Math.max(1, Number(input.max_cycles || 1));
  const maxCycles = Math.min(config.max_cycles, requestedCycles);
  if (!Number.isInteger(maxCycles) || maxCycles < 1) throw new HttpError(400, "max_cycles must be a positive integer");

  const beforeState = await phase6ScenarioState(env, scenarioId);
  if (beforeState.isActive) throw new HttpError(409, `${config.stage} must be OFF before Item 7 exact-stage pulse`);
  if (beforeState?.scenario?.hookId != null) throw new HttpError(409, `${config.stage} unexpectedly has a webhook identity; refusing scheduled-stage seizure`);
  const originalScheduling = JSON.stringify(beforeState?.scenario?.scheduling || {});

  let read = await repairReadMakeBlueprint(env, scenarioId);
  let originalBlueprint = read.blueprint;
  let root = repairScenarioModuleById(originalBlueprint?.flow || [], 1);
  if (!root || root.module !== "airtable:ActionSearchRecords") throw new HttpError(409, `${config.stage} Module 1 is not the expected Airtable Search Records selector`);
  let originalFormula = String(root?.mapper?.formula || "");
  let strandedSelectorRecovered = false;

  // Prior invocation may hit the subrequest ceiling before selector rollback.
  // Recover only matching output/Test_Run_ID selector with scenario verified OFF.
  if (!originalFormula.includes('{Test_Run_ID}=BLANK()')) {
    const exactRunToken = `{Test_Run_ID}=${JSON.stringify(lease.test_run_id)}`;
    const exactWrapper = `AND(RECORD_ID()=${JSON.stringify(recordId)},`;
    if (!originalFormula.startsWith(exactWrapper) || !originalFormula.endsWith(")") || !originalFormula.includes(exactRunToken)) {
      throw new HttpError(409, `${config.stage} production selector no longer contains the verified Test_Run_ID exclusion`);
    }
    let recoveredFormula = originalFormula.slice(exactWrapper.length, -1).replace(exactRunToken, '{Test_Run_ID}=BLANK()');
    if (scenarioId === 5569495) recoveredFormula = recoveredFormula.replace('{Do_Not_Publish}=1', 'NOT({Do_Not_Publish})');
    if (!recoveredFormula.includes('{Test_Run_ID}=BLANK()')) throw new HttpError(409, `${config.stage} stranded selector recovery could not reconstruct Test_Run_ID exclusion`);
    if (scenarioId === 5569495 && !recoveredFormula.includes('NOT({Do_Not_Publish})')) throw new HttpError(409, "R2 stranded selector recovery could not reconstruct Do_Not_Publish exclusion");

    const recoveredBlueprint = JSON.parse(JSON.stringify(originalBlueprint));
    const recoveredRoot = repairScenarioModuleById(recoveredBlueprint?.flow || [], 1);
    recoveredRoot.mapper.formula = recoveredFormula;
    recoveredRoot.mapper.maxRecords = repairItem7CanonicalMaxRecords(scenarioId);
    await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, { method: "PATCH", body: JSON.stringify({ blueprint: JSON.stringify(recoveredBlueprint) }) });
    read = await repairReadMakeBlueprint(env, scenarioId);
    originalBlueprint = read.blueprint;
    root = repairScenarioModuleById(originalBlueprint?.flow || [], 1);
    originalFormula = String(root?.mapper?.formula || "");
    if (originalFormula !== recoveredFormula || String(root?.mapper?.maxRecords || "") !== (repairItem7CanonicalMaxRecords(scenarioId))) throw new HttpError(502, `${config.stage} stranded selector recovery did not verify live`);
    strandedSelectorRecovered = true;
  }

  // ITEM7_R3_CANONICAL_MAXRECORDS_V7: R3 production intentionally batches up to 10;
  // ITEM7_R5_CANONICAL_MAXRECORDS_V8: R5 production intentionally batches up to 5;
  // ITEM7_RR1_CANONICAL_MAXRECORDS_V9: RR1 production intentionally batches up to 10;
  // the temporary exact Item 7 selector uses maxRecords=1 and must restore the
  // canonical production value after every success, failure, retry, or cleanup.
  const canonicalMaxRecords = repairItem7CanonicalMaxRecords(scenarioId);
  const originalSerialized = JSON.stringify(originalBlueprint);
  const originalIds = repairScenarioModuleIds(originalBlueprint?.flow || []).sort((a, b) => a - b);
  if (String(root?.mapper?.maxRecords || "") !== canonicalMaxRecords) throw new HttpError(409, `${config.stage} canonical maxRecords drifted; expected ${canonicalMaxRecords}`);
  if (!originalFormula.includes('{Test_Run_ID}=BLANK()')) throw new HttpError(409, `${config.stage} production selector no longer contains the verified Test_Run_ID exclusion`);
  if (scenarioId === 5569495 && !originalFormula.includes('NOT({Do_Not_Publish})')) throw new HttpError(409, "R2 production selector no longer contains the verified Do_Not_Publish exclusion");

  let exactFormula = originalFormula.replaceAll('{Test_Run_ID}=BLANK()', `{Test_Run_ID}=${JSON.stringify(lease.test_run_id)}`);
  if (scenarioId === 5569495) exactFormula = exactFormula.replace('NOT({Do_Not_Publish})', '{Do_Not_Publish}=1');
  exactFormula = `AND(RECORD_ID()=${JSON.stringify(recordId)},${exactFormula})`;

  const patched = JSON.parse(JSON.stringify(originalBlueprint));
  const patchedRoot = repairScenarioModuleById(patched?.flow || [], 1);
  patchedRoot.mapper.formula = exactFormula;
  patchedRoot.mapper.maxRecords = "1";

  await repairReserveBudget(env, lease, { operationCost: Math.min(90, 20 + (maxCycles * 5)), runCost: maxCycles, action });

  let patchedLive = false, restored = false, failure = null, stop = null, observed = null, cyclesRun = 0;
  try {
    await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, { method: "PATCH", body: JSON.stringify({ blueprint: JSON.stringify(patched) }) });
    patchedLive = true;
    const verifyPatched = await repairReadMakeBlueprint(env, scenarioId);
    const verifyRoot = repairScenarioModuleById(verifyPatched.blueprint?.flow || [], 1);
    const verifyIds = repairScenarioModuleIds(verifyPatched.blueprint?.flow || []).sort((a, b) => a - b);
    if (String(verifyRoot?.mapper?.formula || "") !== exactFormula || String(verifyRoot?.mapper?.maxRecords || "") !== "1") throw new HttpError(502, `${config.stage} exact Item 7 selector did not verify live`);
    if (JSON.stringify(verifyIds) !== JSON.stringify(originalIds)) throw new HttpError(502, `${config.stage} module topology changed while installing exact selector`);

    for (let cycle = 1; cycle <= maxCycles; cycle += 1) {
      cyclesRun = cycle;
      await phase6SetScenarioActive(env, scenarioId, true);
      // ITEM7: activation≠executed; stop only this lease's execution id.
      const exactRun = await phase6RunScenario(env, scenarioId, null);
      const exactExecutionId = exactRun.executionId;
      observed = await repairWaitItem7Checkpoint(env, scenarioId, recordId, lease.test_run_id, config.wait_ms_per_cycle);
      // Reserve stop/rollback subrequests: one normal stop attempt first, then
      // exact execution force-stop and up to three verification attempts.
      stop = await phase6StopScenarioVerified(env, scenarioId, 1);
      let exactExecutionStop = null;
      if (stop?.inactive !== true) {
        exactExecutionStop = await phase6StopExactScenarioExecution(env, scenarioId, exactExecutionId);
        stop = await phase6StopScenarioVerified(env, scenarioId, 3);
      }
      if (stop?.inactive !== true) {
        throw new HttpError(502, `${config.stage} did not verify inactive after exact cycle ${cycle}; execution_id=${exactExecutionId}; exact_execution_stop=${JSON.stringify(exactExecutionStop)}; scenario_stop=${JSON.stringify(stop)}`);
      }
      if (observed?.checkpoint?.failed) throw new HttpError(502, `${config.stage} reported a failed checkpoint: ${JSON.stringify(observed.checkpoint.summary)}`);
      if (observed?.checkpoint?.complete) break;
      if (cycle < maxCycles) await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    if (!observed?.checkpoint?.complete) throw new HttpError(502, `${config.stage} did not reach its exact Item 7 checkpoint after ${cyclesRun} cycle(s)`);
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  } finally {
    try { stop = await phase6StopScenarioVerified(env, scenarioId, 4); } catch (error) { if (!failure) failure = error instanceof Error ? error.message : String(error); }
    if (patchedLive) {
      try {
        await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, { method: "PATCH", body: JSON.stringify({ blueprint: read.original_payload }) });
        const verifyRestore = await repairReadMakeBlueprint(env, scenarioId);
        const restoredState = await phase6ScenarioState(env, scenarioId);
        restored = JSON.stringify(verifyRestore.blueprint) === originalSerialized && restoredState.isActive === false && JSON.stringify(restoredState?.scenario?.scheduling || {}) === originalScheduling;
        if (!restored && !failure) failure = `${config.stage} exact selector rollback did not verify byte-for-byte`;
      } catch (error) { if (!failure) failure = error instanceof Error ? error.message : String(error); }
    }
    if (failure || !restored) {
      try { await repairCloseLease(env, lease, "failed", { reason: "item7-exact-stage-pulse-failed", stage: config.stage, scenario_stopped: stop?.inactive === true, selector_restored: restored, cycles_run: cyclesRun, error: failure || "restore verification failed" }); } catch {}
    } else {
      try { await repairCloseLease(env, lease, "released", { reason: "item7-exact-stage-pulse-complete", stage: config.stage, scenario_stopped: true, selector_restored: true, exact_platform_output_record_id: recordId, cycles_run: cyclesRun, checkpoint: observed?.checkpoint?.summary || null }); } catch {}
    }
  }
  if (failure || !restored) throw new HttpError(502, failure || `${config.stage} Item 7 exact-stage restoration failed`);
  return { stage: config.stage, scenario_id: scenarioId, platform_output_record_id: recordId, test_run_id: lease.test_run_id, cycles_run: cyclesRun, checkpoint: observed?.checkpoint?.summary || null, scenario_started: true, scenario_stopped: stop?.inactive === true, selector_restored: true, schedule_preserved: true, do_not_publish_preserved: true, stranded_selector_recovered: strandedSelectorRecovered };
}
/*__STUDIO_WORKER_END:repairPulseItem7ExactStage__*/

export async function repairCleanupItem7ExactStage(env, lease, input) {
  const scenarioId = Number(input.scenario_id);
  const config = ITEM7_EXACT_STAGE_CONFIG[scenarioId];
  if (!config || lease.scenario_id !== scenarioId) throw new HttpError(403, `cleanup_item7_exact_stage is not authorized for scenario ${scenarioId}`);
  const recordId = repairString(input.platform_output_record_id, "platform_output_record_id", 32);
  const allowlist = Array.isArray(lease.contract.allowed_platform_output_record_ids) ? lease.contract.allowed_platform_output_record_ids : [];
  if (!allowlist.includes(recordId)) throw new HttpError(403, `Platform Output ${recordId} is outside this Item 7 lease allowlist`);
  if ((lease.contract.deny_fixture_record_ids || []).includes(recordId)) throw new HttpError(403, `Platform Output ${recordId} is an explicit denial fixture`);
  await repairVerifyOutputRecord(env, recordId, false, lease.test_run_id);

  const beforeState = await phase6ScenarioState(env, scenarioId);
  const originalScheduling = JSON.stringify(beforeState?.scenario?.scheduling || {});
  const stop = await phase6StopScenarioVerified(env, scenarioId, 4);
  if (stop?.inactive !== true) throw new HttpError(502, `${config.stage} cleanup did not verify inactive`);

  let read = await repairReadMakeBlueprint(env, scenarioId);
  let blueprint = read.blueprint;
  let root = repairScenarioModuleById(blueprint?.flow || [], 1);
  if (!root || root.module !== "airtable:ActionSearchRecords") throw new HttpError(409, `${config.stage} Module 1 is not the expected Airtable Search Records selector`);
  let formula = String(root?.mapper?.formula || "");
  let selectorRestored = false;
  let alreadyCanonical = false;

  const canonicalMaxRecords = repairItem7CanonicalMaxRecords(scenarioId);
  if (formula.includes('{Test_Run_ID}=BLANK()')) {
    if (scenarioId === 5569495 && !formula.includes('NOT({Do_Not_Publish})')) throw new HttpError(409, "R2 canonical cleanup selector is missing Do_Not_Publish exclusion");
    if (String(root?.mapper?.maxRecords || "") !== canonicalMaxRecords) throw new HttpError(409, `${config.stage} canonical cleanup maxRecords drifted; expected ${canonicalMaxRecords}`);
    selectorRestored = true;
    alreadyCanonical = true;
  } else {
    const exactRunToken = `{Test_Run_ID}=${JSON.stringify(lease.test_run_id)}`;
    const exactWrapper = `AND(RECORD_ID()=${JSON.stringify(recordId)},`;
    if (!formula.startsWith(exactWrapper) || !formula.endsWith(")") || !formula.includes(exactRunToken)) {
      throw new HttpError(409, `${config.stage} cleanup refused a selector that is not the exact leased Output/Test_Run_ID selector`);
    }
    let recoveredFormula = formula.slice(exactWrapper.length, -1).replace(exactRunToken, '{Test_Run_ID}=BLANK()');
    if (scenarioId === 5569495) recoveredFormula = recoveredFormula.replace('{Do_Not_Publish}=1', 'NOT({Do_Not_Publish})');
    if (!recoveredFormula.includes('{Test_Run_ID}=BLANK()')) throw new HttpError(409, `${config.stage} cleanup could not reconstruct Test_Run_ID exclusion`);
    if (scenarioId === 5569495 && !recoveredFormula.includes('NOT({Do_Not_Publish})')) throw new HttpError(409, "R2 cleanup could not reconstruct Do_Not_Publish exclusion");

    const recoveredBlueprint = JSON.parse(JSON.stringify(blueprint));
    const recoveredRoot = repairScenarioModuleById(recoveredBlueprint?.flow || [], 1);
    recoveredRoot.mapper.formula = recoveredFormula;
    recoveredRoot.mapper.maxRecords = canonicalMaxRecords;
    await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, { method: "PATCH", body: JSON.stringify({ blueprint: JSON.stringify(recoveredBlueprint) }) });

    const verify = await repairReadMakeBlueprint(env, scenarioId);
    const verifyRoot = repairScenarioModuleById(verify.blueprint?.flow || [], 1);
    const verifyState = await phase6ScenarioState(env, scenarioId);
    selectorRestored = String(verifyRoot?.mapper?.formula || "") === recoveredFormula && String(verifyRoot?.mapper?.maxRecords || "") === canonicalMaxRecords && verifyState.isActive === false;
    if (!selectorRestored) throw new HttpError(502, `${config.stage} cleanup selector restoration did not verify live`);
    if (JSON.stringify(verifyState?.scenario?.scheduling || {}) !== originalScheduling) throw new HttpError(502, `${config.stage} cleanup changed scenario scheduling`);
  }

  await repairCloseLease(env, lease, "failed", {
    reason: "item7-exact-stage-fresh-cleanup",
    stage: config.stage,
    scenario_stopped: true,
    selector_restored: selectorRestored,
    exact_platform_output_record_id: recordId,
    cleanup_only: true,
  });

  return {
    stage: config.stage,
    scenario_id: scenarioId,
    platform_output_record_id: recordId,
    test_run_id: lease.test_run_id,
    scenario_stopped: true,
    selector_restored: selectorRestored,
    already_canonical: alreadyCanonical,
    lease_terminalized: true,
  };
}
/*__STUDIO_WORKER_END:repairCleanupItem7ExactStage__*/

export function item6Choice(value) {
  if (value && typeof value === "object" && !Array.isArray(value)) return value.name || value.id || null;
  return value ?? null;
}
/*__STUDIO_WORKER_END:item6Choice__*/

export function item6Platform(fields) {
  return String(item6Choice(fields?.Platform) || "").trim();
}
/*__STUDIO_WORKER_END:item6Platform__*/

export function item6SnapshotFieldNames(fields) {
  const platform = item6Platform(fields);
  return [...ITEM6_REPLACE_COMMON_FIELDS, ...(ITEM6_REPLACE_PLATFORM_FIELDS[platform] || [])];
}
/*__STUDIO_WORKER_END:item6SnapshotFieldNames__*/

export function item6PublicationSnapshot(record) {
  const fields = record?.fields || {};
  const names = item6SnapshotFieldNames(fields);
  const values = {};
  for (const name of names) values[name] = Object.prototype.hasOwnProperty.call(fields, name) ? fields[name] : null;
  return { schema: "ITEM6_LAST_GOOD_V1", record_id: record.id, platform: item6Platform(fields), captured_at: new Date().toISOString(), fields: values };
}
/*__STUDIO_WORKER_END:item6PublicationSnapshot__*/

export function item6ParseSnapshot(value, recordId) {
  let snapshot;
  try { snapshot = typeof value === "string" ? JSON.parse(value) : value; } catch { snapshot = null; }
  if (!snapshot || snapshot.schema !== "ITEM6_LAST_GOOD_V1" || snapshot.record_id !== recordId || !snapshot.fields || typeof snapshot.fields !== "object") {
    throw new HttpError(409, `Platform Output ${recordId} does not have a valid Item 6 last-good snapshot`);
  }
  return snapshot;
}
/*__STUDIO_WORKER_END:item6ParseSnapshot__*/

export function item6Identity(fields) {
  const platform = item6Platform(fields);
  const first = (...values) => values.map(v => String(v || "").trim()).find(Boolean) || null;
  if (platform === "Instagram") return first(fields.Platform_Post_ID, fields.IG_Carousel_Published_Media_ID, fields.IG_Story_Post_ID, fields.Platform_Post_URL);
  if (platform === "Facebook") return first(fields.Platform_Post_ID, fields.FB_Slideshow_Meta_Video_ID, fields.Platform_Post_URL);
  if (platform === "TikTok") return first(fields.Platform_Post_ID, fields.Manual_Published_URL, fields.TikTok_Draft_Public_Post_IDs_JSON, fields.Platform_Post_URL);
  if (platform === "YouTube") return first(fields.YouTube_Video_ID, fields.Platform_Post_ID, fields.Platform_Post_URL);
  return first(fields.Platform_Post_ID, fields.Platform_Post_URL);
}
/*__STUDIO_WORKER_END:item6Identity__*/

export function item6IdentityFromSnapshot(snapshot) {
  return item6Identity({ Platform: snapshot.platform, ...(snapshot.fields || {}) });
}
/*__STUDIO_WORKER_END:item6IdentityFromSnapshot__*/

export function item6SafeJson(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback;
  if (typeof value === "object") return value;
  try { return JSON.parse(String(value)); } catch { return fallback; }
}
/*__STUDIO_WORKER_END:item6SafeJson__*/

export async function item6LoadAllowedOutput(env, lease, input) {
  const recordId = repairString(input.platform_output_record_id, "platform_output_record_id", 32);
  if (!lease.contract.allowed_platform_output_record_ids.includes(recordId)) throw new HttpError(403, `Platform Output ${recordId} is outside this test_run_id allowlist`);
  await repairVerifyOutputRecord(env, recordId, lease.contract.allow_public_publish === true, lease.contract.test_run_id);
  const record = await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, recordId);
  if (!record?.id) throw new HttpError(404, `Platform Output ${recordId} not found`);
  return record;
}
/*__STUDIO_WORKER_END:item6LoadAllowedOutput__*/

export async function item6PatchOutput(env, recordId, fields) {
  return airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, recordId, { method: "PATCH", body: JSON.stringify({ fields, typecast: true }) });
}
/*__STUDIO_WORKER_END:item6PatchOutput__*/

export function item6PrepareResetPatch(record, transactionId, fingerprint) {
  const fields = record.fields || {};
  const platform = item6Platform(fields);
  const patch = {};
  for (const name of ITEM6_REPLACE_COMMON_FIELDS) patch[name] = null;
  patch.Publish_Status = "Ready";
  patch.Publish_Attempt_Count = 0;
  patch.Publish_Retry_Eligible = false;
  patch.Manual_Fallback_Required = false;
  for (const name of ITEM6_REPLACE_PLATFORM_FIELDS[platform] || []) patch[name] = null;
  if (platform === "YouTube") patch.YouTube_Idempotency_Key = `item6:${record.id}:${transactionId}:${fingerprint}`.slice(0, 250);
  return patch;
}
/*__STUDIO_WORKER_END:item6PrepareResetPatch__*/

export function item6ObsoleteInventory(snapshot) {
  const fields = snapshot.fields || {};
  return {
    schema: "ITEM6_OBSOLETE_V1", platform: snapshot.platform, captured_at: snapshot.captured_at,
    canonical_identity: item6IdentityFromSnapshot(snapshot), platform_post_id: fields.Platform_Post_ID || null,
    platform_media_id: fields.Platform_Media_ID || null, platform_post_url: fields.Platform_Post_URL || null,
    instagram_story_post_id: fields.IG_Story_Post_ID || null, instagram_carousel_media_id: fields.IG_Carousel_Published_Media_ID || null,
    facebook_slideshow_video_id: fields.FB_Slideshow_Meta_Video_ID || null,
    tiktok_public_post_ids: item6SafeJson(fields.TikTok_Draft_Public_Post_IDs_JSON, fields.TikTok_Draft_Public_Post_IDs_JSON || null),
    youtube_video_id: fields.YouTube_Video_ID || null
  };
}
/*__STUDIO_WORKER_END:item6ObsoleteInventory__*/

export async function item6ReplaceControlAction(env, action, lease, input) {
  const record = await item6LoadAllowedOutput(env, lease, input);
  const fields = record.fields || {};
  const transactionId = repairString(input.replace_transaction_id, "replace_transaction_id", 120);
  const fingerprint = repairString(input.replace_fingerprint, "replace_fingerprint", 250);
  const currentTxn = String(fields.Replace_Transaction_ID || "").trim();
  const currentFingerprint = String(fields.Replace_Fingerprint || "").trim();
  const state = String(fields.Replace_State || "").trim();
  const now = new Date().toISOString();

  if (currentTxn && currentTxn !== transactionId && ITEM6_REPLACE_ACTIVE_STATES.has(state)) throw new HttpError(409, `Platform Output ${record.id} already has active replacement transaction ${currentTxn}`);
  if (currentTxn === transactionId && currentFingerprint && currentFingerprint !== fingerprint) throw new HttpError(409, `Replacement transaction ${transactionId} fingerprint mismatch`);

  if (action === "replace_transaction_state") {
    return { action, output: { id: record.id, output_id: fields.Output_ID ?? null, platform: item6Platform(fields), test_run_id: fields.Test_Run_ID || null }, replace: {
      transaction_id: currentTxn || null, fingerprint: currentFingerprint || null, state: state || null,
      cleanup_state: fields.Replace_Cleanup_State || null, started_at: fields.Replace_Started_At || null,
      updated_at: fields.Replace_Updated_At || null, has_last_good_snapshot: Boolean(String(fields.Replace_Last_Good_JSON || "").trim())
    }};
  }

  await repairReserveBudget(env, lease, { operationCost: 1, action });

  if (action === "prepare_replace_transaction") {
    if (currentTxn === transactionId && currentFingerprint === fingerprint && ITEM6_REPLACE_ACTIVE_STATES.has(state)) return { action, idempotent: true, output: { id: record.id, output_id: fields.Output_ID ?? null }, replace: { transaction_id: transactionId, fingerprint, state } };
    if (state === "Complete" && currentTxn === transactionId && currentFingerprint === fingerprint) return { action, idempotent: true, complete: true, output: { id: record.id, output_id: fields.Output_ID ?? null }, replace: { transaction_id: transactionId, fingerprint, state } };
    const snapshot = item6PublicationSnapshot(record);
    const oldIdentity = item6IdentityFromSnapshot(snapshot);
    if (!oldIdentity) throw new HttpError(409, `Platform Output ${record.id} has no durable published identity to replace`);
    const updated = await item6PatchOutput(env, record.id, {
      Replace_Transaction_ID: transactionId, Replace_State: "Prepared", Replace_Fingerprint: fingerprint,
      Replace_Last_Good_JSON: JSON.stringify(snapshot), Replace_Obsolete_JSON: null, Replace_Cleanup_State: null,
      Replace_Cleanup_Attempt_Count: 0, Replace_Error: null, Replace_Started_At: now, Replace_Updated_At: now
    });
    return { action, idempotent: false, output: { id: record.id, output_id: fields.Output_ID ?? null, platform: snapshot.platform }, replace: { transaction_id: transactionId, fingerprint, state: "Prepared", last_good_identity: oldIdentity }, record: { id: updated.id } };
  }

  if (currentTxn !== transactionId || currentFingerprint !== fingerprint) throw new HttpError(409, `Replacement transaction ${transactionId} is not the current transaction for Platform Output ${record.id}`);
  const snapshot = item6ParseSnapshot(fields.Replace_Last_Good_JSON, record.id);
  const oldIdentity = item6IdentityFromSnapshot(snapshot);

  if (action === "begin_replace_transaction") {
    if (lease.contract.allow_public_publish !== true) throw new HttpError(403, "Replacement publishing requires a lease with allow_public_publish=true");
    if (fields.Do_Not_Publish === true) throw new HttpError(409, `Platform Output ${record.id} is still Do_Not_Publish`);
    const explicitPlatform = String(lease.contract.explicit_publish_platform || "").trim();
    if (!explicitPlatform || explicitPlatform !== item6Platform(fields)) throw new HttpError(409, "Replacement platform does not match the lease explicit_publish_platform");
    if (state === "Publishing") return { action, idempotent: true, output: { id: record.id }, replace: { transaction_id: transactionId, fingerprint, state } };
    if (state !== "Prepared") throw new HttpError(409, `Replacement begin requires Prepared state, found ${state || "blank"}`);
    const reset = item6PrepareResetPatch(record, transactionId, fingerprint);
    const updated = await item6PatchOutput(env, record.id, { ...reset, Replace_State: "Publishing", Replace_Cleanup_State: null, Replace_Error: null, Replace_Updated_At: now });
    return { action, idempotent: false, output: { id: record.id, output_id: fields.Output_ID ?? null, platform: item6Platform(fields) }, replace: { transaction_id: transactionId, fingerprint, state: "Publishing", last_good_identity: oldIdentity }, record: { id: updated.id } };
  }

  if (action === "verify_replace_transaction") {
    if (!["Publishing", "Verified", "Cleanup Pending", "Manual Cleanup Required", "Complete"].includes(state)) throw new HttpError(409, `Replacement verification requires Publishing or later state, found ${state || "blank"}`);
    const newIdentity = item6Identity(fields);
    const expectedIdentity = String(input.expected_new_platform_identity || "").trim();
    if (!newIdentity) throw new HttpError(409, `Platform Output ${record.id} has no replacement publication identity yet`);
    if (oldIdentity && newIdentity === oldIdentity) throw new HttpError(409, "Replacement identity is still the last-good publication identity");
    if (expectedIdentity && expectedIdentity !== newIdentity) throw new HttpError(409, "Observed replacement identity does not match expected_new_platform_identity");
    if (["Verified", "Cleanup Pending", "Manual Cleanup Required", "Complete"].includes(state)) return { action, idempotent: true, output: { id: record.id }, replace: { transaction_id: transactionId, fingerprint, state, old_identity: oldIdentity, new_identity: newIdentity, cleanup_state: fields.Replace_Cleanup_State || null } };
    const obsolete = item6ObsoleteInventory(snapshot);
    const updated = await item6PatchOutput(env, record.id, { Replace_State: "Manual Cleanup Required", Replace_Obsolete_JSON: JSON.stringify(obsolete), Replace_Cleanup_State: "Manual Cleanup Required", Replace_Error: null, Replace_Updated_At: now });
    return { action, idempotent: false, output: { id: record.id, output_id: fields.Output_ID ?? null, platform: item6Platform(fields) }, replace: { transaction_id: transactionId, fingerprint, state: "Manual Cleanup Required", old_identity: oldIdentity, new_identity: newIdentity, cleanup_state: "Manual Cleanup Required" }, record: { id: updated.id } };
  }

  if (action === "rollback_replace_transaction") {
    if (state === "Rolled Back") return { action, idempotent: true, output: { id: record.id }, replace: { transaction_id: transactionId, fingerprint, state } };
    if (!["Prepared", "Publishing", "Failed"].includes(state)) throw new HttpError(409, `Replacement rollback is not allowed from ${state || "blank"}`);
    const observedIdentity = item6Identity(fields);
    if (state === "Publishing" && observedIdentity && observedIdentity !== oldIdentity) {
      await item6PatchOutput(env, record.id, { Replace_State: "Manual Cleanup Required", Replace_Cleanup_State: "Manual Cleanup Required", Replace_Error: "Rollback refused because a new external publication identity is already present; clean up the new object before restoring last-good state.", Replace_Updated_At: now });
      throw new HttpError(409, "Rollback refused because replacement publication already exists; cleanup is required before last-good restoration");
    }
    const restore = { ...(snapshot.fields || {}) };
    const updated = await item6PatchOutput(env, record.id, { ...restore, Replace_State: "Rolled Back", Replace_Cleanup_State: null, Replace_Error: String(input.rollback_reason || "").trim() || null, Replace_Updated_At: now });
    return { action, idempotent: false, output: { id: record.id, output_id: fields.Output_ID ?? null, platform: snapshot.platform }, replace: { transaction_id: transactionId, fingerprint, state: "Rolled Back", restored_identity: oldIdentity }, record: { id: updated.id } };
  }

  if (action === "complete_replace_cleanup") {
    if (state === "Complete") return { action, idempotent: true, output: { id: record.id, output_id: fields.Output_ID ?? null, platform: item6Platform(fields) }, replace: { transaction_id: transactionId, fingerprint, state: "Complete", cleanup_state: fields.Replace_Cleanup_State || "Complete" } };
    if (!["Manual Cleanup Required", "Cleanup Pending", "Verified"].includes(state)) throw new HttpError(409, `Cleanup completion is not allowed from ${state || "blank"}`);
    const evidence = input.cleanup_evidence;
    if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) throw new HttpError(400, "cleanup_evidence object is required");
    if (evidence.verified !== true) throw new HttpError(409, "cleanup_evidence.verified must be true before completing replacement cleanup");
    const platform = item6Platform(fields);
    const currentIdentity = item6Identity(fields);
    const obsolete = item6SafeJson(fields.Replace_Obsolete_JSON, null);
    if (!obsolete || obsolete.schema !== "ITEM6_OBSOLETE_V1") throw new HttpError(409, "Stored obsolete publication inventory is missing or invalid");
    if (!oldIdentity || obsolete.canonical_identity !== oldIdentity) throw new HttpError(409, "Stored obsolete publication identity does not match the last-good snapshot");
    if (!currentIdentity || currentIdentity === oldIdentity) throw new HttpError(409, "Replacement publication identity is not durably distinct from the obsolete publication");
    if (String(evidence.transaction_id || "").trim() !== transactionId) throw new HttpError(409, "cleanup_evidence.transaction_id does not match the active replacement transaction");
    if (String(evidence.replace_fingerprint || "").trim() !== fingerprint) throw new HttpError(409, "cleanup_evidence.replace_fingerprint does not match the active replacement fingerprint");
    if (String(evidence.platform || "").trim() !== platform) throw new HttpError(409, "cleanup_evidence.platform does not match the Platform Output");
    if (String(evidence.obsolete_identity || "").trim() !== oldIdentity) throw new HttpError(409, "cleanup_evidence.obsolete_identity does not match the stored obsolete publication");
    if (String(evidence.current_identity || "").trim() !== currentIdentity) throw new HttpError(409, "cleanup_evidence.current_identity does not match the replacement publication");
    const verification = evidence.verification && typeof evidence.verification === "object" && !Array.isArray(evidence.verification) ? evidence.verification : null;
    if (!verification || verification.obsolete_absent !== true || verification.replacement_present !== true) throw new HttpError(409, "cleanup_evidence.verification must prove obsolete_absent=true and replacement_present=true");
    const method = String(evidence.verification_method || "").trim();
    if (!["platform_api", "platform_ui_manual", "platform_reconciliation"].includes(method)) throw new HttpError(409, "cleanup_evidence.verification_method is not an approved verification method");
    const verifiedAt = Date.parse(String(evidence.verified_at || ""));
    if (!Number.isFinite(verifiedAt)) throw new HttpError(409, "cleanup_evidence.verified_at must be a valid timestamp");
    const updated = await item6PatchOutput(env, record.id, { Replace_State: "Complete", Replace_Cleanup_State: "Complete", Replace_Cleanup_Attempt_Count: Number(fields.Replace_Cleanup_Attempt_Count || 0) + 1, Replace_Error: null, Replace_Updated_At: now });
    return { action, idempotent: false, output: { id: record.id, output_id: fields.Output_ID ?? null, platform }, replace: { transaction_id: transactionId, fingerprint, state: "Complete", cleanup_state: "Complete", old_identity: oldIdentity, new_identity: currentIdentity, cleanup_evidence: evidence }, record: { id: updated.id } };
  }

  throw new HttpError(400, `Unsupported Item 6 replacement action ${action}`);
}/*__STUDIO_WORKER_END:item6ReplaceControlAction__*/

export async function repairRecoverItem7ExactSelector(env, input) {
  const confirm = repairString(input.confirm, "confirm", 96);
  if (confirm !== "RECOVER-ITEM7-EXACT-SELECTOR-V1") throw new HttpError(400, "Item 7 exact selector recovery confirmation is required");
  const scenarioId = Number(input.scenario_id);
  const config = ITEM7_EXACT_STAGE_CONFIG[scenarioId];
  if (!config) throw new HttpError(403, `Scenario ${scenarioId} is outside the Item 7 exact-stage allowlist`);
  const recordId = repairString(input.platform_output_record_id, "platform_output_record_id", 32);
  const testRunId = repairString(input.test_run_id, "test_run_id", 160);
  // ITEM7_SELECTOR_RECOVERY_V6_1: repairVerifyOutputRecord already enforces the
  // exact Test_Run_ID and Do_Not_Publish=true when allowPublicPublish=false.
  // Its return value is a normalized projection (not the raw Airtable fields),
  // so do not redundantly re-read output.fields.Do_Not_Publish here.
  await repairVerifyOutputRecord(env, recordId, false, testRunId);

  const beforeState = await phase6ScenarioState(env, scenarioId);
  if (beforeState.isActive) throw new HttpError(409, `${config.stage} must be inactive before standalone selector recovery`);
  const schedulingBefore = JSON.stringify(beforeState?.scenario?.scheduling || {});

  const read = await repairReadMakeBlueprint(env, scenarioId);
  const blueprint = read.blueprint;
  const root = repairScenarioModuleById(blueprint?.flow || [], 1);
  if (!root || root.module !== "airtable:ActionSearchRecords") throw new HttpError(409, `${config.stage} Module 1 is not the expected Airtable Search Records selector`);
  const formula = String(root?.mapper?.formula || "");
  const canonicalMaxRecords = repairItem7CanonicalMaxRecords(scenarioId);

  if (formula.includes('{Test_Run_ID}=BLANK()')) {
    if (String(root?.mapper?.maxRecords || "") !== canonicalMaxRecords) throw new HttpError(409, `${config.stage} canonical selector maxRecords drifted; expected ${canonicalMaxRecords}`);
    if (scenarioId === 5569495 && !formula.includes('NOT({Do_Not_Publish})')) throw new HttpError(409, "R2 canonical selector is missing Do_Not_Publish exclusion");
    return { stage: config.stage, scenario_id: scenarioId, platform_output_record_id: recordId, test_run_id: testRunId, scenario_stopped: true, selector_restored: true, already_canonical: true, schedule_preserved: true };
  }

  if (String(root?.mapper?.maxRecords || "") !== "1") throw new HttpError(409, `${config.stage} stranded exact selector maxRecords is not 1`);

  const exactWrapper = `AND(RECORD_ID()=${JSON.stringify(recordId)},`;
  const exactRunToken = `{Test_Run_ID}=${JSON.stringify(testRunId)}`;
  if (!formula.startsWith(exactWrapper) || !formula.endsWith(")") || !formula.includes(exactRunToken)) {
    throw new HttpError(409, `${config.stage} recovery refused selector: it is not the exact requested Output/Test_Run_ID selector`);
  }
  if (scenarioId === 5569495 && !formula.includes('{Do_Not_Publish}=1')) throw new HttpError(409, "R2 exact selector does not carry the required Do_Not_Publish=1 test guard");

  let canonical = formula.slice(exactWrapper.length, -1).replace(exactRunToken, '{Test_Run_ID}=BLANK()');
  if (scenarioId === 5569495) canonical = canonical.replace('{Do_Not_Publish}=1', 'NOT({Do_Not_Publish})');
  if (!canonical.includes('{Test_Run_ID}=BLANK()')) throw new HttpError(409, `${config.stage} could not reconstruct the production Test_Run_ID exclusion`);
  if (scenarioId === 5569495 && !canonical.includes('NOT({Do_Not_Publish})')) throw new HttpError(409, "R2 could not reconstruct the production Do_Not_Publish exclusion");

  const patched = JSON.parse(JSON.stringify(blueprint));
  const patchedRoot = repairScenarioModuleById(patched?.flow || [], 1);
  patchedRoot.mapper.formula = canonical;
  patchedRoot.mapper.maxRecords = canonicalMaxRecords;
  await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, { method: "PATCH", body: JSON.stringify({ blueprint: JSON.stringify(patched) }) });

  const verifyRead = await repairReadMakeBlueprint(env, scenarioId);
  const verifyRoot = repairScenarioModuleById(verifyRead.blueprint?.flow || [], 1);
  const afterState = await phase6ScenarioState(env, scenarioId);
  const schedulePreserved = JSON.stringify(afterState?.scenario?.scheduling || {}) === schedulingBefore;
  const selectorRestored = afterState.isActive === false && String(verifyRoot?.mapper?.formula || "") === canonical && String(verifyRoot?.mapper?.maxRecords || "") === canonicalMaxRecords;
  if (!selectorRestored) throw new HttpError(502, `${config.stage} standalone selector recovery did not verify live`);
  if (!schedulePreserved) throw new HttpError(502, `${config.stage} standalone selector recovery changed scenario scheduling`);

  return { stage: config.stage, scenario_id: scenarioId, platform_output_record_id: recordId, test_run_id: testRunId, scenario_stopped: true, selector_restored: true, already_canonical: false, schedule_preserved: true };
}
/*__STUDIO_WORKER_END:repairRecoverItem7ExactSelector__*/

export async function repairControlAction(env, input) {
  const action = repairString(input.action, "action", 40).toLowerCase();
  if (action === "recover_item7_exact_selector") return repairRecoverItem7ExactSelector(env, input);
  const lease = await repairFindLease(env, input);

  if (["replace_transaction_state", "prepare_replace_transaction", "begin_replace_transaction", "verify_replace_transaction", "rollback_replace_transaction", "complete_replace_cleanup"].includes(action)) {
    return item6ReplaceControlAction(env, action, lease, input);
  }

  if (action === "assert_output_allowed") {
    await repairReserveBudget(env, lease, { operationCost: 1, action });
    const recordId = repairString(input.platform_output_record_id, "platform_output_record_id", 32);
    if (!lease.contract.allowed_platform_output_record_ids.includes(recordId)) {
      throw new HttpError(403, `Platform Output ${recordId} is outside this test_run_id allowlist`);
    }
    const output = await repairVerifyOutputRecord(env, recordId, lease.contract.allow_public_publish === true, lease.contract.test_run_id);
    return { action, lease, output };
  }

  if (action === "run" || action === "activate") {
    throw new HttpError(409, "Standalone ACTIVATE/RUN is intentionally disabled. Repair scenarios must use an exact one-run pulse or wait until stage-specific addressing is verified.");
  }

  if (action === "pulse_p1_test_selector") {
    return await repairPulseP1TestSelector(env, lease, input, action);
  }

  if (action === "pulse_item7_exact_stage") {
    return await repairPulseItem7ExactStage(env, lease, input, action);
  }

  if (action === "cleanup_item7_exact_stage") {
    return await repairCleanupItem7ExactStage(env, lease, input);
  }

  if (action === "pulse_r4_scheduled_selector") {
    if (lease.scenario_id !== 5556716) throw new HttpError(403, "pulse_r4_scheduled_selector is limited to R4 scenario 5556716");
    const recordId = repairString(input.platform_output_record_id, "platform_output_record_id", 32);
    if (!lease.contract.allowed_platform_output_record_ids.includes(recordId)) {
      throw new HttpError(403, `Platform Output ${recordId} is outside this test_run_id allowlist`);
    }
    if (lease.contract.deny_fixture_record_ids.includes(recordId)) {
      throw new HttpError(403, `Platform Output ${recordId} is an explicit denial fixture`);
    }
    const output = await repairVerifyOutputRecord(env, recordId, lease.contract.allow_public_publish === true, lease.contract.test_run_id);
    const selectorFormula = 'AND({Render_Status}="Ready for Render",{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",{Render_Total_Frames}>0)';
    const eligible = await listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, { limit: 3, filterFormula: selectorFormula });
    if (eligible.length !== 1 || eligible[0]?.id !== recordId) {
      throw new HttpError(409, `R4 scheduled-selector pulse requires exactly one eligible Platform Output and it must be ${recordId}`);
    }
    await repairReserveBudget(env, lease, { operationCost: 6, runCost: 1, action });
    const before = await phase6ScenarioState(env, lease.scenario_id);
    const observedScheduling = repairInspectorClone(before?.scenario?.scheduling || {});
    if (before.isActive) throw new HttpError(409, "R4 must be OFF before scheduled-selector pulse");
    if (observedScheduling?.type !== "on-demand") {
      throw new HttpError(409, `R4 canonical on-demand schedule is not present: ${JSON.stringify(observedScheduling)}`);
    }
    let stop = null;
    let failure = null;
    try {
      await phase6SetScenarioActive(env, lease.scenario_id, true);
      try { await phase6RunScenario(env, lease.scenario_id); } catch (error) {
        if (!phase6RunAlreadyActiveError(error)) throw error;
      }
      const observed = await phase6WaitForOutputStatus(env, recordId, (record) => {
        const status = String(f(record, "Render_Status") || "");
        return ["Rendering", "Rendered", "Failed"].includes(status);
      }, 24000, 3000);
      if (!observed?.matched) throw new HttpError(502, `R4 scheduled selector did not advance Platform Output ${recordId} within 24 seconds`);
      const afterFields = observed?.record?.fields || {};
      return {
        action,
        lease,
        target_record_id: recordId,
        selector_eligible_count: eligible.length,
        selector_target_only: true,
        observed_status: String(afterFields.Render_Status || ""),
        remotion_job_id_present: Boolean(afterFields.Remotion_Job_ID),
        remotion_status_url_present: Boolean(afterFields.Remotion_Status_URL),
        scenario_was_active: before.isActive,
        schedule_preserved: true,
      };
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      try { stop = await phase6StopScenarioVerified(env, lease.scenario_id, 3); } catch (stopError) {
        if (!failure) failure = stopError instanceof Error ? stopError.message : String(stopError);
      }
      if (stop?.inactive !== true || failure) {
        try { await repairCloseLease(env, lease, "failed", { reason: "r4-scheduled-selector-pulse-failed", scenario_stopped: stop?.inactive === true, error: failure || "R4 did not verify inactive" }); } catch {}
      } else {
        try { await repairCloseLease(env, lease, "released", { reason: "r4-scheduled-selector-one-run-complete", scenario_stopped: true, selector_target_only: true, operations_used: lease.operations_used, runs_used: lease.runs_used }); } catch {}
      }
    }
  }

  if (action === "pulse_r4_exact_output") {
    if (lease.scenario_id !== 5556716) throw new HttpError(403, "pulse_r4_exact_output is limited to R4 scenario 5556716");
    const recordId = repairString(input.platform_output_record_id, "platform_output_record_id", 32);
    if (!lease.contract.allowed_platform_output_record_ids.includes(recordId)) {
      throw new HttpError(403, `Platform Output ${recordId} is outside this test_run_id allowlist`);
    }
    if (lease.contract.deny_fixture_record_ids.includes(recordId)) {
      throw new HttpError(403, `Platform Output ${recordId} is an explicit denial fixture`);
    }

    const target = await airtableFetch(env, "Platform Outputs", recordId);
    const fields = target?.fields || {};
    if (lease.contract.allow_public_publish !== true && fields.Do_Not_Publish !== true) {
      throw new HttpError(403, "R4 repair pulse requires Do_Not_Publish=true unless the lease explicitly allows publishing");
    }
    if (String(fields.Render_Status || "") !== "Ready for Render") throw new HttpError(409, "Target output is not Ready for Render");
    for (const required of ["Composition_ID", "Output_Filename", "Render_Clip_List_JSON", "Render_Total_Frames"]) {
      if (fields[required] === null || fields[required] === undefined || fields[required] === "" || fields[required] === 0) {
        throw new HttpError(409, `Target output is missing required R4 field ${required}`);
      }
    }
    const platformOutputId = String(fields.Output_ID ?? "").trim();
    if (!platformOutputId) throw new HttpError(409, "Target output is missing Output_ID");
    const attemptNumber = Number.isInteger(Number(input?.attempt_number)) && Number(input.attempt_number) > 0 ? Number(input.attempt_number) : 1;
    const intendedStage = repairString(input?.intended_stage || "R4", "intended_stage", 20).toUpperCase();
    if (intendedStage !== "R4") throw new HttpError(409, "R4 exact pulse requires intended_stage=R4");
    const idempotencyKey = repairString(
      input?.idempotency_key || `${lease.test_run_id}:R4:${recordId}:${attemptNumber}`,
      "idempotency_key",
      180,
    );
    const runInput = {
      test_run_id: lease.test_run_id,
      output_record_id: recordId,
      platform_output_id: platformOutputId,
      intended_stage: "R4",
      attempt_number: attemptNumber,
      idempotency_key: idempotencyKey,
    };

    await repairReserveBudget(env, lease, { operationCost: 8, runCost: 1, action });
    const before = await phase6ScenarioState(env, lease.scenario_id);
    const beforeJobId = String(fields.Remotion_Job_ID || "");
    const originalScheduling = { type: "indefinitely", interval: 900 };
    const observedScheduling = repairInspectorClone(before?.scenario?.scheduling || {});
    let schedulingTemporarilyChanged = false;
    let originalPulseInterface = null;
    let interfaceTemporarilyRequired = false;
    let failure = null;
    let stop = null;
    let exactTargetConsumed = false;
    let finalTarget = target;
    try {
      if (String(observedScheduling?.type || "") !== "on-demand") {
        await phase6MakeApiJson(env, `/scenarios/${lease.scenario_id}?confirmed=true`, {
          method: "PATCH",
          body: JSON.stringify({ scheduling: JSON.stringify({ type: "on-demand" }) }),
        });
        schedulingTemporarilyChanged = true;
      }
      const pulseInterfaceBody = await phase6MakeApiJson(env, `/scenarios/${lease.scenario_id}/interface`, { method: "GET" });
      const pulseInterface = pulseInterfaceBody?.interface || pulseInterfaceBody?.response?.interface || {};
      originalPulseInterface = {
        input: repairInspectorClone(Array.isArray(pulseInterface?.input) ? pulseInterface.input : []),
        output: repairInspectorClone(Array.isArray(pulseInterface?.output) ? pulseInterface.output : []),
      };
      const requiredPulseInputs = originalPulseInterface.input.map((item) => ({ ...item, required: true }));
      await phase6MakeApiJson(env, `/scenarios/${lease.scenario_id}/interface`, {
        method: "PATCH",
        body: JSON.stringify({ interface: { input: requiredPulseInputs, output: originalPulseInterface.output } }),
      });
      interfaceTemporarilyRequired = true;
      if (!before.isActive) await phase6SetScenarioActive(env, lease.scenario_id, true);
      const execution = await phase6RunScenario(env, lease.scenario_id, runInput);
      await new Promise((resolve) => setTimeout(resolve, 3000));
      const executionState = await phase6WaitForScenarioExecution(env, lease.scenario_id, execution.executionId, 30000, 5000);
      if (!executionState.done || !executionState.success) {
        const detail = JSON.stringify(executionState.details || {}).slice(0, 1600);
        throw new HttpError(502, `R4 Make execution ${execution.executionId} ended ${executionState.status}: ${detail}`);
      }
      for (let i = 0; i < 6; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        finalTarget = await airtableFetch(env, "Platform Outputs", recordId);
        const currentFields = finalTarget?.fields || {};
        const status = String(currentFields.Render_Status || "");
        const currentJobId = String(currentFields.Remotion_Job_ID || "");
        if (status !== "Ready for Render" || (currentJobId && currentJobId !== beforeJobId)) {
          exactTargetConsumed = true;
          break;
        }
      }
      if (!exactTargetConsumed) {
        const detail = JSON.stringify(executionState.details || {}).slice(0, 1600);
        throw new HttpError(504, `R4 exact input execution ${execution.executionId} did not advance the target; status=${executionState.status}; details=${detail}`);
      }
      return {
        action,
        lease,
        platform_output_record_id: recordId,
        platform_output_id: platformOutputId,
        intended_stage: "R4",
        attempt_number: attemptNumber,
        idempotency_key: idempotencyKey,
        execution_id: execution.executionId,
        exact_input_dispatched: true,
        exact_target_consumed: true,
        final_render_status: String(finalTarget?.fields?.Render_Status || ""),
        final_remotion_job_id_present: Boolean(finalTarget?.fields?.Remotion_Job_ID),
      };
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      try { stop = await phase6StopScenarioVerified(env, lease.scenario_id, 2); } catch (stopError) {
        if (!failure) failure = stopError instanceof Error ? stopError.message : String(stopError);
      }
      if (interfaceTemporarilyRequired && originalPulseInterface) {
        try {
          await phase6MakeApiJson(env, `/scenarios/${lease.scenario_id}/interface`, {
            method: "PATCH",
            body: JSON.stringify({ interface: originalPulseInterface }),
          });
        } catch (interfaceError) {
          if (!failure) failure = interfaceError instanceof Error ? interfaceError.message : String(interfaceError);
        }
      }
      {
        try {
          await phase6MakeApiJson(env, `/scenarios/${lease.scenario_id}?confirmed=true`, {
            method: "PATCH",
            body: JSON.stringify({ scheduling: JSON.stringify(originalScheduling) }),
          });
          const restored = await phase6ScenarioState(env, lease.scenario_id);
          if (JSON.stringify(restored?.scenario?.scheduling || {}) !== JSON.stringify(originalScheduling) || restored?.isActive) {
            throw new Error("R4 scheduling/OFF state did not verify after pulse");
          }
        } catch (scheduleError) {
          if (!failure) failure = scheduleError instanceof Error ? scheduleError.message : String(scheduleError);
        }
      }
      try { await repairClearR4LeaseToken(env, lease); } catch (cleanupError) {
        if (!failure) failure = cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      }
      if (stop?.inactive !== true || failure) {
        try { await repairCloseLease(env, lease, "failed", { reason: "r4-exact-pulse-failed", scenario_stopped: stop?.inactive === true, error: failure || "R4 did not verify inactive" }); } catch {}
      } else {
        try { await repairCloseLease(env, lease, "released", { reason: "r4-exact-one-run-complete", scenario_stopped: true, exact_input_dispatched: true, exact_target_consumed: exactTargetConsumed, operations_used: lease.operations_used, runs_used: lease.runs_used }); } catch {}
      }
    }
  }

  if (action === "pulse_admin_bridge") {
    if (lease.scenario_id !== 5893243) throw new HttpError(403, "pulse_admin_bridge is limited to MAKE-ADMIN-BRIDGE 5893243");
    const exactQueueRecordId = repairString(input.exact_make_admin_command_record_id, "exact_make_admin_command_record_id", 32);
    const pending = await listRecords(env, REPAIR_LEASE_TABLE_ID, {
      limit: 10,
      sortField: "Requested_At",
      sortDirection: "asc",
      filterFormula: '{Status}="Pending"',
    });
    if (pending.length !== 1 || pending[0]?.id !== exactQueueRecordId) {
      throw new HttpError(409, `MAKE-ADMIN-BRIDGE pulse requires exactly one Pending command and it must be ${exactQueueRecordId}`);
    }
    await repairReserveBudget(env, lease, { operationCost: 6, runCost: 1, action });
    const before = await phase6ScenarioState(env, lease.scenario_id);
    let execution = null;
    let stop = null;
    let failure = null;
    try {
      if (!before.isActive) await phase6SetScenarioActive(env, lease.scenario_id, true);
      execution = await phase6RunScenario(env, lease.scenario_id, null);
      return { action, lease, exact_make_admin_command_record_id: exactQueueRecordId, execution_id: execution.executionId, before: { isActive: before.isActive } };
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      try { stop = await phase6StopScenarioVerified(env, lease.scenario_id, 2); } catch (stopError) {
        if (!failure) failure = stopError instanceof Error ? stopError.message : String(stopError);
      }
      if (stop?.inactive !== true) {
        try { await repairCloseLease(env, lease, "failed", { reason: "pulse-finally-shutdown-failed", error: failure || "Scenario did not verify inactive" }); } catch {}
      } else if (!failure) {
        try { await repairCloseLease(env, lease, "released", { reason: "one-run-pulse-complete", scenario_stopped: true, operations_used: lease.operations_used, runs_used: lease.runs_used }); } catch {}
      }
    }
  }

  if (action === "state") {
    await repairReserveBudget(env, lease, { operationCost: 1, action });
    return { action, lease, scenario: await phase6ScenarioState(env, lease.scenario_id) };
  }

  if (action === "deactivate" || action === "release") {
    await repairReserveBudget(env, lease, { operationCost: 3, action });
    const before = await phase6ScenarioState(env, lease.scenario_id);
    if (before.isActive) await phase6SetScenarioActive(env, lease.scenario_id, false);
    const after = await phase6ScenarioState(env, lease.scenario_id);
    if (after.isActive) throw new HttpError(502, `Scenario ${lease.scenario_id} did not become inactive`);
    await repairCloseLease(env, lease, "released", { reason: action, scenario_stopped: true, operations_used: lease.operations_used, runs_used: lease.runs_used });
    return { action, lease: { ...lease, status: "released" }, before: { isActive: before.isActive }, after: { isActive: after.isActive } };
  }

  throw new HttpError(400, `Unsupported repair control action: ${action}`);
}

/*__STUDIO_WORKER_END:repairControlAction__*/

export async function repairSha256Hex(value) {
  const bytes = new TextEncoder().encode(String(value || ""));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/*__STUDIO_WORKER_END:repairSha256Hex__*/

export function repairMakeAdminFindModule19(blueprint) {
  const matches = [];
  const walk = (flow) => {
    for (const node of Array.isArray(flow) ? flow : []) {
      if (Number(node?.id) === 19) matches.push(node);
      for (const route of Array.isArray(node?.routes) ? node.routes : []) walk(route?.flow);
    }
  };
  walk(blueprint?.flow);
  if (matches.length !== 1) throw new HttpError(409, `Expected exactly one MAKE-ADMIN module 19; found ${matches.length}`);
  const module = matches[0];
  if (module?.module !== "airtable:ActionUpdateRecords") throw new HttpError(409, "MAKE-ADMIN module 19 type changed unexpectedly");
  if (module?.metadata?.designer?.name !== "19 - Record GET_BLUEPRINT Result") throw new HttpError(409, "MAKE-ADMIN module 19 name changed unexpectedly");
  return module;
}
/*__STUDIO_WORKER_END:repairMakeAdminFindModule19__*/

export async function repairMakeAdminModule19(env) {
  const scenarioId = 5893243;
  const expectedScenarioName = "MAKE-ADMIN-BRIDGE v1.3 - Airtable Controlled Make API - Direct Webhook Runner";
  const resultField = "fldduyTQgkdN6E1wI";
  const errorField = "fld6x1xtUD3CxmXdv";
  const oldResult = "{{18.data}}";
  const oldError = '{{if(18.statusCode >= 200; if(18.statusCode < 300; ""; 18.data); 18.data)}}';
  const newResult = '{"blueprint_omitted":true,"scenario_id":"{{1.Scenario_ID}}","http_status":"{{18.statusCode}}"}';
  const newError = '{{if(18.statusCode >= 200; if(18.statusCode < 300; ""; "GET_BLUEPRINT failed; response body omitted"); "GET_BLUEPRINT failed; response body omitted")}}';

  const stateBefore = await phase6ScenarioState(env, scenarioId);
  if (stateBefore?.isActive) throw new HttpError(409, "MAKE-ADMIN-BRIDGE must be OFF before module 19 repair");
  if (String(stateBefore?.scenario?.name || "") !== expectedScenarioName) throw new HttpError(409, "MAKE-ADMIN-BRIDGE scenario name changed unexpectedly");

  const live = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/blueprint?draft=false`, { method: "GET" });
  const liveBlueprint = live?.response?.blueprint || live?.blueprint;
  if (!liveBlueprint || typeof liveBlueprint !== "object") throw new HttpError(502, "Make blueprint response did not contain a blueprint object");
  const original = JSON.parse(JSON.stringify(liveBlueprint));
  const patched = JSON.parse(JSON.stringify(liveBlueprint));
  const module = repairMakeAdminFindModule19(patched);
  const record = module?.mapper?.record || {};

  if (record[resultField] === newResult && record[errorField] === newError) {
    const stateAlready = await phase6ScenarioState(env, scenarioId);
    if (stateAlready?.isActive) throw new HttpError(409, "MAKE-ADMIN-BRIDGE became active during idempotent verification");
    return {
      scenario_id: scenarioId,
      scenario_name: expectedScenarioName,
      module_id: 19,
      already_repaired: true,
      scenario_off_before: true,
      scenario_off_after: true,
      full_blueprint_omitted: true,
      blueprint_sha256: await repairSha256Hex(JSON.stringify(liveBlueprint)),
    };
  }

  if (record[resultField] !== oldResult) throw new HttpError(409, "MAKE-ADMIN module 19 Result_JSON mapping no longer matches the expected unsafe baseline");
  if (record[errorField] !== oldError) throw new HttpError(409, "MAKE-ADMIN module 19 Error_Message mapping no longer matches the expected unsafe baseline");
  record[resultField] = newResult;
  record[errorField] = newError;

  const reverted = JSON.parse(JSON.stringify(patched));
  const revertedRecord = repairMakeAdminFindModule19(reverted)?.mapper?.record || {};
  revertedRecord[resultField] = oldResult;
  revertedRecord[errorField] = oldError;
  if (JSON.stringify(reverted) !== JSON.stringify(original)) throw new HttpError(500, "Module 19 patch construction changed more than the two approved mappings");

  const originalSha = await repairSha256Hex(JSON.stringify(original));
  const patchedSha = await repairSha256Hex(JSON.stringify(patched));
  let applied = false;
  try {
    await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, {
      method: "PATCH",
      body: JSON.stringify({ blueprint: JSON.stringify(patched) }),
    });
    applied = true;
    const after = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/blueprint?draft=false`, { method: "GET" });
    const actual = after?.response?.blueprint || after?.blueprint;
    if (!actual || JSON.stringify(actual) !== JSON.stringify(patched)) throw new HttpError(502, "Post-write MAKE-ADMIN blueprint does not exactly match the intended module 19 patch");
    const actualRecord = repairMakeAdminFindModule19(actual)?.mapper?.record || {};
    if (actualRecord[resultField] !== newResult || actualRecord[errorField] !== newError) throw new HttpError(502, "MAKE-ADMIN module 19 bounded mappings did not verify");
    const stateAfter = await phase6ScenarioState(env, scenarioId);
    if (stateAfter?.isActive) throw new HttpError(409, "MAKE-ADMIN-BRIDGE became active during module 19 repair");
    return {
      scenario_id: scenarioId,
      scenario_name: expectedScenarioName,
      module_id: 19,
      changed_mapper_fields: [resultField, errorField],
      scenario_off_before: true,
      scenario_off_after: true,
      exact_postwrite_verification: true,
      full_blueprint_omitted: true,
      original_sha256: originalSha,
      patched_sha256: patchedSha,
    };
  } catch (error) {
    if (applied) {
      try {
        await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, {
          method: "PATCH",
          body: JSON.stringify({ blueprint: JSON.stringify(original) }),
        });
        const rolled = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/blueprint?draft=false`, { method: "GET" });
        const rolledBlueprint = rolled?.response?.blueprint || rolled?.blueprint;
        const rolledState = await phase6ScenarioState(env, scenarioId);
        if (!rolledBlueprint || JSON.stringify(rolledBlueprint) !== JSON.stringify(original) || rolledState?.isActive) {
          throw new Error("rollback verification failed");
        }
      } catch (rollbackError) {
        throw new HttpError(500, `MAKE-ADMIN module 19 repair failed and rollback could not be verified: ${rollbackError instanceof Error ? rollbackError.message : String(rollbackError)}`);
      }
    }
    throw error;
  }
}

/*__STUDIO_WORKER_END:repairMakeAdminModule19__*/

export function repairInspectorClone(value, depth = 0) {
  if (depth > 10) return "[depth-limit]";
  if (value == null || typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "string") return value.length > 4000 ? `${value.slice(0, 4000)}...[truncated:${value.length}]` : value;
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => repairInspectorClone(item, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      if (/token|secret|password|authorization|api[_-]?key/i.test(key)) {
        out[key] = "[redacted]";
      } else {
        out[key] = repairInspectorClone(child, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

/*__STUDIO_WORKER_END:repairInspectorClone__*/

export function repairProbeModuleIndex(blueprint) {
  const found = [];
  const walk = (flow, routePath = []) => {
    for (const node of Array.isArray(flow) ? flow : []) {
      found.push({
        id: Number(node?.id || 0),
        module: String(node?.module || ''),
        version: node?.version ?? null,
        name: String(node?.metadata?.designer?.name || ''),
        parameters: repairInspectorClone(node?.parameters || {}),
        mapper: repairInspectorClone(node?.mapper || {}),
        route_path: routePath,
      });
      const routes = Array.isArray(node?.routes) ? node.routes : [];
      routes.forEach((route, index) => walk(route?.flow, [...routePath, { parent_module_id: node?.id, route_index: index }]));
    }
  };
  walk(blueprint?.flow);
  return found;
}
/*__STUDIO_WORKER_END:repairProbeModuleIndex__*/

export async function repairProbeMakeStartScenarioSchema(env) {
  const anchorState = await phase6ScenarioState(env, 5556716);
  const teamId = Number(anchorState?.scenario?.teamId || anchorState?.scenario?.team?.id || 0);
  if (!Number.isInteger(teamId) || teamId <= 0) throw new HttpError(502, 'Make scenario metadata did not expose a usable teamId');

  const evidence = {
    team_id: teamId,
    template_catalog: { attempted: true, accessible: false, templates_scanned: 0, scenario_service_modules: [], error: null },
    scratch: { created: false, deleted: false, scenario_id: null, interface_set: false, scheduling_type: 'on-demand', modules_after_interface: [] },
  };

  try {
    const list = await phase6MakeApiJson(
      env,
      '/templates/public?usedApps%5B%5D=scenario-service&pg%5Blimit%5D=20&pg%5Boffset%5D=0',
      { method: 'GET' },
    );
    const templates = list?.templatesPublic || list?.response?.templatesPublic || [];
    if (Array.isArray(templates)) {
      evidence.template_catalog.accessible = true;
      const moduleMap = new Map();
      for (const template of templates.slice(0, 20)) {
        const templateUrl = String(template?.url || '');
        if (!templateUrl) continue;
        try {
          const bpBody = await phase6MakeApiJson(env, `/templates/public/${encodeURIComponent(templateUrl)}/blueprint`, { method: 'GET' });
          const bp = bpBody?.blueprint || bpBody?.response?.blueprint;
          if (!bp || typeof bp !== 'object') continue;
          evidence.template_catalog.templates_scanned += 1;
          for (const mod of repairProbeModuleIndex(bp)) {
            if (!/scenario/i.test(mod.module) && !/scenario/i.test(mod.name)) continue;
            const key = `${mod.module}|${mod.version}|${mod.name}`;
            if (!moduleMap.has(key)) moduleMap.set(key, mod);
          }
        } catch {}
      }
      evidence.template_catalog.scenario_service_modules = [...moduleMap.values()].slice(0, 40);
    }
  } catch (error) {
    evidence.template_catalog.error = error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300);
  }

  const scratchName = `REPAIR-SCRATCH-START-SCENARIO-PROBE-${Date.now()}`;
  const scratchBlueprint = {
    name: scratchName,
    flow: [],
    metadata: {
      version: 1,
      scenario: {
        roundtrips: 1,
        maxErrors: 3,
        autoCommit: true,
        autoCommitTriggerLast: true,
        sequential: false,
        confidential: false,
        dataloss: false,
        dlq: false,
        freshVariables: false,
      },
      designer: { orphans: [] },
    },
  };

  let scratchId = null;
  try {
    const created = await phase6MakeApiJson(env, '/scenarios?confirmed=true', {
      method: 'POST',
      body: JSON.stringify({
        blueprint: JSON.stringify(scratchBlueprint),
        teamId,
        scheduling: JSON.stringify({ type: 'on-demand' }),
      }),
    });
    scratchId = Number(created?.scenario?.id || created?.response?.scenario?.id || 0);
    if (!Number.isInteger(scratchId) || scratchId <= 0) throw new HttpError(502, 'Make scratch scenario creation did not return an id');
    evidence.scratch.created = true;
    evidence.scratch.scenario_id = scratchId;

    const iface = await phase6MakeApiJson(env, `/scenarios/${scratchId}/interface`, {
      method: 'PATCH',
      body: JSON.stringify({
        interface: {
          input: [{ name: 'output_record_id', type: 'text', default: null, required: true, multiline: false }],
          output: [],
        },
      }),
    });
    const ifaceObj = iface?.interface || iface?.response?.interface || {};
    evidence.scratch.interface_set = Array.isArray(ifaceObj?.input) && ifaceObj.input.some((item) => item?.name === 'output_record_id');

    const after = await phase6MakeApiJson(env, `/scenarios/${scratchId}/blueprint?draft=false`, { method: 'GET' });
    const bp = after?.response?.blueprint || after?.blueprint;
    evidence.scratch.modules_after_interface = repairProbeModuleIndex(bp || {}).slice(0, 20);
  } finally {
    if (Number.isInteger(scratchId) && scratchId > 0) {
      try {
        await phase6MakeApiJson(env, `/scenarios/${scratchId}`, { method: 'DELETE' });
        evidence.scratch.deleted = true;
      } catch (error) {
        evidence.scratch.delete_error = error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300);
      }
    }
  }

  if (evidence.scratch.created && !evidence.scratch.deleted) throw new HttpError(500, 'Disposable Make scratch scenario could not be verified deleted');
  return evidence;
}
/*__STUDIO_WORKER_END:repairProbeMakeStartScenarioSchema__*/

export async function repairListMakeScenariosCompact(env) {
  const anchorScenarioId = 5556716;
  const anchorState = await phase6ScenarioState(env, anchorScenarioId);
  const teamId = Number(anchorState?.scenario?.teamId || anchorState?.scenario?.team?.id || 0);
  if (!Number.isInteger(teamId) || teamId <= 0) throw new HttpError(502, 'Make scenario metadata did not expose a usable teamId');

  const body = await phase6MakeApiJson(
    env,
    `/scenarios?teamId=${teamId}&pg%5Blimit%5D=100&pg%5Boffset%5D=0&pg%5BsortBy%5D=id&pg%5BsortDir%5D=desc`,
    { method: 'GET' },
  );
  const scenarios = body?.scenarios || body?.response?.scenarios || [];
  if (!Array.isArray(scenarios)) throw new HttpError(502, 'Make list scenarios response did not contain scenarios');
  const compact = scenarios.slice(0, 100).map((scenario) => ({
    id: Number(scenario?.id || 0),
    name: String(scenario?.name || ''),
    is_active: scenario?.isActive === true,
    scheduling_type: String(scenario?.scheduling?.type || ''),
    hook_id_present: scenario?.hookId != null,
    type: String(scenario?.type || ''),
  }));
  const onDemand = compact.filter((scenario) => scenario.scheduling_type === 'on-demand').slice(0, 30);
  const inputDetails = [];
  for (const scenario of onDemand) {
    try {
      const ifaceBody = await phase6MakeApiJson(env, `/scenarios/${scenario.id}/interface`, { method: 'GET' });
      const iface = ifaceBody?.interface || ifaceBody?.response?.interface || {};
      const input = Array.isArray(iface?.input) ? iface.input : [];
      inputDetails.push({
        id: scenario.id,
        name: scenario.name,
        is_active: scenario.is_active,
        input_count: input.length,
        inputs: input.slice(0, 20).map((item) => ({
          name: String(item?.name || ''),
          type: String(item?.type || ''),
          required: item?.required === true,
        })),
      });
    } catch (error) {
      inputDetails.push({
        id: scenario.id,
        name: scenario.name,
        is_active: scenario.is_active,
        input_count: null,
        inputs: [],
        interface_error: error instanceof Error ? error.message.slice(0, 240) : String(error).slice(0, 240),
      });
    }
  }
  return {
    team_id: teamId,
    returned_count: compact.length,
    page_limit: 100,
    scenarios: compact,
    on_demand_with_interfaces: inputDetails,
  };
}
/*__STUDIO_WORKER_END:repairListMakeScenariosCompact__*/

export async function repairInspectMakeScenarioModules(env, scenarioId, requestedIds) {
  const id = Number(scenarioId);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "scenario_id must be a positive integer");
  const wanted = new Set((Array.isArray(requestedIds) ? requestedIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0));
  if (wanted.size > 20) throw new HttpError(400, "At most 20 module_ids may be inspected");
  const state = await phase6ScenarioState(env, id);
  const live = await phase6MakeApiJson(env, `/scenarios/${id}/blueprint?draft=false`, { method: "GET" });
  const blueprint = live?.response?.blueprint || live?.blueprint;
  if (!blueprint || typeof blueprint !== "object") throw new HttpError(502, "Make blueprint response did not contain a blueprint object");
  const found = [];
  const walk = (flow, routePath = []) => {
    for (const node of Array.isArray(flow) ? flow : []) {
      const nodeId = Number(node?.id);
      if (!wanted.size || wanted.has(nodeId)) {
        found.push({
          route_path: routePath,
          module: repairInspectorClone({
            id: node?.id,
            module: node?.module,
            version: node?.version,
            parameters: node?.parameters,
            mapper: node?.mapper,
            metadata: node?.metadata,
          }),
        });
      }
      const routes = Array.isArray(node?.routes) ? node.routes : [];
      routes.forEach((route, index) => walk(route?.flow, [...routePath, { parent_module_id: node?.id, route_index: index, filter: repairInspectorClone(route?.filter || null) }]));
    }
  };
  walk(blueprint?.flow);
  if (wanted.size) {
    const foundIds = new Set(found.map((x) => Number(x?.module?.id)));
    const missing = [...wanted].filter((x) => !foundIds.has(x));
    if (missing.length) throw new HttpError(404, `Requested Make module(s) not found: ${missing.join(",")}`);
  }
  return {
    scenario_id: id,
    scenario_name: String(state?.scenario?.name || ""),
    scenario_active: Boolean(state?.isActive),
    module_count_returned: found.length,
    modules: found,
  };
}

/*__STUDIO_WORKER_END:repairInspectMakeScenarioModules__*/

export function repairR4FindModule(blueprint, moduleId) {
  const matches = [];
  const walk = (flow) => {
    for (const node of Array.isArray(flow) ? flow : []) {
      if (Number(node?.id) === Number(moduleId)) matches.push(node);
      for (const route of Array.isArray(node?.routes) ? node.routes : []) walk(route?.flow);
    }
  };
  walk(blueprint?.flow);
  if (matches.length !== 1) throw new HttpError(409, `Expected exactly one R4 module ${moduleId}; found ${matches.length}`);
  return matches[0];
}
/*__STUDIO_WORKER_END:repairR4FindModule__*/

export function repairR4ModuleMap(blueprint) {
  const map = new Map();
  const walk = (flow) => {
    for (const node of Array.isArray(flow) ? flow : []) {
      const id = Number(node?.id);
      if (!Number.isInteger(id) || map.has(id)) throw new HttpError(409, `R4 blueprint contains an invalid or duplicate module id: ${node?.id}`);
      map.set(id, node);
      for (const route of Array.isArray(node?.routes) ? node.routes : []) walk(route?.flow);
    }
  };
  walk(blueprint?.flow);
  return map;
}
/*__STUDIO_WORKER_END:repairR4ModuleMap__*/

export async function repairR4TokenSelector(env) {
  const scenarioId = 5556716;
  const expectedNamePrefix = 'R4 - Start Remotion Render';
  const tokenFieldId = 'fld8BooS423HQr3KS';
  const broadFormula = 'AND({Render_Status}="Ready for Render",{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",{Render_Total_Frames}>0)';
  const exactFormula = 'AND({Studio_Render_Request_ID}!="",{Render_Status}="Ready for Render",{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",{Render_Total_Frames}>0)';

  const stateBefore = await phase6ScenarioState(env, scenarioId);
  if (stateBefore?.isActive) throw new HttpError(409, 'R4 must be OFF before token-selector repair');
  const scenarioName = String(stateBefore?.scenario?.name || '');
  if (!scenarioName.startsWith(expectedNamePrefix)) throw new HttpError(409, `R4 scenario name changed unexpectedly: ${scenarioName}`);

  const live = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/blueprint?draft=false`, { method: 'GET' });
  const liveBlueprint = live?.response?.blueprint || live?.blueprint;
  if (!liveBlueprint || typeof liveBlueprint !== 'object') throw new HttpError(502, 'R4 live blueprint response did not contain a blueprint object');
  const original = JSON.parse(JSON.stringify(liveBlueprint));
  const originalMap = repairR4ModuleMap(original);
  const module1 = originalMap.get(1);
  const module2 = originalMap.get(2);
  if (module1?.module !== 'airtable:ActionSearchRecords' || String(module1?.mapper?.maxRecords || '') !== '1') throw new HttpError(409, 'R4 module 1 no longer matches the approved SearchRecords baseline');
  if (module2?.module !== 'airtable:ActionUpdateRecords' || module2?.mapper?.id !== '{{1.id}}') throw new HttpError(409, 'R4 module 2 no longer consumes module 1 by record id');

  const currentFormula = String(module1?.mapper?.formula || '');
  const currentClear = module2?.mapper?.record?.[tokenFieldId] === '';
  if (currentFormula === exactFormula && currentClear) {
    return { scenario_id: scenarioId, scenario_name: scenarioName, already_repaired: true, changed_modules: [1,2], scenario_off_before: true, scenario_off_after: true };
  }
  if (currentFormula !== broadFormula) throw new HttpError(409, 'R4 module 1 selector no longer matches the approved broad-selector baseline');

  const patched = JSON.parse(JSON.stringify(original));
  const patchedMap = repairR4ModuleMap(patched);
  const p1 = patchedMap.get(1);
  const p2 = patchedMap.get(2);
  p1.mapper.formula = exactFormula;
  p1.metadata = p1.metadata || {};
  p1.metadata.designer = p1.metadata.designer || {};
  p1.metadata.designer.name = 'Find Exact Tokened Platform Output Ready for Render - Rerender Safe';
  p2.mapper.record = p2.mapper.record || {};
  p2.mapper.record[tokenFieldId] = '';

  if (patchedMap.size !== originalMap.size) throw new HttpError(500, 'R4 token-selector repair changed module count');
  for (const [id, module] of originalMap) {
    if (id === 1 || id === 2) continue;
    if (JSON.stringify(module) !== JSON.stringify(patchedMap.get(id))) throw new HttpError(500, `R4 token-selector repair changed unrelated module ${id}`);
  }
  const originalTop = JSON.parse(JSON.stringify(original)); delete originalTop.flow;
  const patchedTop = JSON.parse(JSON.stringify(patched)); delete patchedTop.flow;
  if (JSON.stringify(originalTop) !== JSON.stringify(patchedTop)) throw new HttpError(500, 'R4 token-selector repair changed unrelated blueprint metadata');

  let applied = false;
  try {
    await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, { method: 'PATCH', body: JSON.stringify({ blueprint: JSON.stringify(patched) }) });
    applied = true;
    const after = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/blueprint?draft=false`, { method: 'GET' });
    const actual = after?.response?.blueprint || after?.blueprint;
    const actualMap = repairR4ModuleMap(actual);
    const a1 = actualMap.get(1), a2 = actualMap.get(2);
    if (String(a1?.mapper?.formula || '') !== exactFormula || a2?.mapper?.record?.[tokenFieldId] !== '') throw new HttpError(502, 'R4 exact token selector did not verify after write');
    if (actualMap.size !== originalMap.size) throw new HttpError(502, 'R4 post-write module count changed');
    for (const [id, module] of originalMap) {
      if (id === 1 || id === 2) continue;
      if (JSON.stringify(module) !== JSON.stringify(actualMap.get(id))) throw new HttpError(502, `R4 post-write verification found unrelated module change ${id}`);
    }
    const stateAfter = await phase6ScenarioState(env, scenarioId);
    if (stateAfter?.isActive) throw new HttpError(409, 'R4 became active during token-selector repair');
    return { scenario_id: scenarioId, scenario_name: scenarioName, changed_modules: [1,2], preserved_module_count: originalMap.size - 2, exact_formula: true, module2_clears_token: true, scenario_off_before: true, scenario_off_after: true, exact_postwrite_verification: true };
  } catch (error) {
    if (applied) {
      await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, { method: 'PATCH', body: JSON.stringify({ blueprint: JSON.stringify(original) }) });
      const rolled = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/blueprint?draft=false`, { method: 'GET' });
      const rolledBlueprint = rolled?.response?.blueprint || rolled?.blueprint;
      const rolledState = await phase6ScenarioState(env, scenarioId);
      if (!rolledBlueprint || JSON.stringify(rolledBlueprint) !== JSON.stringify(original) || rolledState?.isActive) throw new HttpError(500, 'R4 token-selector repair failed and rollback could not be verified');
    }
    throw error;
  }
}
/*__STUDIO_WORKER_END:repairR4TokenSelector__*/

export async function repairR4ExactOutputEntry(env) {
  const scenarioId = 5556716;
  const expectedNamePrefix = 'R4 - Start Remotion Render';
  const outputTableId = 'tblrlPeboBthkplH0';
  const outputBaseId = 'appe33zkZn35yirTL';
  const expectedFormula = 'AND({Render_Status}="Ready for Render",{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",{Render_Total_Frames}>0)';
  const exactRecordExpression = '{{var.input.output_record_id}}';
  const legacyNullRecordExpression = '{{input.output_record_id}}';
  const requiredInputs = [
    { name: 'test_run_id', type: 'text', default: null, required: false, multiline: false },
    { name: 'output_record_id', type: 'text', default: null, required: false, multiline: false },
    { name: 'platform_output_id', type: 'text', default: null, required: false, multiline: false },
    { name: 'intended_stage', type: 'text', default: 'R4', required: false, multiline: false },
    { name: 'attempt_number', type: 'number', default: 1, required: false },
    { name: 'idempotency_key', type: 'text', default: null, required: false, multiline: false },
  ];

  const canonicalScheduling = { type: 'indefinitely', interval: 900 };
  let stateBefore = await phase6ScenarioState(env, scenarioId);
  if (stateBefore?.isActive) throw new HttpError(409, 'R4 must be OFF before exact-output entrance repair');
  let schedulingRestored = false;
  if (JSON.stringify(stateBefore?.scenario?.scheduling || {}) !== JSON.stringify(canonicalScheduling)) {
    await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, {
      method: 'PATCH',
      body: JSON.stringify({ scheduling: JSON.stringify(canonicalScheduling) }),
    });
    stateBefore = await phase6ScenarioState(env, scenarioId);
    if (stateBefore?.isActive || JSON.stringify(stateBefore?.scenario?.scheduling || {}) !== JSON.stringify(canonicalScheduling)) {
      throw new HttpError(502, 'R4 canonical scheduling restore did not verify');
    }
    schedulingRestored = true;
  }
  const scenarioName = String(stateBefore?.scenario?.name || '');
  if (!scenarioName.startsWith(expectedNamePrefix)) throw new HttpError(409, `R4 scenario name changed unexpectedly: ${scenarioName}`);

  const live = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/blueprint?draft=false`, { method: 'GET' });
  const liveBlueprint = live?.response?.blueprint || live?.blueprint;
  if (!liveBlueprint || typeof liveBlueprint !== 'object') throw new HttpError(502, 'R4 live blueprint response did not contain a blueprint object');
  const interfaceBody = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/interface`, { method: 'GET' });
  const liveInterface = interfaceBody?.interface || interfaceBody?.response?.interface || {};
  const originalInterface = {
    input: Array.isArray(liveInterface?.input) ? repairInspectorClone(liveInterface.input) : [],
    output: Array.isArray(liveInterface?.output) ? repairInspectorClone(liveInterface.output) : [],
  };

  const existingMap = repairR4ModuleMap(liveBlueprint);
  const existing1 = existingMap.get(1);
  if (!existing1) throw new HttpError(409, 'R4 module 1 is missing');
  const hasExactInterface = requiredInputs.every((required) =>
    originalInterface.input.some((actual) => actual?.name === required.name && actual?.type === required.type && actual?.required === false)
  );
  if (existing1?.module === 'airtable:ActionGetRecord' && existing1?.mapper?.id === exactRecordExpression && hasExactInterface) {
    const stateAlready = await phase6ScenarioState(env, scenarioId);
    if (stateAlready?.isActive) throw new HttpError(409, 'R4 became active during idempotent exact-entry verification');
    return {
      scenario_id: scenarioId,
      scenario_name: scenarioName,
      already_repaired: true,
      changed_modules: [1],
      interface_inputs: requiredInputs.map((item) => item.name),
      exact_record_expression: exactRecordExpression,
      preserved_module_count: existingMap.size - 1,
      scenario_off_before: true,
      scenario_off_after: true,
      no_webhook_required: true,
      make_interface_inputs_optional: true,
      invocation_contract_enforced_by_worker: true,
      scheduling_restored: schedulingRestored,
    };
  }

  const migratingLegacyNullInput =
    existing1?.module === 'airtable:ActionGetRecord' &&
    existing1?.mapper?.id === legacyNullRecordExpression &&
    existing1?.mapper?.base === outputBaseId &&
    existing1?.mapper?.table === outputTableId &&
    String(existing1?.metadata?.designer?.name || '') === '1 - Get Exact Platform Output';
  if (!migratingLegacyNullInput) {
    // ITEM7_R4_EXACT_ENTRY_DRIFT_V8: a later Test Mode hardening pass reintroduced
    // SearchRecords while retaining the exact-entry module label. Accept only that
    // known one-record drift (or the original approved broad selector) so the
    // existing exact-entry migration can restore GetRecord without touching Modules 2+.
    if (existing1?.module !== 'airtable:ActionSearchRecords') throw new HttpError(409, `R4 module 1 type changed unexpectedly: ${existing1?.module}`);
    const liveName = String(existing1?.metadata?.designer?.name || '');
    const approvedNames = new Set([
      'Find One Platform Output Ready for Render - Rerender Safe - Cache Concurrency Guard',
      '1 - Get Exact Platform Output',
    ]);
    if (!approvedNames.has(liveName)) throw new HttpError(409, `R4 module 1 name changed unexpectedly: ${liveName}`);
    const testModeGuardedFormula = `AND({Test_Run_ID}=BLANK(),${expectedFormula})`;
    const liveFormula = String(existing1?.mapper?.formula || '');
    if (![expectedFormula, testModeGuardedFormula].includes(liveFormula) || String(existing1?.mapper?.maxRecords || '') !== '1') {
      throw new HttpError(409, 'R4 module 1 selector no longer matches an approved exact-entry migration baseline');
    }
  }
  const module2 = existingMap.get(2);
  if (module2?.module !== 'airtable:ActionUpdateRecords' || module2?.mapper?.id !== '{{1.id}}') {
    throw new HttpError(409, 'R4 module 2 no longer consumes module 1 by exact record id');
  }

  const original = JSON.parse(JSON.stringify(liveBlueprint));
  const patched = JSON.parse(JSON.stringify(liveBlueprint));
  const exactRecord = repairR4FindModule(patched, 1);
  const originalX = Number(exactRecord?.metadata?.designer?.x || 0);
  const originalY = Number(exactRecord?.metadata?.designer?.y || 0);
  exactRecord.module = 'airtable:ActionGetRecord';
  exactRecord.mapper = { id: exactRecordExpression, base: outputBaseId, table: outputTableId, useColumnId: false };
  exactRecord.metadata = { designer: { x: originalX, y: originalY, name: '1 - Get Exact Platform Output' } };

  const patchedMap = repairR4ModuleMap(patched);
  const originalMap = repairR4ModuleMap(original);
  if (patchedMap.size !== originalMap.size) throw new HttpError(500, 'R4 exact-entry patch changed the module count');
  for (const [id, module] of originalMap) {
    if (id === 1) continue;
    if (JSON.stringify(module) !== JSON.stringify(patchedMap.get(id))) throw new HttpError(500, `R4 exact-entry patch changed unrelated module ${id}`);
  }
  const originalTop = JSON.parse(JSON.stringify(original)); delete originalTop.flow;
  const patchedTop = JSON.parse(JSON.stringify(patched)); delete patchedTop.flow;
  if (JSON.stringify(originalTop) !== JSON.stringify(patchedTop)) throw new HttpError(500, 'R4 exact-entry patch changed unrelated blueprint metadata');

  const patchedInterface = { input: requiredInputs, output: originalInterface.output };
  let blueprintApplied = false;
  let interfaceApplied = false;
  try {
    await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, {
      method: 'PATCH',
      body: JSON.stringify({ blueprint: JSON.stringify(patched) }),
    });
    blueprintApplied = true;
    await phase6MakeApiJson(env, `/scenarios/${scenarioId}/interface`, {
      method: 'PATCH',
      body: JSON.stringify({ interface: patchedInterface }),
    });
    interfaceApplied = true;

    const after = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/blueprint?draft=false`, { method: 'GET' });
    const actual = after?.response?.blueprint || after?.blueprint;
    if (!actual || typeof actual !== 'object') throw new HttpError(502, 'R4 post-write blueprint could not be read');
    const actualMap = repairR4ModuleMap(actual);
    const actual1 = actualMap.get(1);
    if (actual1?.module !== 'airtable:ActionGetRecord' || actual1?.mapper?.id !== exactRecordExpression || actual1?.mapper?.base !== outputBaseId || actual1?.mapper?.table !== outputTableId) {
      throw new HttpError(502, 'R4 exact GetRecord module did not verify');
    }
    if (actualMap.size !== originalMap.size) throw new HttpError(502, 'R4 post-write module count changed unexpectedly');
    for (const [id, module] of originalMap) {
      if (id === 1) continue;
      if (JSON.stringify(module) !== JSON.stringify(actualMap.get(id))) throw new HttpError(502, `R4 post-write verification found unrelated module change ${id}`);
    }
    const afterInterfaceBody = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/interface`, { method: 'GET' });
    const actualInterface = afterInterfaceBody?.interface || afterInterfaceBody?.response?.interface || {};
    const actualInputs = Array.isArray(actualInterface?.input) ? actualInterface.input : [];
    if (!requiredInputs.every((required) => actualInputs.some((actualInput) => actualInput?.name === required.name && actualInput?.type === required.type && actualInput?.required === false))) {
      throw new HttpError(502, 'R4 exact input interface did not verify');
    }
    const stateAfter = await phase6ScenarioState(env, scenarioId);
    if (stateAfter?.isActive) throw new HttpError(409, 'R4 became active during exact-output entrance repair');
    return {
      scenario_id: scenarioId,
      scenario_name: scenarioName,
      changed_modules: [1],
      interface_inputs: requiredInputs.map((item) => item.name),
      exact_record_expression: exactRecordExpression,
      preserved_module_count: originalMap.size - 1,
      scenario_off_before: true,
      scenario_off_after: true,
      exact_postwrite_verification: true,
      no_webhook_required: true,
      make_interface_inputs_optional: true,
      invocation_contract_enforced_by_worker: true,
    };
  } catch (error) {
    let rollbackError = null;
    try {
      if (blueprintApplied) {
        await phase6MakeApiJson(env, `/scenarios/${scenarioId}?confirmed=true`, {
          method: 'PATCH',
          body: JSON.stringify({ blueprint: JSON.stringify(original) }),
        });
      }
      if (interfaceApplied || blueprintApplied) {
        await phase6MakeApiJson(env, `/scenarios/${scenarioId}/interface`, {
          method: 'PATCH',
          body: JSON.stringify({ interface: originalInterface }),
        });
      }
      const rolled = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/blueprint?draft=false`, { method: 'GET' });
      const rolledBlueprint = rolled?.response?.blueprint || rolled?.blueprint;
      const rolledInterfaceBody = await phase6MakeApiJson(env, `/scenarios/${scenarioId}/interface`, { method: 'GET' });
      const rolledInterface = rolledInterfaceBody?.interface || rolledInterfaceBody?.response?.interface || {};
      const rolledState = await phase6ScenarioState(env, scenarioId);
      const interfaceMatches = JSON.stringify({
        input: Array.isArray(rolledInterface?.input) ? rolledInterface.input : [],
        output: Array.isArray(rolledInterface?.output) ? rolledInterface.output : [],
      }) === JSON.stringify(originalInterface);
      if (!rolledBlueprint || JSON.stringify(rolledBlueprint) !== JSON.stringify(original) || !interfaceMatches || rolledState?.isActive) {
        throw new Error('R4 blueprint/interface rollback verification failed');
      }
    } catch (rollbackFailure) {
      rollbackError = rollbackFailure instanceof Error ? rollbackFailure.message : String(rollbackFailure);
    }
    if (rollbackError) throw new HttpError(500, `R4 exact-entry repair failed and rollback could not be verified: ${rollbackError}`);
    throw error;
  }
}

/*__STUDIO_WORKER_END:repairR4ExactOutputEntry__*/

export async function repairInspectMakeBlueprintHistory(env, scenarioId, moduleId) {
  const id = Number(scenarioId);
  const targetModuleId = Number(moduleId || 900);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "scenario_id must be a positive integer");
  if (!Number.isInteger(targetModuleId) || targetModuleId <= 0) throw new HttpError(400, "module_id must be a positive integer");

  const rawVersions = await phase6MakeApiJson(env, `/scenarios/${id}/blueprints`, { method: "GET" });
  const rawCandidates = rawVersions?.response?.scenariosBlueprints
    ?? rawVersions?.scenariosBlueprints
    ?? rawVersions?.response?.blueprints
    ?? rawVersions?.blueprints
    ?? (Array.isArray(rawVersions?.response) ? rawVersions.response : null)
    ?? (Array.isArray(rawVersions) ? rawVersions : null)
    ?? [];
  const candidates = Array.isArray(rawCandidates) ? rawCandidates : (rawCandidates && typeof rawCandidates === "object" ? [rawCandidates] : []);

  const versions = [];
  const recent = candidates.slice(0, 60);
  for (const version of recent) {
    const blueprintId = Number(version?.id ?? version?.blueprintId ?? version?.blueprint_id ?? version?.version);
    if (!Number.isInteger(blueprintId) || blueprintId <= 0) continue;
    const body = await phase6MakeApiJson(env, `/scenarios/${id}/blueprint?blueprintId=${blueprintId}`, { method: "GET" });
    const blueprint = body?.response?.blueprint || body?.blueprint;
    let target = null;
    const walk = (flow) => {
      for (const node of Array.isArray(flow) ? flow : []) {
        if (Number(node?.id) === targetModuleId) target = node;
        for (const route of Array.isArray(node?.routes) ? node.routes : []) walk(route?.flow);
      }
    };
    if (blueprint && typeof blueprint === "object") walk(blueprint.flow);
    versions.push({
      blueprint_id: blueprintId,
      created_at: String(version?.createdAt || version?.created_at || version?.created || version?.timestamp || ""),
      is_draft: Boolean(version?.draft ?? version?.isDraft ?? version?.is_draft),
      target_module_present: Boolean(target),
      target_module_type: target ? String(target?.module || "") : null,
      target_hook_id: target ? Number(target?.parameters?.hook || target?.mapper?.hook || 0) || null : null,
      target_module_name: target ? String(target?.metadata?.designer?.name || "") : null,
    });
  }
  return {
    scenario_id: id,
    module_id: targetModuleId,
    version_count_returned: versions.length,
    versions,
  };
}

/*__STUDIO_WORKER_END:repairInspectMakeBlueprintHistory__*/

export async function repairInspectMakeExecution(env, scenarioId, executionId) {
  const id = Number(scenarioId);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, "scenario_id must be a positive integer");
  const execution = repairString(executionId, "execution_id", 100);
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(execution)) throw new HttpError(400, "execution_id format is invalid");
  const body = await phase6MakeApiJson(env, `/scenarios/${id}/executions/${execution}`, { method: "GET" });
  const details = body?.response || body?.execution || body || {};
  return {
    scenario_id: id,
    execution_id: execution,
    status: String(details?.status || ""),
    details: repairInspectorClone(details),
  };
}
/*__STUDIO_WORKER_END:repairInspectMakeExecution__*/

export async function adminRepairControlStatus(request, env) {
  const records = await repairLeaseRecords(env);
  const leases = records.map(repairLeaseState).map((l) => ({
    lease_id: l.lease_id,
    test_run_id: l.test_run_id,
    scenario_id: l.scenario_id,
    expires_at: l.expires_at,
    operations_used: l.operations_used,
    max_operations: Number(l.contract.max_operations || 0),
    runs_used: l.runs_used,
    max_runs: Number(l.contract.max_runs || 0),
    allowed_platform_output_record_ids: l.contract.allowed_platform_output_record_ids || [],
    allowed_content_item_record_ids: l.contract.allowed_content_item_record_ids || [],
    allow_public_publish: l.contract.allow_public_publish === true,
  }));
  return respond(request, env, { ok: true, repair_control: "lease-v1", run_enabled: false, leases });
}
/*__STUDIO_WORKER_END:adminRepairControlStatus__*/

export async function adminRepairControl(request, env, authorization) {
  const input = await request.json();
  const action = repairString(input?.action, "action", 40).toLowerCase();
  if (action === "probe_make_start_scenario_schema") {
    const confirm = repairString(input?.confirm, "confirm", 80);
    if (confirm !== "PROBE-MAKE-START-SCENARIO-SCHEMA-V1") throw new HttpError(400, "Start Scenario schema probe confirmation is required");
    const probe = await repairProbeMakeStartScenarioSchema(env);
    return respond(request, env, { ok: true, action, probe });
  }
  if (action === "list_make_scenarios_compact") {
    const confirm = repairString(input?.confirm, "confirm", 80);
    if (confirm !== "LIST-MAKE-SCENARIOS-COMPACT-V1") throw new HttpError(400, "Compact Make scenario inventory confirmation is required");
    const inventory = await repairListMakeScenariosCompact(env);
    return respond(request, env, { ok: true, action, inventory });
  }
  if (action === "repair_r4_token_selector") {
    const confirm = repairString(input?.confirm, "confirm", 80);
    if (confirm !== "REPAIR-R4-TOKEN-SELECTOR-V1") throw new HttpError(400, "Exact R4 token selector confirmation is required");
    const repaired = await repairR4TokenSelector(env);
    return respond(request, env, { ok: true, action, repaired });
  }
  if (action === "repair_r4_exact_output_entry") {
    const confirm = repairString(input?.confirm, "confirm", 80);
    if (confirm !== "REPAIR-R4-EXACT-OUTPUT-ENTRY-V1") throw new HttpError(400, "Exact R4 entrance repair confirmation is required");
    const repaired = await repairR4ExactOutputEntry(env);
    return respond(request, env, { ok: true, action, repaired });
  }
  if (action === "inspect_make_execution") {
    const confirm = repairString(input?.confirm, "confirm", 80);
    if (confirm !== "INSPECT-MAKE-EXECUTION-V1") throw new HttpError(400, "Exact Make execution inspection confirmation is required");
    const inspected = await repairInspectMakeExecution(env, input?.scenario_id, input?.execution_id);
    return respond(request, env, { ok: true, action, inspected });
  }
  if (action === "inspect_make_scenario") {
    const confirm = repairString(input?.confirm, "confirm", 80);
    if (confirm !== "INSPECT-MAKE-MODULES-V1") throw new HttpError(400, "Exact Make module inspection confirmation is required");
    const inspected = await repairInspectMakeScenarioModules(env, input?.scenario_id, input?.module_ids);
    return respond(request, env, { ok: true, action, inspected });
  }
  if (action === "inspect_make_blueprint_history") {
    const confirm = repairString(input?.confirm, "confirm", 80);
    if (confirm !== "INSPECT-MAKE-BLUEPRINT-HISTORY-V1") throw new HttpError(400, "Make blueprint history inspection confirmation is required");
    const inspected = await repairInspectMakeBlueprintHistory(env, input?.scenario_id, input?.module_id);
    return respond(request, env, { ok: true, action, inspected });
  }
  if (action === "repair_make_admin_module19") {
    const confirm = repairString(input?.confirm, "confirm", 80);
    if (confirm !== "REPAIR-MAKE-ADMIN-MODULE19-V1") throw new HttpError(400, "Exact module 19 repair confirmation is required");
    const repaired = await repairMakeAdminModule19(env);
    return respond(request, env, { ok: true, action, repaired });
  }
  if (action === "sweep") {
    return respond(request, env, { ok: true, action, swept: await repairSweepExpiredLeases(env) });
  }
  if (action === "acquire") {
    const result = await repairAcquireLease(env, input, authorization);
    return respond(request, env, { ok: true, action, ...result });
  }
  const result = await repairControlAction(env, input);
  return respond(request, env, { ok: true, ...result });
}
/*__STUDIO_WORKER_END:adminRepairControl__*/

export async function adminMakeDeployPage(request, env, authorization) {
  const displayName = String(authorization?.user?.display_name || authorization?.email || "Studio admin");
  const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ChicagoShining Studio Admin Deploy</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;background:#f3f7f7;color:#102829;margin:0}
main{max-width:900px;margin:40px auto;background:white;border:1px solid #d7e4e3;border-radius:16px;padding:28px}
h1{margin-top:0} label{display:block;font-weight:650;margin:16px 0 6px}
input,textarea{width:100%;box-sizing:border-box;padding:10px;border:1px solid #bfd1d0;border-radius:8px}
button{margin-top:20px;background:#087f78;color:white;border:0;border-radius:9px;padding:12px 18px;font-weight:700;cursor:pointer}
pre{background:#102829;color:#dff8f5;padding:16px;border-radius:10px;white-space:pre-wrap;overflow:auto}
.note{background:#fff8df;border:1px solid #ecd98d;padding:12px;border-radius:8px}
</style>
</head>
<body><main>
<h1>Studio Admin — Make Blueprint Deploy</h1>
<p>Signed in as ${escapeHtml(displayName)}. This deployer uses the Studio API Worker's server-side Airtable credential and reads the Make API credential from Pipeline Settings. No local AIRTABLE_PAT is used or requested.</p>
<div class="note"><strong>Safety:</strong> The current live blueprint is backed up to the Make Admin Queue before the Make PATCH is attempted. Scheduling/activation are not changed.</div>
<label>Scenario ID</label><input id="scenario" type="number" value="5556716">
<label>Expected current name</label><input id="expected" value="R4 - Start Remotion Render v2.4.1 - Remotion Props toString Fix">
<label>Blueprint JSON file</label><input id="file" type="file" accept=".json,application/json">
<label>Correlation ID</label><input id="correlation" value="P020-PHASE6-R4-V25">
<button id="deploy">Validate, back up, and deploy</button>
<pre id="out">Ready.</pre>
<script>
const out=document.getElementById('out');
document.getElementById('deploy').addEventListener('click', async () => {
  const f=document.getElementById('file').files[0];
  if(!f){out.textContent='Choose the blueprint JSON file first.';return;}
  let blueprint;
  try{ blueprint=JSON.parse(await f.text()); }catch(e){out.textContent='Invalid JSON: '+e.message;return;}
  const body={
    scenario_id:Number(document.getElementById('scenario').value),
    expected_current_name:document.getElementById('expected').value.trim(),
    correlation_id:document.getElementById('correlation').value.trim(),
    blueprint
  };
  out.textContent='Working...';
  try{
    const r=await fetch('/api/admin/make-deploy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const t=await r.text();
    out.textContent=t;
  }catch(e){out.textContent='Request failed: '+e.message;}
});
</script>
</main></body></html>`;
  return respondHtml(request, env, html);
}
/*__STUDIO_WORKER_END:adminMakeDeployPage__*/

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
/*__STUDIO_WORKER_END:escapeHtml__*/

export async function adminMakeDeploy(request, env, authorization) {
  const input = await request.json();
  const scenarioId = Number(input?.scenario_id);
  const expectedCurrentName = String(input?.expected_current_name || "").trim();
  const correlationId = String(input?.correlation_id || `STUDIO-MAKE-DEPLOY-${Date.now()}`).trim();
  const blueprint = input?.blueprint;

  if (!Number.isInteger(scenarioId) || scenarioId <= 0) {
    throw new HttpError(400, "scenario_id must be a positive integer");
  }
  if (!blueprint || typeof blueprint !== "object" || Array.isArray(blueprint)) {
    throw new HttpError(400, "blueprint must be a JSON object");
  }
  const newName = String(blueprint?.name || "").trim();
  if (!newName) throw new HttpError(400, "blueprint.name is required");

  const settings = await listPipelineSettingsForAdmin(env);
  const makeApiBase = pipelineSettingValue(settings, "MAKE_API_BASE_URL").replace(/\/+$/, "");
  const makeApiToken = pipelineSettingValue(settings, "MAKE_API_TOKEN");
  if (!makeApiBase || !makeApiToken) {
    throw new HttpError(500, "Active MAKE_API_BASE_URL and MAKE_API_TOKEN are required in Pipeline Settings");
  }

  const makeHeaders = {
    Authorization: `Token ${makeApiToken}`,
    Accept: "application/json",
    "Content-Type": "application/json",
  };

  const liveResponse = await fetch(`${makeApiBase}/scenarios/${scenarioId}/blueprint?draft=false`, {
    method: "GET",
    headers: makeHeaders,
  });
  const liveText = await liveResponse.text();
  let liveBody;
  try { liveBody = liveText ? JSON.parse(liveText) : {}; } catch { liveBody = { raw: liveText }; }
  if (!liveResponse.ok) {
    throw new HttpError(liveResponse.status, `Make live blueprint read failed (${liveResponse.status})`);
  }

  const liveBlueprint = liveBody?.response?.blueprint || liveBody?.blueprint || null;
  if (!liveBlueprint || typeof liveBlueprint !== "object") {
    throw new HttpError(502, "Make did not return a usable live blueprint");
  }
  const liveName = String(liveBlueprint?.name || "").trim();

  if (expectedCurrentName && liveName !== expectedCurrentName && liveName !== newName) {
    throw new HttpError(
      409,
      `Live scenario name "${liveName}" does not match expected baseline "${expectedCurrentName}" or requested target "${newName}". No write attempted.`
    );
  }

  if (liveName === newName) {
    return respond(request, env, {
      ok: true,
      already_deployed: true,
      scenario_id: scenarioId,
      live_name: liveName,
      local_airtable_pat_used: false,
    });
  }

  const requestedAt = new Date().toISOString();
  const backupBlueprint = JSON.stringify(liveBlueprint);
  const proposedBlueprint = JSON.stringify(blueprint);

  const auditCreate = await airtableFetch(env, "Make Admin Queue", "", {
    method: "POST",
    body: JSON.stringify({
      records: [{
        fields: {
          Command_ID: `STUDIO-ADMIN-${Date.now()}`,
          Action: "UPDATE_BLUEPRINT",
          Scenario_ID: scenarioId,
          Scenario_Name: newName,
          Proposed_Blueprint_JSON_Original: proposedBlueprint,
          Write_Approved: true,
          Status: "Processing",
          Backup_Blueprint_Wrapper_2: backupBlueprint,
          Requested_At: requestedAt,
          Started_At: requestedAt,
          Requested_By: String(authorization?.email || "studio-admin"),
          Correlation_ID: correlationId,
          Notes: "Server-side Studio Admin deployment. Uses Cloudflare Worker AIRTABLE_PAT and Make API credentials stored in Pipeline Settings; no local AIRTABLE_PAT. Live blueprint backed up before PATCH. Scheduling/activation unchanged.",
        },
      }],
      typecast: true,
    }),
  });
  const auditId = auditCreate?.records?.[0]?.id;
  if (!auditId) throw new HttpError(502, "Could not create Make Admin Queue audit record");

  let patchBody = null;
  let patchStatus = null;
  try {
    const patchResponse = await fetch(`${makeApiBase}/scenarios/${scenarioId}`, {
      method: "PATCH",
      headers: makeHeaders,
      body: JSON.stringify({ blueprint: proposedBlueprint }),
    });
    patchStatus = patchResponse.status;
    const patchText = await patchResponse.text();
    try { patchBody = patchText ? JSON.parse(patchText) : {}; } catch { patchBody = { raw: patchText }; }
    if (!patchResponse.ok) {
      throw new Error(`Make scenario PATCH failed (${patchResponse.status})`);
    }

    const verifyResponse = await fetch(`${makeApiBase}/scenarios/${scenarioId}/blueprint?draft=false`, {
      method: "GET",
      headers: makeHeaders,
    });
    const verifyText = await verifyResponse.text();
    let verifyBody;
    try { verifyBody = verifyText ? JSON.parse(verifyText) : {}; } catch { verifyBody = { raw: verifyText }; }
    if (!verifyResponse.ok) throw new Error(`Make post-deploy blueprint read failed (${verifyResponse.status})`);
    const verifiedBlueprint = verifyBody?.response?.blueprint || verifyBody?.blueprint || null;
    const verifiedName = String(verifiedBlueprint?.name || "").trim();
    if (verifiedName !== newName) {
      throw new Error(`Post-deploy verification mismatch. Expected "${newName}", got "${verifiedName}"`);
    }

    const completedAt = new Date().toISOString();
    await airtableFetch(env, "Make Admin Queue", auditId, {
      method: "PATCH",
      body: JSON.stringify({
        fields: {
          Status: "Succeeded",
          Completed_At: completedAt,
          Result_JSON: JSON.stringify({
            ok: true,
            scenario_id: scenarioId,
            previous_name: liveName,
            deployed_name: verifiedName,
            make_patch_status: patchStatus,
            local_airtable_pat_used: false,
          }),
          Error_Message: "",
        },
      }),
    });

    return respond(request, env, {
      ok: true,
      scenario_id: scenarioId,
      previous_name: liveName,
      deployed_name: verifiedName,
      audit_record_id: auditId,
      backup_preserved: true,
      scheduling_changed: false,
      activation_changed: false,
      local_airtable_pat_used: false,
    });
  } catch (error) {
    try {
      await airtableFetch(env, "Make Admin Queue", auditId, {
        method: "PATCH",
        body: JSON.stringify({
          fields: {
            Status: "Failed",
            Completed_At: new Date().toISOString(),
            Error_Message: String(error?.message || error),
            Result_JSON: JSON.stringify({
              ok: false,
              scenario_id: scenarioId,
              make_patch_status: patchStatus,
              local_airtable_pat_used: false,
            }),
          },
        }),
      });
    } catch {}
    throw error instanceof HttpError ? error : new HttpError(502, String(error?.message || error));
  }
}
/*__STUDIO_WORKER_END:adminMakeDeploy__*/

