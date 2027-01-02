/** Photo-wait selection for approved image ideas. Pure helpers used by tests and mirrored in worker.js. */

export const IDEA_LIBRARY_STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "this", "that", "into", "over", "onto",
  "your", "their", "about", "then", "than", "when", "what", "where", "there",
  "here", "have", "has", "had", "are", "was", "were", "will", "can", "our",
  "idea", "photo", "photos", "image", "images", "still", "stills",
]);

export const IDEA_LIBRARY_WEAK_TOKENS = new Set([
  "chicago", "street", "streets", "neighborhood", "urban", "city", "town",
  "north", "south", "east", "west", "side", "stroll", "walk", "walking",
  "scene", "scenes", "local", "color", "colorful", "building", "buildings",
  "brick", "sidewalk", "tables", "patio", "storefront", "storefronts",
  "museum", "american", "commercial", "outdoor", "dining", "public",
  "car", "cars", "ride", "rides", "riding", "look", "looks", "looking",
  "visitor", "visitors", "actually", "crush", "picture", "pictures",
  "show", "they", "tap", "before", "first", "timer", "station", "stations",
  "people", "person", "parked", "traffic",
]);

export const IDEA_LIBRARY_SHORT_SUBJECTS = new Set(["cta"]);

/**
 * Transit / brand subjects that must stay in the Airtable scan even when a
 * Primary_Location place key exists. Without this, "Metra Or The L?" with
 * Primary_Location "Ogilvie Station" only scanned for "ogilvie" and missed
 * classified Metra stills whose Location/Asset Name never say Ogilvie.
 */
export const IDEA_LIBRARY_BRAND_SUBJECTS = new Set([
  "cta", "metra", "amtrak", "pace", "divvy", "uber", "lyft",
]);
// A neighborhood label must not hide images about a distinctive named subject.
// Keep this conservative: generic words such as "walk", "night", "street"
// still cannot broaden a Greenwich Village scan to unrelated NYC pictures.
export const IDEA_LIBRARY_DISTINCTIVE_SUBJECTS = new Set([
  "jazz", "blues", "comedy", "opera", "theater", "theatre",
  "sushi", "ramen", "pizza", "speakeasy",
]);


export const IDEA_LIBRARY_NAMED_PLACES = [
  "andersonville", "bridgeport", "bronzeville", "bucktown", "chinatown",
  "edgewater", "fulton market", "garfield park", "gold coast", "grant park",
  "humboldt park", "hyde park", "lakeview", "lincoln park", "lincoln square",
  "logan square", "the loop", "magnificent mile", "millennium park",
  "museum campus", "navy pier", "near north side", "old town", "pilsen",
  "printers row", "ravenswood", "river north", "rogers park", "south loop",
  "streeterville", "ukrainian village", "uptown", "west loop", "wicker park",
  "central park", "times square", "brooklyn bridge", "statue of liberty",
  "high line", "washington square", "bryant park", "grand central",
  "one world trade", "tribeca", "soho", "chelsea", "dumbo", "harlem",
  "coney island", "governors island", "roosevelt island", "staten island",
  "gantry plaza state park", "flushing meadows", "unisphere",
  "santa monica pier", "griffith observatory",
  "venice beach", "rodeo drive", "hollywood sign",
];

export function ideaLibraryTokens(text) {
  return [...new Set(String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !IDEA_LIBRARY_STOPWORDS.has(token)))];
}

export function ideaLibraryStrongTokens(tokens) {
  return tokens.filter((token) => {
    if (IDEA_LIBRARY_WEAK_TOKENS.has(token)) return false;
    if (token.length >= 4) return true;
    return IDEA_LIBRARY_SHORT_SUBJECTS.has(token);
  });
}

export function ideaLibraryHasToken(text, token) {
  const hay = String(text || "").toLowerCase();
  const key = String(token || "").toLowerCase();
  if (!key) return false;
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`).test(hay);
}

/**
 * Operator typeahead / library search: whole-word or word-start prefix so
 * "museu" and "Museum" both find "museum". Place/auto-match still uses
 * whole-word `ideaLibraryHasToken`.
 */
export function ideaLibrarySearchHit(text, token) {
  const hay = String(text || "").toLowerCase();
  const key = String(token || "").toLowerCase();
  if (!key) return false;
  if (ideaLibraryHasToken(hay, key)) return true;
  if (key.length < 3) return false;
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}[a-z0-9]`).test(hay);
}

/** Airtable FIND keys for operator-typed search (keep weak tokens like museum). */
export function ideaLibrarySearchFilterKeys(queryTokens = []) {
  const tokens = (queryTokens || []).map((token) => String(token || "").toLowerCase()).filter(Boolean);
  if (!tokens.length) return [];
  const strong = ideaLibraryStrongTokens(tokens);
  return strong.length ? strong : [...new Set(tokens.filter((token) => token.length >= 3))];
}

export function ideaLibraryTokenForms(token) {
  const value = String(token || "").toLowerCase();
  if (!value) return [];
  const forms = new Set([value]);
  if (value.endsWith("ies") && value.length > 4) forms.add(`${value.slice(0, -3)}y`);
  else if (value.endsWith("s") && !value.endsWith("ss") && value.length >= 4) forms.add(value.slice(0, -1));
  else forms.add(`${value}s`);
  return [...forms];
}

export function ideaLibraryFieldHits(text, keys) {
  return (keys || []).filter((key) =>
    ideaLibraryTokenForms(key).some((form) => ideaLibraryHasToken(text, form))
  );
}

export function ideaLibraryNamedPlaceKeys(text) {
  const hay = String(text || "").toLowerCase();
  const keys = [];
  for (const place of IDEA_LIBRARY_NAMED_PLACES) {
    if (!hay.includes(place)) continue;
    keys.push(...ideaLibraryStrongTokens(ideaLibraryTokens(place)));
  }
  return [...new Set(keys)];
}

/**
 * The exact place an Idea's own text names as "Primary location: X.".
 * Ideas saved without the structured Primary_Location field still state it
 * here; an empty field is never permission to use photos of another place (#6221).
 */
export function ideaStatedPlace(summary) {
  return (/\bprimary location:\s*([^.\n]+)/i.exec(String(summary || ""))?.[1] || "").trim();
}

/** The brief asks for photos the library does not have yet. */
export function ideaAwaitsNewPhotos(summary) {
  return /\bawait owner-(?:supplied|selected)\b/i.test(String(summary || ""));
}

// Every meaningful word of the stated place must be in the photo's own name
// or Location. Shared scenery words (park, river, views) are not evidence.
export function statedPlacePhotoMatches(place, assetFields = {}) {
  const norm = value => String(value || "").normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const words = norm(place).split(" ").filter(word =>
    word && !["the", "a", "an", "of", "at", "in", "and"].includes(word));
  const evidence = norm(`${assetFields["Asset Name"] || ""} ${assetFields.Location || ""}`);
  return words.length > 0 && words.every(word => ideaLibraryHasToken(evidence, word));
}

