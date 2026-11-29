// #3096: only the six independently audited, already approved native galleries.
import { planAuditedEarlyHoldMaeReschedule } from "./approved-publish-flow.mjs";
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
export const EXPLICIT_GALLERY_HOLD_EVIDENCE="Studio_Explicit_Gallery_Hold_Evidence_3096";
const exact=new Map([[10395,"recBr7LBeegx0jBz3"],[10396,"recbcJJ2oqJsBiDgG"],[10416,"recwhWDbOaVitRWop"],[10420,"recNimqvFhPcQA6Ys"],[10424,"rec5rWGZ6TuLtLu44"],[10427,"recqpfjbIQQrRZ4ZO"]]);
const ms=v=>Date.parse(String(v||""));
const same=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const has=v=>v!=null&&String(v).trim()!=="";
const bad=reason=>({ok:false,reason});
const rid=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v||""));
const response=v=>v!=null&&v!==false&&(typeof v==="object"?Object.keys(v).length>0:!["","null","{}","[]"].includes(String(v).trim()));
export function explicitGalleryHoldMaeEvidence(entry,nowMs){
  const r=entry?.row,f=entry?.record?.fields,b=r?.error_messages,e=b?.[EXPLICIT_GALLERY_HOLD_EVIDENCE];
  if(!r||!f||!e||e.version!=="issue-3096-explicit-gallery-hold-v1"||exact.get(r.output_number)!==r.airtable_record_id||
    entry.record.id!==r.airtable_record_id||entry.profileId!=="recgtK8Z7eNADNtVy"||!r.content_item_id||!r.content_profile_id||
    e.output_record_id!==r.airtable_record_id||e.output_number!==r.output_number||e.profile_record_id!==entry.profileId||
    e.platform!==r.platform||e.output_type!==r.platform_output_type||e.content_item_id!==r.content_item_airtable_id||
    e.media_audit_commit!=="91f263b634e0ef69a0ae5a9dc22415343af74a12"||e.media_audit_run!=="46273389681"||
    !/^\d{8,15}$/.test(String(e.fence_audit_run))||e.owner_audit_run!=="46235526943"||
    e.owner_verified!==true||e.initial_fence_observation!=="not_found")return bad("explicit_gallery_audit_identity_unverified");
  if(!((r.platform==="Facebook"&&r.platform_output_type==="Facebook Photo Set"&&b.FB_Resolved_Publish_Mode==="Multi-Photo Collage"&&r.fb_publish_status==="Ready for Assets")||
    (r.platform==="Instagram"&&r.platform_output_type==="Instagram Carousel"&&r.ig_carousel_status==="Ready for Asset Prep"))||
    r.render_status!=="Native Photo Route"||r.output_status!=="Approved for Publishing"||r.review_status!=="Approved"||
    !["Ready to Schedule","Ready to Publish"].includes(r.publish_status)||r.publish_method!=="Automated"||r.do_not_publish!==false||
    r.auto_publish_enabled!==true||r.test_run_id||r.published_at||r.platform_post_url||r.publish_hold_reason||r.publish_hold_set_at||r.publish_hold_released_at||
    b.SM_Factory_Supabase_Approval_Receipt||b.Studio_Overdue_MAE_Recovery_Receipt||b.SM_3159_Outage_MAE_Receipt||
    b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||renderingReviewHoldPresent(k=>f[k]??b[k]))return bad("explicit_gallery_approval_unverified");
  const match=/^held until (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)$/.exec(String(b.Studio_Publish_Dispatch_Note||""));
  const approved=ms(b.Review_Decision_At),dispatch=ms(b.Studio_Publish_Dispatch_At),due=ms(r.scheduled_post_date);
  if(!match||!Number.isFinite(nowMs)||!Number.isFinite(due)||due>=nowMs||!same(match[1],r.scheduled_post_date)||
    !same(e.approved_at,b.Review_Decision_At)||!same(e.dispatch_at,b.Studio_Publish_Dispatch_At)||!same(e.original_slot,r.scheduled_post_date)||
    (has(r.studio_scheduled_at)&&!same(r.studio_scheduled_at,r.scheduled_post_date))||
    !Number.isFinite(approved)||!Number.isFinite(dispatch)||dispatch<approved||dispatch-approved>30000||due<=dispatch+900000||
    Number(b.Studio_Publish_Dispatch_Count)!==1||b.Studio_Early_Hold_Recovery_Proof!=="issue-2340-scheduled-hold-v1"||
    !same(b.Studio_Early_Hold_Original_Dispatch_At,b.Studio_Publish_Dispatch_At)||!same(b.Studio_Early_Hold_Original_Scheduled_At,r.scheduled_post_date))return bad("explicit_gallery_original_hold_changed");
  if(response(r.platform_publish_response)||response(r.platform_publish_response_text)||
    ["Publish_Locked_By","Publish_Locked_At","IG_Story_Locked_By","IG_Story_Locked_At","Publish_Error_Stage","Publish_Error_Message","Manual_Published_URL"].some(k=>has(b[k])))return bad("explicit_gallery_prior_native_evidence");
  if(e.approved_caption!==r.output_caption||!r.output_caption||e.asset_revision!==(r.asset_set_revision??null)||
    r.aspect_ratio!=="4:5"||r.selected_clip_count!==4||r.image_count!==4||r.assets_ready_count!==4||
    !Array.isArray(e.slides)||e.slides.length!==4||new Set(e.slides.map(s=>s.id)).size!==4||
    new Set(e.slides.map(s=>s.sha256)).size!==4||
    e.slides.some((s,i)=>!rid(s.id)||!rid(s.family)||!/^[a-f0-9]{64}$/.test(String(s.sha256))||
      s.url!=="https://media.chicagoshining.com/studio/previews/lettered/"+r.airtable_record_id+"/"+i+".jpg"||
      s.url!==(r.selected_assets?.selected_clips?.[i]?.url||r.selected_assets?.selected_clips?.[i]?.src)||
      s.url!==(r.render_clip_list?.[i]?.url||r.render_clip_list?.[i]?.src)))return bad("explicit_gallery_audited_media_changed");
  const gate=planAuditedEarlyHoldMaeReschedule(entry.record,{nowMs,timeZone:entry.profileTimeZone,horizonDays:30,laneOccupiedMs:[],platformOccupiedMs:[],occupancyComplete:true});
  return gate.ok?{ok:true}:bad(gate.reason);
}
// Recheck exact ordered package and current source ownership before scheduling.
export async function verifyExplicitGalleryPackage(entry,rest){
  const r=entry.row,e=r.error_messages[EXPLICIT_GALLERY_HOLD_EVIDENCE];
  const slides=await rest("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([r.output_number]))+"&select=airtable_record_id,current_order,deleted_from_carousel,fields&order=current_order.asc,airtable_record_id.asc&limit=12");
  if(!inspectNativeGalleryPublicationPackage(r,slides).eligible||slides.length!==4||
    slides.some((s,i)=>s.airtable_record_id!==e.slides[i].id||s.fields["Google Drive File ID"]!==e.slides[i].drive||
      s.fields.Asset_Family_Key!==e.slides[i].family||s.fields["Final Image URL"]!==e.slides[i].url||
      ["IG_Carousel_Child_Container_ID","IG_Child_Container_ID","FB_Photo_ID","Platform_Media_ID"].some(k=>has(s.fields[k]))))return false;
  const ids=e.slides.map(s=>s.family);
  const assets=await rest("media_assets?airtable_record_id=in.("+ids.join(",")+")&select=airtable_record_id,active,do_not_use,asset_status,metadata&limit=5");
  return Array.isArray(assets)&&assets.length===4&&new Set(assets.map(a=>a.airtable_record_id)).size===4&&
    assets.every(a=>ids.includes(a.airtable_record_id)&&a.active===true&&a.do_not_use===false&&a.asset_status==="Available"&&a.metadata?.rights_status==="Owned");
}
