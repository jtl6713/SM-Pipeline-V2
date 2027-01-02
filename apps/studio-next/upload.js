// Sends the owner's own video to the piece that is waiting for it (#6221).
// Large files go in parts. Nothing is kept on the device: after an interruption the
// server still holds the started upload, and choosing the same video again finishes it.
const LIMIT = 1.5 * 1024 ** 3, KINDS = /\.(mp4|mov|m4v|webm)$/i;
export const safeName = name => String(name || "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-120);
/** Why this file can't be used, in words. Null when it can. */
export function refusal(file) {
  if (!file?.size || !KINDS.test(file.name || "")) return "Choose a video file, such as one from your camera";
  return file.size > LIMIT ? "This video is over 1.5 GB. Choose a shorter one" : null;
}
const wait = ms => new Promise(done => setTimeout(done, ms));

/** Sends the whole video. `call` talks to the server; `put` sends one part and reports bytes. */
export async function sendVideo({ file, request, profile, size = {}, call, put, progress = () => {}, pause = wait }) {
  const bad = refusal(file);
  if (bad) throw new Error(bad);
  const base = `/api/vibe-cut/production-requests/${encodeURIComponent(request)}`, to = path => `${base}${path}${path.includes("?") ? "&" : "?"}profile=${encodeURIComponent(profile)}`;
  const post = (path, body, ms) => call(to(path), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }, ms);
  const name = safeName(file.name), seen = await call(to("/item4?snapshot=1"));
  if (seen.production_request_id !== request || !Array.isArray(seen.assets)) throw new Error("This video's page is out of date. Update and try again");
  const held = seen.assets[0];
  if (held?.upload_status === "complete") return { already: true };
  if (held && (held.name !== name || Number(held.size_bytes) !== file.size)) throw new Error(`An earlier upload of ${held.name} didn't finish. Choose that same video to finish it`);
  let asset = held?.id, each = seen.multipart_part_size;
  if (!held) ({ asset_id: asset, part_size: each } = await post("/assets/upload-session", { filename: name, size_bytes: file.size, mime_type: /^video\//.test(file.type) ? file.type : "video/mp4", origin_kind: "vibe-cut" }, 60000));
  if (!asset || !(each >= 5 * 1024 * 1024)) throw new Error("The upload couldn't be started. Try again");
  const parts = [], session = `/assets/upload-session/${encodeURIComponent(asset)}`;
  for (let n = 1, from = 0; from < file.size; n++, from += each) {
    const chunk = file.slice(from, Math.min(file.size, from + each));
    for (let attempt = 0; ; attempt++) {
      try {
        const sent = await put(to(`${session}/parts/${n}`), chunk, bytes => progress(Math.min(1, (from + bytes) / file.size)));
        if (!sent?.etag || sent.part_number !== n) throw new Error("Part of the video wasn't confirmed");
        parts.push({ part_number: n, etag: sent.etag }); break;
      } catch (error) {
        if (attempt === 4 || error.signIn || error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) throw error;
        await pause(Math.min(15000, 1000 * 2 ** attempt));
      }
    }
    progress(Math.min(1, (from + chunk.size) / file.size));
  }
  await post(`${session}/complete`, { parts, width: size.width || null, height: size.height || null, duration_seconds: size.seconds || null }, 300000);
  return { already: false };
}

/** One part, with its progress. Fetch can't report upload progress. */
export function putPart(path, chunk, onBytes) {
  return new Promise((done, failed) => {
    const xhr = new XMLHttpRequest(), fail = (text, more) => failed(Object.assign(new Error(text), { status: xhr.status }, more));
    xhr.open("PUT", path); xhr.timeout = 300000; xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = event => onBytes(Math.min(chunk.size, event.loaded));
    xhr.onerror = xhr.ontimeout = () => fail("The connection dropped. Choose the same video to finish");
    xhr.onload = () => {
      let data = null; try { data = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status === 401) return fail("Your sign-in has expired. Reload this page to sign in", { signIn: true });
      if (xhr.status >= 200 && xhr.status < 300 && data?.ok === true) return done(data);
      fail(typeof data?.error === "string" ? data.error : "Part of the video didn't go through");
    };
    xhr.send(chunk);
  });
}
/** Width, height and length when this browser can read them. Studio measures again later. */
export function measure(file) {
  return new Promise(done => {
    const video = document.createElement("video"), url = URL.createObjectURL(file);
    const end = size => { clearTimeout(timer); URL.revokeObjectURL(url); done(size); }, timer = setTimeout(() => end({}), 8000);
    video.preload = "metadata"; video.onerror = () => end({});
    video.onloadedmetadata = () => end({ width: video.videoWidth, height: video.videoHeight, seconds: Number.isFinite(video.duration) ? video.duration : null });
    video.src = url;
  });
}
