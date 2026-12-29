// Home "Pipeline agents" panel. Reads one small saved hourly summary; it never
// starts a dashboard refresh or a database scan. Demand-refresh contract #5098:
// load once with the page, then only when the owner presses Refresh.
const URL_PATH='/api/profiles/overview/v2?agents_hourly=1';
const HOUR=3600_000;
const valid=v=>Number.isSafeInteger(v)&&v>=0;
export const countText=v=>valid(v)?v.toLocaleString('en-US'):'–';
export const hourText=at=>new Date(at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
export function timeText(data){
 if(!data||!Number.isSafeInteger(data.hourEnd))return 'First hourly count is on its way';
 const missing=!data.agents.some(a=>valid(a.previous));
 return 'As of '+hourText(data.hourEnd)+(missing?' · No count for '+hourText(data.hourEnd-HOUR):' · In parentheses: '+hourText(data.hourEnd-HOUR))+(data.late?' · Update is late':'');
}
export function mountAgentPanel(root,{fetcher=fetch,doc=document}={}){
 const time=root.querySelector('[data-agent-time]');
 const button=root.querySelector('[data-agent-refresh]');
 let busy=false,shown=false;
 function show(data){
  const byId=new Map(data.agents.map(a=>[a.id,a]));
  for(const card of root.querySelectorAll('[data-agent]')){
   const a=byId.get(card.dataset.agent)||{},title=card.querySelector('.agent-card-title').textContent;
   card.querySelector('[data-now]').textContent=countText(a.current);
   card.querySelector('[data-before]').textContent='('+countText(a.previous)+')';
   card.setAttribute('aria-label',title+': '+(valid(a.current)?a.current:'not counted')+' now, '+(valid(a.previous)?a.previous:'not counted')+' the hour before. Open list');
  }
  time.textContent=timeText(data);shown=true;
 }
 async function load(){
  if(busy)return;busy=true;button.disabled=true;
  try{
   const r=await fetcher(URL_PATH,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
   const data=r.ok?await r.json():null;
   if(!data?.ok||!Array.isArray(data.agents))throw Error('unavailable');
   show(data);
  }catch{time.textContent=shown?time.textContent.replace(/ · Could not update$/,'')+' · Could not update':'Counts are unavailable right now';}
  finally{busy=false;button.disabled=false;}
 }
 const go=page=>doc.querySelector('.nav-item[data-page="'+page+'"]')?.click();
 button.addEventListener('click',load);
 root.addEventListener('click',event=>{
  const id=event.target.closest?.('[data-agent]')?.dataset.agent;
  if(id==='past_due')(doc.querySelector('#homeDashboardV2 [data-panel="attention"]')||doc.getElementById('homeDashboardV2'))?.scrollIntoView({behavior:'smooth',block:'start'});
  if(id==='failed'){go('outputs');doc.querySelector('[data-pipeline-quick-view="failed"]')?.click();}
  if(id==='ideas')go('ideas');
  if(id==='production')go('content');
  if(id==='quality'){
   go('factory');
   const findings=doc.getElementById('factoryBatchQuality');
   if(findings){findings.open=true;findings.scrollIntoView({behavior:'smooth',block:'start'});}
  }
 });
 return {ready:load()};
}
if(typeof document!=='undefined'){const root=document.getElementById('homeAgentPanel');if(root)mountAgentPanel(root);}
