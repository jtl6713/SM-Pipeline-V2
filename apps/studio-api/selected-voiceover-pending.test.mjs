import test from "node:test";
import assert from "node:assert/strict";
import {verifiedPreparedDraft,exhaustedSelectedVoRecovery,recoverExhaustedSelectedVo,buildSelectedVoIntent, selectedVoIntentMatches, runSelectedVoPending, runSelectedVoPendingTurn, writeSelectedVoIntent, SELECTED_VO_PENDING, selectedVoPreparationReceipts, appendSelectedVoPreparation, selectedVoPreparedAssetMatches, selectedVoPreparationEqual, selectedVoRetryDecision, selectedVoWatermarkFailure, selectedVoPreparationError, selectedVoOwnerReviewedSource} from "./selected-voiceover-pending.mjs";
const rec=n=>"rec"+String(n).padStart(14,"0");
const ids=[1,2,3,4,5,6].map(rec),profile=rec(7);
const authorization={authorized:true,user:{record_id:rec(8)},organization:{record_id:rec(9)},email:"operator@example.test",permissions:{ideas_promote:true,production_configure:true}};
const idea={id:rec(10),fields:{Candidate_Status:"Generated",Studio_Matched_Media_Assets:ids,Content_Profile:[profile],Studio_Photo_Wait_Status:"Not Needed"}};
const intent=buildSelectedVoIntent({idea,authorization,ids,profileId:profile,id:"aabbccdd-1234-4abc-8abc-123456789012",now:"2026-12-06T00:00:00Z"});
test("durable intent is exact and bound to the verified operator",()=>{
 assert.deepEqual(intent.selected_ids,ids);
 assert.equal(selectedVoIntentMatches(intent,authorization,ids,idea.id,profile),true);
 assert.equal(selectedVoIntentMatches(intent,{...authorization,user:{record_id:rec(99)}},ids,idea.id,profile),false);
 assert.equal(selectedVoIntentMatches(intent,authorization,ids.slice(1),idea.id,profile),false);
 assert.throws(()=>buildSelectedVoIntent({idea:{...idea,fields:{...idea.fields,Studio_Hold_At:"now"}},authorization,ids,profileId:profile,id:intent.id,now:intent.queued_at}));
});
function fixture({auth=authorization,shape=()=>idea,execute}={}){
 let row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{[SELECTED_VO_PENDING]:{...intent}},updated_at:"2026-12-06T00:00:00Z",production_mode:null,production_source:null};
 let calls=0,nowMs=Date.parse(intent.queued_at);
 const rest=async(env,path,opts)=>{if(opts?.method==="PATCH"){assert.match(path,/updated_at=eq/);row={...row,...opts.body};return [row];}return [row];};
 const deps={rest,shape,now:()=>nowMs,authorize:async()=>auth,execute:async(...args)=>{calls++;return execute?.(...args)??new Response(JSON.stringify({pending_admission:true,admission_reason:"capacity_or_circuit"}),{status:202});}};
 return {deps,get:()=>row.payload[SELECTED_VO_PENDING],calls:()=>calls,advance:ms=>{nowMs+=ms;}};
}
test("capacity denial retains queued receipt; subsequent minute can resume same exact request",async()=>{
 const f=fixture();
 assert.equal((await runSelectedVoPending({},f.deps)).status,"queued");
 assert.equal(f.get().id,intent.id);assert.deepEqual(f.get().selected_ids,ids);
 assert.equal(f.get().attempts,0);
 assert.equal(f.get().admission_detail,"capacity_or_circuit");
 assert.ok(Number.isFinite(Date.parse(f.get().last_attempt_at)));
 assert.equal((await runSelectedVoPending({},f.deps)).status,"queued");
 assert.equal(f.calls(),2);
});
test("changed hold, selected assets or operator permission prevents heavy work",async()=>{
 for(const cfg of [{shape:()=>({...idea,fields:{...idea.fields,Candidate_Status:"On Hold"}})},{shape:()=>({...idea,fields:{...idea.fields,Studio_Matched_Media_Assets:ids.slice(1)}})},{auth:{...authorization,permissions:{}}}]){
  const f=fixture(cfg);assert.equal((await runSelectedVoPending({},f.deps)).status,"blocked");assert.equal(f.calls(),0);
 }
});
test("unknown service failure has bounded retries; a successful handoff is not reported as waiting",async()=>{
 const f=fixture({execute:()=>{throw Error("service unavailable");}});
 for(let i=0;i<2;i++){assert.equal((await runSelectedVoPending({},f.deps)).status,"queued");f.advance(30*60000);}
 assert.equal((await runSelectedVoPending({},f.deps)).status,"blocked");assert.equal(f.get().attempts,3);
 assert.equal(f.get().reason,"service_recovery_exhausted");
 const ok=fixture({execute:()=>new Response(JSON.stringify({automatic_selected_media:true,queued:true}),{status:202})});
 assert.equal((await runSelectedVoPending({},ok.deps)).status,"accepted");
});

