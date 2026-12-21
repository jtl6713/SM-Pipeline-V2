import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyProbe,exactActiveSource,verifyMultiProbe} from './verify-studio-scripted-multi-probe.mjs';
const good={route:'/api/scripted-short/revise',status:200,ok:true,scene_count:5,revision_count:2,remaining_voiceovers:['Scene 1','Scene 3','Scene 5','Scene 6','Scene 7']};
const response=(status,body)=>({status,json:async()=>body});
test('retries transient outer 404 and inner 500 only against pinned source, requires actual success',async()=>{
 const seq=[response(404,null),response(200,{route:good.route,status:500,ok:false}),response(200,good)];let pins=0,waits=0;const observed=[];
 assert.equal(await verifyMultiProbe({request:async()=>seq.shift(),verifyPinned:async()=>{pins++;return true;},wait:async()=>waits++,report:r=>observed.push(r.result)}),true);
 assert.deepEqual(observed,['retry_outer_transport','retry_inner_transport','pass']);assert.equal(pins,4);assert.equal(waits,2);
});
test('auth failure, wrong route, semantic mismatch and malformed success never become retry success',async()=>{
 for(const r of [response(401,null),response(200,{...good,status:403,ok:false}),response(200,{...good,scene_count:4}),response(200,{...good,route:'/other'}),response(200,{...good,remaining_voiceovers:['Scene 1']})]){
  let n=0;await assert.rejects(verifyMultiProbe({request:async()=>{n++;return r;},verifyPinned:async()=>true,wait:async()=>{}}),/semantic_contract_failed/);assert.equal(n,1);
 }
});
test('source change before a second attempt and after a good reply is a hard refusal',async()=>{
 for(const r of [response(404,null),response(200,good)]){
  let pins=0,attempts=0;await assert.rejects(verifyMultiProbe({request:async()=>{attempts++;return r;},verifyPinned:async()=>++pins===1,wait:async()=>{}}),/source_pin_unverified/);assert.equal(attempts,1);
 }
});
test('transport errors exhaust exactly six attempts and cannot be accepted',async()=>{
 let n=0;await assert.rejects(verifyMultiProbe({request:async()=>{n++;throw Error('secret');},verifyPinned:async()=>true,wait:async()=>{}}),/transport_retry_exhausted/);assert.equal(n,6);
});
test('active source requires exact whole deployment, not split traffic or stale UUID',()=>{
 const body={success:true,result:{deployments:[{versions:[{version_id:'a',percentage:100}]}]}};
 assert.equal(exactActiveSource(body,'a'),true);assert.equal(exactActiveSource(body,'b'),false);
 body.result.deployments[0].versions.push({version_id:'b',percentage:10});assert.equal(exactActiveSource(body,'a'),false);
});
test('readable success with wrong internal shape or 409 fails closed',()=>{
 assert.equal(classifyProbe(200,{...good,status:409,ok:false}),'invalid_contract');
 assert.equal(classifyProbe(200,{...good,revision_count:1}),'invalid_contract');
});
