import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeCarouselProvenanceRepair,verifyCarouselProvenanceCatalog,repairCarouselSlideProvenance} from './carousel-provenance-repair.mjs';
import {inspectNativeGalleryPublicationPackage} from './native-gallery-package-guard.mjs';
const id='rec1p9SOjrpxtpQkV', profile='rec0123456789ABCD';
const family=i=>'rec'+String(i).padStart(14,'a');
const drive=i=>'googleDriveFile123456'+i;
const url=i=>`https://media.chicagoshining.com/studio/previews/${id}/${i}.jpg`;
const clip=i=>({order:i,url:url(i),googleDriveFileId:drive(i),mediaAssetRecordId:family(i)});
const fixture=()=>({row:{airtable_record_id:id,output_number:10004,platform_output_type:'Instagram Carousel',selected_clip_count:2,selected_assets:{authority:"studio_owner_uploaded_exact_source",selected_clips:[clip(1),clip(2)]},render_clip_list:[clip(1),clip(2)]},slides:[1,2].map(i=>({current_order:i,deleted_from_carousel:false,fields:{'Slide Number':i,'Platform Output':[id],PO_Output_ID:[10004],'Final Image URL':url(i),Asset_4x5_Public_URL:url(i),'Google Drive File ID':drive(i),Asset_Family_Key:family(i),Shared_Asset_Approved:true,Asset_4x5_Public_Status:'Ready','Approved For Final':true}}))});
const media=i=>({airtable_record_id:family(i),google_drive_file_id:drive(i),active:true,do_not_use:false,asset_status:'Available',rights:'Owned',profile:profile});
test('restore absent slide lineage only; untouched images, approval and selected/render records',()=>{
 const {row,slides}=fixture();delete slides[0].fields.Asset_Family_Key;const before=JSON.stringify({row,slides});
 const p=proposeCarouselProvenanceRepair(row,slides);assert.equal(p.ok,true);assert.equal(p.kind,'slide');assert.deepEqual(p.target,row);assert.equal(p.slides[0].fields.Asset_Family_Key,family(1));assert.equal(verifyCarouselProvenanceCatalog(p,[media(1),media(2)],profile),true);assert.equal(inspectNativeGalleryPublicationPackage(p.target,p.slides).eligible,true);assert.equal(JSON.stringify({row,slides}),before);
});
test('does not mutate missing selected manifest identity',()=>{
 const {row,slides}=fixture();delete row.selected_assets.selected_clips[0].googleDriveFileId;
 assert.equal(proposeCarouselProvenanceRepair(row,slides).ok,false);
});
for(const [name,mutate] of [
 ['contradicting slide',({slides})=>{slides[0].fields.Asset_Family_Key=family(2)}],
 ['missing two independent sources',({row,slides})=>{delete slides[0].fields.Asset_Family_Key;delete row.render_clip_list[0].mediaAssetRecordId}],
 ['conflicting snake-case alias',({row,slides})=>{delete slides[0].fields.Asset_Family_Key;row.render_clip_list[0].media_asset_record_id=family(2)}],
 ['missing approved media',({slides})=>{delete slides[0].fields.Asset_Family_Key;slides[0].fields['Approved For Final']=false}],
 ['different URL',({row,slides})=>{delete slides[0].fields.Asset_Family_Key;row.render_clip_list[0].url=url(2)}],
 ['mixed storage repair',({row,slides})=>{delete slides[0].fields.Asset_Family_Key;delete row.selected_assets.selected_clips[1].mediaAssetRecordId}],
 ['duplicate source',({row,slides})=>{delete slides[0].fields.Asset_Family_Key;Object.assign(row.selected_assets.selected_clips[1],{mediaAssetRecordId:family(1),googleDriveFileId:drive(1)});Object.assign(row.render_clip_list[1],{mediaAssetRecordId:family(1),googleDriveFileId:drive(1)});Object.assign(slides[1].fields,{Asset_Family_Key:family(1),'Google Drive File ID':drive(1)})}],
])test('refuses '+name,()=>{const f=fixture();mutate(f);assert.equal(proposeCarouselProvenanceRepair(f.row,f.slides).ok,false)});
test('rejects missing, conflicting, foreign, inactive or rights-unknown catalog assets',()=>{
 const {row,slides}=fixture();delete slides[0].fields.Asset_Family_Key;const p=proposeCarouselProvenanceRepair(row,slides);
 for(const a of [[],[media(2)], [{...media(1),rights:null},media(2)], [{...media(1),active:false},media(2)], [{...media(1),do_not_use:true},media(2)], [{...media(1),profile:'recforeign1234567'},media(2)],[{...media(1),google_drive_file_id:drive(2)},media(2)]])assert.equal(verifyCarouselProvenanceCatalog(p,a,profile),false);
});

test("exact repair refuses oversized package and stops on elapsed budget before catalog or mutation",async()=>{
 for(const mode of ["bytes","time"]){
 const {row,slides}=fixture();row.content_profile_id="fccfe7a8-c65d-4b48-a1a7-54d9df4f87f0";row.updated_at="2026-12-01T12:00:00Z";
 slides[0].id="ffcfe7a8-c65d-4b48-a1a7-54d9df4f87f0";slides[0].updated_at=row.updated_at;delete slides[0].fields.Asset_Family_Key;
 if(mode==="bytes")slides[0].fields.legacy_blob="x".repeat(128*1024);
 const plan=proposeCarouselProvenanceRepair(row,slides);assert.ok(plan.ok);let elapsed=0,reads=0;
 const r=await repairCarouselSlideProvenance({row,slides,plan,at:row.updated_at,clock:()=>elapsed,read:async()=>{reads++;elapsed=25000;return [{airtable_record_id:profile}]},patch:async()=>assert.fail("must not write"),readSlides:async()=>assert.fail("must not reread")});
 assert.equal(r.reason,mode==="bytes"?"provenance_payload_budget_exceeded":"provenance_repair_budget_exhausted");assert.equal(reads,mode==="bytes"?0:1);
 }
});
