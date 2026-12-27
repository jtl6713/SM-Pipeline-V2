import test from "node:test";
import assert from "node:assert/strict";
import {retireFactoryOutput,FACTORY_RETIRE_RECEIPT} from "./factory-owner-retirement.mjs";
const id="rec12345678901234", profile="rec12345678901235", actor="rec12345678901236";
const uuid="d52f1fc4-6820-4a78-80f5-947854a1ef48", puid="3d0d5221-9e53-4513-972c-67b70963a97d", parent="39e596a3-df75-4cd3-91cc-80ad2e49dd6a";
const now="2026-12-27T13:00:00.000Z";
function fixture(overrides={},detailOverrides={}){
 const row={id:uuid,airtable_record_id:id,output_number:5438,content_item_id:parent,content_profile_id:puid,platform:"Facebook",platform_output_type:"Facebook Photo Set",output_status:"Ready for Review",review_status:"Review Sent",publish_status:"Not Ready",render_status:"Native Photo Route",updated_at:"2026-12-21T16:24:52.477Z",do_not_publish:true,auto_publish_enabled:false,publish_retry_eligible:false,scheduled_post_date:null,studio_scheduled_at:null,youtube_scheduled_publish_at:null,published_at:null,platform_post_url:null,publish_next_retry_at:null,production_approved_at:null,publish_hold_set_at:null,publish_hold_reason:null,publish_hold_source:null,test_run_id:null,remotion_job_id:null,youtube_stage:null,tiktok_draft_status:null,...overrides};
 const detail={airtable_record_id:id,error_messages:{CreativeNote:"keep"},platform_publish_response:null,platform_publish_response_text:null,...detailOverrides};
 const calls=[];let wrote=0, after=structuredClone(row);
 const args={id,payload:{kind:"output",reason:"Redundant creative, keep original history",request_id:"109e7310-af02-4ea5-ae9d-6ee47f392509",confirm_retirement:true},authorization:{authenticated:true,authorized:true,user:{record_id:actor},authorized_profile_ids:[profile],permissions:{outputs_review:true,publishing_control:true}},now:()=>now,withLock:async(key,fn)=>{assert.equal(key,id);return fn();},verifyFence:async()=>true,verifyLane:async()=>true,rest:async(path,opt)=>{
   calls.push([path,opt]);assert.match(path,/platform_outputs\?(airtable_record_id|id)=eq\./);
   if(opt?.method==="PATCH"){wrote++;assert.deepEqual(Object.keys(opt.body).sort(),["error_messages","output_status","updated_at"]);assert.match(path,/do_not_publish=eq.true/);assert.match(path,/updated_at=eq\./);assert.match(path,/published_at=is.null/);after={...row,...opt.body};return [{id:uuid}];}
   if(wrote)return [after];
   if(path.includes("parent:content_items"))return [{...after,parent:{id:parent,content_profile_id:puid},profile:{id:puid,airtable_record_id:profile}}];
   return [detail];
 }};
 return {args,calls,writes:()=>wrote,after:()=>after};
}
test("approved editorial retirement preserves history, hold, media references and other statuses; exact four calls",async()=>{
 let f=fixture();let r=await retireFactoryOutput(f.args);assert.equal(r.verified,true);assert.equal(f.calls.length,4);assert.equal(f.writes(),1);assert.equal(f.after().output_status,"Skipped");assert.equal(f.after().do_not_publish,true);assert.equal(f.after().auto_publish_enabled,false);assert.equal(f.after().error_messages.CreativeNote,"keep");assert.equal(r.receipt.actor_record_id,actor);assert.equal(r.receipt.publishing_authorized,false);
});
test("invalid reason, missing affirmative consent, missing permission perform zero DB calls",async()=>{
 for(const change of [{reason:""},{confirm_retirement:false}]){let f=fixture();Object.assign(f.args.payload,change);await assert.rejects(retireFactoryOutput(f.args));assert.equal(f.calls.length,0);}
 let f=fixture();f.args.authorization.permissions.publishing_control=false;await assert.rejects(retireFactoryOutput(f.args));assert.equal(f.calls.length,0);
});
test("foreign profile, published, scheduled, armed or active rendering fail before detail",async()=>{
 for(const change of [{output_status:"Published"},{scheduled_post_date:now},{auto_publish_enabled:true},{remotion_job_id:"active"},{publish_status:"Publishing"},{publish_retry_eligible:true},{publish_hold_reason:"review hold"}]){let f=fixture(change);await assert.rejects(retireFactoryOutput(f.args));assert.equal(f.calls.length,1);assert.equal(f.writes(),0);}
 let f=fixture();f.args.authorization.authorized_profile_ids=[];await assert.rejects(retireFactoryOutput(f.args));assert.equal(f.calls.length,1);
});
test("saved provider or dispatch evidence, first send fence and reservation block mutation",async()=>{
 for(const d of [{error_messages:{Studio_Publish_Dispatch_Count:2}},{platform_publish_response:{id:"abc"}},{error_messages:{Provider_Receipt:{id:"x"}}}]){let f=fixture({},d);await assert.rejects(retireFactoryOutput(f.args));assert.equal(f.writes(),0);assert.equal(f.calls.length,2);}
 for(const k of ["verifyFence","verifyLane"]){let f=fixture();f.args[k]=async()=>false;await assert.rejects(retireFactoryOutput(f.args));assert.equal(f.writes(),0);}
});
test("already skipped receipt is idempotent and cannot be overwritten",async()=>{
 let f=fixture();const r=await retireFactoryOutput(f.args);
 let retry=fixture({output_status:"Skipped"},{error_messages:{[FACTORY_RETIRE_RECEIPT]:r.receipt}});
 const out=await retireFactoryOutput(retry.args);assert.equal(out.already_retired,true);assert.equal(retry.writes(),0);
 retry.args.payload.reason="Different reason";await assert.rejects(retireFactoryOutput(retry.args));assert.equal(retry.writes(),0);
});
test("CAS conflict does not retry or report completion",async()=>{let f=fixture();const base=f.args.rest;f.args.rest=async(path,opt)=>opt?.method==="PATCH"?[]:base(path,opt);await assert.rejects(retireFactoryOutput(f.args),/not confirmed/);assert.equal(f.calls.length,2);});
