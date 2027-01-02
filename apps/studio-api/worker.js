import {attachIdeaAdmissionEvents} from "./idea-admission-event-runtime.mjs";
import { IDEA_WEB_PHOTOS_ROUTE, searchIdeaWebPhotos, saveIdeaWebPhoto } from "./web-photo-routes.mjs";
import {recordScheduledHomeInventoryAudit} from "./home-inventory-zero-parity.mjs";
import {validateExistingCandidateAssignment} from './idea-auto-selected-admission.mjs';
import { recoverCompletedCaptions } from "./completed-caption-recovery.mjs";
import {observeAgentHeartbeats} from "./recovery-heartbeat-watchdog.mjs";
import {correctiveRemixOptions,prepareCorrectiveRemix,acceptCorrectiveRemix,correctiveRemixReleaseEnabled} from "./factory-corrective-remix-2593.mjs";
import {loadScopedMixOutput,scopedMixInput,acceptScopedMix,scopedMixReceipt,reconcileScopedMixes,scopedMixEnabled} from "./factory-scoped-mix-4324.mjs";
import {phase6AudioMixFieldsFromPayload as scopedAudioFields,mapPhase6CreativeOutput as scopedMapOutput} from "./worker-functions-03.mjs";
import {resolveWorkingContentProfile as scopedAuthorizeProfile,parseStudioProductionJob as customerRecoveryJob} from "./worker-functions-01.mjs";
import {studioReadOutputRecord as customerRecoveryOutput} from "./worker-functions-03.mjs";
import {OPS_QUEUE_CONTROLS_KEY as CUSTOMER_OPS_KEY,normalizeOpsQueueControls as customerOpsControls} from "./ops-queue.mjs";
import {classifyCustomerRecovery,loadCustomerRecoveryContext,readCustomerRecoveryWorklist,recordCustomerRecoverySignals} from "./customer-production-recovery.mjs";
import {airtableShapedOutputFromSupabase as scopedShape} from "./supabase-pipeline-reads.mjs";
import { runPublishedReservationRecovery } from "./published-reservation-recovery.mjs";
import { productionModeReleaseEnv } from "./production-mode-capture.mjs";
import { concurrentRenderReleaseEnv, concurrentRenderTrial, CONCURRENT_RENDER_MAX } from "./render-refill.mjs";
import { scanCandidateMediaWatches, shouldRunCandidateMediaWatchCron, CANDIDATE_WATCH_MINUTE_RANK_LIMIT } from "./idea-candidate-media.mjs";
import { runSelectedVoPendingTurn, verifiedPreparedDraft } from "./selected-voiceover-pending.mjs";
import { automaticNarratedAsset } from "./automatic-narrated-idea-readiness.mjs";
import {runLegacyReadiness} from "./recovery-priority-admission.mjs";
import {runRecoveryPriorityIdeas,runRecoveryPriorityProduction,runRecoveryPriorityFailedLegacy} from "./recovery-priority-adapters.mjs";
import {guardedReadyDispatchOptions} from "./ready-production-dispatch-budget.mjs";
import {openIdeasAgentWatchWindow} from "./recovery-priority-admission.mjs";
import { readSupabaseContentProfile as recoveryReadProfile4615, resolveSupabaseProfileId as recoveryResolveProfile4615, listSupabaseOpenProductionRequestsForIdea as recoveryOpenRequests4615 } from "./supabase-pipeline-reads.mjs";
import { commitNextApproval, readNextHome, saveNextOption } from "./studio-next-home.mjs";
import { NEXT_WORKS_ROUTE, nextPostsId, readNextPosts, readNextWorks } from "./studio-next-works.mjs";
import { handleNextFindStatus, handleNextScriptRead, handleNextWrite, isNextWrite } from "./studio-next-ideas.mjs";
import { listSupabaseAssetLibraryRecords as nextListPhotos } from "./supabase-pipeline-reads.mjs";
import { ideaLibraryRejectReason as nextPhotoProblem } from "./worker-functions-01.mjs";
import { pulseIdeaTimedScriptWriter as nextWriteScript } from "./worker-functions-02.mjs";
import { readyProductionRead as nextReadProductionJob } from "./ready-production-queue.mjs";
import { studioIdeaCreateBatch as nextCreateBatch, studioIdeaUpdateBatch as nextUpdateBatch } from "./worker-functions-04.mjs";
import { supabaseRest as selectedVoPendingRest, airtableShapedIdeaFromSupabase as selectedVoPendingShape } from "./supabase-pipeline-reads.mjs";
import { dashboardV2Request, resolveProtectedHomeProofProfiles } from "./home-dashboard-v2-http.mjs";
import { refreshDashboardCache, readDashboardHead } from "./home-dashboard-cache.mjs";
import { currentHomeIssueRows } from "./home-issue-counts.mjs";
import { recordDashboardWarmReceipt, warmOutcome } from "./recovery-shadow-warm-receipt.mjs";
import { recordPastDueHealth, recordGalleryHealth, readPublicationHealth, postHomePastDueDeskIncident } from "./publication-health-3096.mjs";
import { listSupabaseContentProfiles as dashboardActiveProfiles } from "./supabase-pipeline-reads.mjs";
import { mapStudioContentProfile as mapDashboardProfile } from "./worker-functions-01.mjs";
import { runNycGalleryScheduleRepair } from "./nyc-gallery-mae-repair.mjs";
import { studioScheduleHorizonDays as nycGalleryScheduleHorizonDays } from "./worker-functions-02.mjs";
import { runStagedGalleryRecovery } from "./staged-gallery-recovery.mjs";
import { runStagedFreshVideoPublish } from "./staged-fresh-video-publish.mjs";
import { runExpiredHoldRebook, scheduleMissCommittedIds } from "./schedule-miss-rebook.mjs";
import { persistEgressRollup, compactEgressRollupHour } from "./egress-rollup-5098.mjs";
import { runOutageMaeRebookCron, MAE_PROFILE_WAVE_RELEASE } from "./overdue-mae-recovery.mjs";
import { windowsOutageState, windowsOutageProductionPaused, windowsOutageMaintenancePlan, WINDOWS_OUTAGE_MAINTENANCE_ENABLED, windowsOutageGuardedScheduler, windowsOutagePublishBlock } from "./windows-outage-control.mjs";
import { normalCapacityMaintenancePlan, normalCapacityQualityPlan, runNormalCapacityMaintenance } from "./normal-capacity-maintenance.mjs";
import { SAVED_FINISH_HEARTBEAT, savedFinishTick, runSavedFacebookFinishCron } from "./facebook-saved-finish-cron.mjs";
import {preDueTick,runPreDueReadiness,runPreDueCrossingEvidence,runQualificationWatchdog} from "./predue-readiness.mjs";
import {makeDashboardRowCache} from "./home-dashboard-delta-scan.mjs";
import {runPreDueClockRebook,preDueCommittedIds} from "./predue-rebook.mjs";
import {runPreDueWeedRepair,preDueWeedCommittedIds} from "./predue-weed.mjs";
import {runPreDueStampHygiene,preDueHygieneCommittedIds} from "./predue-hygiene.mjs";
import {runPreDueStoryAuthRepair} from "./predue-instagram-story-auth-repair.mjs";
import {recordStoryAuthSweep} from "./predue-story-auth-observer.mjs";
import {runPreDueCrossingClassify} from "./predue-crossing-classify.mjs";
import {recordPastDueZeroStreak} from "./past-due-zero-streak.mjs";
import {recordAgentHourly} from "./home-agent-hourly.mjs";
import { exactZooFactoryDrain } from "./issue3093-exact-factory-drain.mjs";
import { handleQaApi } from "./qa-http.mjs";
import { handleQaAgentRoute } from "./qa-agent-auth.mjs";
import { automaticPhotoWaitCreateEnabled, automaticPhotoWaitExistingEnabled } from "./automatic-photo-wait-create.mjs";
import { automaticEzCreateEnabled, automaticEzIntakeEnabled } from "./automatic-ez-intake.mjs";
import { storyFirstAutomaticHandoffEnabled } from "./story-first-automatic-handoff.mjs";
import { editorGuardEnabled, assertEditorGuardReady, classifyProductionEditorHttp, verifyEditorHttpAccess, manualIdeaCreateEnabled } from "./production-editor-boundary.mjs";
import { ideaModeTransitionEnabled } from "./idea-mode-transition.mjs";
import { dedicatedProductionRoute, dedicatedProductionRoutesEnabled, dedicatedRouteEnabled, verifyDedicatedProductionAccess } from "./dedicated-production-routes.mjs";
import { dedicatedVibeIntakeEnabled } from "./vibe-dedicated-intake.mjs";
import {readFactoryReviewResolve,readFactoryReviewResolveReceipt} from "./factory-review-resolve.mjs";
import { handleAdminPublishingHolds } from "./admin-publishing-holds.mjs";
import { handleAdminMediaEligibility } from "./admin-media-eligibility.mjs";
import { ideaLibraryRejectReason as adminMediaRejectReason } from "./worker-functions-01.mjs";
import { supabaseRest as adminHoldSupabaseRest, supabaseCircuitOpen as recoverySupabaseCircuitOpen } from "./supabase-pipeline-reads.mjs";
import {
  shouldRunQualityFactoryHandoffCron,
  runQualityFactoryHandoffCron,
  guardedQualityFactoryHandoffMinute,
  readQualityFactoryPreview,
  readClaimQualityPreview,
} from "./quality-factory-handoff-cron.mjs";
import {inspectNextSettledRender,sharedRenderQaPreferred} from "./quality-render-claim-4403.mjs";
import {runPhotoPostReviewPass} from "./photo-post-hold-release-4874.mjs";
import { recoverNativeReviewWithRebuild } from "./quality-native-media-rebuild.mjs";
import {runQualityGalleryHandoff} from "./quality-gallery-handoff-3743.mjs";
import { runEfficiencyAgentScheduled, efficiencyTick, runGuardedEfficiencyAgent, verifyEfficiencyAgentReceipt } from "./efficiency-agent.mjs";
import { shouldRunArtifactLifecycleCensus, runArtifactLifecycleCensus, runPrivateFrameEvidenceCensus, runHistoricalDerivativeReconciliation, runRenderHousekeepingEvidence, runSharedPreviewEvidenceCensus } from "./quality-artifact-lifecycle.mjs";
import { resumePilsenNativeCompanions } from "./studio-native-gallery-companion-recovery.mjs";
import { resumeMiamiFanout4522 } from "./miami-fanout-recovery-4522.mjs";
import { resumeCityIslandFormat4522 } from "./city-island-format-recovery-4522.mjs";
import { completeOwnerFeedback4324 } from "./owner-feedback-completion-4324.mjs";
import { resolveStudioCronAuthorization } from "./worker-functions-01.mjs";
import { manualQualityCanaryTarget } from "./quality-native-manual-canary.mjs";
import { loadAuthoritativeFactoryCorrection } from "./factory-correction-authority.mjs";
import { readFactoryClaimsDiagnostic } from "./factory-timing-r2-inspector.mjs";
import { readAuthoritativeGalleryInventory } from "./rendering-review-gallery-inventory-http.mjs";
import { previewNativeGalleryCorrection } from "./rendering-review-gallery-selection-preview.mjs";
import { readGalleryRevisionStatus } from "./rendering-review-gallery-status-http.mjs";
import { isNativeGalleryControlledPostPath } from "./native-gallery-route-gate.mjs";
import { verifyGallerySourceBytes, gallerySourceBytePreflightEnabled } from "./rendering-review-gallery-byte-preflight.mjs";
import { handleNativeGalleryGenerate } from "./native-gallery-generation-http.mjs";
import { enrollNativeGalleryHold, nativeGalleryEnrollmentEnabled } from "./native-gallery-hold-enrollment.mjs";
import { claimNativeGalleryJob, galleryClaimEnabled } from "./native-gallery-job-claim.mjs";
import { reserveNativeGalleryLaunch, nativeGalleryLaunchIntentEnabled } from "./native-gallery-launch-ledger.mjs";
import {commitNativeGalleryManifest, nativeGalleryManifestCommitEnabled} from "./native-gallery-manifest-commit.mjs";
import {verifyNativeGalleryRevisionDrive} from "./native-gallery-revision-readback.mjs";
import {serveNativeGalleryPreview} from "./native-gallery-preview.mjs";
import {decideNativeGalleryCreative,nativeGalleryCreativeReviewEnabled} from "./native-gallery-creative-decision.mjs";
import {inspectNativeGalleryFactoryPreflight,nativeGalleryFactoryPreflightEnabled} from "./native-gallery-factory-preflight.mjs";
import {handoffNativeGalleryToPrivateFactory,nativeGalleryPrivateFactoryHandoffEnabled} from "./native-gallery-private-factory-handoff.mjs";
import { NATIVE_GALLERY_JOBS_TABLE, nativeGalleryJobsEnabled } from "./native-gallery-job-airtable.mjs";
import { readNativeGalleryPrivateManifest } from "./native-gallery-private-manifest.mjs";
import { readRenderingReviewWorkspace } from "./rendering-review-workspace.mjs";
import { serveReviewAttemptVideo, fetchTrustedRunnerReviewMedia } from "./rendering-review-attempt-video.mjs";
import { completeReviewAttempt } from "./rendering-review-completion-http.mjs";
import {repairExactReviewAudio} from "./rendering-review-audio-qa-repair.mjs";
import {applyReviewEvent} from "./rendering-review-policy.mjs";
import { makeRenderingReviewAirtableOperations } from "./rendering-review-airtable.mjs";
import { CHICAGO_PROFILE_ID } from "./rendering-review-policy.mjs";
import { handleRenderingReviewFeedbackRequest, reviewFeedbackWriteEnabled } from "./rendering-review-feedback-http.mjs";
import { handleRenderingReviewEnrollRequest, reviewEnrollmentWriteEnabled } from "./rendering-review-enrollment-http.mjs";
import { acceptReviewCreativeOnly } from "./rendering-review-approval-http.mjs";
import { handoffApprovedReviewToFactory } from "./rendering-review-factory-handoff.mjs";
import { requestApprovedHeldCreativeRedo } from "./rendering-review-held-redo.mjs";
import { nextApprovedCreativeMaster, projectCreativeMasterGroup, MASTER_FIELD } from "./creative-master-registry.mjs";
import { propagateApprovedCreativeMaster } from "./creative-master-propagation.mjs";
import { returnFactoryRevisionToProducer } from "./rendering-review-factory-return.mjs";
import { acceptFactoryHeldCreative } from "./rendering-review-factory-accept-held.mjs";
import { serveFactorySelectedReviewVideo, factorySelectedReviewAttempt } from "./rendering-review-factory-preview.mjs";
import { MICHIGAN_V2, ensureMichiganV2CachedPreview } from "./michigan-review-preview-cache.mjs";
import { serveIssue2618ReviewPreview, issue2618PreviewSpec, fetchIssue2618RunnerVideo } from "./factory-2618-review-preview.mjs";
import { composeRenderingReviewEnrollmentOperations } from "./rendering-review-enrollment-wiring.mjs";
import { handleReviewProducerProposal, reviewProducerBridgeEnabled } from "./rendering-review-producer-bridge.mjs";
import { persistReviewProducerCandidate, producerConversationWritesEnabled } from "./rendering-review-producer-persist.mjs";
import { persistReadyReviewPlan } from "./rendering-review-plan-persist.mjs";
import { prepareReviewLibraryStills } from "./rendering-review-library-prepare.mjs";
import { listRecords as reviewListRecords, listRecordsPage as reviewListRecordsPage, resolveAuthorizedContentProfiles as reviewAuthorizedProfiles, resolveFactoryReviewResolveAuthorization, studioSupabaseWriteThroughOutput as reviewFactorySyncOutput } from "./worker-functions-01.mjs";
import { studioIdeaTitleKey, studioFindRecentDuplicateTitle } from "./idea-title-uniqueness.mjs";
import { readProducerThread, appendProducerThreadMessage, producerConversationHistory } from "./producer-conversation.mjs";
import { scriptedShortProducerPlanFromNotes } from "./scripted-short-producer-plan.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { sweepPreFactoryReady, PRE_FACTORY_READY_FORMULA } from "./pre-factory-ready-recovery.mjs";
import { sweepSchedulingApprovalPreflight } from "./scheduling-approval-preflight.mjs";
import { sweepR4TypedMetadataRecovery } from "./r4-typed-metadata-recovery.mjs";
import { r4CronAdmissionAllowed } from "./r4-queue-admission.mjs";
import { claimChicagoInstagramDispatch, igDispatchClaimEnabled } from "./rendering-review-ig-dispatch-claim.mjs";
import { claimReviewRenderJob, reviewRendererJobClaimEnabled } from "./rendering-review-job-claim.mjs";
import { handleReviewLaunchLedger, reviewLaunchLedgerEnabled } from "./rendering-review-launch-ledger.mjs";
import { RENDER_REVIEW_TABLES } from "./rendering-review-airtable.mjs";
import { commitReviewAttempt, renderAttemptCommitEnabled } from "./rendering-review-attempt-outbox.mjs";
import { makeRenderingReviewOutboxAirtableOperations } from "./rendering-review-outbox-airtable.mjs";
import {
  readStudioProfileSummary,
  notifyStudioProfileSummary,
  reconcileStudioProfileSummary,
  studioProfileSummaryStatus,
  recordStudioAirtableEgress,
  recordStudioAirtableCollectorHeartbeat,
  studioAirtableEgressWindow,
} from "./profile-summary-controller.mjs";
import { studioHealTikTokEmailedHandoffPastDue } from "./tiktok-emailed-handoff-home-heal.mjs";
import { studioHealStaleMissingSlideshowSkip } from "./stale-missing-slideshow-heal.mjs";
import { studioHealFbReelReadyPublic } from "./fb-reel-ready-public-heal.mjs";
import {withOverdueExecutionFence,overdueNativeFenceEnabled,INTERRUPTED_AFTER_MS} from './recovery-overdue-execution-fence.mjs';
import { studioHealPastDueProactiveArm } from "./past-due-proactive-arm-heal.mjs";
import { studioAlignPastDueClocks, studioClearDeadInstagramStoryContainers, studioFinishPastDueGuardedCreates } from "./past-due-guarded-finish.mjs";
import { studioHealIgCarouselParentReadyRestore } from "./carousel-parent-ready-restore.mjs";
import { studioHealIgCarouselFailedParentRecreate } from "./carousel-failed-parent-recreate.mjs";
import { studioHealIgCarouselFailedParentChildRecreate } from "./carousel-failed-parent-child-recreate.mjs";
import { applyOwnerCarouselApprovals } from "./owner-carousel-approval-4874.mjs";
import { applyOwnerLongStoryHolds } from "./owner-long-story-hold-4874.mjs";
import { applyOwnerTikTokRetry } from "./owner-tiktok-retry-4874.mjs";
import { applyOwnerPastDueClear } from "./owner-past-due-clear-4874.mjs";
import { applyOwnerGalleryRepair } from "./owner-gallery-repair-4874.mjs";
import { applyOwnerGalleryRelease } from "./owner-gallery-release-4874.mjs";
import { studioHealIgCarouselAp1cImageUrl } from "./carousel-ap1c-image-url-heal.mjs";
import {
  scheduleMissAirtableSyncTargets,
  scheduleMissAirtableSyncFields,
} from "./schedule-miss-airtable-sync.mjs";
import { studioHealStaleMusicDurationHold } from "./stale-music-duration-hold-heal.mjs";
import { studioHealYouTubeStaleYt2Virgin } from "./youtube-stale-yt2-virgin-heal.mjs";
export { StudioProfileSummary } from "./profile-summary-do.mjs";
/**
 * The handoff adapter shares the same output approval lease as Factory.
 * All row writes commit to canonical Supabase under the shared approval lease.
 */
function makeReviewFactoryHandoffOperations(env) {
  let adapter;
  const authorizeOutput=async id=>{
    const view=await adapter.readOutput(id);
    return view.profile_id===CHICAGO_PROFILE_ID &&
      view.platform==="Instagram" && view.output_type==="Instagram Reel";
  };
  adapter=makeRenderingReviewAirtableOperations({
    env,airtableFetch,listRecords:reviewListRecords,readField:f,
    withOutputApprovalLock,authorizeReview:authorizeOutput,
    authorizeEvent:async()=>false,
    revokeScheduleUnderHold:async()=>{throw new HttpError(405,"Factory handoff does not schedule")},
    mutationGate:true,
  });
  return {
    withOutputLock:adapter.withOutputLock,
    readSession:adapter.readSession,
    readNormalizedOutput:adapter.readOutput,
    readRawOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
    readField:f,
    saveSessionIfVersion:adapter.saveSessionIfVersion,
    readAttempt:async attemptId=>{
      if(!/^[A-Za-z0-9_-]{8,120}$/.test(String(attemptId||"")))
        throw new HttpError(400,"Invalid review attempt");
      const rows=await reviewListRecords(env,RENDER_REVIEW_TABLES.attempts,{
        limit:2,filterFormula:'{Attempt_ID}="'+attemptId+'"',
        fields:["Attempt_ID","Session_ID","Output_Record_ID","Attempt_Number",
          "Attempt_Status","Artifact_File_ID","Artifact_URL","Validation_Evidence_JSON"],
      });
      if(!Array.isArray(rows)||rows.length!==1)
        throw new HttpError(409,"Unique verified revision attempt unavailable");
      return rows[0];
    },
    patchOutput:(id,fields)=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id,{
      method:"PATCH",
      body:JSON.stringify({fields,typecast:false}),
    }),
    // Content-owned creative authority is separate from platform publishing.
    // A second, content-level lease serializes concurrent source approvals.
    recordApprovedCreativeMaster:async ({source,session,attempt,evidence,at})=>{
      const links=source?.fields?.Content_Item;
      if(!Array.isArray(links)||links.length!==1||
         !/^rec[A-Za-z0-9]{14}$/.test(String(links[0]||"")))
        throw new HttpError(409,"Creative master content identity unavailable");
      const contentId=links[0],table="tblwzN9AXWvmKVKPs";
      return withOutputApprovalLock(env.STUDIO_MEDIA,contentId,async()=>{
        const content=await airtableFetch(env,table,contentId);
        if(content?.id!==contentId)
          throw new HttpError(503,"Authoritative content record unavailable");
        const proposal=nextApprovedCreativeMaster({
          source,content,attempt,session,evidence,at,
        });
        if(proposal.changed){
          await airtableFetch(env,table,contentId,{
            method:"PATCH",body:JSON.stringify({
              fields:{[MASTER_FIELD]:JSON.stringify(proposal.registry)},typecast:false,
            }),
          });
        }
        const saved=await airtableFetch(env,table,contentId);
        const selected=projectCreativeMasterGroup({
          source,content:saved,outputs:[source],requireComplete:false,
        }).master;
        if(selected?.approved_attempt_id!==attempt.id||
           selected?.file_id!==attempt.artifact_id||
           selected?.version!==proposal.master.version)
          throw new HttpError(503,"Creative master Airtable readback mismatch");
        return {content_item_id:contentId,key:proposal.master.key,
          version:proposal.master.version,file_id:proposal.master.file_id,
          already_registered:!proposal.changed};
      });
    },
    // Propagation is fenced per sibling by the SAME output approval lock used
    // by Factory. The registry is re-read for every output before adoption.
    propagateApprovedCreativeMaster:async({source_output_id,content_item_id,
      master_key,master_version,master_file_id})=>{
      const table="tblwzN9AXWvmKVKPs";
      const content=await airtableFetch(env,table,content_item_id);
      const raw=content?.fields?.[MASTER_FIELD];
      let registry;
      try{registry=JSON.parse(raw||"")}catch{
        throw new HttpError(409,"Approved creative master registry unavailable");
      }
      const master=registry?.masters?.[master_key];
      if(!master||master.source_output_id!==source_output_id||
        master.version!==master_version||master.file_id!==master_file_id)
        throw new HttpError(409,"Creative master changed during source handoff");
      return propagateApprovedCreativeMaster({
        source_output_id,content_item_id,master,
        operations:{
          readContent:id=>airtableFetch(env,table,id),
          readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
          withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
          patchOutput:(id,fields)=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id,{
            method:"PATCH",skipSupabaseWriteThrough:true,maeSupabaseVerify:true,
            body:JSON.stringify({fields,typecast:false}),
          }),
          syncOutput:row=>reviewFactorySyncOutput(env,row,"creative-master-fanout"),
        },
      });
    },
    syncOutput:row=>reviewFactorySyncOutput(env,row,"render-review-factory-handoff"),
  };
}


import { createProfileOnboarding } from "./profile-onboarding.mjs";
import {
  studioReadSource,
  studioPipelineReadSource,
  studioContentReadSource,
  studioFactoryOpsReadSource,
  studioHomeReadSource,
  studioMusicReadSource,
  studioAssetsReadSource,
  studioAuthReadSource,
  studioWriteSource,
  studioPhase5WritesMode,
  studioPhase6WriteSource,
  studioPhase6WritesMode,
  phase6TableKind,
  studioLegacyExportEnabled,
  studioPhase6LegacyExportEnabled,
  studioSupabaseCommitPhase6First,
  parseAirtableMutationRecords,
  parseAirtableCreateFields,
  mintAirtableRecordId,
  releaseMintedAirtableIds,
  adoptMintedPhase6MediaIds,
  studioSupabaseCommitOutputContentFirst,
  studioSideTableRead,
  studioSideTableCommit,
  studioUpsertSettingOnSupabase,
  studioSupabaseConfigured,
  listSupabasePipelineOutputs,
  listSupabaseScheduleGrid,
  listSupabaseContentItems,
  listSupabaseOverviewPack,
  listSupabaseFactoryDeskPack,
  readSupabaseFactoryGallerySlides,
  syncAllProfilesPipelineToSupabase,
  syncProfilePipelineToSupabase,
  syncAirtableOutputRowToSupabase,
  syncAirtableContentRowToSupabase,
  enqueueStudioSideEffectOutbox,
  STUDIO_SUPABASE_PIPELINE_READ_ROUTES,
  STUDIO_SUPABASE_PHASE4_READ_ROUTES,
  STUDIO_SUPABASE_MUSIC_READ_ROUTES,
  STUDIO_SUPABASE_ASSETS_READ_ROUTES,
  STUDIO_SUPABASE_READ_ROUTES,
  PLATFORM_OUTPUTS_TABLE_ID,
  CONTENT_ITEMS_TABLE_ID,
  CONTENT_PROFILES_TABLE_ID,
  MAKE_ADMIN_QUEUE_TABLE_ID,
  IDEA_CANDIDATES_TABLE_ID,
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
  pickNarrationVoiceFromProfiles,
  resolveAutonomousNarrationVoice,
  parseAutonomousPick,
  parseRssItemTitles,
  summarizeObservations,
  youtubePublishedAfterIso,
} from "./autonomous-produce.mjs";
import { ideaAutoListenContentType, ideaManagePhotoPauseActive, ideaProductionConfigFields, mergeIdeaProductionNotes, mergeProductionRequestNotes, parseIdeaMachineNotes, parseIdeaNotedMediaIds, productionNotesForPromotionHandoff, productionPhotoWaitAutoOff, productionPhotoWaitRejectedIds, shouldAttachPhotoWaitAssets, withIdeaManagePhotoPause, withoutIdeaManagePhotoPause, withProductionPhotoWaitManual } from "./idea-photo-wait.mjs";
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
  MAE_SCHEDULE_HORIZON_MAX,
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
} from "./mae-schedule.mjs";
import {
  SCHEDULE_REGEN_JOBS_SETTING,
  SCHEDULE_REGEN_POSTS_PER_SLICE,
  SCHEDULE_REGEN_PLAN_SLOTS_PER_SLICE,
  SCHEDULE_REGEN_MAX_SLICES_PER_DRAIN,
  SCHEDULE_REGEN_LIVE_LEASE_MS,
  SCHEDULE_REGEN_DRAIN_LEASE_MS,
  SCHEDULE_REGEN_DRAIN_LEASE_HEARTBEAT_MS,
  scheduleRegenDrainLeaseIsLive,
  canonicalizeScheduleRegenOutputType,
  createScheduleRegenJob,
  emptyScheduleRegenJobStore,
  parseScheduleRegenJobStore,
  pruneScheduleRegenJobStore,
  scheduleRegenCandidateFilterFormula,
  scheduleRegenCombinationKey,
  scheduleRegenJobCounts,
  scheduleRegenProgressMessage,
  summarizeScheduleRegenJob,
  canonicalizeScheduleRegenPlatform,
  scheduleRegenJobIsStale,
  reclaimStaleScheduleRegenJob,
  scheduleRegenComboHasRemainingPlan,
  scheduleRegenComboPlanComplete,
  scheduleRegenComboNeedsPlanning,
  scheduleRegenComboNeedsWork,
  scheduleRegenComboIsOrphanProcessing,
  SCHEDULE_REGEN_STATUS,
} from "./schedule-regen-batch.mjs";
import {
  scheduleReservationAuthorityEnabled,
  scheduleReservationLaneEnabled,
  SCHEDULE_RESERVATION_BINDING,
} from "./schedule-reservation-authority.mjs";
export { ScheduleReservationLane } from "./schedule-reservation-authority.mjs";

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

// Route handlers and helpers live in smaller source modules.
import {
  studioCronAirtableCadence,
  accessIdentity,
  resolveAuthorization,
  requireConfig,
  corsPreflight,
  respond,
  assertWriteRequest,
  assertOriginWriteRequest,
  assertUploadWriteRequest,
  requirePermission,
  requireAnyPermission,
  sleepMs,
  airtableCooldownWaitMs,
  airtableDataWaitMs,
  airtableRetryDelayMs,
  studioInvalidateHotReads,
  f,
  brandLogo,
  listIdeas,
  listStudioContentProfiles,
  loadAuthorizedIdea,
  resolveAuthorizedContentProfiles,
  membershipAllowsBrand,
  studioProfileOnboardingHandlers,
  listStudioProfileSetups,
  createStudioProfileSetup,
  getStudioProfileSetup,
  patchStudioProfileSetup,
  updateStudioProfileSetupPlatform,
  activateStudioProfileSetup,
  createIdea,
  updateIdea,
  holdIdea,
  restoreIdea,
  deleteIdea,
  listProductionRequestOutputs,
  syncProductionRequestOutputs,
  getProductionRequestOutput,
  updateProductionRequestOutput,
  publicChicagoShiningWatermark,
  getItem4MasterAssets,
  createItem4LargeVideoUploadSession,
  uploadItem4LargeVideoPart,
  completeItem4LargeVideoUploadSession,
  abortItem4LargeVideoUploadSession,
  uploadItem4MasterAssets,
  reorderItem4MasterAssets,
  deleteItem4MasterAsset,
  uploadItem4ClipPoster,
  ideaLibraryHasToken,
  getMediaLibraryStills,
  getIdeaLibrarySuggestions,
  reviewOrOverrideExistingIdeaPhoto,
  attachItem4LibraryAssets,
  studioHealRfrMissingDeliverable,
  buildItem4OutputPlan,
  getItem4OutputPlan,
  studioFacebookGraphPublishHeld,
  syncMiamiTikTokPipelineSecret,
  cadenceScenarioManagedByPython,
  opsForceAzNavyPierTitle,
  resumeAzFinishedVideoRequests,
  enqueueStudioProductionJob,
  studioOutputProductionRequestId,
  startOrphanedStudioProductionJobs,
  resumeStaleStudioProductionJobs,
  healStuckStudioRenders,
  studioHealNativePhotoReviewStrands,
  studioHealAwaitingApprovalStaleRfr,
  studioHealPhantomRerender,
  studioHealSharedRenderStrand,
  studioHealPartialRenderStall,
  studioHealLiveFailedPublishStatus,
  studioHealTtd0RouteBlankDraft,
  studioHealTtdProcessingMissingPublishId,
  studioHealFacebookRateLimitRearm,
  studioHealFailedStatuses,
  studioHealAmbiguousInstagramReelFailure as native_studioHealAmbiguousInstagramReelFailure,
  studioHealIgCarouselTooManyChildren,
  studioHealIgCarouselChildVerificationRace as native_studioHealIgCarouselChildVerificationRace,
  studioHealIgCarouselChildPollFailure as native_studioHealIgCarouselChildPollFailure,
  studioHealIgCarouselRateLimit,
  studioEnsureNativePublishSlides,
  studioSupabaseWriteThroughAirtableMutation,
} from "./worker-functions-01.mjs";
import {
  studioAdmitRenderQueue,
  studioHealEscalatedProduce,
  item4PulsePipelineStage,
  handleRr2ReviewDecision,
  item4DrainAllPendingWork,
  item4HealPendingVibeMasterTransfer,
  prepareItem4Variants,
  getItem4Variants,
  item4HealTimelineAutoPrepare,
  item4HealIncompletePreparingVariants,
  getItem4WorkspaceStatus,
  getOrCreateProductionRequestForIdea,
  approveStoryFirstAutomaticHandoff,
  loadAuthorizedProductionRequest,
  createProductionRequestFromBody,
  listProductionRequests,
  getProductionRequest,
  updateProductionRequest,
  productionRequestBridgePreflightRoute,
  productionRequestPromotionRecordIdFromPath,
  applyPromotedTimedScriptRoute,
  syncProductionRequestDirectivesRoute,
  generateItem4PreProductionAiMaster,
  studioRecomputeInsightsLearned,
  getInsightsWatchlist,
  putInsightsWatchlist,
  getInsightsConnections,
  getInsightsPosts,
  postInsightsChat,
  getInsightsBestTimes,
  getInsightsCaptions,
  getInsightsSimilarTimes,
  postInsightsSimilarTimesSweep,
  studioSweepPublishedInsights,
  studioDiscoverYoutubeChicagoCreators,
  postInsightsDiscover,
  engagementDeps,
  getEngagementSettings,
  putEngagementSettings,
  postEngagementDiscover,
  getEngagementRecommendations,
  postEngagementAction,
  getEngagementInsights,
  postPlaceReviewsDiscover,
  getPlaceReviews,
  postPlaceReviewAction,
  promoteProductionRequestViaI3I4,
  finalizeProductionRequestPromotion,
  studioNyc20261121HandoffCron,
  studioRecoverFreeSkylineFerryFanoutCron,
  studioRecoverEmptyPlatformOutputCron,
  studioResumeFreeSkylineHeldProduceCron,
  promoteIdeaViaI3I4,
  ideaPhotoListeningSessionRoute,
  getAuthorizedIdeaRoute,
  autoListenOpenPhotoIdeas,
  watchIdeaPhotosRoute,
  matchIdeaPhotosRoute,
  proposeScriptedShortRoute,
  reviseScriptedShortRoute,
  acceptScriptedShortRoute,
  planVibeCutRoute,
  anotherVibeCutRoute,
  createIdeaTimedScriptRoute,
} from "./worker-functions-02.mjs";
import {
  scanIdeaPhotoMatchingQuality,
  rankStillsForIdeaPhotoWait,
  runWaitingIdeaPhotoMatches,
  listContent,
  listOutputScheduleGrid,
  readStudioSupabaseSyncLast,
  studioSyncSupabasePipelineReads,
  getStudioSupabaseSyncStatus,
  getStudioSupabaseMirrorCheck,
  getStudioSupabaseAuthProve,
  postStudioSupabaseSync,
  warmOldestStudioReadSnapshot,
  listOutputs,
  listMusic,
  toggleMusicFavorite,
  deleteMusicLibraryTrack,
  uploadMusicLibraryTracks,
  listAssetLibrary,
  manualLibraryClassificationRoute,
  uploadAssetLibraryItems,
  linkIdeaUploadedAssets,
  storyFirstSceneMediaRoute,
  assignLibraryAssetProfile,
  classifyAllLibraryAssets,
  studioHealStaleLibraryClassification,
  renameAssetLibraryItem,
  deleteAssetLibraryItem,
  patchAssetLibraryDuration,
  releasePublishedLibraryFile,
  studioSweepPostPublishMediaRelease,
  musicPreview,
  item4RecoverStaleR2BaselineReads,
  deferItem4MakeHardening,
  item4EnsureR2StudioExactSourceGuard,
  item4EnsureP3StudioSourceAuthority,
  item4EnsureP3SingleParentRoute,
  mediaAssetImagePreview,
  mediaAssetVideoStream,
  outputPreview,
  fetchGoogleDriveVideo,
  copyDriveVideoHeaders,
  listPhase6Voices,
  phase6VoicePreview,
  getOutputCreative,
  updateOutputCreative,
  phase6RestoreProductionReviewReady,
  getOutputCreativeHandoffStatus,
  continueOutputCreativeHandoff,
  studioPrepareVisualVoiceoverCanary,
  cadenceScheduleSync,
  studioHealPromotedMissingFanout,
  continueParkedProductionAfterPromote,
  cadenceRepairInProgress,
  cadenceHasRenderWork,
  studioFirstLinkedId,
  advanceStudioProductionOutputs,
  pulseOnDemandRenderChain,
  pulseOnDemandPublishChain,
  pulseOnDemandMediaChain,
  pulseOnDemandCarouselChain,
  pulseOnDemandR2B,
  pulseOnDemandMakeAdminBridge,
  handleR5DoneCallback,
  cadenceHasPublishWork,
  cadenceSetActive,
  studioTiktokComplete,
} from "./worker-functions-03.mjs";
import { auditReel368Holds } from "./facebook-reel-368-audit.mjs";
import { qaInstagramCarouselMaintenance } from "./qa-instagram-carousel-maintenance.mjs";
import { auditStaleInstagramReels, verifySavedInstagramContainer } from "./qa-ig-stale-upload.mjs";
import { igPublishLeaseEnabled, mutateIgPublishLease, readIgPublishLease, fenceStaleIgPreRemoteLease, markIgLeaseRecovered, verifyIgLeaseRunnerHealth } from "./qa-ig-publish-lease.mjs";
import { verifyAuthenticatedInstagramReceipt } from "./exception-recovery-authenticated-receipt.mjs";
import { studioActivePipelineSettings } from "./worker-functions-03.mjs";
import {
  healStaleManualFlagsOnPublishedRecord,
  healYoutubeManualWithLiveVideoRecord,
  studioReconcileYoutubePublishes,
  studioReconcileYoutubeUploadProcessing as native_studioReconcileYoutubeUploadProcessing,
  studioReconcileTiktokDrafts,
  studioReconcileTiktokProcessing,
  studioReconcileFacebookPhotos,
  studioReconcileFacebookPhotoFinalizes,
  studioReconcileFacebookReelFinalizes,
  studioReconcileInstagramCarousels,
  studioReconcileOverdueScheduledPublishes,
  studioHealApprovedMissingSchedule,
  studioHealStoryCompanionDrift,
  studioScheduleReservationQualitySweep,
  studioScheduleReservationQualityLatest,
  studioReconcileApprovedPublishes,
  studioQualityAuditApprovedPastDue,
  studioReconcileFacebookVideoCovers,
  studioReconcilePublishingInstagramStories as native_studioReconcilePublishingInstagramStories,
  studioReconcilePublishingInstagramReels as native_studioReconcilePublishingInstagramReels,
  studioCheckStaleInstagramReelContainers,
  studioRecoverFencedIgStaleUpload,
  studioReconcileFacebookSlideshows,
  studioReconcileFacebookReels as native_studioReconcileFacebookReels,
  startScheduleRegenJob,
  getScheduleRegenJobStatus,
  getStudioScheduleSettings,
  putStudioScheduleSettings,
  getApproveAllJobStatus,
  factoryBatchStatusRoute,
  factoryBatchSubmitRoute,
  factoryBatchCronResume,
  factoryBatchProcess,
  studioResumeApproveAllJobs,
  studioEnqueueOvernightScheduleRegenJobs,
  studioResumeScheduleRegenJobs,
  approveAllOutputsForPublishing,
  reviewOutputCreative,
  getRecordRoute,
  getOutputRoute,
  readStudioProfilesOverviewSnapshot,
  refreshStudioProfilesOverviewSnapshot,
  runHomeInventoryQualityAudit,
  profilesOverview,
  startProfilesOverviewForceRefresh,
  getProfilesOverviewRefreshStatus,
  dashboard,
  adminRepairControlStatus,
  adminRepairControl,
  adminMakeDeployPage,
  adminMakeDeploy,
  startStudioIdeaGeneration,
  studioIdeaGenerationStatus,
  chicagoNowParts,
  getStudioDeskInventory,
  getStudioApprovedPastDueTriage,
  getStudioExceptionRecoveryCenter,
  getStudioExceptionRecoveryConversation,
  getStudioExceptionRecoveryPreflight,
  getStudioExceptionRecoveryReceipt,
  getStudioExceptionRecoveryCounts,
  getStudioPublicationRecoveryHistory,
  studioPublicationRecoveryCron,
  runStudioExceptionRecoveryAction,
  getStudioDeskActivity,
  getStudioAiApiStatus,
  patchStudioAiApiPreference,
  patchStudioDeskMode,
  patchLibraryCrossScope,
  getStudioCompressionStatus,
  getStudioOperationsQueue,
  getFactoryDesk,
  mutateFactoryDesk,
  factoryResumeProducerRevisions,
  factoryVerifyProducerRevisions,
  pauseStudioOperationsQueueItem,
  reorderStudioOperationsRenderQueue,
  prepareIdeaToReview,
  advanceVibeCutToReview,
  getStudioOperations,
  getStudioOperationsProfiles,
  patchStudioOperationsProfile,
  studioProfileCreativeGuidance,
  studioOwnerGlobalGenerationGuidance,
  studioHealAutonomousRevisionLock,
  studioHealPromotedOrphanIdeas,
  studioReadyProductionCronResume,
  getStudioReadyProductionDiagnostic,
  runStudioAutonomousProduce,
  runStudioDailyIdeas,
  kickStudioOutputPublish,
  scheduleStudioPublishOutput,
  studioQualityScheduleHeldMetaSpam,
  markStudioYoutubeComplete,
  markStudioTiktokComplete,
  markStudioMetaComplete,
  resendStudioTiktokDraft,
  republishStudioMeta,
  markStudioOutputPublished,
  pulseA1SForDriveFile,
  pulseM1ResetRenderUrls,
  pulseR2BRetryAssetSelection,
  pulseMakeAdminBridgeQueue,
  pulseAudioLeadingSilence,
  pulseStudioLibraryIntake,
  getStudioLibraryIntakeStatus,
} from "./worker-functions-04.mjs";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=UTF-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const STUDIO_DEFAULT_MUSIC_VOLUME = 0.6;
const STUDIO_DEFAULT_DUCKED_MUSIC_VOLUME = 0.0504;

export default {
  async fetch(request, env, ctx) {
    try { ctx?.waitUntil?.(persistEgressRollup(env).catch(() => {})); } catch {}
    env = attachIdeaAdmissionEvents(concurrentRenderReleaseEnv(productionModeReleaseEnv(env)),ctx);
    try {
      const url = new URL(request.url);
      if (url.pathname.startsWith("/api/internal/qa-agent/"))
        return await handleQaAgentRoute({request,url,env,respond,fetchHistoricalDrive:fetchGoogleDriveVideo,
          readCorrectiveBytes:(media,key,size)=>readClaimQualityPreview(media,key,size,{
            previewBucket:env.QA_RENDER_PREVIEWS,
            getSecret:async()=>{
              const settings=await studioActivePipelineSettings(env,["R2_UPLOAD_WORKER_SECRET"],undefined,{requireSupabase:true});
              return settings.R2_UPLOAD_WORKER_SECRET;
            }
          })});

      if (request.method === "OPTIONS") {
        return corsPreflight(request, env);
      }
      const dedicatedRoute = dedicatedProductionRoute(url.pathname, request.method);
      if (dedicatedRoute) {
        if (!dedicatedRoute.allowed || !dedicatedRouteEnabled(env,dedicatedRoute))
          throw new HttpError(405, "Dedicated Production route is unavailable");
        // Only the exact allowlisted alias is normalized. Verify the typed owner
        // after authentication, before any shared handler is executed.
        url.pathname = dedicatedRoute.path;
      }

      const isMusicPreviewRoute = /^\/api\/music\/rec[A-Za-z0-9]+\/preview$/.test(url.pathname);
      const isVoicePreviewRoute = /^\/api\/voices\/[A-Za-z0-9_-]+\/preview$/.test(url.pathname);
      const isMediaAssetPreviewRoute = /^\/api\/media-assets\/rec[A-Za-z0-9]+\/preview$/.test(url.pathname);
      const isMediaAssetStreamRoute = /^\/api\/media-assets\/rec[A-Za-z0-9]+\/stream$/.test(url.pathname);
      const isPublicBrandWatermarkRoute = url.pathname === "/api/public/branding/watermark.png";
      const isMediaLibraryStillsRoute = url.pathname === "/api/media-assets/library-stills";
      const isProfilesOverviewRefreshRoute = url.pathname === "/api/profiles/overview/refresh";
      const isProfilesOverviewRefreshStatusRoute = url.pathname === "/api/profiles/overview/refresh-status";
      const isIdeaRecordRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+$/.test(url.pathname);
      const heldIdeaDraftMatch = /^\/api\/ideas\/(rec[A-Za-z0-9]{14})\/held-draft-media\/(rec[A-Za-z0-9]{14})$/.exec(url.pathname);
      const isIdeaHoldRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+\/hold$/.test(url.pathname);
      const isIdeaRestoreRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+\/restore$/.test(url.pathname);
      const isIdeaPromoteRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+\/promote$/.test(url.pathname);
      const isIdeaWatchPhotosRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+\/watch-photos$/.test(url.pathname);
      const isIdeaWebPhotosRoute = IDEA_WEB_PHOTOS_ROUTE.test(url.pathname);
      const isIdeaUploadedAssetsRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+\/uploaded-assets$/.test(url.pathname);
      const isIdeaPhotoListeningSessionRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+\/photo-listening-session$/.test(url.pathname);
      const isIdeaMatchPhotosRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+\/match-photos$/.test(url.pathname);
      const isIdeaTimedScriptRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+\/timed-script$/.test(url.pathname);
      const isVibeCutPlanRoute = url.pathname === "/api/vibe-cut/plan";
      const isVibeCutAnotherRoute = url.pathname === "/api/vibe-cut/another";
      const isIdeaLibrarySuggestionsRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+\/library-suggestions$/.test(url.pathname);
      const ideaLibraryOverrideMatch = /^\/api\/ideas\/(rec[A-Za-z0-9]+)\/library-overlay-override\/(rec[A-Za-z0-9]+)$/.exec(url.pathname);
      const isIdeaProductionRequestRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+\/production-request$/.test(url.pathname);
      const isIdeaGenerateRoute = url.pathname === "/api/ideas/generate";
      const isScriptedShortProposeRoute = url.pathname === "/api/scripted-short/propose";
      const isScriptedShortReviseRoute = url.pathname === "/api/scripted-short/revise";
      const isScriptedShortAcceptRoute = url.pathname === "/api/scripted-short/accept";
      const storyboardHandoffMatch = /^\/api\/ideas\/(rec[A-Za-z0-9]{14})\/storyboard-handoff$/.exec(url.pathname);
      const isIdeaGenerateStatusRoute = /^\/api\/ideas\/generate\/rec[A-Za-z0-9]+$/.test(url.pathname);
      const customerRecoveryRoute=/^\/api\/(production-requests|outputs)\/(rec[A-Za-z0-9]{14})\/recovery$/.exec(url.pathname);
      const isProductionRequestRecordRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+$/.test(url.pathname);
      const isProducerConversationRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/producer-conversation$/.test(url.pathname);
      const isProductionRequestPromoteRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/promote$/.test(url.pathname);
      const isVibeCutToReviewRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/vibe-to-review$/.test(url.pathname);
      const isProductionRequestBridgePreflightRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/bridge-preflight$/.test(url.pathname);
      const isProductionRequestSyncDirectivesRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/sync-directives$/.test(url.pathname);
      const isProductionRequestTimedScriptRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/timed-script$/.test(url.pathname);
      const isProductionRequestCollectionRoute = url.pathname === "/api/production-requests";
      const isProductionRequestOutputsRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/outputs$/.test(url.pathname);
      const isProductionRequestAiMastersRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/generate-ai-masters$/.test(url.pathname);
      const isItem4AssetsRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/assets$/.test(url.pathname);
      const isItem4LibraryAssetsRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/assets\/library$/.test(url.pathname);
      const isItem4AssetsReorderRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/assets\/reorder$/.test(url.pathname);
      const isItem4UploadSessionRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/assets\/upload-session$/.test(url.pathname);
      const isItem4UploadSessionPartRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/assets\/upload-session\/[A-Za-z0-9_-]+\/parts\/\d+$/.test(url.pathname);
      const isItem4UploadSessionCompleteRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/assets\/upload-session\/[A-Za-z0-9_-]+\/complete$/.test(url.pathname);
      const isItem4UploadSessionAbortRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/assets\/upload-session\/[A-Za-z0-9_-]+$/.test(url.pathname)
        && !isItem4UploadSessionPartRoute
        && !isItem4UploadSessionCompleteRoute;
      const isItem4AssetPosterRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/assets\/[A-Za-z0-9_-]+\/poster$/.test(url.pathname);
      const isItem4AssetRecordRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/assets\/[A-Za-z0-9_-]+$/.test(url.pathname)
        && !isItem4LibraryAssetsRoute
        && !isItem4AssetsReorderRoute
        && !isItem4AssetPosterRoute
        && !isItem4UploadSessionRoute
        && !isItem4UploadSessionAbortRoute;
      const isItem4PlanRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/plan$/.test(url.pathname);
      const isItem4StatusRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/item4$/.test(url.pathname);
      const isItem4VariantsRoute = /^\/api\/production-requests\/rec[A-Za-z0-9]+\/variants$/.test(url.pathname);
      const isProductionRequestOutputRecordRoute = /^\/api\/production-request-outputs\/rec[A-Za-z0-9]+$/.test(url.pathname);
      const isOutputPreviewRoute = /^\/api\/outputs\/rec[A-Za-z0-9]+\/preview$/.test(url.pathname);
      const isFactoryOutputPreviewRoute = /^\/api\/factory\/outputs\/rec[A-Za-z0-9]{14}\/preview$/.test(url.pathname);
      const isFactoryGallerySlidesRoute = /^\/api\/factory\/outputs\/rec[A-Za-z0-9]{14}\/slides$/.test(url.pathname);
      const isReviewAttemptPreviewRoute = /^\/api\/rendering-review\/outputs\/rec[A-Za-z0-9]{14}\/attempts\/[A-Za-z0-9_-]{8,120}\/preview$/.test(url.pathname);
      const isOutputScheduleGridRoute = url.pathname === "/api/outputs/schedule-grid";
      const isOutputCreativeRoute = /^\/api\/outputs\/rec[A-Za-z0-9]+\/creative$/.test(url.pathname);
      const isOutputCreativeReviewRoute = /^\/api\/outputs\/rec[A-Za-z0-9]+\/creative\/review$/.test(url.pathname);
      const isOutputApproveAllRoute = url.pathname === "/api/outputs/approve-all";
      const isScheduleRegenRoute = url.pathname === "/api/outputs/schedule-regen";
      const isScheduleSettingsRoute = url.pathname === "/api/operations/schedule-settings";
      const isOutputTiktokCompleteRoute = /^\/api\/outputs\/rec[A-Za-z0-9]+\/tiktok-complete$/.test(url.pathname);
      const isOutputTiktokResendRoute = /^\/api\/outputs\/rec[A-Za-z0-9]+\/tiktok-resend$/.test(url.pathname);
      const isOutputYoutubeCompleteRoute = /^\/api\/outputs\/rec[A-Za-z0-9]+\/youtube-complete$/.test(url.pathname);
      const isOutputMetaCompleteRoute = /^\/api\/outputs\/rec[A-Za-z0-9]+\/meta-complete$/.test(url.pathname);
      const isOutputMetaRepublishRoute = /^\/api\/outputs\/rec[A-Za-z0-9]+\/meta-republish$/.test(url.pathname);
      const isOutputCreativeContinueRoute = /^\/api\/outputs\/rec[A-Za-z0-9]+\/creative\/render\/continue$/.test(url.pathname);
      const isOutputCreativeHandoffStatusRoute = /^\/api\/outputs\/rec[A-Za-z0-9]+\/creative\/handoff\/status$/.test(url.pathname);
      const isAdminMakeDeployRoute = url.pathname === "/api/admin/make-deploy";
      const isAdminFbPublicDiagnosticRoute = url.pathname === "/api/admin/fb-public-diagnostic";
      const isAdminRepairControlRoute = url.pathname === "/api/admin/repair/control";
      const isAdminVisualVoiceoverCanaryRoute = url.pathname === "/api/admin/visual-voiceover-canary";
      const isOperationsRoute = url.pathname === "/api/operations";
      const isReadyProductionDiagnosticRoute = url.pathname === "/api/admin/ready-production-diagnostic";
      const isOperationsProfilesListRoute = url.pathname === "/api/operations/profiles";
      const isOperationsCreativeRoute = /^\/api\/operations\/profiles\/rec[A-Za-z0-9]+\/creative$/.test(url.pathname);
      const isOperationsGlobalCreativeRoute = url.pathname === "/api/operations/owner-global-creative";
      const isAdminMediaEligibilityRoute = url.pathname === "/api/operations/media-eligibility" || /^\/api\/operations\/media-eligibility\/rec[A-Za-z0-9]{14}\/(eligible|overlay)$/.test(url.pathname);
      const isAdminPublishingHoldsRoute = url.pathname === "/api/operations/publishing-holds" ||
        /^\/api\/operations\/publishing-holds\/rec[A-Za-z0-9]{14}\/release$/.test(url.pathname);
      const isOperationsQueueRoute = url.pathname === "/api/operations/queue";
      const isOperationsQueuePauseRoute = url.pathname === "/api/operations/queue/pause";
      const isOperationsQueueReorderRoute = url.pathname === "/api/operations/queue/reorder";
      const isFactoryDeskRoute = url.pathname === "/api/factory/desk";
      const isFactoryBatchRoute = url.pathname === "/api/factory/approval-batches";
      const isOperationsProfileRoute = /^\/api\/operations\/profiles\/rec[A-Za-z0-9]+$/.test(url.pathname);
      const isIdeaPrepareToReviewRoute = /^\/api\/ideas\/rec[A-Za-z0-9]+\/prepare-to-review$/.test(url.pathname);
      const isProfileSetupRoute = /^\/api\/profiles\/rec[A-Za-z0-9]+\/setup$/.test(url.pathname);
      const isProfilePlatformValidateRoute = /^\/api\/profiles\/rec[A-Za-z0-9]+\/platforms\/(instagram|tiktok|youtube|facebook)\/validate$/.test(url.pathname);
      const isOperationsDailyIdeasRoute = url.pathname === "/api/operations/ideas/run-daily";
      const isOperationsAutonomousRoute = url.pathname === "/api/operations/ideas/run-autonomous";
      const isOperationsOutputScheduleRoute = /^\/api\/operations\/outputs\/rec[A-Za-z0-9]+\/schedule$/.test(url.pathname);
      const isOperationsOutputPublishedRoute = /^\/api\/operations\/outputs\/rec[A-Za-z0-9]+\/published$/.test(url.pathname);
      const isOperationsOutputPublishKickRoute = /^\/api\/operations\/outputs\/rec[A-Za-z0-9]+\/publish-kick$/.test(url.pathname);
      const isOperationsCompressRoute = url.pathname === "/api/operations/compress";
      const isOperationsCompressionStatusRoute = url.pathname === "/api/operations/compression";
      const isOpsAzNavyPierKickRoute = url.pathname === "/api/ops/az-navy-pier-kick";
      const isOpsMiamiTikTokSecretRoute = url.pathname === "/api/ops/tiktok/miami/pipeline-secret";
      const isOpsDeskInventoryRoute = url.pathname === "/api/ops/desk/inventory";
      const isQaRoute = url.pathname.startsWith("/api/admin/qa/");
      const isAdminApprovedPastDueTriageRoute = url.pathname === "/api/admin/approved-past-due/triage";
      const isAdminExceptionRecoveryRoute = url.pathname === "/api/admin/exception-recovery";
      const isAdminExceptionConversationRoute = /^\/api\/admin\/exception-recovery\/rec[A-Za-z0-9]{14}\/conversation$/.test(url.pathname);
      const isAdminExceptionPreflightRoute = /^\/api\/admin\/exception-recovery\/rec[A-Za-z0-9]{14}\/preflight$/.test(url.pathname);
      const isAdminExceptionConversationWrite = isAdminExceptionConversationRoute && request.method === "POST";
      const isAdminExceptionReceiptRoute = /^\/api\/admin\/exception-recovery\/rec[A-Za-z0-9]{14}\/receipt$/.test(url.pathname);
      const isAdminExceptionCountsRoute = url.pathname === "/api/admin/exception-recovery/counts";
      const isAdminExceptionHistoryRoute = url.pathname === "/api/admin/exception-recovery/history";
      const isAdminExceptionActionRoute = /^\/api\/admin\/exception-recovery\/rec[A-Za-z0-9]{14}\/actions$/.test(url.pathname);
      const isAdminExceptionActionWrite = isAdminExceptionActionRoute && request.method === "POST";
      const isOpsDeskActivityRoute = url.pathname === "/api/ops/desk/activity";
      const isOpsDeskModeRoute = url.pathname === "/api/ops/desk/mode";
      const isOpsSupabaseSyncRoute = url.pathname === "/api/ops/supabase/sync";
      const isOpsSupabaseMirrorCheckRoute = url.pathname === "/api/ops/supabase/mirror-check";
      const isOpsSupabaseAuthProveRoute = url.pathname === "/api/ops/supabase/auth-prove";
      const isAiApiRoute = url.pathname === "/api/ai-api";
      const isOpsLibraryCrossScopeRoute = url.pathname === "/api/ops/library/cross-scope";
      const isOperationsResetRenderUrlsRoute = url.pathname === "/api/operations/reset-render-urls";
      const isOperationsRetryAssetSelectionRoute = url.pathname === "/api/operations/retry-asset-selection";
      const isOperationsMakeAdminBridgeRoute = url.pathname === "/api/operations/make-admin-bridge";
      const isOperationsIntakeRoute = url.pathname === "/api/operations/intake";
      const isOperationsAudioLeadingSilenceRoute = url.pathname === "/api/operations/audio-leading-silence";
      const isProfileSetupCollectionRoute = url.pathname === "/api/profile-setup";
      const isProfileSetupRecordRoute = /^\/api\/profile-setup\/rec[A-Za-z0-9]+$/.test(url.pathname);
      const isProfileSetupPlatformRoute = /^\/api\/profile-setup\/rec[A-Za-z0-9]+\/platform\/(instagram|facebook|youtube|tiktok)$/.test(url.pathname);
      const isProfileSetupActivateRoute = /^\/api\/profile-setup\/rec[A-Za-z0-9]+\/activate$/.test(url.pathname);
      const isInsightsBestTimesRoute = url.pathname === "/api/insights/best-times";
      const isInsightsSimilarTimesRoute = url.pathname === "/api/insights/similar-times";
      const isInsightsCaptionsRoute = url.pathname === "/api/insights/captions";
      const isInsightsDiscoverRoute = url.pathname === "/api/insights/discover";
      const isInsightsWatchlistRoute = url.pathname === "/api/insights/watchlist";
      const isInsightsChatRoute = url.pathname === "/api/insights/chat";
      const isInsightsPostsRoute = url.pathname === "/api/insights/posts";
      const isInsightsConnectionsRoute = url.pathname === "/api/insights/connections";
      const isEngagementCapabilitiesRoute = url.pathname === "/api/engagement/capabilities";
      const isEngagementSettingsRoute = url.pathname === "/api/engagement/settings";
      const isEngagementDiscoverRoute = url.pathname === "/api/engagement/discover";
      const isEngagementRecommendationsRoute = url.pathname === "/api/engagement/recommendations";
      const isEngagementActionsRoute = url.pathname === "/api/engagement/actions";
      const isEngagementInsightsRoute = url.pathname === "/api/engagement/insights";
      const isEngagementHistoryRoute = url.pathname === "/api/engagement/history";
      const isPlaceReviewsDiscoverRoute = url.pathname === "/api/engagement/place-reviews/discover";
      const isPlaceReviewsRoute = url.pathname === "/api/engagement/place-reviews";
      const isPlaceReviewsActionsRoute = url.pathname === "/api/engagement/place-reviews/actions";
      const isR5DoneHookRoute = url.pathname === "/api/hooks/r5-done";
      const isRr2HookRoute = url.pathname === "/api/hooks/rr2";
      const isVoiceCatalogRoute = url.pathname === "/api/voices";
      const isMusicLibraryRoute = url.pathname === "/api/music";
      const isMusicLibraryUploadWrite = isMusicLibraryRoute && request.method === "POST";
      const isMusicFavoriteRoute = /^\/api\/music\/rec[A-Za-z0-9]+\/favorite$/.test(url.pathname);
      const isMusicFavoriteWrite = isMusicFavoriteRoute && request.method === "PATCH";
      const isMusicRecordRoute = /^\/api\/music\/rec[A-Za-z0-9]+$/.test(url.pathname);
      const isMusicDeleteWrite = isMusicRecordRoute && request.method === "DELETE";
      const isStoryFirstSceneMediaRoute = /^\/api\/story-first\/ideas\/rec[A-Za-z0-9]+\/scenes\/[1-9]\d*\/(generate|accept|decline|preview\/aipre[A-Za-z0-9]+|video\/(?:quote|start|status|preview|accept|decline|recover|reconcile-unbilled))$/.test(url.pathname);
      const isAssetLibraryRoute = url.pathname === "/api/library";
      const isAssetLibraryUploadWrite = isAssetLibraryRoute && request.method === "POST";
      const isAssetLibraryRecordRoute = /^\/api\/library\/rec[A-Za-z0-9]+$/.test(url.pathname);
      const isAssetLibraryManualClassificationRoute =
        /^\/api\/library\/rec[A-Za-z0-9]+\/manual-classification$/.test(url.pathname) ||
        url.pathname === "/api/library/manual-classification";
      const isAssetLibraryManualClassificationWrite =
        isAssetLibraryManualClassificationRoute && ["POST", "PATCH"].includes(request.method);
      const isAssetLibraryDeleteWrite = isAssetLibraryRecordRoute && request.method === "DELETE";
      const isAssetLibraryRenameWrite = isAssetLibraryRecordRoute && request.method === "PATCH";
      const isAssetLibraryProfileRoute = /^\/api\/library\/rec[A-Za-z0-9]+\/profile$/.test(url.pathname);
      const isAssetLibraryProfileWrite = isAssetLibraryProfileRoute && request.method === "POST";
      const isAssetLibraryClassifyAllWrite = url.pathname === "/api/library/classify-all" && request.method === "POST";
      const isAssetLibraryDurationRoute = /^\/api\/library\/rec[A-Za-z0-9]+\/duration$/.test(url.pathname);
      const isAssetLibraryDurationWrite = isAssetLibraryDurationRoute && request.method === "POST";
      const isPublishedLibraryReleaseRoute = /^\/api\/library\/published\/rec[A-Za-z0-9]+\/release-file$/.test(url.pathname);
      const isPublishedLibraryReleaseWrite = isPublishedLibraryReleaseRoute && request.method === "POST";
      const isProfilesOverviewRefreshWrite = isProfilesOverviewRefreshRoute && request.method === "POST";
      const isProfilesOverviewSummaryReconcileWrite =
        url.pathname === "/api/profiles/overview/summary/reconcile" && request.method === "POST";
      const isIdeaCreateRoute = url.pathname === "/api/ideas" && request.method === "POST";
      const isIdeaGenerateWrite = isIdeaGenerateRoute && request.method === "POST";
      const isScriptedShortProposeWrite = isScriptedShortProposeRoute && request.method === "POST";
      const isScriptedShortReviseWrite = isScriptedShortReviseRoute && request.method === "POST";
      const isScriptedShortAcceptWrite = isScriptedShortAcceptRoute && request.method === "POST";
      const isIdeaEditRoute = isIdeaRecordRoute && request.method === "PATCH";
      const isIdeaDeleteRoute = isIdeaRecordRoute && request.method === "DELETE";
      const isIdeaHoldWrite = (isIdeaHoldRoute || isIdeaRestoreRoute) && request.method === "POST";
      const isIdeaPromoteWrite = isIdeaPromoteRoute && request.method === "POST";
      const isIdeaPrepareToReviewWrite = isIdeaPrepareToReviewRoute && request.method === "POST";
      const isOperationsQueuePauseWrite = isOperationsQueuePauseRoute && request.method === "POST";
      const isOperationsQueueReorderWrite = isOperationsQueueReorderRoute && request.method === "POST";
      const isFactoryDeskWrite = isFactoryDeskRoute && request.method === "POST";
      const isFactoryBatchWrite = isFactoryBatchRoute && request.method === "POST";
      const isIdeaWatchPhotosWrite = isIdeaWatchPhotosRoute && request.method === "POST";
      const isIdeaWebPhotosWrite = isIdeaWebPhotosRoute && request.method === "POST";
      const isIdeaUploadedAssetsWrite = isIdeaUploadedAssetsRoute && request.method === "POST";
      const isIdeaPhotoListeningSessionWrite = isIdeaPhotoListeningSessionRoute && request.method === "POST";
      const isIdeaMatchPhotosWrite = isIdeaMatchPhotosRoute && request.method === "POST";
      const isIdeaTimedScriptWrite = isIdeaTimedScriptRoute && request.method === "POST";
      const isProductionRequestCreateWrite =
        (isIdeaProductionRequestRoute || isProductionRequestCollectionRoute) && request.method === "POST";
      const isProductionRequestEditWrite = isProductionRequestRecordRoute && request.method === "PATCH";
      const isProducerConversationWrite = isProducerConversationRoute && request.method === "POST";
      const isProductionRequestPromoteWrite = isProductionRequestPromoteRoute && request.method === "POST";
      const isVibeCutToReviewWrite = isVibeCutToReviewRoute && request.method === "POST";
      const isProductionRequestSyncDirectivesWrite = isProductionRequestSyncDirectivesRoute && request.method === "POST";
      const isProductionRequestTimedScriptWrite = isProductionRequestTimedScriptRoute && request.method === "POST";
      const isProductionRequestOutputsSyncWrite = isProductionRequestOutputsRoute && request.method === "PUT";
      const isItem4AssetsUploadWrite = isItem4AssetsRoute && request.method === "POST";
      const isItem4LibraryAssetsWrite = isItem4LibraryAssetsRoute && request.method === "POST";
      const isItem4AssetsReorderWrite = isItem4AssetsReorderRoute && request.method === "POST";
      const isItem4UploadSessionWrite = isItem4UploadSessionRoute && request.method === "POST";
      const isItem4UploadSessionPartWrite = isItem4UploadSessionPartRoute && request.method === "PUT";
      const isItem4UploadSessionCompleteWrite = isItem4UploadSessionCompleteRoute && request.method === "POST";
      const isItem4UploadSessionAbortWrite = isItem4UploadSessionAbortRoute && request.method === "DELETE";
      const isItem4AssetDeleteWrite = isItem4AssetRecordRoute && request.method === "DELETE";
      const isItem4AssetPosterWrite = isItem4AssetPosterRoute && request.method === "POST";
      const isItem4PlanWrite = isItem4PlanRoute && request.method === "POST";
      const isItem4VariantsWrite = isItem4VariantsRoute && request.method === "POST";
      const isProductionRequestOutputEditWrite = isProductionRequestOutputRecordRoute && request.method === "PATCH";
      const isOutputCreativeEditWrite = isOutputCreativeRoute && request.method === "PATCH";
      const isOutputCreativeReviewWrite = isOutputCreativeReviewRoute && request.method === "POST";
      const isOutputApproveAllWrite = isOutputApproveAllRoute && request.method === "POST";
      const isScheduleRegenWrite = isScheduleRegenRoute && request.method === "POST";
      const isScheduleSettingsWrite = isScheduleSettingsRoute && (request.method === "POST" || request.method === "PUT" || request.method === "PATCH");
      const isOutputTiktokCompleteWrite = isOutputTiktokCompleteRoute && request.method === "POST";
      const isOutputTiktokResendWrite = isOutputTiktokResendRoute && request.method === "POST";
      const isOutputYoutubeCompleteWrite = isOutputYoutubeCompleteRoute && request.method === "POST";
      const isOutputMetaCompleteWrite = isOutputMetaCompleteRoute && request.method === "POST";
      const isOutputMetaRepublishWrite = isOutputMetaRepublishRoute && request.method === "POST";
      const isOutputCreativeContinueWrite = isOutputCreativeContinueRoute && request.method === "POST";
      const isAdminMakeDeployWrite = isAdminMakeDeployRoute && request.method === "POST";
      const isAdminRepairControlWrite = isAdminRepairControlRoute && request.method === "POST";
      const isAdminVisualVoiceoverCanaryWrite = isAdminVisualVoiceoverCanaryRoute && request.method === "POST";
      const isOperationsProfileWrite = isOperationsProfileRoute && request.method === "PATCH";
      const isOperationsDailyIdeasWrite = isOperationsDailyIdeasRoute && request.method === "POST";
      const isOperationsAutonomousWrite = isOperationsAutonomousRoute && request.method === "POST";
      const isOperationsOutputScheduleWrite = isOperationsOutputScheduleRoute && request.method === "POST";
      const isOperationsOutputPublishedWrite = isOperationsOutputPublishedRoute && request.method === "POST";
      const isOperationsOutputPublishKickWrite = isOperationsOutputPublishKickRoute && request.method === "POST";
      const isOperationsCompressWrite = isOperationsCompressRoute && request.method === "POST";
      const isOpsAzNavyPierKickWrite = isOpsAzNavyPierKickRoute && request.method === "POST";
      const isOpsMiamiTikTokSecretWrite = isOpsMiamiTikTokSecretRoute && request.method === "POST";
      const isOpsDeskModeWrite = isOpsDeskModeRoute && request.method === "PATCH";
      const isOpsSupabaseSyncWrite = isOpsSupabaseSyncRoute && request.method === "POST";
      const isAiApiWrite = isAiApiRoute && request.method === "PATCH";
      const isOperationsResetRenderUrlsWrite = isOperationsResetRenderUrlsRoute && request.method === "POST";
      const isOperationsRetryAssetSelectionWrite = isOperationsRetryAssetSelectionRoute && request.method === "POST";
      const isOperationsMakeAdminBridgeWrite = isOperationsMakeAdminBridgeRoute && request.method === "POST";
      const isOperationsIntakeWrite = isOperationsIntakeRoute && request.method === "POST";
      const isOperationsAudioLeadingSilenceWrite = isOperationsAudioLeadingSilenceRoute && request.method === "POST";
      const isInsightsWatchlistWrite = isInsightsWatchlistRoute && (request.method === "POST" || request.method === "PATCH");
      const isInsightsSimilarTimesWrite = isInsightsSimilarTimesRoute && request.method === "POST";
      const isInsightsDiscoverWrite = isInsightsDiscoverRoute && request.method === "POST";
      const isInsightsChatWrite = isInsightsChatRoute && request.method === "POST";
      const isEngagementSettingsWrite = isEngagementSettingsRoute && (request.method === "POST" || request.method === "PATCH");
      const isEngagementDiscoverWrite = isEngagementDiscoverRoute && request.method === "POST";
      const isEngagementActionsWrite = isEngagementActionsRoute && request.method === "POST";
      const isPlaceReviewsDiscoverWrite = isPlaceReviewsDiscoverRoute && request.method === "POST";
      const isPlaceReviewsActionsWrite = isPlaceReviewsActionsRoute && request.method === "POST";
      // Exact Chicago review writes are authorized again by their protected handlers.
      // The old global Phase-2A allowlist must not reject them before inspection.
      const isInternalIgPublishLeasePost = request.method === "POST" &&
        /^\/(?:api\/)?internal\/quality\/ig-publish-lease$/.test(url.pathname);
      const isChicagoReviewPost = request.method === "POST" &&
        (/^\/api\/rendering-review\/outputs\/rec[A-Za-z0-9]{14}\/(?:producer-conversation|producer-proposal|commit-attempt|messages|next-revision-feedback|review-feedback|approve|factory-handoff|request-redo)$/.test(url.pathname) ||
         /^\/api\/rendering-review\/factory\/outputs\/rec[A-Za-z0-9]{14}\/request-changes$/.test(url.pathname) ||
         /^\/(?:api\/)?internal\/rendering-review\/(?:claim-render-job|launch-ledger|complete-attempt|qa-audio-rebind|ig-dispatch-claim|factory-handoff)$/.test(url.pathname));
      // The historical Phase-2A gate must not preempt separately protected
      // gallery selection, hold, one-shot C5/C6 or human creative handlers.
      // This predicate grants method admission ONLY; all flags/auth stay off.
      const isNativeGalleryControlledPost =
        isNativeGalleryControlledPostPath(url.pathname,request.method);
      // Method admission only; exact handler still requires its protected Runner
      // secret, original authenticated ledger, unchanged revision and expiry.
      const isExactZooFactoryResumePost = request.method === "POST" &&
        url.pathname === "/api/internal/factory/zoo3093-resume";
      const allowedMethod =
        isExactZooFactoryResumePost ||
        (customerRecoveryRoute && request.method === "POST") ||
        (isAdminMediaEligibilityRoute && request.method === "POST") ||
        isNativeGalleryControlledPost ||
        isChicagoReviewPost ||
        isInternalIgPublishLeasePost ||
        request.method === "GET" ||
        (request.method === "HEAD" && (isStoryFirstSceneMediaRoute || isMusicPreviewRoute || isMediaAssetPreviewRoute || isMediaAssetStreamRoute || isPublicBrandWatermarkRoute || isOutputPreviewRoute || isFactoryOutputPreviewRoute || isReviewAttemptPreviewRoute || isVoicePreviewRoute)) ||
        isProfilesOverviewRefreshWrite ||
        isProfilesOverviewSummaryReconcileWrite ||
        isNextWrite(url.pathname, request.method) ||
        isIdeaCreateRoute ||
        isIdeaGenerateWrite ||
        isScriptedShortProposeWrite ||
        isScriptedShortReviseWrite ||
        isScriptedShortAcceptWrite ||
        (storyboardHandoffMatch && request.method === "POST") ||
        (isStoryFirstSceneMediaRoute && request.method === "POST") ||
        (ideaLibraryOverrideMatch && request.method === "POST") ||
        isIdeaEditRoute ||
        isIdeaDeleteRoute ||
        isIdeaHoldWrite ||
        (heldIdeaDraftMatch && request.method === "POST") ||
        isIdeaPromoteWrite ||
        isIdeaPrepareToReviewWrite ||
        isIdeaWatchPhotosWrite ||
        isIdeaUploadedAssetsWrite ||
        isIdeaWebPhotosWrite ||
        isIdeaPhotoListeningSessionWrite ||
        isIdeaMatchPhotosWrite ||
        isIdeaTimedScriptWrite ||
        isProductionRequestCreateWrite ||
        isProductionRequestEditWrite ||
        isProducerConversationWrite ||
        isProductionRequestPromoteWrite ||
        isVibeCutToReviewWrite ||
        isProductionRequestSyncDirectivesWrite ||
        isProductionRequestTimedScriptWrite ||
        isProductionRequestOutputsSyncWrite ||
        isItem4AssetsUploadWrite ||
        isItem4LibraryAssetsWrite ||
        isItem4AssetsReorderWrite ||
        isItem4UploadSessionWrite ||
        isItem4UploadSessionPartWrite ||
        isItem4UploadSessionCompleteWrite ||
        isItem4UploadSessionAbortWrite ||
        isMusicLibraryUploadWrite ||
        isMusicFavoriteWrite ||
        isMusicDeleteWrite ||
        isAssetLibraryUploadWrite ||
        isAssetLibraryDeleteWrite ||
        isAssetLibraryRenameWrite ||
        isAssetLibraryManualClassificationWrite ||
        isAssetLibraryProfileWrite ||
        isAssetLibraryClassifyAllWrite ||
        isAssetLibraryDurationWrite ||
        isPublishedLibraryReleaseWrite ||
        (isProductionRequestAiMastersRoute && request.method === "POST") ||
        isItem4AssetDeleteWrite ||
        isItem4AssetPosterWrite ||
        isItem4PlanWrite ||
        isItem4VariantsWrite ||
        isProductionRequestOutputEditWrite ||
        isOutputCreativeEditWrite ||
        isOutputCreativeReviewWrite ||
        isOutputApproveAllWrite ||
        isScheduleRegenWrite ||
        isScheduleSettingsWrite ||
        isOutputTiktokCompleteWrite ||
        isOutputTiktokResendWrite ||
        isOutputYoutubeCompleteWrite ||
        isOutputMetaCompleteWrite ||
        isOutputMetaRepublishWrite ||
        isOutputCreativeContinueWrite ||
        (isAdminMakeDeployRoute && request.method === "GET") ||
        (isAdminRepairControlRoute && request.method === "GET") ||
        isVoiceCatalogRoute ||
        isAdminMakeDeployWrite ||
        isAdminRepairControlWrite ||
        isAdminVisualVoiceoverCanaryWrite ||
        isOperationsProfileWrite ||
        isOperationsDailyIdeasWrite ||
        isOperationsAutonomousWrite ||
        isOperationsQueuePauseWrite ||
        isOperationsQueueReorderWrite ||
        isFactoryDeskWrite ||
        isFactoryBatchWrite ||
        isOperationsOutputScheduleWrite ||
        isOperationsOutputPublishedWrite ||
        isOperationsOutputPublishKickWrite ||
        isOperationsCompressWrite ||
        isOpsAzNavyPierKickWrite ||
        isOpsMiamiTikTokSecretWrite ||
        isOpsDeskModeWrite ||
        isAdminExceptionConversationWrite ||
        isAdminExceptionActionWrite ||
        (isQaRoute && request.method === "POST") ||
        isOpsSupabaseSyncWrite ||
        isAiApiWrite ||
        isOperationsResetRenderUrlsWrite ||
        isOperationsRetryAssetSelectionWrite ||
        isOperationsMakeAdminBridgeWrite ||
        isOperationsIntakeWrite ||
        isOperationsAudioLeadingSilenceWrite ||
        isInsightsWatchlistWrite ||
        isInsightsSimilarTimesWrite ||
        isInsightsDiscoverWrite ||
        isInsightsChatWrite ||
        (isInsightsPostsRoute && request.method === "GET") ||
        (isInsightsConnectionsRoute && request.method === "GET") ||
        (isInsightsBestTimesRoute && request.method === "GET") ||
        (isInsightsSimilarTimesRoute && request.method === "GET") ||
        (isInsightsCaptionsRoute && request.method === "GET") ||
        (isInsightsWatchlistRoute && request.method === "GET") ||
        isEngagementSettingsWrite ||
        isEngagementDiscoverWrite ||
        isEngagementActionsWrite ||
        isPlaceReviewsDiscoverWrite ||
        isPlaceReviewsActionsWrite ||
        (isEngagementCapabilitiesRoute && request.method === "GET") ||
        (isEngagementSettingsRoute && request.method === "GET") ||
        (isEngagementRecommendationsRoute && request.method === "GET") ||
        (isEngagementInsightsRoute && request.method === "GET") ||
        (isEngagementHistoryRoute && request.method === "GET") ||
        (isPlaceReviewsRoute && request.method === "GET") ||
        (isR5DoneHookRoute && request.method === "POST") ||
        (isRr2HookRoute && (request.method === "GET" || request.method === "POST"));
      if (!allowedMethod) {
        return respond(request, env, { ok: false, error: "Method not allowed in Phase 2A" }, 405);
      }

      if (url.pathname === "/api/hooks/r5-done") {
        requireConfig(env);
        return await handleR5DoneCallback(request, env, ctx);
      }

      if (url.pathname === "/api/hooks/rr2") {
        requireConfig(env);
        return await handleRr2ReviewDecision(request, env, url);
      }

      if (url.pathname === "/api/hooks/ttd4" || url.pathname === "/studio/tiktok/complete") {
        requireConfig(env);
        return studioTiktokComplete(request, env);
      }

      if (url.pathname === "/health" || url.pathname === "/api/health") {
        const supabaseSyncLast = await readStudioSupabaseSyncLast(env).catch(() => null);
        const airtableActivity = await studioAirtableEgressWindow(env, 6).then((report) => report.activity).catch(() => ({
          ok: false,
          window_hours: 6,
          reason: "egress_unavailable",
          read_attempts: null,
          write_attempts: null,
          any_read: null,
          any_write: null,
          any_activity: null,
        }));
        return respond(request, env, {
          ok: true,
          service: "chicagoshining-studio-api",
          // Previous release: 0.10.995-produce-job-persist. Keep this audit
          // breadcrumb for legacy version-presence regression tests; the
          // authoritative live health version below is the new release.
          // Previous release: 0.10.996-produce-fair-recovery.
          // Previous release: 0.10.1224-fb-story-rts-cdn-arm-975a
          // Previous release: 0.10.1225-tt-handoff-manual-975a
          // Previous release: 0.10.1226-concurrent-dispatch-4403
          // Previous release: 0.10.1229-story-remix-4324
          // Previous release: 0.10.1232-pastdue-tt-drive-waiting-975a
          // Previous release: 0.10.1233-candidate-watch-volume
          // Previous release: 0.10.1234-pastdue-arm-guarded-975a
          // Previous release: 0.10.1235-pastdue-native-gallery-rebook-975a
          // Previous release: 0.10.1236-partial-render-stall
          // Previous release: 0.10.1237-partial-render-guard
          // Previous release: 0.10.1238-partial-render-priority
          // Previous release: 0.10.1239-pastdue-surge-clear-975a
          // Previous release: 0.10.1240-short-music-continues
          // Previous release: 0.10.1241-inprod-blank-render-requeue-975a
          // Previous release: 0.10.1242-idea-auto-admission-3094
          // Previous release: 0.10.1243-miami-gallery-prod-count-975a
          // Previous release: 0.10.1244-prepare-preserve-media-4273
          // Previous release: 0.10.1252-city-island-format-recovery-4522
          // Previous release: 0.10.1253-pastdue-guarded-finish-975a
          // Previous release: 0.10.1254-pastdue-reel-cdn-975a
          // Previous release: 0.10.1255-city-island-guarded-cron-4522
          // Previous release: 0.10.1256-pastdue-arm-note-admit-975a
          // Previous release: 0.10.1263-recovery-hold-clarity
          // Previous release: 0.10.1266-qa-preview-transport-3094
          // Previous release: 0.10.1267-pastdue-select-clock-975a
          // Previous release: 0.10.1268-pastdue-ttd1-minute-975a
          // Previous release: 0.10.1269-qa-retry-review-release-3094
          // Previous release: 0.10.1270-streamed-qa-preview-3094
          // Previous release: 0.10.1271-canonical-qa-preview-bucket-3094
          // Previous release: 0.10.1272-pastdue-story-expire-975a
          // Previous release: 0.10.1273-pastdue-zero-975a
          // Previous release: 0.10.1277-exact-photo-ownership-4615
          // Previous release: 0.10.1279-pastdue-sixteen-975a
          // Previous release: 0.10.1280-pastdue-auto-remain-975a
          // Previous release: 0.10.1281-pastdue-reel-stale-lock-975a
          // Previous release: 0.10.1282-pastdue-fb-photo-ids-975a
          // Previous release: 0.10.1283-pastdue-story-still-975a
          // Previous release: 0.10.1284-hialeah-photo-picker-3334
          // Previous release: 0.10.1285-existing-photo-selection
          // Previous release: 0.10.1286-failed-reel-hold-unblock-975a
          // Previous release: 0.10.1314-pastdue-hold-map-975a (verify 522 rolled back)
          // Previous release: 0.10.1315-pastdue-hold-map-975a (census partial rolled back)
          // Previous release: 0.10.1322-factory-timeout-recovery-2959
          // Previous release: 0.10.1325-recovery-dashboard-holds-4874
          // Previous release: 0.10.1327-private-ready-release-4874
          // Previous release: 0.10.1328-pastdue-fb-reel-mae-975a
          // Previous release: 0.10.1334-lean-tiktok-monitor-5098
          // Previous release: 0.10.1335-management-scan-egress-975a
          // Previous release: 0.10.1336-lean-recovery-scans-975a
          // Previous release: 0.10.1337-lean-receipt-write-975a
          // Previous release: 0.10.1338-lean-receipt-eligibility-975a
          // Previous release: 0.10.1339-lean-receipt-absent-evidence-975a
          // Previous release: 0.10.1340-gallery-handoff-lean-receipt-975a
          // Previous release: 0.10.1341-compact-preflight-digest-5098
          // Previous release: 0.10.1342-agent-lean-discovery-5098
          // Previous release: 0.10.1345-pastdue-carousel-recreate-fence-975a
          // Previous release: 0.10.1347-recovery-agent-egress-5098
          // Previous release: 0.10.1349-ready-pressure-coalescing-5098
          // Previous release: 0.10.1351-compact-pressure-plan-5098
          // Previous release: 0.10.1352-pastdue-ig-reel-cdn-asset-975a
          // Previous release: 0.10.1353-pressure-family-identity-5098
          // Previous release: 0.10.1354-pastdue-ig-reel-publishing-lock-975a
          // Previous release: 0.10.1355-pastdue-carousel-expired-children-975a
          // Previous release: 0.10.1395-stamped-photo-finalization-4874
          // Previous release: 0.10.1396-six-video-defaults-4874
          // Previous release: 0.10.1399-landmark-match-4874
          // Previous release: 0.10.1524-gallery-repair-4874
          // Previous release: 0.10.1525-gallery-review-slides
          // Previous release: 0.10.1526-fbs4-terminal-receipt-4874
          // Previous release: 0.10.1527-owner-cleared-4874
          // Previous release: 0.10.1565-factory-inbox-proof-4874
          // Previous release: 0.10.1566-idea-web-photos
          // Previous release: 0.10.1567-web-photo-redirect
          // Previous release: 0.10.1568-web-photo-commons-search
          // Previous release: 0.10.1570-web-photo-place
          // Previous release: 0.10.1571-future-ap0c-recovery-4874
          // Previous release: 0.10.1572-manual-web-photo-names
          // Previous release: 0.10.1573-manual-draft-media-save
          // Previous release: 0.10.1577-temporary-manual-release-5787
          // Previous release: 0.10.1609-native-judy-orphan-routing
          // Previous release: 0.10.1610-studio-next-home-6221
          // Previous release: 0.10.1611-studio-next-ideas-6221
          // Previous release: 0.10.1612-studio-next-approve-6221
          // Previous release: 0.10.1613-studio-next-approve-text-6221
          // Previous release: 0.10.1614-studio-next-find-6221
          // Previous release: 0.10.1616-existing-refill-only-6242
          // Previous release: 0.10.1617-tick-before-photos-6221
          // Previous release: 0.10.1620-judy-two-carousel-repairs-5787
          // Previous release: 0.10.1621-studio-next-script-6221
          // Previous release: 0.10.1622-studio-next-script-subject-6221
          // Previous release: 0.10.1623-titles-and-photo-search-6221
          // Previous release: 0.10.1624-small-photo-previews-6221
          // Previous release: 0.10.1625-studio-next-works-6221
          // Previous release: 0.10.1626-vibe-video-upload-6221
          // Previous release: 0.10.1627-vibe-drive-link-6221
          // Previous release: 0.10.1628-studio-next-watch-6221
          version: "0.10.1629-judy-story-auth-egress-5787",
          studio_concurrent_render_max: CONCURRENT_RENDER_MAX,
          studio_concurrent_render_trial: concurrentRenderTrial(env),
          studio_concurrent_render_claim_protocol: 1,
          scoped_mix_4324_enabled: scopedMixEnabled(env),
          airtable_activity: airtableActivity,
          windows_outage: { ...windowsOutageState(), production_paused: windowsOutageProductionPaused(), recovery_stage: 7, guarded_scheduler: windowsOutageGuardedScheduler(), historical_backlog_requires_reconciliation: true, fresh_video_enabled: env.STUDIO_3159_FRESH_VIDEO_DISABLED !== "true", maintenance_enabled: WINDOWS_OUTAGE_MAINTENANCE_ENABLED, native_gallery_recovery_enabled: env.STUDIO_3159_GALLERY_DISABLED !== "true", public_receipt_recovery_enabled: true },
          rendering_review: { admission_enabled: reviewEnrollmentWriteEnabled(env), automatic_sampling_percent: 0, integration_verified: env.RENDERING_REVIEW_INTEGRATION_VERIFIED==="true", publication_guard_version: "2026-10-28-final-readback" },
          quality_failed_output_scan_v2: true,
          qa_ig_stale_upload_scan_v1: env.STUDIO_IG_STALE_UPLOAD_SCAN_ENABLED !== "false",
          qa_ig_publish_lease_enabled: igPublishLeaseEnabled(env),
          qa_ig_unattended_reschedule_enabled: igPublishLeaseEnabled(env) && env.STUDIO_IG_STALE_UPLOAD_AUTO_RECOVERY_ENABLED === "true",
          quality_autonomous_verification_recovery_v1: true,
          quality_durable_recovery_ledger_v1: true,
          quality_meta_story_readonly_verification_v1: true,
          quality_facebook_preapproval_recovery_v1: true,
          studio_profile_summary_reconcile_gate_v1: true,
          studio_profile_summary_reconcile_await_v1: true,
          studio_profile_summary_home_membership_v1: true,
          photo_match_error_json_v1: true,
          factory_batch_canary_revision: "chicago-ig-reel-v1",
          factory_correction_matching_readonly_v1: true,
          factory_gallery_inventory_readonly_v1: true,
          factory_batch_phase2a_post_gate_fix_v1: true,
          studio_supabase_pipeline_reads_v1: true,
          studio_supabase_sync_gate_v1: true,
          studio_supabase_phase3_stable_v1: true,
          studio_supabase_phase4_reads_v1: true,
          studio_supabase_schedule_writethrough_v1: true,
          studio_supabase_approve_writethrough_v1: true,
          studio_supabase_phase5_writes_v1: true,
          studio_supabase_phase6_writes_v1: true,
          studio_auth_airtable_cache_v1: true,
          studio_supabase_auth_mirror_v1: true,
          studio_supabase_auth_reads_v1: true,
          studio_supabase_auth_prove_v1: true,
          studio_supabase_assets_reads_v1: true,
          studio_supabase_assets_densify_catchup_v1: true,
          studio_supabase_assets_densify_oneshot_v1: true,
          studio_supabase_assets_densify_media_only_v1: true,
          studio_supabase_assets_densify_null_sanitize_v1: true,
          studio_supabase_media_reconcile_v1: true,
          studio_supabase_sync_shrink_v1: true,
          studio_write_source: studioWriteSource(env),
          studio_phase5_writes: studioPhase5WritesMode(env),
          studio_phase6_write_source: studioPhase6WriteSource(env),
          studio_phase6_writes: studioPhase6WritesMode(env),
          studio_read_source: studioReadSource(env),
          studio_pipeline_read_source: studioPipelineReadSource(env),
          studio_content_read_source: studioContentReadSource(env),
          studio_factory_ops_read_source: studioFactoryOpsReadSource(env),
          studio_home_read_source: studioHomeReadSource(env),
          studio_music_read_source: studioMusicReadSource(env),
          studio_assets_read_source: studioAssetsReadSource(env),
          studio_auth_read_source: studioAuthReadSource(env),
          studio_supabase_configured: studioSupabaseConfigured(env),
          studio_produce_watchdog_independent_enabled: studioPhase6WriteSource(env) === "supabase"
            && studioSupabaseConfigured(env) && env.STUDIO_PRODUCE_WATCHDOG_INDEPENDENT_ENABLED !== "false",
          studio_supabase_pipeline_read_routes: STUDIO_SUPABASE_PIPELINE_READ_ROUTES,
          studio_supabase_read_routes: STUDIO_SUPABASE_READ_ROUTES,
          studio_supabase_phase4_read_routes: STUDIO_SUPABASE_PHASE4_READ_ROUTES,
          studio_supabase_music_read_routes: STUDIO_SUPABASE_MUSIC_READ_ROUTES,
          studio_supabase_assets_read_routes: STUDIO_SUPABASE_ASSETS_READ_ROUTES,
          studio_supabase_last_sync_at: supabaseSyncLast?.at || null,
          studio_supabase_last_sync_ok: supabaseSyncLast?.ok ?? null,
          studio_voiceover_once_v1: true,
          studio_visual_voiceover_canary_v1: true,
          studio_factory_desk_v1: true,
          studio_factory_inflight_blocked_parent_v1: true,
          studio_factory_desk_actions_v1: true,
          studio_factory_owner_retirement_v1: true,
          studio_factory_desk_write_v1: true,
          studio_factory_desk_preview_v1: true,
          studio_create_vo_matched_stills_v1: true,
          studio_idea_library_typeahead_v1: true,
          studio_idea_library_search_all_hits_v1: true,
          studio_post_publish_release_v1: true,
          efficiency_agent_housekeeping_owner: "Efficiency Agent",
          studio_render_server_preview_v1: true,
          studio_render_queue_wait_v1: true,
          studio_shared_render_queue_v1: true,
          studio_approve_all_batch_v1: true,
          studio_approve_all_enqueue_ids_v1: true,
          studio_home_overview_budget_v1: true,
          studio_engagement_v1: true,
          studio_place_reviews_v1: true,
          studio_mae_schedule_v1: true,
          studio_mae_horizon_days_v1: true,
          studio_mae_output_type_lanes_v1: true,
          studio_mae_30_day_schedule_v1: true,
          studio_mae_platform_spread_v1: true,
          studio_promotion_reconcile_after_handoff_error_v1: true,
          studio_mae_profile_occupancy_v1: true,
          studio_story_companion_schedule_v1: true,
          studio_schedule_occupancy_fields_v1: true,
          studio_schedule_regen_job_v1: true,
          studio_render_stale_rendering_v1: true,
          studio_phantom_rerender_v1: true,
          studio_desk_inventory_v1: true,
          studio_desk_activity_v1: true,
          studio_tiktok_complete_v1: true,
          studio_tiktok_draft_resend_v1: true,
          studio_pipeline_tiktok_open_fallback_v1: true,
          studio_youtube_complete_v1: true,
          studio_auto_compress_v1: true,
          studio_autonomous_produce_v1: true,
          studio_autonomous_scheduled_target_v1: true,
          studio_autonomous_scheduled_plus_awaiting_v1: true,
          studio_autonomous_open_ideas_cap_v1: true,
          studio_autonomous_manual_no_idea_cap_v1: true,
          studio_autonomous_hour_asset_drain_v1: true,
          studio_autonomous_ten_per_hour_v1: true,
          studio_autonomous_cron_minute_v1: true,
          studio_autonomous_hour_create_budget_v1: true,
          studio_autonomous_keep_picking_v1: true,
          studio_autonomous_ten_ideas_anyway_v1: true,
          studio_autonomous_music_variety_v1: true,
          studio_ready_production_flow_v1: true,
          studio_ready_production_human_final_approval_v1: true,
          studio_az_finished_video_v1: true,
          studio_az_auto_queue_v1: true,
          studio_az_large_video_staging_v1: true,
          studio_ig_carousel_due_publish_v1: true,
          studio_schedule_spacing_v1: true,
          studio_schedule_reservation_authority_v1: scheduleReservationAuthorityEnabled(env),
          studio_schedule_reservation_authority_binding_v1: Boolean(env?.[SCHEDULE_RESERVATION_BINDING]),
          studio_schedule_reservation_quality_agent_v1: scheduleReservationAuthorityEnabled(env),
          studio_open_review_reschedule_v1: true,
          studio_yt_manual_schedule_lock_v1: true,
          studio_insights_watchlist_v2: true,
          studio_idea_library_pick_v1: true,
          studio_library_browse_v1: true,
          studio_library_rename_v1: true,
          studio_library_heic_preview_v1: true,
          studio_a3_heic_jpeg_v1: true,
          studio_intake_parked_heal_v1: true,
          studio_quality_agent_v1: true,
          studio_airtable_low_burn_cron_v1: true,
          studio_daily_ideas_1am_retry_v1: true,
          studio_idea_generate_stale_lock_v1: true,
          studio_airtable_burn_kill_v1: true,
          studio_airtable_queue_hang_fix_v1: true,
          studio_pipeline_review_filter_v1: true,
          studio_home_overview_lean_v1: true,
          studio_home_overview_cache_v1: true,
          studio_home_overview_snapshot_v1: true,
          studio_home_overview_force_refresh_v1: true,
          studio_keep_last_list_v1: true,
          studio_pipeline_list_snapshot_v1: true,
          studio_list_read_snapshot_v2: true,
          studio_pipeline_open_index_v1: true,
          studio_home_overview_soft_429_v1: true,
          studio_home_overview_fast_poll_v1: true,
          studio_oversized_list_refresh_v1: true,
          studio_library_published_files_v1: true,
          studio_native_grid_cover_v1: true,
          studio_finished_passthrough_v1: true,
          studio_finished_passthrough_resume_v1: true,
          studio_clip_frame_passthrough_v1: true,
          studio_review_schedule_override_v1: true,
          studio_manual_schedule_override_v2: true,
          studio_schedule_spread_v2: true,
          studio_platform_calendar_v1: true,
          studio_insights_best_times_v1: true,
          studio_prefill_suggested_schedules_v1: true,
          studio_factory_recheck_schedule_v1: true,
          studio_insights_similar_times_v1: true,
          studio_insights_learning_db_v1: true,
          studio_prepare_unsaved_guard_v1: true,
          studio_bulk_master_upload_v1: true,
          studio_stage_only_upload_v1: true,
          studio_insights_seasonal_v1: true,
          studio_insights_caption_learning_v1: true,
          studio_insights_overview_stats_v1: true,
          studio_insights_dashboard_v1: true,
          studio_insights_posts_v1: true,
          studio_insights_first_party_snapshots_v2: true,
          studio_insights_connections_v1: true,
          studio_insights_chat_v1: true,
          studio_insights_youtube_discovery_v1: true,
          studio_due_publish_priority_v1: true,
          studio_overdue_scheduled_rescue_v1: true,
          studio_tiktok_photo_route_contract_v1: true,
          studio_facebook_native_publish_v1: true,
          studio_fbs4_cover_unblock_v1: true,
          studio_publish_dispatch_reconcile_v1: true,
          studio_publish_location_v1: true,
          studio_production_location_v1: true,
          studio_production_lifecycle_v1: true,
          studio_render_timeout_resume_v1: true,
          studio_produce_self_heal_v1: true,
          studio_manual_idea_generation_v1: true,
          studio_operations_v1: true,
          studio_a0_daisychain_v1: true,
          studio_intake_progress_v1: true,
          studio_audio_leading_silence_v1: true,
          studio_r5_done_callback_v1: true,
          studio_ondemand_publish_orch_v1: true,
          studio_ondemand_smv1_p0202_v1: true,
          studio_ondemand_a1m_c1_c2m_v1: true,
          studio_ondemand_m1_r2b_v1: true,
          studio_ondemand_make_admin_bridge_v1: true,
          studio_ap0_webhook_live_v1: true,
          studio_manual_idea_progress_v1: true,
          studio_manual_idea_count_range: "1-10",
          studio_companion_stories_v1: true,
          studio_story_variant_relink_v1: true,
          studio_story_still_preview_v1: true,
          studio_story_teaser_15s_v1: true,
          studio_finished_story_teaser_10s_v1: true,
          studio_finished_passthrough_six_v1: true,
          studio_p3_promote_pulse_v1: true,
          studio_platform_output_fanout_dedupe_v1: true,
          studio_single_production_request_owner_v1: true,
          studio_pipeline_schedule_grid_v1: true,
          studio_r3_seed_selected_v1: true,
          production_make_idle_cadence_v1: true,
          production_request_kate_voice_v1: true,
          studio_p3_remotion_handoff_v1: true,
          studio_native_photo_carousel_v1: true,
          studio_publish_handoff_v1: true,
          studio_cdn_publish_handoff_v1: true,
          studio_photo_audio_defaults_v1: true,
          studio_item4_prepare_soft_fail_v1: true,
          studio_item4_subrequest_cap_v1: true,
          studio_variant_drive_ready_v1: true,
          studio_unattended_advance_v1: true,
          studio_continuation_controller_v1: true,
          studio_continuation_cron_v1: true,
          studio_variant_gap_heal_v1: true,
          studio_destination_relink_v1: true,
          studio_ai_master_fill_v1: true,
          studio_audio_default_yes_v1: true,
          studio_item4_calm_bridge_preflight_v1: true,
          studio_ai_thumbnail_v1: true,
          studio_youtube_16x9_all_v1: true,
          studio_item4_queue_owner_v1: true,
          studio_variant_poll_resume_v1: true,
          studio_promote_subrequest_budget_v1: true,
          studio_queued_auto_render_v1: true,
          studio_story_caption_voiceover_gate_v1: true,
          studio_mixed_ai_exact_v1: true,
          studio_stale_review_state_v1: true,
          studio_ai_slide_list_fix_v1: true,
          studio_slide_post_caption_split_v1: true,
          studio_audio_caption_handoff_v1: true,
          studio_variant_plan_ready_v1: true,
          studio_approve_plan_crops_v1: true,
          studio_audio_platform_warning_v1: true,
          studio_approved_progress_v1: true,
          studio_publish_cadence_carousel_youtube_v1: true,
          studio_publish_dispatch_v1: true,
          studio_ap0c_carousel_dispatch_v1: true,
          studio_ig_fb_photo_dispatch_v1: true,
          studio_native_still_no_mix_handoff_v1: true,
          studio_native_photo_brand_on_approve_v1: true,
          studio_all_visual_watermark_v1: true,
          studio_private_drive_watermark_heal_v1: true,
          studio_private_drive_watermark_park_v1: true,
          studio_r4_private_drive_watermark_gate_v1: true,
          studio_public_brand_watermark_v1: true,
          studio_idea_chain_python_gates_v1: true,
          studio_music_catalog_fallback_v1: true,
          studio_music_upload_v1: true,
          studio_music_favorites_v1: true,
          studio_music_delete_v1: true,
          studio_music_drive_authority_v1: true,
          studio_music_item_voiceover_v1: true,
          studio_review_audio_mix_v1: true,
          "0.10.10-elevenlabs-v2-catalog": true,
          binding_contract: "studio-api-10-core-elevenlabs-optional",
          elevenlabs_required: false,
          source_identity: "item20-diagnostics-v1",
          airtable_configured: Boolean(env.AIRTABLE_PAT && env.AIRTABLE_BASE_ID),
          access_identity_present: Boolean(accessIdentity(request).email || accessIdentity(request).jwt_present),
          r2_configured: Boolean(env.STUDIO_MEDIA),
          music_preview_source: "google_drive",
          authorization_model: "studio-users-memberships",
          brand_logo_source: "media-assets-google-drive",
          media_asset_image_preview_proxy: true,
          media_asset_image_preview_source: "google_drive",
          promotion_handoff_configured: Boolean(env.I3_DECISION_WEBHOOK_URL),
          promotion_handoff: "I3-to-I4",
          production_request_model: "airtable-production-requests",
          production_request_promotion: "guarded-I3-to-I4",
          advanced_directive_bridge: "production-request-to-content-item",
          production_request_outputs_model: "single-content-item-platform-output-seeds",
          platform_output_overrides_api: true,
          output_work_item_fanout: "production-request-outputs-to-platform-outputs",
          phase6_creative_editor_api: true,
          phase6_audio_mix_review: true,
          phase6_slide_directives: true,
          phase6_preview_rerender_prep: true,
          server_side_admin_deployer: true,
          repair_activation_leases_v1: true,
          repair_make_admin_module19_v1: true,
          repair_make_module_inspector_v1: true,
          repair_make_execution_inspector_v1: true,
          repair_make_scenario_inventory_v1: true,
          repair_make_start_scenario_probe_v1: true,
          repair_r4_exact_output_entry_v1: true,
          repair_item7_r4_exact_entry_drift_v8: true,
          repair_r4_token_exact_entry_v1: true,
          repair_r4_direct_input_pulse_v1: true,
          repair_r4_scheduled_selector_pulse_v1: true,
          repair_p1_test_selector_pulse_v1: true,
          repair_item7_exact_stage_pulse_v1: true,
          repair_item7_explicit_run_stop_recovery_v2: true,
          repair_item7_exact_execution_stop_v3: true,
          repair_item7_subrequest_reserve_v4: true,
          repair_item7_fresh_invocation_cleanup_v5: true,
          repair_item7_standalone_selector_recovery_v6: true,
          repair_item7_selector_recovery_v6_1: true,
          repair_item7_r3_canonical_maxrecords_v7: true,
          repair_item7_r5_canonical_maxrecords_v8: true,
          repair_item7_rr1_canonical_maxrecords_v9: true,
          repair_exact_output_test_mode_v1: true,
          repair_durable_test_run_identity_v1: true,
          studio_smv1_queue_test_identity_v1: true,
          studio_smv1_exact_test_pulse_v1: true,
          repair_run_disabled_until_stage_addressing_verified: true,
          local_airtable_pat_required_for_admin_deploys: false,
          make_admin_blueprint_string_patch: true,
          phase6_rendered_preview_proxy: true,
          phase6_native_r2_preview: true,
          phase6_voiceover_volume: true,
          phase6_dynamic_voice_catalog: true,
          phase6_voice_catalog_v1_fallback: true,
          phase6_voice_preview_proxy: true,
          phase6_voice_id_authority: true,
          phase6_make_voice_migration: "predeployed-verified-no-save-dependency",
          phase6_save_voiceprep_rerender_handoff: true,
          phase6_auto_voiceprep_rerender_handoff: true,
          phase6_full_auto_rerender: true,
          phase6_activation_run_race_fix: true,
          phase6_resumable_render_handoff: true,
          phase6_resumable_voice_prep: true,
          phase6_handoff_revision_proof: true,
          phase6_creative_change_progress: true,
          phase6_finalization_state_hardened: true,
          phase6_short_lived_make_pulses: true,
          phase6_pipeline_settings_pagination: true,
          phase6_p0202_generic_voice_prep: true,
          phase6_studio_request_scoped_voice_prep: true,
          phase6_auto_voice_duration_probe: true,
          phase6_title_edit_v1: true,
          phase6_title_approval_lock: true,
          phase6_title_render_input: true,
          elevenlabs_voice_catalog_configured: Boolean(env.ELEVENLABS_API_KEY),
          item4_master_media_upload: true,
          item4_heic_heif_upload: true,
          item4_heic_original_preservation: true,
          item4_platform_variant_materialization: true,
          item4_variant_source: "google-drive-authoritative",
          item4_images_binding_required: false,
          item4_variant_service: "make-smv1-cloudflare-images",
          item4_persistent_r2_variants: false,
          item4_heic_to_jpeg_derivatives: true,
          item4_variant_storage: "google-drive",
          item4_master_authority_handoff: "r2-temporary-to-google-drive",
          item4_master_media_asset_reconciliation: true,
          item4_master_r2_cleanup_after_drive_authority: true,
          item4_master_worker: "smv1-combined-drive-authority",
          item4_master_authority_poll_reconcile: true,
          item4_browser_preview_cache: "transient-cloudflare-r2",
          item4_browser_preview_authority: "google-drive-remains-authoritative",
          item4_preview_worker_self_hardening: true,
          item4_preview_make_filter_schema_fix: true,
          item4_preview_blueprint_runtime_validation: true,
          item4_preview_worker_build: "0.9.5",
          item4_master_authority_status_self_heal: true,
          item4_master_authority_status_worker_pulse: true,
          item4_master_failure_preserves_staging: true,
          item4_upload_async_handoff_resilient: true,
          item4_upload_preview_self_heal_v1: true,
          item4_upload_preview_hard_refresh_required: false,
          item4_upload_drain_failure_nonterminal: true,
          item4_smv1_master_drive_uploaded_selector_guard: true,
          item4_smv1_selector_self_repair: true,
          item4_variant_links_follow_plan_ratio_not_platform_name: true,
          item4_studio_exact_source_authority: true,
          item4_p3_exact_source_self_hardening: true,
          item4_r2_exact_source_guard_self_hardening: true,
          item4_make_hardening_workspace_status_trigger: true,
          item4_make_hardening_collection_open_trigger: true,
          item4_r2_stale_baseline_recovery: true,
          item4_r2_hardening_trigger_cache_seconds: 120,
          item4_generic_r2_cannot_replace_owner_uploads: true,
          item4_variant_crop_review: true,
          item4_output_plan: true,
          item4_audio_capability_routing: true,
          item4_instagram_default_output: "Reel",
          item4_facebook_default_output: "Slideshow Reel",
          item4_facebook_photo_object: "reel",
          item4_facebook_slideshow_reel_opt_in: true,
          item4_facebook_slideshow_voiceover_hardening: true,
          facebook_graph_publish_held: studioFacebookGraphPublishHeld(env),
          facebook_public_make_publish: true,
          facebook_native_cover_attach: true,
          item4_ratio_authority: "platform-output-mappings",
          item4_publish_locked_until_bridge_validation: false,
          item4_source_to_production_bridge: "validated-preflight-v1",
          item4_promotion_summary_backfill: true,
        });
      }

      if (isPublicBrandWatermarkRoute) {
        requireConfig(env);
        return publicChicagoShiningWatermark(request, env);
      }

      if (url.pathname === "/api/session") {
        requireConfig(env);
        const authorization = await resolveAuthorization(request, env);
        return respond(request, env, {
          ok: true,
          ...authorization,
        }, authorization.authenticated ? 200 : 401);
      }

      if (url.pathname === "/api/internal/factory/zoo3093-resume") {
        requireConfig(env);
        return respond(request,env,await exactZooFactoryDrain(request,env,factoryBatchProcess));
      }

      // Native gallery claim has a dedicated table, exact R2 output lock,
      // and a separate service credential. No Runner direct Airtable writes.
      // All deployment flags are OFF by default; never grants publication.
      if(url.pathname==="/internal/native-gallery/claim-job" ||
         url.pathname==="/api/internal/native-gallery/claim-job"){
        requireConfig(env);
        if(!galleryClaimEnabled(env))
          throw new HttpError(405,"Native gallery Runner claim disabled");
        const readJob=async jobId=>{
          if(!/^[A-Za-z0-9_-]{8,120}$/.test(String(jobId||"")))return null;
          const rows=await reviewListRecords(env,NATIVE_GALLERY_JOBS_TABLE,{
            limit:2,filterFormula:'{Job_ID}="'+jobId+'"',
            fields:["Job_ID","Output_Record_ID","Content_Item_Record_ID",
              "Profile_Record_ID","Actor_Record_ID","Client_Request_ID",
              "Request_Fingerprint","Original_Manifest_SHA256",
              "Plan_SHA256","Plan_JSON","Event_History_JSON",
              "Hold_ID","Hold_Owner","Job_State","Row_Version",
              "Lease_Owner","Lease_Fence"],
          });
          if(!Array.isArray(rows)||rows.length!==1)return null;
          return rows[0];
        };
        const receipt=await claimNativeGalleryJob({
          request,env,operations:{
            withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
            readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
            readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
            readJob,
            patchJob:(id,fields)=>airtableFetch(env,NATIVE_GALLERY_JOBS_TABLE,id,{
              method:"PATCH",body:JSON.stringify({fields,typecast:false}),
            }),
          },
        });
        return respond(request,env,receipt);
      }

      // A native gallery Runner must reserve its exact generation intent
      // durably before its first model call. No repeat or implicit replay.
      // Source bytes/owned branding are refreshed under the output R2 lock.
      if(url.pathname==="/internal/native-gallery/reserve-launch" ||
         url.pathname==="/api/internal/native-gallery/reserve-launch"){
        requireConfig(env);
        if(!nativeGalleryLaunchIntentEnabled(env))
          throw new HttpError(405,"Native gallery launch ledger disabled");
        const readJob=async jobId=>{
          if(!/^[A-Za-z0-9_-]{8,120}$/.test(String(jobId||"")))return null;
          const rows=await reviewListRecords(env,NATIVE_GALLERY_JOBS_TABLE,{
            limit:2,filterFormula:'{Job_ID}="'+jobId+'"',
            fields:["Job_ID","Output_Record_ID","Content_Item_Record_ID",
              "Profile_Record_ID","Actor_Record_ID","Request_Fingerprint",
              "Original_Manifest_SHA256","Original_Manifest_JSON",
              "Plan_SHA256","Plan_JSON","Event_History_JSON",
              "Hold_ID","Hold_Owner","Job_State","Row_Version",
              "Lease_Owner","Lease_Fence","Launch_Intent_SHA256",
              "Launch_Receipt_JSON"],
          });
          if(!Array.isArray(rows)||rows.length!==1)return null;
          return rows[0];
        };
        const result=await reserveNativeGalleryLaunch({
          request,env,operations:{
            withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
            readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
            readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
            readJob,
            patchJob:(id,fields)=>airtableFetch(env,NATIVE_GALLERY_JOBS_TABLE,id,{
              method:"PATCH",body:JSON.stringify({fields,typecast:false}),
            }),
            verifyOriginalSources:async({output_id,profile_id,
                content_item_id,original_manifest_sha256,original_artifacts})=>{
              const inventory=await readAuthoritativeGalleryInventory({
                output_id,authorized_profile_ids:[profile_id],
                readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
                readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
                readSlides:async ids=>reviewListRecords(env,"tblcnQDBvUngpjDED",{
                  limit:ids.length,
                  filterFormula:'OR('+ids.map(id=>'RECORD_ID()="'+id+'"').join(',')+')',
                  fields:["Content Item","Platform Output","Platform","Slide Number",
                    "Aspect Ratio","Deleted From Carousel","Approved For Final",
                    "Review Status","Asset_4x5_File_ID","Asset_1x1_File_ID",
                    "Asset_9x16_File_ID","Final Google Drive File ID"],
                }),
              });
              if(inventory.content_item_id!==content_item_id||
                 inventory.profile_id!==profile_id||
                 inventory.slide_count!==original_artifacts.length)
                return false;
              const actual=await readNativeGalleryPrivateManifest({
                env,output_id,profile_id,content_item_id,
                aspect_ratio:inventory.aspect_ratio,
              });
              return actual.original_manifest_sha256===original_manifest_sha256&&
                JSON.stringify(actual.original_artifacts)===
                  JSON.stringify(original_artifacts)&&
                actual.sources_byte_verified===true&&
                actual.original_artifact_watermark_verified===true&&
                actual.publication_authorized===false;
            },
          },
        });
        return respond(request,env,result);
      }

      // Exact held native-gallery V2 artifact commit, distinct from creative
      // acceptance and independent of Factory/publishing. Service-only.
      if(url.pathname==="/internal/native-gallery/commit-manifest"||
         url.pathname==="/api/internal/native-gallery/commit-manifest"){
        requireConfig(env);
        if(!nativeGalleryManifestCommitEnabled(env))
          throw new HttpError(405,"Native gallery revision commit disabled");
        const readJob=async jobId=>{
          if(!/^[A-Za-z0-9_-]{8,120}$/.test(String(jobId||"")))return null;
          const rows=await reviewListRecords(env,NATIVE_GALLERY_JOBS_TABLE,{
            limit:2,filterFormula:'{Job_ID}="'+jobId+'"',
            fields:["Job_ID","Output_Record_ID","Content_Item_Record_ID",
              "Profile_Record_ID","Request_Fingerprint","Original_Manifest_SHA256",
              "Original_Manifest_JSON","Plan_SHA256","Plan_JSON",
              "Event_History_JSON","Hold_ID","Hold_Owner","Job_State",
              "Row_Version","Lease_Owner","Lease_Fence",
              "Launch_Intent_SHA256","Revised_Manifest_SHA256",
              "Revised_Manifest_JSON"],
          });
          if(!Array.isArray(rows)||rows.length!==1)return null;
          return rows[0];
        };
        const result=await commitNativeGalleryManifest({
          request,env,operations:{
            withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
            readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
            readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
            readJob,
            patchJob:(id,fields)=>airtableFetch(env,NATIVE_GALLERY_JOBS_TABLE,id,{
              method:"PATCH",body:JSON.stringify({fields,typecast:false}),
            }),
            verifyRevisedDriveArtifacts:args=>verifyNativeGalleryRevisionDrive({
              env,...args,
            }),
          },
        });
        return respond(request,env,result);
      }

      // Internal render-worker claim, distinct from the public Studio API and
      // Instagram publisher. Independent server secret; all flags OFF by default.
      if (url.pathname === "/internal/rendering-review/claim-render-job" || url.pathname === "/api/internal/rendering-review/claim-render-job") {
        requireConfig(env);
        if (!reviewRendererJobClaimEnabled(env))
          throw new HttpError(405, "Rendering Review Runner claim disabled");
        let adapter;
        const authorizeOutput=async outputId=>{
          const view=await adapter.readOutput(outputId);
          return view.profile_id===CHICAGO_PROFILE_ID &&
            view.platform==="Instagram" && view.output_type==="Instagram Reel";
        };
        adapter=makeRenderingReviewAirtableOperations({
          env,airtableFetch,listRecords:reviewListRecords,readField:f,
          withOutputApprovalLock,authorizeReview:authorizeOutput,
          authorizeEvent:async()=>false,
          mutationGate:false,
          revokeScheduleUnderHold:async()=>{throw new HttpError(405,"Job claim cannot alter schedule")},
        });
        const rawJob=async jobId=>{
          if(!/^[A-Za-z0-9_-]{8,120}$/.test(String(jobId||"")))return null;
          const rows=await reviewListRecords(env,RENDER_REVIEW_TABLES.jobs,{
            limit:2,filterFormula:'{Job_ID}="'+jobId+'"',
            fields:["Job_ID","Output_Record_ID","Session_ID","Attempt_ID",
              "Plan_Hash","Job_State","Lease_Owner","Lease_Fence"],
          });
          if(!Array.isArray(rows)||rows.length!==1)return null;
          return rows[0];
        };
        const receipt=await claimReviewRenderJob({
          request,env,
          operations:{
            withOutputLock:(outputId,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,outputId,fn),
            readSession:outputId=>adapter.readSession(outputId),
            readHold:outputId=>adapter.readHold(outputId),
            readOutput:outputId=>adapter.readOutput(outputId),
            readJob:async jobId=>{
              const row=await rawJob(jobId);
              if(!row)return null;
              const j=row.fields||{};
              return {record_id:row.id,job_id:String(j.Job_ID||""),
                output_id:String(j.Output_Record_ID||""),
                session_id:String(j.Session_ID||""),
                attempt_id:String(j.Attempt_ID||""),
                plan_hash:String(j.Plan_Hash||""),
                state:String(j.Job_State||""),
                lease_owner:String(j.Lease_Owner||""),
                lease_fence:Number(j.Lease_Fence||0)};
            },
            patchJob:async(id,fields)=>airtableFetch(env,RENDER_REVIEW_TABLES.jobs,id,{
              method:"PATCH",body:JSON.stringify({fields,typecast:false}),
            }),
          },
        });
        return respond(request,env,receipt);
      }

      // Write-once launch intent/receipt. No Remotion request, media change,
      // dispatch, approval or scheduler mutation in this route. OFF by default.
      if (url.pathname === "/internal/rendering-review/launch-ledger" || url.pathname === "/api/internal/rendering-review/launch-ledger") {
        requireConfig(env);
        if (!reviewLaunchLedgerEnabled(env))
          throw new HttpError(405, "Rendering Review launch ledger disabled");
        let adapter;
        const authorizeOutput=async outputId=>{
          const view=await adapter.readOutput(outputId);
          return view.profile_id===CHICAGO_PROFILE_ID &&
            view.platform==="Instagram" && view.output_type==="Instagram Reel";
        };
        adapter=makeRenderingReviewAirtableOperations({
          env,airtableFetch,listRecords:reviewListRecords,readField:f,
          withOutputApprovalLock,authorizeReview:authorizeOutput,
          authorizeEvent:async()=>false,mutationGate:false,
          revokeScheduleUnderHold:async()=>{throw new HttpError(405,"Launch ledger cannot alter schedules")},
        });
        const readLedgerJob=async jobId=>{
          if(!/^[A-Za-z0-9_-]{8,120}$/.test(String(jobId||"")))return null;
          const rows=await reviewListRecords(env,RENDER_REVIEW_TABLES.jobs,{
            limit:2,filterFormula:'{Job_ID}="'+jobId+'"',
            fields:["Job_ID","Output_Record_ID","Session_ID","Attempt_ID",
              "Plan_Hash","Job_State","Lease_Owner","Lease_Fence",
              "Event_History_JSON"],
          });
          if(!Array.isArray(rows)||rows.length!==1)return null;
          const row=rows[0],j=row.fields||{};
          return {record_id:row.id,job_id:String(j.Job_ID||""),
            output_id:String(j.Output_Record_ID||""),
            session_id:String(j.Session_ID||""),
            attempt_id:String(j.Attempt_ID||""),
            plan_hash:String(j.Plan_Hash||""),
            state:String(j.Job_State||""),
            lease_owner:String(j.Lease_Owner||""),
            lease_fence:Number(j.Lease_Fence||0),
            event_history_json:j.Event_History_JSON};
        };
        const receipt=await handleReviewLaunchLedger({
          request,env,operations:{
            withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
            readSession:id=>adapter.readSession(id),
            readHold:id=>adapter.readHold(id),
            readOutput:id=>adapter.readOutput(id),
            readJob:readLedgerJob,
            patchJob:(id,fields)=>airtableFetch(env,RENDER_REVIEW_TABLES.jobs,id,{
              method:"PATCH",body:JSON.stringify({fields,typecast:false}),
            }),
          },
        });
        return respond(request,env,receipt);
      }

      // A one-time, authenticated, exact held V2 audio QA correction.
      // Does not render, upload, publish or mutate the original V1 output.
      if (url.pathname==="/internal/rendering-review/qa-audio-rebind" ||
          url.pathname==="/api/internal/rendering-review/qa-audio-rebind") {
        requireConfig(env);
        let adapter;
        const authorizeOutput=async outputId=>{
          const output=await adapter.readOutput(outputId);
          return output.profile_id===CHICAGO_PROFILE_ID&&
            output.platform==="Instagram"&&output.output_type==="Instagram Reel";
        };
        adapter=makeRenderingReviewAirtableOperations({
          env,airtableFetch,listRecords:reviewListRecords,readField:f,
          withOutputApprovalLock,authorizeReview:authorizeOutput,
          authorizeEvent:async()=>false,mutationGate:true,
          revokeScheduleUnderHold:async()=>{throw new HttpError(405,"QA repair cannot change schedules")},
        });
        const readAttempt=async attemptId=>{
          if(!/^[A-Za-z0-9_-]{8,120}$/.test(String(attemptId||"")))return null;
          const rows=await reviewListRecords(env,RENDER_REVIEW_TABLES.attempts,{
            limit:2,filterFormula:'{Attempt_ID}="'+attemptId+'"',
            fields:["Attempt_ID","Session_ID","Output_Record_ID","Attempt_Status",
                    "Artifact_File_ID","Validation_Evidence_JSON"]
          });
          if(!Array.isArray(rows)||rows.length!==1)return null;
          const a=rows[0].fields||{};
          return {record_id:rows[0].id,attempt_id:String(a.Attempt_ID||""),
            session_id:String(a.Session_ID||""),output_id:String(a.Output_Record_ID||""),
            status:String(a.Attempt_Status||""),
            artifact_file_id:String(a.Artifact_File_ID||""),
            validation_evidence_json:a.Validation_Evidence_JSON};
        };
        const verifyCorrectedMedia=async({file_id,sha256,expected_bytes,
                                         previous_file_id,original_file_id})=>{
          if(file_id!=="1Qm8H_s1QJRQgsVFG7eexlwtE0xvDn7up"||
             previous_file_id!=="1MgyPrgEDWUFwdX--uZamtK8_fvY7Nki3"||
             original_file_id!=="1XZ-_ARlXoP5mwILho13f81vmWQlpgTs4"||
             sha256!=="8ee06c1f0234959c5ff4610b020d6bb72a005200ffa5d6590d920754b3c0f77e"||
             expected_bytes!==21961807)return false;
          const secret=String(env.PIPELINE_RUNNER_SHARED_SECRET||"");
          const base=String(env.PIPELINE_RUNNER_URL||"").trim();
          const origin=base.endsWith("/")?base.slice(0,-1):base;
          if(secret.length<24||origin!=="https://pipeline.chicagoshining.com")
            throw new HttpError(503,"QA proof endpoint unavailable");
          let response;
          try {
            response=await fetch(origin+
              "/jobs/rendering-review/private-audio-qa/rec0uVrVeiUM6shp9",{
                method:"GET",headers:{"X-Pipeline-Secret":secret},redirect:"manual"
              });
          } catch {return false}
          if(response.status!==200)return false;
          let proof;try{proof=await response.json()}catch{return false}
          return proof?.ok===true&&proof.verified===true&&
            proof.corrected_file_id===file_id&&
            proof.corrected_sha256===sha256&&
            proof.byte_count===expected_bytes&&
            proof.previous_file_id===previous_file_id&&
            proof.original_file_id===original_file_id&&
            proof.v2_video_unchanged===true&&
            proof.v1_audio_unchanged===true&&
            proof.public_post_created===false;
        };
        const receipt=await repairExactReviewAudio({request,env,operations:{
          withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
          readSession:id=>adapter.readSession(id),
          readHold:id=>adapter.readHold(id),
          readOutput:id=>adapter.readOutput(id),
          readAttempt,
          patchAttempt:(id,fields)=>airtableFetch(env,RENDER_REVIEW_TABLES.attempts,id,{
            method:"PATCH",body:JSON.stringify({fields,typecast:false})
          }),
          saveSessionIfVersion:args=>adapter.saveSessionIfVersion(args),
          verifyCorrectedMedia,
        }});
        return respond(request,env,receipt);
      }

      // A protected, exact, already-claimed review job may report render
      // progress and a validated Drive Attempt 2 without writing the original
      // Platform Output, releasing its hold, scheduling or posting.
      if (url.pathname === "/internal/rendering-review/complete-attempt" || url.pathname === "/api/internal/rendering-review/complete-attempt") {
        requireConfig(env);
        let adapter;
        const authorizeOutput=async outputId=>{
          const output=await adapter.readOutput(outputId);
          return output.profile_id===CHICAGO_PROFILE_ID&&
            output.platform==="Instagram"&&output.output_type==="Instagram Reel";
        };
        adapter=makeRenderingReviewAirtableOperations({
          env,airtableFetch,listRecords:reviewListRecords,readField:f,
          withOutputApprovalLock,authorizeReview:authorizeOutput,
          authorizeEvent:async(_id,event)=>["RENDER_STARTED","RENDER_VALIDATING","RENDER_READY"].includes(event?.type),
          mutationGate:true,
          revokeScheduleUnderHold:async()=>{throw new HttpError(405,"Render completion cannot change schedules")},
        });
        const getExact=async(table,key,value,fields)=>{
          if(!/^[A-Za-z0-9_-]{8,120}$/.test(String(value||"")))return null;
          const rows=await reviewListRecords(env,table,{
            limit:2,filterFormula:"{"+key+"}=\""+value+"\"",fields,
          });
          if(!Array.isArray(rows)||rows.length!==1)return null;
          return rows[0];
        };
        const readJob=async id=>{
          const row=await getExact(RENDER_REVIEW_TABLES.jobs,"Job_ID",id,[
            "Job_ID","Output_Record_ID","Session_ID","Attempt_ID","Plan_Hash",
            "Job_State","Lease_Owner","Lease_Fence","Event_History_JSON",
          ]);
          if(!row)return null;
          const j=row.fields;
          return {record_id:row.id,job_id:String(j.Job_ID||""),
            output_id:String(j.Output_Record_ID||""),session_id:String(j.Session_ID||""),
            attempt_id:String(j.Attempt_ID||""),plan_hash:String(j.Plan_Hash||""),
            state:String(j.Job_State||""),lease_owner:String(j.Lease_Owner||""),
            lease_fence:Number(j.Lease_Fence||0),event_history_json:j.Event_History_JSON};
        };
        const readAttempt=async id=>{
          const row=await getExact(RENDER_REVIEW_TABLES.attempts,"Attempt_ID",id,[
            "Attempt_ID","Session_ID","Output_Record_ID","Attempt_Status","Artifact_File_ID",
          ]);
          if(!row)return null;
          const a=row.fields;
          return {record_id:row.id,attempt_id:String(a.Attempt_ID||""),
            session_id:String(a.Session_ID||""),output_id:String(a.Output_Record_ID||""),
            status:String(a.Attempt_Status||""),artifact_file_id:String(a.Artifact_File_ID||"")};
        };
        const patch=(table,id,fields)=>airtableFetch(env,table,id,{
          method:"PATCH",body:JSON.stringify({fields,typecast:false}),
        });
        const receipt=await completeReviewAttempt({request,env,operations:{
          withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
          readSession:id=>adapter.readSession(id),readHold:id=>adapter.readHold(id),
          readOutput:id=>adapter.readOutput(id),readJob,readAttempt,
          patchJob:(id,fields)=>patch(RENDER_REVIEW_TABLES.jobs,id,fields),
          patchAttempt:(id,fields)=>patch(RENDER_REVIEW_TABLES.attempts,id,fields),
          applyEvent:async(outputId,event)=>{
            const before=await adapter.loadSession(outputId);
            const transitioned=applyReviewEvent(before,{...event,expected_version:before.version});
            if(transitioned.ignored)
              throw new HttpError(409,"Render callback no longer owns active attempt");
            const saved=await adapter.saveSessionIfVersion({
              output_id:outputId,expected_version:before.version,next:transitioned.session,
            });
            if(saved!==true)throw new HttpError(409,"Render callback session changed");
            const after=await adapter.readSession(outputId);
            if(after?.version!==transitioned.session.version||
               after?.state!==transitioned.session.state)
              throw new HttpError(503,"Render callback state readback failed");
            return {...transitioned,session:after};
          },
        }});
        return respond(request,env,receipt);
      }

      // Exact, server-authorized recovery path for an already accepted review.
      // It does not issue publication approval, schedule or Instagram dispatch.
      if (url.pathname==="/api/internal/rendering-review/factory-handoff" ||
          url.pathname==="/internal/rendering-review/factory-handoff") {
        requireConfig(env);
        if(request.method!=="POST")throw new HttpError(405,"POST required");
        const expected=String(env.RENDERING_REVIEW_RENDER_JOB_SHARED_SECRET||"").trim();
        const supplied=String(request.headers.get("X-Rendering-Review-Job-Secret")||"").trim();
        if(expected.length<24||supplied.length!==expected.length)
          throw new HttpError(403,"Protected Runner credential required");
        const digest=async s=>new Uint8Array(await crypto.subtle.digest(
          "SHA-256",new TextEncoder().encode(s)));
        const [a,b]=await Promise.all([digest(expected),digest(supplied)]);
        let difference=0;
        for(let i=0;i<a.length;i++)difference|=a[i]^b[i];
        if(difference)throw new HttpError(403,"Protected Runner credential required");
        if(!/^application\/json(?:\s*;|$)/i.test(String(request.headers.get("Content-Type")||"")))
          throw new HttpError(415,"JSON required");
        const body=await request.text();
        if(body!=='{"confirm":"PROMOTE-APPROVED-V2-TO-FACTORY"}')
          throw new HttpError(400,"Exact one-time Factory handoff confirmation required");
        const outputId=env.RENDERING_REVIEW_EXACT_OUTPUT_ID;
        if(outputId!=="rec0uVrVeiUM6shp9")
          throw new HttpError(403,"One-time handoff requires Chicago output 8447");
        const result=await handoffApprovedReviewToFactory({
          output_id:outputId,env,operations:makeReviewFactoryHandoffOperations(env),
        });
        return respond(request,env,result);
      }

      // Protected cross-runtime AP1-IG lease. Only the Python runner holding
      // the shared server secret may claim/renew/record Graph intent. No
      // browser/Studio user credential grants access to these actions.
      if (url.pathname === "/internal/quality/ig-publish-lease" ||
          url.pathname === "/api/internal/quality/ig-publish-lease") {
        requireConfig(env);
        if (!igPublishLeaseEnabled(env))
          throw new HttpError(503, "IG publish lease not enabled");
        if (request.method !== "POST") throw new HttpError(405,"POST required");
        const expected=String(env.STUDIO_IG_PUBLISH_LEASE_SHARED_SECRET||"").trim();
        const supplied=String(request.headers.get("X-Ig-Publish-Lease-Secret")||"").trim();
        if (expected.length<24 || supplied.length!==expected.length)
          throw new HttpError(403,"Publisher lease credential required");
        const digest=async value=>new Uint8Array(await crypto.subtle.digest("SHA-256",
          new TextEncoder().encode(value)));
        const [a,b]=await Promise.all([digest(expected),digest(supplied)]);
        let difference=0;
        for(let i=0;i<a.length;i++) difference |= a[i]^b[i];
        if (difference) throw new HttpError(403,"Publisher lease credential required");
        if (!/^application\/json(?:\s*;|$)/i.test(String(request.headers.get("Content-Type")||"")))
          throw new HttpError(415,"JSON required");
        const raw=await request.text();
        if(raw.length>1600)throw new HttpError(413,"Publisher lease request too large");
        let data;
        try {data=JSON.parse(raw);}catch {throw new HttpError(400,"Malformed publisher lease request");}
        const allowed=["action","output_id","attempt_id","generation","lock_stamp"];
        if(!data || typeof data!=="object" || Array.isArray(data) ||
           Object.keys(data).some(key=>!allowed.includes(key)))
          throw new HttpError(400,"Invalid publisher lease arguments");
        const result=await mutateIgPublishLease(env,{
          action:String(data.action||""),
          outputId:String(data.output_id||""),
          attemptId:data.attempt_id,
          generation:data.generation,
          lockStamp:data.lock_stamp,
          readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
        });
        return respond(request,env,result);
      }

      // Internal AP1-IG dispatch claim: never accepts browser authorization.
      // It uses a separate protected server secret and the SAME R2 output
      // lease as manual review enrollment and Factory/approval. Feature OFF.
      if (url.pathname === "/internal/rendering-review/ig-dispatch-claim" || url.pathname === "/api/internal/rendering-review/ig-dispatch-claim") {
        requireConfig(env);
        if (!igDispatchClaimEnabled(env))
          throw new HttpError(405, "Internal IG dispatch claim disabled");
        const receipt = await claimChicagoInstagramDispatch({
          request, env,
          readOutput: id => airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
          readContentItem: id => airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
          patchOutput: (id,fields) => airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id,{
            method:"PATCH",body:JSON.stringify({fields,typecast:false}),
          }),
          withOutputLock: (id,fn) => withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
        });
        return respond(request,env,receipt);
      }

      requireConfig(env);

      // All Studio data routes are now authorization-aware. Cloudflare Access
      // remains the perimeter gate; Airtable Studio Users/Memberships determine
      // whether the authenticated identity is allowed to use this tenant.
      const authorization = await resolveAuthorization(request, env);
      if (!authorization.authenticated) {
        throw new HttpError(401, "Authentication required");
      }
      if (!authorization.authorized) {
        throw new HttpError(403, authorization.authorization_error || "Studio membership required");
      }

      if (isNextWrite(url.pathname, request.method)) {
        assertWriteRequest(request, env);
        return await handleNextWrite(request, env, url, authorization, ctx, {
          HttpError, requirePermission, respond, createIdea, updateIdea, deleteIdea,
          readProfile: recoveryReadProfile4615, saveOption: saveNextOption,
          createBatch: nextCreateBatch, updateBatch: nextUpdateBatch,
          loadIdea: loadAuthorizedIdea, commitApproval: commitNextApproval,
          readJob: (scope, id) => nextReadProductionJob(scope.STUDIO_MEDIA, id),
          listPhotos: nextListPhotos, photoProblem: row => nextPhotoProblem(row, { approvedStoryboard: true }), writeScript: nextWriteScript,
          approveScript: (next, scope, target, who, id) => withOutputApprovalLock(env.STUDIO_MEDIA, id, () => approveStoryFirstAutomaticHandoff(next, scope, target, who)),
        });
      }

      if (url.pathname === "/api/next/find" && request.method === "GET")
        return await handleNextFindStatus(request, env, url, authorization, { HttpError, respond, readProfile: recoveryReadProfile4615 });
      if (/^\/api\/next\/scripts\/rec[A-Za-z0-9]{14}$/.test(url.pathname) && request.method === "GET")
        return await handleNextScriptRead(request, env, url, authorization, { HttpError, respond, readProfile: recoveryReadProfile4615, loadIdea: loadAuthorizedIdea });

      if (nextPostsId(url.pathname)) {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        const posts = await readNextPosts(env, authorization, nextPostsId(url.pathname));
        if (!posts) throw new HttpError(404, "This video isn't in the works");
        return respond(request, env, posts);
      }
      if (url.pathname === NEXT_WORKS_ROUTE) {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        try { return respond(request, env, await readNextWorks(env, authorization)); }
        catch (error) {
          console.warn("next works unavailable", String(error?.message || error).slice(0, 200));
          throw new HttpError(503, "Progress can't be loaded right now");
        }
      }

      // New Studio home (#6221): one aggregated read, no writes.
      if (url.pathname === "/api/next/home") {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        try { return respond(request, env, await readNextHome(env, authorization)); }
        catch (error) {
          console.warn("next home summary unavailable", String(error?.message || error).slice(0, 200));
          throw new HttpError(503, "Your pipeline numbers can't be loaded right now");
        }
      }


      // Customer repair is an exact, profile-authorized request to existing
      // owners. Never approve, publish, change the selection or bypass holds.
      if(customerRecoveryRoute){
        if(!["GET","POST"].includes(request.method))throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"production_configure");
        if(request.method==="POST"){
          assertWriteRequest(request,env);
          if(!/^application\/json(?:\s*;|$)/i.test(String(request.headers.get("Content-Type")||"")))throw new HttpError(415,"JSON required");
          if(Number(request.headers.get("Content-Length")||0)>128)throw new HttpError(413,"Recovery request too large");
          const raw=await request.text();
          if(raw.length>128)throw new HttpError(413,"Recovery request too large");
          if(raw!=='{"action":"request_recovery"}')throw new HttpError(400,"Exact recovery request required");
        }
        if(studioWriteSource(env)!=="supabase"||!studioSupabaseConfigured(env)||!env.STUDIO_MEDIA)
          throw new HttpError(503,"Authoritative recovery unavailable; no work was replayed");
        const target=await loadCustomerRecoveryContext({kind:customerRecoveryRoute[1],id:customerRecoveryRoute[2],
          loadOutput:id=>customerRecoveryOutput(env,id),
          loadParent:id=>airtableFetch(env,env.AIRTABLE_CONTENT_TABLE_ID,id),
          loadRequest:id=>loadAuthorizedProductionRequest(env,id,authorization),
          authorizeProfile:async id=>Boolean(await scopedAuthorizeProfile(env,authorization,id))});
        if(!target)throw new HttpError(403,"Exact authorized production ownership could not be verified");
        const job=customerRecoveryJob(target.production);
        let controls=null,controlsUnknown=false;
        try{
          const object=await env.STUDIO_MEDIA.get(CUSTOMER_OPS_KEY);
          if(object&&object.size>65536)throw Error("oversize");
          const raw=object?await object.json():{};
          if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("invalid controls");
          controls=customerOpsControls(raw);
        }catch{controlsUnknown=true;}
        const opsPaused=jobIsOpsPaused(job)||isProducePaused(controls,target.requestId)||
          Boolean(target.output&&controls?.render_paused?.[target.output.id]);
        const progress=classifyCustomerRecovery({request:target.production,job,output:target.output,opsPaused});
        const before=await readCustomerRecoveryWorklist(env.STUDIO_MEDIA);
        const existing=before.cases.find(c=>c.requestId===target.requestId);
        const project=c=>c?{state:c.state,first_seen_at:new Date(c.firstSeen).toISOString(),
          checked_at:c.checkedAt?new Date(c.checkedAt).toISOString():null,observation:c.observation||null,
          verified_output_count:c.outputCount??null,
          ...(c.incident?{accountability:{owner:"Production Agent",supervisor:"Judy",status:c.state==="factory_verified"?"factory_verified":"system_owned_resolution_pending",
            blocker:c.incident.reason,execution_confirmed:false,last_owner_inspection_at:c.incident.ownerCheckedAt?new Date(c.incident.ownerCheckedAt).toISOString():null,
            next_owner_checkpoint_at:new Date((c.incident.ownerCheckedAt||c.firstSeen)+15*60000).toISOString(),
            original_production_entered_at:c.incident.enteredAt?new Date(c.incident.enteredAt).toISOString():null}}:{})}:null;
        if(request.method==="GET")return respond(request,env,{ok:true,progress,case:project(existing),publishing_authorized:false});
        if(!progress.can_request_recovery)return respond(request,env,{ok:true,progress,case:project(existing),
          recovery_status:"not_needed_or_protected",publishing_authorized:false});
        const [signal]=await recordCustomerRecoverySignals(env.STUDIO_MEDIA,[{
          requestId:target.requestId,outputId:target.output?.id||null,stage:progress.stage,
          nudge:target.reciprocal&&!controlsUnknown&&progress.can_safely_nudge===true,
        }]);
        if(signal.status!=="retained")throw new HttpError(503,"Recovery worklist is full; no retry was started");
        let delivery="existing_recovery_owner";
        if(signal.nudge){
          // The normal delivery adapter rechecks the canonical job, existing
          // ops holds and Runner admission. Never force or call explicit resume.
          try{
            const outcome=await enqueueStudioProductionJob(env,target.requestId,{resume:false});
            delivery=outcome?.payload?.accepted===true||outcome?.accepted===true?"runner_accepted":"owner_reconciliation_pending";
          }catch{delivery="delivery_unverified_reconciliation_pending";}
        }
        return respond(request,env,{ok:true,progress,recovery_status:"retained_for_judy",
          first_seen_at:new Date(signal.firstSeen).toISOString(),delivery,publishing_authorized:false});
      }

      if (url.pathname === "/api/production-mode/capabilities") {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        return respond(request, env, {
          ok: true,
          manual_idea_choice_enabled: manualIdeaCreateEnabled(env) &&
            authorization.permissions?.ideas_create === true && authorization.permissions?.production_configure === true,
          existing_idea_mode_transition_enabled: ideaModeTransitionEnabled(env,authorization),
          finished_video_transport_enabled: dedicatedProductionRoutesEnabled(env),
          finished_video_mae_enabled: dedicatedProductionRoutesEnabled(env) && scheduleReservationAuthorityEnabled(env)
            && authorization.permissions?.production_configure === true
            && authorization.permissions?.outputs_review === true
            && (authorization.permissions?.publishing_control === true || authorization.permissions?.tenant_admin === true),
          automatic_photo_wait_create_enabled: automaticPhotoWaitCreateEnabled(env, authorization),
          automatic_photo_wait_existing_enabled: automaticPhotoWaitExistingEnabled(env, authorization),
          automatic_ez_idea_create_enabled: automaticEzCreateEnabled(env,authorization),
          automatic_ez_draft_create_enabled: automaticEzIntakeEnabled(env) && authorization.permissions?.production_configure === true,
          automatic_ez_media_enabled: automaticEzIntakeEnabled(env) && authorization.permissions?.production_configure === true,
          automatic_ez_accept_enabled: automaticEzIntakeEnabled(env) && authorization.permissions?.production_configure === true && authorization.permissions?.ideas_promote === true,
          dedicated_vibe_intake_enabled: dedicatedVibeIntakeEnabled(env) && authorization.permissions?.production_configure === true && authorization.permissions?.ideas_promote === true,
          storyboard_auto_handoff_enabled: storyFirstAutomaticHandoffEnabled(env) &&
            authorization.permissions?.ideas_promote === true && authorization.permissions?.production_configure === true,
          ordinary_editor_boundary_enabled: editorGuardEnabled(env),
        });
      }
      if (dedicatedRoute) {
        requirePermission(authorization,"production_configure");
        let body=null;
        if(dedicatedRoute.kind==="vibe_create" || dedicatedRoute.kind==="vibe_request")requirePermission(authorization,"ideas_promote");
        if(dedicatedRoute.kind==="finished_create" || dedicatedRoute.kind==="automatic_ez_create" || dedicatedRoute.kind==="vibe_create" || (dedicatedRoute.kind==="vibe_request" && dedicatedRoute.operation==="start")) {
          try {body=await request.clone().json();}
          catch {throw new HttpError(400,"Request body must be valid JSON");}
        }
        const profiles=(await resolveAuthorizedContentProfiles(env,authorization)).map(profile=>({
          id:profile.id,brandIds:(Array.isArray(f(profile,"Brand"))?f(profile,"Brand"):[])
            .filter(id=>membershipAllowsBrand(authorization,[id])),
        }));
        const allowed=await verifyDedicatedProductionAccess({
          route:dedicatedRoute,body,scope:{organizationId:authorization?.organization?.record_id,profiles},
          read:path=>adminHoldSupabaseRest(env,path),loadIdea:id=>loadAuthorizedIdea(env,id,authorization),
          loadRequest:id=>loadAuthorizedProductionRequest(env,id,authorization),
        });
        if(!allowed)throw new HttpError(403,"Dedicated Production source or ownership could not be verified");
        if(dedicatedRoute.kind==="automatic_ez_request" && dedicatedRoute.operation==="accept") {
          assertWriteRequest(request,env);
          requirePermission(authorization,"ideas_promote");
          if(!env.STUDIO_MEDIA)throw new HttpError(503,"Automatic EZ intake lock unavailable");
          return await withOutputApprovalLock(env.STUDIO_MEDIA,dedicatedRoute.id,()=>
            createProductionRequestFromBody(request,env,authorization,url,ctx,{automaticEzAcceptId:dedicatedRoute.id}));
        }
        if(["automatic_ez_request","vibe_request"].includes(dedicatedRoute.kind) && dedicatedRoute.operation==="snapshot")
          url.searchParams.set("snapshot","1");
      }

      // #3094 ordinary editor boundary. Internal producers call shared helpers
      // directly and never acquire editor access from a browser-controlled flag.
      if (editorGuardEnabled(env) && !dedicatedRoute) {
        const editorRoute=classifyProductionEditorHttp(url.pathname,request.method,url.searchParams);
        if(editorRoute) {
          assertEditorGuardReady(env);
          requirePermission(authorization,"production_configure");
          let ideaRecordId=null;
          if(editorRoute.kind==="create_request") {
            try {ideaRecordId=(await request.clone().json())?.idea_record_id;}
            catch {throw new HttpError(400,"Request body must be valid JSON");}
          }
          const profiles=(await resolveAuthorizedContentProfiles(env,authorization)).map(profile=>({
            id:profile.id,brandIds:(Array.isArray(f(profile,"Brand"))?f(profile,"Brand"):[])
              .filter(id=>membershipAllowsBrand(authorization,[id])),
          }));
          const allowed=await verifyEditorHttpAccess({
            route:editorRoute,requestId:ideaRecordId,
            scope:{organizationId:authorization?.organization?.record_id,profiles},
            read:path=>adminHoldSupabaseRest(env,path),
            loadIdea:id=>loadAuthorizedIdea(env,id,authorization),
          });
          if(!allowed) throw new HttpError(409,
            "Ordinary Production is available only to explicitly Manual Production Ideas. Automatic or dedicated work is tracked outside Production.");
        }
      }

      // QA is tenant-admin-only and cannot mutate pipeline output or publish state.
      if (isQaRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method === "POST") assertWriteRequest(request, env);
        // Exact operator-triggered Quality Agent canary. Same detector and
        // fenced repair adapter as cron; never a human approval operation.
        if(url.pathname==="/api/admin/qa/quality-native-repair/run"&&request.method==="POST"){
          if(studioWriteSource(env)!=="supabase"||!studioSupabaseConfigured(env))
            throw new HttpError(503,"Quality native repair is disabled");
          const target=manualQualityCanaryTarget(env);
          if(!/^rec[A-Za-z0-9]{14}$/.test(target))throw new HttpError(503,"Exact canary is not configured");
          if(!/^application\/json(?:\s*;|$)/i.test(String(request.headers.get("Content-Type")||"")))
            throw new HttpError(415,"JSON required");
          if(request.headers.get("Content-Length")&&Number(request.headers.get("Content-Length"))>256)
            throw new HttpError(413,"Request too large");
          const raw=await request.text();
          if(raw.length>256)throw new HttpError(413,"Request too large");
          let body;try{body=JSON.parse(raw)}catch{throw new HttpError(400,"Invalid JSON")}
          if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==1||body.record_id!==target)
            throw new HttpError(400,"Exact configured record required");
          const result=await runQualityFactoryHandoffCron({
            read:path=>adminHoldSupabaseRest(env,path),limit:4,canaryRecordId:target,
            repair:report=>recoverNativeReviewWithRebuild(env,report,{manualCanaryRecordId:target}),
            logger:receipt=>console.info("QA_FACTORY_HANDOFF_MANUAL_2853",JSON.stringify(receipt)),
          });
          return respond(request,env,{...result,requires_human_approval:true});
        }
        return await handleQaApi({request,url,env,authorization,airtableFetch,respond});
      }

      // An approved held revision can be reopened for creative redo without
      // watermark QA. The original hold and publishing restrictions remain.
      const heldRedoMatch=/^\/api\/rendering-review\/outputs\/(rec[A-Za-z0-9]{14})\/request-redo$/.exec(url.pathname);
      if(heldRedoMatch&&request.method==="POST"){
        requirePermission(authorization,"outputs_review");
        if(!(await reviewAuthorizedProfiles(env,authorization)).some(p=>p.id===CHICAGO_PROFILE_ID))
          throw new HttpError(403,"Chicago review membership required");
        assertWriteRequest(request,env);
        if(!/^application\/json(?:\s*;|$)/i.test(String(request.headers.get("Content-Type")||"")))
          throw new HttpError(415,"JSON required");
        const raw=await request.text();
        if(raw.length>3800)throw new HttpError(413,"Redo request too large");
        let body;try{body=JSON.parse(raw)}catch{throw new HttpError(400,"Invalid JSON")}
        if(!body||typeof body!=="object"||Array.isArray(body)||
           Object.keys(body).length!==3||
           Object.keys(body).some(k=>!["note","client_request_id","expected_version"].includes(k)))
          throw new HttpError(400,"Exact creative redo input required");
        return respond(request,env,await requestApprovedHeldCreativeRedo({
          output_id:heldRedoMatch[1],note:body.note,
          client_request_id:body.client_request_id,expected_version:body.expected_version,
          actor_id:authorization.user?.record_id,
          operations:makeReviewFactoryHandoffOperations(env),
        }));
      }

      // Factory promotion is a separate, authenticated retry for a review
      // that was creatively accepted before the automatic handoff existed.
      const factoryMatch=/^\/api\/rendering-review\/outputs\/(rec[A-Za-z0-9]{14})\/factory-handoff$/.exec(url.pathname);
      if(factoryMatch && request.method==="POST") {
        requirePermission(authorization,"outputs_review");
        if(!(await reviewAuthorizedProfiles(env,authorization)).some(p=>p.id===CHICAGO_PROFILE_ID))
          throw new HttpError(403,"Chicago review membership required");
        assertWriteRequest(request,env);
        return respond(request,env,await handoffApprovedReviewToFactory({
          output_id:factoryMatch[1],env,
          operations:makeReviewFactoryHandoffOperations(env),
        }));
      }

      if (url.pathname.startsWith("/api/rendering-review/")) {
        requirePermission(authorization, "outputs_review");
        // Byte-range MP4 streaming for a completed, exact, held V2+ attempt.
        // Google Drive iframes return HTTP 400 in some iOS browsers. No
        // caller-supplied Drive ID is accepted, and this cannot publish.
        if (isReviewAttemptPreviewRoute) {
          // Await so preview denials are handled by the outer Worker error boundary.
          return await serveReviewAttemptVideo({
            request,env,url,authorization,
            loadWorkspace: outputId => readRenderingReviewWorkspace({
              env,
              url:new URL("/api/rendering-review/outputs/"+outputId,url),
              authorization,
              operations:{
                    listRecords:reviewListRecords,
                listRecordsPage:reviewListRecordsPage,
                airtableFetch,
              },
            }),
            listAttempts:attemptId=>reviewListRecords(env,RENDER_REVIEW_TABLES.attempts,{
              limit:2,filterFormula:'{Attempt_ID}="'+attemptId+'"',
              fields:["Attempt_ID","Session_ID","Output_Record_ID",
                "Attempt_Number","Attempt_Status","Artifact_File_ID"],
            }),
            readVideo:(_file,_source,probe,config,identity)=>fetchTrustedRunnerReviewMedia({
              env:config,outputId:identity.outputId,attemptId:identity.attemptId,request:probe,
            }),
            copyHeaders:copyDriveVideoHeaders,
          });
        }
        // Read-only authenticated model proposal handoff. Keep this separate
        // from user-message writes and every render/approval/publish action.
        // Protected Chicago Producer conversation. Only this route may persist
        // genuine model replies, through the existing versioned session owner.
        // Explicit human commit of a verified frozen creative plan.
        // Completely OFF until the isolated renderer/outbox consumer exists.
        // User explicitly requests source-library crop PREPARATION, not a
        // Producer message, render, approval, schedule, or publication.
        const prepareLibraryMatch = /^\/api\/rendering-review\/outputs\/(rec[A-Za-z0-9]{14})\/prepare-library-stills$/.exec(url.pathname);
        if(prepareLibraryMatch&&request.method==="POST"){
          if(!producerConversationWritesEnabled(env))
            throw new HttpError(405,"Review library preparation is not enabled");
          assertWriteRequest(request,env);
          if(!(await reviewAuthorizedProfiles(env,authorization)).some(p=>p.id===CHICAGO_PROFILE_ID))
            throw new HttpError(403,"Chicago review membership required");
          if(!/^application\/json(?:\s*;|$)/i.test(String(request.headers.get("Content-Type")||"")))
            throw new HttpError(415,"JSON required");
          const raw=await request.text();
          if(raw.length>800)throw new HttpError(413,"Prepare request too large");
          let body;try{body=JSON.parse(raw)}catch{throw new HttpError(400,"Invalid JSON")}
          if(!body||Array.isArray(body)||typeof body!=="object"||
             Object.keys(body).length!==3||
             Object.keys(body).some(k=>!["intent","expected_version","client_request_id"].includes(k))||
             body.intent!=="prepare_selected_photos_no_render"||
             typeof body.client_request_id!=="string"||
             !/^[A-Za-z0-9_-]{8,120}$/.test(body.client_request_id))
            throw new HttpError(400,"Explicit photo preparation intent required");
          let adapter;
          const authorizeOutput=async outputId=>{
            const view=await adapter.readOutput(outputId);
            return view.profile_id===CHICAGO_PROFILE_ID&&
              view.output_type==="Instagram Reel"&&view.platform==="Instagram";
          };
          adapter=makeRenderingReviewAirtableOperations({
            env,airtableFetch,listRecords:reviewListRecords,readField:f,
            withOutputApprovalLock,authorizeReview:authorizeOutput,
            authorizeEvent:async()=>false,
            revokeScheduleUnderHold:async()=>{throw new HttpError(405,"Schedule changes prohibited");},
            mutationGate:false,
          });
          const result=await prepareReviewLibraryStills({
            output_id:prepareLibraryMatch[1],
            expected_version:body.expected_version,operations:adapter,
            readRecord:(table,id)=>airtableFetch(env,table,id),readField:f,
            listRecords:(table,params)=>reviewListRecords(env,table,params),
            createQueue:async fields=>{
              const result=await airtableFetch(env,"tblBZLXPd1p2NRWRK","",{
                method:"POST",body:JSON.stringify({records:[{fields}],typecast:false}),
              });
              return result.records||[];
            },
            withLock:(outputId,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,outputId,fn),
          });
          return respond(request,env,result);
        }
        const commitAttemptMatch = /^\/api\/rendering-review\/outputs\/(rec[A-Za-z0-9]{14})\/commit-attempt$/.exec(url.pathname);
        if (commitAttemptMatch && request.method === "POST") {
          if (!renderAttemptCommitEnabled(env))
            throw new HttpError(405, "Rendering Review render commits are disabled");
          assertWriteRequest(request,env);
          const chicagoMembership = (await reviewAuthorizedProfiles(env,authorization))
            .some(profile => profile.id === CHICAGO_PROFILE_ID);
          if (!chicagoMembership) throw new HttpError(403,"Chicago review membership required");
          if (!/^application\/json(?:\s*;|$)/i.test(String(request.headers.get("Content-Type")||"")))
            throw new HttpError(415,"JSON required");
          const raw=await request.text();
          if(raw.length>900)throw new HttpError(413,"Commit request too large");
          let body;
          try{body=JSON.parse(raw)}catch{throw new HttpError(400,"Invalid commit request")}
          if(!body||Array.isArray(body)||typeof body!=="object"||
             Object.keys(body).length!==5||
             Object.keys(body).some(k=>!["intent","expected_version","plan_version",
               "plan_hash","client_request_id"].includes(k))||
             body.intent!=="render_this_plan")
            throw new HttpError(400,"Explicit render intent and exact frozen-plan identity required");
          let adapter;
          const authorizeOutput = async outputId => {
            const view=await adapter.readOutput(outputId);
            return view.profile_id===CHICAGO_PROFILE_ID&&
              view.output_type==="Instagram Reel"&&view.platform==="Instagram";
          };
          adapter=makeRenderingReviewOutboxAirtableOperations({
            env,airtableFetch,listRecords:reviewListRecords,readField:f,
            withOutputApprovalLock,authorizeReview:authorizeOutput,
          });
          const receipt=await commitReviewAttempt({
            env,output_id:commitAttemptMatch[1],authorization,operations:adapter,
            expected_version:body.expected_version,plan_version:body.plan_version,
            plan_hash:body.plan_hash,client_request_id:body.client_request_id,
          });
          // Only the exact, already held and committed Chicago pilot may
          // ask the authenticated Runner to begin one render. The Runner
          // independently claims the Job and enforces its own allowlist.
          // Failure leaves a durable queued Job for reconciliation, never a
          // public publish or an automatic second Remotion request.
          let renderTrigger={render_triggered:false};
          if(receipt.ok===true&&receipt.hold_active===true&&
             receipt.public_post_created===false&&
             env.RENDERING_REVIEW_EXACT_RENDER_TRIGGER_ENABLED==="true"){
            const base=String(env.PIPELINE_RUNNER_URL||"").trim().replace(/\/+$/,"");
            const secret=String(env.PIPELINE_RUNNER_SHARED_SECRET||"").trim();
            if(/^https:\/\//.test(base)&&secret.length>=24){
              try{
                const fired=await fetch(base+"/jobs/rendering-review/run-exact",{
                  method:"POST",redirect:"error",
                  headers:{"Content-Type":"application/json","X-Pipeline-Secret":secret},
                  body:JSON.stringify({output_id:commitAttemptMatch[1],
                    job_id:receipt.job_id}),
                  signal:AbortSignal.timeout(12000),
                });
                const status=await fired.json();
                renderTrigger={
                  render_triggered:fired.status===202&&status?.accepted===true&&
                    status.job_id===receipt.job_id&&
                    status.output_id===commitAttemptMatch[1],
                };
              }catch{
                renderTrigger={render_triggered:false,
                  render_trigger_status:"RUNNER_ACK_UNVERIFIED"};
              }
            }
          }
          return respond(request,env,{...receipt,...renderTrigger});
        }
        const conversationMatch = /^\/api\/rendering-review\/outputs\/(rec[A-Za-z0-9]{14})\/producer-conversation$/.exec(url.pathname);
        if (conversationMatch && request.method === "POST") {
          if (!producerConversationWritesEnabled(env))
            throw new HttpError(405, "Rendering Review Producer conversations are not enabled");
          const chicagoMembership = (await reviewAuthorizedProfiles(env, authorization))
            .some(profile => profile.id === CHICAGO_PROFILE_ID);
          if (!chicagoMembership) throw new HttpError(403, "Chicago Rendering Review membership required");
          let adapter;
          const authorizeOutput = async outputId => {
            const view = await adapter.readOutput(outputId);
            return view.profile_id === CHICAGO_PROFILE_ID &&
              view.output_type === "Instagram Reel" && view.platform === "Instagram";
          };
          adapter = makeRenderingReviewAirtableOperations({
            env, airtableFetch, listRecords: reviewListRecords, readField: f,
            withOutputApprovalLock, authorizeReview: authorizeOutput,
            authorizeEvent: async (_id, event) =>
              event?.type === "PRODUCER_CANDIDATE" ||
              event?.type === "PROPOSE_PLAN",
            revokeScheduleUnderHold: async () => {
              throw new HttpError(405, "Producer conversations cannot change schedules");
            },
            // Only the six-gated conversation route can persist candidates.
            // No enrollment, schedule, render, approval or hold-release action.
            mutationGate: true,
          });
          // The bridge validates its own strict body allowlist and CSRF gate.
          // Clone only so the same accepted literal direction may be persisted.
          const literal = request.clone();
          const proposed = await handleReviewProducerProposal({
            request, env, authorization, output_id: conversationMatch[1],
            assertWriteRequest, operations: adapter,
          });
          let input;
          try { input = JSON.parse(await literal.text()); }
          catch { throw new HttpError(400, "Invalid Producer conversation input"); }
          const result = await persistReviewProducerCandidate({
            env, output_id: conversationMatch[1], authorization, operations: adapter,
            expected_version: proposed.expected_version,
            client_request_id: proposed.client_request_id,
            direction: input.direction, proposal: proposed.proposal,
          });
          // Candidate text does not grant render authority. Independently read
          // the current held Reel, Production Request and owned Drive assets,
          // then freeze a plan only if every requested scene is ready.
          let planReceipt = {ready:false,persisted:false,blockers:[]};
          try {
            planReceipt = await persistReadyReviewPlan({
              env, output_id:conversationMatch[1], operations:adapter,
              readRecord:(table,id)=>airtableFetch(env,table,id),
              readField:f,
              // Resolve library crops by immutable source Drive identities
              // in the same authoritative Airtable scope as the review.
              readLibraryVariants:async fileIds=>{
                if(!Array.isArray(fileIds)||fileIds.length>16||
                   fileIds.some(id=>!/^[A-Za-z0-9_-]{16,}$/.test(id)))
                  throw new HttpError(400,"Invalid catalog source identities");
                if(!fileIds.length)return [];
                const formula='AND({Asset_Kind}="Platform Variant",'+
                  'OR('+fileIds.map(id=>
                    '{Source_Drive_File_ID}="'+id+'"').join(',')+'))';
                return reviewListRecords(env,"tblBZLXPd1p2NRWRK",{
                  limit:400,filterFormula:formula,
                  fields:["Source_Media_Asset","Source_Drive_File_ID",
                    "Source_Size_Bytes","Source_Asset_ID","Asset_Kind",
                    "Aspect_Ratio","Variant_Style","Transfer_Status",
                    "Preview_Status","Preview_URL","Drive_File_ID",
                    "Generated_Media_Asset","Target_File_Name",
                    "Production_Request_Record_ID","Completed_At"],
                });
              },
              // A later V3+ revision must independently verify the completed
              // V2 MP4 projection, never silently fall back to original V1.
              loadCompletedAttempt:async attemptId=>{
                if(!/^[A-Za-z0-9_-]{8,120}$/.test(String(attemptId||"")))
                  throw new HttpError(400,"Invalid source attempt");
                const rows=await reviewListRecords(env,RENDER_REVIEW_TABLES.attempts,{
                  limit:2,filterFormula:'{Attempt_ID}="'+attemptId+'"',
                  fields:["Attempt_ID","Session_ID","Output_Record_ID",
                    "Attempt_Number","Attempt_Status","Artifact_File_ID",
                    "Artifact_URL","Validation_Evidence_JSON"],
                });
                if(!Array.isArray(rows)||rows.length!==1)
                  throw new HttpError(409,"Source revision attempt missing or ambiguous");
                return rows[0];
              },
            });
          } catch (error) {
            console.warn("Rendering Review plan not ready",error?.code||"PLAN_UNAVAILABLE");
            planReceipt = {ready:false,persisted:false,blockers:[],
              status:"needs_review",reason:error?.code||"PLAN_UNAVAILABLE"};
          }
          return respond(request,env,{...result,
            plan_ready:planReceipt.ready===true,
            plan_persisted:planReceipt.persisted===true,
            plan_blockers:planReceipt.blockers||[],
          });
        }
        const proposalMatch = /^\/api\/rendering-review\/outputs\/(rec[A-Za-z0-9]{14})\/producer-proposal$/.exec(url.pathname);
        if (proposalMatch && request.method === "POST") {
          if (!reviewProducerBridgeEnabled(env))
            throw new HttpError(405, "Rendering Review Producer is not enabled");
          const chicagoMembership = (await reviewAuthorizedProfiles(env, authorization))
            .some(profile => profile.id === CHICAGO_PROFILE_ID);
          if (!chicagoMembership) throw new HttpError(403, "Chicago Rendering Review membership required");
          let adapter;
          const authorizeOutput = async outputId => {
            const view = await adapter.readOutput(outputId);
            return view.profile_id === CHICAGO_PROFILE_ID &&
              view.output_type === "Instagram Reel" && view.platform === "Instagram";
          };
          adapter = makeRenderingReviewAirtableOperations({
            env, airtableFetch, listRecords: reviewListRecords, readField: f,
            withOutputApprovalLock, authorizeReview: authorizeOutput,
            authorizeEvent: async () => false,
            revokeScheduleUnderHold: async () => {
              throw new HttpError(405, "Producer proposals cannot change schedules");
            },
            mutationGate: false,
          });
          const result = await handleReviewProducerProposal({
            request, env, authorization, output_id: proposalMatch[1],
            assertWriteRequest, operations: adapter,
          });
          return respond(request, env, result);
        }
        const acceptMatch = /^\/api\/rendering-review\/outputs\/(rec[A-Za-z0-9]{14})\/approve$/.exec(url.pathname);
        if (acceptMatch && request.method === "POST") {
          const permitted = (await reviewAuthorizedProfiles(env,authorization))
            .some(p=>p.id===CHICAGO_PROFILE_ID);
          if(!permitted) throw new HttpError(403,"Chicago review membership required");
          let adapter;
          const authorizeOutput=async id=>{
            const view=await adapter.readOutput(id);
            return view.id===id&&view.profile_id===CHICAGO_PROFILE_ID&&
              view.platform==="Instagram"&&view.output_type==="Instagram Reel";
          };
          adapter=makeRenderingReviewAirtableOperations({
            env,airtableFetch,listRecords:reviewListRecords,readField:f,
            withOutputApprovalLock,authorizeReview:authorizeOutput,
            authorizeEvent:async (_id,event)=>
              event?.type==="APPROVE_ATTEMPT"&&event?.pilot_creative_only===true,
            revokeScheduleUnderHold:async()=>{
              throw new HttpError(405,"Creative acceptance cannot change schedules");
            },
            mutationGate:true,
          });
          const accepted=await acceptReviewCreativeOnly({
            request,env,authorization,output_id:acceptMatch[1],
            assertWriteRequest,operations:adapter,
          });
          // Preserve durable creative acceptance when delivery QA is pending.
          // Factory transfer is a separate step; an unverified watermark never
          // prevents an approved held V2 from going back to Producer for redo.
          try{
            const transferred=await handoffApprovedReviewToFactory({
              output_id:acceptMatch[1],env,
              operations:makeReviewFactoryHandoffOperations(env),
            });
            return respond(request,env,{...accepted,
              factory_handoff:transferred,factory_ready:transferred.factory_ready,
              review_hold_active:false,
            });
          }catch(error){
            console.warn("Approved V2 Factory handoff deferred",acceptMatch[1],
              String(error?.code||error?.message||"UNKNOWN"));
            return respond(request,env,{...accepted,
              factory_ready:false,factory_handoff_pending:true,
              factory_handoff_code:String(error?.code||"FACTORY_HANDOFF_UNVERIFIED"),
              review_hold_active:null,
              publication_changed:false,instagram_upload_created:false,
            });
          }
        }
        const enrollmentMatch = /^\/api\/rendering-review\/factory\/outputs\/(rec[A-Za-z0-9]{14})\/request-changes$/.exec(url.pathname);
        if (enrollmentMatch && request.method === "POST") {
          // Factory is the only authenticated UI entry into conversational review.
          // The old /outputs/:id/enroll route is deliberately not mounted.
          // Mandatory comments are validated and saved with the first session.
          if (!reviewEnrollmentWriteEnabled(env))
            throw new HttpError(405, "Rendering Review enrollment is not enabled");
          const chicagoMembership = (await reviewAuthorizedProfiles(env, authorization))
            .some(profile => profile.id === CHICAGO_PROFILE_ID);
          if (!chicagoMembership) throw new HttpError(403, "Chicago Rendering Review membership required");
          let adapter;
          const authorizeOutput = async outputId => {
            const view = await adapter.readOutput(outputId);
            return view.profile_id === CHICAGO_PROFILE_ID &&
              view.platform === "Instagram" && view.output_type === "Instagram Reel";
          };
          adapter = composeRenderingReviewEnrollmentOperations({
            env, airtableFetch, listRecords: reviewListRecords, readField: f,
            withOutputApprovalLock,
            authorizeReview: authorizeOutput,
            authorizeEvent: async () => false, // Enrollment does not mutate conversations.
            writeVacateUnderLane: async ({ output_id, fields, signal, review_hold_id, review_owner }) => {
              if (signal?.aborted) throw new HttpError(409, "Review scheduling lease was interrupted");
              // This callback is invoked ONLY by the canonical MAE transaction
              // while the same output approval lock and review hold are owned.
              const latest = await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, output_id);
              if (latest?.id !== output_id || !latest.fields ||
                  f(latest, "Studio_Render_Review_Hold_Active") !== true ||
                  String(f(latest, "Studio_Render_Review_Hold_ID") || "") !== review_hold_id ||
                  String(f(latest, "Studio_Render_Review_Hold_Owner") || "") !== review_owner ||
                  String(f(latest, "Studio_Render_Review_Session_ID") || "") !== review_owner ||
                  f(latest, "Do_Not_Publish") !== true ||
                  f(latest, "Publish_Started_At") || f(latest, "Publish_Locked_At") ||
                  f(latest, "Publish_Locked_By") || f(latest, "Platform_Media_ID") ||
                  f(latest, "Platform_Post_ID") || f(latest, "Platform_Post_URL") ||
                  f(latest, "Published_At"))
                throw new HttpError(409, "Review hold or dispatch authority changed before atomic schedule vacate");
              if (signal?.aborted) throw new HttpError(409, "Review scheduling lease was interrupted");
              return airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, output_id, {
                method: "PATCH", body: JSON.stringify({ fields, typecast: false }),
              });
            },
            postCommit: async ({ output }) => {
              // Mirror is never the approval/schedule authority. Its failure
              // must not rewrite or revert an Airtable-verified vacate.
              try {
                const synced = await syncAirtableOutputRowToSupabase(env, output, { fullRecord: true });
                if (synced?.ok === false)
                  console.warn("Rendering Review atomic vacate mirror deferred", output.id);
              } catch (error) {
                console.warn("Rendering Review atomic vacate mirror deferred", output.id, error);
              }
            },
          });
          const result = await handleRenderingReviewEnrollRequest({
            request, env, authorization, output_id: enrollmentMatch[1],
            assertWriteRequest,
            authorizeChicagoMembership: async () => chicagoMembership,
            operations: adapter,
          });
          return respond(request, env, result);
        }
        const feedbackMatch = /^\/api\/rendering-review\/outputs\/(rec[A-Za-z0-9]{14})\/(messages|next-revision-feedback|review-feedback)$/.exec(url.pathname);
        if (feedbackMatch && request.method === "POST") {
          const inFlightOnly=feedbackMatch[2]==="next-revision-feedback";
          const reviewNoteOnly=feedbackMatch[2]==="review-feedback";
          // This note-only route inherits the existing Producer rollout gates.
          // Legacy /messages retains its independent deny-by-default flags.
          if (inFlightOnly || reviewNoteOnly ? !producerConversationWritesEnabled(env) :
              !reviewFeedbackWriteEnabled(env))
            throw new HttpError(405, "Rendering Review feedback is not enabled");
          const permitted = (await reviewAuthorizedProfiles(env, authorization))
            .some(profile => profile.id === CHICAGO_PROFILE_ID);
          if (!permitted) throw new HttpError(403, "Chicago Rendering Review membership required");
          let adapter;
          const authorizeOutput = async outputId => {
            const view = await adapter.readOutput(outputId);
            return view.profile_id === CHICAGO_PROFILE_ID &&
              view.output_type === "Instagram Reel" && view.platform === "Instagram";
          };
          adapter = makeRenderingReviewAirtableOperations({
            env, airtableFetch, listRecords:reviewListRecords, readField:f,
            withOutputApprovalLock,
            authorizeReview:authorizeOutput,
            authorizeEvent:async (_outputId,event) =>
              event?.type === "MESSAGE" && event?.role === "user",
            revokeScheduleUnderHold:async () => {
              throw new HttpError(503, "Rendering Review enrollment is not enabled by feedback submission");
            },
            mutationGate:true,
          });
          const operations = {
            ...adapter,
            getAuthenticatedActor:async () => ({
              id:authorization.user?.record_id,
              authenticated:authorization.authenticated,
              authorized:authorization.authorized,
              permissions:authorization.permissions,
            }),
            // Recheck authoritative Chicago identity under the same output
            // approval mutex used for the persisted session mutation.
            readHold:async outputId => {
              if (!await authorizeOutput(outputId))
                throw new HttpError(403, "Output is outside Chicago Reel scope");
              return adapter.readHold(outputId);
            },
          };
          const result = await handleRenderingReviewFeedbackRequest({
            request,env,authorization,output_id:feedbackMatch[1],
            assertWriteRequest,operations,in_flight_only:inFlightOnly,
            review_note_only:reviewNoteOnly,
          });
          return respond(request,env,result);
        }
        if (request.method !== "GET") throw new HttpError(405, "Rendering Review mutations are not enabled");
        const result = await readRenderingReviewWorkspace({
          env, url, authorization,
          operations: {
            authorizedProfiles: reviewAuthorizedProfiles,
            listRecords: reviewListRecords,
            listRecordsPage: reviewListRecordsPage,
            airtableFetch,
          },
        });
        return respond(request, env, result);
      }

      if (isMediaLibraryStillsRoute) {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        requirePermission(authorization, "production_configure");
        return getMediaLibraryStills(request, env, url, authorization);
      }

      if (isMediaAssetPreviewRoute) {
        return await mediaAssetImagePreview(request, env, url, authorization);
      }

      if (isMediaAssetStreamRoute) {
        if (request.method !== "GET" && request.method !== "HEAD") throw new HttpError(405, "Method not allowed");
        return mediaAssetVideoStream(request, env, url, authorization);
      }

      if (isAdminMakeDeployRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method === "GET") {
          return adminMakeDeployPage(request, env, authorization);
        }
        assertWriteRequest(request, env);
        return adminMakeDeploy(request, env, authorization);
      }

      if (isAdminFbPublicDiagnosticRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        const diagnostic = await studioDiagnoseFacebookPublicMakeOnce(env);
        return respond(request, env, diagnostic);
      }

      if (isAdminRepairControlRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method === "GET") return await adminRepairControlStatus(request, env);
        assertWriteRequest(request, env);
        return await adminRepairControl(request, env, authorization);
      }

      if (isAdminVisualVoiceoverCanaryRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        return studioPrepareVisualVoiceoverCanary(request, env);
      }

      if (isAiApiRoute) {
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure"]);
        if (request.method === "GET") return await getStudioAiApiStatus(request, env);
        if (request.method === "PATCH") {
          requirePermission(authorization, "tenant_admin");
          assertWriteRequest(request, env);
          return await patchStudioAiApiPreference(request, env);
        }
        throw new HttpError(405, "Method not allowed");
      }

      if (isAdminApprovedPastDueTriageRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        return getStudioApprovedPastDueTriage(request, env);
      }

      if (isAdminExceptionRecoveryRoute) {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        requirePermission(authorization, "tenant_admin");
        return getStudioExceptionRecoveryCenter(request, env);
      }

      if (isAdminExceptionConversationRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "GET" && request.method !== "POST") throw new HttpError(405, "Method not allowed");
        if (request.method === "POST") assertWriteRequest(request, env);
        return getStudioExceptionRecoveryConversation(request, env, authorization);
      }
      if (isAdminExceptionPreflightRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        return getStudioExceptionRecoveryPreflight(request, env);
      }

      if (isAdminExceptionReceiptRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        return getStudioExceptionRecoveryReceipt(request, env);
      }
      if (isAdminExceptionHistoryRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        return getStudioPublicationRecoveryHistory(request, env);
      }
      if (isAdminExceptionCountsRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        return getStudioExceptionRecoveryCounts(request, env);
      }
      if (isAdminExceptionActionRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        return runStudioExceptionRecoveryAction(request, env, authorization);
      }

      if (isOpsDeskInventoryRoute) {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure"]);
        return getStudioDeskInventory(request, env);
      }

      if (isOpsSupabaseSyncRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method === "GET") return getStudioSupabaseSyncStatus(request, env);
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        return postStudioSupabaseSync(request, env);
      }

      if (isOpsSupabaseMirrorCheckRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        return getStudioSupabaseMirrorCheck(request, env);
      }

      if (isOpsSupabaseAuthProveRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        return getStudioSupabaseAuthProve(request, env);
      }

      if (isOpsDeskActivityRoute) {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure"]);
        return getStudioDeskActivity(request, env);
      }

      if (isOpsDeskModeRoute) {
        if (request.method !== "PATCH") throw new HttpError(405, "Method not allowed");
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return patchStudioDeskMode(request, env);
      }

      if (isOpsLibraryCrossScopeRoute) {
        if (request.method !== "PATCH") throw new HttpError(405, "Method not allowed");
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return patchLibraryCrossScope(request, env);
      }

      if (isReadyProductionDiagnosticRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        return getStudioReadyProductionDiagnostic(request, env, url);
      }

      if (isOperationsRoute) {
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure"]);
        return await getStudioOperations(request, env, authorization);
      }

      if (isOperationsProfilesListRoute) {
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure"]);
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        return getStudioOperationsProfiles(request, env, authorization);
      }

      if (isOperationsQueueRoute) {
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure"]);
        return getStudioOperationsQueue(request, env, authorization);
      }

      if (isOperationsQueuePauseRoute) {
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure"]);
        assertWriteRequest(request, env);
        return pauseStudioOperationsQueueItem(request, env, authorization);
      }

      if (isOperationsQueueReorderRoute) {
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure"]);
        assertWriteRequest(request, env);
        return reorderStudioOperationsRenderQueue(request, env, authorization);
      }

      if (isFactoryBatchRoute) {
        requirePermission(authorization, "outputs_review");
        if (request.method === "GET") {
          if (url.searchParams.get("claims_diagnostic") === "1") {
            // Only an authenticated tenant admin may read bounded R2 claims.
            // This is intentionally independent of the expensive active-batch
            // R2 scan, and cannot mutate approval, Airtable, or publishing.
            requirePermission(authorization, "tenant_admin");
            return respond(request, env, await readFactoryClaimsDiagnostic(env.STUDIO_MEDIA));
          }
          return await factoryBatchStatusRoute(request, env, authorization);
        }
        if (request.method === "POST") {
          assertWriteRequest(request, env);
          return await factoryBatchSubmitRoute(request, env, authorization, ctx);
        }
        throw new HttpError(405, "Method not allowed");
      }

      // Read-only, Airtable-authoritative Factory correction discovery.
      // This endpoint cannot create holds, generate media, or publish. The
      // native gallery Runner/Factory integration has not passed its release
      // gate, so no client may treat this preview as an enabled POST batch.
      const correctionMatchesRoute = /^\/api\/factory\/outputs\/(rec[A-Za-z0-9]{14})\/correction-matches$/.exec(url.pathname);
      if (correctionMatchesRoute) {
        if (request.method !== "GET") throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"outputs_review");
        const productionRequestId=String(url.searchParams.get("production_request_id")||"");
        if(!/^rec[A-Za-z0-9]{14}$/.test(productionRequestId))
          throw new HttpError(400,"Exact Production Request is required");
        const authorized=await reviewAuthorizedProfiles(env,authorization);
        const snapshot=await loadAuthoritativeFactoryCorrection({
          outputId:correctionMatchesRoute[1],
          productionRequestId,
          authorizedProfileIds:authorized.map(row=>row.id),
          readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
          readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
          readMappings:async id=>{
            const endpoint=new URL("/api/production-requests/"+id+"/outputs",url);
            const result=await listProductionRequestOutputs(request,env,endpoint,authorization,ctx);
            if(!result.ok)throw new HttpError(result.status,"Authoritative Factory mappings unavailable");
            return result.json();
          },
          readWatermarkCatalog:()=>reviewListRecords(env,"tblSITCujCsJTNcDe",{
            limit:200,
            filterFormula:'AND({Asset_Role}="Watermark",{Asset_Status}="Available")',
            fields:["Asset Name","Asset_Role","Asset_Status","Rights_Status",
              "Active","Do_Not_Use","MIME_Type","Google Drive File ID","Content_Profile"],
          }),
          field:f,
        });
        return respond(request,env,{
          ok:true,
          source_output_id:correctionMatchesRoute[1],
          production_request_id:productionRequestId,
          batch_enabled:false,
          render_format:snapshot.source?.render_format||null,
          matching_outputs:snapshot.matches.map(row=>({
            id:row.id,platform:row.platform,output_type:row.output_type,
            review_render_supported:row.review_render_supported===true,
            review_render_reason:row.review_render_reason||null,
          })),
        });
      }

      // Verified, read-only source inspection: actual Drive bytes and catalog
      // rights via the protected Runner. No generation or publishing permission.
      const galleryBytesMatch = new RegExp("^/api/factory/outputs/(rec[A-Za-z0-9]{14})/gallery-source-preflight$").exec(url.pathname);
      if (galleryBytesMatch) {
        if (request.method !== "GET") throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"outputs_review");
        const profiles=await reviewAuthorizedProfiles(env,authorization);
        const inventory=await readAuthoritativeGalleryInventory({
          output_id:galleryBytesMatch[1],
          authorized_profile_ids:profiles.map(p=>p.id),
          readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
          readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
          readSlides:async ids=>reviewListRecords(env,"tblcnQDBvUngpjDED",{
            limit:ids.length,
            filterFormula:'OR('+ids.map(id=>'RECORD_ID()="'+id+'"').join(',')+')',
            fields:["Content Item","Platform Output","Platform","Slide Number",
              "Aspect Ratio","Deleted From Carousel","Approved For Final",
              "Review Status","Asset_4x5_File_ID","Asset_1x1_File_ID",
              "Asset_9x16_File_ID","Final Google Drive File ID"],
          }),
        });
        const verification=await verifyGallerySourceBytes({
          env,output_id:galleryBytesMatch[1],inventory,
        });
        return respond(request,env,verification);
      }

      // Read-only native gallery revision history: exact authenticated profile
      // and Airtable attempt IDs. Metadata is never an approval receipt.
      const galleryStatusMatch = new RegExp("^/api/factory/outputs/(rec[A-Za-z0-9]{14})/gallery-revision-status$").exec(url.pathname);
      if (galleryStatusMatch) {
        if (request.method !== "GET") throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"outputs_review");
        const authorized=await reviewAuthorizedProfiles(env,authorization);
        const status=await readGalleryRevisionStatus({
          output_id:galleryStatusMatch[1],
          job_id:url.searchParams.get("job_id")||null,
          authorized_profile_ids:authorized.map(p=>p.id),
          readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
          readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
          listRecords:(table,params)=>reviewListRecords(env,table,params),
        });
        return respond(request,env,{...status,private_preview_available:env.NATIVE_GALLERY_PRIVATE_PREVIEW_ENABLED==="true",creative_review_available:nativeGalleryCreativeReviewEnabled(env),factory_preflight_available:nativeGalleryFactoryPreflightEnabled(env),factory_handoff_available:nativeGalleryPrivateFactoryHandoffEnabled(env),hold_enrollment_request_enabled:nativeGalleryEnrollmentEnabled(env),generation_request_enabled:nativeGalleryJobsEnabled(env)});
      }

      // Preview original gallery/source metadata only. This is deliberately
      // read-only and never substitutes Airtable links for a verified Drive,
      // rights or profile-watermark receipt.
      const galleryInventoryMatch = /^\/api\/factory\/outputs\/(rec[A-Za-z0-9]{14})\/gallery-inventory$/.exec(url.pathname);
      if (galleryInventoryMatch) {
        if (request.method !== "GET") throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"outputs_review");
        const profiles=await reviewAuthorizedProfiles(env,authorization);
        const source=await readAuthoritativeGalleryInventory({
          output_id:galleryInventoryMatch[1],
          authorized_profile_ids:profiles.map(p=>p.id),
          readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
          readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
          readSlides:async ids=>reviewListRecords(env,"tblcnQDBvUngpjDED",{
            limit:ids.length,
            filterFormula:'OR('+ids.map(id=>'RECORD_ID()="'+id+'"').join(',')+')',
            fields:["Content Item","Platform Output","Platform","Slide Number",
              "Aspect Ratio","Deleted From Carousel","Approved For Final",
              "Review Status","Asset_4x5_File_ID","Asset_1x1_File_ID",
              "Asset_9x16_File_ID","Final Google Drive File ID"],
          }),
        });
        return respond(request,env,{...source,source_byte_preflight_available:gallerySourceBytePreflightEnabled(env)});
      }

      // Exact unscheduled native gallery hold: no schedule vacate, no render,
      // and no source/publisher mutation beyond persistent blocked output.
      const galleryEnrollMatch=new RegExp(
        "^/api/factory/outputs/(rec[A-Za-z0-9]{14})/gallery-enroll$"
      ).exec(url.pathname);
      if(galleryEnrollMatch){
        if(request.method!=="POST")throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"outputs_review");
        assertWriteRequest(request,env);
        const authorized=await reviewAuthorizedProfiles(env,authorization);
        const result=await enrollNativeGalleryHold({
          request,env,output_id:galleryEnrollMatch[1],
          authorization,assertWriteRequest,
          operations:{
            withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
            readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
            readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
            authorizeProfile:id=>authorized.some(p=>p.id===id),
            listJobs:(id)=>reviewListRecords(env,NATIVE_GALLERY_JOBS_TABLE,{
              limit:2,filterFormula:'{Output_Record_ID}="'+id+'"',
              fields:["Job_ID","Output_Record_ID"],
            }),
            patchOutput:(id,fields)=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id,{
              method:"PATCH",body:JSON.stringify({fields,typecast:false}),
            }),
          },
        });
        return respond(request,env,result);
      }

      // Actual dedicated Airtable native-gallery generation intent, OFF by
      // default. Do not reuse the Chicago Reel job table or allow public
      // publishing. Trusted Runner preflight still lacks original watermark
      // placement/hold proof, so it cannot authorize generation yet.
      const galleryGenerateMatch = new RegExp(
        "^/api/factory/outputs/(rec[A-Za-z0-9]{14})/gallery-generate$"
      ).exec(url.pathname);
      if(galleryGenerateMatch){
        if(request.method!=="POST")throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"outputs_review");
        assertWriteRequest(request,env);
        const output_id=galleryGenerateMatch[1];
        const authorized=await reviewAuthorizedProfiles(env,authorization);
        const inventoryReader=async()=>readAuthoritativeGalleryInventory({
          output_id,authorized_profile_ids:authorized.map(p=>p.id),
          readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
          readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
          readSlides:async ids=>reviewListRecords(env,"tblcnQDBvUngpjDED",{
            limit:ids.length,
            filterFormula:'OR('+ids.map(id=>'RECORD_ID()="'+id+'"').join(',')+')',
            fields:["Content Item","Platform Output","Platform","Slide Number",
              "Aspect Ratio","Deleted From Carousel","Approved For Final",
              "Review Status","Asset_4x5_File_ID","Asset_1x1_File_ID",
              "Asset_9x16_File_ID","Final Google Drive File ID"],
          }),
        });
        const result=await handleNativeGalleryGenerate({
          request,env,output_id,authorization,
          assertWriteRequest,
          loadInventory:inventoryReader,
          jobAdapter:{
            airtableFetch,
            listRecords:(env,table,params)=>reviewListRecords(env,table,params),
            withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
            verifySource:async ({output_id:sourceOutput,
              profile_id,content_item_id,selected,hold_id})=>{
              // Executable original media must come from a protected, private
              // Runner manifest, not the metadata-only browser preflight.
              // This closure executes INSIDE the canonical output lock, after
              // Airtable Output + Content Item + owned Hold re-verification.
              const inventory=await inventoryReader();
              if(inventory.output_id!==sourceOutput||
                 inventory.profile_id!==profile_id||
                 inventory.content_item_id!==content_item_id)
                throw new HttpError(409,"Gallery source identity changed");
              const receipt=await readNativeGalleryPrivateManifest({
                env,output_id:sourceOutput,profile_id,content_item_id,
                aspect_ratio:inventory.aspect_ratio,
              });
              const expected=new Map(inventory.slides.map(slide=>[
                slide.slide_id,slide.order,
              ]));
              if(receipt.original_artifacts.length!==inventory.slide_count||
                 receipt.original_artifacts.some(row=>
                   expected.get(row.slot_id)!==row.order)||
                 selected.some(row=>expected.get(row.slide_id)!==row.order))
                throw new HttpError(409,"Gallery selected sources changed");
              return {...receipt,hold_id,publication_hold_verified:true};
            }
          },
        });
        return respond(request,env,result);
      }

      // Private held native gallery side-by-side images (V1 / V2).
      // Reviewer profile scope and per-job authority are rechecked, and
      // Runner independently reads actual Google Drive media bytes.
      const galleryPrivateMediaMatch = new RegExp(
        "^/api/factory/outputs/(rec[A-Za-z0-9]{14})/gallery/jobs/"+
        "([A-Za-z0-9_-]{8,120})/slides/(rec[A-Za-z0-9]{14})/(original|revised)$"
      ).exec(url.pathname);
      if(galleryPrivateMediaMatch){
        requirePermission(authorization,"outputs_review");
        const [,outputId,jobId,slideId,variant]=galleryPrivateMediaMatch;
        const profiles=await reviewAuthorizedProfiles(env,authorization);
        const readJob=async id=>{
          const rows=await reviewListRecords(env,NATIVE_GALLERY_JOBS_TABLE,{
            limit:2,filterFormula:'{Job_ID}="'+id+'"',
            fields:["Job_ID","Output_Record_ID","Content_Item_Record_ID",
              "Profile_Record_ID","Job_State","Hold_ID","Hold_Owner",
              "Revised_Manifest_SHA256"],
          });
          return Array.isArray(rows)&&rows.length===1?rows[0]:null;
        };
        return serveNativeGalleryPreview({
          request,env,authorization:{
            ...authorization,authorized_profile_ids:profiles.map(p=>p.id),
          },output_id:outputId,job_id:jobId,slide_id:slideId,variant,
          readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
          readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
          readJob,
        });
      }

      // Human-only creative accept/reject for an exact revised gallery.
      // This is NOT a Factory approval or publication state transition.
      const galleryCreativeMatch = new RegExp(
        "^/api/factory/outputs/(rec[A-Za-z0-9]{14})/gallery/jobs/"+
        "([A-Za-z0-9_-]{8,120})/creative-decision$"
      ).exec(url.pathname);
      if(galleryCreativeMatch){
        requirePermission(authorization,"outputs_review");
        assertWriteRequest(request,env);
        if(!nativeGalleryCreativeReviewEnabled(env))
          throw new HttpError(405,"Native gallery creative review disabled");
        const profiles=await reviewAuthorizedProfiles(env,authorization);
        const [,outputId,jobId]=galleryCreativeMatch;
        const readJob=async id=>{
          const rows=await reviewListRecords(env,NATIVE_GALLERY_JOBS_TABLE,{
            limit:2,filterFormula:'{Job_ID}="'+id+'"',
            fields:["Job_ID","Output_Record_ID","Content_Item_Record_ID",
              "Profile_Record_ID","Job_State","Row_Version","Hold_ID","Hold_Owner",
              "Original_Manifest_SHA256","Original_Manifest_JSON",
              "Revised_Manifest_SHA256","Revised_Manifest_JSON","Plan_JSON",
              "Creative_Decision","Creative_Decision_Actor"],
          });
          return Array.isArray(rows)&&rows.length===1?rows[0]:null;
        };
        const decision=await decideNativeGalleryCreative({
          request,env,output_id:outputId,job_id:jobId,
          authorization:{...authorization,
            authorized_profile_ids:profiles.map(p=>p.id)},
          assertWriteRequest,
          operations:{
            withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
            readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
            readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
            readJob,
            patchJob:(id,fields)=>airtableFetch(env,NATIVE_GALLERY_JOBS_TABLE,id,{
              method:"PATCH",body:JSON.stringify({fields,typecast:false}),
            }),
            verifyRevisedDriveArtifacts:args=>verifyNativeGalleryRevisionDrive({
              env,...args,
            }),
          },
        });
        return respond(request,env,decision);
      }

      // Read-only private Factory review packet for a human-accepted V2.
      // This independently checks the actual Drive bytes/rights, and makes
      // no Factory, schedule, approval, original slide or publishing write.
      const galleryFactoryPreflightMatch=new RegExp(
        "^/api/factory/outputs/(rec[A-Za-z0-9]{14})/gallery/jobs/"+
        "([A-Za-z0-9_-]{8,120})/factory-preflight$"
      ).exec(url.pathname);
      if(galleryFactoryPreflightMatch){
        if(request.method!=="GET")throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"outputs_review");
        const profiles=await reviewAuthorizedProfiles(env,authorization);
        const [,outputId,jobId]=galleryFactoryPreflightMatch;
        const readJob=async id=>{
          const rows=await reviewListRecords(env,NATIVE_GALLERY_JOBS_TABLE,{
            limit:2,filterFormula:'{Job_ID}="'+id+'"',
            fields:["Job_ID","Output_Record_ID","Content_Item_Record_ID",
              "Profile_Record_ID","Actor_Record_ID","Job_State","Row_Version",
              "Hold_ID","Hold_Owner","Plan_SHA256","Plan_JSON",
              "Original_Manifest_SHA256","Original_Manifest_JSON",
              "Revised_Manifest_SHA256","Revised_Manifest_JSON",
              "Creative_Decision","Creative_Decision_Actor"],
          });
          return Array.isArray(rows)&&rows.length===1?rows[0]:null;
        };
        const packet=await inspectNativeGalleryFactoryPreflight({
          request,env,output_id:outputId,job_id:jobId,
          authorization:{...authorization,
            authorized_profile_ids:profiles.map(p=>p.id)},
          operations:{
            readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
            readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
            readJob,
            verifyDrive:args=>verifyNativeGalleryRevisionDrive({env,...args}),
          },
        });
        return respond(request,env,packet);
      }

      // Exact creative-accepted native image revision -> held PRIVATE Factory
      // review inbox. Only the dedicated Airtable Job ledger changes; the
      // publishing hold, quarantined assets and output are NEVER released.
      const galleryPrivateFactoryHandoffMatch=new RegExp(
        "^/api/factory/outputs/(rec[A-Za-z0-9]{14})/gallery/jobs/"+
        "([A-Za-z0-9_-]{8,120})/factory-handoff$"
      ).exec(url.pathname);
      if(galleryPrivateFactoryHandoffMatch){
        if(request.method!=="POST")throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"outputs_review");
        assertWriteRequest(request,env);
        if(!nativeGalleryPrivateFactoryHandoffEnabled(env))
          throw new HttpError(405,"Private native Factory handoff disabled");
        const profiles=await reviewAuthorizedProfiles(env,authorization);
        const [,outputId,jobId]=galleryPrivateFactoryHandoffMatch;
        const readJob=async id=>{
          const rows=await reviewListRecords(env,NATIVE_GALLERY_JOBS_TABLE,{
            limit:2,filterFormula:'{Job_ID}="'+id+'"',
            fields:["Job_ID","Output_Record_ID","Content_Item_Record_ID",
              "Profile_Record_ID","Job_State","Row_Version",
              "Hold_ID","Hold_Owner","Plan_SHA256","Plan_JSON",
              "Original_Manifest_SHA256","Original_Manifest_JSON",
              "Revised_Manifest_SHA256","Revised_Manifest_JSON",
              "Creative_Decision","Creative_Decision_Actor",
              "Progress_Stage","Event_History_JSON"],
          });
          return Array.isArray(rows)&&rows.length===1?rows[0]:null;
        };
        const receipt=await handoffNativeGalleryToPrivateFactory({
          request,env,output_id:outputId,job_id:jobId,
          authorization:{...authorization,
            authorized_profile_ids:profiles.map(p=>p.id)},
          assertWriteRequest,
          operations:{
            withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
            readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
            readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
            readJob,
            patchJob:(id,fields)=>airtableFetch(env,NATIVE_GALLERY_JOBS_TABLE,id,{
              method:"PATCH",body:JSON.stringify({fields,typecast:false}),
            }),
            verifyDrive:args=>verifyNativeGalleryRevisionDrive({env,...args}),
          },
        });
        return respond(request,env,receipt);
      }

      // Exact per-slide gallery correction proposal; no generation, approval,
      // Drive upload, Airtable mutation, or publication. The POST body supplies
      // only slide IDs and user instructions; the source is reloaded under the
      // authenticated profile authority in this same request.
      const gallerySelectionPreviewMatch = /^\/api\/factory\/outputs\/(rec[A-Za-z0-9]{14})\/gallery-selection-preview$/.exec(url.pathname);
      if (gallerySelectionPreviewMatch) {
        if (request.method !== "POST") throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"outputs_review");
        assertWriteRequest(request,env);
        const supplied=await request.clone().json().catch(()=>null);
        if(!supplied||Array.isArray(supplied)||typeof supplied!=="object")
          throw new HttpError(400,"Exact slide selection required");
        const authorized=await reviewAuthorizedProfiles(env,authorization);
        const inventory=await readAuthoritativeGalleryInventory({
          output_id:gallerySelectionPreviewMatch[1],
          authorized_profile_ids:authorized.map(p=>p.id),
          readOutput:id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id),
          readContent:id=>airtableFetch(env,"tblwzN9AXWvmKVKPs",id),
          readSlides:async ids=>reviewListRecords(env,"tblcnQDBvUngpjDED",{
            limit:ids.length,
            filterFormula:'OR('+ids.map(id=>'RECORD_ID()="'+id+'"').join(',')+')',
            fields:["Content Item","Platform Output","Platform","Slide Number",
              "Aspect Ratio","Deleted From Carousel","Approved For Final",
              "Review Status","Asset_4x5_File_ID","Asset_1x1_File_ID",
              "Asset_9x16_File_ID","Final Google Drive File ID"],
          }),
        });
        const proposal=await previewNativeGalleryCorrection({
          output_id:gallerySelectionPreviewMatch[1],
          client_request_id:supplied.client_request_id,
          selected_slides:supplied.selected_slides,
          inventory,
        });
        return respond(request,env,proposal);
      }

      if (isFactoryDeskRoute) {
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure"]);
        if (request.method === "GET") return await getFactoryDesk(request, env, authorization, ctx);
        if (request.method === "POST") {
          assertWriteRequest(request, env);
          const input = await request.clone().json().catch(() => null);
          if (input?.action === "accept_held_creative") {
            // Factory creative acceptance is distinct from publishing authority.
            // Never modify output media, watermark evidence, hold or scheduler.
            requirePermission(authorization,"outputs_review");
            const result=await acceptFactoryHeldCreative({
              output_id:input.id,actor_id:authorization.user?.record_id,
              expected_version:input.expected_version,
              client_request_id:input.client_request_id,
              operations:makeReviewFactoryHandoffOperations(env),
            });
            return respond(request,env,{ok:true,action:"accept_held_creative",
              result,message:result.message||
                "Factory accepted creative review; publishing remains held.",
              refresh_required:true});
          }
          if (input?.action === "return_to_review") {
            requirePermission(authorization, "outputs_review");
            const result=await returnFactoryRevisionToProducer({
              output_id:input.id,note:input.note,
              client_request_id:input.client_request_id,
              env,operations:makeReviewFactoryHandoffOperations(env),
            });
            return respond(request,env,{ok:true,action:"return_to_review",
              result,refresh_required:true});
          }
          return await mutateFactoryDesk(request, env, authorization, ctx);
        }
        throw new HttpError(405, "Method not allowed");
      }

      if (isAdminMediaEligibilityRoute) {
        requirePermission(authorization,"tenant_admin");
        if(request.method==="POST")assertWriteRequest(request,env);
        if(!studioSupabaseConfigured(env)||studioWriteSource(env)!=="supabase"||studioPhase6WriteSource(env)!=="supabase")throw new HttpError(503,"Media eligibility requires canonical Supabase storage");
        const profileId=String(url.searchParams.get("profile_id")||"");
        if(!/^rec[A-Za-z0-9]{14}$/.test(profileId)||!(await reviewAuthorizedProfiles(env,authorization)).some(p=>p.id===profileId))throw new HttpError(403,"Select an authorized Content Profile");
        const overlay=/^\/api\/operations\/media-eligibility\/(rec[A-Za-z0-9]{14})\/overlay$/.exec(url.pathname);
        if(overlay)return reviewOrOverrideExistingIdeaPhoto(request,env,url,authorization,null,overlay[1],profileId);
        return await handleAdminMediaEligibility({request,url,env,authorization,profileId,rest:adminHoldSupabaseRest,reject:adminMediaRejectReason,respond:(data,status)=>respond(request,env,data,status)});
      }

      if (isAdminPublishingHoldsRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method === "POST") assertWriteRequest(request, env);
        return await handleAdminPublishingHolds({
          request,url,env,authorization,
          ops:{
            supabaseRest:adminHoldSupabaseRest,
            authorizedProfiles:reviewAuthorizedProfiles,
            withOutputLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
          },
        });
      }

      if (isOperationsGlobalCreativeRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method === "PATCH") assertWriteRequest(request, env);
        if (!["GET", "PATCH"].includes(request.method)) throw new HttpError(405, "Method not allowed");
        return studioOwnerGlobalGenerationGuidance(request, env, authorization);
      }

      if (isOperationsCreativeRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method === "PATCH") assertWriteRequest(request, env);
        if (!["GET", "PATCH"].includes(request.method)) throw new HttpError(405, "Method not allowed");
        return studioProfileCreativeGuidance(request, env, url, authorization);
      }

      if (isOperationsProfileRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return patchStudioOperationsProfile(request, env, url, authorization);
      }

      if (isOperationsDailyIdeasRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return runStudioDailyIdeas(request, env, authorization, ctx, { force: true });
      }

      if (isOperationsAutonomousRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return runStudioAutonomousProduce(request, env, authorization, ctx, { force: true });
      }

      if (isOperationsOutputScheduleRoute) {
        requirePermission(authorization, "publishing_control");
        assertWriteRequest(request, env);
        return scheduleStudioPublishOutput(request, env, url, authorization, ctx);
      }

      if (isOperationsOutputPublishedRoute) {
        requirePermission(authorization, "publishing_control");
        assertWriteRequest(request, env);
        return markStudioOutputPublished(request, env, url, authorization);
      }

      if (isOperationsOutputPublishKickRoute) {
        requirePermission(authorization, "publishing_control");
        assertWriteRequest(request, env);
        return kickStudioOutputPublish(request, env, url, authorization, ctx);
      }

      if (isOperationsCompressionStatusRoute) {
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure"]);
        return getStudioCompressionStatus(request, env);
      }

      if (isOperationsCompressRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return pulseA1SForDriveFile(request, env, authorization, ctx);
      }

      if (isOpsAzNavyPierKickRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        const phase = String(url.searchParams.get("phase") || "auto").trim().toLowerCase() || "auto";
        const result = await opsForceAzNavyPierTitle(env, { phase });
        return respond(request, env, result);
      }

      if (isOpsMiamiTikTokSecretRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return syncMiamiTikTokPipelineSecret(request, env);
      }

      if (isOperationsResetRenderUrlsRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return pulseM1ResetRenderUrls(request, env, ctx);
      }

      if (isOperationsRetryAssetSelectionRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return pulseR2BRetryAssetSelection(request, env, ctx);
      }

      if (isOperationsMakeAdminBridgeRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return pulseMakeAdminBridgeQueue(request, env, ctx);
      }

      if (isOperationsIntakeRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method === "GET") return getStudioLibraryIntakeStatus(request, env, url);
        assertWriteRequest(request, env);
        return pulseStudioLibraryIntake(request, env, authorization, ctx);
      }

      if (isOperationsAudioLeadingSilenceRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return pulseAudioLeadingSilence(request, env);
      }

      if (isInsightsConnectionsRoute) {
        requireAnyPermission(authorization, ["outputs_review", "publishing_control", "tenant_admin"]);
        return getInsightsConnections(request, env, url, authorization);
      }

      if (isInsightsPostsRoute) {
        requireAnyPermission(authorization, ["outputs_review", "publishing_control", "tenant_admin"]);
        return getInsightsPosts(request, env, url, authorization);
      }

      if (isInsightsChatRoute) {
        requireAnyPermission(authorization, ["outputs_review", "publishing_control", "tenant_admin"]);
        return postInsightsChat(request, env, url, authorization);
      }

      if (isInsightsBestTimesRoute) {
        requireAnyPermission(authorization, ["outputs_review", "publishing_control", "tenant_admin"]);
        return getInsightsBestTimes(request, env, url, authorization);
      }

      if (isInsightsCaptionsRoute) {
        requireAnyPermission(authorization, ["outputs_review", "publishing_control", "tenant_admin"]);
        return getInsightsCaptions(request, env, url, authorization);
      }

      if (isInsightsSimilarTimesRoute) {
        requireAnyPermission(authorization, ["outputs_review", "publishing_control", "tenant_admin"]);
        if (request.method === "GET") return getInsightsSimilarTimes(request, env, url, authorization, ctx);
        assertWriteRequest(request, env);
        requirePermission(authorization, "tenant_admin");
        return postInsightsSimilarTimesSweep(request, env, url, authorization);
      }

      if (isInsightsDiscoverRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return postInsightsDiscover(request, env, url, authorization);
      }

      if (isInsightsWatchlistRoute) {
        requireAnyPermission(authorization, ["publishing_control", "tenant_admin"]);
        if (request.method === "GET") return getInsightsWatchlist(request, env);
        assertWriteRequest(request, env);
        requirePermission(authorization, "tenant_admin");
        return putInsightsWatchlist(request, env);
      }

      if (isEngagementCapabilitiesRoute) {
        requireAnyPermission(authorization, ["outputs_review", "publishing_control", "tenant_admin"]);
        return respond(request, env, capabilityMatrixResponse());
      }

      if (isEngagementSettingsRoute) {
        requireAnyPermission(authorization, ["outputs_review", "publishing_control", "tenant_admin"]);
        if (request.method === "GET") return getEngagementSettings(request, env, url, authorization);
        assertWriteRequest(request, env);
        requirePermission(authorization, "tenant_admin");
        return putEngagementSettings(request, env, url, authorization);
      }

      if (isEngagementDiscoverRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return postEngagementDiscover(request, env, url, authorization);
      }

      if (isEngagementRecommendationsRoute || isEngagementHistoryRoute) {
        requireAnyPermission(authorization, ["outputs_review", "publishing_control", "tenant_admin"]);
        return getEngagementRecommendations(request, env, url, authorization);
      }

      if (isEngagementActionsRoute) {
        requireAnyPermission(authorization, ["publishing_control", "tenant_admin"]);
        assertWriteRequest(request, env);
        return postEngagementAction(request, env, url, authorization);
      }

      if (isEngagementInsightsRoute) {
        requireAnyPermission(authorization, ["outputs_review", "publishing_control", "tenant_admin"]);
        return getEngagementInsights(request, env, url, authorization);
      }

      if (isPlaceReviewsDiscoverRoute) {
        requirePermission(authorization, "tenant_admin");
        assertWriteRequest(request, env);
        return postPlaceReviewsDiscover(request, env, url, authorization);
      }

      if (isPlaceReviewsRoute) {
        requireAnyPermission(authorization, ["outputs_review", "publishing_control", "tenant_admin"]);
        return getPlaceReviews(request, env, url, authorization);
      }

      if (isPlaceReviewsActionsRoute) {
        requireAnyPermission(authorization, ["publishing_control", "tenant_admin"]);
        assertWriteRequest(request, env);
        return postPlaceReviewAction(request, env, url, authorization);
      }

      if (isVoicePreviewRoute) {
        return phase6VoicePreview(request, env, url);
      }

      if (isVoiceCatalogRoute) {
        return listPhase6Voices(request, env, authorization);
      }

      if (url.pathname === "/api/branding/logo") {
        return brandLogo(request, env, authorization);
      }

      if (isProfileSetupRoute) {
        requirePermission(authorization, "tenant_admin");
        const onboarding = studioProfileOnboardingHandlers();
        if (request.method === "GET") return onboarding.getSetup(request, env, url, authorization);
        if (request.method === "PATCH") {
          assertWriteRequest(request, env);
          return onboarding.patchSetup(request, env, url, authorization);
        }
        throw new HttpError(405, "Method not allowed");
      }

      if (isProfileSetupCollectionRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method === "GET") return listStudioProfileSetups(request, env, authorization);
        if (request.method === "POST") {
          assertWriteRequest(request, env);
          return createStudioProfileSetup(request, env, authorization);
        }
        throw new HttpError(405, "Method not allowed");
      }

      if (isProfilePlatformValidateRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        return studioProfileOnboardingHandlers().validatePlatform(request, env, url, authorization);
      }

      if (isProfileSetupPlatformRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        return updateStudioProfileSetupPlatform(request, env, url, authorization);
      }

      if (isProfileSetupActivateRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        return activateStudioProfileSetup(request, env, url, authorization);
      }

      if (isProfileSetupRecordRoute) {
        requirePermission(authorization, "tenant_admin");
        if (request.method === "GET") return getStudioProfileSetup(request, env, url, authorization);
        if (request.method === "PATCH") {
          assertWriteRequest(request, env);
          return patchStudioProfileSetup(request, env, url, authorization);
        }
        throw new HttpError(405, "Method not allowed");
      }

      if (url.pathname === "/api/profiles") {
        if (request.method === "POST") {
          requirePermission(authorization, "tenant_admin");
          assertWriteRequest(request, env);
          return studioProfileOnboardingHandlers().createProfile(request, env, authorization);
        }
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        return listStudioContentProfiles(request, env, authorization);
      }

      if (isProfilesOverviewRefreshRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure", "outputs_review"]);
        if (url.searchParams.get("audit_observation")==="1") requirePermission(authorization,"tenant_admin");
        return startProfilesOverviewForceRefresh(request, env, authorization, ctx);
      }

      if (isProfilesOverviewRefreshStatusRoute) {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure", "outputs_review"]);
        return getProfilesOverviewRefreshStatus(request, env);
      }

      if (url.pathname === "/api/profiles/overview/summary") {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure", "outputs_review"]);
        const summary = await readStudioProfileSummary(env);
        return respond(request, env, summary);
      }

      if (url.pathname === "/api/profiles/overview/summary/reconcile") {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "tenant_admin");
        if (!env.STUDIO_PROFILE_SUMMARIES?.get) throw new HttpError(503, "Profile summary namespace not configured");
        try {
          const result = await reconcileStudioProfileSummary(env);
          return respond(request, env, {
            ok: true,
            started: false,
            completed: true,
            read_cutover_enabled: env.STUDIO_HOME_PROFILE_SUMMARY_READS === "true",
            generation: result.generation,
            version: result.version,
            count: result.count,
          });
        } catch (error) {
          return respond(request, env, {
            ok: false,
            started: false,
            completed: false,
            read_cutover_enabled: env.STUDIO_HOME_PROFILE_SUMMARY_READS === "true",
            error: String(error?.message || error).slice(0, 300),
          }, 503);
        }
      }

      if (url.pathname === "/api/profiles/overview/summary/runner-egress") {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        requireAnyPermission(authorization, ["tenant_admin", "production_configure"]);
        const runnerUrl = String(env.PIPELINE_RUNNER_URL || "").trim().replace(/\/+$/, "");
        const sharedSecret = String(env.PIPELINE_RUNNER_SHARED_SECRET || "");
        if (!runnerUrl || !sharedSecret) {
          return respond(request, env, { ok: false, reason: "runner_metrics_backend_unconfigured" }, 503);
        }
        try {
          const upstream = await fetch(runnerUrl + "/admin/airtable-egress?hours=48", {
            headers: { "X-Pipeline-Secret": sharedSecret, "Accept": "application/json" },
          });
          const report = await upstream.json();
          if (!upstream.ok || report?.ok !== true || !Array.isArray(report.hourly)
              || !Array.isArray(report.collector_coverage)
              || typeof report?.collector_heartbeat?.observed_at !== "string") {
            // The old runner payload lacks positive liveness evidence.
            // Fail closed; an empty request list must never imply six quiet hours.
            return respond(request, env, { ok: false, reason: "runner_metrics_coverage_unavailable" }, 503);
          }
          return respond(request, env, {
            ok: true, source: "pipeline_runner_sqlite", hourly: report.hourly,
            collector_coverage: report.collector_coverage,
            collector_heartbeat: report.collector_heartbeat,
            activity: report.activity || null,
          });
        } catch (error) {
          return respond(request, env, { ok: false, reason: "runner_metrics_unreachable" }, 503);
        }
      }

      if (url.pathname === "/api/profiles/overview/summary/airtable-egress") {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        requireAnyPermission(authorization, ["tenant_admin", "production_configure"]);
        return respond(request, env, await studioAirtableEgressWindow(env, Number(url.searchParams.get("hours") || 48)));
      }

      if (url.pathname === "/api/profiles/overview/summary/status") {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure", "outputs_review"]);
        return respond(request, env, await studioProfileSummaryStatus(env));
      }

      if (url.pathname === "/api/profiles/overview/v2" || url.pathname === "/api/profiles/overview/v2/records" || url.pathname === "/api/profiles/overview/v2/capacity") {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure", "outputs_review"]);
        // Protected Home source proof never enters the broad profile settings
        // path, or admits a refresh. Ordinary v2 requests remain unchanged.
        if(url.searchParams.has("proof_only")){
          if(url.pathname!=="/api/profiles/overview/v2"||url.searchParams.get("proof_only")!=="1"||[...url.searchParams.keys()].length!==1)
            throw new HttpError(400,"Invalid Home proof-only request");
          requirePermission(authorization,"tenant_admin");
          if(!studioSupabaseConfigured(env)||studioWriteSource(env)!=="supabase")throw new HttpError(503,"Canonical Home proof unavailable");
          const profiles=await resolveProtectedHomeProofProfiles(env,authorization,membershipAllowsBrand,mapDashboardProfile);
          if(!profiles?.length)throw new HttpError(503,"Home proof scope unavailable");
          const result=await dashboardV2Request(env,url,profiles,{});
          return respond(request,env,result.body,result.status);
        }
        const scoped = await resolveFactoryReviewResolveAuthorization(env, authorization);
        const profiles = (await reviewAuthorizedProfiles(env, scoped))
          .filter(p => scoped.authorized_profile_ids.includes(p.id))
          .map(p => {const mapped=mapDashboardProfile(p);return {id:mapped.id,name:mapped.city_label||mapped.name,theme:mapped.theme,timezone:mapped.timezone};});
        const result = await dashboardV2Request(env, url, profiles, {ctx});
        return respond(request, env, result.body, result.status);
      }

      if (url.pathname === "/api/profiles/overview") {
        if (request.method !== "GET") throw new HttpError(405, "Method not allowed");
        const section=url.searchParams.get("section");
        let sectionProfileIds=null;
        if(url.searchParams.has("section")){
          if(!["scheduled","issues","pipeline"].includes(section)||[...url.searchParams.keys()].length!==1)
            throw new HttpError(400,"Invalid Home section");
          const scoped=await resolveFactoryReviewResolveAuthorization(env,authorization);
          sectionProfileIds=scoped.authorized_profile_ids;
        }
        const response=await profilesOverview(request, env, authorization, ctx, sectionProfileIds);
        if(!response.ok||section&&section!=="issues")return response;
        try{
          const body=await response.clone().json();
          const ids=(body.records||[]).map(row=>row.id);
          const health=await readPublicationHealth(env.STUDIO_MEDIA,ids);
          // #4874: the saved overview can be an hour old. Carry the newer five-minute
          // Issues count in this same answer; one private R2 read, no scan.
          const issue=section?null:await currentHomeIssueRows(env.STUDIO_MEDIA,body);
          return health||issue?respond(request,env,{...body,...(issue||{}),...(health?{publication_health:health}:{})},response.status):response;
        }catch{return response;}
      }

      if (url.pathname === "/api/dashboard") {
        return dashboard(request, env, url, authorization);
      }

      if (isIdeaGenerateRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_create");
        return await startStudioIdeaGeneration(request, env, authorization, ctx);
      }

      if (isScriptedShortProposeRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_create");
        return await proposeScriptedShortRoute(request, env, authorization, url);
      }

      if (isScriptedShortReviseRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_create");
        return await reviseScriptedShortRoute(request, env, authorization, url);
      }

      if (isScriptedShortAcceptRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_create");
        requirePermission(authorization, "production_configure");
        return await acceptScriptedShortRoute(request, env, authorization, ctx, url);
      }

      if (isIdeaGenerateStatusRoute) {
        return await studioIdeaGenerationStatus(request, env, url, authorization);
      }

      if (url.pathname === "/api/ideas") {
        if (request.method === "POST") {
          assertWriteRequest(request, env);
          requirePermission(authorization, "ideas_create");
          return await createIdea(request, env, authorization, ctx);
        }
        return listIdeas(request, env, url, authorization, ctx);
      }

      // Idea-owned curation is not access to the ordinary Production editor.
      // Both GET and POST are re-authorized against the exact held owner,
      // hold generation and idle, unmaterialized Draft by the shared handler.
      if (heldIdeaDraftMatch) {
        if (!["GET","POST"].includes(request.method)) throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"ideas_edit");
        requirePermission(authorization,"production_configure");
        if (request.method === "POST") assertWriteRequest(request,env);
        return await attachItem4LibraryAssets(request,env,url,authorization,{
          ideaId:heldIdeaDraftMatch[1],requestId:heldIdeaDraftMatch[2],
        });
      }

      if (isIdeaHoldRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_edit");
        return holdIdea(request, env, url, authorization);
      }

      if (isIdeaRestoreRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_edit");
        return await restoreIdea(request, env, url, authorization);
      }

      if (isIdeaPhotoListeningSessionRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_edit");
        requirePermission(authorization, "production_configure");
        return ideaPhotoListeningSessionRoute(request, env, url, authorization);
      }

      if (isIdeaWebPhotosRoute) {
        if (request.method === "GET") return await searchIdeaWebPhotos(request, env, url, authorization);
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_edit");
        requirePermission(authorization, "production_configure");
        return await saveIdeaWebPhoto(request, env, url, authorization, ctx);
      }

      if (isIdeaUploadedAssetsRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization,"ideas_edit");
        requirePermission(authorization,"production_configure");
        return await linkIdeaUploadedAssets(request,env,url,authorization);
      }

      if (isIdeaWatchPhotosRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_promote");
        requirePermission(authorization, "production_configure");
        return watchIdeaPhotosRoute(request, env, url, authorization);
      }

      if (isIdeaMatchPhotosRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        // Await the async handler inside this fetch try/catch. Returning its
        // promise directly lets rejections escape as Cloudflare 1101 HTML,
        // hiding the matcher exception from Find Images Now.
        return await matchIdeaPhotosRoute(request, env, url, authorization);
      }

      if (isIdeaTimedScriptRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        // Explicit automatic acceptance additionally requires the existing Idea promotion authority.
        const selectedVoBody = await request.clone().json().catch(() => null);
        if (selectedVoBody?.automatic_selected_media === true) requirePermission(authorization, "ideas_promote");
        // Keep async rejections inside this fetch handler's JSON error boundary.
        // Returning the promise directly turns a recoverable HttpError into a
        // generic Cloudflare 500 after authoritative Airtable work may persist.
        return await createIdeaTimedScriptRoute(request, env, url, authorization, ctx);
      }

      if (isVibeCutPlanRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        return planVibeCutRoute(request, env, authorization);
      }

      if (isVibeCutAnotherRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        return anotherVibeCutRoute(request, env, authorization);
      }

      if (ideaLibraryOverrideMatch) {
        requirePermission(authorization,"production_configure");
        if(request.method==="POST")assertWriteRequest(request,env);
        return await reviewOrOverrideExistingIdeaPhoto(request,env,url,authorization,ideaLibraryOverrideMatch[1],ideaLibraryOverrideMatch[2]);
      }

      if (isIdeaLibrarySuggestionsRoute) {
        requirePermission(authorization, "production_configure");
        return await getIdeaLibrarySuggestions(request, env, url, authorization);
      }

      if (storyboardHandoffMatch) {
        if(request.method!=="POST"&&request.method!=="GET")throw new HttpError(405,"Method not allowed");
        requirePermission(authorization,"ideas_promote");
        requirePermission(authorization,"production_configure");
        if(request.method==="GET")return await approveStoryFirstAutomaticHandoff(request,env,url,authorization);
        assertWriteRequest(request,env);
        return await withOutputApprovalLock(env.STUDIO_MEDIA,storyboardHandoffMatch[1],
          ()=>approveStoryFirstAutomaticHandoff(request,env,url,authorization));
      }

      if (isIdeaProductionRequestRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        return await getOrCreateProductionRequestForIdea(request, env, url, authorization, ctx);
      }

      if (isProductionRequestCollectionRoute) {
        if (request.method === "POST") {
          assertWriteRequest(request, env);
          requirePermission(authorization, "production_configure");
          if (dedicatedRoute?.kind==="finished_create") {
            const input = await request.clone().json();
            if (input.finished_publish_mode === "mae") {
              requirePermission(authorization, "outputs_review");
              requireAnyPermission(authorization, ["publishing_control", "tenant_admin"]);
              if (input.finished_publish_confirmed !== true) throw new HttpError(400, "Explicit MAE scheduling confirmation required");
              if (!env.STUDIO_MEDIA) throw new HttpError(503, "Finished Video intake lock unavailable");
              return withOutputApprovalLock(env.STUDIO_MEDIA, input.idea_record_id,
                ()=>createProductionRequestFromBody(request,env,authorization,url,ctx,{dedicatedFinishedMae:true}));
            }
          }
          if (dedicatedRoute?.kind==="vibe_create") {
            if (!env.STUDIO_MEDIA)throw new HttpError(503,"Dedicated Vibe Cut intake lock unavailable");
            const ideaId=(await request.clone().json()).idea_record_id;
            return withOutputApprovalLock(env.STUDIO_MEDIA,ideaId,
              ()=>createProductionRequestFromBody(request,env,authorization,url,ctx,{dedicatedVibe:true}));
          }
          if (dedicatedRoute?.kind==="automatic_ez_create") {
            if (!env.STUDIO_MEDIA) throw new HttpError(503,"Automatic EZ intake lock unavailable");
            const ideaId=(await request.clone().json()).idea_record_id;
            return withOutputApprovalLock(env.STUDIO_MEDIA,ideaId,
              ()=>createProductionRequestFromBody(request,env,authorization,url,ctx,{automaticEzIntake:true}));
          }
          return await createProductionRequestFromBody(request, env, authorization, url, ctx);
        }
        // Item 4 opens by loading the Production Request collection before a
        // specific request/status route is necessarily selected. Trigger the Make
        // safety hardening here as well so a simple /item4 page open is sufficient.
        // Never block the list UI if Make is temporarily unavailable.
        deferItem4MakeHardening(ctx, env);
        return listProductionRequests(request, env, url, authorization);
      }

      if (isProductionRequestAiMastersRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        if(dedicatedRoute?.kind==="automatic_ez_request") {
          if(!env.STUDIO_MEDIA)throw new HttpError(503,"Automatic EZ media lock unavailable");
          return withOutputApprovalLock(env.STUDIO_MEDIA,dedicatedRoute.id,()=>
            generateItem4PreProductionAiMaster(request,env,url,authorization,ctx,{automaticEzIntake:true}));
        }
        return generateItem4PreProductionAiMaster(request, env, url, authorization, ctx);
      }

      if (isItem4LibraryAssetsRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        return await attachItem4LibraryAssets(request, env, url, authorization);
      }

      if (isItem4AssetsReorderRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        return reorderItem4MasterAssets(request, env, url, authorization);
      }

      if (isItem4UploadSessionRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        if(dedicatedRoute?.kind==="vibe_request") {
          if(!env.STUDIO_MEDIA)throw new HttpError(503,"Dedicated Vibe Cut upload lock unavailable");
          return withOutputApprovalLock(env.STUDIO_MEDIA,dedicatedRoute.id,()=>createItem4LargeVideoUploadSession(request,env,url,authorization,{dedicatedVibe:true}));
        }
        return createItem4LargeVideoUploadSession(request, env, url, authorization);
      }

      if (isItem4UploadSessionPartRoute) {
        if (request.method !== "PUT") throw new HttpError(405, "Method not allowed");
        assertOriginWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        return uploadItem4LargeVideoPart(request, env, url, authorization);
      }

      if (isItem4UploadSessionCompleteRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        if(dedicatedRoute?.kind==="vibe_request") {
          if(!env.STUDIO_MEDIA)throw new HttpError(503,"Dedicated Vibe Cut upload lock unavailable");
          return withOutputApprovalLock(env.STUDIO_MEDIA,dedicatedRoute.id,()=>completeItem4LargeVideoUploadSession(request,env,url,authorization,ctx,{dedicatedVibe:true}));
        }
        return completeItem4LargeVideoUploadSession(request, env, url, authorization, ctx);
      }

      if (isItem4UploadSessionAbortRoute) {
        if (request.method !== "DELETE") throw new HttpError(405, "Method not allowed");
        assertOriginWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        return abortItem4LargeVideoUploadSession(request, env, url, authorization);
      }

      if (isItem4AssetsRoute) {
        requirePermission(authorization, "production_configure");
        if (request.method === "POST") {
          assertUploadWriteRequest(request, env);
          if(dedicatedRoute?.kind==="automatic_ez_request") {
            if(!env.STUDIO_MEDIA)throw new HttpError(503,"Automatic EZ media lock unavailable");
            return withOutputApprovalLock(env.STUDIO_MEDIA,dedicatedRoute.id,()=>
              uploadItem4MasterAssets(request,env,url,authorization,ctx,{automaticEzIntake:true}));
          }
          return uploadItem4MasterAssets(request, env, url, authorization, ctx);
        }
        return getItem4MasterAssets(request, env, url, authorization);
      }

      if (isItem4AssetPosterRoute) {
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        assertUploadWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        return uploadItem4ClipPoster(request, env, url, authorization);
      }

      if (isItem4AssetRecordRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        return deleteItem4MasterAsset(request, env, url, authorization);
      }

      if (isItem4PlanRoute) {
        requirePermission(authorization, "production_configure");
        if (request.method === "POST") {
          assertWriteRequest(request, env);
          return buildItem4OutputPlan(request, env, url, authorization);
        }
        return getItem4OutputPlan(request, env, url, authorization);
      }

      if (isItem4VariantsRoute) {
        requirePermission(authorization, "production_configure");
        if (request.method === "POST") {
          assertWriteRequest(request, env);
          return prepareItem4Variants(request, env, url, authorization, ctx);
        }
        return getItem4Variants(request, env, url, authorization, ctx);
      }

      if (isItem4StatusRoute) {
        return getItem4WorkspaceStatus(request, env, url, authorization, ctx);
      }

      if (isProductionRequestOutputsRoute) {
        if (request.method === "PUT") {
          assertWriteRequest(request, env);
          requirePermission(authorization, "production_configure");
          return await syncProductionRequestOutputs(request, env, url, authorization);
        }
        return listProductionRequestOutputs(request, env, url, authorization, ctx);
      }

      if (isProductionRequestOutputRecordRoute) {
        if (request.method === "PATCH") {
          assertWriteRequest(request, env);
          requirePermission(authorization, "production_configure");
          return updateProductionRequestOutput(request, env, url, authorization);
        }
        return getProductionRequestOutput(request, env, url, authorization);
      }

      if (isProductionRequestSyncDirectivesRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        return await syncProductionRequestDirectivesRoute(request, env, url, authorization);
      }

      if (isProductionRequestTimedScriptRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "production_configure");
        if (request.method !== "POST") throw new HttpError(405, "Method not allowed");
        return await applyPromotedTimedScriptRoute(request, env, url, authorization);
      }

      if (isProductionRequestBridgePreflightRoute) {
        requirePermission(authorization, "production_configure");
        return productionRequestBridgePreflightRoute(request, env, url, authorization);
      }

      if (isVibeCutToReviewRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_promote");
        requirePermission(authorization, "production_configure");
        return advanceVibeCutToReview(request, env, url, authorization, ctx);
      }

      if (isProductionRequestPromoteRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_promote");
        requirePermission(authorization, "production_configure");
        const requestId = productionRequestPromotionRecordIdFromPath(url);
        const approvalStartedAt = Date.now();
        let response;
        try {
          response = await promoteProductionRequestViaI3I4(request, env, url, authorization, ctx);
          console.info("studio_production_promotion_http", {
            request_id: requestId,
            status: response.status,
            elapsed_ms: Date.now() - approvalStartedAt,
          });
        } catch (error) {
          console.error("studio_production_promotion_http_error", {
            request_id: requestId,
            status: Number(error?.status) || 500,
            error_name: error?.name || "Error",
            elapsed_ms: Date.now() - approvalStartedAt,
          });
          throw error;
        }
        try {
          continueParkedProductionAfterPromote(ctx, env, requestId);
        } catch (error) {
          // The authoritative promotion has already completed. This is
          // best-effort queue continuation, not a reason to return HTTP 500.
          console.warn("Studio production continuation registration failed after promotion", requestId, error);
        }
        return response;
      }

      if (isProducerConversationRoute) {
        requirePermission(authorization, "production_configure");
        if (!["GET", "POST"].includes(request.method)) throw new HttpError(405, "Method not allowed");
        if (request.method === "POST") assertWriteRequest(request, env);
        const requestId = url.pathname.match(/\/rec[A-Za-z0-9]+\//)?.[0].slice(1, -1);
        if (!requestId) throw new HttpError(400, "Invalid Production Request");
        const view = async () => {
          const record = await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId);
          const notes = String(record?.fields?.Production_Notes || "");
          let thread;
          try { thread = readProducerThread(notes); }
          catch { throw new HttpError(409, "Producer conversation needs repair before new messages can be saved"); }
          return {record, notes, thread, producer_plan: scriptedShortProducerPlanFromNotes(notes)};
        };
        if (request.method === "GET") {
          const data = await view();
          return respond(request, env, {ok: true, production_request_id: requestId,
            thread: producerConversationHistory(data.notes), producer_plan: data.producer_plan,
            original_creative_brief_location: "linked_idea.Idea_Summary"});
        }
        let payload;
        try { payload = await request.json(); }
        catch { throw new HttpError(400, "Request body must be JSON"); }
        return withOutputApprovalLock(env.STUDIO_MEDIA, requestId, async () => {
          const current = await view();
          let updated;
          try {
            updated = appendProducerThreadMessage(current.notes, payload, {
              producer_plan: current.producer_plan,
            });
          } catch (error) {
            const message = String(error?.message || "Invalid Producer message");
            const status = /changed|limit|conversation record/i.test(message) ? 409 : 400;
            throw new HttpError(status, message);
          }
          if (!updated.replay) {
            await airtableFetch(env, PRODUCTION_REQUEST_TABLE, requestId, {
              method: "PATCH",
              body: JSON.stringify({fields: {Production_Notes: updated.notes}}),
            });
            const verified = await view();
            if (verified.thread.revision !== updated.thread.revision ||
                verified.thread.messages.at(-1)?.id !== String(payload?.message_id || "").trim()) {
              throw new HttpError(409, "Producer message save could not be verified; refresh before retrying");
            }
          }
          return respond(request, env, {
            ok: true, production_request_id: requestId,
            thread: producerConversationHistory(updated.notes), replay: updated.replay,
            message: updated.replay ? "Message already recorded." :
              "Creative feedback saved. Scene changes are proposed, not executed or approved.",
          }, updated.replay ? 200 : 201);
        });
      }

      if (isProductionRequestRecordRoute) {
        if (request.method === "PATCH") {
          assertWriteRequest(request, env);
          requirePermission(authorization, "production_configure");
          const requestId = url.pathname.match(/^\/api\/production-requests\/(rec[A-Za-z0-9]+)$/)?.[1];
          if (!requestId) throw new HttpError(400, "Invalid Production Request");
          return withOutputApprovalLock(env.STUDIO_MEDIA, requestId, () =>
            updateProductionRequest(request, env, url, authorization)
          );
        }
        const response = await getProductionRequest(request, env, url, authorization, ctx);
        cadenceScheduleSync(ctx, env);
        return response;
      }

      if (isIdeaPromoteRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_promote");
        const response = await promoteIdeaViaI3I4(request, env, url, authorization);
        let requestId = null;
        try {
          const payload = await response.clone().json();
          requestId = payload?.production_request?.id || payload?.production_request_record_id || null;
        } catch {}
        continueParkedProductionAfterPromote(ctx, env, requestId);
        return response;
      }

      if (isIdeaPrepareToReviewRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "ideas_promote");
        return prepareIdeaToReview(request, env, url, authorization, ctx);
      }

      if (isIdeaRecordRoute) {
        if (request.method === "PATCH") {
          assertWriteRequest(request, env);
          requirePermission(authorization, "ideas_edit");
          return await updateIdea(request, env, url, authorization);
        }
        if (request.method === "DELETE") {
          assertWriteRequest(request, env);
          requirePermission(authorization, "ideas_delete");
          return deleteIdea(request, env, url, authorization);
        }
        return getAuthorizedIdeaRoute(request, env, url, authorization);
      }

      if (url.pathname === "/api/content") {
        const response = await listContent(request, env, url, authorization);
        cadenceScheduleSync(ctx, env);
        return response;
      }

      if (url.pathname.startsWith("/api/content/")) {
        return getRecordRoute(request, env, url, env.AIRTABLE_CONTENT_TABLE_ID, "content");
      }

      if (url.pathname === "/api/outputs") {
        const response = await listOutputs(request, env, url, authorization, ctx);
        cadenceScheduleSync(ctx, env);
        return response;
      }

      if (isOutputScheduleGridRoute) {
        return listOutputScheduleGrid(request, env, url, authorization);
      }

      if (isFactoryGallerySlidesRoute) {
        if (request.method !== "GET") throw new HttpError(405, "Factory slide inventory is read-only");
        requirePermission(authorization, "outputs_review");
        const outputId = url.pathname.split("/")[4];
        if(url.searchParams.get("resolve")==="receipt") {
          try {
            const scopedAuthorization = await resolveFactoryReviewResolveAuthorization(env, authorization);
            return respond(request,env,{ok:true,...await readFactoryReviewResolveReceipt(env,outputId,scopedAuthorization,url.searchParams.get("package_sha256"))});
          } catch(error){throw new HttpError(error?.status||409,String(error?.message||error));}
        }
        if(url.searchParams.get("resolve")==="1") {
          try {
            const scopedAuthorization = await resolveFactoryReviewResolveAuthorization(env, authorization);
            return respond(request,env,{ok:true,...await readFactoryReviewResolve(env,outputId,scopedAuthorization)});
          }
          catch(error){throw new HttpError(error?.status||409,String(error?.message||error));}
        }
        const inventory = await readSupabaseFactoryGallerySlides(env, outputId);
        if (!inventory) throw new HttpError(404, "Native gallery output not found");
        return respond(request, env, { ok: true, ...inventory });
      }

      if (isFactoryOutputPreviewRoute) {
        const outputId=url.pathname.split("/")[4];
        // Corrected #2618 files are canonical in Supabase, but their old
        // Studio R5 preview keys were intentionally removed. An unverified
        // Drive redirect cannot be treated as browser-playable video.
        // This exact-output, SHA-checked private cache never publishes or
        // approves; it supports Safari byte-range requests.
        if(issue2618PreviewSpec(outputId)){
          requirePermission(authorization,"outputs_review");
          return await serveIssue2618ReviewPreview({
            request,env,outputId,
            readRows:id=>adminHoldSupabaseRest(env,
              "platform_outputs?airtable_record_id=eq."+encodeURIComponent(id)+
              "&select=airtable_record_id,output_status,review_status,publish_status,"+
              "do_not_publish,auto_publish_enabled,scheduled_post_date,"+
              "studio_scheduled_at,youtube_scheduled_publish_at,published_at,"+
              "platform_post_url,platform_publish_response,final_file_url,publish_hold_reason,render_total_frames,studio_preview_url,error_messages&limit=2"),
            fetchVideo:fileId=>fetchIssue2618RunnerVideo({env,outputId,fileId}),
          });
        }
        // Only saved exact-output sessions activate protected revision preview.
        const o=makeReviewFactoryHandoffOperations(env);
        const sourceSession=await o.readSession(outputId);
        if(sourceSession){
          requirePermission(authorization,"outputs_review");
          if(outputId===MICHIGAN_V2.source_output_id){
            const raw=await o.readRawOutput(outputId);
            const profile=(await o.readNormalizedOutput(outputId)).profile_id;
            const selected=factorySelectedReviewAttempt({
              session:sourceSession,row:raw,profile,outputId,
            });
            if(selected?.id===MICHIGAN_V2.attempt_id&&
               selected.artifact_id===MICHIGAN_V2.file_id){
              // One verified private preview cache for all compatible outputs.
              // Neither this copy nor serving it changes Airtable or publishes.
              await ensureMichiganV2CachedPreview({
                env,sourceOutputId:outputId,attemptId:selected.id,
                fetchVerifiedVideo:(id,attemptId,probe)=>fetchTrustedRunnerReviewMedia({
                  env,outputId:id,attemptId,request:probe,
                }),
              });
            }
          }
          return serveFactorySelectedReviewVideo({
            request,env,outputId,authorization,
            readSession:o.readSession,
            readRow:o.readRawOutput,
            readProfile:async id=>(await o.readNormalizedOutput(id)).profile_id,
            readVideo:(id,attemptId,probe)=>fetchTrustedRunnerReviewMedia({
              env,outputId:id,attemptId,request:probe,
            }),
            copyHeaders:copyDriveVideoHeaders,
          });
        }
        const original=new URL("/api/outputs/"+outputId+"/preview",url);
        return outputPreview(request,env,original,authorization);
      }

      if (isOutputPreviewRoute) {
        return outputPreview(request, env, url, authorization);
      }

      if (isOutputCreativeHandoffStatusRoute) {
        return await getOutputCreativeHandoffStatus(request, env, url, authorization);
      }

      if (isOutputCreativeContinueRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "outputs_review");
        return continueOutputCreativeHandoff(request, env, url, authorization);
      }

      if (isOutputApproveAllRoute) {
        requirePermission(authorization, "outputs_review");
        if (request.method === "GET") {
          return getApproveAllJobStatus(request, env, authorization);
        }
        assertWriteRequest(request, env);
        return approveAllOutputsForPublishing(request, env, authorization, ctx);
      }

      if (isScheduleRegenRoute) {
        requirePermission(authorization, "outputs_review");
        if (request.method === "GET") {
          return getScheduleRegenJobStatus(request, env, authorization, ctx);
        }
        assertWriteRequest(request, env);
        return startScheduleRegenJob(request, env, authorization, ctx);
      }

      if (isScheduleSettingsRoute) {
        requireAnyPermission(authorization, ["tenant_admin", "publishing_control", "production_configure"]);
        if (request.method === "GET") {
          return getStudioScheduleSettings(request, env, authorization);
        }
        assertWriteRequest(request, env);
        requirePermission(authorization, "tenant_admin");
        return putStudioScheduleSettings(request, env, authorization);
      }

      if (isOutputTiktokCompleteWrite) {
        assertWriteRequest(request, env);
        requireAnyPermission(authorization, ["outputs_review", "publishing_control"]);
        return markStudioTiktokComplete(request, env, url);
      }

      if (isOutputTiktokResendWrite) {
        assertWriteRequest(request, env);
        requireAnyPermission(authorization, ["outputs_review", "publishing_control"]);
        return resendStudioTiktokDraft(request, env, url, authorization, ctx);
      }

      if (isOutputYoutubeCompleteWrite) {
        assertWriteRequest(request, env);
        requireAnyPermission(authorization, ["outputs_review", "publishing_control"]);
        return markStudioYoutubeComplete(request, env, url);
      }

      if (isOutputMetaCompleteWrite) {
        assertWriteRequest(request, env);
        requireAnyPermission(authorization, ["outputs_review", "publishing_control"]);
        return markStudioMetaComplete(request, env, url);
      }

      if (isOutputMetaRepublishWrite) {
        assertWriteRequest(request, env);
        requireAnyPermission(authorization, ["outputs_review", "publishing_control"]);
        return republishStudioMeta(request, env, url, authorization, ctx);
      }

      if (isOutputCreativeReviewRoute) {
        assertWriteRequest(request, env);
        requirePermission(authorization, "outputs_review");
        const input=await request.clone().json().catch(()=>null);
        if(input?.action==="corrective_remix_options"||input?.action==="plan_corrective_remix_single"||input?.action==="apply_corrective_remix_single"){
          try {
            const id=url.pathname.split("/")[3], actor=authorization?.user?.email||authorization?.email;
            let profile;
            const authorize=async p=>{await scopedAuthorizeProfile(env,authorization,p);profile=p;};
            const row=await loadScopedMixOutput(env,id,authorize);
            if(input.action==="corrective_remix_options")return respond(request,env,{ok:true,...await correctiveRemixOptions(env,{row,profile})});
            const plan=await prepareCorrectiveRemix(env,{row,profile,revisionId:input.revision_id,actor,input});
            if(input.action==="plan_corrective_remix_single"){
              // Preview only; never return private source URLs or a reusable write payload.
              return respond(request,env,{ok:true,revision_id:plan.revision_id,output_record_id:id,expected_job_id:plan.expected_job_id,
                required_audio:plan.required_audio,source_corrections:plan.evidence.sources.map(s=>s.clip_id),
                fresh_human_review_required:true,publication_authorized:false,release_enabled:correctiveRemixReleaseEnabled(row)});
            }
            const result=await acceptCorrectiveRemix(env,{row,plan});
            return respond(request,env,{ok:true,...result,message:"Corrective revision accepted; only this output will render, and publication remains held."});
          }catch(error){throw new HttpError(error?.status||503,String(error?.message||error));}
        }
        if(input?.action==="apply_audio_mix_single"||input?.action==="check_audio_mix_single"){
          try {
            const id=url.pathname.split("/")[3], actor=authorization?.user?.email||authorization?.email;
            const authorize=profile=>scopedAuthorizeProfile(env,authorization,profile);
            if(input.action==="check_audio_mix_single")return respond(request,env,{ok:true,receipt:await scopedMixReceipt(env,id,input.revision_id,actor,authorize)});
            if(!scopedMixEnabled(env))throw new HttpError(503,"Selected-output rerender awaits verified Runner and Supabase release.");
            const row=await loadScopedMixOutput(env,id,authorize);
            const result=await acceptScopedMix(env,{row,revisionId:input.revision_id,actor,mix:scopedMixInput(scopedAudioFields(input,scopedMapOutput(scopedShape(row))))});
            return respond(request,env,{ok:true,...result,message:"Selected output revision accepted; render and independent QA continue automatically."});
          }catch(error){throw new HttpError(error?.status||503,String(error?.message||error));}
        }
        return await reviewOutputCreative(request, env, url, authorization, ctx);
      }

      if (isOutputCreativeRoute) {
        if (request.method === "PATCH") {
          assertWriteRequest(request, env);
          requirePermission(authorization, "outputs_review");
          return await updateOutputCreative(request, env, url, authorization);
        }
        return await getOutputCreative(request, env, url, authorization);
      }

      if (url.pathname.startsWith("/api/outputs/")) {
        return getOutputRoute(request, env, url);
      }

      if (isMusicFavoriteRoute) {
        assertWriteRequest(request, env);
        return toggleMusicFavorite(request, env, url);
      }

      if (isMusicDeleteWrite) {
        assertWriteRequest(request, env);
        return deleteMusicLibraryTrack(request, env, url);
      }

      if (isMusicPreviewRoute) {
        return musicPreview(request, env, url);
      }

      if (url.pathname === "/api/music") {
        if (request.method === "POST") {
          assertUploadWriteRequest(request, env);
          return uploadMusicLibraryTracks(request, env, authorization);
        }
        return listMusic(request, env, url);
      }

      if (isAssetLibraryDurationWrite) {
        assertWriteRequest(request, env);
        return patchAssetLibraryDuration(request, env, url);
      }

      if (isAssetLibraryProfileWrite) {
        assertWriteRequest(request, env);
        return assignLibraryAssetProfile(request, env, url, authorization, ctx);
      }

      if (isAssetLibraryClassifyAllWrite) {
        assertWriteRequest(request, env);
        return classifyAllLibraryAssets(request, env, url, authorization, ctx);
      }

      if (isPublishedLibraryReleaseWrite) {
        assertWriteRequest(request, env);
        return releasePublishedLibraryFile(request, env, url);
      }

      if (isAssetLibraryManualClassificationRoute) {
        if (isAssetLibraryManualClassificationWrite) assertWriteRequest(request, env);
        return await manualLibraryClassificationRoute(request, env, url, authorization);
      }

      if (isAssetLibraryRenameWrite) {
        assertWriteRequest(request, env);
        return renameAssetLibraryItem(request, env, url, ctx);
      }

      if (isAssetLibraryDeleteWrite) {
        assertWriteRequest(request, env);
        return deleteAssetLibraryItem(request, env, url);
      }

      if (isStoryFirstSceneMediaRoute) {
        requirePermission(authorization, "production_configure");
        if (request.method !== "GET" && request.method !== "HEAD") assertWriteRequest(request, env);
        return await storyFirstSceneMediaRoute(request, env, url, authorization);
      }

      if (url.pathname === "/api/library") {
        if (request.method === "POST") {
          assertUploadWriteRequest(request, env);
          return await uploadAssetLibraryItems(request, env, authorization, ctx);
        }
        return await listAssetLibrary(request, env, url, authorization);
      }

      return respond(request, env, { ok: false, error: "Not found" }, 404);
    } catch (error) {
      console.error(error);
      return respond(request, env, {
        ok: false,
        error: error instanceof Error ? error.message : "Unexpected error",
      }, error?.status || 500);
    }
  },
  async scheduled(event, env, ctx) {
    env = attachIdeaAdmissionEvents(concurrentRenderReleaseEnv(productionModeReleaseEnv(env)),ctx);
    // #5098: persist this isolate's hourly egress totals (R2 only, telemetry).
    ctx.waitUntil(persistEgressRollup(env).catch(() => {}));
    // Airtable-retirement evidence: the existing every-minute cron writes
    // one positive durable heartbeat at five-minute cadence. This is
    // independent of GitHub's best-effort hourly schedule and never invokes
    // a publishing or Airtable operation. Failure leaves the hour unverified.
    const collectorCron = String(event?.cron || "").trim();
    const scheduledAt = Number(event?.scheduledTime);
    const collectorMinute = new Date(Number.isFinite(scheduledAt) &&
      scheduledAt > 1e12 ? scheduledAt : Date.now()).getUTCMinutes();
    if (collectorCron === "* * * * *" && collectorMinute === 10) {
      const hour = Math.floor((Number.isFinite(scheduledAt) && scheduledAt > 1e12 ? scheduledAt : Date.now()) / 3600000) - 1;
      ctx.waitUntil(compactEgressRollupHour(env, hour).catch(error =>
        console.warn("egress_rollup_5098_compaction_unavailable", String(error?.message || error).slice(0, 120))));
    }
    if (collectorCron === "* * * * *" && collectorMinute % 5 === 0) {
      ctx.waitUntil(recordStudioAirtableCollectorHeartbeat(env).catch(error =>
        console.warn("airtable_retirement_collector_heartbeat_unavailable",
          String(error?.message || error))));
    }
    // #5787: use the existing minute cron independently of recovery/QA work.
    // Five-agent watchdog; exact R2 receipts only, no scan or dispatch.
    if (collectorCron === "* * * * *" && collectorMinute % 5 === 1 && Number.isFinite(scheduledAt) && scheduledAt <= Date.now() && Date.now()-scheduledAt<60000) {
      ctx.waitUntil(observeAgentHeartbeats(env.STUDIO_MEDIA,{qualityDisabled:env.QUALITY_FACTORY_HANDOFF_CRON_DISABLED === "true"}).then(result=>{
        if(result.status!=="unchanged")console.info("RECOVERY_AGENT_HEARTBEAT_WATCH_5787",JSON.stringify(result));
      }).catch(()=>console.warn("RECOVERY_AGENT_HEARTBEAT_WATCH_5787 unavailable")));
    }
    // #4874: existing minute cron, R2-only idle discovery of one changed
    // Failed native-photo route. No new provider or rendering work.
    if (collectorCron === "* * * * *" && collectorMinute % 5 === 4) {
      ctx.waitUntil(runRecoveryPriorityFailedLegacy(env,scheduledAt)
        .catch(()=>console.warn("4874 Failed route admission unavailable")));
    }
    // #3289: read-only, bounded dashboard snapshot preparation. Existing
    // minute trigger only; no new cron, no production or provider admission.
    if (collectorCron === "* * * * *" && collectorMinute % 5 === 1) {
      ctx.waitUntil((async () => {
        const startedAt=Date.now();let outcome="warm_exception",profileCount=null,headObservedAt=null;
        try {
          if(windowsOutageState().active){outcome="outage_fenced";return;}
          if(studioWriteSource(env)!=="supabase"||!studioSupabaseConfigured(env)){outcome="canonical_unavailable";return;}
          if(recoverySupabaseCircuitOpen()){outcome="circuit_open";return;}
          const rows = await dashboardActiveProfiles(env, {activeOnly:true,limit:100});
          if (!Array.isArray(rows) || !rows.length || rows.length > 20){outcome="scope_unavailable";return;}
          const profiles = rows.map(p => {
            const m=mapDashboardProfile(p);
            return {id:m.id,name:m.city_label||m.name,theme:m.theme,timezone:m.timezone};
          });
          profileCount=profiles.length;
          // Same existing cadence, shared CAS lease, outage/circuit protection,
          // scheduled-only freshness headroom and no force/new scan path.
          const result=await refreshDashboardCache(env, profiles, {scheduledWarm:true});
          outcome=warmOutcome(result);
          const head=await readDashboardHead(env.STUDIO_MEDIA,profiles);
          headObservedAt=Number.isFinite(head?.observedAt)?head.observedAt:null;
          // Home agent panel: hour-end counts from this same snapshot. Display only.
          await recordAgentHourly(env.STUDIO_MEDIA,profiles,head).catch(()=>console.warn("HOME_AGENT_HOURLY unavailable"));
          const health=await recordPastDueHealth(env.STUDIO_MEDIA,head,{
            alarm: async (event) => {
              console.error("HOME_PAST_DUE_ALARM_4038", JSON.stringify(event));
              const desk = await postHomePastDueDeskIncident(env, event);
              console.info("HOME_PAST_DUE_DESK_4038", JSON.stringify(desk));
            },
          });
          console.info("HOME_PAST_DUE_HEALTH_4038",JSON.stringify(health));
          const streak=await recordPastDueZeroStreak(env.STUDIO_MEDIA,head);
          console.info("HOME_PAST_DUE_ZERO_STREAK_4038",JSON.stringify(streak));
        } catch(error) {
          console.warn("home dashboard cache warm deferred",String(error?.message||error).slice(0,160));
        } finally {
          // Telemetry failure cannot replace source results or start work.
          try{await recordDashboardWarmReceipt(env.STUDIO_MEDIA,{scheduledAt,startedAt,outcome,profileCount,headObservedAt});}
          catch{console.warn("HOME_WARM_RECEIPT_4874 unavailable");}
        }
      })());
    }
    // #3334: candidate-only listening has its own bounded scheduler owner.
    // Do not wait for legacy matching, asset transfer, or archive cooldown.
    // Preserve incident maintenance cadence, the production pause and DB circuit.

    if (shouldRunCandidateMediaWatchCron({
      cron: collectorCron, minute: collectorMinute, guarded: windowsOutageGuardedScheduler(),
      maintenance: windowsOutageMaintenancePlan(collectorCron, scheduledAt),
      outageActive: windowsOutageState(scheduledAt).active,
      paused: windowsOutageProductionPaused(), source: studioWriteSource(env),
      phase6: studioPhase6WriteSource(env), configured: studioSupabaseConfigured(env),
      circuitOpen: recoverySupabaseCircuitOpen(),
      disabled: env.STUDIO_CANDIDATE_MEDIA_WATCH_DISABLED === "true",
    })) {
      const candidateWatchHealthy=()=>shouldRunCandidateMediaWatchCron({
        cron:collectorCron,minute:collectorMinute,guarded:windowsOutageGuardedScheduler(),
        maintenance:windowsOutageMaintenancePlan(collectorCron,scheduledAt),outageActive:windowsOutageState().active,
        paused:windowsOutageProductionPaused(),source:studioWriteSource(env),phase6:studioPhase6WriteSource(env),
        configured:studioSupabaseConfigured(env),circuitOpen:recoverySupabaseCircuitOpen(),
        disabled:env.STUDIO_CANDIDATE_MEDIA_WATCH_DISABLED==="true",
      });
      if (env.STUDIO_MEDIA && candidateWatchHealthy()) ctx.waitUntil(
        openIdeasAgentWatchWindow(env.STUDIO_MEDIA,{cron:collectorCron,scheduledAt,guarded:windowsOutageGuardedScheduler(),
          outageActive:windowsOutageState().active,routingEnabled:env.STUDIO_PRODUCTION_MODE_ROUTING==="true"})
        .then(window=>{
          if(window.reserved)return {status:"reserved_for_dedicated_ideas_agent"};
          const watchHealthy=()=>candidateWatchHealthy()&&(window.deadlineAt===null||Date.now()<window.deadlineAt);
          return runNormalCapacityMaintenance(env.STUDIO_MEDIA,"candidate-media-watch",()=>scanCandidateMediaWatches(env,{
          rank:idea=>rankStillsForIdeaPhotoWait(env,idea,{candidateOnly:true,automaticDiscovery:true,healthy:watchHealthy}),
          existingLibraryRejectReason:adminMediaRejectReason,
          validateExistingAssignment:validateExistingCandidateAssignment,
          authorizeExistingAssignment:async profileId=>{
            if(!watchHealthy()||env.STUDIO_PRODUCTION_MODE_ROUTING!=="true")return false;
            const profile=await recoveryReadProfile4615(env,profileId);
            return profile?.id===profileId&&profile.fields?.Active===true&&profile.fields.Autonomous_Produce_Enabled===true;
          },
          limit:collectorCron==="* * * * *"?CANDIDATE_WATCH_MINUTE_RANK_LIMIT:1,minuteCadence:collectorCron==="* * * * *",healthy:watchHealthy,
        }).then(async result=>{
          if(result?.status==="inventory_unavailable" || collectorCron!=="* * * * *" || !watchHealthy() || env.STUDIO_PRODUCTION_MODE_ROUTING!=="true")return result;
          try {
            const readiness=await runRecoveryPriorityIdeas(env,ctx,scheduledAt,{actor:'legacy',candidateWatchHealthy:watchHealthy});
            return {...result,automatic_readiness:readiness};
          } catch(error) {
            console.warn("AUTOMATIC_NARRATED_READINESS_4615 deferred",String(error?.message||error).slice(0,120));
            return result;
          }
        }),{healthy:watchHealthy});
        })
        .then(result=>console.info("CANDIDATE_MEDIA_WATCH_3334",JSON.stringify(result)))
        .catch(()=>console.warn("CANDIDATE_MEDIA_WATCH_3334 unavailable")));
    }
    // #3334: durable selected-photo VO intake. The existing Runner lease
    // gates heavy work. A second distinct attempt may use the remaining
    // short minute only after confirmed intake and Ready wake release.
    const selectedVoHealthy=()=>collectorCron==="* * * * *" && !windowsOutageState().active && !windowsOutageProductionPaused()
        && studioWriteSource(env)==="supabase" && studioPhase6WriteSource(env)==="supabase"
        && studioSupabaseConfigured(env) && !recoverySupabaseCircuitOpen();
    if (selectedVoHealthy()) {
      ctx.waitUntil(runSelectedVoPendingTurn(env,{
        rest:selectedVoPendingRest,shape:selectedVoPendingShape,
        onAccepted:async(identity,authorization)=>{
          if(windowsOutageState().active||windowsOutageProductionPaused()||recoverySupabaseCircuitOpen())return;
          const outcome=await studioReadyProductionCronResume(env,ctx,{
            queueOnly:true,maxConcurrency:1,authorization,exactAcceptedWake:identity,
          });
          console.info("SELECTED_VO_IMMEDIATE_HANDOFF",JSON.stringify({idea_id:identity.idea_id,outcome}));
          return {continuationSafe:outcome?.ok===true&&outcome.release_confirmed===true&&outcome.claimed===1&&
            outcome.claim_conflicts?.length===0&&outcome.admission_deferrals?.length===0&&
            outcome.results?.length===1&&!outcome.results[0].error&&
            ["awaiting_review","completed"].includes(outcome.results[0].status)};
        },
        authorize:email=>resolveAuthorization({headers:{get:name=>String(name).toLowerCase()==="cf-access-authenticated-user-email"?email:""}},env),
        verifyRecovery:async(row,idea,authorization,ids,prepared)=>{
          if(windowsOutageState().active||windowsOutageProductionPaused()||recoverySupabaseCircuitOpen()||
              env.STUDIO_PRODUCTION_MODE_ROUTING!=="true")return false;
          const profileId=idea.fields.Content_Profile[0];
          const profiles=await resolveAuthorizedContentProfiles(env,authorization);
          if(!profiles.some(profile=>profile.id===profileId)||
              await recoveryResolveProfile4615(env,profileId)!==row.content_profile_id)return false;
          const profile=await recoveryReadProfile4615(env,profileId);
          if(profile?.fields?.Active!==true||profile.fields.Autonomous_Produce_Enabled!==true)return false;
          const requests=await recoveryOpenRequests4615(env,idea.id);
          if(prepared ? !verifiedPreparedDraft(prepared,idea,requests) : (!Array.isArray(requests)||requests.length))return false;
          const drives=new Set();
          for(const id of ids){
            const asset=await studioSideTableRead(env,env.AIRTABLE_MEDIA_TABLE_ID,id);
            const verified=asset?.id===id&&automaticNarratedAsset(idea.fields,asset,profileId,adminMediaRejectReason);
            if(!verified||drives.has(verified.drive))return false;
            drives.add(verified.drive);
          }
          return !windowsOutageState().active&&!windowsOutageProductionPaused()&&!recoverySupabaseCircuitOpen();
        },
        execute:async(intent,authorization)=>{
          requirePermission(authorization,"ideas_promote");
          requirePermission(authorization,"production_configure");
          const url=new URL("https://studio.internal/api/ideas/"+encodeURIComponent(intent.idea_id)+"/timed-script");
          const request=new Request(url,{method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({create_voiceover_timeline:true,automatic_selected_media:true,library_asset_ids:intent.selected_ids})});
          let releaseConfirmed=false;
          const response=await createIdeaTimedScriptRoute(request,env,url,authorization,ctx,intent.id,
            released=>{releaseConfirmed=released===true;});
          return {response,releaseConfirmed};
        },
      },{healthy:selectedVoHealthy,scheduledAt}).then(result=>{if(result.examined)console.info("SELECTED_VO_PENDING_3334",JSON.stringify(result));})
        .catch(()=>console.warn("SELECTED_VO_PENDING_3334 unavailable")));
    }
    // #3437: classification is a bounded, nonpublishing owner independent of
    // the legacy light/heavy scheduler (which guarded recovery bypasses).
    if (collectorCron === "* * * * *"
        && !windowsOutageState().active && !windowsOutageProductionPaused()
        && studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)
        && !recoverySupabaseCircuitOpen()) {
      ctx.waitUntil(studioHealStaleLibraryClassification(env, { limit: 5 })
        .then(results => console.info("A3_AUTONOMOUS_3437", JSON.stringify(results)))
        .catch(error => console.warn("A3_AUTONOMOUS_3437 deferred", String(error?.message || error).slice(0,160))));
    }
    // #3743: use the existing Quality maintenance lease before the guarded
    // scheduler return. Never run during outage, pause or circuit-open state.
    const galleryHandoffHealthy = () => !windowsOutageState().active && !windowsOutageProductionPaused()
      && studioWriteSource(env)==="supabase" && studioPhase6WriteSource(env)==="supabase"
      && studioSupabaseConfigured(env) && !recoverySupabaseCircuitOpen()
      && env.STUDIO_NORMAL_CAPACITY_QUALITY_DISABLED !== "true"
      && env.QUALITY_FACTORY_HANDOFF_CRON_DISABLED !== "true"
      && env.QUALITY_GALLERY_HANDOFF_3743_DISABLED !== "true";
    if (collectorCron === "* * * * *" && collectorMinute % 5 === 3
        && env.STUDIO_MEDIA && Number.isFinite(scheduledAt) && scheduledAt<=Date.now()
        && Date.now()-scheduledAt<60000 && galleryHandoffHealthy()) {
      ctx.waitUntil(runNormalCapacityMaintenance(env.STUDIO_MEDIA,"quality",()=>runQualityGalleryHandoff(env),
        {healthy:galleryHandoffHealthy})
        .then(receipt=>console.info("QA_NATIVE_GALLERY_HANDOFF_3743",JSON.stringify(receipt)))
        .catch(()=>console.warn("QA_NATIVE_GALLERY_HANDOFF_3743_UNAVAILABLE")));
    }
    // #4403: same coalesced R4 admission on the existing minute trigger.
    // The function itself checks the authoritative source, health and circuit.
    if (collectorCron === "* * * * *" && env.STUDIO_CONCURRENT_RENDER_TRIAL === "true"
        && !windowsOutageState().active && !windowsOutageProductionPaused()
        && studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)
        && !recoverySupabaseCircuitOpen()) {
      ctx.waitUntil(studioAdmitRenderQueue(env,{limit:80})
        .then(result=>console.info("4403 minute render refill",JSON.stringify({admitted_count:result?.admitted_count||0,reason:result?.reason,capacity_reason:result?.capacity_reason||result?.busy?.reason||null,refill_stop:result?.refill_stop||null})))
        .catch(()=>console.warn("4403 minute render refill deferred")));
    }
    // #4403: keep technical inspection independently enabled after a cap
    // rollback, and use the existing governed quality cadence/lease.
    const renderClaimQaHealthy=()=> (env.STUDIO_CONCURRENT_RENDER_QA_ENABLED==="true" ||
      env.STUDIO_CONCURRENT_RENDER_TRIAL==="true") &&
      env.QUALITY_FACTORY_HANDOFF_CRON_DISABLED!=="true" &&
      env.STUDIO_NORMAL_CAPACITY_QUALITY_DISABLED!=="true" &&
      !windowsOutageState().active && !windowsOutageProductionPaused() &&
      studioWriteSource(env)==="supabase" && studioPhase6WriteSource(env)==="supabase" &&
      studioSupabaseConfigured(env) && !recoverySupabaseCircuitOpen() && !!env.STUDIO_MEDIA;
    const renderClaimQaOptions={
      healthy:renderClaimQaHealthy,
      preferShared:sharedRenderQaPreferred(scheduledAt),
      // Alternate new QA, historical transient reinspection and verified
      // review release using the existing governed slot, not another producer.
      recovery:{enabled:true,mode:["new","retry","new","verified"][Math.floor(scheduledAt/300000)%4]},
      // Use the same governed single-claim QA slot; never fall back to Airtable
      // settings or unauthenticated/public preview bytes.
      readPreview:(key,size)=>readClaimQualityPreview(env.STUDIO_MEDIA,key,size,{
        previewBucket:env.QA_RENDER_PREVIEWS,
        getSecret:async()=>{
          const settings=await studioActivePipelineSettings(env,["R2_UPLOAD_WORKER_SECRET"],undefined,{requireSupabase:true});
          return settings.R2_UPLOAD_WORKER_SECRET;
        }
      }),
      write:(path,body)=>adminHoldSupabaseRest(env,path,{method:"POST",body,headers:{Prefer:"return=representation"}}),
    };
    // #4522: continue only a separately reviewed, committed exact retirement.
    // The guarded scheduler returns before the legacy branch; this bounded owner
    // must run independently without reopening any legacy publication lanes.
    // The ordinary builders and promotion endpoint retain their own checks.
    if (collectorCron === "* * * * *" && collectorMinute % 5 === 1
        && studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)
        && env.QUALITY_FACTORY_HANDOFF_CRON_DISABLED !== "true"
        && !windowsOutageState().active && !windowsOutageProductionPaused()
        && !recoverySupabaseCircuitOpen() && studioPhase6WriteSource(env) === "supabase"
        && Number.isFinite(scheduledAt) && scheduledAt <= Date.now()
        && Date.now() - scheduledAt < 60000) {
      ctx.waitUntil(resumeCityIslandFormat4522({
        read:path=>adminHoldSupabaseRest(env,path),bucket:env.STUDIO_MEDIA,
        runnerReady:async()=>{
          const root=String(env.PIPELINE_RUNNER_URL||"").trim().replace(/\/+$/,"");
          if(!root)return false;
          try{
            const res=await fetch(root+"/health",{redirect:"manual",signal:AbortSignal.timeout(6000)}),h=await res.json();
            return res.ok&&h.ok===true&&h.studio_native_gallery_fanout_release_4522===true&&h.studio_write_source==="supabase"
              &&h.supabase_pipeline_writes===true&&h.workload_governor_enabled===true&&h.recovery_read_only!==true;
          }catch{return false;}
        },
        runStage:async(stage,plan)=>{
          const authorization=await resolveStudioCronAuthorization(env);
          const id="recJ0BBYDZLaHt6G0";
          if(stage==="complete-missing"){
            const idea=await loadAuthorizedIdea(env,"rec0b6e1f24a7f437",authorization);
            const result=await finalizeProductionRequestPromotion(env,id,idea,ctx,{recoveryHold:true,skipDirectiveSync:true,cityIslandMissingOnly:true});
            if(result?.supersededByRequestId||result?.outputFanout?.enabled_output_count!==3)throw Error("Exact City Island missing-only continuation not verified");
            return;
          }
          const body=stage==="plan"?{platforms:plan.platforms,package:plan.package,overrides:plan.overrides,extras:plan.extras,skip_fbs1_guard:true}
            :stage==="promote"?{revision_approve:true}:{};
          const path="/api/production-requests/"+id+"/"+(stage==="promote"?"promote":stage);
          const url=new URL("https://studio.chicagoshining.com"+path);
          const request=new Request(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
          const result=stage==="plan"?await buildItem4OutputPlan(request,env,url,authorization)
            :stage==="variants"?await prepareItem4Variants(request,env,url,authorization,ctx)
            :await promoteProductionRequestViaI3I4(request,env,url,authorization,ctx);
          if(!result?.ok)throw new Error("Recovery stage HTTP "+String(result?.status||"unknown"));
        },
      }).then(result=>{console.info("CITY_ISLAND_FORMAT_4522",JSON.stringify(result));})
        .catch(error=>console.warn("CITY_ISLAND_FORMAT_4522 unavailable",String(error?.message||error))));
    }
    // #4324: exact already-accepted owner corrections. No general legacy scheduler reopening.
    if(collectorCron==="* * * * *" && collectorMinute%5===2 && renderClaimQaHealthy() && Number.isFinite(scheduledAt) && scheduledAt<=Date.now() && Date.now()-scheduledAt<60000){
      ctx.waitUntil(completeOwnerFeedback4324({read:path=>adminHoldSupabaseRest(env,path),write:renderClaimQaOptions.write,bucket:env.STUDIO_MEDIA,
        runnerReady:async()=>{const root=String(env.PIPELINE_RUNNER_URL||"").trim().replace(/\/+$/,"");if(!root)return false;try{const res=await fetch(root+"/health",{redirect:"manual",signal:AbortSignal.timeout(6000)}),h=await res.json();return res.ok&&h.ok===true&&h.studio_write_source==="supabase"&&h.supabase_pipeline_writes===true&&h.workload_governor_enabled===true&&h.recovery_read_only!==true;}catch{return false;}},
        finalizeLa:async()=>{const auth=await resolveStudioCronAuthorization(env);const idea=await loadAuthorizedIdea(env,"recIBtPL5vchDSzKd",auth);return finalizeProductionRequestPromotion(env,"recb8pbWzuM6ZA3Zm",idea,ctx,{recoveryHold:true});},
        verifyLa:()=>factoryVerifyProducerRevisions(env,{onlyRequestId:"recb8pbWzuM6ZA3Zm"}),
      }).then(result=>console.info("OWNER_FEEDBACK_4324",JSON.stringify(result))).catch(error=>console.warn("OWNER_FEEDBACK_4324",String(error?.message||error))));
    }
    // #3159: emergency scheduler containment. No queued job or provider state is rewritten.
    if (windowsOutageGuardedScheduler()) {
      const fastQuality = !windowsOutageState().active && env.STUDIO_NORMAL_CAPACITY_QUALITY_DISABLED !== "true" && !!env.STUDIO_MEDIA;
      if (windowsOutageState().active) console.info("WINDOWS_OUTAGE_SCHEDULED_ADMISSION_PAUSED");
      else console.info("GUARDED_SCHEDULER_ACTIVE");
      // Stage 1 permits only the minute cadence, normal bounded admission and
      // existing authenticated Factory approvals. All other scheduled paths,
      // including publisher reconciliation and provider continuations, stay off.
      if (!windowsOutageProductionPaused() && collectorCron === "* * * * *" && studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)) {
        // Run the ordinary 25-candidate watchdog scan, independently of
        // ready-to-produce dispatch. The Runner governor still owns the same
        // producer concurrency, queue leases and retry limits.
        if (collectorMinute % 5 === 2 && env.STUDIO_PRODUCE_WATCHDOG_INDEPENDENT_ENABLED !== "false" && !recoverySupabaseCircuitOpen()) {
          ctx.waitUntil(resumeStaleStudioProductionJobs(env, { maxCandidates: 25, scheduledTime: scheduledAt || Date.now() })
            .catch(error => console.warn("3159 staged production watchdog deferred", String(error?.message || error))));
          // The legacy light-cron copy of this heal sits below the guarded
          // return and does not run. Resume Rendering N/M leftovers here.
          ctx.waitUntil(studioHealPartialRenderStall(env, { limit: 4 })
            .then(rows => console.info("Partial render stall heal", JSON.stringify(rows)))
            .catch(error => console.warn("partial render stall heal failed", String(error?.message || error))));
        }
        // #4090: the guarded return bypasses the legacy Submitted fanout sweep.
        // Restore only the versioned preapproval lane, not the broad legacy
        // sweep or publisher. The shared Runner lease serializes the original
        // Idea with its producer; use one fresh minute tick per five minutes.
        if (collectorMinute % 5 === 1 && !windowsOutageState().active
            && studioPhase6WriteSource(env) === "supabase" && !recoverySupabaseCircuitOpen()
            && Number.isFinite(scheduledAt) && scheduledAt <= Date.now()
            && Date.now() - scheduledAt < 60000) {
          // Existing same-minute ready-queue admission must not race this
          // older, already-owned request for the single shared Worker slot.
          ctx.waitUntil(runRecoveryPriorityProduction(env,ctx,scheduledAt,{actor:'legacy',guarded:true,limit:4})
            .catch(error => console.warn("4090 guarded selected-photo fanout recovery deferred", String(error?.message || error)))
            .then(() => studioReadyProductionCronResume(env, ctx, guardedReadyDispatchOptions(collectorMinute)))
            .catch(error => console.warn("3159 staged production recovery deferred", String(error?.message || error))));
        } else if (!recoverySupabaseCircuitOpen()) {
          ctx.waitUntil(studioReadyProductionCronResume(env, ctx, guardedReadyDispatchOptions(collectorMinute))
            .catch(error => console.warn("3159 staged production recovery deferred", String(error?.message || error))));
        }
        // Scan fresh due slots on the minute trigger instead of only once per
        // five-minute window. The existing shared immutable provider tick and
        // initial-dispatch fence still permit at most one initial provider call.
        // Ordinary new TikTok approvals have independent per-profile/type admission.
        // Incident-only flags and the shared legacy three-output budget cannot starve this lane.
        if (!windowsOutageState().active && !recoverySupabaseCircuitOpen()) {
          ctx.waitUntil(runStagedFreshVideoPublish(env,{ordinaryOnly:true})
            .then(result=>console.info("3466 ordinary TikTok admission",JSON.stringify(result)))
            .catch(()=>console.warn("3466 ordinary TikTok admission unavailable; no replay")));
          // Poll only existing IDs, then send only confirmed, unnotified drafts.
          // The runner's cooldowns and durable TTD3 claim remain authoritative.
          ctx.waitUntil((async()=>{
            const poll=await studioReconcileTiktokProcessing(env,{limit:4,ordinaryOnly:true,deferEmail:true});
            const email=await studioReconcileTiktokDrafts(env,{limit:4,ordinaryOnly:true,guardedEmailOnly:true});
            console.info("3466 ordinary TikTok continuation",JSON.stringify({poll,email}));
          })().catch(()=>console.warn("3466 ordinary TikTok continuation unavailable")));
          // Ready for Assets / Waiting for Schedule videos already past their
          // slot never reach TTD0 while the guarded scheduler is on. Admit
          // only those past-due rows. The fresh-video lane keeps the next slot.
          ctx.waitUntil(Promise.resolve().then(() => studioReconcileTiktokDrafts(env, { limit: 2, pastDueAdmission: true }))
            .then((results) => console.info("past-due TTD0/TTD1 admission", JSON.stringify({
              checked: results.length,
              results,
            })))
            .catch((error) => console.warn("past-due TTD0/TTD1 admission unavailable", error)));
        }
        if (WINDOWS_OUTAGE_MAINTENANCE_ENABLED && !recoverySupabaseCircuitOpen()) {
          ctx.waitUntil((async () => {
            // A dead Story container (upload error, no post id) blocks the
            // fresh-video create. Clear it before admission, in this same
            // turn, so the create sees a row with no container.
            try {
              const cleared = await studioClearDeadInstagramStoryContainers(env, { limit: 2 });
              if (cleared?.cleared?.length) {
                console.info("3159 cleared dead IG Story containers", JSON.stringify(cleared));
              }
            } catch (error) {
              console.warn("3159 dead IG Story container clear failed", String(error?.message || error));
            }
            try {
              const aligned = await studioAlignPastDueClocks(env, { limit: 16 });
              if (aligned?.patched?.length) {
                console.info("3159 past-due clock align", JSON.stringify(aligned));
              }
            } catch (error) {
              console.warn("3159 past-due clock align failed", String(error?.message || error));
            }
            const result = await runStagedFreshVideoPublish(env);
            console.info("3159 staged fresh video", JSON.stringify(result));
          })().catch(() => console.warn("3159 staged fresh video unavailable; no replay")));
        }
        // #4038: AP0C–AP5C / FB0–FB3 / FBS4 / YT0–YTS3 lived only on the legacy
        // light/heavy branch, which the guarded scheduler return never reaches.
        // Carousels, Facebook Photo Sets, YT1 Longform (2885), and already-
        // dispatched FB Reels stayed Past Due while fresh-video used the minute path.
        if (!windowsOutageState().active && !recoverySupabaseCircuitOpen()
            && studioWriteSource(env) === "supabase") {
          // #4038 1147: bump limit 2→4 so due Assets Ready / Parent Ready tips
          // (8926/1076) are not starved behind older Assets Ready desk rows.
          ctx.waitUntil(studioReconcileInstagramCarousels(env, { limit: 4 })
            .then((results) => console.info("3159 guarded carousel reconcile", JSON.stringify({
              checked: results.length,
              by_stage: results.reduce((acc, row) => {
                const key = row.stage || "unknown";
                acc[key] = (acc[key] || 0) + 1;
                return acc;
              }, {}),
              results,
            })))
            .catch((error) => console.warn("3159 guarded carousel reconcile failed",
              String(error?.message || error))));
          if (collectorMinute % 5 === 0) ctx.waitUntil(applyOwnerCarouselApprovals(env)
            .then((results) => results.length && console.info("4874 owner carousel approval", JSON.stringify(results)))
            .catch((error) => console.warn("4874 owner carousel approval failed", String(error?.message || error))));
          if (collectorMinute % 5 === 0) ctx.waitUntil(applyOwnerLongStoryHolds(env)
            .then((results) => results.length && console.info("4874 owner long Story hold", JSON.stringify(results)))
            .catch((error) => console.warn("4874 owner long Story hold failed", String(error?.message || error))));
          // One-time owner release of listed past-due posts; remove when complete.
          ctx.waitUntil(applyOwnerPastDueClear(env)
            .then(async (results) => {
              if (!results.length) return;
              console.info("4874 owner past due clear", JSON.stringify(results));
              const ids = results.filter((row) => row.outcome === "moved").map((row) => row.id);
              if (ids.length) await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
                records: ids.map((id) => ({ id })) });
            })
            .catch((error) => console.warn("4874 owner past due clear failed", String(error?.message || error))));
          // One-time owner retry of three refused LA TikTok drafts; remove when delivered.
          if (collectorMinute % 5 === 0) ctx.waitUntil(applyOwnerTikTokRetry(env)
            .then((results) => results.length && console.info("4874 owner TikTok retry", JSON.stringify(results)))
            .catch((error) => console.warn("4874 owner TikTok retry failed", String(error?.message || error))));
          // One-time owner repair of 27 upcoming galleries; remove when complete.
          ctx.waitUntil(applyOwnerGalleryRepair(env)
            .then((results) => results.length && console.info("4874 owner gallery repair", JSON.stringify(results)))
            .catch((error) => console.warn("4874 owner gallery repair failed", String(error?.message || error))));
          // One-time owner release of 12 repaired past-due galleries; remove when complete.
          ctx.waitUntil(applyOwnerGalleryRelease(env)
            .then(async (results) => {
              if (!results.length) return;
              console.info("4874 owner gallery release", JSON.stringify(results));
              const ids = results.filter((row) => row.outcome === "moved").map((row) => row.id);
              if (ids.length) await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
                records: ids.map((id) => ({ id })) });
            })
            .catch((error) => console.warn("4874 owner gallery release failed", String(error?.message || error))));
          ctx.waitUntil(studioHealIgCarouselFailedParentRecreate(env, { limit: 2 })
            .then((result) => console.info("3159 guarded IG failed-parent recreate",
              JSON.stringify(result)))
            .catch((error) => console.warn("3159 guarded IG failed-parent recreate failed",
              String(error?.message || error))));
          ctx.waitUntil(studioHealIgCarouselFailedParentChildRecreate(env, { limit: 1 })
            .then((result) => console.info("3159 guarded IG failed-parent child recreate",
              JSON.stringify(result)))
            .catch((error) => console.warn("3159 guarded IG failed-parent child recreate failed",
              String(error?.message || error))));
          ctx.waitUntil(studioHealIgCarouselParentReadyRestore(env, { limit: 4 })
            .then((result) => console.info("3159 guarded IG parent-ready restore",
              JSON.stringify(result)))
            .catch((error) => console.warn("3159 guarded IG parent-ready restore failed",
              String(error?.message || error))));
          ctx.waitUntil(studioHealIgCarouselAp1cImageUrl(env)
            .then((result) => console.info("3159 guarded IG AP1C image_url heal",
              JSON.stringify(result)))
            .catch((error) => console.warn("3159 guarded IG AP1C image_url heal failed",
              String(error?.message || error))));
          ctx.waitUntil(studioHealStaleMusicDurationHold(env, { limit: 4 })
            .then((result) => console.info("3159 guarded stale music-duration hold heal",
              JSON.stringify(result)))
            .catch((error) => console.warn("3159 guarded stale music-duration hold heal failed",
              String(error?.message || error))));
          ctx.waitUntil(studioHealYouTubeStaleYt2Virgin(env, { limit: 4 })
            .then((result) => console.info("3159 guarded YouTube stale YT2 virgin heal",
              JSON.stringify(result)))
            .catch((error) => console.warn("3159 guarded YouTube stale YT2 virgin heal failed",
              String(error?.message || error))));
          ctx.waitUntil(studioReconcileFacebookPhotos(env, { limit: 2 })
            .then((results) => console.info("3159 guarded facebook photo reconcile", JSON.stringify({
              checked: results.length,
              by_stage: results.reduce((acc, row) => {
                const key = row.stage || "unknown";
                acc[key] = (acc[key] || 0) + 1;
                return acc;
              }, {}),
              results,
            })))
            .catch((error) => console.warn("3159 guarded facebook photo reconcile failed",
              String(error?.message || error))));
          // YT1 (upload) and later stages — never create a second YT0 when fenced.
          ctx.waitUntil(studioReconcileYoutubePublishes(env, { limit: 2 })
            .then((results) => console.info("3159 guarded youtube publish reconcile", JSON.stringify({
              checked: results.length,
              by_stage: results.reduce((acc, row) => {
                const key = row.stage || "unknown";
                acc[key] = (acc[key] || 0) + 1;
                return acc;
              }, {}),
              results,
            })))
            .catch((error) => console.warn("3159 guarded youtube publish reconcile failed",
              String(error?.message || error))));
          // Poll existing Meta video IDs only — never create a new Reel here.
          ctx.waitUntil(studioReconcileFacebookReelFinalizes(env, { limit: 3 })
            .then((results) => console.info("3159 guarded FBS4 existing-video", JSON.stringify({
              checked: results.length,
              verified: results.filter((row) => row.status === "verified_published").length,
              results, creates: 0,
            })))
            .catch((error) => console.warn("3159 guarded FBS4 existing-video failed",
              String(error?.message || error))));
          // #4038 1145: AP2C EXPIRED/child-count heals lived only on the legacy
          // light/heavy branch the guarded scheduler never reaches (8128/1076).
          // Keep too-many-children heavy-gated (post-publish-release contract).
          ctx.waitUntil(studioHealIgCarouselChildPollFailure(env, { limit: 4 })
            .then((pulses) => console.info("3159 guarded IG AP2C child-poll heal",
              JSON.stringify({ count: Array.isArray(pulses) ? pulses.length : 0, pulses })))
            .catch((error) => console.warn("3159 guarded IG AP2C child-poll heal failed",
              String(error?.message || error))));
          ctx.waitUntil(studioHealIgCarouselChildVerificationRace(env, { limit: 4 })
            .then((pulses) => console.info("3159 guarded IG AP1C verify-race heal",
              JSON.stringify({ count: Array.isArray(pulses) ? pulses.length : 0 })))
            .catch((error) => console.warn("3159 guarded IG AP1C verify-race heal failed",
              String(error?.message || error))));
          // Past Due proactive arm lived only on legacy light/heavy (after this
          // guarded return). Zero Studio_Past_Due_Proactive_Arm_Heal_v1 receipts
          // on matching RTP/Publishing tips while GUARDED_SCHEDULER stayed true.
          // Overnight ~30-tip waves need limit 24+ so arm keeps pace with tip arrivals.
          // Clear dead Story containers and align clocks BEFORE arm so a dead
          // tip is not poll-armed in the same tick that create needs a blank row.
          ctx.waitUntil((async () => {
            try {
              const cleared = await studioClearDeadInstagramStoryContainers(env, { limit: 2 });
              if (cleared?.cleared?.length) {
                console.info("3159 guarded dead IG Story clear", JSON.stringify(cleared));
              }
            } catch (error) {
              console.warn("3159 guarded dead IG Story clear failed", String(error?.message || error));
            }
            try {
              const aligned = await studioAlignPastDueClocks(env, { limit: 16 });
              if (aligned?.patched?.length) {
                console.info("3159 guarded past-due clock align", JSON.stringify(aligned));
              }
            } catch (error) {
              console.warn("3159 guarded past-due clock align failed", String(error?.message || error));
            }
            const healed = await studioHealPastDueProactiveArm(env, { limit: 24 });
            if (!healed?.dirtyIds?.length) {
              if (healed?.matched || healed?.scanned) {
                console.info("3159 guarded Past Due proactive arm idle", JSON.stringify({
                  scanned: healed.scanned, matched: healed.matched,
                  failed: healed.failed?.length || 0,
                }));
              }
              return;
            }
            await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
              records: healed.dirtyIds.map((id) => ({ id })),
            });
            console.info("3159 guarded Past Due proactive arm", JSON.stringify(healed));
          })().catch((error) => console.warn("3159 guarded Past Due proactive arm failed",
            String(error?.message || error))));
          ctx.waitUntil(studioHealTikTokEmailedHandoffPastDue(env, { limit: 8 })
            .then(async (handoff) => {
              if (!handoff?.dirtyIds?.length) return;
              await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
                records: handoff.dirtyIds.map((id) => ({ id })),
              });
              console.info("3159 guarded TikTok handoff Home Past Due heal", JSON.stringify(handoff));
            })
            .catch((error) => console.warn("3159 guarded TikTok handoff Home Past Due heal failed",
              String(error?.message || error))));
          // Existing-container IG Story poll lived only on the light cron, which
          // this minute tick returns before. Poll does not create a container.
          ctx.waitUntil(studioReconcilePublishingInstagramStories(env, { limit: 4 })
            .then((results) => console.info("3159 guarded IG Story poll", JSON.stringify({
              checked: results.length, results, new_containers: 0,
            })))
            .catch((error) => console.warn("3159 guarded IG Story poll failed",
              String(error?.message || error))));
          // Reel continuation lived only on the legacy light cron, which this
          // minute tick returns before. 8426 had a live container and never resumed.
          ctx.waitUntil(studioReconcilePublishingInstagramReels(env, { limit: 1 })
            .then((results) => console.info("3159 guarded IG Reel poll", JSON.stringify({
              checked: results.length, results, new_containers: 0,
            })))
            .catch((error) => console.warn("3159 guarded IG Reel poll failed",
              String(error?.message || error))));
          // Failed-status heal lives on the heavy cron, which this return
          // never reaches. One ambiguous Reel: poll the saved media id first.
          ctx.waitUntil(studioHealAmbiguousInstagramReelFailure(env, { limit: 1 })
            .then((results) => console.info("3159 guarded ambiguous IG Reel", JSON.stringify(results)))
            .catch((error) => console.warn("3159 guarded ambiguous IG Reel failed",
              String(error?.message || error))));
          ctx.waitUntil(studioHealFbReelReadyPublic(env, { limit: 4 })
            .then(async (healed) => {
              if (!healed?.dirtyIds?.length) return;
              await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
                records: healed.dirtyIds.map((id) => ({ id })),
              });
              console.info("3159 guarded FB Reel Ready-to-Render public heal", JSON.stringify(healed));
            })
            .catch((error) => console.warn("3159 guarded FB Reel Ready-to-Render public heal failed",
              String(error?.message || error))));
          // FBS3 create was stranded on the heavy cron. Limit 1, and the
          // reconcile itself skips rate-limit parks and rows without a
          // public URL. Kept separate from the public-URL heal so a scan
          // error cannot skip the create.
          ctx.waitUntil(studioReconcileFacebookReels(env, { limit: 4 })
            .then((results) => console.info("3159 guarded FBS3", JSON.stringify({
              checked: Array.isArray(results) ? results.length : 0, results,
            })))
            .catch((error) => console.warn("3159 guarded FBS3 failed",
              String(error?.message || error))));
          ctx.waitUntil(studioFinishPastDueGuardedCreates(env)
            .then((result) => console.info("3159 guarded past-due create finish", JSON.stringify(result)))
            .catch((error) => console.warn("3159 guarded past-due create finish failed",
              String(error?.message || error))));
          ctx.waitUntil(studioHealStaleMissingSlideshowSkip(env, { limit: 4 })
            .then(async (healed) => {
              if (!healed?.dirtyIds?.length) return;
              await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
                records: healed.dirtyIds.map((id) => ({ id })),
              });
              console.info("3159 guarded stale missing_slideshow heal", JSON.stringify(healed));
            })
            .catch((error) => console.warn("3159 guarded stale missing_slideshow heal failed",
              String(error?.message || error))));
        }
        ctx.waitUntil(factoryBatchCronResume(env, ctx).catch(error => console.warn("3159 staged Factory recovery deferred", String(error?.message || error))));
        // Stage 3B: one independently fenced native-gallery active at a time.
        // The next output is admitted only after exact prior public receipt proof.
        if (collectorMinute % 5 === 0) {
          const galleryObservedAt=Date.now();
          // Schedule-miss allowlists must finish before gallery recovery claims the
          // same profile/platform lane lock (Chicago Instagram Past Due vs gallery).
          ctx.waitUntil((async () => {
            if (WINDOWS_OUTAGE_MAINTENANCE_ENABLED && !recoverySupabaseCircuitOpen()) {
              try {
                const result = await runExpiredHoldRebook(env);
                console.info("schedule miss rebook", JSON.stringify(result));
                // #4038: every schedule mutation that moves scheduled_post_date
                // must dirty Home V6 so Past Due / future stamps stay in sync.
                const dirtyIds = scheduleMissCommittedIds(result);
                if (dirtyIds.length) {
                  // 1151: Make/Python still read Airtable due+status — mirror MAE
                  // through the audited worker.js schedule-writer surface.
                  const tipMap = new Map();
                  try {
                    const rows = await adminHoldSupabaseRest(
                      env,
                      "platform_outputs?airtable_record_id=in.("
                        + dirtyIds.map((id) => encodeURIComponent(id)).join(",")
                        + ")&select=airtable_record_id,platform_output_type,publish_status",
                    );
                    for (const row of Array.isArray(rows) ? rows : []) {
                      tipMap.set(row.airtable_record_id, row);
                    }
                  } catch { /* tip shape optional for gallery vs video status */ }
                  const synced = [];
                  for (const target of scheduleMissAirtableSyncTargets(result)) {
                    const tip = tipMap.get(target.id) || {};
                    const fields = scheduleMissAirtableSyncFields({
                      scheduled_for: target.scheduled_for,
                      platform_output_type: tip.platform_output_type,
                      publish_status: tip.publish_status,
                    });
                    try {
                      await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, target.id, {
                        method: "PATCH",
                        body: JSON.stringify({ fields, typecast: true }),
                      });
                      synced.push(target.id);
                    } catch {
                      // Ghost Airtable ids must not roll back the Supabase reservation.
                    }
                  }
                  console.info("schedule miss Airtable sync", JSON.stringify({ synced }));
                  await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
                    records: dirtyIds.map((id) => ({ id })),
                  });
                  console.info("schedule miss Home dirty", JSON.stringify({ dirtyIds, kind: result?.kind || null }));
                }
              } catch {
                console.warn("schedule miss rebook unavailable");
              }
            }
            try {
              const result = await runStagedGalleryRecovery(env);
              console.info("3159 staged gallery", JSON.stringify(result));
              await recordGalleryHealth(env.STUDIO_MEDIA, result, galleryObservedAt)
                .catch(() => console.warn("3096 gallery health write unavailable"));
            } catch {
              console.warn("3159 staged gallery unavailable");
              await recordGalleryHealth(env.STUDIO_MEDIA, { status: "unavailable" }, galleryObservedAt).catch(() => {});
            }
          })());
        }
        // #3096: poll exact recent saved provider IDs every minute; preserve
        // the five-minute historical fallback and one immutable minute budget.
        if (!recoverySupabaseCircuitOpen()) {
          ctx.waitUntil(studioPublicationRecoveryCron(env, { stagedPublicReceipts: true, accelerated:true, recentOnly:collectorMinute % 5 !== 4 })
            .then(async result=>{
              console.info("3159 staged public receipt reconciliation",JSON.stringify(result));
              if(result.status!=="verified_public_reconciled"||recoverySupabaseCircuitOpen())return;
              // Only a verified canonical commit triggers a fresh projection.
              // Existing Home generation protection/leases remain authoritative.
              const refreshes=await Promise.allSettled([
                refreshStudioProfilesOverviewSnapshot(env,null),
                (async()=>{
                  const rows=await dashboardActiveProfiles(env,{activeOnly:true,limit:100});
                  if(!Array.isArray(rows)||!rows.length||rows.length>20)throw Error("profile_scope_unavailable");
                  const profiles=rows.map(p=>{const m=mapDashboardProfile(p);return {id:m.id,name:m.city_label||m.name,theme:m.theme,timezone:m.timezone};});
                  return refreshDashboardCache(env,profiles,{force:true});
                })(),
              ]);
              console.info("3096 publication completion refresh",JSON.stringify({output:result.output,overview:refreshes[0].status,dashboard:refreshes[1].status}));
            })
            .catch(()=>console.warn("3159 staged public receipt reconciliation unavailable")));
        }
        // Stage 2: restore only bounded non-publishing maintenance. Spread
        // metadata repair, render admission and read-only QA across separate
        // minute slots; retain the existing single Remotion slot and broker.
        if (collectorMinute % 5 === 1) {
          ctx.waitUntil((async()=>{
            if(env.STUDIO_3159_GALLERY_DISABLED==="true")return;
            const result=await runNycGalleryScheduleRepair(env,{horizonDays:await nycGalleryScheduleHorizonDays(env)});
            console.info("3159 exact NYC MAE repair",JSON.stringify(result));
          })().catch(()=>console.warn("3159 exact NYC MAE repair deferred; no replay")));
          ctx.waitUntil(sweepR4TypedMetadataRecovery(env, { limit: 2 })
            .then(result => console.info("3159 staged R4 metadata", JSON.stringify(result)))
            .catch(error => console.warn("3159 staged R4 metadata unavailable", String(error?.message || error))));
        }
        if (env.STUDIO_CONCURRENT_RENDER_TRIAL !== "true" && collectorMinute % 5 === 3 && r4CronAdmissionAllowed({
          writeSource: studioWriteSource(env),
          supabaseConfigured: studioSupabaseConfigured(env),
          airtableCooldownMs: airtableCooldownWaitMs(),
          failFastMs: AIRTABLE_SLOT_FAIL_FAST_MS,
        })) {
          ctx.waitUntil(studioAdmitRenderQueue(env, { limit: 80 })
            .then(result => console.info("3159 staged R4 admission", JSON.stringify({
              admitted: result?.admitted === true, reason: result?.reason || null
            })))
            .catch(error => console.warn("3159 staged R4 admission unavailable", String(error?.message || error))));
        }
        if (collectorMinute % 5 === 4) {
          ctx.waitUntil((async () => {
            // Caption-only completion is part of the existing nonpublishing
            // metadata/QA lane; keep the original approval mutex and circuit.
            if (env.STUDIO_4632_CAPTION_RECOVERY_DISABLED !== "true" && env.STUDIO_MEDIA &&
                !windowsOutageState().active && !windowsOutageProductionPaused() &&
                !recoverySupabaseCircuitOpen() && studioWriteSource(env)==="supabase" &&
                Number.isFinite(scheduledAt) && scheduledAt<=Date.now() && Date.now()-scheduledAt<60000) {
              try {
                const repaired=await recoverCompletedCaptions({
                  read:(path,options)=>adminHoldSupabaseRest(env,path,options),
                  withLock:(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
                  limit:4,
                });
                console.info("4632 completed caption recovery",JSON.stringify(repaired));
              }catch(error){console.warn("4632 caption recovery unavailable",String(error?.message||error).slice(0,160));}
            }
            // No exact-canary repair callback in this recovery phase.
            if (env.QUALITY_FACTORY_HANDOFF_CRON_DISABLED !== "true") {
              await runQualityFactoryHandoffCron({
                activityBucket:env.STUDIO_MEDIA,
                read: path => adminHoldSupabaseRest(env, path),
                readPreview: (key,size) => readQualityFactoryPreview(env.STUDIO_MEDIA,key,size),
                minute: guardedQualityFactoryHandoffMinute(collectorMinute),
                limit: 4,
                logger: receipt => console.info("3159 staged Quality handoff", JSON.stringify(receipt)),
              });
            }
            if (!fastQuality) await sweepSchedulingApprovalPreflight(env, { limit: 2 });
          })().catch(error => console.warn("3159 staged technical QA unavailable", String(error?.message || error))));
        }
      }
      // #3159 normal capacity batch 1: lift maintenance-only cadence limits,
      // without changing the initial publisher, TikTok or historical MAE owners.
      const fastMaintenance = !windowsOutageState().active && env.STUDIO_NORMAL_CAPACITY_MAINTENANCE_DISABLED !== "true" && !!env.STUDIO_MEDIA;
      const capacityHealthy = () => !windowsOutageState().active && !windowsOutageProductionPaused()
        && studioWriteSource(env)==="supabase" && studioPhase6WriteSource(env)==="supabase"
        && studioSupabaseConfigured(env) && !recoverySupabaseCircuitOpen();
      // #4056: existing finish retries never reached the legacy publisher below.
      // Exact saved-session endpoint and canonical claim; no generic FBS3 pulse.
      if (env.STUDIO_MEDIA && savedFinishTick({cron:collectorCron,scheduledMs:scheduledAt,nowMs:Date.now(),
          healthy:capacityHealthy(),disabled:env.STUDIO_FB_SAVED_FINISH_DISABLED==="true"})) {
        ctx.waitUntil(runNormalCapacityMaintenance(env.STUDIO_MEDIA,"facebook-saved-finish",async()=>{
          const result=await runSavedFacebookFinishCron({
            read:path=>adminHoldSupabaseRest(env,path),healthy:capacityHealthy,
            outageBlock:windowsOutagePublishBlock,
            pulse:async(mode,id)=>{
              const {response,payload}=await item4PulsePipelineStage(env,"fbs3_saved_finish",
                {output_record_id:id,extra:{mode}},"FBS3");
              return {status:response.ok?payload?.status||"unconfirmed":"runner_unavailable",
                reason:payload?.details?.run?.reason||null};
            },
          });
          await env.STUDIO_MEDIA.put(SAVED_FINISH_HEARTBEAT,JSON.stringify({
            version:1,checked_at:new Date().toISOString(),scheduled_at:new Date(scheduledAt).toISOString(),...result,
          }),{httpMetadata:{contentType:"application/json"}});
          return result;
        },{healthy:capacityHealthy}).then(result=>console.info("4056_SAVED_FINISH_CRON",JSON.stringify(result)))
          .catch(()=>console.warn("4056_SAVED_FINISH_CRON unavailable; no replay")));
      }
      // #4208: the guarded scheduler returns before the legacy AZ sweep.
      // Restore only the exact, explicit-mode upload continuation, never the
      // broad legacy publisher. Existing staged dispatch owns provider calls.
      if (collectorCron === "* * * * *" && fastMaintenance && capacityHealthy()
          && Number.isFinite(scheduledAt) && scheduledAt <= Date.now() && Date.now() - scheduledAt < 60000) {
        ctx.waitUntil(runNormalCapacityMaintenance(env.STUDIO_MEDIA, "finished-video",
          () => resumeAzFinishedVideoRequests(env, ctx, { guarded: true, scheduledTime: scheduledAt }),
          { healthy: capacityHealthy })
          .then(result => console.info("4208_FINISHED_VIDEO_RESUME", JSON.stringify(result)))
          .catch(error => console.warn("4208_FINISHED_VIDEO_RESUME deferred", String(error?.message || error))));
      }
      // #4286: the old reservation Quality Agent is below the guarded return.
      // Published-owner ledger-only reconciliation; no provider or output writes.
      if (collectorCron === "* * * * *" && fastMaintenance && capacityHealthy()
          && env.STUDIO_PUBLISHED_RESERVATION_RECOVERY_DISABLED !== "true"
          && Number.isFinite(scheduledAt) && scheduledAt <= Date.now() && Date.now() - scheduledAt < 60000) {
        ctx.waitUntil(runNormalCapacityMaintenance(env.STUDIO_MEDIA, "published-reservation-recovery",
          () => runPublishedReservationRecovery(env,{scheduledMs:scheduledAt,healthy:capacityHealthy}),
          {healthy:capacityHealthy})
          .then(result=>console.info("4286_PUBLISHED_RESERVATION_RECOVERY",JSON.stringify(result)))
          .catch(()=>console.warn("4286_PUBLISHED_RESERVATION_RECOVERY deferred")));
      }
      // #3159 preventive readiness inventory: independent of historical recovery.
      if(env.STUDIO_MEDIA&&preDueTick({cron:collectorCron,scheduledMs:scheduledAt,nowMs:Date.now(),
          healthy:capacityHealthy(),disabled:env.STUDIO_PREDUE_READINESS_DISABLED==="true"})){
        ctx.waitUntil(runNormalCapacityMaintenance(env.STUDIO_MEDIA,"predue",async()=>{
          const args={read:path=>adminHoldSupabaseRest(env,path),bucket:env.STUDIO_MEDIA,healthy:capacityHealthy};
          let qualification;
          try{qualification=await runQualificationWatchdog(args);}catch{qualification={status:"unavailable",alert:true,reason:"watchdog_failed"};}
          if(qualification.alert)console.warn("3159_QUALIFICATION_HEARTBEAT",JSON.stringify(qualification));
          const readiness=await runPreDueReadiness({...args,deltaCache:makeDashboardRowCache(env,"predue")});
          // #4038: schedule-only weed + live stamp hygiene before clock repair.
          // Still no provider storm (no FBS3/yt0/TTD pulse) from this lease.
          let weed={status:"skipped"};
          let hygiene={status:"skipped"};
          try{
            weed=await runLegacyReadiness(env.STUDIO_MEDIA,scheduledAt,readiness,capacityHealthy,
              scoped=>runPreDueWeedRepair(env,{readiness:scoped,healthy:capacityHealthy}));
            const weedDirty=preDueWeedCommittedIds(weed);
            if(weedDirty.length){
              await notifyStudioProfileSummary(env,env.AIRTABLE_OUTPUT_TABLE_ID,"PATCH",{
                records:weedDirty.map((id)=>({id})),
              });
              console.info("4038 predue weed Home dirty",JSON.stringify({
                dirtyIds:weedDirty,
                weeds:weed.weeds||0,
                repaired:Array.isArray(weed.repaired)?weed.repaired.length:weedDirty.length,
              }));
            }
          }catch{weed={status:"unavailable",reason:"predue_weed_failed"};}
          try{
            hygiene=await runPreDueStampHygiene(env,{healthy:capacityHealthy});
            const hygieneDirty=preDueHygieneCommittedIds(hygiene);
            if(hygieneDirty.length){
              await notifyStudioProfileSummary(env,env.AIRTABLE_OUTPUT_TABLE_ID,"PATCH",{
                records:hygieneDirty.map((id)=>({id})),
              });
              console.info("4038 predue hygiene Home dirty",JSON.stringify({
                dirtyIds:hygieneDirty,
                repaired:Array.isArray(hygiene.repaired)?hygiene.repaired.length:hygieneDirty.length,
              }));
            }
          }catch{hygiene={status:"unavailable",reason:"predue_hygiene_failed"};}
          // #5787 definite old Story create auth denial, future original slot only.
          // Bounded read-only provider authentication; no provider create/publish.
          if(Math.floor(scheduledAt/60000)%5===0){
            let repairedStoryAuth={status:"story_auth_inventory_or_execution_unavailable",repaired:[],blocked:[]};
            try{
              repairedStoryAuth=await runPreDueStoryAuthRepair(env,{healthy:capacityHealthy,
                readSettings:(names,profile)=>studioActivePipelineSettings(env,names,profile,{requireSupabase:true})});
              const dirtyStoryAuth=repairedStoryAuth.repaired.map(item=>item.output_record_id);
              if(dirtyStoryAuth.length)await notifyStudioProfileSummary(env,env.AIRTABLE_OUTPUT_TABLE_ID,"PATCH",{
                records:dirtyStoryAuth.map(id=>({id})),
              });
              if(dirtyStoryAuth.length||repairedStoryAuth.blocked.length)
                console.info("5787 predue Story auth recovery",JSON.stringify(repairedStoryAuth));
            }catch{console.warn("5787 predue Story auth recovery deferred");}
            // Durable exact gate verdict using existing scan result only.
            await recordStoryAuthSweep(env.STUDIO_MEDIA,repairedStoryAuth).catch(()=>false);
          }
          // #4038: clock-only 2h risks sync/rebook (schedule-only); other risks desk-ticket.
          // Still forbids provider dispatch / fresh-video publish / outage MAE from this lease.
          let rebook={status:"skipped"};
          try{
            rebook=await runPreDueClockRebook(env,{readiness,healthy:capacityHealthy});
            const dirtyIds=preDueCommittedIds(rebook);
            if(dirtyIds.length){
              await notifyStudioProfileSummary(env,env.AIRTABLE_OUTPUT_TABLE_ID,"PATCH",{
                records:dirtyIds.map((id)=>({id})),
              });
              console.info("4038 predue clock Home dirty",JSON.stringify({
                dirtyIds,
                action:rebook.action,
                kind:rebook.kind,
                syncs:rebook.syncs||0,
                rebooks:rebook.rebooks||0,
                scrubs:rebook.scrubs||0,
                repaired:Array.isArray(rebook.repaired)?rebook.repaired.length:dirtyIds.length,
              }));
            }
          }catch{rebook={status:"unavailable",reason:"predue_rebook_failed"};}
          // Same lease; one extra narrow scalar read, no provider writes.
          let crossing;
          try{crossing=await runPreDueCrossingEvidence(args);}catch{crossing={status:"unavailable",reason:"crossing_read_failed"};}
          // #4038: classify unresolved crossings into root-cause classes + desk.
          let crossingClassify={status:"skipped"};
          try{
            crossingClassify=await runPreDueCrossingClassify(env,crossing);
            if(crossingClassify.ticketed?.length){
              console.info("4038_PREDUE_CROSSING_CLASSIFY",JSON.stringify(crossingClassify));
            }
          }catch{crossingClassify={status:"unavailable",reason:"crossing_classify_failed"};}
          return {...readiness,crossing,crossingClassify,qualification,weed,hygiene,rebook};
        },{healthy:capacityHealthy}).then(async result=>{
          if(Math.floor(scheduledAt/60000)%5===0&&result?.status!=="returned")
            await recordStoryAuthSweep(env.STUDIO_MEDIA,{status:result?.status||"predue_maintenance_unavailable"}).catch(()=>false);
          const {items: _items, ...loggable} = result || {};
          console.info("3159_PREDUE_READINESS",JSON.stringify({
            ...loggable,
            item_count: Array.isArray(_items) ? _items.length : 0,
            weed: result?.weed || null,
            rebook: result?.rebook || null,
            crossingClassify: result?.crossingClassify || null,
          }));
        })
          .catch(async()=>{
            if(Math.floor(scheduledAt/60000)%5===0)
              await recordStoryAuthSweep(env.STUDIO_MEDIA,{status:"predue_maintenance_failed"}).catch(()=>false);
            console.warn("3159_PREDUE_READINESS unavailable");
          }));
      }else if(env.STUDIO_MEDIA&&collectorCron==="* * * * *"&&Math.floor(scheduledAt/60000)%5===0){
        ctx.waitUntil(recordStoryAuthSweep(env.STUDIO_MEDIA,{status:"predue_slot_not_admitted"}).catch(()=>false));
      }
      const qualityLanes = normalCapacityQualityPlan({
        cron: collectorCron, scheduledMs: scheduledAt, active: windowsOutageState().active,
        paused: windowsOutageProductionPaused(), canonical: studioWriteSource(env)==="supabase" && studioPhase6WriteSource(env)==="supabase" && studioSupabaseConfigured(env),
        circuitOpen: recoverySupabaseCircuitOpen(), disabled: !fastQuality,
      });
      for(const lane of qualityLanes){
        ctx.waitUntil(runNormalCapacityMaintenance(env.STUDIO_MEDIA,lane,async()=>{
          if(lane==="quality"){
            // Read the durable Home generation and investigate any suspicious
            // profile zero under the existing scheduled Quality lease. This
            // read-only check never mutates publishing, approval or snapshots.
            const homeInventory=await runHomeInventoryQualityAudit(env);
            console.info("QA-HOME-PROFILE-ZERO scheduled",JSON.stringify(homeInventory));
            await recordScheduledHomeInventoryAudit(env.STUDIO_MEDIA,homeInventory,scheduledAt)
              .catch(()=>console.warn("QA-HOME-PROFILE-ZERO scheduled evidence unavailable"));
            // Existing one-shot exact parent/plan/ownership and held-output
            // recovery. Never make an approval or provider operation here.
            if(env.QUALITY_FACTORY_HANDOFF_CRON_DISABLED==="true")return {status:"disabled"};
            // The guarded scheduler returns before the legacy QA cron.
            // Inspect one settled claim on this SAME quality lease before
            // existing Becky/fanout recovery; no second competing owner.
            if(renderClaimQaHealthy()){
              const receipt=await inspectNextSettledRender({
                read:path=>adminHoldSupabaseRest(env,path),
                readPreview:(key,size)=>readQualityFactoryPreview(env.STUDIO_MEDIA,key,size),
                ...renderClaimQaOptions,
              });
              console.info("QA_CONCURRENT_RENDER_4403",JSON.stringify(receipt));
              await runPhotoPostReviewPass({rest:(p,o)=>adminHoldSupabaseRest(env,p,o),receipt,scheduledAt,healthy:renderClaimQaHealthy});
            }
            const result=await studioRecoverEmptyPlatformOutputCron(env,ctx);
            // The guarded return bypasses the legacy reservation Quality sweep.
            // Reuse its exact fenced recovery on this SAME Quality lease;
            // at most two quarantined lanes, with no ordinary drift scan.
            if(capacityHealthy()&&scheduleReservationAuthorityEnabled(env)){
              try{
                const reservationRecovery=await studioScheduleReservationQualitySweep(env,{limit:100,quarantineOnly:true,healthy:capacityHealthy});
                if(reservationRecovery?.attempted)console.info("4874_GUARDED_RESERVATION_RECOVERY",JSON.stringify(reservationRecovery));
              }catch{console.warn("4874_GUARDED_RESERVATION_RECOVERY unavailable");}
            }
            return {status:result?.status||null,skipped:result?.skipped||null,verified:result?.verified===true};
          }
          // Technical-only receipt; the adapter retains CAS, media, and
          // human-approval gates. No schedule or publication authority.
          return sweepSchedulingApprovalPreflight(env,{limit:8});
        },{healthy:capacityHealthy}).then(result=>console.info("3159_NORMAL_CAPACITY_QUALITY",JSON.stringify({lane,...result})))
          .catch(()=>console.warn("3159_NORMAL_CAPACITY_QUALITY deferred",lane)));
      }
      const normalMaintenance = normalCapacityMaintenancePlan({
        cron: collectorCron, scheduledMs: scheduledAt, active: windowsOutageState().active,
        paused: windowsOutageProductionPaused(), canonical: studioWriteSource(env)==="supabase" && studioPhase6WriteSource(env)==="supabase" && studioSupabaseConfigured(env),
        circuitOpen: recoverySupabaseCircuitOpen(), disabled: !fastMaintenance,
      });
      for(const lane of normalMaintenance){
        ctx.waitUntil(runNormalCapacityMaintenance(env.STUDIO_MEDIA,lane.lane,async()=>{
          if(lane.lane==="ideas"){
            const result=await runStudioAutonomousProduce(null,env,{permissions:{tenant_admin:true}},ctx,{scheduled:true,cron:collectorCron,cronMinute:collectorMinute,resume_only:!lane.refill});
            return {status:result?.status||null,skipped:result?.skipped||null,refill:lane.refill};
          }
          if(lane.lane==="assets"){
            const transfer=await item4HealPendingVibeMasterTransfer(env);
            if(!capacityHealthy())return {transfer_attempted:transfer?.attempted===true,deferred:"circuit"};
            const crop=await item4DrainAllPendingWork(env,{maxMs:20000});
            return {transfer_attempted:transfer?.attempted===true,requests:crop?.request_ids?.length||0,drained:crop?.drained?.length||0,deferred:crop?.deferred?.length||0};
          }
          const listen=await autoListenOpenPhotoIdeas(env,{limit:10,initializeOnly:true});
          if(!capacityHealthy())return {listened:listen?.evaluated||0,deferred:"circuit"};
          const matches=await runWaitingIdeaPhotoMatches(env,{limit:10});
          return {listened:listen?.evaluated||0,matched:matches?.evaluated||0,ready:matches?.ready||0};
        },{healthy:capacityHealthy}).then(result=>console.info("3159_NORMAL_CAPACITY_MAINTENANCE",JSON.stringify({lane:lane.lane,...result})))
        .catch(()=>console.warn("3159_NORMAL_CAPACITY_MAINTENANCE deferred",lane.lane)));
      }
      // #6091: durable native housekeeping evidence on the active guarded path.
      // No legacy name-based release, Drive access, or Supabase work here.
      if (env.STUDIO_MEDIA && fastMaintenance && capacityHealthy() &&
          efficiencyTick({cron:collectorCron,scheduledMs:scheduledAt})) {
        ctx.waitUntil(runNormalCapacityMaintenance(env.STUDIO_MEDIA,"efficiency",()=>runGuardedEfficiencyAgent({
          bucket:env.STUDIO_MEDIA,scheduledMs:scheduledAt,
          observeNative:()=>runRenderHousekeepingEvidence({readHealth:async()=>{
            const response=await fetch("https://render.chicagoshining.com/health",{method:"GET",redirect:"error",signal:AbortSignal.timeout(10000)});
            if(!response.ok)throw Error("renderer_health_unavailable");
            return await response.json();
          }}),
        }),{healthy:capacityHealthy}).then(result=>console.info("EFFICIENCY_AGENT_6091_GUARDED",JSON.stringify(result)))
          .catch(()=>console.warn("EFFICIENCY_AGENT_6091_GUARDED unavailable")));
      }
      if (env.STUDIO_MEDIA && fastQuality && capacityHealthy() &&
          env.QUALITY_FACTORY_HANDOFF_CRON_DISABLED!=="true" &&
          efficiencyTick({cron:collectorCron,scheduledMs:scheduledAt,offset:2})) {
        ctx.waitUntil(runNormalCapacityMaintenance(env.STUDIO_MEDIA,"efficiency-judy",()=>verifyEfficiencyAgentReceipt({
          bucket:env.STUDIO_MEDIA,scheduledMs:scheduledAt,
        }),{healthy:capacityHealthy}).then(result=>console.info("EFFICIENCY_JUDY_6091",JSON.stringify(result)))
          .catch(()=>console.warn("EFFICIENCY_JUDY_6091 unavailable")));
      }
      // Stage 4 restores only these bounded normal maintenance owners on the
      // saved five-minute/daily triggers. The legacy light/heavy publisher
      // branch below remains unreachable while the incident watermark is null.
      const maintenance = windowsOutageMaintenancePlan(collectorCron, scheduledAt);
      if (maintenance && !windowsOutageProductionPaused() && studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)) {
        ctx.waitUntil((async () => {
          const summary = { cadence: maintenance, tasks: {} };
          const task = async (name, fn) => {
            try {
              const result = await fn();
              summary.tasks[name] = { status: "returned", skipped: typeof result?.skipped === "string" ? result.skipped.slice(0, 100) : null,
                count: Array.isArray(result) ? result.length : null };
            } catch { summary.tasks[name] = { status: "unavailable" }; }
          };
          if (maintenance === "daily") {
            await task("i1_daily", () => runStudioDailyIdeas(null, env, { permissions: { tenant_admin: true } }, ctx, { scheduled: true, cron: collectorCron }));
          } else if (maintenance === "hourly") {
            if (!fastMaintenance) await task("idea_refill", () => runStudioAutonomousProduce(null, env, { permissions: { tenant_admin: true } }, ctx, { scheduled: true, cron: collectorCron, cronMinute: collectorMinute, resume_only: false }));
            await task("insights", () => studioSweepPublishedInsights(env, { limit: 4 }));
          } else if (maintenance === "assets") {
            if (!fastMaintenance) await task("asset_transfer", () => item4HealPendingVibeMasterTransfer(env));
            if (!fastMaintenance) await task("asset_crops", () => item4DrainAllPendingWork(env, { maxMs: 10000 }));
            if (!fastMaintenance) await task("idea_listen", () => autoListenOpenPhotoIdeas(env, { limit: 2 }));
            if (!fastMaintenance) await task("idea_matching", () => runWaitingIdeaPhotoMatches(env, { limit: 2 }));
          } else if (maintenance === "receipts") {
            await task("existing_tiktok_drafts", () => studioReconcileTiktokProcessing(env, { limit: 2, deferEmail: true }));
            if (!windowsOutageState().active) {
              await task("confirmed_tiktok_inbox_email", async () => {
                const results = await studioReconcileTiktokDrafts(env, { limit: 4, guardedEmailOnly: true });
                console.info("3159 guarded TikTok inbox email", JSON.stringify(results));
                return results;
              });
            }
            await task("existing_youtube_uploads", () => studioReconcileYoutubeUploadProcessing(env, { limit: 2 }));
            if (!fastMaintenance) await task("idea_resume", () => runStudioAutonomousProduce(null, env, { permissions: { tenant_admin: true } }, ctx, { scheduled: true, cron: collectorCron, cronMinute: collectorMinute, resume_only: true }));
          }
          if (maintenance !== "daily") {
            await task("outage_mae_rebooking", async () => {
              const result = await runOutageMaeRebookCron(env,{horizonDays:await nycGalleryScheduleHorizonDays(env),profileWaveEnabled:MAE_PROFILE_WAVE_RELEASE.enabled});
              console.info("3159 outage MAE",JSON.stringify({...result,profile_wave_release_marker:MAE_PROFILE_WAVE_RELEASE.marker}));
              return result;
            });
          }
          console.info("3159 staged maintenance", JSON.stringify(summary));
        })());
      }
      return;
    }
    // #2853: verified independent Supabase production recovery. The minute
    // owner is disjoint from the shared light/heavy sweep, including cooldown.
    // Keep the existing bounded Runner/governor path; no publishing dispatch.
    const independentProduceWatchdog = studioPhase6WriteSource(env) === "supabase"
      && studioSupabaseConfigured(env)
      && env.STUDIO_PRODUCE_WATCHDOG_INDEPENDENT_ENABLED !== "false";
    if (independentProduceWatchdog && collectorCron === "* * * * *" && collectorMinute % 5 === 2) {
      ctx.waitUntil(resumeStaleStudioProductionJobs(env, {
        maxCandidates: 25,
        scheduledTime: Number.isFinite(scheduledAt) && scheduledAt > 1e12 ? scheduledAt : Date.now(),
      }).then(pulses => console.info("Independent production watchdog", JSON.stringify(pulses)))
        .catch(error => console.warn("Independent production watchdog unavailable", String(error?.message || error))));
    }
    // #2853: Proactive, read-only 5-minute Quality Agent check of at most
    // four recent production plans and their platform output identities.
    // Existing zero-output recovery runs independently below. This probe
    // is read-only by default; separately enabled exact canary may rebuild media
    // but never approves, schedules, releases holds or calls a provider.
    if (shouldRunQualityFactoryHandoffCron({
      cron: collectorCron,minute:collectorMinute,
      source: studioWriteSource(env),
      configured: studioSupabaseConfigured(env),
      disabled: env.QUALITY_FACTORY_HANDOFF_CRON_DISABLED==="true",
    })) {
      ctx.waitUntil(runQualityFactoryHandoffCron({
        activityBucket:env.STUDIO_MEDIA,
        read: path=>adminHoldSupabaseRest(env,path),
        readPreview: (key,size) => readQualityFactoryPreview(env.STUDIO_MEDIA,key,size),
        limit:4,minute:collectorMinute,
        renderClaimQa: renderClaimQaHealthy() ? renderClaimQaOptions : null,
        canaryRecordId: env.QUALITY_FACTORY_HANDOFF_REPAIR_CANARY_RECORD_ID || null,
        repair: report=>recoverNativeReviewWithRebuild(env,report),
        logger: receipt=>console.info("QA_FACTORY_HANDOFF_E2E_2846",
          JSON.stringify(receipt)),
      }).catch(error=>console.warn("QA_FACTORY_HANDOFF_E2E_UNAVAILABLE",
        String(error?.message||error).slice(0,200))));
    }
    // #3498: bounded read-only lifecycle telemetry, no deletion authority.
    // Stagger from the five-minute handoff probe; existing production and
    // publishing queues remain independent.
    if (shouldRunArtifactLifecycleCensus({
      cron:collectorCron, minute:collectorMinute,
      source:studioWriteSource(env), configured:studioSupabaseConfigured(env),
      disabled:env.QUALITY_ARTIFACT_CENSUS_DISABLED==="true",
    })) {
      ctx.waitUntil(runArtifactLifecycleCensus({
        read:path=>adminHoldSupabaseRest(env,path),
        logger:receipt=>console.info("QA_ARTIFACT_LIFECYCLE_3498",JSON.stringify(receipt)),
      }).catch(()=>console.warn("QA_ARTIFACT_LIFECYCLE_3498_UNAVAILABLE")));
      ctx.waitUntil(runPrivateFrameEvidenceCensus({
        read:path=>adminHoldSupabaseRest(env,path),
        logger:receipt=>console.info("QA_A3_PRIVATE_EVIDENCE_3498",JSON.stringify(receipt)),
      }).catch(()=>console.warn("QA_A3_PRIVATE_EVIDENCE_3498_UNAVAILABLE")));
      // Hourly backlog and renderer evidence, separate from the 15-minute
      // new-producer census. No provider mutation from this listener.
      if(collectorMinute===11){
        ctx.waitUntil(runSharedPreviewEvidenceCensus({
          read:path=>adminHoldSupabaseRest(env,path),
          logger:receipt=>console.info("QA_SHARED_PREVIEW_3498",JSON.stringify(receipt)),
        }).catch(()=>console.warn("QA_SHARED_PREVIEW_3498_UNAVAILABLE")));
        ctx.waitUntil(runHistoricalDerivativeReconciliation({
          read:path=>adminHoldSupabaseRest(env,path),
          logger:receipt=>console.info("QA_HISTORICAL_DERIVATIVE_3498",JSON.stringify(receipt)),
        }).catch(()=>console.warn("QA_HISTORICAL_DERIVATIVE_3498_UNAVAILABLE")));
        ctx.waitUntil(runRenderHousekeepingEvidence({
          readHealth:async()=>{
            const res=await fetch("https://render.chicagoshining.com/health",{method:"GET",redirect:"error",signal:AbortSignal.timeout(10000)});
            if(!res.ok)throw Error("renderer_health_unavailable");
            return await res.json();
          },
          logger:receipt=>console.info("QA_RENDER_HOUSEKEEPING_3498",JSON.stringify(receipt)),
        }).catch(()=>console.warn("QA_RENDER_HOUSEKEEPING_3498_UNAVAILABLE")));
      }
    }
    // #2618: Old R3 records can have a complete render package in the JSON bag
    // while R4's typed filename/frame selectors are null. Recover only exact
    // unheld, pre-render, no-provider-attempt rows with a verified parent.
    // This one-minute listener is independent of R4 admission and NEVER starts
    // a render, approves, schedules, clears a hold, or publishes.
    if (collectorCron === "* * * * *" && studioWriteSource(env) === "supabase") {
      ctx.waitUntil(sweepR4TypedMetadataRecovery(env, { limit: 4 })
        .then(result => {
          if (result?.repaired || result?.races || result?.unavailable)
            console.info("R4_TYPED_METADATA_RECOVERY", JSON.stringify(result));
        })
        .catch(error => console.warn("R4_TYPED_METADATA_RECOVERY unavailable",
          error instanceof Error ? error.message : String(error))));
    }
    // Recover user-visible dead-end Production requests, across all profiles.
    // At most one confirmed zero-output plan per minute; seed only held rows.
    if (String(event?.cron || "").trim() === "* * * * *") {
      ctx.waitUntil(studioRecoverEmptyPlatformOutputCron(env,ctx)
        .then((result)=>{ if(result&&!result.skipped)console.info("empty-output fanout healed",result); })
        .catch((error)=>console.error("empty-output fanout recovery deferred",String(error?.message||error))));
    }
    // Issue #2593: one-shot exact production-output recovery for Content #2239.
    // Synchronous I3/I4 seed uses a no-publish/no-schedule hold. Independent
    // of the heavy maintenance cron and consumer browser activity.
    if (String(event?.cron || "").trim() === "* * * * *") {
      ctx.waitUntil(studioRecoverFreeSkylineFerryFanoutCron(env, ctx)
        .then((result) => {
          if (result && !result.skipped) console.info("issue2593 ferry held fanout", result);
        })
        .catch((error) => console.error("issue2593 ferry fanout failed closed", String(error?.message || error))));
    }
    // #2873 exact owner-authorized native sibling repair. This one-shot only
    // queues the normal durable producer AFTER its new capability is live.
    if (collectorCron === "* * * * *" && collectorMinute % 5 === 3
        && studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)
        && env.QUALITY_FACTORY_HANDOFF_CRON_DISABLED !== "true") {
      ctx.waitUntil(resumePilsenNativeCompanions({
        read:path=>adminHoldSupabaseRest(env,path),bucket:env.STUDIO_MEDIA,
        runnerReady:async()=>{
          const root=String(env.PIPELINE_RUNNER_URL||"").trim().replace(/\/+$/,"");
          if(!root)return false;
          try{
            const response=await fetch(root+"/health",{signal:AbortSignal.timeout(6000)});
            const h=await response.json();
            return response.ok && h.ok===true && h.studio_native_gallery_companion_2873===true && h.studio_native_gallery_distinct_recovery_2873===true
              && h.studio_write_source==="supabase" && h.supabase_pipeline_writes===true
              && h.workload_governor_enabled===true && h.recovery_read_only!==true;
          }catch{return false;}
        },
        resume:id=>enqueueStudioProductionJob(env,id,{resume:true}),
      }).then(result=>{if(!result.skipped)console.info("QA_NATIVE_GALLERY_COMPANIONS_2873",JSON.stringify(result));})
        .catch(()=>console.warn("QA_NATIVE_GALLERY_COMPANIONS_2873 unavailable")));
    }
    // #4522: exact held Miami galleries, only after the new Runner is live.
    if (collectorCron === "* * * * *" && collectorMinute % 5 === 4
        && studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)
        && env.QUALITY_FACTORY_HANDOFF_CRON_DISABLED !== "true") {
      ctx.waitUntil(resumeMiamiFanout4522({
        read:path=>adminHoldSupabaseRest(env,path),bucket:env.STUDIO_MEDIA,
        runnerReady:async()=>{
          const root=String(env.PIPELINE_RUNNER_URL||"").trim().replace(/\/+$/,"");
          if(!root)return false;
          try {
            const res=await fetch(root+"/health",{signal:AbortSignal.timeout(6000)}),h=await res.json();
            return res.ok&&h.ok===true&&h.studio_native_gallery_fanout_release_4522===true&&h.studio_write_source==="supabase"&&h.supabase_pipeline_writes===true&&h.workload_governor_enabled===true&&h.recovery_read_only!==true;
          }catch{return false;}
        },resume:id=>enqueueStudioProductionJob(env,id,{resume:true}),
      }).then(result=>{if(result.results?.length)console.info("QA_MIAMI_FANOUT_4522",JSON.stringify(result));})
        .catch(()=>console.warn("QA_MIAMI_FANOUT_4522 unavailable")));
    }
    // Issue #2593: after Runner music-view fix, resume only the already-
    // recovered C2239's exact, no-publish-held Studio Produce job once.
    if (String(event?.cron || "").trim() === "* * * * *") {
      ctx.waitUntil(studioResumeFreeSkylineHeldProduceCron(env)
        .then((result) => {
          if (result && !result.skipped) console.info("issue2593 ferry held production resume", result);
        })
        .catch((error) => console.error("issue2593 ferry production resume failed closed", String(error?.message || error))));
    }
    // Incident 2026-11-21: bounded, exact NYC I4 fanout recovery.
    // The recovered parents already exist; one request/one minute, never
    // schedule or publish, durable one-attempt R2 receipt per request.
    if (String(event?.cron || "").trim() === "* * * * *") {
      ctx.waitUntil(studioNyc20261121HandoffCron(env, ctx, Number(event?.scheduledTime) || Date.now())
        .then((outcome) => { if (outcome && !outcome.skipped) console.info("NYC handoff recovery", outcome); })
        .catch((error) => console.warn("NYC handoff exact recovery unavailable; no status assumed", String(error?.message || error))));
    }
    // One bounded listener on the EXISTING minute cron. Independent deployment
    // flags govern verification and status correction; no publisher is called.
    if (String(event?.cron || "").trim() === "* * * * *" &&
        env.PUBLICATION_RECONCILIATION_SCAN_ENABLED === "true" &&
        airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS) {
      ctx.waitUntil(studioPublicationRecoveryCron(env)
        .then(result => console.info("Publication reconciliation",result))
        .catch(() => console.warn("Publication reconciliation unavailable; no success assumed")));
    }
    // Dedicated one-minute Factory recovery and Ready-to-produce dispatch.
    // Do not run the expensive Studio light/heavy cron sweep for these ticks.
    // Both paths retain their own bounded, per-profile concurrency controls.
    if (String(event?.cron || "").trim() === "* * * * *") {
      // Start both bounded jobs independently. Factory batch recovery can run
      // for minutes under load; awaiting it first starves every Ready draft.
      // Cloudflare tracks both promises, and a failure in either must not
      // suppress the other.
      // Reconcile upload-complete Vibe masters that reached compression Ready
      // but never acquired their canonical Google Drive source. Independent
      // of the more expensive cron and of the operator's open browser tab.
      ctx.waitUntil(item4HealPendingVibeMasterTransfer(env).catch((error) => {
        console.warn("Vibe master-transfer recovery deferred", String(error?.message || error));
      }));
      ctx.waitUntil((async () => {
        try {
          const outcome = await studioReadyProductionCronResume(env, ctx);
          if (outcome?.claimed || outcome?.enqueued) {
            console.info("Ready-to-produce one-minute dispatch", {
              discovered: outcome.discovered,
              enqueued: outcome.enqueued,
              claimed: outcome.claimed,
              results: outcome.results,
            });
          }
        } catch (error) {
          console.warn("Ready-to-produce one-minute dispatch failed", error);
        }
      })());
      ctx.waitUntil((async () => {
        // Factory recovery must still run while Airtable is cooling. Skipping the
        // whole tick parked Miami's 6 accepted children after the first 20s drain
        // (3 approved / 57 pending). Individual Airtable calls fail-fast inside.
        const cooling = airtableCooldownWaitMs();
        if (cooling > AIRTABLE_SLOT_FAIL_FAST_MS) {
          console.warn("Factory one-minute cron continuing through Airtable cooldown", { waitMs: cooling });
        }
        try {
          await factoryBatchCronResume(env, ctx);
        } catch (error) {
          console.warn("Factory one-minute recovery failed", error);
        }
      })());
      // The separate light cron can be skipped under heavy queue/cooldown
      // pressure. Keep a low-cost listener on the reliable minute cadence:
      // it ONLY marks two legacy unscanned Ideas as Waiting; ranked library
      // matching and production remain guarded separate jobs.
      if (airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS) {
        ctx.waitUntil(autoListenOpenPhotoIdeas(env, { limit: 2, initializeOnly: true })
          .then((outcome) => console.info("Minute legacy Idea listener", outcome))
          .catch((error) => console.warn("Minute legacy Idea listener failed", error)));
      }
      return;
    }
    // Canonical Supabase publishing must not stop when an unrelated legacy
    // Airtable request enters cooldown. Run the fresh-only/at-most-once lane
    // independently, and never use Airtable as a fallback in Supabase mode.
    const supabaseFreshPublishing = studioWriteSource(env) === "supabase";
    if (supabaseFreshPublishing && studioSupabaseConfigured(env)) {
      ctx.waitUntil(studioReconcileApprovedPublishes(env, { limit: 8 })
        .then((results) => console.info("Supabase fresh-publish flow", JSON.stringify({
          inspected: results?.length || 0,
          fenced: (results || []).filter((r) => r?.fenced).length,
          blocked: (results || []).filter((r) => r?.skipped).length,
        })))
        .catch((error) => console.warn("Supabase fresh-publish flow failed closed", String(error?.message || error))));
    }
    // 2026-10-11 burn-kill: light ticks were still running ~25 platform reconciles
    // + heals every 5 minutes, colliding with Studio UI polls and Airtable 429
    // cooldowns (603 Worker hung-cancels in 3h). Light = publish/produce rescue
    // only. Heavy (UTC :00/:30) owns platform polls, heals, insights, ingest,
    // post-publish release. Skip the whole pass while Airtable is cooling down.
    // scheduledTime is the tick Cloudflare owed us. new Date() is whenever this
    // isolate actually started, which can already be past :00.
    const cronInstant = Number(event?.scheduledTime);
    const cadenceNow = Number.isFinite(cronInstant) && cronInstant > 1e12 ? new Date(cronInstant) : new Date();
    const cadence = studioCronAirtableCadence(cadenceNow, event?.cron || "");
    // #2574: never park pending SMV1 crops until the next :00/:30 heavy
    // maintenance sweep. Run the existing leased, bounded queue dispatcher
    // independently on each five-minute light tick. Heavy ticks retain their
    // existing drain, and the two paths do not overlap in one scheduled event.
    if (!cadence.heavy) {
      ctx.waitUntil(item4DrainAllPendingWork(env, { maxMs: 20000 })
        .then((result) => {
          if (result?.drained?.length) {
            console.info("item4 light-tick crop drain", JSON.stringify({
              requests: result.request_ids?.length || 0,
              drained: result.drained.length,
            }));
          }
        })
        .catch((error) => console.warn("item4 light-tick crop drain failed", error)));
    }
    // IDEA HARVEST SLA: do not put the hourly pull or photo-ready FIFO resume
    // behind Factory recovery, platform publishing, or Airtable cooldown checks.
    // Every five-minute tick owns one independent waitUntil; the autonomous
    // service retains its existing per-hour claim and in-flight guards.
    ctx.waitUntil((async () => {
      const atHour = cadence.heavy && Number(cadence.minute) === 0;
      if (atHour) {
        try {
          await studioHealPromotedOrphanIdeas(env, { limit: 100 });
        } catch (error) {
          console.warn("promoted orphan idea heal failed", String(error?.message || error));
        }
      }
      const outcome = await runStudioAutonomousProduce(null, env, { permissions: { tenant_admin: true } }, ctx, {
        scheduled: true,
        cron: event?.cron || "",
        cronMinute: cadence.minute,
        resume_only: !atHour,
      });
      console.info("Independent Idea pull", JSON.stringify({
        slot: outcome?.slot || null,
        skipped: outcome?.skipped || null,
        status: outcome?.status || null,
        at_hour: atHour,
      }));
    })().catch((error) => {
      console.warn("Independent Idea pull failed", String(error?.message || error));
    }));

    // Render admission must not wait for the multi-minute Factory and publish
    // maintenance chain. One bounded, independent admission on the five-minute
    // cron; never approvals, scheduling, or public publishing.
    if (env.STUDIO_CONCURRENT_RENDER_TRIAL !== "true" && r4CronAdmissionAllowed({
      writeSource: studioWriteSource(env),
      supabaseConfigured: studioSupabaseConfigured(env),
      airtableCooldownMs: airtableCooldownWaitMs(),
      failFastMs: AIRTABLE_SLOT_FAIL_FAST_MS,
    })) {
      ctx.waitUntil(studioAdmitRenderQueue(env, { limit: 80 })
        .then((result) => console.info("R4_QUEUE_ADMIT_INDEPENDENT", JSON.stringify({
          admitted: result?.admitted === true,
          reason: result?.reason || null,
          head: result?.head || null,
          runner_status: result?.started?.status || null,
          runner_reason: result?.started?.details?.run?.reason ||
            result?.started?.details?.reason || null,
          runner_message: String(result?.started?.message || "").slice(0, 220),
          skipped: (result?.skipped || []).map(x => ({ id: x.id, reason: x.reason })),
        })))
        .catch(error => console.warn("R4_QUEUE_ADMIT_INDEPENDENT failure",
          error instanceof Error ? error.message : String(error))));
    } else {
      console.warn("R4_QUEUE_ADMIT_INDEPENDENT airtable_cooldown");
    }
    // Independently prepare real finished media for the user's last approval
    // decision. Technical QA probes actual CDN bytes, stores only a readback
    // receipt, and never sets Approved, schedules, or publishes.
    ctx.waitUntil(sweepSchedulingApprovalPreflight(env, { limit: 4 })
      .then(result => console.info("SCHEDULING_APPROVAL_TECHNICAL_PREFLIGHT", JSON.stringify(result)))
      .catch(error => console.warn("SCHEDULING_APPROVAL_TECHNICAL_PREFLIGHT unavailable",
        error instanceof Error ? error.message : String(error))));

    // Legacy light/heavy backup only — guarded minute path owns Past Due arm
    // while WINDOWS_OUTAGE_GUARDED_SCHEDULER remains true (see 3159 block above).
    ctx.waitUntil(studioHealPastDueProactiveArm(env, { limit: 24 })
      .then(async (healed) => {
        if (!healed?.dirtyIds?.length) {
          if (healed?.matched || healed?.scanned) {
            console.info("Past Due proactive arm heal idle", JSON.stringify({
              scanned: healed.scanned, matched: healed.matched, failed: healed.failed?.length || 0,
            }));
          }
          return;
        }
        await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
          records: healed.dirtyIds.map((id) => ({ id })),
        });
        console.info("Past Due proactive arm heal", JSON.stringify(healed));
      })
      .catch((error) => console.warn("Past Due proactive arm heal unavailable", error)));

    // Production approval recovery must not sit behind dozens of unrelated
    // awaited publish/Factory jobs. Schedule one independent bounded sweep,
    // before the main cron workload, or stalled Submitted requests never move.
    // The two older inline heal calls below were removed: only one owner per
    // five-minute tick may create missing Platform Outputs.
    // Supabase is the write/read SoR: an Airtable-only cooldown must not
    // silently suppress the bounded, Supabase-backed Submitted recovery pass.
    if (studioPhase6WriteSource(env) === "supabase" || airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS) {
      ctx.waitUntil(runRecoveryPriorityProduction(env,ctx,scheduledAt,{actor:'legacy',guarded:false,limit:cadence.heavy?8:4})
        .catch(error => console.warn("Independent Submitted approval/fanout recovery failed", error)));
    } else {
      console.warn("Independent Submitted approval/fanout recovery skipped: Airtable cooldown");
    }
    // Run the FB3 existing-post verifier independently from Factory's R2 batch
    // recovery. Factory can scan/process hundreds of objects and previously
    // blocked this later task for whole light cron ticks. This separate
    // waitUntil is bounded (max four Graph GETs) and never creates a post.
    if (!cadence.heavy) {
      const fb3CooldownMs = airtableCooldownWaitMs();
      if (fb3CooldownMs > AIRTABLE_SLOT_FAIL_FAST_MS) {
        console.warn("FB3 existing-post verifier skipped: Airtable cooldown", { waitMs: fb3CooldownMs });
      } else {
        ctx.waitUntil(studioReconcileFacebookPhotoFinalizes(env, { limit: 4 })
          .then((results) => console.info("FB3 independent cron result", JSON.stringify({
            checked: results.length,
            verified: results.filter((row) => row.status === "verified_published").length,
            pending: results.filter((row) => row.status !== "verified_published").length,
            results,
            creates: 0,
          })))
          .catch((error) => console.warn("FB3 independent cron failed", error)));
      }
    }
    // Existing TikTok draft status GETs are not new uploads. They previously
    // ran only late in a long heavy sweep: 24 live Processing drafts had one
    // poll apiece and expired retry timestamps. Poll four oldest-checked first
    // on independent LIGHT ticks; avoid competing with the heavy TTD2 sweep.
    // Supabase + runner only — never gate on Airtable archive cooldown
    // (Vizcaya 4988 / SoHo 5031 stayed Processing with blank last_checked while
    // airtableDataWaitMs stayed above the fail-fast slot after heavy writes).
    ctx.waitUntil(studioReconcileTiktokProcessing(env, { limit: cadence.heavy ? 6 : 4 })
      .then((results) => console.info("TTD2 existing-draft cron", JSON.stringify({
        checked: results.length,
        heavy: cadence.heavy,
        delivered: results.filter((x) => x.status === "draft_delivered").length,
        processing: results.filter((x) => x.status === "processing").length,
        results, new_uploads: 0,
      })))
      .catch((error) => console.warn("TTD2 existing-draft cron unavailable", error)));
    // Due TTD0/TTD1/TTD3 draft advances. Reads are Supabase; pulses go to the
    // Python runner; publish_id stamps write Supabase SoR. Do not gate on the
    // Airtable archive cooldown — after a heavy tick that 429s Airtable, light
    // TTD1 was skipped and healed Ready for Delivery rows never got publish_id.
    // Run every tick (heavy included) so late heavy waitUntil starvation cannot
    // park the inbox for a half hour.
    ctx.waitUntil(studioReconcileTiktokDrafts(env, { limit: cadence.heavy ? 4 : 2 })
      .then((results) => console.info("TTD draft cron", JSON.stringify({
        checked: results.length,
        heavy: cadence.heavy,
        stages: results.reduce((acc, row) => {
          const key = row.stage || "unknown";
          acc[key] = (acc[key] || 0) + 1;
          return acc;
        }, {}),
        results,
      })))
      .catch((error) => console.warn("TTD draft cron unavailable", error)));
    // #2340: canonical Instagram carousel stages need their own light-cron
    // owner. The shared heavy maintenance sweep can be skipped by a stale
    // Airtable cooldown or time out after many earlier jobs, leaving an
    // approved due carousel permanently at Ready for Asset Prep. Dispatch
    // once per five-minute tick, including heavy ticks, with one candidate
    // per stage and the exact per-original historical-provider audit gate.
    // The AP0C–AP5C Python preflights continue to own media/provider locks.
    if (studioWriteSource(env) === "supabase") {
      ctx.waitUntil(studioReconcileInstagramCarousels(env, { limit: 1 })
        .then((results) => console.info("Independent Supabase carousel light-cron", JSON.stringify({
          checked: results.length, heavy: cadence.heavy,
          by_stage: results.reduce((acc, row) => {
            const key = row.stage || "unknown";
            acc[key] = (acc[key] || 0) + 1;
            return acc;
          }, {}),
          results,
        })))
        .catch((error) => console.warn("Independent Supabase carousel light-cron failed", String(error?.message || error))));
    }
    // Processing without TikTok_Draft_Publish_ID is invisible to TTD2 light
    // polls and TTD1 Ready-for-Delivery discovery. Fire on every tick (not
    // only light): heavy's late await often starves past the waitUntil budget.
    // Supabase-only heal — never skip for Airtable archive cooldown.
    ctx.waitUntil(studioHealTtdProcessingMissingPublishId(env, { limit: cadence.heavy ? 4 : 2 })
      .then((healed) => {
        if (healed?.length) console.info("TTD missing-publish-id cron heal", JSON.stringify({ count: healed.length, heavy: cadence.heavy, healed }));
      })
      .catch((error) => console.warn("TTD missing-publish-id cron heal unavailable", error)));
    // Emailed TikTok inbox drafts must leave Home Past Due on every tick — not
    // only the heavy :00/:30 sweep — so the V6 ledger dirty applies promptly.
    ctx.waitUntil(studioHealTikTokEmailedHandoffPastDue(env, { limit: 6 })
      .then(async (handoff) => {
        if (!handoff?.dirtyIds?.length) return;
        await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
          records: handoff.dirtyIds.map((id) => ({ id })),
        });
        console.info("TikTok handoff Home Past Due light heal", JSON.stringify(handoff));
      })
      .catch((error) => console.warn("TikTok handoff Home Past Due light heal unavailable", error)));
    // Stale overdue-rescue missing_slideshow_public_url after CDN URL lands
    // must clear so FBS3 reconcile can admit the Reel (5403 class).
    ctx.waitUntil(studioHealStaleMissingSlideshowSkip(env, { limit: 4 })
      .then(async (healed) => {
        if (!healed?.dirtyIds?.length) return;
        await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
          records: healed.dirtyIds.map((id) => ({ id })),
        });
        console.info("Stale missing_slideshow Home Past Due heal", JSON.stringify(healed));
      })
      .catch((error) => console.warn("Stale missing_slideshow heal unavailable", error)));
    // Finished CDN MP4 + Ready to Render never reaches FBS3 (11422 class).
    ctx.waitUntil(studioHealFbReelReadyPublic(env, { limit: 4 })
      .then(async (healed) => {
        if (!healed?.dirtyIds?.length) return;
        await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
          records: healed.dirtyIds.map((id) => ({ id })),
        });
        console.info("FB Reel Ready-to-Render public heal", JSON.stringify(healed));
      })
      .catch((error) => console.warn("FB Reel Ready-to-Render public heal unavailable", error)));
    // Legacy late backup for tips that tip mid-tick when guarded fence lifts.
    ctx.waitUntil(studioHealPastDueProactiveArm(env, { limit: 16 })
      .then(async (healed) => {
        if (!healed?.dirtyIds?.length) return;
        await notifyStudioProfileSummary(env, env.AIRTABLE_OUTPUT_TABLE_ID, "PATCH", {
          records: healed.dirtyIds.map((id) => ({ id })),
        });
        console.info("Past Due proactive arm heal late", JSON.stringify(healed));
      })
      .catch((error) => console.warn("Past Due proactive arm heal late unavailable", error)));
    // Existing YouTube upload-job YTS1 GET polls were stranded late behind
    // heavy maintenance. Confirm the EXACT saved job ID; never upload again.
    // Light-only, bounded and independent of the heavy YTS1 pipeline sweep.
    if (!cadence.heavy && airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS) {
      ctx.waitUntil(studioReconcileYoutubeUploadProcessing(env, { limit: 3 })
        .then((results) => console.info("YTS1 existing-upload light cron", JSON.stringify({
          checked: results.length,
          video_ids_reconciled: results.filter((x) => x.status === "video_id_reconciled").length,
          still_uploading: results.filter((x) => x.status === "upload_processing").length,
          results, new_uploads: 0,
        })))
        .catch((error) => console.warn("YTS1 existing-upload light cron unavailable", error)));
    }
    // Recover waiting ideas between the heavy sweeps. The matcher uses the same
    // ranked library evaluation as "Find Images Now" and persists its scan
    // result, which advances the fair backlog queue even on a failed attempt.
    // Keep this deliberately small: Airtable subrequest pressure previously
    // caused 429 cooldowns when too many light-cron jobs ran together.
    if (!cadence.heavy && airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS) {
      // Newly generated Ideas receive an immediate kickoff. This bounded
      // legacy sweep also discovers blank-state Ideas that predate that hook.
      // Keep it separate from image matching so a failed listener does not
      // prevent the Waiting queue from draining.
      ctx.waitUntil(autoListenOpenPhotoIdeas(env, { limit: 2 })
        .then((result) => console.info("Light-cadence legacy Idea listening", result))
        .catch((error) => console.warn("Light-cadence legacy Idea listening failed", error)));
      ctx.waitUntil(scanIdeaPhotoMatchingQuality(env, { limit: 150 })
        .then((result) => console.info("Quality Agent photo matching scan", {
          scanned: result.scanned, findings: result.finding_count,
        }))
        .catch((error) => console.warn("Quality Agent photo matching scan failed", error)));
      ctx.waitUntil(runWaitingIdeaPhotoMatches(env, { limit: 2 })
        .then((result) => console.info("Light-cadence photo matching", result))
        .catch((error) => console.warn("Light-cadence photo matching failed", error)));
    }
    // Stories with saved IN_PROGRESS containers were stuck for days because
    // AP1-IGS-POLL was buried late in heavy cron. Resume one on a light tick,
    // exact saved container only; no new container or hold release.
    // The heavy invocation was removed to prevent two concurrent publishers.
    if (!cadence.heavy && airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS) {
      ctx.waitUntil(studioReconcilePublishingInstagramStories(env, { limit: 4 })
        .then((results) => console.info("Instagram saved-Story continuation", JSON.stringify({
          checked: results.length,
          published: results.filter((x) => x.status === "story_published").length,
          processing: results.filter((x) => x.status === "still_processing").length,
          results, new_containers: 0,
        })))
        .catch((error) => console.warn("Instagram saved-Story continuation unavailable", error)));
    }
    // AP1-IG continuation must not be stranded by heavy Factory/QA. Only
    // already-created Reel media containers are selected; runner rereads
    // approvals, holds, state and container ID before any Graph publishing.
    if (!cadence.heavy && airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS) {
      ctx.waitUntil(studioReconcileFacebookSlideshows(env, { driveLimit: 4 })
        .then((results) => console.info("Facebook drive-reel drain", JSON.stringify({
          checked: results.filter((row) => row.stage === "fbs2-drive").length,
          staged: results.filter((row) => row.public_url).length,
          results,
        })))
        .catch((error) => console.warn("Facebook drive-reel drain failed", error)));
      ctx.waitUntil(studioHealFacebookRateLimitRearm(env, { limit: 2, noteLimit: 24 })
        .then((results) => console.info("Facebook Story 368 park", JSON.stringify({
          parked: (results || []).filter((row) => row.key === "FB_STORY_RATE_LIMIT_PARK").length,
        })))
        .catch((error) => console.warn("Facebook Story 368 park failed", error)));
    }
    if (!cadence.heavy && airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS) {
      ctx.waitUntil(studioCheckStaleInstagramReelContainers(env, { limit: 2 })
        .then((results) => console.info("Instagram stale container check", JSON.stringify({
          checked: results.length,
          stamped: results.filter((row) => row.stamped).length,
          reset: results.filter((row) => row.reset_once).length,
          new_containers: 0,
        })))
        .catch((error) => console.warn("Instagram stale container check failed", error)));
      ctx.waitUntil(studioReconcilePublishingInstagramReels(env, { limit: 1 })
        .then(results => console.info("Instagram saved-Reel continuation", JSON.stringify({
          checked: results.length,
          pending: results.filter(r => !r.post_id).length,
          failures: results.filter(r => r.error || r.ok === false).length,
          new_containers: 0,
        })))
        .catch(error => console.warn("Instagram saved-Reel continuation unavailable", error)));
    }
    // QA-1050: half-hour read-only evidence audit, independent of Factory.
    // Never performs a Meta Graph create or releases safety holds.
    if (cadence.heavy && airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS) {
      ctx.waitUntil(auditReel368Holds(env, { airtableFetch, metaCredentialsForRow: async (record) => {
        const settings = await studioActivePipelineSettings(env,
          ["FACEBOOK_PAGE_ACCESS_TOKEN", "FACEBOOK_GRAPH_API_VERSION"], record);
        return { token: settings.FACEBOOK_PAGE_ACCESS_TOKEN,
          version: settings.FACEBOOK_GRAPH_API_VERSION || "v25.0" };
      } })
        .then((results) => console.info("QA-1050 reel368 read-only audit", JSON.stringify({
          outcomes: results.map(({ output_id, outcome, safety_blocked, next_check_at }) =>
            ({ output_id, outcome, safety_blocked, next_check_at })),
          graph_creates: 0,
        })))
        .catch((error) => console.warn("QA-1050 reel368 audit failed", String(error?.message || error))));
    }
    // QA-IG-STALE-UPLOAD: live half-hour detection and durable finding audit.
    // Intentionally read-only toward Meta/Airtable publish state. An expired
    // Airtable timestamp cannot fence an active Python process or prove that a
    // remote create never happened; missing provider IDs remain Needs Eyes.
    if (cadence.heavy && airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS
        && env.STUDIO_IG_STALE_UPLOAD_SCAN_ENABLED !== "false") {
      ctx.waitUntil(auditStaleInstagramReels(env, {
        airtableFetch, limit: 8,
        inspectLease: row => readIgPublishLease(env,row.id),
        recoverSafe: async (row, proof) => {
          if (env.STUDIO_IG_STALE_UPLOAD_AUTO_RECOVERY_ENABLED !== "true" ||
              !igPublishLeaseEnabled(env))
            return {committed:false,reason:"recovery_feature_not_enabled"};
          const running=await verifyIgLeaseRunnerHealth(env);
          if(!running.ready) return {committed:false,reason:running.reason};
          // A failed previous MAE transaction can leave a safely fenced
          // publisher. Reuse its exact generation rather than trying to
          // fence the already-fenced lease a second time.
          const readOutput=id=>airtableFetch(env,env.AIRTABLE_OUTPUT_TABLE_ID,id);
          const observed=await readIgPublishLease(env,row.id);
          let fence;
          if(observed.available && observed.state?.phase==="fenced" &&
             observed.state?.generation===proof.lease_generation &&
             observed.state?.irreversible_possible===false) {
            fence={safe:true,fenced:true,output_id:row.id,
              generation:observed.state.generation,
              lock_at:row.fields?.Publish_Locked_At};
          } else {
            fence=await fenceStaleIgPreRemoteLease(env,row.id,{readOutput});
          }
          if (!fence.safe) return {committed:false,reason:fence.reason};
          return studioRecoverFencedIgStaleUpload(env,{
            outputId:row.id,fence,
          });
        },
        verifyContainer: async (row) => {
          const profiles = row?.fields?.Content_Profile;
          if (!Array.isArray(profiles) || profiles.length !== 1)
            return {verified: false, reason: "ambiguous_profile"};
          const profile = await airtableFetch(env,
            env.AIRTABLE_PROFILE_TABLE_ID || "Content Profiles", profiles[0]);
          if (profile?.id !== profiles[0])
            return {verified: false, reason: "profile_not_found"};
          const settings = await studioActivePipelineSettings(env,
            ["INSTAGRAM_BUSINESS_ACCOUNT_ID","META_GRAPH_API_ACCESS_TOKEN","META_GRAPH_API_VERSION"], profile);
          const profileAccount = String(profile?.fields?.Instagram_Business_Account_ID || "").trim();
          if (profileAccount && profileAccount !== String(settings.INSTAGRAM_BUSINESS_ACCOUNT_ID || "").trim())
            return {verified: false, reason: "instagram_profile_account_setting_conflict"};
          return verifySavedInstagramContainer(row, {
            settings, expectedAccountId: settings.INSTAGRAM_BUSINESS_ACCOUNT_ID,
          });
        },
        verifyProvider: async (row) => {
          const profiles = row?.fields?.Content_Profile;
          if (!Array.isArray(profiles) || profiles.length !== 1)
            return { verified_public: false, evidence: "ambiguous_profile" };
          const profile = await airtableFetch(env,
            env.AIRTABLE_PROFILE_TABLE_ID || "Content Profiles", profiles[0]);
          if (profile?.id !== profiles[0])
            return { verified_public: false, evidence: "profile_not_found" };
          const settings = await studioActivePipelineSettings(env,
            ["INSTAGRAM_BUSINESS_ACCOUNT_ID","META_GRAPH_API_ACCESS_TOKEN","META_GRAPH_API_VERSION"], profile);
          const profileAccount = String(profile?.fields?.Instagram_Business_Account_ID || "").trim();
          if (profileAccount && profileAccount !== String(settings.INSTAGRAM_BUSINESS_ACCOUNT_ID || "").trim())
            return { verified_public: false, evidence: "instagram_profile_account_setting_conflict" };
          return verifyAuthenticatedInstagramReceipt(row, {
            settings, expectedAccountId: settings.INSTAGRAM_BUSINESS_ACCOUNT_ID,
          });
        },
      }).then(rows => {
        if (rows.length) console.warn("QA-IG-STALE-UPLOAD", JSON.stringify({
          findings: rows.length,
          identities_verified: rows.filter(r => r.provider_public_verified).length,
          pending_lease_and_provider_reconciliation: rows.filter(r => !r.provider_public_verified).length,
          graph_creates: 0,
          reschedules: rows.filter(r=>r.recovery_committed===true).length,
          needs_eyes: rows.filter(r=>r.outcome==="graph_intent_ambiguous_needs_eyes").length,
        }));
      }).catch(error => console.warn("QA-IG-STALE-UPLOAD scan unavailable",
        String(error?.message || error))));
    }
    // Quality Agent runs on every half-hour maintenance tick, independently of
    // Factory and ordinary carousel dispatch. It ONLY re-arms existing child-ID
    // AP2C verification after exact slide checks; it never creates IG media.
    if (cadence.heavy && airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS) {
      ctx.waitUntil(qaInstagramCarouselMaintenance(env, { airtableFetch, limit: 6 })
        .then((results) => console.info("QA-1050 IG carousel maintenance", JSON.stringify({
          checked: results.length,
          rearmed: results.filter((x) => x.rearm).length,
          human_review: results.filter((x) => x.outcome === "human_review_required").length,
          graph_creates: 0,
        })))
        .catch((error) => console.warn("QA-1050 IG carousel maintenance failed", String(error?.message || error))));
    }
    // Exact-video FBS4 status poll is separate from any Meta Reel creation.
    // Polling can attach a best-effort thumbnail to an EXISTING posted video,
    // but cannot create a new Reel or resend its MP4.
    if (!cadence.heavy && airtableCooldownWaitMs() <= AIRTABLE_SLOT_FAIL_FAST_MS) {
      ctx.waitUntil(studioReconcileFacebookReelFinalizes(env, { limit: 3 })
        .then((results) => console.info("FBS4 existing-video cron result", JSON.stringify({
          checked: results.length,
          verified: results.filter((row) => row.status === "verified_published").length,
          results, creates: 0,
        })))
        .catch((error) => console.warn("FBS4 existing-video cron failed", error)));
    }
    // First-party insights read and write Supabase SoR and must not be blocked by
    // Factory's lengthy five-minute recovery or its Airtable cooldown return.
    // One bounded, independent analytics owner per heavy tick; read-only Meta
    // and uploader fetches, Supabase snapshot stamps, no publishing/scheduling.
    if (cadence.insights && studioWriteSource(env) === "supabase") {
      ctx.waitUntil((async () => {
        const sweep = await studioSweepPublishedInsights(env, { limit: 8 });
        console.info("Independent Supabase insights sweep", JSON.stringify({
          scanned: sweep.scanned, considered: sweep.considered,
          updated: sweep.updated, failed: sweep.failed,
          active_profiles: sweep.active_profiles,
        }));
        for (const profile of sweep.profiles || []) {
          try {
            await studioRecomputeInsightsLearned(env, { profile });
          } catch (error) {
            console.warn("independent insights learned-model recompute failed", profile, error);
          }
        }
      })().catch((error) => console.warn(
        "Independent Supabase insights sweep failed", String(error?.message || error)
      )));
    }
    ctx.waitUntil((async () => {
      // Fail-safe Factory recovery before the Airtable cooldown return so a busy
      // approve wave cannot strand accepted children until cooling fully clears.
      try {
        await factoryBatchCronResume(env, ctx);
      } catch (error) {
        console.warn("Factory five-minute fallback recovery failed", error);
      }

      const coolMs = airtableCooldownWaitMs();
      if (coolMs > AIRTABLE_SLOT_FAIL_FAST_MS) {
        console.warn("cron skipped: Airtable cooling down", { waitMs: coolMs, heavy: cadence.heavy });
        return;
      }

      // --- LIGHT (every 5 min): due-publish + stuck produce/render only ---
      // Stamp MAE onto approved rows that Factory left blank BEFORE reconcile.
      // A blank Scheduled_Post_Date matches the due-publish formula and goes out now.
      try {
        await studioHealApprovedMissingSchedule(env, { limit: 16 });
      } catch (error) {
        console.warn("approved missing-schedule heal failed", error);
      }
      // A Story stamped on the next empty MAE slot publishes at that slot
      // (often the same afternoon) while its Reel is weeks out. Move it to
      // main + 10 minutes before the due-publish reconcile can send it.
      try {
        await studioHealStoryCompanionDrift(env, { limit: 8 });
      } catch (error) {
        console.warn("story companion drift heal failed", error);
      }
      if (!supabaseFreshPublishing) {
        // Legacy rescue can initiate a second provider create after the new
        // Supabase lane has begun. In Supabase mode ONLY the independently
        // fenced initial-publish flow may send the first remote publish.
        try {
          await studioReconcileOverdueScheduledPublishes(env, { limit: 12 });
        } catch (error) {
          console.warn("legacy overdue scheduled rescue cron failed", error);
        }
      }
      if (!supabaseFreshPublishing) {
        try {
          await studioReconcileApprovedPublishes(env);
        } catch (error) {
          console.warn("legacy publish reconcile cron failed", error);
        }
      }
      try {
        await healStuckStudioRenders(env, { skipR4Admission: true });
      } catch (error) {
        console.warn("studio stuck-render heal failed", error);
      }
      // Changes Requested + In Production with a finished file and no live render
      // paints Rerendering forever (native stills, stories already out of the queue).
      try {
        await studioHealPhantomRerender(env, { limit: 8 });
      } catch (error) {
        console.warn("phantom rerender heal failed", error);
      }
      // Shared 9:16 siblings left Preparing Assets after the canonical finished
      // (Adler Point 2127 FB/TikTok; Content 2117 FB/YT/TikTok). Propagate Final_File_URL.
      try {
        await studioHealSharedRenderStrand(env, { limit: 12 });
      } catch (error) {
        console.warn("shared-render strand heal failed", error);
      }
      // Parent job frozen at Rendering N/M after siblings finished. Resume
      // unparks the governor so Story narration reconcile and the leftover
      // Ready for Render row can continue. Does not Approve.
      try {
        await studioHealPartialRenderStall(env, { limit: 4 });
      } catch (error) {
        console.warn("partial render stall heal failed", error);
      }
      // A3 has its own bounded minute-trigger owner above.
      // On heavy ticks only, examine bounded canonical pre-Factory candidates.
      // Do not regenerate assets or approve: this repairs a stale In Production
      // status only after complete review deliverables and safe Airtable readback.
      if (cadence.heavy) {
        try {
          const candidates = await listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, {
            limit: 24, sortField: "Output_ID", sortDirection: "desc",
            filterFormula: PRE_FACTORY_READY_FORMULA,
          });
          const recovery = await sweepPreFactoryReady({
            candidates,
            read: id => airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, id),
            patch: (id, fields) => airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, id, {
              method: "PATCH", body: JSON.stringify({ fields, typecast: false }),
            }),
            lock: (id, task) => withOutputApprovalLock(env.STUDIO_MEDIA, id, task),
            mirror: record => reviewFactorySyncOutput(env, record, "pre-factory-ready-reconcile"),
            limit: 4,
          });
          if (recovery.reconciled || recovery.blocked || recovery.errors) {
            console.info("Pre-Factory readiness reconcile", JSON.stringify(recovery));
          }
        } catch (error) {
          console.warn("Pre-Factory readiness reconcile unavailable", error);
        }
      }
      try {
        const scheduleQuality = await studioScheduleReservationQualitySweep(env, {
          limit: 100,
          maxDriftReads: 40,
          recover: true,
        });
        if (scheduleQuality?.finding_count || scheduleQuality?.recovered_count) {
          console.warn("schedule reservation Quality Agent", JSON.stringify({
            findings: scheduleQuality.finding_count || 0,
            recovered: scheduleQuality.recovered_count || 0,
            lanes_scanned: scheduleQuality.lanes_scanned || 0,
          }));
        }
      } catch (error) {
        console.warn("schedule reservation Quality Agent sweep failed", error);
      }
      // Factory approval recovery runs on its own one-minute tick above,
      // avoiding competing per-profile R2 CAS claims from the 5-minute sweep.
      try {
        await studioResumeApproveAllJobs(env, ctx);
      } catch (error) {
        console.warn("studio approve-all batch resume failed", error);
      }
      // Overnight all-profile calendar regen (SCHEDULE_REGEN_OVERNIGHT_V1), then
      // drain every active job so Regenerating finishes without a browser poll.
      try {
        await studioEnqueueOvernightScheduleRegenJobs(env);
      } catch (error) {
        console.warn("studio schedule-regen overnight enqueue failed", error);
      }
      try {
        await studioResumeScheduleRegenJobs(env, ctx);
      } catch (error) {
        console.warn("studio schedule-regen resume failed", error);
      }
      // Bound Producer recovery to three authoritative draft requests per tick.
      // Do not depend on Factory remaining open after a feedback submission.
      try {
        await factoryResumeProducerRevisions(env, ctx);
      } catch (error) {
        console.warn("Factory Producer revision recovery failed", error);
      }
      try {
        await factoryVerifyProducerRevisions(env);
      } catch (error) {
        console.warn("Factory Producer revision QA failed", error);
      }
      if(scopedMixEnabled(env))try{await reconcileScopedMixes(env);}catch(error){console.warn("Scoped mix Becky/QA recovery failed",error);}
      if (!independentProduceWatchdog) {
        try {
          await resumeStaleStudioProductionJobs(env, {
            scheduledTime: studioPhase6WriteSource(env) === "supabase" ? Number(event?.scheduledTime) || Date.now() : undefined,
          });
        } catch (error) {
          console.warn("studio produce watchdog failed", error);
        }
      }
      try {
        await startOrphanedStudioProductionJobs(env);
      } catch (error) {
        console.warn("studio produce orphan kick failed", error);
      }
      // A skipped Factory-revision lock retries the same 409 and never reaches
      // the other cities. Release it before resume so this tick can move on.
      try {
        await studioHealAutonomousRevisionLock(env);
      } catch (error) {
        console.warn("autonomous revision lock heal failed", error);
      }
      try {
        await resumeAzFinishedVideoRequests(env, ctx);
      } catch (error) {
        console.warn("AZ finished-video resume failed", error);
      }
      // Summary reconciliation is a separate, explicitly gated Airtable scan.
      // Never share the Supabase 30-minute sync or scheduling authority.
      if (cadence.heavy && Number(cadence.minute) === 30
          && env.STUDIO_PROFILE_SUMMARY_RECONCILE_ENABLED === "true") {
        ctx.waitUntil(reconcileStudioProfileSummary(env).catch((error) => {
          console.warn("profile summary periodic reconciliation failed", error);
        }));
      }

      if (!cadence.heavy) return;

      // --- HEAVY (UTC :00 / :30): platform polls, heals, ideas, ingest, release ---
      try {
        await warmOldestStudioReadSnapshot(env);
      } catch (error) {
        console.warn("studio list snapshot warm failed", error);
      }
      try {
        // Shrink catch-up Airtable reads now that consecutive syncs stay
        // completed+ok and Phase 5/6 write-through covers live mutations.
        // Keep open Pipeline pack + newest-N content/outputs; do not flip auth.
        const deferPhase6Catchup = Number(cadence.minute) === 30;
        // Temporary Asset Manager densify catch-up: newest-50 never reaches older
        // library rows. Raise mediaLimit and keep media backfill on :30 until
        // classification/profile metadata covers the catalog, then shrink again.
        await studioSyncSupabasePipelineReads(env, {
          outputLimit: 400,
          contentLimit: 200,
          ideaLimit: 600,
          mediaLimit: 600,
          queueLimit: 50,
          markerBackfillLimit: 10,
          skipMediaAssetsBackfill: false,
          skipTransferQueueBackfill: deferPhase6Catchup,
        });
      } catch (error) {
        console.warn("supabase pipeline sync cron failed", error);
      }
      try {
        await opsForceAzNavyPierTitle(env);
      } catch (error) {
        console.warn("ops az navy pier title patch failed", error);
      }
      try {
        await studioHealLiveFailedPublishStatus(env, { limit: 8 });
      } catch (error) {
        console.warn("studio live-failed publish heal failed", error);
      }
      // QA-PUBLISH-001 only reconciles existing verified public receipts;
      // normal overdue rescue remains the sole new-publication path.
      try {
        await studioQualityAuditApprovedPastDue(env, { limit: 8 });
      } catch (error) {
        console.warn("Quality Agent approved-past-due audit unavailable", error);
      }
      try {
        await studioHealTtd0RouteBlankDraft(env, { limit: 4 });
      } catch (error) {
        console.warn("studio TTD0 blank-draft heal failed", error);
      }
      try {
        await studioHealTtdProcessingMissingPublishId(env, { limit: 4 });
      } catch (error) {
        console.warn("studio TTD processing missing-publish-id heal failed", error);
      }
      try {
        await studioHealFacebookRateLimitRearm(env, { limit: 4 });
      } catch (error) {
        console.warn("studio Facebook rate-limit rearm failed", error);
      }
      try {
        await studioHealFailedStatuses(env, { limit: 6 });
      } catch (error) {
        console.warn("studio failed-status heal failed", error);
      }
      // Autonomous QA-368 is scheduling-only. It reserves a later MAE slot
      // for newly signed, held Facebook Reels; it cannot lift Do_Not_Publish,
      // clear the failure or create another Meta upload.
      try {
        await studioQualityScheduleHeldMetaSpam(env, { limit: 2 });
      } catch (error) {
        console.warn("Quality Agent Meta held scheduling unavailable",error);
      }
      try {
        await studioHealIgCarouselTooManyChildren(env, { limit: 4 });
      } catch (error) {
        console.warn("studio IG carousel child-count heal failed", error);
      }
      try {
        await studioHealIgCarouselChildVerificationRace(env, { limit: 4 });
      } catch (error) {
        console.warn("studio IG AP1C verification-race heal failed", error);
      }
      try {
        await studioHealIgCarouselChildPollFailure(env, { limit: 4 });
      } catch (error) {
        console.warn("studio IG AP2C child-poll heal failed", error);
      }
      try {
        await studioHealIgCarouselRateLimit(env, { limit: 4 });
      } catch (error) {
        console.warn("studio IG AP1C rate-limit heal failed", error);
      }
      try {
        await studioHealNativePhotoReviewStrands(env, { limit: 8 });
      } catch (error) {
        console.warn("studio native-photo review-strand heal failed", error);
      }
      try {
        await studioHealAwaitingApprovalStaleRfr(env, { limit: 12 });
      } catch (error) {
        console.warn("studio awaiting-approval stale RFR heal failed", error);
      }
      try {
        await advanceStudioProductionOutputs(env, { waitMs: 0 });
      } catch (error) {
        console.warn("studio continuation listener failed", error);
      }
      try {
        await studioHealRfrMissingDeliverable(env, { limit: 8 });
      } catch (error) {
        console.warn("studio rfr missing-deliverable heal failed", error);
      }
      try {
        await studioReconcileTiktokDrafts(env);
      } catch (error) {
        console.warn("tiktok draft reconcile cron failed", error);
      }
      // #2340: carousel stages are now owned once by the independent
      // Supabase five-minute waitUntil above; never dispatch twice per tick.
      // Existing Story polling runs independently on light ticks so the
      // long heavy maintenance sweep cannot strand due containers.
      // Existing Instagram Reel media-ID continuation runs independently on light cron.
      try {
        await studioReconcileFacebookSlideshows(env);
      } catch (error) {
        console.warn("facebook slideshow reconcile cron failed", error);
      }
      try {
        await studioReconcileFacebookReels(env, { limit: 4 });
      } catch (error) {
        console.warn("facebook reel priority reconcile cron failed", error);
      }
      try {
        await studioReconcileFacebookReels(env);
      } catch (error) {
        console.warn("facebook reel reconcile cron failed", error);
      }
      try {
        await studioReconcileYoutubePublishes(env);
      } catch (error) {
        console.warn("youtube publish reconcile cron failed", error);
      }
      try {
        await studioReconcileFacebookPhotos(env);
      } catch (error) {
        console.warn("facebook photo reconcile cron failed", error);
      }
      try {
        await studioReconcileFacebookVideoCovers(env);
      } catch (error) {
        console.warn("facebook native cover reconcile cron failed", error);
      }
      try {
        await autoListenOpenPhotoIdeas(env, { limit: 12 });
      } catch (error) {
        console.warn("idea automatic photo listening failed", error);
      }
      try {
        await runWaitingIdeaPhotoMatches(env, { limit: 12 });
      } catch (error) {
        console.warn("idea photo-wait matcher failed", error);
      }
      try {
        await studioHealEscalatedProduce(env, { limit: 4 });
      } catch (error) {
        console.warn("studio escalated-produce heal failed", error);
      }
      let item4Drain = null;
      try {
        item4Drain = await item4DrainAllPendingWork(env, { maxMs: ITEM4_DRAIN_CRON_BUDGET_MS });
      } catch (error) {
        console.warn("item4 pending crop drain cron failed", error);
      }
      // Timeline drafts can sit at Variant Status=None with a Ready plan when the
      // Create Timeline waitUntil prepare never started queue rows. Drain will not
      // see them, so this heal must run even when the media drain was idle.
      try {
        await item4HealTimelineAutoPrepare(env, ctx);
      } catch (error) {
        console.warn("item4 timeline auto-prepare heal failed", error);
      }
      // Always reconcile Preparing/Error parents — once crops finish, the drain
      // scan is empty and gating on request_ids leaves ready_count=0 forever.
      try {
        await item4HealIncompletePreparingVariants(env);
      } catch (error) {
        console.warn("item4 preparing variant-gap heal failed", error);
      }
      try {
        await syncProductionCadence(env, { skipRenderPulse: true });
      } catch (error) {
        console.warn("production cadence cron failed", error);
      }
      if (cadence.insights) {
        // Legacy non-Supabase mode retains its prior inline sweep. Supabase SoR
        // runs exactly once in the independent waitUntil above.
        if (studioWriteSource(env) !== "supabase") {
          let firstPartyAnalyticsSweep = null;
          try {
            firstPartyAnalyticsSweep = await studioSweepPublishedInsights(env, { limit: 8 });
          } catch (error) {
            console.warn("insights sweep cron failed", error);
          }
          for (const profile of firstPartyAnalyticsSweep?.profiles || []) {
            try {
              await studioRecomputeInsightsLearned(env, { profile });
            } catch (error) {
              console.warn("insights learned-model recompute failed", profile, error);
            }
          }
        }
        try {
          await studioDiscoverYoutubeChicagoCreators(env, { theme: "chicago", limit: 5, scheduled: true });
        } catch (error) {
          console.warn("insights youtube discovery cron failed", error);
        }
        try {
          await studioEngagementCron(env, engagementDeps());
        } catch (error) {
          console.warn("engagement discovery cron failed", error);
        }
      }
      if (cadence.ingest) {
        try {
          await item4PulsePipelineStage(env, "a1s", { extra: { live_status: true } }, "A1S");
        } catch (error) {
          console.warn("a1s compression watchdog failed", error);
        }
        try {
          await item4PulsePipelineStage(env, "a1s", { extra: {} }, "A1S");
        } catch (error) {
          console.warn("a1s ingestion scan failed", error);
        }
        try {
          await item4PulsePipelineStage(env, "a2", {
            extra: { drain: true, trigger_a2b: true, wait_for_next: false },
          }, "A2");
        } catch (error) {
          console.warn("a2 ingestion drain failed", error);
        }
      }
      try {
        await runEfficiencyAgentScheduled({
          release: ({limit}) => studioSweepPostPublishMediaRelease(env, {limit}),
          logger: receipt => console.info("EFFICIENCY_AGENT_6091", JSON.stringify(receipt)),
        });
      } catch (error) {
        console.warn("post-publish media release cron failed", error);
      }
    })());
    // Daily I1 must not depend on heavy (:00/:30) alone. Chicago hour 1 is only
    // ~two heavy ticks; if either is skipped under Airtable cool-down load, the
    // whole day is lost. Retry on every */5 tick while hour===1, plus dedicated
    // 06:00 UTC cron. already_ran_today / per-profile recent-batch guards
    // prevent duplicate slates.
    const chicagoIdeas = chicagoNowParts();
    const dailyIdeasCron = String(event?.cron || "").trim() === "0 6 * * *";
    if (cadence.heavy || dailyIdeasCron || chicagoIdeas.hour === 1) {
      ctx.waitUntil(runStudioDailyIdeas(null, env, { permissions: { tenant_admin: true } }, ctx, {
        scheduled: true,
        cron: event?.cron || "",
      }).catch((error) => {
        console.warn("daily idea cadence failed", error);
      }));
    }
  },
};

/** Light vs heavy Airtable spend for Worker cron (UTC minute buckets on five-minute ticks). */
/*__STUDIO_WORKER_EXTRACT:studioCronAirtableCadence__*/
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/*__STUDIO_WORKER_EXTRACT:accessIdentity__*/
const STUDIO_TABLES = {
  users: "Studio Users",
  memberships: "Studio Memberships",
  organizations: "Organizations",
  brands: "Brands",
};

const ROLE_PERMISSIONS = {
  Owner: {
    ideas_create: true,
    ideas_edit: true,
    ideas_delete: true,
    ideas_promote: true,
    production_configure: true,
    outputs_review: true,
    publishing_control: true,
    tenant_admin: true,
  },
  Admin: {
    ideas_create: true,
    ideas_edit: true,
    ideas_delete: true,
    ideas_promote: true,
    production_configure: true,
    outputs_review: true,
    publishing_control: true,
    tenant_admin: true,
  },
  Editor: {
    ideas_create: true,
    ideas_edit: true,
    ideas_delete: false,
    ideas_promote: true,
    production_configure: true,
    outputs_review: true,
    publishing_control: false,
    tenant_admin: false,
  },
  Reviewer: {
    ideas_create: false,
    ideas_edit: false,
    ideas_delete: false,
    ideas_promote: false,
    production_configure: false,
    outputs_review: true,
    publishing_control: false,
    tenant_admin: false,
  },
  Viewer: {
    ideas_create: false,
    ideas_edit: false,
    ideas_delete: false,
    ideas_promote: false,
    production_configure: false,
    outputs_review: false,
    publishing_control: false,
    tenant_admin: false,
  },
};

/*__STUDIO_WORKER_EXTRACT:proveStudioAuthorizationSources__*/
/*__STUDIO_WORKER_EXTRACT:resolveAuthorization__*/
/*__STUDIO_WORKER_EXTRACT:resolveStudioCronAuthorization__*/
/*__STUDIO_WORKER_EXTRACT:membershipAllowsBrand__*/
/*__STUDIO_WORKER_EXTRACT:requireConfig__*/
/*__STUDIO_WORKER_EXTRACT:allowedOrigins__*/
/*__STUDIO_WORKER_EXTRACT:corsHeaders__*/
/*__STUDIO_WORKER_EXTRACT:corsPreflight__*/
/*__STUDIO_WORKER_EXTRACT:respond__*/
/*__STUDIO_WORKER_EXTRACT:assertWriteRequest__*/
/*__STUDIO_WORKER_EXTRACT:assertOriginWriteRequest__*/
/*__STUDIO_WORKER_EXTRACT:assertUploadWriteRequest__*/
/*__STUDIO_WORKER_EXTRACT:readJsonBody__*/
/*__STUDIO_WORKER_EXTRACT:requirePermission__*/
/*__STUDIO_WORKER_EXTRACT:requireAnyPermission__*/
/*__STUDIO_WORKER_EXTRACT:sleepMs__*/
// Pace Airtable calls per isolate without a shared Promise chain.
// A module-level `airtableQueue.then(...)` wedged the isolate when a request
// was canceled mid-slot (CF hung / "will never generate a response" / UI 500):
// 203 exceptions + 213 hung cancels after 0.10.524. Each call sleeps locally
// for short gaps only; long cooldowns fail fast as HTTP 429.
const AIRTABLE_MIN_GAP_MS = 250;
// A 2s gap is normal when Pipeline and Home share the slot. Waiting it out
// returns the list. Only a real Airtable penalty (30s) fails fast.
const AIRTABLE_SLOT_FAIL_FAST_MS = 8000;
let airtableNextRequestAt = 0;
/*__STUDIO_WORKER_EXTRACT:airtableCooldownWaitMs__*/
/*__STUDIO_WORKER_EXTRACT:airtableDataWaitMs__*/
async function airtableRequestSlot() {
  const now = Date.now();
  const wait = Math.max(0, airtableNextRequestAt - now);
  if (wait > AIRTABLE_SLOT_FAIL_FAST_MS) {
    throw new HttpError(429, `Airtable cooling down (${Math.ceil(wait / 1000)}s); try again shortly`);
  }
  airtableNextRequestAt = Math.max(now, airtableNextRequestAt) + AIRTABLE_MIN_GAP_MS;
  if (wait) await sleepMs(wait);
}

/*__STUDIO_WORKER_EXTRACT:airtableRetryDelayMs__*/
const studioHotReadCache = new Map();

/*__STUDIO_WORKER_EXTRACT:studioReadCachePrune__*/
/*__STUDIO_WORKER_EXTRACT:studioReadCacheDropPrefix__*/
let studioListWriteGeneration = 0;
function studioMarkMappedListDirty() {
  studioListWriteGeneration += 1;
}

/*__STUDIO_WORKER_EXTRACT:studioSupabaseWriteThroughOutput__*/
/*__STUDIO_WORKER_EXTRACT:studioSupabaseWriteThroughContent__*/
/*__STUDIO_WORKER_EXTRACT:airtableWriteThroughRecords__*/
/*__STUDIO_WORKER_EXTRACT:studioSupabaseWriteThroughAirtableMutation__*/
/*__STUDIO_WORKER_EXTRACT:studioInvalidateHotReads__*/
/*__STUDIO_WORKER_EXTRACT:studioReadCoalesce__*/
function studioAirtableRecordIdPath(pathOrParams) {
  const raw = String(pathOrParams || "").trim();
  if (!raw || raw.startsWith("?")) return "";
  const id = raw.replace(/^\//, "").split("?")[0];
  return /^rec[A-Za-z0-9]{14}$/.test(id) ? id : "";
}

function studioAirtableOutputOrContentTable(env, tableId) {
  const table = String(tableId || "");
  const outputs = String(env?.AIRTABLE_OUTPUT_TABLE_ID || PLATFORM_OUTPUTS_TABLE_ID);
  const content = String(env?.AIRTABLE_CONTENT_TABLE_ID || CONTENT_ITEMS_TABLE_ID);
  return table === outputs
    || table === PLATFORM_OUTPUTS_TABLE_ID
    || table === "Platform Outputs"
    || table === content
    || table === CONTENT_ITEMS_TABLE_ID
    || table === "Content Items";
}

function studioAirtableEgressTableKind(env, tableId) {
  const table = String(tableId || "");
  if (
    table === String(env?.AIRTABLE_OUTPUT_TABLE_ID || "")
    || table === PLATFORM_OUTPUTS_TABLE_ID
    || table === "Platform Outputs"
  ) return "outputs";
  if (
    table === String(env?.AIRTABLE_CONTENT_TABLE_ID || "")
    || table === CONTENT_ITEMS_TABLE_ID
    || table === "Content Items"
  ) return "content";
  if (
    table === String(env?.AIRTABLE_IDEA_TABLE_ID || "")
    || table === IDEA_CANDIDATES_TABLE_ID
    || table === "Idea Candidates"
  ) return "ideas";
  if (table === String(env?.AIRTABLE_MEDIA_TABLE_ID || "") || table === "tblSITCujCsJTNcDe") {
    return "media";
  }
  if (
    table === String(env?.AIRTABLE_PROFILE_TABLE_ID || "")
    || table === CONTENT_PROFILES_TABLE_ID
    || table === "Content Profiles"
  ) return "profiles";
  if (table === MAKE_ADMIN_QUEUE_TABLE_ID || /make admin/i.test(table)) return "make_admin";
  if (/slide/i.test(table) || table === "tblcnQDBvUngpjDED" || table === "Carousel Slides") {
    return "slides";
  }
  if (/setting/i.test(table) || table === "Pipeline Settings" || table === "Engagement Settings") {
    return "settings";
  }
  if (table === "tblhE7YHDnj2lxJPC" || table === "tbl1bjkyC2jAgt3tl" || table === "Engagement") {
    return "engagement";
  }
  if (table === "tblcDNIZs125iVi2B" || /insights.?observation/i.test(table)) {
    return "insights_observations";
  }
  if (table === "tblb6LfRv7CemHHN6" || /insights.?learned/i.test(table)) {
    return "insights_learned";
  }
  // Phase 6 tables — prefer phase6TableKind so transfer-queue id is not
  // mistaken for Production Requests.
  const phase6 = phase6TableKind(env, table);
  if (phase6 === "queue" || table === "tblBZLXPd1p2NRWRK" || table === "Studio Media Transfer Queue") {
    return "queue";
  }
  if (phase6 === "request" || table === "Production Requests" || table === "tblRT9xwcYJ8A5z4e") {
    return "requests";
  }
  if (phase6 === "media") return "media";
  if (table === "Exception Recovery Messages") return "exception_messages";
  if (table === "Quality Agent Recovery Ledger") return "recovery_ledger";
  if (table === "Brands") return "brands";
  if (table === "Markets") return "markets";
  if (table === "Idea Batches") return "idea_batches";
  if (table === "Production Request Outputs") return "pro_outputs";
  return "other";
}

async function airtableFetch(env, tableId, pathOrParams = "", options = {}) {
  studioInvalidateHotReads(env, tableId, options?.method);
  const method = String(options?.method || "GET").toUpperCase();
  const legacyExport = method === "PATCH" && studioLegacyExportEnabled(env, tableId);
  const phase6Export = method === "PATCH"
    && studioPhase6LegacyExportEnabled(env, tableId)
    && options?.skipSupabaseWriteThrough !== true;
  const createLegacy = method === "POST"
    && studioLegacyExportEnabled(env, tableId)
    && options?.skipSupabaseWriteThrough !== true;
  const phase6Create = method === "POST"
    && studioPhase6LegacyExportEnabled(env, tableId)
    && options?.skipSupabaseWriteThrough !== true;
  const mutationRecords = legacyExport
    ? parseAirtableMutationRecords(pathOrParams, options?.body)
    : [];
  // STUDIO_WRITE_SOURCE=supabase: Output/Content PATCH and POST commit to
  // Supabase first. A successful commit sets archiveRecords and skips the
  // Airtable export. Schedule/approve paths pass skipSupabaseWriteThrough and
  // maeSupabaseVerify so a failed Airtable export (when export still runs)
  // keeps the Supabase commit and verify reads from Supabase.
  // STUDIO_PHASE6_WRITE_SOURCE=supabase: Production Request, Media Asset, and
  // transfer-queue PATCH and POST commit to Supabase first. A successful
  // Airtable create still returns Airtable's rec id. A failed Airtable create
  // keeps the Supabase row. A create uses the minted Supabase id when Airtable
  // identity fields are absent. The half-hour copy inserts a missing Phase 6 row and
  // does not overwrite one. Retiring Airtable is not this change.
  let outputSorCommitted = false;
  if (legacyExport && mutationRecords.length) {
    const committed = await studioSupabaseCommitOutputContentFirst(env, tableId, mutationRecords);
    outputSorCommitted = committed?.ok === true;
  }
  let phase6Records = phase6Export
    ? parseAirtableMutationRecords(pathOrParams, options?.body)
    : [];
  if (phase6Records.length) {
    try {
      const committed = await studioSupabaseCommitPhase6First(env, tableId, phase6Records);
      if (!committed?.ok) phase6Records = [];
    } catch (error) {
      console.warn("supabase phase6 update commit failed; canonical Supabase operation unconfirmed", error);
      phase6Records = [];
    }
  }
  let mintedCreates = [];
  if (createLegacy) {
    const createFields = parseAirtableCreateFields(options?.body);
    if (createFields.length) {
      mintedCreates = createFields.map((fields) => ({ id: mintAirtableRecordId(), fields }));
      try {
        const committed = await studioSupabaseCommitOutputContentFirst(
          env, tableId, mintedCreates, { create: true },
        );
        if (!committed?.ok) mintedCreates = [];
      } catch (error) {
        console.warn("supabase create commit failed; canonical Supabase operation unconfirmed", error);
        mintedCreates = [];
      }
    }
  }
  let phase6Minted = [];
  if (phase6Create) {
    const createFields = parseAirtableCreateFields(options?.body);
    if (createFields.length) {
      phase6Minted = createFields.map((fields) => ({ id: mintAirtableRecordId(), fields }));
      try {
        const committed = await studioSupabaseCommitPhase6First(
          env, tableId, phase6Minted, { create: true },
        );
        if (!committed?.ok) phase6Minted = [];
      } catch (error) {
        console.warn("supabase phase6 create commit failed; canonical Supabase operation unconfirmed", error);
        phase6Minted = [];
      }
    }
  }
  let sideRead = null;
  let sideReadAttempted = false;
  if (method === "GET" && studioWriteSource(env) === "supabase") {
    sideReadAttempted = true;
    sideRead = await studioSideTableRead(env, tableId, pathOrParams).catch((error) => {
      console.warn("supabase side-table read failed; canonical Supabase operation unconfirmed", error);
      return null;
    });
  }
  let sideArchive = null;
  if (!sideRead && method !== "GET" && studioWriteSource(env) === "supabase") {
    try {
      const committed = await studioSideTableCommit(env, tableId, method, pathOrParams, options?.body);
      if (committed?.ok && committed.records?.length) sideArchive = committed.records;
    } catch (error) {
      console.warn("supabase side-table commit failed; canonical Supabase operation unconfirmed", error);
    }
  }
  let archiveRecords = null;
  if (method !== "GET") {
    if (legacyExport && outputSorCommitted && mutationRecords.length) archiveRecords = mutationRecords;
    else if (phase6Records.length) archiveRecords = phase6Records;
    else if (createLegacy && mintedCreates.length) archiveRecords = mintedCreates;
    else if (phase6Create && phase6Minted.length) archiveRecords = phase6Minted;
    else if (sideArchive) archiveRecords = sideArchive;
  }
  // Supabase is now the only persistence authority. Legacy URL/credential
  // construction must not exist, even as an exceptional transport fallback.
  let body = {};
  let airtableCommitted = false;
  if (sideRead) {
    body = sideRead;
  } else if (archiveRecords) {
    console.info("Canonical Supabase commit confirmed; no external export", tableId, method);
    const raw = String(options?.body || "");
    body = archiveRecords.length === 1 && !raw.includes('"records"')
      ? archiveRecords[0]
      : { records: archiveRecords };
  } else {
    // Never fabricate an empty list, record deletion, or successful write when
    // no verified canonical Supabase result was returned.
    const table_kind = studioAirtableEgressTableKind(env, tableId);
    console.warn("supabase_only_crud_uncommitted", { table_kind, method });
    throw new HttpError(
      503,
      method === "GET"
        ? "Canonical Supabase read unavailable; no legacy archive fallback."
        : "Canonical Supabase write uncommitted; no legacy archive fallback.",
    );
  }
  // Queue the summary change BEFORE optional Supabase mirror calls so a
  // slow/broken mirror never prevents Home's near-real-time invalidation.
  // Callers that own the post-commit Supabase mirror (Factory approve,
  // schedule regen, calendar save) pass skipSupabaseWriteThrough so Airtable
  // verify under the scheduling lock is not followed by a second in-lock mirror.
  if (method !== "GET") {
    await notifyStudioProfileSummary(env, tableId, method, body).catch((error) => {
      console.warn("profile summary dirty notification failed", error);
    });
  }
  if (mintedCreates.length && airtableCommitted) {
    const airtableRecords = Array.isArray(body?.records) ? body.records : (body?.id ? [body] : []);
    try {
      if (airtableRecords.length) {
        await studioSupabaseCommitOutputContentFirst(env, tableId, airtableRecords, { create: true });
      }
      await releaseMintedAirtableIds(env, tableId, mintedCreates.map((row) => row.id));
    } catch (error) {
      console.warn("supabase minted create adoption failed", tableId, error);
    }
  }
  if (phase6Minted.length && airtableCommitted) {
    const airtableRecords = Array.isArray(body?.records) ? body.records : (body?.id ? [body] : []);
    try {
      if (airtableRecords.length) {
        const identity = await adoptMintedPhase6MediaIds(env, tableId, phase6Minted, airtableRecords);
        if (identity?.ok === false) throw new Error("phase6 media identity adoption failed: " + identity.reason);
        const adopted = await studioSupabaseCommitPhase6First(env, tableId, airtableRecords, { create: true });
        if (!adopted?.ok) throw new Error("phase6 create adoption missing identity");
      }
      await releaseMintedAirtableIds(env, tableId, phase6Minted.map((row) => row.id));
    } catch (error) {
      console.warn("supabase phase6 minted create adoption failed", tableId, error);
    }
  }
  if (options?.skipSupabaseWriteThrough !== true && airtableCommitted) {
    await studioSupabaseWriteThroughAirtableMutation(env, tableId, method, body).catch((error) => {
      console.warn("supabase airtable write-through failed", tableId, error);
    });
  }
  return body;
}

const AIRTABLE_BATCH_LIMIT = 10;

/*__STUDIO_WORKER_EXTRACT:airtableBatchCreate__*/
/*__STUDIO_WORKER_EXTRACT:airtableBatchUpdate__*/
/*__STUDIO_WORKER_EXTRACT:mapPool__*/
/*__STUDIO_WORKER_EXTRACT:clampLimit__*/
/*__STUDIO_WORKER_EXTRACT:listRecords__*/
/*__STUDIO_WORKER_EXTRACT:listRecordsPage__*/
/*__STUDIO_WORKER_EXTRACT:f__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputIsNativePhotoRoute__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputIsNativePhoto__*/
/*__STUDIO_WORKER_EXTRACT:studioNativeStillsNeedLettering__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputNeedsGridCoverForReview__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputHasReviewCover__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputHasReviewableDeliverable__*/
/*__STUDIO_WORKER_EXTRACT:studioClipPublicCdnUrl__*/
/*__STUDIO_WORKER_EXTRACT:item4UrlIsPublicPublishCdn__*/
/*__STUDIO_WORKER_EXTRACT:studioYoutubePublicSourceUrl__*/
/*__STUDIO_WORKER_EXTRACT:mapYoutubePrivateSourceDeskRow__*/
/*__STUDIO_WORKER_EXTRACT:studioYoutubeFailedPrivateSource__*/
/*__STUDIO_WORKER_EXTRACT:studioYoutubePublishAssetKey__*/
/*__STUDIO_WORKER_EXTRACT:studioStageYoutubePublicMp4FromDrive__*/
/*__STUDIO_WORKER_EXTRACT:item4FinishedVideoPreviewKey__*/
/*__STUDIO_WORKER_EXTRACT:item4FinishedMasterPlayUrl__*/
/*__STUDIO_WORKER_EXTRACT:item4NormalizeFinishedPlayUrl__*/
/*__STUDIO_WORKER_EXTRACT:item4FinishedPlayUrlEquivalent__*/
/*__STUDIO_WORKER_EXTRACT:item4UrlIsPublicPlayableVideo__*/
/*__STUDIO_WORKER_EXTRACT:studioNativeClipsArePublicCdn__*/
/*__STUDIO_WORKER_EXTRACT:studioNativeSlidePublicFields__*/
/*__STUDIO_WORKER_EXTRACT:studioUrlLooksLikeImage__*/
/*__STUDIO_WORKER_EXTRACT:studioUrlLooksLikeVideo__*/
/*__STUDIO_WORKER_EXTRACT:studioUrlLooksLikeDriveFile__*/
/*__STUDIO_WORKER_EXTRACT:outputHasVideoFinal__*/
/*__STUDIO_WORKER_EXTRACT:studioMappedPreviewUrl__*/
/*__STUDIO_WORKER_EXTRACT:studioPublicJpegCoverUrl__*/
/*__STUDIO_WORKER_EXTRACT:studioNativeStillPreviewUrl__*/
/*__STUDIO_WORKER_EXTRACT:studioPreviewKind__*/
// Approve used to stamp every platform "Ready to Publish" / TikTok "Ready for Assets"
// even when Scheduled_Post_Date is still in the future. That reads like unfinished
 // asset work when the render is already done and the only wait is the schedule window.
/*__STUDIO_WORKER_EXTRACT:studioArmedPublishStatus__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishHandoffFields__*/
/*__STUDIO_WORKER_EXTRACT:studioPatchExistingNativeSlides__*/
/*__STUDIO_WORKER_EXTRACT:studioEnsureNativePublishSlides__*/
/*__STUDIO_WORKER_EXTRACT:pulseAp0cSlides__*/
/*__STUDIO_WORKER_EXTRACT:studioMixRerenderInProgress__*/
/*__STUDIO_WORKER_EXTRACT:normalizedOutputState__*/
const CONTENT_OUTPUT_TERMINAL_STATES = new Set([
  "Published",
  "Scheduled",
  "Draft Delivered",
  "Skipped",
]);

/*__STUDIO_WORKER_EXTRACT:contentLifecycleFromOutputs__*/
/*__STUDIO_WORKER_EXTRACT:normalizedContentStage__*/
/*__STUDIO_WORKER_EXTRACT:mapIdea__*/
/*__STUDIO_WORKER_EXTRACT:parseIdeaPhotoMatchJson__*/
/*__STUDIO_WORKER_EXTRACT:firstIdeaProductionRequestId__*/
const IDEA_PHOTO_WAIT_TYPES = new Set(["Carousel", "Photo Set", "Feed Post", "Vertical Short Video"]);

/*__STUDIO_WORKER_EXTRACT:ideaPhotoWaitApplies__*/
/*__STUDIO_WORKER_EXTRACT:sortHighConfidenceMatches__*/
/*__STUDIO_WORKER_EXTRACT:selectMatchedPhotos__*/
/*__STUDIO_WORKER_EXTRACT:mapContent__*/
/*__STUDIO_WORKER_EXTRACT:outputProgressMilestoneFloor__*/
/*__STUDIO_WORKER_EXTRACT:outputProgressPercent__*/
/*__STUDIO_WORKER_EXTRACT:platformPublishStatus__*/
/*__STUDIO_WORKER_EXTRACT:cleanMusicDisplayName__*/
/*__STUDIO_WORKER_EXTRACT:selectedVisualClips__*/
/*__STUDIO_WORKER_EXTRACT:outputCreativeAvailable__*/
/*__STUDIO_WORKER_EXTRACT:mapOutput__*/
/*__STUDIO_WORKER_EXTRACT:safeMusicExtension__*/
/*__STUDIO_WORKER_EXTRACT:musicPreviewKey__*/
/*__STUDIO_WORKER_EXTRACT:extractGoogleDriveFileId__*/
/*__STUDIO_WORKER_EXTRACT:googleDriveFileId__*/
/*__STUDIO_WORKER_EXTRACT:googleDriveDownloadUrl__*/
/*__STUDIO_WORKER_EXTRACT:studioMusicLibraryUrlPrefix__*/
/*__STUDIO_WORKER_EXTRACT:isStudioLibraryMusicUrl__*/
/*__STUDIO_WORKER_EXTRACT:studioMusicR2KeyFromUrl__*/
/*__STUDIO_WORKER_EXTRACT:isMusicLibraryFile__*/
/*__STUDIO_WORKER_EXTRACT:isStudioLibraryMusicRecord__*/
/*__STUDIO_WORKER_EXTRACT:mapMusic__*/
/*__STUDIO_WORKER_EXTRACT:findOfficialLogoRecord__*/
/*__STUDIO_WORKER_EXTRACT:fetchGoogleDriveImage__*/
/*__STUDIO_WORKER_EXTRACT:brandLogo__*/
/*__STUDIO_WORKER_EXTRACT:buildIdeasListPayload__*/
/*__STUDIO_WORKER_EXTRACT:listIdeas__*/
/*__STUDIO_WORKER_EXTRACT:airtableFormulaEscape__*/
/*__STUDIO_WORKER_EXTRACT:requestedProfileId__*/
/*__STUDIO_WORKER_EXTRACT:studioNormalizeProfileKey__*/
/*__STUDIO_WORKER_EXTRACT:studioThemeForProfile__*/
/*__STUDIO_WORKER_EXTRACT:studioSettingsPrefixForTheme__*/
const STUDIO_CITY_DESTINATION_KEYS = new Set([
  "FACEBOOK_PAGE_ID",
  "FACEBOOK_PAGE_ACCESS_TOKEN",
  "INSTAGRAM_BUSINESS_ACCOUNT_ID",
  "META_GRAPH_API_ACCESS_TOKEN",
  "YOUTUBE_CHANNEL_ID",
  "YOUTUBE_UPLOAD_SERVICE_URL",
  "YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET",
  "TIKTOK_WORKER_BASE_URL",
]);

/*__STUDIO_WORKER_EXTRACT:studioContentProfileRecordIdForOutput__*/
/*__STUDIO_WORKER_EXTRACT:studioThemeForPublishRecord__*/
/*__STUDIO_WORKER_EXTRACT:studioCityLabel__*/
/*__STUDIO_WORKER_EXTRACT:studioScheduleTimeZoneFromTheme__*/
/*__STUDIO_WORKER_EXTRACT:studioScheduleTimeZoneForProfile__*/
/*__STUDIO_WORKER_EXTRACT:studioScheduleTimeZoneFromPayload__*/
/*__STUDIO_WORKER_EXTRACT:studioScheduleTimeZoneForRecord__*/
/*__STUDIO_WORKER_EXTRACT:normalizeStudioBackgroundColor__*/
/*__STUDIO_WORKER_EXTRACT:studioBackgroundColorForRecord__*/
/*__STUDIO_WORKER_EXTRACT:mapStudioContentProfile__*/
/*__STUDIO_WORKER_EXTRACT:contentProfileFilterFormula__*/
// Keep unfinished / scheduled / draft-delivered rows on Pipeline even after newer
// packages push them past the newest-N window (CI 206 / outputs 887–892 fell off
// when Output_ID crossed ~1034 while the UI only fetched newest 100).
// Fully Published packages stay off this scan so they only appear in Archive when
// they are still inside the newest-N window.
// TikTok Manual Fallback (auth-signature 401 park) must stay open — FIND("Manual Action")
// does not match "Manual Fallback", which is why CI 143 / Output 847 vanished.
const STUDIO_PIPELINE_OPEN_OUTPUT_LIMIT = 1000;
const STUDIO_PIPELINE_OPEN_FIELD_FORMULA = "{Studio_Pipeline_Open}=1";
const STUDIO_PIPELINE_OPEN_LEGACY_FORMULA = 'AND({Test_Run_ID}=BLANK(),{Output_Status}!="Skipped",OR('
  + '{Published_At}=BLANK(),'
  + '{Output_Status}!="Published",'
  + '{Publish_Status}!="Published",'
  + '{Publish_Status}="Failed",'
  + '{Manual_Fallback_Required}=1,'
  + 'FIND("Manual Action",{TikTok_Draft_Status}&""),'
  + 'FIND("Manual Fallback",{TikTok_Draft_Status}&""),'
  + 'FIND("Draft Delivered",{TikTok_Draft_Status}&""),'
  + '{TikTok_Draft_Status}="Ready for Delivery",'
  + '{TikTok_Draft_Status}="Retry Pending"'
  + '))';

/*__STUDIO_WORKER_EXTRACT:studioPipelineOpenOutputFormula__*/
/*__STUDIO_WORKER_EXTRACT:mergePipelineOutputRecords__*/
/*__STUDIO_WORKER_EXTRACT:studioPipelineContentIdsFromOutputs__*/
/*__STUDIO_WORKER_EXTRACT:listPipelineOutputsForContentIds__*/
/*__STUDIO_WORKER_EXTRACT:listPipelineContentByIds__*/
/*__STUDIO_WORKER_EXTRACT:studioApproveAllCandidateFormula__*/
/*__STUDIO_WORKER_EXTRACT:listContentProfileRecords__*/
/*__STUDIO_WORKER_EXTRACT:resolveAuthorizedContentProfiles__*/
/*__STUDIO_WORKER_EXTRACT:resolveFactoryReviewResolveAuthorization__*/
/*__STUDIO_WORKER_EXTRACT:resolveWorkingContentProfile__*/
/*__STUDIO_WORKER_EXTRACT:resolveDefaultContentProfile__*/
/*__STUDIO_WORKER_EXTRACT:listStudioContentProfiles__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileOnboardingHandlers__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileSetupRecordIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileSetupPlatformFromPath__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileSetupBelongsToAuthorization__*/
/*__STUDIO_WORKER_EXTRACT:loadAuthorizedStudioProfileSetupRecord__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileSetupStateFromRecord__*/
/*__STUDIO_WORKER_EXTRACT:loadStudioProfileSetupState__*/
/*__STUDIO_WORKER_EXTRACT:saveStudioProfileSetupState__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileSetupBrandId__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileSetupProfileFields__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileSetupConnectionSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileSetupSummary__*/
/*__STUDIO_WORKER_EXTRACT:listStudioProfileSetups__*/
/*__STUDIO_WORKER_EXTRACT:createStudioProfileSetup__*/
/*__STUDIO_WORKER_EXTRACT:getStudioProfileSetup__*/
/*__STUDIO_WORKER_EXTRACT:patchStudioProfileSetup__*/
/*__STUDIO_WORKER_EXTRACT:updateStudioProfileSetupPlatform__*/
/*__STUDIO_WORKER_EXTRACT:activateStudioProfileSetup__*/
/*__STUDIO_WORKER_EXTRACT:cleanIdeaCreatePayload__*/
/*__STUDIO_WORKER_EXTRACT:createIdea__*/
/*__STUDIO_WORKER_EXTRACT:ideaRecordIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:loadAuthorizedIdea__*/
/*__STUDIO_WORKER_EXTRACT:assertIdeaUnpromoted__*/
/*__STUDIO_WORKER_EXTRACT:assertIdeaNotApproved__*/
/*__STUDIO_WORKER_EXTRACT:cleanIdeaUpdatePayload__*/
/*__STUDIO_WORKER_EXTRACT:updateIdea__*/
/*__STUDIO_WORKER_EXTRACT:holdIdea__*/
/*__STUDIO_WORKER_EXTRACT:restoreIdea__*/
/*__STUDIO_WORKER_EXTRACT:deleteIdea__*/
const PRODUCTION_REQUEST_OUTPUT_TABLE = "Production Request Outputs";

const PRO_OUTPUT_TYPES_BY_PLATFORM = Object.freeze({
  Instagram: new Set(["Reel", "Story", "Single Image", "Carousel"]),
  Facebook: new Set(["Reel", "Story", "Single Image", "Multi-Image Post", "Slideshow Reel"]),
  TikTok: new Set(["Video Draft", "Story", "Single Photo", "Multi-Photo"]),
  YouTube: new Set(["Short", "Standard Video", "Slideshow Video"]),
});

const PRO_OUTPUT_OVERRIDE_TRISTATE = new Set(["Inherit", "Use Profile Default", "Yes", "No"]);
const PRO_OUTPUT_THUMBNAIL_OVERRIDE = new Set(["Inherit", "Use Profile Default", "Yes", "No", "Use photo frame"]);
const PRO_OUTPUT_COUNT_MODES = new Set(["Inherit", "AI decides", "Exact", "Target range"]);
const PRO_OUTPUT_CAROUSEL_IMAGE_MODES = new Set(["Inherit", "Make AI Generated", "Manual Upload"]);
const PRO_OUTPUT_TEXT_MODES = new Set(["Inherit", "AI decides", "Force exact", "AI improve", "Leave blank"]);
const PRO_OUTPUT_PUBLISH_MODES = new Set(["Inherit", "Auto Publish", "Manual Review", "Do Not Publish"]);

/*__STUDIO_WORKER_EXTRACT:productionRequestIdFromOutputsPath__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestOutputIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:makeProductionRequestOutputId__*/
/*__STUDIO_WORKER_EXTRACT:normalizeOutputType__*/
/*__STUDIO_WORKER_EXTRACT:mapProductionRequestOutput__*/
/*__STUDIO_WORKER_EXTRACT:outputRowsForProductionRequest__*/
/*__STUDIO_WORKER_EXTRACT:loadAuthorizedProductionRequestOutput__*/
/*__STUDIO_WORKER_EXTRACT:assertEditableProductionRequest__*/
/*__STUDIO_WORKER_EXTRACT:listProductionRequestOutputs__*/
/*__STUDIO_WORKER_EXTRACT:syncProductionRequestOutputs__*/
/*__STUDIO_WORKER_EXTRACT:cleanProductionRequestOutputPatch__*/
/*__STUDIO_WORKER_EXTRACT:getProductionRequestOutput__*/
/*__STUDIO_WORKER_EXTRACT:updateProductionRequestOutput__*/
const ITEM4_MEDIA_PUBLIC_BASE = "https://media.chicagoshining.com";
const STUDIO_CHICAGO_WATERMARK_MEDIA_ASSET_ID = "recTnq3abS2rcsTzK";
const STUDIO_CHICAGO_WATERMARK_R2_KEY = "studio/previews/branding/chicagoshining-watermark.png";
const STUDIO_CHICAGO_WATERMARK_PUBLIC_URL = "https://studio.chicagoshining.com/api/public/branding/watermark.png";
const ITEM4_MAPPING_TABLE = "Platform Output Mappings";
const ITEM4_MAX_FILES_PER_UPLOAD_REQUEST = 60;
const ITEM4_MAX_FILE_BYTES = 25 * 1024 * 1024;
const ITEM4_MAX_TOTAL_BYTES = 150 * 1024 * 1024;
const ITEM4_MAX_CLIP_FILE_BYTES = 200 * 1024 * 1024;
const ITEM4_FINISHED_VIDEO_HARD_MAX_BYTES = Math.round(1.5 * 1024 * 1024 * 1024);
const ITEM4_LARGE_UPLOAD_PART_BYTES = 16 * 1024 * 1024;
const ITEM4_COMPRESS_THRESHOLD_BYTES = 100 * 1024 * 1024;
const ITEM4_MAX_MIXED_TOTAL_BYTES = 1500 * 1024 * 1024;
const ITEM4_CLIP_INPUTS = Object.freeze(["photos-and-clips", "video-clips"]);
const ITEM4_NATIVE_STILL_OUTPUTS = Object.freeze({
  Instagram: Object.freeze(["Single Image", "Carousel"]),
  Facebook: Object.freeze(["Single Image", "Multi-Image Post"]),
  TikTok: Object.freeze(["Single Photo", "Multi-Photo"]),
});
const ITEM4_VIDEO_DEFAULTS = Object.freeze({
  Instagram: "Reel",
  Facebook: "Reel",
  TikTok: "Video Draft",
  YouTube: "Short",
});

const ITEM4_RATIO_SPECS = Object.freeze({
  "4:5": Object.freeze({ width: 1080, height: 1350 }),
  "9:16": Object.freeze({ width: 1080, height: 1920 }),
  "1:1": Object.freeze({ width: 1080, height: 1080 }),
  "16:9": Object.freeze({ width: 1920, height: 1080 }),
});

const ITEM4_PLAN_SPECS = Object.freeze({
  Instagram: Object.freeze({
    default_output_type: "Reel",
    options: Object.freeze({
      "Carousel": { mapping_type: "Instagram Carousel", format: "Carousel", rationale: "Optional. Publishes a silent swipeable 4:5 Instagram carousel with no music or voiceover." },
      "Reel": { mapping_type: "Instagram Reel", format: "Vertical Short Video", rationale: "Default. Renders the photos as a 9:16 Instagram Reel with music and voiceover." },
      "Single Image": { mapping_type: "Instagram Feed Post", format: "Feed Post", rationale: "Use one hero photo as a feed post." },
      "Story": { mapping_type: "Instagram Story", format: "Story", rationale: "Companion 10-second 9:16 Story from the first photo, with a slight zoom and the same music. After the main post is live, the Story can link through to that Reel or feed post." },
    }),
  }),
  Facebook: Object.freeze({
    default_output_type: "Slideshow Reel",
    options: Object.freeze({
      "Multi-Image Post": { mapping_type: "Facebook Photo Set", format: "Photo Set", rationale: "Optional. Publishes a silent native Facebook multi-photo so people can swipe each still. No music or voiceover." },
      "Slideshow Reel": { mapping_type: "Facebook Reel", format: "Vertical Short Video", rationale: "Default. Renders the same photos as a 9:16 Facebook Reel with music and voiceover." },
      "Reel": { mapping_type: "Facebook Reel", format: "Vertical Short Video", rationale: "Creates a 9:16 Facebook Reel from shot video, not from a photo set." },
      "Single Image": { mapping_type: "Facebook Post", format: "Feed Post", rationale: "Use one hero photo as a Facebook post." },
      "Story": { mapping_type: "Facebook Story", format: "Story", rationale: "Companion 10-second 9:16 Story from the first photo, with a slight zoom and the same music. After the main post is live, the Story can link through to that Reel or photo post." },
    }),
  }),
  TikTok: Object.freeze({
    default_output_type: "Multi-Photo",
    options: Object.freeze({
      "Multi-Photo": { mapping_type: "TikTok Slideshow", format: "Photo Set", rationale: "Uses TikTok's photo/slideshow experience with a 9:16 safe presentation." },
      "Video Draft": { mapping_type: "TikTok Video", format: "Vertical Short Video", rationale: "Renders the source photos as a 9:16 TikTok video draft." },
      "Single Photo": { mapping_type: "TikTok Slideshow", format: "Feed Post", rationale: "Use one hero photo as a TikTok photo post." },
    }),
  }),
  YouTube: Object.freeze({
    default_output_type: "Slideshow Video",
    options: Object.freeze({
      "Slideshow Video": { mapping_type: "YouTube Short", format: "Vertical Short Video", rationale: "Renders the five photos into a 9:16 YouTube Short." },
      "Short": { mapping_type: "YouTube Short", format: "Vertical Short Video", rationale: "Creates a 9:16 YouTube Short from the photo sequence." },
      "Standard Video": { mapping_type: "YouTube Longform", format: "Longform Video", rationale: "Creates a 16:9 standard YouTube video." },
    }),
  }),
});

/*__STUDIO_WORKER_EXTRACT:item4ParseJson__*/
/*__STUDIO_WORKER_EXTRACT:item4RequestIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:item4AssetIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:item4SafeFileName__*/
/*__STUDIO_WORKER_EXTRACT:item4FileExtension__*/
/*__STUDIO_WORKER_EXTRACT:item4IsHeicFile__*/
/*__STUDIO_WORKER_EXTRACT:item4IsSupportedImageFile__*/
/*__STUDIO_WORKER_EXTRACT:item4IsSupportedVideoFile__*/
/*__STUDIO_WORKER_EXTRACT:item4IsClipInputKind__*/
/*__STUDIO_WORKER_EXTRACT:item4LooksLikeVideoAsset__*/
/*__STUDIO_WORKER_EXTRACT:item4AssetCompressionPending__*/
/*__STUDIO_WORKER_EXTRACT:item4AssetsNeedStudioCompress__*/
/*__STUDIO_WORKER_EXTRACT:item4HealStaleCompressionAssets__*/
/*__STUDIO_WORKER_EXTRACT:item4HasVideoMasters__*/
/*__STUDIO_WORKER_EXTRACT:item4AssetMediaKind__*/
/*__STUDIO_WORKER_EXTRACT:item4LooksLikeImagePreviewUrl__*/
/*__STUDIO_WORKER_EXTRACT:item4IsClipPosterFile__*/
/*__STUDIO_WORKER_EXTRACT:item4PutClipPoster__*/
/*__STUDIO_WORKER_EXTRACT:item4GoogleAccessToken__*/
/*__STUDIO_WORKER_EXTRACT:studioFetchAuthenticatedDriveImageBytes__*/
/*__STUDIO_WORKER_EXTRACT:studioEnsurePublicChicagoWatermark__*/
/*__STUDIO_WORKER_EXTRACT:publicChicagoShiningWatermark__*/
/*__STUDIO_WORKER_EXTRACT:item4FetchDriveThumbnailBytes__*/
/*__STUDIO_WORKER_EXTRACT:item4StampAssetPoster__*/
/*__STUDIO_WORKER_EXTRACT:item4BuildClipPostersLocally__*/
/*__STUDIO_WORKER_EXTRACT:item4PlayableMediaUrl__*/
/*__STUDIO_WORKER_EXTRACT:item4VideoStreamPath__*/
/*__STUDIO_WORKER_EXTRACT:item4VideoVariantReady__*/
/*__STUDIO_WORKER_EXTRACT:item4IsNativeStillOutput__*/
/*__STUDIO_WORKER_EXTRACT:item4NormalizedMimeType__*/
/*__STUDIO_WORKER_EXTRACT:item4AssetManifest__*/
/*__STUDIO_WORKER_EXTRACT:item4NormalizeSlideCaptions__*/
/*__STUDIO_WORKER_EXTRACT:item4ApplySlideCaptions__*/
/*__STUDIO_WORKER_EXTRACT:item4JoinedSlideCaptions__*/
/*__STUDIO_WORKER_EXTRACT:item4RequestedCaptionIsSlideDump__*/
const ITEM4_LEFTOVER_OVERLAYS = new Set([
  "rainy downtown chicago",
  "chicago loop",
  "michigan avenue in the rain",
  "the chicago riverwalk",
]);

/*__STUDIO_WORKER_EXTRACT:item4IsLeftoverOverlayText__*/
/*__STUDIO_WORKER_EXTRACT:item4OutputHasLeftoverOverlay__*/
/*__STUDIO_WORKER_EXTRACT:item4PreferredOverlayText__*/
/*__STUDIO_WORKER_EXTRACT:item4UnletteredClipUrl__*/
/*__STUDIO_WORKER_EXTRACT:item4FillAiOverlayFallbacks__*/
/*__STUDIO_WORKER_EXTRACT:item4OverlayCaptionBySourceId__*/
/*__STUDIO_WORKER_EXTRACT:studioRepairLeftoverNativeLettering__*/
/*__STUDIO_WORKER_EXTRACT:studioBurnedInOverlayPosition__*/
/*__STUDIO_WORKER_EXTRACT:phase6DefaultOverlayPosition__*/
const STUDIO_SHARED_VERTICAL_SHORT_TYPES = new Set(["Reel", "Short", "Video Draft"]);

/*__STUDIO_WORKER_EXTRACT:studioSharedVerticalShortOutput__*/
/*__STUDIO_WORKER_EXTRACT:studioSiblingVerticalShortOutputs__*/
/*__STUDIO_WORKER_EXTRACT:studioSharedAudioMixFieldNames__*/
/*__STUDIO_WORKER_EXTRACT:studioPickSharedAudioMixFields__*/
/*__STUDIO_WORKER_EXTRACT:studioSharedRenderRerenderFields__*/
/*__STUDIO_WORKER_EXTRACT:studioPatchSiblingVerticalShortOutputs__*/
/*__STUDIO_WORKER_EXTRACT:item4PhotoOverlayFromCaption__*/
const ITEM4_MEDIA_ASSET_TABLE = "tblSITCujCsJTNcDe";

/*__STUDIO_WORKER_EXTRACT:item4MasterTransferId__*/
/*__STUDIO_WORKER_EXTRACT:item4MasterQueueRows__*/
/*__STUDIO_WORKER_EXTRACT:item4UpsertMasterQueue__*/
/*__STUDIO_WORKER_EXTRACT:item4FindMasterMediaAsset__*/
/*__STUDIO_WORKER_EXTRACT:item4CreateMasterMediaAsset__*/
/** Stamp Content_Profile on a Media Asset that was created without one (AI masters). */
/*__STUDIO_WORKER_EXTRACT:item4EnsureMediaAssetContentProfile__*/
/*__STUDIO_WORKER_EXTRACT:item4SanitizeStudioImageMediaAsset__*/
/*__STUDIO_WORKER_EXTRACT:item4ReconcileMasterAuthority__*/
/*__STUDIO_WORKER_EXTRACT:item4UpdateRequestState__*/
/*__STUDIO_WORKER_EXTRACT:getItem4MasterAssets__*/
/*__STUDIO_WORKER_EXTRACT:item4LargeUploadSessionIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:item4LargeUploadPartNumberFromPath__*/
/*__STUDIO_WORKER_EXTRACT:item4FindLargeUploadDraft__*/
/*__STUDIO_WORKER_EXTRACT:createItem4LargeVideoUploadSession__*/
/*__STUDIO_WORKER_EXTRACT:uploadItem4LargeVideoPart__*/
/*__STUDIO_WORKER_EXTRACT:completeItem4LargeVideoUploadSession__*/
/*__STUDIO_WORKER_EXTRACT:abortItem4LargeVideoUploadSession__*/
/*__STUDIO_WORKER_EXTRACT:uploadItem4MasterAssets__*/
/*__STUDIO_WORKER_EXTRACT:reorderItem4MasterAssets__*/
/*__STUDIO_WORKER_EXTRACT:deleteItem4MasterAsset__*/
/*__STUDIO_WORKER_EXTRACT:uploadItem4ClipPoster__*/
/**
 * Idea ↔ library still matching.
 *
 * Contract for future automation (auto-ideas from new photos):
 * - high  → safe to auto-attach: named place on Location/Asset Name, or a
 *   subject word on Location/Asset Name, or two subject words in metadata
 * - medium → show in picker unchecked; do not auto-attach
 * - low/none → omit unless the operator searched
 *
 * Same-day intake alone is never enough — that mixed Andersonville with Pilsen.
 * One generic summary noun (cars, ride) is never enough — that mixed CTA with Andersonville.
 */
const IDEA_LIBRARY_STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "this", "that", "into", "over", "onto",
  "your", "their", "about", "then", "than", "when", "what", "where", "there",
  "here", "have", "has", "had", "are", "was", "were", "will", "can", "our",
  "idea", "photo", "photos", "image", "images", "still", "stills",
]);

const IDEA_LIBRARY_WEAK_TOKENS = new Set([
  "chicago", "street", "streets", "neighborhood", "urban", "city", "town",
  "north", "south", "east", "west", "side", "stroll", "walk", "walking",
  "scene", "scenes", "local", "color", "colorful", "building", "buildings",
  "brick", "sidewalk", "tables", "patio", "storefront", "storefronts",
  "museum", "american", "commercial", "outdoor", "dining", "public",
  "car", "cars", "ride", "rides", "riding", "look", "looks", "looking",
  "visitor", "visitors", "actually", "crush", "picture", "pictures",
  "show", "they", "tap", "before", "first", "timer", "station", "stations",
  "people", "person", "parked", "traffic",
]);

const IDEA_LIBRARY_SHORT_SUBJECTS = new Set(["cta"]);

/** Mirrored from idea-photo-wait.mjs — transit brands stay in the scan with place keys. */
const IDEA_LIBRARY_BRAND_SUBJECTS = new Set([
  "cta", "metra", "amtrak", "pace", "divvy", "uber", "lyft",
]);
// A neighborhood label must not hide images about a distinctive named subject.
// Keep this conservative: generic words such as "walk", "night", "street"
// still cannot broaden a Greenwich Village scan to unrelated NYC pictures.
const IDEA_LIBRARY_DISTINCTIVE_SUBJECTS = new Set([
  "jazz", "blues", "comedy", "opera", "theater", "theatre",
  "sushi", "ramen", "pizza", "speakeasy",
]);


const IDEA_LIBRARY_NAMED_PLACES = [
  "andersonville", "bridgeport", "bronzeville", "bucktown", "chinatown",
  "edgewater", "fulton market", "garfield park", "gold coast", "grant park",
  "humboldt park", "hyde park", "lakeview", "lincoln park", "lincoln square",
  "logan square", "the loop", "magnificent mile", "millennium park",
  "museum campus", "navy pier", "near north side", "old town", "pilsen",
  "printers row", "ravenswood", "river north", "rogers park", "south loop",
  "streeterville", "ukrainian village", "uptown", "west loop", "wicker park",
  "central park", "times square", "brooklyn bridge", "statue of liberty",
  "high line", "washington square", "bryant park", "grand central",
  "one world trade", "santa monica pier", "griffith observatory",
  "venice beach", "venice canals", "rodeo drive", "hollywood sign",
];

/*__STUDIO_WORKER_EXTRACT:ideaLibraryTokens__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryStrongTokens__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryHasToken__*/
/**
 * Operator typeahead / library search: whole-word or word-start prefix so
 * "museu" and "Museum" both find "museum". Place/auto-match still uses
 * whole-word `ideaLibraryHasToken`.
 */
/*__STUDIO_WORKER_EXTRACT:ideaLibrarySearchHit__*/
/** Airtable FIND keys for operator-typed search (keep weak tokens like museum). */
/*__STUDIO_WORKER_EXTRACT:ideaLibrarySearchFilterKeys__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryTokenForms__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryFieldHits__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryNamedPlaceKeys__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryMatchKeys__*/
/** Place anchors plus brand/transit subjects (Metra/CTA) so station locations do not hide title brands. */
/*__STUDIO_WORKER_EXTRACT:ideaLibraryFilterKeys__*/
/** Named places plus operator search. Title nouns like cars/ride are subjects, not places. */
/*__STUDIO_WORKER_EXTRACT:ideaLibraryPlaceKeys__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryAirtableEscape__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryNamePhraseFormula__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryFilterFormula__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryVideoFilterFormula__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryHaystack__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryIntakeDate__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryFileBytes__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryIsEligibleVideo__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryIsEligibleImage__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryRankAsset__*/
/*__STUDIO_WORKER_EXTRACT:mapIdeaLibraryAsset__*/
/*__STUDIO_WORKER_EXTRACT:getMediaLibraryStills__*/
/*__STUDIO_WORKER_EXTRACT:getIdeaLibrarySuggestions__*/
/*__STUDIO_WORKER_EXTRACT:reviewOrOverrideExistingIdeaPhoto__*/
/*__STUDIO_WORKER_EXTRACT:ideaLibraryRejectReason__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileRequiresChicagoWatermark__*/
/*__STUDIO_WORKER_EXTRACT:item4ProductionProfileRecord__*/
/*__STUDIO_WORKER_EXTRACT:studioAssetHasChicagoWatermark__*/
/*__STUDIO_WORKER_EXTRACT:studioAssetSourceDriveId__*/
/*__STUDIO_WORKER_EXTRACT:ensureChicagoWatermarkedLibraryAssetForProfile__*/
/*__STUDIO_WORKER_EXTRACT:ensureChicagoWatermarkedLibraryAsset__*/
/*__STUDIO_WORKER_EXTRACT:attachItem4LibraryAssets__*/
/*__STUDIO_WORKER_EXTRACT:attachItem4LibraryAssetIds__*/
const ITEM4_FBS1_SCENARIO_ID = 5816409;
const ITEM4_FBS1_EXPECTED_WEBHOOK_ID = 2639647;

/*__STUDIO_WORKER_EXTRACT:item4EnsureFacebookSlideshowVoiceoverPayload__*/
/*__STUDIO_WORKER_EXTRACT:item4DynamicRationale__*/
/*__STUDIO_WORKER_EXTRACT:item4FallbackAspectRatio__*/
/*__STUDIO_WORKER_EXTRACT:item4MappingIndex__*/
/*__STUDIO_WORKER_EXTRACT:item4PhotoCountKind__*/
/*__STUDIO_WORKER_EXTRACT:item4ParseEzOrigin__*/
/*__STUDIO_WORKER_EXTRACT:item4MasterLooksLikeVideo__*/
/*__STUDIO_WORKER_EXTRACT:studioRewriteFinishedOriginNotes__*/
/*__STUDIO_WORKER_EXTRACT:studioRewriteClipOriginNotes__*/
/*__STUDIO_WORKER_EXTRACT:studioFinishedOriginKind__*/
/*__STUDIO_WORKER_EXTRACT:item4PlanHasVideo__*/
/*__STUDIO_WORKER_EXTRACT:studioNormalizeFinishedOriginKind__*/
/*__STUDIO_WORKER_EXTRACT:studioIsFinishedPassthrough__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputTypeLabel__*/
/** Full finished-video file passthrough (Reels/Shorts/TikTok). Stories use a short Remotion teaser instead. */
/*__STUDIO_WORKER_EXTRACT:studioIsFinishedVideoFilePassthrough__*/
/*__STUDIO_WORKER_EXTRACT:item4FinishedStoryTeaserReady__*/
/*__STUDIO_WORKER_EXTRACT:item4FinishedPublicUrl__*/
/*__STUDIO_WORKER_EXTRACT:item4FinishedMasterReady__*/
/*__STUDIO_WORKER_EXTRACT:item4FinishedVideoMastersReady__*/
/*__STUDIO_WORKER_EXTRACT:studioFinishedVariantsSkipped__*/
const STUDIO_SCHEDULE_GAP_MS = 3 * 60 * 60 * 1000;

/*__STUDIO_WORKER_EXTRACT:studioScheduleMs__*/
/*__STUDIO_WORKER_EXTRACT:studioScheduleConflicts__*/
/*__STUDIO_WORKER_EXTRACT:studioNextOpenScheduleIso__*/
const STUDIO_OCCUPIED_CACHE_MS = 45 * 1000;
// Profile × platform × output-type lanes × (3 MAE + overflow) × up to 30 days.
// Headroom stays under a full horizon calendar so the nearest sort cannot
// drop day-1 mornings while ancient rows still fit in the page.
const STUDIO_OCCUPIED_LIST_LIMIT = 1200;
const STUDIO_OCCUPIED_LOOKBACK_MS = 12 * 60 * 60 * 1000;
// The MAE setting can be 90 days while its default is 30. Scan the entire
// supported horizon (plus a local-day/DST boundary) when reserving a slot.
// Otherwise day 31-90 appears empty and Factory double-books those dates.
const STUDIO_OCCUPIED_HORIZON_MS = (MAE_SCHEDULE_HORIZON_MAX + 2) * 24 * 60 * 60 * 1000;

/*__STUDIO_WORKER_EXTRACT:studioOccupiedDateInWindowFormula__*/
/*__STUDIO_WORKER_EXTRACT:studioOccupiedLinkedIds__*/
/*__STUDIO_WORKER_EXTRACT:studioOccupiedCacheKey__*/
/*__STUDIO_WORKER_EXTRACT:studioOccupiedRowMatchesProfile__*/
/*__STUDIO_WORKER_EXTRACT:studioOccupiedFilterFormula__*/
const studioOccupiedScheduleCaches = new Map();

/*__STUDIO_WORKER_EXTRACT:studioOccupiedCacheSlot__*/
/*__STUDIO_WORKER_EXTRACT:studioInvalidateOccupiedScheduleCache__*/
/*__STUDIO_WORKER_EXTRACT:studioOccupiedMsFromRow__*/
/*__STUDIO_WORKER_EXTRACT:studioLoadOccupiedScheduleRows__*/
/*__STUDIO_WORKER_EXTRACT:studioLoadOccupiedSchedules__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishScheduleFields__*/
/*__STUDIO_WORKER_EXTRACT:studioStorySiblingStamp__*/
/*__STUDIO_WORKER_EXTRACT:studioResolveStoryPublishIso__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishScheduledMs__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishIsDue__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishCanDispatchNow__*/
/*__STUDIO_WORKER_EXTRACT:studioPromoteDuePublishStatus__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishHeldUntilIso__*/
/*__STUDIO_WORKER_EXTRACT:item4EffectivePhotoCount__*/
/*__STUDIO_WORKER_EXTRACT:item4StudioDirectiveYes__*/
/*__STUDIO_WORKER_EXTRACT:item4ThumbnailSource__*/
/*__STUDIO_WORKER_EXTRACT:item4UrlIsStudioPhotoCrop__*/
/*__STUDIO_WORKER_EXTRACT:studioUrlLooksLikeVideoFile__*/
/*__STUDIO_WORKER_EXTRACT:studioUrlLooksLikeDriveFetch__*/
/*__STUDIO_WORKER_EXTRACT:studioAiThumbnailUrl__*/
/*__STUDIO_WORKER_EXTRACT:studioNeedsAiThumbnail__*/
/*__STUDIO_WORKER_EXTRACT:studioStampParentAiCoverOnOutput__*/
// "Ready for Voiceover" is the P2 selector. A cover write that overwrites it with
// "Thumbnail Ready" while Voiceover_URL is blank turns narration off and leaves R4
// returning waiting_for_voiceover forever (Output 432 / CI 137). Keep the
// selector until the voiceover exists.
/*__STUDIO_WORKER_EXTRACT:studioCoverContentStatusFields__*/
/*__STUDIO_WORKER_EXTRACT:studioEnsurePublicAiCover__*/
/*__STUDIO_WORKER_EXTRACT:studioStampPackageReviewCovers__*/
/*__STUDIO_WORKER_EXTRACT:studioHealRfrMissingDeliverable__*/
/*__STUDIO_WORKER_EXTRACT:item4StudioThumbnailPrompt__*/
/*__STUDIO_WORKER_EXTRACT:item4SlideImageUrl__*/
/*__STUDIO_WORKER_EXTRACT:item4PackageOverrides__*/
/** Infer video vs slides package when /plan omits package and notes lack ez-package=. */
/*__STUDIO_WORKER_EXTRACT:item4ResolvePackageId__*/
/*__STUDIO_WORKER_EXTRACT:item4DefaultOutputType__*/
/*__STUDIO_WORKER_EXTRACT:item4CanonicalOutputType__*/
/*__STUDIO_WORKER_EXTRACT:item4IsCompanionOutputType__*/
/*__STUDIO_WORKER_EXTRACT:item4IsUnsupportedCompanion__*/
const ITEM4_STORY_TEASER_SECONDS = 10;
const ITEM4_SINGLE_STILL_SECONDS = 5;

/*__STUDIO_WORKER_EXTRACT:item4ResolvedVideoDurationSeconds__*/
/*__STUDIO_WORKER_EXTRACT:item4CompanionStoryFields__*/
/*__STUDIO_WORKER_EXTRACT:item4RowHasPlatformOutput__*/
/*__STUDIO_WORKER_EXTRACT:item4PlatformOutputHasPublishedIdentity__*/
/*__STUDIO_WORKER_EXTRACT:item4ReconcileCreatedPlatformOutput__*/
/*__STUDIO_WORKER_EXTRACT:item4CollapseDuplicatePlanOutputs__*/
/*__STUDIO_WORKER_EXTRACT:item4NormalizePlanExtras__*/
/*__STUDIO_WORKER_EXTRACT:item4PlanChoice__*/
/*__STUDIO_WORKER_EXTRACT:item4PlanItemFromChoice__*/
/*__STUDIO_WORKER_EXTRACT:item4ReconcilePlanWithEnabledOutputs__*/
/*__STUDIO_WORKER_EXTRACT:item4DisableUnsupportedCompanions__*/
/*__STUDIO_WORKER_EXTRACT:item4ReconcileEnabledPlanOutputs__*/
/*__STUDIO_WORKER_EXTRACT:acquireAzOutputLock__*/
/*__STUDIO_WORKER_EXTRACT:finishedEnabledKeysFromRows__*/
/*__STUDIO_WORKER_EXTRACT:item4SyncPlanOutputs__*/
/*__STUDIO_WORKER_EXTRACT:buildItem4OutputPlan__*/
/*__STUDIO_WORKER_EXTRACT:getItem4OutputPlan__*/
const ITEM4_VARIANT_QUEUE_TABLE = "tblBZLXPd1p2NRWRK";
const ITEM4_SMV1_SCENARIO_ID = 5894885;
const ITEM4_VARIANT_RECIPE_VERSION = "fill-crop-v2";
const ITEM4_DRAIN_POST_BUDGET_MS = 20000;
const ITEM4_DRAIN_STATUS_BUDGET_MS = 12000;
const ITEM4_DRAIN_BACKGROUND_BUDGET_MS = 90000;
const ITEM4_DRAIN_PROMOTE_BUDGET_MS = 180000;
const IDEA_LIBRARY_SCAN_LIMIT = 500;
const IDEA_LIBRARY_PLACE_FILTER_LIMIT = 250;
const ITEM4_DRAIN_CRON_BUDGET_MS = 90000;
const ITEM4_SMV1_BASE_ELIGIBILITY_FORMULA = 'OR(AND({Asset_Kind}="Master Original",{Transfer_Status}="Pending"),AND({Asset_Kind}="Platform Variant",OR({Transfer_Status}="Pending",{Transfer_Status}="Drive Uploaded")),AND(OR({Asset_Kind}="Master Original",{Asset_Kind}="Platform Variant"),{Transfer_Status}="Ready",{Preview_Status}="Pending"))';
const ITEM4_SMV1_PRODUCTION_FORMULA = `AND({Test_Run_ID}=BLANK(),${ITEM4_SMV1_BASE_ELIGIBILITY_FORMULA})`;
// Cron must also see Master Original rows stuck at Drive Uploaded — those need
// Studio API reconciliation, not another SMV1 upload. SMV1's own selector stays
// on Pending-only masters so it does not re-upload.
const ITEM4_QUEUE_DRAIN_SCAN_FORMULA = 'AND({Test_Run_ID}=BLANK(),OR(AND({Asset_Kind}="Master Original",OR({Transfer_Status}="Pending",{Transfer_Status}="Drive Uploaded",{Transfer_Status}="Processing")),AND({Asset_Kind}="Platform Variant",OR({Transfer_Status}="Pending",{Transfer_Status}="Drive Uploaded",{Transfer_Status}="Processing")),AND(OR({Asset_Kind}="Master Original",{Asset_Kind}="Platform Variant"),{Transfer_Status}="Ready",{Preview_Status}="Pending")))';
const ITEM4_P3_SCENARIO_ID = 5531703;
const ITEM4_P3_WEBHOOK_URL = ""; // Make.com retired
const ITEM4_P2_SCENARIO_ID = 5530955;
const ITEM4_P2_WEBHOOK_URL = ""; // Make.com retired
const STUDIO_P1_SCENARIO_ID = 5528742;
const ITEM4_C2_SCENARIO_ID = 5582071;
const ITEM4_C2_WEBHOOK_URL = ""; // Make.com retired
const ITEM4_SAI1_SCENARIO_ID = 6023816;
const ITEM4_SAI1_WEBHOOK_URL = ""; // Make.com retired
const ITEM4_R2_SCENARIO_ID = 5569495;
const ITEM4_R2_SOURCE_GUARD_NAME = "R2 - Auto Asset Selection v6.2 - Studio + Legacy Explicit Eligibility";
const ITEM4_P3_SOURCE_AUTHORITY_NAME = "P3 - Platform Output Generation v4.7 - Studio Exact Source Lock + Correct R2 Queue State";
const STUDIO_AP0_SCENARIO_ID = 5612096;
const STUDIO_AP1_IG_SCENARIO_ID = 5862882;
const STUDIO_AP1_IGS_SCENARIO_ID = 5612664;
const STUDIO_AP1_IGS_POLL_SCENARIO_ID = 5845193;
const STUDIO_FBS1_SCENARIO_ID = 5816409;
const STUDIO_FBS2_SCENARIO_ID = 5816495;
const STUDIO_FBS3_SCENARIO_ID = 5816502;
const STUDIO_FBS4_SCENARIO_ID = 5816520;
const STUDIO_YT0_SCENARIO_ID = 5823572;
const STUDIO_YTP1_SCENARIO_ID = 5830810;
const STUDIO_YTS1_SCENARIO_ID = 5830609;
const STUDIO_YTS2_SCENARIO_ID = 5830616;
const STUDIO_YTS3_SCENARIO_ID = 5830623;
const STUDIO_YT_ORCH_SCENARIO_ID = 5823581;
const STUDIO_TTD0_SCENARIO_ID = 5806658;
const STUDIO_TTD1_SCENARIO_ID = 5806644;
const STUDIO_TTD2_SCENARIO_ID = 5806597;
const STUDIO_TTD3_SCENARIO_ID = 5806570;
const STUDIO_TTD4_SCENARIO_ID = 5806518;
const STUDIO_TTD_ORCH_SCENARIO_ID = 5806668;
const STUDIO_FB0_SCENARIO_ID = 5813436;
const STUDIO_FB1_SCENARIO_ID = 5813463;
const STUDIO_FB2_SCENARIO_ID = 5813487;
const STUDIO_FB2R_SCENARIO_ID = 5813511;
const STUDIO_FB3_SCENARIO_ID = 5813534;
const STUDIO_FB_ORCH_SCENARIO_ID = 5813561;
/*__STUDIO_WORKER_EXTRACT:studioFacebookGraphPublishHeld__*/
const STUDIO_AP0C_SCENARIO_ID = 5786899;
const STUDIO_AP1C_SCENARIO_ID = 5790745;
const STUDIO_AP2C_SCENARIO_ID = 5791231;
const STUDIO_AP3C_SCENARIO_ID = 5791273;
const STUDIO_AP3P_SCENARIO_ID = 5791336;
const STUDIO_AP4C_SCENARIO_ID = 5791356;
const STUDIO_AP4R_SCENARIO_ID = 5791396;
const STUDIO_AP5C_SCENARIO_ID = 5791424;
const STUDIO_AP_CAR_ORCH_SCENARIO_ID = 5791537;
const STUDIO_IG_ORCH_SCENARIO_ID = 5864632;



/*__STUDIO_WORKER_EXTRACT:item4VariantManifest__*/
/*__STUDIO_WORKER_EXTRACT:item4CoverStillUrl__*/
/*__STUDIO_WORKER_EXTRACT:item4PlanRatios__*/
/*__STUDIO_WORKER_EXTRACT:item4CoverExtraRatios__*/
/*__STUDIO_WORKER_EXTRACT:item4RequiredRatios__*/
/*__STUDIO_WORKER_EXTRACT:item4CoverHeroAsset__*/
/*__STUDIO_WORKER_EXTRACT:item4RatiosForAsset__*/
/*__STUDIO_WORKER_EXTRACT:item4ExpectedVariantKeys__*/
/*__STUDIO_WORKER_EXTRACT:item4VariantRatioKey__*/
/*__STUDIO_WORKER_EXTRACT:item4VariantTargetFileName__*/
/*__STUDIO_WORKER_EXTRACT:item4NormalizedCrop__*/
/*__STUDIO_WORKER_EXTRACT:item4CropStyleToken__*/
/*__STUDIO_WORKER_EXTRACT:item4CropTransferSuffix__*/
/*__STUDIO_WORKER_EXTRACT:item4MergeAssetCrops__*/
/*__STUDIO_WORKER_EXTRACT:item4QueueTransferId__*/
/*__STUDIO_WORKER_EXTRACT:item4QueueStatus__*/
/*__STUDIO_WORKER_EXTRACT:item4QueueRowHasAuthority__*/
/*__STUDIO_WORKER_EXTRACT:item4QueueRowCountsReady__*/
/*__STUDIO_WORKER_EXTRACT:item4QueueErrorIsTransient__*/
/*__STUDIO_WORKER_EXTRACT:item4RequeueTransientVariantFailures__*/
// Quality Agent / Worker heal: same effect as Production "Retry remaining" —
// requeue every Failed/Error crop that still lacks Drive authority so large
// frame batches do not park until a human clicks the button.
/*__STUDIO_WORKER_EXTRACT:item4RequeueFailedVariantsForHeal__*/
/*__STUDIO_WORKER_EXTRACT:item4RequeueStaleProcessing__*/
/*__STUDIO_WORKER_EXTRACT:item4QueueMediaAssetId__*/
/*__STUDIO_WORKER_EXTRACT:item4QueueDriveFileId__*/
/*__STUDIO_WORKER_EXTRACT:item4OutputIdsForRatio__*/
/*__STUDIO_WORKER_EXTRACT:item4SameRecordIds__*/
/*__STUDIO_WORKER_EXTRACT:item4RelinkVariantQueueOutputs__*/
/*__STUDIO_WORKER_EXTRACT:item4VariantQueueRows__*/
/*__STUDIO_WORKER_EXTRACT:syncMiamiTikTokPipelineSecret__*/
/*__STUDIO_WORKER_EXTRACT:item4PipelineSetting__*/
/*__STUDIO_WORKER_EXTRACT:item4UpsertVariantQueue__*/
/*__STUDIO_WORKER_EXTRACT:item4Smv1FormulaQuoted__*/
/*__STUDIO_WORKER_EXTRACT:item4Smv1ExactTestFormula__*/
/*__STUDIO_WORKER_EXTRACT:item4Smv1ExactRequestFormula__*/
/*__STUDIO_WORKER_EXTRACT:item4QueueRowIsOutstanding__*/
/*__STUDIO_WORKER_EXTRACT:pipelineStageBackend__*/
/*__STUDIO_WORKER_EXTRACT:cadenceScenarioManagedByPython__*/
const STUDIO_PRODUCTION_JOB_LABELS = {
  themes: "Writing slide themes",
  audio: "Generating voiceover and cover",
  images: "Generating AI images",
  ingest: "Ingesting source photos",
  queue_crops: "Queuing platform crops",
  crops: "Cropping platform variants",
  stamp: "Packaging outputs",
  render: "Rendering previews",
  done: "Ready for Review",
  blocked: "Blocked",
};

/*__STUDIO_WORKER_EXTRACT:parseStudioProductionJob__*/
/*__STUDIO_WORKER_EXTRACT:studioProductionJobLabel__*/
/*__STUDIO_WORKER_EXTRACT:item4RunnerClipPosterRoutes__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseClipPosterJob__*/
/*__STUDIO_WORKER_EXTRACT:item4RunnerStudioCompressRoutes__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseStudioCompressJob__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseStudioProduceJob__*/
const AZ_DEFAULT_PLATFORMS = Object.freeze(["Instagram", "Facebook", "TikTok", "YouTube"]);
const AZ_DEFAULT_OVERRIDES = Object.freeze({
  Instagram: "Reel",
  Facebook: "Reel",
  TikTok: "Video Draft",
  YouTube: "Short",
});
const AZ_DEFAULT_EXTRAS = Object.freeze(["Instagram::Story", "Facebook::Story"]);
const AZ_HORIZON_DAYS = 28;
const AZ_OTHER_CLUSTER_MS = 30 * 60 * 1000;
const AZ_OTHER_NEAR_MS = 3 * 60 * 60 * 1000;
const AZ_STORY_OFFSET_MS = 10 * 60 * 1000;
const AZ_SCHEDULE_LEAD_MS = 10 * 60 * 1000;

/*__STUDIO_WORKER_EXTRACT:studioRequestNotesText__*/
/*__STUDIO_WORKER_EXTRACT:studioIsAzFinishedVideo__*/
/*__STUDIO_WORKER_EXTRACT:studioIsVibeCut__*/
/*__STUDIO_WORKER_EXTRACT:skipsProductionApprove__*/
/*__STUDIO_WORKER_EXTRACT:studioChicagoWeekdayShort__*/
/*__STUDIO_WORKER_EXTRACT:studioAzCivilKey__*/
/*__STUDIO_WORKER_EXTRACT:studioAzParseWindowStart__*/
/*__STUDIO_WORKER_EXTRACT:studioAzCivilFromMs__*/
/*__STUDIO_WORKER_EXTRACT:studioAzIsStory__*/
/*__STUDIO_WORKER_EXTRACT:studioAzScheduleKey__*/
/*__STUDIO_WORKER_EXTRACT:studioAzTooClose__*/
/*__STUDIO_WORKER_EXTRACT:studioAzNearPenalty__*/
/*__STUDIO_WORKER_EXTRACT:studioAzOccupiedOnDay__*/
/*__STUDIO_WORKER_EXTRACT:studioAzHorizon__*/
/*__STUDIO_WORKER_EXTRACT:studioAzWindowSlots__*/
/*__STUDIO_WORKER_EXTRACT:studioAzScoreMain__*/
/*__STUDIO_WORKER_EXTRACT:studioBuildAzCampaignSchedule__*/
/*__STUDIO_WORKER_EXTRACT:studioLoadAzOccupiedTimes__*/
/*__STUDIO_WORKER_EXTRACT:studioResolveAzBestTimes__*/
/*__STUDIO_WORKER_EXTRACT:azPlatformOutputsForRequest__*/
/*__STUDIO_WORKER_EXTRACT:azOutputReadyToQueue__*/
/*__STUDIO_WORKER_EXTRACT:azOutputQueueBlockers__*/
/*__STUDIO_WORKER_EXTRACT:azStagePublicCoverFromSource__*/
/*__STUDIO_WORKER_EXTRACT:azEnsurePublicCovers__*/
/*__STUDIO_WORKER_EXTRACT:azEnsurePublicFinalFiles__*/
/*__STUDIO_WORKER_EXTRACT:azRestampFinishedStories__*/
/*__STUDIO_WORKER_EXTRACT:azAutoApproveIfReady__*/
/*__STUDIO_WORKER_EXTRACT:azBuildPlanItems__*/
/*__STUDIO_WORKER_EXTRACT:azEnsurePlatformOutputs__*/
/*__STUDIO_WORKER_EXTRACT:advanceAzFinishedVideo__*/
/*__STUDIO_WORKER_EXTRACT:opsForceAzNavyPierTitle__*/
/*__STUDIO_WORKER_EXTRACT:resumeAzFinishedVideoRequests__*/
/*__STUDIO_WORKER_EXTRACT:studioVibeCutOutputNeedsRemount__*/
/*__STUDIO_WORKER_EXTRACT:studioClearVibeCutPassthroughOutputs__*/
/*__STUDIO_WORKER_EXTRACT:enqueueStudioProductionJob__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputProductionRequestId__*/
/*__STUDIO_WORKER_EXTRACT:loadStudioProductionJobsForOutputs__*/
/*__STUDIO_WORKER_EXTRACT:startOrphanedStudioProductionJobs__*/
/*__STUDIO_WORKER_EXTRACT:pulseStudioProduceOpsAlert__*/
/*__STUDIO_WORKER_EXTRACT:studioProduceHealState__*/
/*__STUDIO_WORKER_EXTRACT:isTransientRenderBlockError__*/
/*__STUDIO_WORKER_EXTRACT:resumeStaleStudioProductionJobs__*/
/*__STUDIO_WORKER_EXTRACT:studioLastModifiedStaleFormula__*/
/*__STUDIO_WORKER_EXTRACT:studioFreshTtsLease__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputVoiceoverRequired__*/
// Ready for Render with no Remotion job while the output wants narration but has no
// Voiceover_URL. R4 returns waiting_for_voiceover on every pulse, so pulsing R4 again is
// useless. Either copy the parent's voiceover down or put the parent back on the P2
// selector (Content_Status "Ready for Voiceover") and resume produce at audio.
/*__STUDIO_WORKER_EXTRACT:studioHealReadyNoJobVoiceover__*/
/*__STUDIO_WORKER_EXTRACT:studioStreamMediaAssetId__*/
/*__STUDIO_WORKER_EXTRACT:studioRepairUnfetchableRenderSources__*/
/*__STUDIO_WORKER_EXTRACT:studioPrivateDriveWatermarkSignature__*/
/*__STUDIO_WORKER_EXTRACT:studioChicagoWatermarkOutput__*/
/*__STUDIO_WORKER_EXTRACT:studioParkChicagoWatermarkRender__*/
/*__STUDIO_WORKER_EXTRACT:studioRemotionPrivateDriveLocalizationReady__*/
/*__STUDIO_WORKER_EXTRACT:studioResetPrivateDriveWatermarkRender__*/
/*__STUDIO_WORKER_EXTRACT:studioExtendClipsToCoverVoiceover__*/
/*__STUDIO_WORKER_EXTRACT:studioHealVoiceoverExceedsRender__*/
/*__STUDIO_WORKER_EXTRACT:healStuckStudioRenders__*/
/*__STUDIO_WORKER_EXTRACT:studioCompleteNativePhotoPublishArming__*/
/*__STUDIO_WORKER_EXTRACT:studioHealNativePhotoReviewStrands__*/
/** Output_Status stuck Ready for Review after Approve → phantom All-Profiles Awaiting Approval. */
/*__STUDIO_WORKER_EXTRACT:studioHealAwaitingApprovalStaleRfr__*/
/** Rerendering badge with a finished file and no render running → back to Ready for Review. */
/*__STUDIO_WORKER_EXTRACT:studioHealPhantomRerender__*/
/** Shared 9:16 Reel/Short/Video Draft stranded without Final_File_URL after canonical finished. */
/*__STUDIO_WORKER_EXTRACT:studioHealSharedRenderStrand__*/
/** Rendering N/M with finished siblings and a Ready-for-Render or Story-narration leftover. */
/*__STUDIO_WORKER_EXTRACT:studioHealPartialRenderStall__*/
/** Publish_Status=Failed while Platform_Post_ID / Published_At already prove live. */
/*__STUDIO_WORKER_EXTRACT:studioHealLiveFailedPublishStatus__*/
/** TTD0_ROUTE with CDN MP4 but blank TikTok_Draft_Type. */
/*__STUDIO_WORKER_EXTRACT:studioHealTtd0RouteBlankDraft__*/
/** Processing without TikTok_Draft_Publish_ID, or wiped TikTok approval columns. */
/*__STUDIO_WORKER_EXTRACT:studioHealTtdProcessingMissingPublishId__*/
/** Graph 368 park expired → restore Auto_Publish and pulse FBS3. */
/*__STUDIO_WORKER_EXTRACT:studioHealFacebookRateLimitRearm__*/
/*__STUDIO_WORKER_EXTRACT:studioHealAmbiguousInstagramReelFailure__*/
/*__STUDIO_WORKER_EXTRACT:studioHealFailedStatuses__*/
/*__STUDIO_WORKER_EXTRACT:studioHealIgCarouselTooManyChildren__*/
/*__STUDIO_WORKER_EXTRACT:studioHealIgCarouselChildVerificationRace__*/
/*__STUDIO_WORKER_EXTRACT:studioHealIgCarouselChildPollFailure__*/
/*__STUDIO_WORKER_EXTRACT:studioHealIgCarouselRateLimit__*/
/*__STUDIO_WORKER_EXTRACT:studioMediaIdsFromSourcePackage__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaProxyFromProduceRequest__*/
/*__STUDIO_WORKER_EXTRACT:studioRecoverEscalatedMasters__*/
/*__STUDIO_WORKER_EXTRACT:studioHealEscalatedProduce__*/
/*__STUDIO_WORKER_EXTRACT:resumeStalePlatformOutputs__*/
/*__STUDIO_WORKER_EXTRACT:item4PulsePipelineStage__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseSmv1Python__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseR2BPython__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseR2Python__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseR3Python__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseT1Python__*/
/*__STUDIO_WORKER_EXTRACT:studioGateR4ForPrivateDriveWatermark__*/
/*__STUDIO_WORKER_EXTRACT:studioRemotionRenderBusy__*/
/*__STUDIO_WORKER_EXTRACT:studioStampRenderQueueWaiting__*/
/*__STUDIO_WORKER_EXTRACT:readOpsQueueControls__*/
/*__STUDIO_WORKER_EXTRACT:readFactoryDeskControls__*/
/*__STUDIO_WORKER_EXTRACT:writeFactoryDeskControls__*/
/*__STUDIO_WORKER_EXTRACT:loadFactoryIdeaCandidates__*/
/*__STUDIO_WORKER_EXTRACT:writeOpsQueueControls__*/
/*__STUDIO_WORKER_EXTRACT:studioLoadRenderQueueCandidates__*/
/*__STUDIO_WORKER_EXTRACT:studioRenderAudioPreflight__*/
/*__STUDIO_WORKER_EXTRACT:studioAdmitRenderQueue__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseR4Python__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseR5Python__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseLetterPython__*/
/*__STUDIO_WORKER_EXTRACT:item4RefreshNativeLetteredSlides__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseRR2Python__*/
/*__STUDIO_WORKER_EXTRACT:handleRr2ReviewDecision__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseRR1Python__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseP1Python__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseP2Python__*/
/*__STUDIO_WORKER_EXTRACT:item4PulseP3Python__*/
/*__STUDIO_WORKER_EXTRACT:item4SetSmv1SelectorFormula__*/
/*__STUDIO_WORKER_EXTRACT:item4DrainVariantWorker__*/
/*__STUDIO_WORKER_EXTRACT:item4ListPendingQueueRequestIds__*/
/*__STUDIO_WORKER_EXTRACT:item4HealPendingVibeMasterTransfer__*/
/*__STUDIO_WORKER_EXTRACT:item4DrainAllPendingWork__*/
/*__STUDIO_WORKER_EXTRACT:item4BuildDriveManifest__*/
/*__STUDIO_WORKER_EXTRACT:item4VariantManifestPlanComplete__*/
/*__STUDIO_WORKER_EXTRACT:item4ReconcileVariants__*/
/*__STUDIO_WORKER_EXTRACT:runItem4VariantPrepareCore__*/
/*__STUDIO_WORKER_EXTRACT:ensureItem4VariantsReadyForPromotion__*/
/*__STUDIO_WORKER_EXTRACT:prepareItem4VariantsForScheduledHandoff__*/
/*__STUDIO_WORKER_EXTRACT:prepareItem4Variants__*/
/*__STUDIO_WORKER_EXTRACT:getItem4Variants__*/
/*__STUDIO_WORKER_EXTRACT:item4ResumePendingMasterAuthority__*/
/*__STUDIO_WORKER_EXTRACT:item4ResumePendingVariants__*/
/*__STUDIO_WORKER_EXTRACT:item4TimelineAutoPrepareEligible__*/
/*__STUDIO_WORKER_EXTRACT:item4HealTimelineAutoPrepare__*/
/*__STUDIO_WORKER_EXTRACT:item4HealIncompletePreparingVariants__*/
/*__STUDIO_WORKER_EXTRACT:getItem4WorkspaceStatus__*/
const PRODUCTION_REQUEST_TABLE = "Production Requests";
const PR_STATUSES = new Set(["Draft", "Ready", "Submitted", "Promoted", "Cancelled"]);
const PR_CONTENT_TYPES = new Set([
  "Vertical Short Video","Story","Carousel","Feed Post","Text Post","Thread",
  "Longform Video","Thumbnail / Promo Still","Event / Flyer Post","Photo Set"
]);
const PR_PLATFORMS = new Set(["Instagram","Facebook","TikTok","YouTube","X","Lemon8"]);
const PR_PLATFORM_ALIASES = new Map([
  ["instagram reel", "Instagram"],
  ["instagram reels", "Instagram"],
  ["instagram story", "Instagram"],
  ["instagram stories", "Instagram"],
  ["facebook reel", "Facebook"],
  ["facebook reels", "Facebook"],
  ["facebook story", "Facebook"],
  ["facebook stories", "Facebook"],
  ["tiktok video", "TikTok"],
  ["tiktok videos", "TikTok"],
  ["youtube short", "YouTube"],
  ["youtube shorts", "YouTube"],
  ["youtube video", "YouTube"],
  ["youtube videos", "YouTube"],
  ["twitter", "X"],
]);

/*__STUDIO_WORKER_EXTRACT:canonicalProductionPlatform__*/
/*__STUDIO_WORKER_EXTRACT:canonicalProductionPlatforms__*/
const PR_TRISTATE = new Set(["Use Profile Default","Yes","No"]);
const PR_THUMBNAIL_MODES = new Set(["Use Profile Default","Yes","No","Use photo frame"]);
const PR_COUNT_MODES = new Set(["AI decides","Exact","Target range"]);
const PR_TEXT_MODES = new Set(["AI decides","Force exact","AI improve","Leave blank"]);
const PR_CAROUSEL_IMAGE_MODES = new Set(["Make AI Generated","Manual Upload"]);

/*__STUDIO_WORKER_EXTRACT:ideaRecordIdFromProductionRequest__*/
/*__STUDIO_WORKER_EXTRACT:uniqueIdeaRecordIds__*/
// One formula page per chunk. Per-idea GETs blow the Worker subrequest cap
// once Production has more than a handful of open drafts, and the list 500s.
/*__STUDIO_WORKER_EXTRACT:loadIdeaListMetaByRecordId__*/
/*__STUDIO_WORKER_EXTRACT:loadIdeaTitlesByRecordId__*/
/*__STUDIO_WORKER_EXTRACT:loadIdeaPhotoWaitStatesByRecordId__*/
/*__STUDIO_WORKER_EXTRACT:mapProductionRequest__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestRecordIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:makeProductionRequestId__*/
/*__STUDIO_WORKER_EXTRACT:loadAuthorizedProductionRequest__*/
/*__STUDIO_WORKER_EXTRACT:normalizeChoice__*/
/*__STUDIO_WORKER_EXTRACT:nullableInt__*/
// Timed-script lengths can be fractional seconds (90.4). The Airtable duration
// field is a whole-number cap, so store the ceiling. 90 stays 90.
/*__STUDIO_WORKER_EXTRACT:nullableWholeSeconds__*/
/*__STUDIO_WORKER_EXTRACT:nullableNumber__*/
/*__STUDIO_WORKER_EXTRACT:validateMusicAsset__*/
/*__STUDIO_WORKER_EXTRACT:normalizeRequestedVoice__*/
/*__STUDIO_WORKER_EXTRACT:requestedVoiceFromProductionRequest__*/
/*__STUDIO_WORKER_EXTRACT:cleanProductionRequestPayload__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestFields__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestDefaultsFromIdea__*/
/*__STUDIO_WORKER_EXTRACT:suggestPrimaryLocationFromIdea__*/
const PRODUCTION_REQUEST_LIST_FIELDS = [
  "Production_Request_ID",
  "Test_Run_ID",
  "Idea_Candidate",
  "Organization",
  "Brand",
  "Created_By",
  "Request_Status",
  "Master_Content_Type",
  "Target_Platforms",
  "Voiceover_Mode",
  "Voice_ID",
  "Voice_Name",
  "Background_Music_Mode",
  "Thumbnail_Mode",
  "Video_Duration_Seconds",
  "Voiceover_Duration_Seconds",
  "Music_Start_Seconds",
  "Video_Clip_Count_Mode",
  "Video_Clip_Count_Exact",
  "Video_Clip_Count_Min",
  "Video_Clip_Count_Max",
  "Carousel_Slide_Count_Mode",
  "Carousel_Slide_Count_Exact",
  "Carousel_Slide_Count_Min",
  "Carousel_Slide_Count_Max",
  "Carousel_Image_Mode",
  "Voiceover_Tail_Seconds",
  "Selected_Music_Asset",
  "Title_Mode",
  "Requested_Title",
  "Caption_Mode",
  "Requested_Caption",
  "Script_Mode",
  "Requested_Script",
  "Primary_Location",
  "Production_Notes",
  "Created_At",
  "Updated_At",
  "Submitted_At",
  "Promoted_Content_Item",
  "Content Items",
  "Active",
  "Studio_Master_Asset_Count",
  "Studio_Master_Asset_Status",
  "Studio_Output_Plan_Status",
  "Studio_Variant_Status",
  "Studio_Variant_Updated_At",
  "Studio_Variant_Error",
  "Studio_Item4_State",
  "Studio_Publish_Batch_ID",
  "Studio_Publish_Requested_At",
];

const OPEN_PRODUCTION_REQUEST_FORMULA = 'OR({Request_Status}="Draft",{Request_Status}="Ready",{Request_Status}="Submitted")';

/*__STUDIO_WORKER_EXTRACT:listOpenProductionRequests__*/
/*__STUDIO_WORKER_EXTRACT:existingDraftForIdea__*/
/*__STUDIO_WORKER_EXTRACT:loadContentProfileRecord__*/
/*__STUDIO_WORKER_EXTRACT:resolveDraftNarrationVoice__*/
/*__STUDIO_WORKER_EXTRACT:isUnsetOrKateDefaultVoice__*/
/*__STUDIO_WORKER_EXTRACT:maybeHealDraftNarrationVoice__*/
/*__STUDIO_WORKER_EXTRACT:createDraftForIdea__*/
/*__STUDIO_WORKER_EXTRACT:verifiedStoryFirstProduction__*/
/*__STUDIO_WORKER_EXTRACT:ensureStoryFirstProductionMedia__*/
/*__STUDIO_WORKER_EXTRACT:approveStoryFirstAutomaticHandoff__*/

/*__STUDIO_WORKER_EXTRACT:getOrCreateProductionRequestForIdea__*/
/*__STUDIO_WORKER_EXTRACT:createProductionRequestFromBody__*/
/*__STUDIO_WORKER_EXTRACT:mapProductionRequestLight__*/
/*__STUDIO_WORKER_EXTRACT:mapProductionRequestSummary__*/
// QA-PRODUCTION-PHOTO-WAIT: a stale Idea 'Waiting' flag must not hide an
// operator-owned draft with exact narration and attached photos. Untouched
// photo-listening shells remain hidden until they actually enter Production.
/*__STUDIO_WORKER_EXTRACT:productionRequestPhotoWaitHidden__*/
/*__STUDIO_WORKER_EXTRACT:listProductionRequests__*/
/*__STUDIO_WORKER_EXTRACT:getProductionRequest__*/
/*__STUDIO_WORKER_EXTRACT:updateProductionRequest__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestBridgeRecordIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:item4DerivedIdeaSummary__*/
/*__STUDIO_WORKER_EXTRACT:ensureProductionRequestIdeaSummary__*/
/*__STUDIO_WORKER_EXTRACT:item4BridgePlanKey__*/
/*__STUDIO_WORKER_EXTRACT:item4SourceToProductionBridgePreflight__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestBridgePreflightRoute__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestPromotionRecordIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:linkedContentItemRecordId__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputSupportsStudioAudio__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestWantsStudioAudio__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestAudioPlatformWarnings__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestCompatibilityIssues__*/
/*__STUDIO_WORKER_EXTRACT:promotionThumbnailTriState__*/
/*__STUDIO_WORKER_EXTRACT:promotionInputFromProductionRequest__*/
/*__STUDIO_WORKER_EXTRACT:updateProductionRequestPromotionState__*/
const FACTORY_REVISION_NOTE_PREFIX = "[factory-revision-open]";

/*__STUDIO_WORKER_EXTRACT:stripFactoryRevisionNote__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestRevisionOpen__*/
/*__STUDIO_WORKER_EXTRACT:withFactoryRevisionOpen__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestEditable__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestSyncRecordIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestTimedScriptRecordIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:loadContentPlatformOutputs__*/
/*__STUDIO_WORKER_EXTRACT:outputNeedsTimedScriptRerender__*/
/*__STUDIO_WORKER_EXTRACT:outputAlreadyApprovedForPublishing__*/
/*__STUDIO_WORKER_EXTRACT:applyPromotedTimedScriptRoute__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestPreferredMusic__*/
/*__STUDIO_WORKER_EXTRACT:productionRequestDirectiveSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:studioWritableTextMode__*/
/*__STUDIO_WORKER_EXTRACT:syncProductionRequestDirectivesToContentItem__*/
/*__STUDIO_WORKER_EXTRACT:syncProductionRequestDirectivesRoute__*/
const STUDIO_OUTPUT_ROUTE_SPECS = Object.freeze({
  "Instagram::Reel": {
    pipeline_family: "Video",
    content_type: "Vertical Short Video",
    proven_mapping: "Instagram Reel",
  },
  "Instagram::Story": {
    pipeline_family: "Story",
    content_type: "Story",
    proven_mapping: "Instagram Story",
  },
  "Instagram::Single Image": {
    pipeline_family: "Single Image",
    content_type: "Feed Post",
    proven_mapping: "Instagram Feed Post",
  },
  "Instagram::Carousel": {
    pipeline_family: "Carousel / Photo Set",
    content_type: "Carousel",
    proven_mapping: "Instagram Carousel",
  },

  "Facebook::Reel": {
    pipeline_family: "Video",
    content_type: "Vertical Short Video",
    proven_mapping: "Facebook Reel",
    facebook_object: "reel",
  },
  "Facebook::Story": {
    pipeline_family: "Story",
    content_type: "Story",
    proven_mapping: "Facebook Story",
  },
  "Facebook::Single Image": {
    pipeline_family: "Single Image",
    content_type: "Feed Post",
    proven_mapping: "Facebook Post",
  },
  "Facebook::Multi-Image Post": {
    pipeline_family: "Carousel / Photo Set",
    content_type: "Photo Set",
    proven_mapping: "Facebook Photo Set",
    facebook_object: "native_multi_photo",
  },
  "Facebook::Slideshow Reel": {
    pipeline_family: "Slideshow Video",
    content_type: "Vertical Short Video",
    proven_mapping: "Facebook Reel",
    facebook_object: "reel",
  },

  "TikTok::Video Draft": {
    pipeline_family: "Video",
    content_type: "Vertical Short Video",
    proven_mapping: "TikTok Video",
  },
  "TikTok::Multi-Photo": {
    pipeline_family: "Carousel / Photo Set",
    content_type: "Photo Set",
    proven_mapping: "TikTok Slideshow",
  },
  "TikTok::Single Photo": {
    pipeline_family: "Carousel / Photo Set",
    content_type: "Photo Set",
    proven_mapping: "TikTok Slideshow",
  },

  "YouTube::Short": {
    pipeline_family: "Video",
    content_type: "Vertical Short Video",
    proven_mapping: "YouTube Short",
  },
  "YouTube::Standard Video": {
    pipeline_family: "Video",
    content_type: "Longform Video",
    proven_mapping: "YouTube Longform",
  },
  "YouTube::Slideshow Video": {
    pipeline_family: "Slideshow Video",
    content_type: "Vertical Short Video",
    proven_mapping: "YouTube Short",
  },
});

/*__STUDIO_WORKER_EXTRACT:studioOutputRouteSpec__*/
/*__STUDIO_WORKER_EXTRACT:stringOrNull__*/
/*__STUDIO_WORKER_EXTRACT:arrayOrEmpty__*/
/*__STUDIO_WORKER_EXTRACT:resolvedOutputTriState__*/
/*__STUDIO_WORKER_EXTRACT:resolvedThumbnailMode__*/
/*__STUDIO_WORKER_EXTRACT:productionProfileDefaultsForParentContentItem__*/
/*__STUDIO_WORKER_EXTRACT:emptyStudioMusic__*/
/*__STUDIO_WORKER_EXTRACT:studioMusicFromMediaRecord__*/
/*__STUDIO_WORKER_EXTRACT:preferredMusicForProductionRequestOutput__*/
/*__STUDIO_WORKER_EXTRACT:studioCatalogMusicScore__*/
/** Prefer a random track among the top-scoring tier so blank Selected_Music_Asset does not lock one favorite forever. */
/*__STUDIO_WORKER_EXTRACT:pickCatalogFallbackMusicRecord__*/
/*__STUDIO_WORKER_EXTRACT:catalogFallbackMusic__*/
/*__STUDIO_WORKER_EXTRACT:resolveStudioRenderMusic__*/
/*__STUDIO_WORKER_EXTRACT:outputEffectiveChoice__*/
/*__STUDIO_WORKER_EXTRACT:outputEffectiveNumber__*/
/*__STUDIO_WORKER_EXTRACT:outputEffectiveText__*/
/*__STUDIO_WORKER_EXTRACT:outputWorkItemIssues__*/
/*__STUDIO_WORKER_EXTRACT:buildOutputWorkItemEffective__*/
/*__STUDIO_WORKER_EXTRACT:copyWritableParentFields__*/
/*__STUDIO_WORKER_EXTRACT:item4ListParentCarouselSlides__*/
// The production request only carries a title when the creator forced one, so the
// theme normally lives on the promoted Content Item.
/*__STUDIO_WORKER_EXTRACT:item4StudioThemeTitle__*/
// SAI1 decides what each AI slot depicts and writes the narration for the whole
// video, so a slot's photo, its burned-in caption, and the voiceover all name the
// same thing to do instead of drifting apart.
// needed may be 0: SAI1 also authors the post caption, which is required even for an
// all-manual photo set that has no AI slots to theme.
/*__STUDIO_WORKER_EXTRACT:item4CaptionContextKey__*/
/*__STUDIO_WORKER_EXTRACT:item4AssetCaptionForAiContext__*/
/*__STUDIO_WORKER_EXTRACT:item4RequestAiSlideThemes__*/
// The post caption is what gets published with the video and what the platform handoff
// emails ask you to copy. Under "AI decides" nothing else in the Studio path authors it:
// the output seed copies a caption that does not exist yet, so it stays blank all the way
// to publish unless the caption is written here.
/*__STUDIO_WORKER_EXTRACT:item4StudioCaptionIsLocked__*/
// Asset filenames are production metadata, never publishable copy. SAI1 can see captions
// attached to masters for visual context, but generic labels such as "Photo 2" must not
// leak into a social caption (for example "Featuring: Photo 2, Photo 3...").
/*__STUDIO_WORKER_EXTRACT:item4StripAssetFilenameCaptionText__*/
/*__STUDIO_WORKER_EXTRACT:item4WriteStudioPostCaption__*/
/*__STUDIO_WORKER_EXTRACT:item4EnsureStudioPostCaption__*/
/*__STUDIO_WORKER_EXTRACT:item4PreProductionAiRequestedCount__*/
/*__STUDIO_WORKER_EXTRACT:item4PreProductionAiRatio__*/
/*__STUDIO_WORKER_EXTRACT:item4PreProductionAiContext__*/
/*__STUDIO_WORKER_EXTRACT:item4GeneratePreProductionImageBytes__*/
/*__STUDIO_WORKER_EXTRACT:generateItem4PreProductionAiMaster__*/
/*__STUDIO_WORKER_EXTRACT:item4SeedAiCarouselSlides__*/
/*__STUDIO_WORKER_EXTRACT:item4IngestAiSlideAsMaster__*/
// An AI master is ingested straight from the carousel slide, before SMV1 has given
// it a Drive file and Media Asset record, so the variant upsert that runs at ingest
// time cannot queue its crops yet. Without a re-queue once the master turns Ready
// the request waits forever on crops nobody ever asked for.
/*__STUDIO_WORKER_EXTRACT:item4EnsureVariantQueueForReadyMasters__*/
/*__STUDIO_WORKER_EXTRACT:item4EnsureAiSourceMasters__*/
/*__STUDIO_WORKER_EXTRACT:item4PublicCdnUrl__*/
/*__STUDIO_WORKER_EXTRACT:item4MasterForSource__*/
/*__STUDIO_WORKER_EXTRACT:item4NormalizeAspectRatioKey__*/
/*__STUDIO_WORKER_EXTRACT:item4VariantLooksRenderable__*/
/*__STUDIO_WORKER_EXTRACT:item4PickSourceVariantForRatio__*/
/*__STUDIO_WORKER_EXTRACT:item4FinishedSourcePackageForOutput__*/
/*__STUDIO_WORKER_EXTRACT:item4StudioSourcePackageForOutput__*/
/*__STUDIO_WORKER_EXTRACT:outputWorkItemFields__*/
const STUDIO_PLATFORM_OUTPUT_TABLE = "tblrlPeboBthkplH0";

/*__STUDIO_WORKER_EXTRACT:item4PlanItemForOutput__*/
/*__STUDIO_WORKER_EXTRACT:platformOutputSeedFields__*/
/*__STUDIO_WORKER_EXTRACT:studioAtomicApplyPlatformOutputSeedSchedule__*/
/*__STUDIO_WORKER_EXTRACT:studioFinishedSeedOverlay__*/
const STUDIO_SIMILAR_WATCHLIST_SETTING = "SIMILAR_ACCOUNT_WATCHLIST";

/*__STUDIO_WORKER_EXTRACT:studioIndustryBestWindows__*/
/*__STUDIO_WORKER_EXTRACT:studioChicagoDateTimeParts__*/
/*__STUDIO_WORKER_EXTRACT:studioChicagoWallToUtcMs__*/
/*__STUDIO_WORKER_EXTRACT:studioAddCivilDays__*/
const STUDIO_SUGGEST_HORIZON_DAYS = MAE_SUGGEST_HORIZON_DAYS;
const STUDIO_SUGGEST_LEAD_MS = 10 * 60 * 1000;

/*__STUDIO_WORKER_EXTRACT:studioScheduleHorizonDays__*/
/*__STUDIO_WORKER_EXTRACT:studioSuggestCivilKey__*/
/*__STUDIO_WORKER_EXTRACT:studioSuggestParseWindowStart__*/
/*__STUDIO_WORKER_EXTRACT:studioSuggestHorizon__*/
/*__STUDIO_WORKER_EXTRACT:studioOccupiedOnCivilDay__*/
/*__STUDIO_WORKER_EXTRACT:studioFlattenOccupiedByPlatform__*/
/*__STUDIO_WORKER_EXTRACT:studioOccupiedForPlatform__*/
/*__STUDIO_WORKER_EXTRACT:studioOccupiedForLane__*/
/*__STUDIO_WORKER_EXTRACT:studioScheduleTimeCrowding__*/
/*__STUDIO_WORKER_EXTRACT:studioScoreAnalyticsSlot__*/
/*__STUDIO_WORKER_EXTRACT:studioPickBalancedSuggestedIso__*/
/*__STUDIO_WORKER_EXTRACT:studioSuggestedLocalDatetime__*/
/*__STUDIO_WORKER_EXTRACT:studioScheduleStoryRank__*/
/*__STUDIO_WORKER_EXTRACT:studioScheduleOverridesFromPayload__*/
/*__STUDIO_WORKER_EXTRACT:studioBuildSuggestedScheduleMap__*/
/*__STUDIO_WORKER_EXTRACT:studioOccupiedSchedulesOrEmpty__*/
/*__STUDIO_WORKER_EXTRACT:studioDestinationScheduleStamp__*/
/*__STUDIO_WORKER_EXTRACT:studioLoadPlanScheduleOccupancy__*/
const STUDIO_WATCHLIST_PLATFORMS = new Set(["instagram", "youtube", "tiktok", "facebook"]);
// Competitor Instagram timing is paused until Meta business_discovery permission #10 is fixed.
const STUDIO_SIMILAR_TIMED_PLATFORMS = new Set(["youtube"]);
const STUDIO_SIMILAR_TIMES_SETTING = "SIMILAR_ACCOUNT_TIMES_CACHE";
const STUDIO_SIMILAR_TIMES_TTL_MS = 24 * 60 * 60 * 1000;
const STUDIO_SIMILAR_TIMES_MIN_SAMPLE = 8;
const STUDIO_SIMILAR_ACCOUNT_STATUS_SETTING = "SIMILAR_ACCOUNT_STATUS_CACHE";
// search.list costs ~100 quota units. Cron discovery must not run every 2 minutes.
const STUDIO_YOUTUBE_CREATOR_DISCOVERY_LAST_SETTING = "YOUTUBE_CREATOR_DISCOVERY_LAST_RUN";
const STUDIO_YOUTUBE_DISCOVERY_CRON_TTL_MS = 24 * 60 * 60 * 1000;
const STUDIO_YOUTUBE_AUTONOMOUS_HARVEST_SETTING = "YOUTUBE_AUTONOMOUS_HARVEST_CACHE";
const STUDIO_YOUTUBE_AUTONOMOUS_HARVEST_TTL_MS = 12 * 60 * 60 * 1000;
const STUDIO_INSIGHTS_OBSERVATIONS_TABLE = "tblcDNIZs125iVi2B";
const STUDIO_INSIGHTS_LEARNED_TABLE = "tblb6LfRv7CemHHN6";
// Learned post-time/caption models — Pipeline Settings JSON SoR while Airtable
// archive is frozen (kills the exact 24 PATCH/hr heavy-cron stream).
const STUDIO_INSIGHTS_LEARNED_SETTING = "STUDIO_INSIGHTS_LEARNED_V1";
// First-party + similar-account observation rows — same Settings SoR pattern
// (kills remaining Insights Observation GET/PATCH/POST burn).
const STUDIO_INSIGHTS_OBSERVATIONS_SETTING = "STUDIO_INSIGHTS_OBSERVATIONS_V1";
const STUDIO_INSIGHTS_OBSERVATIONS_MAX_PER_PROFILE = 400;
const STUDIO_INSIGHTS_SEASONS = Object.freeze(["winter", "spring", "summer", "fall"]);
const STUDIO_INSIGHTS_CTA_PATTERN = /\b(follow|save|link in bio|link|tap|comment|share|visit|book|dm|click|learn more|tag a friend)\b/i;

/*__STUDIO_WORKER_EXTRACT:studioInsightsObservationsTable__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsLearnedTable__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsDbEnabled__*/
/*__STUDIO_WORKER_EXTRACT:studioChicagoMonthDay__*/
/*__STUDIO_WORKER_EXTRACT:studioChicagoSeason__*/
/*__STUDIO_WORKER_EXTRACT:studioNormalizeInsightsSeason__*/
/*__STUDIO_WORKER_EXTRACT:studioSeasonLabel__*/
/*__STUDIO_WORKER_EXTRACT:studioAnalyzeCaption__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsEngagementScore__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsObservationKey__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsLearnedKey__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsNumberOrNull__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsObservationFields__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsObservationToPost__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsPlatformMatches__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsOutputTypeMatches__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsSeasonFilterFormula__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsObservationsStore__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsPruneObservationStore__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsSaveObservationsStore__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsFindObservation__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsUpsertObservation__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsUpsertObservationFieldsBatch__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsUpsertObservations__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsLoadObservations__*/
/*__STUDIO_WORKER_EXTRACT:parseSimilarAccountStatusCache__*/
/*__STUDIO_WORKER_EXTRACT:studioLoadSimilarAccountStatusCache__*/
/*__STUDIO_WORKER_EXTRACT:studioSlimSimilarStatusCache__*/
/*__STUDIO_WORKER_EXTRACT:studioSaveSimilarAccountStatusCache__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsMigrateCacheToDb__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsBuildCaptionLearned__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsLearnedFromHeatmap__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsFindLearned__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsUpsertLearned__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsLoadLearned__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsLatestFirstPartyPosts__*/
/*__STUDIO_WORKER_EXTRACT:studioRecomputeInsightsLearned__*/
/*__STUDIO_WORKER_EXTRACT:studioIngestFirstPartyObservations__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsResolveSeason__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsPostsForView__*/
const STUDIO_HEATMAP_DAYS = Object.freeze(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
const STUDIO_HEATMAP_WINDOWS = Object.freeze([
  "00:00-06:00",
  "06:00-08:00",
  "08:00-10:00",
  "10:00-12:00",
  "12:00-14:00",
  "14:00-16:00",
  "16:00-18:00",
  "18:00-20:00",
  "20:00-22:00",
  "22:00-00:00",
]);
const STUDIO_SIMILAR_SEEDS = Object.freeze([
  { platform: "instagram", handle: "tatiana.pesotskaya", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "charmaine.sky", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "layne_ferd", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "chicagobydesi", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "chicago.explore", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "dronevixen", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "choosechicago", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "chicago", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "allfortheloveofchicago", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "the312watch", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "chictown_matt", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "bywellcarvalho", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "windy_citychicago", source: "joseph", profile: "chicago" },
  { platform: "instagram", handle: "doorwaysofchicago", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "alanainwanderland", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "timeoutchicago", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "chicagoarchitecturecenter", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "secretlychicago", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "thisischicago", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "artinstitutechi", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "mcachicago", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "navypierchicago", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "lincolnparkzoo", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "shedd_aquarium", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "fieldmuseum", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "blockclubchi", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "chicagomag", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "eaterchicago", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "wttwchicago", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "hiddenchicago", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "enjoyillinois", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "thesecondcity", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "officialwrigleyfield", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "adlerplanet", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "msichicago", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "chicago_riverwalk", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "millennium_park", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "360chicago", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "cubs", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "ChicagoShining", source: "joseph", profile: "chicago" },
  { platform: "youtube", handle: "ChooseChicago", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "TimeOutChicago", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "ChicagoArchitectureCenter", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "WTTW", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "NBCChicago", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "TheArtInstituteofChicago", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "FieldMuseum", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "SheddAquarium", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "Fox32Chicago", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "ABC7Chicago", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "CBSChicago", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "WGNTV", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "NavyPier", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "EnjoyIllinois", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "LincolnParkZoo", source: "research", profile: "chicago" },
  { platform: "youtube", handle: "AdlerPlanetarium", source: "research", profile: "chicago" },
  { platform: "tiktok", handle: "chicago.mp4", source: "joseph", profile: "chicago" },
  { platform: "tiktok", handle: "ChooseChicago", source: "joseph", profile: "chicago" },
  { platform: "tiktok", handle: "Chicago.by.desi", source: "joseph", profile: "chicago" },
  { platform: "tiktok", handle: "explorechicago", source: "joseph", profile: "chicago" },
  { platform: "tiktok", handle: "anuchicago", source: "joseph", profile: "chicago" },
  { platform: "tiktok", handle: "chibucketlist", source: "joseph", profile: "chicago" },
  { platform: "tiktok", handle: "only_chicago", source: "joseph", profile: "chicago" },
  { platform: "tiktok", handle: "timeoutchicago", source: "research", profile: "chicago" },
  { platform: "tiktok", handle: "lincolnparkzoo", source: "research", profile: "chicago" },
  { platform: "tiktok", handle: "sheddaquarium", source: "research", profile: "chicago" },
  { platform: "tiktok", handle: "fieldmuseum", source: "research", profile: "chicago" },
  { platform: "tiktok", handle: "navypierchicago", source: "research", profile: "chicago" },
  { platform: "tiktok", handle: "artinstitutechi", source: "research", profile: "chicago" },
  { platform: "tiktok", handle: "blockclubchi", source: "research", profile: "chicago" },
  { platform: "tiktok", handle: "secretlychicago", source: "research", profile: "chicago" },
  { platform: "tiktok", handle: "thisischicago", source: "research", profile: "chicago" },
  { platform: "facebook", handle: "groups/1589897138463791", source: "joseph", profile: "chicago" },
  { platform: "facebook", handle: "groups/951998221479788", source: "joseph", profile: "chicago" },
  { platform: "facebook", handle: "chicagoepic", source: "joseph", profile: "chicago" },
  { platform: "facebook", handle: "ChooseChicago", source: "research", profile: "chicago" },
  { platform: "facebook", handle: "TimeOutChicago", source: "research", profile: "chicago" },
  { platform: "facebook", handle: "ChicagoArchitectureCenter", source: "research", profile: "chicago" },
  { platform: "facebook", handle: "LincolnParkZoo", source: "research", profile: "chicago" },
  { platform: "facebook", handle: "SheddAquarium", source: "research", profile: "chicago" },
  { platform: "facebook", handle: "FieldMuseum", source: "research", profile: "chicago" },
  { platform: "facebook", handle: "NavyPierChicago", source: "research", profile: "chicago" },
  { platform: "facebook", handle: "artinstituteofchicago", source: "research", profile: "chicago" },
  { platform: "facebook", handle: "BlockClubChicago", source: "research", profile: "chicago" },
  { platform: "facebook", handle: "ChicagoMagazine", source: "research", profile: "chicago" },
  { platform: "instagram", handle: "discoverla", source: "research", profile: "la" },
  { platform: "instagram", handle: "timeoutla", source: "research", profile: "la" },
  { platform: "instagram", handle: "visitcalifornia", source: "research", profile: "la" },
  { platform: "instagram", handle: "lacma", source: "research", profile: "la" },
  { platform: "instagram", handle: "thegetty", source: "research", profile: "la" },
  { platform: "instagram", handle: "griffithobservatory", source: "research", profile: "la" },
  { platform: "instagram", handle: "dtla", source: "research", profile: "la" },
  { platform: "instagram", handle: "laist", source: "research", profile: "la" },
  { platform: "instagram", handle: "eater_la", source: "research", profile: "la" },
  { platform: "instagram", handle: "hollywoodbowl", source: "research", profile: "la" },
  { platform: "instagram", handle: "nbcla", source: "research", profile: "la" },
  { platform: "youtube", handle: "DiscoverLA", source: "research", profile: "la" },
  { platform: "youtube", handle: "LACMA", source: "research", profile: "la" },
  { platform: "youtube", handle: "VisitCalifornia", source: "research", profile: "la" },
  { platform: "youtube", handle: "KTLA", source: "research", profile: "la" },
  { platform: "youtube", handle: "NBCLA", source: "research", profile: "la" },
  { platform: "tiktok", handle: "discoverla", source: "research", profile: "la" },
  { platform: "tiktok", handle: "timeoutla", source: "research", profile: "la" },
  { platform: "tiktok", handle: "lacma", source: "research", profile: "la" },
  { platform: "facebook", handle: "DiscoverLosAngeles", source: "research", profile: "la" },
  { platform: "facebook", handle: "LACMA", source: "research", profile: "la" },
  { platform: "facebook", handle: "VisitCalifornia", source: "research", profile: "la" },
  { platform: "instagram", handle: "nycgo", source: "research", profile: "nyc" },
  { platform: "instagram", handle: "timeoutnewyork", source: "research", profile: "nyc" },
  { platform: "instagram", handle: "moma", source: "research", profile: "nyc" },
  { platform: "instagram", handle: "metmuseum", source: "research", profile: "nyc" },
  { platform: "instagram", handle: "centralparknyc", source: "research", profile: "nyc" },
  { platform: "instagram", handle: "nypl", source: "research", profile: "nyc" },
  { platform: "instagram", handle: "eater_ny", source: "research", profile: "nyc" },
  { platform: "instagram", handle: "nyctourism", source: "research", profile: "nyc" },
  { platform: "instagram", handle: "bryantparknyc", source: "research", profile: "nyc" },
  { platform: "youtube", handle: "NYCGo", source: "research", profile: "nyc" },
  { platform: "youtube", handle: "TheMet", source: "research", profile: "nyc" },
  { platform: "youtube", handle: "MoMAvideos", source: "research", profile: "nyc" },
  { platform: "youtube", handle: "NYCTourism", source: "research", profile: "nyc" },
  { platform: "tiktok", handle: "nycgo", source: "research", profile: "nyc" },
  { platform: "tiktok", handle: "timeoutnewyork", source: "research", profile: "nyc" },
  { platform: "tiktok", handle: "metmuseum", source: "research", profile: "nyc" },
  { platform: "facebook", handle: "nycgo", source: "research", profile: "nyc" },
  { platform: "facebook", handle: "metmuseum", source: "research", profile: "nyc" },
  { platform: "facebook", handle: "MoMATheMuseumofModernArt", source: "research", profile: "nyc" },
  { platform: "instagram", handle: "miamiandbeaches", source: "research", profile: "miami" },
  { platform: "instagram", handle: "timeoutmiami", source: "research", profile: "miami" },
  { platform: "instagram", handle: "wynwoodmiami", source: "research", profile: "miami" },
  { platform: "instagram", handle: "vizcayamuseum", source: "research", profile: "miami" },
  { platform: "instagram", handle: "pamm", source: "research", profile: "miami" },
  { platform: "instagram", handle: "eater_miami", source: "research", profile: "miami" },
  { platform: "instagram", handle: "southbeach", source: "research", profile: "miami" },
  { platform: "instagram", handle: "brickell", source: "research", profile: "miami" },
  { platform: "youtube", handle: "MiamiandBeaches", source: "research", profile: "miami" },
  { platform: "youtube", handle: "TimeOutMiami", source: "research", profile: "miami" },
  { platform: "youtube", handle: "VisitFlorida", source: "research", profile: "miami" },
  { platform: "tiktok", handle: "miamiandbeaches", source: "research", profile: "miami" },
  { platform: "tiktok", handle: "timeoutmiami", source: "research", profile: "miami" },
  { platform: "tiktok", handle: "wynwoodmiami", source: "research", profile: "miami" },
  { platform: "facebook", handle: "MiamiandBeaches", source: "research", profile: "miami" },
  { platform: "facebook", handle: "VizcayaMuseum", source: "research", profile: "miami" },
  { platform: "facebook", handle: "PAMM", source: "research", profile: "miami" },
]);

/*__STUDIO_WORKER_EXTRACT:studioNormalizeSimilarProfile__*/
/*__STUDIO_WORKER_EXTRACT:studioSimilarProfileLabel__*/
/*__STUDIO_WORKER_EXTRACT:parseSimilarWatchlist__*/
/*__STUDIO_WORKER_EXTRACT:studioSimilarAccountKey__*/
/*__STUDIO_WORKER_EXTRACT:parseSimilarTimesCache__*/
/*__STUDIO_WORKER_EXTRACT:studioChicagoWeekdayHour__*/
/*__STUDIO_WORKER_EXTRACT:studioHeatmapWindow__*/
/*__STUDIO_WORKER_EXTRACT:studioBuildSimilarHeatmap__*/
/*__STUDIO_WORKER_EXTRACT:studioOwnScheduleHeatmap__*/
/*__STUDIO_WORKER_EXTRACT:studioMergeSeedWatchlist__*/
/*__STUDIO_WORKER_EXTRACT:studioReadSimilarWatchlist__*/
/*__STUDIO_WORKER_EXTRACT:studioEnsureSimilarWatchlist__*/
/*__STUDIO_WORKER_EXTRACT:studioResolveSimilarTimesTheme__*/
/*__STUDIO_WORKER_EXTRACT:studioTimedWatchlistAccounts__*/
/*__STUDIO_WORKER_EXTRACT:studioManualSweepWatchlistAccounts__*/
/*__STUDIO_WORKER_EXTRACT:studioSimilarAccountStale__*/
/*__STUDIO_WORKER_EXTRACT:studioNormalizeSimilarStatus__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsBuildOverview__*/
/*__STUDIO_WORKER_EXTRACT:studioBuildSimilarTimesView__*/
/*__STUDIO_WORKER_EXTRACT:getInsightsWatchlist__*/
/*__STUDIO_WORKER_EXTRACT:putInsightsWatchlist__*/
/*__STUDIO_WORKER_EXTRACT:studioLoadSimilarTimesView__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsSafeJson__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsMetaIdentity__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsConnectionStateFromError__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsLatestSyncByPlatform__*/
/*__STUDIO_WORKER_EXTRACT:getInsightsConnections__*/
/*__STUDIO_WORKER_EXTRACT:studioInsightsMilestoneSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:getInsightsPosts__*/
/*__STUDIO_WORKER_EXTRACT:postInsightsChat__*/
/*__STUDIO_WORKER_EXTRACT:getInsightsBestTimes__*/
/*__STUDIO_WORKER_EXTRACT:getInsightsCaptions__*/
/*__STUDIO_WORKER_EXTRACT:getInsightsSimilarTimes__*/
/*__STUDIO_WORKER_EXTRACT:postInsightsSimilarTimesSweep__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputNativeIdFields__*/
/*__STUDIO_WORKER_EXTRACT:studioFirstPartySnapshotFields__*/
/*__STUDIO_WORKER_EXTRACT:studioPersistFirstPartySnapshot__*/
/*__STUDIO_WORKER_EXTRACT:studioResolveTikTokOwnedVideoId__*/
/*__STUDIO_WORKER_EXTRACT:studioFetchOwnedOutputAnalytics__*/
/*__STUDIO_WORKER_EXTRACT:studioSweepPublishedInsights__*/
/*__STUDIO_WORKER_EXTRACT:studioFetchOutputInsights__*/
/*__STUDIO_WORKER_EXTRACT:studioSanitizeIgHandle__*/
/*__STUDIO_WORKER_EXTRACT:studioSanitizeYtHandle__*/
/*__STUDIO_WORKER_EXTRACT:studioTruncateInsightError__*/
/*__STUDIO_WORKER_EXTRACT:studioFetchInstagramBusinessDiscovery__*/
/*__STUDIO_WORKER_EXTRACT:studioFetchYoutubePublicUploads__*/
const STUDIO_INSIGHTS_DISCOVERY_QUERIES = Object.freeze({
  chicago: [
    "Chicago travel vlog",
    "Chicago city guide",
    "things to do in Chicago",
    "Chicago food tour",
    "Explore Chicago",
  ],
  la: [
    "Los Angeles travel vlog",
    "things to do in Los Angeles",
    "LA city guide",
  ],
  nyc: [
    "New York City travel vlog",
    "things to do in New York",
    "NYC city guide",
  ],
  miami: [
    "Miami travel vlog",
    "things to do in Miami",
    "Miami city guide",
    "Miami Beach food tour",
  ],
});

/*__STUDIO_WORKER_EXTRACT:studioStampYoutubeCreatorDiscoveryRun__*/
/*__STUDIO_WORKER_EXTRACT:studioDiscoverYoutubeChicagoCreators__*/
/*__STUDIO_WORKER_EXTRACT:postInsightsDiscover__*/
/*__STUDIO_WORKER_EXTRACT:engagementThemeContextRecord__*/
/*__STUDIO_WORKER_EXTRACT:engagementDeps__*/
/*__STUDIO_WORKER_EXTRACT:resolveEngagementProfile__*/
/*__STUDIO_WORKER_EXTRACT:getEngagementSettings__*/
/*__STUDIO_WORKER_EXTRACT:putEngagementSettings__*/
/*__STUDIO_WORKER_EXTRACT:postEngagementDiscover__*/
/*__STUDIO_WORKER_EXTRACT:getEngagementRecommendations__*/
/*__STUDIO_WORKER_EXTRACT:postEngagementAction__*/
/*__STUDIO_WORKER_EXTRACT:getEngagementInsights__*/
/*__STUDIO_WORKER_EXTRACT:postPlaceReviewsDiscover__*/
/*__STUDIO_WORKER_EXTRACT:getPlaceReviews__*/
/*__STUDIO_WORKER_EXTRACT:postPlaceReviewAction__*/
/*__STUDIO_WORKER_EXTRACT:studioSweepSimilarAccountTimes__*/
/*__STUDIO_WORKER_EXTRACT:restoreParentContentItemFromStudioUmbrella__*/
/*__STUDIO_WORKER_EXTRACT:markParentContentItemAsStudioUmbrella__*/
/*__STUDIO_WORKER_EXTRACT:finishedDestinationKeyFromPlatformOutput__*/
/*__STUDIO_WORKER_EXTRACT:listExistingFinishedPlatformOutputs__*/
/*__STUDIO_WORKER_EXTRACT:keepFinishedOutputRows__*/
/*__STUDIO_WORKER_EXTRACT:fanoutProductionRequestOutputsToContentItems__*/
/*__STUDIO_WORKER_EXTRACT:completeProductionRequestPromotionSideEffects__*/
/*__STUDIO_WORKER_EXTRACT:assertProductionRequestFanoutComplete__*/
/*__STUDIO_WORKER_EXTRACT:cancelSiblingProductionRequestsForIdea__*/
/*__STUDIO_WORKER_EXTRACT:studioNyc20261121HandoffCron__*/
/*__STUDIO_WORKER_EXTRACT:studioRecoverFreeSkylineFerryFanoutCron__*/
/*__STUDIO_WORKER_EXTRACT:studioRecoverEmptyPlatformOutputCron__*/
/*__STUDIO_WORKER_EXTRACT:studioResumeFreeSkylineHeldProduceCron__*/
/*__STUDIO_WORKER_EXTRACT:bindFinishedVideoPromotionOwner__*/
/*__STUDIO_WORKER_EXTRACT:finalizeProductionRequestPromotion__*/
// A blank Voiceover_URL with a Drive file id is a read we already paid for.
// Clearing that id made the next P2 pulse buy the same sentence again
// (Getty Sunset Frame, Content 608, repeated Briony history). Keep it.
// Thumbnail residue can still be cleared; that path does not call ElevenLabs.
/*__STUDIO_WORKER_EXTRACT:item4StaleMediaRunClears__*/
/*__STUDIO_WORKER_EXTRACT:armStudioParentForP3Handoff__*/
/*__STUDIO_WORKER_EXTRACT:pulseStudioP2Handoff__*/
/*__STUDIO_WORKER_EXTRACT:pulseStudioP3Handoff__*/
/*__STUDIO_WORKER_EXTRACT:pulseStudioC2Handoff__*/
/*__STUDIO_WORKER_EXTRACT:promoteProductionRequestViaI3I4__*/
const STUDIO_PROMOTION_CONTENT_TYPES = new Set([
  "Vertical Short Video",
  "Story",
  "Carousel",
  "Feed Post",
  "Text Post",
  "Thread",
  "Longform Video",
  "Thumbnail / Promo Still",
  "Event / Flyer Post",
  "Photo Set",
]);

// Phase 2A promotion intentionally limits selection to platforms with an
// already-established ChicagoShining execution path. Other platforms can be added only after their publishing chains are productionized.
const STUDIO_PROMOTION_PLATFORMS = new Set(["Instagram", "Facebook", "TikTok", "YouTube"]);
const STUDIO_TRISTATE = new Set(["Use Profile Default", "Yes", "No"]);

/*__STUDIO_WORKER_EXTRACT:cleanPromotionPayload__*/
/*__STUDIO_WORKER_EXTRACT:promotionWebhookUrl__*/
/*__STUDIO_WORKER_EXTRACT:fetchPromotionHandoff__*/
/*__STUDIO_WORKER_EXTRACT:promotionCompleted__*/
/*__STUDIO_WORKER_EXTRACT:waitForPromotionResult__*/
/*__STUDIO_WORKER_EXTRACT:promoteIdeaViaI3I4__*/
/*__STUDIO_WORKER_EXTRACT:ideaPhotoListeningSessionRoute__*/
/*__STUDIO_WORKER_EXTRACT:lockIdeaPhotoListeningForProduction__*/
/*__STUDIO_WORKER_EXTRACT:ideaSelectedPhotoIds__*/
/*__STUDIO_WORKER_EXTRACT:sameIdeaPhotoWaitSelection__*/
/*__STUDIO_WORKER_EXTRACT:hydrateIdeaProductionAfterOpen__*/
/*__STUDIO_WORKER_EXTRACT:queueIdeaProductionAfterOpen__*/
/*__STUDIO_WORKER_EXTRACT:getAuthorizedIdeaRoute__*/
/*__STUDIO_WORKER_EXTRACT:approveIdeaAndWaitForPhotos__*/
/*__STUDIO_WORKER_EXTRACT:ideaPhotoWatchContentType__*/
/*__STUDIO_WORKER_EXTRACT:ideaPhotoWatchRange__*/
/*__STUDIO_WORKER_EXTRACT:ideaPhotoAutoListenContentType__*/
/*__STUDIO_WORKER_EXTRACT:ideaHasExplicitPhotoProductionConfig__*/
/*__STUDIO_WORKER_EXTRACT:autoListenOpenPhotoIdeas__*/
/*__STUDIO_WORKER_EXTRACT:watchIdeaPhotosRoute__*/
/*__STUDIO_WORKER_EXTRACT:matchIdeaPhotosRoute__*/
/*__STUDIO_WORKER_EXTRACT:ideaTimedScriptCatalogRow__*/
/*__STUDIO_WORKER_EXTRACT:pulseIdeaTimedScriptWriter__*/
/*__STUDIO_WORKER_EXTRACT:scriptedShortUnassignedMessage__*/
/*__STUDIO_WORKER_EXTRACT:proposeScriptedShortRoute__*/
/*__STUDIO_WORKER_EXTRACT:reviseScriptedShortRoute__*/
/*__STUDIO_WORKER_EXTRACT:acceptScriptedShortRoute__*/
/*__STUDIO_WORKER_EXTRACT:feedPostNotesWithoutTimeline__*/
/*__STUDIO_WORKER_EXTRACT:acceptSingleImageFeedPost__*/
/** Feed Post / Carousel / Photo Set: attach chosen stills with no voiceover timeline. */
/*__STUDIO_WORKER_EXTRACT:acceptStillsIdeaPackage__*/
/*__STUDIO_WORKER_EXTRACT:vibeCutPlanFromBody__*/
/*__STUDIO_WORKER_EXTRACT:planVibeCutRoute__*/
/*__STUDIO_WORKER_EXTRACT:anotherVibeCutRoute__*/
/*__STUDIO_WORKER_EXTRACT:createIdeaTimedScriptRoute__*/
/*__STUDIO_WORKER_EXTRACT:findDraftProductionRequestForIdea__*/
/*__STUDIO_WORKER_EXTRACT:rankStillsForIdeaPhotoWait__*/
/*__STUDIO_WORKER_EXTRACT:rankVideosForScriptedShortProposal__*/
/*__STUDIO_WORKER_EXTRACT:unfinishedIntakeBatchIds__*/
/*__STUDIO_WORKER_EXTRACT:applyLibraryAssetsToProductionRequest__*/
/*__STUDIO_WORKER_EXTRACT:directIdeaUploadState__*/
/*__STUDIO_WORKER_EXTRACT:linkIdeaUploadedAssets__*/
/*__STUDIO_WORKER_EXTRACT:resumeIdeaDirectUploadedAssets__*/
/*__STUDIO_WORKER_EXTRACT:evaluateAndMaybeAttachWaitingIdeaPhotos__*/
/*__STUDIO_WORKER_EXTRACT:matchNewlyCreatedIdeaPhotos__*/
/*__STUDIO_WORKER_EXTRACT:scanIdeaPhotoMatchingQuality__*/
/*__STUDIO_WORKER_EXTRACT:runWaitingIdeaPhotoMatches__*/
/*__STUDIO_WORKER_EXTRACT:listContent__*/
const OUTPUT_LIST_FIELDS = [
  "Output_ID",
  "Platform",
  "Format",
  "Platform_Output_Type",
  "Studio_Output_Type",
  "Aspect_Ratio",
  "Output_Status",
  "Render_Status",
  "Review_Status",
  "Publish_Status",
  // Small scalar evidence fields for stale IG Reel publishing display. Never
  // infer remote completion or turn this list into publication authorization.
  "Publish_Locked_By",
  "Publish_Locked_At",
  "Publish_Started_At",
  "Last_Publish_Attempt_At",
  "Platform_Media_ID",
  "Studio_Render_Review_Hold_Active",
  "Studio_Render_Review_Hold_ID",
  "Studio_Render_Review_Hold_Owner",
  "Test_Run_ID",
  "Replace_Transaction_ID",
  "Publish_Method",
  "Auto_Publish_Enabled",
  "Do_Not_Publish",
  "Final_File_URL",
  "Final_File_Name",
  "Publish_Asset_URL",
  "Output_Title",
  "Output_Caption",
  "Output_Notes",
  "Output_Hashtags",
  "Thumbnail_URL",
  "Clip_1_URL",
  "Selected_Clip_1_URL",
  "Scheduled_Post_Date",
  "Studio_Scheduled_At",
  "YouTube_Scheduled_Publish_At",
  "Studio_Preview_URL",
  "Studio_Preview_Updated_At",
  "Output_URL",
  "Platform_Post_URL",
  "Platform_Post_ID",
  "Published_At",
  "TikTok_Draft_Status",
  "Manual_Published_URL",
  "FB_Publish_Status",
  "FB_Slideshow_Status",
  "IG_Carousel_Status",
  "IG_Story_Status",
  "YouTube_Stage",
  "YouTube_Video_ID",
  "YouTube_Package_Status",
  "YouTube_Upload_Status",
  "YouTube_Processing_Status",
  "YouTube_Upload_Progress_Percent",
  "YouTube_Processing_Progress_Percent",
  "Content_Item",
  // Production request is resolved from Content_Item; no Production_Request column exists here.
  "Content_Profile",
  "Carousel Slides",
  "Composition_ID",
  // Scalar proof of selected media for the lean Pipeline list (not multi-KB JSON).
  "Selected_Clip_Count",
  // Keep Pipeline list lean: Selected_Assets_JSON / Creative_Render_Manifest_JSON
  // are multi‑KB per row and stall mobile /api/outputs (Connecting… / Loading outputs…).
  // Creative detail routes still fetch the full record when opened.
  "Publish_Retry_Eligible",
  "Asset_Selection_Retry_Eligible",
  "Asset_Selection_Status",
  "Manual_Completion_Status",
  "Manual_Fallback_Required",
  "Studio_Publish_Dispatch_At",
  "Studio_Publish_Dispatch_Count",
  "TikTok_Draft_Publish_ID",
  "TikTok_Draft_Delivered_At",
  "TikTok_Draft_Email_Sent_At",
  "YouTube_Upload_Completed_At",
  "Music_Status",
  "Publish_Error_Stage",
  "Publish_Error_Message",
  "Studio_Publish_Dispatch_Note",
  "Remotion_Error_Message",
  "Final_File_Error_Message",
  "IG_Carousel_Error_Message",
  "Music_Error_Message",
  "FB_Slideshow_Error_Message",
  "YouTube_Error_Message",
  "YouTube_Processing_Failure_Reason",
  "YouTube_Rejection_Reason",
  "Remotion_Job_ID",
  "Review_Decision_At",
  "YouTube_Privacy_Status",
];

/*__STUDIO_WORKER_EXTRACT:scheduleGridContentById__*/
/*__STUDIO_WORKER_EXTRACT:listOutputScheduleGrid__*/
const STUDIO_READ_SNAPSHOT_FRESH_MS = 25000;
const PIPELINE_OUTPUT_LIST_CACHE_MS = STUDIO_READ_SNAPSHOT_FRESH_MS;
const PIPELINE_OPEN_PACK_CACHE_MS = 30000;
const STUDIO_READ_SNAPSHOT_WARM_MS = 2 * 60 * 1000;
let pipelineListHealAt = 0;

/*__STUDIO_WORKER_EXTRACT:studioMappedListSnapshotFresh__*/
/*__STUDIO_WORKER_EXTRACT:readMappedListSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:writeMappedListSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:scheduleMappedListRefresh__*/
/*__STUDIO_WORKER_EXTRACT:respondStudioMappedList__*/
/*__STUDIO_WORKER_EXTRACT:loadOpenPipelineOutputPack__*/
/*__STUDIO_WORKER_EXTRACT:pipelineContentLabelsById__*/
function schedulePipelineListHeal(ctx, env, records) {
  if (!ctx || typeof ctx.waitUntil !== "function") return;
  const now = Date.now();
  if (now - pipelineListHealAt < 60000) return;
  pipelineListHealAt = now;
  ctx.waitUntil((async () => {
    let manualLiveHealBudget = 5;
    let staleManualHealBudget = 8;
    for (const record of (records || []).slice(0, 40)) {
      let current = record;
      try {
        current = await phase6RestoreProductionReviewReady(env, current);
        if (staleManualHealBudget > 0 && staleManualFlagsOnPublishedFields(current?.fields || current)) {
          staleManualHealBudget -= 1;
          current = await healStaleManualFlagsOnPublishedRecord(env, current);
        }
        if (manualLiveHealBudget > 0 && youtubeManualLiveVideoHealCandidate(current?.fields || current)) {
          manualLiveHealBudget -= 1;
          current = await healYoutubeManualWithLiveVideoRecord(env, current, { autoHealed: true });
        }
      } catch (error) {
        console.warn("pipeline list heal skipped", record?.id, error);
      }
    }
    const stalled = (records || []).filter((record) => {
      const output = String(f(record, "Output_Status") || "");
      const render = String(f(record, "Render_Status") || "");
      // A ready/waiting render without a Remotion job can be stranded when
      // its original producer dispatch was lost. Requeue the parent request;
      // Requeue at most once per parent request in this bounded sweep.
      // Never requeue native-photo routes, finished media, or active jobs.
      if (render === "Native Photo Route" || render === "Rendering") return false;
      return /^in production$/i.test(output)
        && !String(f(record, "Remotion_Job_ID") || "").trim()
        && !String(f(record, "Final_File_URL") || "").trim()
        && (!render || isRenderQueueCandidateStatus(render));
    });
    if (!stalled.length) return;
    const requestIds = [];
    for (const record of stalled) {
      let requestId = studioOutputProductionRequestId(record);
      if (!requestId) {
        const contentId = studioFirstLinkedId(f(record, "Content_Item"));
        if (!contentId) continue;
        try {
          const parent = await airtableFetch(env, env.AIRTABLE_CONTENT_TABLE_ID, contentId);
          requestId = studioFirstLinkedId(f(parent, "Production_Request"))
            || studioFirstLinkedId(f(parent, "Production Requests"));
        } catch {
          continue;
        }
      }
      if (requestId && !requestIds.includes(requestId)) requestIds.push(requestId);
    }
    for (const requestId of requestIds.slice(0, 4)) {
      try { await enqueueStudioProductionJob(env, requestId); } catch (error) {
        console.warn("Pipeline produce enqueue failed", requestId, error);
      }
    }
  })());
}

/*__STUDIO_WORKER_EXTRACT:readPipelineOutputsSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:writePipelineOutputsSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:loadManualActionPipelineOutputs__*/
/*__STUDIO_WORKER_EXTRACT:buildPipelineOutputsPayloadFromSupabase__*/
/*__STUDIO_WORKER_EXTRACT:buildPipelineOutputsPayload__*/
const STUDIO_SUPABASE_SYNC_LAST_KEY = "studio/state/supabase-pipeline-sync-last.json";

/*__STUDIO_WORKER_EXTRACT:readStudioSupabaseSyncLast__*/
/*__STUDIO_WORKER_EXTRACT:writeStudioSupabaseSyncLast__*/
/*__STUDIO_WORKER_EXTRACT:studioSyncSupabasePipelineReads__*/
/*__STUDIO_WORKER_EXTRACT:getStudioSupabaseSyncStatus__*/
/*__STUDIO_WORKER_EXTRACT:getStudioSupabaseMirrorCheck__*/
/*__STUDIO_WORKER_EXTRACT:getStudioSupabaseAuthProve__*/
/*__STUDIO_WORKER_EXTRACT:postStudioSupabaseSync__*/
/*__STUDIO_WORKER_EXTRACT:warmOldestStudioReadSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:mappedTikTokNeedsLivePublishCheck__*/
/*__STUDIO_WORKER_EXTRACT:overlayLiveTikTokPublishRows__*/
/*__STUDIO_WORKER_EXTRACT:mergeLatestPipelineWithManualRows__*/
/*__STUDIO_WORKER_EXTRACT:listOutputs__*/
/*__STUDIO_WORKER_EXTRACT:listMusic__*/
/*__STUDIO_WORKER_EXTRACT:musicSortName__*/
/*__STUDIO_WORKER_EXTRACT:sortMusicRecords__*/
/*__STUDIO_WORKER_EXTRACT:toggleMusicFavorite__*/
/*__STUDIO_WORKER_EXTRACT:findMusicLibraryUsages__*/
/*__STUDIO_WORKER_EXTRACT:trashStudioMusicOnDrive__*/
/*__STUDIO_WORKER_EXTRACT:deleteMusicLibraryTrack__*/
const MUSIC_LIBRARY_MAX_FILES = 8;
const MUSIC_LIBRARY_MAX_FILE_BYTES = 40 * 1024 * 1024;
const GDRIVE_MUSIC_FOLDER_ID = "1mzNHcVmeXb6I2WybJD5iOTrJUDRQJIN3";

/*__STUDIO_WORKER_EXTRACT:promoteStudioMusicToDrive__*/
/*__STUDIO_WORKER_EXTRACT:uploadMusicLibraryTracks__*/
const ASSET_LIBRARY_MAX_FILES = 8;
const ASSET_LIBRARY_LIST_FORMULA = "AND(OR({Media_Class}='Image',{Media_Class}='Graphic',{Media_Class}='Video'),OR({Asset_Role}!='Music',{Asset_Role}=BLANK()),NOT(FIND('fill-crop',LOWER({Asset Name}&''))))";
const ASSET_LIBRARY_PAGE_SIZE = 5;
const ASSET_LIBRARY_MAX_PAGE_SIZE = 50;
const PUBLISHED_LIBRARY_LIST_FORMULA = 'AND({Test_Run_ID}=BLANK(),{Published_At}!="")';

/*__STUDIO_WORKER_EXTRACT:coerceLibraryDurationSeconds__*/
/*__STUDIO_WORKER_EXTRACT:publishedLibraryFilterFormula__*/
/*__STUDIO_WORKER_EXTRACT:publishedFinalFileId__*/
/*__STUDIO_WORKER_EXTRACT:publishedDurationSeconds__*/
/*__STUDIO_WORKER_EXTRACT:collectJsonDriveIds__*/
/*__STUDIO_WORKER_EXTRACT:publicMediaObjectKey__*/
/*__STUDIO_WORKER_EXTRACT:publishedLibraryObjectKey__*/
/*__STUDIO_WORKER_EXTRACT:attachPublishedLibraryFileSizes__*/
/*__STUDIO_WORKER_EXTRACT:mapPublishedLibraryFile__*/
/*__STUDIO_WORKER_EXTRACT:publishedFileReleaseGuard__*/
/*__STUDIO_WORKER_EXTRACT:collectPublishedMasterDriveIds__*/
/*__STUDIO_WORKER_EXTRACT:listPublishedLibraryFiles__*/
/*__STUDIO_WORKER_EXTRACT:readLibraryCrossScopeSetting__*/
/*__STUDIO_WORKER_EXTRACT:resolveLibraryCrossScope__*/
/*__STUDIO_WORKER_EXTRACT:mediaAssetProfileScopeForId__*/
/*__STUDIO_WORKER_EXTRACT:resolveLibraryScopeProfileId__*/
/*__STUDIO_WORKER_EXTRACT:resolveLibraryScopeProfile__*/
/*__STUDIO_WORKER_EXTRACT:libraryProfileScopeFormula__*/
/*__STUDIO_WORKER_EXTRACT:assetLibraryFilterFormula__*/
/*__STUDIO_WORKER_EXTRACT:mapLibraryAsset__*/
/*__STUDIO_WORKER_EXTRACT:listAssetLibrary__*/
/*__STUDIO_WORKER_EXTRACT:promoteStudioAssetToDrive__*/
/*__STUDIO_WORKER_EXTRACT:listLibraryBatchExistingNames__*/
/*__STUDIO_WORKER_EXTRACT:uploadAssetLibraryItems__*/
/*__STUDIO_WORKER_EXTRACT:findAssetLibraryUsages__*/
/*__STUDIO_WORKER_EXTRACT:trashStudioAssetOnDrive__*/
/*__STUDIO_WORKER_EXTRACT:renameStudioAssetOnDrive__*/
/*__STUDIO_WORKER_EXTRACT:libraryAssetProfilesById__*/
/*__STUDIO_WORKER_EXTRACT:assertLibrarySourceAsset__*/
/*__STUDIO_WORKER_EXTRACT:assignLibraryAssetProfile__*/
const LIBRARY_CLASSIFY_ALL_LIMIT = 200;
const LIBRARY_CLASSIFY_PENDING_FORMULA = libraryClassifyPendingFormula(ASSET_LIBRARY_LIST_FORMULA);

/*__STUDIO_WORKER_EXTRACT:stampLibraryAssetsClassifying__*/
// Studio "Classify all": every photo/clip that already has a Content Profile and is still
// Needs Classification / Classification Error goes to A3 in one background run.
/*__STUDIO_WORKER_EXTRACT:classifyAllLibraryAssets__*/
/*__STUDIO_WORKER_EXTRACT:pulseLibraryAssetClassification__*/
/*__STUDIO_WORKER_EXTRACT:studioHealStaleLibraryClassification__*/
/*__STUDIO_WORKER_EXTRACT:manualLibraryClassificationRoute__*/
/*__STUDIO_WORKER_EXTRACT:renameAssetLibraryItem__*/
/*__STUDIO_WORKER_EXTRACT:deleteAssetLibraryItem__*/
/*__STUDIO_WORKER_EXTRACT:patchAssetLibraryDuration__*/
/*__STUDIO_WORKER_EXTRACT:driveTrashLooksGone__*/
/*__STUDIO_WORKER_EXTRACT:stampPublishedFileReleased__*/
/*__STUDIO_WORKER_EXTRACT:deletePublishedR2Keys__*/
/*__STUDIO_WORKER_EXTRACT:loadContentItemSiblingOutputs__*/
/*__STUDIO_WORKER_EXTRACT:clearParentProductionJobJsonIfFullyReleased__*/
/*__STUDIO_WORKER_EXTRACT:outputNeedsMediaReleaseLocal__*/
/*__STUDIO_WORKER_EXTRACT:releasePublishedOutputMedia__*/
/*__STUDIO_WORKER_EXTRACT:releasePublishedLibraryFile__*/
/*__STUDIO_WORKER_EXTRACT:studioPostPublishReleaseDryRunEnabled__*/
/*__STUDIO_WORKER_EXTRACT:studioSweepPostPublishMediaRelease__*/
/*__STUDIO_WORKER_EXTRACT:studioReleaseDerivedFillCropsForOutput__*/
/*__STUDIO_WORKER_EXTRACT:studioReleaseContentItemVoiceoverThumbnail__*/
/*__STUDIO_WORKER_EXTRACT:fetchGoogleDriveAudio__*/
/*__STUDIO_WORKER_EXTRACT:copyDriveAudioHeaders__*/
/*__STUDIO_WORKER_EXTRACT:studioMusicR2Preview__*/
/*__STUDIO_WORKER_EXTRACT:musicPreview__*/
const ITEM4_PREVIEW_SMV1_NAME =
  "SMV1 - Studio Media Authority + Platform Variant Worker v0.6.3 - Media Link Isolation";

/*__STUDIO_WORKER_EXTRACT:item4PreviewSettingValueExpr__*/
/*__STUDIO_WORKER_EXTRACT:item4PreviewR2KeyExpr__*/
/*__STUDIO_WORKER_EXTRACT:item4PreviewR2UrlExpr__*/
/*__STUDIO_WORKER_EXTRACT:item4PreviewR2UploadModule__*/
/*__STUDIO_WORKER_EXTRACT:item4PreviewQueueReadyModule__*/
/*__STUDIO_WORKER_EXTRACT:item4PreviewRouteBlueprint__*/
/*__STUDIO_WORKER_EXTRACT:item4ValidateGeneratedMakeBlueprint__*/
/*__STUDIO_WORKER_EXTRACT:item4AssertPreviewBranchFilters__*/
/*__STUDIO_WORKER_EXTRACT:item4SourceAuthorityInterfaceRows__*/
/*__STUDIO_WORKER_EXTRACT:item4CollectStringSlots__*/
/*__STUDIO_WORKER_EXTRACT:item4SetPath__*/
/*__STUDIO_WORKER_EXTRACT:item4R2PromptSlot__*/
/*__STUDIO_WORKER_EXTRACT:item4FlattenMakeModules__*/
/*__STUDIO_WORKER_EXTRACT:item4FindR2ContextModule__*/
/*__STUDIO_WORKER_EXTRACT:item4FindR2AiModule__*/
/*__STUDIO_WORKER_EXTRACT:item4FindR2FailfastModule__*/
let item4MakeHardeningOpenCache = { at: 0, promise: null, result: null };

/*__STUDIO_WORKER_EXTRACT:item4RecoverStaleR2BaselineReads__*/
/*__STUDIO_WORKER_EXTRACT:deferItem4MakeHardening__*/
async function item4EnsureMakeHardeningFromWorkspaceOpen(env, options = {}) {
  // Ordinary Item 4 polling may reuse a short-lived result, but an explicit
  // /item4 status GET MUST be able to force a fresh live Make inspection after
  // a Worker deployment. This prevents an older in-memory result from suppressing
  // a newly deployed repair contract.
  const force = options?.force === true;
  const buildKey = "0.10.42";
  const now = Date.now();
  if (!force && item4MakeHardeningOpenCache.promise) return item4MakeHardeningOpenCache.promise;
  if (!force && item4MakeHardeningOpenCache.result && item4MakeHardeningOpenCache.buildKey === buildKey && now - item4MakeHardeningOpenCache.at < 120000) {
    return item4MakeHardeningOpenCache.result;
  }
  const promise = (async () => {
    const stale = await item4RecoverStaleR2BaselineReads(env);
    const result = { stale_recovery: stale, p3_single_parent: null, p3_source_authority: null, r2: null };
    // v0.10.4: the single-parent route is a separate contract and MUST NOT be
    // blocked by an older exact-source hardener. Run it first and isolate errors.
    try { result.p3_single_parent = await item4EnsureP3SingleParentRoute(env); }
    catch (error) { result.p3_single_parent = { ok: false, deferred: true, error: error instanceof Error ? error.message : String(error) }; }
    try { result.p3_source_authority = await item4EnsureP3StudioSourceAuthority(env); }
    catch (error) { result.p3_source_authority = { ok: false, deferred: true, error: error instanceof Error ? error.message : String(error) }; }
    try { result.r2 = await item4EnsureR2StudioExactSourceGuard(env); }
    catch (error) { result.r2 = { ok: false, deferred: true, error: error instanceof Error ? error.message : String(error) }; }
    item4MakeHardeningOpenCache = { at: Date.now(), promise: null, result, buildKey };
    return result;
  })();
  item4MakeHardeningOpenCache = { ...item4MakeHardeningOpenCache, promise, buildKey };
  try { return await promise; }
  finally {
    if (item4MakeHardeningOpenCache.promise === promise) item4MakeHardeningOpenCache.promise = null;
  }
}

/*__STUDIO_WORKER_EXTRACT:item4EnsureR2StudioExactSourceGuard__*/
/*__STUDIO_WORKER_EXTRACT:item4P3SourceFieldInterfaceRows__*/
/*__STUDIO_WORKER_EXTRACT:item4EnsureP3StudioSourceAuthority__*/
const STUDIO_P3_REMOTION_HANDOFF_MARKER = "STUDIO_P3_REMOTION_HANDOFF_V4";
// Make IML has no or() function. Use | inside if(), matching Make's own repair hint.
const STUDIO_P3_NATIVE_PHOTO_STATUS_IF =
  '{{if(102.Studio_Output_Type = "Multi-Photo" | 102.Studio_Output_Type = "Carousel" | 102.Studio_Output_Type = "Multi-Image Post"; "Ready for Review"; "In Production")}}';
const STUDIO_P3_NATIVE_PHOTO_SELECTION_IF =
  '{{if(102.Studio_Output_Type = "Multi-Photo" | 102.Studio_Output_Type = "Carousel" | 102.Studio_Output_Type = "Multi-Image Post"; ""; "Selected")}}';

/*__STUDIO_WORKER_EXTRACT:item4P3SingleParentEnrichmentRecord__*/
/*__STUDIO_WORKER_EXTRACT:item4P3Module103HasRemotionHandoff__*/
/*__STUDIO_WORKER_EXTRACT:item4ApplyP3RemotionHandoff__*/
/*__STUDIO_WORKER_EXTRACT:item4PatchP3SingleParentBlueprint__*/
/*__STUDIO_WORKER_EXTRACT:item4QueueP3SingleParentViaAdminBridge__*/
/*__STUDIO_WORKER_EXTRACT:item4LatestP3BlueprintFromAdminQueue__*/
/*__STUDIO_WORKER_EXTRACT:item4EnsureP3SingleParentRouteDirect__*/
/*__STUDIO_WORKER_EXTRACT:item4RecordP3DirectDiagnostic__*/
/*__STUDIO_WORKER_EXTRACT:item4EnsureP3SingleParentRoute__*/
/*__STUDIO_WORKER_EXTRACT:item4EnsureSmv1PreviewCacheWorker__*/
/*__STUDIO_WORKER_EXTRACT:item4PreviewPendingRows__*/
/*__STUDIO_WORKER_EXTRACT:item4DrainPreviewCacheWorker__*/
/*__STUDIO_WORKER_EXTRACT:mediaAssetPreviewRecordIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:fetchGoogleDriveInlineImage__*/
/*__STUDIO_WORKER_EXTRACT:copyDriveImageHeaders__*/
/*__STUDIO_WORKER_EXTRACT:item4PreviewQueueRowForMediaAsset__*/
/*__STUDIO_WORKER_EXTRACT:fetchStudioR2Preview__*/
/*__STUDIO_WORKER_EXTRACT:mediaAssetDriveThumbnailPreview__*/
/*__STUDIO_WORKER_EXTRACT:mediaAssetImagePreview__*/
/*__STUDIO_WORKER_EXTRACT:outputPreviewRecordIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:mediaAssetVideoStream__*/
/*__STUDIO_WORKER_EXTRACT:fetchGoogleDriveVideo__*/
/*__STUDIO_WORKER_EXTRACT:copyDriveVideoHeaders__*/
/*__STUDIO_WORKER_EXTRACT:fetchStudioPreviewVideo__*/
/*__STUDIO_WORKER_EXTRACT:copyStudioPreviewHeaders__*/
/*__STUDIO_WORKER_EXTRACT:outputPreview__*/
const PHASE6_CAROUSEL_SLIDES_TABLE = "Carousel Slides";
const PHASE6_STYLE_PRESETS = [
  "Chicago Editorial", "Glass Card", "Black Gold Arched", "Plain / Minimal", "No Text",
  "Clean Documentary", "3D Colorful"
];
const PHASE6_TEXT_ROLES = ["overlay", "title-card", "callout-card", "end-card"];
const PHASE6_POSITIONS = ["top", "upper-third", "center", "lower-third", "bottom", "left", "right"];
const PHASE6_FOCAL_POINTS = ["center", "top", "bottom", "left", "right", "top-left", "top-right", "bottom-left", "bottom-right"];
const PHASE6_FIT_MODES = ["fill_crop", "full_with_blur", "full_with_solid_background"];
const PHASE6_MOTIONS = ["none", "slowZoom", "slowZoomOut", "panLeft", "panRight", "panUp", "panDown", "kenBurnsLeft", "kenBurnsRight"];
const PHASE6_TRANSITIONS = ["none", "fade", "slideLeft", "slideRight", "zoom"];
const PHASE6_VOICES = ["Kate", "George"]; // legacy display fallback only
const PHASE6_VOICE_CATALOG_TABLE = "ElevenLabs Voices";
const PHASE6_DEFAULT_VOICE_ID = "xVQH621DS3eyBYrseRt5";
const PHASE6_GEORGE_VOICE_ID = "JBFqnCBsd6RMkjVDRZzb";

/*__STUDIO_WORKER_EXTRACT:phase6NarrationVoiceFallback__*/
/**
 * Prefer Production Request / Content Item Voice_ID, then the Content Profile
 * default narration voice (Miami=Mary). Do not fall through to Kate while those
 * are present — Pipeline Open Review used to ignore them and show Kate.
 */
/*__STUDIO_WORKER_EXTRACT:phase6ResolveNarrationVoice__*/
/*__STUDIO_WORKER_EXTRACT:phase6NarrationVoiceFromRequest__*/
const PHASE6_P0202_SCENARIO_ID = 5893683;
const PHASE6_R2_SCENARIO_ID = 5569495;
const PHASE6_R3_SCENARIO_ID = 5557966;
const PHASE6_R4_SCENARIO_ID = 5556716;
const PHASE6_R5_SCENARIO_ID = 5565333;
const PHASE6_RR1_SCENARIO_ID = 5576363;
const PHASE6_RR2_SCENARIO_ID = 5576353;

/*__STUDIO_WORKER_EXTRACT:phase6RecordIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:phase6ParseJson__*/
/*__STUDIO_WORKER_EXTRACT:phase6Number__*/
/*__STUDIO_WORKER_EXTRACT:phase6Clamp__*/
/*__STUDIO_WORKER_EXTRACT:phase6ResolvedVoiceoverVolume__*/
/*__STUDIO_WORKER_EXTRACT:phase6AudioMixFieldsFromPayload__*/
/*__STUDIO_WORKER_EXTRACT:phase6ProductionMixAction__*/
/*__STUDIO_WORKER_EXTRACT:phase6AssertProductionAudioMixAllowed__*/
/*__STUDIO_WORKER_EXTRACT:phase6AllowsProductionMixContinuation__*/
/*__STUDIO_WORKER_EXTRACT:phase6Bool__*/
/*__STUDIO_WORKER_EXTRACT:phase6Text__*/
/*__STUDIO_WORKER_EXTRACT:phase6VariantForRatio__*/
/*__STUDIO_WORKER_EXTRACT:phase6SlidePreviewUrl__*/
/*__STUDIO_WORKER_EXTRACT:mapPhase6CreativeSlide__*/
/*__STUDIO_WORKER_EXTRACT:phase6VirtualSlidesFromSelectedAssets__*/
/*__STUDIO_WORKER_EXTRACT:phase6MergeSelectedVideoMetadata__*/
/*__STUDIO_WORKER_EXTRACT:phase6VisualCanaryOutputIds__*/
/*__STUDIO_WORKER_EXTRACT:phase6VisualTimelineEnabledForOutput__*/
/*__STUDIO_WORKER_EXTRACT:phase6VisualScriptEnabledForOutput__*/
/*__STUDIO_WORKER_EXTRACT:studioPrepareVisualVoiceoverCanary__*/
/*__STUDIO_WORKER_EXTRACT:phase6SlidesForOutput__*/
/*__STUDIO_WORKER_EXTRACT:phase6CachedVoiceCatalog__*/
/*__STUDIO_WORKER_EXTRACT:mapElevenLabsVoice__*/
/*__STUDIO_WORKER_EXTRACT:phase6ElevenLabsErrorDetail__*/
/*__STUDIO_WORKER_EXTRACT:phase6FetchElevenLabsJson__*/
/*__STUDIO_WORKER_EXTRACT:phase6CollectElevenLabsVoices__*/
/*__STUDIO_WORKER_EXTRACT:phase6LiveElevenLabsVoices__*/
/*__STUDIO_WORKER_EXTRACT:phase6VoiceCatalog__*/
/*__STUDIO_WORKER_EXTRACT:listPhase6Voices__*/
/*__STUDIO_WORKER_EXTRACT:phase6VoicePreviewUrl__*/
/*__STUDIO_WORKER_EXTRACT:phase6VoicePreview__*/
/*__STUDIO_WORKER_EXTRACT:phase6FindModule__*/
/*__STUDIO_WORKER_EXTRACT:phase6EnsureP0202DynamicVoiceMapping__*/
/*__STUDIO_WORKER_EXTRACT:mapPhase6CreativeOutput__*/
/*__STUDIO_WORKER_EXTRACT:studioReadOutputRecord__*/
/*__STUDIO_WORKER_EXTRACT:getOutputCreative__*/
/*__STUDIO_WORKER_EXTRACT:phase6Select__*/
/*__STUDIO_WORKER_EXTRACT:phase6SlideDirectiveFromPayload__*/
/*__STUDIO_WORKER_EXTRACT:phase6MergeVisualTimelineInputs__*/
/*__STUDIO_WORKER_EXTRACT:phase6NextVisualTimeline__*/
/*__STUDIO_WORKER_EXTRACT:updateOutputCreative__*/
/*__STUDIO_WORKER_EXTRACT:phase6DimensionsForRatio__*/
/*__STUDIO_WORKER_EXTRACT:phase6AssetSourceForSlide__*/
/*__STUDIO_WORKER_EXTRACT:phase6TitleEditIdentity__*/
/*__STUDIO_WORKER_EXTRACT:phase6NextTitleVersion__*/
/*__STUDIO_WORKER_EXTRACT:phase6TitleLockState__*/
/*__STUDIO_WORKER_EXTRACT:phase6TitleLockView__*/
/*__STUDIO_WORKER_EXTRACT:phase6TitleRenderInput__*/
/*__STUDIO_WORKER_EXTRACT:phase6SlidesWithTitleRenderInput__*/
/*__STUDIO_WORKER_EXTRACT:phase6RenderOverlayFromSlide__*/
/*__STUDIO_WORKER_EXTRACT:phase6BuildPreviewRenderPackage__*/
/*__STUDIO_WORKER_EXTRACT:phase6PendingVoicePrepSlides__*/
/*__STUDIO_WORKER_EXTRACT:phase6EnsureP0202ProductionGeneric__*/
/*__STUDIO_WORKER_EXTRACT:phase6Mp3DurationSeconds__*/
/*__STUDIO_WORKER_EXTRACT:phase6MeasureAndPersistMissingVoiceDurations__*/
/*__STUDIO_WORKER_EXTRACT:phase6ScenarioState__*/
/*__STUDIO_WORKER_EXTRACT:phase6SetScenarioActive__*/
/*__STUDIO_WORKER_EXTRACT:phase6RunAlreadyActiveError__*/
/*__STUDIO_WORKER_EXTRACT:phase6PulseOnDemandScenario__*/
/*__STUDIO_WORKER_EXTRACT:phase6WaitForOutputStatus__*/
/*__STUDIO_WORKER_EXTRACT:phase6AutoRunRenderPipeline__*/
/*__STUDIO_WORKER_EXTRACT:phase6StopScenarioVerified__*/
/*__STUDIO_WORKER_EXTRACT:phase6PulseInactiveScenario__*/
/*__STUDIO_WORKER_EXTRACT:phase6TimeMs__*/
/*__STUDIO_WORKER_EXTRACT:phase6CompactTimestampMs__*/
/*__STUDIO_WORKER_EXTRACT:phase6CurrentRenderStartedAfterReview__*/
/*__STUDIO_WORKER_EXTRACT:phase6CurrentFinalFileAfterReview__*/
/*__STUDIO_WORKER_EXTRACT:phase6PreviewFulfillsCurrentReview__*/
/*__STUDIO_WORKER_EXTRACT:phase6RestoreProductionReviewReady__*/
/*__STUDIO_WORKER_EXTRACT:inspectRemotionOrCloudConvertStatus__*/
/*__STUDIO_WORKER_EXTRACT:phase6RenderHandoffState__*/
/*__STUDIO_WORKER_EXTRACT:phase6CreativeMixRevisionInFlight__*/
/*__STUDIO_WORKER_EXTRACT:phase6CreativeHandoffStatus__*/
/*__STUDIO_WORKER_EXTRACT:getOutputCreativeHandoffStatus__*/
/*__STUDIO_WORKER_EXTRACT:phase6AdvanceRenderPipelineShort__*/
/*__STUDIO_WORKER_EXTRACT:phase6EnsureRenderPackageForContinuation__*/
/*__STUDIO_WORKER_EXTRACT:continueOutputCreativeHandoff__*/
/*__STUDIO_WORKER_EXTRACT:phase6MakeApiConfig__*/
/*__STUDIO_WORKER_EXTRACT:phase6MakeApiJson__*/
/*__STUDIO_WORKER_EXTRACT:phase6EnsureScenarioActive__*/
const STUDIO_R2_WORK_FORMULA = 'AND({Test_Run_ID}=BLANK(),NOT({Do_Not_Publish}),{Content_Item}!=BLANK(),{Output_Status}="Ready for Review",OR({Asset_Need_Status}="Not Needed",{Asset_Need_Status}="Fulfilled"),{Asset_Selection_Status}=BLANK(),{Render_Status}=BLANK(),{Remotion_Job_ID}=BLANK(),{Final_File_URL}="")';
const STUDIO_R3_WORK_FORMULA = 'AND({Test_Run_ID}=BLANK(),AND({Asset_Selection_Status}="Selected",{Selected_Assets_JSON}!="",{Render_Status}=BLANK(),{Format}!="Story",{Studio_Output_Type}!="Story",OR({Format}="Vertical Short Video",{Format}="Longform Video",{Format}="Feed Post",{Format}="Reel",{Format}="Slideshow Reel",{Format}="Video Draft",{Format}="Short",{Format}="Standard Video",{Format}="Slideshow Video")))';
const STUDIO_T1_WORK_FORMULA = 'AND({Test_Run_ID}=BLANK(),OR({Render_Status}="Ready for Render",{Render_Status}="Waiting in Render Queue"),{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",{Render_Total_Frames}>0,{Format}!="Story",{Studio_Output_Type}!="Story",OR({Timing_Status}=BLANK(),{Timing_Status}="Pending"),OR({Music_URL}!="",{Selected_Music_URL}!=""))';
const STUDIO_R4_WORK_FORMULA = 'AND({Test_Run_ID}=BLANK(),AND({Render_Status}="Ready for Render",{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",{Render_Total_Frames}>0,{Final_File_URL}=""))';
const STUDIO_RENDER_QUEUE_CANDIDATE_FORMULA = 'AND({Test_Run_ID}=BLANK(),OR({Render_Status}="Ready for Render",{Render_Status}="Waiting in Render Queue"),{Remotion_Job_ID}="",{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",{Render_Total_Frames}>0,{Final_File_URL}="")';
// Blank Render_Status with a complete Selected package never matched the Ready|Waiting
// queue formula, so tips idled In Production. Waiting without a Remotion_Job_ID is
// included so the heal can stamp Ready and hand off to T1/admit.
const STUDIO_INPROD_BLANK_RENDER_FORMULA = 'AND({Test_Run_ID}=BLANK(),{Published_At}=BLANK(),{Do_Not_Publish}=0,{Output_Status}="In Production",{Asset_Selection_Status}="Selected",OR({Render_Status}=BLANK(),{Render_Status}="Ready for Render",{Render_Status}="Ready to Render",{Render_Status}="Waiting in Render Queue"),{Remotion_Job_ID}="",{Composition_ID}!="",{Output_Filename}!="",{Render_Clip_List_JSON}!="",{Render_Total_Frames}>0,{Final_File_URL}="")';
const STUDIO_RENDER_QUEUE_ACTIVE_FORMULA = 'AND({Test_Run_ID}=BLANK(),{Render_Status}="Rendering",{Remotion_Job_ID}!="",{Final_File_URL}="")';
const STUDIO_RR1_WORK_FORMULA = 'AND({Test_Run_ID}=BLANK(),{Output_Status}="Ready for Review",{Review_Email_Sent_At}=BLANK(),OR({Review_Status}=BLANK(),{Review_Status}=""),OR(AND({Render_Status}="Rendered",{Final_File_URL}!=""),AND({Render_Status}="Native Photo Route",OR({Studio_Preview_URL}!="",{Thumbnail_URL}!="",{Selected_Assets_JSON}!="")),AND({Platform}="TikTok",{Studio_Output_Type}="Multi-Photo",{Composition_ID}="",{Render_Clip_List_JSON}!=""),AND({Platform}="Instagram",{Studio_Output_Type}="Carousel",{Composition_ID}="",{Selected_Assets_JSON}!=""),AND({Platform}="Facebook",{Studio_Output_Type}="Multi-Image Post",{Composition_ID}="",{Selected_Assets_JSON}!="")))';
const STUDIO_CONTINUATION_CANDIDATE_FORMULA = 'AND({Test_Run_ID}=BLANK(),{Production_Request_Output}!=BLANK(),{Published_At}=BLANK(),NOT({Output_Status}="Published"),NOT({Output_Status}="Approved for Publishing"))';
const STUDIO_RFR_MISSING_COVER_FORMULA = `AND(${STUDIO_CONTINUATION_CANDIDATE_FORMULA},{Output_Status}="Ready for Review",{Output_ID}>=227,OR({Thumbnail_URL}="",FIND("ITEM4-VARIANT-fill-crop",{Thumbnail_URL}&""),{Output_Caption}=""))`;
const PRODUCTION_CADENCE_RENDER = Object.freeze([
  { id: 5528742, key: "P1" },
  { id: 5569495, key: "R2" },
  { id: 5557966, key: "R3" },
  { id: 5556716, key: "R4" },
  { id: 5565333, key: "R5" },
  { id: 5576363, key: "RR1" },
]);
const PRODUCTION_CADENCE_PUBLISH = Object.freeze([
  { id: STUDIO_IG_ORCH_SCENARIO_ID, key: "IG" },
  { id: 5791537, key: "APCAR" },
  { id: 5813561, key: "FB" },
  { id: 5806668, key: "TTD" },
  { id: 5823581, key: "YT" },
]);
// AP-CAR-ORCH 5791537 is Python when STAGE_BACKEND_APCAR_ORCH=python.
// IG-PUB-ORCH 5864632 is Python when STAGE_BACKEND_IG_ORCH=python. These
// webhook workers are the carousel chain Studio Approve starts (AP0C).
const STUDIO_AP0C_CHAIN_WEBHOOKS = Object.freeze([
  { id: 5786899, key: "AP0C" },
  { id: 5790745, key: "AP1C" },
  { id: 5791231, key: "AP2C" },
  { id: 5791273, key: "AP3C" },
  { id: 5791336, key: "AP3P" },
  { id: 5791356, key: "AP4C" },
  { id: 5791396, key: "AP4R" },
  { id: 5791424, key: "AP5C" },
]);
// FB-ORCH 5813561 stays parked. These webhook workers are the photo chain
// Studio Approve starts (FB0) and each stage then pulses the next.
const STUDIO_FB0_CHAIN_WEBHOOKS = Object.freeze([
  { id: 5813436, key: "FB0" },
  { id: 5813463, key: "FB1" },
  { id: 5813487, key: "FB2" },
  { id: 5813511, key: "FB2R" },
  { id: 5813534, key: "FB3" },
]);
const PRODUCTION_CADENCE_WEBHOOK_LIVE = Object.freeze([
  { id: STUDIO_AP0_SCENARIO_ID, key: "AP0" },
  { id: STUDIO_AP1_IG_SCENARIO_ID, key: "AP1-IG" },
  { id: 5612664, key: "IGS" },
  { id: 5845193, key: "IGSPOLL" },
  { id: STUDIO_FBS1_SCENARIO_ID, key: "FBS1" },
  { id: STUDIO_FBS2_SCENARIO_ID, key: "FBS2" },
  { id: STUDIO_FBS3_SCENARIO_ID, key: "FBS3" },
  { id: STUDIO_FBS4_SCENARIO_ID, key: "FBS4" },
  { id: STUDIO_YT0_SCENARIO_ID, key: "YT0" },
  { id: STUDIO_YTP1_SCENARIO_ID, key: "YTP1" },
  { id: STUDIO_YTS1_SCENARIO_ID, key: "YTS1" },
  { id: STUDIO_YTS2_SCENARIO_ID, key: "YTS2" },
  { id: STUDIO_YTS3_SCENARIO_ID, key: "YTS3" },
  { id: STUDIO_TTD0_SCENARIO_ID, key: "TTD0" },
  { id: STUDIO_TTD1_SCENARIO_ID, key: "TTD1" },
  { id: STUDIO_TTD2_SCENARIO_ID, key: "TTD2" },
  { id: STUDIO_TTD3_SCENARIO_ID, key: "TTD3" },
  { id: STUDIO_TTD4_SCENARIO_ID, key: "TTD4" },
  ...STUDIO_AP0C_CHAIN_WEBHOOKS,
  ...STUDIO_FB0_CHAIN_WEBHOOKS,
  { id: ITEM4_P2_SCENARIO_ID, key: "P2" },
  { id: ITEM4_P3_SCENARIO_ID, key: "P3" },
  { id: ITEM4_C2_SCENARIO_ID, key: "C2" },
]);
const STUDIO_AP0_WEBHOOK_URL = ""; // Make.com retired
// Live FB-PUBLIC scenario 6107230 (Make connection 9988775). Not unpublished Graph / FB-ORCH.
const STUDIO_FB_PUBLIC_WEBHOOK_URL = ""; // Make.com retired; Facebook publishes through native Graph/Python stages.
const STUDIO_FB_PUBLIC_SCENARIO_ID = 6107230;
const STUDIO_FB_PUBLIC_DIAG_CORRELATION = "FB-PUBLIC-LIVE-DIAG-20260921-V3";
const STUDIO_AP0_RECORD_ID = /^rec[A-Za-z0-9]{14}$/;
const PRODUCTION_CADENCE_PUBLISH_ORCH = Object.freeze([
  { id: STUDIO_IG_ORCH_SCENARIO_ID, key: "IG" },
  { id: 5813561, key: "FB" },
  { id: 5823581, key: "YT" },
  { id: 5806668, key: "TTD" },
  { id: 5791537, key: "APCAR" },
]);
const PRODUCTION_CADENCE_ALWAYS_ON = Object.freeze([]);
const PRODUCTION_CADENCE_MEDIA = Object.freeze([
  { id: 5894885, key: "SMV1" },
  { id: 5893683, key: "P020-2" },
  { id: 5764543, key: "A1M" },
]);
const PRODUCTION_CADENCE_CAROUSEL = Object.freeze([
  { id: 5582062, key: "C1" },
  { id: 5582071, key: "C2" },
  { id: 5586579, key: "C2M" },
]);
const PRODUCTION_CADENCE_REPAIR = Object.freeze([
  { id: 5569896, key: "M1" },
  { id: 5576620, key: "R2B" },
  { id: 5893243, key: "MAKEADMIN" },
]);
const STUDIO_M1_SCENARIO_ID = 5569896;
const STUDIO_R2B_SCENARIO_ID = 5576620;
const STUDIO_MAKE_ADMIN_BRIDGE_SCENARIO_ID = 5893243;
const STUDIO_MAKE_ADMIN_PENDING_FORMULA = '{Status}="Pending"';
const STUDIO_R2B_VIEW_NAME = "R2B - Retry Asset Selection";
const STUDIO_M1_STALE_RENDER_FORMULA = 'AND({Test_Run_ID}=BLANK(),{Render_Status}="Rendering",{Remotion_Job_ID}!="",{Remotion_Status_URL}!="",{Render_Server_URL}!="",{Final_File_URL}="")';
const STUDIO_C1_VIEW_ID = "viwT0B4SmJLL1qPlp";
const STUDIO_C2_VIEW_ID = "viwehZYNL17SAt7Pt";
const STUDIO_C2M_VIEW_ID = "viwPm4Pyk0BEzLvyE";
const STUDIO_C2M_TABLE_ID = "tblcnQDBvUngpjDED";
const PRODUCTION_CADENCE_HOLD_MS = 12 * 60 * 1000;
const PRODUCTION_CADENCE_THROTTLE_MS = 20000;
const PRODUCTION_CADENCE_PARKED = true;
const PRODUCTION_CADENCE_PARK_ASSERT_MS = 10 * 60 * 1000;
let productionCadenceLastSyncAt = 0;
let productionCadenceParkAssertedAt = 0;
let productionCadenceRenderHoldUntil = 0;
let productionCadencePublishHoldUntil = 0;

/*__STUDIO_WORKER_EXTRACT:cadenceScheduleSync__*/
/*__STUDIO_WORKER_EXTRACT:studioHealPromotedMissingFanout__*/
/*__STUDIO_WORKER_EXTRACT:continueParkedProductionAfterPromote__*/
/*__STUDIO_WORKER_EXTRACT:cadenceQueueHasWork__*/
/*__STUDIO_WORKER_EXTRACT:cadenceRepairInProgress__*/
/*__STUDIO_WORKER_EXTRACT:pulseStudioP3ForPlannedOutputs__*/
/*__STUDIO_WORKER_EXTRACT:cadenceHasRenderWork__*/
/*__STUDIO_WORKER_EXTRACT:studioFirstLinkedId__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputIsPhotoSequenceRoute__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputIsStoryRoute__*/
/*__STUDIO_WORKER_EXTRACT:studioClipLooksLikeVideo__*/
/*__STUDIO_WORKER_EXTRACT:studioPhotoSequenceNeedsContainHeal__*/
/*__STUDIO_WORKER_EXTRACT:studioContinuationApplyInspectAction__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputNeedsRemotionPackage__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputIsTerminalForContinuation__*/
/*__STUDIO_WORKER_EXTRACT:studioContinuationOpenReadyForReview__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputWrongVideoSelectorPath__*/
/*__STUDIO_WORKER_EXTRACT:studioContinuationClearRetryFields__*/
/*__STUDIO_WORKER_EXTRACT:resetEmptyP3RemotionHandoffForR2__*/
/*__STUDIO_WORKER_EXTRACT:studioContinuationLoadContext__*/
/*__STUDIO_WORKER_EXTRACT:studioContinuationStampPackage__*/
/*__STUDIO_WORKER_EXTRACT:studioContinuationInspectOutput__*/
/*__STUDIO_WORKER_EXTRACT:listStudioContinuationCandidates__*/
/*__STUDIO_WORKER_EXTRACT:pulseStudioContinuationJobs__*/
/*__STUDIO_WORKER_EXTRACT:studioContinuationMediaGate__*/
/*__STUDIO_WORKER_EXTRACT:pulseStudioP2ForWaitingParents__*/
/*__STUDIO_WORKER_EXTRACT:advanceStudioProductionOutputs__*/
/*__STUDIO_WORKER_EXTRACT:pulseOnDemandRenderChain__*/
/*__STUDIO_WORKER_EXTRACT:pulseOnDemandPublishChain__*/
/*__STUDIO_WORKER_EXTRACT:pulseOnDemandMediaChain__*/
/*__STUDIO_WORKER_EXTRACT:pulseOnDemandCarouselChain__*/
/*__STUDIO_WORKER_EXTRACT:pulseOnDemandR2B__*/
/*__STUDIO_WORKER_EXTRACT:pulseOnDemandM1__*/
/*__STUDIO_WORKER_EXTRACT:pulseOnDemandMakeAdminBridge__*/
/*__STUDIO_WORKER_EXTRACT:timingSafeSecretEqual__*/
/*__STUDIO_WORKER_EXTRACT:r5DoneCallbackSecret__*/
/*__STUDIO_WORKER_EXTRACT:handleR5DoneCallback__*/
/*__STUDIO_WORKER_EXTRACT:cadenceHasPublishWork__*/
/*__STUDIO_WORKER_EXTRACT:cadenceSetActive__*/
async function syncProductionCadence(env, { force = false, startRender = false, startPublish = false, startCarousel = false, skipRenderPulse = false } = {}) {
  const now = Date.now();
  if (!force && !startRender && !startPublish && !startCarousel && now - productionCadenceLastSyncAt < PRODUCTION_CADENCE_THROTTLE_MS) {
    return { skipped: "throttled" };
  }
  productionCadenceLastSyncAt = now;
  if (PRODUCTION_CADENCE_PARKED) {
    const pulses = [];
    if (!skipRenderPulse && (startRender || force)) {
      pulses.push(...await pulseOnDemandRenderChain(env, { waitMs: 0 }));
    }
    // Asserting the parked state costs at least one Make call per scenario, and on a two-minute
    // cron that burst was enough to exhaust the invocation's subrequest budget, after which every
    // remaining call failed instantly -- including the publish probes below, which is why the
    // publish orchestrators went unpulsed for a day. The target state here is a constant, so
    // re-assert it on a slow interval and let on-demand arming cover anything that drifts between.
    let results = [{ skipped: "park_assert_throttled" }];
    if (now - productionCadenceParkAssertedAt >= PRODUCTION_CADENCE_PARK_ASSERT_MS) {
      productionCadenceParkAssertedAt = now;
      const parked = [
        ...PRODUCTION_CADENCE_ALWAYS_ON,
        ...PRODUCTION_CADENCE_RENDER,
        ...PRODUCTION_CADENCE_PUBLISH,
        ...PRODUCTION_CADENCE_MEDIA,
        ...PRODUCTION_CADENCE_CAROUSEL.filter((item) => item.key !== "C2"),
        ...PRODUCTION_CADENCE_REPAIR,
      ];
      results = await Promise.all([
        ...parked.map((item) => cadenceSetActive(env, item.id, false)),
        ...PRODUCTION_CADENCE_WEBHOOK_LIVE.map((item) => cadenceSetActive(env, item.id, !cadenceScenarioManagedByPython(env, item.id))),
      ]);
    }
    if (startPublish || force) pulses.push(...await pulseOnDemandPublishChain(env));
    if (force) pulses.push(...await pulseOnDemandMediaChain(env));
    if (force) pulses.push(...await pulseOnDemandCarouselChain(env));
    if (startRender || force) pulses.push(...await pulseOnDemandR2B(env));
    if (force) pulses.push(...await pulseOnDemandMakeAdminBridge(env));
    return { ok: true, parked: true, results, pulses };
  }
  if (await cadenceRepairInProgress(env)) {
    return { skipped: "repair_lease" };
  }
  if (startRender) productionCadenceRenderHoldUntil = now + PRODUCTION_CADENCE_HOLD_MS;
  if (startPublish) productionCadencePublishHoldUntil = now + PRODUCTION_CADENCE_HOLD_MS;

  const [renderWork, publishWork] = await Promise.all([
    cadenceHasRenderWork(env),
    cadenceHasPublishWork(env),
  ]);
  const wantRender = startRender || renderWork || now < productionCadenceRenderHoldUntil;
  const wantPublish = startPublish || publishWork || now < productionCadencePublishHoldUntil;
  const actions = [
    ...PRODUCTION_CADENCE_ALWAYS_ON.map((item) => cadenceSetActive(env, item.id, true)),
    ...PRODUCTION_CADENCE_WEBHOOK_LIVE.map((item) => cadenceSetActive(env, item.id, !cadenceScenarioManagedByPython(env, item.id))),
    ...PRODUCTION_CADENCE_RENDER.map((item) => cadenceSetActive(env, item.id, wantRender && !cadenceScenarioManagedByPython(env, item.id))),
    ...PRODUCTION_CADENCE_PUBLISH.map((item) => cadenceSetActive(env, item.id, wantPublish && !cadenceScenarioManagedByPython(env, item.id))),
  ];
  const results = await Promise.all(actions);
  return {
    ok: true,
    render: wantRender,
    publish: wantPublish,
    render_work: renderWork,
    publish_work: publishWork,
    results,
  };
}

/*__STUDIO_WORKER_EXTRACT:phase6RunScenario__*/
/*__STUDIO_WORKER_EXTRACT:phase6StopExactScenarioExecution__*/
/*__STUDIO_WORKER_EXTRACT:phase6WaitForScenarioExecution__*/
/*__STUDIO_WORKER_EXTRACT:phase6WaitForVoicePrepCompletion__*/
/*__STUDIO_WORKER_EXTRACT:phase6ClearVoicePrepTokens__*/
/*__STUDIO_WORKER_EXTRACT:phase6VoicePrepRevisionIdentity__*/
/*__STUDIO_WORKER_EXTRACT:phase6AdvanceVoicePrepShort__*/
/*__STUDIO_WORKER_EXTRACT:phase6AutoVoicePrepForOutput__*/
/*__STUDIO_WORKER_EXTRACT:studioOutputReadyForPublishApproval__*/
/*__STUDIO_WORKER_EXTRACT:studioPipelineSettingsProfileRecord__*/
/*__STUDIO_WORKER_EXTRACT:studioLegacyDestinationPrefix__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileDestinationFieldValue__*/
/*__STUDIO_WORKER_EXTRACT:studioActivePipelineSettings__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseMakeWebhook__*/
/*__STUDIO_WORKER_EXTRACT:studioFacebookPublicMakeWebhookUrl__*/
/*__STUDIO_WORKER_EXTRACT:studioFacebookPublicCdnUrl__*/
const STUDIO_FB_COVER_ATTACHED_MARK = "facebook-cover=attached";

/*__STUDIO_WORKER_EXTRACT:studioFacebookVideoId__*/
/*__STUDIO_WORKER_EXTRACT:studioFacebookVideoSurface__*/
/*__STUDIO_WORKER_EXTRACT:studioFacebookNativeCoverRequired__*/
/*__STUDIO_WORKER_EXTRACT:studioFacebookNativeCoverUrl__*/
/*__STUDIO_WORKER_EXTRACT:studioFacebookCoverAlreadyAttached__*/
/*__STUDIO_WORKER_EXTRACT:studioAttachFacebookNativeCover__*/
/*__STUDIO_WORKER_EXTRACT:studioFacebookPublicMakeRoutable__*/
/*__STUDIO_WORKER_EXTRACT:studioFacebookPublicMakeEligible__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseFacebookPublicMake__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishDispatchTarget__*/
/*__STUDIO_WORKER_EXTRACT:studioGraphCaption__*/
/*__STUDIO_WORKER_EXTRACT:studioFetchImageBytes__*/
/*__STUDIO_WORKER_EXTRACT:studioPublicJpegIsReachable__*/
/*__STUDIO_WORKER_EXTRACT:studioImageContentType__*/
const R2_UPLOAD_WORKER_PUBLIC = "https://chicagoshining-r2-upload.joseph-t-logan.workers.dev";
const STUDIO_UPLOAD_WORKER_UA = "chicagoshining-studio-api/publish-dispatch";

/*__STUDIO_WORKER_EXTRACT:studioR2UploadWorkerConfig__*/
/*__STUDIO_WORKER_EXTRACT:studioR2UploadWorkerHeaders__*/
/*__STUDIO_WORKER_EXTRACT:studioPutPublicObjectViaUploadWorker__*/
/*__STUDIO_WORKER_EXTRACT:studioPutPublicObjectMultipartFromDrive__*/
/*__STUDIO_WORKER_EXTRACT:studioPublicVideoIsReachable__*/
/*__STUDIO_WORKER_EXTRACT:studioEnsureFinishedVideoPublicPreview__*/
/*__STUDIO_WORKER_EXTRACT:studioPutPublicJpegViaUploadWorker__*/
/*__STUDIO_WORKER_EXTRACT:studioEnsurePublicJpegForPublish__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishInstagramFeedPhoto__*/
const STUDIO_CHICAGO_PLACE_PAGE_IDS = {
  andersonville: "213085162",
  bridgeport: "215445468",
  bronzeville: "215445484",
  bucktown: "215445475",
  chicago: "212988662",
  chinatown: "212926558",
  "clark street": "240095110",
  edgewater: "215331155",
  "fulton market": "1022618899",
  "garfield park": "215331179",
  "gold coast": "215331191",
  "grant park": "213370358",
  "humboldt park": "215331208",
  "hyde park": "220153895",
  lakeview: "215331247",
  "lincoln park": "213116558",
  "lincoln square": "215331278",
  "logan square": "215331288",
  loop: "219126758",
  "the loop": "219126758",
  "magnificent mile": "213370385",
  "millennium park": "213370402",
  "museum campus": "1022620361",
  "navy pier": "215331224",
  "near north side": "1022620545",
  "old town": "215331371",
  pilsen: "214844790",
  "printers row": "1022619648",
  ravenswood: "215445547",
  "river north": "215445508",
  "rogers park": "215445556",
  "south loop": "215445599",
  streeterville: "215445616",
  "ukrainian village": "220153978",
  uptown: "220153990",
  "west loop": "215445650",
  "wicker park": "212926625",
};

/*__STUDIO_WORKER_EXTRACT:studioNormPlaceText__*/
/*__STUDIO_WORKER_EXTRACT:studioMarketName__*/
/*__STUDIO_WORKER_EXTRACT:studioMatchKnownPlace__*/
/*__STUDIO_WORKER_EXTRACT:studioLookupPlacePageId__*/
/*__STUDIO_WORKER_EXTRACT:studioResolvePublishLocation__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishInstagramFeedPhotoInner__*/
/*__STUDIO_WORKER_EXTRACT:verifyStagedFacebookStoryOwner__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishFacebookPageStory__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp0PublicAsset__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp1IgReel__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp1Igs__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseFbs1__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseFbs2__*/
/*__STUDIO_WORKER_EXTRACT:studioEnsureFacebookSlideshowAsset__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishFacebookReelNative__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseFbs3__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseFbs4__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseYtRecord__*/
/*__STUDIO_WORKER_EXTRACT:studioEnsureYoutubePublish__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseTtd0__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseTtd1__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseTtd2__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseTtd3__*/
/*__STUDIO_WORKER_EXTRACT:studioEnsureTiktokDraft__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseFbRecord__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseFb0__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseFb1__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseFb2__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseFb2r__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseFb3__*/
/*__STUDIO_WORKER_EXTRACT:studioEnsureFacebookPhotoPublish__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseApcRecord__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp0c__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp1c__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp2c__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp3c__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp3p__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp4c__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp4r__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp5c__*/
/*__STUDIO_WORKER_EXTRACT:studioEnsureInstagramCarouselPublish__*/
/*__STUDIO_WORKER_EXTRACT:studioTiktokComplete__*/
/*__STUDIO_WORKER_EXTRACT:studioPulseAp1IgsPoll__*/
// Approve pulses these publisher webhooks directly, and a Make webhook aimed at a stopped
// scenario answers 200 and goes nowhere. Background cadence is supposed to keep the webhook
// scenarios live and run the on-demand orchestrators, but it parks aggressively and cannot be
// relied on at the moment a human clicks Approve, which strands the output mid-handoff with a
// status like "Ready for Assets" and no publisher listening. Approval arms its own chain.
const STUDIO_PUBLISH_DISPATCH_SCENARIOS = Object.freeze({
  "AP0": { webhooks: [5612096] },
  "AP0C": { webhooks: STUDIO_AP0C_CHAIN_WEBHOOKS.map((item) => item.id) },
  "FB0": { webhooks: STUDIO_FB0_CHAIN_WEBHOOKS.map((item) => item.id) },
  "AP1-IGS": { webhooks: [5612664, 5845193], orchestrator: STUDIO_IG_ORCH_SCENARIO_ID },
  "AP1-IG": { webhooks: [5862882], orchestrator: STUDIO_IG_ORCH_SCENARIO_ID },
  "FBS3": { webhooks: [STUDIO_FBS3_SCENARIO_ID, STUDIO_FBS4_SCENARIO_ID], orchestrator: 5813561 },
  "YT0": { webhooks: [STUDIO_YT0_SCENARIO_ID, STUDIO_YTP1_SCENARIO_ID, STUDIO_YTS1_SCENARIO_ID, STUDIO_YTS2_SCENARIO_ID, STUDIO_YTS3_SCENARIO_ID] },
  "TTD0": { webhooks: [STUDIO_TTD0_SCENARIO_ID, STUDIO_TTD1_SCENARIO_ID, STUDIO_TTD2_SCENARIO_ID, STUDIO_TTD3_SCENARIO_ID, STUDIO_TTD4_SCENARIO_ID], orchestrator: STUDIO_TTD_ORCH_SCENARIO_ID },
});

/*__STUDIO_WORKER_EXTRACT:studioArmPublishScenarios__*/
// The webhook scenario only stages the platform payload; an on-demand orchestrator carries the
// record the rest of the way, so approval has to run it too or the output stops at the staging step.
const STUDIO_PUBLISH_ORCH_PYTHON = Object.freeze({
  [STUDIO_TTD_ORCH_SCENARIO_ID]: Object.freeze({ stage: "publish_tt", flag: "TTD_ORCH" }),
  [STUDIO_YT_ORCH_SCENARIO_ID]: Object.freeze({ stage: "publish_yt", flag: "YT_ORCH" }),
  [STUDIO_FB_ORCH_SCENARIO_ID]: Object.freeze({ stage: "publish_fb", flag: "FB_ORCH" }),
  [STUDIO_AP_CAR_ORCH_SCENARIO_ID]: Object.freeze({ stage: "publish_ig", flag: "APCAR_ORCH" }),
  [STUDIO_IG_ORCH_SCENARIO_ID]: Object.freeze({ stage: "publish_igrs", flag: "IG_ORCH" }),
});

/*__STUDIO_WORKER_EXTRACT:studioRunPublishOrchestrator__*/
// Only SAI1 or an explicitly locked user caption may author publishable copy. This
// gate can copy the parent's caption and remove leaked asset inventory, but it must
// never invent a caption from an output title or another production field.
/*__STUDIO_WORKER_EXTRACT:studioEnsureOutputCaption__*/
// The webhook POST is the only step that actually hands an output to a publisher. Everything
// after it is recoverable on a later pass, so it is split off: this half runs on the request
// path where it cannot be dropped by a cancelled background task or an exhausted invocation.
/*__STUDIO_WORKER_EXTRACT:studioDispatchOutageFreshVideo__*/
/*__STUDIO_WORKER_EXTRACT:studioDispatchApprovedPublishNow__*/
/*__STUDIO_WORKER_EXTRACT:studioDispatchApprovedPublishTail__*/
/*__STUDIO_WORKER_EXTRACT:studioPublishDispatchNote__*/
// Without a receipt every dispatch failure is invisible: the output looks approved, no publisher
// ran, and nothing on the record says an attempt was ever made. The stamp is also the retry clock
// the reconcile sweep reads, so it has to be written on success and failure alike.
/*__STUDIO_WORKER_EXTRACT:studioStampPublishDispatch__*/
/*__STUDIO_WORKER_EXTRACT:studioDispatchApprovedPublishAndSchedule__*/
// Redispatching an output whose publisher already started can post it to the platform twice, so
 // most platform statuses are matched against an allowlist of states that mean "no publisher has
 // begun". Instagram carousels are the exception: EnsureInstagramCarouselPublish is stage-gated and
 // safe to re-enter through Parent Ready / Publishing, and parked cadence does not run APCAR orch
 // unless force/startPublish — so due Parent Ready rows must be eligible on this first sweep or
 // they sit past schedule until a later pass still has subrequest budget (304 sat ~3h).
const STUDIO_PUBLISH_RECONCILE_FORMULA = 'AND({Test_Run_ID}=BLANK(),{Do_Not_Publish}=0,{Auto_Publish_Enabled}=1,{Published_At}=BLANK(),'
  + '{Output_Status}="Approved for Publishing",'
  + 'OR({Publish_Status}=BLANK(),{Publish_Status}="Not Ready",{Publish_Status}="Ready",{Publish_Status}="Ready to Schedule",{Publish_Status}="Ready to Publish"),'
  + 'OR({IG_Story_Status}=BLANK(),{IG_Story_Status}="Not Needed",{IG_Story_Status}="Ready"),'
  + 'OR({IG_Carousel_Status}=BLANK(),{IG_Carousel_Status}="Not Selected",{IG_Carousel_Status}="Ready for Asset Prep",{IG_Carousel_Status}="Assets Ready",{IG_Carousel_Status}="Children Processing",{IG_Carousel_Status}="Children Ready",{IG_Carousel_Status}="Parent Processing",{IG_Carousel_Status}="Parent Ready",{IG_Carousel_Status}="Publishing"),'
  + 'OR({TikTok_Draft_Status}=BLANK(),{TikTok_Draft_Status}="Not Selected",{TikTok_Draft_Status}="Ready for Assets",{TikTok_Draft_Status}="Waiting for Schedule"),'
  + 'OR({FB_Slideshow_Status}=BLANK(),{FB_Slideshow_Status}="Not Required",{FB_Slideshow_Status}="Ready to Render"),'
  + 'OR({FB_Publish_Status}=BLANK(),{FB_Publish_Status}="Ready for Assets"),'
  + `${STUDIO_PUBLISH_RECONCILE_SCHEDULE_FORMULA},`
  + 'OR({Studio_Publish_Dispatch_Count}=BLANK(),{Studio_Publish_Dispatch_Count}<8),'
  + 'OR({Studio_Publish_Dispatch_At}=BLANK(),DATETIME_DIFF(NOW(),{Studio_Publish_Dispatch_At},"minutes")>=6))';

/*__STUDIO_WORKER_EXTRACT:studioResetYoutubeUploadForRetry__*/
/*__STUDIO_WORKER_EXTRACT:studioHealFailedYoutubeSourceDownloads__*/
/*__STUDIO_WORKER_EXTRACT:studioParkStaleYoutubeQuotaPolls__*/
/*__STUDIO_WORKER_EXTRACT:healStaleManualFlagsOnPublishedRecord__*/
/*__STUDIO_WORKER_EXTRACT:healYoutubeManualWithLiveVideoRecord__*/
/*__STUDIO_WORKER_EXTRACT:studioCloseYoutubeManualWithLiveVideo__*/
/*__STUDIO_WORKER_EXTRACT:studioRearmDueYoutubeManualPublishes__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileYoutubeUploadProcessing__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileYoutubePublishes__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileTiktokProcessing__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileTiktokDrafts__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileFacebookPhotoFinalizes__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileFacebookReelFinalizes__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileFacebookPhotos__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileInstagramCarousels__*/
// Scheduled posts are a hard deadline. This rescue deliberately ignores the normal
// publisher-stage allowlist and looks only for already-approved rows whose scheduled time
// has passed. That catches downstream-but-not-started states such as Facebook Reel
// "Video Ready", plus stale TikTok TTD0 "Preparing Assets" locks.
// The overdue rescue must honor the same eight-dispatch/6-minute budget as
// normal reconciliation. Without these guards the oldest twelve failing rows
// consume every five-minute tick and prevent later overdue outputs from running.
// Exhausted attempts remain visible in the exception census; this is NOT a
// published-state correction, hold release, or permission to repost.
const STUDIO_OVERDUE_SCHEDULED_FORMULA = 'AND({Test_Run_ID}=BLANK(),{Do_Not_Publish}=0,{Auto_Publish_Enabled}=1,{Published_At}=BLANK(),'
  + '{Output_Status}="Approved for Publishing",{Review_Status}="Approved",{Publish_Status}="Ready to Schedule",'
  + '{Scheduled_Post_Date}!="",IS_BEFORE({Scheduled_Post_Date},NOW()),'
  + 'OR({Studio_Publish_Dispatch_Count}=BLANK(),{Studio_Publish_Dispatch_Count}<8),'
  + 'OR({Studio_Publish_Dispatch_At}=BLANK(),DATETIME_DIFF(NOW(),{Studio_Publish_Dispatch_At},"minutes")>=6))';

/*__STUDIO_WORKER_EXTRACT:studioPublishLockIsStale__*/
/*__STUDIO_WORKER_EXTRACT:studioHealOverdueTikTokPrep__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileOverdueScheduledPublishes__*/
/*__STUDIO_WORKER_EXTRACT:studioScheduleOperationToken__*/
/*__STUDIO_WORKER_EXTRACT:studioHealApprovedMissingScheduleAtomic__*/
/*__STUDIO_WORKER_EXTRACT:studioHealStoryCompanionDriftAtomic__*/
/*__STUDIO_WORKER_EXTRACT:studioScheduleReservationPublished__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileReservationDriftAtomic__*/
// Approval is one click, and it has to survive a publisher scenario that drifted off, a Make API
// hiccup, and a Worker invocation that ran out of budget before reaching the webhook. Nothing else
// guarantees an approved output reaches a publisher, so this sweep runs first on every cron tick.
/*__STUDIO_WORKER_EXTRACT:studioScheduleReservationQualitySweep__*/
/*__STUDIO_WORKER_EXTRACT:studioScheduleReservationQualityLatest__*/
/*__STUDIO_WORKER_EXTRACT:studioHealApprovedMissingSchedule__*/
// Approved Stories that already carry today's next MAE instant (11:30 / 5:30 /
// 16:30) still publish at that instant. Once the same-content main has a later
// time, move the Story to main + 10 minutes before reconcile sends it.
/*__STUDIO_WORKER_EXTRACT:studioHealStoryCompanionDrift__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileApprovedPublishes__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileFacebookPublicMake__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileFacebookVideoCovers__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcilePublishingInstagramStories__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcilePublishingInstagramReels__*/
/*__STUDIO_WORKER_EXTRACT:studioCheckStaleInstagramReelContainers__*/
/*__STUDIO_WORKER_EXTRACT:studioRecoverFencedIgStaleUpload__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileFacebookSlideshows__*/
/*__STUDIO_WORKER_EXTRACT:studioReconcileFacebookReels__*/
/*__STUDIO_WORKER_EXTRACT:studioStoryCompanionPlatformBlockers__*/
/*__STUDIO_WORKER_EXTRACT:approveOutputRecordForPublishing__*/
/*__STUDIO_WORKER_EXTRACT:mapApprovedOutputSummary__*/
/*__STUDIO_WORKER_EXTRACT:studioLoadApproveAllJobStore__*/
/*__STUDIO_WORKER_EXTRACT:studioSaveApproveAllJobStore__*/
/*__STUDIO_WORKER_EXTRACT:studioGetApproveAllJob__*/
/*__STUDIO_WORKER_EXTRACT:studioPutApproveAllJob__*/
/*__STUDIO_WORKER_EXTRACT:mapApproveAllEligibleSummary__*/
/*__STUDIO_WORKER_EXTRACT:studioReadScheduleRegenJobStoreFromR2__*/
/*__STUDIO_WORKER_EXTRACT:studioLoadScheduleRegenJobStore__*/
/*__STUDIO_WORKER_EXTRACT:studioPutScheduleRegenJobStore__*/
/*__STUDIO_WORKER_EXTRACT:studioGetScheduleRegenJob__*/
/*__STUDIO_WORKER_EXTRACT:studioPutScheduleRegenJob__*/
/*__STUDIO_WORKER_EXTRACT:studioNormalizeRegenFilters__*/
/*__STUDIO_WORKER_EXTRACT:studioAtomicApplyScheduleRegenEntry__*/
/*__STUDIO_WORKER_EXTRACT:studioProcessScheduleRegenJobSlice__*/
/*__STUDIO_WORKER_EXTRACT:studioDrainScheduleRegenJob__*/
/*__STUDIO_WORKER_EXTRACT:startScheduleRegenJob__*/
/*__STUDIO_WORKER_EXTRACT:getScheduleRegenJobStatus__*/
/*__STUDIO_WORKER_EXTRACT:getStudioScheduleSettings__*/
/*__STUDIO_WORKER_EXTRACT:putStudioScheduleSettings__*/
/*__STUDIO_WORKER_EXTRACT:getApproveAllJobStatus__*/
/*__STUDIO_WORKER_EXTRACT:studioFetchApproveAllRecordsByIds__*/
/*__STUDIO_WORKER_EXTRACT:studioProcessApproveAllJobSlice__*/
/*__STUDIO_WORKER_EXTRACT:studioRunApproveAllJob__*/
/*__STUDIO_WORKER_EXTRACT:studioResumeApproveAllJobs__*/
/*__STUDIO_WORKER_EXTRACT:studioEnqueueOvernightScheduleRegenJobs__*/
/*__STUDIO_WORKER_EXTRACT:studioResumeScheduleRegenJobs__*/
/*__STUDIO_WORKER_EXTRACT:approveAllOutputsForPublishing__*/
/*__STUDIO_WORKER_EXTRACT:reviewOutputCreative__*/
/*__STUDIO_WORKER_EXTRACT:getRecordRoute__*/
/*__STUDIO_WORKER_EXTRACT:getOutputRoute__*/
/*__STUDIO_WORKER_EXTRACT:studioOverviewScheduledCounts__*/
/*__STUDIO_WORKER_EXTRACT:studioOverviewOperationalMetrics__*/
// Last-good counts. Home reads the snapshot and does not scan Airtable on open.
// Isolate memory is only a hot copy; R2 keeps it across cold Workers.
// Airtable-backed snapshots stay warm for 15 minutes. Supabase-backed snapshots
// use a 10s TTL so a 5s All Profiles poll can see fresh output counts, and a
// stale snapshot is still served immediately while a rebuild runs in the background.
// Ideas counts refresh on a slower cadence and must not block that output rebuild.
const STUDIO_PROFILES_OVERVIEW_CACHE_MS = 2 * 60 * 1000;
const STUDIO_PROFILES_OVERVIEW_SUPABASE_CACHE_MS = 10 * 1000;
const STUDIO_PROFILES_OVERVIEW_IDEAS_REFRESH_MS = 15 * 60 * 1000;
const STUDIO_PROFILES_OVERVIEW_SNAPSHOT_KEY = "studio/state/profiles-overview.json";
/** Hard wall for overview Airtable work so home never waits on a 60s browser abort. */
const STUDIO_PROFILES_OVERVIEW_BUILD_BUDGET_MS = 4000;
const STUDIO_PROFILES_OVERVIEW_RESOLVE_BUDGET_MS = 2500;
const STUDIO_PROFILES_OVERVIEW_OUTPUT_LIMIT = 10000;
const STUDIO_PROFILES_OVERVIEW_IDEA_LIMIT = 10000;
const studioProfilesOverviewCache = {
  at: 0,
  authKey: "",
  rows: null,
  complete: false,
  generation: "",
  inflight: null,
  ideasAt: 0,
  ideasInflight: null,
  ideasSource: "",
  ideaCounts: new Map(),
  readSource: "",
};

/*__STUDIO_WORKER_EXTRACT:studioOverviewBudgetError__*/
/*__STUDIO_WORKER_EXTRACT:raceStudioOverviewBudget__*/
/*__STUDIO_WORKER_EXTRACT:studioProfilesOverviewAuthKey__*/
/*__STUDIO_WORKER_EXTRACT:studioProfilesOverviewCombinedFormula__*/
/*__STUDIO_WORKER_EXTRACT:studioOverviewRowMatchesProfile__*/
/*__STUDIO_WORKER_EXTRACT:buildStudioProfilesOverviewRows__*/
/*__STUDIO_WORKER_EXTRACT:isAirtableCoolingError__*/
/*__STUDIO_WORKER_EXTRACT:respondProfilesOverviewSoft__*/
/*__STUDIO_WORKER_EXTRACT:rememberProfilesOverviewSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:readStudioProfilesOverviewSnapshotFromR2__*/
/*__STUDIO_WORKER_EXTRACT:runHomeInventoryQualityAudit__*/
/*__STUDIO_WORKER_EXTRACT:readStudioProfilesOverviewSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:writeStudioProfilesOverviewSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:verifyStudioProfilesOverviewSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:refreshStudioProfilesOverviewSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:scheduleStudioProfilesOverviewRefresh__*/
/*__STUDIO_WORKER_EXTRACT:studioProfilesOverviewReadSource__*/
/*__STUDIO_WORKER_EXTRACT:studioProfilesOverviewFreshMs__*/
/*__STUDIO_WORKER_EXTRACT:studioProfilesOverviewIdeasFresh__*/
/*__STUDIO_WORKER_EXTRACT:refreshStudioProfilesOverviewIdeas__*/
/*__STUDIO_WORKER_EXTRACT:scheduleStudioProfilesOverviewIdeasRefresh__*/
/** One Worker request for All Profiles home table — no N× /api/dashboard fan-out. */
/*__STUDIO_WORKER_EXTRACT:profilesOverview__*/
/*__STUDIO_WORKER_EXTRACT:validateStudioProfilesOverviewRows__*/
/*__STUDIO_WORKER_EXTRACT:runStudioProfilesOverviewForceRefresh__*/
/*__STUDIO_WORKER_EXTRACT:startProfilesOverviewForceRefresh__*/
/*__STUDIO_WORKER_EXTRACT:getProfilesOverviewRefreshStatus__*/
/*__STUDIO_WORKER_EXTRACT:dashboard__*/
/*__STUDIO_WORKER_EXTRACT:respondHtml__*/
/*__STUDIO_WORKER_EXTRACT:listPipelineSettingsForAdmin__*/
/*__STUDIO_WORKER_EXTRACT:pipelineSettingValue__*/
const REPAIR_LEASE_NOTE_PREFIX = "REPAIR_LEASE_V1";
const REPAIR_LEASE_TABLE_ID = "tbltuSt9UibYzxpah";
const REPAIR_CONTROL_SCENARIOS = new Set([
  5893243, // MAKE-ADMIN-BRIDGE
  5813561, // FB-ORCH
  STUDIO_IG_ORCH_SCENARIO_ID, // IG-PUB-ORCH
  5556716, // R4 renderer handoff
  5528742, // P1 content package scheduled root (Test Mode exact selector pulse only)
  5569495, // R2 exact Test Mode selector pulse only
  5557966, // R3 exact Test Mode selector pulse only
  5565333, // R5 exact Test Mode selector pulse only
  5576363, // RR1 exact Test Mode selector pulse only
  STUDIO_AP0_SCENARIO_ID, // AP0 public asset preparation
]);
const REPAIR_LEASE_MAX_MS = 30 * 60 * 1000;
const REPAIR_LEASE_MIN_MS = 60 * 1000;

/*__STUDIO_WORKER_EXTRACT:repairJson__*/
/*__STUDIO_WORKER_EXTRACT:repairIsoMs__*/
/*__STUDIO_WORKER_EXTRACT:repairString__*/
/*__STUDIO_WORKER_EXTRACT:repairRecordIds__*/
/*__STUDIO_WORKER_EXTRACT:repairLeaseState__*/
/*__STUDIO_WORKER_EXTRACT:repairLeaseRecords__*/
/*__STUDIO_WORKER_EXTRACT:repairClearR4LeaseToken__*/
/*__STUDIO_WORKER_EXTRACT:repairCloseLease__*/
/*__STUDIO_WORKER_EXTRACT:repairVerifyOutputRecord__*/
/*__STUDIO_WORKER_EXTRACT:repairSweepExpiredLeases__*/
/*__STUDIO_WORKER_EXTRACT:repairVerifyContentItemRecord__*/
/*__STUDIO_WORKER_EXTRACT:repairAcquireLease__*/
/*__STUDIO_WORKER_EXTRACT:repairFindLease__*/
/*__STUDIO_WORKER_EXTRACT:repairReserveBudget__*/
/*__STUDIO_WORKER_EXTRACT:repairScenarioModuleById__*/
/*__STUDIO_WORKER_EXTRACT:repairScenarioModuleIds__*/
/*__STUDIO_WORKER_EXTRACT:repairReadMakeBlueprint__*/
/*__STUDIO_WORKER_EXTRACT:repairP1Eligibility__*/
/*__STUDIO_WORKER_EXTRACT:repairWaitForP1Package__*/
/*__STUDIO_WORKER_EXTRACT:repairPulseP1TestSelector__*/
/*__STUDIO_WORKER_EXTRACT:repairItem7CanonicalMaxRecords__*/
// ITEM7_EXACT_STAGE_TEST_MODE_V1_BEGIN
const ITEM7_EXACT_STAGE_CONFIG = Object.freeze({
  5569495: Object.freeze({ stage: "R2", max_cycles: 1, wait_ms_per_cycle: 90000 }),
  5557966: Object.freeze({ stage: "R3", max_cycles: 1, wait_ms_per_cycle: 90000 }),
  5565333: Object.freeze({ stage: "R5", max_cycles: 5, wait_ms_per_cycle: 18000 }),
  5576363: Object.freeze({ stage: "RR1", max_cycles: 1, wait_ms_per_cycle: 90000 }),
});

/*__STUDIO_WORKER_EXTRACT:repairItem7StageCheckpoint__*/
/*__STUDIO_WORKER_EXTRACT:repairReadItem7Output__*/
/*__STUDIO_WORKER_EXTRACT:repairWaitItem7Checkpoint__*/
/*__STUDIO_WORKER_EXTRACT:repairPulseItem7ExactStage__*/
// ITEM7_FRESH_INVOCATION_CLEANUP_V5: cleanup is intentionally a separate request so
// a long stage pulse cannot consume the subrequest capacity needed to stop, restore,
// verify, and terminalize its own exact lease.
/*__STUDIO_WORKER_EXTRACT:repairCleanupItem7ExactStage__*/
// ITEM7_EXACT_STAGE_TEST_MODE_V1_END

// ITEM6_REPLACE_TRANSACTION_V1_BEGIN
const ITEM6_REPLACE_ACTIVE_STATES = new Set(["Prepared", "Publishing", "Verified", "Cleanup Pending", "Manual Cleanup Required"]);
const ITEM6_REPLACE_COMMON_FIELDS = Object.freeze([
  "Publish_Status", "Published_At", "Platform_Post_URL", "Publish_Error_Message",
  "Publish_Attempt_Count", "Last_Publish_Attempt_At", "Publish_Locked_At", "Publish_Locked_By",
  "Publish_Started_At", "Platform_Post_ID", "Platform_Media_ID", "Platform_Publish_Response_JSON",
  "Platform_Publish_Status_URL", "Publish_Retry_Eligible", "Publish_Next_Retry_At", "Manual_Fallback_Required"
]);
const ITEM6_REPLACE_PLATFORM_FIELDS = Object.freeze({
  Instagram: Object.freeze([
    "IG_Story_Status", "IG_Story_Published_At", "IG_Story_Post_ID", "IG_Story_Container_ID",
    "IG_Story_Error_Message", "IG_Story_Attempt_Count", "IG_Story_Last_Attempt_At", "IG_Story_Locked_At",
    "IG_Story_Locked_By", "IG_Story_Response_JSON", "IG_Carousel_Status", "IG_Carousel_Child_Count",
    "IG_Carousel_Children_Ready_Count", "IG_Carousel_Children_JSON", "IG_Carousel_Parent_Container_ID",
    "IG_Carousel_Parent_Status", "IG_Carousel_Parent_Created_At", "IG_Carousel_Parent_Last_Checked_At",
    "IG_Carousel_Published_Media_ID", "IG_Carousel_Published_At", "IG_Carousel_Error_Stage",
    "IG_Carousel_Error_Message", "IG_Carousel_Retry_Count", "IG_Carousel_Next_Retry_At",
    "IG_Carousel_Last_Completed_Stage", "IG_Carousel_Parent_Poll_Attempt_Count", "IG_Carousel_Parent_Response_JSON",
    "IG_Carousel_Publish_Attempt_Count", "IG_Carousel_Publish_Response_JSON", "IG_Carousel_Reconcile_Attempt_Count",
    "IG_Carousel_Reconcile_Response_JSON", "IG_Carousel_Finalize_Attempt_Count", "IG_Carousel_Finalize_Response_JSON"
  ]),
  Facebook: Object.freeze([
    "FB_Photo_IDs_JSON", "FB_Photo_Count", "FB_Last_Checked_At", "FB_Publish_Status", "FB_Post_Fingerprint",
    "FB_Reconcile_Attempt_Count", "FB_Reconcile_Response_JSON", "FB_Slideshow_Status", "FB_Slideshow_Render_Job_ID",
    "FB_Slideshow_Render_Status_URL", "FB_Slideshow_Render_URL", "FB_Slideshow_Public_URL", "FB_Slideshow_Drive_File_ID",
    "FB_Slideshow_Drive_File_Name", "FB_Slideshow_Meta_Video_ID", "FB_Slideshow_Meta_Upload_URL",
    "FB_Slideshow_Response_JSON", "FB_Slideshow_Attempt_Count", "FB_Slideshow_Last_Checked_At", "FB_Slideshow_Error_Message"
  ]),
  TikTok: Object.freeze([
    "TikTok_Private_Posted_At", "TikTok_Privacy_Status", "Recommended_Publication_At", "TikTok_Public_Confirmation_At",
    "TikTok_Review_Token", "TikTok_Review_URL", "TikTok_Review_Status", "TikTok_Review_Expires_At", "TikTok_Review_Submitted_At",
    "Manual_Completion_Status", "Manual_Completion_At", "Manual_Published_URL", "TikTok_Draft_Status", "TikTok_Draft_Publish_ID",
    "TikTok_Draft_Delivered_At", "TikTok_Draft_Last_Checked_At", "TikTok_Draft_Email_Sent_At", "TikTok_Manual_Posted_At",
    "TikTok_Draft_Poll_Attempt_Count", "TikTok_Draft_Response_JSON", "TikTok_Draft_Public_Post_IDs_JSON",
    "TikTok_Manual_Completion_Token", "TikTok_Manual_Completion_URL"
  ]),
  YouTube: Object.freeze([
    "YouTube_Package_Status", "YouTube_Package_Email_Sent_At", "YouTube_Video_ID", "YouTube_Upload_Status",
    "YouTube_Processing_Status", "YouTube_Last_Checked_At", "YouTube_Stage", "YouTube_Upload_Job_ID",
    "YouTube_Upload_Started_At", "YouTube_Upload_Completed_At", "YouTube_Upload_Progress_Percent",
    "YouTube_Processing_Progress_Percent", "YouTube_Thumbnail_Status", "YouTube_Processing_Failure_Reason",
    "YouTube_Rejection_Reason", "YouTube_Error_Message", "YouTube_Response_JSON", "YouTube_Idempotency_Key", "YouTube_Published_At"
  ])
});

/*__STUDIO_WORKER_EXTRACT:item6Choice__*/
/*__STUDIO_WORKER_EXTRACT:item6Platform__*/
/*__STUDIO_WORKER_EXTRACT:item6SnapshotFieldNames__*/
/*__STUDIO_WORKER_EXTRACT:item6PublicationSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:item6ParseSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:item6Identity__*/
/*__STUDIO_WORKER_EXTRACT:item6IdentityFromSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:item6SafeJson__*/
/*__STUDIO_WORKER_EXTRACT:item6LoadAllowedOutput__*/
/*__STUDIO_WORKER_EXTRACT:item6PatchOutput__*/
/*__STUDIO_WORKER_EXTRACT:item6PrepareResetPatch__*/
/*__STUDIO_WORKER_EXTRACT:item6ObsoleteInventory__*/
/*__STUDIO_WORKER_EXTRACT:item6ReplaceControlAction__*/
// ITEM6_REPLACE_TRANSACTION_V1_END

// ITEM7_STANDALONE_SELECTOR_RECOVERY_V6: safety-only recovery for an exact selector
// stranded by a failed Item 7 pulse. This path intentionally does not load or consume
// a lease and can never activate/run a Make scenario.
/*__STUDIO_WORKER_EXTRACT:repairRecoverItem7ExactSelector__*/
/*__STUDIO_WORKER_EXTRACT:repairControlAction__*/
/*__STUDIO_WORKER_EXTRACT:repairSha256Hex__*/
/*__STUDIO_WORKER_EXTRACT:repairMakeAdminFindModule19__*/
/*__STUDIO_WORKER_EXTRACT:repairMakeAdminModule19__*/
/*__STUDIO_WORKER_EXTRACT:repairInspectorClone__*/
/*__STUDIO_WORKER_EXTRACT:repairProbeModuleIndex__*/
/*__STUDIO_WORKER_EXTRACT:repairProbeMakeStartScenarioSchema__*/
/*__STUDIO_WORKER_EXTRACT:repairListMakeScenariosCompact__*/
/*__STUDIO_WORKER_EXTRACT:repairInspectMakeScenarioModules__*/
/*__STUDIO_WORKER_EXTRACT:repairR4FindModule__*/
/*__STUDIO_WORKER_EXTRACT:repairR4ModuleMap__*/
/*__STUDIO_WORKER_EXTRACT:repairR4TokenSelector__*/
/*__STUDIO_WORKER_EXTRACT:repairR4ExactOutputEntry__*/
/*__STUDIO_WORKER_EXTRACT:repairInspectMakeBlueprintHistory__*/
/*__STUDIO_WORKER_EXTRACT:repairInspectMakeExecution__*/
/*__STUDIO_WORKER_EXTRACT:adminRepairControlStatus__*/
/*__STUDIO_WORKER_EXTRACT:adminRepairControl__*/
/*__STUDIO_WORKER_EXTRACT:adminMakeDeployPage__*/
/*__STUDIO_WORKER_EXTRACT:escapeHtml__*/
/*__STUDIO_WORKER_EXTRACT:adminMakeDeploy__*/
// STUDIO_MANUAL_IDEA_GENERATOR_V1
// Manual/on-demand Idea generation reuses canonical I1, but temporarily scopes
// Module 2 to exactly one Content Profile while I1 is inactive. The original
// blueprint and OFF state are restored after admission so scheduled operation
// remains unchanged and unrelated profiles cannot be consumed by a manual run.
const STUDIO_IDEA_I1_SCENARIO_ID = 5514334;
const STUDIO_A1S_SCENARIO_ID = 5715530;
const STUDIO_A1M_SCENARIO_ID = 5764543;
const STUDIO_A2_SCENARIO_ID = 5531974;
const STUDIO_A2B_SCENARIO_ID = 5568863;
const STUDIO_A3_SCENARIO_ID = 5569035;
const STUDIO_A4_SCENARIO_ID = 5578180;
const STUDIO_A2_WEBHOOK_URL = ""; // Make.com retired
const STUDIO_A3_CLASSIFY_VIEW_ID = "viwf6dxUJrMx2yNoe";
const STUDIO_A2_EMPTY_MAX_OPERATIONS = 4;
const STUDIO_PIPELINE_SETTINGS_TABLE_ID = "tblpHPWeEkyJaF7ql";
const STUDIO_PUB1_VIEW_ID = "viwtrn8YmGacQWVzU";
const STUDIO_PUB2_VIEW_ID = "viwf0hxXl8oYUClim";
const STUDIO_PUB3_VIEW_ID = "viwz6CxyEBzvMEJU6";
const STUDIO_A1S_OVERSIZE_BYTES = 100000000;
const STUDIO_I1_LAST_DAILY_SETTING = "STUDIO_I1_LAST_DAILY_DATE";
const STUDIO_AUTONOMOUS_LAST_SETTING = "STUDIO_AUTONOMOUS_LAST_RUN";
const STUDIO_IDEA_PROFILE_TABLE_ID = "tblNYg2QB0BmmVACy";
const STUDIO_IDEA_BATCH_TABLE_ID = "tblpCKSqcTpDtyst3";
const STUDIO_IDEA_MIN_COUNT = 1;
const STUDIO_IDEA_MAX_COUNT = 10;
const STUDIO_IDEA_ALLOWED_QUALITIES = new Set(["Highest Quality", "Balanced", "Quantity"]);

/*__STUDIO_WORKER_EXTRACT:studioIdeaBatchRecordIdFromPath__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaBatchView__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaManualBatchStillRunning__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaEnabledProfile__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaCreateBatch__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaUpdateBatch__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaSetProfileOverrides__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaClearProfileOverrides__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaUnwrapBlueprint__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaReadI1Blueprint__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaWriteI1Blueprint__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaInstallExactProfileSelector__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaExecuteBatch__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaStartPhotoListening__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaRunPythonBatch__*/
/*__STUDIO_WORKER_EXTRACT:startStudioIdeaGeneration__*/
/*__STUDIO_WORKER_EXTRACT:studioIdeaGenerationStatus__*/
// STUDIO_MANUAL_IDEA_GENERATOR_V1_END

/*__STUDIO_WORKER_EXTRACT:chicagoNowParts__*/
/*__STUDIO_WORKER_EXTRACT:mapOperationsOutput__*/
/*__STUDIO_WORKER_EXTRACT:linkedRecordIds__*/
/*__STUDIO_WORKER_EXTRACT:mapOperationsProfile__*/
/*__STUDIO_WORKER_EXTRACT:studioSettingsByName__*/
/*__STUDIO_WORKER_EXTRACT:studioUpsertSetting__*/
/*__STUDIO_WORKER_EXTRACT:probeDeskHealthTarget__*/
/*__STUDIO_WORKER_EXTRACT:deskContentRecIdsFromRecords__*/
/*__STUDIO_WORKER_EXTRACT:loadDeskContentById__*/
/*__STUDIO_WORKER_EXTRACT:deskRequestWorkIdentity__*/
/*__STUDIO_WORKER_EXTRACT:deskEventRecordId__*/
const DESK_OUTPUT_IDENTITY_KINDS = new Set([
  "publish_failed_transient",
  "tiktok_auth_signature",
  "publish_never_dispatch",
  "render_failed",
  "drive_music_404",
  "render_unfetchable_source",
  "render_ready_no_job",
  "render_ready_waiting_voiceover",
  "render_stale_rendering",
  "phantom_rerender",
  "render_long",
  "produce_orphan",
  "rfr_locked_missing_deliverable",
  "native_cover_missing",
  "youtube_private_source_fail",
  "youtube_cover_quota",
]);

/*__STUDIO_WORKER_EXTRACT:enrichDeskActivityIdentity__*/
/*__STUDIO_WORKER_EXTRACT:mapDeskInventoryOutput__*/
/*__STUDIO_WORKER_EXTRACT:deskOutputsForRequest__*/
/*__STUDIO_WORKER_EXTRACT:studioQualityAuditApprovedPastDue__*/
/*__STUDIO_WORKER_EXTRACT:gatherStudioDeskInventory__*/
/*__STUDIO_WORKER_EXTRACT:getStudioApprovedPastDueTriage__*/
/*__STUDIO_WORKER_EXTRACT:getStudioExceptionRecoveryCenter__*/
/*__STUDIO_WORKER_EXTRACT:getStudioExceptionRecoveryConversation__*/
/*__STUDIO_WORKER_EXTRACT:getStudioExceptionRecoveryPreflight__*/
 /*__STUDIO_WORKER_EXTRACT:getStudioExceptionRecoveryReceipt__*/
 /*__STUDIO_WORKER_EXTRACT:getStudioExceptionRecoveryCounts__*/
/*__STUDIO_WORKER_EXTRACT:studioPublicationRecoveryCron__*/
/*__STUDIO_WORKER_EXTRACT:getStudioPublicationRecoveryHistory__*/
 /*__STUDIO_WORKER_EXTRACT:runStudioExceptionRecoveryAction__*/
/*__STUDIO_WORKER_EXTRACT:getStudioDeskInventory__*/
/*__STUDIO_WORKER_EXTRACT:isStudioTestActivityEvent__*/
/*__STUDIO_WORKER_EXTRACT:sortStudioActivityEvents__*/
/*__STUDIO_WORKER_EXTRACT:fetchTaskActivityEvents__*/
/*__STUDIO_WORKER_EXTRACT:getStudioDeskActivity__*/
/*__STUDIO_WORKER_EXTRACT:studioAiApiRunnerStatus__*/
let studioAiApiPreferenceCache = { preferred: "OpenAI", failoverEnabled: true, at: 0 };

/*__STUDIO_WORKER_EXTRACT:getStudioAiApiStatus__*/
/*__STUDIO_WORKER_EXTRACT:patchStudioAiApiPreference__*/
/*__STUDIO_WORKER_EXTRACT:patchStudioDeskMode__*/
/*__STUDIO_WORKER_EXTRACT:patchLibraryCrossScope__*/
/*__STUDIO_WORKER_EXTRACT:parseA1JobValue__*/
/*__STUDIO_WORKER_EXTRACT:compressionPhaseLabel__*/
/*__STUDIO_WORKER_EXTRACT:compressionPhaseTone__*/
/*__STUDIO_WORKER_EXTRACT:parseProgressPercent__*/
/*__STUDIO_WORKER_EXTRACT:mapA1CompressionJob__*/
/*__STUDIO_WORKER_EXTRACT:enrichCompressionJobsLive__*/
/*__STUDIO_WORKER_EXTRACT:listActiveA1CompressionJobs__*/
/*__STUDIO_WORKER_EXTRACT:getStudioCompressionStatus__*/
/*__STUDIO_WORKER_EXTRACT:mapOversizedIntakeDriveFile__*/
/*__STUDIO_WORKER_EXTRACT:listOversizedIntakeVideos__*/
/*__STUDIO_WORKER_EXTRACT:listOversizedMediaFromAirtable__*/
/*__STUDIO_WORKER_EXTRACT:listOversizedMedia__*/
/*__STUDIO_WORKER_EXTRACT:firstOpsLinkedId__*/
/*__STUDIO_WORKER_EXTRACT:mapOpsQueueProfileName__*/
/*__STUDIO_WORKER_EXTRACT:getStudioOperationsQueue__*/
/*__STUDIO_WORKER_EXTRACT:getFactoryDesk__*/
/*__STUDIO_WORKER_EXTRACT:factoryDeskRefreshPayload__*/
/*__STUDIO_WORKER_EXTRACT:factoryApproveOutput__*/
// Factory feedback remains auditable in Production_Notes; explicitly supported
// text revisions can be queued through the existing guarded production path.
/*__STUDIO_WORKER_EXTRACT:factoryFeedbackBlock__*/
/*__STUDIO_WORKER_EXTRACT:factoryAppendFeedback__*/
/*__STUDIO_WORKER_EXTRACT:factoryLatestReviewFeedback__*/
/*__STUDIO_WORKER_EXTRACT:factorySendBackOutput__*/
/*__STUDIO_WORKER_EXTRACT:factorySendBackContent__*/
/*__STUDIO_WORKER_EXTRACT:factoryResumeProducerRevisions__*/
/*__STUDIO_WORKER_EXTRACT:factoryVerifyProducerRevisions__*/
/*__STUDIO_WORKER_EXTRACT:studioAtomicVacateSkippedOutput__*/
/*__STUDIO_WORKER_EXTRACT:factoryDeleteDeskItem__*/
/*__STUDIO_WORKER_EXTRACT:mutateFactoryDesk__*/
/*__STUDIO_WORKER_EXTRACT:pauseStudioOperationsQueueItem__*/
/*__STUDIO_WORKER_EXTRACT:reorderStudioOperationsRenderQueue__*/
/*__STUDIO_WORKER_EXTRACT:stampPrepareToReviewNotes__*/
/*__STUDIO_WORKER_EXTRACT:prepareIdeaToReview__*/
/*__STUDIO_WORKER_EXTRACT:advanceVibeCutToReview__*/
/*__STUDIO_WORKER_EXTRACT:getStudioReadyProductionDiagnostic__*/
/*__STUDIO_WORKER_EXTRACT:getStudioOperations__*/
/** Lean Profiles tab payload — Content Profiles only (voice/music settings). */
/*__STUDIO_WORKER_EXTRACT:getStudioOperationsProfiles__*/
/*__STUDIO_WORKER_EXTRACT:patchStudioOperationsProfile__*/
/*__STUDIO_WORKER_EXTRACT:studioProfileCreativeGuidance__*/
/*__STUDIO_WORKER_EXTRACT:studioOwnerGlobalGenerationGuidance__*/
/*__STUDIO_WORKER_EXTRACT:studioInternalJsonRequest__*/
/*__STUDIO_WORKER_EXTRACT:studioSaveAutonomousLastRun__*/
/*__STUDIO_WORKER_EXTRACT:studioLoadAutonomousLastRun__*/
/**
 * All-Profiles Scheduled totals (parenthesis) + awaiting-approval for refill.
 * Prefer the overview snapshot so hourly autonomous does not add a full scan.
 */
/*__STUDIO_WORKER_EXTRACT:studioLoadAutonomousRefillScores__*/
/*__STUDIO_WORKER_EXTRACT:studioGlobalAutomaticIdeaInventory__*/
/*__STUDIO_WORKER_EXTRACT:harvestAutonomousNewsHeadlines__*/
/*__STUDIO_WORKER_EXTRACT:harvestAutonomousYoutube__*/
/*__STUDIO_WORKER_EXTRACT:harvestAutonomousLibraryCatalog__*/
/*__STUDIO_WORKER_EXTRACT:harvestAutonomousRecentTitles__*/
/*__STUDIO_WORKER_EXTRACT:harvestAutonomousOccupiedTopics__*/
/*__STUDIO_WORKER_EXTRACT:studioAutonomousOpenAiPick__*/
/*__STUDIO_WORKER_EXTRACT:createAutonomousIdea__*/
/*__STUDIO_WORKER_EXTRACT:autonomousPlanVariantsReady__*/
/*__STUDIO_WORKER_EXTRACT:waitAutonomousVariantsReady__*/
/*__STUDIO_WORKER_EXTRACT:finishAutonomousProductionRequest__*/
/*__STUDIO_WORKER_EXTRACT:ideaMatchedMediaIds__*/
/*__STUDIO_WORKER_EXTRACT:selectValidAutonomousMusicAssetId__*/
/**
 * Stamp a random Autonomous_Music_Pool track when Selected_Music_Asset is blank.
 * Photo-ready daily ideas used to skip this and every Remotion job fell through to
 * the same catalog favorite (Clocking In).
 */
/*__STUDIO_WORKER_EXTRACT:ensureAutonomousSelectedMusic__*/
/** Stamp photo-ready daily ideas so one-at-a-time resume can produce them into Factory Needs eyes. */
/*__STUDIO_WORKER_EXTRACT:stampPhotoReadyIdeaForAutonomousProduce__*/
/** Stamp photo-ready 1 a.m. ideas (up to a small batch) so resume can produce them. */
/*__STUDIO_WORKER_EXTRACT:adoptNextReadyDailyIdea__*/
/*__STUDIO_WORKER_EXTRACT:listAutonomousDraftRequests__*/
/*__STUDIO_WORKER_EXTRACT:annotateAutonomousResumeDrafts__*/
/*__STUDIO_WORKER_EXTRACT:selectAutonomousResumeDraft__*/
/*__STUDIO_WORKER_EXTRACT:selectAutonomousResumeDraftBatch__*/
/*__STUDIO_WORKER_EXTRACT:alignAutonomousDraftContentType__*/
/*__STUDIO_WORKER_EXTRACT:resumeAutonomousDrafts__*/
/*__STUDIO_WORKER_EXTRACT:studioHealAutonomousRevisionLock__*/
/*__STUDIO_WORKER_EXTRACT:listPromotedOrphanIdeas__*/
/*__STUDIO_WORKER_EXTRACT:studioHealPromotedOrphanIdeas__*/
/*__STUDIO_WORKER_EXTRACT:releaseAutonomousRevisionLock__*/
/*__STUDIO_WORKER_EXTRACT:parkAutonomousResumeDraft__*/
/**
 * Unpromoted Idea Candidates that still clog Factory / Ideas.
 * Rejected, On Hold, and Promoted do not count toward the open-ideas cap.
 * Promoted-status rows with a blank Promoted_Content_Record_ID are already
 * "In production" in the Ideas UI — counting them false-capped harvest at 100.
 */
const AUTONOMOUS_OPEN_IDEAS_FORMULA =
  "AND({Promoted_Content_Record_ID}=BLANK(),{Test_Run_ID}=BLANK(),{Candidate_Status}!='Rejected',{Candidate_Status}!='On Hold',{Candidate_Status}!='Promoted')";

/** Count open ideas up to cap+1 so we can tell at-cap without paging the whole table. */
/*__STUDIO_WORKER_EXTRACT:countAutonomousOpenIdeas__*/
/**
 * Create AUTONOMOUS_IDEAS_PER_HOUR ideas for one city under 500 Scheduled+Awaiting Approval.
 * Subjects already in flight do not reduce the count. A library photo group
 * is attached when one exists so resume can take that draft to final approval.
 * An idea with no stills is stamped Waiting for Factory Needs Assets.
 * Variants and produce stay on the resume path.
 * `createBudget` is the remaining global open-ideas room for this pass.
 */
/*__STUDIO_WORKER_EXTRACT:fillAutonomousCityIdeas__*/
/*__STUDIO_WORKER_EXTRACT:fillAutonomousScheduledHour__*/
/*__STUDIO_WORKER_EXTRACT:executeStudioAutonomousProduce__*/
/*__STUDIO_WORKER_EXTRACT:runStudioAutonomousProduce__*/
/*__STUDIO_WORKER_EXTRACT:studioDailyCadenceRecentBatchForProfile__*/
/*__STUDIO_WORKER_EXTRACT:executeStudioDailyIdeas__*/
/*__STUDIO_WORKER_EXTRACT:runStudioDailyIdeas__*/
/*__STUDIO_WORKER_EXTRACT:kickStudioOutputPublish__*/
/*__STUDIO_WORKER_EXTRACT:scheduleStudioPublishOutput__*/
/*__STUDIO_WORKER_EXTRACT:studioQualityScheduleHeldMetaSpam__*/
/*__STUDIO_WORKER_EXTRACT:isTikTokPostUrl__*/
/*__STUDIO_WORKER_EXTRACT:tiktokCompleteEligibility__*/
/*__STUDIO_WORKER_EXTRACT:tiktokMusicStatusFromChoice__*/
/*__STUDIO_WORKER_EXTRACT:tiktokManualPublishFields__*/
/*__STUDIO_WORKER_EXTRACT:tiktokCompleteViewFromRecord__*/
const TIKTOK_COMPLETE_ERRORS = {
  not_tiktok: "This output is not a TikTok draft.",
  do_not_publish: "Publishing is blocked on this output.",
  already_published: "This TikTok output is already marked Published.",
  manual_completion_not_required: "This TikTok output is not waiting for a live post URL yet.",
};

/*__STUDIO_WORKER_EXTRACT:patchTiktokManualPublish__*/
/*__STUDIO_WORKER_EXTRACT:youtubeCompleteViewFromRecord__*/
const YOUTUBE_COMPLETE_ERRORS = {
  not_youtube: "This output is not a YouTube row.",
  do_not_publish: "Publishing is blocked on this output.",
  already_published: "This YouTube output is already marked Published.",
};

/*__STUDIO_WORKER_EXTRACT:patchYoutubeManualClose__*/
/*__STUDIO_WORKER_EXTRACT:isMetaPostUrl__*/
/*__STUDIO_WORKER_EXTRACT:metaCompleteEligibility__*/
/*__STUDIO_WORKER_EXTRACT:metaManualPublishFields__*/
/*__STUDIO_WORKER_EXTRACT:metaRepublishEligibility__*/
/*__STUDIO_WORKER_EXTRACT:metaPublishDue__*/
/*__STUDIO_WORKER_EXTRACT:metaRepublishRearmFields__*/
/*__STUDIO_WORKER_EXTRACT:markStudioYoutubeComplete__*/
/*__STUDIO_WORKER_EXTRACT:markStudioMetaComplete__*/
/*__STUDIO_WORKER_EXTRACT:markStudioTiktokComplete__*/
/*__STUDIO_WORKER_EXTRACT:resendStudioTiktokDraft__*/
/*__STUDIO_WORKER_EXTRACT:republishStudioMeta__*/
/*__STUDIO_WORKER_EXTRACT:markStudioOutputPublished__*/
/*__STUDIO_WORKER_EXTRACT:pulseA1SCompression__*/
/*__STUDIO_WORKER_EXTRACT:pulseA1SForDriveFile__*/
/*__STUDIO_WORKER_EXTRACT:pulseM1ResetRenderUrls__*/
/*__STUDIO_WORKER_EXTRACT:pulseR2BRetryAssetSelection__*/
/*__STUDIO_WORKER_EXTRACT:pulseMakeAdminBridgeQueue__*/
/*__STUDIO_WORKER_EXTRACT:pulseAudioLeadingSilence__*/
/*__STUDIO_WORKER_EXTRACT:pulseStudioLibraryIntake__*/
/*__STUDIO_WORKER_EXTRACT:mapLibraryIntakeAsset__*/
/*__STUDIO_WORKER_EXTRACT:mapLibraryIntakeSnapshot__*/
/*__STUDIO_WORKER_EXTRACT:mapMakeIntakeRun__*/
/*__STUDIO_WORKER_EXTRACT:makeExecutionList__*/
/*__STUDIO_WORKER_EXTRACT:listMakeIntakeExecutions__*/
/*__STUDIO_WORKER_EXTRACT:pythonIntakeRun__*/
/*__STUDIO_WORKER_EXTRACT:pythonA2RunSince__*/
/*__STUDIO_WORKER_EXTRACT:firstRunSince__*/
/*__STUDIO_WORKER_EXTRACT:describeA2Run__*/
/*__STUDIO_WORKER_EXTRACT:buildLibraryIntakeStatus__*/
/*__STUDIO_WORKER_EXTRACT:getStudioLibraryIntakeStatus__*/
/*__STUDIO_WORKER_EXTRACT:factoryBatchStatusRoute__*/
/*__STUDIO_WORKER_EXTRACT:factoryBatchProcess__*/
/*__STUDIO_WORKER_EXTRACT:factoryBatchSubmitRoute__*/
/*__STUDIO_WORKER_EXTRACT:factoryBatchCronResume__*/
/*__STUDIO_WORKER_EXTRACT:storyFirstSceneMediaRoute__*/
// Shared bindings for the extracted function modules (live ESM references).
export {
  airtableFetch,
  studioMarkMappedListDirty,
  schedulePipelineListHeal,
  item4EnsureMakeHardeningFromWorkspaceOpen,
  syncProductionCadence,
  JSON_HEADERS,
  STUDIO_DEFAULT_MUSIC_VOLUME,
  STUDIO_DEFAULT_DUCKED_MUSIC_VOLUME,
  HttpError,
  STUDIO_TABLES,
  ROLE_PERMISSIONS,
  AIRTABLE_MIN_GAP_MS,
  AIRTABLE_SLOT_FAIL_FAST_MS,
  airtableNextRequestAt,
  studioHotReadCache,
  studioListWriteGeneration,
  AIRTABLE_BATCH_LIMIT,
  CONTENT_OUTPUT_TERMINAL_STATES,
  IDEA_PHOTO_WAIT_TYPES,
  STUDIO_CITY_DESTINATION_KEYS,
  STUDIO_PIPELINE_OPEN_OUTPUT_LIMIT,
  STUDIO_PIPELINE_OPEN_FIELD_FORMULA,
  STUDIO_PIPELINE_OPEN_LEGACY_FORMULA,
  PRODUCTION_REQUEST_OUTPUT_TABLE,
  PRO_OUTPUT_TYPES_BY_PLATFORM,
  PRO_OUTPUT_OVERRIDE_TRISTATE,
  PRO_OUTPUT_THUMBNAIL_OVERRIDE,
  PRO_OUTPUT_COUNT_MODES,
  PRO_OUTPUT_CAROUSEL_IMAGE_MODES,
  PRO_OUTPUT_TEXT_MODES,
  PRO_OUTPUT_PUBLISH_MODES,
  ITEM4_MEDIA_PUBLIC_BASE,
  STUDIO_CHICAGO_WATERMARK_MEDIA_ASSET_ID,
  STUDIO_CHICAGO_WATERMARK_R2_KEY,
  STUDIO_CHICAGO_WATERMARK_PUBLIC_URL,
  ITEM4_MAPPING_TABLE,
  ITEM4_MAX_FILES_PER_UPLOAD_REQUEST,
  ITEM4_MAX_FILE_BYTES,
  ITEM4_MAX_TOTAL_BYTES,
  ITEM4_MAX_CLIP_FILE_BYTES,
  ITEM4_FINISHED_VIDEO_HARD_MAX_BYTES,
  ITEM4_LARGE_UPLOAD_PART_BYTES,
  ITEM4_COMPRESS_THRESHOLD_BYTES,
  ITEM4_MAX_MIXED_TOTAL_BYTES,
  ITEM4_CLIP_INPUTS,
  ITEM4_NATIVE_STILL_OUTPUTS,
  ITEM4_VIDEO_DEFAULTS,
  ITEM4_RATIO_SPECS,
  ITEM4_PLAN_SPECS,
  ITEM4_LEFTOVER_OVERLAYS,
  STUDIO_SHARED_VERTICAL_SHORT_TYPES,
  ITEM4_MEDIA_ASSET_TABLE,
  IDEA_LIBRARY_STOPWORDS,
  IDEA_LIBRARY_WEAK_TOKENS,
  IDEA_LIBRARY_SHORT_SUBJECTS,
  IDEA_LIBRARY_BRAND_SUBJECTS,
  IDEA_LIBRARY_DISTINCTIVE_SUBJECTS,
  IDEA_LIBRARY_NAMED_PLACES,
  ITEM4_FBS1_SCENARIO_ID,
  ITEM4_FBS1_EXPECTED_WEBHOOK_ID,
  STUDIO_SCHEDULE_GAP_MS,
  STUDIO_OCCUPIED_CACHE_MS,
  STUDIO_OCCUPIED_LIST_LIMIT,
  STUDIO_OCCUPIED_LOOKBACK_MS,
  STUDIO_OCCUPIED_HORIZON_MS,
  studioOccupiedScheduleCaches,
  ITEM4_STORY_TEASER_SECONDS,
  ITEM4_SINGLE_STILL_SECONDS,
  ITEM4_VARIANT_QUEUE_TABLE,
  ITEM4_SMV1_SCENARIO_ID,
  ITEM4_VARIANT_RECIPE_VERSION,
  ITEM4_DRAIN_POST_BUDGET_MS,
  ITEM4_DRAIN_STATUS_BUDGET_MS,
  ITEM4_DRAIN_BACKGROUND_BUDGET_MS,
  ITEM4_DRAIN_PROMOTE_BUDGET_MS,
  IDEA_LIBRARY_SCAN_LIMIT,
  IDEA_LIBRARY_PLACE_FILTER_LIMIT,
  ITEM4_DRAIN_CRON_BUDGET_MS,
  ITEM4_SMV1_BASE_ELIGIBILITY_FORMULA,
  ITEM4_SMV1_PRODUCTION_FORMULA,
  ITEM4_QUEUE_DRAIN_SCAN_FORMULA,
  ITEM4_P3_SCENARIO_ID,
  ITEM4_P3_WEBHOOK_URL,
  ITEM4_P2_SCENARIO_ID,
  ITEM4_P2_WEBHOOK_URL,
  STUDIO_P1_SCENARIO_ID,
  ITEM4_C2_SCENARIO_ID,
  ITEM4_C2_WEBHOOK_URL,
  ITEM4_SAI1_SCENARIO_ID,
  ITEM4_SAI1_WEBHOOK_URL,
  ITEM4_R2_SCENARIO_ID,
  ITEM4_R2_SOURCE_GUARD_NAME,
  ITEM4_P3_SOURCE_AUTHORITY_NAME,
  STUDIO_AP0_SCENARIO_ID,
  STUDIO_AP1_IG_SCENARIO_ID,
  STUDIO_AP1_IGS_SCENARIO_ID,
  STUDIO_AP1_IGS_POLL_SCENARIO_ID,
  STUDIO_FBS1_SCENARIO_ID,
  STUDIO_FBS2_SCENARIO_ID,
  STUDIO_FBS3_SCENARIO_ID,
  STUDIO_FBS4_SCENARIO_ID,
  STUDIO_YT0_SCENARIO_ID,
  STUDIO_YTP1_SCENARIO_ID,
  STUDIO_YTS1_SCENARIO_ID,
  STUDIO_YTS2_SCENARIO_ID,
  STUDIO_YTS3_SCENARIO_ID,
  STUDIO_YT_ORCH_SCENARIO_ID,
  STUDIO_TTD0_SCENARIO_ID,
  STUDIO_TTD1_SCENARIO_ID,
  STUDIO_TTD2_SCENARIO_ID,
  STUDIO_TTD3_SCENARIO_ID,
  STUDIO_TTD4_SCENARIO_ID,
  STUDIO_TTD_ORCH_SCENARIO_ID,
  STUDIO_FB0_SCENARIO_ID,
  STUDIO_FB1_SCENARIO_ID,
  STUDIO_FB2_SCENARIO_ID,
  STUDIO_FB2R_SCENARIO_ID,
  STUDIO_FB3_SCENARIO_ID,
  STUDIO_FB_ORCH_SCENARIO_ID,
  STUDIO_AP0C_SCENARIO_ID,
  STUDIO_AP1C_SCENARIO_ID,
  STUDIO_AP2C_SCENARIO_ID,
  STUDIO_AP3C_SCENARIO_ID,
  STUDIO_AP3P_SCENARIO_ID,
  STUDIO_AP4C_SCENARIO_ID,
  STUDIO_AP4R_SCENARIO_ID,
  STUDIO_AP5C_SCENARIO_ID,
  STUDIO_AP_CAR_ORCH_SCENARIO_ID,
  STUDIO_IG_ORCH_SCENARIO_ID,
  STUDIO_PRODUCTION_JOB_LABELS,
  AZ_DEFAULT_PLATFORMS,
  AZ_DEFAULT_OVERRIDES,
  AZ_DEFAULT_EXTRAS,
  AZ_HORIZON_DAYS,
  AZ_OTHER_CLUSTER_MS,
  AZ_OTHER_NEAR_MS,
  AZ_STORY_OFFSET_MS,
  AZ_SCHEDULE_LEAD_MS,
  PRODUCTION_REQUEST_TABLE,
  PR_STATUSES,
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
  STUDIO_SUGGEST_LEAD_MS,
  STUDIO_WATCHLIST_PLATFORMS,
  STUDIO_SIMILAR_TIMED_PLATFORMS,
  STUDIO_SIMILAR_TIMES_SETTING,
  STUDIO_SIMILAR_TIMES_TTL_MS,
  STUDIO_SIMILAR_TIMES_MIN_SAMPLE,
  STUDIO_SIMILAR_ACCOUNT_STATUS_SETTING,
  STUDIO_YOUTUBE_CREATOR_DISCOVERY_LAST_SETTING,
  STUDIO_YOUTUBE_DISCOVERY_CRON_TTL_MS,
  STUDIO_YOUTUBE_AUTONOMOUS_HARVEST_SETTING,
  STUDIO_YOUTUBE_AUTONOMOUS_HARVEST_TTL_MS,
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
  OUTPUT_LIST_FIELDS,
  STUDIO_READ_SNAPSHOT_FRESH_MS,
  PIPELINE_OUTPUT_LIST_CACHE_MS,
  PIPELINE_OPEN_PACK_CACHE_MS,
  STUDIO_READ_SNAPSHOT_WARM_MS,
  pipelineListHealAt,
  STUDIO_SUPABASE_SYNC_LAST_KEY,
  MUSIC_LIBRARY_MAX_FILES,
  MUSIC_LIBRARY_MAX_FILE_BYTES,
  GDRIVE_MUSIC_FOLDER_ID,
  ASSET_LIBRARY_MAX_FILES,
  ASSET_LIBRARY_LIST_FORMULA,
  ASSET_LIBRARY_PAGE_SIZE,
  ASSET_LIBRARY_MAX_PAGE_SIZE,
  PUBLISHED_LIBRARY_LIST_FORMULA,
  LIBRARY_CLASSIFY_ALL_LIMIT,
  LIBRARY_CLASSIFY_PENDING_FORMULA,
  ITEM4_PREVIEW_SMV1_NAME,
  item4MakeHardeningOpenCache,
  STUDIO_P3_REMOTION_HANDOFF_MARKER,
  STUDIO_P3_NATIVE_PHOTO_STATUS_IF,
  STUDIO_P3_NATIVE_PHOTO_SELECTION_IF,
  PHASE6_CAROUSEL_SLIDES_TABLE,
  PHASE6_STYLE_PRESETS,
  PHASE6_TEXT_ROLES,
  PHASE6_POSITIONS,
  PHASE6_FOCAL_POINTS,
  PHASE6_FIT_MODES,
  PHASE6_MOTIONS,
  PHASE6_TRANSITIONS,
  PHASE6_VOICES,
  PHASE6_VOICE_CATALOG_TABLE,
  PHASE6_DEFAULT_VOICE_ID,
  PHASE6_GEORGE_VOICE_ID,
  PHASE6_P0202_SCENARIO_ID,
  PHASE6_R2_SCENARIO_ID,
  PHASE6_R3_SCENARIO_ID,
  PHASE6_R4_SCENARIO_ID,
  PHASE6_R5_SCENARIO_ID,
  PHASE6_RR1_SCENARIO_ID,
  PHASE6_RR2_SCENARIO_ID,
  STUDIO_R2_WORK_FORMULA,
  STUDIO_R3_WORK_FORMULA,
  STUDIO_T1_WORK_FORMULA,
  STUDIO_R4_WORK_FORMULA,
  STUDIO_RENDER_QUEUE_CANDIDATE_FORMULA,
  STUDIO_INPROD_BLANK_RENDER_FORMULA,
  STUDIO_RENDER_QUEUE_ACTIVE_FORMULA,
  STUDIO_RR1_WORK_FORMULA,
  STUDIO_CONTINUATION_CANDIDATE_FORMULA,
  STUDIO_RFR_MISSING_COVER_FORMULA,
  PRODUCTION_CADENCE_RENDER,
  PRODUCTION_CADENCE_PUBLISH,
  STUDIO_AP0C_CHAIN_WEBHOOKS,
  STUDIO_FB0_CHAIN_WEBHOOKS,
  PRODUCTION_CADENCE_WEBHOOK_LIVE,
  STUDIO_AP0_WEBHOOK_URL,
  STUDIO_FB_PUBLIC_WEBHOOK_URL,
  STUDIO_FB_PUBLIC_SCENARIO_ID,
  STUDIO_FB_PUBLIC_DIAG_CORRELATION,
  STUDIO_AP0_RECORD_ID,
  PRODUCTION_CADENCE_PUBLISH_ORCH,
  PRODUCTION_CADENCE_ALWAYS_ON,
  PRODUCTION_CADENCE_MEDIA,
  PRODUCTION_CADENCE_CAROUSEL,
  PRODUCTION_CADENCE_REPAIR,
  STUDIO_M1_SCENARIO_ID,
  STUDIO_R2B_SCENARIO_ID,
  STUDIO_MAKE_ADMIN_BRIDGE_SCENARIO_ID,
  STUDIO_MAKE_ADMIN_PENDING_FORMULA,
  STUDIO_R2B_VIEW_NAME,
  STUDIO_M1_STALE_RENDER_FORMULA,
  STUDIO_C1_VIEW_ID,
  STUDIO_C2_VIEW_ID,
  STUDIO_C2M_VIEW_ID,
  STUDIO_C2M_TABLE_ID,
  PRODUCTION_CADENCE_HOLD_MS,
  PRODUCTION_CADENCE_THROTTLE_MS,
  PRODUCTION_CADENCE_PARKED,
  PRODUCTION_CADENCE_PARK_ASSERT_MS,
  productionCadenceLastSyncAt,
  productionCadenceParkAssertedAt,
  productionCadenceRenderHoldUntil,
  productionCadencePublishHoldUntil,
  STUDIO_FB_COVER_ATTACHED_MARK,
  R2_UPLOAD_WORKER_PUBLIC,
  STUDIO_UPLOAD_WORKER_UA,
  STUDIO_CHICAGO_PLACE_PAGE_IDS,
  STUDIO_PUBLISH_DISPATCH_SCENARIOS,
  STUDIO_PUBLISH_ORCH_PYTHON,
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
  STUDIO_A2_WEBHOOK_URL,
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
};


// Each lane has its own scope: these run together every minute and must never
// defer one another. Per-output native claims remain the provider authority.
async function runFencedOverdueNative(env, scope, execute) {
  if (!overdueNativeFenceEnabled(env)) return execute();
  const result = await withOverdueExecutionFence(env.STUDIO_MEDIA, "legacy", () => execute(),
    { scope, interruptedAfterMs: INTERRUPTED_AFTER_MS });
  if (result.status !== "returned") {
    console.info("4874 native recovery deferred", scope, result.status);
    return [];
  }
  return result.result;
}

function studioHealIgCarouselChildPollFailure(env, options) {
  return runFencedOverdueNative(env, "ig_child_poll", () => native_studioHealIgCarouselChildPollFailure(env, options));
}
function studioHealIgCarouselChildVerificationRace(env, options) {
  return runFencedOverdueNative(env, "ig_child_race", () => native_studioHealIgCarouselChildVerificationRace(env, options));
}
function studioReconcilePublishingInstagramStories(env, options) {
  return runFencedOverdueNative(env, "ig_story_poll", () => native_studioReconcilePublishingInstagramStories(env, options));
}
function studioReconcilePublishingInstagramReels(env, options) {
  return runFencedOverdueNative(env, "ig_reel_poll", () => native_studioReconcilePublishingInstagramReels(env, options));
}
function studioHealAmbiguousInstagramReelFailure(env, options) {
  return runFencedOverdueNative(env, "ig_reel_ambiguous", () => native_studioHealAmbiguousInstagramReelFailure(env, options));
}
function studioReconcileFacebookReels(env, options) {
  return runFencedOverdueNative(env, "fb_reel", () => native_studioReconcileFacebookReels(env, options));
}
function studioReconcileYoutubeUploadProcessing(env, options) {
  return runFencedOverdueNative(env, "yt_upload", () => native_studioReconcileYoutubeUploadProcessing(env, options));
}
