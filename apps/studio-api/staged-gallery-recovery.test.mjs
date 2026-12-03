import test from "node:test";
import assert from "node:assert/strict";
import { stagedGalleryCandidate,GALLERY_STAGE_CUTOFF,committedGalleryReservation,exactGalleryFinalizationReadback,galleryCanaryCanAdvance,advanceVerifiedGalleryCanary,galleryDiscoveryPath,nextGalleryDiscoveryCursor,untouchedGalleryInitial,runStagedGalleryRecovery,galleryReadyCountRepairPlan,repairGalleryReadyCount } from "./staged-gallery-recovery.mjs";
const id="rec12345678901234", profile="rec12345678901235";
const now=GALLERY_STAGE_CUTOFF+600000;
const fresh=()=>({profileId:profile,profileUuid:"profile-uuid",row:{airtable_record_id:id,content_item_id:"content",platform:"Instagram",platform_output_type:"Instagram Carousel",studio_output_type:"Carousel",render_status:"Native Photo Route",review_status:"Approved",output_status:"Approved for Publishing",publish_status:"Ready to Publish",publish_method:"Automated",do_not_publish:false,auto_publish_enabled:true,scheduled_post_date:new Date(now-1000).toISOString(),studio_scheduled_at:new Date(now-1000).toISOString(),asset_set_revision:"r1"},record:{id,fields:{Platform:"Instagram",Platform_Output_Type:"Instagram Carousel",Review_Status:"Approved",Output_Status:"Approved for Publishing",Publish_Status:"Ready to Publish",Do_Not_Publish:false,Auto_Publish_Enabled:true,Scheduled_Post_Date:new Date(now-1000).toISOString(),Image_Count:4,Assets_Ready_Count:4,Output_Caption:"Verified gallery",IG_Carousel_Status:"Ready for Asset Prep"}}});
const proof=e=>({version:"3159-gallery-v1",output_record_id:id,profile_id:profile,due_ms:Date.parse(e.row.scheduled_post_date),asset_revision:"r1",started_ms:now-500});
test("only fresh exact approved native slot enters prep",()=>{
 const e=fresh(); assert.equal(stagedGalleryCandidate(e,now).stage,"ap0c");
 for(const [k,v] of [["do_not_publish",true],["auto_publish_enabled",false],["studio_scheduled_at",null],["test_run_id","test"],["platform_post_url","https://example.org"],["publish_method","Manual"]]){
  const x=fresh();x.row[k]=v;assert.equal(stagedGalleryCandidate(x,now).ok,false,k);
 }
 const x=fresh();x.row.scheduled_post_date=x.row.studio_scheduled_at=new Date(GALLERY_STAGE_CUTOFF-1).toISOString();
 assert.equal(stagedGalleryCandidate(x,now).ok,false);
 assert.equal(stagedGalleryCandidate(e,now+300000).ok,false);
 e.record.fields.Studio_Publish_Dispatch_Count=1;assert.equal(stagedGalleryCandidate(e,now).ok,false);
});
test("continuation requires exact stage-one marker and excludes ambiguous retry",()=>{
 const e=fresh(),m=proof(e);e.row.ig_carousel_status="Assets Ready";
 assert.equal(stagedGalleryCandidate(e,now,m).stage,"ap1c");
 assert.equal(stagedGalleryCandidate(e,now,{...m,profile_id:"wrong"}).ok,false);
 assert.equal(stagedGalleryCandidate(e,now,{...m,asset_revision:"r2"}).ok,false);
 e.row.ig_carousel_status="Retry Pending";assert.equal(stagedGalleryCandidate(e,now,m).ok,false);
 e.row.ig_carousel_status="Publishing";assert.equal(stagedGalleryCandidate(e,now,m).ok,false);
 e.record.fields.IG_Carousel_Published_Media_ID="123456789";assert.equal(stagedGalleryCandidate(e,now,m).stage,"ap5c");
});
test("Facebook route is exact collage only; held review and conflicting IDs never admitted",()=>{
 const e=fresh();e.row.platform="Facebook";e.row.platform_output_type="Facebook Photo Set";e.row.studio_output_type="Multi-Image Post";e.row.fb_resolved_publish_mode="Multi-Photo Collage";
 e.record.fields.Platform="Facebook";e.record.fields.Platform_Output_Type="Facebook Photo Set";delete e.record.fields.IG_Carousel_Status;
 assert.equal(stagedGalleryCandidate(e,now).stage,"fb0");
 e.row.fb_resolved_publish_mode="Slideshow Reel";assert.equal(stagedGalleryCandidate(e,now).ok,false);
 e.row.fb_resolved_publish_mode="Multi-Photo Collage";e.record.fields.Studio_Render_Review_Hold_Active=true;assert.equal(stagedGalleryCandidate(e,now).ok,false);
});

