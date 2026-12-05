"""#3096 bounded technical qualification. Writes evidence only, never schedules or posts."""
import argparse,hashlib,json,math,os,re,subprocess,sys,tempfile,time
from datetime import datetime,timezone
from pathlib import Path
from urllib.parse import urlparse,parse_qs
KEY="Studio_3096_Historical_Qualification"
CAS=["id","airtable_record_id","content_profile_id","content_item_id","platform","platform_output_type","updated_at","output_status","review_status","publish_status","publish_method","do_not_publish","auto_publish_enabled","test_run_id","scheduled_post_date","studio_scheduled_at","youtube_scheduled_publish_at","published_at","platform_post_url","platform_publish_response","publish_next_retry_at","asset_set_revision","error_messages","render_status","final_file_url","publish_asset_url","publish_hold_reason","publish_hold_released_at","publish_hold_set_at","output_number","content_item_airtable_id","studio_output_type","aspect_ratio","output_title","output_caption","studio_preview_url","selected_assets","render_clip_list","selected_clip_count","image_count","image_output_selected","studio_effective_voiceover_mode","studio_effective_background_music_mode","platform_publish_response_text","publish_retry_eligible","ig_carousel_status","fb_publish_status","tiktok_draft_status","youtube_stage","assets_ready_count"]
MEDIA=["id","airtable_record_id","output_number","content_profile_id","content_item_id","content_item_airtable_id","platform","platform_output_type","studio_output_type","aspect_ratio","output_title","output_caption","render_status","final_file_url","publish_asset_url","studio_preview_url","selected_assets","render_clip_list","asset_set_revision","selected_clip_count","image_count","image_output_selected","studio_effective_voiceover_mode","studio_effective_background_music_mode"]
PROJECT="https://vkwvscgisqsbuwagdvtb.supabase.co"
BASE=Path.cwd()/"Services"/"pipeline-runner"/"service"
def require(ok,reason):
    if not ok: raise ValueError(reason)
def stamp(v):
    return datetime.fromisoformat(str(v).replace("Z","+00:00")).timestamp()
def iso(): return datetime.now(timezone.utc).isoformat().replace("+00:00","Z")
def sha(b): return hashlib.sha256(b).hexdigest()
def drive_id(url):
    u=urlparse(str(url));require(u.scheme=="https" and u.hostname in {"drive.google.com","www.googleapis.com"},"original_drive_authority_required")
    m=re.search(r"/(?:d|files)/([A-Za-z0-9_-]+)",u.path)
    fid=m.group(1) if m else (parse_qs(u.query).get("id") or [""])[0]
    require(bool(re.fullmatch(r"[A-Za-z0-9_-]{15,}",fid)),"drive_identity_invalid");return fid
def cdn(url):
    import requests
    u=urlparse(str(url));require(u.scheme=="https" and u.hostname=="media.chicagoshining.com" and not u.username and not u.password and not u.port,"exact_public_media_required")
    with requests.get(url,stream=True,allow_redirects=False,timeout=(15,30)) as res:
        require(res.status_code==200,"public_media_unavailable");data=bytearray()
        for block in res.iter_content(262144):
            data.extend(block);require(len(data)<=128*1024*1024,"media_size_budget")
    require(len(data)>128,"media_empty");return bytes(data)
def request(path,body=None):
    import requests
    k=os.environ["SUPABASE_SERVICE_ROLE_KEY"];headers={"apikey":k,"Authorization":"Bearer "+k,"Prefer":"return=representation"}
    # An accepted/ambiguous POST is never replayed.
    res=requests.get(PROJECT+"/rest/v1/"+path,headers=headers,timeout=35) if body is None else requests.post(PROJECT+"/rest/v1/"+path,headers=headers,json=body,timeout=35)
    require(res.ok,"canonical_read_failed" if body is None else "qualification_cas_unconfirmed")
    return res.json()
def one(table,filters,select="*"):
    from urllib.parse import urlencode
    rows=request(table+"?"+urlencode({**filters,"select":select,"limit":"2"}))
    require(isinstance(rows,list) and len(rows)==1,"canonical_identity_not_unique");return rows[0]
def owner(g,fid,approval=None):
    import requests
    meta=requests.get("https://www.googleapis.com/drive/v3/files/"+fid,params={"fields":"id,ownedByMe,trashed,modifiedTime,size","supportsAllDrives":"true"},
      headers={"Authorization":"Bearer "+g.access_token()},timeout=30)
    require(meta.ok,"drive_owner_unverified");v=meta.json()
    require(v.get("id")==fid and v.get("ownedByMe") is True and v.get("trashed") is False,"original_media_not_owned")
    if approval is not None:require(stamp(v["modifiedTime"])<=stamp(approval)+300,"media_modified_after_approval")
    require(0<int(v.get("size",0))<=128*1024*1024,"original_media_size_budget")
def qualification_clock():
    observed=request("rpc/studio_3096_historical_observation_time")
    require(isinstance(observed,str) and bool(re.search(r"(Z|[+]00:00)$",observed)) and stamp(observed)>0,
      "canonical_observation_time_unverified")
    return observed


