import test from "node:test";
import assert from "node:assert/strict";
import {automaticNarratedCandidate,automaticNarratedRoute,automaticNarratedAsset,automaticNarratedSubset,qualifyAutomaticNarratedSelection,reconcileAutomaticNarratedIdeas,narratedLocalRejectionFilter,narratedLocalRejectionWitness} from "./automatic-narrated-idea-readiness.mjs";
import {commitCandidateMedia,candidateMediaIds} from "./idea-candidate-media.mjs";
const rec=n=>"rec"+String(n).padStart(14,"0");
const ideas=rec(100), ids=Array.from({length:11},(_,i)=>rec(i+1)), instant=Date.parse("2026-12-13T00:00:00Z");
const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"test",STUDIO_PRODUCTION_MODE_CAPTURE:"true",STUDIO_WRITE_SOURCE:"supabase",STUDIO_PHASE6_WRITE_SOURCE:"supabase"};
const actor={authorized:true,permissions:{ideas_promote:true,production_configure:true},user:{record_id:rec(101)},organization:{record_id:rec(102)},email:"fixture@example.com"};
const revision="2026-12-12T12:00:00Z", intent="11111111-1111-4111-8111-111111111111";
const profileFields={Active:true,Autonomous_Produce_Enabled:true,Default_Formats:["Vertical Short Video","Photo Set"],Default_Platforms:["Instagram","Facebook","TikTok","YouTube","X"]};
const fields=(profile,selected=ids)=>({Candidate_Status:"Generated",Candidate_Title:"Shining Beyond Downtown: Woodlawn",Content_Profile:[profile],Required_New_Image_Count:8,Primary_Location:"Woodlawn",Create_Date:"2026-12-01T00:00:00Z",Studio_Candidate_Manual_Selection:true,Studio_Matched_Media_Assets:selected,Studio_Photo_Wait_Status:"Not Needed",Production_Config_Notes:"media_asset_ids="+selected.join(",")});
const asset=(id,profile,extra={})=>({id,fields:{Content_Profile:[profile],Media_Class:"Image",Active:true,Do_Not_Use:false,Classification_Status:"Classified",Asset_Status:"Available",Raw_Source_Eligibility:"Eligible",Rights_Status:"Owned","Google Drive File ID":"drive-"+id,Location:"Woodlawn",Intake_Date:"2026-12-05T00:00:00Z",...extra}});
const reject=(a,{allowLowQuality=false}={})=>a.fields.blocked || (a.fields.lowQuality&&!allowLowQuality)?"not eligible":null;

for(const [n,profile] of ["Chicago","NYC","LA","Miami"].map((n,i)=>[n,rec(200+i)])){
  test(n+" exact minimum and surplus use the same automatic readiness rules",()=>{
    for(const selection of [ids.slice(0,8),ids]){
      const f=fields(profile,selection);
      const ready=automaticNarratedCandidate(f,instant);
      assert.equal(ready.required,8);
      const qualified=selection.map(id=>automaticNarratedAsset(f,asset(id,profile),profile,reject));
      assert.deepEqual(automaticNarratedSubset(selection,qualified,8),selection.slice(0,10));
      assert.deepEqual(automaticNarratedRoute(f,{id:profile,fields:profileFields}),{content_type:"Vertical Short Video",platforms:["Instagram","Facebook","TikTok","YouTube"]});
    }
  });
}
test("mixed nonphoto, wrong locality, other profile, duplicate master, and rights/overlay exclusions cannot count",()=>{
  const profile=rec(200),f=fields(profile),bad=[
    {Media_Class:"Graphic"},{Location:"Orchard Beach"},{Content_Profile:[rec(300)]},{Rights_Status:"Unknown"},{blocked:true},{Do_Not_Use:true}
  ];
  for(const override of bad)assert.equal(automaticNarratedAsset(f,asset(ids[0],profile,override),profile,reject),null);
  const mixed=ids.slice(0,9).map((id,i)=>automaticNarratedAsset(f,asset(id,profile,i===8?{Media_Class:"Graphic"}:{}),profile,reject));
  assert.deepEqual(automaticNarratedSubset(ids.slice(0,9),mixed,8),ids.slice(0,8));
  const duplicate=ids.slice(0,8).map((id,i)=>automaticNarratedAsset(f,asset(id,profile,i===7?{"Google Drive File ID":"drive-"+ids[0]}:{}),profile,reject));
  assert.equal(automaticNarratedSubset(ids.slice(0,8),duplicate,8),null);
});
test("older eligible photos can supplement explicit choices but not automatic acquisition",()=>{
  const profile=rec(200), f=fields(profile), old=asset(ids[0],profile,{Intake_Date:"2026-11-01T00:00:00Z"});
  assert.ok(automaticNarratedAsset(f,old,profile,reject));
  assert.equal(automaticNarratedAsset({...f,Studio_Candidate_Auto_Assigned_Ids:[ids[0]]},old,profile,reject),null);
  assert.equal(automaticNarratedAsset({...f,Studio_Candidate_Manual_Selection:false},old,profile,reject),null);
  assert.equal(automaticNarratedAsset(f,asset(ids[0],profile,{Intake_Date:"2026-11-01T00:00:00Z",Location:"Orchard Beach"}),profile,reject),null);
});
test("manual, held, pending, receipt, native and insufficient candidates cannot queue",()=>{
  const f=fields(rec(200));
  for(const override of [{Studio_Production_Mode:"manual"},{Candidate_Status:"On Hold"},{Studio_Hold_At:revision},{Studio_Selected_VO_Pending:{status:"blocked"}},{Studio_Selected_VO_Receipt:{}},{"Production Requests":[rec(9)]},{Production_Content_Type:"Photo Set"},{Production_Include_Voiceover:"No"},{Required_New_Image_Count:12},{Test_Run_ID:"test"}])
    assert.equal(automaticNarratedCandidate({...f,...override},instant),null);
  assert.equal(automaticNarratedCandidate(fields(rec(200),ids.slice(0,7)),instant),null);
  assert.equal(automaticNarratedRoute(f,{fields:{...profileFields,Autonomous_Produce_Enabled:false}}),null);
  assert.equal(automaticNarratedRoute({...f,Production_Target_Platforms:["X"]},{fields:profileFields}),null);
});
test("quality-first deterministic subset preserves relative order and inventory",()=>{
  const profile=rec(200),f=fields(profile);
  const qualified=ids.map((id,i)=>automaticNarratedAsset(f,asset(id,profile,i===0?{lowQuality:true}:{}),profile,reject));
  assert.deepEqual(automaticNarratedSubset(ids,qualified,8),ids.slice(1));
  assert.deepEqual(candidateMediaIds(f),ids);
});
test("existing canonical CAS creates one intent with full source receipt; repeated scans and competing save are safe",async()=>{
  const profile=rec(200),profileUuid="fixture-profile";
  let row={airtable_record_id:ideas,content_profile_id:profileUuid,candidate_title:"Shining Beyond Downtown: Woodlawn",status:"Generated",production_mode:null,production_source:null,payload:fields(profile),updated_at:revision,created_at:"2026-12-01T00:00:00Z"};
  const original=structuredClone(row);let writes=0,existing=[],conflict=false;
  const rest=async(_env,url,opts={})=>{
    if(opts.method==="PATCH"){
      assert.ok(url.includes("updated_at=eq."+encodeURIComponent(revision)));
      if(conflict)return [];
      writes++;row={...row,...opts.body};return [structuredClone(row)];
    }
    if(url.includes("payload->>Studio_Selected_VO_Pending=is.null")&&row.payload.Studio_Selected_VO_Pending)return [];
    return [structuredClone(row)];
  };
  const openRequests=async()=>existing,resolveProfile=async()=>profileUuid;
  const observed=[];
  const run=()=>reconcileAutomaticNarratedIdeas(env,{authorization:actor,authorizedProfiles:[{id:profile}],rejectReason:reject,now:()=>instant,uuid:()=>intent,
    rest,resolveProfile,readProfile:async()=>({id:profile,fields:profileFields}),openRequests,readAsset:async(_e,id)=>asset(id,profile),observeQualification:r=>{observed.push(r);throw Error('injected telemetry failure');},
    commit:(_e,args)=>commitCandidateMedia(env,args,{rest,resolveProfile,openRequests})});
  existing=[{id:rec(99)}];assert.equal((await run()).queued,0);assert.equal(writes,0);assert.equal(observed.at(-1).outcome,'existing_request');existing=[];
  conflict=true;assert.equal((await run()).queued,0);assert.equal(writes,0);assert.deepEqual(row,original);conflict=false;
  assert.equal((await run()).queued,1);assert.equal(writes,1);assert.deepEqual(observed.at(-1),{ideaId:ideas,profileId:profile,revision,observedAt:instant,outcome:'ready'});
  assert.equal(row.payload.Studio_Selected_VO_Pending.id,intent);
  assert.deepEqual(row.payload.Studio_Selected_VO_Pending.selected_ids,ids.slice(0,10));
  assert.deepEqual(row.payload.Studio_Automatic_Selected_VO_Source.collected_ids,ids);
  assert.deepEqual(row.payload.Studio_Automatic_Selected_VO_Source.excluded_ids,ids.slice(10));
  assert.equal(row.status,"Generated");assert.equal(row.production_mode,null);
  assert.equal((await run()).queued,0);assert.equal(writes,1);
});

