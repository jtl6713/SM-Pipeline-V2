import test from "node:test";
import assert from "node:assert/strict";
import {finishedVideoTikTokDraftDelivered as delivered} from "./az-finished-staging.mjs";
const request="rec12345678901234";
const make=()=>({id:"rec12345678901235",fields:{Platform:"TikTok",Studio_Output_Type:"Video Draft",
 Publish_Status:"Manual Publish Required",Review_Notes:"Finished Video Publish Now authorization "+request,
 TikTok_Draft_Publish_ID:"v_inbox_url~exact",TikTok_Draft_Delivered_At:"2026-12-17T15:24:55Z",
 TikTok_Draft_Response_JSON:JSON.stringify({ok:true,status:"SEND_TO_USER_INBOX",draft_delivered:true,publish_id:"v_inbox_url~exact"})}});
test("exact confirmed inbox draft completes delivery without asserting public publication",()=>{
 const r=make();assert.equal(delivered(r,request),true);assert.equal(r.fields.Publish_Status,"Manual Publish Required");
});
test("unknown, mismatched and unauthorized drafts do not complete delivery",()=>{
 for(const [key,value] of [["TikTok_Draft_Publish_ID","different"],["TikTok_Draft_Delivered_At",null],
  ["Review_Notes",""],["Studio_Output_Type","Reel"],["TikTok_Draft_Response_JSON","{}"],
  ["Publish_Status","Ready to Publish"]]){const r=make();r.fields[key]=value;assert.equal(delivered(r,request),false);}
 const r=make();assert.equal(delivered(r,"rec99999999999999"),false);
});