// A structured neighborhood is evidence, not an item in a hard-coded landmark list.
export function ideaLibraryNeighborhoodContext(primaryLocation, neighborhood, title, summary) {
  const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const key = normalize(neighborhood);
  const primary = normalize(primaryLocation);
  const areaTokens = ideaLibraryTokens(key);
  const specific = ideaLibraryStrongTokens(areaTokens).some(token =>
    !["brooklyn","manhattan","queens","bronx","chicago","miami","angeles","york","city","nyc","county","citywide"].includes(token));
  const neighborhoodKey = key && key !== primary && specific && !/\bcity\s*wide\b/.test(key) ? key : "";
  const excluded = new Set(neighborhoodKey ? [...areaTokens, ...ideaLibraryTokens(primary)] : []);
  const titleSubjects = ideaLibraryStrongTokens(ideaLibraryTokens(title)).filter(token => !excluded.has(token));
  const summarySubjects = ideaLibraryStrongTokens(ideaLibraryTokens(summary)).filter(token => !excluded.has(token));
  return { neighborhoodKey, neighborhoodSubjectKeys: titleSubjects.length ? titleSubjects : summarySubjects,
    neighborhoodTokens: neighborhoodKey ? areaTokens : [] };
}

// Do not mistake nearby but unrelated imagery for a specific street/subject.
// For a broader neighborhood fallback, demand a subject in the actual media metadata.
export function ideaLibraryNeighborhoodAnchor({ neighborhoodKey, neighborhoodSubjectKeys = [], location, name, haystack }) {
  if (!neighborhoodKey) return false;
  const normalize = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const area = ideaLibraryHasToken(normalize(location), neighborhoodKey)
    || ideaLibraryHasToken(normalize(name), neighborhoodKey);
  // A nightscape is a nighttime scene, not a literal catalog keyword.
  // This equivalence is only used after a classified neighborhood hit.
  const subjectKeys = neighborhoodSubjectKeys.includes("nightscape")
    ? [...new Set([...neighborhoodSubjectKeys, "night", "nighttime", "nightlife"])]
    : neighborhoodSubjectKeys;
  return area && (!subjectKeys.length
    || ideaLibraryFieldHits(normalize(haystack), subjectKeys).length > 0);
}

export function buildIdeaLibraryKeys({ primaryLocation: structuredLocation = "", neighborhood = "", title = "", summary = "", query = "" } = {}) {
  const primaryLocation = ideaStatedPlace(summary) || structuredLocation;
  // A generic city-wide brief is not a named place: do not search for the
  // literal word "citywide" and discard the actual seasonal/topic photos.
  // Preserve any real city or neighborhood tokens in the same location field.
  const locationForMatching = String(primaryLocation || "").replace(/\bcity[\s-]?wide\b/gi, " ");
  const fromLocation = ideaLibraryStrongTokens(ideaLibraryTokens(locationForMatching));
  const fromNamed = ideaLibraryNamedPlaceKeys(`${primaryLocation} ${title} ${summary}`);
  const fromQuery = ideaLibraryStrongTokens(ideaLibraryTokens(query));
  const { neighborhoodKey, neighborhoodSubjectKeys, neighborhoodTokens } =
    ideaLibraryNeighborhoodContext(primaryLocation, neighborhood, title, summary);
  const placeKeys = [...new Set([neighborhoodKey, ...fromLocation, ...fromNamed, ...fromQuery].filter(Boolean))];
  const subjectKeys = ideaLibraryStrongTokens(ideaLibraryTokens(`${title} ${summary}`))
    .filter((token) => !placeKeys.includes(token) && !neighborhoodTokens.includes(token));
  return {
    placeKeys,
    subjectKeys,
    neighborhoodKey,
    neighborhoodSubjectKeys,
    scanKeys: [...new Set([...placeKeys, ...subjectKeys])],
  };
}

const IDEA_LIBRARY_GENERIC_PLACE_TOKENS = new Set([
  "york", "nyc", "manhattan", "brooklyn", "queens", "bronx",
  "chicago", "miami", "angeles",
]);

// These words describe thousands of unrelated places. When an Idea also has
// a distinctive place key (for example `coney` or `dumbo`), a generic token
// must never be enough to make a library asset a high-confidence match.
const IDEA_LIBRARY_AMBIGUOUS_PLACE_TOKENS = new Set([
  "island", "boardwalk", "bridge", "park", "square", "station", "street",
  "avenue", "waterfront", "beach", "pier", "market", "museum", "center",
]);

/** Airtable FIND keys: place anchors plus brand/transit subjects from the title.
 * A neighborhood such as Tribeca must not be crowded out by "New York". */
export function ideaLibraryFilterKeys(placeKeys = [], subjectKeys = []) {
  const brands = (subjectKeys || []).filter((token) => IDEA_LIBRARY_BRAND_SUBJECTS.has(token));
  const distinctive = (subjectKeys || []).filter((token) => IDEA_LIBRARY_DISTINCTIVE_SUBJECTS.has(token));
  const keys = ((placeKeys || []).length || brands.length)
    ? [...new Set([...(placeKeys || []), ...brands, ...distinctive])]
    : [...new Set(subjectKeys || [])];
  const specific = keys.filter((token) => !IDEA_LIBRARY_GENERIC_PLACE_TOKENS.has(token));
  return specific.length ? specific : keys;
}

