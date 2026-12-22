// #5098: changes-only Home dashboard output scan.
//
// The Home dashboard rebuild re-read every open platform_outputs row of every
// profile (~2,300 rows x ~9 KB) every five minutes: ~37% of sampled Worker
// egress. This scan instead reads a narrow identity/version list for the same
// filtered set, reuses unchanged rows from the last scan (kept in Cloudflare R2,
// which is not Supabase egress) and fetches full columns only for rows whose
// studio_row_version changed. studio_row_version is a read-only PostgREST
// computed field (the row's xmin, migration 20261220_home_delta_row_version_5098)
// that changes on every UPDATE, so no writer has to remember it.
//
// The ownership/job embed (content_items -> production_requests -> idea) can
// change without touching the output row, so it is always re-read in the
// narrow list and overlaid on reused rows. A caller may instead pass
// ownerVersionPart: one aliased embed of the same chain carrying only each
// link's studio_row_version. The narrow list then reads those integers, a row is
// refetched when its own or any link's version changed, and the reused row's
// embed is kept as stored (it was read under the same versions).
//
// Fail-safe: any missing column, invalid cache, invalid row, ceiling or select
// change falls back to the ordinary full scan, and a full scan is forced once
// an hour regardless. The result has exactly the same shape and order as the
// full scan (airtable_record_id ascending).
//
// The forced rescan is every six hours instead when the versions cover the
// whole select: every embed in it is an ownerPart item (re-read on every scan,
// or, with ownerVersionPart, only over tables whose versions are read). Every
// computed field on platform_outputs reads only its own row, so its xmin
// changes with it. A computed-field definition change without a select change
// must bump CACHE_PREFIX.

