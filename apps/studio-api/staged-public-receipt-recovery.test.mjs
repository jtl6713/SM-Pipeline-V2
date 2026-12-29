import test from "node:test";
import assert from "node:assert/strict";
import { stagedReceiptPatch,runStagedPublicReceiptRecovery,stagedReceiptSource,terminalFbs4BodyCasRequest } from "./staged-public-receipt-recovery.mjs";
import {verifyAuthenticatedInstagramReceipt} from "./exception-recovery-authenticated-receipt.mjs";
import {homeApprovedCalendarCounts} from "./home-approved-calendar-counts.mjs";
import {reconcileExceptionCensus} from "./exception-recovery-counts.mjs";
import {FBS4_SCOPE,verifyExactFbs4Receipt,exactFbs4Patch} from "./fbs4-exact-receipt-3096.mjs";
const now=Date.parse("2026-11-28T15:10:00Z"),id="rec12345678901234",profile="rec12345678901235";
const fixture=()=>({
 entry:{profileId:profile,row:{id:"uuid",airtable_record_id:id,content_profile_id:"p-uuid",content_item_id:"c-uuid",platform:"Instagram",platform_output_type:"Instagram Carousel",output_status:"Approved for Publishing",review_status:"Approved",publish_status:"Publishing",do_not_publish:false,auto_publish_enabled:true,updated_at:new Date(now-1000).toISOString(),error_messages:{IG_Carousel_Published_Media_ID:"123456789"}}},
 source:{profile_id:profile,row:{id,fields:{Content_Profile:[profile],Platform:"Instagram",Platform_Output_Type:"Instagram Carousel",Review_Status:"Approved",Output_Status:"Approved for Publishing",Publish_Status:"Publishing",Do_Not_Publish:false,IG_Carousel_Published_Media_ID:"123456789"}}},
 receipt:{verified_public:true,verified_delivery:true,ownership_verified:true,platform:"Instagram",profile_id:profile,remote_id:"123456789",permalink:"https://www.instagram.com/p/abc/",published_at:new Date(now-2000).toISOString(),checked_at:new Date(now).toISOString(),evidence:"verified"}});
test("only verified exact existing public receipt creates canonical status patch",()=>{
 const {entry,source,receipt}=fixture(),result=stagedReceiptPatch(entry,source,receipt,now);
 assert.equal(result.ok,true);assert.equal(result.body.publish_status,"Published");assert.equal(result.body.ig_carousel_status,"Published");
 assert.equal(result.body.error_messages.SM_3159_Verified_Public_Receipt.provider_writes,0);
 for(const k of ["review_status","do_not_publish","auto_publish_enabled","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","platform_publish_response"])assert.equal(Object.hasOwn(result.body,k),false);
 for(const change of [{verified_public:false},{ownership_verified:false},{remote_id:"999999999"},{profile_id:"wrong"},{checked_at:new Date(now-61000).toISOString()}])
  assert.equal(stagedReceiptPatch(entry,source,{...receipt,...change},now).ok,false);
 entry.row.do_not_publish=true;assert.equal(stagedReceiptPatch(entry,source,receipt,now).ok,false);
});
test("provider GET failure never writes or retries within hour",async()=>{
 const {entry,source,receipt}=fixture();let gets=0,writes=0;const objects=new Map();
 const bucket={get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {ok:true};}};
 const deps={bucket,now:()=>now,rest:async(q,o)=>{if(o?.method==="PATCH")writes++;if(q.includes("publish_status=eq.Publishing")||q.includes("platform=eq.Facebook"))return [];return [{airtable_record_id:id}];},read:async()=>entry,readSource:async()=>source,verifyRemote:async()=>{gets++;return {...receipt,verified_public:false};},lock:async(_,fn)=>fn()};
 assert.equal((await runStagedPublicReceiptRecovery(deps)).status,"unverified_no_write");
 assert.equal((await runStagedPublicReceiptRecovery(deps)).status,"no_eligible_receipt");
 assert.equal(gets,1);assert.equal(writes,0);
});

