'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const crypto=require('node:crypto');
const receiptFile=(dir,claim)=>path.join(dir,'selected-photo-render-admission-v1',crypto.createHash('sha256').update(claim,'utf8').digest('hex')+'.json');
const {createAdmissionLedger}=require('./selected-photo-render-admission');
const claim='10000000-0000-4000-8000-000000000001';
const jobId='job-20261206060000-12345678-'+ 'a'.repeat(32);
const job={jobId,filename:'managed-v1-'+jobId+'-'+ 'b'.repeat(32)+'.mp4',artifactLifecycle:1,status:'preparing',statusUrl:'http://localhost/status',renderUrl:'http://localhost/out'};
function root(t){const r=fs.mkdtempSync(path.join(os.tmpdir(),'render-admission-'));t.after(()=>fs.rmSync(r,{recursive:true,force:true}));return r;}
test('exclusive durable receipt replays exact live job; changed payload conflicts',t=>{
 const ledger=createAdmissionLedger(root(t)),body={clips:[{url:'private'}],fps:30},jobs=new Map([[jobId,job]]);
 assert.equal(ledger.reserve(claim,body,job).created,true);
 assert.equal(ledger.reserve(claim,body,job).created,false);
 assert.equal(ledger.replay(claim,{fps:30,clips:[{url:'private'}]},jobs).jobId,jobId);
 assert.equal(ledger.replay(claim,{...body,fps:25},jobs).reason,'render_claim_payload_changed');
 assert.ok(!JSON.stringify(ledger.read(claim)).includes('private'));
});
test('restart retains claim; absent job is uncertain, never new admission',t=>{
 const dir=root(t),body={fps:30};
 createAdmissionLedger(dir).reserve(claim,body,job);
 const restarted=createAdmissionLedger(dir);
 assert.equal(restarted.replay(claim,body,new Map()).reason,'render_claim_reconciliation_required');
 assert.equal(restarted.reserve(claim,body,job).created,false);
});
test('corrupted receipt and invalid claim fail closed',t=>{
 const dir=root(t),ledger=createAdmissionLedger(dir);
 ledger.reserve(claim,{},job);
 fs.writeFileSync(receiptFile(dir,claim),'{');
 assert.throws(()=>ledger.replay(claim,{},new Map()));
 assert.throws(()=>ledger.reserve('../escape',{},job),/invalid_render_claim/);
});
test('server reserves before acceptance and retains protected deployment data',()=>{
 const source=fs.readFileSync(path.join(__dirname,'render-server.js'),'utf8');
 const route=source.slice(source.indexOf("app.post('/render'"));
 assert.ok(route.indexOf('renderAdmissionLedger.reserve')>0);
 assert.ok(route.indexOf('renderAdmissionLedger.reserve')<route.indexOf('jobs.set(jobId, job)'));
 assert.match(route,/authorizeDrain\(req.headers.authorization, process.env.REMOTION_ADMISSION_TOKEN\)/);
 assert.match(source,/selectedPhotoAdmissionV1: true/);
});

test('claims are identities, not caller-chosen paths',t=>{
 const dir=root(t),ledger=createAdmissionLedger(dir);
 for(const bad of ['../escape','..\\escape','C:\\temp\\file',claim+'\n',claim+':stream',claim+'/other',null,{},[claim]]){
  assert.throws(()=>ledger.read(bad),/invalid_render_claim/);
  assert.throws(()=>ledger.reserve(bad,{},job),/invalid_render_claim/);
 }
 assert.equal(ledger.reserve(claim,{},job).created,true);
 const files=fs.readdirSync(path.join(dir,'selected-photo-render-admission-v1'));
 assert.deepEqual(files,[path.basename(receiptFile(dir,claim))]);
 assert.match(files[0],/^[a-f0-9]{64}\.json$/);
});
test('existing hardlinked receipt is rejected, never overwritten',t=>{
 const dir=root(t),ledger=createAdmissionLedger(dir);
 ledger.reserve(claim,{},job);
 const file=receiptFile(dir,claim);
 const alias=path.join(dir,'other.json');
 fs.linkSync(file,alias);
 const before=fs.readFileSync(alias);
 assert.throws(()=>ledger.read(claim),/render_claim_receipt_unverified/);
 assert.throws(()=>ledger.reserve(claim,{},job),/render_claim_receipt_unverified/);
 assert.deepEqual(fs.readFileSync(alias),before);
});

test('deterministic v5 corrective claim preserves exact keyed receipt on replay',t=>{
 const id='31f5d878-0ac0-5896-9a92-78d4ac4b227b';
 const dir=root(t),body={fps:30,durationInFrames:178};
 const ledger=createAdmissionLedger(dir);
 assert.equal(ledger.reserve(id,body,job).created,true);
 const restarted=createAdmissionLedger(dir);
 assert.equal(restarted.reserve(id,body,job).created,false);
 assert.equal(restarted.replay(id,body,new Map([[jobId,job]])).jobId,jobId);
 assert.equal(restarted.replay(id,{...body,durationInFrames:240},new Map([[jobId,job]])).reason,'render_claim_payload_changed');
 assert.equal(restarted.replay(id,body,new Map()).reason,'render_claim_reconciliation_required');
 for(const bad of [id.replace('-5896-','-6896-'),id.replace('-9a92-','-0a92-'),id+'\n',id.toUpperCase()]){
  assert.throws(()=>restarted.reserve(bad,body,job),/invalid_render_claim/);
 }
 assert.equal(fs.readdirSync(path.join(dir,'selected-photo-render-admission-v1')).length,1);
});
