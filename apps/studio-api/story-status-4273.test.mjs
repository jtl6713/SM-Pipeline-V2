import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createHash } from "node:crypto";
import { newStoryRenderReceiptIssue, verifyStoryPreviewBytes, newStoryNarrationCandidate } from "./quality-factory-handoff.mjs";

const ui=readFileSync(new URL("../studio-web/assets/app-item4-1008.js",import.meta.url),"utf8");
function extract(name,next) {
  const start=ui.indexOf("  function "+name+"("), end=ui.indexOf("  function "+next+"(",start+1);
  assert.ok(start>=0 && end>start);
  return ui.slice(start,end);
}
test("canonical Story block beats stale Trying Again, queue and rerender text",()=>{
  const sandbox={creativeIsPublished:r=>r.published===true,
    pipelineMixRerenderInProgress:()=>true,pipelineRenderQueueLabel:()=>"Waiting in render queue"};
  runInNewContext(extract("pipelineIsRetryingRender","pipelineIsTerminalFailure")
    +extract("pipelineStudioStateLabel","pipelineRenderLabel"),sandbox);
  const blocked={studio_state:"Trying Again",output_status:"In Production",render_status:"Blocked",
    studio_output_type:"Story",remotion_error_message:"Story needs a complete concise narration sentence"};
  assert.equal(sandbox.pipelineIsRetryingRender(blocked),false);
  assert.equal(sandbox.pipelineStudioStateLabel(blocked),"Blocked");
  assert.equal(sandbox.pipelineStudioStateLabel({...blocked,published:true}),"Published");
  assert.equal(sandbox.pipelineIsRetryingRender({...blocked,render_status:"Failed"}),false);
  assert.equal(sandbox.pipelineIsRetryingRender({...blocked,render_status:"Rendering"}),false);
});
const worker=readFileSync(new URL("./worker-functions-01.mjs",import.meta.url),"utf8");
test("Worker projects blocked Story before historical retry heuristic",()=>{
  const start=worker.indexOf("export function normalizedOutputState(");
  const source=worker.slice(start,worker.indexOf("/*__STUDIO_WORKER_END:normalizedOutputState__*/",start));
  assert.ok(source.includes('outputStatusLc === "in production") return "Blocked"'));
  assert.ok(source.includes("!storyRender && !outputDead && !publishDead && stillInProduce"));
  assert.ok(source.indexOf('outputStatusLc === "in production") return "Blocked"')<source.indexOf('return "Trying Again"'));
});

function fixture() {
  const bytes=new TextEncoder().encode("fixture preview").buffer;
  const sha=createHash("sha256").update(new Uint8Array(bytes)).digest("hex");
  const id="recAAAAAAAAAAAAAA", job="job-20261208-example", key="studio/previews/"+id+"/jobs/"+job+".mp4";
  const preview="https://media.chicagoshining.com/"+key;
  const parent="recBBBBBBBBBBBBBB", fingerprint="c".repeat(64), voiceSha="d".repeat(64);
  const narration={timeline_frames:300,fingerprint,sha256:voiceSha,
    url:"https://media.chicagoshining.com/studio/previews/story-voiceover/"+parent+"/"+fingerprint+".mp3"};
  const voiceHash=createHash("sha256").update("http://127.0.0.1:3350/internal/story-audio/"+parent+"/"+fingerprint+"/"+voiceSha+".mp3").digest("hex");
  const proof={version:1,job_id:job,sha256:sha,size_bytes:bytes.byteLength,preview_url:preview,drive_file_id:"drive1",
    contract:{story:true,frames:300,fps:30,seconds:10,width:1080,height:1920,required_audio:{voiceover:true},
      input_source_hashes:{voiceover:voiceHash}},
    encoded:{duration_seconds:10,encoded_frames:300,width:1080,height:1920,audio_streams:1,peak_db:-4,mean_db:-20},
    r2_preview_proof:{schema:"studio.r2-render-preview.1",key,sha256:sha,size_bytes:bytes.byteLength}};
  const row={airtable_record_id:id,remotion_job_id:job,render_total_frames:300,studio_preview_url:preview,
    final_file_url:"https://drive.google.com/file/d/drive1/view",
    created_at:"2026-12-07T00:00:00Z",studio_output_type:"Story",output_filename:"studio-story.mp4",
    studio_effective_voiceover_mode:"Yes",render_status:"Rendered",output_status:"Ready for Review",
    publish_status:"Ready to Publish",review_status:"Review Sent",scheduled_post_date:"2027-01-03T00:00:00Z",
    error_messages:{Final_File_ID:"drive1",Studio_Preview_R2_Key:key,Studio_Story_Voiceover_Receipt_JSON:narration,Studio_Media_Contract_Receipt_JSON:proof}};
  return {row,proof,bytes,key};
}
test("QA validates reserved but unapproved generated Story and independently hashes exact stored bytes",async()=>{
  const {row,bytes,key}=fixture();
  assert.equal(newStoryNarrationCandidate(row),true);
  assert.equal(newStoryRenderReceiptIssue(row),null);
  let calls=0;
  assert.equal(await verifyStoryPreviewBytes(row,async(k,n)=>{calls++;assert.equal(k,key);assert.equal(n,bytes.byteLength);return bytes}),null);
  assert.equal(calls,1);
  assert.equal(await verifyStoryPreviewBytes(row,async()=>new Uint8Array(bytes.byteLength).buffer),"new_story_preview_bytes_unverified");
  assert.equal(await verifyStoryPreviewBytes(row,undefined),"new_story_preview_verification_required");
  assert.equal(newStoryNarrationCandidate({...row,review_status:"Approved"}),false);
});
test("QA rejects missing or inconsistent final proof, job, duration, geometry or silent mix before storage reads",async()=>{
  for(const alter of [
    (r,p)=>{p.job_id="different"},(r,p)=>{p.encoded.duration_seconds=30},
    (r,p)=>{p.encoded.width=1920},(r,p)=>{p.encoded.mean_db=-60},
    (r,p)=>{p.r2_preview_proof.sha256="b".repeat(64)},(r,p)=>{delete r.error_messages.Studio_Media_Contract_Receipt_JSON},
    (r,p)=>{p.contract.frames=301},(r,p)=>{r.error_messages.Final_File_ID="different"}
  ]) {
    const {row,proof}=fixture();alter(row,proof);
    assert.equal(newStoryRenderReceiptIssue(row),"new_story_render_receipt_unverified");
    assert.equal(await verifyStoryPreviewBytes(row,async()=>assert.fail("unverified receipt cannot authorize object read")),"new_story_render_receipt_unverified");
  }
});

test("QA refuses an encoded render that used a different narrator input even when preview bytes match",async()=>{
  const {row,proof}=fixture();proof.contract.input_source_hashes.voiceover="e".repeat(64);
  assert.equal(await verifyStoryPreviewBytes(row,async()=>assert.fail("wrong input cannot authorize byte read")),"new_story_render_voiceover_input_unverified");
});