test("#3096 overdue exact saved receipts take precedence over already published metadata repair",async()=>{
 const {entry,source,receipt}=fixture(),oldId="rec12345678901236",objects=new Map(),queries=[],gets=[];
 const bucket={get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}};
 const deps={bucket,now:()=>now,rest:async(q,o)=>{assert.equal(o?.method,undefined);queries.push(q);if(q.includes("publish_status=eq.Publishing")||q.includes("platform=eq.Facebook"))return [];return q.includes("output_status=eq.Approved%20for%20Publishing")?[{airtable_record_id:id}]:[{airtable_record_id:oldId}];},
 read:async k=>{if(k===id)return entry;return {...entry,row:{...entry.row,airtable_record_id:oldId}};},
 readSource:async k=>k===id?source:{...source,row:{...source.row,id:oldId}},
 verifyRemote:async row=>{gets.push(row.id);return {...receipt,verified_public:false};},lock:async(_,fn)=>fn()};
 assert.equal((await runStagedPublicReceiptRecovery(deps)).status,"unverified_no_write");
 assert.deepEqual(gets,[id]);assert.equal(queries.length,3);assert.ok(queries[2].includes("scheduled_post_date=lte."));
 assert.equal((await runStagedPublicReceiptRecovery(deps)).status,"budget_used");assert.deepEqual(gets,[id]);
});
test("#3096 unavailable or oversized priority census fails closed before provider GET",async()=>{
 for(const bad of [null,Array.from({length:41},()=>({airtable_record_id:id}))]){
  let gets=0,calls=0;
  await assert.rejects(runStagedPublicReceiptRecovery({bucket:{},now:()=>now,rest:async(q)=>{if(q.includes("publish_status=eq.Publishing")||q.includes("platform=eq.Facebook"))return [];calls++;return bad;},read:async()=>null,readSource:async()=>null,verifyRemote:async()=>{gets++;},lock:async(_,fn)=>fn()}),/inventory_unavailable/);
  assert.equal(gets,0);assert.equal(calls,1);
 }
});

