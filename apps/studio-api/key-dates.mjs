import { maeZonedWallToUtcMs, maeTimeZoneFromTheme, maeZonedDateTimeParts } from "./mae-schedule.mjs";

const holidays = [
  ["christmas", "Christmas", "Show how the city celebrates Christmas. Use verified local holiday scenes."],
  ["easter", "Easter", "Celebrate Easter Sunday with a local spring scene and a warm greeting."],
  ["thanksgiving", "Thanksgiving", "Thank local residents and highlight a place the community shares."],
];
const check = (ok, message) => { if (!ok) throw Error(message); };
const pad = n => String(n).padStart(2,"0");
const iso = (y,m,d) => y+"-"+pad(m)+"-"+pad(d);
export const settingName = org => {
  check(/^rec[a-zA-Z0-9]{14}$/.test(org), "Key Dates requires an organization");
  return "Studio_Key_Dates_"+org;
};
export const defaultEvents = () => holidays.map(([rule,name,brief]) =>
  ({id:rule,rule,name,brief,profile:"*",date:"",lead:14,enabled:true,auto:false}));

export function eventDate(event, year) {
  if (event.rule==="once") return event.date;
  if (event.rule==="annual") return year+"-"+event.date;
  if (event.rule==="christmas") return iso(year,12,25);
  if (event.rule==="thanksgiving") return iso(year,11,22+(11-new Date(Date.UTC(year,10,1)).getUTCDay())%7);
  check(event.rule==="easter","Unknown recurrence");
  // Gregorian computus (Western Easter).
  const a=year%19, b=Math.floor(year/100), c=year%100;
  const h=(19*a+b-Math.floor(b/4)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30;
  const l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7;
  const n=h+l-7*Math.floor((a+11*h+22*l)/451)+114;
  return iso(year,Math.floor(n/31),n%31+1);
}
const MAX_KEY_DATES = 200;
export function normalizeEvents(rows) {
  check(Array.isArray(rows)&&rows.length<=MAX_KEY_DATES,`Save up to ${MAX_KEY_DATES} key dates`);
  const seen=new Set(), labels=new Set();
  return rows.map(raw=>{
    const {id,rule,profile,lead,enabled,auto}=raw;
    const name=String(raw.name||"").trim(), brief=String(raw.brief||"").trim();
    const date=String(raw.date||"");
    check(typeof id==="string"&&/^[\w-]{3,48}$/.test(id)&&!seen.has(id),"Invalid or duplicate event ID");
    seen.add(id);
    check(name&&name.length<=70&&!/[\r\n]/.test(name)&&brief&&brief.length<=400,"Enter an event name and brief");
    check(profile==="*"||/^rec[A-Za-z0-9]{14}$/.test(profile),"Choose a profile");
    check(Number.isInteger(lead)&&lead>=1&&lead<=45,"Preparation must start 1 to 45 days ahead");
    check(typeof enabled==="boolean"&&typeof auto==="boolean","Choose a publication mode");
    if (rule==="once"||rule==="annual") {
      const value=rule==="annual"?"2024-"+date:date;
      check(/^20\d\d-\d\d-\d\d$/.test(value)&&Number.isFinite(Date.parse(value))&&
        new Date(value).toISOString().slice(0,10)===value,"Enter a valid event date");
    } else check(holidays.some(h=>h[0]===rule&&id===rule)&&!date,"Invalid holiday");
    const key=[name.toLowerCase(),rule,date].join("|");
    check(!labels.has(key+"|*")&&!labels.has(key+"|"+profile)&&
      !(profile==="*"&&[...labels].some(x=>x.startsWith(key+"|"))),"Duplicate event for this profile");
    labels.add(key+"|"+profile);
    return {id,rule,name,brief,profile,date,lead,enabled,auto};
  });
}
export function dueEvents(events,profiles,clock=new Date()) {
  const due=[];
  for (const p of profiles) {
    if (!p.active||!p.autonomous_produce_enabled) continue;
    const {year,month,day}=maeZonedDateTimeParts(clock,maeTimeZoneFromTheme(p.theme));
    for (const e of events) {
      if(!e.enabled||!(e.profile==="*"||e.profile===p.id))continue;
      for(const y of e.rule==="once"?[year]:[year,year+1]){
        const date=eventDate(e,y);
        const days=(Date.parse(date)-Date.UTC(year,month-1,day))/86400000;
        if(days>=0&&days<=e.lead&&new Date(date).toISOString().startsWith(date))due.push({e,p,date,days});
      }
    }
  }
  return due.sort((a,b)=>a.days-b.days||a.p.id.localeCompare(b.p.id)||a.e.id.localeCompare(b.e.id));
}
export async function occurrence(item,org) {
  const {e,p,date}=item;
  const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([org,p.id,e.id,date]))));
  const id="recKD"+Array.from(bytes.slice(0,12),v=>"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[v%62]).join("");
  return {id,event:e.id,date,profile:p.id,org,name:e.name,brief:e.brief};
}
export function datePick(item,receipt) {
  const {e,p,date}=item, city=p.city_label||p.name;
  return {keyDate:receipt, candidate_title:e.name+" in "+city+" — "+date.slice(0,4),
    idea_summary:"Create a local short for "+date+" in "+city+" about "+e.name+". "+e.brief+
      " Use relevant visuals. Label archive footage. Do not invent hours, reopening dates or live conditions.",
    hook:e.name+" in "+city, primary_location:city, suggested_visuals:e.name+" in "+city,
    required_assets:"Local, rights-cleared imagery of "+e.name, why_this_should_work:"Key Date "+date,
    content_type:"Vertical Short Video", media_asset_ids:[], needs_assets:true};
}

