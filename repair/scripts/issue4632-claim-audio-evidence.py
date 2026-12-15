"""Bounded read-only evidence for the exact #4632 render and existing-audio cohorts."""
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys

BASE = Path(r"D:\Content Creation\ChicagoShining Pipeline")
RUNNER = BASE / "Services" / "pipeline-runner" / "service"
LEDGER = BASE / "Services" / "Remotion_Renderer" / "selected-photo-render-admission-v1"
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL = "http://127.0.0.1:3350"
RENDER = "http://127.0.0.1:3333"
TARGETS = {
    12990:"19c826c0-e2b3-4773-8063-42c97aae1f17",
    12925:"648e8733-4ac4-449c-a525-c5b102334ec0",
    12926:"bb65ce6a-233b-4924-9f70-bbf9db37883a",
    12932:"4bd8ff51-9951-4e2a-b913-86d361a9339e",
    12933:"7860e09a-ed62-4ab3-b670-4f87bb3cfee9",
    13010:"f2b269c2-4583-4a7e-b88f-5b176d561148",
    13017:"ced658f1-5df5-4b75-940c-39b57acc3080",
    13100:"4f575739-f0e7-4807-a0ef-058a7cdb23ca",
    13101:"b51c9638-7c8e-44e9-b39c-6d3da69ac718",
    13104:"613c4d28-b053-4a22-8c34-842671eebe0d",
    13105:"19db8bfd-ae72-47fe-b049-06998c1fc313",
    13137:"cc49ca7f-fa76-40d7-8246-da3921a5c25c",
    13138:"0484ea5f-255c-4484-b020-6e22e9aa6cab",
    13140:"19621c02-04df-44ee-a9b3-d0d7672017b7",
}
AUDIO_FAMILIES = {2461,2464,2466,2476,2490,2491,2494}
JOB = re.compile(r"job-\d{14}-[a-f0-9]{8}-[a-f0-9]{32}")
SHA = re.compile(r"[a-f0-9]{64}")
DRIVE = re.compile(r"[A-Za-z0-9_-]{10,200}")
def require(ok, reason):
    if not ok:
        raise ValueError(reason)
def emit(tag, data):
    print(tag+"="+json.dumps(data,separators=(",",":")),flush=True)
def journal_file(key):
    # A fixed identity, never a supplied path. Do not create missing directories.
    root=LEDGER.resolve(strict=True)
    require(root==LEDGER.absolute() and root.is_dir() and not LEDGER.is_symlink(),"journal_root_unverified")
    name=hashlib.sha256(key.encode()).hexdigest()+".json"
    p=root/name
    try:
        s=p.lstat()
    except FileNotFoundError:
        return None
    require(stat.S_ISREG(s.st_mode) and not p.is_symlink() and s.st_nlink==1 and 0<s.st_size<=4096 and p.resolve(strict=True)==p,"journal_file_unverified")
    with p.open("rb") as f:
        b=f.read(4097)
    require(len(b)<=4096,"journal_size")
    return json.loads(b)
def admission_valid(r, token):
    return (isinstance(r,dict) and r.get("schema")==1 and r.get("claim")==token
        and isinstance(r.get("digest"),str) and SHA.fullmatch(r["digest"])
        and isinstance(r.get("jobId"),str) and JOB.fullmatch(r["jobId"])
        and isinstance(r.get("filename"),str)
        and re.fullmatch("managed-v1-"+re.escape(r["jobId"])+r"-[a-f0-9]{32}\.mp4",r["filename"])
        and r.get("recoveryProtocol") in (None,1))
def execution_valid(r, a, kind):
    return (isinstance(r,dict) and all(r.get(k)==v for k,v in
        {"schema":1,"claim":a["claim"],"jobId":a["jobId"],"digest":a["digest"],"kind":kind}.items())
        and type(r.get("pid")) is int and r["pid"]>0 and type(r.get("at")) is int and r["at"]>0)
