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
// Persist only fixed classifications alongside the same immutable private head.
// No additional read, token, timestamp, identifier or error text is emitted.
export function classifyHomeVisibilityBuild({enabled,sourceComplete,before,after,proof}){
 if(enabled!==true)return null;
 return {
  sourceComplete:sourceComplete===true,
  before:validHomeVisibilityFence(before)?'valid':'unavailable',
  after:!validHomeVisibilityFence(before)?'not_attempted':validHomeVisibilityFence(after)?'valid':'unavailable',
  snapshot:validHomeVisibilityFence(before)&&validHomeVisibilityFence(after)?(before===after?'same':'different'):'not_comparable',
  seal:sourceComplete!==true?'source_incomplete':!validHomeVisibilityFence(before)?'before_unavailable':!validHomeVisibilityFence(after)?'after_unavailable':before!==after?'snapshot_changed_during_build':proof?'sealed':'invalid_seal',
 };
}
function sanitizeBuildDiagnostic(value){
 if(!value||typeof value.sourceComplete!=='boolean'||!['valid','unavailable'].includes(value.before)||!['valid','unavailable','not_attempted'].includes(value.after)||!['same','different','not_comparable'].includes(value.snapshot)||!['source_incomplete','before_unavailable','after_unavailable','snapshot_changed_during_build','sealed','invalid_seal'].includes(value.seal))return null;
 return {sourceComplete:value.sourceComplete,before:value.before,after:value.after,snapshot:value.snapshot,seal:value.seal};
}
async function checkHomeVisibilityFenceDetailed(proof,scope,observedAt,read,{clock=Date.now,proofSchema=2}={}){
 const unknown=reason=>({sourceCurrentness:'unknown',sourceVerifiedAt:null,reason});
 if(!proof)return unknown('sealed_proof_missing');
 if(![2,3].includes(proofSchema)||proof.schema!==proofSchema||!validHomeVisibilityFence(proof.token)||proof.scope!==scope||proof.observedAt!==observedAt||!Number.isFinite(observedAt)||observedAt>clock())return unknown('sealed_proof_invalid');
 const checked=clock();
 let token;try{token=await read();}catch{return unknown('check_unavailable');}
 if(!validHomeVisibilityFence(token))return unknown('check_unavailable');
 if(token!==proof.token)return {sourceCurrentness:'changed_or_unverified',sourceVerifiedAt:null,reason:'snapshot_changed_since_build'};
 return checked>=observedAt?{sourceCurrentness:'unchanged',sourceVerifiedAt:checked}:unknown('check_clock_invalid');
}
export async function checkHomeVisibilityFence(proof,scope,observedAt,read,options={}){
 // The normal Home response contract is unchanged; detailed evidence is admin-only.
 const {sourceCurrentness,sourceVerifiedAt}=await checkHomeVisibilityFenceDetailed(proof,scope,observedAt,read,options);
 return {sourceCurrentness,sourceVerifiedAt};
}

