import io
import json
import pytest

from PIL import Image
from studio_produce import native_gallery as g
from studio_produce.steps import pick_resume_step, _output_file_ready


def test_cap_10_including_cover_and_no_change_to_other_route():
    source = [{"id": i} for i in range(19)]
    assert g.selected_body(source) == source[:9]
    assert len(source) == 19
    assert g.selected_body(source[:4]) == source[:4]
    assert g.meta_gallery("Instagram", "Carousel")
    assert g.meta_gallery("Facebook", "Multi-Image Post")
    assert not g.meta_gallery("TikTok", "Multi-Photo")
    assert not g.meta_gallery("Instagram", "Reel")


def test_gallery_completion_is_not_native_route_status_alone():
    package = {"authority":g.AUTHORITY,"selected_clips":[{"id":1}]}
    row = {"id":"recExample", "fields":{
        "Platform":"Instagram","Studio_Output_Type":"Carousel",
        "Output_Status":"Ready for Review","Render_Status":"Native Photo Route",
        "Selected_Assets_JSON":json.dumps(package)}}
    assert g.pending_gallery(row)
    assert not _output_file_ready(row)
    assert pick_resume_step({},[row]) == "render"
    row["fields"]["Do_Not_Publish"] = True
    assert not g.pending_gallery(row)


def test_cover_preserves_full_portrait_design_in_exact_4x5_jpeg():
    b=io.BytesIO()
    Image.new("RGB",(108,192),(230,20,30)).save(b,"PNG")
    out=g._cover_jpeg(b.getvalue())
    assert len(g._image_proof(out)) == 64
    with Image.open(io.BytesIO(out)) as img:
        assert img.size == (1080,1350)
        assert img.getpixel((540,0))[0] > 200
        assert img.getpixel((0,675))[0] < 50


def test_linked_slide_identity_is_deterministic_and_cannot_reuse_approved_or_foreign_row():
    id1="rec"+"a"*14
    id2="rec"+"b"*14
    assert g._slide_id(id1,1) == g._slide_id(id1,1)
    assert g._slide_id(id1,1) != g._slide_id(id2,1)
    f={"Platform Output":[id1],"PO_Output_ID":[11158],"Approved For Final":False,"Shared_Asset_Approved":False,"Final Image URL":"https://example.invalid/1.jpg"}
    row={"airtable_record_id":g._slide_id(id1,1),"current_order":1,"deleted_from_carousel":False,"fields":f}
    assert g._same_slide(row,row)
    assert not g._same_slide({**row,"fields":{**f,"Approved For Final":True}},row)
    assert not g._same_slide({**row,"fields":{**f,"Platform Output":[id2]}},row)