REVIEW_KEY="Studio_3096_Owner_Reviewed_Media_v1"
REVIEW_SCOPE=json.loads('{"approval_comment":"7268839157","review_provenance":"owner_chat_acceptance_not_authenticated_factory_submission","candidate_run":"46352486505","targets":{"recIFzIuWSMYa0PpM":{"output":4669,"platform":"Facebook","type":"Facebook Reel","sha256":["a25a7fc7efe1860acd9678e3ac697f4c50ae58cac530dc66a77205fb14e97a6f"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-duration/a25a7fc7efe1860acd9678e3ac697f4c50ae58cac530dc66a77205fb14e97a6f.mp4"],"seconds":30,"count":null},"rec75nNjbFn830TjM":{"output":4671,"platform":"YouTube","type":"YouTube Short","sha256":["a25a7fc7efe1860acd9678e3ac697f4c50ae58cac530dc66a77205fb14e97a6f"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-duration/a25a7fc7efe1860acd9678e3ac697f4c50ae58cac530dc66a77205fb14e97a6f.mp4"],"seconds":30,"count":null},"recrGdGNZ9rVJbLOW":{"output":5197,"platform":"Facebook","type":"Facebook Story","sha256":["d7186411dab161a075de8d99d515ab4a3f0c6ab3161e85e188ea98d2c9508318"],"urls":["https://media.chicagoshining.com/studio/previews/recrGdGNZ9rVJbLOW/current.mp4"],"seconds":10,"count":null},"recxkDg70lshRpi4Z":{"output":6083,"platform":"TikTok","type":"TikTok Video","sha256":["424c381b9b7df3a12c67453ece021ffaa71c03d6fc0e0e0be283f23c231fac92"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-duration/424c381b9b7df3a12c67453ece021ffaa71c03d6fc0e0e0be283f23c231fac92.mp4"],"seconds":30,"count":null},"recRVepu5OMSOxdOu":{"output":6095,"platform":"TikTok","type":"TikTok Video","sha256":["d70b8a753dd3ab9e99d2b0d28141a9a4e191b11b2674c0feb1bb3d5602433155"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-duration/d70b8a753dd3ab9e99d2b0d28141a9a4e191b11b2674c0feb1bb3d5602433155.mp4"],"seconds":30,"count":null},"recqtFaNF31vpwVDg":{"output":6096,"platform":"YouTube","type":"YouTube Short","sha256":["d70b8a753dd3ab9e99d2b0d28141a9a4e191b11b2674c0feb1bb3d5602433155"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-duration/d70b8a753dd3ab9e99d2b0d28141a9a4e191b11b2674c0feb1bb3d5602433155.mp4"],"seconds":30,"count":null},"recNuAx5D4vF5Df88":{"output":10573,"platform":"Facebook","type":"Facebook Photo Set","sha256":["1408abddc91e6db4574c2f5c591484ae2bc550bb960dc90a50fb56e44f2c0527","8153f13768cda04819078cb51d278a4391ffe4f6b8ef063792754735b7b0076c","b3983810bc85d50a7aee3cca0e83e9d6078ef47cafc784739558110a8782854f","2775f78dd58e77dbaf44073375c4eb59abdf00e79deddd680dc22d67576790f7","0c75900e3986995bed700923cb0d591d3bcde165a94ff519119475d0fbd74b14","1edf31b74367873ebfc23a29aa68b1d103d8978b2edf85740af4ded42d519279","23953021c7a4c506d891c36cbd06e7532465f238ab76db408eca9a39d545fc13","8a4aceca55020599549226c9672350d3d554e3dcd53d1bcfdb8494295a4f7056","b3983810bc85d50a7aee3cca0e83e9d6078ef47cafc784739558110a8782854f","b66461b0b680100701fd533fd776ae706b1640d0fe3cc0a4f962836b84cbc7d1"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/recNuAx5D4vF5Df88/slide-1-1408abddc91e6db4574c2f5c591484ae2bc550bb960dc90a50fb56e44f2c0527.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/recNuAx5D4vF5Df88/slide-2-8153f13768cda04819078cb51d278a4391ffe4f6b8ef063792754735b7b0076c.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/recNuAx5D4vF5Df88/slide-3-b3983810bc85d50a7aee3cca0e83e9d6078ef47cafc784739558110a8782854f.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/recNuAx5D4vF5Df88/slide-4-2775f78dd58e77dbaf44073375c4eb59abdf00e79deddd680dc22d67576790f7.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/recNuAx5D4vF5Df88/slide-5-0c75900e3986995bed700923cb0d591d3bcde165a94ff519119475d0fbd74b14.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/recNuAx5D4vF5Df88/slide-6-1edf31b74367873ebfc23a29aa68b1d103d8978b2edf85740af4ded42d519279.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/recNuAx5D4vF5Df88/slide-7-23953021c7a4c506d891c36cbd06e7532465f238ab76db408eca9a39d545fc13.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/recNuAx5D4vF5Df88/slide-8-8a4aceca55020599549226c9672350d3d554e3dcd53d1bcfdb8494295a4f7056.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/recNuAx5D4vF5Df88/slide-9-b3983810bc85d50a7aee3cca0e83e9d6078ef47cafc784739558110a8782854f.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/recNuAx5D4vF5Df88/slide-10-b66461b0b680100701fd533fd776ae706b1640d0fe3cc0a4f962836b84cbc7d1.jpg"],"seconds":null,"count":10},"rec4mFjnWYzj1rLI0":{"output":10574,"platform":"Instagram","type":"Instagram Carousel","sha256":["1408abddc91e6db4574c2f5c591484ae2bc550bb960dc90a50fb56e44f2c0527","8153f13768cda04819078cb51d278a4391ffe4f6b8ef063792754735b7b0076c","b3983810bc85d50a7aee3cca0e83e9d6078ef47cafc784739558110a8782854f","2775f78dd58e77dbaf44073375c4eb59abdf00e79deddd680dc22d67576790f7","0c75900e3986995bed700923cb0d591d3bcde165a94ff519119475d0fbd74b14","1edf31b74367873ebfc23a29aa68b1d103d8978b2edf85740af4ded42d519279","23953021c7a4c506d891c36cbd06e7532465f238ab76db408eca9a39d545fc13","8a4aceca55020599549226c9672350d3d554e3dcd53d1bcfdb8494295a4f7056","b3983810bc85d50a7aee3cca0e83e9d6078ef47cafc784739558110a8782854f","b66461b0b680100701fd533fd776ae706b1640d0fe3cc0a4f962836b84cbc7d1"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec4mFjnWYzj1rLI0/slide-1-1408abddc91e6db4574c2f5c591484ae2bc550bb960dc90a50fb56e44f2c0527.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec4mFjnWYzj1rLI0/slide-2-8153f13768cda04819078cb51d278a4391ffe4f6b8ef063792754735b7b0076c.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec4mFjnWYzj1rLI0/slide-3-b3983810bc85d50a7aee3cca0e83e9d6078ef47cafc784739558110a8782854f.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec4mFjnWYzj1rLI0/slide-4-2775f78dd58e77dbaf44073375c4eb59abdf00e79deddd680dc22d67576790f7.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec4mFjnWYzj1rLI0/slide-5-0c75900e3986995bed700923cb0d591d3bcde165a94ff519119475d0fbd74b14.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec4mFjnWYzj1rLI0/slide-6-1edf31b74367873ebfc23a29aa68b1d103d8978b2edf85740af4ded42d519279.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec4mFjnWYzj1rLI0/slide-7-23953021c7a4c506d891c36cbd06e7532465f238ab76db408eca9a39d545fc13.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec4mFjnWYzj1rLI0/slide-8-8a4aceca55020599549226c9672350d3d554e3dcd53d1bcfdb8494295a4f7056.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec4mFjnWYzj1rLI0/slide-9-b3983810bc85d50a7aee3cca0e83e9d6078ef47cafc784739558110a8782854f.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/review-gallery/rec4mFjnWYzj1rLI0/slide-10-b66461b0b680100701fd533fd776ae706b1640d0fe3cc0a4f962836b84cbc7d1.jpg"],"seconds":null,"count":10},"recRcxOgEgGsGWZaL":{"output":5769,"platform":"Instagram","type":"Instagram Reel","sha256":["596376cb0ae1c4c5da98729fe19b54bfa5447862522796469ba1c6985871ad23"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/nyc-three-duration/5769-596376cb0ae1c4c5da98729fe19b54bfa5447862522796469ba1c6985871ad23.mp4"],"seconds":30,"count":null,"approval_comment":"7336955093","archive_file_id":"1M931xsbSD3CmlafUnyymZwsnj5hsqmHr"},"recvGSzv5KLcJJrNe":{"output":7843,"platform":"YouTube","type":"YouTube Short","sha256":["2958d0d97a4fdaa5911ed6a96590df68f43ba10fc8396a6f9962b3e6f8c21738"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/nyc-three-duration/7843-2958d0d97a4fdaa5911ed6a96590df68f43ba10fc8396a6f9962b3e6f8c21738.mp4"],"seconds":30,"count":null,"approval_comment":"7336955093","archive_file_id":"126mmaFXmFIkp0VrX0w2KfnIajS7jkgYn"},"rec0fA7mO3IO3PqqP":{"output":7868,"platform":"YouTube","type":"YouTube Short","sha256":["31243a7746706bd0f10f00fd745dd590d471aac47f12a16124ecc5fe78b7385b"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/nyc-three-duration/7868-31243a7746706bd0f10f00fd745dd590d471aac47f12a16124ecc5fe78b7385b.mp4"],"seconds":30,"count":null,"approval_comment":"7336955093","archive_file_id":"19nWj21BLTeNt7bAPpbl3Bb2584M2aog6"},"rechzj3ciSq5yPR47":{"output":9697,"platform":"Instagram","type":"Instagram Reel","sha256":["98a4cd159be8c546b5ff9c5a63efb78d10e0197c92fe470cb6a59180041508c5"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/four-duration-batch/9697-98a4cd159be8c546b5ff9c5a63efb78d10e0197c92fe470cb6a59180041508c5.mp4"],"seconds":15,"count":null,"approval_comment":"7352691426","archive_file_id":"1dqnmP_lGKpLD8SAbz9Bi6utYiSe_6BWL"},"rechGp2O1CBjGyetM":{"output":11246,"platform":"Instagram","type":"Instagram Reel","sha256":["bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/brickell-shared-audio/bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78.mp4"],"seconds":26.833333333333332,"count":null,"approval_comment":"7432067657","archive_file_id":"1x4fGcVkVz4tgYnDRDVUSLqd2n_vnbJBN"},"recKuxwvLaWscxH96":{"output":11247,"platform":"Facebook","type":"Facebook Reel","sha256":["bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/brickell-shared-audio/bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78.mp4"],"seconds":26.833333333333332,"count":null,"approval_comment":"7432067657","archive_file_id":"1x4fGcVkVz4tgYnDRDVUSLqd2n_vnbJBN"},"recgr10CGfPa5AsIM":{"output":11249,"platform":"YouTube","type":"YouTube Short","sha256":["bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/brickell-shared-audio/bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78.mp4"],"seconds":26.833333333333332,"count":null,"approval_comment":"7432067657","archive_file_id":"1x4fGcVkVz4tgYnDRDVUSLqd2n_vnbJBN"},"recHAiu7VkP4VRiUI":{"output":11190,"platform":"Instagram","type":"Instagram Reel","sha256":["8edcf0394c449b43ef7698b2679e71323c20fe9634aafd386a5764043222ea8e"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/11190-duration/8edcf0394c449b43ef7698b2679e71323c20fe9634aafd386a5764043222ea8e.mp4"],"seconds":30,"count":null,"approval_comment":"7432459593","archive_file_id":"1haFjF3uB2zTV9QgIer4DebS3RbQa6wII"},"recgtoz6TcTHKgg00":{"output":11194,"platform":"Facebook","type":"Facebook Reel","sha256":["4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/11195/candidate-4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1.mp4"],"seconds":30,"count":null,"approval_comment":"7432459593","archive_file_id":"1tH1KPPe9l7dhExVVG_EX6lAB2RZGADu9"},"recEKHTkZGNeZcPQl":{"output":10666,"platform":"Instagram","type":"Instagram Story","sha256":["02e7f5908154390ec15627ea679056120ff2f6bccb1bbeba961ef363132915ba"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/10666-morning-story/02e7f5908154390ec15627ea679056120ff2f6bccb1bbeba961ef363132915ba.mp4"],"seconds":10,"count":null,"approval_comment":"7438293999","archive_file_id":"1dnq3YyD4S9wDDwDsNxUeAA22x1nMmxQM"},"recHe3uCIGGgfmXPm":{"output":10893,"platform":"Instagram","type":"Instagram Carousel","sha256":["9bf7aa9e0ebaa9cb36fc581f8bb43b4b28070e429e8893524d3947aea8f5d85c","8f5475274826e68b047d6d0c088148f1a13349bf982ebd2afbf136f4e926f944","a833d2b0f01ae3b1685c72e05c7218cf501abc77bc3c95c182980dc3a2ceeb0d","561a7eda0baab06c316b596ccba974f704fd2f41ce9edbbcd5c9041909d8c009"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/washington-arch/slide-1/9bf7aa9e0ebaa9cb36fc581f8bb43b4b28070e429e8893524d3947aea8f5d85c.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/washington-arch/slide-2/8f5475274826e68b047d6d0c088148f1a13349bf982ebd2afbf136f4e926f944.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/washington-arch/slide-3/a833d2b0f01ae3b1685c72e05c7218cf501abc77bc3c95c182980dc3a2ceeb0d.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/washington-arch/slide-4/561a7eda0baab06c316b596ccba974f704fd2f41ce9edbbcd5c9041909d8c009.jpg"],"seconds":null,"count":4,"approval_comment":"7438293999","archive_file_ids":["17wzsiqdzKdyzGRl0Nb5tf1p7_bKme_Md","1h3UBJHTsby4QqGLnbEKnbk0PnpJq6QSJ","1qohYArIl0cEldPQVcYDcULAPjHb11R3B","1KhFNRb_ix0XEHcvUopoiBaqXDshI-bDx"]},"rechJwIvt5D2tTySi":{"output":10894,"platform":"Facebook","type":"Facebook Photo Set","sha256":["9bf7aa9e0ebaa9cb36fc581f8bb43b4b28070e429e8893524d3947aea8f5d85c","8f5475274826e68b047d6d0c088148f1a13349bf982ebd2afbf136f4e926f944","a833d2b0f01ae3b1685c72e05c7218cf501abc77bc3c95c182980dc3a2ceeb0d","561a7eda0baab06c316b596ccba974f704fd2f41ce9edbbcd5c9041909d8c009"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/washington-arch/slide-1/9bf7aa9e0ebaa9cb36fc581f8bb43b4b28070e429e8893524d3947aea8f5d85c.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/washington-arch/slide-2/8f5475274826e68b047d6d0c088148f1a13349bf982ebd2afbf136f4e926f944.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/washington-arch/slide-3/a833d2b0f01ae3b1685c72e05c7218cf501abc77bc3c95c182980dc3a2ceeb0d.jpg","https://media.chicagoshining.com/studio/previews/repairs/issue3096/washington-arch/slide-4/561a7eda0baab06c316b596ccba974f704fd2f41ce9edbbcd5c9041909d8c009.jpg"],"seconds":null,"count":4,"approval_comment":"7438293999","archive_file_ids":["17wzsiqdzKdyzGRl0Nb5tf1p7_bKme_Md","1h3UBJHTsby4QqGLnbEKnbk0PnpJq6QSJ","1qohYArIl0cEldPQVcYDcULAPjHb11R3B","1KhFNRb_ix0XEHcvUopoiBaqXDshI-bDx"]},"recdWF4TeFQjPui5U":{"output":10676,"platform":"Instagram","type":"Instagram Reel","sha256":["6948508ce434b20368b395ba1fec6e6472d27e892e17d16b9791f53c65c9e387"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/10676-morning-reel/6948508ce434b20368b395ba1fec6e6472d27e892e17d16b9791f53c65c9e387.mp4"],"seconds":30,"count":null,"approval_comment":"7438902101","archive_file_id":"1fVRCV-aS2SjsrrkikQK-GUR_N6TwVc_X"},"recZ4N4wlmbX4AIOa":{"output":7841,"platform":"Instagram","type":"Instagram Reel","sha256":["2958d0d97a4fdaa5911ed6a96590df68f43ba10fc8396a6f9962b3e6f8c21738"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/nyc-three-duration/7843-2958d0d97a4fdaa5911ed6a96590df68f43ba10fc8396a6f9962b3e6f8c21738.mp4"],"seconds":30,"count":null,"approval_comment":"7439302205","archive_file_id":"126mmaFXmFIkp0VrX0w2KfnIajS7jkgYn"},"recb8w8x9xnZSeSIp":{"output":7849,"platform":"Instagram","type":"Instagram Reel","sha256":["2cbcc10fea7f69ef8931893e35eba16322d281e929be28eb1cc9f4a004c9e11b"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/7851-duration/7851-2cbcc10fea7f69ef8931893e35eba16322d281e929be28eb1cc9f4a004c9e11b.mp4"],"seconds":30,"count":null,"approval_comment":"7439302205","archive_file_id":"1WCDNOw1bHoREw6fmFtezA1hSVyG69AcA"},"reckGYeM93u3vGchi":{"output":7869,"platform":"Facebook","type":"Facebook Reel","sha256":["499bdf9f9c91f585935e66e842d2a8b1d3b11d21df59da04383225efaa5684a7"],"urls":["https://media.chicagoshining.com/studio/previews/repairs/issue3096/7869-duration/7869-499bdf9f9c91f585935e66e842d2a8b1d3b11d21df59da04383225efaa5684a7.mp4"],"seconds":30,"count":null,"approval_comment":"7439302205","archive_file_id":"15VyxA51fp_T8oXDzOa03SMuxXH4Kvzwl"}}}')
def reviewed_media(r):
    a=(r.get("error_messages") or {}).get(REVIEW_KEY)
    if a is None:return None
    s=REVIEW_SCOPE["targets"].get(r["airtable_record_id"])
    require(s and r["output_number"]==s["output"] and r["platform"]==s["platform"] and r["platform_output_type"]==s["type"],"reviewed_media_identity_changed")
    require(a.get("version")=="3096-owner-reviewed-media-v1" and a.get("approval_comment")==s.get("approval_comment",REVIEW_SCOPE["approval_comment"]) and
      a.get("review_provenance")==REVIEW_SCOPE["review_provenance"] and a.get("candidate_bound") is True and
      a.get("output_record_id")==r["airtable_record_id"] and a.get("media_sha256")==s["sha256"],"owner_review_acceptance_unverified")
    require(stamp(a["owner_accepted_at"])<=stamp(a["source_verified_at"]),"reviewed_archive_predates_acceptance")
    if s["count"]:
        require(r["selected_clip_count"]==r["image_count"]==s["count"] and
          [c.get("url") or c.get("src") for c in r["selected_assets"]["selected_clips"]]==s["urls"] and
          [c.get("url") or c.get("src") for c in r["render_clip_list"]]==s["urls"] and
          [x["sha256"] for x in a["archives"]]==s["sha256"] and (not s.get("archive_file_ids") or [x["file_id"] for x in a["archives"]]==s["archive_file_ids"]),"reviewed_gallery_binding_changed")
    else:
        require((r.get("publish_asset_url") or r.get("studio_preview_url"))==s["urls"][0],"reviewed_video_binding_changed")
        if s["output"]==5197:require(r["final_file_url"]==a["original_final_file_url"] and a["archives"]==[],"reviewed_story_changed")
        else:require(len(a["archives"])==1 and r["final_file_url"]==a["archives"][0]["drive_url"] and a["archives"][0]["sha256"]==s["sha256"][0] and (not s.get("archive_file_id") or a["archives"][0]["file_id"]==s["archive_file_id"]),"reviewed_drive_archive_changed")
    return a

