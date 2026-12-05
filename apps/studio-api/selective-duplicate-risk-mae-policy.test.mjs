import test from "node:test";
import assert from "node:assert/strict";
import {CANARY_AUTHORIZATION,assessSelectiveDuplicateRisk,planSelectiveDuplicateRiskMae,verifySelectiveDuplicateRiskCommit} from "./selective-duplicate-risk-mae-policy.mjs";
import {MAE_SUGGEST_LEAD_MS} from "./mae-schedule.mjs";
const nowMs=Date.parse("2026-11-29T22:21:00Z"), id="recVSCpE6R1cJUREd",profile="recgtK8Z7eNADNtVy",parent="recCCCCCCCCCCCCCC";
function fixture(){
  const r={id:"fixture-uuid",airtable_record_id:id,output_number:7052,content_item_airtable_id:parent,
    updated_at:"2026-11-29T20:00:00Z",platform:"YouTube",platform_output_type:"YouTube Short",
    scheduled_post_date:"2026-11-25T10:30:00Z",output_status:"Approved for Publishing",review_status:"Approved",
    publish_status:"Ready to Schedule",publish_method:"Automated",render_status:"Rendered",auto_publish_enabled:true,do_not_publish:false,
    output_title:"Title",output_caption:"Caption",final_file_url:"fixture-final",publish_asset_url:"fixture-preview",
    error_messages:{Review_Decision_At:"2026-10-19T01:00:00Z",Last_Publish_Attempt_At:"2026-10-20T01:25:20Z",Publish_Started_At:"2026-10-20T01:25:20Z"}};
  const entry={row:r,record:{id,fields:{...r.error_messages}},profileId:profile};
  const evidence={authorization_issue_comment:CANARY_AUTHORIZATION.issue_comment,output_record_id:id,profile_record_id:profile,
    content_item_id:parent,row_updated_at:r.updated_at,original_approved_at:r.error_messages.Review_Decision_At,original_scheduled_at:r.scheduled_post_date,
    checked_at:"2026-11-29T22:20:00Z",
    provider:{owner_inventory_complete:true,owner_verified:true,historical_reconciliation_completed:true,known_successful:false,saved_remote_id:false,
      unresolved_remote_candidates:0,active_operations_verified_absent:true,initial_fence_observation:"not_found",original_jobstore_scanned:true,matching_original_job_count:0,historical_outcome:"inconclusive"},
    media:{final_url:r.final_file_url,publish_asset_url:r.publish_asset_url,sha256:"a".repeat(64),drive_cdn_byte_match:true,complete_decode:true,
      approved_revision_verified:true,duration_verified:true,profile_narrator_verified:true,selected_music_verified:true,original_ordered_source_manifest_verified:true,full_quality_verified:true}};
  const options={nowMs,enabled:true,scopeIds:Object.keys(CANARY_AUTHORIZATION.ids),committedIds:[],timeZone:"America/New_York",horizonDays:30,laneOccupiedMs:[],platformOccupiedMs:[],occupancyComplete:true};
  return {entry,evidence,options};
}
function check(f){return assessSelectiveDuplicateRisk(f.entry,f.evidence,f.options)}
test("historical ambiguity alone can qualify; default off and no implicit non-delivery assertion",()=>{
  const f=fixture();assert.equal(check(f).ok,true);
  assert.equal(assessSelectiveDuplicateRisk(f.entry,f.evidence,{nowMs}).reason,"canary_disabled");
  f.evidence.provider.historical_outcome="proven_not_delivered";assert.equal(check(f).ok,false);
});
test("scope is exactly five distinct fixed identities, no repeat or alternative",()=>{
  for(const mutate of [f=>f.options.scopeIds.push("recO7nabPyasvJ1bF"),f=>f.options.scopeIds[0]="recO7nabPyasvJ1bF",
    f=>f.options.scopeIds[0]=f.options.scopeIds[1],f=>f.options.committedIds=[id],f=>f.options.committedIds=f.options.scopeIds,
    f=>f.entry.row.output_number=10506,f=>f.entry.record.id="recO7nabPyasvJ1bF"]){
    const f=fixture();mutate(f);assert.equal(check(f).ok,false);
  }
});
test("missing provenance, known publication, active operations, stale evidence, changed approval or holds block",()=>{
  const cases=[
    f=>f.evidence.media.profile_narrator_verified=false,f=>f.evidence.media.selected_music_verified=false,
    f=>f.evidence.media.original_ordered_source_manifest_verified=false,f=>f.evidence.media.duration_verified=false,
    f=>f.evidence.media.full_quality_verified=false,f=>f.evidence.media.sha256="missing",
    f=>f.evidence.media.final_url="changed",f=>f.evidence.provider.known_successful=true,
    f=>f.evidence.provider.active_operations_verified_absent=false,f=>f.evidence.provider.initial_fence_observation="present",
    f=>f.evidence.provider.matching_original_job_count=1,f=>f.evidence.provider.unresolved_remote_candidates=1,
    f=>f.evidence.provider.owner_inventory_complete=false,f=>f.entry.row.error_messages.YouTube_Video_ID="remote",
    f=>f.entry.row.error_messages.Publish_Locked_By="worker",f=>f.entry.row.platform_post_url="remote",
    f=>f.entry.row.platform_publish_response={id:"remote"},f=>f.entry.row.do_not_publish=true,
    f=>f.entry.row.publish_retry_eligible=false,f=>f.entry.row.publish_hold_reason="owner hold",
    f=>f.entry.row.auto_publish_enabled=false,f=>f.entry.row.updated_at="2026-11-29T22:20:30Z",
    f=>f.entry.row.error_messages.Review_Decision_At="2026-10-20T00:00:00Z",
    f=>f.evidence.checked_at="2026-11-29T22:10:00Z",f=>f.evidence.checked_at="2026-11-29T22:22:00Z",
    f=>f.evidence.authorization_issue_comment="different",f=>f.evidence.profile_record_id="wrong"
  ];
  for(const mutate of cases){const f=fixture();mutate(f);assert.equal(check(f).ok,false);}
});
test("planned future slot preserves history and is not a commit or publication permission",()=>{
  const f=fixture(),before=JSON.stringify(f.entry);
  assert.equal(planSelectiveDuplicateRiskMae(f.entry,f.evidence,{...f.options,occupancyComplete:false}).ok,false);
  const p=planSelectiveDuplicateRiskMae(f.entry,f.evidence,f.options);
  assert.equal(p.ok,true);assert.ok(Date.parse(p.scheduled_for)>nowMs+MAE_SUGGEST_LEAD_MS);
  assert.equal(p.receipt.state,"planned");assert.equal(p.receipt.publication_authorized,false);
  assert.equal(p.receipt.original_last_attempt_at,f.entry.row.error_messages.Last_Publish_Attempt_At);
  assert.equal(JSON.stringify(f.entry),before);
  assert.equal(verifySelectiveDuplicateRiskCommit(f.entry,p,{}),false);
});
test("only independent exact committed reservation and preserved approval count as a schedule recovery",()=>{
  const f=fixture(),p=planSelectiveDuplicateRiskMae(f.entry,f.evidence,f.options),r=f.entry.row;
  const c={...p.receipt,state:"committed",reservation_id:"fixture-reservation",fencing_generation:2,committed_timestamp:"2026-11-29T22:21:01Z"};
  Object.assign(r,{scheduled_post_date:p.scheduled_for,studio_scheduled_at:p.scheduled_for,youtube_scheduled_publish_at:p.scheduled_for});
  r.error_messages.Studio_3096_Selective_Duplicate_Risk_Receipt=c;
  const reservation={platform_output_record_id:id,reservation_id:c.reservation_id,fencing_generation:2,content_item_id:parent,output_type:r.platform_output_type,scheduled_iso:p.scheduled_for,committed_timestamp:c.committed_timestamp};
  const ledger={ok:true,lane:{content_profile_id:profile,platform:"youtube"},recent_reservations:[reservation]};
  assert.equal(verifySelectiveDuplicateRiskCommit(f.entry,p,ledger),true);
  for(const bad of [{...ledger,quarantine:true},{...ledger,recent_reservations:[]},{...ledger,recent_reservations:[reservation,reservation]},
    {...ledger,recent_reservations:[{...reservation,fencing_generation:3}]}])assert.equal(verifySelectiveDuplicateRiskCommit(f.entry,p,bad),false);
  c.state="pending_commit";assert.equal(verifySelectiveDuplicateRiskCommit(f.entry,p,ledger),false);c.state="committed";
  r.error_messages.Last_Publish_Attempt_At=null;assert.equal(verifySelectiveDuplicateRiskCommit(f.entry,p,ledger),false);
});
