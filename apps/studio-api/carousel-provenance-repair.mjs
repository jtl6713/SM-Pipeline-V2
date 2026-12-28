/** #5787: Repair missing lineage metadata, never replace approved photos.
 * The existing native-gallery guard remains the final arbiter. A source must
 * be present and identical in both immutable owner manifests (selected and
 * render), with every nonempty alias agreeing and current catalog proof.
 */
import { inspectNativeGalleryPublicationPackage } from "./native-gallery-package-guard.mjs";
const REC=/^rec[A-Za-z0-9]{14}$/;
const DRIVE=/^[A-Za-z0-9_-]{15,}$/;
const object=x=>x&&typeof x==="object"&&!Array.isArray(x);
const empty=x=>x===null||x===undefined||x==="";
const identity=(values,pattern)=>{
  const present=values.filter(v=>!empty(v));
  if(present.some(v=>typeof v!=="string"||!pattern.test(v))||new Set(present).size>1)return {invalid:true};
  return {value:present[0]||null};
};
const pair=c=>({drive:identity([c?.googleDriveFileId,c?.google_drive_file_id],DRIVE),family:identity([c?.mediaAssetRecordId,c?.media_asset_record_id],REC)});
const slidePair=s=>({drive:identity([s?.fields?.["Google Drive File ID"]],DRIVE),family:identity([s?.fields?.Asset_Family_Key],REC)});
const complete=p=>!p.drive.invalid&&!p.family.invalid&&p.drive.value&&p.family.value;
const matching=(p,q)=>p.drive.value===q.drive.value&&p.family.value===q.family.value;
const fail=reason=>({ok:false,reason});
const copy=x=>JSON.parse(JSON.stringify(x));
export function proposeCarouselProvenanceRepair(row,slides){
  if(row?.selected_assets?.authority!=="studio_owner_uploaded_exact_source")return fail("provenance_owner_source_unverified");
  const initial=inspectNativeGalleryPublicationPackage(row,slides);
  if(initial.eligible||initial.reason!=="native_gallery_source_provenance_unverified")return fail("not_missing_source_provenance");
  const target=copy(row), proposed=copy(slides), fixes=[], assets=new Map();
  for(let i=0;i<target.selected_clip_count;i++){
    const selected=target.selected_assets.selected_clips[i],render=target.render_clip_list[i],slide=proposed[i];
    if(!object(selected)||!object(render)||!object(slide?.fields))return fail("provenance_shape_unverified");
    const pairs=[pair(selected),pair(render),slidePair(slide)];
    if(pairs.some(p=>p.drive.invalid||p.family.invalid))return fail("provenance_invalid_identity_or_alias_conflict");
    const known=pairs.filter(complete);
    if(!complete(pairs[0])||!complete(pairs[1])||known.length<2||known.some(p=>!matching(p,known[0])))return fail("provenance_corroboration_missing_or_conflicting");
    const canonical=known[0];
    if(pairs.some(p=>(p.drive.value&&p.drive.value!==canonical.drive.value)||(p.family.value&&p.family.value!==canonical.family.value)))return fail("provenance_corroboration_missing_or_conflicting");
    if(!complete(pairs[2])){
      if(!pairs[2].drive.value)slide.fields["Google Drive File ID"]=canonical.drive.value;
      if(!pairs[2].family.value)slide.fields.Asset_Family_Key=canonical.family.value;
      fixes.push({kind:"slide",index:i});
    }
    assets.set(canonical.family.value,canonical.drive.value);
  }
  if(!fixes.length||new Set(fixes.map(f=>f.kind)).size!==1)return fail("provenance_mixed_or_no_repair");
  if(!inspectNativeGalleryPublicationPackage(target,proposed).eligible)return fail("provenance_corrected_package_not_verified");
  return {ok:true,kind:"slide",fixes,target,slides:proposed,assets:[...assets].map(([family,drive])=>({family,drive}))};
}
export function verifyCarouselProvenanceCatalog(plan,assets,profile){
  if(!plan?.ok||!REC.test(profile||"")||!Array.isArray(assets)||assets.length!==plan.assets.length)return false;
  return plan.assets.every(({family,drive})=>{
    const matches=assets.filter(a=>a.airtable_record_id===family);
    return matches.length===1&&matches[0].google_drive_file_id===drive&&matches[0].active===true&&
      matches[0].do_not_use===false&&matches[0].asset_status==="Available"&&
      matches[0].rights==="Owned"&&matches[0].profile===profile;
  });
}

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc=encodeURIComponent;
const stable=x=>JSON.stringify(x,(_k,v)=>object(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
// Existing output lease is held by the caller. No output mutation, no slide
// content/approval changes. Max 2 exact catalog reads, 10 narrow CAS writes,
// one exact package readback, one exact output-version check; zero added requests for unchanged/noneligible rows.
export const PROVENANCE_REPAIR_MAX_BYTES=128*1024, PROVENANCE_REPAIR_BUDGET_MS=25000;
const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).length;
export async function repairCarouselSlideProvenance({row,slides,plan,read,patch,readSlides,at,clock=Date.now}){
  const deadline=clock()+PROVENANCE_REPAIR_BUDGET_MS;
  const live=()=>clock()<deadline;
  if(!plan?.ok||plan.kind!=="slide"||!UUID.test(row.content_profile_id||"")||!Number.isFinite(Date.parse(at))||!Number.isFinite(Date.parse(row.updated_at))||
      plan.fixes.length>10||plan.fixes.some(f=>!UUID.test(slides[f.index]?.id||"")||!Number.isFinite(Date.parse(slides[f.index]?.updated_at))))
    return fail("provenance_revision_unverified");
  if(bytes(plan.slides)>PROVENANCE_REPAIR_MAX_BYTES)return fail("provenance_payload_budget_exceeded");
  const profiles=await read("content_profiles?id=eq."+enc(row.content_profile_id)+"&select=airtable_record_id&limit=2");
  if(!Array.isArray(profiles)||profiles.length!==1||!REC.test(profiles[0].airtable_record_id||""))return fail("provenance_profile_unverified");
  if(!live())return fail("provenance_repair_budget_exhausted");
  const assets=await read("media_assets?airtable_record_id=in.("+plan.assets.map(a=>enc(a.family)).join(",")+")"
    +"&select=airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id&limit=11");
  if(!verifyCarouselProvenanceCatalog(plan,assets,profiles[0].airtable_record_id))return fail("provenance_catalog_unverified");
  // Preserve exact per-slide ownership, all existing fields and approval. A
  // concurrent revision yields zero rows. Partial metadata-only commits are
  // retryable but MUST NOT rearm until all slides are independently verified.
  for(const f of plan.fixes){
    if(!live())return fail("provenance_repair_budget_exhausted");
    const original=slides[f.index],proposed=plan.slides[f.index];
    const changed=await patch("carousel_slides?id=eq."+enc(original.id)+"&updated_at=eq."+enc(original.updated_at)
      +"&deleted_from_carousel=eq.false&select=id",{method:"PATCH",headers:{Prefer:"return=representation"},body:{fields:proposed.fields,updated_at:at}});
    if(!Array.isArray(changed)||changed.length!==1||changed[0].id!==original.id)return fail("provenance_slide_cas_unconfirmed");
  }
  if(!live())return fail("provenance_repair_budget_exhausted");
  const after=await readSlides();
  if(!Array.isArray(after)||bytes(after)>PROVENANCE_REPAIR_MAX_BYTES||after.length!==plan.slides.length||after.some((s,i)=>s.id!==slides[i].id||stable(s.fields)!==stable(plan.slides[i].fields))||
      !inspectNativeGalleryPublicationPackage(row,after).eligible)return fail("provenance_readback_unverified");
  if(!live())return fail("provenance_repair_budget_exhausted");
  const revision=await read("platform_outputs?airtable_record_id=eq."+enc(row.airtable_record_id)+"&updated_at=eq."+enc(row.updated_at)+"&select=airtable_record_id,updated_at&limit=1");
  if(!Array.isArray(revision)||revision.length!==1||revision[0].airtable_record_id!==row.airtable_record_id||revision[0].updated_at!==row.updated_at)return fail("provenance_output_revision_changed");
  if(!live())return fail("provenance_repair_budget_exhausted");
  return {ok:true,slides:after,repaired:plan.fixes.length};
}
