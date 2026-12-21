import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticNarratedAsset} from './automatic-narrated-idea-readiness.mjs';
import {automaticPhotoDiscoveryCount,existingLibraryNativeSelection,existingLibraryNarratedSelection,distinctHighPhotoCount} from './existing-library-auto-selection.mjs';
const id=n=>'rec'+String(n).padStart(14,'0'),profile=id(99);
const fields={Candidate_Status:'Generated',Studio_Production_Mode:'automatic',Studio_Production_Source:'idea',Asset_Sourcing_Mode:'existing',Studio_Photo_Wait_Status:'Waiting',Studio_Candidate_Photo_Watch:{enabled:true},Production_Content_Type:'Carousel',Production_Carousel_Image_Mode:'Manual Upload',Production_Carousel_Slide_Count_Mode:'Target range',Production_Carousel_Slide_Count_Min:2,Production_Carousel_Slide_Count_Max:3};
const match=(n,extra={},opts={})=>({id:id(n),confidence:'high',score:100-n,record:{id:id(n),fields:{Content_Profile:[profile],Media_Class:'Image',Asset_Role:'Raw Photo',Asset_Status:'Available',Active:true,Classification_Status:'Classified',Raw_Source_Eligibility:'Eligible',Rights_Status:'Owned','Google Drive File ID':'drive'+n,...extra}},...opts});
const choose=(f,m)=>existingLibraryNativeSelection(f,m,profile,{rejectReason:()=>null});
test('automatic use-existing chooses only enough distinct qualified same-profile photos, respecting configured range',()=>{
 const m=[match(1),match(2,{'Google Drive File ID':'drive1'}),match(3,{Content_Profile:[id(98)]}),match(4,{Rights_Status:'Unknown'}),match(5,{}, {confidence:'medium'}),match(6),match(7),match(8)];
 assert.deepEqual(choose(fields,m),[id(1),id(6),id(7)]);
 assert.equal(choose(fields,m.slice(0,5)),null);
 assert.equal(distinctHighPhotoCount([match(1),match(2,{'Google Drive File ID':'drive1'}),match(3,{}, {confidence:'medium'})]),1);
});
test('manual mode, owner hold/selection, disabled watch, explicit rejected ID, unsupported route and missing policy fail safely',()=>{
 const m=[match(1),match(2)];
 for(const patch of [{Studio_Production_Mode:'manual'},{Studio_Hold_At:'held'},{Studio_Candidate_Photo_Watch:{enabled:false}},{Studio_Candidate_Manual_Selection:true},{Studio_Matched_Media_Assets:[id(1)]},{Production_Content_Type:'Vertical Short Video'},{Asset_Sourcing_Mode:'explore'},{Production_Carousel_Image_Mode:'Make AI Generated'},{Production_Config_Notes:'ez-photo-wait=off'},{Production_Carousel_Slide_Count_Min:4}])assert.equal(choose({...fields,...patch},m),null);
 assert.equal(existingLibraryNativeSelection(fields,m,profile),null);
});

test('automatic Vertical Short Video selects exact-locality existing originals under the existing narrated count contract',()=>{
 const route={...fields,Production_Content_Type:'Vertical Short Video',Primary_Location:'Maggie Daley Park',Production_Carousel_Slide_Count_Min:2,Production_Carousel_Slide_Count_Max:3};
 const m=[match(1,{Location:'Millennium Park'}),match(2,{Location:'Maggie Daley Park'}),match(3,{Location:'Maggie Daley Park','Google Drive File ID':'drive2'}),match(4,{Location:'Maggie Daley Park',Rights_Status:'Unknown'}),match(5,{Location:'Maggie Daley Park'},{confidence:'medium'}),match(6,{Location:'maggie daley park'}),match(7,{Location:'Maggie Daley Park'})];
 const n=(f,rows=m)=>existingLibraryNarratedSelection(f,rows,profile,{rejectReason:()=>null});
 assert.equal(choose(route,m),null); // old native route remains distinct
 assert.deepEqual(n(route),[id(2),id(6),id(7)]);
 assert.deepEqual(n({...route,Production_Include_Voiceover:'Yes'}),[id(2),id(6),id(7)]);
 assert.deepEqual(n({...route,Production_Include_Voiceover:'Use Profile Default'}),[id(2),id(6),id(7)]);
 assert.equal(n(route,m.slice(0,5)),null);
 for(const patch of [{Production_Include_Voiceover:'No'},{Production_Content_Type:'Photo Set'},{Primary_Location:''},{Studio_Production_Mode:'manual'},{Studio_Hold_At:'held'},{Studio_Candidate_Manual_Selection:true},{Studio_Matched_Media_Assets:[id(9)]},{Asset_Sourcing_Mode:'explore'},{Production_Carousel_Image_Mode:'Make AI Generated'},{Production_Carousel_Slide_Count_Min:1},{Production_Carousel_Slide_Count_Max:11},{'Production Requests':[id(9)]},{Studio_Selected_VO_Pending:{status:'queued'}}])assert.equal(n({...route,...patch}),null,JSON.stringify(patch));
});

test('automatic discovery continues past ineligible, duplicate or wrong-location high matches',()=>{
 const video={...fields,Production_Content_Type:'Vertical Short Video',Primary_Location:'Fulton Market'};
 const here={Location:'Fulton Market'};
 const matches=[match(1,here),match(2,{Location:'Other Market'}),match(3,{...here,Rights_Status:'Unknown'}),
   match(4,{...here,'Google Drive File ID':'drive1'}),match(5,{...here,Content_Profile:[id(70)]}),
   match(6,here,{confidence:'medium'}),match(7,here)];
 const reject=a=>a.id===id(7)?'not eligible':null;
 assert.equal(automaticPhotoDiscoveryCount(video,matches,profile,reject),1);
 assert.equal(automaticPhotoDiscoveryCount(video,[...matches,match(8,here)],profile,reject),2);
 assert.equal(automaticPhotoDiscoveryCount(fields,matches,profile,reject),2);
 assert.equal(automaticPhotoDiscoveryCount(video,matches,profile,undefined),0);
});

