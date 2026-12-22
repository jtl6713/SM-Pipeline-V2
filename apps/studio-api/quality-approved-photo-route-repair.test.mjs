import test from "node:test";
import assert from "node:assert/strict";
import {planApprovedPhotoRouteRepair,repairApprovedPhotoRoute} from "./quality-approved-photo-route-repair.mjs";
const now=Date.parse("2026-12-02T00:00:00Z"),due="2026-12-02T05:00:00Z",rid="recAAAAAAAAAAAAAA",profile="recBBBBBBBBBBBBBB",asset="recCCCCCCCCCCCCCC",url="https://media.chicagoshining.com/studio/previews/test/1.jpg",drive="abcdefghijklmnop",cover="https://media.chicagoshining.com/studio/previews/thumbnails/test/cover-9x16.png";
function fixture(){
 const clip={order:1,media_asset_record_id:asset,google_drive_file_id:drive,url};
 const a={authority:"supabase",actor_provenance:"authenticated_factory_submission",approval_actor_record_id:"recDDDDDDDDDDDDDD",output_record_id:rid,profile_record_id:profile,output_number:1,scheduled:true,published:false,request_id:"request",scheduled_for:due,approved_at:"2026-12-01T12:00:00Z",tiktok_photo_package:{version:"ordinary-tiktok-photo-v1",identity:[rid,1,profile,null,cover,"title","caption",[[1,asset,drive,url]]]}};
 const row={id:"uuid",updated_at:"2026-12-01T12:00:00Z",airtable_record_id:rid,output_number:1,platform:"TikTok",platform_output_type:"TikTok Slideshow",render_status:"Native Photo Route",publish_method:"Automated",output_status:"Approved for Publishing",review_status:"Approved",publish_status:"Ready to Schedule",tiktok_draft_status:"Waiting for Schedule",do_not_publish:false,auto_publish_enabled:true,scheduled_post_date:due,studio_scheduled_at:due,selected_clip_count:1,image_count:null,asset_aspect_family:null,image_output_selected:null,tiktok_draft_type:null,thumbnail_url:cover,output_title:"title",output_caption:"caption",selected_assets:{selected_clips:[clip]},render_clip_list:[clip],error_messages:{SM_Factory_Supabase_Approval_Receipt:a}};
 const fields={Output_ID:1,Content_Profile:[profile],Platform:"TikTok",Platform_Output_Type:"TikTok Slideshow",Render_Status:"Native Photo Route",Selected_Clip_Count:1,Thumbnail_URL:cover,Output_Caption:"caption",SM_Factory_Supabase_Approval_Receipt:a};
 return {row,profileId:profile,record:{id:rid,fields}};
}
test("repair exact future missing metadata only, never rearm or change a slot",()=>{
 const e=fixture(),p=planApprovedPhotoRouteRepair(e,now,{preventive:true});
 assert.ok(p);assert.deepEqual(p.fields,{image_count:1,asset_aspect_family:"9:16",image_output_selected:true,tiktok_draft_type:"Single Photo"});
 assert.equal(planApprovedPhotoRouteRepair(e,now),null);
 for(const [k,v] of [["publish_hold_reason","owner"],["image_count",2],["image_output_selected",false],["studio_scheduled_at",null],["publish_retry_eligible",false],["tiktok_draft_status","Processing"],["publish_status","Failed"]]){const x=fixture();x.row[k]=v;assert.equal(planApprovedPhotoRouteRepair(x,now,{preventive:true}),null,k);}
 for(const [k,v] of [["Publish_Attempt_Count",1],["Studio_Publish_Dispatch_Count",1],["Publish_Error_Stage","TTD0_ROUTE"],["TikTok_Draft_Publish_ID","existing"]]){const x=fixture();x.row.error_messages[k]=v;assert.equal(planApprovedPhotoRouteRepair(x,now,{preventive:true}),null,k);}
 assert.equal(planApprovedPhotoRouteRepair(e,Date.parse(due)-900000,{preventive:true}),null);
});
test("immutable fence blocks before any read or mutation; disabled switch blocks",async()=>{
 let reads=0;
 const deps={preventive:true,lock:fn=>fn(),fence:async()=>({}),read:async()=>{reads++;return fixture();}};
 assert.equal((await repairApprovedPhotoRoute({},rid,deps)).reason,"prior_first_send_fence");assert.equal(reads,0);
 assert.equal((await repairApprovedPhotoRoute({STUDIO_3159_PREDUE_PHOTO_REPAIR_DISABLED:"true"},rid,deps)).reason,"predue_repair_disabled");
});

