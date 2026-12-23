// #3743: bounded native gallery handoff repair. Never rebuild creative or
// infer approval from an old receipt. Reuse the existing native package gate.
import {supabaseRest,inspectFactoryNativeSlideInventory} from "./supabase-pipeline-reads.mjs";
import {preflightStudioOwnerGallery} from "./native-gallery-package-guard.mjs";
import {TARGET_FIELDS,hasProviderEvidence,verifyBytes} from "./quality-native-review-repair.mjs";
import {oldClaimSafe} from "./quality-native-media-rebuild.mjs";
import {withOutputApprovalLock} from "./output-approval-lease.mjs";
import {runnerWorkerLease,startRunnerWorkerLeaseHeartbeat} from "./worker-shared-admission.mjs";

const KEY="SM_Studio_Native_Gallery_2873",REPAIR="SM_Quality_Gallery_Handoff_3743";
const REC=/^rec[A-Za-z0-9]{14}$/,UUID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i,SHA=/^[a-f0-9]{64}$/;
const one=x=>Array.isArray(x)&&x.length===1?x[0]:null;
const eq=(k,v)=>k+"="+(v==null?"is.null":"eq."+encodeURIComponent(String(v)));
const stable=x=>JSON.stringify(x,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const result=(status,reason,more={})=>({signature:"QA-NATIVE-GALLERY-HANDOFF-3743-v1",status,reason,...more,approval_actions:0,schedule_actions:0,publish_actions:0});
const bagOf=row=>row?.error_messages||{};
const gallery=row=>(row?.platform==="Instagram"&&row.platform_output_type==="Instagram Carousel"&&row.studio_output_type==="Carousel")||(row?.platform==="Facebook"&&row.platform_output_type==="Facebook Photo Set"&&row.studio_output_type==="Multi-Image Post");
const noAuthority=row=>{
  const bag=bagOf(row);
  return row.do_not_publish!==false||row.auto_publish_enabled!==false||row.publish_retry_eligible===true||row.production_approved_at||
    ["test_run_id","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","platform_publish_response_text","publish_asset_url"].some(k=>Boolean(row[k]))||
    ["Studio_Render_Review_Hold_Active","Factory_Review_Handoff_Safety_Hold_At","SM_2618_Creative_QA_Hold","SM_Factory_Held_Review_Receipt","Publish_Locked_By","IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID","FB_Photo_ID","IG_Child_Container_ID"].some(k=>Boolean(bag[k]))||
    bag.SM_NYC_Creative_Copy_Repair_20261122?.media_replacement_in_progress===true||
    bag.SM_NYC_Sibling_Visual_QA_Hold_20261122?.source_replacement_required===true||hasProviderEvidence(bag);
};
export function assessGalleryHandoff(row) {
  if(!gallery(row)||!UUID.test(row.id||"")||!REC.test(row.airtable_record_id||"")||!UUID.test(row.content_item_id||"")||!UUID.test(row.content_profile_id||"")||!Number.isSafeInteger(row.output_number)||row.output_number<1||!Number.isFinite(Date.parse(row.updated_at)))return result("blocked","invalid_gallery_identity");
  if(row.output_status!=="Ready for Review"||row.render_status!=="Native Photo Route"||row.publish_status!=="Not Ready"||noAuthority(row))return result("blocked","hold_schedule_or_provider_evidence");
  const bag=bagOf(row), marker=bag[KEY],sel=row.selected_assets;
  if(!marker)return result("blocked","legacy_or_missing_prepared_package_requires_media_repair");
  if(row.review_status==="Review Sent")return result("skipped","already_review_sent");
  if(![null,"","Pending","Pending Review"].includes(row.review_status)||bag[REPAIR])return result("blocked","review_state_or_prior_repair_not_eligible");
  const prepared=Date.parse(marker.prepared_at),old=bag.SM_Factory_Supabase_Approval_Receipt;
  if(old&&(!Number.isFinite(Date.parse(old.approved_at))||Date.parse(old.approved_at)>=prepared))return result("blocked","historical_approval_not_older_than_media");
  if(marker.complete!==true||marker.human_approval_required!==true||marker.provider_writes!==0||
      !REC.test(marker.request_id||"")||!SHA.test(marker.package_sha256||"")||!Number.isFinite(prepared)||prepared>Date.parse(row.updated_at)||
      sel?.authority!=="studio_owner_uploaded_exact_source"||sel.production_request_record_id!==marker.request_id||
      sel[KEY]?.package_sha256!==marker.package_sha256||sel[KEY]?.prepared_at!==marker.prepared_at||
      row.aspect_ratio!=="4:5"||!String(row.output_caption||"").trim()||
      !Array.isArray(sel.selected_clips)||sel.selected_clips.length!==row.selected_clip_count||marker.slide_count!==row.selected_clip_count||
      row.selected_clip_count<2||row.selected_clip_count>10||!Array.isArray(row.render_clip_list)||row.render_clip_list.length!==row.selected_clip_count||
      sel.selected_clips.some((c,i)=>!c||c.order!==i+1||!SHA.test(c.sha256||"")||c.url!==row.render_clip_list[i]?.url||
        c.sha256!==row.render_clip_list[i]?.sha256||c.media_asset_record_id!==row.render_clip_list[i]?.media_asset_record_id||
        c.google_drive_file_id!==row.render_clip_list[i]?.google_drive_file_id))return result("blocked","prepared_revision_unverified");
  return result("eligible","verified_package_stale_review_status",{package_sha256:marker.package_sha256,request_id:marker.request_id});
}
async function owner(read,row,decision){
  const parent=one(await read("content_items?"+eq("id",row.content_item_id)+"&select=id,content_profile_id,production_request_id&limit=2"));
  const req=one(await read("production_requests?"+eq("airtable_record_id",decision.request_id)+"&select=id,airtable_record_id,promoted_content_item_id,request_status,production_job,idea_candidate_id,updated_at,output_plan&limit=2"));
  const profile=one(await read("content_profiles?"+eq("id",row.content_profile_id)+"&select=id,airtable_record_id&limit=2"));
  if(!parent||parent.id!==row.content_item_id||parent.content_profile_id!==row.content_profile_id||!req||req.airtable_record_id!==decision.request_id||
      parent.production_request_id!==req.id||req.promoted_content_item_id!==parent.id||req.request_status!=="Promoted"||
      req.production_job?.step!=="done"||!UUID.test(req.idea_candidate_id||"")||!req.updated_at||
      !Array.isArray(req.output_plan?.items)||req.output_plan.items.filter(x=>x?.enabled!==false&&x?.platform===row.platform&&(x.output_type||x.studio_output_type)===row.studio_output_type).length!==1||
      profile?.id!==row.content_profile_id||!REC.test(profile.airtable_record_id||""))return null;
  const idea=one(await read("idea_candidates?"+eq("id",req.idea_candidate_id)+"&select=id,airtable_record_id,content_profile_id&limit=2"));
  if(idea?.id!==req.idea_candidate_id||idea.content_profile_id!==row.content_profile_id||!REC.test(idea.airtable_record_id||""))return null;
  return {idea:idea.airtable_record_id,profile:profile.airtable_record_id,request_version:req.updated_at};
}
// #4630: classify prevention evidence from the already bounded sample.
// Missing optional legacy proof is not permission to rebuild or publish.
export function classifyGalleryPrevention(row,slides,inventory) {
  const expected=Number(row.selected_clip_count);
  const finding=(blocker,next_action)=>({blocker,next_action,expected,actual:slides.length});
  if(!Number.isSafeInteger(expected)||expected<2||expected>10)
    return finding("invalid_expected_count","reconcile_exact_selected_manifest");
  if(slides.length!==expected)
    return finding(slides.length<expected?"missing_slides":"excess_slides","reconcile_exact_slide_inventory");
  const seenUrls=new Set(),seenFamilies=new Set(),seenDrive=new Set(),seenSha=new Set();
  for(let i=0;i<slides.length;i++){
    const s=slides[i],f=s.fields||{},image=String(f["Final Image URL"]||"");
    if(s.deleted_from_carousel!==false||Number(s.current_order)!==i+1||
       !Array.isArray(f["Platform Output"])||f["Platform Output"].length!==1||f["Platform Output"][0]!==row.airtable_record_id||
       !Array.isArray(f.PO_Output_ID)||f.PO_Output_ID.length!==1||f.PO_Output_ID[0]!==row.output_number)
      return finding("ownership_or_order_mismatch","reconcile_exact_slide_inventory");
    if(!image||f.Asset_4x5_Public_URL!==image||f.Asset_4x5_Public_Status!=="Ready")
      return finding("missing_public_image_binding","verify_existing_owned_media_and_public_binding");
    const family=String(f.Asset_Family_Key||""),drive=String(f["Google Drive File ID"]||"");
    const sha=String(f[KEY]?.sha256||f.SM_4630_Legacy_Owned_Replacement_v1?.sha256||
      f.SM_4630_Ferry_Distinct_Owned_Replacement_v1?.sha256||
      f.SM_Quality_Gallery_Media_QA_v1?.verified_branded_sha256||"").toLowerCase();
    if(seenUrls.has(image)||(family&&seenFamilies.has(family))||(drive&&seenDrive.has(drive))||(SHA.test(sha)&&seenSha.has(sha)))
      return finding("duplicate_source_or_image","verify_distinct_existing_owned_photos");
    seenUrls.add(image);if(family)seenFamilies.add(family);if(drive)seenDrive.add(drive);if(SHA.test(sha))seenSha.add(sha);
    if(row.platform_output_type==="Instagram Carousel"&&row.error_messages?.[KEY]&&
       (f.IG_Public_Asset_Status!=="Ready"||f.IG_Public_Asset_URL!==image))
      return finding("prepared_ig_public_binding_missing","verify_existing_public_ig_binding");
  }
  if(!inventory.verified)return finding("prepared_revision_or_review_evidence_invalid","verify_package_revision_before_review");
  return null;
}
const FIELDS=TARGET_FIELDS+",image_count,production_approved_at";
// Candidate discovery only. The locked re-read keeps the full receipt bag
// before the status write, so dropping the three historical documents here
// cannot erase them. Eligibility keys used below are retained by the Home
// projection.
const CANDIDATE_FIELDS=FIELDS.replace(",error_messages,",",error_messages:studio_home_overview_error_messages,");
const TYPES="platform_output_type=in.(Instagram%20Carousel,Facebook%20Photo%20Set)";
const STATE="output_status=eq.Ready%20for%20Review&render_status=eq.Native%20Photo%20Route&publish_status=eq.Not%20Ready&do_not_publish=eq.false&auto_publish_enabled=eq.false&test_run_id=is.null&scheduled_post_date=is.null&studio_scheduled_at=is.null&youtube_scheduled_publish_at=is.null&published_at=is.null&platform_post_url=is.null&platform_publish_response=is.null";
export async function runQualityGalleryHandoff(env,{
  read=path=>supabaseRest(env,path),
  patch=(path,body)=>supabaseRest(env,path,{method:"PATCH",body,headers:{Prefer:"return=representation"}}),
  bucket=env.STUDIO_MEDIA,lock=(id,fn)=>withOutputApprovalLock(bucket,id,fn),
  preflight=row=>preflightStudioOwnerGallery(env,row),
  claimSafe=(profile,id,version)=>oldClaimSafe(bucket,profile,id,version),
  claim=(idea,token)=>runnerWorkerLease(env,"claim",idea,token),release=(idea,token)=>runnerWorkerLease(env,"release",idea,token),
  heartbeat=(idea,token)=>startRunnerWorkerLeaseHeartbeat(env,idea,token),checkBytes=verifyBytes,
  now=()=>new Date(),limit=6,
}={}){
  const n=Math.max(1,Math.min(8,Number(limit)||6));
  // No full-table sweep: one bounded independent census and a separate stale
  // prepared-revision query so unresolved legacy creative cannot starve repair.
  const [sample,candidates]=await Promise.all([
    read("platform_outputs?"+TYPES+"&"+STATE+"&select=airtable_record_id,output_number,platform_output_type,selected_clip_count,error_messages:studio_home_overview_error_messages,review_status,output_status,render_status,publish_status,do_not_publish,auto_publish_enabled&order=updated_at.desc&limit="+n),
    read("platform_outputs?"+TYPES+"&"+STATE+"&error_messages->"+KEY+"->>complete=eq.true&or=(review_status.is.null,review_status.eq.Pending,review_status.eq.Pending%20Review)&select="+CANDIDATE_FIELDS+"&order=updated_at.asc&limit="+n),
  ]);
  if(!Array.isArray(sample)||sample.length>n||!Array.isArray(candidates)||candidates.length>n)return result("unavailable","bounded_inventory_unavailable");
  const findings=[];
  for(const row of sample){
    if(!REC.test(row.airtable_record_id||"")||!Number.isSafeInteger(row.output_number))return result("unavailable","invalid_sample_identity");
    const slides=await read("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([row.output_number]))+"&select=airtable_record_id,current_order,deleted_from_carousel,fields&order=current_order.asc&limit=12");
    const inventory=inspectFactoryNativeSlideInventory(row,slides);
    if(!Array.isArray(slides))return result("unavailable","slide_inventory_unavailable");
    const prevention=classifyGalleryPrevention(row,slides,inventory);
    if(prevention) findings.push({output_id:row.output_number,reason:"native_gallery_requires_media_repair",...prevention});
    else if(row.review_status!=="Review Sent")findings.push({output_id:row.output_number,reason:"native_gallery_review_handoff_incomplete"});
  }
  const summary={sampled:sample.length,findings,scope:"bounded_recent_native_gallery_sample",candidate_count:candidates.length};
  for(const candidate of candidates){
    const decision=assessGalleryHandoff(candidate);
    if(decision.status!=="eligible")continue;
    const id=candidate.airtable_record_id;
    const ledger="studio/state/quality-gallery-handoff/3743/"+candidate.id+"/"+decision.package_sha256+".json";
    if(await bucket.get(ledger))continue; // never replay an ambiguous reservation
    return lock(id,async()=>{
      const load=async()=>one(await read("platform_outputs?"+eq("airtable_record_id",id)+"&select="+FIELDS+"&limit=2"));
      const row=await load(),d=assessGalleryHandoff(row);
      const stop=reason=>result("skipped",reason,{...summary,output_id:candidate.output_number});
      if(d.status!=="eligible"||row.updated_at!==candidate.updated_at||row.id!==candidate.id)return stop("concurrent_output_revision");
      const own=await owner(read,row,d);
      if(!own||!await claimSafe(own.profile,id,row.updated_at))return stop("owner_or_factory_claim_unverified");
      const token=crypto.randomUUID(),admission=await claim(own.idea,token);
      if(!admission?.admitted){await release(own.idea,token).catch(()=>{});return stop("shared_admission_denied");}
      let pulse,reserved;
      try{
        pulse=heartbeat(own.idea,token);
        const projected={...row,review_status:"Review Sent"};
        const checked=await preflight(projected);
        if(!checked?.studioOwned||checked.pending!==row.selected_clip_count||!Array.isArray(checked.slides)||checked.slides.length!==row.selected_clip_count)return stop("exact_pending_package_unverified");
        const revision=stable(checked.slides);
        const bytes=row.selected_assets.selected_clips.map(c=>({url:c.url,sha256:c.sha256}));
        if(!await checkBytes(bytes))return stop("public_media_hash_unverified");
        const latest=await load(),again=assessGalleryHandoff(latest);
        if(again.status!=="eligible"||stable(latest)!==stable(row)||stable(await owner(read,latest,again))!==stable(own)||
            !await claimSafe(own.profile,id,row.updated_at))return stop("concurrent_owner_or_output_revision");
        const last=await preflight({...latest,review_status:"Review Sent"});
        if(last?.pending!==row.selected_clip_count||stable(last.slides)!==revision)return stop("concurrent_slide_revision");
        pulse.assertOwned();
        const at=now().toISOString(),receipt={schema:"studio.quality.gallery-handoff.1",at,output_id:row.output_number,package_sha256:d.package_sha256,prior_review_status:row.review_status,requires_human_approval:true,publishing_authorized:false,provider_writes:0,approval_actions:0,schedule_actions:0,publish_actions:0};
        reserved=await bucket.put(ledger,JSON.stringify({...receipt,state:"reserved",owner:token}),{onlyIf:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"}});
        if(!reserved)return stop("exact_revision_already_reserved");
        pulse.assertOwned();
        const changed=await patch("platform_outputs?"+eq("id",row.id)+"&"+eq("airtable_record_id",id)+"&"+eq("updated_at",row.updated_at)+"&"+eq("review_status",row.review_status)+"&"+STATE,
          {review_status:"Review Sent",error_messages:{...row.error_messages,[REPAIR]:receipt},updated_at:at});
        if(!Array.isArray(changed)||changed.length!==1)throw Error("gallery_handoff_commit_unverified");
        const after=await load();
        if(!after||after.review_status!=="Review Sent"||after.output_status!=="Ready for Review"||after.publish_status!=="Not Ready"||noAuthority(after)||
            after.error_messages?.[REPAIR]?.package_sha256!==d.package_sha256||stable(after.selected_assets)!==stable(row.selected_assets)||stable(after.render_clip_list)!==stable(row.render_clip_list))throw Error("gallery_handoff_readback_unverified");
        await bucket.put(ledger,JSON.stringify({...receipt,state:"repaired",owner:token}),{onlyIf:{etagMatches:reserved.etag}});
        return result("repaired","verified_gallery_returned_to_human_review",{...summary,output_id:row.output_number});
      }catch{return result(reserved?"unverified":"blocked",reserved?"reserved_repair_requires_reconciliation":"gallery_preflight_unverified",{...summary,output_id:row.output_number});}
      finally{if(pulse)await pulse.stop();await release(own.idea,token).catch(()=>{});}
    });
  }
  return result("checked","no_unattempted_verified_stale_gallery",summary);
}
