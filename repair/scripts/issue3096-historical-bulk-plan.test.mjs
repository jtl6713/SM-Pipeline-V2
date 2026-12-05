import test from "node:test";
import assert from "node:assert/strict";
import {historicalBulkPlan} from "./issue3096-historical-bulk-plan.mjs";
const nowMs=Date.parse("2026-11-29T23:45:00Z");
const profile_id="recT2rbKX3MF7cVFU";
const row=(output,extra={})=>({output,record_id:"rec"+String(output).padStart(14,"0"),profile_id,platform:"YouTube",
 output_status:"Approved for Publishing",review_status:"Approved",publish_status:"Ready to Schedule",publish_method:"Automated",render_status:"Rendered",
 scheduled_post_date:"2026-11-20T12:00:00Z",updated_at:"2026-11-20T11:00:00Z",
 do_not_publish:false,auto_publish_enabled:true,publish_retry_eligible:null,cooldown:null,
 is_test:false,has_hold_reason:false,has_public_receipt:false,lock_present:false,manual_required:false,quality_hold:false,
 factory_receipt:false,legacy_approval:true,direct_media:true,final_media:true,preview_media:true,source_manifest:false,
 encoded_receipt:false,saved_remote_identity:false,response_present:false,...extra});
const manifest=rows=>({schema:"3096-historical-backlog-inventory-v1",owner_authorization_comment:7264651050,
 targets:rows.map(r=>({output:r.output,record_id:r.record_id,profile_id:r.profile_id,platform:r.platform,recovery_lane:"missing_remote_identity_requires_publisher_preflight"}))});
test("historical attempts and missing modern metadata route to original-media checks, never authorization",()=>{
 const rows=[row(1,{dispatch_count:"12",attempt_count:"5"}),row(2)];
 const p=historicalBulkPlan(manifest(rows),rows,{nowMs});
 assert.deepEqual(p.counts,{verify_original_encoded_media:2});assert.equal(p.schedule_authorized,false);
 assert.ok(p.cases.every(c=>!c.actions_enabled));assert.equal(p.output_writes+p.provider_writes,0);
});
test("hard exclusions remain across profiles and platforms",()=>{
 const changes=[{has_public_receipt:true},{has_hold_reason:true},{do_not_publish:true},{quality_hold:true},{manual_required:true},{auto_publish_enabled:false},{publish_retry_eligible:false},{lock_present:true},{saved_remote_identity:true},{response_present:true},{publish_status:"Publishing"},{cooldown:true}];
 const rows=changes.map((x,i)=>row(i+1,x));
 const p=historicalBulkPlan(manifest(rows),rows,{nowMs});
 assert.deepEqual(p.counts,{preserve_recorded_publication:1,preserve_hold_or_disable:6,reconcile_operation_or_receipt:5});
});
test("route quality and approval gaps without fabricating readiness",()=>{
 const rows=[row(1,{legacy_approval:false}),row(2,{render_status:"Native Photo Route",platform:"Facebook"}),row(3,{direct_media:false}),row(4,{render_status:"Rendering"}),row(5,{scheduled_post_date:"2026-12-01T00:00:00Z"}),row(6,{publish_status:"Unknown"})];
 const p=historicalBulkPlan(manifest(rows),rows,{nowMs});
 assert.deepEqual(p.counts,{original_approval_evidence_check:1,verify_native_gallery_package:1,verify_media_staging:1,render_state_review:1,no_longer_current_overdue:1,stage_state_review:1});
});
test("scope includes all four profiles, batches bounded, active census lane never replayed",()=>{
 const rows=Array.from({length:118},(_,i)=>row(i+1));
 rows[0].profile_id="recF7UAn0LkMZZrWZ";rows[0].platform="Facebook";
 rows[1].profile_id="recgtK8Z7eNADNtVy";rows[1].platform="Instagram";
 rows[2].profile_id="recpNlNn6U6eq0M9r";rows[2].platform="TikTok";
 const m=manifest(rows);m.targets[3].recovery_lane="inflight_requires_lock_and_receipt_preflight";
 const p=historicalBulkPlan(m,rows,{nowMs,batchSize:25});
 assert.equal(p.count,118);assert.equal(p.counts.reconcile_operation_or_receipt,1);
 assert.ok(p.batches.every(b=>b.outputs.length<=25&&!b.actions_enabled));
 assert.equal(p.batches.flatMap(b=>b.outputs).length,118);
});
test("incomplete or changed exact cohort fails closed",()=>{
 const rows=[row(1),row(2)],m=manifest(rows);
 assert.throws(()=>historicalBulkPlan(m,[rows[0]],{nowMs}));
 assert.throws(()=>historicalBulkPlan(m,[rows[0],rows[0]],{nowMs}));
 assert.throws(()=>historicalBulkPlan(m,[rows[0],{...rows[1],profile_id:"recgtK8Z7eNADNtVy"}],{nowMs}));
 assert.throws(()=>historicalBulkPlan(m,[rows[0],{...rows[1],has_public_receipt:undefined}],{nowMs}));
 assert.throws(()=>historicalBulkPlan(m,rows,{nowMs,batchSize:51}));
});
