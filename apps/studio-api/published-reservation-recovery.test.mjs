import test from "node:test";
import assert from "node:assert/strict";
import {publishedReservationLanes,publishedMoveCandidate,publishedMoveRow,runPublishedReservationRecovery,publishNowRecoveryCandidate,recoverPublishNowLane} from "./published-reservation-recovery.mjs";
const profileId="rec12345678901234",id="rec12345678901235",platform="youtube",lane={profileId,platform};
const prior="2026-12-06T09:31:00.000Z",selected="2026-12-06T09:31:43.660Z",now=()=>Date.parse("2026-12-07T11:20:00Z");
const base={ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:profileId,platform},lock:{reservation_id:"res",state:"Recovery Required",fencing_generation:54,platform_output_record_id:id,external_commit_possible:true,lease_expired:true,owner_operation_id:"old"},quarantine:{reservation_id:"res",fencing_generation:54},active_reservation:{reservation_id:"res",state:"Recovery Required",fencing_generation:54,platform_output_record_id:id,action:"move",committed:false,previous_iso:prior,selected_iso:selected,commit_started_timestamp:"2026-12-06T09:33:14Z"}};
const output={id,fields:{Content_Profile:[profileId],Platform:"YouTube",Output_Status:"Published",Publish_Status:"Published",Published_At:"2026-12-06T09:35:05Z",Platform_Post_URL:"https://youtube.com/watch?v=test",Scheduled_Post_Date:prior,Studio_Scheduled_At:prior,YouTube_Scheduled_Publish_At:prior}};
test("4286 bounded published reservation sweep rotates every enabled profile/platform",()=>{
 const keys=Array.from({length:4},(_,i)=>["facebook","instagram","tiktok","youtube"].map(p=>"rec1234567890123"+i+"::"+p)).flat();
 const seen=new Set();for(let t=0;t<4;t++)for(const x of publishedReservationLanes(keys.join(","),t*60000))seen.add(x.profileId+"::"+x.platform);
 assert.equal(seen.size,16);assert.deepEqual(publishedReservationLanes("*",0),[]);
});
test("4286 exact published prior, expired owner, stable recovery owner only",()=>{
 assert.equal(publishedMoveCandidate(base,lane,now()),true);assert.equal(publishedMoveRow(output,base,lane),true);
 for(const f of [s=>s.lock.lease_expired=false,s=>s.quarantine.fencing_generation++,s=>s.active_reservation.action="reserve",s=>s.active_reservation.committed=true,s=>s.active_reservation.commit_started_timestamp=new Date(now()).toISOString(),s=>s.lane.platform="instagram"]){const s=structuredClone(base);f(s);assert.equal(publishedMoveCandidate(s,lane,now()),false);}
 for(const f of [r=>r.fields.Output_Status="Approved for Publishing",r=>r.fields.Platform_Post_URL=null,r=>r.fields.Studio_Scheduled_At=selected,r=>r.fields.Do_Not_Publish=true,r=>r.fields.Content_Profile=["wrong"],r=>r.fields.Test_Run_ID="test"]){const r=structuredClone(output);f(r);assert.equal(publishedMoveRow(r,base,lane),false);}
 const s=structuredClone(base);s.lock.lease_expired=false;s.lock.owner_operation_id="qa-recovery:res";s.active_reservation.recovery_probe={observation:"not_committed",authoritative_iso:prior};assert.equal(publishedMoveCandidate(s,lane,now()),true);
});
test("4286 real recovery helper performs only exact fenced observation and declines changed generation",async()=>{
 const env={STUDIO_SCHEDULE_RESERVATION_LANE_ALLOWLIST:profileId+"::"+platform};let reads=0,calls=0;
 const deps={enabled:()=>true,readLane:async()=>structuredClone(base),readOutput:async()=>{reads++;return structuredClone(output);},reconcile:async(_e,args)=>{calls++;assert.equal(args.expected_fencing_generation,54);assert.equal(args.expected_platform_output_record_id,id);assert.equal(args.observation,"not_committed");assert.equal(args.authoritative_iso,prior);throw Object.assign(Error("stable"),{code:"recovery_still_ambiguous"});}};
 const r=await runPublishedReservationRecovery(env,{scheduledMs:now(),now},deps);assert.equal(r.rows[0].status,"stable_read_pending");assert.equal(reads,2);assert.equal(calls,1);
 let count=0;const race=await runPublishedReservationRecovery(env,{scheduledMs:now(),now},{...deps,readLane:async()=>{const s=structuredClone(base);if(++count>1){s.lock.fencing_generation++;s.active_reservation.fencing_generation++;s.quarantine.fencing_generation++;}return s;}});assert.equal(race.rows[0].status,"no_exact_recovery_target");assert.equal(calls,1);
});

