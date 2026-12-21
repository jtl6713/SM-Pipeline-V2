/** Staged, nonexecuting intake for #4891, using the existing exact-output lock.
 * The caller must supply the compact snapshot from its bounded canonical read
 * and a trusted provider-evidence resolver. Not mounted until Runner/SQL gates.
 * No select=*; one atomic reservation and one independent compact readback. */
const REC=/^rec[A-Za-z0-9]{14}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean=x=>typeof x==="string"?x.trim():"";
const bytes=x=>new TextEncoder().encode(x).length;
const defer=reason=>({status:"deferred",reason,publishing_authorized:false});
const same=(a,b)=>a===b;
const utcStamp=value=>{
 const m=String(value??"").match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(?:Z|\+00(?::00)?)$/);
 return m?m[1]+"T"+m[2]+"."+(m[3]||"").padEnd(6,"0")+"Z":null;
};
async function intentDigests(intent){
 const encoder=new TextEncoder();
 const out={};
 for(const k of ["caption","hashtags","narration"]){
  const hash=await crypto.subtle.digest("SHA-256",encoder.encode(intent[k]));
  out[k]=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
 }
 return out;
}
function sameDigests(a,b){
 return ["caption","hashtags","narration"].every(k=>same(a?.[k],b[k]))&&Object.keys(a||{}).length===3;
}
function matchesProvider(e,expected){
 return e?.outcome==="confirmed_no_external_post"&&e?.source==="canonical_never_dispatched"
 &&e.output_record_id===expected.airtable_record_id
 &&utcStamp(e.observed_updated_at)===utcStamp(expected.updated_at);
}
export async function stageReviewNarrationCorrection({expected,revisionId,actor,caption,hashtags,narration,ops}={}){
 const intent={caption:clean(caption),hashtags:clean(hashtags),narration:clean(narration)};
 if(!REC.test(expected?.airtable_record_id||"")||!UUID.test(expected?.content_profile_id||"")
 ||!UUID.test(expected?.content_item_id||"")||!Number.isSafeInteger(expected?.output_number)||expected.output_number<=0
 ||!utcStamp(expected.updated_at)||!UUID.test(revisionId||"")||!clean(actor)||actor.length>300
 ||Object.values(intent).some(v=>!v||bytes(v)>4000)||bytes(intent.hashtags)>500)
   throw Error("invalid isolated narration correction intent");
 for(const method of ["withOutputLock","resolveProviderOutcome","rest"])
   if(typeof ops?.[method]!=="function")throw Error("missing protected correction adapter");
 const stamp=utcStamp(expected.updated_at);
 const digests=await intentDigests(intent);
 return ops.withOutputLock(expected.airtable_record_id,async()=>{
   let provider;
   try {provider=await ops.resolveProviderOutcome(expected);}
   catch{return defer("provider_evidence_unavailable");}
   if(!matchesProvider(provider,expected))return defer("provider_outcome_unresolved");
   // No provider payload or full output row is transmitted. This exact evidence
   // is attested by the trusted resolver and independently fenced in SQL.
   const evidence={outcome:provider.outcome,source:provider.source,output_record_id:provider.output_record_id,
     observed_updated_at:stamp};
   const params={p_revision:revisionId,p_record:expected.airtable_record_id,p_number:expected.output_number,
     p_profile:expected.content_profile_id,p_content:expected.content_item_id,p_expected_updated_at:stamp,
     p_actor:actor,p_intent:intent,p_provider_evidence:evidence};
   let accepted;
   try {
    accepted=await ops.rest("rpc/studio_4891_stage_review_narration",{method:"POST",body:params});
    if(accepted?.accepted===false)return defer(String(accepted.reason||"admission_rejected"));
   }catch{/* Unknown acknowledgement: read exact receipt once, never replay. */}
   let receipt;
   try {receipt=await ops.rest("rpc/studio_4891_review_narration_receipt",{method:"POST",body:{p_revision:revisionId}});}
   catch{return defer("admission_unconfirmed");}
   if(receipt?.verified!==true||receipt.state!=="held_pending_narration"||receipt.publishing_authorized!==false
      ||receipt.revision_id!==revisionId||receipt.output_record_id!==expected.airtable_record_id
      ||receipt.output_number!==expected.output_number||receipt.profile_id!==expected.content_profile_id
      ||receipt.content_item_id!==expected.content_item_id||receipt.actor!==actor
      ||utcStamp(receipt.expected_updated_at)!==stamp||!sameDigests(receipt.intent_sha256,digests)
      ||!matchesProvider(receipt.provider_evidence,expected))
     return defer("admission_unconfirmed");
   return {status:"held_pending_narration",revision_id:revisionId,output_id:expected.airtable_record_id,
     creative_corrected:false,publishing_authorized:false,render_queued:false};
 });
}
