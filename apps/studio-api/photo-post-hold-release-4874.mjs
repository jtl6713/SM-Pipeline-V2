/**
 * #4874: review-only release for the two photo post types that no existing
 * check covers. Carousels / photo sets are released by the Runner gallery
 * builder and videos by studio_3094_release_verified_review; TikTok slideshows
 * and single-image posts had no owner, so their recovery hold never ended.
 *
 * Verifies the exact saved post (owner, source photos, public image bytes),
 * then clears only the pipeline recovery hold. Never approves, schedules or
 * publishes; the owner's Factory approval is still required.
 */
export const RECOVERY_HOLD="Recovery fanout requires separate safety verification before publishing.";
export const PHOTO_RELEASE_RECEIPT="SM_4874_Photo_Post_Verification";
export const PHOTO_RELEASE_ACTOR="quality-agent-photo-post-4874";
const TYPES=new Map([
  ["TikTok Slideshow",{platform:"TikTok",output:"Multi-Photo",ratio:"9:16",w:9,h:16,max:34}],
  ["Facebook Post",{platform:"Facebook",output:"Single Image",ratio:"4:5",w:4,h:5,max:1}],
  ["Instagram Feed Post",{platform:"Instagram",output:"Single Image",ratio:"4:5",w:4,h:5,max:1}],
]);
const MAX_BYTES=8*1024*1024;
const PER_RUN=2;
const CDN=/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.jpe?g$/i;
const COVER=/^https:\/\/media\.chicagoshining\.com\/studio\/previews\/[A-Za-z0-9_./-]+\.(?:png|jpe?g)$/i;
const REC=/^rec[A-Za-z0-9]{14}$/;
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const str=v=>String(v??"").trim();
const eq=(k,v)=>k+"=eq."+encodeURIComponent(String(v));
const one=rows=>Array.isArray(rows)&&rows.length===1?rows[0]:null;
const present=v=>!(v===null||v===undefined||v===false||v===0||["","0","false","{}","[]"].includes(typeof v==="object"?JSON.stringify(v):str(v)));
// Any other hold, rights, approval or provider evidence belongs to its owner.
const OTHER=/(hold|copyright|rights|legal|dispatch|provider|approval_receipt|publish_attempt|publish_lock|publish_start|container_id|platform_post_id|platform_media_id|publish_id)/i;
const EMPTY=["scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url",
  "platform_publish_response","platform_publish_response_text","publish_asset_url","production_approved_at","test_run_id"];
const clipId=c=>[Number(c?.order),str(c?.media_asset_record_id||c?.mediaAssetRecordId),str(c?.url||c?.src)];

export function photoPostReleaseBlock(row){
  const type=TYPES.get(row?.platform_output_type),bag=row?.error_messages;
  if(!type||row.platform!==type.platform||row.studio_output_type!==type.output)return "post_type_not_covered";
  if(!UUID.test(str(row.id))||!REC.test(str(row.airtable_record_id))||!UUID.test(str(row.content_item_id))||
    !UUID.test(str(row.content_profile_id))||!row.updated_at||!row.publish_hold_set_at)return "identity_unverified";
  if(row.do_not_publish!==true||row.publish_hold_source!=="pipeline"||row.publish_hold_actor!=="system"||
    row.publish_hold_reason!==RECOVERY_HOLD)return "different_hold";
  if(row.output_status!=="Ready for Review"||row.render_status!=="Native Photo Route"||row.publish_status!=="Not Ready"||
    !["","Review Sent","Pending Review","Pending"].includes(str(row.review_status))||
    row.auto_publish_enabled===true||row.publish_retry_eligible===true)return "not_waiting_for_review";
  if(EMPTY.some(k=>present(row[k])))return "schedule_or_provider_evidence";
  if(!bag||typeof bag!=="object"||Array.isArray(bag)||(present(bag.Publish_Hold_Reason)&&bag.Publish_Hold_Reason!==RECOVERY_HOLD)||
    Object.entries(bag).some(([k,v])=>OTHER.test(k)&&!["Publish_Hold_Reason","Publish_Hold_Source"].includes(k)&&present(v)))
    return "separate_safety_or_provider_evidence";
  if(!str(row.output_caption))return "caption_missing";
  const clips=row.selected_assets?.selected_clips,render=row.render_clip_list,n=Number(row.selected_clip_count);
  if(row.selected_assets?.authority!=="studio_owner_uploaded_exact_source"||!Array.isArray(clips)||!Array.isArray(render)||
    !Number.isInteger(n)||n<1||n>type.max||clips.length!==n||render.length!==n)return "photo_inventory_unverified";
  const ids=clips.map(clipId);
  if(JSON.stringify(ids)!==JSON.stringify(render.map(clipId))||
    ids.some((c,i)=>c[0]!==i+1||!REC.test(c[1])||!CDN.test(c[2])||c[2].includes(".."))||
    [1,2].some(k=>new Set(ids.map(c=>c[k])).size!==n)||clips.some(c=>!str(c.source_asset_id)))return "photo_inventory_unverified";
  if(row.studio_preview_url!==ids[0][2]||!COVER.test(str(row.thumbnail_url))||str(row.thumbnail_url).includes(".."))return "preview_mismatch";
  return null;
}

