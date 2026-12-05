"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {loadTerminalHandoff}=require("./terminal-status-handoff");
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"terminal-handoff-"));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,"render-props"));
 const id="job-20261205000000-12345678-"+"a".repeat(32);
 const status={found:true,jobId:id,status:"completed",filename:"managed-fixture.mp4",holdsRemotionSlot:false,childPid:null,logs:["fixture"],props:{safe:true}};
 const data={schema:1,jobs:[status],evidence:[{jobId:id,artifact:{sha256:"a".repeat(64),bytes:1024},canonical_ids:["fixture"]}]};
 const write=()=>fs.writeFileSync(path.join(root,"render-props","terminal-status-handoff-v1.json"),JSON.stringify(data));
 return {root,id,status,data,write};
}
test("restores exact terminal status without new cleanup authority",t=>{const f=fixture(t);assert.equal(loadTerminalHandoff(f.root).size,0);f.write();const j=loadTerminalHandoff(f.root).get(f.id);assert.deepEqual({found:true,...j},f.status);assert.equal(j.privateTemp,undefined);});
test("rejects active and duplicated entries",t=>{const f=fixture(t);f.status.status="rendering";f.write();assert.throws(()=>loadTerminalHandoff(f.root));f.status.status="completed";f.data.jobs.push(f.status);f.data.evidence.push(f.data.evidence[0]);f.write();assert.throws(()=>loadTerminalHandoff(f.root));});
test("rejects private ownership injection and path traversal",t=>{const f=fixture(t);f.status.privateTemp={dir:"fixture"};f.write();assert.throws(()=>loadTerminalHandoff(f.root));delete f.status.privateTemp;f.status.filename="../bad.mp4";f.write();assert.throws(()=>loadTerminalHandoff(f.root));});
test("failed job preserves exact diagnostic without requiring final MP4",t=>{const f=fixture(t);f.status.status="failed";f.status.error="TimeoutError";f.data.evidence[0].artifact=null;f.write();assert.deepEqual({found:true,...loadTerminalHandoff(f.root).get(f.id)},f.status);});
