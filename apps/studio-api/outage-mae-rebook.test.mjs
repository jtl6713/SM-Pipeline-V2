import test from "node:test";
import assert from "node:assert/strict";
import { outageUnattemptedEvidence,planOutageUnattemptedMaeReschedule,OUTAGE_MAE_RECEIPT,outageMaeBodyCasSupported } from "./outage-mae-rebook.mjs";
import { archivedHoldMaeEvidence, ARCHIVED_HOLD_EVIDENCE } from "./archived-hold-mae.mjs";
import { assessFreshSupabasePublish, planAuditedEarlyHoldMaeReschedule } from "./approved-publish-flow.mjs";
import { overdueMaeSchedulePatch, outageMaeSelectorPreflight, outageMaeSafeFailure, outageMaeBodyCasRequest, writeExactMaeSchedule, outageMaeLaneObservation, runOutageMaeRebookCron, outageMaeNotCommittedProbe, reconcileOutageMaeQuarantine } from "./overdue-mae-recovery.mjs";
const nowMs=Date.parse("2026-11-29T01:20:00Z");
const profile="recBBBBBBBBBBBBBB", output="recAAAAAAAAAAAAAA";
const slot="2026-11-27T03:01:00.000Z";
function fixture(){
  const approval={authority:"supabase",scheduled:true,published:false,output_record_id:output,profile_record_id:profile,output_number:9,request_id:"req-original",approved_at:"2026-11-26T13:25:01.745Z",scheduled_for:slot,actor_provenance:"authenticated_factory_submission",approval_actor_record_id:"recCCCCCCCCCCCCCC"};
  const row={id:"uuid",airtable_record_id:output,output_number:9,content_item_id:"content",content_profile_id:"profile",updated_at:"2026-11-28T11:00:00Z",platform:"YouTube",platform_output_type:"YouTube Short",render_status:"Rendered",final_file_url:"https://media.example/video.mp4",publish_method:"Automated",do_not_publish:false,auto_publish_enabled:true,review_status:"Approved",output_status:"Approved for Publishing",publish_status:"Ready to Schedule",scheduled_post_date:slot,studio_scheduled_at:slot,youtube_scheduled_publish_at:slot,output_caption:"approved caption",error_messages:{SM_Factory_Supabase_Approval_Receipt:approval}};
  const record={id:output,fields:{Platform:row.platform,Platform_Output_Type:row.platform_output_type,Content_Profile:[profile],Output_Status:row.output_status,Review_Status:row.review_status,Publish_Status:row.publish_status,Auto_Publish_Enabled:true,Do_Not_Publish:false,Scheduled_Post_Date:slot,Studio_Scheduled_At:slot,Final_File_URL:row.final_file_url,Output_Caption:row.output_caption,...row.error_messages}};
  return {row,record,profileId:profile,profileTimeZone:"America/Chicago"};
}
const context={nowMs,timeZone:"America/Chicago",horizonDays:30,laneOccupiedMs:[],platformOccupiedMs:[],occupancyComplete:true};
test("exact original approved missed video plans future MAE without changing original receipt",()=>{
  const entry=fixture(),before=structuredClone(entry);
  const plan=planOutageUnattemptedMaeReschedule(entry,context);
  assert.equal(plan.ok,true,plan.reason);
  assert.ok(Date.parse(plan.scheduled_for)>nowMs);
  assert.deepEqual(entry,before);
  const pending=overdueMaeSchedulePatch(entry.row,plan,"pending_commit",nowMs,OUTAGE_MAE_RECEIPT);
  assert.equal(pending.error_messages[OUTAGE_MAE_RECEIPT].state,"pending_commit");
  assert.deepEqual(pending.error_messages.SM_Factory_Supabase_Approval_Receipt,before.row.error_messages.SM_Factory_Supabase_Approval_Receipt);
  assert.equal(pending.youtube_scheduled_publish_at,plan.scheduled_for);
  const futureRecord={id:output,fields:{...entry.record.fields,Scheduled_Post_Date:plan.scheduled_for,Studio_Scheduled_At:plan.scheduled_for,[OUTAGE_MAE_RECEIPT]:pending.error_messages[OUTAGE_MAE_RECEIPT]}};
  assert.equal(assessFreshSupabasePublish(futureRecord,{nowMs:Date.parse(plan.scheduled_for)}).reason,"outage_mae_commit_unverified");
  futureRecord.fields[OUTAGE_MAE_RECEIPT].state="committed";
  assert.equal(assessFreshSupabasePublish(futureRecord,{nowMs:Date.parse(plan.scheduled_for)}).eligible,true);
  futureRecord.fields.Studio_Scheduled_At=slot;
  assert.equal(assessFreshSupabasePublish(futureRecord,{nowMs:Date.parse(plan.scheduled_for)}).reason,"outage_mae_commit_unverified");
});
test("reject held, attempted, mismatched, stale and incomplete candidates",()=>{
  const mutations=[
    e=>e.row.do_not_publish=true,e=>e.row.auto_publish_enabled=false,e=>e.row.render_status="Blocked",
    e=>e.row.studio_scheduled_at="2026-11-28T03:01:00Z",e=>e.row.final_file_url="",
    e=>e.row.error_messages.Publish_Locked_At="2026-11-26T09:00:00Z",
    e=>e.row.error_messages.Studio_Publish_Dispatch_Count=1,
    e=>e.row.error_messages.SM_Factory_Supabase_Approval_Receipt.actor_provenance="legacy_batch_actor_not_captured",
    e=>e.row.error_messages.SM_Factory_Supabase_Approval_Receipt.profile_record_id="recDDDDDDDDDDDDDD",
    e=>e.row.error_messages.SM_Factory_Supabase_Approval_Receipt.scheduled_for="2026-11-27T04:01:00Z",
    e=>e.row.error_messages.Studio_Render_Review_Hold_Active=true,
    e=>e.row.error_messages[OUTAGE_MAE_RECEIPT]={state:"pending_commit"},
    e=>e.row.platform_output_type="YouTube Photo",e=>e.record.fields.Platform_Post_ID="123456789",
    e=>e.row.published_at="2026-11-27T03:01:00Z"
  ];
  for(const mutate of mutations){const e=fixture();mutate(e);assert.equal(outageUnattemptedEvidence(e,nowMs).ok,false);}
  assert.equal(planOutageUnattemptedMaeReschedule(fixture(),{...context,occupancyComplete:false}).ok,false);
});


