// #4403: coalesce cron and terminal wakeups, not an additional render queue.
// Only a canonical saved R4 receipt may consume the next iteration.
export const RENDER_REFILL_LEASE = "studio/state/render-refill-v1.json";
const TTL = 10 * 60 * 1000;
// Reviewed source release avoids allocating a Cloudflare plaintext binding.
export function concurrentRenderReleaseEnv(env) {
  if (!/^https:\/\/vkwvscgisqsbuwagdvtb\.supabase\.co\/?$/.test(String(env?.SUPABASE_URL || ""))) return env;
  if (env.STUDIO_CONCURRENT_RENDER_TRIAL !== undefined) return env;
  return {...env, STUDIO_CONCURRENT_RENDER_TRIAL:"true"};
}
export function concurrentRunnerReady(h) {
  return h?.ok===true && h.studio_concurrent_render_trial===true &&
    h.studio_concurrent_render_claim_protocol===1 && h.studio_write_source==="supabase" &&
    h.studio_phase6_write_source==="supabase" && h.studio_runner_output_read_source==="supabase" &&
    h.studio_runner_content_read_source==="supabase" && h.supabase_pipeline_writes===true &&
    h.workload_governor_enabled===true && h.recovery_read_only===false &&
    h.recovery_producer_only_enabled===false;
}
export async function readConcurrentRunnerReady(fetcher=fetch) {
  try {
    const r=await fetcher("https://pipeline.chicagoshining.com/health", {
      headers:{Accept:"application/json","Cache-Control":"no-cache"},redirect:"manual",signal:AbortSignal.timeout(4000)
    });
    return r.ok && concurrentRunnerReady(await r.json());
  } catch { return false; }
}
// The physical renderer is authoritative for its separately approved ceiling.
export const CONCURRENT_RENDER_MAX = 3;
export function concurrentRendererSlots(h) {
  const c=h?.remotionExecutionCapacity;
  if(h?.ok!==true || h.admissionFence?.admissionClosed!==false ||
     c?.version!==1 || c.enabled!==true || ![2,CONCURRENT_RENDER_MAX].includes(c.configured) ||
     h.remotionMaxConcurrent!==c.configured || !Number.isSafeInteger(c.reserved) ||
     c.reserved<0 || c.reserved>c.configured || !Number.isSafeInteger(c.available) ||
     c.available<0 || c.available>c.configured-c.reserved ||
     (c.exclusive!==false && !(c.exclusive===true && c.available===0))) return null;
  return c.available;
}
// Distinguish an authoritative zero from an unavailable observation. The
// same exact live predicates remain mandatory; never use cached capacity.
// One bounded retry on transport/429/5xx only, not on a valid refusal.
// Workers on the deployed compatibility date reject redirect:"error" before I/O.
// Manual mode never follows redirects; all non-2xx responses still fail closed.
export async function readConcurrentCapacity({fetcher=fetch,runnerUrl="https://pipeline.chicagoshining.com",timeoutMs=8000}={}) {
  const refused=(source,reason)=>({busy:true,available:0,activeCount:null,source,reason});
  async function read(url,kind) {
    for(let attempt=0;attempt<2;attempt++){
      try {
        const response=await fetcher(url,{
          headers:{Accept:"application/json","Cache-Control":"no-cache"},
          redirect:"manual",signal:AbortSignal.timeout(timeoutMs)
        });
        if(!response.ok){
          if(attempt===0&&(response.status===429||response.status>=500))continue;
          return {reason:kind+"_health_http_"+(Number.isSafeInteger(response.status)?response.status:"unknown")};
        }
        let health;
        try{health=await response.json()}catch{return {reason:kind+"_health_invalid_json"}}
        return {health};
      }catch(error){
        if(attempt===0)continue;
        return {reason:kind+"_health_"+(error?.name==="TimeoutError"||error?.name==="AbortError"?"timeout":"transport")};
      }
    }
    return {reason:kind+"_health_unavailable"};
  }
  const base=String(runnerUrl||"").trim().replace(/\/+$/,"");
  if(!base)return refused("runner_trial_unverified","runner_health_unconfigured");
  const runner=await read(base+"/health","runner");
  if(runner.reason)return refused("runner_trial_unverified",runner.reason);
  if(!concurrentRunnerReady(runner.health))return refused("runner_trial_unverified","runner_health_contract_rejected");
  const renderer=await read("https://render.chicagoshining.com/health","renderer");
  if(renderer.reason)return refused("health_unverified",renderer.reason);
  const available=concurrentRendererSlots(renderer.health);
  if(available===null)return refused("health_unverified","renderer_health_contract_rejected");
  return {busy:available===0,available,activeCount:renderer.health.remotionActiveRenders??null,source:"execution_capacity",reason:available===0?"renderer_capacity_zero":null};
}
export function concurrentRenderTrial(env) {
  return env?.STUDIO_CONCURRENT_RENDER_TRIAL === "true";
}
async function read(bucket) {
  const obj=await bucket.get(RENDER_REFILL_LEASE);
  if(!obj)return null;
  const value=await obj.json();
  if(!obj.etag || !value || typeof value.owner!=="string" ||
     !Number.isSafeInteger(value.expires_at)) throw Error("render_refill_lease_unverified");
  return {...value,etag:obj.etag};
}
async function write(bucket, old, value) {
  return bucket.put(RENDER_REFILL_LEASE,JSON.stringify(value),{
    onlyIf:old?{etagMatches:old.etag}:{etagDoesNotMatch:"*"},
    httpMetadata:{contentType:"application/json"},
  });
}
export async function withRenderRefill(bucket, run, {now=Date.now,owner=crypto.randomUUID()}={}) {
  if(!bucket?.get||!bucket?.put)return {admitted:false,reason:"render_refill_lease_unavailable"};
  let held=false;
  try {
    const old=await read(bucket);
    if(old && old.expires_at>now())return {admitted:false,reason:"render_refill_coalesced"};
    held=Boolean(await write(bucket,old,{owner,expires_at:now()+TTL}));
    if(!held)return {admitted:false,reason:"render_refill_coalesced"};
    const assertOwned=async()=>{
      const current=await read(bucket);
      if(!current||current.owner!==owner||current.expires_at<=now())
        throw Error("render_refill_lease_lost");
      // Renew only immediately before an admission, not on a timer.
      if(!await write(bucket,current,{owner,expires_at:now()+TTL}))
        throw Error("render_refill_lease_lost");
    };
    return await run(assertOwned);
  }catch{
    return {admitted:false,reason:"render_refill_unverified"};
  }finally{
    if(held)try{
      const current=await read(bucket);
      if(current?.owner===owner)await write(bucket,current,{owner,expires_at:0});
    }catch{/* Let the wake lease expire; never delete a successor. */}
  }
}
export async function fillRenderSlots({capacity,admitOne,assertOwned,maxStarts=3}) {
  const starts=[],seen=new Set();
  let last=null;
  for(let i=0;i<Math.min(3,maxStarts);i++){
    await assertOwned();
    const observation=await capacity();
    const slots=typeof observation==="object"&&observation!==null?observation.available:observation;
    if(!Number.isSafeInteger(slots)||slots<1||slots>3){
      last={admitted:false,reason:"render_capacity_unavailable",
        capacity_reason:typeof observation?.reason==="string"?observation.reason:"capacity_invalid_or_zero"};
      break;
    }
    // Admission is sequential; the host must reserve each job atomically.
    // Re-read capacity and fair order after every saved receipt.
    last=await admitOne(assertOwned);
    const job=last?.started?.details?.run?.job_id;
    if(last?.admitted!==true||typeof job!=="string"||!job||seen.has(job))break;
    seen.add(job);starts.push(last);
  }
  return starts.length
    ? {...starts[0],admitted_count:starts.length,admissions:starts.map(x=>({head:x.head,job_id:x.started.details.run.job_id})),refill_stop:last?.reason||null}
    : (last||{admitted:false,reason:"no_render_started"});
}