test("read-only automatic narrated qualification shares catalog/route checks and cannot duplicate an existing request",async()=>{
 const profile=rec(200),profileUuid="fixture-profile";
 const row={airtable_record_id:ideas,content_profile_id:profileUuid,updated_at:revision};
 const idea={id:ideas,fields:fields(profile)};
 let assetReads=0,requests=[],available=true;
 const deps={authorizedProfiles:[{id:profile}],rejectReason:reject,now:()=>instant,
   resolveProfile:async()=>profileUuid,readProfile:async()=>({id:profile,fields:profileFields}),
   openRequests:async()=>requests,readAsset:async(_e,id)=>{assetReads++;return asset(id,profile);},healthy:()=>available};
 const before=structuredClone(idea);
 const plan=await qualifyAutomaticNarratedSelection(env,row,idea,deps);
 assert.equal(plan.status,"ready");assert.equal(plan.sourceRevision,revision);
 assert.deepEqual(plan.chosen,ids.slice(0,10));assert.deepEqual(idea,before);
 requests=[{id:rec(99)}];assetReads=0;
 assert.equal((await qualifyAutomaticNarratedSelection(env,row,idea,deps)).status,"existing_request");
 assert.equal(assetReads,0);
 requests=null;assert.equal((await qualifyAutomaticNarratedSelection(env,row,idea,deps)).status,"request_scope_unavailable");assert.equal(assetReads,0);
 requests=[];
 assert.equal((await qualifyAutomaticNarratedSelection(env,{...row,airtable_record_id:rec(999)},idea,deps)).status,"identity_unverified");
 assert.equal((await qualifyAutomaticNarratedSelection(env,row,{...idea,fields:{...idea.fields,Studio_Hold_At:revision}},deps)).status,"not_eligible");
 assert.equal((await qualifyAutomaticNarratedSelection(env,row,idea,{...deps,readAsset:async(_e,id)=>asset(id,profile,{Location:"Wrong place"})})).status,"insufficient_qualified_assets");
 available=false;assert.equal((await qualifyAutomaticNarratedSelection(env,row,idea,deps)).status,"unavailable");
});

test("ordinary selected existing video uses its saved exact/range counts, not missing new-photo count",()=>{
 const profile=rec(200),chosen=ids.slice(0,10);
 const f={...fields(profile,chosen),Candidate_Title:"Watch The Bridges Rise",Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Asset_Sourcing_Mode:"existing",Production_Content_Type:"Vertical Short Video",Production_Include_Voiceover:"Yes",Required_New_Image_Count:null,Production_Carousel_Slide_Count_Mode:"Target range",Production_Carousel_Slide_Count_Min:5,Production_Carousel_Slide_Count_Max:10};
 const ready=automaticNarratedCandidate(f,instant);
 assert.deepEqual(ready,{ids:chosen,required:5,maximum:10,acquisition:false});
 const qualified=chosen.map(id=>automaticNarratedAsset(f,asset(id,profile,{Asset_Role:"Raw Photo"}),profile,reject));
 assert.deepEqual(automaticNarratedSubset(chosen,qualified,ready.required,ready.maximum),chosen);
 const e=automaticNarratedCandidate({...f,Production_Carousel_Slide_Count_Mode:"Exact",Production_Carousel_Slide_Count:5},instant);
 assert.equal(e.maximum,5);assert.deepEqual(automaticNarratedSubset(chosen,qualified,e.required,e.maximum),chosen.slice(0,5));
 assert.ok(automaticNarratedCandidate({...f,Production_Include_Voiceover:null},instant));
 assert.ok(automaticNarratedCandidate({...f,Production_Include_Voiceover:"Use Profile Default"},instant));
 for(const bad of [{Production_Include_Voiceover:"Invalid"},{Production_Include_Voiceover:"No"},{Studio_Candidate_Manual_Selection:false},{Production_Config_Notes:"media_asset_ids="+chosen.slice(1).join(",")},{Production_Carousel_Slide_Count_Min:11},{Studio_Hold_At:revision},{Studio_Production_Mode:"manual"}])
   assert.equal(automaticNarratedCandidate({...f,...bad},instant),null);
});

