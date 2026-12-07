"""Submit bounded QA evidence to the canonical Studio API. No DB credentials."""
import base64
import hashlib
import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = pathlib.Path("docs/qa-test-center/agent-requests")
SAFE = {"QA-DIAG-001", "QA-CAT-001", "QA-AT-001"}

def key(*parts):
    return "agent-" + hashlib.sha256(":".join(parts).encode()).hexdigest()

def load_manifest(path):
    p = pathlib.Path(path)
    if p.parent != ROOT or not re.fullmatch(r"[a-z0-9][a-z0-9-]{2,79}\.json", p.name) or p.is_symlink():
        raise ValueError("Invalid QA request path")
    if p.stat().st_size > 48000:
        raise ValueError("QA request exceeds budget")
    data = json.loads(p.read_text())
    if not isinstance(data, dict) or set(data) - {"request_id", "run_id", "results", "execute"}:
        raise ValueError("Invalid QA request fields")
    rid = data.get("request_id")
    if not isinstance(rid, str) or rid != p.stem:
        raise ValueError("Request ID must match filename")
    run = data.get("run_id")
    if run is not None and not re.fullmatch(r"qa-[a-f0-9-]{36}", run):
        raise ValueError("Invalid run ID")
    results, execute = data.get("results", []), data.get("execute", [])
    if not isinstance(results, list) or not isinstance(execute, list) or not 1 <= len(results)+len(execute) <= 12:
        raise ValueError("Expected 1–12 QA observations")
    ids = []
    for row in results:
        if not isinstance(row, dict) or set(row) != {"testId","status","notes","evidence"}:
            raise ValueError("Invalid evidence fields")
        if not re.fullmatch(r"QA-[A-Z0-9-]+", row["testId"]) or row["status"] not in ("Pass","Fail","Blocked"):
            raise ValueError("Invalid test or status")
        if not isinstance(row["notes"], str) or not 1 <= len(row["notes"].strip()) <= 4000:
            raise ValueError("Evidence notes required")
        if not isinstance(row["evidence"], list) or not 1 <= len(row["evidence"]) <= 10:
            raise ValueError("Evidence references required")
        for item in row["evidence"]:
            if not isinstance(item, dict) or set(item) != {"kind","reference"} or not all(isinstance(v,str) and v.strip() for v in item.values()):
                raise ValueError("Invalid evidence reference")
        ids.append(row["testId"])
    if any(t not in SAFE for t in execute) or len(set(ids+execute)) != len(ids+execute):
        raise ValueError("Unsupported or duplicate test")
    return data

def claim_preflight(value):
    # Never print the JWT or claims themselves. Worker independently verifies signature.
    payload = value.split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    now = int(time.time())
    checks = {
        "issuer": claims.get("iss") == "https://token.actions.githubusercontent.com",
        "audience": claims.get("aud") == "studio-qa-agent",
        "repository": claims.get("repository") == "jtl6713/SM-Pipeline-V2",
        "repo_id": claims.get("repository_id") == "1335054031",
        "owner_id": claims.get("repository_owner_id") == "25847363",
        "ref": claims.get("ref") == "refs/heads/main",
        "workflow": claims.get("workflow_ref") == "jtl6713/SM-Pipeline-V2/.github/workflows/studio-qa-agent.yml@refs/heads/main",
        "trigger": claims.get("event_name") in ("push", "workflow_dispatch"),
        "run": bool(re.fullmatch(r"\d+", str(claims.get("run_id", "")))),
        "sha": bool(re.fullmatch(r"[a-f0-9]{40}", str(claims.get("sha", "")))),
        "time": all(isinstance(claims.get(k), int) for k in ("iat", "nbf", "exp")) and claims["exp"] > now and claims["nbf"] <= now+30 and now-600 <= claims["iat"] <= now+30 and claims["exp"]-claims["iat"] <= 600,
    }
    print("OIDC claim preflight:", json.dumps(checks, sort_keys=True), flush=True)
    if not all(checks.values()):
        raise RuntimeError("OIDC claim preflight rejected; no QA write attempted")

