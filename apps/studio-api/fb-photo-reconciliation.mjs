// Reconciliation evidence can outlive the local ready status. Inspect both
// representations independently so a later status cannot erase the fence.
export function fbPhotoRequiresReconciliation(row, bag = row?.error_messages ?? {}) {
  if (row?.platform !== "Facebook" ||
      !/Photo Set|Multi-Image/i.test([row.platform_output_type,row.studio_output_type,row.format].join(" "))) return false;
  if ([row.fb_publish_status, bag.FB_Publish_Status].some(v => /^Reconcile Pending$/i.test(String(v || "").trim()))) return true;
  return [row.publish_error_stage, bag.Publish_Error_Stage, row.publish_error_message, bag.Publish_Error_Message]
    .some(v => /FB2_ALREADY_POSTED|FB2R_|FB2R found no exact|already posted|1366051|native_gallery_existing_provider_media_requires_reconciliation/i.test(String(v || "")));
}

