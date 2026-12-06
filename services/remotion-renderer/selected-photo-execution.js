'use strict';
// A bounded pre-render resume protocol on the existing admission ledger.
// No second logical job, payload persistence, or inference that an orphan
// subprocess has exited. Once the subprocess boundary is crossed, only
// a durable terminal receipt (or explicit QA reconciliation) may advance.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {CLAIM}=require('./selected-photo-render-admission');
const MAX=3;
const JOB=/^job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}$/;
const equalPath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
function exited(pid){
 try{process.kill(pid,0);return false;}catch(e){return e.code==='ESRCH';}
}
function createExecutionLedger(root,{pid=process.pid,ownerExited=exited,now=()=>Date.now()}={}){
 const dir=path.resolve(root,'selected-photo-render-admission-v1');
 function file(receipt,kind){
  if(!receipt||receipt.recoveryProtocol!==1||typeof receipt.claim!=='string'||receipt.claim.length!==36||!CLAIM.test(receipt.claim)
    ||typeof receipt.jobId!=='string'||receipt.jobId.length!==60||!JOB.test(receipt.jobId)
    ||! /^[a-f0-9]{64}$/.test(receipt.digest)||!['attempt-1','attempt-2','attempt-3','render-start'].includes(kind))
   throw Error('render_execution_identity_unverified');
  const stat=fs.lstatSync(dir);
  if(!stat.isDirectory()||stat.isSymbolicLink()||!equalPath(fs.realpathSync(dir),dir))throw Error('render_execution_directory_unverified');
  const name=crypto.createHash('sha256').update('execution-v1:'+receipt.claim+':'+kind).digest('hex')+'.json';
  const p=path.resolve(dir,name);
  if(path.dirname(p)!==dir||!p.startsWith(dir+path.sep))throw Error('render_execution_path_unverified');
  return p;
 }
 function binding(receipt,kind){return {schema:1,claim:receipt.claim,jobId:receipt.jobId,digest:receipt.digest,kind};}
 function read(receipt,kind){
  const p=file(receipt,kind);
  if(!p.startsWith(dir+path.sep))throw Error('render_execution_path_unverified');
  let stat;
  try{stat=fs.lstatSync(p);}catch(e){if(e.code==='ENOENT')return null;throw e;}
  if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size<1||stat.size>4096||!equalPath(fs.realpathSync(p),p))
   throw Error('render_execution_receipt_unverified');
  const value=JSON.parse(fs.readFileSync(p,'utf8'));
  const expected=binding(receipt,kind);
  if(Object.entries(expected).some(([k,v])=>value[k]!==v)||!Number.isSafeInteger(value.pid)||value.pid<1
    ||!Number.isSafeInteger(value.at)||value.at<1)throw Error('render_execution_receipt_unverified');
  return value;
 }
 function write(receipt,kind){
  const p=file(receipt,kind);
  if(!p.startsWith(dir+path.sep))throw Error('render_execution_path_unverified');
  const value={...binding(receipt,kind),pid,at:now()};
  let fd;
  try{fd=fs.openSync(p,'wx',0o600);fs.writeFileSync(fd,JSON.stringify(value));fs.fsyncSync(fd);}
  finally{if(fd!==undefined)fs.closeSync(fd);}
  const actual=read(receipt,kind);
  if(JSON.stringify(actual)!==JSON.stringify(value))throw Error('render_execution_readback_unverified');
  return actual;
 }
 function begin(receipt){
  if(receipt?.recoveryProtocol!==1)return {ok:false,reason:'render_recovery_legacy_claim'};
  if(read(receipt,'render-start'))return {ok:false,reason:'render_recovery_subprocess_unverified'};
  let previous=null,count=0;
  for(let n=1;n<=MAX;n++){
   const a=read(receipt,'attempt-'+n);
   if(a){if(n!==count+1)throw Error('render_execution_attempt_gap');previous=a;count=n;}
  }
  if(previous){
   if(!ownerExited(previous.pid))return {ok:false,reason:'render_recovery_owner_unverified'};
   if(count>=MAX)return {ok:false,reason:'render_recovery_exhausted'};
   if(now()-previous.at<([15000,45000][count-1]))return {ok:false,reason:'render_recovery_cooldown'};
  }
  // Exclusive write is the final concurrency fence. Never clear a partial
  // receipt or overwrite an attempt when ownership is uncertain.
  const attempt=write(receipt,'attempt-'+(count+1));
  return {ok:true,attempt:count+1,owner:attempt};
 }
 function markRenderStart(receipt,attempt){
  const own=read(receipt,'attempt-'+attempt);
  if(!own||own.pid!==pid)throw Error('render_execution_owner_changed');
  return write(receipt,'render-start');
 }
 return {begin,markRenderStart};
}
module.exports={createExecutionLedger};
