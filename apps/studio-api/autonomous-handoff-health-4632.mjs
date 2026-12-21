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

// Shared exact family evidence, which may be reused by the dedicated
// Production agent. A pending/unlinked family is not automatically stalled;
// claims, progress, governor/outage and QA are independent required evidence.
export function autonomousFamilyDestinationEvidence(request,dest){
  const unknown=(state="plan_unverified")=>({state,expectedCount:null,linkedCount:null});
  if(!request||!Array.isArray(dest))return unknown();
  const pair=x=>String(x?.platform||"")+"::"+String(x?.output_type||"");
  const planned=Array.isArray(request.output_plan?.items)?request.output_plan.items.filter(x=>x.enabled!==false).map(pair):[];
  const destPairs=dest.map(pair);
  if(!planned.length||planned.length>12||unique(planned).length!==planned.length||
     planned.some(x=>x.startsWith("::")||x.endsWith("::")))return unknown();
  if(planned.length!==dest.length||unique(destPairs).length!==dest.length||!destPairs.every(x=>planned.includes(x)))
    return {state:"destination_plan_mismatch",expectedCount:planned.length,linkedCount:null};
  if(request.request_status!=="Promoted"||!uuid(request.promoted_content_item_id))
    return {state:"promotion_unverified",expectedCount:planned.length,linkedCount:null};
  const linked=dest.filter(d=>uuid(d.platform_output_id)&&d.content_item_id===request.promoted_content_item_id);
  if(unique(linked.map(d=>d.platform_output_id)).length!==linked.length)
    return {state:"duplicate_output_identity",expectedCount:planned.length,linkedCount:null};
  if(linked.length!==planned.length)
    return {state:"destination_links_incomplete",expectedCount:planned.length,linkedCount:linked.length};
  return {state:"linked",expectedCount:planned.length,linkedCount:linked.length,outputIds:linked.map(d=>d.platform_output_id)};
}
export function autonomousFamilyMaterialized(request,dest,profileUuid,outputs){
  const evidence=autonomousFamilyDestinationEvidence(request,dest);
  if(evidence.state!=="linked"||!uuid(profileUuid)||!Array.isArray(outputs)||outputs.length!==evidence.expectedCount)return false;
  return dest.every(d=>{const o=one(outputs,"id",d.platform_output_id);return o&&o.content_item_id===request.promoted_content_item_id&&o.content_profile_id===profileUuid&&o.platform===d.platform&&o.studio_output_type===d.output_type;});
}

async function scopedLastRunHandoffHealth(run,profileId,read){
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
        const evidence=autonomousFamilyDestinationEvidence(request,dest);
        if(evidence.state==="linked"){
          const outputs=requiredArray(await read("platform_outputs?id=in.("+inList(evidence.outputIds)+")&select=id,content_item_id,content_profile_id,platform,studio_output_type&limit=13"));
          if(autonomousFamilyMaterialized(request,dest,profileUuid,outputs)){recovered++;continue;}
        }
      }
      unresolved++;
      if(/Scheduling lane requires reconciliation before another reservation can proceed/i.test(reason(row)))scheduleBlocked++;
    }
    return result(unresolved?"unresolved":unknown?"unknown":"clear",{unresolved,recovered,unknown,schedule_blocked:scheduleBlocked});
  }catch{return result("unknown");}
}

/* A new successful hourly run is not proof that an older interrupted
 * preapproval seed was recovered. Consult the exact canonical recovery hold
 * and missing destination ownership only when the last-run projection would
 * otherwise be clear. This is a bounded read-only fallback, not a whole
 * backlog census or a reason to touch a publishing reservation. */
