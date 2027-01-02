/** #4874: legacy manifests absent, but original approved slide/Drive links remain.
 * Restore compatibility lineage only. This receipt is NOT owner selection,
 * provider publication, creative approval, or permission to clear a retry.
 * The existing AP0C guard still owns rearming on a later sweep.
 */
import { resolveExactLegacyAlias } from './carousel-exact-source-alias-5787.mjs';
import { inspectNativeGalleryPublicationPackage } from './native-gallery-package-guard.mjs';
const REC=/^rec[A-Za-z0-9]{14}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ETag=/^[0-9a-f]{32}(?:-[1-9]\d*)?$/;
const enc=encodeURIComponent, fail=reason=>({ok:false,reason});
const same=(a,b)=>JSON.stringify(a,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v)===JSON.stringify(b,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const empty=v=>v==null||v==='';
const revision=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const driveId=url=>{
  try {const u=new URL(url);return u.origin==='https://drive.google.com'&&!u.username&&!u.password&&!u.hash
    ? /^\/file\/d\/([A-Za-z0-9_-]{15,})\/view$/.exec(u.pathname)?.[1]||null:null;}
  catch{return null;}
};

// A pre-creation count rejection cannot have created a provider object. Admit
// only the exact durable four-slide legacy case and verify its unchanged
// approved count, schedule, and explicit zero dispatch/attempt evidence.
export const LEGACY_COUNT_REPAIR={number:8059,id:'rec2vayWtSoOmPps3'};
export function legacyPrecreationCountMismatch(row){
  const b=row?.error_messages||{},n=row?.selected_clip_count;
  const m=/^AP1C slide-set mismatch: final view (\d+), public-ready 0, expected (\d+); not creating an incomplete carousel\.$/.exec(b.IG_Carousel_Error_Message||'');
  return row?.output_number===LEGACY_COUNT_REPAIR.number&&row.airtable_record_id===LEGACY_COUNT_REPAIR.id&&
    row.platform==='Instagram'&&row.platform_output_type==='Instagram Carousel'&&row.publish_status==='Ready to Schedule'&&
    row.ig_carousel_status==='Ready for Asset Prep'&&n===4&&row.image_count===n&&m&&Number(m[1])===n&&Number(m[2])>n&&Number(m[2])<=10&&
    Number.isFinite(Date.parse(row.studio_scheduled_at))&&Date.parse(row.studio_scheduled_at)===Date.parse(row.scheduled_post_date)&&
    b.Studio_Publish_Dispatch_Count===0&&b.Publish_Attempt_Count===0&&empty(b.Studio_Publish_Dispatch_At)&&
    empty(b.IG_Carousel_Parent_ID)&&empty(b.IG_Carousel_Parent_Container_ID)&&empty(b.IG_Carousel_Children_JSON)&&
    empty(b.IG_Carousel_Child_Container_ID)&&empty(b.IG_Carousel_Child_Container_IDs)&&Number(b.IG_Carousel_Children_Ready_Count||0)===0;
}

export function legacyApprovedSlideSources(row,slides){
  const n=row?.selected_clip_count;
  if(row?.selected_assets!==null||row?.render_clip_list!==null||row?.platform!=='Instagram'||row?.platform_output_type!=='Instagram Carousel'||
     !REC.test(row?.airtable_record_id||'')||!UUID.test(row?.content_profile_id||'')||!revision(row?.updated_at)||
     !Number.isSafeInteger(row?.output_number)||!Number.isInteger(n)||n<2||n>10||!Array.isArray(slides)||slides.length!==n)
    return fail('legacy_manifest_absence_or_scope_unverified');
  const sources=[],countRepair=legacyPrecreationCountMismatch(row);
  for(let i=0;i<n;i++){
    const s=slides[i],f=s?.fields||{},order=i+1,id=driveId(f.Asset_4x5_File_URL);
    const key=`studio/previews/${countRepair&&i===0?'watermarked':'lettered'}/${row.airtable_record_id}/${i}.jpg`,url=`https://media.chicagoshining.com/${key}`;
    if(!UUID.test(s?.id||'')||!revision(s?.updated_at)||s.deleted_from_carousel!==false||s.current_order!==order||
       Number(f['Slide Number'])!==order||!same(f['Platform Output'],[row.airtable_record_id])||!same(f.PO_Output_ID,[row.output_number])||
       f.Shared_Asset_Approved!==true||!(f['Approved For Final']===true||f['Review Status']==='Final Approved')||
       f.Asset_4x5_Public_Status!=='Ready'||f['Final Image URL']!==url||
       [f['Current Image URL'],f['Watermarked Image URL'],f.Asset_4x5_Public_URL].some(v=>v!==url)||
       !(f.IG_Public_Asset_Status==='Ready'&&f.IG_Public_Asset_URL===url||countRepair&&empty(f.IG_Public_Asset_Status)&&empty(f.IG_Public_Asset_URL))||
       !id||(!empty(f['Google Drive File ID'])&&f['Google Drive File ID']!==id)||
       !empty(s.ig_child_container_id)||!empty(f.IG_Child_Container_ID)) return fail('legacy_approved_slide_identity_unverified');
    sources.push({order,drive:id,key,url});
  }
  if(new Set(sources.map(x=>x.drive)).size!==n||new Set(slides.map(x=>x.id)).size!==n)return fail('legacy_duplicate_slide_or_drive');
  return {ok:true,sources};
}

export function proposeLegacyCarouselManifest(row,slides,assets,profile,heads,at){
  const found=legacyApprovedSlideSources(row,slides);
  if(!found.ok)return found;
  if(!REC.test(profile||'')||!revision(at)||!Array.isArray(assets)||assets.length!==found.sources.length||!Array.isArray(heads)||heads.length!==found.sources.length)
    return fail('legacy_catalog_or_object_complete_scope_unverified');
  const clips=[],proposed=[];const hashes=new Set(),families=new Set();
  for(const [i,s] of found.sources.entries()){
    const a=assets.filter(x=>x.google_drive_file_id===s.drive),head=heads[i],f=slides[i].fields;
    if(a.length!==1||!REC.test(a[0].airtable_record_id||'')||a[0].active!==true||a[0].do_not_use!==false||a[0].asset_status!=='Available'||a[0].rights!=='Owned'||a[0].profile!==profile||
       (!empty(f.Asset_Family_Key)&&f.Asset_Family_Key!==a[0].airtable_record_id)||families.has(a[0].airtable_record_id))return fail('legacy_catalog_identity_or_rights_unverified');
    const etag=String(head?.etag||'').replace(/^"|"$/g,'');
    if(head?.key!==s.key||!ETag.test(etag)||!Number.isSafeInteger(head.size)||head.size<=0||head.size>5*1024*1024||hashes.has(etag)||
       (head.httpMetadata?.contentType&&head.httpMetadata.contentType.toLowerCase().split(';')[0]!=='image/jpeg'))return fail('legacy_exact_object_or_distinct_bytes_unverified');
    families.add(a[0].airtable_record_id);hashes.add(etag);
    clips.push({order:s.order,url:s.url,google_drive_file_id:s.drive,media_asset_record_id:a[0].airtable_record_id});
    proposed.push({...slides[i],fields:{...f,'Google Drive File ID':s.drive,Asset_Family_Key:a[0].airtable_record_id}});
  }
  const selected={authority:'legacy_approved_slide_catalog_reconciliation',selected_clips:clips,
    provenance_receipt:{schema:1,at,source:'existing_approved_slide_drive_link_and_owned_catalog',original_manifest_recovered:false,
      owner_selection_claimed:false,provider_publication_verified:false,provider_writes:0,objects:heads.map((h,i)=>({order:i+1,etag:String(h.etag).replace(/^"|"$/g,''),size:h.size}))}};
  const target={...row,selected_assets:selected,render_clip_list:clips};
  if(!inspectNativeGalleryPublicationPackage(target,proposed).eligible)return fail('legacy_reconstructed_compatibility_package_unverified');
  return {ok:true,target,slides:proposed};
}

// Called under the existing per-output approval lease. The only output write
// is absent-manifest CAS; no approval, error, retry, schedule or provider fields.
export async function restoreLegacyCarouselManifest({row,slides,read,readSlides,patch,head,verifyDecision,verifyAlias,at,clock=Date.now}){
  const found=legacyApprovedSlideSources(row,slides);if(!found.ok)return found;
  if(!['Assets Ready','Ready for Asset Prep'].includes(row.ig_carousel_status))return fail('legacy_carousel_state_unverified');
  if(new TextEncoder().encode(JSON.stringify(slides)).length>128*1024)return fail('legacy_payload_budget_exceeded');
  const deadline=clock()+25000,live=()=>clock()<deadline;
  const profiles=await read('content_profiles?id=eq.'+enc(row.content_profile_id)+'&select=airtable_record_id&limit=2');
  if(!Array.isArray(profiles)||profiles.length!==1||!live())return fail('legacy_profile_unverified');
  let assets=await read('media_assets?google_drive_file_id=in.('+found.sources.map(s=>enc(s.drive)).join(',')+')&select=airtable_record_id,google_drive_file_id,active,do_not_use,asset_status,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id&limit=11');
  if(!Array.isArray(assets)||!live())return fail('legacy_catalog_unverified');
  let sourceSlides=slides;
  if(assets.length!==found.sources.length){
    const alias=await resolveExactLegacyAlias({row,slides,sources:found.sources,assets,profile:profiles[0].airtable_record_id,read,verify:verifyAlias,at});
    if(!alias||!live())return fail('legacy_catalog_unverified');
    assets=alias.assets;sourceSlides=alias.slides;
  }
  const heads=[];
  for(const s of found.sources){if(!live())return fail('legacy_budget_exhausted');heads.push(await head(s.key));}
  const plan=proposeLegacyCarouselManifest(row,sourceSlides,assets,profiles[0].airtable_record_id,heads,at);
  if(!plan.ok)return plan;
  const decision=verifyDecision(plan.target,plan.slides);
  if(!decision?.ok||decision.stage!=='Ready for Asset Prep'||!decision.assetPrepOnly||!decision.orphanedLock)return fail('legacy_exact_asset_prep_fence_unverified');
  for(let i=0;i<slides.length;i++){
    if(!live())return fail('legacy_budget_exhausted');
    if(same(slides[i].fields,plan.slides[i].fields))continue;
    const changed=await patch('carousel_slides?id=eq.'+enc(slides[i].id)+'&updated_at=eq.'+enc(slides[i].updated_at)+'&deleted_from_carousel=eq.false&select=id',
      {method:'PATCH',headers:{Prefer:'return=representation'},body:{fields:plan.slides[i].fields,updated_at:at}});
    if(!Array.isArray(changed)||changed.length!==1||changed[0].id!==slides[i].id)return fail('legacy_slide_cas_unconfirmed');
  }
  if(!live())return fail('legacy_budget_exhausted');
  const reread=await readSlides();
  if(!Array.isArray(reread)||reread.length!==slides.length||reread.some((s,i)=>s.id!==slides[i].id||!same(s.fields,plan.slides[i].fields))||!inspectNativeGalleryPublicationPackage(plan.target,reread).eligible)return fail('legacy_slide_readback_unverified');
  if(!live())return fail('legacy_budget_exhausted');
  const selector='platform_outputs?airtable_record_id=eq.'+enc(row.airtable_record_id)+'&updated_at=eq.'+enc(row.updated_at)
    +'&selected_assets=is.null&render_clip_list=is.null&test_run_id=is.null&published_at=is.null&platform_post_url=is.null&do_not_publish=eq.false'
    +'&review_status=eq.Approved&output_status=eq.Approved%20for%20Publishing&publish_status=eq.Ready%20to%20Schedule&auto_publish_enabled=eq.true&ig_carousel_status=eq.'+enc(row.ig_carousel_status)+'&select=airtable_record_id,selected_assets,render_clip_list';
  const changed=await patch(selector,{method:'PATCH',headers:{Prefer:'return=representation'},body:{selected_assets:plan.target.selected_assets,render_clip_list:plan.target.render_clip_list,updated_at:at}});
  if(!Array.isArray(changed)||changed.length!==1||changed[0].airtable_record_id!==row.airtable_record_id||!same(changed[0].selected_assets,plan.target.selected_assets)||!same(changed[0].render_clip_list,plan.target.render_clip_list))return fail('legacy_manifest_cas_unconfirmed');
  return {ok:true,restored:slides.length};
}