test("gallery reservation must be uniquely committed to exact output, content, lane and slot",()=>{
 const e=fresh();e.row.content_item_airtable_id="rec12345678901236";
 const res={platform_output_record_id:id,output_type:e.row.platform_output_type,content_item_id:e.row.content_item_airtable_id,scheduled_iso:e.row.scheduled_post_date,reservation_id:"reservation",fencing_generation:1,committed_timestamp:new Date(now-100000).toISOString()};
 const lane={ok:true,lane:{content_profile_id:profile,platform:"instagram"},recent_reservations:[res]};
 assert.equal(committedGalleryReservation(e,lane),true);
 for(const platform of ["facebook","Instagram",""])assert.equal(committedGalleryReservation(e,{...lane,lane:{...lane.lane,platform}}),false);
 for(const change of [{bypass:true},{quarantine:{reason:"unknown"}},{recent_reservations:[]},{recent_reservations:[res,res]},{recent_reservations:[{...res,scheduled_iso:new Date(now).toISOString()}]},{recent_reservations:[{...res,content_item_id:"wrong"}]}])assert.equal(committedGalleryReservation(e,{...lane,...change}),false);
 const durable=fresh(),due=durable.row.scheduled_post_date;
 durable.record.fields.SM_Factory_Supabase_Approval_Receipt={authority:"supabase",actor_provenance:"authenticated_factory_submission",approval_actor_record_id:profile,request_id:"request",output_record_id:id,profile_record_id:profile,scheduled:true,published:false,approved_at:new Date(Date.parse(due)-10000).toISOString(),scheduled_for:due};
 const open={ok:true,lane:{content_profile_id:profile,platform:"instagram"},recent_reservations:[]};
 assert.equal(committedGalleryReservation(durable,open),true);
 const occupied={...open,recent_reservations:[{...res,platform_output_record_id:"rec12345678901299",scheduled_iso:due}]};
 assert.equal(committedGalleryReservation(durable,occupied),false);
 const dispatched=structuredClone(durable);dispatched.record.fields.Studio_Publish_Dispatch_Count=1;
 assert.equal(committedGalleryReservation(dispatched,open),false);
 const locked={...open,lock:{owner_operation_id:"busy"}};
 assert.equal(committedGalleryReservation(durable,locked),false);
});
test("new owner and historical hold conflicts fail closed",()=>{
 const e=fresh(),m=proof(e);e.row.ig_carousel_status="Publishing";e.record.fields.IG_Carousel_Published_Media_ID="123456789";
 e.record.fields.Platform_Media_ID="987654321";assert.equal(stagedGalleryCandidate(e,now,m).ok,false);
 delete e.record.fields.Platform_Media_ID;e.row.publish_hold_reason="owner hold";assert.equal(stagedGalleryCandidate(e,now,m).ok,false);
});