test("4612 exact Chicago Instagram pending Story permits only fenced ledger reconciliation",async()=>{
 const lane={profileId:"recT2rbKX3MF7cVFU",platform:"instagram"},target="recRjWGeVnjuACJeN";
 const s=structuredClone(base);s.lane={content_profile_id:lane.profileId,platform:lane.platform};
 const row={id,fields:{Content_Profile:[lane.profileId],Platform:"Instagram",Output_Status:"Approved for Publishing",Publish_Status:"Ready to Publish",Scheduled_Post_Date:prior,Studio_Scheduled_At:prior}};
 const pending={id:target,fields:{...row.fields,Platform_Output_Type:"Instagram Story",Review_Status:"Approved",Auto_Publish_Enabled:true,Do_Not_Publish:false}};
 let calls=0;
 const deps={enabled:()=>true,readLane:async()=>structuredClone(s),readOutput:async(_e,key)=>structuredClone(key===target?pending:row),reconcile:async(_e,args)=>{
   calls++;assert.equal(args.expected_fencing_generation,54);assert.equal(args.expected_platform_output_record_id,id);
   assert.equal(args.expected_reservation_id,"res");assert.equal(args.observation,"not_committed");assert.equal(args.authoritative_iso,prior);
   throw Object.assign(Error("stable"),{code:"recovery_still_ambiguous"});
 }};
 assert.equal(publishNowRecoveryCandidate(s,lane,now()),true);
 const result=await recoverPublishNowLane({},lane,s,{now},deps);assert.equal(result.status,"stable_read_pending");assert.equal(calls,1);
 const mismatch=await recoverPublishNowLane({},lane,s,{now},{...deps,readOutput:async(_e,key)=>key===target?pending:{...row,fields:{...row.fields,Studio_Scheduled_At:selected}}});
 assert.equal(mismatch.attempted,false);
 const priorSend=await recoverPublishNowLane({},lane,s,{now},{...deps,readOutput:async(_e,key)=>key===target?pending:{...row,fields:{...row.fields,IG_Story_Container_ID:"provider"}}});
 assert.equal(priorSend.attempted,false);
 const live=structuredClone(s);live.lock.lease_expired=false;
 assert.equal(publishNowRecoveryCandidate(live,lane,now()),false);
 const race=await recoverPublishNowLane({},lane,s,{now},{...deps,readLane:async()=>({...s,lock:{...s.lock,fencing_generation:55}})});
 assert.equal(race.status,"no_exact_recovery_target");assert.equal(calls,1);
 const disabled=await recoverPublishNowLane({},lane,s,{now,healthy:()=>false},deps);assert.equal(disabled.attempted,false);
});

test("4612 published Story 11438 selected clocks prove the exact abandoned commit without a provider write",async()=>{
 const lane={profileId:"recT2rbKX3MF7cVFU",platform:"instagram"},target="recRjWGeVnjuACJeN",owner="recGAA4VLKEwSzUOh";
 const operation="calendar-past-due:"+owner,reservation=owner+"::"+operation;
 const selected="2026-12-12T04:05:27.652Z",previous="2026-12-12T04:06:00.000Z";
 const clock=()=>Date.parse("2026-12-14T01:52:05Z");
 const s=structuredClone(base);s.lane={content_profile_id:lane.profileId,platform:lane.platform};
 Object.assign(s.lock,{owner_operation_id:operation,reservation_id:reservation,fencing_generation:7956,platform_output_record_id:owner});
 Object.assign(s.quarantine,{reservation_id:reservation,fencing_generation:7956});
 Object.assign(s.active_reservation,{reservation_id:reservation,fencing_generation:7956,platform_output_record_id:owner,previous_iso:previous,selected_iso:selected,commit_started_timestamp:"2026-12-12T04:07:00.554Z"});
 const row={id:owner,fields:{Content_Profile:[lane.profileId],Platform:"Instagram",Platform_Output_Type:"Instagram Story",Review_Status:"Approved",Output_Status:"Published",Publish_Status:"Published",Published_At:"2026-12-12T14:13:22Z",IG_Story_Post_ID:"18665794864061280",Platform_Post_ID:"18665794864061280",IG_Story_Container_ID:"17914816032575604",Scheduled_Post_Date:selected,Studio_Scheduled_At:selected,Do_Not_Publish:false}};
 const pending={id:target,fields:{Content_Profile:[lane.profileId],Platform:"Instagram",Platform_Output_Type:"Instagram Story",Review_Status:"Approved",Output_Status:"Approved for Publishing",Publish_Status:"Ready to Publish",Auto_Publish_Enabled:true,Do_Not_Publish:false}};
 let calls=0;
 const deps={enabled:()=>true,readLane:async()=>structuredClone(s),readOutput:async(_e,id)=>structuredClone(id===target?pending:row),reconcile:async(_e,args)=>{
   calls++;assert.equal(args.expected_fencing_generation,7956);assert.equal(args.expected_platform_output_record_id,owner);
   assert.equal(args.expected_reservation_id,reservation);assert.equal(args.observation,"committed");assert.equal(args.authoritative_iso,selected);
   return {reconciled:true,committed:true};
 }};
 const result=await recoverPublishNowLane({},lane,s,{now:clock},deps);assert.equal(result.status,"reconciled");assert.equal(result.committed,true);assert.equal(calls,1);
 for(const patch of [{Studio_Scheduled_At:previous},{Scheduled_Post_Date:previous,Studio_Scheduled_At:previous},{IG_Story_Post_ID:"different"},{Published_At:null}]){
   const x=await recoverPublishNowLane({},lane,s,{now:clock},{...deps,readOutput:async(_e,id)=>id===target?pending:{...row,fields:{...row.fields,...patch}}});
   assert.equal(x.attempted,false);
 }
 const changed=structuredClone(s);changed.lock.fencing_generation++;changed.active_reservation.fencing_generation++;changed.quarantine.fencing_generation++;
 const stale=await recoverPublishNowLane({},lane,changed,{now:clock},deps);assert.equal(stale.attempted,false);assert.equal(calls,1);
});
