// Private read-only evidence of the EXISTING #4632 intake pressure query;
// separate from physical active Home outputs; no additional DB query or owner.
const KEY='studio/state/recovery-4874/committed-family-pressure.json';
const MAX_AGE=600000,MAX_ROWS=64;
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const record=v=>typeof v==='string'&&/^rec[A-Za-z0-9]{14}$/.test(v);
function valid(r,now){
 return r?.schema===1&&Number.isSafeInteger(r.observedAt)&&r.observedAt>0&&r.observedAt<=now&&typeof r.complete==='boolean'&&Array.isArray(r.families)&&r.families.length<=MAX_ROWS&&new Set(r.families.map(f=>f.requestId)).size===r.families.length&&r.families.every(f=>uuid(f.requestId)&&uuid(f.profileUuid)&&Number.isSafeInteger(f.reservedDestinations)&&f.reservedDestinations>0&&f.reservedDestinations<=500&&typeof f.verifiedPlan==='boolean');
}
export async function recordCommittedFamilyObservation(bucket,receipt,now=Date.now()){
 if(!bucket?.get||!bucket?.put||!valid(receipt,now))return false;
 const prior=await bucket.get(KEY);
 if(prior){const r=await prior.json();if(!Number.isSafeInteger(r?.observedAt)||r.observedAt>=receipt.observedAt||!prior.etag)return false;}
 return Boolean(await bucket.put(KEY,JSON.stringify(receipt),{httpMetadata:{contentType:'application/json',cacheControl:'private,no-store'},onlyIf:prior?{etagMatches:prior.etag}:{etagDoesNotMatch:'*'}}));
}
export async function readCommittedFamilyObservation(bucket,profileIds,profileMap,now=Date.now()){
 if(!Array.isArray(profileIds)||profileIds.length!==4||new Set(profileIds).size!==4||profileIds.some(p=>!record(p))||
    !Array.isArray(profileMap)||profileMap.length!==4||new Set(profileMap.map(p=>p.id)).size!==4||new Set(profileMap.map(p=>p.uuid)).size!==4||profileMap.some(p=>!profileIds.includes(p.id)||!uuid(p.uuid))||!bucket?.get)return null;
 const value=await bucket.get(KEY);if(!value)return null;
 const r=await value.json();if(!valid(r,now)||now-r.observedAt>=MAX_AGE)return null;
 const byUuid=new Map(profileMap.map(p=>[p.uuid,p.id]));
 const rows=r.families.filter(f=>byUuid.has(f.profileUuid)).map(f=>({requestId:f.requestId,profileId:byUuid.get(f.profileUuid),reservedDestinations:f.reservedDestinations,verifiedPlan:f.verifiedPlan}));
 return {coverage:'submitted_unpromoted_pressure_inventory',observedAt:r.observedAt,complete:r.complete,rows};
}
