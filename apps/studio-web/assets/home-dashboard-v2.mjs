import {donutModel,barModel,renderDonut,renderHorizontalBars,metricPoint,chartPalette,colorSwatch} from './home-dashboard-charts.mjs?v=0.6.1116-fast-home-snapshot';
const root=document.getElementById('homeDashboardV2');
const legacy=document.getElementById('allProfilesOverview');
if(root&&legacy)mount();
function mount(){
 // New preference namespace: existing users see both views once after upgrade.
 const storageKey='studio.home.dashboard.view.v3';
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(label,fn,cls)=>{const b=node('button',label,cls);b.type='button';b.addEventListener('click',fn);return b;};
 let snapshot=null,requestVersion=0,drawerVersion=0,loading=false,selected=null,lastLoad=0,retryTimer=0;
 let productionLoading=false;
 const views=new Map();
 const viewKey=()=>JSON.stringify(filter);
 const filter={profile:'',platform:'',type:'',mode:'',days:'7'};
 const palette=chartPalette;
 let view='compare';
 try{const saved=localStorage.getItem(storageKey);if(['compare','chart','table'].includes(saved))view=saved;}catch{}
 const toolbar=node('div',undefined,'home-v2-toolbar');
 const heading=node('div',undefined,'home-v2-heading');
 heading.append(node('h1','Operations dashboard'),node('p','All authorized profiles · Read-only operational monitoring'));
 const controls=node('div',undefined,'home-v2-view-buttons');
 const compareBtn=button('Compare Views',()=>setView('compare'));
 const chartBtn=button('Chart View',()=>setView('chart'));
 const tableBtn=button('Table View',()=>setView('table'));
 const refresh=button('Refresh',()=>{if(view!=='table')load(true);if(view!=='chart'){refreshTableProduction(true);document.getElementById('allProfilesRefresh')?.click();}});
 controls.append(compareBtn,chartBtn,tableBtn,refresh);toolbar.append(heading,controls);
 const filters=node('div',undefined,'home-v2-filters');
 const selects={};
 function select(key,label,options){
  const wrap=node('label',undefined,'home-v2-filter');wrap.append(node('span',label));
  const el=node('select');selects[key]=el;
  for(const [value,name] of options){const opt=node('option',name);opt.value=value;el.append(opt);}
  el.value=filter[key];el.addEventListener('change',()=>{filter[key]=el.value;load(false);});wrap.append(el);filters.append(wrap);
 }
 select('profile','Profile',[['','All profiles']]);
 select('platform','Platform',[['','All platforms'],...['Facebook','Instagram','TikTok','YouTube'].map(x=>[x,x])]);
 select('type','Output type',[['','All output types']]);
 select('mode','Production mode',[['','All modes'],['automatic','Automatic'],['manual','Manual'],['unknown','Unknown']]);
 select('days','Upcoming range',[['7','Next 7 days'],['14','Next 14 days'],['30','Next 30 days']]);
 const comparisonNote=node('p','Original all-profiles grid appears below the charts. Chart filters affect charts only; compare all profiles with filters cleared and check each snapshot time.','home-v2-note');
 const status=node('p',undefined,'home-v2-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const grid=node('div',undefined,'home-v2-grid');
 const drawer=node('dialog',undefined,'home-v2-drawer');drawer.setAttribute('aria-label','Dashboard records');
 const drawerHead=node('div',undefined,'home-v2-drawer-heading');
 const drawerTitle=node('h2','Records');const drawerClose=button('Close',()=>drawer.close());
 const drawerBody=node('div',undefined,'home-v2-drawer-body');
 drawerHead.append(drawerTitle,drawerClose);drawer.append(drawerHead,drawerBody);
 drawer.addEventListener('close',()=>{drawerVersion++;selected=null;});
 root.append(toolbar,comparisonNote,filters,status,grid,drawer);
 function setOptions(el,items){
  const current=el.value;el.replaceChildren(...items.map(([v,label])=>{const o=node('option',label);o.value=v;return o;}));
  el.value=items.some(([v])=>v===current)?current:'';
 }
 function setView(next){
  view=next;try{localStorage.setItem(storageKey,view);}catch{}
  compareBtn.setAttribute('aria-pressed',String(view==='compare'));chartBtn.setAttribute('aria-pressed',String(view==='chart'));tableBtn.setAttribute('aria-pressed',String(view==='table'));
  legacy.hidden=view==='chart';comparisonNote.hidden=view!=='compare';filters.hidden=view==='table';status.hidden=view==='table';grid.hidden=view==='table';
  if(view!=='table'&&(!snapshot||Date.now()-lastLoad>=30000)&&!loading)load(false);
  if(view!=='chart')refreshTableProduction(false);
 }
 async function get(path,params){
  const q=new URLSearchParams(params);
  const response=await fetch(path+'?'+q.toString(),{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
  const data=await response.json();if(response.status===202&&data.pending===true)return data;if(!response.ok||data.ok!==true)throw Error(data.error||'Dashboard request unavailable');return data;
 }
 async function load(force){
  if(view==='table')return;
  if(retryTimer){window.clearTimeout(retryTimer);retryTimer=0;}
  const version=++requestVersion,key=viewKey();loading=true;refresh.disabled=true;
  const previous=views.get(key);
  if(previous&&snapshot!==previous){snapshot=previous;grid.replaceChildren(render(previous));}
  if(!previous&&snapshot){snapshot=null;grid.replaceChildren();}
  status.textContent=snapshot?'Showing cached snapshot · checking for updates':'Opening saved dashboard snapshot…';
  try{
   const data=await get('/api/profiles/overview/v2',{...filter,...(force?{refresh:'1'}:{})});
   if(version!==requestVersion)return;
   if(data.pending===true){status.textContent=snapshot?'Showing previous snapshot · refresh pending':'First snapshot is preparing · Table View is available now';retryTimer=window.setTimeout(()=>{retryTimer=0;if(view!=='table')load(false);},10000);return;}
   if(data.source!=='supabase'||!data.generation||!Array.isArray(data.panels))throw Error('Unverified dashboard source');
   if(!snapshot||snapshot.generation!==data.generation){const rendered=render(data);snapshot=data;grid.replaceChildren(rendered);}else snapshot=data;
   views.delete(key);views.set(key,snapshot);while(views.size>8)views.delete(views.keys().next().value);lastLoad=Date.now();
   setOptions(selects.profile,[['','All profiles'],...data.profiles.map(p=>[p.id,p.name])]);
   setOptions(selects.type,[['','All output types'],...data.outputTypes.map(x=>[x,x])]);
   status.textContent=(data.stale?'Cached snapshot · update pending · ':'Supabase snapshot · ')+new Date(data.observedAt).toLocaleString()+' · Counts open matching records';
   if(data.stale||data.refreshRequested){retryTimer=window.setTimeout(()=>{retryTimer=0;if(view!=='table'&&!drawer.open)load(false);},10000);}
  }catch(error){if(version===requestVersion)status.textContent=(snapshot?'Refresh failed; showing previous snapshot. ':'Dashboard unavailable. ')+String(error.message||error)+' · Table View remains available.';}
  finally{if(version===requestVersion){loading=false;refresh.disabled=false;}}
 }
 function pointControl(p){
  const x=metricPoint(p);
  const b=button(x.label+' · '+(x.count===null?'Unavailable':x.count.toLocaleString()),()=>open(x.drilldown,x.label),'home-v2-count');
  b.disabled=!x.drilldown;
  if(x.drilldown)b.title='Open matching records';
  return b;
 }
 function render(data){
  const fragment=document.createDocumentFragment();
  for(const panel of data.panels){
   const card=node('section',undefined,'home-v2-panel');
   card.dataset.panel=panel.id;
   const title=node('h2',panel.title);card.append(title);
   const labels=new Map();
   for(const x of [panel.total,...(panel.segments||[]),...(panel.points||[]),...(panel.extras||[])].filter(Boolean)){if(x.drilldown)labels.set(x.drilldown.metricId,x.label);}
   const onOpen=d=>open(d,labels.get(d.metricId)||panel.title);
   if(panel.kind==='donut')card.append(renderDonut(document,donutModel({total:panel.total,segments:panel.segments,disjoint:true}),onOpen));
   else if(panel.kind==='bars'){
    if(panel.total)card.append(pointControl(panel.total));
    card.append(renderHorizontalBars(document,barModel(panel.points),onOpen));
   }else if(panel.kind==='stacked'){card.append(stacked(panel.days));card.append(capacityControl(data.filters));}
   else throw Error('Unknown dashboard visualization');
   for(const extra of panel.extras||[])card.append(pointControl(extra));
   card.append(node('p',panel.note,'home-v2-note'));fragment.append(card);
  }
  return fragment;
 }
 function capacityControl(scope){
  const wrap=node('div',undefined,'home-v2-capacity');
  const message=node('p','Select one profile and platform for a read-only capacity check.','home-v2-note');
  const check=button('Check MAE opportunities',async()=>{
   check.disabled=true;message.textContent='Checking current reservation and calendar evidence…';
   try{
    const data=await get('/api/profiles/overview/v2/capacity',{profile:scope.profileId,platform:scope.platform,days:String(scope.days)});
    if(!data.available){message.textContent=data.reason||'Capacity unavailable';return;}
    message.textContent=data.total+' observed open standard MAE opportunities · '+data.timeZone+' · '+new Date(data.observedAt).toLocaleString()+' · not reserved';
    const details=node('details');details.append(node('summary','View available dates and windows'));
    const list=node('ul');
    for(const slot of data.slots)list.append(node('li',slot.day+' · '+slot.window+' · '+slot.localTime));
    details.append(list);wrap.querySelector('details')?.remove();wrap.append(details);
   }catch(error){message.textContent=String(error.message||error);}
   finally{check.disabled=!scope.profileId||!scope.platform;}
  },'home-v2-count');
  check.disabled=!scope.profileId||!scope.platform;wrap.append(check,message);return wrap;
 }
 function stacked(days){
  const out=node('div',undefined,'home-v2-upcoming');
  const legend=node('div',undefined,'home-v2-stack-legend');
  for(const [label,tone] of [['Morning','blue'],['Afternoon','green'],['Evening','purple'],['Overflow / other','gray']]){
   const key=node('span',undefined,'home-v2-stack-key');key.append(colorSwatch(document,palette[tone]),node('span',label));legend.append(key);
  }
  out.append(legend);
  const scroll=node('div',undefined,'home-v2-stack-scroll');
  const max=Math.max(1,...days.map(d=>d.total.count));
  for(const day of days){
   const col=node('div',undefined,'home-v2-stack-day');
   const chart=node('div',undefined,'home-v2-stack-column');
   for(const p of [...day.segments].reverse()){
    const b=button(p.count?String(p.count):'0',()=>open(p.drilldown,day.day+' · '+p.label),'home-v2-stack-segment');
    b.style.backgroundColor=palette[p.tone];b.style.height=(p.count/max*100)+'%';
    b.setAttribute('aria-label',day.day+' '+p.label+': '+p.count+' outputs');b.title=p.label+' · '+p.count;
    if(p.count===0)b.classList.add('home-v2-zero-segment');
    chart.append(b);
   }
   const dayButton=button(day.day.slice(5)+' · '+day.total.count,()=>open(day.total.drilldown,day.day),'home-v2-stack-date');
   dayButton.title=day.day+' · '+day.total.count+' scheduled outputs';
   col.append(chart,dayButton);scroll.append(col);
  }
  out.append(scroll);return out;
 }
 // Read a complete unfiltered generation once; the table and every clicked
 // drawer use this same immutable member array, not independent snapshots.
 async function refreshTableProduction(force=false){
  if(productionLoading)return;
  productionLoading=true;
  try{
   const data=await get('/api/profiles/overview/v2',{profile:'',platform:'',type:'',mode:'',days:'7',...(force?{refresh:'1'}:{})});
   if(data.pending)throw Error('Production inventory is preparing');
   const total=data.panels?.find(p=>p.id==='production')?.total;
   if(data.source!=='supabase'||!data.generation||!Number.isFinite(data.observedAt)||data.filters?.profileId!==''||data.filters?.platform||data.filters?.outputType||data.filters?.mode||total?.drilldown?.metricId!=='production.total'||total.drilldown.entity!=='output'||total.drilldown.snapshotGeneration!==data.generation||!Number.isSafeInteger(total.count)||total.count<0||total.count>10000)throw Error('Production inventory membership unavailable');
   const prior=window.StudioHomeProductionSnapshot;
   if(prior?.generation===data.generation){
    window.StudioHomeProductionSnapshot=Object.freeze({...prior,stale:!!(data.stale||data.refreshRequested),error:''});
   }else{
    const records=[];
    let offset=0;
    do{
     const page=await get('/api/profiles/overview/v2/records',{generation:data.generation,metric:'production.total',offset:String(offset),limit:'100'});
     if(page.generation!==data.generation||page.total!==total.count||!Array.isArray(page.records)||page.records.length!==Math.min(100,total.count-offset)||page.nextOffset!==(offset+page.records.length<total.count?offset+page.records.length:null))throw Error('Incomplete production snapshot');
     records.push(...page.records);
     offset=page.nextOffset;
    }while(offset!==null);
    window.StudioHomeProductionSnapshot=makeTableProductionSnapshot(data,records,total.count);
   }
  }catch(error){
   const prior=window.StudioHomeProductionSnapshot;
   window.StudioHomeProductionSnapshot=Object.freeze({...prior,stale:true,error:String(error.message||error)});
  }finally{
   productionLoading=false;
   window.StudioHomeProductionChanged?.();
  }
 }
 window.StudioRefreshHomeProductionInventory=refreshTableProduction;
 function openTableProduction(profileId='',expectedCount,inventory){
  ++drawerVersion;
  selected=null;
  drawerTitle.textContent='In Production · '+(profileId?'Selected profile':'All profiles');
  if(!drawer.open)drawer.showModal();
  try{
   const records=tableProductionMembers(inventory,profileId);
   if(records.length!==expectedCount)throw Error('Production inventory changed; close and reopen the current Home count.');
   const label=inventory.profiles.find(p=>p.id===profileId)?.name;
   drawerTitle.textContent='In Production · '+(profileId?(label||'Selected profile'):'All profiles');
   selected={descriptor:{metricId:'production.total',entity:'output',snapshotGeneration:inventory.generation},label:drawerTitle.textContent,observedAt:inventory.observedAt,profiles:inventory.profiles,tableProduction:{profileId,records},snapshotCount:records.length,stale:inventory.stale};
   page(0);
  }catch(error){
   drawerBody.replaceChildren(node('p',String(error.message||error)),button('Close',()=>drawer.close()));
  }
 }
 window.StudioOpenHomeProductionInventory=openTableProduction;
 function open(d,label){
  if(!d)return;
  selected={descriptor:d,label,observedAt:snapshot?.observedAt,profiles:snapshot?.profiles};drawerTitle.textContent=label;drawerBody.replaceChildren(node('p','Loading exact records…'));
  if(!drawer.open)drawer.showModal();
  page(0);
 }
 async function page(offset){
  if(!selected)return;
  const version=++drawerVersion,selection=selected;
  try{
   const local=selection.tableProduction?.records;
   const data=local?{generation:selection.descriptor.snapshotGeneration,total:local.length,records:local.slice(offset,offset+50),nextOffset:offset+50<local.length?offset+50:null}:await get('/api/profiles/overview/v2/records',{generation:selection.descriptor.snapshotGeneration,metric:selection.descriptor.metricId,offset:String(offset),limit:'50'});
   if(version!==drawerVersion||!drawer.open)return;
   if(data.generation!==selection.descriptor.snapshotGeneration)throw Error('Dashboard snapshot changed');
   if(selection.tableProduction){
    const scope=selection.tableProduction;
    if(data.total!==selection.snapshotCount||!Array.isArray(data.records)||data.records.some(r=>r.entity!=='output'||(scope.profileId&&r.profileId!==scope.profileId)))throw Error('Production snapshot membership or profile could not be verified');
   }
   const listing=node('div',undefined,'home-v2-record-list');
   listing.append(node('p',data.total+' matching '+selection.descriptor.entity+' records · '+(data.total?offset+1:0)+'–'+(offset+data.records.length)));
   if(selection.tableProduction){
    const scope=selection.tableProduction;
    listing.append(node('p','Read-only monitoring of unfinished automatic, manual and unclassified outputs. The ordinary Production list remains manual-only.'));
    listing.append(node('p',(selection.stale?'Cached production snapshot: ':'Production snapshot: ')+new Date(selection.observedAt).toLocaleString()));
    listing.append(node('p','Exact same inventory generation as the clicked Home count.'));
   }
   if(!data.records.length)listing.append(node('p','No matching records in this snapshot.'));
   for(const record of data.records){
    const row=node('article',undefined,'home-v2-record');
    const p=selection.profiles?.find(p=>p.id===record.profileId);
    row.append(node('strong',record.title),node('p',[p?.name||record.profileId,record.number!=null?'#'+record.number:null,record.platform,record.outputType,record.status,record.mode&&'Mode: '+record.mode].filter(Boolean).join(' · ')));
    if(record.scheduledAt)row.append(node('p','Scheduled: '+new Date(record.scheduledAt).toLocaleString()));
    if(record.reason)row.append(node('p',record.reason,'home-v2-record-reason'));
    const productionDetail=(selection.descriptor.metricId==='production.5'||!!selection.tableProduction)&&record.entity==='output';
    row.append(button(productionDetail?'Open in Production':'Open record',async()=>{
     try{
      const selector=document.getElementById('studioProfileSelect');
      if(!selector)throw Error('Profile selector unavailable');
      if(selector.value!==record.profileId){selector.value=record.profileId;selector.dispatchEvent(new Event('change',{bubbles:true}));}
      if(selector.value!==record.profileId)throw Error('Profile switch was cancelled');
      if(productionDetail){
       openDashboardProductionRecord(record,p?.name||record.profileId,selection.observedAt,drawer);
       return;
      }
      const fn=record.entity==='idea'?window.StudioOpenIdeaById:window.StudioOpenPipelineOutputById;
      if(typeof fn!=='function')throw Error('Record editor is not ready');
      drawer.close();await fn(record.id);
     }catch(error){const message='Could not open record: '+String(error.message||error);status.textContent=message;if(drawer.open){const notice=node('p',message);notice.setAttribute('role','alert');row.append(notice);}}
    }));
    listing.append(row);
   }
   const nav=node('div',undefined,'home-v2-pagination');
   if(offset>0)nav.append(button('Previous',()=>page(Math.max(0,offset-50))));
   if(data.nextOffset!==null)nav.append(button('Next',()=>page(data.nextOffset)));
   listing.append(nav);drawerBody.replaceChildren(listing);drawerBody.scrollTop=0;
  }catch(error){if(version===drawerVersion){
   const scope=selection.tableProduction;
   drawerBody.replaceChildren(node('p',String(error.message||error)),scope?button('Close',()=>drawer.close()):button('Close and refresh',()=>{drawer.close();load(true);}));
  }}
 }
 // Keep the original table mounted, with its existing refresh/actions intact.
 setView(view);
 // Refresh at a bounded interval only while Home and charts are visible (including comparison).
 window.setInterval(()=>{if(!document.hidden&&document.getElementById('page-dashboard')?.classList.contains('active')){if(view!=='table'&&!loading&&!drawer.open&&Date.now()-lastLoad>=30000)load(false);if(view!=='chart')refreshTableProduction(false);}},30000);
}

 // Validate membership before publishing a generation to the Home table.
 function makeTableProductionSnapshot(data,records,count){
  if(!Array.isArray(data.profiles)||!data.profiles.length||new Set(data.profiles.map(p=>p.id)).size!==data.profiles.length||!Array.isArray(records)||records.length!==count||new Set(records.map(r=>r.id)).size!==count||records.some(r=>!r.id||r.entity!=='output'||!data.profiles.some(p=>p.id===r.profileId)))throw Error('Invalid production member identity or scope');
  return Object.freeze({generation:data.generation,observedAt:data.observedAt,stale:!!(data.stale||data.refreshRequested),error:'',profiles:Object.freeze(data.profiles.map(p=>Object.freeze({...p}))),records:Object.freeze(records.map(r=>Object.freeze({...r})))});
 }
 function tableProductionMembers(inventory,profileId){
  if(!inventory?.generation||!Array.isArray(inventory.records)||!Array.isArray(inventory.profiles)||profileId&&!inventory.profiles.some(p=>p.id===profileId))throw Error('Production inventory unavailable');
  return profileId?inventory.records.filter(r=>r.profileId===profileId):inventory.records;
 }
 // Exact production observation, deliberately not the ordinary editable draft list.
 // The dashboard returns output IDs, not verified Production Request IDs.
 // Opening the ordinary editor can reconcile media and stop photo listening.
 function openDashboardProductionRecord(record,profileName,observedAt,sourceDrawer){
  const nav=document.querySelector('.nav-item[data-page="content"]');
  const production=document.getElementById('page-content');
  if(!nav||!production||record.entity!=='output'||!record.id)throw Error('Exact Production destination unavailable');
  nav.click();
  if(!production.classList.contains('active'))throw Error('Production navigation was cancelled');
  const prior=document.getElementById('homeProductionObservation');
  if(prior){if(prior.open)prior.close();prior.remove();}
  const detail=document.createElement('dialog');
  detail.id='homeProductionObservation';
  detail.className='home-v2-drawer';
  detail.setAttribute('aria-label','Selected Production output');
  const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;};
  const head=make('div',null,'home-v2-drawer-heading');
  const close=make('button','Close');close.type='button';close.addEventListener('click',()=>detail.close());
  head.append(make('h2','Production · selected output'),close);
  const body=make('div',null,'home-v2-drawer-body');
  body.append(make('h3',record.title||'Untitled output'),
    make('p',profileName+' · '+(record.number!=null?'#'+record.number:record.id)),
    make('p','Output record: '+record.id),
    make('p','Platform / type: '+[record.platform,record.outputType].filter(Boolean).join(' · ')),
    make('p','Production mode: '+(record.mode||'unknown')),
    make('p','Saved status: '+(record.status||'Unknown')),
    make('p','Render status: '+(record.renderStatus||'Unknown')),
    make('p','Review status: '+(record.reviewStatus||'Unknown')),
    make('p','Stage unverified — this is the exact dashboard output, not proof of an active render or an editable Production Request.'),
    make('p','Snapshot: '+(observedAt?new Date(observedAt).toLocaleString():'Unknown')));
  if(record.reason)body.append(make('p',record.reason,'home-v2-record-reason'));
  body.append(make('p','Read-only production observation. Automatic and unclassified items remain outside the ordinary manual Production list.'));
  detail.append(head,body);
  detail.addEventListener('close',()=>{detail.remove();nav.focus();},{once:true});
  document.body.append(detail);
  sourceDrawer.close();
  detail.showModal();
 }
