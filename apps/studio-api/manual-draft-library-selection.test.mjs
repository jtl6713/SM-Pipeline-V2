import test from "node:test";
import assert from "node:assert/strict";
import { manualDraftSelectionInput, assertManualDraftOwner, exactManualDraftManifest, manualDraftMediaIds } from "./manual-draft-library-selection.mjs";

const scope = {ideaId:"recIdea", profileId:"recProfile", selected:["recMontrose"], expected:["recTrail"]};
const idea = {id:"recIdea",fields:{Content_Profile:["recProfile"], "Production Requests":["recDraft"], Studio_Production_Mode:"manual", Studio_Production_Source:"idea", Candidate_Status:"On Hold", Studio_Hold_At:"2026-12-31"}};
const draft={id:"recDraft",fields:{Idea_Candidate:["recIdea"],Request_Status:"Draft",Active:true}};
const old={id:"oldMaster",media_asset_record_id:"recTrail",google_drive_file_id:"driveTrail",source:"idea_photo_wait",order:1};
const replacement={id:"newMaster",media_asset_record_id:"recMontrose",google_drive_file_id:"driveMontrose",source:"library",order:2};

test("held manual Draft can curate exact checked photos; the lifecycle hold is not a release",()=>{
  assert.deepEqual(assertManualDraftOwner(idea,draft,[old],scope),["recTrail"]);
  const before=structuredClone(idea);
  const checked=exactManualDraftManifest([old],[replacement],scope.selected);
  assert.deepEqual(manualDraftMediaIds(checked),["recMontrose"]);
  assert.equal(checked[0].order,1);
  assert.deepEqual(idea,before);
  assert.equal(old.google_drive_file_id,"driveTrail");
});

test("selection applies both additions and removals; retained master identity and metadata survive",()=>{
  const keep={id:"keep",media_asset_record_id:"recKeep",google_drive_file_id:"drive",focal_point:"left",order:3};
  const selected=["recKeep","recMontrose"];
  assert.deepEqual(exactManualDraftManifest([old,keep],[replacement],selected),
    [{...keep,order:1},{...replacement,order:2}]);
  assert.deepEqual(exactManualDraftManifest([old],[],[]),[]);
  assert.throws(()=>exactManualDraftManifest([old],[],["recMontrose"]),/not all checked images/i);
});

test("scope rejects stale and ambiguous ownership and started production",()=>{
  for(const fields of [{Studio_Production_Mode:"automatic"},{Content_Profile:["recOther"]},{"Production Requests":["recDraft","recOther"]},{Promoted_Content_Record_ID:"recContent"},{Studio_Selected_VO_Pending:{status:"queued"}}])
    assert.throws(()=>assertManualDraftOwner({...idea,fields:{...idea.fields,...fields}},draft,[old],scope),/no longer editable/);
  for(const fields of [{Request_Status:"Ready"},{Submitted_At:"now"},{Promoted_Content_Item:["recContent"]},{Active:false}])
    assert.throws(()=>assertManualDraftOwner(idea,{...draft,fields:{...draft.fields,...fields}},[old],scope),/no longer editable/);
  assert.throws(()=>assertManualDraftOwner(idea,draft,[{...old,media_asset_record_id:"recOther"}],scope),/changed/);
  assert.throws(()=>assertManualDraftOwner(idea,draft,[{...old,r2_key:"pending"}],scope),/non-library/);
  // Retry after a partial projection failure reconciles the same exact selection.
  assert.deepEqual(assertManualDraftOwner(idea,draft,[replacement],scope),scope.selected);
});

test("bounded strict IDs, including an explicit empty selection",()=>{
  const manual_idea_selection={idea_id:"recIdea",profile_id:"recProfile",expected_media_ids:["recTrail"]};
  assert.deepEqual(manualDraftSelectionInput({manual_idea_selection,media_asset_ids:[]}).selected,[]);
  for(const ids of [["recA","recA"],["bogus"],Array.from({length:51},(_,i)=>"rec"+i)])
    assert.throws(()=>manualDraftSelectionInput({manual_idea_selection,media_asset_ids:ids}),/50 distinct/);
});

