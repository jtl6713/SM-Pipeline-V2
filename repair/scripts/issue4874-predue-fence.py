"""#4874 exact abandoned qualification execution fence only (not replay).
Run via existing protected Ops under the native shared qualification lease.
No output/provider/approval/scheduling operation. Old commit count remains unknown.
"""
import argparse
from datetime import datetime, timedelta
import importlib.util
import json
import os
import sys
from urllib.parse import urlencode
import unittest
from pathlib import Path

RUN = "90017972390536283532"
SOURCE = "8b93f7289585a5caaeecd968ce1a38fac8979091"
OBSERVED = "2026-12-14T09:04:14.711688Z"
RECORDED = "2026-12-14T09:04:14.938738Z"
ARTIFACT = "17492006237"
RPC = "rpc/studio_3159_fence_stalled_run_4874"
FIELDS = "workflow_run,source_commit,observed_at,recorded_at,fenced_at,evidence_artifact,history_unconfirmed"

def stamp(s):
    return datetime.fromisoformat(s.replace("Z","+00:00"))

def validate(rows):
    if not isinstance(rows,list) or len(rows)!=1 or not isinstance(rows[0],dict):
        raise ValueError("fence_commit_unconfirmed")
    r=rows[0]
    try:
        ok=(r["workflow_run"]==RUN and r["source_commit"]==SOURCE
            and stamp(r["observed_at"])==stamp(OBSERVED) and stamp(r["recorded_at"])==stamp(RECORDED)
            and stamp(r["fenced_at"])>stamp(RECORDED)+timedelta(hours=48)
            and r["evidence_artifact"]==ARTIFACT and r["history_unconfirmed"] is True)
    except (KeyError,ValueError,TypeError,AttributeError,OverflowError):
        ok=False
    if not ok:
        raise ValueError("fence_receipt_identity_unverified")
    return {k:r[k] for k in FIELDS.split(",")}

def fence(request, healthy):
    if not healthy():
        raise ValueError("governor_unavailable_after_admission")
    # One mutation, independent exact indexed readback. Never replay a POST.
    receipt=validate(request(RPC,{"p_run":RUN,"p_source":SOURCE,"p_observed_at":OBSERVED,"p_artifact":ARTIFACT}))
    observed=validate(request("studio_3159_predue_run_fence?"+urlencode({"select":FIELDS,"workflow_run":"eq."+RUN,"limit":1})))
    if receipt!=observed:
        raise ValueError("fence_readback_mismatch")
    return {"fence":observed,"history_unconfirmed":True,"output_writes":0,"provider_writes":0,
            "schedule_writes":0,"publication_authorized":False,"supabase_calls":2,"rows_returned":2}

def run(core):
    spec=importlib.util.spec_from_file_location("qualification",core)
    q=importlib.util.module_from_spec(spec);spec.loader.exec_module(q)
    from dotenv import load_dotenv
    load_dotenv(q.BASE/".env",override=False);q.bootstrap_port();sys.path.insert(0,str(q.BASE))
    q.require(os.environ["SUPABASE_URL"].rstrip("/")==q.PROJECT,"wrong_canonical_project")
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    import requests
    healthy=lambda:enabled() and not recovery_read_only_active() and not circuit_open()
    q.require(healthy(),"governor_unavailable")
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    q.require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    with resource_slot("recovery_media_stage",key="issue3159-predue-evidence",limit=1,wait_seconds=0):
        print("PREDUE4874_FENCE="+json.dumps(fence(q.request,healthy),separators=(",",":")),flush=True)

class TestFence(unittest.TestCase):
    def row(self):
        return dict(workflow_run=RUN,source_commit=SOURCE,observed_at=OBSERVED,recorded_at=RECORDED,
                    fenced_at="2026-12-21T20:00:00Z",evidence_artifact=ARTIFACT,history_unconfirmed=True)
    def test_exact_write_then_read(self):
        calls=[]
        def request(path,body=None):
            calls.append((path,body))
            return [self.row()]
        self.assertEqual(fence(request,lambda:True)["supabase_calls"],2)
        self.assertEqual(calls[0][0],RPC)
        self.assertEqual(calls[0][1]["p_run"],RUN)
        self.assertIn("workflow_run=eq."+RUN,calls[1][0])
        self.assertIsNone(calls[1][1])
    def test_governor_denial_no_calls(self):
        with self.assertRaisesRegex(ValueError,"governor"):
            fence(lambda *a:self.fail("unexpected request"),lambda:False)
    def test_ambiguous_post_stops(self):
        calls=[]
        def request(*args):
            calls.append(args);return []
        with self.assertRaisesRegex(ValueError,"unconfirmed"):
            fence(request,lambda:True)
        self.assertEqual(len(calls),1)
    def test_wrong_identity_and_unconfirmed_history(self):
        for patch in ({"source_commit":"unknown"},{"history_unconfirmed":False},{"fenced_at":OBSERVED},{"evidence_artifact":"none"}):
            with self.assertRaises(ValueError):validate([{**self.row(),**patch}])
    def test_readback_diff_never_replays(self):
        calls=[]
        def request(*args):
            calls.append(args)
            return [self.row() if len(calls)==1 else {**self.row(),"fenced_at":"2026-12-21T20:01:00Z"}]
        with self.assertRaisesRegex(ValueError,"mismatch"):
            fence(request,lambda:True)
        self.assertEqual(len(calls),2)

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--core",type=Path)
    parser.add_argument("--self-test",action="store_true")
    args=parser.parse_args()
    if args.self_test:
        unittest.main(argv=["self-test"])
    elif args.core:
        run(args.core)
    else:
        parser.error("--core required")
