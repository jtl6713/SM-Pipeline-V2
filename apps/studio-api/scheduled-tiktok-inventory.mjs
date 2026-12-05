// #3466 Normal scheduled admission of existing, already-approved TikTok inventory.
// Never rewrite MAE dates, approvals, historic attempt counters or public posts.
import {factorySupabaseReservationRows} from "./factory-supabase-approval.mjs";
import {withOutputApprovalLock} from "./output-approval-lease.mjs";
import {supabaseRest,studioWriteSource,studioSupabaseConfigured} from "./supabase-pipeline-reads.mjs";
import {pipelineStageBackend} from "./worker-functions-01.mjs";
import {studioPulseAp0PublicAsset,studioPulseTtd0,studioPulseTtd1,studioPulseTtd2,studioPulseTtd3} from "./worker-functions-03.mjs";
import {verifyOrdinaryTikTokOwner, jpegPortrait} from "./ordinary-tiktok-photo-guard.mjs";
import {renderingReviewHoldPresent} from "./rendering-review-publication-hold.mjs";
import {windowsOutageState,guardedTiktokEmailEligible} from "./windows-outage-control.mjs";
import {FRESH_VIDEO_FENCE_PREFIX,ordinaryTikTokSchedule,freshVideoReservationMatches,archivedFutureTikTokHold} from "./staged-fresh-video-policy.mjs";
import {verifyBytes} from "./quality-native-review-repair.mjs";
import {readScheduleReservationLane} from "./schedule-reservation-authority.mjs";