test("3080 held Automatic Production accepts only an exact current ordinary photo Draft",()=>{
  const held={...idea,fields:{...idea.fields,Studio_Production_Mode:"automatic",Studio_Hold_At:"2027-01-01T02:44:24.193Z"}};
  const parent={...draft,fields:{...draft.fields,Production_Notes:"origin=autonomous"}};
  const master={...old,media_kind:"photo",mime_type:"image/jpeg"};
  const s={...scope,expectedHoldAt:held.fields.Studio_Hold_At};
  assert.deepEqual(assertManualDraftOwner(held,parent,[master],s),scope.expected);
  for(const fields of [{Candidate_Status:"Generated"},{Studio_Hold_At:null},{Studio_Hold_At:"another hold"},{Studio_Production_Source:"script_a_short"}])
    assert.throws(()=>assertManualDraftOwner({...held,fields:{...held.fields,...fields}},parent,[master],s),/no longer editable/);
  assert.throws(()=>assertManualDraftOwner(held,parent,[master],scope),/no longer editable/);
  assert.throws(()=>assertManualDraftOwner(held,{...parent,fields:{...parent.fields,Production_Notes:"origin=other"}},[master],s),/no longer editable/);
  assert.throws(()=>assertManualDraftOwner(held,parent,[{...master,media_kind:"video",mime_type:"video/mp4"}],s),/non-library/);
  assert.throws(()=>assertManualDraftOwner(held,parent,[{...master,media_asset_record_id:"recStale"}],s),/changed/);
  assert.equal(manualDraftSelectionInput({manual_idea_selection:{idea_id:"recIdea",profile_id:"recProfile",expected_media_ids:["recTrail"]},media_asset_ids:["recMontrose"],expected_hold_at:s.expectedHoldAt}).expectedHoldAt,s.expectedHoldAt);
});

