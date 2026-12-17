// #4632 soft intake pressure. This is an observation/deferral policy, not a
// second producer or a permission to change an output or release a hold.
const integer=(value,fallback)=>{const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=500?n:fallback;};
export function productionPressureConfig(env={}){
  const raw=String(env.STUDIO_4632_BACKPRESSURE_MODE||"enforce").toLowerCase();
  return {mode:["off","observe","enforce"].includes(raw)?raw:"enforce",
    globalLimit:integer(env.STUDIO_4632_GLOBAL_UNFINISHED_LIMIT,20),
    profileLimit:integer(env.STUDIO_4632_PROFILE_UNFINISHED_LIMIT,10),
    // An ordinary automatic family can fan out to six platform outputs.
    // Budget for it before admitting, not after the queue has grown.
    admissionReserve:6};
}
export function evaluateProductionPressure(rows,profileId,config){
  if(!Array.isArray(rows)||!profileId||rows.some(r=>!r?.content_profile_id))
    return {known:false,reason:"production_inventory_unavailable",defer:config.mode==="enforce"};
  const global=rows.length;
  const profile=rows.filter(r=>r.content_profile_id===profileId).length;
  const reserve=config.admissionReserve??6;
  const reason=global+reserve>config.globalLimit?"global_production_pressure":
    profile+reserve>config.profileLimit?"profile_production_pressure":null;
  return {known:true,global,profile,admissionReserve:reserve,projectedGlobal:global+reserve,projectedProfile:profile+reserve,reason,defer:config.mode==="enforce"&&Boolean(reason)};
}
// Ordinary scheduled drafts have not crossed the promotion boundary.
// A submitted request, owner workflow or active producer is already admitted.
export function ordinaryDraftPressureCandidate({scheduled,status,mode,source,notes,promoted,producerStep,ownerAccepted}={}){
  return scheduled===true&&["Draft","Ready"].includes(status)&&mode==="automatic"&&source==="idea"
    &&String(notes||"").trim()==="origin=autonomous"&&!promoted&&!producerStep&&!ownerAccepted;
}
// A Ready plan and the canonical PRO rows must agree on every enabled
// destination before replacing the conservative per-family reservation.
// Disabled rows are not commitments. Missing, ambiguous, partial or already
// linked plans retain at least the original full-family reserve.
function committedReservation(row,reserve){
  const plans=row?.output_plan?.items;
  const rows=row?.production_request_outputs;
  const enabled=Array.isArray(rows)?rows.filter(r=>r?.enabled===true):[];
  const fallback=Math.max(reserve,Array.isArray(plans)?plans.length:0,enabled.length);
  if(row?.output_plan_status!=="Ready"||!Array.isArray(plans)||!plans.length||
    !Array.isArray(rows)||!rows.length||
    rows.some(r=>!r?.id||typeof r.enabled!=="boolean"||!r.platform||!r.output_type)||
    new Set(rows.map(r=>r.id)).size!==rows.length||
    enabled.some(r=>r.platform_output_id!==null))return {count:fallback,verified:false};
  const key=r=>typeof r?.platform==="string"&&r.platform.trim()&&typeof r?.output_type==="string"&&r.output_type.trim()
    ?JSON.stringify([r.platform,r.output_type]):null;
  const expected=plans.map(key),actual=enabled.map(key);
  if(expected.some(k=>!k)||actual.some(k=>!k)||expected.length!==actual.length||
    new Set(expected).size!==expected.length||new Set(actual).size!==actual.length||
    !expected.every(k=>actual.includes(k)))return {count:fallback,verified:false};
  return {count:actual.length,verified:true};
}
// A private observation of the exact same pending rows used by the existing
// intake pressure decision. No new query, no proof of physical materialization,
// no change to admission, and no false complete count if the bound was hit.
export function committedPressureObservation(pending,config,observedAt=Date.now()){
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 const limit=config.globalLimit+1,cap=64;
 if(!Number.isSafeInteger(observedAt)||!Array.isArray(pending)||pending.length>limit||
    pending.some(r=>!uuid(r?.id)||!uuid(r.idea_candidates?.content_profile_id))||new Set(pending.map(r=>r.id)).size!==pending.length)return null;
 const families=pending.slice(0,cap).map(row=>{
   const r=committedReservation(row,config.admissionReserve);
   return {requestId:row.id,profileUuid:row.idea_candidates.content_profile_id,reservedDestinations:r.count,verifiedPlan:r.verified};
 });
 if(families.some(f=>!Number.isSafeInteger(f.reservedDestinations)||f.reservedDestinations<1||f.reservedDestinations>500))return null;
 return {schema:1,observedAt,complete:pending.length<limit&&pending.length<=cap,families};
}
export function evaluateCommittedPressure(pressure,pending,config,profileId=null){
  if(!Array.isArray(pending)||pending.some(r=>!r?.id)||new Set(pending.map(r=>r.id)).size!==pending.length)
    return {...pressure,known:false,reason:"production_inventory_unavailable",defer:config.mode==="enforce"};
  const reservations=pending.map(r=>({...committedReservation(r,config.admissionReserve),
    profile:r.idea_candidates?.content_profile_id}));
  const committedBudget=reservations.reduce((n,r)=>n+r.count,0);
  const committedProfileBudget=reservations.reduce((n,r)=>n+(profileId&&r.profile===profileId?r.count:0),0);
  // Add reservations to physical inventory conservatively; an orphaned
  // physical output may overlap a pending family, but never underbudget it.
  // This is still a soft intake gate, not a producer or promotion permission.
  const effectiveGlobal=pressure.global+committedBudget;
  const effectiveProfile=pressure.profile+committedProfileBudget;
  const reason=pressure.reason||(effectiveGlobal+config.admissionReserve>config.globalLimit?"committed_production_pressure":
    effectiveProfile+config.admissionReserve>config.profileLimit?"committed_profile_production_pressure":null);
  return {...pressure,unlinkedSubmittedFamilies:pending.length,committedBudget,committedProfileBudget,
    verifiedCommittedFamilies:reservations.filter(r=>r.verified).length,effectiveGlobal,effectiveProfile,reason,defer:config.mode==="enforce"&&Boolean(reason)};
}
export async function readProductionPressure(env,profileRecordId,read,{observePending}={}){
  const config=productionPressureConfig(env);
  if(config.mode==="off")return {mode:config.mode,known:false,defer:false,reason:null};
  try{
    if(!/^rec[A-Za-z0-9]+$/.test(String(profileRecordId||"")))throw Error("profile identity unavailable");
    const profiles=await read("content_profiles?airtable_record_id=eq."+encodeURIComponent(profileRecordId)+"&select=id&limit=2");
    if(!Array.isArray(profiles)||profiles.length!==1||!profiles[0]?.id)throw Error("profile identity unavailable");
    // Bound the query: one over the global threshold proves pressure even if
    // more rows exist. Below it, the per-profile count is complete. Do not
    // count held, review-approved, published or test outputs as active work.
    // Failed/blocked/error rows remain unfinished and consume recovery capacity.
    const rows=await read("platform_outputs?select=content_profile_id"
      +"&test_run_id=is.null&do_not_publish=is.false&published_at=is.null&platform_post_url=is.null"
      +"&and=(or(review_status.is.null,review_status.in.(Review%20Sent,Pending,Pending%20Review)),or(output_status.eq.In%20Production,and(output_status.eq.Ready%20for%20Review,or(output_caption.is.null,output_caption.eq.))))"
      +"&limit="+(config.globalLimit+1));
    const pressure=evaluateProductionPressure(rows,profiles[0].id,config);
    if(!pressure.known)return {mode:config.mode,...pressure};
    const pending=await read("production_requests?select=id,output_plan_status,output_plan,idea_candidates(content_profile_id),production_request_outputs(id,platform,output_type,enabled,platform_output_id)&request_status=eq.Submitted"
      +"&promoted_content_item_id=is.null&production_notes=eq.origin%3Dautonomous"
      // An exactly bounded plan might reserve only one output. One extra
      // family over the whole global limit is sufficient proof of pressure.
      +"&limit="+(config.globalLimit+1));
    const decision=evaluateCommittedPressure(pressure,pending,config,profiles[0].id);
    if(decision.known&&typeof observePending==='function')try{const receipt=committedPressureObservation(pending,config);if(receipt)observePending(receipt);}catch{/* observation cannot alter pressure */}
    return {mode:config.mode,...decision};
  }catch{
    return {mode:config.mode,known:false,reason:"production_inventory_unavailable",defer:config.mode==="enforce"};
  }
}

