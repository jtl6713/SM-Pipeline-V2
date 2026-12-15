import test from "node:test";
import assert from "node:assert/strict";
import {captionRecoveryEligible,captionRecoverySource,scopedBlankParentCaption,independentPromenadeCaption,reservedTikTokEligible,reservedTikTokCaption,legacyCompletedEligible,legacyCompletedCaption,recoverCompletedCaptions} from "./completed-caption-recovery.mjs";
const ids=Array.from({length:4},(_,i)=>"00000000-0000-4000-8000-"+String(i+1).padStart(12,"0"));
function fixture(){
  const sha="a".repeat(64),url="https://media.chicagoshining.com/studio/previews/original.mp4";
  const row={id:ids[0],airtable_record_id:"rec12345678901234",content_item_id:ids[1],content_profile_id:ids[3],
    updated_at:"2026-12-14T05:00:00Z",output_status:"Ready for Review",render_status:"Rendered",
    review_status:"Review Sent",publish_status:"Not Ready",do_not_publish:false,auto_publish_enabled:false,
    test_run_id:null,output_caption:null,final_file_url:url,studio_preview_url:url,remotion_job_id:"original",
    error_messages:{Studio_Effective_Caption_Mode:"AI decides",Studio_Media_Contract_Receipt_JSON:JSON.stringify({
      sha256:sha,size_bytes:1000,preview_url:url,renderer_terminal_proof:{ok:true,status:"completed",artifact:{sha256:sha,size_bytes:1000}}
    })}};
  const parent={id:ids[1],content_profile_id:ids[3],production_request_id:ids[2],updated_at:"2026-12-14T05:00:00Z",
    extras:{Requested_Caption_Mode:"AI decides",Caption:"Existing original caption."}};
  const request={id:ids[2],request_status:"Promoted",promoted_content_item_id:ids[1],idea_candidate_id:ids[0],production_job:{step:"done"},output_plan:{items:[{}]}};
  const idea={id:ids[0],content_profile_id:ids[3],status:"Promoted",production_mode:"automatic"};
  return {row,parent,request,idea};
}
test("only exact completed unapproved copy is eligible",()=>{
  const {row,parent,request,idea}=fixture();
  assert.equal(captionRecoverySource(row,parent,request,idea),"Existing original caption.");
  for(const patch of [{do_not_publish:true},{auto_publish_enabled:true},{output_caption:"owner copy"},
    {review_status:"Approved"},{production_approved_at:"date"},{render_status:"Rendering"},
    {scheduled_post_date:"date"},{platform_publish_response:{id:"provider"}},{test_run_id:"test"}]){
    assert.equal(captionRecoveryEligible({...row,...patch}),false);
  }
  for(const patch of [{Studio_Effective_Requested_Caption:"owner copy"},{Studio_Render_Review_Hold_Active:true},
    {Studio_Effective_Caption_Mode:"Force exact"},{Studio_Media_Contract_Receipt_JSON:"{}"}]){
    assert.equal(captionRecoveryEligible({...row,error_messages:{...row.error_messages,...patch}}),false);
  }
  assert.equal(captionRecoverySource(row,parent,{...request,production_job:{step:"render"}},idea),null);
  assert.equal(captionRecoverySource(row,parent,request,{...idea,production_mode:"manual"}),null);
  assert.equal(captionRecoverySource(row,parent,request,{...idea,payload:{Studio_Hold_At:"date"}}),null);
});
test("shared lock, exact fanout and CAS preserve artifact and approval; no repeated writes",async()=>{
  const {row,parent,request,idea}=fixture();let writes=0,lock=false,complete=true;
  const read=async(path,options)=>{
    if(path.startsWith("platform_outputs?output_status"))return row.output_caption?[]:[{id:row.id,airtable_record_id:row.airtable_record_id}];
    if(path.startsWith("content_items?"))return [parent];
    if(path.startsWith("production_requests?"))return [request];
    if(path.startsWith("idea_candidates?"))return [idea];
    if(path.startsWith("rpc/"))return complete;
    if(options?.method==="PATCH"){
      assert.equal(lock,true);assert.match(path,/updated_at=eq./);
      assert.deepEqual(options.body,{output_caption:"Existing original caption."});
      writes++;Object.assign(row,options.body);return [row];
    }
    return [row];
  };
  const withLock=async(id,fn)=>{assert.equal(id,row.airtable_record_id);lock=true;try{return await fn();}finally{lock=false;}};
  complete=false;
  assert.equal((await recoverCompletedCaptions({read,withLock})).restored,0);
  assert.equal(writes,0);
  complete=true;
  const result=await recoverCompletedCaptions({read,withLock});
  assert.equal(result.restored,1);assert.equal(result.publish_actions,0);assert.equal(result.render_actions,0);
  assert.equal(row.remotion_job_id,"original");
  assert.equal((await recoverCompletedCaptions({read,withLock})).restored,0);
  assert.equal(writes,1);
});


