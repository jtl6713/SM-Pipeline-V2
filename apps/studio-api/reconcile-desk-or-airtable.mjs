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
