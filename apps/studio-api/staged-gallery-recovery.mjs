import {HISTORICAL_RECEIPT,historicalEvidence,historicalLedgerMatches} from "./historical-backlog-mae.mjs";
// #3159: temporary, narrow future-slot native gallery recovery. The general outage
// fence and the normal broad provider reconciler remain unchanged.
import { windowsOutageFreshCutoff } from "./windows-outage-control.mjs";
import { assessFreshSupabasePublish, exactOriginalScheduledHold } from "./approved-publish-flow.mjs";
import { originalLegacyScheduleAuthority } from "./staged-fresh-video-policy.mjs";
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { factorySupabaseApprovalRows, nativeGalleryInitialReadiness } from "./factory-supabase-approval.mjs";
import { GALLERY_EXPIRED_SCOPE, verifyExpiredGalleryBytes } from "./gallery-expired-mae.mjs";
import { supabaseRest, studioWriteSource, studioSupabaseConfigured, readSupabaseContentProfile, listSupabasePipelineSettingsByNames } from "./supabase-pipeline-reads.mjs";
import { pipelineStageBackend, studioFacebookGraphPublishHeld, studioPromoteDuePublishStatus } from "./worker-functions-01.mjs";
import { readScheduleReservationLane } from "./schedule-reservation-authority.mjs";
import { commitScheduleMiss } from "./ordinary-missing-reservation.mjs";
import { verifyAuthenticatedInstagramReceipt } from "./exception-recovery-authenticated-receipt.mjs";
import { studioPublishDispatchTarget, studioPulseAp0c, studioPulseAp1c, studioPulseAp2c, studioPulseAp3c, studioPulseAp3p, studioPulseAp4c, studioPulseAp5c, studioPulseFb0, studioPulseFb1, studioPulseFb2, studioPulseFb3 } from "./worker-functions-03.mjs";

export const GALLERY_STAGE_CUTOFF = Date.parse("2026-11-28T15:45:00Z");
const FIVE = 300000;
const idOk = id => /^rec[A-Za-z0-9]{14}$/.test(String(id||""));
const ms = v => Date.parse(String(v||""));
const val = (r,k) => r?.fields?.[k];
const present = v => v != null && String(v).trim() !== "";
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const markerKey = id => "studio/state/initial-publish-fence/v1/"+id+".json";
const prefix = "studio/state/3159-gallery-v1/";
const pulses = {ap0c:studioPulseAp0c,ap1c:studioPulseAp1c,ap2c:studioPulseAp2c,ap3c:studioPulseAp3c,ap3p:studioPulseAp3p,ap4c:studioPulseAp4c,ap5c:studioPulseAp5c,fb0:studioPulseFb0,fb1:studioPulseFb1,fb2:studioPulseFb2,fb3:studioPulseFb3};
const polls = new Set(["ap2c","ap3p"]);
const canaryKey=prefix+"single-canary.json";
const discoveryKey=prefix+"discovery-cursor-3096.json";
const PAGE_SIZE=12;
export const untouchedGalleryInitial=record=>{
 const f=record?.fields||{};
 return Number(f.Studio_Publish_Dispatch_Count||0)===0&&Number(f.Publish_Attempt_Count||0)===0&&
  !present(f.Studio_Publish_Dispatch_At)&&!present(f.Studio_Publish_Dispatch_Note)&&
  !present(f.Publish_Error_Stage)&&!present(f.Publish_Error_Message);
};
const rowCursor=r=>idOk(r?.airtable_record_id)&&Number.isFinite(ms(r.scheduled_post_date))?
 {id:r.airtable_record_id,due:String(r.scheduled_post_date)}:null;
