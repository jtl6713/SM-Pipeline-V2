// #3289: read-only snapshot projection. Membership and counts originate from
// the same arrays. Unsupported evidence is explicit, not a synthetic zero.
import {evaluateReviewPackage,formalFactoryApprovalReady} from './review-package-readiness.mjs';
import {homeMappedApprovalRecord,homeIdeaContribution,homeOutputContribution,homeApprovedExceptionKind,homeApprovedUpcomingAt,homeApprovedUnpublished,homeOwnerManualActionReason,homeIsUnpublishedFailure,homeOutputInProduction,homeAwaitingApprovalVisible,homeManualPublishHold,HOME_PLATFORMS} from './profile-summary-classification.mjs';
import {productionRouting} from './production-mode-policy.mjs';
import {productionOutputDiagnostic} from './production-output-diagnostics.mjs';
import {MAE_PRIORITY_SCHEDULE_WINDOWS,maeTimeZoneFromTheme,maeNormalizeTimeZone,maeZonedDateTimeParts,maeCivilKey,maeAddCivilDays} from './mae-schedule.mjs';
const lower=v=>String(v??'').trim().toLowerCase();
const date=v=>Date.parse(String(v??''));
const modeOf=r=>productionRouting({source:r.production_source,persistedMode:r.production_mode}).mode||'unknown';
const typeOf=r=>String(r.studio_output_type||r.platform_output_type||r.format||'Unspecified');
const validDays=new Set([7,14,30]);
const safeDate=ms=>Number.isFinite(ms)?new Date(ms).toISOString():null;
function outputView(r){
 return {id:r.id,entity:'output',profileId:r.profileId,title:r.output_title||r.content_title||'Untitled output',number:r.output_id??null,platform:r.platform||null,outputType:typeOf(r),status:r.studio_state||r.output_status||'Unknown',renderStatus:r.render_status||null,reviewStatus:r.review_status||null,publishStatus:r.publish_status||null,scheduledAt:r.scheduled_post_date||null,reason:r.meta_repair_reason||r.publish_error_message||r.remotion_error_message||r.final_file_error_message||null,mode:r.production_mode||'unknown',productionDiagnostic:homeOutputInProduction(r)?productionOutputDiagnostic(r):null,lastRecordUpdateAt:safeDate(date(r.record_updated_at)),productionRequestEvidence:homeOutputInProduction(r)?r.production_request_evidence||null:null};
}
function ideaView(r){return {id:r.id,entity:'idea',profileId:r.profileId,title:r.title||'Untitled idea',number:r.candidate_id??null,status:r.status||'Unknown',mode:modeOf(r),createdAt:r.created_at||null};}
const colors={automatic:'blue',manual:'purple',unknown:'gray',ready:'green',failed:'red',waiting:'amber'};
const slotMinutes=s=>{const [h,m]=s.split(':').map(Number);return h*60+m;};
function windowFor(parts){
 const minutes=parts.hour*60+parts.minute;
 const index=MAE_PRIORITY_SCHEDULE_WINDOWS.findIndex(s=>{const [a,b]=s.split('-').map(slotMinutes);return minutes>=a&&minutes<=b;});
 return ['Morning','Afternoon','Evening'][index]||'Overflow / other';
}
function productionStage(r){
 const status=lower(r.output_status),render=lower(r.render_status),state=lower(r.studio_state);
 if(status==='blocked'||state==='blocked')return 'Blocked';
 if(render==='rendering'||status==='rendering'||state==='rendering')return 'Rendering';
 if(/waiting in render queue|ready for render/.test(render+' '+status))return 'Queued';
 if(state==='preparing assets')return 'Preparing';
 if(state==='retry pending'||r.meta_repair_required===true)return 'Recovery indicated';
 if(status==='in production'||state==='in production')return 'In production (stage unverified)';
 return 'Other / stage unverified';
}
// Factory review candidates are not every in-production output. Preserve the
// established visible count, and identify only explicit review-package evidence.
export function factoryDashboardEvidence(r){
 if(!r||r.test_run_id||lower(r.review_status)==='approved'||confirmedPublic(r))return null;
 const notes=String(r.output_notes||'')+' '+String(r.production_notes||'');
 if(/origin=az-finished-video/i.test(notes)||(/az-auto-queue=1/i.test(notes)&&/ez-input=finished-video/i.test(notes)))return null;
 if(!['ready for review','changes requested'].includes(lower(r.output_status))&&lower(r.review_status)!=='changes requested'&& !homeAwaitingApprovalVisible(r))return null;
 const record=homeMappedApprovalRecord(r),readiness=evaluateReviewPackage(record);
 if(r.factory_review_block_reason)return {stage:r.factory_review_block_reason==='creative_source_replacement_pending'?'Repair / revision indicated':'Blocked review package',readiness:{...readiness,readiness:'BLOCKED',reason:r.factory_review_block_reason}};
 if(formalFactoryApprovalReady(record,readiness)&&homeAwaitingApprovalVisible(r))return {stage:'Ready for approval',readiness};
 if(r.meta_repair_required===true||readiness.reason==='revision_held'||readiness.reason==='required_processing_failed')return {stage:'Repair / revision indicated',readiness};
 if(readiness.reason==='incomplete_review_package'||readiness.readiness==='FAILED')return {stage:'Blocked review package',readiness};
 if(homeAwaitingApprovalVisible(r))return {stage:'Held / preview-only review',readiness};
 return {stage:'Review readiness unverified',readiness};
}
function confirmedPublic(r){
 return Boolean(r.published_at||r.platform_post_url||r.manual_published_url)||lower(r.output_status)==='published'||lower(r.publish_status)==='published'||lower(r.studio_state)==='published'||(r.platform==='YouTube'&&lower(r.youtube_upload_status)==='uploaded'&&lower(r.youtube_privacy_status)==='public'&&r.youtube_video_id);
}
function publishStage(r,now){
 if(lower(r.review_status)!=='approved'||confirmedPublic(r))return '';
 if(r.do_not_publish||homeManualPublishHold(r))return 'Publishing hold';
 if(homeIsUnpublishedFailure(r))return 'Failed (approved output)';
 const ex=homeApprovedExceptionKind(r,now);
 if(ex==='approved_past_due')return 'Approved past due';
 if(ex==='approved_missing_date')return 'Approved no date';
 if(['publishing','uploading','platform processing'].includes(lower(r.studio_state))&&r.publish_remote_progress_verified===true)return 'Publishing in progress';
 if(homeApprovedUpcomingAt(r)>now)return 'Approved & scheduled';
 return 'Other / confirmation required';
}
export function buildDashboardSnapshot(source,profiles,{now=Date.now(),generation,days=7,profileId='',platform='',outputType='',mode=''}={}){
 if(source?.source!=='supabase'||!Array.isArray(source.outputs)||!Array.isArray(source.ideas)||!generation||!Number.isFinite(now)||!validDays.has(days))throw new Error('Invalid dashboard source');
 const profileMap=new Map(profiles.map(p=>[p.id,p]));
 if(profileId&&!profileMap.has(profileId))throw new Error('Profile outside scope');
 if(platform&&!HOME_PLATFORMS.includes(platform))throw new Error('Invalid platform');
 if(mode&&!['automatic','manual','unknown'].includes(mode))throw new Error('Invalid mode');
 const ids=new Set(),groups=new Map();
 const selectProfile=r=>!profileId||r.profileId===profileId;
 const eligibleIdeas=source.ideas.filter(r=>selectProfile(r)&&homeIdeaContribution(r).ideas_not_in_production===1&&(!mode||modeOf(r)===mode));
 const outputs=source.outputs.filter(r=>selectProfile(r)&&!r.test_run_id&&(!platform||r.platform===platform)&&(!outputType||typeOf(r)===outputType)&&(!mode||(r.production_mode||'unknown')===mode));
 for(const r of [...eligibleIdeas,...outputs]){if(!profileMap.has(r.profileId)||!r.id||ids.has(r.id))throw new Error('Invalid dashboard identity');ids.add(r.id);}
 function point(id,label,rows,entity,tone='blue'){
  const records=rows.map(entity==='idea'?ideaView:outputView).sort((a,b)=>a.id.localeCompare(b.id));
  if(groups.has(id))throw new Error('Repeated metric identity');
  groups.set(id,records);
  return {label,tone,count:records.length,drilldown:{metricId:id,entity,snapshotGeneration:generation}};
 }
 const missing=(label,tone='gray')=>({label,tone,count:null,drilldown:null});
 const partition=(prefix,rows,labels,classify,entity,toneBy={})=>labels.map((label,i)=>point(prefix+'.'+i,label,rows.filter(r=>classify(r)===label),entity,toneBy[label]||'blue'));
 const ideas=eligibleIdeas;
 const active=outputs.filter(homeOutputInProduction);
 const failed=outputs.filter(homeIsUnpublishedFailure);
 const approval=outputs.filter(homeAwaitingApprovalVisible);
 const factoryEvidence=new Map(outputs.map(r=>[r.id,factoryDashboardEvidence(r)]).filter(([,e])=>e));
 const factoryCandidates=outputs.filter(r=>factoryEvidence.has(r.id));
 const factoryLabels=['Ready for approval','Held / preview-only review','Repair / revision indicated','Blocked review package','Review readiness unverified'];
 const approved=outputs.filter(r=>publishStage(r,now));
 const legacyApproved=outputs.filter(r=>homeApprovedUnpublished(r,now)&&HOME_PLATFORMS.includes(r.platform));
 const productionLabels=['Queued','Preparing','Rendering','Recovery indicated','Blocked','In production (stage unverified)','Other / stage unverified'];
 const pubLabels=['Approved & scheduled','Approved past due','Approved no date','Publishing in progress','Failed (approved output)','Publishing hold','Other / confirmation required'];
 const attention=[
  ['past_due','Approved past due',r=>homeApprovedExceptionKind(r,now)==='approved_past_due','red'],
  ['no_date','Approved no date',r=>homeApprovedExceptionKind(r,now)==='approved_missing_date','red'],
  ['failed','Unpublished failures',homeIsUnpublishedFailure,'red'],
  ['manual','Owner action required',r=>Boolean(homeOwnerManualActionReason(r)),'amber']
 ];
 const attentionRows=outputs.filter(r=>attention.some(([, ,f])=>f(r)));
 // Separate units: one monitored platform output is counted once even if it
 // appears in Production, Factory, Publishing and/or Attention simultaneously.
 const monitoredOutputs=[...new Map([...active,...factoryCandidates,...approval,...approved,...legacyApproved,...attentionRows].map(r=>[r.id,r])).values()];
 const profileScope=profiles.filter(p=>!profileId||p.id===profileId);
 const profilePoint=(p,entity,rows,tone)=>{
  const metric='work_by_profile.'+entity+'.'+p.id;
  const label=(p.name||p.id)+(entity==='output'?' · outputs':' · ideas');
  const result=point(metric,label,rows.filter(r=>r.profileId===p.id),entity,tone);
  return {...result,drilldown:{...result.drilldown,profileId:p.id}};
 };
 // Additional evidence panels are snapshot-bound. Recent history is not part
 // of the active-inventory denominator, and unavailable ledgers stay null.
 const analytics=source.analytics;
 const historyFilter=r=>selectProfile(r)&&!r.test_run_id&&profileMap.has(r.profileId)&&(!platform||r.platform===platform)&&(!outputType||typeOf(r)===outputType)&&(!mode||(r.production_mode||'unknown')===mode);
 const historyCanonical=new Map(source.outputs.map(r=>[r.id,r]));
 for(const row of [...(analytics?.publication||[]),...(analytics?.production||[]),...(analytics?.recovery?.records||[])]){
  const prior=historyCanonical.get(row.id);
  if(prior&&prior.profileId!==row.profileId)throw Error('Historical output owner mismatch');
  if(!prior)historyCanonical.set(row.id,row);
 }
 const historicalRows=rows=>Array.isArray(rows)?rows.map(r=>historyCanonical.get(r.id)).filter(historyFilter):null;
 const unique=rows=>[...new Map(rows.map(r=>[r.id,r])).values()];
 const pubRows=analytics?.publication;
 const publicRows=historicalRows(pubRows?.filter(r=>r.publicationEvidence==='recorded_public'));
 const stampOnlyRows=historicalRows(pubRows?.filter(r=>r.publicationEvidence==='stamp_only'));
 const productionHistory=historicalRows(analytics?.production);
 const recoveryRows=historicalRows(analytics?.recovery?.records);
 const recoveryEvents=analytics?.recovery?.events;
 const matchingRecovery=predicate=>recoveryRows&&Array.isArray(recoveryEvents)?unique(recoveryRows.filter(r=>recoveryEvents.some(e=>e.outputId===r.id&&predicate(e)))):null;
 const hpoint=(id,label,rows,tone='blue')=>rows===null?missing(label,tone):point(id,label,unique(rows),'output',tone);
 const platformPoints=(prefix,rows,tone)=>HOME_PLATFORMS.map(p=>hpoint(prefix+'.'+p,p,rows&&rows.filter(r=>r.platform===p),tone));
 const recoveryActors=[
  ['desk','Becky / desk agent',e=>['becky','desk_agent'].includes(lower(e.actor)),'purple'],
  ['quality','Quality Agent',e=>['quality_agent','automated-publication-reconciler'].includes(lower(e.actor)),'blue'],
  ['other','Other or unclassified actor',e=>!['becky','desk_agent','quality_agent','automated-publication-reconciler'].includes(lower(e.actor)),'gray']
 ];
 const outcomePoints=[
  ['corrected','Corrected',e=>lower(e.outcome)==='corrected','green'],
  ['blocked','Blocked',e=>lower(e.outcome)==='blocked','red'],
  ['escalated','Escalated / needs decision',e=>['escalated','needs decision'].includes(lower(e.outcome)),'amber'],
  ['awaiting','Awaiting verification',e=>lower(e.outcome)==='awaiting verification','purple'],
  ['other','Other recorded outcome',e=>!['corrected','blocked','escalated','needs decision','awaiting verification'].includes(lower(e.outcome)),'gray']
 ];
 const historyWindow=Number.isFinite(analytics?.from)&&Number.isFinite(analytics?.to)?'Recorded window: '+new Date(analytics.from).toISOString()+' to '+new Date(analytics.to).toISOString()+' (UTC; last seven days). ':'Seven-day evidence unavailable. ';
 const infra=analytics?.infrastructure;
 const infraNote=infra?'Observation at '+new Date(infra.observedAt).toISOString()+': Supabase inventory read succeeded; Windows Runner health: '+infra.runner+'; outage fence '+(infra.outageActive?'active':'not active')+'; production pause '+(infra.productionPaused?'active':'not active')+'; guarded scheduler '+(infra.guardedScheduler?'enabled':'not enabled')+'. ':'Supabase inventory read succeeded; additional infrastructure observation unavailable. ';
 const upcoming=[];
 const windows=['Morning','Afternoon','Evening','Overflow / other'];
 const calendar=new Map();
 for(const p of profiles.filter(p=>!profileId||p.id===profileId)){
  const zone=maeNormalizeTimeZone(p.timezone||maeTimeZoneFromTheme(p.theme));
  const local=maeZonedDateTimeParts(new Date(now),zone);
  const dates=new Set();
  for(let i=0;i<days;i++){
   const civil=maeAddCivilDays(local.year,local.month,local.day,i);
   const day=maeCivilKey(civil.year,civil.month,civil.day);
   dates.add(day);if(!calendar.has(day))calendar.set(day,Object.fromEntries(windows.map(w=>[w,[]])));
  }
  for(const r of outputs.filter(r=>r.profileId===p.id)){
   const ms=homeApprovedUpcomingAt(r);if(!(ms>now))continue;
   const parts=maeZonedDateTimeParts(new Date(ms),zone);
   const day=maeCivilKey(parts.year,parts.month,parts.day);
   if(dates.has(day))calendar.get(day)[windowFor(parts)].push(r);
  }
 }
 for(const [day,byWindow] of [...calendar.entries()].sort(([a],[b])=>a.localeCompare(b))){
  const rows=windows.flatMap(w=>byWindow[w]);
  upcoming.push({day,total:point('upcoming.'+day,day,rows,'output'),segments:windows.map((w,i)=>point('upcoming.'+day+'.'+i,w,byWindow[w],'output',['blue','green','purple','gray'][i]))});
 }
 const panels=[
  {id:'ideas',title:'Ideas',kind:'donut',note:'Unpromoted idea records. Unknown mode is not treated as automatic or manual. Platform and output type filters do not apply to ideas.',total:point('ideas.total','Unpromoted ideas',ideas,'idea'),segments:partition('ideas',ideas,['automatic','manual','unknown'],modeOf,'idea',colors)},
  {id:'production',title:'Production',kind:'donut',note:'Active unfinished platform outputs, excluding failed and held records. Mode comes from the verified typed owner chain; missing/conflicting ownership is unknown. Live producer/lease evidence is not included.',total:point('production.total','Active outputs',active,'output'),segments:partition('production',active,productionLabels,productionStage,'output',{'Blocked':'red','Recovery indicated':'amber','Other / stage unverified':'gray','In production (stage unverified)':'gray'}),extras:[point('production.mode.auto','Automatic active outputs',active.filter(r=>r.production_mode==='automatic'),'output','blue'),point('production.mode.manual','Manual active outputs',active.filter(r=>r.production_mode==='manual'),'output','purple'),point('production.mode.unknown','Unclassified active outputs',active.filter(r=>!r.production_mode),'output','gray'),point('production.failures','Unpublished failures (all stages)',failed,'output','red')]},
  {id:'factory',title:'Approval Factory',kind:'donut',note:'Review candidates partitioned by the existing package readiness and formal approval predicates. Existing Needs Eyes count remains separate. Record evidence does not prove live Quality Agent activity.',total:point('factory.total','Review candidates',factoryCandidates,'output'),segments:partition('factory.stage',factoryCandidates,factoryLabels,r=>factoryEvidence.get(r.id).stage,'output',{'Ready for approval':'green','Held / preview-only review':'purple','Repair / revision indicated':'amber','Blocked review package':'red','Review readiness unverified':'gray'}),extras:[point('factory.approval','Existing Needs Eyes inventory',approval,'output','amber'),missing('Awaiting live quality validation')]},
  {id:'publishing',title:'Publishing status',kind:'donut',note:'Final-approved unpublished outputs, including holds and failures. Legacy approved inventory is a separate count; ambiguous states are labeled.',total:point('publishing.total','Approved unpublished (expanded scope)',approved,'output'),segments:partition('publishing',approved,pubLabels,r=>publishStage(r,now),'output',{'Approved past due':'red','Approved no date':'amber','Failed (approved output)':'red','Publishing hold':'purple','Other / confirmation required':'gray'}),extras:[point('publishing.legacy','Existing Home approved inventory',legacyApproved,'output')]},
  {id:'upcoming',title:'Upcoming publications',kind:'stacked',note:'Future approved calendar dates in each profile’s scheduling timezone; overflow is separate. Select one profile and platform to check observed standard MAE opportunities.',days:upcoming},
  {id:'attention',title:'Needs Attention',kind:'bars',note:'Categories can overlap. Distinct total counts each output once; uninstrumented categories are unavailable.',total:point('attention.total','Distinct legacy exceptions',attentionRows,'output','red'),points:[...attention.map(([id,label,f,tone])=>point('attention.'+id,label,outputs.filter(f),'output',tone)),missing('Stalled jobs'),missing('Missing media'),missing('Quality validation failed'),missing('Infrastructure issues')]},
  {id:'work_by_profile',title:'Work by Profile',kind:'bars',note:'Distinct monitored platform outputs per profile: union of active Production, Factory, approved unpublished and legacy exceptions. Overlapping stages are deduplicated. Ideas are separate records, not added to output totals; platform and output type filters do not apply to ideas.',total:point('work_by_profile.outputs','Distinct monitored outputs',monitoredOutputs,'output'),points:profileScope.map(p=>profilePoint(p,'output',monitoredOutputs,'blue')),extras:[point('work_by_profile.ideas','Unpromoted ideas (separate unit)',ideas,'idea','purple'),...profileScope.map(p=>profilePoint(p,'idea',ideas,'purple'))]},
  {id:'publishing_performance',title:'Publishing Performance',kind:'bars',note:historyWindow+'Distinct outputs with stored Published status, typed published timestamp and matching provider URL, not independent live visibility checks. Timestamp-only/incomplete receipts are separate. Attempt ledger coverage and success rate are not verified.',total:hpoint('performance.publication.total','Recorded public evidence',publicRows,'green'),points:platformPoints('performance.publication.platform',publicRows,'green'),extras:[hpoint('performance.publication.incomplete','Timestamp without complete public evidence',stampOnlyRows,'amber'),missing('Failed provider attempts'),missing('Verified attempt success rate')]},
  {id:'production_performance',title:'Production Performance',kind:'bars',note:historyWindow+'Distinct platform outputs with the database-maintained Production Approved At stamp. Approval is a recorded milestone, not render completion or producer throughput. Queue and execution timing require exact lifecycle events.',total:hpoint('performance.production.total','Recorded production approvals',productionHistory,'blue'),points:platformPoints('performance.production.platform',productionHistory,'blue'),extras:[missing('Queue duration'),missing('Execution duration'),missing('Completed producer jobs')]},
  {id:'agents',title:'Becky & Quality Agent',kind:'bars',note:historyWindow+'Distinct authorized outputs with persisted exception-recovery outcome actors; categories may overlap. This is a recorded outcome subset, not current case assignment, autonomous capacity or live agent activity.',total:hpoint('agents.total','Outputs with recorded recovery outcomes',recoveryRows,'blue'),points:recoveryActors.map(([id,label,predicate,tone])=>hpoint('agents.'+id,label,matchingRecovery(predicate),tone)),extras:[missing('Current open case ownership'),missing('Live agent activity')]},
  {id:'recovery_performance',title:'Recovery Performance',kind:'bars',note:historyWindow+'Distinct authorized outputs linked to recorded exception-recovery outcomes. An output can have multiple different outcomes; counts are not summed and do not imply attempts or current state. Unresolved/deleted/test output identities are outside scope.',total:hpoint('performance.recovery.total','Outputs with recorded outcomes',recoveryRows,'blue'),points:outcomePoints.map(([id,label,predicate,tone])=>hpoint('performance.recovery.'+id,label,matchingRecovery(predicate),tone)),extras:[missing('Full attempt history'),missing('Time to recovery')]},
  {id:'infrastructure_health',title:'Infrastructure Health',kind:'bars',note:infraNote+'These are snapshot observations and admission controls, not proof of full service availability. Unknown health is not an outage or a verified healthy state.',points:[missing('Remotion live health'),missing('Media service live health'),missing('Provider service live health')]}
 ];
 return {generation,observedAt:now,profiles,panels,groups,filters:{profileId,platform,outputType,mode,days},outputTypes:[...new Set([...source.outputs,...(analytics?.publication||[]),...(analytics?.production||[]),...(analytics?.recovery?.records||[])].map(typeOf))].sort()};
}
export function dashboardPage(snapshot,metricId,offset=0,limit=50){
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100||!snapshot.groups.has(metricId))throw new Error('Invalid dashboard drill-down');
 const records=snapshot.groups.get(metricId);
 return {generation:snapshot.generation,total:records.length,records:records.slice(offset,offset+limit),nextOffset:offset+limit<records.length?offset+limit:null};
}
