"""One exact, nonpublishing repair of Geneva's existing selected-photo draft."""
import hashlib
import io
import os
import re
import sys
import threading
import uuid
from datetime import datetime, timezone
from urllib.parse import quote

IDEA = "rec9892fa65d1ab7e"
IDEA_UUID = "8c70391e-4c4d-46db-8644-257d85c4d040"
INTENT = "6f77290f-232f-4273-a99d-533b4bfc7f19"
DRAFT = "recR6L9zaB206JLnO"
PROFILE = "recT2rbKX3MF7cVFU"
IDS = ["rec9kdcQwby90czsJ","recInPkrEDwPcqx9t","recLjceoc8HuTaP4u","recKYH1WyELS7bsr7","rec7jyhTd3EdJUsXY","recJuSbB0IfcJi0C2"]
ASSET = IDS[0]
PENDING = "Studio_Selected_VO_Pending"
MARK = re.compile(r"\[watermarked:chicagoshining[^\]]*\]", re.I)

def need(ok, code):
    if not ok:
        raise RuntimeError(code)

def stamp():
    return datetime.now(timezone.utc).isoformat()

def check_idea(row):
    p = row["payload"].get(PENDING) or {}
    need(row["airtable_record_id"] == IDEA and row["id"] == IDEA_UUID and
         row["status"] == "Generated" and row.get("production_mode") in (None, "", "automatic") and
         not row["payload"].get("Studio_Hold_At") and
         not row["payload"].get("Promoted_Content_Record_ID") and
         row["payload"].get("Production Requests") == [DRAFT] and
         p.get("id") == INTENT and p.get("profile_id") == PROFILE and p.get("idea_id") == IDEA and
         p.get("selected_ids") == IDS and p.get("status") == "blocked" and
         p.get("reason") == "review_required" and
         p.get("schema") == "studio.selected-vo.pending.1" and
         p.get("actor_id") and p.get("actor_email") and row.get("updated_at"), "idea_state_changed")
    return p

def check_draft(rows):
    need(len(rows) == 1, "draft_not_unique")
    r = rows[0]
    need(r["airtable_record_id"] == DRAFT and r["idea_candidate_id"] == IDEA_UUID and
         r["request_status"] == "Draft" and r.get("master_asset_status") in (None,"None") and
         r.get("master_assets") in (None,[]) and not r.get("promoted_content_item_id") and
         not r.get("production_job") and
         ("[selected-vo-intake.1] " + ",".join(IDS)) in (r.get("production_notes") or "").splitlines(),
         "draft_state_changed")

def check_media(rows):
    need(len(rows) == 6 and {x["airtable_record_id"] for x in rows} == set(IDS), "six_sources_not_unique")
    for r in rows:
        m = r.get("metadata") or {}
        reasons = m.get("exclusion_reasons") or []
        need(r.get("media_class") == "Image" and r.get("asset_status") == "Available" and
             r.get("active") is True and not r.get("do_not_use") and
             r.get("google_drive_file_id") and 0 < (r.get("file_size_bytes") or 0) <= 25*1024*1024 and
             m.get("content_profile_airtable_id") == PROFILE and m.get("rights_status") == "Owned" and
             m.get("classification_status") == "Classified" and m.get("raw_source_eligibility") == "Eligible" and
             m.get("drive_access_status") == "Public" and
             isinstance(reasons,list) and set(reasons) <= {"Low Quality"} and
             not re.search(r"QA-ASSET-THIRD-PARTY-OVERLAY:\s*(REVIEW|Review required)",m.get("potential_match_notes") or "",re.I),
             "source_eligibility_changed")
        if r["airtable_record_id"] != ASSET:
            need(MARK.search(m.get("asset_description") or ""), "other_source_branding_changed")

