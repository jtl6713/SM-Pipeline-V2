import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const first=readFileSync(new URL("./worker-functions-01.mjs",import.meta.url),"utf8");
const second=readFileSync(new URL("./worker-functions-02.mjs",import.meta.url),"utf8");
function extract(source,name){
 const start=source.indexOf("export function "+name+"(");
 const asyncStart=source.indexOf("export async function "+name+"(");
 const i=start>=0?start:asyncStart;
 assert.ok(i>=0,name);
 const end=source.indexOf("/*__STUDIO_WORKER_END:"+name+"__*/",i);
 assert.ok(end>i,name);
 return source.slice(i,end).replace(/^export /,"");
}
const names=["item4QueueStatus","item4QueueMediaAssetId","item4QueueDriveFileId","item4QueueRowHasAuthority","item4QueueRowCountsReady","item4QueueErrorIsTransient","item4RequeueTransientVariantFailures","item4RequeueFailedVariantsForHeal"];
const functions=names.map(n=>extract(first,n)).join("\n");
const writes=[];
const ctx={f:(r,k)=>r.fields[k],arrayOrEmpty:v=>Array.isArray(v)?v:[],console,ITEM4_VARIANT_QUEUE_TABLE:"queue",airtableFetch:async(...args)=>{writes.push(args);return null;}};
const api=runInNewContext(functions+"\n({"+names.join(",")+"})",ctx);
const row=(status,ratio="4:5",drive="d",media="m")=>({id:"recTest",fields:{Asset_Kind:"Platform Variant",Aspect_Ratio:ratio,Transfer_Status:status,Drive_File_ID:drive,Media_Asset_Record_ID:media,Error_Message:"timeout"}});
test("4:5 cannot be counted or healed Ready solely from saved IDs",()=>{
 for(const s of ["Pending","Processing","Drive Uploaded","Error","Failed"])assert.equal(api.item4QueueRowCountsReady(row(s)),false,s);
 assert.equal(api.item4QueueRowCountsReady(row("Ready")),true);
 assert.equal(api.item4QueueRowCountsReady(row("Ready","4:5","", "m")),false);
 assert.equal(api.item4QueueRowCountsReady(row("Ready","4:5","d","")),false);
 assert.equal(api.item4QueueRowCountsReady(row("Processing","9:16")),true);
});
test("existing partial or complete 4:5 artifact never requeues via Worker fallback",async()=>{
 for(const n of ["item4RequeueTransientVariantFailures","item4RequeueFailedVariantsForHeal"]){
   writes.length=0;
   const rows=[row("Error"),row("Error","4:5","","m"),row("Failed","4:5","d","")];
   const result=await api[n]({},rows);
   assert.equal(writes.length,0);
   assert.deepEqual(Array.from(result),rows);
   await api[n]({},[row("Error","4:5","","")]);
   assert.equal(writes.length,1,"existing ordinary no-artifact retry remains available");
 }
});
test("upsert and reconcile use Runner-owned completion gate, not authority alone",()=>{
 const upsert=extract(first,"item4UpsertVariantQueue");
 assert.match(upsert,/const preserveStatus = hasAuthority \|\| existingGalleryIdentity/);
 assert.match(upsert,/hasAuthority && currentStatus !== "Ready" && !\(runnerOwnsClaims && ratio === "4:5"\)/);
 const reconcile=extract(second,"item4ReconcileVariants");
 assert.match(reconcile,/\.filter\(\(row\) => item4QueueStatus\(row\) !== "Ready" && item4QueueRowCountsReady\(row\)\)/);
 assert.match(reconcile,/&& !item4QueueRowCountsReady\(row\)/);
});
