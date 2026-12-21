// #5098: exact-ID reads that reuse unchanged large JSON columns ("bags").
//
// Every other column and embed is read live, in one request, together with
// the row's studio_row_version (xmin of the visible tuple; PostgREST computed
// field on platform_outputs and production_requests). A bag is reused from R2
// only when the stored copy has the same version (no UPDATE since, so the
// bytes are identical) and is under an hour old. Missing bags are fetched
// with the version; a change between the two reads, an invalid version, an
// identity problem or any storage error returns null so the caller makes its
// original single read. Rows are rebuilt in the original select order.
const BAG_REUSE_MS = 60 * 60 * 1000;
const RECORD = /^rec[A-Za-z0-9]{14}$/;
const validVersion = (v) => Number.isSafeInteger(v) && v > 0;

/** Split a PostgREST select at top-level commas (embeds stay whole). */
export function topLevelSelectFields(select) {
  const out = []; let depth = 0, start = 0;
  for (let i = 0; i < select.length; i++) {
    const ch = select[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) { out.push(select.slice(start, i)); start = i + 1; }
  }
  out.push(select.slice(start));
  return out.filter(Boolean);
}

// Output key of a select item: alias:..., embed(...), or column.
const outputKey = (item) => item.includes(":") && !item.startsWith("(") ? item.slice(0, item.indexOf(":")) : item.replace(/[!(].*$/, "");

/**
 * @returns rows (only those that exist, as the original read) or null
 */
export async function readExactRowsReusingBags({ get, table, ids, select, bags, cache, now = Date.now(), limit }) {
  if (!cache || !Array.isArray(ids) || !ids.length || ids.some((id) => !RECORD.test(id))) return null;
  const items = topLevelSelectFields(select);
  if (!bags.length || !bags.every((bag) => items.includes(bag))) return null;
  const live = items.filter((item) => !bags.includes(item));
  const filter = ids.length === 1 ? "eq." + ids[0] : "in.(" + ids.join(",") + ")";
  const rows = await get(table + "?airtable_record_id=" + filter + "&select=" + live.join(",") + ",studio_row_version&limit=" + limit);
  if (!Array.isArray(rows) || rows.length > ids.length) return null;
  const seen = new Map(), missing = [];
  for (const row of rows) {
    const id = row?.airtable_record_id;
    if (!ids.includes(id) || seen.has(id) || !validVersion(row.studio_row_version)) return null;
    const stored = await cache.load(id);
    const ok = stored && stored.schema === 1 && stored.id === id && stored.version === row.studio_row_version
      && Number.isFinite(stored.savedAt) && stored.savedAt <= now && now - stored.savedAt < BAG_REUSE_MS
      && stored.bags && bags.every((bag) => Object.hasOwn(stored.bags, bag));
    seen.set(id, ok ? stored.bags : null);
    if (!ok) missing.push(id);
  }
  if (missing.length) {
    const filter2 = missing.length === 1 ? "eq." + missing[0] : "in.(" + missing.join(",") + ")";
    const page = await get(table + "?airtable_record_id=" + filter2 + "&select=airtable_record_id,studio_row_version," + bags.join(",") + "&limit=" + missing.length);
    if (!Array.isArray(page) || page.length !== missing.length) return null;
    for (const item of page) {
      const id = item?.airtable_record_id, row = rows.find((r) => r.airtable_record_id === id);
      if (!missing.includes(id) || seen.get(id) !== null || !row || item.studio_row_version !== row.studio_row_version) return null;
      const value = Object.fromEntries(bags.map((bag) => [bag, item[bag] ?? null]));
      seen.set(id, value);
      await cache.save(id, { schema: 1, id, version: item.studio_row_version, savedAt: now, bags: value });
    }
  }
  return rows.map((row) => {
    const out = {}, stored = seen.get(row.airtable_record_id);
    for (const item of items) {
      const key = outputKey(item);
      out[key] = bags.includes(item) ? stored[item] : row[key];
    }
    return out;
  });
}
