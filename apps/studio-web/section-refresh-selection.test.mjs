import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const read=name=>readFileSync(new URL('./assets/'+name,import.meta.url),'utf8');
const desk=read('factory-desk.js'), home=read('home-dashboard-v2.mjs'), table=read('all-profiles-overview-1007.js');
test('Needs Eyes selects eligible page IDs only and saves once',()=>{
 const page={addEventListener(_,fn){this.change=fn}};
 const inputs=['a','b'].map(id=>({getAttribute:()=>id,checked:id==='a'}));
 const group={};
 const root={querySelector:()=>page,querySelectorAll:q=>{
  assert.ok(q.endsWith(':not(:disabled)'));
  return q.includes('output')?inputs:[group];
 }};
 const state={selectedOutputs:new Set(['other','a'])};
 let saves=0;
 const start=desk.indexOf('const pageBox = root.querySelector');
 const code=desk.slice(start,desk.indexOf('root.querySelectorAll("[data-factory-select-output]")',start));
 new Function('root','state','saveFactorySelection','updateFactoryBatchToolbar',code)(root,state,()=>saves++,()=>{});
 assert.equal(page.indeterminate,true);
 page.checked=true;page.change();
 assert.deepEqual([...state.selectedOutputs],['other','a','b']);
 assert.equal(group.checked,true);
 assert.equal(saves,1);
 page.checked=false;page.change();
 assert.deepEqual([...state.selectedOutputs],['other']);
 assert.equal(saves,2);
});
test('chart refresh replaces only requested panel and preserves pending data',async()=>{
 let result, calls=0;
 const data={source:'supabase',generation:'g',observedAt:1000,panels:[{id:'b'}]};
 const code=home.slice(home.indexOf('async function refreshPanel'),home.indexOf('function pointControl'));
 const refresh=new Function('get','render','grid','status','const loading=false,filter={},viewKey=()=>1,requestVersion=1;'+code+';return refreshPanel')(
 async(path,params)=>{calls++;assert.equal(path,'/api/profiles/overview/v2');assert.equal(params.panel,calls===1?'b':'a');assert.equal(params.refresh,undefined);return data},x=>x.panels,{dataset:{}},{});
 const card={isConnected:true,replaceWith:x=>result=x},control={},message={};
 await refresh(card,{id:'b'},control,message);
 assert.deepEqual(result,[data.panels[0]]);
 assert.equal(calls,1);
 data.pending=true;
 await refresh(card,{id:'a'},control,message);
 assert.deepEqual(result,[data.panels[0]]);
 assert.equal(control.disabled,false);
 assert.match(message.textContent,/unavailable/);
});
test('three table sections have controls and inventory is pipeline only',()=>{
 for(const id of ['scheduled','issues','pipeline'])assert.ok(table.includes('sectionControl("'+id+'")'));
 assert.ok(table.includes('if(id==="pipeline")await window.StudioRefreshHomeProductionInventory'));
 assert.ok(table.includes('if (state.section && state.section !== id) return'));
 assert.ok(!home.includes("getElementById('allProfilesRefresh')"));
});
