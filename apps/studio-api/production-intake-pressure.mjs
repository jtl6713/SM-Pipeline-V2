// #4632 soft intake pressure. This is an observation/deferral policy, not a
// second producer or a permission to change an output or release a hold.
const integer=(value,fallback)=>{const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=500?n:fallback;};
// PostgREST returns PostgreSQL UUIDs in canonical lowercase form. A missing,
// malformed or unassigned family must not be counted as another profile.
const canonicalUuid=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const identifiedPending=pending=>Array.isArray(pending)&&
  pending.every(r=>canonicalUuid(r?.id)&&canonicalUuid(r.idea_candidates?.content_profile_id))&&
  new Set(pending.map(r=>r.id)).size===pending.length;
export function productionPressureConfig(env={}){
  const raw=String(env.STUDIO_4632_BACKPRESSURE_MODE||"enforce").toLowerCase();
  return {mode:["off","observe","enforce"].includes(raw)?raw:"enforce",
    globalLimit:integer(env.STUDIO_4632_GLOBAL_UNFINISHED_LIMIT,20),
    profileLimit:integer(env.STUDIO_4632_PROFILE_UNFINISHED_LIMIT,10),
    // An ordinary automatic family can fan out to six platform outputs.
    // Budget for it before admitting, not after the queue has grown.
    admissionReserve:6};
}
export function evaluateProductionPressure(rows,profileId,config,candidateReserve=config.admissionReserve??6){
  if(!Array.isArray(rows)||!profileId||rows.some(r=>!r?.content_profile_id))
    return {known:false,reason:"production_inventory_unavailable",defer:config.mode==="enforce"};
  const global=rows.length;
  const profile=rows.filter(r=>r.content_profile_id===profileId).length;
  const reserve=Number.isSafeInteger(candidateReserve)&&candidateReserve>0?candidateReserve:config.admissionReserve??6;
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
// Disabled rows are not commitments. A partial family requires independent
// physical inventory proof before subtracting any already-counted link.
const destinationKey=r=>typeof r?.platform==="string"&&r.platform.trim()&&typeof r?.output_type==="string"&&r.output_type.trim()
  ?JSON.stringify([r.platform,r.output_type]):null;
function committedReservation(row,reserve,physical=null){
  const plans=row?.output_plan?.items;
  const rows=row?.production_request_outputs;
  const enabled=Array.isArray(rows)?rows.filter(r=>r?.enabled===true):[];
  const fallback=Math.max(reserve,Array.isArray(plans)?plans.length:0,row?.pressure_plan_count??0,enabled.length);
  if(row?.output_plan_status!=="Ready"||!Array.isArray(plans)||!plans.length||
    !Array.isArray(rows)||!rows.length||
    rows.some(r=>!r?.id||typeof r.enabled!=="boolean"||!r.platform||!r.output_type)||
    new Set(rows.map(r=>r.id)).size!==rows.length)return {count:fallback,verified:false};
  const expected=plans.map(destinationKey),actual=enabled.map(destinationKey);
  if(expected.some(k=>!k)||actual.some(k=>!k)||expected.length!==actual.length||
    new Set(expected).size!==expected.length||new Set(actual).size!==actual.length||
    !expected.every(k=>actual.includes(k)))return {count:fallback,verified:false};
  const linked=enabled.filter(r=>r.platform_output_id!==null);
  if(!linked.length)return {count:actual.length,verified:true};
  // Never infer completion from a null link or a status. Only discount a
  // typed FK already counted in this invocation's physical inventory.
  if(!physical || linked.length===enabled.length ||
      new Set(linked.map(r=>r.platform_output_id)).size!==linked.length ||
      !linked.every(r=>{
        const output=physical.get(r.platform_output_id);
        return canonicalUuid(r.id)&&canonicalUuid(r.platform_output_id)&&
          output?.content_profile_id===row.idea_candidates?.content_profile_id&&
          output?.parent?.request===row.id&&output?.platform===r.platform&&
          output?.studio_output_type===r.output_type;
      }))return {count:fallback,verified:false};
  return {count:actual.length-linked.length,verified:true};
}
// Classify only positively idle exceptions. Keep every physical row for
// destination reconciliation. No age-based release or durable state change.
// A truncated inventory cannot prove room, even if its first page is idle.
const IDLE_EXCEPTION_BUDGET=8;
// Only work that is moving uses capacity. A family counts when its request row
// or its own job clock moved: selected-photo checkpoints write only the job, so
// the row date alone missed them (Dec 27 2026: 3 counted, 86 in play).
// A family untouched for this long is parked, escalated or
// abandoned: it holds no render slot. Counting those kept all new Ideas out
// (Dec 27 2026: 156 unfinished outputs, 8 of them moving, limit 20). A resumed
// family counts again at its first step. The physical render cap is separate.
export const PRODUCTION_ACTIVE_WINDOW_MS=6*60*60*1000;
// Rounded so identical reads within one dispatch still share one request.
const activeSince=nowMs=>new Date(Math.floor(nowMs/300000)*300000-PRODUCTION_ACTIVE_WINDOW_MS).toISOString().replace(".000Z","Z");
// Both clocks are UTC ISO text, so the job clock compares correctly as text.
const activeFamily=since=>`&parent.producer.or=(updated_at.gte.${since},production_job->>updated_at.gte.${since})`;
function idleException(row){
  if(!canonicalUuid(row.id) || row.remotion_job_id!==null ||
     !Array.isArray(row.open_claims) || row.open_claims.length!==0 ||
     !canonicalUuid(row.parent?.request) || row.output_status!=="In Production")return false;
  const owner=row.parent.producer;
  if(owner?.id!==row.parent.request || owner.request_status!=="Promoted")return false;
  return (row.render_status==="Blocked" && ["render","blocked","escalated"].includes(owner.step)) ||
    (row.render_status==="Native Photo Route" && ["blocked","escalated"].includes(owner.step));
}
function physicalInventory(rows,limit){
  if(!Array.isArray(rows)||rows.length>limit||rows.some(r=>!canonicalUuid(r?.id)))return null;
  const byId=new Map(rows.map(r=>[r.id,r]));
  return byId.size===rows.length?byId:null;
}
// Only an existing untouched, automatic, asset/variant-ready Draft/Ready
// with a full typed plan and the caller's already validated destination
// snapshot may replace the speculative six-output reservation. Unknown or
// mismatched proof never reduces capacity; existing I3/I4 and governor remain.
export function exactReadyDraftReservation(row,profileId,draft,config){
  const fallback={count:config.admissionReserve,verified:false};
  if(!row||row.airtable_record_id!==draft?.recordId||!row.id||
    !["Draft","Ready"].includes(row.request_status)||row.production_notes!=="origin=autonomous"||
    row.promoted_content_item_id!==null||
    (row.production_job!==null&&(!row.production_job||typeof row.production_job!=="object"||Array.isArray(row.production_job)||Object.keys(row.production_job).length))||
    row.master_asset_status!=="Ready"||row.variant_status!=="Ready"||
    row.idea_candidates?.content_profile_id!==profileId||row.idea_candidates?.production_mode!=="automatic"||
    row.idea_candidates?.production_source!=="idea"||!["Generated","Approved"].includes(row.idea_candidates?.status))return fallback;
  const r=committedReservation(row,config.admissionReserve);
  if(!r.verified)return r;
  const current=row.output_plan.items.map(destinationKey).sort();
  const validated=Array.isArray(draft.expectedPlan)?draft.expectedPlan.map(destinationKey).sort():[];
  if(validated.some(k=>!k)||JSON.stringify(validated)!==JSON.stringify(current))
    return {count:Math.max(config.admissionReserve,r.count),verified:false};
  return r;
}
// A private observation of the exact same pending rows used by the existing
// intake pressure decision. No new query, no proof of physical materialization,
// no change to admission, and no false complete count if the bound was hit.
export function committedPressureObservation(pending,config,observedAt=Date.now(),physical=null){
 const limit=config.globalLimit+1,cap=64;
 if(!Number.isSafeInteger(observedAt)||!identifiedPending(pending)||pending.length>limit)return null;
 const families=pending.slice(0,cap).map(row=>{
   const r=committedReservation(row,config.admissionReserve,physical);
   return {requestId:row.id,profileUuid:row.idea_candidates.content_profile_id,reservedDestinations:r.count,verifiedPlan:r.verified};
 });
 if(families.some(f=>!Number.isSafeInteger(f.reservedDestinations)||f.reservedDestinations<1||f.reservedDestinations>500))return null;
 return {schema:1,observedAt,complete:pending.length<limit&&pending.length<=cap,families};
}
// A pre-incident stamp without an approved Idea or an I4 parent cannot
// currently run. Keep its entire global reservation for late reconciliation.
// Separate at most one verified family (four routes max) from profile fairness.
// Re-read every time. Never grant a replay, cancel a request or free a lease.
function strandedStamp(row,reservation){
  const idea=row.idea_candidates;
  return reservation.verified && reservation.count<=4 &&
    row.request_status==="Submitted" && row.promoted_content_item_id===null &&
    row.step==="stamp" && row.route==="uploaded:photo_sequence" &&
    row.detail==="Waiting for complete committed platform destination handoff" &&
    typeof row.stamp_at==='string' && /^2026-12-1[78]T/.test(row.stamp_at) && Number.isFinite(Date.parse(row.stamp_at)) && Date.parse(row.stamp_at)<Date.parse("2026-12-18T00:33:00Z") &&
    idea?.status==="Generated" && idea.production_mode==="automatic" && idea.production_source==="idea" &&
    idea.parent_ref===null && Array.isArray(row.parents) && row.parents.length===0 &&
    row.production_request_outputs.every(o=>o.content_item_id===null && o.platform_output_id===null);
}
export function evaluateCommittedPressure(pressure,pending,config,profileId=null,physical=null){
  // The decision and private observation share the same identity gate.
  // A null embed or malformed profile cannot be assumed to belong elsewhere;
  // preserve ordinary deferral and never issue a complete generation witness.
  if(!identifiedPending(pending)||(profileId!==null&&!canonicalUuid(profileId)))
    return {...pressure,known:false,reason:"production_inventory_unavailable",defer:config.mode==="enforce"};
  const reservations=pending.map(r=>({...committedReservation(r,config.admissionReserve,physical),
    profile:r.idea_candidates?.content_profile_id}));
  const committedBudget=reservations.reduce((n,r)=>n+r.count,0);
  const committedProfileBudget=reservations.reduce((n,r)=>n+(profileId&&r.profile===profileId?r.count:0),0);
  // Add reservations to physical inventory conservatively; an orphaned
  // physical output may overlap a pending family, but never underbudget it.
  // This is still a soft intake gate, not a producer or promotion permission.
  const effectiveGlobal=pressure.global+committedBudget;
  const waiting=pending.filter((row,i)=>profileId && reservations[i].profile===profileId &&
    strandedStamp(row,reservations[i]));
  const strandedProfileBudget=waiting.length===1 && pending.length<=config.globalLimit
    ? reservations[pending.indexOf(waiting[0])].count : 0;
  const effectiveProfile=pressure.profile+committedProfileBudget-strandedProfileBudget;
  const candidateReserve=pressure.admissionReserve??config.admissionReserve;
  const reason=pressure.reason||(effectiveGlobal+candidateReserve>config.globalLimit?"committed_production_pressure":
    effectiveProfile+candidateReserve>config.profileLimit?"committed_profile_production_pressure":null);
  return {...pressure,unlinkedSubmittedFamilies:pending.length,committedBudget,committedProfileBudget,strandedProfileBudget,
    verifiedCommittedFamilies:reservations.filter(r=>r.verified).length,effectiveGlobal,effectiveProfile,reason,defer:config.mode==="enforce"&&Boolean(reason)};
}
// Computed field returns only bounded scalar destinations, exact array size,
// and whether production_job was empty. Never fetch the full JSON as fallback.
function pressurePlanRow(row){
  const p=row?.pressure_plan;
  if(p?.schema!==1 || !Number.isSafeInteger(p.count) || p.count<0 ||
    typeof p.job_empty!=="boolean" || (p.items!==null && (!Array.isArray(p.items) ||
      p.items.length!==p.count || p.count>32 || p.items.some(i=>i===null || typeof i!=="object" ||
        Array.isArray(i) || Object.keys(i).some(k=>!["platform","output_type"].includes(k)) ||
        [i.platform,i.output_type].some(v=>v!==null && typeof v!=="string")))) ||
    (p.items===null && p.count>0 && p.count<=32))throw Error("pressure plan projection unavailable");
  const {pressure_plan,...rest}=row;
  return {...rest,output_plan:{items:p.items},pressure_plan_count:p.count,production_job:p.job_empty?null:{present:true}};
}
// Only share identical in-flight pressure inventory GETs within one dispatch.
// No TTL, no cross-dispatch cache, no admission/authorization cache. An
// overlapping waiter sees exactly the same bounded query result (or failure).
// Once settled, the next call reads fresh canonical state again.
export function createProductionPressureReadCoalescer(read){
  const flights=new Map();
  return path=>{
    if(!path.startsWith("platform_outputs?select=content_profile_id&") &&
       !path.startsWith("platform_outputs?select=content_profile_id,id,platform,studio_output_type,parent:content_items!inner(request:production_request_id,producer:production_requests!content_items_production_request_id_fkey!inner(id,request_status,step:production_job->>step)),") &&
       !path.startsWith("production_requests?select=id,output_plan_status,pressure_plan:studio_pressure_plan_5098,"))
      return read(path);
    if(flights.has(path))return flights.get(path);
    const result=Promise.resolve().then(()=>read(path));
    flights.set(path,result);
    const clear=()=>{if(flights.get(path)===result)flights.delete(path);};
    result.then(clear,clear);
    return result;
  };
}

// Draft preparation only. The caller already validated ordered canonical
// assets and profile. Reserve one primary per platform plus BOTH possible
// Story extras for non-Photo Sets. The saved plan and enabled rows still
// require independent parity before promotion. Keep all existing gates.
function preparationReserve(selection,fallback){
  const platforms=selection?.platforms,ids=selection?.ids;
  if(!selection || selection.request_id || !["Photo Set","Feed Post","Carousel"].includes(selection.content_type) ||
      !Array.isArray(platforms) || !platforms.length || new Set(platforms).size!==platforms.length ||
      platforms.some(p=>!["Instagram","Facebook","YouTube","TikTok"].includes(p)) ||
      !Array.isArray(ids) || ids.length<2 || ids.length>50 || new Set(ids).size!==ids.length ||
      ids.some(id=>!/^rec[A-Za-z0-9]{14}$/.test(id)))return fallback;
  return platforms.length+(selection.content_type==="Photo Set"?0:2);
}
export async function readProductionPressure(env,profileRecordId,read,{observePending,readyDraft,validatedSelection,nowMs=Date.now()}={}){
  const config=productionPressureConfig(env);
  if(config.mode==="off")return {mode:config.mode,known:false,defer:false,reason:null};
  try{
    if(!/^rec[A-Za-z0-9]+$/.test(String(profileRecordId||"")))throw Error("profile identity unavailable");
    const profiles=await read("content_profiles?airtable_record_id=eq."+encodeURIComponent(profileRecordId)+"&select=id&limit=2");
    if(!Array.isArray(profiles)||profiles.length!==1||!canonicalUuid(profiles[0]?.id))throw Error("profile identity unavailable");
    // Allow up to eight idle exceptions plus one overflow sentinel. Even if
    // more rows exist, never discount a truncated inventory. Do not
    // count held, review-approved, published or test outputs as active work.
    // Open claims and incomplete evidence always consume capacity.
    const rows=await read("platform_outputs?select=content_profile_id,id,platform,studio_output_type,parent:content_items!inner(request:production_request_id,producer:production_requests!content_items_production_request_id_fkey!inner(id,request_status,step:production_job->>step)),"
      +"output_status,render_status,remotion_job_id,open_claims:studio_render_claims_4403!studio_render_claims_4403_output_id_fkey(state)&open_claims.state=in.(claimed,attached)"
      +activeFamily(encodeURIComponent(activeSince(nowMs)))
      +"&test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&platform_post_url=is.null"
      +"&and=(or(review_status.is.null,review_status.in.(Review%20Sent,Pending,Pending%20Review)),or(output_status.eq.In%20Production,and(output_status.eq.Ready%20for%20Review,or(output_caption.is.null,output_caption.eq.))))"
      +"&limit="+(config.globalLimit+IDLE_EXCEPTION_BUDGET+1));
    if(!Array.isArray(rows)||rows.some(row=>!canonicalUuid(row?.content_profile_id)))
      throw Error("output profile identity unavailable");
    let reservation={count:preparationReserve(validatedSelection,config.admissionReserve),verified:false};
    if(readyDraft){
      if(!/^rec[A-Za-z0-9]{14}$/.test(String(readyDraft.recordId||"")))throw Error("draft identity unavailable");
      const draftRows=await read("production_requests?airtable_record_id=eq."+encodeURIComponent(readyDraft.recordId)
        +"&select=id,airtable_record_id,request_status,production_notes,promoted_content_item_id,master_asset_status,variant_status,output_plan_status,pressure_plan:studio_pressure_plan_5098,idea_candidates(content_profile_id,production_mode,production_source,status),production_request_outputs(id,platform,output_type,enabled,platform_output_id)&limit=2");
      if(!Array.isArray(draftRows)||draftRows.length!==1)throw Error("draft inventory unavailable");
      reservation=exactReadyDraftReservation(pressurePlanRow(draftRows[0]),profiles[0].id,readyDraft,config);
    }
    const physical=physicalInventory(rows,config.globalLimit+IDLE_EXCEPTION_BUDGET);
    let separated=0;
    const active=physical ? rows.filter(row=>{
      if(separated===IDLE_EXCEPTION_BUDGET || !idleException(row))return true;
      separated++;
      return false;
    }) : rows;
    const pressure=evaluateProductionPressure(active,profiles[0].id,config,reservation.count);
    pressure.idleExceptions=rows.length-active.length;
    pressure.unfinished=rows.length;
    if(!pressure.known)return {mode:config.mode,...pressure};
    const pendingRows=await read("production_requests?select=id,output_plan_status,pressure_plan:studio_pressure_plan_5098,request_status,promoted_content_item_id,step:production_job->>step,route:production_job->>route,detail:production_job->>detail,stamp_at:production_job->>updated_at,parents:content_items!content_items_production_request_id_fkey(id),idea_candidates(content_profile_id,status,production_mode,production_source,parent_ref:payload->>Promoted_Content_Record_ID),production_request_outputs(id,platform,output_type,enabled,platform_output_id,content_item_id)&request_status=eq.Submitted"
      +"&promoted_content_item_id=is.null&production_notes=eq.origin%3Dautonomous"
      // An exactly bounded plan might reserve only one output. One extra
      // family over the whole global limit is sufficient proof of pressure.
      +"&limit="+(config.globalLimit+1));
    const pending=Array.isArray(pendingRows)?pendingRows.map(pressurePlanRow):pendingRows;
    const decision=evaluateCommittedPressure(pressure,pending,config,profiles[0].id,physical);
    if(decision.known&&typeof observePending==='function')try{const receipt=committedPressureObservation(pending,config,Date.now(),physical);if(receipt)observePending(receipt);}catch{/* observation cannot alter pressure */}
    return {mode:config.mode,...decision,...(readyDraft?{readyDraftReservationVerified:reservation.verified}: {})};
  }catch{
    return {mode:config.mode,known:false,reason:"production_inventory_unavailable",defer:config.mode==="enforce"};
  }
}

