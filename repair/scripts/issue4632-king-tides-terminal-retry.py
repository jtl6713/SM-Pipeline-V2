"""One exact King Tides terminal failure recovery. No TTS, approval or publishing."""
import hashlib,io,json,os,re,sys,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import parse_qs,urlparse
from uuid import uuid4
RUNNER=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL="http://127.0.0.1:3350"
VERSION="2026-12-16-fb2-invalid-media-fence-975a"
OID="0ef706df-d6f5-4211-af79-2435162789d2"; RECORD="recoeFKi6nCDfhzty"
PARENT="4312c5a5-9614-4961-837a-3d7a17b6ac56"; REQUEST="fcc3d233-27e3-42be-9669-fb34ea00d583"; REQUEST_KEY="recZpT0I3h9BnmdMF"; IDEA="87a6b3c9-1c9f-4dcf-843d-b4ab338a512e"
JOB="job-20261214035703-e29a1b79-43e9e135b96ec5135b7f75893027a23c"; CLAIM="989cbf1f-8953-4d9d-9dc5-bf85701274d0"
ERROR="Download failed 500: http://127.0.0.1:3350/internal/drive-media/1Qu1gA4_EIJ2de6ldrbziwq_vequ8tkkt"
FAILED_SHA="cda438d4459cdbdf668d9c4c07ace7b4df65b555127292acc835bfece520337f"
def need(ok,reason):
    if not ok: raise RuntimeError(reason)
def validate_failure(status,proof,binding):
    need(status.get("jobId")==JOB and status.get("status")=="failed" and not status.get("childPid")
         and status.get("holdsRemotionSlot") is not True and status.get("error")==ERROR,"terminal_status_changed")
    need(proof.get("ok") is True and proof.get("schema")=="studio.selected-photo-terminal.1" and proof.get("job_id")==JOB
         and proof.get("claim_id")==CLAIM and proof.get("filename")==binding["filename"] and proof.get("status")=="failed" and proof.get("artifact") is None,"terminal_proof_changed")
def drive_id(url):
    u=urlparse(url)
    values=parse_qs(u.query).get("id",[])
    need(u.scheme=="https" and u.netloc=="drive.google.com" and u.path=="/uc" and len(values)==1 and re.fullmatch(r"[A-Za-z0-9_-]{10,100}",values[0]),"drive_input_unverified")
    return values[0]
def digest(b): return hashlib.sha256(b).hexdigest()
def image_geometry_ok(index,asset_id,drive,format,size,prior_exact_package):
    if format!="JPEG":return False
    if size==(1080,1920):return True
    # One original, already-accepted 9:16 720p still. The render remains
    # 1080x1920, and its unchanged final R5 media contract must pass.
    return (index,asset_id,drive,size)==(5,"recagt9yr2G9yQg84","1-aeZQw0B6Lm2GXaLlx51jJIDtCb7hOnm",(720,1280)) and prior_exact_package is True
def audio_ledger_ok(narration):
    receipts=narration.get("provider_receipts") or []
    voice=narration.get("voice_id")
    return (len(receipts)==11 and bool(voice)
        and all(isinstance(r,dict) and r.get("provider")=="elevenlabs" and r.get("requested_voice_id")==voice
                and bool(r.get("request_id")) and bool(r.get("history_item_id"))
                and bool(re.fullmatch(r"[0-9a-f]{64}",str(r.get("audio_sha256","")))) for r in receipts)
        and len({r["request_id"] for r in receipts})==11 and len({r["history_item_id"] for r in receipts})==11)
def audio_identity_ok(narration,profile,file_id,url,byte_sha,url_sha):
    return (narration.get("content_id")=="recRjaHVba5em9xVF"
        and narration.get("profile_id")==profile and narration.get("file_id")==file_id and narration.get("url")==url
        and narration.get("audio_sha256")=="2329b7d01c909b786078f5f417b06bed1b76f72d72891901c4db19d6df890abd"
        and byte_sha==narration["audio_sha256"] and narration.get("provider")=="elevenlabs"
        and audio_ledger_ok(narration) and digest(url.encode())==url_sha)
