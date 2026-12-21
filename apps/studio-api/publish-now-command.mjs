// #4612: a user-authenticated reschedule is distinct from the original
// Factory approval. It grants no new creative or provider authorization.
export const PUBLISH_NOW_RECEIPT = "Studio_Publish_Now_Receipt_v2";
const id = value => /^rec[A-Za-z0-9]{14}$/.test(String(value||""));
const ms = value => Date.parse(String(value||""));
export function publishNowReceipt(record,{actor,operationId,profileId,selectedIso,requestedAt}){
  const f=record?.fields||{},a=f.SM_Factory_Supabase_Approval_Receipt;
  if(!id(record?.id)||!id(actor)||!id(profileId)||!Array.isArray(f.Content_Profile)||
    f.Content_Profile.length!==1||f.Content_Profile[0]!==profileId||
    !id(f.Content_Item?.[0])||f.Content_Item.length!==1||
    !f.Platform||!f.Platform_Output_Type||!operationId||!Number.isFinite(ms(selectedIso))||
    !Number.isFinite(ms(requestedAt))||ms(selectedIso)<ms(requestedAt)-1000)
    throw new Error("Publish Now requires exact authenticated output/profile/command identity");
  return {version:2,authority:"supabase",actor_provenance:"authenticated_publish_now",
    actor_record_id:actor,operation_id:operationId,output_record_id:record.id,
    profile_record_id:profileId,content_record_id:f.Content_Item[0],platform:f.Platform,
    output_type:f.Platform_Output_Type,original_approval_request_id:a?.request_id||null,
    original_approval_scheduled_for:a?.scheduled_for||null,
    previous_schedule:f.Scheduled_Post_Date||null,requested_at:requestedAt,scheduled_for:selectedIso};
}
export function explicitPublishNowReceiptAligned(record){
  const f=record?.fields||{},p=f[PUBLISH_NOW_RECEIPT],a=f.SM_Factory_Supabase_Approval_Receipt;
  const due=ms(f.Scheduled_Post_Date),at=ms(p?.requested_at);
  return p?.version===2&&p.authority==="supabase"&&p.actor_provenance==="authenticated_publish_now"&&
    id(p.actor_record_id)&&id(record?.id)&&p.output_record_id===record.id&&
    Array.isArray(f.Content_Profile)&&f.Content_Profile.length===1&&id(p.profile_record_id)&&
    f.Content_Profile[0]===p.profile_record_id&&Array.isArray(f.Content_Item)&&f.Content_Item.length===1&&
    id(p.content_record_id)&&f.Content_Item[0]===p.content_record_id&&
    p.platform===f.Platform&&p.output_type===f.Platform_Output_Type&&
    typeof p.operation_id==="string"&&p.operation_id.startsWith("publish-now-v2:"+record.id+":")&&
    Number.isFinite(due)&&due===ms(p.scheduled_for)&&due===ms(f.Studio_Scheduled_At)&&
    Number.isFinite(at)&&at<=due&&due-at<=120000&&
    p.original_approval_request_id===(a?.request_id||null)&&
    p.original_approval_scheduled_for===(a?.scheduled_for||null);
}
export function explicitPublishNowApprovalAligned(record){
  const f=record?.fields||{},a=f.SM_Factory_Supabase_Approval_Receipt;
  return explicitPublishNowReceiptAligned(record)&&a?.authority==="supabase"&&
    a.actor_provenance==="authenticated_factory_submission"&&id(a.approval_actor_record_id)&&
    a.output_record_id===record.id&&a.profile_record_id===f.Content_Profile[0]&&
    a.scheduled===true&&a.published===false&&!!a.request_id&&
    Number.isFinite(ms(a.approved_at))&&ms(a.approved_at)<=ms(f.Scheduled_Post_Date);
}

