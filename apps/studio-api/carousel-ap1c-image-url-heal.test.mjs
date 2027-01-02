import test from "node:test";
import assert from "node:assert/strict";
import {
  carouselAp1cImageUrlSticky,
  carouselAp1cImageUrlHealPatch,
  carouselAp1cImageUrlHealCooling,
  AP1C_IMAGE_URL_HEAL_RECEIPT,
  carouselAp1cMediaDecision, carouselAp1cApprovalReason, studioHealIgCarouselAp1cImageUrl,publicJpegAvailable,verifyPublicSources,exactExternalHeadR2Proof,externalPriorityCandidates,AP1C_PUBLIC_HEAD_TTL_MS,
} from "./carousel-ap1c-image-url-heal.mjs";
import { deskHealOutputFilter } from "./supabase-pipeline-reads.mjs";
import { AP1C_PUBLIC_HEAD_OBSERVATIONS,AP1C_PUBLIC_HEAD_PRIORITY,AP1C_EXACT_CASE_PUBLIC_HEADS } from "./carousel-ap1c-external-head-5787.mjs";
import { LEGACY_ORIGIN_ROSTER, LEGACY_ORIGIN_PUBLIC_HEADS, legacyOriginPriorities, legacyOriginAdvance, legacyOriginSettlement, legacyOriginHead } from "./carousel-legacy-origin-4874.mjs";

const sticky = {
  airtable_record_id: "recPqnG5yxu0TD3E4",
  output_number: 10010,
  platform: "Instagram",
  platform_output_type: "Instagram Carousel",
  ig_carousel_status: "Assets Ready",
  test_run_id: null,
  published_at: null,
  platform_post_url: null,
  error_messages: {
    IG_Carousel_Error_Message:
      "AP1C child creation failed for slide 1. HTTP 400: (#100) The parameter image_url is required",
    IG_Carousel_Error_Stage: "AP1C Child Creation",
  },
};

test("carouselAp1cImageUrlSticky matches Graph image_url Assets Ready tips", () => {
  assert.equal(carouselAp1cImageUrlSticky(sticky), true);
  assert.equal(carouselAp1cImageUrlSticky({
    ...sticky,
    error_messages: { IG_Carousel_Error_Message: "rate limit" },
  }), false);
  assert.equal(carouselAp1cImageUrlSticky({
    ...sticky,
    ig_carousel_status: "Children Processing",
  }), false);
});

test("carouselAp1cImageUrlHealPatch clears sticky error and stamps receipt", () => {
  const patch = carouselAp1cImageUrlHealPatch(sticky, Date.parse("2026-12-06T08:00:00Z"));
  assert.ok(patch);
  assert.equal(patch.body.ig_carousel_status, "Assets Ready");
  assert.equal(patch.body.error_messages.IG_Carousel_Error_Message, "");
  assert.equal(patch.body.error_messages.IG_Carousel_Error_Stage, "");
  assert.equal(patch.body.error_messages[AP1C_IMAGE_URL_HEAL_RECEIPT].output_number, 10010);
});

test("carouselAp1cImageUrlHealPatch skips tips still in heal cooldown", () => {
  const cooling = {
    ...sticky,
    error_messages: {
      ...sticky.error_messages,
      [AP1C_IMAGE_URL_HEAL_RECEIPT]: { at: "2026-12-06T07:30:00.000Z" },
    },
  };
  assert.equal(carouselAp1cImageUrlHealCooling(cooling, Date.parse("2026-12-06T08:00:00Z")), true);
  assert.equal(carouselAp1cImageUrlHealPatch(cooling, Date.parse("2026-12-06T08:00:00Z")), null);
});

test("instagram_ap1c_ready desk excludes sticky image_url errors", () => {
  const filter = deskHealOutputFilter("instagram_ap1c_ready");
  assert.match(filter, /ig_carousel_status=eq\.Assets%20Ready/);
  assert.match(filter, /image_url%20is%20required/);
  // PostgREST or=() requires column.not.ilike — not.column.ilike → PGRST100.
  assert.match(filter, /error_messages->>IG_Carousel_Error_Message\.not\.ilike/);
  assert.doesNotMatch(filter, /not\.error_messages->>IG_Carousel_Error_Message\.ilike/);
});

