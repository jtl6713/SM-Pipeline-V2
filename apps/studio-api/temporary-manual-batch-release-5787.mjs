// #5787: exact owner-authorized temporary manual cohort. Canonical SQL
// validates the roster, revisions, rights, existing untouched request and
// hold state. This adapter never starts a producer or publishes anything.
const recordId=x=>/^rec[A-Za-z0-9]{14}$/.test(String(x||""));
const owner="recaKAksAFrEv21RO";
const idle=job=>!job||(!job.owner&&["blocked","cancelled","completed"].includes(job.status));
const valid=row=>recordId(row?.idea_id)&&recordId(row.profile_id)&&recordId(row.request_id)&&
    ["manual","automatic"].includes(row.mode)&&Number.isFinite(Date.parse(row.idea_revision))&&Number.isFinite(Date.parse(row.request_revision));
export async function temporaryManualBatchDiscovery(env,authorization,{rest,lease,readJob,readIdea,token=()=>crypto.randomUUID(),report=()=>{}}){
  if(authorization?.authorized!==true||![owner,"recNcGxsQXJviLCMd"].includes(authorization.user?.record_id)||
      !authorization.permissions?.ideas_promote||!authorization.permissions?.production_configure)return [];
  let rows;
  try{rows=await rest(env,"rpc/studio_temporary_manual_batch_candidates_5787",{method:"POST",body:{}});}
  catch{report("candidate_read_failed");return [];}
  if(!Array.isArray(rows)||rows.length>4||rows.some(r=>!valid(r))||new Set(rows.map(r=>r.idea_id)).size!==rows.length){
    report("candidate_identity_unverified");return [];
  }
  const result=[];
  // Bound work and serialize lease acquisition. Admission/rendering remains
  // the normal parallel ready-production dispatcher, not a competing lane.
  for(const row of rows){
    try{
      if(row.mode==="manual"){
        const prior=await readJob(row.idea_id);
        if(!idle(prior)){report("existing_queue_owner");continue;}
        const t=token();
        try{
          const claimed=await lease(env,"claim",row.idea_id,t);
          if(!claimed?.admitted||claimed.recovery_probe===true){report("lease_unavailable");continue;}
          if(!idle(await readJob(row.idea_id))){report("queue_changed");continue;}
          const renewed=await lease(env,"renew",row.idea_id,t);
          if(!renewed?.admitted||renewed.recovery_probe===true){report("lease_lost");continue;}
          const receipt=await rest(env,"rpc/studio_release_temporary_manual_draft_5787",{method:"POST",
            body:{p_idea:row.idea_id,p_request:row.request_id,p_idea_revision:row.idea_revision,p_request_revision:row.request_revision,p_actor:owner}});
          if(receipt?.idea_id!==row.idea_id||receipt?.request_id!==row.request_id||!receipt.audit_id){report("transition_unverified");continue;}
          report("owner_release_committed");
        }finally{await lease(env,"release",row.idea_id,t).catch(()=>{});}
      }
      // A crash between the transaction and enqueue is recovered by the
      // same bounded canonical query; no reapproval or new arming timestamp.
      const idea=await readIdea(row.idea_id), f=idea?.fields, r=f?.Studio_Temporary_Manual_Release_5787;
      if(idea?.id===row.idea_id&&f?.Studio_Production_Mode==="automatic"&&f?.Studio_Production_Source==="idea"&&
          f?.Candidate_Status==="Approved"&&!f.Studio_Hold_At&&f.Content_Profile?.length===1&&f.Content_Profile[0]===row.profile_id&&
          r?.schema==="studio.temporary-manual-release.1"&&r.idea_id===row.idea_id&&r.profile_id===row.profile_id&&r.request_id===row.request_id&&r.owner_record_id===owner&&r.audit_id){
        result.push(idea);
      }else report("release_readback_unverified");
    }catch{report("exact_release_deferred");}
  }
  return result;
}
