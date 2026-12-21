import test from "node:test";
import assert from "node:assert/strict";
import {S,reservePlan,rebindPlan,replacementTransfer,replacementFilename} from "./issue4874-bryant-replacement.mjs";
const oldUrl="https://example.test/"+S.oldDrive+".jpg";
const newDrive="new-drive-id",newAlias="recNewVariant",newId="new-media-uuid",newUrl="https://example.test/"+newDrive+".jpg",digest="b".repeat(64);
const media=(id,alias,drive)=>({id,airtable_record_id:alias,google_drive_file_id:drive,asset_status:"Available",active:true,do_not_use:false,mime_type:"image/jpeg",metadata:{rights_status:"Owned",artifact_lifecycle_v1:{source_sha256:S.sha,output_sha256:S.sha}}});
function fixture(){
 const masters=Array.from({length:10},(_,i)=>({id:i===6?S.asset:"asset"+i,order:i+1,media_asset_record_id:i===6?S.source:"source"+i,google_drive_file_id:i===6?S.sourceDrive:"drive"+i}));
 const slots=masters.map(x=>({...x,variants:{"4:5":{google_drive_file_id:x.id===S.asset?S.oldDrive:"other",media_asset_record_id:x.media_asset_record_id,preview_url:x.id===S.asset?oldUrl:"other"},"9:16":{keep:true}}}));
 const request={id:S.requestId,airtable_record_id:S.request,request_status:"Promoted",variant_status:"Ready",production_job:{job_id:S.job,step:"escalated",heal:{resume_count:5},error:"Native gallery source "+S.oldMedia+": Native gallery source geometry invalid: JPEG 720x900"},master_assets:masters,variant_manifest:{assets:slots,complete:true,plan_complete:true,ready_count:20,target_count:20,plan_ready_count:20,plan_target_count:20,plan_ratios:["4:5","9:16"]}};
 const old={id:S.oldId,airtable_record_id:S.old,status:"Ready",attempt_count:1,source_media_asset_id:null,generated_media_asset_id:null,payload:{transfer_id:S.oldTransfer,production_request_record_id:S.request,source_asset_id:S.asset,source_order:7,asset_kind:"Platform Variant",aspect_ratio:"4:5",variant_style:"center",source_drive_file_id:S.sourceDrive,source_media_asset_id:S.source,drive_file_id:S.oldDrive,generated_media_asset_id:S.oldMedia,media_asset_record_id:S.oldMedia,preview_status:"Ready",preview_url:oldUrl,preview_artifact_lifecycle_v1:{output_sha256:S.sha},target_drive_folder_id:"folder",target_production_request_output_ids:S.outputs.map(x=>x.destAlias),width:1080,height:1350}};
 const outputs=S.outputs.map(x=>{
  const render=masters.map(a=>({order:a.order,src:a.order===7?oldUrl:"unchanged",url:a.order===7?oldUrl:"unchanged",googleDriveFileId:a.order===7?S.oldDrive:"other",mediaAssetRecordId:a.media_asset_record_id}));
  const selected={production_request_record_id:S.request,platform:x.platform,output_type:x.kind,aspect_ratio:"4:5",authority:"studio_owner_uploaded_exact_source",selection_status:"Selected",selected_clips:masters.map(a=>({source_asset_id:a.id,order:a.order,src:a.order===7?oldUrl:"unchanged",url:a.order===7?oldUrl:"unchanged",google_drive_file_id:a.order===7?S.oldDrive:"other",media_asset_record_id:a.media_asset_record_id})),render_prep:{render_clip_list_json:JSON.stringify(render)}};
  const out={id:x.id,airtable_record_id:x.alias,output_number:x.number,platform:x.platform,studio_output_type:x.kind,output_status:"In Production",render_status:"Native Photo Route",review_status:"Pending Review",publish_status:"Not Ready",do_not_publish:false,auto_publish_enabled:false,selected_assets:selected,render_clip_list:render,selected_assets_text:JSON.stringify(selected),render_clip_list_text:JSON.stringify(render)};
  for(const k of ["production_approved_at","publish_hold_reason","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","studio_preview_url","final_file_url","publish_asset_url","remotion_job_id","asset_set_revision"])out[k]=null;
  return out;
 });
 return {request,old,source:media(S.sourceId,S.source,S.sourceDrive),oldMedia:media(S.oldMediaId,S.oldMedia,S.oldDrive),outputs,targets:S.outputs.map(x=>({transfer_id:S.oldId,production_request_output_id:x.dest})),destinations:S.outputs.map(x=>({id:x.dest,airtable_record_id:x.destAlias,production_request_id:S.requestId,platform_output_id:x.id,enabled:true,aspect_ratio:"4:5"})),replacements:[]};
}
const oldProof={source_drive_id:S.sourceDrive,old_drive_id:S.oldDrive,source_sha256:S.sha,old_sha256:S.sha,full_decode:true,format:"JPEG",width:720,height:900};
function finished(){
 const f=fixture(),p=reservePlan(f,oldProof);
 Object.assign(f.request,p.request_patch);
 f.request.variant_manifest.assets[6].variants["4:5"]={google_drive_file_id:newDrive,media_asset_record_id:newAlias,preview_url:newUrl};
 f.request.variant_status="Ready";f.request.variant_manifest.plan_complete=true;
 f.replacements=[{id:"new-transfer",status:"Ready",source_media_asset_id:S.sourceId,generated_media_asset_id:newId,payload:{...p.new_transfer.payload,drive_file_id:newDrive,drive_url:"https://drive.google.com/file/d/"+newDrive+"/view",generated_media_asset_id:newAlias,media_asset_record_id:newAlias,preview_status:"Ready",preview_url:newUrl,preview_artifact_lifecycle_v1:{output_sha256:digest}}}];
 f.newMedia=media(newId,newAlias,newDrive);f.newMedia.metadata.artifact_lifecycle_v1.output_sha256=digest;
 f.newTargets=S.outputs.map(x=>({transfer_id:"new-transfer",production_request_output_id:x.dest}));
 return f;
}
const proof={source_sha256:S.sha,drive_id:newDrive,preview_url:newUrl,full_decode:true,format:"JPEG",width:1080,height:1350,output_sha256:digest,preview_sha256:digest};
test("reserve only one new unique transfer without modifying old row or outputs",()=>{const f=fixture(),before=structuredClone(f),p=reservePlan(f,oldProof);assert.deepEqual(f,before);assert.equal(p.new_transfer.payload.transfer_id,replacementTransfer);assert.equal(p.new_transfer.payload.target_file_name,replacementFilename);assert.equal(p.new_transfer.status,"Pending");assert.equal(p.new_transfer.payload.drive_file_id,undefined);assert.equal(p.request_patch.variant_manifest.ready_count,19);assert.equal(p.request_patch.variant_manifest.assets[6].variants["4:5"],undefined);assert.deepEqual(p.request_patch.variant_manifest.assets[6].variants["9:16"],{keep:true});assert.deepEqual(p.request_patch.variant_manifest.assets.slice(0,6),f.request.variant_manifest.assets.slice(0,6));assert.equal(p.old_transfer_patch,null);assert.deepEqual(p.output_patches,[])});
for(const [name,mutate] of Object.entries({wrongRequest:f=>f.request.id="bad",wrongSource:f=>f.source.google_drive_file_id="bad",hold:f=>f.outputs[0].publish_hold_reason="hold",approved:f=>f.outputs[1].production_approved_at="now",extraTarget:f=>f.targets.push(f.targets[0]),wrongSlot:f=>f.outputs[0].selected_assets.selected_clips[6].url="wrong",duplicate:f=>f.replacements.push({}),textDrift:f=>f.outputs[0].render_clip_list_text="[]",wrongRights:f=>f.source.metadata.rights_status="Unknown",jobChanged:f=>f.request.production_job.step="stamp"}))test("reserve refuses "+name,()=>{const f=fixture();mutate(f);assert.throws(()=>reservePlan(f,oldProof),/bryant_replacement_/);});
test("rebind updates exact selected/render typed and text copies, not siblings or lifecycle",()=>{const f=finished(),before=structuredClone(f),p=rebindPlan(f,proof);assert.deepEqual(f,before);assert.equal(p.output_patches.length,2);for(const [i,{patch}] of p.output_patches.entries()){assert.deepEqual(Object.keys(patch).sort(),["render_clip_list","render_clip_list_text","selected_assets","selected_assets_text"]);assert.equal(patch.selected_assets.selected_clips[6].media_asset_record_id,newAlias);assert.equal(patch.render_clip_list[6].googleDriveFileId,newDrive);assert.deepEqual(JSON.parse(patch.selected_assets_text),patch.selected_assets);assert.deepEqual(JSON.parse(patch.selected_assets.render_prep.render_clip_list_json),patch.render_clip_list);assert.deepEqual(JSON.parse(patch.render_clip_list_text),patch.render_clip_list);assert.deepEqual(patch.render_clip_list.slice(0,6),before.outputs[i].render_clip_list.slice(0,6));}assert.equal(p.production_job_patch,null);});
for(const [name,mutate] of Object.entries({oldDrive:f=>f.replacements[0].payload.drive_file_id=S.oldDrive,missingTyped:f=>f.replacements[0].generated_media_asset_id=null,wrongManifest:f=>f.request.variant_manifest.assets[6].variants["4:5"].media_asset_record_id=S.source,wrongTarget:f=>f.newTargets.pop(),changedOutput:f=>f.outputs[1].studio_preview_url="existing"}))test("rebind refuses "+name,()=>{const f=finished();mutate(f);assert.throws(()=>rebindPlan(f,proof),/bryant_replacement_/);});
for(const p of [{width:720,height:900},{full_decode:false},{preview_sha256:S.sha},{source_sha256:"bad"},{output_sha256:S.sha}])test("rebind refuses invalid byte proof "+JSON.stringify(p),()=>assert.throws(()=>rebindPlan(finished(),{...proof,...p}),/bryant_replacement_/));