export const DELTA_FULL_SCAN_MS = 60 * 60 * 1000;
export const DELTA_COVERED_FULL_SCAN_MS = 6 * 60 * 60 * 1000;
const CACHE_PREFIX = "studio-home-delta-5098/v1/";
const CHUNK = 100;
const VERSION = "studio_row_version";
const recordId = (v) => typeof v === "string" && /^rec[A-Za-z0-9]{14}$/.test(v);
const version = (v) => Number.isSafeInteger(v) && v >= 0;
// Witness-only eligibility. Never change the ordinary delta result or retry/scan
// because a candidate certificate is incomplete.
function topLevelFields(select) {
  let depth = 0, field = "", fields = [];
  for (const ch of select + ",") {
    if (ch === "," && depth === 0) { fields.push(field.split("(")[0].split("!")[0].split(":")[0]); field = ""; }
    else { field += ch; if (ch === "(") depth++; if (ch === ")") depth--; }
  }
  return fields.filter(Boolean);
}
function topLevelItems(select) {
  let depth = 0, item = "", items = [];
  for (const ch of select + ",") {
    if (ch === "," && depth === 0) { if (item) items.push(item); item = ""; }
    else { item += ch; if (ch === "(") depth++; if (ch === ")") depth--; }
  }
  return items;
}
const embedTables = (s) => [...s.matchAll(/(?:^|[,(:])([A-Za-z_][A-Za-z0-9_]*)(?:![A-Za-z0-9_]+)?\(/g)].map((m) => m[1]);
/** True when row and owner versions detect every change to what `select` returns. */
export function versionsCoverSelect(select, ownerPart = "", ownerVersionPart = "") {
  const owned = new Set(topLevelItems(ownerPart));
  if (!topLevelItems(select).filter((item) => item.includes("(")).every((item) => owned.has(item))) return false;
  if (!ownerVersionPart) return true;
  const versioned = new Set(embedTables(ownerVersionPart));
  return embedTables(ownerPart).every((table) => versioned.has(table));
}
function completeRows(rows, profileUuid, fields) {
  const ids = new Set();
  return rows.every(row => recordId(row?.airtable_record_id) && ownedBy(row, profileUuid)
    && !ids.has(row.airtable_record_id) && (ids.add(row.airtable_record_id), true)
    && fields.every(field => Object.hasOwn(row, field)));
}

/** Stable short key for a select string; a select change invalidates the cache. */
export function deltaSelectKey(select) {
  let h = 2166136261;
  for (let i = 0; i < select.length; i++) { h ^= select.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, "0") + ":" + select.length;
}

/**
 * R2-backed per-profile row cache. Never throws; a failure is a cache miss.
 * Each caller with a different filter/select owns its own namespace so two
 * scans never overwrite each other's cache.
 */
export function makeDashboardRowCache(env, namespace = "") {
  const bucket = env?.STUDIO_MEDIA;
  if (env?.STUDIO_HOME_DELTA_SCAN === "false" || !bucket?.get || !bucket?.put) return null;
  if (namespace && !/^[a-z0-9-]+$/.test(namespace)) throw new Error("Invalid delta cache namespace");
  const prefix = CACHE_PREFIX + (namespace ? namespace + "/" : "");
  return {
    async load(profileUuid) {
      try {
        const object = await bucket.get(prefix + profileUuid + ".json");
        return object ? JSON.parse(await object.text()) : null;
      } catch { return null; }
    },
    async save(profileUuid, data) {
      try { await bucket.put(prefix + profileUuid + ".json", JSON.stringify(data)); return true; } catch { return false; }
    },
  };
}

function stripVersion(rows, ownerVersion = "") {
  return rows.map((row) => { const { [VERSION]: _drop, ...rest } = row; if (ownerVersion) delete rest[ownerVersion]; return rest; });
}
const sameOwnerVersion = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// profileUuid null = an unscoped read (e.g. pre-due readiness); identity is then
// checked against the request instead of a profile.
const ownedBy = (row, profileUuid) => profileUuid === null || row.content_profile_id === profileUuid;

function usableCache(cached, profileUuid, cacheKey, selectKey, now, ownerVersion = "", fullScanMs = DELTA_FULL_SCAN_MS) {
  if (!cached || cached.schema !== 1 || cached.profileUuid !== cacheKey || cached.selectKey !== selectKey) return null;
  if (!Number.isFinite(cached.savedAt) || cached.savedAt > now || now - cached.savedAt >= fullScanMs) return null;
  if (!Array.isArray(cached.rows)) return null;
  const byId = new Map();
  for (const row of cached.rows) {
    if (!recordId(row?.airtable_record_id) || !ownedBy(row, profileUuid) || !version(row[VERSION]) || byId.has(row.airtable_record_id)
      || (ownerVersion && !Object.hasOwn(row, ownerVersion))) return null;
    byId.set(row.airtable_record_id, row);
  }
  return { byId, savedAt: cached.savedAt };
}

/**
 * @param scan (get, path, {profileUuid}) => rows: the caller's own paging,
 *   ordering, identity and ceiling checks; result order follows it
 * @param basePath 'platform_outputs?<scope and open filters>' without select
 * @param select the ordinary full select
 * @param ownerPart the embed fields of `select` re-read on every scan ("" if none)
 * @param ownerVersionPart optional single aliased embed of the ownerPart chain
 *   selecting only studio_row_version per link; replaces ownerPart in the
 *   narrow list (see header)
 * @param identity narrow identity columns; tables without content_profile_id
 *   pass "airtable_record_id" with profileUuid null
 * @returns {Promise<{rows:object[], mode:string, fetched:number}>}
 */
export async function scanDashboardOutputs({ get, scan, basePath, select, ownerPart, ownerVersionPart = "", profileUuid, cache, now = Date.now(), cacheKey = profileUuid, witnessEpoch = undefined, identity = "airtable_record_id,content_profile_id" }) {
  if (!/^airtable_record_id(,content_profile_id)?$/.test(identity) || (identity === "airtable_record_id" && profileUuid !== null)) throw new Error("Invalid delta identity");
  if (profileUuid !== null && typeof profileUuid !== "string") throw new Error("Invalid delta scan scope");
  if (typeof cacheKey !== "string" || !/^[A-Za-z0-9-]+$/.test(cacheKey)) throw new Error("Invalid delta cache key");
  // Only Home output projections consume witness eligibility. The shared request
  // discovery scanner keeps its existing result shape and performs no proof work.
  const homeWitness = profileUuid !== null && identity === "airtable_record_id,content_profile_id" && basePath.startsWith("platform_outputs?");
  const expectedFields = homeWitness ? topLevelFields(select) : [];
  const epochRequired=homeWitness&&witnessEpoch!==undefined;
  const validEpoch=typeof witnessEpoch==='string'&&/^[a-f0-9]{32}$/.test(witnessEpoch);
  const fullEpochOk=!epochRequired||validEpoch;
  const ownerVersionFields = ownerVersionPart ? topLevelFields(ownerVersionPart) : [];
  if (ownerVersionPart && (ownerVersionFields.length !== 1 || !ownerPart || topLevelFields(select).includes(ownerVersionFields[0]))) throw new Error("Invalid owner version part");
  const OWNER_VERSION = ownerVersionFields[0] || "";
  const versionedSelect = select + "," + VERSION + (OWNER_VERSION ? "," + ownerVersionPart : "");
  const selectKey = deltaSelectKey(OWNER_VERSION ? select + "|" + ownerVersionPart : select);
  const full = async (mode) => {
    if (cache) {
      try {
        const rows = await scan(get, basePath + "&select=" + versionedSelect, { profileUuid });
        if (rows.every((row) => version(row[VERSION]) && (!OWNER_VERSION || Object.hasOwn(row, OWNER_VERSION)))) {
          await cache.save(cacheKey, { schema: 1, profileUuid: cacheKey, selectKey, savedAt: now, rows, ...(epochRequired&&validEpoch?{witnessEpoch}:{}) });
          return { rows: stripVersion(rows, OWNER_VERSION), mode, fetched: rows.length, ...(homeWitness ? {witnessComplete: mode === "full_refresh" && fullEpochOk && completeRows(rows, profileUuid, expectedFields)} : {}) };
        }
      } catch { /* column missing or invalid: plain scan below */ }
    }
    const rows = await scan(get, basePath + "&select=" + select, { profileUuid });
    return { rows, mode: cache ? "full_unversioned" : "full_disabled", fetched: rows.length, ...(homeWitness ? {witnessComplete: !cache && fullEpochOk && completeRows(rows, profileUuid, expectedFields)} : {}) };
  };
  if (!cache) return full("full_disabled");
  const fullScanMs = versionsCoverSelect(select, ownerPart, OWNER_VERSION ? ownerVersionPart : "") ? DELTA_COVERED_FULL_SCAN_MS : DELTA_FULL_SCAN_MS;
  const cachedRaw=await cache.load(cacheKey);
  const cached = usableCache(cachedRaw, profileUuid, cacheKey, selectKey, now, OWNER_VERSION, fullScanMs);
  const deltaEpochOk=!epochRequired||(validEpoch&&cachedRaw?.witnessEpoch===witnessEpoch);
  if (!cached) return full("full_refresh");
  const cachedById = cached.byId;

  let narrow;
  try {
    const narrowOwner = OWNER_VERSION ? ownerVersionPart : ownerPart;
    narrow = await scan(get, basePath + "&select=" + identity + "," + VERSION + (narrowOwner ? "," + narrowOwner : ""), { profileUuid });
  } catch { return full("full_after_narrow_failure"); }
  if (!narrow.every((row) => version(row[VERSION]) && (!OWNER_VERSION || Object.hasOwn(row, OWNER_VERSION)))) return full("full_after_invalid_version");

  const changed = narrow.filter((row) => {
    const prior = cachedById.get(row.airtable_record_id);
    return prior?.[VERSION] !== row[VERSION] || (OWNER_VERSION && !sameOwnerVersion(prior[OWNER_VERSION], row[OWNER_VERSION]));
  }).map((row) => row.airtable_record_id);
  const changedSet = new Set(changed);
  const fetched = new Map();
  for (let i = 0; i < changed.length; i += CHUNK) {
    const ids = changed.slice(i, i + CHUNK);
    const page = await get(basePath + "&airtable_record_id=in.(" + ids.join(",") + ")&select=" + versionedSelect + "&limit=" + ids.length);
    if (!Array.isArray(page) || page.length > ids.length) throw new Error("Incomplete dashboard delta page");
    const wanted = new Set(ids);
    for (const row of page) {
      if (!wanted.has(row?.airtable_record_id) || !ownedBy(row, profileUuid) || !version(row[VERSION]) || fetched.has(row.airtable_record_id)
        || (OWNER_VERSION && !Object.hasOwn(row, OWNER_VERSION))) {
        throw new Error("Invalid dashboard delta row identity");
      }
      fetched.set(row.airtable_record_id, row);
    }
  }

  let witnessComplete = homeWitness && deltaEpochOk && completeRows(narrow, profileUuid, [...identity.split(","), VERSION, ...topLevelFields(OWNER_VERSION ? ownerVersionPart : ownerPart)]);
  const rows = [];
  for (const item of narrow) {
    const id = item.airtable_record_id;
    const fresh = fetched.get(id);
    if (changedSet.has(id) && !fresh) { witnessComplete = false; continue; } // cannot certify missing reread
    if (fresh && (fresh[VERSION] !== item[VERSION] || (OWNER_VERSION && !sameOwnerVersion(fresh[OWNER_VERSION], item[OWNER_VERSION])))) witnessComplete = false; // mixed version
    const base = fresh || cachedById.get(id);
    // Overlay the always-fresh ownership/job embed and identity from the narrow
    // read. Without an embed there is nothing to refresh, and list-only fields
    // (e.g. content_profile_id for a select that omits it) must not leak in.
    const merged = { ...base };
    if (ownerPart) for (const key of Object.keys(item)) if (key !== VERSION && key !== OWNER_VERSION) merged[key] = item[key];
    merged[VERSION] = fresh ? fresh[VERSION] : item[VERSION];
    if (OWNER_VERSION) merged[OWNER_VERSION] = fresh ? fresh[OWNER_VERSION] : item[OWNER_VERSION];
    if (homeWitness && !expectedFields.every(field => Object.hasOwn(merged, field))) witnessComplete = false;
    rows.push(merged);
  }
  // Unchanged rows need no write: extra cached rows are ignored and the embed is
  // always overlaid. savedAt is kept so the periodic full rescan still happens.
  if (fetched.size) await cache.save(cacheKey, { schema: 1, profileUuid: cacheKey, selectKey, savedAt: cached.savedAt, rows, ...(epochRequired&&deltaEpochOk?{witnessEpoch}:{}) });
  return { rows: stripVersion(rows, OWNER_VERSION), mode: "delta", fetched: fetched.size, ...(homeWitness ? {witnessComplete} : {}) };
}
