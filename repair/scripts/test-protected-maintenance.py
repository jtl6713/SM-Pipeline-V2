"""Hermetic protected-maintenance capability and terminal receipt tests."""
import runpy
from pathlib import Path
m=runpy.run_path(str(Path(__file__).with_name("issue2846-remotion-retry-cutover.py")))
require=m["require_capability"];terminal=m["terminal_cleanup"];mode=m["protected_mode"]
id="d0000000-1234-4abc-8abc-123456789abc"
cap={"ok":True,"schema":m["SCHEMA"],"deployed_commit":"a"*40,"blocked":False,"execution_ms":1080000,"cleanup_ms":90000,"exit_grace_ms":20000,"modes":["same-cap-three"]}
def reject(fn,*args):
 try:fn(*args)
 except RuntimeError:return
 raise AssertionError("unsafe input accepted")
require(200,cap,"same-cap-three")
for key,value in (("blocked",True),("deployed_commit","unverified"),("schema","old"),("execution_ms",300000),("cleanup_ms",0),("exit_grace_ms",0),("modes",[]),("ok",False)):
 reject(require,200,{**cap,key:value},"same-cap-three")
reject(require,404,{},"same-cap-three")
assert mode(same_cap_three=True)=="same-cap-three"
assert mode(adaptive_three=True)=="adaptive-three"
assert mode(adaptive_two=True)=="adaptive-two-ops"
assert mode(adaptive_two=True,owner_assisted_stop=True)=="adaptive-two-owner"
assert mode(owner_assisted_stop=True)=="legacy-owner"
reject(mode,True,False,False,True)
def body(**fields):return {"ok":True,"job":{"id":id,"action":"protected-maintenance",**fields}}
assert terminal(id,body(status="running")) is None
for status,exitcode in (("ok",0),("failed",1)):
 assert terminal(id,body(status=status,exitCode=exitcode,endedAt="x",cleanup="verified"))["status"]==status
for fields in ({"status":"quarantined"},{"status":"ok","cleanup":"pending"},{"status":"failed","cleanup":"unverified"},{"status":"ok","cleanup":"verified","exitCode":1,"endedAt":"x"},{"status":"ok","cleanup":"verified","exitCode":0}):
 reject(terminal,id,body(**fields))
reject(terminal,"other",body(status="running"))
reject(terminal,id,body(status="running",action="shell"))
print("PROTECTED_MAINTENANCE_PROTOCOL_PASS")
