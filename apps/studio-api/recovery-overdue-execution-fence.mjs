// Shared fence for legacy and agent recovery callers. No expiry takeover.
// Ordinary provider operations retain their existing native operation claims.
const KEY='studio/state/recovery-4874/overdue-execution-v1.json';
export async function withOverdueExecutionFence(bucket,actor,execute,{healthy=()=>true,now=Date.now,uuid=()=>crypto.randomUUID()}={}){
 if(!bucket?.get||!bucket?.put||!['legacy','agent'].includes(actor)||typeof execute!=='function'||!healthy())return {status:'unavailable'};
 let token;
 try{
  const old=await bucket.get(KEY);
  if(old){
   const state=await old.json();
   if(state?.schema!==1||state.inFlight!==null||!old.etag)return {status:'busy_or_unconfirmed'};
  }
  token=uuid();
  if(typeof token!=='string'||!token||!healthy())return {status:'unavailable'};
  const claim={schema:1,inFlight:{token,actor,startedAt:now()}};
  if(!await bucket.put(KEY,JSON.stringify(claim),{onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:'*'}}))return {status:'contended'};
  const check=await bucket.get(KEY);
  if((await check?.json())?.inFlight?.token!==token)return {status:'claim_unconfirmed'};
 }catch{return {status:'claim_unconfirmed'};}
 let result;
 try{
  if(!healthy())result={status:'blocked_before_execution'};
  else result=await execute();
 }catch{return {status:'execution_unconfirmed'};}
 try{
  const current=await bucket.get(KEY),state=await current?.json();
  if(state?.inFlight?.token!==token||!current.etag)return {status:'settlement_unconfirmed'};
  const receipt={schema:1,inFlight:null,last:{token,actor,at:now(),status:'callback_returned'}};
  if(!await bucket.put(KEY,JSON.stringify(receipt),{onlyIf:{etagMatches:current.etag}}))return {status:'settlement_unconfirmed'};
  return {status:'returned',result};
 }catch{return {status:'settlement_unconfirmed'};}
}
