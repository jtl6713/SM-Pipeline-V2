import { youtubeShortMusicReleaseIssue } from "./youtube-shorts-music-policy.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {commitFinishedVideoImmediate} from "./finished-video-immediate-release.mjs";
import fs from "node:fs";
import vm from "node:vm";

const id="rec12345678901234",profile="rec12345678901235",content="rec12345678901236";
function fixture(){
 const row={id:"uuid",airtable_record_id:id,updated_at:"2026-12-17T15:00:00Z",do_not_publish:false,
  platform:"Instagram",content_profiles:{airtable_record_id:profile},content_items:{airtable_record_id:content},error_messages:{existing:"preserved"}};
 const current={id,fields:{Platform:"Instagram",Content_Profile:[profile],Content_Item:[content]}};
 const fields={Review_Status:"Approved",Output_Status:"Approved for Publishing",Publish_Status:"Ready to Publish",Publish_Method:"Automated",
  Auto_Publish_Enabled:true,Review_Decision_At:"2026-12-17T15:00:00Z",Scheduled_Post_Date:"2026-12-17T15:00:00Z",Review_Notes:"authorized"};
 let writes=0,conflict=false;
 const rest=async(path,opts)=>{
  if(!opts?.method)return [structuredClone(row)];
  writes++;assert.match(path,/updated_at=eq\./);assert.equal(opts.body.error_messages.existing,"preserved");
  if(conflict)return [];
  return [{id:row.id,airtable_record_id:id,...opts.body}];
 };
 return {row,current,fields,rest,get writes(){return writes;},set conflict(x){conflict=x;},run(){return commitFinishedVideoImmediate({rest,id,readCurrent:async()=>current,guard:async()=>true,makeFields:async()=>fields});}};
}
test("immediate completed video uses output revision CAS and preserves bag",async()=>{const x=fixture();const r=await x.run();assert.equal(r.id,id);assert.equal(x.writes,1);});
test("changed canonical revision cannot release",async()=>{const x=fixture();x.conflict=true;await assert.rejects(x.run(),/cas_unconfirmed/);assert.equal(x.writes,1);});
test("hold, provider evidence, prior schedule or attempt fails closed",async()=>{
 for(const change of [{publish_hold_reason:"hold"},{scheduled_post_date:"2026-12-17T14:00:00Z"},
   {error_messages:{IG_Story_Container_ID:"existing"}},{error_messages:{Publish_Attempt_Count:1}},
   {platform_publish_response:{ok:true}},{do_not_publish:true}]){
   const x=fixture();Object.assign(x.row,change);await assert.rejects(x.run(),/existing_state_unverified/);assert.equal(x.writes,0);
 }
});
test("changed owner, profile, or authorization does not write",async()=>{
 const x=fixture();x.current.fields.Content_Profile=["rec99999999999999"];
 await assert.rejects(x.run(),/owner_changed/);assert.equal(x.writes,0);
 const y=fixture();await assert.rejects(commitFinishedVideoImmediate({rest:y.rest,id,readCurrent:async()=>y.current,guard:async()=>false,makeFields:async()=>y.fields}),/owner_changed/);assert.equal(y.writes,0);
});
test("only the verified finished-video immediate path avoids calendar authority",async()=>{
 const source=fs.readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
 const start=source.indexOf("export async function approveOutputRecordForPublishing(");
 const end=source.indexOf("/*__STUDIO_WORKER_END:approveOutputRecordForPublishing__*/",start);
 let immediate=0,calendar=0;
 const row={id,fields:{Platform:"Instagram",Output_Status:"Ready for Review",Content_Profile:[profile],Content_Item:[content]}};
 const ctx={youtubeShortMusicReleaseIssue,withOutputApprovalLock:async(_bucket,_id,fn)=>fn(),airtableFetch:async()=>row,f:(r,k)=>r.fields[k],
  renderingReviewHoldPresent:()=>false,studioOutputReadyForPublishApproval:()=>true,studioWriteSource:()=>"supabase",studioSupabaseConfigured:()=>true,
  commitFinishedVideoImmediate:async opts=>{immediate++;assert.equal(await opts.guard(row),true);return row;},
  studioOutputIsNativePhoto:()=>false,scheduleReservationAuthorityEnabled:()=>true,
  scheduleReservationLaneEnabled:()=>true,studioApproveOutputRecordAtomic:async()=>{calendar++;return row;}};
 vm.runInNewContext(source.slice(start,end).replace("export async function","async function"),ctx);
 const guard=async()=>true,note="Finished Video Publish Now authorization "+id;
 await ctx.approveOutputRecordForPublishing({STUDIO_MEDIA:{},AIRTABLE_OUTPUT_TABLE_ID:"output"},row,note,"stamp",{publish_now:true,scheduled_post_date:"immediate"},{finishedVideoImmediate:true,finishedDestinationGuard:guard});
 assert.equal(immediate,1);assert.equal(calendar,0);
 await ctx.approveOutputRecordForPublishing({STUDIO_MEDIA:{},AIRTABLE_OUTPUT_TABLE_ID:"output"},row,note,"stamp",{}, {profile:{id:profile},finishedVideoImmediate:true,finishedDestinationGuard:guard});
 assert.equal(calendar,1);
});
