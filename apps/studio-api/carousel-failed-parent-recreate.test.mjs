import assert from "node:assert/strict";
import test from "node:test";
import {
  carouselFailedParentRecreateCandidate,
  carouselFailedParentRecreatePatch,
  FAILED_PARENT_RECREATE_RECEIPT,
} from "./carousel-failed-parent-recreate.mjs";

const NOW = Date.parse("2026-12-19T00:53:00Z");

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
    ig_carousel_status: "Parent Ready",
    ig_carousel_child_count: 4,
    ig_carousel_children_ready_count: 4,
    error_messages: {
      IG_Carousel_Parent_Container_ID: "18139965643783117",
      IG_Carousel_Parent_Status: "ERROR",
      IG_Carousel_Parent_Response_JSON: "{\"status\":\"Error: Media upload has failed with error code 2207032\",\"status_code\":\"ERROR\"}",
      IG_Carousel_Error_Message: "AP4C media_publish failed. HTTP 400: Fatal",
    },
    ...overrides,
  };
}

test("failed parent 2207032 with finished children is eligible for one parent recreate", () => {
  assert.equal(carouselFailedParentRecreateCandidate(tip(), NOW), true);
  const patch = carouselFailedParentRecreatePatch(tip(), NOW);
  assert.equal(patch.body.ig_carousel_status, "Children Ready");
  assert.equal(patch.body.error_messages.IG_Carousel_Parent_Container_ID, undefined);
  assert.equal(patch.body.error_messages.IG_Carousel_Parent_Status, "Not Created");
  assert.equal(patch.body.error_messages[FAILED_PARENT_RECREATE_RECEIPT].failed_parent_container_id, "18139965643783117");
  assert.equal(patch.body.scheduled_post_date, undefined);
});

test("failed parent recreate refuses a second attempt, unfinished children, and a published row", () => {
  assert.equal(carouselFailedParentRecreateCandidate(tip({
    error_messages: {
      ...tip().error_messages,
      [FAILED_PARENT_RECREATE_RECEIPT]: { failed_parent_container_id: "18139965643783117" },
    },
  }), NOW), false);
  assert.equal(carouselFailedParentRecreateCandidate(tip({
    ig_carousel_children_ready_count: 3,
  }), NOW), false);
  assert.equal(carouselFailedParentRecreateCandidate(tip({
    published_at: "2026-12-19T00:50:00Z",
  }), NOW), false);
  assert.equal(carouselFailedParentRecreateCandidate(tip({
    error_messages: {
      ...tip().error_messages,
      IG_Carousel_Parent_Status: "FINISHED",
    },
  }), NOW), false);
});
