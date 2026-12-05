// #3334: fixed-scope read-only live acceptance. No mutations or arbitrary routes.
const TARGETS = Object.freeze([
  {theme:"chicago",number:2523,alias:/chicago/i},
  {theme:"la",number:2533,alias:/los angeles|\bla\b/i},
  {theme:"miami",number:2543,alias:/miami/i},
  {theme:"nyc",number:2553,alias:/new york|\bnyc\b/i},
]);
const assert = (condition, code) => {if(!condition)throw new Error(code);};
const validId = id => /^rec[A-Za-z0-9]+$/.test(String(id||""));
const exact = (a,b) => JSON.stringify(a) === JSON.stringify(b);
function state(idea) {
  return {status:idea.status,mode:idea.production_mode,source:idea.production_source,held:!!idea.is_on_hold,
    photo_wait_status:idea.photo_wait_status,assets:[...(idea.library_asset_ids||[])].sort(),
    requests:[...(idea.production_request_links||[])].sort(),request:idea.production_request_id||null};
}
function searchEvidence(pack,id) {
  assert(pack?.ok===true && pack.idea_id===id,"search_identity_unverified");
  assert(Array.isArray(pack.suggested)&&Array.isArray(pack.matches),"search_response_invalid");
  const rows=[...pack.suggested,...pack.matches];
  assert(rows.every(x=>validId(x.id)&&typeof x.candidate_media_new==="boolean"),"acquisition_eligibility_missing");
  assert(new Set(rows.map(x=>x.id)).size===rows.length,"duplicate_search_results");
  return {results:rows.length,eligible_new:rows.filter(x=>x.candidate_media_new).length,restricted:rows.filter(x=>!x.candidate_media_new).length};
}
export async function runReadback(get) {
  const profiles=await get("/api/profiles");
  assert(Array.isArray(profiles?.records),"profile_list_invalid");
  const results=[];
  for(const target of TARGETS) {
    let result={profile:target.theme,candidate:target.number,pass:false};
    try {
      const found=profiles.records.filter(p=>p.active!==false&&(p.theme===target.theme||target.alias.test(p.name||"")));
      assert(found.length===1&&validId(found[0].id),"profile_identity_unverified");
      const profile=found[0];
      const list=await get("/api/ideas?content_profile_id="+encodeURIComponent(profile.id)+"&unpromoted=1&fresh=1&limit=100");
      assert(list?.profile?.id===profile.id&&Array.isArray(list.records),"idea_list_scope_unverified");
      const matches=list.records.filter(i=>Number(i.candidate_id)===target.number);
      assert(matches.length===1&&validId(matches[0].id),"exact_acquisition_candidate_missing");
      const id=matches[0].id;
      const base="/api/ideas/"+encodeURIComponent(id);
      const before=(await get(base)).record;
      assert(before?.id===id&&Number(before.candidate_id)===target.number,"candidate_identity_unverified");
      assert(exact(before.content_profile_links,[profile.id]),"candidate_profile_mismatch");
      assert(before.candidate_media_editable===true,"candidate_media_disabled");
      assert(before.candidate_media_requires_new===true,"acquisition_requirement_missing");
      assert(!before.production_request_id&&!(before.production_request_links||[]).length,"existing_production_owner");
      assert(typeof before.candidate_media_watch?.enabled==="boolean","watch_state_missing");
      const initial=state(before);
      result={...result,mode:initial.mode||"legacy_unclassified",held:initial.held,status:initial.status,
        assigned:initial.assets.length,watch_enabled:before.candidate_media_watch.enabled};
      result.suggested_search=searchEvidence(await get(base+"/library-suggestions?candidate_only=1&include=video"),id);
      const q=String(before.primary_location||before.title||"").split(":")[0].trim().slice(0,100);
      assert(q.length>0,"search_query_unavailable");
      result.explicit_search=searchEvidence(await get(base+"/library-suggestions?candidate_only=1&include=video&q="+encodeURIComponent(q)),id);
      const after=(await get(base)).record;
      assert(after?.id===id&&exact(state(after),initial),"candidate_state_changed");
      result={...result,pass:true,lifecycle_unchanged:true,production_request_created:false};
    } catch(e) {
      result.error=String(e?.message||"readback_failed").slice(0,100);
    }
    results.push(result);
  }
  return {ok:results.length===4&&results.every(r=>r.pass),method:"GET-only authenticated exact-profile Ideas API readback",results};
}
export default {
  async fetch(request,env) {
    if(request.method!=="GET"||new URL(request.url).pathname!=="/"+READBACK_TOKEN)return new Response("Not found",{status:404});
    const get=async path=>{
      const url=new URL(path,"https://studio.chicagoshining.com");
      if(url.origin!=="https://studio.chicagoshining.com"||!(url.pathname==="/api/profiles"||url.pathname==="/api/ideas"||/^\/api\/ideas\/rec[A-Za-z0-9]+(?:\/library-suggestions)?$/.test(url.pathname)))throw Error("unexpected_probe_path");
      const response=await env.STUDIO_API.fetch(new Request(url,{method:"GET",headers:{"Cf-Access-Authenticated-User-Email":"joseph.t.logan@gmail.com","Origin":"https://studio.chicagoshining.com","Accept":"application/json"}}));
      if(!response.ok)throw Error("api_http_"+response.status);
      return response.json();
    };
    try {
      const evidence=await runReadback(get);
      return Response.json(evidence,{headers:{"Cache-Control":"no-store"}});
    }catch(e){return Response.json({ok:false,error:String(e?.message||"readback_failed").slice(0,100)},{headers:{"Cache-Control":"no-store"}});}
  }
};
