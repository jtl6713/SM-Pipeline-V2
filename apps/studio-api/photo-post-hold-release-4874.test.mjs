import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {photoPostReleaseBlock,verifyPhotoPost,photoReleasePatch,releaseVerifiedPhotoPosts,clearReleasedHoldWording,runPhotoPostReviewPass,jpegSize,
  RECOVERY_HOLD,PHOTO_RELEASE_RECEIPT,PHOTO_RELEASE_ACTOR} from "./photo-post-hold-release-4874.mjs";
import {ordinaryTikTokPhotoSnapshot} from "./ordinary-tiktok-photo-guard.mjs";
import {assessFreshSupabasePublish} from "./approved-publish-flow.mjs";
import {factorySupabaseApprovalDisposition} from "./factory-supabase-approval.mjs";

const uuid=n=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
const rec=n=>"rec"+String(n).padStart(14,"0");
const at="2026-12-20T23:02:08.834+00:00";
const jpeg=(w,h,tail=0)=>new Uint8Array([255,216,255,0xe0,0,4,0,0,255,0xc0,0,11,8,h>>8,h&255,w>>8,w&255,3,0,0,0,tail]);
function sample(kind="TikTok Slideshow",index=1){
  const tiktok=kind==="TikTok Slideshow",n=tiktok?3:1;
  const platform=tiktok?"TikTok":kind.startsWith("Facebook")?"Facebook":"Instagram";
  const url=i=>"https://media.chicagoshining.com/studio/previews/lettered/"+rec(index)+"/"+i+".jpg";
  const clips=Array.from({length:n},(_,i)=>({order:i+1,url:url(i),source_asset_id:"source"+i,
    media_asset_record_id:rec(100+i),google_drive_file_id:"drive-file-000000"+i}));
  const row={id:uuid(index),airtable_record_id:rec(index),output_number:13000+index,content_item_id:uuid(901),content_profile_id:uuid(902),
    platform,platform_output_type:kind,studio_output_type:tiktok?"Multi-Photo":"Single Image",updated_at:at,
    do_not_publish:true,publish_hold_reason:RECOVERY_HOLD,publish_hold_source:"pipeline",publish_hold_actor:"system",publish_hold_set_at:at,
    output_status:"Ready for Review",review_status:"Pending Review",publish_status:"Not Ready",render_status:"Native Photo Route",
    auto_publish_enabled:false,output_caption:"A caption",output_title:"Title",selected_clip_count:n,image_count:n,
    image_output_selected:true,asset_aspect_family:"9:16",tiktok_draft_type:"Photo Carousel",
    studio_preview_url:url(0),thumbnail_url:"https://media.chicagoshining.com/studio/previews/thumbnails/"+rec(903)+"/cover-9x16.png",
    selected_assets:{authority:"studio_owner_uploaded_exact_source",production_request_record_id:rec(904),selected_clips:clips},
    render_clip_list:clips.map(c=>({order:c.order,url:c.url,mediaAssetRecordId:c.media_asset_record_id,googleDriveFileId:c.google_drive_file_id})),
    error_messages:{Publish_Hold_Reason:RECOVERY_HOLD,Image_Publish_Mode:"TikTok Draft",Image_Output_Type:"Photo Carousel",Asset_Need_Status:"Not Needed"}};
  const tables={
    platform_outputs:[row],
    content_items:[{id:row.content_item_id,content_profile_id:row.content_profile_id,production_request_id:uuid(904)}],
    production_requests:[{id:uuid(904),airtable_record_id:rec(904),promoted_content_item_id:row.content_item_id,request_status:"Promoted",
      master_asset_status:"Ready",output_plan_status:"Ready",master_assets:clips.map(c=>({id:c.source_asset_id}))}],
    production_request_outputs:[{production_request_id:uuid(904),content_item_id:row.content_item_id,platform,output_type:row.studio_output_type,
      aspect_ratio:tiktok?"9:16":"4:5",enabled:true}],
    content_profiles:[{id:row.content_profile_id,airtable_record_id:rec(905)}],
    platform_output_hold_events:[{reason:RECOVERY_HOLD,source:"pipeline"}],
    media_assets:clips.map(c=>({airtable_record_id:c.media_asset_record_id,active:true,do_not_use:false,asset_status:"Available",
      media_class:"Image",rights:"Owned",profile:rec(905)})),
  };
  const read=async path=>tables[path.split("?")[0]];
  const size=tiktok?[1080,1920]:[1080,1350];
  const fetcher=async u=>u===row.thumbnail_url?new Response(new Uint8Array(8),{headers:{"Content-Type":"image/png"}})
    :new Response(jpeg(...size,Number(u.match(/(\d+)\.jpg$/)[1])),{headers:{"Content-Type":"image/jpeg"}});
  return {row,tables,read,fetcher};
}
const record=row=>({id:row.airtable_record_id,fields:{Output_Status:row.output_status,Review_Status:row.review_status,Publish_Status:row.publish_status,
  Render_Status:row.render_status,Output_Caption:row.output_caption,Selected_Assets_JSON:row.selected_assets,Selected_Clip_Count:row.selected_clip_count,
  Studio_Preview_URL:row.studio_preview_url,Thumbnail_URL:row.thumbnail_url,Do_Not_Publish:row.do_not_publish,Platform:row.platform,
  Studio_Output_Type:row.studio_output_type,Platform_Output_Type:row.platform_output_type,...row.error_messages}});

