'use strict';
// Dedicated, fixed-scope protected renderer maintenance. Generic console jobs
// never enter this supervisor or receive a longer timeout.
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const {spawn}=require('child_process');
const SCHEMA='studio.protected-remotion-maintenance.1';
const EXECUTION_MS=18*60*1000;
const CLEANUP_MS=90*1000;
const EXIT_GRACE_MS=20*1000;
const MODES=Object.freeze({
  'inactive': {flags:'',prior:'747fbfdec8b68a195004b82d6e59f251a88213c2',priorCap:1,targetCap:1,priorEnabled:false,targetEnabled:false},
  'legacy-owner': {flags:' -OwnerAssistedStop',prior:'747fbfdec8b68a195004b82d6e59f251a88213c2',priorCap:1,targetCap:1,priorEnabled:false,targetEnabled:false},
  'adaptive-two-owner': {flags:' -OwnerAssistedStop -AdaptiveTwoTrial',prior:'107ad3bae4af918f1269f2888d2233cb25f1da63',priorCap:1,targetCap:2,priorEnabled:false,targetEnabled:true},
  'adaptive-two-ops': {flags:' -AdaptiveTwoTrial',prior:'107ad3bae4af918f1269f2888d2233cb25f1da63',priorCap:1,targetCap:2,priorEnabled:false,targetEnabled:true},
  'adaptive-three': {flags:' -AdaptiveThreeTrial',prior:'92089794a6a2d6d9dfdf43a984c3e991e185ed59',priorCap:2,targetCap:3,priorEnabled:true,targetEnabled:true},
  'same-cap-three': {flags:' -SameCapThreeRelease',prior:'755f3e3934e5b594562b51319e1cb0529a8c68df',priorCap:3,targetCap:3,priorEnabled:true,targetEnabled:true}
});
const SOURCES=[
  'repair/scripts/issue2846-remotion-retry-cutover.ps1',
  'deploy/local-services/Deploy-SMService.ps1',
  'repair/scripts/issue2846-remotion-terminal-handoff.py',
  'deploy/local-services/RemotionDeploymentSafety.ps1'
];
const HEX40=/^[a-f0-9]{40}$/;
const HEX64=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function validate(body){
  if(!body||typeof body!=='object'||Array.isArray(body)||
    Object.keys(body).sort().join(',')!=='commit,confirm,digests,mode,schema'||
    body.schema!==SCHEMA||body.confirm!==true||typeof body.commit!=='string'||!HEX40.test(body.commit)||
    !Object.hasOwn(MODES,body.mode)||!Array.isArray(body.digests)||body.digests.length!==SOURCES.length||
    body.digests.some(x=>typeof x!=='string'||!HEX64.test(x)))throw Error('protected_maintenance_request_invalid');
  return {schema:SCHEMA,commit:body.commit,mode:body.mode,digests:[...body.digests],confirm:true};
}
function installedCommit(root){
  try{
    // Windows PowerShell 5.1 Set-Content -Encoding UTF8 emits a BOM.
    // Accept exactly one leading UTF-8 BOM without weakening receipt validation.
    const raw=fs.readFileSync(path.join(root,'.smv2-deployment.json'),'utf8');
    const m=JSON.parse(raw.replace(/^\uFEFF/,''));
    const managed=['server.js','protected-maintenance.cjs','protected-maintenance-cleanup.ps1'];
    if(m.service==='ops-dashboard'&&HEX40.test(m.deployed_commit)&&typeof m.deployed_commit==='string'&&
      Array.isArray(m.managed_files)&&managed.every(f=>m.managed_files.includes(f)))return m.deployed_commit;
  }catch{}
  return null;
}
function capability(){return {schema:SCHEMA,execution_ms:EXECUTION_MS,cleanup_ms:CLEANUP_MS,exit_grace_ms:EXIT_GRACE_MS,modes:Object.keys(MODES)};}
function buildCommand(request){
  const b=validate(request);
  const parts=["$ErrorActionPreference='Stop';try{"];
  // Repository and paths are fixed, caller controls only validated SHA and hashes.
  SOURCES.forEach((p,i)=>{
    const v='$p'+i,ext=p.endsWith('.py')?'.py':'.ps1';
    parts.push(v+"=Join-Path $env:TEMP ('protected-maintenance-'+$env:SMV2_PROTECTED_MAINTENANCE_JOB+'-"+i+ext+"');");
    parts.push("Invoke-WebRequest -Uri 'https://raw.githubusercontent.com/jtl6713/SM-Pipeline-V2/"+b.commit+"/"+p+"' -UseBasicParsing -OutFile "+v+" -TimeoutSec 55;");
    parts.push("if((Get-FileHash -LiteralPath "+v+" -Algorithm SHA256).Hash.ToLowerInvariant() -ne '"+b.digests[i]+"'){throw 'source_hash_mismatch'};");
  });
  parts.push("& $p0 -Commit '"+b.commit+"' -DeployScript $p1 -HandoffScript $p2 -DeploymentSafetyScript $p3"+MODES[b.mode].flags+"}finally{@($p0,$p1,$p2,$p3)|Where-Object {$_}|ForEach-Object {Remove-Item -LiteralPath $_ -Force -ErrorAction SilentlyContinue}}");
  return parts.join('');
}
function owner(token,id,kind){
  if(typeof token!=='string'||!token||!UUID.test(id))throw Error('protected_owner_unverified');
  return crypto.createHmac('sha256',token).update(SCHEMA+'|'+id+'|'+kind).digest('hex').slice(0,32);
}
function atomic(file,data,exclusive=false){
  const target=exclusive?file:file+'.'+crypto.randomUUID()+'.tmp';
  const fd=fs.openSync(target,'wx',0o600);
  try{fs.writeFileSync(fd,JSON.stringify(data));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  if(!exclusive)fs.renameSync(target,file);
}
function phaseAt(file){
  try{
    const s=fs.readFileSync(file,'utf8').replace(/\r/g,'').trim();
    if(s==='preflight')return 'preflight';
    if(s==='preflight\ninstalling')return 'installing';
    if(s==='preflight\ninstalling\nverified')return 'verified';
    if(s==='preflight\ninstalling\nrolled-back')return 'rolled-back';
  }catch{}
  return 'uncertain';
}
function cleanupEligible(phase){return ['preflight','verified','rolled-back'].includes(phase);}
function outcomes({workerExit,timedOut,phase,cleanupVerified}){
  if(!cleanupEligible(phase)||!cleanupVerified)return {status:'quarantined',cleanup:'unverified',exitCode:1};
  return {status:workerExit===0&&!timedOut&&phase==='verified'?'ok':'failed',cleanup:'verified',exitCode:workerExit===0&&!timedOut&&phase==='verified'?0:1};
}
function processExited(pid){
  if(!Number.isSafeInteger(pid)||pid<=0)return false;
  try{process.kill(pid,0);return false;}catch(e){return e.code==='ESRCH';}
}
function createSupervisor({root,opsToken,appendLog,onTerminal,spawnChild=spawn,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}){
  const dir=path.join(root,'Services','ops-dashboard','logs');
  const marker=path.join(dir,'protected-maintenance-active.json');
  const helper=path.join(root,'Services','ops-dashboard','protected-maintenance-cleanup.ps1');
  const blocked=()=>{try{fs.statSync(marker);return true;}catch(e){return e.code!=='ENOENT';}};
  let active=null;
  function update(record){atomic(marker,record);}
  function proofEnv(record,phase){
    const m=MODES[record.request.mode];
    const target=phase==='verified';
    return {...process.env,PORT:'',
      SMV2_PROTECTED_MAINTENANCE_JOB:record.id,
      SMV2_PROTECTED_OWNER:owner(opsToken,record.id,'runner'),
      SMV2_PROTECTED_RENDERER_OWNER:owner(opsToken,record.id,'renderer'),
      SMV2_PROTECTED_PHASE_FILE:path.join(dir,'protected-maintenance-'+record.id+'.phase'),
      SMV2_PROTECTED_DEADLINE_MS:String(record.deadline),
      SMV2_PROTECTED_EXPECTED_COMMIT:target?record.request.commit:m.prior,
      SMV2_PROTECTED_EXPECTED_CAP:String(target?m.targetCap:m.priorCap),
      SMV2_PROTECTED_EXPECTED_ADAPTIVE:String(target?m.targetEnabled:m.priorEnabled),
      SMV2_PROTECTED_CLEANUP_PHASE:phase};
  }
  function receiptPath(id){return path.join(dir,'protected-maintenance-'+id+'.result.json');}
  function lookup(id){
    if(!UUID.test(id))return null;
    try{
      if(blocked()){
        const current=JSON.parse(fs.readFileSync(marker,'utf8'));
        if(current.id===id)return null;
      }
      const result=JSON.parse(fs.readFileSync(receiptPath(id),'utf8'));
      if(result.id!==id||result.action!=='protected-maintenance'||result.cleanup!=='verified'||!['ok','failed'].includes(result.status))return null;
      return result;
    }catch{return null;}
  }
  function complete(job,record,result){
    if(job.endedAt)return;
    if(result.cleanup==='verified'){
      try{
        // Remove only the fixed per-job source files after confirmed child exit.
        for(let i=0;i<SOURCES.length;i++){const file=path.join(process.env.TEMP||require('os').tmpdir(),'protected-maintenance-'+record.id+'-'+i+(SOURCES[i].endsWith('.py')?'.py':'.ps1'));try{fs.unlinkSync(file);}catch(e){if(e.code!=='ENOENT')throw e;}}
        const current=JSON.parse(fs.readFileSync(marker,'utf8'));
        if(current.id!==record.id)throw Error('protected_marker_identity_changed');
        const receipt={id:job.id,action:'protected-maintenance',service:'remotion-renderer',
          ...result,startedAt:job.startedAt||new Date(record.startedAt).toISOString(),endedAt:new Date(now()).toISOString(),
          log:job.log.split(/\r?\n/).filter(x=>x.startsWith('REMOTION2846_')||x.startsWith('PROTECTED_MAINTENANCE_')).join('\n')};
        atomic(receiptPath(job.id),receipt);
        fs.unlinkSync(marker);
      }catch{
        result={status:'quarantined',cleanup:'unverified',exitCode:1};
        appendLog(job,'PROTECTED_MAINTENANCE_QUARANTINED=marker_retirement_unverified\n');
      }
    }
    job.status=result.status;job.cleanup=result.cleanup;job.exitCode=result.exitCode;
    job.endedAt=new Date(now()).toISOString();job.child=null;
    if(result.cleanup!=='verified'){
      // Never overwrite an unknown replacement marker.
      try{if(JSON.parse(fs.readFileSync(marker,'utf8')).id===record.id){record.status='quarantined';update(record);}}catch{}
    }
    active=null;onTerminal(job);
  }
  function quarantine(job,record,reason){
    appendLog(job,'\nPROTECTED_MAINTENANCE_QUARANTINED='+reason+'\n');
    complete(job,record,{status:'quarantined',cleanup:'unverified',exitCode:1});
  }
  function runCleanup(job,record,workerExit,timedOut){
    if(job.endedAt)return;
    const phase=phaseAt(path.join(dir,'protected-maintenance-'+record.id+'.phase'));
    if(!cleanupEligible(phase))return quarantine(job,record,'installation_or_phase_unverified');
    record.status='cleanup';record.cleanupPid=null;
    try{update(record);}catch{return quarantine(job,record,'cleanup_marker_unverified');}
    let child,done=false,timer,grace,output='',cleanupTimedOut=false;
    function finish(code){
      if(done||job.endedAt)return;done=true;clearTimer(timer);clearTimer(grace);
      const verified=!cleanupTimedOut&&code===0&&output.split(/\r?\n/).includes('PROTECTED_MAINTENANCE_CLEANUP_PASS');
      if(verified){
        appendLog(job,'REMOTION2846_LOCAL_AUTH_GATE_PASS\nREMOTION2846_RUNNER_RELEASE_PASS\nPROTECTED_MAINTENANCE_CLEANUP_PASS\n');
      }else appendLog(job,'PROTECTED_MAINTENANCE_CLEANUP_UNVERIFIED\n');
      complete(job,record,outcomes({workerExit,timedOut,phase,cleanupVerified:verified}));
    }
    try{
      child=spawnChild('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',helper],{windowsHide:true,cwd:root,env:proofEnv(record,phase),stdio:['ignore','pipe','pipe']});
      job.child=child;
      record.cleanupPid=child.pid||null;update(record);
      child.stdout.on('data',b=>{output=(output+b.toString('utf8')).slice(-16000);});
      // Never log untrusted exception text/headers or secrets from cleanup.
      child.on('error',()=>{if(!child.pid)finish(1);});
      child.on('close',code=>finish(code));
      timer=setTimer(()=>{
        cleanupTimedOut=true;
        try{child.kill();}catch{}
        grace=setTimer(()=>finish(1),EXIT_GRACE_MS);
      },CLEANUP_MS);
    }catch{if(child&&child.pid)quarantine(job,record,'cleanup_supervision_unverified');else finish(1);}
  }
  function start(job,request){
    const b=validate(request);
    if(!opsToken||blocked()||active||!UUID.test(job.id))throw Error('protected_maintenance_blocked');
    if(!fs.existsSync(helper))throw Error('protected_cleanup_helper_missing');
    fs.mkdirSync(dir,{recursive:true});
    const record={schema:SCHEMA,id:job.id,request:b,startedAt:now(),deadline:now()+EXECUTION_MS,status:'running',workerPid:null,cleanupPid:null};
    atomic(marker,record,true);active=record;
    fs.writeFileSync(path.join(dir,'protected-maintenance-'+record.id+'.phase'),'preflight\n',{flag:'wx',mode:0o600});
    let child,done=false,timedOut=false,timer,grace;
    function finish(code){
      if(done||job.endedAt)return;done=true;clearTimer(timer);clearTimer(grace);
      runCleanup(job,record,code,timedOut);
    }
    try{
      const encoded=Buffer.from(buildCommand(b),'utf16le').toString('base64');
      child=spawnChild('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand',encoded],{windowsHide:true,cwd:root,env:proofEnv(record,'preflight'),stdio:['ignore','pipe','pipe']});
      job.child=child;record.workerPid=child.pid||null;update(record);
      child.stdout.on('data',b=>appendLog(job,b.toString('utf8')));
      child.stderr.on('data',b=>appendLog(job,b.toString('utf8')));
      child.on('error',()=>{if(!child.pid)finish(1);});
      child.on('close',code=>finish(code));
      timer=setTimer(()=>{
        timedOut=true;appendLog(job,'\nPROTECTED_MAINTENANCE_EXECUTION_TIMEOUT\n');
        try{child.kill();}catch{}
        // A kill request is not proof of exit. Unknown installation stays fenced.
        grace=setTimer(()=>{if(!done){done=true;quarantine(job,record,'worker_exit_unconfirmed');}},EXIT_GRACE_MS);
      },Math.max(0,record.deadline-now()));
    }catch{if(child&&child.pid)quarantine(job,record,'worker_supervision_unverified');else finish(1);}
  }
  function restore(jobFactory){
    if(!blocked())return null;
    let record;
    try{
      record=JSON.parse(fs.readFileSync(marker,'utf8'));
      if(record.schema!==SCHEMA||!UUID.test(record.id))throw Error('invalid_marker');
      validate(record.request);
    }catch{return {job:null,blocked:true};}
    const job=jobFactory(record.id);
    const phase=phaseAt(path.join(dir,'protected-maintenance-'+record.id+'.phase'));
    // Restart recovery never kills a PID or assumes the former child exited.
    // The durable marker blocks all competing operations if this cannot be proven.
    if(processExited(record.workerPid)&&(record.status==='running'&&!record.cleanupPid||record.status==='cleanup'&&processExited(record.cleanupPid))&&cleanupEligible(phase)){
      active=record;runCleanup(job,record,1,true);
    }else{
      job.status='quarantined';job.cleanup='unverified';job.exitCode=1;job.endedAt=new Date(now()).toISOString();
      appendLog(job,'PROTECTED_MAINTENANCE_QUARANTINED=restart_worker_or_phase_unverified\n');
    }
    return {job,blocked:true};
  }
  return {start,restore,blocked,lookup,available:()=>Boolean(opsToken)&&fs.existsSync(helper)};
}
module.exports={SCHEMA,EXECUTION_MS,CLEANUP_MS,EXIT_GRACE_MS,MODES,SOURCES,validate,installedCommit,capability,buildCommand,owner,cleanupEligible,outcomes,createSupervisor};
