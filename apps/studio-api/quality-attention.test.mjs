import test from 'node:test';
import assert from 'node:assert/strict';
import {qualityErrorIds,buildQualityAttention} from './quality-attention.mjs';
import {dashboardV2Request} from './home-dashboard-v2-http.mjs';
const row=(id,Output_Status,fields={})=>({id,fields:{Output_Status,...fields}});
test('active errors count; skipped, cancelled and clean posts do not',()=>{
 assert.deepEqual(qualityErrorIds([row('a','Approved for Publishing',{Publish_Error_Message:'x'}),row('b','In Production',{Render_Status:'Failed'}),
  row('c','Skipped',{Publish_Error_Message:'x'}),row('d','Cancelled',{Publish_Error_Message:'x'}),row('e','In Production')]),['a','b']);
});
test('errors and review packages merge with each post counted once',()=>{
 const out=(id,output_status='Ready for Review')=>({id,output_status,profileId:'p',output_id:1});
 const members={'factory.stage.2':['b'],'factory.stage.3':['c','s']};
 const items=buildQualityAttention(['a','b'],[out('a'),out('b'),out('c'),out('d'),out('s','Skipped')],members,{});
 assert.deepEqual(items.map(i=>[i.id,i.error,Boolean(i.package)]),[['a',true,false],['b',true,true],['c',false,true]]);
 assert.equal(buildQualityAttention(undefined,[],members,{}),null);assert.equal(buildQualityAttention([],[],{},{}),null);
});
test('list endpoint is exact and unavailable rather than empty without a snapshot',async()=>{
 const call=q=>dashboardV2Request({STUDIO_MEDIA:{async get(){return null;},async put(){}}},new URL('https://x/api/profiles/overview/v2?'+q),[{id:'rec00000000000001'}],{});
 assert.equal((await call('quality_attention=1')).status,503);assert.equal((await call('quality_attention=1&refresh=1')).status,400);
});
