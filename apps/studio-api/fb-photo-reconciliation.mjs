// A terminal FB2R receipt means absence was not proved, not a license to replay FB2.
// Match the explicit provider-reconciliation fence, not ordinary transient FB2 errors.
export function fb2rExhaustedError(value) {
  return /\bFB2R\b[\s\S]*?(?:maximum reconciliation attempts|do not replay FB2 automatically)/i.test(String(value || ""));
}
export function fb2rTerminalReconciliation(row, bag = row?.error_messages ?? row?.fields ?? {}) {
  if (String(row?.platform ?? bag.Platform ?? "").trim() !== "Facebook") return false;
  const stage = [row?.publish_error_stage, bag.Publish_Error_Stage];
  const status = [row?.fb_publish_status, bag.FB_Publish_Status];
  const errors = [row?.publish_error, row?.publish_error_message, bag.Publish_Error_Message];
  return errors.some(fb2rExhaustedError) ||
    (stage.some(v => /^FB2R(?:_|$)/i.test(String(v || "").trim())) &&
     status.some(v => /^Manual Fallback Required$/i.test(String(v || "").trim())));
}

// Reconciliation evidence can outlive the local ready status. Inspect both
// representations independently so a later status cannot erase the fence.
export function fbPhotoRequiresReconciliation(row, bag = row?.error_messages ?? {}) {
  if (row?.platform !== "Facebook" ||
      !/Photo Set|Multi-Image/i.test([row.platform_output_type,row.studio_output_type,row.format].join(" "))) return false;
  if (fb2rTerminalReconciliation(row, bag)) return true;
  if ([row.fb_publish_status, bag.FB_Publish_Status].some(v => /^Reconcile Pending$/i.test(String(v || "").trim()))) return true;
  return [row.publish_error_stage, bag.Publish_Error_Stage, row.publish_error_message, bag.Publish_Error_Message]
    .some(v => /FB2_ALREADY_POSTED|FB2R_|FB2R found no exact|already posted|1366051|native_gallery_existing_provider_media_requires_reconciliation/i.test(String(v || "")));
}

