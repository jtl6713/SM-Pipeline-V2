// Runs the #4874 ledger and fence against the real workerd R2 implementation
// (wrangler's local platform proxy), not a hand-written fake. No network, secrets or production data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {mkdtempSync,writeFileSync} from 'node:fs';
const require=createRequire(path.join(process.cwd(),'package.json'));
const {getPlatformProxy}=require('wrangler');
const api=name=>import(pathToFileURL(path.resolve(process.argv[2],name)));
const {recordOverdueObservation,applyOverdueOutcomes,readOverdueLedger,OVERDUE_LEDGER_KEY}=await api('recovery-overdue-accountability.mjs');
const {withOverdueExecutionFence,readHeldOverdueCreates,releaseHeldOverdueCreates,INTERRUPTED_AFTER_MS}=await api('recovery-overdue-execution-fence.mjs');
const {PRODUCTION_PROFILE_UUIDS}=await api('fbs4-exact-receipt-3096.mjs');
// Absolute-path config with one local bucket; nothing is persisted.
const configPath=path.join(mkdtempSync(path.join(process.cwd(),'r2-check-')),'wrangler.jsonc');
writeFileSync(configPath,JSON.stringify({name:'r2-check',compatibility_date:'2026-08-02',r2_buckets:[{binding:'STUDIO_MEDIA',bucket_name:'local-check'}]}));
const proxy=await getPlatformProxy({configPath,persist:false,remoteBindings:false});
try{
 const b=proxy.env.STUDIO_MEDIA;
 // The primitives: a refused conditional write returns null and changes nothing.
 const first=await b.put('k','1',{onlyIf:{etagDoesNotMatch:'*'}});
 assert.ok(first?.etag);
 assert.equal(await b.put('k','2',{onlyIf:{etagDoesNotMatch:'*'}}),null);
 const second=await b.put('k','3',{onlyIf:{etagMatches:first.etag}});
 assert.ok(second);
 assert.equal(await b.put('k','4',{onlyIf:{etagMatches:first.etag}}),null);
 assert.equal(await (await b.get('k')).text(),'3');
 // The ledger: record, close with a durable receipt, refuse a stale reopen.
 const now=Date.now(),id='rec00000000000001',profiles=Object.keys(PRODUCTION_PROFILE_UUIDS).sort();
 const handoff={schema:1,generation:'g',observedAt:now-1000,profiles,rows:[{id,profileId:profiles[0],platform:'Instagram',dueAt:now-3600000}]};
 assert.equal((await recordOverdueObservation(b,handoff,now)).status,'recorded');
 const resolution={id,profileId:profiles[0],platform:'Instagram',disposition:'published',remoteId:'555',evidence:'check',publishedAt:now-1800000,checkedAt:now};
 assert.equal((await applyOverdueOutcomes(b,[{id,resolution}],now)).resolved.length,1);
 assert.equal((await readOverdueLedger(b,now)).ledger.entries.length,0);
 assert.ok(await b.get('studio/state/recovery-4874/overdue-resolutions-v1/'+id+'/'+now+'.json'));
 assert.ok((await b.get(OVERDUE_LEDGER_KEY)).size<16384);
 // The fence: of many simultaneous callers exactly one executes.
 let ran=0;
 const all=await Promise.all(Array.from({length:12},(_,i)=>withOverdueExecutionFence(b,i%2?'agent':'legacy',async()=>{ran++;await new Promise(r=>setTimeout(r,300));})));
 assert.equal(ran,1,JSON.stringify(all));
 assert.equal(all.filter(r=>r.status==='returned').length,1);
 // An interrupted create holds its outputs until a receipt releases them.
 const options={interruptedAfterMs:INTERRUPTED_AFTER_MS};
 await withOverdueExecutionFence(b,'agent',async({journal})=>{assert.equal(await journal([id]),true);throw Error('killed');},options);
 const later={...options,now:()=>Date.now()+INTERRUPTED_AFTER_MS+60000};
 assert.equal((await withOverdueExecutionFence(b,'legacy',async()=>assert.fail('replay'),later)).status,'interrupted_archived');
 assert.deepEqual(await readHeldOverdueCreates(b),[id]);
 assert.equal(await releaseHeldOverdueCreates(b,[id]),true);
 assert.deepEqual(await readHeldOverdueCreates(b),[]);
 console.log('R2 conditional-write semantics verified');
}finally{await proxy.dispose();}
