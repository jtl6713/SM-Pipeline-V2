// Read-only layout regression: real Studio HTML/CSS, no API calls or production data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const root = __dirname;
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  .replace(/<link[^>]*href="\/assets\/([^"?]+)[^>]*>/g, (_, file) =>
    '<style>' + fs.readFileSync(path.join(root, 'assets', file), 'utf8') + '</style>');
(async () => {
  const engines = process.env.STUDIO_LAYOUT_CHROMIUM_ONLY === '1' ? { chromium } : { chromium, webkit };
  for (const [name, engine] of Object.entries(engines)) {
    const browser = await engine.launch({ headless: true });
    try {
      for (const width of [375, 390, 430, 768, 1280]) {
        const page = await browser.newPage({ hasTouch: width <= 768, viewport: { width, height: 844 } });
        await page.route('**/*', route => route.abort());
        await page.setContent(html);
        const profile = page.locator('#studioProfileSelect');
        assert.ok(await profile.isVisible(), `${name} ${width}: profile selector visible before JavaScript`);
        const profileBox = await profile.boundingBox();
        assert.ok(profileBox.x >= 0 && profileBox.x + profileBox.width <= width, `${name} ${width}: profile fits viewport`);
        await page.evaluate(() => {
          document.querySelectorAll('.page').forEach(el => el.classList.remove('active'));
          document.querySelector('#page-outputs').classList.add('active');
          document.querySelector('#outputsList').innerHTML = '<table class="data-table pipeline-compact-table"><thead><tr>' +
            ['Content', 'Platform', 'Status', 'Progress', 'Schedule (your time)', 'Actions'].map(s => '<th>' + s + '</th>').join('') +
            '</tr></thead><tbody><tr>' + Array(6).fill('<td>Output</td>').join('') + '</tr></tbody></table>';
        });
        const result = await page.evaluate(() => {
          const table = document.querySelector('.pipeline-compact-table');
          const headers = [...table.querySelectorAll('th')];
          const cells = [...table.querySelectorAll('td')];
          return {
            rowDisplay: getComputedStyle(table.querySelector('thead tr')).display,
            alignment: headers.every((h, i) => Math.abs(h.getBoundingClientRect().x - cells[i].getBoundingClientRect().x) < 1),
            sameRow: headers.every(h => Math.abs(h.getBoundingClientRect().y - headers[0].getBoundingClientRect().y) < 1),
            calendarHidden: getComputedStyle(document.querySelector('#pipelineScheduleOverview')).display === 'none',
            contentControls: ['#pipelineContentFrom', '#pipelineContentTo', '#pipelineContentSize', '#pipelineContentPrev', '#pipelineContentNext']
              .map(selector => {
                const element = document.querySelector(selector);
                if (!element) throw new Error('Missing Pipeline pagination control: ' + selector);
                const rect = element.getBoundingClientRect();
                return { selector, left: rect.left, right: rect.right, width: rect.width, height: rect.height };
              }),
            defaultPageSize: document.querySelector('#pipelineContentSize').value,
            titleHeight: document.querySelector('.pipeline-page-heading h1').getBoundingClientRect().height,
          };
        });
        assert.equal(result.rowDisplay, 'table-row', `${name} ${width}: native heading row`);
        assert.ok(result.alignment && result.sameRow, `${name} ${width}: headings align with columns`);
        assert.ok(result.titleHeight > 0, `${name} ${width}: page title visible`);
        assert.ok(result.calendarHidden, `${name} ${width}: calendar hidden in default Content List`);
        assert.equal(result.defaultPageSize, '10', `${name} ${width}: 10 content groups per page by default`);
        assert.ok(result.contentControls.every(rect =>
          rect.width > 0 && rect.height > 0 && rect.left >= -1 && rect.right <= width + 1),
          `${name} ${width}: content pagination and local-date controls stay within viewport`);
        for (const view of ['list', 'calendar']) {
          const selector = page.locator('[data-pipeline-workspace-view="' + view + '"]');
          assert.ok(await selector.isVisible(), name + ' ' + width + ': workspace selector visible');
          const rect = await selector.boundingBox();
          assert.ok(rect.x >= -1 && rect.x + rect.width <= width + 1, 'workspace selector fits viewport');
        }
        await page.evaluate(() => {
          const host = document.querySelector('#page-outputs');
          host.dataset.pipelineWorkspace = 'calendar';
          document.querySelector('#pipelineScheduleOverview').classList.remove('pipeline-schedule-collapsed');
        });
        assert.ok(await page.locator('#pipelineScheduleOverview').isVisible(), 'calendar view visible');
        assert.ok(!(await page.locator('#pipelineContentControls').isVisible()), 'calendar hides list controls');
        assert.ok(!(await page.locator('#pipelineContentListPanel').isVisible()), 'calendar hides content list');
        await page.evaluate(() => { document.querySelector('#page-outputs').dataset.pipelineWorkspace = 'list'; });
        assert.ok(await page.locator('#pipelineContentControls').isVisible(), 'list restored');
        assert.ok(!(await page.locator('#pipelineScheduleOverview').isVisible()), 'calendar hidden on list');
        console.log(`PASS ${name} ${width}px: title, headings, column alignment, workspace views`);
        const views = page.locator('[data-pipeline-workspace-view]');
        const appSource=fs.readFileSync(path.join(root,'assets','app-item4-1008.js'),'utf8');
        const extract=(a,b)=>{const x=appSource.indexOf(a),y=appSource.indexOf(b,x);assert.ok(x>=0&&y>x);return appSource.slice(x,y);};
        assert.equal(await views.count(), 3);
        assert.equal(await views.nth(2).textContent(), 'Key Dates');
        assert.equal(await views.nth(2).isVisible(), false);
        await page.addScriptTag({content: `(() => {
          const $ = id => document.getElementById(id);
          const studioProfiles = [{id:'chi',city_label:'Chicago'}], selectedProfileId='chi';
          const crypto = {randomUUID:()=> 'local-test-event'};
          let pipelineOwnerActionRequestGeneration=0, pipelineListUnverified=false, pipelineScheduleGridOpen=false;
          function resetPipelineCalendarWorkspace(){}
          function updatePipelineApproveAllButton(){}
          function loadPage(){}
          window.reads=0;
          async function api(url, options){
            if(url!=='/api/operations/schedule-settings?key_dates=1'||options.method) throw Error('Unexpected request');
            window.reads++;
            return {revision:'1',events:[{id:'christmas',name:'Christmas',rule:'christmas',profile:'*',lead:14,enabled:true,auto:false,brief:'Holiday greetings'}]};
          }
          ${extract('  function sessionCanOpenOperations(', '\n  }')}
          }
          ${extract('  function applyOperationsNavVisibility(', '  async function refreshOperationsNavFromSession(')}
          ${extract('  let keyDateRevision=', '  async function loadOperationsScheduleSettings(')}
          ${extract('  function setPipelineWorkspace(', '  $("pipelineContentPrev")')}
          window.asAdmin = tenant_admin => applyOperationsNavVisibility({authorized:true,permissions:{tenant_admin}});
          window.asAdmin(false);
        })();`});
        assert.equal(await views.nth(2).isVisible(), false);
        await page.evaluate(() => window.asAdmin(true));
        assert.equal(await views.nth(0).getAttribute('aria-pressed'), 'true');
        assert.equal(await views.nth(1).getAttribute('aria-pressed'), 'false');
        for (const control of await views.all()) {
          const rect = await control.boundingBox();
          assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= width + 1,
            name + ' ' + width + ': workspace control fits viewport');
        }
        const press = control => width <= 768 ? control.tap({timeout:5000}) : control.click({timeout:5000});
        await press(views.nth(2));
        assert.equal(await views.nth(2).getAttribute('aria-pressed'), 'true');
        assert.ok(await page.locator('#pipelineKeyDates #kdEditor').isVisible());
        for (const id of ['pipelineContentListPanel','pipelineScheduleOverview','pipelineApproveAll']) {
          assert.equal(await page.locator('#'+id).isVisible(),false);
        }
        await press(page.locator('#kdAdd'));
        const draft=page.locator('#kdList input[name=name]').last();
        await draft.fill('Chicago River Dyeing');
        for (const field of await page.locator('#kdEditor :is(input,select,textarea,button)').all()) {
          const box=await field.boundingBox();
          assert.ok(box && box.x>=-1 && box.x+box.width<=width+1, name+' '+width+' Key Dates field fits');
        }
        await press(views.nth(1));
        assert.ok(await page.locator('#pipelineScheduleOverview').isVisible());
        assert.equal(await page.locator('#keyDatesAdminHost #keyDatesPanel').count(),1);
        await press(views.nth(2));
        assert.equal(await draft.inputValue(),'Chicago River Dyeing');
        assert.equal(await page.evaluate(()=>window.reads),1);
        await press(views.nth(0));
        assert.ok(await page.locator('#pipelineContentListPanel').isVisible());
        console.log('PASS '+name+' '+width+'px Key Dates permissions, navigation, draft retention and layout');
        // Exercise the CSS state contract independently as well.
        await page.locator('#page-outputs').evaluate(el => { el.dataset.pipelineWorkspace = 'calendar'; });
        assert.ok(await page.locator('#pipelineScheduleOverview').isVisible(), 'calendar visible in calendar view');
        assert.ok(!(await page.locator('#pipelineContentControls').isVisible()), 'pagination hidden in calendar view');
        assert.ok(!(await page.locator('#pipelineContentListPanel').isVisible()), 'content list hidden in calendar view');
        const calendarBox = await page.locator('#pipelineScheduleOverview').boundingBox();
        assert.ok(calendarBox && calendarBox.x >= -1 && calendarBox.x + calendarBox.width <= width + 1,
          name + ' ' + width + ': calendar view fits viewport');
        await page.locator('#page-outputs').evaluate(el => { el.dataset.pipelineWorkspace = 'list'; });
        assert.ok(await page.locator('#pipelineContentControls').isVisible(), 'pagination restored');
        assert.ok(!(await page.locator('#pipelineScheduleOverview').isVisible()), 'calendar hidden after return to list');


        await page.evaluate(() => {
          document.querySelector('#page-outputs').classList.remove('active');
          document.querySelector('#page-ideas').classList.add('active');
        });
        const ideasLayout = await page.evaluate(() => {
          const heading = document.querySelector('#page-ideas .heading-actions');
          const selectors = {
            group: '#ideaGeneratePanel',
            count: '#ideaGenerateCount',
            quality: '#ideaGenerateQuality',
            generate: '#ideaGenerateSubmit',
          };
          // The current Ideas UI groups Quantity, Quality and Generate Ideas in a
          // single panel. The old standalone #generateIdeasButton was removed.
          const elements = Object.fromEntries(Object.entries(selectors)
            .map(([key, selector]) => [key, document.querySelector(selector)]));
          for (const [key, element] of Object.entries(elements)) {
            if (!element) throw new Error('Missing current Ideas generator element: ' + key);
          }
          const box = element => {
            const rect = element.getBoundingClientRect();
            return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom,
              width: rect.width, height: rect.height };
          };
          return {
            title: document.querySelector('#ideaGenerateHeading')?.textContent.trim(),
            actionCount: heading.querySelectorAll(':scope > button').length,
            group: box(elements.group),
            count: box(elements.count),
            quality: box(elements.quality),
            generate: box(elements.generate),
          };
        });
        assert.equal(ideasLayout.title, 'AI Idea Generation',
          name + ' ' + width + ': current generator panel heading');
        assert.equal(ideasLayout.actionCount, 4,
          name + ' ' + width + ': existing Ideas toolbar actions preserved');
        assert.ok(ideasLayout.group.width > 0 && ideasLayout.group.left >= -1 &&
          ideasLayout.group.right <= width + 1,
          name + ' ' + width + ': Ideas generator panel fits viewport');
        for (const field of ['count', 'quality', 'generate']) {
          const rect = ideasLayout[field];
          assert.ok(rect.width > 0 && rect.height > 0 &&
            rect.left >= ideasLayout.group.left - 1 &&
            rect.right <= ideasLayout.group.right + 1,
            name + ' ' + width + ': ' + field + ' is visible inside generation panel');
        }
        console.log('PASS ' + name + ' ' + width +
          'px: Ideas quantity, quality, and Generate button grouped and responsive');
        // Render the actual Ideas row. The fixture is read-only; native disclosure is real.
        const escapeHtml=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
        const ctx=require('node:vm').createContext({escapeHtml,value:escapeHtml,dateValue:String,badge:s=>'<span class="badge">'+escapeHtml(s)+'</span>',ordinaryEditorGuardActive:true,ideaIsPromoted:()=>false,ideaHasProductionRequest:()=>false,ideaCanModify:()=>true,ideaCanPromote:()=>true,ideaShowPromoteAction:()=>false,ideaDraftNeedsTimeline:()=>false,ideaTimelineRowButtonLabel:()=>'Create VO timeline',ideaInlineDeleteAllowed:()=>true,ideaInlineModeAllowed:()=>false,ideaInlineModeHtml:()=>'',ideaRowDeletesInFlight:new Set(),candidateMediaUiAllowed:i=>i?.candidate_media_editable===true,ideaRowWatchInFlight:new Set(),ideaInlineWatchAllowed:i=>i?.candidate_photo_watch_eligible===true});
        require('node:vm').runInContext(extract('  function ideaPhotoRequirement(', '  async function toggleIdeaWatchFromRow(')+extract('  function automaticSelectedVoCandidate(', '  // The API maps this field')+extract('  function ideaStatusLabel(', '  function ideaIsPromoted(')+extract('  function ideaAutomaticProgressText(', '  function updateIdeaDrawer(')+extract('  const expandedIdeaDetails = new Set();','  function upsertIdeaInCache('),ctx);
        const base={id:'fixture0',candidate_id:2528,title:'Lockport: The Canal That Transformed Chicago',production_mode:null,production_source:null,content_type:null,status:'Generated',candidate_media_editable:true,candidate_media_requires_new:true,required_new_image_count:8,photo_wait_status:'Not Needed',summary:'Create original narration. Explore the region’s transportation history.',library_asset_ids:['rec1','rec2','rec3'],library_asset_kinds:{rec1:'photo',rec2:'photo',rec3:'photo'},candidate_photo_watch_eligible:true,content_profile_links:['recChicago'],candidate_media_watch:{enabled:true,status:'matches',last_scan_at:new Date().toISOString()}};
        const fixtures=[base,{...base,id:'fixture1',candidate_id:2530,title:'Mixed media example',production_mode:'manual',production_notes:'ez-input=photos-and-clips'},{...base,id:'fixture2',candidate_id:2531,title:'Clips example',production_mode:'manual',production_notes:'ez-input=video-clips'}];
        const markup='<table class="data-table idea-table"><tbody>'+fixtures.map(i=>ctx.ideaRowHtml(i)).join('')+'</tbody></table>';
        await page.locator('#ideasList').evaluate((el,html)=>{el.innerHTML=html;},markup);
        for(const [i,expected] of ['stills','mixed','clips'].entries()){
          const row=page.locator('[data-idea-row="fixture'+i+'"]'),host=row.locator('.idea-workflow-summary');
          const workflow=host.locator('.idea-workflow-name'),media=host.locator('.idea-workflow-media'),progress=host.locator('.idea-media-collection');
          assert.ok(await workflow.isVisible()&&await media.isVisible()&&await progress.isVisible());
          assert.equal(await media.getAttribute('data-media-capability'),expected);
          assert.equal(await media.locator('svg').count(),2);
          assert.equal(await media.locator('[data-supported=true]').count(),expected==='mixed'?2:1);
          for(const icon of await media.locator('svg').all()){const b=await icon.boundingBox();assert.ok(b&&b.width>=18&&b.height>=18);}
          const w=await workflow.boundingBox(),m=await media.boundingBox(),p=await progress.boundingBox();
          assert.ok(m.y>=w.y+w.height-1&&p.y>=m.y+m.height-1,'workflow, media, progress separate');
          assert.ok([w,m,p].every(b=>b.x>=-1&&b.x+b.width<=width+1),'workflow fits viewport');
          const meter=row.locator('progress');assert.equal(await meter.getAttribute('value'),'3');assert.equal(await meter.getAttribute('max'),'8');
          assert.ok(await row.locator('[data-idea-watch]').isVisible());
          const more=row.locator('.idea-more-actions > summary'),del=row.locator('[data-idea-delete]');
          assert.ok(await more.isVisible());assert.equal(await del.isVisible(),false);
          const mb=await more.boundingBox();assert.ok(mb.width>=44&&mb.height>=44);
          await more.click();assert.ok(await del.isVisible());assert.ok(await row.locator('.idea-more-panel [data-idea-id]').isVisible());
          await more.click();assert.equal(await del.isVisible(),false);
          if(width<=900){assert.ok(await row.locator('.idea-card-meta').isVisible());assert.equal(await row.locator('.idea-row-status .idea-lifecycle-status').isVisible(),false);}
        }
        await page.locator('#ideaWorkflowSummary').evaluate((el,html)=>{el.innerHTML=html;},ctx.ideaWorkflowMarkup(base));
        assert.equal(await page.locator('#ideaWorkflowSummary [data-media-icon="stills"]').count(),1);
        console.log('PASS '+name+' '+width+'px: actual Ideas cards, compatibility, meter and disclosure');
        await page.close();
      }
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

