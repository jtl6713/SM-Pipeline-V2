import {readHomeVisibilityFence,sealHomeVisibilityFence} from './home-visibility-fence-5098.mjs';
import {supabaseRest} from './supabase-pipeline-reads.mjs';
import {readPredueObservation} from './recovery-shadow-predue.mjs';
import {PRE_DUE_KEY} from './predue-readiness.mjs';
import {readIdeaQualificationObservations} from './recovery-shadow-idea-qualification.mjs';
import {readCommittedFamilyObservation} from './recovery-shadow-family-observation.mjs';
import {projectRecoveryShadowInventory,SHADOW_MAX_AGE_MS} from './recovery-shadow-inventory.mjs';
import {makePostIncidentIdeaHead,readPostIncidentIdeaHead} from './recovery-ideas-incident-4874.mjs';
import {makePreDueMembershipHead,readPreDueMembershipHead} from './recovery-predue-head.mjs';
import {FAILED_ROUTE_HINT_MAX,makeFailedPhotoRouteHead,readFailedPhotoRouteHead} from './recovery-failed-photo-route.mjs';
import {makeFailedMetadataRepairHead,readFailedMetadataRepairHead} from './recovery-failed-metadata-repairs.mjs';
import {dashboardRefreshNeeded,DASHBOARD_UI_FRESH_MS,readScheduledDashboardSource} from './home-dashboard-refresh-policy.mjs';
// #3289: durable private dashboard cache. No operational record writes.
import {buildDashboardSnapshot} from './home-dashboard-v2-projection.mjs';
import {homeApprovedCalendarCounts} from './home-approved-calendar-counts.mjs';
import {readDashboardSource} from './home-dashboard-source.mjs';
import {makeHomeIssueRows,writeHomeIssueRows} from './home-issue-counts.mjs';
import {agentAttentionCounts} from './home-agent-hourly.mjs';
import {buildQualityAttention} from './quality-attention.mjs';
import {maeNormalizeTimeZone,maeTimeZoneFromTheme,maeZonedDateTimeParts,maeCivilKey,maeAddCivilDays} from './mae-schedule.mjs';
export const FRESH_MS=DASHBOARD_UI_FRESH_MS;
export const MAX_AGE_MS=24*60*60*1000;
const PREFIX='studio/state/home-dashboard-v3/';
const meta={httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}};
const identity=/^rec[A-Za-z0-9]{14}$/;
const scopeOf=profiles=>profiles.map(p=>p.id).sort().join(',');
const defaultFilters={profileId:'',platform:'',outputType:'',mode:'',days:7};
export async function dashboardScope(profiles){
 if(!Array.isArray(profiles)||!profiles.length||profiles.length>20||profiles.some(p=>!identity.test(p.id))||new Set(profiles.map(p=>p.id)).size!==profiles.length)throw Error('Invalid dashboard scope');
 const scope=scopeOf(profiles);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope));
 return {scope,key:PREFIX+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')};
}
const baseId=/^\d{13}-[0-9a-f-]{36}$/i;
function token(base,filters){return base+'.'+encodeURIComponent(JSON.stringify(filters));}
function decodeToken(value){
 if(typeof value!=='string'||value.length>1200)return null;
 const dot=value.indexOf('.'),base=value.slice(0,dot);
 if(!baseId.test(base))return null;
 try{const f=JSON.parse(decodeURIComponent(value.slice(dot+1)));if(!validFilters(f))return null;return {base,filters:f};}catch{return null;}
}
function validFilters(f){
 return f&&Object.keys(f).length===5&&typeof f.profileId==='string'&&(!f.profileId||identity.test(f.profileId))&&['','Facebook','Instagram','TikTok','YouTube'].includes(f.platform)&&typeof f.outputType==='string'&&f.outputType.length<=80&&['','automatic','manual','unknown'].includes(f.mode)&&[7,14,30].includes(f.days);
}
const slot=base=>Math.floor(Number(base.slice(0,13))/60000)%60;
const indexKey=(key,base)=>key+'/index/'+slot(base)+'.json';
async function readJson(bucket,key){const object=await bucket.get(key);return object?{data:await object.json(),etag:object.etag}:null;}
function matches(record,f){
 if(f.profileId&&record.profileId!==f.profileId)return false;
 if(f.mode&&record.mode!==f.mode)return false;
 if(record.entity==='idea')return true;
 return (!f.platform||record.platform===f.platform)&&(!f.outputType||record.outputType===f.outputType);
}
function localDays(profiles,now,f){
 const keys=new Set();
 for(const p of profiles.filter(p=>!f.profileId||p.id===f.profileId)){
  const z=maeNormalizeTimeZone(p.timezone||maeTimeZoneFromTheme(p.theme)),local=maeZonedDateTimeParts(new Date(now),z);
  for(let i=0;i<f.days;i++){const d=maeAddCivilDays(local.year,local.month,local.day,i);keys.add(maeCivilKey(d.year,d.month,d.day));}
 }
 return keys;
}
function rowsFor(index,metric,f,calendar){
 if(!Object.hasOwn(index.members,metric))throw Error('Unknown metric');
 const metricProfile=metric.match(/^work_by_profile\.(?:output|idea)\.(rec[A-Za-z0-9]{14})$/)?.[1];
 if(metricProfile&&f.profileId&&metricProfile!==f.profileId)throw Error('Metric outside selected profile');
 // Individual profiles use their own civil-day horizon, not the union.
 const day=metric.match(/^upcoming\.(\d{4}-\d{2}-\d{2})(?:\.\d+)?$/)?.[1];
 if(day&&!localDays(index.profiles,index.observedAt,f).has(day))throw Error('Metric outside selected range');
 const byProfile=day?(calendar||new Map(index.profiles.map(p=>[p.id,localDays([p],index.observedAt,{...f,profileId:p.id})]))):null;
 return index.members[metric].map(id=>index.records[id]).filter(r=>r&&matches(r,f)&&(!day||byProfile.get(r.profileId)?.has(day)));
}
export function makeDashboardIndex(source,profiles,observedAt,base){
 const s=buildDashboardSnapshot(source,profiles,{now:observedAt,generation:base,days:30});
 const records=Object.create(null),members=Object.create(null);
 for(const [metric,rows] of s.groups){
  members[metric]=rows.map(r=>{records[r.id]=r;return r.id;});
 }
 const {groups,...aggregate}=s;
 // Private observation metadata, never included in the public aggregate or
 // authenticated dashboard drilldown records. Restrict to exact Ideas metric.
 const priorityIdeas=Object.create(null),priorityIdeaRevisions=Object.create(null);
 for(const id of members['ideas.total']||[]){if(Object.hasOwn(source.priorityIdeas||{},id))priorityIdeas[id]=source.priorityIdeas[id];if(Object.hasOwn(source.priorityIdeaRevisions||{},id))priorityIdeaRevisions[id]=source.priorityIdeaRevisions[id];}
 // Private exact Failed route hints only. Do not change dashboard drilldown
 // or read a new DB field. Absence/oversize is unavailable, not an empty scan.
 const failedPhotoRouteHints=source.failedPhotoRouteHints&&typeof source.failedPhotoRouteHints==='object'?
  (members['attention.failed']||[]).filter(id=>Object.hasOwn(source.failedPhotoRouteHints,id)).map(id=>source.failedPhotoRouteHints[id]):null;
 const priorityFailedPhotoRoutes=failedPhotoRouteHints&&failedPhotoRouteHints.length<=FAILED_ROUTE_HINT_MAX?failedPhotoRouteHints:null;
 const failedMetadataRepairHints=source.failedMetadataRepairHints&&typeof source.failedMetadataRepairHints==='object'?
  (members['attention.failed']||[]).filter(id=>Object.hasOwn(source.failedMetadataRepairHints,id)).map(id=>source.failedMetadataRepairHints[id]):
  source.failedMetadataRepairHints===undefined?undefined:null;
 const priorityFailedMetadataRepairs=failedMetadataRepairHints===undefined?undefined:
  failedMetadataRepairHints&&failedMetadataRepairHints.length<=FAILED_ROUTE_HINT_MAX?failedMetadataRepairHints:null;
 const homePastDueCount=homeApprovedCalendarCounts(source.outputs,observedAt).past_due;
 return {schema:1,scope:scopeOf(profiles),base,observedAt,profiles,aggregate,records,members,homePastDueCount,qualityAttention:buildQualityAttention(source.qualityErrorIds,source.outputs,members,records),priorityIdeas,priorityIdeaRevisions,priorityFailedPhotoRoutes,...(priorityFailedMetadataRepairs!==undefined?{priorityFailedMetadataRepairs}:{}),recoveryProfileMap:source.recoveryProfileMap??null};
}
export function projectDashboardIndex(index,f,panelId=''){
 if(!validFilters(f)||f.profileId&&!index.profiles.some(p=>p.id===f.profileId))throw Error('Invalid scoped filter');
 const generation=token(index.base,f),dates=localDays(index.profiles,index.observedAt,f);
 const calendar=new Map(index.profiles.map(p=>[p.id,localDays([p],index.observedAt,{...f,profileId:p.id})]));
 const point=p=>p.count===null?p:{...p,count:rowsFor(index,p.drilldown.metricId,f,calendar).length,drilldown:{...p.drilldown,snapshotGeneration:generation}};
 const panels=index.aggregate.panels.filter(p=>!panelId||p.id===panelId).map(p=>{
  const next={...p};
  if(p.total)next.total=point(p.total);
  for(const k of ['segments','points','extras'])if(p[k])next[k]=p[k].filter(x=>!f.profileId||!x.drilldown?.profileId||x.drilldown.profileId===f.profileId).map(point);
  if(p.days)next.days=p.days.filter(d=>dates.has(d.day)).map(d=>({...d,total:point(d.total),segments:d.segments.map(point)}));
  return next;
 });
 return {...index.aggregate,generation,filters:f,panels};
}
export async function readDashboardHead(bucket,profiles,now=Date.now()){
 const scope=await dashboardScope(profiles),h=(await readJson(bucket,scope.key+'/head.json'))?.data;
 if(!h||h.schema!==1||h.scope!==scope.scope||!baseId.test(h.base)||!Number.isFinite(h.observedAt)||h.observedAt>now||now-h.observedAt>MAX_AGE_MS)return null;
 return h;
}
async function loadIndex(bucket,profiles,base,now){
 const scope=await dashboardScope(profiles),i=(await readJson(bucket,indexKey(scope.key,base)))?.data;
 if(!i||i.schema!==1||i.scope!==scope.scope||i.base!==base||!Number.isFinite(i.observedAt)||i.observedAt>now||now-i.observedAt>MAX_AGE_MS)return null;
 return i;
}
export async function dashboardCachedAggregate(bucket,profiles,head,filters,now,panelId=''){
 if(JSON.stringify(filters)===JSON.stringify(defaultFilters)){
  return panelId?{...head.aggregate,panels:head.aggregate.panels.filter(p=>p.id===panelId)}:head.aggregate;
 }
 const index=await loadIndex(bucket,profiles,head.base,now);
 return index?projectDashboardIndex(index,filters,panelId):null;
}
export async function dashboardCachedRecords(bucket,profiles,generation,metric,offset,limit,now){
 const d=decodeToken(generation);
 if(!d||d.filters.profileId&&!profiles.some(p=>p.id===d.filters.profileId))return null;
 const index=await loadIndex(bucket,profiles,d.base,now);
 if(!index)return null;
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Invalid dashboard page');
 const rows=rowsFor(index,metric,d.filters);
 return {generation,total:rows.length,records:rows.slice(offset,offset+limit),nextOffset:offset+limit<rows.length?offset+limit:null};
}
// One global cross-isolate CAS lease throttles scans, even for differing
// authorization scopes. Lease expires rather than risking deletion of a newer lease.
export async function refreshDashboardCache(env,profiles,{clock=Date.now,readSource=readDashboardSource,force=false,scheduledWarm=false,readFence=()=>readHomeVisibilityFence(env,(path,options)=>supabaseRest(env,path,options))}={}){
 const bucket=env.STUDIO_MEDIA;if(!bucket?.get||!bucket?.put)return {skipped:'cache_binding_unavailable'};
 const {scope,key}=await dashboardScope(profiles),now=clock();
 const head=await readDashboardHead(bucket,profiles,now);
 if(!dashboardRefreshNeeded(head,now,{force,scheduledWarm}))return {skipped:'fresh'};
 const leaseKey=PREFIX+'refresh-lease.json',lease=await readJson(bucket,leaseKey);
 if(lease&&(!lease.etag||!Number.isFinite(lease.data?.expiresAt)))throw Error('Invalid dashboard cache lease');
 if(lease?.data.expiresAt>now)return {skipped:'refresh_busy'};
 const owner=crypto.randomUUID();
 const acquired=await bucket.put(leaseKey,JSON.stringify({owner,expiresAt:now+60000}),{...meta,onlyIf:lease?{etagMatches:lease.etag}:{etagDoesNotMatch:'*'}});
 if(!acquired)return {skipped:'refresh_contended'};
 const ids=profiles.map(p=>p.id);
 const before=await readFence();
 const readResult=scheduledWarm===true?await readScheduledDashboardSource(readSource,env,ids):{source:await readSource(env,ids)};
 if(readResult.skipped)return readResult; // preserve the last good generation
 const source=readResult.source;
 const after=before?await readFence():null;
 const observedAt=clock(),base=String(observedAt)+'-'+crypto.randomUUID();
 const index=makeDashboardIndex(source,profiles,observedAt,base);
 const aggregate=projectDashboardIndex(index,defaultFilters);
 const visibilityFence=source.sourceVisibilityComplete===true?sealHomeVisibilityFence(before,after,scope,observedAt):null;
 const current=await readJson(bucket,leaseKey);
 if(current?.data.owner!==owner||current.data.expiresAt<=clock())throw Error('Dashboard refresh lease expired');
 // Index first, pointer last. Failed refresh never replaces the last good head.
 await bucket.put(indexKey(key,base),JSON.stringify(index),meta);
 const previous=await readJson(bucket,key+'/head.json');
 if(previous?.data.observedAt>observedAt)return {skipped:'newer_head'};
 const written=await bucket.put(key+'/head.json',JSON.stringify({schema:1,scope,base,observedAt,aggregate,homePastDueCount:index.homePastDueCount,agentAttention:agentAttentionCounts(index),qualityAttention:index.qualityAttention??null,visibilityFence,priorityFailedPhotoRoutes:makeFailedPhotoRouteHead(index,aggregate),...(index.priorityFailedMetadataRepairs!==undefined?{priorityFailedMetadataRepairs:makeFailedMetadataRepairHead(index,aggregate)}:{}),priorityPreDueMembership:makePreDueMembershipHead(index,aggregate),priorityPostIncidentIdeas:makePostIncidentIdeaHead(index,aggregate)}),{...meta,onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:'*'}});
 if(written)await writeHomeIssueRows(bucket,scope,makeHomeIssueRows(source.outputs,profiles,observedAt),observedAt).catch(()=>console.warn('HOME_ISSUE_COUNTS unavailable'));
 return written?{ok:true,observedAt,metrics:Object.keys(index.members).length}:{skipped:'head_contended'};
}

