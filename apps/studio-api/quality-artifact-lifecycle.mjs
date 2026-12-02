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


/** Review the oldest generated-variant records, independently of new-producer
 * telemetry. A reusable cache is still a consumer. No negative sample is a
 * deletion gate and no historic row is changed without an exact provider and
 * dependency release receipt. */
export async function runHistoricalDerivativeReconciliation({read,logger=()=>{},now=Date.now()}={}) {
  const out={signature:"QA-HISTORICAL-DERIVATIVE-3498",scope:"oldest_variant_sample",
    status:"unavailable",limit:MAX_ROWS,scanned:0,active:0,missing_lifecycle:0,
    provider_id_missing:0,protected:0,catalog_mutations:0,provider_mutations:0,
    oldest_age_hours:null,blocked_reasons:{},deletion_authority:false};
  try{
    if(typeof read!=="function")throw Error("reader_unavailable");
    const rows=await read("media_assets?select=id,google_drive_file_id,file_size_bytes,active,do_not_use,created_at,metadata"
      +"&metadata->>studio_transfer_id=like.ITEM4-VARIANT-*&order=created_at.asc.nullslast,id.asc&limit="+MAX_ROWS);
    if(!Array.isArray(rows)||rows.length>MAX_ROWS)throw Error("invalid_sample");
    const ids=new Set();
    for(const row of rows){
      if(!obj(row)||!str(row.id)||ids.has(row.id)||!str(row.metadata?.studio_transfer_id).startsWith("ITEM4-VARIANT-"))throw Error("invalid_identity");
      ids.add(row.id);
    }
    for(const row of rows){
      out.scanned++;out.protected++;
      if(row.active===true)out.active++;
      if(!obj(row.metadata?.artifact_lifecycle_v1))out.missing_lifecycle++;
      if(!str(row.google_drive_file_id))out.provider_id_missing++;
      const reason=classifyArtifactLifecycle(row);
      out.blocked_reasons[reason]=(out.blocked_reasons[reason]||0)+1;
      const at=Date.parse(row.created_at);
      if(Number.isFinite(at)&&at<=now)out.oldest_age_hours=Math.max(out.oldest_age_hours??0,Math.round((now-at)/36000)/100);
    }
    out.status="reviewed_protected";
  }catch{out.status="unavailable";}
  logger(out);return out;
}

/** The renderer owns physical private scratch and its immutable journal.
 * QA reads only aggregate status from its known health authority, never a
 * URL taken from an asset row; do not start a render or call a delete route. */
export async function runRenderHousekeepingEvidence({readHealth,logger=()=>{},now=Date.now()}={}) {
  const out={signature:"QA-RENDER-HOUSEKEEPING-3498",status:"unavailable",scope:"renderer_private_temp_release",
    supported:false,enabled:false,authorization_configured:false,observed_sweep:false,
    sweep_age_ms:null,physical_cleanup_verified:false,
    examined:0,released:0,blocked:0,files_removed:0,bytes_removed:0,reasons:{},deletion_authority:false};
  try{
    if(typeof readHealth!=="function")throw Error("health_reader_missing");
    const data=await readHealth();
    if(data?.ok!==true||data?.service!=="SM Pipeline V2 Remotion Render Server")throw Error("wrong_renderer");
    const c=data.cleanup;
    if(!obj(c)||c.artifactLifecycleV1!==true)throw Error("lifecycle_unverified");
    out.supported=c.privateRenderTempV1===true;
    out.enabled=c.privateRenderTempEnabled===true;
    out.authorization_configured=c.cleanupAuthorizationConfigured===true;
    if(!out.supported){out.status="private_temp_capability_missing";logger(out);return out;}
    if(!out.enabled||!out.authorization_configured){out.status="private_temp_configuration_blocked";logger(out);return out;}
    const s=c.lastSweep?.privateTempRelease;
    if(!obj(s)||s.scope!=="authenticated_private_subprocess_temp"){
      out.status="awaiting_verified_sweep";logger(out);return out;
    }
    const at=Date.parse(c.lastSweep.sweptAt);
    const interval=c.sweepIntervalMs;
    if(!Number.isSafeInteger(interval)||interval<60000||interval>86400000||!Number.isFinite(at)||!Number.isFinite(now)||at>now+60000)throw Error("invalid_sweep_time");
    out.sweep_age_ms=Math.max(0,now-at);
    if(out.sweep_age_ms>2*interval+300000){out.status="private_temp_sweep_stale";logger(out);return out;}
    for(const k of ["examined","released","blocked","files_removed","bytes_removed"])
      if(!Number.isSafeInteger(s[k])||s[k]<0)throw Error("invalid_sweep_count");
    if(s.examined>4||s.released+s.blocked!==s.examined)throw Error("invalid_sweep_scope");
    for(const [k,v] of Object.entries(s.reasons||{})){
      if(!/^private_temp_[a-z0-9_]{1,80}$/.test(k)||!Number.isSafeInteger(v)||v<0||v>4)throw Error("invalid_reason");
      out.reasons[k]=v;
    }
    if(Object.values(out.reasons).reduce((a,b)=>a+b,0)!==s.examined)throw Error("invalid_reason_total");
    for(const k of ["examined","released","blocked","files_removed","bytes_removed"])out[k]=s[k];
    out.observed_sweep=true;
    const actual=s.reasons?.private_temp_released||0;
    if(actual>s.released||(s.files_removed===0&&s.bytes_removed>0)||(!actual&&!s.blocked&&(s.files_removed||s.bytes_removed)))throw Error("invalid_physical_evidence");
    out.physical_cleanup_verified=s.blocked===0&&actual>0&&s.files_removed>0;
    out.status=s.blocked>0?"private_temp_release_blocked":out.physical_cleanup_verified?"private_temp_sweep_verified":s.examined===0?"private_temp_idle_no_release_evidence":"private_temp_no_physical_cleanup_evidence";
  }catch{out.status="unavailable";out.observed_sweep=false;out.physical_cleanup_verified=false;out.examined=out.released=out.blocked=out.files_removed=out.bytes_removed=0;out.reasons={};}
  logger(out);return out;
}


