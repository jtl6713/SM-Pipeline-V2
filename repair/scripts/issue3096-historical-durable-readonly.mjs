const keys=["reservation_id","platform_output_record_id","output_type","content_item_id","scheduled_iso","fencing_generation","committed_timestamp"];
export async function auditHistoricalLanes(req,env,targets,route){
 if(req.method!=="GET"||new URL(req.url).pathname!==route||new URL(req.url).search)return new Response("Not found",{status:404});
 if(!Array.isArray(targets)||targets.length!==235||new Set(targets.map(t=>t.record_id)).size!==235)throw Error("exact_frozen_scope_required");
 const allowed=new Set(targets.map(t=>t.record_id)),scope=new Map(targets.map(t=>[t.record_id,t])),lanes=new Map();
 for(const t of targets){
  if(!/^rec[A-Za-z0-9]{14}$/.test(t.record_id)||!/^rec[A-Za-z0-9]{14}$/.test(t.profile_id)||!["Instagram","Facebook","TikTok","YouTube"].includes(t.platform))throw Error("scope_identity_invalid");
  lanes.set(t.profile_id+"::"+t.platform.toLowerCase(),{content_profile_id:t.profile_id,platform:t.platform.toLowerCase()});
 }
 if(lanes.size!==16)throw Error("exact_sixteen_lanes_required");
 const rows=[];
 for(const [key,expected] of lanes){
  const stub=env.STUDIO_SCHEDULE_RESERVATIONS.get(env.STUDIO_SCHEDULE_RESERVATIONS.idFromName(key));
  const response=await stub.fetch(new Request("https://schedule-reservation/status",{method:"GET"}));
  if(!response.ok)throw Error("durable_status_read_unverified");
  const state=await response.json();
  if(state.ok!==true||state.schema!=="studio.schedule-reservation-lane.1"||!Array.isArray(state.recent_reservations))throw Error("durable_status_schema_unverified");
  const identity=state.lane?.content_profile_id===expected.content_profile_id&&state.lane?.platform===expected.platform;
  const reservations=state.recent_reservations.filter(r=>allowed.has(r.platform_output_record_id)).map(r=>({...Object.fromEntries(keys.map(k=>[k,r[k]??null])),scope_lane_matches:scope.get(r.platform_output_record_id).profile_id===expected.content_profile_id&&scope.get(r.platform_output_record_id).platform.toLowerCase()===expected.platform}));
  rows.push({...expected,lane_identity_verified:identity,quarantined:!!state.quarantine,owner_active:!!state.lock?.owner_operation_id,reservations});
 }
 return Response.json({read_only:true,checked_at:new Date().toISOString(),lanes:rows,schedule_writes:0,provider_writes:0},{headers:{"Cache-Control":"no-store"}});
}