test("ordinary owner-selected classified raw originals tolerate creative locality but not derived files or explicit ineligibility",()=>{
 const profile=rec(200),f={...fields(profile,ids.slice(0,10)),Primary_Location:"Prospect Park",Candidate_Title:"Prospect Park Golden Hour",
  Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Asset_Sourcing_Mode:"existing",
  Production_Content_Type:"Vertical Short Video",Production_Include_Voiceover:"Yes",Required_New_Image_Count:null};
 const good={Asset_Role:"Raw Photo",Location:"Prospect Park, Brooklyn, New York City",Raw_Source_Eligibility:null};
 assert.ok(automaticNarratedAsset(f,asset(ids[0],profile,good),profile,reject));
 for(const location of ["Battery Park, Manhattan, New York City","Prospect Parkside, Brooklyn, New York City","Prospect, Park, Brooklyn",""]){
  assert.ok(automaticNarratedAsset(f,asset(ids[0],profile,{...good,Location:location}),profile,reject));
  assert.equal(automaticNarratedAsset({...f,Studio_Candidate_Auto_Assigned_Ids:[ids[0]]},asset(ids[0],profile,{...good,Location:location,Raw_Source_Eligibility:"Eligible"}),profile,reject),null);
 }
 for(const bad of [
  {Asset_Role:"Final Output"},
  {Asset_Role:undefined},
  {Raw_Source_Eligibility:"Ineligible"},
  {Do_Not_Use:true},{Rights_Status:"Unknown"},{blocked:true},{Content_Profile:[rec(999)]}])
  assert.equal(automaticNarratedAsset(f,asset(ids[0],profile,{...good,...bad}),profile,reject),null);
 // The legacy eligibility exception must not carry into automatic discovery
 // or a new-acquisition brief.
 assert.equal(automaticNarratedAsset({...f,Studio_Candidate_Auto_Assigned_Ids:[ids[0]]},asset(ids[0],profile,good),profile,reject),null);
 assert.equal(automaticNarratedAsset({...f,Required_New_Image_Count:8,Asset_Sourcing_Mode:"explore"},asset(ids[0],profile,good),profile,reject),null);
});


