// A deliberately conservative database-level visibility witness. No inference
// from TTL, max(updated_at), row count, or a partial summary. Never expose the
// private witness to the browser. It certifies source visibility, not time,
// live provider health, authorization, or other external observations.
const HEX=/^[a-f0-9]{64}$/;
// Source-controlled OFF until the isolated SQL and protected production migration/acceptance pass.
export const HOME_VISIBILITY_FENCE_5098_ENABLED=false;
// Explicit protected environment false always wins, including after a future
// source-controlled activation. The dormant source default remains unchanged.
export const homeVisibilityFenceEnabled=env=>env?.STUDIO_HOME_VISIBILITY_FENCE_5098==='false'?false:HOME_VISIBILITY_FENCE_5098_ENABLED||env?.STUDIO_HOME_VISIBILITY_FENCE_5098==='true';
export const HOME_VISIBILITY_RPC='rpc/studio_home_visibility_fence_5098';
export const validHomeVisibilityFence=value=>typeof value==='string'&&HEX.test(value);
export async function readHomeVisibilityFence(env,read){
 if(!homeVisibilityFenceEnabled(env))return null;
 try{
  const token=await read(HOME_VISIBILITY_RPC,{signal:AbortSignal.timeout(1500),headers:{Prefer:'count=none'}});
  return validHomeVisibilityFence(token)?token:null;
 }catch{return null;}
}
export function sealHomeVisibilityFence(before,after,scope,observedAt){
 return validHomeVisibilityFence(before)&&before===after&&typeof scope==='string'&&scope&&Number.isFinite(observedAt)
  ?{schema:2,token:before,scope,observedAt}:null;
}
export async function checkHomeVisibilityFence(proof,scope,observedAt,read,{clock=Date.now}={}){
 const unknown={sourceCurrentness:'unknown',sourceVerifiedAt:null};
 if(proof?.schema!==2||!validHomeVisibilityFence(proof.token)||proof.scope!==scope||proof.observedAt!==observedAt||!Number.isFinite(observedAt)||observedAt>clock())return unknown;
 const checked=clock();
 let token;try{token=await read();}catch{return unknown;}
 if(!validHomeVisibilityFence(token))return unknown;
 if(token!==proof.token)return {sourceCurrentness:'changed_or_unverified',sourceVerifiedAt:null};
 return checked>=observedAt?{sourceCurrentness:'unchanged',sourceVerifiedAt:checked}:unknown;
}
