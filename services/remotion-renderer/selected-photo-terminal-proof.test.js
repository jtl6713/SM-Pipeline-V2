'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {terminalProof}=require('./selected-photo-terminal-proof');
const job='job-20261206060000-12345678-'+'a'.repeat(32);
const claim='10000000-0000-4000-8000-000000000001';
const filename='managed-v1-'+job+'-'+'b'.repeat(32)+'.mp4';
const receipt={jobId:job,claim,filename,status:'completed',artifact:{sha256:'c'.repeat(64),bytes:2048},admissionDigest:'d'.repeat(64)};
const lifecycle={isPending:()=>false};
test('projects only matching terminal byte identity',()=>{
 const result=terminalProof({read:()=>receipt},lifecycle,job,claim);
 assert.deepEqual(result,{status:200,body:{ok:true,schema:'studio.selected-photo-terminal.1',
  claim_id:claim,job_id:job,filename,status:'completed',artifact:{sha256:'c'.repeat(64),size_bytes:2048}}});
});
test('settled failure contains no media proof',()=>{
 assert.equal(terminalProof({read:()=>({...receipt,status:'failed',artifact:null})},lifecycle,job,claim).body.artifact,null);
});
test('pending, unknown, invalid and conflicting receipts never authorize',()=>{
 assert.equal(terminalProof({read:()=>{throw Error('must not read')}},{isPending:()=>true},job,claim).status,409);
 for(const read of [()=>null,()=>({...receipt,claim:'foreign'}),()=>({...receipt,jobId:'foreign'}),()=>{throw Error('bad receipt')}])
  assert.equal(terminalProof({read},lifecycle,job,claim).status,409);
 for(const [j,c] of [[job+'\n',claim],[job,claim+'\n'],['../escape',claim],[job,null]])
  assert.equal(terminalProof({read:()=>{throw Error('must not read')}},lifecycle,j,c).status,400);
});