// #4874: read the same pinned Home generation once. Never refresh or mutate.
export async function readRecoveryShadowInventory(bucket, profiles, now=Date.now()) {
 const head=await readDashboardHead(bucket,profiles,now);
 if(!head)throw Error('recovery_home_snapshot_unavailable');
 if(now-head.observedAt>=SHADOW_MAX_AGE_MS)throw Error('recovery_home_snapshot_stale');
 const index=await loadIndex(bucket,profiles,head.base,now);
 if(!index)throw Error('recovery_home_index_unavailable');
 const scopedIds=profiles.map(p=>p.id);
 const snapshot=projectRecoveryShadowInventory(head,index,scopedIds,now);
 // Independent prior ordinary-gate observation: unavailable never implies zero.
 try{snapshot.familyInventory=await readCommittedFamilyObservation(bucket,scopedIds,index.recoveryProfileMap,now);}catch{snapshot.familyInventory=null;}
 try{snapshot.ideaQualifications=await readIdeaQualificationObservations(bucket,snapshot.buckets.asset_ready_ideas.rows,index.priorityIdeaRevisions,now);}catch{snapshot.ideaQualifications=null;}
 try{snapshot.predueObservation=await readPredueObservation(bucket,PRE_DUE_KEY,scopedIds,index.recoveryProfileMap,now);}catch{snapshot.predueObservation=null;}
 return snapshot;
}

