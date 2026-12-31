import test from 'node:test';
import assert from 'node:assert/strict';
import {excludeVerifiedFactoryPublications,factoryReceiptMatchesCanonical,factoryInboxReceiptMatchesCanonical} from './factory-verified-publication-exits.mjs';
import {OVERDUE_LEDGER_KEY} from './recovery-overdue-accountability.mjs';
import {historicalStoryReceipt} from './recovery-historical-story-proof-5787.mjs';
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
test('historical protected Story has exact verified receipt, keeps protective flag and raw evidence',async()=>{
 const row={id:'rec84IjfUIcvTHDKc',fields:{Output_ID:2627,Content_Profile:['recgtK8Z7eNADNtVy'],Platform:'Instagram',Platform_Output_Type:'Instagram Story',Output_Status:'Published',Publish_Status:'Published',Render_Status:'Rendered',Do_Not_Publish:true,Publish_Hold_Reason:null,Platform_Post_ID:'18121057825795225',IG_Story_Post_ID:'18121057825795225',IG_Story_Container_ID:'18134595583783117',Platform_Post_URL:'https://www.instagram.com/stories/newyorkshining/4035137750906687672',Published_At:'2026-11-21T07:25:56Z',Scheduled_Post_Date:'2026-11-13T08:31:00Z'}};
 const f=row.fields,entry={id:row.id,profileId:f.Content_Profile[0],platform:f.Platform,source:'factory_publication_reconciliation'};
 const identity={kind:'instagram_story',remoteId:f.IG_Story_Post_ID,session:f.IG_Story_Container_ID};
 const original=historicalStoryReceipt(entry,{airtable_record_id:row.id,platform:'Instagram',platform_output_type:f.Platform_Output_Type,output_status:f.Output_Status,publish_status:f.Publish_Status,do_not_publish:f.Do_Not_Publish,published_at:f.Published_At,scheduled_post_date:f.Scheduled_Post_Date,platform_post_url:f.Platform_Post_URL,error_messages:f},identity,now);
 assert.ok(original);
 const summary={...entry,remoteId:identity.remoteId,disposition:'published',evidence:original.evidence,publishedAt:original.publishedAt,checkedAt:checked,resolvedAt:checked+100};
 const receipt={schema:1,...summary,kind:identity.kind,session:identity.session,canonicalPublishedAt:f.Published_At,observedScheduleAt:Date.parse(f.Scheduled_Post_Date),permalink:original.permalink,historicalProof:original.historicalProof};
 const before=JSON.stringify(row);
 assert.equal(factoryReceiptMatchesCanonical(row,summary,receipt,now),true);
 assert.equal(JSON.stringify(row),before);
 const b={get:async k=>({etag:'e',json:async()=>k===OVERDUE_LEDGER_KEY?{schema:1,observedAt:now-1000,entries:[],resolved:[],factoryReceiptCohortResolved:[summary]}:receipt})};
 assert.deepEqual((await excludeVerifiedFactoryPublications([row],b,now)).verifiedOutputNumbers,[2627]);
 for(const patch of [{Publish_Hold_Reason:'owner hold'},{Publish_Locked_By:'owner'},{Studio_Render_Review_Hold_Active:true},{Manual_Fallback_Required:true},{Render_Status:'Failed'},{Output_ID:42},{Platform_Post_URL:'https://www.instagram.com/stories/newyorkshining/4035137750906687673'}]){
  assert.equal(factoryReceiptMatchesCanonical({...row,fields:{...f,...patch}},summary,receipt,now),false);
 }
 assert.equal(factoryReceiptMatchesCanonical(row,summary,{...receipt,historicalProof:{...receipt.historicalProof,jobId:1}},now),false);
 assert.equal(factoryReceiptMatchesCanonical(row,summary,{...receipt,historicalProof:null},now),false);
});
test('exact published row with an old ownerless lock may exit only after a later immutable receipt',()=>{
 const f=fixture();
 f.row.fields.Publish_Locked_At=iso(now-2*86400000);
 assert.equal(factoryReceiptMatchesCanonical(f.row,f.summary,f.receipt,now),true);
 for(const patch of [{Publish_Locked_By:'owner'},{Publish_Locked_At:iso(now-10000)},{Publish_Locked_At:'invalid'},{Publish_Hold_Reason:'hold'}]){
  const row={...f.row,fields:{...f.row.fields,...patch}};
  assert.equal(factoryReceiptMatchesCanonical(row,f.summary,f.receipt,now),false);
 }
 const old=fixture(),oldLock=now-2*86400000;
 old.row.fields.Publish_Locked_At=iso(oldLock);
 old.row.fields.Published_At=iso(oldLock-7200000);
 old.summary.publishedAt=oldLock-7200000;old.summary.checkedAt=oldLock-1000;old.summary.resolvedAt=oldLock-900;
 Object.assign(old.receipt,old.summary,{canonicalPublishedAt:old.row.fields.Published_At});
 assert.equal(factoryReceiptMatchesCanonical(old.row,old.summary,old.receipt,now),false);
});
test('Facebook video aliases require exact whole global video ID and authenticated page evidence',()=>{
 const f=fixture(),n='1901819081233024',page='12345678901234';
 Object.assign(f.row.fields,{Platform:'Facebook',Platform_Output_Type:'Facebook Reel',Platform_Post_ID:n,FB_Slideshow_Meta_Video_ID:n,Platform_Post_URL:'https://www.facebook.com/miamishining/posts/'+n});
 Object.assign(f.summary,{platform:'Facebook',remoteId:n,evidence:'facebook_owned_page_exact_reel_complete'});
 Object.assign(f.receipt,f.summary,{kind:'facebook_reel',session:n,accountId:page,permalink:'https://www.facebook.com/reel/'+n});
 assert.equal(factoryReceiptMatchesCanonical(f.row,f.summary,f.receipt,now),true);
 assert.equal(factoryReceiptMatchesCanonical(f.row,f.summary,{...f.receipt,permalink:'https://www.facebook.com/watch?v='+n},now),true);
 for(const url of ['https://facebook.com.evil.test/reel/'+n,'http://www.facebook.com/reel/'+n,'https://www.facebook.com/reel/'+n+'9','https://www.facebook.com/miamishining/posts/'+n+'?v=9999999999','https://www.facebook.com/watch?v='+n+'&v=9999999999','https://www.facebook.com/miamishining?vid='+n]){
  const row={...f.row,fields:{...f.row.fields,Platform_Post_URL:url}};
  assert.equal(factoryReceiptMatchesCanonical(row,f.summary,f.receipt,now),false,url);
 }
 assert.equal(factoryReceiptMatchesCanonical(f.row,f.summary,{...f.receipt,accountId:null},now),false);
 assert.equal(factoryReceiptMatchesCanonical(f.row,f.summary,{...f.receipt,permalink:'https://www.facebook.com/reel/001'+n},now),false);
});