test("exact blank-parent source is seeded under both locks, then ordinary recovery copies it without changing media",async()=>{
  const {row,parent,request,idea}=fixture();
  Object.assign(parent,{id:"248d0092-f10e-40a8-8ef2-136c9a153c2b",airtable_record_id:"recOxAX05QRbn4KuN",
    content_profile_id:"63c2e81b-0cd1-423d-a033-11366e69bdee",production_request_id:"37cf28a0-5b0a-49ce-be82-e6bd0230e44d"});
  parent.extras={Requested_Caption_Mode:"AI decides",Voiceover_Script:"In Astoria, New York City, stand two steel giants towering over Astoria Park. Catch sunset from the waterfront path as the skyline glows.",Unrelated:"preserve"};
  Object.assign(request,{id:parent.production_request_id,promoted_content_item_id:parent.id,idea_candidate_id:"4da98e61-5976-49cc-9651-25bf2237a425",production_job:{step:"done",job_id:"spj-391aed91a259"}});
  Object.assign(idea,{id:request.idea_candidate_id,content_profile_id:parent.content_profile_id});
  Object.assign(row,{content_item_id:parent.id,content_profile_id:parent.content_profile_id});
  const seed=scopedBlankParentCaption(row,parent,request,idea);
  assert.match(seed,/Astoria Park/);
  assert.equal(scopedBlankParentCaption({...row,do_not_publish:true},parent,request,idea),null);
  assert.equal(scopedBlankParentCaption(row,{...parent,extras:{...parent.extras,Voiceover_Script:"changed"}},request,idea),null);
  assert.equal(scopedBlankParentCaption(row,parent,{...request,production_job:{...request.production_job,step:"render"}},idea),null);
  assert.equal(scopedBlankParentCaption(row,parent,request,{...idea,production_mode:"manual"}),null);
  const locks=[],writes=[];let complete=true,changed=false;
  const read=async(path,options)=>{
    if(path.startsWith("platform_outputs?output_status"))return row.output_caption?[]:[{id:row.id,airtable_record_id:row.airtable_record_id}];
    if(path.startsWith("rpc/"))return complete;
    if(path.startsWith("production_requests?"))return [request];
    if(path.startsWith("idea_candidates?"))return [idea];
    if(path.startsWith("content_items?")){
      if(options?.method==="PATCH"){
        assert.deepEqual(locks,[row.airtable_record_id,parent.airtable_record_id]);
        assert.match(path,/updated_at=eq./);assert.deepEqual(Object.keys(options.body),["extras"]);
        assert.equal(options.body.extras.Unrelated,"preserve");
        writes.push("parent");parent.extras=options.body.extras;
        return [parent];
      }
      return [changed&&locks.length===2?{...parent,updated_at:"changed"}:parent];
    }
    if(options?.method==="PATCH"){
      assert.deepEqual(locks,[row.airtable_record_id]);assert.deepEqual(options.body,{output_caption:seed});
      writes.push("output");Object.assign(row,options.body);return [row];
    }
    return [row];
  };
  const withLock=async(id,fn)=>{locks.push(id);try{return await fn();}finally{locks.pop();}};
  complete=false;await recoverCompletedCaptions({read,withLock});assert.deepEqual(writes,[]);
  complete=true;changed=true;await recoverCompletedCaptions({read,withLock});assert.deepEqual(writes,[]);
  changed=false;
  const first=await recoverCompletedCaptions({read,withLock});
  assert.equal(first.results[0].status,"parent_caption_restored");
  assert.equal(row.output_caption,null);
  assert.equal((await recoverCompletedCaptions({read,withLock})).restored,1);
  assert.equal(row.remotion_job_id,"original");
  assert.deepEqual(writes,["parent","output"]);
  assert.equal((await recoverCompletedCaptions({read,withLock})).restored,0);
});