const fbNow=Date.parse("2026-12-02T23:30:00Z");
function fbFixture(x=FBS4_SCOPE[0]){
 const fields={Content_Profile:[x.profile],Platform:"Facebook",Platform_Output_Type:"Facebook Reel",FB_Slideshow_Meta_Video_ID:x.video,Platform_Post_ID:x.video};
 return {entry:{profileId:x.profile,row:{id:"uuid",airtable_record_id:x.id,output_number:x.n,content_profile_id:x.uuid,content_item_airtable_id:x.item,platform:"Facebook",platform_output_type:"Facebook Reel",output_status:"Approved for Publishing",review_status:"Approved",publish_status:"Publishing",render_status:"Rendered",publish_method:"Automated",auto_publish_enabled:true,publish_retry_eligible:true,do_not_publish:false,fb_publish_status:"Publishing Slideshow Reel",scheduled_post_date:x.slot,studio_scheduled_at:x.slot,error_messages:{FB_Slideshow_Status:"Reel Processing",FB_Slideshow_Meta_Video_ID:x.video,Platform_Post_ID:x.video,Review_Decision_At:x.approval,Publish_Attempt_Count:1,Studio_Publish_Dispatch_Count:2}}},source:{profile_id:x.profile,row:{id:x.id,fields}}};
}
test("#3096 exact saved FBS4 reads owner, publication phase, permalink, time and page reel membership; no provider writes",async()=>{
 for(const x of FBS4_SCOPE){
  const {entry,source}=fbFixture(x);let calls=[];
  const get=async(url,opts)=>{assert.equal(opts.method,"GET");assert.equal(opts.redirect,"manual");calls.push(url);
   const path=new URL(url).pathname;
   const data=path.endsWith("/video_reels")?{data:[{id:x.video}]}:path.endsWith("/"+x.video)?{id:x.video,status:{video_status:"ready",publishing_phase:{status:"complete"}},permalink_url:"/reel/"+x.video+"/",created_time:x.slot}:{id:"123456789"};
   return {ok:true,status:200,json:async()=>data};};
  const receipt=await verifyExactFbs4Receipt(source.row,{settings:{FACEBOOK_PAGE_ACCESS_TOKEN:"test"},expectedPageId:"123456789",fetcher:get,now:()=>fbNow});
  assert.equal(receipt.verified_public,true);assert.equal(calls.length,3);
  const patch=exactFbs4Patch(entry,source,receipt,fbNow);assert.equal(patch.ok,true);assert.equal(patch.body.fb_publish_status,"Published");assert.equal(patch.body.error_messages.Publish_Attempt_Count,1);
  assert.equal(Object.hasOwn(patch.body,"scheduled_post_date"),false);
  for(const v of [{verified_public:false},{ownership_verified:false},{remote_id:"111111111"},{checked_at:new Date(fbNow-61000).toISOString()}])assert.equal(exactFbs4Patch(entry,source,{...receipt,...v},fbNow).ok,false);
  for(const v of [{publish_hold_reason:"hold"},{do_not_publish:true},{publish_status:"Ready to Schedule"}])assert.equal(exactFbs4Patch({ ...entry,row:{...entry.row,...v}},source,receipt,fbNow).ok,false);
 }
});
test("#3096 processing or wrong page membership cannot mark a Reel published",async()=>{
 const x=FBS4_SCOPE[0],{source}=fbFixture(x);
 for(const state of ["processing","wrong_member"]){
  const fetcher=async(url)=>{const path=new URL(url).pathname;
   const data=path.endsWith("/video_reels")?{data:[{id:"987654321"}]}:path.endsWith("/"+x.video)?{id:x.video,status:{video_status:"ready",publishing_phase:{status:state==="processing"?"in_progress":"complete"}},permalink_url:"/reel/"+x.video,created_time:x.slot}:{id:"123456789"};
   return {ok:true,status:200,json:async()=>data};};
  assert.equal((await verifyExactFbs4Receipt(source.row,{settings:{FACEBOOK_PAGE_ACCESS_TOKEN:"test"},expectedPageId:"123456789",fetcher,now:()=>fbNow})).verified_public,false);
 }
});

