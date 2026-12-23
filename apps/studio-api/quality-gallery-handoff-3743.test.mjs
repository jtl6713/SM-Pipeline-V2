import test from "node:test";
import assert from "node:assert/strict";
import {assessGalleryHandoff,runQualityGalleryHandoff,classifyGalleryPrevention} from "./quality-gallery-handoff-3743.mjs";
import {readFile} from "node:fs/promises";
const id="recAAAAAAAAAAAAAA",rid="recBBBBBBBBBBBBBB",pid="recCCCCCCCCCCCCCC",idea="recDDDDDDDDDDDDDD";
const uuid=i=>"11111111-1111-4111-8111-11111111111"+i;
const sha="a".repeat(64),key="SM_Studio_Native_Gallery_2873";
const stamp="2026-12-02T12:00:00Z";
const clips=[1,2].map(i=>({order:i,url:"https://media.chicagoshining.com/studio/previews/a"+i+".jpg",sha256:sha,media_asset_record_id:i===1?id:rid,google_drive_file_id:"drive-identity-"+i,is_cover:i===1}));
const fixture=()=>{const marker={complete:true,human_approval_required:true,provider_writes:0,request_id:rid,package_sha256:sha,prepared_at:stamp,slide_count:2};return {id:uuid(1),airtable_record_id:id,content_item_id:uuid(2),content_profile_id:uuid(3),output_number:12345,platform:"Instagram",platform_output_type:"Instagram Carousel",studio_output_type:"Carousel",output_status:"Ready for Review",review_status:null,render_status:"Native Photo Route",publish_status:"Not Ready",do_not_publish:false,auto_publish_enabled:false,aspect_ratio:"4:5",output_caption:"Cloud Gate",updated_at:"2026-12-02T12:01:00Z",selected_clip_count:2,selected_assets:{authority:"studio_owner_uploaded_exact_source",production_request_record_id:rid,[key]:marker,selected_clips:clips},render_clip_list:clips,error_messages:{[key]:marker,SM_Factory_Supabase_Approval_Receipt:{approved_at:"2026-11-22T12:00:00Z"}}}};
test("historical approval is not a new approval; only an already prepared later revision is eligible",()=>{
 assert.equal(assessGalleryHandoff(fixture()).status,"eligible");
 for(const change of [{review_status:"Approved"},{review_status:"Review Sent"},{do_not_publish:true},{auto_publish_enabled:true},{scheduled_post_date:stamp},{production_approved_at:stamp},{platform_publish_response:{id:"p"}},{render_clip_list:[]},{error_messages:{}},{error_messages:{...fixture().error_messages,SM_Factory_Supabase_Approval_Receipt:{approved_at:stamp}}},{error_messages:{...fixture().error_messages,SM_NYC_Creative_Copy_Repair_20261122:{media_replacement_in_progress:true}}}]){
   assert.notEqual(assessGalleryHandoff({...fixture(),...change}).status,"eligible");
 }
});
function harness({bytes=true,active=false,ambiguous=false,change=false,partial=false}={}){
 let row=fixture(),writes=[],reads=0,ledger=new Map(),locks=0;
 const slides=clips.map((c,i)=>({id:uuid(i+5),airtable_record_id:"rec"+String(i+1).padStart(14,"0"),current_order:i+1,deleted_from_carousel:false,fields:{"Platform Output":[id],PO_Output_ID:[row.output_number],"Final Image URL":c.url,"Is Cover":i===0,Asset_4x5_Public_Status:"Ready",Asset_4x5_Public_URL:c.url,[key]:{request_id:rid,package_sha256:sha,sha256:sha,owned_media_verified:true,human_approval_required:true}}}));
 const paths=[];
 const read=async path=>{
   paths.push(path);
   if(path.startsWith("platform_outputs?airtable_record_id=")){reads++;return [row]}
   if(path.startsWith("platform_outputs?"))return [row];
   if(path.startsWith("carousel_slides?"))return partial?null:slides;
   if(path.startsWith("content_items?"))return [{id:uuid(2),content_profile_id:uuid(3),production_request_id:uuid(4)}];
   if(path.startsWith("production_requests?"))return [{id:uuid(4),airtable_record_id:rid,promoted_content_item_id:uuid(2),request_status:"Promoted",production_job:{step:"done"},idea_candidate_id:uuid(5),updated_at:stamp,output_plan:{items:[{platform:"Instagram",output_type:"Carousel"}]}}];
   if(path.startsWith("content_profiles?"))return [{id:uuid(3),airtable_record_id:pid}];
   if(path.startsWith("idea_candidates?"))return [{id:uuid(5),airtable_record_id:idea,content_profile_id:uuid(3)}];
   throw Error(path);
 };
 const opts={read,patch:async(path,body)=>{writes.push({path,body});if(ambiguous)throw Error("timeout");row={...row,...body};return [row]},bucket:{get:async k=>ledger.get(k),put:async(k,v)=>{ledger.set(k,v);return {etag:"test"}}},lock:async(_id,fn)=>{locks++;return fn()},preflight:async r=>{assert.equal(r.review_status,"Review Sent");return {studioOwned:true,pending:2,slides}},claimSafe:async()=>!active,claim:async()=>({admitted:true}),release:async()=>{},heartbeat:()=>({assertOwned(){},stop:async()=>{}}),checkBytes:async()=>{if(change)row={...row,updated_at:"2026-12-02T12:03:00Z"};return bytes},now:()=>new Date("2026-12-02T12:05:00Z")};
 return {opts,writes,ledger,paths,get row(){return row},get locks(){return locks}};
}
test("one verified status-only repair retains media and historical receipt, never approves or schedules",async()=>{
 const h=harness(),original=h.row;
 const r=await runQualityGalleryHandoff({},h.opts);
 assert.equal(r.status,"repaired");assert.equal(h.writes.length,1);
 assert.deepEqual(Object.keys(h.writes[0].body).sort(),["error_messages","review_status","updated_at"]);
 assert.match(h.writes[0].path,/review_status=is.null/);assert.match(h.writes[0].path,/auto_publish_enabled=eq.false/);
 assert.deepEqual(h.row.selected_assets,original.selected_assets);
 assert.deepEqual(h.row.error_messages.SM_Factory_Supabase_Approval_Receipt,original.error_messages.SM_Factory_Supabase_Approval_Receipt);
 assert.equal(r.approval_actions+r.schedule_actions+r.publish_actions,0);
 const candidate=h.paths.find(path=>path.includes("error_messages->"+key+"->>complete=eq.true"));
 const exact=h.paths.find(path=>path.startsWith("platform_outputs?airtable_record_id="));
 assert.match(candidate,/error_messages:studio_home_overview_error_messages/);
 assert.doesNotMatch(candidate,/,error_messages,/);
 assert.match(exact,/,error_messages,/);
 assert.doesNotMatch(exact,/studio_home_overview_error_messages/);
 assert.equal((await runQualityGalleryHandoff({},h.opts)).status,"checked");
 assert.equal(h.writes.length,1);
});
test("unknown inventory, active claim, byte failure and concurrent revision do not write",async()=>{
 for(const opts of [{partial:true},{active:true},{bytes:false},{change:true}]){
  const h=harness(opts);const r=await runQualityGalleryHandoff({},h.opts);assert.notEqual(r.status,"repaired");assert.equal(h.writes.length,0);
 }
});
test("ambiguous write remains durably reserved; no repeated mutation",async()=>{
 const h=harness({ambiguous:true});assert.equal((await runQualityGalleryHandoff({},h.opts)).status,"unverified");assert.equal(h.writes.length,1);
 assert.equal((await runQualityGalleryHandoff({},h.opts)).status,"checked");assert.equal(h.writes.length,1);
});
test("guarded scheduler and ordinary Worker use same healthy Quality maintenance lane",async()=>{
 const s=await readFile(new URL("./worker.js",import.meta.url),"utf8");
 assert.match(s,/import \{runQualityGalleryHandoff\} from "\.\/quality-gallery-handoff-3743\.mjs"/);
 assert.match(s,/QUALITY_GALLERY_HANDOFF_3743_DISABLED/);
 assert.match(s,/runQualityGalleryHandoff\(env\)/);
 const lane=s.slice(s.indexOf("// #3743: use the existing Quality maintenance lease"),s.indexOf("// #3159: emergency scheduler containment"));
 assert.match(lane,/!windowsOutageState\(\)\.active && !windowsOutageProductionPaused\(\)/);
 assert.match(lane,/!recoverySupabaseCircuitOpen\(\)/);
 assert.match(lane,/runNormalCapacityMaintenance\(env.STUDIO_MEDIA,"quality"/);
 assert.match(lane,/Date.now\(\)-scheduledAt<60000/);
});

test("#4630: prevention classifies exact gallery defects without a new query or publication action",()=>{
 const row=fixture(),good=clips.map((c,i)=>({deleted_from_carousel:false,current_order:i+1,fields:{"Platform Output":[id],PO_Output_ID:[row.output_number],"Final Image URL":c.url,Asset_4x5_Public_URL:c.url,Asset_4x5_Public_Status:"Ready",IG_Public_Asset_Status:"Ready",IG_Public_Asset_URL:c.url,Asset_Family_Key:c.media_asset_record_id,"Google Drive File ID":c.google_drive_file_id,[key]:{sha256:String(i+1).repeat(64)}}}));
 const inventory={verified:true};
 assert.equal(classifyGalleryPrevention(row,good,inventory),null);
 assert.equal(classifyGalleryPrevention(row,good.slice(0,1),inventory).blocker,"missing_slides");
 assert.equal(classifyGalleryPrevention(row,[...good,good[0]],inventory).blocker,"excess_slides");
 for(const [mutate,expected] of [
  [s=>{s[1].current_order=1},"ownership_or_order_mismatch"],
  [s=>{s[1].fields.Asset_4x5_Public_URL=""},"missing_public_image_binding"],
  [s=>{s[1].fields.Asset_Family_Key=s[0].fields.Asset_Family_Key},"duplicate_source_or_image"],
  [s=>{s[1].fields[key].sha256=s[0].fields[key].sha256},"duplicate_source_or_image"],
  [s=>{s[1].fields.IG_Public_Asset_URL=""},"prepared_ig_public_binding_missing"],
 ]){const s=structuredClone(good);mutate(s);assert.equal(classifyGalleryPrevention(row,s,inventory).blocker,expected);}
 assert.equal(classifyGalleryPrevention(row,good,{verified:false}).blocker,"prepared_revision_or_review_evidence_invalid");
});
