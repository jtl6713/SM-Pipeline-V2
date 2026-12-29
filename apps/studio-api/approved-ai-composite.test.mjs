import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("./worker-functions-01.mjs", import.meta.url), "utf8");
const fn = src.split("export function ideaLibraryRejectReason")[1].split("/*__STUDIO_WORKER_END:")[0];
const reject = Function("f","ownerOverrideReceiptCurrent","googleDriveFileId","ideaLibraryFileBytes","ITEM4_MAX_FILE_BYTES",
  "return function ideaLibraryRejectReason"+fn)((r,k)=>r[k],()=>true,r=>r.drive,()=>1,100);
const still = {Media_Class:"Image", Capture_Source:"AI Generated", Rights_Status:"Owned",
  Asset_Status:"Available", Raw_Source_Eligibility:"Not Applicable", drive:"master",
  Exclusion_Reasons:[{name:"Assembled Edit"}]};
const check = fields => reject({...still,...fields},{approvedStoryboard:true,allowVideo:true});
test("approved AI split screen keeps its master and other restrictions",()=>{
  assert.equal(check({}),null);
  for (const fields of [{Capture_Source:"Self Filmed"},{Capture_Source:null},{MIME_Type:"video/mp4"},
    {Exclusion_Reasons:"assembled edit,third party"},{Do_Not_Use:true},{Rights_Status:"Unknown"},
    {Raw_Source_Eligibility:"Ineligible"},{drive:null},{Potential_Match_Notes:"QA-ASSET-THIRD-PARTY-OVERLAY: REVIEW"}])
    assert.ok(check(fields),JSON.stringify(fields));
});

test("accepted Studio AI preview survives Supabase projection",()=>{
  const preview = {Capture_Source:null, Studio_Transfer_ID:"LIB-aipre221f0413429c4930ab626f30cd105411",
    MIME_Type:"image/png", Exclusion_Reasons:["Assembled Edit"]};
  assert.equal(check(preview),null);
  assert.ok(check({...preview, Studio_Transfer_ID:"LIB-aipre-invalid"}));
  assert.ok(check({...preview, Capture_Source:"Self Filmed"}));
  assert.ok(check({...preview, Exclusion_Reasons:["Assembled Edit","Other"]}));
});
