import test from "node:test";
import assert from "node:assert/strict";
import {REVIEWED_REPAIR_ID as ID,REVIEWED_REPAIR_PROFILE as PROFILE,REVIEWED_REPAIR_KEY as KEY,
  REVIEWED_REPAIR_SHA as SHA,REVIEWED_REPAIR_URL as URL,REVIEWED_REPAIR_DRIVE as DRIVE,
  ORIGINAL_REPAIR_SLOT,reviewedRepairEvidence,reviewedRepairLedgerReceipt} from "./reviewed-repair-mae-policy.mjs";
import {freshVideoEntryGate,freshVideoReservationMatches} from "./staged-fresh-video-policy.mjs";
import {assessFreshSupabasePublish} from "./approved-publish-flow.mjs";
import {recoverReviewedRepairMae} from "./reviewed-repair-mae.mjs";
const at=Date.parse("2026-11-29T20:00:00Z"), due="2026-11-30T12:00:00.000Z",parent="recAAAAAAAAAAAAAA";
const review={output_number:11195,candidate_bound:true,review_accepted_in_owner_chat:true,
  review_provenance:"owner_chat_acceptance_not_authenticated_factory_submission",issue_comment_id:"7261295345",
  encoded_readback_run_id:"46301410329",candidate_sha256:SHA,candidate_drive_file_id:"1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9",
  candidate_preview_url:URL,candidate_frames:900,candidate_seconds:30,mae_committed:false,publication_authorized_by_this_receipt:false};
const receipt={version:"3096-reviewed-repair-mae-v1",output_record_id:ID,profile_record_id:PROFILE,candidate_sha256:SHA,
  original_scheduled_at:ORIGINAL_REPAIR_SLOT,planned_at:new Date(at).toISOString(),scheduled_for:due,time_zone:"America/Chicago",
  reservation_id:"exact-reservation",fencing_generation:3,state:"pending_commit"};
function fixture(state="bound"){
  const m=structuredClone(review),stamp=state==="bound"?ORIGINAL_REPAIR_SLOT:due;
  if(state!=="bound")m.schedule_receipt={...receipt};
  if(state==="committed"){m.mae_committed=true;m.publication_authorized_by_this_receipt=true;
    m.schedule_receipt={...receipt,state:"committed",committed_timestamp:"2026-11-29T20:00:10Z"};}
  const bag={[KEY]:m,Studio_3096_Pre_Repair_Archive_v1:{prior_factory_approval:{request_id:"870162cd-7e8c-44b8-9fce-3aecbb1cfe52",
    actor_provenance:"authenticated_factory_submission",output_record_id:ID,profile_record_id:PROFILE,scheduled_for:ORIGINAL_REPAIR_SLOT}},
    Studio_Media_Contract_Receipt_JSON:JSON.stringify({sha256:SHA,drive_file_id:m.candidate_drive_file_id,preview_url:URL,
      contract:{frames:900},encoded:{encoded_frames:900,duration_seconds:30,audio_streams:1,peak_db:-1.2,mean_db:-18}})};
  const row={id:"579c89fc-e7a1-4c63-91d5-6e3d6f3757b6",airtable_record_id:ID,output_number:11195,
    content_item_id:"f90567ef-afa0-46d3-9aba-65b99d4170ca",content_item_airtable_id:parent,
    content_profile_id:"3d0d5221-9e53-4513-972c-67b70963a97d",platform:"Instagram",platform_output_type:"Instagram Reel",
    publish_status:"Ready to Schedule",output_status:"Approved for Publishing",review_status:"Approved",render_status:"Rendered",
    publish_method:"Automated",auto_publish_enabled:state==="committed",do_not_publish:false,render_total_frames:900,
    publish_hold_reason:state==="committed"?null:"Music duration not verified; repair before rendering.",
    publish_hold_set_at:"2026-11-25T01:35:13Z",publish_hold_released_at:"2026-11-25T02:06:41Z",
    final_file_url:DRIVE,studio_preview_url:URL,publish_asset_url:state==="committed"?URL:null,
    scheduled_post_date:stamp,studio_scheduled_at:stamp,updated_at:"2026-11-29T19:35:32.861133Z",error_messages:bag};
  const record={id:ID,fields:{...bag,Platform:"Instagram",Platform_Output_Type:"Instagram Reel",Content_Profile:[PROFILE],
    Output_Status:row.output_status,Review_Status:row.review_status,Render_Status:row.render_status,Publish_Method:row.publish_method,
    Publish_Status:row.publish_status,Auto_Publish_Enabled:row.auto_publish_enabled,Do_Not_Publish:false,
    Final_File_URL:DRIVE,Studio_Preview_URL:URL,Publish_Asset_URL:row.publish_asset_url,Scheduled_Post_Date:stamp,Studio_Scheduled_At:stamp,
    Publish_Hold_Set_At:row.publish_hold_set_at,Publish_Hold_Released_At:row.publish_hold_released_at,Output_Caption:"original accepted caption"}};
  return {row,record,profileId:PROFILE,profileUuid:row.content_profile_id,profileTimeZone:"America/Chicago"};
}
const ledger=()=>({ok:true,lane:{content_profile_id:PROFILE,platform:"instagram"},recent_reservations:[{
  platform_output_record_id:ID,output_type:"Instagram Reel",content_item_id:parent,scheduled_iso:due,
  reservation_id:receipt.reservation_id,fencing_generation:3,committed_timestamp:"2026-11-29T20:00:10Z"}]});
