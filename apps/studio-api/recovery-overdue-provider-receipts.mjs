// #4874 read-only provider evidence for overdue outputs. Reuses the existing
// authenticated verifiers; adds only the three lanes that had none: Instagram
// Story, Facebook Page post and TikTok inbox status. Nothing here can create,
// upload, publish, delete or reschedule. Tokens never leave this module.
import {verifyAuthenticatedInstagramReceipt,verifyAuthenticatedYouTubeReceipt} from './exception-recovery-authenticated-receipt.mjs';
import {verifyFacebookStoryByMediaId} from './facebook-story-remote-verification.mjs';
import {verifyOwnedFacebookReel} from './fbs4-exact-receipt-3096.mjs';
import {verifiedRecoveryChannelId} from './exception-recovery-profile-chain.mjs';
const text=v=>String(v??'').trim();
const digits=v=>/^\d{6,35}$/.test(text(v));
const ms=v=>Date.parse(text(v));
const deny=evidence=>({verified:false,evidence});
const graphVersion=v=>/^v\d{1,2}\.\d$/.test(text(v))?text(v):'v26.0';
// Same fingerprint the TikTok Workers and the Runner client already use.
const TIKTOK_SECRET_SHA256='206163e803094104e8de49871a138636b2978653a9935feea94f85e2454d666e';
async function graph(fetcher,version,path,token,params){
 const url=new URL('https://graph.facebook.com/'+version+'/'+path);
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
 const res=await fetcher(url.href,{method:'GET',redirect:'manual',signal:AbortSignal.timeout(7000),
  headers:{Authorization:'Bearer '+token,Accept:'application/json'}});
 if(res?.ok!==true)throw Error('provider_get_failed');
 const data=await res.json();
 if(!data||typeof data!=='object'||data.error)throw Error('provider_shape_invalid');
 return data;
}
const providerUrl=(value,hosts)=>{
 try{const u=new URL(text(value));return u.protocol==='https:'&&hosts.includes(u.hostname)&&!u.username&&!u.password&&!u.port&&u.pathname!=='/'?u.href:null;}catch{return null;}
};

/** Live Story edge first; the exact media node with a matching owner after the
 * 24 hour window. An upload container is never accepted as a Story. */
export async function verifyInstagramStory({id,account,token,version,fetcher=fetch,now=Date.now}){
 if(!digits(id)||!digits(account)||!token)return deny('instagram_story_identity_or_settings_missing');
 const v=graphVersion(version),fields='id,media_product_type,permalink,timestamp';
 const accept=(media,evidence)=>{
  const at=ms(media.timestamp),permalink=providerUrl(media.permalink,['instagram.com','www.instagram.com']);
  if(media.media_product_type!=='STORY'||!permalink||!Number.isFinite(at)||at>now())return deny('instagram_story_publication_fields_unverified');
  return {verified:true,disposition:'published',remoteId:text(id),accountId:text(account),permalink,publishedAt:at,evidence};
 };
 try{
  const edge=await graph(fetcher,v,account+'/stories',token,{fields,limit:'100'});
  if(!Array.isArray(edge.data))return deny('instagram_story_edge_invalid');
  const hits=edge.data.filter(x=>text(x?.id)===text(id));
  if(hits.length>1)return deny('instagram_story_membership_ambiguous');
  if(hits.length===1)return accept(hits[0],'instagram_owned_story_edge_exact_id');
  const media=await graph(fetcher,v,text(id),token,{fields:fields+',owner'});
  if(text(media.id)!==text(id)||text(media.owner?.id)!==text(account))return deny('instagram_story_owner_unverified');
  return accept(media,'instagram_owned_story_exact_id_owner');
 }catch{return deny('instagram_story_provider_unavailable');}
}

export async function verifyFacebookPagePost({id,page,token,version,fetcher=fetch,now=Date.now}){
 if(!/^\d{6,30}_\d{6,30}$/.test(text(id))||!digits(page)||!token)return deny('facebook_post_identity_or_settings_missing');
 if(!text(id).startsWith(text(page)+'_'))return deny('facebook_post_page_mismatch');
 try{
  const post=await graph(fetcher,graphVersion(version),text(id),token,{fields:'id,from,is_published,created_time,permalink_url'});
  const at=ms(post.created_time),permalink=providerUrl(post.permalink_url,['facebook.com','www.facebook.com']);
  if(text(post.id)!==text(id)||text(post.from?.id)!==text(page))return deny('facebook_post_owner_unverified');
  if(post.is_published!==true)return deny('facebook_post_not_published');
  if(!permalink||!Number.isFinite(at)||at>now())return deny('facebook_post_publication_fields_unverified');
  return {verified:true,disposition:'published',remoteId:text(id),accountId:text(page),permalink,publishedAt:at,evidence:'facebook_owned_page_exact_post_published'};
 }catch{return deny('facebook_post_provider_unavailable');}
}

