'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const M=require('./protected-maintenance.cjs');
const req={schema:M.SCHEMA,commit:'a'.repeat(40),mode:'same-cap-three',digests:Array(4).fill('b'.repeat(64)),confirm:true};
function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'maint-fixture-'));
 const dir=path.join(root,'Services','ops-dashboard');fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'protected-maintenance-cleanup.ps1'),'fixture');
 const timers=[],children=[],terminal=[];
 function spawnChild(_name,args,opts){
  const child=new EventEmitter();child.pid=100000000+children.length;child.stdout=new EventEmitter();child.stderr=new EventEmitter();
  child.kill=()=>{child.killed=true;};children.push({child,args,opts});return child;
 }
 const supervisor=M.createSupervisor({root,opsToken:'fixture-token-unique',appendLog:(j,s)=>j.log+=s,onTerminal:j=>terminal.push(j),
 spawnChild,setTimer:(fn,ms)=>{const t={fn,ms,cleared:false};timers.push(t);return t;},clearTimer:t=>{if(t)t.cleared=true;}});
 const job={id:crypto.randomUUID(),status:'running',cleanup:'pending',log:''};
 supervisor.start(job,req);
 const marker=path.join(dir,'logs','protected-maintenance-active.json');
 const phase=children[0].opts.env.SMV2_PROTECTED_PHASE_FILE;
 return {supervisor,children,timers,terminal,job,marker,phase,root,dir};
}
function phase(f,phase){fs.appendFileSync(f.phase,phase+'\n');}
function close(f,n,code){f.children[n].child.emit('close',code);}
function proof(f){f.children[1].child.stdout.emit('data',Buffer.from('PROTECTED_MAINTENANCE_CLEANUP_PASS\r\n'));close(f,1,0);}
test('strict fixed modes, pinned source, no arbitrary commands or timeout extension',()=>{
 assert.deepEqual(M.validate(req),req);assert.equal(M.EXECUTION_MS,1080000);assert.equal(M.CLEANUP_MS,90000);
 for(const bad of [{...req,timeout:99999999},{...req,command:'whoami'},{...req,mode:'arbitrary'},{...req,commit:'a;whoami'},{...req,digests:['x']},{...req,confirm:false},{...req,schema:'wrong'}])assert.throws(()=>M.validate(bad));
 const s=M.buildCommand(req);assert.match(s,/raw\.githubusercontent\.com\/jtl6713\/SM-Pipeline-V2/);assert.match(s,/-SameCapThreeRelease/);assert.match(s,/Get-FileHash/);
});
test('verified release only after separate cleanup proof',()=>{
 const f=fixture();phase(f,'installing');phase(f,'verified');close(f,0,0);
 assert.equal(f.children.length,2);assert.equal(f.job.status,'running');assert(f.supervisor.blocked());assert(f.timers[0].ms<=M.EXECUTION_MS&&f.timers[0].ms>M.EXECUTION_MS-5000);
 assert.equal(f.children[1].opts.env.SMV2_PROTECTED_EXPECTED_COMMIT,req.commit);
 proof(f);assert.equal(f.job.status,'ok');assert.equal(f.job.cleanup,'verified');assert(!f.supervisor.blocked());assert.equal(f.terminal.length,1);close(f,1,0);assert.equal(f.terminal.length,1);
});
test('pre-mutation timeout kills exact wrapper, waits for confirmed exit and releases exact gates',()=>{
 const f=fixture();f.timers[0].fn();assert(f.children[0].child.killed);assert.equal(f.children.length,1);assert(f.supervisor.blocked());
 close(f,0,null);assert.equal(f.children.length,2);assert.equal(f.children[1].opts.env.SMV2_PROTECTED_EXPECTED_COMMIT,M.MODES[req.mode].prior);proof(f);
 assert.equal(f.job.status,'failed');assert.equal(f.job.cleanup,'verified');assert(!f.supervisor.blocked());
});
test('ambiguous execution never releases or unlocks',()=>{
 const f=fixture();phase(f,'installing');f.timers[0].fn();close(f,0,null);
 assert.equal(f.children.length,1);assert.equal(f.job.status,'quarantined');assert(f.supervisor.blocked());assert.throws(()=>f.supervisor.start({id:crypto.randomUUID()},req));
});
test('kill request without close is not an exit receipt',()=>{
 const f=fixture();f.timers[0].fn();f.timers[1].fn();assert.equal(f.job.status,'quarantined');assert.equal(f.children.length,1);assert(f.supervisor.blocked());close(f,0,1);assert.equal(f.children.length,1);
});
test('child error after spawn does not start cleanup before close',()=>{
 const f=fixture();f.children[0].child.emit('error',Error('kill failed'));assert.equal(f.children.length,1);close(f,0,1);assert.equal(f.children.length,2);proof(f);assert.equal(f.job.status,'failed');
});
test('zero exit alone is not cleanup proof',()=>{
 const f=fixture();close(f,0,1);close(f,1,0);assert.equal(f.job.status,'quarantined');assert(f.supervisor.blocked());
});
test('cleanup independently bounded; timeout cannot claim success',()=>{
 const f=fixture();close(f,0,1);const t=f.timers.find(t=>t.ms===M.CLEANUP_MS);assert(t);t.fn();assert(f.children[1].child.killed);proof(f);assert.equal(f.job.status,'quarantined');assert(f.supervisor.blocked());
});
test('verified rollback is safe to clean but never counts as deploy success',()=>{
 const f=fixture();phase(f,'installing');phase(f,'rolled-back');close(f,0,1);proof(f);assert.equal(f.job.status,'failed');assert.equal(f.job.cleanup,'verified');
});
test('durable marker contains no secret, duplicate admission refused',()=>{
 const f=fixture();const contents=fs.readFileSync(f.marker,'utf8');const env=f.children[0].opts.env;
 assert(!contents.includes('fixture-token-unique'));assert(!contents.includes(env.SMV2_PROTECTED_OWNER));assert(!contents.includes(env.SMV2_PROTECTED_RENDERER_OWNER));assert.notEqual(env.SMV2_PROTECTED_OWNER,env.SMV2_PROTECTED_RENDERER_OWNER);
 assert.throws(()=>f.supervisor.start({id:crypto.randomUUID()},req));
});
test('restart with incomplete cleanup pid or unknown worker does not guess ownership',()=>{
 const f=fixture();const rec=JSON.parse(fs.readFileSync(f.marker,'utf8'));rec.status='cleanup';rec.cleanupPid=null;fs.writeFileSync(f.marker,JSON.stringify(rec));
 const s=M.createSupervisor({root:f.root,opsToken:'fixture-token-unique',appendLog:()=>{},onTerminal:()=>{},spawnChild:()=>{throw Error('unexpected spawn');}});
 const restored=s.restore(id=>({id,status:'running',log:''}));assert.equal(restored.job.status,'quarantined');assert(s.blocked());
});
test('generic timeout unchanged and protected unlock denied in Ops routing',()=>{
 const s=fs.readFileSync(path.join(__dirname,'server.js'),'utf8');
 assert.match(s,/SHELL_TIMEOUT_MS = 5 \* 60 \* 1000/);assert.match(s,/30 \* 60 \* 1000/);
 for(const r of ['jobs/unlock','run','shell'])assert(s.includes("url.pathname === '/api/"+r+"') {\n      if (refuseProtectedBusy(res)) return;"));
 assert(s.includes("url.pathname === '/api/protected-maintenance/remotion-cutover'"));assert(s.includes('!installedMaintenanceCommit() || !maintenance.available()'));assert(!fs.readFileSync(path.join(__dirname,'protected-maintenance.cjs'),'utf8').includes('freeMemory'));
});