@pytest.mark.parametrize("duplicate,legacy,distinct_overlay", [(False,False,False),(True,False,False),(False,True,False),(True,False,True)])
def test_build_both_native_siblings_as_exact_unapproved_packages(monkeypatch, duplicate, legacy, distinct_overlay):
    from copy import deepcopy
    rid="rec"+"r"*14
    pid="rec"+"p"*14
    profile="rec"+"q"*14
    cover_id="rec"+"c"*14
    cover_drive="generated_cover_drive_file"
    cover_url=g.CDN+"studio/previews/thumbnails/"+pid+"/cover-9x16.png"
    count = 4 if legacy else 19
    source_ids=[f"source-{i}" for i in range(count)]
    ids=["rec"+f"{i:014d}" for i in range(count)]
    drives=[f"owned_crop_drive_{i:02d}" for i in range(count)]
    clips=[{"order":i+1,"source_asset_id":sid,"media_kind":"photo","asset_name":sid}
           for i,sid in enumerate(source_ids)]
    if legacy:
        for i,c in enumerate(clips):
            c.update({"url":g.CDN+f"studio/previews/legacy/{i}.jpg",
                      "media_asset_record_id":"rec"+f"{i+200:014d}",
                      "google_drive_file_id":drives[i]})
    crop_rows=[{"payload":{"source_asset_id":sid,"media_asset_record_id":ids[i],
                          "drive_file_id":drives[i],"width":1080,"height":1350}}
               for i,sid in enumerate(source_ids)]
    outputs={}
    for i,platform in enumerate(("Instagram","Facebook"),1):
        oid="rec"+str(i+100).zfill(14)
        outputs[oid]={"id":f"uuid-{i}","airtable_record_id":oid,"content_item_id":"parent-uuid",
            "content_profile_id":"profile-uuid","output_number":11157+i,"output_status":"Ready for Review",
            "render_status":"Native Photo Route","platform":platform,
            "platform_output_type":"Instagram Carousel" if i==1 else "Facebook Photo Set",
            "studio_output_type":"Carousel" if i==1 else "Multi-Image Post","output_caption":"Caption",
            "selected_clip_count":count,"selected_assets":{"authority":g.AUTHORITY,
                "production_request_record_id":rid,"selected_clips":deepcopy(clips)},
            "do_not_publish":False,"auto_publish_enabled":None,"updated_at":"2026-11-24T19:00:00Z"}
    stored=[]
    patches=[]
    if legacy:
        for oid,row in outputs.items():
            row.update({"output_caption":None,"auto_publish_enabled":False,"error_messages":{
                g.LEGACY_HOLD:{"issue_number":2294,"verification_status":"not_yet_verified","publishing_authorized":False},
                "Studio_Effective_Caption_Mode":"AI decides"}})
            number=row["output_number"]
            for i,c in enumerate(clips,1):
                stored.append({"id":f"legacy-{number}-{i}","airtable_record_id":g._legacy_id(number,i),
                    "current_order":i,"deleted_from_carousel":False,"updated_at":"2026-11-22T00:00:00Z",
                    "fields":{"Platform Output":[oid],"PO_Output_ID":[number],"Slide Number":i,
                    "Final Image URL":c["url"],"Asset_4x5_Public_URL":c["url"],
                    "Asset_4x5_Public_Status":"Ready",
                    "Google Drive File ID":c["google_drive_file_id"],"Asset_Family_Key":c["media_asset_record_id"],
                    "Review Status":"Pending Review","Approved For Final":False,"Shared_Asset_Approved":False,
                    g.LEGACY_DRAFT:{"output_number":number,"slide_order":i,
                      "source_asset":c["media_asset_record_id"],"variant_drive_file_id":c["google_drive_file_id"],
                      "publishing_authorized":False,"final_creative_approved":False}}})
    def asset(a,d):
        return {"airtable_record_id":a,"active":True,"do_not_use":False,"asset_status":"Available",
                "google_drive_file_id":d,"metadata":{"rights_status":"Owned","content_profile_airtable_id":profile}}
    def rest(settings,path,method,body=None,prefer=None):
        if path.startswith("platform_outputs?airtable_record_id"):
            key=path.split("eq.",1)[1].split("&",1)[0]
            return [deepcopy(outputs[key])]
        if path.startswith("content_items?"):
            return [{"id":"parent-uuid","content_profile_id":"profile-uuid","production_request_id":"request-uuid",
                     "thumbnail_url":cover_url,"extras":{"Thumbnail_Status":"Generated","Thumbnail_Google_Drive_File_ID":cover_drive}}]
        if path.startswith("production_requests?"):
            return [{"id":"request-uuid","promoted_content_item_id":"parent-uuid","variant_status":"Ready",
                     "master_assets":[{"id":s} for s in source_ids]}]
        if path.startswith("content_profiles?"):
            return [{"airtable_record_id":profile}]
        if path.startswith("studio_media_transfer_queue?"):
            return deepcopy(crop_rows)
        if path.startswith("media_assets?google_drive_file_id"):
            return [asset(cover_id,cover_drive)]
        if path.startswith("media_assets?airtable_record_id"):
            a=path.split("eq.",1)[1].split("&",1)[0]
            return [asset(a,drives[ids.index(a)])]
        if path.startswith("carousel_slides?deleted"):
            from urllib.parse import unquote
            number=int(unquote(path.split("=cs.",1)[1].split("&",1)[0]).strip("[]"))
            return [deepcopy(s) for s in stored if s["fields"]["PO_Output_ID"]==[number] and not s["deleted_from_carousel"]]
        if path.startswith("carousel_slides?airtable_record_id=in."):
            from urllib.parse import unquote
            ids_query=unquote(path.split("in.(",1)[1].split(")",1)[0]).split(",")
            return [deepcopy(s) for s in stored if s["airtable_record_id"] in ids_query]
        if path.startswith("carousel_slides?id=eq."):
            target=next(s for s in stored if "eq."+s.get("id","")+"&" in path)
            assert method=="PATCH" and target["deleted_from_carousel"] is False
            assert body["fields"]["Approved For Final"] is False
            target.update(deepcopy(body))
            return [deepcopy(target)]
        if path.startswith("carousel_slides?on_conflict"):
            assert method=="POST"
            stored.extend(deepcopy(body))
            return deepcopy(body)
        if path.startswith("platform_outputs?id="):
            target=next(o for o in outputs.values() if "eq."+o["id"]+"&" in path)
            target.update(deepcopy(body)); patches.append(deepcopy(body))
            return [deepcopy(target)]
        raise AssertionError(path)
    class Drive:
        def download_file(self, file_id, **kwargs):
            return (drives[0] if duplicate and file_id == drives[1] else file_id).encode(), "image/jpeg"
    monkeypatch.setattr(g,"_rest",rest)
    if legacy:
        monkeypatch.setattr(g,"_legacy_caption",lambda *args:"Plan a winter visit to Bryant Park. #NYC")
    monkeypatch.setattr(g,"GoogleDriveClient",Drive)
    monkeypatch.setattr(g,"R2UploadClient",lambda:object())
    monkeypatch.setattr(g,"brand_watermark_bytes",lambda client:b"mark")
    monkeypatch.setattr(g,"_cover_jpeg",lambda data:data)
    monkeypatch.setattr(g,"_image_proof",lambda data:"a"*64)
    monkeypatch.setattr(g,"_prepare_body_jpeg",lambda data:data)
    if distinct_overlay:
        # Distinct lettering made identical source bytes look like distinct
        # final JPEG hashes; the pre-lettering guard must still skip the duplicate.
        monkeypatch.setattr(g,"overlay_text_for_clip",lambda clip,title:clip["source_asset_id"])
        monkeypatch.setattr(g,"letter_jpeg_bytes",lambda data,text:data+text.encode())
    else:
        monkeypatch.setattr(g,"letter_jpeg_bytes",lambda data,text:data)
    monkeypatch.setattr(g,"apply_watermark_bytes",lambda data,mark,**kw:data)
    import hashlib
    monkeypatch.setattr(g,"_stage",lambda uploader,data,pid:(g.CDN+"studio/previews/"+hashlib.sha256(data).hexdigest()+".jpg",hashlib.sha256(data).hexdigest()))
    client=type("Client",(),{"_settings":{}})()
    for oid in outputs:
        marker=g.complete_gallery(client,{"id":rid},{"id":pid},{"id":oid})
        assert marker["slide_count"]==(5 if legacy else 10) and marker["human_approval_required"]
        result=outputs[oid]["selected_assets"]["selected_clips"]
        assert result[0]["is_cover"] is True
        expected = [source_ids[0], *source_ids[2:10]] if duplicate else source_ids[:9]
        assert [x["source_asset_id"] for x in result[1:]]==expected
        assert len(marker["skipped_exact_duplicate_sources"]) == int(duplicate)
        if duplicate:
            assert marker["skipped_exact_duplicate_sources"][0]["reason"] == "duplicate_pre_lettering_source"
        assert len({x["sha256"] for x in result}) == (5 if legacy else 10)
        assert outputs[oid]["selected_clip_count"]==(5 if legacy else 10)
        if legacy:
            assert outputs[oid]["output_caption"].startswith("Plan a winter")
            assert outputs[oid]["error_messages"][g.LEGACY_HOLD]["verification_status"]=="verified_for_human_review"
        assert outputs[oid]["review_status"]=="Review Sent"
        assert outputs[oid]["auto_publish_enabled"] is False
    active=[s for s in stored if not s["deleted_from_carousel"]]
    expected_count=10 if legacy else 20
    assert len(active)==expected_count and len({s["airtable_record_id"] for s in active})==expected_count
    if legacy:
        assert len(stored)==18
        assert all(s["fields"][g.LEGACY_RETIRED]["human_approval_required"] for s in stored if s["deleted_from_carousel"])
    assert all(s["fields"]["Approved For Final"] is False for s in stored)
    assert all(s["fields"]["Shared_Asset_Approved"] is False for s in stored)
    assert all("scheduled_post_date" not in p and "published_at" not in p for p in patches)
    half=expected_count//2
    assert [s["fields"]["Final Image URL"] for s in active[:half]]==[s["fields"]["Final Image URL"] for s in active[half:]]
    assert len(clips)==count and len(crop_rows)==count


