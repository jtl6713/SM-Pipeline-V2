import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {selectedPhotoReviewFanout,safeUnapprovedSeed,reviewSeedFields,legacySubmissionSeedStamp} from "./selected-photo-fanout-review.mjs";
const notes="origin=prepare-to-review\n[selected-vo-revision.1] fcefaddc-9097-4300-9bff-bbb709dcae04";
test("versioned prepare-to-review seed does not acquire schedule",()=>{
 assert.equal(selectedPhotoReviewFanout(notes,"Submitted"),true);
 assert.equal(selectedPhotoReviewFanout(notes,"Ready"),true);
 for(const bad of ["Promoted","Cancelled","Draft"])assert.equal(selectedPhotoReviewFanout(notes,bad),false);
 for(const bad of [notes+" corrupt",notes+"\n"+notes,"origin=autonomous\n"+notes.split("\n")[1],"origin=prepare-to-review"])assert.equal(selectedPhotoReviewFanout(bad,"Submitted"),false);
 assert.deepEqual(reviewSeedFields(),{Review_Status:"Pending Review",Publish_Status:"Not Ready",Auto_Publish_Enabled:false});
});
test("existing inverse-only seed may be reconciled but active, held or dispatched output is immutable",()=>{
 const row={output_status:"In Production",publish_status:"Ready to Publish",scheduled_post_date:"2026-12-30T04:15:00Z",error_messages:{}};
 assert.equal(safeUnapprovedSeed(row),true);
 assert.equal(safeUnapprovedSeed({...row,studio_output_type:"Story",render_status:"Ready for Render"}),true);
 for(const patch of [{review_status:"Approved"},{production_approved_at:"now"},{published_at:"now"},{platform_post_url:"url"},{auto_publish_enabled:true},{do_not_publish:true},{publish_hold_reason:"hold"},{remotion_job_id:"job"},{render_status:"Rendering"},{final_file_url:"file"},{test_run_id:"test"},{error_messages:{Publish_Attempt_Count:1}},{error_messages:{Studio_Selected_Photo_Render_Claim:{}}}])assert.equal(safeUnapprovedSeed({...row,...patch}),false,JSON.stringify(patch));
});
test("ordinary selected-photo seed skips atomic reservation, existing clock released via existing authority",()=>{
 const s=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
 const start=s.indexOf("export function platformOutputSeedFields");
 const end=s.indexOf("/*__STUDIO_WORKER_END:platformOutputSeedFields__*/",start);
 const seed=s.slice(start,end);
 assert.match(seed,/selectedPhotoReview \? reviewSeedFields\(\) : \{\}/);
 assert.match(seed,/if \(selectedPhotoReview\) return \{\};/);
 const fanout=s.slice(s.indexOf("export async function fanoutProductionRequestOutputsToContentItems"),s.indexOf("/*__STUDIO_WORKER_END:fanoutProductionRequestOutputsToContentItems__*/"));
 assert.match(fanout,/nativeParent\.content_profile_id/);
 assert.match(fanout,/!safeUnapprovedSeed\(row\)/);
 assert.match(fanout,/legacySubmissionSeedStamp\(row,requestRows\[0\]\)/);
 assert.match(fanout,/studioAtomicApplyPlatformOutputSeedSchedule\(env,\{\s*platformOutput:\{id:row\.airtable_record_id\},desiredSchedule:null,vacate:true/);
 assert.match(fanout,/updated_at=eq\."/);
 assert.match(fanout,/production_approved_at=is\.null&published_at=is\.null/);
 assert.ok(fanout.indexOf("selected-photo-preapproval-vacate:")<fanout.indexOf("for(const outputRow of batch)"));
});

test("pre-create submission stamp is not an independent Factory approval",()=>{
 const request={request_status:"Submitted",production_notes:notes,publish_status:{Active:true,Submitted_At:"2026-12-06T17:54:28.308Z"}};
 const row={output_status:"In Production",publish_status:"Ready to Publish",created_at:"2026-12-06T17:54:39.944037Z",production_approved_at:"2026-12-06T17:54:28.308Z",review_status:null,auto_publish_enabled:null,error_messages:{},scheduled_post_date:"2026-12-30T04:15:00Z"};
 assert.equal(safeUnapprovedSeed(row),false);
 assert.equal(legacySubmissionSeedStamp(row,request),true);
 for(const patch of [{review_status:"Approved"},{review_status:"Pending Review"},{auto_publish_enabled:true},{production_approved_at:row.created_at},{production_approved_at:"2026-12-06T17:54:27Z"},{published_at:"now"},{final_file_url:"file"},{platform_publish_response:"receipt"},{studio_scheduled_at:"now"},{error_messages:{Review_Decision_At:"now"}},{error_messages:{Studio_Factory_Approval_Receipt:"receipt"}},{error_messages:{Publish_Attempt_Count:1}},{publish_hold_reason:"hold"}])
  assert.equal(legacySubmissionSeedStamp({...row,...patch},request),false,JSON.stringify(patch));
 assert.equal(legacySubmissionSeedStamp(row,{...request,request_status:"Promoted"}),false);
 assert.equal(legacySubmissionSeedStamp(row,{...request,publish_status:{...request.publish_status,Approved_At:"now"}}),false);
});