export function rankIdeaLibraryFields({
  location = "",
  name = "",
  haystack = "",
  placeKeys = [],
  subjectKeys = [],
  neighborhoodKey = "",
  neighborhoodSubjectKeys = [],
  strongIdeaTokens = [],
  ideaTokens = [],
  queryTokens = [],
  today = "",
  intakeDate = "",
} = {}) {
  if (queryTokens.length && !queryTokens.some((token) => ideaLibrarySearchHit(haystack, token))) {
    return null;
  }
  const directPlaceKeys = (placeKeys || []).filter(token => token !== neighborhoodKey);
  const distinctivePlaceKeys = directPlaceKeys.filter((token) =>
    !IDEA_LIBRARY_GENERIC_PLACE_TOKENS.has(token)
    && !IDEA_LIBRARY_AMBIGUOUS_PLACE_TOKENS.has(token)
  );
  const anchorPlaceKeys = distinctivePlaceKeys.length ? distinctivePlaceKeys : directPlaceKeys;
  const locationPlaceHits = ideaLibraryFieldHits(location, anchorPlaceKeys);
  const namePlaceHits = ideaLibraryFieldHits(name, anchorPlaceKeys);
  const locationSubjectHits = ideaLibraryFieldHits(location, subjectKeys);
  const nameSubjectHits = ideaLibraryFieldHits(name, subjectKeys);
  const haySubjectHits = ideaLibraryFieldHits(haystack, subjectKeys);
  const areaAnchor = ideaLibraryNeighborhoodAnchor({ neighborhoodKey, neighborhoodSubjectKeys, location, name, haystack });
  const placeAnchor = locationPlaceHits.length > 0 || namePlaceHits.length > 0 || areaAnchor;
  if (neighborhoodKey && !placeAnchor && !queryTokens.length) return null;
  const subjectAnchor = locationSubjectHits.length > 0 || nameSubjectHits.length > 0;
  const subjectTopic = haySubjectHits.length >= 2;
  const strongOverlap = strongIdeaTokens.filter((token) =>
    ideaLibraryTokenForms(token).some((form) => ideaLibraryHasToken(haystack, form))
  ).length;
  const weakOverlap = ideaTokens.filter((token) => ideaLibraryHasToken(haystack, token)).length;
  const intakeToday = Boolean(today) && String(intakeDate || "") === today;
  const reasons = [];
  if (areaAnchor) reasons.push(`neighborhood_subject:${neighborhoodKey}`);
  if (locationPlaceHits.length) reasons.push(`location:${locationPlaceHits[0]}`);
  if (namePlaceHits.length) reasons.push(`asset_name:${namePlaceHits[0]}`);
  if (locationSubjectHits.length) reasons.push(`location_subject:${locationSubjectHits[0]}`);
  if (nameSubjectHits.length) reasons.push(`asset_name:${nameSubjectHits[0]}`);
  if (subjectTopic) reasons.push(`subject:${haySubjectHits.slice(0, 2).join("+")}`);
  if (intakeToday && (placeAnchor || subjectAnchor || subjectTopic)) reasons.push("intake_today");

  let confidence = "none";
  if (placeAnchor || subjectAnchor || subjectTopic) confidence = "high";
  else if (haySubjectHits.length === 1 || strongOverlap >= 2) confidence = "medium";
  else if (strongOverlap >= 1 || haySubjectHits.length === 1) confidence = "low";

  if (!queryTokens.length && confidence !== "high") return null;
  if (queryTokens.length && confidence === "none") {
    confidence = "low";
    reasons.push("search_hit");
  }

  const score = (areaAnchor ? 35 : 0) + (locationPlaceHits.length ? 40 : 0)
    + (namePlaceHits.length ? 30 : 0)
    + (subjectAnchor ? 30 : 0)
    + (subjectTopic ? 25 : 0)
    + (haySubjectHits.length === 1 && !subjectAnchor ? 8 : 0)
    + strongOverlap * 4
    + weakOverlap
    + (intakeToday && confidence === "high" ? 2 : 0);

  return {
    score,
    confidence,
    match_reasons: reasons,
    preselected: confidence === "high",
  };
}

/** A provenance rejection is per-file, not permission to bypass the safety gate. */
export function photoMatchSkippableOverlayReview(error) {
  return Number(error?.status) === 422
    && /Asset held for third-party overlay review/i.test(String(error?.message || ""));
}

export const IDEA_PHOTO_WAIT_TYPES = new Set(["Carousel", "Photo Set", "Feed Post"]);

export const IDEA_AUTO_LISTEN_TYPES = ["Carousel", "Photo Set", "Feed Post", "Vertical Short Video"];

const IDEA_AUTO_LISTEN_FORMAT_MAP = {
  "Carousel": "Carousel",
  "Photo Set": "Photo Set",
  "Feed Post": "Feed Post",
  "Vertical Short Video": "Vertical Short Video",
  "Story": "Feed Post",
  "Thread": "Feed Post",
  "Text Post": "Feed Post",
  "Event / Flyer Post": "Feed Post",
  "Thumbnail / Promo Still": "Feed Post",
  "Longform Video": "Vertical Short Video",
};

export function ideaAutoListenContentType({ productionContentType, suggestedFormats } = {}) {
  const configured = String(productionContentType || "").trim();
  if (IDEA_AUTO_LISTEN_TYPES.includes(configured)) return configured;
  if (IDEA_AUTO_LISTEN_FORMAT_MAP[configured]) return IDEA_AUTO_LISTEN_FORMAT_MAP[configured];
  const formats = Array.isArray(suggestedFormats) ? suggestedFormats : [];
  for (const raw of formats) {
    const value = String(raw || "").trim();
    if (IDEA_AUTO_LISTEN_TYPES.includes(value)) return value;
    if (IDEA_AUTO_LISTEN_FORMAT_MAP[value]) return IDEA_AUTO_LISTEN_FORMAT_MAP[value];
  }
  return "Carousel";
}

/**
 * Choose a bounded, fair photo-wait cron slice from a lightweight scan of
 * waiting ideas. The old Airtable limit=8 repeatedly returned the same first
 * rows and starved newly uploaded matching photos for ideas farther down.
 * Never-scanned ideas go first; thereafter use the oldest successful scan.
 * Ignore temporary Manage Idea pauses without changing the operator's picks.
 */
export function prioritizeWaitingIdeaPhotoScans(records, { limit = 8, nowMs = Date.now() } = {}) {
  const quota = Math.max(1, Math.floor(Number(limit) || 8));
  const lastScan = (row) => {
    const raw = row?.fields?.Studio_Photo_Match_JSON;
    if (!raw) return 0;
    try {
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      const ms = Date.parse(String(parsed?.evaluated_at || parsed?.last_attempted_at || ""));
      return Number.isFinite(ms) ? ms : 0;
    } catch {
      return 0;
    }
  };
  return [...(records || [])]
    .filter((row) => row?.id && !ideaManagePhotoPauseActive(row?.fields?.Production_Config_Notes, nowMs))
    .sort((a, b) => {
      const last = lastScan(a) - lastScan(b);
      if (last) return last;
      // Prefer newly uploaded ideas in a never-scanned tie, while a successful
      // scan always rotates them behind unscanned rows on the next tick.
      const created = String(b.createdTime || "").localeCompare(String(a.createdTime || ""));
      return created || String(a.id).localeCompare(String(b.id));
    })
    .slice(0, quota);
}

/**
 * Fair, bounded scan across every connected content profile. The old
 * global oldest-two query let a broken Idea/profile hold the same two slots
 * forever, starving Chicago/Miami while New York recovered.
 * No fixed city names or profile IDs appear in this selector.
 */
