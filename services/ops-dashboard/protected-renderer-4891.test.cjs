'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildCommand,PATHS,TIMEOUT_MS,PROTOCOL}=require('./protected-renderer-4891.cjs');
const valid={commit:'a'.repeat(40),confirm:true,hashes:PATHS.map((_,i)=>String(i).repeat(64))};
test('strict reviewed script set, bounded below local fence expiry',()=>{
  assert.equal(TIMEOUT_MS,540000);assert.equal(PROTOCOL,'remotion-same-cap-4891-v1');
  const command=buildCommand(valid);
  for(const [i,p] of PATHS.entries()){assert.ok(command.includes(valid.commit+'/'+p));assert.ok(command.includes(valid.hashes[i]));}
  assert.match(command,/-SameCapThreeRelease/);
  assert.match(command,/REMOTION4891_OPERATION_STARTED_UTC/);
  assert.doesNotMatch(command,/-AdaptiveThreeTrial|-OwnerAssistedStop/);
});
test('arbitrary command, timeout, mode, ref, digest, and unconfirmed input rejected',()=>{
  for(const bad of [null,[],{...valid,command:'whoami'},{...valid,timeout:999999},{...valid,mode:'other'},
    {...valid,commit:'main'}, {...valid,commit:valid.commit+'\n'}, {...valid,confirm:false},
    {...valid,hashes:[]},{...valid,hashes:[...valid.hashes.slice(0,3),'a'.repeat(64)+'\n']},
    {...valid,hashes:[...valid.hashes.slice(0,3),";whoami;"]}]) assert.throws(()=>buildCommand(bad));
});

test('server keeps generic job timeout path separate and protected close proof mandatory',()=>{
  const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'server.js'),'utf8');
  const standard=source.slice(source.indexOf('function startJob('),source.indexOf('function publicSafeJob('));
  assert.doesNotMatch(standard,/\bscoped\b|\btimedOut\b/);
  const scoped=source.slice(source.indexOf('function startShellJob('),source.indexOf('const server ='));
  assert.match(scoped,/scoped \? protectedRenderer.TIMEOUT_MS : SHELL_TIMEOUT_MS/);
  assert.match(scoped,/flag:'wx'/);
  assert.match(scoped,/timedOut \|\| code == null/);
  assert.match(scoped,/if \(!scoped\) finish\(code\)/);
  assert.match(scoped,/REMOTION2846_RUNNER_RELEASE_PASS/);
  assert.match(scoped,/REMOTION2846_LOCAL_AUTH_GATE_PASS/);
  assert.match(source,/protectedPending\(\).*\{ json\(res,409/);
});
