"""Narrow encrypted manifest transport via existing protected Ops. No media bytes on the host."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
import zlib

BASE="https://ops.chicagoshining.com"

def need(ok, reason):
    if not ok:
        raise ValueError(reason)

def api(path,token,payload=None):
    # Use the same curl transport as the successfully exercised protected
    # observation workflow. Never log authorization or response bodies.
    need(re.fullmatch(r"/api/(?:catalog|status|shell|jobs/[a-f0-9-]{36})",path) is not None,"ops_path_invalid")
    need(isinstance(token,str) and token and "\r" not in token and "\n" not in token,"ops_token_invalid")
    with tempfile.TemporaryDirectory(prefix="qa4384-http-") as folder:
        out=Path(folder)/"response.json"
        args=["curl","-sS","--max-time","25","--max-filesize","524288",
              "-o",str(out),"-w","%{http_code}","-H","Authorization: Bearer "+token]
        data=None
        if payload is not None:
            args+=["-X","POST","-H","Content-Type: application/json","--data-binary","@-"]
            data=json.dumps(payload).encode()
        p=subprocess.run(args+[BASE+path],input=data,capture_output=True,timeout=30,check=False)
        need(p.returncode==0 and re.fullmatch(rb"\d{3}",p.stdout) is not None,"ops_transport_failed")
        status=int(p.stdout)
        if status not in (200,202):
            return status,{}
        need(out.is_file() and out.stat().st_size<=524288,"ops_response_budget")
        return status,json.loads(out.read_bytes())


def openssl(args, data=None):
    p=subprocess.run(["openssl",*args],input=data,capture_output=True,timeout=30,check=False)
    need(p.returncode==0,"ephemeral_crypto_failed")
    return p.stdout

def admit(token, command, request=api, sleep=time.sleep):
    # Only retry confirmed busy. Ambiguous POST acceptance is terminal.
    for attempt in range(24):
        status,obj=request("/api/status",token)
        need(status==200 and obj.get("ok") is True and "activeJobId" in obj,
             "ops_manifest_status_unverified")
        if obj["activeJobId"] is not None:
            print("QA4384_OPS_BUSY="+str(attempt+1),flush=True)
            sleep(10)
            continue
        status,obj=request("/api/shell",token,{"command":command,"confirm":True})
        print("QA4384_OPS_ADMISSION_HTTP="+str(status),flush=True)
        if status==202:
            job=obj.get("job",{}).get("id") if isinstance(obj.get("job"),dict) else None
            need(isinstance(job,str) and re.fullmatch(r"[a-f0-9-]{36}",job),
                 "ops_manifest_job_unverified")
            return job
        need(status==409,"ops_manifest_admission_rejected")
        sleep(10)
    raise ValueError("ops_manifest_busy_budget_exhausted")


def self_test():
    job="12345678-1234-1234-1234-123456789abc"
    def run(responses):
        calls=[]
        def request(path,token,payload=None):
            calls.append(path)
            return next(responses)
        try:
            return admit("fixture","read-only",request,lambda _:None),calls
        except ValueError as e:
            return str(e),calls
    idle=(200,{"ok":True,"activeJobId":None})
    busy=(200,{"ok":True,"activeJobId":job})
    result,calls=run(iter([busy,idle,(409,{}),idle,(202,{"job":{"id":job}})]))
    assert result==job and calls==["/api/status","/api/status","/api/shell","/api/status","/api/shell"]
    for response in [(503,{}),(202,{}),(202,{"job":{"id":"bad"}})]:
        result,calls=run(iter([idle,response]))
        assert result.startswith("ops_manifest_") and calls.count("/api/shell")==1
    result,calls=run(iter([busy]*24))
    assert result=="ops_manifest_busy_budget_exhausted" and "/api/shell" not in calls
    print("QA4384_MANIFEST_ADMISSION_FIXTURES=PASS")


def collect(source):
    sha=os.environ.get("GITHUB_SHA","")
    need(re.fullmatch(r"[0-9a-f]{40}",sha) is not None,"source_commit_unverified")
    need(source.name=="issue4384-existing-artifact-qa.py","source_path_unverified")
    token=None
    for name in ("OPS_TOKEN_A","OPS_TOKEN_B","OPS_TOKEN_C"):
        candidate=os.environ.get(name)
        if candidate:
            status,obj=api("/api/catalog",candidate)
            print("QA4384_CATALOG_HTTP="+str(status),flush=True)
            if status==200 and obj.get("ok") is True:
                token=candidate;break
    need(token,"protected_ops_unavailable")
    with tempfile.TemporaryDirectory(prefix="qa4384-crypto-") as folder:
        private=Path(folder)/"ephemeral.pem"
        openssl(["genpkey","-algorithm","RSA","-pkeyopt","rsa_keygen_bits:2048","-pkeyopt","rsa_keygen_pubexp:65537","-out",str(private)])
        private.chmod(0o600)
        modulus=openssl(["rsa","-in",str(private),"-modulus","-noout"]).decode().strip().split("=",1)[1]
        need(re.fullmatch(r"[A-Fa-f0-9]{512}",modulus) is not None,"public_key_unverified")
        public="<RSAKeyValue><Modulus>"+base64.b64encode(bytes.fromhex(modulus)).decode()+"</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>"
        digest=hashlib.sha256(source.read_bytes()).hexdigest()
        url="https://raw.githubusercontent.com/jtl6713/SM-Pipeline-V2/"+sha+"/repair/scripts/"+source.name
        # Manifest plaintext exists only in memory on the host; no raw URLs, credentials or media logged.
        command=("$ErrorActionPreference='Stop';"
            "$tmp=Join-Path $env:TEMP ('qa4384-manifest-'+[guid]::NewGuid().ToString('N')+'.py');"
            "try{"
            f"Invoke-WebRequest -UseBasicParsing -TimeoutSec 35 -Uri '{url}' -OutFile $tmp;"
            f"if((Get-FileHash $tmp -Algorithm SHA256).Hash.ToLowerInvariant() -cne '{digest}'){{throw 'source_hash_mismatch'}};"
            "$encoded=@(& python $tmp --export-manifest);"
            "if($LASTEXITCODE -ne 0 -or $encoded.Count -ne 1){throw 'manifest_export_failed'};"
            "$bytes=[Convert]::FromBase64String([string]$encoded[0]);"
            "if($bytes.Length -le 0 -or $bytes.Length -gt 100000){throw 'manifest_size_invalid'};"
            "$rsa=New-Object System.Security.Cryptography.RSACryptoServiceProvider;"
            "try{"
            f"$rsa.FromXmlString('{public}');"
            "$n=0;for($i=0;$i -lt $bytes.Length;$i+=190){"
            "$length=[Math]::Min(190,$bytes.Length-$i);$chunk=New-Object byte[] $length;"
            "[Array]::Copy($bytes,$i,$chunk,0,$length);"
            "$cipher=$rsa.Encrypt($chunk,$true);"
            "Write-Output ('QA4384_CIPHER='+$n.ToString()+':'+[Convert]::ToBase64String($cipher));$n++};"
            "Write-Output ('QA4384_CIPHER_COUNT='+$n.ToString())"
            "}finally{$rsa.Dispose()}"
            "}finally{Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue}")
        job=admit(token,command)
        result=None
        for _ in range(90):
            status,obj=api("/api/jobs/"+job,token)
            need(status==200 and obj.get("ok") is True,"ops_manifest_poll_unverified")
            result=obj["job"]
            if result["status"] in ("ok","failed"):break
            time.sleep(3)
        need(result and result["status"]=="ok","ops_manifest_export_failed")
        lines=result.get("log","").splitlines()
        counts=[int(m.group(1)) for line in lines if (m:=re.fullmatch(r"QA4384_CIPHER_COUNT=(\d+)",line))]
        chunks=[(int(m.group(1)),base64.b64decode(m.group(2),validate=True)) for line in lines
                if (m:=re.fullmatch(r"QA4384_CIPHER=(\d+):([A-Za-z0-9+/=]+)",line))]
        need(len(counts)==1 and 0<counts[0]<=527 and len(chunks)==counts[0]
             and [n for n,_ in chunks]==list(range(counts[0])) and all(len(b)==256 for _,b in chunks),"encrypted_manifest_incomplete")
        compressed=b"".join(openssl(["pkeyutl","-decrypt","-inkey",str(private),
                    "-pkeyopt","rsa_padding_mode:oaep","-pkeyopt","rsa_oaep_md:sha1"],cipher) for _,cipher in chunks)
        d=zlib.decompressobj(); plaintext=d.decompress(compressed,2*1024*1024+1)
        need(d.eof and not d.unused_data and not d.unconsumed_tail and len(plaintext)<=2*1024*1024,"manifest_decompression_budget")
        rows=json.loads(plaintext)
        need(isinstance(rows,list) and len(rows)==60,"manifest_count_invalid")
        return rows


if __name__ == "__main__":
    self_test()