for(const kind of ["TikTok Slideshow","Facebook Post","Instagram Feed Post"])
  test(kind+": verified post becomes approvable, still unapproved and unscheduled",async()=>{
    const {row,read,fetcher}=sample(kind),writes=[];
    const write=async(path,body)=>{writes.push({path,body});return [{...row,...body}];};
    const before=factorySupabaseApprovalDisposition({row,record:record(row),profileId:rec(905)});
    assert.equal(before.eligible,false);
    const out=await releaseVerifiedPhotoPosts({read,write,fetcher,now:()=>"2026-12-27T01:00:00.000Z"});
    assert.deepEqual(out.results,[{output:13001,status:"released_for_review"}]);
    assert.equal(writes.length,1);
    const body=writes[0].body;
    for(const key of ["updated_at=eq."+encodeURIComponent(at),"publish_hold_set_at=eq.","do_not_publish=eq.true"])assert.ok(writes[0].path.includes(key));
    assert.deepEqual(Object.keys(body).sort(),["auto_publish_enabled","do_not_publish","error_messages","publish_hold_reason",
      "publish_hold_release_actor","publish_hold_release_note","publish_retry_eligible","updated_at"]);
    assert.equal(body.auto_publish_enabled,false);assert.equal(body.publish_hold_release_actor,PHOTO_RELEASE_ACTOR);
    assert.equal(body.error_messages.Asset_Need_Status,"Not Needed");assert.equal("Publish_Hold_Reason" in body.error_messages,false);
    assert.equal(body.error_messages[PHOTO_RELEASE_RECEIPT].requires_human_approval,true);
    const released={...row,...body},entry={row:released,record:record(released),profileId:rec(905)};
    const disposition=factorySupabaseApprovalDisposition(entry);
    assert.equal(disposition.eligible,true,disposition.reason);assert.equal(disposition.already_satisfied,false);
    if(kind==="TikTok Slideshow")assert.ok(ordinaryTikTokPhotoSnapshot(entry));
    assert.equal(photoPostReleaseBlock(released),"different_hold");
  });

test("leftover hold wording blocks publishing; released wording does not",()=>{
  const base={id:rec(1),fields:{Auto_Publish_Enabled:true,Review_Status:"Approved",Output_Status:"Approved for Publishing",
    Publish_Status:"Ready to Schedule",Scheduled_Post_Date:"2026-12-28T12:00:00Z"}};
  const now=Date.parse("2026-12-28T12:01:00Z");
  assert.equal(assessFreshSupabasePublish({...base,publish_hold_reason:RECOVERY_HOLD},{nowMs:now}).reason,"retained_publish_hold");
  assert.notEqual(assessFreshSupabasePublish({...base,publish_hold_reason:null},{nowMs:now}).reason,"retained_publish_hold");
});

