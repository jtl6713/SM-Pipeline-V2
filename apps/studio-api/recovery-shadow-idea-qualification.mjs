import {IDEA_QUALIFICATION_OUTCOMES,validIdeaQualificationRow} from './recovery-shadow-priority-contract.mjs';
// Private partial evidence from already-executed legacy qualification, not a
// new asset/catalog scanner, approval, durable request or actionable count.
const ROOT='studio/state/recovery-4874/idea-route-qualification-',CAP=64,MAX_AGE=600000;
const key=route=>ROOT+route+'.json';
const unique=rows=>new Set(rows.map(r=>r.ideaId)).size===rows.length;
const fresh=(r,now)=>validIdeaQualificationRow(r,now)&&now-r.observedAt<MAX_AGE;
function validEnvelope(v,route,now){
 return v?.schema===1&&v.route===route&&Array.isArray(v.rows)&&v.rows.length<=CAP&&unique(v.rows)&&v.rows.every(r=>r.route===route&&validIdeaQualificationRow(r,now));
}
export async function recordIdeaQualificationObservations(bucket,route,observations,now=Date.now()){
 if(!Object.hasOwn(IDEA_QUALIFICATION_OUTCOMES,route)||!bucket?.get||!bucket?.put||!Array.isArray(observations))return false;
 const offered=observations.slice(0,CAP).map(r=>({...r,route,outcome:r.outcome==='ready'?'catalog_route_qualified':r.outcome})).filter(r=>fresh(r,now));
 if(!offered.length)return false;
 for(let attempt=0;attempt<3;attempt++){
  const prior=await bucket.get(key(route)),v=prior?await prior.json():null;
  if(prior&&(!prior.etag||!validEnvelope(v,route,now)))return false;
  const map=new Map((v?.rows||[]).filter(r=>fresh(r,now)).map(r=>[r.ideaId,r]));
  for(const {ideaId,profileId,revision,observedAt,outcome} of offered){
   if((map.get(ideaId)?.observedAt??-1)>=observedAt)continue;
   map.set(ideaId,{ideaId,profileId,revision,observedAt,outcome,route});
  }
  const rows=[...map.values()].sort((a,b)=>b.observedAt-a.observedAt||a.ideaId.localeCompare(b.ideaId)).slice(0,CAP);
  if(await bucket.put(key(route),JSON.stringify({schema:1,route,rows}),{httpMetadata:{contentType:'application/json',cacheControl:'private,no-store'},onlyIf:prior?{etagMatches:prior.etag}:{etagDoesNotMatch:'*'}}))return true;
 }
 return false;
}
export async function readIdeaQualificationObservations(bucket,members,revisions,now=Date.now()){
 if(!bucket?.get||!Array.isArray(members)||!revisions||typeof revisions!=='object')return null;
 const byId=new Map(members.map(r=>[r.id,r.profileId]));
 const observedRoutes=[],rows=[];
 for(const route of Object.keys(IDEA_QUALIFICATION_OUTCOMES)){
   const value=await bucket.get(key(route));if(!value)continue;
   const r=await value.json();if(!validEnvelope(r,route,now))continue;
   const recent=r.rows.filter(x=>fresh(x,now));
   if(!recent.length)continue;
   observedRoutes.push(route);
   for(const x of recent)if(byId.get(x.ideaId)===x.profileId&&revisions[x.ideaId]===x.revision)rows.push(x);
 }
 return observedRoutes.length?{coverage:'observed_existing_route_qualification_partial',observedRoutes,rows}:null;
}