# Owner explicitly accepted the existing exact #9698 Story as-is in
# #3096 comment 7440324747; do not infer or waive duration for any other row.
def chicago_story_as_is(r):
    b=r.get("error_messages") or {}
    return (r.get("output_number")==9698 and r.get("airtable_record_id")=="reckXdYRLQwD7TIRh"
      and r.get("content_profile_id")=="3d0d5221-9e53-4513-972c-67b70963a97d"
      and r.get("content_item_airtable_id")=="rectSe2AYPXEhzipZ"
      and r.get("platform")=="Instagram" and r.get("platform_output_type")=="Instagram Story"
      and r.get("final_file_url")=="https://drive.google.com/file/d/19LXJNcYbe1j3PRQ-EQcudCRGhfVyo9n_/view"
      and r.get("publish_asset_url")=="https://media.chicagoshining.com/studio/previews/reckXdYRLQwD7TIRh/jobs/job-20261101214549-8bf58aff.mp4"
      and b.get("Review_Decision_At")=="2026-11-03T00:23:31.508Z"
      and r.get("review_status")=="Approved" and r.get("render_total_frames") is None
      and "Companion 10-second Story teaser from the first photo" in b.get("Output_Notes",""))
def planned_seconds(r,parent,fps):
    if chicago_story_as_is(r):return 5.0
    review=reviewed_media(r)
    if review and REVIEW_SCOPE["targets"][r["airtable_record_id"]]["seconds"] is not None:return REVIEW_SCOPE["targets"][r["airtable_record_id"]]["seconds"]
    frames=r.get("render_total_frames") or (r.get("selected_assets") or {}).get("target_total_frames")
    if frames:
        require(fps>0 and math.isfinite(float(frames)) and float(frames)>0,"approved_target_duration_invalid")
        return float(frames)/fps
    # Legacy companion Stories have their own explicit plan; the parent's
    # narration length belongs to the main video. Do not infer intent from
    # measured bytes or a generic renderer handoff note mentioning Stories.
    notes=(r.get("error_messages") or {}).get("Output_Notes","")
    if r.get("platform_output_type") in {"Instagram Story","Facebook Story"} and "Companion 10-second Story teaser from the first photo" in notes:
        return 10.0
    return (parent.get("extras") or {}).get("Content_Duration")

def owned_asset(a,profile):
    return a.get("active") is True and a.get("do_not_use") is False and (a.get("metadata") or {}).get("rights_status")=="Owned" and (a.get("metadata") or {}).get("content_profile_airtable_id")==profile

def original_variant(c,a,profile):
    source=c.get("source_asset_id")
    transfer=(a.get("metadata") or {}).get("studio_transfer_id","")
    return bool(owned_asset(a,profile) and c.get("source")=="studio_platform_variant" and c.get("aspect_ratio")=="4:5" and
      isinstance(source,str) and re.fullmatch(r"[a-f0-9]{18}",source) and transfer.startswith("ITEM4-VARIANT-") and transfer.endswith("-"+source+"-4x5"))

