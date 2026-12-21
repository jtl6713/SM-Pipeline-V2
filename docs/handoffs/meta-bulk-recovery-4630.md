# #4630 reusable bounded Meta repair lane

This is an operator-invoked transaction in the existing #4630 lane, not another recovery scheduler. It is installed only after the isolated Postgres fixture and repository safety checks pass. Use the protected Supabase service-role/operator SQL/RPC path; no credentials in client code, no Airtable, no provider calls, no source media transferred.

- `studio_meta_bulk_recovery_4630(p_ids integer[], p_legacy_pairs jsonb default '[]')` accepts explicit unique IDs (0–50 at a time). Empty input performs no table access. Plan/classification only by default; explicit reviewed pairs request one narrow technical repair. Do not use an inferred list or split a broad scan.
- Pair handler repairs missing canonical parent/request/output foreign keys and typed gallery aspect on old pre-provider native-gallery rows whose actual legacy reciprocal links and original preview prove exact relationship, whose authentic original submission was rejected before provider, and whose holds remain in place. No approval, schedule, status, provider identity, existing source or media changes. Every pair is an independent savepoint; lock contention and conflicts remain pending without affecting other pairs. The operator's reviewed explicit pair is required; uncertain records remain classified. Output receipt preserves original history and carries no publication authority. No general arbitrary field patch.
- New verified media must still go through existing governed native-gallery preparation, source/hash/ownership checks, correct-topic/rights QA and authentic Factory approval. Provider reconciliation continues in #2340. An approval or schedule is counted only after canonical evidence; a blocked record is never removed or marked resolved by this function.
- One call per admitted batch, expected 25–50 explicit IDs, at most 50 compact JSON result entries (roughly 10–20 KiB decoded, verify measured live); no wide rows or media bytes sent to client. An operational readback is at most one additional exact projected call; idle zero. Max 25 pair scopes, short per-row indexed PK/unique/FK/Gin queries within one database transaction, NOWAIT locks; no retry after uncertain accepted mutations. Check canonical receipts before any replay. No polling or automatic cadence; caller follows existing #2670 governor and serialized release, no overlapping repair claims. A dependency outage stops the invocation; do not resubmit blindly.
- Indexes: existing unique output_number, legacy airtable_record_id, typed request/output indexes, active slide GIN; one narrow partial reverse content-request index protects conflict check from a scan. Migration has two-second lock timeout; no automatic fallback. Use existing provider usage dashboard for billed bytes; projected/decoded bytes only are reported here. No monthly recurring overhead, no quota increase; 20 KiB per 50 batch means ~60 KiB across original 109 at that upper estimate, excluding independent diagnostics/other governed media preparation.
- First cohort: 7946,7947,8946,8948,9022,9028,9382,9601,9671,9672,9835,10200,10532,10553,10560,10561,10726,10780,10783,10794,10796,10798,10806,10807,10808. Exact CTA pair 8946/8948 independently corroborated by #5420 and direct legacy link evidence; all other cases classify only and preserve their holds or existing schedule evidence. Never count repair as scheduled.

Example protected invocation:

```sql
select public.studio_meta_bulk_recovery_4630(
  ARRAY[8946,8948,/* other reviewed IDs */ 10726],
  '[[8946,8948]]'::jsonb
);
```

For review-only use an empty pair array. Extend signatures through reviewed, isolated tests rather than deploying per-row recovery code. Successful pair is verified within the same transaction and independently read after commit. The full #4630 ledger remains separate; no bounded batch establishes global zero.
