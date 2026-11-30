import test from "node:test";
import assert from "node:assert/strict";
import {HISTORICAL_PROOF,HISTORICAL_RECEIPT,HISTORICAL_MEDIA_KEYS,historicalSnapshot,historicalEvidence,historicalLedgerMatches,planHistoricalMae} from "./historical-backlog-mae.mjs";
import {recoverAuditedOverdueMae,HISTORICAL_CAS_KEYS,runOutageMaeRebookCron,finalizeHistoricalPendingMae,historicalMaeSelectorPreflight} from "./overdue-mae-recovery.mjs";
import {assessFreshSupabasePublish} from "./approved-publish-flow.mjs";
const at=Date.parse("2026-11-30T02:00:00Z"),id="recAAAAAAAAAAAAAA",profile="recT2rbKX3MF7cVFU";
function fixture(){
 const row=Object.fromEntries(HISTORICAL_CAS_KEYS.map(k=>[k,null]));
 Object.assign(row,{id:"11111111-1111-4111-8111-111111111111",airtable_record_id:id,output_number:6096,
  content_profile_id:"22222222-2222-4222-8222-222222222222",content_item_id:"33333333-3333-4333-8333-333333333333",
  content_item_airtable_id:"recCCCCCCCCCCCCCC",platform:"YouTube",platform_output_type:"YouTube Short",studio_output_type:"Short",
  aspect_ratio:"9:16",output_title:"Original approved title",output_caption:"Original approved caption",
  output_status:"Approved for Publishing",review_status:"Approved",publish_status:"Ready to Schedule",render_status:"Rendered",
  publish_method:"Automated",do_not_publish:false,auto_publish_enabled:true,publish_retry_eligible:true,
  final_file_url:"https://drive.google.com/file/d/original-approved/view",publish_asset_url:"https://media.chicagoshining.com/original.mp4",
  studio_preview_url:"https://media.chicagoshining.com/original.mp4",updated_at:"2026-11-29T01:00:00Z",
  scheduled_post_date:"2026-11-20T12:00:00Z",studio_scheduled_at:"2026-11-20T12:00:00Z",youtube_scheduled_publish_at:"2026-11-20T12:00:00Z",
  selected_assets:{selected_clips:[]},render_clip_list:[],selected_clip_count:1});
 row.error_messages={Review_Decision_At:"2026-11-19T12:00:00Z",Review_Notes:"Studio Factory Batch Approval",
  Studio_Publish_Dispatch_Count:3,Publish_Attempt_Count:2,Studio_Publish_Dispatch_At:"2026-11-19T12:00:01Z"};
 row.error_messages[HISTORICAL_PROOF]={version:"3096-historical-qualification-v1",authorization_comment:"7264651050",
  output_record_id:id,profile_record_id:profile,historical_nonpublication_proved:false,
  provider_disposition:"no_known_success_or_active_operation",source_commit:"a".repeat(40),workflow_run:"123456789",
  checked_at:new Date(at-60000).toISOString(),original_scheduled_at:row.scheduled_post_date,
  original_approval_at:row.error_messages.Review_Decision_At,media:historicalSnapshot(row),
  original_history:structuredClone(row.error_messages),
  technical:{original_approved_revision:true,full_decode:true,geometry_duration_audio:true,source_ownership:true,sha256:["b".repeat(64)]}};
 return row;
}
function entry(row){
 return {row:structuredClone(row),profileId:profile,profileUuid:row.content_profile_id,profileTimeZone:"America/Chicago",
  record:{id,fields:{...row.error_messages,Content_Profile:[profile],Platform:row.platform,Platform_Output_Type:row.platform_output_type,
   Studio_Output_Type:row.studio_output_type,Output_Status:row.output_status,Review_Status:row.review_status,
   Publish_Status:row.publish_status,Publish_Method:row.publish_method,Do_Not_Publish:row.do_not_publish,
   Auto_Publish_Enabled:row.auto_publish_enabled,Publish_Retry_Eligible:row.publish_retry_eligible,
   Render_Status:row.render_status,Final_File_URL:row.final_file_url,Publish_Asset_URL:row.publish_asset_url,
   Output_Title:row.output_title,Output_Caption:row.output_caption,Scheduled_Post_Date:row.scheduled_post_date,
   Studio_Scheduled_At:row.studio_scheduled_at,YouTube_Scheduled_Publish_At:row.youtube_scheduled_publish_at}}};
}
const context={nowMs:at,timeZone:"America/Chicago",horizonDays:30,laneOccupiedMs:[],platformOccupiedMs:[],occupancyComplete:true};
test("four-profile policy admits qualified original approvals, not counters as proof of nonpublication",()=>{
 for(const p of ["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recgtK8Z7eNADNtVy","recpNlNn6U6eq0M9r"]){
  const row=fixture(),e=entry(row);e.profileId=p;e.record.fields.Content_Profile=[p];
  e.row.error_messages[HISTORICAL_PROOF].profile_record_id=p;
  assert.equal(historicalEvidence(e,at).ok,true);
  const plan=planHistoricalMae(e,context);assert.equal(plan.ok,true,plan.reason);
  assert.equal(plan.receipt.historical_nonpublication_proved,false);
  assert.ok(Date.parse(plan.scheduled_for)>at+1800000);
  assert.equal(row.error_messages.Publish_Attempt_Count,2);
 }
});
test("preserve public receipts, positive remote identities, active locks, disables, holds and changed media",()=>{
 const mutations=[r=>r.published_at="2026-11-20T12:00:00Z",r=>r.platform_post_url="https://youtube.com/watch?v=existing",
  r=>r.error_messages.YouTube_Video_ID="existing",r=>r.error_messages.Publish_Locked_By="active",
  r=>r.error_messages.Publish_Locked_At=new Date(at).toISOString(),r=>r.publish_retry_eligible=false,
  r=>r.publish_hold_reason="owner hold",r=>r.auto_publish_enabled=false,r=>r.do_not_publish=true,
  r=>r.error_messages.Studio_Render_Review_Hold_Active=true,r=>r.error_messages.SM_2618_Creative_QA_Hold={publishing_permitted:false},
  r=>r.output_caption="changed",r=>r.selected_assets={changed:true},r=>r.render_clip_list=[{changed:true}],
  r=>r.asset_set_revision="new",r=>r.error_messages.Publish_Attempt_Count++,
  r=>r.error_messages[HISTORICAL_PROOF].technical.full_decode=false,
  r=>r.error_messages[HISTORICAL_PROOF].checked_at="2026-11-27T01:00:00Z",
  r=>r.error_messages[HISTORICAL_PROOF].original_scheduled_at="2026-11-30T01:00:00Z"];
 for(const mutate of mutations){const r=fixture();mutate(r);assert.equal(historicalEvidence(entry(r),at).ok,false);}
});
function harness({failCommit=false,wrongGeneration=false,staleCas=false,alreadyCommitted=false,finalReceiptConflict=false}={}){
 let row=fixture(),ledger=null,writes=0,claims=0;
 const read=async()=>entry(row);
 const deps={read,enabled:()=>true,claim:async()=>{claims++;return true;},release:async()=>{},lock:fn=>fn(),fenceExists:async()=>false,
  readLane:async()=>({ok:true,lane:{content_profile_id:profile,platform:"youtube"},recent_reservations:ledger?[ledger]:[]}),
  rest:async(q,opts)=>{if(!opts)return [];
    assert.equal(q,"rpc/studio_3096_historical_mae_body_cas");assert.equal(opts.method,"POST");
    writes++;if(staleCas||(finalReceiptConflict&&writes===2))return [];
    for(const k of HISTORICAL_CAS_KEYS)assert.deepEqual(opts.body.p_expected[k],row[k]);
    row={...row,...structuredClone(opts.body.p_patch)};return [{id:row.id}];},
  atomic:async(args,cb)=>{
    if(alreadyCommitted)return {atomic_schedule:true,already_committed:true};
    const token={...args,reservation_id:id+"::"+args.owner_operation_id,fencing_generation:4};
    const plan=await cb.plan({token,reservation_id:token.reservation_id,fencing_generation:4,occupied_reservations:[]});
    await cb.write(plan,{});assert.equal(await cb.verify(),plan.selectedIso);
    if(failCommit)throw Error("ambiguous_commit");
    ledger={...token,scheduled_iso:plan.selectedIso,committed_timestamp:new Date(at).toISOString()};
    delete ledger.owner_operation_id; // Real authority status indexes omit the operation field.
    return {atomic_schedule:true,commit:{committed:true},reservation_id:token.reservation_id,fencing_generation:wrongGeneration?5:4};
  }};
 return {deps,read,get writes(){return writes;},get claims(){return claims;},get row(){return row;},get ledger(){return ledger;}};
}
test("general historical recovery uses original atomic owner, full-body CAS and exact durable receipt readback",async()=>{
 const h=harness(),original=structuredClone(h.row);
 const result=await recoverAuditedOverdueMae({},id,{horizonDays:30,now:()=>at,historicalBacklog:true},h.deps);
 assert.equal(result.rescheduled,true);assert.equal(h.writes,2);
 assert.equal(h.row.error_messages[HISTORICAL_RECEIPT].state,"committed");
 assert.equal(h.row.error_messages[HISTORICAL_RECEIPT].reservation_id,h.ledger.reservation_id);
 assert.equal(h.row.error_messages[HISTORICAL_RECEIPT].fencing_generation,4);
 assert.equal(historicalEvidence(await h.read(),at,{committed:true}).ok,true);
 for(const k of [...HISTORICAL_MEDIA_KEYS,"review_status","auto_publish_enabled","do_not_publish","published_at"])
   assert.deepEqual(h.row[k],original[k]);
 assert.deepEqual(h.row.error_messages[HISTORICAL_PROOF].original_history,original.error_messages[HISTORICAL_PROOF].original_history);
 const again=await recoverAuditedOverdueMae({},id,{horizonDays:30,now:()=>at,historicalBacklog:true},h.deps);
 assert.ok(again.skipped);assert.equal(h.writes,2);
 const due=Date.parse(result.scheduled_for);
 assert.equal(assessFreshSupabasePublish((await h.read()).record,{nowMs:due}).reason,"qualified_historical_mae_recovery");
 const changed=await h.read();changed.record.fields.Publish_Attempt_Count++;
 assert.equal(assessFreshSupabasePublish(changed.record,{nowMs:due}).eligible,false);
});
test("ambiguous commits, CAS conflicts and mismatched generations never finalize or replay",async()=>{
 for(const flags of [{failCommit:true},{wrongGeneration:true},{staleCas:true},{alreadyCommitted:true}]){
  const h=harness(flags);
  await assert.rejects(recoverAuditedOverdueMae({},id,{horizonDays:30,now:()=>at,historicalBacklog:true},h.deps));
  assert.notEqual(h.row.error_messages[HISTORICAL_RECEIPT]?.state,"committed");
  if(flags.failCommit||flags.wrongGeneration){
    assert.equal(h.writes,1);
    const result=await recoverAuditedOverdueMae({},id,{horizonDays:30,now:()=>at,historicalBacklog:true},h.deps);
    assert.ok(result.skipped);assert.equal(h.writes,1);
  }
 }
});
test("qualification and schedule context fail closed before reservation",()=>{
 assert.equal(planHistoricalMae(entry(fixture()),{...context,occupancyComplete:false}).ok,false);
 assert.equal(planHistoricalMae(entry(fixture()),{...context,timeZone:"invalid"}).ok,false);
 const r=fixture();delete r.selected_assets;assert.equal(historicalEvidence(entry(r),at).ok,false);
});
test("exact durable identity rejects another reservation, generation, lane or quarantined owner",async()=>{
 const h=harness();await recoverAuditedOverdueMae({},id,{horizonDays:30,now:()=>at,historicalBacklog:true},h.deps);
 const e=await h.read(),receipt=e.row.error_messages[HISTORICAL_RECEIPT];
 const lane=await h.deps.readLane();assert.equal(historicalLedgerMatches(e,lane,receipt),true);
 assert.equal(historicalLedgerMatches(e,lane,{...receipt,owner_operation_id:"different-operation"}),false);
 for(const mutate of [l=>l.quarantine={},l=>l.lane.platform="instagram",l=>l.recent_reservations[0].fencing_generation++,
  l=>l.recent_reservations[0].reservation_id="other",l=>l.recent_reservations.push(l.recent_reservations[0])]){
  const l=structuredClone(lane);mutate(l);assert.equal(historicalLedgerMatches(e,l,receipt),false);
 }
});
test("shared recovery cron selects qualified historical rows only when explicitly enabled",async()=>{
 for(const enabled of [false,true]){
  const row=fixture(),e=entry(row),objects=new Map(),attempts=[];
  const bucket={get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,
   put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}};
  const result=await runOutageMaeRebookCron({STUDIO_MEDIA:bucket,STUDIO_3096_HISTORICAL_MAE_ENABLED:String(enabled)},{
   horizonDays:30,now:()=>at,sourceOk:()=>true,read:async()=>new Map([[id,e]]),laneEnabled:()=>true,
   rest:async q=>q.includes("error_messages->"+HISTORICAL_PROOF+"=not.is.null")?[{airtable_record_id:id}]:[],
   readLane:async()=>({ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:profile,platform:"youtube"},recent_reservations:[]}),
   recover:async(rid,opts)=>{attempts.push({rid,opts});return {rescheduled:true,scheduled_for:"2026-12-01T12:00:00Z"};}
  });
  assert.equal(attempts.length,enabled?1:0);
  if(enabled){assert.equal(attempts[0].opts.historicalBacklog,true);assert.equal(result.status,"rescheduled");}
 }
});