const cutoff=Date.parse("2026-12-01T00:40:20Z");
const id=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v||""));
const ms=v=>Date.parse(String(v||""));
const has=v=>v!=null&&v!==false&&(typeof v==="object"?Object.keys(v).length>0:!["","null","{}","[]"].includes(String(v).trim()));
const zero=v=>!has(v)||Number(v)===0;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const no=reason=>({ok:false,reason});
const initial=["","Not Selected","Waiting for Schedule","Ready for Assets","Ready for Delivery"];
const types=["TikTok Video","TikTok Slideshow"];
const readField=(entry,key)=>entry?.record?.fields?.[key]??entry?.row?.error_messages?.[key];
const prepIdentity=entry=>!entry?.row?null:JSON.stringify([entry.row.airtable_record_id,entry.profileId,entry.row.scheduled_post_date,entry.row.asset_set_revision??null,entry.row.final_file_url??null,entry.row.thumbnail_url??null,entry.row.output_title,entry.row.output_caption,entry.row.render_clip_list??null,entry.row.selected_assets?.selected_clips??null]);
const photoTuple=c=>[Number(c?.order),String(c?.media_asset_record_id||c?.mediaAssetRecordId||""),String(c?.google_drive_file_id||c?.googleDriveFileId||""),String(c?.url||c?.src||"")];
export function scheduledExistingPhotoUrls(entry){
 const r=entry?.row,f=entry?.record?.fields||{},n=Number(r?.selected_clip_count),a=r?.selected_assets?.selected_clips,b=r?.render_clip_list;
 if(r?.render_status!=="Native Photo Route"||r.image_output_selected!==true||r.asset_aspect_family!=="9:16"||f.Image_Publish_Mode!=="TikTok Draft"||
 !Number.isInteger(n)||n<1||n>34||r.image_count!==n||r.tiktok_draft_type!==(n===1?"Single Photo":"Photo Carousel")||
 !Array.isArray(a)||!Array.isArray(b)||a.length!==n||b.length!==n||!has(r.thumbnail_url))return null;
 const clips=a.map(photoTuple);
 if(!same(clips,b.map(photoTuple))||clips.some((c,i)=>c[0]!==i+1||!id(c[1])||!/^[A-Za-z0-9_-]{15,}$/.test(c[2])||!/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.jpe?g$/i.test(c[3])||c[3].includes(".."))||
 [1,2,3].some(k=>new Set(clips.map(c=>c[k])).size!==n))return null;
 return clips.map(c=>c[3]);
}
function common(entry,now){
 const r=entry?.row,f=entry?.record?.fields||{},due=ms(r?.scheduled_post_date);
 if(!r||!id(r.airtable_record_id)||entry.record?.id!==r.airtable_record_id||!id(entry.profileId)||!same(f.Content_Profile,[entry.profileId])||
 r.platform!=="TikTok"||f.Platform!=="TikTok"||!types.includes(r.platform_output_type)||r.platform_output_type!==f.Platform_Output_Type||
 r.review_status!=="Approved"||r.output_status!=="Approved for Publishing"||r.publish_method!=="Automated"||r.auto_publish_enabled!==true||r.do_not_publish!==false||
 r.test_run_id||r.publish_hold_reason||r.published_at||r.platform_post_url||r.publish_status==="Published"||
 renderingReviewHoldPresent(k=>readField(entry,k))||readField(entry,"SM_2618_Creative_QA_Hold")?.publishing_permitted===false||
 ["Platform_Post_ID","Manual_Published_URL","Replace_Transaction_ID","Replace_Fingerprint","Publish_Locked_By","Publish_Locked_At"].some(k=>has(readField(entry,k)))||
 !Number.isFinite(due)||due>now+900000||ms(f.Scheduled_Post_Date)!==due||
 (has(r.studio_scheduled_at)&&ms(r.studio_scheduled_at)!==due))return no("canonical_schedule_or_approval_unverified");
 const retry=ms(r.publish_next_retry_at||readField(entry,"Publish_Next_Retry_At"));
 if(Number.isFinite(retry)&&retry>now)return no("provider_retry_backoff");
 return {ok:true,due};
}
function approval(entry,due,now){
 const r=entry.row,b=r.error_messages||{},a=b.SM_Factory_Supabase_Approval_Receipt;
 const approved=ms(a?.approved_at||b.Review_Decision_At);
 if(!Number.isFinite(approved)||approved>due||approved>now||approved>cutoff)return false;
 const release=ms(r.publish_hold_released_at);
 if(Number.isFinite(release)&&approved<release&&!b.Studio_3466_Draft_Only_Hold_Exception)return false;
 // Never manufacture a reservation/actor receipt. Existing committed reschedules
 // must agree with the exact saved output and current slot.
 const receipts=[b.Studio_3096_Historical_MAE_Receipt,b.Studio_Overdue_MAE_Recovery_Receipt,b.SM_3159_Outage_MAE_Receipt].filter(v=>v!=null);
 if(receipts.some(v=>v.state!=="committed"||v.output_record_id!==r.airtable_record_id||v.platform!=="TikTok"||v.output_type!==r.platform_output_type||ms(v.scheduled_for)!==due||(has(v.profile_record_id)&&v.profile_record_id!==entry.profileId)))return false;
 if(a!=null&&!(a.authority==="supabase"&&a.output_record_id===r.airtable_record_id&&a.profile_record_id===entry.profileId&&Number(a.output_number)===Number(r.output_number)&&a.scheduled===true&&a.published===false&&has(a.request_id)&&(ms(a.scheduled_for)===due||receipts.length>0)))return false;
 return true;
}
export function existingScheduledTikTokGate(entry,now=Date.now(),{prepared=false}={}){
 const base=common(entry,now);if(!base.ok)return base;
 const r=entry.row,b=r.error_messages||{},status=String(r.tiktok_draft_status||""),due=base.due;
 const read=k=>readField(entry,k);
 const publishId=read("TikTok_Draft_Publish_ID");
 // Existing provider identities may be polled/emailed, never reinitialized.
 if(has(publishId)){
   if(has(read("TikTok_Draft_Email_Sent_At")))return no("already_notified");
   if(has(read("TikTok_Draft_Delivered_At")))return guardedTiktokEmailEligible(entry,now)?{ok:true,kind:"email",due}:no("email_not_eligible");
   if(status==="Processing"||(status==="Retry Pending"&&String(read("Publish_Error_Stage")).startsWith("TTD2"))){
     const checked=ms(read("TikTok_Draft_Last_Checked_At"));
     if(Number.isFinite(checked)&&now-checked<120000)return no("poll_cooldown");
     return {ok:true,kind:"poll",due};
   }
   return no("existing_provider_identity");
 }
 if(has(read("TikTok_Draft_Delivered_At"))||has(read("TikTok_Draft_Email_Sent_At"))||has(read("Operational_Email_Sent_At")))return no("prior_handoff");
 // Explicit provider capacity rejection is NOT an ambiguous remote create.
 // Never turn a 5xx or a missing response into a retry. Native TTD1 enforces
 // its own attempt ceiling; this scheduler cannot reset it.
 if(status==="Retry Pending"&&read("Publish_Error_Stage")==="TTD_CAPACITY"&&r.publish_retry_eligible===true&&
 Number.isFinite(ms(r.publish_next_retry_at))&&ms(r.publish_next_retry_at)<=now&&
 String(read("TikTok_Draft_Response_JSON")||"").includes("spam_risk_too_many_pending_share")&&
 Number(read("Publish_Attempt_Count"))>0&&Number(read("Publish_Attempt_Count"))<5)
   return {ok:true,kind:"capacity",due,retry:ms(r.publish_next_retry_at)};
 if(ordinaryTikTokSchedule(entry.record))return no("ordinary_factory_lane");
 if(!approval(entry,due,now)||due<=Date.parse(windowsOutageState(now).resumed_at))return no("existing_schedule_not_authorized");
 const prepRetry=prepared&&status==="Retry Pending"&&String(read("Publish_Error_Stage")||"").startsWith("TTD0")&&r.publish_retry_eligible===true&&Number(read("Publish_Attempt_Count"))<5;
 if((!initial.includes(status)&&!prepRetry)||(!["Ready to Schedule","Ready to Publish"].includes(r.publish_status)&&!prepRetry))return no("not_initial");
 if(!prepared){
   if(status==="Ready for Delivery")return no("preparation_receipt_required");
   if(!zero(read("Publish_Attempt_Count"))||!zero(read("TikTok_Draft_Poll_Attempt_Count"))||
   ["Publish_Started_At","Last_Publish_Attempt_At","Publish_Error_Stage","Publish_Error_Message","TikTok_Draft_Response_JSON","Platform_Publish_Response_JSON","Manual_Fallback_Required"].some(k=>has(read(k)))||
   has(r.platform_publish_response)||has(r.platform_publish_response_text))return no("prior_provider_attempt");
 } else {
   // AP0/TTD0 are non-provider preparation; permit only their exact Ready for Delivery continuation.
   if(!["Ready for Assets","Ready for Delivery"].includes(status)&&!prepRetry||has(read("TikTok_Draft_Response_JSON"))||has(r.platform_publish_response)||has(r.platform_publish_response_text)||(!prepRetry&&has(read("Publish_Error_Stage"))))return no("preparation_not_confirmed");
 }
 const count=Number(read("Studio_Publish_Dispatch_Count")||0),at=ms(read("Studio_Publish_Dispatch_At"));
 if(![0,1].includes(count)||(count===1&&(!Number.isFinite(at)||at>=due))||(count===0&&Number.isFinite(at)))return no("ambiguous_historical_dispatch");
 if(!has(r.output_title)||!has(r.output_caption))return no("missing_approved_caption");
 if(r.platform_output_type==="TikTok Video"&&(r.render_status!=="Rendered"||!has(r.final_file_url)))return no("missing_approved_video");
 if(r.platform_output_type==="TikTok Slideshow"&&!scheduledExistingPhotoUrls(entry))return no("approved_photo_manifest_repair_required");
 return {ok:true,kind:"initial",due};
}
// Repair only missing route metadata for an exact, previously verified original
// photo package. No reconstruction of ambiguous manifests or rearm of past
// attempts. The ordinary scheduler owns subsequent dispatch on a later tick.
const ROUTE_PROOF="Studio_3466_Original_Photo_Package_Proof_v1";
const REPAIR_PROOF="Studio_3466_Automatic_Photo_Route_Repair_v1";
export function verifiedPhotoRouteRepairPlan(entry,now=Date.now()){
 const r=entry?.row,f=entry?.record?.fields||{},b=r?.error_messages||{},p=b[ROUTE_PROOF],photos=p?.photos;
 if(!r||existingScheduledTikTokGate(entry,now).reason!=="approved_photo_manifest_repair_required"||
   !archivedFutureTikTokHold(entry,ms(r.scheduled_post_date))||
   r.platform_output_type!=="TikTok Slideshow"||r.render_status!=="Native Photo Route"||
   !["","Waiting for Schedule","Ready for Assets"].includes(String(r.tiktok_draft_status||""))||
   !r.updated_at||r.publish_hold_set_at||r.publish_hold_released_at||b[REPAIR_PROOF]||
   p?.version!=="3466-original-photo-package-v1"||p.workflow_run!=="46650997722"||
   p.workflow_job!=="142654826514"||p.merged_commit!=="00bb62a4faf6e42e17e754d899fbda99a8e2b7bb"||
   p.original_approval_preserved!==true||p.original_schedule_preserved!==true||p.provider_writes!==0||
   p.owner_status?.verified!==true||p.owner_status?.http_status!=="200"||
   !Array.isArray(photos)||photos.length<1||photos.length>10)return null;
 const n=photos.length,clips=photos.map(x=>[x.order,x.asset_id,x.drive_file_id,x.url]);
 if(!Array.isArray(r.selected_assets?.selected_clips)||!Array.isArray(r.render_clip_list)||
   !same(r.selected_assets.selected_clips.map(photoTuple),clips)||!same(r.render_clip_list.map(photoTuple),clips)||
   !same(b["Carousel Slides"],photos.map(x=>x.slide_id))||
   photos.some((x,i)=>x.output!==r.output_number||x.record_id!==r.airtable_record_id||x.order!==i+1||!id(x.slide_id)||
     x.verified!==true||x.width!==1080||x.height!==1920||x.format!=="JPEG"||!/^[a-f0-9]{64}$/.test(x.sha256||"")||
     x.url!=="https://media.chicagoshining.com/studio/previews/lettered/"+r.airtable_record_id+"/"+i+".jpg")||
   new Set(photos.map(x=>x.sha256)).size!==n)return null;
 const type=n===1?"Single Photo":"Photo Carousel";
 const desired={image_count:n,selected_clip_count:n,tiktok_9x16_ready_count:n,image_output_selected:true,asset_aspect_family:"9:16",tiktok_draft_type:type};
 // A nonblank contradictory value is a distinct incident, not a missing field.
 if(Object.entries(desired).some(([k,v])=>r[k]!=null&&r[k]!==""&&r[k]!==v)||
   (has(b.Image_Publish_Mode)&&b.Image_Publish_Mode!=="TikTok Draft")||
   (has(f.Image_Publish_Mode)&&f.Image_Publish_Mode!=="TikTok Draft")||
   (has(b.Image_Output_Type)&&b.Image_Output_Type!==type)||
   (has(f.Image_Output_Type)&&f.Image_Output_Type!==type))return null;
 const prospective={...entry,row:{...r,...desired},record:{...entry.record,fields:{...f,Image_Publish_Mode:"TikTok Draft",Image_Output_Type:type}}};
 if(!existingScheduledTikTokGate(prospective,now).ok||!scheduledExistingPhotoUrls(prospective))return null;
 return {desired,photos,type};
}
export async function repairVerifiedScheduledPhotoRoute(entry,{rest,read,bucket,owner,reservation,now=Date.now,checkBytes=verifyBytes}){
 const plan=verifiedPhotoRouteRepairPlan(entry,now());if(!plan)return no("no_verified_photo_route_repair");
 const r=entry.row,rid=r.airtable_record_id;
 const claimQuery="tiktok_handoff_claims?output_record_id=eq."+encodeURIComponent(rid)+"&select=output_record_id&limit=1";
 const prepKey="studio/state/tiktok-existing-preparation/v1/"+rid+".json";
 const absent=async()=>{const claims=await rest(claimQuery);return Array.isArray(claims)&&!claims.length&&
   !await bucket.get(FRESH_VIDEO_FENCE_PREFIX+rid+".json")&&!await bucket.get(prepKey);};
 const verifySources=async()=>{
   const slides=await rest("carousel_slides?fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([r.output_number]))+
     "&deleted_from_carousel=eq.false&select=airtable_record_id,current_order,fields&order=current_order.asc&limit="+(plan.photos.length+1));
   const assets=await rest("media_assets?airtable_record_id=in.("+plan.photos.map(x=>x.asset_id).join(",")+
     ")&select=airtable_record_id,google_drive_file_id,active,do_not_use,metadata&limit="+(plan.photos.length+1));
   if(!Array.isArray(slides)||!Array.isArray(assets)||slides.length!==plan.photos.length||assets.length!==plan.photos.length)return null;
   for(let i=0;i<plan.photos.length;i++){
     const x=plan.photos[i],slide=slides[i],f=slide?.fields||{},a=assets.find(y=>y.airtable_record_id===x.asset_id);
     if(slide?.airtable_record_id!==x.slide_id||slide.current_order!==i+1||
       !same(f.PO_Output_ID,[r.output_number])||!same(f["Platform Output"],[rid])||
       f["Review Status"]!=="Final Approved"||f.Shared_Asset_Approved!==true||
       f["Final Image URL"]!==x.url||f.Asset_9x16_Public_URL!==x.url||
       !String(f.Asset_4x5_File_URL||"").startsWith("https://drive.google.com/file/d/"+x.drive_file_id+"/view")||
       a?.google_drive_file_id!==x.drive_file_id||a.active!==true||a.do_not_use!==false||a.metadata?.rights_status!=="Owned")return null;
   }
   return {slides,assets:assets.sort((a,b)=>a.airtable_record_id.localeCompare(b.airtable_record_id))};
 };
 if(!await absent()||!await owner(entry)||!freshVideoReservationMatches(entry,await reservation(entry),{existingTikTok:true}))return no("repair_authority_unverified");
 const sources=await verifySources();
 if(!sources||!await checkBytes(plan.photos))return no("repair_media_unverified");
 const current=await read(rid);
 if(!same(current?.row,r)||current.profileId!==entry.profileId||!verifiedPhotoRouteRepairPlan(current,now())||
   !same(await verifySources(),sources)||!await absent()||
   !freshVideoReservationMatches(current,await reservation(current),{existingTikTok:true}))return no("repair_revision_changed");
 const receipt={version:"3466-automatic-photo-route-repair-v1",at:new Date(now()).toISOString(),original_proof_run:current.row.error_messages[ROUTE_PROOF].workflow_run,
   prior_revision:r.updated_at,photo_sha256:plan.photos.map(x=>x.sha256),provider_writes:0,schedule_changed:false,approval_changed:false};
 const mutation={...plan.desired,error_messages:{...r.error_messages,Image_Publish_Mode:"TikTok Draft",Image_Output_Type:plan.type,[REPAIR_PROOF]:receipt},updated_at:receipt.at};
 const result=await rest("platform_outputs?id=eq."+encodeURIComponent(r.id)+"&updated_at=eq."+encodeURIComponent(r.updated_at)+
   "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&platform=eq.TikTok&auto_publish_enabled=eq.true&do_not_publish=eq.false&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null&test_run_id=is.null&scheduled_post_date=eq."+encodeURIComponent(r.scheduled_post_date)+"&select=id",
   {method:"PATCH",body:mutation,headers:{Prefer:"return=representation"}});
 if(!Array.isArray(result)||result.length!==1||result[0].id!==r.id)throw Error("photo_route_repair_commit_unverified");
 const after=await read(rid);
 const keep=o=>Object.fromEntries(Object.entries(o||{}).filter(([k])=>!Object.hasOwn(mutation,k)));
 if(!after||!same(keep(after.row),keep(r))||!same(after.row.error_messages?.[REPAIR_PROOF],receipt)||
   !Object.entries(plan.desired).every(([k,v])=>after.row[k]===v)||!existingScheduledTikTokGate(after,now()).ok)
   throw Error("photo_route_repair_readback_unverified");
 return {status:"photo_route_metadata_repaired",output:r.output_number,provider_writes:0};
}
async function verifyPhotos(entry,fetchImpl=fetch){
 const urls=scheduledExistingPhotoUrls(entry);if(!urls)return false;
 for(let i=0;i<urls.length;i+=4){
   const verified=await Promise.all(urls.slice(i,i+4).map(async url=>{
     const response=await fetchImpl(url,{headers:{Range:"bytes=0-65535"},redirect:"manual",signal:AbortSignal.timeout(10000)});
     if(![200,206].includes(response.status)||!/^image\/jpeg(?:;|$)/i.test(response.headers.get("content-type")||"")||!response.body){await response.body?.cancel();return false;}
     const reader=response.body.getReader(),bytes=new Uint8Array(65536);let offset=0;
     try{while(offset<bytes.length){const {done,value}=await reader.read();if(done)break;const part=value.subarray(0,bytes.length-offset);bytes.set(part,offset);offset+=part.length;}return jpegPortrait(bytes.subarray(0,offset));}
     finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
   }));
   if(!verified.every(Boolean))return false;
 }
 return true;
}
export async function runScheduledTikTokInventory(env,{
 now=Date.now,rest=(q,o)=>supabaseRest(env,q,o),read=async id=>(await factorySupabaseReservationRows(env,[id],{rest})).get(id),
 lock=(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
 owner=entry=>verifyOrdinaryTikTokOwner(entry,{rest}),
 reservation=entry=>readScheduleReservationLane(env,{content_profile_id:entry.profileId,platform:entry.row.platform}),
 photoReady=entry=>verifyPhotos(entry),
 backend=name=>pipelineStageBackend(env,name).mode==="python",
 pulse=(stage,entry)=>({ap0:studioPulseAp0PublicAsset,ttd0:studioPulseTtd0,ttd1:studioPulseTtd1,ttd2:studioPulseTtd2,ttd3:studioPulseTtd3})[stage](env,entry.record),
 sourceOk=()=>studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env)
}={}){
 const at=now(),bucket=env.STUDIO_MEDIA;
 if(windowsOutageState(at).active||!sourceOk()||!bucket||!backend("TTD0")||!backend("TTD1")||!backend("TTD2")||!backend("TTD3"))return {status:"unavailable"};
 const base="platform_outputs?platform=eq.TikTok&platform_output_type=in.(TikTok%20Video,TikTok%20Slideshow)&test_run_id=is.null&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&auto_publish_enabled=eq.true&do_not_publish=eq.false&publish_method=eq.Automated&scheduled_post_date=lte."+encodeURIComponent(new Date(at+900000).toISOString());
 const result=[],seen=new Set();
 // Confirmed delivery awaiting email has its own bounded queue. A transient
 // TTD3 failure must remain selectable without any new TikTok initiation.
 // Filter known completion stamps and future backoff before applying limits;
 // the exact guardedTiktokEmailEligible re-read is still mandatory.
 const retryDue="&or=(publish_next_retry_at.is.null,publish_next_retry_at.lte."+encodeURIComponent(new Date(at).toISOString())+")";
 const groups=await Promise.all([
  rest(base+"&error_messages->>TikTok_Draft_Publish_ID=not.is.null&error_messages->>TikTok_Draft_Delivered_At=not.is.null&error_messages->>TikTok_Draft_Email_Sent_At=is.null&error_messages->>Operational_Email_Sent_At=is.null&or=(tiktok_draft_status.eq.Draft%20Delivered%20%E2%80%94%20Manual%20Action%20Required,tiktok_draft_status.eq.Manual%20Completion%20Received,and(tiktok_draft_status.eq.Retry%20Pending,error_messages->>Publish_Error_Stage.like.TTD3*))"+retryDue+"&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=20"),
  rest(base+"&error_messages->>TikTok_Draft_Publish_ID=not.is.null&error_messages->>TikTok_Draft_Delivered_At=is.null&error_messages->>TikTok_Draft_Email_Sent_At=is.null&or=(tiktok_draft_status.eq.Processing,and(tiktok_draft_status.eq.Retry%20Pending,error_messages->>Publish_Error_Stage.like.TTD2*))"+retryDue+"&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=20"),
  rest(base+"&or=(tiktok_draft_status.is.null,tiktok_draft_status.eq.,tiktok_draft_status.eq.Not%20Selected,tiktok_draft_status.eq.Waiting%20for%20Schedule,tiktok_draft_status.eq.Ready%20for%20Assets,tiktok_draft_status.eq.Ready%20for%20Delivery,and(tiktok_draft_status.eq.Retry%20Pending,error_messages->>Publish_Error_Stage.like.TTD0*,publish_retry_eligible.eq.true,publish_next_retry_at.lte."+encodeURIComponent(new Date(at).toISOString())+"),and(tiktok_draft_status.eq.Retry%20Pending,error_messages->>Publish_Error_Stage.eq.TTD_CAPACITY,publish_next_retry_at.lte."+encodeURIComponent(new Date(at).toISOString())+"))&scheduled_post_date=gt."+encodeURIComponent(windowsOutageState(at).resumed_at)+"&select=airtable_record_id&order=scheduled_post_date.asc&limit=40")
 ]);
 if(groups.some(x=>!Array.isArray(x)))return {status:"inventory_unavailable"};
 const lanes=new Set();
 for(const candidate of groups.flat()){
   if(now()-at>45000||lanes.size>=8)break;
   const rid=candidate.airtable_record_id;if(!id(rid)||seen.has(rid))continue;seen.add(rid);
   try{
    const outcome=await lock(rid,async()=>{
     let entry=await read(rid);
     const prepKey="studio/state/tiktok-existing-preparation/v1/"+rid+".json";
     const stored=await bucket.get(prepKey);
     const prepared=!!stored&&JSON.parse(await stored.text()).identity===prepIdentity(entry);
     let gate=existingScheduledTikTokGate(entry,now(),{prepared});
     if(!gate.ok){
       if(gate.reason==="approved_photo_manifest_repair_required"&&!stored){
         const repaired=await repairVerifiedScheduledPhotoRoute(entry,{rest,read,bucket,owner,reservation,now});
         if(repaired.status==="photo_route_metadata_repaired")return repaired;
       }
       return {status:"skipped",reason:gate.reason,output:entry?.row?.output_number};
     }
     const n=entry.row.output_number,lane=entry.profileId+"|"+entry.row.platform_output_type;
     if(!await owner(entry))return {status:"skipped",reason:"provider_owner_unverified",output:n};
     if(gate.kind==="poll"||gate.kind==="email"){
       if(gate.kind==="poll"){await pulse("ttd2",entry);entry=await read(rid);}
       if(guardedTiktokEmailEligible(entry,now()))await pulse("ttd3",entry);
       const after=await read(rid);
       return {status:has(readField(after,"TikTok_Draft_Email_Sent_At"))?"email_receipt_verified":has(readField(after,"TikTok_Draft_Delivered_At"))?"delivery_confirmed":"processing",output:n};
     }
     if(lanes.has(lane))return {status:"skipped",reason:"lane_busy",output:n};
     if(!freshVideoReservationMatches(entry,await reservation(entry),{existingTikTok:true}))return {status:"skipped",reason:"reservation_unverified",output:n};
     const fence=FRESH_VIDEO_FENCE_PREFIX+rid+".json",retryFence="studio/state/tiktok-capacity-retry/v1/"+rid+"/"+gate.retry+".json";
     if(await bucket.get(gate.kind==="capacity"?retryFence:fence))return {status:"skipped",reason:"prior_fence_requires_reconciliation",output:n};
     const claims=await rest("tiktok_handoff_claims?output_record_id=eq."+encodeURIComponent(rid)+"&select=output_record_id&limit=1");
     if(!Array.isArray(claims)||claims.length)return {status:"skipped",reason:"prior_handoff_claim",output:n};
     if(gate.kind==="initial"){
       if(entry.row.platform_output_type==="TikTok Slideshow"&&!await photoReady(entry))return {status:"skipped",reason:"photo_bytes_unverified",output:n};
       if(entry.row.platform_output_type==="TikTok Video"&&!backend("AP0"))return {status:"skipped",reason:"video_backend_unavailable",output:n};
       const r=entry.row;
       if(!stored){
         const identity=prepIdentity(entry);
         if(!await bucket.put(prepKey,JSON.stringify({identity}),{onlyIf:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"}}))return {status:"skipped",reason:"preparation_claim_conflict",output:n};
       }else if(!prepared)return {status:"skipped",reason:"prepared_revision_changed",output:n};
       if(r.tiktok_draft_status!=="Ready for Delivery"){
         if(r.tiktok_draft_status!=="Retry Pending"&&(r.tiktok_draft_status!=="Ready for Assets"||r.publish_status!=="Ready to Publish")){
           const patched=await rest("platform_outputs?id=eq."+encodeURIComponent(r.id)+"&updated_at=eq."+encodeURIComponent(r.updated_at)+"&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&platform=eq.TikTok&auto_publish_enabled=eq.true&do_not_publish=eq.false&published_at=is.null&platform_post_url=is.null&publish_hold_reason=is.null&test_run_id=is.null&scheduled_post_date=eq."+encodeURIComponent(r.scheduled_post_date)+"&select=id",{method:"PATCH",body:{tiktok_draft_status:"Ready for Assets",publish_status:"Ready to Publish",updated_at:new Date(now()).toISOString()},headers:{Prefer:"return=representation"}});
           if(!Array.isArray(patched)||patched.length!==1||patched[0].id!==r.id)return {status:"skipped",reason:"arm_not_committed",output:n};
         }
         entry=await read(rid);
         if(!existingScheduledTikTokGate(entry,now(),{prepared:true}).ok||prepIdentity(entry)!==prepIdentity({row:r,profileId:entry.profileId}))return {status:"skipped",reason:"authority_changed",output:n};
         if(r.platform_output_type==="TikTok Video"&&r.tiktok_draft_status!=="Retry Pending"){const p=await pulse("ap0",entry);if(!p?.ok)return {status:"preparation_deferred",output:n};}
         const prep=await pulse("ttd0",entry);if(!prep?.ok)return {status:"preparation_deferred",output:n};
       }
       const after=await read(rid),preparationGate=existingScheduledTikTokGate(after,now(),{prepared:true});
       if(!preparationGate.ok||preparationGate.kind!=="initial"||after.row.tiktok_draft_status!=="Ready for Delivery"||after.profileId!==entry.profileId||after.row.scheduled_post_date!==r.scheduled_post_date||after.row.final_file_url!==r.final_file_url||after.row.asset_set_revision!==r.asset_set_revision||!same(after.row.render_clip_list,r.render_clip_list))return {status:"preparation_unconfirmed",output:n};
       entry=after;
     }
     // Only claim the first provider init after preparation, under the same
     // per-output R2 lease used by Factory and the ordinary scheduler.
     const final=await read(rid),finalGate=existingScheduledTikTokGate(final,now(),{prepared:gate.kind==="initial"});
     if(!finalGate.ok||finalGate.kind!==gate.kind||(gate.kind==="initial"&&final.row.tiktok_draft_status!=="Ready for Delivery")||final.profileId!==entry.profileId||!same(final.row,entry.row)||!freshVideoReservationMatches(final,await reservation(final),{existingTikTok:true})||!await owner(final))return {status:"skipped",reason:"authority_changed_before_init",output:n};
     const key=gate.kind==="capacity"?retryFence:fence;
     if(!await bucket.put(key,JSON.stringify({version:"3466-scheduled-inventory-v1",output_record_id:rid,profile_id:final.profileId,due_ms:gate.due,started_ms:now(),state:"dispatch_entered",kind:gate.kind,requires_provider_reconciliation_before_reentry:true}),{onlyIf:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"}}))return {status:"skipped",reason:"fence_conflict",output:n};
     lanes.add(lane);
     await pulse("ttd1",final);
     const confirmed=await read(rid);
     if(has(readField(confirmed,"TikTok_Draft_Publish_ID")))return {status:"draft_initialized",output:n};
     return {status:"provider_unconfirmed_or_rejected",output:n,stage:readField(confirmed,"Publish_Error_Stage")||null};
    });
    if(outcome.status!=="skipped")result.push(outcome);
    else if(result.length<12)result.push(outcome);
   }catch{result.push({status:"deferred_or_unconfirmed",id:rid});}
 }
 return {status:"scheduled_inventory_scan",inspected:seen.size,results:result};
}
