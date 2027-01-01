import test from "node:test";
import assert from "node:assert/strict";
import {automaticPhotoReceiptDiscoveryClock,selectedVoReceiptDiscoveryClock,selectedVoHandoffClock,ideaHandoffClock,canonicalArmingReceipt,genericHandoffRequestMatches,validHandoffClock,buildHandoffEntry,measureHandoffSla,jobHandoffSla,buildFactoryBoundaryReceipt,readyJobAccountability,summarizeExactHandoffs,summarizeSelectedHandoffTurn,recordCommittedHandoffObservation,projectHandoffRequestProfile} from "./idea-production-handoff-sla.mjs";

const id=n=>"rec"+String(n).padStart(14,"0");
const rev="12345678-1234-4234-8234-123456789abc";
const idea=()=>({id:id(1),fields:{Candidate_Status:"Approved",Content_Profile:[id(2)],Studio_Production_Mode:"automatic",
  Studio_Production_Source:"idea",Approved_At:"2026-12-27T12:00:00.000Z",
  Studio_Matched_Media_Assets:[id(5),id(6)],Studio_Photo_Wait_Status:"Not Needed",
  Studio_Selected_VO_Receipt:{schema:"studio.selected-vo.1",request_id:id(3),actor_id:id(4),accepted_at:"2026-12-27T12:04:00.000Z",selection_revision:rev,selected_ids:[id(5),id(6)]}}});
const request=()=>({id:id(3),fields:{Idea_Candidate:[id(1)],Content_Profile:[id(2)],Request_Status:"Submitted"}});
const fanout={ok:true,exact_owner:true,enabled:6,linked:6,committed:6};
const at=(min,sec=0)=>Date.parse("2026-12-27T12:"+String(min).padStart(2,"0")+":"+String(sec).padStart(2,"0")+".000Z");
test("later of authoritative approval and arming starts exactly 30 minutes",()=>{
  const i=idea(),clock=selectedVoHandoffClock(i);
  assert.equal(clock.eligible_at,"2026-12-27T12:04:00.000Z");
  assert.equal(clock.deadline_at,"2026-12-27T12:34:00.000Z");
  i.fields.Approved_At="2026-12-27T12:05:00.000Z";
  assert.equal(selectedVoHandoffClock(i).eligible_at,i.fields.Approved_At);
});
test("unknown clocks fail closed for unapproved, manual, held, wrong revision and changed photos",()=>{
  for(const patch of [{Candidate_Status:"Generated"},{Studio_Production_Mode:"manual"},{Studio_Hold_At:"2026-12-27T12:01:00Z"},{Approved_At:""},{Studio_Matched_Media_Assets:[id(6),id(5)]},{Studio_Photo_Wait_Status:"Waiting"},{Test_Run_ID:"test"}]){
    const i=idea();Object.assign(i.fields,patch);assert.equal(selectedVoHandoffClock(i),null);
  }
  const i=idea();delete i.fields.Studio_Selected_VO_Receipt.selection_revision;assert.equal(selectedVoHandoffClock(i),null);
});
test("production entry requires exact owner, submitted state, complete fanout and exact idea/profile/request",()=>{
  const clock=selectedVoHandoffClock(idea()),r=request(),now=new Date(at(20)).toISOString();
  assert.ok(buildHandoffEntry(clock,r,id(7),fanout,now));
  for(const evidence of [{...fanout,exact_owner:false},{...fanout,linked:5},{...fanout,enabled:0}])assert.equal(buildHandoffEntry(clock,r,id(7),evidence,now),null);
  for(const patch of [{Request_Status:"Promoted"},{Idea_Candidate:[id(8)]},{Content_Profile:[id(9)]},{Studio_Production_Handoff_Receipt:{prior:true}}]){
    const rr=request();Object.assign(rr.fields,patch);assert.equal(buildHandoffEntry(clock,rr,id(7),fanout,now),null);
  }
  assert.equal(buildHandoffEntry(clock,r,id(7),fanout,new Date(at(1)).toISOString()),null);
});
test("30-minute boundary is inclusive; late entry and unknown historical entry are distinct",()=>{
  const clock=selectedVoHandoffClock(idea()),r=request();
  const on=buildHandoffEntry(clock,r,id(7),fanout,new Date(at(34)).toISOString());
  assert.equal(measureHandoffSla(clock,on,at(35)).status,"within_target");
  assert.equal(measureHandoffSla(clock,on,at(35)).elapsed_ms,1800000);
  const late=buildHandoffEntry(clock,r,id(7),fanout,new Date(at(34,1)).toISOString());
  assert.equal(measureHandoffSla(clock,late,at(35)).status,"late");
  assert.equal(measureHandoffSla(clock,null,at(35)).status,"deadline_passed_entry_unverified");
  assert.equal(measureHandoffSla(clock,null,at(35),true).status,"unknown");
  assert.equal(measureHandoffSla(clock,{...on,request_id:id(9)},at(35)).status,"unknown");
});
test("job evidence is bound to exact identity and queue updates/retries cannot move deadline",()=>{
  const clock=selectedVoHandoffClock(idea()),job={idea_id:id(1),profile_id:id(2),production_request_id:id(3),selected_photo_revision:rev,handoff_clock:clock,status:"queued",updated_at:"2026-12-27T12:30:00.000Z",next_attempt_ms:at(33)};
  assert.equal(validHandoffClock(clock,job),true);
  assert.equal(jobHandoffSla(job,at(35)).deadline_at,clock.deadline_at);
  assert.equal(jobHandoffSla({...job,production_request_id:id(8)},at(35)).status,"unknown");
});

