import test from 'node:test';
import assert from 'node:assert/strict';
import {excludeVerifiedFactoryPublications,factoryReceiptMatchesCanonical} from './factory-verified-publication-exits.mjs';
import {OVERDUE_LEDGER_KEY} from './recovery-overdue-accountability.mjs';
const now=Date.parse('2026-12-28T18:00:00Z'),due=now-7200000,published=now-3600000,checked=now-60000;
const iso=n=>new Date(n).toISOString();const id='rec123456789ABCDE',profile='recABCDEFGHIJKLMN',remote='12345678901234';
const link='https://www.instagram.com/p/ABCdef12345/';
const fixture=()=>{
 const row={id,fields:{Output_ID:10019,Platform:'Instagram',Platform_Output_Type:'Instagram Carousel',Content_Profile:[profile],Output_Status:'Published',Publish_Status:'Published',Render_Status:'Native Photo Route',Published_At:iso(published),Scheduled_Post_Date:iso(due),Do_Not_Publish:false,Publish_Hold_Reason:null,Platform_Post_ID:remote,Platform_Post_URL:link,IG_Carousel_Published_Media_ID:remote,IG_Carousel_Parent_Container_ID:'12345678901235',Publish_Error_Message:'historical failure'}};
 const summary={id,profileId:profile,platform:'Instagram',disposition:'published',remoteId:remote,evidence:'provider_verified',publishedAt:published,checkedAt:checked,resolvedAt:checked+100,source:'factory_publication_reconciliation'};
 const receipt={schema:1,...summary,kind:'instagram_media',session:'12345678901235',canonicalPublishedAt:iso(published),observedScheduleAt:due,permalink:link,dueAt:due};
 return {row,summary,receipt,ledger:{schema:1,observedAt:now-1000,entries:[],resolved:[],factoryReceiptCohortResolved:[summary]}};
};
const key='studio/state/recovery-4874/overdue-resolutions-v1/'+id+'/'+checked+'.json';
const bucket=(ledger,receipt)=>{const calls=[];const b={calls,get:async k=>{calls.push(k);const j=k===OVERDUE_LEDGER_KEY?ledger:k===key?receipt:null;return j?{etag:'e',size:JSON.stringify(j).length,json:async()=>j}:null}};return b};
test('exact canonical published output and immutable account/provider receipt exit only diagnostic census',async()=>{
 const f=fixture(),b=bucket(f.ledger,f.receipt),raw=[f.row],before=JSON.stringify(raw);assert.equal(factoryReceiptMatchesCanonical(f.row,f.summary,f.receipt,now),true);
 const out=await excludeVerifiedFactoryPublications(raw,b,now);assert.deepEqual(out.verifiedOutputNumbers,[10019]);assert.equal(out.rawCount,1);assert.equal(out.rows.length,0);assert.deepEqual(b.calls,[OVERDUE_LEDGER_KEY,key]);assert.equal(JSON.stringify(raw),before);
 const second=await excludeVerifiedFactoryPublications(raw,b,now);assert.equal(second.rows.length,0);assert.deepEqual(b.calls,[OVERDUE_LEDGER_KEY,key,OVERDUE_LEDGER_KEY]);
});
for(const [name,change] of [
 ['changed remote id',f=>{f.row.fields.Platform_Post_ID='12345678901299'}],['changed provider session',f=>{f.row.fields.IG_Carousel_Parent_Container_ID='12345678901299'}],
 ['changed canonical publication time',f=>{f.row.fields.Published_At=iso(published+1000)}],['changed schedule',f=>{f.row.fields.Scheduled_Post_Date=iso(due+60000)}],
 ['wrong profile',f=>{f.row.fields.Content_Profile=['rec00000000000000']}],['wrong platform',f=>{f.row.fields.Platform='YouTube'}],
 ['new hold',f=>{f.row.fields.Do_Not_Publish=true}],['missing hold projection',f=>{delete f.row.fields.Publish_Hold_Reason}],['review hold',f=>{f.row.fields.Studio_Render_Review_Hold_Active=true}],['active lock',f=>{f.row.fields.Publish_Locked_At=iso(now)}],['render failure',f=>{f.row.fields.Render_Status='Failed'}],
 ['canonical pending',f=>{f.row.fields.Publish_Status='Failed'}],['foreign permalink',f=>{f.row.fields.Platform_Post_URL='https://www.instagram.com/p/OTHER123456/'}],['second conflicting link',f=>{f.row.fields.Manual_Published_URL='https://www.instagram.com/p/OTHER123456/'}],
 ['contradicting immutable receipt',f=>{f.receipt.remoteId='12345678901299'}],['future receipt',f=>{f.summary.checkedAt=now+1000;f.receipt.checkedAt=now+1000}],['inbox receipt',f=>{f.summary.disposition='delivered_to_inbox';f.receipt.disposition='delivered_to_inbox'}],
])test('retains '+name,async()=>{const f=fixture();change(f);assert.equal(factoryReceiptMatchesCanonical(f.row,f.summary,f.receipt,now),false);const r=await excludeVerifiedFactoryPublications([f.row],bucket(f.ledger,f.receipt),now);assert.equal(r.rows.length,1);});
test('missing immutable receipt, open entry, invalid ledger and absent candidate do not disappear',async()=>{
 const f=fixture();const r=await excludeVerifiedFactoryPublications([f.row],bucket(f.ledger,null),now);assert.equal(r.rows.length,1);
 f.ledger.entries=[{id,profileId:profile,platform:'Instagram',firstSeen:due,lastSeen:now-1000,state:'verification_required'}];const b=bucket(f.ledger,f.receipt);assert.equal((await excludeVerifiedFactoryPublications([f.row],b,now)).rows.length,1);assert.deepEqual(b.calls,[OVERDUE_LEDGER_KEY]);
 assert.equal((await excludeVerifiedFactoryPublications([f.row],bucket({schema:0},f.receipt),now)).rows.length,1);
 f.row.fields.Output_Status='Failed';const idle=bucket(f.ledger,f.receipt);assert.equal((await excludeVerifiedFactoryPublications([f.row],idle,now)).rows.length,1);assert.deepEqual(idle.calls,[]);
});
