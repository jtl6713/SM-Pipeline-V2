// Light photo previews for the new Studio (#6221).
/** A light JPEG for grids and phone-size previews. Anything unexpected falls through to the normal preview. */
export async function smallPhotoPreview(id, size, get = fetch) {
  const width = { small: 240, medium: 640 }[size];
  if (!width || !id) return null;
  const response = await get(`https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=w${width}-rj`, { redirect: "follow", headers: { Accept: "image/jpeg" }, signal: AbortSignal.timeout(8000) });
  if (!response.ok || !/^image\/(?:jpeg|webp)/i.test(response.headers.get("Content-Type") || "")) { try { await response.body?.cancel(); } catch {} return null; }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength < 80) return null;
  // The address holds the photo's own ID, and an original never changes under it.
  return new Response(bytes, { headers: { "Content-Type": response.headers.get("Content-Type"), "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff", "X-Studio-Preview-Source": "drive-photo-" + size } });
}
