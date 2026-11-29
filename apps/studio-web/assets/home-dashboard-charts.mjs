// #3289: read-only chart model and SVG geometry. No network or lifecycle writes.
// A metric's server-owned identity is carried unchanged to its drill-down query.
/** @typedef {'idea'|'content'|'output'|'attempt'|'repair'|'service'} Entity */
/** @typedef {{metricId:string, entity:Entity, profileId?:string, platform?:string,
 * outputType?:string, productionMode?:'automatic'|'manual', lifecycleStatus?:string,
 * from?:string, to?:string, maeWindow?:'morning'|'afternoon'|'evening',
 * snapshotGeneration:string}} Drilldown */
const entities = new Set(['idea','content','output','attempt','repair','service']);
const modes = new Set(['automatic','manual']);
const windows = new Set(['morning','afternoon','evening']);
const tones = new Set(['green','blue','amber','red','purple','gray']);
const own = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key);
const required = value => typeof value === 'string' && value.trim().length > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;

/** Validate an allowlisted, serializable descriptor. No client-side status predicates. */
export function drilldownDescriptor(value) {
  if (!value || !required(value.metricId) || !entities.has(value.entity) ||
      !required(value.snapshotGeneration)) throw new TypeError('Incomplete metric identity');
  const result = {metricId:value.metricId,entity:value.entity,snapshotGeneration:value.snapshotGeneration};
  for (const key of ['profileId','platform','outputType','lifecycleStatus']) {
    if (own(value,key)) {
      if (!required(value[key])) throw new TypeError('Invalid '+key);
      result[key] = value[key];
    }
  }
  if (own(value,'productionMode')) {
    if (!modes.has(value.productionMode)) throw new TypeError('Invalid productionMode');
    result.productionMode = value.productionMode;
  }
  if (own(value,'maeWindow')) {
    if (!windows.has(value.maeWindow)) throw new TypeError('Invalid maeWindow');
    result.maeWindow = value.maeWindow;
  }
  if (own(value,'from') || own(value,'to')) {
    if (!required(value.from) || !required(value.to) ||
        !Number.isFinite(Date.parse(value.from)) || !Number.isFinite(Date.parse(value.to)) ||
        Date.parse(value.from) >= Date.parse(value.to)) throw new TypeError('Invalid half-open date range');
    result.from = value.from; result.to = value.to;
  }
  return Object.freeze(result);
}

/** Null is unavailable, zero is verified zero; do not infer missing counts. */
export function metricPoint(input) {
  if (!input || !required(input.label) || !tones.has(input.tone)) throw new TypeError('Invalid metric point');
  if (input.count !== null && !count(input.count)) throw new TypeError('Invalid metric count');
  const descriptor = input.count === null ? null : drilldownDescriptor(input.drilldown);
  return Object.freeze({label:input.label,tone:input.tone,count:input.count,drilldown:descriptor});
}

/** Donuts are only allowed for an explicitly declared, disjoint partition
 * of a common entity and authoritative snapshot. */
export function donutModel({total,segments,disjoint}) {
  if (disjoint !== true || !Array.isArray(segments) || !segments.length) throw new TypeError('Donut requires a disjoint partition');
  const center = metricPoint(total), points = segments.map(metricPoint);
  const complete = center.count !== null && points.every(p=>p.count !== null);
  const identity = center.drilldown || points.find(p=>p.drilldown)?.drilldown;
  const seen = new Set();
  for (const p of points) {
    if (!p.drilldown) continue;
    if (p.drilldown.entity !== identity.entity || p.drilldown.snapshotGeneration !== identity.snapshotGeneration) throw new TypeError('Mixed metric units or snapshots');
    const key = JSON.stringify(p.drilldown);
    if (seen.has(key)) throw new TypeError('Duplicate drilldown');
    seen.add(key);
  }
  if (complete && points.reduce((n,p)=>n+p.count,0)!==center.count) throw new TypeError('Partition total mismatch');
  let offset=0;
  const arcs=points.map(p=>{
    const fraction=complete && center.count>0 ? p.count/center.count : 0;
    const arc=Object.freeze({...p,start:offset,fraction});
    offset+=fraction;
    return arc;
  });
  return Object.freeze({center,complete,arcs:Object.freeze(arcs)});
}