test("#3096 future matching saved Reel uses verified source identity, not hard-coded output list",async()=>{
 const old=FBS4_SCOPE[0],x={...old,n:12001,id:"rec12345678901238",item:"rec12345678901239",video:"3456789012345678"};
 const {entry,source}=fbFixture(x);Object.assign(source.row.fields,{Content_Item:[x.item],Output_ID:x.n,Review_Decision_At:x.approval,Scheduled_Post_Date:x.slot,FB_Slideshow_Status:"Reel Processing",Review_Status:"Approved",Output_Status:"Approved for Publishing",Publish_Status:"Publishing"});
 const fetcher=async(url,opts)=>{assert.equal(opts.method,"GET");const path=new URL(url).pathname;
 const data=path.endsWith("/video_reels")?{data:[{id:x.video}]}:path.endsWith("/"+x.video)?{id:x.video,status:{video_status:"ready",publishing_phase:{status:"complete"}},permalink_url:"/reel/"+x.video,created_time:x.slot}:{id:"123456789"};
 return {ok:true,status:200,json:async()=>data};};
 const receipt=await verifyExactFbs4Receipt(source.row,{settings:{FACEBOOK_PAGE_ACCESS_TOKEN:"test"},expectedPageId:"123456789",fetcher,now:()=>fbNow});
 assert.equal(receipt.verified_public,true);
 assert.equal(exactFbs4Patch(entry,source,receipt,fbNow).ok,true);
 // Ordinary first dispatch may have exactly one saved attempt and dispatch.
 // Both independently read source projections must agree before status CAS.
 entry.row.error_messages.Studio_Publish_Dispatch_Count=1;
 assert.equal(exactFbs4Patch(entry,source,receipt,fbNow).ok,false);
 Object.assign(source.row.fields,{Studio_Publish_Dispatch_Count:1,Publish_Attempt_Count:1});
 const first=exactFbs4Patch(entry,source,receipt,fbNow);
 assert.equal(first.ok,true);assert.equal(first.body.error_messages.Studio_Publish_Dispatch_Count,1);
 assert.equal(first.body.error_messages.Publish_Attempt_Count,1);
 assert.equal(Object.hasOwn(first.body,"scheduled_post_date"),false);
 for(const invalid of [0,3,8,null]){
  entry.row.error_messages.Studio_Publish_Dispatch_Count=invalid;
  source.row.fields.Studio_Publish_Dispatch_Count=invalid;
  assert.equal(exactFbs4Patch(entry,source,receipt,fbNow).ok,false);
 }
 entry.row.error_messages.Studio_Publish_Dispatch_Count=1;
 source.row.fields.Studio_Publish_Dispatch_Count=1;
 for(const change of [{Content_Item:["rec12345678901240"]},{Content_Profile:["rec12345678901241"]},{Output_ID:12002},{Scheduled_Post_Date:"2026-12-03T10:00:00Z"},{Review_Decision_At:"2026-12-02T12:00:00Z"},{Platform_Post_ID:"999999999"},{Review_Status:"Rejected"}]){
  assert.equal(exactFbs4Patch(entry,{...source,row:{...source.row,fields:{...source.row.fields,...change}}},receipt,fbNow).ok,false);
 }
});


test("#3096 fast receipt path checks recent exact publications on minute cadence and excludes the published row from Home and QA",async()=>{
 const {entry,source,receipt}=fixture(),objects=new Map();let clock=now,gets=0,writes=0,queries=[];
 entry.row.scheduled_post_date=new Date(now-60000).toISOString();
 const bucket={get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}};
 const deps={bucket,now:()=>clock,accelerated:true,recentOnly:true,
 rest:async(q,o)=>{if(o?.method==="PATCH"){writes++;Object.assign(entry.row,o.body);return [entry.row];}queries.push(q);return q.includes("platform=eq.Facebook")?[]:[{airtable_record_id:id}];},
 read:async()=>structuredClone(entry),readSource:async()=>source,verifyRemote:async()=>{gets++;return receipt;},lock:async(_,fn)=>fn()};
 const result=await runStagedPublicReceiptRecovery(deps);
 assert.equal(result.status,"verified_public_reconciled");assert.equal(gets,1);assert.equal(writes,1);
 assert.equal(queries.length,2);assert.ok(queries.every(q=>q.includes("scheduled_post_date=gte.")));
 const mapped={id,platform:"Instagram",review_status:"Approved",output_status:entry.row.output_status,publish_status:entry.row.publish_status,published_at:entry.row.published_at,platform_post_url:entry.row.platform_post_url,scheduled_post_date:entry.row.scheduled_post_date};
 assert.equal(homeApprovedCalendarCounts([mapped],clock,{includeExceptionIds:true}).past_due,0);
 const raw={id,fields:{Platform:"Instagram",Review_Status:"Approved",Output_Status:"Published",Publish_Status:"Published",Published_At:mapped.published_at,Platform_Post_URL:mapped.platform_post_url,Scheduled_Post_Date:mapped.scheduled_post_date}};
 const qa=reconcileExceptionCensus([raw],()=>mapped,{atMs:clock});assert.equal(qa.totals.approved_past_due,0);assert.equal(qa.exception_items.some(x=>x.categories.includes("approved_past_due")),false);
 clock+=60000;await runStagedPublicReceiptRecovery(deps);assert.equal(gets,1);assert.equal(writes,1);
 const unresolved={...mapped,published_at:null,platform_post_url:null,publish_status:"Publishing",output_status:"Approved for Publishing"};assert.equal(homeApprovedCalendarCounts([unresolved],clock).past_due,1);
});

