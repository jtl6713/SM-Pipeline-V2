/** Read-only evidence for exact Echo Park schedule reconciliation. */
import {audit as live} from "./issue3159-live-schedule-authority.mjs";
import {audit as factory} from "./issue3159-factory-schedule-evidence.mjs";
const PROFILE="recF7UAn0LkMZZrWZ";
const TARGETS={11252:"recuqi61cNXruBSlf",11253:"recfaTw6FikZZzNg5"};
export function evidence(liveReport,factoryReport,now=new Date()){
  if(liveReport?.schema!=="issue3159.live-schedule-authority.v1"||liveReport.read_only!==true||
     liveReport.production_mutations!==0||factoryReport?.schema!=="issue3159.factory-schedule-evidence.v1"||
     factoryReport.read_only!==true||factoryReport.recent_scan?.complete!==true)throw Error("source_audit_incomplete");
  const lanes=[];
  for(const [number,id] of Object.entries(TARGETS)){
    const n=Number(number),platform=n===11252?"instagram":"facebook";
    const lane=liveReport.lanes.find(r=>r.lane===PROFILE+"::"+platform);
    const target=lane?.targets?.find(r=>r.output_number===n&&r.output_record_id===id);
    const claim=factoryReport.claims.find(r=>r.n===n&&r.id===id&&r.profile===PROFILE);
    if(!lane||!target||!claim)throw Error("exact_audit_target_missing");
    const groupPresent=factoryReport.groups.some(g=>
      (g.target_ids||[]).some(t=>t.id===id)||
      (g.items||[]).some(t=>t.id===id)||
      (g.children||[]).some(c=>(c.items||[]).some(t=>t.id===id)));
    const report={lane:lane.lane,output_number:n,output_record_id:id,current_occupancy:target.current_occupancy,
      active_or_waiting:target.active_or_waiting,owner_present:lane.owner_present,quarantine_present:lane.quarantine_present,
      waiter_count:lane.waiter_count,retention_limit_reached:lane.retention_limit_reached,
      factory_registry_present:claim.registry_present,
      factory_claim_present:!!(claim.request_id||claim.previous_request_id),
      factory_group_or_job_present:groupPresent};
    if(report.current_occupancy!==false||report.active_or_waiting!==false||report.owner_present!==false||
      report.quarantine_present!==false||report.waiter_count!==0||report.retention_limit_reached!==false||
      report.factory_registry_present!==true||report.factory_claim_present||report.factory_group_or_job_present)
      throw Error("current_reservation_or_factory_intent_conflict");
    lanes.push(report);
  }
  return {schema:"issue3159.echo-park-reconciliation-evidence.v1",read_only:true,production_mutations:0,
    observed_at:now.toISOString(),factory_recent_scan_complete:true,lanes};
}
export default {async fetch(request,env){
  if(request.method!=="GET"||new URL(request.url).pathname!=="/report"||new URL(request.url).search)return new Response("Not found",{status:404});
  if(!env.AUDIT_TOKEN||request.headers.get("Authorization")!=="Bearer "+env.AUDIT_TOKEN)return new Response("Unauthorized",{status:401});
  try{
    const a=await live(env.STUDIO_SCHEDULE_RESERVATIONS),b=await factory(env.STUDIO_MEDIA);
    return Response.json(evidence(a,b),{headers:{"Cache-Control":"no-store"}});
  }catch{return Response.json({ok:false,error:"exact_echo_park_evidence_unavailable"},{status:503});}
}};
