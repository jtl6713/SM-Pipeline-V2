import test from "node:test";
import assert from "node:assert/strict";
import { selectedPhotoPreapprovalPublishConflict, syncAirtableOutputRowToSupabase } from "./supabase-pipeline-reads.mjs";

const original = () => ({
  render_status: "Rendering", output_status: "In Production", review_status: null,
  remotion_job_id: "job-original", auto_publish_enabled: false,
  error_messages: { Studio_Selected_Photo_Render_Claim: {state:"attached",job_id:"job-original"} }
});

test("attached preapproval selected-photo render cannot be rearmed by either stale publish field", () => {
  const row = original();
  assert.equal(selectedPhotoPreapprovalPublishConflict(row, {publish_status:"Ready to Publish"}),true);
  assert.equal(selectedPhotoPreapprovalPublishConflict(row, {publish_retry_eligible:true}),true);
  assert.equal(selectedPhotoPreapprovalPublishConflict(row, {publish_status:"Not Ready",publish_retry_eligible:false}),false);
  assert.equal(selectedPhotoPreapprovalPublishConflict(row, {render_status:"Rendering"}),false);
  assert.equal(selectedPhotoPreapprovalPublishConflict({...row,review_status:"Approved"}, {publish_retry_eligible:true}),false);
  assert.equal(selectedPhotoPreapprovalPublishConflict({...row,render_status:"Rendered",output_status:"Ready for Review",final_file_url:"verified"}, {publish_retry_eligible:true}),true);
  assert.equal(selectedPhotoPreapprovalPublishConflict({...row,error_messages:{}}, {publish_retry_eligible:true}),false);
  assert.equal(selectedPhotoPreapprovalPublishConflict({...row,remotion_job_id:"other"}, {publish_retry_eligible:true}),false);
});

test("common Worker output mutation rejects stale rearm before any write", async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({url,method:options.method});
    assert.equal(options.method,"GET");
    return new Response(JSON.stringify([original()]));
  };
  try {
    await assert.rejects(syncAirtableOutputRowToSupabase({
      SUPABASE_URL:"https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY:"unit-test-placeholder"
    }, {id:"recAAAAAAAAAAAAAA",fields:{Publish_Status:"Ready to Publish",Publish_Retry_Eligible:true}}),
    /requires finalization and review/);
    assert.equal(calls.length,1);
    assert.match(calls[0].url,/platform_outputs\?airtable_record_id=eq\.recAAAAAAAAAAAAAA/);
  } finally { globalThis.fetch=previous; }
});

const finalized = () => ({...original(),render_status:"Rendered",output_status:"Ready for Review",
  final_file_url:"https://drive.google.com/file/d/fixture/view",studio_preview_url:"https://media.example.com/fixture.mp4"});

test("R5 finalization does not authorize a publisher retry or stale full-status patch", () => {
  const row = finalized();
  for (const review_status of [null,"Pending Review","Review Sent"]) {
    const current={...row,review_status};
    assert.equal(selectedPhotoPreapprovalPublishConflict(current,{publish_status:"Ready to Publish"}),true);
    assert.equal(selectedPhotoPreapprovalPublishConflict(current,{publish_retry_eligible:true}),true);
    assert.equal(selectedPhotoPreapprovalPublishConflict(current,{publish_status:"Not Ready",publish_retry_eligible:false}),false);
  }
  const explicit={review_status:"Approved",output_status:"Approved for Publishing",publish_status:"Ready to Publish",
    publish_retry_eligible:true,auto_publish_enabled:true,scheduled_post_date:"2026-12-10T17:00:00Z"};
  const decision={Review_Decision_At:"2026-12-10T04:00:00Z"};
  assert.equal(selectedPhotoPreapprovalPublishConflict(row,explicit,decision),false);
  assert.equal(selectedPhotoPreapprovalPublishConflict(row,{...explicit,auto_publish_enabled:false},decision),false);
  assert.equal(selectedPhotoPreapprovalPublishConflict(row,explicit,{}),true);
  assert.equal(selectedPhotoPreapprovalPublishConflict(row,{...explicit,scheduled_post_date:null},decision),true);
  assert.equal(selectedPhotoPreapprovalPublishConflict({...row,studio_preview_url:null},explicit,decision),true);
  assert.equal(selectedPhotoPreapprovalPublishConflict(original(),explicit,decision),true);
  assert.equal(selectedPhotoPreapprovalPublishConflict({...row,review_status:"Approved",output_status:"Approved for Publishing"}, {publish_retry_eligible:true}),false);
  assert.equal(selectedPhotoPreapprovalPublishConflict({...row,error_messages:{}}, {publish_retry_eligible:true}),false);
});

test("common Worker partial mutation rejects stale post-R5 rearm without touching artifacts",async()=>{
  const previous=globalThis.fetch;
  const calls=[];
  globalThis.fetch=async(url,options)=>{
    calls.push({url,method:options.method});
    assert.equal(options.method,"GET");
    return new Response(JSON.stringify([finalized()]));
  };
  try {
    await assert.rejects(syncAirtableOutputRowToSupabase({
      SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"unit-test-placeholder"
    },{id:"recAAAAAAAAAAAAAA",fields:{Publish_Status:"Ready to Publish",Publish_Retry_Eligible:true,
      Final_File_URL:null,Studio_Preview_URL:null}}),/requires finalization and review/);
    assert.equal(calls.length,1);
  } finally {globalThis.fetch=previous;}
});