test("gallery finalization requires exact canonical provider ID, profile, URL and time",()=>{
 const before=fresh();before.row.content_item_airtable_id="rec12345678901236";
 const receipt={remote_id:"123456789",permalink:"https://www.instagram.com/p/example/",published_at:new Date(now).toISOString()};
 const after=structuredClone(before);
 Object.assign(after.row,{output_status:"Published",publish_status:"Published",platform_post_url:receipt.permalink,published_at:receipt.published_at});
 assert.equal(exactGalleryFinalizationReadback(before,after,receipt),false);
 after.record.fields.IG_Carousel_Published_Media_ID=receipt.remote_id;
 assert.equal(exactGalleryFinalizationReadback(before,after,receipt),true);
 after.record.fields.Platform_Post_ID="987654321";
 assert.equal(exactGalleryFinalizationReadback(before,after,receipt),false);
 after.record.fields.Platform_Post_ID=receipt.remote_id;
 assert.equal(exactGalleryFinalizationReadback(before,after,{...receipt,remote_id:"987654321"}),false);
 assert.equal(exactGalleryFinalizationReadback(before,{...after,profileId:"other"},receipt),false);
 assert.equal(exactGalleryFinalizationReadback(before,{...after,row:{...after.row,published_at:null}},receipt),false);
 const fb=structuredClone(before);fb.row.platform="Facebook";
 const fbAfter=structuredClone(after);fbAfter.row.platform="Facebook";
 const fbReceipt={...receipt,remote_id:"123456789_987654321",permalink:"https://www.facebook.com/example"};
 fbAfter.row.platform_post_url=fbReceipt.permalink;
 fbAfter.record.fields.Platform_Post_ID=fbReceipt.remote_id;
 assert.equal(exactGalleryFinalizationReadback(fb,fbAfter,fbReceipt),true);
 fbAfter.record.fields.Platform_Media_ID="wrong";
 assert.equal(exactGalleryFinalizationReadback(fb,fbAfter,fbReceipt),false);
});


test("rolling gallery pointer advances only after matching immutable public receipt",()=>{
 const e=fresh();e.row.output_number=42;e.row.output_status="Published";e.row.publish_status="Published";e.row.published_at=new Date(now).toISOString();e.row.platform_post_url="https://www.instagram.com/p/example/";e.record.fields.IG_Carousel_Published_Media_ID="123456789";
 const canary={version:1,id,account:"987654321",at:now-500};
 const marker={...proof(e),account:canary.account};
 const receipt={id,output:42,remote:"123456789",published_at:e.row.published_at,checked_at:now};
 assert.equal(galleryCanaryCanAdvance(canary,marker,receipt,e),true);
 for(const invalid of [null,{...receipt,remote:"123456788"},{...receipt,output:43},{...receipt,published_at:null},{...receipt,checked_at:now-1000}])assert.equal(galleryCanaryCanAdvance(canary,marker,invalid,e),false);
 assert.equal(galleryCanaryCanAdvance(canary,{...marker,account:"another"},receipt,e),false);
 assert.equal(galleryCanaryCanAdvance(canary,{...marker,asset_revision:"changed"},receipt,e),false);
 assert.equal(galleryCanaryCanAdvance(canary,marker,receipt,{...e,row:{...e.row,output_status:"Approved for Publishing"}}),false);
});
test("rolling pointer uses compare and swap and rejects replay or lost ownership",async()=>{
 const first={version:1,id,account:"987654321",at:now};
 const second={version:1,id:"rec12345678901236",account:"987654322",at:now+1000};
 let stored=first,etag="e1",writes=0;
 const bucket={get:async()=>({etag,text:async()=>JSON.stringify(stored)}),put:async(_key,value,opts)=>{if(opts.onlyIf.etagMatches!==etag)return null;stored=JSON.parse(value);etag="e2";writes++;return {etag};}};
 assert.equal(await advanceVerifiedGalleryCanary(bucket,"active",null,first,second),false);
 assert.equal(await advanceVerifiedGalleryCanary(bucket,"active",{etag:"e1"},first,first),false);
 assert.equal(await advanceVerifiedGalleryCanary(bucket,"active",{etag:"e1"},first,second),true);
 assert.equal(await advanceVerifiedGalleryCanary(bucket,"active",{etag:"e1"},first,second),false);
 assert.equal(writes,1);assert.deepEqual(stored,second);
});

