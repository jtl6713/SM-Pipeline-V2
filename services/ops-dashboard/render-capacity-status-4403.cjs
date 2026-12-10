'use strict';
// Authenticated host-only Ops snapshot. No scheduler, queue or deployment writes.
const os=require('node:os');
const fs=require('node:fs/promises');
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
const reasonCodes=new Set(['capacity_available','configured_capacity','cpu_pressure','memory_pressure','disk_pressure','cpu_budget','telemetry_unavailable_or_stale','admission_fenced','capacity_unverified','legacy_exclusive_execution','memory_failure_cooldown']);
function cpuTotals(host){
  return host.cpus().reduce((a,c)=>{for(const [key,v] of Object.entries(c.times)){a.total+=v;if(key==='idle')a.idle+=v;}return a;},{total:0,idle:0});
}
function summarizeHealth(h,now=Date.now()){
  if(h?.ok!==true)return {status:'unavailable'};
  const trial=h.remotionExecutionCapacity;
  let capacity=null;
  if(trial?.enabled===true){
    const cap=count(trial.configured),reserved=count(trial.reserved),available=count(trial.available);
    if(trial.version===1&&cap>=1&&cap<=3&&reserved!==null&&available!==null&&available<=Math.max(0,cap-reserved))
      capacity={mode:'resource_aware',configured:cap,reserved,available:h.admissionFence?.admissionClosed===true?0:available,
        reason:h.admissionFence?.admissionClosed===true?'admission_fenced':reasonCodes.has(trial.reason)?trial.reason:'capacity_unverified'};
  }else if(!trial||trial.enabled===false){
    capacity={mode:'legacy',configured:count(h.remotionMaxConcurrent),reserved:null,available:null,reason:'legacy_no_verified_execution_slots'};
  }
  // Aggregate only; historical timestamps are not measured render durations.
  const spans=(Array.isArray(h.remotionJobs)?h.remotionJobs:[]).slice(-1000).filter(j=>j?.status==='completed')
    .map(j=>({end:Date.parse(j.updatedAt),seconds:(Date.parse(j.updatedAt)-Date.parse(j.createdAt))/1000}))
    .filter(x=>Number.isFinite(x.end)&&x.end<=now&&x.end>=now-3600000&&x.seconds>0&&x.seconds<86400);
  const durations=spans.map(x=>x.seconds).sort((a,b)=>a-b);
  return {status:'observed',capacity,active:count(h.remotionActiveRenders),preparing:count(h.remotionPreparingJobs),
    queued:count(h.remotionQueuedRenders),inFlight:count(h.remotionInFlightJobs),
    completedObservedLastHour:durations.length,
    medianCreatedToUpdatedSeconds:durations.length?Math.round(durations[Math.floor((durations.length-1)/2)]):null};
}
function createSnapshot({host=os,statfs=fs.statfs,readHealth,now=Date.now}={}){
  let previous=null,inFlight=null,cached=null,cachedAt=0;
  async function collect(runtimePath){
    const time=now(),totals=cpuTotals(host);
    let cpuPercent=null;
    if(previous){const dt=totals.total-previous.total,di=totals.idle-previous.idle;
      if(dt>0&&di>=0&&di<=dt)cpuPercent=Math.round(100*(1-di/dt));}
    previous=totals;
    const [disk,health]=await Promise.all([
      runtimePath?Promise.resolve().then(()=>statfs(runtimePath)).catch(()=>null):null,
      Promise.resolve().then(()=>readHealth()).catch(()=>null),
    ]);
    return {sampledAt:new Date(time).toISOString(),logicalCpu:count(host.cpus().length),
      cpuPercent,totalMemoryBytes:finite(host.totalmem()),freeMemoryBytes:finite(host.freemem()),
      freeDiskBytes:disk?finite(Number(disk.bavail)*Number(disk.bsize)):null,
      totalDiskBytes:disk?finite(Number(disk.blocks)*Number(disk.bsize)):null,
      renderer:summarizeHealth(health,time),queueAuthority:'Studio Operations canonical queue; host queue counts are physical only'};
  }
  return async runtimePath=>{
    if(cached&&now()-cachedAt<5000)return cached;
    if(inFlight)return inFlight;
    inFlight=collect(runtimePath).then(result=>{cached=result;cachedAt=now();return result;})
      .finally(()=>{inFlight=null;});
    return inFlight;
  };
}
async function readLocalRendererHealth(){
  const r=await fetch('http://127.0.0.1:3333/health',{redirect:'error',signal:AbortSignal.timeout(2500)});
  if(!r.ok||!r.body)return null;
  const reader=r.body.getReader();let length=0,chunks=[];
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;
      if(length>2*1024*1024)return null;chunks.push(Buffer.from(value));}
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }finally{await reader.cancel().catch(()=>{});}
}
module.exports={summarizeHealth,createSnapshot,readLocalRendererHealth};
