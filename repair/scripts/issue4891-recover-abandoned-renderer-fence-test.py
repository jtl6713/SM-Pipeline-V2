"""Exact interrupted lease recovery, hermetic. No live state."""
import runpy
from pathlib import Path
m=runpy.run_path(str(Path(__file__).with_name("issue4891-recover-abandoned-renderer-fence.py")))
def test(*,mode="valid",expected="released",error=None):
    token="a"*32
    arr=[(m["START"],{"jobId":m["JOB"],"event":"start"}),(m["FINISH"],{"jobId":m["JOB"],"event":"finish","status":"failed","exitCode":1})]
    row=[(token,m["UNTIL"])]
    ms=[True];called=[]
    def renderer():
        return {"ok":True,"version":"2026-12-09-4403-concurrent-memory-v1","remotionMaxConcurrent":3,
         "remotionExecutionCapacity":{"configured":3},"admissionFence":{"admissionClosed":mode=="closed","activeAcceptedOperations":0},**{k:0 for k in m["COUNTERS"]}}
    def workload():
        return {"ok":True,"enabled":True,"active_jobs":1 if mode=="active" else 0,"active_resource_slots":{k:0 for k in ("worker_heavy","smv1_drain","photo_group","transfer","ratio")},"smv1_maintenance_active":ms[0]}
    def end(t):
        assert t==token
        called.append(t)
        if mode=="cas_failed":return False
        if mode!="readback_failed":row[0]=None;ms[0]=False
        return True
    now=m["UNTIL"]-10
    if mode=="other":row[0]=(token,m["UNTIL"]+1)
    if mode=="expired":now=m["UNTIL"]+1;ms[0]=False
    if mode=="absent":row[0]=None;ms[0]=False
    if mode=="bad_audit":arr[1]=(m["FINISH"],{"jobId":m["JOB"],"event":"finish","status":"ok","exitCode":0})
    try:
        actual=m["recover"](audit=arr,manifest="changed" if mode=="manifest" else m["OLD"],checkpoint_sha=m["CHECKPOINT"],legacy_sha=m["LEGACY"],renderer=renderer,workload=workload,lease=lambda:row[0],end=end,now=lambda:now)
        assert error is None and actual==expected
    except RuntimeError as e:assert str(e)==error,(str(e),error)
    assert len(called)==(1 if mode in {"valid","cas_failed","readback_failed"} else 0)
test()
test(mode="absent",expected="already_absent")
test(mode="expired",expected="expired")
test(mode="other",error="other_maintenance_lease")
test(mode="bad_audit",error="audit_identity_unverified")
test(mode="closed",error="renderer_fence_not_open_or_active")
test(mode="active",error="runner_workload_unverified")
test(mode="manifest",error="archive_or_runtime_identity_changed")
test(mode="cas_failed",error="maintenance_end_not_confirmed")
test(mode="readback_failed",error="maintenance_release_unverified")
print("EXACT_4891_FENCE_10_PASS")
