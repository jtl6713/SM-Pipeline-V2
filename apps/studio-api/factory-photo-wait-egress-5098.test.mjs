import test from "node:test";
import assert from "node:assert/strict";
import {listSupabaseFactoryDeskPack,listSupabaseFactoryIdeaCandidatesPack,shapeFactoryContentDisplayRow,airtableShapedContentFromSupabase,resetSupabaseCircuitForTests} from "./supabase-pipeline-reads.mjs";

test("Factory photo-wait subview only reads Ideas and Profiles; exact old pack parity", async () => {
  resetSupabaseCircuitForTests();
  const env={SUPABASE_URL:"https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY:"synthetic-test"};
  const profileId="recPROFILE0000001";
  const base={content_profiles:{airtable_record_id:profileId},created_at:"2026-12-19T17:00:00Z"};
  const ideaRows=[
    {...base,airtable_record_id:"recIDEA0000000001",candidate_title:"Waiting",status:"Approved",payload:{Studio_Photo_Wait_Status:"Waiting",Production_Notes:"Keep note"}},
    {...base,airtable_record_id:"recIDEA0000000002",candidate_title:"Already promoted",status:"Approved",payload:{Studio_Photo_Wait_Status:"Waiting",Promoted_Content_Record_ID:"recCONTENT0000001"}},
    {...base,airtable_record_id:"recIDEA0000000003",candidate_title:"Held",status:"On Hold",payload:{Studio_Photo_Wait_Status:"Waiting"}},
    {...base,airtable_record_id:"recIDEA0000000004",candidate_title:"Ready",status:"Approved",payload:{Studio_Photo_Wait_Status:"Ready"}},
  ];
  const profiles=[{id:"11111111-1111-4111-8111-111111111111",airtable_record_id:profileId,profile_name:"Chicago",brand_name:"Chicago Shining",market_name:"Chicago",active:true}];
  const calls=[];
  const original=globalThis.fetch;
  globalThis.fetch=async (url,options)=>{
    const href=String(url);
    calls.push({url:href,method:options?.method||"GET"});
    const endpoint=new URL(href).pathname.split("/").at(-1);
    const rows=endpoint==="idea_candidates"?ideaRows:endpoint==="content_profiles"?profiles:[];
    return new Response(JSON.stringify(rows),{status:200});
  };
  try {
    const minimal=await listSupabaseFactoryIdeaCandidatesPack(env);
    const minimalCalls=calls.splice(0);
    assert.equal(minimalCalls.length,2);
    assert.ok(minimalCalls.every(c=>c.method==="GET"));
    assert.deepEqual(minimalCalls.map(c=>new URL(c.url).pathname.split("/").at(-1)).sort(),["content_profiles","idea_candidates"]);
    assert.equal(minimal.photoWaitIdeas.length,1);
    assert.equal(minimal.photoWaitIdeas[0].id,ideaRows[0].airtable_record_id);
    assert.deepEqual(minimal.photoWaitIdeas[0].fields.Content_Profile,[profileId]);
    assert.equal(minimal.photoWaitIdeas[0].fields.Production_Notes,"Keep note");
    const full=await listSupabaseFactoryDeskPack(env,{outputLimit:50,requestLimit:20});
    assert.deepEqual(minimal.photoWaitIdeas,full.photoWaitIdeas);
    assert.deepEqual(minimal.profiles,full.profiles);
    assert.ok(calls.length>minimalCalls.length+5);
    assert.ok(calls.some(c=>c.url.includes("/platform_outputs?")));
    assert.ok(calls.some(c=>c.url.includes("/production_requests?")));
    assert.ok(calls.some(c=>c.url.includes("/carousel_slides?")));
    assert.ok(minimalCalls.every(c=>calls.some(full=>full.url===c.url)));
  } finally {
    globalThis.fetch=original;
    resetSupabaseCircuitForTests();
  }
});


test("Factory content display reads only typed title/number plus legacy profile fallback", async () => {
  resetSupabaseCircuitForTests();
  const profile="recPROFILE0000001";
  const legacy="recPROFILE0000002";
  const content="recCONTENT0000001";
  const typed={airtable_record_id:content,content_number:7,content_title:"Test title",
    content_profiles:{airtable_record_id:profile},factory_profile_legacy:[legacy]};
  for (const row of [typed,{...typed,content_profiles:null,content_title:null},{...typed,content_profiles:null,factory_profile_legacy:null}]) {
    const full=airtableShapedContentFromSupabase({...row,content_profile_airtable_id:row.content_profiles?.airtable_record_id,
      extras:{Content_Profile:row.factory_profile_legacy,Unrelated:"x".repeat(300000)}});
    assert.deepEqual(shapeFactoryContentDisplayRow(row).fields,{
      Content_ID:full.fields.Content_ID,Content_Title:full.fields.Content_Title,Content_Profile:full.fields.Content_Profile
    });
  }
  const calls=[];
  const original=globalThis.fetch;
  globalThis.fetch=async (url)=>{
    const href=String(url),u=new URL(href);
    calls.push(href);
    const rows=u.pathname.endsWith("/platform_outputs") && href.includes("do_not_publish=eq.false&output_status=neq.Published")?
      [{airtable_record_id:"recOUTPUT00000001",output_number:100,platform:"YouTube",output_status:"In Production",content_items:{airtable_record_id:content,content_number:7,content_title:"Test title"},error_messages:{}}]:
      u.pathname.endsWith("/content_items")?[typed]:[];
    return new Response(JSON.stringify(rows),{status:200});
  };
  try {
    const pack=await listSupabaseFactoryDeskPack({SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"synthetic-test"});
    assert.deepEqual(pack.contentById.get(content),shapeFactoryContentDisplayRow(typed));
    const contentCalls=calls.filter(s=>new URL(s).pathname.endsWith("/content_items"));
    assert.equal(contentCalls.length,1);
    assert.equal(new URL(contentCalls[0]).searchParams.get("select"),"airtable_record_id,content_number,content_title,content_profiles(airtable_record_id),factory_profile_legacy:extras->Content_Profile");
  } finally {
    globalThis.fetch=original;
    resetSupabaseCircuitForTests();
  }
});
