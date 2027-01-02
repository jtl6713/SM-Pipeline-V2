import test from 'node:test';
import assert from 'node:assert/strict';
import {EXACT_ALIAS as a,EXACT_ALIAS_RECEIPT,exactAliasDriveProof,exactAliasDriveObservation,exactAliasExternalObservationFresh,EXACT_ALIAS_EXTERNAL_EVIDENCE_EPOCH,resolveExactLegacyAlias} from './carousel-exact-source-alias-5787.mjs';
import {restoreLegacyCarouselManifest} from './carousel-legacy-manifest-repair.mjs';
const at='2027-01-01T12:00:00Z';
function fixture(){
 const row={airtable_record_id:a.output,output_number:a.number,content_profile_id:a.profile,selected_clip_count:3,selected_assets:null,render_clip_list:null,platform:'Instagram',platform_output_type:'Instagram Carousel',ig_carousel_status:'Ready for Asset Prep',updated_at:at};
 const sources=a.drives.map(drive=>({drive})),heads=[],slides=a.slides.map((id,i)=>{
  const key='studio/previews/lettered/'+a.output+'/'+i+'.jpg',url='https://media.chicagoshining.com/'+key;
  heads.push({key,etag:String(i+1).repeat(32),size:23456,httpMetadata:{contentType:'image/jpeg'}});
  return {id,current_order:i+1,updated_at:at,deleted_from_carousel:false,ig_child_container_id:null,fields:{'Slide Number':i+1,'Platform Output':[a.output],PO_Output_ID:[a.number],Shared_Asset_Approved:true,'Review Status':'Final Approved','Final Image URL':url,'Current Image URL':url,'Watermarked Image URL':url,Asset_4x5_File_URL:'https://drive.google.com/file/d/'+a.drives[i]+'/view',Asset_4x5_Public_URL:url,Asset_4x5_Public_Status:'Ready',IG_Public_Asset_URL:url,IG_Public_Asset_Status:'Ready'}};
 });
 const asset=(id,drive)=>({airtable_record_id:id,google_drive_file_id:drive,active:true,do_not_use:false,asset_status:'Available',rights:'Owned',profile:a.catalogProfile});
 const assets=[asset('rec11111111111111',a.drives[0]),asset('rec33333333333333',a.drives[2])],alias=asset(a.catalog,a.replacement);
 return {row,sources,heads,slides,assets,alias,profile:a.catalogProfile,at,read:async()=>[alias],verify:async()=>true};
}
test('exact approved alias restores only source lineage then manifest using original CAS; no publishing changes',async()=>{
 const f=fixture(),before=structuredClone(f.slides),writes=[];let current=structuredClone(f.slides);
 const result=await restoreLegacyCarouselManifest({...f,verifyAlias:f.verify,read:async p=>p.startsWith('content_profiles')?[{airtable_record_id:a.catalogProfile}]:p.includes('airtable_record_id=eq.')?[f.alias]:f.assets,
   readSlides:async()=>current,head:async k=>f.heads.find(h=>h.key===k),verifyDecision:()=>({ok:true,stage:'Ready for Asset Prep',assetPrepOnly:true,orphanedLock:{locked_at:at}}),
   patch:async(path,opt)=>{writes.push({path,body:opt.body});if(path.startsWith('carousel_slides')){const i=current.findIndex(s=>path.includes(s.id));current[i]={...current[i],fields:opt.body.fields};return [{id:current[i].id}];}return [{airtable_record_id:a.output,selected_assets:opt.body.selected_assets,render_clip_list:opt.body.render_clip_list}];}});
 assert.deepEqual(result,{ok:true,restored:3});assert.equal(writes.length,4);
 assert.deepEqual(Object.keys(writes.at(-1).body).sort(),['render_clip_list','selected_assets','updated_at']);
 assert.equal(current[1].fields[EXACT_ALIAS_RECEIPT].original_source_url,before[1].fields.Asset_4x5_File_URL);
 assert.equal(current[1].fields['Google Drive File ID'],a.replacement);
 for(let i=0;i<3;i++)assert.equal(current[i].fields['Final Image URL'],before[i].fields['Final Image URL']);
 assert.deepEqual(f.slides,before);
});
for(const [name,change] of [
 ['foreign output',f=>f.row.output_number=5],['different slide',f=>f.slides[1].id=f.slides[0].id],['different missing asset',f=>f.sources[1].drive='other'],['unowned alias',f=>f.alias.rights='Unknown'],['foreign profile',f=>f.alias.profile='other'],['inactive alias',f=>f.alias.active=false],['do not use',f=>f.alias.do_not_use=true],['missing checksum proof',f=>f.verify=async()=>false],['already linked',f=>f.slides[1].fields.Asset_Family_Key='other'],['duplicate source',f=>f.assets[1]=f.assets[0]],['ambiguous catalog',f=>f.read=async()=>[f.alias,f.alias]]
])test('fails closed: '+name,async()=>{const f=fixture();change(f);assert.equal(await resolveExactLegacyAlias(f),null);});
test('unrelated incomplete manifests perform no alias catalog or Drive requests',async()=>{const f=fixture();f.row.output_number=44;f.read=async()=>assert.fail('unrelated read');f.verify=async()=>assert.fail('unrelated proof');assert.equal(await resolveExactLegacyAlias(f),null);});
const env={GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',GOOGLE_REFRESH_TOKEN:'test'};
const response=(data,ok=true)=>({ok,json:async()=>data});
const driveProof=(id)=>({id,trashed:false,mimeType:'image/jpeg',size:String(a.size),sha256Checksum:a.sha256,md5Checksum:a.md5});
test('runtime proof uses one token and two exact metadata requests, never media download',async()=>{
 const urls=[];const proof=await exactAliasDriveProof(env,async(url,opt)=>{urls.push(url);assert.equal(opt.redirect,'error');if(url.includes('oauth2'))return response({access_token:'test'});const id=url.split('/').at(-1).split('?')[0];assert.equal(opt.headers.Authorization,'Bearer test');return response(driveProof(id));});
 assert.equal(proof,true);assert.equal(urls.length,3);assert.ok(urls.slice(1).every(u=>u.includes('fields=id,mimeType,size,sha256Checksum,md5Checksum,trashed')&&!u.includes('alt=media')));
});
for(const [field,value] of [['sha256Checksum','changed'],['md5Checksum','changed'],['trashed',true],['size','1'],['mimeType','image/png'],['id','other']])test('runtime alias fails changed '+field,async()=>{
 const result=await exactAliasDriveProof(env,async url=>{if(url.includes('oauth2'))return response({access_token:'test'});const id=url.split('/').at(-1).split('?')[0];return response({...driveProof(id),...(id===a.replacement?{[field]:value}:{})});});assert.equal(result,false);
});


test('exact fresh private-owner metadata observation restores lineage only when live provider evidence is unavailable and catalog revision is identical',async()=>{
 const f=fixture();f.at=EXACT_ALIAS_EXTERNAL_EVIDENCE_EPOCH;
 f.alias.updated_at='2026-11-12T06:04:24.499233+00:00';
 f.verify=async()=>({status:'unavailable'});
 const p=await resolveExactLegacyAlias(f);assert.ok(p);
 const receipt=p.slides[1].fields[EXACT_ALIAS_RECEIPT];
 assert.equal(receipt.proof,'independent_owner_connector_metadata_matches_pinned_source');
 assert.equal(receipt.observed_at,EXACT_ALIAS_EXTERNAL_EVIDENCE_EPOCH);
 assert.equal(receipt.catalog_revision,f.alias.updated_at);
 assert.equal(receipt.sha256,a.sha256);
 assert.equal(receipt.md5,a.md5);
 assert.equal(receipt.provider_access,'owner_only_private');
 assert.equal(receipt.runtime_provider_evidence,'unavailable');
});
for(const [name,change] of [
 ['expired',f=>f.at=new Date(Date.parse(EXACT_ALIAS_EXTERNAL_EVIDENCE_EPOCH)+3600000).toISOString()],
 ['future evidence',f=>f.at=new Date(Date.parse(EXACT_ALIAS_EXTERNAL_EVIDENCE_EPOCH)-1).toISOString()],
 ['catalog revision drift',f=>f.alias.updated_at='2026-11-12T06:04:24.499234+00:00'],
 ['missing revision',f=>delete f.alias.updated_at],
 ['provider contradiction',f=>f.verify=async()=>({status:'contradicted'})],
 ['untyped false',f=>f.verify=async()=>false],
 ['ownership drift',f=>f.alias.rights='Unknown']
])test('external fallback rejects '+name,async()=>{
 const f=fixture();f.at=EXACT_ALIAS_EXTERNAL_EVIDENCE_EPOCH;f.alias.updated_at='2026-11-12T06:04:24.499233+00:00';f.verify=async()=>({status:'unavailable'});
 change(f);assert.equal(await resolveExactLegacyAlias(f),null);
});
test('external observation is strictly bounded to one hour after actual observed time',()=>{
 const t=Date.parse(EXACT_ALIAS_EXTERNAL_EVIDENCE_EPOCH);
 assert.equal(exactAliasExternalObservationFresh(t-1),false);assert.equal(exactAliasExternalObservationFresh(t),true);
 assert.equal(exactAliasExternalObservationFresh(t+3599999),true);assert.equal(exactAliasExternalObservationFresh(t+3600000),false);
});
test('typed live provider metadata distinguishes access denial from a successful contradictory checksum response',async()=>{
 const get=(changed)=>async url=>{
  if(url.includes('oauth2'))return response({access_token:'test'});
  const id=url.split('/').at(-1).split('?')[0];
  if(id===a.original)return response({},false);
  return response({...driveProof(id),...(changed?{sha256Checksum:'wrong'}:{})});
 };
 assert.equal((await exactAliasDriveObservation(env,get(false))).status,'unavailable');
 assert.equal((await exactAliasDriveObservation(env,get(true))).status,'contradicted');
});
