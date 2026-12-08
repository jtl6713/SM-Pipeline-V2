import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {loadScopedMixOutput,scopedMixInput,acceptScopedMix,scopedMixQuality,reconcileScopedMixes,scopedMixHandoff,scopedMixEnabled,SCOPED_MIX_4324_RELEASE_ENABLED} from "./factory-scoped-mix-4324.mjs";
const id="rec11111111111111",revision="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",job="job-20261207123456-aaaaaaaa-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const mix={music:.5,ducked:.1,voice:.8,ducking:true,fade:6};
const payload={filename:"studio-new.mp4",music:{volume:.5,duckingEnabled:true,duckingMultiplier:.2,duckFadeFrames:6},voiceover:{volume:.8}};
const receipt={revision_id:revision,output_id:"uuid",output_record_id:id,state:"attached",accepted_at:"2026-12-07T00:00:00Z",
 job_id:job,mix,payload,previous_final:"old-final",previous_preview:"old-preview"};
const previewKey="studio/previews/"+id+"/jobs/"+job+".mp4";
const proof={version:1,job_id:job,sha256:"a".repeat(64),size_bytes:2000,drive_file_id:"fresh",preview_url:"new-preview",
 renderer_terminal_proof:{ok:true,schema:"studio.selected-photo-terminal.1",claim_id:revision,job_id:job,status:"completed",artifact:{sha256:"a".repeat(64),size_bytes:2000}},
 r2_preview_proof:{schema:"studio.r2-render-preview.1",key:previewKey,sha256:"a".repeat(64),size_bytes:2000},
 contract:{frames:300,fps:30,width:1080,height:1920,required_audio:{music:true,voiceover:true}},
 encoded:{duration_seconds:10,encoded_frames:300,width:1080,height:1920,audio_streams:1,peak_db:-5,mean_db:-20}};
const output={id:"uuid",airtable_record_id:id,content_item_id:"parent",content_profile_id:"profile",remotion_job_id:job,
 render_status:"Rendered",output_status:"Ready for Review",do_not_publish:true,publish_hold_source:"factory-scoped-mix-4324",
 publish_status:"Not Ready",auto_publish_enabled:false,final_file_url:"https://drive.google.com/file/d/fresh/view",
 studio_preview_url:"new-preview",output_filename:payload.filename,render_total_frames:300,remotion_props:payload,
 studio_effective_background_music_mode:"Yes",studio_effective_voiceover_mode:"Yes",
 error_messages:{Studio_Scoped_Mix_4324:{revision_id:revision,state:"attached",job_id:job},
 Studio_Media_Contract_Receipt_JSON:JSON.stringify(proof),Studio_Preview_R2_Key:previewKey,Studio_Preview_Updated_At:"2026-12-07T00:10:00Z"}};
