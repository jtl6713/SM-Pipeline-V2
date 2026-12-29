import {studioTikTokInboxIsDue} from "./tiktok-inbox-schedule.mjs";
import {freshVideoEntryGate,freshVideoReservationMatches} from "./staged-fresh-video-policy.mjs";
import {runStagedFreshVideoPublish} from "./staged-fresh-video-publish.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {HISTORICAL_PROOF,HISTORICAL_RECEIPT,HISTORICAL_MEDIA_KEYS,HISTORICAL_MAE_RECOVERY_LEAD_MS,historicalSnapshot,historicalSame,historicalEvidence,historicalRecordEvidence,historicalFieldValue,historicalLedgerMatches,planHistoricalMae,historicalReleasedStoryRetry,historicalLegacyFbSentinel,preduePriorReservation,historicalCompanionFloor,historicalCompanionMainId,historicalCompanionPlanHorizon,exactReviewedFutureMiami} from "./historical-backlog-mae.mjs";
import {recoverAuditedOverdueMae,HISTORICAL_CAS_KEYS,runOutageMaeRebookCron,selectMaeProfileWave,finalizeHistoricalPendingMae,historicalMaeBodyCasRequest,historicalMaeSelectorPreflight,outageMaeNotCommittedProbe,reconcileOutageMaeQuarantine,unusedExpiredPreDueQualification,archiveUnusedPreDueQualification,expiredPreDueLaneClear,drainExpiredPreDueArchives,shouldDrainExpiredProofs} from "./overdue-mae-recovery.mjs";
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
test("#4038 punctuation-only caption drift does not fail historical media revision (LA 6543)",async()=>{
 // Qualification stamped ASCII quotes/dashes; live Output_Caption later used curly
 // typography. Virgin Past Due must still clear assessFresh / freshVideoEntryGate.
 const ascii="LA's \"best\" walk - Hollywood & Vine";
 const curly="LA\u2019s \u201Cbest\u201D walk \u2013 Hollywood & Vine";
 assert.equal(historicalSame(ascii,curly),true);
 assert.equal(historicalSame(ascii,ascii+" changed"),false);
 const h=harness();
 const booked=await recoverAuditedOverdueMae({},id,{horizonDays:30,now:()=>at,historicalBacklog:true},h.deps);
 assert.equal(booked.rescheduled,true);
 const due=Date.parse(booked.scheduled_for),now=due+600000;
 // Proof media keeps ASCII from qualification; live row/fields drifted to curly.
 h.row.error_messages[HISTORICAL_PROOF].media.output_caption=ascii;
 h.row.output_caption=curly;
 const e=await h.read();
 e.record.fields.Output_Caption=curly;
 assert.equal(historicalEvidence(e,now,{committed:true}).ok,true);
 assert.equal(historicalRecordEvidence(e.record,now).ok,true);
 const assess=assessFreshSupabasePublish(e.record,{nowMs:now});
 assert.equal(assess.eligible,true,assess.reason);
 assert.equal(assess.reason,"qualified_historical_mae_recovery");
 const gate=freshVideoEntryGate(e,now);
 assert.equal(gate.ok,true,gate.reason);
 assert.equal(gate.historicalRecovery,true);
 // Real wording change still blocks.
 e.row.output_caption="totally different caption";
 e.record.fields.Output_Caption="totally different caption";
 assert.equal(historicalEvidence(e,now,{committed:true}).ok,false);
 assert.equal(historicalRecordEvidence(e.record,now).reason,"historical_media_revision_changed");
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
test("#3096 committed qualified historical video reaches the real staged dispatcher once after a missed slot",async()=>{
 const h=harness();const result=await recoverAuditedOverdueMae({},id,{horizonDays:30,now:()=>at,historicalBacklog:true},h.deps);
 const due=Date.parse(result.scheduled_for),e=await h.read(),lane=await h.deps.readLane();
 assert.equal(freshVideoEntryGate(e,due+600000).historicalRecovery,true);
 assert.equal(freshVideoReservationMatches(e,lane),true);
 assert.equal(freshVideoEntryGate(e,due+86400000).ok,false);
 function runtime({badLedger=false,changed=false,disabled=false}={}){
  const storage=new Map();let sends=0,clock=due+600000;
  const bucket={get:async k=>storage.has(k)?{text:async()=>storage.get(k)}:null,
    put:async(k,v)=>{if(storage.has(k))return null;storage.set(k,v);return {key:k};}};
  const env={STUDIO_MEDIA:bucket,...(disabled?{STUDIO_3096_HISTORICAL_CATCHUP_DISABLED:"true"}:{})};
  const deps={now:()=>clock,rest:async q=>q.includes("->"+HISTORICAL_RECEIPT+"->>state=eq.committed")?[{airtable_record_id:id}]:[],
    read:async()=>{const v=await h.read();if(changed)v.row.output_caption="changed";return v;},
    reservation:async()=>badLedger?{...lane,recent_reservations:[]}:lane,lock:async(_id,fn)=>fn(),target:()=>"YT0",backend:()=>true,
    owner:()=>true,dispatch:async()=>{sends++;return {ok:true};},stamp:async()=>{},sourceOk:()=>true};
  return {env,deps,storage,sends:()=>sends,nextTick:()=>{clock+=300000;}};
 }
 const good=runtime();
 assert.equal((await runStagedFreshVideoPublish(good.env,good.deps)).status,"dispatch_returned");
 assert.equal(good.sends(),1);good.nextTick();
 await runStagedFreshVideoPublish(good.env,good.deps);assert.equal(good.sends(),1);
 for(const options of [{badLedger:true},{changed:true},{disabled:true}]){
  const bad=runtime(options);await runStagedFreshVideoPublish(bad.env,bad.deps);
  assert.equal(bad.sends(),0);assert.equal(bad.storage.size,0);
 }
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

test("large historical metadata fits with exact expected row and receipt-only patch",async()=>{
 const h=harness(),e=await h.read();
 e.row.error_messages.Large_History="x".repeat(70000);
 e.row.error_messages[HISTORICAL_PROOF].original_history.Large_History=e.row.error_messages.Large_History;
 assert.equal(historicalEvidence(e,at).ok,true);
 assert.equal(historicalMaeSelectorPreflight(e,at).ok,true);
 const row=e.row,slot="2026-12-01T12:00:00Z";
 const patch={scheduled_post_date:slot,studio_scheduled_at:slot,youtube_scheduled_publish_at:slot,updated_at:new Date(at).toISOString(),
  error_messages:{...row.error_messages,[HISTORICAL_RECEIPT]:{state:"pending_commit",reservation_id:"fixture"}}};
 const body=historicalMaeBodyCasRequest(row,patch);
 assert.deepEqual(body.p_expected.error_messages,row.error_messages);
 assert.equal(body.p_patch.error_messages,undefined);
 assert.deepEqual(body.p_patch.receipt_delta,patch.error_messages[HISTORICAL_RECEIPT]);
 assert.ok(new TextEncoder().encode(JSON.stringify(body)).length<256*1024);
 assert.throws(()=>historicalMaeBodyCasRequest(row,{...patch,error_messages:{...patch.error_messages,Large_History:"y".repeat(70000)}}),/payload_too_large/);
 assert.throws(()=>historicalMaeBodyCasRequest(row,{...patch,do_not_publish:false}),/payload_too_large/);
});

test("both complete receipt payloads fit before any durable reservation is acquired",async()=>{
 const h=harness(),e=await h.read();
 e.row.error_messages.Large_History="x".repeat(150000);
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

test("#3466 historical qualification remains readable but #3096 prior dispatch blocks fresh TikTok create",async()=>{
 const row=fixture(),rid="recd1eWOYqgcw16Xi",pr="recgtK8Z7eNADNtVy",
  slot="2027-01-07T16:30:00Z",clock=Date.parse("2026-11-30T16:10:00Z"),
  original="2026-11-30T10:30:00Z",approved="2026-10-20T02:00:39.531Z",
  source="6210e046b036d96887ef5e7c23003ec6e2c58a44",run="46456972397";
 Object.assign(row,{airtable_record_id:rid,output_number:5656,platform:"TikTok",platform_output_type:"TikTok Video",
  studio_output_type:"Video",scheduled_post_date:slot,studio_scheduled_at:slot,youtube_scheduled_publish_at:null,
  tiktok_draft_status:"Waiting for Schedule"});
 row.error_messages={Review_Decision_At:approved,Studio_Publish_Dispatch_Count:1,Studio_Publish_Dispatch_At:approved,
  TikTok_Draft_Status:"Waiting for Schedule"};
 row.error_messages[HISTORICAL_PROOF]={version:"3096-historical-qualification-v1",authorization_comment:"7264651050",
  output_record_id:rid,profile_record_id:pr,historical_nonpublication_proved:false,
  provider_disposition:"no_known_success_or_active_operation",scope_source:"rolling_canonical_overdue",
  source_commit:source,workflow_run:run,checked_at:"2026-11-30T16:01:55.620986Z",original_scheduled_at:original,
  original_approval_at:approved,media:historicalSnapshot(row),original_history:structuredClone(row.error_messages),
  technical:{original_approved_revision:true,full_decode:true,geometry_duration_audio:true,source_ownership:true,sha256:["b".repeat(64)]}};
 const receipt={version:"3096-historical-mae-v1",state:"committed",authorization_comment:"7264651050",
  output_record_id:rid,profile_record_id:pr,platform:"TikTok",output_type:"TikTok Video",original_scheduled_at:original,
  original_approval_at:approved,qualification_run:run,qualification_commit:source,planned_at:"2026-11-30T16:05:00Z",
  scheduled_for:slot,time_zone:"America/New_York",reservation_id:rid+"::op",owner_operation_id:"op",fencing_generation:4};
 row.error_messages[HISTORICAL_RECEIPT]=receipt;
 function makeEntry(){const e=entry(structuredClone(row));e.record.id=rid;e.profileId=pr;e.record.fields.Content_Profile=[pr];e.record.fields.Output_ID=5656;return e;}
 const e=makeEntry(),lane={ok:true,lane:{content_profile_id:pr,platform:"tiktok"},recent_reservations:[{
  reservation_id:receipt.reservation_id,platform_output_record_id:rid,output_type:"TikTok Video",
  content_item_id:row.content_item_airtable_id,scheduled_iso:slot,fencing_generation:4,committed_timestamp:receipt.planned_at}]};
 assert.equal(assessFreshSupabasePublish(e.record,{nowMs:clock}).eligible,false);
 assert.equal(studioTikTokInboxIsDue(e.record,clock),false);
 assert.equal(studioTikTokInboxIsDue(e.record,clock,undefined,{allowCatchup:true}),true);
 assert.equal(studioTikTokInboxIsDue(e.record,Date.parse("2026-12-01T06:00:00Z"),undefined,{allowCatchup:true}),false);
 const gate=freshVideoEntryGate(e,clock);assert.equal(gate.ok,true,gate.reason);assert.equal(gate.tikTokCatchup,true);
 assert.equal(freshVideoReservationMatches(e,lane),true);
 const armed=makeEntry();armed.row.tiktok_draft_status="Ready for Assets";armed.row.publish_status="Ready to Publish";
 armed.record.fields.TikTok_Draft_Status="Ready for Assets";armed.record.fields.Publish_Status="Ready to Publish";
 assert.equal(freshVideoEntryGate(armed,clock).ok,true);
 assert.equal(freshVideoEntryGate(e,Date.parse("2026-12-01T06:00:00Z")).ok,false);
 for(const mutate of [
  v=>v.record.fields.Output_ID=123,
  v=>v.record.fields.Content_Profile=["recAAAAAAAAAAAAAA"],
  v=>v.record.fields.TikTok_Draft_Publish_ID="existing",
  v=>v.row.publish_hold_reason="explicit hold",
  v=>v.row.output_caption="modified",
  v=>v.row.error_messages[HISTORICAL_PROOF].workflow_run="1",
  v=>v.record.fields[HISTORICAL_RECEIPT].state="pending_commit",
  v=>v.row.studio_scheduled_at="2027-01-08T16:30:00Z"
 ]){const bad=makeEntry();mutate(bad);assert.equal(freshVideoEntryGate(bad,clock).ok,false);}
 const storage=new Map();let sends=0;
 const bucket={get:async k=>storage.has(k)?{text:async()=>storage.get(k)}:null,
  put:async(k,v)=>{if(storage.has(k))return null;storage.set(k,v);return {key:k};}};
 const deps={now:()=>clock,rest:async()=>[],read:async r=>r===rid?makeEntry():null,
  reservation:async()=>lane,lock:async(_id,fn)=>fn(),target:()=> "TTD0",backend:()=>true,owner:()=>true,
  dispatch:async(_entry,marker)=>{assert.equal(marker.tiktok_inbox_catchup_3466,true);sends++;return {ok:true};},stamp:async()=>{},sourceOk:()=>true};
 // Owner #3096 rule supersedes historical first-send exceptions: retain
 // qualification and booking evidence, but never create with a prior count.
 const first=await runStagedFreshVideoPublish({STUDIO_MEDIA:bucket},deps);
 assert.equal(first.status,"no_eligible_fresh_video");
 assert.equal(first.deferrals[0].reason,"prior_attempt_or_dispatch_note");
 await runStagedFreshVideoPublish({STUDIO_MEDIA:bucket},deps);assert.equal(sends,0);
 assert.equal(storage.size,0);
});

function historicalQuarantineFixture(){
 const e=entry(fixture()),r=e.row,op="historical-mae-3096:"+id+":"+r.scheduled_post_date,reservation=id+"::"+op;
 const lock={state:"Recovery Required",reservation_id:reservation,fencing_generation:14,platform_output_record_id:id,owner_operation_id:op,lease_expired:true,external_commit_possible:true};
 const active={...lock,content_profile_id:profile,platform:"youtube",output_type:r.platform_output_type,content_item_id:r.content_item_airtable_id,action:"move",committed:false,previous_iso:r.scheduled_post_date,selected_iso:"2026-12-01T14:00:00Z",commit_started_timestamp:new Date(at-600000).toISOString()};
 return {e,status:{ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:profile,platform:"youtube"},generation:14,lock,active_reservation:active,quarantine:{reservation_id:reservation,fencing_generation:14},recent_reservations:[]}};
}
test("historical quarantine requires exact original clocks, stable qualification and no possible committed ledger",()=>{
 const {e,status}=historicalQuarantineFixture(),opts={historicalBacklog:true};
 assert.equal(outageMaeNotCommittedProbe(e,status,at).ok,false,"outage-only path cannot admit historical approval");
 const result=outageMaeNotCommittedProbe(e,status,at,opts);
 assert.equal(result.ok,true,result.reason);
 assert.equal(result.args.observation,"not_committed");
 assert.equal(result.args.expected_reservation_id,status.lock.reservation_id);
 const legacy=structuredClone(e);legacy.row.studio_scheduled_at=null;legacy.row.youtube_scheduled_publish_at=null;
 assert.equal(outageMaeNotCommittedProbe(legacy,status,at,opts).ok,true,"legacy missing mirrors remain unchanged, not invented");
 const outage=structuredClone(status),outageOp="outage-mae-3159:"+id+":"+e.row.scheduled_post_date;
 const outageReservation=id+"::"+outageOp,outageRecovery="outage-mae-reconcile-3159:"+id+":"+new Date(e.row.scheduled_post_date).toISOString();
 for(const x of [outage.lock,outage.active_reservation,outage.quarantine])x.reservation_id=outageReservation;
 outage.lock.owner_operation_id=outageOp;
 let transitioned=outageMaeNotCommittedProbe(e,outage,at,opts);
 assert.equal(transitioned.ok,true,transitioned.reason);
 assert.equal(transitioned.args.expected_reservation_id,outageReservation);
 assert.equal(transitioned.args.recovery_operation_id,outageRecovery);
 outage.lock.owner_operation_id=outageRecovery;
 assert.equal(outageMaeNotCommittedProbe(e,outage,at,opts).ok,true,"second stable observation retains the original outage transaction family");
 for(const mutate of [
  (x,l)=>x.row.studio_scheduled_at=l.active_reservation.selected_iso,
  (x,l)=>x.row.youtube_scheduled_publish_at=l.active_reservation.selected_iso,
  (x,l)=>x.row.error_messages[HISTORICAL_RECEIPT]={state:"pending_commit"},
  (x,l)=>x.row.error_messages.Publish_Attempt_Count++,
  (x,l)=>x.row.output_caption="new creative",
  (x,l)=>x.row.error_messages.Instagram_Reel_Container_ID="existing",
  (x,l)=>l.recent_reservations.push({platform_output_record_id:id}),
  (x,l)=>l.active_reservation.fencing_generation++,
  (x,l)=>l.lock.owner_operation_id="other",
  (x,l)=>l.active_reservation.committed=true,
  (x,l)=>l.active_reservation.commit_started_timestamp=new Date(at-1000).toISOString()
 ]){const x=structuredClone(e),l=structuredClone(status);mutate(x,l);assert.equal(outageMaeNotCommittedProbe(x,l,at,opts).ok,false);}
});
test("historical reconciliation retains two-probe authority and refuses initial send fence or revision drift",async()=>{
 const {e,status}=historicalQuarantineFixture(),env={STUDIO_MEDIA:{},STUDIO_3096_HISTORICAL_MAE_ENABLED:"true"};
 let calls=0,reads=0;
 const deps={read:async()=>e,readLane:async()=>status,claim:async()=>true,release:async()=>{},lock:async fn=>fn(),fenceExists:async()=>false,
  reconcile:async args=>{calls++;assert.equal(args.expected_reservation_id,status.lock.reservation_id);throw Object.assign(Error("settling"),{code:"recovery_still_ambiguous"});}};
 const opts={now:()=>at,historicalBacklog:true};
 assert.equal((await reconcileOutageMaeQuarantine(env,id,opts,deps)).status,"reconciliation_probe_recorded");
 assert.equal(calls,1);
 assert.equal((await reconcileOutageMaeQuarantine(env,id,opts,{...deps,fenceExists:async()=>true})).reason,"prior_fenced_dispatch_requires_provider_reconciliation");
 assert.equal((await reconcileOutageMaeQuarantine(env,id,opts,{...deps,read:async()=>{reads++;const x=structuredClone(e);if(reads===3)x.row.studio_scheduled_at=status.active_reservation.selected_iso;return x;}})).reason,"overdue_mae_original_state_changed");
 assert.equal((await reconcileOutageMaeQuarantine({STUDIO_MEDIA:{}},id,opts,deps)).reason,"historical_recovery_disabled");
 assert.equal(calls,1);
});
for(const family of ["historical","post-qualification-outage","post-qualification-outage-second-probe","unrelated"]){
test("historical cron prioritizes only a verified exact quarantine: "+family,async()=>{
 const {e,status}=historicalQuarantineFixture(),objects=new Map(),writes=[];let probes=0,schedules=0;
 if(family!=="historical"){
   const op=(family==="unrelated"?"unrelated:":"outage-mae-3159:")+id+":"+e.row.scheduled_post_date;
   for(const item of [status.lock,status.active_reservation,status.quarantine])item.reservation_id=id+"::"+op;
   status.lock.owner_operation_id=family==="post-qualification-outage-second-probe"?"outage-mae-reconcile-3159:"+id+":"+new Date(e.row.scheduled_post_date).toISOString():op;
 }
 const secondId="recBBBBBBBBBBBBBB",available=structuredClone(e);
 available.row.airtable_record_id=secondId;available.row.output_number=6097;available.row.platform="Facebook";available.row.platform_output_type="Facebook Reel";
 available.row.error_messages[HISTORICAL_PROOF].output_record_id=secondId;
 available.row.error_messages[HISTORICAL_PROOF].media=historicalSnapshot(available.row);
 available.record.id=secondId;available.record.fields.Platform="Facebook";available.record.fields.Platform_Output_Type="Facebook Reel";
 const entries=new Map([[id,e],[secondId,available]]);
 const bucket={get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);writes.push(k);return {};}};
 const result=await runOutageMaeRebookCron({STUDIO_MEDIA:bucket,STUDIO_3096_HISTORICAL_MAE_ENABLED:"true"},{
  horizonDays:30,now:()=>at,sourceOk:()=>true,read:async ids=>new Map(ids.map(x=>[x,entries.get(x)]).filter(x=>x[1])),laneEnabled:()=>true,
  rest:async q=>q.includes("error_messages->"+HISTORICAL_PROOF+"=not.is.null")?[{airtable_record_id:id},{airtable_record_id:secondId}]:[],
  readLane:async args=>args.platform==="YouTube"?status:{ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:profile,platform:"facebook"},generation:2,lock:null,active_reservation:null,quarantine:null,recent_reservations:[]},
  recover:async()=>{schedules++;return {rescheduled:true};},
  reconcileQuarantine:async(rid,opts)=>{assert.equal(rid,id);assert.equal(opts.historicalBacklog,true);probes++;return {status:"reconciliation_probe_recorded"};}
 });
 if(family==="unrelated"){
   assert.equal(probes,0);assert.equal(schedules,1);
 }else{
   assert.equal(result.status,"reconciliation_probe_recorded",result.reason);
   assert.equal(probes,1);assert.equal(schedules,0);assert.equal(writes.length,1);assert.ok(writes[0].includes("/tick/"));
 }
});
}

test("historical MAE planning cannot select a near-term slot rejected by the 30-minute pending-commit CAS",()=>{
 assert.equal(HISTORICAL_MAE_RECOVERY_LEAD_MS,35*60000);
 for(const platform of ["Instagram","Facebook","YouTube","TikTok"]){
  const r=fixture();
  r.platform=platform;
  r.platform_output_type={Instagram:"Instagram Reel",Facebook:"Facebook Reel",YouTube:"YouTube Short",TikTok:"TikTok Video"}[platform];
  r.error_messages[HISTORICAL_PROOF].media=historicalSnapshot(r);
  const clock=Date.parse("2026-11-30T11:06:00Z");
  const result=planHistoricalMae(entry(r),{...context,nowMs:clock});
  assert.equal(result.ok,true,result.reason);
  assert.ok(Date.parse(result.scheduled_for)>clock+35*60000,platform);
 }
});

test("released Story exception is scheduling-only and exact; committed publishing requires eligibility true",()=>{
 const row=fixture(),sha="79d8aed22cb8798ef26f4525e4c2ace8e23408d393663a0f0788b2e888e2a097";
 Object.assign(row,{output_number:11196,airtable_record_id:"recoheiAMq2vG48V3",content_profile_id:"3d0d5221-9e53-4513-972c-67b70963a97d",
 content_item_airtable_id:"rec9qS53G7HDoyCL5",platform:"Instagram",platform_output_type:"Instagram Story",publish_retry_eligible:false,
 final_file_url:"https://drive.google.com/file/d/1Z-sC7OlYITKvN5GbgtPhxp0HalbL45c6/view",publish_asset_url:null,
 studio_preview_url:"https://media.chicagoshining.com/studio/previews/recoheiAMq2vG48V3/jobs/job-20261128072256-46060c21.mp4",
 scheduled_post_date:"2026-11-30T01:23:00Z",studio_scheduled_at:"2026-11-30T01:23:00Z",youtube_scheduled_publish_at:null});
 const approval={authority:"supabase",actor_provenance:"authenticated_factory_submission",output_record_id:row.airtable_record_id,profile_record_id:profile,request_id:"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e",approved_at:"2026-11-29T17:01:28.880Z",scheduled:true,published:false};
 const proof=row.error_messages[HISTORICAL_PROOF];row.error_messages={Review_Decision_At:approval.approved_at,SM_Factory_Supabase_Approval_Receipt:approval,
 Studio_3096_Released_Music_Resolution_v1:{audit_run:"46306529255",approval_request_id:approval.request_id,proof:{verified:true,music_signal_proven:true,voiceover_signal_proven:true,duration_matches_plan:true,frames:300,final_sha256:sha}}};
 Object.assign(proof,{output_record_id:row.airtable_record_id,original_scheduled_at:row.scheduled_post_date,original_approval_at:approval.approved_at,
 original_history:structuredClone(row.error_messages),media:historicalSnapshot(row),technical:{...proof.technical,sha256:[sha]}});
 row.error_messages[HISTORICAL_PROOF]=proof;
 const exact=r=>{const e=entry(r);e.record.id=r.airtable_record_id;return e;};
 assert.equal(historicalReleasedStoryRetry(row),true);
 assert.equal(historicalEvidence(exact(row),at).ok,true);
 assert.equal(historicalEvidence(exact(row),at,{committed:true}).ok,false);
 for(const mutate of [r=>r.output_number=11197,r=>r.error_messages.Publish_Started_At="2026-11-01T00:00:00Z",r=>r.error_messages.Studio_3096_Released_Music_Resolution_v1.proof.music_signal_proven=false,r=>r.publish_hold_reason="new hold",r=>r.error_messages[HISTORICAL_PROOF].technical.sha256=["0".repeat(64)]]){
   const changed=structuredClone(row);mutate(changed);assert.equal(historicalEvidence(exact(changed),at).ok,false);
 }
});

test("pre-deadline correction requires distinct original future evidence and preserves original slot when possible",()=>{
 const r=fixture(),slot="2026-11-30T17:30:00Z",p=r.error_messages[HISTORICAL_PROOF];
 r.scheduled_post_date=slot;r.studio_scheduled_at=null;r.youtube_scheduled_publish_at=null;
 delete r.error_messages.Publish_Attempt_Count;
 p.scope_source="predue_canonical_future";p.version="3159-predue-qualification-v1";p.authorization_scope="3159-prevention-owner-directive";delete p.authorization_comment;p.original_studio_scheduled_at=null;p.original_scheduled_at=slot;
 p.original_history=Object.fromEntries(Object.entries(r.error_messages).filter(([k])=>k!==HISTORICAL_PROOF));
 const e=entry(r);
 assert.equal(historicalEvidence(e,at).ok,true);
 const plan=planHistoricalMae(e,context);assert.equal(plan.ok,true,plan.reason);
 assert.equal(plan.receipt.scope_source,"predue_canonical_future");assert.equal(plan.receipt.version,"3159-predue-mae-v1");assert.equal(plan.scheduled_for,slot.replace("Z",".000Z"));
 const collision=planHistoricalMae(e,{...context,platformOccupiedMs:[Date.parse(slot)]});
 assert.equal(collision.ok,true,collision.reason);assert.ok(Date.parse(collision.scheduled_for)>Date.parse(slot));
 for(const mutate of [
   x=>delete x.error_messages[HISTORICAL_PROOF].scope_source,
   x=>x.studio_scheduled_at=slot,
   x=>x.error_messages[HISTORICAL_PROOF].original_studio_scheduled_at=slot,
   x=>{x.error_messages.Publish_Attempt_Count=1;x.error_messages[HISTORICAL_PROOF].original_history.Publish_Attempt_Count=1;},
   x=>{x.error_messages.Studio_Publish_Dispatch_Note="held until "+slot;x.error_messages[HISTORICAL_PROOF].original_history.Studio_Publish_Dispatch_Note="held until "+slot;},
   x=>{x.error_messages.SM_Factory_Supabase_Approval_Receipt={authority:"supabase"};x.error_messages[HISTORICAL_PROOF].original_history.SM_Factory_Supabase_Approval_Receipt={authority:"supabase"};}
 ]){const changed=structuredClone(r);mutate(changed);assert.equal(historicalEvidence(entry(changed),at).ok,false);}
 const nonstandard="2026-11-30T17:40:00Z";
 const rr=structuredClone(r);rr.scheduled_post_date=nonstandard;rr.error_messages[HISTORICAL_PROOF].original_scheduled_at=nonstandard;
 assert.equal(planHistoricalMae(entry(rr),context).scheduled_for,"2026-11-30T17:40:00.000Z");
 const prior={reservation_id:id+"::original",fencing_generation:2,scheduled_iso:slot,committed_timestamp:new Date(at-86400000).toISOString(),platform_output_record_id:id,output_type:r.platform_output_type,content_item_id:r.content_item_airtable_id};
 const status={ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:profile,platform:"youtube"},recent_reservations:[prior]};
 assert.equal(preduePriorReservation(e,status).ok,true);
 for(const bad of [{...prior,scheduled_iso:nonstandard},{...prior,content_item_id:"wrong"},{...prior,fencing_generation:0}])assert.equal(preduePriorReservation(e,{...status,recent_reservations:[bad]}).ok,false);
 assert.equal(preduePriorReservation(e,{...status,quarantine:{}}).ok,false);
 assert.equal(planHistoricalMae(e,{...context,priorReservationVerified:true,platformOccupiedMs:[Date.parse(slot)]}).reason,"predue_prior_slot_conflict_or_expired");
 assert.equal(historicalEvidence(e,Date.parse(slot)-5*60000).ok,false);
 assert.equal(historicalEvidence(e,Date.parse(slot)+5*60000).ok,false);
});

test("expired unused preventive proof is archived only after exact no-ledger and no-fence verification",async()=>{
 const r=fixture(),slot="2026-11-30T17:30:00Z",p=r.error_messages[HISTORICAL_PROOF];
 r.scheduled_post_date=slot;r.studio_scheduled_at=null;r.youtube_scheduled_publish_at=null;
 delete r.error_messages.Publish_Attempt_Count;
 p.scope_source="predue_canonical_future";p.version="3159-predue-qualification-v1";p.authorization_scope="3159-prevention-owner-directive";delete p.authorization_comment;p.original_studio_scheduled_at=null;p.original_scheduled_at=slot;
 p.original_history=Object.fromEntries(Object.entries(r.error_messages).filter(([k])=>k!==HISTORICAL_PROOF));
 const expired=at+25*3600000;
 assert.equal(unusedExpiredPreDueQualification(entry(r),at),false);
 assert.equal(unusedExpiredPreDueQualification(entry(r),expired),true);
 let row=structuredClone(r),writes=0,fence=false,ledger=[];
 const deps={read:async()=>entry(row),claim:async()=>true,release:async()=>{},lock:fn=>fn(),
   fenceExists:async()=>fence,readLane:async()=>({ok:true,lane:{content_profile_id:profile,platform:"youtube"},recent_reservations:ledger}),
   rest:async(q,o)=>{assert.equal(q,"rpc/studio_3159_archive_unused_predue_qualification");assert.deepEqual(o.body.p_expected,row);
     writes++;row={...row,error_messages:row.error_messages[HISTORICAL_PROOF].original_history};return [{id:row.id}];}};
 fence=true;assert.ok((await archiveUnusedPreDueQualification({},id,{now:()=>expired},deps)).skipped);
 fence=false;ledger=[{platform_output_record_id:id}];assert.ok((await archiveUnusedPreDueQualification({},id,{now:()=>expired},deps)).skipped);
 ledger=[];assert.equal((await archiveUnusedPreDueQualification({},id,{now:()=>expired},deps)).status,"expired_qualification_archived");
 assert.equal(writes,1);assert.equal(row.scheduled_post_date,slot);assert.equal(row.studio_scheduled_at,null);assert.equal(row.error_messages[HISTORICAL_PROOF],undefined);
});

test("#3159 profile wave never overlaps the shared Factory profile lease or special recovery",()=>{
 const make=(i,p,eligible=true)=>({id:"rec"+String(i).repeat(14),entry:{profileId:"rec"+String(p).repeat(14)},eligible});
 const candidates=[make(1,1),make(2,1),make(3,2),make(4,3,false),make(5,3),make(6,4),make(7,5)];
 assert.deepEqual(selectMaeProfileWave(candidates,x=>x.eligible).map(x=>x.id),[candidates[0],candidates[2],candidates[4],candidates[5]].map(x=>x.id));
 assert.deepEqual(selectMaeProfileWave([candidates[3],...candidates],x=>x.eligible),[]);
 assert.equal(selectMaeProfileWave(candidates,x=>x.eligible,2).length,2);
});

test("#3159 opt-in cron launches independent profiles once, with no serial tail on ambiguity",async()=>{
 const ps=["recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recgtK8Z7eNADNtVy","recpNlNn6U6eq0M9r"];
 const entries=new Map(),objects=new Map(),attempts=[];
 for(let i=0;i<5;i++){
  const row=fixture(),rid="rec"+String(i+1).repeat(14),p=ps[i%4];
  row.airtable_record_id=rid;row.id="11111111-1111-4111-8111-11111111111"+(i+1);row.output_number=6100+i;
  const proof=row.error_messages[HISTORICAL_PROOF];
  proof.output_record_id=rid;proof.profile_record_id=p;proof.media=historicalSnapshot(row);
  const e=entry(row);e.record.id=rid;e.profileId=p;e.record.fields.Content_Profile=[p];entries.set(rid,e);
 }
 let active=0,peak=0;
 const bucket={get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,
  put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}};
 const env={STUDIO_MEDIA:bucket,STUDIO_3096_HISTORICAL_MAE_ENABLED:"true",STUDIO_3159_MAE_PROFILE_WAVE_ENABLED:"true"};
 const deps={horizonDays:30,now:()=>at,sourceOk:()=>true,healthy:()=>true,
  read:async ids=>new Map(ids.filter(x=>entries.has(x)).map(x=>[x,entries.get(x)])),laneEnabled:()=>true,
  rest:async q=>q.includes("error_messages->"+HISTORICAL_PROOF+"=not.is.null")?[...entries.keys()].map(airtable_record_id=>({airtable_record_id})):[],
  readLane:async ({content_profile_id,platform})=>({ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id,platform:platform.toLowerCase()},recent_reservations:[]}),
  recover:async rid=>{attempts.push(rid);active++;peak=Math.max(peak,active);await Promise.resolve();active--;if(rid==="rec"+"2".repeat(14))throw Error("ambiguous_commit");return {rescheduled:true,scheduled_for:"2026-12-01T12:00:00Z"};}};
 const result=await runOutageMaeRebookCron(env,deps);
 assert.equal(result.profile_wave,true);assert.equal(result.profile_wave_width,4);assert.equal(peak,4);
 assert.equal(attempts.length,4);assert.equal(new Set(attempts.map(x=>entries.get(x).profileId)).size,4);
 assert.equal(result.committed_count,3);assert.equal(result.batch_attempts.filter(x=>x.status==="transaction_unconfirmed_no_replay").length,1);
 await runOutageMaeRebookCron(env,deps);assert.equal(attempts.length,4);
});

