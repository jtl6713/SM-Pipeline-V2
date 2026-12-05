// #3096 / #4038: durable operational alarm, no output/approval/provider mutations.
// #4038: Past Due > 0 for more than one light-cron cycle (~5 min) is a desk incident.
const PREFIX="studio/state/3096-publication-health/";
const PAST=PREFIX+"past-due.json", GALLERY=PREFIX+"gallery.json";
/** One schedule-miss / light-cron cycle (Worker collector % 5 === 0). */
const LIMIT=5*60000, MAX_GAP=11*60000;
const validScope=s=>typeof s==="string"&&s.length<=300&&s.split(",").every(x=>/^rec[A-Za-z0-9]{14}$/.test(x))&&new Set(s.split(",")).size===s.split(",").length&&s===s.split(",").sort().join(",");
const validCount=n=>Number.isSafeInteger(n)&&n>=0;
const validTime=t=>Number.isSafeInteger(t)&&t>0;
const safeCode=x=>typeof x==="string"&&/^[a-zA-Z0-9_:-]{1,120}$/.test(x)?x:null;
async function read(bucket,key){const obj=await bucket.get(key);return obj?{etag:obj.etag,data:await obj.json()}:null;}
async function store(bucket,key,prior,data){
 if(prior&&!prior.etag)return false;
 return !!await bucket.put(key,JSON.stringify(data),{httpMetadata:{contentType:"application/json",cacheControl:"private, no-store"},onlyIf:prior?{etagMatches:prior.etag}:{etagDoesNotMatch:"*"}});
}
export function nextPastDueHealth(prior,head,now){
 if(!head||!validScope(head.scope)||!validCount(head.homePastDueCount)||!validTime(head.observedAt)||head.observedAt>now||now-head.observedAt>MAX_GAP)return null;
 if(prior&&prior.observedAt>=head.observedAt)return null;
 const sameScope=prior?.scope===head.scope,continuous=sameScope&&validTime(prior.observedAt)&&validTime(prior.positiveSince)&&prior.positiveSince<=prior.observedAt&&validCount(prior.count)&&prior.count>0&&head.observedAt-prior.observedAt<=MAX_GAP;
 const count=head.homePastDueCount,positiveSince=count>0?(continuous?prior.positiveSince:head.observedAt):null;
 const status=count===0?"clear":head.observedAt-positiveSince>=LIMIT?"alarm":"watch";
 return {version:1,scope:head.scope,observedAt:head.observedAt,count,positiveSince,status};
}
export async function recordPastDueHealth(bucket,head,{now=Date.now(),alarm=event=>console.error("HOME_PAST_DUE_ALARM_4038",JSON.stringify(event))}={}){
 if(!bucket?.get||!bucket?.put)return {status:"unavailable"};
 const prior=await read(bucket,PAST),next=nextPastDueHealth(prior?.data,head,now);
 if(!next)return {status:"no_new_verified_sample"};
 if(!await store(bucket,PAST,prior,next))return {status:"contended"};
 if(next.status==="alarm"&&(prior?.data?.status!=="alarm"||prior.data.positiveSince!==next.positiveSince))
  await Promise.resolve(alarm({count:next.count,positiveSince:next.positiveSince,observedAt:next.observedAt,scope:next.scope}));
 return {status:next.status,count:next.count,observedAt:next.observedAt};
}
export async function recordGalleryHealth(bucket,result,observedAt=Date.now()){
 if(!bucket?.get||!bucket?.put||!validTime(observedAt))return false;
 const prior=await read(bucket,GALLERY);
 if(prior?.data?.observedAt>=observedAt)return false;
 const status=safeCode(result?.status)||"unavailable",reason=safeCode(result?.reason);
 return store(bucket,GALLERY,prior,{version:1,observedAt,status,reason});
}
export async function readPublicationHealth(bucket,ids,now=Date.now()){
 if(!bucket?.get||!Array.isArray(ids)||!ids.length)return null;
 const scope=ids.slice().sort().join(",");
 if(!validScope(scope))return null;
 const p=(await read(bucket,PAST))?.data;
 // Global operational telemetry is only exposed to the matching full profile scope.
 if(p?.version!==1||p.scope!==scope||!validCount(p.count)||!validTime(p.observedAt)||p.observedAt>now)return null;
 const g=(await read(bucket,GALLERY))?.data;
 const stale=now-p.observedAt>MAX_GAP;
 const pastDue={status:stale?"unknown":p.status,count:p.count,observedAt:p.observedAt,positiveSince:p.positiveSince};
 const gallery=g?.version===1&&validTime(g.observedAt)&&g.observedAt<=now?
  {status:now-g.observedAt>MAX_GAP?"unknown":g.status,reason:g.reason,observedAt:g.observedAt}:{status:"unknown",reason:null,observedAt:null};
 return {pastDue,gallery};
}

/** #4038: unexplained Home Past Due sustained past one light-cron cycle. */
export function homePastDueDeskPayload(event={}){
 const count=Number.isSafeInteger(event.count)?event.count:0;
 const observedAt=validTime(event.observedAt)?event.observedAt:null;
 const positiveSince=validTime(event.positiveSince)?event.positiveSince:null;
 return {
  task_id:1,
  agent_id:3,
  type:"desk_incident",
  payload:{
   status:"open",
   fingerprint:"home_past_due_sustained:all_profiles:count_"+count,
   class:"transient",
   kind:"home_past_due_sustained",
   record_id:"all_profiles",
   diagnosis:"Home APPROVED · PAST DUE stayed at "+count
    +" for more than one light-cron cycle (#4038). positiveSince="
    +(positiveSince?new Date(positiveSince).toISOString():"unknown")
    +" observedAt="+(observedAt?new Date(observedAt).toISOString():"unknown")
    +". Classify tip root cause; do not open a fingerprint allowlist by default.",
  },
 };
}

export async function postHomePastDueDeskIncident(env,event,{fetchImpl=fetch}={}){
 const endpoint=String(env?.TASKS_ACTIVITY_URL||"https://tasks.chicagoshining.com/agent-activity/log-event").replace(/\/$/,"");
 const body=homePastDueDeskPayload(event);
 try{
  const res=await fetchImpl(endpoint,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
  return {ok:!!res?.ok,status:res?.status||0,fingerprint:body.payload.fingerprint};
 }catch(error){
  return {ok:false,status:0,fingerprint:body.payload.fingerprint,error:String(error?.message||error).slice(0,160)};
 }
}
