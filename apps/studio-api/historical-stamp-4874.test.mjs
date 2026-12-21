import {test} from "node:test";
import assert from "node:assert/strict";
import {historicalStamp,reserveHistoricalStamp} from "./historical-stamp-4874.mjs";
const id="recZpCyI1d6oVWFxQ", idea="recjuTZF0yTuriG6R";
const ids="rec0qfjcrJZFNPvEx recbGznSlIS47S0hV recJbkIIkSVui7Sy0 recIw5xuV40gaUxds recD8dZtFqnbq34pw".split(" ");
const routes=["Instagram/Reel","Instagram/Story","YouTube/Short","TikTok/Video Draft"].map(x=>{
 const [platform,output_type]=x.split("/");
 return {platform,output_type,aspect_ratio:"9:16",enabled:true,content_item_id:null,platform_output_id:null};
});
function setup(){
 let writes=0;
 const args={idea:{id:idea,fields:{Candidate_Status:"Generated",Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Content_Profile:["recgtK8Z7eNADNtVy"],"Production Requests":[id],Studio_Matched_Media_Assets:ids}},
 request:{id,fields:{Request_Status:"Submitted",Active:true,Idea_Candidate:[idea],Submitted_At:"2026-12-17T14:45:38.535Z"}},
 input:{content_type:"Vertical Short Video",platforms:["Instagram","TikTok","YouTube"]},
 lease:{job:{idea_id:idea,production_request_id:id,prior_stage:"awaiting_i4_parent",claim_id:"one"},owner:"test"},
 bucket:{head:async()=>writes,put:async(k,v,o)=>{assert.equal(o.onlyIf.etagDoesNotMatch,"*");writes++;return true}},
 readClaim:async()=>({claim_id:"one",owner:"test",status:"running",lease_expires_ms:Date.now()+90000}),renew:async()=>({admitted:true})};
 const row={id:"req",idea_candidate_id:"candidate",request_status:"Submitted",master_asset_status:"Ready",output_plan_status:"Ready",variant_status:"Ready",production_job:{job_id:"spj-6a93f0452f05",updated_at:"2026-12-17T17:09:50Z",step:"stamp",route:"uploaded:photo_sequence"},master_assets:ids.map(media_asset_record_id=>({media_asset_record_id})),output_plan:{items:routes,production_request_record_id:id}};
 args.rest=async path=>{
 if(path.startsWith("production_requests?"))return [row];
 if(path.startsWith("idea_candidates?"))return [{airtable_record_id:idea,status:"Generated",production_mode:"automatic",production_source:"idea"}];
 if(path.startsWith("production_request_outputs?"))return routes;
 if(path.startsWith("content_items?"))return [];
 throw Error(path);
 };
 return {args,row,count:()=>writes};
}
test("exact original request reserves once including after ambiguous network failure",async()=>{
 const {args,count}=setup();await reserveHistoricalStamp(args);
 await assert.rejects(reserveHistoricalStamp(args),/already_reserved/);assert.equal(count(),1);
});
test("ordinary submissions cannot enter historical recovery",()=>{
 const {args}=setup();assert.equal(historicalStamp(args.idea,{id:"other"},args.lease),false);
});
test("changed source, linked work, holds and stale claims fail before reservation",async()=>{
 for(const change of [a=>a.idea.fields.Studio_Hold_At="hold",a=>a.request.fields.Active=false,a=>a.readClaim=async()=>null,
  a=>a.input.platforms.pop(),a=>a.lease.job.prior_stage="retry",a=>a.idea.fields.Production_Video_Duration=30,
  a=>a.renew=async()=>({admitted:false}),a=>a.idea.fields.Studio_Matched_Media_Assets=[]]){
  const {args,count}=setup();change(args);await assert.rejects(reserveHistoricalStamp(args));assert.equal(count(),0);
 }
 for(const key of ["content_items?extras","content_items?production_request","production_requests?idea_candidate","production_request_outputs?"]){
  const {args,count}=setup(),read=args.rest;
  args.rest=p=>p.startsWith(key)?[{id:"other"}]:read(p);
  await assert.rejects(reserveHistoricalStamp(args));assert.equal(count(),0);
 }
});

test("a due interrupted original gets a turn before drafts without skipping leases or deadlines",async()=>{
 const {readyProductionSelectJobs}=await import("./ready-production-queue.mjs");
 const draft={idea_id:"rec00000000000001",profile_id:"same",status:"queued",stage:"discovered",next_attempt_ms:1};
 const job={idea_id:idea,production_request_id:id,profile_id:"same",status:"retry_wait",stage:"awaiting_i4_parent",lease_expires_ms:0,next_attempt_ms:500,
   last_error:"I4 Content Item not yet committed; existing Submitted request preserved",consecutive_parent_wait_observations:3};
 const first=patch=>readyProductionSelectJobs([draft,{...job,...patch}],{nowMs:1000,maxConcurrency:1,priorityIdeaIds:[draft.idea_id]})[0].idea_id;
 assert.equal(first({}),idea);
 for(const patch of [{lease_expires_ms:2000},{next_attempt_ms:1100},{owner:"other"},{production_request_id:"rec00000000000002"},
  {last_error:"stamp_4874_handoff_unconfirmed"},{consecutive_parent_wait_observations:0}])assert.equal(first(patch),draft.idea_id);
});