test("pending finalizer only completes an independently verified durable commit; never reserves again",async()=>{
 const h=harness({finalReceiptConflict:true});
 await assert.rejects(recoverAuditedOverdueMae({},id,{horizonDays:30,now:()=>at,historicalBacklog:true},h.deps));
 assert.equal(h.row.error_messages[HISTORICAL_RECEIPT].state,"pending_commit");
 const originalSlot=h.row.scheduled_post_date,originalLedger=structuredClone(h.ledger);
 const result=await finalizeHistoricalPendingMae({},id,{now:()=>at},h.deps);
 assert.equal(result.receipt_finalized,true);assert.equal(h.row.scheduled_post_date,originalSlot);
 assert.deepEqual(h.ledger,originalLedger);assert.equal(h.row.error_messages[HISTORICAL_RECEIPT].state,"committed");
 const ambiguous=harness({failCommit:true});
 await assert.rejects(recoverAuditedOverdueMae({},id,{horizonDays:30,now:()=>at,historicalBacklog:true},ambiguous.deps));
 const blocked=await finalizeHistoricalPendingMae({},id,{now:()=>at},ambiguous.deps);
 assert.ok(blocked.skipped);assert.equal(ambiguous.writes,1);
});

test("both complete receipt payloads fit before any durable reservation is acquired",async()=>{
 const h=harness(),e=await h.read();
 e.row.error_messages.Large_History="x".repeat(70000);
 e.row.error_messages[HISTORICAL_PROOF].original_history.Large_History=e.row.error_messages.Large_History;
 assert.equal(historicalEvidence(e,at).ok,true);
 assert.equal(historicalMaeSelectorPreflight(e,at).ok,false);
 const result=await recoverAuditedOverdueMae({},id,{horizonDays:30,now:()=>at,historicalBacklog:true},{...h.deps,read:async()=>e});
 assert.ok(result.skipped);assert.equal(h.claims,0);assert.equal(h.writes,0);
});

