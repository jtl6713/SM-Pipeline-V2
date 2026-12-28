import test from "node:test";
import assert from "node:assert/strict";
import {buildFactoryProjectionObservation,recordFactoryProjectionObservation,FACTORY_PROJECTION_KEY} from "./factory-projection-observation-5787.mjs";
const now=Date.parse("2026-12-27T22:00:00Z"),id=n=>"rec"+String(n).padStart(14,"0");
const row=n=>({kind:"output",id:id(n),production_request_id:id(500),output_id:n,updated_at:new Date(now-1000).toISOString(),
 output_status:"Ready for Review",review_status:null,publish_status:"Not Ready",render_status:"Rendered",
 review_package_ready:true,review_package_readiness:"READY",do_not_publish:false});
const card=r=>({...r,lane:"needs_eyes"});
test("records only exact actual unapproved current needs-eyes cards, no URLs or creative proof",()=>{
 const rows=[row(1),row(2),row(3),row(4),row(5),row(6),row(7),row(8)];
 const cards=rows.map(card);cards[1].production_request_id=id(501);cards[2].do_not_publish=true;cards[3].render_status="Rendering";
 cards[4].review_package_ready=false;cards[5].review_status="Approved";cards[6].updated_at=new Date(now).toISOString();
 cards[7].lane="manual";
 const out=buildFactoryProjectionObservation(rows,cards,now);
 assert.equal(out.positiveCount,1);assert.deepEqual(out.sample,[{recordId:id(1),requestId:id(500),outputNumber:1,rowUpdatedAt:now-1000}]);
 assert.equal(out.source,"authenticated_factory_desk_needs_eyes");assert.equal(out.coverageLimited,false);
 assert.equal(buildFactoryProjectionObservation([rows[0],rows[0]],[cards[0]],now).positiveCount,0);
 assert.equal(buildFactoryProjectionObservation([rows[0]],[cards[0],cards[0]],now).positiveCount,0);
});
test("bounds exact positive membership and never infers absent outputs invalid",()=>{
 const rows=Array.from({length:80},(_,i)=>row(i+1));
 const out=buildFactoryProjectionObservation(rows,rows.map(card),now);
 assert.equal(out.positiveCount,80);assert.equal(out.sample.length,64);assert.equal(out.coverageLimited,true);assert.equal(out.sample[0].outputNumber,80);
 assert.equal(buildFactoryProjectionObservation(rows,[],now).positiveCount,0);
});
test("one fixed key, CAS, no writes on recent unchanged observation and no retries",async()=>{
 let value=null,reads=0,writes=0;
 const bucket={get:async key=>{assert.equal(key,FACTORY_PROJECTION_KEY);reads++;return value===null?null:{etag:"e",json:async()=>value}},
 put:async(key,body,options)=>{assert.equal(key,FACTORY_PROJECTION_KEY);writes++;assert.deepEqual(options.onlyIf,value?{etagMatches:"e"}:{etagDoesNotMatch:"*"});value=JSON.parse(body);return {etag:"e"}}};
 const rows=[row(1)],cards=rows.map(card);
 assert.equal(await recordFactoryProjectionObservation(bucket,rows,cards,now),"recorded");
 assert.equal(await recordFactoryProjectionObservation(bucket,rows,cards,now+1000),"recent_observation");
 assert.equal(reads,2);assert.equal(writes,1);
 assert.equal(await recordFactoryProjectionObservation(bucket,rows,cards,now+61000),"recorded");assert.equal(writes,2);
});
