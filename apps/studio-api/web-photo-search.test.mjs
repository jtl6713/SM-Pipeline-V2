import test from "node:test";
import assert from "node:assert/strict";
import {
  downloadWebPhoto, isTallHighResolution, normalizeOpenversePhoto, normalizePexelsPhoto, normalizePixabayPhoto, normalizeWikimediaPhoto,
  readWebPhoto, searchWebPhotos, webPhotoReceipt, WEB_PHOTO_MAX_BYTES,
} from "./web-photo-search.mjs";
import { saveIdeaWebPhoto, searchIdeaWebPhotos } from "./web-photo-routes.mjs";
import { placeMismatch, placesNamed, webPhotoAssetName } from "./web-photo-place.mjs";
import { candidateUploadEligible } from "./idea-candidate-media.mjs";

const OV = "6e1b1f0e-0f0e-4c1c-9d7d-0123456789ab";
const pexels = (over = {}) => ({ id: 42, width: 3000, height: 4500, url: "https://www.pexels.com/photo/x-42/",
  photographer: "Ann Lee", alt: "Skyline", src: { original: "https://images.pexels.com/photos/42/a.jpeg",
    portrait: "https://images.pexels.com/photos/42/a.jpeg?h=1200" }, ...over });
const openverse = (over = {}) => ({ id: OV, title: "Marquee", creator: "Bo", license: "cc0", source: "flickr",
  license_url: "https://creativecommons.org/publicdomain/zero/1.0/", width: 2000, height: 3000,
  url: "https://live.staticflickr.com/a.jpg", foreign_landing_url: "https://commons.wikimedia.org/w/index.php?curid=1", ...over });
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

test("only tall photos that fill a vertical frame pass", () => {
  assert.equal(isTallHighResolution(1080, 1920), true);
  assert.equal(isTallHighResolution(4000, 3000), false);
  assert.equal(isTallHighResolution(1000, 1920), false);
  assert.equal(isTallHighResolution(1920, 1920), false);
  assert.equal(isTallHighResolution(undefined, null), false);
});

test("licenses are recorded truthfully and never as Owned", () => {
  assert.equal(normalizePexelsPhoto(pexels()).rights_status, "Licensed");
  assert.equal(normalizeOpenversePhoto(openverse()).rights_status, "Public Domain");
  for (const license of ["by", "by-sa", "by-nc", ""]) assert.equal(normalizeOpenversePhoto(openverse({ license })), null);
  assert.equal(normalizeOpenversePhoto(openverse({ mature: true })), null);
  assert.equal(webPhotoReceipt(normalizePexelsPhoto(pexels())).credit, "Photo by Ann Lee on Pexels");
});

test("images from unexpected addresses are dropped", () => {
  assert.equal(normalizeOpenversePhoto(openverse({ url: "https://evil.example/a.jpg" })), null);
  assert.equal(normalizeOpenversePhoto(openverse({ url: "http://upload.wikimedia.org/a.jpg" })), null);
  assert.equal(normalizePexelsPhoto(pexels({ src: { original: "https://images.pexels.com.evil.example/a.jpg" } })), null);
});

test("one source failing or missing keeps the other source's photos", async () => {
  const seen = [];
  const fetcher = async (url, init) => { seen.push([url, init]); return url.includes("pexels") ? json({ photos: [pexels()] })
    : url.includes("wikimedia") ? json({ error: { code: "cirrussearch-too-busy-error" } }) : json({}, 403); };
  const both = await searchWebPhotos({ PEXELS_API_KEY: "k" }, { query: "Chicago" }, fetcher);
  assert.deepEqual(both.photos.map(p => p.key), ["pexels:42"]);
  assert.deepEqual(both.sources.map(s => [s.name, s.status]),
    [["Wikimedia", "error"], ["Pixabay", "not_connected"], ["Pexels", "ok"], ["Openverse", "error"]]);
  assert.match(both.sources[0].message, /busy/);
  const call = host => seen.find(([url]) => url.includes(host));
  assert.equal(call("api.pexels.com")[1].headers.Authorization, "k");
  assert.match(call("openverse")[0], /license=cc0%2Cpdm/);
  assert.equal(call("openverse")[1].headers.Authorization, undefined);
  const noKey = await searchWebPhotos({}, { query: "Chicago" }, async () => json({ results: [openverse()] }));
  assert.deepEqual(noKey.sources.map(s => s.status), ["ok", "not_connected", "ok"]);
  assert.equal(noKey.photos.length, 1);
  await assert.rejects(searchWebPhotos({}, { query: " " }, fetcher), { status: 400 });
});

