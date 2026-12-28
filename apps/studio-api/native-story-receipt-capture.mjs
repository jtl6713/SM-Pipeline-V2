// Capture an exact successful native Instagram Story publication event.
// An accepted publish response nominates verification; it is NOT itself an
// independently verified receipt. Never create, publish or change a hold here.
import {PRODUCTION_PROFILE_UUIDS} from './fbs4-exact-receipt-3096.mjs';
export const NATIVE_STORY_CAPTURE_LIMIT=64;
const RECORD=/^rec[A-Za-z0-9]{14}$/, ID=/^\d{6,35}$/;
const stamp=v=>Number.isSafeInteger(v)&&v>0;
const text=v=>typeof v==='string'?v.trim():'';
const EVIDENCE=new Set(['instagram_owned_story_edge_exact_id','instagram_owned_story_exact_id_owner']);
export function nativeStoryEvent(record,run,now){
 const f=record?.fields??{},profiles=f.Content_Profile;
 if(!RECORD.test(record?.id??'')||!Array.isArray(profiles)||profiles.length!==1||!PRODUCTION_PROFILE_UUIDS[profiles[0]]||
  f.Platform!=='Instagram'||f.Platform_Output_Type!=='Instagram Story'||f.Test_Run_ID||
  run?.processed!==true||run.first_class_finalized!==true||run.output_record_id!==record.id||run.test_run_id||
  !ID.test(text(run.post_id))||!ID.test(text(run.container_id))||text(run.container_id)!==text(f.IG_Story_Container_ID)||
  !stamp(now))return null;
 return {id:record.id,profileId:profiles[0],platform:'Instagram',source:'native_story_capture',
  remoteId:text(run.post_id),session:text(run.container_id),eventAt:now,nextCheckAt:now,checks:0};
}
export const validNativeStoryEvent=(e,now)=>RECORD.test(e?.id??'')&&!!PRODUCTION_PROFILE_UUIDS[e.profileId]&&e.platform==='Instagram'&&
 e.source==='native_story_capture'&&ID.test(e.remoteId)&&ID.test(e.session)&&stamp(e.eventAt)&&e.eventAt<=now&&
 stamp(e.nextCheckAt)&&Number.isSafeInteger(e.checks)&&e.checks>=0&&e.checks<=1000;
export const sameStoryEvent=(a,b)=>a?.id===b?.id&&a?.profileId===b?.profileId&&a?.remoteId===b?.remoteId&&a?.session===b?.session;
export const storyReceiptKey=(id,remote,session)=>RECORD.test(id)&&ID.test(remote)&&ID.test(session)?
 'studio/state/recovery-4874/native-story-receipts-v1/'+id+'/'+session+'/'+remote+'.json':null;
export function matchesStoryEvent(e,row,identity){
 return !!row&&row.airtable_record_id===e.id&&row.content_profile_id===PRODUCTION_PROFILE_UUIDS[e.profileId]&&
 row.platform==='Instagram'&&row.platform_output_type==='Instagram Story'&&!row.test_run_id&&
 row.output_status==='Published'&&row.publish_status==='Published'&&
 identity?.kind==='instagram_story'&&identity.remoteId===e.remoteId&&identity.session===e.session&&
 row.error_messages?.IG_Story_Post_ID===e.remoteId&&row.error_messages?.Platform_Post_ID===e.remoteId&&
 Number.isFinite(Date.parse(row.published_at))&&Number.isFinite(Date.parse(row.scheduled_post_date));
}
export function capturedReceiptMatches(r,entry,row,identity,now){
 return r?.schema===1&&r.source==='native_story_capture'&&r.id===entry.id&&r.profileId===entry.profileId&&
 r.platform==='Instagram'&&r.disposition==='published'&&r.kind==='instagram_story'&&
 matchesStoryEvent(r,row,identity)&&EVIDENCE.has(r.evidence)&&ID.test(r.accountId)&&
 stamp(r.publishedAt)&&stamp(r.checkedAt)&&r.publishedAt<=r.checkedAt&&r.checkedAt<=now&&
 Date.parse(r.canonicalPublishedAt)===Date.parse(row.published_at)&&r.observedScheduleAt===Date.parse(row.scheduled_post_date)&&
 (entry.dueAt==null||entry.dueAt===r.observedScheduleAt)&&typeof r.permalink==='string'&&
 /^https:\/\/(?:www\.)?instagram\.com\/stories\//.test(r.permalink)&&
 (!row.platform_post_url||row.platform_post_url===r.permalink)&&
 (!row.error_messages?.Manual_Published_URL||row.error_messages.Manual_Published_URL===r.permalink);
}
export async function readCapturedStoryReceipt(bucket,entry,row,identity,now){
 if(identity?.kind!=='instagram_story'||!identity.session)return null;
 const key=storyReceiptKey(entry.id,identity.remoteId,identity.session);
 if(!key)return null;
 try{
  const obj=await bucket.get(key);
  const r=obj?await obj.json():null;
  if(!capturedReceiptMatches(r,entry,row,identity,now))return null;
  return {verified:true,disposition:'published',remoteId:r.remoteId,accountId:r.accountId,permalink:r.permalink,
   publishedAt:r.publishedAt,evidence:r.evidence,capturedProofAt:r.checkedAt};
 }catch{return null;}
}
export function nativeStoryProviderTimeMatches(event,receipt){
 return EVIDENCE.has(receipt?.evidence)&&Number.isFinite(receipt.publishedAt)&&
  receipt.publishedAt>=event.eventAt-15*60000&&receipt.publishedAt<=event.eventAt+5*60000;
}