test("#3159 exact original future gallery hold is distinct from a prior provider attempt",()=>{
 const e=fresh();
 const f=e.record.fields;
 f.Studio_Publish_Dispatch_Count=1;
 f.Studio_Publish_Dispatch_At="2026-11-17T03:00:00.000Z";
 f.Studio_Publish_Dispatch_Note="held until "+e.row.scheduled_post_date;
 assert.equal(stagedGalleryCandidate(e,now).originalHold,true);
 for(const [key,value] of [
   ["Studio_Publish_Dispatch_Note",""],
   ["Studio_Publish_Dispatch_Note","held until 2026-11-29T20:00:00.000Z"],
   ["Studio_Publish_Dispatch_Count",2],["Publish_Attempt_Count",1],
   ["Last_Publish_Attempt_At","2026-11-17T03:01:00Z"],
   ["SM_FB_Original_Photo_Stories_20261122",{verified_page_story_ids:["123_456"]}]
 ]){
   const copy=structuredClone(e);copy.record.fields[key]=value;
   assert.equal(stagedGalleryCandidate(copy,now).ok,false,key);
 }
 const missing=structuredClone(e);missing.row.studio_scheduled_at=null;
 assert.equal(stagedGalleryCandidate(missing,now).ok,false,"typed date still required for gallery continuation");
 assert.equal(stagedGalleryCandidate(e,now+300000).ok,false,"no missed-slot replay");
});

test("#3096 exact committed gallery recovery receipt preserves earlier audit and rejects ambiguous history",()=>{
  const e=fresh(),f=e.record.fields,dispatch="2026-11-17T09:00:00Z",original="2026-11-26T20:00:00Z";
  Object.assign(f,{Studio_Publish_Dispatch_Count:1,Studio_Publish_Dispatch_At:dispatch,
    Studio_Early_Hold_Recovery_Proof:"issue-2340-scheduled-hold-v1",Studio_Early_Hold_Original_Dispatch_At:dispatch,
    Studio_Early_Hold_Original_Scheduled_At:original,Studio_Overdue_MAE_Recovery_Receipt:{
      version:"issue-3096-mae-v1",state:"committed",output_record_id:id,platform:f.Platform,output_type:f.Platform_Output_Type,
      original_dispatch_at:dispatch,original_scheduled_at:original,planned_at:"2026-11-27T18:00:00Z",
      scheduled_for:f.Scheduled_Post_Date,time_zone:"America/Chicago"}});
  assert.equal(stagedGalleryCandidate(e,now).auditedRebook,true);
  for(const mutate of [x=>x.Studio_Overdue_MAE_Recovery_Receipt.state="pending_commit",
    x=>x.Studio_Overdue_MAE_Recovery_Receipt.output_record_id="rec00000000000000",
    x=>x.Studio_Early_Hold_Recovery_Proof="",x=>x.Publish_Attempt_Count=1,
    x=>x.IG_Carousel_Parent_Container_ID="123456789",x=>x.Studio_Publish_Dispatch_Count=2]){
    const copy=structuredClone(e);mutate(copy.record.fields);assert.equal(stagedGalleryCandidate(copy,now).ok,false);
  }
  assert.equal(stagedGalleryCandidate(e,now+300000).ok,false);
});

test("explicit approved collage can enter FB0 before mode resolution but never bypass first-send or continuation gates",()=>{
 const e=fresh(),r=e.row,f=e.record.fields;
 Object.assign(r,{platform:"Facebook",platform_output_type:"Facebook Photo Set",studio_output_type:"Multi-Image Post",fb_image_publish_mode:"Multi-Photo Collage",fb_resolved_publish_mode:null,fb_publish_status:"Ready for Assets"});
 Object.assign(f,{Platform:"Facebook",Platform_Output_Type:"Facebook Photo Set",Studio_Output_Type:"Multi-Image Post",FB_Publish_Status:"Ready for Assets"});
 delete f.IG_Carousel_Status;
 assert.equal(stagedGalleryCandidate(e,now).stage,"fb0");
 assert.equal(r.fb_resolved_publish_mode,null,"selector must not manufacture resolved mode");
 const m=proof(e);
 assert.equal(stagedGalleryCandidate(e,now,m).ok,false,"a marker is not permission to replay FB0");
 for(const change of [{fb_image_publish_mode:null},{fb_image_publish_mode:"Slideshow Reel"},{fb_resolved_publish_mode:"Slideshow Reel"},{fb_publish_status:"Ready for Photo Media"},{publish_hold_reason:"owner hold"}]){
   const x=structuredClone(e);Object.assign(x.row,change);assert.equal(stagedGalleryCandidate(x,now).ok,false,JSON.stringify(change));
 }
 const conflict=structuredClone(e);conflict.row.fb_resolved_publish_mode="Multi-Photo Collage";conflict.row.fb_image_publish_mode="Slideshow Reel";
 assert.equal(stagedGalleryCandidate(conflict,now).ok,false);
 for(const [key,value] of [["Publish_Attempt_Count",1],["Platform_Post_ID","123456789"],["Studio_Publish_Dispatch_Count",1]]){
   const x=structuredClone(e);x.record.fields[key]=value;assert.equal(stagedGalleryCandidate(x,now).ok,false,key);
 }
 assert.equal(stagedGalleryCandidate(e,now+300001).ok,false,"expired slot remains outside first-send window");
 r.fb_resolved_publish_mode="Multi-Photo Collage";r.fb_publish_status="Ready for Photo Media";
 assert.equal(stagedGalleryCandidate(e,now,m).stage,"fb1");
});


