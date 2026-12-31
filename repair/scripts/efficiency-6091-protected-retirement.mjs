// #6091 protected one-file retirement adapter. No credentials, scheduler,
// live connector, CLI entrypoint, or production activation. Dependencies must
// be bound to the authoritative committed transaction and a conditionally
// fenced provider implementation before deployment.
import {createHash} from "node:crypto";
import {validateManifest,REQUIRED_SCOPES} from "./efficiency-6091-indexed-retirement-preflight.mjs";
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const exact=x=>typeof x==="string"&&x.length>=1&&x.length<=200;
const digest=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const stop=reason=>({status:"blocked",reason,removed:0});
function metadataMatches(m,c,id,revision,parent,trashed){
 return m?.id===id&&String(m.version)===revision&&m.trashed===trashed&&
  m.sha256Checksum===c.sha256&&String(m.size)===String(c.bytes)&&
  /^[a-f0-9]{32}$/.test(m.md5Checksum||"")&&Array.isArray(m.parents)&&
  m.parents.length===1&&m.parents[0]===parent&&typeof m.mimeType==="string"&&
  !m.mimeType.startsWith("application/vnd.google-apps.");
}
function proofMatches(p,c,manifestDigest){
 if(p?.owner!=="Efficiency Agent"||p.manifestDigest!==manifestDigest||p.fileId!==c.id||
 p.survivorId!==c.survivor||p.sha256!==c.sha256||p.sizeBytes!==c.bytes||
 !Number.isSafeInteger(p.fenceEpoch)||p.fenceEpoch<=0||!exact(p.fenceId)||
 !exact(p.providerRevision)||!exact(p.survivorRevision)||!exact(p.parentId)||
 p.writerCoverageVerified!==true||p.disposableVerified!==true||p.hold!==false||
 p.original!==false||p.irreplaceable!==false||p.conditionalProviderVerified!==true||
 !Array.isArray(p.scopes)||p.scopes.length!==REQUIRED_SCOPES.length)return false;
 const scopes=new Set();
 for(const s of p.scopes){
  if(!REQUIRED_SCOPES.includes(s?.scope)||scopes.has(s.scope)||s.count!==0||
   s.coverageComplete!==true||s.fenceEpoch!==p.fenceEpoch)return false;
  scopes.add(s.scope);
 }
 return scopes.size===REQUIRED_SCOPES.length;
}
export async function retireExactCandidate({manifest,fileId,authority,drive}){
 const v=validateManifest(manifest),c=v.candidates.find(x=>x.id===fileId);
 if(!c)return stop("not_manifest_candidate");
 // Only an exact committed claim is read. No list, rescan or polling.
 let p;try{p=await authority.readClaim(fileId,v.digest);}catch{return stop("claim_unavailable");}
 if(!proofMatches(p,c,v.digest))return stop("claim_unverified");
 let candidate,survivor;
 try{candidate=await drive.readExact(c.id);survivor=await drive.readExact(c.survivor);}catch{return stop("provider_metadata_unavailable");}
 if(!metadataMatches(candidate,c,c.id,p.providerRevision,p.parentId,false)||
 !metadataMatches(survivor,c,c.survivor,p.survivorRevision,p.parentId,false)||
 candidate.md5Checksum!==survivor.md5Checksum||candidate.mimeType!==survivor.mimeType||
 candidate.shared!==false||candidate.capabilities?.canTrash!==true||
 !exact(candidate.etag))return stop("provider_identity_changed");
 const intent={fileId:c.id,manifestDigest:v.digest,fenceEpoch:p.fenceEpoch,fenceId:p.fenceId,
  providerRevision:p.providerRevision,survivorRevision:p.survivorRevision,etag:candidate.etag};
 const attemptDigest=digest(intent);
 try{
  // Must return true only for the newly committed SQL intent, not a replay.
  if(await authority.beginIntent({...intent,attemptDigest})!==true)return stop("provider_intent_not_new");
 }catch{return stop("provider_intent_unavailable");}
 // After the durable intent, every uncertain outcome retains the fence.
 let verified=false,survivorVerified=false,catalogVerified=false,reason="provider_result_unverified";
 try{
  const result=await drive.trashIfMatch(c.id,candidate.etag);
  if(result?.id!==c.id||result.trashed!==true)throw Error("provider_response_unverified");
  const actual=await drive.readExact(c.id);
  // Trash itself may advance the provider revision. Check exact identity,
  // parent, bytes, hash and trash state; do not infer a numeric revision.
  verified=exact(String(actual?.version||""))&&metadataMatches(actual,c,c.id,String(actual.version),p.parentId,true)&&actual.md5Checksum===candidate.md5Checksum&&actual.mimeType===candidate.mimeType;
  const keep=await drive.readExact(c.survivor);
  survivorVerified=metadataMatches(keep,c,c.survivor,p.survivorRevision,p.parentId,false)&&keep.md5Checksum===survivor.md5Checksum&&keep.mimeType===survivor.mimeType;
  if(!verified||!survivorVerified)throw Error("provider_readback_unverified");
  // Reconciler must use exact claim, preserve historical audit and return
  // true only for independently verified canonical CAS/tombstone outcome.
  catalogVerified=await authority.reconcileCatalog({...intent,attemptDigest})===true;
  reason=catalogVerified?"complete":"catalog_reconciliation_unverified";
 }catch{reason="ambiguous_provider_or_catalog_outcome";}
 const receipt={...intent,attemptDigest,providerTrashed:verified,survivorVerified,catalogVerified};
 try{
  const recorded=await authority.recordResult({...receipt,receiptDigest:digest(receipt)});
  if(recorded==="completed"&&verified&&survivorVerified&&catalogVerified)
   return {status:"completed",removed:1,bytes:c.bytes};
 }catch{reason="receipt_unavailable";}
 return {status:"ambiguous",reason,removed:0,requiresIndependentReconciliation:true};
}
