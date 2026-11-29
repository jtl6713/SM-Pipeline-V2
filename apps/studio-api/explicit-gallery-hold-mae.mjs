// #3096: only the independently audited, already approved native galleries.
import { planAuditedEarlyHoldMaeReschedule } from "./approved-publish-flow.mjs";
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";
import { renderingReviewHoldPresent } from "./rendering-review-publication-hold.mjs";
export const EXPLICIT_GALLERY_HOLD_EVIDENCE="Studio_Explicit_Gallery_Hold_Evidence_3096";
const exact=new Map([[10038,"recFFqtIBJ5SDiyH7"],[10395,"recBr7LBeegx0jBz3"],[10396,"recbcJJ2oqJsBiDgG"],[10416,"recwhWDbOaVitRWop"],[10420,"recNimqvFhPcQA6Ys"],[10424,"rec5rWGZ6TuLtLu44"],[10427,"recqpfjbIQQrRZ4ZO"]]);
const CLOUD_GATE=Object.freeze({number:10038,record:"recFFqtIBJ5SDiyH7",profile:"recT2rbKX3MF7cVFU",item:"rech2nFqqgXBSunCA",mediaCommit:"258337c5976c7ba8a14bf36c9733ea884622147c",mediaRun:"46302728876",fenceRun:"46302728876",
  approved:"2026-11-17T03:33:54.425Z",dispatch:"2026-11-17T03:33:56.261Z",slot:"2026-11-26T11:30:00.000Z",
  slides:[
    ["recXLf8gvgEDyfSmN","recmDbf8CrGDZjABx","1ciUYGI4xaV1gk3M74DQYsBFCOJxv6Qne","0e795ab50ea3d5ef200df1503418e1e4ff5a56148d15e897a4d31ae05062d755"],
    ["recINWz6uarT0TpkU","recwMoE0hUZyj5eCj","1ZLD-F-ZV2YHN3Lur4c2FEAj12v2h4n5z","2b8e7d72679e211b72e6a7f2b9d81a9c34a303317aba2fb6c086a70a90855616"],
    ["recxtnzb8xNB497yp","recWZ08N6TvtBMEz1","1i0K8bgnjUTC6AThahIgKPH8GaH6QrNGS","ce61f7aee48f059e0f74e4247c01d508a84b047de57fd28946bb912372251a24"],
    ["recqQa2szpVeoKrcu","rec7g876W9P2lnTqq","1Aq5iwKW_cBAmx_w1ZeMBROqhlNbE2I1y","893f4655167955f846861f383386e1a7f96c5576af2ce195c35f446d87b43048"]
  ]});
const ms=v=>Date.parse(String(v||""));
const same=(a,b)=>Number.isFinite(ms(a))&&ms(a)===ms(b);
const has=v=>v!=null&&String(v).trim()!=="";
const bad=reason=>({ok:false,reason});
const rid=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v||""));
const response=v=>v!=null&&v!==false&&(typeof v==="object"?Object.keys(v).length>0:!["","null","{}","[]"].includes(String(v).trim()));
export function explicitGalleryHoldMaeEvidence(entry,nowMs){
  const r=entry?.row,f=entry?.record?.fields,b=r?.error_messages,e=b?.[EXPLICIT_GALLERY_HOLD_EVIDENCE];
  const cloud=r?.output_number===CLOUD_GATE.number;
  const audit=cloud?CLOUD_GATE:{profile:"recgtK8Z7eNADNtVy",mediaCommit:"91f263b634e0ef69a0ae5a9dc22415343af74a12",mediaRun:"46273389681"};
  if(!r||!f||!e||e.version!=="issue-3096-explicit-gallery-hold-v1"||exact.get(r.output_number)!==r.airtable_record_id||
    entry.record.id!==r.airtable_record_id||entry.profileId!==audit.profile||!r.content_item_id||!r.content_profile_id||
    e.output_record_id!==r.airtable_record_id||e.output_number!==r.output_number||e.profile_record_id!==entry.profileId||
    e.platform!==r.platform||e.output_type!==r.platform_output_type||e.content_item_id!==r.content_item_airtable_id||
    e.media_audit_commit!==audit.mediaCommit||e.media_audit_run!==audit.mediaRun||
    !/^\d{8,15}$/.test(String(e.fence_audit_run))||e.owner_audit_run!=="46235526943"||
    e.owner_verified!==true||e.initial_fence_observation!=="not_found")return bad("explicit_gallery_audit_identity_unverified");
  if(cloud){
    const restored=b.Studio_3096_Reconstructed_Gallery_Package_v1;
    if(r.airtable_record_id!==CLOUD_GATE.record||r.content_item_airtable_id!==CLOUD_GATE.item||
      r.platform!=="Facebook"||r.platform_output_type!=="Facebook Photo Set"||
      r.output_title!=="Cloud Gate Angles"||e.fence_audit_run!==CLOUD_GATE.fenceRun||
      e.approved_at!==CLOUD_GATE.approved||e.dispatch_at!==CLOUD_GATE.dispatch||e.original_slot!==CLOUD_GATE.slot||
      restored?.version!==1||restored.output_number!==CLOUD_GATE.number||restored.approval_unchanged!==true||
      restored.publication_authorized!==false||restored.mae_committed!==false||
      restored.original_row_hash!=="15d761c082eb2b8b3425c5fc97a5c904"||
      restored.byte_audit_run!=="46302646497"||restored.byte_audit_commit!=="154d22e6646fe29b7529cd95bfafe833111d45a0"||
      r.selected_assets?.authority!=="issue3096_restored_existing_final_approved_slide_inventory"||
      !Array.isArray(e.slides)||!Array.isArray(restored.slides)||e.slides.length!==4||restored.slides.length!==4||
      CLOUD_GATE.slides.some(([id,family,drive,sha256],i)=>{
        const a=e.slides[i],v=restored.slides[i];
        return !a||!v||a.id!==id||a.family!==family||a.drive!==drive||a.sha256!==sha256||
          v.id!==id||v.family!==family||v.drive!==drive||v.sha256!==sha256||v.url!==a.url||v.width!==1080||v.height!==1350;
      }))return bad("cloud_gate_reconstructed_package_unverified");
  }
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
  const cloud=r.output_number===CLOUD_GATE.number;
  const assets=await rest("media_assets?airtable_record_id=in.("+ids.join(",")+")&select=airtable_record_id,active,do_not_use,asset_status,metadata"+(cloud?",google_drive_file_id":"")+"&limit=5");
  return Array.isArray(assets)&&assets.length===4&&new Set(assets.map(a=>a.airtable_record_id)).size===4&&
    assets.every(a=>ids.includes(a.airtable_record_id)&&a.active===true&&a.do_not_use===false&&a.asset_status==="Available"&&a.metadata?.rights_status==="Owned"&&
      (!cloud||(a.metadata?.content_profile_airtable_id===CLOUD_GATE.profile&&a.metadata?.location==="Cloud Gate, Millennium Park, Chicago"&&
      CLOUD_GATE.slides.some(([,family,drive])=>a.airtable_record_id===family&&a.google_drive_file_id===drive))));
}