function sameClock(a,b) {
  if(!a&&!b)return true;
  return Number.isFinite(ms(a))&&ms(a)===ms(b);
}
const present=v=>v!==null&&v!==undefined&&v!==false&&String(v).trim()!=="";
const responsePresent=v=>v!=null&&(typeof v==="object"?Object.keys(v).length>0:!["","null","{}","[]"].includes(String(v).trim()));
// Only the authorized schedule route calls this CAS. The durable reservation
// remains the transaction authority; this is its exact canonical write callback.
// A 204 / zero-row PATCH must never be treated as a successful immediate command.
export async function commitCanonicalPublishNowPatch(rest,recordId,fields,{signal}={}){
  const p=fields?.[PUBLISH_NOW_RECEIPT];
  if(!id(recordId)||p?.output_record_id!==recordId||p?.authority!=="supabase"||
      p.actor_provenance!=="authenticated_publish_now"||!id(p.actor_record_id)||
      !sameClock(fields.Scheduled_Post_Date,p.scheduled_for)||!sameClock(fields.Studio_Scheduled_At,p.scheduled_for))
    throw new Error("Publish Now canonical write lacks an exact authorized command");
  const path="platform_outputs?airtable_record_id=eq."+encodeURIComponent(recordId);
  const select="id,airtable_record_id,platform,platform_output_type,review_status,output_status,publish_status,do_not_publish,auto_publish_enabled,publish_hold_reason,test_run_id,scheduled_post_date,studio_scheduled_at,published_at,platform_post_url,platform_publish_response,publish_next_retry_at,error_messages,updated_at,content_profiles(airtable_record_id),content_items(airtable_record_id)";
  for(let attempt=0;attempt<3;attempt++){
    const rows=await rest(path+"&select="+select+"&limit=2",{signal});
    const row=Array.isArray(rows)&&rows.length===1?rows[0]:null;
    const bag=row?.error_messages||{},approval=bag.SM_Factory_Supabase_Approval_Receipt;
    if(!row?.id||row.airtable_record_id!==recordId||!row.updated_at||
      row.platform!==p.platform||row.platform_output_type!==p.output_type||
      row.content_profiles?.airtable_record_id!==p.profile_record_id||
      row.content_items?.airtable_record_id!==p.content_record_id||
      row.do_not_publish!==false||row.test_run_id||row.publish_hold_reason||
      row.review_status!=="Approved"||row.output_status!=="Approved for Publishing"||
      !["Ready to Schedule","Ready to Publish","Failed"].includes(row.publish_status)||
      row.published_at||row.platform_post_url||responsePresent(row.platform_publish_response)||
      present(bag.Platform_Post_ID)||present(bag.Platform_Media_ID)||present(bag.Publish_Locked_By)||
      present(bag.Publish_Locked_At)||present(bag.IG_Story_Container_ID)||present(bag.IG_Story_Post_ID)||
      present(bag.Instagram_Reel_Container_ID)||present(bag.FB_Slideshow_Meta_Video_ID)||
      present(bag.FB_Post_ID)||present(bag.FB_Video_ID)||present(bag.IG_Carousel_Parent_Container_ID)||
      present(bag.IG_Carousel_Published_Media_ID)||present(bag.YouTube_Video_ID)||
      present(bag.YouTube_Upload_Job_ID)||present(bag.TikTok_Draft_Publish_ID)||
      Number(bag.Publish_Attempt_Count||0)!==0||Number(bag.Studio_Publish_Dispatch_Count||0)!==0||
      present(bag.Studio_Publish_Dispatch_At)||present(bag.Studio_Publish_Dispatch_Note)||
      (Number.isFinite(ms(row.publish_next_retry_at))&&ms(row.publish_next_retry_at)>Date.now())||
      (approval?.request_id||null)!==p.original_approval_request_id||
      (approval?.scheduled_for||null)!==p.original_approval_scheduled_for||
      !sameClock(row.scheduled_post_date,p.previous_schedule))
      throw Object.assign(new Error("Publish Now canonical state changed or prior provider evidence requires reconciliation"),{status:409});
    const merged={...bag,[PUBLISH_NOW_RECEIPT]:p};
    if(Object.hasOwn(fields,"YouTube_Privacy_Status"))merged.YouTube_Privacy_Status=fields.YouTube_Privacy_Status;
    const patch={scheduled_post_date:p.scheduled_for,studio_scheduled_at:p.scheduled_for,
      publish_status:"Ready to Publish",error_messages:merged,updated_at:new Date().toISOString()};
    if(Object.hasOwn(fields,"YouTube_Scheduled_Publish_At"))patch.youtube_scheduled_publish_at=fields.YouTube_Scheduled_Publish_At;
    if(Object.hasOwn(fields,"TikTok_Draft_Status"))patch.tiktok_draft_status=fields.TikTok_Draft_Status;
    const committed=await rest(path+"&id=eq."+encodeURIComponent(row.id)+"&updated_at=eq."+encodeURIComponent(row.updated_at)+
      "&do_not_publish=eq.false&test_run_id=is.null&published_at=is.null&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&select=id,airtable_record_id,scheduled_post_date,studio_scheduled_at,error_messages",{
      method:"PATCH",body:patch,signal,headers:{Prefer:"return=representation"}});
    if(Array.isArray(committed)&&committed.length===0)continue;
    const saved=Array.isArray(committed)&&committed.length===1?committed[0]:null;
    if(!saved||saved.id!==row.id||saved.airtable_record_id!==recordId||
      !sameClock(saved.scheduled_post_date,p.scheduled_for)||!sameClock(saved.studio_scheduled_at,p.scheduled_for)||
      saved.error_messages?.[PUBLISH_NOW_RECEIPT]?.operation_id!==p.operation_id)
      throw new Error("Publish Now canonical CAS readback could not verify both clocks and command receipt");
    return {id:recordId,fields};
  }
  throw Object.assign(new Error("Publish Now canonical output changed during the bounded write; no commit verified"),{status:409});
}