const now=Date.parse("2026-12-28T08:00:00Z");
function fixture(){
  const row={...structuredClone(sticky),do_not_publish:false,publish_hold_reason:null,
    review_status:"Approved",output_status:"Approved for Publishing",publish_status:"Ready to Publish",
    publish_method:"Automated",auto_publish_enabled:true,scheduled_post_date:"2026-12-27T08:00:00Z",publish_retry_eligible:true,
    selected_clip_count:2,error_messages:{...sticky.error_messages,IG_Carousel_Retry_Count:1,IG_Carousel_Children_Ready_Count:0}};
  const clips=[1,2].map(i=>({order:i,url:"https://media.chicagoshining.com/studio/previews/source/"+i+".jpg",
    googleDriveFileId:"sourceMediaFile"+String(i).repeat(5),mediaAssetRecordId:"rec"+String(i).repeat(14)}));
  row.selected_assets={selected_clips:clips};row.render_clip_list=structuredClone(clips);
  const slides=clips.map(c=>({deleted_from_carousel:false,current_order:c.order,fields:{
    "Slide Number":c.order,"Platform Output":[row.airtable_record_id],PO_Output_ID:[row.output_number],
    "Final Image URL":c.url,Asset_4x5_Public_URL:c.url,Asset_4x5_Public_Status:"Ready",
    "Google Drive File ID":c.googleDriveFileId,Asset_Family_Key:c.mediaAssetRecordId,
    Shared_Asset_Approved:true,"Approved For Final":true,IG_Public_Asset_URL:c.url,IG_Public_Asset_Status:"Ready",
    IG_Child_Container_Attempt_Count:c.order===1?1:0,IG_Child_Container_Status:c.order===1?"Retry Pending":"Not Created",
  }}));
  return {row,slides};
}
test("#4874 AP1C accepts only a genuinely complete approved package; a no-op placeholder is not proof",()=>{
 const {row,slides}=fixture();
 assert.equal(carouselAp1cMediaDecision(row,slides,now).stage,"Assets Ready");
 assert.equal(carouselAp1cMediaDecision(row,[],now).reason,"native_gallery_slide_count_mismatch");
 assert.equal(carouselAp1cMediaDecision({...row,do_not_publish:true},slides,now).ok,false);
 assert.equal(carouselAp1cMediaDecision({...row,review_status:"Pending Review"},slides,now).ok,false);
 assert.equal(carouselAp1cMediaDecision({...row,error_messages:{...row.error_messages,IG_Carousel_Parent_Container_ID:"123456789"}},slides,now).ok,false);
});
test("#4874 missing staged asset routes to existing AP0C only after definite rejection without saved children",()=>{
 const {row,slides}=fixture();slides[0].fields.IG_Public_Asset_URL="";
 assert.equal(carouselAp1cMediaDecision(row,slides,now).stage,"Ready for Asset Prep");
 slides[1].fields.IG_Child_Container_ID="123456789";
 assert.equal(carouselAp1cMediaDecision(row,slides,now).reason,"saved_or_ambiguous_child_activity");
 delete slides[1].fields.IG_Child_Container_ID;
 assert.equal(carouselAp1cMediaDecision({...row,error_messages:{...row.error_messages,IG_Carousel_Retry_Count:2}},slides,now).ok,false);
 slides[0].fields.IG_Child_Container_Response_JSON='{"id":"123456789","error":"image_url is required"}';
 assert.equal(carouselAp1cMediaDecision(row,slides,now).ok,false);
});
test("#4874 bounded owner rotates an unverified package and never clears error on a failed CDN check",async()=>{
 const {row,slides}=fixture(),store=new Map(),reads=[],writes=[];
 const env={STUDIO_WRITE_SOURCE:"supabase",SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture",
 STUDIO_MEDIA:{get:async key=>store.has(key)?{text:async()=>store.get(key)}:null,put:async(key,body)=>{store.set(key,body);return {etag:"stored"};}}};
 const opts={nowMs:now,lock:async(_id,fn)=>fn(),read:async path=>{
   reads.push(path);
   if(path.includes("output_number=gt.0"))return [{airtable_record_id:row.airtable_record_id,output_number:row.output_number}];
   if(path.includes("output_number=gt."+row.output_number))return [];
   if(path.startsWith("carousel_slides?"))return slides;
   if(path.includes("airtable_record_id=eq."))return [row];
   throw Error("unexpected read");
 },verifyPublic:async()=>false,write:async(...args)=>{writes.push(args);return [{airtable_record_id:row.airtable_record_id}];}};
 const first=await studioHealIgCarouselAp1cImageUrl(env,opts);
 assert.equal(first.deferred[0].reason,"public_source_head_unverified");assert.equal(writes.length,0);assert.equal(reads.length,3);
 const key="studio/state/recovery-4874/ap1c-image-url-cursor-v2.json";
 const observed=JSON.parse(store.get(key));assert.equal(observed.last_observation.reason,"public_source_head_unverified");assert.equal(observed.recent.length,1);
 assert.equal(observed.recent[0].output_number,row.output_number);
 const second=await studioHealIgCarouselAp1cImageUrl(env,opts);
 assert.deepEqual(second.healed,[]);assert.equal(reads.length,4);
 assert.equal(JSON.parse(store.get(key)).last_observation.outcome,"empty");
 assert.equal(JSON.parse(store.get(key)).recent.length,1);
 const third=await studioHealIgCarouselAp1cImageUrl(env,{...opts,verifyPublic:async()=>true});
 assert.equal(third.healed[0].stage,"Assets Ready");assert.equal(writes.length,1);
 assert.equal(writes[0][1].body.error_messages[AP1C_IMAGE_URL_HEAL_RECEIPT].proof,"exact_existing_approved_ig_assets");
 assert.ok(writes[0][1].guardReceiptKeys.includes("Publish_Locked_By"));
 const final=JSON.parse(store.get(key));assert.equal(final.last_observation.outcome,"rearmed");
 assert.equal(final.recent.length,1);assert.equal(final.recent[0].reason,"exact_existing_approved_ig_assets");
 assert.equal(JSON.stringify(final).includes("https://"),false);
});

