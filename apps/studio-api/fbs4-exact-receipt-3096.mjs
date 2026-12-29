// #3096: verified existing Facebook Reel receipts across four production profiles. GET only.
// Existing staged receipt scheduler owns the one shared tick and output lock.
export const FBS4_SCOPE=Object.freeze([
 {n:6280,id:"recX2fAYt7yRQKxKQ",profile:"recF7UAn0LkMZZrWZ",uuid:"aa4b857d-e588-46aa-97ba-77cdd3c25dff",item:"recaf3DmI6ZRPSyTi",video:"2560515601026146",approval:"2026-10-19T19:22:22.301Z",slot:"2026-12-02T13:30:00.000Z"},
 {n:6560,id:"recgFstBJp5oXvxOg",profile:"recF7UAn0LkMZZrWZ",uuid:"aa4b857d-e588-46aa-97ba-77cdd3c25dff",item:"recvWiHGDP6LHMmKO",video:"1194942583202176",approval:"2026-10-19T19:53:13.022Z",slot:"2026-12-02T19:30:00.000Z"},
 {n:6948,id:"rec0vOX47bfL0vZ5h",profile:"recpNlNn6U6eq0M9r",uuid:"65e9071a-d2fd-4898-88a4-111bf8a3bfb5",item:"recZCyrGNrChc4EUb",video:"1693469802158258",approval:"2026-10-20T13:12:09.825Z",slot:"2026-12-02T16:30:00.000Z"},
 {n:6959,id:"rec70DG1kSVZsnsHL",profile:"recpNlNn6U6eq0M9r",uuid:"65e9071a-d2fd-4898-88a4-111bf8a3bfb5",item:"recn4lLoxh6PvzIbB",video:"1558585046185494",approval:"2026-10-20T13:12:20.914Z",slot:"2026-12-02T21:30:00.000Z"}
]);
const scope=new Map(FBS4_SCOPE.map(x=>[x.id,x]));
const ms=v=>Date.parse(String(v??""));
const sameTime=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const val=(row,key)=>String(row?.fields?.[key]??"").trim();
const present=v=>v!=null&&v!==false&&!["","null","{}","[]"].includes(typeof v==="object"?JSON.stringify(v):String(v).trim());
const deny=reason=>({ok:false,reason});
export const PRODUCTION_PROFILE_UUIDS=Object.freeze({"recF7UAn0LkMZZrWZ":"aa4b857d-e588-46aa-97ba-77cdd3c25dff","recpNlNn6U6eq0M9r":"65e9071a-d2fd-4898-88a4-111bf8a3bfb5","recT2rbKX3MF7cVFU":"3d0d5221-9e53-4513-972c-67b70963a97d","recgtK8Z7eNADNtVy":"63c2e81b-0cd1-423d-a033-11366e69bdee"});
const profiles=PRODUCTION_PROFILE_UUIDS;
const rid=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v||""));
// Derive only from the authenticated canonical shaped row. Fixed original
// canaries remain pinned. A generic candidate requires exact saved IDs,
// original approval and due schedule, and the current verified content chain.
function sourceCandidate(s){
 const pinned=scope.get(s?.id);if(pinned)return pinned;
 const profile=s?.fields?.Content_Profile,item=s?.fields?.Content_Item;
 const n=Number(val(s,"Output_ID")),video=val(s,"FB_Slideshow_Meta_Video_ID"),approval=val(s,"Review_Decision_At"),slot=val(s,"Scheduled_Post_Date");
 if(!rid(s?.id)||!Array.isArray(profile)||profile.length!==1||!Object.hasOwn(profiles,profile[0])||
  !Array.isArray(item)||item.length!==1||!rid(item[0])||!Number.isSafeInteger(n)||n<=0||
  !/^\d{6,35}$/.test(video)||val(s,"Platform_Post_ID")!==video||
  !Number.isFinite(ms(approval))||!Number.isFinite(ms(slot))||ms(approval)>ms(slot)||
  val(s,"Platform")!=="Facebook"||val(s,"Platform_Output_Type")!=="Facebook Reel"||val(s,"Review_Status")!=="Approved")return null;
 const inProgress=val(s,"FB_Slideshow_Status")==="Reel Processing"&&
  val(s,"Output_Status")==="Approved for Publishing"&&val(s,"Publish_Status")==="Publishing";
 // A late finish failure can race a genuine native Published stamp. It
 // must never be sent again. Reconcile only this exact already-saved Reel.
 const terminal=val(s,"FB_Slideshow_Status")==="Retry Pending"&&val(s,"FB_Publish_Status")==="Retry Pending"&&
  val(s,"Output_Status")==="Published"&&val(s,"Publish_Status")==="Failed"&&val(s,"Publish_Error_Stage")==="FBS3_FINISH"&&
  !!exactLink(val(s,"Platform_Post_URL"),video)&&Number.isFinite(ms(val(s,"Published_At")));
 if(!inProgress&&!terminal)return null;
 return {n,id:s.id,profile:profile[0],uuid:profiles[profile[0]],item:item[0],video,approval,slot,...(terminal?{terminal:true}:{} )};
}