// Private read-only selection: existing projected Home cache, no refresh or DB
// scan. The actual native adapter rechecks the exact indexed canonical ID and
// creation cutoff before qualifying or committing.
export async function readRecoveryPostIncidentIdeaIds(bucket,profiles,scheduledAt,clock=Date.now){
 const at=clock(),head=await readDashboardHead(bucket,profiles,at);
 if(!head)throw Error('restricted_ideas_home_unavailable');
 const current=await readDashboardHead(bucket,profiles,clock());
 if(!current||current.base!==head.base||current.observedAt!==head.observedAt)throw Error('restricted_ideas_home_changed');
 return readPostIncidentIdeaHead(head,profiles,scheduledAt,clock());
}

// #4874: no database read or refresh; the native repair rechecks one exact ID.
export async function readRecoveryFailedPhotoRouteHints(bucket,profiles,clock=Date.now){
 const at=clock(),head=await readDashboardHead(bucket,profiles,at);
 if(!head)throw Error('failed_route_home_unavailable');
 const hints=readFailedPhotoRouteHead(head,profiles);
 const current=await readDashboardHead(bucket,profiles,clock());
 if(!current||current.base!==head.base||current.observedAt!==head.observedAt||clock()-head.observedAt>=SHADOW_MAX_AGE_MS)
  throw Error('failed_route_home_changed');
 return hints;
}

