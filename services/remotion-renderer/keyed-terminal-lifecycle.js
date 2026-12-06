'use strict';
// Keep terminal outcomes invisible until the entire admitted operation settles
// and its immutable receipt is confirmed. Legacy jobs are unaffected.
function createKeyedTerminalLifecycle(journal, jobs, port) {
 const pending=new Map();
 function begin(jobId,claim){if(pending.has(jobId))throw Error('duplicate_pending_terminal');pending.set(jobId,claim);}
 function isPending(jobId){return pending.has(jobId);}
 function publicStatus(job){
  if(pending.has(job.jobId)&&['completed','failed'].includes(job.status))return 'preparing';
  return job.status;
 }
 function publicJob(job){
  const {privateTemp,...visible}=job;
  if(publicStatus(job)!==job.status){
   visible.status='preparing';
   delete visible.completedAt; delete visible.error;
  }
  return visible;
 }
 async function settle(job){
  if(!pending.has(job.jobId))return false;
  const claim=pending.get(job.jobId);
  await journal.record(claim,job);
  pending.delete(job.jobId);
  return true;
 }
 async function restore(jobId){
  if(jobs.has(jobId))return jobs.get(jobId);
  const recovered=await journal.restore(jobId);
  if(!recovered)return null;
  if(jobs.has(jobId))return jobs.get(jobId);
  const base='http://127.0.0.1:'+port;
  const job={...recovered,statusUrl:base+'/status/'+recovered.jobId,renderUrl:base+'/out/'+recovered.filename};
  jobs.set(jobId,job);
  return job;
 }
 return {begin,isPending,publicStatus,publicJob,settle,restore};
}
module.exports={createKeyedTerminalLifecycle};
