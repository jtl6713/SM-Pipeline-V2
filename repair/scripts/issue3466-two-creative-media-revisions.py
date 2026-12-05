"""Read-only exact approved final file audit. No creative, approval, hold or provider writes."""
import os,sys,json,hashlib,subprocess,tempfile,re
from pathlib import Path
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
ROWS=[
 {"output":10835,"rid":"recgeicEbdlbmQiv5","profile":"recgtK8Z7eNADNtVy","content":"recPR0zMv6j27MZJz","drive":"1aWyb-OkXhJ9GwWkg3VWruTaivdms6pTL","expected_sha":"cde325819144408f3341c23287637f9ab19aed9cd62c69332d91e49dd8d04875","approval":"62fab678-0133-42d3-ba62-52e998cbc243","preview":None,"size":2194946},
 {"output":11307,"rid":"rec5Uan8VDPoYosN5","profile":"recpNlNn6U6eq0M9r","content":"recKTD3ZnQpNxxvgH","drive":"1aot32dcUKhOXRLXRfbPGkfV32nDLVlbX","expected_sha":"251f1f52afcfccdcb53327c5384b72ba7ae387619258ab99933e7c8113e6eea8","approval":"c926cf36-e993-42c9-816c-b0366265641f","preview":"https://media.chicagoshining.com/studio/previews/recWAZYeW0AjXRzfU/jobs/job-20261125141027-f34376c3.mp4","size":11978663}
]
def require(ok,reason):
 if not ok: raise ValueError(reason)
def read(table,params):
 import requests
 key=os.environ["SUPABASE_SERVICE_ROLE_KEY"]
 response=requests.get(PROJECT+"/rest/v1/"+table,params=params,headers={"apikey":key,"Authorization":"Bearer "+key},timeout=20)
 require(response.ok,"canonical_read_failed")
 rows=response.json()
 require(isinstance(rows,list) and len(rows)==1,"canonical_identity_not_unique")
 return rows[0]
def bounded_cdn(url):
 import requests
 require(re.fullmatch(r"https://media\.chicagoshining\.com/studio/previews/[A-Za-z0-9_./-]+",url) is not None,"cdn_identity_invalid")
 with requests.get(url,stream=True,allow_redirects=False,timeout=(10,40)) as res:
  require(res.status_code==200 and res.headers.get("Content-Type","").startswith("video/"),"preview_unavailable")
  data=bytearray()
  for chunk in res.iter_content(65536):
   data.extend(chunk)
   require(len(data)<=40*1024*1024,"preview_too_large")
  return bytes(data)
def manifest(row):
 a=(row.get("selected_assets") or {}).get("selected_clips") or []
 b=row.get("render_clip_list") or []
 def tuples(xs):
  return [(c.get("order"),c.get("media_asset_record_id") or c.get("mediaAssetRecordId"),c.get("asset_name") or c.get("assetName")) for c in xs]
 return tuples(a),tuples(b)
def synthetic():
 assert [x["output"] for x in ROWS]==[10835,11307]
 assert all(re.fullmatch("[0-9a-f]{64}",x["expected_sha"]) for x in ROWS)
 assert manifest({"selected_assets":{"selected_clips":[{"order":1,"media_asset_record_id":"a"}]},"render_clip_list":[{"order":1,"media_asset_record_id":"a"}]})[0]==[(1,"a",None)]
 print("ISSUE3466_STATIC_PASS")
def main():
 import requests
 from dotenv import load_dotenv
 synthetic()
 require((BASE/".env").is_file(),"runner_env_missing")
 load_dotenv(BASE/".env",override=False)
 if not os.getenv("PORT","").strip(): os.environ["PORT"]="3350"
 sys.path.insert(0,str(BASE))
 require(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_project")
 from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
 from integrations.google_drive import GoogleDriveClient
 require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
 h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
 require(h.get("ok") is True and h.get("studio_write_source")=="supabase","canonical_runner_unavailable")
 results=[]
 with resource_slot("recovery_media_stage",key="issue3466-two-creative-media-revisions",limit=1,wait_seconds=0):
  client=GoogleDriveClient()
  with tempfile.TemporaryDirectory() as td:
   for x in ROWS:
    result={"output":x["output"],"verified":False,"creative_verified":False}
    try:
     require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
     params={"output_number":"eq."+str(x["output"]),"select":"*","limit":2}
     o=read("platform_outputs",params)
     f=o["error_messages"]
     a=f.get("SM_Factory_Supabase_Approval_Receipt") or {}
     require(o["airtable_record_id"]==x["rid"] and o["content_item_airtable_id"]==x["content"] and a.get("profile_record_id")==x["profile"] and a.get("request_id")==x["approval"] and a.get("actor_provenance")=="authenticated_factory_submission" and o["final_file_url"]=="https://drive.google.com/file/d/"+x["drive"]+"/view" and o["studio_preview_url"]==x["preview"] and o["review_status"]=="Approved" and o["output_status"]=="Approved for Publishing" and o["platform"]=="TikTok" and o["platform_output_type"]=="TikTok Video" and o["publish_hold_reason"] and not o["published_at"] and not o["platform_post_url"],"approved_revision_changed")
     data,mime=client.download_file(x["drive"])
     require(str(mime).startswith("video/") and len(data)==x["size"] and len(data)<=40*1024*1024,"final_bytes_invalid")
     result["final_sha256"]=hashlib.sha256(data).hexdigest()
     require(result["final_sha256"]==x["expected_sha"],"final_hash_changed")
     p=Path(td)/(str(x["output"])+".mp4")
     p.write_bytes(data)
     meta=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(p)],timeout=30))
     vs=[s for s in meta["streams"] if s["codec_type"]=="video"]
     au=[s for s in meta["streams"] if s["codec_type"]=="audio"]
     require(len(vs)==1 and len(au)==1,"stream_count_invalid")
     result.update(frames=int(vs[0]["nb_frames"]),seconds=float(vs[0]["duration"]),width=vs[0]["width"],height=vs[0]["height"],video_codec=vs[0]["codec_name"],audio_codec=au[0]["codec_name"])
     result["duration_verified"]=abs(result["seconds"]-30)<0.1 and result["frames"]==900
     result["preview_byte_identical_to_final"]=None if x["preview"] is None else hashlib.sha256(bounded_cdn(x["preview"])).hexdigest()==result["final_sha256"]
     sel,render=manifest(o)
     result.update(manifest_count=len(sel),selected_rendered_match=sel==render,source_names=[c[2] for c in sel],preview_missing=x["preview"] is None)
     require(read("platform_outputs",params)==o,"canonical_revision_changed")
     result["verified"]=result["duration_verified"] and result["width"]==1080 and result["height"]==1920 and result["preview_byte_identical_to_final"] is not False
    except Exception as exc:
     result["reason"]=str(exc) if isinstance(exc,ValueError) and str(exc) in ("approved_revision_changed","final_bytes_invalid","final_hash_changed","stream_count_invalid","canonical_revision_changed","governor_unavailable","preview_unavailable","preview_too_large") else "probe_unavailable"
    finally:
     (Path(td)/(str(x["output"])+".mp4")).unlink(missing_ok=True)
    results.append(result)
 print("ISSUE3466_CREATIVE_MEDIA_PROOFS="+json.dumps({"outcomes":results,"verified":sum(r["verified"] for r in results),"production_writes":0,"provider_writes":0,"release_authorized":False}),flush=True)
if __name__=="__main__":
 if sys.argv[1:]==["--synthetic"]: synthetic()
 else: main()