test("reserve refuses missing or changed physical evidence",()=>{assert.throws(()=>reservePlan(fixture()),/old_physical_proof/);assert.throws(()=>reservePlan(fixture(),{...oldProof,width:1080}),/old_physical_proof/);});

import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
test("actual Worker key and filename agree with reservation, unchanged 9:16 and untouched legacy",()=>{
 const worker=readFileSync(new URL("../../apps/studio-api/worker-functions-01.mjs",import.meta.url),"utf8");
 const names=["item4VariantTargetFileName","item4CropTransferSuffix","item4QueueTransferId"];
 const defs=names.map(n=>{const i=worker.indexOf("export function "+n+"("),j=worker.indexOf("/*__STUDIO_WORKER_END:"+n+"__*/",i);assert.ok(i>=0&&j>i);return worker.slice(i,j).replace(/^export /,"");}).join("\n");
 const api=runInNewContext(defs+"\n({"+names.join(",")+"})",{ITEM4_VARIANT_RECIPE_VERSION:"fill-crop-v2",item4VariantRatioKey:r=>r.replace(":","x"),item4CropStyleToken:()=>"center",item4SafeFileName:n=>n.replaceAll(" ","-")});
 const master=fixture().request.master_assets[6];master.name="Bryant Park 5";
 assert.equal(api.item4QueueTransferId(S.request,S.asset,"4:5",master),S.oldTransfer);
 master.gallery_repair_revision=S.revision;
 assert.equal(api.item4QueueTransferId(S.request,S.asset,"4:5",master),replacementTransfer);
 assert.equal(api.item4VariantTargetFileName(master,"4:5",S.request),replacementFilename);
 assert.equal(api.item4QueueTransferId(S.request,S.asset,"9:16",master),S.oldTransfer.replace("4x5","9x16"));
 assert.throws(()=>api.item4QueueTransferId("other",S.asset,"4:5",master),/Unrecognized/);
 assert.throws(()=>api.item4QueueTransferId(S.request,S.asset,"4:5",{...master,order:8}),/Unrecognized/);
});
