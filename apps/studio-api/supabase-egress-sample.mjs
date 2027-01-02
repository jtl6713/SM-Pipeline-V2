import {addEgressSummary} from "./egress-rollup-5098.mjs";
// #2670: sampled, best-effort client payload telemetry. No new DB/network
// calls, no query values, raw URLs, credentials, bodies or personal data in logs.
const ENDPOINTS=new Set(["platform_outputs","production_requests","content_items","content_profiles",
 "idea_candidates","media_assets","engagement_settings","production_request_outputs",
 "studio_media_transfer_queue","studio_media_transfer_targets","studio_users","studio_memberships",
 "organizations","brands","idea_batches","quality_agent_recovery_events","rpc"]);
// Fixed internal attribution only. Never derive a label from request data.
const AGENT_LANES=new Set(["shared_recovery_scope","ideas_agent","ideas_legacy","production_agent","production_legacy","past_due_agent","past_due_legacy","scheduling_preflight","past_due_dead_story","past_due_clock_align","past_due_guarded_create","failed_quality_census","failed_quality_due","failed_agent","factory_desk_management","management_formula","quality_home_witness","quality_empty_output","ready_idea_discovery","ready_vibe_discovery","ready_draft_discovery","canonical_admission",
 // #5098: media_assets read callers (one shared projection, f1858782).
 "media_library_ids","media_library_search","media_classify","media_intake","media_formula","media_oversized","media_music_ids","media_music_list","media_row",
 "request_by_ids","request_open_for_idea","request_with_job","request_desk","request_exact","request_row","request_autonomous_draft","request_revision_open","request_manual","request_by_formula","request_delta",
 "lean_focused_exception","lean_manual_action","lean_content_page","lean_pipeline_outputs","lean_global_search","lean_title_search","lean_content_items","lean_ops_publish","lean_profile_summary","lean_profile_dirty","predue_ig_story_auth"]);