export function parseCalendar(raw) {
  if(raw==null)return {events:defaultEvents(),revision:"",actor:""};
  const obj=JSON.parse(raw);
  check(obj.revision&&obj.actor,"Invalid saved Key Dates");
  return {...obj,events:normalizeEvents(obj.events)};
}
export function exactDay(date,zone,clock=new Date()) {
  check(/^20\d\d-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&
    new Date(date).toISOString().startsWith(date),"Invalid Key Date");
  const [year,month,day]=date.split("-").map(Number);
  const now=new Date(Math.max(clock.getTime(),maeZonedWallToUtcMs(year,month,day,0,0,zone)));
  const local=maeZonedDateTimeParts(now,zone);
  check(iso(local.year,local.month,local.day)===date,"Key Date expired. Review in Factory before repurposing.");
  return {now,calendarStartMs:now.getTime(),horizonDays:1,season:true,deferred:now>clock};
}

export function matchesTopic(row,event) {
  const clean=s=>String(s||"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g," ").trim();
  const words=clean(event.name).split(" ").filter(w=>w.length>=3&&!["the","for","and","off"].includes(w));
  const copy=new Set(clean((row.output_title||"")+" "+(row.output_caption||"")).split(" "));
  return words.length>0&&words.every(w=>copy.has(w));
}

// One exact profile/date occurrence per pass. The existing cron owns admission,
// photo matching, automatic Production and the Factory batch claim lifecycle.
export async function runKeyDates({profiles,org,calendar,clock=new Date(),rest,create,submit}) {
  const due=dueEvents(calendar.events,profiles,clock);
  if(!due.length)return "idle";
  // Rotate when a large calendar has more than one bounded page.
  const page=Math.floor(clock.getTime()/3600000)%Math.ceil(due.length/24);
  const batch=due.slice(page*24,page*24+24);
  const occurrences=await Promise.all(batch.map(item=>occurrence(item,org)));
  const existing=await rest("idea_candidates?airtable_record_id=in.("+occurrences.map(x=>x.id).join(",")+
    ")&select=id,airtable_record_id,status,receipt:payload->Studio_Key_Date&limit=25");
  check(Array.isArray(existing)&&existing.length<=occurrences.length,"Key Date lookup failed");
  const missing=occurrences.findIndex(r=>!existing.some(x=>x.airtable_record_id===r.id));
  if(missing>=0) {
    const item=batch[missing];
    await create(item.p,datePick(item,occurrences[missing]));
    return "prepared";
  }
  const candidates=occurrences.filter((r,i)=>batch[i].e.auto&&existing.some(x=>x.airtable_record_id===r.id&&
    x.receipt?.date===r.date&&x.receipt?.event===r.event&&x.receipt?.profile===r.profile&&
    x.receipt?.name===r.name&&x.receipt?.brief===r.brief&&!["Rejected","On Hold"].includes(x.status)));
  if(!candidates.length)return "factory_review";
  const r=candidates[Math.floor(clock.getTime()/3600000/Math.ceil(due.length/24))%candidates.length];
  const idea=existing.find(x=>x.airtable_record_id===r.id);
  check(/^[a-f0-9-]{36}$/i.test(idea.id),"Invalid Key Date identity");
  const requests=await rest("production_requests?idea_candidate_id=eq."+idea.id+
    "&select=id,promoted_content_item_id&limit=2");
  if(requests?.length!==1||!requests[0].promoted_content_item_id)return "production";
  const outputs=await rest("platform_outputs?content_item_id=eq."+encodeURIComponent(requests[0].promoted_content_item_id)+
    "&select=airtable_record_id,platform,studio_output_type,platform_output_type,output_title,output_caption,updated_at,output_status,review_status,do_not_publish,published_at,studio_scheduled_at,render_status,publish_status,auto_publish_enabled,platform_post_url,youtube_stage,tiktok_draft_status,publish_hold_reason&limit=7");
  if(outputs?.length!==6||new Set(outputs.map(o=>o.airtable_record_id)).size!==6)return "incomplete";
  const lanes=new Set();
  for(const row of outputs){
    const type=row.studio_output_type||row.platform_output_type||"";
    // The planner can suggest scheduled_post_date before review. Only Factory
    // commits a Studio slot, after the media, copy and exact-day checks.
    if(row.output_status!=="Ready for Review"||row.render_status!=="Rendered"
      ||row.do_not_publish!==false||row.publish_hold_reason||row.published_at||row.studio_scheduled_at
      ||row.publish_status||row.auto_publish_enabled||row.platform_post_url||row.youtube_stage||row.tiktok_draft_status
      ||row.review_status
      ||!row.updated_at||!matchesTopic(row,r)||!/video|reel|short|story/i.test(type))return "review";
    lanes.add(row.platform+(/story/i.test(type)?" story":""));
  }
  if(!["Instagram","Facebook","TikTok","YouTube","Facebook story","Instagram story"].every(x=>lanes.has(x)))return "plan_changed";
  await submit(r,outputs,calendar);
  return "submitted";
}

export async function calendarStore(rest,org,update=null) {
  const name=settingName(org);
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(name));
  const id="rec"+Array.from(new Uint8Array(hash).slice(0,7),v=>v.toString(16).padStart(2,"0")).join("");
  const filter="engagement_settings?airtable_record_id=eq."+id;
  const projection="&select=airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value";
  const rows=await rest(filter+projection+"&limit=2");
  check(Array.isArray(rows)&&rows.length<=1&&(!rows.length||rows[0].name===name),"Key Dates unavailable");
  const prior=parseCalendar(rows[0]?.value);
  if(!update)return prior;
  check(prior.revision===update.revision,"Key Dates changed. Reload before saving.");
  const next={events:normalizeEvents(update.events),actor:update.actor,revision:crypto.randomUUID()};
  const body={payload:{Setting_Name:name,Setting_Value:JSON.stringify(next),Active:true,source:"pipeline",KeyDatesRevision:next.revision}};
  const saved=await rest(rows.length?filter+"&payload->>KeyDatesRevision=eq."+prior.revision+projection:
    "engagement_settings?select=airtable_record_id,name:payload->>Setting_Name,value:payload->>Setting_Value",
    {method:rows.length?"PATCH":"POST",headers:{Prefer:"return=representation"},
      body:rows.length?body:{...body,airtable_record_id:id}});
  check(saved?.length===1&&saved[0].airtable_record_id===id&&saved[0].value===body.payload.Setting_Value,
    "Key Dates save not confirmed. Reload the calendar.");
  return next;
}

export async function checkEventReceipt(receipt,profile,calendar,auto) {
  const event=calendar.events.find(x=>x.id===receipt.event);
  check(event?.enabled&&(!auto||event.auto)&&receipt.profile===profile&&
    (event.profile==="*"||event.profile===profile)&&event.name===receipt.name&&event.brief===receipt.brief&&
    eventDate(event,Number(receipt.date.slice(0,4)))===receipt.date,"Event changed or disabled. Review Key Dates.");
  const expected=await occurrence({e:event,p:{id:profile},date:receipt.date},receipt.org);
  check(expected.id===receipt.id,"Key Date owner mismatch");
}

export function upcomingDates(events,clock=new Date()){
  const {year,month,day}=maeZonedDateTimeParts(clock,"America/Chicago");
  const today=iso(year,month,day);
  return Object.fromEntries(events.map(event=>{
    if(event.rule==="once")return [event.id,event.date];
    for(let y=year;y<=year+8;y++){
      const next=eventDate(event,y);
      if(next>=today&&new Date(next).toISOString().startsWith(next))return [event.id,next];
    }
    return [event.id,""];
  }));
}
