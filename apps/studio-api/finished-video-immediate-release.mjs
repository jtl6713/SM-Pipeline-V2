// A completed-video immediate release does not reserve a calendar slot.  The
// caller holds the shared per-output approval lease and supplies the exact
// request/profile/master guard.  The canonical revision CAS fences unrelated
// writes that do not use that lease.
import {buildPresentOutputColumnPatch, mergePresentOutputBagFields} from "./supabase-pipeline-reads.mjs";

const REC=/^rec[A-Za-z0-9]{14}$/;
const has=v=>v!==null&&v!==undefined&&v!==false&&String(v).trim()!=="";
const responsePresent=v=>v!=null&&(typeof v==="object"?Object.keys(v).length>0:!["","null","{}","[]"].includes(String(v).trim()));
const providerKeys=["Platform_Post_ID","Platform_Media_ID","Publish_Locked_By","Publish_Locked_At",
  "IG_Story_Container_ID","IG_Story_Post_ID","Instagram_Reel_Container_ID","FB_Slideshow_Meta_Video_ID",
  "FB_Post_ID","FB_Video_ID","YouTube_Video_ID","YouTube_Upload_Job_ID","TikTok_Draft_Publish_ID","TikTok_Publish_ID",
  "Studio_Publish_Dispatch_At","Studio_Publish_Dispatch_Note"];
export async function commitFinishedVideoImmediate({rest,id,readCurrent,guard,makeFields,now=()=>new Date().toISOString()}) {
  if(!REC.test(id)||typeof rest!=="function"||typeof guard!=="function")throw Error("immediate_release_identity_unverified");
  const base="platform_outputs?airtable_record_id=eq."+encodeURIComponent(id);
  const rows=await rest(base+"&select=*,content_profiles(airtable_record_id),content_items(airtable_record_id)&limit=2");
  const row=Array.isArray(rows)&&rows.length===1?rows[0]:null,bag=row?.error_messages||{};
  if(!row?.id||row.airtable_record_id!==id||!row.updated_at||row.do_not_publish!==false||row.test_run_id||row.publish_hold_reason||
    row.published_at||row.platform_post_url||responsePresent(row.platform_publish_response)||responsePresent(row.platform_publish_response_text)||
    row.scheduled_post_date||row.studio_scheduled_at||row.youtube_scheduled_publish_at||
    providerKeys.some(k=>has(bag[k]))||Number(bag.Publish_Attempt_Count||0)!==0||Number(bag.Studio_Publish_Dispatch_Count||0)!==0||
    (row.publish_next_retry_at&&Date.parse(row.publish_next_retry_at)>Date.now()))throw Error("immediate_release_existing_state_unverified");
  const current=await readCurrent(id);
  if(!current||current.id!==id||!await guard(current)||
    current.fields?.Content_Profile?.length!==1||row.content_profiles?.airtable_record_id!==current.fields.Content_Profile[0]||
    current.fields?.Content_Item?.length!==1||row.content_items?.airtable_record_id!==current.fields.Content_Item[0]||
    row.platform!==current.fields.Platform)throw Error("immediate_release_owner_changed");
  const fields=await makeFields(current), patch=buildPresentOutputColumnPatch({id,fields}).body;
  if(fields.Auto_Publish_Enabled!==true||fields.Review_Status!=="Approved"||fields.Output_Status!=="Approved for Publishing"||
    fields.Publish_Status!=="Ready to Publish"||!Number.isFinite(Date.parse(fields.Scheduled_Post_Date)))throw Error("immediate_release_patch_invalid");
  patch.error_messages=mergePresentOutputBagFields(bag,fields);
  patch.updated_at=now();
  const saved=await rest(base+"&id=eq."+encodeURIComponent(row.id)+"&updated_at=eq."+encodeURIComponent(row.updated_at)+
    "&do_not_publish=eq.false&test_run_id=is.null&published_at=is.null&select=id,airtable_record_id,review_status,output_status,publish_status,auto_publish_enabled,scheduled_post_date",{
      method:"PATCH",body:patch,headers:{Prefer:"return=representation"}});
  const out=Array.isArray(saved)&&saved.length===1?saved[0]:null;
  if(!out||out.id!==row.id||out.airtable_record_id!==id||out.review_status!=="Approved"||out.output_status!=="Approved for Publishing"||
    out.publish_status!=="Ready to Publish"||out.auto_publish_enabled!==true||Date.parse(out.scheduled_post_date)!==Date.parse(fields.Scheduled_Post_Date))
    throw Error("immediate_release_cas_unconfirmed");
  return {id,fields:{...current.fields,...fields}};
}
