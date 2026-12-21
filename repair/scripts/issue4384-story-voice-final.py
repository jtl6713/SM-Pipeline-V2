"""Final #4384 Story narration evidence: exact existing bytes, no production writes."""
import base64
import hashlib
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import zlib
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler

NUMBERS=[11696,11697,11702,11703,11708,11709,11726,11727,11732,11733,
         11738,11739,11744,11745,11750,11751,11756,11757,11762,11763]
PIN="16509019b8b22f74f1fd1a924800127e13ac510fbd3e75335f82cab4ea77a13c"
PROFILE="3d0d5221-9e53-4513-972c-67b70963a97d"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
SOURCE_NAME="issue4384-story-voice-final.py"
RATE=8000

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        return None

OPENER=build_opener(NoRedirect())

def need(ok,reason):
    if not ok:
        raise ValueError(reason)

def obj(v):
    return json.loads(v) if isinstance(v,str) else v

def sha(v):
    return hashlib.sha256(v).hexdigest()

def media_url(v):
    u=urlsplit(v)
    need(u.scheme=="https" and u.netloc=="media.chicagoshining.com"
         and u.path.startswith("/studio/") and not u.query and not u.fragment,"media_url_identity")

def validate(rows):
    need(isinstance(rows,list) and sorted(r["number"] for r in rows)==NUMBERS,"cohort_identity")
    rows=sorted(rows,key=lambda r:r["number"])
    need(len({r["parent"] for r in rows})==10 and len({r["voice_sha"] for r in rows})==10,"story_source_identity")
    digest=sha("\n".join("|".join(str(r[k]) for k in ("number","record","parent","video_sha","video_size","voice_sha")) for r in rows).encode())
    need(digest==PIN,"cohort_binding_changed")
    need(sum(r["video_size"] for r in rows)<=512*1024*1024,"video_budget")
    for r in rows:
        need(all(re.fullmatch(r"[0-9a-f]{64}",r[k]) for k in ("video_sha","voice_sha")),"digest_identity")
        need(type(r["video_size"]) is int and 0<r["video_size"]<=64*1024*1024,"size_identity")
        need(0<float(r["voice_seconds"])<=10,"voice_duration_identity")
        media_url(r["video_url"]);media_url(r["voice_url"])
    return rows

