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

test('table production inventory loads the unfiltered exact generation once, validates pagination and reuses local membership',()=>{
 assert.match(source,/get\('\/api\/profiles\/overview\/v2',\{profile:'',platform:'',type:'',mode:'',days:'7'/);
 assert.match(source,/total\.drilldown\.snapshotGeneration!==data\.generation/);
 assert.match(source,/page\.generation!==data\.generation\|\|page\.total!==total\.count/);
 assert.match(source,/records=tableProductionMembers\(inventory,profileId\)/);
 assert.match(source,/records\.length!==expectedCount/);
 assert.match(source,/local\.slice\(offset,offset\+50\)/);
 assert.match(source,/Exact same inventory generation as the clicked Home count/);
});
test('immutable membership pins 6 Chicago, 2 LA, 5 Miami, 0 NYC and 13 globally despite later refresh',()=>{
 const context=vm.createContext({document:{getElementById:()=>null}});
 vm.runInContext(source,context);
 const profiles=['chi','la','mia','nyc'].map(id=>({id,name:id}));
 const rows=[6,2,5,0].flatMap((n,i)=>Array.from({length:n},(_,j)=>({id:profiles[i].id+j,entity:'output',profileId:profiles[i].id})));
 const snap=context.makeTableProductionSnapshot({generation:'g1',observedAt:100,profiles},rows,13);
 for(const [i,n] of [6,2,5,0].entries())assert.equal(context.tableProductionMembers(snap,profiles[i].id).length,n);
 assert.equal(context.tableProductionMembers(snap,'').length,13);
 const later=context.makeTableProductionSnapshot({generation:'g2',observedAt:200,profiles},rows.slice(1),12);
 assert.equal(context.tableProductionMembers(later,'chi').length,5);
 assert.equal(context.tableProductionMembers(snap,'chi').length,6);
 assert.throws(()=>context.makeTableProductionSnapshot({generation:'g3',observedAt:300,profiles},[rows[0],rows[0]],2),/Invalid/);
 assert.throws(()=>context.makeTableProductionSnapshot({generation:'g3',observedAt:300,profiles},rows,14),/Invalid/);
 assert.throws(()=>context.makeTableProductionSnapshot({generation:'g3',observedAt:300,profiles},[{id:'bad',entity:'output',profileId:'outside'}],1),/Invalid/);
 assert.throws(()=>context.tableProductionMembers(snap,'outside'),/unavailable/);
});

test('mixed mode production filters preserve count and isolate exceptions without guessing unknown activity',()=>{
 const context=vm.createContext({document:{getElementById:()=>null},Date});vm.runInContext(source,context);
 const rows=[{...record,id:'a',mode:'automatic',productionDiagnostic:{state:'submitted'}},{...record,id:'b',mode:'manual',productionDiagnostic:{state:'blocked'}},{...record,id:'c',mode:'unknown'},{...record,id:'d',mode:'unexpected',productionDiagnostic:{state:'reconcile'}}];
 for(const [mode,expected] of [['all','abcd'],['automatic','a'],['manual','b'],['unknown','cd'],['exceptions','bd']])assert.equal(context.productionInventoryFilter(rows,mode).map(r=>r.id).join(''),expected);
 const lines=context.productionRecordEvidenceLines({...record,lastRecordUpdateAt:'2026-11-29T11:30:00Z'},'2026-11-29T12:00:00Z').join(' ');
 assert.match(lines,/Stage unverified/);assert.match(lines,/30 min before snapshot/);assert.match(lines,/not a progress heartbeat/);assert.match(lines,/elapsed execution: unverified/);
 assert.match(source,/StudioPinProductionInventory\?\.\(inventory,profileId\)/);
 assert.match(source,/selection\.tableProduction\?\.inventory/);
 assert.match(source,/sourceDrawer\?\.close\(\)/);
});

test('parent request progress is shown as recorded shared evidence and exceptions remain read-only',()=>{
 const context=vm.createContext({document:{getElementById:()=>null},Date});vm.runInContext(source,context);
 const row={...record,mode:'automatic',productionRequestEvidence:{status:'Submitted',step:'stamp',percent:58,masterAssetStatus:'Ready',outputPlanStatus:'Ready',variantStatus:'Ready',jobUpdatedAt:'2026-11-29T11:30:00Z'}};
 const lines=context.productionRecordEvidenceLines(row,'2026-11-29T12:00:00Z').join(' ');
 assert.match(lines,/Stamp · 58% recorded request progress/);assert.match(lines,/Ready \/ Ready \/ Ready/);assert.match(lines,/shared request; not output progress or live heartbeat/);
 assert.equal(context.productionInventoryFilter([row],'exceptions').length,0);
 const blocked={...row,productionRequestEvidence:{...row.productionRequestEvidence,step:'blocked'}};
 assert.equal(context.productionInventoryFilter([blocked],'exceptions').length,1);
});
