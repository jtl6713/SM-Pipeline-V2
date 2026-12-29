// #3289: strict read-only Supabase source. No legacy fallback, writes or job triggers.
import {qualityErrorIds} from './quality-attention.mjs';
import {supabaseRest,airtableShapedOutputFromSupabase,airtableShapedIdeaFromSupabase,stripDeletedDuplicateOutputRecords,readHomeFactoryReviewInventory,projectHomeFactoryReviewInventory} from './supabase-pipeline-reads.mjs';
import {mapOutput,mapIdea} from './worker-functions-01.mjs';
import {ideaPriorityTriage} from './recovery-shadow-idea-triage.mjs';
import {failedPhotoRouteHint} from './recovery-failed-photo-route.mjs';
import {failedMetadataRepairHint} from './recovery-failed-metadata-repairs.mjs';
import {productionRouting} from './production-mode-policy.mjs';
import {readDashboardAnalytics,dashboardPublicationEvidence} from './home-dashboard-analytics.mjs';
import {productionModeCaptureEnabled,ideaProductionModeSelect} from './production-mode-capture.mjs';
import {scanDashboardOutputs,makeDashboardRowCache} from './home-dashboard-delta-scan.mjs';
const recordId=v=>typeof v==='string'&&/^rec[A-Za-z0-9]{14}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
// Same evidence projection as Home, plus title and content ownership.
const outputSelect='airtable_record_id,output_number,content_profile_id,platform,format,platform_output_type,studio_output_type,aspect_ratio,output_status,render_status,review_status,publish_status,publish_method,do_not_publish,publish_hold_reason,test_run_id,output_title,output_caption,thumbnail_url,final_file_url,studio_preview_url,selected_clip_count,platform_post_url,scheduled_post_date,studio_scheduled_at,youtube_scheduled_publish_at,published_at,remotion_job_id,tiktok_draft_status,auto_publish_enabled,publish_asset_url,publish_next_retry_at,publish_retry_eligible,youtube_stage,tiktok_draft_type,image_count,image_output_selected,fb_publish_status,ig_carousel_status,ig_carousel_next_retry_at,ig_carousel_child_count,ig_carousel_children_ready_count,fb_resolved_publish_mode,error_messages:studio_home_dashboard_error_messages,created_at,updated_at,content_items(airtable_record_id,content_number,content_title)';
// The #3094 typed ownership chain, never an inferred note or output status.
const ownerSelect='content_items!platform_outputs_content_item_id_fkey(id,airtable_record_id,content_number,content_title,content_profile_id,production_request_id,production_requests!content_items_production_request_id_fkey(id,idea_candidate_id,request_status,master_asset_status,output_plan_status,variant_status,job_step:production_job->>step,job_percent:production_job->>percent,job_updated_at:production_job->>updated_at,idea_candidates!production_requests_idea_candidate_id_fkey(id,content_profile_id,production_mode,production_source)))';
// #5098: the same owner chain carrying only each link's xmin marker. The Home
// narrow delta scan reads these three integers instead of the ~0.6 KB embed.
export const ownerVersionSelect='studio_owner_versions:content_items!platform_outputs_content_item_id_fkey(studio_row_version,production_requests!content_items_production_request_id_fkey(studio_row_version,idea_candidates!production_requests_idea_candidate_id_fkey(studio_row_version)))';
export function dashboardOutputMode(row){
 const c=row?.content_items,r=c?.production_requests,i=r?.idea_candidates;
 if(!row?.content_item_id||c?.id!==row.content_item_id||!row.content_profile_id||c?.content_profile_id!==row.content_profile_id||
    !c?.production_request_id||r?.id!==c.production_request_id||!r?.idea_candidate_id||i?.id!==r.idea_candidate_id||i?.content_profile_id!==row.content_profile_id)return null;
 const route=productionRouting({source:i.production_source,persistedMode:i.production_mode});
 return route.mode&&route.mode===i.production_mode?route.mode:null;
}
// Parent job evidence must use the same verified profile and Idea owner chain.
const recordedJobSteps=new Set(['queued','ingest','themes','stamp','render','done','blocked','escalated','plan','prepare','assets','variants','promote']);
const recordedRequestStatuses=new Set(['Draft','Ready','Submitted','Promoted','Cancelled']);
const recordedReadiness=new Set(['Ready','Pending','Preparing','Failed','Blocked','Complete','Completed']);
export function dashboardRequestEvidence(row){
 if(!dashboardOutputMode(row))return null;
 const r=row.content_items.production_requests;
 const raw=String(r.job_step||'').trim().toLowerCase();
 const step=recordedJobSteps.has(raw)?raw:null;
 const n=String(r.job_percent??'').trim();
 const percent=step&&/^(?:100|\d{1,2})(?:\.\d+)?$/.test(n)&&Number(n)<=100?Number(n):null;
 const at=step?Date.parse(String(r.job_updated_at||'')):NaN;
 return {status:recordedRequestStatuses.has(r.request_status)?r.request_status:null,
  masterAssetStatus:recordedReadiness.has(r.master_asset_status)?r.master_asset_status:null,
  outputPlanStatus:recordedReadiness.has(r.output_plan_status)?r.output_plan_status:null,
  variantStatus:recordedReadiness.has(r.variant_status)?r.variant_status:null,
  step,percent,jobUpdatedAt:Number.isFinite(at)?new Date(at).toISOString():null};
}
const legacyOwnerEmbed='content_items(airtable_record_id,content_number,content_title)';
const ideaSelect='airtable_record_id,content_profile_id,candidate_title,status,payload,created_at,updated_at';
export async function strictDashboardScan(read,path,{profileUuid,limit=4000,pageSize=250}={}){
 if(!uuid(profileUuid)||!Number.isInteger(limit)||limit<1||!Number.isInteger(pageSize)||pageSize<1||pageSize>1000)throw new Error('Invalid dashboard scan scope');
 const records=[],seen=new Set();
 // Keyset avoids shifting offsets when earlier rows change. No truncated result
 // can masquerade as a complete zero or complete inventory.
 let cursor='';
 while(records.length<=limit){
  const n=Math.min(pageSize,limit+1-records.length);
  const page=await read(path+'&order=airtable_record_id.asc&limit='+n+(cursor?'&airtable_record_id=gt.'+encodeURIComponent(cursor):''));
  if(!Array.isArray(page)||page.length>n)throw new Error('Incomplete dashboard source page');
  for(const row of page){
   if(!recordId(row?.airtable_record_id)||row.content_profile_id!==profileUuid||seen.has(row.airtable_record_id))throw new Error('Invalid or repeated dashboard record identity');
   seen.add(row.airtable_record_id);records.push(row);
  }
  if(records.length>limit)throw new Error('Dashboard scan exceeds verified ceiling');
  if(page.length<n)return records;
  cursor=page.at(-1).airtable_record_id;
 }
 throw new Error('Dashboard source incomplete');
}
export async function readDashboardSource(env,authorizedIds,{read=(path,options)=>supabaseRest(env,path,options),signal=AbortSignal.timeout(18000)}={}){
 if(!Array.isArray(authorizedIds)||!authorizedIds.length||authorizedIds.length>20||new Set(authorizedIds).size!==authorizedIds.length||authorizedIds.some(x=>!recordId(x)))throw new Error('Invalid authorized dashboard profile scope');
 const get=path=>read(path,{signal,headers:{Prefer:'count=none'}});
 const profiles=await get('content_profiles?airtable_record_id=in.('+authorizedIds.join(',')+')&select=id,airtable_record_id&limit='+authorizedIds.length);
 if(!Array.isArray(profiles)||profiles.length!==authorizedIds.length||new Set(profiles.map(p=>p.id)).size!==profiles.length||new Set(profiles.map(p=>p.airtable_record_id)).size!==profiles.length||profiles.some(p=>!uuid(p.id)||!authorizedIds.includes(p.airtable_record_id)))throw new Error('Incomplete authorized profile resolution');
 const outputRows=[],ideas=[],priorityIdeas=Object.create(null),priorityIdeaRevisions=Object.create(null),failedPhotoRouteHints=Object.create(null),failedMetadataRepairHints=Object.create(null),modeById=new Map(),updateById=new Map(),requestEvidenceById=new Map();
 const selectedOutputFields=productionModeCaptureEnabled(env)?outputSelect.replace(legacyOwnerEmbed,'content_item_id,'+ownerSelect):outputSelect;
 const rowCache=makeDashboardRowCache(env);let sourceVisibilityComplete=true;
 // Sequential profiles and two concurrent queries avoid unbounded DB fan-out.
 for(const p of profiles){
  const scope='content_profile_id=eq.'+p.id;
  const [out,idea]=await Promise.all([
   // #5098: changes-only scan; identical rows and order, full rescan hourly or on any doubt.
   scanDashboardOutputs({get,scan:strictDashboardScan,basePath:'platform_outputs?'+scope+'&test_run_id=is.null&or=(output_status.is.null,output_status.neq.Published)&or=(publish_status.is.null,publish_status.neq.Published)',select:selectedOutputFields,ownerPart:selectedOutputFields===outputSelect?legacyOwnerEmbed:'content_item_id,'+ownerSelect,ownerVersionPart:selectedOutputFields===outputSelect?'':ownerVersionSelect,profileUuid:p.id,cache:rowCache}).then(r=>{if(r.witnessComplete!==true)sourceVisibilityComplete=false;return r.rows;}),
   strictDashboardScan(get,'idea_candidates?'+scope+'&or=(status.is.null,status.neq.Promoted)&or=(payload-%3E%3EPromoted_Content_Record_ID.is.null,payload-%3E%3EPromoted_Content_Record_ID.eq.)&select='+ideaSelect+ideaProductionModeSelect(env),{profileUuid:p.id})
  ]);
  const reviewInventory=await readHomeFactoryReviewInventory(env,out,{read:get});
  for(const row of out){
   const failedHint=failedPhotoRouteHint(row,p.airtable_record_id);
   if(failedHint)failedPhotoRouteHints[row.airtable_record_id]=failedHint;
   const failedMetaHint=failedMetadataRepairHint(row,p.airtable_record_id);
   if(failedMetaHint)failedMetadataRepairHints[row.airtable_record_id]=failedMetaHint;
   modeById.set(row.airtable_record_id,dashboardOutputMode(row));
   updateById.set(row.airtable_record_id,row.updated_at||null);
   requestEvidenceById.set(row.airtable_record_id,dashboardRequestEvidence(row));
   outputRows.push(projectHomeFactoryReviewInventory(airtableShapedOutputFromSupabase({...row,content_profile_airtable_id:p.airtable_record_id,content_item_airtable_id:row.content_items?.airtable_record_id||null,content_number:row.content_items?.content_number??null,content_title:row.content_items?.content_title||null}),reviewInventory));
  }
  for(const row of idea){
   if(!['airtable_record_id','content_profile_id','candidate_title','status','payload','created_at','updated_at'].every(field=>Object.hasOwn(row,field)))sourceVisibilityComplete=false;
   const shaped=airtableShapedIdeaFromSupabase({...row,content_profile_airtable_id:p.airtable_record_id});
   const mapped=mapIdea(shaped);
   priorityIdeas[mapped.id]=ideaPriorityTriage(shaped.fields);
   if(typeof row.updated_at==='string')priorityIdeaRevisions[mapped.id]=row.updated_at;
   ideas.push({...mapped,profileId:p.airtable_record_id});
  }
 }
 const outputs=stripDeletedDuplicateOutputRecords(outputRows).map(row=>({...mapOutput(row,null),profileId:row.fields.Content_Profile?.[0],production_mode:modeById.get(row.id)||null,record_updated_at:updateById.get(row.id)||null,production_request_evidence:requestEvidenceById.get(row.id)||null}));
 if(outputs.some(row=>!authorizedIds.includes(row.profileId))||new Set(outputs.map(x=>x.id)).size!==outputs.length||new Set(ideas.map(x=>x.id)).size!==ideas.length)throw new Error('Dashboard source identity mismatch');
 // Historical evidence must not cause the primary source scan to fail. All
 // rows are independently checked against the authorized profile UUID mapping.
 const mapHistory=(rows,byUuid)=>{
  const rawById=new Map(rows.map(r=>[r.airtable_record_id,r]));
  if(rawById.size!==rows.length||rows.some(r=>!recordId(r.airtable_record_id)||!byUuid.has(r.content_profile_id)||r.test_run_id))throw Error('Invalid historical output identity');
  const shaped=rows.map(row=>airtableShapedOutputFromSupabase({...row,content_profile_airtable_id:byUuid.get(row.content_profile_id).airtable_record_id,content_item_airtable_id:row.content_items?.airtable_record_id||null,content_number:row.content_items?.content_number??null,content_title:row.content_items?.content_title||null}));
  return stripDeletedDuplicateOutputRecords(shaped).map(row=>{
   const raw=rawById.get(row.id);
   return {...mapOutput(row,null),profileId:byUuid.get(raw.content_profile_id).airtable_record_id,production_mode:dashboardOutputMode(raw),published_at:raw.published_at,production_approved_at:raw.production_approved_at,platform_post_url:raw.platform_post_url,recorded_output_status:raw.output_status,recorded_publish_status:raw.publish_status};
  });
 };
 const analytics=await readDashboardAnalytics(env,{read:get,profiles,scan:strictDashboardScan,outputFields:selectedOutputFields,mapRows:mapHistory,ownerPart:selectedOutputFields===outputSelect?legacyOwnerEmbed:'content_item_id,'+ownerSelect,ownerVersionPart:selectedOutputFields===outputSelect?'':ownerVersionSelect}).catch(()=>null);
 if(analytics?.publication)analytics.publication=analytics.publication.map(row=>({...row,publicationEvidence:dashboardPublicationEvidence({...row,output_status:row.recorded_output_status,publish_status:row.recorded_publish_status},analytics.from,analytics.to)}));
 return {source:'supabase',qualityErrorIds:qualityErrorIds(stripDeletedDuplicateOutputRecords(outputRows)),sourceVisibilityComplete:sourceVisibilityComplete&&analytics?.sourceVisibilityComplete===true,outputs,ideas,analytics,priorityIdeas,priorityIdeaRevisions,failedPhotoRouteHints,failedMetadataRepairHints,recoveryProfileMap:profiles.map(p=>({id:p.airtable_record_id,uuid:p.id}))};
}
