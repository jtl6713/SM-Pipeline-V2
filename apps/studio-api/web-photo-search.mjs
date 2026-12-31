// Operator-picked web photos for Ideas (step 1: a person ticks every photo).
// Sources: the official Wikimedia Commons, Pixabay, Pexels and Openverse APIs.
// Commons and Openverse are limited to CC0 / public domain because captions
// have no credit line for CC BY yet. No scraping.
// Photos are recorded as Licensed or Public Domain, never as Owned.

export const WEB_PHOTO_RIGHTS = Object.freeze(["Licensed", "Public Domain"]);
export const USABLE_PHOTO_RIGHTS = new Set(["Owned", ...WEB_PHOTO_RIGHTS]);
export const WEB_PHOTO_MAX_BYTES = 25 * 1024 * 1024;
const MIN_WIDTH = 1080;
const MIN_HEIGHT = 1920;
const MIN_RATIO = 1.2;
const DOWNLOAD_WIDTH = 2400;
const SEARCH_TIMEOUT_MS = 12000;
const DOWNLOAD_TIMEOUT_MS = 30000;
const USER_AGENT = "ChicagoShiningStudio/1.0 (+https://chicagoshining.com)";
const PEXELS_ID = /^[0-9]{1,15}$/;
const OPENVERSE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NUMERIC_ID = PEXELS_ID;
const IMAGE_HOSTS = {
  wikimedia: host => host === "upload.wikimedia.org",
  pixabay: host => host === "pixabay.com" || host === "cdn.pixabay.com",
  pexels: host => host === "images.pexels.com",
  openverse: host => host === "live.staticflickr.com"
    || /^farm\d+\.staticflickr\.com$/.test(host),
};
const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const text = (value, max = 300) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const fail = (status, message) => Object.assign(new Error(message), { status });

function safeHttps(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" && !url.username && !url.password ? url : null;
  } catch { return null; }
}

/** Big enough, and tall enough, to fill a 1080x1920 frame without enlarging. */
export function isTallHighResolution(width, height) {
  const w = Number(width), h = Number(height);
  return Number.isFinite(w) && Number.isFinite(h) && w >= MIN_WIDTH && h >= MIN_HEIGHT && h / w >= MIN_RATIO;
}

export function normalizePexelsPhoto(photo) {
  const id = String(photo?.id ?? "");
  const original = safeHttps(photo?.src?.original);
  const page = safeHttps(photo?.url);
  if (!PEXELS_ID.test(id) || !original || !IMAGE_HOSTS.pexels(original.hostname)
      || !page || !/(^|\.)pexels\.com$/.test(page.hostname)
      || !isTallHighResolution(photo.width, photo.height)) return null;
  const thumb = safeHttps(photo.src.portrait || photo.src.large);
  original.search = "";
  original.searchParams.set("auto", "compress");
  original.searchParams.set("cs", "tinysrgb");
  original.searchParams.set("w", String(Math.min(Number(photo.width), DOWNLOAD_WIDTH)));
  const photographer = text(photo.photographer, 120) || "Unknown photographer";
  return {
    key: "pexels:" + id, provider: "pexels", provider_name: "Pexels", id,
    title: text(photo.alt) || "Untitled photo",
    width: Number(photo.width), height: Number(photo.height),
    thumbnail_url: thumb && IMAGE_HOSTS.pexels(thumb.hostname) ? thumb.href : original.href,
    download_url: original.href, page_url: page.href, photographer,
    credit: `Photo by ${photographer} on Pexels`,
    license: "Pexels License", license_url: "https://www.pexels.com/license/",
    rights_status: "Licensed",
  };
}

