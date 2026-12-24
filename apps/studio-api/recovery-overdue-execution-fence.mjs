// Shared fence for legacy and agent recovery callers. A caller never takes over
// another claim and never replays it. Each lane has its own scope, so one slow
// poll cannot starve the rest of the minute.
//
// Interrupted claims: Cloudflare ends a scheduled invocation within 15 minutes.
// A caller that opts in with interruptedAfterMs may archive a claim older than
// that. It releases the lane for a LATER invocation, and every output ID the
// dead claim had journaled before its provider calls stays held from new
// creates until a provider receipt settles it.
// Reviewed release switches; an explicit Worker variable overrides either one
// ("false" is the kill switch). The native poll lanes are different operations
// with their own per-output claims, so they are switched separately.
export const OVERDUE_RELEASE=Object.freeze({sharedFence:true,agentExecution:true,nativeFence:false});
const enabled=(value,release)=>value===undefined?release:value==='true';
export const overdueFenceEnabled=env=>enabled(env.STUDIO_OVERDUE_SHARED_FENCE,OVERDUE_RELEASE.sharedFence);
export const overdueAgentExecutionEnabled=env=>overdueFenceEnabled(env)&&enabled(env.STUDIO_OVERDUE_AGENT_EXECUTION,OVERDUE_RELEASE.agentExecution);
export const overdueNativeFenceEnabled=env=>overdueFenceEnabled(env)&&enabled(env.STUDIO_OVERDUE_NATIVE_FENCE,OVERDUE_RELEASE.nativeFence);
const BASE='studio/state/recovery-4874/overdue-execution-v1';
export const OVERDUE_FENCE_SCOPES=Object.freeze(['create','arm','ig_child_poll','ig_child_race','ig_story_poll','ig_reel_poll','ig_reel_ambiguous','fb_reel','yt_upload']);
export const INTERRUPTED_AFTER_MS=20*60000;
const MAX_HELD=64,RECORD=/^rec[A-Za-z0-9]{14}$/;
const key=scope=>scope==='create'?BASE+'.json':BASE+'/'+scope+'.json';
const validIds=(ids,max)=>Array.isArray(ids)&&ids.length<=max&&new Set(ids).size===ids.length&&ids.every(id=>RECORD.test(id));
const heldOf=state=>validIds(state?.held??[],MAX_HELD)?state.held??[]:null;
const keep=held=>held.length?{held}:{};
async function archiveInterrupted(bucket,scope,state,etag,at){
 const flight=state.inFlight,ids=flight.ids??[];
 const held=[...new Set([...heldOf(state),...ids])];
 // A full or unreadable quarantine keeps the lane stopped, never forgotten.
 if(!validIds(ids,MAX_HELD)||held.length>MAX_HELD)return {status:'busy_or_unconfirmed'};
 const next={schema:1,inFlight:null,last:{token:flight.token,actor:flight.actor,at,status:'interrupted_unconfirmed',ids},...keep(held)};
 return await bucket.put(key(scope),JSON.stringify(next),{onlyIf:{etagMatches:etag}})
  ?{status:'interrupted_archived',held:ids}:{status:'contended'};
}
export async function withOverdueExecutionFence(bucket,actor,execute,{healthy=()=>true,now=Date.now,uuid=()=>crypto.randomUUID(),scope='create',interruptedAfterMs=null,journaled=false}={}){
 if(!bucket?.get||!bucket?.put||!['legacy','agent'].includes(actor)||typeof execute!=='function'||
    !OVERDUE_FENCE_SCOPES.includes(scope)||!healthy())return {status:'unavailable'};
 const KEY=key(scope);
 let token,held=[];
 try{
  const old=await bucket.get(KEY);
  if(old){
   const state=await old.json();
   held=heldOf(state);
   if(state?.schema!==1||!old.etag||held===null)return {status:'busy_or_unconfirmed'};
   if(state.inFlight!==null){
    const age=now()-state.inFlight?.startedAt;
    if(!(interruptedAfterMs>=INTERRUPTED_AFTER_MS)||!(age>=interruptedAfterMs))return {status:'busy_or_unconfirmed'};
    return await archiveInterrupted(bucket,scope,state,old.etag,now());
   }
  }
  token=uuid();
  if(typeof token!=='string'||!token||!healthy())return {status:'unavailable'};
  const claim={schema:1,inFlight:{token,actor,startedAt:now()},...keep(held)};
  if(!await bucket.put(KEY,JSON.stringify(claim),{onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}}))return {status:'contended'};
  const check=await bucket.get(KEY);
  if((await check?.json())?.inFlight?.token!==token)return {status:'claim_unconfirmed'};
 }catch{return {status:'claim_unconfirmed'};}
 // Must return true before the first provider call. False means do nothing.
 let entered=false;
 const journal=async ids=>{
  entered=true;
  if(!validIds(ids,MAX_HELD))return false;
  try{
   const current=await bucket.get(KEY),state=await current?.json();
   if(state?.inFlight?.token!==token||!current.etag)return false;
   return Boolean(await bucket.put(KEY,JSON.stringify({...state,inFlight:{...state.inFlight,ids}}),{onlyIf:{etagMatches:current.etag}}));
  }catch{return false;}
 };
 let result;
 try{
  if(!healthy())result={status:'blocked_before_execution'};
  else result=await execute({journal,held:Object.freeze([...held])});
 }catch{
  // A caller that promises to journal first and never did made no provider
  // call: release the lane instead of stalling it for an ordinary read error.
  if(!journaled||entered)return {status:'execution_unconfirmed'};
  result={status:'failed_before_execution'};
 }
 try{
  const current=await bucket.get(KEY),state=await current?.json();
  if(state?.inFlight?.token!==token||!current.etag)return {status:'settlement_unconfirmed'};
  const receipt={schema:1,inFlight:null,last:{token,actor,at:now(),status:'callback_returned'},...keep(held)};
  if(!await bucket.put(KEY,JSON.stringify(receipt),{onlyIf:{etagMatches:current.etag}}))return {status:'settlement_unconfirmed'};
  return {status:'returned',result};
 }catch{return {status:'settlement_unconfirmed'};}
}
/** Who used the create lane last, so that turns alternate by use, not by clock. */
export async function readLastOverdueCreateActor(bucket){
 try{const state=await (await bucket.get(key('create')))?.json(),actor=state?.last?.actor;return ['legacy','agent'].includes(actor)?actor:null;}catch{return null;}
}
/** Output IDs whose create outcome is unknown. Null when it cannot be read. */
export async function readHeldOverdueCreates(bucket){
 try{const object=await bucket.get(key('create'));return object?heldOf(await object.json()):[];}catch{return null;}
}
/** Only for IDs already closed by a verified provider receipt. */
export async function releaseHeldOverdueCreates(bucket,ids){
 if(!validIds(ids,MAX_HELD)||!ids.length)return false;
 try{
  const object=await bucket.get(key('create'));
  const state=await object?.json(),held=heldOf(state);
  if(!held?.some(id=>ids.includes(id))||state.inFlight!==null||!object.etag)return false;
  const {held:_,...rest}=state;
  return Boolean(await bucket.put(key('create'),JSON.stringify({...rest,...keep(held.filter(id=>!ids.includes(id)))}),{onlyIf:{etagMatches:object.etag}}));
 }catch{return false;}
}
