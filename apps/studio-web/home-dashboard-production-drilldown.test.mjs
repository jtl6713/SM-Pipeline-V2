import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('./assets/home-dashboard-v2.mjs',import.meta.url),'utf8').replace(/^import[^\n]*\n/,'');
function harness(allow=true){
 const elements=[];
 class El {
  constructor(tag){this.tag=tag;this.children=[];this.handlers={};this.open=false;elements.push(this);}
  append(...children){this.children.push(...children);}
  setAttribute(k,v){this[k]=v;}
  addEventListener(k,fn){this.handlers[k]=fn;}
  showModal(){this.open=true;}
  close(){this.open=false;this.handlers.close?.();}
  remove(){this.removed=true;}
  focus(){this.focused=true;}
 }
 let navigations=0;
 const production=new El('section');
 let active=false;
 production.classList={contains:k=>k==='active'&&active};
 const nav=new El('button');
 nav.click=()=>{navigations++;if(allow)active=true;};
 const drawer=new El('dialog');drawer.open=true;
 const document={body:new El('body'),getElementById:id=>id==='page-content'?production:elements.find(e=>e.id===id&&!e.removed),querySelector:s=>s==='.nav-item[data-page="content"]'?nav:null,createElement:t=>new El(t)};
 const context=vm.createContext({document,Date});
 vm.runInContext(source,context);
 return {open:(record)=>context.openDashboardProductionRecord(record,'Chicago','2026-11-29T12:00:00Z',drawer),drawer,nav,production,document,navigations:()=>navigations};
}
const record={id:'rec00000000000123',entity:'output',number:123,title:'Exact selected output',profileId:'rec00000000000001',platform:'Instagram',outputType:'Reel',status:'In Production'};
function contents(el){return [el.textContent||'',...el.children.flatMap(contents)].join(' ');}
for(const mode of ['manual','automatic','unknown']){
 test('selected '+mode+' output opens exact read-only detail on Production without adding draft rows',()=>{
  const h=harness();h.open({...record,mode});
  const detail=h.document.getElementById('homeProductionObservation');
  assert.equal(h.navigations(),1);assert.equal(h.production.classList.contains('active'),true);
  assert.equal(h.drawer.open,false);assert.equal(detail.open,true);
  assert.match(contents(detail),/#123/);assert.match(contents(detail),/Exact selected output/);
  assert.match(contents(detail),new RegExp('Production mode: '+mode));
  assert.match(contents(detail),/Stage unverified/);
  assert.equal(h.production.children.length,0);
  detail.close();assert.equal(detail.removed,true);assert.equal(h.nav.focused,true);
 });
}
test('cancelled navigation leaves original record drawer open',()=>{
 const h=harness(false);assert.throws(()=>h.open(record),/cancelled/);
 assert.equal(h.drawer.open,true);assert.equal(h.document.getElementById('homeProductionObservation'),undefined);
});
test('the specified output segment and table inventory take the read-only Production path; other routes retained',()=>{
 assert.match(source,/\(selection\.descriptor\.metricId==='production\.5'\|\|!!selection\.tableProduction\)&&record\.entity==='output'/);
 assert.match(source,/productionDetail\?'Open in Production':'Open record'/);
 assert.match(source,/if\(productionDetail\)\{\s*openDashboardProductionRecord\(record,[^;]+;\s*return;/);
 assert.match(source,/record\.entity==='idea'\?window\.StudioOpenIdeaById:window\.StudioOpenPipelineOutputById/);
});

test('table production inventory uses independent unfiltered authorized scope and exact generation',()=>{
 assert.match(source,/get\('\/api\/profiles\/overview\/v2',\{profile:scope\.profileId,platform:'',type:'',mode:'',days:'7'\}\)/);
 assert.match(source,/total\?\.drilldown\?\.metricId!=='production\.total'/);
 assert.match(source,/total\.drilldown\.snapshotGeneration!==data\.generation/);
 assert.match(source,/data\.total!==selection\.snapshotCount/);
 assert.match(source,/scope\.profileId&&r\.profileId!==scope\.profileId/);
 assert.match(source,/scope\.expectedCount!==data\.total/);
 assert.match(source,/The snapshots differ; refresh Home/);
 assert.match(source,/Retry production inventory/);
});
