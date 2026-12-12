import test from "node:test";
import assert from "node:assert/strict";
import {resumeMiamiFanout4522} from "./miami-fanout-recovery-4522.mjs";
test("exact recovery requires deployed capability, never repeats reservation and never approves",async()=>{
 const saved=new Map(),calls=[];
 const bucket={get:async k=>saved.get(k),put:async(k,v,o)=>{if(o?.onlyIf&&saved.has(k))return null;saved.set(k,v);return {etag:"1"};}};
 const reason="Recovery fanout requires separate safety verification before publishing.";
 const read=async path=>{
   const first=path.includes("recUnP9FmzQoYQfVK")||path.includes("recaE609lSwD9Lq6F");
   const request=first?"recUnP9FmzQoYQfVK":"recvKu5Atft7gLJlM";
   if(path.startsWith("production_requests"))return [{promoted_content_item_id:request,request_status:"Promoted",variant_status:"Ready",variant_manifest:{complete:true},production_job:{step:"done"}}];
   if(path.startsWith("platform_outputs"))return [{airtable_record_id:first?"recaE609lSwD9Lq6F":"recFVNiNB1x5PHNhS",output_number:first?11793:11811,content_item_id:request,platform:"Facebook",platform_output_type:"Facebook Photo Set",output_status:"Ready for Review",render_status:"Native Photo Route",review_status:"Pending Review",publish_status:"Not Ready",do_not_publish:true,publish_hold_source:"pipeline",publish_hold_reason:reason,error_messages:{Publish_Hold_Reason:reason},auto_publish_enabled:false,selected_clip_count:8,selected_assets:{authority:"studio_owner_uploaded_exact_source",production_request_record_id:request,selected_clips:Array(8).fill({})}}];
   return [];
 };
 const resume=async id=>{calls.push(id);return {accepted:true}};
 assert.equal((await resumeMiamiFanout4522({read,bucket,resume,runnerReady:async()=>false})).skipped,"protected_runner_not_ready");
 assert.equal(calls.length,0);
 assert.equal((await resumeMiamiFanout4522({read,bucket,resume,runnerReady:async()=>true})).results.length,2);
 assert.equal((await resumeMiamiFanout4522({read,bucket,resume,runnerReady:async()=>true})).results.length,0);
 assert.deepEqual(calls,["recUnP9FmzQoYQfVK","recvKu5Atft7gLJlM"]);
});