test("all additional verified arming routes use the later approval/arming time and exact owner",()=>{
  for(const source of ["photo_wait_ready","native_selected_ready","library_selection_ready","storyboard_acceptance","automatic_ez_acceptance"]){
    const i=idea();delete i.fields.Studio_Selected_VO_Receipt;
    if(source==="storyboard_acceptance")i.fields.Studio_Production_Source="script_a_short";
    const ids=[id(5),id(6)],requestId=["native_selected_ready","library_selection_ready"].includes(source)?null:id(3);
    const receipt=canonicalArmingReceipt(i,{source,requestId,ids,revision:rev,now:"2026-12-27T12:04:00.000Z"});
    assert.ok(receipt,source);i.fields.Studio_Idea_Arming_Receipt=receipt;
    i.fields.Verified_Library_Asset_IDs=ids;
    if(source==="photo_wait_ready")i.fields.Studio_Photo_Wait_Status="Ready";
    const clock=ideaHandoffClock(i);
    assert.ok(clock,source);
    assert.equal(clock.deadline_at,"2026-12-27T12:34:00.000Z");
    assert.equal(genericHandoffRequestMatches(clock,request(),ids),true);
    assert.equal(genericHandoffRequestMatches(clock,request(),ids.slice().reverse()),false);
    assert.equal(genericHandoffRequestMatches(clock,{...request(),fields:{...request().fields,Idea_Candidate:[id(8)]}},ids),false);
    const entry=buildHandoffEntry(clock,request(),id(7),fanout,new Date(at(25)).toISOString());
    assert.equal(measureHandoffSla(clock,entry,at(26)).status,"within_target");
    assert.equal(entry.request_id,id(3));
    assert.equal(jobHandoffSla({idea_id:id(1),profile_id:id(2),production_request_id:id(3),handoff_clock:clock,handoff_entry:entry},at(26)).status,"within_target");
    assert.equal(jobHandoffSla({idea_id:id(1),profile_id:id(2),production_request_id:id(9),handoff_clock:clock,handoff_entry:entry},at(26)).status,"unknown");
  }
});
test("arming before approval is not counted as an approved idea; stale selection and historical badges remain unknown",()=>{
  const i=idea();delete i.fields.Studio_Selected_VO_Receipt;i.fields.Candidate_Status="Generated";delete i.fields.Approved_At;
  const ids=[id(5),id(6)];
  const arming=canonicalArmingReceipt(i,{source:"native_selected_ready",ids,revision:rev,now:new Date(at(3)).toISOString()});
  assert.ok(arming);i.fields.Studio_Idea_Arming_Receipt=arming;i.fields.Verified_Library_Asset_IDs=ids;i.fields.Asset_Readiness="Library candidates";
  assert.equal(ideaHandoffClock(i),null);
  i.fields.Candidate_Status="Approved";i.fields.Approved_At=new Date(at(8)).toISOString();
  assert.equal(ideaHandoffClock(i).eligible_at,i.fields.Approved_At);
  assert.equal(canonicalArmingReceipt(i,{source:"native_selected_ready",ids,revision:rev,now:new Date(at(15)).toISOString()}),arming);
  i.fields.Studio_Matched_Media_Assets=ids.slice().reverse();assert.equal(ideaHandoffClock(i),null);
  delete i.fields.Studio_Idea_Arming_Receipt;assert.equal(canonicalArmingReceipt(i,{source:"native_selected_ready",ids,revision:rev,now:new Date(at(15)).toISOString()}),null);
});


