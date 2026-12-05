// Read-only explanation for assets already rejected by the existing eligibility gate.
// Do not use this helper to authorize selection or change classification.
export function describeRestrictedIdeaAsset(fields = {}) {
  const values = (value) => (Array.isArray(value) ? value : [value])
    .flatMap(v => String((v && typeof v === "object" ? v.name : v) || "").split(","))
    .map(v => v.trim()).filter(Boolean);
  const reasons = values(fields.Exclusion_Reasons);
  const out = [];
  const note = String(fields.Potential_Match_Notes || "");
  if (fields.Do_Not_Use) out.push("Do Not Use");
  if (fields.Active === false) out.push("Inactive asset");
  if (/QA-ASSET-THIRD-PARTY-OVERLAY:\s*BLOCKED/i.test(note)) out.push("Third-party overlay blocked");
  if (/QA-ASSET-THIRD-PARTY-OVERLAY:\s*(?:REVIEW|Review required)/i.test(note)) out.push("Visual QA review required");
  const classification = String(fields.Classification_Status || "").trim();
  if (classification && classification.toLowerCase() !== "classified") out.push(classification);
  if (String(fields.Raw_Source_Eligibility || "").trim().toLowerCase() === "ineligible") out.push("Raw source ineligible");
  if (String(fields.Raw_Source_Eligibility || "").trim().toLowerCase() === "eligible" &&
      reasons.some(r => r.toLowerCase() !== "low quality")) out.push("Classification flags conflict; review required");
  out.push(...reasons);
  const status = String(fields.Asset_Status || "").trim();
  if (status && status.toLowerCase() !== "available") out.push(status);
  return [...new Set(out.length ? out : ["Not eligible under current library selection rules"])];
}
