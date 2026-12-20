// Shared catalog-side source qualification for ordinary automatic photo Ideas.
// This is not a production receipt: source bytes and output QA remain subject
// to the existing producer. Missing legacy eligibility is not a positive flag;
// the native route additionally requires an explicit classified Raw Photo.
const recordId = /^rec[A-Za-z0-9]{14}$/;
const text = value => String(value ?? "").trim();
const list = value => Array.isArray(value) ? value : [];
const rights = new Set(["owned", "licensed", "public domain", "cleared"]);

export function qualifyAutomaticIdeaPhoto(asset, profileId, {
  rejectReason, allowLowQuality = false,
  requireExplicitEligibility = true, requireRawRole = false,
} = {}) {
  const a = asset?.fields || {};
  const fail = (code, reason) => ({ ok:false, code, reason });
  if (!recordId.test(String(asset?.id || ""))) return fail("asset_unverified","Asset record could not be verified");
  if (!recordId.test(String(profileId || "")) || list(a.Content_Profile).length !== 1 ||
      a.Content_Profile[0] !== profileId) return fail("profile_mismatch","Asset does not belong to this content profile");
  if (a.Media_Class !== "Image") return fail("not_photo","Original photo required; selected media is not an Image");
  if (requireRawRole && a.Asset_Role !== "Raw Photo") return fail("not_original","Original Raw Photo required; selected media is not classified as a Raw Photo");
  if (a.Active !== true || a.Do_Not_Use === true) return fail("asset_disabled","Asset is inactive or marked Do Not Use");
  if (a.Classification_Status !== "Classified") return fail("classification_required","Asset classification must be complete");
  if (a.Asset_Status !== "Available") return fail("asset_unavailable","Asset is not available");
  const eligibility = text(a.Raw_Source_Eligibility).toLowerCase();
  if (eligibility === "ineligible" ||
      (requireExplicitEligibility ? eligibility !== "eligible" : Boolean(eligibility && eligibility !== "eligible")))
    return fail("source_ineligible","Raw-source eligibility is not confirmed");
  if (!rights.has(text(a.Rights_Status).toLowerCase())) return fail("rights_unverified","Asset usage rights are not cleared");
  const drive = text(a["Google Drive File ID"]);
  if (!drive) return fail("master_missing","Original Drive master is missing");
  if (typeof rejectReason !== "function") return fail("library_policy_unavailable","Library eligibility policy could not be verified");
  const rejection = rejectReason(asset,{allowLowQuality});
  if (rejection) return fail("library_restricted",String(rejection));
  return {ok:true,id:asset.id,drive,preferred:!rejectReason(asset,{allowLowQuality:false})};
}

// Check an exact, ordered native package. Never silently drop, replace or
// reorder selected masters; any ambiguity is reported for that specific asset.
export function qualifyNativePhotoSelection(ids, assets, profileId, rejectReason, { allowLowQuality = false } = {}) {
  const seen = new Set();
  for (let i=0;i<ids.length;i++) {
    const id=ids[i],asset=assets[i],name=text(asset?.fields?.["Asset Name"]) || id;
    if (asset?.id !== id) return {ok:false,code:"asset_unverified",asset_id:id,reason:name+": asset record could not be verified"};
    const q=qualifyAutomaticIdeaPhoto(asset,profileId,{rejectReason,allowLowQuality,requireExplicitEligibility:false,requireRawRole:true});
    if (!q.ok) return {...q,asset_id:id,reason:name+": "+q.reason};
    if (seen.has(q.drive)) return {ok:false,code:"duplicate_master",asset_id:id,reason:name+": duplicate original Drive master"};
    seen.add(q.drive);
  }
  return {ok:true,verified_count:ids.length};
}