test("preventive planning uses configured 30, 60 and 90 day bounds",()=>{
 const r=fixture(),slot="2026-11-30T17:30:00Z",p=r.error_messages[HISTORICAL_PROOF];
 r.scheduled_post_date=slot;r.studio_scheduled_at=null;r.youtube_scheduled_publish_at=null;
 delete r.error_messages.Publish_Attempt_Count;
 p.scope_source="predue_canonical_future";p.version="3159-predue-qualification-v1";p.authorization_scope="3159-prevention-owner-directive";delete p.authorization_comment;p.original_studio_scheduled_at=null;p.original_scheduled_at=slot;
 p.original_history=Object.fromEntries(Object.entries(r.error_messages).filter(([k])=>k!==HISTORICAL_PROOF));
 const e=entry(r);
 for(const [gapDay,horizon] of [[15,30],[45,60],[75,90]]){
   // Saturate every other day at hourly intervals; this excludes overflow too.
   const occupied=Array.from({length:92*24},(_,i)=>at+i*3600000).filter(t=>Math.floor((t-at)/86400000)!==gapDay);
   const ctx={...context,horizonDays:horizon,platformOccupiedMs:occupied,laneOccupiedMs:occupied};
   const result=planHistoricalMae(e,ctx);
   assert.equal(result.ok,true,result.reason);assert.ok(Date.parse(result.scheduled_for)<=at+horizon*86400000);
   if(horizon>30){assert.ok(Date.parse(result.scheduled_for)>at+(horizon-30)*86400000);
     assert.equal(planHistoricalMae(e,{...ctx,horizonDays:horizon-30}).ok,false);}
 }
 assert.equal(planHistoricalMae(e,{...context,horizonDays:91}).ok,false);
});