/** Width and height from the JPEG header, or null. */
export function jpegSize(bytes){
  if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)return null;
  let i=2;
  while(i+8<bytes.length){
    if(bytes[i++]!==255)return null;
    while(bytes[i]===255)i++;
    const marker=bytes[i++];
    if(marker===0xda||marker===0xd9)return null;
    if(marker===1||marker>=0xd0&&marker<=0xd7)continue;
    const length=bytes[i]*256+bytes[i+1];
    if(!(length>=2))return null;
    if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker))
      return {h:bytes[i+3]*256+bytes[i+4],w:bytes[i+5]*256+bytes[i+6]};
    i+=length;
  }
  return null;
}
async function readPhoto(url,fetcher){
  const res=await fetcher(url,{method:"GET",redirect:"manual",signal:AbortSignal.timeout(15000)});
  if(res.status!==200||!/^image\/jpeg(?:;|$)/i.test(res.headers.get("Content-Type")||"")||!res.body){
    await res.body?.cancel();return {reason:"photo_unavailable"};
  }
  if(Number(res.headers.get("Content-Length")||0)>MAX_BYTES){await res.body.cancel();return {reason:"photo_file_too_large"};}
  const reader=res.body.getReader(),parts=[];let size=0;
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      size+=value.length;if(size>MAX_BYTES)return {reason:"photo_file_too_large"};
      parts.push(value);
    }
  }finally{await reader.cancel().catch(()=>{});}
  const bytes=new Uint8Array(size);let at=0;for(const p of parts){bytes.set(p,at);at+=p.length;}
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
  return {sha256,size,dimensions:jpegSize(bytes)};
}