test("misconfigured or unauthorized broker is not mislabeled as a capacity wait",async()=>{
 const f=fixture({execute:()=>new Response(JSON.stringify({pending_admission:true,admission_reason:"broker_auth_denied"}),{status:202})});
 assert.equal((await runSelectedVoPending({},f.deps)).status,"blocked");
 assert.equal(f.get().reason,"admission_configuration_requires_review");
 const transient=fixture({execute:()=>new Response(JSON.stringify({pending_admission:true,admission_reason:"broker_timeout"}),{status:202})});
 for(let i=0;i<5;i++){assert.equal((await runSelectedVoPending({},transient.deps)).status,"queued");transient.advance(30*60000);}
 assert.equal((await runSelectedVoPending({},transient.deps)).status,"blocked");
 assert.equal(transient.get().attempts,6);assert.equal(transient.get().reason,"service_recovery_exhausted");
});
test("queue acceptance requires exact persisted actor and photo receipt",async()=>{
 const row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{},updated_at:intent.queued_at,production_mode:null,production_source:null};
 for(const wrong of [{actor_id:rec(99)},{selected_ids:ids.slice(1)}]){
  const rest=async()=>[{...row,payload:{[SELECTED_VO_PENDING]:{...intent,...wrong}}}];
  await assert.rejects(()=>writeSelectedVoIntent({},rest,row,intent),/changed while saving/);
 }
});


test("unconfirmed recovery checkpoint defers without exhausting retries",async()=>{
 const f=fixture({execute:()=>new Response(JSON.stringify({pending_admission:true,admission_reason:"recovery_probe_unconfirmed"}),{status:202})});
 for(let i=0;i<4;i++)assert.equal((await runSelectedVoPending({},f.deps)).status,"queued");
 assert.equal(f.get().attempts,0);assert.equal(f.get().admission_detail,"recovery_probe_unconfirmed");
});


test("#4090 exact existing intent identity becomes the new ordered-selection revision",async()=>{
 assert.equal(intent.selection_revision,intent.id);
 assert.equal(selectedVoIntentMatches({...intent,selection_revision:"foreign"},authorization,ids,idea.id,profile),false);
 assert.equal(selectedVoIntentMatches(intent,authorization,[...ids].reverse(),idea.id,profile),false);
 const legacy=buildSelectedVoIntent({idea,authorization,ids,profileId:profile,id:intent.id,now:intent.queued_at,orderedSelection:false});
 assert.equal(legacy.selection_revision,undefined);
 assert.equal(selectedVoIntentMatches(legacy,authorization,ids,idea.id,profile),true);
 const row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{},updated_at:intent.queued_at,production_mode:null,production_source:null};
 const rest=async()=>[{...row,payload:{[SELECTED_VO_PENDING]:{...intent,selection_revision:undefined}}}];
 await assert.rejects(()=>writeSelectedVoIntent({},rest,row,intent),/changed while saving/);
});


test("#4090 stale attempt cannot overwrite a reauthorized same-revision intent",async()=>{
 const row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{[SELECTED_VO_PENDING]:intent},updated_at:intent.queued_at,production_mode:null,production_source:null};
 const newer={...row,payload:{[SELECTED_VO_PENDING]:{...intent,queued_at:"2026-12-06T00:10:00Z"}},updated_at:"2026-12-06T00:10:00Z"};
 let reads=0,writes=0;
 const rest=async(env,path,opts)=>{if(opts?.method==="PATCH"){writes++;throw Error("stale write");}return [reads++===0?row:newer];};
 const result=await runSelectedVoPending({}, {rest,shape:()=>idea,authorize:async()=>authorization,execute:async()=>{throw Error("service unavailable");}});
 assert.equal(result.status,"changed");
 assert.equal(writes,0);
});


