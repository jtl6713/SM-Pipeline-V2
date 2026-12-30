import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {preflightLegacyOwnedGallery, preflightNycOwnerGalleryApproval, finalizeNycOwnerGalleryOnFactoryClick, inspectNativeGalleryPublicationPackage} from "./native-gallery-package-guard.mjs";

const K="SM_4630_Ferry_Distinct_Owned_Replacement_v1", APPROVAL="SM_Factory_Legacy_Owned_Gallery_Approval_v1";
const profile="11111111-1111-4111-8111-111111111111", parent="22222222-2222-4222-8222-222222222222", id="33333333-3333-4333-8333-333333333333";
const rid="rec"+"A".repeat(14), prid="rec"+"B".repeat(14), profileRid="rec"+"C".repeat(14);
const stamp="2026-12-21T20:00:00Z", submittedAt="2026-12-21T20:01:00Z";
const sha=x=>createHash("sha256").update(x).digest("hex");
function fixture(){
  const bytes=[Uint8Array.from([255,216,1,255,217]),Uint8Array.from([255,216,2,255,217])];
  const clips=bytes.map((b,i)=>({order:i+1,media_asset_record_id:"rec"+String(i+1).repeat(14),google_drive_file_id:"drive-file-id-verified-000"+i,sha256:sha(b),is_cover:i===0,url:"https://media.chicagoshining.com/studio/previews/watermarked/studio-gallery-2873/"+prid+"/"+sha(b)+".jpg"}));
  const fp=sha(JSON.stringify(clips.map(c=>[c.order,c.media_asset_record_id,c.google_drive_file_id,c.url,c.sha256])));
  const sources=clips.map((c,i)=>({record:c.media_asset_record_id,id:c.google_drive_file_id,sha256:sha("source"+i),final_sha256:c.sha256}));
  const output={id,airtable_record_id:rid,output_number:9906,content_item_id:parent,content_profile_id:profile,platform:"Facebook",platform_output_type:"Facebook Photo Set",studio_output_type:"Multi-Image Post",aspect_ratio:"4:5",output_status:"Ready for Review",review_status:"Review Sent",publish_status:"Not Ready",render_status:"Native Photo Route",do_not_publish:false,auto_publish_enabled:false,selected_clip_count:2,updated_at:stamp,selected_assets:{authority:"verified_owned_catalog_recovery_proposal",selected_clips:clips,[K]:{package_sha256:fp,legacy_request_id_absent:true,human_approval_required:true}},render_clip_list:structuredClone(clips),error_messages:{[K]:{at:stamp,legacy_request_id_absent:true,owner_selection_claimed:false,fresh_authenticated_approval_required:true,publishing_authorized:false,provider_writes:0,package_sha256:fp,sources,prior_selected_assets:{selected_clips:[{historical:true}]},prior_render_clip_list:[{historical:true}]},SM_4630_Current_Visibility_Review_Handoff_v1:{actual_provider_attempt_count_was_absent:true,provider_writes:0,publishing_authorized:false,historical_nonpublication_proved:false,fresh_authenticated_approval_required:true,replacement_receipt:K,current_visible_page_album_and_caption_reconciliation:{correct_owner:true,published_posts_bounded_complete:true,exact_caption_match:false,complete_album_match:false}}}};
  const slides=clips.map((c,i)=>({id:"55555555-5555-4555-8555-55555555555"+i,airtable_record_id:"rec"+String(i+3).repeat(14),current_order:i+1,deleted_from_carousel:false,updated_at:stamp,fields:{"Platform Output":[rid],PO_Output_ID:[9906],"Content Item":[prid],"Slide Number":i+1,"Is Cover":i===0,"Final Image URL":c.url,Asset_4x5_Public_URL:c.url,Asset_4x5_Public_Status:"Ready",IG_Public_Asset_Status:"Ready",IG_Public_Asset_URL:c.url,"Google Drive File ID":c.google_drive_file_id,Asset_Family_Key:c.media_asset_record_id,Shared_Asset_Approved:false,"Approved For Final":false,"Review Status":"Review Sent",[K]:{package_sha256:fp,sha256:c.sha256,source_sha256:sources[i].sha256,human_approval_required:true}}}));
  const assets=clips.map(c=>({airtable_record_id:c.media_asset_record_id,active:true,do_not_use:false,asset_status:"Available",google_drive_file_id:c.google_drive_file_id,rights:"Owned",profile:profileRid}));
  return {output,slides,assets,bytes,parents:[{id:parent,airtable_record_id:prid,content_profile_id:profile,production_request_id:null}],links:[]};
}
async function withMock(f,run){
  const old=globalThis.fetch,calls=[], env={SUPABASE_URL:"https://fixture.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test"};
  globalThis.fetch=async(address,opt={})=>{
    const u=new URL(address),method=opt.method||"GET";calls.push({path:u.pathname,method,query:u.search});
    if(u.origin==="https://media.chicagoshining.com"){
      assert.equal(method,"GET");const i=f.output.selected_assets.selected_clips.findIndex(c=>c.url===u.href);assert.ok(i>=0);
      return new Response(f.bytes[i],{status:200,headers:{"Content-Type":"image/jpeg"}});
    }
    assert.equal(u.origin,"https://fixture.supabase.co");
    if(u.pathname.endsWith("/content_items"))return Response.json(f.parents);
    if(u.pathname.endsWith("/production_request_outputs"))return Response.json(f.links);
    if(u.pathname.endsWith("/media_assets"))return Response.json(f.assets);
    if(u.pathname.endsWith("/content_profiles"))return Response.json([{airtable_record_id:profileRid}]);
    if(u.pathname.endsWith("/carousel_slides")){
      if(method==="PATCH"){const row=f.slides.find(s=>"eq."+s.id===u.searchParams.get("id"));assert.equal(u.searchParams.get("updated_at"),"eq."+row.updated_at);Object.assign(row,JSON.parse(opt.body));return Response.json([row]);}
      return Response.json(f.slides);
    }
    throw Error("Unexpected query "+u.pathname);
  };
  try{return await run(env,calls);}finally{globalThis.fetch=old;}
}
test("unmarked legacy galleries do not add any database calls",async()=>{
  const f=fixture();delete f.output.error_messages[K];await withMock(f,async(env,calls)=>{assert.equal(await preflightNycOwnerGalleryApproval(env,f.output),null);assert.equal(calls.length,0);});
});
test("exact legacy-owned review is read-only, with five bounded projected reads and no inherited approvals",async()=>{
  const f=fixture();await withMock(f,async(env,calls)=>{const p=await preflightLegacyOwnedGallery(env,f.output);assert.equal(p.pending,2);assert.equal(p.legacyOwned,true);assert.equal(calls.length,5);assert.ok(calls.every(c=>c.method==="GET"&&c.query.includes("limit=")));assert.equal(inspectNativeGalleryPublicationPackage(f.output,f.slides).eligible,false);});
});
test("legacy guard refuses any remote evidence, changed lineage, mismatched source, hold, or fabricated final approval",async()=>{
  const mods=[f=>{f.output.error_messages.Publish_Attempt_Count=1;},f=>{f.output.do_not_publish=true;},f=>{f.links=[{id:"unexpected"}];},f=>{f.parents[0].production_request_id=id;},f=>{f.assets[0].rights="Unknown";},f=>{f.slides[0].fields["Approved For Final"]=true;},f=>{f.slides[0].fields.FB_Photo_ID="remote";},f=>{f.output.selected_assets.selected_clips[1].sha256="a".repeat(64);},f=>{f.output.error_messages[K].sources[0].sha256="c".repeat(64);}];
  for(const mutate of mods){const f=fixture();mutate(f);await withMock(f,async(env,calls)=>{await assert.rejects(preflightLegacyOwnedGallery(env,f.output),/native_gallery_legacy_owned_/);assert.ok(calls.every(c=>c.method==="GET"));});}
});
test("only a fresh authenticated click with current verified bytes can finalize exact legacy slides",async()=>{
  const f=fixture();await withMock(f,async(env,calls)=>{
    await assert.rejects(finalizeNycOwnerGalleryOnFactoryClick(env,f.output,{requestId:"request123",approvedByUserRecordId:"not-actor",submittedAt}),/new authenticated/);
    assert.equal(calls.filter(c=>c.method==="PATCH").length,0);
    await assert.rejects(finalizeNycOwnerGalleryOnFactoryClick(env,f.output,{requestId:"request123",approvedByUserRecordId:rid,submittedAt:stamp.replace("20:00","19:00")}),/new authenticated/);
    assert.equal(calls.filter(c=>c.method==="PATCH").length,0);
    f.bytes[1]=Uint8Array.from([255,216,9,255,217]);
    await assert.rejects(finalizeNycOwnerGalleryOnFactoryClick(env,f.output,{requestId:"request123",approvedByUserRecordId:rid,submittedAt}),/changed since QA/);
    assert.equal(calls.filter(c=>c.method==="PATCH").length,0);
  });
  const good=fixture();await withMock(good,async(env,calls)=>{
    const proof=await finalizeNycOwnerGalleryOnFactoryClick(env,good.output,{requestId:"request123",approvedByUserRecordId:rid,submittedAt});
    assert.equal(proof.eligible,true);assert.equal(calls.filter(c=>c.method==="PATCH").length,2);
    assert.ok(good.slides.every(s=>s.fields[APPROVAL].actor_record_id===rid&&s.fields[APPROVAL].provider_writes===0&&s.fields["Approved For Final"]===true));
    assert.equal(good.output.output_status,"Ready for Review");assert.equal(good.output.auto_publish_enabled,false);
  });
});