def test_native_tiktok_stamps_missing_typed_ratio_without_truncating_photos():
    from studio_produce.stamp import stamp_fields
    clips = [{"order": i+1, "url": f"https://media.chicagoshining.com/studio/previews/item4/example/{i}.jpg",
              "media_asset_record_id": f"rec{i:014d}", "google_drive_file_id": f"drive_{i:020d}", "aspect_ratio": "9:16",
              "media_kind": "photo", "durationFrames": 30} for i in range(19)]
    package = {"native": True, "ratio": "9:16", "clips": clips, "clip_count": 19,
               "total_frames": 570, "effective": {"platform": "TikTok", "output_type": "Multi-Photo"},
               "selected_assets_json": json.dumps({"authority": g.AUTHORITY, "aspect_ratio": "9:16",
                                                    "selected_clips": clips}),
               "render_clip_list_json": json.dumps(clips)}
    fields = stamp_fields(package, None, existing={"fields": {"Platform": "TikTok", "Studio_Output_Type": "Multi-Photo"}})
    assert fields["Aspect_Ratio"] == "9:16"
    assert fields["Selected_Clip_Count"] == 19
    assert fields["Image_Count"] == 19 and fields["Image_Output_Selected"] is True
    assert fields["TikTok_Draft_Type"] == "Photo Carousel" and fields["Publish_Status"] == "Not Ready"
    assert fields["Auto_Publish_Enabled"] is False
    assert fields["Output_Status"] == "Ready for Review"
    assert len(json.loads(fields["Selected_Assets_JSON"])["selected_clips"]) == 19
    assert "Aspect_Ratio" not in stamp_fields(package, None, existing={"fields": {"Aspect_Ratio": "9:16"}})
    conflicting = {**package, "clips": [{**clips[0], "aspect_ratio": "4:5"}, *clips[1:]]}
    assert "Aspect_Ratio" not in stamp_fields(conflicting, None)


def test_high_resolution_owned_crop_normalizes_without_crop_or_source_mutation():
    from PIL import ImageDraw
    b=io.BytesIO()
    img=Image.new("RGB",(2160,2700),(230,20,30))
    draw=ImageDraw.Draw(img)
    draw.rectangle((0,0,150,150), fill=(20,220,30))
    draw.rectangle((2000,2540,2159,2699), fill=(30,40,230))
    img.save(b,"JPEG",quality=95)
    source=b.getvalue()
    result=g._prepare_body_jpeg(source)
    assert len(g._image_proof(result))==64
    with Image.open(io.BytesIO(source)) as original:
        assert original.size==(2160,2700)
    with Image.open(io.BytesIO(result)) as normalized:
        assert normalized.size==g.SIZE
        assert normalized.getpixel((20,20))[1]>180
        assert normalized.getpixel((1050,1320))[2]>180
    assert g._prepare_body_jpeg(result)==result
    with pytest.raises(RuntimeError,match="geometry"):
        g._image_proof(source)


@pytest.mark.parametrize("fmt,size",[("JPEG",(2160,1920)),("JPEG",(800,1000)),
                                     ("PNG",(1080,1350))])
def test_body_source_wrong_ratio_small_or_wrong_format_fails_closed(fmt,size):
    b=io.BytesIO()
    Image.new("RGB",size).save(b,fmt)
    with pytest.raises(RuntimeError,match="source geometry invalid"):
        g._prepare_body_jpeg(b.getvalue())


