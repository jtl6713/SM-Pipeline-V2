import test from "node:test";
import assert from "node:assert/strict";
import {releaseFactoryHoldInSupabase,formalReleaseBlock} from "./factory-hold-release.mjs";
const id="rec1Zg5eEJjQKzUDO",profile="recpNlNn6U6eq0M9r";
const auth={authenticated:true,authorized:true,permissions:{outputs_review:true,publishing_control:true},user:{record_id:"rec12345678901234"},authorized_profile_ids:[profile]};
const base={id:"f68a570b-98e2-4537-97a5-d8516653ca95",airtable_record_id:id,output_status:"Ready for Review",review_status:"Review Sent",publish_status:"Not Ready",render_status:"Rendered",do_not_publish:true,auto_publish_enabled:false,publish_retry_eligible:false,updated_at:"2026-11-24T12:54:55.642Z",publish_hold_set_at:"2026-11-23T00:00:00Z",error_messages:{}};
const record={id,fields:{Output_Status:"Ready for Review",Review_Status:"Review Sent",Publish_Status:"Not Ready",Render_Status:"Rendered",Do_Not_Publish:true,Output_Caption:"Vizcaya",Studio_Output_Type:"Story",Platform:"Instagram",Final_File_URL:"https://media.chicagoshining.com/story.mp4"}};
function fixture(patch={},mode="ok"){
 let row={...base,...patch},writes=[];
 const ops={read:async()=>new Map([[id,{row,profileId:profile,record}]]),verifyGallery:async()=>{},verifyImages:async r=>r,
 rest:async(_env,path,opts)=>{writes.push({path,opts});if(mode==="race")return [];row={...row,...opts.body,publish_hold_released_at:"2026-11-24T13:00:00Z"};return [row];}};
 return {ops,writes,get row(){return row;}};
}
test("exact plain hold release writes only Supabase, retains review and no schedule",async()=>{
 const f=fixture();const result=await releaseFactoryHoldInSupabase({},id,auth,f.ops);
 assert.equal(f.writes.length,1);assert.match(f.writes[0].path,/updated_at=eq/);assert.match(f.writes[0].path,/publish_hold_set_at=eq/);
 assert.equal(f.row.do_not_publish,false);assert.equal(f.row.review_status,"Review Sent");assert.equal(f.row.auto_publish_enabled,false);assert.equal(result.scheduled,false);
});
test("Vizcaya expired provider hold cannot be bypassed by Release for Approval",async()=>{
 const f=fixture({publish_hold_source:"issue2915_review_and_provider_reconciliation",error_messages:{IG_Story_Container_ID:"old",Studio_Publish_Dispatch_Count:2,SM_Issue2915_Story_Audio_Repair:{new_upload_authorized:false}}});
 await assert.rejects(releaseFactoryHoldInSupabase({},id,auth,f.ops),/expired-container recovery/);assert.equal(f.writes.length,0);
});
test("denies foreign profile, stale CAS, other provider evidence and creative holds",async()=>{
 let f=fixture();await assert.rejects(releaseFactoryHoldInSupabase({},id,{...auth,authorized_profile_ids:[]},f.ops),/authorized profiles/);assert.equal(f.writes.length,0);
 f=fixture({}, "race");await assert.rejects(releaseFactoryHoldInSupabase({},id,auth,f.ops),/revision changed/);
 assert.match(formalReleaseBlock({...base,error_messages:{IG_Story_Container_ID:"old"}}),/Prior dispatch/);
 assert.match(formalReleaseBlock({...base,error_messages:{Copyright_Hold:true}}),/Protected/);
 assert.match(formalReleaseBlock({...base,scheduled_post_date:"2026-12-01"}),/schedule/);
});