test("full observed JSON compare-and-swap size is checked before any reservation",()=>{
  const row=fixture().row;
  assert.equal(outageMaeSelectorPreflight(row).ok,true);
  row.error_messages.Large_Metadata="x".repeat(17000);
  assert.deepEqual(outageMaeSelectorPreflight(row),{ok:false,reason:"exact_bag_requires_body_cas"});
  assert.equal(outageMaeSelectorPreflight({...row,id:null}).reason,"exact_selector_unverified");
});
test("transaction failure projection never prints raw URL, SQL, tokens or metadata",()=>{
  assert.deepEqual(outageMaeSafeFailure({message:"overdue_mae_exact_selector_too_large",schedule_reservation_phase:"write"}),{phase:"write",reason:"overdue_mae_exact_selector_too_large"});
  assert.deepEqual(outageMaeSafeFailure({message:"private SQL or URL",schedule_reservation_phase:"reserve",code:"schedule_reservation_lane_busy"}),{phase:"reserve",reason:"schedule_reservation_lane_busy"});
  assert.deepEqual(outageMaeSafeFailure({message:"secret token",schedule_reservation_phase:"private data",code:"private"}),{phase:"unknown",reason:"transaction_requires_reconciliation"});
});

function completeBodyRow(){
  return {...fixture().row,test_run_id:null,published_at:null,platform_post_url:null,
    platform_publish_response:null,publish_next_retry_at:null,asset_set_revision:null,
    publish_asset_url:null,publish_hold_reason:null,publish_hold_released_at:null,publish_hold_set_at:null};
}
test("large exact metadata uses bounded POST body, preserves identity and both full JSON bags",async()=>{
  const row=completeBodyRow();
  row.error_messages.Large_Metadata="x".repeat(19000);
  const plan=planOutageUnattemptedMaeReschedule({...fixture(),row},context);
  assert.equal(plan.ok,true,plan.reason);
  const patch=overdueMaeSchedulePatch(row,plan,"pending_commit",nowMs,OUTAGE_MAE_RECEIPT);
  assert.equal(outageMaeSelectorPreflight(row,{bodyCas:true}).ok,true);
  const calls=[];
  const rest=async(query,opts)=>{calls.push({query,...opts});return [{id:row.id}];};
  const controller=new AbortController();
  assert.deepEqual(await writeExactMaeSchedule(rest,row,patch,{bodyCas:true,signal:controller.signal}),[{id:row.id}]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].query,"rpc/studio_3159_outage_mae_body_cas");
  assert.equal(calls[0].method,"POST");
  assert.equal(calls[0].signal,controller.signal);
  assert.deepEqual(calls[0].body.p_expected.error_messages,row.error_messages);
  assert.deepEqual(calls[0].body.p_expected.platform_publish_response,row.platform_publish_response);
  assert.deepEqual(calls[0].body.p_patch,patch);
  assert.equal(Object.keys(calls[0].body.p_expected).length,30);
  assert.equal(calls[0].body.p_expected.publish_hold_reason,null);
  assert.deepEqual(calls[0].body.p_patch.error_messages.SM_Factory_Supabase_Approval_Receipt,row.error_messages.SM_Factory_Supabase_Approval_Receipt);
  const pending={...row,...patch};
  await writeExactMaeSchedule(rest,pending,overdueMaeSchedulePatch(pending,plan,"committed",nowMs+1,OUTAGE_MAE_RECEIPT),{bodyCas:true});
  assert.equal(calls[1].query,calls[0].query);
  assert.equal(calls[1].body.p_expected.error_messages[OUTAGE_MAE_RECEIPT].state,"pending_commit");
  assert.equal(calls[1].body.p_patch.error_messages[OUTAGE_MAE_RECEIPT].state,"committed");
});
test("body CAS rejects incomplete projections and over-budget payloads before claiming; no fallback on ambiguous RPC",async()=>{
  const row=completeBodyRow(),plan=planOutageUnattemptedMaeReschedule(fixture(),context);
  row.error_messages.Large_Metadata="x".repeat(19000);
  const patch=overdueMaeSchedulePatch(row,plan,"pending_commit",nowMs,OUTAGE_MAE_RECEIPT);
  const incomplete={...row};delete incomplete.publish_hold_reason;
  assert.throws(()=>outageMaeBodyCasRequest(incomplete,patch),/incomplete_projection/);
  assert.equal(outageMaeSelectorPreflight(incomplete,{bodyCas:true}).ok,false);
  let calls=0;
  await assert.rejects(writeExactMaeSchedule(async()=>{calls++;throw Error("ambiguous transport");},row,patch,{bodyCas:true}),/body_cas_unconfirmed/);
  assert.equal(calls,1);
  await assert.rejects(writeExactMaeSchedule(async()=>{calls++;},row,patch,{bodyCas:false}),/exact_selector_too_large/);
  assert.equal(calls,1);
  row.error_messages.Large_Metadata="x".repeat(150000);
  assert.equal(outageMaeSelectorPreflight(row,{bodyCas:true}).reason,"body_cas_payload_too_large");
});
test("small selectors retain existing PATCH and no new dependency",async()=>{
  const row=completeBodyRow(),plan=planOutageUnattemptedMaeReschedule(fixture(),context);
  const patch=overdueMaeSchedulePatch(row,plan,"pending_commit",nowMs,OUTAGE_MAE_RECEIPT);
  let called=0;
  await writeExactMaeSchedule(async(query,opts)=>{called++;assert.ok(query.startsWith("platform_outputs?"));assert.equal(opts.method,"PATCH");assert.deepEqual(opts.body,patch);return [];},row,patch,{bodyCas:true});
  assert.equal(called,1);
});