def test_exact_pipeline_fanout_hold_is_producer_recoverable_not_generic_release():
    bag={"Publish_Hold_Reason":g.FANOUT_HOLD}
    row={"do_not_publish":True,"publish_hold_source":"pipeline","publish_hold_reason":g.FANOUT_HOLD,
         "publish_hold_set_at":"2026-12-12T02:00:00Z","auto_publish_enabled":False,"error_messages":bag,
         "platform_output_type":"Facebook Photo Set","output_status":"Ready for Review",
         "render_status":"Native Photo Route","review_status":"Pending Review","publish_status":"Not Ready"}
    assert g._fanout_hold(row) and g._safe_output(row)
    assert not g._fanout_hold({**row,"publish_hold_source":"quality_assurance"})
    assert not g._fanout_hold({**row,"error_messages":{**bag,"Copyright_Hold":True}})
    assert not g._fanout_hold({**row,"error_messages":{**bag,"Publish_Attempt_Count":1}})
    assert not g._fanout_hold({**row,"scheduled_post_date":"2026-12-12"})
    assert not g._fanout_hold({**row,"auto_publish_enabled":True})
    shaped={"fields":{"Platform":"Facebook","Studio_Output_Type":"Multi-Image Post",
         "Output_Status":"Ready for Review","Render_Status":"Native Photo Route","Review_Status":"Pending Review",
         "Publish_Status":"Not Ready","Do_Not_Publish":True,"Publish_Hold_Reason":g.FANOUT_HOLD,
         "Selected_Assets_JSON":json.dumps({"authority":g.AUTHORITY,"selected_clips":[{"id":1}]})}}
    assert g.pending_gallery(shaped)
    assert pick_resume_step({},[shaped])=="render"
    assert not g.pending_gallery({"fields":{**shaped["fields"],"Copyright_Hold":True}})

def test_4522_missing_manifest_cannot_complete_linked_gallery():
    row={"id":"rec"+"x"*14,"fields":{
        "Platform":"Instagram","Studio_Output_Type":"Carousel","Platform_Output_Type":"Instagram Carousel",
        "Production_Request_Output":["rec"+"p"*14],"Output_Status":"Ready for Review",
        "Render_Status":"Native Photo Route","Studio_Preview_URL":g.CDN+"studio/previews/old.jpg",
        "Selected_Clip_Count":4}}
    assert not _output_file_ready(row)
    assert not g.native_review_manifest_ready(row)


def test_4522_matching_manifest_and_marker_are_both_required():
    clips=[{"order":i,"media_asset_record_id":"rec"+str(i).zfill(14),
            "google_drive_file_id":"drive"+str(i).zfill(15),
            "url":g.CDN+"studio/previews/"+str(i)+".jpg"} for i in range(1,3)]
    package={"authority":g.AUTHORITY,"selected_clips":clips}
    row={"id":"rec"+"x"*14,"fields":{
        "Platform":"Facebook","Studio_Output_Type":"Multi-Image Post","Output_Status":"Ready for Review",
        "Render_Status":"Native Photo Route","Selected_Clip_Count":2,
        "Selected_Assets_JSON":json.dumps(package),"Render_Clip_List_JSON":json.dumps(clips)}}
    assert g.native_review_manifest_ready(row) and not _output_file_ready(row)
    package[g.KEY]={"complete":True,"human_approval_required":True,"provider_writes":0,
                    "slide_count":2,"package_sha256":"a"*64}
    row["fields"]["Selected_Assets_JSON"]=json.dumps(package)
    assert g.verified_gallery(row) and _output_file_ready(row)
    row["fields"]["Render_Clip_List_JSON"]=json.dumps(clips[::-1])
    assert not g.native_review_manifest_ready(row) and not _output_file_ready(row)



def test_large_crop_verified_decoder_draft_preserves_full_composition_and_output_budget():
    import hashlib
    from PIL import ImageDraw
    source=io.BytesIO()
    with Image.new("RGB",(4320,5400),(230,20,30)) as img:
        draw=ImageDraw.Draw(img)
        draw.rectangle((0,0,600,600),fill=(20,220,30))
        draw.rectangle((3720,4800,4319,5399),fill=(30,40,230))
        img.save(source,"JPEG",quality=95)
    data=source.getvalue();sha=hashlib.sha256(data).hexdigest()
    with pytest.raises(RuntimeError,match="geometry"):
        g._prepare_body_jpeg(data)
    normalized=g._prepare_verified_large_body_jpeg(data,len(data),sha)
    assert len(normalized)<=8*1024*1024 and g._image_proof(normalized)
    with Image.open(io.BytesIO(normalized)) as image:
        assert image.size==g.SIZE and image.getpixel((20,20))[1]>180 and image.getpixel((1050,1320))[2]>180
    with pytest.raises(RuntimeError,match="receipt"):
        g._prepare_verified_large_body_jpeg(data,len(data),"0"*64)
    # Bounds must be applied before load even for a real, otherwise correct JPEG.
    original=g.DRAFT_PIXELS
    try:
        g.DRAFT_PIXELS=1
        with pytest.raises(RuntimeError,match="draft budget"):
            g._prepare_verified_large_body_jpeg(data,len(data),sha)
    finally:
        g.DRAFT_PIXELS=original


def test_large_crop_fractional_decoder_preserves_original_extent():
    """Regression: exact 3876x4845 crop produced a 1938x2423 draft buffer."""
    import hashlib
    from PIL import ImageDraw
    raw=io.BytesIO()
    with Image.new("RGB",(3876,4845),(200,30,30)) as img:
        draw=ImageDraw.Draw(img)
        draw.rectangle((0,0,599,599),fill=(20,220,30))
        draw.rectangle((3276,4245,3875,4844),fill=(30,40,230))
        img.save(raw,"JPEG",quality=95)
    data=raw.getvalue()
    # Exercise Pillow's actual decoder, not only a mocked extent.
    with Image.open(io.BytesIO(data)) as img:
        original=img.size
        result=img.draft("RGB",g.SIZE)
        assert img.size==(1938,2423)
        assert g._verified_draft_extent(original,img.size,result,img.mode)==(0,0,1938,2422.5)
        img.load()
        expected=io.BytesIO()
        img.convert("RGB").resize(g.SIZE,Image.Resampling.LANCZOS,box=(0,0,1938,2422.5)).save(
            expected,format="JPEG",quality=95,optimize=True)
    normalized=g._prepare_verified_large_body_jpeg(data,len(data),hashlib.sha256(data).hexdigest())
    assert normalized==expected.getvalue()
    assert g._image_proof(normalized)
    with Image.open(io.BytesIO(normalized)) as img:
        assert img.size==g.SIZE
        assert img.getpixel((20,20))[1]>180
        assert img.getpixel((1050,1320))[2]>180


