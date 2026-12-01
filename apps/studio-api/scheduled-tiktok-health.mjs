// #3466: read-only QA milestone reporting; no publishing authority.
const present=v=>typeof v==="string"&&v.trim()!==""&&v!=="null";
const stamp=v=>present(v)&&Number.isFinite(Date.parse(v));
export function classifyTikTokMilestone(row,now=Date.now()){
 const e=row?.error_messages||{},due=Date.parse(row?.scheduled_post_date);
 if(row?.platform!=="TikTok"||!["TikTok Video","TikTok Slideshow"].includes(row.platform_output_type)||
 row.review_status!=="Approved"||row.output_status!=="Approved for Publishing"||row.test_run_id||
 row.published_at||row.platform_post_url||!Number.isFinite(due)||due>now)return "out_of_scope";
 if(row.publish_status==="Published")return "published_status_unverified";
 const delivered=stamp(e.TikTok_Draft_Delivered_At),email=stamp(e.TikTok_Draft_Email_Sent_At),id=present(e.TikTok_Draft_Publish_ID);
 if(delivered&&id){
   if(email&&Date.parse(e.TikTok_Draft_Email_Sent_At)>=Date.parse(e.TikTok_Draft_Delivered_At))return "manual_publication_pending";
   return "draft_delivered_email_pending";
 }
 if(delivered||email)return "receipt_inconsistent";
 if(row.auto_publish_enabled!==true||row.do_not_publish!==false||row.publish_hold_reason)return "held_or_not_enabled";
 if(id)return "provider_continuation_pending";
 return "overdue_draft_undelivered";
}
export async function readTikTokMilestoneHealth(rest,now=Date.now()){
 const q="platform_outputs?platform=eq.TikTok&platform_output_type=in.(TikTok%20Video,TikTok%20Slideshow)&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&published_at=is.null&platform_post_url=is.null&test_run_id=is.null&scheduled_post_date=lte."+encodeURIComponent(new Date(now).toISOString())+"&select=airtable_record_id,output_number,platform,platform_output_type,review_status,output_status,test_run_id,published_at,platform_post_url,scheduled_post_date,publish_status,auto_publish_enabled,do_not_publish,publish_hold_reason,error_messages&order=scheduled_post_date.asc,airtable_record_id.asc&limit=101";
 const rows=await rest(q);
 if(!Array.isArray(rows)||rows.length>101)return {status:"unavailable"};
 const counts={},attention=[];
 for(const row of rows.slice(0,100)){
   const kind=classifyTikTokMilestone(row,now);
   counts[kind]=(counts[kind]||0)+1;
   if(!["manual_publication_pending","out_of_scope","held_or_not_enabled"].includes(kind))attention.push({output:row.output_number,type:row.platform_output_type,kind});
 }
 return {signature:"QA-TT-MAE-MILESTONES-3466",status:rows.length>100?"bounded_partial":"complete",observed:Math.min(rows.length,100),counts,attention:attention.slice(0,30),attention_truncated:attention.length>30,public_post_authority:false};
}
