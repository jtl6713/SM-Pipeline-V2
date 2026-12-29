import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('./assets/factory-batch-quality-0710.js',import.meta.url),'utf8');
const item=(n,output_status,error='bad')=>({record_id:'rec'+n,output_id:n,profile_id:'recP',profile_name:'Chicago',output_status,error});
const census=[item(1,'Approved for Publishing'),item(2,'Skipped'),item(3,'Cancelled'),item(4,'Published')];
const list=[{id:'rec1',profileId:'recP',error:true},{id:'rec9',number:9,profileId:'recP',package:'Review package is blocked',platform:'TikTok'},{id:'rec8',profileId:'recP',error:true}];
async function draw(attention){
 const nodes={},node=id=>nodes[id]??={classList:{contains:()=>true},addEventListener(){},textContent:'',innerHTML:'',value:'',hidden:false};
 const document={getElementById:node,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){}};
 const ok=body=>({ok:true,json:async()=>body});
 const fetch=async url=>url.includes('quality_attention')?(attention?ok({ok:true,observedAt:1,items:attention}):{ok:false}):
  ok({ok:true,scope:'all',quality_status:'partial',quality_signals:[],batches:[],output_failures:{status:'ok',count:4,items:structuredClone(census)}});
 const window={addEventListener(){},setTimeout,setInterval(){}};
 vm.runInNewContext(source,{window,document,fetch,URLSearchParams,console,setTimeout,setInterval(){},clearTimeout,MutationObserver:class{observe(){}},Intl});
 const api=Object.values(window).find(v=>v&&typeof v==='object'&&typeof v.refresh==='function')||{refresh:window.StudioFactoryBatchQualityRefresh};
 await api.refresh?.(true);await new Promise(r=>setTimeout(r,20));
 return nodes;
}
test('Factory opens on the list Home counts, with skipped posts kept apart',async()=>{
 const n=await draw(list),html=n.factoryBatchQualitySignals.innerHTML;
 assert.match(html,/Needs attention now across all profiles: 2</);assert.match(html,/Needs attention \(2\)/);
 assert.match(html,/Skipped \/ cancelled \(2\)/);assert.match(html,/All \(5\)/);
 assert.match(html,/data-qa-output="rec1"/);assert.match(html,/data-qa-output="rec9"/);assert.doesNotMatch(html,/data-qa-output="rec2"/);
 assert.equal(n.factoryBatchQualityMetric.textContent,'2 !');
});
test('without the shared list the census still shows and says so',async()=>{
 const html=(await draw(null)).factoryBatchQualitySignals.innerHTML;
 assert.match(html,/Unresolved output failures across all profiles: 4/);assert.doesNotMatch(html,/Needs attention now/);
});
