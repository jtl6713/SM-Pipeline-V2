import test from "node:test";
import assert from "node:assert/strict";
import {candidateMediaEligible,candidateRequiresNewMedia,candidateAssetIsNew,candidateMediaPatch,candidateMediaIds,validateCandidateSelection,candidateWatchState,candidateUploadEligible,commitCandidateMedia,setCandidateMediaWatch,scanCandidateMediaWatches,shouldRunCandidateMediaWatchCron} from "./idea-candidate-media.mjs";
for(const profile of ["recChicago","recLA","recMiami","recNewYork"]) {
  for(const mode of ["manual","automatic"]) test(profile+" "+mode+" held candidate media is independent of lifecycle",()=>{
    const fields={Candidate_Status:"On Hold",Studio_Production_Source:"idea",Studio_Production_Mode:mode,Content_Profile:[profile],Studio_Photo_Wait_Status:"Not Needed",Production_Config_Notes:"owner brief"};
    assert.equal(candidateMediaEligible(fields),true);
    const patch=candidateMediaPatch(fields,["recPhoto"]);
    assert.deepEqual(Object.keys(patch),["Production_Config_Notes"]);
    assert.deepEqual(candidateMediaIds({...fields,...patch}),["recPhoto"]);
    assert.equal(fields.Candidate_Status,"On Hold");
    assert.equal(fields.Studio_Production_Mode,mode);
    const upload=candidateMediaPatch({...fields,...patch},["recPhoto","recNew"],{uploaded:true});
    assert.deepEqual(candidateMediaIds({...fields,...upload}),["recPhoto","recNew"]);
  });
}
test("promoted, rejected and dedicated flows are locked",()=>{
  for(const fields of [{Candidate_Status:"Rejected"},{Candidate_Status:"Approved"},{Candidate_Status:"Generated",Studio_Production_Source:"script_a_short"},{Candidate_Status:"Generated",Promoted_Content_Record_ID:"recContent"}]) assert.equal(candidateMediaEligible(fields),false);
});
test("acquisition brief rejects old or unknown intake; newly linked upload stays eligible",()=>{
  const fields={Candidate_Title:"Shining Beyond Downtown",Candidate_Status:"On Hold",Create_Date:"2026-11-27T12:00:00Z"};
  assert.equal(candidateRequiresNewMedia(fields),true);
  assert.equal(candidateAssetIsNew(fields,{id:"recOld",fields:{Intake_Date:"2026-11-26T12:00:00Z"}}),false);
  assert.equal(candidateAssetIsNew(fields,{id:"recUnknown",fields:{}}),false);
  assert.equal(candidateAssetIsNew({...fields,Studio_Candidate_Upload_Ids:["recNew"]},{id:"recNew",fields:{}}),false);
  assert.equal(candidateAssetIsNew(fields,{id:"recNew",fields:{Intake_Date:"2026-11-28T12:00:00Z"}}),true);
});
test("selection validation and existing photo-workflow ownership",()=>{
  assert.deepEqual(validateCandidateSelection(["recOne","recOne"]),["recOne"]);
  assert.throws(()=>validateCandidateSelection(["bad"]));
  assert.throws(()=>candidateMediaPatch({Candidate_Status:"Generated",Studio_Matched_Media_Assets:["recOwned"]},[]));
  assert.deepEqual(candidateWatchState({}),{enabled:false});
});

