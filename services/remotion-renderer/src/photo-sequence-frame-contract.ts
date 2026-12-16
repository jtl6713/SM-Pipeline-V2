/** Preserve the renderer's already allocated positive clip-frame counts.
 * The old one-second per-clip floor silently expanded valid short clips
 * after R4 admission, breaking both the media contract and narration timing.
 * Missing or invalid legacy values keep the previous three-second default.
 */
export function photoSequenceClipFrames(value: unknown, fps: number): number {
  const requested = typeof value === "number" || (typeof value === "string" && value.trim() !== "")
    ? Number(value) : NaN;
  if (!Number.isFinite(requested)) return fps * 3;
  if (requested <= 0) return fps;
  return Math.max(1, Math.round(requested));
}

export function photoSequenceTransitionLimit(outgoing: number, incoming: number): number {
  return Math.max(0, Math.min(outgoing - 1, incoming - 1));
}
