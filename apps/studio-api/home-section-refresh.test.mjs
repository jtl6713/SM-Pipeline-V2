import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {overlayHomeIssueRows} from './home-issue-counts.mjs';
const source=readFileSync(new URL('./worker-functions-04.mjs',import.meta.url),'utf8');
const worker=readFileSync(new URL('./worker.js',import.meta.url),'utf8');
const branch=source.slice(source.indexOf('export async function profilesOverview('),source.indexOf('  if (env?.STUDIO_HOME_PROFILE_SUMMARY_READS'));
const make=(saved,read,issue=null)=>new Function('readStudioProfilesOverviewSnapshot','studioProfilesOverviewReadSource','studioProfilesOverviewFreshMs','readHomeIssueRows','overlayHomeIssueRows','respond',branch.replace('export async','async')+'}\nreturn profilesOverview;')(read,()=>saved?.readSource,()=>10000,async()=>issue,overlayHomeIssueRows,(_r,_e,body,status=200)=>({body,status}));
const id='rec00000000000001',row={id,name:'Chicago',ready_by_platform:{Facebook:1},approved_calendar_slots:{Facebook:[123]},approved_missing_date:2,manual:3,failed:4,ideas:5,approval:6,other:'do not return'};
const saved={rows:[row],at:Date.now()-20000,ideasAt:Date.now()-30000,complete:true,schemaVersion:6,readSource:'supabase',generation:'g'};
test('single legacy section responds with only its fields, never starts a rebuild',async()=>{
 let reads=0;const route=make(saved,async()=>{reads++;return saved});
 for(const [section,keys] of Object.entries({scheduled:['ready_by_platform'],issues:['approved_calendar_slots','approved_missing_date','manual','failed','held_past_due','unconfirmed'],pipeline:['ideas','approval']})){
  const response=await route({url:'https://example.test/api/profiles/overview?section='+section},{},{},null,[id]);
  assert.equal(response.status,200);assert.equal(response.body.snapshot_at,saved.at);assert.equal(response.body.stale,true);
  assert.deepEqual(Object.keys(response.body.records[0]),['id','name','city_label',...keys]);
  assert.equal(response.body.sourceCurrentness,'unknown');
 }
 assert.equal(reads,3);
 const invalid=await route({url:'https://example.test/api/profiles/overview?section=issues&refresh=1'},{},{},null,[id]);
 assert.equal(invalid.status,400);assert.equal(reads,3);
 const denied=await route({url:'https://example.test/api/profiles/overview?section=ideas'},{},{},null,[id]);
 assert.equal(denied.status,400);
 const wrong=await route({url:'https://example.test/api/profiles/overview?section=issues'},{},{},null,['rec00000000000002']);
 assert.deepEqual(wrong.body.records,[]);assert.equal(wrong.body.pending,true);
});
test('legacy section authorization and publication health are scoped',()=>{
 assert.match(worker,/sectionProfileIds=scoped.authorized_profile_ids/);
 assert.match(worker,/if\(!response.ok\|\|section&&section!=="issues"\)return response/);
});
test('Issues prefer the newer five-minute count; other sections and older counts do not',async()=>{
 const counts={approved_calendar_slots:{Facebook:[]},approved_missing_date:0,manual:1,failed:0,held_past_due:0,unconfirmed:0};
 const issue=at=>({observedAt:at,byId:new Map([[id,counts]])});
 const ask=(section,at)=>make(saved,async()=>saved,issue(at))({url:'https://example.test/api/profiles/overview?section='+section},{},{},null,[id]);
 const fresh=(await ask('issues',saved.at+5000)).body;
 assert.equal(fresh.snapshot_at,saved.at+5000);assert.equal(fresh.stale,false);assert.deepEqual(fresh.records[0].approved_calendar_slots,{Facebook:[]});assert.equal(fresh.records[0].name,'Chicago');
 assert.equal((await ask('issues',saved.at-5000)).body.records[0].failed,4);
 assert.equal((await ask('scheduled',saved.at+5000)).body.snapshot_at,saved.at);
});
