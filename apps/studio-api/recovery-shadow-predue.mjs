// #4874: observe the existing pre-due structural receipt. No new scan,
// classifier, provider call, or scheduling action. A risk is not authorization.
const MAX_AGE=600000, HOUR=3600000, MAX_ROWS=600;
const record=v=>typeof v==='string'&&/^rec[A-Za-z0-9]{14}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const reason=v=>typeof v==='string'&&/^[a-z][a-z0-9_]{0,63}$/.test(v);
const validReasons=a=>Array.isArray(a)&&a.length<=24&&new Set(a).size===a.length&&a.every(reason);
const fresh=(at,now)=>Number.isSafeInteger(at)&&at>0&&at<=now&&now-at<MAX_AGE;
const dueWindow=(due,at)=>due-at<=2*HOUR?'2h':due-at<=24*HOUR?'24h':'48h';
const coverage='existing_structural_predue_receipt_60m';
export function validPredueObservation(v,profiles,now){
 return v?.coverage===coverage&&fresh(v.observedAt,now)&&Array.isArray(v.rows)&&v.rows.length<=MAX_ROWS
 &&new Set(v.rows.map(r=>r?.id)).size===v.rows.length&&v.rows.every(r=>record(r?.id)&&profiles.includes(r.profileId)
 &&Number.isSafeInteger(r.dueAt)&&r.dueAt>v.observedAt&&r.dueAt<=v.observedAt+HOUR&&validReasons(r.reasons));
}
export function projectPredueObservation(receipt,profileIds,profileMap,now){
 if(!Array.isArray(profileIds)||profileIds.length!==4||new Set(profileIds).size!==4||profileIds.some(p=>!record(p))
 ||!Array.isArray(profileMap)||profileMap.length!==4||new Set(profileMap.map(p=>p.id)).size!==4
 ||new Set(profileMap.map(p=>p.uuid)).size!==4||profileMap.some(p=>!profileIds.includes(p.id)||!uuid(p.uuid)))return null;
 const observedAt=typeof receipt?.checked_at==='string'?Date.parse(receipt.checked_at):NaN;
 if(!fresh(observedAt,now)||receipt.status!=='structural_scan_only'||receipt.publication_authorized!==false
 ||receipt.output_writes!==0||receipt.provider_writes!==0||!Array.isArray(receipt.items)||receipt.items.length>MAX_ROWS
 ||receipt.scanned!==receipt.items.length||receipt.risk_count!==receipt.items.filter(r=>Array.isArray(r?.reasons)&&r.reasons.length>0).length)return null;
 const profiles=new Map(profileMap.map(p=>[p.uuid,p.id])),seen=new Set(),rows=[];
 for(const item of receipt.items){
  const dueAt=typeof item?.due==='string'?Date.parse(item.due):NaN;
  if(!record(item?.id)||seen.has(item.id)||!uuid(item.profile)||!Number.isSafeInteger(item.output)||item.output<=0
   ||!['Facebook','Instagram','YouTube','TikTok'].includes(item.platform)||!Number.isSafeInteger(dueAt)
   ||dueAt<=observedAt||dueAt>observedAt+48*HOUR||item.window!==dueWindow(dueAt,observedAt)
   ||!validReasons(item.reasons))return null;
  seen.add(item.id);
  if(profiles.has(item.profile)&&dueAt<=observedAt+HOUR)
   rows.push({id:item.id,profileId:profiles.get(item.profile),dueAt,reasons:[...item.reasons]});
 }
 const v={coverage,observedAt,rows};
 return validPredueObservation(v,profileIds,now)?v:null;
}
export async function readPredueObservation(bucket,key,profileIds,profileMap,now){
 // The caller passes the existing exported receipt key, not an external key.
 if(!bucket?.get)return null;
 try{
  const object=await bucket.get(key);
  if(!object||typeof object.json!=='function'||(Number.isFinite(object.size)&&object.size>512000))return null;
  return projectPredueObservation(await object.json(),profileIds,profileMap,now);
 }catch{return null;}
}
export function summarizePredueObservation(v,failedRows){
 if(!v)return null;
 const risk=v.rows.filter(r=>r.reasons.length>0),failures=new Set(failedRows.map(r=>r.profileId+':'+r.id));
 const counts=Object.create(null);
 for(const r of risk)for(const reason of r.reasons)counts[reason]=(counts[reason]||0)+1;
 return {coverage:v.coverage,observedAt:v.observedAt,lookaheadMinutes:60,scanned:v.rows.length,
 atRisk:risk.length,failedOverlap:risk.filter(r=>failures.has(r.profileId+':'+r.id)).length,reasons:counts};
}
