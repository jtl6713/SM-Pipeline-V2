// The one Quality Agent / Factory Exceptions list. Home counts it and the
// Factory page shows it, so both always describe the same posts:
//  - an active, unpublished post that still carries an unresolved error, or
//  - a Factory review package that is blocked or needs repair.
// Each post counts once. Skipped and cancelled posts are not active; the full
// failure census still lists them. Display only: this proves no retirement.
import {supabaseOutputMatchesHomeFailure} from './supabase-pipeline-reads.mjs';
export const QUALITY_ATTENTION_MAX=600;
const lower=v=>String(v??'').trim().toLowerCase();
export const isSkippedOrCancelled=status=>/^(skipped|cancelled|canceled)$/.test(lower(status));
export function qualityErrorIds(rows){
 return rows.filter(row=>!isSkippedOrCancelled(row?.fields?.Output_Status)&&supabaseOutputMatchesHomeFailure(row.fields)).map(row=>row.id);
}
// Null means unknown, never zero.
export function buildQualityAttention(errorIds,outputs,members,records){
 const repair=members['factory.stage.2'],blocked=members['factory.stage.3'];
 if(![errorIds,outputs,repair,blocked].every(Array.isArray))return null;
 const errors=new Set(errorIds),packages=new Map([...repair.map(id=>[id,'Review package needs repair']),...blocked.map(id=>[id,'Review package is blocked'])]);
 const items=outputs.filter(r=>!isSkippedOrCancelled(r.output_status)&&(errors.has(r.id)||packages.has(r.id))).map(r=>({
  id:r.id,number:r.output_id??null,profileId:r.profileId,platform:r.platform||null,
  outputType:r.studio_output_type||r.platform_output_type||null,status:r.output_status||null,
  error:errors.has(r.id),package:packages.get(r.id)||null,
  reason:records[r.id]?.reason?String(records[r.id].reason).slice(0,240):null}));
 return items.length<=QUALITY_ATTENTION_MAX?items:null;
}