test("Factory boundary receipt seals only exact unique complete saved outputs",()=>{
  const r=request();r.fields.Request_Status="Promoted";
  const rows=Array.from({length:6},(_,i)=>({id:id(10+i)}));
  const c={complete:true,plan_check_reason:"all_planned_outputs_factory_ready",expected_output_count:6,output_count:6,missing_output_routes:[],pending_output_routes:[]};
  const proof=buildFactoryBoundaryReceipt(r,c,rows,new Date(at(35)).toISOString());
  assert.equal(proof.output_ids.length,6);
  for(const patch of [{complete:false},{output_count:5},{pending_output_routes:["FB"]},{missing_output_routes:["YT"]}])
    assert.equal(buildFactoryBoundaryReceipt(r,{...c,...patch},rows),null);
  assert.equal(buildFactoryBoundaryReceipt(r,c,[...rows.slice(0,5),rows[0]]),null);
  const job={...c,status:"completed",stage:"awaiting_final_approval",completed_reason:"awaiting_final_approval",
    idea_id:id(1),profile_id:id(2),production_request_id:id(3),factory_boundary_receipt:proof};
  assert.equal(readyJobAccountability(job,at(36)).status,"verified_factory_boundary");
  for(const patch of [{production_request_id:id(9)},{factory_boundary_receipt:null},{output_count:5},{pending_output_routes:["FB"]}])
    assert.equal(readyJobAccountability({...job,...patch},at(36)).status,"completion_evidence_unavailable");
  assert.equal(readyJobAccountability({...job,status:"blocked",stage:"dependency_wait"},at(36)).status,"unresolved_blocked");
  assert.equal(readyJobAccountability({...job,status:"awaiting_review"},at(36)).status,"open_queue_case");
  assert.equal(readyJobAccountability({...job,status:"blocked",stage:"manual_production",completed_reason:"manual_production"},at(36)).status,"explicit_manual_route");
});
test("Exact scoped aggregate counts cases once, separates unverified and missing, never fabricates compliance",()=>{
  const a={idea_id:id(1),found:true,handoff_sla:{status:"late"},accountability:{status:"unresolved_blocked"}};
  const b={idea_id:id(2),found:true,handoff_sla:{status:"unknown"},accountability:{status:"completion_evidence_unavailable"}};
  const s=summarizeExactHandoffs([a,a,b,{idea_id:id(3),found:false},{idea_id:id(4),found:false,read_error:"unavailable"}]);
  assert.deepEqual([s.requested,s.found,s.late,s.unknown,s.not_found,s.unreadable,s.measured_completed,s.unresolved_blocked,s.completion_evidence_unavailable],[4,2,1,1,1,1,1,1,1]);
  assert.equal(s.target_met_ratio,0);
  assert.equal(summarizeExactHandoffs([b]).target_met_ratio,null);
});

test("selected queue observation counts unique ideas, authoritative risk versus unknown and never includes selected media IDs",()=>{
 const clock=selectedVoHandoffClock(idea());
 const job={idea_id:id(1),profile_id:id(2),production_request_id:id(3),selected_photo_revision:rev,handoff_clock:clock,status:"queued"};
 const historical={idea_id:id(9),status:"queued"};
 const summary=summarizeSelectedHandoffTurn([job,job,historical],at(35));
 assert.equal(summary.selected,2);
 assert.equal(summary.deadline_passed_entry_unverified,1);
 assert.equal(summary.unknown,1);
 assert.equal(summary.late,0);
 assert.equal(summary.jobs[0].deadline_at,clock.deadline_at);
 assert.equal(summary.jobs[1].deadline_at,null);
 assert.equal(summary.jobs[0].selected_ids,undefined);
 assert.equal(summarizeSelectedHandoffTurn([job],at(20)).awaiting_entry_verification,1);
});