test("#3096 recent Facebook pending phase rechecks only after two minutes and stops on unknown provider evidence",async()=>{
 const x={...FBS4_SCOPE[0],n:12002,id:"rec12345678901238",item:"rec12345678901239",video:"3456789012345678",slot:"2026-12-02T23:29:00Z"};
 const {entry,source}=fbFixture(x);Object.assign(source.row.fields,{Content_Item:[x.item],Output_ID:x.n,Review_Decision_At:x.approval,Scheduled_Post_Date:x.slot,FB_Slideshow_Status:"Reel Processing",Review_Status:"Approved",Output_Status:"Approved for Publishing",Publish_Status:"Publishing"});
 entry.row.updated_at=x.slot;
 for(const finish of [false,true]){
  const objects=new Map();let clock=fbNow,gets=0,writes=0;
  const bucket={get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}};
  const deps={bucket,now:()=>clock,accelerated:true,recentOnly:true,
   rest:async(q,o)=>{if(o?.method==="PATCH"){writes++;Object.assign(entry.row,o.body);return [entry.row];}return [{airtable_record_id:x.id}];},
   read:async()=>structuredClone(entry),readSource:async()=>source,lock:async(_,fn)=>fn(),
   verifyRemote:async()=>{gets++;return gets===1?{verified_public:false,evidence:"fbs4_exact_video_processing"}:finish?{platform:"Facebook",profile_id:x.profile,remote_id:x.video,account_id:"123456789",permalink:"https://www.facebook.com/reel/"+x.video+"/",published_at:x.slot,checked_at:new Date(clock).toISOString(),verified_public:true,verified_delivery:true,ownership_verified:true,evidence:"owned_page_exact_reel_complete_phase_provider_permalink_time"}:{verified_public:false,evidence:"fbs4_authenticated_provider_unavailable"};}};
  assert.equal((await runStagedPublicReceiptRecovery(deps)).status,"unverified_no_write");assert.equal(gets,1);assert.equal(writes,0);
  clock+=60000;await runStagedPublicReceiptRecovery(deps);assert.equal(gets,1);
  clock+=60000;const final=await runStagedPublicReceiptRecovery(deps);assert.equal(gets,2);
  assert.equal(final.status,finish?"verified_public_reconciled":"unverified_no_write");assert.equal(writes,Number(finish));
  clock+=180000;await runStagedPublicReceiptRecovery(deps);assert.equal(gets,2);
 }
});