// Protected canary: inspect only the existing authorized immutable Home head.
// No inventory read, renewal, fallback, polling, or refresh admission. A missing
// or stale head is a valid failure, not an instruction to build a new one.
export async function readExistingHomeVisibilityReceipt({profiles,readHead,readFence,clock=Date.now,freshMs,enabled,proofSchema=2}){
 const receipt=(status,body)=>({status,body:{proofOnly:true,refreshRequested:false,...body}});
 const unknown={sourceCurrentness:'unknown',sourceVerifiedAt:null};
 if(enabled!==true)return receipt(503,{ok:false,...unknown,reason:'witness_disabled'});
 if(!Array.isArray(profiles)||!profiles.length||profiles.length>20||profiles.some(p=>!/^rec[A-Za-z0-9]{14}$/.test(p?.id))||new Set(profiles.map(p=>p.id)).size!==profiles.length)
  return receipt(403,{ok:false,...unknown,reason:'invalid_authorized_scope'});
 const scope=profiles.map(p=>p.id).sort().join(','),now=clock();
 let head;try{head=await readHead(now)}catch{return receipt(503,{ok:false,...unknown,reason:'head_unavailable'});}
 if(!Number.isFinite(freshMs)||freshMs<=0||!head||!Number.isFinite(head.observedAt)||head.observedAt>now||now-head.observedAt>=freshMs)
  return receipt(409,{ok:false,...unknown,reason:'fresh_existing_generation_unavailable'});
 const data=head.aggregate;
 const sameProfiles=Array.isArray(data?.profiles)&&JSON.stringify([...profiles].sort((a,b)=>a.id.localeCompare(b.id)))===JSON.stringify([...data.profiles].sort((a,b)=>a.id.localeCompare(b.id)));
 if(head.scope!==scope||!sameProfiles||!/^\d{13}-[0-9a-f-]{36}$/i.test(head.base)||typeof data?.generation!=='string'||!data.generation||data.generation.split('.')[0]!==head.base)
  return receipt(409,{ok:false,...unknown,reason:'generation_scope_mismatch'});
 const evidence=await checkHomeVisibilityFenceDetailed(head.visibilityFence,scope,head.observedAt,readFence,{clock,proofSchema});
 const ok=evidence.sourceCurrentness==='unchanged'&&Number.isFinite(evidence.sourceVerifiedAt);
 return receipt(ok?200:409,{ok,...evidence,source:'supabase',generation:head.base,observedAt:head.observedAt,authorizedProfileCount:profiles.length,scopeMatched:true,...(!ok?{buildDiagnostic:sanitizeBuildDiagnostic(head.visibilityFenceDiagnostic)}:{})});
}

// Compact exact projection for the protected proof-only actor scope. The
// ordinary Home route's broad profile settings read is not needed here.
export const HOME_PROOF_PROFILE_PATH='content_profiles?active=eq.true&select=airtable_record_id,profile_name,brand_name,market_name,active,org:platform_setup->Organization,brand:platform_setup->Brand,profile_name_fallback:platform_setup->Profile_Name,brand_name_fallback:platform_setup->Brand_Name,market_name_fallback:platform_setup->Market_Name,profile_key:platform_setup->Profile_Key,timezone:platform_setup->Timezone,state_region:platform_setup->State_Region&limit=21';
export async function readHomeProofProfiles({authorization,read,membershipAllowsBrand,mapProfile}){
 if(authorization?.authorized!==true||!authorization?.organization?.record_id)return null;
 const rows=await read(HOME_PROOF_PROFILE_PATH,{signal:AbortSignal.timeout(1500),headers:{Prefer:'count=none'}});
 const keys=['airtable_record_id','profile_name','brand_name','market_name','active','org','brand','profile_name_fallback','brand_name_fallback','market_name_fallback','profile_key','timezone','state_region'];
 if(!Array.isArray(rows)||!rows.length||rows.length>=21||new TextEncoder().encode(JSON.stringify(rows)).byteLength>16384||rows.some(r=>!r||!keys.every(k=>Object.hasOwn(r,k))||!/^rec[A-Za-z0-9]{14}$/.test(r.airtable_record_id)||r.active!==true||!(r.org===null||Array.isArray(r.org))||!(r.brand===null||Array.isArray(r.brand)))||new Set(rows.map(r=>r.airtable_record_id)).size!==rows.length)return null;
 // Reuse the ordinary profile mapper and exactly its org/brand policy.
 return rows.filter(r=>{
  const orgs=Array.isArray(r.org)?r.org:[],brands=Array.isArray(r.brand)?r.brand:[];
  return (!orgs.length||orgs.includes(authorization.organization.record_id))&&membershipAllowsBrand(authorization,brands);
 }).map(r=>{
  const fields={Active:true,Organization:Array.isArray(r.org)?r.org:[],Brand:Array.isArray(r.brand)?r.brand:[],
    Profile_Name:r.profile_name||r.profile_name_fallback||'',Brand_Name:r.brand_name||r.brand_name_fallback||'',Market_Name:r.market_name||r.market_name_fallback||'',
    Profile_Key:r.profile_key||'',Timezone:r.timezone||'',State_Region:r.state_region||''};
  const m=mapProfile({id:r.airtable_record_id,fields});
  return {id:m.id,name:m.city_label||m.name,theme:m.theme,timezone:m.timezone};
 });
}
