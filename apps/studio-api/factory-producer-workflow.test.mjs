import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { webcrypto } from "node:crypto";
import { interpretFactoryProducerFeedback } from "./factory-producer-feedback.mjs";
import {factoryRevisionReplay,factoryRevisionActiveRender} from "./factory-revision-receipt.mjs";
import { appendVerifiedLibraryAssets } from "./factory-producer-library-append.mjs";
import { applyGroundedMediaEdits } from "./factory-producer-media-edits.mjs";
import { validateProducerPlan, planSelectiveRework } from "./conversational-producer-plan.mjs";
import { verifyFactoryRenderedMedia } from "./factory-producer-render-evidence.mjs";
import { productionModeRoutingEnabled, assertManualListSchemaReady } from "./manual-production-list.mjs";
import { isExplicitManualIdea } from "./production-mode-capture.mjs";

// Evaluates actual Worker functions using hermetic canonical transaction and runner adapters.
// No production records, scheduled posts, or external calls.
const source = readFileSync(new URL("./worker-functions-04.mjs", import.meta.url), "utf8");
function functionSource(name) {
  const marker = new RegExp(`export async function ${name}\\(`);
  const match = marker.exec(source);
  if (!match) throw new Error("missing Worker function " + name);
  const end = source.indexOf(`/*__STUDIO_WORKER_END:${name}__*/`, match.index);
  if (end < 0) throw new Error("missing end marker " + name);
  return source.slice(match.index, end).replace(/^export /, "");
}
const functions = ["factorySendBackContent","factoryVerifyProducerRevisions"].map(functionSource).join("\n");
const REQUEST = "recRequest0000001",CONTENT = "recContent0000001",OUTPUT = "recOutput00000001",IDEA = "recIdea000000001";
const movie = {id:"video000000000001",order:2,name:"original clip",media_kind:"video",mime_type:"video/mp4",duration_seconds:12,in_seconds:0,out_seconds:12,google_drive_file_id:"drive-original-video",media_asset_record_id:"recAssetVideo0001"};
const photo = {id:"photo000000000001",order:1,name:"original still",media_kind:"photo",mime_type:"image/jpeg",google_drive_file_id:"drive-original-photo",media_asset_record_id:"recAssetPhoto0001"};