const freeLane={ok:true,schema:"studio.schedule-reservation-lane.1",lane:null,lock:null,quarantine:null,generation:3,recent_reservations:[]};
test("read-only lane admission distinguishes quarantine, busy and exact committed without releasing ownership",()=>{
  const entry=fixture();
  assert.equal(outageMaeLaneObservation(entry,freeLane).reason,"reservation_lane_available");
  const quarantined={...freeLane,quarantine:{reason:"private raw diagnostic"},lock:{state:"Recovery Required",owner_operation_id:"other"}};
  assert.equal(outageMaeLaneObservation(entry,quarantined).reason,"reservation_lane_quarantined");
  assert.equal(JSON.stringify(outageMaeLaneObservation(entry,quarantined)).includes("private raw"),false);
  assert.equal(outageMaeLaneObservation(entry,{...freeLane,lock:{state:"Verifying",lease_expired:true}}).reason,"reservation_lane_quarantined");
  assert.equal(outageMaeLaneObservation(entry,{...freeLane,lock:{state:"Acquired",owner_operation_id:"other",lease_expired:false}}).reason,"reservation_lane_busy");
  const reservation_id=output+"::outage-mae-3159:"+output+":"+slot;
  assert.equal(outageMaeLaneObservation(entry,{...freeLane,recent_reservations:[{reservation_id}]}).reason,"exact_reservation_already_committed");
  assert.equal(outageMaeLaneObservation(entry,{...freeLane,lane:{content_profile_id:"other",platform:"youtube"}}).reason,"reservation_lane_identity_mismatch");
  assert.equal(outageMaeLaneObservation(entry,{ok:true,bypass:true}).reason,"reservation_status_unavailable");
});
test("cron reports every candidate and bypasses only non-admitted candidates before claiming one free lane",async()=>{
  function candidate(n,plat){
    const e=fixture(),id="rec"+String(n).padStart(14,"0"),row=e.row;
    Object.assign(row,{airtable_record_id:id,output_number:n,platform:plat,platform_output_type:plat==="YouTube"?"YouTube Short":"Facebook Reel",youtube_scheduled_publish_at:plat==="YouTube"?slot:null});
    Object.assign(row.error_messages.SM_Factory_Supabase_Approval_Receipt,{output_record_id:id,output_number:n});
    e.record.id=id;Object.assign(e.record.fields,{Platform:plat,Platform_Output_Type:row.platform_output_type});
    return e;
  }
  const a=candidate(1,"YouTube"),b=candidate(2,"Facebook"),c=candidate(3,"Facebook"),d=candidate(4,"Facebook");
  delete d.row.error_messages.SM_Factory_Supabase_Approval_Receipt.actor_provenance;
  const entries=new Map([a,b,c,d].map(e=>[e.record.id,e]));
  const objects=new Map(),writes=[],attempts=[],laneReads=[];
  const bucket={get:async key=>objects.has(key)?{text:async()=>objects.get(key)}:null,
    put:async(key,value)=>{if(objects.has(key))return null;objects.set(key,value);writes.push(key);return {};}};
  const result=await runOutageMaeRebookCron({STUDIO_MEDIA:bucket},{
    horizonDays:30,now:()=>nowMs,sourceOk:()=>true,
    rest:async()=>[...entries.keys()].map(airtable_record_id=>({airtable_record_id})),
    read:async()=>entries,laneEnabled:()=>true,readLane:async({platform})=>{
      laneReads.push(platform);return platform==="YouTube"?{...freeLane,quarantine:{reason:"private"}}:freeLane;
    },recover:async id=>{attempts.push(id);return {rescheduled:true,scheduled_for:"2026-11-29T14:00:00Z"};}
  });
  assert.equal(result.status,"rescheduled");
  assert.deepEqual(attempts,[b.record.id]);
  assert.equal(writes.length,2);
  assert.equal(writes.some(k=>k.includes(a.record.id)),false);
  assert.deepEqual(laneReads,["YouTube","Facebook"]);
  assert.deepEqual(result.candidate_diagnostics.map(({output,reason})=>[output,reason]),[
    [1,"reservation_lane_quarantined"],[2,"selected_for_atomic_recovery"],[3,"eligible_next_tick"],[4,"original_authenticated_factory_approval_required"]
  ]);
});
test("existing hourly marker and initial provider fence are not cleared or replayed",async()=>{
  const e=fixture(),id=e.record.id,hour=Math.floor(nowMs/3600000);
  for(const [key,reason] of [
    ["studio/state/3159-outage-mae/v1/checked/"+id+"/"+hour+".json","checked_this_hour"],
    ["studio/state/initial-publish-fence/v1/"+id+".json","prior_fenced_dispatch_requires_provider_reconciliation"]
  ]){
    let writes=0,attempts=0;
    const result=await runOutageMaeRebookCron({STUDIO_MEDIA:{get:async k=>k===key?{}:null,put:async()=>{writes++;return {};}}},{
      horizonDays:30,now:()=>nowMs,sourceOk:()=>true,rest:async()=>[{airtable_record_id:id}],
      read:async()=>new Map([[id,e]]),laneEnabled:()=>true,readLane:async()=>freeLane,recover:async()=>{attempts++;return {};}
    });
    assert.equal(result.status,"no_eligible_missed_video");
    assert.equal(result.candidate_diagnostics[0].reason,reason);
    assert.equal(writes,0);assert.equal(attempts,0);
  }
});

