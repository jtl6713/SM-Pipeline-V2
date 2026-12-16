// #3334: exactly two owner-authorized ordinary automatic photo-ready requests.
// The only mutation is Studio's existing authorized match-photos action.
// Never change production state directly, force matching, approve, publish, or schedule.
const PROFILE="recT2rbKX3MF7cVFU";
export const TARGETS=Object.freeze([
  {number:2664,requestUpdated:"2026-12-16T21:06:47.451Z",idea:"reclVjWmg8dEgeIl0",request:"recdAmrBOcDDm8Z6k",business:"PR-20261214063100-ITQB0Y",title:"Tiffany Dome Secret",type:"Feed Post",min:1,max:4,old:["recZPwZKqvH962dTJ","recB9HELzr1apLrjG","recWpKhMTw6tYjlZ9","rec0CCpsUH5LLKHbL"],wrong:["recZPwZKqvH962dTJ","recB9HELzr1apLrjG"]},
  {number:2663,requestUpdated:"2026-12-16T21:06:49.292Z",idea:"recInsSQeg8uYfbb9",request:"recuiNyoH2NoyH56h",business:"PR-20261214063019-7U00XX",title:"Pilsen Mural Color Blast",type:"Vertical Short Video",min:5,max:10,old:["recdpYvHC6GkT4ltX","rectimiBApKFyu2eU","recF7ipCbOFkk2DgX","recx2kdgzI2i09dUa","recdaFV1cRWNxj8rC","recVHrJj92YW0J8FZ","recmmfsKYHCJw3dcx","recrsVd8VysgcHNUl","recKc2nFaoR1sVldC","recsDwbVlomWCduue"],wrong:["recdpYvHC6GkT4ltX","rectimiBApKFyu2eU","recF7ipCbOFkk2DgX","recx2kdgzI2i09dUa","recdaFV1cRWNxj8rC","recVHrJj92YW0J8FZ","recmmfsKYHCJw3dcx","recrsVd8VysgcHNUl","recKc2nFaoR1sVldC","recsDwbVlomWCduue"]}
]);
const arr=x=>Array.isArray(x)?x:[];
const same=(x,y)=>Array.isArray(x)&&Array.isArray(y)&&JSON.stringify(x)===JSON.stringify(y);
const check=(ok,code)=>{if(!ok)throw new Error(code)};
const masters=r=>arr(r?.studio_master_assets);
const assetIds=r=>masters(r).map(x=>x.media_asset_record_id);
const ideaPath=t=>"/api/ideas/"+t.idea;
const requestPath=t=>"/api/production-requests/"+t.request;
const progressPath=t=>requestPath(t)+"?fields=producer-progress";
const profilePath="/api/operations/profiles?selected_only=1&profile="+PROFILE;
const diagnostic=t=>"/api/admin/ready-production-diagnostic?ideas="+t.idea;
function correctPlace(t,a){
  const location=String(a.location||"").toLowerCase();
  const subject=[a.name,a.description,a.topic].join(" ").toLowerCase();
  if(t.number===2664)return location.includes("chicago cultural center")&&/\bdome\b/.test(subject);
  return /\bpilsen\b/.test(location)&&/\bmurals?\b/.test(subject)&&!/wicker park/.test(location);
}
function assertIdea(t,i){
  check(i?.id===t.idea&&Number(i.candidate_id)===t.number&&i.title===t.title&&same(i.content_profile_links,[PROFILE]),"idea_identity_changed");
  check(i.status==="Generated"&&i.production_mode==="automatic"&&i.production_source==="idea"&&i.content_type===t.type&&Number(i.carousel_slide_count_min)===t.min&&Number(i.carousel_slide_count_max)===t.max,"idea_mode_or_brief_changed");
  check(i.is_on_hold===false&&!i.studio_hold_at&&!i.promoted_content_record_id&&!arr(i.content_item_links).length&&i.photo_listening_paused===false&&!String(i.production_notes||"").trim()&&!i.selected_vo_pending,"operator_or_content_fence");
  check(i.photo_wait_status==="Ready"&&!i.photo_match?.rematch_request_id&&i.photo_match?.action==="ready"&&!i.photo_match?.source&&same(i.matched_media_asset_links,t.old)&&same(arr(i.photo_match.selected).map(a=>a.id),t.old)&&arr(i.photo_match.selected).every(a=>a.confidence==="high"),"photo_selection_changed");
  check((!i.production_request_id||i.production_request_id===t.request)&&(!arr(i.production_request_links).length||same(i.production_request_links,[t.request])),"idea_request_changed");
}
// Canonical Supabase read-only snapshot on 2026-12-16: these exact request
// revisions were Draft, one request per Idea, empty production_job, no
// promoted content, six draft outputs each and zero content/platform links.
// The authorized producer-progress projection is the only permitted request
// read for Automatic Production. Compare canonical publish_status.Updated_At,
// the projection timestamp, not the row creation-era updated_at column.
// Reject any drift; never use editor routes.
function assertProgress(t,packet){
  const r=packet?.record;
  check(packet?.ok===true&&r?.id===t.request&&r.status==="Draft"&&!r.revision&&!r.receipt&&!r.historical_disposition&&!r.job,"draft_progress_changed");
  check(Number.isFinite(Date.parse(r.updated_at))&&Date.parse(r.updated_at)===Date.parse(t.requestUpdated),"canonical_request_revision_changed");
}
function assertQueue(t,pack,now){
  check(pack?.ok===true&&pack.read_only===true&&pack.source==="worker_r2_binding"&&arr(pack.jobs).length===1&&pack.jobs[0].idea_id===t.idea,"queue_diagnostic_unverified");
  const heartbeat=Date.parse(pack.heartbeat?.updated_at||"");
  check(Number.isFinite(heartbeat)&&heartbeat<=now+5000&&now-heartbeat<=300000,"queue_heartbeat_stale");
  const j=pack.jobs[0];check(!j.read_error,"queue_read_failed");
  if(j.found===false)return;
  check(j.found===true&&["queued","retry_wait"].includes(j.status)&&Number(j.lease_expires_ms||0)<=now&&(!j.production_request_id||j.production_request_id===t.request),"live_or_terminal_queue_owner");
  check(!["human_revision","selected_vo_acceptance_unverified","manual_production"].includes(j.stage),"human_review_fence");
}
export async function runExactRematch(t,get,post,now=Date.now){
  const result={candidate:t.number,idea:t.idea,request:t.request,attempted:false,accepted:false,matched:false};
  try{
    const p=await get(profilePath);check(p?.ok===true&&p.selected_only===true&&p.profiles?.length===1&&p.profiles[0].id===PROFILE&&p.profiles[0].active===true&&p.profiles[0].autonomous_produce_enabled===true,"profile_auto_disabled");
    const i=(await get(ideaPath(t))).record;assertIdea(t,i);
    assertProgress(t,await get(progressPath(t)));
    const again=(await get(ideaPath(t))).record;assertIdea(t,again);
    assertProgress(t,await get(progressPath(t)));
    const q=await get(diagnostic(t));
    // Safe bounded diagnostics even if the ownership guard rejects this run.
    const j=q?.jobs?.[0];
    result.queue_status=j?.found===true?String(j.status||"unknown").slice(0,40):j?.found===false?"not_found":"unknown";
    result.queue_stage=String(j?.stage||"").slice(0,60);
    result.heartbeat_at=q?.heartbeat?.updated_at||null;
    assertQueue(t,q,now());
    result.prior_queue=q.jobs[0].found?q.jobs[0].status:"not_found";
    result.attempted=true;
    // No force, no retries, no direct promotion or publishing.
    const receipt=await post(ideaPath(t)+"/match-photos",{force:false});
    check(receipt?.ok===true&&receipt.record?.id===t.idea&&receipt.production_request?.id===t.request,"match_receipt_unverified");
    result.accepted=true;result.action=receipt.photo_wait?.action||null;
    const after=(await get(ideaPath(t))).record;
    const req=receipt.production_request;
    check(after?.id===t.idea&&req?.id===t.request&&req.production_request_id===t.business&&same(req.idea_candidate_links,[t.idea]),"readback_identity_changed");
    result.photo_wait=after.photo_wait_status;result.request_status=req.status;
    result.assets=assetIds(req);
    result.matched=after.photo_wait_status==="Ready"&&arr(after.matched_media_asset_links).length>=t.min&&arr(after.matched_media_asset_links).length<=t.max&&same(after.matched_media_asset_links,result.assets)&&result.assets.every(id=>!t.wrong.includes(id))&&masters(req).every(a=>a.source==="idea_photo_wait"&&a.media_kind==="photo"&&correctPlace(t,a));
    if(!result.matched)result.error="corrected_matching_not_verified";
    return result;
  }catch(e){result.error=String(e?.message||"preflight_failed").slice(0,120);return result}
}
export function exactAction(req,token){
  if(typeof token!=="string"||token.length<32||req.headers.get("X-3334-Acceptance-Token")!==token)return null;
  const u=new URL(req.url);if(u.search)return null;
  if(req.method==="GET"&&u.pathname==="/ready")return "ready";
  if(req.method==="POST"){const t=TARGETS.find(t=>u.pathname==="/match/"+t.number);if(t)return t}
  return null;
}
export default {async fetch(request,env){
  const action=exactAction(request,READBACK_TOKEN);
  if(!action)return new Response("Not found",{status:404});
  if(action==="ready")return Response.json({ready:true,scope:"3334-two-exact-rematch"},{headers:{"Cache-Control":"no-store"}});
  const getAllowed=new Set([profilePath,ideaPath(action),progressPath(action),diagnostic(action)]);
  const invoke=async(path,body)=>{
    const get=body===undefined;
    check(get?getAllowed.has(path):path===ideaPath(action)+"/match-photos"&&Object.keys(body).length===1&&body.force===false,"route_not_allowlisted");
    const url=new URL(path,"https://studio.chicagoshining.com");
    const response=await env.STUDIO_API.fetch(new Request(url,{method:get?"GET":"POST",headers:{"Cf-Access-Authenticated-User-Email":"joseph.t.logan@gmail.com","Origin":"https://studio.chicagoshining.com","Accept":"application/json","Content-Type":"application/json"},...(get?{}:{body:JSON.stringify(body)})}));
    if(!response.ok)throw Error("studio_http_"+response.status+":"+(path===profilePath?"profile":path===diagnostic(action)?"queue":path===progressPath(action)?"progress":get?"idea":"match"));
    return response.json();
  };
  const result=await runExactRematch(action,p=>invoke(p),(p,b)=>invoke(p,b));
  return Response.json(result,{status:result.matched?200:409,headers:{"Cache-Control":"no-store"}});
}};

