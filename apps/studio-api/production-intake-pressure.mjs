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
export async function readProductionPressure(env,profileRecordId,read){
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
      +"&or=(review_status.is.null,review_status.in.(Review%20Sent,Pending,Pending%20Review))"
      +"&or=(output_status.eq.In%20Production,and(output_status.eq.Ready%20for%20Review,or(output_caption.is.null,output_caption.eq.)))"
      +"&limit="+(config.globalLimit+1));
    return {mode:config.mode,...evaluateProductionPressure(rows,profiles[0].id,config)};
  }catch{
    return {mode:config.mode,known:false,reason:"production_inventory_unavailable",defer:config.mode==="enforce"};
  }
}