function quarantineFixture(){
  const e=fixture();e.row.content_item_airtable_id="recDDDDDDDDDDDDDD";
  const op="outage-mae-3159:"+output+":"+slot,rid=output+"::"+op;
  const lock={state:"Recovery Required",reservation_id:rid,fencing_generation:14,platform_output_record_id:output,owner_operation_id:op,lease_expired:true,external_commit_possible:true};
  const active={...lock,content_profile_id:profile,platform:"youtube",output_type:"YouTube Short",content_item_id:e.row.content_item_airtable_id,action:"move",committed:false,previous_iso:slot,selected_iso:"2026-11-29T14:00:00Z",commit_started_timestamp:"2026-11-29T00:30:00Z"};
  return {e,status:{...freeLane,lane:{content_profile_id:profile,platform:"youtube"},generation:14,lock,active_reservation:active,quarantine:{reservation_id:rid,fencing_generation:14}}};
}
test("only exact unchanged settled outage reservation can be probed, never other output or generation",()=>{
  const {e,status}=quarantineFixture();
  const probe=outageMaeNotCommittedProbe(e,status,nowMs);
  assert.equal(probe.ok,true);
  assert.equal(probe.args.expected_fencing_generation,14);
  assert.equal(probe.args.observation,"not_committed");
  for(const mutate of [
    x=>x.lock.platform_output_record_id="other",x=>x.active_reservation.fencing_generation=13,
    x=>x.active_reservation.previous_iso="2026-11-27T04:00:00Z",x=>x.active_reservation.commit_started_timestamp=new Date(nowMs-1000).toISOString(),
    x=>x.lock.lease_expired=false,x=>x.lock.owner_operation_id="other-recovery",x=>x.active_reservation.committed=true
  ]){const copy=structuredClone(status);mutate(copy);assert.equal(outageMaeNotCommittedProbe(e,copy,nowMs).ok,false);}
  e.row.error_messages[OUTAGE_MAE_RECEIPT]={state:"pending_commit"};
  assert.equal(outageMaeNotCommittedProbe(e,status,nowMs).ok,false);
});
test("reconciliation only probes existing durable authority; preserves initial publication fence and never schedules",async()=>{
  const {e,status}=quarantineFixture();
  let calls=0;
  const deps={read:async()=>e,readLane:async()=>status,claim:async()=>true,release:async()=>{},lock:async fn=>fn(),
    fenceExists:async()=>false,reconcile:async args=>{calls++;assert.equal(args.expected_reservation_id,status.lock.reservation_id);throw Object.assign(Error("still settling"),{code:"recovery_still_ambiguous"});}};
  const result=await reconcileOutageMaeQuarantine({STUDIO_MEDIA:{}},output,{now:()=>nowMs},deps);
  assert.equal(result.status,"reconciliation_probe_recorded");assert.equal(calls,1);
  const blocked=await reconcileOutageMaeQuarantine({STUDIO_MEDIA:{}},output,{now:()=>nowMs},{...deps,fenceExists:async()=>true});
  assert.equal(blocked.reason,"prior_fenced_dispatch_requires_provider_reconciliation");assert.equal(calls,1);
});
test("cron selects exact quarantine observation without hourly marker or schedule replay",async()=>{
  const {e,status}=quarantineFixture(),objects=new Map(),writes=[];
  let probes=0,schedules=0;
  const bucket={get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);writes.push(k);return {};}};
  const result=await runOutageMaeRebookCron({STUDIO_MEDIA:bucket},{
    horizonDays:30,now:()=>nowMs,sourceOk:()=>true,rest:async()=>[{airtable_record_id:output}],read:async()=>new Map([[output,e]]),
    laneEnabled:()=>true,readLane:async()=>status,recover:async()=>{schedules++;return {};},
    reconcileQuarantine:async id=>{assert.equal(id,output);probes++;return {status:"reconciliation_probe_recorded"};}
  });
  assert.equal(result.status,"reconciliation_probe_recorded");assert.equal(probes,1);assert.equal(schedules,0);
  assert.equal(writes.length,1);assert.equal(writes[0].includes("/tick/"),true);
});

test("two distinct MAE lanes commit serially under a single immutable tick; never retry",async()=>{
  for(const scenario of ["success","first_ambiguous","first_deferred","first_safe_deferral","circuit_open","rollback","tick_expired","same_lane","second_changed","second_quarantined","second_ambiguous"]){
    const a=fixture(),b=fixture(),c=fixture();
    for(const [e,n,platform] of [[a,1,"YouTube"],[b,2,scenario==="same_lane"?"YouTube":"Facebook"],[c,3,"YouTube"]]){
      const id="rec"+String(n).padStart(14,"0"),r=e.row;
      Object.assign(r,{id:"uuid"+n,airtable_record_id:id,output_number:n,platform,platform_output_type:platform==="YouTube"?"YouTube Short":"Facebook Reel",youtube_scheduled_publish_at:platform==="YouTube"?slot:null});
      Object.assign(r.error_messages.SM_Factory_Supabase_Approval_Receipt,{output_record_id:id,output_number:n});
      Object.assign(e.record.fields,{Platform:platform,Platform_Output_Type:r.platform_output_type});e.record.id=id;
    }
    const entries=new Map([a,b,c].map(e=>[e.record.id,e]));
    const objects=new Map(),attempts=[],writes=[];
    const env={STUDIO_MEDIA:{get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);writes.push(k);return {};}}};
    if(scenario==="rollback")env.STUDIO_3159_MAE_SINGLE_TRANSACTION="true";
    let clock=nowMs,active=0;
    const deps={horizonDays:30,now:()=>clock,sourceOk:()=>true,healthy:()=>scenario!=="circuit_open",
      rest:async()=>[...entries.keys()].map(airtable_record_id=>({airtable_record_id})),
      read:async ids=>{if(ids.length===1&&ids[0]===b.record.id&&scenario==="second_changed")return new Map([[b.record.id,{...b,row:{...b.row,updated_at:"changed"}}]]);return entries;},
      laneEnabled:()=>true,readLane:async({platform})=>platform==="Facebook"&&attempts.length&&scenario==="second_quarantined"?{...freeLane,quarantine:{}}:freeLane,
      recover:async id=>{
        assert.equal(active,0);active++;attempts.push(id);
        try{
          await Promise.resolve();
          if(scenario==="first_ambiguous"||scenario==="second_ambiguous"&&id===b.record.id)throw Error("ambiguous");
          if(scenario==="first_deferred")return {skipped:"busy"};
          if(scenario==="first_safe_deferral"&&id===a.record.id)return {skipped:"overdue_mae_factory_profile_busy"};
          if(scenario==="tick_expired")clock+=300000;
          return {rescheduled:true,scheduled_for:"2026-11-29T14:00:00Z"};
        }finally{active--;}
      }};
    const result=await runOutageMaeRebookCron(env,deps);
    const both=["success","second_ambiguous","first_safe_deferral"].includes(scenario);
    assert.deepEqual(attempts,both?[a.record.id,b.record.id]:[a.record.id],scenario);
    assert.equal(writes.filter(k=>k.includes("/tick/")).length,1,scenario);
    assert.equal(writes.length,both?3:2,scenario);
    if(both)assert.equal(result.additional_attempt.status,scenario==="second_ambiguous"?"transaction_unconfirmed_no_replay":"rescheduled");
    clock=nowMs;
    await runOutageMaeRebookCron(env,deps);
    assert.equal(attempts.length,both?2:1,scenario);
  }
});


