import test from 'node:test';
import assert from 'node:assert/strict';
import {projectMaePriorityCapacity,readDashboardMaeCapacity} from './home-dashboard-mae-capacity.mjs';
import {maeScheduleConflicts} from './mae-schedule.mjs';
const now=Date.parse('2026-11-29T12:00:00Z');
const profile={id:'rec00000000000090',theme:'chicago',timezone:'America/Chicago'};
const profileUuid='00000000-0000-4000-8000-000000000001';
const baseLane={ok:true,lane:{content_profile_id:profile.id,platform:'facebook'},generation:4,lock:null,quarantine:null,active_reservation:null,recent_reservations:[]};
const dep=(overrides={})=>({clock:()=>now,laneEnabled:()=>true,laneRead:async()=>baseLane,resolve:async()=>profileUuid,read:async()=>[],...overrides});
test('canonical MAE simulation fills only future standard slots and shares platform blockers',()=>{
 const occupied=[Date.parse('2026-11-29T17:30:00Z')];
 const slots=projectMaePriorityCapacity({occupied,now,days:7,timeZone:'America/Chicago'});
 assert.equal(slots.length,19);
 assert.equal(slots[0].window,'Evening');
 assert.ok(slots.every(s=>Date.parse(s.iso)>now&&!maeScheduleConflicts(Date.parse(s.iso),occupied)));
 for(let i=0;i<slots.length;i++)assert.equal(maeScheduleConflicts(Date.parse(slots[i].iso),slots.slice(0,i).map(s=>Date.parse(s.iso))),false);
});
test('explicit profile timezone is honored and standard capacity is not reserved',async()=>{
 const result=await readDashboardMaeCapacity({}, {...profile,timezone:'America/New_York'},'Facebook',7,dep());
 assert.equal(result.available,true);
 assert.equal(result.timeZone,'America/New_York');
 assert.equal(result.total,20);
 assert.ok(result.slots.every(s=>['Morning','Afternoon','Evening'].includes(s.window)));
 assert.match(result.definition,/not reservations/);
});
test('active, quarantined, disabled or changed authority fails closed',async()=>{
 const busy=await readDashboardMaeCapacity({},profile,'Facebook',7,dep({laneRead:async()=>({...baseLane,lock:{state:'Verifying'}})}));
 assert.equal(busy.available,false);
 const quarantine=await readDashboardMaeCapacity({},profile,'Facebook',7,dep({laneRead:async()=>({...baseLane,quarantine:{}})}));
 assert.equal(quarantine.available,false);
 const disabled=await readDashboardMaeCapacity({},profile,'Facebook',7,dep({laneEnabled:()=>false}));
 assert.equal(disabled.available,false);
 let calls=0;
 const changed=await readDashboardMaeCapacity({},profile,'Facebook',7,dep({laneRead:async()=>({...baseLane,generation:++calls})}));
 assert.equal(changed.available,false);
});
test('calendar and durable reservation timestamps both block standard slots',async()=>{
 const calendarRow={airtable_record_id:'rec00000000000010',content_profile_id:profileUuid,platform:'Facebook',scheduled_post_date:'2026-11-29T17:30:00Z'};
 const reservation={scheduled_iso:'2026-11-29T22:30:00Z'};
 const result=await readDashboardMaeCapacity({},profile,'Facebook',7,dep({read:async()=>[calendarRow],laneRead:async()=>({...baseLane,recent_reservations:[reservation]})}));
 assert.equal(result.available,true);
 assert.equal(result.total,18);
 assert.equal(result.slots[0].day,'2026-11-30');
 const incomplete=await readDashboardMaeCapacity({},profile,'Facebook',7,dep({read:async()=>null}));
 assert.equal(incomplete.available,false);
});
