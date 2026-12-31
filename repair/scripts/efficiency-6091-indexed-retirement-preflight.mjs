/** #6091 review-only indexed reference receipt contract.
 * Never calls a provider, DB, renderer or issues a release; no authority.
 * A complete evidence set can become eligible for a separate protected
 * transaction. Missing coverage is not an empty index.
 */
import {createHash} from "node:crypto";
export const REQUIRED_SCOPES=Object.freeze(["carousel_slides","content_items","factory_narration_render_4891","idea_batches","idea_candidates","media_assets","platform_output_hold_events","platform_outputs","production_request_outputs","production_requests","rendering_review_attempts","rendering_review_jobs","rendering_review_messages","rendering_review_plans","rendering_review_requirements","rendering_review_sessions","studio_4874_bryant_media_admissions","studio_idea_mode_audit","studio_media_transfer_queue","studio_media_transfer_targets","studio_render_claims_4403","studio_shared_render_qa_4403","studio_story_narration_claims","tiktok_handoff_claims","intake","external_inflight"]);
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{20,200}$/.test(x);
const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
export function validateManifest(m){
 if(m?.schema!==1||m.issue!==6091||m.classification!=="candidate_only"||m.deletionAuthority!==false||m.owner!=="Efficiency Agent"||!Array.isArray(m.groups)||m.groups.length!==7)throw Error("manifest_scope");
 const seen=new Set(),candidates=[];
 for(const g of m.groups){
  if(!Array.isArray(g.ids)||g.ids.length!==g.copies||g.copies<2||g.redundant!==g.copies-1||!positive(g.bytesPerFile)||!digest(g.sha256)||!g.ids.includes(g.survivor))throw Error("invalid_cohort");
  for(const f of g.ids){if(!id(f)||seen.has(f))throw Error("duplicate_or_invalid_identity");seen.add(f);if(f!==g.survivor)candidates.push({id:f,survivor:g.survivor,sha256:g.sha256,bytes:g.bytesPerFile});}
 }
 const bytes=candidates.reduce((n,c)=>n+c.bytes,0);
 if(seen.size!==36||candidates.length!==29||bytes!==12682944716)throw Error("manifest_total");
 const canonical=JSON.stringify(candidates.sort((a,b)=>a.id.localeCompare(b.id)));
 return {digest:createHash("sha256").update(canonical).digest("hex"),groups:7,ids:36,candidates,bytes};
}
export function assessIndexedEvidence(manifest,receipt,now=Date.now()){
 const validated=validateManifest(manifest);
 const result={status:"protected",reason:"coverage_unverified",candidates:29,eligible:0,bytes:0,deletionAuthority:false};
 if(receipt?.schema!==1||receipt.manifestDigest!==validated.digest||receipt.owner!=="Efficiency Agent"||
 !id(receipt.fenceId)||!positive(receipt.fenceEpoch)||receipt.exclusiveFenceVerified!==true||
 receipt.writerFenceVerified!==true||receipt.independentCoverageVerified!==true||
 !positive(receipt.observedAt)||!positive(receipt.expiresAt)||receipt.observedAt>now||
 now-receipt.observedAt>60_000||receipt.expiresAt<=now||
 !Array.isArray(receipt.scopes)||receipt.scopes.length!==REQUIRED_SCOPES.length)return result;
 const scoped=new Set();
 for(const s of receipt.scopes){
  if(!REQUIRED_SCOPES.includes(s?.scope)||scoped.has(s.scope)||s.complete!==true||s.fenceEpoch!==receipt.fenceEpoch||
    s.indexed!==true||!positive(s.generation)||s.writerCoverageVerified!==true)return result;
  scoped.add(s.scope);
 }
 if(!Array.isArray(receipt.files)||receipt.files.length!==29)return {...result,reason:"exact_file_receipts_unverified"};
 const rows=new Map();for(const r of receipt.files){if(!id(r?.id)||rows.has(r.id))return {...result,reason:"exact_file_receipts_unverified"};rows.set(r.id,r);}
 let eligible=0,bytes=0;
 for(const c of validated.candidates){
  const r=rows.get(c.id);
  if(!r||r.survivor!==c.survivor||r.sha256!==c.sha256||r.bytes!==c.bytes||r.fenceEpoch!==receipt.fenceEpoch||
    r.providerIdentityVerified!==true||r.survivorIdentityVerified!==true||r.sameParentVerified!==true||
    !id(r.revision)||!id(r.survivorRevision)||r.original!==false||r.irreplaceable!==false||
    !Array.isArray(r.scopeCounts)||r.scopeCounts.length!==REQUIRED_SCOPES.length)return {...result,reason:"exact_file_receipts_unverified"};
  const counts=new Set();for(const s of r.scopeCounts){
    if(!scoped.has(s?.scope)||counts.has(s.scope)||!Number.isSafeInteger(s.count)||s.count<0)return {...result,reason:"exact_file_receipts_unverified"};
    counts.add(s.scope);
  }
  if(r.scopeCounts.every(s=>s.count===0)&&r.hold===false){eligible++;bytes+=c.bytes;}
 }
 return {...result,status:"indexed_evidence_observed",reason:eligible===29?"all_candidates_zero_verified_references":"some_candidates_protected",eligible,bytes};
}
