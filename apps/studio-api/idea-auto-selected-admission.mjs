import { ideaAutoListenContentType, ideaManagePhotoPauseActive, parseIdeaNotedMediaIds } from "./idea-photo-wait.mjs";
import { candidateMediaEligible, candidateRequiresNewMedia } from "./idea-candidate-media.mjs";
import { autonomousItem4Platforms } from "./autonomous-produce.mjs";

// Use the existing automatic photo-format policy and supported Item 4 targets.
export function automaticIdeaRouteDefaults(fields = {}) {
  const configured = String(fields.Production_Content_Type || "").trim();
  const platforms = Array.isArray(fields.Production_Target_Platforms) && fields.Production_Target_Platforms.length
    ? autonomousItem4Platforms(fields.Production_Target_Platforms, {fallback:false})
    : autonomousItem4Platforms(fields.Suggested_Platforms);
  return {
    content_type: configured || ideaAutoListenContentType({suggestedFormats: fields.Suggested_Format}),
    platforms,
  };
}

// Narrow automatic admission: existing-library selection is already committed
// in both exact ordered projections. A watcher suggestion is NOT selection.
// Legacy Explore/new-acquisition and narrated-video intake retain their
// separate acceptance and source-validation contracts.
export function automaticSelectedIdeaAdmission(fields = {}, now = Date.now()) {
  if (fields.Studio_Production_Mode !== "automatic" || fields.Studio_Production_Source !== "idea" ||
      !["Generated","Approved"].includes(fields.Candidate_Status) || !candidateMediaEligible(fields) ||
      fields.Test_Run_ID || fields.Promoted_Content_Record_ID || fields["Content Items"]?.length ||
      fields["Production Requests"]?.length || fields.Production_Request?.length ||
      fields.Studio_Photo_Wait_Status !== "Not Needed" || fields.Studio_Candidate_Manual_Selection !== true ||
      fields.Studio_Selected_VO_Pending || fields.Studio_Selected_VO_Receipt ||
      ideaManagePhotoPauseActive(fields.Production_Config_Notes, now) ||
      candidateRequiresNewMedia(fields) || fields.Asset_Sourcing_Mode === "explore") return null;
  const ids = parseIdeaNotedMediaIds(fields.Production_Config_Notes);
  const matched = fields.Studio_Matched_Media_Assets;
  if (!Array.isArray(matched) || ids.length !== matched.length ||
      ids.some((id,index)=>id!==matched[index] || !/^rec[A-Za-z0-9]{14}$/.test(id)) ||
      new Set(ids).size!==ids.length || ids.length>50) return null;
  const route = automaticIdeaRouteDefaults(fields);
  if (!["Carousel","Photo Set","Feed Post"].includes(route.content_type) || !route.platforms.length) return null;
  const minimum = Math.max(route.content_type==="Feed Post"?1:2,Number(fields.Required_New_Image_Count)||0,
    Number(fields.Production_Carousel_Slide_Count_Min)||0,
    fields.Production_Carousel_Slide_Count_Mode==="Exact"?Number(fields.Production_Carousel_Slide_Count)||0:0);
  if (ids.length<minimum) return null;
  return {...route, ids};
}
