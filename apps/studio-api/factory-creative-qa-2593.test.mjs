import test from "node:test";import assert from "node:assert/strict";
import {factoryCreativeQaState,factory2593InspectionSourceRow} from "./factory-creative-qa-2593.mjs";
import {partitionFactoryLanes} from "./factory-desk.mjs";
const run=fields=>factoryCreativeQaState(fields,(r,k)=>r[k]);
test("historical held and pending corrective revisions cannot appear review-ready",()=>{
 for(const fields of [{SM_Creative_QA_Hold_2593:{status:"failed"}},{SM_Creative_QA_Hold:"{\"status\":\"failed\"}"},{Studio_Scoped_Mix_4324:{corrective:true,state:"attached"}}])assert.equal(run({...fields,Do_Not_Publish:false}).creativeQa,true);
 assert.equal(run({Studio_Scoped_Mix_4324:{corrective:true,state:"completed"}}).creativeQa,false);
 assert.equal(run({SM_Creative_QA_Hold:"false"}).creativeQa,false);
 assert.equal(run({SM_2618_Creative_QA_Hold:{publishing_permitted:false},Do_Not_Publish:true}).creativeQa,true);
});

test("exact historical inspection preserves rejected status and prior approval hold",()=>{
 const original={airtable_record_id:"recXlCf1u9NOY5TRK",output_number:11032,remotion_job_id:"job-20261122034621-5ec6d85a",
   output_status:"Changes Requested",review_status:"Changes Requested",publish_status:"Not Ready",render_status:"Rendered",auto_publish_enabled:false,final_file_url:"drive",studio_preview_url:"preview"};
 assert.equal(factory2593InspectionSourceRow(original),true);
 for(const patch of [{published_at:"now"},{test_run_id:"test"},{remotion_job_id:"other"},{airtable_record_id:"recUnknownUnknown1"},{auto_publish_enabled:true}])
   assert.equal(factory2593InspectionSourceRow({...original,...patch}),false);
 const approved={...original,airtable_record_id:"rec41qXdPgUTOF3p9",output_number:11035,remotion_job_id:"job-20261122042645-03be763f",output_status:"Approved for Publishing",review_status:"Approved",publish_status:"Ready to Schedule",auto_publish_enabled:true,do_not_publish:true,publish_hold_source:"quality_assurance_2593"};
 approved.error_messages={SM_Creative_QA_Hold_2593:{issue:2593,status:"failed",render_job_id:approved.remotion_job_id,final_file_url:approved.final_file_url}};
 assert.equal(factory2593InspectionSourceRow(approved),true);
 assert.equal(factory2593InspectionSourceRow({...approved,do_not_publish:false}),false);
 assert.equal(factory2593InspectionSourceRow({...approved,publish_hold_source:"owner"}),false);
 assert.equal(run({SM_2593_Factory_Inspection:true}).creativeQa,true);
 const rows=[original,approved].map(row=>({...row,kind:"output",id:row.airtable_record_id,output_id:row.output_number,creative_qa_hold:true,review_package_reason:"creative_qa_hold_2593",review_package_ready:false}));
 const lanes=partitionFactoryLanes(rows).lanes;
 assert.equal(lanes.needs_eyes.length,0);
 assert.equal(lanes.manual.length,2);
 for(const c of lanes.manual){assert.equal(c.can_approve,false);assert.equal(c.can_retry,false);assert.equal(c.can_publish,false);assert.equal(c.can_preview,true);}
});
