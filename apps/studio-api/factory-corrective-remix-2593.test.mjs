import test from "node:test";
import assert from "node:assert/strict";
import {correctiveRemixOptions,correctiveEligibility,prepareCorrectiveRemix,acceptCorrectiveRemix,correctiveRemixReleaseEnabled} from "./factory-corrective-remix-2593.mjs";
const rev="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",profile="recPPPPPPPPPPPPPP",id="11111111-1111-1111-1111-111111111111",content="22222222-2222-2222-2222-222222222222",pid="33333333-3333-3333-3333-333333333333",aid="44444444-4444-4444-4444-444444444444";
const clip={id:"studio-source-1",mediaAssetRecordId:"recAAAAAAAAAAAAAA",googleDriveFileId:"variantDriveID123",order:1,startFrame:0,durationFrames:900,mediaKind:"photo",url:"https://media.chicagoshining.com/studio/previews/photo.jpg",src:"https://media.chicagoshining.com/studio/previews/photo.jpg",caption:"preserve"};
function fixture(approved=true){return {id,airtable_record_id:"recOOOOOOOOOOOOOO",content_item_id:content,content_profile_id:pid,updated_at:"2026-12-11T12:00:00Z",platform:approved?"Instagram":"YouTube",studio_output_type:approved?"Reel":"Slideshow Video",output_status:approved?"Approved for Publishing":"Changes Requested",review_status:approved?"Approved":"Changes Requested",render_status:"Rendered",remotion_job_id:"old-job",final_file_url:"old-final",studio_preview_url:"old-preview",output_filename:"studio-original.mp4",do_not_publish:approved,auto_publish_enabled:approved,publish_hold_source:approved?"quality_assurance_2593":null,publish_hold_reason:approved?"failed":null,studio_scheduled_at:approved?"2026-12-23T00:00:00Z":null,render_total_frames:approved?900:null,
error_messages:approved?{SM_Creative_QA_Hold_2593:{status:"failed",render_job_id:"old-job"},SM_Factory_Supabase_Approval_Receipt:{approved_at:"2026-11-23"}}:{},
selected_assets:{selected_clips:[{media_asset_record_id:clip.mediaAssetRecordId,google_drive_file_id:clip.googleDriveFileId,url:clip.url,order:1}]},remotion_props:{compositionId:"ChicagoShiningPhotoSequence",width:1080,height:1920,durationInFrames:900,fps:30,filename:"studio-original.mp4",expectedClipCount:1,clips:[structuredClone(clip)],music:{url:"",volume:0},watermarkRequired:true,watermarkUrl:"https://drive.google.com/uc?id=brandWatermark123"}};}
const input={expected_job_id:"old-job",expected_updated_at:"2026-12-11T12:00:00Z",reason:"Restore intended narration and correct mark",voiceover:true,background_music:true,music_asset_id:aid,mix:{music:.3,ducked:.08,voice:1,ducking:true,fade:6},restore_original_clip_ids:[clip.id]};
const catalog=(role)=>({id:aid,airtable_record_id:clip.mediaAssetRecordId,asset_role:role,asset_status:"Available",active:true,do_not_use:false,google_drive_file_id:role==="Music"?"musicDriveID123":"catalogDriveID123",metadata:{rights_status:"Owned",content_profile_airtable_id:profile,source_master_drive_id:"sourceMasterID123",music_duration_probe_v1:{sha256:"a".repeat(64),drive_file_id:"musicDriveID123",duration_seconds:60}}});
const read=async(_env,path)=>{if(path.startsWith("content_items?"))return [{id:content,content_profile_id:pid,voiceover_status:"Generated",extras:{Voiceover_Google_Drive_File_ID:"voiceDriveID123",Voiceover_URL:"https://drive.google.com/uc?id=voiceDriveID123",Voiceover_Normalization_Status:"Normalized",Voiceover_Duration_Seconds:"8"}}];return [catalog(path.startsWith("media_assets?id=")?"Music":"Raw Photo")];};
const plan=(row=fixture(),i=input,rest=read)=>prepareCorrectiveRemix({},{row,profile,revisionId:rev,actor:"authenticated-owner",input:i},rest);
test("held approved Reel and rejected legacy YouTube video plan exact isolated payload without mutating historical row",async()=>{
 for(const row of [fixture(),fixture(false)]){
  const before=structuredClone(row);assert.equal(correctiveEligibility(row).eligible,true);
  const p=await plan(row);assert.deepEqual(row,before);assert.equal(p.payload.clips[0].googleDriveFileId,"sourceMasterID123");assert.equal(p.payload.clips[0].caption,clip.caption);
  assert.equal(p.payload.durationIsExplicit,true);assert.equal(p.payload.timingMode,"authoritative");assert.equal(p.payload.durationInFrames,900);assert.equal(p.payload.clips[0].durationFrames,900);assert.equal(p.payload.clips[0].mediaAssetRecordId,clip.mediaAssetRecordId);
  assert.equal(p.payload.watermarkUrl,row.remotion_props.watermarkUrl);assert.equal(p.payload.voiceover.volume,1);assert.equal(p.payload.music.volume,.3);
  assert.equal(p.fresh_human_review_required,true);assert.equal(p.publication_authorized,false);
 }
});
test("published, stale, unrelated hold, provider attempt, source order and source profile are fenced",async()=>{
 for(const patch of [{published_at:"now"},{platform_post_url:"post"},{publish_hold_source:"copyright"},{error_messages:{Publish_Attempt_Count:1}},{do_not_publish:false},{render_status:"Rendering"}])assert.equal(correctiveEligibility({...fixture(),...patch}).eligible,false);
 const bad=fixture();bad.selected_assets.selected_clips[0].order=2;assert.equal(correctiveEligibility(bad).eligible,false);
 await assert.rejects(plan(fixture(),{...input,expected_job_id:"changed"}),/fresh render identity/);
 await assert.rejects(plan(fixture(),{...input,restore_original_clip_ids:["other"]}),/unknown/);
 await assert.rejects(plan(fixture(),input,async(e,p)=>p.startsWith("media_assets?id=")?[{...catalog("Music"),metadata:{rights_status:"Unknown"}}]:read(e,p)),/rights/);
 await assert.rejects(plan(fixture(),input,async(e,p)=>p.startsWith("media_assets?airtable_record_id")?[{...catalog("Raw Photo"),metadata:{...catalog("Raw Photo").metadata,content_profile_airtable_id:"recXXXXXXXXXXXXXX"}}]:read(e,p)),/lineage/);
});
test("unreleased correction cannot mutate production even with valid plan",async()=>{
 let calls=0;await assert.rejects(acceptCorrectiveRemix({}, {row:fixture(),plan:await plan()},async()=>{calls++;}),/protected SQL/);assert.equal(calls,0);
});

