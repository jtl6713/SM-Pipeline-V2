/** Audit-only partition reducer. No provider or business-row mutations. */
import { compareHomeSnapshotToExceptionCensus } from "./exception-recovery-home-parity.mjs";
import { reconcileExceptionCensus } from "./exception-recovery-counts.mjs";
import { classifyQualityAgentHomeBuckets } from "./quality-agent-home-parity.mjs";
export const FROZEN_OBSERVATION_SCHEMA_VERSION = "studio-exception-observation-v1";
import { classifyQualityAgentHomeBuckets } from "./quality-agent-home-parity.mjs";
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
  const seen=new Set(),coverage=[];
  for(const p of parts){
    if(p?.status!=="complete_partition"||p.observation_id!==observationId||p.schema_version!==FROZEN_OBSERVATION_SCHEMA_VERSION||p.classification_version!==FROZEN_CENSUS_CLASSIFICATION_VERSION||
      Date.parse(p.scan_completed_at)!==at||p.partition_start!==start||p.observation_row_count!==rowCount||
      p.source!=="supabase"||p.read_only!==true||!Array.isArray(p.coverage)||
      p.coverage.length!==Math.min(FROZEN_CENSUS_PARTITION_ROWS,rowCount-start)||
      p.source_row_count!==p.coverage.length||p.totals?.outputs!==p.coverage.length) fail("incomplete or conflicting partition");
    const ids=new Set();
    for(const [i,x] of p.coverage.entries()){
      if(x.ordinal!==start+i+1||!validId(x.record_id)||!validId(x.profile_id)||!Number.isFinite(Date.parse(x.updated_at))||seen.has(x.record_id)) fail("invalid or duplicate source revision");
      ids.add(x.record_id);seen.add(x.record_id);coverage.push(x);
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
  if(!Array.isArray(home?.rows)||home.rows.length!==4||new Set(home.rows.map(x=>x.id)).size!==4||home.rows.some(x=>!Object.hasOwn(by_profile,x.id))) fail("Home profile membership mismatch");
  const census={status:"complete_census",source:"supabase",scan_completed_at:new Date(at).toISOString(),source_row_count:rowCount,
    observation_id:observationId,observation_boundary:"supabase_frozen_mvcc",schema_version:FROZEN_OBSERVATION_SCHEMA_VERSION,classification_version:FROZEN_CENSUS_CLASSIFICATION_VERSION,
    totals,by_profile,by_platform,exception_items,exception_items_count:exception_items.length,exception_items_truncated:false,
    overdue_provider_evidence_cases,overdue_provider_evidence_count:overdue_provider_evidence_cases.length,overdue_provider_evidence_cases_truncated:false,
    unverified_remote_ids,overdue_recovery_lanes,overdue_provider_evidence_lanes,read_only:true,
    census_cache_status:"not_written_frozen_observation",partitions:parts.length,coverage};
  census.home_snapshot_comparison=compareHomeSnapshotToExceptionCensus(census,home,home,{scanAtMs:at,observationId});
  return census;
}

/** Page-by-page validation; only compact receipts survive each page. */
async function readFrozenPartition({observation,partitionStart,pageOutputs,mapOutput},consume) {
  const rowCount=observation?.row_count,observedAt=observation?.observed_at,observationId=observation?.id;
  const at=Date.parse(observedAt);
  if(!observationId||!Number.isSafeInteger(rowCount)||rowCount<1||rowCount>12000||
    !Number.isFinite(at)||!Number.isSafeInteger(partitionStart)||partitionStart<0||
    partitionStart>=rowCount||partitionStart%FROZEN_CENSUS_PARTITION_ROWS!==0||
    typeof pageOutputs!=="function"||typeof mapOutput!=="function") fail("invalid partition request");
  const home=observation.home_snapshot;
  if(home?.complete!==true||home.observation_id!==observationId||Number(home.at)!==at) fail("unbound Home generation");
  const end=Math.min(partitionStart+FROZEN_CENSUS_PARTITION_ROWS,rowCount);
  const coverage=[],seen=new Set();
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
      seen.add(x.record_id);coverage.push(x);
    }
    consume(page.records,at);
    start=next;
  }
  return {observation_id:observationId,classification_version:FROZEN_CENSUS_CLASSIFICATION_VERSION,
    partition_start:partitionStart,observation_row_count:rowCount,coverage,source_row_count:coverage.length,
    scan_completed_at:new Date(at).toISOString(),source:"supabase",read_only:true,home_snapshot:home};
}
/** Canonical census evaluates only one bounded page at a time. */
export async function buildFrozenCensusPartition(options) {
  const totals={},by_profile=Object.create(null),by_platform=Object.create(null);
  const exception_items=[],overdue_provider_evidence_cases=[],overdue_recovery_lanes=Object.create(null),overdue_provider_evidence_lanes=Object.create(null);
  let unverified_remote_ids=0;
  const manifest=await readFrozenPartition(options,(records,at)=>{
    const c=reconcileExceptionCensus(records,options.mapOutput,{atMs:at,source:"supabase"});
    if(c.source_row_count!==records.length||c.exception_items_truncated!==false||
      c.overdue_provider_evidence_cases_truncated!==false) fail("incomplete partition classification");
    addCounters(totals,c.totals,counterKeys);addGroup(by_profile,c.by_profile);addGroup(by_platform,c.by_platform);
    addCounters(overdue_recovery_lanes,c.overdue_recovery_lanes);addCounters(overdue_provider_evidence_lanes,c.overdue_provider_evidence_lanes);
    exception_items.push(...c.exception_items);overdue_provider_evidence_cases.push(...c.overdue_provider_evidence_cases);
    unverified_remote_ids+=c.unverified_remote_ids;
  });
  return {...manifest,status:"complete_partition",totals,by_profile,by_platform,
    exception_items,exception_items_count:exception_items.length,exception_items_truncated:false,
    overdue_provider_evidence_cases,overdue_provider_evidence_count:overdue_provider_evidence_cases.length,
    overdue_provider_evidence_cases_truncated:false,overdue_provider_evidence_lanes,overdue_recovery_lanes,unverified_remote_ids};
}
/** Independently classify every frozen row using QA's own candidate/classification path.
 * All-row scope deliberately avoids relying on a possibly incomplete SQL candidate filter. */