def token():
    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]
    sep = "&" if "?" in url else "?"
    req = urllib.request.Request(url+sep+"audience=studio-qa-agent",headers={"Authorization":"Bearer "+os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]})
    with urllib.request.urlopen(req,timeout=15) as r:
        return json.load(r)["value"]

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def main():
    data=load_manifest(sys.argv[1])
    origin=os.environ["QA_BRIDGE_ORIGIN"]
    parsed=urllib.parse.urlparse(origin)
    if parsed.scheme!="https" or not re.fullmatch(r"chicagoshining-studio-qa-agent\.[a-z0-9-]+\.workers\.dev", parsed.netloc) or parsed.path not in ("","/"):
        raise ValueError("Invalid bridge origin")
    opener=urllib.request.build_opener(NoRedirect())
    def call(path,body=None):
        raw=json.dumps(body).encode() if body is not None else None
        if raw is not None and len(raw)>8192:
            raise ValueError("QA body exceeds server budget")
        for attempt in range(3):
            req=urllib.request.Request(origin+"/api/internal/qa-agent/"+path,data=raw,headers={"Authorization":"Bearer "+token(),"Content-Type":"application/json","Accept":"application/json"})
            try:
                with opener.open(req,timeout=45) as r:
                    result=json.load(r)
                    if result.get("ok") is not True: raise RuntimeError("QA response unverified")
                    return result
            except (urllib.error.HTTPError,urllib.error.URLError,TimeoutError) as e:
                if isinstance(e,urllib.error.HTTPError) and e.code not in (429,500,502,503,504):
                    category="unclassified"
                    try:
                        err=json.loads(e.read(4096)).get("error")
                        if err in ("Verified Quality Agent workflow required","Quality Agent operation denied","Quality Agent disabled","Quality Agent signing keys unavailable"):
                            category=err
                    except (ValueError,AttributeError):
                        pass
                    raise RuntimeError("QA endpoint rejected request: HTTP "+str(e.code)+"; "+category) from None
                if attempt==2: raise RuntimeError("QA endpoint unavailable after bounded retry") from None
                time.sleep(3*(attempt+1))
    claim_preflight(token())
    catalog=call("catalog")
    if not isinstance(catalog.get("tests"),list) or not catalog["tests"]:
        raise RuntimeError("Authenticated catalog readback failed")
    print("Authenticated catalog readback verified",flush=True)
    request=data["request_id"]
    run=data.get("run_id")
    if not run:
        run=call("runs",{"client_request_id":key(request,"run")})["run"]["runId"]
    print("QA run:",run,flush=True)
    receipts=[]
    for row in data.get("results",[]):
        event=call("runs/"+run+"/results",{**row,"client_request_id":key(request,row["testId"])})["event"]
        receipts.append(event["executionId"])
        print("Recorded",event["testId"],event["payload"]["status"],event["executionId"],flush=True)
    for tid in data.get("execute",[]):
        event=call("runs/"+run+"/execute/"+tid,{"client_request_id":key(request,tid)})["event"]
        receipts.append(event["executionId"])
        print("Executed",tid,event["payload"]["status"],event["executionId"],flush=True)
    readback=call("runs/"+run)
    observed={e["executionId"]:e for e in readback["events"]}
    if any(i not in observed or observed[i]["actorId"]!="service:studio-quality-agent" or observed[i]["kind"]!="AutomatedObservation" or observed[i]["payload"].get("requiresHumanApproval") is not True for i in receipts):
        raise RuntimeError("Canonical agent evidence readback failed")
    gate=call("runs/"+run+"/gate")["gate"]
    print("Canonical readback verified:",len(receipts),"observations; release decision:",gate["decision"],flush=True)

if __name__=="__main__":
    main()