export function normalizeOpenversePhoto(photo) {
  const id = String(photo?.id ?? "");
  const license = String(photo?.license || "").toLowerCase();
  const image = safeHttps(photo?.url);
  const page = safeHttps(photo?.foreign_landing_url);
  const licenseUrl = safeHttps(String(photo?.license_url || "").replace(/^http:/, "https:"));
  if (!OPENVERSE_ID.test(id) || !["cc0", "pdm"].includes(license) || photo?.mature === true
      || !image || !IMAGE_HOSTS.openverse(image.hostname) || !page
      || !licenseUrl || !/(^|\.)creativecommons\.org$/.test(licenseUrl.hostname)
      || Number(photo.filesize || 0) > WEB_PHOTO_MAX_BYTES
      || !isTallHighResolution(photo.width, photo.height)) return null;
  const photographer = text(photo.creator, 120) || "Unknown photographer";
  const source = text(photo.source, 40) || "Openverse";
  return {
    key: "openverse:" + id.toLowerCase(), provider: "openverse", provider_name: `Openverse (${source})`, id,
    title: text(photo.title) || "Untitled photo",
    width: Number(photo.width), height: Number(photo.height),
    thumbnail_url: `https://api.openverse.org/v1/images/${id}/thumb/`,
    download_url: image.href, page_url: page.href, photographer,
    credit: `Photo by ${photographer}, ${license === "cc0" ? "CC0" : "public domain"}, via ${source}`,
    license: license === "cc0" ? "CC0 1.0" : "Public Domain Mark", license_url: licenseUrl.href,
    rights_status: "Public Domain",
  };
}

const plain = (html, max) => text(String(html ?? "").replace(/<[^>]*>/g, " ")
  .replace(/&(amp|lt|gt|quot|#0?39|nbsp);/g, (_, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " " })[e] || "'"), max);

export function normalizeWikimediaPhoto(row) {
  const id = String(row?.pageid ?? "");
  const info = Array.isArray(row?.imageinfo) ? row.imageinfo[0] : null;
  const meta = name => String(info?.extmetadata?.[name]?.value ?? "").trim();
  const license = meta("License").toLowerCase();
  const image = safeHttps(info?.url), page = safeHttps(info?.descriptionurl), thumb = safeHttps(info?.thumburl);
  if (!NUMERIC_ID.test(id) || !image || !IMAGE_HOSTS.wikimedia(image.hostname)
      || page?.hostname !== "commons.wikimedia.org"
      || !["thumb.wikimedia.org", "upload.wikimedia.org"].includes(thumb?.hostname)
      || !(license === "cc0" || license === "pd" || license.startsWith("pd-"))
      || meta("AttributionRequired").toLowerCase() === "true"
      || !EXTENSIONS[info.mime] || Number(info.size || 0) > WEB_PHOTO_MAX_BYTES
      || !isTallHighResolution(info.width, info.height)) return null;
  image.search = "";
  const cc0 = license === "cc0";
  const photographer = plain(meta("Artist"), 120) || "Unknown photographer";
  const restrictions = plain(meta("Restrictions"), 100);
  return {
    key: "wikimedia:" + id, provider: "wikimedia", provider_name: "Wikimedia Commons", id,
    title: text(String(row.title || "").replace(/^File:/, "").replace(/\.[a-z]{3,4}$/i, "")) || "Untitled photo",
    description: plain(meta("ImageDescription"), 300), categories: plain(meta("Categories").replaceAll("|", ", "), 600),
    width: Number(info.width), height: Number(info.height),
    thumbnail_url: thumb.href, download_url: image.href, page_url: page.href, photographer,
    credit: `Photo by ${photographer}, ${cc0 ? "CC0" : "public domain"}, via Wikimedia Commons`,
    license: cc0 ? "CC0 1.0" : "Public domain",
    license_url: cc0 ? "https://creativecommons.org/publicdomain/zero/1.0/" : page.href,
    rights_status: "Public Domain",
    ...(restrictions ? { notice: `Extra limits listed on Wikimedia: ${restrictions}` } : {}),
  };
}

export function normalizePixabayPhoto(photo) {
  const id = String(photo?.id ?? "");
  // imageURL is only sent to accounts approved for full API access; the
  // ordinary 1280 px version is too small for a vertical post.
  const image = safeHttps(photo?.imageURL), page = safeHttps(photo?.pageURL), thumb = safeHttps(photo?.webformatURL);
  if (!NUMERIC_ID.test(id) || photo?.type !== "photo" || photo?.isAiGenerated === true
      || !image || !IMAGE_HOSTS.pixabay(image.hostname) || page?.hostname !== "pixabay.com"
      || !thumb || !IMAGE_HOSTS.pixabay(thumb.hostname)
      || Number(photo.imageSize || 0) > WEB_PHOTO_MAX_BYTES
      || !isTallHighResolution(photo.imageWidth, photo.imageHeight)) return null;
  const photographer = text(photo.user, 120) || "Unknown photographer";
  return {
    key: "pixabay:" + id, provider: "pixabay", provider_name: "Pixabay", id,
    title: text(photo.tags) || "Untitled photo",
    width: Number(photo.imageWidth), height: Number(photo.imageHeight),
    thumbnail_url: thumb.href, download_url: image.href, page_url: page.href, photographer,
    credit: `Photo by ${photographer} on Pixabay`,
    license: "Pixabay Content License", license_url: "https://pixabay.com/service/license-summary/",
    rights_status: "Licensed",
  };
}

async function getJson(fetcher, url, headers, name) {
  let response;
  try {
    response = await fetcher(url, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT, ...headers },
      // Workers support only "follow" and "manual"; a redirect is refused below.
      redirect: "manual", signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    });
  } catch { throw fail(502, `${name} did not answer. Try again in a minute.`); }
  if (response.status === 429) throw fail(429, `${name} has reached its search limit for now.`);
  if (response.status === 404) throw fail(404, `That photo is no longer on ${name}.`);
  if (response.status === 401 || response.status === 403) throw fail(502, `${name} refused Studio's request (${response.status}).`);
  if (!response.ok) throw fail(502, `${name} returned an error (${response.status}).`);
  try { return await response.json(); } catch { throw fail(502, `${name} sent an unreadable answer.`); }
}

function commonsUrl(params) {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", ...params,
    prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "330",
    iiextmetadatafilter: "License|Artist|AttributionRequired|Restrictions|ImageDescription|Categories",
  });
  return url.href;
}

