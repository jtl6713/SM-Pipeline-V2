import test from "node:test";
import assert from "node:assert/strict";
import {captionRecoveryEligible,captionRecoverySource,scopedBlankParentCaption,recoverCompletedCaptions} from "./completed-caption-recovery.mjs";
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