test('completed cleanup receipt survives restart and is inaccessible before marker retirement',()=>{
 const f=fixture();phase(f,'installing');phase(f,'verified');close(f,0,0);assert.equal(f.supervisor.lookup(f.job.id),null);proof(f);
 const restarted=M.createSupervisor({root:f.root,opsToken:'fixture-token-unique',appendLog:()=>{},onTerminal:()=>{}});
 assert.equal(restarted.lookup(f.job.id).status,'ok');assert.equal(restarted.lookup(f.job.id).cleanup,'verified');
});
test('new capability is unavailable until installer records the managed source manifest',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'maint-manifest-fixture-'));const manifest=path.join(root,'.smv2-deployment.json');
 assert.equal(M.installedCommit(root),null);
 const receipt={service:'ops-dashboard',deployed_commit:'a'.repeat(40),managed_files:['server.js']};
 fs.writeFileSync(manifest,JSON.stringify(receipt));assert.equal(M.installedCommit(root),null);
 receipt.managed_files.push('protected-maintenance.cjs','protected-maintenance-cleanup.ps1');fs.writeFileSync(manifest,JSON.stringify(receipt));assert.equal(M.installedCommit(root),receipt.deployed_commit);
 receipt.deployed_commit='invalid';fs.writeFileSync(manifest,JSON.stringify(receipt));assert.equal(M.installedCommit(root),null);
});

test('Windows PowerShell UTF-8 BOM receipt preserves exact validation',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'maint-bom-fixture-'));
 const manifest=path.join(root,'.smv2-deployment.json');
 const receipt={service:'ops-dashboard',deployed_commit:'c'.repeat(40),
   managed_files:['server.js','protected-maintenance.cjs','protected-maintenance-cleanup.ps1']};
 try{
  const write=(r,prefix='\uFEFF')=>fs.writeFileSync(manifest,prefix+JSON.stringify(r),'utf8');
  write(receipt);assert.equal(M.installedCommit(root),receipt.deployed_commit);
  write(receipt,'');assert.equal(M.installedCommit(root),receipt.deployed_commit);
  write(receipt,'\uFEFF\uFEFF');assert.equal(M.installedCommit(root),null);
  write({...receipt,service:'other'});assert.equal(M.installedCommit(root),null);
  write({...receipt,deployed_commit:'not-a-commit'});assert.equal(M.installedCommit(root),null);
  write({...receipt,managed_files:['server.js']});assert.equal(M.installedCommit(root),null);
  fs.writeFileSync(manifest,'\uFEFF{malformed','utf8');assert.equal(M.installedCommit(root),null);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('same-cap release rollback expects the independently verified installed renderer',()=>{
 const mode=M.MODES['same-cap-three'];
 assert.equal(mode.prior,'755f3e3934e5b594562b51319e1cb0529a8c68df');
 assert.equal(mode.priorCap,3);
 assert.equal(mode.targetCap,3);
 assert.equal(mode.priorEnabled,true);
 assert.equal(mode.targetEnabled,true);
});
