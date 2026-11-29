// #3159 bounded fresh approved videos across distinct lanes per five-minute budget.
// The normal publisher's outage fence remains in place for all other calls.
import { windowsOutageFreshCutoff } from "./windows-outage-control.mjs";
import { freshVideoEntryGate,freshVideoReservationMatches,freshVideoMarker,FRESH_VIDEO_FENCE_PREFIX,freshVideoTickKey,FRESH_VIDEO_MAX_PER_TICK,FRESH_VIDEO_CUTOFF,TIKTOK_INBOX_LEAD_MS } from "./staged-fresh-video-policy.mjs";
import { factorySupabaseApprovalRows } from "./factory-supabase-approval.mjs";
import { withOutputApprovalLock } from "./output-approval-lease.mjs";
import { supabaseRest,studioWriteSource,studioSupabaseConfigured } from "./supabase-pipeline-reads.mjs";
import { readScheduleReservationLane } from "./schedule-reservation-authority.mjs";
import { pipelineStageBackend } from "./worker-functions-01.mjs";
import { studioPublishDispatchTarget,studioDispatchOutageFreshVideo,studioStampPublishDispatch,studioPublishDispatchNote,verifyStagedFacebookStoryOwner } from "./worker-functions-03.mjs";
// Native TikTok photo drafts must use the exact final-approved 9:16 linked
// inventory. A count or manifest alone never authorizes a provider create.
export async function verifyStagedTikTokSlideshow(env,entry,gate,{rest=(q,o)=>supabaseRest(env,q,o),fetchImpl=fetch}={}){
  if(!gate.photoCount)return true;
  const r=entry.row,n=gate.photoCount,selected=r.selected_assets?.selected_clips,render=r.render_clip_list;
  if(!Array.isArray(selected)||!Array.isArray(render)||selected.length!==n||render.length!==n)return false;
  const number=Number(r.output_number);
  if(!Number.isSafeInteger(number)||number<1)return false;
  const rows=await rest("carousel_slides?deleted_from_carousel=eq.false&fields->PO_Output_ID=cs."+encodeURIComponent(JSON.stringify([number]))+"&select=airtable_record_id,current_order,deleted_from_carousel,fields&order=current_order.asc,airtable_record_id.asc&limit=12");
  if(!Array.isArray(rows)||rows.length!==n)return false;
  const seen=new Set(),sources=new Set(),urls=[];
  for(let i=0;i<n;i++){
    const a=selected[i],b=render[i],row=rows[i],f=row?.fields||{},url=String(a?.url||a?.src||"");
    const drive=String(a?.google_drive_file_id||a?.googleDriveFileId||""),family=String(a?.media_asset_record_id||a?.mediaAssetRecordId||"");
    if(!/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.(?:jpg|jpeg)$/i.test(url)||
      Number(a?.order)!==i+1||Number(b?.order)!==i+1||String(b?.url||b?.src||"")!==url||
      String(b?.google_drive_file_id||b?.googleDriveFileId||"")!==drive||
      !/^[A-Za-z0-9_-]{15,}$/.test(drive)||!/^rec[A-Za-z0-9]{14}$/.test(family)||
      String(b?.media_asset_record_id||b?.mediaAssetRecordId||"")!==family||
      row.deleted_from_carousel!==false||Number(row.current_order)!==i+1||Number(f["Slide Number"])!==i+1||
      !Array.isArray(f["Platform Output"])||f["Platform Output"].length!==1||f["Platform Output"][0]!==entry.record.id||
      !Array.isArray(f.PO_Output_ID)||f.PO_Output_ID.length!==1||Number(f.PO_Output_ID[0])!==number||
      f.Asset_9x16_Public_URL!==url||f.Asset_9x16_Public_Status!=="Ready"||
      f["Google Drive File ID"]!==drive||f.Asset_Family_Key!==family||f.Shared_Asset_Approved!==true||
      (f["Approved For Final"]!==true&&f["Review Status"]!=="Final Approved")||
      seen.has(url)||sources.has(drive))return false;
    seen.add(url);sources.add(drive);urls.push(url);
  }
  for(const url of urls){
    try{
      const response=await fetchImpl(url,{method:"GET",redirect:"manual",headers:{Range:"bytes=0-15"},signal:AbortSignal.timeout(10000)});
      if(response.status!==206||!/^image\/jpeg\b/i.test(response.headers.get("content-type")||"")){await response.body?.cancel();return false;}
      const bytes=new Uint8Array(await response.arrayBuffer());
      if(bytes.length<3||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255)return false;
    }catch{return false;}
  }
  return true;
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const validId=id=>/^rec[A-Za-z0-9]{14}$/.test(String(id||""));
async function claim(bucket,key,receipt){
  const wrote=await bucket.put(key,JSON.stringify(receipt),{onlyIf:new Headers({"If-None-Match":"*"}),httpMetadata:{contentType:"application/json"}});
  if(!wrote)return false;
  const found=await bucket.get(key);
  return !!found&&same(JSON.parse(await found.text()),receipt);
}
export async function runStagedFreshVideoPublish(env,{now=Date.now,rest=(q,o)=>supabaseRest(env,q,o),
  read=async id=>(await factorySupabaseApprovalRows(env,[id])).get(id),
  reservation=entry=>readScheduleReservationLane(env,{content_profile_id:entry.profileId,platform:entry.row.platform}),
  lock=(id,fn)=>withOutputApprovalLock(env.STUDIO_MEDIA,id,fn),
  target=entry=>studioPublishDispatchTarget(entry.record)?.target,
  backend=name=>pipelineStageBackend(env,name).mode==="python",
  owner=(entry,gate)=>gate.target!=="FB-STORY-GRAPH"||verifyStagedFacebookStoryOwner(env,entry.record),
  photoReady=(entry,gate)=>verifyStagedTikTokSlideshow(env,entry,gate),
  dispatch=(entry,marker)=>studioDispatchOutageFreshVideo(env,entry,marker),
  stamp=(entry,result)=>studioStampPublishDispatch(env,entry.record,studioPublishDispatchNote(result)),
  sourceOk=()=>studioWriteSource(env)==="supabase"&&studioSupabaseConfigured(env)}={}){
  if(env.STUDIO_3159_FRESH_VIDEO_DISABLED==="true"||!sourceOk()||!env.STUDIO_MEDIA)return {status:"unavailable",reason:"canonical_source_required"};
  const at=now();
  if(!Number.isFinite(at)||at<=FRESH_VIDEO_CUTOFF)return {status:"skipped",reason:"cutoff"};
  const bucket=env.STUDIO_MEDIA,slot=Math.floor(at/300000);
  const cutoff=windowsOutageFreshCutoff(FRESH_VIDEO_CUTOFF);
  const from=new Date(Math.max(cutoff,at-300000)).toISOString(),to=new Date(at).toISOString(),inboxTo=new Date(at+TIKTOK_INBOX_LEAD_MS).toISOString();
  // Primary slot remains shared with gallery work; supplemental slots may
  // use only a distinct profile/platform. Immutable existing slot owners
  // must be readable before any additional claim. One new dispatch per call.
  const usedLanes=new Set();
  let budgetIndex=0;
  for(;budgetIndex<FRESH_VIDEO_MAX_PER_TICK;budgetIndex++){
    const existing=await bucket.get(freshVideoTickKey(slot,budgetIndex));
    if(!existing)break;
    let prior;
    try{prior=JSON.parse(await existing.text());}catch{return {status:"budget_used"};}
    if(prior?.slot!==slot||!validId(prior.id)||typeof prior.stage!=="string")return {status:"budget_used"};
    const owner=await read(prior.id);
    if(owner?.row?.airtable_record_id!==prior.id||!validId(owner.profileId)||!owner.row.platform)
      return {status:"budget_used"};
    usedLanes.add(owner.profileId+"|"+owner.row.platform);
  }
  if(budgetIndex>=FRESH_VIDEO_MAX_PER_TICK)return {status:"budget_used"};
  const tick=freshVideoTickKey(slot,budgetIndex);
  const list=await rest("platform_outputs?test_run_id=is.null&do_not_publish=eq.false&auto_publish_enabled=eq.true&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_method=eq.Automated&render_status=in.(Rendered,Native%20Photo%20Route)&published_at=is.null&platform_output_type=in.(Facebook%20Reel,Facebook%20Story,Instagram%20Reel,Instagram%20Story,YouTube%20Short,TikTok%20Video,TikTok%20Slideshow)&scheduled_post_date=gt."+encodeURIComponent(from)+"&or=(and(platform.eq.TikTok,scheduled_post_date.lte."+encodeURIComponent(inboxTo)+"),and(platform.neq.TikTok,scheduled_post_date.lte."+encodeURIComponent(to)+"))&select=airtable_record_id&order=scheduled_post_date.asc,airtable_record_id.asc&limit=20");
  if(!Array.isArray(list)||list.length>20)return {status:"unavailable",reason:"inventory_unverified"};
  for(const item of list){
    const id=item.airtable_record_id;
    if(!validId(id))continue;
    let outcome;
    try{
      outcome=await lock(id,async()=>{
        const entry=await read(id),gate=freshVideoEntryGate(entry,now());
        if(!gate.ok)return {status:"skipped",reason:gate.reason};
        if(gate.due<=cutoff)return {status:"skipped",reason:"outage_overdue_requires_mae_reschedule"};
        if(usedLanes.has(entry.profileId+"|"+entry.row.platform))return {status:"skipped",reason:"lane_budget_used"};
        if(target(entry)!==gate.target||!gate.backends.every(backend))return {status:"skipped",reason:"native_python_route_unverified"};
        if(!freshVideoReservationMatches(entry,await reservation(entry)))return {status:"skipped",reason:"exact_committed_reservation_unverified"};
        const key=FRESH_VIDEO_FENCE_PREFIX+id+".json";
        if(await bucket.get(key))return {status:"skipped",reason:"prior_fenced_dispatch_requires_provider_reconciliation"};
        if(!await owner(entry,gate))return {status:"skipped",reason:"provider_owner_unverified"};
        const latest=await read(id),latestGate=freshVideoEntryGate(latest,now());
        if(!latestGate.ok||latestGate.due<=cutoff||!same(entry.row,latest.row)||entry.profileId!==latest.profileId||
          !freshVideoReservationMatches(latest,await reservation(latest))||target(latest)!==latestGate.target||
          !latestGate.backends.every(backend))return {status:"skipped",reason:"authority_changed_before_dispatch"};
        if(latestGate.photoCount&&!await photoReady(latest,latestGate))return {status:"skipped",reason:"exact_tiktok_slides_unverified"};
        const enteredAt=now();
        if(Math.floor(enteredAt/300000)!==slot)return {status:"deferred",reason:"tick_changed"};
        if(!await claim(bucket,tick,{id,stage:"fresh-video-initial",slot}))return {status:"budget_used"};
        const marker=freshVideoMarker(latest,latestGate,enteredAt,budgetIndex);
        if(!await claim(bucket,key,marker))return {status:"blocked",reason:"initial_fence_unverified"};
        // Never erase the marker, even if the remote response or stamp is lost.
        const result=await dispatch(latest,marker);
        await stamp(latest,result);
        return {status:result?.ok===false?"dispatch_unconfirmed_no_replay":"dispatch_returned",
          output:latest.row.output_number,target:latestGate.target,skipped:result?.skipped||null};
      });
    }catch{return {status:"dispatch_unconfirmed_no_replay"};}
    if(outcome.status!=="skipped")return outcome;
  }
  return {status:usedLanes.size?"budget_used":"no_eligible_fresh_video",inspected:list.length};
}