test("anything other than this exact untouched hold is left alone",()=>{
  const {row}=sample();assert.equal(photoPostReleaseBlock(row),null);
  const bag=row.error_messages;
  for(const [change,reason] of [
    [{publish_hold_reason:"Copyright review"},"different_hold"],[{publish_hold_source:"operator"},"different_hold"],
    [{publish_hold_actor:rec(9)},"different_hold"],[{do_not_publish:false},"different_hold"],
    [{output_status:"In Production"},"not_waiting_for_review"],[{review_status:"Changes Requested"},"not_waiting_for_review"],
    [{auto_publish_enabled:true},"not_waiting_for_review"],[{scheduled_post_date:"2026-12-30T00:00:00Z"},"schedule_or_provider_evidence"],
    [{platform_post_url:"https://x"},"schedule_or_provider_evidence"],[{test_run_id:"t"},"schedule_or_provider_evidence"],
    [{error_messages:{...bag,Studio_Render_Review_Hold_Active:true}},"separate_safety_or_provider_evidence"],
    [{error_messages:{...bag,TikTok_Draft_Publish_ID:"p"}},"separate_safety_or_provider_evidence"],
    [{error_messages:{...bag,SM_Factory_Supabase_Approval_Receipt:{a:1}}},"separate_safety_or_provider_evidence"],
    [{output_caption:" "},"caption_missing"],[{selected_clip_count:2},"photo_inventory_unverified"],
    [{render_clip_list:[...row.render_clip_list].reverse()},"photo_inventory_unverified"],
    [{studio_preview_url:"https://media.chicagoshining.com/studio/previews/x.jpg"},"preview_mismatch"],
    [{platform_output_type:"TikTok Video"},"post_type_not_covered"],
  ])assert.equal(photoPostReleaseBlock({...row,...change}),reason,JSON.stringify(change).slice(0,80));
});

test("owner, history, rights and photo problems keep the hold",async()=>{
  const run=async(edit,fetcher)=>{const s=sample();edit?.(s.tables);return (await verifyPhotoPost(s.row,{read:s.read,fetcher:fetcher?fetcher(s):s.fetcher})).reason;};
  assert.equal(await run(),undefined);
  assert.equal(await run(t=>{t.production_request_outputs[0].enabled=false;}),"owner_unverified");
  assert.equal(await run(t=>{t.production_requests[0].promoted_content_item_id=uuid(5);}),"owner_unverified");
  assert.equal(await run(t=>{t.platform_output_hold_events.push({reason:"Legal",source:"operator"});}),"hold_history_unverified");
  assert.equal(await run(t=>{t.platform_output_hold_events=[];}),"hold_history_unverified");
  assert.equal(await run(t=>{t.production_requests[0].master_assets.pop();}),"source_photo_unverified");
  assert.equal(await run(t=>{t.media_assets[1].do_not_use=true;}),"photo_rights_unverified");
  assert.equal(await run(t=>{t.media_assets[1].profile=rec(1);}),"photo_rights_unverified");
  const photo=body=>s=>async u=>u===s.row.thumbnail_url?s.fetcher(u):new Response(body(u),{headers:{"Content-Type":"image/jpeg"}});
  assert.equal(await run(null,photo(()=>jpeg(1080,1350))),"photo_shape_unverified");
  assert.equal(await run(null,photo(()=>jpeg(1080,1920))),"duplicate_photo");
  assert.equal(await run(null,photo(()=>new Uint8Array(8*1024*1024+1))),"photo_file_too_large");
  assert.equal(await run(null,()=>async()=>new Response(null,{status:404})),"photo_unavailable");
  assert.equal(await run(null,s=>async u=>u===s.row.thumbnail_url?new Response(null,{status:404}):s.fetcher(u)),"cover_unavailable");
});

