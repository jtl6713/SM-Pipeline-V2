// One-time, owner-authorized #3334 listening acceptance on four exact held
// acquisition candidates. Never select/upload assets or change lifecycle.
const TARGETS=Object.freeze([{theme:"chicago",number:2523,alias:/chicago/i},{theme:"la",number:2533,alias:/los angeles|\bla\b/i},{theme:"miami",number:2543,alias:/miami/i},{theme:"nyc",number:2553,alias:/new york|\bnyc\b/i}]);
const valid=id=>/^rec[A-Za-z0-9]+$/.test(String(id||""));
const check=(ok,code)=>{if(!ok)throw Error(code);};
const sorted=a=>[...(a||[])].sort();
const fence=i=>JSON.stringify([i.id,i.candidate_id,i.content_profile_links,i.status,i.production_mode,i.production_source,!!i.is_on_hold,i.photo_wait_status,sorted(i.library_asset_ids),sorted(i.production_request_links),i.production_request_id||null]);
const freshWatch=i=>i.candidate_media_watch?.enabled===false&&!i.candidate_media_watch?.started_at&&!i.candidate_media_watch?.last_scan_at&&!i.candidate_media_watch?.status;
export async function runWatchAcceptance(get,patch){
  const profiles=await get("/api/profiles"), results=[];
  check(Array.isArray(profiles?.records),"profiles_missing");
  for(const target of TARGETS){
    const result={profile:target.theme,candidate:target.number,pass:false,restored:false,attempted:false};
    let base,profile,initial;
    try{
      const matches=profiles.records.filter(p=>p.active!==false&&(p.theme===target.theme||target.alias.test(p.name||"")));
      check(matches.length===1&&valid(matches[0].id),"profile_unverified");
      profile=matches[0].id;
      const list=await get("/api/ideas?content_profile_id="+encodeURIComponent(profile)+"&unpromoted=1&fresh=1&limit=100");
      check(list?.profile?.id===profile&&Array.isArray(list.records),"list_scope_unverified");
      const ideas=list.records.filter(i=>Number(i.candidate_id)===target.number);
      check(ideas.length===1&&valid(ideas[0].id),"candidate_unverified");
      base="/api/ideas/"+encodeURIComponent(ideas[0].id);
      initial=(await get(base)).record;
      check(initial?.id===ideas[0].id&&Number(initial.candidate_id)===target.number&&JSON.stringify(initial.content_profile_links)===JSON.stringify([profile]),"identity_mismatch");
      check(initial.status==="On Hold"&&initial.is_on_hold===true&&initial.candidate_media_editable===true&&initial.candidate_media_requires_new===true&&!initial.production_request_id&&!(initial.production_request_links||[]).length,"hold_or_request_fence");
      // A previous run or a user-owned listening session is not disposable.
      check(freshWatch(initial),"watch_not_pristine_skip");
      const receipt=await (async()=>{result.attempted=true;return patch(base,{content_profile_id:profile,candidate_media_watch:true});})();
      check(receipt?.candidate_media_only===true&&fence(receipt.record)===fence(initial)&&receipt.record.candidate_media_watch?.enabled===true,"enable_receipt_unverified");
      const enabled=(await get(base)).record;
      check(fence(enabled)===fence(initial)&&enabled.candidate_media_watch?.enabled===true&&Boolean(enabled.candidate_media_watch?.started_at),"enabled_reopen_unverified");
      result.enabled_readback=true;
    }catch(e){result.error=String(e?.message||"acceptance_failed").slice(0,100);}
    finally{
      if(result.attempted){
        try{
          const current=(await get(base)).record;
          check(fence(current)===fence(initial),"cleanup_lifecycle_drift");
          if(current.candidate_media_watch?.enabled===true){
            const receipt=await patch(base,{content_profile_id:profile,candidate_media_watch:false});
            check(receipt?.candidate_media_only===true&&fence(receipt.record)===fence(initial)&&receipt.record.candidate_media_watch?.enabled===false,"stop_receipt_unverified");
          }
          const after=(await get(base)).record;
          check(fence(after)===fence(initial)&&after.candidate_media_watch?.enabled===false,"cleanup_readback_unverified");
          result.restored=true;result.lifecycle_unchanged=true;
          result.pass=result.enabled_readback===true&&!result.error&&after.candidate_media_watch?.status==="stopped";
        }catch(e){result.cleanup_error=String(e?.message||"cleanup_failed").slice(0,100);}
      }
    }
    results.push(result);
    // Never continue the remaining profiles after a failed cleanup or drift.
    if(result.attempted&&!result.restored)break;
  }
  return {ok:results.length===4&&results.every(r=>r.pass&&r.restored),method:"bounded live listening on/off and reopen; disabled restored, audit metadata retained",results};
}
// The readiness request authenticates identically to the mutation but cannot
// reach the service binding. A dedicated header avoids intermediary handling
// of generic Authorization headers. Do not log the secret or retry POST.
export function watchBridgeAction(request,token){
  if(typeof token!=="string"||token.length<32||request.headers.get("X-3334-Acceptance-Token")!==token)return null;
  const u=new URL(request.url);
  if(u.search)return null;
  if(request.method==="GET"&&u.pathname==="/ready")return "ready";
  if(request.method==="POST"&&u.pathname==="/acceptance")return "acceptance";
  return null;
}
export default {
  async fetch(request,env){
    const action=watchBridgeAction(request,READBACK_TOKEN);
    if(!action)return new Response("Not found",{status:404});
    if(action==="ready")return Response.json({ready:true,scope:"3334-watch-only"},{headers:{"Cache-Control":"no-store"}});
    const invoke=async(path,body)=>{
      const url=new URL(path,"https://studio.chicagoshining.com");
      const get=body===undefined;
      check(url.origin==="https://studio.chicagoshining.com","unexpected_origin");
      check(get?(url.pathname==="/api/profiles"||url.pathname==="/api/ideas"||/^\/api\/ideas\/rec[A-Za-z0-9]+$/.test(url.pathname)):/^\/api\/ideas\/rec[A-Za-z0-9]+$/.test(url.pathname)&&!url.search&&valid(body.content_profile_id)&&typeof body.candidate_media_watch==="boolean"&&Object.keys(body).length===2,"unexpected_probe");
      const response=await env.STUDIO_API.fetch(new Request(url,{method:get?"GET":"PATCH",headers:{"Cf-Access-Authenticated-User-Email":"joseph.t.logan@gmail.com","Origin":"https://studio.chicagoshining.com","Accept":"application/json","Content-Type":"application/json"},...(get?{}:{body:JSON.stringify(body)})}));
      if(!response.ok)throw Error("api_http_"+response.status);
      return response.json();
    };
    try{const evidence=await runWatchAcceptance(path=>invoke(path),(path,body)=>invoke(path,body));return Response.json(evidence,{status:evidence.ok?200:409,headers:{"Cache-Control":"no-store"}});}
    catch(e){return Response.json({ok:false,error:String(e?.message||"acceptance_failed").slice(0,100)},{status:409,headers:{"Cache-Control":"no-store"}});}
  }
};
