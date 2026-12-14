// Read-only scoped reconciliation of the saved hourly handoff run.
// This is not a full Production or Factory health census.
const expectedRun=new Set(["global_idea_target_met","open_ideas_cap","scheduled_target_met","scheduled_over_1009","hour_quota_met","already_ran_slot","resume_only_idle","not_top_of_hour","in_flight"]);
const expectedRow=new Set(["manual_production","skip_factory_revision_open"]);
const status=row=>String(row?.status||"").trim().toLowerCase();
const reason=row=>String(row?.skip_reason||row?.error||(typeof row?.skipped==="string"?row.skipped:"")||"").trim();
const bad=(row,expected)=>["failed","error"].includes(status(row))||(status(row)==="skipped"&&!expected.has(reason(row)));
const rec=x=>/^rec[A-Za-z0-9]{14}$/.test(String(x||""));
const uuid=x=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(x||""));
const inList=ids=>ids.map(encodeURIComponent).join(",");
const unique=xs=>[...new Set(xs)];
const one=(rows,key,id)=>{const matches=rows.filter(x=>x[key]===id);return matches.length===1?matches[0]:null;};
const requiredArray=x=>{if(!Array.isArray(x))throw Error("handoff source unavailable");return x;};

export async function scopedAutonomousHandoffHealth(run,profileId,read){
  const slot=String(run?.slot||"").slice(0,40);
  const result=(state,extra={})=>({state,slot,scope:"last_saved_run",...extra});
  if(!rec(profileId)||!slot||!status(run))return result("unknown");
  const rows=Array.isArray(run.resumed)?run.resumed:[];
  const failed=rows.filter(x=>bad(x,expectedRow));
  const general=bad(run,expectedRun)&&!(status(run)==="skipped"&&rows.length&&rows.every(x=>status(x)==="skipped"&&expectedRow.has(reason(x))));
  if(!failed.length)return result(general?"unknown":"clear",{unresolved:0});
  if(failed.length>24||failed.some(x=>!rec(x.idea_id)||!rec(x.production_request_id)))return result("unknown");
  const keys=unique(failed.map(x=>x.production_request_id));
  if(keys.length!==failed.length)return result("unknown");
  try{
    const profiles=requiredArray(await read("content_profiles?airtable_record_id=eq."+encodeURIComponent(profileId)+"&select=id&limit=2"));
    if(profiles.length!==1||!uuid(profiles[0].id))return result("unknown");
    const profileUuid=profiles[0].id;
    const ideas=requiredArray(await read("idea_candidates?airtable_record_id=in.("+inList(unique(failed.map(x=>x.idea_id)))+")&select=id,airtable_record_id,content_profile_id&limit=25"));
    const requests=requiredArray(await read("production_requests?airtable_record_id=in.("+inList(keys)+")&select=id,airtable_record_id,idea_candidate_id,request_status,promoted_content_item_id,output_plan&limit=25"));
    let unresolved=0,recovered=0,unknown=general&&!failed.some(x=>reason(x)===reason(run))?1:0,scheduleBlocked=0;
    for(const row of failed){
      const idea=one(ideas,"airtable_record_id",row.idea_id);
      if(!idea||!uuid(idea.id)||!uuid(idea.content_profile_id)){unknown++;continue;}
      if(idea.content_profile_id!==profileUuid)continue;
      const request=one(requests,"airtable_record_id",row.production_request_id);
      if(!request||request.idea_candidate_id!==idea.id||!uuid(request.id)){unknown++;continue;}
      if(request.request_status==="Promoted"&&uuid(request.promoted_content_item_id)){
        // Only a complete, exact physical destination readback resolves the
        // handoff warning. Downstream QA/Factory still has its own gates.
        const dest=requiredArray(await read("production_request_outputs?production_request_id=eq."+encodeURIComponent(request.id)+"&enabled=eq.true&select=id,platform,output_type,content_item_id,platform_output_id&limit=13"));
        const plan=request.output_plan;
        const pair=x=>String(x?.platform||"")+"::"+String(x?.output_type||"");
        const planned=Array.isArray(plan?.items)?plan.items.filter(x=>x.enabled!==false).map(pair):[];
        const destPairs=dest.map(pair);
        if(planned.length===dest.length&&unique(planned).length===dest.length&&unique(destPairs).length===dest.length&&destPairs.every(x=>planned.includes(x))&&dest.length&&dest.length<=12&&dest.every(d=>uuid(d.platform_output_id)&&d.content_item_id===request.promoted_content_item_id)&&unique(dest.map(d=>d.platform_output_id)).length===dest.length){
          const outputs=requiredArray(await read("platform_outputs?id=in.("+inList(dest.map(d=>d.platform_output_id))+")&select=id,content_item_id,content_profile_id,platform,studio_output_type&limit=13"));
          if(outputs.length===dest.length&&dest.every(d=>{const o=one(outputs,"id",d.platform_output_id);return o&&o.content_item_id===request.promoted_content_item_id&&o.content_profile_id===profileUuid&&o.platform===d.platform&&o.studio_output_type===d.output_type;})){recovered++;continue;}
        }
      }
      unresolved++;
      if(/Scheduling lane requires reconciliation before another reservation can proceed/i.test(reason(row)))scheduleBlocked++;
    }
    return result(unresolved?"unresolved":unknown?"unknown":"clear",{unresolved,recovered,unknown,schedule_blocked:scheduleBlocked});
  }catch{return result("unknown");}
}