test("5098 only identical row revisions are excluded, changed and null revisions wake, expired leases disappear",()=>{
 const receipt={id:ideas,revision:"2026-12-13T00:00:00+00:00",key:"Studio_Hold_At",value:revision,until:instant+600000};
 const filter=decodeURIComponent(narratedLocalRejectionFilter([receipt],instant));
 assert.equal(filter,"&and=(or(airtable_record_id.neq."+ideas+",updated_at.neq."+JSON.stringify(receipt.revision)+",updated_at.is.null,payload->>Studio_Hold_At.neq."+JSON.stringify(receipt.value)+",payload->>Studio_Hold_At.is.null))");
 assert.equal(narratedLocalRejectionFilter([receipt],receipt.until),"");
 assert.equal(narratedLocalRejectionFilter([{...receipt,revision:"invalid,filter"}],instant),"");
 assert.equal(narratedLocalRejectionFilter([{...receipt,key:"Unsafe,filter",value:"x"}],instant),"");
 assert.equal(narratedLocalRejectionFilter([{...receipt,key:undefined}],instant),"");
 assert.equal(narratedLocalRejectionWitness({payload:{Studio_Hold_At:revision}},{Studio_Hold_At:revision}).key,"Studio_Hold_At");
 assert.equal(narratedLocalRejectionWitness({payload:{Test_Run_ID:"false"}},{Test_Run_ID:"false"}),null);
 assert.equal(narratedLocalRejectionWitness({payload:{Production_Content_Type:"Vertical Short Video"}},{Production_Content_Type:"Vertical Short Video"}),null);
 assert.equal(narratedLocalRejectionWitness({payload:{Production_Include_Voiceover:"No"}},{Production_Include_Voiceover:"No"}).key,"Production_Include_Voiceover");
 assert.equal((decodeURIComponent(narratedLocalRejectionFilter(Array.from({length:20},(_,n)=>({...receipt,id:rec(n)})),instant)).match(/or\(/g)||[]).length,16);
});

test("5098 persisted local rejection prevents unchanged record transfer, changed row and external denial are not cached",async()=>{
 let saved=null,queries=[],clock=instant;
 const bucket={get:async()=>saved?{etag:"v1",json:async()=>structuredClone(saved)}:null,put:async(_key,body)=>{saved=JSON.parse(body);return {etag:"v1"};}};
 const profile=rec(200), row={airtable_record_id:ideas,updated_at:revision,content_profile_id:'fixture-profile-uuid',payload:{Studio_Hold_At:revision}}, f={...fields(profile),Studio_Hold_At:revision};
 const shape=()=>({id:ideas,fields:f});
 const opts={authorization:actor,authorizedProfiles:[{id:profile}],rejectReason:reject,now:()=>clock,shape,rest:async(_e,path)=>{queries.push(path);return row.payload.Studio_Hold_At&&path.includes(narratedLocalRejectionFilter([{id:ideas,revision:row.updated_at,key:"Studio_Hold_At",value:row.payload.Studio_Hold_At,until:clock+600000}],clock))&&path.includes("&and=")?[]:[row];}};
 await reconcileAutomaticNarratedIdeas({...env,STUDIO_MEDIA:bucket},opts);
 assert.equal(saved.rows.length,1);assert.equal(saved.rows[0].revision,revision);
 await reconcileAutomaticNarratedIdeas({...env,STUDIO_MEDIA:bucket},opts);
 assert.match(decodeURIComponent(queries[1]),/updated_at\.neq\./);
 // Safety regression: a writer clears the hold *without* updating revision.
 row.payload.Studio_Hold_At=null;f.Studio_Hold_At=null;
 let reads=0;
 await reconcileAutomaticNarratedIdeas({...env,STUDIO_MEDIA:bucket},{...opts,readProfile:async()=>{reads++;return null;}});
 assert.equal(reads,1);assert.equal(saved.rows[0].revision,revision);
 clock+=600001;
 assert.equal(narratedLocalRejectionFilter(saved.rows,clock),"");
});

test("ordinary count-sufficient selected photos stamp verified attributes and route in the same preparation",async()=>{
 const profile=rec(200),chosen=ids.slice(0,10);
 const f={...fields(profile,chosen),Candidate_Title:"Watch The Bridges Rise",Primary_Location:"Michigan Avenue Bridge",Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Asset_Sourcing_Mode:"existing",Production_Content_Type:"Vertical Short Video",Production_Include_Voiceover:"Use Profile Default",Required_New_Image_Count:null,Asset_Readiness:"Needs new media",Production_Carousel_Slide_Count_Mode:"Target range",Production_Carousel_Slide_Count_Min:5,Production_Carousel_Slide_Count_Max:10,Studio_Candidate_Auto_Assigned_Ids:null};
 const idea={id:ideas,fields:f},row={airtable_record_id:ideas,content_profile_id:"fixture-profile",updated_at:revision};
 let preparation=null;
 const run=()=>reconcileAutomaticNarratedIdeas(env,{
   authorization:actor,authorizedProfiles:[{id:profile}],rejectReason:reject,now:()=>instant,uuid:()=>intent,
   rest:async()=>[row],shape:()=>idea,resolveProfile:async()=>"fixture-profile",
   readProfile:async()=>({id:profile,fields:profileFields}),openRequests:async()=>[],
   readAsset:async(_e,id)=>asset(id,profile,{Asset_Role:"Raw Photo",Location:"Chicago River"}),
   commit:async(_e,args)=>{preparation=args.prepareSelection(idea,args.selected);return {fields:preparation};}
 });
 assert.equal((await run()).queued,1);
 assert.equal(preparation.Asset_Readiness,"Library candidates");
 assert.deepEqual(preparation.Verified_Library_Asset_IDs,chosen);
 assert.equal(preparation.Production_Include_Voiceover,"Yes");
 assert.deepEqual(preparation.Production_Target_Platforms,["Instagram","Facebook","TikTok","YouTube"]);
 assert.deepEqual(preparation.Studio_Selected_VO_Pending.selected_ids,chosen);
});

// #4874/#3334: four live no-request Ideas had this valid inherited value.
// Test all observed count/route shapes, and prove the existing CAS/owner
// qualifies the same IDs and never creates a competing request.
test("ordinary inherited voiceover qualifies exact and range selections instead of silently dropping them",async()=>{
 const profile=rec(200),profileUuid="fixture-profile";
 const shapes=[["One to four",10,"Target range",10,1,4,["Instagram","Facebook","TikTok","YouTube"]],["Cuban Coffee Playbook",10,"Exact",5,3,10,["Facebook","YouTube"]],["Prospect Park Golden Hour",10,"Target range",10,5,10,["Instagram","Facebook","TikTok","YouTube"]],["Flushing Meadows Food Stroll",9,"Target range",10,5,10,["Instagram","TikTok"]],["Washington Square Piano Moment",10,"Target range",10,5,10,["Instagram","Facebook","TikTok","YouTube"]]];
 for(const [name,count,mode,exact,min,max,targets] of shapes){
  const chosen=ids.slice(0,count);
  const f={...fields(profile,chosen),Candidate_Title:name,Required_New_Image_Count:null,Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Asset_Sourcing_Mode:"existing",Production_Content_Type:"Vertical Short Video",Production_Include_Voiceover:"Use Profile Default",Production_Carousel_Slide_Count_Mode:mode,Production_Carousel_Slide_Count:exact,Production_Carousel_Slide_Count_Min:min,Production_Carousel_Slide_Count_Max:max,Production_Target_Platforms:targets,Studio_Candidate_Auto_Assigned_Ids:null};
  const row={airtable_record_id:ideas,content_profile_id:profileUuid,updated_at:revision};
  const idea={id:ideas,fields:f};let reads=0;
  const deps={authorizedProfiles:[{id:profile}],rejectReason:reject,now:()=>instant,readProfile:async()=>({id:profile,fields:profileFields}),openRequests:async()=>[],readAsset:async(_e,id)=>{reads++;return asset(id,profile,{Asset_Role:"Raw Photo"});}};
  const result=await qualifyAutomaticNarratedSelection(env,row,idea,deps);
  assert.equal(result.status,"ready",name);assert.deepEqual(result.chosen,chosen.slice(0,mode==="Exact"?exact:10));assert.deepEqual(result.route.platforms,targets);assert.equal(reads,count);
  reads=0;
  const denied=await qualifyAutomaticNarratedSelection(env,row,idea,{...deps,readProfile:async()=>({id:profile,fields:{...profileFields,Include_Voiceover:false}})});
  assert.equal(denied.status,"route_unavailable");assert.equal(denied.reason,"profile_voiceover_disabled_or_unverified");assert.equal(reads,0);
  assert.equal((await qualifyAutomaticNarratedSelection(env,row,idea,{...deps,openRequests:async()=>[rec(999)]})).status,"existing_request");assert.equal(reads,0);
  assert.equal((await qualifyAutomaticNarratedSelection(env,row,{...idea,fields:{...f,Studio_Hold_At:revision}},deps)).status,"not_eligible");assert.equal(reads,0);
 }
});

test("narrated ranges still require two eligible photos and a compatible upper bound",()=>{
  const candidate=(min,max,count=2,mode="Target range")=>automaticNarratedCandidate({...fields(rec(200),ids.slice(0,count)),Candidate_Title:"Park walk",Required_New_Image_Count:null,
    Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Asset_Sourcing_Mode:"existing",
    Production_Content_Type:"Vertical Short Video",Production_Include_Voiceover:"Use Profile Default",
    Production_Carousel_Slide_Count_Mode:mode,Production_Carousel_Slide_Count:1,
    Production_Carousel_Slide_Count_Min:min,Production_Carousel_Slide_Count_Max:max});
  assert.equal(candidate(1,4).required,2);
  assert.equal(candidate(1,4,10).maximum,10);
  assert.equal(candidate(1,99,10).maximum,10);
  for(const args of [[1,1],[0,4],[1,4,1],[1,4,2,"Exact"],[11,12]])assert.equal(candidate(...args),null);
});

test('#4874 restricted post-cancel Ideas performs only exact indexed lookup and excludes old or wrong identity before native qualification',async()=>{
 const now=Date.parse('2026-12-22T11:00:00Z'),profile=rec(200),profileUuid='fixture-profile';
 let reads=0,shapes=0,commits=0;
 const row={airtable_record_id:ideas,content_profile_id:profileUuid,updated_at:'2026-12-22T10:00:00Z',created_at:'2026-12-21T22:40:59Z'};
 const deps={authorization:actor,authorizedProfiles:[{id:profile}],rejectReason:reject,now:()=>now,uuid:()=>intent,
  rest:async(_e,path)=>{reads++;assert.match(path,new RegExp('airtable_record_id=eq.'+ideas+'&limit=1$'));assert.doesNotMatch(path,/limit=100/);return [row];},
  shape:()=>{shapes++;return {id:ideas,fields:fields(profile)};},resolveProfile:async()=>profileUuid,
  readProfile:async()=>({id:profile,fields:profileFields}),openRequests:async()=>[],readAsset:async(_e,id)=>asset(id,profile),
  commit:async()=>{commits++;return {fields:{Studio_Selected_VO_Pending:{status:'queued'}}};}};
 assert.deepEqual(await reconcileAutomaticNarratedIdeas(env,{...deps,exactIdeaIds:[]}),{examined:0,queued:0,errors:0});assert.equal(reads,0);
 assert.deepEqual(await reconcileAutomaticNarratedIdeas(env,{...deps,exactIdeaIds:[ideas]}),{examined:0,queued:0,errors:0});assert.equal(shapes,0);assert.equal(commits,0);
 row.created_at='2026-12-21T22:41:00Z';
 const success=await reconcileAutomaticNarratedIdeas(env,{...deps,exactIdeaIds:[ideas]});
 assert.equal(success.queued,1);assert.equal(shapes,1);assert.equal(commits,1);
 row.airtable_record_id=rec(999);
 assert.deepEqual(await reconcileAutomaticNarratedIdeas(env,{...deps,exactIdeaIds:[ideas]}),{status:'scope_or_health_unverified'});assert.equal(commits,1);
 assert.deepEqual(await reconcileAutomaticNarratedIdeas(env,{...deps,exactIdeaIds:[ideas],rest:async()=>{throw Error('unavailable');}}),{status:'scope_or_health_unverified'});
});


// #5787 Chicago live cohort 2026-12-30: five Generated automatic videos,
// Balanced sourcing, 6/6/7/7/9 owner-selected photos, range 5–10, four
// destinations and inherited VO. No request, new-only acquisition or hold.
// Synthetic IDs/assets exercise the production predicate without copying
// owner media or inventing source-verification receipts for live records.
const chicagoBalanced=(profile,selected,vo)=>({
 ...fields(profile,selected),Candidate_Title:"Chicago neighborhood short",Primary_Location:"Chicago",
 Studio_Production_Mode:"automatic",Studio_Production_Source:"idea",Asset_Sourcing_Mode:"balanced",
 Studio_Candidate_Auto_Assigned_Ids:null,Production_Content_Type:"Vertical Short Video",
 Production_Include_Voiceover:vo,Required_New_Image_Count:null,Asset_Readiness:"Needs new media",
 Verified_Library_Asset_IDs:[],Production_Carousel_Slide_Count_Mode:"Target range",
 Production_Carousel_Slide_Count:10,Production_Carousel_Slide_Count_Min:5,Production_Carousel_Slide_Count_Max:10,
 Production_Target_Platforms:["Instagram","Facebook","TikTok","YouTube"],
});
test("all five observed Balanced selected-media shapes qualify, preserve sourcing, and queue one native intent per restricted turn",async()=>{
 const profile=rec(200),profileUuid="fixture-profile",at=Date.parse("2026-12-30T14:29:34Z");
 for(const [index,count,vo] of [[1,6,null],[2,6,null],[3,7,"Use Profile Default"],[4,7,null],[5,9,"Use Profile Default"]]){
  const selected=ids.slice(0,count),ideaId=rec(400+index),f=chicagoBalanced(profile,selected,vo);
  let row={airtable_record_id:ideaId,content_profile_id:profileUuid,candidate_title:f.Candidate_Title,status:"Generated",
    production_mode:"automatic",production_source:"idea",payload:structuredClone(f),
    updated_at:"2026-12-30T10:22:56.14Z",created_at:"2026-12-29T03:27:00.00Z"};
  let discovery=0,writes=0,sourceChecks=0;
  const rest=async(_e,url,opts={})=>{
    if(opts.method==="PATCH"){
      assert.ok(url.includes("updated_at=eq."+encodeURIComponent(row.updated_at)));
      writes++;row={...row,...opts.body};return [structuredClone(row)];
    }
    if(url.includes("payload->>Studio_Selected_VO_Pending=is.null")){
      discovery++;
      assert.ok(url.includes("payload->>Asset_Sourcing_Mode.eq.existing"));
      assert.ok(url.includes("and(payload->>Asset_Sourcing_Mode.eq.balanced,payload->>Studio_Candidate_Auto_Assigned_Ids.is.null)"));
      assert.match(url,new RegExp("airtable_record_id=eq."+ideaId+"&limit=1$"));
      assert.doesNotMatch(url,/limit=100/);
      if(row.payload.Studio_Selected_VO_Pending)return [];
    }
    return [structuredClone(row)];
  };
  const openRequests=async()=>[],resolveProfile=async()=>profileUuid;
  const run=()=>reconcileAutomaticNarratedIdeas(env,{authorization:actor,authorizedProfiles:[{id:profile}],rejectReason:reject,
    now:()=>at,uuid:()=>intent,exactIdeaIds:[ideaId],rest,resolveProfile,readProfile:async()=>({id:profile,fields:profileFields}),
    openRequests,readAsset:async(_e,id)=>{sourceChecks++;return asset(id,profile,{Asset_Role:"Raw Photo",Location:"Owner's selected Chicago view",Raw_Source_Eligibility:null});},
    commit:(_e,args)=>commitCandidateMedia(env,args,{rest,resolveProfile,openRequests})});
  assert.deepEqual(automaticNarratedCandidate(f,at),{ids:selected,required:5,maximum:10,acquisition:false});
  assert.equal((await run()).queued,1);
  assert.equal(discovery,1);assert.equal(writes,1);assert.ok(sourceChecks>=count);
  assert.equal(row.payload.Asset_Sourcing_Mode,"balanced");
  assert.equal(row.payload.Asset_Readiness,"Library candidates");
  assert.deepEqual(row.payload.Verified_Library_Asset_IDs,selected);
  assert.deepEqual(row.payload.Studio_Selected_VO_Pending.selected_ids,selected);
  assert.equal(row.payload.Studio_Selected_VO_Pending.status,"queued");
  assert.equal(row.status,"Generated");assert.equal(row.production_mode,"automatic");
  assert.equal((await run()).queued,0);assert.equal(writes,1);
 }
});

test("Balanced admission excludes holds, machine selections, mismatched lists, new-only briefs, manual production, and explicit no-VO",()=>{
 const profile=rec(200),selected=ids.slice(0,7),f=chicagoBalanced(profile,selected,null);
 const denied=[
  {Studio_Hold_At:revision},{Candidate_Status:"On Hold"},{Studio_Production_Mode:"manual"},
  {Studio_Candidate_Manual_Selection:false},{Studio_Candidate_Auto_Assigned_Ids:selected},
  {Studio_Candidate_Auto_Assigned_Ids:[]},{Production_Config_Notes:"media_asset_ids="+selected.slice(1).join(",")},
  {Asset_Sourcing_Mode:"explore"},{Candidate_Title:"New original photos only"},
  {Production_Include_Voiceover:"No"},{"Production Requests":[rec(77)]},
  {Studio_Selected_VO_Pending:{status:"queued"}},{Studio_Selected_VO_Receipt:{}},
  {Production_Carousel_Slide_Count_Min:8},
 ];
 for(const patch of denied)assert.equal(automaticNarratedCandidate({...f,...patch},instant),null,JSON.stringify(patch));
 assert.equal(automaticNarratedRoute(f,{id:profile,fields:{...profileFields,Include_Voiceover:false}}),null);
 const good={Asset_Role:"Raw Photo",Raw_Source_Eligibility:null,Location:"Owner-selected city view"};
 assert.ok(automaticNarratedAsset(f,asset(selected[0],profile,good),profile,reject));
 for(const patch of [{Asset_Role:"Final Output"},{Rights_Status:"Unknown"},{Do_Not_Use:true},{Raw_Source_Eligibility:"Ineligible"},{Content_Profile:[rec(999)]}])
  assert.equal(automaticNarratedAsset(f,asset(selected[0],profile,{...good,...patch}),profile,reject),null);
});

test("ten exact post-incident Ideas are validated once in bounded concurrent batches across profiles",async()=>{
 const at=Date.parse("2026-12-30T14:30:00Z"),profiles=Array.from({length:4},(_,i)=>rec(200+i));
 const ideaIds=Array.from({length:10},(_,i)=>rec(700+i));
 const rows=ideaIds.map((id,i)=>({airtable_record_id:id,content_profile_id:profiles[i%4],
  created_at:"2026-12-29T03:27:00Z",updated_at:"2026-12-30T10:22:56Z",
  payload:chicagoBalanced(profiles[i%4],ids.slice(0,6),null)}));
 const commits=[],activeProfiles=new Set();let reads=0,inFlight=0,maxInFlight=0;
 const opts={authorization:actor,authorizedProfiles:profiles.map(id=>({id})),rejectReason:reject,
  now:()=>at,uuid:()=>intent,exactIdeaIds:ideaIds,limit:10,
  rest:async(_e,url)=>{reads++;assert.ok(url.endsWith("airtable_record_id=in.("+ideaIds.join(",")+")&limit=10"));return rows;},
  shape:row=>({id:row.airtable_record_id,fields:row.payload}),
  readProfile:async(_e,id)=>({id,fields:profileFields}),resolveProfile:async(_e,id)=>id,
  openRequests:async(_e,id)=>{inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);await new Promise(r=>setTimeout(r,1));inFlight--;return [];},
  readAsset:async(_e,id)=>asset(id,profiles[0],{Asset_Role:"Raw Photo",Location:"Chicago",Raw_Source_Eligibility:null}),
  commit:async(_e,args)=>{commits.push(args.ideaId);activeProfiles.add(args.profileId);return {fields:{Studio_Selected_VO_Pending:{status:"queued"}}};}};
 // Unique per-profile source assets must never be cross-bound.
 for(const [i,row] of rows.entries()){
  row.payload.Studio_Matched_Media_Assets=ids.slice(0,6).map((_,j)=>rec(800+i*10+j));
  row.payload.Production_Config_Notes="media_asset_ids="+row.payload.Studio_Matched_Media_Assets.join(",");
 }
 opts.readAsset=async(_e,id)=>{const i=Math.floor((Number(id.slice(3))-800)/10);return asset(id,profiles[i%4],{Asset_Role:"Raw Photo",Location:"Chicago",Raw_Source_Eligibility:null});};
 const result=await reconcileAutomaticNarratedIdeas(env,opts);
 assert.equal(result.queued,10);assert.equal(result.errors,0);assert.equal(reads,1);
 assert.equal(maxInFlight,3);assert.equal(new Set(commits).size,10);assert.equal(activeProfiles.size,4);
 assert.deepEqual(await reconcileAutomaticNarratedIdeas(env,{...opts,exactIdeaIds:[...ideaIds,ideaIds[0]]}),{status:"scope_or_health_unverified"});
});