test("canonical PostgreSQL UTC microseconds are measured at their exact instant, not truncated or restamped",()=>{
  const i=idea();
  i.fields.Approved_At="2026-12-28T05:20:00+00:00";
  i.fields.Studio_Selected_VO_Receipt.accepted_at="2026-12-28T05:28:07.825787+00:00";
  const c=selectedVoHandoffClock(i);
  assert.equal(c.armed_at,"2026-12-28T05:28:07.825787Z");
  assert.equal(c.deadline_at,"2026-12-28T05:58:07.825787Z");
  assert.ok(validHandoffClock(c));
  const now=Date.parse("2026-12-28T06:00:00Z");
  const entry=buildHandoffEntry(c,request(),id(7),fanout,"2026-12-28T05:58:07.825787+00:00");
  assert.equal(measureHandoffSla(c,entry,now).elapsed_ms,1800000);
  assert.equal(measureHandoffSla(c,entry,now).status,"within_target");
  const late={...entry,entered_production_at:"2026-12-28T05:58:07.825788Z"};
  assert.equal(measureHandoffSla(c,late,now).elapsed_ms,1800000.001);
  assert.equal(measureHandoffSla(c,late,now).status,"late");
  assert.equal(measureHandoffSla(c,null,now,true).status,"unknown");
  for(const bad of ["2026-02-30T05:28:07.825787+00:00","2026-12-28T24:00:00Z","2026-12-28T05:28:07.825787+01:00","2026-12-28T05:28:07.825787-00:00","2026-12-28T05:28:07.825787","2026-12-28T05:28:07.8257871Z",1234]){
    i.fields.Studio_Selected_VO_Receipt.accepted_at=bad;
    assert.equal(selectedVoHandoffClock(i),null);
  }
});

test("positive bounded SLA observation requires returned committed receipt, retaining successes independently of breaches",async()=>{
  let raw=null,etag="etag1",writes=0;
  const bucket={get:async()=>raw===null?null:{etag,text:async()=>raw},put:async(_key,value,opts)=>{
    assert.deepEqual(opts.onlyIf,raw===null?{etagDoesNotMatch:"*"}:{etagMatches:etag});raw=value;writes++;return {etag};}};
  const clock=selectedVoHandoffClock(idea()),r=request(),entry=buildHandoffEntry(clock,r,id(7),fanout,new Date(at(20)).toISOString());
  assert.equal(await recordCommittedHandoffObservation(bucket,clock,entry,r,at(40)),false);
  Object.assign(r.fields,{Request_Status:"Promoted",Promoted_Content_Item:[id(7)],Studio_Production_Handoff_Receipt:{...entry,output_count:5}});
  assert.equal(await recordCommittedHandoffObservation(bucket,clock,entry,r,at(40)),false);
  r.fields.Studio_Production_Handoff_Receipt=entry;
  assert.equal(await recordCommittedHandoffObservation(bucket,clock,entry,r,at(40)),true);
  assert.equal(await recordCommittedHandoffObservation(bucket,clock,entry,r,at(40)),true);
  assert.equal(writes,1);
  assert.equal(JSON.parse(raw).within_target[0].elapsed_ms,16*60000);
  assert.equal(JSON.parse(raw).within_target[0].output_count,6);
  const clock2={...clock,request_id:id(8)},r2=request();r2.id=id(8);
  const late=buildHandoffEntry(clock2,r2,id(9),fanout,new Date(at(40)).toISOString());
  Object.assign(r2.fields,{Request_Status:"Promoted",Promoted_Content_Item:[id(9)],Studio_Production_Handoff_Receipt:late});
  assert.equal(await recordCommittedHandoffObservation(bucket,clock2,late,r2,at(41)),true);
  const result=JSON.parse(raw);
  assert.equal(result.within_target.length,1);
  assert.equal(result.late.length,1);
});

