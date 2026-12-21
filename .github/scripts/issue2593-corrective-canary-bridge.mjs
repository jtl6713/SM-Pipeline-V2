// Protected one-time corrective canary. No caller-supplied actor, output,
// revision, body, mix, URL or arbitrary Studio route. The only mutation is
// the existing authorized corrective acceptance RPC via the normal API.
const targets=Object.freeze([
 {id:"recXlCf1u9NOY5TRK",number:11032,job:"job-20261122034621-5ec6d85a",revision:"95e073e5-08bc-4c4a-a46c-110320002593",music:"a2be35f1-7d9e-4a21-a71e-0ac2c1252f45",restore:8},
 {id:"rec41qXdPgUTOF3p9",number:11035,job:"job-20261122042645-03be763f",revision:"95e073e5-08bc-4c4a-a46c-110350002593",music:"979d3a4d-6b3c-4bf1-a2a1-b8ebf069eab9",restore:0},
 {id:"rec85K1JEs728lA8s",number:11036,job:"job-20261122042808-14781746",revision:"95e073e5-08bc-4c4a-a46c-110360002593",music:"979d3a4d-6b3c-4bf1-a2a1-b8ebf069eab9",restore:0},
]);
const canary=targets[1], headers={"Cache-Control":"private,no-store","X-Content-Type-Options":"nosniff"};
const reply=(body,status=200)=>Response.json(body,{status,headers});
const fail=(phase,status=409)=>Object.assign(Error(phase),{status});
async function call(env,path,body=null){
 const h={"Cf-Access-Authenticated-User-Email":env.QA_ACTOR,"Origin":"https://studio.chicagoshining.com","Accept":"application/json","Cache-Control":"no-cache"};
 if(body)h["Content-Type"]="application/json";
 let response;
 try{response=await env.STUDIO_API.fetch(new Request("https://studio.chicagoshining.com"+path,{method:body?"POST":"GET",headers:h,body:body?JSON.stringify(body):undefined,redirect:"manual"}));}
 catch{throw fail("studio_transport_unconfirmed",502);}
 if(response.status!==200){
  // Preserve the PostgREST SQLSTATE only. Never expose SQL details, raw
  // messages, request payload, private asset references or credentials.
  const d=await response.json().catch(()=>null);
  const error=typeof d?.error==="string"?d.error:"";
  const match=/^Supabase POST https:\/\/[^/]+\/rest\/v1\/rpc\/studio_2593_accept_corrective_remix failed [45][0-9]{2}:.*?"code"\s*:\s*"([A-Z0-9]{5,8})"/s.exec(error);
  const categories=[["corrective admission readback failed","admission_readback"],["corrective output requires independent creative QA","corrective_output_guard"],["scoped mix","scoped_mix_guard"],["invalid input syntax","invalid_input"],["operator does not exist","operator_type"],["column reference","column_ambiguity"],["violates","constraint"],["does not exist","missing_schema"]];
  const category=match?categories.find(([x])=>error.toLowerCase().includes(x))?.[1]||"unclassified":null;
  throw fail("studio_http_"+response.status+(match?"_sqlstate_"+match[1]+"_"+category:""),502);
 }
 const result=await response.json().catch(()=>null);
 if(result?.ok!==true)throw fail("studio_response_unverified");
 return result;
}
const path=t=>"/api/outputs/"+t.id+"/creative/review";
async function receipt(env,t){
 const d=await call(env,path(t),{action:"check_audio_mix_single",revision_id:t.revision});
 if(!d.receipt)return null;
 const x=d.receipt;
 if(x.revision_id!==t.revision||x.output_record_id!==t.id||!["accepted","claimed","attached","completed","needs_attention"].includes(x.state))throw fail("receipt_identity_conflict");
 return {output:t.number,revision_id:t.revision,state:x.state,publication_authorized:false};
}
async function verifyCard(env,t){
 const d=await call(env,"/api/factory/desk");
 if(d.read_source!=="supabase")throw fail("factory_authority_unverified");
 const rows=Object.entries(d.lanes||{}).flatMap(([lane,rs])=>Array.isArray(rs)?rs.map(c=>({lane,c})):[]);
 const found=rows.filter(({c})=>c.id===t.id&&Number(c.output_id)===t.number);
 const c=found[0]?.c;
 if(found.length!==1||found[0].lane!=="manual"||c.creative_qa_hold!==true||c.can_preview!==true||c.can_approve!==false||c.can_retry!==false||c.can_publish!==false||c.review_package_ready!==false||
   (t.number!==11032&&(c.do_not_publish!==true||c.output_status!=="Approved for Publishing"))||
   (t.number===11032&&(c.output_status!=="Changes Requested"||c.auto_publish_enabled!==false)))throw fail("factory_card_not_safe");
}
async function plan(env,t){
 const d=await call(env,path(t),{action:"corrective_remix_options"});
 if(d.eligible!==true||d.output_record_id!==t.id||d.expected_job_id!==t.job||typeof d.expected_updated_at!=="string"||d.narration_available!==true)throw fail("exact_eligible_narration_unverified");
 const music=d.music?.find(x=>x.id===t.music&&x.rights==="Licensed"&&x.duration_seconds>=30);
 if(!music)throw fail("licensed_full_duration_music_unverified");
 const restore=t.restore?Array.from({length:t.restore},(_,i)=>"studio-source-"+(i+1)):[];
 if(restore.some(id=>!d.clips?.some(x=>x.id===id)))throw fail("owned_master_lineage_unverified");
 const body={action:"plan_corrective_remix_single",revision_id:t.revision,expected_job_id:t.job,expected_updated_at:d.expected_updated_at,
   reason:t.restore?"#2593 restore owned original source images to remove duplicate watermark; restore normalized narration and licensed background music":"#2593 correct verified silent video with normalized narration and licensed background music; retain exact selected source order",
   voiceover:true,background_music:true,music_asset_id:t.music,restore_original_clip_ids:restore,
   mix:{music:.3,ducked:.08,voice:1,ducking:true,fade:6}};
 const p=await call(env,path(t),body);
 if(p.output_record_id!==t.id||p.revision_id!==t.revision||p.expected_job_id!==t.job||p.fresh_human_review_required!==true||p.publication_authorized!==false||
   p.required_audio?.music!==true||p.required_audio?.voiceover!==true||JSON.stringify(p.source_corrections)!==JSON.stringify(restore)||
   p.release_enabled!==(t===canary)||d.release_enabled!==(t===canary))throw fail("plan_or_release_gate_unverified");
 return body;
}
export async function handle(request,env,now=Date.now()){
 if(!/^[a-f0-9]{64}$/.test(env.QA_TOKEN||"")||!Number.isFinite(Number(env.QA_EXPIRES))||now>=Number(env.QA_EXPIRES)||!env.QA_ACTOR||
  request.headers.get("Authorization")!=="Bearer "+env.QA_TOKEN)return reply({ok:false,reason:"protected_bridge_denied"},403);
 const u=new URL(request.url);
 if(u.search||u.hash||!((request.method==="GET"&&u.pathname==="/preflight")||(request.method==="POST"&&u.pathname==="/accept")))return reply({ok:false,reason:"exact_canary_route_required"},405);
 // Workers can expose a non-null stream for an HTTP POST with zero bytes.
 // Reject all supplied payloads, not the existence of an empty stream.
 const length=request.headers.get("Content-Length");
 if(length!==null&&length!=="0")return reply({ok:false,reason:"unexpected_canary_payload"},405);
 if(request.body){
   const reader=request.body.getReader();let empty=false;
   try{for(let i=0;i<3;i++){const {done,value}=await reader.read();if(done){empty=true;break;}if(value?.byteLength)break;}
   }finally{if(!empty)await reader.cancel();reader.releaseLock();}
   if(!empty)return reply({ok:false,reason:"unexpected_canary_payload"},405);
 }
 try{
  if(u.pathname==="/preflight"){
   const results=[];
   for(const t of targets){
    try{const old=await receipt(env,t);if(old){results.push({...old,existing:true});continue;}
     await verifyCard(env,t);await plan(env,t);results.push({output:t.number,plan_verified:true,release_enabled:t===canary,publication_authorized:false});}
    catch(e){results.push({output:t.number,plan_verified:false,reason:e.message});}
   }
   return reply({ok:results.some(x=>x.output===canary.number&&(x.plan_verified||x.existing)),results});
  }
  const old=await receipt(env,canary);
  if(old)return reply({ok:true,existing:true,...old});
  await verifyCard(env,canary);
  const body=await plan(env,canary);
  const x=await call(env,path(canary),{...body,action:"apply_corrective_remix_single"});
  if(x.accepted!==true||x.revision_id!==canary.revision||x.output_record_id!==canary.id)throw fail("acceptance_unconfirmed");
  const saved=await receipt(env,canary);
  if(!saved)throw fail("durable_receipt_unconfirmed");
  return reply({ok:true,existing:false,...saved});
 }catch(e){return reply({ok:false,reason:e.message||"canary_unconfirmed"},e.status||409);}
}
export default {fetch(request,env){return handle(request,env);}};
