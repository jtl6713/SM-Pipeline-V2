import test from "node:test";
import assert from "node:assert/strict";
import {upcomingDates,defaultEvents,normalizeEvents,occurrence,dueEvents,runKeyDates,eventDate,
  checkEventReceipt,calendarStore,exactDay} from "./key-dates.mjs";
import {maeScheduleNextSlot} from "./mae-schedule.mjs";
import {seasonalWindow,publicationSeason,inSeason} from "./seasonal-schedule.mjs";

const profile={id:"rec12345678901234",active:true,autonomous_produce_enabled:true,theme:"chicago",city_label:"Chicago"};
const org="rec12345678901235";
const clock=new Date("2026-12-12T15:00Z");
const ctx={clock,org,profiles:[profile],calendar:{events:defaultEvents()}};
test("US holidays include changing Western Easter and fourth Thursdays",()=>{
  const [c,e,t]=normalizeEvents(defaultEvents());
  assert.equal(eventDate(c,2027),"2027-12-25");
  assert.equal(eventDate(e,2027),"2027-03-28");
  assert.equal(eventDate(e,2028),"2028-04-16");
  assert.equal(eventDate(t,2027),"2027-11-25");
  assert.equal(eventDate(t,2029),"2029-11-22");
});
test("date entry rejects invalid local dates and handles the year boundary",()=>{
  const event={...defaultEvents()[0],id:"river",name:"River dyeing",profile:profile.id,rule:"annual",date:"01-02"};
  assert.equal(dueEvents(normalizeEvents([event]),[profile],new Date("2026-12-30T15:00Z"))[0].date,"2027-01-02");
  assert.equal(dueEvents([event],[{...profile,id:"other"}],clock).length,0);
  assert.throws(()=>normalizeEvents([{...event,rule:"once",date:"2027-02-29"}]));
  assert.throws(()=>normalizeEvents([event,event]));
  assert.equal(dueEvents([{...event,rule:"once",date:"2025-12-25"}],[profile],clock).length,0);
});
test("idle lane does no occurrence queries and closed profiles are excluded",async()=>{
  assert.equal(await runKeyDates({...ctx,clock:new Date("2026-07-12T10:00Z")}),"idle");
  assert.equal(await runKeyDates({...ctx,profiles:[{...profile,active:false}]}),"idle");
});
test("one deterministic creative per event, year and profile, even on repeated ticks",async()=>{
  const rows=[];
  const options={...ctx,rest:async()=>rows,create:async(p,pick)=>{
    assert.equal(pick.content_type,"Vertical Short Video");
    assert.match(pick.idea_summary,/2026-12-25/);
    rows.push({airtable_record_id:pick.keyDate.id,receipt:pick.keyDate});
  }};
  assert.equal(await runKeyDates(options),"prepared");
  assert.equal(await runKeyDates(options),"factory_review");
  assert.equal(rows.length,1);
  assert.match(rows[0].airtable_record_id,/^recKD\w{12}$/);
});
test("per-event authorization requires six unique destinations, topical copy and no holds",async()=>{
  const calendar={events:[{...defaultEvents()[0],auto:true}]};
  const item=dueEvents(calendar.events,[profile],clock)[0];
  const receipt=await occurrence(item,org);
  const rows=["Instagram","Facebook","YouTube","TikTok","Facebook","Instagram"].map((platform,i)=>({
    platform,airtable_record_id:"rec"+i,studio_output_type:i<4?"Reel":"Story",output_title:"Christmas",updated_at:"t",
    do_not_publish:false,output_status:"Ready for Review",render_status:"Rendered"}));
  let submitted=0;
  const run=()=>runKeyDates({...ctx,calendar,rest:async path=>path.startsWith("idea_candidates")?
    [{airtable_record_id:receipt.id,id:crypto.randomUUID(),receipt}]:path.startsWith("production_requests")?
    [{promoted_content_item_id:"owner"}]:rows,submit:async()=>submitted++});
  assert.equal(await run(),"submitted");
  rows[0].do_not_publish=true;assert.equal(await run(),"review");
  rows[0].do_not_publish=false;rows[0].output_title="Unrelated";assert.equal(await run(),"review");
  rows.pop();assert.equal(await run(),"incomplete");
  assert.equal(submitted,1);
  await checkEventReceipt(receipt,profile.id,calendar,true);
  await assert.rejects(checkEventReceipt(receipt,profile.id,ctx.calendar,true));
});
test("exact Chicago event stays on one day through regeneration and expires safely",()=>{
  const date="2027-03-14",zone="America/Chicago";
  const window=exactDay(date,zone,clock);
  assert.equal(window.now.toISOString(),"2027-03-14T06:00:00.000Z");
  const row={fields:{Studio_Key_Date:date}};
  const scoped=seasonalWindow(row,zone,30,clock);
  assert.equal(scoped.horizonDays,1);
  const slot=maeScheduleNextSlot({...scoped,timeZone:zone});
  assert.ok(slot.ok&&inSeason(publicationSeason(row),new Date(slot.iso),zone));
  assert.throws(()=>exactDay(date,zone,new Date("2027-03-15T05:01Z")),/expired/);
  assert.equal(inSeason(publicationSeason(row),new Date("2027-03-15T05:00Z"),zone),false);
});
test("settings are scoped and stale calendar saves are refused",async()=>{
  let rows=[];
  const rest=async (path,opts)=>{
    if(opts)rows=[{airtable_record_id:opts.body.airtable_record_id,name:opts.body.payload.Setting_Name,value:opts.body.payload.Setting_Value}];
    return rows;
  };
  const saved=await calendarStore(rest,org,{events:defaultEvents(),actor:"admin",revision:""});
  assert.equal((await calendarStore(rest,org)).revision,saved.revision);
  await assert.rejects(calendarStore(rest,org,{events:[],revision:""}),/changed/);
});