export function selectProfileFairIdeaPhotoCandidates(records, {
  limit = 2, rotation = 0, nowMs = Date.now(),
} = {}) {
  const quota = Math.max(1, Math.min(20, Math.floor(Number(limit) || 2)));
  const byProfile = new Map();
  for (const row of records || []) {
    if (!row?.id || ideaManagePhotoPauseActive(row.fields?.Production_Config_Notes, nowMs)) continue;
    const link = row.fields?.Content_Profile;
    const profileId = String(Array.isArray(link) ? link[0] || "" : link || "").trim();
    // An unscoped Idea needs explicit operator assignment, never infer a city.
    if (!profileId) continue;
    if (!byProfile.has(profileId)) byProfile.set(profileId, []);
    byProfile.get(profileId).push(row);
  }
  const lastAttemptMs = (row) => {
    try {
      const raw = row.fields?.Studio_Photo_Match_JSON;
      const data = typeof raw === "string" ? JSON.parse(raw) : raw;
      return Date.parse(String(data?.evaluated_at || "")) || 0;
    } catch { return 0; }
  };
  const profiles = [...byProfile.keys()].sort();
  for (const group of byProfile.values()) {
    group.sort((a, b) => lastAttemptMs(a) - lastAttemptMs(b)
      || String(a.createdTime || "").localeCompare(String(b.createdTime || ""))
      || a.id.localeCompare(b.id));
  }
  if (!profiles.length) return [];
  const offset = ((Math.trunc(Number(rotation) || 0) % profiles.length) + profiles.length) % profiles.length;
  const ordered = [...profiles.slice(offset), ...profiles.slice(0, offset)];
  const selected = [];
  while (selected.length < quota) {
    let progressed = false;
    for (const profile of ordered) {
      const next = byProfile.get(profile).shift();
      if (!next) continue;
      selected.push(next);
      progressed = true;
      if (selected.length >= quota) break;
    }
    if (!progressed) break;
  }
  return selected;
}

/**
 * An Idea from the new Studio that still needs the user's tick (#6221). Until
 * then nothing may attach photos to it or open a Production request, because
 * approval refuses an Idea that already has one. The tick changes the typed
 * mode to automatic, which ends the wait.
 */
export function ideaWaitsForTick(fields = {}) {
  return fields.Studio_Waits_For_Tick === true && fields.Studio_Production_Mode === "manual";
}

/**
 * Explore describes asset sourcing, not production authorization.
 * A canonical ordinary Idea explicitly captured as automatic can use the
 * existing discovery/admission lifecycle without a separate Idea approval.
 * Unclassified legacy Explore rows retain the old guard until reconciled;
 * explicit Manual Production, holds, selected-media revision, profile
 * eligibility and final Factory approval are independently enforced.
 */
export function exploreIdeaNeedsApproval({
  sourcingMode = "", candidateStatus = "", productionMode = null, productionSource = null,
} = {}) {
  if (productionMode === "automatic" && productionSource === "idea") return false;
  return String(sourcingMode || "").trim().toLowerCase() === "explore"
    && String(candidateStatus || "").trim().toLowerCase() !== "approved";
}

// A verified intersection may be a suggested shooting anchor rather than a
// required landmark. Keep the exceptions keyed by geographic alias, not Idea
// ID. Add new aliases only with classified-location evidence and regression
// fixtures; arbitrary streets/landmarks must not fall back to their area.
const IDEA_NEIGHBORHOOD_INTERSECTION_ALIASES = new Map([
  ["wilshire and normandie", { neighborhood: "koreatown", market: "los angeles", streets: ["wilshire", "normandie"] }],
  ["wilshire normandie", { neighborhood: "koreatown", market: "los angeles", streets: ["wilshire", "normandie"] }],
]);

function broaderIntersectionBriefMatches(idea, asset, target, normalize) {
  const alias = IDEA_NEIGHBORHOOD_INTERSECTION_ALIASES.get(target);
  if (!alias || normalize(idea.Neighborhood_or_Area) !== alias.neighborhood ||
      String(idea.Asset_Sourcing_Mode || "").toLowerCase() !== "existing" ||
      Number(idea.Required_New_Image_Count || 0) > 0 || idea.Initiative) return false;
  const title = normalize(idea.Candidate_Title);
  const summary = normalize(idea.Idea_Summary);
  // The editorial brief must expressly be about the whole area. Any mention
  // of the specific streets/intersection in editorial requirements wins.
  const editorial = normalize([idea.Candidate_Title, idea.Idea_Summary,
    idea.Required_Assets, idea.Suggested_Visuals, idea.Production_Notes].join(" "));
  if (!ideaLibraryHasToken(title + " " + summary, alias.neighborhood) ||
      alias.streets.some(street => ideaLibraryHasToken(editorial, street)) ||
      /\b(intersection|corner|junction|crossroads)\b/.test(editorial)) return false;
  // Require the same exact profile as well as actual classified locality,
  // even if a library-wide search is enabled. Names alone are not geography.
  const ip = idea.Content_Profile, ap = asset.Content_Profile;
  if (!Array.isArray(ip) || ip.length !== 1 || !ip[0] ||
      !Array.isArray(ap) || ap.length !== 1 || ip[0] !== ap[0] ||
      asset.Media_Class !== "Image" || asset.Asset_Role !== "Raw Photo" ||
      asset.Classification_Status !== "Classified" || asset.Rights_Status !== "Owned") return false;
  const location = normalize(asset.Location);
  if (!ideaLibraryHasToken(location, alias.market) ||
      !ideaLibraryHasToken(location, alias.neighborhood)) return false;
  const { neighborhoodKey, neighborhoodSubjectKeys } =
    ideaLibraryNeighborhoodContext(idea.Primary_Location, idea.Neighborhood_or_Area,
      idea.Candidate_Title, idea.Idea_Summary);
  if (!neighborhoodKey || !neighborhoodSubjectKeys.length) return false;
  const subjectEvidence = normalize([asset.Asset_Description, asset.Description,
    asset.Visible_Subjects, asset.AI_Tags, asset.Time_Of_Day].join(" "));
  return ideaLibraryNeighborhoodAnchor({ neighborhoodKey, neighborhoodSubjectKeys,
    location, name: "", haystack: subjectEvidence });
}