test("narrated qualification uses one ordered family read with the same selection, holds and missing-source rules",async()=>{
 const profile=rec(200),profileUuid="fixture-profile",row={airtable_record_id:ideas,content_profile_id:profileUuid,updated_at:revision};
 const idea={id:ideas,fields:fields(profile)},all=ids.map(id=>asset(id,profile));
 let batch=0,singles=0,rows=all,requests=[],healthy=true;
 const base={authorizedProfiles:[{id:profile}],rejectReason:reject,now:()=>instant,resolveProfile:async()=>profileUuid,
   readProfile:async()=>({id:profile,fields:profileFields}),openRequests:async()=>requests,healthy:()=>healthy,
   readAsset:async(_e,id)=>{singles++;return asset(id,profile);}};
 const serial=await qualifyAutomaticNarratedSelection(env,row,idea,base);
 const deps={...base,readAssetFamily:async(_e,requested)=>{batch++;assert.deepEqual(requested,ids);return rows;}};
 singles=0;
 assert.deepEqual(await qualifyAutomaticNarratedSelection(env,row,idea,deps),serial);
 assert.equal(batch,1);assert.equal(singles,0);
 rows=all.map((a,i)=>i<ids.length-7?null:a);
 assert.equal((await qualifyAutomaticNarratedSelection(env,row,idea,deps)).status,"insufficient_qualified_assets");
 rows=all.map((a,i)=>i<ids.length-7?{...a,fields:{...a.fields,Do_Not_Use:true}}:a);
 assert.equal((await qualifyAutomaticNarratedSelection(env,row,idea,deps)).status,"insufficient_qualified_assets");
 rows=[...all].reverse();
 await assert.rejects(qualifyAutomaticNarratedSelection(env,row,idea,deps),/readback unverified/);
 await assert.rejects(qualifyAutomaticNarratedSelection(env,row,idea,{...deps,readAssetFamily:async()=>{throw Error("transport unavailable")}}),/transport unavailable/);
 requests=[{id:rec(999)}];assert.equal((await qualifyAutomaticNarratedSelection(env,row,idea,deps)).status,"existing_request");
 requests=[];healthy=false;assert.equal((await qualifyAutomaticNarratedSelection(env,row,idea,deps)).status,"unavailable");
 assert.equal(batch,4);assert.equal(singles,0);
});

