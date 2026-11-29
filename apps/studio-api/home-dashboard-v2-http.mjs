import {readDashboardMaeCapacity} from './home-dashboard-mae-capacity.mjs';
import {DASHBOARD_REFRESH_MS,defaultDashboardFilters,dashboardGeneration,readDashboardHead,readDashboardGeneration,dashboardFromGeneration,refreshDashboardCache} from './home-dashboard-snapshot-cache.mjs';
import {dashboardPage} from './home-dashboard-v2-projection.mjs';
const reply=(body,status=200)=>({body,status});
export async function dashboardV2Request(env,url,profiles,{readCapacity=readDashboardMaeCapacity,clock=Date.now,defer,allowRefresh=true,refresh=refreshDashboardCache}={}){
 if(!Array.isArray(profiles)||!profiles.length||profiles.some(p=>!p.id)||new Set(profiles.map(p=>p.id)).size!==profiles.length)return reply({ok:false,error:'No authorized dashboard profiles'},403);
 const now=clock(),q=url.searchParams,bucket=env.STUDIO_MEDIA;
 if(url.pathname.endsWith('/capacity')){
  const profile=profiles.find(p=>p.id===q.get('profile')),platform=q.get('platform'),days=Number(q.get('days')||7);
  if(!profile)return reply({ok:false,error:'Select one authorized profile'},403);
  if(!['Facebook','Instagram','TikTok','YouTube'].includes(platform)||![7,14,30].includes(days))return reply({ok:false,error:'Select a platform and valid range'},400);
  return reply({ok:true,...await readCapacity(env,profile,platform,days)});
 }
 if(url.pathname.endsWith('/records')){
  const generation=q.get('generation')||'',metric=q.get('metric')||'';
  try{
   const stored=await readDashboardGeneration(bucket,profiles,generation,now);
   if(!stored)return reply({ok:false,error:'Dashboard snapshot expired; refresh the dashboard'},409);
   return reply({ok:true,...dashboardPage(dashboardFromGeneration(stored,generation),metric,Number(q.get('offset')||0),Number(q.get('limit')||50))});
  }catch{return reply({ok:false,error:'Dashboard drill-down unavailable'},503);}
 }
 const profileId=q.get('profile')||'',platform=q.get('platform')||'',outputType=q.get('type')||'',mode=q.get('mode')||'',days=Number(q.get('days')||7);
 if(profileId&&!profiles.some(p=>p.id===profileId))return reply({ok:false,error:'Profile outside authorized scope'},403);
 if(![7,14,30].includes(days)||!['','Facebook','Instagram','TikTok','YouTube'].includes(platform)||!['','automatic','manual','unknown'].includes(mode)||outputType.length>80)return reply({ok:false,error:'Invalid dashboard filter'},400);
 try{
  const head=await readDashboardHead(bucket,profiles);
  const stale=!head||now-head.observedAt>=DASHBOARD_REFRESH_MS;
  // Return the last complete read model immediately; expensive work is never
  // awaited by the aggregate route, even for manual refresh or a cold cache.
  const refreshRequested=allowRefresh&&typeof defer==='function'&&(stale||q.get('refresh')==='1');
  if(refreshRequested){
   defer(refresh(env,profiles).catch(e=>console.warn('Home dashboard snapshot refresh unavailable',String(e?.message||e).slice(0,140))));
  }
  if(!head)return reply({ok:true,pending:true,source:'supabase',retryAfterMs:refreshRequested?2000:30000},202);
  const filters={profileId,platform,outputType,mode,days};
  if(defaultDashboardFilters(filters))return reply({ok:true,source:'supabase',cached:true,stale,refreshRequested,...head.public});
  const generation=dashboardGeneration(head.base,filters);
  const stored=await readDashboardGeneration(bucket,profiles,generation,now);
  if(!stored)return reply({ok:true,pending:true,source:'supabase',retryAfterMs:refreshRequested?2000:30000},202);
  const {groups,...publicSnapshot}=dashboardFromGeneration(stored,generation);
  return reply({ok:true,source:'supabase',cached:true,stale,refreshRequested,...publicSnapshot});
 }catch(error){
  console.warn('Home dashboard V2 cache unavailable',String(error?.message||error).slice(0,180));
  return reply({ok:false,error:'Dashboard snapshot unavailable; use Table View or retry'},503);
 }
}
