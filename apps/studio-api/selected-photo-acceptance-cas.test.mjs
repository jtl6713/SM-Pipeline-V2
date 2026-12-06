import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {commitSelectedPhotoAcceptance} from "./selected-photo-acceptance-cas.mjs";

function fixture(){
 const assets=[{id:"a"},{id:"b"}], intent={selection_revision:"revision",actor_id:"actor",selected_ids:["a","b"]};
 const row={id:"request-uuid",airtable_record_id:"rec00000000000001",idea_candidate_id:"idea-uuid",
 production_notes:"notes",master_assets:assets,master_asset_status:"Ready",request_status:"Draft",publish_status:{Requested_Script:"narration"}};
 const idea={id:"idea-uuid",airtable_record_id:"rec00000000000002",content_profile_id:"profile-uuid",
 updated_at:"idea-time",payload:{Studio_Selected_VO_Pending:intent}};
 const args={requestId:row.airtable_record_id,ideaId:idea.airtable_record_id,profileUuid:idea.content_profile_id,
 notes:row.production_notes,assets,script:"narration",readyNotes:"ready notes",
 refreshAcceptance:async()=>({latest:{row:idea},intent,configNotes:"config"}),assertLease:async()=>{}};
 const saved={request_id:row.id,idea_row:{id:idea.id,status:"Approved",payload:{
 Studio_Selected_VO_Pending:null,Studio_Selected_VO_Receipt:{schema:"studio.selected-vo.1",request_id:args.requestId,...intent}}}};
 return {row,idea,args,saved};
}
test("exact canonical snapshots commit once",async()=>{
 const {row,idea,args,saved}=fixture();let writes=0;
 await commitSelectedPhotoAcceptance({},async(env,path,options)=>{
 if(path.startsWith("production_requests?"))return [row];
 if(path.startsWith("idea_candidates?"))return [idea];
 assert.equal(path,"rpc/studio_4090_selected_photo_acceptance_cas");
 assert.equal(options.body.p_expected_request,row);assert.equal(options.body.p_expected_idea_payload,idea.payload);
 assert.equal(options.body.p_ready_notes,args.readyNotes);writes++;return [saved];
 },args);assert.equal(writes,1);
});
test("changed narration, profile, authorization or lease never reaches transaction",async()=>{
 for(const change of ["narration","profile","authorization","lease"]){
 const {row,idea,args}=fixture();
 if(change==="narration")row.publish_status.Requested_Script="different";
 if(change==="profile")idea.content_profile_id="different";
 if(change==="authorization")args.refreshAcceptance=async()=>({latest:{row:{...idea,updated_at:"different"}}});
 if(change==="lease")args.assertLease=async()=>{throw Error("lease lost")};
 await assert.rejects(()=>commitSelectedPhotoAcceptance({},async(env,path)=>{
 if(path.startsWith("production_requests?"))return [row];
 if(path.startsWith("idea_candidates?"))return [idea];
 assert.fail("must not call RPC");
 },args),/changed|lease lost/);
 }
});
test("rejected transaction or mismatched receipt never falls back",async()=>{
 for(const mismatch of [false,true]){
 const {row,idea,args,saved}=fixture();let writes=0;
 saved.idea_row.payload.Studio_Selected_VO_Receipt.actor_id="wrong";
 await assert.rejects(()=>commitSelectedPhotoAcceptance({},async(env,path)=>{
 if(path.startsWith("production_requests?"))return [row];
 if(path.startsWith("idea_candidates?"))return [idea];
 assert.equal(path,"rpc/studio_4090_selected_photo_acceptance_cas");writes++;return mismatch?[saved]:[];
 },args),/not confirmed/);assert.equal(writes,1);
 }
});
test("route keeps legacy Ready and Idea writes exclusive from versioned path",()=>{
 const source=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
 const start=source.indexOf("// The versioned path commits Ready and internal acceptance together.");
 const end=source.indexOf("// Mark the already-accepted draft",start);
 const section=source.slice(start,end);
 const atomic=section.indexOf("await commitSelectedPhotoAcceptance");
 const legacy=section.indexOf("} else {");
 assert.ok(start>=0&&end>start&&atomic>=0&&legacy>atomic);
 assert.ok(section.indexOf("await item4UpdateRequestState")>legacy);
 assert.ok(section.indexOf('method: "PATCH"')>legacy);
 assert.match(source,/Versioned acceptance is missing its atomic Ready handoff/);
});
