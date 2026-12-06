import test from "node:test";
import assert from "node:assert/strict";
import {
  carouselAp1cImageUrlSticky,
  carouselAp1cImageUrlHealPatch,
  carouselAp1cImageUrlHealCooling,
  AP1C_IMAGE_URL_HEAL_RECEIPT,
} from "./carousel-ap1c-image-url-heal.mjs";
import { deskHealOutputFilter } from "./supabase-pipeline-reads.mjs";

const sticky = {
  airtable_record_id: "recPqnG5yxu0TD3E4",
  output_number: 10010,
  platform: "Instagram",
  platform_output_type: "Instagram Carousel",
  ig_carousel_status: "Assets Ready",
  test_run_id: null,
  published_at: null,
  platform_post_url: null,
  error_messages: {
    IG_Carousel_Error_Message:
      "AP1C child creation failed for slide 1. HTTP 400: (#100) The parameter image_url is required",
    IG_Carousel_Error_Stage: "AP1C Child Creation",
  },
};

test("carouselAp1cImageUrlSticky matches Graph image_url Assets Ready tips", () => {
  assert.equal(carouselAp1cImageUrlSticky(sticky), true);
  assert.equal(carouselAp1cImageUrlSticky({
    ...sticky,
    error_messages: { IG_Carousel_Error_Message: "rate limit" },
  }), false);
  assert.equal(carouselAp1cImageUrlSticky({
    ...sticky,
    ig_carousel_status: "Children Processing",
  }), false);
});

test("carouselAp1cImageUrlHealPatch clears sticky error and stamps receipt", () => {
  const patch = carouselAp1cImageUrlHealPatch(sticky, Date.parse("2026-12-06T08:00:00Z"));
  assert.ok(patch);
  assert.equal(patch.body.ig_carousel_status, "Assets Ready");
  assert.equal(patch.body.error_messages.IG_Carousel_Error_Message, "");
  assert.equal(patch.body.error_messages.IG_Carousel_Error_Stage, "");
  assert.equal(patch.body.error_messages[AP1C_IMAGE_URL_HEAL_RECEIPT].output_number, 10010);
});

test("carouselAp1cImageUrlHealPatch skips tips still in heal cooldown", () => {
  const cooling = {
    ...sticky,
    error_messages: {
      ...sticky.error_messages,
      [AP1C_IMAGE_URL_HEAL_RECEIPT]: { at: "2026-12-06T07:30:00.000Z" },
    },
  };
  assert.equal(carouselAp1cImageUrlHealCooling(cooling, Date.parse("2026-12-06T08:00:00Z")), true);
  assert.equal(carouselAp1cImageUrlHealPatch(cooling, Date.parse("2026-12-06T08:00:00Z")), null);
});

test("instagram_ap1c_ready desk excludes sticky image_url errors", () => {
  const filter = deskHealOutputFilter("instagram_ap1c_ready");
  assert.match(filter, /ig_carousel_status=eq\.Assets%20Ready/);
  assert.match(filter, /image_url%20is%20required/);
  // PostgREST or=() requires column.not.ilike — not.column.ilike → PGRST100.
  assert.match(filter, /error_messages->>IG_Carousel_Error_Message\.not\.ilike/);
  assert.doesNotMatch(filter, /not\.error_messages->>IG_Carousel_Error_Message\.ilike/);
});
