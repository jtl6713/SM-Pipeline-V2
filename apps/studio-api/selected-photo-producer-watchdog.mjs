// Existing Worker watchdog owns technical notification, not producer retries.
// Runner charges an admitted retry and records its cooldown in production_job.
import {selectedVoPreparationEqual as equal} from "./selected-voiceover-pending.mjs";

const iso = n => new Date(n).toISOString();
const fail = message => Object.assign(new Error(message),{status:409});
const object = value => value && typeof value==="object" && !Array.isArray(value);

export function selectedPhotoProducerVersioned(record,job) {
  return Boolean(job?.selected_photo_identity ||
    String(record?.fields?.Production_Notes||"").split(/\r?\n/).some(line=>line.trim().startsWith("[selected-vo-revision.1]")));
}

export async function commitSelectedPhotoProducerCheckpoint(env,rest,record,previous,next) {
  if (!selectedPhotoProducerVersioned(record,previous) || !previous?.selected_photo_identity)
    throw fail("Selected-photo checkpoint identity missing");
  const rows=await rest(env,"production_requests?airtable_record_id=eq."+encodeURIComponent(record.id)
    +"&select=id,airtable_record_id,idea_candidate_id,production_notes,production_job&limit=2");
  const row=rows?.[0];
  if (!Array.isArray(rows)||rows.length!==1||row.airtable_record_id!==record.id||!row.idea_candidate_id
    ||row.production_notes!==record.fields.Production_Notes||!equal(row.production_job,previous))
    throw fail("Selected-photo producer checkpoint changed");
  const ideas=await rest(env,"idea_candidates?id=eq."+encodeURIComponent(row.idea_candidate_id)
    +"&select=id,content_profile_id,payload&limit=2");
  const idea=ideas?.[0], receipt=idea?.payload?.Studio_Selected_VO_Receipt;
  if (!Array.isArray(ideas)||ideas.length!==1||idea.id!==row.idea_candidate_id||!idea.content_profile_id||!object(receipt))
    throw fail("Selected-photo canonical Idea receipt missing");
  const saved=await rest(env,"rpc/studio_4090_selected_photo_job_cas",{
    method:"POST",headers:{Prefer:"return=representation"},body:{
      p_request_id:row.id,p_expected_notes:row.production_notes,p_expected_job:previous,
      p_expected_idea_id:idea.id,p_expected_profile_id:idea.content_profile_id,p_expected_receipt:receipt,p_next_job:next,
    },
  });
  if (!Array.isArray(saved)||saved.length!==1||saved[0].request_id!==row.id||
      !equal(saved[0].production_job,next)||!saved[0].updated_at)
    throw fail("Selected-photo producer atomic checkpoint unverified");
  return next;
}

export async function selectedPhotoWatchdog({job,nowMs=Date.now(),commit,pulse,alert}) {
  const heal=object(job.heal)?job.heal:{};
  const escalation=heal.selected_photo_escalation;
  if (object(escalation)) {
    const expectedId=job.job_id+":"+job.selected_photo_identity?.selection_revision;
    if (escalation.schema!=="studio.selected-photo-escalation.1" || escalation.id!==expectedId)
      return {skipped:"selected_photo_escalation_unverified"};
    const finalize=async (old,status)=>{
      const next={...old,step:"escalated",updated_at:iso(nowMs),
        detail:"Technical recovery exhausted — Quality Agent investigation",heal:{
          ...old.heal,escalated_at:iso(nowMs),
          ...(status==="acknowledged"?{notified_at:iso(nowMs)}:{}),
          selected_photo_escalation:{...old.heal.selected_photo_escalation,status,completed_at:iso(nowMs)},
        }};
      await commit(old,next);
      return {escalated:true,notification:status,escalation_id:escalation.id};
    };
    if (escalation.status==="claimed") {
      const claimedAt=Date.parse(escalation.claimed_at||"");
      if (!Number.isFinite(claimedAt)) return {skipped:"selected_photo_escalation_unverified"};
      if (nowMs-claimedAt<10*60000) return {skipped:"selected_photo_escalation_in_flight"};
      // An ambiguous notification is not permission to send another email.
      return finalize(job,"delivery_unverified");
    }
    if (escalation.status!=="pending") return {skipped:"selected_photo_escalation_unverified"};
    const claimed={...job,updated_at:iso(nowMs),heal:{...heal,selected_photo_escalation:{
      ...escalation,status:"claimed",claimed_at:iso(nowMs),
    }}};
    await commit(job,claimed);
    let acknowledged=false;
    try {
      const outcome=await alert(claimed);
      acknowledged=outcome?.response?.ok===true&&outcome?.payload?.ok===true;
    } catch (_) {
      // The existing Quality Agent terminal-failure scan retains this incident.
      // Do not claim delivery or retry an ambiguous external notification.
    }
    return finalize(claimed,acknowledged?"acknowledged":"delivery_unverified");
  }
  if (heal.recovery_class==="review_required") return {skipped:"selected_photo_review_required"};
  if (heal.next_resume_at) {
    const due=Date.parse(heal.next_resume_at);
    if (!Number.isFinite(due)) return {skipped:"selected_photo_retry_receipt_unverified"};
    if (due>nowMs) return {skipped:"selected_photo_retry_cooldown",next_resume_at:heal.next_resume_at};
  }
  const payload=await pulse();
  const result=payload?.payload||payload||{};
  // No job checkpoint or retry-counter update until Runner admits the work.
  return {resumed:result.accepted===true,deferred:result.deferred_due_to_database_circuit===true,
    ...(result.accepted===true?{}:{skipped:result.reason||result.skipped||"runner_acceptance_unverified"})};
}
