'use strict';
// Read-only exact receipt observation. Never call admission.read (it creates
// the directory), execute a render, or infer retry authority from absence.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const targets={10796:'1cd5db42-e78c-419b-8d2b-18eaca1845f9',10797:'3dc4b343-c8d7-4935-beeb-3a05b04d7b9a',10798:'3ce66090-9cd9-4aa0-b56f-d5512ec9265c',10799:'a7b9c0e5-86dc-480c-9b74-8802d5be9ddc'};
const expectedJobs={10796:'job-20261222145922-f7d9ea58-1e131a5f65977ebf39171d395b45e28e'};
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const same=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
const job=/^job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}$/;
const filename=/^managed-v1-job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}-[a-f0-9]{32}\.mp4$/;
const digest=/^[a-f0-9]{64}$/;
function plainDir(p){
  const s=fs.lstatSync(p);
  if(!s.isDirectory()||s.isSymbolicLink()||!same(fs.realpathSync(p),p))throw Error('directory_unverified');
}
function read(root,dir,key){
  const d=path.join(root,dir);
  try{plainDir(d);}catch(e){if(e.code==='ENOENT')return {state:'directory_absent'};throw e;}
  const f=path.join(d,sha(key)+'.json');
  let s;try{s=fs.lstatSync(f);}catch(e){if(e.code==='ENOENT')return {state:'absent'};throw e;}
  if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1||s.size<1||s.size>4096||!same(fs.realpathSync(f),f))throw Error('receipt_unverified');
  const bytes=fs.readFileSync(f);
  if(bytes.length!==s.size||bytes.length>4096)throw Error('receipt_changed');
  const again=fs.lstatSync(f);
  if(again.ino!==s.ino||again.size!==s.size||again.mtimeMs!==s.mtimeMs||again.ctimeMs!==s.ctimeMs)throw Error('receipt_changed');
  return {state:'present',value:JSON.parse(bytes.toString('utf8'))};
}
function observe(root,output,claim,health){
  const result={output,admission:'unverified',attempts:null,render_start:null,terminal:'unverified',live_status:'unverified'};
  try{
    const a=read(root,'selected-photo-render-admission-v1',claim);
    if(a.state!=='present')return {...result,admission:a.state};
    const v=a.value;
    if(v.schema!==1||v.claim!==claim||!digest.test(v.digest)||!job.test(v.jobId)||!filename.test(v.filename)||!v.filename.startsWith('managed-v1-'+v.jobId+'-')||![undefined,1].includes(v.recoveryProtocol))return result;
    if(expectedJobs[output] && v.jobId!==expectedJobs[output])return {...result,admission:'job_conflict'};
    result.admission='present';
    result.job_id=v.jobId;
    result.recovery_protocol=v.recoveryProtocol===1?1:0;
    if(v.recoveryProtocol===1){
      let attempts=0,start=false;
      for(const k of ['attempt-1','attempt-2','attempt-3','render-start']){
        const r=read(root,'selected-photo-render-admission-v1','execution-v1:'+claim+':'+k);
        if(r.state==='absent')continue;
        const x=r.value;
        if(r.state!=='present'||x.schema!==1||x.claim!==claim||x.jobId!==v.jobId||x.digest!==v.digest||x.kind!==k||!Number.isSafeInteger(x.pid)||x.pid<1||!Number.isSafeInteger(x.at)||x.at<1)throw Error('execution_unverified');
        if(k==='render-start'){start=true;}else{if(k!=='attempt-'+(attempts+1))throw Error('attempt_gap');attempts++;}
      }
      result.attempts=attempts;result.render_start=start;
    }
    const t=read(root,'selected-photo-terminal-journal-v1',v.jobId);
    if(t.state==='present'){
      const x=t.value;
      if(x.schema===1&&x.claim===claim&&x.jobId===v.jobId&&x.filename===v.filename&&x.admissionDigest===v.digest&&
        ((x.status==='failed'&&x.artifact===null)||(x.status==='completed'&&x.artifact&&Number.isSafeInteger(x.artifact.bytes)&&x.artifact.bytes>1000&&digest.test(x.artifact.sha256)))){result.terminal=x.status;if(x.status==='completed'){result.artifact_sha256=x.artifact.sha256;result.artifact_bytes=x.artifact.bytes;}}
    }else result.terminal=t.state;
    const listed=Array.isArray(health?.remotionJobs)?health.remotionJobs.filter(j=>j.jobId===v.jobId):null;
    if(listed&&listed.length===0)result.live_status='not_listed';
    if(listed&&listed.length===1&&['preparing','queued','rendering','running','completed','failed','pending','processing','cancelled','canceled'].includes(listed[0].status))result.live_status=listed[0].status;
    return result;
  }catch{return result;}
}
async function main(){
 if(process.argv.includes('--fixture')){
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'claim-receipt-fixture-'));
  try{
    const claim=targets[10797],dir=path.join(root,'selected-photo-render-admission-v1');
    assert.equal(observe(root,10797,claim,{}).admission,'directory_absent');assert.equal(fs.existsSync(dir),false);
    fs.mkdirSync(dir);assert.equal(observe(root,10797,claim,{}).admission,'absent');
    const id='job-20261215000000-12345678-1234567890abcdef1234567890abcdef';
    const v={schema:1,claim,digest:'a'.repeat(64),jobId:id,filename:'managed-v1-'+id+'-'+ 'b'.repeat(32)+'.mp4',recoveryProtocol:1};
    const f=path.join(dir,sha(claim)+'.json');fs.writeFileSync(f,JSON.stringify(v));
    const r=observe(root,10797,claim,{remotionJobs:[{jobId:id,status:'completed'}]});
    assert.equal(r.admission,'present');assert.equal(r.attempts,0);assert.equal(r.live_status,'completed');assert.equal(r.terminal,'directory_absent');
    fs.writeFileSync(f,JSON.stringify({...v,claim:'wrong'}));assert.equal(observe(root,10797,claim,{}).admission,'unverified');
    // An otherwise valid admission for the wrong original job is not evidence.
    const active=targets[10796],activeFile=path.join(dir,sha(active)+'.json');
    fs.writeFileSync(activeFile,JSON.stringify({...v,claim:active}));
    assert.equal(observe(root,10796,active,{}).admission,'job_conflict');
    const activeJob=expectedJobs[10796],activeName='managed-v1-'+activeJob+'-'+ 'b'.repeat(32)+'.mp4';
    fs.writeFileSync(activeFile,JSON.stringify({...v,claim:active,jobId:activeJob,filename:activeName}));
    const terminalDir=path.join(root,'selected-photo-terminal-journal-v1');fs.mkdirSync(terminalDir);
    fs.writeFileSync(path.join(terminalDir,sha(activeJob)+'.json'),JSON.stringify({schema:1,claim:active,jobId:activeJob,filename:activeName,admissionDigest:v.digest,status:'completed',artifact:{sha256:'c'.repeat(64),bytes:2000}}));
    const verified=observe(root,10796,active,{});assert.equal(verified.terminal,'completed');assert.equal(verified.artifact_sha256,'c'.repeat(64));assert.equal(verified.artifact_bytes,2000);
    console.log('VENICE_RENDER_JOURNAL_FIXTURE=PASS');
  }finally{fs.rmSync(root,{recursive:true,force:true});}
  return;
 }
 const root=path.resolve('D:\\Content Creation\\ChicagoShining Pipeline\\Services\\Remotion_Renderer');
 plainDir(root);
 let h=null;try{const r=await fetch('http://127.0.0.1:3333/health',{redirect:'error',signal:AbortSignal.timeout(8000)});if(r.ok)h=await r.json();}catch{}
 for(const [n,c] of Object.entries(targets))console.log('VENICE_RENDER_JOURNAL='+JSON.stringify(observe(root,Number(n),c,h)));
}
main().catch(()=>{console.error('CLAIM_RECEIPT_OBSERVATION_UNAVAILABLE');process.exitCode=1;});