def main():
    os.environ["PORT"] = os.environ.get("PORT") or "3350"
    from config import load_settings
    from supabase_pipeline import _rest, supabase_configured, studio_write_source, studio_phase6_write_source
    from studio_produce import workload_governor as gov
    from studio_library.processor import _watermark_payload, drive_asset_url, GDRIVE_STUDIO_INTAKE_FOLDER
    from integrations.google_drive import GoogleDriveClient
    from asset.visual_screen import screen_asset
    from PIL import Image
    settings = load_settings()
    need(supabase_configured(settings) and studio_write_source(settings) == "supabase" and
         studio_phase6_write_source(settings) == "supabase" and
         settings["supabase_url"] == "https://vkwvscgisqsbuwagdvtb.supabase.co" and gov.enabled(),
         "canonical_authority_unverified")
    def read(path):
        rows = _rest(settings,path,"GET")
        need(isinstance(rows,list), "readback_unverified")
        return rows
    def one(path):
        rows=read(path)
        need(len(rows)==1,"record_not_unique")
        return rows[0]
    def cas(table, row, body):
        path=table+"?id=eq."+quote(row["id"])+"&updated_at=eq."+quote(row["updated_at"],safe="")+"&select=*"
        rows=_rest(settings,path,"PATCH",body,prefer="return=representation")
        need(isinstance(rows,list) and len(rows)==1 and rows[0]["id"]==row["id"],"cas_unconfirmed")
        return rows[0]
    idea_path="idea_candidates?id=eq."+IDEA_UUID+"&select=*&limit=2"
    draft_path="production_requests?idea_candidate_id=eq."+IDEA_UUID+"&select=*&limit=2"
    media_path="media_assets?airtable_record_id=in.("+",".join(IDS)+")&select=*&limit=7"
    row=one(idea_path)
    check_idea(row)
    check_draft(read(draft_path))
    check_media(read(media_path))
    print("geneva_exact_scope=PASS",flush=True)
    token=str(uuid.uuid4())
    need(gov.claim_worker_heavy(IDEA,token),"governor_not_admitted")
    stop=threading.Event()
    lost=threading.Event()
    def beat():
        while not stop.wait(25):
            try:
                if not gov.renew_worker_heavy(IDEA,token):
                    lost.set()
                    return
            except Exception:
                lost.set()
                return
    thread=threading.Thread(target=beat,daemon=True)
    thread.start()
    def lease():
        need(not lost.is_set() and gov.renew_worker_heavy(IDEA,token),"lease_lost")
    try:
        check_idea(one(idea_path))
        check_draft(read(draft_path))
        rows=read(media_path)
        check_media(rows)
        asset=next(r for r in rows if r["airtable_record_id"]==ASSET)
        meta=asset["metadata"]
        need(asset["asset_name"]=="Geneva Illinois 06.JPG","unexpected_source_name")
        drive=GoogleDriveClient()
        if not MARK.search(meta.get("asset_description") or ""):
            source=asset["google_drive_file_id"]
            need(re.fullmatch(r"[A-Za-z0-9_-]+",source),"source_identity_invalid")
            data,mime=drive.download_file(source)
            need(0<len(data)<=25*1024*1024,"source_bytes_invalid")
            with Image.open(io.BytesIO(data)) as img:
                img.verify()
            lease()
            screen=screen_asset(content=data,filename=asset["asset_name"],mime_type=asset["mime_type"],profile_name="ChicagoShining")
            need(screen.get("decision")=="clean","source_screen_not_clean")
            print("geneva_06_screen=PASS",flush=True)
            result=_watermark_payload(content=data,filename=asset["asset_name"],mime_type=asset["mime_type"],profile_name="ChicagoShining")
            branded=bytes(result.get("bytes") or b"")
            need(result.get("watermarked") is True and branded!=data and 0<len(branded)<20*1024*1024,
                 "official_watermark_not_prepared")
            output_mime=result.get("mime_type")
            need(output_mime in ("image/jpeg","image/png","image/webp"),"derivative_mime_invalid")
            with Image.open(io.BytesIO(branded)) as img:
                img.verify()
            digest=hashlib.sha256(branded).hexdigest()
            ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[output_mime]
            name="Geneva Illinois 06__3334-wm-"+digest[:16]+"."+ext
            # Search original endpoint filename and deterministic recovery name.
            # Reuse a matching byte-for-byte derivative; never blindly upload after ambiguity.
            names={name,str(result.get("filename") or asset["asset_name"]),asset["asset_name"]}
            need(all(re.fullmatch(r"[A-Za-z0-9 ._-]+",n) for n in names),"unsafe_filename")
            query="'"+GDRIVE_STUDIO_INTAKE_FOLDER+"' in parents and trashed=false and ("+" or ".join("name='"+n+"'" for n in sorted(names))+")"
            matches=[]
            for file in drive.list_files(query=query,page_size=100):
                fid=file.get("id")
                if fid and fid!=source and int(file.get("size") or 0)==len(branded):
                    b,_=drive.download_file(fid)
                    if hashlib.sha256(b).hexdigest()==digest:
                        matches.append(fid)
            need(len(matches)<=1,"ambiguous_existing_derivative")
            lease()
            check_idea(one(idea_path))
            check_draft(read(draft_path))
            current=one("media_assets?id=eq."+asset["id"]+"&select=*&limit=2")
            need(current["updated_at"]==asset["updated_at"],"source_revision_changed")
            if matches:
                output=matches[0]
            else:
                uploaded=drive.upload_file(GDRIVE_STUDIO_INTAKE_FOLDER,name,branded,output_mime)
                output=uploaded.get("id")
            need(output and output!=source,"derivative_upload_unconfirmed")
            verified,_=drive.download_file(output)
            need(hashlib.sha256(verified).hexdigest()==digest,"derivative_hash_mismatch")
            # Source is already publicly accessible under this workflow's existing policy.
            drive.share_anyone_reader(output)
            need(any(x.get("type")=="anyone" and x.get("role")=="reader" for x in drive.list_file_permissions(output)),"derivative_access_unconfirmed")
            lease()
            check_idea(one(idea_path))
            check_draft(read(draft_path))
            desc=(meta.get("asset_description") or "").strip()+"\n[watermarked:ChicagoShining] Source master Drive ID: "+source
            url=drive_asset_url(output)
            patch={"google_drive_file_id":output,"google_drive_url":url,"mime_type":output_mime,"file_extension":ext,
                   "file_size_bytes":len(branded),"updated_at":stamp(),"metadata":{**meta,"google_drive_url":url,
                   "asset_description":desc,"geneva_3334_watermark_receipt":{"sha256":digest,"source_drive_id":source,"derivative_drive_id":output,"screen":"clean"}}}
            saved=cas("media_assets",asset,patch)
            need(saved["google_drive_file_id"]==output and MARK.search(saved["metadata"]["asset_description"]),"catalog_readback_unconfirmed")
            print("geneva_06_branding_catalog=PASS",flush=True)
        else:
            # Only resume a prior successful exact repair; a marker alone is not this repair's evidence.
            proof=meta.get("geneva_3334_watermark_receipt") or {}
            need(proof.get("derivative_drive_id")==asset["google_drive_file_id"] and proof.get("screen")=="clean" and proof.get("sha256"),"unrelated_catalog_change")
            b,_=drive.download_file(asset["google_drive_file_id"])
            need(hashlib.sha256(b).hexdigest()==proof["sha256"],"prior_derivative_hash_mismatch")
        lease()
        row=one(idea_path)
        p=check_idea(row)
        check_draft(read(draft_path))
        rows=read(media_path)
        check_media(rows)
        need(all(MARK.search(x["metadata"].get("asset_description") or "") for x in rows),"six_branding_receipts_not_ready")
        # A successful, evidence-backed repair permits one fresh attempt of the
        # same immutable intent and draft, not another request or a hold release.
        next_p={**p,"status":"queued","reason":"awaiting_capacity","admission_detail":None,"attempts":0,
                "repair_3334":{"prior_status":p["status"],"prior_reason":p["reason"],"prior_attempts":p.get("attempts"),"at":stamp(),"draft":DRAFT,"asset":ASSET}}
        saved=cas("idea_candidates",row,{"payload":{**row["payload"],PENDING:next_p},"updated_at":stamp()})
        need(saved["payload"][PENDING]["id"]==INTENT and saved["payload"][PENDING]["selected_ids"]==IDS and
             saved["payload"][PENDING]["status"]=="queued" and saved["payload"]["Production Requests"]==[DRAFT],
             "requeue_receipt_unconfirmed")
        print("geneva_existing_draft_requeued=PASS",flush=True)
    finally:
        stop.set()
        thread.join(timeout=2)
        gov.release_worker_heavy(IDEA,token)

if __name__=="__main__":
    try:
        main()
    except Exception as exc:
        # Fixed error codes only; never echo provider bodies, IDs or credentials.
        msg=str(exc)
        print("geneva_repair_failed="+(msg if re.fullmatch(r"[a-z_]+",msg) else type(exc).__name__),flush=True)
        sys.exit(1)
