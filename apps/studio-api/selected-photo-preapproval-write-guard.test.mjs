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
  assert.equal(selectedPhotoPreapprovalPublishConflict({...row,render_status:"Rendered",output_status:"Ready for Review",final_file_url:"verified"}, {publish_retry_eligible:true}),false);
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
