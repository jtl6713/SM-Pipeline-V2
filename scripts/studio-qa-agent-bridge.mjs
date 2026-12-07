// Ephemeral protected workflow bridge. No admin identity or stored credentials.
// The receiving Studio Worker independently verifies the GitHub OIDC signature.
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(!url.pathname.startsWith("/api/internal/qa-agent/")||!["GET","POST"].includes(request.method))
    return new Response("Not found",{status:404});
  const headers=new Headers({Accept:"application/json"});
  const token=request.headers.get("Authorization");
  if(!token?.startsWith("Bearer "))return new Response("Forbidden",{status:403});
  headers.set("Authorization",token);
  if(request.method==="POST")headers.set("Content-Type","application/json");
  const target=new URL(url.pathname+url.search,"https://studio.chicagoshining.com");
  const result=await env.STUDIO_API.fetch(new Request(target,{method:request.method,headers,body:request.method==="POST"?request.body:null}));
  return new Response(result.body,{status:result.status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 }
};
