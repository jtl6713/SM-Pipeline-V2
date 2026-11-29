// #3289: read-only snapshot projection. Membership and counts originate from
// the same arrays. Unsupported evidence is explicit, not a synthetic zero.
import {evaluateReviewPackage,formalFactoryApprovalReady} from './review-package-readiness.mjs';
import {homeMappedApprovalRecord,homeIdeaContribution,homeOutputContribution,homeApprovedExceptionKind,homeApprovedUpcomingAt,homeApprovedUnpublished,homeOwnerManualActionReason,homeIsUnpublishedFailure,homeOutputInProduction,homeAwaitingApprovalVisible,homeManualPublishHold,HOME_PLATFORMS} from './profile-summary-classification.mjs';
import {productionRouting} from './production-mode-policy.mjs';
import {MAE_PRIORITY_SCHEDULE_WINDOWS,maeTimeZoneFromTheme,maeNormalizeTimeZone,maeZonedDateTimeParts,maeCivilKey,maeAddCivilDays} from './mae-schedule.mjs';
const lower=v=>String(v??'').trim().toLowerCase();
const date=v=>Date.parse(String(v??''));
const modeOf=r=>productionRouting({source:r.production_source,persistedMode:r.production_mode}).mode||'unknown';
const typeOf=r=>String(r.studio_output_type||r.platform_output_type||r.format||'Unspecified');
const validDays=new Set([7,14,30]);
const safeDate=ms=>Number.isFinite(ms)?new Date(ms).toISOString():null;
function outputView(r){
 return {id:r.id,entity:'output',profileId:r.profileId,title:r.output_title||r.content_title||'Untitled output',number:r.output_id??null,platform:r.platform||null,outputType:typeOf(r),status:r.studio_state||r.output_status||'Unknown',renderStatus:r.render_status||null,reviewStatus:r.review_status||null,publishStatus:r.publish_status||null,scheduledAt:r.scheduled_post_date||null,reason:r.meta_repair_reason||r.publish_error_message||r.remotion_error_message||r.final_file_error_message||null,mode:r.production_mode||'unknown'};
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
// Persist only the dashboard's already-classified record projections. Never
// store full creative manifests, captions or media payloads in the read model.
// All classification is frozen at the same observation time as the counts.
export function prepareDashboardSource(source,profiles,now){
 if(source?.source!=='supabase'||!Array.isArray(source.outputs)||!Array.isArray(source.ideas)||!Number.isFinite(now))throw Error('Invalid dashboard source');
 const profileMap=new Map(profiles.map(p=>[p.id,p])),seen=new Set();
 const zones=new Map(profiles.map(p=>[p.id,maeNormalizeTimeZone(p.timezone||maeTimeZoneFromTheme(p.theme))]));
 const identify=r=>{if(!r?.id||!profileMap.has(r.profileId)||seen.has(r.id))throw Error('Invalid dashboard identity');seen.add(r.id);};
 const ideas=source.ideas.filter(r=>homeIdeaContribution(r).ideas_not_in_production===1).map(r=>{
  identify(r);return {id:r.id,profileId:r.profileId,mode:modeOf(r),view:ideaView(r)};
 });
 const outputs=source.outputs.filter(r=>!r.test_run_id).map(r=>{
  identify(r);
  const ms=homeApprovedUpcomingAt(r),parts=ms>now?maeZonedDateTimeParts(new Date(ms),zones.get(r.profileId)):null;
  return {id:r.id,profileId:r.profileId,platform:r.platform,outputType:typeOf(r),mode:r.production_mode||'unknown',view:outputView(r),
   active:homeOutputInProduction(r),failed:homeIsUnpublishedFailure(r),approval:homeAwaitingApprovalVisible(r),
   factory:factoryDashboardEvidence(r)?.stage||'',productionStage:productionStage(r),publishStage:publishStage(r,now),
   legacyApproved:homeApprovedUnpublished(r,now)&&HOME_PLATFORMS.includes(r.platform),
   exception:homeApprovedExceptionKind(r,now),manual:!!homeOwnerManualActionReason(r),
   calendarDay:parts?maeCivilKey(parts.year,parts.month,parts.day):null,calendarWindow:parts?windowFor(parts):null};
 });
 return {source:'supabase',prepared:true,preparedAt:now,ideas,outputs,outputTypes:[...new Set(source.outputs.map(typeOf))].sort()};
}
export function buildDashboardSnapshot(source,profiles,{now=Date.now(),generation,days=7,profileId='',platform='',outputType='',mode=''}={}){
 if(source?.source!=='supabase'||!Array.isArray(source.outputs)||!Array.isArray(source.ideas)||!generation||!Number.isFinite(now)||!validDays.has(days))throw new Error('Invalid dashboard source');
 const profileMap=new Map(profiles.map(p=>[p.id,p]));
 if(!source.prepared)source=prepareDashboardSource(source,profiles,now);
 if(source.preparedAt!==now||!Array.isArray(source.outputTypes))throw Error('Dashboard observation mismatch');
 if(profileId&&!profileMap.has(profileId))throw new Error('Profile outside scope');
 if(platform&&!HOME_PLATFORMS.includes(platform))throw new Error('Invalid platform');
 if(mode&&!['automatic','manual','unknown'].includes(mode))throw new Error('Invalid mode');
 const ids=new Set(),groups=new Map();
 const selectProfile=r=>!profileId||r.profileId===profileId;
 const eligibleIdeas=source.ideas.filter(r=>selectProfile(r)&&(!mode||r.mode===mode));
 const outputs=source.outputs.filter(r=>selectProfile(r)&&(!platform||r.platform===platform)&&(!outputType||r.outputType===outputType)&&(!mode||r.mode===mode));
 for(const r of [...eligibleIdeas,...outputs]){if(!profileMap.has(r.profileId)||!r.id||ids.has(r.id))throw new Error('Invalid dashboard identity');ids.add(r.id);}
 function point(id,label,rows,entity,tone='blue'){
  const records=rows.map(r=>r.view).sort((a,b)=>a.id.localeCompare(b.id));
  if(groups.has(id))throw new Error('Repeated metric identity');
  groups.set(id,records);
  return {label,tone,count:records.length,drilldown:{metricId:id,entity,snapshotGeneration:generation}};
 }
 const missing=(label,tone='gray')=>({label,tone,count:null,drilldown:null});
 const partition=(prefix,rows,labels,classify,entity,toneBy={})=>labels.map((label,i)=>point(prefix+'.'+i,label,rows.filter(r=>classify(r)===label),entity,toneBy[label]||'blue'));
 const ideas=eligibleIdeas;
 const active=outputs.filter(r=>r.active);
 const failed=outputs.filter(r=>r.failed);
 const approval=outputs.filter(r=>r.approval);
 const factoryCandidates=outputs.filter(r=>r.factory);
 const factoryLabels=['Ready for approval','Held / preview-only review','Repair / revision indicated','Blocked review package','Review readiness unverified'];
 const approved=outputs.filter(r=>r.publishStage);
 const legacyApproved=outputs.filter(r=>r.legacyApproved);
 const productionLabels=['Queued','Preparing','Rendering','Recovery indicated','Blocked','In production (stage unverified)','Other / stage unverified'];
 const pubLabels=['Approved & scheduled','Approved past due','Approved no date','Publishing in progress','Failed (approved output)','Publishing hold','Other / confirmation required'];
 const attention=[
  ['past_due','Approved past due',r=>r.exception==='approved_past_due','red'],
  ['no_date','Approved no date',r=>r.exception==='approved_missing_date','red'],
  ['failed','Unpublished failures',r=>r.failed,'red'],
  ['manual','Owner action required',r=>r.manual,'amber']
 ];
 const attentionRows=outputs.filter(r=>attention.some(([, ,f])=>f(r)));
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
   const day=r.calendarDay;
   if(dates.has(day))calendar.get(day)[r.calendarWindow].push(r);
  }
 }
 for(const [day,byWindow] of [...calendar.entries()].sort(([a],[b])=>a.localeCompare(b))){
  const rows=windows.flatMap(w=>byWindow[w]);
  upcoming.push({day,total:point('upcoming.'+day,day,rows,'output'),segments:windows.map((w,i)=>point('upcoming.'+day+'.'+i,w,byWindow[w],'output',['blue','green','purple','gray'][i]))});
 }
 const panels=[
  {id:'ideas',title:'Ideas',kind:'donut',note:'Unpromoted idea records. Unknown mode is not treated as automatic or manual. Platform and output type filters do not apply to ideas.',total:point('ideas.total','Unpromoted ideas',ideas,'idea'),segments:partition('ideas',ideas,['automatic','manual','unknown'],r=>r.mode,'idea',colors)},
  {id:'production',title:'Production',kind:'donut',note:'Active unfinished platform outputs, excluding failed and held records. Mode comes from the verified typed owner chain; missing/conflicting ownership is unknown. Live producer/lease evidence is not included.',total:point('production.total','Active outputs',active,'output'),segments:partition('production',active,productionLabels,r=>r.productionStage,'output',{'Blocked':'red','Recovery indicated':'amber','Other / stage unverified':'gray','In production (stage unverified)':'gray'}),extras:[point('production.mode.auto','Automatic active outputs',active.filter(r=>r.mode==='automatic'),'output','blue'),point('production.mode.manual','Manual active outputs',active.filter(r=>r.mode==='manual'),'output','purple'),point('production.mode.unknown','Unclassified active outputs',active.filter(r=>r.mode==='unknown'),'output','gray'),point('production.failures','Unpublished failures (all stages)',failed,'output','red')]},
  {id:'factory',title:'Approval Factory',kind:'donut',note:'Review candidates partitioned by the existing package readiness and formal approval predicates. Existing Needs Eyes count remains separate. Record evidence does not prove live Quality Agent activity.',total:point('factory.total','Review candidates',factoryCandidates,'output'),segments:partition('factory.stage',factoryCandidates,factoryLabels,r=>r.factory,'output',{'Ready for approval':'green','Held / preview-only review':'purple','Repair / revision indicated':'amber','Blocked review package':'red','Review readiness unverified':'gray'}),extras:[point('factory.approval','Existing Needs Eyes inventory',approval,'output','amber'),missing('Awaiting live quality validation')]},
  {id:'publishing',title:'Publishing status',kind:'donut',note:'Final-approved unpublished outputs, including holds and failures. Legacy approved inventory is a separate count; ambiguous states are labeled.',total:point('publishing.total','Approved unpublished (expanded scope)',approved,'output'),segments:partition('publishing',approved,pubLabels,r=>r.publishStage,'output',{'Approved past due':'red','Approved no date':'amber','Failed (approved output)':'red','Publishing hold':'purple','Other / confirmation required':'gray'}),extras:[point('publishing.legacy','Existing Home approved inventory',legacyApproved,'output')]},
  {id:'upcoming',title:'Upcoming publications',kind:'stacked',note:'Future approved calendar dates in each profile’s scheduling timezone; overflow is separate. Select one profile and platform to check observed standard MAE opportunities.',days:upcoming},
  {id:'attention',title:'Needs Attention',kind:'bars',note:'Categories can overlap. Distinct total counts each output once; uninstrumented categories are unavailable.',total:point('attention.total','Distinct legacy exceptions',attentionRows,'output','red'),points:[...attention.map(([id,label,f,tone])=>point('attention.'+id,label,outputs.filter(f),'output',tone)),missing('Stalled jobs'),missing('Missing media'),missing('Quality validation failed'),missing('Infrastructure issues')]}
 ];
 return {generation,observedAt:now,profiles,panels,groups,filters:{profileId,platform,outputType,mode,days},outputTypes:source.outputTypes};
}
export function dashboardPage(snapshot,metricId,offset=0,limit=50){
 if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100||!snapshot.groups.has(metricId))throw new Error('Invalid dashboard drill-down');
 const records=snapshot.groups.get(metricId);
 return {generation:snapshot.generation,total:records.length,records:records.slice(offset,offset+limit),nextOffset:offset+limit<records.length?offset+limit:null};
}
