'use strict';
// Hosted CI or guarded Windows scratch instance; no production credentials or callback.
const assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process');
const {createServer}=require('node:http');
const {randomBytes,randomUUID,createHash}=require('node:crypto');
const {setTimeout:sleep}=require('node:timers/promises');
const {performance}=require('node:perf_hooks');
const fs=require('node:fs/promises');
const path=require('node:path');
const win=process.platform==='win32';
const root=win?path.resolve(process.env.QA4403_FIXTURE_ROOT||'.'):path.resolve(__dirname,'../../services/remotion-renderer');
const scratch=path.dirname(path.dirname(root));
const token=randomBytes(32).toString('hex');
const callbackToken=randomBytes(32).toString('hex');
const receipts=[];
const callback=createServer((req,res)=>{
  if(req.method!=='POST'||req.headers.authorization!=='Bearer '+callbackToken){res.writeHead(403);res.end();return;}
  let raw='';req.on('data',chunk=>{raw+=chunk;if(raw.length>65536)req.destroy()});
  req.on('end',()=>{try{receipts.push(JSON.parse(raw));res.writeHead(200);res.end('ok')}catch{res.writeHead(400);res.end()}});
});
const listen=async server=>{await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});return server.address().port};
async function main(){
  if(win){assert.equal(process.env.QA4403_WINDOWS_ISOLATED,'1');assert.match(path.basename(scratch),/^issue4403-fixture-[a-f0-9]{32}$/);assert.equal(path.basename(root),'remotion-renderer');assert.equal(path.basename(path.dirname(root)),'services');}else{assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(process.env.CI,'true');assert.equal(process.platform,'linux');}
  const checkProductionFence=async()=>{if(!win)return;const resp=await fetch('http://127.0.0.1:3333/health',{signal:AbortSignal.timeout(3000),redirect:'error'});const h=await resp.json();assert.ok(resp.ok&&h.ok&&h.admissionFence.admissionClosed&&h.admissionFence.activeAcceptedOperations===0&&h.admissionFence.remainingMs>15000&&h.remotionActiveRenders===0&&h.remotionPreparingJobs===0&&h.remotionQueuedRenders===0,'production isolation fence unavailable')};
  await checkProductionFence();
  const callbackPort=await listen(callback),reservation=createServer(),port=await listen(reservation);
  await new Promise(ok=>reservation.close(ok));
  const origin='http://127.0.0.1:'+port;
  // Deliberately construct, rather than inherit, the renderer environment.
  const child=spawn(process.execPath,['render-server.js'],{cwd:root,stdio:['ignore','ignore','ignore'],env:{
    PATH:process.env.PATH,HOME:win?scratch:process.env.HOME,CI:'true',PORT:String(port),
    ...(win?{SystemRoot:process.env.SystemRoot,COMSPEC:process.env.COMSPEC||process.env.ComSpec,PATHEXT:process.env.PATHEXT,USERPROFILE:scratch,LOCALAPPDATA:scratch,APPDATA:scratch,TEMP:path.join(scratch,'tmp'),TMP:path.join(scratch,'tmp'),REMOTION_TEMP_PROFILE_ROOT:path.join(scratch,'tmp'),npm_config_cache:path.join(scratch,'npm-cache'),npm_config_offline:'true',REMOTION_PRIVATE_RENDER_TEMP:'1'}:{}),
    PIPELINE_RUNNER_INTERNAL_URL:'http://127.0.0.1:'+callbackPort,
    STUDIO_R5_CALLBACK_URL:'http://127.0.0.1:'+callbackPort+'/fixture',
    STUDIO_R5_CALLBACK_SECRET:callbackToken,REMOTION_ADMISSION_TOKEN:token,
    REMOTION_CLEANUP_TOKEN:randomBytes(32).toString('hex'),
    REMOTION_MAX_CONCURRENT:'3',REMOTION_RESOURCE_CAPACITY_TRIAL:'1'
  }});
  const request=async(route,body,claim)=>{
    const r=await fetch(origin+route,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'}),...(claim?{'X-Studio-Render-Claim':claim}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(10000)});
    return {status:r.status,data:await r.json()};
  };
  const until=async(fn,ms)=>{const end=performance.now()+ms;while(performance.now()<end){assert.equal(child.exitCode,null,'renderer exited');const v=await fn();if(v)return v;await sleep(250)}throw Error('bounded wait expired')};
  const cap=async()=>{const r=await request('/internal/render-capacity');assert.equal(r.status,200);return r.data};
  const ready=async(n)=>{
    let last;
    try{return await until(async()=>{last=await cap();return last.execution.reserved===0&&last.execution.available>=n?last:null},45000)}
    catch(e){console.log('4403_CAPACITY_BLOCKED='+JSON.stringify({requested:n,execution:last?.execution,sample:last?.sample,reason:last?.recommendation?.reason}));throw Error('unchanged host capacity floor not satisfied; no forced admission')}
  };
  const submit=async()=>{
    const claim=randomUUID(),body={compositionId:'ARM-SMOKE',artifactLifecycle:1,filename:'fixture.mp4'};
    const r=await request('/render',body,claim);
    assert.equal(r.status,200,JSON.stringify({status:r.status,error:r.data.error}));assert.equal(r.data.accepted,true);
    const url=new URL(r.data.renderUrl);assert.equal(url.origin,origin);
    assert.match(r.data.jobId,/^job-[A-Za-z0-9_-]+$/);
    const name=path.basename(url.pathname);assert.ok(name.startsWith('managed-v1-'+r.data.jobId+'-'));
    return {claim,id:r.data.jobId,name,body};
  };
  const batch=async(n)=>{
    await checkProductionFence();
    const before=await ready(n);
    const t=performance.now(), jobs=[];
    // Start distinct requests together; the production reservation code still decides admission.
    const result=await Promise.allSettled(Array.from({length:n},()=>submit()));
    for(const r of result)if(r.status==='fulfilled')jobs.push(r.value);
    // If the second admission legitimately defers, retain accepted jobs and finish observing them.
    const admissionErrors=result.filter(r=>r.status==='rejected');
    assert.equal(new Set(jobs.map(x=>x.id)).size,jobs.length);
    let overlap=false,peakActive=0,peakPhysical=0,physicalEvidence=[],peakCpu=0,minRam=Number.MAX_SAFE_INTEGER,sampleCount=0;
    const finished=new Map();
    await until(async()=>{
      await checkProductionFence();
      const h=(await request('/health')).data,c=await cap();
      if(c.sample){sampleCount++;minRam=Math.min(minRam,c.sample.freeMemory);if(typeof c.sample.cpuBusy==='number')peakCpu=Math.max(peakCpu,c.sample.cpuBusy)}
      const active=h.remotionJobs.filter(j=>jobs.some(x=>x.id===j.jobId)&&j.status==='rendering'&&j.holdsRemotionSlot).length;
      peakActive=Math.max(peakActive,active);assert.ok(h.remotionActiveRenders<=3);
      if(n>1&&active===n&&h.remotionActiveRenders===n)overlap=true;
      const statuses=await Promise.all(jobs.filter(j=>!finished.has(j.id)).map(async j=>({id:j.id,data:(await request('/status/'+j.id)).data})));
      const live=statuses.filter(x=>x.data.jobId===x.id&&x.data.status==='rendering'&&x.data.holdsRemotionSlot&&Number.isSafeInteger(x.data.childPid)&&x.data.childPid>0).filter(x=>{try{process.kill(x.data.childPid,0);return true}catch{return false}});
      const confirmation=(await request('/health')).data;
      const stable=live.filter(x=>confirmation.remotionJobs.some(j=>j.jobId===x.id&&j.status==='rendering'&&j.holdsRemotionSlot)).filter(x=>{try{process.kill(x.data.childPid,0);return true}catch{return false}});
      const physical=new Set(stable.map(x=>x.data.childPid)).size;
      if(physical>peakPhysical){peakPhysical=physical;physicalEvidence=stable.map(x=>({jobId:x.id,pid:x.data.childPid,observedAt:new Date().toISOString()}));}
      for(const j of jobs){if(finished.has(j.id))continue;const s=await request('/status/'+j.id);assert.equal(s.status,200);assert.equal(s.data.filename,j.name);if(['completed','failed'].includes(s.data.status))finished.set(j.id,s.data.status)}
      return finished.size===jobs.length&&c.execution.reserved===0;
    },240000);
    const elapsed=(performance.now()-t)/1000;
    console.log('4403_BATCH='+JSON.stringify({requested:n,accepted:jobs.length,admissionErrors:admissionErrors.map(r=>String(r.reason)),seconds:elapsed,peakActive,peakPhysical,physicalEvidence,overlap,sampleCount,peakCpu,minRam,initialRam:before.sample.freeMemory}));
    for(const j of jobs){
      assert.equal(finished.get(j.id),'completed','synthetic render failed');
      const file=path.join(root,'out',j.name), bytes=await fs.readFile(file);
      const hash=createHash('sha256').update(bytes).digest('hex');
      const proof=await request('/internal/terminal-proof/'+j.id,undefined,j.claim);
      assert.equal(proof.status,200);assert.equal(proof.data.claim_id,j.claim);assert.equal(proof.data.job_id,j.id);
      assert.equal(proof.data.status,'completed');assert.equal(proof.data.artifact.sha256,hash);assert.equal(proof.data.artifact.size_bytes,bytes.length);
      const v=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=codec_name,width,height,nb_read_frames,r_frame_rate','-of','json',file],{encoding:'utf8',timeout:30000})).streams[0];
      assert.equal(v.codec_name,'h264');assert.equal(v.width,1080);assert.equal(v.height,1920);assert.equal(Number(v.nb_read_frames),15);assert.equal(v.r_frame_rate,'30/1');
      execFileSync('ffmpeg',['-v','error','-xerror','-i',file,'-map','0:v:0','-f','null','-'],{timeout:30000});
      await until(async()=>receipts.some(r=>r.jobId===j.id&&r.status==='completed'),10000);
      assert.equal(receipts.filter(r=>r.jobId===j.id).length,1);
      console.log('4403_MEDIA='+JSON.stringify({jobId:j.id,sha256:hash,bytes:bytes.length,frames:15,codec:'h264',decode:'PASS',audio:'silent fixture'}));
    }
    assert.equal(admissionErrors.length,0,'one or more claims deferred; no overlap acceptance');
    assert.equal(jobs.length,n);assert.equal(peakActive,n,'actual simultaneous slot holders not observed');assert.equal(peakPhysical,n,'distinct live child PIDs not observed');
    if(n>1)assert.equal(overlap,true);
    return elapsed;
  };
  try{
    const h=await until(async()=>{try{return (await request('/health')).data}catch{return null}},30000);
    assert.equal(h.remotionMaxConcurrent,3);assert.equal(h.remotionExecutionCapacity.enabled,true);
    // Warm up identical composition before timing; interleave batch sizes to reduce order bias.
    const warmup=await batch(1);
    const observed={1:[],2:[],3:[]};
    const initial=await ready(1);
    console.log('4403_HOST='+JSON.stringify({logicalCpu:initial.sample.logicalCpu,freeMemory:initial.sample.freeMemory,freeDisk:initial.sample.freeDisk,configured:initial.execution.configured}));
    if(initial.sample.logicalCpu<6){
      for(const n of [1,2,2,1])observed[n].push(await batch(n));
      assert.equal(receipts.length,7);
      console.log('4403_ADAPTIVE_PARTIAL='+JSON.stringify({warmup,observed,configuredMax:3,physicalMaxVerified:2,reason:'host_cpu_budget_below_six',production:false,audioTested:false}));
      const limited=await ready(1);
      assert.ok(limited.sample.logicalCpu<6,'host CPU budget changed during benchmark');
      assert.equal(limited.execution.reserved,0);
      assert.ok(limited.execution.available<=Math.floor(limited.sample.logicalCpu/2),'CPU admission ceiling violated');
      assert.ok(limited.recommendation.effectiveCap<3,'third slot incorrectly offered on undersized host');
      console.log('4403_DUAL_AND_CPU_GUARD_PASS: physical triple NOT TESTED; production acceptance remains outstanding');
      return;
    }
    for(const n of (win?[1,2,3]:[1,2,3,3,2,1]))observed[n].push(await batch(n));
    assert.equal(receipts.length,win?7:13);
    const avg=n=>observed[n].reduce((a,b)=>a+b,0)/observed[n].length;
    console.log('4403_ISOLATED_TRIPLE_PASS='+JSON.stringify({warmup,observed,meanSeconds:{1:avg(1),2:avg(2),3:avg(3)},throughputRatio:{2:2*avg(1)/avg(2),3:3*avg(1)/avg(3)},realSimultaneousJobs:3,production:false,windowsHost:win,audioTested:false}));
  }finally{
    if(win){if(child.exitCode===null)execFileSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{timeout:10000,stdio:'ignore'});}else child.kill('SIGTERM');
    await new Promise(ok=>callback.close(ok));
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;callback.close()});
