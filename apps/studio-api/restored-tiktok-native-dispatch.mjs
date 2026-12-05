// Invoked ONLY by the already checked, immutable initial-fence capability.
// No skipped-stage fallback and no retry of an ambiguous provider call.
import {historicalSame} from "./historical-backlog-mae.mjs";
import {ordinaryTikTokPhotoMatches} from "./ordinary-tiktok-photo-guard.mjs";
const initial=(r)=>["","Waiting for Schedule","Ready for Assets"].includes(String(r?.tiktok_draft_status||""));
const omitArm=r=>Object.fromEntries(Object.entries(r||{}).filter(([k])=>!["updated_at","publish_status","tiktok_draft_status"].includes(k)));
const denied=skipped=>({ok:false,skipped,target:"TTD0"});
const f=(e,k)=>e?.record?.fields?.[k];
const identityFields=["id","airtable_record_id","output_number","content_profile_id","content_item_id","content_item_airtable_id",
 "platform","platform_output_type","review_status","output_status","publish_method","do_not_publish","auto_publish_enabled",
 "published_at","platform_post_url","scheduled_post_date","studio_scheduled_at","selected_assets","render_clip_list",
 "asset_set_revision","selected_clip_count","image_count","image_output_selected","tiktok_9x16_ready_count",
 "asset_aspect_family","tiktok_draft_type","output_caption","output_title","publish_hold_reason","test_run_id"];