test("#4874 AP1C retained activity is a bounded unique-ID observation, not provider success",async()=>{
 const {row,slides}=fixture(),key="studio/state/recovery-4874/ap1c-image-url-cursor-v2.json",store=new Map(),reads=[],writes=[];
 const history=Array.from({length:45},(_,i)=>({output_number:9000+i,at:new Date(now-1000).toISOString(),outcome:"deferred",reason:"approval_or_hold_changed",unsafe:"not retained"}));
 history.push({...history[44],reason:"changed_or_cooldown"});
 store.set(key,JSON.stringify({schema:1,last:0,recent:history}));
 const env={STUDIO_WRITE_SOURCE:"supabase",SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture",STUDIO_MEDIA:{get:async k=>store.has(k)?{text:async()=>store.get(k)}:null,put:async(k,body)=>{store.set(k,body);return {etag:"stored"};}}};
 const result=await studioHealIgCarouselAp1cImageUrl(env,{nowMs:now,lock:async(id,fn)=>fn(),read:async path=>{
   reads.push(path);return path.includes("output_number=gt.")?[{airtable_record_id:row.airtable_record_id,output_number:row.output_number}]:path.startsWith("carousel_slides?")?slides:[row];
 },verifyPublic:async()=>true,write:async(...args)=>{writes.push(args);return null;}});
 assert.equal(result.deferred[0].reason,"conditional_rearm_unconfirmed");
 const observed=JSON.parse(store.get(key));
 assert.ok(observed.recent.length<=40);assert.equal(new Set(observed.recent.map(r=>r.output_number)).size,observed.recent.length);
 assert.equal(observed.last_observation.outcome,"deferred");assert.equal(observed.last_observation.reason,"conditional_rearm_unconfirmed");
 assert.equal(JSON.stringify(observed).includes("unsafe"),false);assert.equal(reads.length,3);assert.equal(writes.length,1);
});

test("#4874 AP1C precise eligibility diagnostics preserve every approval and hold guard",()=>{
 const {row,slides}=fixture();
 for(const [patch,reason] of [
   [{do_not_publish:true},"publication_explicitly_disabled"],[{do_not_publish:null},"publication_permission_unknown"],
   [{publish_hold_reason:"existing hold"},"existing_publication_hold"],[{review_status:null},"factory_review_not_approved"],
   [{output_status:"Ready for Review"},"output_not_approved_for_publishing"],[{publish_status:"Failed"},"publish_state_not_ready"],
   [{auto_publish_enabled:false},"automatic_publishing_disabled"],[{auto_publish_enabled:null},"automatic_publishing_unknown"],
   [{publish_method:"Manual"},"automatic_method_not_authorized"]
 ]){
   const current={...row,...patch};
   assert.equal(carouselAp1cApprovalReason(current),reason);
   assert.deepEqual(carouselAp1cMediaDecision(current,slides,now),{ok:false,reason});
 }
 assert.equal(carouselAp1cApprovalReason(row),null);
 assert.equal(carouselAp1cMediaDecision({...row,publish_hold_set_at:"2026-12-26T00:00:00Z"},slides,now).reason,"existing_hold_not_released");
 assert.equal(carouselAp1cMediaDecision({...row,scheduled_post_date:null},slides,now).reason,"schedule_unverified");
 assert.equal(carouselAp1cMediaDecision({...row,error_messages:{...row.error_messages,Platform_Post_ID:"123456789"}},slides,now).reason,"saved_provider_evidence_present");
});

test("#5787 future Ready to Schedule gallery can recover media only through due-gated AP0C",()=>{
 const {row,slides}=fixture();
 const future={...row,publish_status:"Ready to Schedule",scheduled_post_date:"2027-01-25T17:30:00Z",publish_retry_eligible:false};
 const decision=carouselAp1cMediaDecision(future,slides,now);
 assert.equal(decision.stage,"Ready for Asset Prep");assert.equal(decision.assetPrepOnly,true);
 assert.equal(decision.proof,"future_scheduled_asset_prep_verified");
 const patch=carouselAp1cImageUrlHealPatch(future,now,{assetPrepOnly:true});
 assert.equal(patch.body.ig_carousel_status,"Ready for Asset Prep");
 for(const field of ["publish_status","scheduled_post_date","publish_retry_eligible","auto_publish_enabled","review_status","do_not_publish"])
  assert.equal(Object.hasOwn(patch.body,field),false,field);
 assert.equal(Object.hasOwn(patch.body.error_messages,"Publish_Retry_Eligible"),false);
 assert.equal(carouselAp1cMediaDecision({...future,scheduled_post_date:row.scheduled_post_date},slides,now).reason,"publish_state_not_ready");
 assert.equal(carouselAp1cMediaDecision({...future,publish_status:"Ready to Publish"},slides,now).reason,"not_yet_due");
 for(const kind of ["instagram_ap0c_ready","instagram_ap1c_ready"])
  assert.match(deskHealOutputFilter(kind),/scheduled_post_date=lte\.now\(\)/);
});

test("#5787 future asset prep refuses ambiguous child attempts or any explicit render/creative hold",()=>{
 const {row,slides}=fixture(),future={...row,publish_status:"Ready to Schedule",scheduled_post_date:"2027-01-25T17:30:00Z"};
 for(const key of ["Studio_Render_Review_Hold_ID","Studio_Review_Hold_ID","Studio_Render_Review_Hold_Owner","Studio_Render_Review_Session_ID","Studio_Review_Hold_Owner","SM_Creative_QA_Hold","SM_Creative_QA_Hold_2593"]){
  const held={...future,error_messages:{...future.error_messages,[key]:"retained_owner_hold"}};
  assert.equal(carouselAp1cMediaDecision(held,slides,now).reason,"existing_publication_hold",key);
 }
 assert.equal(carouselAp1cMediaDecision({...future,publish_method:"Manual"},slides,now).reason,"automatic_method_not_authorized");
 assert.equal(carouselAp1cMediaDecision({...future,review_status:"Pending Review"},slides,now).reason,"factory_review_not_approved");
 slides[1].fields.IG_Child_Container_ID="123456789";
 assert.equal(carouselAp1cMediaDecision(future,slides,now).reason,"saved_or_ambiguous_child_activity");
});

test("#5787 scheduled asset recovery under existing exact lease preserves all publication authority",async()=>{
 const {row,slides}=fixture(),store=new Map(),writes=[],reads=[];
 Object.assign(row,{publish_status:"Ready to Schedule",scheduled_post_date:"2027-01-25T17:30:00Z",publish_retry_eligible:false});
 row.error_messages.Publish_Retry_Eligible=false;
 const env={STUDIO_WRITE_SOURCE:"supabase",SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture",STUDIO_MEDIA:{get:async k=>store.has(k)?{text:async()=>store.get(k)}:null,put:async(k,body)=>{store.set(k,body);return {etag:"stored"};}}};
 const opts={nowMs:now,lock:async(id,fn)=>fn(),read:async path=>{
  reads.push(path);return path.includes("output_number=gt.")?[{airtable_record_id:row.airtable_record_id,output_number:row.output_number}]:path.startsWith("carousel_slides?")?slides:[row];
 },verifyPublic:async()=>true,write:async(...args)=>{writes.push(args);return [{airtable_record_id:row.airtable_record_id}];}};
 const result=await studioHealIgCarouselAp1cImageUrl(env,opts);
 assert.equal(result.healed[0].proof,"future_scheduled_asset_prep_verified");
 assert.equal(reads.length,3);assert.equal(writes.length,1);
 const body=writes[0][1].body;
 assert.deepEqual(Object.keys(body).sort(),["error_messages","ig_carousel_status","updated_at"]);
 assert.equal(body.error_messages.Publish_Retry_Eligible,false);
 assert.equal(body.ig_carousel_status,"Ready for Asset Prep");
 assert.equal(writes[0][1].scannedRow.scheduled_post_date,row.scheduled_post_date);
 assert.ok(writes[0][1].guardReceiptKeys.includes("Studio_Review_Hold_ID"));
 assert.ok(writes[0][1].guardReceiptKeys.includes("SM_Creative_QA_Hold_2593"));
});

test("abandoned future AP1C lock is cleared only with a definite first rejection and exact matching attempt clocks",()=>{
 const {row,slides}=fixture(),at="2026-11-15T19:01:58Z";
 const future={...row,publish_status:"Ready to Schedule",scheduled_post_date:"2027-01-25T17:30:00Z",publish_retry_eligible:false,
  error_messages:{...row.error_messages,Publish_Locked_At:at,Publish_Locked_By:null,Publish_Started_At:at,Last_Publish_Attempt_At:at}};
 const d=carouselAp1cMediaDecision(future,slides,now);
 assert.equal(d.proof,"orphaned_ap1c_lock_asset_prep_verified");
 const p=carouselAp1cImageUrlHealPatch(future,now,{assetPrepOnly:true,orphanedLock:d.orphanedLock});
 assert.equal(p.body.ig_carousel_status,"Ready for Asset Prep");
 assert.equal(p.body.error_messages.Publish_Locked_At,null);
 assert.equal(p.body.error_messages.Publish_Started_At,null);
 assert.equal(p.body.error_messages.Last_Publish_Attempt_At,at);
 assert.deepEqual(p.body.error_messages[AP1C_IMAGE_URL_HEAL_RECEIPT].orphaned_lock,{locked_at:at,started_at:at,last_attempt_at:at});
 assert.equal("scheduled_post_date" in p.body,false);
 assert.equal("publish_retry_eligible" in p.body,false);
 for(const bag of [{Publish_Locked_By:"AP1C"},{Publish_Started_At:null},{Last_Publish_Attempt_At:"2026-11-15T19:02:00Z"},{IG_Carousel_Error_Stage:"other"},
   {Publish_Locked_At:new Date(now-60000).toISOString(),Publish_Started_At:new Date(now-60000).toISOString(),Last_Publish_Attempt_At:new Date(now-60000).toISOString()}]){
  assert.equal(carouselAp1cMediaDecision({...future,error_messages:{...future.error_messages,...bag}},slides,now).reason,"publication_lock_present");
 }
 for(const bag of [{IG_Carousel_Child_Container_ID:"12345"},{IG_Carousel_Publish_Attempt_Count:1},{Platform_Post_ID:"12345"},{IG_Carousel_Retry_Count:2}]){
  assert.equal(carouselAp1cMediaDecision({...future,error_messages:{...future.error_messages,...bag}},slides,now).ok,false);
 }
 assert.equal(carouselAp1cMediaDecision({...future,do_not_publish:true},slides,now).ok,false);
 assert.equal(carouselAp1cMediaDecision({...future,publish_status:"Ready to Publish",scheduled_post_date:row.scheduled_post_date},slides,now).reason,"publication_lock_present");
 assert.equal(carouselAp1cImageUrlHealPatch(future,now,{assetPrepOnly:true,orphanedLock:{locked_at:at}}),null);
});


test("#5787 exact owner source repair restores missing slide lineage before normal guarded AP0C; no approval or schedule mutation",async()=>{
 for(const mode of ['success','catalog_conflict','slide_cas','readback','output_revision','owner_hold','cdn_404']){
  const {row,slides}=fixture(),store=new Map(),reads=[],writes=[],slideWrites=[];
  Object.assign(row,{publish_status:"Ready to Schedule",scheduled_post_date:"2027-01-25T17:30:00Z",publish_retry_eligible:false,content_profile_id:"fccfe7a8-c65d-4b48-a1a7-54d9df4f87f0",updated_at:"2026-12-01T12:00:00Z"});
  row.selected_assets.authority="studio_owner_uploaded_exact_source";row.error_messages.Publish_Retry_Eligible=false;
  if(mode==='owner_hold')row.do_not_publish=true;
  const profile="recABCDEFGHIJKLMN";
  const catalog=row.selected_assets.selected_clips.map(c=>({airtable_record_id:c.mediaAssetRecordId,google_drive_file_id:c.googleDriveFileId,active:true,do_not_use:false,asset_status:"Available",rights:"Owned",profile}));
  if(mode==='catalog_conflict')catalog[1].rights="Unknown";
  slides.forEach((s,i)=>{s.id="ffcfe7a8-c65d-4b48-a1a7-54d9df4f87f"+i;s.updated_at=row.updated_at;delete s.fields.Asset_Family_Key;delete s.fields["Google Drive File ID"];});
  const env={STUDIO_WRITE_SOURCE:"supabase",SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture",STUDIO_MEDIA:{get:async k=>store.has(k)?{text:async()=>store.get(k)}:null,put:async(k,body)=>{store.set(k,body);return {etag:"stored"};}}};
  const result=await studioHealIgCarouselAp1cImageUrl(env,{nowMs:now,lock:async(id,fn)=>fn(),read:async path=>{
   reads.push(path);if(path.includes("output_number=gt."))return [{airtable_record_id:row.airtable_record_id,output_number:row.output_number}];
   if(path.startsWith("content_profiles?"))return [{airtable_record_id:profile}];if(path.startsWith("media_assets?"))return catalog;
   if(path.startsWith("carousel_slides?"))return mode==='readback'&&slideWrites.length?[{...slides[0],fields:{...slides[0].fields,Asset_Family_Key:null}},slides[1]]:slides;
   if(path.includes("&updated_at=eq."))return mode==='output_revision'?[]:[{airtable_record_id:row.airtable_record_id,updated_at:row.updated_at}];return [row];
  },verifyPublic:async()=>mode==='cdn_404'?{ok:false,reason:"public_source_head_http_404"}:true,patchSlides:async(path,args)=>{
   slideWrites.push([path,args]);assert.match(path,/updated_at=eq\./);assert.match(path,/deleted_from_carousel=eq.false&select=id/);
   const s=slides.find(r=>path.includes(r.id));assert.ok(s);if(mode==='slide_cas')return [];
   assert.equal(s.fields['Final Image URL'],args.body.fields['Final Image URL']);assert.equal(s.fields['Approved For Final'],args.body.fields['Approved For Final']);s.fields=args.body.fields;return [{id:s.id}];
  },write:async(...args)=>{writes.push(args);return [{airtable_record_id:row.airtable_record_id}];}});
  if(mode==='success'){
   assert.equal(result.healed[0].proof,"owner_exact_source_provenance_repaired");assert.equal(slideWrites.length,2);assert.equal(writes.length,1);assert.equal(reads.length,7);
   const body=writes[0][1].body;assert.equal(body.ig_carousel_status,"Ready for Asset Prep");assert.equal(body.error_messages[AP1C_IMAGE_URL_HEAL_RECEIPT].provenance_repaired_slide_count,2);assert.equal('scheduled_post_date' in body,false);assert.equal('review_status' in body,false);assert.equal('publish_retry_eligible' in body,false);
  }else{assert.equal(writes.length,0,mode);assert.equal(result.healed.length,0,mode);if(mode==='catalog_conflict'||mode==='owner_hold')assert.equal(slideWrites.length,0,mode);
   if(mode==='cdn_404'){assert.equal(slideWrites.length,2);assert.equal(result.provenanceRestored,2);assert.equal(result.deferred[0].reason,"provenance_repaired_public_source_head_http_404");const state=JSON.parse(store.get("studio/state/recovery-4874/ap1c-image-url-cursor-v2.json"));assert.deepEqual(state.provenance_restorations,[{output_number:row.output_number,slide_count:2,at:new Date(now).toISOString()}]);assert.equal(state.recent[0].outcome,"deferred");}}

 }
});

test("HEAD diagnostics do not treat unreachable or non-image media as public proof",async()=>{
 for(const [status,type,expected] of [[204,"image/jpeg","public_source_head_http_204"],[404,"text/html","public_source_head_http_404"],[403,"text/html","public_source_head_http_403"],[200,"text/html","public_source_head_non_image"]]){
  const result=await publicJpegAvailable("https://media.chicagoshining.com/studio/previews/example.jpg",async(_u,opts)=>{assert.equal(opts.method,"HEAD");return new Response(null,{status,headers:{"content-type":type}})});assert.deepEqual(result,{ok:false,reason:expected});
 }
 assert.deepEqual(await publicJpegAvailable("https://media.chicagoshining.com/studio/previews/example.jpg",async()=>new Response(null,{status:200,headers:{"content-type":"image/jpeg"}})),{ok:true});
});

test("public HEAD is manually fenced with a live controller and does not follow redirects",async()=>{
 const url="https://media.chicagoshining.com/studio/previews/example.jpg";
 const redirect=await publicJpegAvailable(url,async(_u,opts)=>{
  assert.equal(opts.method,"HEAD");assert.equal(opts.redirect,"manual");assert.ok(opts.signal instanceof AbortSignal);
  return new Response(null,{status:302,headers:{location:"https://example.com/redirect"}});
 });
 assert.deepEqual(redirect,{ok:false,reason:"public_source_head_http_302"});
 let called=false;
 assert.deepEqual(await publicJpegAvailable("https://media.chicagoshining.com/studio/previews/../secret.jpg",async()=>{called=true}),{ok:false,reason:"public_source_head_unverified"});
 assert.equal(called,false);
});
test("only a transport ambiguity can use fresh exact independently observed public HEAD plus matching R2 metadata",async()=>{
 const now=1798514000000, row={output_number:111,airtable_record_id:"recAAAAAAAAAAAAAA"};
 const key="studio/previews/lettered/"+row.airtable_record_id+"/0.jpg",url="https://media.chicagoshining.com/"+key;
 const evidence={number:111,order:1,url,etag:"abcdef0123456789abcdef0123456789",size:12345,checkedAt:now-1000};
 const observations=[evidence];
 let reads=0;const bucket={head:async k=>{reads++;assert.equal(k,key);return {key,etag:evidence.etag,size:evidence.size,httpMetadata:{contentType:"image/jpeg"}}}};
 assert.equal(await exactExternalHeadR2Proof(bucket,row,url,now,observations),true);
 assert.deepEqual(await verifyPublicSources([url],async()=>({ok:false,reason:"public_source_head_unverified"}),{bucket,row,nowMs:now,observations}),{ok:true,externalProofCount:1});
 assert.equal(reads,2);
 for(const reason of ["public_source_head_http_404","public_source_head_http_403","public_source_head_http_302","public_source_head_http_204","public_source_head_invalid_response","public_source_head_non_image"]){
  assert.deepEqual(await verifyPublicSources([url],async()=>({ok:false,reason}),{bucket,row,nowMs:now,observations}),{ok:false,reason,externalProofCount:0});
 }
 assert.equal(reads,2,"explicit rejection must never reach fallback");
 assert.equal(await exactExternalHeadR2Proof(bucket,row,url,now+AP1C_PUBLIC_HEAD_TTL_MS,observations),false);
 assert.equal(await exactExternalHeadR2Proof(bucket,{...row,output_number:112},url,now,observations),false);
 for(const head of [null,{key,etag:"wrong",size:evidence.size},{key,etag:evidence.etag,size:1},{key,etag:evidence.etag,size:evidence.size,httpMetadata:{contentType:"text/html"}}])
  assert.equal(await exactExternalHeadR2Proof({head:async()=>head},row,url,now,observations),false);
 assert.equal(await exactExternalHeadR2Proof(bucket,row,url,now,[{...evidence,checkedAt:now+1}]),false);
 assert.equal(await exactExternalHeadR2Proof(bucket,row,url,now,[{...evidence,order:2}]),false);
});
test("external HEAD bootstrap has a single time-limited priority pass and preserves ordinary cursor",()=>{
 const now=1798514000000, mk=number=>({number,checkedAt:now-1000,etag:"abcdef0123456789abcdef0123456789",size:12345});
 const observations=[mk(10),mk(20),{...mk(30),checkedAt:now+1000}];
 assert.deepEqual(externalPriorityCandidates({last:9999},now,observations,[10,20,30]),[10,20]);
 assert.deepEqual(externalPriorityCandidates({last:9999,external_priority_last:10},now,observations,[10,20,30]),[20]);
 assert.deepEqual(externalPriorityCandidates({last:9999,external_priority_complete:true},now,observations,[10,20,30]),[]);
 assert.deepEqual(externalPriorityCandidates({last:9999},now+AP1C_PUBLIC_HEAD_TTL_MS+2000,observations,[10,20,30]),[]);
});
test("public verification never exceeds two simultaneous HEAD operations",async()=>{
 let active=0,max=0,calls=0;
 const result=await verifyPublicSources(Array.from({length:10},(_,i)=>"url"+i),async()=>{
  calls++;max=Math.max(max,++active);await new Promise(resolve=>setTimeout(resolve,2));active--;return {ok:true};
 });
 assert.equal(max,2);assert.equal(calls,10);assert.deepEqual(result,{ok:true,externalProofCount:0});
});

test("exact external bootstrap includes only fully measured packages; no fabricated timestamp or duplicate source",()=>{
 assert.equal(AP1C_PUBLIC_HEAD_PRIORITY.length,13);
 assert.equal(AP1C_PUBLIC_HEAD_OBSERVATIONS.length,61);
 assert.equal(new Set(AP1C_PUBLIC_HEAD_OBSERVATIONS.map(x=>x.url)).size,61);
 assert.ok(!AP1C_PUBLIC_HEAD_PRIORITY.includes(10488));
 assert.deepEqual(externalPriorityCandidates({},Math.max(...AP1C_PUBLIC_HEAD_OBSERVATIONS.map(x=>x.checkedAt))+1),AP1C_PUBLIC_HEAD_PRIORITY);
 for(const n of AP1C_PUBLIC_HEAD_PRIORITY){
  const rows=AP1C_PUBLIC_HEAD_OBSERVATIONS.filter(x=>x.number===n);
  assert.deepEqual(rows.map(x=>x.order),Array.from({length:rows.length},(_,i)=>i+1));
 }
});

test("confirmed legacy origin priority is exact, one metadata followup maximum and preserves ordinary cursor",async()=>{
 const numbers=Object.keys(LEGACY_ORIGIN_ROSTER).map(Number).sort((a,b)=>a-b);
 assert.equal(numbers.length,20);
 assert.equal(LEGACY_ORIGIN_PUBLIC_HEADS.length,90);
 assert.equal(new Set(LEGACY_ORIGIN_PUBLIC_HEADS.map(x=>x.url)).size,90);
 const n=numbers[0], id=LEGACY_ORIGIN_ROSTER[n], base={schema:1,last:99999};
 assert.deepEqual(legacyOriginPriorities(base),numbers);
 const advanced=legacyOriginAdvance(base,n);
 const candidate={output_number:n,airtable_record_id:id};
 const result={deferred:[{reason:"legacy_manifest_metadata_restored"}],provenanceRestored:4};
 const pending=legacyOriginSettlement(advanced,candidate,result,false);
 assert.equal(pending.last,99999);
 assert.deepEqual(legacyOriginPriorities(pending),[n]);
 const consumed=legacyOriginAdvance(pending,n);
 assert.deepEqual(legacyOriginPriorities(legacyOriginSettlement(consumed,candidate,result,true)),numbers.slice(1));
 assert.deepEqual(legacyOriginPriorities(legacyOriginAdvance(pending,null)),numbers.slice(1));
 assert.deepEqual(legacyOriginPriorities(legacyOriginAdvance(base,null)),[]);
 assert.equal(legacyOriginSettlement(advanced,{...candidate,airtable_record_id:"recAAAAAAAAAAAAAA"},result,false).legacy_origin_pending,undefined);
 let calls=0;
 const bucket={head:async key=>{calls++;return {key}}};
 assert.equal(await legacyOriginHead(bucket,{airtable_record_id:id},"studio/previews/lettered/"+id+"/0.jpg")?.then(x=>x.key),"studio/previews/lettered/"+id+"/0.jpg");
 for(const key of ["studio/state/private.json","studio/previews/lettered/recAAAAAAAAAAAAAA/0.jpg","studio/previews/lettered/"+id+"/00.jpg","studio/previews/lettered/"+id+"/../0.jpg"])
  assert.equal(await legacyOriginHead(bucket,{airtable_record_id:id},key),null);
 assert.equal(calls,1);
});

test("legacy origin must use preview bucket and separate guarded metadata and rearm turns",async()=>{
 const number=9738,id=LEGACY_ORIGIN_ROSTER[number],proofs=LEGACY_ORIGIN_PUBLIC_HEADS.filter(p=>p.number===number);
 const clock=Math.max(...proofs.map(p=>p.checkedAt))+1000,at=new Date(clock-60000).toISOString(),old="2026-11-01T00:00:00Z";
 const uuid=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
 const profile="recABCDEFGHIJKLMN";
 for(const mode of ["success","missing_origin","explicit_http","byte_conflict","hold"]){
  let row={...structuredClone(sticky),airtable_record_id:id,output_number:number,content_profile_id:uuid(9),updated_at:at,
   selected_clip_count:proofs.length,selected_assets:null,render_clip_list:null,do_not_publish:mode==="hold",review_status:"Approved",output_status:"Approved for Publishing",
   publish_status:"Ready to Schedule",publish_method:"Automated",auto_publish_enabled:true,scheduled_post_date:new Date(clock+86400000).toISOString(),
   publish_retry_eligible:false,error_messages:{...sticky.error_messages,IG_Carousel_Retry_Count:1,IG_Carousel_Children_Ready_Count:0,
    Publish_Locked_At:old,Publish_Started_At:old,Last_Publish_Attempt_At:old,Publish_Locked_By:null}};
  let slides=[],assets=[],heads=[];
  for(const p of proofs){const i=p.order,drive="sourceMediaFile"+String(i).repeat(5);
   slides.push({id:uuid(i),current_order:i,updated_at:at,deleted_from_carousel:false,ig_child_container_id:null,fields:{
    "Slide Number":i,"Platform Output":[id],PO_Output_ID:[number],Shared_Asset_Approved:true,"Review Status":"Final Approved",
    "Final Image URL":p.url,"Current Image URL":p.url,"Watermarked Image URL":p.url,Asset_4x5_File_URL:"https://drive.google.com/file/d/"+drive+"/view",
    Asset_4x5_Public_URL:p.url,Asset_4x5_Public_Status:"Ready",IG_Public_Asset_URL:p.url,IG_Public_Asset_Status:"Ready"}});
   assets.push({airtable_record_id:"rec"+String(i).repeat(14),google_drive_file_id:drive,active:true,do_not_use:false,asset_status:"Available",rights:"Owned",profile});
   heads.push({key:new URL(p.url).pathname.slice(1),etag:p.etag,size:p.size,httpMetadata:{contentType:"image/jpeg"}});
  }
  const key="studio/state/recovery-4874/ap1c-image-url-cursor-v2.json",state=new Map([[key,JSON.stringify({schema:1,last:9000})]]);
  let originReads=0,reads=[],metadataWrites=[],rearms=[],phase=1;
  const env={STUDIO_WRITE_SOURCE:"supabase",SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture",
   STUDIO_MEDIA:{get:async k=>state.has(k)?{text:async()=>state.get(k)}:null,put:async(k,v)=>{state.set(k,v);return {etag:"stored"};},head:async()=>assert.fail("state bucket is not the origin")},
   ...(mode==="missing_origin"?{}:{QA_RENDER_PREVIEWS:{head:async k=>{originReads++;const h=heads.find(x=>x.key===k);return phase===2&&mode==="byte_conflict"?{...h,etag:"0".repeat(32)}:h;}}})};
  const opts={nowMs:clock,legacyOriginPriority:true,lock:async(_id,fn)=>fn(),read:async path=>{
   reads.push(path);if(path.includes("&select=airtable_record_id,output_number&")){if(mode!=="missing_origin")assert.match(path,/airtable_record_id=in\.\(/);return [{airtable_record_id:id,output_number:number}];}
   if(path.startsWith("carousel_slides?"))return slides;
   if(path.startsWith("content_profiles?"))return [{airtable_record_id:profile}];
   if(path.startsWith("media_assets?"))return assets;
   return [row];
  },patchSlides:async(path,args)=>{
   metadataWrites.push(args.body);if(path.startsWith("carousel_slides?")){const slide=slides.find(s=>path.includes(s.id));slide.fields=args.body.fields;return [{id:slide.id}];}
   row={...row,...args.body};return [{airtable_record_id:id,selected_assets:row.selected_assets,render_clip_list:row.render_clip_list}];
  },verifyPublic:async()=>({ok:false,reason:mode==="explicit_http"?"public_source_head_http_404":"public_source_head_unverified"}),
   write:async(_path,args)=>{rearms.push(args.body);return [{airtable_record_id:id}];}};
  const first=await studioHealIgCarouselAp1cImageUrl(env,opts);
  assert.equal(rearms.length,0,mode);
  if(mode==="missing_origin"||mode==="hold"){assert.equal(metadataWrites.length,0,mode);assert.equal(originReads,0,mode);continue;}
  assert.equal(first.deferred[0].reason,"legacy_manifest_metadata_restored",mode);
  assert.equal(metadataWrites.length,proofs.length+1,mode);
  assert.equal(JSON.parse(state.get(key)).legacy_origin_pending,number);
  assert.equal(originReads,proofs.length);
  assert.equal(row.review_status,"Approved");assert.equal(row.error_messages.IG_Carousel_Error_Message,sticky.error_messages.IG_Carousel_Error_Message);
  phase=2;
  const next=await studioHealIgCarouselAp1cImageUrl(env,opts);
  assert.equal(JSON.parse(state.get(key)).legacy_origin_pending,undefined);
  assert.equal(JSON.parse(state.get(key)).last,9000);
  if(mode==="success"){
   assert.equal(next.healed[0].externalHeadProofCount,proofs.length);
   assert.equal(rearms.length,1);assert.equal(rearms[0].ig_carousel_status,"Ready for Asset Prep");
   for(const f of ["review_status","publish_status","scheduled_post_date","do_not_publish","publish_retry_eligible"])assert.equal(Object.hasOwn(rearms[0],f),false);
  }else{assert.equal(rearms.length,0,mode);assert.equal(next.deferred[0].reason,mode==="explicit_http"?"public_source_head_http_404":"public_source_head_unverified");}
  assert.equal(originReads,mode==="explicit_http"?proofs.length:mode==="byte_conflict"?proofs.length+2:proofs.length*2,mode);
 }
});


test("existing future AP0C state with definite first AP1C rejection is recovered without early dispatch",async()=>{
 const {row,slides}=fixture(),store=new Map(),reads=[],writes=[];
 Object.assign(row,{ig_carousel_status:"Ready for Asset Prep",publish_status:"Ready to Schedule",scheduled_post_date:new Date(now+86400000).toISOString()});
 const at=new Date(now-8*86400000).toISOString();
 Object.assign(row.error_messages,{Publish_Locked_At:at,Publish_Started_At:at,Last_Publish_Attempt_At:at});
 assert.equal(carouselAp1cImageUrlSticky(row),false); // ordinary AP1C owner unchanged
 assert.equal(carouselAp1cMediaDecision(row,slides,now).stage,"Ready for Asset Prep");
 assert.equal(carouselAp1cMediaDecision({...row,scheduled_post_date:new Date(now-1).toISOString()},slides,now).ok,false);
 assert.equal(carouselAp1cMediaDecision({...row,do_not_publish:true},slides,now).ok,false);
 assert.equal(carouselAp1cMediaDecision({...row,error_messages:{...row.error_messages,IG_Carousel_Parent_Container_ID:"123456789"}},slides,now).ok,false);
 assert.equal(carouselAp1cImageUrlHealPatch(row,now),null);
 const env={STUDIO_WRITE_SOURCE:"supabase",SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture",STUDIO_MEDIA:{get:async k=>store.has(k)?{text:async()=>store.get(k)}:null,put:async(k,b)=>{store.set(k,b);return {etag:"stored"};}}};
 const result=await studioHealIgCarouselAp1cImageUrl(env,{nowMs:now,lock:async(id,fn)=>fn(),read:async path=>{
   reads.push(path);return path.includes("output_number=gt.")?[{airtable_record_id:row.airtable_record_id,output_number:row.output_number}]:path.startsWith("carousel_slides?")?slides:[row];
 },verifyPublic:async()=>true,write:async(...args)=>{writes.push(args);return [{airtable_record_id:row.airtable_record_id}];}});
 assert.equal(reads.length,3);assert.match(reads[0],/and\(ig_carousel_status.eq.Ready%20for%20Asset%20Prep,publish_status.eq.Ready%20to%20Schedule,scheduled_post_date.gt./);
 assert.equal(result.healed[0].stage,"Ready for Asset Prep");assert.equal(writes.length,1);
 assert.match(writes[0][0],/ig_carousel_status=eq.Ready%20for%20Asset%20Prep/);
 assert.equal(writes[0][1].body.publish_retry_eligible,undefined);assert.equal(writes[0][1].body.scheduled_post_date,undefined);
 assert.equal(writes[0][1].body.error_messages.IG_Carousel_Error_Message,"");
});

test("5787 exact alias priority is bounded to one exact candidate and one separate readback, without disturbing normal cursor",async()=>{
 const key="studio/state/recovery-4874/ap1c-image-url-cursor-v2.json";
 for(const initial of [undefined,"manifest_restored"]){
  let cursor={schema:1,last:9000,legacy_origin_complete:true,external_priority_complete:true,...(initial?{exact_alias_10006:initial}:{})};
  const reads=[];
  const env={STUDIO_WRITE_SOURCE:"supabase",SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fixture",
   STUDIO_MEDIA:{get:async k=>{assert.equal(k,key);return {text:async()=>JSON.stringify(cursor)}},put:async(k,v)=>{cursor=JSON.parse(v);return {etag:"stored"}}},
   QA_RENDER_PREVIEWS:{head:async()=>assert.fail("no candidate, no origin read")}};
  const opts={nowMs:now,exactAliasPriority:true,lock:async(_id,fn)=>fn(),read:async p=>{reads.push(p);return []},verifyPublic:async()=>assert.fail("no candidate, no public check"),write:async()=>assert.fail("no candidate, no update")};
  await studioHealIgCarouselAp1cImageUrl(env,opts);
  assert.equal(reads.length,1);assert.match(reads[0],/output_number=in\.\(10006\)&airtable_record_id=eq\.recSbBoXbYtlYSZ1w/);
  assert.equal(cursor.last,9000);assert.equal(cursor.exact_alias_10006,initial?"readback_attempted":"attempted");
  await studioHealIgCarouselAp1cImageUrl(env,opts);
  assert.equal(reads.length,2);assert.match(reads[1],/output_number=gt\.9000/);
  assert.equal(cursor.exact_alias_10006,initial?"readback_attempted":"attempted");
 }
});

test('#8059 exact zero-dispatch rejection can only rearm existing four approved photos for scheduled AP0C',()=>{
 const {row,slides}=fixture(),id='rec2vayWtSoOmPps3',at='2026-11-16T10:02:38Z';
 const clips=[1,2,3,4].map(i=>({order:i,url:`https://media.chicagoshining.com/studio/previews/${i===1?'watermarked':'lettered'}/${id}/${i-1}.jpg`,google_drive_file_id:'sourceMediaFile'+String(i).repeat(5),media_asset_record_id:'rec'+String(i).repeat(14)}));
 const final=clips.map((c,i)=>({current_order:i+1,deleted_from_carousel:false,fields:{'Slide Number':i+1,'Platform Output':[id],PO_Output_ID:[8059],'Final Image URL':c.url,Asset_4x5_Public_URL:c.url,Asset_4x5_Public_Status:'Ready',Shared_Asset_Approved:true,'Review Status':'Final Approved','Google Drive File ID':c.google_drive_file_id,Asset_Family_Key:c.media_asset_record_id}}));
 const future={...row,output_number:8059,airtable_record_id:id,ig_carousel_status:'Ready for Asset Prep',publish_status:'Ready to Schedule',scheduled_post_date:'2027-02-20T16:30:00Z',studio_scheduled_at:'2027-02-20T16:30:00Z',image_count:4,selected_clip_count:4,selected_assets:{selected_clips:clips},render_clip_list:clips,error_messages:{IG_Carousel_Error_Message:'AP1C slide-set mismatch: final view 4, public-ready 0, expected 5; not creating an incomplete carousel.',IG_Carousel_Error_Stage:'AP1C Child Creation',IG_Carousel_Retry_Count:1,Publish_Locked_At:at,Publish_Started_At:at,Last_Publish_Attempt_At:at,Studio_Publish_Dispatch_Count:0,Publish_Attempt_Count:0}};
 const d=carouselAp1cMediaDecision(future,final,now);assert.equal(d.ok,true);assert.equal(d.stage,'Ready for Asset Prep');assert.equal(d.assetPrepOnly,true);assert.equal(d.urls.length,4);assert.ok(d.orphanedLock);
 const patch=carouselAp1cImageUrlHealPatch(future,now,{assetPrepOnly:true,orphanedLock:d.orphanedLock});assert.equal(patch.body.ig_carousel_status,'Ready for Asset Prep');assert.equal(patch.body.error_messages.IG_Carousel_Error_Message,'');assert.equal(patch.body.error_messages.Publish_Locked_At,null);assert.equal('scheduled_post_date' in patch.body,false);assert.equal('publish_retry_eligible' in patch.body,false);
 for(const bag of [{Studio_Publish_Dispatch_Count:1},{Publish_Attempt_Count:null},{IG_Carousel_Parent_ID:'123456'},{IG_Carousel_Children_JSON:'{}'},{Platform_Media_ID:'123456'}])assert.equal(carouselAp1cMediaDecision({...future,error_messages:{...future.error_messages,...bag}},final,now).ok,false);
 const child=structuredClone(final);child[0].fields.IG_Child_Container_Attempt_Count=1;assert.equal(carouselAp1cMediaDecision(future,child,now).ok,false);
 assert.equal(carouselAp1cMediaDecision({...future,do_not_publish:true},final,now).ok,false);
 assert.equal(carouselAp1cMediaDecision({...future,selected_assets:null,render_clip_list:null},final,now).reason,'native_gallery_selected_render_manifest_missing_or_inconsistent');
});

test('exact #10006 changed evidence retries pre-write failure once, then exact #8059 bounded priority proceeds',async()=>{
 const observed=Date.parse('2027-01-02T03:06:00Z')+60000,key='studio/state/recovery-4874/ap1c-image-url-cursor-v2.json';
 let cursor={schema:1,last:9000,exact_alias_10006:'attempted',legacy_origin_complete:true,external_priority_complete:true,recent:[{at:new Date(observed-60000).toISOString(),output_number:10006,outcome:'deferred',reason:'legacy_catalog_unverified'}]};
 const reads=[],env={STUDIO_WRITE_SOURCE:'supabase',SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture',STUDIO_MEDIA:{get:async()=>({text:async()=>JSON.stringify(cursor)}),put:async(k,v)=>{assert.equal(k,key);cursor=JSON.parse(v);return {etag:'stored'}}},QA_RENDER_PREVIEWS:{head:async()=>assert.fail('no candidate, no object reads')}};
 const opts={nowMs:observed,exactAliasPriority:true,exactCountPriority:true,lock:async(_,fn)=>fn(),read:async p=>{reads.push(p);return []},verifyPublic:async()=>assert.fail('no candidate, no public check'),write:async()=>assert.fail('no candidate, no update')};
 await studioHealIgCarouselAp1cImageUrl(env,opts);assert.match(reads[0],/output_number=in\.\(10006\)/);assert.equal(cursor.exact_alias_10006_evidence_v2,true);
 await studioHealIgCarouselAp1cImageUrl(env,opts);assert.match(reads[1],/output_number=in\.\(8059\)&airtable_record_id=eq\.rec2vayWtSoOmPps3/);assert.match(reads[1],/AP1C%20slide-set%20mismatch/);assert.equal(cursor.exact_count_8059,'attempted');
 await studioHealIgCarouselAp1cImageUrl(env,opts);assert.match(reads[2],/output_number=gt\.9000/);
});

test('exact current independent public HEAD proof covers seven distinct approved source objects; only #8059 exact first watermarked cover is allowed',async()=>{
 assert.equal(AP1C_EXACT_CASE_PUBLIC_HEADS.length,7);assert.equal(new Set(AP1C_EXACT_CASE_PUBLIC_HEADS.map(p=>p.etag)).size,7);
 const at=Math.max(...AP1C_EXACT_CASE_PUBLIC_HEADS.map(p=>p.checkedAt))+1000;
 for(const p of AP1C_EXACT_CASE_PUBLIC_HEADS){const id=p.number===8059?'rec2vayWtSoOmPps3':'recSbBoXbYtlYSZ1w',key=new URL(p.url).pathname.slice(1),bucket={head:async()=>({key,etag:p.etag,size:p.size,httpMetadata:{contentType:'image/jpeg'}})};
  assert.equal(await exactExternalHeadR2Proof(bucket,{output_number:p.number,airtable_record_id:id},p.url,at,AP1C_EXACT_CASE_PUBLIC_HEADS),true);
  assert.equal(await exactExternalHeadR2Proof(bucket,{output_number:8060,airtable_record_id:id},p.url,at,AP1C_EXACT_CASE_PUBLIC_HEADS),false);
  assert.equal(await exactExternalHeadR2Proof(bucket,{output_number:p.number,airtable_record_id:id},p.url,at+AP1C_PUBLIC_HEAD_TTL_MS,AP1C_EXACT_CASE_PUBLIC_HEADS),false);
 }
});