test('Find Images and automatic narrated selection accept verified city-qualified catalog locations without weakening rights or confidence',()=>{
 const video={...fields,Production_Content_Type:'Vertical Short Video',Primary_Location:'Maggie Daley Park'};
 const valid=[match(1,{Location:'Maggie Daley Park, Chicago, IL'}),match(2,{Location:'Chicago, Maggie Daley Park'})];
 const rejected=[match(3,{Location:'Maggie Daley Parkway, Chicago'}),match(4,{Location:'Millennium Park, Chicago'}),
   match(5,{Location:'Maggie Daley Park, Chicago',Rights_Status:'Unknown'}),
   match(6,{Location:'Maggie Daley Park, Chicago',Content_Profile:[id(70)]}),
   match(7,{Location:'Maggie Daley Park, Chicago','Google Drive File ID':'drive1'}),
   match(8,{Location:'Maggie Daley Park, Chicago'},{confidence:'medium'})];
 const rows=[...rejected,...valid];
 assert.equal(automaticPhotoDiscoveryCount(video,rows,profile,()=>null),2);
 const selected=existingLibraryNarratedSelection(video,rows,profile,{rejectReason:()=>null});
 assert.deepEqual(selected,[id(1),id(2)]);
 const committed={...video,Studio_Candidate_Manual_Selection:true,Studio_Candidate_Auto_Assigned_Ids:selected,Studio_Photo_Wait_Status:'Not Needed'};
 for(const photo of valid) assert.equal(automaticNarratedAsset(committed,photo.record,profile,()=>null)?.id,photo.id);
 for(const photo of rejected.slice(0,4)) assert.equal(automaticNarratedAsset({...committed,Studio_Candidate_Auto_Assigned_Ids:[photo.id]},photo.record,profile,()=>null),null);
 assert.equal(existingLibraryNarratedSelection({...video,Studio_Hold_At:'held'},rows,profile,{rejectReason:()=>null}),null);
 assert.equal(existingLibraryNarratedSelection(video,rows,profile,{rejectReason:a=>a.id===id(2)?'excluded':null}),null);
});
test('city-qualified brief uses only existing verified landmark alias; broader area alone is not sufficient',()=>{
 const video={...fields,Production_Content_Type:'Vertical Short Video',Primary_Location:'Echo Park Lake, Los Angeles'};
 const alias={Location:'Echo Park, Los Angeles',Asset_Description:'Echo Park Lake at sunset'};
 const yes=match(1,alias),also=match(2,{Location:'Echo Park Lake, Los Angeles, CA'});
 const no=match(3,{Location:'Echo Park, Los Angeles',Asset_Description:'Local storefront'});
 const near=match(4,{Location:'Echo Park, Los Angeles',Asset_Description:'Near Echo Park Lake'});
 const other=match(5,{Location:'Echo Park, Miami',Asset_Description:'Echo Park Lake at sunset'});
 const rows=[yes,also,no,near,other];
 assert.equal(automaticPhotoDiscoveryCount(video,rows,profile,()=>null),2);
 assert.deepEqual(existingLibraryNarratedSelection(video,rows,profile,{rejectReason:()=>null}),[id(1),id(2)]);
});

test('qualified full location is consistent at discovery, selection and handoff (4874)',()=>{
 const cases=[
  ['Sierra Madre, Los Angeles County, California','Sierra Madre, Los Angeles County, CA','Sierra Madre, Other County, California'],
  ['Downtown Los Angeles, California','Downtown Los Angeles, CA','Downtown Los Angeles, Nevada'],
  ['Monrovia, Los Angeles County, California','Monrovia, Los Angeles County, CA','Monrovia, Los Angeles County, New York'],
  ['Woodstock, Illinois','Woodstock, IL','Woodstock, New York'],
 ];
 for(const [location,alias,wrong] of cases){
   const video={...fields,Production_Content_Type:'Vertical Short Video',Primary_Location:location,Production_Carousel_Slide_Count_Min:2,Production_Carousel_Slide_Count_Max:3};
   const valid=[match(1,{Location:location}),match(2,{Location:alias+' , USA'})];
   const bad=[match(3,{Location:wrong}),match(4,{Location:location,Rights_Status:'Unknown'}),match(5,{Location:location,Content_Profile:[id(70)]}),
     match(6,{Location:location,'Google Drive File ID':'drive1'}),match(7,{Location:location,Asset_Status:'Retired'}),match(8,{Location:location},{confidence:'medium'})];
   const rows=[...bad,...valid],reject=()=>null;
   assert.equal(automaticPhotoDiscoveryCount(video,rows,profile,reject),2,location);
   const selected=existingLibraryNarratedSelection(video,rows,profile,{rejectReason:reject});
   assert.deepEqual(selected,[id(1),id(2)],location);
   const committed={...video,Studio_Candidate_Manual_Selection:true,Studio_Candidate_Auto_Assigned_Ids:selected,Studio_Photo_Wait_Status:'Not Needed'};
   for(const photo of valid)assert.equal(automaticNarratedAsset(committed,photo.record,profile,reject)?.id,photo.id,location);
   for(const photo of [bad[0],bad[1],bad[2],bad[4]])assert.equal(automaticNarratedAsset({...committed,Studio_Candidate_Auto_Assigned_Ids:[photo.id]},photo.record,profile,reject),null,location);
 }
});