function harness() {
  const env = {AIRTABLE_OUTPUT_TABLE_ID:"outputs",AIRTABLE_MEDIA_TABLE_ID:"media",AIRTABLE_CONTENT_TABLE_ID:"contents",AIRTABLE_IDEA_TABLE_ID:"ideas",STUDIO_MEDIA:{}};
  const request = {id:REQUEST,fields:{Request_Status:"Promoted",Promoted_Content_Item:[CONTENT],Idea_Candidate:[IDEA],Production_Notes:"",Studio_Master_Assets_JSON:JSON.stringify([photo,movie])}};
  const outputs = [{id:OUTPUT,fields:{Production_Request:[REQUEST],Content_Item:[CONTENT],Enabled:true,Output_Status:"Ready for Review",Render_Status:"Rendered",Publish_Status:"Not Ready",Review_Status:"Review Sent",Do_Not_Publish:false,Final_File_URL:"https://example.test/old.mp4",Studio_Preview_URL:"https://example.test/old-preview.mp4"}}];
  const parent = {id:CONTENT,fields:{}};
  const media = {id:"rec12345678901234",fields:{
    Content_Profile:["recProfile0000001"],"Asset Name":"Chicago River Night",
    Media_Class:"Image",MIME_Type:"image/jpeg",Classification_Status:"Classified",
    "Google Drive File ID":"verified-photo-drive-3","Google Drive URL":"https://drive.google.com/file/d/verified-photo-drive-3/view",
  }};
  const records = new Map([[REQUEST,request],[CONTENT,parent],[OUTPUT,outputs[0]],[IDEA,{id:IDEA,fields:{}}],[media.id,media]]);
  const f = (r,name)=>r?.fields?.[name];
  const links = v => Array.isArray(v) ? v[0] : null;
  const patch=(row,options)=>{Object.assign(row.fields,JSON.parse(options.body).fields);return row;};
  const receipts = new Map();
  let atomicFailure = false;
  const ctx={
    crypto:webcrypto,Date,JSON,Math,String,Number,Boolean,Map,Set,Array,Object,RegExp,Error,console,
    HttpError:class HttpError extends Error {constructor(status,message){super(message);this.status=status;}},
    PRODUCTION_REQUEST_TABLE:"requests",f,studioFirstLinkedId:links,
    productionModeRoutingEnabled, assertManualListSchemaReady, isExplicitManualIdea,
    airtableFetch:async (_env,_table,id,options)=>{const row=records.get(id);if(!row)throw Error("unknown Airtable row "+id);return options?.method==="PATCH"?patch(row,options):row;},
    airtableBatchUpdate:async (_env,_table,updates)=>{for(const item of updates){const row=records.get(item.id);assert.ok(row);Object.assign(row.fields,item.fields);}},
    withOutputApprovalLock:async (_store,_id,action)=>action(),
    outputRowsForProductionRequest:async ()=>[{id:"recPRO0000000001",fields:{Enabled:true,Platform_Output:[OUTPUT]}}],
    loadContentPlatformOutputs:async ()=>outputs,
    arrayOrEmpty:v=>Array.isArray(v)?v:[],
    outputAlreadyApprovedForPublishing:()=>false,
    item4ProductionProfileRecord:async (_env,record)=>{ assert.equal(record.id,REQUEST,"Profile must resolve from Production Request, not output"); return {id:"recProfile0000001"}; },
    item4AssetManifest:row=>JSON.parse(f(row,"Studio_Master_Assets_JSON")||"[]"),
    applyGroundedMediaEdits,appendVerifiedLibraryAssets,validateProducerPlan,planSelectiveRework,verifyFactoryRenderedMedia,
    factoryRevisionReplay,factoryRevisionActiveRender,
    factoryRevisionIdentity:async(requestId,revisionId,actor,note,requestedIds)=>({requestId,revisionId,actor,note,requestedIds}),
    readFactoryRevisionReceipt:async(_env,identity)=>{const prior=receipts.get(identity.revisionId);if(!prior)return null;if(JSON.stringify(prior.identity)!==JSON.stringify(identity))throw Error("revision identity conflict");return prior.result;},
    loadFactoryRevisionSnapshot:async()=>({requestRecord:request,contentId:CONTENT,contentOutputs:outputs}),
    acceptFactoryRevisionAtomic:async(_env,{identity,patches,parentFields})=>{
      if(atomicFailure)throw Error("atomic transaction rolled back");
      for(const row of patches)Object.assign(records.get(row.id).fields,row.fields);
      Object.assign(request.fields,parentFields);
      receipts.set(identity.revisionId,{identity,result:{already_accepted:true,producer_queued:Boolean(parentFields.Studio_Production_Job_JSON),producer_revision_id:identity.revisionId,output_ids:patches.map(p=>p.id)}});
      return {accepted:true,already_accepted:false};
    },
    factoryLatestReviewFeedback:()=>null,
    factoryAppendFeedback:(before,note)=>[before,`[factory-review-feedback]\n${note}\n[/factory-review-feedback]`].filter(Boolean).join("\n"),
    withFactoryRevisionOpen:notes=>notes+"\n[factory-revision-open]",
    listRecords:async (_env,table)=>table==="media"?[media]:[request],
    googleDriveFileId:row=>f(row,"Google Drive File ID"),
    studioProfileRequiresChicagoWatermark:()=>false,
    studioAssetHasChicagoWatermark:()=>true,
    studioAssetSourceDriveId:()=>null,
    ideaLibraryRejectReason:row=>f(row,"Classification_Status")==="Classified"?null:"Unclassified",
  };
  const api=runInNewContext(functions+"\n({factorySendBackContent,factoryVerifyProducerRevisions})",ctx);
  return {api,env,request,outputs,parent,records,media,failAtomic:()=>{atomicFailure=true;}};
}

