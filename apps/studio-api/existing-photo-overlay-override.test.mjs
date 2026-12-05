import test from "node:test";
import assert from "node:assert/strict";
import { ownerMayOverride, overlayOnlyHold, validateOwnerOverrideInput, executeOwnerPhotoOverride, sha256Hex, ownerOverrideReceiptCurrent, protectedPhotoRunnerFetch } from "./existing-photo-overlay-override.mjs";
const id="recGenevaPhoto03", profile="recChicago12345", drive="sourceOriginal03", prepared="preparedPhoto03";
const owner={authenticated:true,authorized:true,role:"Owner",permissions:{tenant_admin:true,production_configure:true},user:{record_id:"recOwner123"}};
const bytes=new TextEncoder().encode("original photo fixture").buffer;
const row=()=>({airtable_record_id:id,asset_name:"Geneva 03.webp",active:true,do_not_use:true,asset_status:"Available",media_class:"Image",asset_role:"Raw Photo",mime_type:"image/webp",google_drive_file_id:drive,file_size_bytes:bytes.byteLength,updated_at:"2026-12-02T12:00:00.000Z",metadata:{content_profile_airtable_id:profile,drive_access_status:"Private",rights_status:"Owned",intake_batch_id:"2026-11-29-22-AssetIntake",classification_status:"Needs Classification",raw_source_eligibility:"Ineligible",exclusion_reasons:["Watermarked/Branded"],potential_match_notes:"QA-ASSET-THIRD-PARTY-OVERLAY: BLOCKED [watermark]; evidence"}});

test("only authenticated owner and exact overlay-only profile are allowed",()=>{
  assert.equal(ownerMayOverride(owner),true);
  assert.equal(ownerMayOverride({...owner,role:"Admin"}),false);
  assert.equal(ownerMayOverride({...owner,authenticated:false}),false);
  assert.equal(overlayOnlyHold(row(),profile),true);
  assert.equal(overlayOnlyHold(row(),"recOther123"),false);
  for(const extra of ["Rights/Permission","Duplicate","Wrong Subject"]){
    const r=row();r.metadata.exclusion_reasons.push(extra);assert.equal(overlayOnlyHold(r,profile),false);
  }
  const r=row();r.metadata.rights_status="Unknown";assert.equal(overlayOnlyHold(r,profile),false);
  const held=row();held.metadata.potential_match_notes="Manual hold";assert.equal(overlayOnlyHold(held,profile),false);
  const privateReview=row();privateReview.metadata.exclusion_reasons=["Other"];privateReview.metadata.potential_match_notes="QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW [none]; evidence";
  assert.equal(overlayOnlyHold(privateReview,profile),true);
  const inactive=row();inactive.active=false;assert.equal(overlayOnlyHold(inactive,profile),false);
});
test("review, explicit rights, and reason required",()=>{
  assert.throws(()=>validateOwnerOverrideInput({confirmed:true,rights_confirmed:false,reason:"test reason",source_sha256:"a".repeat(64),expected_revision:"rev"}));
  assert.throws(()=>validateOwnerOverrideInput({confirmed:true,rights_confirmed:true,reason:"short",source_sha256:"a".repeat(64),expected_revision:"rev"}));
});
async function fixture({mismatch=false,prepareError=false,lostAfterPrepare=false}={}){
  let current=row(),uploads=0,patches=0;
  const sha=await sha256Hex(bytes);
  const input={confirmed:true,rights_confirmed:true,reason:"Owner reviewed rights",source_sha256:mismatch?"a".repeat(64):sha,expected_revision:current.updated_at};
  const deps={rest:async(_env,path,options)=>{
    if(!options)return [structuredClone(current)];
    assert.equal(options.method,"PATCH");
    assert.ok(path.includes("updated_at=eq."+encodeURIComponent(current.updated_at)));
    current={...current,...options.body};patches++;return [structuredClone(current)];
  },review:async()=>({source_drive_id:drive,file_size_bytes:bytes.byteLength,mime_type:"image/webp",sha256:sha}),prepare:async opts=>{
    uploads++;assert.equal(current.do_not_use,true);assert.equal(current.metadata.existing_overlay_override.state,"preparing");
    assert.equal(opts.source_drive_id,drive);assert.equal(opts.expected_sha256,sha);assert.equal(opts.asset_id,id);assert.equal(opts.profile_id,profile);
    if(prepareError)throw new Error("lost response");
    current={...current,updated_at:"2026-12-02T12:01:00.000Z",metadata:{...current.metadata,existing_overlay_override:{...current.metadata.existing_overlay_override,state:"prepared",prepared_drive_id:prepared,prepared_sha256:"b".repeat(64),prepared_mime:"image/webp",prepared_bytes:bytes.byteLength,watermarked:true}}};
    if(lostAfterPrepare)throw new Error("response lost after durable receipt");
    return {source_drive_id:drive,source_sha256:sha,google_drive_file_id:prepared,mime_type:"image/webp",file_size_bytes:bytes.byteLength,watermarked:true,provenance_screen:{operator_override:true,decision:"clean"}};
  }};
  const run=(custom=input)=>executeOwnerPhotoOverride({}, {assetId:id,profileId:profile,profileName:"ChicagoShining",authorization:owner,input:custom},deps);
  return {run,get:()=>({current,uploads,patches})};
}
test("exact reviewed bytes, one claim, normal preparation and same record readback",async()=>{
  const f=await fixture();const result=await f.run();assert.equal(result.ok,true);
  const {current,uploads,patches}=f.get();assert.equal(uploads,1);assert.equal(patches,2);
  assert.equal(current.airtable_record_id,id);assert.equal(current.google_drive_file_id,prepared);
  assert.equal(current.do_not_use,false);assert.equal(current.metadata.classification_status,"Needs Classification");
  assert.equal(current.metadata.rights_status,"Owned");assert.equal(current.metadata.existing_overlay_override.source_drive_id,drive);
  assert.deepEqual(current.metadata.existing_overlay_override.original_exclusions,["Watermarked/Branded"]);
  await assert.rejects(f.run(),/changed/);assert.equal(f.get().uploads,1);
});
test("changed source or unconfirmed preparation cannot release or duplicate upload",async()=>{
  const changed=await fixture({mismatch:true});await assert.rejects(changed.run(),/changed/);assert.equal(changed.get().patches,0);
  const lost=await fixture({prepareError:true});await assert.rejects(lost.run(),/unconfirmed/);
  assert.equal(lost.get().current.do_not_use,true);assert.equal(lost.get().current.metadata.existing_overlay_override.state,"preparing");
  await assert.rejects(lost.run(),/changed/);assert.equal(lost.get().uploads,1);
});