test("historical missing request profile seals only exact Idea, queue owner and same parent output family",()=>{
  const r=request();r.fields.Request_Status="Promoted";r.fields.Content_Profile=[];r.fields.Promoted_Content_Item=[id(4)];
  const scope={idea:idea(),profileId:id(2)};
  const rows=[id(10),id(11)].map(id=>({id,fields:{Content_Profile:[scope.profileId],Content_Item:[r.fields.Promoted_Content_Item[0]]}}));
  const c={complete:true,plan_check_reason:"all_planned_outputs_factory_ready",expected_output_count:2,output_count:2,missing_output_routes:[],pending_output_routes:[]};
  const proof=buildFactoryBoundaryReceipt(r,c,rows,new Date(at(35)).toISOString(),scope);
  assert.equal(proof.profile_id,id(2));assert.equal(proof.profile_evidence,"exact_idea_queue_owner_linked_family");
  assert.equal(buildFactoryBoundaryReceipt(r,c,rows),null);
  assert.equal(buildFactoryBoundaryReceipt(r,c,rows,undefined,{...scope,profileId:id(9)}),null);
  for(const patch of [{Content_Profile:[id(9)]},{Content_Profile:[]},{Content_Item:[id(9)]},{Test_Run_ID:"test"}])
    assert.equal(buildFactoryBoundaryReceipt(r,c,[rows[0],{...rows[1],fields:{...rows[1].fields,...patch}}],undefined,scope),null);
  r.fields.Content_Profile=[id(9)];
  assert.equal(buildFactoryBoundaryReceipt(r,c,rows,undefined,scope),null);
});

test("typed reciprocal owner supplies only missing SLA profile; conflicts remain unmeasurable",()=>{
  const i=idea(),r=request(),content=id(7),clock=ideaHandoffClock(i);
  const missing={...r,fields:{...r.fields,Content_Profile:[]}};
  const proof={...fanout,handoff_owner:{request_id:r.id,idea_id:i.id,profile_id:id(2),content_id:content}};
  const projected=projectHandoffRequestProfile(missing,i,content,proof);
  assert.deepEqual(projected.fields.Content_Profile,[id(2)]);
  assert.deepEqual(missing.fields.Content_Profile,[]);
  assert.ok(buildHandoffEntry(clock,projected,content,proof,new Date(at(10)).toISOString()));
  for(const wrong of [{...proof,exact_owner:false},{...proof,linked:5},{...proof,handoff_owner:{...proof.handoff_owner,profile_id:id(9)}},
    {...proof,handoff_owner:{...proof.handoff_owner,idea_id:id(9)}},{...proof,handoff_owner:{...proof.handoff_owner,content_id:id(9)}},
    {...proof,handoff_owner:{...proof.handoff_owner,request_id:id(9)}},{...proof,handoff_owner:null}]){
      assert.equal(projectHandoffRequestProfile(missing,i,content,wrong),missing);
      assert.equal(buildHandoffEntry(clock,missing,content,wrong,new Date(at(10)).toISOString()),null);
  }
  for(const profile of [[id(9)],[id(2),id(9)],"invalid"]){
    const conflict={...r,fields:{...r.fields,Content_Profile:profile}};
    assert.equal(projectHandoffRequestProfile(conflict,i,content,proof),conflict);
    assert.equal(buildHandoffEntry(clock,conflict,content,proof,new Date(at(10)).toISOString()),null);
  }
});

test("strict sixty-second target does not hide elapsed arming time or replace the existing SLA",()=>{
 const i=idea();i.fields.Approved_At=new Date(at(5)).toISOString();
 const clock=selectedVoHandoffClock(i);
 const entry=buildHandoffEntry(clock,request(),id(7),fanout,new Date(at(5,59)).toISOString());
 const m=measureHandoffSla(clock,entry,at(6));
 assert.equal(m.fast_target_status,"within_target");assert.equal(m.armed_fast_target_status,"late");
 assert.equal(m.armed_to_production_ms,119000);assert.equal(m.status,"within_target");
 const boundary=buildHandoffEntry(clock,request(),id(7),fanout,new Date(at(6)).toISOString());
 assert.equal(measureHandoffSla(clock,boundary,at(6)).fast_target_status,"late");
 assert.equal(measureHandoffSla(clock,null,at(6)).fast_target_status,"deadline_passed_entry_unverified");
});