test("#4090 prepared photos survive failed sixth photo and exact same draft resumes only missing work", async()=>{
 const requestId=rec(77);
 const asset=(id,i)=>({id:"prepared-"+i,media_asset_record_id:id,order:i+1,google_drive_file_id:"drive-"+i,
   source_google_drive_file_id:"source-"+i,media_kind:"photo",authoritative_storage:"google_drive",
   mime_type:"image/jpeg",size_bytes:1000+i,description:"watermarked"});
 let row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{[SELECTED_VO_PENDING]:intent},updated_at:intent.queued_at,production_mode:null,production_source:null};
 let saves=0;
 const rest=async(env,path,opts)=>{assert.match(path,/updated_at=eq/);saves++;row={...row,...opts.body};return [JSON.parse(JSON.stringify(row))];};
 for(let i=0;i<5;i++) await writeSelectedVoIntent({},rest,row,appendSelectedVoPreparation(row.payload[SELECTED_VO_PENDING],requestId,asset(ids[i],i)));
 const resumed=JSON.parse(JSON.stringify(row.payload[SELECTED_VO_PENDING]));
 const cached=selectedVoPreparationReceipts(resumed,requestId);
 assert.equal(cached.length,5);
 assert.deepEqual(cached.map(a=>a.media_asset_record_id),ids.slice(0,5));
 assert.equal(row.status,"Generated");
 assert.equal(row.payload.Studio_Selected_VO_Receipt,undefined);
 assert.equal(saves,5);
 let prepared=0;
 for(let i=0;i<ids.length;i++){
  const actual=asset(ids[i],i);
  if(cached[i]) {assert.equal(selectedVoPreparedAssetMatches(cached[i],actual),true);continue;}
  prepared++;
  await writeSelectedVoIntent({},rest,row,appendSelectedVoPreparation(row.payload[SELECTED_VO_PENDING],requestId,actual));
 }
 assert.equal(prepared,1);assert.equal(saves,6);
 assert.deepEqual(selectedVoPreparationReceipts(row.payload[SELECTED_VO_PENDING],requestId).map(a=>a.media_asset_record_id),ids);
 assert.equal(row.status,"Generated");
 assert.throws(()=>selectedVoPreparationReceipts(resumed,rec(78)),/draft/);
 assert.throws(()=>selectedVoPreparationReceipts({...resumed,selected_ids:[...ids].reverse()},requestId),/ordered/);
 assert.throws(()=>appendSelectedVoPreparation(resumed,requestId,asset(ids[0],0)),/order/);
 assert.equal(selectedVoPreparedAssetMatches(cached[0],{...cached[0],google_drive_file_id:"changed"}),false);
 assert.equal(selectedVoPreparedAssetMatches(cached[0],{...cached[0],source_google_drive_file_id:"changed"}),false);
 assert.equal(selectedVoPreparedAssetMatches(cached[0],{...cached[0],description:"changed"}),false);
 assert.equal(selectedVoPreparationEqual({a:1,b:2},{b:2,a:1}),true);
});

test("#4090 ambiguous checkpoint write cannot be credited without exact readback",async()=>{
 const requestId=rec(77);
 const asset={id:"prepared",media_asset_record_id:ids[0],order:1,google_drive_file_id:"drive",media_kind:"photo",authoritative_storage:"google_drive"};
 const row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{[SELECTED_VO_PENDING]:intent},updated_at:intent.queued_at,production_mode:null,production_source:null};
 const next=appendSelectedVoPreparation(intent,requestId,asset);
 for(const wrong of [intent,{...next,preparation:{...next.preparation,assets:[{...asset,google_drive_file_id:"wrong"}]}}]){
  await assert.rejects(()=>writeSelectedVoIntent({},async()=>[{...row,payload:{[SELECTED_VO_PENDING]:wrong}}],row,next),/changed while saving/);
 }
});