test("selected output authorization must resolve exact canonical profile",async()=>{
 const calls=[];const rest=async(_e,p)=>{calls.push(p);return p.startsWith("platform_outputs")?[output]:p.startsWith("content_items")?[{id:"parent",content_profile_id:"profile"}]:[{id:"profile",airtable_record_id:"recPPPPPPPPPPPPPP"}]};
 let authorized;assert.equal(await loadScopedMixOutput({},id,async x=>{authorized=x},rest),output);
 assert.equal(authorized,"recPPPPPPPPPPPPPP");assert.equal(calls.length,3);
 await assert.rejects(()=>loadScopedMixOutput({},id,async()=>{throw Error("forbidden")},rest),/forbidden/);
 await assert.rejects(()=>loadScopedMixOutput({},id,async()=>{},async(e,p)=>p.startsWith("content_items")?[{id:"parent",content_profile_id:"wrong"}]:rest(e,p)),/ownership changed/);
});
test("one scoped RPC binds the exact nonce and mix",async()=>{
 assert.deepEqual(scopedMixInput({Music_Volume:.5,Music_Ducked_Volume:.1,Voiceover_Render_Volume:.8,Music_Ducking_Enabled:true,Music_Duck_Fade_Frames:6}),mix);
 const calls=[];const result=await acceptScopedMix({}, {row:output,revisionId:revision,actor:"user",mix},async(_e,p,o)=>{
 calls.push({p,o});return {accepted:true,revision_id:revision,output_record_id:id,state:"accepted"}});
 assert.equal(result.state,"accepted");assert.equal(calls.length,1);assert.equal(calls[0].p,"rpc/studio_4324_accept_scoped_mix");
 assert.deepEqual(calls[0].o.body.p_expected,output);
 await assert.rejects(()=>acceptScopedMix({}, {row:output,revisionId:revision,actor:"user",mix},async()=>({accepted:true,revision_id:"wrong"})),/unconfirmed/);
});
test("QA rejects old preview, wrong job, wrong mix, missing audio proof, released hold or stale bytes",()=>{
 assert.equal(scopedMixQuality(output,receipt),true);
 assert.equal(scopedMixQuality({...output,remotion_props:{voiceover:payload.voiceover,music:payload.music,filename:payload.filename}},receipt),true);
 for(const bad of [{renderer_terminal_proof:null},{r2_preview_proof:null},{renderer_terminal_proof:{...proof.renderer_terminal_proof,claim_id:"different"}},{r2_preview_proof:{...proof.r2_preview_proof,sha256:"b".repeat(64)}}])assert.equal(scopedMixQuality({...output,error_messages:{...output.error_messages,Studio_Media_Contract_Receipt_JSON:JSON.stringify({...proof,...bad})}},receipt),false);
 for(const mutation of [
  {studio_preview_url:"old-preview"},{remotion_job_id:"other"},{do_not_publish:false},{publish_status:"Ready to Publish"},
  {remotion_props:{...payload,voiceover:{volume:.6}}},{studio_effective_voiceover_mode:"No"},
  {error_messages:{...output.error_messages,Studio_Media_Contract_Receipt_JSON:JSON.stringify({...proof,encoded:{...proof.encoded,peak_db:null}})}},
  {error_messages:{...output.error_messages,Studio_Media_Contract_Receipt_JSON:JSON.stringify({...proof,sha256:"z".repeat(64)})}},
 ])assert.equal(scopedMixQuality({...output,...mutation},receipt),false);
});
test("Becky/QA use exact current row CAS and do not launch or publish",async()=>{
 const calls=[];const rest=async(_e,p,o)=>{calls.push({p,o});return p.startsWith("factory_scoped")?[receipt]:p.startsWith("platform_outputs")?[output]:{accepted:true}};
 const results=await reconcileScopedMixes({},rest);assert.equal(results[0].action,"complete");
 assert.equal(calls.length,3);assert.equal(calls[2].p,"rpc/studio_4324_reconcile_scoped_mix");
 assert.deepEqual(calls[2].o.body.p_expected,output);
 assert.equal(scopedMixHandoff({fields:{Studio_Scoped_Mix_4324:{revision_id:revision,state:"attached"},Render_Status:"Rendered"}}).completed,false);
});
test("browser selected mix bypasses group save and uses an exact durable receipt",()=>{
 const source=readFileSync(new URL("../studio-web/assets/app-item4-1008.js",import.meta.url),"utf8");
 assert.match(source,/if \(!scopedMix && \(!creativeWatchOnly\(\) \|\| mix\)\) await saveActiveCreative/);
 assert.match(source,/action:"check_audio_mix_single",revision_id:pending.revision_id/);
 assert.match(source,/reviewBody.revision_id=pending.revision_id/);
 const worker=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
 assert.match(worker,/scopedMixEnabled\(env\)/);
 assert.match(worker,/await reconcileScopedMixes\(env\)/);
});


test("protected scoped mix activation requires original deployment receipts and verifies active flag", async () => {
 const {readFileSync}=await import("node:fs");
 const workflow=readFileSync(new URL("../../.github/workflows/deploy-cloudflare-worker-production.yml",import.meta.url),"utf8");
 const manifest=JSON.parse(readFileSync(new URL("../../deploy/factory-scoped-mix-4324.json",import.meta.url),"utf8"));
 assert.equal(manifest.fresh_human_review_required,true);
 assert.match(manifest.initial_release,/^[a-f0-9]{40}$/);
 assert.match(workflow,/Require verified initial scoped mix release before activation/);
 for(const context of ["production/pipeline-runner","production/studio-api-worker","production/studio-pages"]) assert.ok(workflow.includes(context));
 assert.equal(manifest.enabled,SCOPED_MIX_4324_RELEASE_ENABLED);
 assert.equal(scopedMixEnabled({}),manifest.enabled);
 assert.equal(scopedMixEnabled({STUDIO_SCOPED_MIX_4324_ENABLED:"false"}),false);
 assert.equal(scopedMixEnabled({STUDIO_SCOPED_MIX_4324_ENABLED:"unexpected"}),false);
 assert.ok(workflow.includes("SCOPED_MIX_4324_RELEASE_ENABLED = $enabled;"));
 assert.ok(!workflow.includes("active_vars['STUDIO_SCOPED_MIX_4324_ENABLED']"));
 assert.ok(!workflow.includes("expected['STUDIO_SCOPED_MIX_4324_ENABLED']"));
 assert.ok(workflow.includes("Unexpected scoped mix environment binding change"));
});