async function getCommons(fetcher, params) {
  const body = await getJson(fetcher, commonsUrl(params), {}, "Wikimedia");
  // Commons reports a busy search as HTTP 200 with an error object.
  if (body?.error) throw fail(502, /too-busy|maxlag|ratelimited/.test(String(body.error.code))
    ? "Wikimedia search is busy. Try again in a minute." : "Wikimedia could not run this search.");
  return Array.isArray(body?.query?.pages) ? body.query.pages : [];
}

/** The operator's browser runs the text search; Studio still checks size, license and file here. */
async function readWikimediaMatches(ids, fetcher) {
  const wanted = [...new Set(ids)].filter(id => NUMERIC_ID.test(id)).slice(0, 50);
  if (!wanted.length) return [];
  const byId = new Map((await getCommons(fetcher, { pageids: wanted.join("|") })).map(row => [String(row?.pageid), row]));
  return wanted.map(id => normalizeWikimediaPhoto(byId.get(id))).filter(Boolean);
}

async function searchWikimedia(query, page, fetcher) {
  const words = query.replace(/[^\p{L}\p{N}'’. ]+/gu, " ").replace(/\s+/g, " ").trim();
  if (!words) return [];
  const rows = await getCommons(fetcher, {
    generator: "search", gsrnamespace: "6", gsrlimit: "50", gsroffset: String((page - 1) * 50),
    gsrsearch: `${words} haslicense:unrestricted filetype:bitmap filew:>${MIN_WIDTH - 1} fileh:>${MIN_HEIGHT - 1}`,
  });
  return rows.sort((a, b) => Number(a.index) - Number(b.index)).map(normalizeWikimediaPhoto).filter(Boolean);
}

const pixabayKey = env => String(env?.PIXABAY_API_KEY || "").trim();

/** Pixabay asks for answers to be reused for 24 hours. The key stays out of the cache address. */
async function getPixabay(env, params, fetcher, cache = globalThis.caches?.default) {
  const url = new URL("https://pixabay.com/api/");
  url.search = new URLSearchParams(params);
  const cacheKey = "https://web-photo-cache.invalid/pixabay" + url.search;
  const hit = cache ? await cache.match(cacheKey).catch(() => null) : null;
  if (hit) return hit.json();
  url.searchParams.set("key", pixabayKey(env));
  const body = await getJson(fetcher, url.href, {}, "Pixabay");
  const hits = Array.isArray(body?.hits) ? body.hits : [];
  // Do not hold on to answers from before the account got full-size access.
  if (cache && hits.some(photo => photo?.imageURL)) await cache.put(cacheKey, new Response(JSON.stringify({ hits }),
    { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=86400" } })).catch(() => {});
  return { hits };
}

async function searchPixabay(env, query, page, fetcher) {
  const { hits } = await getPixabay(env, {
    q: query, image_type: "photo", orientation: "vertical", safesearch: "true",
    min_width: String(MIN_WIDTH), min_height: String(MIN_HEIGHT), per_page: "50", page: String(page),
  }, fetcher);
  if (hits.length && !hits.some(photo => photo?.imageURL))
    throw fail(409, "Pixabay has not approved full-size photos for your account yet.");
  return hits.map(normalizePixabayPhoto).filter(Boolean);
}

const pexelsKey = env => String(env?.PEXELS_API_KEY || "").trim();
const openverseHeaders = env => {
  const token = String(env?.OPENVERSE_ACCESS_TOKEN || "").trim();
  return token ? { Authorization: "Bearer " + token } : {};
};

async function searchPexels(env, query, page, fetcher) {
  const url = new URL("https://api.pexels.com/v1/search");
  url.search = new URLSearchParams({ query, orientation: "portrait", per_page: "24", page: String(page) });
  const body = await getJson(fetcher, url.href, { Authorization: pexelsKey(env) }, "Pexels");
  return (Array.isArray(body?.photos) ? body.photos : []).map(normalizePexelsPhoto).filter(Boolean);
}

async function searchOpenverse(env, query, page, fetcher) {
  const url = new URL("https://api.openverse.org/v1/images/");
  url.search = new URLSearchParams({
    q: query, license: "cc0,pdm", aspect_ratio: "tall", source: "flickr",
    page_size: "20", page: String(page), mature: "false",
  });
  const body = await getJson(fetcher, url.href, openverseHeaders(env), "Openverse");
  return (Array.isArray(body?.results) ? body.results : []).map(normalizeOpenversePhoto).filter(Boolean);
}

/** One source failing never hides the other source's photos. */
export async function searchWebPhotos(env, { query, page = 1, wikimediaIds = null }, fetcher = fetch) {
  const q = text(query, 100);
  if (q.length < 2) throw fail(400, "Type a place or subject to search for");
  const pageNumber = Math.min(20, Math.max(1, Math.trunc(Number(page)) || 1));
  const jobs = [
    ["Wikimedia", Array.isArray(wikimediaIds) ? readWikimediaMatches(wikimediaIds, fetcher) : searchWikimedia(q, pageNumber, fetcher)],
    ["Pixabay", pixabayKey(env) ? searchPixabay(env, q, pageNumber, fetcher) : null],
    // Pexels stopped issuing keys in 2026; it only appears when a key exists.
    ...(pexelsKey(env) ? [["Pexels", searchPexels(env, q, pageNumber, fetcher)]] : []),
    ["Openverse", searchOpenverse(env, q, pageNumber, fetcher)],
  ];
  const settled = await Promise.allSettled(jobs.map(([, job]) => job));
  const photos = [], sources = [];
  settled.forEach((result, index) => {
    const name = jobs[index][0];
    if (jobs[index][1] === null) {
      sources.push({ name, status: "not_connected", count: 0, message: `${name} is not connected yet.` });
    } else if (result.status === "fulfilled") {
      sources.push({ name, status: "ok", count: result.value.length });
      photos.push(...result.value);
    } else {
      sources.push({ name, status: "error", count: 0, message: text(result.reason?.message, 160) });
    }
  });
  return { query: q, page: pageNumber, photos, sources };
}

/** Re-read the photo from its provider; browser-supplied URLs or licenses are never trusted. */
export async function readWebPhoto(env, provider, id, fetcher = fetch) {
  const value = String(id || "");
  let photo = null;
  if (provider === "wikimedia" && NUMERIC_ID.test(value)) {
    photo = normalizeWikimediaPhoto((await getCommons(fetcher, { pageids: value }))[0]);
  } else if (provider === "pixabay" && NUMERIC_ID.test(value)) {
    if (!pixabayKey(env)) throw fail(503, "Pixabay is not connected yet.");
    photo = normalizePixabayPhoto((await getPixabay(env, { id: value }, fetcher)).hits[0]);
  } else if (provider === "pexels" && PEXELS_ID.test(value)) {
    if (!pexelsKey(env)) throw fail(503, "Pexels is not connected yet.");
    photo = normalizePexelsPhoto(await getJson(fetcher, "https://api.pexels.com/v1/photos/" + value,
      { Authorization: pexelsKey(env) }, "Pexels"));
  } else if (provider === "openverse" && OPENVERSE_ID.test(value)) {
    photo = normalizeOpenversePhoto(await getJson(fetcher, `https://api.openverse.org/v1/images/${value}/`,
      openverseHeaders(env), "Openverse"));
  } else throw fail(400, "Unknown web photo");
  if (!photo || photo.id.toLowerCase() !== value.toLowerCase())
    throw fail(409, "This photo no longer meets the size or license rules.");
  return photo;
}

function sniffImage(bytes) {
  const b = bytes;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46
      && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

export async function downloadWebPhoto(photo, fetcher = fetch) {
  const url = safeHttps(photo?.download_url);
  if (!url || !IMAGE_HOSTS[photo.provider]?.(url.hostname)) throw fail(400, "Unknown web photo address");
  let response, next = url;
  const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
  // Follow at most two redirects, and only to the same provider's image hosts.
  for (let hop = 0; ; hop += 1) {
    try {
      response = await fetcher(next.href, {
        headers: { Accept: "image/jpeg,image/png,image/webp", "User-Agent": USER_AGENT }, redirect: "manual", signal,
      });
    } catch { throw fail(502, "The photo could not be downloaded. Try again."); }
    if (response.status < 300 || response.status >= 400) break;
    const target = response.headers.get("location");
    next = target ? safeHttps(new URL(target, next).href) : null;
    if (hop >= 2 || !next || !IMAGE_HOSTS[photo.provider](next.hostname)) throw fail(502, "The photo could not be downloaded. Try again.");
  }
  if (!response.ok || !response.body) throw fail(502, `The photo could not be downloaded (${response.status}).`);
  if (Number(response.headers.get("content-length") || 0) > WEB_PHOTO_MAX_BYTES) {
    await response.body.cancel().catch(() => {});
    throw fail(413, "This photo file is larger than 25 MB.");
  }
  const reader = response.body.getReader(), parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > WEB_PHOTO_MAX_BYTES) {
      await reader.cancel().catch(() => {});
      throw fail(413, "This photo file is larger than 25 MB.");
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
  const type = sniffImage(bytes);
  if (!type) throw fail(415, "The download was not a JPG, PNG or WebP photo.");
  return new File([bytes], `web-${photo.provider}-${photo.id}.${EXTENSIONS[type]}`, { type });
}

/** Durable record of where the photo came from; stored on the media asset. */
export function webPhotoReceipt(photo, now = new Date()) {
  return {
    schema_version: 1, key: photo.key, provider: photo.provider, provider_photo_id: photo.id,
    page_url: photo.page_url, photographer: photo.photographer, credit: photo.credit,
    source_title: photo.title, ...(photo.description ? { source_description: photo.description } : {}),
    ...(photo.place_notice ? { place_notice: photo.place_notice } : {}),
    license: photo.license, license_url: photo.license_url, rights_status: photo.rights_status,
    ...(photo.notice ? { notice: photo.notice } : {}),
    width: photo.width, height: photo.height, picked_at: now.toISOString(), picked_by: "operator",
  };
}
