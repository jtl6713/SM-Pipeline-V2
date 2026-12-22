// #3289 optional, bounded analytics reads. Never block the core Home inventory
// on an unavailable secondary ledger; never equate incomplete coverage to zero.
import {scanDashboardOutputs,makeDashboardRowCache} from './home-dashboard-delta-scan.mjs';
import {normalizeRecoveryHistory} from './exception-recovery-history.mjs';
import {windowsOutageState,windowsOutageProductionPaused,windowsOutageGuardedScheduler} from './windows-outage-control.mjs';
const rid=x=>typeof x==='string'&&/^rec[A-Za-z0-9]{14}$/.test(x);
const stamp=x=>Date.parse(String(x??''));
const within=(x,from,to)=>stamp(x)>=from&&stamp(x)<to;
const DAY=86400000;
const MAX_LEDGER=500;
const SIGNATURES=['AUTONOMOUS-PUBLICATION-RECONCILIATION','FACTORY_BATCH_APPROVAL_FAILURE','ADMIN_APPROVED_ACTION','ADMIN_ACTION_OUTCOME'];
const array=(rows,cap)=>{if(!Array.isArray(rows)||rows.length>cap)throw Error('Analytics evidence incomplete');return rows;};
export function dashboardPublicationEvidence(row,from,to){
 if(!within(row.published_at,from,to))return null;
 const platform=String(row.platform||'');
 const hosts={Facebook:['facebook.com','fb.watch'],Instagram:['instagram.com'],TikTok:['tiktok.com'],YouTube:['youtube.com','youtu.be']};
 let trusted=false;
 try{const u=new URL(row.platform_post_url);trusted=u.protocol==='https:'&&!u.username&&!u.password&&u.pathname!=='/'&&(hosts[platform]||[]).some(h=>u.hostname===h||u.hostname.endsWith('.'+h));}catch{}
 return trusted&&[row.output_status,row.publish_status].some(s=>String(s||'').trim().toLowerCase()==='published')?'recorded_public':'stamp_only';
}
export function dashboardRecoveryEvents(rows,from,to){
 const seen=new Set(),out=[];
 for(const row of array(rows,MAX_LEDGER)){
  if(!rid(row.airtable_record_id)||seen.has(row.airtable_record_id)||!rid(row.output_record_id)||!within(row.created_at,from,to)||!SIGNATURES.includes(row.exception_signature))throw Error('Invalid recovery ledger evidence');
  seen.add(row.airtable_record_id);
  const intent=typeof row.intent_json==='string'?row.intent_json:JSON.stringify(row.intent_json||{});
  const events=normalizeRecoveryHistory([{id:row.airtable_record_id,fields:{Exception_Signature:row.exception_signature,Event_Key:row.event_key,Output_Record_ID:row.output_record_id,Role:row.role,Actor:row.actor,Created_At:row.created_at,Intent_JSON:intent}}]);
  const event=events[0];
  // Never trust a JSON payload to substitute a different output identity.
  if(!event||event.phase!=='outcome'||(event.record_id&&event.record_id!==row.output_record_id))continue;
  out.push({outputId:row.output_record_id,actor:String(row.actor||''),outcome:String(event.outcome||''),timestamp:row.created_at});
 }
 return out;
}
// Metadata only, no secret, endpoint URL, raw diagnostics or mutation is exposed.
export async function dashboardInfrastructure(env,{fetcher=fetch,now=Date.now()}={}){
 const outage=windowsOutageState(now);
 let runner='unknown';
 const root=String(env.PIPELINE_RUNNER_URL||'').trim().replace(/\/+$/,'');
 if(root){
  try{
   const response=await fetcher(root+'/health',{method:'GET',signal:AbortSignal.timeout(3000)});
   if(response.ok){const h=await response.json();runner=h?.ok===true?'healthy':h?.ok===false?'degraded':'unknown';}
   else runner='degraded';
  }catch{runner='unreachable from Worker';}
 }
 return {observedAt:now,runner,outageActive:outage.active,productionPaused:windowsOutageProductionPaused(now),guardedScheduler:windowsOutageGuardedScheduler(now)};
}
export async function readDashboardAnalytics(env,{read,profiles,scan,outputFields,mapRows,now=Date.now(),fetcher=fetch,ownerPart=null,ownerVersionPart='',witnessEpoch=undefined,rowCacheFor=key=>makeDashboardRowCache(env,'analytics-'+key.replace(/_/g,'-'))}){
 const from=now-7*DAY,to=now,range='gte.'+encodeURIComponent(new Date(from).toISOString()),end='lt.'+encodeURIComponent(new Date(to).toISOString());
 let publication=null,production=null,recovery=null,sourceVisibilityComplete=true;
 const byUuid=new Map(profiles.map(p=>[p.id,p]));
 const fields=outputFields+',production_approved_at';
 const map=(raw)=>mapRows(raw,byUuid);
 const queryOutputs=async key=>{
  const rows=[];
  // #5098: 7-day history is mostly settled rows; with an owner embed and an R2
  // cache, re-read only id/version/embed and fetch full columns for changed rows.
  const cache=ownerPart===null?null:rowCacheFor(key);
  for(const p of profiles){
   const base='platform_outputs?content_profile_id=eq.'+p.id+'&test_run_id=is.null&'+key+'='+range+'&'+key+'='+end;
   const result=await scanDashboardOutputs({get:read,scan:(get,path,o)=>scan(get,path,{...o,limit:1000,pageSize:250}),basePath:base,select:fields,ownerPart:ownerPart||"",ownerVersionPart:ownerPart?ownerVersionPart:"",profileUuid:p.id,cache,now,witnessEpoch});
   if(result.witnessComplete!==true)sourceVisibilityComplete=false;
   rows.push(...result.rows);
  }
  return map(rows);
 };
 // Secondary queries execute sequentially to preserve the source read budget.
 try{publication=await queryOutputs('published_at');}catch{}
 try{production=await queryOutputs('production_approved_at');}catch{}
 try{
  const raw=await read('exception_recovery_messages?created_at='+range+'&created_at='+end+'&exception_signature=in.('+SIGNATURES.join(',')+')&select=airtable_record_id,event_key,output_record_id,exception_signature,role,actor,intent_json,created_at&order=airtable_record_id.asc&limit='+(MAX_LEDGER+1));
  const events=dashboardRecoveryEvents(raw,from,to),ids=[...new Set(events.map(e=>e.outputId))];
  const owned=[];
  // Scope every ledger identity to the canonical typed output owner. No global
  // ledger payload is returned to clients, and unknown/deleted/test owners are excluded.
  for(let start=0;start<ids.length;start+=75){
   const batch=ids.slice(start,start+75);
   const rows=array(await read('platform_outputs?airtable_record_id=in.('+batch.join(',')+')&content_profile_id=in.('+profiles.map(p=>p.id).join(',')+')&test_run_id=is.null&select='+fields+'&limit='+(batch.length+1)),batch.length);
   if(rows.some(r=>!batch.includes(r.airtable_record_id)||!byUuid.has(r.content_profile_id))||new Set(rows.map(r=>r.airtable_record_id)).size!==rows.length)throw Error('Recovery owner mismatch');
   owned.push(...rows);
  }
  const records=map(owned),allowed=new Set(records.map(r=>r.id));
  recovery={records,events:events.filter(e=>allowed.has(e.outputId))};
 }catch{}
 const infrastructure=await dashboardInfrastructure(env,{fetcher,now});
 return {from,to,publication,production,recovery,infrastructure,sourceVisibilityComplete:sourceVisibilityComplete&&publication!==null&&production!==null&&recovery!==null};
}
