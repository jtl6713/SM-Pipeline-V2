"""Exact owner-held #9823 photo correction, private review bytes only.
No output, slide, source, schedule, approval, provider, or renderer writes.
"""
from __future__ import annotations
import datetime as dt
import hashlib
import io
import json
import re
import sys
import time
import zipfile

from PIL import Image, ImageOps

OUTPUT = 9823
PLAN_SHA = "3c9031a8dd4a7d1b1092fba9a85d0e281f7af8593e53509d687b62e4d6e5801a"
PLAN_NAME = f"studio-held-review-{OUTPUT}-{PLAN_SHA}.json"
WATERMARK_ID = "1WQyd5W1__HkaEkWyC38IMErW8702Rd4u"
WATERMARK_SHA = "2199893b2668e976e350631e5386e33aece14d0b96a77907538ab67bbf50b344"
REC = re.compile(r"rec[A-Za-z0-9]{14}")
FILE = re.compile(r"[A-Za-z0-9_-]{20,}")
SHA = re.compile(r"[a-f0-9]{64}")
IMAGE_MAX = 8 * 1024 * 1024
SOURCE_MAX = 40 * 1024 * 1024
BUNDLE_MAX = 64 * 1024 * 1024
GEOMETRY = (1080, 1920)
SOURCE_KEYS = ("airtable_record_id","asset_name","google_drive_file_id","media_class","active","do_not_use","asset_status","rights","profile","transfer_id","location")
TIME_KEYS = {"updated_at", "scheduled_post_date", "studio_scheduled_at"}
OUT_KEYS = ("id","airtable_record_id","updated_at","content_item_id","content_profile_id","platform","studio_output_type","platform_output_type","aspect_ratio","output_status","review_status","publish_status","render_status","selected_clip_count","do_not_publish","auto_publish_enabled","publish_retry_eligible","publish_hold_reason","scheduled_post_date","studio_scheduled_at","published_at","platform_post_url","tiktok_draft_status","output_number")
OUT_HISTORY_KEYS = ("error_messages", "platform_publish_response", "render_heal_fields", "publish_method", "publish_hold_source", "publish_hold_actor", "publish_hold_set_at", "publish_hold_release_note", "publish_hold_release_actor", "publish_hold_released_at", "publish_next_retry_at", "asset_set_revision", "selected_assets", "creative_render_manifest")
PROFILE_SELECT = "content_profiles(id,airtable_record_id)"
SCHEMA = "studio.held-tiktok-review-only-private-drive-stage.1"
Image.MAX_IMAGE_PIXELS = 60_000_000


class Blocked(Exception):
    pass


def need(value, code):
    if not value:
        raise Blocked(code)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",",":"), ensure_ascii=False).encode()


def date(value):
    return dt.datetime.fromisoformat(value.replace("Z","+00:00")).astimezone(dt.timezone.utc).isoformat()


def verify_plan(data):
    need(len(data) == 10751 and digest(data) == PLAN_SHA, "manifest_hash_mismatch")
    p = json.loads(data)
    need(p["schema"] == "studio.held-tiktok-same-output-correction-candidate.1"
         and p["output_number"] == OUTPUT and p["output"]["output_number"] == OUTPUT
         and p["owner_hold_unchanged"] is True and p["stage_verified"] is False
         and p["approval_authorized"] is False and p["publication_authorized"] is False
         and p["requires_fresh_human_approval"] is True and p["replace_slots"] == [1,2,7],
         "manifest_scope_mismatch")
    need(REC.fullmatch(p["output"]["airtable_record_id"]) and REC.fullmatch(p["profile_record_id"]),
         "manifest_identity_invalid")
    need(len(p["legacy_slides"]) == 16 and len(p["sources"]) == 8,
         "manifest_count_invalid")
    for k in ("airtable_record_id", "google_drive_file_id", "transfer_id"):
        need(len({x[k] for x in p["sources"]}) == 8, "manifest_source_duplicate")
    for i, x in enumerate(p["sources"], 1):
        need(x["order"] == i and x["action"] == ("replace" if i in p["replace_slots"] else "retain")
             and bool(x["visual_evidence"]) and REC.fullmatch(x["airtable_record_id"])
             and FILE.fullmatch(x["google_drive_file_id"]) and x["profile"] == p["profile_record_id"]
             and x["rights"] == "Owned" and x["active"] is True and x["do_not_use"] is False
             and x["asset_status"] == "Available" and x["media_class"] == "Image",
             "manifest_source_not_eligible")
    return p


