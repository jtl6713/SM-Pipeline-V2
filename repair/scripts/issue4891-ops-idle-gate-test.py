"""Hermetic #4891 Ops lock gate. No network, DB or production mutations."""
import runpy
from pathlib import Path
import contextlib, io

wait=runpy.run_path(str(Path(__file__).with_name("issue2846-remotion-retry-cutover.py")))["wait_ops_idle"]
A="d0000000-1234-4abc-8abc-123456789abc"
B="e0000000-1234-4abc-8abc-123456789abc"
BASE="https://ops.invalid"
def status(a): return (200,{"ok":True,"activeJobId":a})
def job(a,s,**extra):
 return (200,{"ok":True,"job":{"id":a,"status":s,**extra}})
def done(a,s="ok"): return job(a,s,endedAt="2026-12-19T00:00:00Z",exitCode=0 if s=="ok" else 1)
def run(seq,expected,*,timeout=180,error=None):
 calls=[];time=[0]
 def request(url,token=None):
  assert token=="fixture" and url.startswith(BASE)
  path=url[len(BASE):];calls.append(path)
  assert seq, "unexpected request"
  return seq.pop(0)
 def sleep(sec):time[0]+=sec
 with contextlib.redirect_stdout(io.StringIO()):
  try:
   wait(BASE,"fixture",request=request,sleep=sleep,clock=lambda:time[0],max_wait=timeout)
   assert error is None,"expected fail-closed"
  except RuntimeError as exc:assert str(exc)==error,(str(exc),error)
 assert calls==expected,(calls,expected)
 assert not seq,"unconsumed fixtures"
S="/api/status"
J="/api/jobs/"
run([status(None)],[S])
run([(503,{})],[S],error="ops_idle_status_unverified_503")
run([(200,{"ok":True})],[S],error="ops_idle_status_unverified_200")
run([status("not-an-id")],[S],error="ops_idle_lock_identity_invalid")
run([status(A),job(A,"running"),done(A),status(None)],[S,J+A,J+A,S])
run([status(A),done(A,"failed"),status(None)],[S,J+A,S])
run([status(A),done(A),status(B),done(B),status(None)],[S,J+A,S,J+B,S])
run([status(A),done(A),status(A)],[S,J+A,S],error="ops_idle_lock_stale")
run([status(A),job(B,"running")],[S,J+A],error="ops_idle_job_unverified_200")
run([status(A),(200,[])],[S,J+A],error="ops_idle_job_unverified_200")
run([status(A),job(A,"ok")],[S,J+A],error="ops_idle_job_terminal_unverified")
run([status(A),job(A,"ok",exitCode=1,endedAt="x")],[S,J+A],error="ops_idle_job_terminal_unverified")
run([status(A),job(A,"running")],[S,J+A],timeout=15,error="ops_idle_busy_timeout")
print("REMOTION4891_OPS_IDLE_GATE_13_PASS")
