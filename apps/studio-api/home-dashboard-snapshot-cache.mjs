// #3289 durable read model, separate from production and scheduling authority.
// R2 state is private, scope-specific and bounded. A current aggregate is small;
// immutable source generations are retained in a fixed-size time-slot ring.
import {readDashboardSource} from './home-dashboard-source.mjs';
import {buildDashboardSnapshot,prepareDashboardSource} from './home-dashboard-v2-projection.mjs';
export const DASHBOARD_REFRESH_MS=120000;
export const DASHBOARD_RECORD_RETENTION_MS=12*60*1000;
const RING=8, MAX_BYTES=20*1024*1024, LEASE_MS=60000, VERSION=1;
const defaultFilters={profileId:'',platform:'',outputType:'',mode:'',days:7};
export const defaultDashboardFilters=f=>Object.keys(defaultFilters).every(k=>f[k]===defaultFilters[k]);
const ids=profiles=>profiles.map(p=>p.id).sort();
const scopeOf=profiles=>ids(profiles).join(',');
const scopeKey=async profiles=>{
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scopeOf(profiles)));
 return 'studio/state/home-dashboard-v2/cache-v1/'+Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
};
const read=async(bucket,key)=>{const obj=await bucket.get(key);return obj?{value:await obj.json(),etag:obj.etag}:null};
const opts={httpMetadata:{contentType:'application/json',cacheControl:'private, no-store'}};
const encodeFilters=f=>btoa(unescape(encodeURIComponent(JSON.stringify([f.profileId,f.platform,f.outputType,f.mode,f.days])))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
export function dashboardGeneration(base,filters){return base+'.'+encodeFilters(filters);}
export function parseDashboardGeneration(value){
 if(typeof value!=='string'||value.length>600)return null;
 const match=/^(\d{1,16})-([0-9a-f-]{36})\.([A-Za-z0-9_-]+)$/.exec(value);
 if(!match)return null;
 try{
  const x=JSON.parse(decodeURIComponent(escape(atob(match[3].replaceAll('-','+').replaceAll('_','/')))));
  if(!Array.isArray(x)||x.length!==5)return null;
  const [profileId,platform,outputType,mode,days]=x;
  if([profileId,platform,outputType,mode].some(v=>typeof v!=='string')||outputType.length>80||
    !['','Facebook','Instagram','TikTok','YouTube'].includes(platform)||!['','automatic','manual','unknown'].includes(mode)||![7,14,30].includes(days))return null;
  return {base:match[1]+'-'+match[2],slot:Number(match[1]),filters:{profileId,platform,outputType,mode,days}};
 }catch{return null;}
}
const publicPart=snapshot=>{const {groups,...result}=snapshot;return result;};
function validHead(value,profiles){
 return value?.version===VERSION&&value.scope===scopeOf(profiles)&&typeof value.base==='string'&&
  Number.isFinite(value.observedAt)&&value.public?.generation===dashboardGeneration(value.base,defaultFilters)&&
  Array.isArray(value.public.panels)&&Array.isArray(value.public.profiles)&&scopeOf(value.public.profiles)===value.scope;
}
export async function readDashboardHead(bucket,profiles){
 if(!bucket?.get)return null;
 const key=await scopeKey(profiles),item=await read(bucket,key+'/head.json');
 return validHead(item?.value,profiles)?item.value:null;
}
export async function readDashboardGeneration(bucket,profiles,generation,now=Date.now()){
 const parsed=parseDashboardGeneration(generation);
 if(!parsed||!Number.isSafeInteger(parsed.slot)||parsed.slot<0||!bucket?.get||
   parsed.filters.profileId&&!ids(profiles).includes(parsed.filters.profileId))return null;
 const key=await scopeKey(profiles),item=await read(bucket,key+'/slot-'+parsed.slot%RING+'.json');
 const v=item?.value;
 if(v?.version!==VERSION||v.scope!==scopeOf(profiles)||v.base!==parsed.base||!Number.isFinite(v.observedAt)||
   now-v.observedAt>DASHBOARD_RECORD_RETENTION_MS||v.observedAt>now||scopeOf(v.profiles||[])!==v.scope||
   v.source?.source!=='supabase')return null;
 return {value:v,filters:parsed.filters};
}
export function dashboardFromGeneration(stored,generation){
 const v=stored.value;
 return buildDashboardSnapshot(v.source,v.profiles,{...stored.filters,now:v.observedAt,generation});
}
// No GET waits for this function. Cross-isolate CAS limits expensive refreshes
// to one per scope/time slot; failed refreshes never replace last good data.
export async function refreshDashboardCache(env,profiles,{readSource=readDashboardSource,clock=Date.now,makeId=()=>crypto.randomUUID()}={}){
 const bucket=env.STUDIO_MEDIA;
 if(!bucket?.get||!bucket?.put||!profiles.length||profiles.length>20)return {skipped:'cache_unavailable'};
 const key=await scopeKey(profiles),scope=scopeOf(profiles),now=clock(),slot=Math.floor(now/DASHBOARD_REFRESH_MS);
 const previous=await read(bucket,key+'/head.json');
 if(validHead(previous?.value,profiles)&&Math.floor(previous.value.startedAt/DASHBOARD_REFRESH_MS)>=slot)return {skipped:'already_current'};
 const leaseKey=key+'/lease.json',lease=await read(bucket,leaseKey);
 if(lease?.value?.expiresAt>now||lease?.value?.slot===slot)return {skipped:'refresh_claimed'};
 const owner=makeId();
 const claim=await bucket.put(leaseKey,JSON.stringify({owner,slot,expiresAt:now+LEASE_MS}),{...opts,onlyIf:lease?{etagMatches:lease.etag}:{etagDoesNotMatch:'*'}});
 if(!claim)return {skipped:'refresh_contended'};
 const raw=await readSource(env,ids(profiles));
 if(raw?.source!=='supabase')throw Error('Invalid dashboard source');
 const observedAt=clock(),base=slot+'-'+owner,generation=dashboardGeneration(base,defaultFilters);
 const source=prepareDashboardSource(raw,profiles,observedAt);
 const snapshot=buildDashboardSnapshot(source,profiles,{...defaultFilters,now:observedAt,generation});
 const value={version:VERSION,scope,base,startedAt:now,observedAt,profiles,source};
 const body=JSON.stringify(value);
 if(new TextEncoder().encode(body).byteLength>MAX_BYTES)throw Error('Dashboard source exceeds bounded cache budget');
 const liveLease=await read(bucket,leaseKey);
 if(liveLease?.value?.owner!==owner||liveLease.value.expiresAt<=clock())throw Error('Dashboard refresh lease expired');
 const dataKey=key+'/slot-'+slot%RING+'.json';
 const priorSlot=await (bucket.head?bucket.head(dataKey):bucket.get(dataKey));
 const dataWrite=await bucket.put(dataKey,body,{...opts,onlyIf:priorSlot?{etagMatches:priorSlot.etag}:{etagDoesNotMatch:'*'}});
 if(!dataWrite)throw Error('Dashboard generation write conflict');
 const head={version:VERSION,scope,base,startedAt:now,observedAt,public:publicPart(snapshot)};
 const saved=await bucket.put(key+'/head.json',JSON.stringify(head),{...opts,onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:'*'}});
 if(!saved)throw Error('Dashboard head write conflict');
 return {observedAt,generation,outputs:source.outputs.length,ideas:source.ideas.length};
}