async function pendingHeldSeedFallback(profileId,read){
  const profiles=requiredArray(await read("content_profiles?airtable_record_id=eq."+encodeURIComponent(profileId)+"&select=id&limit=2"));
  if(profiles.length!==1||!uuid(profiles[0].id))throw Error("profile unavailable");
  const profile=profiles[0].id;
  const hold="Recovery fanout requires separate safety verification before publishing.";
  const seeds=requiredArray(await read("platform_outputs?content_profile_id=eq."+encodeURIComponent(profile)+"&do_not_publish=eq.true&publish_hold_source=eq.pipeline&publish_hold_actor=eq.system&publish_hold_reason=eq."+encodeURIComponent(hold)+"&output_status=eq.In%20Production&select=id,content_item_id,content_profile_id,production_request_output_text,platform,studio_output_type,review_status,publish_status,auto_publish_enabled&order=output_number.asc&limit=25"));
  if(seeds.length>=25)throw Error("held seed coverage truncated");
  if(!seeds.length)return 0;
  const refs=seeds.map(s=>{
    let links;
    try{links=JSON.parse(s.production_request_output_text);}catch{throw Error("seed owner unavailable");}
    if(!uuid(s.id)||!uuid(s.content_item_id)||s.content_profile_id!==profile||!Array.isArray(links)||links.length!==1||!rec(links[0]))throw Error("seed identity unavailable");
    return links[0];
  });
  if(unique(refs).length!==refs.length)throw Error("duplicate seed ownership");
  const dests=requiredArray(await read("production_request_outputs?airtable_record_id=in.("+inList(refs)+")&select=id,airtable_record_id,production_request_id,content_item_id,platform_output_id,platform,output_type,enabled&limit=25"));
  const pending=[];
  for(let i=0;i<seeds.length;i++){
    const s=seeds[i],d=one(dests,"airtable_record_id",refs[i]);
    if(!d||!uuid(d.id)||!uuid(d.production_request_id)||d.platform!==s.platform||d.output_type!==s.studio_output_type)throw Error("destination ownership unavailable");
    if(d.platform_output_id===s.id&&d.content_item_id===s.content_item_id)continue;
    if(d.platform_output_id||(d.content_item_id&&d.content_item_id!==s.content_item_id))throw Error("conflicting destination owner");
    if(d.enabled===false)continue;
    if(d.enabled!==true||s.review_status!=="Pending Review"||s.publish_status!=="Not Ready"||s.auto_publish_enabled!==false)throw Error("unverified preapproval seed");
    pending.push({s,d});
  }
  if(!pending.length)return 0;
  const parents=requiredArray(await read("content_items?id=in.("+inList(unique(pending.map(x=>x.s.content_item_id)))+")&select=id,production_request_id,content_profile_id&limit=25"));
  const requests=requiredArray(await read("production_requests?id=in.("+inList(unique(pending.map(x=>x.d.production_request_id)))+")&select=id,request_status,production_notes&limit=25"));
  const unresolved=new Set();
  for(const {s,d} of pending){
    const p=one(parents,"id",s.content_item_id),r=one(requests,"id",d.production_request_id);
    if(!p||p.content_profile_id!==profile||p.production_request_id!==d.production_request_id||!r)throw Error("unverified request owner");
    if(!/(?:^|\n)origin=autonomous(?: cited_trend=library)?(?:\n|$)/.test(String(r.production_notes||"")))continue;
    if(r.request_status!=="Submitted")throw Error("unverified outstanding request status");
    unresolved.add(r.id);
  }
  return unresolved.size;
}

export async function scopedAutonomousHandoffHealth(run,profileId,read){
  const last=await scopedLastRunHandoffHealth(run,profileId,read);
  if(last.state!=="clear")return last;
  // Keep the established scope field for old clients; report fallback coverage
  // explicitly. The number here is a lower bound, not every historic failure.
  try{
    const carried=await pendingHeldSeedFallback(profileId,read);
    if(!carried)return {...last,carryover_checked:true,carryover_unresolved:0};
    return {...last,state:"unresolved",unresolved:carried,schedule_blocked:0,
      last_run_unresolved:0,carryover_checked:true,carryover_unresolved:carried};
  }catch{
    return {...last,state:"unknown",unresolved:0,carryover_checked:false};
  }
}
