/** #5787. Positive evidence from a naturally requested, authorized Factory
 * Desk response only. No DB reads, no rendering, no approval or publication.
 * This is actual server card membership, not independent media/rights QA,
 * browser paint confirmation, or proof that an absent card is missing. */
import {isFactoryUnreviewedStatus} from "./review-package-readiness.mjs";
export const FACTORY_PROJECTION_KEY="studio/recovery/factory-projection-5787.v1.json";
const CAP=64,REC=/^rec[A-Za-z0-9]{14}$/;
const validTime=(v,now)=>Number.isSafeInteger(v)&&v>0&&v<=now;
const validNumber=v=>Number.isSafeInteger(v)&&v>0;
const unapproved=x=>x?.kind==="output"&&x.output_status==="Ready for Review"&&
 isFactoryUnreviewedStatus(x.review_status)&&x.publish_status==="Not Ready"&&
 ["Rendered","Native Photo Route"].includes(x.render_status)&&x.review_package_ready===true&&
 x.review_package_readiness==="READY"&&x.do_not_publish===false&&!x.review_hold_active&&!x.safety_hold_active&&
 !x.creative_qa_hold&&!x.meta_repair_required&&!x.protected_media_rework&&!x.candidate_gallery_review&&
 !x.scheduled_post_date&&!x.studio_scheduled_at&&!x.youtube_scheduled_publish_at&&!x.published_at&&!x.platform_post_url;
export function buildFactoryProjectionObservation(rows,cards,now=Date.now()){
 if(!Array.isArray(rows)||!Array.isArray(cards)||!validTime(now,now))return null;
 const owners=new Map(),duplicate=new Set();
 for(const row of rows){
  if(!REC.test(row?.id||""))continue;
  if(owners.has(row.id))duplicate.add(row.id);
  owners.set(row.id,row);
 }
 const matches=new Map(),seenCards=new Set();
 for(const card of cards){
  if(!REC.test(card?.id||""))continue;
  if(seenCards.has(card.id)){matches.delete(card.id);continue;}
  seenCards.add(card.id);
  const row=owners.get(card.id);
  if(duplicate.has(card.id)||!unapproved(row)||!unapproved(card)||card.lane!=="needs_eyes"||
     !REC.test(row.production_request_id||"")||row.production_request_id!==card.production_request_id||
     !validNumber(Number(row.output_id))||Number(row.output_id)!==Number(card.output_id)||
     row.updated_at!==card.updated_at||!validTime(Date.parse(row.updated_at),now))continue;
  matches.set(card.id,{recordId:card.id,requestId:row.production_request_id,outputNumber:Number(row.output_id),rowUpdatedAt:Date.parse(row.updated_at)});
 }
 const sorted=[...matches.values()].sort((a,b)=>b.outputNumber-a.outputNumber||a.recordId.localeCompare(b.recordId));
 // Deliberately bounded positive membership. Old, out-of-sample or changed
 // outputs are unknown; counts never claim global inventory clearance.
 return {schema:1,source:"authenticated_factory_desk_needs_eyes",observedAt:now,
  positiveCount:sorted.length,sample:sorted.slice(0,CAP),coverageLimited:sorted.length>CAP};
}
export async function recordFactoryProjectionObservation(bucket,rows,cards,now=Date.now()){
 if(!bucket?.get||!bucket?.put)return "unavailable";
 const observation=buildFactoryProjectionObservation(rows,cards,now);
 if(!observation)return "unverified";
 // At most one fixed-key read and one conditional put per demand-driven GET.
 // Within a minute preserve the last successful observation: do not add new
 // polls, queue refreshes or waiting/retries, even on R2 contention.
 const previous=await bucket.get(FACTORY_PROJECTION_KEY);
 if(previous){
  if(!previous.etag||(previous.size!=null&&previous.size>24576))return "unverified";
  const p=await previous.json();
  if(p?.schema!==1||p.source!==observation.source||!validTime(p.observedAt,now))return "unverified";
  if(now-p.observedAt<60_000)return "recent_observation";
 }
 const written=await bucket.put(FACTORY_PROJECTION_KEY,JSON.stringify(observation),{
  onlyIf:previous?{etagMatches:previous.etag}:{etagDoesNotMatch:"*"},
  httpMetadata:{contentType:"application/json",cacheControl:"no-store"}});
 return written?"recorded":"contended";
}
