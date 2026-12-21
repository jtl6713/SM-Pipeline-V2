/**
 * Fail-closed ordinary Item4 output-family check at the AUTHENTICATED Factory
 * approval boundary. This native Supabase snapshot is separate from Quality
 * sampling and from the database's promotion/review transition triggers.
 *
 * No writes; never interpret missing linked rows as proof of completion.
 */
const key=(p,t)=>String(p||"")+"::"+String(t||"");
const arr=x=>Array.isArray(x)?x:[];
const active=o=>o&&o.output_status!=="Skipped"&&o.output_status!=="Cancelled";
export function committedItem4FamilyIssue(request){
  if(!request || request.output_plan?.schema_version!=="item4.output-plan.1")
    return null; // Legacy source follows its existing independent approval gates.
  if(request.request_status!=="Promoted")return "production_request_not_promoted";
  const items=arr(request.output_plan?.items).filter(x=>x?.enabled!==false);
  if(!items.length||items.length>24||items.some(x=>!x.platform||!x.output_type)
    ||new Set(items.map(x=>key(x.platform,x.output_type))).size!==items.length)
    return "item4_plan_invalid_or_ambiguous";
  const parent=request.parent,pros=arr(request.plans),outputs=arr(parent?.outputs).filter(active);
  if(!request.id||!parent||parent.id!==request.promoted_content_item_id
    ||parent.production_request_id!==request.id||!parent.content_profile_id)
    return "item4_parent_ownership_invalid";
  const enabled=pros.filter(p=>p?.enabled===true);
  if(enabled.length!==items.length)return "enabled_destination_count_mismatch";
  if(outputs.length!==items.length)return "native_platform_output_count_mismatch";
  const proNames=new Set(),proOutputs=new Set();
  const byId=new Map(outputs.map(o=>[o.id,o]));
  if(byId.size!==outputs.length||byId.has(null)||byId.has(undefined))
    return "output_identity_duplicate_or_missing";
  for(const pro of enabled){
    const name=key(pro.platform,pro.output_type);
    if(!items.some(i=>key(i.platform,i.output_type)===name)
        ||proNames.has(name)||!pro.platform_output_id
        ||proOutputs.has(pro.platform_output_id)
        ||pro.production_request_id!==request.id
        ||pro.content_item_id!==parent.id)
      return "planned_destination_missing_duplicate_or_unlinked";
    const output=byId.get(pro.platform_output_id);
    if(!output || output.content_item_id!==parent.id
       ||output.content_profile_id!==parent.content_profile_id
       ||output.platform!==pro.platform
       ||output.studio_output_type!==pro.output_type)
      return "platform_output_link_or_owner_mismatch";
    proNames.add(name);proOutputs.add(pro.platform_output_id);
  }
  if(proNames.size!==items.length||proOutputs.size!==outputs.length)
    return "orphaned_platform_output";
  return null;
}
