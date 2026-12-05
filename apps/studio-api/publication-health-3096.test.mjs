import test from "node:test";
import assert from "node:assert/strict";
import {
  nextPastDueHealth,
  recordPastDueHealth,
  recordGalleryHealth,
  readPublicationHealth,
  homePastDueDeskPayload,
  postHomePastDueDeskIncident,
} from "./publication-health-3096.mjs";
const scope="rec12345678901234,rec12345678901235",start=Date.parse("2026-12-03T06:00:00Z"),min=60000;
const h=(t,n=2,s=scope)=>({scope:s,observedAt:start+t*min,homePastDueCount:n});
test("5-minute verified continuous nonzero samples alarm (one light-cron cycle), zero clears; gaps and partial scopes cannot qualify",()=>{
 let p=null;
 for(let t=0;t<=5;t+=5){p=nextPastDueHealth(p,h(t),start+t*min);assert.equal(p.status,t<5?"watch":"alarm");}
 assert.equal(nextPastDueHealth(p,h(5),start+5*min),null);
 p=nextPastDueHealth(p,h(10,0),start+10*min);assert.equal(p.status,"clear");
 // After clear, a new nonzero streak starts at watch (not continuing the old positiveSince).
 p=nextPastDueHealth(p,h(15),start+15*min);assert.equal(p.status,"watch");
 // Partial scope cannot qualify as the global Past Due alarm sample.
 assert.equal(nextPastDueHealth(p,h(20,1,"rec12345678901234"),start+20*min).status,"watch");
 // Gap beyond MAX_GAP drops the continuous streak.
 assert.equal(nextPastDueHealth(p,h(20),start+35*min),null);
 assert.equal(nextPastDueHealth(p,{...h(20),homePastDueCount:null},start+20*min),null);
});
function bucket(){
 const data=new Map();let seq=0;
 return {get:async key=>{const x=data.get(key);return x?{etag:x.etag,json:async()=>JSON.parse(x.value)}:null},put:async(key,value,opts)=>{const x=data.get(key);if(x?opts.onlyIf.etagMatches!==x.etag:opts.onlyIf.etagDoesNotMatch!=="*")return null;const etag=String(++seq);data.set(key,{etag,value});return {etag}}};
}
test("durable alert fires once after one light-cron cycle; gallery receipt block exposed only to matching scope and stale data never says healthy",async()=>{
 const b=bucket(),alarms=[];
 for(let t=0;t<=10;t+=5)await recordPastDueHealth(b,h(t),{now:start+t*min,alarm:e=>alarms.push(e)});
 assert.equal(alarms.length,1);assert.equal(alarms[0].count,2);
 await recordGalleryHealth(b,{status:"blocked",reason:"previous_gallery_receipt_unverified"},start+10*min);
 const read=await readPublicationHealth(b,scope.split(","),start+10*min);
 assert.equal(read.pastDue.status,"alarm");assert.equal(read.gallery.reason,"previous_gallery_receipt_unverified");
 assert.equal(await readPublicationHealth(b,[scope.split(",")[0]],start+10*min),null);
 assert.equal((await readPublicationHealth(b,scope.split(","),start+25*min)).pastDue.status,"unknown");
 assert.equal((await readPublicationHealth(b,scope.split(","),start+25*min)).gallery.status,"unknown");
 await recordPastDueHealth(b,h(15,0),{now:start+15*min,alarm:e=>alarms.push(e)});
 assert.equal((await readPublicationHealth(b,scope.split(","),start+15*min)).pastDue.status,"clear");
 assert.equal(await recordGalleryHealth(b,{status:"stage_returned"},start+5*min),false);
});
test("desk payload fingerprints sustained Home Past Due for #4038",()=>{
 const body=homePastDueDeskPayload({count:3,positiveSince:start,observedAt:start+5*min});
 assert.equal(body.type,"desk_incident");
 assert.equal(body.payload.kind,"home_past_due_sustained");
 assert.equal(body.payload.fingerprint,"home_past_due_sustained:all_profiles:count_3");
 assert.match(body.payload.diagnosis,/#4038/);
});
test("postHomePastDueDeskIncident POSTs log-event without throwing",async()=>{
 const calls=[];
 const result=await postHomePastDueDeskIncident(
  {TASKS_ACTIVITY_URL:"https://tasks.example/agent-activity/log-event"},
  {count:1,positiveSince:start,observedAt:start+5*min},
  {fetchImpl:async(url,opts)=>{calls.push({url,opts});return {ok:true,status:200};}},
 );
 assert.equal(result.ok,true);
 assert.equal(calls.length,1);
 assert.equal(calls[0].url,"https://tasks.example/agent-activity/log-event");
 assert.equal(JSON.parse(calls[0].opts.body).payload.kind,"home_past_due_sustained");
});
