/** Exact Studio-owned incident fences; display/safety classification, not release authority. */
const youtubeIncidentReasons = new Set([
  "Premature YouTube upload in this family. Require final approval before publishing.",
  "Unapproved YouTube staging detected. Preserve remote receipt and require human review before release.",
]);
export function pipelineYoutubeIncidentHold(row) {
  return row?.do_not_publish === true && row.publish_hold_source === "pipeline"
    && youtubeIncidentReasons.has(row.publish_hold_reason);
}
export function historicalProductionMediaHold(row) {
  const proof = row?.error_messages?.SM_False_Changes_Requested_Recovery_2563;
  return row?.do_not_publish === true && proof?.issue === 2563
    && proof.operation === "false_human_revision_reclassification"
    && proof.reason === "production_media_recovery_required";
}