export function exactPreparedRestoredPhotos(before,after){
 const r=before?.row,a=after?.row,p=r?.error_messages?.Studio_3096_TikTok_Original_Links_v1;
 if(!r||!a||!p||after.profileId!==before.profileId||
    !identityFields.every(k=>historicalSame(r[k],a[k]))||
    !historicalSame(p,a.error_messages?.Studio_3096_TikTok_Original_Links_v1)||
    !historicalSame(r.error_messages?.["Carousel Slides"],a.error_messages?.["Carousel Slides"])||
    !historicalSame(r.error_messages?.Studio_3096_Historical_Qualification,a.error_messages?.Studio_3096_Historical_Qualification)||
    !historicalSame(r.error_messages?.Studio_3096_Historical_MAE_Receipt,a.error_messages?.Studio_3096_Historical_MAE_Receipt)||
    a.tiktok_draft_status!=="Ready for Delivery"||a.publish_status!=="Ready to Publish"||
    f(after,"TikTok_Draft_Publish_ID")||f(after,"TikTok_Draft_Response_JSON")||a.platform_publish_response||a.platform_publish_response_text||
    f(after,"Publish_Locked_By")||f(after,"Publish_Locked_At"))return false;
 let list=f(after,"TikTok_Draft_Assets_JSON");
 try{if(typeof list==="string")list=JSON.parse(list);}catch{return false;}
 if(!Array.isArray(list))return false;
 const expected=p.sources.map(x=>x.url),cover=f(after,"Thumbnail_URL");
 const designed=r.thumbnail_url;
 if(typeof designed!=="string"||!/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/thumbnails\/[A-Za-z0-9_-]+\/cover-9x16\.png$/.test(designed))return false;
 if(cover!=="https://media.chicagoshining.com/publish/platform-output-"+r.output_number+"/cover.jpg")return false;
 return historicalSame(list,[cover,...expected])&&new Set(list).size===list.length;
}
export function exactPreparedOrdinaryPhotos(before,after){
 const r=before?.row,a=after?.row,p=f(before,"SM_Factory_Supabase_Approval_Receipt"),urls=p?.tiktok_photo_package?.identity?.[7]?.map(c=>c[3]);
 if(!r||!a||!Array.isArray(urls)||!ordinaryTikTokPhotoMatches(before)||after.profileId!==before.profileId||
    !identityFields.every(k=>historicalSame(r[k],a[k]))||
    !historicalSame(p,f(after,"SM_Factory_Supabase_Approval_Receipt"))||
    !historicalSame(r.error_messages?.Studio_3096_Historical_Qualification,a.error_messages?.Studio_3096_Historical_Qualification)||
    !historicalSame(r.error_messages?.Studio_3096_Historical_MAE_Receipt,a.error_messages?.Studio_3096_Historical_MAE_Receipt)||
    a.tiktok_draft_status!=="Ready for Delivery"||a.publish_status!=="Ready to Publish"||
    f(after,"TikTok_Draft_Publish_ID")||f(after,"TikTok_Draft_Response_JSON")||a.platform_publish_response||a.platform_publish_response_text||
    f(after,"Publish_Locked_By")||f(after,"Publish_Locked_At"))return false;
 let list=f(after,"TikTok_Draft_Assets_JSON");try{if(typeof list==="string")list=JSON.parse(list);}catch{return false;}
 const cover=f(after,"Thumbnail_URL");
 if(urls.length>1&&cover!=="https://media.chicagoshining.com/publish/platform-output-"+r.output_number+"/cover.jpg")return false;
 const expected=urls.length===1?urls:[cover,...urls];
 return Array.isArray(list)&&historicalSame(list,expected)&&new Set(list).size===list.length;
}
export async function dispatchRestoredNativeTikTok(entry,gate,{read,arm,validate,photoReady,pulse,now=Date.now,tickCurrent=()=>true,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}){
 const r=entry?.row;
 if(!gate?.photoCount||!r||(!initial(r)&&!(gate.ordinaryPhoto&&r.tiktok_draft_status==="Not Selected"))||!tickCurrent())return denied("native_tiktok_capability_invalid");
 try{
   const latest=await read(r.airtable_record_id);
   const g=validate(latest,now());
   if(!g.ok||g.photoCount!==gate.photoCount||latest.profileId!==entry.profileId||
      !historicalSame(latest.row,r)||!await photoReady(latest)||!tickCurrent())return denied("native_tiktok_source_changed");
   if(r.tiktok_draft_status!=="Ready for Assets"||r.publish_status!=="Ready to Publish"){
     const result=await arm(latest.row);
     if(!Array.isArray(result)||result.length!==1||result[0].id!==r.id)return denied("native_tiktok_arm_unconfirmed");
   }
   const armed=await read(r.airtable_record_id),armedGate=validate(armed,now());
   if(!armedGate.ok||armedGate.photoCount!==gate.photoCount||armed.profileId!==entry.profileId||
      armed.row.tiktok_draft_status!=="Ready for Assets"||armed.row.publish_status!=="Ready to Publish"||
      !historicalSame(omitArm(r),omitArm(armed.row))||!tickCurrent())return denied("native_tiktok_arm_changed");
   const prep=await pulse("ttd0",armed.record);
   if(!prep?.ok||prep.skipped||!prep.needs_init)return prep||denied("native_tiktok_prepare_unconfirmed");
   const prepared=await read(r.airtable_record_id);
   if(!tickCurrent()||!(gate.ordinaryPhoto?exactPreparedOrdinaryPhotos(armed,prepared):exactPreparedRestoredPhotos(armed,prepared)))return denied("native_tiktok_prepared_manifest_unverified");
   // TTD1 has the existing durable handoff-claim contract. No second call on
   // any error, skip or response ambiguity. The original R2 fence is retained.
   const init=await pulse("ttd1",prepared.record);
   if(!init?.ok||init.skipped||!init.needs_poll)return init||denied("native_tiktok_init_unconfirmed");
   await wait(8000);
   const poll=await pulse("ttd2",prepared.record);
   if(!poll?.ok||poll.skipped||!poll.needs_email)return poll||denied("native_tiktok_poll_unconfirmed");
   return await pulse("ttd3",prepared.record);
 }catch{return denied("native_tiktok_dispatch_unconfirmed_no_replay");}
}
