"""Ephemeral GET-only observer of the exact existing historical reservation lanes."""
import json,os,pathlib,re,secrets,subprocess,tempfile,time

def require(ok,reason):
    if not ok:raise RuntimeError(reason)

def curl(url,method="GET",payload=None,authorized=True,extra=None):
    args=["curl","-sS","--max-time","35","-X",method,url,"-w",chr(10)+"%{http_code}"]
    if authorized:args += ["-H","Authorization: Bearer "+os.environ["CLOUDFLARE_API_TOKEN"]]
    if payload is not None:args += ["-H","Content-Type: application/json","--data-binary","@-"]
    args += extra or []
    try:result=subprocess.run(args,input=None if payload is None else json.dumps(payload),capture_output=True,text=True,timeout=40)
    except subprocess.TimeoutExpired:raise RuntimeError("audit_transport_unconfirmed") from None
    require(result.returncode==0,"audit_transport_unconfirmed")
    raw,status=result.stdout.rsplit(chr(10),1)
    return int(status),raw

def main():
    root="https://api.cloudflare.com/client/v4/accounts/"+os.environ["CLOUDFLARE_ACCOUNT_ID"]
    def cf(path,method="GET",payload=None):
        code,raw=curl(root+path,method,payload)
        require(code==200,"cloudflare_audit_http_"+str(code));data=json.loads(raw)
        require(data.get("success") is True,"cloudflare_audit_unverified");return data["result"]
    worker="/workers/scripts/chicagoshining-studio-api"
    deployment=cf(worker+"/deployments")["deployments"][0]
    version=max(deployment["versions"],key=lambda x:x["percentage"])["version_id"]
    bindings=cf(worker+"/versions/"+version)["resources"]["bindings"]
    namespace=[b for b in bindings if b["name"]=="STUDIO_SCHEDULE_RESERVATIONS" and b["type"]=="durable_object_namespace"]
    require(len(namespace)==1 and bool(namespace[0].get("namespace_id")),"existing_namespace_identity_unverified")
    flags={b["name"]:b.get("text") for b in bindings if b["type"]=="plain_text"}
    manifest=json.loads(pathlib.Path("repair/manifests/issue3096-historical-backlog-inventory.json").read_text())
    require(manifest["owner_authorization_comment"]==7264651050 and len(manifest["targets"])==235,"frozen_scope_unverified")
    run=os.environ["GITHUB_RUN_ID"];attempt=os.environ["GITHUB_RUN_ATTEMPT"]
    require(run.isdecimal() and attempt.isdecimal(),"workflow_identity_required")
    helper="i3096-durable-"+run+"-"+attempt;path="/workers/scripts/"+helper
    require(curl(root+path+"/settings")[0]==404,"helper_ownership_unverified")
    route="/"+secrets.token_urlsafe(48)
    source="import {auditHistoricalLanes} from './audit.mjs';const targets="+json.dumps(manifest["targets"])+";const route="+json.dumps(route)+";export default {fetch(req,env){return auditHistoricalLanes(req,env,targets,route);}};"
    metadata={"main_module":"worker.mjs","compatibility_date":"2026-10-01","bindings":[{"type":"durable_object_namespace","name":"STUDIO_SCHEDULE_RESERVATIONS","namespace_id":namespace[0]["namespace_id"]}]}
    attempted=False
    try:
        with tempfile.TemporaryDirectory() as td:
            d=pathlib.Path(td);(d/"worker.mjs").write_text(source);(d/"metadata.json").write_text(json.dumps(metadata))
            check=subprocess.run(["node","--check",str(d/"worker.mjs")],capture_output=True)
            require(check.returncode==0,"helper_syntax_failed")
            attempted=True
            extra=["-F","metadata=@"+str(d/"metadata.json")+";type=application/json","-F","worker.mjs=@"+str(d/"worker.mjs")+";type=application/javascript+module;filename=worker.mjs","-F","audit.mjs=@repair/scripts/issue3096-historical-durable-readonly.mjs;type=application/javascript+module;filename=audit.mjs"]
            code,raw=curl(root+path+"/content","PUT",extra=extra)
            require(code==200 and json.loads(raw).get("success") is True,"helper_upload_unconfirmed")
        cf(path+"/subdomain","POST",{"enabled":True,"previews_enabled":False})
        domain=cf("/workers/subdomain")["subdomain"];require(bool(re.fullmatch(r"[A-Za-z0-9-]+",domain)),"domain_identity_unverified")
        result=None
        for _ in range(24):
            code,raw=curl("https://"+helper+"."+domain+".workers.dev"+route,authorized=False)
            if code==200:
                result=json.loads(raw);break
            require(code in (404,502,503),"observer_route_unverified");time.sleep(5)
        require(result and result.get("read_only") is True and len(result["lanes"])==16,"durable_readback_unverified")
        after=cf(worker+"/deployments")["deployments"][0]
        require(max(after["versions"],key=lambda x:x["percentage"])["version_id"]==version,"production_deployment_changed_during_observation")
        result.update(worker_version=version,historical_enabled=flags.get("STUDIO_3096_HISTORICAL_MAE_ENABLED")=="true",authority_enabled=flags.get("STUDIO_SCHEDULE_RESERVATION_AUTHORITY_ENABLED")=="true")
        print("ISSUE3096_HISTORICAL_DURABLE="+json.dumps(result,separators=(",",":")),flush=True)
    finally:
        if attempted:
            code,_=curl(root+path,"DELETE")
            require(code in (200,404) and curl(root+path+"/settings")[0]==404,"ephemeral_helper_cleanup_unverified")
            print("ISSUE3096_DURABLE_HELPER_DELETED=true",flush=True)

if __name__=="__main__":main()
