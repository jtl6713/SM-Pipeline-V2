import test from "node:test";
import assert from "node:assert/strict";
import {commitSelectedPhotoManifest} from "./selected-photo-manifest-cas.mjs";

function fixture(){
 const assets=[{id:"a",order:1},{id:"b",order:2}];
 const row={id:"request-uuid",airtable_record_id:"rec00000000000001",idea_candidate_id:"idea-uuid",
   production_notes:"notes",master_assets:[],request_status:"Draft"};
 const idea={id:"idea-uuid",airtable_record_id:"rec00000000000002",content_profile_id:"profile-uuid",updated_at:"idea-time"};
 const checked={fresh:{row:{updated_at:"idea-time"}},current:{id:"revision-a"},assets};
 const args={requestId:row.airtable_record_id,ideaId:idea.airtable_record_id,
   profileUuid:idea.content_profile_id,notes:row.production_notes,previousAssets:[],assets,checked,
   refresh:async()=>checked,assertLease:async()=>{}};
 return {assets,row,idea,args};
}
test("exact snapshot and ordered receipts commit through RPC",async()=>{
 const {assets,row,idea,args}=fixture();const calls=[];
 const rest=async(env,path,options)=>{
   calls.push(path);
   if(path.startsWith("production_requests?"))return [row];
   if(path.startsWith("idea_candidates?"))return [idea];
   assert.equal(path,"rpc/studio_4090_selected_photo_manifest_cas");
   assert.deepEqual(options.body.p_expected_request,row);
   assert.deepEqual(options.body.p_expected_pending,args.checked.current);
   assert.deepEqual(options.body.p_assets,assets);
   return [{request_id:row.id,master_assets:assets,updated_at:"new-time"}];
 };
 await commitSelectedPhotoManifest({},rest,args);
 assert.equal(calls.length,3);
});
test("changed request, Idea or lease must never reach RPC",async()=>{
 for(const cause of ["request","idea","lease"]){
   const {row,idea,args}=fixture();
   if(cause==="request")row.master_assets=[{id:"other"}];
   if(cause==="idea")idea.updated_at="changed";
   if(cause==="lease")args.assertLease=async()=>{throw Error("lease lost")};
   await assert.rejects(()=>commitSelectedPhotoManifest({},async(env,path)=>{
     if(path.startsWith("production_requests?"))return [row];
     if(path.startsWith("idea_candidates?"))return [idea];
     assert.fail("stale attempt reached RPC");
   },args),/changed|lease lost/);
 }
});
test("empty CAS response is a failure with no fallback",async()=>{
 const {row,idea,args}=fixture();let writes=0;
 await assert.rejects(()=>commitSelectedPhotoManifest({},async(env,path)=>{
  if(path.startsWith("production_requests?"))return [row];
  if(path.startsWith("idea_candidates?"))return [idea];
  assert.equal(path,"rpc/studio_4090_selected_photo_manifest_cas");writes++;return [];
 },args),/not confirmed/);assert.equal(writes,1);
});