test("#3096 exact untouched gallery retains due eligibility beyond one hour; prior dispatch never gains late admission",()=>{
 const e=fresh(),f=e.record.fields,d=Date.parse(e.row.scheduled_post_date),late=d+86400000;
 f.SM_Factory_Supabase_Approval_Receipt={authority:"supabase",actor_provenance:"authenticated_factory_submission",approval_actor_record_id:profile,request_id:"request",output_record_id:id,profile_record_id:profile,scheduled:true,published:false,approved_at:new Date(d-10000).toISOString(),scheduled_for:e.row.scheduled_post_date};
 assert.equal(stagedGalleryCandidate(e,late).durableDue,true);
 for(const [key,value] of [["Studio_Publish_Dispatch_Count",1],["Studio_Publish_Dispatch_Note","overdue-rescue: graph_failed"],["Publish_Attempt_Count",1],["Publish_Error_Stage","graph_failed"],["Platform_Post_ID","123456789"],["IG_Carousel_Parent_Container_ID","123456789"]]){
  const x=structuredClone(e);x.record.fields[key]=value;assert.equal(stagedGalleryCandidate(x,late).ok,false,key);
 }
 const missing=structuredClone(e);delete missing.record.fields.SM_Factory_Supabase_Approval_Receipt;assert.equal(stagedGalleryCandidate(missing,late).ok,false);
 const m={...proof(e),started_ms:late,durable_due:true};e.row.ig_carousel_status="Assets Ready";
 assert.equal(stagedGalleryCandidate(e,late+86400000,m).stage,"ap1c");
 assert.equal(stagedGalleryCandidate(e,late+86400000,{...m,durable_due:false}).ok,false);
});

test("#3096 discovery uses newest-first stable keyset pages and no old attempted rows",()=>{
 const cutoff=GALLERY_STAGE_CUTOFF,at=now+86400000;
 const rows=Array.from({length:12},(_,i)=>({airtable_record_id:"rec"+String(12345678901234-i),scheduled_post_date:new Date(at-i*1000).toISOString(),output_number:42-i}));
 const path=galleryDiscoveryPath(cutoff,at);
 assert.ok(path.includes("order=scheduled_post_date.desc,airtable_record_id.desc"));
 assert.ok(path.includes("Studio_Publish_Dispatch_Note.is.null"));
 assert.ok(path.includes("Studio_Publish_Dispatch_Count.eq.0"));
 const cursor=nextGalleryDiscoveryCursor(rows);assert.equal(cursor.id,rows.at(-1).airtable_record_id);
 const next=galleryDiscoveryPath(cutoff,at,cursor);assert.ok(next.includes("scheduled_post_date.lt."));assert.ok(next.includes("airtable_record_id.lt."+cursor.id));
 assert.equal(nextGalleryDiscoveryCursor(rows.slice(0,11)),null);
 assert.equal(galleryDiscoveryPath(cutoff,at,{id:"bad",due:rows[0].scheduled_post_date}),path);
 assert.equal(untouchedGalleryInitial({fields:{}}),true);
 for(const fields of [{Studio_Publish_Dispatch_Count:1},{Studio_Publish_Dispatch_Note:"prior"},{Publish_Attempt_Count:1},{Publish_Error_Stage:"failure"}])assert.equal(untouchedGalleryInitial({fields}),false);
});