test("#3096 recognizes exact pre-provenance original approvals without inventing an actor",()=>{
  const e=fixture(),a=e.row.error_messages.SM_Factory_Supabase_Approval_Receipt;
  delete a.actor_provenance;delete a.approval_actor_record_id;
  a.approved_at="2026-11-22T21:11:12.093Z";a.request_id="11111111-2222-3333-4444-555555555555";
  e.record.fields.SM_Factory_Supabase_Approval_Receipt=a;
  assert.equal(outageUnattemptedEvidence(e,nowMs).ok,true);
  assert.equal(outageMaeBodyCasSupported(e.row),false,"legacy never enters modern-only RPC");
  const plan=planOutageUnattemptedMaeReschedule(e,context);
  assert.equal(plan.ok,true,plan.reason);
  for(const mutate of [
    x=>x.row.error_messages.SM_Factory_Supabase_Approval_Receipt.approved_at="2026-11-23T00:00:00Z",
    x=>x.row.error_messages.SM_Factory_Supabase_Approval_Receipt.request_id="unknown",
    x=>x.row.error_messages.SM_Factory_Supabase_Approval_Receipt.approval_actor_record_id="recCCCCCCCCCCCCCC",
    x=>x.row.publish_hold_released_at="2026-11-22T01:00:00Z",
    x=>x.row.error_messages.Studio_Publish_Dispatch_Note="ambiguous prior dispatch",
    x=>x.row.platform_publish_response_text='{"id":"prior"}'
  ]){const copy=structuredClone(e);mutate(copy);assert.equal(outageUnattemptedEvidence(copy,nowMs).ok,false);}
});

test("#3096 recognizes missed original Story slots with canonical media, no prior operations",()=>{
  for(const platform of ["Facebook","Instagram"]){
    const e=fixture(),type=platform+" Story";
    Object.assign(e.row,{platform,platform_output_type:type,youtube_scheduled_publish_at:null,publish_asset_url:"https://media.chicagoshining.com/test.mp4"});
    Object.assign(e.record.fields,{Platform:platform,Platform_Output_Type:type,Publish_Asset_URL:e.row.publish_asset_url});
    assert.equal(outageUnattemptedEvidence(e,nowMs).ok,true);
    assert.equal(outageMaeBodyCasSupported(e.row),false);
    assert.equal(planOutageUnattemptedMaeReschedule(e,context).ok,true);
    for(const key of ["IG_Story_Locked_By","IG_Story_Locked_At","Studio_Publish_Dispatch_Note"]){
      const copy=structuredClone(e);copy.row.error_messages[key]="prior";
      assert.equal(outageUnattemptedEvidence(copy,nowMs).ok,false,key);
    }
    if(platform==="Facebook"){
      e.row.publish_asset_url="https://other.example/test.mp4";
      assert.equal(outageUnattemptedEvidence(e,nowMs).reason,"facebook_story_public_preview_required");
    }
  }
});

test("#3096 batch budget up to eight serial distinct lanes, no replay and stop on ambiguity",async()=>{
  for(const scenario of ["all","rollback","ambiguous","safe_deferral","second_changed","isolation_disabled","unknown_deferral"]){
    const entries=new Map();
    for(let n=1;n<=9;n++){
      const e=fixture(),id="rec"+String(n).padStart(14,"0"),p="rec"+String(n+100).padStart(14,"0");
      Object.assign(e.row,{id:"uuid"+n,airtable_record_id:id,output_number:n,content_profile_id:"profile"+n});
      Object.assign(e.row.error_messages.SM_Factory_Supabase_Approval_Receipt,{output_record_id:id,output_number:n,profile_record_id:p});
      e.record.id=id;e.record.fields.Content_Profile=[p];e.profileId=p;
      entries.set(id,e);
    }
    const objects=new Map(),attempts=[];
    const env={STUDIO_MEDIA:{get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}}};
    if(scenario==="rollback")env.STUDIO_3096_MAE_BATCH_DISABLED="true";
    if(scenario==="isolation_disabled")env.STUDIO_3096_MAE_LANE_ISOLATION_DISABLED="true";
    let active=0;
    const deps={horizonDays:30,now:()=>nowMs,sourceOk:()=>true,healthy:()=>true,
      rest:async()=>[...entries.keys()].map(airtable_record_id=>({airtable_record_id})),
      read:async ids=>new Map(ids.map(id=>[id,scenario==="second_changed"&&ids.length===1&&attempts.length===1&&id==="rec00000000000002"?{...entries.get(id),row:{...entries.get(id).row,updated_at:"changed"}}:entries.get(id)])),laneEnabled:()=>true,readLane:async()=>freeLane,
      recover:async id=>{assert.equal(active,0);active++;attempts.push(id);try{
        if(scenario==="ambiguous"&&attempts.length===3)throw Error("ambiguous");
        if(attempts.length===1&&["safe_deferral","isolation_disabled"].includes(scenario))return {skipped:"overdue_mae_factory_profile_busy"};
        if(attempts.length===1&&scenario==="unknown_deferral")return {skipped:"unknown"};
        return {rescheduled:true,scheduled_for:"2026-11-29T14:00:00Z"};
      }finally{active--;}}};
    const result=await runOutageMaeRebookCron(env,deps);
    const expected={all:8,rollback:2,ambiguous:3,safe_deferral:8,second_changed:7,isolation_disabled:1,unknown_deferral:1}[scenario];
    const committed={all:8,rollback:2,ambiguous:2,safe_deferral:7,second_changed:7,isolation_disabled:0,unknown_deferral:0}[scenario];
    assert.equal(attempts.length,expected,scenario);
    assert.equal(result.committed_count,committed,scenario);
    if(scenario==="second_changed")assert.deepEqual(result.batch_preflight_deferrals,[{output:2,reason:"candidate_revalidation_blocked"}]);
    if(scenario==="safe_deferral")assert.equal(result.batch_attempts[0].status,"deferred");
    assert.equal([...objects.keys()].filter(k=>k.includes("/tick/")).length,1);
    await runOutageMaeRebookCron(env,deps);
    assert.equal(attempts.length,expected,"no same tick replay");
  }
});