const exactLink=(value,id)=>{
 try{const u=new URL(String(value||""),"https://www.facebook.com");if(u.protocol!=="https:"||!["facebook.com","www.facebook.com","m.facebook.com"].includes(u.hostname)||u.username||u.password||u.port)return null;
 if(new RegExp("^/reel/"+id+"/?$").test(u.pathname))return u.href;
 return null;}catch{return null;}
};
// Narrow, status-only recovery for a Published row with a contradictory
// failed finish status. Keep the original URL/time and require both reads,
// exact original schedule and profile, and untouched approval/hold fences.
function terminalFbs4Block(entry,source,x,now){
 const r=entry?.row,s=source?.row,b=r?.error_messages;
 if(!r||!s||!b||Array.isArray(b)||r.airtable_record_id!==x.id||s.id!==x.id||r.output_number!==x.n||
  entry.profileId!==x.profile||source.profile_id!==x.profile||r.content_profile_id!==x.uuid||r.content_item_airtable_id!==x.item||
  r.platform!=="Facebook"||r.platform_output_type!=="Facebook Reel"||r.output_status!=="Published"||
  r.publish_status!=="Failed"||r.review_status!=="Approved"||r.render_status!=="Rendered"||r.publish_method!=="Automated"||
  r.auto_publish_enabled!==true||r.publish_retry_eligible!==true||r.do_not_publish!==false||r.test_run_id||r.publish_hold_reason||
  r.fb_publish_status!=="Retry Pending"||b.FB_Slideshow_Status!=="Retry Pending"||b.Publish_Error_Stage!=="FBS3_FINISH"||
  b.FB_Slideshow_Meta_Video_ID!==x.video||b.Platform_Post_ID!==x.video||
  !exactLink(r.platform_post_url,x.video)||r.platform_post_url!==val(s,"Platform_Post_URL")||
  !sameTime(r.published_at,val(s,"Published_At"))||ms(r.published_at)>now||ms(r.published_at)<ms(x.slot)-24*3600000||
  b.Review_Decision_At!==x.approval||!sameTime(r.scheduled_post_date,x.slot)||!sameTime(r.studio_scheduled_at,x.slot)||ms(x.slot)>=now||
  (b.Platform_Media_ID&&b.Platform_Media_ID!==x.video)||present(b.Manual_Published_URL)||present(b.Manual_Fallback_Required)||
  present(b.Publish_Locked_By)||present(b.Publish_Locked_At)||present(b.Publish_Started_At)||present(b.Studio_Render_Review_Hold_Active)||
  b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||present(b.Replace_Transaction_ID)||present(b.Replace_Fingerprint)||
  !["0","1"].includes(String(b.Publish_Attempt_Count))||String(b.Studio_Publish_Dispatch_Count)!=="1"||
  val(s,"Publish_Attempt_Count")!==String(b.Publish_Attempt_Count)||val(s,"Studio_Publish_Dispatch_Count")!=="1"||
  (r.publish_next_retry_at&&(!Number.isFinite(ms(r.publish_next_retry_at))||ms(r.publish_next_retry_at)>now)))
   return "fbs4_terminal_identity_or_state_changed";
 return null;
}
export function fbs4ExactBlock(entry,source,now){
 const r=entry?.row,s=source?.row,b=r?.error_messages,x=sourceCandidate(s);
 if(x?.terminal)return terminalFbs4Block(entry,source,x,now);
 if(!x||!b||!s||r.airtable_record_id!==x.id||s.id!==x.id||r.output_number!==x.n||entry.profileId!==x.profile||source.profile_id!==x.profile||s.fields?.Content_Profile?.[0]!==x.profile||
  r.content_profile_id!==x.uuid||r.content_item_airtable_id!==x.item||r.platform!=="Facebook"||r.platform_output_type!=="Facebook Reel"||
  val(s,"Platform")!=="Facebook"||val(s,"Platform_Output_Type")!=="Facebook Reel"||
  r.output_status!=="Approved for Publishing"||r.review_status!=="Approved"||r.publish_status!=="Publishing"||r.render_status!=="Rendered"||r.publish_method!=="Automated"||
  r.auto_publish_enabled!==true||r.publish_retry_eligible!==true||r.do_not_publish!==false||r.test_run_id||r.publish_hold_reason||r.published_at||r.platform_post_url||
  r.fb_publish_status!=="Publishing Slideshow Reel"||b.FB_Slideshow_Status!=="Reel Processing"||b.FB_Slideshow_Meta_Video_ID!==x.video||b.Platform_Post_ID!==x.video||
  val(s,"FB_Slideshow_Meta_Video_ID")!==x.video||val(s,"Platform_Post_ID")!==x.video||
  b.Review_Decision_At!==x.approval||!sameTime(r.scheduled_post_date,x.slot)||!sameTime(r.studio_scheduled_at,x.slot)||ms(x.slot)>=now||
  (b.Platform_Media_ID&&b.Platform_Media_ID!==x.video)||present(b.Manual_Published_URL)||present(b.Manual_Fallback_Required)||
  present(b.Publish_Locked_By)||present(b.Publish_Locked_At)||present(b.Publish_Started_At)||present(b.Studio_Render_Review_Hold_Active)||
  b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||present(b.Replace_Transaction_ID)||present(b.Replace_Fingerprint)||
  present(r.platform_publish_response)||present(r.platform_publish_response_text)||
  String(b.Publish_Attempt_Count)!=="1"||!["1","2"].includes(String(b.Studio_Publish_Dispatch_Count))||
  (String(b.Studio_Publish_Dispatch_Count)==="1"&&(val(s,"Studio_Publish_Dispatch_Count")!=="1"||val(s,"Publish_Attempt_Count")!=="1"))||
  (r.publish_next_retry_at&&(!Number.isFinite(ms(r.publish_next_retry_at))||ms(r.publish_next_retry_at)>now)))
   return "fbs4_exact_identity_or_state_changed";
 return null;
}
// Account-scoped Graph GET only. Exact page membership AND completed publishing
// phase AND provider-returned concrete permalink/time; ready alone never qualifies.
export async function verifyExactFbs4Receipt(row,{settings={},expectedPageId,fetcher=fetch,now=Date.now}={}){
 const x=sourceCandidate(row),page=String(expectedPageId||""),token=String(settings.FACEBOOK_PAGE_ACCESS_TOKEN||"").trim();
 const no=evidence=>({verified_public:false,verified_delivery:false,ownership_verified:false,platform:"Facebook",evidence,read_only:true});
 if(!x||row.fields?.Content_Profile?.[0]!==x.profile||val(row,"Platform")!=="Facebook"||
    val(row,"Platform_Output_Type")!=="Facebook Reel"||val(row,"Platform_Post_ID")!==x.video||val(row,"FB_Slideshow_Meta_Video_ID")!==x.video||
    !/^\d{6,35}$/.test(page)||!token)return no("fbs4_exact_profile_or_settings_unverified");
 return verifyOwnedFacebookReel({video:x.video,profile:x.profile,slot:x.slot,page,token,version:settings.FACEBOOK_GRAPH_API_VERSION,fetcher,now});
}
// Shared exact owned-Page Reel verifier. The caller supplies identity already
// matched to one canonical output; this function only performs Graph GETs.
export async function verifyOwnedFacebookReel({video:videoId,profile,slot,page,token,version:requested,fetcher=fetch,now=Date.now}){
 const x={video:videoId,profile,slot};
 const no=evidence=>({verified_public:false,verified_delivery:false,ownership_verified:false,platform:"Facebook",evidence,read_only:true});
 const version=/^v\d{1,2}\.\d$/.test(requested||"")?requested:"v26.0";
 const get=async(path,params)=>{
   const u=new URL("https://graph.facebook.com/"+version+"/"+path);
   for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
   const res=await fetcher(u.href,{method:"GET",redirect:"manual",signal:AbortSignal.timeout(10000),headers:{Authorization:"Bearer "+token,Accept:"application/json"}});
   if(!res?.ok||res.status>=300&&res.status<400)throw Error("provider_get_failed");
   const data=await res.json();if(!data||data.error||typeof data!=="object")throw Error("provider_shape_invalid");return data;
 };
 try{
   const owner=await get(page,{fields:"id"});if(String(owner.id)!==page)return no("fbs4_page_identity_mismatch");
   const video=await get(x.video,{fields:"id,status,permalink_url,created_time"});
   const link=exactLink(video.permalink_url,x.video),published=ms(video.created_time);
   if(String(video.id)===x.video&&video.status?.publishing_phase?.status==="in_progress"&&["ready","processing"].includes(video.status?.video_status))
     return no("fbs4_exact_video_processing");
   if(String(video.id)!==x.video||video.status?.publishing_phase?.status!=="complete"||
       video.status?.video_status!=="ready"||!link||!Number.isFinite(published)||published>now()||published<ms(x.slot)-24*3600000)
      return no("fbs4_publication_phase_permalink_or_time_unverified");
   let cursor="",seen=new Set(),member=false;
   for(let i=0;i<3;i++){
     const edge=await get(page+"/video_reels",{fields:"id",limit:"100",...(cursor?{after:cursor}:{})});
     if(!Array.isArray(edge.data))return no("fbs4_page_reels_unverified");
     const hits=edge.data.filter(v=>String(v?.id)===x.video);
     if(hits.length>1)return no("fbs4_ambiguous_page_membership");
     if(hits.length===1){member=true;break;}
     if(!edge.paging?.next)break;
     const next=String(edge.paging?.cursors?.after||"");
     if(!next||next.length>1024||seen.has(next))break;
     seen.add(next);cursor=next;
   }
   if(!member)return no("fbs4_exact_video_not_in_owned_page_edge");
   return {platform:"Facebook",profile_id:x.profile,remote_id:x.video,account_id:page,permalink:link,published_at:new Date(published).toISOString(),checked_at:new Date(now()).toISOString(),verified_public:true,verified_delivery:true,ownership_verified:true,evidence:"owned_page_exact_reel_complete_phase_provider_permalink_time",read_only:true};
 }catch{return no("fbs4_authenticated_provider_unavailable");}
}
export function exactFbs4Patch(entry,source,receipt,now){
 const blocked=fbs4ExactBlock(entry,source,now);if(blocked)return deny(blocked);
 const r=entry.row,x=sourceCandidate(source.row),checked=ms(receipt?.checked_at),published=ms(receipt?.published_at),url=exactLink(receipt?.permalink,x.video);
 if(receipt?.platform!=="Facebook"||receipt.profile_id!==x.profile||receipt.remote_id!==x.video||
    receipt.verified_public!==true||receipt.verified_delivery!==true||receipt.ownership_verified!==true||
    receipt.evidence!=="owned_page_exact_reel_complete_phase_provider_permalink_time"||!/^\d{6,35}$/.test(String(receipt.account_id||""))||
    !url||!Number.isFinite(checked)||now-checked>60000||checked>now+1000||!Number.isFinite(published)||published>now||published<ms(x.slot)-24*3600000)
   return deny("fbs4_verified_public_receipt_required");
 const evidence={version:"3096-fbs4-public-receipt-v1",record_id:x.id,profile_id:x.profile,platform:"Facebook",remote_id:x.video,account_id:receipt.account_id,
  verified_public:true,verified_delivery:true,ownership_verified:true,provider_published_at:receipt.published_at,provider_permalink:url,checked_at:receipt.checked_at,evidence:receipt.evidence,recorded_at:new Date(now).toISOString(),provider_writes:0};
 // For the race case preserve the actual existing canonical publication
 // clock and permalink; Meta's created_time is separate provider evidence.
 const publishedAt=x.terminal?r.published_at:receipt.published_at;
 const platformUrl=x.terminal?r.platform_post_url:url;
 if(x.terminal&&Math.abs(ms(publishedAt)-published)>24*3600000)return deny("fbs4_terminal_provider_time_conflict");
 const bag={...r.error_messages,Published_At:publishedAt,Platform_Post_URL:platformUrl,Output_Status:"Published",Publish_Status:"Published",Publish_Retry_Eligible:false,
  FB_Publish_Status:"Published",FB_Slideshow_Status:"Published",Platform_Post_ID:x.video,SM_3159_Verified_Public_Receipt:evidence};
 return {ok:true,body:{output_status:"Published",publish_status:"Published",published_at:publishedAt,platform_post_url:platformUrl,publish_retry_eligible:false,fb_publish_status:"Published",updated_at:new Date(now).toISOString(),error_messages:bag}};
}

export function isExactFbs4(row){return val(row,"Platform")==="Facebook"&&!!sourceCandidate(row);}
export async function readExactFbs4(env,source,readSettings){
 const no=evidence=>({verified_public:false,verified_delivery:false,ownership_verified:false,evidence});
 let settings;
 try{settings=await readSettings(env,["FACEBOOK_PAGE_ID","FACEBOOK_PAGE_ACCESS_TOKEN","FACEBOOK_GRAPH_API_VERSION"],source.profile,{requireSupabase:true});}
 catch{return no("fbs4_profile_settings_unavailable");}
 const direct=val(source.profile,"Facebook_Page_ID");
 if(direct&&direct!==String(settings.FACEBOOK_PAGE_ID||"").trim())return no("fbs4_profile_page_setting_conflict");
 return verifyExactFbs4Receipt(source.row,{settings,expectedPageId:settings.FACEBOOK_PAGE_ID});
}
