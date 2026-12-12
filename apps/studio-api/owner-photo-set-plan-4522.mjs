// An explicit owner Photo Set is a native still package, not the autonomous
// narrated-video default. Keep unrelated automatic and accepted EZ lanes intact.
const PHOTO_TYPES = Object.freeze({Instagram:"Carousel",Facebook:"Multi-Image Post",TikTok:"Multi-Photo",YouTube:"Slideshow Video"});
const SINGLE_TYPES = Object.freeze({Instagram:"Single Image",Facebook:"Single Image",TikTok:"Single Photo"});
export function ownerPhotoSetPlan(contentType, platforms, photoCount, {hasVideo=false}={}) {
  if (String(contentType || "").trim() !== "Photo Set") return null;
  if (hasVideo) throw new Error("Photo Set requires still-photo masters");
  const types = Number(photoCount) <= 1 ? SINGLE_TYPES : PHOTO_TYPES;
  const selected = [...new Set((Array.isArray(platforms) ? platforms : []).map(x=>String(x||"").trim()).filter(Boolean))];
  if (!selected.length || selected.some(p=>!types[p])) throw new Error("Photo Set requires supported selected platforms");
  return {platforms:selected, package:"slides", overrides:{}, extras:[], expected:selected.map(platform=>({platform,output_type:types[platform]}))};
}
export function ownerPhotoSetPlanMatches(items, expected) {
  if (!Array.isArray(items) || items.length !== expected.length) return false;
  const keys = items.map(x=>x.platform+"::"+x.output_type);
  return new Set(keys).size===keys.length && expected.every(x=>keys.includes(x.platform+"::"+x.output_type)) && items.every(x=>!x.companion);
}
export function ownerPhotoSetResumeType(notes, ideaType, requestType, fallback) {
  return /(?:^|\n)origin=prepare-to-review(?:\n|$)/i.test(String(notes||""))
    && String(ideaType||"").trim()==="Photo Set" && ["Photo Set","Carousel"].includes(String(requestType||"").trim())
    ? "Photo Set" : fallback;
}
