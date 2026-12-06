'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createAdmissionLedger}=require('./selected-photo-render-admission');
const {createExecutionLedger}=require('./selected-photo-execution');
const claim='10000000-0000-4000-8000-000000000001';
const jobId='job-20261206060000-12345678-'+'a'.repeat(32);
const job={jobId,filename:'managed-v1-'+jobId+'-'+'b'.repeat(32)+'.mp4'};
function fixture(t,protocol=1){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'execution-fence-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const a=createAdmissionLedger(root);
 const receipt=a.reserve(claim,{fps:30},job,{recoveryProtocol:protocol}).receipt;
 let time=100000;
 const ledger=(pid,ownerExited=()=>true)=>createExecutionLedger(root,{pid,ownerExited,now:()=>time});
 return {root,receipt,ledger,advance:ms=>{time+=ms;}};
}
test('bounded same-job recovery requires prior owner exit and cooldown',t=>{
 const {receipt,ledger,advance}=fixture(t);
 assert.equal(ledger(101).begin(receipt).attempt,1);
 assert.equal(ledger(102,()=>false).begin(receipt).reason,'render_recovery_owner_unverified');
 assert.equal(ledger(102).begin(receipt).reason,'render_recovery_cooldown');
 advance(15000);
 assert.equal(ledger(102).begin(receipt).attempt,2);
 advance(45000);
 assert.equal(ledger(103).begin(receipt).attempt,3);
 advance(90000);
 assert.equal(ledger(104).begin(receipt).reason,'render_recovery_exhausted');
});
test('subprocess boundary permanently fences blind restart',t=>{
 const {receipt,ledger,advance}=fixture(t);
 const l=ledger(101);
 assert.equal(l.begin(receipt).attempt,1);
 l.markRenderStart(receipt,1);
 advance(90000);
 assert.equal(ledger(102).begin(receipt).reason,'render_recovery_subprocess_unverified');
 assert.throws(()=>l.markRenderStart(receipt,1),/EEXIST/);
});
test('older admissions never infer recoverability from missing phase',t=>{
 const {receipt,ledger}=fixture(t,undefined);
 delete receipt.recoveryProtocol;
 assert.equal(ledger(101).begin(receipt).reason,'render_recovery_legacy_claim');
});
test('malformed marker fails closed',t=>{
 const {root,receipt,ledger,advance}=fixture(t);
 ledger(101).begin(receipt);
 const dir=path.join(root,'selected-photo-render-admission-v1');
 const file=fs.readdirSync(dir).map(n=>path.join(dir,n)).find(p=>JSON.parse(fs.readFileSync(p)).kind==='attempt-1');
 fs.writeFileSync(file,'{');
 advance(90000);
 assert.throws(()=>ledger(102).begin(receipt));
});
