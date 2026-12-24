import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  carouselFailedParentChildRecreateCandidate,
  carouselFailedParentChildRecreatePatch,
  carouselFailedParentChildSlidePatch,
  exactOutputSlides,
  studioHealIgCarouselFailedParentChildRecreate,
  FAILED_PARENT_CHILD_RECREATE_RECEIPT,
} from "./carousel-failed-parent-child-recreate.mjs";
import { FAILED_PARENT_RECREATE_RECEIPT } from "./carousel-failed-parent-recreate.mjs";
import { leanReceiptExpectedTyped } from "./supabase-pipeline-reads.mjs";

const NOW = Date.parse("2026-12-19T01:10:00Z");

function tip(overrides = {}) {
  return {
    airtable_record_id: "recdQrSqwpeSKnlFa",
    output_number: 10123,
    platform: "Instagram",
    platform_output_type: "Instagram Carousel",
    review_status: "Approved",
    output_status: "Approved for Publishing",
    do_not_publish: false,
    auto_publish_enabled: true,
    test_run_id: null,
    published_at: null,
    platform_post_url: null,
    scheduled_post_date: "2026-12-19T00:45:14.005Z",
    publish_status: "Ready to Publish",
    publish_hold_reason: null,
    publish_retry_eligible: false,
    ig_carousel_status: "Retry Pending",
    ig_carousel_child_count: 4,
    ig_carousel_children_ready_count: 4,
    error_messages: {
      "Carousel Slides": [
        "recIsPqI8ZbL8Rw4Y",
        "recgfDT2yzPw3SGkp",
        "rec7I1702hDOEnfHq",
        "recj4l0Qy6Lrl4saB",
      ],
      IG_Carousel_Parent_Container_ID: "18139969357783117",
      IG_Carousel_Parent_Status: "ERROR",
      IG_Carousel_Parent_Response_JSON: "{\"status\":\"Error: Media upload has failed with error code 2207032\",\"status_code\":\"ERROR\"}",
      IG_Carousel_Error_Message: "AP3P parent container terminal state or poll timeout. Status: ERROR",
      [FAILED_PARENT_RECREATE_RECEIPT]: {
        failed_parent_container_id: "18139965643783117",
        child_count: 4,
      },
    },
    ...overrides,
  };
}

test("a replacement parent that fails 2207032 is eligible for one fresh child recreate", () => {
  assert.equal(carouselFailedParentChildRecreateCandidate(tip(), NOW), true);
  const patch = carouselFailedParentChildRecreatePatch(tip(), ["18139965472783117"], NOW);
  assert.equal(patch.body.ig_carousel_status, "Assets Ready");
  assert.equal(patch.body.error_messages.IG_Carousel_Parent_Container_ID, undefined);
  assert.equal(patch.body.error_messages[FAILED_PARENT_CHILD_RECREATE_RECEIPT].failed_parent_container_id, "18139969357783117");
  assert.equal(patch.body.scheduled_post_date, undefined);
});

test("child recreate refuses the original parent, a second attempt, and a missing parent-recreate receipt", () => {
  assert.equal(carouselFailedParentChildRecreateCandidate(tip({
    error_messages: {
      ...tip().error_messages,
      IG_Carousel_Parent_Container_ID: "18139965643783117",
    },
  }), NOW), false);
  assert.equal(carouselFailedParentChildRecreateCandidate(tip({
    error_messages: {
      ...tip().error_messages,
      [FAILED_PARENT_CHILD_RECREATE_RECEIPT]: { failed_parent_container_id: "18139969357783117" },
    },
  }), NOW), false);
  const withoutPrior = { ...tip().error_messages };
  delete withoutPrior[FAILED_PARENT_RECREATE_RECEIPT];
  assert.equal(carouselFailedParentChildRecreateCandidate(tip({ error_messages: withoutPrior }), NOW), false);
});

test("child slide clear requires a staged public image and drops the finished child identity", () => {
  const patch = carouselFailedParentChildSlidePatch({
    airtable_record_id: "recIsPqI8ZbL8Rw4Y",
    ig_child_container_id: "18139965472783117",
    updated_at: "2026-12-19T00:46:47.979Z",
    fields: {
      IG_Public_Asset_URL: "https://media.chicagoshining.com/studio/previews/lettered/recdQrSqwpeSKnlFa/0.jpg",
      IG_Public_Asset_Status: "Ready",
      IG_Child_Container_ID: "18139965472783117",
      IG_Child_Container_Status: "FINISHED",
    },
  });
  assert.equal(patch.fields.IG_Child_Container_ID, "");
  assert.equal(patch.fields.IG_Child_Container_Status, "");
  assert.equal(patch.fields.IG_Public_Asset_Status, "Ready");
  assert.equal(carouselFailedParentChildSlidePatch({
    airtable_record_id: "recIsPqI8ZbL8Rw4Y",
    fields: { IG_Public_Asset_Status: "Ready" },
  }), null);
});

test("child recreate scan includes the lean receipt fence columns", () => {
  const source = readFileSync(new URL("./carousel-failed-parent-child-recreate.mjs", import.meta.url), "utf8");
  assert.match(source, /"publish_retry_eligible"/);
  assert.match(source, /"ig_carousel_children_ready_count"/);
  const row = tip();
  const patch = carouselFailedParentChildRecreatePatch(row, [], NOW);
  const expected = leanReceiptExpectedTyped(
    "platform_outputs?airtable_record_id=eq.recdQrSqwpeSKnlFa&published_at=is.null",
    row,
    { ...patch.body, error_messages: undefined },
  );
  assert.equal(expected.publish_retry_eligible, false);
});

test("without a projected slide list the complete exact slide set is proven before any write", async () => {
  const { "Carousel Slides": _, ...bag } = tip().error_messages;
  const row = tip({ error_messages: bag });
  assert.equal(carouselFailedParentChildRecreateCandidate(row, NOW), true);
  const slide = (n, patch = {}) => ({
    airtable_record_id: "recSlide" + String(n).padStart(9, "0"), current_order: n, updated_at: "2026-12-19T00:00:00Z",
    ig_child_container_id: "1813996547278311" + n,
    fields: { "Platform Output": [row.airtable_record_id], PO_Output_ID: [row.output_number], IG_Public_Asset_Status: "Ready",
      IG_Public_Asset_URL: "https://media.chicagoshining.com/a/" + n + ".jpg", IG_Child_Container_Status: "FINISHED" },
    ...patch,
  });
  const full = [1, 2, 3, 4].map((n) => slide(n));
  assert.equal(exactOutputSlides(row, full).length, 4);
  const wrongOwner = full.with(2, slide(3, { fields: { ...full[2].fields, "Platform Output": ["recOther000000000"] } }));
  for (const slides of [full.slice(0, 3), full.with(3, slide(3)), full.toReversed(), wrongOwner]) {
    assert.equal(exactOutputSlides(row, slides), null);
    const calls = [];
    const env = { STUDIO_WRITE_SOURCE: "supabase", SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-key" };
    const result = await studioHealIgCarouselFailedParentChildRecreate(env, {
      nowMs: NOW,
      rest: async (path, init) => { calls.push([init?.method || "GET", path]); return path.startsWith("platform_outputs") ? [row] : slides; },
    });
    assert.deepEqual(result, { healed: [] });
    assert.ok(calls.every(([method]) => method === "GET"), "no write on an unproven set");
    assert.match(calls[0][1], /Child_Recreate_v1=is\.null/);
  }
});
