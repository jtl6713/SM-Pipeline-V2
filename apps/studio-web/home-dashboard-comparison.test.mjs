import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {chartPalette,colorSwatch} from './assets/home-dashboard-charts.mjs';
const source=fs.readFileSync(new URL('./assets/home-dashboard-v2.mjs',import.meta.url),'utf8').replace(/^import[^\n]*\n/,'');
function harness(saved){
 const elements=[];
 class El{
  constructor(tag){this.tag=tag;this.children=[];this.handlers={};this.attrs={};this.hidden=false;this.value='';elements.push(this);}
  append(...items){this.children.push(...items)}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(k,v){this.handlers[k]=v;}
  click(){this.handlers.click?.();}
 }
 const root=new El('section'),legacy=new El('section'),oldRefresh=new El('button');
 let legacyRefreshes=0,requests=0;
 oldRefresh.handlers.click=()=>legacyRefreshes++;
 const storage=new Map(saved?[['studio.home.dashboard.view.v3',saved]]:[]);
 const document={getElementById:id=>({homeDashboardV2:root,allProfilesOverview:legacy,allProfilesRefresh:oldRefresh,'page-dashboard':{classList:{contains:()=>true}}}[id]),createElement:t=>new El(t)};
 vm.runInNewContext(source,{chartPalette,colorSwatch,document,window:{setInterval(){}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},URLSearchParams,AbortSignal,Date,fetch:()=>{requests++;return new Promise(()=>{});}});
 const byLabel=label=>elements.find(e=>e.tag==='button'&&e.textContent===label);
 const charts=elements.find(e=>e.className==='home-v2-grid');
 return {legacy,charts,byLabel,storage,requests:()=>requests,legacyRefreshes:()=>legacyRefreshes};
}
test('comparison defaults to both mounted views; view switches do not force a page refresh',()=>{
 const h=harness();
 assert.equal(h.legacy.hidden,false);assert.equal(h.charts.hidden,false);
 assert.equal(h.byLabel('Compare Views').attrs['aria-pressed'],'true');
 assert.equal(h.requests(),1); // both use the same concurrent aggregate response
 assert.equal(h.byLabel('Refresh'),undefined);assert.equal(h.legacyRefreshes(),0);assert.equal(h.requests(),1);
 h.byLabel('Chart View').click();assert.equal(h.legacy.hidden,true);assert.equal(h.charts.hidden,false);
 h.byLabel('Table View').click();assert.equal(h.legacy.hidden,false);assert.equal(h.charts.hidden,true);
 h.byLabel('Compare Views').click();assert.equal(h.legacy.hidden,false);assert.equal(h.charts.hidden,false);assert.equal(h.requests(),1);
 assert.equal(h.storage.get('studio.home.dashboard.view.v3'),'compare');
});
test('explicit table preference reads only production inventory, not charts',()=>{
 const h=harness('table');assert.equal(h.legacy.hidden,false);assert.equal(h.charts.hidden,true);assert.equal(h.requests(),1); // production inventory only
 assert.equal(h.byLabel('Refresh'),undefined);assert.equal(h.legacyRefreshes(),0);assert.equal(h.requests(),1);
});