const AGENT_LANE=Symbol("supabase-agent-egress-lane");
export function withSupabaseEgressLane(env,lane){
 if(!AGENT_LANES.has(lane))throw Error("unknown internal egress lane");
 // Keep concurrent invocations independent; never mutate the shared binding.
 return {...env,[AGENT_LANE]:lane};
}
const MAX_UTF8_SAMPLE_CHARS=1024*1024;
const FRACTION=0.01,MAX_PER_ISOLATE_MINUTE=20,MAX_RANDOM_PER_MINUTE=16;
// #5098: 32 groups overflowed ~45% of sampled bytes into one unlabeled bucket.
const MAX_SUMMARY_GROUPS=128;
// Decoded payload, NOT provider-billed bytes. Warn on per-isolate/route
// bursts independently of samples; do not block critical production traffic.
const BURST_THRESHOLDS=[16,64,256].map(mib=>mib*1024*1024);
// Count of top-level selected fields (commas outside embedded parentheses).
// A number only: never a column name or value.
function projectionFieldCount(select){
 if(typeof select!=="string"||!select)return null;
 let depth=0,count=1;
 for(const ch of select){if(ch==="(")depth++;else if(ch===")")depth=Math.max(0,depth-1);else if(ch===","&&depth===0)count++;}
 return count;
}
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
 burstLog=entry=>console.warn("SUPABASE_EGRESS_BURST_2670",JSON.stringify(entry)),
 laneLog=entry=>console.info("SUPABASE_AGENT_EGRESS_5098",JSON.stringify(entry)),
 summaryLog=entry=>{console.info("SUPABASE_WORKER_EGRESS_SUMMARY_5098",JSON.stringify(entry));addEgressSummary(entry);}}={}){
 let minute=-1,emitted=0,randomEmitted=0;
 const bursts=new Map(),lanes=new Map(),groups=new Map();
 return (env,input)=>{
  try{
   if(env?.STUDIO_SUPABASE_EGRESS_SAMPLE_ENABLED==="false")return;
   if(typeof input?.text!=="string")return;
   const slot=Math.floor(now()/60000);
   if(slot!==minute){
    // Flush only completed prior-minute response observations in this isolate.
    // A vanished isolate or failed transport is unknown, never zero usage.
    for(const [lane,counts] of lanes)try{laneLog({schema:1,runtime:"studio-worker",lane,minute_slot:minute,
      ...counts,scope:"completed_responses_one_isolate_observed_minute",provider_billed_bytes:null});}catch{}
    if(groups.size)try{summaryLog({schema:1,runtime:"studio-worker",minute_slot:minute,
      scope:"completed_responses_one_isolate_observed_minute",provider_billed_bytes:null,
      groups:Array.from(groups.values())});}catch{}
    minute=slot;emitted=0;randomEmitted=0;bursts.clear();lanes.clear();groups.clear();
   }
   const route=new URL(input.url).pathname.match(/^\/rest\/v1\/([a-zA-Z0-9_]+)(?:\/|$)/)?.[1];
   if(!route)return;
   const endpoint=ENDPOINTS.has(route)?route:"other";
   const lane=AGENT_LANES.has(env?.[AGENT_LANE])?env[AGENT_LANE]:null;
   // Include EVERY completed shared-helper REST response, not just sampled
   // or tagged calls. Fixed labels + projection hash, no filter/query values.
   const method=["GET","HEAD","POST","PATCH","PUT","DELETE"].includes(input.method)?input.method:"other";
   const params=new URL(input.url).searchParams;
   const projection=projectionFingerprint(params.get("select"));
   const fields=projectionFieldCount(params.get("select"));
   const limitText=params.get("limit");
   const limit=typeof limitText==="string"&&/^\d{1,6}$/.test(limitText)?Number(limitText):null;
   const status=Number.isInteger(input.response?.status)?Math.floor(input.response.status/100)+"xx":"unknown";
   const labels={lane:lane||"unattributed",endpoint,method,projection,status};
   let groupKey=JSON.stringify(labels);
   if(!groups.has(groupKey)&&groups.size>=MAX_SUMMARY_GROUPS-1)groupKey="overflow";
   let group=groups.get(groupKey);
   if(!group){
    group={...(groupKey==="overflow"?{lane:"overflow",endpoint:"other",method:"other",projection:"other",status:"unknown"}:labels),
     completed_responses:0,returned_array_rows:0,unknown_row_count:0,
     decoded_utf8_lower_bound:0,reported_content_length_bytes:0,unknown_content_length:0,
     large_responses:0,projection_fields:groupKey==="overflow"?null:fields,max_limit:null};
    groups.set(groupKey,group);
   }
   group.completed_responses++;
   if(Array.isArray(input.parsed))group.returned_array_rows+=input.parsed.length;
   else group.unknown_row_count++;
   // Already decoded UTF-16 units are a safe lower bound on UTF-8 bytes.
   // Do not encode/copy/clone every payload merely to measure it.
   group.decoded_utf8_lower_bound+=input.text.length;
   const length=input.response?.headers?.get("content-length");
   if(typeof length==="string"&&/^\d{1,15}$/.test(length))group.reported_content_length_bytes+=Number(length);
   else group.unknown_content_length++;
   if(input.text.length>MAX_UTF8_SAMPLE_CHARS)group.large_responses++;
   if(limit!==null&&groupKey!=="overflow"&&(group.max_limit===null||limit>group.max_limit))group.max_limit=limit;
   if(lane){
    const c=lanes.get(lane)||{completed_responses:0,returned_array_rows:0,decoded_utf8_lower_bound:0};
    c.completed_responses++;c.returned_array_rows+=Array.isArray(input.parsed)?input.parsed.length:0;
    c.decoded_utf8_lower_bound+=input.text.length;lanes.set(lane,c);
   }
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
   log({...entry,...(lane?{lane}:{}),sample_reason:large?'large':'random'});
  }catch{/* telemetry must never alter canonical result or failure behavior */}
 };
}
export const recordSupabaseEgressSample=makeSupabaseEgressSampler();