test("a rejected native gallery or failed media probe causes zero release writes",async()=>{
  const f=fixture();f.ops.verifyGallery=async()=>{throw Error("native gallery final slides missing");};
  await assert.rejects(releaseFactoryHoldInSupabase({},id,auth,f.ops),/final slides missing/);
  assert.equal(f.writes.length,0);
  f.ops.verifyGallery=async()=>{};f.ops.verifyImages=async()=>({readiness:"BLOCKED"});
  await assert.rejects(releaseFactoryHoldInSupabase({},id,auth,f.ops),/media could not be verified/);
  assert.equal(f.writes.length,0);
});

 test("pipeline recovery holds are not generic operator releases, even when legacy bag is absent",async()=>{
 const reason="Recovery fanout requires separate safety verification before publishing.";
 for(const error_messages of [{},{Publish_Hold_Reason:reason}]){
 const f=fixture({publish_hold_source:"pipeline",publish_hold_reason:reason,error_messages});
 await assert.rejects(releaseFactoryHoldInSupabase({},id,auth,f.ops),/Studio must verify the current recovered output/);
 assert.equal(f.writes.length,0);
 }
 });

function mixFixture({corrective=false,stale=false,fail=false}={}){
 const revision="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",job="job-20261207123456-aaaaaaaa-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
 const mix={music:.57,ducked:.1995,voice:1.5,ducking:true,fade:6,...(corrective?{corrective:true}:{})};
 const payload={filename:"studio-new.mp4",music:{volume:.57,duckingEnabled:true,duckingMultiplier:.35,duckFadeFrames:6},voiceover:{volume:1.5}};
 const previewKey="studio/previews/"+id+"/jobs/"+job+".mp4",previewUrl="https://media.chicagoshining.com/"+previewKey;
 const proof={version:1,job_id:job,sha256:"a".repeat(64),size_bytes:2000,drive_file_id:"fresh",preview_url:previewUrl,
  renderer_terminal_proof:{ok:true,schema:"studio.selected-photo-terminal.1",claim_id:revision,job_id:job,status:"completed",artifact:{sha256:"a".repeat(64),size_bytes:2000}},
  r2_preview_proof:{schema:"studio.r2-render-preview.1",key:previewKey,sha256:"a".repeat(64),size_bytes:2000},
  contract:{frames:900,fps:30,width:1080,height:1920,required_audio:{music:true,voiceover:true}},
  encoded:{duration_seconds:30,encoded_frames:900,width:1080,height:1920,audio_streams:1,peak_db:-5,mean_db:-20}};
 const receipt={revision_id:revision,output_id:base.id,output_record_id:id,state:"attached",accepted_at:"2026-11-23T00:00:00Z",job_id:job,mix,payload,previous_final:"old-final",previous_preview:"old-preview"};
 let row={...base,content_profile_id:"profile-uuid",publish_hold_source:"factory-scoped-mix-4324",publish_hold_reason:"Selected-output mix requires independent QA",
  remotion_job_id:job,final_file_url:"https://drive.google.com/file/d/fresh/view",studio_preview_url:previewUrl,output_filename:payload.filename,render_total_frames:900,remotion_props:payload,
  studio_effective_background_music_mode:"Yes",studio_effective_voiceover_mode:"Yes",
  error_messages:{Studio_Scoped_Mix_4324:{revision_id:revision,state:"attached",job_id:job},Studio_Media_Contract_Receipt_JSON:JSON.stringify(proof),Studio_Preview_R2_Key:previewKey,Studio_Preview_Updated_At:"2026-11-24T00:10:00Z"}};
 const calls=[];
 const ops={read:async()=>new Map([[id,{row,profileId:profile,record}]]),verifyGallery:async()=>{},verifyImages:async r=>r,
  rest:async(_e,path,opts)=>{calls.push({path,opts});
   if(path.startsWith("platform_outputs?"))return [stale?{...row,updated_at:"changed"}:row];
   if(path.startsWith("factory_scoped_mix_4324?"))return [receipt];
   assert.equal(path,"rpc/studio_4324_reconcile_scoped_mix");
   assert.deepEqual(opts.body,{p_revision:revision,p_expected:row,p_action:"complete"});
   if(fail)throw Error("private Supabase PATCH URL");
   row={...row,do_not_publish:false,publish_hold_released_at:"2026-11-24T13:00:00Z",error_messages:{...row.error_messages,Studio_Scoped_Mix_4324:{revision_id:revision,state:"completed",job_id:job}}};
   return {accepted:true,revision_id:revision,action:"complete"};
  }};
 return {ops,calls,get row(){return row;}};
}
test("explicit release of finished scoped mix completes owning ledger in one click, no generic PATCH or publish",async()=>{
 const f=mixFixture();const result=await releaseFactoryHoldInSupabase({},id,auth,f.ops);
 assert.equal(result.released,true);assert.equal(result.approved,false);assert.equal(result.scheduled,false);assert.equal(result.published,false);
 assert.equal(f.row.do_not_publish,false);assert.equal(f.row.error_messages.Studio_Scoped_Mix_4324.state,"completed");
 assert.equal(f.calls.filter(c=>c.opts?.method==="POST").length,1);
 assert.equal(f.calls.some(c=>c.opts?.method==="PATCH"),false);
});
test("scoped release preserves current corrective and stale revision guards; hides database internals on failure",async()=>{
 for(const options of [{corrective:true},{stale:true}]){
  const f=mixFixture(options);await assert.rejects(releaseFactoryHoldInSupabase({},id,auth,f.ops),/revision is not complete|Output changed/);
  assert.equal(f.calls.some(c=>c.opts?.method==="POST"||c.opts?.method==="PATCH"),false);
 }
 const f=mixFixture({fail:true});await assert.rejects(releaseFactoryHoldInSupabase({},id,auth,f.ops),e=>e.status===503&&!e.message.includes("Supabase PATCH URL"));
 assert.equal(f.row.do_not_publish,true);
});