const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"mock-only",STUDIO_PRODUCTION_MODE_CAPTURE:"true"};
for(const [n,profile] of ["Chicago","LA","Miami","NewYork"].map((name,i)=>[name,"rec"+String(i+1).padStart(14,"0")])) {
  for(const [status,mode] of [["On Hold","manual"],["Generated","automatic"]]) test(n+" "+mode+" canonical save, reload, CAS, watch and isolation",async()=>{
    const ideaId="rec"+"a".repeat(14), uuid="profile-"+n, assetId="rec"+"b".repeat(14);
    let row={airtable_record_id:ideaId,content_profile_id:uuid,status,production_mode:mode,production_source:"idea",updated_at:"2026-11-27T12:00:00Z",created_at:"2026-11-27T00:00:00Z",payload:{Content_Profile:[profile],Candidate_Status:status,Production_Content_Type:"Carousel",Studio_Photo_Wait_Status:"Not Needed",Production_Config_Notes:"brief"}};
    let writes=0, forceConflict=false, requests=[];
    const rest=async(_env,url,options={})=>{
      assert.match(url,/^idea_candidates\?/);
      if(options.method==="PATCH"){
        assert.ok(url.includes("content_profile_id=eq."+uuid));
        assert.ok(url.includes("updated_at=eq."+encodeURIComponent(row.updated_at)));
        assert.deepEqual(Object.keys(options.body).sort(),["payload","updated_at"]);
        if(forceConflict)return [];
        writes++;
        row={...row,...options.body};return [structuredClone(row)];
      }
      if(url.includes("content_profile_id=eq.")&&!url.includes("content_profile_id=eq."+uuid))return [];
      return [structuredClone(row)];
    };
    const deps={rest,resolveProfile:async(_env,id)=>id===profile?uuid:"other-profile",openRequests:async()=>requests};
    const validateAsset=async(id,fields,p)=>{assert.equal(id,assetId);assert.equal(p,profile);assert.equal(fields.Candidate_Status,status);};
    const request={ideaId,profileId:profile,selected:[assetId],expectedIds:[],validateAsset};
    const saved=await commitCandidateMedia(env,request,deps);
    assert.deepEqual(candidateMediaIds(saved.fields),[assetId]);
    assert.equal(saved.fields.Studio_Production_Mode,mode);
    assert.equal(saved.fields.Candidate_Status,status);
    assert.equal(saved.fields.Studio_Photo_Wait_Status,"Not Needed");
    assert.equal(writes,1);
    await assert.rejects(commitCandidateMedia(env,request,deps),/assets changed/);
    await assert.rejects(commitCandidateMedia(env,{...request,profileId:"recOther",expectedIds:[assetId]},deps),/authorized profile/);
    requests=[{id:"recRequest"}];
    await assert.rejects(commitCandidateMedia(env,{...request,expectedIds:[assetId]},deps),/already has a Production request/);
    requests=[];
    forceConflict=true;
    await assert.rejects(commitCandidateMedia(env,{...request,selected:[],expectedIds:[assetId]},deps),/changed before the save/);
    forceConflict=false;
    const watched=await setCandidateMediaWatch(env,{ideaId,profileId:profile,enabled:true},deps);
    assert.equal(candidateWatchState(watched.fields).enabled,true);
    const rank=async()=>[{id:assetId,confidence:"high",record:{id:assetId,fields:{Content_Profile:[profile]}}},{id:"recOther",confidence:"high",record:{fields:{Content_Profile:["recWrong"]}}}];
    assert.equal((await scanCandidateMediaWatches(env,{rank},deps)).scanned,1);
    assert.deepEqual(row.payload.Studio_Candidate_Photo_Watch.match_ids,[assetId]);
    assert.equal(row.status,status);
    assert.equal(row.production_mode,mode);
    const stopped=await setCandidateMediaWatch(env,{ideaId,profileId:profile,enabled:false},deps);
    assert.equal(candidateWatchState(stopped.fields).enabled,false);
  });
}
test("new upload requires actual canonical intake receipt and exact profile",()=>{
  const fields={Create_Date:"2026-11-27T00:00:00Z"};
  const a={id:"recUpload",fields:{Content_Profile:["recChicago"],Media_Class:"Image","Google Drive File ID":"drive",Rights_Status:"Owned",Asset_Status:"Available",Studio_Transfer_ID:"LIB-1234",Intake_Status:"Created",Intake_Date:"2026-11-28T00:00:00Z"}};
  assert.equal(candidateUploadEligible(fields,a,"recChicago"),true);
  assert.equal(candidateUploadEligible(fields,a,"recMiami"),false);
  assert.equal(candidateUploadEligible(fields,{...a,fields:{...a.fields,Intake_Date:"2026-11-26T00:00:00Z"}},"recChicago"),false);
  assert.equal(candidateUploadEligible(fields,{...a,fields:{...a.fields,Studio_Transfer_ID:null}},"recChicago"),false);
});

test("candidate listener cron respects existing guarded assets cadence, canonical storage and safety gates",()=>{
  const base={cron:"*/5 * * * *",minute:10,guarded:true,maintenance:"assets",paused:false,source:"supabase",phase6:"supabase",configured:true,circuitOpen:false,disabled:false};
  assert.equal(shouldRunCandidateMediaWatchCron(base),true);
  for(const overrides of [{maintenance:"receipts"},{maintenance:"hourly"},{maintenance:null},{paused:true},{source:"airtable"},{phase6:"airtable"},{configured:false},{circuitOpen:true},{disabled:true},{cron:"* * * * *"},{minute:11},{minute:60},{minute:-5}]) assert.equal(shouldRunCandidateMediaWatchCron({...base,...overrides}),false,JSON.stringify(overrides));
  assert.equal(shouldRunCandidateMediaWatchCron({...base,guarded:false,maintenance:null,minute:5}),true);
  assert.equal(shouldRunCandidateMediaWatchCron({...base,guarded:false,cron:"0 6 * * *",minute:0}),false);
});