test("sub-minute success has independent durable retention and scoped fast-target totals",async()=>{
 const i=idea(),clock=selectedVoHandoffClock(i),r=request(),entry=buildHandoffEntry(clock,r,id(7),fanout,new Date(at(4,20)).toISOString());
 Object.assign(r.fields,{Request_Status:"Promoted",Promoted_Content_Item:[id(7)],Studio_Production_Handoff_Receipt:entry});
 let raw=null;const bucket={get:async()=>raw?{etag:"etag",text:async()=>raw}:null,put:async(_key,value)=>{raw=value;return {etag:"etag"};}};
 assert.equal(await recordCommittedHandoffObservation(bucket,clock,entry,r,at(5)),true);
 assert.equal(JSON.parse(raw).armed_fast_successes[0].armed_to_production_ms,20000);
 const job={idea_id:id(1),profile_id:id(2),production_request_id:id(3),selected_photo_revision:rev,handoff_clock:clock,handoff_entry:entry,status:"awaiting_review"};
 const summary=summarizeSelectedHandoffTurn([job,job],at(5));
 assert.equal(summary.selected,1);assert.equal(summary.armed_fast_target.within_target,1);
 assert.equal(summary.fast_target.within_target,1);
});

function automaticLibraryIdea(){
 const i=idea(),ids=i.fields.Studio_Matched_Media_Assets;
 i.fields.Approved_At=i.fields.Studio_Selected_VO_Receipt.accepted_at;
 i.fields.Studio_Candidate_Auto_Assigned_Ids=ids;
 i.fields.Verified_Library_Asset_IDs=ids;
 i.fields.Studio_Idea_Arming_Receipt={schema:"studio.idea-arming.1",source:"library_selection_ready",
   idea_id:i.id,profile_id:id(2),request_id:null,selection_revision:"12345678-1234-4234-8234-123456789abd",
   selected_ids:ids,armed_at:new Date(at(0)).toISOString()};
 i.fields.Studio_Automatic_Selected_VO_Source={schema:"studio.automatic-selected-vo-source.1",intent_id:rev,
   source_revision:new Date(at(0,1)).toISOString(),selected_ids:ids,collected_ids:ids,excluded_ids:[],required:2,
   selection_policy:"eligible-distinct-originals-quality-first-stable-order"};
 return i;
}
test("automatic library arming uses exact earlier asset receipt; internal narration acceptance cannot hide minutes of wait",()=>{
 const i=automaticLibraryIdea(),c=selectedVoHandoffClock(i);
 assert.ok(validHandoffClock(c));
 assert.equal(c.automatic_library_arming.armed_at,new Date(at(0)).toISOString());
 // Downstream exact accepted wake still uses original admission identity and freshness.
 assert.equal(c.armed_at,new Date(at(4)).toISOString());
 assert.equal(c.eligible_at,new Date(at(4)).toISOString());
 const entry=buildHandoffEntry(c,request(),id(7),fanout,new Date(at(4,10)).toISOString());
 const m=measureHandoffSla(c,entry,at(5));
 assert.equal(m.fast_target_status,"within_target");
 assert.equal(m.armed_fast_target_status,"late");
 assert.equal(m.armed_to_production_ms,250000);
 assert.equal(m.fully_armed_at,new Date(at(0)).toISOString());
 assert.equal(measureHandoffSla(c,null,at(30)).armed_30_minute_status,"deadline_passed_entry_unverified");
 const late=buildHandoffEntry(c,request(),id(7),fanout,new Date(at(31)).toISOString());
 assert.equal(measureHandoffSla(c,late,at(32)).status,"within_target"); // acceptance metric unchanged
 assert.equal(measureHandoffSla(c,late,at(32)).armed_30_minute_status,"late");
 const j={idea_id:id(1),profile_id:id(2),production_request_id:id(3),selected_photo_revision:rev,handoff_clock:c,handoff_entry:late,status:"awaiting_review"};
 assert.equal(summarizeSelectedHandoffTurn([j,j],at(32)).armed_30_minute_target.late,1);
});
test("automatic source without exact same arming/revision/order/qualification is unknown, never a false success",()=>{
 for(const mutate of [
  f=>delete f.Studio_Idea_Arming_Receipt,
  f=>f.Studio_Idea_Arming_Receipt.profile_id=id(99),
  f=>f.Studio_Idea_Arming_Receipt.armed_at=new Date(at(5)).toISOString(),
  f=>f.Studio_Automatic_Selected_VO_Source.intent_id="12345678-1234-4234-8234-123456789abd",
  f=>f.Studio_Automatic_Selected_VO_Source.excluded_ids=[id(99)],
  f=>f.Studio_Automatic_Selected_VO_Source.source_revision=new Date(at(5)).toISOString(),
  f=>f.Verified_Library_Asset_IDs=[id(6),id(5)],
  f=>delete f.Studio_Automatic_Selected_VO_Source,
  f=>f.Studio_Candidate_Auto_Assigned_Ids=null,
 ]){
  const i=automaticLibraryIdea();mutate(i.fields);
  const c=selectedVoHandoffClock(i);
  assert.deepEqual(c.automatic_library_arming,{status:"unverified"});
  const e=buildHandoffEntry(c,request(),id(7),fanout,new Date(at(4,10)).toISOString());
  assert.equal(measureHandoffSla(c,e,at(5)).armed_fast_target_status,"unknown");
  assert.equal(measureHandoffSla(c,e,at(5)).armed_to_production_ms,null);
 }
 const c=selectedVoHandoffClock(automaticLibraryIdea());
 assert.equal(validHandoffClock({...c,automatic_library_arming:{...c.automatic_library_arming,armed_at:new Date(at(5)).toISOString()}}),false);
});