test("exact accepted bound and pending generations cannot publish even if auto is flipped",()=>{
  assert.equal(reviewedRepairEvidence(fixture().record).state,"bound");
  assert.equal(reviewedRepairEvidence(fixture("pending").record).state,"pending_commit");
  for(const state of ["bound","pending"]){const e=fixture(state);e.record.fields.Auto_Publish_Enabled=true;
    assert.equal(assessFreshSupabasePublish(e.record,{nowMs:Date.parse(due)+1000}).eligible,false);}
});
test("only exact committed repaired bytes and matching durable reservation can publish at due time",()=>{
  const e=fixture("committed"),t=Date.parse(due)+1000;
  assert.equal(reviewedRepairEvidence(e.record,{committed:true}).ok,true);
  assert.equal(freshVideoEntryGate(e,t).ok,true);
  assert.equal(freshVideoReservationMatches(e,ledger()),true);
  assert.equal(freshVideoEntryGate(e,t-10000).ok,false);
  const bad=ledger();bad.recent_reservations[0].reservation_id="wrong";
  assert.equal(freshVideoReservationMatches(e,bad),false);
  assert.equal(freshVideoReservationMatches(e,{...ledger(),recent_reservations:[]}),false);
  for(const mutate of [
    e=>e.record.fields[KEY].candidate_sha256="0".repeat(64),
    e=>e.record.fields[KEY].review_accepted_in_owner_chat=false,
    e=>e.record.fields[KEY].schedule_receipt.state="pending_commit",
    e=>e.record.fields.Studio_Preview_URL="https://example.invalid/wrong.mp4",
    e=>e.record.fields.Studio_Publish_Dispatch_Count=1,
    e=>delete e.record.fields[KEY],
    e=>e.record.fields.SM_Factory_Supabase_Approval_Receipt={request_id:"fake"},
  ]){const v=fixture("committed");mutate(v);assert.equal(freshVideoEntryGate(v,t).ok,false);}
});
test("pending receipt only finalizes after exact ledger proof, no repeat reservation",async()=>{
  let entry=fixture("pending"),writes=0;
  const deps={read:async()=>entry,readLane:async()=>ledger(),claim:async()=>true,release:async()=>{},lock:fn=>fn(),
    fence:async()=>null,enabled:()=>true,atomic:async()=>assert.fail("must not replay pending reservation"),
    rest:async(q,o)=>{assert.equal(q,"rpc/studio_3096_reviewed_repair_mae_cas");assert.equal(o.body.p_phase,"finalize");
      assert.equal(o.body.p_receipt.state,"committed");writes++;entry=fixture("committed");return [{id:entry.row.id}];}};
  assert.equal((await recoverReviewedRepairMae({}, {horizonDays:30,now:()=>at},deps)).status,"rescheduled");
  assert.equal(writes,1);
  entry=fixture("pending");deps.readLane=async()=>({...ledger(),quarantine:true});
  assert.equal((await recoverReviewedRepairMae({}, {horizonDays:30,now:()=>at},deps)).status,"deferred");
  assert.equal(writes,1);
});