test("expired proof selection excludes known ledger, fence and unavailable authority without blocking an independent candidate",()=>{
 const a=entry(fixture()),b=entry(fixture());
 b.row.airtable_record_id="recBBBBBBBBBBBBBB";
 const base={ok:true,lane:{content_profile_id:profile,platform:"youtube"},recent_reservations:[{platform_output_record_id:a.row.airtable_record_id}]};
 assert.equal(expiredPreDueLaneClear(a,base,false),false);
 assert.equal(expiredPreDueLaneClear(b,base,false),true);
 for(const bad of [null,{...base,bypass:true},{...base,quarantine:{}},{...base,lock:{owner_operation_id:"busy"}},{...base,lane:{content_profile_id:"wrong",platform:"youtube"}},{...base,recent_reservations:null},{...base,active_reservation:{platform_output_record_id:b.row.airtable_record_id}}]){
  assert.equal(expiredPreDueLaneClear(b,bad,false),false);
 }
 assert.equal(expiredPreDueLaneClear(b,base,true),false);
 assert.equal(expiredPreDueLaneClear(b,base,undefined),false);
 assert.equal([a,b].find(e=>expiredPreDueLaneClear(e,base,false)).row.airtable_record_id,b.row.airtable_record_id);
});


test("pre-due prior Story alias is accepted only on the exact Facebook Story lane",()=>{
 const r=fixture(),slot="2026-11-30T17:40:00Z";r.platform="Facebook";r.platform_output_type="Facebook Story";r.scheduled_post_date=slot;
 const e=entry(r),prior={reservation_id:id+"::original",fencing_generation:3,scheduled_iso:slot,committed_timestamp:new Date(at-86400000).toISOString(),platform_output_record_id:id,output_type:"Story",content_item_id:r.content_item_airtable_id};
 const status={ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id:profile,platform:"facebook"},recent_reservations:[prior]};
 const valid=preduePriorReservation(e,status);assert.equal(valid.ok,true);assert.equal(valid.prior.prior_output_type,"Story");
 for(const bad of [{...prior,output_type:"Reel"},{...prior,output_type:null},{...prior,content_item_id:"wrong"},{...prior,scheduled_iso:"2026-11-30T17:41:00Z"}])assert.equal(preduePriorReservation(e,{...status,recent_reservations:[bad]}).ok,false);
 const ig=entry({...r,platform:"Instagram",platform_output_type:"Instagram Story"});assert.equal(preduePriorReservation(ig,{...status,lane:{content_profile_id:profile,platform:"instagram"}}).ok,false);
 assert.equal(preduePriorReservation(entry({...r,platform_output_type:"Facebook Reel"}),status).ok,false);
});


