"""Protected, exact rejection of two held invalid completed attempts; no render/upload/publish."""
import hashlib,json,os,re,subprocess,sys,tempfile
from pathlib import Path
ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\Remotion_Renderer")
RUNNER=ROOT.parent/"pipeline-runner"/"service"
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
CASES=(
 (13010,178,"f2b269c2-4583-4a7e-b88f-5b176d561148","job-20261215015905-41b06894-f200e25a1afeed9b321bae7b534a2a92","ff6e91db8dd207132e2f26f2427da226","fd706c1a0b841f3dfb944e7b6e91adfbac4ea2f1e3495b64ccf81d628b149cad",9873004),
 (13018,147,"b170b967-6426-4365-b62b-df835ba189a8","job-20261217041904-28868eaf-50cbbaa810adbd62d40aae55d20d6e16","08b7ed541d03768e2530ba1881ff3860","1aa0b5eb0afccc5f28a4d206f60c152152b95bcae0e0cb9f5c5d1024059bcb34",9931756),
)
def need(ok,reason):
    if not ok:raise RuntimeError(reason)
def digest(x):return hashlib.sha256(x).hexdigest()
def identity(path):
    need(path.resolve()==path and not path.is_symlink() and path.is_file(),"file_identity")
    s=path.stat()
    need(s.st_nlink==1,"file_identity")
    return s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns
def read(root,directory,key):
    path=root/directory/(digest(key.encode())+".json")
    before=identity(path)
    need(0<before[2]<=4096,"journal_size")
    raw=path.read_bytes()
    need(before==identity(path) and len(raw)==before[2],"journal_changed")
    return json.loads(raw)
def journal(root,case):
    num,planned,claim,job,suffix,sha,size=case
    fn="managed-v1-"+job+"-"+suffix+".mp4"
    a=read(root,"selected-photo-render-admission-v1",claim)
    t=read(root,"selected-photo-terminal-journal-v1",job)
    need(a.get("schema")==t.get("schema")==1 and a.get("claim")==t.get("claim")==claim and a.get("jobId")==t.get("jobId")==job
        and a.get("filename")==t.get("filename")==fn and re.fullmatch("[a-f0-9]{64}",str(a.get("digest"))) and a["digest"]==t.get("admissionDigest")
        and t.get("status")=="completed" and t.get("artifact")=={"bytes":size,"sha256":sha},"terminal_proof_changed")
    return {"ok":True,"schema":"studio.selected-photo-terminal.1","status":"completed","claim_id":claim,"job_id":job,"filename":fn,"artifact":{"sha256":sha,"size_bytes":size}}
def check_streams(raw,planned):
    streams=raw.get("streams",[])
    video=[s for s in streams if s.get("codec_type")=="video"]
    audio=[s for s in streams if s.get("codec_type")=="audio"]
    need(len(video)==1 and len(audio)==1 and video[0].get("nb_frames")=="240" and video[0].get("width")==1080 and video[0].get("height")==1920 and planned in (178,147),"encoded_contract_changed")
    return {"encoded_frames":240,"planned_frames":planned,"width":1080,"height":1920,"audio_present":True}
def evidence(root,case):
    t=journal(root,case)
    directory=root/"out"
    need(directory.resolve()==directory and not directory.is_symlink() and directory.is_dir(),"artifact_directory")
    matches=[p for p in directory.iterdir() if p.name==t["filename"]]
    need(len(matches)==1,"artifact_identity")
    p=matches[0];before=identity(p)
    need(before[2]==case[-1],"artifact_size")
    h=hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""):h.update(chunk)
    need(h.hexdigest()==case[-2] and identity(p)==before,"artifact_changed")
    probe=subprocess.run(["ffprobe","-v","error","-show_entries","stream=codec_type,nb_frames,width,height","-of","json",str(p)],capture_output=True,timeout=30,check=True)
    need(len(probe.stdout)<=8192 and identity(p)==before,"artifact_changed")
    return {"terminal":t,**check_streams(json.loads(probe.stdout),case[1])}
