'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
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
 fs.writeFileSync(path.join(dir,'selected-photo-render-admission-v1',claim+'.json'),'{');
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
