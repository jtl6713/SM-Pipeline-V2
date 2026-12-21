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
const root=path.resolve('services/remotion-renderer');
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
 const startRenderer=()=>spawn(process.execPath,['--require',path.join(__dirname,'cgroup-ram.cjs'),'render-server.js'],{cwd:root,stdio:['ignore','ignore','ignore'],env:{
  PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',PORT:String(port),
  STUDIO_R5_CALLBACK_URL:'http://127.0.0.1:'+callbackPort+'/fixture',
  STUDIO_R5_CALLBACK_SECRET:callbackToken,REMOTION_ADMISSION_TOKEN:token,
  REMOTION_CLEANUP_TOKEN:cleanup,REMOTION_MAX_CONCURRENT:'3',REMOTION_RESOURCE_CAPACITY_TRIAL:'1',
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
  let reason='';
  const capacity=await until(async()=>{
    const r=await request('/internal/render-capacity',undefined,token);
    assert.equal(r.status,200);
    const m=r.data;
    assert.equal(m.execution.enabled,true);
    assert.equal(m.execution.configured,3);
    assert.equal(m.execution.reserved,0);
    if(reason!==m.execution.reason){reason=m.execution.reason;console.log("Capacity",reason,m.sample?.freeDisk,m.sample?.freeMemory);}
    if(!m.execution.available)return null;
    assert.equal(m.execution.available,1);
    assert.ok(m.sample.freeMemory>0 && m.sample.freeMemory<=5*1024**3);
    return m;
  },30000);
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
  console.log("LOW_RAM_RENDER_PASS", JSON.stringify({freeBytes:capacity.sample.freeMemory,configured:capacity.execution.configured,available:capacity.execution.available,completed:completed.status,mp4Bytes:before.length}));
 }finally{
  child.kill('SIGTERM');
  await new Promise(resolve=>callback.close(resolve));
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;callback.close()});
