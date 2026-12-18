/** #4056: guarded scheduler owns only already-approved, saved Reel finish recovery.
 * No create/upload fallback, generic dispatch stamp, hold release or test publish.
 * The exact runner endpoint independently validates canonical CAS/approval/owner.
 */
export const SAVED_FINISH_HEARTBEAT = "studio/state/fbs3-saved-finish-cron-v1.json";
const MARKER = "QA_FBS3_Saved_Finish_v1";
const columns = "airtable_record_id,output_number,platform,platform_output_type,review_status,output_status,render_status,publish_status,publish_method,auto_publish_enabled,do_not_publish,test_run_id,published_at,platform_post_url,publish_hold_set_at,publish_hold_reason,publish_retry_eligible,publish_next_retry_at,scheduled_post_date,studio_scheduled_at,publish_asset_url,error_messages,updated_at";
const listColumns = columns.replace(",error_messages,", ",error_messages:studio_home_overview_error_messages,");
const base = "platform_outputs?platform=eq.Facebook&platform_output_type=eq.Facebook%20Reel&test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&render_status=eq.Rendered&publish_method=eq.Automated&published_at=is.null&publish_hold_set_at=is.null&error_messages->>FB_Slideshow_Meta_Video_ID=not.is.null";
const millis = value => Date.parse(String(value || ""));
const value = (row, key) => String(row?.error_messages?.[key] || "").trim();
export function savedFinishTick({cron, scheduledMs, nowMs, healthy, disabled}={}) {
  return disabled !== true && healthy === true && cron === "* * * * *" &&
    Number.isFinite(scheduledMs) && Number.isFinite(nowMs) && scheduledMs <= nowMs &&
    nowMs - scheduledMs < 60000 && new Date(scheduledMs).getUTCMinutes() % 5 === 1;
}
export function savedFinishEligible(row, mode, nowMs, outageBlock) {
  if (!["finish","poll"].includes(mode) || !row || !/^rec[A-Za-z0-9]{14}$/.test(row.airtable_record_id || "") ||
      row.platform !== "Facebook" || row.platform_output_type !== "Facebook Reel" ||
      row.review_status !== "Approved" || row.output_status !== "Approved for Publishing" ||
      row.render_status !== "Rendered" || row.publish_method !== "Automated" ||
      row.auto_publish_enabled !== true || row.do_not_publish !== false || row.test_run_id ||
      row.published_at || row.platform_post_url || row.publish_hold_set_at || row.publish_hold_reason ||
      !row.updated_at || !Number.isFinite(nowMs)) return false;
  const bag = row.error_messages || {}, receipt = bag.SM_Factory_Supabase_Approval_Receipt;
  const due = millis(row.scheduled_post_date), retry = millis(row.publish_next_retry_at);
  const id = value(row, "FB_Slideshow_Meta_Video_ID");
  if (!/^\d{6,30}$/.test(id) || ["Platform_Post_ID","Platform_Media_ID"].some(key=>value(row,key)&&value(row,key)!==id) ||
      ["Studio_Render_Review_Hold_Active","Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Studio_Review_Hold_Owner","Studio_Render_Review_Hold_Owner"].some(key=>bag[key]) ||
      !Number.isFinite(due) || due > nowMs || millis(row.studio_scheduled_at)!==due ||
      !Number.isFinite(retry) || retry>nowMs || !receipt || receipt.authority!=="supabase" ||
      receipt.scheduled!==true || receipt.published!==false ||
      receipt.output_record_id!==row.airtable_record_id || String(receipt.output_number)!==String(row.output_number) ||
      millis(receipt.scheduled_for)!==due || !receipt.request_id ||
      !String(row.publish_asset_url || "").startsWith("https://media.chicagoshining.com/publish/")) return false;
  if (mode==="finish") {
    return !outageBlock(due,nowMs) && !bag[MARKER] && value(row,"Publish_Error_Stage")==="FBS3_FINISH" &&
      value(row,"FB_Slideshow_Status")==="Retry Pending" && row.publish_status==="Failed" &&
      row.publish_retry_eligible===true && !value(row,"Publish_Locked_By") &&
      !value(row,"Publish_Locked_At") && !value(row,"Publish_Started_At");
  }
  const marker=bag[MARKER], owner=value(row,"Publish_Locked_By"), lock=millis(bag.Publish_Locked_At);
  return value(row,"Publish_Error_Stage")==="FBS3_FINISH_VERIFY_ONLY" &&
    value(row,"FB_Slideshow_Status")==="Reel Processing" && ["Failed","Publishing"].includes(row.publish_status) &&
    row.publish_retry_eligible===false && marker && ["claimed_no_replay","finish_attempted_no_replay"].includes(marker.state) &&
    marker.video_id===id && !!marker.claim_id &&
    (!owner ? !value(row,"Publish_Locked_At") : owner==="FBS3-SAVED-FINISH" && Number.isFinite(lock) && nowMs-lock>=180000);
}
export async function runSavedFacebookFinishCron({read,pulse,healthy,outageBlock,now=Date.now}={}) {
  if (!healthy()) return {status:"unavailable",reason:"capacity_gate"};
  const results=[];
  for (const mode of ["poll","finish"]) {
    if (!healthy()) return {status:"deferred",results};
    const clock=now();
    const stage=mode==="finish"?"FBS3_FINISH":"FBS3_FINISH_VERIFY_ONLY";
    const status=mode==="finish"?"Retry%20Pending":"Reel%20Processing";
    const query=base+"&error_messages->>Publish_Error_Stage=eq."+stage+
      "&error_messages->>FB_Slideshow_Status=eq."+status+
      "&publish_retry_eligible=eq."+(mode==="finish"?"true":"false")+
      "&publish_next_retry_at=lte."+encodeURIComponent(new Date(clock).toISOString())+
      "&scheduled_post_date=lte."+encodeURIComponent(new Date(clock).toISOString())+
      "&select="+listColumns+"&order=publish_next_retry_at.asc,airtable_record_id.asc&limit=4";
    const rows=await read(query);
    if (!Array.isArray(rows)||rows.length>4) throw Error("saved_finish_census_unavailable");
    const candidate=rows.find(row=>savedFinishEligible(row,mode,clock,outageBlock));
    if (!candidate) {results.push({mode,scanned:rows.length,status:"no_eligible_candidate"});continue;}
    const exact=await read("platform_outputs?airtable_record_id=eq."+candidate.airtable_record_id+"&select="+columns+"&limit=2");
    const current=Array.isArray(exact)&&exact.length===1?exact[0]:null;
    if (!healthy() || !current || current.airtable_record_id!==candidate.airtable_record_id ||
        current.updated_at!==candidate.updated_at || value(current,"FB_Slideshow_Meta_Video_ID")!==value(candidate,"FB_Slideshow_Meta_Video_ID") ||
        !savedFinishEligible(current,mode,now(),outageBlock)) {
      results.push({mode,scanned:rows.length,output_id:candidate.output_number,status:"state_changed"});continue;
    }
    // The only callable endpoint is the exact saved-session stage. No generic
    // publisher dispatch/stamp is performed even on lost HTTP response.
    const response=await pulse(mode,current.airtable_record_id);
    results.push({mode,scanned:rows.length,output_id:current.output_number,
      status:response?.status||"unconfirmed",reason:response?.reason||null});
  }
  return {status:"returned",results};
}