test("matching typed clock with stale dispatch proof enters exact preventive MAE and archive path",()=>{
 const r=fixture(),slot="2026-11-30T17:30:00Z",p=r.error_messages[HISTORICAL_PROOF];
 r.scheduled_post_date=slot;r.studio_scheduled_at="2026-11-30T17:30:00+00:00";r.youtube_scheduled_publish_at=slot;
 delete r.error_messages.Publish_Attempt_Count;
 r.error_messages.Studio_Publish_Dispatch_At="2026-11-20T00:00:00Z";
 p.scope_source="predue_canonical_future";p.version="3159-predue-qualification-v1";p.authorization_scope="3159-prevention-owner-directive";delete p.authorization_comment;
 p.original_studio_scheduled_at=slot;p.original_scheduled_at=slot;
 p.original_history=Object.fromEntries(Object.entries(r.error_messages).filter(([k])=>k!==HISTORICAL_PROOF));
 assert.equal(historicalEvidence(entry(r),at).ok,true);
 const plan=planHistoricalMae(entry(r),context);assert.equal(plan.ok,true,plan.reason);
 assert.equal(plan.scheduled_for,"2026-11-30T17:30:00.000Z");
 assert.equal(unusedExpiredPreDueQualification(entry(r),at+25*3600000),true);
 for(const mutate of [x=>x.studio_scheduled_at=null,x=>x.studio_scheduled_at="2026-11-30T17:31:00Z",x=>x.error_messages[HISTORICAL_PROOF].original_studio_scheduled_at=null,
 x=>x.error_messages[HISTORICAL_PROOF].original_studio_scheduled_at="invalid",x=>{delete x.error_messages.Studio_Publish_Dispatch_At;delete x.error_messages[HISTORICAL_PROOF].original_history.Studio_Publish_Dispatch_At;},
 x=>{x.error_messages.Studio_Publish_Dispatch_At=new Date(at-1000).toISOString();x.error_messages[HISTORICAL_PROOF].original_history.Studio_Publish_Dispatch_At=x.error_messages.Studio_Publish_Dispatch_At;},
 x=>{x.error_messages.Publish_Attempt_Count=1;x.error_messages[HISTORICAL_PROOF].original_history.Publish_Attempt_Count=1;}]){
 const changed=structuredClone(r);mutate(changed);assert.equal(historicalEvidence(entry(changed),at).ok,false);assert.equal(unusedExpiredPreDueQualification(entry(changed),at+25*3600000),false);
 }
});