def video(r,parent,g,approved):
    review=reviewed_media(r)
    fid=drive_id(r["final_file_url"]);owner(g,fid,review["source_verified_at"] if review else approved)
    public=r.get("publish_asset_url") or r.get("studio_preview_url");data=cdn(public)
    raw,mime=g.download_file(fid,timeout=90)
    require(str(mime).startswith("video/") and sha(raw)==sha(data),"original_drive_public_bytes_differ")
    with tempfile.TemporaryDirectory() as td:
        path=Path(td)/"approved.mp4";path.write_bytes(data)
        p=json.loads(subprocess.run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(path)],
             capture_output=True,check=True,timeout=30).stdout)
        vs=[s for s in p["streams"] if s["codec_type"]=="video"];au=[s for s in p["streams"] if s["codec_type"]=="audio"]
        ratio={"9:16":(9,16),"4:5":(4,5),"1:1":(1,1),"16:9":(16,9)}.get(r.get("aspect_ratio"))
        require(len(vs)==1 and ratio is not None and vs[0]["width"]*ratio[1]==vs[0]["height"]*ratio[0],"approved_geometry_invalid")
        duration=float(p["format"]["duration"]);require(3<=duration<=180,"approved_duration_invalid")
        if "Story" in r["platform_output_type"]:require(duration<=60.5,"story_duration_invalid")
        ex=parent.get("extras") or {}
        required=any(str(v).strip().lower() in {"yes","true","1","on","include","required"} for v in
          [r.get("studio_effective_voiceover_mode"),r.get("studio_effective_background_music_mode"),ex.get("Include_Voiceover"),ex.get("Include_Background_Music")])
        require(not required or len(au)==1,"required_audio_missing")
        rate=vs[0].get("avg_frame_rate","0/1").split("/");fps=float(rate[0])/float(rate[1])
        target=planned_seconds(r,parent,fps)
        if target is not None:
            require(math.isfinite(float(target)) and float(target)>0 and abs(float(target)-duration)<=.5,"approved_target_duration_mismatch")
        cmd=["ffmpeg","-v","info","-xerror","-nostdin","-i",str(path),"-map","0:v:0","-map","0:a?"]
        if au:cmd+=["-af","volumedetect"]
        decoded=subprocess.run(cmd+["-f","null","-"],capture_output=True,check=True,timeout=120)
        if required:
            v=re.search(rb"mean_volume:\s*(-?[0-9.]+) dB",decoded.stderr)
            require(v and float(v.group(1))>-60,"required_audio_silent_or_unverified")
    return [sha(data)]
def gallery(r,g,profile):
    from PIL import Image
    import io
    require(r["platform_output_type"] in {"Instagram Carousel","Facebook Photo Set"},"native_tiktok_package_requires_existing_guard")
    clips=(r.get("selected_assets") or {}).get("selected_clips");render=r.get("render_clip_list")
    n=r.get("selected_clip_count")
    require(isinstance(clips,list) and isinstance(render,list) and 2<=int(n or 0)<=10 and len(clips)==len(render)==n,"original_gallery_manifest_missing")
    from urllib.parse import urlencode
    slides=request("carousel_slides?"+urlencode({"deleted_from_carousel":"eq.false","fields->PO_Output_ID":"cs."+json.dumps([r["output_number"]]),
      "select":"airtable_record_id,current_order,deleted_from_carousel,fields","order":"current_order.asc,airtable_record_id.asc","limit":"12"}))
    require(len(slides)==n,"gallery_slide_count")
    hashes=[];families=set();urls=set()
    for index,(s,c,v) in enumerate(zip(slides,clips,render),1):
        f=s["fields"];url=c.get("url") or c.get("src");fid=c.get("googleDriveFileId") or c.get("google_drive_file_id")
        family=c.get("mediaAssetRecordId") or c.get("media_asset_record_id")
        require(s["deleted_from_carousel"] is False and s["current_order"]==index and f.get("Slide Number")==index and
          f.get("Platform Output")==[r["airtable_record_id"]] and f.get("PO_Output_ID")==[r["output_number"]] and
          c.get("order")==v.get("order")==index and url==(v.get("url") or v.get("src"))==f.get("Final Image URL")==f.get("Asset_4x5_Public_URL") and
          family==f.get("Asset_Family_Key") and fid==f.get("Google Drive File ID") and family not in families and url not in urls and
          f.get("Shared_Asset_Approved") is True and f.get("Asset_4x5_Public_Status")=="Ready" and
          (f.get("Approved For Final") is True or f.get("Review Status")=="Final Approved"),"gallery_approval_identity_order_changed")
        require(not any(f.get(k) not in (None,False,"","null","{}","[]",{},[]) for k in ["IG_Child_Container_ID","FB_Photo_ID","IG_Child_Container_Response_JSON","FB_Photo_Response_JSON"]),"gallery_saved_provider_operation")
        a=one("media_assets",{"airtable_record_id":"eq."+family},"airtable_record_id,active,do_not_use,asset_status,google_drive_file_id,metadata")
        require(owned_asset(a,profile),"gallery_source_ownership_unverified")
        if a.get("google_drive_file_id")!=fid:
            variant=one("media_assets",{"google_drive_file_id":"eq."+str(fid)},"airtable_record_id,active,do_not_use,google_drive_file_id,metadata")
            require(original_variant(c,variant,profile),"gallery_owned_variant_lineage_unverified")
        owner(g,fid);data=cdn(url)
        with Image.open(io.BytesIO(data)) as im:im.verify()
        with Image.open(io.BytesIO(data)) as im:
            im.load();require(im.width==1080 and im.height==1350,"gallery_geometry_invalid")
        hashes.append(sha(data));families.add(family);urls.add(url)
    return hashes
BRICKELL_RETRY_SCOPE={11246:("rechGp2O1CBjGyetM","Instagram","Instagram Reel","2026-11-29T17:01:31.740Z","2026-11-29T19:21:00Z"),11247:("recKuxwvLaWscxH96","Facebook","Facebook Reel","2026-11-29T17:01:34.699Z","2026-11-30T03:18:00Z"),11249:("recgr10CGfPa5AsIM","YouTube","YouTube Short","2026-11-29T17:01:28.881Z","2026-11-30T03:01:00Z")}
def brickell_released_retry(r):
    s=BRICKELL_RETRY_SCOPE.get(r.get("output_number"))
    if not s:return False
    b=r.get("error_messages") or {}; a=b.get("SM_Factory_Supabase_Approval_Receipt") or {};e=b.get("Studio_3096_Brickell_Repair_Proof_v1") or {}
    return bool(r.get("airtable_record_id")==s[0] and r.get("platform")==s[1] and r.get("platform_output_type")==s[2]
        and r.get("content_profile_id")=="65e9071a-d2fd-4898-88a4-111bf8a3bfb5" and r.get("content_item_airtable_id")=="recAdiURMeoS8VJnJ"
        and r.get("publish_retry_eligible") is False and r.get("publish_hold_reason") is None and r.get("publish_next_retry_at") is None
        and r.get("render_total_frames")==805 and a.get("authority")=="supabase" and a.get("actor_provenance")=="authenticated_factory_submission"
        and a.get("output_record_id")==s[0] and a.get("profile_record_id")=="recpNlNn6U6eq0M9r" and a.get("request_id")=="45cd739a-9cdb-4e1a-bd04-6a96c2e1168e" and a.get("approved_at")==s[3] and a.get("scheduled") is True and a.get("published") is False
        and e.get("archive_run")=="47480305826" and e.get("candidate_run")=="47479590218" and e.get("fence_run")=="47480588147" and e.get("sha256")=="bc45193fa056f27605a2ba32ce2985256310c451730234e1b1839389177d1e78"
        and all(e.get(k) is True for k in ("voice_verified","music_verified","visual_packet_identical","technical_hold_resolved","retry_remains_disabled"))
        and stamp(r["scheduled_post_date"])==stamp(s[4]) and stamp(r["studio_scheduled_at"])==stamp(s[4])
        and not any(b.get(k) for k in ("Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Error_Stage","Publish_Error_Message","Publish_Locked_By","Publish_Locked_At","Publish_Attempt_Count","Studio_Publish_Dispatch_Count"))
        and reviewed_media(r) is not None)

TWO_REEL_RETRY_SCOPE={11190:("recHAiu7VkP4VRiUI","Instagram","aa4b857d-e588-46aa-97ba-77cdd3c25dff","recH2iWwVquEQUtia","recF7UAn0LkMZZrWZ","b4380e5d-5c5e-457b-a541-80d5cdc7868d","2026-11-25T02:16:14.021Z","2026-12-04T11:31:00Z","8edcf0394c449b43ef7698b2679e71323c20fe9634aafd386a5764043222ea8e",None),11194:("recgtoz6TcTHKgg00","Facebook","3d0d5221-9e53-4513-972c-67b70963a97d","rec9qS53G7HDoyCL5","recT2rbKX3MF7cVFU","870162cd-7e8c-44b8-9fce-3aecbb1cfe52","2026-11-25T02:07:30.130Z","2026-12-05T00:52:01.848Z","4c875a368d7035e6c119bb12a3893f32571c4e58355a9fb8269b8f93013706f1",114)}
def two_reel_released_retry(r):
    s=TWO_REEL_RETRY_SCOPE.get(r.get("output_number"))
    if not s:return False
    b=r.get("error_messages") or {};a=b.get("SM_Factory_Supabase_Approval_Receipt") or {};e=b.get("Studio_3096_Two_Reel_Repair_Proof_v1") or {}
    return bool(r.get("airtable_record_id")==s[0] and r.get("platform")==s[1] and r.get("platform_output_type")==s[1]+" Reel"
        and r.get("content_profile_id")==s[2] and r.get("content_item_airtable_id")==s[3]
        and r.get("publish_retry_eligible") is False and r.get("publish_hold_reason") is None and r.get("publish_next_retry_at") is None and r.get("render_total_frames")==900
        and a.get("authority")=="supabase" and a.get("actor_provenance")=="authenticated_factory_submission" and a.get("output_record_id")==s[0] and a.get("profile_record_id")==s[4] and a.get("request_id")==s[5] and a.get("approved_at")==s[6] and a.get("scheduled") is True and a.get("published") is False
        and e.get("archive_run")=="47483016524" and e.get("candidate_run")=="47481557546" and e.get("fence_run")=="47483110000" and e.get("sha256")==s[8] and "prior_expired_reservation_generation" in e and e.get("prior_expired_reservation_generation")==s[9]
        and all(e.get(k) is True for k in ("voice_verified","music_verified","scene_order_preserved","technical_hold_resolved","retry_remains_disabled"))
        and stamp(r["scheduled_post_date"])==stamp(s[7]) and (r.get("studio_scheduled_at") is None if s[9] is not None else stamp(r["studio_scheduled_at"])==stamp(s[7]))
        and not any(b.get(k) for k in ("Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Error_Stage","Publish_Error_Message","Publish_Locked_By","Publish_Locked_At","Publish_Attempt_Count","Studio_Publish_Dispatch_Count"))
        and reviewed_media(r) is not None)

