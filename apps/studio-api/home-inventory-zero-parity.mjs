// Read-only guard for suspicious all-zero Home approved inventory rows.
// A positive typed witness proves the zero requires investigation, not that
// this witness is necessarily a member of the exact legacy Home predicate.
export async function auditHomeInventoryZeros(rows, read) {
  if (!Array.isArray(rows) || !rows.length) return {status:"unavailable",findings:[]};
  const platforms=["Facebook","Instagram","TikTok","YouTube"];
  const suspects=rows.filter(row=>row?.approved_unpublished===0 && platforms.every(p=>row?.ready_by_platform?.[p]===0));
  const results=await Promise.all(suspects.map(async row=>{
    const profileId=String(row.id||"");
    if (!/^rec[A-Za-z0-9]{14}$/.test(profileId)) throw new Error("invalid Home profile identity");
    const profiles=await read("content_profiles?airtable_record_id=eq."+encodeURIComponent(profileId)+"&select=id&limit=2");
    if (!Array.isArray(profiles)||profiles.length!==1||!/^([a-f0-9-]{36})$/i.test(String(profiles[0]?.id||""))) throw new Error("Home profile resolution incomplete");
    const witness=await read("platform_outputs?content_profile_id=eq."+profiles[0].id+"&output_status=eq.Approved%20for%20Publishing&review_status=eq.Approved&publish_status=in.(Ready%20to%20Schedule,Ready%20to%20Publish)&do_not_publish=eq.false&test_run_id=is.null&published_at=is.null&or=(platform_post_url.is.null,platform_post_url.eq.)&select=airtable_record_id,platform&limit=1");
    if (!Array.isArray(witness)||witness.length>1) throw new Error("Home approved witness read incomplete");
    return witness.length?{signature:"QA-HOME-PROFILE-ZERO",profile_id:profileId,profile_name:row.name,witness_output_id:witness[0].airtable_record_id,platform:witness[0].platform}:null;
  }));
  const findings=results.filter(Boolean);
  return {status:findings.length?"suspected_mismatch":"no_zero_witness",findings};
}

/** An autonomous receipt is not exact inventory parity: this is a bounded
 * independent investigation of all-zero Home profiles. Never mutate Home. */
export async function inspectHomeInventorySnapshot(snapshot, read, checkedAt=Date.now()) {
  const receipt={signature:"QA-HOME-PROFILE-ZERO",checked_at:new Date(checkedAt).toISOString(),
    snapshot_generation:String(snapshot?.generation||"")||null,
    snapshot_at:Number(snapshot?.at||0)||null,checked_profiles:0,findings:[]};
  const rows=snapshot?.rows;
  if(snapshot?.complete!==true||snapshot?.schemaVersion!==6||snapshot?.readSource!=="supabase"||!receipt.snapshot_generation||!receipt.snapshot_at||
      !Array.isArray(rows)||!rows.length||rows.length>20||
      new Set(rows.map(row=>row?.id)).size!==rows.length||
      rows.some(row=>!/^rec[A-Za-z0-9]{14}$/.test(String(row?.id||""))||
          !Number.isSafeInteger(row.approved_unpublished)||row.approved_unpublished<0||
          !["Facebook","Instagram","TikTok","YouTube"].every(p=>Number.isSafeInteger(row.ready_by_platform?.[p])&&row.ready_by_platform[p]>=0)||
          Object.values(row.ready_by_platform).reduce((sum,count)=>sum+count,0)!==row.approved_unpublished)){
    return {...receipt,status:"unavailable",reason:"complete_snapshot_not_verified"};
  }
  try{
    const result=await auditHomeInventoryZeros(rows,read);
    return {...receipt,checked_profiles:rows.length,...result};
  }catch(error){
    return {...receipt,status:"unavailable",reason:String(error?.message||error).slice(0,160)};
  }
}

// Operational evidence only, not a second canonical inventory or recovery owner.
// Called solely by the existing natural scheduled Quality lease.
export const SCHEDULED_HOME_QA_RECEIPT_KEY="studio/state/qa-home-inventory-scheduled-v1.json";
export async function recordScheduledHomeInventoryAudit(bucket, receipt, scheduledMs) {
  if(!bucket?.get||!bucket?.put||!Number.isSafeInteger(scheduledMs)||scheduledMs<=0)
    throw new Error("scheduled Home QA receipt unavailable");
  if(receipt?.signature!=="QA-HOME-PROFILE-ZERO"||!["unavailable","no_zero_witness","suspected_mismatch"].includes(receipt.status))
    throw new Error("invalid scheduled Home QA result");
  const checked=Date.parse(receipt.checked_at||"");
  const evidence={
    signature:"QA-HOME-PROFILE-ZERO",
    origin:"natural_quality_schedule",
    scheduled_at:scheduledMs,
    checked_at:Number.isFinite(checked)?checked:Date.now(),
    snapshot_generation:receipt.snapshot_generation||null,
    snapshot_at:receipt.snapshot_at||null,
    checked_profiles:Number(receipt.checked_profiles||0),
    status:receipt.status,
    findings:(receipt.findings||[]).slice(0,20).map(f=>({profile_id:f.profile_id,witness_output_id:f.witness_output_id,platform:f.platform})),
  };
  const current=await bucket.get(SCHEDULED_HOME_QA_RECEIPT_KEY);
  if(current && Number((await current.json()).scheduled_at)>=scheduledMs)return {status:"superseded"};
  if(current&&!current.etag)throw new Error("scheduled Home QA receipt ETag missing");
  const headers=new Headers();
  if(current)headers.set("If-Match",current.httpEtag||'"'+current.etag+'"');
  else headers.set("If-None-Match","*");
  const saved=await bucket.put(SCHEDULED_HOME_QA_RECEIPT_KEY,JSON.stringify(evidence),{onlyIf:headers,httpMetadata:{contentType:"application/json"}});
  return {status:saved?"recorded":"superseded"};
}