test("expired pre-due archives batch under one tick, obey cap, health and ambiguous no-replay",async()=>{
 const ids=["a","b","c","d","e"],calls=[];
 const run=await drainExpiredPreDueArchives(ids,{now:()=>at,healthy:()=>true,maxBatch:8,archive:async id=>{calls.push(id);return {status:"expired_qualification_archived",id};}});
 assert.equal(run.archived_count,5);assert.equal(run.schedule_writes,0);assert.equal(run.provider_writes,0);assert.deepEqual(calls,ids);
 calls.length=0;const partial=await drainExpiredPreDueArchives(ids,{now:()=>at,healthy:()=>true,maxBatch:8,archive:async id=>{calls.push(id);if(id==="b")throw Error("ambiguous");return {status:"expired_qualification_archived",id};}});
 assert.equal(partial.status,"transaction_unconfirmed_no_replay");assert.deepEqual(calls,["a","b"]);
 calls.length=0;await drainExpiredPreDueArchives(ids,{now:()=>at,healthy:()=>calls.length<2,maxBatch:8,archive:async id=>{calls.push(id);return {status:"expired_qualification_archived",id};}});assert.deepEqual(calls,["a","b"]);
 calls.length=0;await drainExpiredPreDueArchives(ids,{now:()=>at,healthy:()=>true,maxBatch:1,archive:async id=>{calls.push(id);return {status:"expired_qualification_archived",id};}});assert.deepEqual(calls,["a"]);
});


test("stale historical proof archive admits only unchanged overdue original evidence",()=>{
 const r=fixture(),p=r.error_messages[HISTORICAL_PROOF];
 const later=at+25*3600000;
 assert.equal(unusedExpiredPreDueQualification(entry(r),at),false);
 assert.equal(unusedExpiredPreDueQualification(entry(r),later),true);
 for(const mutate of [x=>x.studio_scheduled_at="2026-11-20T12:01:00Z",x=>x.output_caption="changed",x=>x.error_messages.Publish_Attempt_Count=3,x=>x.error_messages[HISTORICAL_RECEIPT]={state:"pending_commit"},x=>x.error_messages[HISTORICAL_PROOF].scope_source="unknown",x=>x.error_messages[HISTORICAL_PROOF].technical.full_decode=false]){
 const y=structuredClone(r);mutate(y);assert.equal(unusedExpiredPreDueQualification(entry(y),later),false);
 }
});


test("expired proof archive gets alternating recovery ticks even when future bookings remain",()=>{
 const future={entry:entry(fixture())};future.entry.row.scheduled_post_date=new Date(at+3600000).toISOString();
 const overdue={entry:entry(fixture())},expired=["a","b"];
 assert.equal(shouldDrainExpiredProofs([future],expired,100,at),true);
 assert.equal(shouldDrainExpiredProofs([future],expired,101,at),false);
 assert.equal(shouldDrainExpiredProofs([overdue,future],expired,100,at),false);
 assert.equal(shouldDrainExpiredProofs([],expired,101,at),true);
 assert.equal(shouldDrainExpiredProofs([future],[],100,at),false);
});