def verify_snapshot(plan, outputs, slides, sources):
    need(len(outputs) == 1 and len(slides) == 16 and len(sources) == 8, "canonical_counts_changed")
    output = outputs[0]
    prior = plan["output"]
    for k in OUT_KEYS:
        equal = date(output[k]) == date(prior[k]) if k in TIME_KEYS else output[k] == prior[k]
        need(equal, "canonical_output_changed")
    need(output["content_profiles"] == {"id":prior["content_profile_id"], "airtable_record_id":plan["profile_record_id"]}
         and output["do_not_publish"] is True and output["auto_publish_enabled"] is False
         and output["publish_retry_eligible"] is False and output["published_at"] is None
         and output["platform_post_url"] is None and output["tiktok_draft_status"] == "Needs Asset Repair",
         "owner_hold_unverified")
    history = output["error_messages"]
    need(isinstance(history,dict)
         and str(history.get("Studio_Publish_Dispatch_Count")) == prior["historic_dispatch_count"]
         and str(history.get("Publish_Attempt_Count")) == prior["historic_attempt_count"],
         "dispatch_history_changed")
    projected = []
    for slide in slides:
        f = slide["fields"]
        need(f["Platform Output"] == [prior["airtable_record_id"]] and f["PO_Output_ID"] == [OUTPUT],
             "slide_parent_mismatch")
        projected.append({"airtable_record_id":slide["airtable_record_id"],"current_order":slide["current_order"],
                          "preview_url":f["Final Image URL"],"deleted":slide["deleted_from_carousel"]})
    byid = lambda rows: sorted(rows,key=lambda r:r["airtable_record_id"])
    need(byid(projected) == byid(plan["legacy_slides"]), "legacy_slides_changed")
    need(byid(sources) == byid([{k:r[k] for k in SOURCE_KEYS} for r in plan["sources"]]),
         "source_rights_or_identity_changed")
    return digest(canonical({"output":output,"slides":byid(slides),"sources":byid(sources)}))


def watermark(data, mime):
    need(mime == "image/png" and len(data) == 2075758 and digest(data) == WATERMARK_SHA,
         "watermark_identity_changed")
    with Image.open(io.BytesIO(data)) as image:
        need(image.mode == "RGBA" and image.size == (1024,1536), "watermark_geometry_changed")
        return image.copy()