@pytest.mark.parametrize("original,draft,box,expected",[
    ((1080,1350),(1080,1350),(0,0,1080,1350),None),
    ((3876,4845),(1938,2423),(0,0,1938,2422.5),(0,0,1938,2422.5)),
    ((6588,8235),(1647,2059),(0,0,1647,2058.75),(0,0,1647,2058.75)),
    ((4320,5400),(1080,1350),(0,0,1080,1350),None),
])
def test_large_crop_legal_decoder_sampling_scales(original,draft,box,expected):
    assert g._verified_draft_extent(original,draft,("RGB",box),"RGB")==expected


@pytest.mark.parametrize("original,draft,result",[
    ((3876,4845),(1938,2423),None),  # unexplained buffer change
    ((3876,4845),(1938,2423),("RGB",(0,0,1938,2423))), # rounded padding not source extent
    ((3876,4845),(1938,2423),("RGB",(0,0.5,1938,2423))), # shifted crop
    ((3876,4845),(1937,2423),("RGB",(0,0,1938,2422.5))), # bad draft size
    ((3876,4845),(1292,1615),("RGB",(0,0,1292,1615))), # illegal JPEG scale 3
    ((3876,4845),(1938,2423),("RGB",(0,0,float("nan"),2422.5))),
    ((3876,4845),(1938,2423),("L",(0,0,1938,2422.5))), # mode mismatch
    ((3876,4844),(1938,2422),("RGB",(0,0,1938,2422))), # original wrong aspect
    ((800,1000),(800,1000),("RGB",(0,0,800,1000))), # undersized
    ((8640,10800),(1080,1350),("RGB",(0,0,1080,1350))), # original over 84M pixels
    ((4320,5400),(4320,5400),None), # 23.3M pixels, no decoder reduction
])
def test_large_crop_draft_remains_fail_closed(original,draft,result):
    with pytest.raises(RuntimeError,match="draft"):
        g._verified_draft_extent(original,draft,result,"RGB")


def test_large_crop_integer_draft_keeps_existing_content_addressed_bytes():
    import hashlib
    raw=io.BytesIO()
    with Image.new("RGB",(2160,2700),(105,175,230)) as img:
        img.save(raw,"JPEG",quality=95)
    data=raw.getvalue()
    with Image.open(io.BytesIO(data)) as img:
        img.draft("RGB",g.SIZE)
        assert img.size==g.SIZE
        img.load()
        prior=io.BytesIO()
        img.convert("RGB").resize(g.SIZE,Image.Resampling.LANCZOS).save(
            prior,format="JPEG",quality=95,optimize=True)
    assert g._prepare_verified_large_body_jpeg(data,len(data),hashlib.sha256(data).hexdigest())==prior.getvalue()


def test_large_crop_receipt_requires_both_exact_provider_and_preview_lineage():
    rid="rec"+"r"*14;sid="source";dest="rec"+"d"*14
    drive="verified_drive_identity";aid="rec"+"a"*14;master_id="rec"+"m"*14
    tid="ITEM4-VARIANT-fill-crop-v2-"+rid+"-"+sid+"-4x5"
    size=14_343_915;sha="a"*64
    master={"id":sid,"source_google_drive_file_id":"master_drive","media_asset_record_id":master_id}
    clip={"source_asset_id":sid,"google_drive_file_id":drive,"media_asset_record_id":master_id,"url":"preview"}
    proof={"producer":"item4.platform_variant","provider":"google_drive","schema_version":1,"recipe_version":"fill-crop-v2",
           "aspect_ratio":"4:5","target_dimensions":{"width":1080,"height":1350},"transfer_id":tid,
           "provider_file_id":drive,"source_asset_identity":sid,"source_drive_file_id":"master_drive",
           "source_media_asset_id":master_id,"output_bytes":size,"output_sha256":sha}
    preview={"schema_version":1,"producer":"item4.preview","provider":"r2","transfer_id":tid,
             "production_request_record_id":rid,"source_drive_file_id":drive,"provider_key":"preview_key",
             "content_type":"image/jpeg","upload_receipt_verified":True,"output_bytes":size,"output_sha256":sha}
    crop={"aspect_ratio":"4:5","width":1080,"height":1350,"drive_file_id":drive,"transfer_id":tid,
          "production_request_record_id":rid,"media_asset_record_id":aid,"source_asset_id":sid,
          "source_drive_file_id":"master_drive","source_media_asset_id":master_id,"preview_url":"preview",
          "target_production_request_output_ids":[dest],"preview_r2_key":"preview_key","preview_artifact_lifecycle_v1":preview}
    asset={"airtable_record_id":aid,"google_drive_file_id":drive,"file_size_bytes":size,
           "metadata":{"studio_transfer_id":tid,"artifact_lifecycle_v1":proof}}
    assert g._large_crop_receipt(asset,crop,clip,master,rid,dest)==(size,sha)
    for bad in ({**crop,"source_drive_file_id":"foreign"}, {**crop,"target_production_request_output_ids":[]},
                {**crop,"preview_artifact_lifecycle_v1":{**preview,"output_sha256":"b"*64}}):
        with pytest.raises(RuntimeError,match="provenance"):
            g._large_crop_receipt(asset,bad,clip,master,rid,dest)
    with pytest.raises(RuntimeError,match="provenance"):
        g._large_crop_receipt({**asset,"file_size_bytes":size+1},crop,clip,master,rid,dest)