export async function verifyPhotoPost(row,{read,fetcher=fetch}){
  const blocked=photoPostReleaseBlock(row);if(blocked)return {ok:false,reason:blocked};
  const type=TYPES.get(row.platform_output_type),clips=row.selected_assets.selected_clips;
  const parent=one(await read("content_items?"+eq("id",row.content_item_id)+"&select=id,content_profile_id,production_request_id&limit=2"));
  if(!parent||parent.content_profile_id!==row.content_profile_id||!UUID.test(str(parent.production_request_id)))return {ok:false,reason:"owner_unverified"};
  const [requests,links,profiles,events]=await Promise.all([
    read("production_requests?"+eq("id",parent.production_request_id)+"&select=id,airtable_record_id,promoted_content_item_id,request_status,master_asset_status,output_plan_status,master_assets&limit=2"),
    read("production_request_outputs?"+eq("platform_output_id",row.id)+"&select=production_request_id,content_item_id,platform,output_type,aspect_ratio,enabled&limit=2"),
    read("content_profiles?"+eq("id",row.content_profile_id)+"&select=id,airtable_record_id&limit=2"),
    read("platform_output_hold_events?"+eq("output_uuid",row.id)+"&operation=eq.held&select=reason,source&limit=25"),
  ]);
  const request=one(requests),link=one(links),profile=one(profiles);
  if(!request||request.promoted_content_item_id!==parent.id||request.request_status!=="Promoted"||request.master_asset_status!=="Ready"||
    request.output_plan_status!=="Ready"||request.airtable_record_id!==row.selected_assets.production_request_record_id||
    !link||link.enabled!==true||link.production_request_id!==request.id||link.content_item_id!==parent.id||
    link.platform!==type.platform||link.output_type!==type.output||link.aspect_ratio!==type.ratio||
    !REC.test(str(profile?.airtable_record_id)))return {ok:false,reason:"owner_unverified"};
  if(!Array.isArray(events)||!events.length||events.some(e=>e.reason!==RECOVERY_HOLD||e.source!=="pipeline"))
    return {ok:false,reason:"hold_history_unverified"};
  const sources=new Set((Array.isArray(request.master_assets)?request.master_assets:[]).map(a=>str(a?.id)));
  if(clips.some(c=>!sources.has(str(c.source_asset_id))))return {ok:false,reason:"source_photo_unverified"};
  const ids=clips.map(c=>clipId(c)[1]);
  const assets=await read("media_assets?airtable_record_id=in.("+ids.join(",")+")&select=airtable_record_id,active,do_not_use,asset_status,media_class,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id&limit="+(ids.length+1));
  if(!Array.isArray(assets)||assets.length!==ids.length||assets.some(a=>!ids.includes(a.airtable_record_id)||a.active!==true||
    a.do_not_use!==false||a.asset_status!=="Available"||a.media_class!=="Image"||a.rights!=="Owned"||a.profile!==profile.airtable_record_id))
    return {ok:false,reason:"photo_rights_unverified"};
  const hashes=[];
  // One photo in memory at a time.
  for(const url of clips.map(c=>clipId(c)[2])){
    const photo=await readPhoto(url,fetcher);
    if(photo.reason)return {ok:false,reason:photo.reason};
    const d=photo.dimensions;
    if(!d||d.w<320||d.w*type.h!==d.h*type.w)return {ok:false,reason:"photo_shape_unverified"};
    if(hashes.includes(photo.sha256))return {ok:false,reason:"duplicate_photo"};
    hashes.push(photo.sha256);
  }
  const cover=await fetcher(row.thumbnail_url,{method:"GET",redirect:"manual",headers:{Range:"bytes=0-31"},signal:AbortSignal.timeout(7000)});
  const coverOk=[200,206].includes(cover.status)&&/^image\//i.test(cover.headers.get("Content-Type")||"");
  await cover.body?.cancel();
  return coverOk?{ok:true,hashes}:{ok:false,reason:"cover_unavailable"};
}

/** The hold wording left on a released row still blocks publishing, so it goes too; the audit copy stays in hold events and the receipt. */
export function photoReleasePatch(row,hashes,at){
  const {Publish_Hold_Reason:_reason,Publish_Hold_Source:_source,...bag}=row.error_messages;
  return {do_not_publish:false,publish_hold_reason:null,auto_publish_enabled:false,publish_retry_eligible:false,updated_at:at,
    publish_hold_release_actor:PHOTO_RELEASE_ACTOR,
    publish_hold_release_note:"Exact owner, source photos and public image bytes verified; formal review only. No approval, schedule or publication.",
    error_messages:{...bag,[PHOTO_RELEASE_RECEIPT]:{at,sha256:hashes,original_reason:row.publish_hold_reason,
      original_set_at:row.publish_hold_set_at,requires_human_approval:true,publishing_authorized:false}}};
}