/** TikTok stops at the inbox: the owner publishes by hand (#3466). Inbox
 * delivery is recorded as delivery, never as publication. The route is a
 * status read although its transport is POST. */
export async function verifyTikTokDraft({id,base,secrets,fetcher=fetch}){
 if(!/^[A-Za-z0-9._~-]{6,200}$/.test(text(id)))return deny('tiktok_publish_id_invalid');
 let url;
 try{url=new URL(text(base));if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error();}
 catch{return deny('tiktok_worker_url_unverified');}
 const options=[...new Set((secrets??[]).map(text).filter(Boolean))];
 let secret=options[0];
 for(const candidate of options){
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(candidate)))].map(b=>b.toString(16).padStart(2,'0')).join('');
  if(hash===TIKTOK_SECRET_SHA256){secret=candidate;break;}
 }
 if(!secret)return deny('tiktok_worker_auth_missing');
 try{
  const res=await fetcher(url.href.replace(/\/+$/,'')+'/tiktok/draft/status',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(7000),
   headers:{'X-Pipeline-Secret':secret,'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({publish_id:text(id)})});
  if(res?.ok!==true)return deny('tiktok_status_read_rejected');
  const data=await res.json();
  if(data?.ok!==true||text(data.publish_id)!==text(id))return deny('tiktok_publish_id_mismatch');
  const posts=Array.isArray(data.publicly_available_post_ids)?data.publicly_available_post_ids.map(text).filter(Boolean):[];
  if(data.status==='PUBLISH_COMPLETE'&&posts.length===1)
   return {verified:true,disposition:'published',remoteId:text(id),postId:posts[0],evidence:'tiktok_exact_publish_id_public_post'};
  if(['SEND_TO_USER_INBOX','PUBLISH_COMPLETE'].includes(data.status))
   return {verified:true,disposition:'delivered_to_inbox',remoteId:text(id),evidence:'tiktok_exact_publish_id_inbox_delivery'};
  return deny('tiktok_not_delivered');
 }catch{return deny('tiktok_provider_unavailable');}
}

const META=['META_GRAPH_API_ACCESS_TOKEN','META_GRAPH_API_VERSION','INSTAGRAM_BUSINESS_ACCOUNT_ID'];
const PAGE=['FACEBOOK_PAGE_ID','FACEBOOK_PAGE_ACCESS_TOKEN','FACEBOOK_GRAPH_API_VERSION'];
const SETTINGS=Object.freeze({
 instagram_story:META,instagram_media:META,facebook_story:PAGE,facebook_reel:PAGE,facebook_post:PAGE,
 youtube_video:['YOUTUBE_UPLOAD_SERVICE_URL','YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET','YOUTUBE_CHANNEL_ID'],
 tiktok_draft:['TIKTOK_WORKER_BASE_URL','TIKTOK_PIPELINE_SECRET','R2_UPLOAD_WORKER_SECRET'],
});
/** Resolve the owning profile's own destination, then verify exactly one
 * provider identity. A profile field that disagrees with its setting denies. */
export function makeOverdueProviderVerifier({readProfile,readSettings,fallbackSecret=async()=>'',fetcher=fetch,now=Date.now}){
 const profiles=new Map();
 return async function verify(entry,row,identity){
  const names=SETTINGS[identity.kind];
  if(!names)return deny('provider_kind_not_supported');
  let profile,s;
  try{
   if(!profiles.has(entry.profileId))profiles.set(entry.profileId,await readProfile(entry.profileId,row.content_profile_id));
   profile=profiles.get(entry.profileId);
   if(profile?.id!==entry.profileId)return deny('owning_profile_unverified');
   s=await readSettings(names,profile);
  }catch{return deny('profile_settings_unavailable');}
  const direct=field=>text(profile.fields?.[field]);
  if(identity.kind.startsWith('instagram')){
   const account=text(s.INSTAGRAM_BUSINESS_ACCOUNT_ID),saved=direct('Instagram_Business_Account_ID');
   if(saved&&saved!==account)return deny('profile_account_setting_conflict');
   if(identity.kind==='instagram_story')return verifyInstagramStory({id:identity.remoteId,account,token:s.META_GRAPH_API_ACCESS_TOKEN,version:s.META_GRAPH_API_VERSION,fetcher,now});
   const r=await verifyAuthenticatedInstagramReceipt({id:entry.id,fields:{Platform:'Instagram',Platform_Output_Type:row.platform_output_type,
    Content_Profile:[entry.profileId],Platform_Post_ID:identity.remoteId}},{settings:s,expectedAccountId:account,fetcher,now});
   if(r.verified_public!==true||r.ownership_verified!==true||r.profile_id!==entry.profileId)return deny(r.evidence);
   return {verified:true,disposition:'published',remoteId:r.remote_id,accountId:r.account_id,permalink:r.permalink,publishedAt:ms(r.published_at),evidence:'instagram_owned_media_edge_exact_id'};
  }
  if(identity.kind.startsWith('facebook')){
   const page=text(s.FACEBOOK_PAGE_ID),token=text(s.FACEBOOK_PAGE_ACCESS_TOKEN),saved=direct('Facebook_Page_ID');
   if(saved&&saved!==page)return deny('profile_account_setting_conflict');
   if(identity.kind==='facebook_post')return verifyFacebookPagePost({id:identity.remoteId,page,token,version:s.FACEBOOK_GRAPH_API_VERSION,fetcher,now});
   if(identity.kind==='facebook_reel'){
    if(!digits(page)||!token)return deny('facebook_page_settings_missing');
    const r=await verifyOwnedFacebookReel({video:identity.remoteId,profile:entry.profileId,slot:new Date(entry.dueAt).toISOString(),page,token,version:s.FACEBOOK_GRAPH_API_VERSION,fetcher,now});
    if(r.verified_public!==true||r.ownership_verified!==true)return deny(r.evidence);
    return {verified:true,disposition:'published',remoteId:r.remote_id,accountId:page,permalink:r.permalink,publishedAt:ms(r.published_at),evidence:'facebook_owned_page_exact_reel_complete'};
   }
   const r=await verifyFacebookStoryByMediaId({pageId:page,token,version:graphVersion(s.FACEBOOK_GRAPH_API_VERSION),mediaId:identity.session,fetcher,maxPages:10});
   if(r.verdict!=='verified_published')return deny(r.reason);
   const e=r.evidence,at=ms(e.published_at);
   if(identity.remoteId&&identity.remoteId!==e.post_id)return deny('facebook_story_post_id_conflict');
   if(!Number.isFinite(at)||at>now())return deny('facebook_story_publication_time_unverified');
   return {verified:true,disposition:'published',remoteId:e.post_id,accountId:page,permalink:e.url,publishedAt:at,evidence:'facebook_owned_story_edge_exact_media_id'};
  }
  if(identity.kind==='youtube_video'){
   const channel=verifiedRecoveryChannelId(profile,s);
   if(!channel.ok)return deny(channel.reason);
   const key=text(s.YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET)||text(await fallbackSecret('YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET'));
   const r=await verifyAuthenticatedYouTubeReceipt({id:entry.id,fields:{Platform:'YouTube',Content_Profile:[entry.profileId],
    YouTube_Video_ID:identity.remoteId,YouTube_Scheduled_Publish_At:row.error_messages?.YouTube_Scheduled_Publish_At}},
    {settings:{...s,YOUTUBE_UPLOAD_SERVICE_SHARED_SECRET:key},expectedChannelId:channel.channel_id,fetcher,now});
   // A processed private upload is delivery, not publication.
   if(r.verified_public!==true||r.ownership_verified!==true)return deny(r.ownership_verified===true?'youtube_uploaded_not_public':r.evidence);
   return {verified:true,disposition:'published',remoteId:r.remote_id,accountId:r.channel_id,permalink:r.permalink,publishedAt:ms(r.published_at),evidence:'youtube_owned_channel_exact_public_video'};
  }
  return verifyTikTokDraft({id:identity.remoteId,base:s.TIKTOK_WORKER_BASE_URL,secrets:[s.TIKTOK_PIPELINE_SECRET,s.R2_UPLOAD_WORKER_SECRET],fetcher});
 };
}