test("Factory → persisted Producer media changes → isolated render evidence → independent QA → human review",async()=>{
  const {api,env,request,outputs,records}=harness();
  const note="Move existing asset video000000000001 to position 1.";
  const interpretation=interpretFactoryProducerFeedback(note);
  assert.equal(interpretation.automatic,true);
  const receipt=await api.factorySendBackContent(env,REQUEST,[OUTPUT],"staging-user",note,interpretation);
  assert.equal(receipt.producer_queued,true);
  assert.equal(outputs[0].fields.Do_Not_Publish,true);
  assert.equal(outputs[0].fields.Output_Status,"Changes Requested");
  const revised=JSON.parse(request.fields.Studio_Master_Assets_JSON);
  assert.deepEqual(revised.map(x=>x.id),["video000000000001","photo000000000001"]);
  const job=JSON.parse(request.fields.Studio_Production_Job_JSON);
  assert.deepEqual(job.producer_changes,["reorder_media"]);
  assert.equal(job.previous_outputs[0].final_file_url,"https://example.test/old.mp4");
  // No false positive: runner has not completed yet.
  const before=await api.factoryVerifyProducerRevisions(env);
  assert.equal(before.length,0);
  assert.equal(outputs[0].fields.Do_Not_Publish,true);
  // Mimic a successful existing runner handoff; the QA function itself is REAL.
  request.fields.Request_Status="Promoted";
  request.fields.Studio_Production_Job_JSON=JSON.stringify({...job,step:"done"});
  outputs[0].fields.Output_Status="Ready for Review";
  outputs[0].fields.Render_Status="Rendered";
  outputs[0].fields.Final_File_URL="https://example.test/new.mp4";
  outputs[0].fields.Selected_Assets_JSON=JSON.stringify({
    production_request_record_id: REQUEST,
    selected_clips: [
      {source_asset_id:movie.id,media_asset_record_id:movie.media_asset_record_id},
      {source_asset_id:photo.id,media_asset_record_id:photo.media_asset_record_id},
    ],
  });
  const completed=await api.factoryVerifyProducerRevisions(env);
  assert.deepEqual(JSON.parse(JSON.stringify(completed)),[{request_id:REQUEST,quality:"passed"}]);
  assert.equal(outputs[0].fields.Publish_Status,"Not Ready");
  assert.equal(outputs[0].fields.Do_Not_Publish,false);
  assert.notEqual(outputs[0].fields.Review_Status,"Approved");
  assert.match(request.fields.Production_Notes,/state=completed/);
  assert.equal(JSON.parse(request.fields.Studio_Production_Job_JSON).producer_quality.passed,true);
});

test("Factory fails before changing any outputs if a clip trim exceeds the verified source",async()=>{
 const {api,env,request,outputs}=harness();
 const original=JSON.stringify(request.fields);
 const note="Trim existing clip video000000000001 from 1 to 30 seconds.";
 const p=interpretFactoryProducerFeedback(note);
 assert.equal(p.automatic,true);
 await assert.rejects(()=>api.factorySendBackContent(env,REQUEST,[OUTPUT],"staging",note,p),/outside the verified clip duration/);
 assert.equal(JSON.stringify(request.fields),original);
 assert.equal(outputs[0].fields.Do_Not_Publish,false);
});

test("Quality gate never releases the publish hold for a stale render",async()=>{
 const {api,env,request,outputs}=harness();
 const note="Move existing asset video000000000001 to position 1";
 const accepted=await api.factorySendBackContent(env,REQUEST,[OUTPUT],"staging",note,interpretFactoryProducerFeedback(note));
 const job=JSON.parse(request.fields.Studio_Production_Job_JSON);
 request.fields.Request_Status="Promoted";
 request.fields.Studio_Production_Job_JSON=JSON.stringify({...job,step:"done"});
 outputs[0].fields.Output_Status="Ready for Review";
 outputs[0].fields.Render_Status="Rendered";
 const res=await api.factoryVerifyProducerRevisions(env);
 assert.equal(res[0].quality,"retry_pending");
 assert.equal(outputs[0].fields.Do_Not_Publish,true);
 assert.equal(JSON.parse(request.fields.Studio_Production_Job_JSON).producer_quality.passed,false);
});

