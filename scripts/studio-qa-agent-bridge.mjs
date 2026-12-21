// Ephemeral protected workflow bridge. No admin identity or stored credentials.
// The receiving Studio Worker independently verifies the GitHub OIDC signature.
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  const prefix="/"+env.QA_TRANSPORT_NONCE;
  if(!/^[a-f0-9]{64}$/.test(env.QA_TRANSPORT_NONCE||"")||!url.pathname.startsWith(prefix+"/"))return new Response("Not found",{status:404});
  const path=url.pathname.slice(prefix.length);
  const diagnostic={"X-Studio-QA-Transport":"v2","Cache-Control":"no-store","Content-Type":"application/json"};
  if(path==="/health"&&request.method==="GET")return Response.json({ok:true},{headers:diagnostic});
  if(!path.startsWith("/api/internal/qa-agent/")||!["GET","POST"].includes(request.method))
    return new Response("Not found",{status:404});
  const media=request.method==="GET"&&(/^\/api\/internal\/qa-agent\/corrective-media\/rec[A-Za-z0-9]{14}\/preview$/.test(path)||/^\/api\/internal\/qa-agent\/narration-4891\/rec[A-Za-z0-9]{14}\/[a-f0-9-]{36}\/preview$/.test(path));
  const headers=new Headers({Accept:media?"video/mp4":"application/json"});
  // Avoid edge interpretation of GitHub OIDC as a Cloudflare Access token.
  // The backend still verifies its exact signature and claims independently.
  const token=request.headers.get("X-Studio-QA-OIDC");
  if(!token)return Response.json({ok:false,error:"QA transport token missing"},{status:403,headers:diagnostic});
  headers.set("Authorization","Bearer "+token);
  if(request.method==="POST")headers.set("Content-Type","application/json");
  const target=new URL(path+url.search,"https://studio.chicagoshining.com");
  const result=await env.STUDIO_API.fetch(new Request(target,{method:request.method,headers,body:request.method==="POST"?request.body:null}));
  if(media&&result.status===200){
    const mime=result.headers.get("Content-Type"),length=result.headers.get("Content-Length"),hash=result.headers.get("X-Studio-QA-SHA256");
    const reject=reason=>Response.json({ok:false,error:reason},{status:502,headers:diagnostic});
    const max=32*1024*1024;
    if(mime!=="video/mp4"||!(/^[a-f0-9]{64}$/).test(hash||""))return reject("qa_preview_identity_missing");
    // Service-binding streams may omit Content-Length. Derive framing only
    // from bounded actual bytes and the authenticated backend SHA-256;
    // never accept a conflicting declared length or an unverified digest.
    if(length!==null&&(!/^\d+$/.test(length)||!Number.isSafeInteger(Number(length))||Number(length)<=1000||Number(length)>max))
      return reject("qa_preview_length_invalid");
    if(!result.body)return reject("qa_preview_body_missing");
    const reader=result.body.getReader(),chunks=[];
    let total=0;
    try{
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        total+=value.byteLength;
        if(total>max||(length!==null&&total>Number(length))){
          await reader.cancel();
          return reject("qa_preview_length_invalid");
        }
        chunks.push(value);
      }
    }catch{return reject("qa_preview_read_failed");}
    finally{reader.releaseLock();}
    if(total<=1000||(length!==null&&total!==Number(length)))return reject("qa_preview_length_invalid");
    const bytes=new Uint8Array(total);
    let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    const observed=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
    if(observed!==hash)return reject("qa_preview_digest_mismatch");
    return new Response(bytes,{status:200,headers:{...diagnostic,"Content-Type":mime,"Content-Length":String(total),"X-Studio-QA-SHA256":hash}});
  }
  return new Response(result.body,{status:result.status,headers:diagnostic});
 }
};