test("exact completed Promenade output can recover while held sibling keeps parent rendering",async()=>{
 const {row,parent,request,idea}=fixture();
 Object.assign(parent,{id:"8b2c4b70-93b2-4798-a5ad-f7c0c7157ee7",
   content_profile_id:"63c2e81b-0cd1-423d-a033-11366e69bdee",production_request_id:"119a33a0-5dd2-462e-a895-9833780f7b70"});
 parent.extras={Requested_Caption_Mode:"AI decides",Voiceover_Script:"In New York City, the Brooklyn Heights Promenade was born from a highway battle. In the 1940s, Robert Moses planned the BQE straight through Brooklyn Heights; neighbors pushed back. The compromise stacked the expressway in a triple cantilever along the bluff, with a public walkway on top. It shielded the landmark district from traffic and gave everyone sweeping harbor views. That’s why the Promenade exists—and why it’s beloved today."};
 Object.assign(request,{id:parent.production_request_id,promoted_content_item_id:parent.id,idea_candidate_id:"19e05782-2260-4fcb-95fa-45aa616c3b09",production_job:{step:"render",job_id:"spj-0fbfe82709e8"},production_notes:"origin=autonomous"});
 Object.assign(idea,{id:request.idea_candidate_id,content_profile_id:parent.content_profile_id});
 Object.assign(row,{id:"72c0c1fa-70f0-4a6e-a12b-25d7abb33c6e",airtable_record_id:"recFnFxZCWE2hVSAx",content_item_id:parent.id,content_profile_id:parent.content_profile_id});
 const caption=independentPromenadeCaption(row,parent,request,idea);
 assert.match(caption,/Brooklyn Heights Promenade/);
 assert.equal(captionRecoverySource(row,parent,request,idea),null);
 for(const patch of [{id:ids[0]},{airtable_record_id:"rec12345678901234"},{do_not_publish:true},{publish_status:"Ready to Publish"},{render_status:"Rendering"},{production_approved_at:"date"},{output_caption:"owner words"}]){
   assert.equal(independentPromenadeCaption({...row,...patch},parent,request,idea),null);
 }
 assert.equal(independentPromenadeCaption(row,{...parent,extras:{...parent.extras,Caption:"different copy"}},request,idea),null);
 assert.equal(independentPromenadeCaption(row,parent,{...request,production_notes:"other"},idea),null);
 assert.equal(independentPromenadeCaption(row,parent,{...request,publish_status:{Requested_Caption:"owner copy"}},idea),null);
 assert.equal(independentPromenadeCaption(row,parent,request,{...idea,production_mode:"manual"}),null);
 let writes=0,locked=false,full=true,changed=false,fanoutReads=0;
 const read=async(path,opts)=>{
   if(path.startsWith("platform_outputs?output_status"))return row.output_caption?[]:[{id:row.id,airtable_record_id:row.airtable_record_id}];
   if(path.startsWith("content_items?")){assert.notEqual(opts?.method,"PATCH");return [parent];}
   if(path.startsWith("production_requests?"))return [changed&&path.includes("select=*")?{...request,production_job:{...request.production_job,job_id:"changed"}}:request];
   if(path.startsWith("idea_candidates?"))return [idea];
   if(path.startsWith("rpc/")){fanoutReads++;return full;}
   if(opts?.method==="PATCH"){
     assert.equal(locked,true);assert.match(path,/updated_at=eq./);
     assert.deepEqual(opts.body,{output_caption:caption});writes++;Object.assign(row,opts.body);return [row];
   }
   return [row];
 };
 const withLock=async(id,fn)=>{assert.equal(id,row.airtable_record_id);locked=true;try{return await fn();}finally{locked=false;}};
 full=false;assert.equal((await recoverCompletedCaptions({read,withLock})).restored,0);
 full=true;changed=true;assert.equal((await recoverCompletedCaptions({read,withLock})).restored,0);
 assert.equal(writes,0);
 changed=false;fanoutReads=0;
 const result=await recoverCompletedCaptions({read,withLock});
 assert.equal(result.restored,1);assert.equal(fanoutReads,2);
 assert.equal(result.render_actions,0);assert.equal(result.publish_actions,0);
 assert.equal(row.remotion_job_id,"original");assert.equal(request.production_job.step,"render");assert.equal(parent.extras.Caption,undefined);
 assert.equal((await recoverCompletedCaptions({read,withLock})).restored,0);assert.equal(writes,1);
});


