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
