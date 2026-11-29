import test from 'node:test';
import assert from 'node:assert/strict';
import {drilldownDescriptor,metricPoint,donutModel,barModel,renderDonut,renderHorizontalBars,panelColors} from './assets/home-dashboard-charts.mjs';

const point=(id,count,entity='output',extra={})=>({label:id,tone:'blue',count,drilldown:{metricId:id,entity,snapshotGeneration:'generation-1',...extra}});
test('zero is actionable, unavailable is not a false zero',()=>{
  assert.equal(metricPoint(point('scheduled',0)).count,0);
  assert.equal(metricPoint(point('scheduled',0)).drilldown.metricId,'scheduled');
  assert.deepEqual(metricPoint(point('missing',null)),{label:'missing',tone:'blue',count:null,drilldown:null});
  for(const n of [undefined,-1,1.5,'0',NaN])assert.throws(()=>metricPoint(point('bad',n)));
});
test('drilldown retains authoritative scope and strips unknown fields',()=>{
  const d=drilldownDescriptor(point('upcoming',1,'output',{profileId:'p',platform:'Facebook',outputType:'Reel',productionMode:'automatic',from:'2026-11-29T06:00:00Z',to:'2026-11-30T06:00:00Z',maeWindow:'morning',untrusted:'publish'}).drilldown);
  assert.equal(d.profileId,'p');assert.equal(d.maeWindow,'morning');assert.equal(d.productionMode,'automatic');assert.equal(d.untrusted,undefined);assert.ok(Object.isFrozen(d));
  assert.throws(()=>drilldownDescriptor({...d,snapshotGeneration:''}));
  assert.throws(()=>drilldownDescriptor({...d,to:d.from}));
});
test('donut uses a single entity and disjoint exact counts',()=>{
  const data={total:point('total',5),segments:[point('a',2),point('b',3)],disjoint:true};
  const m=donutModel(data);
  assert.deepEqual(m.arcs.map(p=>[p.start,p.fraction]),[[0,.4],[.4,.6]]);
  assert.throws(()=>donutModel({...data,total:point('total',6)}));
  assert.throws(()=>donutModel({...data,disjoint:false}));
  assert.throws(()=>donutModel({...data,segments:[point('a',2,'idea'),point('b',3)]}));
  assert.throws(()=>donutModel({...data,segments:[point('a',2),point('a',3)]}));
  assert.throws(()=>donutModel({...data,segments:[point('a',2),point('b',3,'output',{snapshotGeneration:'other'})]}));
});
test('incomplete partition does not render misleading shares',()=>{
  const m=donutModel({total:point('total',5),segments:[point('a',2),point('b',null)],disjoint:true});
  assert.equal(m.complete,false);assert.deepEqual(m.arcs.map(x=>x.fraction),[0,0]);
});
test('bars allow overlapping conditions without adding a fake distinct total',()=>{
  assert.deepEqual(barModel([point('a',8),point('b',4),point('unknown',null)]).map(x=>x.fraction),[1,.5,0]);
  assert.throws(()=>barModel([point('a',8),point('b',4,'idea')]));
});
function fakeDocument(){
  const create=name=>({name,children:[],attrs:{},style:{},events:{},append(...children){this.children.push(...children)},setAttribute(k,v){this.attrs[k]=v},addEventListener(k,fn){this.events[k]=fn}});
  return {createElement:create,createElementNS:(_ns,name)=>create(name)};
}
test('clicking arc, center and legend opens the same immutable descriptor; no action for unknown',()=>{
  const doc=fakeDocument(),opened=[];
  const m=donutModel({total:point('total',2),segments:[point('a',2),point('zero',0)],disjoint:true});
  const root=renderDonut(doc,m,d=>opened.push(d));
  const [svg,total,legend]=root.children;
  svg.children[1].events.click();legend.children[0].events.click();total.events.click();svg.children[2].events.click();legend.children[1].events.click();
  assert.deepEqual(opened.map(d=>d.metricId),['a','a','total','total','zero']);
  const bars=renderHorizontalBars(doc,barModel([point('unknown',null),point('a',2)]),d=>opened.push(d));
  assert.equal(bars.children[0].disabled,true);assert.equal(bars.children[0].events.click,undefined);
  bars.children[1].events.click();assert.equal(opened.at(-1).metricId,'a');
});

test('each donut legend swatch matches its visible arc and repeated tones are distinguishable',()=>{
 const doc=fakeDocument(),m=donutModel({total:point('total',5),segments:[point('queued',2),point('rendering',3),point('zero',0)],disjoint:true});
 const [svg,,legend]=renderDonut(doc,m,()=>{}).children;
 const colors=panelColors(m.arcs);
 assert.equal(new Set(colors).size,3);
 assert.deepEqual(legend.children.map(b=>b.children[0].style.backgroundColor),colors);
 assert.deepEqual(svg.children.slice(1,3).map(arc=>arc.attrs.stroke),colors.slice(0,2));
 assert.equal(legend.children[2].children[1].textContent,'zero · 0');
 assert.equal(legend.children[0].attrs['aria-label'],'queued · 2, open matching records');
});
test('horizontal bar swatches match fills, even with unavailable and zero categories',()=>{
 const doc=fakeDocument(),points=barModel([point('a',3),point('b',1),point('zero',0),point('unknown',null)]);
 const root=renderHorizontalBars(doc,points,()=>{});
 assert.deepEqual(root.children.map(b=>b.children[0].style.backgroundColor),panelColors(points));
 for(const row of root.children)assert.equal(row.children[0].style.backgroundColor,row.children[2].children[0].style.backgroundColor);
 assert.equal(root.children[3].disabled,true);
});
