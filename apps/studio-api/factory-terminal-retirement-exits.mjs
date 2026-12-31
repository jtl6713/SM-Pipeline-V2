import {verifyFacebookStoryOwnerRetirement,verifyPublicationOwnerRetirement} from "./factory-facebook-story-retirement-proof.mjs";
// #4874: distinguish exact, already-recorded owner retirements from actionable
// Factory diagnostics. No lifecycle mutation or provider read. Do not infer
// retirement from Skipped/Do_Not_Publish alone, or from a sibling's status.
export const FACTORY_TERMINAL_RETIREMENT = Symbol("verified-factory-terminal-retirement");
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REC=/^rec[A-Za-z0-9]{14}$/;
const SHA=/^[a-f0-9]{64}$/i;
const REMOTE=/^\d{6,35}$/;
const absent=v=>v==null||v==="";
const timestamp=v=>typeof v==="string"?Date.parse(v):NaN;
// Preserve PostgreSQL's microsecond revision rather than rounding a new
// revision into the same JavaScript millisecond.
const frac=v=>{const m=typeof v==="string"?/[T ]\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?(?:Z|\+00(?::00)?)$/.exec(v):null;return m?(m[1]||"").padEnd(6,"0"):null;};
const sameTime=(a,b,now)=>Number.isFinite(timestamp(a))&&timestamp(a)>0&&timestamp(a)<=now&&timestamp(a)===timestamp(b)&&frac(a)!==null&&frac(a)===frac(b);

export function verifyFactoryTerminalRetirement(row, now=Date.now()) {
  const ownerStory=verifyFacebookStoryOwnerRetirement(row,now);
  if(ownerStory)return ownerStory;
  if(verifyPublicationOwnerRetirement(row,now))return {kind:"owner_retired_facebook_story",number:row.output_number};
  const b=row?.error_messages;
  if(!b||typeof b!=="object"||Array.isArray(b)||!UUID.test(row.id||"")||
     !UUID.test(row.content_item_id||"")||!UUID.test(row.content_profile_id||"")||
     !REC.test(row.airtable_record_id||"")||!Number.isSafeInteger(row.output_number)||row.output_number<1||
     row.platform!=="Instagram"||row.platform_output_type!=="Instagram Carousel"||
     row.output_status!=="Skipped"||row.publish_status!=="Not Ready"||
     row.render_status!=="Native Photo Route"||row.do_not_publish!==true||
     row.auto_publish_enabled!==false||row.publish_retry_eligible!==false||row.test_run_id!==null||
     !["scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url",
       "publish_hold_reason","publish_hold_source"].every(k=>Object.hasOwn(row,k)&&absent(row[k]))||
     ["Publish_Locked_By","Platform_Post_ID","Platform_Post_URL","Manual_Published_URL","Platform_Media_ID","Published_At",
       "IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID","IG_Child_Container_ID",
       "Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At"].some(k=>!absent(b[k])&&b[k]!==false))
    return null;
  const r=b.Studio_Factory_Exact_Retirement_2959,d=b.SM_4630_Owner_Duplicate_Disposition_v1;
  if(r&&d)return null;
  const sameIdentity=x=>x?.output_id===row.id&&x.output_number===row.output_number&&
    x.content_item_id===row.content_item_id&&sameTime(x.at,row.updated_at,now)&&x.publishing_authorized===false;
  if(r&&row.review_status==="Skipped"&&r.schema==="studio.factory-exact-retirement.1"&&
     r.reason==="owner_retired_unresolved_instagram_history_fresh_replacement_4630"&&sameIdentity(r)&&
     r.record_id===row.airtable_record_id&&r.profile_id===row.content_profile_id&&r.previous_hold===true&&
     r.previous_status==="Ready for Review"&&r.previous_review_status==="Review Sent"&&
     Number.isFinite(timestamp(r.previous_updated_at))&&timestamp(r.previous_updated_at)<timestamp(r.at))
    return {kind:"owner_retired_historical_replacement",number:row.output_number};
  const proof=d?.fresh_ordered_proof, c=Array.isArray(d?.published_counterparts)&&d.published_counterparts.length===1?d.published_counterparts[0]:null;
  if(d&&row.review_status===null&&d.schema==="studio.owner-exact-duplicate-disposition.1"&&
     d.action==="retired_exact_ordered_image_set_duplicate_not_published"&&sameIdentity(d)&&
     d.content_profile_id===row.content_profile_id&&d.platform===row.platform&&d.platform_output_type===row.platform_output_type&&
     d.owner_authorized===true&&typeof d.owner_decision==="string"&&d.owner_decision.length>0&&
     d.provider_writes===0&&d.approval_writes===0&&d.schedule_writes===0&&d.original_hold_preserved===true&&
     d.original_history_preserved===true&&d.historical_provider_nonpublication_proved===false&&
     SHA.test(d.caption_sha256||"")&&Number.isFinite(timestamp(d.prior_revision))&&timestamp(d.prior_revision)<timestamp(d.at)&&
     proof?.current_owner_verified===true&&REMOTE.test(proof.provider_id||"")&&
     Number.isSafeInteger(proof.ordered_count)&&proof.ordered_count>=2&&proof.ordered_count<=10&&
     proof.all_source_sha_distinct_count===proof.ordered_count&&Number.isSafeInteger(proof.source_rows)&&proof.source_rows>=proof.ordered_count&&
     Array.isArray(d.slide_ids)&&d.slide_ids.length===proof.source_rows&&new Set(d.slide_ids).size===d.slide_ids.length&&d.slide_ids.every(x=>UUID.test(x))&&
     c&&c.output_id===d.counterpart_output_id&&c.output_id!==row.id&&UUID.test(c.output_id||"")&&
     c.output_number===d.counterpart_output_number&&Number.isSafeInteger(c.output_number)&&c.output_number>0&&c.output_number!==row.output_number&&
     c.provider_post_id===proof.provider_id&&c.platform_post_url===proof.current_permalink&&
     /^https:\/\/www\.instagram\.com\/p\/[A-Za-z0-9_-]+\/$/.test(c.platform_post_url||"")&&
     Number.isFinite(timestamp(c.published_at))&&timestamp(c.published_at)<=timestamp(d.at))
    return {kind:"owner_retired_ordered_duplicate",number:row.output_number};
  return null;
}
export function excludeVerifiedFactoryRetirements(rows){
  const exits=[], remaining=[];
  for(const row of rows){
    const proof=row[FACTORY_TERMINAL_RETIREMENT];
    if(proof)exits.push(proof);else remaining.push(row);
  }
  return {rows:remaining,exits:exits.sort((a,b)=>a.number-b.number)};
}
