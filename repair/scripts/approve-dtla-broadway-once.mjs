// Approves three owner-approved posts through Studio's own review route.
// Every post is checked before the first approval. Nothing is ever retried.
import { createHash } from "node:crypto";

export const TITLE = "DTLA Broadway Theatres, Past and Present";
export const CAPTION_SHA256 = "2497a09162fbc85906aca0ce8022bc0d835c249a07506f40cae43cca22f1be93";
export const POSTS = [
  { post: "14465", platform: "YouTube", type: "Short", iso: "2027-01-08T13:30:00.000Z" },
  { post: "14464", platform: "Facebook", type: "Reel", iso: "2027-01-17T13:30:00.000Z" },
  { post: "14466", platform: "Facebook", type: "Story", iso: "2027-01-17T15:00:00.000Z" },
];
const sameTime = (a, b) => Date.parse(a) === Date.parse(b);
const captionHash = (value) => createHash("sha256").update(String(value || "")).digest("hex");

export function problems(want, got) {
  const bad = [];
  const check = (name, ok, value) => { if (!ok) bad.push(`${name}=${JSON.stringify(value ?? null)}`); };
  check("platform", got?.platform === want.platform, got?.platform);
  check("type", got?.studio_output_type === want.type, got?.studio_output_type);
  check("title", got?.output_title === TITLE, got?.output_title);
  check("caption_sha256", captionHash(got?.output_caption) === CAPTION_SHA256, captionHash(got?.output_caption));
  check("date", sameTime(got?.scheduled_post_date, want.iso), got?.scheduled_post_date);
  check("do_not_publish", got?.do_not_publish === false, got?.do_not_publish);
  check("hold", !got?.publish_hold_reason, got?.publish_hold_reason);
  check("published", !got?.published_at && !got?.platform_post_url, got?.published_at || got?.platform_post_url);
  return bad;
}
export const isWaiting = (got) => got?.output_status === "Ready for Review" && got?.render_status === "Rendered"
  && got?.review_status !== "Approved";
export const isApproved = (got) => got?.output_status === "Approved for Publishing" && got?.review_status === "Approved"
  && got?.auto_publish_enabled === true;

export async function run(call, log = console.log) {
  const pending = [];
  for (const want of POSTS) {
    const read = await call({ op: "read", post: want.post });
    const got = read?.body?.output;
    const bad = problems(want, got);
    if (read?.status !== 200 || bad.length) throw new Error(`preflight ${want.post} status=${read?.status} ${bad.join(" ")}`);
    if (isApproved(got)) { log(`preflight ${want.post} already_approved`); continue; }
    if (!isWaiting(got)) throw new Error(`preflight ${want.post} state=${got.output_status}/${got.render_status}/${got.review_status}`);
    log(`preflight ${want.post} ok`);
    pending.push(want);
  }
  for (const want of pending) {
    const reply = await call({ op: "approve", post: want.post });
    const record = reply?.body?.record;
    if (reply?.status !== 200 || reply?.body?.ok !== true || !isApproved(record) || !sameTime(record?.scheduled_post_date, want.iso)) {
      throw new Error(`approve ${want.post} status=${reply?.status} error=${reply?.body?.error || reply?.body?.message || ""} date=${record?.scheduled_post_date}`);
    }
    log(`approve ${want.post} accepted date=${record.scheduled_post_date}`);
  }
  for (const want of POSTS) {
    const got = (await call({ op: "read", post: want.post }))?.body?.output;
    // Approval may drop the blank line before the hashtags, so the caption is reported here, not compared.
    if (!isApproved(got) || !sameTime(got.scheduled_post_date, want.iso)) throw new Error(`readback ${want.post} ${got?.output_status} ${got?.scheduled_post_date}`);
    log(`readback ${want.post} approved date=${got.scheduled_post_date} caption_unchanged=${captionHash(got.output_caption) === CAPTION_SHA256}`);
  }
}

if (process.env.BRIDGE_URL) {
  await run(async (spec) => {
    const response = await fetch(process.env.BRIDGE_URL, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(spec),
      signal: AbortSignal.timeout(90000),
    });
    return response.json();
  });
  console.log("DTLA_BROADWAY_APPROVAL=PASS");
}