def released_story_retry(r):
    b=r.get("error_messages") or {};a=b.get("SM_Factory_Supabase_Approval_Receipt") or {};e=b.get("Studio_3096_Released_Music_Resolution_v1") or {};proof=e.get("proof") or {}
    return (r.get("output_number")==11196 and r.get("airtable_record_id")=="recoheiAMq2vG48V3"
        and r.get("content_profile_id")=="3d0d5221-9e53-4513-972c-67b70963a97d" and r.get("content_item_airtable_id")=="rec9qS53G7HDoyCL5"
        and r.get("platform")=="Instagram" and r.get("platform_output_type")=="Instagram Story"
        and r.get("publish_retry_eligible") is False and r.get("publish_hold_reason") is None
        and r.get("final_file_url")=="https://drive.google.com/file/d/1Z-sC7OlYITKvN5GbgtPhxp0HalbL45c6/view"
        and r.get("studio_preview_url")=="https://media.chicagoshining.com/studio/previews/recoheiAMq2vG48V3/jobs/job-20261128072256-46060c21.mp4"
        and r.get("publish_asset_url") is None and r.get("render_total_frames")==300
        and a.get("request_id")=="45cd739a-9cdb-4e1a-bd04-6a96c2e1168e" and a.get("actor_provenance")=="authenticated_factory_submission"
        and a.get("approved_at")=="2026-11-29T17:01:28.880Z" and e.get("audit_run")=="46306529255"
        and e.get("approval_request_id")==a.get("request_id") and proof.get("verified") is True
        and proof.get("music_signal_proven") is True and proof.get("voiceover_signal_proven") is True
        and proof.get("duration_matches_plan") is True and proof.get("frames")==300
        and proof.get("final_sha256")=="79d8aed22cb8798ef26f4525e4c2ace8e23408d393663a0f0788b2e888e2a097"
        and stamp(r["scheduled_post_date"])==stamp("2026-11-30T01:23:00Z")
        and stamp(r["studio_scheduled_at"])==stamp(r["scheduled_post_date"])
        and not any(b.get(k) for k in ["Publish_Started_At","Last_Publish_Attempt_At","Studio_Publish_Dispatch_At","Publish_Error_Stage","Publish_Error_Message","Publish_Attempt_Count","Studio_Publish_Dispatch_Count"]))
# Exact ten legacy pre-init missing-URL skips; #3887 bounded provider audit
# found no positive publication receipt, NOT proof of nonpublication.
LEGACY_FB_SENTINEL_SCOPE={3694:("rec7ZzKmKkikllcKY","recT2rbKX3MF7cVFU"),4012:("recG89hWRUOc5aPAL","recT2rbKX3MF7cVFU"),4144:("rec2VPxcum4SHsiZK","recT2rbKX3MF7cVFU"),4742:("recWnOCxpMir77Nvc","recgtK8Z7eNADNtVy"),4957:("recO9EfwXTIHcgjY8","recpNlNn6U6eq0M9r"),5307:("recbmmosIe4MmcugT","recpNlNn6U6eq0M9r"),5313:("recjp4TC0oUU7gUMj","recpNlNn6U6eq0M9r"),5379:("reclCIZTWxKRtRKeR","recF7UAn0LkMZZrWZ"),5570:("recPISIIpQO1KkoUS","recpNlNn6U6eq0M9r"),5595:("recQSo502EBsWpKfw","recpNlNn6U6eq0M9r")}
LEGACY_FB_SENTINEL_EVIDENCE={"provider_audit_run":"47464898922","original_retry_at":"2099-01-01T00:00:00Z","provider_scan_nonpublication_proved":False}
def legacy_fb_sentinel(r,profile=None):
    b=r.get("error_messages") or {}; lane=b.get("Studio_Overdue_Provider_Lane_V2_20261120") or {}; audit=b.get("Studio_Overdue_Evidence_Audit_20261120") or {}
    identity=LEGACY_FB_SENTINEL_SCOPE.get(r.get("output_number"))
    try:
        retry=stamp(r.get("publish_next_retry_at"))
    except (TypeError,ValueError):
        return False
    return bool(identity and identity[0]==r.get("airtable_record_id") and (profile is None or identity[1]==profile)
      and retry==stamp(LEGACY_FB_SENTINEL_EVIDENCE["original_retry_at"])
      and r.get("platform")=="Facebook" and r.get("platform_output_type")=="Facebook Reel"
      and r.get("publish_status")=="Ready to Publish" and r.get("render_status")=="Rendered" and r.get("aspect_ratio")=="9:16"
      and b.get("Backlog_Prep_20261120_Prior_Retry_At")=="" and b.get("Studio_Publish_Dispatch_Note")=="overdue-rescue: skipped: missing_slideshow_public_url"
      and b.get("FB_Slideshow_Status")=="Video Ready" and bool(r.get("publish_asset_url")) and b.get("FB_Slideshow_Public_URL")==r.get("publish_asset_url")
      and not b.get("Publish_Error_Stage") and not b.get("Publish_Error_Message")
      and lane.get("lane")=="prior_dispatch_no_exact_remote_id" and lane.get("new_upload_authorized") is False and lane.get("provider_visibility_proven") is False
      and audit.get("category")=="prior_dispatch_without_confirmed_remote_publication" and audit.get("provider_verification")=="NOT VERIFIED"
      and audit.get("automatic_provider_retry_authorized") is False)

def preflight(r,t,profile,now,*,upcoming_evidence_only=False):
    b=r.get("error_messages") or {}
    require(r["airtable_record_id"]==t["record_id"] and r["output_number"]==t["output"] and profile==t["profile_id"] and r["platform"]==t["platform"],"frozen_identity_changed")
    require(r.get("review_status")=="Approved" and r.get("output_status")=="Approved for Publishing" and
      r.get("publish_status") in {"Ready to Schedule","Ready to Publish"} and r.get("publish_method")=="Automated" and
      r.get("do_not_publish") is False and r.get("auto_publish_enabled") is True and (r.get("publish_retry_eligible") is not False or released_story_retry(r) or brickell_released_retry(r) or two_reel_released_retry(r)) and
      not any(r.get(k) for k in ["test_run_id","published_at","platform_post_url","publish_hold_reason"]),"hold_disable_or_publication")
    require(not b.get(KEY) and not b.get("Studio_3096_Historical_MAE_Receipt"),"already_qualified_or_reserved")
    if upcoming_evidence_only:
        require(now<stamp(r["scheduled_post_date"])<=now+48*3600 and stamp(r["scheduled_post_date"])==stamp(t["slot"]),"not_exact_upcoming_slot")
    else:
        require(stamp(r["scheduled_post_date"])<now-20*60,"not_historical_overdue")
    require(not r.get("publish_next_retry_at") or stamp(r["publish_next_retry_at"])<=now or (not upcoming_evidence_only and legacy_fb_sentinel(r,profile)),"provider_cooldown")
    require(not b.get("Studio_Render_Review_Hold_Active") and b.get("SM_2618_Creative_QA_Hold",{}).get("publishing_permitted") is not False and
      not b.get("Manual_Fallback_Required") and not b.get("SM_FB_Original_Photo_Stories_20261122"),"independent_quality_or_provider_hold")
    remote=["Platform_Post_ID","Platform_Media_ID","Manual_Published_URL","YouTube_Video_ID","YouTube_Upload_Job_ID","IG_Story_Container_ID",
      "IG_Story_Post_ID","Instagram_Reel_Container_ID","IG_Carousel_Parent_Container_ID","IG_Carousel_Published_Media_ID","FB_Post_ID",
      "FB_Photo_ID","FB_Video_ID","FB_Slideshow_Meta_Video_ID","TikTok_Draft_Publish_ID","Publish_Locked_By","Publish_Locked_At"]
    require(not any(b.get(k) for k in remote),"known_remote_or_active_operation")
    responses=[r.get("platform_publish_response"),r.get("platform_publish_response_text")]+[v for k,v in b.items() if k.endswith("Response_JSON")]
    require(all(v in (None,False,"","null","{}","[]",{},[]) for v in responses),"saved_response_requires_reconciliation")
    for k in ["Publish_Started_At","Last_Publish_Attempt_At","IG_Story_Last_Attempt_At"]:
        if b.get(k):require(stamp(b[k])<now-3600,"recent_operation_requires_reconciliation")
    a=b.get("SM_Factory_Supabase_Approval_Receipt")
    if a is not None:
        require(a.get("authority")=="supabase" and a.get("output_record_id")==t["record_id"] and
          a.get("profile_record_id")==profile and (a.get("scheduled") is True or (r["output_number"]==10894 and r["airtable_record_id"]=="rechJwIvt5D2tTySi" and profile=="recgtK8Z7eNADNtVy" and a.get("scheduled") is False and a.get("request_id")=="49fe7ee3-4b4f-4196-afd0-1eae30c12bc6" and a.get("approved_at")=="2026-11-21T14:47:21.380Z" and reviewed_media(r) is not None)) and a.get("published") is False,"original_approval_invalid")
        approved=a.get("approved_at")
    else:
        approved=b.get("Review_Decision_At")
        # Legacy canonical Approved + original decision timestamp is the approval
        # authority. Optional prose notes cannot revoke that existing approval.
    require(approved and stamp(approved)<=stamp(r["scheduled_post_date"]),"original_approval_timestamp_required")
    return approved
