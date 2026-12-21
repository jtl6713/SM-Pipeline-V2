// Dedicated Quality Agent. Only signed GitHub Actions OIDC from the exact
// protected main workflow can access this bounded QA-only service route.
import {handleQaApi} from "./qa-http.mjs";
import {correctiveAgentPath,serveCorrectiveAgentMedia} from "./quality-corrective-media-2593.mjs";
import {narrationAgentPath,serveNarrationAgentMedia} from "./quality-narration-4891.mjs";
export const AGENT_ID="service:studio-quality-agent";
export const AUDIENCE="studio-qa-agent";
const ISSUER="https://token.actions.githubusercontent.com";
const WORKFLOW="jtl6713/SM-Pipeline-V2/.github/workflows/studio-qa-agent.yml@refs/heads/main";
const fail=(status,message)=>Object.assign(new Error(message),{status});
function bytes(s){
 if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error("invalid encoding");
 return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
}
function decode(s){return JSON.parse(new TextDecoder().decode(bytes(s)));}
export function allowedAgentPath(method,path){
 if(correctiveAgentPath(method,path)||narrationAgentPath(method,path))return true;
 if(method==="GET")return /^(?:catalog|workload|runs|runs\/qa-[0-9a-f-]{36}(?:\/(?:gate|regressions))?)$/.test(path);
 if(method==="POST")return /^(?:runs|runs\/qa-[0-9a-f-]{36}\/(?:results|execute\/(?:QA-DIAG-001|QA-CAT-001|QA-AT-001)))$/.test(path);
 return false;
}
export async function verifyAgentToken(token,{fetchKeys=(...args)=>globalThis.fetch(...args),now=Math.floor(Date.now()/1000)}={}){
 let stage="encoding";
 try{
  if(typeof token!=="string"||token.length>12000)throw Error();
  const parts=token.split(".");if(parts.length!==3)throw Error();
  const h=decode(parts[0]),p=decode(parts[1]);
  stage="header";
  if(h.alg!=="RS256"||typeof h.kid!=="string"||h.kid.length>200||h.jku||h.jwk||h.x5u)throw Error();
  stage="identity";
  if(p.iss!==ISSUER||p.aud!==AUDIENCE||p.repository!=="jtl6713/SM-Pipeline-V2"||
     p.repository_id!=="1335054031"||p.repository_owner_id!=="25847363"||
     p.ref!=="refs/heads/main"||p.workflow_ref!==WORKFLOW||
     !["push","workflow_dispatch"].includes(p.event_name)||
     !/^\d+$/.test(p.run_id||"")||! /^[a-f0-9]{40}$/.test(p.sha||"")||
     !Number.isInteger(p.exp)||!Number.isInteger(p.iat)||!Number.isInteger(p.nbf)||
     p.exp<=now||p.nbf>now+30||p.iat>now+30||p.iat<now-600||p.exp-p.iat>600)throw Error();
  stage="key_service_network";
  // Fetch only the issuer-published HTTPS endpoint. Never accept keys from
  // the token, request, bridge, or caller-controlled URL.
  const response=await fetchKeys(ISSUER+"/.well-known/jwks",{
   // Workers before the fetch_redirect_error compatibility flag reject
   // redirect:"error" before I/O. Manual mode never follows redirects;
   // the non-2xx gate below rejects every redirect response.
   method:"GET",redirect:"manual",signal:AbortSignal.timeout(10000),
   headers:{Accept:"application/json","User-Agent":"SM-Pipeline-V2-Quality-Agent/1.0"}
  });
  if(!response.ok||response.status<200||response.status>=300){
   stage="key_service_http_"+(Number.isInteger(response.status)&&response.status>=100&&response.status<=599?response.status:"unknown");
   throw Error();
  }
  stage="key_service_payload";
  const data=await response.json();
  if(!data||!Array.isArray(data.keys))throw Error();
  stage="key_selection";
  const matches=Array.isArray(data.keys)?data.keys.filter(k=>k.kid===h.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig")):[];
  if(matches.length!==1)throw Error();
  stage="signature";
  const key=await crypto.subtle.importKey("jwk",matches[0],{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  if(!await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,bytes(parts[2]),new TextEncoder().encode(parts[0]+"."+parts[1])))throw Error();
  return {user:{record_id:AGENT_ID},qaAgent:true,githubRunId:p.run_id,githubSha:p.sha};
 }catch{throw fail(403,"Verified Quality Agent workflow required ("+stage+")");}
}
export async function handleQaAgentRoute({request,url,env,respond,fetchHistoricalDrive,readCorrectiveBytes}){
 if(env.STUDIO_QA_AGENT_DISABLED==="true")throw fail(503,"Quality Agent disabled");
 const path=url.pathname.slice("/api/internal/qa-agent/".length);
 if(!allowedAgentPath(request.method,path))throw fail(403,"Quality Agent operation denied");
 const authorization=await verifyAgentToken((request.headers.get("Authorization")||"").replace(/^Bearer /,""));
 if(narrationAgentPath(request.method,path))return serveNarrationAgentMedia({request,url,env,authorization,respond,readBytes:readCorrectiveBytes});
 if(correctiveAgentPath(request.method,path))return serveCorrectiveAgentMedia({request,url,env,authorization,respond,fetchHistoricalDrive,readCorrectiveBytes});
 const internal=new URL(url);internal.pathname="/api/admin/qa/"+path;
 // No user/admin header is read or forwarded. Only the existing QA ledger
 // handler is reachable; approval, waiver, repair and publication routes are excluded.
 return handleQaApi({request,url:internal,env,authorization,respond});
}
