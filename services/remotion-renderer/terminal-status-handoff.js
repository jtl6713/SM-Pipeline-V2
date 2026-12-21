"use strict";
// Terminal receipt handoff for an exact controlled release; not a retry or
// cleanup authorization. Unknown legacy private ownership remains retained.
const fs=require("node:fs");
const path=require("node:path");
const MAX=32*1024*1024;
const JOB=/^job-[A-Za-z0-9_-]{8,150}$/;
const FILE=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,240}\.mp4$/i;
const equalPath=(a,b)=>process.platform==="win32"?a.toLowerCase()===b.toLowerCase():a===b;
function plain(p,kind){
  const s=fs.lstatSync(p);
  if(s.isSymbolicLink()||!equalPath(fs.realpathSync(p),path.resolve(p))||!(kind==="dir"?s.isDirectory():s.isFile()&&s.nlink===1))throw Error("terminal_handoff_path_unverified");
  return s;
}
function attachPrivateOwnership(root,job){
  if(job.artifactLifecycle!==1||job.status!=="completed"||job.privateTempChildExited!==true)return;
  if(!/^job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}$/.test(job.jobId))return;
  const dir=path.join(root,"managed-render-temp-v1",job.jobId);
  const ownerPath=path.join(root,"managed-render-temp-ledger-v1",job.jobId+".owner.json");
  try{
    const d=plain(dir,"dir"), file=plain(ownerPath,"file");
    if(file.size>4096)return;
    const o=JSON.parse(fs.readFileSync(ownerPath,"utf8"));
    if(o.schema!==1||o.jobId!==job.jobId||!/^[a-f0-9]{32}$/.test(o.nonce)||o.dev!==String(d.dev)||o.ino!==String(d.ino))return;
    job.privateTemp={dir,owner:o};
  }catch{/* Existing unknown/missing ownership remains protected. */}
}
function loadTerminalHandoff(root){
  const extended=path.join(root,"render-props","terminal-status-handoff-4403.json");
  const legacy=path.join(root,"render-props","terminal-status-handoff-v1.json");
  const file=fs.existsSync(extended)?extended:legacy;
  if(!fs.existsSync(file))return new Map();
  plain(path.dirname(file),"dir");
  const s=plain(file,"file");
  if(s.size<1||s.size>MAX)throw Error("terminal_handoff_size");
  const data=JSON.parse(fs.readFileSync(file,"utf8"));
  if(data.schema!==1||!Array.isArray(data.jobs)||!Array.isArray(data.evidence)||data.jobs.length!==data.evidence.length||data.jobs.length>(file===extended?512:100))throw Error("terminal_handoff_schema");
  const jobs=new Map(), evidence=new Map();
  for(const e of data.evidence){
    if(!JOB.test(e?.jobId||"")||evidence.has(e.jobId)||!Array.isArray(e.canonical_ids))throw Error("terminal_handoff_evidence");
    evidence.set(e.jobId,e);
  }
  for(const p of data.jobs){
    if(!p||!JOB.test(p.jobId||"")||jobs.has(p.jobId)||p.found!==true||!["completed","failed"].includes(p.status)
       ||p.holdsRemotionSlot||p.childPid||Object.hasOwn(p,"privateTemp")||!FILE.test(p.filename||"")||p.filename.includes("..")||!evidence.has(p.jobId))throw Error("terminal_handoff_invalid_job");
    const e=evidence.get(p.jobId);
    if(p.status==="completed"&&(!/^[a-f0-9]{64}$/.test(e.artifact?.sha256||"")||!Number.isSafeInteger(e.artifact?.bytes)||e.artifact.bytes<=1000))throw Error("terminal_handoff_artifact");
    const {found,...job}=p;
    attachPrivateOwnership(root,job);
    jobs.set(job.jobId,job);
  }
  return jobs;
}
module.exports={loadTerminalHandoff};