def selftest():
    for case in CASES:
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp).resolve();_,planned,claim,job,suffix,sha,size=case
            fn="managed-v1-"+job+"-"+suffix+".mp4"
            a={"schema":1,"claim":claim,"jobId":job,"filename":fn,"digest":"a"*64}
            t={**a,"admissionDigest":"a"*64,"status":"completed","artifact":{"bytes":size,"sha256":sha}}
            def write(d,k,v):
                p=root/d;p.mkdir(exist_ok=True);(p/(digest(k.encode())+".json")).write_text(json.dumps(v))
            write("selected-photo-render-admission-v1",claim,a)
            write("selected-photo-terminal-journal-v1",job,t)
            assert journal(root,case)["artifact"]["sha256"]==sha
            for bad in ({**t,"status":"failed"},{**t,"claim":"other"},{**t,"artifact":{"bytes":size,"sha256":"0"*64}},{**t,"admissionDigest":"b"*64}):
                write("selected-photo-terminal-journal-v1",job,bad)
                try:journal(root,case)
                except RuntimeError:pass
                else:raise AssertionError("invalid journal admitted")
            valid={"streams":[{"codec_type":"video","width":1080,"height":1920,"nb_frames":"240"},{"codec_type":"audio"}]}
            assert check_streams(valid,planned)["planned_frames"]==planned
            for bad in ({"streams":[]},{"streams":[{**valid["streams"][0],"nb_frames":str(planned)},valid["streams"][1]]},{"streams":[valid["streams"][0]]}):
                try:check_streams(bad,planned)
                except RuntimeError:pass
                else:raise AssertionError("invalid encoded proof admitted")
    print("HELD_REJECTION_FIXTURE_PASS")
def main():
    import requests
    from dotenv import load_dotenv
    load_dotenv(RUNNER/".env",override=False)
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"canonical_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    secret=os.environ["PIPELINE_RUNNER_SHARED_SECRET"]
    need(len(key)>=32 and len(secret)>=24,"credential_unverified")
    with requests.Session() as s:
        s.trust_env=False
        def health():
            w=s.get("http://127.0.0.1:3350/admin/workload",headers={"X-Pipeline-Secret":secret},timeout=10,allow_redirects=False)
            need(w.status_code==200,"runner_health")
            d=w.json()
            need(d.get("ok") is True and d.get("enabled") is True and d.get("database_circuit_phase")=="closed" and d.get("admission_paused") is False and d.get("smv1_maintenance_active") is False
              and all(type(d.get(k)) is int and d[k]==0 for k in ("active_jobs","queued_jobs","active_worker_heavy")),"runner_not_idle")
        health()
        proofs=[evidence(ROOT.resolve(),case) for case in CASES]
        health()
        # One atomic exact-ID transaction. No blind retry on ambiguous acknowledgement.
        r=s.post(PROJECT+"/rest/v1/rpc/studio_4891_retire_held_bad_attempts",headers={"apikey":key,"Authorization":"Bearer "+key},json={"p_evidence":proofs},timeout=20,allow_redirects=False)
        if r.status_code!=200:
            try: payload=r.json()
            except ValueError: payload={}
            code=payload.get("code")
            message=payload.get("message")
            # Static codes only; never emit raw database detail, tokens or rows.
            reason=message if message in {"held_rejection_evidence_shape","held_rejection_evidence_changed","held_rejection_output_fenced","held_rejection_provider_fenced","held_rejection_claim_changed","held_rejection_readback_unverified","held_rejection_count"} else str(code) if re.fullmatch("[0-9A-Z]{5,8}",str(code)) else "unknown"
            print("HELD_REJECTION_HTTP="+str(r.status_code)+"_"+reason,flush=True)
            raise RuntimeError("retirement_not_confirmed")
        data=r.json()
        expected=[{"output":c[0],"claim":c[2],"provider_status":"completed","disposition":"rejected_encoded_frame_mismatch","hold_preserved":True} for c in CASES]
        need(data=={"accepted":True,"settled":expected},"retirement_receipt_unverified")
        print("HELD_REJECTION_PASS="+json.dumps(data,separators=(",",":")),flush=True)
if __name__=="__main__":
    try:
        if sys.argv[1:]==["--self-test"]:selftest()
        elif not sys.argv[1:]:main()
        else:raise RuntimeError("unexpected_arguments")
    except Exception as exc:
        message=str(exc)
        print("HELD_REJECTION_BLOCKED="+(message if isinstance(exc,RuntimeError) and re.fullmatch("[a-z_]+",message) else type(exc).__name__),flush=True)
        sys.exit(1)