const missingNarrationReason="Voiceover URL missing; repair before rendering.";
function missingNarrationFixture(){
 const job="job-20261207123456-aaaaaaaa-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",sha="a".repeat(64),bytes=2000,drive="fresh";
 const key="studio/previews/"+id+"/jobs/"+job+".mp4",preview="https://media.chicagoshining.com/"+key;
 const proof={version:1,job_id:job,sha256:sha,size_bytes:bytes,drive_file_id:drive,preview_url:preview,
  renderer_terminal_proof:{ok:true,schema:"studio.selected-photo-terminal.1",job_id:job,status:"completed",artifact:{sha256:sha,size_bytes:bytes}},
  r2_preview_proof:{schema:"studio.r2-render-preview.1",key,sha256:sha,size_bytes:bytes},
  contract:{width:1080,height:1920,required_audio:{voiceover:true},input_source_hashes:{voiceover:"b".repeat(64)}},
  encoded:{width:1080,height:1920,duration_seconds:30,audio_streams:1,peak_db:-3,mean_db:-20}};
 return {publish_hold_source:"pipeline",publish_hold_reason:missingNarrationReason,remotion_job_id:job,
  final_file_url:"https://drive.google.com/file/d/"+drive+"/view",studio_preview_url:preview,
  error_messages:{Publish_Hold_Reason:missingNarrationReason,Final_File_ID:drive,Studio_Preview_R2_Key:key,Studio_Media_Contract_Receipt_JSON:JSON.stringify(proof)}};
}
test("owner can release a completed exact narrated video even when source narration URL is absent",async()=>{
 const row=missingNarrationFixture();assert.equal(row.error_messages.Voiceover_URL,undefined);
 const f=fixture(row);assert.equal(formalReleaseBlock(f.row),null);
 const result=await releaseFactoryHoldInSupabase({},id,auth,f.ops);
 assert.equal(result.released,true);assert.equal(result.approved,false);assert.equal(result.scheduled,false);assert.equal(result.published,false);
 assert.equal(f.writes.length,1);assert.match(f.writes[0].opts.body.publish_hold_release_note,/supersedes missing narration source URL/);
 assert.equal(f.row.do_not_publish,false);
});
test("missing source URL exception cannot release silent, stale, unrendered or otherwise protected media",async()=>{
 const row=missingNarrationFixture(),proof=JSON.parse(row.error_messages.Studio_Media_Contract_Receipt_JSON);
 const cases=[
  {...row,render_status:"Rendering"},
  {...row,remotion_job_id:"other"},
  {...row,studio_preview_url:"old"},
  {...row,error_messages:{...row.error_messages,Studio_Media_Contract_Receipt_JSON:JSON.stringify({...proof,encoded:{...proof.encoded,peak_db:-70}})}},
  {...row,error_messages:{...row.error_messages,Studio_Media_Contract_Receipt_JSON:JSON.stringify({...proof,contract:{...proof.contract,required_audio:{voiceover:false}}})}},
  {...row,error_messages:{...row.error_messages,Copyright_Hold:true}},
  {...row,error_messages:{...row.error_messages,IG_Story_Container_ID:"old"}},
  {...row,error_messages:{...row.error_messages,Studio_Render_Review_Hold_Active:true}},
  {...row,test_run_id:"test"},
  {...row,scheduled_post_date:"2026-12-01"}
 ];
 for(const patch of cases){
  const f=fixture(patch);await assert.rejects(releaseFactoryHoldInSupabase({},id,auth,f.ops));assert.equal(f.writes.length,0);
 }
});

