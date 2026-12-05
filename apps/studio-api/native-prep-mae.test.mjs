import test from "node:test";
import assert from "node:assert/strict";
import {NATIVE_PREP_SCOPE,NATIVE_PREP_PENDING,nativePrepEntry,nativePrepLaneAvailable,recoverNativePrepMae} from "./native-prep-mae.mjs";
import {HISTORICAL_MEDIA_KEYS,historicalSnapshot,HISTORICAL_RECEIPT,HISTORICAL_PROOF} from "./historical-backlog-mae.mjs";
import {scheduleReservationId} from "./schedule-reservation-authority.mjs";
const now=()=>Date.parse("2026-12-01T05:10:00Z");
const targetNow=x=>x.reviewed?Date.parse(x.checked_at)+60000:now();
function make(x){
 const r=Object.fromEntries(HISTORICAL_MEDIA_KEYS.map(k=>[k,null]));
 Object.assign(r,{id:x.id,airtable_record_id:x.rid,output_number:x.n,content_profile_id:x.uuid,content_item_id:"11111111-1111-4111-8111-111111111111",content_item_airtable_id:x.item,platform:x.platform,platform_output_type:x.type,aspect_ratio:"4:5",selected_assets:{aspect_ratio:"4:5"},selected_clip_count:x.count,image_count:x.count,output_caption:"original caption",review_status:"Approved",output_status:"Approved for Publishing",publish_status:"Ready to Schedule",render_status:"Native Photo Route",publish_method:"Automated",auto_publish_enabled:true,publish_retry_eligible:false,do_not_publish:false,scheduled_post_date:x.slot,studio_scheduled_at:x.secondary,fb_publish_status:"Ready for Assets",fb_resolved_publish_mode:"Multi-Photo Collage",assets_ready_count:x.count,ig_carousel_status:"Ready for Asset Prep",ig_carousel_child_count:x.count,ig_carousel_children_ready_count:0,
 error_messages:{Studio_3096_Native_Original_Ratio_Proof_v1:{media_run:"46574455620",renewed_media_run:"46577399068",owner_run:"46574455639",record_id:x.rid,sha256:x.hashes,selected_count:x.count,historical_nonpublication_proved:false,retry_authorized:false},Review_Decision_At:x.approval,Studio_Publish_Dispatch_Note:x.note,Publish_Attempt_Count:x.attempts,Studio_Publish_Dispatch_Count:x.dispatch_count}});
 if(x.reviewed){Object.assign(r,{selected_assets:{aspect_ratio:"4:5",selected_clips:x.urls.map(url=>({url}))},render_clip_list:x.urls.map(url=>({url}))});Object.assign(r.error_messages,{IG_Carousel_Parent_Status:"Not Created",IG_Carousel_Last_Completed_Stage:"None",Studio_3096_10711_Owner_Reviewed_Slide_v1:{approval_comment:x.approval_comment,review_provenance:"owner_chat_acceptance_not_authenticated_factory_submission",order:5,slide_record_id:"recadfed6fd61e94d",sha256:x.hashes[4],archive_drive_id:x.archive_id,candidate_url:x.urls[4]}});}
 return {row:r,record:{id:x.rid,fields:{}},profileId:x.profile,profileUuid:x.uuid,profileTimeZone:x.tz};
}
function fixture(x,{fenced=false,ledger=true,packageOk=true}={}){
 const now=()=>targetNow(x);
 let e=make(x),p,committed=false,phases=[];
 const lane=()=>({ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:x.profile,platform:x.platform.toLowerCase()},lock:{},recent_reservations:committed&&ledger?[{reservation_id:p.reservation_id,platform_output_record_id:x.rid,fencing_generation:7,output_type:x.type,content_item_id:x.item,scheduled_iso:p.scheduled_for,committed_timestamp:new Date(now()+1).toISOString()}]:[]});
 const deps={read:async()=>structuredClone(e),readLane:async()=>lane(),claim:async()=>true,release:async()=>{},lock:fn=>fn(),fence:async()=>fenced,packageReady:async()=>packageOk,enabled:()=>true,
 rest:async(q,o)=>{if(!q.startsWith("rpc/"))return [];const {p_expected_bag,p_phase,p_receipt}=o.body;assert.deepEqual(p_expected_bag,e.row.error_messages);phases.push(p_phase);
 const r=e.row;
 if(p_phase==="reserve"){p=p_receipt;assert.equal(r.publish_retry_eligible,false);Object.assign(r,{scheduled_post_date:p.scheduled_for,studio_scheduled_at:p.scheduled_for});r.error_messages[NATIVE_PREP_PENDING]=p;}
 else{assert.equal(committed,true);assert.equal(ledger,true);const b={...r.error_messages};delete b[NATIVE_PREP_PENDING];r.error_messages={...b,[HISTORICAL_RECEIPT]:p_receipt,[HISTORICAL_PROOF]:{version:"3096-historical-qualification-v1",authorization_comment:"7264651050",output_record_id:x.rid,profile_record_id:x.profile,checked_at:x.checked_at||"2026-12-01T04:42:01.0002965Z",original_scheduled_at:x.slot,original_approval_at:x.approval,source_commit:p_receipt.qualification_commit,workflow_run:p_receipt.qualification_run,historical_nonpublication_proved:false,provider_disposition:"no_known_success_or_active_operation",technical:{original_approved_revision:!x.reviewed,...(x.reviewed?{owner_reviewed_repair:b.Studio_3096_10711_Owner_Reviewed_Slide_v1}:{}),full_decode:true,geometry_duration_audio:true,source_ownership:true,sha256:x.hashes},media:historicalSnapshot(r),original_history:b}};r.publish_retry_eligible=true;}return [{id:x.id}];},
 atomic:async(args,cbs)=>{const owner_operation_id="native-prep-mae-3096:"+x.rid+":"+x.hashes[0],reservation_id=scheduleReservationId(x.rid,owner_operation_id),fencing_generation=7;assert.equal(args.owner_operation_id,owner_operation_id);
 const plan=await cbs.plan({token:{platform_output_record_id:x.rid,owner_operation_id},reservation_id,fencing_generation,occupied_reservations:[]});await cbs.write(plan,{});assert.equal(e.row.publish_retry_eligible,false);await cbs.verify();committed=true;return {atomic_schedule:true,commit:true,reservation_id,fencing_generation};}};
 return {deps,phases,get:()=>e};
}
test("exact ten scope and original state",()=>{assert.equal(NATIVE_PREP_SCOPE.length,10);assert.equal(NATIVE_PREP_SCOPE.reduce((n,x)=>n+x.count,0),52);
 for(const x of NATIVE_PREP_SCOPE){assert.equal(nativePrepEntry(make(x),targetNow(x)).ok,true);for(const change of [e=>e.row.output_number++,e=>e.row.publish_retry_eligible=true,e=>e.row.error_messages.Platform_Media_ID="known",e=>e.row.publish_hold_reason="owner",e=>{if(x.reviewed)e.row.error_messages.Studio_3096_10711_Owner_Reviewed_Slide_v1.sha256="wrong";else e.row.error_messages.Studio_3096_Native_Original_Ratio_Proof_v1.sha256=[];}]){const e=make(x);change(e);assert.equal(nativePrepEntry(e,targetNow(x)).ok,false);}}
});
test("both native platforms preserve attempts and rearm only after matching ledger",async()=>{for(const x of [NATIVE_PREP_SCOPE[0],NATIVE_PREP_SCOPE[1]]){const f=fixture(x);const o=await recoverNativePrepMae({},x.rid,{horizonDays:30,now},f.deps);assert.equal(o.rescheduled,true);assert.deepEqual(f.phases,["reserve","finalize"]);assert.equal(f.get().row.error_messages.Publish_Attempt_Count,x.attempts);assert.equal(f.get().row.error_messages.Studio_Publish_Dispatch_Count,x.dispatch_count);}});
test("fence, changed linked package or ambiguous commit never rearm",async()=>{for(const opts of [{fenced:true},{packageOk:false},{ledger:false}]){const x=NATIVE_PREP_SCOPE[0],f=fixture(x,opts);const o=await recoverNativePrepMae({},x.rid,{horizonDays:30,now},f.deps);assert.equal(o.rescheduled,undefined);assert.equal(f.get().row.publish_retry_eligible,false);assert.deepEqual(f.phases,opts.ledger===false?["reserve"]:[]);}});

