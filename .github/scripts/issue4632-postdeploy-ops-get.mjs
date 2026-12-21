import assert from 'node:assert/strict';
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const bool=v=>typeof v==='boolean'?v:null;
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)?v:null;
const state=v=>['running','ok','failed','queued','cancelled'].includes(v)?v:null;
const reason=v=>['capacity_available','configured_capacity','cpu_pressure','memory_pressure','disk_pressure','cpu_budget','telemetry_unavailable_or_stale','admission_fenced','capacity_unverified','legacy_exclusive_execution','memory_failure_cooldown','legacy_no_verified_execution_slots'].includes(v)?v:null;
function summarize(s,h,j) {
 if(s?.ok!==true||h?.ok!==true)throw Error('invalid_health');
 const r=s.renderCapacity?.renderer,c=r?.capacity;
 return {ops_job_present:!!s.activeJobId,ops_job_id:uuid(s.activeJobId),ops_job_state:state(j?.job?.status),
 renderer:{active:count(r?.active),preparing:count(r?.preparing),queued:count(r?.queued),in_flight:count(r?.inFlight),configured:count(c?.configured),reserved:count(c?.reserved),available:count(c?.available),reason:reason(c?.reason),completed_last_hour:count(r?.completedObservedLastHour)},
 runner:{ok:bool(h.ok),governor_enabled:bool(h.workload_governor_enabled),recovery_read_only:bool(h.recovery_read_only),supabase_writes:bool(h.supabase_pipeline_writes)}};
}
function test(){
 const s={ok:true,activeJobId:'01234567-89ab-cdef-0123-456789abcdef',renderCapacity:{renderer:{active:2,queued:3,capacity:{configured:3,reserved:2,available:1,reason:'capacity_available'}}},hostname:'secret'};
 const x=summarize(s,{ok:true,supabase_pipeline_writes:true,token:'secret'},{job:{status:'running',log:'secret'}});
 assert.equal(x.renderer.active,2);assert.equal(x.renderer.queued,3);assert.equal(x.ops_job_state,'running');assert.equal(x.renderer.available,1);
 assert.equal(JSON.stringify(x).includes('secret'),false);
 assert.equal(summarize({ok:true,activeJobId:'unsafe'}, {ok:true}, {job:{status:'unsafe'}}).ops_job_id,null);
 assert.equal(summarize({ok:true}, {ok:true}).renderer.active,null);
 assert.throws(()=>summarize({ok:false},{ok:true}));
 console.log('GET-only snapshot fixtures PASS');
}
async function get(url,token){
 const response=await fetch(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Accept:'application/json','Cache-Control':'no-cache',...(token?{Authorization:'Bearer '+token}:{})}});
 if(!response.ok)return {code:response.status,data:null};
 return {code:response.status,data:await response.json()};
}
async function observe(){
 const base='https://ops.chicagoshining.com';
 let token=null;
 for(const candidate of [process.env.OPS_TOKEN_A,process.env.OPS_TOKEN_B,process.env.OPS_TOKEN_C]){
  if(!candidate)continue;
  try { const r=await get(base+'/api/catalog',candidate);if(r.code===200&&r.data?.ok===true){token=candidate;break;} }catch{}
 }
 if(!token)throw Error('ops_authority_unavailable');
 const [status,health]=await Promise.all([get(base+'/api/status',token),get('https://pipeline.chicagoshining.com/health')]);
 if(status.code!==200||health.code!==200)throw Error('health_get_unavailable');
 let job=null;
 const id=uuid(status.data?.activeJobId);
 if(id){const r=await get(base+'/api/jobs/'+id,token);if(r.code===200)job=r.data;}
 console.log(JSON.stringify({observed_at:new Date().toISOString(),...summarize(status.data,health.data,job)}));
}
try{test();if(process.argv.includes('--observe'))await observe();}
catch{console.error('GET-only evidence unavailable; no write or shell attempted');process.exitCode=1;}
