"""Hermetic #4874 Ops sync admission: no provider or production I/O."""
import json, os, pathlib, subprocess, sys, tempfile
WORKFLOW=pathlib.Path(".github/workflows/deploy-ops-dashboard-via-ops.yml")
def deploy_command():
    lines=WORKFLOW.read_text().splitlines()
    i=next(i for i,line in enumerate(lines) if line.strip()=="id: ops_deploy")
    i=next(j for j in range(i,len(lines)) if lines[j]=="        run: |")
    end=next(j for j in range(i+1,len(lines)) if lines[j] and not lines[j].startswith("          "))
    return "\n".join(line[10:] if line else "" for line in lines[i+1:end])
FAKE=r'''#!/usr/bin/env python3
import json,os,pathlib,sys
args=sys.argv[1:];url=next(x for x in args if x.startswith("https://ops.chicagoshining.com/"))
target=pathlib.Path(args[args.index("-o")+1])
trace=pathlib.Path(os.environ["TRACE"])
calls=trace.read_text().splitlines() if trace.exists() else []
mode=os.environ["FIXTURE_MODE"]; jid="10000000-0000-4000-8000-000000000001"
if url.endswith("/api/catalog"):
    name="catalog"; code=200; data={"ok":True}
elif url.endswith("/api/protected-maintenance/capability"):
    name="capability"; code=200; data={"ok":True,"schema":"studio.protected-remotion-maintenance.1","blocked":mode=="fenced"}
elif url.endswith("/api/run"):
    action=json.loads(args[args.index("--data")+1])["action"];name=action
    if action=="sync":
        if mode=="busy_then_ok" and name not in calls:
            code=409;data={"ok":False,"error":"That first click is still running. Showing its log.","jobId":jid}
        elif mode=="ambiguous":
            code=503;data={}
        elif mode=="protected":
            code=409;data={"ok":False,"error":"protected_maintenance_recovery_required","jobId":jid}
        elif mode=="wrong_identity":
            code=202;data={"ok":True,"job":{"id":jid,"action":"deploy"}}
        else:code=202;data={"ok":True,"job":{"id":jid,"action":"sync"}}
    else:
        code=202;data={"ok":True,"job":{"id":jid,"status":"running"}}
elif "/api/jobs/" in url:
    name="job_read";code=200;data={"ok":True,"job":{"id":jid,"action":"sync","status":"ok","exitCode":0,"endedAt":"2026-12-22T00:00:00Z"}}
else:raise RuntimeError("unexpected request")
with trace.open("a") as f:f.write(name+"\n")
target.write_text(json.dumps(data))
print(code,end="")
'''
def run(mode,expected,success):
    with tempfile.TemporaryDirectory() as d:
        root=pathlib.Path(d)
        curl=root/"curl";curl.write_text(FAKE);curl.chmod(0o700)
        sleep=root/"sleep";sleep.write_text("#!/bin/sh\nexit 0\n");sleep.chmod(0o700)
        env={"PATH":str(root)+os.pathsep+os.environ["PATH"],"OPS_TOKEN_A":"fixture-not-secret","TRACE":str(root/"trace"),
             "GITHUB_OUTPUT":str(root/"output"),"FIXTURE_MODE":mode}
        script=deploy_command().replace("/tmp/",str(root)+"/")
        p=subprocess.run(["bash","-c",script],env=env,text=True,capture_output=True,timeout=10)
        assert (p.returncode==0)==success,(mode,p.stdout,p.stderr)
        assert (root/"trace").read_text().splitlines()==expected,(mode,(root/"trace").read_text())
        assert ("started=1" in (root/"output").read_text())==success
def main():
    run("busy_then_ok",["catalog","capability","sync","sync","job_read","deploy"],True)
    run("fenced",["catalog","capability"],False)
    for case in ("ambiguous","protected","wrong_identity"):
        run(case,["catalog","capability","sync"],False)
    print("OPS_SYNC_ADMISSION_FIXTURES_PASS")
if __name__=="__main__": main()