const recoveryReason="Recovery fanout requires separate safety verification before publishing.";
function recoveredVideoFixture(){
 const row=missingNarrationFixture(),bag=row.error_messages,proof=JSON.parse(bag.Studio_Media_Contract_Receipt_JSON),claimId="0d02b860-63f9-4b7b-936b-31b21b7b4d54";
 proof.renderer_terminal_proof.claim_id=claimId;
 return {...row,publish_hold_reason:recoveryReason,error_messages:{...bag,Publish_Hold_Reason:undefined,Studio_Media_Contract_Receipt_JSON:JSON.stringify(proof),
  Studio_Selected_Photo_R5_Artifact_Reservation:{job_id:row.remotion_job_id},
  Studio_Selected_Photo_Render_Claim:{schema:"studio.selected-photo.render-claim.1",state:"attached",claim_id:claimId,job_id:row.remotion_job_id}}};
}
test("owner can release a recovered selected-photo video once its exact render is proven",async()=>{
 const f=fixture(recoveredVideoFixture());assert.equal(formalReleaseBlock(f.row),null);
 const result=await releaseFactoryHoldInSupabase({},id,auth,f.ops);
 assert.deepEqual([result.released,result.approved,result.scheduled,result.published],[true,false,false,false]);
 assert.equal(f.writes.length,1);assert.match(f.writes[0].opts.body.publish_hold_release_note,/exact recovered video render verified/);
 assert.equal(f.writes[0].opts.body.auto_publish_enabled,false);
});
test("recovery hold stays for unproven, mismatched, ordinary or otherwise protected videos",async()=>{
 const row=recoveredVideoFixture(),bag=row.error_messages,claim=bag.Studio_Selected_Photo_Render_Claim,proof=JSON.parse(bag.Studio_Media_Contract_Receipt_JSON);
 const withBag=x=>({...row,error_messages:{...bag,...x}}),withProof=x=>withBag({Studio_Media_Contract_Receipt_JSON:JSON.stringify({...proof,...x})});
 const cases=[
  {...row,render_status:"Ready for Render"},{...row,remotion_job_id:"job-other"},{...row,final_file_url:null},{...row,studio_preview_url:"old"},
  {...row,publish_hold_reason:recoveryReason+" "},{...row,test_run_id:"t"},{...row,scheduled_post_date:"2026-12-30"},
  withBag({Studio_Selected_Photo_Render_Claim:undefined}),withBag({Studio_Selected_Photo_Render_Claim:{...claim,state:"claimed"}}),
  withBag({Studio_Selected_Photo_Render_Claim:{...claim,claim_id:"other"}}),withBag({Studio_Selected_Photo_Render_Claim:{...claim,job_id:"job-other"}}),
  withBag({Studio_Media_Contract_Receipt_JSON:"not json"}),withBag({Studio_Media_Contract_Receipt_JSON:undefined}),
  withProof({sha256:"c".repeat(64)}),withProof({encoded:{...proof.encoded,audio_streams:0}}),withProof({renderer_terminal_proof:{...proof.renderer_terminal_proof,status:"failed"}}),
  withBag({Publish_Hold_Reason:"Rights review"}),withBag({Copyright_Hold:true}),withBag({Studio_Render_Review_Hold_Active:true}),
  withBag({SM_2618_Creative_QA_Hold:{publishing_permitted:false}}),withBag({IG_Story_Container_ID:"old"})];
 for(const patch of cases){const f=fixture(patch);await assert.rejects(releaseFactoryHoldInSupabase({},id,auth,f.ops));assert.equal(f.writes.length,0,JSON.stringify(patch).slice(0,200));}
 const denied=fixture(row);await assert.rejects(releaseFactoryHoldInSupabase({},id,{...auth,permissions:{outputs_review:true}},denied.ops));assert.equal(denied.writes.length,0);
});
