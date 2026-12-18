// #3334 exact selected cohort + approved Monrovia and K-Town; GET only.
export const TARGETS=Object.freeze([
  {
    "number": 2536,
    "id": "recf671d1d6ca2fd6"
  },
  {
    "number": 2612,
    "id": "rec8NSGmpRxgTJxg3"
  },
  {
    "number": 2703,
    "id": "recS9GV9ms75ehocg"
  },
  {
    "number": 2708,
    "id": "reccqbw4I4bMEqtH1"
  },
  {
    "number": 2711,
    "id": "recTgw6PPzuVe1mcF"
  },
  {
    "number": 2722,
    "id": "recjfDCnhDslEhYfa"
  },
  {
    "number": 2726,
    "id": "recJzPmXMsh8v5CK7"
  },
  {
    "number": 2730,
    "id": "recjuTZF0yTuriG6R"
  },
  {
    "number": 2731,
    "id": "recIV4WRgXrVMDYlt"
  },
  {
    "number": 2732,
    "id": "rece9O5Xsnyxf00xr"
  },
  {
    "number": 2734,
    "id": "recaqxmhGEcRY2RBw"
  },
  {
    "number": 2736,
    "id": "reczGgyAGWBYU8twq"
  }
]);
export async function inspect(get){
 const data=await get("/api/admin/ready-production-diagnostic?ideas="+encodeURIComponent(TARGETS.map(x=>x.id).join(",")));
 if(data?.ok!==true||data.read_only!==true||data.source!=="worker_r2_binding"||!Array.isArray(data.jobs)||data.jobs.length!==TARGETS.length||new Set(data.jobs.map(j=>j.idea_id)).size!==TARGETS.length||TARGETS.some(t=>!data.jobs.some(j=>j.idea_id===t.id)))throw Error("exact_queue_readback_unverified");
 return {ok:true,inspected_at:data.inspected_at,heartbeat:data.heartbeat?{status:data.heartbeat.status,stage:data.heartbeat.stage,updated_at:data.heartbeat.updated_at,discovered:data.heartbeat.discovered,claimed:data.heartbeat.claimed,admission_deferrals:data.heartbeat.admission_deferrals}:null,jobs:TARGETS.map(t=>{const j=data.jobs.find(j=>j.idea_id===t.id);return {number:t.number,id:t.id,found:j.found,read_error:j.read_error||null,status:j.status||null,stage:j.stage||null,attempts:j.attempts??null,last_admission_denial:j.last_admission_denial||null,last_error:j.last_error||null,production_request_id:j.production_request_id||null,updated_at:j.updated_at||null,next_attempt_ms:j.next_attempt_ms??null,lease_expires_ms:j.lease_expires_ms??null};})};
}
export default {async fetch(request,env){
 if(request.method!=="GET"||new URL(request.url).pathname!=="/"+READBACK_TOKEN)return new Response("Not found",{status:404});
 try{const data=await inspect(async path=>{
   const url=new URL(path,"https://studio.chicagoshining.com");
   if(url.pathname!=="/api/admin/ready-production-diagnostic")throw Error("route_not_authorized");
   const r=await env.STUDIO_API.fetch(new Request(url,{method:"GET",headers:{"Cf-Access-Authenticated-User-Email":"joseph.t.logan@gmail.com","Origin":"https://studio.chicagoshining.com","Accept":"application/json"}}));
   if(!r.ok)throw Error("protected_queue_http_"+r.status);return r.json();
 });return Response.json(data,{headers:{"Cache-Control":"no-store"}})}catch(e){return Response.json({ok:false,error:String(e.message||"read_failed").slice(0,160)},{status:503});}
}};