// A named-place acquisition brief requires the actual municipality or neighborhood,
// not generic words from its checklist or another idea in the same profile.
// Reconcile city-qualified landmark names with catalog neighborhood labels.
// A broader neighborhood alone is never evidence of the requested landmark.
export function existingLandmarkEvidence(idea={},asset={}) {
  if(idea.Asset_Sourcing_Mode!=="existing" || idea.Studio_Production_Mode!=="automatic" ||
     idea.Studio_Production_Source!=="idea" || idea.Production_Content_Type!=="Vertical Short Video" ||
     idea.Initiative==="Shining Beyond Downtown")return false;
  const norm=v=>String(v||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  const parts=v=>String(v||"").split(",").map(norm);
  const [site,city,...suffix]=parts(idea.Primary_Location);
  const [area,town,...tail]=parts(asset.Location);
  if(!site||!city||!area||city!==town||!["los angeles","chicago","miami","new york","new york city"].includes(city))return false;
  const states={"los angeles":["ca","california"],chicago:["il","illinois"],miami:["fl","florida"]}[city]||["ny","new york"];
  if([...suffix,...tail].some(s=>![...states,"usa","us","united states"].includes(s)))return false;
  if(site===area)return true;
  if(area.split(" ").length<2 || !site.startsWith(area+" ") || !["lake","pier","beach","fountain","museum","garden","gardens"].includes(site.slice(area.length+1)))return false;
  const desc=norm(asset.Asset_Description);
  return (" "+desc+" ").includes(" "+site+" ") && !/\b(?:not|near|nearby|unlike|outside|towards?|without)\b/.test(desc);
}

// Existing narrated selection, discovery counts and the later qualification
// must apply the same location predicate. Keep the existing downstream
// whole-component token/landmark policy; a city suffix is not a mismatch.
// This does not authorize assets, relax acquisition, or bypass high confidence.
export function existingNarratedPhotoLocationMatches(ideaFields = {}, assetFields = {}) {
  const locality = v => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const target = locality(ideaFields.Primary_Location);
  // A structured locality must be compared to the catalog's structured
  // locality, not to one comma-delimited component of that catalog value.
  // Allow only exact ordered locality evidence and explicit state/country
  // spelling aliases; never strip a conflicting city, county or state.
  const aliases = {ca:"california",il:"illinois",fl:"florida",ny:"new york"};
  const parts = value => {
    const result = String(value ?? "").split(",").map(locality);
    if(result.some(part=>!part))return [];
    if(result.length>1 && ["us","usa","united states","united states of america"].includes(result.at(-1)))result.pop();
    if(result.length>1 && Object.hasOwn(aliases,result.at(-1)))result[result.length-1]=aliases[result.at(-1)];
    return result;
  };
  const expected=parts(ideaFields.Primary_Location),actual=parts(assetFields.Location);
  const structuredMatch=expected.length>1&&expected.length===actual.length&&expected.every((part,i)=>part===actual[i]);
  return structuredMatch || existingLandmarkEvidence(ideaFields,assetFields) ||
    Boolean(target && String(assetFields.Location || "").split(",").some(component => ideaLibraryHasToken(locality(component),target)));
}

export function acquisitionPhotoLocationMatches(ideaFields = {}, assetFields = {}) {
  const stated = ideaStatedPlace(ideaFields.Idea_Summary);
  if (stated) return statedPlacePhotoMatches(stated, assetFields);
  // New photos were requested but no place was named: the owner assigns them.
  if (ideaAwaitsNewPhotos(ideaFields.Idea_Summary)) return false;
  const norm = value => String(value || "").normalize("NFKD").replace(/\p{M}/gu,"")
    .toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  const target = norm(String(ideaFields.Primary_Location || "").split(",")[0]);
  const components = String(assetFields.Location || "").split(",").map(norm).filter(Boolean);
  if (ideaFields.Initiative === "Shining Beyond Downtown") {
    return Boolean(target && components.length && components.includes(target));
  }
  // Fuzzy ranking is a discovery aid, not geographic proof. A structured
  // location brief needs its distinctive place in the classified Location.
  // Never count a generic overlap (center, murals, park, island) as proof.
  // Leave citywide/topic-only and explicit multi-location briefs to their
  // existing subject matching path; do not narrow manual library search.
  if (!target || /\b(city\s*wide|multiple locations|various locations|throughout|across)\b/.test(target)) return true;
  const cityOnly = new Set(["chicago","los angeles","miami","miami beach","new york","new york city","nyc","manhattan","brooklyn","queens","bronx"]);
  if (cityOnly.has(target)) return true;
  const geographic = target.split(/\s+/).filter(token =>
    !["the","a","an","of","at","in","murals","mural","boardwalk","terminal"].includes(token));
  // No specific named location in a generic one-word brief.
  if (geographic.length === 0 || (geographic.length === 1 &&
      (IDEA_LIBRARY_AMBIGUOUS_PLACE_TOKENS.has(geographic[0]) || IDEA_LIBRARY_WEAK_TOKENS.has(geographic[0])))) return true;
  // "Chicago, River North" holds both words of "Chicago River" but is a district.
  const joined = components.join(" ");
  const location = geographic.includes("north") ? joined : joined.replace(/\briver north\b/g, " ");
  const subject = norm([assetFields["Asset Name"], assetFields.Asset_Description, assetFields.Description, assetFields.Location].join(" "));
  const title = norm(ideaFields.Candidate_Title);
  const brief = norm([ideaFields.Candidate_Title, ideaFields.Idea_Summary].join(" "));
  // The Pilsen neighborhood mural brief is broader than its suggested 16th
  // Street anchor. A street-specific title/summary still needs street evidence.
  const neighborhoodMural = target === "16th street murals" &&
    norm(ideaFields.Neighborhood_or_Area) === "pilsen" &&
    /\bpilsen\b/.test(title) && /\bmurals?\b/.test(brief) &&
    !/\b(16th|sixteenth|street|avenue|block|intersection)\b/.test(brief) &&
    components.includes("pilsen") && components.every(x=>["pilsen","chicago","illinois","il","usa","united states"].includes(x));
  const matchesPlace = geographic.every(token => ideaLibraryHasToken(location, token));
  if (!matchesPlace && !neighborhoodMural && !existingLandmarkEvidence(ideaFields,assetFields) &&
      !broaderIntersectionBriefMatches(ideaFields, assetFields, target, norm)) return false;
  if (/\bmurals?\b/.test(target) && !ideaLibraryFieldHits(subject, ["mural"]).length) return false;
  // Generic Cultural Center photography is not evidence of the dome itself.
  if (target === "chicago cultural center" && /\btiffany dome\b/.test(title) &&
      !/\bdome\b/.test(subject)) return false;
  return true;
}

export const selectLegacyIdeaListenerCandidates = selectProfileFairIdeaPhotoCandidates;

export function ideaPhotoWaitApplies(input = {}) {
  const contentType = String(input.content_type || "").trim();
  const mode = String(input.carousel_slide_count_mode || "").trim();
  const imageMode = String(input.carousel_image_mode || "").trim();
  return IDEA_PHOTO_WAIT_TYPES.has(contentType)
    && mode === "Target range"
    && imageMode !== "Make AI Generated";
}

export function sortHighConfidenceMatches(matches) {
  return [...(matches || [])]
    .filter((row) => String(row?.confidence || "") === "high" && row?.id)
    .sort((a, b) => {
      const dateA = String(a.intake_date || "");
      const dateB = String(b.intake_date || "");
      if (dateA !== dateB) return dateB.localeCompare(dateA);
      const scoreDiff = Number(b.score || 0) - Number(a.score || 0);
      if (scoreDiff) return scoreDiff;
      return String(a.id).localeCompare(String(b.id));
    });
}

export function selectMatchedPhotos({ matches, min, max, pendingBatchIds, force = false } = {}) {
  const floor = Math.max(1, Number(min) || 0);
  const cap = Math.max(floor, Number(max) || floor);
  const high = sortHighConfidenceMatches(matches);
  const pending = new Set(Array.isArray(pendingBatchIds) ? pendingBatchIds.filter(Boolean) : []);
  if (high.length < floor) {
    return { action: "wait", high_count: high.length, selected: [], reason: "below_min" };
  }
  // A still-classifying intake batch must not block older, already usable
  // assets. Only exclude photos belonging to an unfinished batch.
  const usable = force ? high : high.filter(
    row => !row.intake_batch_id || !pending.has(row.intake_batch_id)
  );
  if (usable.length < floor) {
    return { action: "wait_batch", high_count: high.length, usable_count: usable.length,
      selected: [], reason: "intake_batch_in_progress" };
  }
  return {
    action: "ready",
    high_count: high.length,
    usable_count: usable.length,
    selected: usable.slice(0, cap),
    reason: usable.length < high.length
      ? "min_met_from_completed_intake" : "min_met_take_all_up_to_max",
  };
}

export const IDEA_MANAGE_PHOTO_PAUSE_RE = /^ez-photo-manage-pause=([^\n]+)$/im;

export function ideaManagePhotoPauseUntil(notes) {
  const match = ideaMachineNoteLines(notes).join("\n").match(IDEA_MANAGE_PHOTO_PAUSE_RE);
  if (!match) return null;
  const ms = Date.parse(String(match[1] || "").trim());
  return Number.isFinite(ms) ? ms : null;
}

export function ideaManagePhotoPauseActive(notes, nowMs = Date.now()) {
  const until = ideaManagePhotoPauseUntil(notes);
  return Number.isFinite(until) && until > nowMs;
}

const STORY_FIRST_NOTE_LINE = /^\s*\[story-first\.1\]\s*/;
const IDEA_NOTES_FIELD_MAX = 100000;

function partitionStoryFirstNotes(notes) {
  const story = [];
  const rest = [];
  for (const line of String(notes || "").split(/\r?\n/)) {
    if (STORY_FIRST_NOTE_LINE.test(line)) story.push(line);
    else rest.push(line);
  }
  return { story, rest };
}

function joinOperatorNotesWithStory(head, storyLines, headMax = 3000) {
  const story = storyLines.map((line) => String(line || "").trim()).filter(Boolean).join("\n");
  const clipped = String(head || "").slice(0, headMax);
  const combined = [clipped, story].filter(Boolean).join("\n");
  if (combined.length <= IDEA_NOTES_FIELD_MAX) return combined;
  const budget = Math.max(0, IDEA_NOTES_FIELD_MAX - (story ? story.length + 1 : 0));
  return [clipped.slice(0, budget), story].filter(Boolean).join("\n");
}

export function withIdeaManagePhotoPause(notes, { nowMs = Date.now(), ttlMinutes = 30 } = {}) {
  const until = new Date(nowMs + Math.max(5, Number(ttlMinutes) || 30) * 60 * 1000).toISOString();
  const token = `ez-photo-manage-pause=${until}`;
  const { story, rest } = partitionStoryFirstNotes(notes);
  const lines = rest.filter((line) => !IDEA_MANAGE_PHOTO_PAUSE_RE.test(line.trim()));
  const head = [token, ...lines.filter((line) => String(line || "").trim())].join("\n");
  return joinOperatorNotesWithStory(head, story);
}

export function withoutIdeaManagePhotoPause(notes) {
  return String(notes || "")
    .split(/\r?\n/)
    .filter((line) => !IDEA_MANAGE_PHOTO_PAUSE_RE.test(line.trim()))
    .join("\n")
    .trim() || null;
}

export const PHOTO_WAIT_AUTO_OFF_RE = /ez-photo-wait=off/i;

export function productionPhotoWaitAutoOff(notes) {
  return PHOTO_WAIT_AUTO_OFF_RE.test(String(notes || ""));
}

export function productionPhotoWaitRejectedIds(notes) {
  const match = String(notes || "").match(/ez-photo-reject=([^\n;]+)/i);
  if (!match) return [];
  return [...new Set(
    match[1].split(/[,\s]+/).map((value) => String(value || "").trim()).filter((id) => /^rec[A-Za-z0-9]+$/.test(id))
  )];
}

export function withProductionPhotoWaitManual(notes, rejectedIds = []) {
  // Keep ez-* tokens on their own line. Appending with "; " onto a
  // [timed-script] {...} line corrupts JSON and drops authoritative durations.
  let next = stripProductionPhotoWaitTokens(notes);
  const extras = ["ez-photo-wait=off"];
  const merged = [...new Set([
    ...productionPhotoWaitRejectedIds(String(notes || "")),
    ...rejectedIds.map((id) => String(id || "").trim()).filter((id) => /^rec[A-Za-z0-9]+$/.test(id)),
  ])];
  if (merged.length) {
    extras.push(`ez-photo-reject=${merged.join(",")}`);
  }
  if (!next) return extras.join("\n").slice(0, 10000);
  return `${next}\n${extras.join("\n")}`.slice(0, 10000);
}

/** Wait/batch ticks must not rewrite a draft the operator is already cleaning up. */
export function shouldAttachPhotoWaitAssets({ action, autoOff = false } = {}) {
  if (autoOff) return false;
  return String(action || "").trim() === "ready";
}

export function stripProductionPhotoWaitTokens(notes) {
  return String(notes || "")
    .replace(/;?\s*ez-photo-wait=off/gi, "")
    .replace(/;?\s*ez-photo-reject=[^\n;]+/gi, "")
    .replace(/;?\s*ez-ai-auto=off/gi, "")
    .replace(/^;+\s*|;+\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function productionNotesForPromotionHandoff(notes) {
  return stripProductionPhotoWaitTokens(notes).slice(0, 500);
}

export function mergeProductionRequestNotes(existing, incoming) {
  const prev = String(existing || "").trim();
  const next = incoming === undefined || incoming === null
    ? prev
    : String(incoming).trim();
  const rejected = productionPhotoWaitRejectedIds(prev);
  if (!productionPhotoWaitAutoOff(prev) && !rejected.length) return next;
  return withProductionPhotoWaitManual(stripProductionPhotoWaitTokens(next), rejected);
}

const IDEA_SAVE_CONTENT_TYPES = new Set([
  "Vertical Short Video",
  "Story",
  "Carousel",
  "Feed Post",
  "Text Post",
  "Thread",
  "Longform Video",
  "Thumbnail / Promo Still",
  "Event / Flyer Post",
  "Photo Set",
]);
const IDEA_SAVE_PLATFORMS = new Set(["Instagram", "Facebook", "TikTok", "YouTube"]);
const IDEA_SAVE_TRISTATE = new Set(["Use Profile Default", "Yes", "No"]);

function ideaSaveInt(value, min, max, label) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new Error(`${label} must be between ${min} and ${max}`);
  }
  return Math.trunc(number);
}

export const IDEA_MACHINE_NOTE_PREFIX = /^(origin|media_asset_ids|cited_trend|cluster|ez-input|ez-photo-manage-pause)=/i;

// Some legacy note writes escaped line separators inside a machine-only
// line. Decode only a separator preceding a recognized machine key; never
// unescape a human creative brief or arbitrary JSON.
function ideaMachineNoteLines(notes) {
  return String(notes || "").split(/\r?\n/).flatMap(line =>
    IDEA_MACHINE_NOTE_PREFIX.test(line.trim())
      ? line.split(/\\(?:r\\n|n)(?=(?:origin|media_asset_ids|cited_trend|cluster|ez-input|ez-photo-manage-pause)=)/i)
      : [line]);
}

export function parseIdeaMachineNotes(notes) {
  const machine = [];
  const user = [];
  for (const line of ideaMachineNoteLines(notes)) {
    if (IDEA_MACHINE_NOTE_PREFIX.test(line.trim())) machine.push(line.trim());
    else if (String(line || "").trim()) user.push(line);
  }
  return { machine, user: user.join("\n").trim() };
}

export function parseIdeaNotedMediaIds(notes) {
  const match = ideaMachineNoteLines(notes).join("\n").match(/media_asset_ids=([^\n]+)/i);
  if (!match) return [];
  return [...new Set(match[1].split(/[,\s]+/).map((value) => String(value || "").trim()).filter((id) => /^rec[A-Za-z0-9]+$/.test(id)))];
}

// A scoped candidate selection owns the pre-production media set, including
// an explicit empty set. Reject stale legacy matching/configuration snapshots
// before they can overwrite it, even if they read the Idea before selection.
export function assertCandidateSelectionWrite(prior = {}, fields = {}) {
  if (prior.Studio_Candidate_Manual_Selection !== true) return;
  const linked = value => Array.isArray(value) ? value.length > 0 : Boolean(value);
  if (linked(prior["Production Requests"]) || linked(prior["Production_Request"]) ||
      linked(prior["Content Items"]) || prior.Promoted_Content_Record_ID) return;
  const chosen = Array.isArray(prior.Studio_Matched_Media_Assets) ? prior.Studio_Matched_Media_Assets : [];
  const equal = value => Array.isArray(value) && JSON.stringify(value) === JSON.stringify(chosen);
  if ((Object.hasOwn(fields,"Studio_Matched_Media_Assets") && !equal(fields.Studio_Matched_Media_Assets)) ||
      (Object.hasOwn(fields,"Production_Config_Notes") && !equal(parseIdeaNotedMediaIds(fields.Production_Config_Notes))) ||
      ["Waiting","Ready"].includes(fields.Studio_Photo_Wait_Status) ||
      (Object.hasOwn(fields,"Studio_Photo_Match_JSON") && fields.Studio_Photo_Match_JSON != null))
    throw new Error("Explicit Idea media selection is authoritative; reload or use the candidate media selection action.");
}

export function ideaLibraryAssetIdsFromPayload(payload) {
  if (!payload || !Object.prototype.hasOwnProperty.call(payload, "library_asset_ids")) return null;
  const raw = Array.isArray(payload.library_asset_ids) ? payload.library_asset_ids : [];
  return [...new Set(raw.map((value) => String(value || "").trim()).filter((id) => /^rec[A-Za-z0-9]+$/.test(id)))];
}

export function mergeIdeaProductionNotes(existingNotes, userNotes, libraryAssetIds) {
  const parsed = parseIdeaMachineNotes(existingNotes);
  const existingStory = partitionStoryFirstNotes(parsed.user).story;
  const machine = parsed.machine.filter((line) => !/^media_asset_ids=/i.test(line));
  const ids = libraryAssetIds === null || libraryAssetIds === undefined
    ? parseIdeaNotedMediaIds(existingNotes)
    : [...libraryAssetIds];
  if (ids.length) machine.unshift(`media_asset_ids=${ids.join(",")}`);
  const incoming = userNotes === undefined ? parsed.user : String(userNotes || "").trim();
  const incomingParts = partitionStoryFirstNotes(incoming);
  const story = incomingParts.story.length ? incomingParts.story : existingStory;
  const user = incomingParts.rest.join("\n").trim();
  const head = [...machine, user].filter(Boolean).join("\n");
  return joinOperatorNotesWithStory(head, story) || null;
}

/**
 * Airtable fields for the idea drawer production form.
 * Save must persist these. The drawer used to PATCH only title/summary, then
 * reload, which cleared platforms and reset slide count to 5.
 * Absent `save_production_config` keeps title-only patches unchanged.
 * Production notes never wipe origin= / media_asset_ids= machine lines.
 */
export function ideaProductionConfigFields(payload, existingNotes = "", photoWait = {}) {
  if (!payload || payload.save_production_config !== true) return {};
  const fields = {};

  if (!Array.isArray(payload.platforms)) {
    throw new Error("Target platforms must be a list");
  }
  const platforms = [...new Set(payload.platforms.map((value) => String(value || "").trim()).filter(Boolean))];
  const unsupported = platforms.filter((platform) => !IDEA_SAVE_PLATFORMS.has(platform));
  if (unsupported.length) {
    throw new Error(`Unsupported target platforms: ${unsupported.join(", ")}`);
  }
  // Empty controls are not an instruction to erase a saved destination set.
  if (platforms.length) fields.Production_Target_Platforms = platforms;

  const contentType = String(payload.content_type || "").trim();
  if (contentType) {
    if (!IDEA_SAVE_CONTENT_TYPES.has(contentType)) {
      throw new Error("Choose a valid production content type");
    }
    fields.Production_Content_Type = contentType;
  }

  const tri = (value, field, label) => {
    if (value === undefined || value === null || String(value).trim() === "") return;
    const normalized = String(value).trim();
    if (!IDEA_SAVE_TRISTATE.has(normalized)) {
      throw new Error(`${label} must be Use Profile Default, Yes, or No`);
    }
    fields[field] = normalized;
  };
  tri(payload.include_voiceover, "Production_Include_Voiceover", "Voiceover");
  tri(payload.include_background_music, "Production_Include_Background_Music", "Background music");
  tri(payload.include_thumbnail, "Production_Include_Thumbnail", "Thumbnail");

  const stillsType = ["Photo Set", "Carousel", "Feed Post"].includes(contentType);
  if (stillsType) {
    fields.Production_Video_Duration = null;
  } else if (payload.video_duration !== undefined && payload.video_duration !== null && String(payload.video_duration).trim() !== "") {
    fields.Production_Video_Duration = ideaSaveInt(payload.video_duration, 5, 600, "Video duration");
  }

  const clipRaw = payload.video_clip_count;
  if (clipRaw !== undefined) {
    const clipText = String(clipRaw ?? "").trim();
    if (!clipText || clipText.toLowerCase() === "auto") {
      fields.Production_Video_Clip_Count = null;
    } else {
      fields.Production_Video_Clip_Count = ideaSaveInt(clipText, 1, 60, "Video clip count");
    }
  }

  fields.Voiceover_Tail_Seconds = 0;

  if (payload.carousel_slide_count !== undefined && payload.carousel_slide_count !== null && String(payload.carousel_slide_count).trim() !== "") {
    fields.Production_Carousel_Slide_Count = ideaSaveInt(payload.carousel_slide_count, 1, 20, "Slide count");
  }

  const slideMode = String(payload.carousel_slide_count_mode || "").trim();
  if (slideMode) {
    if (!["Exact", "Target range"].includes(slideMode)) {
      throw new Error("Slide count mode must be Exact or Target range");
    }
    fields.Production_Carousel_Slide_Count_Mode = slideMode;
  }

  if (payload.carousel_slide_count_min !== undefined && String(payload.carousel_slide_count_min ?? "").trim() !== "") {
    fields.Production_Carousel_Slide_Count_Min = ideaSaveInt(payload.carousel_slide_count_min, 1, 20, "Minimum photos");
  }
  if (payload.carousel_slide_count_max !== undefined && String(payload.carousel_slide_count_max ?? "").trim() !== "") {
    fields.Production_Carousel_Slide_Count_Max = ideaSaveInt(payload.carousel_slide_count_max, 1, 20, "Maximum photos");
  }
  if (
    fields.Production_Carousel_Slide_Count_Mode === "Target range"
    && fields.Production_Carousel_Slide_Count_Min
    && fields.Production_Carousel_Slide_Count_Max
    && fields.Production_Carousel_Slide_Count_Min > fields.Production_Carousel_Slide_Count_Max
  ) {
    throw new Error("Minimum photo count cannot exceed maximum");
  }

  // A settings-only save on an explicitly selected ordinary Idea cannot change its media authority.
  const preserveCandidateMedia = photoWait.preserveCandidateMedia === true && !Object.hasOwn(payload, "library_asset_ids");
  const imageModeRaw = String(payload.carousel_image_mode || "").trim();
  if (imageModeRaw) {
    const imageMode = imageModeRaw === "Wait for matching photos" ? "Manual Upload" : imageModeRaw;
    if (!["Make AI Generated", "Manual Upload"].includes(imageMode)) {
      throw new Error("Image mode must be Make AI Generated, Manual Upload, or Wait for matching photos");
    }
    fields.Production_Carousel_Image_Mode = imageMode;
    if (imageModeRaw === "Wait for matching photos" && !fields.Production_Carousel_Slide_Count_Mode) {
      fields.Production_Carousel_Slide_Count_Mode = "Target range";
    }
    if (preserveCandidateMedia) {
      // The scoped candidate media action alone owns the confirmed selection and wait state.
    } else if (imageModeRaw === "Wait for matching photos") {
      // Re-saving an already-ready photo idea must not silently put it back
      // in Listening for photos. Only re-arm the listener if the current
      // selected assets no longer satisfy the requested minimum.
      const requiredMin = fields.Production_Carousel_Slide_Count_Min
        || Number(photoWait.minimum || 1);
      const selectedCount = Array.isArray(ideaLibraryAssetIdsFromPayload(payload))
        ? ideaLibraryAssetIdsFromPayload(payload).length
        : Number(photoWait.selectedAssetCount || 0);
      const stillReady = photoWait.status === "Ready" && selectedCount >= requiredMin;
      if (!stillReady) fields.Studio_Photo_Wait_Status = "Waiting";
    } else if (imageMode === "Make AI Generated" || fields.Production_Carousel_Slide_Count_Mode === "Exact") {
      // Explicit AI/exact choices take control away from the automatic library listener.
      // AI mode also clears automatically matched library stills so requested AI quantity wins.
      fields.Studio_Photo_Wait_Status = null;
      fields.Studio_Photo_Match_JSON = null;
      if (imageMode === "Make AI Generated") {
        fields.Studio_Matched_Media_Assets = [];
      }
    }
  }

  const libraryIdsRaw = ideaLibraryAssetIdsFromPayload(payload);
  const libraryIds = preserveCandidateMedia ? null : imageModeRaw === "Make AI Generated" ? [] : libraryIdsRaw;
  if (libraryIds !== null) {
    fields.Studio_Matched_Media_Assets = libraryIds;
  }

  if (Object.prototype.hasOwnProperty.call(payload, "production_notes") || libraryIds !== null) {
    const userNotes = Object.prototype.hasOwnProperty.call(payload, "production_notes")
      ? payload.production_notes
      : undefined;
    fields.Production_Config_Notes = mergeIdeaProductionNotes(existingNotes, userNotes, libraryIds);
  }

  return fields;
}

/**
 * Quality Agent photo matching SLA evidence. Read-only classification of an
 * authoritative Idea record: never auto-clears holds, retries publications, or
 * infers missing photos when an intake is still being classified.
 */
export function ideaPhotoMatchingSlaFinding(idea, { nowMs = Date.now(), slaMs = 2 * 60 * 60 * 1000 } = {}) {
  const fields = idea?.fields || {};
  const id = String(idea?.id || "").trim();
  if (!id || String(fields.Test_Run_ID || "").trim()) return null;
  const status = String(fields.Candidate_Status || "").trim();
  if (["On Hold", "Rejected", "Promoted", "Deleted", "Expired"].includes(status)) return null;
  if (String(fields.Promoted_Content_Record_ID || "").trim()
      || (Array.isArray(fields["Content Items"]) && fields["Content Items"].length)) return null;
  if (ideaManagePhotoPauseActive(fields.Production_Config_Notes, nowMs)) return null;
  const createdAt = Date.parse(String(fields.Create_Date || idea.createdTime || ""));
  if (!Number.isFinite(createdAt) || nowMs - createdAt < slaMs) return null;
  const wait = String(fields.Studio_Photo_Wait_Status || "").trim();
  if (wait === "Not Needed") return null;
  let match = {};
  try { match = JSON.parse(String(fields.Studio_Photo_Match_JSON || "{}")); } catch {}
  const lastAttempt = Date.parse(String(match.evaluated_at || match.last_attempted_at || ""));
  const stale = !Number.isFinite(lastAttempt) || nowMs - lastAttempt >= slaMs;
  let kind = null;
  if (!wait && stale) kind = "idea_photo_never_scanned";
  else if (wait === "Waiting" && stale) kind = "idea_photo_match_stale";
  else if (wait === "Ready" && !Array.isArray(fields["Production Requests"])) kind = "idea_photo_ready_no_handoff";
  else if (wait === "Ready" && !fields["Production Requests"]?.length) kind = "idea_photo_ready_no_handoff";
  return kind ? {
    kind, idea_id: id,
    profile_id: Array.isArray(fields.Content_Profile) ? (fields.Content_Profile[0] || null) : null,
    created_at: new Date(createdAt).toISOString(),
    last_attempt_at: Number.isFinite(lastAttempt) ? new Date(lastAttempt).toISOString() : null,
  } : null;
}