test("rotates past a post that cannot pass, two per run, and an idle run is one read",async()=>{
  const samples=[1,2,3,4,5].map(i=>sample("Facebook Post",i));samples[0].row.output_caption="";
  const seen=[],reads=[];
  const read=async path=>{reads.push(path);if(!path.startsWith("platform_outputs"))return samples[0].read(path);
    if(path.includes("limit=25"))return samples.map(s=>({id:s.row.id}));
    return [samples.find(s=>path.includes(s.row.id)).row];};
  const write=async(path,body)=>[{...samples.find(s=>path.includes(s.row.id)).row,...body}];
  for(let slot=0;slot<5;slot++){
    const out=await releaseVerifiedPhotoPosts({read,write,slot,fetcher:samples[0].fetcher});
    assert.ok(out.results.length<=2);seen.push(...out.results);
  }
  assert.equal(new Set(seen.map(r=>r.output)).size,5);
  assert.deepEqual(seen.filter(r=>r.status==="kept").map(r=>r.reason),["caption_missing","caption_missing"]);
  reads.length=0;
  const idle=await releaseVerifiedPhotoPosts({read:async p=>{reads.push(p);return [];},write:async()=>assert.fail("no write")});
  assert.equal(idle.waiting,0);assert.equal(reads.length,1);
  assert.equal((await releaseVerifiedPhotoPosts({read:async()=>assert.fail("no read"),healthy:()=>false})).status,"deferred");
});

test("a post that changes during the check is not released",async()=>{
  const {read,fetcher}=sample();
  assert.equal((await releaseVerifiedPhotoPosts({read,fetcher,write:async()=>[]})).results[0].status,"changed_try_later");
});

test("wording cleanup only touches released posts still waiting for approval",async()=>{
  let call;const write=async(path,body)=>{call={path,body};return [{output_number:1},{output_number:2}];};
  assert.deepEqual(await clearReleasedHoldWording({write,now:()=>at}),{cleared:2});
  for(const part of ["do_not_publish=eq.false","output_status=eq.Ready%20for%20Review","publish_hold_reason=eq.","publish_hold_released_at=not.is.null",
    "studio_scheduled_at=is.null","production_approved_at=is.null"])assert.ok(call.path.includes(part),part);
  assert.deepEqual(call.body,{publish_hold_reason:null,updated_at:at});
  await clearReleasedHoldWording({write,outputId:uuid(1)});assert.ok(call.path.startsWith("platform_outputs?id=eq."+uuid(1)));
  assert.deepEqual(await clearReleasedHoldWording({write:async()=>assert.fail("no write"),outputId:"x&id=neq.1"}),{cleared:0});
});

test("jpeg header and worker wiring",()=>{
  assert.deepEqual(jpegSize(jpeg(1080,1920)),{w:1080,h:1920});assert.equal(jpegSize(new Uint8Array([1,2,3,4,5])),null);
  const w=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
  assert.equal(w.split("runPhotoPostReviewPass({").length,2);
  const lane=w.split("const qualityLanes = normalCapacityQualityPlan(")[1].split("const normalMaintenance = normalCapacityMaintenancePlan(")[0];
  assert.ok(lane.includes("runPhotoPostReviewPass({"));
  assert.deepEqual(Object.keys(photoReleasePatch(sample().row,[],at)).filter(k=>/schedul|review_status|output_status|approved/.test(k)),[]);
});

test("scheduled pass: every 20 minutes, a video release is finished at once, errors never escape",async()=>{
  const calls=[],logger={info(){},warn(){}};
  const rest=async(path,opts)=>{calls.push(opts?.method||"GET");return [];};
  const run=(slot,extra={})=>{calls.length=0;return runPhotoPostReviewPass({rest,scheduledAt:slot*300000,healthy:()=>true,logger,...extra});};
  for(const slot of [0,2,3]){assert.equal(await run(slot),null);assert.deepEqual(calls,[]);}
  assert.equal((await run(1)).waiting,0);assert.deepEqual(calls,["PATCH","GET"]);
  await run(0,{receipt:{output_id:uuid(1),review_release:{status:"released_for_review"}}});assert.deepEqual(calls,["PATCH"]);
  assert.equal(await run(1,{healthy:()=>false}),null);assert.deepEqual(calls,[]);
  assert.equal(await run(1,{rest:async()=>{throw Error("down");}}),null);
});