test("automatic intake revalidates the exact media family after the fresh Idea/owner read before its CAS",async()=>{
 const profile=rec(200),profileUuid="fixture-profile",chosen=ids.slice(0,8);
 const original={airtable_record_id:ideas,content_profile_id:profileUuid,candidate_title:"Shining Beyond Downtown: Woodlawn",status:"Generated",production_mode:null,production_source:null,payload:fields(profile,chosen),updated_at:revision,created_at:"2026-12-01T00:00:00Z"};
 for(const mode of ["success","missing","foreign","duplicate_master","rights","unhealthy","existing_request","revision_conflict"]){
   let row=structuredClone(original),familyReads=0,writes=0,individualReads=0,ownerReads=0,healthy=true;
   const resolveProfile=async()=>profileUuid;
   const openRequests=async()=>{ownerReads++;return mode==="existing_request"&&ownerReads===2?[{id:rec(999)}]:[];};
   const rest=async(_env,url,opts={})=>{
     if(opts.method==="PATCH"){
       assert.ok(url.includes("updated_at=eq."+encodeURIComponent(revision)));
       writes++;row={...row,...opts.body};return [structuredClone(row)];
     }
     if(mode==="revision_conflict"&&url.includes("content_profile_id=eq."))return [{...structuredClone(row),updated_at:"2026-12-12T12:00:01Z"}];
     return [structuredClone(row)];
   };
   const result=await reconcileAutomaticNarratedIdeas(env,{authorization:actor,authorizedProfiles:[{id:profile}],rejectReason:reject,now:()=>instant,healthy:()=>healthy,uuid:()=>intent,
     rest,resolveProfile,readProfile:async()=>({id:profile,fields:profileFields}),openRequests,readAsset:async()=>{individualReads++;throw Error("unexpected serial fallback");},
     readAssetFamily:async(_env,selected)=>{
       assert.deepEqual(selected,chosen);familyReads++;
       if(familyReads===2){
         assert.equal(ownerReads,2);
         if(mode==="unhealthy")healthy=false;
       }
       const records=selected.map(id=>asset(id,profile));
       if(familyReads===2){
         if(mode==="missing")records[1]=null;
         if(mode==="foreign")records[1]=asset(rec(999),profile);
         if(mode==="duplicate_master")records[1].fields["Google Drive File ID"]=records[0].fields["Google Drive File ID"];
         if(mode==="rights")records[1].fields.Rights_Status="Unknown";
       }
       return records;
     },
     commit:(_e,args)=>commitCandidateMedia(env,args,{rest,resolveProfile,openRequests})});
   assert.equal(result.queued,mode==="success"?1:0,mode);
   assert.equal(writes,mode==="success"?1:0,mode);
   assert.equal(familyReads,["existing_request","revision_conflict"].includes(mode)?1:2,mode);
   assert.equal(individualReads,0,mode);
   if(mode!=="success")assert.deepEqual(row,original,mode);
 }
});

