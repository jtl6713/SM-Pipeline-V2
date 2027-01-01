import {supabaseRest,resolveSupabaseProfileId} from "./supabase-pipeline-reads.mjs";
const record=/^rec[A-Za-z0-9]{14}$/;
export const IDEA_STATUS_BATCH_MAX=25;
export function ideaLifecycleStatusIds(raw){
  const ids=typeof raw==="string"?raw.split(","):[];
  return ids.length>0&&ids.length<=IDEA_STATUS_BATCH_MAX&&new Set(ids).size===ids.length&&ids.every(id=>record.test(id))?ids:null;
}
// Caller first resolves the authorized working profile. Never enumerate
// Ideas, fetch full payloads, or infer any lifecycle transition from absence.
export async function readIdeaLifecycleStatuses(env,profileId,ids,{resolveProfile=resolveSupabaseProfileId,rest=supabaseRest,now=Date.now}={}){
  if(!record.test(profileId)||!Array.isArray(ids)||!ideaLifecycleStatusIds(ids.join(",")))throw Error("Invalid Idea lifecycle scope");
  const uuid=await resolveProfile(env,profileId);
  if(!uuid||!/^[0-9a-f-]{36}$/i.test(uuid))throw Error("Unverified Idea lifecycle profile");
  const rows=await rest(env,"idea_candidates?content_profile_id=eq."+uuid+"&airtable_record_id=in.("+ids.join(",")+")&select=airtable_record_id,status,promoted_record_id:payload->>Promoted_Content_Record_ID&limit="+ids.length);
  if(!Array.isArray(rows)||rows.length>ids.length||new Set(rows.map(r=>r?.airtable_record_id)).size!==rows.length||
      rows.some(r=>!ids.includes(r?.airtable_record_id)))throw Error("Unverified Idea lifecycle status");
  return {live:true,observed_at:new Date(now()).toISOString(),records:rows.map(r=>({id:r.airtable_record_id,status:r.status,
    promoted_content_record_id:record.test(r.promoted_record_id||"")?r.promoted_record_id:null}))};
}
