// Versioned selected-photo production is a prepare-to-review operation.
// Plan times are suggestions until the human's final Factory approval.
export function selectedPhotoReviewFanout(notes,requestStatus) {
 const lines=String(notes||"").split(/\r?\n/).map(line=>line.trim());
 const revisions=lines.filter(line=>line.startsWith("[selected-vo-revision.1]"));
 return ["Ready","Submitted"].includes(requestStatus)
   && lines.includes("origin=prepare-to-review")
   && revisions.length===1
   && /^\[selected-vo-revision\.1\] [0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(revisions[0]);
}
// Historical fanout copied Submitted_At into production_approved_at before
// the destination even existed. This is a submission marker, not Factory approval.
// Recognize only the exact versioned still-Submitted request with no real
// approval, review, dispatch, provider or artifact evidence.
export function legacySubmissionSeedStamp(row,request) {
 const bag=row?.error_messages||{},state=request?.publish_status||{};
 const submitted=Date.parse(state.Submitted_At||"");
 const stamped=Date.parse(row?.production_approved_at||"");
 const created=Date.parse(row?.created_at||"");
 return request?.request_status==="Submitted"
   && selectedPhotoReviewFanout(request.production_notes,request.request_status)
   && state.Active===true && !state.Test_Run_ID && !state.Approved_At && !state.Production_Approved_At
   && Number.isFinite(submitted)&&stamped===submitted&&created>stamped
   && !row.review_status && row.auto_publish_enabled!==true
   && !row.studio_scheduled_at && !row.youtube_scheduled_publish_at
   && !row.platform_publish_response && !row.platform_publish_response_text
   && !Object.keys(bag).some(key=>/approval|review_decision|approved_by/i.test(key) && bag[key])
   && safeUnapprovedSeed({...row,production_approved_at:null});
}
export function safeUnapprovedSeed(row) {
 const bag=row?.error_messages||{};
 return row?.output_status==="In Production"
   && ["","pending review"].includes(String(row.review_status||"").toLowerCase())
   && ["","Not Ready","Ready to Publish","Draft","Not Scheduled","Pending"].includes(String(row.publish_status||""))
   && !row.production_approved_at && !row.published_at && !row.platform_post_url
   && row.auto_publish_enabled!==true && !row.publish_hold_reason && row.do_not_publish!==true
   && !row.final_file_url && !row.publish_asset_url && !row.studio_preview_url
   && !row.remotion_job_id && !row.test_run_id
   && (!row.render_status || (row.studio_output_type==="Story" && row.render_status==="Ready for Render"))
   && !bag.Studio_Selected_Photo_Render_Claim && !bag.Studio_Selected_Photo_R5_Artifact_Reservation
   && ["Final_File_ID","Platform_Post_ID","Platform_Media_ID","Publish_Started_At",
       "Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Locked_At",
       "YouTube_Video_ID","TikTok_Draft_Publish_ID","Instagram_Reel_Container_ID",
       "IG_Story_Container_ID","IG_Story_Post_ID","FB_Slideshow_Meta_Video_ID"]
       .every(key=>!bag[key])
   && ["Publish_Attempt_Count","Studio_Publish_Dispatch_Count"].every(key=>!Number(bag[key]||0));
}
export function reviewSeedFields() {
 return {Review_Status:"Pending Review",Publish_Status:"Not Ready",Auto_Publish_Enabled:false};
}