def _large_duplicate_fixture():
    rid="rec"+"r"*14;sid="source";dest="rec"+"d"*14
    drive="verified_drive_identity";aid="rec"+"a"*14;master_id="rec"+"m"*14
    tid=f"ITEM4-VARIANT-fill-crop-v2-{rid}-{sid}-4x5"
    key=f"studio/previews/item4/{rid}/{tid}-{drive}.jpg"
    url=g.CDN+key
    size=10_826_127;sha="a"*64
    master={"id":sid,"source_google_drive_file_id":"master_drive","media_asset_record_id":master_id}
    clip={"source":"studio_platform_variant","media_kind":"photo","aspect_ratio":"4:5",
          "source_asset_id":sid,"google_drive_file_id":drive,"media_asset_record_id":master_id,"url":url,"src":url}
    preview={"schema_version":1,"producer":"item4.preview","provider":"r2","transfer_id":tid,
             "production_request_record_id":rid,"source_drive_file_id":drive,"provider_key":key,
             "content_type":"image/jpeg","upload_receipt_verified":True,"output_bytes":size,"output_sha256":sha}
    crop={"aspect_ratio":"4:5","width":1080,"height":1350,"drive_file_id":drive,"transfer_id":tid,
          "production_request_record_id":rid,"media_asset_record_id":aid,"source_asset_id":sid,
          "source_drive_file_id":"master_drive","source_media_asset_id":master_id,"preview_url":url,
          "target_production_request_output_ids":[dest],"preview_r2_key":key,"preview_artifact_lifecycle_v1":preview}
    proof={"producer":"item4.platform_variant","provider":"google_drive","schema_version":1,"recipe_version":"fill-crop-v2",
           "aspect_ratio":"4:5","target_dimensions":{"width":1080,"height":1350},"transfer_id":tid,
           "provider_file_id":drive,"source_asset_identity":sid,"source_drive_file_id":"master_drive",
           "source_media_asset_id":master_id,"output_bytes":size,"output_sha256":sha}
    asset={"airtable_record_id":aid,"google_drive_file_id":drive,"file_size_bytes":size,
           "metadata":{"studio_transfer_id":tid,"artifact_lifecycle_v1":proof}}
    return crop,asset,dict(clip=clip,request_id=rid,master=master,destination=dest)


def test_identical_large_preview_candidate_defers_only_to_canonical_large_gate(monkeypatch):
    crop,asset,scope=_large_duplicate_fixture()
    def fail_probe(_):
        raise AssertionError("Do not download identical large previews through the ordinary probe")
    monkeypatch.setattr(g,"_crop_preview_geometry_ok",fail_probe)
    selected,deferred=g._gallery_crop_selection([crop,crop.copy()],**scope)
    assert selected is crop and deferred is True
    assert g._large_crop_receipt(asset,selected,scope["clip"],scope["master"],scope["request_id"],scope["destination"])==(10_826_127,"a"*64)
    # A missing historical placement hint is not authority: canonical target
    # must still be in the identical scope, and the ordinary gate rejects others.
    assert g._gallery_crop_selection([crop,crop.copy()],**{**scope,"destination":None})==(crop,True)
    with pytest.raises(RuntimeError,match="provenance"):
        g._large_crop_receipt(asset,selected,scope["clip"],scope["master"],scope["request_id"],"rec"+"x"*14)
    with pytest.raises(RuntimeError,match="provenance"):
        g._large_crop_receipt({**asset,"file_size_bytes":10_826_126},selected,scope["clip"],scope["master"],scope["request_id"],scope["destination"])


def test_large_preview_candidate_does_not_choose_conflicts_or_expand_ordinary_probe(monkeypatch):
    crop,_,scope=_large_duplicate_fixture()
    preview=crop["preview_artifact_lifecycle_v1"]
    for diff in ({"drive_file_id":"foreign_drive_identity"},{"source_media_asset_id":"rec"+"x"*14},
                 {"target_production_request_output_ids":["rec"+"x"*14]},
                 {"preview_artifact_lifecycle_v1":{**preview,"output_sha256":"b"*64}},
                 {"preview_artifact_lifecycle_v1":{**preview,"output_bytes":g.LARGE_CROP_BYTES+1}},
                 {"preview_artifact_lifecycle_v1":{**preview,"upload_receipt_verified":False}},
                 {"preview_r2_key":"studio/previews/other.jpg"}):
        changed={**crop,**diff}
        assert g._identical_large_preview_candidate([crop,changed],**scope) is None
        if diff != {"preview_artifact_lifecycle_v1":{**preview,"output_sha256":"b"*64}}:
            assert g._identical_large_preview_candidate([changed,changed.copy()],**scope) is None
    changed_hash={**crop,"preview_artifact_lifecycle_v1":{**preview,"output_sha256":"b"*64}}
    assert g._identical_large_preview_candidate([changed_hash,changed_hash.copy()],**scope) is changed_hash
    _,asset,_=_large_duplicate_fixture()
    with pytest.raises(RuntimeError,match="provenance"):
        g._large_crop_receipt(asset,changed_hash,scope["clip"],scope["master"],scope["request_id"],scope["destination"])
    assert g._identical_large_preview_candidate([crop,crop.copy()],**{**scope,"destination":"rec"+"x"*14}) is None
    assert g._identical_large_preview_candidate([crop,crop.copy()],**{**scope,"clip":{**scope["clip"],"url":g.CDN+"studio/previews/other.jpg"}}) is None
    ordinary={**crop,"preview_artifact_lifecycle_v1":{**preview,"output_bytes":4*1024*1024}}
    seen=[]
    monkeypatch.setattr(g,"_crop_preview_geometry_ok",lambda c: seen.append(c) or True)
    assert g._gallery_crop_selection([ordinary,ordinary.copy()],**scope)==(ordinary,False)
    assert len(seen)==2
    monkeypatch.setattr(g,"_crop_preview_geometry_ok",lambda c:False)
    with pytest.raises(RuntimeError,match="ambiguous"):
        g._gallery_crop_selection([crop,{**crop,"drive_file_id":"foreign_drive_identity"}],**scope)


