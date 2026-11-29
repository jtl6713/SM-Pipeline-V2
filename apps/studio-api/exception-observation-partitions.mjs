/** Audit-only partition reducer. No provider or business-row mutations. */
import { compareHomeSnapshotToExceptionCensus } from "./exception-recovery-home-parity.mjs";
import { reconcileExceptionCensus } from "./exception-recovery-counts.mjs";
export const FROZEN_CENSUS_PARTITION_ROWS = 500;
export const FROZEN_CENSUS_CLASSIFICATION_VERSION = "home-pipeline-canonical-v1";
const validId = v => /^rec[A-Za-z0-9]{14}$/.test(String(v||""));
const counterKeys = ["outputs","approved_past_due","approved_missing_date","failed","manual_action_required","held_deferred"];
const fail = reason => { throw new Error("Frozen census partition: "+reason); };
function addCounters(dst, src, keys = Object.keys(src || {})) {
  for (const key of keys) {
    const n = src?.[key];
    if (!Number.isSafeInteger(n)||n<0) fail("invalid counter "+key);
    dst[key]=(dst[key]||0)+n;
  }
}
function addGroup(dst,src) {
  if(!src||typeof src!=="object"||Array.isArray(src)) fail("missing grouped counters");
  for(const [k,v] of Object.entries(src)){
    if(["__proto__","constructor","prototype"].includes(k)) fail("invalid group");
    addCounters(dst[k]??=(Object.create(null)),v,counterKeys);
  }
}
/** Merge independently evaluated disjoint intervals, not raw database payloads. */
export function mergeFrozenCensusPartitions(parts,{observationId,observedAt,rowCount}) {
  if(!Array.isArray(parts)||!parts.length||!observationId||!Number.isSafeInteger(rowCount)||rowCount<1||rowCount>12000) fail("invalid observation manifest");
  const at=Date.parse(observedAt);
  if(!Number.isFinite(at)) fail("invalid observation clock");
  const totals={},by_profile=Object.create(null),by_platform=Object.create(null);
  const exception_items=[],overdue_provider_evidence_cases=[],overdue_recovery_lanes=Object.create(null),overdue_provider_evidence_lanes=Object.create(null);
  let start=0,unverified_remote_ids=0,home=null;
  const seen=new Set();
  for(const p of parts){
    if(p?.status!=="complete_partition"||p.observation_id!==observationId||p.classification_version!==FROZEN_CENSUS_CLASSIFICATION_VERSION||
      Date.parse(p.scan_completed_at)!==at||p.partition_start!==start||p.observation_row_count!==rowCount||
      p.source!=="supabase"||p.read_only!==true||!Array.isArray(p.coverage)||
      p.coverage.length!==Math.min(FROZEN_CENSUS_PARTITION_ROWS,rowCount-start)||
      p.source_row_count!==p.coverage.length||p.totals?.outputs!==p.coverage.length) fail("incomplete or conflicting partition");
    const ids=new Set();
    for(const [i,x] of p.coverage.entries()){
      if(x.ordinal!==start+i+1||!validId(x.record_id)||!validId(x.profile_id)||!Number.isFinite(Date.parse(x.updated_at))||seen.has(x.record_id)) fail("invalid or duplicate source revision");
      ids.add(x.record_id);seen.add(x.record_id);
    }
    for(const [items,count,truncated] of [[p.exception_items,p.exception_items_count,p.exception_items_truncated],[p.overdue_provider_evidence_cases,p.overdue_provider_evidence_count,p.overdue_provider_evidence_cases_truncated]]){
      if(truncated!==false||!Array.isArray(items)||items.length!==count||items.some(x=>!ids.has(x.record_id))||new Set(items.map(x=>x.record_id)).size!==items.length) fail("incomplete or conflicting cases");
    }
    const coveredProfiles=Object.create(null);
    const profileById=new Map();
    for(const x of p.coverage) {
      coveredProfiles[x.profile_id]=(coveredProfiles[x.profile_id]||0)+1;
      profileById.set(x.record_id,x.profile_id);
    }
    for(const item of [...p.exception_items,...p.overdue_provider_evidence_cases]){
      if(item.profile_id!==profileById.get(item.record_id)) fail("case profile identity mismatch");
    }
    for(const key of counterKeys){
      const expected=p.totals[key];
      if(!Number.isSafeInteger(expected)||expected<0||expected>p.coverage.length) fail("invalid partition total "+key);
      for(const groups of [p.by_profile,p.by_platform]){
        if(!groups||typeof groups!=="object"||Array.isArray(groups)) fail("missing grouped counters");
        let sum=0;
        for(const group of Object.values(groups)){
          const n=group?.[key];
          if(!Number.isSafeInteger(n)||n<0||n>group.outputs) fail("invalid grouped counter "+key);
          sum+=n;
        }
        if(sum!==expected) fail("grouped total mismatch "+key);
      }
    }
    for(const key of ["approved_past_due","approved_missing_date","failed","held_deferred"]){
      const matching=p.exception_items.filter(item=>Array.isArray(item.categories)&&item.categories.includes(key));
      if(matching.length!==p.totals[key]) fail("case count mismatch "+key);
      for(const [profile,group] of Object.entries(p.by_profile)){
        if(matching.filter(item=>item.profile_id===profile).length!==group[key]) fail("case profile count mismatch "+key);
      }
    }
    if(Object.keys(coveredProfiles).length!==Object.keys(p.by_profile||{}).length||Object.entries(coveredProfiles).some(([k,n])=>p.by_profile[k]?.outputs!==n)) fail("profile identity coverage mismatch");
    addCounters(totals,p.totals,counterKeys);addGroup(by_profile,p.by_profile);addGroup(by_platform,p.by_platform);
    addCounters(overdue_recovery_lanes,p.overdue_recovery_lanes);addCounters(overdue_provider_evidence_lanes,p.overdue_provider_evidence_lanes);
    if(!Number.isSafeInteger(p.unverified_remote_ids)||p.unverified_remote_ids<0) fail("invalid remote count");
    if(p.exception_items.filter(item=>Array.isArray(item.categories)&&item.categories.includes("remote_identity_unverified")).length!==p.unverified_remote_ids) fail("remote evidence count mismatch");
    unverified_remote_ids+=p.unverified_remote_ids;
    exception_items.push(...p.exception_items);overdue_provider_evidence_cases.push(...p.overdue_provider_evidence_cases);
    if(!p.home_snapshot||p.home_snapshot.observation_id!==observationId||Number(p.home_snapshot.at)!==at) fail("unbound Home generation");
    if(home&&JSON.stringify(home)!==JSON.stringify(p.home_snapshot)) fail("Home binding changed");
    home=p.home_snapshot;
    start+=p.coverage.length;
  }
  if(start!==rowCount||seen.size!==rowCount||totals.outputs!==rowCount||Object.keys(by_profile).length!==4) fail("source coverage incomplete");
  const census={status:"complete_census",source:"supabase",scan_completed_at:new Date(at).toISOString(),source_row_count:rowCount,
    observation_id:observationId,observation_boundary:"supabase_frozen_mvcc",classification_version:FROZEN_CENSUS_CLASSIFICATION_VERSION,
    totals,by_profile,by_platform,exception_items,exception_items_count:exception_items.length,exception_items_truncated:false,
    overdue_provider_evidence_cases,overdue_provider_evidence_count:overdue_provider_evidence_cases.length,overdue_provider_evidence_cases_truncated:false,
    unverified_remote_ids,overdue_recovery_lanes,overdue_provider_evidence_lanes,read_only:true,
    census_cache_status:"not_written_frozen_observation",partitions:parts.length};
  census.home_snapshot_comparison=compareHomeSnapshotToExceptionCensus(census,home,home,{scanAtMs:at,observationId});
  return census;
}

