import test from "node:test";
import assert from "node:assert/strict";
import { factoryVerifiedApprovalIds, factoryReceiptOnlyCompletedGroup, factoryObservedApprovalProgress } from "./factory-approval-observed-progress.mjs";

const profiles = ["recT2rbKX3MF7cVFU", "recpNlNn6U6eq0M9r", "recgtK8Z7eNADNtVy"];
const requestId = "f704bdab-466c-41b5-994d-20d39d9a4f2c";
const items = Array.from({ length: 14 }, (_, i) => ({
  id: "rec" + String(i + 1).padStart(14, "0"),
  output_id: 11031 + i,
  profile_id: i < 3 ? profiles[0] : i < 11 ? profiles[1] : profiles[2],
  status: "pending",
}));
const group = { group: true, request_id: requestId, items };
function recordsFor(approved = new Set(items.slice(0, 9).map(item => item.id))) {
  return new Map(items.map(item => {
    const wasApproved = approved.has(item.id);
    return [item.id, {
      profileId: item.profile_id,
      row: {
        airtable_record_id: item.id, output_number: item.output_id,
        output_status: wasApproved ? "Approved for Publishing" : "Ready for Review",
        review_status: wasApproved ? "Approved" : "Pending Review",
        error_messages: wasApproved ? { SM_Factory_Supabase_Approval_Receipt: {
          request_id: requestId, output_record_id: item.id,
          output_number: item.output_id, profile_record_id: item.profile_id,
          authority: "supabase", approved_at: "2026-11-22T02:51:48.981Z",
        }} : {},
      },
    }];
  }));
}
test("14-output, three-profile batch verifies nine original-request receipts without R2 status writes", () => {
  const records = recordsFor();
  const result = factoryVerifiedApprovalIds(group, records);
  assert.equal(result.length, 9);
  assert.deepEqual(result, items.slice(0, 9).map(item => item.id));
  assert.equal(items.every(item => item.status === "pending"), true);
});
test("wrong request, output number, owner, record identity and missing approval are not successes", () => {
  for (const corruption of [
    row => { row.error_messages.SM_Factory_Supabase_Approval_Receipt.request_id = "another-request"; },
    row => { row.output_number += 1; },
    row => { row.error_messages.SM_Factory_Supabase_Approval_Receipt.profile_record_id = profiles[2]; },
    row => { row.airtable_record_id = items[4].id; },
    row => { row.review_status = "Pending Review"; },
    row => { row.error_messages.SM_Factory_Supabase_Approval_Receipt.approved_at = "invalid"; },
  ]) {
    const records = recordsFor();
    corruption(records.get(items[0].id).row);
    assert.equal(factoryVerifiedApprovalIds(group, records).length, 8);
  }
});
test("duplicate R2 identity and missing canonical rows fail closed", () => {
  assert.throws(() => factoryVerifiedApprovalIds({ ...group, items: [...items, items[0]] }, recordsFor()),
    /Invalid Factory group progress identities/);
  const missing = recordsFor();
  missing.delete(items[0].id);
  assert.throws(() => factoryVerifiedApprovalIds(group, missing), /receipt read incomplete/);
});


test("lost acknowledgement: exact six owner receipts prove completed approval without R2",()=>{
  const ids=items.slice(0,6).map(x=>x.id);
  const actor="rec12345678901234";
  const rows=items.slice(0,6).map(item=>{
    const row=recordsFor(new Set(ids)).get(item.id).row;
    return {...row,approval_receipt:{...row.error_messages.SM_Factory_Supabase_Approval_Receipt,
      actor_provenance:"authenticated_factory_submission",approval_actor_record_id:actor}};
  });
  const result=factoryReceiptOnlyCompletedGroup(requestId,ids,actor,rows);
  assert.equal(result.approved_count,6);
  assert.equal(result.pending_count,0);
  assert.equal(result.canonical_receipt_only,true);
  assert.equal(result.children.reduce((n,c)=>n+c.approved_count,0),6);
  assert.equal(factoryReceiptOnlyCompletedGroup(requestId,ids,actor,rows.slice(0,5)),null);
  assert.equal(factoryReceiptOnlyCompletedGroup(requestId,ids,"rec99999999999999",rows),null);
  assert.equal(factoryReceiptOnlyCompletedGroup(requestId,ids,actor,[...rows.slice(0,5),rows[0]]),null);
  const wrong=structuredClone(rows);wrong[0].approval_receipt.request_id="other-request";
  assert.equal(factoryReceiptOnlyCompletedGroup(requestId,ids,actor,wrong),null);
});

test("history uses a single lean original-request receipt read, never admission or media reads", async () => {
  const records = recordsFor();
  const rows = Array.from(records.values(), ({ row }) => ({
    airtable_record_id: row.airtable_record_id, output_number: row.output_number,
    output_status: row.output_status, review_status: row.review_status,
    approval_receipt: row.error_messages.SM_Factory_Supabase_Approval_Receipt,
  }));
  const calls = [];
  const result = await factoryObservedApprovalProgress({}, group, async (_env, path) => {
    calls.push(path); return rows;
  });
  assert.equal(result.status, "verified");
  assert.deepEqual(result.approved_item_ids, items.slice(0, 9).map(item => item.id));
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^platform_outputs\?airtable_record_id=in\.\(/);
  assert.match(calls[0], /approval_receipt:error_messages->SM_Factory_Supabase_Approval_Receipt/);
  assert.doesNotMatch(calls[0], /selected_assets|production_requests|content_items|content_profiles/);
  assert.equal((await factoryObservedApprovalProgress({}, group, async () => rows.slice(1))).reason, "incomplete_receipt_rows");
  assert.equal((await factoryObservedApprovalProgress({}, group, async () => { throw Error("Supabase circuit open"); })).reason, "database_circuit_open");
  const wrong = structuredClone(rows); wrong[0].approval_receipt.profile_record_id = profiles[2];
  assert.equal((await factoryObservedApprovalProgress({}, group, async () => wrong)).approved_item_ids.length, 8);
  let queried = false;
  const invalid = await factoryObservedApprovalProgress({}, { ...group, items: [...items, items[0]] }, async () => { queried = true; });
  assert.equal(invalid.reason, "invalid_batch_identity");
  assert.equal(queried, false);
});
