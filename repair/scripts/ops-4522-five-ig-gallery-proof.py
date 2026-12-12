"""Read-only byte proof for exact rejected IG galleries. No approvals or provider writes."""
import hashlib, io, json
from pathlib import Path
from dotenv import dotenv_values
from PIL import Image
import requests

ROOT=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
conf=dotenv_values(ROOT/".env")
project="https://vkwvscgisqsbuwagdvtb.supabase.co"
assert str(conf.get("SUPABASE_URL","")).rstrip("/")==project
key=conf.get("SUPABASE_SERVICE_ROLE_KEY")
assert key
headers={"apikey":key,"Authorization":"Bearer "+key}
for n in (11791,11794,11798,11806,11809):
    try:
        r=requests.get(project+"/rest/v1/platform_outputs",headers=headers,params={"output_number":"eq."+str(n),"select":"airtable_record_id,updated_at,selected_assets,selected_clip_count,render_clip_list,platform,output_status,do_not_publish","limit":2},timeout=20)
        r.raise_for_status()
        rows=r.json(); assert len(rows)==1
        o=rows[0]; assert o["platform"]=="Instagram" and o["output_status"]=="Ready for Review" and o["do_not_publish"] is False and o["selected_assets"] is None
        clips=o["render_clip_list"]; assert len(clips)==o["selected_clip_count"]
        proof=[]
        for i,c in enumerate(clips,1):
            u=c["url"]; assert c["order"]==i and u=="https://media.chicagoshining.com/studio/previews/lettered/"+o["airtable_record_id"]+"/"+str(i-1)+".jpg"
            with requests.get(u,stream=True,timeout=(5,20),allow_redirects=False) as res:
                assert res.status_code==200 and res.headers.get("Content-Type","").split(";")[0].lower()=="image/jpeg"
                b=bytearray()
                for chunk in res.iter_content(65536):
                    b.extend(chunk); assert len(b)<=8*1024*1024
            with Image.open(io.BytesIO(b)) as im:
                assert im.format=="JPEG" and im.size==(1080,1350)
                im.verify()
            proof.append([i,c["mediaAssetRecordId"],c["googleDriveFileId"],u,hashlib.sha256(b).hexdigest()])
        assert len(set(c[4] for c in proof))==len(proof)
        fingerprint=hashlib.sha256(json.dumps(proof,separators=(",",":")).encode()).hexdigest()
        print("IG4522_PROOF="+json.dumps({"output":n,"revision":o["updated_at"],"fingerprint":fingerprint,"hashes":[c[4] for c in proof]}),flush=True)
    except Exception as exc:
        print("IG4522_FAILED="+json.dumps({"output":n,"error":type(exc).__name__}),flush=True)
print("IG4522_DONE",flush=True)