test("#4090 transient cooldown defers the same intent and resumes after dependency recovers",async()=>{
 let unavailable=true;
 const f=fixture({execute:()=>unavailable?new Response(JSON.stringify({error:"service unavailable"}),{status:503}):new Response(JSON.stringify({automatic_selected_media:true,queued:true}),{status:202})});
 assert.equal((await runSelectedVoPending({},f.deps)).reason,"service_retry");
 assert.equal(f.get().attempts,1);
 assert.equal(f.get().next_attempt_at,"2026-12-06T00:01:00.000Z");
 assert.equal(f.get().id,intent.id);
 assert.equal((await runSelectedVoPending({},f.deps)).status,"cooldown");
 assert.equal(f.calls(),1);
 unavailable=false;
 f.advance(60000);
 assert.equal((await runSelectedVoPending({},f.deps)).status,"accepted");
 assert.equal(f.calls(),2);
});
test("#4090 due discovery excludes sleeping rows at the database boundary",async()=>{
 let queried=false;
 const result=await runSelectedVoPending({},{
   now:()=>Date.parse("2026-12-06T00:00:00Z"),
   rest:async(env,path)=>{queried=true;assert.match(path,/next_attempt_at\.is\.null/);assert.match(decodeURIComponent(path),/next_attempt_at\.lte\.2026-12-06T00:00:00\.000Z/);assert.match(path,/order=updated_at.asc&limit=1/);return [];},
   shape:()=>{throw Error("no row");},authorize:()=>{throw Error("no row");},execute:()=>{throw Error("no row");},
 });
 assert.equal(queried,true);assert.deepEqual(result,{examined:0});
});
test("#4090 known dependency failures stay technical; true conflicts still stop immediately",()=>{
 for(const status of [408,425,429,502,503,504]){
   const decision=selectedVoRetryDecision(intent,{status,nowMs:Date.parse(intent.queued_at)});
   assert.equal(decision.blocked,false);assert.equal(decision.reason,"service_retry");assert.ok(decision.nextAttempt);
   const exhausted=selectedVoRetryDecision({...intent,attempts:5},{status,nowMs:0});
   assert.equal(exhausted.blocked,true);assert.equal(exhausted.reason,"service_recovery_exhausted");
 }
 for(const status of [400,401,403,409,422]){
   const decision=selectedVoRetryDecision(intent,{status,nowMs:0});
   assert.equal(decision.blocked,true);assert.equal(decision.reason,"review_required");assert.equal(decision.nextAttempt,null);
 }
 assert.equal(selectedVoRetryDecision(intent,{leaseLost:true,nowMs:0}).blocked,false);
});
test("#4090 stale retry outcome cannot overwrite another cron result",async()=>{
 const row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{[SELECTED_VO_PENDING]:intent},updated_at:intent.queued_at,production_mode:null,production_source:null};
 const newer={...row,payload:{[SELECTED_VO_PENDING]:{...intent,attempts:1,last_attempt_at:"2026-12-06T00:01:00Z",next_attempt_at:"2026-12-06T00:02:00Z"}}};
 let reads=0,writes=0;
 const rest=async(env,path,opts)=>{if(opts?.method==="PATCH"){writes++;throw Error("stale write");}return [reads++===0?row:newer];};
 const result=await runSelectedVoPending({}, {rest,shape:()=>idea,authorize:async()=>authorization,execute:async()=>{throw Object.assign(Error("unavailable"),{status:503});}});
 assert.equal(result.status,"changed");assert.equal(writes,0);
});

test("#4273 explicit saved photo wait and durable intent are committed atomically",async()=>{
 const row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{Studio_Photo_Wait_Status:"Waiting",Production_Config_Notes:"preserve"},updated_at:intent.queued_at,production_mode:null,production_source:null};
 let calls=0;
 const rest=async(env,path,opts)=>{calls++;assert.match(path,/updated_at=eq/);assert.equal(opts.body.payload.Studio_Photo_Wait_Status,"Not Needed");assert.equal(opts.body.payload.Production_Config_Notes,"preserve");return [{...row,...opts.body}];};
 const result=await writeSelectedVoIntent({},rest,row,intent,{releasePhotoWait:true});
 assert.equal(result.payload[SELECTED_VO_PENDING].id,intent.id);assert.equal(result.status,"Generated");assert.equal(calls,1);
 await assert.rejects(()=>writeSelectedVoIntent({},rest,{...row,payload:{...row.payload,[SELECTED_VO_PENDING]:intent}},intent,{releasePhotoWait:true}),/Photo wait changed/);
 assert.equal(calls,1);
 await assert.rejects(()=>writeSelectedVoIntent({},async()=>[{...row,payload:{...row.payload,[SELECTED_VO_PENDING]:intent}}],row,intent,{releasePhotoWait:true}),/changed while saving/);
});


