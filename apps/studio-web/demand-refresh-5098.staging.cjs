const {chromium}=require('playwright');const fs=require('fs');const path=require('path');const assert=require('node:assert/strict');
const root=__dirname;
const profiles=[{id:'recChicago',name:'Chicago Shining',theme:'chicago',city_label:'Chicago'},{id:'recMiami',name:'Miami Shining',theme:'miami',city_label:'Miami'}];
const mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css'};
const browser=async()=>{
 const b=await chromium.launch({headless:true,...(process.env.STUDIO_FIXTURE_BROWSER?{executablePath:process.env.STUDIO_FIXTURE_BROWSER}:{}),args:['--no-sandbox']});
 try{
 for(const width of [390,768,1440]){
 const page=await b.newPage({viewport:{width,height:900}});const calls=[],errors=[];let badIdeas=false,denyAi=false,slowIdeas=false,releaseIdeas=null,slowHome=false,releaseHome=null;
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
 const u=new URL(route.request().url()); const p=u.pathname;
 if(p.startsWith('/api/')){
 const method=route.request().method();calls.push({path:p,query:u.search,method});
 if(method!=='GET') return route.fulfill({status:405,json:{ok:false,error:'fixture denies writes'}});
 let json={ok:true,records:[]},status=200;
 if(p==='/api/profiles')json={ok:true,records:profiles,default_profile_id:profiles[0].id};
 if(p==='/api/session')json={ok:true,authenticated:true,authorized:true,user:{display_name:'Fixture'},permissions:{tenant_admin:true,publishing_control:true,production_configure:true,outputs_review:true}};
 if(p==='/api/health')json={ok:true,build:'fixture'};
 if(p==='/api/ai-api'){if(denyAi){status=403;json={ok:false};}else json={ok:true,preferred_provider:'Azure',runner_connected:true};}
 if(p==='/api/ideas'){if(slowIdeas&&u.searchParams.has('unpromoted'))await new Promise(resolve=>{releaseIdeas=resolve;});if(badIdeas){status=503;json={ok:false,error:'unavailable'};}else json={ok:true,live:true,observed_at:'2026-12-19T20:00:00Z',records:[]};}
 if(p==='/api/production-mode/capabilities')json={ok:true,ordinary_editor_boundary_enabled:true};
 if(p==='/api/production-requests')json={ok:true,production_mode_scope:'manual',records:[]};
 if(p==='/api/outputs')json={ok:true,read_source:'supabase',records:[],content_groups:[],has_more:false,profile:profiles.find(x=>x.id===u.searchParams.get('profile'))||profiles[0]};
 if(p==='/api/profiles/overview/v2'){
 const selected=u.searchParams.get('panel');
 const panels=['ideas','attention'].map(id=>({id,title:id==='ideas'?'Ideas':'Needs Attention',kind:'bars',points:[],note:'Fixture'}));
 json={ok:true,source:'supabase',generation:'chart-fixture',observedAt:Date.now()-21000,profiles,outputTypes:[],filters:{profileId:'',platform:'',outputType:'',mode:'',days:7},panels:selected?panels.filter(item=>item.id===selected):panels,stale:true};
 }
 if(p==='/api/profiles/overview'){
 if(slowHome)await new Promise(resolve=>{releaseHome=resolve;});
 const keys=['Facebook','Instagram','TikTok','YouTube'];
 const zeros=Object.fromEntries(keys.map(k=>[k,0]));
 const row={id:'rec12345678901234',name:'Chicago',scheduled:zeros,ready_by_platform:zeros,approved_future_by_platform:zeros,awaiting_final_by_platform:zeros,pipeline_by_platform:zeros,approved_calendar_slots:Object.fromEntries(keys.map(k=>[k,[]]))};
 for(const key of ['manual','failed','approval','production','ideas','approved_unpublished','overdue_unpublished','approved_future','approved_past_due','approved_missing_date','pipeline_total'])row[key]=0;
 const section=u.searchParams.get('section');
 if(section==='issues')row.failed=3;
 const fields={scheduled:['ready_by_platform'],issues:['approved_calendar_slots','approved_missing_date','manual','failed'],pipeline:['ideas','approval']};
 const records=section?[Object.fromEntries(['id','name',...fields[section]].map(k=>[k,row[k]]))]:[row];
 json={ok:true,section,records,stale:true,snapshot:true,snapshot_at:Date.now()-21000,snapshot_generation:'fixture-home'};
 }
 if(p==='/api/operations'&&u.searchParams.has('handoff_profile_id'))json={ok:true,profile_id:u.searchParams.get('handoff_profile_id'),handoff:{state:'clear'}};
 if(p==='/api/operations'&&!u.searchParams.has('handoff_profile_id'))json={ok:true,profiles,can_edit_profiles:true,ready_to_publish:[],ready_to_schedule:[]};
 if(p==='/api/factory/desk')json={ok:true,lanes:{needs_eyes:[],auto_high:[],auto_low:[]},controls:{},counts:{}};
 return route.fulfill({status,json});
 }
 if(u.hostname!=='studio-fixture.test')return route.abort();
 const file=path.join(root,p==='/'?'index.html':p);if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file,contentType:mime[path.extname(file)]||'application/octet-stream'});return route.fulfill({status:404,body:''});
 });
 await page.clock.install();await page.goto('http://studio-fixture.test/',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#studioProfileSelect')?.value==='recChicago',null,{timeout:20000});
 await page.waitForTimeout(500);await page.clock.runFor(1500);
 const count=(p,needle='')=>calls.filter(x=>x.path===p&&x.query.includes(needle)).length;
 const clicknav=async(name)=>{await page.locator('[data-page="'+name+'"]').evaluate(el=>el.click());await page.waitForTimeout(300);await page.clock.runFor(1000);};
 const assertIdle=async(paths)=>{const before=paths.map(p=>count(p)), start=calls.length;await page.clock.fastForward(10*60*1000);await page.waitForTimeout(100);await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));});await page.waitForTimeout(100);assert.deepEqual(paths.map(p=>count(p)),before,'idle/focus/visibility '+paths.join(',')+'; new reads '+JSON.stringify(calls.slice(start)));};
 await assertIdle(['/api/profiles/overview','/api/profiles/overview/v2','/api/outputs','/api/ideas','/api/ai-api']);
 const homeFeedback=page.locator('#allProfilesRefreshFeedback');
 assert.match(await homeFeedback.textContent(),/Saved dashboard checked/);
 assert.equal(await homeFeedback.getAttribute('data-demand-status'),'cached');
 assert.match(await homeFeedback.getAttribute('data-home-refresh-ack'),/odd|even/);
 assert.match(await homeFeedback.evaluate(e=>getComputedStyle(e,'::after').animationName),/^studio-home-refresh-confirm/);
 const beforeHome=count('/api/profiles/overview'),beforeCharts=count('/api/profiles/overview/v2');
 await clicknav('ideas');await clicknav('dashboard');
 assert.equal(count('/api/profiles/overview'),beforeHome,'no whole Home request on re-entry');
 assert.equal(count('/api/profiles/overview/v2'),beforeCharts,'no whole chart request on re-entry');
 const sectionLabel=id=>page.locator('[data-refresh-section="'+id+'"] + span');
 const scheduledBefore=await sectionLabel('scheduled').textContent(),pipelineBefore=await sectionLabel('pipeline').textContent();
 const scheduledBody=await page.locator('[aria-label="Scheduled content"] tbody').innerHTML();
 slowHome=true;await page.locator('[data-refresh-section="issues"]').evaluate(e=>e.click());
 await page.waitForFunction(()=>document.querySelector('[data-refresh-section="issues"]')?.disabled===true);
 assert.match(await sectionLabel('issues').textContent(),/Checking saved section/);
 assert.equal(await page.locator('[data-refresh-section="scheduled"]').isEnabled(),true);
 assert.equal(await sectionLabel('scheduled').textContent(),scheduledBefore);
 for(let attempt=0;!releaseHome&&attempt<50;attempt++)await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(typeof releaseHome,'function');slowHome=false;releaseHome();await page.waitForFunction(()=>document.querySelector('[data-refresh-section="issues"] + span')?.textContent.includes('Checked'));
 assert.equal(count('/api/profiles/overview'),beforeHome+1);
 assert.equal(count('/api/profiles/overview','section=issues'),1);
 assert.equal(count('/api/profiles/overview/v2'),beforeCharts);
 assert.equal(await sectionLabel('scheduled').textContent(),scheduledBefore);
 assert.equal(await sectionLabel('pipeline').textContent(),pipelineBefore);
 assert.equal(await page.locator('[aria-label="Scheduled content"] tbody').innerHTML(),scheduledBody);
 assert.match(await page.locator('[aria-label="Issues requiring attention"] tbody').innerText(),/3/);
 const otherChart=await page.locator('[data-panel="attention"]').innerHTML();
 await page.locator('[data-panel="ideas"] button[aria-label="Refresh Ideas"]').evaluate(e=>e.click());
 await page.waitForFunction(()=>document.querySelector('[data-panel="ideas"] [role="status"]')?.textContent.includes('Checked'));
 assert.equal(count('/api/profiles/overview/v2'),beforeCharts+1);
 assert.equal(count('/api/profiles/overview/v2','panel=ideas'),1);
 assert.equal(await page.locator('[data-panel="attention"]').innerHTML(),otherChart);
 assert.equal(count('/api/profiles/overview'),beforeHome+1);
 await assertIdle(['/api/profiles/overview','/api/profiles/overview/v2']);
 await clicknav('ideas');const initial=count('/api/ideas','unpromoted=1');assert(initial>0,'initial Ideas demand');
 const feedback=page.locator('#ideasInventoryFreshness');
 await feedback.waitFor({state:'visible'});
 assert.equal(await feedback.getAttribute('data-demand-status'),'verified');
 const firstChecked=await feedback.textContent();
 assert.match(firstChecked,/Data refreshed at .*:[0-9]{2}/);
 await clicknav('content');await page.clock.runFor(3000);
 slowIdeas=true;await clicknav('ideas');
 await page.waitForFunction(()=>document.getElementById('ideasInventoryFreshness')?.getAttribute('data-demand-status')==='loading');
 assert.match(await feedback.textContent(),/Refreshing data/);
 assert.match(await feedback.evaluate(e=>getComputedStyle(e,'::before').animationName),/studio-refresh-spin/);
 slowIdeas=false;releaseIdeas();await page.waitForFunction(()=>document.getElementById('ideasInventoryFreshness')?.getAttribute('data-demand-status')==='verified');
 assert.notEqual(await feedback.textContent(),firstChecked,'unchanged records still get new checked time');
 badIdeas=true;await page.locator('[data-refresh="ideas"]').evaluate(e=>e.click());await page.waitForFunction(()=>document.getElementById('ideasInventoryFreshness')?.getAttribute('data-demand-status')==='failed');assert.match(await feedback.textContent(),/Refresh failed/);badIdeas=false;

 await assertIdle(['/api/ideas','/api/ai-api','/api/operations']);
 await page.locator('[data-refresh="ideas"]').evaluate(e=>e.click());await page.waitForTimeout(250);assert(count('/api/ideas','unpromoted=1')>initial);
 await page.selectOption('#studioProfileSelect','recMiami');await page.waitForTimeout(250);assert(calls.some(x=>x.path==='/api/ideas'&&x.query.includes('recMiami')&&x.query.includes('unpromoted=1')));
 await clicknav('content');assert(count('/api/production-requests')>0);await assertIdle(['/api/production-requests']);
 await clicknav('outputs');assert(count('/api/outputs','mode=content_page')>0);await assertIdle(['/api/outputs']);
 await clicknav('factory');assert(count('/api/factory/desk')>0);await assertIdle(['/api/factory/desk','/api/factory/approval-batches']);
 await clicknav('operations');
 await page.locator('#operationsTabQueue').evaluate(el=>el.click());await page.waitForTimeout(300);assert(count('/api/operations/queue')>0);
 await assertIdle(['/api/operations/queue']);
 await page.locator('#operationsTabIntake').evaluate(el=>el.click());await page.waitForTimeout(300);
 await page.locator('#operationsIntakeRefresh').evaluate(el=>el.click());await page.waitForTimeout(250);assert(count('/api/operations/intake')>0);
 await assertIdle(['/api/operations/intake','/api/operations']);
 await page.locator('#operationsViewAgent').evaluate(el=>el.click());await page.waitForTimeout(300);
 assert(count('/api/ops/desk/inventory')>0);assert(count('/api/ops/desk/activity')>0);
 await assertIdle(['/api/ops/desk/inventory','/api/ops/desk/activity','/api/factory/approval-batches']);
 assert.equal(calls.filter(x=>x.method!=='GET').length,0,'no mutations');
 assert.deepEqual(errors,[],'browser errors');
 console.log(width+'px: demand entry, manual, scope change, 10m idle Home/Ideas/Production/Pipeline/Factory/Operations: PASS; GETs '+calls.length);
 await page.close();
 }
 }finally{await b.close();}
};browser().catch(e=>{console.error(e);process.exitCode=1;});
