import test from "node:test";
import assert from "node:assert/strict";
import {nextPastDueHealth,recordPastDueHealth,recordGalleryHealth,readPublicationHealth} from "./publication-health-3096.mjs";
const scope="rec12345678901234,rec12345678901235",start=Date.parse("2026-12-03T06:00:00Z"),min=60000;
const h=(t,n=2,s=scope)=>({scope:s,observedAt:start+t*min,homePastDueCount:n});
test("30-minute verified continuous nonzero samples alarm, zero clears; gaps and partial scopes cannot qualify",()=>{
 let p=null;
 for(let t=0;t<=30;t+=5){p=nextPastDueHealth(p,h(t),start+t*min);assert.equal(p.status,t<30?"watch":"alarm");}
 assert.equal(nextPastDueHealth(p,h(30),start+30*min),null);
 assert.equal(nextPastDueHealth(p,h(35,0),start+35*min).status,"clear");
 assert.equal(nextPastDueHealth(p,h(45),start+45*min).status,"watch");
 assert.equal(nextPastDueHealth(p,h(35,1,"rec12345678901234"),start+35*min).status,"watch");
 assert.equal(nextPastDueHealth(p,h(35),start+50*min),null);
 assert.equal(nextPastDueHealth(p,{...h(35),homePastDueCount:null},start+35*min),null);
});
function bucket(){
 const data=new Map();let seq=0;
 return {get:async key=>{const x=data.get(key);return x?{etag:x.etag,json:async()=>JSON.parse(x.value)}:null},put:async(key,value,opts)=>{const x=data.get(key);if(x?opts.onlyIf.etagMatches!==x.etag:opts.onlyIf.etagDoesNotMatch!=="*")return null;const etag=String(++seq);data.set(key,{etag,value});return {etag}}};
}
test("durable alert fires once, gallery receipt block exposed only to matching scope and stale data never says healthy",async()=>{
 const b=bucket(),alarms=[];
 for(let t=0;t<=35;t+=5)await recordPastDueHealth(b,h(t),{now:start+t*min,alarm:e=>alarms.push(e)});
 assert.equal(alarms.length,1);assert.equal(alarms[0].count,2);
 await recordGalleryHealth(b,{status:"blocked",reason:"previous_gallery_receipt_unverified"},start+35*min);
 const read=await readPublicationHealth(b,scope.split(","),start+35*min);
 assert.equal(read.pastDue.status,"alarm");assert.equal(read.gallery.reason,"previous_gallery_receipt_unverified");
 assert.equal(await readPublicationHealth(b,[scope.split(",")[0]],start+35*min),null);
 assert.equal((await readPublicationHealth(b,scope.split(","),start+50*min)).pastDue.status,"unknown");
 assert.equal((await readPublicationHealth(b,scope.split(","),start+50*min)).gallery.status,"unknown");
 await recordPastDueHealth(b,h(40,0),{now:start+40*min,alarm:e=>alarms.push(e)});
 assert.equal((await readPublicationHealth(b,scope.split(","),start+40*min)).pastDue.status,"clear");
 assert.equal(await recordGalleryHealth(b,{status:"stage_returned"},start+30*min),false);
});
