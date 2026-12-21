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
 let productionLoading=false, loadingKey="",chartStarted=false,productionStarted=false;
 const panelLabels={ideas:'Ideas',production:'Production',factory:'Approval Factory',publishing:'Publishing status',upcoming:'Upcoming publications',attention:'Needs Attention',work_by_profile:'Work by Profile',publishing_performance:'Publishing Performance',production_performance:'Production Performance',agents:'Becky & Quality Agent',recovery_performance:'Recovery Performance',infrastructure_health:'Infrastructure Health'};
 let pinnedProduction=null,productionProfile='',productionFilter='all',productionOffset=0;
 const productionHost=document.getElementById('productionInventoryList');
 const productionScope=document.getElementById('productionInventoryProfile');
 const productionStatus=document.getElementById('productionInventoryStatus');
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
 const refresh=button('Show section refresh controls',()=>showScopedPanels(false));
 refresh.hidden=true;
 controls.append(compareBtn,chartBtn,tableBtn,refresh);toolbar.append(heading,controls);
 const filters=node('div',undefined,'home-v2-filters');
 const selects={};
 function select(key,label,options){
  const wrap=node('label',undefined,'home-v2-filter');wrap.append(node('span',label));
  const el=node('select');selects[key]=el;
  for(const [value,name] of options){const opt=node('option',name);opt.value=value;el.append(opt);}
  el.value=filter[key];el.addEventListener('change',()=>{filter[key]=el.value;void showScopedPanels();});wrap.append(el);filters.append(wrap);
 }
 select('profile','Profile',[['','All profiles']]);
 select('platform','Platform',[['','All platforms'],...['Facebook','Instagram','TikTok','YouTube'].map(x=>[x,x])]);
 select('type','Output type',[['','All output types']]);
 select('mode','Production mode',[['','All modes'],['automatic','Automatic'],['manual','Manual'],['unknown','Unknown']]);
 select('days','Upcoming range',[['7','Next 7 days'],['14','Next 14 days'],['30','Next 30 days']]);
 const comparisonNote=node('p','Original all-profiles grid appears below the charts. Chart filters affect charts only; compare all profiles with filters cleared and check each snapshot time.','home-v2-note');
 const status=node('p',undefined,'home-v2-status');
 const check=node('span','Never checked');check.id='homeChartRefreshStatus';check.setAttribute('role','status');controls.append(check);status.setAttribute('role','status');status.setAttribute('aria-live','polite');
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
  refresh.hidden=view==='table'||!!snapshot;legacy.hidden=view==='chart';comparisonNote.hidden=view!=='compare';filters.hidden=view==='table';status.hidden=view==='table';check.hidden=view==='table';document.getElementById('allProfilesRefreshFeedback')?.toggleAttribute('hidden',view==='chart');grid.hidden=view==='table';
  if(document.getElementById('page-dashboard')?.classList.contains('active')) enterHome();
 }
 const pendingReads=new Map();
 function get(path,params){
  const q=new URLSearchParams(params);q.sort();
  const key=path+'?'+q.toString();
  if(pendingReads.has(key))return pendingReads.get(key);
  const promise=(async()=>{
   const response=await fetch(key,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal:AbortSignal.timeout(20000)});
   const data=await response.json();if(response.status===202&&data.pending===true)return data;if(!response.ok||data.ok!==true)throw Error(data.error||'Dashboard request unavailable');return data;
  })();
  pendingReads.set(key,promise);
  promise.finally(()=>{if(pendingReads.get(key)===promise)pendingReads.delete(key);}).catch(()=>{});
  return promise;
 }
 function enterHome(){
  if(!document.getElementById('page-dashboard')?.classList.contains('active'))return;
  if(view!=='table'&&!chartStarted){chartStarted=true;void load(false);}
  if(view!=='chart'){window.StudioEnterLegacyHomeOverview?.();if(!productionStarted){productionStarted=true;void refreshTableProduction(false);}}
 }
 window.StudioEnterHomeDashboard=enterHome;
 async function showScopedPanels(checkAll=true){
  if(view==='table')return;
  const version=++requestVersion;
  loading=false;snapshot=null;refresh.hidden=true;
  const cards=Object.entries(panelLabels).map(([id,title])=>{
   const card=node('section',undefined,'home-v2-panel');card.dataset.panel=id;
   const message=node('span','Not checked for this filter','home-v2-note');message.setAttribute('role','status');
   const panel={id,title};const control=button('Refresh',()=>refreshPanel(card,panel,control,message),'secondary-button');
   control.setAttribute('aria-label','Refresh '+title);
   const row=node('div',undefined,'home-v2-view-buttons');row.append(control,message);card.append(node('h2',title),row);
   return {card,panel,control,message};
  });
  grid.replaceChildren(...cards.map(x=>x.card));
  status.textContent='Each section is checked independently for this filter.';
  // A filter change deliberately changes every chart's scope, but not the
  // tables. Read one selected chart at a time; never force a global rebuild.
  if(!checkAll)return;
  for(const item of cards){
   if(version!==requestVersion)return;
   await refreshPanel(item.card,item.panel,item.control,item.message);
  }
 }
 async function load(force){
  if(view==='table')return;
  const key=viewKey();if(loading&&loadingKey===key)return;
  const version=++requestVersion;loadingKey=key;loading=true;refresh.disabled=true;
  window.StudioDemandRefresh?.note('homeChartRefreshStatus',key,'loading');
  const previous=views.get(key);
  if(previous&&snapshot!==previous){snapshot=previous;grid.replaceChildren(render(previous));}
  if(!previous&&snapshot){snapshot=null;grid.replaceChildren();}
  status.textContent=snapshot?'Showing cached snapshot · checking for updates':'Opening saved dashboard snapshot…';
  try{
   const data=await get('/api/profiles/overview/v2',{...filter});
   if(version!==requestVersion)return;
   if(data.pending===true){window.StudioDemandRefresh?.note('homeChartRefreshStatus',key,'pending',snapshot?.observedAt);status.textContent=snapshot?'Showing previous snapshot · refresh pending':'First snapshot is preparing · Table View is available now';return;}
   if(data.source!=='supabase'||!data.generation||!Array.isArray(data.panels))throw Error('Unverified dashboard source');
   if(grid.dataset.partial||!snapshot||snapshot.generation!==data.generation){const rendered=render(data);snapshot=data;delete grid.dataset.partial;grid.replaceChildren(rendered);}else snapshot=data;
   views.delete(key);views.set(key,snapshot);while(views.size>8)views.delete(views.keys().next().value);lastLoad=Date.now();
   setOptions(selects.profile,[['','All profiles'],...data.profiles.map(p=>[p.id,p.name])]);
   setOptions(selects.type,[['','All output types'],...data.outputTypes.map(x=>[x,x])]);
   window.StudioDemandRefresh?.note('homeChartRefreshStatus',key,data.refreshRequested?'pending':'cached',data.observedAt);
   status.textContent=(data.stale?'Cached snapshot · update pending · ':'Supabase snapshot · ')+new Date(data.observedAt).toLocaleString()+(data.sourceCurrentness==='unchanged'&&Number.isFinite(data.sourceVerifiedAt)&&data.sourceVerifiedAt>=data.observedAt?' · Supabase source unchanged when checked '+new Date(data.sourceVerifiedAt).toLocaleTimeString()+' · time-based panels as observed':' · saved generation; currentness not certified');
  }catch(error){if(version===requestVersion)window.StudioDemandRefresh?.note('homeChartRefreshStatus',key,'failed');if(version===requestVersion)status.textContent=(snapshot?'Refresh failed; showing previous snapshot. ':'Dashboard unavailable. ')+String(error.message||error)+' · Table View remains available.';}
  finally{if(version===requestVersion){loading=false;refresh.disabled=false;refresh.hidden=view==='table'||!!snapshot;}}
 }
 async function refreshPanel(card,panel,control,message){
  if(control.disabled)return;
  if(loading){message.textContent='Loading snapshot · Refresh to show results';return;}
  const key=viewKey(),version=requestVersion;
  const previousMessage=message.textContent;
  control.disabled=true;message.textContent='Refreshing…';
  try{
   const data=await get('/api/profiles/overview/v2',{...filter,panel:panel.id});
   if(!card.isConnected||key!==viewKey()||version!==requestVersion)return;
   if(data.pending||data.refreshRequested){message.textContent='Saved update unavailable · '+(previousMessage||'Refresh to retry');return;}
   const updated=data.panels?.find(item=>item.id===panel.id);
   if(!updated||data.panels.length!==1||data.source!=='supabase'||!data.generation||!Number.isFinite(data.observedAt))throw Error('Unavailable');
   const replacement=render({...data,panels:[updated]},true);
   card.replaceWith(replacement);
   grid.dataset.partial='true';
   status.textContent='Each section shows its own snapshot time.';
  }catch{message.textContent='Refresh failed · '+(previousMessage||'Previous results retained');}
  finally{control.disabled=false;}
 }
 function pointControl(p,data){
  const x=metricPoint(p);
  const b=button(x.label+' · '+(x.count===null?'Unavailable':x.count.toLocaleString()),()=>open(x.drilldown,x.label,data),'home-v2-count');
  b.disabled=!x.drilldown;
  if(x.drilldown)b.title='Open matching records';
  return b;
 }
 function render(data,requested=false){
  const fragment=document.createDocumentFragment();
  for(const panel of data.panels){
   const card=node('section',undefined,'home-v2-panel');
   card.dataset.panel=panel.id;
   const title=node('h2',panel.title);const message=node('span',undefined,'home-v2-note');
   message.setAttribute('role','status');
   message.textContent=(requested?'Checked '+new Date().toLocaleTimeString()+' · ':'')+'Saved snapshot '+new Date(data.observedAt).toLocaleString()+(data.stale?' · cached':'');
   const control=button('Refresh',()=>refreshPanel(card,panel,control,message),'secondary-button');
   control.setAttribute('aria-label','Refresh '+panel.title);
   const row=node('div',undefined,'home-v2-view-buttons');row.append(control,message);card.append(title,row);
   const labels=new Map();
   for(const x of [panel.total,...(panel.segments||[]),...(panel.points||[]),...(panel.extras||[])].filter(Boolean)){if(x.drilldown)labels.set(x.drilldown.metricId,x.label);}
   const onOpen=d=>open(d,labels.get(d.metricId)||panel.title,data);
   if(panel.kind==='donut')card.append(renderDonut(document,donutModel({total:panel.total,segments:panel.segments,disjoint:true}),onOpen));
   else if(panel.kind==='bars'){
    if(panel.total)card.append(pointControl(panel.total,data));
    card.append(renderHorizontalBars(document,barModel(panel.points),onOpen));
   }else if(panel.kind==='stacked'){card.append(stacked(panel.days,data));card.append(capacityControl(data.filters));}
   else throw Error('Unknown dashboard visualization');
   for(const extra of panel.extras||[])card.append(pointControl(extra,data));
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
 function stacked(days,data){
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
    const b=button(p.count?String(p.count):'0',()=>open(p.drilldown,day.day+' · '+p.label,data),'home-v2-stack-segment');
    b.style.backgroundColor=palette[p.tone];b.style.height=(p.count/max*100)+'%';
    b.setAttribute('aria-label',day.day+' '+p.label+': '+p.count+' outputs');b.title=p.label+' · '+p.count;
    if(p.count===0)b.classList.add('home-v2-zero-segment');
    chart.append(b);
   }
   const dayButton=button(day.day.slice(5)+' · '+day.total.count,()=>open(day.total.drilldown,day.day,data),'home-v2-stack-date');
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
  window.StudioDemandRefresh?.note('productionInventoryFreshness','all','loading');
  try{
   const scope={profile:'',platform:'',type:'',mode:'',days:'7'};
   // Reuse the exact concurrent initial unfiltered chart request if present;
   // every later read is production-only, without a global refresh flag.
   const fullKey='/api/profiles/overview/v2?'+new URLSearchParams(Object.entries(scope).sort(([a],[b])=>a.localeCompare(b))).toString();
   const data=!force&&pendingReads.has(fullKey)?await pendingReads.get(fullKey):await get('/api/profiles/overview/v2',{...scope,panel:'production'});
   if(data.pending)throw Error('Production inventory is preparing');
   const total=data.panels?.find(p=>p.id==='production')?.total;
   if(data.source!=='supabase'||!data.generation||!Number.isFinite(data.observedAt)||data.filters?.profileId!==''||data.filters?.platform||data.filters?.outputType||data.filters?.mode||total?.drilldown?.metricId!=='production.total'||total.drilldown.entity!=='output'||total.drilldown.snapshotGeneration!==data.generation||!Number.isSafeInteger(total.count)||total.count<0||total.count>10000)throw Error('Production inventory membership unavailable');
   const prior=window.StudioHomeProductionSnapshot;
   if(prior?.generation===data.generation){
    window.StudioHomeProductionSnapshot=Object.freeze({...prior,stale:!!(data.stale||data.refreshRequested),sourceCurrentness:data.sourceCurrentness||'unknown',sourceVerifiedAt:data.sourceVerifiedAt||null,error:''});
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
   window.StudioDemandRefresh?.note('productionInventoryFreshness','all',data.stale?'unverified':'cached',data.observedAt);
  }catch(error){
   window.StudioDemandRefresh?.note('productionInventoryFreshness','all','failed');
   const prior=window.StudioHomeProductionSnapshot;
   window.StudioHomeProductionSnapshot=Object.freeze({...prior,stale:true,sourceCurrentness:"unknown",sourceVerifiedAt:null,error:String(error.message||error)});
  }finally{
   productionLoading=false;
   window.StudioHomeProductionChanged?.();
   if(!pinnedProduction&&document.getElementById('page-content')?.classList.contains('active'))renderProductionInventory();
  }
 }
 window.StudioRefreshHomeProductionInventory=refreshTableProduction;
 function renderProductionInventory(){
  if(!productionHost||!productionScope||!productionStatus)return;
  const inventory=pinnedProduction||window.StudioHomeProductionSnapshot;
  if(!inventory?.generation){
   productionHost.replaceChildren(node('p',inventory?.error?'Inventory unavailable. Refresh to retry.':'Checking verified inventory…'));
   productionStatus.textContent='No verified count available';
   return;
  }
  if(productionProfile&&!inventory.profiles.some(p=>p.id===productionProfile)) {
   productionHost.replaceChildren(node('p','Selected profile is not available in the verified inventory. Refresh to retry.'));
   productionStatus.textContent='Profile inventory unavailable';return;
  }
  setOptions(productionScope,[['','All authorized profiles'],...inventory.profiles.map(p=>[p.id,p.name||p.id])]);
  productionScope.value=productionProfile;
  const records=tableProductionMembers(inventory,productionProfile);
  const filtered=productionInventoryFilter(records,productionFilter);
  const scopeName=inventory.profiles.find(p=>p.id===productionProfile)?.name||'All authorized profiles';
  productionStatus.textContent=scopeName+' · '+records.length+' unfinished outputs · '+(pinnedProduction?'Home snapshot pinned':inventory.stale?'Cached snapshot':inventory.sourceCurrentness==='unchanged'?'Source unchanged when checked':'Saved snapshot · currentness not certified')+' · '+new Date(inventory.observedAt).toLocaleString()+(inventory.error?' · refresh unavailable':'')+(pinnedProduction?' · Refresh for newer inventory.':'');
  const labels={all:'All Production',automatic:'Automatic',manual:'Manual',unknown:'Unclassified',exceptions:'Exceptions'};
  for(const control of document.querySelectorAll('[data-production-inventory-filter]')){
   const key=control.dataset.productionInventoryFilter;
   control.textContent=labels[key]+' · '+productionInventoryFilter(records,key).length;
   control.setAttribute('aria-pressed',String(key===productionFilter));
  }
  const list=node('div',undefined,'home-v2-record-list');
  if(!filtered.length)list.append(node('p','No matching unfinished outputs in this verified snapshot.'));
  const limit=25;
  productionOffset=Math.min(productionOffset,Math.max(0,Math.floor((filtered.length-1)/limit)*limit));
  for(const record of filtered.slice(productionOffset,productionOffset+limit)){
   const row=node('article',undefined,'home-v2-record');
   const name=inventory.profiles.find(p=>p.id===record.profileId)?.name||record.profileId;
   row.append(node('strong',record.title||'Untitled output'),node('p',[name,record.number!=null?'#'+record.number:record.id,record.platform,record.outputType,'Mode: '+productionInventoryMode(record)].filter(Boolean).join(' · ')));
   for(const line of productionRecordEvidenceLines(record,inventory.observedAt))row.append(node('p',line));
   row.append(button('Inspect output',()=>openDashboardProductionRecord(record,name,inventory.observedAt,null)));
   list.append(row);
  }
  if(filtered.length>limit){
   const nav=node('div',undefined,'home-v2-pagination');
   nav.append(node('span',(productionOffset+1)+'–'+Math.min(productionOffset+limit,filtered.length)+' of '+filtered.length));
   if(productionOffset>0)nav.append(button('Previous',()=>{productionOffset-=limit;renderProductionInventory();}));
   if(productionOffset+limit<filtered.length)nav.append(button('Next',()=>{productionOffset+=limit;renderProductionInventory();}));
   list.append(nav);
  }
  productionHost.replaceChildren(list);
 }
 function refreshProductionInventory(){
  pinnedProduction=null;productionOffset=0;renderProductionInventory();void refreshTableProduction(true);
 }
 if(productionHost&&productionScope&&productionStatus){
  window.StudioEnterProductionInventory=()=>{
   pinnedProduction=null;productionProfile=document.getElementById('studioProfileSelect')?.value||'';productionFilter='all';productionOffset=0;
   renderProductionInventory();void refreshTableProduction(false);
  };
  window.StudioPinProductionInventory=(inventory,profileId)=>{
   if(!inventory?.generation)return;
   tableProductionMembers(inventory,profileId);
   pinnedProduction=inventory;productionProfile=profileId;productionFilter='all';productionOffset=0;renderProductionInventory();
  };
  productionScope.addEventListener('change',()=>{productionProfile=productionScope.value;productionOffset=0;renderProductionInventory();if(!pinnedProduction)void refreshTableProduction(false);});
  for(const control of document.querySelectorAll('[data-production-inventory-filter]'))control.addEventListener('click',()=>{productionFilter=control.dataset.productionInventoryFilter;productionOffset=0;renderProductionInventory();if(!pinnedProduction)void refreshTableProduction(false);});
  document.getElementById('refreshProductionInventory')?.addEventListener('click',refreshProductionInventory);
  document.querySelector('#page-content [data-refresh="content"]')?.addEventListener('click',refreshProductionInventory);
  if(document.getElementById('page-content')?.classList.contains('active'))window.StudioEnterProductionInventory();
 }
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
   selected={descriptor:{metricId:'production.total',entity:'output',snapshotGeneration:inventory.generation},label:drawerTitle.textContent,observedAt:inventory.observedAt,profiles:inventory.profiles,tableProduction:{profileId,records,inventory},snapshotCount:records.length,stale:inventory.stale};
   page(0);
  }catch(error){
   drawerBody.replaceChildren(node('p',String(error.message||error)),button('Close',()=>drawer.close()));
  }
 }
 window.StudioOpenHomeProductionInventory=openTableProduction;
 function open(d,label,source=snapshot){
  if(!d)return;
  selected={descriptor:d,label,observedAt:source?.observedAt,profiles:source?.profiles};drawerTitle.textContent=label;drawerBody.replaceChildren(node('p','Loading exact records…'));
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
    listing.append(node('p','Read-only monitoring of unfinished automatic, manual and unclassified outputs. Production displays every mode; editing remains restricted to authorized manual drafts.'));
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
       openDashboardProductionRecord(record,p?.name||record.profileId,selection.observedAt,drawer,selection.tableProduction?.inventory,selection.tableProduction?.profileId);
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

}

 // Validate membership before publishing a generation to the Home table.
 function makeTableProductionSnapshot(data,records,count){
  if(!Array.isArray(data.profiles)||!data.profiles.length||new Set(data.profiles.map(p=>p.id)).size!==data.profiles.length||!Array.isArray(records)||records.length!==count||new Set(records.map(r=>r.id)).size!==count||records.some(r=>!r.id||r.entity!=='output'||!data.profiles.some(p=>p.id===r.profileId)))throw Error('Invalid production member identity or scope');
  return Object.freeze({generation:data.generation,observedAt:data.observedAt,stale:!!(data.stale||data.refreshRequested),sourceCurrentness:data.sourceCurrentness||'unknown',sourceVerifiedAt:data.sourceVerifiedAt||null,error:'',profiles:Object.freeze(data.profiles.map(p=>Object.freeze({...p}))),records:Object.freeze(records.map(r=>Object.freeze({...r})))});
 }
 function tableProductionMembers(inventory,profileId){
  if(!inventory?.generation||!Array.isArray(inventory.records)||!Array.isArray(inventory.profiles)||profileId&&!inventory.profiles.some(p=>p.id===profileId))throw Error('Production inventory unavailable');
  return profileId?inventory.records.filter(r=>r.profileId===profileId):inventory.records;
 }
 function productionInventoryMode(record){
  return ['automatic','manual'].includes(record?.mode)?record.mode:'unknown';
 }
 function productionInventoryDiagnostic(record){
  const d=record?.productionDiagnostic;
  return d&&['queued','preparing','submitted','blocked','reconcile'].includes(d.state)?d:null;
 }
 function productionInventoryFilter(records,mode){
  if(mode==='all')return records;
  if(mode==='exceptions')return records.filter(r=>['blocked','reconcile'].includes(productionInventoryDiagnostic(r)?.state)||['blocked','escalated'].includes(r.productionRequestEvidence?.step));
  return records.filter(r=>productionInventoryMode(r)===mode);
 }
 function productionRecordEvidenceLines(record,observedAt){
  const d=productionInventoryDiagnostic(record);
  const at=Date.parse(record.lastRecordUpdateAt||'');
  const observed=typeof observedAt==='number'?observedAt:Date.parse(observedAt||'');
  const age=Number.isFinite(at)&&Number.isFinite(observed)&&at<=observed?Math.floor((observed-at)/60000):null;
  const lines=['Saved status: '+(record.status||'Unknown'),'Render status: '+(record.renderStatus||'Unknown'),'Review status: '+(record.reviewStatus||'Unknown')];
  if(d){
   const labels={queued:'Queued for admission',preparing:'Preparation / readiness',submitted:'Render job recorded',blocked:'Blocked',reconcile:'Reconciliation required'};
   lines.push('Recorded stage: '+labels[d.state],'Reason: '+d.reason,'Next action: '+d.next_action,'Recovery route: '+(d.owner==='user'?'Authorized user workflow':'Studio / Operations'));
   if(d.recorded_job_at)lines.push('Recorded job admission: '+new Date(d.recorded_job_at).toLocaleString());
  }else lines.push('Stage unverified — diagnostics unavailable in this snapshot.','Next action: refresh inventory; verify lifecycle evidence before retrying.');
  const parent=record.productionRequestEvidence;
  if(parent){
   const labels={queued:'Queued',ingest:'Ingest',themes:'Themes',stamp:'Stamp',render:'Render',done:'Done',blocked:'Blocked',escalated:'Escalated',plan:'Plan',prepare:'Prepare',assets:'Assets',variants:'Variants',promote:'Promote'};
   lines.push('Parent request: '+(parent.status||'Unknown')+' · '+(labels[parent.step]||'Stage unverified')+(Number.isFinite(parent.percent)?' · '+parent.percent+'% recorded request progress':''));
   lines.push('Parent assets / plan / variants: '+[parent.masterAssetStatus,parent.outputPlanStatus,parent.variantStatus].map(s=>s||'Unknown').join(' / '));
   const parentAt=Date.parse(parent.jobUpdatedAt||'');
   const parentAge=Number.isFinite(parentAt)&&Number.isFinite(observed)&&parentAt<=observed?Math.floor((observed-parentAt)/60000):null;
   lines.push('Parent job last recorded update: '+(Number.isFinite(parentAt)?new Date(parentAt).toLocaleString():'Unknown')+(parentAge===null?'':' · '+parentAge+' min before snapshot')+' (shared request; not output progress or live heartbeat)');
   if(['blocked','escalated'].includes(parent.step))lines.push('Parent recovery: reconcile the existing request through Studio / Operations; do not create a duplicate.');
  }
  lines.push('Last record update: '+(Number.isFinite(at)?new Date(at).toLocaleString():'Unknown')+(age===null?'':' · '+age+' min before snapshot')+' (not a progress heartbeat)');
  lines.push('Live producer activity / elapsed execution: unverified');
  return lines;
 }
 // Exact production observation, deliberately not the ordinary editable draft list.
 // The dashboard returns output IDs, not verified Production Request IDs.
 // Opening the ordinary editor can reconcile media and stop photo listening.
 function openDashboardProductionRecord(record,profileName,observedAt,sourceDrawer,inventory,profileId=''){
  const nav=document.querySelector('.nav-item[data-page="content"]');
  const production=document.getElementById('page-content');
  if(!nav||!production||record.entity!=='output'||!record.id)throw Error('Exact Production destination unavailable');
  if(sourceDrawer||!production.classList.contains('active'))nav.click();
  if(!production.classList.contains('active'))throw Error('Production navigation was cancelled');
  if(inventory&&typeof window!=='undefined')window.StudioPinProductionInventory?.(inventory,profileId);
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
    make('p','Production mode: '+productionInventoryMode(record)),
    ...productionRecordEvidenceLines(record,observedAt).map(line=>make('p',line)),
    make('p','Snapshot: '+(observedAt?new Date(observedAt).toLocaleString():'Unknown')));
  body.append(make('p','Read-only observation. Output IDs never authorize edits; use the separate, server-authorized manual Drafts list for editable requests.'));
  detail.append(head,body);
  detail.addEventListener('close',()=>{detail.remove();nav.focus();},{once:true});
  document.body.append(detail);
  sourceDrawer?.close();
  detail.showModal();
 }
