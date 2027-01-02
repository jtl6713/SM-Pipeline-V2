import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyApprovedSlideSources,proposeLegacyCarouselManifest,restoreLegacyCarouselManifest} from './carousel-legacy-manifest-repair.mjs';
import {inspectNativeGalleryPublicationPackage} from './native-gallery-package-guard.mjs';
const at='2026-12-29T05:00:00Z',id='rec0123456789ABCD',profile='rec1234567890ABCD',uuid=n=>`00000000-0000-0000-0000-${String(n).padStart(12,'0')}`;
function fixture(){
  const row={airtable_record_id:id,content_profile_id:uuid(9),output_number:100,selected_clip_count:2,selected_assets:null,render_clip_list:null,platform:'Instagram',platform_output_type:'Instagram Carousel',ig_carousel_status:'Assets Ready',updated_at:at};
  const slides=[],assets=[],heads=[];
  for(let i=0;i<2;i++){
    const key=`studio/previews/lettered/${id}/${i}.jpg`,url=`https://media.chicagoshining.com/${key}`,drive=`driveFile123456789${i}`;
    slides.push({id:uuid(i+1),current_order:i+1,updated_at:at,deleted_from_carousel:false,ig_child_container_id:null,fields:{'Slide Number':i+1,'Platform Output':[id],PO_Output_ID:[100],Shared_Asset_Approved:true,'Review Status':'Final Approved','Final Image URL':url,'Current Image URL':url,'Watermarked Image URL':url,Asset_4x5_File_URL:`https://drive.google.com/file/d/${drive}/view`,Asset_4x5_Public_URL:url,Asset_4x5_Public_Status:'Ready',IG_Public_Asset_URL:url,IG_Public_Asset_Status:'Ready'}});
    assets.push({airtable_record_id:'rec'+String(i).repeat(14),google_drive_file_id:drive,active:true,do_not_use:false,asset_status:'Available',rights:'Owned',profile});
    heads.push({key,etag:String(i).repeat(32),size:12345,httpMetadata:{contentType:'image/jpeg'}});
  }
  return {row,slides,assets,heads};
}
const propose=f=>proposeLegacyCarouselManifest(f.row,f.slides,f.assets,profile,f.heads,at);
test('missing legacy manifests restored only from identical approved slides, owned catalog and distinct exact R2 objects',()=>{
 const f=fixture(),before=structuredClone(f),p=propose(f);assert.equal(p.ok,true);assert.equal(inspectNativeGalleryPublicationPackage(p.target,p.slides).eligible,true);assert.deepEqual(f,before);
 const receipt=p.target.selected_assets.provenance_receipt;assert.equal(receipt.original_manifest_recovered,false);assert.equal(receipt.owner_selection_claimed,false);assert.equal(receipt.provider_writes,0);assert.equal(receipt.provider_publication_verified,false);
 for(let i=0;i<2;i++)assert.equal(p.slides[i].fields['Final Image URL'],before.slides[i].fields['Final Image URL']);
});
for(const [name,change] of [
 ['existing manifest',f=>f.row.selected_assets={}],['existing render manifest',f=>f.row.render_clip_list=[]],
 ['approval absent',f=>f.slides[0].fields.Shared_Asset_Approved=false],['wrong exact public path',f=>f.slides[0].fields['Final Image URL']=f.slides[1].fields['Final Image URL']],
 ['wrong owner',f=>f.assets[0].profile='rec00000000000000'],['wrong rights',f=>f.assets[0].rights=null],
 ['missing catalog',f=>f.assets.pop()],['conflicting source',f=>f.slides[0].fields['Google Drive File ID']='wrong-id'],
 ['conflicting family',f=>f.slides[0].fields.Asset_Family_Key=f.assets[1].airtable_record_id],['child identity',f=>f.slides[0].ig_child_container_id='123'],
 ['duplicate catalog',f=>f.assets[1].airtable_record_id=f.assets[0].airtable_record_id],['duplicate exact bytes',f=>f.heads[1].etag=f.heads[0].etag],
 ['missing object',f=>f.heads[0]=null],['unexpected R2 key',f=>f.heads[0].key=f.heads[1].key],['foreign Drive host',f=>f.slides[0].fields.Asset_4x5_File_URL='https://example.invalid/file/d/driveFile1234567890/view'],
])test('refuses '+name,()=>{const f=fixture();change(f);assert.equal(propose(f).ok,false);});

test('metadata-only writes under exact missing-manifest CAS; never clears sticky error or schedules',async()=>{
 const f=fixture(),writes=[];let current=structuredClone(f.slides);
 const res=await restoreLegacyCarouselManifest({...f,at,read:async path=>path.startsWith('content_profiles')?[{airtable_record_id:profile}]:f.assets,readSlides:async()=>current,
  head:async key=>f.heads.find(x=>x.key===key),verifyDecision:()=>({ok:true,stage:'Ready for Asset Prep',assetPrepOnly:true,orphanedLock:{locked_at:at}}),
  patch:async(path,opt)=>{writes.push({path,body:opt.body});if(path.startsWith('carousel_slides')){const index=writes.length-1;current[index]={...current[index],fields:opt.body.fields};return [{id:current[index].id}];}return [{airtable_record_id:id,selected_assets:opt.body.selected_assets,render_clip_list:opt.body.render_clip_list}];}});
 assert.deepEqual(res,{ok:true,restored:2});assert.equal(writes.length,3);assert.match(writes[2].path,/selected_assets=is.null&render_clip_list=is.null/);assert.deepEqual(Object.keys(writes[2].body).sort(),['render_clip_list','selected_assets','updated_at']);
});
test('strict existing future AP0C rejection required before any write',async()=>{
 const f=fixture();const res=await restoreLegacyCarouselManifest({...f,at,read:async path=>path.startsWith('content_profiles')?[{airtable_record_id:profile}]:f.assets,readSlides:async()=>f.slides,head:async key=>f.heads.find(x=>x.key===key),verifyDecision:()=>({ok:true,stage:'Assets Ready'}),patch:async()=>assert.fail('never write')});assert.equal(res.reason,'legacy_exact_asset_prep_fence_unverified');
});