test("#3096 stalled Reel candidate requires exact account membership, never a new provider operation",async()=>{
 const {entry,source}=fixture(),media="18119370782139610";
 entry.row.platform_output_type="Instagram Reel";
 entry.row.scheduled_post_date=new Date(now-3600000).toISOString();
 entry.row.error_messages={Platform_Media_ID:media,Publish_Error_Stage:"RESCUE_SKIP",Publish_Error_Message:"skipped: container_in_progress"};
 source.row.fields.Platform_Output_Type="Instagram Reel";
 delete source.row.fields.IG_Carousel_Published_Media_ID;
 source.row.fields.Platform_Media_ID=media;
 const verifiedSource=stagedReceiptSource(entry,source);
 assert.equal(verifiedSource.fields.Platform_Post_ID,media);
 assert.equal(source.row.fields.Platform_Post_ID,undefined);
 const settings={META_GRAPH_API_ACCESS_TOKEN:"fixture"};
 for(const member of [false,true]){
  const objects=new Map();let gets=0,writes=0;
  const bucket={get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}};
  const candidate=structuredClone(entry);
  const deps={bucket,now:()=>now,rest:async(q,o)=>{
   if(o?.method==="PATCH"){writes++;Object.assign(candidate.row,o.body);return [candidate.row];}
   // The exact FBS4 allowlist query has no platform predicate; it is not Instagram inventory.
   if(q.includes("platform=eq.Facebook")||q.startsWith("platform_outputs?airtable_record_id=in.("))return [];
   assert.ok(q.includes("error_messages->>Platform_Media_ID.not.is.null"));
   return [{airtable_record_id:id}];},
   read:async()=>structuredClone(candidate),readSource:async()=>source,lock:async(_,fn)=>fn(),
   verifyRemote:async row=>verifyAuthenticatedInstagramReceipt(row,{settings,expectedAccountId:"123456789",now:()=>now,fetcher:async(url,opts)=>{
    gets++;assert.equal(opts.method,"GET");assert.match(new URL(url).pathname,/\/123456789\/media$/);
    return {ok:true,status:200,json:async()=>({data:member?[{id:media,permalink:"https://www.instagram.com/reel/abc/",timestamp:new Date(now-2000).toISOString(),media_type:"VIDEO"}]:[]})};}})};
  const result=await runStagedPublicReceiptRecovery(deps);
  assert.equal(result.status,member?"verified_public_reconciled":"unverified_no_write");
  assert.equal(gets,1);assert.equal(writes,Number(member));
  assert.equal(source.row.fields.Platform_Post_ID,undefined);
  if(member)assert.equal(candidate.row.error_messages.SM_3159_Verified_Public_Receipt.remote_id,media);
 }
 for(const change of [{platform_output_type:"Instagram Story"},{publish_status:"Ready to Publish"},{do_not_publish:true},{review_status:"Rejected"},
   {error_messages:{...entry.row.error_messages,Platform_Media_ID:"999999999"}},{error_messages:{...entry.row.error_messages,Publish_Error_Message:"different"}}]){
  assert.equal(stagedReceiptSource({...entry,row:{...entry.row,...change}},source),source.row);
 }
 const conflict={...source,row:{...source.row,fields:{...source.row.fields,Platform_Post_ID:"999999999"}}};
 assert.equal(stagedReceiptSource(entry,conflict),conflict.row);
});

