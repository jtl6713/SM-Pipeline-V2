'use strict';
// Isolated replay of exact retained production photo-sequence assets. No production credentials, callbacks, or writes.
const assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process');
const {createServer}=require('node:http');
const {randomBytes,randomUUID,createHash}=require('node:crypto');
const {setTimeout:sleep}=require('node:timers/promises');
const {performance}=require('node:perf_hooks');
const fs=require('node:fs/promises');
const path=require('node:path');
const win=process.platform==='win32';
const root=win?path.resolve(process.env.QA4403_FIXTURE_ROOT||'.'):path.resolve(__dirname,'../../services/remotion-renderer');
const scratch=path.dirname(path.dirname(root));
const token=randomBytes(32).toString('hex');
const callbackToken=randomBytes(32).toString('hex');
const receipts=[];
const batchSize=Number(process.env.QA4403_FULL_BATCH);
const cases=[11776,11777,11779];
const frames=1683;
const sources=['job-20261211221404-92c56c37-fa51ebce005de551c0c5d6773e0dada2','job-20261211221622-1d70e97d-0747db1be6dd6f36473ecad6b330ae78','job-20261211221846-ebc5ec54-b8e9ea908609a7b5833beaaa7111be96'];
const callback=createServer((req,res)=>{
  if(req.method!=='POST'||req.headers.authorization!=='Bearer '+callbackToken){res.writeHead(403);res.end();return;}
  let raw='';req.on('data',chunk=>{raw+=chunk;if(raw.length>65536)req.destroy()});
  req.on('end',()=>{try{receipts.push(JSON.parse(raw));res.writeHead(200);res.end('ok')}catch{res.writeHead(400);res.end()}});
});
const listen=async server=>{await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});return server.address().port};
async function main(){
  assert.equal(win,true);assert.ok([1,2,3].includes(batchSize));assert.equal(process.env.QA4403_WINDOWS_ISOLATED,'1');assert.match(path.basename(scratch),/^issue4403-fixture-[a-f0-9]{32}$/);assert.equal(path.basename(root),'remotion-renderer');assert.equal(path.basename(path.dirname(root)),'services');
  const staged=JSON.parse(await fs.readFile(path.join(scratch,'full-length-stage.json'),'utf8'));
  assert.equal(staged.source,'43abd5b7240f56ecda4e7118ace04458aa9a2c36');assert.equal(staged.cases.length,3);
  for(const entry of staged.cases){assert.ok(cases.includes(entry.output));assert.equal(entry.job,sources[cases.indexOf(entry.output)]);assert.equal(entry.files.length,13);const raw=await fs.readFile(path.join(scratch,'cases',entry.output+'.json'));assert.equal(createHash('sha256').update(raw).digest('hex'),entry.propsSha256);for(const file of entry.files){assert.match(file.name,/^[A-Za-z0-9_. -]+$/);assert.ok(!['.','..'].includes(file.name));const data=await fs.readFile(path.join(root,'job-assets',entry.job,file.name));assert.equal(createHash('sha256').update(data).digest('hex'),file.sha256);assert.equal(data.length,file.bytes);}}
  const checkProductionFence=async()=>{if(!win)return;const resp=await fetch('http://127.0.0.1:3333/health',{signal:AbortSignal.timeout(3000),redirect:'error'});const h=await resp.json();assert.ok(resp.ok&&h.ok&&h.admissionFence.admissionClosed&&h.admissionFence.activeAcceptedOperations===0&&h.admissionFence.remainingMs>15000&&h.remotionActiveRenders===0&&h.remotionPreparingJobs===0&&h.remotionQueuedRenders===0,'production isolation fence unavailable')};
  await checkProductionFence();
  const callbackPort=await listen(callback),reservation=createServer(),port=await listen(reservation);
  await new Promise(ok=>reservation.close(ok));
  const origin='http://127.0.0.1:'+port;
  // Deliberately construct, rather than inherit, the renderer environment.
  const child=spawn(process.execPath,['render-server.js'],{cwd:root,stdio:['ignore','ignore','ignore'],env:{
    PATH:process.env.PATH,HOME:win?scratch:process.env.HOME,CI:'true',PORT:String(port),
    ...(win?{SystemRoot:process.env.SystemRoot,COMSPEC:process.env.COMSPEC||process.env.ComSpec,PATHEXT:process.env.PATHEXT,USERPROFILE:scratch,LOCALAPPDATA:scratch,APPDATA:scratch,TEMP:path.join(scratch,'tmp'),TMP:path.join(scratch,'tmp'),REMOTION_TEMP_PROFILE_ROOT:path.join(scratch,'tmp'),npm_config_cache:path.join(scratch,'npm-cache'),npm_config_offline:'true',REMOTION_PRIVATE_RENDER_TEMP:'1'}:{}),
    PIPELINE_RUNNER_INTERNAL_URL:'http://127.0.0.1:'+callbackPort,
    STUDIO_R5_CALLBACK_URL:'http://127.0.0.1:'+callbackPort+'/fixture',
    STUDIO_R5_CALLBACK_SECRET:callbackToken,REMOTION_ADMISSION_TOKEN:token,
    REMOTION_CLEANUP_TOKEN:randomBytes(32).toString('hex'),
    REMOTION_MAX_CONCURRENT:'3',REMOTION_RESOURCE_CAPACITY_TRIAL:'1'
  }});
  const request=async(route,body,claim)=>{
    const r=await fetch(origin+route,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'}),...(claim?{'X-Studio-Render-Claim':claim}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:'error',signal:AbortSignal.timeout(10000)});
    return {status:r.status,data:await r.json()};
  };
  const until=async(fn,ms)=>{const end=performance.now()+ms;while(performance.now()<end){assert.equal(child.exitCode,null,'renderer exited');const v=await fn();if(v)return v;await sleep(250)}throw Error('bounded wait expired')};
  const cap=async()=>{const r=await request('/internal/render-capacity');assert.equal(r.status,200);return r.data};
  const ready=async(n)=>{
    let last;
    try{return await until(async()=>{last=await cap();return last.execution.reserved===0&&last.execution.available>=n?last:null},45000)}
    catch(e){console.log('4403_CAPACITY_BLOCKED='+JSON.stringify({requested:n,execution:last?.execution,sample:last?.sample,reason:last?.recommendation?.reason}));throw Error('unchanged host capacity floor not satisfied; no forced admission')}
  };
  const localSource=async(src,job)=>{
    const u=new URL(src);assert.equal(u.origin,'http://127.0.0.1:3333');
    const p=decodeURIComponent(u.pathname);assert.ok(p.startsWith('/job-assets/'+job+'/'));
    const name=p.slice(('/job-assets/'+job+'/').length);assert.match(name,/^[A-Za-z0-9_. -]+$/);assert.ok(!['.','..'].includes(name));assert.ok(!u.search&&!u.hash);
    const files=staged.cases.find(c=>c.job===job).files;assert.ok(files.some(f=>f.name===name),'source not in exact staged manifest');
    return origin+'/job-assets/'+job+'/'+encodeURIComponent(name);
  };
  const bodyFor=async(index)=>{
    const output=cases[index],job=sources[index],p=JSON.parse(await fs.readFile(path.join(scratch,'cases',output+'.json'),'utf8'));
    assert.equal(p.durationInFrames,frames);assert.equal(p.width,1080);assert.equal(p.height,1920);assert.equal(p.fps,30);assert.equal(p.clips.length,10);
    // Preserve actual localized render composition and all timing, styling, motion,
    // overlays, narration and music settings. Remove only production ownership,
    // unused thumbnail aliases and original Drive-download references.
    delete p.selected_photo_render_identity;delete p.studio_selected_photo_admission_v1;
    delete p.coverUrl;delete p.thumbnailUrl;delete p.voiceoverUrl;
    assert.ok(!p.youtubeFirstFrame||p.youtubeFirstFrame.enabled!==true,'unexpected YouTube first-frame policy');
    delete p.youtubeFirstFrame;
    for(const clip of p.clips){
      assert.ok(!clip.assetVariants||Object.keys(clip.assetVariants).length===0);
      clip.src=await localSource(clip.src,job);delete clip.url;delete clip.googleDriveFileId;delete clip.google_drive_file_id;
      if(clip.voiceover?.src){clip.voiceover.src=await localSource(clip.voiceover.src,job);delete clip.voiceover.url;}
    }
    for(const kind of ['music','voiceover']){assert.ok(p[kind]?.src,kind+' missing');p[kind].src=await localSource(p[kind].src,job);delete p[kind].url;}
    assert.ok(p.watermarkRequired===true);p.watermarkUrl=await localSource(p.watermarkUrl,job);
    const walk=v=>{if(typeof v==='string'&&/^https?:\/\//i.test(v)){assert.equal(new URL(v).origin,origin,'nonisolated URL in replay');}else if(v&&typeof v==='object'){for(const child of Object.values(v))walk(child);}};walk(p);
    return {...p,compositionId:'ChicagoShiningPhotoSequence',artifactLifecycle:1,filename:'qa4403-full-'+output+'.mp4'};
  };
  const submit=async(index)=>{
    const claim=randomUUID(),body=await bodyFor(index);
    const r=await request('/render',body,claim);
    assert.equal(r.status,200,JSON.stringify({status:r.status,error:r.data.error}));assert.equal(r.data.accepted,true);
    const url=new URL(r.data.renderUrl);assert.equal(url.origin,origin);
    assert.match(r.data.jobId,/^job-[A-Za-z0-9_-]+$/);
    const name=path.basename(url.pathname);assert.ok(name.startsWith('managed-v1-'+r.data.jobId+'-'));
    return {claim,id:r.data.jobId,name,sourceOutput:cases[index]};
  };
  const batch=async(n)=>{
    await checkProductionFence();
    const before=await ready(n);
    const t=performance.now(), jobs=[];
    // Start distinct requests together; the production reservation code still decides admission.
    const result=await Promise.allSettled(Array.from({length:n},(_,i)=>submit(i)));
    for(const r of result)if(r.status==='fulfilled')jobs.push(r.value);
    // If the second admission legitimately defers, retain accepted jobs and finish observing them.
    const admissionErrors=result.filter(r=>r.status==='rejected');
    assert.equal(new Set(jobs.map(x=>x.id)).size,jobs.length);
    let overlap=false,peakActive=0,peakPhysical=0,physicalEvidence=[],peakCpu=0,minRam=Number.MAX_SAFE_INTEGER,sampleCount=0;
    const finished=new Map();
    await until(async()=>{
      await checkProductionFence();
      const h=(await request('/health')).data,c=await cap();
      if(c.sample){sampleCount++;minRam=Math.min(minRam,c.sample.freeMemory);if(typeof c.sample.cpuBusy==='number')peakCpu=Math.max(peakCpu,c.sample.cpuBusy)}
      const active=h.remotionJobs.filter(j=>jobs.some(x=>x.id===j.jobId)&&j.status==='rendering'&&j.holdsRemotionSlot).length;
      peakActive=Math.max(peakActive,active);assert.ok(h.remotionActiveRenders<=3);
      if(n>1&&active===n&&h.remotionActiveRenders===n)overlap=true;
      const statuses=await Promise.all(jobs.filter(j=>!finished.has(j.id)).map(async j=>({id:j.id,data:(await request('/status/'+j.id)).data})));
      const live=statuses.filter(x=>x.data.jobId===x.id&&x.data.status==='rendering'&&x.data.holdsRemotionSlot&&Number.isSafeInteger(x.data.childPid)&&x.data.childPid>0).filter(x=>{try{process.kill(x.data.childPid,0);return true}catch{return false}});
      const confirmation=(await request('/health')).data;
      const stable=live.filter(x=>confirmation.remotionJobs.some(j=>j.jobId===x.id&&j.status==='rendering'&&j.holdsRemotionSlot)).filter(x=>{try{process.kill(x.data.childPid,0);return true}catch{return false}});
      const physical=new Set(stable.map(x=>x.data.childPid)).size;
      if(physical>peakPhysical){peakPhysical=physical;physicalEvidence=stable.map(x=>({jobId:x.id,pid:x.data.childPid,observedAt:new Date().toISOString()}));}
      for(const j of jobs){if(finished.has(j.id))continue;const s=await request('/status/'+j.id);assert.equal(s.status,200);assert.equal(s.data.filename,j.name);if(['completed','failed'].includes(s.data.status))finished.set(j.id,s.data.status)}
      return finished.size===jobs.length&&c.execution.reserved===0;
    },180000);
    const elapsed=(performance.now()-t)/1000;
    console.log('4403_BATCH='+JSON.stringify({requested:n,accepted:jobs.length,admissionErrors:admissionErrors.map(r=>String(r.reason)),seconds:elapsed,peakActive,peakPhysical,physicalEvidence,overlap,sampleCount,peakCpu,minRam,initialRam:before.sample.freeMemory}));
    for(const j of jobs){
      assert.equal(finished.get(j.id),'completed','synthetic render failed');
      const file=path.join(root,'out',j.name), bytes=await fs.readFile(file);
      const hash=createHash('sha256').update(bytes).digest('hex');
      const proof=await request('/internal/terminal-proof/'+j.id,undefined,j.claim);
      assert.equal(proof.status,200);assert.equal(proof.data.claim_id,j.claim);assert.equal(proof.data.job_id,j.id);
      assert.equal(proof.data.status,'completed');assert.equal(proof.data.artifact.sha256,hash);assert.equal(proof.data.artifact.size_bytes,bytes.length);
      const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_entries','stream=codec_type,codec_name,width,height,nb_read_frames,r_frame_rate:format=duration','-of','json',file],{encoding:'utf8',timeout:30000}));const v=probe.streams.find(s=>s.codec_type==='video');assert.equal(probe.streams.filter(s=>s.codec_type==='audio').length,1);assert.ok(Math.abs(Number(probe.format.duration)-56.1)<0.12);
      assert.equal(v.codec_name,'h264');assert.equal(v.width,1080);assert.equal(v.height,1920);assert.equal(Number(v.nb_read_frames),frames);assert.equal(v.r_frame_rate,'30/1');
      execFileSync('ffmpeg',['-v','error','-xerror','-i',file,'-map','0:v:0','-map','0:a:0','-f','null','-'],{timeout:30000});
      await until(async()=>receipts.some(r=>r.jobId===j.id&&r.status==='completed'),10000);
      assert.equal(receipts.filter(r=>r.jobId===j.id).length,1);
      console.log('4403_MEDIA='+JSON.stringify({jobId:j.id,sha256:hash,bytes:bytes.length,frames,codec:'h264',decode:'PASS',audio:'decoded',sourceOutput:j.sourceOutput,durationSeconds:56.1}));
    }
    assert.equal(admissionErrors.length,0,'one or more claims deferred; no overlap acceptance');
    assert.equal(jobs.length,n);assert.equal(peakActive,n,'actual simultaneous slot holders not observed');assert.equal(peakPhysical,n,'distinct live child PIDs not observed');
    if(n>1)assert.equal(overlap,true);
    return elapsed;
  };
  let proof;
  try{
    const h=await until(async()=>{try{return (await request('/health')).data}catch{return null}},30000);
    assert.equal(h.remotionMaxConcurrent,3);assert.equal(h.remotionExecutionCapacity.enabled,true);
    // One fresh isolated renderer per batch. Same saved production scene and
    // 56.1-second duration, distinct platform variants, no canonical IDs.
    const seconds=await batch(batchSize);
    assert.equal(receipts.length,batchSize);
    proof={requested:batchSize,seconds,sourceOutputs:cases.slice(0,batchSize),framesPerVideo:frames,durationSeconds:56.1,realSimultaneousJobs:batchSize,production:false,windowsHost:true,audioDecoded:true};
  }finally{
    if(child.exitCode===null&&child.signalCode===null){
      const stopped=new Promise(ok=>child.once('exit',ok));
      execFileSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{timeout:10000,stdio:'ignore'});
      await Promise.race([stopped,sleep(5000).then(()=>{if(child.exitCode===null&&child.signalCode===null)throw Error('isolated_renderer_exit_unverified');})]);
    }
    await new Promise((ok,no)=>callback.close(err=>err?no(err):ok()));
  }
  assert.ok(proof);console.log('4403_FULL_LENGTH_PASS='+JSON.stringify(proof));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;if(callback.listening)callback.close()});
