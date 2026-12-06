/**
 * Prefer Supabase desk-heal scans when SoR is supabase; fall back to Airtable formulas.
 * Keeps guarded YT/FB/carousel cron off burned Airtable list paths (#4038).
 */
export async function listReconcileDeskOrAirtable(env, {
  deskKind,
  limit,
  formula,
  sortField = null,
  sortDirection = "asc",
  listRecords,
  listSupabaseDeskHealOutputs,
  studioWriteSource,
  studioSupabaseConfigured,
}) {
  let rows = null;
  if (deskKind && studioWriteSource(env) === "supabase" && studioSupabaseConfigured(env)) {
    rows = await listSupabaseDeskHealOutputs(env, {
      kind: deskKind,
      limit,
      sortDirection,
    }).catch(() => null);
  }
  if (!Array.isArray(rows)) {
    const opts = { limit, filterFormula: formula };
    if (sortField) {
      opts.sortField = sortField;
      opts.sortDirection = sortDirection;
    }
    rows = await listRecords(env, env.AIRTABLE_OUTPUT_TABLE_ID, opts);
  }
  return rows;
}

/** Clear a fresh Publish_Next_Retry_At so past-due YT1 with CDN can pulse (2885). */
export async function clearFreshYoutubeRetryCooldown(env, row, {
  airtableFetch,
  f,
  publicUrl,
}) {
  if (!publicUrl) return;
  const dueMs = Date.parse(String(f(row, "Scheduled_Post_Date") || ""));
  const retryMs = Date.parse(String(f(row, "Publish_Next_Retry_At") || ""));
  if (!(Number.isFinite(dueMs) && dueMs <= Date.now()
      && Number.isFinite(retryMs) && retryMs > Date.now() - 15 * 60000)) return;
  try {
    await airtableFetch(env, env.AIRTABLE_OUTPUT_TABLE_ID, row.id, {
      method: "PATCH",
      body: JSON.stringify({
        fields: { Publish_Next_Retry_At: null, Publish_Retry_Eligible: true },
        typecast: true,
      }),
    });
  } catch { /* best-effort */ }
}