def music_decode_ok(duration,peak,start,loop):
    return bool(duration and duration>start+1 and (duration>=start+50.1 or loop is not False) and peak is not None and peak>-45)
def selftest():
    s={"jobId":JOB,"status":"failed","error":ERROR,"childPid":None,"holdsRemotionSlot":False}
    b={"filename":"original"};p={"ok":True,"schema":"studio.selected-photo-terminal.1","job_id":JOB,"claim_id":CLAIM,"filename":"original","status":"failed","artifact":None}
    validate_failure(s,p,b)
    for bad in (dict(s,status="completed"),dict(s,childPid=42),dict(s,error="wrong"),dict(s,holdsRemotionSlot=True)):
        try:validate_failure(bad,p,b)
        except RuntimeError:pass
        else:raise AssertionError("not terminal")
    for bad in (dict(p,claim_id="other"),dict(p,artifact={}),dict(p,status="completed")):
        try:validate_failure(s,bad,b)
        except RuntimeError:pass
        else:raise AssertionError("wrong proof")
    assert drive_id("https://drive.google.com/uc?id=originalDrive123")=="originalDrive123"
    assert image_geometry_ok(5,"recagt9yr2G9yQg84","1-aeZQw0B6Lm2GXaLlx51jJIDtCb7hOnm","JPEG",(720,1280),True)
    assert not image_geometry_ok(5,"recagt9yr2G9yQg84","1-aeZQw0B6Lm2GXaLlx51jJIDtCb7hOnm","JPEG",(720,1280),False)
    assert not image_geometry_ok(4,"recagt9yr2G9yQg84","1-aeZQw0B6Lm2GXaLlx51jJIDtCb7hOnm","JPEG",(720,1280),True)
    assert not image_geometry_ok(5,"wrong","1-aeZQw0B6Lm2GXaLlx51jJIDtCb7hOnm","JPEG",(720,1280),True)
    assert not image_geometry_ok(5,"recagt9yr2G9yQg84","1-aeZQw0B6Lm2GXaLlx51jJIDtCb7hOnm","JPEG",(1280,720),True)
    url="https://drive.google.com/uc?id=originalDrive123"
    sample={"content_id":"recRjaHVba5em9xVF","profile_id":"profile","file_id":"originalDrive123","url":url,"audio_sha256":"2329b7d01c909b786078f5f417b06bed1b76f72d72891901c4db19d6df890abd","provider":"elevenlabs","voice_id":"voice","provider_receipts":[{"provider":"elevenlabs","requested_voice_id":"voice","request_id":f"req{i}","history_item_id":f"hist{i}","audio_sha256":f"{i+1:064x}"} for i in range(11)]}
    assert audio_ledger_ok(sample)
    assert not audio_ledger_ok(dict(sample,provider_receipts=sample["provider_receipts"][:-1]))
    assert not audio_ledger_ok(dict(sample,provider_receipts=[sample["provider_receipts"][0]]*11))
    assert audio_identity_ok(sample,"profile","originalDrive123",url,sample["audio_sha256"],digest(url.encode()))
    assert not audio_identity_ok(sample,"profile","originalDrive123",url,"wrong",digest(url.encode()))
    assert not audio_identity_ok(sample,"profile","originalDrive123",url,sample["audio_sha256"],sample["audio_sha256"])
    assert music_decode_ok(20,-10,0,True) and not music_decode_ok(20,-10,0,False)
    assert not music_decode_ok(60,-60,0,True)
    print("KING_TIDES_RETRY_FIXTURE_PASS")