test("queue intake atomically saves and verifies its effective destination route (#4378)",async()=>{
 const route={content_type:"Vertical Short Video",platforms:["Instagram","Facebook","TikTok","YouTube"]};
 const row={airtable_record_id:idea.id,content_profile_id:"profile-uuid",status:"Generated",payload:{Studio_Matched_Media_Assets:ids},updated_at:intent.queued_at,production_mode:null,production_source:null};
 let committed;
 const rest=async(env,path,opts)=>{assert.match(path,/updated_at=eq/);committed={...row,...opts.body};return [committed];};
 const saved=await writeSelectedVoIntent({},rest,row,intent,{productionRoute:route});
 assert.equal(saved.payload.Production_Content_Type,route.content_type);
 assert.deepEqual(saved.payload.Production_Target_Platforms,route.platforms);
 assert.deepEqual(saved.payload.Studio_Matched_Media_Assets,ids);
 assert.equal(saved.payload[SELECTED_VO_PENDING].id,intent.id);
 await assert.rejects(()=>writeSelectedVoIntent({},rest,saved,intent,{productionRoute:route}),/route is not verified/);
 const wrong=async(env,path,opts)=>[{...row,...opts.body,payload:{...opts.body.payload,Production_Target_Platforms:[]}}];
 await assert.rejects(()=>writeSelectedVoIntent({},wrong,row,intent,{productionRoute:route}),/changed while saving/);
 const retry={...intent,attempts:1};
 const verified=await writeSelectedVoIntent({},rest,saved,retry);
 assert.equal(verified.payload.Production_Content_Type,route.content_type);
 assert.deepEqual(verified.payload.Production_Target_Platforms,route.platforms);
});


test("#4384 unavailable visual screening retries same intent; genuine overlay is never accepted",async()=>{
 const transient={status:422,message:"Asset held for third-party overlay review (review): QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW [none]; Visual screening unavailable or inconclusive; frames_checked=0. No branded derivative was created."};
 const genuine={status:422,message:"Asset held for third-party overlay review (blocked): QA-ASSET-THIRD-PARTY-OVERLAY: BLOCKED [watermark]; stock watermark at lower right; frames_checked=1. No branded derivative was created."};
 const ambiguous={status:422,message:"Asset held for third-party overlay review (review): QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW [none]; possible corner logo; frames_checked=1."};
 assert.deepEqual(selectedVoWatermarkFailure(transient),{code:"visual_screen_unavailable",status:503});
 for(const error of [genuine,ambiguous]) assert.deepEqual(selectedVoWatermarkFailure(error),{code:"overlay_review",status:409});
 assert.deepEqual(selectedVoWatermarkFailure({status:503}),{code:"watermark_service_failed",status:503});
 const make=error=>fixture({execute:()=>{const f=selectedVoWatermarkFailure(error);throw selectedVoPreparationError(f.code,ids[2],f.status);}});
 const retry=make(transient);
 assert.equal((await runSelectedVoPending({},retry.deps)).status,"queued");
 assert.equal(retry.get().id,intent.id);assert.deepEqual(retry.get().selected_ids,ids);
 assert.deepEqual(retry.get().preparation_failure,{code:"visual_screen_unavailable",asset_id:ids[2],position:3});
 assert.ok(retry.get().next_attempt_at);
 const block=make(genuine);
 assert.equal((await runSelectedVoPending({},block.deps)).status,"blocked");
 assert.deepEqual(block.get().preparation_failure,{code:"overlay_review",asset_id:ids[2],position:3});
 assert.equal(block.get().next_attempt_at,null);
});


test("owner-reviewed exact selected source may skip repeated AI overlay screening, never other assets or revisions",()=>{
 const drives=ids.map((_,i)=>"sourceDrive-"+String(i+1));
 const pending={...intent,status:"queued",operator_overlay_release:{
   schema:"studio.selected-vo-operator-overlay-release.1",
   actor_id:intent.actor_id,selection_revision:intent.selection_revision,
   idea_id:intent.idea_id,profile_id:intent.profile_id,
   approved_at:"2026-12-10T23:40:00Z",selected_ids:[...ids],source_drive_ids:drives,
 }};
 const input={assetId:ids[2],order:3,driveId:drives[2],catalogEligible:true,catalogOverlayHold:false};
 assert.equal(selectedVoOwnerReviewedSource(pending,input),true);
 for(const [property,value] of [["assetId",ids[3]],["order",4],["driveId","different-master"],["catalogEligible",false],["catalogOverlayHold",true]])
   assert.equal(selectedVoOwnerReviewedSource(pending,{...input,[property]:value}),false,property);
 for(const p of [
   {...pending,status:"blocked"},
   {...pending,operator_overlay_release:{...pending.operator_overlay_release,selection_revision:"changed"}},
   {...pending,operator_overlay_release:{...pending.operator_overlay_release,actor_id:rec(99)}},
   {...pending,operator_overlay_release:{...pending.operator_overlay_release,selected_ids:[...ids].reverse()}},
   {...pending,operator_overlay_release:{...pending.operator_overlay_release,source_drive_ids:[...drives].reverse()}},
   {...pending,operator_overlay_release:null},
 ]) assert.equal(selectedVoOwnerReviewedSource(p,input),false);
});