/** Bounded producer evidence, not an exhaustive consumer graph or deletion gate.
 * Multiple transfer rows may share a physical object; never sum bytes as reclaimed. */
export async function runSharedPreviewEvidenceCensus({read,logger=()=>{}}={}) {
  const out={signature:"QA-SHARED-PREVIEW-3498",scope:"ready_preview_sample",
    status:"unavailable",limit:MAX_ROWS,scanned:0,protected:0,valid_receipts:0,
    legacy_missing:0,invalid_receipts:0,distinct_keys:0,aliased_rows:0,
    conflicting_keys:0,provider_bytes_verified:0,consumer_release_verified:0,
    deleted:0,deletion_authority:false};
  try {
    if(typeof read!=="function")throw Error("reader_missing");
    const rows=await read("studio_media_transfer_queue?select=airtable_record_id,status,payload"
      +"&status=eq.Ready&payload->>preview_status=eq.Ready&order=airtable_record_id.desc&limit="+MAX_ROWS);
    if(!Array.isArray(rows)||rows.length>MAX_ROWS)throw Error("invalid_sample");
    const ids=new Set(), keys=new Map();
    for(const row of rows){
      if(!obj(row)||!str(row.airtable_record_id)||ids.has(row.airtable_record_id)
        ||row.status!=="Ready"||!obj(row.payload)||row.payload.preview_status!=="Ready")throw Error("invalid_identity");
      ids.add(row.airtable_record_id);
    }
    for(const row of rows){
      out.scanned++;out.protected++;
      const p=row.payload, l=p.preview_artifact_lifecycle_v1, key=str(p.preview_r2_key);
      if(key){
        const group=keys.get(key)||{count:0,digests:new Set()};
        group.count++;keys.set(key,group);
      }
      if(l==null){out.legacy_missing++;continue;}
      const valid=obj(l)&&l.schema_version===1&&l.producer==="item4.preview"
        &&l.artifact_class==="shared_derivative"&&l.retention_state==="protected_pending_dependency_verification"
        &&l.provider==="r2"&&key.startsWith("studio/previews/item4/")
        &&l.provider_key===key&&str(p.preview_url)==="https://media.chicagoshining.com/"+key
        &&str(p.transfer_id)&&l.transfer_id===p.transfer_id
        &&str(p.production_request_record_id)&&l.production_request_record_id===p.production_request_record_id
        &&str(p.drive_file_id)&&l.source_drive_file_id===p.drive_file_id
        &&hash(l.output_sha256)&&positiveInt(l.output_bytes)&&str(l.content_type)
        &&l.upload_receipt_verified===true&&l.provider_bytes_verified===false;
      if(!valid){out.invalid_receipts++;continue;}
      out.valid_receipts++;keys.get(key).digests.add(l.output_sha256+":"+l.output_bytes);
    }
    out.distinct_keys=keys.size;
    for(const group of keys.values()){
      if(group.count>1)out.aliased_rows+=group.count;
      if(group.digests.size>1)out.conflicting_keys++;
    }
    out.status=out.invalid_receipts||out.conflicting_keys?"preview_provenance_inconsistent":out.valid_receipts?"preview_provenance_observed":"preview_provenance_not_observed";
  }catch{out.status="unavailable";}
  logger(out);return out;
}
