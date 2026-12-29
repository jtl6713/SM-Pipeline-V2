import test from "node:test";
import assert from "node:assert/strict";
import {FACTORY_TERMINAL_RETIREMENT,verifyFactoryTerminalRetirement,excludeVerifiedFactoryRetirements} from "./factory-terminal-retirement-exits.mjs";

const u=n=>"12345678-1234-1234-1234-"+String(n).padStart(12,"0");
const at="2026-12-22T10:00:00.123456+00:00",prior="2026-12-22T09:00:00Z",now=Date.parse("2026-12-29T10:00:00Z");
function fixture(){
 const row={id:u(1),airtable_record_id:"rec1234567890abcd",output_number:42,content_item_id:u(2),content_profile_id:u(3),
 platform:"Instagram",platform_output_type:"Instagram Carousel",output_status:"Skipped",publish_status:"Not Ready",
 render_status:"Native Photo Route",review_status:"Skipped",do_not_publish:true,auto_publish_enabled:false,publish_retry_eligible:false,
 test_run_id:null,scheduled_post_date:null,studio_scheduled_at:null,youtube_scheduled_publish_at:null,published_at:null,platform_post_url:null,
 publish_hold_reason:null,publish_hold_source:null,updated_at:at,error_messages:{IG_Carousel_Error_Message:"old mismatch"}};
 row.error_messages.Studio_Factory_Exact_Retirement_2959={schema:"studio.factory-exact-retirement.1",
 reason:"owner_retired_unresolved_instagram_history_fresh_replacement_4630",output_id:row.id,record_id:row.airtable_record_id,
 output_number:row.output_number,content_item_id:row.content_item_id,profile_id:row.content_profile_id,at,previous_hold:true,
 previous_status:"Ready for Review",previous_review_status:"Review Sent",previous_updated_at:prior,publishing_authorized:false};
 return row;
}
function duplicate(){
 const r=fixture();delete r.error_messages.Studio_Factory_Exact_Retirement_2959;r.review_status=null;
 r.error_messages.SM_4630_Owner_Duplicate_Disposition_v1={schema:"studio.owner-exact-duplicate-disposition.1",
 action:"retired_exact_ordered_image_set_duplicate_not_published",output_id:r.id,output_number:r.output_number,content_item_id:r.content_item_id,
 content_profile_id:r.content_profile_id,at,publishing_authorized:false,platform:r.platform,platform_output_type:r.platform_output_type,
 owner_authorized:true,owner_decision:"explicit retirement approved",provider_writes:0,approval_writes:0,schedule_writes:0,
 original_hold_preserved:true,original_history_preserved:true,historical_provider_nonpublication_proved:false,caption_sha256:"a".repeat(64),
 prior_revision:prior,slide_ids:[u(4),u(5)],fresh_ordered_proof:{current_owner_verified:true,provider_id:"123456789",
 ordered_count:2,all_source_sha_distinct_count:2,source_rows:2,current_permalink:"https://www.instagram.com/p/Test123/"},
 counterpart_output_id:u(6),counterpart_output_number:43,published_counterparts:[{output_id:u(6),output_number:43,
 provider_post_id:"123456789",platform_post_url:"https://www.instagram.com/p/Test123/",published_at:prior}]};
 return r;
}
test("exact canonical historical retirement and duplicate receipt accepted without changing rows",()=>{
 for(const [r,kind] of [[fixture(),"owner_retired_historical_replacement"],[duplicate(),"owner_retired_ordered_duplicate"]]){
  const before=structuredClone(r);assert.deepEqual(verifyFactoryTerminalRetirement(r,now),{kind,number:42});assert.deepEqual(r,before);
 }
});
for(const [name,change] of [
 ["plain skipped",r=>delete r.error_messages.Studio_Factory_Exact_Retirement_2959],
 ["bad reason",r=>r.error_messages.Studio_Factory_Exact_Retirement_2959.reason="automatic_hold"],
 ["record mismatch",r=>r.error_messages.Studio_Factory_Exact_Retirement_2959.record_id="rec99999999999999"],
 ["uuid mismatch",r=>r.error_messages.Studio_Factory_Exact_Retirement_2959.output_id=u(99)],
 ["profile mismatch",r=>r.error_messages.Studio_Factory_Exact_Retirement_2959.profile_id=u(99)],
 ["content mismatch",r=>r.error_messages.Studio_Factory_Exact_Retirement_2959.content_item_id=u(99)],
 ["number mismatch",r=>r.error_messages.Studio_Factory_Exact_Retirement_2959.output_number=43],
 ["changed microsecond revision",r=>r.updated_at="2026-12-22T10:00:00.123457+00:00"],
 ["active failure",r=>r.output_status="Failed"],["active approval",r=>r.review_status="Approved"],
 ["release",r=>r.do_not_publish=false],["retry enabled",r=>r.publish_retry_eligible=true],
 ["auto enabled",r=>r.auto_publish_enabled=true],["schedule",r=>r.scheduled_post_date=at],
 ["published typed",r=>r.published_at=at],["published bag",r=>r.error_messages.Platform_Post_ID="123456"],
 ["remote creation",r=>r.error_messages.IG_Carousel_Parent_Container_ID="123456"],
 ["unknown hold",r=>r.publish_hold_source="operator"],["missing typed schedule evidence",r=>delete r.studio_scheduled_at],
 ["active lock",r=>r.error_messages.Publish_Locked_By="worker"],
 ["future timestamp",r=>{r.updated_at="2027-01-02T10:00:00Z";r.error_messages.Studio_Factory_Exact_Retirement_2959.at=r.updated_at;}],
 ["test record",r=>r.test_run_id="qa"],
])test("retains "+name,()=>{const r=fixture();change(r);assert.equal(verifyFactoryTerminalRetirement(r,now),null);});
for(const [name,change] of [
 ["no owner authorization",d=>d.owner_authorized=false],["provider writes",d=>d.provider_writes=1],
 ["provider identity mismatch",d=>d.fresh_ordered_proof.provider_id="987654321"],
 ["counterpart mismatch",d=>d.counterpart_output_number=44],["incomplete ordered proof",d=>d.fresh_ordered_proof.all_source_sha_distinct_count=1],
 ["old hold removed",d=>d.original_hold_preserved=false],["no fresh owner proof",d=>d.fresh_ordered_proof.current_owner_verified=false],
 ["duplicates in slide IDs",d=>d.slide_ids=[u(4),u(4)]],
])test("retains duplicate "+name,()=>{const r=duplicate();change(r.error_messages.SM_4630_Owner_Duplicate_Disposition_v1);assert.equal(verifyFactoryTerminalRetirement(r,now),null);});
test("PostgreSQL exact UTC microseconds tolerate display timezone syntax only",()=>{const r=fixture();r.updated_at="2026-12-22 10:00:00.123456+00";assert.ok(verifyFactoryTerminalRetirement(r,now));});
test("only private live census proof exits; an ordinary skipped row or lookalike property stays",()=>{
 const r=fixture(),record={id:r.airtable_record_id,fields:{Output_ID:42}},held={id:"held",fields:{Output_Status:"Skipped",Do_Not_Publish:true},factoryTerminalDisposition:{number:43}};
 Object.defineProperty(record,FACTORY_TERMINAL_RETIREMENT,{value:verifyFactoryTerminalRetirement(r,now)});
 const raw=[held,record];const result=excludeVerifiedFactoryRetirements(raw);assert.deepEqual(result.rows,[held]);assert.deepEqual(result.exits,[{kind:"owner_retired_historical_replacement",number:42}]);assert.equal(raw.length,2);assert.equal(JSON.stringify(record).includes("owner_retired"),false);
});