test("read-only choices exclude unknown rights and expose no private media URLs",async()=>{
 const bad={...catalog("Music"),id:"55555555-5555-5555-5555-555555555555",metadata:{...catalog("Music").metadata,rights_status:"Unknown"}};
 const row=fixture(),before=structuredClone(row);
 const choices=await correctiveRemixOptions({}, {row,profile},async(e,p)=>p.startsWith("media_assets?asset_role=")?[{...catalog("Music"),asset_name:"Test music"},bad]:read(e,p));
 assert.equal(choices.eligible,true);assert.equal(choices.release_enabled,false);assert.equal(choices.narration_available,true);
 assert.deepEqual(choices.music.map(a=>a.id),[aid]);assert.deepEqual(choices.clips.map(a=>a.id),[clip.id]);assert.deepEqual(row,before);
 assert.doesNotMatch(JSON.stringify(choices),/DriveID|https:\/\//);
 assert.equal((await correctiveRemixOptions({}, {row:{...row,published_at:"now"},profile},()=>{throw Error("must not read")})).eligible,false);
});

test("protected release opens only original held IG 11035, never a sibling or changed job",async()=>{
 const row={...fixture(),airtable_record_id:"rec41qXdPgUTOF3p9",output_number:11035,remotion_job_id:"job-20261122042645-03be763f"};
 row.error_messages.SM_Creative_QA_Hold_2593.render_job_id=row.remotion_job_id;
 assert.equal(correctiveRemixReleaseEnabled(row),true);
 for(const patch of [{output_number:11036},{airtable_record_id:"rec85K1JEs728lA8s"},{remotion_job_id:"changed"},{do_not_publish:false},{publish_hold_source:"owner"}])
  assert.equal(correctiveRemixReleaseEnabled({...row,...patch}),false);
 const p=await plan(row,{...input,expected_job_id:row.remotion_job_id});
 let calls=0;const result=await acceptCorrectiveRemix({}, {row,plan:p},async(_env,path,options)=>{
  calls++;assert.equal(path,"rpc/studio_2593_accept_corrective_remix");
  assert.deepEqual(options.body.p_expected,row);assert.equal(options.body.p_plan,p);
  return {accepted:true,revision_id:rev,output_record_id:row.airtable_record_id,state:"accepted"};
 });
 assert.equal(result.accepted,true);assert.equal(calls,1);
});

test("signed canary acceptance opens only the two exact remaining historical originals",()=>{
 const fb={...fixture(),platform:"Facebook",airtable_record_id:"rec85K1JEs728lA8s",output_number:11036,remotion_job_id:"job-20261122042808-14781746"};
 fb.error_messages.SM_Creative_QA_Hold_2593.render_job_id=fb.remotion_job_id;
 const yt={...fixture(false),airtable_record_id:"recXlCf1u9NOY5TRK",output_number:11032,remotion_job_id:"job-20261122034621-5ec6d85a",publish_status:"Not Ready"};
 assert.equal(correctiveRemixReleaseEnabled(fb),true);
 assert.equal(correctiveRemixReleaseEnabled(yt),true);
 for(const row of [fb,yt]){
  for(const patch of [{output_number:999},{airtable_record_id:"recOOOOOOOOOOOOOO"},{remotion_job_id:"changed"},{published_at:"now"},{platform_post_url:"post"},{render_status:"Rendering"},{publish_hold_source:"owner"}])
   assert.equal(correctiveRemixReleaseEnabled({...row,...patch}),false);
 }
 assert.equal(correctiveRemixReleaseEnabled({...fb,do_not_publish:false}),false);
 assert.equal(correctiveRemixReleaseEnabled({...yt,scheduled_post_date:"2026-12-23"}),false);
 assert.equal(correctiveRemixReleaseEnabled({...yt,auto_publish_enabled:true}),false);
});