test("legacy #3111-shaped selected narrated video with absent sourcing preference enters exact owner validation",async()=>{
 const profile=rec(200),profileUuid="fixture-profile",at=Date.parse("2026-12-31T21:10:43Z");
 const selected=ids.slice(0,8),ideaId=rec(3111);
 const f={...chicagoBalanced(profile,selected,"Yes"),Production_Carousel_Slide_Count_Max:8,Production_Carousel_Slide_Count:8};
 delete f.Asset_Sourcing_Mode;delete f.Asset_Readiness;delete f.Verified_Library_Asset_IDs;delete f.Required_New_Image_Count;
 const original=structuredClone(f);
 let row={airtable_record_id:ideaId,content_profile_id:profileUuid,candidate_title:f.Candidate_Title,status:"Generated",
   production_mode:"automatic",production_source:"idea",payload:f,updated_at:"2026-12-31T21:10:43.785Z",created_at:"2026-12-31T05:56:46Z"};
 let reads=0,writes=0,checked=0;
 const run=()=>reconcileAutomaticNarratedIdeas(env,{authorization:actor,authorizedProfiles:[{id:profile}],rejectReason:reject,
   now:()=>at+10000,uuid:()=>intent,exactIdeaIds:[ideaId],
   rest:async(_e,url,opts={})=>{
     if(opts.method==="PATCH"){assert.ok(url.includes("updated_at=eq."+encodeURIComponent(row.updated_at)));writes++;row={...row,...opts.body};return [structuredClone(row)];}
     if(url.includes("payload->>Studio_Selected_VO_Pending=is.null")){
       reads++;assert.ok(url.includes("and(payload->>Asset_Sourcing_Mode.is.null,payload->>Required_New_Image_Count.is.null,payload->>Studio_Candidate_Auto_Assigned_Ids.is.null)"));
       assert.ok(url.endsWith("airtable_record_id=eq."+ideaId+"&limit=1"));
       if(row.payload.Studio_Selected_VO_Pending)return [];
     }
     return [structuredClone(row)];
   },resolveProfile:async()=>profileUuid,readProfile:async()=>({id:profile,fields:profileFields}),openRequests:async()=>[],
   readAsset:async(_e,id)=>{checked++;return asset(id,profile,{Asset_Role:"Raw Photo",Raw_Source_Eligibility:null,Location:"Owner-selected city view"});},
   commit:(_e,args)=>commitCandidateMedia(env,args,{rest:async(_env,url,opts={})=>{
       if(opts.method==="PATCH"){assert.ok(url.includes("updated_at=eq."+encodeURIComponent(row.updated_at)));writes++;row={...row,...opts.body};return [structuredClone(row)];}
       return [structuredClone(row)];
     },resolveProfile:async()=>profileUuid,openRequests:async()=>[]})});
 assert.deepEqual(automaticNarratedCandidate(original,at),{ids:selected,required:5,maximum:8,acquisition:false});
 assert.deepEqual(automaticNarratedCandidate({...original,Asset_Sourcing_Mode:null},at),{ids:selected,required:5,maximum:8,acquisition:false});
 for(const patch of [
   {Asset_Sourcing_Mode:"explore"},{Asset_Sourcing_Mode:"unknown"},{Studio_Hold_At:revision},
   {Studio_Production_Mode:"manual"},{Studio_Candidate_Auto_Assigned_Ids:selected},{Studio_Candidate_Auto_Assigned_Ids:[]},
   {Studio_Candidate_Manual_Selection:false},{Production_Include_Voiceover:"No"},
   {Candidate_Title:"New original photos only"},{Production_Config_Notes:"media_asset_ids="+selected.slice(0,7).join(",")}
 ])assert.equal(automaticNarratedCandidate({...original,...patch},at),null,JSON.stringify(patch));
 const raw=asset(selected[0],profile,{Asset_Role:"Raw Photo",Raw_Source_Eligibility:null,Location:"Owner-selected city view"});
 assert.ok(automaticNarratedAsset(original,raw,profile,reject));
 for(const patch of [{Asset_Role:"Final Output"},{Rights_Status:"Unknown"},{Do_Not_Use:true},{Raw_Source_Eligibility:"Ineligible"},{Content_Profile:[rec(999)]}])
   assert.equal(automaticNarratedAsset(original,asset(selected[0],profile,{...raw.fields,...patch}),profile,reject),null);
 assert.equal((await run()).queued,1);
 assert.equal(writes,1);assert.equal(reads,1);assert.ok(checked>=8);
 assert.equal(row.payload.Asset_Sourcing_Mode,undefined);
 assert.equal(row.payload.Studio_Idea_Arming_Receipt,undefined);
 assert.deepEqual(row.payload.Studio_Selected_VO_Pending.selected_ids,selected);
 assert.equal(row.payload.Studio_Selected_VO_Pending.status,"queued");
 assert.equal((await run()).queued,0);assert.equal(writes,1);
});