import fs from "node:fs";
import vm from "node:vm";
import { withHeldIdeaDraftMediaLease, acquireOutputApprovalLock, OUTPUT_APPROVAL_LOCK_MS } from "./output-approval-lease.mjs";
const QUEUE=fs.readFileSync(new URL("./ready-production-queue.mjs",import.meta.url),"utf8");
const queueStart=QUEUE.indexOf("function assertBucket("), queueEnd=QUEUE.indexOf("function validSelectedPhotoIdentity",queueStart);
const parkStart=QUEUE.indexOf("export function heldDraftAdmissionCanPark"),parkEnd=QUEUE.indexOf("/**",parkStart);
const queueContext=vm.createContext({Headers,Date,READY_PRODUCTION_SCHEMA:"studio.ready-production.1",READY_PRODUCTION_PREFIX:"studio/state/ready-production/v1",ID:/^rec[A-Za-z0-9]+$/});
vm.runInContext((QUEUE.slice(queueStart,queueEnd)+QUEUE.slice(parkStart,parkEnd)).replaceAll("export ",""),queueContext);
const {heldDraftAdmissionCanPark,parkHeldDraftAdmission,readyProductionRead:realReadyRead}=queueContext;
class MediaLockR2 {
  constructor(){this.objects=new Map();this.version=0;}
  async list(){return {objects:[]};}
  async get(key){const old=this.objects.get(key);return old?{etag:old.etag,text:async()=>old.raw}:null;}
  async put(key,raw,{onlyIf}={}){const old=this.objects.get(key);if(onlyIf instanceof Headers && onlyIf.get("If-None-Match")==="*" && old)return null;if(onlyIf?.etagMatches && old?.etag!==onlyIf.etagMatches)return null;const etag=String(++this.version);this.objects.set(key,{etag,raw});return {etag};}
}
import { sameManualMediaIds, heldAutomaticIdea, automaticDraftPhoto, heldAutomaticSelectionReceipt, heldOperatorSelection, commitHeldDraftIdeaSelection } from "./manual-draft-library-selection.mjs";
import { photoReadyUnmaterializedPlanRows } from "./photo-ready-auto-route.mjs";
const API_WORKER=fs.readFileSync(new URL("./worker.js",import.meta.url),"utf8");
const HANDLERS=fs.readFileSync(new URL("./worker-functions-01.mjs",import.meta.url),"utf8");
test("Ideas-only held media route has exact permission/method fences; ordinary editor boundary stays intact",()=>{
  assert.match(API_WORKER,/const heldIdeaDraftMatch = .*held-draft-media/);
  assert.match(API_WORKER,/if \(heldIdeaDraftMatch\) \{[\s\S]*?requirePermission\(authorization,"ideas_edit"\);[\s\S]*?requirePermission\(authorization,"production_configure"\);[\s\S]*?if \(request.method === "POST"\) assertWriteRequest/);
  assert.match(API_WORKER,/if\(editorRoute\) \{[\s\S]*?verifyEditorHttpAccess/);
  assert.match(API_WORKER,/if \(isItem4LibraryAssetsRoute\) \{[\s\S]*?return await attachItem4LibraryAssets\(request, env, url, authorization\)/);
  assert.match(API_WORKER,/if \(heldIdeaDraftMatch\) \{[\s\S]*?return await attachItem4LibraryAssets\(request,env,url,authorization,/);
  assert.match(API_WORKER,/if \(isIdeaRestoreRoute\) \{[\s\S]*?return await restoreIdea\(/);
  assert.match(HANDLERS,/operatorSelectionMarker\(record.fields\) && \(!curated \|\| curated.hold_at!==f\(record,"Studio_Hold_At"\)\)/);
  assert.match(HANDLERS,/await withHeldIdeaDraftMediaLease\(env.STUDIO_MEDIA, recordId, restore\)[\s\S]*?if\(armedAfterRelease\)emitIdeaAdmissionEvent\(env,"arming",armedAfterRelease\)/);
  assert.match(HANDLERS,/withHeldIdeaDraftMediaLease\(env.STUDIO_MEDIA, scope.ideaId, saveSelection\)/);
});
test("3080 actual handler reads and saves the held Draft without opening editor or promoting; rejects stale hold",async()=>{
  const ideaId="recXTbq1dftD2CsV3",requestId="recJuHhUBRNeOxz17",profileId="recProfile0000001",hold="2027-01-01T02:44:24.193Z";
  const masterIds=["receqgehflfYbUtUx","reccDXduIssLEEWRB"];
  const masters=masterIds.map((id,i)=>({media_asset_record_id:id,google_drive_file_id:"drive"+i,source:"idea_photo_wait",media_kind:"photo",mime_type:"image/jpeg",order:i+1}));
  let i={id:ideaId,revision:"revision0",fields:{Content_Profile:[profileId],"Production Requests":[requestId],Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Candidate_Status:"On Hold",Studio_Hold_At:hold,Studio_Matched_Media_Assets:masterIds,Studio_Photo_Wait_Status:"Waiting",Production_Carousel_Slide_Count_Min:5}};
  let r={id:requestId,fields:{Idea_Candidate:[ideaId],Request_Status:"Draft",Active:true,Production_Notes:"origin=autonomous",Studio_Master_Assets_JSON:JSON.stringify(masters)}};
  let writes=0,claims=0, materialized=false, job=null, mediaReads=0;
  const bucket=new MediaLockR2();
  const wanted=["recfOuA3AOoUILBkq","recRXbPurW6Ik30y2","recaB6ykjWhlNFGLE","recIr9sz6VT1u2GMs","recGo0LfsH259DCDe","reccJpVZ4jttIend0"];
  const catalog=new Map(wanted.map((id,n)=>[id,{id,fields:{Content_Profile:[profileId],Rights_Status:"Owned","Asset Name":"Homewood Illinois "+[2,3,5,7,8,9][n],MIME_Type:"image/jpeg",File_Extension:"jpg",driveId:"driveHomewood"+n}}]));
  const map=record=>({id:record.id,library_asset_ids:record.fields.Studio_Matched_Media_Assets,production_mode:record.fields.Studio_Production_Mode,studio_hold_at:record.fields.Studio_Hold_At});
  const canonicalRow=()=>({airtable_record_id:ideaId,content_profile_id:"canonical-profile",updated_at:i.revision,status:i.fields.Candidate_Status,production_mode:i.fields.Studio_Production_Mode,production_source:i.fields.Studio_Production_Source,payload:structuredClone(i.fields)});
  const shape=row=>({id:row.airtable_record_id,revision:row.updated_at,fields:row.payload});
  const context=vm.createContext({URL, crypto, HttpError:class extends Error{constructor(status,message){super(message);this.status=status;}},
    f:(row,key)=>row.fields[key],arrayOrEmpty:x=>Array.isArray(x)?x:[],
    loadAuthorizedProductionRequest:async(_env,id)=>{assert.equal(id,requestId);return structuredClone(r);},
    loadAuthorizedIdea:async(_env,id)=>{assert.equal(id,ideaId);return structuredClone(i);},
    assertEditableProductionRequest:()=>{},studioWriteSource:()=>"supabase",studioPhase6WriteSource:()=>"supabase",requirePermission:()=>{},
    manualDraftSelectionInput,assertManualDraftOwner,exactManualDraftManifest,manualDraftMediaIds,sameManualMediaIds,heldAutomaticIdea,automaticDraftPhoto,heldAutomaticSelectionReceipt,heldOperatorSelection,photoReadyUnmaterializedPlanRows,
    item4AssetManifest:row=>JSON.parse(row.fields.Studio_Master_Assets_JSON),parseStudioProductionJob:()=>({}),selectedVoIntentOwnsSelection:()=>false,studioIsVibeCut:()=>false,studioIsAzFinishedVideo:()=>false,
    modeTransitionJobIdle:x=>!x||x.status==="blocked"&&!x.owner,readyProductionRead:async()=>job,
    heldDraftAdmissionCanPark,parkHeldDraftAdmission:async(b,s,id)=>{assert.equal(b,bucket);const parked=await parkHeldDraftAdmission(b,s,id);job=await realReadyRead(b,id.ideaId);return parked;},outputRowsForProductionRequest:async()=>materialized?[{id:"recOutput",fields:{Platform_Output_Exists:true}}]:[],
    respond:(_req,_env,body)=>body,item4IsClipInputKind:()=>false,item4ParseEzOrigin:()=>({}),item4HasVideoMasters:()=>false,
    commitHeldDraftIdeaSelection,airtableShapedIdeaFromSupabase:shape,supabaseRest:async(_env,path,opts)=>{assert.match(path,new RegExp("airtable_record_id=eq."+ideaId));if(!opts)return [canonicalRow()];assert.equal(opts.method,"PATCH");assert.ok(path.includes("updated_at=eq."+encodeURIComponent(i.revision)));assert.ok(path.includes("status=eq.On%20Hold&production_mode=eq.automatic&production_source=eq.idea"));assert.deepEqual(Object.keys(opts.body).sort(),["payload","updated_at"]);writes++;i={id:ideaId,revision:opts.body.updated_at,fields:structuredClone(opts.body.payload)};return [canonicalRow()];},
    withHeldIdeaDraftMediaLease:async(b,id,work)=>{assert.equal(id,ideaId);assert.equal(b,bucket);claims++;return withHeldIdeaDraftMediaLease(b,id,work);},
    ITEM4_MEDIA_ASSET_TABLE:"media",firstLinkedRecordId:x=>x?.[0],ideaLibraryRejectReason:(_media,{allowLowQuality})=>allowLowQuality?"":"Low Quality",
    ensureChicagoWatermarkedLibraryAsset:async(_env,media)=>media,googleDriveFileId:media=>media.fields.driveId,ideaLibraryIsEligibleVideo:()=>false,item4FileExtension:()=> "jpg",ideaLibraryFileBytes:()=>1234,studioAssetSourceDriveId:()=>null,
    withProductionPhotoWaitManual:notes=>notes+"\nez-photo-wait=off",
    item4UpdateRequestState:async(_env,id,fields)=>{assert.equal(id,requestId);writes++;r={...r,fields:{...r.fields,...fields}};return r;},
    mergeIdeaProductionNotes:()=>"",airtableFetch:async(_env,table,id,opts)=>{if(table==="media"){mediaReads++;assert.ok(catalog.has(id));return catalog.get(id);}assert.fail("Held operator marker must never be sent through the generic writer");},
    enrichIdeaAssignedMediaKinds:async(_env,rows)=>rows,mapIdea:map,mapProductionRequest:row=>({id:row.id,status:row.fields.Request_Status,studio_master_assets:JSON.parse(row.fields.Studio_Master_Assets_JSON)})
  });
  const start=HANDLERS.indexOf("export async function attachItem4LibraryAssets(");
  const end=HANDLERS.indexOf("/*__STUDIO_WORKER_END:attachItem4LibraryAssets__*/",start);
  vm.runInContext(HANDLERS.slice(start,end).replace("export async function","async function"),context);
  const base="https://studio.test/api/ideas/"+ideaId+"/held-draft-media/"+requestId;
  const read=(stamp=hold)=>context.attachItem4LibraryAssets({method:"GET"},{STUDIO_MEDIA:bucket},new URL(base+"?"+new URLSearchParams({profile_id:profileId,expected_hold_at:stamp})),{}, {ideaId,requestId});
  const snapshot=await read();
  assert.deepEqual(Array.from(snapshot.assets,a=>a.media_asset_record_id),masterIds);
  assert.equal(snapshot.record.status,"Draft"); assert.equal(writes,0); assert.equal(claims,0);
  await assert.rejects(read("wrong hold"),/no longer editable/);
  materialized=true; await assert.rejects(read(),/materialized/);materialized=false;
  job={status:"running"};await assert.rejects(read(),/admission is active/);job=null;
  const body={media_asset_ids:[masterIds[0]],allow_low_quality:true,expected_hold_at:hold,
    manual_idea_selection:{idea_id:ideaId,profile_id:profileId,expected_media_ids:masterIds}};
  const result=await context.attachItem4LibraryAssets({method:"POST",json:async()=>body},{STUDIO_MEDIA:bucket},new URL(base),{},{ideaId,requestId});
  assert.equal(result.manual_draft_media_saved,true);
  assert.deepEqual(Array.from(result.assets,a=>a.media_asset_record_id),[masterIds[0]]);
  assert.equal(i.fields.Studio_Production_Mode,"automatic");assert.equal(i.fields.Candidate_Status,"On Hold");assert.equal(i.fields.Studio_Hold_At,hold);
  assert.equal(i.fields.Studio_Photo_Wait_Status,"Waiting");assert.equal(i.fields.Studio_Candidate_Manual_Selection,true);
  assert.equal(r.fields.Request_Status,"Draft");assert.equal(writes,2);assert.equal(claims,1);
  const full={...body,media_asset_ids:wanted,manual_idea_selection:{...body.manual_idea_selection,expected_media_ids:[masterIds[0]]}};
  const saved=await context.attachItem4LibraryAssets({method:"POST",json:async()=>full},{STUDIO_MEDIA:bucket},new URL(base),{},{ideaId,requestId});
  assert.equal(saved.manual_draft_media_saved,true);
  assert.deepEqual(Array.from(saved.assets,a=>a.media_asset_record_id),wanted);
  assert.deepEqual(Array.from(saved.assets,a=>a.name),[2,3,5,7,8,9].map(n=>"Homewood Illinois "+n));
  assert.deepEqual(Array.from(saved.assets,a=>a.order),[1,2,3,4,5,6]);
  assert.deepEqual(Array.from(i.fields.Studio_Matched_Media_Assets),wanted);
  assert.equal(r.fields.Studio_Master_Asset_Count,6);assert.equal(r.fields.Request_Status,"Draft");
  assert.equal(i.fields.Studio_Production_Mode,"automatic");assert.equal(i.fields.Candidate_Status,"On Hold");assert.equal(i.fields.Studio_Hold_At,hold);
  assert.equal(i.fields.Studio_Photo_Wait_Status,"Ready");assert.equal(i.fields.Studio_Idea_Arming_Receipt,null);
  assert.equal(mediaReads,6);assert.equal(writes,4);assert.equal(claims,2);
  // Reconcile a genuine partial save: both projections already contain the six
  // selected photos, but the protected marker was omitted by the generic writer.
  delete i.fields.Studio_Candidate_Manual_Selection;
  job={schema:"studio.ready-production.1",idea_id:ideaId,profile_id:profileId,production_request_id:requestId,status:"retry_wait",stage:"retry",
    owner:null,claim_id:null,lease_expires_ms:0,last_error:"Photo-ready operator selection changed or incomplete",updated_at:"2027-01-01T02:43:00Z",attempts:4,next_attempt_ms:1798776358397,
    handoff_clock:{selected_ids:masterIds}};
  await bucket.put("studio/state/ready-production/v1/jobs/"+ideaId+".json",JSON.stringify(job));
  const preflight=await read();assert.equal(preflight.assets.length,6);assert.equal((await realReadyRead(bucket,ideaId)).status,"retry_wait");
  const retried=await context.attachItem4LibraryAssets({method:"POST",json:async()=>full},{STUDIO_MEDIA:bucket},new URL(base),{},{ideaId,requestId});
  assert.equal(retried.manual_draft_media_saved,true);assert.ok(heldOperatorSelection(i.fields,JSON.parse(r.fields.Studio_Master_Assets_JSON)));
  assert.equal(mediaReads,6);assert.equal(writes,6);assert.equal(claims,3);assert.equal(i.fields.Studio_Hold_At,hold);
  assert.equal(job.status,"blocked");assert.equal(job.stage,"held_operator_media_curation");assert.equal(job.attempts,4);assert.equal(job.production_request_id,requestId);assert.deepEqual(Array.from(job.handoff_clock.selected_ids),masterIds);
});

test("held Idea save and explicit release contend on the same lightweight R2 key; expiry fences stale commits",async()=>{
  const bucket=new MediaLockR2(), id="recXTbq1dftD2CsV3";
  let time=1000,start,unblock;
  const entered=new Promise(resolve=>{start=resolve;});
  const gate=new Promise(resolve=>{unblock=resolve;});
  const first=withHeldIdeaDraftMediaLease(bucket,id,async(assertOwned)=>{start();await gate;await assertOwned();return "saved";},{owner:"save",now:()=>time});
  await entered;
  await assert.rejects(withHeldIdeaDraftMediaLease(bucket,id,async()=>assert.fail("release ran during save"),{owner:"release",now:()=>time}),e=>e.status===409&&/lifecycle release/.test(e.message));
  time+=OUTPUT_APPROVAL_LOCK_MS+1;
  const replacement=await acquireOutputApprovalLock(bucket,id,"recovered",time);
  unblock();
  await assert.rejects(first,e=>e.status===409&&/expired/.test(e.message));
  await assert.rejects(withHeldIdeaDraftMediaLease(bucket,id,async()=>assert.fail("stale owner released replacement"),{owner:"third",now:()=>time}),e=>e.status===409);
  assert.ok(replacement.key.endsWith(id+".json"));
  time+=OUTPUT_APPROVAL_LOCK_MS+1;
  assert.equal(await withHeldIdeaDraftMediaLease(bucket,id,async(assertOwned)=>{await assertOwned();return "new";},{owner:"next",now:()=>time}),"new");
  await assert.rejects(withHeldIdeaDraftMediaLease(bucket,id,async()=>{throw Object.assign(new Error("validation"),{status:403});},{owner:"bad",now:()=>time}),e=>e.status===403);
  assert.equal(await withHeldIdeaDraftMediaLease(bucket,id,async()=>true,{owner:"after",now:()=>time}),true);
});

test("exact held Draft selection CAS rejects stale revision, changed hold and a stripped protected marker",async()=>{
  const a={...idea,revision:"rev",fields:{...idea.fields,Studio_Production_Mode:"automatic",Studio_Hold_At:"hold"}};
  const req={...draft,fields:{...draft.fields,Production_Notes:"origin=autonomous"}};
  const asset={...replacement,media_kind:"photo",mime_type:"image/jpeg"};
  const s={...scope,expectedHoldAt:"hold"};
  const receipt=heldAutomaticSelectionReceipt(a.fields,req.id,s.selected,"now",true);
  const canonical={airtable_record_id:a.id,content_profile_id:"prof",updated_at:"rev",status:"On Hold",production_mode:"automatic",production_source:"idea",payload:{...a.fields,untouched:"keep"}};
  const shape=row=>({id:row.airtable_record_id,revision:row.updated_at,fields:row.payload});
  let writes=0,owned=0;
  const run=(row,patch)=>commitHeldDraftIdeaSelection({idea:a,request:req,masters:[asset],scope:s,receipt,notes:"notes",assertOwned:async()=>{owned++;}},{read:async()=>[row],patch,shape,now:()=>"next"});
  await assert.rejects(run({...canonical,updated_at:"stale"},async()=>assert.fail("stale revision wrote")),/revision or hold changed/);
  await assert.rejects(run({...canonical,status:"Generated"},async()=>assert.fail("released Idea wrote")),/revision or hold changed/);
  await assert.rejects(run(canonical,async(_row,body)=>{writes++;const payload={...body.payload};delete payload.Studio_Candidate_Manual_Selection;return [{...canonical,payload,updated_at:"next"}];}),/readback did not match/);
  const saved=await run(canonical,async(_row,body)=>{writes++;assert.deepEqual(Object.keys(body).sort(),["payload","updated_at"]);assert.equal(body.payload.untouched,"keep");return [{...canonical,...body}];});
  assert.ok(heldOperatorSelection(saved.fields,[asset]));assert.equal(saved.fields.Studio_Hold_At,"hold");assert.equal(writes,2);assert.equal(owned,2);
});

test("only an exact unowned pre-hold operator-selection retry can be safely parked",async()=>{
  const identity={ideaId:"recXTbq1dftD2CsV3",profileId:"recT2rbKX3MF7cVFU",requestId:"recJuHhUBRNeOxz17",holdAt:"2027-01-01T03:39:48.283Z"};
  const snapshot={schema:"studio.ready-production.1",idea_id:identity.ideaId,profile_id:identity.profileId,production_request_id:identity.requestId,
    status:"retry_wait",stage:"retry",last_error:"Photo-ready operator selection changed or incomplete",owner:null,claim_id:null,lease_expires_ms:0,
    updated_at:"2027-01-01T03:35:58.397Z",next_attempt_ms:1798776358397,attempts:4,handoff_clock:{source:"photo_wait_ready"}};
  assert.equal(heldDraftAdmissionCanPark(snapshot,identity),true);
  for(const fields of [{owner:"worker"},{claim_id:"claim"},{lease_expires_ms:1},{status:"running"},{production_request_id:"recOther"},{last_error:"network"},{selected_photo_revision:"revision"},{handoff_entry:{}},{output_count:1},{updated_at:"2027-01-01T03:40:00Z"}])
    assert.equal(heldDraftAdmissionCanPark({...snapshot,...fields},identity),false);
  const bucket=new MediaLockR2(),key="studio/state/ready-production/v1/jobs/"+identity.ideaId+".json";
  await bucket.put(key,JSON.stringify({...snapshot,owner:"new-owner",status:"running"}));
  assert.equal(await parkHeldDraftAdmission(bucket,snapshot,identity),false);
  assert.equal((await realReadyRead(bucket,identity.ideaId)).owner,"new-owner");
  await bucket.put(key,JSON.stringify(snapshot));
  assert.equal(await parkHeldDraftAdmission(bucket,snapshot,identity),true);
  const result=await realReadyRead(bucket,identity.ideaId);
  assert.equal(result.status,"blocked");assert.equal(result.attempts,4);assert.equal(result.last_error,snapshot.last_error);
  assert.deepEqual(structuredClone(result.handoff_clock),snapshot.handoff_clock);
  assert.equal(result.held_media_curation.prior_next_attempt_ms,snapshot.next_attempt_ms);
});
