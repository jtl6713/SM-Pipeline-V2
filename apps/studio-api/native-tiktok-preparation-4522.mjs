// #4522: Technical preparation only. Never manufacture an approval receipt,
// schedule, provider claim or byte verification. Both manifests must describe
// the exact same distinct ordered portrait source set.
const rec = /^rec[A-Za-z0-9]{14}$/;
const drive = /^[A-Za-z0-9_-]{15,}$/;
const media = /^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.jpe?g$/i;
function parse(value) {
  try { return typeof value === "string" ? JSON.parse(value) : value; }
  catch { return null; }
}
const tuple = clip => [
  Number(clip?.order),
  String(clip?.media_asset_record_id || clip?.mediaAssetRecordId || ""),
  String(clip?.google_drive_file_id || clip?.googleDriveFileId || ""),
  String(clip?.url || clip?.src || ""),
];
export function nativeTikTokPreparationFields(sourcePackage) {
  const count = Number(sourcePackage?.clip_count);
  const selected = parse(sourcePackage?.selected_assets_json);
  const rendered = parse(sourcePackage?.render_clip_list_json);
  if (sourcePackage?.status !== "Ready" || sourcePackage?.ratio !== "9:16"
      || selected?.aspect_ratio !== "9:16" || !Number.isInteger(count)
      || count < 1 || count > 34 || !Array.isArray(selected?.selected_clips)
      || !Array.isArray(rendered) || !Array.isArray(sourcePackage.clips)
      || selected.selected_clips.length !== count || rendered.length !== count
      || sourcePackage.clips.length !== count) return null;
  const tuples = selected.selected_clips.map(tuple);
  if (JSON.stringify(tuples) !== JSON.stringify(rendered.map(tuple))
      || JSON.stringify(tuples) !== JSON.stringify(sourcePackage.clips.map(tuple))
      || tuples.some((t,i) => t[0] !== i+1 || !rec.test(t[1]) || !drive.test(t[2])
        || !media.test(t[3]) || t[3].includes(".."))
      || [1,2,3].some(k => new Set(tuples.map(t => t[k])).size !== count)) return null;
  const type = count === 1 ? "Single Photo" : "Photo Carousel";
  return { Image_Output_Selected: true, Asset_Aspect_Family: "9:16",
    Image_Count: count, TikTok_Draft_Type: type, Image_Output_Type: type,
    Image_Publish_Mode: "TikTok Draft", Review_Status: "Pending Review",
    Publish_Status: "Not Ready", Auto_Publish_Enabled: false };
}