function archivedFixture(){
  const e=fixture(),r=e.row,f=e.record.fields;
  const dispatch="2026-10-19T10:00:02.000Z",approval="2026-10-19T10:00:00.000Z",held="2026-11-24T20:00:00.000Z";
  Object.assign(r,{platform:"Instagram",platform_output_type:"Instagram Reel",content_item_airtable_id:"recDDDDDDDDDDDDDD",
    studio_scheduled_at:null,youtube_scheduled_publish_at:null,studio_preview_url:"https://media.chicagoshining.com/studio/previews/"+output+"/current.mp4",
    publish_asset_url:null,asset_set_revision:null});
  const proof={version:"issue-3096-archive-hold-v1",output_record_id:output,output_number:r.output_number,profile_record_id:profile,platform:r.platform,output_type:r.platform_output_type,content_item_id:r.content_item_airtable_id,
    archive_evidence_commit:"0".repeat(40),live_fence_media_run:"46234720974",owner_audit_run:"46234720975",initial_fence_observation:"not_found",owner_verified:true,cdn_mp4_header_and_size_verified:true,media_bytes:1000,
    media_url:r.studio_preview_url,final_file_url:r.final_file_url,asset_revision:null,approved_caption:r.output_caption,
    archived_dispatch_note:"held until "+held,original_held_until:held,archived_last_scheduled_at:slot,canonical_missed_slot:slot,
    dispatch_at:dispatch,approved_at:approval};
  r.error_messages={Review_Decision_At:approval,Studio_Publish_Dispatch_Count:1,Studio_Publish_Dispatch_At:dispatch,
    Studio_Early_Hold_Recovery_Proof:"issue-2340-scheduled-hold-v1",Studio_Early_Hold_Original_Dispatch_At:dispatch,
    Studio_Early_Hold_Original_Scheduled_At:slot,[ARCHIVED_HOLD_EVIDENCE]:proof};
  delete f.SM_Factory_Supabase_Approval_Receipt;
  Object.assign(f,{Platform:r.platform,Platform_Output_Type:r.platform_output_type,Studio_Scheduled_At:null,
    Studio_Preview_URL:r.studio_preview_url,...r.error_messages});
  return e;
}
test("#3096 archival held-until and archived last schedule are independent positive evidence",()=>{
  const e=archivedFixture();
  assert.equal(archivedHoldMaeEvidence(e,nowMs).ok,true);
  for(const mutate of [
    x=>x.row.error_messages[ARCHIVED_HOLD_EVIDENCE].owner_verified=false,
    x=>x.row.error_messages[ARCHIVED_HOLD_EVIDENCE].initial_fence_observation="present",
    x=>x.row.error_messages[ARCHIVED_HOLD_EVIDENCE].archived_last_scheduled_at="2026-11-26T03:01:00Z",
    x=>x.row.error_messages[ARCHIVED_HOLD_EVIDENCE].archived_dispatch_note="",
    x=>x.row.error_messages[ARCHIVED_HOLD_EVIDENCE].approved_caption="changed",
    x=>x.row.error_messages[ARCHIVED_HOLD_EVIDENCE].media_url="https://other.example/video.mp4",
    x=>x.row.studio_scheduled_at="2026-11-26T03:01:00Z",
    x=>x.row.error_messages.Studio_Publish_Dispatch_Count=2,
    x=>x.row.error_messages.Publish_Locked_By="prior",
    x=>x.row.platform_publish_response_text='{"id":"prior"}',
    x=>x.record.fields.Publish_Attempt_Count=1,
    x=>x.record.fields.SM_FB_Original_Photo_Stories_20261122={verified_page_story_ids:["1_2"]},
    x=>x.row.publish_hold_set_at="2026-11-22T03:01:00Z",
    x=>x.row.publish_status="Publishing",
    x=>x.row.output_caption="changed",
    x=>x.row.error_messages.Studio_Overdue_MAE_Recovery_Receipt={state:"pending_commit"},
  ]){const copy=structuredClone(e);mutate(copy);assert.equal(archivedHoldMaeEvidence(copy,nowMs).ok,false);}
});
test("#3096 historical and modern candidates use same immutable tick and existing atomic operation",async()=>{
  const e=archivedFixture(),id=e.record.id,objects=new Map(),attempts=[];
  const result=await runOutageMaeRebookCron({STUDIO_MEDIA:{get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}}},{
    horizonDays:30,now:()=>nowMs,sourceOk:()=>true,
    rest:async q=>q.includes(ARCHIVED_HOLD_EVIDENCE)?[{airtable_record_id:id}]:[],
    read:async()=>new Map([[id,e]]),laneEnabled:()=>true,readLane:async()=>freeLane,
    recover:async (rid,opts)=>{attempts.push({rid,outage:opts.outageUnattempted});return {rescheduled:true,scheduled_for:"2026-11-29T14:00:00Z"};}
  });
  assert.equal(result.status,"rescheduled");
  assert.deepEqual(attempts,[{rid:id,outage:false}]);
  assert.equal([...objects.keys()].filter(k=>k.includes("/tick/")).length,1);
});