test("#3096 skipped full page advances discovery without provider or output mutations",async()=>{
 const at=Date.parse("2026-12-03T12:00:00Z");
 const rows=Array.from({length:13},(_,i)=>({airtable_record_id:"rec"+String(12345678901234-i),scheduled_post_date:new Date(at-i*1000).toISOString(),output_number:100-i}));
 const state=new Map(),queries=[];let seq=0;
 const bucket={get:async key=>{const v=state.get(key);return v?{etag:v.etag,text:async()=>v.text}:null},put:async(key,value,opts)=>{
   const prev=state.get(key);if(prev?opts.onlyIf.etagMatches!==prev.etag:opts.onlyIf.etagDoesNotMatch!=="*")return null;
   const etag=String(++seq);state.set(key,{etag,text:value});return {etag};
 }};
 const deps={now:()=>at,sourceOk:()=>true,rest:async path=>{
   if(path.includes("order=scheduled_post_date.desc")){queries.push(path);return path.includes("scheduled_post_date.lt.")?rows.slice(12):rows.slice(0,12);}
   if(path.includes("select=id,fb_image_publish_mode"))return [{id:"uuid",updated_at:"stamp",fb_image_publish_mode:null,fb_resolved_publish_mode:null}];
   throw Error("unexpected REST");
 },read:async rid=>{const e=fresh();e.record.id=rid;e.row.airtable_record_id=rid;e.row.id="uuid";e.row.updated_at="stamp";e.record.fields.Studio_Publish_Dispatch_Count=1;return e;},
 lock:async(_id,fn)=>fn(),pulse:async()=>{throw Error("must never pulse")},promote:async()=>{throw Error("must never promote")},reservation:async()=>{throw Error("must never reserve")}};
 const a=await runStagedGalleryRecovery({STUDIO_MEDIA:bucket},deps);
 assert.equal(a.status,"no_eligible_gallery");assert.equal(a.inspected,12);assert.equal(a.cursor_advanced,true);
 assert.ok(a.candidates.every(x=>x.reason==="prior_attempt_or_dispatch_note"));
 const b=await runStagedGalleryRecovery({STUDIO_MEDIA:bucket},deps);
 assert.equal(b.inspected,1);assert.equal(b.candidates[0].output,rows[12].output_number);assert.ok(queries[1].includes("airtable_record_id.lt."+rows[11].airtable_record_id));
 assert.equal(state.size,1,"only discovery cursor writes");
 const again=await runStagedGalleryRecovery({STUDIO_MEDIA:bucket},deps);assert.equal(again.inspected,12);
});

