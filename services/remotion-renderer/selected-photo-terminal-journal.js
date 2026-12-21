'use strict';
// Durable terminal outcomes for keyed renders only. No render dispatch,
// deletion authorization, private ownership, provider credentials or raw logs.
const fs=require('node:fs');
const fsp=fs.promises;
const path=require('node:path');
const crypto=require('node:crypto');
const {CLAIM,createAdmissionLedger}=require('./selected-photo-render-admission');
const JOB=/^job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}$/;
const SHA=/^[a-f0-9]{64}$/;
const BASE='http://127.0.0.1:3333';
const MAX=1024*1024*1024;
const eqPath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
function need(ok){if(!ok)throw Error('terminal_journal_unverified');}
function plain(p,dir=false){
 const s=fs.lstatSync(p);
 need(!s.isSymbolicLink()&&eqPath(fs.realpathSync(p),path.resolve(p))&&(dir?s.isDirectory():s.isFile()&&s.nlink===1));
 return s;
}
function validJob(id){return typeof id==='string'&&id.length===60&&JOB.test(id);}
function validClaim(id){return typeof id==='string'&&id.length===36&&CLAIM.test(id);}
function iso(v){return typeof v==='string'&&v.length===24&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;}
function sameStat(a,b){return a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;}
async function proveMedia(root,filename){
 // Match an actual directory entry, never append provider input to a path.
 const dir=path.resolve(root,'out');
 plain(dir,true);
 const entries=await fsp.readdir(dir,{withFileTypes:true});
 const entry=entries.find(e=>e.name===filename&&e.isFile()&&!e.isSymbolicLink());
 need(entry);
 const file=path.resolve(dir,entry.name);
 need(path.dirname(file)===dir&&file.startsWith(dir+path.sep));
 const before=plain(file);
 need(before.size>1000&&before.size<=MAX);
 const fd=await fsp.open(file,'r');
 try{
  const opened=await fd.stat();
  need(sameStat(before,opened)&&opened.nlink===1);
  let count=0;
  const hash=crypto.createHash('sha256');
  for await(const chunk of fd.createReadStream({autoClose:false,highWaterMark:1024*1024})){
   count+=chunk.length; need(count<=before.size); hash.update(chunk);
  }
  need(count===before.size&&sameStat(before,await fd.stat())&&sameStat(before,plain(file)));
  return {bytes:count,sha256:hash.digest('hex')};
 }finally{await fd.close();}
}
function createTerminalJournal(root){
 const dir=path.resolve(root,'selected-photo-terminal-journal-v1');
 const admission=createAdmissionLedger(root);
 function fileFor(jobId,create=false){
  need(validJob(jobId));
  if(create)fs.mkdirSync(dir,{recursive:true,mode:0o700});
  try{plain(dir,true);}catch(e){if(!create&&e.code==='ENOENT')return null;throw e;}
  const name=crypto.createHash('sha256').update(jobId,'utf8').digest('hex')+'.json';
  const file=path.resolve(dir,name);
  need(file.startsWith(dir+path.sep)&&path.dirname(file)===dir);
  return file;
 }
 function validate(receipt,jobId){
  need(receipt&&receipt.schema===1&&receipt.jobId===jobId&&validClaim(receipt.claim)
   &&typeof receipt.admissionDigest==='string'&&SHA.test(receipt.admissionDigest)
   &&['completed','failed'].includes(receipt.status)&&iso(receipt.createdAt)&&iso(receipt.updatedAt));
  const a=admission.read(receipt.claim);
  need(a&&a.jobId===jobId&&a.filename===receipt.filename&&a.digest===receipt.admissionDigest);
  if(receipt.status==='completed'){
   need(iso(receipt.completedAt)&&receipt.artifact&&Number.isSafeInteger(receipt.artifact.bytes)
    &&receipt.artifact.bytes>1000&&receipt.artifact.bytes<=MAX&&typeof receipt.artifact.sha256==='string'&&SHA.test(receipt.artifact.sha256));
  }else need(receipt.completedAt===null&&receipt.artifact===null);
  // Optional extension; pre-extension receipts remain valid but cannot
  // authorize an automatic new attempt. No raw diagnostic is persisted.
  if(receipt.recoveryClass!==undefined)need(receipt.status==='failed'&&
    ['transient_child_exit_retry_exhausted','memory_exhausted'].includes(receipt.recoveryClass));
  return receipt;
 }
 function read(jobId){
  const file=fileFor(jobId);
  if(!file)return null;
  if(!file.startsWith(dir+path.sep))throw Error('terminal_journal_unverified');
  let s;
  try{s=plain(file);}catch(e){if(e.code==='ENOENT')return null;throw e;}
  need(s.size>0&&s.size<=4096);
  return validate(JSON.parse(fs.readFileSync(file,'utf8')),jobId);
 }
 async function record(claim,job){
  need(validClaim(claim)&&job&&validJob(job.jobId)&&job.artifactLifecycle===1
   &&['completed','failed'].includes(job.status)&&!job.childPid&&!job.holdsRemotionSlot
   &&iso(job.createdAt)&&iso(job.updatedAt));
  const a=admission.read(claim);
  need(a&&a.jobId===job.jobId&&a.filename===job.filename);
  const completed=job.status==='completed';
  // Completed proof requires the successful child exit, never a partial MP4.
  if(completed)need(job.privateTempChildExited===true&&iso(job.completedAt));
  const status=job.status;
  const artifact=completed?await proveMedia(root,a.filename):null;
  need(job.status===status&&!job.childPid&&!job.holdsRemotionSlot);
  const value=validate({schema:1,claim,jobId:job.jobId,filename:a.filename,admissionDigest:a.digest,
   status,createdAt:job.createdAt,updatedAt:job.updatedAt,completedAt:completed?job.completedAt:null,artifact,
   ...(!completed&&(job.terminalRecoveryClass==='memory_exhausted'||
      (job.terminalRecoveryClass==='transient_child_exit_retry_exhausted'&&job.renderAttempts===3))
      ?{recoveryClass:job.terminalRecoveryClass}:{})},job.jobId);
  const file=fileFor(job.jobId,true);
  if(!file.startsWith(dir+path.sep))throw Error('terminal_journal_unverified');
  let fd;
  try{
   fd=fs.openSync(file,'wx',0o600);
   fs.writeFileSync(fd,JSON.stringify(value));fs.fsyncSync(fd);
  }catch(e){
   if(e.code!=='EEXIST')throw e;
   need(JSON.stringify(read(job.jobId))===JSON.stringify(value));
  }finally{if(fd!==undefined)fs.closeSync(fd);}
  need(JSON.stringify(read(job.jobId))===JSON.stringify(value));
  return value;
 }
 async function restore(jobId){
  const r=read(jobId);
  if(!r)return null; // No terminal proof is never evidence of failure or absence of admission.
  if(r.status==='completed'){
   const actual=await proveMedia(root,r.filename);
   need(actual.bytes===r.artifact.bytes&&actual.sha256===r.artifact.sha256);
  }
  return {jobId:r.jobId,filename:r.filename,status:r.status,accepted:true,artifactLifecycle:1,
   createdAt:r.createdAt,updatedAt:r.updatedAt,...(r.completedAt?{completedAt:r.completedAt}:{}),
   ...(r.status==='failed'?{error:'Persisted terminal render failure'}:{}),
   statusUrl:BASE+'/status/'+r.jobId,renderUrl:BASE+'/out/'+r.filename,
   holdsRemotionSlot:false,childPid:null,privateTempChildExited:false,logs:[]};
 }
 return {record,restore,read};
}
module.exports={createTerminalJournal};
