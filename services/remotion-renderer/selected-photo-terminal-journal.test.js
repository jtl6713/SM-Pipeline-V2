'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const {createAdmissionLedger}=require('./selected-photo-render-admission');
const {createTerminalJournal}=require('./selected-photo-terminal-journal');
const claim='10000000-0000-4000-8000-000000000001';
const jobId='job-20261206060000-12345678-'+'a'.repeat(32);
const filename='managed-v1-'+jobId+'-'+'b'.repeat(32)+'.mp4';
const now='2026-12-06T06:00:00.000Z';
const data=Buffer.alloc(2048,42);
function fixture(t,claimId=claim){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'render-terminal-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'out'));
 const file=path.join(root,'out',filename);
 fs.writeFileSync(file,data);
 const job={jobId,filename,artifactLifecycle:1,status:'completed',createdAt:now,updatedAt:now,completedAt:now,
  childPid:null,holdsRemotionSlot:false,privateTempChildExited:true,privateTemp:{owner:'not persisted'},logs:['private log']};
 const admission=createAdmissionLedger(root);
 admission.reserve(claimId,{fps:30},job);
 const journal=createTerminalJournal(root);
 const receipt=path.join(root,'selected-photo-terminal-journal-v1',crypto.createHash('sha256').update(jobId).digest('hex')+'.json');
 return {root,file,job,journal,receipt};
}
test('completed outcome survives restart and restores exact verified bytes',async t=>{
 const {root,job,journal,receipt}=fixture(t);
 const saved=await journal.record(claim,job);
 assert.deepEqual(saved.artifact,{bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')});
 assert.deepEqual(await journal.record(claim,job),saved);
 const text=fs.readFileSync(receipt,'utf8');
 assert.ok(!text.includes('private log')&&!text.includes('not persisted'));
 const recovered=await createTerminalJournal(root).restore(jobId);
 assert.equal(recovered.jobId,jobId);
 assert.equal(recovered.status,'completed');
 assert.equal(recovered.statusUrl,'http://127.0.0.1:3333/status/'+jobId);
 assert.equal(recovered.renderUrl,'http://127.0.0.1:3333/out/'+filename);
 assert.equal(recovered.privateTempChildExited,false);
 assert.equal(recovered.privateTemp,undefined);
});
test('admission without terminal outcome is still unknown',async t=>{
 const {journal,receipt}=fixture(t);
 assert.equal(await journal.restore(jobId),null);
 assert.equal(fs.existsSync(receipt),false);
});
test('unsettled child, slot, wrong claim and unverified exit never journal completion',async t=>{
 const {job,journal,receipt}=fixture(t);
 for(const changed of [{status:'rendering'},{childPid:123},{holdsRemotionSlot:true},{privateTempChildExited:false},{filename:'wrong.mp4'}]){
  await assert.rejects(journal.record(claim,{...job,...changed}),/terminal_journal_unverified/);
 }
 await assert.rejects(journal.record('10000000-0000-4000-8000-000000000002',job),/terminal_journal_unverified/);
 assert.equal(fs.existsSync(receipt),false);
});
test('settled failure restores without claiming completed media or ownership',async t=>{
 const {root,file,job,journal}=fixture(t);
 fs.unlinkSync(file);
 const saved=await journal.record(claim,{...job,status:'failed',privateTempChildExited:false});
 assert.equal(saved.artifact,null);
 const restored=await createTerminalJournal(root).restore(jobId);
 assert.equal(restored.status,'failed');
 assert.equal(restored.privateTempChildExited,false);
 assert.equal(restored.completedAt,undefined);
 await assert.rejects(journal.record(claim,{...job,status:'failed',updatedAt:'2026-12-06T06:00:01.000Z'}),/terminal_journal_unverified/);
});
test('changed, missing or aliased media never restores a completed outcome',async t=>{
 const {file,job,journal}=fixture(t);
 await journal.record(claim,job);
 fs.writeFileSync(file,Buffer.alloc(data.length,43));
 await assert.rejects(journal.restore(jobId),/terminal_journal_unverified/);
 fs.writeFileSync(file,data);
 const alias=file+'.alias';
 fs.linkSync(file,alias);
 await assert.rejects(journal.restore(jobId),/terminal_journal_unverified/);
 fs.unlinkSync(alias);
 fs.unlinkSync(file);
 await assert.rejects(journal.restore(jobId));
});
test('corrupt or hardlinked journal and invalid job identities fail closed',async t=>{
 const {job,journal,receipt}=fixture(t);
 await journal.record(claim,job);
 const alias=receipt+'.alias';
 fs.linkSync(receipt,alias);
 await assert.rejects(journal.restore(jobId),/terminal_journal_unverified/);
 fs.unlinkSync(alias);
 const original=JSON.parse(fs.readFileSync(receipt,'utf8'));
 fs.writeFileSync(receipt,JSON.stringify({...original,admissionDigest:'0'.repeat(64)}));
 await assert.rejects(journal.restore(jobId),/terminal_journal_unverified/);
 fs.writeFileSync(receipt,'{');
 await assert.rejects(journal.restore(jobId));
 for(const id of [jobId+'\n','../escape',null,{}])await assert.rejects(journal.restore(id),/terminal_journal_unverified/);
});

test('deterministic v5 claim survives terminal journal restart with same identity',async t=>{
 const id='31f5d878-0ac0-5896-9a92-78d4ac4b227b';
 const {root,job,journal}=fixture(t,id);
 const saved=await journal.record(id,job);
 assert.equal(saved.claim,id);
 assert.deepEqual(await journal.record(id,job),saved);
 const restored=await createTerminalJournal(root).restore(jobId);
 assert.equal(restored.jobId,jobId);
 assert.equal(restored.status,'completed');
 await assert.rejects(journal.record(claim,job),/terminal_journal_unverified/);
});