test("saving re-reads the provider and rejects a different or changed photo", async () => {
  await assert.rejects(readWebPhoto({ PEXELS_API_KEY: "k" }, "pexels", "7", async () => json(pexels())), { status: 409 });
  await assert.rejects(readWebPhoto({}, "openverse", OV, async () => json(openverse({ license: "by" }))), { status: 409 });
  await assert.rejects(readWebPhoto({}, "pexels", "../x"), { status: 400 });
  await assert.rejects(readWebPhoto({}, "other", "1"), { status: 400 });
});

test("downloads are bounded and must be real images", async () => {
  const photo = normalizePexelsPhoto(pexels());
  const file = await downloadWebPhoto(photo, async () => new Response(JPEG));
  assert.equal(file.type, "image/jpeg");
  assert.equal(file.name, "web-pexels-42.jpg");
  await assert.rejects(downloadWebPhoto(photo, async () => new Response("<html>")), { status: 415 });
  await assert.rejects(downloadWebPhoto(photo, async () => new Response(JPEG,
    { headers: { "content-length": String(WEB_PHOTO_MAX_BYTES + 1) } })), { status: 413 });
  await assert.rejects(downloadWebPhoto({ ...photo, download_url: "https://evil.example/a" }, async () => new Response(JPEG)), { status: 400 });
});