def export():
    # Exact minimal GET on existing protected Runner host; never print raw URL/key.
    from dotenv import load_dotenv
    load_dotenv(Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service\.env"),override=False)
    need(os.environ.get("SUPABASE_URL","").rstrip("/")==PROJECT,"project_identity")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    need(bool(key),"credential_missing")
    query=urlencode({"select":"output_number,airtable_record_id,content_item_id,content_profile_id,studio_output_type,render_status,review_status,test_run_id,studio_preview_url,error_messages",
                     "output_number":"in.("+",".join(map(str,NUMBERS))+")","limit":"21"})
    req=Request(PROJECT+"/rest/v1/platform_outputs?"+query,headers={"apikey":key,"Authorization":"Bearer "+key})
    with OPENER.open(req,timeout=30) as response:
        raw=response.read(16*1024*1024+1)
    need(len(raw)<=16*1024*1024,"canonical_response_budget")
    out=[]
    for r in json.loads(raw):
        need(r["content_profile_id"]==PROFILE and r["studio_output_type"]=="Story"
             and r["render_status"]=="Rendered" and r["review_status"]=="Approved" and not r["test_run_id"],"lifecycle_identity")
        e=r["error_messages"];v=obj(e["Studio_Story_Voiceover_Receipt_JSON"]);p=obj(e["Studio_Media_Contract_Receipt_JSON"])
        need(v["state"]=="verified" and v["url"]==e["Voiceover_URL"] and p["preview_url"]==r["studio_preview_url"]
             and p["contract"]["frames"]==300 and p["contract"]["required_audio"]["voiceover"] is True,"source_receipt_identity")
        out.append(dict(number=r["output_number"],record=r["airtable_record_id"],parent=r["content_item_id"],
                        video_sha=p["sha256"],video_size=p["size_bytes"],voice_sha=v["sha256"],
                        voice_seconds=v["seconds"],video_url=p["preview_url"],voice_url=v["url"]))
    return validate(out)

def collect():
    # Reuse the reviewed Ops transport/admission and crypto implementation.
    from issue4384_protected_manifest import api,admit,openssl
    commit=os.environ.get("GITHUB_SHA","")
    need(re.fullmatch(r"[0-9a-f]{40}",commit),"commit_identity")
    token=None
    for name in ("OPS_TOKEN_A","OPS_TOKEN_B","OPS_TOKEN_C"):
        candidate=os.environ.get(name)
        if candidate:
            code,body=api("/api/catalog",candidate)
            if code==200 and body.get("ok") is True:
                token=candidate;break
    need(token,"ops_unavailable")
    with tempfile.TemporaryDirectory(prefix="story-voice-manifest-") as folder:
        private=Path(folder)/"ephemeral.pem"
        openssl(["genpkey","-algorithm","RSA","-pkeyopt","rsa_keygen_bits:2048","-pkeyopt","rsa_keygen_pubexp:65537","-out",str(private)])
        private.chmod(0o600)
        modulus=openssl(["rsa","-in",str(private),"-modulus","-noout"]).decode().strip().split("=",1)[1]
        need(re.fullmatch(r"[A-Fa-f0-9]{512}",modulus),"public_key_identity")
        public="<RSAKeyValue><Modulus>"+base64.b64encode(bytes.fromhex(modulus)).decode()+"</Modulus><Exponent>AQAB</Exponent></RSAKeyValue>"
        digest=sha(Path(__file__).read_bytes())
        url="https://raw.githubusercontent.com/jtl6713/SM-Pipeline-V2/"+commit+"/repair/scripts/"+SOURCE_NAME
        command=("$ErrorActionPreference='Stop';"
          "$tmp=Join-Path $env:TEMP ('qa4384-story-voice-'+[guid]::NewGuid().ToString('N')+'.py');"
          "try{"
          f"Invoke-WebRequest -UseBasicParsing -TimeoutSec 35 -Uri '{url}' -OutFile $tmp;"
          f"if((Get-FileHash $tmp -Algorithm SHA256).Hash.ToLowerInvariant() -cne '{digest}'){{throw 'source_hash_mismatch'}};"
          "$encoded=@(& python $tmp --export-manifest);"
          "if($LASTEXITCODE -ne 0 -or $encoded.Count -ne 1){throw 'story_export_failed'};"
          "$bytes=[Convert]::FromBase64String([string]$encoded[0]);"
          "if($bytes.Length -le 0 -or $bytes.Length -gt 16000){throw 'manifest_budget'};"
          "$rsa=New-Object System.Security.Cryptography.RSACryptoServiceProvider;try{"
          f"$rsa.FromXmlString('{public}');"
          "$n=0;for($i=0;$i -lt $bytes.Length;$i+=190){"
          "$length=[Math]::Min(190,$bytes.Length-$i);$chunk=New-Object byte[] $length;"
          "[Array]::Copy($bytes,$i,$chunk,0,$length);$cipher=$rsa.Encrypt($chunk,$true);"
          "Write-Output ('STORY_CIPHER='+$n.ToString()+':'+[Convert]::ToBase64String($cipher));$n++};"
          "Write-Output ('STORY_COUNT='+$n.ToString())"
          "}finally{$rsa.Dispose()}}finally{Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue}")
        job=admit(token,command)
        result=None
        for _ in range(90):
            code,body=api("/api/jobs/"+job,token)
            need(code==200 and body.get("ok") is True,"ops_poll")
            result=body["job"]
            if result["status"] in ("ok","failed"):break
            time.sleep(3)
        need(result and result["status"]=="ok","story_export_failed")
        lines=result.get("log","").splitlines()
        counts=[int(m.group(1)) for line in lines if (m:=re.fullmatch(r"STORY_COUNT=(\d+)",line))]
        chunks=[(int(m.group(1)),base64.b64decode(m.group(2),validate=True)) for line in lines
                if (m:=re.fullmatch(r"STORY_CIPHER=(\d+):([A-Za-z0-9+/=]+)",line))]
        need(len(counts)==1 and 0<counts[0]<=85 and len(chunks)==counts[0]
             and [n for n,_ in chunks]==list(range(counts[0])) and all(len(b)==256 for _,b in chunks),"manifest_cipher_incomplete")
        compressed=b"".join(openssl(["pkeyutl","-decrypt","-inkey",str(private),
                    "-pkeyopt","rsa_padding_mode:oaep","-pkeyopt","rsa_oaep_md:sha1"],cipher) for _,cipher in chunks)
        d=zlib.decompressobj();plain=d.decompress(compressed,128*1024+1)
        need(d.eof and not d.unused_data and not d.unconsumed_tail and len(plain)<=128*1024,"manifest_budget")
        return validate(json.loads(plain))

def fetch(url,path,digest,maximum,expected=None):
    media_url(url)
    req=Request(url,headers={"User-Agent":"chicagoshining-studio-api/publish-dispatch"})
    h=hashlib.sha256();size=0
    with OPENER.open(req,timeout=45) as response,path.open("wb") as f:
        need(response.status==200,"media_http")
        while chunk:=response.read(128*1024):
            size+=len(chunk);need(size<=maximum,"media_budget");h.update(chunk);f.write(chunk)
    need(size>0 and (expected is None or size==expected) and h.hexdigest()==digest,"media_digest")

def pcm(path):
    import numpy as np
    p=subprocess.run(["ffmpeg","-v","error","-nostdin","-xerror","-i",str(path),"-map","0:a:0",
                      "-ac","1","-ar",str(RATE),"-f","f32le","-"],capture_output=True,timeout=50)
    need(p.returncode==0 and 0<len(p.stdout)<=RATE*12*4,"audio_decode")
    x=np.frombuffer(p.stdout,dtype="<f4").astype("float64")
    need(np.isfinite(x).all(),"audio_nonfinite")
    return x

def correlate(source,mix):
    import numpy as np
    from scipy.signal import fftconvolve
    n=len(source)
    need(RATE<=n<=len(mix),"audio_length")
    x=source-source.mean()
    energy=float(x@x)
    need(energy>1e-6,"source_silent")
    # Full-length normalized matched waveform, every possible placement; no
    # short-fragment cherry-picking. 1/8000 s precision.
    numerator=fftconvolve(mix,x[::-1],mode="valid")
    c=np.r_[0.,np.cumsum(mix)];c2=np.r_[0.,np.cumsum(mix*mix)]
    window_energy=np.maximum(0,c2[n:]-c2[:-n]-(c[n:]-c[:-n])**2/n)
    den=np.sqrt(energy*window_energy)
    scores=np.divide(numerator,den,out=np.zeros_like(numerator),where=den>1e-9)
    i=int(np.argmax(scores));score=float(scores[i]);gain=float(numerator[i]/energy)
    return dict(correlation=round(score,5),lag_seconds=round(i/RATE,5),source_gain=round(gain,5),
                source_seconds=round(n/RATE,4),mix_seconds=round(len(mix)/RATE,4))

def selftest():
    import numpy as np
    rng=np.random.default_rng(4384)
    src=rng.normal(0,.1,RATE*4); mix=rng.normal(0,.02,RATE*10)
    offset=341;mix[offset:offset+len(src)]+=.5*src
    r=correlate(src,mix)
    assert r["correlation"]>.9 and abs(r["lag_seconds"]-offset/RATE)<.0002
    assert correlate(rng.normal(0,.1,len(src)),mix)["correlation"]<.1
    for u in ("http://media.chicagoshining.com/studio/a","https://media.chicagoshining.com.evil/studio/a","https://media.chicagoshining.com/studio/a?token=x"):
        try: media_url(u)
        except ValueError: pass
        else: raise AssertionError("invalid media URL")
    print("STORY_VOICE_SELFTEST=PASS full_waveform_positive_and_negative")

def main():
    rows=collect();cache={};observations=[]
    with tempfile.TemporaryDirectory(prefix="qa4384-story-voice-") as folder:
        root=Path(folder)
        for r in rows:
            phase="source"
            try:
                if r["voice_sha"] not in cache:
                    p=root/"voice"
                    fetch(r["voice_url"],p,r["voice_sha"],4*1024*1024)
                    x=pcm(p);p.unlink()
                    need(abs(len(x)/RATE-float(r["voice_seconds"]))<=.3,"voice_duration_mismatch")
                    cache[r["voice_sha"]]=x
                phase="final"
                p=root/"final"
                fetch(r["video_url"],p,r["video_sha"],r["video_size"],r["video_size"])
                mix=pcm(p);p.unlink()
                need(abs(len(mix)/RATE-10)<=.2,"mix_duration_mismatch")
                phase="correlation"
                m=correlate(cache[r["voice_sha"]],mix)
                # An evidence screen only, not a subjective speech/creative gate.
                observed=m["correlation"]>=.45 and m["source_gain"]>0
                result={"output":r["number"],"source_bytes_verified":True,"final_bytes_verified":True,
                        "voice_signal_observed":observed,**m}
            except Exception as e:
                msg=str(e)
                result={"output":r["number"],"voice_signal_observed":False,"phase":phase,
                        "reason":msg if isinstance(e,ValueError) and re.fullmatch(r"[a-z_]+",msg) else type(e).__name__}
            observations.append(result)
            print("STORY_VOICE_OUTPUT="+json.dumps(result,sort_keys=True),flush=True)
    after=collect()
    stable=rows==after
    passed=sum(x["voice_signal_observed"] for x in observations)
    print("STORY_VOICE_SUMMARY="+json.dumps(dict(outputs=20,source_stems_verified=len(cache),voice_signal_observed=passed,
          binding_stable=stable,production_writes=0,render_submissions=0,approval_changes=0,publication_changes=0,
          subjective_listening_verified=False)),flush=True)
    need(stable and passed==20 and len(cache)==10,"story_voice_acceptance_incomplete")

if __name__=="__main__":
    try:
        if sys.argv[1:]==["--export-manifest"]:
            print(base64.b64encode(zlib.compress(json.dumps(export(),separators=(",",":")).encode())).decode())
        elif sys.argv[1:]==["--self-test"]: selftest()
        elif not sys.argv[1:]:main()
        else:raise ValueError("invalid_arguments")
    except Exception as e:
        msg=str(e)
        print("STORY_VOICE_FAILURE="+(msg if isinstance(e,ValueError) and re.fullmatch(r"[a-z_]+",msg) else type(e).__name__),file=sys.stderr)
        sys.exit(1)
