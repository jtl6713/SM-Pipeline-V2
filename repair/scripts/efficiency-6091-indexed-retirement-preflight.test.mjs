import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {validateManifest,assessIndexedEvidence,REQUIRED_SCOPES} from "./efficiency-6091-indexed-retirement-preflight.mjs";
const manifest=JSON.parse(readFileSync(new URL("../manifests/efficiency-6091-intake-candidates.json",import.meta.url)));
const truth=validateManifest(manifest);
const now=1800000000000, epoch=17;
function proof(){return {schema:1,manifestDigest:truth.digest,owner:"Efficiency Agent",fenceId:"fence_12345678901234567890",fenceEpoch:epoch,exclusiveFenceVerified:true,writerFenceVerified:true,independentCoverageVerified:true,observedAt:now-1000,expiresAt:now+1000,
 scopes:REQUIRED_SCOPES.map(scope=>({scope,complete:true,fenceEpoch:epoch,indexed:true,generation:3,writerCoverageVerified:true})),
 files:truth.candidates.map(c=>({...c,fenceEpoch:epoch,providerIdentityVerified:true,survivorIdentityVerified:true,sameParentVerified:true,revision:"revision_123456789012345",survivorRevision:"revision_123456789012346",original:false,irreplaceable:false,hold:false,scopeCounts:REQUIRED_SCOPES.map(scope=>({scope,count:0}))}))};}
test("exact initial manifest reconciles 36 distinct IDs, seven survivors, 29 redundant copies and bytes",()=>{assert.equal(truth.ids,36);assert.equal(truth.groups,7);assert.equal(truth.candidates.length,29);assert.equal(truth.bytes,12682944716);assert.equal(assessIndexedEvidence(manifest,null,now).eligible,0)});
test("missing, partial, unindexed, expired or unfenced coverage fails closed",()=>{
 for(const change of [p=>p.scopes.pop(),p=>p.scopes[0].complete=false,p=>p.scopes[2].indexed=false,p=>p.writerFenceVerified=false,p=>p.scopes[0].writerCoverageVerified=false,p=>p.expiresAt=now,p=>p.manifestDigest="a".repeat(64),p=>p.scopes[0].fenceEpoch++]){let p=proof();change(p);assert.equal(assessIndexedEvidence(manifest,p,now).eligible,0);}
});
test("all exact zero-count receipts still never grant provider deletion authority",()=>{let a=assessIndexedEvidence(manifest,proof(),now);assert.equal(a.eligible,29);assert.equal(a.bytes,12682944716);assert.equal(a.deletionAuthority,false)});
test("one live consumer or explicit hold protects only those proven candidates; incomplete result blocks everything",()=>{let p=proof();p.files[0].scopeCounts[4].count=1;p.files[1].hold=true;assert.equal(assessIndexedEvidence(manifest,p,now).eligible,27);p.files[2].scopeCounts.pop();assert.equal(assessIndexedEvidence(manifest,p,now).eligible,0)});
test("survivor or provider revision uncertainty, duplicate file rows, or missing original classification fails closed",()=>{
 for(const change of [p=>p.files[0].survivor="unknown",p=>p.files[0].revision=null,p=>p.files[0].original=null,p=>p.files[1]=p.files[0],p=>p.files[0].providerIdentityVerified=false]){let p=proof();change(p);assert.equal(assessIndexedEvidence(manifest,p,now).eligible,0)}
});

test("Idea and carousel coverage are mandatory",()=>{for(const scope of ["idea_candidates","carousel_slides"]){let p=proof();p.scopes=p.scopes.filter(x=>x.scope!==scope);assert.equal(assessIndexedEvidence(manifest,p,now).eligible,0)}});
