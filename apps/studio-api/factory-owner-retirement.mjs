/** Factory owner retirement: editorial disposition only; no approval, deletion,
 * provider action, scheduling or release of holds. Exact user action; no polling.
 * Initial rollout only for demonstrably disarmed, never-dispatched outputs.
 */
const REC=/^rec[A-Za-z0-9]{14}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const FACTORY_RETIRE_RECEIPT="SM_Factory_Owner_Retirement_v1";
const deny=(message,status=409)=>{throw Object.assign(new Error(message),{status});};
const e=encodeURIComponent;
const SCALARS=["id","airtable_record_id","output_number","content_item_id","content_profile_id","platform","platform_output_type","output_status","review_status","publish_status","render_status","updated_at","do_not_publish","auto_publish_enabled","publish_retry_eligible","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","publish_next_retry_at","production_approved_at","publish_hold_set_at","publish_hold_reason","publish_hold_source","test_run_id","remotion_job_id","youtube_stage","tiktok_draft_status"];
const OWNER=",parent:content_items!platform_outputs_content_item_id_fkey(id,content_profile_id),profile:content_profiles!platform_outputs_content_profile_id_fkey(id,airtable_record_id)";
const one=(rows,id)=>{if(!Array.isArray(rows)||rows.length!==1||rows[0].airtable_record_id!==id)deny("Exact output unavailable or ambiguous.");return rows[0];};
function scope(row,auth){
  const p=row.profile;
  if(!UUID.test(row.id)||!p||!REC.test(p.airtable_record_id)||p.id!==row.content_profile_id||
     row.parent?.id!==row.content_item_id||row.parent?.content_profile_id!==p.id||
     !auth.authorized_profile_ids.includes(p.airtable_record_id))deny("Output is outside your authorized profile scope.",403);
  return p.airtable_record_id;
}
function eligibility(row){
  return ["Ready for Review","Changes Requested","In Production"].includes(row.output_status)&&
    ["","Review Sent","Pending Review","Pending","Changes Requested"].includes(String(row.review_status||""))&&
    ["Native Photo Route","Rendered"].includes(row.render_status)&&
    row.publish_status==="Not Ready"&&row.do_not_publish===true&&row.auto_publish_enabled===false&&row.publish_retry_eligible===false&&
    !["scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","publish_next_retry_at","production_approved_at","publish_hold_set_at","publish_hold_reason","publish_hold_source","test_run_id","remotion_job_id","youtube_stage","tiktok_draft_status"].some(k=>row[k])&&
    Number.isFinite(Date.parse(row.updated_at));
}
function unsafeHistory(detail){
  const bag=detail.error_messages;
  if(bag!==null&&(!bag||typeof bag!=="object"||Array.isArray(bag)))return true;
  if(detail.platform_publish_response||detail.platform_publish_response_text)return true;
  // Unknown provider/approval/dispatch/reservation/active review evidence is not
  // an editorial-only disposition. Keep those recoveries with their owners.
  return Object.entries(bag||{}).some(([k,v])=>v!=null&&v!==false&&v!==0&&v!==""&&
    (k===FACTORY_RETIRE_RECEIPT||/publish.*(attempt|dispatch|lock|receipt|start)|provider|container.*id|post.*id|media.*id|creation.*id|schedule|reservation|approval|safety.*hold|review.*hold|creative.*qa|retire|disposition/i.test(k)));
}
const same=(a,b,k)=>k==="updated_at"?Date.parse(a[k])===Date.parse(b[k]):JSON.stringify(a[k])===JSON.stringify(b[k]);
export async function retireFactoryOutput({id,payload,authorization,rest,withLock,verifyFence,verifyLane,now=()=>new Date().toISOString()}){
  const reason=typeof payload?.reason==="string"?payload.reason.trim():"", requestId=String(payload?.request_id||"");
  const auth=authorization;
  if(!REC.test(id)||payload?.kind!=="output"||payload?.confirm_retirement!==true||!UUID.test(requestId)||reason.length<5||reason.length>500)
    deny("Exact output, explicit retirement confirmation and a 5–500 character reason are required.",400);
  if(!auth?.authenticated||!auth?.authorized||auth.permissions?.outputs_review!==true||
     !(auth.permissions.publishing_control===true||auth.permissions.tenant_admin===true)||
     !REC.test(String(auth.user?.record_id||""))||!Array.isArray(auth.authorized_profile_ids))deny("Authorized Factory reviewer with publishing control required.",403);
  return withLock(id,async()=>{
    const base="platform_outputs?airtable_record_id=eq."+e(id);
    const row=one(await rest(base+"&select="+SCALARS.join(",")+OWNER+"&limit=2"),id);
    const profile=scope(row,auth);
    if(row.output_status!=="Skipped"&&!eligibility(row))deny("Output is not a safely disarmed, unscheduled Factory item. Resolve any publishing, approval or active production evidence first.");
    const exact="platform_outputs?id=eq."+e(row.id);
    const detail=one(await rest(exact+"&updated_at=eq."+e(row.updated_at)+"&select=airtable_record_id,error_messages,platform_publish_response,platform_publish_response_text&limit=2"),id);
    const bag=detail.error_messages||{};
    if(new TextEncoder().encode(JSON.stringify(detail)).byteLength>64*1024)deny("Retirement evidence exceeds the bounded review budget; Studio inspection required.");
    const prior=bag[FACTORY_RETIRE_RECEIPT];
    if(row.output_status==="Skipped"){
      if(prior?.request_id===requestId&&prior?.actor_record_id===auth.user.record_id&&prior?.reason===reason&&prior?.output_id===row.id&&prior?.publishing_authorized===false&&row.do_not_publish===true&&row.auto_publish_enabled===false)
        return {id,retired:true,verified:true,already_retired:true,receipt:prior,message:"Output was already retired. Original receipt preserved."};
      deny("Output is already Skipped. No new disposition was written.");
    }
    if(unsafeHistory(detail))deny("Saved provider, scheduling or active review evidence requires separate reconciliation. Nothing changed.");
    if(!(await verifyFence(id))||!(await verifyLane(profile,row.platform,id)))deny("Publishing or schedule authority is busy, unavailable or has an existing reservation. Nothing changed.");
    const at=now();
    const receipt={schema:"studio.factory.owner-retirement.1",request_id:requestId,at,actor_record_id:auth.user.record_id,reason,output_id:row.id,output_number:row.output_number,content_profile_id:row.content_profile_id,previous_output_status:row.output_status,previous_review_status:row.review_status,previous_publish_status:row.publish_status,previous_revision:row.updated_at,original_history_preserved:true,original_hold_preserved:true,publishing_authorized:false};
    const patch={output_status:"Skipped",updated_at:at,error_messages:{...bag,[FACTORY_RETIRE_RECEIPT]:receipt}};
    const cas=exact+"&airtable_record_id=eq."+e(id)+"&updated_at=eq."+e(row.updated_at)+"&output_status=eq."+e(row.output_status)+"&do_not_publish=eq.true&auto_publish_enabled=eq.false&publish_retry_eligible=eq.false&publish_status=eq.Not%20Ready&scheduled_post_date=is.null&studio_scheduled_at=is.null&youtube_scheduled_publish_at=is.null&published_at=is.null&platform_post_url=is.null&select=id";
    const ack=await rest(cas,{method:"PATCH",body:patch,headers:{Prefer:"return=representation"}});
    if(!Array.isArray(ack)||ack.length!==1||ack[0].id!==row.id)deny("Retirement not confirmed; reload the exact output before attempting any action.");
    const after=one(await rest(exact+"&select="+SCALARS.join(",")+",error_messages&limit=2"),id);
    if(after.output_status!=="Skipped"||Date.parse(after.updated_at)!==Date.parse(at)||
       SCALARS.some(k=>!["output_status","updated_at"].includes(k)&&!same(after,row,k))||
       JSON.stringify(after.error_messages)!==JSON.stringify(patch.error_messages)){
      // JSONB key ordering is not guaranteed; use key-sorted equivalence below.
      const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
      if(after.output_status!=="Skipped"||Date.parse(after.updated_at)!==Date.parse(at)||SCALARS.some(k=>!["output_status","updated_at"].includes(k)&&!same(after,row,k))||JSON.stringify(canonical(after.error_messages))!==JSON.stringify(canonical(patch.error_messages)))deny("Retirement write requires independent reconciliation; do not retry.");
    }
    return {id,retired:true,verified:true,receipt,message:"Output retired. Media, publishing hold and audit history preserved."};
  });
}