test("exact source, CAS and durable readback correct metadata without schedule or provider writes",async()=>{
 let e=fixture(),patches=0,reads=0;const original=structuredClone(e.row),a=original.error_messages.SM_Factory_Supabase_Approval_Receipt;
 const out=await repairApprovedPhotoRoute({},rid,{preventive:true,now:()=>now,lock:fn=>fn(),fence:async()=>null,read:async()=>{reads++;return structuredClone(e);},verify:async projected=>{assert.equal(projected.row.image_count,1);return true;},rest:async(q,opts)=>{
  if(q.startsWith("media_assets?"))return [{airtable_record_id:asset,active:true,do_not_use:false,google_drive_file_id:drive,metadata:{rights_status:"Owned",content_profile_airtable_id:profile}}];
  if(q.startsWith("tiktok_handoff_claims?"))return [];
  assert.equal(opts.method,"PATCH");assert.match(q,/updated_at=eq\./);patches++;
  const allowed=["image_count","asset_aspect_family","image_output_selected","tiktok_draft_type","error_messages","updated_at"];
  assert.deepEqual(Object.keys(opts.body).sort(),allowed.sort());
  assert.deepEqual(opts.body.error_messages.SM_Factory_Supabase_Approval_Receipt,a);
  Object.assign(e.row,opts.body);return [{id:e.row.id}];
 }});
 assert.equal(out.status,"repaired_metadata");assert.equal(patches,1);assert.equal(reads,3);
 assert.equal(e.row.scheduled_post_date,original.scheduled_post_date);assert.equal(e.row.studio_scheduled_at,original.studio_scheduled_at);assert.equal(e.row.publish_status,original.publish_status);assert.equal(out.publish_actions,0);assert.equal(out.schedule_actions,0);
});

test("Failed route native admission validates cached revision and profile before other reads; no rearm or provider work",async()=>{
 const e=fixture();e.row.publish_status="Failed";e.row.tiktok_draft_status="Needs Asset Repair";e.row.error_messages.Publish_Error_Stage="TTD0_ROUTE";
 let reads=0;const deps={failedOnly:true,expectedRevision:e.row.updated_at,expectedProfile:profile,now:()=>now,lock:fn=>fn(),fence:async()=>null,
    read:async()=>{reads++;return structuredClone(e)},rest:async()=>assert.fail("no further read")};
 assert.equal((await repairApprovedPhotoRoute({},rid,{...deps,expectedRevision:"2026-12-01T11:00:00Z"})).reason,"cached_revision_changed");
 assert.equal((await repairApprovedPhotoRoute({},rid,{...deps,expectedProfile:"recEEEEEEEEEEEEEE"})).reason,"cached_profile_changed");
 assert.equal(reads,2);
 assert.equal((await repairApprovedPhotoRoute({},rid,{...deps,fence:async()=>({})})).reason,"prior_first_send_fence");
 assert.equal(reads,2);
 let patches=0;
 const result=await repairApprovedPhotoRoute({},rid,{...deps,verify:async()=>true,rest:async(q,opts)=>{
  if(q.startsWith("media_assets?"))return [{airtable_record_id:asset,active:true,do_not_use:false,google_drive_file_id:drive,metadata:{rights_status:"Owned",content_profile_airtable_id:profile}}];
  if(q.startsWith("tiktok_handoff_claims?"))return [];
  assert.equal(opts.method,"PATCH");assert.match(q,/publish_status=eq.Failed/);assert.match(q,/updated_at=eq\./);patches++;
  assert.equal(opts.body.error_messages.Studio_3466_Autonomous_Photo_Route_Repair_v1.rearm_authorized,false);
  assert.equal(opts.body.publish_status,undefined);assert.equal(opts.body.scheduled_post_date,undefined);
  Object.assign(e.row,opts.body);return [{id:e.row.id}];
 }});
 assert.equal(result.status,"repaired_metadata");assert.equal(patches,1);assert.equal(e.row.publish_status,"Failed");
 assert.equal(result.publish_actions,0);assert.equal(result.schedule_actions,0);
});
