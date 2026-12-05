/** Exact read-only incident audit of the live MAE authority.
 * No schedule mutation, claims, approval, publishing, or credential forwarding.
 * Only the seven known lane names and their thirteen exact output identities.
 */
const NYC="recgtK8Z7eNADNtVy",LA="recF7UAn0LkMZZrWZ",MIAMI="recpNlNn6U6eq0M9r";
export const LANES=Object.freeze({
  [NYC+"::instagram"]:{recSxK5fHXrgZrRJd:11388,recfQVgsrRx9PcKVx:11390,recaDcFyRPHitve7Y:11398,recGWbCjBIVt7B7nG:11404},
  [NYC+"::facebook"]:{rec8OqXuGHJaodnMz:11389,rechZ7BZntt8QW4qj:11391,recGIBxhrpFsFmOId:11399,recLsIWmTB2oKGlNA:11405},
  [LA+"::instagram"]:{recuqi61cNXruBSlf:11252},
  [LA+"::facebook"]:{recfaTw6FikZZzNg5:11253},
  [MIAMI+"::facebook"]:{recXr2l859AnZkK1f:11237},
  [MIAMI+"::tiktok"]:{recEyaTmyn4m2YBzg:11238},
  [MIAMI+"::youtube"]:{recvLW8Slruf38vHE:11239},
});
const SCHEMA="studio.schedule-reservation-lane.1";
const STATES=new Set(["Waiting","Acquired","Reserving","Verifying","Committed","Released","Retryable Failure","Recovery Required","Expired","Reconciled"]);
const iso=v=>typeof v==="string"&&v.length<=64&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const generation=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const state=v=>STATES.has(v)?v:null;
const action=v=>["reserve","vacate"].includes(v)?v:null;
function exact(rows,r){
  if(!r||!Object.hasOwn(rows,r.platform_output_record_id))return null;
  return {output_number:rows[r.platform_output_record_id],output_record_id:r.platform_output_record_id,
    state:state(r.state),action:action(r.action),scheduled_iso:iso(r.scheduled_iso??r.selected_iso),
    previous_iso:iso(r.previous_iso),authoritative_iso:iso(r.authoritative_iso),
    committed_timestamp:iso(r.committed_timestamp),fencing_generation:generation(r.fencing_generation),
    committed:r.committed===true,reservation_identity_present:typeof r.reservation_id==="string"&&r.reservation_id.length>0};
}
export async function audit(namespace) {
  if(!namespace?.idFromName||!namespace?.get)throw Error("binding_missing");
  const reports=[];
  for(const [lane,rows] of Object.entries(LANES)){
    // The production DO's GET /status reads meta and the active reservation.
    // No incoming method, path, lane, or header is ever forwarded.
    const response=await namespace.get(namespace.idFromName(lane)).fetch(new Request("https://schedule-reservation/status",{method:"GET"}));
    if(!response.ok)throw Error("lane_status_failed");
    const body=await response.text();
    if(body.length>1_000_000)throw Error("lane_response_budget");
    const m=JSON.parse(body);
    const [profile,platform]=lane.split("::");
    if(m.ok!==true||m.schema!==SCHEMA||!Array.isArray(m.recent_reservations)||m.recent_reservations.length>512||
      !Array.isArray(m.waiters)||m.waiters.length>32||generation(m.generation)===null||
      (m.lane!==null&&(m.lane?.lock_key!==lane||m.lane?.content_profile_id!==profile||m.lane?.platform!==platform)))throw Error("lane_identity_invalid");
    if(m.lane===null&&(m.generation!==0||m.lock||m.active_reservation||m.quarantine||m.waiters.length||m.recent_reservations.length))throw Error("empty_lane_inconsistent");
    const current=m.recent_reservations.map(r=>exact(rows,r)).filter(Boolean);
    const active=exact(rows,m.active_reservation),targetLock=exact(rows,m.lock);
    const waiters=m.waiters.map(r=>exact(rows,r)).filter(Boolean);
    reports.push({lane,initialized:m.lane!==null,generation:m.generation,updated_at:iso(m.updated_at),
      owner_present:!!m.lock?.owner_operation_id,lock_state:state(m.lock?.state),
      lease_expired:typeof m.lock?.lease_expired==="boolean"?m.lock.lease_expired:null,
      quarantine_present:!!m.quarantine,active_reservation_present:!!m.active_reservation,
      waiter_count:m.waiters.length,recent_count:m.recent_reservations.length,
      retention_limit_reached:m.recent_reservations.length===512,
      active,target_lock:targetLock,target_waiters:waiters,recent:current,
      targets:Object.entries(rows).map(([id,n])=>({output_number:n,output_record_id:id,
        current_occupancy:current.some(r=>r.output_number===n),
        active_or_waiting:[active,targetLock,...waiters].some(r=>r?.output_number===n)})),
      // A current ledger miss is never proof there was no historical reservation.
      absence_proves_no_historical_reservation:false});
  }
  return {schema:"issue3159.live-schedule-authority.v1",read_only:true,production_mutations:0,lanes:reports};
}
export default {async fetch(request,env){
  if(request.method!=="GET"||new URL(request.url).pathname!=="/report"||new URL(request.url).search)return new Response("Not found",{status:404});
  if(!env.AUDIT_TOKEN||request.headers.get("Authorization")!=="Bearer "+env.AUDIT_TOKEN)return new Response("Unauthorized",{status:401});
  try{return Response.json(await audit(env.STUDIO_SCHEDULE_RESERVATIONS),{headers:{"Cache-Control":"no-store"}});}
  catch{return Response.json({ok:false,error:"exact_live_lane_read_failed"},{status:503});}
}};
