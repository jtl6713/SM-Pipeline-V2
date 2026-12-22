// #5098 scoped witness prototype. Both source-controlled stages are OFF.
// A protected release guard must be added before either can be enabled.
import {validHomeVisibilityFence,sealHomeVisibilityFence} from './home-visibility-fence-5098.mjs';
export const HOME_SCOPED_REVISION_CAPTURE_5098_ENABLED=false;
export const HOME_SCOPED_REVISION_CERTIFY_5098_ENABLED=false;
export const HOME_SCOPED_REVISION_RPC='rpc/studio_home_scoped_revision_5098';
export function homeScopedRevisionMode(env){
 if(env?.STUDIO_HOME_VISIBILITY_FENCE_5098==='false'||env?.STUDIO_HOME_SCOPED_REVISION_5098==='false'||!HOME_SCOPED_REVISION_CAPTURE_5098_ENABLED)return 'off';
 return HOME_SCOPED_REVISION_CERTIFY_5098_ENABLED?'certify':'capture';
}
export function scopedRevisionEpoch(token){return validHomeVisibilityFence(token)?token.slice(0,32):null;}
export function scopedRevisionProfileIds(profiles){
 if(!Array.isArray(profiles)||profiles.length<1||profiles.length>20||profiles.some(p=>!/^rec[A-Za-z0-9]{14}$/.test(p?.id))||new Set(profiles.map(p=>p.id)).size!==profiles.length)return null;
 return profiles.map(p=>p.id).sort();
}
export async function readHomeScopedRevision(env,profiles,read){
 if(homeScopedRevisionMode(env)==='off')return null;
 const ids=scopedRevisionProfileIds(profiles);
 if(!ids)return null;
 try{
  const token=await read(HOME_SCOPED_REVISION_RPC+'?profile_ids='+encodeURIComponent('{'+ids.join(',')+'}'),{signal:AbortSignal.timeout(1500),headers:{Prefer:'count=none'}});
  return validHomeVisibilityFence(token)?token:null;
 }catch{return null;}
}
export function sealHomeScopedRevision(before,after,scope,observedAt){
 const proof=sealHomeVisibilityFence(before,after,scope,observedAt);
 return proof?{...proof,schema:3}:null;
}
