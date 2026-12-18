// #2670: sampled, best-effort client payload telemetry. No new DB/network
// calls, no query values, raw URLs, credentials, bodies or personal data in logs.
const ENDPOINTS=new Set(["platform_outputs","production_requests","content_items","content_profiles",
 "idea_candidates","media_assets","engagement_settings","production_request_outputs",
 "studio_media_transfer_queue","studio_media_transfer_targets","studio_users","studio_memberships",
 "organizations","brands","idea_batches","quality_agent_recovery_events","rpc"]);
const MAX_UTF8_SAMPLE_CHARS=1024*1024;
const FRACTION=0.01,MAX_PER_ISOLATE_MINUTE=20,MAX_RANDOM_PER_MINUTE=16;
// Decoded payload, NOT provider-billed bytes. Warn on per-isolate/route
// bursts independently of samples; do not block critical production traffic.
const BURST_THRESHOLDS=[16,64,256].map(mib=>mib*1024*1024);
function projectionFingerprint(select){
 if(select===null)return "implicit-all";
 let hash=2166136261;
 for(let i=0;i<Math.min(select.length,2048);i++){hash^=select.charCodeAt(i);hash=Math.imul(hash,16777619);}
 return (select.includes("*")?"wildcard:":"projected:")+(hash>>>0).toString(16).padStart(8,"0");
}
export function buildSupabaseEgressSample({url,method,response,text,parsed}){
 const u=new URL(url);
 const route=u.pathname.match(/^\/rest\/v1\/([a-zA-Z0-9_]+)(?:\/|$)/)?.[1];
 if(!route)return null;
 const endpoint=ENDPOINTS.has(route)?route:"other";
 const verb=["GET","POST","PATCH","DELETE","PUT","HEAD"].includes(method)?method:"other";
 const value=response.headers?.get("content-length");
 const headerBytes=typeof value==="string"&&/^\d{1,15}$/.test(value)?Number(value):null;
 const n=u.searchParams.get("limit");
 const limit=typeof n==="string"&&/^\d{1,6}$/.test(n)?Number(n):null;
 const chars=text.length;
 return {schema:1,runtime:"studio-worker",endpoint,method:verb,status:response.status,
  projection:projectionFingerprint(u.searchParams.get("select")),limit,
  rows:Array.isArray(parsed)?parsed.length:null,
  decoded_utf8_bytes:chars<=MAX_UTF8_SAMPLE_CHARS?new TextEncoder().encode(text).byteLength:null,
  decoded_utf16_units:chars,decoded_utf8_lower_bound:chars,reported_content_length:headerBytes,
  sample_fraction:FRACTION,per_isolate_minute_cap:MAX_PER_ISOLATE_MINUTE};
}
export function makeSupabaseEgressSampler({random=Math.random,now=Date.now,log=entry=>console.info("SUPABASE_EGRESS_SAMPLE_2670",JSON.stringify(entry)),
 burstLog=entry=>console.warn("SUPABASE_EGRESS_BURST_2670",JSON.stringify(entry))}={}){
 let minute=-1,emitted=0,randomEmitted=0;
 const bursts=new Map();
 return (env,input)=>{
  try{
   if(env?.STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED==="false")return;
   if(typeof input?.text!=="string")return;
   const slot=Math.floor(now()/60000);
   if(slot!==minute){minute=slot;emitted=0;randomEmitted=0;bursts.clear();}
   const route=new URL(input.url).pathname.match(/^\/rest\/v1\/([a-zA-Z0-9_]+)(?:\/|$)/)?.[1];
   if(!route)return;
   const endpoint=ENDPOINTS.has(route)?route:"other";
   const previous=bursts.get(endpoint)||{bytes:0,requests:0};
   const next={bytes:previous.bytes+input.text.length,requests:previous.requests+1};
   bursts.set(endpoint,next);
   const threshold=BURST_THRESHOLDS.filter(n=>previous.bytes<n&&next.bytes>=n).at(-1);
   if(threshold)try{burstLog({schema:1,runtime:"studio-worker",endpoint,minute_slot:slot,
    decoded_utf8_lower_bound:next.bytes,requests:next.requests,threshold_decoded_bytes:threshold,
    scope:"one_isolate_one_endpoint_one_minute",provider_billed_bytes:null});}catch{}
   const large=input.text.length>MAX_UTF8_SAMPLE_CHARS;
   if(!large&&random()>=FRACTION)return;
   if(emitted>=MAX_PER_ISOLATE_MINUTE||(!large&&randomEmitted>=MAX_RANDOM_PER_MINUTE))return;
   const entry=buildSupabaseEgressSample(input);
   if(!entry)return;
   emitted++;if(!large)randomEmitted++;
   log({...entry,sample_reason:large?'large':'random'});
  }catch{/* telemetry must never alter canonical result or failure behavior */}
 };
}
export const recordSupabaseEgressSample=makeSupabaseEgressSampler();
