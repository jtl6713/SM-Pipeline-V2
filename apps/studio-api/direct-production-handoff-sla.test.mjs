import test from "node:test";
import assert from "node:assert/strict";
import {vibeCutOriginNotes} from "./vibe-cut.mjs";
import {buildDirectUploadAcceptance,directHandoffClock,directHandoffRequestMatches,validDirectHandoffClock} from "./direct-production-handoff-sla.mjs";
import {ideaHandoffClock,buildHandoffEntry,measureHandoffSla,validHandoffClock,jobHandoffSla} from "./idea-production-handoff-sla.mjs";
const rec=n=>"rec"+String(n).padStart(14,"0");
const rev="12345678-1234-4234-8234-123456789abc";
const at=m=>"2026-12-27T12:"+String(m).padStart(2,"0")+":00.000Z";
function sample(mode="vibe_cut"){
 const source=mode==="vibe_cut"?"direct_vibe_upload":"direct_finished_video_upload";
 const idea={id:rec(1),fields:{Studio_Production_Mode:"automatic",Studio_Production_Source:mode,Candidate_Status:"Generated",Content_Profile:[rec(2)]}};
 const request={id:rec(3),fields:{Request_Status:"Draft",Idea_Candidate:[rec(1)],Content_Profile:[rec(2)],Active:true,Production_Notes:mode==="vibe_cut"?vibeCutOriginNotes({config:{}}):"origin=az-finished-video; ez-input=finished-video"}};
 const asset={id:"source-1",media_kind:"video",upload_status:"complete",uploaded_at:at(0),compression_status:"pending",compression_needed:true,r2_key:"source"};
 const input={request,idea,actorId:rec(4),existing:[],uploaded:[asset],source,revision:rev};
 return {idea,request,asset,input};
}
function receipts(s,{ready=true}={}){
 const acceptance=buildDirectUploadAcceptance(s.input);
 assert.ok(acceptance);
 acceptance.authorized_at=at(1); // DB authorization transaction witness
 const readyAsset={...s.asset,compression_status:"ready",compression_needed:false,size_bytes:30000000,google_drive_file_id:"drive",media_asset_record_id:rec(5),url:"https://media.chicagoshining.com/studio/previews/fixture.mp4"};
 Object.assign(s.request.fields,{Studio_Direct_Upload_Acceptance:acceptance,Studio_Master_Assets_JSON:JSON.stringify([ready?readyAsset:s.asset]),
   Studio_Master_Asset_Status:s.input.source==="direct_vibe_upload"?"Ready":"Uploading",Studio_Master_Asset_Count:1,
   Studio_Direct_Arming_Receipt:{...acceptance,schema:"studio.direct-arming.1",armed_at:at(7)}});
 return acceptance;
}
test("direct upload is authenticated authorization, not fabricated Idea approval, both routes",()=>{
 for(const mode of ["vibe_cut","finished_video"]){
   const s=sample(mode);receipts(s);
   const clock=ideaHandoffClock(s.idea,s.request);
   assert.equal(clock.authorized_at,at(1));
   assert.equal(clock.armed_at,at(7));
   assert.equal(clock.eligible_at,at(7));
   assert.equal(clock.deadline_at,at(37));
   assert.equal(clock.approved_at,undefined);
   assert.equal(clock.authorization_type,"authenticated_direct_upload");
   assert.ok(validHandoffClock(clock));
   assert.ok(directHandoffRequestMatches(clock,s.request));
   assert.equal(s.idea.fields.Candidate_Status,"Generated");
   s.request.fields.Request_Status="Submitted";
   const entry=buildHandoffEntry(clock,s.request,rec(6),{ok:true,exact_owner:true,enabled:6,linked:6,committed:6},at(38));
   assert.equal(measureHandoffSla(clock,entry,Date.parse(at(39))).status,"late");
   const job={idea_id:rec(1),profile_id:rec(2),production_request_id:rec(3),handoff_clock:clock,handoff_entry:entry,status:"awaiting_review"};
   assert.equal(jobHandoffSla(job,Date.parse(at(39))).status,"late");
   assert.equal(validDirectHandoffClock(clock,{...job,production_request_id:rec(9)}),false);
 }
});
test("no clock for unfinished compression, incomplete source or missing canonical receipt",()=>{
 for(const mode of ["vibe_cut","finished_video"]){
   const s=sample(mode);receipts(s,{ready:false});assert.equal(directHandoffClock(s.idea,s.request),null);
   const q=sample(mode);receipts(q);delete q.request.fields.Studio_Direct_Arming_Receipt;
   assert.equal(directHandoffClock(q.idea,q.request),null);
   const wrong=sample(mode);receipts(wrong);wrong.request.fields.Studio_Direct_Arming_Receipt.selection_revision="other";
   assert.equal(directHandoffClock(wrong.idea,wrong.request),null);
 }
});
test("receipt binds exact current asset and upload time, held/manual/test/other Idea never authorize",()=>{
 const s=sample();receipts(s);const clock=directHandoffClock(s.idea,s.request);
 assert.ok(clock);
 const row=JSON.parse(s.request.fields.Studio_Master_Assets_JSON)[0];
 s.request.fields.Studio_Master_Assets_JSON=JSON.stringify([{...row,uploaded_at:at(2)}]);
 assert.equal(directHandoffRequestMatches(clock,s.request),false);
 for(const patch of [{Candidate_Status:"On Hold"},{Studio_Hold_At:at(1)},{Studio_Production_Mode:"manual"},{Test_Run_ID:"test"},{Studio_Production_Source:"idea"}]){
   const q=sample();Object.assign(q.idea.fields,patch);assert.equal(buildDirectUploadAcceptance(q.input),null);
 }
 const a=sample();a.input.actorId="invalid";assert.equal(buildDirectUploadAcceptance(a.input),null);
 const b=sample("finished_video");b.request.fields.Production_Notes="ordinary";assert.equal(buildDirectUploadAcceptance(b.input),null);
});
test("historical asset cannot be re-authorized by a new cover; exact previously authorized family can",()=>{
 const s=sample("finished_video");const cover={id:"cover-2",media_kind:"photo",upload_status:"complete",uploaded_at:at(8)};
 assert.equal(buildDirectUploadAcceptance({...s.input,existing:[s.asset],uploaded:[cover]}),null);
 const prior=receipts(s);const newReceipt=buildDirectUploadAcceptance({...s.input,existing:[s.asset],uploaded:[cover],revision:"22345678-1234-4234-8234-123456789abc"});
 assert.ok(newReceipt);assert.deepEqual(newReceipt.asset_ids,["source-1","cover-2"]);
 assert.notEqual(newReceipt.selection_revision,prior.selection_revision);
});

test("Vibe and Finished Video receipts preserve microseconds and reject readiness before authorization",()=>{
 for(const mode of ["vibe_cut","finished_video"]){
   const s=sample(mode);const a=receipts(s);
   a.authorized_at="2026-12-28T05:28:07.825787+00:00";
   Object.assign(s.request.fields.Studio_Direct_Arming_Receipt,{authorized_at:a.authorized_at,armed_at:"2026-12-28T05:28:07.825788+00:00"});
   const c=directHandoffClock(s.idea,s.request);
   assert.equal(c.eligible_at,"2026-12-28T05:28:07.825788Z");
   assert.ok(validDirectHandoffClock(c));
   s.request.fields.Studio_Direct_Arming_Receipt.armed_at="2026-12-28T05:28:07.825786+00:00";
   assert.equal(directHandoffClock(s.idea,s.request),null);
 }
});