test("#4615 only identified exhausted transient faults receive one bounded same-intent recovery epoch",()=>{
 const now=Date.parse(intent.queued_at)+3600000;
 const prior={...intent,status:"blocked",reason:"service_recovery_exhausted",attempts:6,last_attempt_at:intent.queued_at,admission_detail:"broker_timeout"};
 const next=exhaustedSelectedVoRecovery(prior,now);
 assert.equal(next.id,prior.id);assert.equal(next.selection_revision,prior.selection_revision);
 assert.deepEqual(next.selected_ids,prior.selected_ids);assert.equal(next.attempts,0);
 assert.equal(next.automatic_recovery.prior_attempts,6);
 assert.equal(exhaustedSelectedVoRecovery({...next,status:"blocked",reason:prior.reason,attempts:6},now),null);
 for(const override of [{admission_detail:null},{reason:"review_required"},{attempts:3},{selection_revision:undefined},{preparation:{}},{recovery_probe:{}},{operator_overlay_release:{}},{preparation_failure:{code:"overlay_review"}},{admission_detail:"broker_auth_denied"},{last_attempt_at:new Date(now).toISOString()}])
   assert.equal(exhaustedSelectedVoRecovery({...prior,...override},now),null);
 const watermark={...prior,admission_detail:null,preparation_failure:{code:"visual_screen_unavailable"},last_service_status:503};
 assert.ok(exhaustedSelectedVoRecovery(watermark,now));
 assert.equal(exhaustedSelectedVoRecovery({...watermark,last_service_status:null},now),null);
});
test("#4615 recovery requires exact authorization and current asset/owner verification and a canonical CAS",async()=>{
 const now=Date.parse(intent.queued_at)+3600000;
 const prior={...intent,status:"blocked",reason:"service_recovery_exhausted",attempts:6,last_attempt_at:intent.queued_at,admission_detail:"broker_timeout"};
 let row={airtable_record_id:idea.id,content_profile_id:"fixture",status:"Generated",payload:{[SELECTED_VO_PENDING]:prior},updated_at:intent.queued_at,production_mode:null,production_source:null};
 let writes=0,permitted=false,auth=authorization;
 const rest=async(_env,path,opts)=>{
   if(opts?.method==="PATCH"){assert.match(path,/updated_at=eq/);writes++;row={...row,...opts.body};return [row];}
   return [row];
 };
 const deps={rest,shape:()=>idea,authorize:async()=>auth,verify:async()=>permitted,now:()=>now};
 assert.equal((await recoverExhaustedSelectedVo({},deps)).examined,0);assert.equal(writes,0);
 permitted=true;auth={...authorization,user:{record_id:rec(999)}};
 assert.equal((await recoverExhaustedSelectedVo({},deps)).examined,0);assert.equal(writes,0);
 auth=authorization;
 assert.equal((await recoverExhaustedSelectedVo({},deps)).status,"rearmed");assert.equal(writes,1);
 assert.equal(row.payload[SELECTED_VO_PENDING].id,intent.id);
 assert.equal((await recoverExhaustedSelectedVo({},deps)).examined,0);assert.equal(writes,1);
});

test("#4615 exact catalog review identifies the selected asset, name and position",async()=>{
 const f=fixture({execute:()=>{throw selectedVoPreparationError("asset_rights_unverified",ids[2],409,"Museum photo 3");}});
 assert.equal((await runSelectedVoPending({},f.deps)).status,"blocked");
 assert.equal(f.get().reason,"review_required");
 assert.deepEqual(f.get().preparation_failure,{code:"asset_rights_unverified",asset_id:ids[2],position:3,asset_name:"Museum photo 3"});
 const unrelated=fixture({execute:()=>{throw selectedVoPreparationError("asset_missing",rec(999),409,"Unrelated");}});
 await runSelectedVoPending({},unrelated.deps);
 assert.deepEqual(unrelated.get().preparation_failure,{code:"asset_missing",asset_id:null,position:null});
});
test("#4615 unknown request review never invents a bad photo or exposes raw error",async()=>{
 const f=fixture({execute:()=>{throw Object.assign(Error("private provider response"),{status:409});}});
 assert.equal((await runSelectedVoPending({},f.deps)).status,"blocked");
 assert.deepEqual(f.get().preparation_failure,{code:"request_review_unverified",asset_id:null,position:null});
 assert.ok(!JSON.stringify(f.get()).includes("private provider response"));
});

