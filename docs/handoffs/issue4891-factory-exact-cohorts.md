# #4891 Factory's exact correction cohorts

2026-12-18 Central. This is a protected-release candidate, not deployment evidence.

## Nine wrong-market narration outputs

- K-Town Neon Night C2471: 13188, 13189, 13190, 13191, 13192 (five). Published sibling 12917 is excluded.
- Little Tokyo C2493: 12977, 13154, 13155, 13156 (four). Separately blocked Stories 13157/13158 are excluded. Do not reuse the prior distinct Little Tokyo package 12893.
- Corrected text is recorded in [#4891](https://github.com/jtl6713/SM-Pipeline-V2/issues/4891#issuecomment-7858213141).

Compatibility means one profile, canonical content item, voice, exact UTF-8 script hash, provider model/output format, speed and normalizer settings. One new durably confirmed provider reservation allows one TTS POST, with receipt persisted before proceeding. Existing ambiguous reservation never expires or re-arms. Read-only exact provider history is used to recover paid audio. Generate a Drive file ID, durably record it with normalized bytes/hash, then create and independently read that exact ID and its reader access. Never overwrite conflicting bytes or create a second file. A committed compatible member uses verified audio, not a fresh TTS request.

**Not deployed:** a trusted independent creative-review receipt resolver, protected Worker authorization/Runner entry point, output-local R4 binding and atomically verified Factory QA must be wired and tested before calling the candidate. The staged receipt freezes legacy fallback. Candidate SQL files under repair/sql are not automatic migrations. The callback in the unmounted runtime is a contract, not a source of trusted review credentials. No outputs corrected, generated, rerendered or approved by this implementation. 

## 26 existing held missing captions

Two targeted indexed reads (25 exact output numbers and one exact output number, projected booleans/status only) confirmed all 26 have rendered final files, thumbnail and nonempty canonical parent caption, and no observed publication. All are Ready for Review, Rendered, review status null, Not Ready, Do Not Publish=true, hold source pipeline, with blank output caption.

Exact cohort: 12914, 12915, 12916, 12919, 12922, 12926, 12928, 12933, 12934, 12935, 12938, 12939, 12999, 13000, 13001, 13002, 13003, 13004, 13005, 13009, 13011, 13012, 13013, 13014, 13015, 13016.

Presence of parent text and artifact is **not** proof of creative correctness. For each output an independent reviewer must validate actual media, narration, text, location, branding, and rights under its canonical profile. The candidate exact caption-only RPC requires the reviewed parent-caption hash, unchanged artifact fingerprint, exact output/profile/content, CAS stamp, pipeline fanout hold provenance, no provider admission or active claims, and an authoritative independent reviewer receipt. It copies only an independently accepted parent caption; update only output_caption and updated_at, preserve holds, statuses, artifacts, metadata bag, siblings, and parents. For mismatched copy/visuals/narration defer to isolated creative repair. Never rerender or create narration just because the caption is blank. No actual output approval or release, and no direct SQL production update. An independent Factory reviewer must verify after the correction.

## Database budget

No idle discovery, no wide payload reads, no polling. Audio: new compatible group 8 exact compact RPCs (reserve + receipt and 3 phase transitions/readbacks); already committed 2. Each invocation 1..9 explicit UUIDs; 26 held captions use exact indexed per-output CAS only after review, two compact RPCs per eligible mutation (apply and verification), resumable receipts. All provider requests are exact and evidence-first. Source review may read only explicit exact package/owned artifact identities; budget and production egress measurements are still required before protected activation. Neither candidate starts a competing agent or schedules an hourly sweep.

## Permanent prevention and existing QA lane

Source diagnosis (not a proven replay for each historical row): platformOutputSeedFields in worker-functions-02.mjs seeds output caption from requested/parent copy at creation, possibly before parent copy is generated. item4WriteStudioPostCaption has a best-effort output backfill, but both it and item4EnsureStudioPostCaption return early if existing parent caption is valid. A failed backfill can therefore remain unreconciled. studioEnsureOutputCaption in worker-functions-03.mjs runs on the publish path, too late for these held Factory outputs. Reconcile the already-authorized exact output family atomically at the caption handoff, preserve explicit output copy and all holds; do not implement another publisher-side or scheduled full-table retry. Verify the actual historical lineage before labeling it confirmed root cause.

Reuse the existing signed protected Quality Agent route (quality-corrective-media-2593.mjs; QA agent service identity) for independent source and final artifact review. Its current scope is restricted to other pinned historical/active revisions, and it uses wide payload reads; extend through exact #4891 bounded projection/receipt contracts, not by broadening arbitrary URLs or allowing self-attested reviewer flags. Require separate technical versus actual audio/visual creative review, exact file/job/hash and canonical market/rights binding. 