def main():
    import requests
    from PIL import Image
    from dotenv import load_dotenv
    need((RUNNER/".env").is_file(),"runner_env_missing")
    os.chdir(RUNNER);sys.path.insert(0,str(RUNNER));load_dotenv(RUNNER/".env",override=False);os.environ["PORT"]="3350"
    need(os.getenv("SUPABASE_URL","").rstrip("/")==PROJECT,"wrong_project")
    from config import PIPELINE_RUNNER_CODE_VERSION
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g
    from supabase_pipeline import _rest,studio_write_source
    from studio_produce.selected_photo_render import current_render_identity
    from studio_produce.selected_photo_r4_launch import snapshot_digest
    from render.selected_photo_harvest import exact_binding,read_status,read_terminal_proof
    from r4.processor import render_snapshot_identity,process_one
    from render.remotion_client import RemotionClient
    from render.settings import get_render_server_url
    from audio.voiceover_duration import probe_audio_duration_bytes
    from audio.speech_activity import probe_max_volume_db
    need(PIPELINE_RUNNER_CODE_VERSION==VERSION and g.enabled(),"runner_version")
    client=AirtableClient();cfg=client._settings
    need(studio_write_source(cfg)=="supabase","canonical_authority")
    rh={"X-Pipeline-Secret":os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    def get(url,headers=None,limit=16*1024*1024):
        with requests.Session() as session:
            session.trust_env=False
            with session.get(url,headers=headers,timeout=(5,30),stream=True,allow_redirects=False) as res:
                need(res.status_code==200,"source_http")
                data=bytearray()
                for part in res.iter_content(65536):
                    data.extend(part);need(len(data)<=limit,"source_size")
                return bytes(data)
    def local(path): return json.loads(get(LOCAL+path,rh))
    def one(table,field,value):
        rows=_rest(cfg,table+"?"+field+"=eq."+value+"&select=*&limit=2","GET")
        need(isinstance(rows,list) and len(rows)==1,"canonical_identity");return rows[0]
    def state():
        return (one("platform_outputs","id",OID),one("production_requests","id",REQUEST),one("idea_candidates","id",IDEA),one("content_items","id",PARENT))
    def health():
        h=local("/health");w=local("/admin/workload")
        need(h.get("version")==VERSION and h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_phase6_write_source")=="supabase" and h.get("supabase_pipeline_writes") is True and h.get("airtable_activity",{}).get("any_activity") is False and w.get("coordination_store_id")==g.coordination_store_id() and not g.recovery_read_only_active() and not g.admission_paused() and not g.maintenance_requested() and not g.circuit_open(),"live_authority")
    health()
    before=state();o,r,i,p=before;b=o["error_messages"];props=o["remotion_props"]
    need(o["output_number"]==12838 and o["airtable_record_id"]==RECORD and o["render_status"]=="Failed" and o["remotion_job_id"]==JOB and b["Remotion_Error_Message"]==ERROR and o["output_status"]=="In Production" and o["do_not_publish"] is False and o["production_approved_at"] is None,"output_changed")
    need(g.producer_queue_state(REQUEST_KEY) in ("paused","queued",None),"producer_owned")
    from airtable.constants import PLATFORM_OUTPUTS_TABLE
    current=client.get_record(PLATFORM_OUTPUTS_TABLE,RECORD)
    identity=current_render_identity(client,current)
    need(identity==props["selected_photo_render_identity"] and snapshot_digest(render_snapshot_identity(current))==props["studio_selected_photo_admission_v1"]["snapshot_sha256"],"source_revision_changed")
    binding=exact_binding(current,identity,JOB,b["Remotion_Status_URL"])
    def terminal():
        status=read_status(binding);proof=read_terminal_proof(binding,"failed")
        validate_failure(status,proof,binding);return proof
    proof=terminal()
    clips=o["render_clip_list"];saved=props["clips"];ids=identity["selected_ids"]
    need(len(clips)==len(saved)==len(ids)==10 and props["durationInFrames"]==o["render_total_frames"]==1503,"clip_manifest_changed")
    # These existing independent destination packages used the identical ordered
    # source manifest, encoded 1503 frames at 1080x1920, and passed human Factory
    # approval. They are read-only evidence, not a source of replacement audio
    # or a way to approve this output.
    sibling=one("platform_outputs","airtable_record_id","rec8NoGQMgrmvoPDS")
    sb=sibling["error_messages"]
    media=sb["Studio_Media_Contract_Receipt_JSON"]
    if isinstance(media,str):media=json.loads(media)
    approval=sb["SM_Factory_Supabase_Approval_Receipt"]
    if isinstance(approval,str):approval=json.loads(approval)
    enc=media["encoded"]
    prior_exact=(sibling["output_number"]==12835 and sibling["content_item_id"]==PARENT and sibling["render_clip_list"]==clips
      and sibling["render_status"]=="Rendered" and sibling["review_status"]=="Approved" and sibling["final_file_storage_status"]=="Uploaded"
      and approval["authority"]=="supabase" and approval["output_number"]==12835 and media["renderer_terminal_proof"]["status"]=="completed"
      and (enc["width"],enc["height"],enc["encoded_frames"],enc["audio_streams"])==(1080,1920,1503,1))
    need(prior_exact,"prior_exact_source_package_unverified")
    hashes=[];geometry=[]
    for idx,(clip,prop,aid) in enumerate(zip(clips,saved,ids)):
        need(clip["mediaAssetRecordId"]==aid and clip["src"]==prop["src"] and clip["durationFrames"]==prop["durationFrames"] and clip["durationFrames"]>0,"source_order_changed")
        a=one("media_assets","airtable_record_id",aid);metadata=a["metadata"]
        need(a["active"] is True and a["do_not_use"] is False and a["asset_status"]=="Available" and metadata["rights_status"]=="Owned" and metadata["content_profile_airtable_id"]=="recpNlNn6U6eq0M9r","source_rights_changed")
        fid=clip["googleDriveFileId"];url=clip["src"]
        need(re.fullmatch(r"[A-Za-z0-9_-]{10,100}",fid) and url.startswith("https://media.chicagoshining.com/studio/previews/item4/"+REQUEST_KEY+"/") and url.endswith("-"+fid+".jpg"),"source_variant_changed")
        a1=get(LOCAL+"/internal/drive-media/"+fid,rh);a2=get(url)
        need(a1==a2,"source_bytes_differ")
        with Image.open(io.BytesIO(a1)) as image:
            need(image_geometry_ok(idx,aid,fid,image.format,image.size,prior_exact),"source_geometry")
            geometry.append(list(image.size));image.verify()
        hashes.append(digest(a1))
    need(hashes[3]==FAILED_SHA and sum(x["durationFrames"] for x in clips)==1503,"failed_source_bytes_changed")
    need(props["voiceover"]["url"]==b["Voiceover_URL"]==p["extras"]["Voiceover_URL"] and props["music"]["url"]==b["Music_URL"],"audio_identity_changed")
    music_asset=one("media_assets","airtable_record_id",b["Selected_Music_Media_Asset_ID"])
    need(music_asset["active"] is True and music_asset["do_not_use"] is False and music_asset["asset_status"]=="Available" and music_asset["metadata"]["rights_status"]=="Owned" and music_asset["google_drive_file_id"]==drive_id(props["music"]["url"]),"music_rights_changed")
    voice=get(LOCAL+"/internal/drive-media/"+drive_id(b["Voiceover_URL"]),rh)
    music=get(LOCAL+"/internal/drive-media/"+drive_id(b["Music_URL"]),rh)
    vd=probe_audio_duration_bytes(voice);md=probe_audio_duration_bytes(music)
    # The encoded sibling receipt's input_source_hashes hash the URL string,
    # not the file bytes. The original parent P2 receipt is the byte authority.
    from p2.narration_provenance import read_receipt
    narration=read_receipt(p["extras"]["Voiceover_Normalization_Details"])
    need(audio_ledger_ok(narration),"narration_provider_ledger_unverified")
    need(digest(voice)==narration.get("audio_sha256"),"narration_byte_checksum_mismatch")
    need(audio_identity_ok(narration,identity["content_profile_id"],drive_id(b["Voiceover_URL"]),b["Voiceover_URL"],digest(voice),media["contract"]["input_source_hashes"]["voiceover"]),"narration_identity_unverified")
    vp=probe_max_volume_db(voice);mp=probe_max_volume_db(music)
    # Narration duration (41.61s) is distinct from the accepted 50.1s
    # composition duration. Remotion's existing music component loops by
    # default, so exact owned/decodable music need not equal video duration.
    start=float(props["music"].get("startFromSeconds") or 0)
    need(vd and abs(vd-41.61)<=0.25 and vp is not None and vp>-45,"narration_decode_unverified")
    need(music_decode_ok(md,mp,start,props["music"].get("loop")),"music_decode_unverified")
    for url in (props["coverUrl"],props["thumbnailUrl"]):
        need(url==o["thumbnail_url"] and url.startswith("https://media.chicagoshining.com/"),"cover_changed")
        with Image.open(io.BytesIO(get(url))) as image:image.verify()
    with Image.open(io.BytesIO(get(LOCAL+"/internal/drive-media/"+drive_id(props["watermarkUrl"]),rh))) as image:image.verify()
    renderer=RemotionClient(get_render_server_url(client))
    need(renderer.selected_photo_admission_ready() and not renderer.slot_busy(),"render_capacity_unavailable")
    # Same cross-process governor and canonical group/claim fence as normal R4.
    # The only write is the one-time atomic audit+claim reservation.
    with g.exact_preparation_slot(wait_seconds=90) as owned:
        owned();health();need(state()==before and one("platform_outputs","airtable_record_id","rec8NoGQMgrmvoPDS")==sibling and terminal()==proof and not renderer.slot_busy(),"precommit_drift")
        current=client.get_record(PLATFORM_OUTPUTS_TABLE,RECORD)
        need(current_render_identity(client,current)==identity and snapshot_digest(render_snapshot_identity(current))==props["studio_selected_photo_admission_v1"]["snapshot_sha256"],"source_revision_changed")
        token=str(uuid4())
        receipt={"terminal_proof":proof,"error":ERROR,"failed_drive_sha256":FAILED_SHA,"source_sha256":hashes,"narration_sha256":digest(voice),"music_sha256":digest(music),"source_geometry":geometry,"prior_identical_source_output":12835,"checked_at":datetime.now(timezone.utc).isoformat()}
        owned()
        saved=_rest(cfg,"rpc/studio_4632_king_tides_retry","POST",{"p_expected":o,"p_expected_request":r,"p_expected_idea":i["payload"],"p_expected_parent":p,"p_new_claim_id":token,"p_receipt":receipt},prefer="return=representation")
        need(isinstance(saved,dict) and saved.get("accepted") is True and saved.get("new_claim_id")==token,"atomic_retry_unconfirmed")
        print("KING_TIDES_RETRY_4632="+json.dumps({"output":12838,"status":"replacement_claim_reserved","claim_id":token}),flush=True)
        owned()
        result=process_one(output_record_id=RECORD)
        after=one("platform_outputs","id",OID);marker=after["error_messages"]["Studio_Selected_Photo_Render_Claim"]
        need(result.get("processed") is True and marker["claim_id"]==token and marker["state"]=="attached" and after["remotion_job_id"]==result.get("job_id") and after["remotion_job_id"]!=JOB,"replacement_admission_unconfirmed")
        print("KING_TIDES_RETRY_4632="+json.dumps({"output":12838,"status":"replacement_claim_attached","claim_id":token,"job_id":after["remotion_job_id"]}),flush=True)
    # Existing R5 and QA retain ownership; never start another render.
if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:
        try:main()
        except Exception as exc:
            reason=str(exc) if isinstance(exc,RuntimeError) and re.fullmatch(r"[a-z0-9_]+",str(exc)) else type(exc).__name__
            print("KING_TIDES_RETRY_BLOCKED="+reason,flush=True);sys.exit(1)
