// Event-driven exact admission, using the same native owners, queue, Runner
// and canonical admission fences as the scheduled dispatcher. No inventory scan.
import {withIdeaAdmissionEventSink} from "./idea-admission-event-hook.mjs";
import {armingEventFromIdea,armingEventFromClock,freshArmingEvent,recordIdeaArmingEvent} from "./idea-admission-event-evidence.mjs";
import {ideaHandoffClock,validHandoffClock} from "./idea-production-handoff-sla.mjs";
import {automaticSelectedIdeaAdmission,automaticSelectedDraftCandidate,nativeSelectionIdentity} from "./idea-auto-selected-admission.mjs";
import {automaticNarratedCandidate,reconcileAutomaticNarratedIdeas} from "./automatic-narrated-idea-readiness.mjs";
import {runSelectedVoPending} from "./selected-voiceover-pending.mjs";
import {readyProductionEnqueue} from "./ready-production-queue.mjs";
import {resolveAuthorization,resolveStudioCronAuthorization,resolveAuthorizedContentProfiles,ideaLibraryRejectReason,requirePermission} from "./worker-functions-01.mjs";
import {createIdeaTimedScriptRoute} from "./worker-functions-02.mjs";
import {studioReadyProductionCronResume} from "./worker-functions-04.mjs";
import {supabaseRest,airtableShapedIdeaFromSupabase,readSupabaseExactMediaFamily,studioWriteSource,studioPhase6WriteSource,studioSupabaseConfigured,supabaseCircuitOpen} from "./supabase-pipeline-reads.mjs";
import {windowsOutageState,windowsOutageProductionPaused} from "./windows-outage-control.mjs";
import {withSupabaseEgressLane} from "./supabase-egress-sample.mjs";
const healthy=env=>env?.STUDIO_MEDIA&&env.STUDIO_PRODUCTION_MODE_ROUTING==="true"&&
  studioWriteSource(env)==="supabase"&&studioPhase6WriteSource(env)==="supabase"&&studioSupabaseConfigured(env)&&
  !supabaseCircuitOpen()&&!windowsOutageState().active&&!windowsOutageProductionPaused();
const permitted=a=>a?.authorized&&a.permissions?.ideas_promote&&a.permissions?.production_configure;
export function attachIdeaAdmissionEvents(env,ctx){
 if(typeof ctx?.waitUntil!=="function")return env;
 const pendingKeys=new Set();
 let scoped;
 const sink=(type,idea)=>{
  const p=idea?.fields?.Studio_Selected_VO_Pending;
  const raw=["arming","observed"].includes(type)?armingEventFromIdea(idea):armingEventFromClock(ideaHandoffClock(idea));
  const k=type==="pending"?p?.id:raw?.selection_revision;
  if(!k||pendingKeys.has(type+":"+k))return;
  pendingKeys.add(type+":"+k);
  ctx.waitUntil(dispatchIdeaAdmissionEvent(scoped,ctx,type,idea).catch(()=>console.warn("IDEA_EVENT_WAKE deferred",idea?.id)));
 };
 scoped=withIdeaAdmissionEventSink(env,sink);
 return scoped;
}
export async function dispatchIdeaAdmissionEvent(env,ctx,type,idea){
 if(!env?.STUDIO_MEDIA)return;
 env=withSupabaseEgressLane(env,"ideas_agent");
 if(type==="pending"){
  if(!healthy(env))return;
  const p=idea?.fields?.Studio_Selected_VO_Pending;
  if(p?.status!=="queued"||p.idea_id!==idea.id||!Array.isArray(idea.fields.Content_Profile)||idea.fields.Content_Profile.length!==1||p.profile_id!==idea.fields.Content_Profile[0])return;
  const outcome=await runSelectedVoPending(env,{
    rest:supabaseRest,shape:airtableShapedIdeaFromSupabase,exactIntent:{idea_id:p.idea_id,profile_id:p.profile_id,id:p.id},
    authorize:email=>resolveAuthorization({headers:{get:name=>String(name).toLowerCase()==="cf-access-authenticated-user-email"?email:""}},env),
    execute:async(intent,authorization)=>{
      if(!healthy(env))throw Error("idea_event_health_changed");
      requirePermission(authorization,"ideas_promote");requirePermission(authorization,"production_configure");
      const url=new URL("https://studio.internal/api/ideas/"+encodeURIComponent(intent.idea_id)+"/timed-script");
      const request=new Request(url,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({create_voiceover_timeline:true,automatic_selected_media:true,library_asset_ids:intent.selected_ids})});
      let releaseConfirmed=false;
      const response=await createIdeaTimedScriptRoute(request,env,url,authorization,ctx,intent.id,v=>{releaseConfirmed=v===true;});
      return {response,releaseConfirmed};
    },
    onAccepted:async(identity,authorization)=>{
      if(healthy(env))return studioReadyProductionCronResume(env,ctx,{queueOnly:true,maxConcurrency:1,authorization,exactAcceptedWake:identity});
    }
  });
  console.info("IDEA_EVENT_PENDING",JSON.stringify({idea_id:idea.id,status:outcome?.status}));
  return outcome;
 }
 const clock=ideaHandoffClock(idea);
 const event=["arming","observed"].includes(type)?armingEventFromIdea(idea):armingEventFromClock(clock);
 if(!event)return;
 // Record real original arming even when the downstream handoff is delayed.
 const first=await recordIdeaArmingEvent(env.STUDIO_MEDIA,event);
 // Selected VO acceptance already wakes only after its intake lease releases.
 if(type==="accepted"||type==="observed"||!first||!freshArmingEvent(event)||!healthy(env))return;
 const authorization=await resolveStudioCronAuthorization(env);
 if(!permitted(authorization)||!healthy(env))return;
 if(type==="arming"&&automaticNarratedCandidate(idea.fields)){
  const authorizedProfiles=await resolveAuthorizedContentProfiles(env,authorization);
  return reconcileAutomaticNarratedIdeas(env,{authorization,authorizedProfiles,rejectReason:ideaLibraryRejectReason,
    healthy:()=>healthy(env),exactIdeaIds:[event.idea_id],exactArming:event,limit:1,readAssetFamily:readSupabaseExactMediaFamily});
 }
 if(type==="arming"){
  const native=automaticSelectedIdeaAdmission(idea.fields)||automaticSelectedDraftCandidate(idea.fields);
  if(!native&&!validHandoffClock(clock))return;
  const profiles=await resolveAuthorizedContentProfiles(env,authorization);
  if(!profiles.some(p=>p.id===event.profile_id)||!healthy(env))return;
  await readyProductionEnqueue(env.STUDIO_MEDIA,{ideaId:event.idea_id,profileId:event.profile_id,
    handoffClock:clock,nativeSelectionIdentity:nativeSelectionIdentity(native),canonicalIdeaDiscovery:!!native,
    createdAt:idea.fields.Create_Date||idea.createdTime||null});
 }else if(type!=="ready"||!validHandoffClock(clock))return;
 const result=await studioReadyProductionCronResume(env,ctx,{queueOnly:true,maxConcurrency:1,authorization,exactArmedWake:event});
 console.info("IDEA_EVENT_READY",JSON.stringify({idea_id:idea.id,status:result?.status,claimed:result?.claimed}));
 return result;
}