test("exact legacy FB sentinel plans only after positive original media evidence; preserve other cooldowns and active provider operations",()=>{
 const r=fixture();delete r.error_messages[HISTORICAL_PROOF];
 Object.assign(r,{output_number:3694,airtable_record_id:"rec7ZzKmKkikllcKY",platform:"Facebook",platform_output_type:"Facebook Reel",studio_output_type:"Reel",publish_status:"Ready to Publish",youtube_scheduled_publish_at:null,publish_next_retry_at:"2099-01-01T00:00:00Z"});
 Object.assign(r.error_messages,{Backlog_Prep_20261120_Prior_Retry_At:"",Studio_Publish_Dispatch_Note:"overdue-rescue: skipped: missing_slideshow_public_url",FB_Slideshow_Status:"Video Ready",FB_Slideshow_Public_URL:r.publish_asset_url,
 Studio_Overdue_Provider_Lane_V2_20261120:{lane:"prior_dispatch_no_exact_remote_id",new_upload_authorized:false,provider_visibility_proven:false},
 Studio_Overdue_Evidence_Audit_20261120:{category:"prior_dispatch_without_confirmed_remote_publication",provider_verification:"NOT VERIFIED",automatic_provider_retry_authorized:false}});
 const proof={version:"3096-historical-qualification-v1",authorization_comment:"7264651050",output_record_id:r.airtable_record_id,profile_record_id:profile,
 historical_nonpublication_proved:false,provider_disposition:"no_known_success_or_active_operation",source_commit:"a".repeat(40),workflow_run:"123456789",checked_at:new Date(at-60000).toISOString(),original_scheduled_at:r.scheduled_post_date,original_approval_at:r.error_messages.Review_Decision_At,media:historicalSnapshot(r),original_history:structuredClone(r.error_messages),technical:{original_approved_revision:true,full_decode:true,geometry_duration_audio:true,source_ownership:true,sha256:["b".repeat(64)]},legacy_fb_sentinel:{"provider_audit_run":"47464898922","original_retry_at":"2099-01-01T00:00:00Z","provider_scan_nonpublication_proved":false}};
 r.error_messages[HISTORICAL_PROOF]=proof;
 const e=entry(r);e.record.id=r.airtable_record_id;
 assert.equal(historicalLegacyFbSentinel(r,profile),true);
 assert.equal(planHistoricalMae(e,context).ok,true);
 assert.equal(r.publish_next_retry_at,"2099-01-01T00:00:00Z");
 assert.equal(historicalEvidence(e,at,{committed:true}).ok,false);
 for(const mutate of [x=>x.output_number=5915,x=>x.publish_next_retry_at="2026-12-31T00:00:00Z",x=>x.error_messages.Studio_Publish_Dispatch_Note="overdue-rescue: target=FBS2 | webhook=FAILED 502 | ap0=failed",x=>delete x.error_messages[HISTORICAL_PROOF].legacy_fb_sentinel,x=>x.error_messages.FB_Video_ID="existing",x=>x.error_messages.Publish_Locked_At="2026-11-20T07:15:14Z",x=>x.publish_hold_reason="owner hold",x=>x.error_messages[HISTORICAL_PROOF].technical.full_decode=false]){
   const bad=structuredClone(e);mutate(bad.row);bad.record.fields={...bad.record.fields,...bad.row.error_messages};
   assert.equal(planHistoricalMae(bad,context).ok,false);
 }
});

test("exact Brickell approved revision allows scheduling-only retry with no media or operation drift",()=>{
 const sha="bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78",url="https://media.chicagoshining.com/studio/previews/repairs/issue3096/brickell-shared-audio/"+sha+".mp4",file="1x4fGcVkVz4tgYnDRDVUSLqd2n_vnbJBN";
 const scope=[[11246,"rechGp2O1CBjGyetM","Instagram","Instagram Reel","2026-11-29T17:01:31.740Z","2026-11-29T19:21:00Z"],[11247,"recKuxwvLaWscxH96","Facebook","Facebook Reel","2026-11-29T17:01:34.699Z","2026-11-30T03:18:00Z"],[11249,"recgr10CGfPa5AsIM","YouTube","YouTube Short","2026-11-29T17:01:28.881Z","2026-11-30T03:01:00Z"]];
 for(const [n,rid,platform,type,approval,slot] of scope){
  const r=fixture(),p=r.error_messages[HISTORICAL_PROOF];
  Object.assign(r,{output_number:n,airtable_record_id:rid,content_profile_id:"65e9071a-d2fd-4898-88a4-111bf8a3bfb5",content_item_airtable_id:"recAdiURMeoS8VJnJ",platform,platform_output_type:type,publish_retry_eligible:false,publish_hold_reason:null,publish_next_retry_at:null,final_file_url:"https://drive.google.com/file/d/"+file+"/view",publish_asset_url:url,studio_preview_url:url,scheduled_post_date:slot,studio_scheduled_at:slot,youtube_scheduled_publish_at:platform==="YouTube"?slot:null});
  const a={authority:"supabase",actor_provenance:"authenticated_factory_submission",output_record_id:rid,profile_record_id:"recpNlNn6U6eq0M9r",request_id:"45cd739a-9cdb-4e1a-bd04-6a96c2e1168e",approved_at:approval,scheduled:true,published:false};
  const review={version:"3096-owner-reviewed-media-v1",approval_comment:"7432067657",review_provenance:"owner_chat_acceptance_not_authenticated_factory_submission",output_record_id:rid,candidate_bound:true,media_sha256:[sha],original_approval_at:approval,original_scheduled_at:slot,owner_accepted_at:"2026-12-05T04:44:37Z",source_verified_at:"2026-12-05T04:46:00Z",archives:[{file_id:file,sha256:sha}]};
  r.error_messages={Review_Decision_At:approval,SM_Factory_Supabase_Approval_Receipt:a,Studio_3096_Owner_Reviewed_Media_v1:review,Studio_3096_Brickell_Repair_Proof_v1:{archive_run:"47480305826",candidate_run:"47479590218",fence_run:"47480588147",sha256:sha,voice_verified:true,music_verified:true,visual_packet_identical:true,technical_hold_resolved:true,retry_remains_disabled:true}};
  Object.assign(p,{output_record_id:rid,profile_record_id:"recpNlNn6U6eq0M9r",original_scheduled_at:slot,original_approval_at:approval,checked_at:"2026-12-05T05:05:00Z",original_history:structuredClone(r.error_messages),media:historicalSnapshot(r),technical:{...p.technical,original_approved_revision:false,owner_reviewed_repair:structuredClone(review),sha256:[sha]}});
  r.error_messages[HISTORICAL_PROOF]=p;
  const exact=row=>{const e=entry(row);e.record.id=row.airtable_record_id;e.profileId="recpNlNn6U6eq0M9r";e.profileUuid=row.content_profile_id;return e;},now=Date.parse("2026-12-05T05:10:00Z");
  assert.equal(historicalReleasedStoryRetry(r),true,n);
  assert.equal(historicalEvidence(exact(r),now).ok,true,n);
  assert.equal(historicalEvidence(exact(r),now,{committed:true}).ok,false,n);
  for(const mutate of [x=>x.output_number=11248,x=>x.error_messages.Publish_Locked_By="owner",x=>x.error_messages.Studio_3096_Brickell_Repair_Proof_v1.music_verified=false,x=>x.publish_hold_reason="new hold",x=>x.publish_asset_url="https://media.chicagoshining.com/other.mp4",x=>x.error_messages[HISTORICAL_PROOF].technical.sha256=["0".repeat(64)]]){
   const x=structuredClone(r);mutate(x);assert.equal(historicalReleasedStoryRetry(x),false,n);assert.equal(historicalEvidence(exact(x),now).ok,false,n);
  }
 }
});