test('legacy metadata-only repair also fences an existing future AP0C state exactly',async()=>{
 const f=fixture(),writes=[];f.row.ig_carousel_status='Ready for Asset Prep';let current=structuredClone(f.slides);
 for (const slide of current) slide.fields.Asset_4x5_File_URL+='?usp=drivesdk';
 f.slides=structuredClone(current);
 const r=await restoreLegacyCarouselManifest({...f,at,read:async path=>path.startsWith('content_profiles')?[{airtable_record_id:profile}]:f.assets,readSlides:async()=>current,
  head:async key=>f.heads.find(x=>x.key===key),verifyDecision:()=>({ok:true,stage:'Ready for Asset Prep',assetPrepOnly:true,orphanedLock:{locked_at:at}}),
  patch:async(path,opt)=>{writes.push({path,body:opt.body});if(path.startsWith('carousel_slides')){const i=writes.length-1;current[i]={...current[i],fields:opt.body.fields};return [{id:current[i].id}];}return [{airtable_record_id:id,selected_assets:opt.body.selected_assets,render_clip_list:opt.body.render_clip_list}];}});
 assert.deepEqual(r,{ok:true,restored:2});assert.match(writes.at(-1).path,/ig_carousel_status=eq.Ready%20for%20Asset%20Prep/);
 assert.deepEqual(Object.keys(writes.at(-1).body).sort(),['render_clip_list','selected_assets','updated_at']);
});

function mismatchFixture(){
 const f=fixture(),id='rec2vayWtSoOmPps3';
 Object.assign(f.row,{airtable_record_id:id,output_number:8059,selected_clip_count:4,image_count:4,ig_carousel_status:'Ready for Asset Prep',publish_status:'Ready to Schedule',studio_scheduled_at:'2027-02-20T16:30:00Z',scheduled_post_date:'2027-02-20T16:30:00Z',error_messages:{IG_Carousel_Error_Message:'AP1C slide-set mismatch: final view 4, public-ready 0, expected 5; not creating an incomplete carousel.',Studio_Publish_Dispatch_Count:0,Publish_Attempt_Count:0}});
 f.slides=[];f.assets=[];f.heads=[];
 for(let i=0;i<4;i++){
  const key=`studio/previews/${i===0?'watermarked':'lettered'}/${id}/${i}.jpg`,url=`https://media.chicagoshining.com/${key}`,drive=`driveFile123456789${i}`;
  f.slides.push({id:uuid(i+1),current_order:i+1,updated_at:at,deleted_from_carousel:false,ig_child_container_id:null,fields:{'Slide Number':i+1,'Platform Output':[id],PO_Output_ID:[8059],Shared_Asset_Approved:true,'Review Status':'Final Approved','Final Image URL':url,'Current Image URL':url,'Watermarked Image URL':url,Asset_4x5_File_URL:`https://drive.google.com/file/d/${drive}/view?usp=drivesdk`,Asset_4x5_Public_URL:url,Asset_4x5_Public_Status:'Ready'}});
  f.assets.push({airtable_record_id:'rec'+String(i).repeat(14),google_drive_file_id:drive,active:true,do_not_use:false,asset_status:'Available',rights:'Owned',profile});
  f.heads.push({key,etag:String(i).repeat(32),size:12345,httpMetadata:{contentType:'image/jpeg'}});
 }
 return f;
}
test('#8059 reconstructs four exact approved owned stills, leaving public IG staging untouched',()=>{
 const f=mismatchFixture(),p=propose(f);assert.equal(p.ok,true);assert.equal(inspectNativeGalleryPublicationPackage(p.target,p.slides).eligible,true);
 assert.equal(p.target.selected_assets.selected_clips.length,4);assert.equal(p.slides[0].fields.IG_Public_Asset_Status,undefined);
 assert.equal(p.target.scheduled_post_date,f.row.scheduled_post_date);assert.deepEqual(p.target.error_messages,f.row.error_messages);
});
for(const [label,mutate] of [
 ['different output',f=>f.row.output_number=8060],['wrong source count',f=>f.row.image_count=5],['possible dispatch',f=>f.row.error_messages.Studio_Publish_Dispatch_Count=1],['unknown attempts',f=>delete f.row.error_messages.Publish_Attempt_Count],['parent identity',f=>f.row.error_messages.IG_Carousel_Parent_ID='123'],['different schedule',f=>f.row.studio_scheduled_at='2027-02-21T16:30:00Z'],['missing approval',f=>f.slides[1].fields.Shared_Asset_Approved=false],['duplicate object',f=>f.heads[2].etag=f.heads[1].etag],['wrong photo',f=>f.slides[0].fields['Final Image URL']=f.slides[1].fields['Final Image URL']],['missing catalog',f=>f.assets.pop()]
])test('#8059 mismatch rejects '+label,()=>{const f=mismatchFixture();mutate(f);assert.equal(propose(f).ok,false);});
