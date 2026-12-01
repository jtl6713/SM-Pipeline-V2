/** Quality Agent issue #3498: observe current lifecycle metadata.
 * Shared variants are reusable, potentially finished slideshow inputs. No
 * metadata record is authorization for physical deletion. This sampler is
 * intentionally bounded and never guesses absence of dependencies.
 */
export const ARTIFACT_LIFECYCLE_SIGNATURE="QA-ARTIFACT-LIFECYCLE-3498";
const MAX_ROWS=24;
const str=v=>typeof v==="string"?v.trim():"";
const hash=v=>/^[a-f0-9]{64}$/.test(str(v));
const positiveInt=v=>Number.isSafeInteger(v)&&v>0;
const obj=v=>v&&typeof v==="object"&&!Array.isArray(v);
export function shouldRunArtifactLifecycleCensus({cron,minute,source,configured,disabled=false}={}) {
  return cron==="* * * * *"&&source==="supabase"&&configured===true&&disabled!==true
    &&Number.isInteger(minute)&&minute>=0&&minute<=59&&minute%15===11;
}
export function classifyArtifactLifecycle(row) {
  if (!obj(row)) return "unknown_row";
  const m=obj(row.metadata)?row.metadata:{};
  const lifecycle=obj(m.artifact_lifecycle_v1)?m.artifact_lifecycle_v1:null;
  if (!lifecycle) return "legacy_unknown_protected";
  if (lifecycle.schema_version!==1||lifecycle.producer!=="item4.platform_variant"
    ||lifecycle.artifact_class!=="shared_derivative"
    ||lifecycle.retention_state!=="protected_pending_dependency_verification")
    return "unknown_lifecycle_protected";
  if (lifecycle.provider!=="google_drive"||!str(row.google_drive_file_id)
    ||lifecycle.provider_file_id!==row.google_drive_file_id
    ||lifecycle.transfer_id!==m.studio_transfer_id
    ||!str(lifecycle.source_drive_file_id)||lifecycle.source_drive_file_id===row.google_drive_file_id
    ||!str(lifecycle.source_media_asset_id)||!str(lifecycle.source_asset_identity)
    ||!str(lifecycle.recipe_version)||!str(lifecycle.aspect_ratio)
    ||!hash(lifecycle.source_sha256)||!hash(lifecycle.output_sha256)
    ||!hash(lifecycle.watermark_sha256)||!positiveInt(lifecycle.output_bytes)
    ||lifecycle.output_bytes!==row.file_size_bytes) return "incomplete_provenance_protected";
  if (row.do_not_use===true||row.active!==true) return "hold_or_inactive_protected";
  return "shared_derivative_protected";
}
export async function runArtifactLifecycleCensus({read,logger=()=>{},now=Date.now()}={}) {
  const out={signature:ARTIFACT_LIFECYCLE_SIGNATURE,status:"unavailable",scope:"recent_variant_sample",
    limit:MAX_ROWS,scanned:0,protected:0,candidates:0,deleted:0,bytes_reclaimed:0,
    recorded_bytes:0,unknown_sizes:0,reasons:{},oldest_sample_age_hours:null,
    deletion_authority:false,provider_inventory_verified:false};
  if(typeof read!=="function") {logger(out);return out;}
  try {
    const rows=await read("media_assets?select=id,google_drive_file_id,file_size_bytes,active,do_not_use,created_at,metadata"
      +"&metadata->>studio_transfer_id=like.ITEM4-VARIANT-*&order=created_at.desc,id.desc&limit="+MAX_ROWS);
    if(!Array.isArray(rows)||rows.length>MAX_ROWS) throw Error("invalid_sample");
    const seen=new Set();
    for(const row of rows) {
      if(!obj(row)||!str(row.id)||seen.has(row.id))throw Error("invalid_identity");
      seen.add(row.id);
    }
    out.status="checked";
    for(const row of rows) {
      const reason=classifyArtifactLifecycle(row);
      out.reasons[reason]=(out.reasons[reason]||0)+1;
      out.scanned++;
      out.protected++;
      if(positiveInt(row.file_size_bytes)&&Number.isSafeInteger(out.recorded_bytes+row.file_size_bytes))
        out.recorded_bytes+=row.file_size_bytes;
      else out.unknown_sizes++;
      const created=Date.parse(row.created_at);
      if(Number.isFinite(created)&&Number.isFinite(now)&&created<=now)
        out.oldest_sample_age_hours=Math.max(out.oldest_sample_age_hours??0,Math.round((now-created)/36000)/100);
    }
  } catch {
    // No absence-of-evidence clearance, no full-catalog claim.
    out.status="unavailable";
  }
  logger(out);
  return out;
}

/** Separate bounded read-only A3 evidence probe. Never schedules classification
 * or labels missing evidence as a failed extraction. No frame bytes or IDs logged. */
const PRIVATE_EXTRACTOR_COMMIT="695627e66c84472c9af2010d0f27a717f9ab69cf";
export async function runPrivateFrameEvidenceCensus({read,logger=()=>{},now=Date.now()}={}) {
  const out={signature:"QA-A3-PRIVATE-EVIDENCE-3498",status:"unavailable",scope:"recent_classified_video_sample",
    limit:MAX_ROWS,scanned:0,exact_private_receipts:0,other_inline_receipts:0,missing_or_invalid_receipts:0,
    recent_updates:0,latest_private_sample_age_hours:null,classification_submitted:0,deletion_authority:false};
  try {
    if(typeof read!=="function")throw Error("reader_missing");
    const rows=await read("media_assets?select=id,mime_type,updated_at,metadata&mime_type=like.video/*"
      +"&metadata->>classification_status=eq.Classified&order=updated_at.desc.nullslast,id.desc&limit="+MAX_ROWS);
    if(!Array.isArray(rows)||rows.length>MAX_ROWS)throw Error("invalid_sample");
    const ids=new Set();
    for(const row of rows){
      if(!obj(row)||!str(row.id)||ids.has(row.id)||!str(row.mime_type).startsWith("video/")||row.metadata?.classification_status!=="Classified")throw Error("invalid_identity");
      ids.add(row.id);
    }
    for(const row of rows){
      out.scanned++;
      const stamp=Date.parse(row.updated_at);
      if(Number.isFinite(stamp)&&stamp<=now&&now-stamp<=3600000)out.recent_updates++;
      const p=row.metadata?.a3_frame_provenance_v1;
      const valid=obj(p)&&p.schema_version===1&&p.producer==="frame-extractor.inline"&&p.artifact_class==="in_memory_a3_samples"
        &&str(p.source_drive_file_id)&&Array.isArray(p.frame_sha256)&&p.frame_sha256.length>0&&p.frame_sha256.length<=8
        &&p.frame_sha256.every(hash)&&Array.isArray(p.frame_timestamps_seconds)&&p.frame_timestamps_seconds.length===p.frame_sha256.length
        &&p.frame_timestamps_seconds.every(x=>typeof x==="number"&&Number.isFinite(x)&&x>=0);
      if(!valid)out.missing_or_invalid_receipts++;
      else if(p.extractor_deployment_commit===PRIVATE_EXTRACTOR_COMMIT){
        out.exact_private_receipts++;
        if(Number.isFinite(stamp)&&stamp<=now){
          const hours=Math.round((now-stamp)/36000)/100;
          out.latest_private_sample_age_hours=Math.min(out.latest_private_sample_age_hours??hours,hours);
        }
      }else out.other_inline_receipts++;
    }
    out.status=out.exact_private_receipts>0?"private_receipt_observed":"private_receipt_not_observed_in_sample";
  }catch{out.status="unavailable";}
  logger(out);return out;
}