def audio_receipt(extras,parent):
    marker="[runner-narration-v1] "
    lines=[x[len(marker):] for x in str(extras.get("Voiceover_Normalization_Details") or "").splitlines() if x.startswith(marker)]
    require(len(lines)==1,"audio_receipt_missing")
    r=json.loads(lines[0])
    script=extras.get("Voiceover_Script")
    fid=extras.get("Voiceover_Google_Drive_File_ID")
    url=extras.get("Voiceover_URL")
    require(r.get("version")==1 and r.get("content_id")==parent
        and r.get("file_id")==fid and isinstance(fid,str) and DRIVE.fullmatch(fid)
        and r.get("url")==url=="https://drive.google.com/uc?id="+fid+"&export=download"
        and isinstance(script,str) and r.get("script_sha256")==hashlib.sha256(script.encode()).hexdigest()
        and isinstance(r.get("audio_sha256"),str) and SHA.fullmatch(r["audio_sha256"])
        and extras.get("Voiceover_Normalization_Status")=="Normalized","audio_identity_unverified")
    return r
def main():
    import requests
    from dotenv import load_dotenv
    require((RUNNER/".env").is_file(),"runner_env_missing")
    load_dotenv(RUNNER/".env",override=False)
    require(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    sb={"apikey":key,"Authorization":"Bearer "+key}
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url, headers=None, params=None, limit=4*1024*1024):
        with requests.Session() as session:
            session.trust_env=False
            with session.get(url,headers=headers,params=params,timeout=(5,20),allow_redirects=False,stream=True) as res:
                if res.status_code!=200:
                    return res.status_code,b""
                body=bytearray()
                for chunk in res.iter_content(65536):
                    body.extend(chunk)
                    require(len(body)<=limit,"response_limit")
                return 200,bytes(body)
    def rows(table,params):
        code,body=get(PROJECT+"/rest/v1/"+table,sb,params)
        require(code==200,"canonical_read_failed")
        value=json.loads(body)
        require(isinstance(value,list),"canonical_shape")
        return value
    outputs=rows("platform_outputs",{"output_number":"in.("+",".join(map(str,TARGETS))+")","select":"id,output_number,output_status,render_status,remotion_job_id,do_not_publish,final_file_url,studio_preview_url","limit":20})
    claims=rows("studio_render_claims_4403",{"claim_id":"in.("+",".join(TARGETS.values())+")","select":"claim_id,output_id,state,job_id,terminal_proof,qa_receipt","limit":20})
    out={o["output_number"]:o for o in outputs}
    by_claim={c["claim_id"]:c for c in claims}
    require(len(out)==len(outputs) and len(by_claim)==len(claims),"duplicate_identity")
    for number,token in TARGETS.items():
        result={"output":number,"state":"unverified"}
        try:
            o=out[number]; c=by_claim[token]
            require(c["output_id"]==o["id"],"canonical_identity_changed")
            result.update(canonical=c["state"],held=o["do_not_publish"],terminal=bool(c["terminal_proof"]),qa=bool(c["qa_receipt"]))
            if c["state"]=="settled":
                result["state"]="already_settled"
            else:
                a=journal_file(token)
                if a is None:
                    result["state"]="no_local_receipt"
                else:
                    require(admission_valid(a,token),"admission_invalid")
                    require(c["job_id"] in (None,a["jobId"]),"provider_identity_changed")
                    attempts=[]
                    if a.get("recoveryProtocol")==1:
                        for kind in ("attempt-1","attempt-2","attempt-3","render-start"):
                            e=journal_file("execution-v1:"+token+":"+kind)
                            if e is not None:
                                require(execution_valid(e,a,kind),"execution_invalid")
                                attempts.append(kind)
                    code,body=get(RENDER+"/status/"+a["jobId"])
                    result.update(state="receipt_present",attempt_count=sum(k.startswith("attempt-") for k in attempts),render_started="render-start" in attempts,http=code)
                    if code==200:
                        status=json.loads(body)
                        require(status.get("jobId")==a["jobId"],"status_identity_changed")
                        result["provider_status"]=status.get("status") if status.get("status") in ("preparing","queued","rendering","completed","failed","cancelled") else "other"
        except Exception as exc:
            result.update(state="unverified",error_type=type(exc).__name__)
        emit("CLAIM4632",result)
    parents=rows("content_items",{"content_number":"in.("+",".join(map(str,sorted(AUDIO_FAMILIES)))+")","select":"id,airtable_record_id,content_number,content_profile_id,extras","limit":10})
    children=rows("platform_outputs",{"content_number":"in.("+",".join(map(str,sorted(AUDIO_FAMILIES)))+")","select":"content_item_id,content_number,do_not_publish,error_messages,render_status,remotion_job_id","limit":50})
    for number in sorted(AUDIO_FAMILIES):
        result={"content":number,"state":"unverified"}
        try:
            match=[p for p in parents if p["content_number"]==number]
            require(len(match)==1,"parent_identity")
            p=match[0]; r=audio_receipt(p["extras"],p["airtable_record_id"])
            require(r.get("profile_id")==p["content_profile_id"],"profile_identity")
            family=[o for o in children if o["content_number"]==number]
            require(len(family)==(4 if number==2494 else 6) and all(o["content_item_id"]==p["id"] and o["error_messages"].get("Voiceover_URL")==r["url"] for o in family),"family_audio_changed")
            code,body=get(LOCAL+"/internal/drive-media/"+r["file_id"],rh,limit=32*1024*1024)
            exact=code==200 and len(body)>1000 and hashlib.sha256(body).hexdigest()==r["audio_sha256"]
            result.update(state="original_bytes_verified" if exact else "audio_unverified",http=code,unheld=sum(o["do_not_publish"] is False for o in family),held=sum(o["do_not_publish"] is True for o in family))
        except Exception as exc:
            result.update(state="unverified",error_type=type(exc).__name__)
        emit("AUDIO4632",result)
    # The exact second Brickell admission was not confirmed; do not touch
    # either marker or create a new render. Record existence and canonical
    # activity only, never the contents of local markers.
    second=rows("platform_outputs",{"output_number":"eq.12991","select":"id,output_number,render_status,remotion_job_id,do_not_publish","limit":2})
    require(len(second)==1 and second[0]["output_number"]==12991,"brickell_identity")
    second_claims=rows("studio_render_claims_4403",{"output_id":"eq."+second[0]["id"],"select":"claim_id,state","limit":2})
    emit("BRICKELL4632",{"output":12991,"marker_present":os.path.lexists(RUNNER/"issue4632-brickell-r4-12991-once.json"),
        "job_present":bool(second[0]["remotion_job_id"]),"claim_count":len(second_claims),"held":second[0]["do_not_publish"]})
    emit("EVIDENCE4632",{"claims":len(TARGETS),"families":len(AUDIO_FAMILIES),"production_mutations":0})
def selftest():
    token=TARGETS[12925]
    job="job-20261215062427-12345678-"+"a"*32
    a={"schema":1,"claim":token,"digest":"b"*64,"jobId":job,"filename":"managed-v1-"+job+"-"+"c"*32+".mp4","recoveryProtocol":1}
    assert admission_valid(a,token)
    assert not admission_valid(dict(a,filename="../other.mp4"),token)
    assert not admission_valid(a,TARGETS[12926])
    e={"schema":1,"claim":token,"jobId":job,"digest":a["digest"],"kind":"attempt-1","pid":7,"at":1}
    assert execution_valid(e,a,"attempt-1")
    assert not execution_valid(dict(e,jobId="other"),a,"attempt-1")
    assert not execution_valid(e,a,"render-start")
    print("EVIDENCE4632_SELFTEST=PASS")
if __name__=="__main__":
    if "--self-test" in sys.argv:
        selftest()
    else:
        try:
            main()
        except Exception as exc:
            print("EVIDENCE4632_STOP="+type(exc).__name__,flush=True)
            sys.exit(1)
