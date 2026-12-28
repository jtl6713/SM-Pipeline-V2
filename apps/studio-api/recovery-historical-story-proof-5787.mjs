/** Reviewed historical publication proof for expired Stories (#5787).
 * These exact provider-confirmed original operations are not a dispatch list.
 * Proof source: successful protected GitHub job logs, then exact canonical read
 * 2026-12-28. Four timestamps are the source's recorded time after provider GET,
 * not a recovered provider-side timestamp; #2627 has actual provider time.
 * Never synthesize proof for missing historical logs or expired media.
 */
const rows = [
 ['reco2Iix0eaXJHMGD','recT2rbKX3MF7cVFU',3522,'18164749306499348','17911963782575604','https://www.instagram.com/stories/chicagoshining/4035129559455626468','2026-11-21T07:09:39.230Z','2026-11-14T20:00:00Z','2026-11-21T07:09:42.234Z',44878853705,136769532645,null],
 ['rec84IjfUIcvTHDKc','recgtK8Z7eNADNtVy',2627,'18121057825795225','18134595583783117','https://www.instagram.com/stories/newyorkshining/4035137750906687672','2026-11-21T07:25:56Z','2026-11-13T08:31:00Z','2026-11-21T08:59:35.401Z',44887089214,136795368224,'2026-11-21T07:25:56Z'],
 ['recims0qZBEA0lMnN','recgtK8Z7eNADNtVy',2684,'17914300095483287','18134601190783117','https://www.instagram.com/stories/newyorkshining/4035157256601273133','2026-11-21T08:04:44.342Z','2026-11-16T10:30:00Z','2026-11-21T08:05:58.862Z',44883067207,136782417085,null],
 ['recssYvd2nxOOqGgq','recgtK8Z7eNADNtVy',5039,'17915128425562726','18134601316783117','https://www.instagram.com/stories/newyorkshining/4035157572499098535','2026-11-21T08:05:20.261Z','2026-11-15T21:40:00Z','2026-11-21T08:05:58.862Z',44883067207,136782417085,null],
 ['rec7IerfkxmU6Kmxb','recgtK8Z7eNADNtVy',5047,'17966669222991646','18134601481783117','https://www.instagram.com/stories/newyorkshining/4035157878322886276','2026-11-21T08:05:55.052Z','2026-11-13T10:40:00Z','2026-11-21T08:05:58.862Z',44883067207,136782417085,null],
];
const byId=new Map(rows.map(([id,profile,number,media,container,url,recorded,schedule,proofAt,run,job,providerTime])=>
 [id,Object.freeze({id,profile,number,media,container,url,recorded:Date.parse(recorded),schedule:Date.parse(schedule),proofAt:Date.parse(proofAt),run,job,providerTime:providerTime===null?null:Date.parse(providerTime)})]));
const text=v=>typeof v==='string'?v.trim():'';
function proofFor(entry){
 const p=byId.get(entry?.id);
 return p&&entry.source==='factory_publication_reconciliation'&&entry.profileId===p.profile&&entry.platform==='Instagram'?p:null;
}
/** A new historical proof permits one ordinary budgeted check even while a
 * previous unavailable-provider backoff has not elapsed. No override after
 * any mismatch or other outcome; all other cases retain original cadence. */
export function newHistoricalStoryProof(entry){
 return !!proofFor(entry)&&entry.reason==='instagram_story_provider_unavailable';
}
export function hasHistoricalStoryProof(entry){return !!proofFor(entry);}
export function historicalStoryReceipt(entry,row,identity,now){
 const p=proofFor(entry),b=row?.error_messages??{};
 if(!p||!row||row.airtable_record_id!==p.id||row.platform!=='Instagram'||row.platform_output_type!=='Instagram Story'||
   row.test_run_id||row.output_status!=='Published'||row.publish_status!=='Published'||row.do_not_publish!==true||
   identity?.kind!=='instagram_story'||identity.remoteId!==p.media||identity.session!==p.container||
   text(b.IG_Story_Post_ID)!==p.media||text(b.Platform_Post_ID)!==p.media||text(b.IG_Story_Container_ID)!==p.container||
   text(row.platform_post_url)!==p.url||(text(b.Manual_Published_URL)&&text(b.Manual_Published_URL)!==p.url)||
   Date.parse(row.published_at)!==p.recorded||Date.parse(row.scheduled_post_date)!==p.schedule||
   (entry.dueAt!==null&&entry.dueAt!==undefined&&entry.dueAt!==p.schedule)||
   p.proofAt>now||p.recorded>p.proofAt)return null;
 return {verified:true,disposition:'published',remoteId:p.media,permalink:p.url,publishedAt:p.providerTime??p.recorded,
  evidence:'historical_protected_exact_story_publication',historicalProof:{source:'protected_github_job_log',runId:p.run,jobId:p.job,
   outputNumber:p.number,providerVerifiedAt:p.proofAt,providerPublishedAt:p.providerTime,
   publicationTimeSource:p.providerTime===null?'canonical_recorded_after_provider_get':'provider_timestamp'}};
}
