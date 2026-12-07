// Exact nonce recovery for Factory Producer requests. Never trust a marker
// embedded inside freeform feedback, and never acknowledge a different actor.
export function normalizeFactoryReceiptNote(note) {
  return String(note || "").trim()
    .replace(/\[\/factory-review-feedback\]/gi, "[end review feedback]")
    .replace(/\[factory-review-feedback(?=[\s\]])/gi,"[review feedback")
    .replace(/\[factory-producer-revision(?=[\s\]])/gi,"[producer revision");
}

export function factoryRevisionReplay({notes, revisionId, actor, note, latestFeedback}) {
  if (!revisionId) return {kind:"new"};
  const source = String(notes || "");
  const markers = [...source.replace(/\[factory-review-feedback [^\]]*\][\s\S]*?\[\/factory-review-feedback\]/g,"")
    .matchAll(/^\[factory-producer-revision id=(fpr-[a-f0-9]+) state=(pending|completed|needs_attention)\]$/gm)];
  if (!markers.some(marker=>marker[1]===revisionId)) return {kind:"new"};
  const safeActor=String(actor || "operator").replace(/[^a-zA-Z0-9@._-]/g,"_").slice(0,120);
  const safeNote=normalizeFactoryReceiptNote(note);
  if (markers.at(-1)?.[1]!==revisionId || latestFeedback?.scope!=="content"
      || latestFeedback?.instructions!==safeNote || latestFeedback?.author!==safeActor) return {kind:"conflict"};
  return {kind:"accepted",revisionId};
}

export function factoryRevisionActiveRender(row, read) {
  const state = String(read(row, "Render_Status") || "").trim().toLowerCase();
  const job = String(read(row, "Remotion_Job_ID") || "").trim();
  return ["rendering", "waiting in render queue", "queued"].includes(state)
    || (Boolean(job) && !["rendered", "failed", "error", "needs changes"].includes(state));
}