test("terminal failed finish with saved Published Reel reconciles exact account-owned evidence only",async()=>{
 const x={...FBS4_SCOPE[0],n:12886,id:"rec12345678901238",item:"rec12345678901239",video:"3456789012345678"};
 const {entry,source}=fbFixture(x),r=entry.row,b=r.error_messages;
 const savedAt=new Date(Date.parse(x.slot)+59000).toISOString(),url="https://www.facebook.com/reel/"+x.video+"/";
 Object.assign(r,{output_status:"Published",publish_status:"Failed",published_at:savedAt,platform_post_url:url,fb_publish_status:"Retry Pending",updated_at:savedAt});
 Object.assign(b,{FB_Slideshow_Status:"Retry Pending",Publish_Error_Stage:"FBS3_FINISH",Publish_Attempt_Count:0,Studio_Publish_Dispatch_Count:1});
 Object.assign(source.row.fields,{Content_Item:[x.item],Output_ID:x.n,Review_Decision_At:x.approval,Scheduled_Post_Date:x.slot,
  FB_Slideshow_Status:"Retry Pending",FB_Publish_Status:"Retry Pending",Publish_Error_Stage:"FBS3_FINISH",Review_Status:"Approved",
  Output_Status:"Published",Publish_Status:"Failed",Published_At:savedAt,Platform_Post_URL:url,Publish_Attempt_Count:0,Studio_Publish_Dispatch_Count:1});
 let reads=0;
 const fetcher=async(url,opts)=>{
  assert.equal(opts.method,"GET");reads++;
  const path=new URL(url).pathname;
  const data=path.endsWith("/video_reels")?{data:[{id:x.video}]}:path.endsWith("/"+x.video)?{
    id:x.video,status:{video_status:"ready",publishing_phase:{status:"complete"}},permalink_url:"/reel/"+x.video+"/",created_time:x.slot}:{id:"123456789"};
  return {ok:true,status:200,json:async()=>data};
 };
 const receipt=await verifyExactFbs4Receipt(source.row,{settings:{FACEBOOK_PAGE_ACCESS_TOKEN:"test"},expectedPageId:"123456789",fetcher,now:()=>fbNow});
 assert.equal(reads,3);assert.equal(receipt.verified_public,true);
 const p=exactFbs4Patch(entry,source,receipt,fbNow);
 assert.equal(p.ok,true);assert.equal(p.body.published_at,savedAt);assert.equal(p.body.platform_post_url,url);
 assert.equal(p.body.publish_status,"Published");assert.equal(p.body.fb_publish_status,"Published");
 assert.equal(p.body.error_messages.Publish_Attempt_Count,0);assert.equal(p.body.error_messages.Studio_Publish_Dispatch_Count,1);
 assert.equal(p.body.error_messages.SM_3159_Verified_Public_Receipt.provider_published_at,x.slot);
 assert.equal(p.body.error_messages.SM_3159_Verified_Public_Receipt.provider_writes,0);
 for(const k of ["review_status","do_not_publish","auto_publish_enabled","scheduled_post_date","studio_scheduled_at","publish_next_retry_at"])assert.equal(Object.hasOwn(p.body,k),false);
 for(const v of [{do_not_publish:true},{publish_hold_reason:"owner hold"},{published_at:null},{platform_post_url:"https://www.facebook.com/reel/999999999/"},{publish_status:"Publishing"}]){
   assert.equal(exactFbs4Patch({...entry,row:{...r,...v}},source,receipt,fbNow).ok,false);
 }
 for(const v of [{verified_public:false},{ownership_verified:false},{remote_id:"999999999"},{checked_at:new Date(fbNow-61000).toISOString()}])
   assert.equal(exactFbs4Patch(entry,source,{...receipt,...v},fbNow).ok,false);
 for(const v of [{Publish_Error_Stage:"FBS3_START"},{Platform_Post_ID:"999999999"},{Published_At:x.slot},{Studio_Publish_Dispatch_Count:2}])
   assert.equal(exactFbs4Patch(entry,{...source,row:{...source.row,fields:{...source.row.fields,...v}}},receipt,fbNow).ok,false);
 const objects=new Map(),queries=[];let writes=0,gets=0;
 const bucket={get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}};
 const deps={bucket,now:()=>fbNow,rest:async(q,o)=>{if(o?.method==="PATCH"){writes++;Object.assign(r,o.body);return [r];}
  queries.push(q);return q.includes("output_status.eq.Published,publish_status.eq.Failed")?[{airtable_record_id:x.id}]:[];},
  read:async()=>structuredClone(entry),readSource:async()=>source,verifyRemote:async()=>{gets++;return receipt;},lock:async(_,fn)=>fn()};
 const result=await runStagedPublicReceiptRecovery(deps);
 assert.equal(result.status,"verified_public_reconciled");assert.equal(writes,1);assert.equal(gets,1);
 assert.equal(queries.length,2);assert.equal(r.published_at,savedAt);
});