test("#3096 missing readiness repair requires exact original receipt, package and unchanged scope",async()=>{
 const e=fresh(),r=e.row,f=e.record.fields,d=Date.parse(r.scheduled_post_date);
 const slides=Array.from({length:4},(_,i)=>{const n=i+1;return {airtable_record_id:"slide"+n,current_order:n,deleted_from_carousel:false,fields:{"Slide Number":n,"Platform Output":[id],PO_Output_ID:[11129],"Final Image URL":"https://media.chicagoshining.com/studio/previews/fixture/"+n+".jpg",Asset_4x5_Public_URL:"https://media.chicagoshining.com/studio/previews/fixture/"+n+".jpg","Google Drive File ID":"fixtureDriveSource"+n,Asset_Family_Key:"rec"+String(12345678901240+n),Shared_Asset_Approved:true,Asset_4x5_Public_Status:"Ready","Approved For Final":true}}});
 const manifest=slides.map(s=>({order:s.current_order,url:s.fields["Final Image URL"],googleDriveFileId:s.fields["Google Drive File ID"],mediaAssetRecordId:s.fields.Asset_Family_Key}));
 Object.assign(r,{id:"uuid",updated_at:new Date(d-1000).toISOString(),output_number:11129,content_item_airtable_id:"rec12345678901236",image_count:4,selected_clip_count:4,assets_ready_count:null,selected_assets:{selected_clips:manifest},render_clip_list:manifest});
 delete f.Assets_Ready_Count;f.Review_Decision_At=new Date(d-5000).toISOString();
 f.SM_Factory_Supabase_Approval_Receipt={authority:"supabase",actor_provenance:"authenticated_factory_submission",approval_actor_record_id:profile,request_id:"request",output_record_id:id,profile_record_id:profile,scheduled:true,published:false,approved_at:new Date(d-10000).toISOString(),scheduled_for:r.scheduled_post_date};
 const scope=[{n:11129,rid:id,id:r.id,profile,uuid:e.profileUuid,item:r.content_item_airtable_id,platform:r.platform,type:r.platform_output_type,count:4,slot:r.scheduled_post_date,secondary:r.studio_scheduled_at,approval:f.Review_Decision_At,slides:slides.map(s=>({id:s.airtable_record_id,url:s.fields["Final Image URL"],drive:s.fields["Google Drive File ID"],family:s.fields.Asset_Family_Key,sha256:"a".repeat(64)}))}];
 assert.equal(galleryReadyCountRepairPlan(e,slides,now+86400000,scope).count,4);
 for(const change of [x=>x.row.assets_ready_count=3,x=>x.row.publish_hold_reason="hold",x=>x.record.fields.Studio_Publish_Dispatch_Count=1,x=>x.record.fields.Studio_Publish_Dispatch_Note="attempt",x=>x.record.fields.SM_Factory_Supabase_Approval_Receipt=null,x=>x.row.studio_scheduled_at=null]){const x=structuredClone(e);change(x);assert.equal(galleryReadyCountRepairPlan(x,slides,now+86400000,scope),null);}
 const wrong=structuredClone(slides);wrong[0].fields.FB_Photo_ID="123";assert.equal(galleryReadyCountRepairPlan(e,wrong,now+86400000,scope),null);
 let writes=0,phase="",entered=false;
 const at=now+86400000, opts={scope,load:async()=>e,rest:async(_q,o)=>{if(!o)return slides;writes++;throw Error("ambiguous CAS");},bucket:{get:async()=>null},
   phase:x=>phase=x,beforeWrite:()=>entered=true,verifyBytes:async()=>{throw Error("CDN timeout");}};
 await assert.rejects(repairGalleryReadyCount(e,slides,at,opts),/CDN timeout/);
 assert.equal(phase,"readiness_cdn_verify");assert.equal(entered,false);assert.equal(writes,0);
 opts.verifyBytes=async()=>true;
 await assert.rejects(repairGalleryReadyCount(e,slides,at,opts),/ambiguous CAS/);
 assert.equal(phase,"readiness_count_cas");assert.equal(entered,true);assert.equal(writes,1);
});

test("#3096 pre-admission read failure does not prevent the next gallery inspection",async()=>{
 const at=Date.parse("2026-12-03T12:00:00Z"),rows=[{airtable_record_id:id,output_number:101,scheduled_post_date:new Date(at-1000).toISOString()},{airtable_record_id:"rec12345678901236",output_number:100,scheduled_post_date:new Date(at-2000).toISOString()}];
 let reads=0,writes=0;
 const bucket={get:async()=>null,put:async()=>{writes++;return {etag:"x"};}};
 const result=await runStagedGalleryRecovery({STUDIO_MEDIA:bucket},{now:()=>at,sourceOk:()=>true,rest:async path=>path.includes("order=scheduled_post_date.desc")?rows:[{id:"uuid",updated_at:"stamp",fb_image_publish_mode:null,fb_resolved_publish_mode:null}],lock:async(_id,fn)=>fn(),read:async rid=>{reads++;if(rid===id)throw Error("read failed");const e=fresh();e.record.id=rid;e.row.airtable_record_id=rid;e.row.id="uuid";e.row.updated_at="stamp";e.record.fields.Studio_Publish_Dispatch_Count=1;return e;},pulse:async()=>{throw Error("no pulse");}});
 assert.equal(reads,2);assert.equal(result.status,"no_eligible_gallery");assert.deepEqual(result.candidates,[{output:101,reason:"canonical_read_unavailable"},{output:100,reason:"prior_attempt_or_dispatch_note"}]);assert.equal(writes,1);
});
