// Exact, temporary service-binding acceptance. No arbitrary route proxy or mutation.
const OWNER="joseph.t.logan@gmail.com";
const VERSION="0.10.1197-scoped-mix-source-4324";
const profiles=[
 ["recT2rbKX3MF7cVFU","Chicago","America/Chicago","Kate"],
 ["recF7UAn0LkMZZrWZ","Los Angeles","America/Los_Angeles","Briony"],
 ["recpNlNn6U6eq0M9r","Miami","America/New_York","Briony"],
 ["recgtK8Z7eNADNtVy","New York City","America/New_York","Briony"],
];
const targets=[
 [11446,"recdDD9VgzDof19in","recF7UAn0LkMZZrWZ"],
 [11448,"rec7xXtqyjJ8ddQRK","recF7UAn0LkMZZrWZ"],
 [11449,"recYaseDkL30yXabD","recF7UAn0LkMZZrWZ"],
 [11461,"recpjAap34M98u1yS","recT2rbKX3MF7cVFU"],
 [11441,"recmptuCF4Ag2ufAy","recpNlNn6U6eq0M9r"],
];
const creativeIds=new Set(["recdDD9VgzDof19in","recpjAap34M98u1yS","recmptuCF4Ag2ufAy","recLsIWmTB2oKGlNA"]);
const previewIds=new Set([...targets.map(x=>x[1]),"recLsIWmTB2oKGlNA"]);
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
export function makeVerifier(token){
 return {async fetch(request,env){
  const url=new URL(request.url),prefix="/"+token+"/";
  if(request.method!=="GET"||!url.pathname.startsWith(prefix)||url.search) return json({ok:false},404);
  const route=url.pathname.slice(prefix.length);
  let path, kind, id;
  if(route==="session"){path="/api/session";kind="session";}
  else if(route==="health"){path="/api/health";kind="health";}
  else if(route==="profiles"){path="/api/profiles";kind="profiles";}
  else if(route==="desk"){path="/api/factory/desk";kind="desk";}
  else if(route.startsWith("creative/")&&creativeIds.has(id=route.slice(9))){path="/api/outputs/"+id+"/creative";kind="creative";}
  else if(route.startsWith("preview/")&&previewIds.has(id=route.slice(8))){path="/api/factory/outputs/"+id+"/preview";kind="preview";}
  else return json({ok:false},404);
  // This identity is accepted only through the authorized internal service binding,
  // the same mechanism as the protected production deployment verifier.
  const headers={"Cf-Access-Authenticated-User-Email":OWNER,Origin:"https://studio.chicagoshining.com",Accept:kind==="preview"?"video/mp4":"application/json"};
  const range=request.headers.get("Range");
  if(range){if(kind!=="preview"||range!=="bytes=0-0")return json({ok:false},400);headers.Range=range;}
  let res;
  try{res=await env.STUDIO_API.fetch(new Request("https://studio.chicagoshining.com"+path,{method:"GET",headers}));}catch{return json({ok:false,upstream:"unavailable"},503);}
  if(kind==="preview"){
   if(res.status!==(range?206:200)||!String(res.headers.get("Content-Type")||"").toLowerCase().startsWith("video/mp4"))return json({ok:false,upstream:res.status},502);
   const size=Number(res.headers.get("Content-Length")||0);
   if(size>50000000)return json({ok:false},413);
   const resultHeaders=new Headers({"Content-Type":"video/mp4","Cache-Control":"no-store"});
   for(const k of ["Content-Range","Content-Length","Accept-Ranges"]){const v=res.headers.get(k);if(v)resultHeaders.set(k,v);}
   return new Response(res.body,{status:res.status,headers:resultHeaders});
  }
  if(res.status!==200)return json({ok:false,upstream:res.status},502);
  const data=await res.json().catch(()=>({}));
  if(kind==="session")return json({ok:data.ok===true&&data.authenticated===true&&data.authorized===true&&data.email===OWNER});
  if(kind==="health")return json({ok:data.ok===true&&data.version===VERSION&&data.scoped_mix_4324_enabled===true,version:data.version,enabled:data.scoped_mix_4324_enabled===true});
  if(kind==="profiles"){
   const rows=profiles.map(([pid,market,zone,voice])=>{const found=(data.records||[]).filter(p=>p.id===pid),p=found[0]||{};return {market,ok:data.ok===true&&found.length===1&&p.active===true&&p.market_name===market&&p.timezone===zone&&String(p.default_narration_voice_name||"").startsWith(voice)&&!!p.default_narration_voice_id};});
   return json({ok:rows.every(x=>x.ok),profiles:rows});
  }
  if(kind==="creative")return json({ok:data.ok===true&&data.output?.id===id&&data.features?.scoped_mix_4324===true,id,enabled:data.features?.scoped_mix_4324===true});
  const rows=Object.entries(data.lanes||{}).flatMap(([lane,cards])=>Array.isArray(cards)?cards.map(c=>({lane,c})):[]);
  const factory=targets.map(([n,oid,pid])=>{const match=rows.filter(({c})=>Number(c.output_id)===n&&c.id===oid),c=match[0]?.c||{};return {output:n,ok:match.length===1&&match[0].lane==="needs_eyes"&&c.profile_id===pid&&c.output_status==="Ready for Review"&&c.render_status==="Rendered"&&c.review_package_ready===true&&c.can_preview===true,matched:match.length,lane:match[0]?.lane||null};});
  const qa=data.quality_agent_handoff||{},qaOk=data.ok===true&&data.read_source==="supabase"&&qa.scanned===true&&qa.status==="ok"&&qa.signature==="QA-PRODUCTION-FACTORY-E2E-2846";
  return json({ok:data.ok===true&&data.read_source==="supabase"&&qaOk&&factory.every(x=>x.ok),factory,quality:{ok:qaOk,scanned:qa.scanned===true,findings:Array.isArray(qa.findings)?qa.findings.length:null}});
 }};
}
export default makeVerifier("__VERIFY_TOKEN__");
