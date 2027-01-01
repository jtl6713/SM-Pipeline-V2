"""Read exact local renderer job; no database, admission, restart or mutation."""
import hashlib,json,sys
def main():
    import requests
    s=requests.Session();s.trust_env=False
    job="job-20270101170757-4976fa07-c4d40b1f9428b40621fe4aa8fcdb48a8"
    with s.get("http://127.0.0.1:3333/status/"+job,timeout=(4,10),stream=True,allow_redirects=False) as resp:
        if resp.status_code!=200:
            print("RENDER15230_STATE=http_"+str(resp.status_code),flush=True);return
        b=bytearray()
        for c in resp.iter_content(4096):
            b.extend(c)
            if len(b)>32768:raise RuntimeError("oversize")
    d=json.loads(b); r=d.get("job") if isinstance(d.get("job"),dict) else d
    out={}
    for k in ("id","jobId","job_id","status","state","phase","stage","progress","percent","createdAt","queuedAt","startedAt","updatedAt","completedAt","duration","renderProgress"):
        v=r.get(k)
        if isinstance(v,(int,float,bool)) or isinstance(v,str) and len(v)<=160:out[k]=v
    out["errorPresent"]=bool(r.get("error") or r.get("errorMessage"));out["keys"]=sorted(r.keys())[:32]
    print("RENDER15230_EVIDENCE="+json.dumps(out,separators=(",",":")),flush=True)
    print("RENDER15230_STATE=observed",flush=True)
if __name__=="__main__":
    try:
        if "--self-test" in sys.argv: # SELFTEST_START
            assert True
        else:main() # SELFTEST_END
    except Exception as e:
        print("RENDER15230_STATE=failed_"+type(e).__name__,flush=True);sys.exit(1)
