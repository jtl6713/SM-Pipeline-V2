import {readPriorityOwnership} from "./recovery-priority-admission.mjs";
import {readOverdueLedger} from "./recovery-overdue-accountability.mjs";
import {readHomeAgentActivity,attachHomeAgentActivity} from "./recovery-agent-activity-home.mjs";
import {checkHomeVisibilityFence,readHomeVisibilityFence,homeVisibilityFenceEnabled,readExistingHomeVisibilityReceipt,readHomeProofProfiles} from './home-visibility-fence-5098.mjs';
import {supabaseRest} from './supabase-pipeline-reads.mjs';
import {readAgentHourly} from './home-agent-hourly.mjs';
import {readDashboardMaeCapacity} from './home-dashboard-mae-capacity.mjs';
import {readDashboardHead,dashboardCachedAggregate,dashboardCachedRecords,refreshDashboardCache,FRESH_MS} from './home-dashboard-cache.mjs';
export async function resolveProtectedHomeProofProfiles(env,authorization,membershipAllowsBrand,mapProfile){
 if(!homeVisibilityFenceEnabled(env))return null;
 return readHomeProofProfiles({authorization,membershipAllowsBrand,mapProfile,read:(path,options)=>supabaseRest(env,path,options)});
}
const panelIds=new Set(['ideas','production','factory','publishing','upcoming','attention','work_by_profile','publishing_performance','production_performance','agents','recovery_performance','infrastructure_health']);
const pending=new Map();
function reply(body,status=200){return {body,status};}
function enqueue(env,profiles,ctx,force,refresh){
 if(!ctx?.waitUntil)return;
 const key=profiles.map(p=>p.id).sort().join(',');
 if(pending.has(key))return;
 const task=Promise.resolve().then(()=>refresh(env,profiles,{force})).catch(e=>console.warn('Home cache refresh deferred',String(e?.message||e).slice(0,160))).finally(()=>pending.delete(key));
 pending.set(key,task);ctx.waitUntil(task);
}
export async function dashboardV2Request(env,url,profiles,{readCapacity=readDashboardMaeCapacity,clock=Date.now,ctx,refresh=refreshDashboardCache,readFence=()=>readHomeVisibilityFence(env,(path,options)=>supabaseRest(env,path,options))}={}){
 if(!Array.isArray(profiles)||!profiles.length||profiles.some(p=>!p.id)||new Set(profiles.map(p=>p.id)).size!==profiles.length)return reply({ok:false,error:'No authorized dashboard profiles'},403);
 const now=clock(),q=url.searchParams,bucket=env.STUDIO_MEDIA;
 // Exact GET-only mode under the existing canonical profile authorization.
 // Reject all other query modes, including refresh=1 and record pagination.
 if(q.has('proof_only')){
  if(url.pathname!=='/api/profiles/overview/v2'||q.get('proof_only')!=='1'||[...q.keys()].length!==1)
   return reply({ok:false,error:'Invalid Home proof-only request'},400);
  return readExistingHomeVisibilityReceipt({profiles,readHead:t=>readDashboardHead(bucket,profiles,t),readFence,clock,freshMs:FRESH_MS,enabled:homeVisibilityFenceEnabled(env)});
 }
 // Home "Pipeline agents" panel: one small saved object, no refresh or scan.
 if(q.has('agents_hourly')){
  if(url.pathname!=='/api/profiles/overview/v2'||q.get('agents_hourly')!=='1'||[...q.keys()].length!==1)
   return reply({ok:false,error:'Invalid agent summary request'},400);
  if(!bucket?.get)return reply({ok:false,error:'Agent summary unavailable'},503);
  try{return reply({ok:true,...await readAgentHourly(bucket,profiles,now)});}
  catch{return reply({ok:false,error:'Agent summary unavailable'},503);}
 }
 // Factory page: the exact list behind Home's Quality Agent count.
 if(q.has('quality_attention')){
  if(url.pathname!=='/api/profiles/overview/v2'||q.get('quality_attention')!=='1'||[...q.keys()].length!==1)
   return reply({ok:false,error:'Invalid quality list request'},400);
  try{
   const saved=bucket?.get?await readDashboardHead(bucket,profiles,now):null;
   if(!Array.isArray(saved?.qualityAttention))return reply({ok:false,error:'Quality list unavailable'},503);
   return reply({ok:true,observedAt:saved.observedAt,count:saved.qualityAttention.length,items:saved.qualityAttention});
  }catch{return reply({ok:false,error:'Quality list unavailable'},503);}
 }
 const panelId=q.get('panel')||'';
 if(q.has('panel')&&(url.pathname!=='/api/profiles/overview/v2'||!panelIds.has(panelId)||[...q.keys()].some(k=>!['panel','profile','platform','type','mode','days'].includes(k))||q.getAll('panel').length!==1))return reply({ok:false,error:'Invalid section request'},400);
 if(url.pathname.endsWith('/capacity')){
  const profile=profiles.find(p=>p.id===q.get('profile')),platform=q.get('platform'),days=Number(q.get('days')||7);
  if(!profile)return reply({ok:false,error:'Select one authorized profile'},403);
  if(!['Facebook','Instagram','TikTok','YouTube'].includes(platform)||![7,14,30].includes(days))return reply({ok:false,error:'Select a platform and valid range'},400);
  return reply({ok:true,...await readCapacity(env,profile,platform,days)});
 }
 if(!bucket?.get||!bucket?.put)return reply({ok:false,error:'Dashboard cache unavailable; use Table View'},503);
 if(url.pathname.endsWith('/records')){
  try{
   const result=await dashboardCachedRecords(bucket,profiles,q.get('generation')||'',q.get('metric')||'',Number(q.get('offset')||0),Number(q.get('limit')||50),now);
   return result?reply({ok:true,...result}):reply({ok:false,error:'Dashboard snapshot expired; refresh the dashboard'},409);
  }catch{return reply({ok:false,error:'Invalid or unavailable dashboard drill-down'},400);}
 }
 const profileId=q.get('profile')||'',platform=q.get('platform')||'',outputType=q.get('type')||'',mode=q.get('mode')||'',days=Number(q.get('days')||7);
 if(profileId&&!profiles.some(p=>p.id===profileId))return reply({ok:false,error:'Profile outside authorized scope'},403);
 if(![7,14,30].includes(days)||!['','Facebook','Instagram','TikTok','YouTube'].includes(platform)||!['','automatic','manual','unknown'].includes(mode)||outputType.length>80)return reply({ok:false,error:'Invalid dashboard filter'},400);
 try{
  const head=await readDashboardHead(bucket,profiles,now);
  const stale=!head||now-head.observedAt>=FRESH_MS,force=q.get('refresh')==='1';
  if(!panelId&&(stale||force))enqueue(env,profiles,ctx,force,refresh);
  if(!head)return reply({ok:false,pending:true,retryAfterMs:10000,error:'No saved dashboard snapshot available yet; retry after the existing source refresh'},202);
  const data=await dashboardCachedAggregate(bucket,profiles,head,{profileId,platform,outputType,mode,days},now,panelId);
  if(!data||panelId&&data.panels.length!==1){if(!panelId)enqueue(env,profiles,ctx,true,refresh);return reply({ok:false,pending:true,retryAfterMs:10000,error:'Dashboard snapshot is being refreshed'},202);}
  // Compare only the immutable generation returned by this request. Profiles
  // (including presentation/timezone metadata) must match the authorized scope.
  const sameProfiles=JSON.stringify([...profiles].sort((a,b)=>a.id.localeCompare(b.id)))===JSON.stringify([...(data.profiles||[])].sort((a,b)=>a.id.localeCompare(b.id)));
  const evidence=!panelId&&sameProfiles?await checkHomeVisibilityFence(head.visibilityFence,head.scope,head.observedAt,readFence,{clock}):{sourceCurrentness:'unknown',sourceVerifiedAt:null};
  const activity=(!panelId||panelId==="agents")?await readHomeAgentActivity(bucket,profiles,{profileId,platform,outputType,mode},now,{readOwner:readPriorityOwnership,readLedger:readOverdueLedger}):null;
  const reported=attachHomeAgentActivity(data,activity);
  return reply({ok:true,...evidence,source:'supabase',...reported,cached:true,stale,refreshRequested:force,snapshotAgeMs:now-head.observedAt});
 }catch(error){
  console.warn('Home dashboard cache unavailable',String(error?.message||error).slice(0,160));
  return reply({ok:false,error:'Dashboard cache unavailable; use Table View or retry'},503);
 }
}