test("both exact owner-approved Reel revisions qualify for scheduling only, never a new provider action",()=>{
 const scope=[[11190,"recHAiu7VkP4VRiUI","Instagram","aa4b857d-e588-46aa-97ba-77cdd3c25dff","recH2iWwVquEQUtia","recF7UAn0LkMZZrWZ","b4380e5d-5c5e-457b-a541-80d5cdc7868d","2026-11-25T02:16:14.021Z","2026-12-04T11:31:00Z","8edcf0394c449b43ef7698b2679e71323c20fe9634aafd386a5764043222ea8e",null,"1haFjF3uB2zTV9QgIer4DebS3RbQa6wII","https://media.chicagoshining.com/studio/previews/repairs/issue3096/11190-duration/8edcf0394c449b43ef7698b2679e71323c20fe9634aafd386a5764043222ea8e.mp4"],[11194,"recgtoz6TcTHKgg00","Facebook","3d0d5221-9e53-4513-972c-67b70963a97d","rec9qS53G7HDoyCL5","recT2rbKX3MF7cVFU","870162cd-7e8c-44b8-9fce-3aecbb1cfe52","2026-11-25T02:07:30.130Z","2026-12-05T00:52:01.848Z","4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1",114,"1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9","https://media.chicagoshining.com/studio/previews/repairs/issue3096/11195/candidate-4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1.mp4"]];
 for(const [n,rid,platform,profileUuid,content,profileId,request,approval,slot,sha,prior,file,url] of scope){
 const r=fixture(),p=r.error_messages[HISTORICAL_PROOF];
 Object.assign(r,{output_number:n,airtable_record_id:rid,content_profile_id:profileUuid,content_item_airtable_id:content,platform,platform_output_type:platform+" Reel",studio_output_type:"Reel",publish_retry_eligible:false,publish_hold_reason:null,publish_next_retry_at:null,final_file_url:"https://drive.google.com/file/d/"+file+"/view",publish_asset_url:url,studio_preview_url:url,scheduled_post_date:slot,studio_scheduled_at:prior==null?slot:null,youtube_scheduled_publish_at:null});
 const a={authority:"supabase",actor_provenance:"authenticated_factory_submission",output_record_id:rid,profile_record_id:profileId,request_id:request,approved_at:approval,scheduled:true,published:false};
 const review={version:"3096-owner-reviewed-media-v1",approval_comment:"7432459593",review_provenance:"owner_chat_acceptance_not_authenticated_factory_submission",output_record_id:rid,candidate_bound:true,media_sha256:[sha],original_approval_at:approval,original_scheduled_at:slot,owner_accepted_at:"2026-12-05T05:14:19Z",source_verified_at:"2026-12-05T05:17:53Z",archives:[{file_id:file,sha256:sha}]};
 r.error_messages={Review_Decision_At:approval,SM_Factory_Supabase_Approval_Receipt:a,Studio_3096_Owner_Reviewed_Media_v1:review,Studio_3096_Two_Reel_Repair_Proof_v1:{archive_run:"47483016524",candidate_run:"47481557546",fence_run:"47483110000",sha256:sha,prior_expired_reservation_generation:prior,voice_verified:true,music_verified:true,scene_order_preserved:true,technical_hold_resolved:true,retry_remains_disabled:true}};
 Object.assign(p,{output_record_id:rid,profile_record_id:profileId,original_scheduled_at:slot,original_approval_at:approval,checked_at:"2026-12-05T05:45:00Z",original_history:structuredClone(r.error_messages),media:historicalSnapshot(r),technical:{...p.technical,original_approved_revision:false,owner_reviewed_repair:structuredClone(review),sha256:[sha]}});r.error_messages[HISTORICAL_PROOF]=p;
 const exact=row=>{const e=entry(row);e.record.id=row.airtable_record_id;e.profileId=profileId;e.profileUuid=profileUuid;return e;},now=Date.parse("2026-12-05T05:50:00Z");
 assert.equal(historicalReleasedStoryRetry(r),true,n);assert.equal(historicalEvidence(exact(r),now).ok,true,n);assert.equal(historicalEvidence(exact(r),now,{committed:true}).ok,false,n);
 for(const mutate of [x=>x.output_number=0,x=>x.error_messages.Publish_Locked_By="owner",x=>x.error_messages.Studio_3096_Two_Reel_Repair_Proof_v1.music_verified=false,x=>x.error_messages.Studio_3096_Two_Reel_Repair_Proof_v1.prior_expired_reservation_generation=999,x=>x.publish_hold_reason="new hold",x=>x.publish_asset_url="https://media.chicagoshining.com/other.mp4",x=>x.error_messages[HISTORICAL_PROOF].technical.sha256=["0".repeat(64)]]){const x=structuredClone(r);mutate(x);assert.equal(historicalReleasedStoryRetry(x),false,n);assert.equal(historicalEvidence(exact(x),now).ok,false,n);}
 }
});


test("exact Chicago Story 9698 may follow companion Reel beyond shared 30-day suggest horizon",()=>{
 const r=fixture(),p=r.error_messages[HISTORICAL_PROOF];
 Object.assign(r,{output_number:9698,airtable_record_id:"reckXdYRLQwD7TIRh",content_item_airtable_id:"rectSe2AYPXEhzipZ",platform:"Instagram",platform_output_type:"Instagram Story",studio_output_type:"Story",youtube_scheduled_publish_at:null});
 r.error_messages.Output_Notes="Companion 10-second Story teaser. After the matching Instagram main post is live, attach that post URL as the Story link.";
 const bag={...r.error_messages};delete bag[HISTORICAL_PROOF];
 Object.assign(p,{output_record_id:r.airtable_record_id,media:historicalSnapshot(r),original_history:structuredClone(bag)});
 const e=entry(r);e.record.id=r.airtable_record_id;
 const due=new Date(at+37*86400000).toISOString();
 const main={airtable_record_id:"rechzj3ciSq5yPR47",platform:"Instagram",platform_output_type:"Instagram Reel",content_item_airtable_id:r.content_item_airtable_id,content_profile_id:r.content_profile_id,published_at:null,platform_post_url:null,publish_status:"Ready to Schedule",review_status:"Approved",output_status:"Approved for Publishing",do_not_publish:false,auto_publish_enabled:true,publish_hold_reason:null,scheduled_post_date:due,studio_scheduled_at:due};
 assert.equal(historicalCompanionMainId(r),main.airtable_record_id);
 const floor=historicalCompanionFloor(r,main,at);assert.equal(floor.ok,true);assert.equal(floor.minimumMs,Date.parse(due)+600000);
 assert.equal(historicalCompanionPlanHorizon(r,30,floor.minimumMs,at),90);
 const plan=planHistoricalMae(e,{...context,companionMain:main});assert.equal(plan.ok,true,plan.reason);
 assert.ok(Date.parse(plan.scheduled_for)>=Date.parse(due)+600000);
 assert.ok(Date.parse(plan.scheduled_for)<=at+90*86400000);
 // Companion Stories sit 10 minutes after their Reel; the shared platform gap
 // must not treat that Reel as a blocker (live 9698 Retryable Failure).
 const companion=planHistoricalMae(e,{...context,companionMain:main,platformOccupiedMs:[Date.parse(due)],horizonDays:90});
 assert.equal(companion.ok,true,companion.reason);
 assert.equal(companion.scheduled_for,new Date(Date.parse(due)+600000).toISOString());
 const laneBlocked=planHistoricalMae(e,{...context,companionMain:main,platformOccupiedMs:[Date.parse(due)],laneOccupiedMs:[Date.parse(due)+600000],horizonDays:90});
 assert.equal(laneBlocked.ok,true,laneBlocked.reason);
 assert.ok(Date.parse(laneBlocked.scheduled_for)>Date.parse(due)+600000);
 const far=new Date(at+91*86400000).toISOString();
 assert.equal(planHistoricalMae(e,{...context,companionMain:{...main,scheduled_post_date:far,studio_scheduled_at:far}}).ok,false);
});

test("exact Ferry companion recovery reserves after matching canonical main and never outside horizon",()=>{
 const r=fixture(),p=r.error_messages[HISTORICAL_PROOF];
 Object.assign(r,{output_number:5727,airtable_record_id:"recZgLcR5l5kRyfCQ",content_item_airtable_id:"recOn3KJSaUJ9EsJH",platform:"Instagram",platform_output_type:"Instagram Story",studio_output_type:"Story",youtube_scheduled_publish_at:null});
 r.error_messages.Output_Notes="Companion 10-second Story teaser. After the matching Instagram main post is live, attach that post URL as the Story link.";
 const bag={...r.error_messages};delete bag[HISTORICAL_PROOF];
 Object.assign(p,{output_record_id:r.airtable_record_id,media:historicalSnapshot(r),original_history:structuredClone(bag)});
 const e=entry(r);e.record.id=r.airtable_record_id;
 const due=new Date(at+10*86400000).toISOString();
 const main={airtable_record_id:"recNq5PSnwtUw4JPU",platform:"Instagram",platform_output_type:"Instagram Reel",content_item_airtable_id:r.content_item_airtable_id,content_profile_id:r.content_profile_id,published_at:null,platform_post_url:null,publish_status:"Ready to Schedule",review_status:"Approved",output_status:"Approved for Publishing",do_not_publish:false,auto_publish_enabled:true,publish_hold_reason:null,scheduled_post_date:due,studio_scheduled_at:due};
 assert.equal(historicalCompanionMainId(r),main.airtable_record_id);
 assert.equal(historicalCompanionFloor(r,main,at).minimumMs,Date.parse(due)+600000);
 assert.equal(historicalEvidence(e,at).ok,true);
 const plan=planHistoricalMae(e,{...context,companionMain:main});assert.equal(plan.ok,true,plan.reason);assert.ok(Date.parse(plan.scheduled_for)>=Date.parse(due)+600000);assert.ok(Date.parse(plan.scheduled_for)<=at+30*86400000);
 for(const mutation of [{airtable_record_id:"recXXXXXXXXXXXXXX"},{content_item_airtable_id:"recXXXXXXXXXXXXXX"},{studio_scheduled_at:null},{publish_hold_reason:"owner hold"},{auto_publish_enabled:false}])assert.equal(planHistoricalMae(e,{...context,companionMain:{...main,...mutation}}).ok,false);
 assert.equal(planHistoricalMae(e,context).ok,false);
 const far=new Date(at+31*86400000).toISOString();assert.equal(planHistoricalMae(e,{...context,companionMain:{...main,scheduled_post_date:far,studio_scheduled_at:far}}).ok,false);
});