// Shape copied from a live Commons answer (30 Dec 2026).
const commons = (meta = {}, info = {}) => ({ pageid: 174087269, title: "File:The Jetty, Chicago Riverwalk, Chicago, 2025.jpg", index: 1,
  imageinfo: [{ size: 14737154, width: 3637, height: 5455, mime: "image/jpeg",
    thumburl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cf/J.jpg/330px-J.jpg?utm_source=x",
    url: "https://upload.wikimedia.org/wikipedia/commons/c/cf/J.jpg?utm_source=x",
    descriptionurl: "https://commons.wikimedia.org/wiki/File:J.jpg",
    extmetadata: { License: { value: "cc0" }, AttributionRequired: { value: "false" }, Restrictions: { value: "" },
      Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:DimiTalen">DimiTalen</a>' }, ...meta }, ...info }] });

test("Wikimedia photos need a no-credit license, a tall image and a real photo file", () => {
  const photo = normalizeWikimediaPhoto(commons());
  assert.equal(photo.title, "The Jetty, Chicago Riverwalk, Chicago, 2025");
  assert.equal(photo.credit, "Photo by DimiTalen, CC0, via Wikimedia Commons");
  assert.equal(photo.download_url, "https://upload.wikimedia.org/wikipedia/commons/c/cf/J.jpg");
  assert.equal(photo.rights_status, "Public Domain");
  assert.equal(normalizeWikimediaPhoto(commons({ License: { value: "pd" } })).license, "Public domain");
  for (const value of ["cc-by-sa-4.0", "cc-by-4.0", "", "pdq"]) assert.equal(normalizeWikimediaPhoto(commons({ License: { value } })), null);
  assert.equal(normalizeWikimediaPhoto(commons({ AttributionRequired: { value: "true" } })), null);
  assert.equal(normalizeWikimediaPhoto(commons({}, { mime: "image/tiff" })), null);
  assert.equal(normalizeWikimediaPhoto(commons({}, { width: 7170, height: 4780 })), null);
  assert.match(normalizeWikimediaPhoto(commons({ Restrictions: { value: "trademarked" } })).notice, /trademarked/);
});

test("Wikimedia search drops search operators and keeps relevance order", async () => {
  let asked;
  const found = await searchWebPhotos({}, { query: 'Gate, "Chinatown" incategory:X', page: 2 }, async url => {
    if (!url.includes("wikimedia")) return json({ results: [] });
    asked = new URL(url).searchParams;
    return json({ query: { pages: [{ ...commons(), pageid: 2, index: 2 }, { ...commons(), pageid: 1, index: 1 }] } });
  });
  assert.equal(asked.get("gsrsearch"), "Gate Chinatown incategory X haslicense:unrestricted filetype:bitmap filew:>1079 fileh:>1919");
  assert.equal(asked.get("gsroffset"), "50");
  assert.deepEqual(found.photos.map(p => p.id), ["1", "2"]);
});

const pixabay = (over = {}) => ({ id: 7, type: "photo", tags: "chicago, bridge", user: "Jo", pageURL: "https://pixabay.com/photos/x-7/",
  webformatURL: "https://pixabay.com/get/a_640.jpg", imageURL: "https://pixabay.com/get/a.jpg",
  imageWidth: 3000, imageHeight: 4500, imageSize: 9000, ...over });

test("Pixabay needs full-size access, never shows its key, and explains a pending approval", async () => {
  assert.equal(normalizePixabayPhoto(pixabay()).rights_status, "Licensed");
  assert.equal(normalizePixabayPhoto(pixabay({ imageURL: undefined, largeImageURL: "https://pixabay.com/get/a_1280.jpg" })), null);
  assert.equal(normalizePixabayPhoto(pixabay({ isAiGenerated: true })), null);
  const run = hits => searchWebPhotos({ PIXABAY_API_KEY: "secret-key" }, { query: "Chicago" },
    async url => json(url.includes("pixabay") ? { hits } : {}));
  const ok = await run([pixabay()]);
  assert.deepEqual(ok.photos.map(p => p.key), ["pixabay:7"]);
  assert.doesNotMatch(JSON.stringify(ok), /secret-key/);
  const pending = await run([pixabay({ imageURL: undefined })]);
  assert.match(pending.sources.find(s => s.name === "Pixabay").message, /not approved full-size/);
});

test("Pixabay answers are reused for 24 hours without storing the key", async () => {
  const store = new Map(); let calls = 0;
  globalThis.caches = { default: { match: async k => store.get(k)?.clone(), put: async (k, v) => { store.set(k, v); } } };
  try {
    const go = () => readWebPhoto({ PIXABAY_API_KEY: "secret-key" }, "pixabay", "7", async () => { calls += 1; return json({ hits: [pixabay()] }); });
    await go(); await go();
    assert.equal(calls, 1);
    assert.equal([...store.keys()].some(k => k.includes("secret-key")), false);
    assert.equal([...store.values()][0].headers.get("cache-control"), "max-age=86400");
  } finally { delete globalThis.caches; }
});

test("download redirects stay on the provider's image hosts", async () => {
  const photo = normalizePixabayPhoto(pixabay());
  const via = location => async url => url.endsWith("/a.jpg") ? new Response(null, { status: 302, headers: { location } }) : new Response(JPEG);
  assert.equal((await downloadWebPhoto(photo, via("https://cdn.pixabay.com/b"))).type, "image/jpeg");
  await assert.rejects(downloadWebPhoto(photo, via("https://evil.example/b")), { status: 502 });
  await assert.rejects(downloadWebPhoto(photo, via("https://pixabay.com/a.jpg")), { status: 502 });
});

const idea = { id: "recIdea1", fields: { Content_Profile: ["recProfile1"], Candidate_Title: "Wrigley Nights" } };
const url = new URL("https://studio.example/api/ideas/recIdea1/web-photos?q=Wrigley");
const post = body => new Request(url, { method: "POST", body: JSON.stringify(body) });
const deps = (over = {}) => ({ loadIdea: async () => idea, read: async () => normalizePexelsPhoto(pexels()), rest: async () => [],
  download: async () => new File([JPEG], "web-pexels-42.jpg", { type: "image/jpeg" }),
  profile: async () => ({ fields: { Profile_Name: "ChicagoShining - Chicago" } }),
  upload: async (request, env, auth, ctx, options) => ({ form: await request.formData(), options }), ...over });

test("save passes the license and credit to the library upload", async () => {
  const out = await saveIdeaWebPhoto(post({ provider: "pexels", id: "42", content_profile_id: "recProfile1" }), {}, url, {}, null, deps());
  assert.equal(out.options.webPhoto.rights_status, "Licensed");
  assert.equal(out.options.webPhoto.page_url, "https://www.pexels.com/photo/x-42/");
  assert.equal(out.form.get("content_profile_id"), "recProfile1");
  assert.equal(out.form.get("batch_name"), "Skyline web photo");
  assert.equal(out.form.get("override_overlay_hold"), null);
  assert.equal(out.form.get("location"), null);
});

test("save stops on duplicates, a failed duplicate check, a wrong profile, or a promoted idea", async () => {
  const body = { provider: "pexels", id: "42", content_profile_id: "recProfile1" };
  const never = () => { throw new Error("must not run"); };
  const run = (b, over) => saveIdeaWebPhoto(post(b), {}, url, {}, null, deps({ upload: never, ...over }));
  await assert.rejects(run(body, { rest: async () => [{ asset_name: "Old 1" }] }), /Old 1/);
  await assert.rejects(run(body, { rest: async () => null }), /Nothing was saved/);
  await assert.rejects(run({ ...body, content_profile_id: "recOther" }), /profile mismatch/);
  await assert.rejects(run(body, { loadIdea: async () => ({ ...idea, fields: { ...idea.fields, Promoted_Content_Record_ID: "recX" } }) }), /promoted/);
});

test("search answers never expose the download address", async () => {
  const response = await searchIdeaWebPhotos(new Request(url), {}, url, {}, {
    loadIdea: async () => idea, profile: async () => null, search: async () => ({ photos: [normalizePexelsPhoto(pexels())], sources: [] }) });
  const body = await response.json();
  assert.equal(body.photos.length, 1);
  assert.equal("download_url" in body.photos[0], false);
});

test("an idea accepts licensed uploads but not photos with unknown rights", () => {
  const asset = rights => ({ id: "recA", fields: { Content_Profile: ["recProfile1"], Media_Class: "Image",
    "Google Drive File ID": "d", Active: true, Rights_Status: rights, Asset_Status: "Available", "Asset Name": "x",
    Raw_Source_Eligibility: "Not Applicable", Studio_Transfer_ID: "LIB-abc", Intake_Status: "Created", Intake_Date: "2026-12-30T00:00:00Z" } });
  const fields = { Create_Date: "2026-12-29T00:00:00Z" };
  for (const rights of ["Owned", "Licensed", "Public Domain"]) assert.equal(candidateUploadEligible(fields, asset(rights), "recProfile1"), true);
  for (const rights of ["Unknown", "", undefined]) assert.equal(candidateUploadEligible(fields, asset(rights), "recProfile1"), false);
});

test("every request uses a redirect mode Cloudflare Workers accept, and API redirects are refused", async () => {
  const modes = [];
  const workers = answer => async (url, init) => {
    if (!["follow", "manual"].includes(init.redirect)) throw new TypeError("Invalid redirect value");
    modes.push(init.redirect);
    return answer(url);
  };
  const env = { PEXELS_API_KEY: "k", PIXABAY_API_KEY: "k" };
  const ok = await searchWebPhotos(env, { query: "Chicago" }, workers(() => json({})));
  assert.deepEqual(ok.sources.map(s => s.status), ["ok", "ok", "ok", "ok"]);
  await downloadWebPhoto(normalizePexelsPhoto(pexels()), workers(() => new Response(JPEG)));
  assert.equal(modes.length, 5);
  const moved = await searchWebPhotos(env, { query: "Chicago" },
    workers(() => new Response(null, { status: 302, headers: { location: "https://evil.example/" } })));
  assert.deepEqual(moved.sources.map(s => s.status), ["error", "error", "error", "error"]);
});

test("matches found in the operator's browser are still checked by the server, in order", async () => {
  const asked = [];
  const fetcher = async url => {
    if (!url.includes("wikimedia")) return json({});
    asked.push(new URL(url).searchParams);
    return json({ query: { pages: [{ ...commons(), pageid: 1 }, { ...commons({ License: { value: "cc-by-sa-4.0" } }), pageid: 2 }, { ...commons(), pageid: 3 }] } });
  };
  const found = await searchWebPhotos({}, { query: "Chicago", wikimediaIds: ["3", "2", "1", "3", "x|y", ""] }, fetcher);
  assert.equal(asked[0].get("pageids"), "3|2|1");
  assert.equal(asked[0].has("gsrsearch"), false);
  assert.deepEqual(found.photos.map(p => p.id), ["3", "1"]);
  const none = await searchWebPhotos({}, { query: "Chicago", wikimediaIds: [""] }, fetcher);
  assert.equal(asked.length, 1);
  assert.equal(none.sources[0].status, "ok");
});

test("a new upload links even though Supabase holds no Intake_Status, but other statuses do not", () => {
  const asset = over => ({ id: "recA", fields: { Content_Profile: ["recProfile1"], Media_Class: "Image", "Google Drive File ID": "d",
    Active: true, Rights_Status: "Public Domain", Asset_Status: "Available", "Asset Name": "x", Exclusion_Reasons: [],
    Raw_Source_Eligibility: "Eligible", Studio_Transfer_ID: "LIB-abc", Intake_Status: null, Intake_Date: "2026-12-31T05:58:30Z", ...over } });
  const fields = { Create_Date: "2026-12-30T22:53:56Z" };
  const ok = over => candidateUploadEligible(fields, asset(over), "recProfile1");
  assert.equal(ok({}), true);
  assert.equal(ok({ Intake_Status: "Failed" }), false);
  assert.equal(ok({ Studio_Transfer_ID: null }), false);
  assert.equal(ok({ Intake_Date: "2026-12-29T00:00:00Z" }), false);
  assert.equal(ok({ Intake_Date: null }), false);
});

// Descriptions copied from the six live Commons pages (31 Dec 2026).
const HOMEWOOD = [
  ["7809 Susquehanna Street, Homewood, 2024-11-09", "Abandoned house in the Homewood neighborhood of Pittsburgh", "CC-Zero, Homewood (Pittsburgh)"],
  ["Homewood United Methodist Church", "Homewood United Methodist Church, located on Church Street above Buttermilk Falls in Homewood, Pennsylvania, United States.", ""],
  ["Homewood Cemetery chapel, 2024-07-26", "Chapel at the Homewood Cemetery, Pittsburgh", ""],
  ["529–531 North Homewood Avenue, Homewood, 2025-11-22-2", "", "529–531 North Homewood Avenue, Homewood (Pittsburgh)"],
];

test("same-name places in another state are flagged and named for where they really are", () => {
  for (const [title, description, categories] of HOMEWOOD) {
    const mismatch = placeMismatch([title, description, categories].join(" | "), "Homewood, Illinois (Chicago area)", "ChicagoShining - Chicago");
    assert.match(mismatch.place, /Pennsylvania/, title);
    assert.equal(mismatch.expected, "Illinois");
    const name = webPhotoAssetName({ title, description, categories });
    assert.match(name, /Pennsylvania web photo$/);
    assert.ok(name.length <= 115);
  }
  assert.equal(placeMismatch("Wrigley Field, Los Angeles, 1925", "Wrigleyville, Chicago").place, "Los Angeles, California");
});

test("right, unnamed and mixed places are not flagged", () => {
  const chicago = value => placeMismatch(value, "Homewood, Illinois", "ChicagoShining - Chicago");
  assert.equal(chicago("Golf course in Homewood, Illinois"), null);
  assert.equal(chicago("Red banner on a light pole"), null);
  assert.equal(chicago("Pittsburgh Pirates at Chicago Cubs"), null);
  assert.equal(placeMismatch("A street in Pittsburgh", "", ""), null);
  assert.equal(placeMismatch("Dunes in Indiana", "Indiana Dunes, Indiana", "ChicagoShining - Chicago"), null);
  assert.deepEqual(placesNamed("Charleston, West Virginia").map(p => p.state), ["West Virginia"]);
  assert.deepEqual(placesNamed("Mainely Miamisburg"), []);
});

test("search lists flagged photos last, and saving one needs an explicit confirmation", async () => {
  const wrong = { ...normalizeWikimediaPhoto(commons()), id: "9", key: "wikimedia:9", title: HOMEWOOD[0][0], description: HOMEWOOD[0][1] };
  const right = normalizeWikimediaPhoto(commons());
  const response = await searchIdeaWebPhotos(new Request(url), {}, url, {}, { ...deps(), search: async () => ({ photos: [wrong, right], sources: [] }) });
  const { photos } = await response.json();
  assert.deepEqual(photos.map(p => p.key), [right.key, wrong.key]);
  assert.match(photos[1].place_notice, /Pittsburgh, Pennsylvania, not Illinois/);
  assert.equal(photos[0].place_notice, undefined);
  const body = { provider: "wikimedia", id: "9", content_profile_id: "recProfile1" };
  const save = extra => saveIdeaWebPhoto(post({ ...body, ...extra }), {}, url, {}, null, deps({ read: async () => wrong }));
  await assert.rejects(save({}), /not Illinois/);
  const out = await save({ place_confirmed: true });
  assert.equal(out.form.get("batch_name"), "7809 Susquehanna Street, Homewood, 2024-11-09, Pittsburgh, Pennsylvania web photo");
  assert.match(out.options.webPhoto.place_notice, /Pittsburgh/);
  assert.match(out.options.webPhoto.source_description, /Abandoned house/);
});

test("web photo selection uses the exact operator asset name without dropping original source metadata", async () => {
  const body = { provider: "pexels", id: "42", content_profile_id: "recProfile1", asset_name: "Wrigley Field Night 7" };
  const out = await saveIdeaWebPhoto(post(body), {}, url, {}, null, deps());
  assert.equal(out.form.get("asset_name"), "Wrigley Field Night 7");
  assert.equal(out.form.get("batch_name"), null);
  assert.match(out.form.get("description"), /Skyline/);
  assert.equal(out.options.webPhoto.rights_status, "Licensed");
  assert.equal(out.options.webPhoto.page_url, "https://www.pexels.com/photo/x-42/");
  for (const invalid of ["", "   ", "folder/photo", 17]) {
    await assert.rejects(saveIdeaWebPhoto(post({ ...body, asset_name: invalid }), {}, url, {}, null,
      deps({ read: async () => { throw new Error("must not read provider"); } })), /Name is required|path characters|Asset name must be text/);
  }
});
