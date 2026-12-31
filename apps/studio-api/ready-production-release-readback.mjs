// Private, fixed-scope release evidence. No HTTP identity or Supabase authority is
// passed into this read-only operation. Reuse the normal admin queue projection.
import {getStudioReadyProductionDiagnostic} from './worker-functions-04.mjs';

const GROUPS=Object.freeze({
 armed_cohort:Object.freeze(["recV1GIQuGdS8ou8A","recJ1YcjutbVYgbrZ","recqReNgdxyOjEYVH","reczwi0lTvkBKebjZ","rectaT5EarJm5Hf26","rec7Xt7VsMcJA6IGh","reccGhTShDzQuVDTn","recpnpaMnBxoDEwaB","recgEiH7XA1cRj1im"]),
 baseline:Object.freeze(['recnviDYIh1G5o4ba','rec4k3Jevbal4GphK','recDRsvCYnlpGNPZc','recjeoGFgKv5GnUrQ']),
 multi_profile:Object.freeze(['rec0vF6sXMezZIhWQ','rec7YWfCWZEMA7sCd','recI69eD9p2wFhOLx','recjeoGFgKv5GnUrQ','recOBKABTNVnxFiny']),
 ordinary:Object.freeze(['recmdxF6NAnq3sZ5v','rec8NSGmpRxgTJxg3']),
 canaries:Object.freeze(['recS9GV9ms75ehocg','recdb3da763e9edfe','reca2c91fafafdd4d','recqL0Jr2NpVAGMCL','recInsSQeg8uYfbb9','reclVjWmg8dEgeIl0']),
});
export async function readReadyProductionReleaseEvidence(bucket,group){
 if(typeof group!=='string'||!Object.hasOwn(GROUPS,group))throw Error('ready_release_scope_invalid');
 const ids=GROUPS[group];
 const url=new URL('https://studio.chicagoshining.com/api/admin/ready-production-diagnostic');
 url.searchParams.set('ideas',ids.join(','));
 // Do not pass the production env (database credentials/config or other
 // bindings). The same R2 data projection remains the release authority.
 const response=await getStudioReadyProductionDiagnostic(new Request(url),{STUDIO_MEDIA:bucket},url);
 const data=await response.json();
 if(response.status!==200||data.ok!==true||data.read_only!==true||data.source!=='worker_r2_binding'||
    !Array.isArray(data.jobs)||data.jobs.length!==ids.length||
    data.jobs.some((row,i)=>row.idea_id!==ids[i]||typeof row.found!=='boolean'||row.read_error)||
    data.heartbeat?.read_error)throw Error('ready_release_evidence_unavailable');
 return {...data,release_group:group};
}