test("unready companion cannot starve independent qualified output or consume its checked marker",async()=>{
 const story=fixture(),p=story.error_messages[HISTORICAL_PROOF];
 Object.assign(story,{output_number:10666,airtable_record_id:"recEKHTkZGNeZcPQl",content_item_airtable_id:"recKaL0AZjd9ykK1r",platform:"Instagram",platform_output_type:"Instagram Story",studio_output_type:"Story",youtube_scheduled_publish_at:null});
 story.error_messages.Output_Notes="Companion 10-second Story teaser. After the matching Instagram main post is live, attach that post URL as the Story link.";
 const bag={...story.error_messages};delete bag[HISTORICAL_PROOF];Object.assign(p,{output_record_id:story.airtable_record_id,media:historicalSnapshot(story),original_history:structuredClone(bag)});
 const se=entry(story);se.record.id=story.airtable_record_id;
 const ordinary=entry(fixture()),entries=new Map([[story.airtable_record_id,se],[id,ordinary]]),objects=new Map(),attempts=[];
 const main={airtable_record_id:"recdWF4TeFQjPui5U",platform:"Instagram",platform_output_type:"Instagram Reel",content_item_airtable_id:story.content_item_airtable_id,content_profile_id:story.content_profile_id,published_at:null,platform_post_url:null,publish_status:"Ready to Schedule",review_status:"Approved",output_status:"Approved for Publishing",do_not_publish:false,auto_publish_enabled:true,publish_hold_reason:null,scheduled_post_date:new Date(at+86400000).toISOString(),studio_scheduled_at:null};
 const result=await runOutageMaeRebookCron({STUDIO_MEDIA:{get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}},STUDIO_3096_HISTORICAL_MAE_ENABLED:"true"},{
 horizonDays:30,now:()=>at,sourceOk:()=>true,healthy:()=>true,read:async ids=>new Map(ids.filter(x=>entries.has(x)).map(x=>[x,entries.get(x)])),laneEnabled:()=>true,
 rest:async q=>q.includes("airtable_record_id=eq."+main.airtable_record_id)?[main]:q.includes("error_messages->"+HISTORICAL_PROOF+"=not.is.null")?[...entries.keys()].map(airtable_record_id=>({airtable_record_id})):[],
 readLane:async ({content_profile_id,platform})=>({ok:true,schema:"studio.schedule-reservation-lane.1",lane:{content_profile_id,platform:platform.toLowerCase()},recent_reservations:[]}),
 recover:async rid=>{attempts.push(rid);return {rescheduled:true,scheduled_for:"2026-12-01T12:00:00Z"};}
 });
 assert.deepEqual(attempts,[id]);assert.equal(result.committed_count,1);
 assert.ok(![...objects.keys()].some(k=>k.includes("/checked/"+story.airtable_record_id+"/")));
 assert.ok(result.candidate_diagnostics.some(d=>d.output===10666&&d.reason==="historical_companion_main_future_slot_unverified"));
});

test("exact reviewed Miami future qualification admits only the accepted revision and original held date",()=>{
 const rid="recdWF4TeFQjPui5U",pr="recpNlNn6U6eq0M9r",sha="6948508ce434b20368b395ba1fec6e6472d27e892e17d16b9791f53c65c9e387",file="1fVRCV-aS2SjsrrkikQK-GUR_N6TwVc_X",now=Date.parse("2026-12-05T13:45:00Z");
 const row=fixture(),url="https://media.chicagoshining.com/studio/previews/repairs/issue3096/10676-morning-reel/"+sha+".mp4";
 Object.assign(row,{airtable_record_id:rid,output_number:10676,content_item_airtable_id:"recKaL0AZjd9ykK1r",platform:"Instagram",platform_output_type:"Instagram Reel",studio_output_type:"Reel",final_file_url:"https://drive.google.com/file/d/"+file+"/view",publish_asset_url:url,studio_preview_url:url,scheduled_post_date:"2027-01-07T10:30:00Z",studio_scheduled_at:null,youtube_scheduled_publish_at:null});
 const a={version:"3096-owner-reviewed-media-v1",approval_comment:"7438902101",review_provenance:"owner_chat_acceptance_not_authenticated_factory_submission",output_record_id:rid,candidate_bound:true,media_sha256:[sha],original_approval_at:"2026-11-17T18:38:06.249Z",original_scheduled_at:row.scheduled_post_date,owner_accepted_at:"2026-12-05T13:38:17Z",source_verified_at:"2026-12-05T13:41:32.456169Z",archives:[{sha256:sha,file_id:file}],original_final_file_url:"https://drive.google.com/file/d/original/view",source_archive_run:"47526305801",candidate_run:"47525622028"};
 row.error_messages={Review_Decision_At:a.original_approval_at,Studio_Publish_Dispatch_Note:"held until 2027-01-07T10:30:00.000Z",Studio_Publish_Dispatch_Count:1,Studio_Publish_Dispatch_At:"2026-11-17T18:38:09.489Z",Studio_3096_Owner_Reviewed_Media_v1:a};
 const p={version:"3159-predue-qualification-v1",authorization_scope:"3159-prevention-owner-directive",scope_source:"predue_canonical_future",output_record_id:rid,profile_record_id:pr,checked_at:"2026-12-05T13:41:32.456169Z",original_scheduled_at:row.scheduled_post_date,original_studio_scheduled_at:null,original_approval_at:a.original_approval_at,source_commit:"11c3958d68487090dd0d0b6a1eb703325d2995d9",workflow_run:"47526305801",historical_nonpublication_proved:false,provider_disposition:"no_known_success_or_active_operation",technical:{original_approved_revision:false,full_decode:true,geometry_duration_audio:true,source_ownership:true,sha256:[sha],owner_reviewed_repair:structuredClone(a)},media:historicalSnapshot(row),original_history:structuredClone(row.error_messages)};
 row.error_messages[HISTORICAL_PROOF]=p;
 const e=entry(row);e.profileId=pr;e.profileTimeZone="America/New_York";e.record.id=rid;e.record.fields.Content_Profile=[pr];
 assert.equal(exactReviewedFutureMiami(p),true);
 assert.equal(historicalEvidence(e,now).ok,true);
 const plan=planHistoricalMae(e,{nowMs:now,timeZone:"America/New_York",horizonDays:90,laneOccupiedMs:[],platformOccupiedMs:[],occupancyComplete:true});
 assert.equal(plan.ok,true,plan.reason);assert.equal(Date.parse(plan.scheduled_for),Date.parse(row.scheduled_post_date));
 for(const mutate of [p=>p.output_record_id="recAAAAAAAAAAAAAA",p=>p.original_scheduled_at="2027-01-08T10:30:00Z",p=>p.original_history.Studio_Publish_Dispatch_Count=2,p=>p.original_history.Studio_Publish_Dispatch_Note="webhook=ok",p=>p.technical.sha256=["a".repeat(64)],p=>p.original_history.Studio_3096_Owner_Reviewed_Media_v1.approval_comment="wrong",p=>p.media.publish_asset_url="https://media.chicagoshining.com/alternative.mp4"]){const wrong=structuredClone(p);mutate(wrong);assert.equal(exactReviewedFutureMiami(wrong),false);}
 const wrong=structuredClone(e);wrong.row.error_messages.Platform_Post_ID="positive-remote-id";assert.equal(historicalEvidence(wrong,now).ok,false);
});

test("#4874 projection and schedule differences are not provider activity",()=>{
 const now=Date.parse("2027-02-01T12:00:00Z"),same=(k,a,b)=>assert.deepEqual(historicalFieldValue(k,a,b,now),a,k);
 same("_runner_record_projection","v1",undefined);
 same("_airtable_links",{Content_Item:"recabcdefghijklmn"},undefined);
 same("Scheduled_Post_Date","2026-11-26T16:40:00Z","2027-01-30 16:30:00+00");
 same("Publish_Retry_Eligible",false,true);
 same("Publish_Status","Ready to Schedule","Ready to Publish");
 same("IG_Carousel_Next_Retry_At","2026-11-25T21:45:00+00:00","2026-11-25 21:45:00+00");
 same("IG_Carousel_Next_Retry_At",null,"2026-11-19 00:33:13+00");
 same("IG_Carousel_Status","Assets Ready","Ready for Asset Prep");
});
test("#4874 real changes to the saved history still count",()=>{
 const now=Date.parse("2027-02-01T12:00:00Z"),live=(k,a,b)=>assert.deepEqual(historicalFieldValue(k,a,b,now),b,k);
 live("Publish_Attempt_Count",2,3);
 live("Last_Publish_Attempt_At","2026-11-18T10:30:52Z","2027-01-18T10:30:52Z");
 live("Last_Publish_Attempt_At",null,"2026-11-19 00:33:13+00");
 live("IG_Carousel_Parent_Container_ID","","18117294050139610");
 live("Platform_Post_ID",null,"123");
 live("IG_Carousel_Next_Retry_At",null,"2027-03-01 00:00:00+00");
 live("IG_Carousel_Status","Assets Ready","Children Processing");
 live("IG_Carousel_Status","Published","Ready for Asset Prep");
 live("_airtable_links",{Content_Item:"a"},{Content_Item:"b"});
});