def selftest():
    assert len(LEGACY_FB_SENTINEL_SCOPE)==10 and 5915 not in LEGACY_FB_SENTINEL_SCOPE
    sample={"output_number":3694,"airtable_record_id":"rec7ZzKmKkikllcKY","platform":"Facebook","platform_output_type":"Facebook Reel","publish_status":"Ready to Publish","render_status":"Rendered","aspect_ratio":"9:16","publish_next_retry_at":"2099-01-01T00:00:00Z","publish_asset_url":"https://media.chicagoshining.com/fixture.mp4","error_messages":{"Backlog_Prep_20261120_Prior_Retry_At":"","Studio_Publish_Dispatch_Note":"overdue-rescue: skipped: missing_slideshow_public_url","FB_Slideshow_Status":"Video Ready","FB_Slideshow_Public_URL":"https://media.chicagoshining.com/fixture.mp4","Studio_Overdue_Provider_Lane_V2_20261120":{"lane":"prior_dispatch_no_exact_remote_id","new_upload_authorized":False,"provider_visibility_proven":False},"Studio_Overdue_Evidence_Audit_20261120":{"category":"prior_dispatch_without_confirmed_remote_publication","provider_verification":"NOT VERIFIED","automatic_provider_retry_authorized":False}}}
    assert legacy_fb_sentinel(sample,"recT2rbKX3MF7cVFU")
    assert not legacy_fb_sentinel(sample,"recgtK8Z7eNADNtVy")
    assert not legacy_fb_sentinel({**sample,"output_number":5915})
    assert not legacy_fb_sentinel({**sample,"publish_next_retry_at":"2026-12-05T00:00:00Z"})
    assert not legacy_fb_sentinel({**sample,"publish_asset_url":"https://media.chicagoshining.com/changed.mp4"})
    candidates=[{"record_id":str(n)} for n in range(160)]
    for recent_count in (0,10,25,40,55):
        recent={str(n) for n in range(160-recent_count,160)}
        seen=set()
        for tick in range(1730,1740):
            work=rolling_worklist(candidates,recent,tick*600)
            assert len(work)==80 and len({c["record_id"] for c in work})==80
            priority=[c for c in candidates if c["record_id"] in recent][:40]
            assert work[:len(priority)]==priority
            assert len([c for c in work if c["record_id"] not in {v["record_id"] for v in priority}])>=40
            seen.update(c["record_id"] for c in work)
        assert recent<=seen
    assert rolling_worklist(candidates,set(),1730*600,True)==candidates[:50]
    assert rolling_worklist(candidates[:3],set(),1730*600)==candidates[:3] or {c["record_id"] for c in rolling_worklist(candidates[:3],set(),1730*600)}=={"0","1","2"}
    parent={"extras":{"Content_Duration":30}}
    notes={"Output_Notes":"Companion 10-second Story teaser from the first photo"}
    assert planned_seconds({"platform_output_type":"Facebook Story","error_messages":notes},parent,30)==10
    assert planned_seconds({"platform_output_type":"YouTube Short","error_messages":notes},parent,30)==30
    assert planned_seconds({"platform_output_type":"Facebook Story","error_messages":{"Output_Notes":"render the 15-second Story teaser"}},parent,30)==30
    assert planned_seconds({"selected_assets":{"target_total_frames":1812}},parent,30)==60.4
    variant={"active":True,"do_not_use":False,"metadata":{"rights_status":"Owned","content_profile_airtable_id":"profile","studio_transfer_id":"ITEM4-VARIANT-fill-crop-v2-recAAAAAAAAAAAAAA-c09b4ceb003b481aa5-4x5"}}
    source={"source":"studio_platform_variant","aspect_ratio":"4:5","source_asset_id":"c09b4ceb003b481aa5"}
    assert original_variant(source,variant,"profile")
    assert not original_variant({**source,"source_asset_id":"d09b4ceb003b481aa5"},variant,"profile")
    assert not original_variant(source,variant,"other_profile")
    assert not original_variant(source,{**variant,"do_not_use":True},"profile")
    require(drive_id("https://drive.google.com/file/d/12345678901234567890/view")=="12345678901234567890","drive_parser")
    for url in ["http://drive.google.com/file/d/12345678901234567890/view","https://evil.example/file/d/12345678901234567890/view"]:
        try:drive_id(url)
        except ValueError:pass
        else:raise AssertionError("untrusted_drive_origin_accepted")
    t={"record_id":"recAAAAAAAAAAAAAA","output":9,"profile_id":"recT2rbKX3MF7cVFU","platform":"YouTube"}
    r={"airtable_record_id":t["record_id"],"output_number":9,"platform":"YouTube","review_status":"Approved",
      "output_status":"Approved for Publishing","publish_status":"Ready to Schedule","publish_method":"Automated",
      "do_not_publish":False,"auto_publish_enabled":True,"scheduled_post_date":"2026-11-20T12:00:00Z",
      "error_messages":{"Review_Decision_At":"2026-11-19T12:00:00Z","Review_Notes":"Studio Factory Batch Approval","Publish_Attempt_Count":3}}
    assert preflight(r,t,t["profile_id"],stamp("2026-11-30T01:00:00Z"))=="2026-11-19T12:00:00Z"
    import copy
    legacy=copy.deepcopy(r);legacy["error_messages"].pop("Review_Notes")
    assert preflight(legacy,t,t["profile_id"],stamp("2026-11-30T01:00:00Z"))=="2026-11-19T12:00:00Z"
    for decision in [None,"2026-11-21T12:00:00Z"]:
        negative=copy.deepcopy(legacy);negative["error_messages"]["Review_Decision_At"]=decision
        try:preflight(negative,t,t["profile_id"],stamp("2026-11-30T01:00:00Z"))
        except ValueError:pass
        else:raise AssertionError("missing_or_after_slot_approval_accepted")
    global request
    original_request=request
    try:
        request=lambda path: "2026-11-30T01:00:00+00:00"
        assert qualification_clock()=="2026-11-30T01:00:00+00:00"
        request=lambda path: None
        try:qualification_clock()
        except ValueError:pass
        else:raise AssertionError("missing_database_clock_accepted")
    finally:request=original_request
    for field,value in [("publish_hold_reason","owner"),("published_at","2026-11-20T12:00:00Z"),("do_not_publish",True),("auto_publish_enabled",False),("publish_retry_eligible",False)]:
        negative=copy.deepcopy(r);negative[field]=value
        try:preflight(negative,t,t["profile_id"],stamp("2026-11-30T01:00:00Z"))
        except ValueError:pass
        else:raise AssertionError("hold_or_publication_accepted")
    for key in ["YouTube_Video_ID","Publish_Locked_By"]:
        negative=copy.deepcopy(r);negative["error_messages"][key]="existing"
        try:preflight(negative,t,t["profile_id"],stamp("2026-11-30T01:00:00Z"))
        except ValueError:pass
        else:raise AssertionError("active_operation_accepted")
    original_port = os.environ.get("PORT")
    try:
        for initial, expected in [("", "3350"), (" ", "3350"), ("3351", "3351")]:
            os.environ["PORT"] = initial
            bootstrap_port()
            assert os.environ["PORT"] == expected
    finally:
        if original_port is None: os.environ.pop("PORT", None)
        else: os.environ["PORT"] = original_port
    post=copy.deepcopy(r);post["scheduled_post_date"]="2026-11-30T00:00:00Z"
    assert preflight(post,t,t["profile_id"],stamp("2026-11-30T01:00:00Z"))=="2026-11-19T12:00:00Z"
    for slot in ("2026-11-30T00:59:00Z","2026-11-30T02:00:00Z"):
        bad=copy.deepcopy(post);bad["scheduled_post_date"]=slot
        try:preflight(bad,t,t["profile_id"],stamp("2026-11-30T01:00:00Z"))
        except ValueError:pass
        else:raise AssertionError("future or grace-period slot accepted")
    rolling_preflight(post)
    for key,value in (("Publish_Error_Stage","FBS3_RATE_LIMIT"),("Manual_Completion_Status","completed"),("SM_3159_Outage_MAE_Receipt",{"state":"committed"})):
        bad=copy.deepcopy(post);bad["error_messages"][key]=value
        try:rolling_preflight(bad)
        except ValueError:pass
        else:raise AssertionError("rolling unsafe row accepted")
    for status in ("Waiting for Schedule","Ready for Assets",""):
        tt=copy.deepcopy(post);tt["platform"]="TikTok";tt["tiktok_draft_status"]=status;tt["error_messages"]["TikTok_Draft_Status"]=status
        rolling_preflight(tt)
        for field,value in (("TikTok_Draft_Delivered_At","2026-11-29T12:00:00Z"),("TikTok_Draft_Email_Sent_At","2026-11-29T12:00:00Z"),("TikTok_Draft_Publish_ID","existing"),("TikTok_Draft_Response_JSON",{"status":"SEND_TO_USER_INBOX"}),("TikTok_Draft_Last_Checked_At","2026-11-29T12:00:00Z"),("TikTok_Draft_Poll_Attempt_Count",1),("TikTok_Draft_Status","Initializing")):
            unsafe=copy.deepcopy(tt);unsafe["error_messages"][field]=value
            try:rolling_preflight(unsafe)
            except ValueError:pass
            else:raise AssertionError("existing TikTok handoff admitted")
    tt=copy.deepcopy(post);tt.update({"output_number":10949,"platform":"TikTok","platform_output_type":"TikTok Video","tiktok_draft_status":None})
    tt["error_messages"].update({"Publish_Error_Stage":"RESCUE_SKIP","Publish_Error_Message":"reconcile: skipped: tiktok_draft_not_ready_for_delivery","Publish_Attempt_Count":1})
    rolling_preflight(tt)
    for key,value in (("Publish_Started_At","2026-11-29T12:00:00Z"),("Publish_Locked_By","TTD1"),("Publish_Attempt_Count",2),("Publish_Error_Message","provider timeout"),("TikTok_Draft_Publish_ID","existing")):
        bad=copy.deepcopy(tt);bad["error_messages"][key]=value
        try:rolling_preflight(bad)
        except ValueError:pass
        else:raise AssertionError("non-preinit skip admitted")
    bad=copy.deepcopy(tt);bad["output_number"]=99999
    try:rolling_preflight(bad)
    except ValueError:pass
    else:raise AssertionError("unscoped skip admitted")
    print("HISTORICAL_QUALIFICATION_SELFTEST=PASS")
