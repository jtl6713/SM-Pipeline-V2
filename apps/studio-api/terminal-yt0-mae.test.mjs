import test from "node:test";
import assert from "node:assert/strict";
import {TERMINAL_YT0_SCOPE,TERMINAL_YT0_PENDING,terminalYt0Entry,terminalYt0LaneAvailable,recoverTerminalYt0Mae} from "./terminal-yt0-mae.mjs";
import {HISTORICAL_MEDIA_KEYS,historicalSnapshot,HISTORICAL_RECEIPT,HISTORICAL_PROOF} from "./historical-backlog-mae.mjs";
import {scheduleReservationId} from "./schedule-reservation-authority.mjs";
const now=()=>Date.parse("2026-12-01T04:15:00Z"),x=TERMINAL_YT0_SCOPE[0],op="terminal-yt0-mae-3096:"+x.rid+":"+x.sha;
const make=()=>{
 const row=Object.fromEntries(HISTORICAL_MEDIA_KEYS.map(k=>[k,null]));
 Object.assign(row,{id:x.id,airtable_record_id:x.rid,output_number:x.n,content_profile_id:x.uuid,content_item_id:"11111111-1111-4111-8111-111111111111",content_item_airtable_id:x.item,
 platform:"YouTube",platform_output_type:"YouTube Short",studio_output_type:"Slideshow Video",aspect_ratio:"9:16",selected_assets:{aspect_ratio:"9:16"},
 output_title:"original",output_caption:"original caption",final_file_url:"https://drive.google.com/file/d/fixture/view",publish_asset_url:"https://media.example.test/original.mp4",studio_preview_url:"https://media.example.test/original.mp4",
 updated_at:"2026-12-01T03:51:49Z",youtube_stage:"Terminal Error",review_status:"Approved",output_status:"Approved for Publishing",
 publish_status:"Ready to Schedule",render_status:"Rendered",publish_method:"Automated",auto_publish_enabled:false,publish_retry_eligible:false,do_not_publish:false,
 scheduled_post_date:x.slot,studio_scheduled_at:x.secondary,youtube_scheduled_publish_at:x.slot,
 error_messages:{Studio_3096_YT0_Original_Ratio_Proof_v1:{verified:true,media_run:"46571148037",owner_run:"46569871748",fence_run:"46568579161",
 record_id:x.rid,media:{sha256:x.sha,width:1080,height:1920},historical_nonpublication_proved:false,retry_authorized:false},
 SM_Factory_Supabase_Approval_Receipt:{approved_at:x.approval},Publish_Error_Stage:"YT0",YouTube_Error_Message:"YT0 requires Output_Title and a completed Final_File_URL or Public_Publish_Asset_URL.",
 YouTube_Package_Status:"Failed",YouTube_Upload_Status:"Failed",Publish_Locked_At:"2026-11-17T10:30:43Z",Publish_Attempt_Count:2,Studio_Publish_Dispatch_Count:15}});
 return {row,record:{id:x.rid,fields:{}},profileId:x.profile,profileUuid:x.uuid,profileTimeZone:x.tz};
};
const fixture=({fenced=false,ledger=true}={})=>{
 let e=make(),p=null,committed=false,phases=[];
 const lane=()=>({ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:x.profile,platform:"youtube"},lock:{},recent_reservations:committed&&ledger?[{reservation_id:p.reservation_id,platform_output_record_id:x.rid,
 fencing_generation:7,output_type:"YouTube Short",content_item_id:x.item,scheduled_iso:p.scheduled_for,committed_timestamp:new Date(now()+1).toISOString()}]:[]});
 const deps={read:async()=>structuredClone(e),readLane:async()=>lane(),claim:async()=>true,release:async()=>{},lock:fn=>fn(),fence:async()=>fenced,enabled:()=>true,
 rest:async(q,o)=>{
  if(!q.startsWith("rpc/"))return [];
  const {p_expected_bag,p_phase,p_receipt}=o.body;assert.deepEqual(p_expected_bag,e.row.error_messages);phases.push(p_phase);
  if(p_phase==="reserve"){assert.equal(e.row.auto_publish_enabled,false);p=p_receipt;Object.assign(e.row,{scheduled_post_date:p.scheduled_for,studio_scheduled_at:p.scheduled_for,youtube_scheduled_publish_at:p.scheduled_for});e.row.error_messages[TERMINAL_YT0_PENDING]=p;}
  else{
   assert.equal(committed,true);assert.equal(ledger,true);const r=e.row,b={...r.error_messages};
   for(const k of [TERMINAL_YT0_PENDING,"Publish_Locked_At","Publish_Error_Stage","YouTube_Error_Message","YouTube_Package_Status","YouTube_Upload_Status"])delete b[k];
   b.Studio_3096_Terminal_YT0_Archive_v1={original_youtube_stage:"Terminal Error"};
   r.error_messages={...b,[HISTORICAL_RECEIPT]:p_receipt,[HISTORICAL_PROOF]:{version:"3096-historical-qualification-v1",authorization_comment:"7264651050",
     output_record_id:x.rid,profile_record_id:x.profile,checked_at:"2026-12-01T03:49:58.196Z",original_scheduled_at:x.slot,original_approval_at:x.approval,
     source_commit:p_receipt.qualification_commit,workflow_run:p_receipt.qualification_run,historical_nonpublication_proved:false,provider_disposition:"no_known_success_or_active_operation",
     technical:{original_approved_revision:true,full_decode:true,geometry_duration_audio:true,source_ownership:true,sha256:[x.sha]},media:historicalSnapshot(r),original_history:b}};
   Object.assign(r,{youtube_stage:"YT0",auto_publish_enabled:true,publish_retry_eligible:true});
  }
  return [{id:x.id}];
 },
 atomic:async(args,cbs)=>{assert.equal(args.owner_operation_id,op);const reservation_id=scheduleReservationId(x.rid,op),fencing_generation=7;
  const plan=await cbs.plan({token:{platform_output_record_id:x.rid,owner_operation_id:op},reservation_id,fencing_generation,occupied_reservations:[]});
  await cbs.write(plan,{});assert.equal(e.row.auto_publish_enabled,false);assert.equal(e.row.publish_retry_eligible,false);await cbs.verify();committed=true;
  return {atomic_schedule:true,commit:true,reservation_id,fencing_generation};}
 };
 return {deps,phases,get:()=>e};
};
test("exact scope, disabled state, original proof and owner binding",()=>{
 assert.equal(TERMINAL_YT0_SCOPE.length,5);const e=make();assert.equal(terminalYt0Entry(e,now()).ok,true);
 for(const change of [q=>q.row.output_number++,q=>q.row.auto_publish_enabled=true,q=>q.row.publish_retry_eligible=true,q=>q.row.error_messages.YouTube_Video_ID="known",q=>q.row.publish_hold_reason="new hold",q=>q.row.aspect_ratio="4:5",q=>q.row.error_messages.Studio_3096_YT0_Original_Ratio_Proof_v1.media.sha256="changed"]){const c=make();change(c);assert.equal(terminalYt0Entry(c,now()).ok,false);}
 assert.equal(terminalYt0LaneAvailable(e,{ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:x.profile,platform:"youtube"},quarantine:true}),false);
});
test("verified durable future reservation enables retry only at finalization; historical counters preserved",async()=>{
 const f=fixture(),out=await recoverTerminalYt0Mae({},x.rid,{horizonDays:30,now},f.deps);
 assert.equal(out.rescheduled,true);assert.deepEqual(f.phases,["reserve","finalize"]);assert.equal(f.get().row.error_messages.Publish_Attempt_Count,2);assert.equal(f.get().row.error_messages.Studio_Publish_Dispatch_Count,15);
});
test("fence and ambiguous ledger never rearm",async()=>{
 for(const opts of [{fenced:true},{ledger:false}]){
  const f=fixture(opts),out=await recoverTerminalYt0Mae({},x.rid,{horizonDays:30,now},f.deps);
  assert.equal(out.rescheduled,undefined);assert.equal(f.get().row.auto_publish_enabled,false);assert.equal(f.get().row.publish_retry_eligible,false);
  assert.deepEqual(f.phases,opts.fenced?[]:["reserve"]);
 }
});
