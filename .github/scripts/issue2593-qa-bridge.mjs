// Short-lived protected CI bridge, NOT a production Studio endpoint.
// No generic proxy, client-supplied identity, writes or redirects.
export const TARGETS=Object.freeze({
 recXlCf1u9NOY5TRK:{number:11032,profile:"recT2rbKX3MF7cVFU"},
 rec41qXdPgUTOF3p9:{number:11035,profile:"recpNlNn6U6eq0M9r"},
 rec85K1JEs728lA8s:{number:11036,profile:"recpNlNn6U6eq0M9r"}
});
const MAX=50_000_000;
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const denied=(status,reason)=>Response.json({ok:false,reason},{status,headers});
export async function handle(request,env,now=Date.now()){
 if(!/^[a-f0-9]{64}$/.test(env.QA_TOKEN||"")||!Number.isFinite(Number(env.QA_EXPIRES))||
    now>=Number(env.QA_EXPIRES)||!env.QA_ACTOR||request.headers.get("Authorization")!=="Bearer "+env.QA_TOKEN)
   return denied(403,"protected_bridge_denied");
 if(request.method!=="GET")return denied(405,"read_only");
 const url=new URL(request.url);
 if(url.search||url.hash)return denied(404,"exact_route_required");
 const desk=url.pathname==="/api/factory/desk";
 const match=/^\/api\/factory\/outputs\/(rec[A-Za-z0-9]{14})\/preview$/.exec(url.pathname);
 const creative=/^\/api\/outputs\/(rec[A-Za-z0-9]{14})\/creative$/.exec(url.pathname);
 if(!desk&&!(match&&Object.hasOwn(TARGETS,match[1]))&&!(creative&&Object.hasOwn(TARGETS,creative[1])))return denied(404,"exact_route_required");
 const range=request.headers.get("Range");
 if(range&&(desk||creative||range!=="bytes=0-0"))return denied(400,"unsupported_range");
 const h={"Cf-Access-Authenticated-User-Email":env.QA_ACTOR,"Origin":"https://studio.chicagoshining.com",
   Accept:desk||creative?"application/json":"video/mp4","Cache-Control":"no-cache"};
 if(range)h.Range=range;
 // Reuse established protected service binding identity, never forwarded caller headers.
 const upstream=await env.STUDIO_API.fetch(new Request("https://studio.chicagoshining.com"+url.pathname,
   {method:"GET",headers:h,redirect:"manual"}));
 if(desk){
   if(upstream.status!==200)return denied(502,"factory_http_"+upstream.status);
   const d=await upstream.json().catch(()=>null);
   if(d?.ok!==true||d.read_source!=="supabase")return denied(502,"factory_authority_unverified");
   const lanes={};
   for(const [lane,rows] of Object.entries(d.lanes||{})){
     if(!Array.isArray(rows))continue;
     lanes[lane]=rows.filter(c=>Object.hasOwn(TARGETS,c.id)&&Number(c.output_id)===TARGETS[c.id].number)
       .map(c=>({id:c.id,output_id:c.output_id,profile_id:c.profile_id,output_status:c.output_status,
         render_status:c.render_status,review_status:c.review_status,publish_status:c.publish_status,
         can_preview:c.can_preview,can_approve:c.can_approve,can_retry:c.can_retry,can_publish:c.can_publish,creative_qa_hold:c.creative_qa_hold,review_package_ready:c.review_package_ready,do_not_publish:c.do_not_publish,auto_publish_enabled:c.auto_publish_enabled}));
   }
   return Response.json({ok:true,read_source:"supabase",lanes},{headers});
 }
 if(creative){
   if(upstream.status!==200)return denied(502,"creative_http_"+upstream.status);
   const d=await upstream.json().catch(()=>null),o=d?.output,t=TARGETS[creative[1]];
   if(d?.ok!==true||o?.id!==creative[1]||Number(o.output_id)!==t.number||!o.remotion_job_id||!o.final_file_id)
     return denied(502,"creative_identity_unverified");
   return Response.json({ok:true,id:o.id,output_id:t.number,job_id:o.remotion_job_id,final_file_id:o.final_file_id,
     preview_updated_at:o.studio_preview_updated_at||null,revision_id:o.scoped_mix?.revision_id||null,
     corrective:o.scoped_mix?.corrective===true,render_status:o.render_status,review_status:o.review_status,
     do_not_publish:o.do_not_publish,auto_publish_enabled:o.auto_publish_enabled},{headers});
 }
 if(upstream.status!==(range?206:200))return denied(502,"preview_http_"+upstream.status);
 if(!/^video\/mp4(?:;|$)/i.test(upstream.headers.get("Content-Type")||""))return denied(502,"preview_mime_unverified");
 const length=Number(upstream.headers.get("Content-Length"));
 if(!Number.isSafeInteger(length)||length<=0||length>MAX)return denied(502,"preview_size_unverified");
 const responseHeaders=new Headers({...headers,"Content-Type":"video/mp4","Content-Length":String(length)});
 if(range){
   const cr=/^bytes 0-0\/([0-9]+)$/.exec(upstream.headers.get("Content-Range")||"");
   if(length!==1||!cr||Number(cr[1])<=1000||Number(cr[1])>MAX)return denied(502,"preview_range_unverified");
   responseHeaders.set("Content-Range",cr[0]);responseHeaders.set("Accept-Ranges","bytes");
 }
 return new Response(upstream.body,{status:upstream.status,headers:responseHeaders});
}
export default {fetch(request,env){return handle(request,env);}};