def test_large_preview_streaming_hash_is_exact_bounded_and_no_redirect(monkeypatch):
    import hashlib
    crop,_,_= _large_duplicate_fixture()
    chunk=b"J"*65536
    chunks=[chunk]*129
    size=len(chunk)*len(chunks)
    expected=hashlib.sha256()
    for part in chunks:
        expected.update(part)
    digest=expected.hexdigest()
    seen=[]
    class Response:
        status_code=200
        headers={"Content-Type":"image/jpeg"}
        def __init__(self,parts): self.parts=parts
        def __enter__(self): return self
        def __exit__(self,*args): pass
        def iter_content(self,n):
            assert n==65536
            yield from self.parts
    parts=chunks
    def get(url,**kw):
        seen.append(url)
        assert url==crop["preview_url"] and kw["stream"] is True and kw["allow_redirects"] is False and kw["timeout"]==(5,60)
        return Response(parts)
    monkeypatch.setattr(g.requests,"get",get)
    g._verify_large_crop_preview(crop,size,digest)
    assert len(seen)==1
    parts=chunks+[chunk]
    with pytest.raises(RuntimeError,match="byte budget"):
        g._verify_large_crop_preview(crop,size,digest)
    parts=chunks[:-1]
    with pytest.raises(RuntimeError,match="receipt mismatch"):
        g._verify_large_crop_preview(crop,size,digest)
    parts=chunks
    with pytest.raises(RuntimeError,match="receipt mismatch"):
        g._verify_large_crop_preview(crop,size,"0"*64)
    before=len(seen)
    with pytest.raises(RuntimeError,match="provenance"):
        g._verify_large_crop_preview({**crop,"preview_url":"https://other.example/image.jpg"},size,digest)
    assert len(seen)==before


def test_stale_native_preapproval_only_for_clean_original_unapproved_revision():
    row={"output_status":"In Production","review_status":"Pending Review","publish_status":"Ready to Publish",
         "publish_retry_eligible":True,"auto_publish_enabled":False,"do_not_publish":False,
         "platform_output_type":"Instagram Carousel","render_status":"Native Photo Route","selected_assets":{"authority":g.AUTHORITY}}
    assert not g._safe_output(row) and g._stale_native_preapproval(row)
    for change in ({"production_approved_at":"now"},{"scheduled_post_date":"now"},{"publish_retry_eligible":False},
                   {"auto_publish_enabled":True},{"error_messages":{"Publish_Attempt_Count":1}},
                   {"selected_assets":{g.KEY:{"complete":True}}},{"review_status":"Approved"}):
        assert not g._stale_native_preapproval({**row,**change})


def test_stale_ready_to_publish_native_gallery_stays_pending_until_verified():
    shaped={"fields":{
        "Platform":"Facebook","Studio_Output_Type":"Multi-Image Post","Platform_Output_Type":"Facebook Photo Set",
        "Output_Status":"In Production","Render_Status":"Native Photo Route","Review_Status":"Pending Review",
        "Publish_Status":"Ready to Publish","Publish_Retry_Eligible":True,"Auto_Publish_Enabled":False,
        "Do_Not_Publish":False,"Selected_Assets_JSON":json.dumps({"authority":g.AUTHORITY,"selected_clips":[{"id":1}]})}}
    assert g.pending_gallery(shaped)
    assert pick_resume_step({},[shaped])=="render"
    assert not g.pending_gallery({"fields":{**shaped["fields"],"Production_Approved_At":"now"}})
    assert not g.pending_gallery({"fields":{**shaped["fields"],"Publish_Retry_Eligible":False}})


def test_duplicate_crop_receipts_keep_the_single_verified_geometry(monkeypatch):
    bad={"preview_url":g.CDN+"studio/previews/item4/bad.jpg","drive_file_id":"old"}
    good={"preview_url":g.CDN+"studio/previews/item4/good.jpg","drive_file_id":"new"}
    monkeypatch.setattr(g,"_crop_preview_geometry_ok",lambda crop: crop["drive_file_id"]=="new")
    assert g._select_crop_receipt([bad])==bad
    assert g._select_crop_receipt([bad,good])==good
    monkeypatch.setattr(g,"_crop_preview_geometry_ok",lambda crop: True)
    with pytest.raises(RuntimeError,match="ambiguous"):
        g._select_crop_receipt([bad,good])


def test_exact_duplicate_sources_can_finish_a_shorter_unique_gallery():
    source = open(g.__file__, encoding="utf-8").read()
    assert "unique_count = target_body + 1 - len(skipped_duplicates)" in source
    assert "not fanout and skipped_duplicates and len(prepared) == unique_count and 2 <= len(prepared) <= 10" in source
    assert "if adopted:" in source and "prepared, fingerprint = adopted" in source


