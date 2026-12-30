import test from "node:test";
import assert from "node:assert/strict";
import {verifiedPendingVariantHandoff,mayYieldReadyVariantTurn,scheduledPhotoPromotionOptions} from "./ready-production-short-turn.mjs";
import {readFileSync} from "node:fs";
const id=n=>"rec"+String(n).padStart(14,"0"),request=id(1);
const expected=[
 {transfer_id:"one",asset:{id:"src1",google_drive_file_id:"source1",media_asset_record_id:id(30)},ratio:"9:16"},
 {transfer_id:"two",asset:{id:"src2",google_drive_file_id:"source2",media_asset_record_id:id(31)},ratio:"9:16"},
 {transfer_id:"three",asset:{id:"src1",google_drive_file_id:"source1",media_asset_record_id:id(30)},ratio:"16:9"}
];
const rows=expected.map((e,i)=>({id:id(i+10),fields:{Transfer_ID:e.transfer_id,Production_Request_Record_ID:request,
 Source_Asset_ID:e.asset.id,Source_Drive_File_ID:e.asset.google_drive_file_id,Source_Media_Asset:[e.asset.media_asset_record_id],Aspect_Ratio:e.ratio,Asset_Kind:"Platform Variant",Transfer_Status:i===0?"Ready":"Pending",
 ...(i===0?{Drive_File_ID:"drive",Generated_Media_Asset:[id(20)]}:{} )}}));
const verify=(r=rows,e=expected,ratios=["9:16"],status="Preparing")=>verifiedPendingVariantHandoff(request,e,r,ratios,status);
test("complete exact durable pending crop family yields only once",()=>{
 assert.equal(verify(),true);
 const reconciled={durable_pending_variant_queue:verify()};
 assert.equal(mayYieldReadyVariantTurn({firstVariantTurn:true},reconciled),true);
 assert.equal(mayYieldReadyVariantTurn({firstVariantTurn:false},reconciled),false);
 assert.equal(mayYieldReadyVariantTurn(null,reconciled),false);
 assert.equal(mayYieldReadyVariantTurn({firstVariantTurn:true},{}),false);
});
test("partial, duplicate, foreign, failed, terminal, or unverified crops never yield",()=>{
 assert.equal(verify([]),false);
 assert.equal(verify(rows.slice(0,2)),false);
 assert.equal(verify([rows[0],rows[1],rows[1]]),false);
 assert.equal(verify(rows,expected,["1:1"]),false);
 assert.equal(verify(rows,expected,["9:16"],"Error"),false);
 for(const patch of [{Production_Request_Record_ID:id(99)},{Source_Asset_ID:"different"},{Aspect_Ratio:"4:5"},
   {Asset_Kind:"Master Original"},{Source_Drive_File_ID:"different"},{Source_Media_Asset:[id(99)]},{Test_Run_ID:"test"},{Transfer_Status:"Error"},{Transfer_Status:"Processing"},{Transfer_Status:"Unknown"}]){
  const changed=rows.map((r,i)=>i===1?{...r,fields:{...r.fields,...patch}}:r);
  assert.equal(verify(changed),false,JSON.stringify(patch));
 }
 assert.equal(verify(rows.map((r,i)=>i===0?{...r,fields:{...r.fields,Drive_File_ID:""}}:r)),false);
 assert.equal(verify(rows.map((r,i)=>i===0?{...r,fields:{...r.fields,Generated_Media_Asset:[]}}:r)),false);
});
test("a Processing row must have a current claim before yielding to its assigned drain",()=>{
 const now=Date.parse("2026-12-30T17:00:00Z");
 const withClaim=stamp=>rows.map((r,i)=>i===1?{...r,fields:{...r.fields,Transfer_Status:"Processing",Last_Attempt_At:new Date(stamp).toISOString()}}:r);
 assert.equal(verifiedPendingVariantHandoff(request,expected,withClaim(now-1000),["9:16"],"Preparing",now),true);
 assert.equal(verifiedPendingVariantHandoff(request,expected,withClaim(now-90000),["9:16"],"Preparing",now),false);
});
test("pending extra crop alone is not a required-plan wait",()=>{
 const complete=rows.map((r,i)=>i===1?{...r,fields:{...r.fields,Transfer_Status:"Ready",Drive_File_ID:"drive2",Media_Asset_Record_ID:id(21)}}:r);
 assert.equal(verify(complete),false);
});
test("one I4 readback is internal, scoped to the governed photo route; ordinary and historical approvals retain polling",()=>{
 assert.deepEqual(scheduledPhotoPromotionOptions({shortReadback:true},{ids:[id(2)]}),{deferPendingReadback:true});
 for(const [turn,route] of [[null,{}],[{shortReadback:false},{}],[{shortReadback:true},null]])assert.deepEqual(scheduledPhotoPromotionOptions(turn,route),{});
 const w2=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
 assert.match(w2,/const shortReadback=internalOptions\.deferPendingReadback===true && !reserveStamp/);
 assert.match(w2,/shortReadback \? 1 : autonomousSubmit \? 24 : 3/);
 assert.match(w2,/if \(!shortReadback\) ideaRecord = await waitForPromotionResult/);
 assert.match(w2,/if \(deferDurableQueue && reconciled\.durable_pending_variant_queue === true\)\s*return/);
 const w6=readFileSync(new URL("./worker-functions-06.mjs",import.meta.url),"utf8");
 assert.match(w6,/mayYieldReadyVariantTurn\(options\.readyAdmissionTurn,reconciled\)\)\s*return \{waiting:true,waiting_reason:"variants_still_preparing"/);
 assert.match(w6,/=== "Submitted" && \(!promotionOptions\.deferPendingReadback \|\| resent\)/);
 const w4=readFileSync(new URL("./worker-functions-04.mjs",import.meta.url),"utf8");
 assert.match(w4,/readyAdmissionTurn:\{firstVariantTurn:lease\.job\.prior_stage!=="waiting_variants",shortReadback:true\}/);
});
