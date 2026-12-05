// #3289: read-only MAE capacity observation for an exact authorized profile/platform.
// The engine proposes slots; this route never acquires, stages or commits a reservation.
import {maeScheduleNextSlot,maeNormalizeTimeZone,maeTimeZoneFromTheme,maeZonedDateTimeParts,maeCivilKey,MAE_PRIORITY_SCHEDULE_WINDOWS} from './mae-schedule.mjs';
import {scheduleReservationLaneEnabled,readScheduleReservationLane} from './schedule-reservation-authority.mjs';
import {supabaseRest,resolveSupabaseProfileId} from './supabase-pipeline-reads.mjs';
import {strictDashboardScan} from './home-dashboard-source.mjs';
const platforms=new Set(['Facebook','Instagram','TikTok','YouTube']);
const dates=r=>[r.scheduled_post_date,r.youtube_scheduled_publish_at,r.studio_scheduled_at];
const stamp=v=>Date.parse(String(v||''));
const windowNames=['Morning','Afternoon','Evening'];
export function projectMaePriorityCapacity({occupied=[],now=Date.now(),days=7,timeZone}={}){
 if(!Array.isArray(occupied)||occupied.some(x=>!Number.isFinite(x))||![7,14,30].includes(days))throw new Error('Invalid MAE observation');
 const blockers=[...new Set(occupied)],slots=[];
 const starts=MAE_PRIORITY_SCHEDULE_WINDOWS.map(w=>w.split('-')[0]);
 for(let i=0;i<days*3;i++){
  const pick=maeScheduleNextSlot({now:new Date(now),horizonDays:days,timeZone,laneOccupiedMs:blockers,platformOccupiedMs:blockers});
  if(!pick.ok)break;
  const ms=stamp(pick.iso);
  if(!Number.isFinite(ms)||blockers.includes(ms))throw new Error('Invalid MAE engine proposal');
  const p=maeZonedDateTimeParts(new Date(ms),timeZone);
  const clock=String(p.hour).padStart(2,'0')+':'+String(p.minute).padStart(2,'0');
  const index=starts.indexOf(clock);
  // Standard windows are selected before overflow by the shared engine.
  if(index<0)break;
  slots.push({iso:pick.iso,day:maeCivilKey(p.year,p.month,p.day),window:windowNames[index],localTime:clock});
  blockers.push(ms);
 }
 return slots;
}
function validateLane(s,profile,platform){
 if(!s?.ok||s.bypass||!s.lane||s.lane.content_profile_id!==profile||String(s.lane.platform).toLowerCase()!==platform.toLowerCase()||!Number.isInteger(s.generation)||s.lock||s.quarantine||s.active_reservation||!Array.isArray(s.recent_reservations))throw Error('Reservation lane unavailable or busy');
}
export async function readDashboardMaeCapacity(env,profile,platform,days,{clock=Date.now,read=supabaseRest,resolve=resolveSupabaseProfileId,laneRead=readScheduleReservationLane,laneEnabled=scheduleReservationLaneEnabled}={}){
 if(!profile?.id||!platforms.has(platform)||![7,14,30].includes(days))throw Error('Select a profile, platform and valid range');
 if(!laneEnabled(env,profile.id,platform))return {available:false,reason:'Atomic reservation authority is not enabled for this lane'};
 try{
  const args={content_profile_id:profile.id,platform};
  const first=await laneRead(env,args);validateLane(first,profile.id,platform);
  const uuid=await resolve(env,profile.id);if(!uuid)throw Error('Profile unavailable');
  const now=clock(),start=encodeURIComponent(new Date(now-86400000).toISOString()),end=encodeURIComponent(new Date(now+(days+2)*86400000).toISOString());
  const window=['scheduled_post_date','youtube_scheduled_publish_at','studio_scheduled_at'].map(k=>'and('+k+'.gte.'+start+','+k+'.lte.'+end+')').join(',');
  const path='platform_outputs?content_profile_id=eq.'+uuid+'&platform=eq.'+encodeURIComponent(platform)+'&do_not_publish=eq.false&test_run_id=is.null&or=('+window+')&select=airtable_record_id,content_profile_id,platform,scheduled_post_date,youtube_scheduled_publish_at,studio_scheduled_at';
  const signal=AbortSignal.timeout(12000);
  const rows=await strictDashboardScan(p=>read(env,p,{signal,headers:{Prefer:'count=none'}}),path,{profileUuid:uuid,limit:6000,pageSize:500});
  const second=await laneRead(env,args);validateLane(second,profile.id,platform);
  if(first.generation!==second.generation||JSON.stringify(first.recent_reservations)!==JSON.stringify(second.recent_reservations))throw Error('Reservation lane changed during observation');
  const occupied=[];
  for(const row of rows){
   if(row.platform!==platform)throw Error('Platform scope mismatch');
   const value=dates(row).find(Boolean);const ms=stamp(value);
   if(!Number.isFinite(ms))throw Error('Invalid occupied timestamp');
   occupied.push(ms);
  }
  for(const row of second.recent_reservations){
   const ms=stamp(row.scheduled_iso);if(!Number.isFinite(ms))throw Error('Invalid reservation timestamp');occupied.push(ms);
  }
  const timeZone=maeNormalizeTimeZone(profile.timezone||maeTimeZoneFromTheme(profile.theme));
  const slots=projectMaePriorityCapacity({occupied,now,days,timeZone});
  return {available:true,observedAt:now,profileId:profile.id,platform,days,timeZone,slots,total:slots.length,occupiedCount:rows.length,definition:'Observed standard MAE opportunities for this shared platform lane; not reservations; overflow and Story companion exceptions excluded'};
 }catch(error){console.warn('Dashboard MAE observation unavailable',String(error?.message||error).slice(0,120));return {available:false,reason:'Complete stable reservation occupancy could not be verified'};}
}