test("listener enable and scan reject dedicated/nonphoto and active Production requests; opt-out stays available",async()=>{
  const ideaId="rec"+"a".repeat(14),profileId="rec"+"b".repeat(14),uuid="profile";
  let row={airtable_record_id:ideaId,content_profile_id:uuid,status:"On Hold",production_mode:"manual",production_source:"idea",updated_at:"2026-11-29T00:00:00Z",payload:{Content_Profile:[profileId],Candidate_Status:"On Hold",Production_Content_Type:"Longform Video"}};
  let writes=0,ranks=0,requests=[],unavailable=false;
  const deps={
    resolveProfile:async()=>uuid,
    openRequests:async()=>unavailable?null:requests,
    rest:async(_env,url,options={})=>{
      if(options.method==="PATCH"){writes++;row={...row,...options.body};return [structuredClone(row)];}
      return [structuredClone(row)];
    },
  };
  const enable=()=>setCandidateMediaWatch(env,{ideaId,profileId,enabled:true},deps);
  await assert.rejects(enable(),/not available/);
  row.payload.Production_Content_Type="Carousel";
  requests=[{id:"recRequest"}];
  await assert.rejects(enable(),/already has a Production request/);
  unavailable=true;
  await assert.rejects(enable(),/Could not verify/);
  assert.equal(writes,0);
  unavailable=false;
  requests=[];
  await enable();
  assert.equal(writes,1);
  const scan=()=>scanCandidateMediaWatches(env,{rank:async()=>{ranks++;return [];}},deps);
  requests=[{id:"recRequest"}];
  assert.equal((await scan()).scanned,0);
  requests=[];
  unavailable=true;
  assert.equal((await scan()).errors,1);
  unavailable=false;
  row.payload.Production_Content_Type="Longform Video";
  assert.equal((await scan()).scanned,0);
  assert.equal(ranks,0);
  assert.equal(writes,1);
  const stopped=await setCandidateMediaWatch(env,{ideaId,profileId,enabled:false},deps);
  assert.equal(candidateWatchState(stopped.fields).enabled,false);
  assert.equal(writes,2);
  assert.equal(row.status,"On Hold");
  assert.equal(row.production_mode,"manual");
});

test("initial scan targets the exact enabled candidate, not an older queued Idea",async()=>{
  const ideaId="rec"+"a".repeat(14),profileId="rec"+"b".repeat(14),uuid="profile";
  const base={content_profile_id:uuid,status:"Generated",production_mode:"manual",production_source:"idea",updated_at:"2026-12-06T22:00:00Z",payload:{Content_Profile:[profileId],Candidate_Status:"Generated",Production_Content_Type:"Carousel",Studio_Candidate_Photo_Watch:{enabled:true,started_at:"2026-12-06T22:00:00Z",last_scan_at:null,status:"waiting",match_ids:[]}}};
  let row={...structuredClone(base),airtable_record_id:ideaId}, other={...structuredClone(base),airtable_record_id:"rec"+"c".repeat(14)};
  const deps={resolveProfile:async()=>uuid,openRequests:async()=>[],rest:async(_env,url,options={})=>{
    assert.ok(url.includes("airtable_record_id=eq."+ideaId));
    if(options.method==="PATCH"){row={...row,...options.body};return [structuredClone(row)];}
    return [structuredClone(other),structuredClone(row)];
  }};
  let calls=0;
  const rank=async idea=>{calls++;assert.equal(idea.id,ideaId);return [];};
  assert.equal((await scanCandidateMediaWatches(env,{rank,ideaId,profileId,initialOnly:true},deps)).scanned,1);
  assert.equal(calls,1);
  assert.ok(row.payload.Studio_Candidate_Photo_Watch.last_scan_at);
  assert.equal((await scanCandidateMediaWatches(env,{rank,ideaId,profileId,initialOnly:true},deps)).scanned,0);
  assert.equal(calls,1);
});