test("oversized terminal Reel bag uses exactly one body CAS, preserves all evidence and never replays",async()=>{
 const x={...FBS4_SCOPE[0],n:12886,id:"rec12345678901238",item:"rec12345678901239",video:"3456789012345678"};
 const {entry,source}=fbFixture(x),r=entry.row,b=r.error_messages;
 const savedAt=new Date(Date.parse(x.slot)+59000).toISOString(),url="https://www.facebook.com/reel/"+x.video+"/";
 for(const key of ["id","airtable_record_id","output_number","content_item_id","content_profile_id","content_item_airtable_id","platform","platform_output_type","output_status","publish_status","review_status","render_status","publish_method","auto_publish_enabled","publish_retry_eligible","do_not_publish","test_run_id","publish_hold_reason","publish_hold_set_at","publish_hold_released_at","fb_publish_status","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","publish_next_retry_at","updated_at","error_messages","platform_publish_response","asset_set_revision","final_file_url","publish_asset_url","studio_preview_url","platform_publish_response_text","publish_hold_source","publish_hold_release_actor"])if(!Object.hasOwn(r,key))r[key]=null;
 Object.assign(r,{id:"41111111-1111-4111-8111-111111111111",content_item_id:"22222222-2222-4222-8222-222222222222",output_status:"Published",publish_status:"Failed",published_at:savedAt,platform_post_url:url,fb_publish_status:"Retry Pending",updated_at:savedAt});
 Object.assign(b,{FB_Slideshow_Status:"Retry Pending",Publish_Error_Stage:"FBS3_FINISH",Publish_Attempt_Count:0,Studio_Publish_Dispatch_Count:1,large_history:"history ".repeat(4000)});
 Object.assign(source.row.fields,{Content_Item:[x.item],Output_ID:x.n,Review_Decision_At:x.approval,Scheduled_Post_Date:x.slot,
  FB_Slideshow_Status:"Retry Pending",FB_Publish_Status:"Retry Pending",Publish_Error_Stage:"FBS3_FINISH",Review_Status:"Approved",
  Output_Status:"Published",Publish_Status:"Failed",Published_At:savedAt,Platform_Post_URL:url,Publish_Attempt_Count:0,Studio_Publish_Dispatch_Count:1});
 const receipt={platform:"Facebook",profile_id:x.profile,remote_id:x.video,account_id:"123456789",permalink:url,published_at:x.slot,checked_at:new Date(fbNow).toISOString(),verified_public:true,verified_delivery:true,ownership_verified:true,evidence:"owned_page_exact_reel_complete_phase_provider_permalink_time"};
 const patch=exactFbs4Patch(entry,source,receipt,fbNow);assert.ok(patch.ok);
 const cas=terminalFbs4BodyCasRequest(r,patch);
 assert.ok(cas);assert.deepEqual(cas.p_expected.error_messages,b);assert.equal(cas.p_receipt.provider_writes,0);
 for(const invalid of [{platform:"Instagram"},{publish_status:"Publishing"},{error_messages:{...b,Publish_Error_Stage:"FBS3_START"}}])assert.equal(terminalFbs4BodyCasRequest({...r,...invalid},patch),null);
 const incomplete={...r};delete incomplete.publish_hold_reason;assert.equal(terminalFbs4BodyCasRequest(incomplete,patch),null);
 assert.equal(terminalFbs4BodyCasRequest({...r,error_messages:{...b,large_history:"x".repeat(270000)}},patch),null);
 const objects=new Map();let gets=0,posts=0,patches=0;
 const bucket={get:async k=>objects.has(k)?{text:async()=>objects.get(k)}:null,put:async(k,v)=>{if(objects.has(k))return null;objects.set(k,v);return {};}};
 const deps={bucket,now:()=>fbNow,rest:async(q,o)=>{
  if(o?.method==="PATCH"){patches++;throw Error("unsafe selector");}
  if(o?.method==="POST"){posts++;assert.equal(q,"rpc/studio_4874_fbs4_terminal_receipt_cas");assert.deepEqual(o.body,cas);Object.assign(r,patch.body);return [{id:r.id}];}
  return q.includes("output_status.eq.Published,publish_status.eq.Failed")?[{airtable_record_id:x.id}]:[];
 },read:async()=>structuredClone(entry),readSource:async()=>source,verifyRemote:async()=>{gets++;return receipt;},lock:async(_,fn)=>fn()};
 const out=await runStagedPublicReceiptRecovery(deps);
 assert.equal(out.status,"verified_public_reconciled");assert.equal(posts,1);assert.equal(patches,0);assert.equal(gets,1);
 assert.equal(r.error_messages.large_history,b.large_history);assert.equal(r.published_at,savedAt);
 await runStagedPublicReceiptRecovery(deps);assert.equal(posts,1);assert.equal(gets,1);
});