export async function releaseVerifiedPhotoPosts({read,write,healthy=()=>true,fetcher=fetch,slot=0,now=()=>new Date().toISOString()}){
  if(!healthy())return {status:"deferred",released:0,results:[]};
  const list=await read("platform_outputs?do_not_publish=eq.true&output_status=eq.Ready%20for%20Review&render_status=eq.Native%20Photo%20Route"
    +"&platform_output_type=in.(%22TikTok%20Slideshow%22,%22Facebook%20Post%22,%22Instagram%20Feed%20Post%22)&"
    +eq("publish_hold_reason",RECOVERY_HOLD)+"&published_at=is.null&select=id&order=id.asc&limit=25");
  if(!Array.isArray(list))throw Error("photo_hold_inventory_unavailable");
  const results=[];
  // Rotate so one post that cannot pass never keeps the others waiting.
  for(let i=0;i<Math.min(PER_RUN,list.length);i++){
    if(!healthy())break;
    const id=list[(slot*PER_RUN+i)%list.length].id;
    let number=null;
    try{
      const row=one(await read("platform_outputs?"+eq("id",id)+"&select=*&limit=2"));
      number=row?.output_number??null;
      const proof=row?await verifyPhotoPost(row,{read,fetcher}):{ok:false,reason:"identity_unverified"};
      if(!proof.ok){results.push({output:number,status:"kept",reason:proof.reason});continue;}
      if(!healthy()){results.push({output:number,status:"deferred"});break;}
      const saved=one(await write("platform_outputs?"+eq("id",row.id)+"&"+eq("updated_at",row.updated_at)+"&"
        +eq("publish_hold_set_at",row.publish_hold_set_at)+"&do_not_publish=eq.true&output_status=eq.Ready%20for%20Review"
        +"&scheduled_post_date=is.null&studio_scheduled_at=is.null&published_at=is.null"
        +"&select=id,do_not_publish,publish_hold_reason,auto_publish_enabled,output_status",photoReleasePatch(row,proof.hashes,now())));
      results.push({output:number,status:saved?.id===row.id&&saved.do_not_publish===false&&saved.publish_hold_reason===null&&
        saved.auto_publish_enabled===false&&saved.output_status==="Ready for Review"?"released_for_review":"changed_try_later"});
    }catch{results.push({output:number,status:"kept",reason:"check_unavailable"});}
  }
  return {status:"checked",waiting:list.length,released:results.filter(r=>r.status==="released_for_review").length,results,
    approval_actions:0,schedule_actions:0,publish_actions:0};
}

/**
 * Videos and carousels released by the existing checks kept the old hold
 * wording, which later blocks publishing. Clear it only while the post is
 * still waiting for the owner's approval; approved posts are left alone.
 */
export async function clearReleasedHoldWording({write,outputId=null,now=()=>new Date().toISOString()}){
  if(outputId!==null&&!UUID.test(str(outputId)))return {cleared:0};
  const rows=await write("platform_outputs?"+(outputId?eq("id",outputId)+"&":"")
    +"do_not_publish=eq.false&output_status=eq.Ready%20for%20Review&auto_publish_enabled=eq.false&"+eq("publish_hold_reason",RECOVERY_HOLD)
    +"&publish_hold_release_actor=in.(quality-agent-3094,pipeline-native-gallery-4522)&publish_hold_released_at=not.is.null"
    +"&production_approved_at=is.null&studio_scheduled_at=is.null&published_at=is.null&select=output_number",
    {publish_hold_reason:null,updated_at:now()});
  return {cleared:Array.isArray(rows)?rows.length:0};
}

/** Scheduled entry: finish a video release at once, and check photo posts every 20 minutes. */
export async function runPhotoPostReviewPass({rest,receipt=null,scheduledAt,healthy,fetcher=fetch,logger=console}){
  const write=(path,body)=>rest(path,{method:"PATCH",body,headers:{Prefer:"return=representation"}});
  try{
    if(receipt?.review_release?.status==="released_for_review")await clearReleasedHoldWording({write,outputId:receipt.output_id});
    const slot=Math.floor(scheduledAt/300000);
    if(slot%4!==1||!healthy())return null;
    const wording=await clearReleasedHoldWording({write});
    const result={...await releaseVerifiedPhotoPosts({read:path=>rest(path),write,healthy,fetcher,slot:Math.floor(slot/4)}),
      wording_cleared:wording.cleared};
    logger.info("4874_PHOTO_POST_REVIEW",JSON.stringify(result));
    return result;
  }catch{logger.warn("4874_PHOTO_POST_REVIEW unavailable");return null;}
}