test("accepted selected narration stays visible in canonical discovery without an extra request read",()=>{
 const i=idea(),clock=selectedVoReceiptDiscoveryClock(i);
 assert.equal(clock.request_id,id(3));
 assert.equal(clock.selection_revision,rev);
 for(const patch of [{Candidate_Status:"Promoted"},{Candidate_Status:"Generated"},{Studio_Production_Mode:"manual"},
   {Studio_Hold_At:"2026-12-27T12:02:00Z"},{Test_Run_ID:"test"},{Promoted_Content_Record_ID:id(9)},
   {"Content Items":[id(9)]},{Studio_Selected_VO_Pending:{status:"queued"}},
   {Studio_Matched_Media_Assets:[id(6),id(5)]}]){
   assert.equal(selectedVoReceiptDiscoveryClock({...i,fields:{...i.fields,...patch}}),null);
 }
});


test("request-bound automatic photo Ready starts the clock at committed arming without approval",()=>{
  const i=idea();delete i.fields.Studio_Selected_VO_Receipt;delete i.fields.Approved_At;
  i.fields.Candidate_Status="Generated";i.fields.Studio_Photo_Wait_Status="Waiting";
  i.fields.Studio_Idea_Arming_Receipt=canonicalArmingReceipt(i,{source:"photo_wait_ready",requestId:id(3),ids:[id(5),id(6)],revision:rev,now:new Date(at(4)).toISOString()});
  i.fields.Studio_Photo_Wait_Status="Ready";
  const clock=automaticPhotoReceiptDiscoveryClock(i);
  assert.ok(clock);assert.equal(clock.approval_required,false);assert.equal(clock.approved_at,null);
  assert.equal(clock.eligible_at,new Date(at(4)).toISOString());
  assert.equal(clock.deadline_at,new Date(at(34)).toISOString());
  const job={idea_id:id(1),profile_id:id(2),production_request_id:id(3),handoff_clock:clock,status:"queued"};
  assert.equal(validHandoffClock(clock,job),true);
  assert.equal(jobHandoffSla(job,at(35)).armed_fast_target_status,"deadline_passed_entry_unverified");
  assert.equal(genericHandoffRequestMatches(clock,request(),[id(5),id(6)]),true);
  assert.equal(genericHandoffRequestMatches(clock,request(),[id(6),id(5)]),false);
  const entry=buildHandoffEntry(clock,request(),id(7),fanout,new Date(at(4,59)).toISOString());
  assert.equal(measureHandoffSla(clock,entry,at(5)).armed_to_production_ms,59000);
  assert.equal(measureHandoffSla(clock,entry,at(5)).armed_fast_target_status,"within_target");
  assert.equal(buildHandoffEntry(clock,request(),id(7),{...fanout,linked:5},new Date(at(4,59)).toISOString()),null);
  assert.equal(buildHandoffEntry(clock,{...request(),id:id(8)},id(7),fanout,new Date(at(4,59)).toISOString()),null);
  const promoted={...i,fields:{...i.fields,Candidate_Status:"Promoted",Studio_Photo_Wait_Status:"Not Needed",Approved_At:new Date(at(5)).toISOString(),Promoted_Content_Record_ID:id(7)}};
  assert.equal(ideaHandoffClock(promoted).eligible_at,clock.eligible_at);
  assert.equal(automaticPhotoReceiptDiscoveryClock(promoted),null);
  for(const patch of [{Candidate_Status:"On Hold"},{Studio_Production_Mode:"manual"},{Studio_Production_Source:"script_a_short"},{Studio_Hold_At:new Date(at(3)).toISOString()},{Test_Run_ID:"test"},{Studio_Matched_Media_Assets:[id(6),id(5)]},{Studio_Photo_Wait_Status:"Waiting"},{Studio_Idea_Arming_Receipt:null},{Studio_Selected_VO_Pending:{pending:true}},{Studio_Selected_VO_Receipt:{schema:"unverified"}}]){
    assert.equal(automaticPhotoReceiptDiscoveryClock({...i,fields:{...i.fields,...patch}}),null,JSON.stringify(patch));
  }
  assert.equal(validHandoffClock({...clock,source:"native_selected_ready"}),false);
  assert.equal(validHandoffClock({...clock,approved_at:"bad"}),false);
  assert.equal(validHandoffClock({...clock,approval_required:undefined}),false);
  assert.equal(validHandoffClock({...clock,request_id:null}),false);
});