/** Produce ONE bounded immutable source partition. Caller authorizes the request
 * and supplies the service-role page reader; never use a live fallback. */
export async function buildFrozenCensusPartition({observation,partitionStart,pageOutputs,mapOutput}) {
  const rowCount=observation?.row_count,observedAt=observation?.observed_at,observationId=observation?.id;
  const at=Date.parse(observedAt);
  if(!observationId||!Number.isSafeInteger(rowCount)||rowCount<1||rowCount>12000||
    !Number.isFinite(at)||!Number.isSafeInteger(partitionStart)||partitionStart<0||
    partitionStart>=rowCount||partitionStart%FROZEN_CENSUS_PARTITION_ROWS!==0||
    typeof pageOutputs!=="function"||typeof mapOutput!=="function") fail("invalid partition request");
  const home=observation.home_snapshot;
  if(home?.complete!==true||home.observation_id!==observationId||Number(home.at)!==at) fail("unbound Home generation");
  const end=Math.min(partitionStart+FROZEN_CENSUS_PARTITION_ROWS,rowCount);
  const raw=[],coverage=[],seen=new Set();
  for(let start=partitionStart;start<end;){
    const limit=Math.min(100,end-start);
    const page=await pageOutputs({offset:start,limit,scope:"all"});
    if(!Array.isArray(page?.records)||!Array.isArray(page.coverage)||
      page.records.length!==limit||page.coverage.length!==limit) fail("incomplete partition page");
    const next=start+limit;
    if(next<rowCount?String(page.offset)!==String(next):page.offset!==null) fail("invalid partition page cursor");
    for(let i=0;i<limit;i++){
      const row=page.records[i],x=page.coverage[i];
      if(x?.ordinal!==start+i+1||!validId(x.record_id)||!validId(x.profile_id)||
        !Number.isFinite(Date.parse(x.updated_at))||row?.id!==x.record_id||
        row?.fields?.Content_Profile?.[0]!==x.profile_id||seen.has(x.record_id)) fail("invalid partition source identity");
      seen.add(x.record_id);
      raw.push(row);coverage.push(x);
    }
    start=next;
  }
  const counts=reconcileExceptionCensus(raw,mapOutput,{atMs:at,source:"supabase"});
  if(counts.source_row_count!==coverage.length||counts.exception_items_truncated!==false||
    counts.overdue_provider_evidence_cases_truncated!==false) fail("incomplete partition classification");
  return {...counts,status:"complete_partition",observation_id:observationId,
    classification_version:FROZEN_CENSUS_CLASSIFICATION_VERSION,partition_start:partitionStart,
    observation_row_count:rowCount,coverage,home_snapshot:home};
}