function precreationFixture(error="AP1C child creation failed for slide 1. HTTP 400: (#100) The parameter image_url is required"){
  const f=fixture(), out=f.output, m=out.error_messages[K], v=out.error_messages.SM_4630_Current_Visibility_Review_Handoff_v1;
  out.platform="Instagram";out.platform_output_type="Instagram Carousel";out.studio_output_type="Carousel";
  m.original_error_messages={Publish_Attempt_Count:1,Studio_Publish_Dispatch_Count:2,IG_Carousel_Error_Message:error,
    Studio_Overdue_Preflight_Repair_20261120:{stage:"AP1C Instagram Carousel child preparation",no_saved_creation_identity_found:true,existing_slide_records_preserved:true,publish_retry_authorized:false,fresh_human_approval_required:true,provider_publication_unverified:true,prior_dispatch_count:2,prior_ig_carousel_error_message:error},
    Studio_Overdue_Provider_Lane_V2_20261120:{lane:"prior_dispatch_no_exact_remote_id",new_upload_authorized:false}};
  v.actual_provider_attempt_count_was_absent=false;v.original_local_dispatch_history={Publish_Attempt_Count:1,Studio_Publish_Dispatch_Count:2,IG_Carousel_Error_Message:error};
  Object.assign(v.current_visible_page_album_and_caption_reconciliation,{posts:241,provider_stills:420,distinct_source_photos_seen:0,max_same_album_overlap:0});
  return f;
}
test("explicit archived AP1C precreation receipts can enter fresh authenticated review, never replay",async()=>{
  for(const e of ["AP1C child creation failed for slide 1. HTTP 400: (#100) The parameter image_url is required","QA-IG-AP1C-DUPLICATE-SLIDE-SETS: AP1C slide-set mismatch: final view 8, public-ready 8, expected 4; not creating an incomplete carousel. QA-IG-AP1C-RETRY-FENCED: inspect exact slide identities before rearming."]){
    const f=precreationFixture(e);await withMock(f,async(env,calls)=>{
      assert.equal((await preflightLegacyOwnedGallery(env,f.output)).pending,2);assert.equal(calls.length,5);
      await assert.rejects(finalizeNycOwnerGalleryOnFactoryClick(env,f.output,{requestId:"request123",approvedByUserRecordId:rid,submittedAt,originalIntentRecovery:true}),/fresh review required|new authenticated approval/);
      assert.equal(calls.filter(c=>c.method==="PATCH").length,0);
      assert.equal((await finalizeNycOwnerGalleryOnFactoryClick(env,f.output,{requestId:"request123",approvedByUserRecordId:rid,submittedAt})).eligible,true);
    });
  }
});
test("recorded attempt must be true first-creation failure; ambiguity, bad counts and overlap remain fenced",async()=>{
  const mods=[
    f=>{const b=f.output.error_messages[K].original_error_messages;b.IG_Carousel_Error_Message="AP1C child 2 timeout";},
    f=>{f.output.error_messages[K].original_error_messages.IG_Carousel_Parent_Container_ID="12345";},
    f=>{f.output.error_messages[K].original_error_messages.P1_2340_Ambiguous_Child_Retry_Hold={active:true};},
    f=>{f.output.error_messages[K].original_error_messages.Studio_Overdue_Preflight_Repair_20261120.no_saved_creation_identity_found=false;},
    f=>{f.output.error_messages[K].original_error_messages.Publish_Attempt_Count=2;},
    f=>{f.output.error_messages.SM_4630_Current_Visibility_Review_Handoff_v1.current_visible_page_album_and_caption_reconciliation.distinct_source_photos_seen=1;},
    f=>{f.output.platform="Facebook";},
    f=>{f.output.error_messages.Platform_Post_ID="12345";}
  ];
  for(const mutate of mods){const f=precreationFixture();mutate(f);await withMock(f,async(env,calls)=>{
    await assert.rejects(preflightLegacyOwnedGallery(env,f.output),/native_gallery_legacy_owned_/);assert.equal(calls.length,0);
  });}
});