def test_selected_crop_identity_with_multiple_valid_revisions(monkeypatch):
    import studio_produce.native_gallery as g
    import pytest
    rid = "recnwvx7pnwTDO71P"
    url = g.CDN + "studio/previews/current.jpg"
    clip = dict(source="studio_platform_variant", media_kind="photo", aspect_ratio="4:5",
                source_asset_id="source", media_asset_record_id="rec00000000000001",
                google_drive_file_id="selected", url=url, src=url)
    current = dict(production_request_record_id=rid, aspect_ratio="4:5", source_asset_id="source",
                   media_asset_record_id=clip["media_asset_record_id"], drive_file_id="selected", preview_url=url)
    old = {**current, "drive_file_id": "old", "preview_url": g.CDN + "studio/previews/old.jpg"}
    monkeypatch.setattr(g, "_crop_preview_geometry_ok", lambda c: True)
    def select(rows, selected=clip):
        return g._select_crop_receipt(rows, clip=selected, request_id=rid)
    assert select([old, current]) is current
    assert select([current, old]) is current
    with pytest.raises(RuntimeError, match="ambiguous"):
        select([current, current.copy()])
    for key in current:
        with pytest.raises(RuntimeError, match="ambiguous"):
            select([old, {**current, key:"other"}])
    for key in ("source", "media_kind", "source_asset_id", "aspect_ratio", "media_asset_record_id",
                "url", "src", "google_drive_file_id"):
        with pytest.raises(RuntimeError, match="ambiguous"):
            select([old, current], {**clip, key:"other"})
    monkeypatch.setattr(g, "_crop_preview_geometry_ok", lambda c: False)
    with pytest.raises(RuntimeError, match="ambiguous"):
        select([old, current])


def test_source_bound_duplicate_crops_preserve_original_and_derived_identity(monkeypatch):
    rid, aid, mid = "recnwvx7pnwTDO71P", "rec00000000000001", "rec00000000000002"
    destination = "rec00000000000003"
    monkeypatch.setattr(g, "_crop_preview_geometry_ok", lambda c: True)
    master = dict(id="src", google_drive_file_id="original", media_asset_record_id=aid)
    clip = dict(source="studio_platform_variant", media_kind="photo", aspect_ratio="4:5",
                source_asset_id="src", media_asset_record_id=aid, google_drive_file_id="derived",
                url=g.CDN+"studio/previews/test.jpg")
    crop = dict(production_request_record_id=rid, aspect_ratio="4:5", source_asset_id="src",
                media_asset_record_id=mid, source_media_asset_id=aid, source_drive_file_id="original",
                drive_file_id="derived", preview_url=clip["url"], width=1080, height=1350,
                transfer_id="transfer", target_production_request_output_ids=[destination])
    def pick(rows, src=master):
        return g._select_crop_receipt(rows, clip=clip, request_id=rid, master=src, destination=destination)
    for pair in ([crop,crop.copy()],[crop.copy(),crop]):
        chosen = pick(pair)
        assert chosen["media_asset_record_id"] == mid and chosen["source_media_asset_id"] == aid
        assert chosen["target_production_request_output_ids"] == [destination]
    other = {**crop,"transfer_id":"other","target_production_request_output_ids":["rec00000000000004"]}
    assert pick([other,crop]) is crop
    for change in ({"transfer_id":"other"},{"media_asset_record_id":"rec00000000000005"},
                   {"preview_artifact_lifecycle_v1":{"output_sha256":"conflict"}}):
        with pytest.raises(RuntimeError, match="ambiguous"):
            pick([crop,{**crop,**change}])
    for change in ({"id":"elsewhere"},{"google_drive_file_id":"other"},{"media_asset_record_id":mid}):
        with pytest.raises(RuntimeError, match="ambiguous"):
            pick([crop,crop.copy()],{**master,**change})

def test_direct_gallery_4874_requires_unique_exact_clean_generated_source():
    for n,(oid,rid,pid,dest,platform,kind,drive) in g._DIRECT_GALLERY_4874.items():
        row={"output_number":n,"airtable_record_id":oid,"id":"out","platform":platform,"studio_output_type":kind,
             "content_item_id":"parent","output_status":"In Production","review_status":"Pending Review",
             "publish_status":"Ready to Publish","publish_retry_eligible":True,"auto_publish_enabled":False,
             "do_not_publish":False,"platform_output_type":"Facebook Photo Set" if platform=="Facebook" else "Instagram Carousel",
             "render_status":"Native Photo Route","selected_assets":{"authority":g.AUTHORITY,"production_request_record_id":rid,
             "production_request_output_record_id":None if n==13428 else dest}}
        parent={"id":"parent","production_request_id":"req","extras":{"Thumbnail_Status":"Generated",
            "Thumbnail_Google_Drive_File_ID":drive},"thumbnail_url":"https://drive.google.com/uc?id="+drive+"&export=download"}
        link={"enabled":True,"airtable_record_id":dest,"production_request_id":"req","content_item_id":"parent",
              "aspect_ratio":"4:5","platform":platform,"output_type":kind}
        def check(patch=None,change=None,links=None):
            calls=[]
            def read(path):
                calls.append(path)
                assert path.startswith("production_request_outputs?platform_output_id=eq.out&select=") and path.endswith("&limit=2")
                return [link] if links is None else links
            result=g._verified_direct_gallery(read,{**row,**(patch or {})},rid,pid,{"id":"req"},{**parent,**(change or {})})
            assert len(calls)<=1
            return result
        assert check()
        for patch in [{"do_not_publish":True},{"output_number":0},{"airtable_record_id":"other"},
                      {"review_status":"Approved"},{"auto_publish_enabled":True},{"production_approved_at":"now"},
                      {"selected_assets":{}},{"scheduled_post_date":"now"},{"platform":"other"}]:
            assert not check(patch)
        for change in [{"production_request_id":"other"},{"extras":{}},{"thumbnail_url":parent["thumbnail_url"]+"x"}]:
            assert not check(change=change)
        for links in [[],[link,link],[{**link,"enabled":False}],[{**link,"airtable_record_id":"other"}]]:
            assert not check(links=links)