function inboxFixture(manual=false){
 const f=fixture(),draft='v_inbox_url~v2.7697784306500159518';
 f.row.fields={Output_ID:5398,Platform:'TikTok',Platform_Output_Type:'TikTok Video',Content_Profile:[profile],
  Output_Status:manual?'Approved for Publishing':'Published',Publish_Status:manual?'Manual Publish Required':'Published',
  Review_Status:'Approved',Render_Status:'Rendered',Publish_Retry_Eligible:false,Do_Not_Publish:false,Publish_Hold_Reason:null,
  TikTok_Draft_Status:manual?'Draft Delivered — Manual Action Required':'Manual Completion Received',TikTok_Draft_Publish_ID:draft,
  TikTok_Draft_Delivered_At:iso(published),TikTok_Draft_Email_Sent_At:iso(published+1000),Scheduled_Post_Date:iso(due),
  Published_At:manual?null:iso(published),Platform_Post_URL:manual?null:'https://www.tiktok.com/t/ZTfLh151c/',
  Platform_Post_ID:manual?null:'7697789884320304000',Publish_Locked_At:iso(now-3*86400000),Publish_Error_Stage:'FB3_FINALIZE',Publish_Error_Message:'historical Facebook finalization diagnostic'};
 Object.assign(f.summary,{platform:'TikTok',disposition:'delivered_to_inbox',remoteId:draft,evidence:'tiktok_exact_publish_id_inbox_delivery',publishedAt:null});
 Object.assign(f.receipt,f.summary,{kind:'tiktok_draft',session:draft,canonicalPublishedAt:f.row.fields.Published_At,permalink:null,postId:null});
 return f;
}
test('verified TikTok draft inbox receipt exits only Factory diagnostic, separate from public publication',async()=>{
 for(const manual of [true,false]){
  const f=inboxFixture(manual),before=JSON.stringify(f.row),b=bucket(f.ledger,f.receipt);
  assert.equal(factoryInboxReceiptMatchesCanonical(f.row,f.summary,f.receipt,now),true);
  assert.equal(factoryReceiptMatchesCanonical(f.row,f.summary,f.receipt,now),false);
  const r=await excludeVerifiedFactoryPublications([f.row],b,now);
  assert.deepEqual(r.inboxOutputNumbers,[5398]);assert.deepEqual(r.verifiedOutputNumbers,[]);assert.deepEqual(r.retiredOutputNumbers,[]);
  assert.equal(r.rows.length,0);assert.equal(r.rawCount,1);assert.equal(JSON.stringify(f.row),before);
  assert.deepEqual(b.calls,[OVERDUE_LEDGER_KEY,key]);
 }
});
for(const [name,change] of [
 ['new hold',f=>f.row.fields.Do_Not_Publish=true],['explicit hold',f=>f.row.fields.Publish_Hold_Reason='owner'],
 ['missing hold projection',f=>delete f.row.fields.Publish_Hold_Reason],['active lock',f=>f.row.fields.Publish_Locked_At=iso(now-1000)],
 ['owned lock',f=>f.row.fields.Publish_Locked_By='agent'],['retry allowed',f=>f.row.fields.Publish_Retry_Eligible=true],
 ['new draft generation',f=>f.row.fields.TikTok_Draft_Publish_ID='v_inbox_url~v2.other'],['new schedule',f=>f.row.fields.Scheduled_Post_Date=iso(due+1000)],
 ['new publication clock',f=>f.row.fields.Published_At=iso(published+1000)],['new delivery evidence',f=>f.row.fields.TikTok_Draft_Email_Sent_At=iso(now)],
 ['render failure',f=>f.row.fields.Render_Status='Failed'],['no confirmed draft delivery',f=>f.row.fields.TikTok_Draft_Status='Failed'],
 ['new approval',f=>f.row.fields.Review_Status='Changes Requested'],['safety hold',f=>f.row.fields.Factory_Review_Handoff_Safety_Hold_At=iso(now)],
 ['wrong provider receipt',f=>f.receipt.session='v_inbox_url~v2.other'],['no independent verification',f=>f.summary.evidence=f.receipt.evidence='unverified'],
 ['public receipt not conflated with inbox',f=>f.summary.disposition=f.receipt.disposition='published'],['inbox with claimed public identity',f=>f.receipt.postId='7697789884320304000'],
 ['receipt older than lock',f=>f.row.fields.Publish_Locked_At=iso(now-2*86400000),],
])test('keeps unresolved inbox diagnostic: '+name,async()=>{
 const f=inboxFixture();change(f);
 // Exact stale-ownerless-lock receipt validation is separate from a live lock.
 if(name==='receipt older than lock'){f.summary.checkedAt=f.receipt.checkedAt=now-4*86400000;f.summary.resolvedAt=now-3*86400000;}
 assert.equal(factoryInboxReceiptMatchesCanonical(f.row,f.summary,f.receipt,now),false);
 const r=await excludeVerifiedFactoryPublications([f.row],bucket(f.ledger,f.receipt),now);assert.equal(r.rows.length,1);assert.deepEqual(r.inboxOutputNumbers,[]);
});
test('open ledger identity, unavailable immutable inbox receipt, and idle input do not disappear',async()=>{
 const f=inboxFixture(); assert.equal((await excludeVerifiedFactoryPublications([f.row],bucket(f.ledger,null),now)).rows.length,1);
 f.ledger.entries=[{id,profileId:profile,platform:'TikTok',firstSeen:due,lastSeen:now-1000,state:'verification_required'}];
 const b=bucket(f.ledger,f.receipt);assert.equal((await excludeVerifiedFactoryPublications([f.row],b,now)).rows.length,1);assert.deepEqual(b.calls,[OVERDUE_LEDGER_KEY]);
 const idle=bucket(f.ledger,f.receipt);f.row.fields.Publish_Status='Failed';assert.equal((await excludeVerifiedFactoryPublications([f.row],idle,now)).rows.length,1);assert.deepEqual(idle.calls,[]);
});