export async function readRecoveryFailedMetadataRepairHints(bucket,profiles,clock=Date.now){
 const at=clock(),head=await readDashboardHead(bucket,profiles,at);
 if(!head)throw Error('failed_metadata_home_unavailable');
 const hints=readFailedMetadataRepairHead(head,profiles);
 const current=await readDashboardHead(bucket,profiles,clock());
 if(!current||current.base!==head.base||current.observedAt!==head.observedAt||clock()-head.observedAt>=SHADOW_MAX_AGE_MS)
  throw Error('failed_metadata_home_changed');
 return hints;
}

// Exact private head plus the existing structural receipt. No full Home index,
// family/Ideas evidence, new refresh or database read on the Past Due tick.
export async function readRecoveryPreDueInventory(bucket,profiles,clock=Date.now){
 const at=clock(),head=await readDashboardHead(bucket,profiles,at);
 if(!head)throw Error('predue_home_unavailable');
 const scoped=readPreDueMembershipHead(head,profiles,at);
 const predueObservation=await readPredueObservation(bucket,PRE_DUE_KEY,scoped.profiles,scoped.profileMap,at);
 const current=await readDashboardHead(bucket,profiles,clock());
 if(!current||current.base!==head.base||current.observedAt!==head.observedAt||clock()-head.observedAt>=SHADOW_MAX_AGE_MS)
  throw Error('predue_home_changed');
 return {...scoped,predueObservation};
}
