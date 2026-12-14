import test from "node:test";
import assert from "node:assert/strict";
import {captionRecoveryEligible,captionRecoverySource,captionAuthoringEligible,recoverCompletedCaptions} from "./completed-caption-recovery.mjs";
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


test("author missing automatic copy with exact market, source, fanout and immutable render",async()=>{
 const {row,parent,request,idea}=fixture();
 parent.extras.Caption=null;parent.content_title="Astoria’s Two Bridge Giants";parent.airtable_record_id="rec12345678901235";
 request.airtable_record_id="rec12345678901236";request.updated_at=parent.updated_at;request.master_assets=[{caption:"Astoria Park"}];
 request.production_job.step="render";idea.updated_at=parent.updated_at;idea.production_source="idea";
 assert.equal(captionAuthoringEligible(row,parent,request,idea),true);
 assert.equal(captionAuthoringEligible(row,parent,request,{...idea,production_mode:"manual"}),false);
 assert.equal(captionAuthoringEligible(row,parent,{...request,publish_status:{Caption_Mode:"Force exact"}},idea),false);
 const profile={id:row.content_profile_id,market_name:"New York City",active:true};
 let calls=0,writes=0,full=true,lock=false,changed=false;
 const read=async(path,opts)=>{
   if(path.startsWith("platform_outputs?output_status"))return row.output_caption?[]:[{id:row.id,airtable_record_id:row.airtable_record_id}];
   if(path.startsWith("content_items?"))return [parent];
   if(path.startsWith("production_requests?"))return [changed?{...request,updated_at:"changed"}:request];
   if(path.startsWith("idea_candidates?"))return [idea];
   if(path.startsWith("content_profiles?"))return [profile];
   if(path.startsWith("rpc/"))return full;
   if(opts?.method==="PATCH"){assert.equal(lock,true);assert.deepEqual(opts.body,{output_caption:"Two bridges, one beautiful Astoria waterfront."});writes++;Object.assign(row,opts.body);return [row];}
   return [row];
 };
 const withLock=async(id,fn)=>{lock=true;try{return await fn();}finally{lock=false;}};
 const authorCaption=async({profile:p})=>{assert.equal(p.market_name,"New York City");calls++;return "Two bridges, one beautiful Astoria waterfront.";};
 full=false;
 assert.equal((await recoverCompletedCaptions({read,withLock,authorCaption})).restored,0);assert.equal(calls,0);
 full=true;
 const result=await recoverCompletedCaptions({read,withLock,authorCaption:async args=>{const caption=await authorCaption(args);changed=true;return caption;}});
 assert.equal(result.restored,0);assert.equal(writes,0);
 changed=false;
 assert.equal((await recoverCompletedCaptions({read,withLock,authorCaption})).restored,1);
 assert.equal(writes,1);assert.equal(row.remotion_job_id,"original");
 assert.equal((await recoverCompletedCaptions({read,withLock,authorCaption})).restored,0);
});
