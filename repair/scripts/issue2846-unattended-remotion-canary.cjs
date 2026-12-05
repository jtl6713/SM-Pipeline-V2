'use strict';
// Real renderer process, real MP4 on third attempt, isolated hosted CI only.
// The first two child exits are deterministic fixture faults, not real customer jobs.
const assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process');
const {createServer}=require('node:http');
const {randomBytes}=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {setTimeout:sleep}=require('node:timers/promises');
const root=path.resolve(__dirname,'../../services/remotion-renderer');
const owner=randomBytes(16).toString('hex'),token=randomBytes(32).toString('hex');
const callbackToken=randomBytes(32).toString('hex');
let callbacks=0,callbackBodies=[];
const callback=createServer((req,res)=>{
 if(req.method!=='POST'||req.headers.authorization!=='Bearer '+callbackToken){res.writeHead(403);res.end();return;}
 const chunks=[];req.on('data',c=>chunks.push(c));
 req.on('end',()=>{callbacks++;try{callbackBodies.push(JSON.parse(Buffer.concat(chunks)))}catch{};res.writeHead(200);res.end('ok')});
});
async function listen(s){await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve)});return s.address().port;}
async function main(){
 if(process.env.GITHUB_ACTIONS!=='true'||process.env.CI!=='true'||process.platform!=='linux')throw Error('hosted CI only');
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'2846-retry-fixture-'));
 const counter=path.join(tmp,'attempts');
 const real=execFileSync('which',['npx'],{encoding:'utf8'}).trim();
 assert.ok(path.isAbsolute(real));
 await fs.writeFile(path.join(tmp,'npx'),[
  '#!/bin/sh','set -eu','count=0',
  'if [ -f "$RETRY_FIXTURE_COUNTER" ]; then count=$(cat "$RETRY_FIXTURE_COUNTER"); fi',
  'count=$((count+1))','printf "%s" "$count" > "$RETRY_FIXTURE_COUNTER"',
  'if [ "$count" -lt 3 ]; then printf "synthetic transient read ECONNRESET\\n" >&2; exit 1; fi',
  'exec "$RETRY_FIXTURE_REAL_NPX" "$@"',''
 ].join('\n'),{mode:0o700});
 const callbackPort=await listen(callback),reserve=createServer(),port=await listen(reserve);
 await new Promise(resolve=>reserve.close(resolve));
 const origin='http://127.0.0.1:'+port;
 const child=spawn(process.execPath,['render-server.js'],{cwd:root,stdio:['ignore','ignore','ignore'],env:{
  PATH:tmp+path.delimiter+process.env.PATH,HOME:process.env.HOME,CI:'true',PORT:String(port),
  STUDIO_R5_CALLBACK_URL:'http://127.0.0.1:'+callbackPort+'/fixture',
  STUDIO_R5_CALLBACK_SECRET:callbackToken,REMOTION_ADMISSION_TOKEN:token,REMOTION_CLEANUP_TOKEN:randomBytes(32).toString('hex'),
  REMOTION_MAX_CONCURRENT:'1',RETRY_FIXTURE_COUNTER:counter,RETRY_FIXTURE_REAL_NPX:real
 }});
 const request=async(route,body,secret)=>{
  const r=await fetch(origin+route,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(secret?{Authorization:'Bearer '+secret}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(10000)});
  return {status:r.status,data:await r.json()};
 };
 async function until(fn,ms){const end=Date.now()+ms;while(Date.now()<end){if(child.exitCode!==null)throw Error('fixture renderer exited');const v=await fn();if(v)return v;await sleep(250);}throw Error('bounded wait expired');}
 try{
  await until(async()=>{try{return (await request('/health')).data.ok===true}catch{return false}},30000);
  // Exactly one initial admission. The fixture never issues resume, retry or rerender.
  const submit=await request('/render',{compositionId:'ARM-SMOKE',artifactLifecycle:1,filename:'fixture.mp4'});
  assert.equal(submit.status,200);assert.equal(submit.data.accepted,true);
  const id=submit.data.jobId;assert.match(id,/^job-[A-Za-z0-9_-]+$/);
  const observed=new Set();
  const completed=await until(async()=>{
    const {data:s}=await request('/status/'+id);
    assert.equal(s.jobId,id);
    assert.notEqual(s.status,'failed','unattended retry failed');
    if(s.nextRetryAt){
      observed.add(s.renderAttempts);
      assert.equal(s.retryDisposition,'transient');
      assert.equal(callbacks,0,'no callback before terminal result');
    }
    if(s.status==='completed')return s;
    assert.equal(callbacks,0);
    return null;
  },420000);
  assert.deepEqual([...observed].sort(),[1,2]);
  assert.equal(completed.renderAttempts,3);
  assert.equal(await fs.readFile(counter,'utf8'),'3');
  const name=path.basename(new URL(completed.renderUrl).pathname);
  assert.ok(name.startsWith('managed-v1-'+id+'-'));
  const mp4=await fs.readFile(path.join(root,'out',name));
  assert.ok(mp4.length>1000);assert.equal(mp4.subarray(4,8).toString(),'ftyp');
  await until(async()=>callbacks===1,10000);
  await sleep(500);
  assert.equal(callbacks,1);
  const h=(await request('/health')).data;
  assert.equal(h.remotionJobs.length,1);
  assert.equal(h.remotionJobs[0].jobId,id);
  assert.equal(h.remotionActiveRenders,0);
  console.log('REMOTION2846_UNATTENDED_PASS='+JSON.stringify({single_admission:true,transient_failures:2,attempts:3,same_job:true,real_mp4:true,terminal_callbacks:1,manual_retry_actions:0,customer_mutations:0}));
 }finally{
  child.kill('SIGTERM');
  await new Promise(resolve=>callback.close(resolve));
  await fs.rm(tmp,{recursive:true,force:true});
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1;callback.close()});