test("exact rendered TikTok reservation receives existing caption without changing scheduling",async t=>{
 t.mock.method(Date,"now",()=>Date.parse("2026-12-14T19:00:00Z"));
 const {row,parent,request,idea}=fixture();
 Object.assign(parent,{id:"d3053858-3d1b-4ff6-b81b-d37cc9deb62d",content_profile_id:"aa4b857d-e588-46aa-97ba-77cdd3c25dff",production_request_id:"360a3498-f606-45fe-819c-2515f42b73cf"});
 Object.assign(parent.extras,{Voiceover_Script:"In Los Angeles, the Venice Canals tell the story of a seaside dream. Stroll the footbridges, spot vintage bungalows and wildlife, and hear how Abbot Kinney’s 1905 vision was later restored into today’s peaceful, walkable waterways.",
 Caption:"Venice Canals, decoded. Where to start, which bridges to cross, and when to catch those glassy reflections. A quiet LA stroll with history, wildlife, and postcard views—steps from the beach.\nSave this for your next Los Angeles walk and tell us your favorite bridge."});
 Object.assign(request,{id:parent.production_request_id,promoted_content_item_id:parent.id,idea_candidate_id:"cb8df0ed-e7e0-40ae-b1c1-e9e19c8860f8",production_job:{step:"render",job_id:"spj-f89620cf3d3c"},production_notes:"origin=autonomous"});
 Object.assign(idea,{id:request.idea_candidate_id,content_profile_id:parent.content_profile_id});
 Object.assign(row,{id:"9a1a4c9b-82a4-4489-a431-d40fd9179728",airtable_record_id:"reclLeVNhty8nWfMb",content_item_id:parent.id,content_profile_id:parent.content_profile_id,platform:"TikTok",publish_status:"Ready to Publish",auto_publish_enabled:null,scheduled_post_date:"2026-12-29T06:01:00Z",remotion_job_id:"job-20261214175859-92454e41-12dc1a7d1dd76fa568c5101d5b5003a0"});
 const caption=parent.extras.Caption;
 assert.equal(reservedTikTokCaption(row,parent,request,idea),caption);
 assert.equal(captionRecoveryEligible(row),false);
 for(const patch of [{id:ids[0]},{scheduled_post_date:"2026-12-30T06:01:00Z"},{studio_scheduled_at:"2026-12-29T06:01:00Z"},{production_approved_at:"date"},{auto_publish_enabled:true},{do_not_publish:true},{platform_post_url:"provider"},{output_caption:"owner words"}]){
   assert.equal(reservedTikTokEligible({...row,...patch}),false);
 }
 assert.equal(reservedTikTokEligible({...row,error_messages:{...row.error_messages,Studio_Publish_Dispatch_Count:1}}),false);
 assert.equal(reservedTikTokCaption(row,{...parent,extras:{...parent.extras,Caption:"changed"}},request,idea),null);
 let writes=0,locked=false,full=false;
 const read=async(path,opts)=>{
   if(path.startsWith("platform_outputs?output_status"))return [];
   if(path.startsWith("content_items?")){assert.notEqual(opts?.method,"PATCH");return [parent];}
   if(path.startsWith("production_requests?"))return [request];
   if(path.startsWith("idea_candidates?"))return [idea];
   if(path.startsWith("rpc/"))return full;
   if(opts?.method==="PATCH"){
     assert.equal(locked,true);assert.match(path,/updated_at=eq./);
     assert.match(path,/publish_status=eq.Ready%20to%20Publish/);
     assert.match(path,/scheduled_post_date=eq./);
     assert.match(path,/auto_publish_enabled=is.null/);
     assert.deepEqual(opts.body,{output_caption:caption});writes++;Object.assign(row,opts.body);
   }
   return [row];
 };
 const withLock=async(id,fn)=>{assert.equal(id,row.airtable_record_id);locked=true;try{return await fn();}finally{locked=false;}};
 assert.equal((await recoverCompletedCaptions({read,withLock})).restored,0);
 full=true;
 assert.equal((await recoverCompletedCaptions({read,withLock})).restored,1);
 assert.equal(row.publish_status,"Ready to Publish");assert.equal(row.scheduled_post_date,"2026-12-29T06:01:00Z");assert.equal(row.auto_publish_enabled,null);
 assert.equal((await recoverCompletedCaptions({read,withLock})).restored,0);assert.equal(writes,1);
});