PROFILES={"recT2rbKX3MF7cVFU","recF7UAn0LkMZZrWZ","recgtK8Z7eNADNtVy","recpNlNn6U6eq0M9r"}

def rolling_targets(now,tiktok_only=False):
    # Discovery is read-only and intentionally a conservative canonical subset,
    # not a claimed Home count. Each candidate receives a fresh exact-row CAS
    # and the existing full media/approval/provider/local-job checks.
    from urllib.parse import urlencode
    profiles=request("content_profiles?"+urlencode({
        "select":"id,airtable_record_id","airtable_record_id":"in.("+",".join(sorted(PROFILES))+")",
        "active":"eq.true","limit":"5"}))
    require(isinstance(profiles,list) and len(profiles)==4 and {p["airtable_record_id"] for p in profiles}==PROFILES,"rolling_profile_scope_invalid")
    by_uuid={p["id"]:p["airtable_record_id"] for p in profiles}
    require(len(by_uuid)==4 and all(re.fullmatch(r"[a-f0-9-]{36}",v) for v in by_uuid),"rolling_profile_identity_invalid")
    at=datetime.fromtimestamp(now,timezone.utc).isoformat()
    filters={
        "content_profile_id":"in.("+",".join(sorted(by_uuid))+")",
        "select":"airtable_record_id,output_number,content_profile_id,platform,scheduled_post_date",
        "review_status":"eq.Approved","output_status":"eq.Approved for Publishing",
        "publish_status":"in.(Ready to Schedule,Ready to Publish)","publish_method":"eq.Automated",
        "auto_publish_enabled":"eq.true","do_not_publish":"eq.false","published_at":"is.null",
        "platform_post_url":"is.null","platform_publish_response":"is.null",
        "test_run_id":"is.null","publish_hold_reason":"is.null",
        "or":"(publish_retry_eligible.is.null,publish_retry_eligible.eq.true)",
        "render_status":"in.(Rendered,Native Photo Route)",
        "scheduled_post_date":"lt."+datetime.fromtimestamp(now-20*60,timezone.utc).isoformat(),
        "error_messages->"+KEY:"is.null","error_messages->Studio_3096_Historical_MAE_Receipt":"is.null",
        "error_messages->SM_3159_Outage_MAE_Receipt":"is.null",
        "error_messages->Studio_Overdue_MAE_Recovery_Receipt":"is.null",
        "order":"scheduled_post_date.asc,airtable_record_id.asc","limit":"200"}
    if tiktok_only:filters["platform"]="eq.TikTok"
    # Read at most one bounded window per run, with a second read only when
    # the rotated page is empty. No full census or mutation of the selection.
    page=0 if tiktok_only else (int(now//600)%4)*200
    rows=request("platform_outputs?"+urlencode({**filters,"offset":str(page)}))
    require(isinstance(rows,list) and len(rows)<=200,"rolling_candidate_budget_exceeded")
    if not rows and page:
        rows=request("platform_outputs?"+urlencode(filters))
        require(isinstance(rows,list) and len(rows)<=200,"rolling_candidate_budget_exceeded")
    # Prevent newly missed approved outputs from waiting behind a rotating
    # set of already blocked legacy records. Wider rolling inspection budget (80),
    # unchanged mutation/admission rules and 25-minute execution time budget.
    # 40 recent slots retain at least 40 rotating archive slots.
    recent=[]
    if not tiktok_only:
        recent=request("platform_outputs?"+urlencode({**filters,
            "and":"(scheduled_post_date.gte."+datetime.fromtimestamp(now-6*3600,timezone.utc).isoformat()+")",
            "order":"scheduled_post_date.asc,airtable_record_id.asc","limit":"40"}))
        require(isinstance(recent,list) and len(recent)<=40,"rolling_recent_candidate_budget_exceeded")
    # The exact released Story is the only disabled-retry row admitted; the
    # database independently checks its complete canonical row and hold history.
    if not tiktok_only:
        story=request("platform_outputs?"+urlencode({**filters,"airtable_record_id":"eq.recoheiAMq2vG48V3","or":"(publish_retry_eligible.eq.false)","limit":"2"}))
        require(isinstance(story,list) and len(story)<=1,"released_story_identity_changed")
        brickell=request("platform_outputs?"+urlencode({**filters,"airtable_record_id":"in.("+",".join(v[0] for v in BRICKELL_RETRY_SCOPE.values())+")","or":"(publish_retry_eligible.eq.false)","limit":"4"}))
        require(isinstance(brickell,list) and len(brickell)<=3,"brickell_retry_identity_changed")
        reels=request("platform_outputs?"+urlencode({**filters,"airtable_record_id":"in.("+",".join(v[0] for v in TWO_REEL_RETRY_SCOPE.values())+")","or":"(publish_retry_eligible.eq.false)","limit":"3"}))
        require(isinstance(reels,list) and len(reels)<=2,"two_reel_retry_identity_changed")
        recent=story+brickell+reels+recent[:40-len(story)-len(brickell)-len(reels)]
    candidates=[];seen=set()
    recent_ids=set()
    for r in recent+rows:
        if r in recent:recent_ids.add(r["airtable_record_id"])
        if r["airtable_record_id"] in seen:
            # The two bounded reads can overlap; never process one ID twice.
            require(any(x["record_id"]==r["airtable_record_id"] and x["output"]==r["output_number"] and x["slot"]==r["scheduled_post_date"] and x["profile_id"]==by_uuid.get(r["content_profile_id"]) and x["platform"]==r["platform"] for x in candidates),"rolling_overlap_identity_changed")
            continue
        rid=r["airtable_record_id"]
        require(re.fullmatch(r"rec[A-Za-z0-9]{14}",rid) and rid not in seen and isinstance(r["output_number"],int) and r["output_number"]>0 and r["platform"] in {"Instagram","Facebook","YouTube","TikTok"} and r["content_profile_id"] in by_uuid and stamp(r["scheduled_post_date"])<now-20*60,"rolling_canonical_identity_invalid")
        seen.add(rid)
        candidates.append({"record_id":rid,"output":r["output_number"],"platform":r["platform"],"profile_id":by_uuid[r["content_profile_id"]],"slot":r["scheduled_post_date"]})
    # Rotate the bounded worklist so an irreparable early row cannot starve later ones.
    return rolling_worklist(candidates,recent_ids,now,tiktok_only),at

def rolling_worklist(candidates,recent_ids,now,tiktok_only=False):
    if tiktok_only:return candidates[:50]
    recent=[c for c in candidates if c["record_id"] in recent_ids][:40]
    prioritized={c["record_id"] for c in recent}
    archive=[c for c in candidates if c["record_id"] not in prioritized]
    offset=(int(now//600)*79)%len(archive) if archive else 0
    return (recent+archive[offset:]+archive[:offset])[:80]

def rolling_preflight(r):
    b=r.get("error_messages") or {}
    stage=str(b.get("Publish_Error_Stage") or "")
    detail=" ".join(str(b.get(k) or "") for k in ("Publish_Error_Message","IG_Carousel_Error_Message","Studio_Publish_Dispatch_Note","Publish_Error_Stage"))
    # #3466: exact pre-init skip signature. TTD1 checks readiness before
    # acquiring a publish lock or calling the provider. Retain every original
    # skip/dispatch stamp; the existing full media and local-job audit still
    # applies, and the Worker must independently prove the first-send fence.
    skip_ids={10949,11114,11123,11147,11168,11174,11184,11273,11290,11297,11300,11350,11356,11362}
    preinit_skip=(r.get("output_number") in skip_ids and r.get("platform")=="TikTok"
        and r.get("platform_output_type")=="TikTok Video" and stage=="RESCUE_SKIP"
        and b.get("Publish_Error_Message") in {"skipped: tiktok_draft_not_ready_for_delivery","reconcile: skipped: tiktok_draft_not_ready_for_delivery"}
        and str(b.get("Publish_Attempt_Count"))=="1" and not r.get("tiktok_draft_status")
        and not b.get("TikTok_Draft_Status") and not any(b.get(k) for k in
          ("Publish_Started_At","Publish_Locked_At","Publish_Locked_By","TikTok_Draft_Publish_ID","TikTok_Draft_Response_JSON","TikTok_Draft_Last_Checked_At","TikTok_Draft_Poll_Attempt_Count","TikTok_Draft_Delivered_At","TikTok_Draft_Email_Sent_At")))
    require(not re.search(r"image_url is required|slide-set mismatch",detail,re.I) and
        (preinit_skip or legacy_fb_sentinel(r) or (not re.search(r"skipped:",detail,re.I) and stage not in {"RESCUE_SKIP","FACEBOOK_STORY_RATE_LIMIT_368","FBS3_RATE_LIMIT","FB_GRAPH_RATE_LIMIT"})),"rolling_existing_error_or_cooldown")
    require(str(b.get("Manual_Completion_Status") or "").lower() not in {"required","published","posted","completed"} and not b.get("Manual_Published_URL"),"rolling_manual_completion")
    require(not any(b.get(k) for k in ("Studio_3096_Historical_MAE_Receipt","SM_3159_Outage_MAE_Receipt","Studio_Overdue_MAE_Recovery_Receipt")),"rolling_prior_reservation")
    # Waiting for Schedule and Ready for Assets are ordinary pre-initialization
    # states, not evidence of a sent draft. Keep all positive handoff evidence
    # excluded independently of status and never infer non-delivery from a blank ID.
    if r.get("platform")=="TikTok":
        initial={"","waiting for schedule","ready for assets","not started","ready","ready to schedule","not ready"}
        require(all(str(v or "").strip().lower() in initial for v in (r.get("tiktok_draft_status"),b.get("TikTok_Draft_Status"))),"rolling_tiktok_handoff_requires_reconciliation")
        require(not any(b.get(k) for k in ("TikTok_Draft_Publish_ID","TikTok_Draft_Response_JSON","TikTok_Draft_Delivered_At","TikTok_Draft_Email_Sent_At","TikTok_Draft_Last_Checked_At","TikTok_Draft_Poll_Attempt_Count")),"rolling_tiktok_existing_handoff_requires_reconciliation")

def bootstrap_port():
    # Ops deliberately clears its own PORT. A present-but-empty value must not
    # reach config.load_settings(), which parses it as an integer.
    if not os.getenv("PORT", "").strip():
        os.environ["PORT"] = "3350"

def main(args):
    selftest()
    from dotenv import load_dotenv
    load_dotenv(BASE/".env",override=False);bootstrap_port();sys.path.insert(0,str(BASE))
    require(os.environ["SUPABASE_URL"].rstrip("/")==PROJECT,"wrong_canonical_project")
    from integrations.google_drive import GoogleDriveClient
    from studio_produce.workload_governor import enabled,resource_slot,recovery_read_only_active,circuit_open
    require(enabled() and not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
    import requests
    h=requests.get("http://127.0.0.1:3350/health",timeout=15).json()
    require(h.get("ok") is True and h.get("studio_write_source")=="supabase" and h.get("studio_runner_output_read_source")=="supabase","canonical_runner_unverified")
    manifest=json.loads(Path(args.manifest).read_text(encoding="utf-8"))
    require(manifest["schema"]=="3096-historical-backlog-inventory-v1" and manifest["owner_authorization_comment"]==7264651050,"owner_scope_invalid")
    require(not args.tiktok_only or args.rolling,"tiktok_only_requires_rolling_scope")
    scope=manifest["targets"]
    observed_at=None
    if args.rolling:
        require(args.offset==0 and not args.outputs,"rolling_scope_cannot_be_overridden")
        scope,observed_at=rolling_targets(stamp(qualification_clock()),args.tiktok_only)
    if args.outputs:
        require(args.offset==0 and re.fullmatch(r"[0-9]+(?:,[0-9]+)*",args.outputs) is not None,"invalid_exact_output_scope")
        requested=[int(v) for v in args.outputs.split(",")]
        require(0<len(requested)<=50 and len(set(requested))==len(requested) and set(requested)<={t["output"] for t in scope},"output_scope_not_in_frozen_inventory")
        scope=[t for t in scope if t["output"] in requested]
    batch_limit=80 if args.rolling and not args.tiktok_only else 50
    targets=scope[args.offset:args.offset+batch_limit];require((args.rolling or len(targets)>0) and len(targets)<=batch_limit,"bounded_batch_required")
    # Retained local ledgers are loaded ONCE. Missing historical rows are inconclusive;
    # any positive match is excluded rather than retried, even if an old job failed.
    jobs=[]
    for path in list((Path.cwd()/"Services").glob("*/service/data/*jobs*.json"))[:64]:
        require(path.stat().st_size<=32*1024*1024,"jobstore_size_budget")
        data=json.loads(path.read_text(encoding="utf-8-sig"));require(isinstance(data,list),"jobstore_shape_unverified");jobs.extend(data)
    require(len(jobs)<=100000,"jobstore_row_budget")
    def matched(value,rid):
        if isinstance(value,str):return rid in value
        if isinstance(value,dict):return any(matched(v,rid) for v in value.values())
        if isinstance(value,list):return any(matched(v,rid) for v in value)
        return False
    outcomes=[];g=GoogleDriveClient();started=time.monotonic()
    with resource_slot("recovery_media_stage",key="issue3096-historical-qualification",limit=1,wait_seconds=0):
        for t in targets:
            if time.monotonic()-started>1500:break
            result={"output":t["output"],"record_id":t["record_id"],"qualified":False};mutation_entered=False
            try:
                require(not recovery_read_only_active() and not circuit_open(),"governor_unavailable")
                r=one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
                p=one("content_profiles",{"id":"eq."+r["content_profile_id"]},"id,airtable_record_id")
                approved=preflight(r,t,p["airtable_record_id"],stamp(qualification_clock()))
                if args.rolling:rolling_preflight(r)
                require(not any(matched(j,t["record_id"]) for j in jobs),"local_provider_operation_requires_reconciliation")
                parent=one("content_items",{"id":"eq."+r["content_item_id"]},"id,airtable_record_id,extras")
                require(r.get("content_item_airtable_id")==parent["airtable_record_id"],"original_parent_identity_changed")
                hashes=gallery(r,g,p["airtable_record_id"]) if r["render_status"]=="Native Photo Route" else video(r,parent,g,approved)
                review=reviewed_media(r)
                if released_story_retry(r):require(hashes==[r["error_messages"]["Studio_3096_Released_Music_Resolution_v1"]["proof"]["final_sha256"]],"released_story_original_bytes_changed")
                if brickell_released_retry(r):require(hashes==[r["error_messages"]["Studio_3096_Brickell_Repair_Proof_v1"]["sha256"]],"brickell_reviewed_bytes_changed")
                if two_reel_released_retry(r):require(hashes==[r["error_messages"]["Studio_3096_Two_Reel_Repair_Proof_v1"]["sha256"]],"two_reel_reviewed_bytes_changed")
                if review:require(hashes==review["media_sha256"],"owner_reviewed_media_bytes_changed")
                proof={"version":"3096-historical-qualification-v1","authorization_comment":"7264651050",
                  "output_record_id":r["airtable_record_id"],"profile_record_id":p["airtable_record_id"],
                  "historical_nonpublication_proved":False,"provider_disposition":"no_known_success_or_active_operation",
                  "source_commit":args.commit,"workflow_run":args.run,"checked_at":qualification_clock(),"original_scheduled_at":r["scheduled_post_date"],
                  "original_approval_at":approved,"media":{k:r[k] for k in MEDIA},"original_history":r["error_messages"],
                  "technical":{"original_approved_revision":review is None,"owner_reviewed_repair":review,"full_decode":True,"geometry_duration_audio":True,"source_ownership":True,"sha256":hashes}}
                if chicago_story_as_is(r):
                    proof["technical"]["owner_accepted_original_duration"]={"comment":"7440324747","accepted_seconds":5,"original_plan_seconds":10,"media_unchanged":True}
                if legacy_fb_sentinel(r,p["airtable_record_id"]):
                    proof["legacy_fb_sentinel"]=dict(LEGACY_FB_SENTINEL_EVIDENCE)
                if args.rolling:
                    require(stamp(r["scheduled_post_date"])<stamp(observed_at),"rolling_original_slot_changed")
                    proof.update({"scope_source":"rolling_canonical_overdue","scope_observed_at":observed_at})
                latest=one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
                require(all(latest.get(k)==r.get(k) for k in CAS),"canonical_revision_changed")
                if args.qualify:
                    mutation_entered=True
                    rows=request("rpc/studio_3096_historical_qualify",{"p_expected":{k:r[k] for k in CAS},"p_evidence":proof})
                    require(isinstance(rows,list) and len(rows)==1 and rows[0]["id"]==r["id"],"qualification_cas_not_verified")
                    after=one("platform_outputs",{"airtable_record_id":"eq."+t["record_id"]})
                    require(after["error_messages"].get(KEY)==proof and all(after.get(k)==r.get(k) for k in CAS if k not in {"updated_at","error_messages"}),"qualification_readback_failed")
                result.update({"qualified":True,"evidence_committed":args.qualify,"sha256":hashes,"reason":"original_approved_media_verified"})
            except ValueError as e:
                result["reason"]=str(e)
                if str(e).startswith("qualification_"):outcomes.append(result);break
            except Exception as e:
                result["reason"]="bounded_verification_failed_"+type(e).__name__
                # Never continue or retry an accepted/ambiguous evidence mutation.
                if mutation_entered:
                    outcomes.append(result);break
            outcomes.append(result)
    print("ISSUE3096_HISTORICAL_QUALIFICATION="+json.dumps({"checked_at":iso(),"offset":args.offset,"outcomes":outcomes,
      "schedule_writes":0,"provider_publish_writes":0},separators=(",",":")))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--self-test",action="store_true");p.add_argument("--manifest");p.add_argument("--offset",type=int,choices=list(range(0,1000,50)),default=0)
    p.add_argument("--commit");p.add_argument("--run");p.add_argument("--outputs");p.add_argument("--rolling",action="store_true");p.add_argument("--tiktok-only",action="store_true");p.add_argument("--qualify",action="store_true");a=p.parse_args()
    if a.self_test:selftest()
    else:
        require(bool(re.fullmatch(r"[a-f0-9]{40}",a.commit or "")) and bool(re.fullmatch(r"[0-9]+",a.run or "")),"immutable_main_identity_required")
        main(a)


