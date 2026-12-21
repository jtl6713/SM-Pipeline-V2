import test from 'node:test';
import assert from 'node:assert/strict';
import {recordIdeaQualificationObservations,readIdeaQualificationObservations} from './recovery-shadow-idea-qualification.mjs';
const rid=n=>'rec'+String(n).padStart(14,'0');
const now=Date.parse('2026-12-17T13:00:00Z'),revision='2026-12-17T12:58:01.123456+00:00';
const idea={ideaId:rid(1),profileId:rid(99),revision,observedAt:now,outcome:'ready'};
function mock(){const data=new Map();let serial=0;return {get:async k=>data.has(k)?{etag:data.get(k).etag,json:async()=>JSON.parse(data.get(k).body)}:null,put:async(k,body,{onlyIf})=>{const prior=data.get(k);if(prior?onlyIf.etagMatches!==prior.etag:onlyIf.etagDoesNotMatch!=='*')return null;data.set(k,{body,etag:String(++serial)});return {etag:String(serial)}}}}
test('only existing exact idea/profile/revision qualification is matched; missing stale changed is unknown',async()=>{
 const b=mock(),members=[{id:idea.ideaId,profileId:idea.profileId}];
 assert.equal(await readIdeaQualificationObservations(b,members,{[idea.ideaId]:revision},now),null);
 assert.equal(await recordIdeaQualificationObservations(b,'narrated',[idea],now),true);
 assert.equal(await recordIdeaQualificationObservations(b,'native',[{...idea,outcome:'waiting_assets'}],now),true);
 const matched=await readIdeaQualificationObservations(b,members,{[idea.ideaId]:revision},now+1);
 assert.equal(matched.rows.length,2);assert.equal(matched.rows[0].outcome,'catalog_route_qualified');
 assert.deepEqual(matched.observedRoutes,['narrated','native']);
 assert.equal((await readIdeaQualificationObservations(b,members,{[idea.ideaId]:revision.replace('123456','123457')},now+1)).rows.length,0);
 assert.equal((await readIdeaQualificationObservations(b,[{id:idea.ideaId,profileId:rid(100)}],{[idea.ideaId]:revision},now+1)).rows.length,0);
 assert.equal(await readIdeaQualificationObservations(b,members,{[idea.ideaId]:revision},now+600000),null);
});
test('invalid status or missing revision cannot generate an authoritative qualification receipt',async()=>{
 const b=mock();assert.equal(await recordIdeaQualificationObservations(b,'native',[{...idea,revision:null}],now),false);
 assert.equal(await recordIdeaQualificationObservations(b,'native',[{...idea,outcome:'approved_for_publish'}],now),false);
 assert.equal(await readIdeaQualificationObservations(b,[],{},now),null);
});