test("ordinary autonomous scan qualifies ten independent Ideas in three-wide waves without overshooting or extra inventory reads",async()=>{
 const at=Date.parse("2026-12-30T14:30:00Z"),profile=rec(200);
 const ideaIds=Array.from({length:14},(_,i)=>rec(8000+i));
 const rows=ideaIds.map((id,i)=>{
   const selected=Array.from({length:6},(_,j)=>rec(9000+i*10+j));
   const payload=chicagoBalanced(profile,selected,null);
   payload.Studio_Matched_Media_Assets=selected;
   payload.Production_Config_Notes="media_asset_ids="+selected.join(",");
   return {airtable_record_id:id,content_profile_id:profile,updated_at:revision,payload};
 });
 // One duplicate result is suppressed; a held Idea uses no authorization/
 // catalog work, and the success budget still reaches ten other identities.
 rows[1].payload.Studio_Hold_At="2026-12-30T14:00:00Z";
 const commits=[],inFlight=new Set();let maxInFlight=0,reads=0,assetReads=0;
 const opts={authorization:actor,authorizedProfiles:[{id:profile}],rejectReason:reject,now:()=>at,limit:10,
   rest:async(_e,url)=>{reads++;assert.match(url,/order=airtable_record_id.asc&limit=100$/);return [rows[0],...rows];},
   shape:row=>({id:row.airtable_record_id,fields:row.payload}),
   resolveProfile:async(_e,id)=>id,readProfile:async(_e,id)=>({id,fields:profileFields}),
   openRequests:async(_e,id)=>{assert.ok(!inFlight.has(id));inFlight.add(id);maxInFlight=Math.max(maxInFlight,inFlight.size);
     await new Promise(r=>setTimeout(r,1));inFlight.delete(id);return [];},
   readAssetFamily:async(_e,ids)=>{assetReads++;return ids.map(id=>asset(id,profile,{Asset_Role:"Raw Photo",Location:"Chicago",Raw_Source_Eligibility:null}));},
   commit:async(_e,args)=>{commits.push(args.ideaId);return {fields:{Studio_Selected_VO_Pending:{status:"queued"}}};}};
 const result=await reconcileAutomaticNarratedIdeas(env,opts);
 assert.deepEqual(result,{examined:10,queued:10,errors:0});
 assert.equal(maxInFlight,3);assert.equal(reads,1);assert.equal(assetReads,10);
 assert.equal(new Set(commits).size,10);assert.ok(!commits.includes(ideaIds[1]));
 assert.equal(inFlight.size,0);
 const before=reads;
 assert.deepEqual(await reconcileAutomaticNarratedIdeas(env,{...opts,limit:11}),{status:"scope_or_health_unverified"});
 assert.equal(reads,before);
});

test("ordinary autonomous qualification stops launching waves when the shared health fence closes",async()=>{
 const at=Date.parse("2026-12-30T14:30:00Z"),profile=rec(200);
 const rows=Array.from({length:6},(_,i)=>{
  const selected=Array.from({length:5},(_,j)=>rec(12000+i*10+j));
  const payload=chicagoBalanced(profile,selected,null);
  payload.Studio_Matched_Media_Assets=selected;
  payload.Production_Config_Notes="media_asset_ids="+selected.join(",");
  return {airtable_record_id:rec(13000+i),content_profile_id:profile,updated_at:revision,payload};
 });
 let healthy=true,commits=0,reads=0,profiles=0;
 const result=await reconcileAutomaticNarratedIdeas(env,{authorization:actor,authorizedProfiles:[{id:profile}],rejectReason:reject,
  now:()=>at,limit:10,healthy:()=>healthy,rest:async()=>{reads++;return rows;},
  shape:row=>({id:row.airtable_record_id,fields:row.payload}),resolveProfile:async(_e,id)=>id,
  readProfile:async(_e,id)=>{profiles++;if(profiles===3)healthy=false;return {id,fields:profileFields};},
  openRequests:async()=>[],readAssetFamily:async(_e,ids)=>ids.map(id=>asset(id,profile)),commit:async()=>{commits++;}});
 assert.equal(result.queued,0);assert.equal(commits,0);assert.equal(reads,1);assert.equal(profiles,3);
});
