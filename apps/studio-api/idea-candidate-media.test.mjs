import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {assertCandidateSelectionWrite} from "./idea-photo-wait.mjs";
import {verifiedExistingPhotoAttributes,enrichIdeaAssignedMediaKinds,candidateMediaEligible,candidateRequiresNewMedia,candidateAssetIsNew,candidateMediaPatch,candidateMediaIds,validateCandidateSelection,candidateWatchState,candidateUploadEligible,commitCandidateMedia,setCandidateMediaWatch,scanCandidateMediaWatches,shouldRunCandidateMediaWatchCron,CANDIDATE_WATCH_MINUTE_RANK_LIMIT,CANDIDATE_WATCH_RESCAN_MS} from "./idea-candidate-media.mjs";
for(const profile of ["recChicago","recLA","recMiami","recNewYork"]) {
  for(const mode of ["manual","automatic"]) test(profile+" "+mode+" held candidate media is independent of lifecycle",()=>{
    const fields={Candidate_Status:"On Hold",Studio_Production_Source:"idea",Studio_Production_Mode:mode,Content_Profile:[profile],Studio_Photo_Wait_Status:"Not Needed",Production_Config_Notes:"owner brief"};
    assert.equal(candidateMediaEligible(fields),true);
    const patch=candidateMediaPatch(fields,["recPhoto"]);
    assert.equal(patch.Studio_Candidate_Manual_Selection,true);
    assert.deepEqual(patch.Studio_Matched_Media_Assets,["recPhoto"]);
    assert.equal(patch.Studio_Photo_Wait_Status,"Not Needed");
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
test("selection validation and explicit replacement of prior matches",()=>{
  assert.deepEqual(validateCandidateSelection(["recOne","recOne"]),["recOne"]);
  assert.throws(()=>validateCandidateSelection(["bad"]));
  const prior={Candidate_Status:"Generated",Studio_Matched_Media_Assets:["recOwned"],Studio_Photo_Wait_Status:"Waiting"};
  const patch=candidateMediaPatch(prior,[]);
  assert.deepEqual(candidateMediaIds({...prior,...patch}),[]);
  assert.deepEqual(patch.Studio_Matched_Media_Assets,[]);
  assert.equal(patch.Studio_Photo_Wait_Status,"Not Needed");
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

test("candidate listener cron preserves active outage safeguards and uses minute lane after verified resume",()=>{
  const base={cron:"*/5 * * * *",minute:10,guarded:true,maintenance:"assets",paused:false,source:"supabase",phase6:"supabase",configured:true,circuitOpen:false,disabled:false};
  assert.equal(shouldRunCandidateMediaWatchCron(base),true);
  for(const overrides of [{maintenance:"receipts"},{maintenance:"hourly"},{maintenance:null},{paused:true},{source:"airtable"},{phase6:"airtable"},{configured:false},{circuitOpen:true},{disabled:true},{cron:"* * * * *"},{minute:11},{minute:60},{minute:-5}]) assert.equal(shouldRunCandidateMediaWatchCron({...base,...overrides}),false,JSON.stringify(overrides));
  assert.equal(shouldRunCandidateMediaWatchCron({...base,guarded:false,maintenance:null,minute:5}),true);
  assert.equal(shouldRunCandidateMediaWatchCron({...base,guarded:false,cron:"0 6 * * *",minute:0}),false);
  const resumed={...base,outageActive:false,cron:"* * * * *",minute:11,maintenance:null};
  assert.equal(shouldRunCandidateMediaWatchCron(resumed),true);
  assert.equal(shouldRunCandidateMediaWatchCron({...resumed,cron:"*/5 * * * *",minute:10}),false);
  for(const patch of [{paused:true},{disabled:true},{circuitOpen:true},{configured:false},{source:"airtable"},{phase6:"airtable"}])
    assert.equal(shouldRunCandidateMediaWatchCron({...resumed,...patch}),false);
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

test("#4278 exact replacement, explicit empty, reload, stale matcher and generic save fence",async()=>{
  const ideaId="recRiver",profileId="recChicago",uuid="profile";
  const old=["recA","recB","recC","recD"], next=["recB","recC","recD","recE","recF","recG","recH","recI"];
  let row={airtable_record_id:ideaId,content_profile_id:uuid,status:"Generated",production_mode:"automatic",production_source:"idea",updated_at:"2026-12-06T00:00:00Z",payload:{Content_Profile:[profileId],Candidate_Status:"Generated",Production_Content_Type:"Vertical Short Video",Studio_Photo_Wait_Status:"Waiting",Studio_Matched_Media_Assets:old,Studio_Photo_Match_JSON:JSON.stringify({selected:old.map(id=>({id})),high_count:4}),Production_Config_Notes:"brief"}};
  const validated=[];
  const deps={resolveProfile:async()=>uuid,openRequests:async()=>[],rest:async(_env,url,options={})=>{
    if(options.method==="PATCH"){assert.ok(url.includes("updated_at=eq."+encodeURIComponent(row.updated_at)));row={...row,...options.body};}
    return [structuredClone(row)];
  }};
  const save=(selected,expectedIds)=>commitCandidateMedia(env,{ideaId,profileId,selected,expectedIds,validateAsset:async id=>validated.push(id)},deps);
  const saved=await save(next,old);
  assert.deepEqual(validated,next.slice(3));
  assert.deepEqual(candidateMediaIds(saved.fields),next);
  assert.deepEqual(row.payload.Studio_Matched_Media_Assets,next);
  assert.equal(row.payload.Studio_Photo_Match_JSON,null);
  assert.equal(row.payload.Studio_Photo_Wait_Status,"Not Needed");
  assert.equal(row.status,"Generated");
  assert.equal(row.production_mode,"automatic");
  assert.throws(()=>assertCandidateSelectionWrite(row.payload,{Studio_Matched_Media_Assets:old,Studio_Photo_Wait_Status:"Waiting"}),/authoritative/);
  assert.throws(()=>assertCandidateSelectionWrite(row.payload,{Production_Config_Notes:"media_asset_ids="+old.join(",")}),/authoritative/);
  assert.doesNotThrow(()=>assertCandidateSelectionWrite(row.payload,{Candidate_Title:"River",Production_Config_Notes:row.payload.Production_Config_Notes}));
  await assert.rejects(save(old,old),/assets changed/);
  const reordered=[...next].reverse();
  assert.deepEqual(candidateMediaIds((await save(reordered,next)).fields),reordered);
  assert.deepEqual(candidateMediaIds((await save([],reordered)).fields),[]);
  assert.deepEqual(row.payload.Studio_Matched_Media_Assets,[]);
  assert.throws(()=>assertCandidateSelectionWrite(row.payload,{Studio_Matched_Media_Assets:old}),/authoritative/);
  assert.doesNotThrow(()=>assertCandidateSelectionWrite(row.payload,{Production_Config_Notes:"brief"}));
});

test("listener prioritizes oldest scans over unrelated row edits and retains suggestion-only semantics",async()=>{
 const profile="recChicago",uuid="profile",now=Date.parse("2026-12-07T04:30:00Z");
 const make=(id,scan,updated,type="Carousel")=>({airtable_record_id:id,content_profile_id:uuid,status:"Generated",production_mode:null,production_source:null,updated_at:updated,created_at:"2026-11-26T00:00:00Z",payload:{Content_Profile:[profile],Candidate_Status:"Generated",Production_Content_Type:type,Studio_Candidate_Photo_Watch:{enabled:true,status:"waiting",match_ids:[],last_scan_at:scan}}});
 const rows=[make("recRecent","2026-12-07T04:20:00Z","2026-11-26T00:00:00Z"),make("recLocked",null,"2026-11-26T00:00:00Z","Longform Video"),make("recOld","2026-12-06T22:00:00Z","2026-12-07T04:29:00Z"),make("recNever",null,"2026-12-07T04:29:00Z")];
 const calls=[],writes=[];
 const deps={resolveProfile:async()=>uuid,openRequests:async()=>[],rest:async(_env,url,opts={})=>{
   if(opts.method!=="PATCH")return structuredClone(rows);
   const row=rows.find(r=>url.includes("airtable_record_id=eq."+r.airtable_record_id));
   writes.push(row.airtable_record_id);return [{...row,...opts.body}];
 }};
 const result=await scanCandidateMediaWatches(env,{now,limit:2,rank:async idea=>{calls.push(idea.id);return [{id:"recPhoto",confidence:"high",record:{id:"recPhoto",fields:{Content_Profile:[profile]}}}];}},deps);
 assert.deepEqual(calls,["recNever","recOld"]);assert.deepEqual(writes,calls);
 assert.equal(result.scanned,2);assert.equal(result.errors,0);
 assert.ok(rows.every(row=>!row.payload.Studio_Matched_Media_Assets));
});

test("minute listener ranks twelve oldest due ideas and does not spend slots on owned requests",async()=>{
  assert.equal(CANDIDATE_WATCH_MINUTE_RANK_LIMIT,12);
  const worker=readFileSync(new URL("./worker.js",import.meta.url),"utf8");
  assert.match(worker,/limit:collectorCron==="\* \* \* \* \*"\?CANDIDATE_WATCH_MINUTE_RANK_LIMIT:1/);
  const profile="recChicago",uuid="profile",now=Date.parse("2026-12-11T21:00:00Z");
  const make=(id,scan)=>({airtable_record_id:id,content_profile_id:uuid,status:"Generated",production_mode:null,production_source:null,updated_at:"2026-11-26T00:00:00Z",created_at:"2026-11-26T00:00:00Z",payload:{Content_Profile:[profile],Candidate_Status:"Generated",Production_Content_Type:"Carousel",Studio_Candidate_Photo_Watch:{enabled:true,status:"waiting",match_ids:[],last_scan_at:scan}}});
  const rows=[];
  for(let i=0;i<4;i++) rows.push(make("recLock"+i,new Date(now-(70-i)*60000).toISOString()));
  for(let i=0;i<20;i++) rows.push(make("recDue"+String(i).padStart(2,"0"),new Date(now-(60-i)*60000).toISOString()));
  rows.push(make("recFresh",new Date(now-30000).toISOString()));
  const calls=[];
  const deps={resolveProfile:async()=>uuid,openRequests:async(_env,id)=>id.startsWith("recLock")?[{id:"recRequest"}]:[],rest:async(_env,url,opts={})=>{
    if(opts.method!=="PATCH") return structuredClone(rows);
    const row=rows.find(r=>url.includes("airtable_record_id=eq."+r.airtable_record_id));
    return [{...row,...opts.body}];
  }};
  const result=await scanCandidateMediaWatches(env,{now,limit:50,minuteCadence:true,rank:async idea=>{calls.push(idea.id);return [];}},deps);
  assert.equal(result.scanned,12);
  assert.equal(result.errors,0);
  assert.deepEqual(calls,Array.from({length:12},(_,i)=>"recDue"+String(i).padStart(2,"0")));
});


test("exact initial listener scans only the requested profile Idea and never repeats a recorded first scan",async()=>{
  const profile="recChicago",uuid="profile",now=Date.parse("2026-12-07T10:00:00Z");
  const make=id=>({airtable_record_id:id,content_profile_id:uuid,status:"Generated",production_mode:"manual",production_source:"idea",updated_at:"2026-12-07T00:00:00Z",payload:{Content_Profile:[profile],Candidate_Status:"Generated",Production_Content_Type:"Carousel",Studio_Candidate_Photo_Watch:{enabled:true,status:"waiting",match_ids:[],last_scan_at:null}}});
  let row=make("recExact");const other=make("recOlder"),calls=[];
  const deps={resolveProfile:async()=>uuid,openRequests:async()=>[],rest:async(_env,url,opts={})=>{
    assert.ok(url.includes("airtable_record_id=eq.recExact") && url.includes("content_profile_id=eq.profile"));
    if(opts.method==="PATCH")row={...row,...opts.body};
    return [structuredClone(row)];
  }};
  const options={now,initialIdeaId:"recExact",initialProfileId:profile,rank:async idea=>{calls.push(idea.id);return [];}};
  const first=await scanCandidateMediaWatches(env,options,deps);
  assert.equal(first.scanned,1);
  assert.equal(candidateWatchState(first.record.fields).last_scan_at,new Date(now).toISOString());
  assert.deepEqual(calls,["recExact"]);
  assert.equal((await scanCandidateMediaWatches(env,options,deps)).scanned,0);
  assert.equal((await scanCandidateMediaWatches(env,{...options,healthy:()=>false},deps)).scanned,0);
  assert.equal(other.payload.Studio_Candidate_Photo_Watch.last_scan_at,null);
  await assert.rejects(scanCandidateMediaWatches(env,options,{...deps,rest:async()=>[other]}),/identity/);
});

test("new-media listener attaches only classified owned new exact-locality raw photos; manual selection takes precedence",async()=>{
  const {candidateAutoAssignmentPatch,candidateWatchLocationMatches}=await import("./idea-candidate-media.mjs");
  const profile="recChicago",fields={Candidate_Status:"Generated",Candidate_Title:"Woodstock",Idea_Summary:"Shining Beyond Downtown",Primary_Location:"Woodstock",Asset_Readiness:"Needs new media",Required_New_Image_Count:3,Create_Date:"2026-11-26T00:00:00Z",Studio_Candidate_Photo_Watch:{enabled:true}};
  const match=(id,patch={})=>({id,confidence:"high",record:{id,fields:{Content_Profile:[profile],Location:"Woodstock, Illinois",Media_Class:"Image",Asset_Role:"Raw Photo",Asset_Status:"Available",Active:true,Do_Not_Use:false,Classification_Status:"Classified",Raw_Source_Eligibility:"Eligible",Rights_Status:"Owned",Exclusion_Reasons:[],Intake_Date:"2026-12-07T00:00:00Z","Google Drive File ID":id,...patch}}});
  const a=match("recA"),b=match("recB"),c=match("recC"),d=match("recD");
  const wrong=match("recWrong",{Location:"Lockport, Illinois"});
  assert.equal(candidateWatchLocationMatches(fields,wrong.record),false);
  const bad=[wrong,match("recClip",{Media_Class:"Video",Asset_Role:"Raw Footage",MIME_Type:"video/mp4"}),match("recSubject",{Exclusion_Reasons:["Low Quality","Wrong Subject"]}),match("recHold",{Do_Not_Use:true}),match("recOld",{Intake_Date:"2026-11-25T00:00:00Z"}),match("recForeign",{Content_Profile:["recMiami"]}),match("recRights",{Rights_Status:"Unknown"}),match("recDupe",{"Google Drive File ID":"recA"}),match("recReview",{Raw_Source_Eligibility:"Needs Review"})];
  const low=match("recLow",{Exclusion_Reasons:["Low Quality"]});
  assert.deepEqual(candidateAutoAssignmentPatch(fields,[a,low],profile).Studio_Candidate_Auto_Assigned_Ids,["recA","recLow"],"Low Quality never blocks a photo");
  const first=candidateAutoAssignmentPatch(fields,[a,...bad,b],profile);
  assert.deepEqual(first.Studio_Candidate_Auto_Assigned_Ids,["recA","recB"]);
  assert.deepEqual(candidateMediaIds({...fields,...first}),["recA","recB"]);
  assert.equal(first.Studio_Photo_Wait_Status,"Not Needed");
  assert.equal(first.Asset_Readiness,undefined);
  const later=candidateAutoAssignmentPatch({...fields,...first},[a,b,c,d],profile);
  assert.deepEqual(later.Studio_Candidate_Auto_Assigned_Ids,["recA","recB","recC"]);
  assert.deepEqual(candidateAutoAssignmentPatch({...fields,...first,...later},[a,b,c,d],profile),{});
  assert.deepEqual(candidateAutoAssignmentPatch({...fields,...first},[c],profile),{});
  assert.deepEqual(candidateAutoAssignmentPatch({...fields,Candidate_Status:"On Hold"},[a],profile),{});
  assert.deepEqual(candidateAutoAssignmentPatch({...fields,Studio_Candidate_Photo_Watch:{enabled:false}},[a],profile),{});
  const manual=candidateMediaPatch({...fields,...first},[]);
  assert.equal(manual.Studio_Candidate_Auto_Assigned_Ids,null);
  assert.deepEqual(candidateAutoAssignmentPatch({...fields,...first,...manual},[a,b],profile),{});
});
test("listener persists auto assignments in the same fenced scan write without changing lifecycle",async()=>{
  const profile="recChicago",uuid="profile",now=Date.parse("2026-12-08T12:00:00Z");
  let row={airtable_record_id:"recExact",content_profile_id:uuid,status:"Generated",production_mode:null,production_source:null,updated_at:"2026-12-07T00:00:00Z",created_at:"2026-11-26T00:00:00Z",payload:{Content_Profile:[profile],Candidate_Status:"Generated",Idea_Summary:"Shining Beyond Downtown",Primary_Location:"Lockport",Asset_Readiness:"Needs new media",Required_New_Image_Count:8,Studio_Candidate_Photo_Watch:{enabled:true,last_scan_at:null,match_ids:[]}}};
  const matches=[{id:"recPhoto",confidence:"high",record:{id:"recPhoto",fields:{Content_Profile:[profile],Location:"Lockport, Illinois",Media_Class:"Image",Asset_Role:"Raw Photo",Asset_Status:"Available",Active:true,Do_Not_Use:false,Classification_Status:"Classified",Raw_Source_Eligibility:"Eligible",Rights_Status:"Owned",Exclusion_Reasons:[],Intake_Date:"2026-12-07T00:00:00Z","Google Drive File ID":"drive"}}}];
  matches.push({id:"recGraphic",confidence:"high",record:{id:"recGraphic",fields:{...matches[0].record.fields,Media_Class:"Graphic",Raw_Source_Eligibility:"Not Applicable","Google Drive File ID":"graphic-drive"}}});
  let writes=0,requestReads=0;
  const deps={resolveProfile:async()=>uuid,openRequests:async()=>{requestReads++;return [];},rest:async(_env,url,opts={})=>{
    if(opts.method==="PATCH"){assert.ok(url.includes("updated_at=eq."+encodeURIComponent(row.updated_at)));writes++;row={...row,...opts.body};}
    return [structuredClone(row)];
  }};
  const result=await scanCandidateMediaWatches(env,{now,rank:async()=>matches},deps);
  assert.equal(result.scanned,1);assert.equal(result.errors,0);assert.equal(writes,1);assert.equal(requestReads,2);
  assert.deepEqual(row.payload.Studio_Matched_Media_Assets,["recPhoto"]);
  assert.deepEqual(row.payload.Studio_Candidate_Auto_Assigned_Ids,["recPhoto"]);
  assert.deepEqual(row.payload.Studio_Candidate_Photo_Watch.match_ids,["recPhoto"]);
  assert.equal(row.payload.Asset_Readiness,"Needs new media");assert.equal(row.status,"Generated");assert.equal(row.production_mode,null);
});

test("assigned kinds are batched from exact profile catalog IDs, never inferred from suggestions",async()=>{
  const profile="recChicago";
  const ideas=[{library_asset_ids:["recPhoto","recClip","recOther","recWrong","recMissing","recPhoto"],content_profile_links:[profile],candidate_media_watch:{match_ids:["recSuggestion"]}}];
  let calls=0;
  const rows=await enrichIdeaAssignedMediaKinds({},ideas,{list:async(_env,{ids})=>{
    calls++;
    assert.deepEqual(ids,["recPhoto","recClip","recOther","recWrong","recMissing"]);
    const make=(id,Media_Class,p=profile)=>({id,fields:{Content_Profile:[p],Media_Class}});
    return {records:[make("recPhoto","Image"),make("recClip","Video"),make("recOther","Graphic"),make("recWrong","Image","recOtherProfile"),make("recSuggestion","Image")]};
  }});
  assert.equal(calls,1);
  assert.deepEqual(rows[0].library_asset_kinds,{recPhoto:"photo",recClip:"clip",recOther:"other"});
  assert.deepEqual(rows[0].library_asset_ids,ideas[0].library_asset_ids);
  assert.deepEqual((await enrichIdeaAssignedMediaKinds({},ideas,{list:async()=>{throw Error("catalog unavailable");}}))[0].library_asset_kinds,{});
});

test("mixed photo and clip candidate save preserves order, selection, and lifecycle",async()=>{
  const profile="recChicago",uuid="profile",ideaId="recIdea";
  let row={airtable_record_id:ideaId,content_profile_id:uuid,status:"Generated",production_mode:null,production_source:null,updated_at:"2026-12-07T00:00:00Z",created_at:"2026-11-26T00:00:00Z",payload:{Content_Profile:[profile],Candidate_Status:"Generated",Idea_Summary:"Shining Beyond Downtown",Required_New_Image_Count:8,Asset_Readiness:"Needs new media",Studio_Matched_Media_Assets:["recPhoto"],Studio_Candidate_Auto_Assigned_Ids:["recPhoto"],Studio_Candidate_Manual_Selection:true}};
  const deps={resolveProfile:async()=>uuid,openRequests:async()=>[],rest:async(_env,url,opts={})=>{
    if(opts.method==="PATCH"){assert.ok(url.includes("updated_at=eq."+encodeURIComponent(row.updated_at)));row={...row,...opts.body};}
    return [structuredClone(row)];
  }};
  const saved=await commitCandidateMedia(env,{ideaId,profileId:profile,selected:["recPhoto","recClip"],expectedIds:["recPhoto"],validateAsset:async(id,fields,p)=>{assert.equal(id,"recClip");assert.equal(p,profile);assert.equal(candidateAssetIsNew(fields,{fields:{Media_Class:"Video",Intake_Date:"2026-12-07T00:00:00Z"}}),true);}},deps);
  assert.deepEqual(candidateMediaIds(saved.fields),["recPhoto","recClip"]);
  assert.deepEqual(row.payload.Studio_Matched_Media_Assets,["recPhoto","recClip"]);
  assert.equal(row.payload.Studio_Candidate_Auto_Assigned_Ids,null);
  assert.equal(row.payload.Required_New_Image_Count,8);
  assert.equal(row.payload.Asset_Readiness,"Needs new media");
  assert.equal(row.status,"Generated");
  assert.equal(row.production_mode,null);
});

test("autonomous existing library media requires exact canonical request, owner, photo masters and ready saved plan",async()=>{
  const {enrichVerifiedLibraryMedia}=await import("./idea-candidate-media.mjs");
  const req="rec12345678901234",ideaId="rec22345678901234",a="rec32345678901234",b="rec42345678901234";
  const idea={id:ideaId,production_request_id:req,production_request_links:[req],production_source:"idea",production_mode:"automatic",content_type:"Vertical Short Video",include_voiceover:"Yes",production_notes:"origin=autonomous\nmedia_asset_ids="+a+","+b,library_asset_ids:[a,b],library_asset_kinds:{[a]:"photo",[b]:"photo"}};
  const row={airtable_record_id:req,idea_candidates:{airtable_record_id:ideaId},request_status:"Draft",master_asset_status:"Ready",output_plan_status:"Ready",master_assets:[a,b].map(id=>({media_kind:"photo",media_asset_record_id:id})),output_plan:{production_request_record_id:req,photo_count_kind:"multiple-photos",source_asset_count:2,items:[{platform:"Instagram"}]}};
  const run=async(i,r)=> (await enrichVerifiedLibraryMedia({},[i],async(_e,url)=>{assert.match(url,/production_requests\?airtable_record_id=in\./);return r;}))[0].library_media_receipt;
  assert.deepEqual(await run(idea,[row]),{request_id:req,asset_ids:[a,b]});
  for(const bad of [{...row,request_status:"Cancelled"},{...row,idea_candidates:{airtable_record_id:"other"}},{...row,master_asset_status:"Uploading"},{...row,output_plan_status:"Needs Plan"},{...row,master_assets:[row.master_assets[0],row.master_assets[0]]},{...row,master_assets:[row.master_assets[0],{media_kind:"clip",media_asset_record_id:b}]},{...row,output_plan:{...row.output_plan,source_asset_count:1}},{...row,output_plan:{...row.output_plan,items:[]}}]) assert.equal(await run(idea,[bad]),null);
  assert.equal(await run(idea,[row,row]),null);
  assert.equal(await run({...idea,candidate_media_requires_new:true},[row]),null);
  assert.equal(await run({...idea,library_asset_kinds:{[a]:"photo"}},[row]),null);
  assert.equal(await run({...idea,photo_wait_status:"Waiting"},[row]),null);
  assert.equal((await enrichVerifiedLibraryMedia({},[idea],async()=>{throw Error("unavailable")}))[0].library_media_receipt,null);
});


test("#4384 completed acquisition selection and automatic handoff are one revision-guarded commit",async()=>{
 const ideaId="rec"+"a".repeat(14),profileId="rec"+"b".repeat(14),uuid="profile",selected=Array.from({length:8},(_,i)=>"rec"+String(i).padStart(14,"0"));
 let row={airtable_record_id:ideaId,content_profile_id:uuid,status:"Generated",production_mode:"automatic",production_source:"idea",updated_at:"2026-11-27T12:00:00Z",created_at:"2026-11-27T00:00:00Z",payload:{Content_Profile:[profileId],Candidate_Status:"Generated",Candidate_Title:"Shining Beyond Downtown",Required_New_Image_Count:8,Studio_Photo_Wait_Status:"Waiting",Production_Config_Notes:"brief"}};
 const original=structuredClone(row);let writes=0,validations=0,omitReceipt=false;
 const deps={resolveProfile:async()=>uuid,openRequests:async()=>[],rest:async(_env,url,opts={})=>{
  if(opts.method!=="PATCH")return [structuredClone(row)];
  assert.match(url,/updated_at=eq/);writes++;row={...row,...opts.body};
  const receipt=structuredClone(row);if(omitReceipt)delete receipt.payload.Studio_Selected_VO_Pending;return [receipt];
 }};
 const intentId="11111111-1111-4111-8111-111111111111",platforms=["Instagram","Facebook","TikTok","YouTube"];
 const prepareSelection=(candidate,ids)=>{assert.deepEqual(candidateMediaIds(candidate.fields),selected);assert.equal(candidate.fields.Studio_Photo_Wait_Status,"Not Needed");return {Production_Content_Type:"Vertical Short Video",Production_Target_Platforms:platforms,Studio_Selected_VO_Pending:{id:intentId,status:"queued",selection_revision:intentId,selected_ids:ids}};};
 const request={ideaId,profileId,selected,expectedIds:[],validateAsset:async()=>{validations++;},prepareSelection};
 const saved=await commitCandidateMedia(env,request,deps);
 assert.equal(writes,1);assert.equal(validations,8);assert.equal(saved.fields.Candidate_Status,"Generated");assert.deepEqual(saved.fields.Production_Target_Platforms,platforms);assert.deepEqual(saved.fields.Studio_Selected_VO_Pending.selected_ids,selected);assert.equal(saved.fields.Studio_Selected_VO_Pending.id,intentId);
 await assert.rejects(commitCandidateMedia(env,request,deps),/locked while preparation/);assert.equal(writes,1);
 row=structuredClone(original);await assert.rejects(commitCandidateMedia(env,{...request,prepareSelection:()=>{throw Error("No authority")}},deps),/No authority/);assert.equal(writes,1);assert.deepEqual(row,original);
 omitReceipt=true;await assert.rejects(commitCandidateMedia(env,request,deps),/readback did not match/);
});

test("4874 scheduled candidate inventory unavailability is explicit, never a rank or write; exact scan still fails",async()=>{
 for(const rest of [async()=>{throw Error("source unavailable");},async()=>null]){
  let ranks=0;const opts={rank:async()=>{ranks++;return [];}},deps={rest,resolveProfile:async()=> "profile-uuid"};
  assert.deepEqual(await scanCandidateMediaWatches(env,opts,deps),{status:"inventory_unavailable",scanned:0,errors:1});
  await assert.rejects(scanCandidateMediaWatches(env,{...opts,initialIdeaId:"rec"+"a".repeat(14),initialProfileId:"rec"+"b".repeat(14)},deps));
  assert.equal(ranks,0);
 }
});

test("#5098 watched Ideas are re-ranked every 25 minutes, inside the 30-minute stale window",async()=>{
  assert.equal(CANDIDATE_WATCH_RESCAN_MS,25*60000);
  assert.ok(CANDIDATE_WATCH_RESCAN_MS<30*60000);
  const uuid="profile",now=Date.parse("2026-12-20T07:00:00Z");
  const base=rows=>({resolveProfile:async()=>uuid,openRequests:async()=>[],rest:async(_env,url,opts={})=>{
    if(opts.method!=="PATCH") return structuredClone(rows);
    const row=rows.find(r=>url.includes("airtable_record_id=eq."+r.airtable_record_id));
    return [{...row,...opts.body}];
  }});
  const make=(id,ago)=>({airtable_record_id:id,content_profile_id:uuid,status:"Generated",production_mode:null,production_source:null,updated_at:"2026-11-26T00:00:00Z",created_at:"2026-11-26T00:00:00Z",
    payload:{Content_Profile:["recChicago"],Candidate_Status:"Generated",Production_Content_Type:"Carousel",Studio_Candidate_Photo_Watch:{enabled:true,status:"waiting",match_ids:[],last_scan_at:new Date(now-ago).toISOString()}}});
  for(const minuteCadence of [true,false]){
    const rows=[make("recA0000000000001",24*60000+59000),make("recA0000000000002",25*60000)];
    const calls=[];
    await scanCandidateMediaWatches(env,{now,limit:12,minuteCadence,rank:async idea=>{calls.push(idea.id);return [];}},base(rows));
    assert.deepEqual(calls,["recA0000000000002"]);
  }
});

test("verified existing photo attributes are exact and revoked when the committed selection changes",()=>{
 const photo="rec12345678901234",other="rec22345678901234";
 const ready=verifiedExistingPhotoAttributes([photo,other]);
 assert.deepEqual(ready,{Asset_Readiness:"Library candidates",Verified_Library_Asset_IDs:[photo,other]});
 const f={Candidate_Status:"Generated",Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Production_Config_Notes:"media_asset_ids="+photo+","+other,Studio_Matched_Media_Assets:[photo,other],...ready};
 const changed=candidateMediaPatch(f,[photo]);
 assert.equal(changed.Asset_Readiness,"Partial");
 assert.deepEqual(changed.Verified_Library_Asset_IDs,[]);
 assert.equal(candidateMediaPatch(f,[photo,other]).Verified_Library_Asset_IDs,undefined);
});
