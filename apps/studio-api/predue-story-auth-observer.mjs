// #5787 exact durable Judy diagnostic for the two retained Story cases.
// Reuses the existing scheduled repair result: no additional Supabase, DO,
// account reads or provider mutation. Store only sanitized verdicts in R2.
export const STORY_AUTH_SWEEP_KEY="studio/state/quality/predue-story-auth-sweep-5787-v1.json";
const scope=Object.freeze([
  {id:"rec5X6C2s3CQy3SsV",number:10619},
  {id:"recg9YjRRmuFEPzdk",number:10728},
]);
const ms=v=>Date.parse(String(v||""));
const safeReason=v=>/^[a-z0-9_]{1,100}$/.test(String(v||""))?String(v):"story_observation_unavailable";
export async function readStoryAuthSweep(bucket) {
  try{const saved=await bucket.get(STORY_AUTH_SWEEP_KEY);const value=saved&&JSON.parse(await saved.text());
    if(!value||value.schema!=="story-auth-observation.1"||!Number.isFinite(ms(value.observed_at)))return null;
    return value;
  }catch{return null;}
}
export async function recordStoryAuthSweep(bucket,result,now=Date.now()) {
  if(!bucket?.get||!bucket?.put||!Number.isFinite(now))return false;
  const repaired=Array.isArray(result?.repaired)?result.repaired:[];
  const blocked=Array.isArray(result?.blocked)?result.blocked:[];
  const cases=scope.map(x=>({output_number:x.number,
    outcome:repaired.some(r=>r.output_record_id===x.id)?"repaired":
      blocked.some(r=>r.output_record_id===x.id)?safeReason(blocked.find(r=>r.output_record_id===x.id).reason):"not_selected"}));
  const receipt={schema:"story-auth-observation.1",kind:"scheduled_sweep",observed_at:new Date(now).toISOString(),
    status:safeReason(result?.status),provider_publish_calls:0,cases};
  for(let attempt=0;attempt<2;attempt++)try{
    const old=await bucket.get(STORY_AUTH_SWEEP_KEY);
    if(old){const prior=JSON.parse(await old.text());if(ms(prior?.observed_at)>=now)return false;}
    const saved=await bucket.put(STORY_AUTH_SWEEP_KEY,JSON.stringify(receipt),{onlyIf:old?{etagMatches:old.etag}:new Headers({"If-None-Match":"*"}),
      httpMetadata:{contentType:"application/json"}});
    if(saved)return true;
  }catch{return false;}
  return false;
}
