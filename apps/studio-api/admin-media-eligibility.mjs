import {airtableShapedLibraryAssetFromSupabase} from "./supabase-pipeline-reads.mjs";
import {describeRestrictedIdeaAsset} from "./idea-library-restriction-display.mjs";
import {overlayOnlyHold,ownerMayOverride} from "./existing-photo-overlay-override.mjs";
const REC=/^rec[A-Za-z0-9]{14}$/;
const str=x=>String(x??"").trim();
const enc=encodeURIComponent;
const fields="airtable_record_id,asset_name,media_class,asset_role,asset_status,active,do_not_use,google_drive_file_id,mime_type,file_size_bytes,metadata,updated_at";
const soft=new Set(["low quality","wrong subject","other"]);
function reasons(row){return Array.isArray(row?.metadata?.exclusion_reasons)?row.metadata.exclusion_reasons.map(str).filter(Boolean):[];}
export function adminMediaDecision(row,profileId,reject){
 const m=row?.metadata||{},flags=reasons(row),deny=block_reason=>({action:null,block_reason});
 if(!REC.test(str(row?.airtable_record_id))||m.content_profile_airtable_id!==profileId)return deny("Asset scope not verified");
 const receipt=m.existing_overlay_override;
 if(overlayOnlyHold(row,profileId))return {action:"overlay",block_reason:null};
 if(receipt?.state==="prepared")return {action:"overlay_resume",block_reason:null};
 if(row.active!==true||row.do_not_use!==false||row.asset_status!=="Available"||!str(row.google_drive_file_id))return deny("Inactive, held or missing asset: repair in Asset Manager");
 if(!["owned","licensed","public domain","cleared"].includes(str(m.rights_status).toLowerCase()))return deny("Media rights must be resolved");
 if(str(m.classification_status).toLowerCase()!=="classified")return deny("Complete classification first");
 if(receipt||/QA-ASSET-THIRD-PARTY-OVERLAY:\s*(BLOCKED|REVIEW|Review required)|copyright|legal hold|missing\/deleted/i.test(str(m.potential_match_notes)))return deny("Protected original or safety review required");
 if(!flags.length||flags.some(x=>!soft.has(x.toLowerCase())))return deny("Not a supported classification-only correction");
 if(!["Image","Video","Graphic"].includes(row.media_class)||!/^image\/|^video\//i.test(str(row.mime_type)))return deny("Unsupported media type");
 if(row.media_class==="Video"&&str(m.drive_access_status).toLowerCase()!=="public")return deny("Video Drive access must be verified");
 const proposed={...row,metadata:{...m,raw_source_eligibility:"Eligible",exclusion_reasons:[]}};
 if(reject(airtableShapedLibraryAssetFromSupabase(proposed),{allowVideo:true,allowLowQuality:false}))return deny("Other library eligibility checks still fail");
 return {action:"eligible",block_reason:null};
}
export async function handleAdminMediaEligibility({request,url,env,authorization,profileId,rest,reject,respond}){
 const err=(status,error)=>respond({ok:false,error},status);
 if(!authorization?.permissions?.tenant_admin||!REC.test(str(authorization?.user?.record_id))||!REC.test(profileId))return err(403,"Administrator identity and exact profile required");
 const scope="media_assets?metadata->>content_profile_airtable_id=eq."+enc(profileId);
 const match=/^\/api\/operations\/media-eligibility\/(rec[A-Za-z0-9]{14})\/eligible$/.exec(url.pathname);
 if(request.method==="GET"&&!match){
  const offset=Number(url.searchParams.get("offset")||0),q=str(url.searchParams.get("q"));
  if(!Number.isSafeInteger(offset)||offset<0||offset>100000||q.length>100||/[(),*"\\%]/.test(q))return err(400,"Invalid search or page");
  const filter="&or=(metadata->>raw_source_eligibility.eq.Ineligible,metadata->>exclusion_reasons.neq.[],do_not_use.eq.true,active.eq.false,asset_status.neq.Available)";
  const result=await rest(env,scope+filter+(q?"&asset_name=ilike.*"+enc(q)+"*":"")+"&select="+fields+"&order=airtable_record_id.asc&limit=51&offset="+offset);
  if(!Array.isArray(result))return err(503,"Restricted media inventory unavailable");
  const records=result.slice(0,50).filter(row=>row.metadata?.content_profile_airtable_id===profileId).filter(row=>row.do_not_use||row.active===false||row.asset_status!=="Available"||reasons(row).some(x=>x.toLowerCase()!=="low quality")||str(row.metadata?.raw_source_eligibility).toLowerCase()==="ineligible").map(row=>{
    let d=adminMediaDecision(row,profileId,reject);
    if(d.action?.startsWith("overlay")&&!ownerMayOverride(authorization))d={action:null,block_reason:"Owner original review required"};
    return {id:row.airtable_record_id,name:row.asset_name,media_class:row.media_class,revision:row.updated_at,reasons:describeRestrictedIdeaAsset(airtableShapedLibraryAssetFromSupabase(row).fields),preview_available:!!row.google_drive_file_id&&!row.do_not_use&&row.active===true, ...d,
    ...(d.action==="overlay"?{override_asset_id:row.airtable_record_id,override_revision:row.updated_at}:d.action==="overlay_resume"?{override_resume_asset_id:row.airtable_record_id}:{})};
  });
  return respond({ok:true,profile_id:profileId,records,has_more:result.length>50,next_offset:offset+50},200);
 }
 if(!match||request.method!=="POST")return err(405,"Method not allowed");
 let body;try{body=await request.json()}catch{return err(400,"Valid confirmation required")}
 const id=match[1],reason=str(body?.reason);
 if(body?.confirm_id!==id||body?.rights_confirmed!==true||reason.length<12||reason.length>500||!str(body?.revision))return err(400,"Exact asset, revision, reviewed rights and reason required");
 const exact=scope+"&airtable_record_id=eq."+id;
 const rows=await rest(env,exact+"&select="+fields+"&limit=2");
 const row=Array.isArray(rows)&&rows.length===1?rows[0]:null;
 if(!row||row.metadata?.content_profile_airtable_id!==profileId)return err(404,"Asset unavailable");
 if(row.updated_at!==body.revision)return err(409,"Asset changed; refresh before overriding");
 const d=adminMediaDecision(row,profileId,reject);
 if(d.action!=="eligible")return err(409,d.block_reason||"Use protected review");
 const m=row.metadata,history=Array.isArray(m.admin_eligibility_overrides)?m.admin_eligibility_overrides:[];
 if(history.length>=100)return err(409,"Eligibility history requires administrative reconciliation");
 const audit={actor:authorization.user.record_id,at:new Date().toISOString(),reason,source_revision:row.updated_at,previous_eligibility:m.raw_source_eligibility||null,previous_reasons:reasons(row),rights_confirmed:true};
 const saved=await rest(env,exact+"&updated_at=eq."+enc(row.updated_at)+"&select="+fields,{method:"PATCH",headers:{Prefer:"return=representation"},body:{updated_at:audit.at,metadata:{...m,raw_source_eligibility:"Eligible",exclusion_reasons:[],admin_eligibility_overrides:[...history,audit]}}});
 const after=Array.isArray(saved)&&saved.length===1?saved[0]:null;
 if(!after||after.airtable_record_id!==id||after.metadata?.content_profile_airtable_id!==profileId||after.metadata?.raw_source_eligibility!=="Eligible"||reasons(after).length||after.metadata?.admin_eligibility_overrides?.at(-1)?.actor!==audit.actor||after.metadata?.admin_eligibility_overrides?.at(-1)?.at!==audit.at||reject(airtableShapedLibraryAssetFromSupabase(after),{allowVideo:true,allowLowQuality:false}))return err(409,"Eligibility write not verified; refresh before retrying");
 return respond({ok:true,id,eligible:true,audit},200);
}
