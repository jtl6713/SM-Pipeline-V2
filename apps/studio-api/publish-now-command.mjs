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
