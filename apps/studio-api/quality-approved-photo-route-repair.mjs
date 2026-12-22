// #3466: repair only missing route metadata from a genuine, current Factory
// photo-package receipt. Never substitute media, reapprove, rearm or dispatch.
import {ordinaryTikTokPhotoMatches,verifyOrdinaryTikTokPhotoPackage} from "./ordinary-tiktok-photo-guard.mjs";
import {renderingReviewHoldPresent} from "./rendering-review-publication-hold.mjs";
import {withOutputApprovalLock} from "./output-approval-lease.mjs";
import {factorySupabaseReservationRows} from "./factory-supabase-approval.mjs";
import {supabaseRest} from "./supabase-pipeline-reads.mjs";

const rec=v=>/^rec[A-Za-z0-9]{14}$/.test(String(v||""));
const present=v=>v!=null&&v!==false&&v!==0&&v!==""&&v!=="0";
const stableJson=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==="object"&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const same=(a,b)=>stableJson(a)===stableJson(b);
const key="Studio_3466_Autonomous_Photo_Route_Repair_v1";
const receiptKey="SM_Factory_Supabase_Approval_Receipt";
const no=reason=>({status:"skipped",reason,publish_actions:0,schedule_actions:0});
const eq=(k,v)=>k+"=eq."+encodeURIComponent(v);
const one=a=>Array.isArray(a)&&a.length===1?a[0]:null;
const remoteKeys=["Platform_Post_ID","Platform_Media_ID","Manual_Published_URL","TikTok_Draft_Publish_ID","TikTok_Draft_Response_JSON","TikTok_Draft_Delivered_At","TikTok_Draft_Email_Sent_At","Publish_Locked_By","Publish_Locked_At","Replace_Transaction_ID","Replace_Fingerprint"];
const allowedMissing=(v,expected)=>v==null||v===""||v===expected;
export function planApprovedPhotoRouteRepair(entry,now=Date.now(),{preventive=false}={}){
 const r=entry?.row,f=entry?.record?.fields||{},b=r?.error_messages||{},a=b[receiptKey],p=a?.tiktok_photo_package;
 if(!r||!rec(r.airtable_record_id)||!r.id||!r.updated_at||r.platform!=="TikTok"||r.platform_output_type!=="TikTok Slideshow"||
    r.publish_method!=="Automated"||r.render_status!=="Native Photo Route"||r.output_status!=="Approved for Publishing"||r.review_status!=="Approved"||
    (preventive?(!["Ready to Schedule","Ready to Publish"].includes(r.publish_status)||
      ![null,undefined,"","Waiting for Schedule","Ready for Assets","Not Selected"].includes(r.tiktok_draft_status)||
      r.publish_retry_eligible===false||r.publish_next_retry_at||
      (r.image_output_selected!=null&&r.image_output_selected!==true)||
      [b.Publish_Error_Stage,b.Publish_Error_Message,b.Studio_Publish_Dispatch_At,b.Studio_Publish_Dispatch_Note,b.Publish_Started_At,b.Last_Publish_Attempt_At,b.Manual_Completion_Status,b.Manual_Fallback_Required,
       b.TikTok_Draft_Status,b.TikTok_Draft_Last_Checked_At,b.TikTok_Draft_Poll_Attempt_Count].some(present)||
      Number(b.Studio_Publish_Dispatch_Count||0)!==0||Number(b.Publish_Attempt_Count||0)!==0):
      (!["Failed","Ready to Schedule","Ready to Publish"].includes(r.publish_status)||
      !["Failed","Retry Pending","Needs Asset Repair"].includes(r.tiktok_draft_status)||
      !["TTD0_ROUTE","TTD0_ASSETS"].includes(b.Publish_Error_Stage)))||
    r.do_not_publish!==false||r.auto_publish_enabled!==true||r.test_run_id||r.publish_hold_reason||r.publish_hold_set_at||r.publish_hold_released_at||
    r.published_at||r.platform_post_url||r.platform_publish_response||r.platform_publish_response_text||
    !Number.isFinite(Date.parse(r.scheduled_post_date))||Date.parse(r.scheduled_post_date)<=now+900000||
    Date.parse(r.scheduled_post_date)!==Date.parse(r.studio_scheduled_at)||
    (preventive&&Date.parse(r.scheduled_post_date)>now+48*3600000)||
    !same(f[receiptKey],a)||!p||b[key]||remoteKeys.some(k=>present(f[k])||present(b[k]))||
    renderingReviewHoldPresent(k=>f[k]??b[k])||b.SM_2618_Creative_QA_Hold?.publishing_permitted===false||
    Date.parse(a.scheduled_for)!==Date.parse(r.scheduled_post_date)||!Number.isFinite(Date.parse(a.approved_at))||
    Date.parse(a.approved_at)>now)return null;
 const clips=p.identity?.[7],n=clips?.length;
 if(!Number.isInteger(n)||n<1||n>34||r.selected_clip_count!==n)return null;
 const type=n===1?"Single Photo":"Photo Carousel";
 // Conflicting, nonempty metadata requires separate evidence, not overwrite.
 if(!allowedMissing(r.image_count,n)||!allowedMissing(r.asset_aspect_family,"9:16")||
    !allowedMissing(r.tiktok_draft_type,type)||!allowedMissing(b.Image_Publish_Mode,"TikTok Draft")||
    !allowedMissing(b.Image_Output_Type,type))return null;
 const fields={image_count:n,asset_aspect_family:"9:16",image_output_selected:true,tiktok_draft_type:type};
 const bag={...b,Image_Publish_Mode:"TikTok Draft",Image_Output_Type:type};
 if(Object.entries(fields).every(([k,v])=>r[k]===v)&&b.Image_Publish_Mode===bag.Image_Publish_Mode&&b.Image_Output_Type===bag.Image_Output_Type)return null;
 const projected={...entry,row:{...r,...fields,error_messages:bag},record:{...entry.record,fields:{...f,
    Image_Count:n,Asset_Aspect_Family:"9:16",Image_Output_Selected:true,TikTok_Draft_Type:type,
    Image_Publish_Mode:"TikTok Draft",Image_Output_Type:type}}};
 if(!ordinaryTikTokPhotoMatches(projected))return null;
 return {fields,bag,projected,clips};
}
export async function repairApprovedPhotoRoute(env,rid,{
 rest=(q,o)=>supabaseRest(env,q,o),read=async()=> (await factorySupabaseReservationRows(env,[rid],{rest})).get(rid),
 lock=fn=>withOutputApprovalLock(env.STUDIO_MEDIA,rid,fn),
 verify=entry=>verifyOrdinaryTikTokPhotoPackage(entry,{rest}),now=Date.now,preventive=false,
 expectedRevision=null,expectedProfile=null,failedOnly=false,healthy=()=>true,
 fence=()=>env.STUDIO_MEDIA.get("studio/state/initial-publish-fence/v1/"+rid+".json")
}={}){
 if(!rec(rid))return no("invalid_identity");
 if(failedOnly&&(!expectedRevision||!rec(expectedProfile)))return no("cached_revision_changed");
 if(!healthy())return no("scope_or_health_unverified");
 if(preventive&&env.STUDIO_3159_PREDUE_PHOTO_REPAIR_DISABLED==="true")return no("predue_repair_disabled");
 return lock(async()=>{
  if((preventive||failedOnly)&&await fence())return no("prior_first_send_fence");
  if(!healthy())return no("scope_or_health_unverified");
  const before=await read();
  if(expectedRevision!==null&&before?.row?.updated_at!==expectedRevision)return no("cached_revision_changed");
  if(expectedProfile!==null&&before?.profileId!==expectedProfile)return no("cached_profile_changed");
  if(failedOnly&&before?.row?.publish_status!=="Failed")return no("cached_revision_changed");
  const plan=planApprovedPhotoRouteRepair(before,now(),{preventive});
  if(!plan)return no("no_exact_current_approval_or_missing_metadata");
  if(!healthy())return no("scope_or_health_unverified");
  const r=before.row,ids=plan.clips.map(c=>c[1]);
  const assets=await rest("media_assets?airtable_record_id=in.("+ids.join(",")+")&select=airtable_record_id,google_drive_file_id,active,do_not_use,metadata&limit="+(ids.length+1));
  if(!Array.isArray(assets)||assets.length!==ids.length||!plan.clips.every(c=>{
    const a=one(assets.filter(x=>x.airtable_record_id===c[1]));
    return a?.active===true&&a.do_not_use===false&&a.google_drive_file_id===c[2]&&a.metadata?.rights_status==="Owned"&&a.metadata?.content_profile_airtable_id===before.profileId;
  }))return no("source_ownership_unverified");
  if(!healthy())return no("scope_or_health_unverified");
  if(!await verify(plan.projected))return no("approved_photo_bytes_or_claim_unverified");
  if(!healthy())return no("scope_or_health_unverified");
  const latest=await read(),next=planApprovedPhotoRouteRepair(latest,now(),{preventive});
  if(!next||!same(latest,before))return no("revision_changed");
  if(!healthy())return no("scope_or_health_unverified");
  const claims=await rest("tiktok_handoff_claims?"+eq("output_record_id",rid)+"&select=output_record_id&limit=2");
  if(!Array.isArray(claims)||claims.length)return no("prior_handoff_claim");
  if((preventive||failedOnly)&&await fence())return no("prior_first_send_fence");
  const at=new Date(now()).toISOString();
  const receipt={version:"3466-approved-photo-route-v1",at,approval_request:r.error_messages[receiptKey].request_id,
    ...(preventive?{mode:"predue_metadata_only"}:{}),
    output_record_id:rid,prior_fields:Object.fromEntries(Object.keys(plan.fields).map(k=>[k,r[k]??null])),
    prior_image_mode:r.error_messages.Image_Publish_Mode??null,prior_image_type:r.error_messages.Image_Output_Type??null,
    original_schedule:r.scheduled_post_date,provider_writes:0,rearm_authorized:false};
  const mutation={...plan.fields,error_messages:{...plan.bag,[key]:receipt},updated_at:at};
  const path="platform_outputs?"+eq("id",r.id)+"&"+eq("airtable_record_id",rid)+"&"+eq("updated_at",r.updated_at)+
    "&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&do_not_publish=eq.false&publish_hold_reason=is.null&published_at=is.null&platform_post_url=is.null&test_run_id=is.null&select=id";
  if(!healthy())return no("scope_or_health_unverified");
  const changed=await rest(path+(failedOnly?"&publish_status=eq.Failed":""),{method:"PATCH",body:mutation,headers:{Prefer:"return=representation"}});
  if(one(changed)?.id!==r.id)return no("commit_not_confirmed");
  const after=await read();
  const stable=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!Object.keys(mutation).includes(k)));
  if(!after||!same(stable(after.row),stable(r))||!same(after.row.error_messages,mutation.error_messages)||
    !Object.entries(plan.fields).every(([k,v])=>after.row[k]===v))throw Error("photo_route_repair_readback_unconfirmed");
  return {status:"repaired_metadata",output:r.output_number,publish_actions:0,schedule_actions:0,rearm_authorized:false};
 });
}
