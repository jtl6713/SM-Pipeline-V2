// #3159 capacity restoration: independent non-provider maintenance owners.
// Never resurrect the broad legacy publisher. Only the existing canonical
// production/asset adapters may mutate, with their own request-level guards.
const PREFIX="studio/state/normal-capacity-maintenance-v1/";
const LEASE_MS=30*60*1000; // longer than the scheduled Worker execution ceiling
const LANES=new Set(["ideas","assets","matching","quality","factory-preflight","predue","finished-video","facebook-saved-finish","published-reservation-recovery","candidate-media-watch","efficiency","efficiency-judy"]);
export function normalCapacityMaintenancePlan({cron,scheduledMs,nowMs=Date.now(),active,paused,canonical,circuitOpen,disabled=false}={}){
  if(disabled||active!==false||paused!==false||canonical!==true||circuitOpen!==false||
     !Number.isFinite(scheduledMs)||!Number.isFinite(nowMs)||scheduledMs>nowMs||nowMs-scheduledMs>=60000)return [];
  const minute=new Date(scheduledMs).getUTCMinutes();
  if(cron==="*/5 * * * *"&&minute%5===0)return [{lane:"ideas",refill:minute===0}];
  if(cron!=="* * * * *")return [];
  if(minute%5===1)return [{lane:"assets"}];
  if(minute%5===3)return [{lane:"matching"}];
  return [];
}
export async function runNormalCapacityMaintenance(bucket,lane,execute,{now=Date.now,owner=()=>crypto.randomUUID(),healthy=()=>true}={}){
  if(!LANES.has(lane)||!bucket?.get||!bucket?.put||typeof execute!=="function"||!healthy())return {status:"unavailable"};
  const key=PREFIX+lane+".json",token=owner(),at=now();
  if(!Number.isFinite(at)||!token)return {status:"unavailable"};
  const old=await bucket.get(key);
  let prior=null;
  if(old){
    prior=JSON.parse(await old.text());
    if(!prior||!Number.isFinite(prior.expires_ms)||!(prior.owner===null||typeof prior.owner==="string"))return {status:"unavailable"};
    if(prior.owner&&prior.expires_ms>at)return {status:"busy"};
  }
  const value={owner:token,expires_ms:at+LEASE_MS};
  const claimed=await bucket.put(key,JSON.stringify(value),{onlyIf:old?{etagMatches:old.etag}:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"}});
  if(!claimed)return {status:"busy"};
  let completed=false,callbackStarted=false;
  try{
    const check=await bucket.get(key);
    if(!check||JSON.stringify(JSON.parse(await check.text()))!==JSON.stringify(value)||!healthy())return {status:"unavailable"};
    const started=now();
    callbackStarted=true;
    const result=await execute();
    completed=true;
    return {status:"returned",duration_ms:Math.max(0,now()-started),result};
  }finally{
    // On ambiguous exceptions keep the lease until expiry. Never immediately
    // replay work whose downstream request/runner receipt might have committed.
    // Candidate-media-watch can lose its scheduling window after the CAS
    // but BEFORE executing anything. Only this proven unstarted case may
    // release its own exact token; a started ambiguous callback still holds.
    if(completed||(lane==="candidate-media-watch"&&!callbackStarted)){
      const check=await bucket.get(key);
      if(check&&JSON.parse(await check.text())?.owner===token)
        await bucket.put(key,JSON.stringify({owner:null,expires_ms:0}),{onlyIf:{etagMatches:check.etag},httpMetadata:{contentType:"application/json"}});
    }
  }
}

// Existing verified recovery and technical preflight use separate leases so
// neither can be starved by the other or by publication/MAE work.
export function normalCapacityQualityPlan({cron,scheduledMs,nowMs=Date.now(),active,paused,canonical,circuitOpen,disabled=false}={}){
  if(disabled||active!==false||paused!==false||canonical!==true||circuitOpen!==false||
    cron!=="* * * * *"||!Number.isFinite(scheduledMs)||!Number.isFinite(nowMs)||scheduledMs>nowMs||nowMs-scheduledMs>=60000)return [];
  const minute=new Date(scheduledMs).getUTCMinutes();
  if(minute%5===2)return ["quality"];
  if(minute%5===4)return ["factory-preflight"];
  return [];
}
