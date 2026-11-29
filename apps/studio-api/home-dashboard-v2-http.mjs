import {readDashboardMaeCapacity} from './home-dashboard-mae-capacity.mjs';
import {readDashboardSource} from './home-dashboard-source.mjs';
import {buildDashboardSnapshot,dashboardPage} from './home-dashboard-v2-projection.mjs';
const sources=new Map(),snapshots=new Map(),inflight=new Map();
const TTL=90000,MAX=8;
function prune(map,now){for(const [key,x] of map)if(now-x.at>TTL)map.delete(key);while(map.size>=MAX)map.delete(map.keys().next().value);}
function reply(body,status=200){return {body,status};}
function keyFor(profiles){return profiles.map(p=>p.id).sort().join(',');}
export async function dashboardV2Request(env,url,profiles,{readSource=readDashboardSource,readCapacity=readDashboardMaeCapacity,clock=Date.now,makeGeneration=()=>crypto.randomUUID()}={}){
 if(!Array.isArray(profiles)||!profiles.length||profiles.some(p=>!p.id)||new Set(profiles.map(p=>p.id)).size!==profiles.length)return reply({ok:false,error:'No authorized dashboard profiles'},403);
 const scope=keyFor(profiles),now=clock(),q=url.searchParams;
 if(url.pathname.endsWith('/capacity')){
  const profile=profiles.find(p=>p.id===q.get('profile')),platform=q.get('platform'),days=Number(q.get('days')||7);
  if(!profile)return reply({ok:false,error:'Select one authorized profile'},403);
  if(!['Facebook','Instagram','TikTok','YouTube'].includes(platform)||![7,14,30].includes(days))return reply({ok:false,error:'Select a platform and valid range'},400);
  return reply({ok:true,...await readCapacity(env,profile,platform,days)});
 }
 if(url.pathname.endsWith('/records')){
  const generation=q.get('generation')||'',metric=q.get('metric')||'';
  const stored=snapshots.get(generation);
  if(!stored||stored.scope!==scope||now-stored.at>TTL)return reply({ok:false,error:'Dashboard snapshot expired; refresh the dashboard'},409);
  try{return reply({ok:true,...dashboardPage(stored.snapshot,metric,Number(q.get('offset')||0),Number(q.get('limit')||50))});}
  catch{return reply({ok:false,error:'Invalid dashboard drill-down'},400);}
 }
 const profileId=q.get('profile')||'',platform=q.get('platform')||'',outputType=q.get('type')||'',mode=q.get('mode')||'',days=Number(q.get('days')||7);
 if(profileId&&!profiles.some(p=>p.id===profileId))return reply({ok:false,error:'Profile outside authorized scope'},403);
 if(![7,14,30].includes(days)||!['','Facebook','Instagram','TikTok','YouTube'].includes(platform)||!['','automatic','manual','unknown'].includes(mode)||outputType.length>80)return reply({ok:false,error:'Invalid dashboard filter'},400);
 try{
  let cached=sources.get(scope);
  if(!cached||now-cached.at>TTL||q.get('refresh')==='1'){
   let pending=inflight.get(scope);
   if(!pending){
    pending=Promise.resolve().then(()=>readSource(env,profiles.map(p=>p.id))).then(source=>{
     const at=clock();prune(sources,at);const item={source,at};sources.set(scope,item);return item;
    }).finally(()=>inflight.delete(scope));
    inflight.set(scope,pending);
   }
   cached=await pending;
  }
  const generation=makeGeneration(),snapshot=buildDashboardSnapshot(cached.source,profiles,{now:cached.at,generation,days,profileId,platform,outputType,mode});
  prune(snapshots,clock());snapshots.set(generation,{scope,at:cached.at,snapshot});
  const {groups,...publicSnapshot}=snapshot;
  return reply({ok:true,source:'supabase',...publicSnapshot});
 }catch(error){
  console.warn('Home dashboard V2 read unavailable',String(error?.message||error).slice(0,180));
  return reply({ok:false,error:'Dashboard data unavailable; use Table View or retry'},503);
 }
}
