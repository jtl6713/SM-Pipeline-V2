'use strict';
// Hosted runner only. No production credentials, source media or callback.
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {createServer}=require('node:http');
const {randomBytes,randomUUID,createHash}=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const {setTimeout:sleep}=require('node:timers/promises');
const token=randomBytes(32).toString('hex');
const owner=randomBytes(16).toString('hex');
const cleanup=randomBytes(32).toString('hex');
const callbackToken=randomBytes(32).toString('hex');
const root=path.resolve(__dirname);
let callbacks=0;
const callback=createServer((req,res)=>{
 if(req.method!=='POST'||req.headers.authorization!=='Bearer '+callbackToken){res.writeHead(403);res.end();return;}
 req.resume();req.on('end',()=>{callbacks++;res.writeHead(200);res.end('ok')});
});
async function listen(server){await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});return server.address().port;}
async function main(){
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.CI!=='true'||process.platform!=='linux')throw Error('hosted CI only');
 const callbackPort=await listen(callback);
 const reserve=createServer();
 const port=await listen(reserve);
 await new Promise(resolve=>reserve.close(resolve));
 const origin='http://127.0.0.1:'+port;
 const startRenderer=()=>spawn(process.execPath,['render-server.js'],{cwd:root,stdio:['ignore','ignore','ignore'],env:{
  PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',PORT:String(port),
  STUDIO_R5_CALLBACK_URL:'http://127.0.0.1:'+callbackPort+'/fixture',
  STUDIO_R5_CALLBACK_SECRET:callbackToken,REMOTION_ADMISSION_TOKEN:token,
  REMOTION_CLEANUP_TOKEN:cleanup,REMOTION_MAX_CONCURRENT:'1',
 }});
 let child=startRenderer();
 const request=async(route,body,secret,claim,expectedJob)=>{
  const r=await fetch(origin+route,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(secret?{Authorization:'Bearer '+secret}:{}),...(claim?{'X-Studio-Render-Claim':claim}:{}),...(expectedJob?{'X-Studio-Expected-Job':expectedJob}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(10000)});
  return {status:r.status,data:await r.json()};
 };
 async function until(fn,ms){const end=Date.now()+ms;while(Date.now()<end){if(child.exitCode!==null)throw Error('renderer exited');const v=await fn();if(v)return v;await sleep(250);}throw Error('bounded wait expired');}
 try{
  const health=await until(async()=>{try{const h=await request('/health');return h.status===200?h.data:null}catch{return null}},30000);
  assert.equal(health.cleanup.artifactLifecycleV1,true);
  assert.equal(health.admissionFence.version,1);
  assert.equal((await request('/admin/admission-fence',{action:'begin',owner})).status,403);
  assert.equal((await request('/admin/admission-fence',{action:'begin',owner},token)).status,200);
  assert.equal((await request('/render',{compositionId:'ARM-SMOKE',artifactLifecycle:1})).status,503);
  assert.equal((await request('/admin/admission-fence',{action:'end',owner},token)).status,200);
  assert.equal(health.selectedPhotoTerminalJournalV1,true);
  assert.equal(health.selectedPhotoTerminalProofV1,true);
  assert.equal(health.selectedPhotoInterruptedRecoveryV1,true);
  const claim=randomUUID();
  const body={compositionId:'ARM-SMOKE',artifactLifecycle:1,filename:'fixture.mp4'};
  const submitted=await request('/render',body,token,claim);
  assert.equal(submitted.status,200);assert.equal(submitted.data.accepted,true);
  const id=submitted.data.jobId;
  assert.match(id,/^job-[A-Za-z0-9_-]+$/);
  const url=new URL(submitted.data.renderUrl);
  assert.equal(url.origin,origin);
  const name=path.basename(url.pathname);
  assert.ok(name.startsWith('managed-v1-'+id+'-'));
  const fenced=await request('/admin/admission-fence',{action:'begin',owner},token);
  assert.equal(fenced.status,200);
  assert.equal((await request('/render',{compositionId:'ARM-SMOKE',artifactLifecycle:1})).status,503);
  const completed=await until(async()=>{
    const s=await request('/status/'+id);
    assert.notEqual(s.data.status,'failed','synthetic render failed');
    return s.data.status==='completed'?s.data:null;
  },240000);
  const drained=await until(async()=>{
    const h=await request('/health');
    return h.data.admissionFence.admittedOperationsDrained===true?h.data:null;
  },10000);
  assert.equal(drained.admissionFence.activeAcceptedOperations,0);
  const file=path.join(root,'out',name);
  const before=await fs.readFile(file);
  assert.ok(before.length>1000);assert.equal(before.subarray(4,8).toString(),'ftyp');
  const retained=await request('/cleanup/'+id,{filename:name},cleanup);
  assert.equal(retained.data.retained,true);assert.equal(retained.data.ok,false);
  assert.deepEqual(await fs.readFile(file),before);
  assert.equal(completed.filename,name);
  assert.equal((await request('/admin/admission-fence',{action:'end',owner},token)).status,200);
  await until(async()=>callbacks===1,10000);
  // Exercise the actual listener, not a mock limiter. Every rejected claim
  // consumes the fixed budget despite varying spoofed proxy/claim headers.
  const priorJobs=(await request('/health')).data.remotionJobs.length;
  let throttled=false;
  for(let i=0;i<65;i++){
    const r=await fetch(origin+'/render',{method:'POST',headers:{
      'Content-Type':'application/json','X-Studio-Render-Claim':'bad-'+i,
      'X-Forwarded-For':'192.0.2.'+(i+1)
    },body:JSON.stringify({artifactLifecycle:1}),redirect:'error',signal:AbortSignal.timeout(10000)});
    const data=await r.json();
    if(r.status===429){
      assert.equal(data.error,'render_admission_rate_limited');
      assert.ok(Number(r.headers.get('retry-after'))>0);
      throttled=true;break;
    }
    assert.equal(r.status,403);
  }
  assert.equal(throttled,true);
  // A throttled malformed body must not be parsed or launch work.
  const blocked=await fetch(origin+'/render',{method:'POST',headers:{
    'Content-Type':'application/json','X-Forwarded-For':'198.51.100.1'
  },body:'{',signal:AbortSignal.timeout(10000)});
  assert.equal(blocked.status,429);
  assert.equal((await request('/health')).data.remotionJobs.length,priorJobs);
  assert.equal((await request('/status/'+id)).status,200);
  console.log('REMOTION4090_RATE_LIMIT_PASS');
  // Restart the real isolated listener WITHOUT a controlled handoff archive.
  // The exact terminal journal, not an in-memory map, must recover the job.
  const exitedPid=child.pid;
  await new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM');});
  child=startRenderer();
  await until(async()=>{try{const h=await request('/health');return h.status===200?h.data:null}catch{return null}},30000);
  const restored=await request('/status/'+id);
  assert.equal(restored.status,200);
  assert.equal(restored.data.status,'completed');
  assert.equal(restored.data.filename,name);
  assert.equal(restored.data.privateTempChildExited,false);
  const proofRoute='/internal/terminal-proof/'+id;
  assert.equal((await request(proofRoute,undefined,undefined,claim)).status,403);
  assert.equal((await request(proofRoute,undefined,token,randomUUID())).status,409);
  const proof=await request(proofRoute,undefined,token,claim);
  assert.equal(proof.status,200);
  assert.deepEqual(proof.data,{ok:true,schema:'studio.selected-photo-terminal.1',claim_id:claim,
    job_id:id,filename:name,status:'completed',artifact:{sha256:createHash('sha256').update(before).digest('hex'),size_bytes:before.length}});
  assert.equal(restored.data.renderUrl,submitted.data.renderUrl);
  const replay=await request('/render',body,token,claim);
  assert.equal(replay.status,200);
  assert.equal(replay.data.jobId,id);
  assert.equal(replay.data.replayed,true);
  assert.equal(replay.data.status,'completed');
  assert.equal((await request('/health')).data.remotionJobs.length,1);
  assert.equal(callbacks,1);
  assert.deepEqual(await fs.readFile(file),before);
  const changed=await request('/render',{...body,fps:25},token,claim);
  assert.equal(changed.status,409);
  console.log('REMOTION4090_TERMINAL_RESTART_PASS');
  // Seed an exact durable admission interrupted before subprocess entry,
  // owned by the actual listener that was just stopped. Exercise recovery
  // through the real restarted HTTP server and actual render process.
  const recoveryClaim=randomUUID();
  const recoveryJob='job-20261206060000-12345678-'+randomBytes(16).toString('hex');
  const recoveryName='managed-v1-'+recoveryJob+'-'+randomBytes(16).toString('hex')+'.mp4';
  const {createAdmissionLedger}=require('./selected-photo-render-admission');
  const {createExecutionLedger}=require('./selected-photo-execution');
  const receipt=createAdmissionLedger(root).reserve(recoveryClaim,body,{jobId:recoveryJob,filename:recoveryName},{recoveryProtocol:1}).receipt;
  const first=createExecutionLedger(root,{pid:exitedPid,now:()=>Date.now()-60000}).begin(receipt);
  assert.equal(first.attempt,1);
  assert.equal((await request('/render',body,token,randomUUID(),recoveryJob)).status,409);
  assert.equal((await request('/render',{...body,fps:25},token,recoveryClaim,recoveryJob)).status,409);
  const resumed=await request('/render',body,token,recoveryClaim,recoveryJob);
  assert.equal(resumed.status,200);
  assert.equal(resumed.data.jobId,recoveryJob);
  assert.equal(resumed.data.resumed,true);
  assert.equal(resumed.data.renderUrl,origin+'/out/'+recoveryName);
  const replayResumed=await request('/render',body,token,recoveryClaim,recoveryJob);
  assert.equal(replayResumed.status,200);
  assert.equal(replayResumed.data.jobId,recoveryJob);
  await until(async()=>{
    const s=await request('/status/'+recoveryJob);
    assert.notEqual(s.data.status,'failed');
    return s.data.status==='completed'?s.data:null;
  },240000);
  await until(async()=>callbacks===2,10000);
  assert.equal((await request('/health')).data.remotionJobs.length,2);
  console.log('REMOTION4090_INTERRUPTED_RECOVERY_PASS');
  console.log('REMOTION3498_CANARY_PASS='+JSON.stringify({synthetic_render:true,managed_filename:true,admission_verified:true,output_retained:true,local_callback_only:true,production_deployed:false}));
 }finally{
  child.kill('SIGTERM');
  await new Promise(resolve=>callback.close(resolve));
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;callback.close()});
