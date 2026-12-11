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
  const media=request.method==="GET"&&/^\/api\/internal\/qa-agent\/corrective-media\/rec[A-Za-z0-9]{14}\/preview$/.test(path);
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
    if(mime!=="video/mp4"||!length||!/^\d+$/.test(length)||Number(length)>32*1024*1024||!(/^[a-f0-9]{64}$/).test(hash||""))return Response.json({ok:false,error:"QA preview identity missing"},{status:502,headers:diagnostic});
    return new Response(result.body,{status:200,headers:{...diagnostic,"Content-Type":mime,"Content-Length":length,"X-Studio-QA-SHA256":hash}});
  }
  return new Response(result.body,{status:result.status,headers:diagnostic});
 }
};