test("exact unscheduled legacy completed artifact restores existing copy only",async()=>{
  const {row,parent,request,idea}=fixture();
  Object.assign(row,{id:"a891d5bb-8c6f-42c9-9f79-a9f3abc513cb",airtable_record_id:"rechRnERAyYeeIWAi",
    content_item_id:"248d0092-f10e-40a8-8ef2-136c9a153c2b",review_status:null,publish_status:"Ready to Publish",
    remotion_job_id:"job-20261214125037-76ae00a2-68bb1986f8d7a0ff048cbbcae67069c4",scheduled_post_date:null,studio_scheduled_at:null,youtube_scheduled_publish_at:null});
  Object.assign(parent,{id:row.content_item_id,production_request_id:"37cf28a0-5b0a-49ce-be82-e6bd0230e44d"});
  Object.assign(request,{id:parent.production_request_id,promoted_content_item_id:parent.id,
    production_job:{step:"done",job_id:"spj-391aed91a259"},production_notes:"origin=autonomous"});
  assert.equal(legacyCompletedEligible(row),true);
  assert.equal(legacyCompletedCaption(row,parent,request,idea),"Existing original caption.");
  for(const patch of [{scheduled_post_date:"2027-01-01"},{auto_publish_enabled:true},{auto_publish_enabled:null},
    {review_status:"Approved"},{do_not_publish:true},{production_approved_at:"date"},
    {publish_next_retry_at:"date"},{remotion_job_id:"different"},{output_caption:"existing"}])
    assert.equal(legacyCompletedEligible({...row,...patch}),false);
  for(const patch of [{SM_Factory_Supabase_Approval_Receipt:{}},{IG_Story_Container_ID:"container"},
    {Publish_Attempt_Count:1},{Studio_Publish_Dispatch_Count:1},{Studio_Effective_Requested_Caption:"exact"}])
    assert.equal(legacyCompletedEligible({...row,error_messages:{...row.error_messages,...patch}}),false);
  assert.equal(legacyCompletedCaption(row,parent,{...request,production_job:{...request.production_job,step:"render"}},idea),null);
  assert.equal(legacyCompletedCaption(row,parent,{...request,production_job:{...request.production_job,job_id:"other"}},idea),null);
  let writes=0,locked=false;
  const read=async(path,options)=>{
    if(path.startsWith("platform_outputs?output_status"))return [];
    if(path.startsWith("platform_outputs?id=in."))return row.output_caption?[]:[{id:row.id,airtable_record_id:row.airtable_record_id}];
    if(path.startsWith("content_items?"))return [parent];
    if(path.startsWith("production_requests?"))return [request];
    if(path.startsWith("idea_candidates?"))return [idea];
    if(path.startsWith("rpc/"))return true;
    if(options?.method==="PATCH"){
      assert.equal(locked,true);assert.match(path,/publish_status=eq.Ready%20to%20Publish/);
      assert.match(path,/scheduled_post_date=is.null/);assert.match(path,/updated_at=eq./);
      assert.deepEqual(options.body,{output_caption:"Existing original caption."});
      writes++;Object.assign(row,options.body);return [row];
    }
    return [row];
  };
  const withLock=async(id,fn)=>{assert.equal(id,row.airtable_record_id);locked=true;try{return await fn();}finally{locked=false;}};
  const result=await recoverCompletedCaptions({read,withLock});
  assert.equal(result.restored,1);assert.equal(result.publish_actions,0);assert.equal(result.render_actions,0);
  assert.equal(row.publish_status,"Ready to Publish");assert.equal(row.review_status,null);
  assert.equal(row.scheduled_post_date,null);assert.equal(writes,1);
  assert.equal((await recoverCompletedCaptions({read,withLock})).restored,0);
  assert.equal(writes,1);
});