test("rolling qualification accepts missed slots after the old fixed cutoff, not a future or unaudited slot",()=>{
 const row=fixture(),p=row.error_messages[HISTORICAL_PROOF];
 const slot="2026-11-30T00:00:00Z";
 row.scheduled_post_date=row.studio_scheduled_at=row.youtube_scheduled_publish_at=p.original_scheduled_at=slot;
 assert.equal(historicalEvidence(entry(row),at).ok,true);
 assert.equal(planHistoricalMae(entry(row),context).ok,true);
 for(const bad of [p.checked_at,"2026-11-30T03:00:00Z"]){
  const r=structuredClone(row);r.scheduled_post_date=r.studio_scheduled_at=r.youtube_scheduled_publish_at=r.error_messages[HISTORICAL_PROOF].original_scheduled_at=bad;
  assert.equal(historicalEvidence(entry(r),at).ok,false);
 }
 for(const key of ["Publish_Started_At","Last_Publish_Attempt_At","IG_Story_Last_Attempt_At"]){
  const r=structuredClone(row),stamp=new Date(at-300000).toISOString();
  r.error_messages[key]=r.error_messages[HISTORICAL_PROOF].original_history[key]=stamp;
  assert.equal(historicalEvidence(entry(r),at).ok,false);
 }
});