test("only the same fenced request with one committed parent wakes once",async()=>{
 const {wakeCommittedStamp}=await import("./ready-production-queue.mjs");
 const job={idea_id:idea,production_request_id:id,status:"retry_wait",stage:"awaiting_i4_parent",
  last_error:"stamp_4874_handoff_unconfirmed",lease_expires_ms:0};
 let saved=job,parents=[],writes=0;
 const bucket={get:async key=>({etag:"e",text:async()=>JSON.stringify(saved),json:async()=>key.startsWith("recovery/")?
   {job:"spj-6a93f0452f05",request:id,idea}:saved}),put:async(k,v,o)=>{
    assert.equal(o.onlyIf.etagMatches,"e");writes++;saved=JSON.parse(v);return true}};
 const rest=async p=>p.startsWith("content_items")?parents:[{id:"r",request_status:"Submitted",idea_candidates:{airtable_record_id:idea,status:"Promoted"}}];
 const wake=async(x=job)=>wakeCommittedStamp(bucket,x,rest);
 await wake();parents=[{id:"a"},{id:"b"}];await wake();parents.pop();
 await wake({...job,owner:"other"});await wake({...job,idea_id:"other"});assert.equal(writes,0);
 assert.equal((await wake()).stage,"awaiting_i4");await wake();await wake(saved);assert.equal(writes,1);
});

test("committed delivery verifies actual parent and ordered selection without reopening intake",async()=>{
 const {selectedVoCommittedReady,selectedVoReady,selectedVoMarker,selectedVoRevisionMarker}=await import("./selected-voiceover-intake.mjs");
 const rev="1838beab-56b9-4085-92b0-8313fb2473e0", parent="recHp4pnepm1X2kfm";
 const fields={Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Candidate_Status:"Promoted",
  Studio_Matched_Media_Assets:ids,Promoted_Content_Record_ID:parent,"Content Items":[parent],
  Studio_Selected_VO_Receipt:{schema:"studio.selected-vo.1",request_id:id,actor_id:id,accepted_at:"2026-12-20T01:00:00Z",selection_revision:rev,selected_ids:ids}};
 const request={id,fields:{Active:true,Idea_Candidate:[idea],Request_Status:"Submitted",Production_Notes:selectedVoMarker(ids)+"\n"+selectedVoRevisionMarker(rev)}};
 const timeline={segments:ids.map(asset_id=>({asset_id}))},assets=ids.map(media_asset_record_id=>({media_asset_record_id,google_drive_file_id:"file"}));
 const check=(patch={},r=request)=>selectedVoCommittedReady({id:idea,fields:{...fields,...patch}},r,timeline,assets);
 assert.equal(check(),true);assert.equal(selectedVoReady({id:idea,fields},request,timeline,assets),true);
 for(const patch of [{"Content Items":[]},{"Content Items":[id]}, {Studio_Hold_At:"hold"},{Studio_Matched_Media_Assets:ids.slice().reverse()}])assert.equal(check(patch),false);
 assert.equal(check({},{...request,id:idea}),false);
 const {buildTimelineFromScenes,mergeTimedScriptNotes}=await import("./idea-timed-script.mjs");
 const {photoReadyCommittedContinuation,selectedCommittedRoute,ordinaryPhotoReadyDraft}=await import("./photo-ready-auto-route.mjs");
 const saved=buildTimelineFromScenes(ids.map((asset_id,i)=>({asset_id,voiceover_text:"Explore place "+i+".",suggested_visual:"Photo "+i})));
 request.fields.Production_Notes=mergeTimedScriptNotes("origin=prepare-to-review\n"+request.fields.Production_Notes,saved);
 const prepared=assets.map(a=>({...a,source:"idea_photo_wait"}));
 assert.equal(ordinaryPhotoReadyDraft(fields,request.fields,prepared),false);
 assert.equal(selectedCommittedRoute({id:idea,fields},request,prepared),true);
 assert.equal(photoReadyCommittedContinuation({id:idea,fields},request,prepared).stage,"awaiting_i4");
 assert.equal(selectedCommittedRoute({id:idea,fields},request,prepared.reverse()),false);
 timeline.segments.reverse();assert.equal(check(),false);
});