test("preview rolls holidays forward and a leap-day event waits for the next leap year",()=>{
 const leap={...defaultEvents()[0],id:"leap",rule:"annual",date:"02-29"};
 const dates=upcomingDates([...defaultEvents(),leap],new Date("2026-12-28T15:00Z"));
 assert.deepEqual(dates,{christmas:"2027-12-25",thanksgiving:"2027-11-25",easter:"2027-03-28",leap:"2028-02-29"});
});

test("a 40-event calendar expands to 200 and rejects a 201st event before writing",async()=>{
  const events=Array.from({length:201},(_,i)=>({
    ...defaultEvents()[0],id:"event-"+i,name:"Festival "+i,rule:"once",date:"2026-12-25",
    profile:i%2?profile.id:"*",brief:"a".repeat(400)
  }));
  let rows=[],writes=0;
  const rest=async (path,opts)=>{
    if(opts){
      writes++;
      const {payload,airtable_record_id}=opts.body;
      if(rows.length)assert.ok(path.includes("KeyDatesRevision=eq."+JSON.parse(rows[0].value).revision));
      rows=[{airtable_record_id:airtable_record_id||rows[0].airtable_record_id,
        name:payload.Setting_Name,value:payload.Setting_Value}];
    }
    return rows;
  };
  const save=(n,revision)=>calendarStore(rest,org,{events:events.slice(0,n),revision,actor:"admin"});
  const initial=await save(40,"");
  const full=await save(200,initial.revision);
  assert.deepEqual((await calendarStore(rest,org)).events,events.slice(0,200));
  await assert.rejects(save(201,full.revision),/Save up to 200 key dates/);
  assert.equal(writes,2);
  assert.deepEqual(await calendarStore(rest,org),full);
  assert.equal(Object.keys(upcomingDates(full.events,clock)).length,200);
  let reads=0,prepared=0;
  await runKeyDates({...ctx,calendar:full,rest:async path=>{
    reads++;
    assert.ok(path.match(/recKD\w{12}/g).length<=24);
    return [];
  },create:async()=>prepared++});
  assert.equal(reads,1);
  assert.equal(prepared,1);
});

test("planner suggestions can reach Factory QA but commitments, holds and incomplete renders cannot",async()=>{
  const calendar={events:[{...defaultEvents()[0],auto:true}]};
  const receipt=await occurrence(dueEvents(calendar.events,[profile],clock)[0],org);
  const rows=["Instagram","Facebook","YouTube","TikTok","Facebook","Instagram"].map((platform,i)=>({
    platform,airtable_record_id:"rec"+i,studio_output_type:i<4?"Reel":"Story",output_title:"Christmas",
    updated_at:"t",do_not_publish:false,output_status:"Ready for Review",render_status:"Rendered",
    scheduled_post_date:"2027-01-20T15:00:00Z",studio_scheduled_at:null
  }));
  let submissions=0;
  const run=()=>runKeyDates({...ctx,calendar,rest:async path=>{
    if(path.startsWith("idea_candidates"))return [{airtable_record_id:receipt.id,id:crypto.randomUUID(),receipt}];
    if(path.startsWith("production_requests"))return [{promoted_content_item_id:"owner"}];
    assert.match(path,/studio_scheduled_at/);
    return rows;
  },submit:async()=>{submissions++;}});
  assert.equal(await run(),"submitted");
  for(const [key,value] of Object.entries({
    studio_scheduled_at:"2026-12-25T14:00:00Z",review_status:"Approved",output_status:"Rejected",
    publish_status:"Ready to Schedule",auto_publish_enabled:true,render_status:"Rendering",
    platform_post_url:"post",youtube_stage:"private",tiktok_draft_status:"sent",publish_hold_reason:"QA",
    do_not_publish:null,published_at:"2026-12-25T10:00:00Z"
  })){
    const original=rows[0];
    rows[0]={...original,[key]:value};
    assert.equal(await run(),"review",key);
    rows[0]=original;
  }
  assert.equal(submissions,1);
});