test("#3096 slow discovery does not consume the serial transaction budget",async()=>{
  const a=fixture(),b=fixture(),objects=new Map(),attempts=[];
  const id="rec00000000000002",profileId="rec00000000000022";
  Object.assign(b.row,{id:"uuid2",airtable_record_id:id,output_number:2,content_profile_id:"profile2"});
  Object.assign(b.row.error_messages.SM_Factory_Supabase_Approval_Receipt,{output_record_id:id,output_number:2,profile_record_id:profileId});
  b.record.id=id;b.record.fields.Content_Profile=[profileId];b.profileId=profileId;
  const entries=new Map([[a.record.id,a],[id,b]]);
  let clock=nowMs,reads=0;
  const env={STUDIO_MEDIA:{get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}}};
  const result=await runOutageMaeRebookCron(env,{
    horizonDays:30,now:()=>clock,sourceOk:()=>true,healthy:()=>true,
    rest:async q=>q.includes(ARCHIVED_HOLD_EVIDENCE)?[]:[...entries.keys()].map(airtable_record_id=>({airtable_record_id})),
    read:async ids=>{if(++reads===1)clock+=31000;return new Map(ids.map(id=>[id,entries.get(id)]));},
    laneEnabled:()=>true,readLane:async()=>freeLane,
    recover:async id=>{attempts.push(id);return {rescheduled:true,scheduled_for:"2026-11-29T14:00:00Z"};}
  });
  assert.equal(result.discovery_ms,31000);
  assert.equal(result.committed_count,2);
  assert.equal(attempts.length,2);
  assert.equal([...objects.keys()].filter(k=>k.includes("/tick/")).length,1);
});

test("#3096 archived Facebook Reel local readiness is not a remote operation",()=>{
  const e=archivedFixture(),r=e.row,f=e.record.fields,proof=r.error_messages[ARCHIVED_HOLD_EVIDENCE];
  Object.assign(r,{platform:"Facebook",platform_output_type:"Facebook Reel",publish_asset_url:r.studio_preview_url});
  Object.assign(proof,{platform:r.platform,output_type:r.platform_output_type,reel_media_reference_restored:true});
  Object.assign(r.error_messages,{FB_Slideshow_Status:"Video Ready",FB_Slideshow_Public_URL:r.publish_asset_url});
  Object.assign(f,{Platform:r.platform,Platform_Output_Type:r.platform_output_type,Publish_Asset_URL:r.publish_asset_url,...r.error_messages});
  assert.equal(archivedHoldMaeEvidence(e,nowMs).ok,true);
  const plan=planAuditedEarlyHoldMaeReschedule(e.record,context);
  assert.equal(plan.ok,true,plan.reason);
  assert.equal(assessFreshSupabasePublish(e.record,{nowMs}).eligible,false,"old slot never publishes");
  for(const mutate of [
    x=>x.fields.Publish_Asset_URL="https://other.example/video.mp4",
    x=>x.fields.FB_Slideshow_Public_URL="https://other.example/video.mp4",
    x=>x.fields.FB_Slideshow_Meta_Video_ID="123",
    x=>x.fields.FB_Slideshow_Attempt_Count=1,
    x=>x.fields.FB_Slideshow_Response_JSON={id:"123"},
    x=>x.fields[ARCHIVED_HOLD_EVIDENCE].reel_media_reference_restored=false,
    x=>x.fields.Output_Caption="changed",
    x=>x.fields.Final_File_URL="https://other.example/video.mp4",
    x=>x.fields[ARCHIVED_HOLD_EVIDENCE].owner_verified=false
  ]){const copy=structuredClone(e.record);mutate(copy);assert.equal(planAuditedEarlyHoldMaeReschedule(copy,context).ok,false);}
  const fresh=structuredClone(e.record);
  Object.assign(fresh.fields,{Scheduled_Post_Date:plan.scheduled_for,Studio_Scheduled_At:plan.scheduled_for,Studio_Overdue_MAE_Recovery_Receipt:{...plan.receipt,state:"pending_commit"}});
  assert.equal(assessFreshSupabasePublish(fresh,{nowMs:Date.parse(plan.scheduled_for)}).eligible,false);
  fresh.fields.Studio_Overdue_MAE_Recovery_Receipt.state="committed";
  assert.equal(assessFreshSupabasePublish(fresh,{nowMs:Date.parse(plan.scheduled_for)}).eligible,true);
  fresh.fields.Publish_Asset_URL="https://other.example/video.mp4";
  assert.equal(assessFreshSupabasePublish(fresh,{nowMs:Date.parse(plan.scheduled_for)}).eligible,false);
});


test("#3096 archive-only serial lane reuse preserves global tick, exact row and lane fences",async()=>{
  for(const scenario of ["success","rollback","disabled","changed","quarantined","ambiguous","expired","fenced","slow_archive","slow_rollback","slow_expired","slow_circuit"]){
    const entries=new Map(),objects=new Map(),attempts=[],reads=[];
    for(let n=1;n<=10;n++){
      const e=archivedFixture(),id="rec"+String(n).padStart(14,"0");
      Object.assign(e.row,{id:"uuid"+n,airtable_record_id:id,output_number:n});
      const proof=e.row.error_messages[ARCHIVED_HOLD_EVIDENCE];
      Object.assign(proof,{output_record_id:id,output_number:n});e.record.id=id;
      entries.set(id,e);
    }
    const ids=[...entries.keys()];let clock=nowMs,active=0;
    const env={STUDIO_MEDIA:{get:async k=>{if(scenario==="fenced"&&attempts.length&&k.startsWith("studio/state/initial-publish-fence/v1/"))return {};return objects.has(k)?{text:async()=>objects.get(k)}:null;},put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}}};
    if(scenario==="rollback")env.STUDIO_3096_MAE_BATCH_DISABLED="true";
    if(scenario==="disabled")env.STUDIO_3096_ARCHIVE_SERIAL_DRAIN_DISABLED="true";
    if(scenario==="slow_rollback")env.STUDIO_3096_ARCHIVE_EXTENDED_BUDGET_DISABLED="true";
    const deps={horizonDays:30,now:()=>clock,sourceOk:()=>true,healthy:()=>!(scenario==="slow_circuit"&&attempts.length>=3),
      rest:async q=>q.includes(ARCHIVED_HOLD_EVIDENCE)?ids.map(airtable_record_id=>({airtable_record_id})):[],
      read:async rs=>new Map(rs.map(id=>{const e=entries.get(id);return [id,scenario==="changed"&&rs.length===1&&attempts.length?{...e,row:{...e.row,updated_at:"changed"}}:e];})),
      laneEnabled:()=>true,readLane:async arg=>{reads.push(arg);return scenario==="quarantined"&&attempts.length?{...freeLane,quarantine:{}}:freeLane;},
      recover:async(id,opts)=>{assert.equal(active,0);assert.equal(opts.outageUnattempted,false);active++;attempts.push(id);try{
        if(scenario==="ambiguous"&&attempts.length===2)throw Error("ambiguous");
        if(scenario==="expired")clock+=300000;
        if(scenario.startsWith("slow_"))clock+=7000;
        if(scenario==="slow_expired"&&attempts.length===3)clock+=300000;
        return {rescheduled:true,scheduled_for:"2026-11-29T14:00:00Z"};
      }finally{active--;}}};
    const result=await runOutageMaeRebookCron(env,deps);
    const expected=["success","slow_archive"].includes(scenario)?8:scenario==="slow_rollback"?5:["slow_expired","slow_circuit"].includes(scenario)?3:scenario==="ambiguous"?2:1;
    assert.equal(attempts.length,expected,scenario);
    assert.equal(new Set(attempts).size,expected,scenario);
    assert.equal(result.committed_count,scenario==="ambiguous"?1:expected,scenario);
    assert.equal([...objects.keys()].filter(k=>k.includes("/tick/")).length,1);
    if(["success","slow_archive"].includes(scenario))assert.ok(reads.length>=8,"fresh lane read before every additional commit");
    if(scenario==="slow_archive"||scenario==="slow_rollback")assert.equal(result.execution_budget_ms,scenario==="slow_archive"?60000:30000);
    clock=nowMs;await runOutageMaeRebookCron(env,deps);
    assert.equal(attempts.length,expected,"no replay "+scenario);
  }
});