def compose(data, mark):
    need(0 < len(data) <= SOURCE_MAX, "source_size_invalid")
    with Image.open(io.BytesIO(data)) as image:
        need(image.format in {"JPEG","PNG","WEBP","HEIF","HEIC"} and getattr(image,"n_frames",1)==1,
             "source_still_format_invalid")
        oriented = ImageOps.exif_transpose(image)
        need(min(oriented.size) >= 300 and oriented.width * oriented.height <= 60_000_000,
             "source_resolution_invalid")
        photo = ImageOps.contain(oriented.convert("RGB"), GEOMETRY, Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", GEOMETRY, (0,0,0,255))
    canvas.paste(photo, ((1080-photo.width)//2,(1920-photo.height)//2))
    w=round(1080*.12)
    small=mark.resize((w,round(mark.height*w/mark.width)),Image.Resampling.LANCZOS)
    layer=Image.new("RGBA",GEOMETRY,(0,0,0,0))
    layer.paste(small,(1080-30-small.width,1920-30-small.height))
    out=io.BytesIO()
    Image.alpha_composite(canvas,layer).convert("RGB").save(out,format="JPEG",quality=95,optimize=True,subsampling=0)
    data=out.getvalue()
    verify_jpeg(data)
    return data


def verify_jpeg(data):
    need(1024 <= len(data) <= IMAGE_MAX, "stage_size_invalid")
    with Image.open(io.BytesIO(data)) as image:
        need(image.format=="JPEG" and image.size==GEOMETRY and image.mode=="RGB" and not image.getexif(),
             "stage_geometry_or_metadata_invalid")
        image.verify()


def make_bundle(plan, source_bytes, mark, snapshot_sha):
    receipt={"schema":SCHEMA,"output_number":OUTPUT,"manifest_sha256":PLAN_SHA,
             "canonical_snapshot_sha256":snapshot_sha,"owner_hold_active":True,
             "requires_fresh_human_approval":True,"publication_authorized":False,
             "output_writes":0,"provider_writes":0,"source_writes":0,"assets":[]}
    artifacts={}
    for i,(source, data) in enumerate(zip(plan["sources"],source_bytes,strict=True),1):
        with Image.open(io.BytesIO(data)) as img:
            original_geometry=ImageOps.exif_transpose(img).size
        need(source["action"] != "replace" or min(original_geometry)>=640,"replacement_source_resolution_invalid")
        jpeg = compose(data,mark)
        sha = digest(jpeg)
        name = f"slide-{i:02d}-{sha}.jpg"
        receipt["assets"].append({"order":i,"action":source["action"],"media_asset_id":source["airtable_record_id"],
            "drive_id":source["google_drive_file_id"],"source_sha256":digest(data),"name":name,
            "sha256":sha,"byte_count":len(jpeg),"geometry":"1080x1920","mime_type":"image/jpeg",
            "watermarked":True,"lettered":False,"original_geometry":list(original_geometry),
            "low_resolution_retained":min(original_geometry)<640})
        artifacts[name]=jpeg
    need(len(artifacts)==8 and len({a["sha256"] for a in receipt["assets"]})==8
         and len({a["source_sha256"] for a in receipt["assets"]})==8,"duplicate_stage_bytes")
    out=io.BytesIO()
    with zipfile.ZipFile(out,"w",compression=zipfile.ZIP_STORED) as archive:
        for name,data in list(artifacts.items())+[("private-stage-receipt.json",canonical(receipt))]:
            archive.writestr(zipfile.ZipInfo(name,date_time=(2027,1,1,0,0,0)),data)
    data=out.getvalue()
    need(len(data)<=BUNDLE_MAX, "stage_bundle_budget")
    verify_bundle(data,receipt,source_bytes,mark)
    return data,receipt


def verify_bundle(data, receipt, source_bytes, mark):
    need(len(data)<=BUNDLE_MAX,"stage_bundle_budget")
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        expected=[a["name"] for a in receipt["assets"]]+["private-stage-receipt.json"]
        need(archive.namelist()==expected and archive.read(expected[-1])==canonical(receipt),"stage_receipt_conflict")
        for a, original in zip(receipt["assets"],source_bytes,strict=True):
            need(a["source_sha256"]==digest(original),"independent_source_hash_mismatch")
            jpg=archive.read(a["name"])
            verify_jpeg(jpg)
            need(len(jpg)==a["byte_count"] and digest(jpg)==a["sha256"]
                 and digest(compose(original,mark))==a["sha256"],"independent_stage_hash_mismatch")


def owner_only(drive,file_id):
    meta=drive.get_file(file_id,fields="id,name,mimeType,size,sha256Checksum,md5Checksum,parents,trashed,shared,ownedByMe")
    permissions=drive.list_file_permissions(file_id)
    need(meta.get("ownedByMe") is True and meta.get("shared") is False and meta.get("trashed") is False
         and len(permissions)==1 and permissions[0].get("type")=="user" and permissions[0].get("role")=="owner",
         "private_drive_owner_unverified")
    return meta


def exact_name(drive,name,mime):
    need(re.fullmatch(r"[a-z0-9.-]{1,180}",name), "stage_name_invalid")
    rows=drive.list_files(query=f"name = '{name}' and mimeType = '{mime}' and trashed = false and 'root' in parents",
                          page_size=5,fields="files(id,name,mimeType)")
    need(len(rows)<=1,"private_stage_name_ambiguous")
    return rows[0]["id"] if rows else None


def drive_bytes(drive,file_id,limit):
    meta=drive.get_file(file_id,fields="id,name,mimeType,size,sha256Checksum,md5Checksum,trashed")
    need(meta.get("trashed") is False and 0<int(meta.get("size",0))<=limit and SHA.fullmatch(meta.get("sha256Checksum","")),
         "drive_byte_identity_unverified")
    data,mime=drive.download_file(file_id,timeout=100)
    need(len(data)==int(meta["size"]) and digest(data)==meta["sha256Checksum"] and mime==meta["mimeType"],
         "drive_bytes_changed")
    return data,mime


def stage(drive, read_snapshot):
    manifest_id=exact_name(drive,PLAN_NAME,"application/json")
    need(bool(manifest_id),"private_manifest_unavailable")
    owner_only(drive,manifest_id)
    data,mime=drive_bytes(drive,manifest_id,10751)
    need(mime=="application/json","private_manifest_type_mismatch")
    p=verify_plan(data)
    snapshot=read_snapshot(p)
    mark_data,mark_mime=drive_bytes(drive,WATERMARK_ID,2075758)
    mark=watermark(mark_data,mark_mime)
    source_bytes=[]
    total_source_bytes=0
    for item in p["sources"]:
        raw,mime=drive_bytes(drive,item["google_drive_file_id"],SOURCE_MAX)
        need(mime.startswith("image/"),"source_mime_changed")
        total_source_bytes += len(raw)
        need(total_source_bytes <= 160*1024*1024, "source_total_budget")
        source_bytes.append(raw)
    bundle, receipt=make_bundle(p, source_bytes, mark, snapshot)
    sha=digest(bundle)
    name=f"studio-held-review-{OUTPUT}-{sha}.zip"
    file_id=exact_name(drive,name,"application/zip")
    if not file_id:
        # One private new artifact; no source edits and no permission calls that mutate.
        # My Drive root is explicit, no shared folder or public object endpoint.
        file_id=drive.upload_file("root",name,bundle,"application/zip")["id"]
    metadata=owner_only(drive,file_id)
    need(metadata["name"]==name and metadata["mimeType"]=="application/zip" and
         metadata["sha256Checksum"]==sha and int(metadata["size"])==len(bundle),"private_stage_metadata_conflict")
    returned, mime=drive_bytes(drive,file_id,BUNDLE_MAX)
    need(mime=="application/zip" and digest(returned)==sha,"private_stage_readback_conflict")
    verify_bundle(returned,receipt,source_bytes,mark)
    need(read_snapshot(p)==snapshot,"canonical_state_changed_during_stage")
    return {"version":SCHEMA,"output":OUTPUT,"private_stage_verified":True,"assets":8,
            "replaced_slots":[1,2,7],"low_resolution_retained_slots":[a["order"] for a in receipt["assets"] if a["low_resolution_retained"]],"bundle_sha256":sha,"bundle_bytes":len(bundle),
            "canonical_state_unchanged":True,"owner_hold_active":True,"fresh_approval_required":True,
            "output_writes":0,"provider_writes":0,"source_writes":0,"publication_authorized":False,
            "stage_visibility":"owner_only","independent_drive_byte_readback":True}


def main():
    import requests
    from config import load_settings
    from integrations.google_drive import GoogleDriveClient
    from studio_produce import workload_governor as governor
    started=time.monotonic()
    h=requests.get("http://127.0.0.1:3350/health",timeout=15,allow_redirects=False).json()
    settings=load_settings()
    base=settings.get("supabase_url")
    key=settings.get("supabase_service_role_key")
    need(h.get("ok") is True and h.get("studio_write_source")=="supabase"
         and h.get("studio_runner_output_read_source")=="supabase" and governor.enabled()
         and base=="https://vkwvscgisqsbuwagdvtb.supabase.co" and bool(key),
         "canonical_production_authority_unverified")
    calls=0
    received=0
    def get(table,params):
        nonlocal calls,received
        need(table in {"platform_outputs","carousel_slides","media_assets"} and calls<6
             and received<524288 and time.monotonic()-started<540,"canonical_read_budget")
        calls+=1
        with governor.resource_slot("supabase_read",limit=governor.max_db_reads(),wait_seconds=20):
            with requests.get(base+"/rest/v1/"+table,params=params,
                headers={"apikey":key,"Authorization":"Bearer "+key},stream=True,
                allow_redirects=False,timeout=(5,25)) as response:
                need(response.status_code==200,"canonical_read_failed")
                body=bytearray()
                for chunk in response.iter_content(65536):
                    body.extend(chunk);received+=len(chunk)
                    need(received<=524288,"canonical_read_byte_budget")
        out=json.loads(body)
        need(isinstance(out,list),"canonical_projection_invalid")
        return out
    def snapshot(p):
        o=get("platform_outputs",{"select":",".join(OUT_KEYS+OUT_HISTORY_KEYS)+","+PROFILE_SELECT,
            "airtable_record_id":"eq."+p["output"]["airtable_record_id"],"output_number":"eq."+str(OUTPUT),
            "test_run_id":"is.null","limit":"2"})
        s=get("carousel_slides",{"select":"airtable_record_id,current_order,deleted_from_carousel,fields",
            "fields->PO_Output_ID":"cs."+json.dumps([OUTPUT]),"deleted_from_carousel":"eq.false","limit":"17"})
        a=get("media_assets",{"select":",".join(SOURCE_KEYS[:7])+
            ",rights:metadata->>rights_status,profile:metadata->>content_profile_airtable_id,transfer_id:metadata->>studio_transfer_id,location:metadata->>location",
            "airtable_record_id":"in.("+",".join(x["airtable_record_id"] for x in p["sources"])+")","limit":"9"})
        return verify_snapshot(p,o,s,a)
    with governor.resource_slot("photo_group",key="held-review-9823",limit=governor.max_photo_groups(),wait_seconds=60):
        receipt=stage(GoogleDriveClient(),snapshot)
    receipt.update({"supabase_get_calls":calls,"supabase_response_bytes":received})
    print("ISSUE9823_PRIVATE_STAGE="+json.dumps(receipt,sort_keys=True,separators=(",",":")))


if __name__=="__main__":
    try:
        main()
    except Blocked as exc:
        print("ISSUE9823_BLOCKED="+str(exc))
        sys.exit(2)
    except Exception:
        # Exact file IDs, auth, raw response, and stack are never emitted.
        print("ISSUE9823_BLOCKED=runtime_or_storage_unavailable")
        sys.exit(3)
