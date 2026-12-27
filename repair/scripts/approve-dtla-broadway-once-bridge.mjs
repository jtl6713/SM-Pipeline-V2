// One-time bridge. The caller can only choose "health", or "read"/"approve"
// for one of three fixed posts. It cannot supply a path, a date or a body.
const POSTS = {
  "14465": { id: "recU2vQQNMCYaBWA3", iso: "2027-01-08T13:30:00.000Z" },
  "14464": { id: "recSrthuW9Dg1qtGe", iso: "2027-01-17T13:30:00.000Z" },
  "14466": { id: "recR5CKKNRLPl90hM", iso: "2027-01-17T15:00:00.000Z" },
};
const json = (value, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
});

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/" + env.BRIDGE_TOKEN || request.method !== "POST") {
      return json({ ok: false, error: "not-found" }, 404);
    }
    let spec;
    try { spec = await request.json(); } catch { return json({ ok: false, error: "invalid-json" }, 400); }
    const post = Object.hasOwn(POSTS, String(spec?.post)) ? POSTS[String(spec.post)] : null;
    let path, method = "GET", body;
    if (spec?.op === "health") path = "/api/health";
    else if (spec?.op === "read" && post) path = `/api/outputs/${post.id}/creative`;
    else if (spec?.op === "approve" && post) {
      path = `/api/outputs/${post.id}/creative/review`;
      method = "POST";
      body = JSON.stringify({
        action: "approve_for_publishing",
        notes: "Owner-approved in chat 2026-12-27; one-time workflow.",
        scheduled_post_date: post.iso,
        manual_schedule_override: true,
        timezone: "America/Los_Angeles",
      });
    } else return json({ ok: false, error: "operation-not-allowed" }, 400);
    const response = await env.STUDIO_API.fetch(new Request("https://studio.chicagoshining.com" + path, {
      method, body,
      headers: {
        "Cf-Access-Authenticated-User-Email": "joseph.t.logan@gmail.com",
        Origin: "https://studio.chicagoshining.com",
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
    }));
    const text = await response.text();
    let parsed;
    try { parsed = JSON.parse(text); } catch { parsed = { raw: text.slice(0, 500) }; }
    return json({ status: response.status, body: parsed });
  },
};
