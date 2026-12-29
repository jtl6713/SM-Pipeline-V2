// Capture an exact successful native Instagram or Facebook Story publication event.
// An accepted publish response nominates verification; it is NOT itself an
// independently verified receipt. Never create, publish or change a hold here.
import {PRODUCTION_PROFILE_UUIDS} from './fbs4-exact-receipt-3096.mjs';
export const NATIVE_STORY_CAPTURE_LIMIT=64;
const RECORD=/^rec[A-Za-z0-9]{14}$/, ID=/^\d{6,35}$/;
const stamp=v=>Number.isSafeInteger(v)&&v>0;
const text=v=>typeof v==='string'?v.trim():'';
const IG_EVIDENCE=new Set(['instagram_owned_story_edge_exact_id','instagram_owned_story_exact_id_owner']);
const FB_EVIDENCE='facebook_owned_story_edge_exact_media_id';
const validEvidence=(platform,evidence)=>platform==='Instagram'?IG_EVIDENCE.has(evidence):platform==='Facebook'&&evidence===FB_EVIDENCE;
const validStoryUrl=(platform,url)=>platform==='Instagram'?typeof url==='string'&&/^https:\/\/(?:www\.)?instagram\.com\/stories\//.test(url):
 platform==='Facebook'&&(url===null||typeof url==='string'&&/^https:\/\/(?:www\.)?facebook\.com\//i.test(url));
const FB_ID=/^\d{6,30}$/;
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
/** Only the already-successful native fresh finish nominates a candidate.
 * The exact authenticated Page GET is reusable only when that call's
 * staged owner check succeeded; otherwise the existing verifier owns it.
 */
export function nativeFacebookStoryEvent(record,{postId,mediaId,pageId,providerResult,ownerVerified=false}={},now){
 const f=record?.fields??{},profiles=f.Content_Profile;
 if(!RECORD.test(record?.id??'')||!Array.isArray(profiles)||profiles.length!==1||!PRODUCTION_PROFILE_UUIDS[profiles[0]]||
  f.Platform!=='Facebook'||f.Platform_Output_Type!=='Facebook Story'||f.Test_Run_ID||
  f.Platform_Media_ID||f.Platform_Post_ID||!FB_ID.test(text(postId))||!FB_ID.test(text(mediaId))||
  text(postId)===text(mediaId)||!FB_ID.test(text(pageId))||!stamp(now))return null;
 const event={id:record.id,profileId:profiles[0],platform:'Facebook',source:'native_story_capture',
  remoteId:text(postId),session:text(mediaId),accountId:text(pageId),eventAt:now,nextCheckAt:now,checks:0};
 const hit=providerResult?.evidence, at=Date.parse(hit?.published_at);
 if(ownerVerified===true&&providerResult?.verdict==='verified_published'&&hit?.source==='meta_page_stories_exact_media_id'&&
  hit.media_id===event.session&&hit.post_id===event.remoteId&&['PUBLISHED','ARCHIVED'].includes(hit.remote_status)&&
  validStoryUrl('Facebook',hit.url)&&Number.isFinite(at)&&at<=now&&at>=now-15*60000){
  event.providerProof={remoteId:event.remoteId,accountId:event.accountId,permalink:hit.url,publishedAt:at,evidence:FB_EVIDENCE};
 }
 return event;
}
const validFacebookProof=e=>e.providerProof===undefined||(e.providerProof&&e.platform==='Facebook'&&
 e.providerProof.remoteId===e.remoteId&&e.providerProof.accountId===e.accountId&&
 validStoryUrl('Facebook',e.providerProof.permalink)&&e.providerProof.evidence===FB_EVIDENCE&&
 stamp(e.providerProof.publishedAt)&&e.providerProof.publishedAt<=e.eventAt&&e.providerProof.publishedAt>=e.eventAt-15*60000);
export const validNativeStoryEvent=(e,now)=>RECORD.test(e?.id??'')&&!!PRODUCTION_PROFILE_UUIDS[e.profileId]&&
 ['Instagram','Facebook'].includes(e.platform)&&e.source==='native_story_capture'&&ID.test(e.remoteId)&&ID.test(e.session)&&
 (e.platform==='Instagram'||(FB_ID.test(e.remoteId)&&FB_ID.test(e.session)&&e.remoteId!==e.session&&FB_ID.test(e.accountId)))&&
 stamp(e.eventAt)&&e.eventAt<=now&&stamp(e.nextCheckAt)&&Number.isSafeInteger(e.checks)&&e.checks>=0&&e.checks<=1000&&validFacebookProof(e);
export function nativeStoryImmediateReceipt(event,now){
 if(!validNativeStoryEvent(event,now)||!event.providerProof)return null;
 return {verified:true,disposition:'published',...event.providerProof};
}
export const sameStoryEvent=(a,b)=>a?.id===b?.id&&a?.profileId===b?.profileId&&a?.platform===b?.platform&&a?.remoteId===b?.remoteId&&a?.session===b?.session;
export const storyReceiptKey=(id,remote,session)=>RECORD.test(id)&&ID.test(remote)&&ID.test(session)?
 'studio/state/recovery-4874/native-story-receipts-v1/'+id+'/'+session+'/'+remote+'.json':null;
export function matchesStoryEvent(e,row,identity){
 if(!row||row.airtable_record_id!==e.id||row.content_profile_id!==PRODUCTION_PROFILE_UUIDS[e.profileId]||
 row.platform!==e.platform||row.platform_output_type!==e.platform+' Story'||row.test_run_id||
 row.output_status!=='Published'||row.publish_status!=='Published'||
 identity?.remoteId!==e.remoteId||identity.session!==e.session||
 row.error_messages?.Platform_Post_ID!==e.remoteId||
 !Number.isFinite(Date.parse(row.published_at))||!Number.isFinite(Date.parse(row.scheduled_post_date)))return false;
 return e.platform==='Instagram'?identity.kind==='instagram_story'&&row.error_messages?.IG_Story_Post_ID===e.remoteId:
 e.platform==='Facebook'&&identity.kind==='facebook_story'&&e.remoteId!==e.session&&row.error_messages?.Platform_Media_ID===e.session;
}
export function capturedReceiptMatches(r,entry,row,identity,now){
 return r?.schema===1&&r.source==='native_story_capture'&&r.id===entry.id&&r.profileId===entry.profileId&&
 r.platform===entry.platform&&r.disposition==='published'&&r.kind===identity.kind&&
 matchesStoryEvent(r,row,identity)&&validEvidence(r.platform,r.evidence)&&ID.test(r.accountId)&&
 (!entry.accountId||entry.accountId===r.accountId)&&stamp(r.publishedAt)&&stamp(r.checkedAt)&&r.publishedAt<=r.checkedAt&&r.checkedAt<=now&&
 Date.parse(r.canonicalPublishedAt)===Date.parse(row.published_at)&&r.observedScheduleAt===Date.parse(row.scheduled_post_date)&&
 (entry.dueAt==null||entry.dueAt===r.observedScheduleAt)&&validStoryUrl(r.platform,r.permalink)&&
 (!row.platform_post_url||row.platform_post_url===r.permalink)&&
 (!row.error_messages?.Manual_Published_URL||row.error_messages.Manual_Published_URL===r.permalink);
}
export async function readCapturedStoryReceipt(bucket,entry,row,identity,now){
 if(!['instagram_story','facebook_story'].includes(identity?.kind)||!identity.session||!identity.remoteId)return null;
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
 return validEvidence(event.platform,receipt?.evidence)&&(!event.accountId||event.accountId===receipt.accountId)&&Number.isFinite(receipt.publishedAt)&&
  receipt.publishedAt>=event.eventAt-15*60000&&receipt.publishedAt<=event.eventAt+5*60000;
}
