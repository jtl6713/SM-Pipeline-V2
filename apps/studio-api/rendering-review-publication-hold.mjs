/**
 * Permanent, narrow publisher safeguard for manually enrolled review outputs.
 * Detects either schema's authoritative review-owned hold independently of
 * new-enrollment feature flags and of the mutable Do_Not_Publish field.
 * No session creation and no schedule or media writes occur here.
 */
export const RENDER_REVIEW_HOLD_FIELDS = Object.freeze([
  "Studio_Render_Review_Hold_Active",
  "Studio_Render_Review_Hold_ID",
  "Studio_Review_Hold_ID",
  "Studio_Render_Review_Hold_Owner",
  "Studio_Render_Review_Session_ID",
  "Studio_Review_Hold_Owner",
]);

export function renderingReviewHoldPresent(readField) {
  if (typeof readField !== "function") throw new TypeError("readField is required");
  const active = readField(RENDER_REVIEW_HOLD_FIELDS[0]);
  const checked = active === true || active === 1 ||
    (typeof active === "string" && active.trim().toLowerCase() === "true");
  // A failed creative QA artifact may have a historical Factory approval.
  // This explicit active marker is removed only by its owning corrective
  // workflow after revision-specific verification and required human review.
  // Never infer resolution from a mutable publishing checkbox or approval.
  const creativeHold = ["SM_Creative_QA_Hold", "SM_Creative_QA_Hold_2593"].some(field => {
    const value = readField(field);
    if (value == null || value === false || value === 0) return false;
    if (typeof value === "string") return !["", "false", "0", "null", "none"].includes(value.trim().toLowerCase());
    return true;
  });
  return checked || creativeHold || RENDER_REVIEW_HOLD_FIELDS.slice(1).some(
    field => String(readField(field) ?? "").trim().length > 0
  );
}