export async function buildFrozenQaPartition(options) {
  const items=[];
  const manifest=await readFrozenPartition(options,(records,at)=>{
    const buckets=classifyQualityAgentHomeBuckets(records,records,options.mapOutput,at);
    const byId=new Map();
    for(const category of ["failed","approved_past_due"]){
      for(const row of buckets[category]){
        const existing=byId.get(row.id)||{record_id:row.id,profile_id:row.fields.Content_Profile[0],categories:[]};
        existing.categories.push(category);byId.set(row.id,existing);
      }
    }
    items.push(...byId.values());
  });
  return {...manifest,status:"complete_qa_partition",items};
}
/** Compare every independent QA source ordinal, revision and profile to its
 * matching canonical partition before constructing the existing QA parity view. */
export function mergeFrozenQaPartitions(sourceParts,qaParts,{observationId,observedAt,rowCount}) {
  if(!Array.isArray(sourceParts)||!Array.isArray(qaParts)||sourceParts.length!==qaParts.length||
    !sourceParts.length) fail("incomplete independent QA partition set");
  const items=[],seen=new Set();
  let start=0;
  for(let n=0;n<sourceParts.length;n++){
    const p=sourceParts[n],q=qaParts[n],size=Math.min(FROZEN_CENSUS_PARTITION_ROWS,rowCount-start);
    if(p?.status!=="complete_partition"||q?.status!=="complete_qa_partition"||q.source!=="supabase"||q.read_only!==true||
      p.partition_start!==start||q.partition_start!==start||q.observation_id!==observationId||q.observation_row_count!==rowCount||
      Date.parse(q.scan_completed_at)!==Date.parse(observedAt)||q.classification_version!==FROZEN_CENSUS_CLASSIFICATION_VERSION||
      !Array.isArray(p.coverage)||!Array.isArray(q.coverage)||p.coverage.length!==size||q.coverage.length!==size||
      q.source_row_count!==size||!Array.isArray(q.items)) fail("invalid independent QA manifest");
    const profiles=new Map();
    for(let i=0;i<size;i++){
      const a=p.coverage[i],b=q.coverage[i];
      if(a.ordinal!==start+i+1||a.ordinal!==b.ordinal||a.record_id!==b.record_id||
        a.profile_id!==b.profile_id||a.updated_at!==b.updated_at||seen.has(b.record_id))
        fail("independent QA source coverage mismatch");
      seen.add(b.record_id);profiles.set(b.record_id,b.profile_id);
    }
    const ids=new Set();
    for(const item of q.items){
      if(!profiles.has(item.record_id)||profiles.get(item.record_id)!==item.profile_id||ids.has(item.record_id)||
        !Array.isArray(item.categories)||!item.categories.length||new Set(item.categories).size!==item.categories.length||
        item.categories.some(c=>!["failed","approved_past_due"].includes(c))) fail("invalid independent QA case");
      ids.add(item.record_id);items.push(item);
    }
    start+=size;
  }
  if(start!==rowCount||seen.size!==rowCount) fail("incomplete independent QA coverage");
  const metrics=Object.fromEntries(["failed","approved_past_due"].map(c=>[c,{status:"provisional",observed:items.filter(x=>x.categories.includes(c)).length}]));
  return {status:"provisional",as_of:observedAt,observation_id:observationId,classification_version:FROZEN_CENSUS_CLASSIFICATION_VERSION,
    items,metrics,source_row_count:seen.size,read_only:true};
}

