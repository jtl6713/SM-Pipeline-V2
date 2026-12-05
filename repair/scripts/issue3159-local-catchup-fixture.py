"""Controlled isolated test of the deployed #3159 local watchdog and writer.
No real DB, provider, filesystem job store, production heartbeat or schedule writes.
The actual packaged admission/heartbeat code is executed against in-memory fixtures.
"""
import argparse
import contextlib
import importlib.util
import io
import json
import os
import sys
import tempfile
import types
from datetime import datetime, timezone, timedelta
from pathlib import Path

def load(name, path):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

def test(root):
    w=load("actual_watchdog",root/"studio_produce"/"predue_watchdog.py")
    package,commit=w.load_package(root)
    audit=load("actual_predue",package/w.AUDIT)
    clock=datetime(2026,12,2,12,0,tzinfo=timezone.utc)
    observed=clock.isoformat()
    profiles={"recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recgtK8Z7eNADNtVy","recpNlNn6U6eq0M9r"}
    def module(name,**attrs):
        m=types.ModuleType(name)
        m.__dict__.update(attrs)
        sys.modules[name]=m
        return m
    # The only imports used by run() are replaced before it executes.
    # The child cannot contact the real DB or provider; Q has an allowlist.
    module("dotenv",load_dotenv=lambda *a,**kw:None)
    module("integrations")
    module("integrations.google_drive",GoogleDriveClient=lambda:object())
    module("studio_produce")
    module("requests",get=lambda url,**kw:types.SimpleNamespace(json=lambda:{
        "ok":True,"studio_write_source":"supabase","studio_runner_output_read_source":"supabase"}))
    old_cwd=Path.cwd()
    cases=[]
    with tempfile.TemporaryDirectory(prefix="3159-isolated-catchup-") as tmp:
        os.chdir(tmp)
        try:
            os.environ["SUPABASE_URL"]=w.PROJECT
            for case in ("missing","stale","known_partial","fresh","stalled","unconfirmed","lease_busy"):
                state={"held":False,"reads":0,"events":[]}
                age=76 if case=="stale" else 31 if case in ("known_partial","stalled") else 1
                prior=(clock-timedelta(minutes=age)).isoformat()
                record={"workflow_run":"42","source_commit":"a"*40,"phase":"finished","state":"complete",
                        "observed_at":prior,"recorded_at":prior,"selected":0,"inspected":0,"qualification_writes":0}
                if case=="known_partial":record.update(state="partial",selected=12,inspected=4,qualification_writes=2)
                if case=="stalled":record.update(phase="started",state="started",selected=None,inspected=None,qualification_writes=None)
                if case=="unconfirmed":record.update(state="unconfirmed")
                state["latest"]=None if case in ("missing","lease_busy") else record
                @contextlib.contextmanager
                def lease(name,**kw):
                    assert name=="recovery_media_stage" and kw=={"key":"issue3159-predue-evidence","limit":1,"wait_seconds":0}
                    if case=="lease_busy":raise RuntimeError("fixture_lease_busy")
                    assert not state["held"]
                    state["held"]=True
                    try:yield
                    finally:state["held"]=False
                module("studio_produce.workload_governor",enabled=lambda:True,resource_slot=lease,
                       recovery_read_only_active=lambda:False,circuit_open=lambda:False)
                class Q:
                    BASE=Path(tmp);PROJECT=w.PROJECT;PROFILES=profiles
                    @staticmethod
                    def stamp(v):return datetime.fromisoformat(v.replace("Z","+00:00")).timestamp()
                    @staticmethod
                    def qualification_clock():return observed
                    @staticmethod
                    def bootstrap_port():pass
                    @staticmethod
                    def require(ok,reason):
                        if not ok:raise ValueError(reason)
                    @staticmethod
                    def request(path,body=None):
                        assert state["held"],"no read/write before lease"
                        if path.startswith("studio_3159_predue_heartbeat?") and body is None:
                            state["reads"]+=1
                            return [state["latest"]] if state["latest"] else []
                        if path.startswith("content_profiles?") and body is None:
                            return [{"id":str(i),"airtable_record_id":v} for i,v in enumerate(sorted(profiles))]
                        if path.startswith("platform_outputs?") and body is None:return []
                        if path=="rpc/studio_3159_record_predue_heartbeat" and body is not None:
                            r={k:body["p_"+k] for k in ("workflow_run","source_commit","observed_at","state","selected","inspected","qualification_writes")}
                            r["recorded_at"]=observed
                            r["phase"]="started" if r["state"]=="started" else "finished"
                            state["events"].append(r)
                            state["latest"]=r
                            return [r]
                        raise AssertionError("forbidden_fixture_request")
                def process(args,**kw):
                    assert "--catch-up" in args and "--durable-heartbeat" in args and "--qualify-predue" in args
                    assert args[args.index("--commit")+1]==commit
                    assert kw["timeout"]==900 and kw["cwd"]==root.parents[2]
                    local=args[args.index("--run")+1]
                    opts=types.SimpleNamespace(run=local,commit=commit,catch_up=True,durable_heartbeat=True,qualify_predue=True)
                    out=io.StringIO()
                    try:
                        with contextlib.redirect_stdout(out):audit.run(Q(),opts)
                    except RuntimeError as e:
                        if case!="lease_busy" or str(e)!="fixture_lease_busy":raise
                        return types.SimpleNamespace(returncode=1,stdout="")
                    return types.SimpleNamespace(returncode=0,stdout=out.getvalue())
                result=w.run_once(root,process=process,clock_ns=lambda:100)
                if case in ("missing","stale","known_partial"):
                    assert result["status"]=="complete" and result["selected"]==result["inspected"]==result["qualification_writes"]==0
                    assert [r["state"] for r in state["events"]]==["started","complete"]
                    assert state["events"][0]["workflow_run"]==state["events"][1]["workflow_run"]==result["local_run"]
                    repeated=w.run_once(root,process=process,clock_ns=lambda:200)
                    assert repeated=={"status":"not_admitted","reason":"fresh"}
                    assert len(state["events"])==2
                elif case=="lease_busy":
                    assert result["status"]=="execution_failed_no_replay" and state["reads"]==0 and not state["events"]
                else:
                    reason={"fresh":"fresh","stalled":"stalled_requires_reconciliation","unconfirmed":"unconfirmed_requires_reconciliation"}[case]
                    assert result=={"status":"not_admitted","reason":reason} and not state["events"]
                cases.append(case)
        finally:os.chdir(old_cwd)
    return {"fixture_only":True,"deployed_source_commit":commit,"cases":cases,
            "production_heartbeat_writes":0,"production_output_writes":0,"provider_writes":0,
            "schedule_writes":0,"production_failover_proved":False}

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--root",required=True)
    print("WATCHDOG3159_FIXTURE="+json.dumps(test(Path(p.parse_args().root).resolve()),separators=(",",":")))
