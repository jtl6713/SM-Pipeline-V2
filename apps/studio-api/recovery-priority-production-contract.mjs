// Private agent-only Production evaluation contract. Legacy recovery remains
// on its original path; only the already guarded native adapter may report.
// A distinct target configuration must be released AFTER the source release
// is verified. The old target's already-enabled request flag is not a vote
// to transfer ownership; it can only receive a safe denial.
export const PRODUCTION_TRANSFER_PROTOCOL='production-agent-epoch2-v1';
export const productionTransferProtocolAllowed=value=>value===PRODUCTION_TRANSFER_PROTOCOL;
export function unarmedProductionDenial(row){
 return row?.owner==='legacy'&&row.epoch===1?{status:'not_owner',owner:'legacy',epoch:1}:{status:'unavailable'};
}
export const PRODUCTION_AGENT_PROFILE_IDS=Object.freeze(['recT2rbKX3MF7cVFU','recF7UAn0LkMZZrWZ','recpNlNn6U6eq0M9r','recgtK8Z7eNADNtVy'].sort());
export const exactProductionAgentProfiles=ids=>Array.isArray(ids)&&ids.length===4&&[...ids].sort().join(',')===PRODUCTION_AGENT_PROFILE_IDS.join(',');
export function scopedProductionPair(allowed,ideaLinks,parentLinks){
 if(!exactProductionAgentProfiles(allowed)||!Array.isArray(ideaLinks)||ideaLinks.length!==1||
  !Array.isArray(parentLinks)||parentLinks.length!==1||ideaLinks[0]!==parentLinks[0]||!allowed.includes(ideaLinks[0]))return null;
 return ideaLinks[0];
}
export function sanitizeProductionAgentEvaluation(result){
 if(result?.status==='scan_unavailable')return {status:'scan_unavailable'};
 const keys=['scanned','examined','attempted','confirmedPromoted','deferred','scopeWithheld'];
 if(result?.status!=='adapter_evaluated'||!keys.every(k=>Number.isSafeInteger(result[k])&&result[k]>=0)||
  result.scanned>24||result.examined>result.scanned||result.attempted>1||result.attempted>result.examined||
  result.confirmedPromoted>result.attempted||result.deferred>result.examined||result.scopeWithheld>result.examined||
  result.confirmedPromoted+result.deferred+result.scopeWithheld>result.examined||typeof result.healthDeferred!=='boolean')return {status:'unverified'};
 return {status:'adapter_evaluated',...Object.fromEntries(keys.map(k=>[k,result[k]])),healthDeferred:result.healthDeferred};
}