test("one prepared 503 resume retains the original revision, script, photos and draft",async()=>{
 const request_id=rec(19), now=Date.parse(intent.queued_at)+3600000;
 const assets=ids.map((media_asset_record_id,i)=>({media_asset_record_id,id:"photo"+i,order:i+1,google_drive_file_id:"drive"+i,media_kind:"photo",authoritative_storage:"google_drive"}));
 const prior={...intent,status:"blocked",reason:"service_recovery_exhausted",attempts:6,last_attempt_at:intent.queued_at,last_service_status:503,
  preparation:{schema:"studio.selected-vo.preparation.1",revision:intent.id,request_id,assets}};
 const current={...idea,fields:{...idea.fields,Studio_Production_Mode:"automatic",Studio_Production_Source:"idea","Production Requests":[request_id]}};
 const segments=ids.map(asset_id=>({asset_id,suggested_visual:"park",voiceover_text:"view"}));
 const notes="[selected-vo-intake.1] "+ids.join(",")+"\n[selected-vo-revision.1] "+intent.id+"\n[timed-script] "+JSON.stringify({segments});
 const draft={id:request_id,fields:{Active:true,Master_Content_Type:"Vertical Short Video",Request_Status:"Draft",Content_Profile:[profile],Idea_Candidate:[idea.id],
  Studio_Output_Plan_Status:"Needs Plan",Studio_Master_Asset_Status:"None",Studio_Master_Assets_JSON:"[]",
  Studio_Production_Job_JSON:"{}",Script_Mode:"Force exact",Voiceover_Mode:"Yes",Production_Notes:notes,Requested_Script:ids.map(()=>"view").join(" ")}};
 const next=exhaustedSelectedVoRecovery(prior,now);
 assert.equal(next.automatic_recovery.prepared_request_id,request_id);
 assert.equal(selectedVoRetryDecision(next,{status:503}).blocked,true);
 assert.equal(verifiedPreparedDraft(next,current,[draft]),true);
 assert.equal(verifiedPreparedDraft(next,current,[{...draft,fields:{...draft.fields,Content_Profile:[]}}]),true);
 for(const rows of [[],[draft,draft],[null],[{...draft,id:rec(45)}]])assert.equal(verifiedPreparedDraft(next,current,rows),false);
 for(const patch of [{Request_Status:"Ready"},{Requested_Script:"changed"},{Production_Notes:notes.replace(intent.id,"bad")},
   {Studio_Production_Job_JSON:'{"status":"running"}'},{Studio_Master_Assets_JSON:"[{}]"},{Content_Profile:[rec(90)]}])
   assert.equal(verifiedPreparedDraft(next,current,[{...draft,fields:{...draft.fields,...patch}}]),false);
 for(const patch of [{last_service_status:409},{preparation_failure:{code:"overlay_review"}},{preparation:{...prior.preparation,assets:assets.slice(1)}},
   {preparation:{...prior.preparation,assets:[...assets].reverse()}},{automatic_recovery:next.automatic_recovery}])
   assert.equal(exhaustedSelectedVoRecovery({...prior,...patch},now),null);
 let row={airtable_record_id:idea.id,content_profile_id:"fixture",status:"Generated",payload:{[SELECTED_VO_PENDING]:prior},updated_at:intent.queued_at,production_mode:"automatic",production_source:"idea"};
 let writes=0;
 const rest=async(_env,path,opts)=>{if(opts?.method==="PATCH"){writes++;row={...row,...opts.body};}return [row];};
 const deps={rest,shape:()=>current,authorize:async()=>authorization,verify:async(r,i,a,chosen,p)=>verifiedPreparedDraft(p,i,[draft]),now:()=>now};
 assert.equal((await recoverExhaustedSelectedVo({},deps)).status,"rearmed");
 assert.equal((await recoverExhaustedSelectedVo({},deps)).examined,0);
 assert.equal(writes,1);
 assert.deepEqual(row.payload[SELECTED_VO_PENDING].preparation,prior.preparation);
});

test("a confirmed acceptance wakes exactly that revision once without retrying intake on wake failure",async()=>{
 const requestId=rec(555),f=fixture({execute:()=>new Response(JSON.stringify({automatic_selected_media:true,queued:true,production_request_id:requestId}),{status:202})});
 let wake=0;
 const result=await runSelectedVoPending({}, {...f.deps,onAccepted:async(identity,auth)=>{
  wake++;assert.equal(f.calls(),1);assert.deepEqual(identity,{idea_id:idea.id,request_id:requestId,selection_revision:intent.selection_revision});assert.equal(auth,authorization);
  throw Error("wake unavailable");
 }});
 assert.equal(wake,1);assert.equal(result.status,"accepted");assert.equal(f.calls(),1);
 const denied=fixture();await runSelectedVoPending({}, {...denied.deps,onAccepted:async()=>{throw Error("must never wake denied intent");}});
});