import { explicitStoryHoldMaeEvidence,EXPLICIT_STORY_HOLD_EVIDENCE } from "./explicit-story-hold-mae.mjs";
function explicitStoryFixture(){
  const e=archivedFixture(),r=e.row,f=e.record.fields;
  const rid="recQcGkNe7lhiAyzo",prof="recpNlNn6U6eq0M9r",item="recwBsoIvUJE1E3kZ";
  const proof=r.error_messages[ARCHIVED_HOLD_EVIDENCE],media="https://media.chicagoshining.com/studio/previews/"+rid+"/current.mp4";
  Object.assign(r,{airtable_record_id:rid,output_number:1953,content_item_airtable_id:item,platform:"Facebook",platform_output_type:"Facebook Story",publish_asset_url:media,studio_preview_url:media});
  e.record.id=rid;e.profileId=prof;e.profileUuid="profile";
  delete r.error_messages[ARCHIVED_HOLD_EVIDENCE];delete f[ARCHIVED_HOLD_EVIDENCE];
  const note="held until "+slot;
  r.error_messages.Studio_Publish_Dispatch_Note=note;
  r.error_messages[EXPLICIT_STORY_HOLD_EVIDENCE]={version:"issue-3096-explicit-story-hold-v1",output_number:1953,output_record_id:rid,profile_record_id:prof,content_item_id:item,platform:r.platform,output_type:r.platform_output_type,owner_audit_run:"46235526943",owner_verified:true,live_fence_media_run:"46270000001",initial_fence_observation:"not_found",cdn_mp4_header_and_size_verified:true,media_bytes:100000,media_url:media,final_file_url:r.final_file_url,asset_revision:null,approved_caption:r.output_caption,original_hold_note:note,original_slot:slot,dispatch_at:proof.dispatch_at,approved_at:proof.approved_at};
  Object.assign(f,{Platform:r.platform,Platform_Output_Type:r.platform_output_type,Content_Profile:[prof],Publish_Asset_URL:media,Studio_Preview_URL:media,...r.error_messages});
  return e;
}
test("#3096 exact explicit Story hold, never inferred archive provenance",()=>{
  assert.equal(explicitStoryHoldMaeEvidence(explicitStoryFixture(),nowMs).ok,true);
  // FB Story fixture: owning remotes block; cross-platform IG_Story_* leftovers do not (#4038).
  for(const mutate of [e=>e.row.output_number=1954,e=>e.row.error_messages.Studio_Publish_Dispatch_Note="",e=>e.row.error_messages[EXPLICIT_STORY_HOLD_EVIDENCE].initial_fence_observation="present",e=>e.row.error_messages[EXPLICIT_STORY_HOLD_EVIDENCE].owner_verified=false,e=>e.row.error_messages[EXPLICIT_STORY_HOLD_EVIDENCE].cdn_mp4_header_and_size_verified=false,e=>e.row.publish_asset_url="changed",e=>e.row.publish_hold_reason="repair",e=>e.record.fields.Publish_Attempt_Count=1,e=>e.record.fields.Platform_Post_ID="prior",e=>e.row.platform_publish_response_text='{"id":"prior"}']){
    const e=explicitStoryFixture();mutate(e);assert.equal(explicitStoryHoldMaeEvidence(e,nowMs).ok,false);
  }
});
test("#3096 explicit Story shares the immutable atomic MAE tick",async()=>{
  const e=explicitStoryFixture(),id=e.record.id,objects=new Map(),attempts=[];
  const result=await runOutageMaeRebookCron({STUDIO_MEDIA:{get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}}},{
    horizonDays:30,now:()=>nowMs,sourceOk:()=>true,
    rest:async q=>q.includes(EXPLICIT_STORY_HOLD_EVIDENCE)?[{airtable_record_id:id}]:[],
    read:async()=>new Map([[id,e]]),laneEnabled:()=>true,readLane:async()=>freeLane,
    recover:async(rid,opts)=>{attempts.push({rid,outage:opts.outageUnattempted});return {rescheduled:true,scheduled_for:"2026-11-29T14:00:00Z"};}
  });
  assert.equal(result.status,"rescheduled");
  assert.deepEqual(attempts,[{rid:id,outage:false}]);
  assert.equal([...objects.keys()].filter(k=>k.includes("/tick/")).length,1);
});