test("remaining exact three restore copy only, preserving future date and active parent",async t=>{
 t.mock.method(Date,"now",()=>Date.parse("2026-12-15T03:30:00Z"));
 for(const [id,v] of [["7414a03a-23db-4bb6-af2a-afca4bb6b87f",["recDUWdRRrCxnSGLD","17bd8fd5-f8c4-4188-bd72-4d8a561a4389","bc7c558d-e1c2-49c9-9a24-bd81a46e1d54","spj-baada57eeeaf","job-20261214131529-0d24bd5b-d92489b60de5169962c3a3bdeb74871e",null,"2026-12-17T19:05:00Z","done","Instagram"]],["9e9acc9e-4bc1-44bd-b58f-4a0570c0d10a",["recWC5SKSM5ZJUngi","8b2c4b70-93b2-4798-a5ad-f7c0c7157ee7","119a33a0-5dd2-462e-a895-9833780f7b70","spj-0fbfe82709e8","job-20261214124726-854f94c2-db103a4d6ad85a2f648479f8ba3bd8c3",false,null,"render","Instagram"]],["b6ed6360-3f13-4eca-a514-156da5eb9be2",["recEBFXlHUbDc729Q","8b2c4b70-93b2-4798-a5ad-f7c0c7157ee7","119a33a0-5dd2-462e-a895-9833780f7b70","spj-0fbfe82709e8","job-20261214124841-b9ce4ef2-5f4c38489808f860ff71f3675e18e3e7",false,null,"render","Facebook"]]]){
  const {row,parent,request,idea}=fixture();
  const active=v[7]==="render";
  Object.assign(row,{id,airtable_record_id:v[0],content_item_id:v[1],remotion_job_id:v[4],auto_publish_enabled:v[5],scheduled_post_date:v[6],platform:v[8],publish_status:"Ready to Publish",review_status:null});
  if(active)row.content_profile_id="63c2e81b-0cd1-423d-a033-11366e69bdee";
  Object.assign(parent,{id:v[1],production_request_id:v[2],content_profile_id:row.content_profile_id});
  if(active)Object.assign(parent.extras,{Caption:null,Voiceover_Script:"In New York City, the Brooklyn Heights Promenade was born from a highway battle. In the 1940s, Robert Moses planned the BQE straight through Brooklyn Heights; neighbors pushed back. The compromise stacked the expressway in a triple cantilever along the bluff, with a public walkway on top. It shielded the landmark district from traffic and gave everyone sweeping harbor views. That’s why the Promenade exists—and why it’s beloved today."});
  Object.assign(request,{id:v[2],promoted_content_item_id:v[1],production_notes:"origin=autonomous",production_job:{job_id:v[3],step:v[7]}});
  if(active)idea.id="19e05782-2260-4fcb-95fa-45aa616c3b09";
  idea.content_profile_id=row.content_profile_id;request.idea_candidate_id=idea.id;
  const caption=legacyCompletedCaption(row,parent,request,idea);
  assert.ok(caption);
  assert.equal(legacyCompletedEligible({...row,scheduled_post_date:"2027-01-01"}),false);
  assert.equal(legacyCompletedEligible({...row,platform:"TikTok"}),false);
  assert.equal(legacyCompletedEligible({...row,production_approved_at:"date"}),false);
  assert.equal(legacyCompletedCaption(row,parent,{...request,production_job:{...request.production_job,job_id:"changed"}},idea),null);
  if(active)assert.equal(legacyCompletedCaption(row,{...parent,extras:{...parent.extras,Voiceover_Script:"changed"}},request,idea),null);
  const before=JSON.stringify(parent);let writes=0,locked=false;
  const read=async(path,options)=>{
   if(path.startsWith("platform_outputs?output_status"))return [];
   if(path.startsWith("platform_outputs?id=in."))return row.output_caption?[]:[{id:row.id,airtable_record_id:row.airtable_record_id}];
   if(path.startsWith("content_items?")){assert.notEqual(options?.method,"PATCH");return [parent];}
   if(path.startsWith("production_requests?"))return [request];
   if(path.startsWith("idea_candidates?"))return [idea];
   if(path.startsWith("rpc/"))return true;
   if(options?.method==="PATCH"){assert.equal(locked,true);assert.match(path,/updated_at=eq./);assert.ok(path.includes("scheduled_post_date="+(v[6]?"eq."+encodeURIComponent(v[6]):"is.null")));assert.deepEqual(options.body,{output_caption:caption});writes++;Object.assign(row,options.body);return [row];}
   return [row];
  };
  const withLock=async(id,fn)=>{assert.equal(id,row.airtable_record_id);locked=true;try{return await fn();}finally{locked=false;}};
  assert.equal((await recoverCompletedCaptions({read,withLock})).restored,1);
  assert.equal(writes,1);assert.equal(row.scheduled_post_date,v[6]);assert.equal(JSON.stringify(parent),before);
  assert.equal((await recoverCompletedCaptions({read,withLock})).restored,0);
 }
});