test("durably prepared result can be finished without another Drive upload",async()=>{
  const f=await fixture({lostAfterPrepare:true});await assert.rejects(f.run(),/unconfirmed/);
  assert.equal(f.get().current.metadata.existing_overlay_override.state,"prepared");
  const done=await f.run({resume_prepared:true});assert.equal(done.ok,true);assert.equal(f.get().uploads,1);
  assert.equal(f.get().current.do_not_use,false);
});
test("completed receipt must match exact source and size",()=>{
  const r={id,fields:{"Google Drive File ID":prepared,Content_Profile:[profile],File_Size_Bytes:1024,
    Potential_Match_Notes:"QA-ASSET-THIRD-PARTY-OVERLAY: OPERATOR_OVERRIDE; prepared_drive_id="+prepared+"; evidence",
    Existing_Overlay_Override:{state:"completed",asset_id:id,profile_id:profile,rights_confirmed:true,prepared_drive_id:prepared,prepared_bytes:1024,prepared_sha256:"b".repeat(64)}}};
  assert.equal(ownerOverrideReceiptCurrent(r),true);r.fields.File_Size_Bytes=1025;assert.equal(ownerOverrideReceiptCurrent(r),false);
});


test("Geneva 01 legacy dated classified private QA review is overrideable without inventing a batch",()=>{
  const legacy=row();
  Object.assign(legacy.metadata,{intake_batch_id:null,intake_date:"2026-11-30T04:40:34.970Z",
    classification_status:"Classified",exclusion_reasons:["Other"],
    potential_match_notes:"QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW [none]; Visual screening unavailable or inconclusive; frames_checked=0"});
  assert.equal(overlayOnlyHold(legacy,profile),true);
  for(const change of [{intake_date:null},{intake_batch_id:"unrelated-batch"},
    {classification_status:"Needs Classification"},{exclusion_reasons:["Other","Rights/Permission"]},
    {potential_match_notes:"QA-ASSET-THIRD-PARTY-OVERLAY: BLOCKED [watermark]; evidence",exclusion_reasons:["Watermarked/Branded"]}]){
    assert.equal(overlayOnlyHold({...legacy,metadata:{...legacy.metadata,...change}},profile),false);
  }
});

test("protected preview transport returns bytes and refuses redirects without forwarding secrets",async()=>{
  const url="https://runner.example/jobs/studio-existing-photo-review/example";
  let calls=0;
  const request=async(_url,init)=>{
    calls++;assert.equal(_url,url);assert.equal(init.redirect,"manual");assert.equal(init.headers["X-Pipeline-Secret"],"fixture");
    assert.ok(init.signal instanceof AbortSignal);
    return new Response(bytes,{headers:{"Content-Type":"image/webp"}});
  };
  const output=await protectedPhotoRunnerFetch(url,{headers:{"X-Pipeline-Secret":"fixture"}},1000,r=>r.arrayBuffer(),request);
  assert.deepEqual(new Uint8Array(output),new Uint8Array(bytes));assert.equal(calls,1);
  await assert.rejects(protectedPhotoRunnerFetch(url,{},1000,()=>assert.fail("redirect must not be consumed"),async()=>new Response(null,{status:302,headers:{Location:"https://elsewhere.example"}})),/redirect refused/);
  await assert.rejects(protectedPhotoRunnerFetch(url,{},1000,()=>assert.fail(),async()=>{throw new TypeError("fixture network error");}),/transport failed/);
  await assert.rejects(protectedPhotoRunnerFetch(url,{},1000,async()=>{throw new Error("fixture body error");},async()=>new Response(bytes)),/response read failed/);
});