/** QA executes a separate source read and classifier, never consumes census
 * classifications, live recovery actions, or live recovery ledger rows. The
 * exhaustive interval is a strict superset of either QA candidate formula. */
export async function buildFrozenQaPartition(options) {
  const {raw,coverage,at,rowCount,observationId}=await readFrozenPartition(options);
  const result=classifyQualityAgentHomeBuckets(raw,raw,options.mapOutput,at);
  const byId=new Map();
  for(const category of ["failed","approved_past_due"]){
    for(const row of result[category]){
      const existing=byId.get(row.id);
      if(existing) existing.categories.push(category);
      else byId.set(row.id,{record_id:row.id,profile_id:row.fields.Content_Profile[0],
        output_id:row.fields.Output_ID??null,platform:row.fields.Platform??null,
        categories:[category],actions_enabled:false});
    }
  }
  return {status:"complete_qa_partition",source:"supabase",read_only:true,
    schema_version:FROZEN_OBSERVATION_SCHEMA_VERSION,classification_version:FROZEN_CENSUS_CLASSIFICATION_VERSION,
    observation_id:observationId,as_of:new Date(at).toISOString(),observation_row_count:rowCount,
    partition_start:options.partitionStart,coverage,items:[...byId.values()],
    counts:{failed:result.failed.length,approved_past_due:result.approved_past_due.length}};
}

/** Reconcile exact row identity, ordinal, revision and profile before accepting
 * QA exception IDs. Equal counts alone cannot substitute for source coverage. */
export function mergeFrozenQaPartitions(parts,census) {
  if(census?.status!=="complete_census"||!Array.isArray(census.coverage)||!Array.isArray(parts)||
    census.schema_version!==FROZEN_OBSERVATION_SCHEMA_VERSION||census.classification_version!==FROZEN_CENSUS_CLASSIFICATION_VERSION||
    census.coverage.length!==census.source_row_count) fail("QA source manifest unavailable");
  const items=[],seen=new Set(),counts={failed:0,approved_past_due:0};
  let start=0;
  for(const p of parts){
    const expected=Math.min(FROZEN_CENSUS_PARTITION_ROWS,census.source_row_count-start);
    if(expected<1||p?.status!=="complete_qa_partition"||p.source!=="supabase"||p.read_only!==true||
      p.schema_version!==census.schema_version||p.classification_version!==census.classification_version||
      p.observation_id!==census.observation_id||Date.parse(p.as_of)!==Date.parse(census.scan_completed_at)||
      p.observation_row_count!==census.source_row_count||p.partition_start!==start||
      !Array.isArray(p.coverage)||p.coverage.length!==expected||!Array.isArray(p.items)) fail("incomplete QA partition");
    const ids=new Map();
    for(let i=0;i<expected;i++){
      const x=p.coverage[i],y=census.coverage[start+i];
      if(!x||!y||x.ordinal!==y.ordinal||x.record_id!==y.record_id||x.profile_id!==y.profile_id||
        x.updated_at!==y.updated_at||seen.has(x.record_id)) fail("QA source revision mismatch");
      seen.add(x.record_id);ids.set(x.record_id,x.profile_id);
    }
    const local=new Set(),observed={failed:0,approved_past_due:0};
    for(const item of p.items){
      if(!item||!ids.has(item.record_id)||ids.get(item.record_id)!==item.profile_id||local.has(item.record_id)||
        item.actions_enabled!==false||!Array.isArray(item.categories)||!item.categories.length||
        new Set(item.categories).size!==item.categories.length||item.categories.some(k=>!Object.hasOwn(counts,k))) fail("invalid QA case identity");
      local.add(item.record_id);items.push(item);
      for(const k of item.categories) observed[k]++;
    }
    for(const k of Object.keys(counts)){
      if(p.counts?.[k]!==observed[k]) fail("QA category count mismatch");
      counts[k]+=observed[k];
    }
    start+=expected;
  }
  if(start!==census.source_row_count||seen.size!==census.source_row_count) fail("QA source coverage incomplete");
  return {status:"provisional",source_of_truth:"supabase",read_only:true,
    observation_id:census.observation_id,as_of:census.scan_completed_at,
    schema_version:census.schema_version,classification_version:census.classification_version,
    items,metrics:Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,{status:"provisional",observed:v}]))};
}