/** Bar lengths are comparable only for the same entity. Categories may overlap. */
export function barModel(inputs) {
  if (!Array.isArray(inputs)) throw new TypeError('Expected points');
  const points=inputs.map(metricPoint);
  const identity=points.find(p=>p.drilldown)?.drilldown;
  for (const p of points) {
    if (p.drilldown && (p.drilldown.entity!==identity.entity || p.drilldown.snapshotGeneration!==identity.snapshotGeneration)) throw new TypeError('Mixed metric units or snapshots');
  }
  const max=points.reduce((n,p)=>Math.max(n,p.count??0),0);
  return Object.freeze(points.map(p=>Object.freeze({...p,fraction:max && p.count!==null ? p.count/max : 0})));
}

const palette={green:'#16803d',blue:'#2563eb',amber:'#b45309',red:'#c62828',purple:'#7c3aed',gray:'#6b7280'};
const SVG='http://www.w3.org/2000/svg';
const node=(doc,name,text)=>{const el=doc.createElement(name); if(text!==undefined)el.textContent=text;return el;};
function pointButton(doc,point,onOpen) {
  const button=node(doc,'button',point.label+' · '+(point.count===null?'Unavailable':point.count.toLocaleString()));
  button.type='button';
  button.disabled=!point.drilldown;
  button.setAttribute('aria-label',button.textContent+(point.drilldown?', open matching records':''));
  if(point.drilldown)button.addEventListener('click',()=>onOpen(point.drilldown));
  return button;
}

/** Dependency-free accessible chart. Every visible arc and its legend invoke
 * the same descriptor; keyboard users have native buttons including the total. */
export function renderDonut(doc,model,onOpen) {
  const root=node(doc,'section');root.className='home-v2-donut';
  const svg=doc.createElementNS(SVG,'svg');
  svg.setAttribute('viewBox','0 0 120 120');svg.setAttribute('width','120');svg.setAttribute('height','120');
  svg.setAttribute('role','group');svg.setAttribute('aria-label','Donut chart');
  const circle=(color)=>{const el=doc.createElementNS(SVG,'circle');for(const [k,v] of Object.entries({cx:60,cy:60,r:46,fill:'none',stroke:color,'stroke-width':16}))el.setAttribute(k,String(v));return el;};
  const track=circle(palette.gray);track.setAttribute('opacity','.22');svg.append(track);
  const circumference=2*Math.PI*46;
  for(const p of model.arcs){
    if(!p.fraction)continue;
    const arc=circle(palette[p.tone]);arc.setAttribute('stroke-dasharray',`${p.fraction*circumference} ${circumference}`);
    arc.setAttribute('stroke-dashoffset',String(-p.start*circumference));arc.setAttribute('transform','rotate(-90 60 60)');
    arc.setAttribute('aria-hidden','true');arc.style.cursor='pointer';
    const tooltip=doc.createElementNS(SVG,'title');tooltip.textContent=p.label+' · '+p.count+' · '+(p.fraction*100).toFixed(1)+'%';arc.append(tooltip);
    arc.addEventListener('click',()=>onOpen(p.drilldown));svg.append(arc);
  }
  const center=doc.createElementNS(SVG,'text');center.setAttribute('x','60');center.setAttribute('y','65');center.setAttribute('text-anchor','middle');center.setAttribute('fill','currentColor');center.setAttribute('font-size','16');center.textContent=model.center.count===null?'—':model.center.count.toLocaleString();svg.append(center);
  if(model.center.drilldown){center.style.cursor='pointer';center.addEventListener('click',()=>onOpen(model.center.drilldown));}
  root.append(svg,pointButton(doc,model.center,onOpen));
  if(!model.complete)root.append(node(doc,'p','Incomplete data — proportions unavailable'));
  const legend=node(doc,'div');legend.className='home-v2-legend';
  for(const p of model.arcs)legend.append(pointButton(doc,p,onOpen));
  root.append(legend);return root;
}

export function renderHorizontalBars(doc,points,onOpen) {
  const root=node(doc,'section');root.className='home-v2-bars';
  for(const p of points){
    const row=pointButton(doc,p,onOpen);row.className='home-v2-bar';
    const track=node(doc,'span');track.setAttribute('aria-hidden','true');track.style.display='block';
    const fill=node(doc,'span');fill.style.display='block';fill.style.height='8px';fill.style.width=(p.fraction*100)+'%';fill.style.backgroundColor=palette[p.tone];track.append(fill);row.append(track);root.append(row);
  }
  return root;
}