test("10711 exact corrected slide, fresh proof, and atomic ledger",async()=>{
 const x=NATIVE_PREP_SCOPE.find(s=>s.n===10711),clock=()=>targetNow(x);
 for(const mutate of [e=>e.row.error_messages.Studio_3096_10711_Owner_Reviewed_Slide_v1.archive_drive_id="wrong",e=>e.row.error_messages.IG_Carousel_Parent_Status="Created",e=>e.row.render_clip_list.reverse()]){
  const e=make(x);mutate(e);assert.equal(nativePrepEntry(e,clock()).ok,false);
 }
 assert.equal(nativePrepEntry(make(x),clock()+86400000).ok,false);
 const f=fixture(x);const result=await recoverNativePrepMae({},x.rid,{horizonDays:90,now:clock},f.deps);
 assert.equal(result.rescheduled,true);assert.deepEqual(f.phases,["reserve","finalize"]);
 assert.equal(f.get().row.error_messages[HISTORICAL_PROOF].technical.original_approved_revision,false);
 assert.equal(f.get().row.error_messages[HISTORICAL_RECEIPT].qualification_run,x.qualification_run);
 assert.equal(f.get().row.error_messages.Publish_Attempt_Count,"1");assert.equal(f.get().row.error_messages.Studio_Publish_Dispatch_Count,"2");
});
