import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as mae from './mae-schedule.mjs';

const source = readFileSync(new URL('./factory-supabase-approval.mjs', import.meta.url), 'utf8');
const helper = source.match(/export function keyDateMetaInterlaneSlot[\s\S]*?\n}/)[0].replace('export ', '');
const body = source.match(/async function factorySupabaseNextApprovedSlot[\s\S]*?\n}/)[0];
const zone = 'America/Los_Angeles';
const now = new Date('2027-01-01T08:00:00Z');
const localAt = time => mae.maeZonedWallToUtcMs(2027,1,1,...time.split(':').map(Number),zone);
// Exact anonymized occupancy shape observed for #14907; no production access.
const reservations = [
 ['03:31','Reel'],['05:30','Reel'],['05:40','Story'],['07:05','Reel'],
 ['07:15','Story'],['08:35','Story'],['10:00','Reel'],['10:10','Story'],
 ['11:30','Reel'],['11:40','Story'],['14:05','Reel'],['14:15','Story'],
 ['16:30','Reel'],['16:40','Story'],['19:33','Story'],['22:25','Story'],
].map(([time,type])=>({at:localAt(time),type}));
const row={platform:'Instagram',studio_output_type:'Reel',airtable_record_id:'target'};
const pick=Function(...Object.keys(mae),'return '+helper)(...Object.values(mae));
test('same-date fallback preserves same-lane 90 minutes, other lane 60 and blackout',()=>{
 const occupancy=reservations.map(r=>r.at);
 assert.equal(mae.maeScheduleNextSlot({timeZone:zone,now,occupiedMs:occupancy,horizonDays:1}).capacity,true);
 const iso=pick({zone,now,row,reservations});
 assert.ok(iso);
 const at=Date.parse(iso);
 assert.equal(mae.maeZonedDateTimeParts(new Date(at),zone).day,1);
 assert.equal(mae.maeIsBlackoutLocalTime(at,zone),false);
 for(const r of reservations) assert.ok(Math.abs(r.at-at)>=(r.type==='Reel'?90:60)*60000);
});
test('unknown type remains conservative; full same-lane capacity cannot be bypassed',()=>{
 assert.equal(pick({zone,now,row,reservations:reservations.map(r=>({...r,type:null}))}),'');
 assert.equal(pick({zone,now,row:{...row,platform:'TikTok'},reservations}),'');
 assert.equal(pick({zone,now,row,reservations:reservations.map(r=>({...r,type:'Reel'}))}),'');
});
test('Factory still uses canonical ordinary MAE first; event fallback reads one bounded projection',async()=>{
 const calls=[];
 const scope={...mae,UUID:/./,exactDay:()=>({now,horizonDays:1}),seasonalWindow:()=>({horizonDays:30}),
   supabaseRest:async (_,query)=>{calls.push(query);return reservations.map(r=>({
     scheduled_post_date:new Date(r.at).toISOString(),studio_output_type:r.type
   }));},keyDateMetaInterlaneSlot:pick};
 const run=Function(...Object.keys(scope),'return '+body)(...Object.values(scope));
 const result=await run({}, {row,profileUuid:'test',profileTimeZone:zone,keyDate:{date:'2027-01-01'}});
 assert.equal(result.iso,pick({zone,now,row,reservations}));
 assert.equal(calls.length,1);
 assert.match(calls[0],/select=airtable_record_id,scheduled_post_date,studio_output_type/);
});