function neverSentFixture(){
  const f=fixture(), out=f.output, m=out.error_messages[K];
  delete out.error_messages.SM_4630_Current_Visibility_Review_Handoff_v1;
  out.output_caption="A look back at Wrigley after dark.";
  Object.assign(m,{provider_reconciliation_claimed:false,original_caption:"Chasing that Wrigley glow after dark?",
    original_review_history:{Review_Decision_At:"2026-11-01T05:47:56.901Z"},
    original_hold:{operation:"false_human_revision_reclassification",previous_publish_status:"Not Ready",publishing_authorized:false}});
  return f;
}
test("a replaced gallery that was never sent can enter fresh authenticated approval without a page receipt",async()=>{
  const f=neverSentFixture();await withMock(f,async(env,calls)=>{
    assert.equal((await preflightLegacyOwnedGallery(env,f.output)).pending,2);assert.equal(calls.length,5);
    await assert.rejects(finalizeNycOwnerGalleryOnFactoryClick(env,f.output,{requestId:"request123",approvedByUserRecordId:"not-actor",submittedAt}),/new authenticated/);
    assert.equal((await finalizeNycOwnerGalleryOnFactoryClick(env,f.output,{requestId:"request123",approvedByUserRecordId:rid,submittedAt})).eligible,true);
  });
});
test("any trace of an earlier send still needs the page receipt",async()=>{
  const bag=o=>f=>Object.assign(f.output.error_messages,o), m=o=>f=>Object.assign(f.output.error_messages[K],o);
  const mods=[bag({Studio_Publish_Dispatch_At:""}),bag({FB_Publish_Status:"Ready for Assets"}),bag({FB_Photo_IDs_JSON:"[]"}),bag({IG_Carousel_Children_JSON:"[]"}),
    bag({Publish_Error_Message:"x"}),bag({SM_4630_Current_Visibility_Review_Handoff_v1:{}}),
    m({original_review_history:{Review_Decision_At:"2026-11-01T05:47:56.901Z",Studio_Publish_Dispatch_At:"2026-11-13T17:31:27.495Z"}}),m({original_review_history:null}),
    m({original_error_messages:{}}),m({provider_reconciliation_claimed:true}),m({original_caption:"A look back at Wrigley after dark."}),
    m({original_hold:{operation:"false_human_revision_reclassification",previous_publish_status:"Ready to Publish",publishing_authorized:false}}),m({original_hold:null}),
    f=>{f.output.fb_publish_status="Ready for Assets";}];
  for(const mutate of mods){const f=neverSentFixture();mutate(f);await withMock(f,async(env,calls)=>{await assert.rejects(preflightLegacyOwnedGallery(env,f.output),/review_identity_invalid/);assert.equal(calls.length,0);});}
});