export function galleryDiscoveryPath(cutoff,at,cursor=null){
 const from=new Date(cutoff).toISOString(),to=new Date(at).toISOString();
 const valid=cursor&&idOk(cursor.id)&&Number.isFinite(ms(cursor.due))&&ms(cursor.due)>cutoff&&ms(cursor.due)<=at;
 const next=valid?"&or=(scheduled_post_date.lt."+encodeURIComponent(cursor.due)+
  ",and(scheduled_post_date.eq."+encodeURIComponent(cursor.due)+",airtable_record_id.lt."+cursor.id+"))":"";
 return "platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&render_status=eq.Native%20Photo%20Route&published_at=is.null&publish_hold_reason=is.null&platform_post_url=is.null&studio_scheduled_at=not.is.null&or=(error_messages->>Studio_Publish_Dispatch_Count.is.null,error_messages->>Studio_Publish_Dispatch_Count.eq.0,error_messages->>Studio_Publish_Dispatch_Count.eq.)&or=(error_messages->>Studio_Publish_Dispatch_Note.is.null,error_messages->>Studio_Publish_Dispatch_Note.eq.)&or=(error_messages->>Publish_Attempt_Count.is.null,error_messages->>Publish_Attempt_Count.eq.0,error_messages->>Publish_Attempt_Count.eq.)&platform_output_type=in.(Instagram%20Carousel,Facebook%20Photo%20Set)&scheduled_post_date=gt."+encodeURIComponent(from)+"&scheduled_post_date=lte."+encodeURIComponent(to)+next+"&select=airtable_record_id,output_number,scheduled_post_date&order=scheduled_post_date.desc,airtable_record_id.desc&limit="+PAGE_SIZE;
}
export function nextGalleryDiscoveryCursor(list){
 return Array.isArray(list)&&list.length===PAGE_SIZE?rowCursor(list.at(-1)):null;
}
async function saveGalleryDiscoveryCursor(bucket,previous,list,at){
 if(previous&&!previous.etag)return false;
 const next={version:1,observedAt:at,cursor:nextGalleryDiscoveryCursor(list)};
 return !!await bucket.put(discoveryKey,JSON.stringify(next),{onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json"}});
}
// #3096: only an exact authenticated original approval with no dispatch
// evidence can acquire a new gallery fence after the short legacy window.
function durableOriginalGallery(entry,due){
  const r=entry?.row, f=entry?.record?.fields||{}, a=f.SM_Factory_Supabase_Approval_Receipt;
  return a?.authority==="supabase"&&a.actor_provenance==="authenticated_factory_submission"&&
    idOk(a.approval_actor_record_id)&&present(a.request_id)&&a.output_record_id===entry.record.id&&
    a.profile_record_id===entry.profileId&&a.scheduled===true&&a.published===false&&
    Number.isFinite(ms(a.approved_at))&&ms(a.approved_at)<=due&&ms(a.scheduled_for)===due&&
    ms(f.Scheduled_Post_Date)===due&&ms(r.studio_scheduled_at)===due&&
    Number(f.Studio_Publish_Dispatch_Count||0)===0&&Number(f.Publish_Attempt_Count||0)===0&&
    !present(f.Studio_Publish_Dispatch_At)&&!present(f.Studio_Publish_Dispatch_Note)&&
    !present(f.Publish_Error_Stage)&&!present(f.Publish_Error_Message)&&
    !present(f.Platform_Post_ID)&&!present(f.Platform_Media_ID)&&!present(f.IG_Carousel_Parent_Container_ID)&&
    !present(f.IG_Carousel_Published_Media_ID)&&!r.platform_post_url&&
    !(r.platform_publish_response&&Object.keys(r.platform_publish_response).length);
}
// Only the two exact previously approved four-slide packages have protected
// full-byte SHA256 evidence for this repair. Restore only derived readiness.
export function galleryReadyCountRepairPlan(entry,slides,now,scope=GALLERY_EXPIRED_SCOPE){
 const r=entry?.row,f=entry?.record?.fields||{},x=scope.find(x=>[11129,11130].includes(x.n)&&x.rid===r?.airtable_record_id);
 if(!x||r.id!==x.id||r.output_number!==x.n||entry.profileId!==x.profile||entry.profileUuid!==x.uuid||r.content_item_airtable_id!==x.item||
  r.platform!==x.platform||r.platform_output_type!==x.type||r.assets_ready_count!=null||r.image_count!==x.count||r.selected_clip_count!==x.count||
  ms(r.scheduled_post_date)!==ms(x.slot)||ms(r.studio_scheduled_at)!==ms(x.secondary)||
  !durableOriginalGallery(entry,ms(r.scheduled_post_date))||!untouchedGalleryInitial(entry.record)||
  f.Review_Decision_At!==x.approval||r.publish_hold_reason||
  (r.publish_hold_set_at&&(!r.publish_hold_released_at||ms(r.publish_hold_released_at)<ms(r.publish_hold_set_at)))||
  (r.publish_hold_released_at&&ms(f.SM_Factory_Supabase_Approval_Receipt.approved_at)<ms(r.publish_hold_released_at)))return null;
 const proof=inspectNativeGalleryPublicationPackage(r,slides);
 if(!proof.eligible||!proof.applicable||proof.slide_count!==x.count||!Array.isArray(x.slides)||x.slides.length!==x.count||
  slides.some((s,i)=>{const a=x.slides[i],b=s.fields||{};return s.airtable_record_id!==a.id||b["Final Image URL"]!==a.url||b["Google Drive File ID"]!==a.drive||b.Asset_Family_Key!==a.family||!(/^[a-f0-9]{64}$/.test(a.sha256))||["IG_Child_Container_ID","FB_Photo_ID","IG_Child_Container_Response_JSON","FB_Photo_Response_JSON"].some(k=>present(b[k])&&!["{}","[]"].includes(String(b[k])));}))return null;
 try{if(nativeGalleryInitialReadiness(r,proof).assets_ready_count!==x.count)return null;}catch{return null;}
 const hypothetical={...entry,row:{...r,assets_ready_count:x.count},record:{...entry.record,fields:{...f,Assets_Ready_Count:x.count}}};
 return stagedGalleryCandidate(hypothetical,now).ok?{scope:x,count:x.count}:null;
}
const gallerySlidesPath=output=>"carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([output]))+"&select=airtable_record_id,current_order,deleted_from_carousel,fields&order=current_order.asc,airtable_record_id.asc&limit=12";
export async function repairGalleryReadyCount(entry,slides,at,{load,rest,bucket,verifyBytes,phase=()=>{},beforeWrite=()=>{},scope=GALLERY_EXPIRED_SCOPE}){
 phase("readiness_plan");
 const plan=galleryReadyCountRepairPlan(entry,slides,at,scope);if(!plan)return null;
 const id=entry.row.airtable_record_id;
 phase("readiness_fence_read");
 if(await bucket.get(markerKey(id)))return {status:"skipped",reason:"exact_approved_gallery_bytes_or_fence_unverified"};
 phase("readiness_cdn_verify");
 if(!await verifyBytes(plan.scope))return {status:"skipped",reason:"exact_approved_gallery_bytes_or_fence_unverified"};
 phase("readiness_authority_reread");
 const latest=await load(id),freshSlides=await rest(gallerySlidesPath(entry.row.output_number));
 if(!latest||!same(latest.row,entry.row)||!same(latest.record.fields,entry.record.fields)||!same(freshSlides,slides)||
    !galleryReadyCountRepairPlan(latest,freshSlides,at,scope)||await bucket.get(markerKey(id)))return {status:"blocked",reason:"gallery_readiness_authority_changed"};
 const r=entry.row;
 if(!present(r.updated_at))return {status:"blocked",reason:"gallery_readiness_cas_version_missing"};
 const selector="platform_outputs?id=eq."+encodeURIComponent(r.id)+"&airtable_record_id=eq."+id+"&updated_at=eq."+encodeURIComponent(r.updated_at)+"&assets_ready_count=is.null&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&do_not_publish=eq.false&auto_publish_enabled=eq.true&publish_hold_reason=is.null&published_at=is.null&platform_post_url=is.null";
 phase("readiness_count_cas");beforeWrite();
 const updated=await rest(selector,{method:"PATCH",body:{assets_ready_count:plan.count,updated_at:new Date(at).toISOString()},headers:{Prefer:"return=representation"}});
 if(!Array.isArray(updated)||updated.length!==1||updated[0].id!==r.id)return {status:"blocked",reason:"gallery_readiness_cas_unconfirmed"};
 phase("readiness_count_readback");
 const check=await load(id),omit=o=>Object.fromEntries(Object.entries(o||{}).filter(([k])=>!["assets_ready_count","updated_at"].includes(k)));
 if(!check||check.row.assets_ready_count!==plan.count||!same(omit(check.row),omit(r)))return {status:"blocked",reason:"gallery_readiness_readback_unconfirmed"};
 return {status:"readiness_repaired",output:r.output_number,assets_ready_count:plan.count,reason:"original_approved_bytes_verified"};
}
export function stagedGalleryCandidate(entry, now, marker=null) {
  const r=entry?.row, record=entry?.record;
  const reject = reason => ({ok:false,reason});
  if (!r || !idOk(r.airtable_record_id) || record?.id!==r.airtable_record_id ||
      !entry.profileUuid || !idOk(entry.profileId) || !r.content_item_id ||
      !Number.isFinite(now)) return reject("identity");
  const ig = r.platform==="Instagram" && r.platform_output_type==="Instagram Carousel" && r.studio_output_type==="Carousel";
  // FB0 itself resolves a previously unset native photo-set mode, AFTER
  // its final-approved slide preflight. Do not require that result as a
  // prerequisite for entering FB0. Only an explicitly configured collage
  // with no prior stage entry may use this path; continuations still
  // require the actual resolved mode. No mode mutation in this selector.
  const fbMode=r.fb_image_publish_mode, resolved=r.fb_resolved_publish_mode;
  const explicitCollage=fbMode==="Multi-Photo Collage";
  const preparedCollage=resolved==="Multi-Photo Collage"&&(fbMode==null||fbMode===""||explicitCollage);
  const needsFb0Mode=!marker&&resolved==null&&explicitCollage&&r.fb_publish_status==="Ready for Assets";
  const fb = r.platform==="Facebook" && r.platform_output_type==="Facebook Photo Set" &&
    r.studio_output_type==="Multi-Image Post" && (preparedCollage||needsFb0Mode);
  if ((!ig&&!fb) || r.render_status!=="Native Photo Route" ||
      r.review_status!=="Approved" || r.output_status!=="Approved for Publishing" ||
      r.publish_method!=="Automated" || r.do_not_publish!==false || r.auto_publish_enabled!==true ||
      r.test_run_id || r.published_at || r.publish_hold_reason ||
      present(val(record,"Manual_Published_URL")) || val(record,"Manual_Fallback_Required")===true ||
      present(val(record,"Replace_Transaction_ID")) || present(val(record,"Replace_Fingerprint")) ||
      renderingReviewHoldPresent(k=>val(record,k))) return reject("not_current_approved_native_gallery");
  const due=ms(r.scheduled_post_date);
  if (!Number.isFinite(due) || due!==ms(r.studio_scheduled_at) ||
      due<=GALLERY_STAGE_CUTOFF || due>now) return reject("outside_fresh_gallery_cohort");
  if (r.publish_next_retry_at && (!Number.isFinite(ms(r.publish_next_retry_at)) || ms(r.publish_next_retry_at)>now))
    return reject("cooldown");
  // No lock age guessing, automatic retry/reset or old attempt reopening.
  if (present(val(record,"Publish_Locked_By")) || present(val(record,"Publish_Locked_At"))) return reject("publish_lock_present");
  if (!marker) {
    // The exact Nov17 scheduled-hold stamp is positive evidence that the
    // original approval returned before provider planning. A missing note,
    // moved date, prior provider side effect or stale slot is never equivalent.
    const gate=assessFreshSupabasePublish(record,{nowMs:now,originalFutureHoldCutoff:GALLERY_STAGE_CUTOFF});
    const generalized=gate.eligible&&gate.reason==="qualified_historical_mae_recovery"&&historicalEvidence(entry,now,{committed:true}).ok;
    const originalHold=gate.eligible&&gate.reason==="original_scheduled_hold_first_publish"&&exactOriginalScheduledHold(record);
    const auditedRebook=gate.eligible&&gate.reason==="audited_pre_schedule_hold_first_publish"&&val(record,"Studio_Overdue_MAE_Recovery_Receipt")?.state==="committed";
    const durableDue=durableOriginalGallery(entry,due);
    if ((now-due>FIVE&&!durableDue) || r.platform_post_url || r.platform_publish_response && Object.keys(r.platform_publish_response).length ||
        (!generalized&&Number(val(record,"Publish_Attempt_Count")||0)!==0) ||
        !gate.eligible || !(gate.reason==="fresh_approved_due_unattempted" || originalHold || auditedRebook || generalized) ||
        (Number(val(record,"Studio_Publish_Dispatch_Count")||0)!==0&&!originalHold&&!auditedRebook&&!generalized))
      return reject("not_fresh_first_dispatch");
    return {ok:true,stage:ig?"ap0c":"fb0",due,initial:true,...(durableDue?{durableDue:true}:{}),...(originalHold?{originalHold:true}:{}),...(auditedRebook?{auditedRebook:true}:{}),...(generalized?{historicalRecovery:true}:{})};
  }
  if (marker.version!=="3159-gallery-v1" || marker.output_record_id!==record.id ||
      marker.profile_id!==entry.profileId || marker.due_ms!==due ||
      marker.asset_revision!==(r.asset_set_revision??null) ||
      !Number.isFinite(marker.started_ms) || marker.started_ms<due || (marker.started_ms-due>FIVE&&marker.durable_due!==true) ||
      marker.started_ms>now) return reject("continuation_identity_unverified");
  if (!["Ready to Publish","Publishing"].includes(r.publish_status)) return reject("continuation_status");
  const status=ig?r.ig_carousel_status:r.fb_publish_status;
  const post=String(val(record,"Platform_Post_ID")||"");
  const media=String(val(record,"IG_Carousel_Published_Media_ID")||"");
  const parent=String(val(record,"IG_Carousel_Parent_Container_ID")||"");
  const genericMedia=String(val(record,"Platform_Media_ID")||"");
  if(genericMedia && genericMedia!==(ig?media:post))return reject("conflicting_remote_identity");
  if (ig) {
    if(status==="Publishing" && /^\d{6,35}$/.test(media) && (!post||post===media)) return {ok:true,stage:"ap5c",due};
    if(r.platform_post_url||post||media) return reject("existing_remote_identity");
    if(status==="Assets Ready"&&!parent) return {ok:true,stage:"ap1c",due};
    if(status==="Children Processing"&&!parent) return {ok:true,stage:"ap2c",due};
    if(status==="Children Ready"&&!parent) return {ok:true,stage:"ap3c",due};
    if(status==="Parent Processing"&&/^\d{6,35}$/.test(parent)) return {ok:true,stage:"ap3p",due};
    if(status==="Parent Ready"&&/^\d{6,35}$/.test(parent)) return {ok:true,stage:"ap4c",due};
  } else {
    if(status==="Published Pending Finalize" && /^\d{6,35}_\d{6,35}$/.test(post)) return {ok:true,stage:"fb3",due};
    if(r.platform_post_url||post) return reject("existing_remote_identity");
    if(status==="Ready for Photo Media") return {ok:true,stage:"fb1",due};
    if(status==="Photo Media Ready") return {ok:true,stage:"fb2",due};
  }
  return reject("ambiguous_or_unready_stage");
}
const immutable = entry=>({selected:entry.row.selected_assets,render:entry.row.render_clip_list,
  revision:entry.row.asset_set_revision??null,caption:entry.row.output_caption,
  hashtags:val(entry.record,"Output_Hashtags")??null,content:entry.row.content_item_id,platform:entry.row.platform});
async function fingerprint(entry) {
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(immutable(entry))));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
async function getMarker(bucket,key) {
  const found=await bucket.get(key);
  return found ? JSON.parse(await found.text()) : null;
}
async function claim(bucket,key,data) {
  const wrote=await bucket.put(key,JSON.stringify(data),{onlyIf:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"}});
  if(!wrote)return false;
  return same(await getMarker(bucket,key),data);
}

export function committedGalleryReservation(entry,lane){
  const r=entry?.row;
  if(!r||lane?.ok!==true||lane.bypass||lane.quarantine||
     lane.lane?.content_profile_id!==entry.profileId||lane.lane?.platform!==String(r.platform).toLowerCase()||
     !Array.isArray(lane.recent_reservations))return false;
  if(r.error_messages?.[HISTORICAL_RECEIPT])return historicalLedgerMatches(entry,lane,r.error_messages[HISTORICAL_RECEIPT]);
  const matches=lane.recent_reservations.filter(x=>x.platform_output_record_id===r.airtable_record_id);
  if(matches.length===0)return originalLegacyScheduleAuthority(entry,lane);
  return matches.length===1&&matches[0].output_type===r.platform_output_type&&
    matches[0].content_item_id===r.content_item_airtable_id&&
    ms(matches[0].scheduled_iso)===ms(r.scheduled_post_date)&&
    present(matches[0].reservation_id)&&Number(matches[0].fencing_generation)>0&&
    Number.isFinite(ms(matches[0].committed_timestamp));
}
const cityPrefixes={"Chicago":"","Los Angeles":"LA_","New York City":"NYC_","Miami":"MIAMI_"};
async function verifyGalleryOwner(env,entry,decision){
  const r=entry.row,profile=await readSupabaseContentProfile(env,entry.profileId);
  if(profile?.id!==entry.profileId||profile.fields?.Active!==true)return null;
  const market=String(profile.fields.Market_Name||"");
  if(!Object.hasOwn(cityPrefixes,market))return null;
  const prefix=cityPrefixes[market];
  const keys=["FACEBOOK_PAGE_ID","FACEBOOK_PAGE_ACCESS_TOKEN","INSTAGRAM_BUSINESS_ACCOUNT_ID","META_GRAPH_API_ACCESS_TOKEN","FACEBOOK_GRAPH_API_VERSION","META_GRAPH_API_VERSION"];
  // Match the Python Runner's exact city-prefix resolution, not a Worker-only
  // override. No non-Chicago fallback for account IDs or tokens.
  const names=[...new Set([...keys,...keys.map(k=>prefix+k)])];
  const settings=await listSupabasePipelineSettingsByNames(env,names);
  if(!Array.isArray(settings))return null;
  const map=new Map();
  for(const x of settings){
    const k=String(x.fields?.Setting_Name||"");
    if(!names.includes(k)||map.has(k))return null;
    map.set(k,String(x.fields?.Setting_Value||"").trim());
  }
  const dest=k=>map.get(prefix+k)||"";
  const version=dest("FACEBOOK_GRAPH_API_VERSION")||map.get("FACEBOOK_GRAPH_API_VERSION")||
    (r.platform==="Instagram"?(dest("META_GRAPH_API_VERSION")||map.get("META_GRAPH_API_VERSION")):"")||"v26.0";
  const ig=r.platform==="Instagram",account=dest(ig?"INSTAGRAM_BUSINESS_ACCOUNT_ID":"FACEBOOK_PAGE_ID");
  const token=ig?(dest("META_GRAPH_API_ACCESS_TOKEN")||dest("FACEBOOK_PAGE_ACCESS_TOKEN")):dest("FACEBOOK_PAGE_ACCESS_TOKEN");
  if(!/^\d{6,35}$/.test(account)||!token||!/^v\d{1,2}\.\d$/.test(version))return null;
  const direct=String(profile.fields[ig?"Instagram_Business_Account_ID":"Facebook_Page_ID"]||"").trim();
  if(direct&&direct!==account)return null;
  const get=async(id,fields)=>{
    const u=new URL("https://graph.facebook.com/"+version+"/"+id);
    u.searchParams.set("fields",fields);
    const res=await fetch(u,{method:"GET",redirect:"manual",signal:AbortSignal.timeout(10000),headers:{Authorization:"Bearer "+token,Accept:"application/json"}});
    return res.ok?await res.json():null;
  };
  if(ig){
    const owner=await get(account,"id");
    if(String(owner?.id||"")!==account)return null;
    if(decision.stage==="ap5c"){
      const receipt=await verifyAuthenticatedInstagramReceipt({...entry.record,fields:{...entry.record.fields,Content_Profile:[entry.profileId]}},{settings:{META_GRAPH_API_ACCESS_TOKEN:token,META_GRAPH_API_VERSION:version},expectedAccountId:account});
      if(!receipt.verified_public||!receipt.ownership_verified||receipt.summary?.media_type!=="CAROUSEL_ALBUM")return null;
      return {account,receipt};
    }
    if(["ap3p","ap4c"].includes(decision.stage)){
      const id=String(val(entry.record,"IG_Carousel_Parent_Container_ID")||"");
      const parent=await get(id,"id,status_code");
      if(String(parent?.id||"")!==id||!["IN_PROGRESS","FINISHED"].includes(parent.status_code)||
         decision.stage==="ap4c"&&parent.status_code!=="FINISHED")return null;
    }
  }else{
    const owner=await get("me","id");
    if(String(owner?.id||"")!==account)return null;
    if(decision.stage==="fb3"){
      const id=String(val(entry.record,"Platform_Post_ID")||"");
      if(!id.startsWith(account+"_"))return null;
      const post=await get(id,"id,from,created_time,permalink_url");
      let url;try{url=new URL(post?.permalink_url);}catch{return null;}
      if(post?.id!==id||String(post?.from?.id||"")!==account||!Number.isFinite(ms(post.created_time))||
         ms(post.created_time)>Date.now()||url.protocol!=="https:"||
         !["facebook.com","www.facebook.com"].includes(url.hostname)||url.username||url.password||url.port)return null;
      return {account,receipt:{remote_id:id,permalink:url.href,published_at:post.created_time}};
    }
  }
  return {account};
}

// A matching permalink and timestamp alone cannot prove the canonical remote ID.
export function exactGalleryFinalizationReadback(before,after,receipt){
  const r=before?.row,v=after?.row;
  if(!r||!v||!after.record||!present(receipt?.remote_id)||!present(receipt?.permalink)||
     !Number.isFinite(ms(receipt?.published_at)))return false;
  const ig=r.platform==="Instagram";
  if(!ig&&r.platform!=="Facebook")return false;
  const post=String(val(after.record,"Platform_Post_ID")||"");
  const media=String(val(after.record,"IG_Carousel_Published_Media_ID")||"");
  const generic=String(val(after.record,"Platform_Media_ID")||"");
  const remote=String(receipt.remote_id);
  const ids=(ig?[post,media,generic]:[post,generic]).filter(Boolean);
  return after.profileId===before.profileId&&v.airtable_record_id===r.airtable_record_id&&
    v.platform===r.platform&&v.content_item_airtable_id===r.content_item_airtable_id&&
    ids.length>0&&ids.every(id=>id===remote)&&(ig?Boolean(post||media):Boolean(post))&&
    v.output_status==="Published"&&v.publish_status==="Published"&&
    v.platform_post_url===receipt.permalink&&Number.isFinite(ms(v.published_at))&&
    Math.abs(ms(v.published_at)-ms(receipt.published_at))<=120000&&
    v.review_status===r.review_status&&v.do_not_publish===r.do_not_publish&&
    v.scheduled_post_date===r.scheduled_post_date&&v.studio_scheduled_at===r.studio_scheduled_at;
}

// The next gallery may enter only after a prior exact public receipt is
// durably verified AND still agrees with canonical output/owner/package state.
export function galleryCanaryCanAdvance(canary,marker,verified,entry){
  const r=entry?.row,record=entry?.record;
  if(!canary||canary.version!==1||!idOk(canary.id)||!marker||marker.version!=="3159-gallery-v1"||
    marker.output_record_id!==canary.id||marker.account!==canary.account||
    !verified||verified.id!==canary.id||!r||record?.id!==canary.id||
    r.airtable_record_id!==canary.id||entry.profileId!==marker.profile_id||
    marker.due_ms!==ms(r.scheduled_post_date)||marker.asset_revision!==(r.asset_set_revision??null)||
    !Number.isFinite(marker.started_ms)||!Number.isFinite(verified.checked_at)||verified.checked_at<marker.started_ms||
    Number(verified.output)!==Number(r.output_number)||ms(verified.published_at)!==ms(r.published_at)||
    !present(r.platform_post_url)||!present(verified.remote))return false;
  if(r.platform==="Facebook"&&!String(verified.remote).startsWith(canary.account+"_"))return false;
  if(r.platform==="Instagram"&&!/^\d{6,35}$/.test(String(verified.remote)))return false;
  return exactGalleryFinalizationReadback(entry,entry,{remote_id:verified.remote,permalink:r.platform_post_url,published_at:verified.published_at});
}
export async function advanceVerifiedGalleryCanary(bucket,key,previousObject,previous,next){
  if(!previousObject?.etag||!previous||previous.id===next?.id||next?.version!==1||!idOk(next?.id))return false;
  // Replacing only the active pointer retains ALL immutable attempt/receipt
  // fences, and an ETag makes a concurrent admission fail closed.
  const written=await bucket.put(key,JSON.stringify(next),{
    onlyIf:{etagMatches:previousObject.etag},httpMetadata:{contentType:"application/json"}});
  return !!written&&same(await getMarker(bucket,key),next);
}

export async function runStagedGalleryRecovery(env,{now=Date.now,rest=(path,opts)=>supabaseRest(env,path,opts),
  read=async id=>(await factorySupabaseApprovalRows(env,[id])).get(id),
  lock=(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
  pulse=(stage,record)=>pulses[stage](env,record),
  promote=record=>studioPromoteDuePublishStatus(env,record),
  verifyBytes=scope=>verifyExpiredGalleryBytes(scope),
  reservation=(entry)=>readScheduleReservationLane(env,{content_profile_id:entry.profileId,platform:entry.row.platform}),
  atomic,
  owner=(entry,decision)=>verifyGalleryOwner(env,entry,decision),
  sourceOk=()=>studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env),
  backendOk=(platform)=>pipelineStageBackend(env,platform==="Instagram"?"AP0C":"FB0").mode==="python"&&
    (platform!=="Facebook"||!studioFacebookGraphPublishHeld(env))}={}) {
  if(env.STUDIO_3159_GALLERY_DISABLED==="true"||!sourceOk()||!env.STUDIO_MEDIA)return {status:"unavailable",reason:"canonical_source_required"};
  const at=now();
  if(!Number.isFinite(at)||at<=GALLERY_STAGE_CUTOFF)return {status:"skipped",reason:"cutoff"};
  const bucket=env.STUDIO_MEDIA;
  const canaryObject=await bucket.get(canaryKey);
  const canary=canaryObject?JSON.parse(await canaryObject.text()):null;
  if(canary && (!idOk(canary.id)||canary.version!==1))return {status:"blocked",reason:"canary_identity_unverified"};
  // Keep due slots since the protected outage cutoff discoverable; the exact
  // receipt, existing canary, reservation and provider fences still govern admission.
  const cutoff=windowsOutageFreshCutoff(GALLERY_STAGE_CUTOFF);
  const cursorObject=await bucket.get(discoveryKey);
  let cursor=null;
  if(cursorObject){try{const prior=JSON.parse(await cursorObject.text());if(prior?.version===1&&Number.isFinite(prior.observedAt)&&prior.observedAt<=at)cursor=prior.cursor;}catch{/* reset discovery only */}}
  const list=await rest(galleryDiscoveryPath(cutoff,at,cursor));
  if(!Array.isArray(list)||list.length>PAGE_SIZE||list.some(r=>!rowCursor(r)||!Number.isSafeInteger(r.output_number))||
     new Set(list.map(r=>r.airtable_record_id)).size!==list.length)throw Error("staged_gallery_inventory_unavailable");
  const load=async id=>{
    const entry=await read(id);
    if(!entry?.row)return null;
    const route=await rest("platform_outputs?airtable_record_id=eq."+encodeURIComponent(id)+"&select=id,fb_image_publish_mode,fb_resolved_publish_mode,updated_at&limit=2");
    if(!Array.isArray(route)||route.length!==1||route[0].id!==entry.row.id||route[0].updated_at!==entry.row.updated_at)return null;
    if(!Object.hasOwn(route[0],"fb_image_publish_mode")||!Object.hasOwn(route[0],"fb_resolved_publish_mode"))return null;
    entry.row.fb_image_publish_mode=route[0].fb_image_publish_mode;
    entry.row.fb_resolved_publish_mode=route[0].fb_resolved_publish_mode;
    return entry;
  };
  let previousVerified=false;
  if(canary){
    const verified=await getMarker(bucket,prefix+"verified/"+canary.id+".json");
    if(verified){
      const previous=await load(canary.id);
      const previousMarker=await getMarker(bucket,markerKey(canary.id));
      previousVerified=galleryCanaryCanAdvance(canary,previousMarker,verified,previous);
      if(!previousVerified)return {status:"blocked",reason:"previous_gallery_receipt_unverified"};
    }
  }
  const continuing=canary&&!previousVerified;
  const diagnostics=[];
  for(const candidate of (continuing?[{airtable_record_id:canary.id}]:list)) {
    const id=candidate.airtable_record_id;
    if(!idOk(id))continue;
    let outcome,phase="approval_lease",mayHaveWritten=false;
    let output=candidate.output_number??null;
    try {
      outcome=await lock(id,async()=>{
        phase="canonical_read";
        const entry=await load(id);
        output=entry?.row?.output_number??output;
        phase="fence_read";
        const marker=await getMarker(bucket,markerKey(id));
        if(marker&&!continuing)return {status:"skipped",reason:"existing_gallery_fence_requires_reconciliation"};
        if(!marker&&!untouchedGalleryInitial(entry?.record))return {status:"skipped",reason:"prior_attempt_or_dispatch_note"};
        const decision=stagedGalleryCandidate(entry,now(),marker);
        if(!decision.ok){
          if(!marker&&entry?.row?.assets_ready_count==null&&[11129,11130].includes(entry?.row?.output_number)&&env.STUDIO_3096_GALLERY_READY_COUNT_DISABLED!=="true"){
            phase="readiness_package_read";
            const slides=await rest(gallerySlidesPath(entry.row.output_number));
            const repaired=await repairGalleryReadyCount(entry,slides,now(),{load,rest,bucket,verifyBytes,
              phase:value=>{phase=value;},beforeWrite:()=>{mayHaveWritten=true;}});
            if(repaired)return repaired;
          }
          return {status:"skipped",reason:decision.reason};
        }
        const r=entry.row;
        phase="reservation_read";
        const laneState=await reservation(entry);
        // Outage-overdue galleries cannot enter AP0C/FB0 on the missed slot.
        // Book the next verified MAE reservation instead of parking forever.
        if(decision.initial&&decision.due<=cutoff){
          const booked=await commitScheduleMiss(env,entry,laneState,{nowMs:now(),rest,atomic,timeZone:entry.profileTimeZone});
          if(booked?.ok)return {status:"reservation_committed",output:r.output_number,scheduled_for:booked.scheduled_for,provider_calls:0,writes:booked.writes||0};
          return {status:"skipped",reason:"outage_overdue_requires_mae_reschedule"};
        }
        if(!committedGalleryReservation(entry,laneState)){
          if(decision.initial){
            const booked=await commitScheduleMiss(env,entry,laneState,{nowMs:now(),rest,atomic,timeZone:entry.profileTimeZone});
            if(booked?.ok)return {status:"reservation_committed",output:r.output_number,scheduled_for:booked.scheduled_for,provider_calls:0,writes:booked.writes||0};
          }
          return {status:"skipped",reason:"exact_committed_reservation_unverified"};
        }
        if(!backendOk(r.platform)||studioPublishDispatchTarget(entry.record)?.target!==(r.platform==="Instagram"?"AP0C":"FB0"))
          return {status:"skipped",reason:"native_python_route_unverified"};
        phase="package_fingerprint";
        const hash=await fingerprint(entry);
        if(marker&&marker.package_sha256!==hash)return {status:"skipped",reason:"package_revision_changed"};
        phase="slide_read";
        const slides=await rest("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([r.output_number]))+"&select=airtable_record_id,current_order,deleted_from_carousel,fields&order=current_order.asc,airtable_record_id.asc&limit=12");
        const verified=inspectNativeGalleryPublicationPackage(r,slides);
        if(!verified.eligible||!verified.applicable)return {status:"skipped",reason:verified.reason};
        if(decision.initial&&slides.some(s=>["IG_Child_Container_ID","FB_Photo_ID","IG_Child_Container_Response_JSON","FB_Photo_Response_JSON"].some(k=>present(s.fields?.[k])&& !["{}","[]"].includes(String(s.fields[k])))))
          return {status:"skipped",reason:"saved_child_evidence"};
        phase="destination_read";
        const evidence=await owner(entry,decision);
        if(!evidence?.account||marker&&marker.account!==evidence.account)return {status:"skipped",reason:"owner_or_destination_unverified"};
        if(continuing&&canary.account!==evidence.account)return {status:"blocked",reason:"canary_destination_changed"};
        phase="authority_reread";
        const latestBefore=await load(id);
        if(!latestBefore||!same(latestBefore.row,r)||await fingerprint(latestBefore)!==hash||
           !committedGalleryReservation(latestBefore,await reservation(latestBefore)))return {status:"blocked",reason:"authority_changed_before_stage"};
        phase="stage_fence_read";
        const stageKey=prefix+id+"/"+decision.stage+".json";
        if(!decision.initial&&!polls.has(decision.stage)&&await bucket.get(stageKey))return {status:"skipped",reason:"stage_already_entered_reconcile"};
        const slot=Math.floor(now()/FIVE);
        // Atomic global one-stage budget across isolates. No releasing on timeout.
        phase="tick_claim";mayHaveWritten=true;
        if(!await claim(bucket,prefix+"tick/"+slot+".json",{id,stage:decision.stage,slot}))return {status:"budget_used"};
        if(decision.initial){
          const next={version:1,id,account:evidence.account,at:now()};
          phase="canary_claim";
          const admitted=canary
            ? previousVerified&&await advanceVerifiedGalleryCanary(bucket,canaryKey,canaryObject,canary,next)
            : await claim(bucket,canaryKey,next);
          if(!admitted)return {status:"blocked",reason:"single_canary_already_reserved"};
          const proof={version:"3159-gallery-v1",output_record_id:id,profile_id:entry.profileId,due_ms:decision.due,
            asset_revision:r.asset_set_revision??null,package_sha256:hash,started_ms:now(),account:evidence.account,
            state:"dispatch_entered",...(decision.durableDue?{durable_due:true}:{}),...(decision.originalHold?{original_scheduled_hold:true}:{}),...(decision.auditedRebook?{audited_mae_rebook:true}:{}),requires_provider_reconciliation_before_reentry:true};
          phase="initial_fence_claim";
          if(!await claim(bucket,markerKey(id),proof))return {status:"blocked",reason:"initial_fence_unverified"};
          phase="status_promotion";
          if(r.publish_status!=="Ready to Publish")await promote(entry.record);
          const latest=await load(id);
          if(!latest||latest.row.publish_status!=="Ready to Publish"||await fingerprint(latest)!==hash||
              !stagedGalleryCandidate(latest,now(),null).ok||
              !committedGalleryReservation(latest,await reservation(latest)))return {status:"blocked",reason:"fresh_promotion_unverified"};
          entry.record=latest.record;
        } else if(!polls.has(decision.stage)&&!await claim(bucket,stageKey,{id,stage:decision.stage,due_ms:decision.due,package_sha256:hash}))
          return {status:"blocked",reason:"stage_fence_unverified"};
        // No fallback webhook, AP4R/FB2R caption-only match, retry/reset, or
        // general publisher call. Runner retains exact stage eligibility.
        // For finalization the provider evidence was obtained from the exact
        // owned remote ID before the existing status-only Runner call.
        phase="provider_stage";
        const result=await pulse(decision.stage,entry.record);
        if(evidence.receipt){
          const after=await load(id),v=after?.row;
          const verified=exactGalleryFinalizationReadback(entry,after,evidence.receipt);
          if(verified&&await claim(bucket,prefix+"verified/"+id+".json",{id,output:r.output_number,remote:evidence.receipt.remote_id,published_at:v.published_at,checked_at:now()}))
            return {status:"verified_publication",output:r.output_number,stage:decision.stage};
          return {status:"finalization_unconfirmed_no_replay",output:r.output_number};
        }
        return {status:result?.ok===false?"stage_unconfirmed":"stage_returned",stage:decision.stage,output:r.output_number,
          skipped:!!result?.skipped};
      });
    }catch(error){
      const reason=phase==="approval_lease"&&error?.code==="OUTPUT_APPROVAL_LOCK_BUSY"?"approval_lease_busy":phase+"_unavailable";
      // Before any admission/repair write, an unrelated candidate must not
      // monopolize discovery. A continuing canary or ambiguous write stops.
      if(continuing||mayHaveWritten)return {status:"stage_unconfirmed",reason,output};
      outcome={status:"skipped",reason};
    }
    if(outcome.status!=="skipped")return outcome;
    if(continuing)return {status:"blocked",reason:outcome.reason||"active_gallery_receipt_pending"};
    diagnostics.push({output:candidate.output_number,reason:outcome.reason||"candidate_unverified"});
  }
  const advanced=await saveGalleryDiscoveryCursor(bucket,cursorObject,list,at).catch(()=>false);
  return {status:"no_eligible_gallery",inspected:list.length,cursor_advanced:advanced,candidates:diagnostics};
}
