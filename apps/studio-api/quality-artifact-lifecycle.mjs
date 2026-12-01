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
