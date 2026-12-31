import { HttpError } from "./worker.js";
import {
  respond, f, loadAuthorizedIdea, assertIdeaUnpromoted,
} from "./worker-functions-01.mjs";
import { uploadAssetLibraryItems } from "./worker-functions-03.mjs";
import { firstLinkedRecordId } from "./asset-library.mjs";
import { supabaseRest } from "./supabase-pipeline-reads.mjs";
import { downloadWebPhoto, readWebPhoto, searchWebPhotos, webPhotoReceipt } from "./web-photo-search.mjs";

export const IDEA_WEB_PHOTOS_ROUTE = /^\/api\/ideas\/(rec[A-Za-z0-9]+)\/web-photos$/;

const asHttp = error => error instanceof HttpError ? error
  : new HttpError(Number(error?.status) || 502, error?.status ? error.message : "Web photo request failed");

export async function searchIdeaWebPhotos(request, env, url, authorization, deps = {}) {
  const id = url.pathname.match(IDEA_WEB_PHOTOS_ROUTE)?.[1];
  await (deps.loadIdea || loadAuthorizedIdea)(env, id, authorization);
  const matches = url.searchParams.get("wikimedia_ids");
  try {
    const found = await (deps.search || searchWebPhotos)(env, {
      query: url.searchParams.get("q"), page: url.searchParams.get("page"),
      wikimediaIds: matches === null ? null : matches.split(",").map(id => id.trim()),
    });
    // The browser needs no download address; saving re-reads the provider.
    const photos = found.photos.map(({ download_url, ...photo }) => photo);
    return respond(request, env, { ok: true, idea_id: id, ...found, photos });
  } catch (error) { throw asHttp(error); }
}

export async function saveIdeaWebPhoto(request, env, url, authorization, ctx, deps = {}) {
  const id = url.pathname.match(IDEA_WEB_PHOTOS_ROUTE)?.[1];
  let body;
  try { body = await request.json(); } catch { throw new HttpError(400, "Invalid web photo request"); }
  const idea = await (deps.loadIdea || loadAuthorizedIdea)(env, id, authorization);
  assertIdeaUnpromoted(idea, "Adding photos");
  const profileId = firstLinkedRecordId(f(idea, "Content_Profile"));
  if (!profileId || String(body?.content_profile_id || "") !== profileId) throw new HttpError(403, "Idea profile mismatch");
  try {
    const photo = await (deps.read || readWebPhoto)(env, String(body?.provider || ""), body?.id);
    const saved = await (deps.rest || supabaseRest)(env,
      "media_assets?metadata->web_photo->>key=eq." + encodeURIComponent(photo.key)
      + "&metadata->>content_profile_airtable_id=eq." + encodeURIComponent(profileId)
      + "&active=eq.true&select=airtable_record_id,asset_name&limit=1");
    if (!Array.isArray(saved)) throw new HttpError(503, "Studio could not check for duplicates. Nothing was saved.");
    if (saved.length) throw new HttpError(409,
      `Already in your library as "${saved[0].asset_name}". Use "Use existing" to add it.`);
    const file = await (deps.download || downloadWebPhoto)(photo);
    const form = new FormData();
    form.append("files", file, file.name);
    form.append("content_profile_id", profileId);
    form.append("batch_name", (String(f(idea, "Candidate_Title") || "Idea").replace(/[\\/\0]/g, " ").trim().slice(0, 60) + " web photo"));
    form.append("description", `${photo.title}\n${photo.credit}. ${photo.license}: ${photo.page_url}`);
    const upload = new Request(new URL("/api/asset-library", url.origin), { method: "POST", body: form });
    const origin = request.headers.get("Origin");
    if (origin) upload.headers.set("Origin", origin);
    return await (deps.upload || uploadAssetLibraryItems)(upload, env, authorization, ctx, { webPhoto: webPhotoReceipt(photo) });
  } catch (error) { throw asHttp(error); }
}