test("ten distinct strict SLA successes survive receipt rotation without extra database reads",async()=>{
 let raw=null,writes=0;const bucket={get:async()=>raw?{etag:"etag",text:async()=>raw}:null,
   put:async(_key,value)=>{raw=value;writes++;return {etag:"etag"};}};
 const cases=[];
 for(let n=0;n<10;n++){
   const i=automaticLibraryIdea(),r=request();
   i.id=id(100+n);i.fields.Studio_Idea_Arming_Receipt.idea_id=i.id;
   i.fields.Studio_Selected_VO_Receipt.request_id=r.id=id(200+n);
   i.fields.Approved_At=i.fields.Studio_Selected_VO_Receipt.accepted_at=new Date(at(0,10)).toISOString();
   i.fields.Studio_Automatic_Selected_VO_Source.source_revision=new Date(at(0,5)).toISOString();
   r.fields.Idea_Candidate=[i.id];
   const clock=selectedVoHandoffClock(i);
   assert.equal(clock.automatic_library_arming.status,"verified");
   const entry=buildHandoffEntry(clock,r,id(300+n),fanout,new Date(at(0,20+n)).toISOString());
   Object.assign(r.fields,{Request_Status:"Promoted",Promoted_Content_Item:[id(300+n)],Studio_Production_Handoff_Receipt:entry});
   assert.equal(await recordCommittedHandoffObservation(bucket,clock,entry,r,at(1)),true);
   cases.push([clock,entry,r]);
 }
 const result=JSON.parse(raw);
 assert.equal(result.within_target.length,8);
 assert.equal(result.armed_fast_successes.length,10);
 assert.equal(new Set(result.armed_fast_successes.map(x=>x.idea_id)).size,10);
 assert.equal(new Set(result.armed_fast_successes.map(x=>x.request_id)).size,10);
 assert.equal(result.armed_fast_successes.every(x=>x.armed_to_production_ms<60000&&x.output_count===6),true);
 assert.equal(await recordCommittedHandoffObservation(bucket,...cases[0],at(1)),true);
 assert.equal(writes,10);
});
