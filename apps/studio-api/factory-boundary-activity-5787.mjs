/** #5787: independently re-read complete saved plan, recorded after the
 * existing ready-production owner has durably finished the exact claim.
 * This is not creative QA, actual browser visibility or publishing proof. */
import {readyJobAccountability} from "./idea-production-handoff-sla.mjs";
export const FACTORY_ACTIVITY_KEY="studio/recovery/factory-boundary-activity-5787.v1.json";
const LIMIT=32,REC=/^rec[A-Za-z0-9]{14}$/;
const time=(v,now)=>Number.isSafeInteger(v)&&v>0&&v<=now;
const validProof=(p,now)=>REC.test(p?.requestId||"")&&REC.test(p?.ideaId||"")&&REC.test(p?.profileId||"")&&
 time(p.verifiedAt,now)&&Array.isArray(p.outputIds)&&p.outputIds.length>0&&p.outputIds.length<=20&&
 p.outputIds.every(id=>REC.test(id))&&new Set(p.outputIds).size===p.outputIds.length;
const valid=(state,now)=>state?.schema===1&&Array.isArray(state.proofs)&&state.proofs.length<=LIMIT&&
 state.proofs.every(p=>validProof(p,now))&&new Set(state.proofs.map(p=>p.requestId)).size===state.proofs.length;
export async function readFactoryBoundaryActivity(bucket,now=Date.now()) {
 if(!bucket?.get)return null;
 const object=await bucket.get(FACTORY_ACTIVITY_KEY);
 if(!object)return null;
 if(!object.etag||(object.size!=null&&object.size>40*1024))throw Error("invalid_factory_boundary_activity_object");
 const state=await object.json();
 if(!valid(state,now))throw Error("invalid_factory_boundary_activity_state");
 return {state,etag:object.etag};
}
export async function recordFactoryBoundaryActivity(bucket,job,now=Date.now()) {
 if(!bucket?.get||!bucket?.put)return "unavailable";
 const proof=readyJobAccountability(job,now);
 if(proof.status!=="verified_factory_boundary")return "unverified";
 const entry={requestId:job.production_request_id,ideaId:job.idea_id,profileId:job.profile_id,
  verifiedAt:Date.parse(proof.verified_at),outputIds:[...proof.output_ids].sort()};
 if(!validProof(entry,now))return "unverified";
 for(let attempt=0;attempt<2;attempt++){
  const current=await readFactoryBoundaryActivity(bucket,now);
  const previous=current?.state.proofs??[];
  const prior=previous.find(p=>p.requestId===entry.requestId);
  if(prior&&(prior.ideaId!==entry.ideaId||prior.profileId!==entry.profileId))return "identity_conflict";
  if(prior&&prior.verifiedAt>=entry.verifiedAt)return "already_recorded";
  const proofs=[entry,...previous.filter(p=>p.requestId!==entry.requestId)]
   .sort((a,b)=>b.verifiedAt-a.verifiedAt||a.requestId.localeCompare(b.requestId)).slice(0,LIMIT);
  const written=await bucket.put(FACTORY_ACTIVITY_KEY,JSON.stringify({schema:1,proofs}),{onlyIf:current?.etag?
   {etagMatches:current.etag}:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/json",cacheControl:"no-store"}});
  if(written)return "recorded";
 }
 return "contended";
}
export function summarizeFactoryBoundaryActivity(state,qualityState,now=Date.now()){
 if(!valid(state,now))return null;
 const proofs=state.proofs;
 const byRequest=new Map(proofs.map(p=>[p.requestId,p]));
 // Explicitly not a QA clearance: a saved-plan boundary readback after the
 // latest observed issue provides useful cross-lane evidence, but no license
 // to erase technical/media/provider exceptions or human approval requirements.
 const matched=new Set((Array.isArray(qualityState?.cases)?qualityState.cases:[]).filter(c=>{
   const blocking=Number.isSafeInteger(c.lastBlockingAt)&&c.lastBlockingAt>=c.firstSeen&&c.lastBlockingAt<=c.lastSeen?
    c.lastBlockingAt:c.lastSeen;
   // Legacy cases without a proven blocking clock remain conservative.
   // This is a partial independent boundary corroboration, never a creative
   // or publishing clearance, even when a later scan reports past Factory.
   return time(blocking,now)&&byRequest.get(c.requestId)?.verifiedAt>=blocking;
 }).map(c=>c.requestId));
 // Correlate actual independent render-byte proof of the same exact current
 // output/job from the latest Quality sample, not just matching request IDs.
 // Both proofs are observations; creative QA and independent Factory runtime
 // must still be proven before retiring any durable Quality case.
 const matches=Array.isArray(qualityState?.lastScan?.technicalMatches)?qualityState.lastScan.technicalMatches:[];
 const exactTechnical=new Set();
 for(const m of matches){
   const p=byRequest.get(m.requestId);
   if(p&&p.outputIds.includes(m.recordId)&&time(m.verifiedAt,now)&&p.verifiedAt>=m.verifiedAt)
     exactTechnical.add(m.recordId);
 }
 return {source:"complete_saved_plan_readback",technicalAndSavedPlanOutputIds:exactTechnical.size,latestVerifiedAt:proofs.length?Math.max(...proofs.map(p=>p.verifiedAt)):null,
   distinctRequests:proofs.length,uniqueOutputIds:new Set(proofs.flatMap(p=>p.outputIds)).size,
   observedQualityRequestsWithLaterBoundaryReadback:matched.size,historyLimit:LIMIT,creativeQaVerified:false,independentFactoryRuntimeVerified:false};
}