test("Named creative direction → authoritative asset IDs → revision job → fresh render verification",async()=>{
 const {api,env,request,outputs}=harness();
 const note="Move the original still photo to position 2";
 const directive=interpretFactoryProducerFeedback(note);
 assert.equal(directive.automatic,true);
 assert.equal(directive.media_edits[0].asset_name,"original still");
 const receipt=await api.factorySendBackContent(env,REQUEST,[OUTPUT],"staging-user",note,directive);
 assert.equal(receipt.producer_queued,true);
 const manifest=JSON.parse(request.fields.Studio_Master_Assets_JSON);
 assert.deepEqual(manifest.map(x=>x.id),["video000000000001","photo000000000001"]);
 const job=JSON.parse(request.fields.Studio_Production_Job_JSON);
 assert.deepEqual(job.producer_changes,["reorder_media"]);
 assert.equal(job.producer_media_expectations[0].id,"video000000000001");
 assert.equal(outputs[0].fields.Do_Not_Publish,true);
 request.fields.Request_Status="Promoted";
 request.fields.Studio_Production_Job_JSON=JSON.stringify({...job,step:"done"});
 outputs[0].fields.Output_Status="Ready for Review";
 outputs[0].fields.Render_Status="Rendered";
 outputs[0].fields.Final_File_URL="https://example.test/new-render.mp4";
 outputs[0].fields.Selected_Assets_JSON=JSON.stringify({
   production_request_record_id:REQUEST,
   selected_clips:[
     {source_asset_id:movie.id,media_asset_record_id:movie.media_asset_record_id},
     {source_asset_id:photo.id,media_asset_record_id:photo.media_asset_record_id},
   ],
 });
 const completed=await api.factoryVerifyProducerRevisions(env);
 assert.equal(completed[0].quality,"passed",JSON.stringify(JSON.parse(request.fields.Studio_Production_Job_JSON).producer_quality));
 assert.equal(outputs[0].fields.Publish_Status,"Not Ready");
 assert.notEqual(outputs[0].fields.Review_Status,"Approved");
});
test("Unmatched named asset rejects before changing Airtable",async()=>{
 const {api,env,request,outputs}=harness();
 const old=JSON.stringify(request.fields);
 const note="Move the missing skyline photo to position 1";
 await assert.rejects(
  ()=>api.factorySendBackContent(env,REQUEST,[OUTPUT],"staging-user",note,interpretFactoryProducerFeedback(note)),
  /not uniquely resolved/
 );
 assert.equal(JSON.stringify(request.fields),old);
 assert.equal(outputs[0].fields.Do_Not_Publish,false);
});

test("Factory appends a unique profile-owned classified library still and independently verifies a fresh render",async()=>{
 const {api,env,request,outputs}=harness();
 const note="Add library photo named: Chicago River Night";
 const producer=interpretFactoryProducerFeedback(note);
 assert.equal(producer.automatic,true);
 const receipt=await api.factorySendBackContent(env,REQUEST,[OUTPUT],"staging",note,producer);
 assert.equal(receipt.producer_queued,true);
 assert.equal(request.fields.Studio_Master_Asset_Count,3);
 const assets=JSON.parse(request.fields.Studio_Master_Assets_JSON);
 assert.equal(assets.length,3);
 assert.equal(assets[2].media_asset_record_id,"rec12345678901234");
 assert.equal(assets[2].google_drive_file_id,"verified-photo-drive-3");
 assert.equal(outputs[0].fields.Do_Not_Publish,true);
 const job=JSON.parse(request.fields.Studio_Production_Job_JSON);
 assert.deepEqual(job.producer_changes,["add_photos"]);
 assert.deepEqual(job.producer_changed_asset_ids,[assets[2].id]);
 // The production runner supplies final-file and source-selection evidence.
 request.fields.Request_Status="Promoted";
 request.fields.Studio_Production_Job_JSON=JSON.stringify({...job,step:"done"});
 outputs[0].fields.Output_Status="Ready for Review";
 outputs[0].fields.Render_Status="Rendered";
 outputs[0].fields.Final_File_URL="https://example.test/new.mp4";
 outputs[0].fields.Selected_Assets_JSON=JSON.stringify({
  production_request_record_id:REQUEST,
  selected_clips:assets.map(a=>({source_asset_id:a.id,media_asset_record_id:a.media_asset_record_id})),
 });
 const res=await api.factoryVerifyProducerRevisions(env);
 assert.deepEqual(JSON.parse(JSON.stringify(res)),[{request_id:REQUEST,quality:"passed"}]);
 assert.equal(outputs[0].fields.Do_Not_Publish,false);
 assert.equal(outputs[0].fields.Publish_Status,"Not Ready");
 assert.notEqual(outputs[0].fields.Review_Status,"Approved");
});
test("cross-city library media is rejected BEFORE any Factory output is held",async()=>{
 const {api,env,request,outputs,media}=harness();
 media.fields.Content_Profile=["recWrongProfile00"];
 const notes=JSON.stringify(request.fields);
 await assert.rejects(()=>api.factorySendBackContent(env,REQUEST,[OUTPUT],"staging",
  "Include library photo: rec12345678901234",
  interpretFactoryProducerFeedback("Include library photo: rec12345678901234")),/not owned by this content profile/);
 assert.equal(outputs[0].fields.Do_Not_Publish,false);
 assert.equal(JSON.stringify(request.fields),notes);
});

