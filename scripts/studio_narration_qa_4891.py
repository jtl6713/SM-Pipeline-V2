"""Exact #4891 manifest runner via the existing signed Quality Agent lane.
No database credentials. Technical decode never supplies creative approval.
Creative review requires a separate reviewed main manifest of actual playback,
visual/source/brand/location and copy inspection, plus exact copy digests.
"""
import hashlib
import json
import pathlib
import re
try:
    from .studio_corrective_qa import inspect_video, safe_failure_detail
except ImportError:
    from studio_corrective_qa import inspect_video, safe_failure_detail

RECORDS={"recnRiEibzoPjGorD","reclzyAJvjBppnBeQ","recHsXbr3d6Hf9XBH","recCVgxxVgphRfGED",
 "recd8QxtBZwt8BI6F","recyvYL3VEw8h7BIT","recAmnTDNQLWrGXIQ","recvrFCBp7mEiwP6k","recjgrQMUF6hq7vQU"}
UUID=r"[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}"
JOB=r"job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}"
SHA=r"[a-f0-9]{64}"
BASE={"record_id","revision_id","job_id"}
FLAGS={"audio_verified","visual_verified","source_order_verified","watermark_verified","caption_verified","location_verified"}
NOTES={"audio_notes","visual_notes","caption_notes"}
CREATIVE=BASE|FLAGS|NOTES|{"sha256","technical_run_id","assessment_method","evidence_reference","intent_sha256"}
EVIDENCE=pathlib.Path("evidence-4891-agent")

def matches(p,v): return isinstance(v,str) and re.fullmatch(p,v) is not None

def validate_narration_manifest(data):
    if set(data)-{"request_id","narration_media","narration_creative_reviews"}:
        raise ValueError("Unrelated QA fields")
    media=data.get("narration_media",[]); creative=data.get("narration_creative_reviews",[])
    if not isinstance(media,list) or not isinstance(creative,list) or not 1<=len(media)+len(creative)<=3 or (media and creative):
        raise ValueError("Choose 1–3 exact technical or creative observations")
    seen=set()
    for row in media+creative:
        if (not isinstance(row,dict) or row.get("record_id") not in RECORDS or row["record_id"] in seen
                or not matches(UUID,row.get("revision_id")) or not matches(JOB,row.get("job_id"))):
            raise ValueError("Exact unique narration output/job/revision required")
        seen.add(row["record_id"])
    for row in media:
        if set(row)!=BASE: raise ValueError("Unexpected technical observation fields")
    for row in creative:
        if (set(row)!=CREATIVE or not matches(SHA,row["sha256"]) or not matches(r"[0-9]{1,20}",row["technical_run_id"])
                or row["assessment_method"]!="reviewed_actual_audio_visual_and_copy_inspection"
                or row["evidence_reference"]!="https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/"+row["technical_run_id"]
                or not all(row[k] is True for k in FLAGS) or not all(isinstance(row[k],str) and 20<=len(row[k].strip())<=1500 for k in NOTES)
                or not isinstance(row["intent_sha256"],dict) or set(row["intent_sha256"])!={"caption","hashtags","narration"}
                or not all(matches(SHA,v) for v in row["intent_sha256"].values())):
            raise ValueError("Exact independently observed narration/copy evidence required")
    return data

def run_narration_manifest(data,call,download):
    validate_narration_manifest(data)
    EVIDENCE.mkdir(exist_ok=True)
    for x in data.get("narration_media",[]):
        rid=x["record_id"]; base="narration-4891/"+rid+"/"+x["revision_id"]+"/"
        try:
            identity=call(base+"identity")["identity"]
            if any(identity.get(k)!=x[k] for k in ("revision_id","job_id")) or identity.get("output_record_id")!=rid:
                raise RuntimeError("Canonical renderer identity changed")
            content,sha=download(base+"preview")
            if not 1000<len(content)<=32*1024*1024 or sha!=identity["sha256"] or len(content)!=identity["size_bytes"] or hashlib.sha256(content).hexdigest()!=sha:
                raise RuntimeError("Exact preview digest conflict")
            path=EVIDENCE/(rid+".mp4"); path.write_bytes(content)
            observation,passed=inspect_video(path,identity)
            if not passed: raise RuntimeError("Technical decode or loudness screen failed")
            result=call(base+"observation",observation)
            receipt=result["receipt"]
            if any(receipt.get(k)!=v for k,v in observation.items()) or receipt.get("actor")!="service:studio-quality-agent" or result.get("publishing_authorized") is not False:
                raise RuntimeError("Independent technical receipt readback unverified")
            print("Independent narration technical QA",rid,"PASS",flush=True)
        except Exception as e:
            print("Independent narration QA failed",rid,safe_failure_detail(e),type(e).__name__,flush=True)
            raise RuntimeError("Exact narration technical QA incomplete") from None
    for x in data.get("narration_creative_reviews",[]):
        rid=x["record_id"]; base="narration-4891/"+rid+"/"+x["revision_id"]+"/"
        # The reviewed manifest pins the actual independent playback findings
        # and exact social caption/narration hashes. The Worker checks these
        # against current canonical receipt and atomically returns to Factory.
        result=call(base+"creative-observation",{k:v for k,v in x.items() if k!="record_id"})
        if result.get("factory_verified") is not True or result.get("human_review_required") is not True or result.get("publishing_authorized") is not False:
            raise RuntimeError("Exact Factory readback unverified")
        print("Independent narration creative QA and Factory readback",rid,"PASS (held)",flush=True)
