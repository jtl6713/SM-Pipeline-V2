// #4874 exact Bryant Park replacement planning contract. No I/O or mutation.
// Callers must obtain the full canonical snapshot under a protected governor
// lease, then apply the entire returned write-set in ONE database transaction
// with exact prior-row CAS; this module alone grants no admission authority.
import {createHash} from "node:crypto";
import {isDeepStrictEqual} from "node:util";
export const S=Object.freeze({
 request:"recaiCRhEnpQKD04a",requestId:"659e74fd-13d8-497b-bde0-6fb080e9bab5",
 job:"spj-db09a844d8f1",asset:"394d44116a4f4e16a3",order:7,
 source:"rec0SOY3KQ7hDzdAH",sourceId:"85f7554e-7341-4cc0-a04a-4360bf79d01f",
 sourceDrive:"17fPK4X0lpHLGsA3C8IhczJbOVGBl39-x",
 old:"rec8su5GEAChQsN6g",oldId:"7caed520-3628-4c06-9f6f-5c9e52e02cf0",
 oldMedia:"rec5nYxqqCXFSXbDp",oldMediaId:"20dd8cd5-e63e-4f66-ae53-b7117fcf2d5d",
 oldDrive:"1Kuq_1p37KtUJ8dBwZOoS7LMCZhM7tywt",
 sha:"a51f719f7e4a7041d544269ae66fc1934a3d15fe96fe01cdf0cd9f9379518b0f",
 revision:"r4874-bryant-geometry-v1",
 oldTransfer:"ITEM4-VARIANT-fill-crop-v2-recaiCRhEnpQKD04a-394d44116a4f4e16a3-4x5",
 outputs:Object.freeze([
 Object.freeze({id:"06c449ec-c9e2-4054-a3ca-6d15f2aa81ae",alias:"recKyJz0H4DKvp01y",number:13249,platform:"Instagram",kind:"Carousel",dest:"86fb865d-c502-4a23-a576-6147ac98930a",destAlias:"rec6yJYpOxCqUoFHc"}),
 Object.freeze({id:"5b44564f-ff7e-4532-b607-3e8f18f0c391",alias:"rec8NDFb3nXiGiopS",number:13265,platform:"Facebook",kind:"Multi-Image Post",dest:"fe2883b5-6941-41f6-83e4-be728440a5a9",destAlias:"recu3hgd1h51auhBi"})])
});
const fail=(ok,reason)=>{if(!ok)throw Error("bryant_replacement_"+reason)};
const one=(rows,pred,reason)=>{fail(Array.isArray(rows),reason);const hits=rows.filter(pred);fail(hits.length===1,reason);return hits[0]};
const equalSet=(a,b)=>Array.isArray(a)&&a.length===b.length&&new Set(a).size===a.length&&b.every(x=>a.includes(x));
const nonempty=x=>typeof x==="string"&&x.length>0;
const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const copy=x=>structuredClone(x);
export const replacementTransfer=S.oldTransfer+"-"+S.revision;
export const replacementFilename="Bryant-Park-5__4x5__fill-crop-v2-"+S.revision+".jpg";
function exactMedia(m,id,alias,drive) {
 fail(m?.id===id&&m.airtable_record_id===alias&&m.google_drive_file_id===drive&&m.asset_status==="Available"&&m.active===true&&m.do_not_use===false&&m.mime_type==="image/jpeg"&&m.metadata?.rights_status==="Owned","media_identity");
}
function validate(snapshot,phase) {
 const {request,old,source,oldMedia,outputs,targets,destinations}=snapshot;
 fail(request?.id===S.requestId&&request.airtable_record_id===S.request&&request.request_status==="Promoted"&&request.production_job?.job_id===S.job&&request.production_job.step==="escalated"&&request.production_job.heal?.resume_count===5&&request.production_job.error==="Native gallery source "+S.oldMedia+": Native gallery source geometry invalid: JPEG 720x900","job_identity");
 fail(old?.id===S.oldId&&old.airtable_record_id===S.old&&old.status==="Ready"&&old.attempt_count===1&&old.source_media_asset_id===null&&old.generated_media_asset_id===null,"old_identity");
 const p=old.payload;
 fail(p?.transfer_id===S.oldTransfer&&p.production_request_record_id===S.request&&p.source_asset_id===S.asset&&p.source_order===S.order&&p.asset_kind==="Platform Variant"&&p.aspect_ratio==="4:5"&&p.variant_style==="center"&&p.source_drive_file_id===S.sourceDrive&&p.source_media_asset_id===S.source&&p.drive_file_id===S.oldDrive&&p.generated_media_asset_id===S.oldMedia&&p.media_asset_record_id===S.oldMedia&&p.preview_status==="Ready"&&nonempty(p.preview_url)&&p.preview_artifact_lifecycle_v1?.output_sha256===S.sha&&nonempty(p.target_drive_folder_id),"old_payload");
 exactMedia(source,S.sourceId,S.source,S.sourceDrive);exactMedia(oldMedia,S.oldMediaId,S.oldMedia,S.oldDrive);
 fail(oldMedia.metadata?.artifact_lifecycle_v1?.source_sha256===S.sha&&oldMedia.metadata.artifact_lifecycle_v1.output_sha256===S.sha,"old_byte_identity");
 fail(equalSet(targets.map(t=>t.production_request_output_id),S.outputs.map(t=>t.dest))&&targets.every(t=>t.transfer_id===S.oldId),"target_links");
 fail(equalSet(p.target_production_request_output_ids,S.outputs.map(t=>t.destAlias)),"target_payload");
 fail(outputs.length===2&&destinations.length===2,"destination_cardinality");
 const master=one(request.master_assets,x=>x.id===S.asset,"master");
 fail(master.order===S.order&&master.media_asset_record_id===S.source&&master.google_drive_file_id===S.sourceDrive&&!master.source_google_drive_file_id,"master_lineage");
 fail(phase==="reserve"?master.gallery_repair_revision==null:master.gallery_repair_revision===S.revision,"revision");
 const slot=one(request.variant_manifest?.assets,x=>x.id===S.asset,"manifest_slot");
 fail(slot.order===S.order&&slot.google_drive_file_id===S.sourceDrive&&slot.media_asset_record_id===S.source,"manifest_source");
 if(phase==="reserve")fail(slot.variants?.["4:5"]?.google_drive_file_id===S.oldDrive&&slot.variants["4:5"].media_asset_record_id===S.source&&slot.variants["4:5"].preview_url===p.preview_url,"manifest_old");
 for(const spec of S.outputs) {
  const out=one(outputs,x=>x.id===spec.id,"output"),d=one(destinations,x=>x.id===spec.dest,"destination");
  fail(d.airtable_record_id===spec.destAlias&&d.production_request_id===S.requestId&&d.platform_output_id===spec.id&&d.enabled===true&&d.aspect_ratio==="4:5","destination_identity");
  fail(out.airtable_record_id===spec.alias&&out.output_number===spec.number&&out.platform===spec.platform&&out.studio_output_type===spec.kind&&out.output_status==="In Production"&&out.render_status==="Native Photo Route"&&out.review_status==="Pending Review"&&out.publish_status==="Not Ready"&&out.do_not_publish===false&&out.auto_publish_enabled===false,"output_state");
  for(const k of ["production_approved_at","publish_hold_reason","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","studio_preview_url","final_file_url","publish_asset_url","remotion_job_id","asset_set_revision"])fail(out[k]===null,"output_"+k);
  const s=out.selected_assets;
  fail(s?.production_request_record_id===S.request&&s.platform===spec.platform&&s.output_type===spec.kind&&s.aspect_ratio==="4:5"&&s.selection_status==="Selected"&&s.authority==="studio_owner_uploaded_exact_source","selection");
  fail(isDeepStrictEqual(JSON.parse(out.selected_assets_text),s)&&isDeepStrictEqual(JSON.parse(out.render_clip_list_text),out.render_clip_list)&&isDeepStrictEqual(JSON.parse(s.render_prep.render_clip_list_json),out.render_clip_list),"manifest_text_parity");
  fail(s.selected_clips.length===10&&out.render_clip_list.length===10&&request.master_assets.length===10&&request.variant_manifest.assets.length===10&&s.selected_clips.every((c,i)=>c.order===i+1&&c.source_asset_id===request.master_assets[i].id)&&out.render_clip_list.every((c,i)=>c.order===i+1),"clip_order");
  const selected=one(s.selected_clips,x=>x.source_asset_id===S.asset,"selected_slot");
  const render=one(out.render_clip_list,x=>x.order===S.order,"render_slot");
  for(const c of [selected,render])fail(c.order===S.order&&c.url===p.preview_url&&c.src===p.preview_url,"clip_url");
  fail(selected.google_drive_file_id===S.oldDrive&&selected.media_asset_record_id===S.source&&render.googleDriveFileId===S.oldDrive&&render.mediaAssetRecordId===S.source,"clip_authority");
 }
 return {master,slot,p};
}
// Reservation does not overwrite the old transfer or touch either output.
// It removes only the invalid manifest slot and creates a new Pending transfer;
// apply together, with snapshot CAS and exact target links, or not at all.
export function reservePlan(snapshot,proof) {
 const {p}=validate(snapshot,"reserve");
 fail(proof?.source_drive_id===S.sourceDrive&&proof.old_drive_id===S.oldDrive&&proof.source_sha256===S.sha&&proof.old_sha256===S.sha&&proof.full_decode===true&&proof.format==="JPEG"&&proof.width===720&&proof.height===900,"old_physical_proof");
 fail(Array.isArray(snapshot.replacements)&&snapshot.replacements.length===0,"already_reserved");
 const request=copy(snapshot.request),manifest=request.variant_manifest;
 const master=one(request.master_assets,x=>x.id===S.asset,"master");
 master.gallery_repair_revision=S.revision;
 const slot=one(manifest.assets,x=>x.id===S.asset,"manifest_slot");
 fail(manifest.complete===true&&manifest.plan_complete===true&&manifest.ready_count===manifest.target_count&&manifest.plan_ready_count===manifest.plan_target_count&&manifest.plan_ratios?.includes("4:5"),"manifest_counts");
 delete slot.variants["4:5"];
 manifest.ready_count--;manifest.plan_ready_count--;manifest.complete=false;manifest.plan_complete=false;
 const payload=Object.fromEntries(["asset_kind","aspect_ratio","source_asset_id","source_order","source_name","source_mime_type","source_extension","source_size_bytes","source_drive_file_id","source_media_asset_id","production_request_record_id","target_drive_folder_id","target_production_request_output_ids","variant_style","width","height"].map(k=>[k,copy(p[k])]));
 Object.assign(payload,{transfer_id:replacementTransfer,target_file_name:replacementFilename,preview_status:"Pending"});
 return {phase:"reserve",revision:S.revision,expected_snapshot_sha256:hash(snapshot),request_patch:{master_assets:request.master_assets,variant_manifest:manifest,variant_status:"Preparing"},new_transfer:{status:"Pending",attempt_count:0,source_media_asset_id:S.sourceId,generated_media_asset_id:null,payload},target_ids:S.outputs.map(x=>x.dest),output_patches:[],old_transfer_patch:null};
}
// Rebind only after the new immutable transfer was completed by ordinary
// governed Item4 and its physical Drive AND preview bytes were verified.
// proof is internal Runner evidence, never an HTTP body or operator checkbox.
export function rebindPlan(snapshot,proof) {
 const {slot}=validate(snapshot,"rebind");
 const r=one(snapshot.replacements,x=>x.payload?.transfer_id===replacementTransfer,"replacement");
 fail(snapshot.replacements.length===1&&r.status==="Ready"&&r.id!==S.oldId&&r.source_media_asset_id===S.sourceId&&nonempty(r.generated_media_asset_id)&&r.generated_media_asset_id!==S.oldMediaId&&r.payload.source_drive_file_id===S.sourceDrive&&r.payload.source_asset_id===S.asset&&r.payload.source_order===S.order&&r.payload.aspect_ratio==="4:5"&&r.payload.target_file_name===replacementFilename,"replacement_identity");
 const p=r.payload,m=snapshot.newMedia;
 fail(nonempty(p.drive_file_id)&&p.drive_file_id!==S.oldDrive&&p.drive_file_id!==S.sourceDrive&&nonempty(p.generated_media_asset_id)&&p.generated_media_asset_id!==S.oldMedia&&p.generated_media_asset_id!==S.source&&p.media_asset_record_id===p.generated_media_asset_id&&p.preview_status==="Ready"&&nonempty(p.preview_url)&&p.preview_url!==snapshot.old.payload.preview_url&&p.preview_url.includes(p.drive_file_id),"replacement_authority");
 exactMedia(m,r.generated_media_asset_id,p.generated_media_asset_id,p.drive_file_id);
 fail(equalSet(snapshot.newTargets.map(t=>t.production_request_output_id),S.outputs.map(t=>t.dest))&&snapshot.newTargets.every(t=>t.transfer_id===r.id),"replacement_targets");
 fail(m.metadata?.artifact_lifecycle_v1?.source_sha256===S.sha&&m.metadata.artifact_lifecycle_v1.output_sha256===proof?.output_sha256&&proof?.source_sha256===S.sha&&proof.drive_id===p.drive_file_id&&proof.preview_url===p.preview_url&&proof.full_decode===true&&proof.format==="JPEG"&&proof.width>=1080&&proof.height>=1350&&proof.width*5===proof.height*4&&/^[a-f0-9]{64}$/.test(proof.output_sha256)&&proof.output_sha256!==S.sha&&proof.output_sha256===proof.preview_sha256&&proof.output_sha256===p.preview_artifact_lifecycle_v1?.output_sha256,"replacement_byte_proof");
 const v=slot.variants?.["4:5"];
 fail(v?.google_drive_file_id===p.drive_file_id&&v.media_asset_record_id===p.generated_media_asset_id&&v.preview_url===p.preview_url&&snapshot.request.variant_status==="Ready"&&snapshot.request.variant_manifest.plan_complete===true,"replacement_manifest");
 const output_patches=snapshot.outputs.map(out=>{
  const selected=copy(out.selected_assets),render=copy(out.render_clip_list);
  Object.assign(one(selected.selected_clips,x=>x.source_asset_id===S.asset,"selected"),{src:p.preview_url,url:p.preview_url,google_drive_file_id:p.drive_file_id,google_drive_url:p.drive_url,media_asset_record_id:p.generated_media_asset_id,asset_name:replacementFilename});
  Object.assign(one(render,x=>x.order===S.order,"render"),{src:p.preview_url,url:p.preview_url,googleDriveFileId:p.drive_file_id,mediaAssetRecordId:p.generated_media_asset_id,assetName:replacementFilename});
  selected.render_prep.render_clip_list_json=JSON.stringify(render);
  return {id:out.id,patch:{selected_assets:selected,render_clip_list:render,selected_assets_text:JSON.stringify(selected),render_clip_list_text:JSON.stringify(render)}};
 });
 return {phase:"rebind",revision:S.revision,expected_snapshot_sha256:hash(snapshot),output_patches,old_transfer_patch:null,production_job_patch:null};
}
