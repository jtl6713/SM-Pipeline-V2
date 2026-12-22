"""Submit bounded QA evidence to the canonical Studio API. No DB credentials."""
import base64
import hashlib
import email
import io
import json
import os
import pathlib
import re
import sys
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

try:
    from .studio_corrective_qa import validate_media_manifest, run_media_manifest
    from .studio_narration_qa_4891 import validate_narration_manifest, run_narration_manifest
except ImportError:
    from studio_corrective_qa import validate_media_manifest, run_media_manifest
    from studio_narration_qa_4891 import validate_narration_manifest, run_narration_manifest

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
    if not isinstance(data, dict):
        raise ValueError("Invalid QA request fields")
    if "narration_media" in data or "narration_creative_reviews" in data:
        if data.get("request_id")!=p.stem: raise ValueError("Request ID must match filename")
        return validate_narration_manifest(data)
    if "media" in data or "creative_reviews" in data:
        if data.get("request_id") != p.stem:
            raise ValueError("Request ID must match filename")
        return validate_media_manifest(data)
    if set(data) - {"request_id", "run_id", "results", "execute"}:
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

def token():
    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]
    sep = "&" if "?" in url else "?"
    req = urllib.request.Request(url+sep+"audience=studio-qa-agent",headers={"Authorization":"Bearer "+os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"]})
    with urllib.request.urlopen(req,timeout=15) as r:
        value = json.load(r)["value"]
    # Decode only to check expected claim shapes locally. This is not signature
    # verification; the Worker still independently verifies every signature.
    payload=value.split(".")[1]
    claims=json.loads(base64.urlsafe_b64decode(payload+"="*(-len(payload)%4)))
    expected={"iss":"https://token.actions.githubusercontent.com","aud":"studio-qa-agent","repository":"jtl6713/SM-Pipeline-V2","repository_id":"1335054031","repository_owner_id":"25847363","ref":"refs/heads/main","workflow_ref":"jtl6713/SM-Pipeline-V2/.github/workflows/studio-qa-agent.yml@refs/heads/main"}
    mismatches=[name for name,expected_value in expected.items() if claims.get(name)!=expected_value]
    if claims.get("event_name") not in ("push","workflow_dispatch"): mismatches.append("event_name")
    if not all(type(claims.get(name)) is int for name in ("exp","iat","nbf")): mismatches.append("time_claims")
    if mismatches: raise RuntimeError("OIDC claim mismatch: "+",".join(mismatches))
    return value

class CurlResponse(io.BytesIO):
    def __init__(self, body, headers):
        super().__init__(body)
        self.headers = headers


class CurlOpener:
    """Use the same HTTPS client as the protected production verifier.

    Credentials and nonce travel via stdin, never command arguments or logs.
    Do not follow redirects or relax TLS, origin or application authorization.
    """
    def __init__(self, max_bytes=8388608):
        self.max_bytes = max_bytes

    def open(self, request, timeout):
        req = urllib.request.Request(request) if isinstance(request, str) else request
        if urllib.parse.urlsplit(req.full_url).scheme != "https":
            raise ValueError("QA transport requires HTTPS")
        with tempfile.TemporaryDirectory() as directory:
            root = pathlib.Path(directory)
            body_path, headers_path = root/"response", root/"headers"
            config = ["url = "+json.dumps(req.full_url),
                      "request = "+json.dumps(req.get_method())]
            for name, value in req.header_items():
                if any(c in name+value for c in "\r\n"):
                    raise ValueError("Invalid transport header")
                config.append("header = "+json.dumps(name+": "+value))
            if req.data is not None:
                request_path = root/"request"
                request_path.write_bytes(req.data)
                config.append("data-binary = "+json.dumps("@"+str(request_path)))
            try:
                result = subprocess.run(
                    ["curl", "-q", "--config", "-", "--silent", "--proto", "=https",
                     "--max-redirs", "0", "--max-time", str(timeout),
                     "--max-filesize", str(self.max_bytes), "--output", str(body_path),
                     "--dump-header", str(headers_path), "--write-out", "%{http_code}"],
                    input=("\n".join(config)+"\n").encode(), capture_output=True,
                    timeout=timeout+5, check=False)
            except subprocess.TimeoutExpired:
                raise TimeoutError("QA transport timed out") from None
            if result.returncode == 28:
                raise TimeoutError("QA transport timed out")
            if result.returncode != 0 or not re.fullmatch(rb"[1-5][0-9]{2}", result.stdout):
                raise urllib.error.URLError("QA HTTPS transport failed")
            code = int(result.stdout)
            blocks = re.split(rb"\r?\n\r?\n", headers_path.read_bytes())
            http_blocks = [b for b in blocks if b.startswith(b"HTTP/")]
            if not http_blocks:
                raise urllib.error.URLError("QA response headers absent")
            headers = email.message_from_bytes(http_blocks[-1].split(b"\n",1)[-1])
            response = CurlResponse(body_path.read_bytes(), headers)
            if not 200 <= code < 300:
                raise urllib.error.HTTPError(req.full_url, code, "QA HTTPS status", headers, response)
            return response

def is_unverified_get_404(error, request):
    """Only retry a cold-route GET that never reached the signed bridge."""
    return (isinstance(error, urllib.error.HTTPError)
            and error.code == 404 and request.get_method() == "GET"
            and error.headers.get("X-Studio-QA-Transport") != "v2")


def wait_for_transport(opener, endpoint, *, attempts=20, sleep=time.sleep):
    # Retry only a read-only probe. Never log a URL, nonce, JWT, redirect
    # target, exception text, or response body. Diagnostics are bounded.
    for attempt in range(attempts):
        reason = "unverified_response"
        try:
            with opener.open(endpoint+"/health", timeout=5) as r:
                if r.headers.get("X-Studio-QA-Transport") == "v2":
                    try:
                        if json.load(r).get("ok") is True:
                            return
                    except (ValueError, AttributeError):
                        pass
                    reason = "invalid_health_payload"
                else:
                    reason = "missing_transport_marker"
        except urllib.error.HTTPError as e:
            reason = "HTTP_"+str(e.code)
            if e.code in (401,403):
                marker = "verified" if e.headers.get("X-Studio-QA-Transport") == "v2" else "unverified"
                e.close()
                raise RuntimeError("QA transport access rejected: "+reason+" (transport="+marker+")") from None
            e.close()
        except urllib.error.URLError:
            reason = "network_error"
        except TimeoutError:
            reason = "timeout"
        print(f"QA transport health attempt {attempt+1}/{attempts}: {reason}", flush=True)
        if attempt+1 == attempts:
            raise RuntimeError("QA transport readiness unverified: "+reason)
        sleep(3)


def main():
    data=load_manifest(sys.argv[1])
    origin=os.environ["QA_BRIDGE_ORIGIN"]
    parsed=urllib.parse.urlparse(origin)
    if parsed.scheme!="https" or not re.fullmatch(r"chicagoshining-studio-qa-agent-[0-9]{1,20}-[0-9]{1,8}\.[a-z0-9-]+\.workers\.dev", parsed.netloc) or parsed.path not in ("","/"):
        raise ValueError("Invalid bridge origin")
    nonce=os.environ["QA_TRANSPORT_NONCE"]
    if not re.fullmatch(r"[a-f0-9]{64}",nonce): raise ValueError("Invalid transport nonce")
    endpoint=origin.rstrip("/")+"/"+nonce
    opener=CurlOpener()
    wait_for_transport(opener, endpoint)
    print("QA transport ready",flush=True)
    def call(path,body=None):
        raw=json.dumps(body).encode() if body is not None else None
        if raw is not None and len(raw)>8192:
            raise ValueError("QA body exceeds server budget")
        for attempt in range(3):
            req=urllib.request.Request(endpoint+"/api/internal/qa-agent/"+path,data=raw,headers={"X-Studio-QA-OIDC":token(),"Content-Type":"application/json","Accept":"application/json"})
            try:
                with opener.open(req,timeout=45) as r:
                    if r.headers.get("X-Studio-QA-Transport") != "v2":
                        raise RuntimeError("QA response transport unverified")
                    result=json.load(r)
                    if result.get("ok") is not True: raise RuntimeError("QA response unverified")
                    return result
            except (urllib.error.HTTPError,urllib.error.URLError,TimeoutError) as e:
                if is_unverified_get_404(e, req) and attempt < 2:
                    e.close()
                    print("QA identity GET cold route unverified; bounded retry", flush=True)
                    time.sleep(3*(attempt+1))
                    continue
                if isinstance(e,urllib.error.HTTPError) and e.code not in (429,500,502,503,504):
                    reason=" (transport="+("verified" if e.headers.get("X-Studio-QA-Transport")=="v2" else "unverified")+")"
                    if e.code==403:
                        try:
                            message=json.loads(e.read(2048)).get("error","")
                            match=re.fullmatch(r"Verified Quality Agent workflow required \((encoding|header|identity|key_service(?:_network|_payload|_http_(?:[1-5][0-9]{2}|unknown))?|key_selection|signature)\)",message)
                            if match: reason+=" ("+match.group(1)+")"
                        except Exception:
                            pass
                    raise RuntimeError("QA endpoint rejected request: HTTP "+str(e.code)+reason) from None
                if attempt==2: raise RuntimeError("QA endpoint unavailable after bounded retry") from None
                time.sleep(3*(attempt+1))
    if any(k in data for k in ("media","creative_reviews","narration_media","narration_creative_reviews")):
        media_opener = CurlOpener(max_bytes=32*1024*1024)
        def download(path):
            req=urllib.request.Request(endpoint+"/api/internal/qa-agent/"+path,
                headers={"X-Studio-QA-OIDC":token(),"Accept":"video/mp4"})
            for attempt in range(3):
                try:
                    with media_opener.open(req,timeout=90) as response:
                        if response.headers.get("X-Studio-QA-Transport")!="v2" or response.headers.get("Content-Type")!="video/mp4":
                            raise RuntimeError("Independent media transport unverified")
                        digest=response.headers.get("X-Studio-QA-SHA256","")
                        content=response.read(32*1024*1024+1)
                        if response.headers.get("Content-Length")!=str(len(content)):
                            raise RuntimeError("Independent media length conflict")
                        return content,digest
                except urllib.error.HTTPError as e:
                    if is_unverified_get_404(e, req) and attempt < 2:
                        e.close()
                        print("QA preview GET cold route unverified; bounded retry", flush=True)
                        time.sleep(3*(attempt+1))
                        continue
                    marker = "verified" if e.headers.get("X-Studio-QA-Transport") == "v2" else "unverified"
                    # Only fixed protocol codes and known backend denial reasons
                    # are observable. Never log the URL, nonce, JWT or body.
                    detail = "unclassified"
                    allowed = {
                        "qa_preview_identity_missing", "qa_preview_length_invalid",
                        "qa_preview_body_missing", "qa_preview_read_failed",
                        "qa_preview_digest_mismatch",
                        "Exact preview size unverified", "Exact preview bytes unavailable",
                        "Preview hash does not match render receipt",
                        "Preview revision changed during verification",
                    }
                    try:
                        candidate = json.loads(e.read(2048)).get("error")
                        if isinstance(candidate,str) and candidate in allowed:
                            detail = candidate.lower().replace(" ","_")
                    except (ValueError,AttributeError):
                        pass
                    finally:
                        e.close()
                    raise RuntimeError("Independent media preview HTTP "+str(e.code)+" "+detail+" (transport="+marker+")") from None
                except (urllib.error.URLError,TimeoutError):
                    raise RuntimeError("Independent media transport unavailable") from None
        if "narration_media" in data or "narration_creative_reviews" in data:
            run_narration_manifest(data,call,download)
        else:
            run_media_manifest(data,call,download)
        return
    catalog=call("catalog")
    if not isinstance(catalog.get("tests"),list) or not catalog["tests"]: raise RuntimeError("Authenticated catalog unavailable")
    print("Authenticated QA catalog verified",flush=True)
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