function followOnFixture({released=true,wakeSafe=true,stale=false,second=true,elapsed=1000,firstDenial=false,healthLost=false}={}){
 const secondIdea={...idea,id:rec(11)},secondIntent={...intent,idea_id:secondIdea.id,id:"aabbccdd-1234-4abc-8abc-123456789013",selection_revision:"aabbccdd-1234-4abc-8abc-123456789013"};
 const mk=(i,p)=>({airtable_record_id:i.id,content_profile_id:"profile-uuid",status:"Generated",payload:{[SELECTED_VO_PENDING]:p},updated_at:p.queued_at,production_mode:null,production_source:null});
 let rows=[mk(idea,intent),mk(secondIdea,secondIntent)],nowMs=Date.parse(intent.queued_at),reads=[],executed=[],wake=[];
 const rest=async(_,path,opts)=>{
  if(opts?.method==="PATCH"){rows[0]={...rows[0],...opts.body};return [rows[0]];}
  reads.push(path);
  if(path.includes("airtable_record_id=neq."))return stale?[rows[0]]:second?[rows[1]]:[];
  return [rows[0]];
 };
 const deps={rest,shape:r=>r.airtable_record_id===idea.id?idea:secondIdea,authorize:async()=>authorization,now:()=>nowMs,
  execute:async p=>{
    executed.push(p.idea_id);nowMs+=elapsed;
    if(firstDenial)return {response:new Response(JSON.stringify({pending_admission:true,admission_reason:"capacity_or_circuit"}),{status:202}),releaseConfirmed:false};
    return {response:new Response(JSON.stringify({automatic_selected_media:true,queued:true,production_request_id:rec(77)}),{status:202}),releaseConfirmed:released};
  },
  onAccepted:async identity=>{wake.push(identity.idea_id);return {continuationSafe:wakeSafe};}};
 return {deps,reads,executed,wake,options:{scheduledAt:Date.parse(intent.queued_at),now:()=>nowMs,healthy:()=>!healthLost||executed.length===0}};
}
test("a settled released intake and Ready wake can use one remaining sequential minute turn, never replaying the same Idea",async()=>{
 const f=followOnFixture(),r=await runSelectedVoPendingTurn({},f.deps,f.options);
 assert.equal(r.accepted,2);
 assert.equal(r.examined,2);
 assert.deepEqual(f.executed,[idea.id,rec(11)]);
 assert.deepEqual(f.wake,f.executed);
 assert.equal(f.reads.length,2);
 assert.match(f.reads[1],new RegExp("airtable_record_id=neq."+idea.id));
});
test("follow-on stops on uncertain release/wake, expired slot, health loss, capacity denial; idle gets no recovery scan",async()=>{
 for(const options of [{released:false},{wakeSafe:false},{elapsed:45000},{healthLost:true},{firstDenial:true}]){
  const f=followOnFixture(options);await runSelectedVoPendingTurn({},f.deps,f.options);
  assert.deepEqual(f.executed,[idea.id]);assert.ok(f.reads.every(x=>!x.includes("airtable_record_id=neq.")));
 }
 for(const options of [{stale:true},{second:false}]){
  const f=followOnFixture(options);const r=await runSelectedVoPendingTurn({},f.deps,f.options);
  assert.equal(r.accepted,1);assert.deepEqual(f.executed,[idea.id]);assert.equal(f.reads.length,2);
 }
});


test("event wake is exact, no inventory fallback, no retry mutation on busy Runner",async()=>{
 const f=fixture(),queries=[];
 const exactIntent={idea_id:idea.id,profile_id:profile,id:intent.id};
 const result=await runSelectedVoPending({}, {...f.deps,exactIntent,rest:async(...args)=>{queries.push(args[1]);return f.deps.rest(...args);}});
 assert.equal(result.status,"deferred");assert.equal(queries.length,1);assert.match(queries[0],new RegExp("airtable_record_id=eq."+idea.id));assert.match(queries[0],new RegExp("id=eq."+intent.id));assert.equal(f.calls(),1);assert.equal(f.get().attempts,0);
 let reads=0;
 const idle=await runSelectedVoPending({}, {...f.deps,exactIntent,rest:async()=>{reads++;return [];}});
 assert.equal(idle.status,"idle");assert.equal(reads,1);
 const wrong=await runSelectedVoPending({}, {...f.deps,exactIntent:{...exactIntent,id:"12345678-1234-4abc-8abc-123456789abc"}});
 assert.equal(wrong.status,"unverified");assert.equal(f.calls(),1);
});
