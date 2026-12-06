import test from "node:test";
import assert from "node:assert/strict";
import {
  scheduleMissAirtableSyncTargets,
  scheduleMissAirtableSyncFields,
} from "./schedule-miss-airtable-sync.mjs";

test("scheduleMissAirtableSyncTargets reads batch and single commits", () => {
  assert.deepEqual(scheduleMissAirtableSyncTargets({ status: "noop" }), []);
  assert.deepEqual(scheduleMissAirtableSyncTargets({
    status: "reservation_committed",
    output_record_id: "recABCDEFGHIJKLMN",
    scheduled_for: "2026-12-06T12:00:00.000Z",
  }), [{ id: "recABCDEFGHIJKLMN", scheduled_for: "2026-12-06T12:00:00.000Z" }]);
  assert.equal(scheduleMissAirtableSyncTargets({
    status: "reservation_committed",
    batch: [
      { output_record_id: "recABCDEFGHIJKLMN", scheduled_for: "2026-12-06T12:00:00.000Z" },
      { output_record_id: "recOPQRSTUVWXYZ12", scheduled_for: "2026-12-06T12:05:00.000Z" },
    ],
  }).length, 2);
});

test("scheduleMissAirtableSyncFields arms galleries Ready to Publish", () => {
  const gallery = scheduleMissAirtableSyncFields({
    scheduled_for: "2026-12-06T12:00:00.000Z",
    platform_output_type: "Instagram Carousel",
    publish_status: "Ready to Publish",
  });
  assert.equal(gallery.Publish_Status, "Ready to Publish");
  assert.equal(gallery.Scheduled_Post_Date, "2026-12-06T12:00:00.000Z");
  assert.equal(gallery.Studio_Publish_Dispatch_Note, "");

  const short = scheduleMissAirtableSyncFields({
    scheduled_for: "2026-12-06T12:00:00.000Z",
    platform_output_type: "YouTube Short",
    publish_status: "Ready to Schedule",
  });
  assert.equal(short.Publish_Status, "Ready to Schedule");
  assert.equal(short.YouTube_Scheduled_Publish_At, "2026-12-06T12:00:00.000Z");
});