test("routing-enabled unsupported automatic Factory revision leaves output and request untouched",async()=>{
  const {api,env,request,outputs,records}=harness();
  env.STUDIO_PRODUCTION_MODE_ROUTING="true";
  env.STUDIO_PRODUCTION_MODE_CAPTURE="true";
  records.get(IDEA).fields={Studio_Production_Mode:"automatic",Studio_Production_Source:"idea"};
  const before=JSON.stringify({request,outputs});
  await assert.rejects(()=>api.factorySendBackContent(env,REQUEST,[OUTPUT],"staging","Unsupported creative change",{automatic:false,reason:"unsupported"}),/no outputs changed/);
  assert.equal(JSON.stringify({request,outputs}),before);
});

test("Full-content revision cannot reset an active sibling render",async()=>{
 const {api,env,request,outputs}=harness();
 outputs[0].fields.Render_Status="Rendering";
 outputs[0].fields.Remotion_Job_ID="existing-render";
 const before=JSON.stringify([request,outputs]);
 const note="Move existing asset video000000000001 to position 1";
 await assert.rejects(()=>api.factorySendBackContent(env,REQUEST,[OUTPUT],"staging",note,interpretFactoryProducerFeedback(note)),err=>err.status===409&&err.factoryRevisionRejectedBeforeWrite==="active_render");
 assert.equal(JSON.stringify([request,outputs]),before);
});

test("Atomic revision failure cannot leave a partial parent/output hold",async()=>{
 const h=harness();
 const before=JSON.stringify([h.request,h.outputs]);
 h.failAtomic();
 const note="Move existing asset video000000000001 to position 1";
 await assert.rejects(()=>h.api.factorySendBackContent(h.env,REQUEST,[OUTPUT],"staging",note,interpretFactoryProducerFeedback(note)),/atomic transaction rolled back/);
 assert.equal(JSON.stringify([h.request,h.outputs]),before);
});
test("A committed exact revision is replayed without resetting the runner or outputs",async()=>{
 const h=harness(), note="Move existing asset video000000000001 to position 1", nonce="fpr-"+"a".repeat(32);
 const first=await h.api.factorySendBackContent(h.env,REQUEST,[OUTPUT],"staging",note,interpretFactoryProducerFeedback(note),nonce);
 assert.equal(first.producer_revision_id,nonce);
 h.request.fields.Studio_Production_Job_JSON=JSON.stringify({...JSON.parse(h.request.fields.Studio_Production_Job_JSON),step:"render"});
 const before=JSON.stringify([h.request,h.outputs]);
 const again=await h.api.factorySendBackContent(h.env,REQUEST,[OUTPUT],"staging",note,interpretFactoryProducerFeedback(note),nonce);
 assert.equal(again.already_accepted,true);
 assert.equal(JSON.stringify([h.request,h.outputs]),before);
});
