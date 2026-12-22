"""Independent actual-byte corrective media QA. No production credentials.

A protected main manifest binds every request to one current renderer job.
Technical inspection does not infer creative approval. A later reviewed
manifest may transport actual independent visual/listening observations.
"""
import hashlib
import json
import math
import pathlib
import re
import subprocess

REC = re.compile(r"rec[A-Za-z0-9]{14}")
JOB = re.compile(r"job-[0-9]{14}-[a-f0-9]{8}(?:-[a-f0-9]{32})?")
UUID = re.compile(r"[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")
SHA = re.compile(r"[a-f0-9]{64}")
BASELINES = {
    "recXlCf1u9NOY5TRK": "job-20261122034621-5ec6d85a",
    "rec41qXdPgUTOF3p9": "job-20261122042645-03be763f",
    "rec85K1JEs728lA8s": "job-20261122042808-14781746",
}
EVIDENCE = pathlib.Path("evidence-2593-agent")


def matches(pattern, value):
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def validate_media_manifest(data):
    media = data.get("media", [])
    reviews = data.get("creative_reviews", [])
    if set(data) - {"request_id", "media", "creative_reviews"}:
        raise ValueError("Media evidence requests cannot mix unrelated QA actions")
    if not isinstance(media, list) or not isinstance(reviews, list) or not 1 <= len(media)+len(reviews) <= 3 or (media and reviews):
        raise ValueError("Choose one bounded technical or independent creative evidence request")
    seen = set()
    for x in media + reviews:
        if not isinstance(x, dict) or not matches(REC, x.get("record_id")) or not matches(JOB, x.get("job_id")) or x["record_id"] in seen:
            raise ValueError("Exact unique corrective output/job required")
        seen.add(x["record_id"])
    for x in media:
        if set(x) != {"record_id", "job_id", "revision_id"}:
            raise ValueError("Unexpected media observation fields")
        if x["revision_id"] is None:
            if BASELINES.get(x["record_id"]) != x["job_id"]:
                raise ValueError("Only known incident baseline may omit revision")
        elif not matches(UUID, x["revision_id"]):
            raise ValueError("Exact corrective revision required")
    fields = {"record_id", "job_id", "revision_id", "sha256", "technical_run_id",
              "assessment_method", "audio_verified", "visual_verified",
              "source_order_verified", "watermark_verified", "audio_notes",
              "visual_notes", "evidence_reference"}
    for x in reviews:
        if set(x) != fields or not matches(UUID, x["revision_id"]) or not matches(SHA, x["sha256"]):
            raise ValueError("Exact reviewed creative observation required")
        run = x["technical_run_id"]
        if not isinstance(run, str) or not re.fullmatch(r"[0-9]{1,20}", run):
            raise ValueError("Prior independent technical run required")
        if x["evidence_reference"] != "https://github.com/jtl6713/SM-Pipeline-V2/actions/runs/"+run:
            raise ValueError("Evidence must reference exact protected technical run")
        if x["assessment_method"] != "reviewed_actual_audio_visual_inspection" or not all(x[k] is True for k in
                ("audio_verified", "visual_verified", "source_order_verified", "watermark_verified")):
            raise ValueError("Actual independent visual and listening review is required")
        if not all(isinstance(x[k], str) and 20 <= len(x[k].strip()) <= 1500 for k in ("audio_notes", "visual_notes")):
            raise ValueError("Specific independent inspection notes required")
    return data


def command(args, timeout=90):
    result = subprocess.run(args, capture_output=True, timeout=timeout, check=False)
    if result.returncode:
        raise RuntimeError("Independent media probe failed: "+args[0])
    return result


def inspect_video(path, identity):
    probe = json.loads(command(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(path)]).stdout)
    video = [s for s in probe.get("streams",[]) if s.get("codec_type")=="video"]
    audio = [s for s in probe.get("streams",[]) if s.get("codec_type")=="audio"]
    # Complete decoding is independent of the producer's receipt. No partial
    # stream or thumbnail is sufficient. Save diagnostics for reviewer.
    if len(video)!=1 or len(audio)!=1 or video[0].get("width")!=1080 or video[0].get("height")!=1920:
        raise RuntimeError("Expected exact vertical video and one audio stream")
    command(["ffmpeg","-v","error","-xerror","-i",str(path),"-map","0:v:0","-map","0:a:0","-f","null","-"])
    result = command(["ffmpeg","-hide_banner","-nostats","-i",str(path),"-map","0:a:0","-af",
                      "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json","-f","null","-"])
    blocks = [json.loads(b) for b in re.findall(r"\{[^{}]*\}",result.stderr.decode("utf-8","replace"),re.S) if '"input_i"' in b]
    if len(blocks)!=1:
        raise RuntimeError("Independent loudness measurement missing")
    loudness = blocks[0]
    i, peak = float(loudness["input_i"]), float(loudness["input_tp"])
    duration = float(probe["format"]["duration"])
    path.with_suffix(".probe.json").write_text(json.dumps(probe,indent=2))
    path.with_suffix(".loudness.json").write_text(json.dumps(loudness,indent=2))
    command(["ffmpeg","-v","error","-i",str(path),"-vf","fps=1/3,scale=240:-2,tile=5x2",
             "-frames:v","1","-y",str(path.with_suffix(".contact.png"))])
    observation = {"revision_id":identity["revision_id"],"job_id":identity["job_id"],
        "sha256":hashlib.sha256(path.read_bytes()).hexdigest(),"size_bytes":path.stat().st_size,
        "decode_ok":True,"audio_streams":len(audio),"width":1080,"height":1920,
        "duration_seconds":duration,"integrated_lufs":i if math.isfinite(i) else None,
        "true_peak_db":peak if math.isfinite(peak) else None}
    # -24 LUFS is the conservative #2593 corrective screen, not a generic
    # standard for every creative. A technical pass never asserts music
    # licensing, intelligibility, watermark count or visual relevance.
    passed = math.isfinite(i) and -24 <= i <= 0 and math.isfinite(peak) and -100 <= peak <= 0 and math.isfinite(duration) and duration>0
    path.with_suffix(".technical.json").write_text(json.dumps({"observation":observation,"technical_pass":passed,
        "creative_approval":False,"publishing_authorized":False},indent=2))
    return observation, passed


def safe_failure_detail(error):
    """Report only fixed protocol diagnostics, never exception/response data."""
    message = str(error)
    fixed = {
        "Canonical renderer identity changed": "identity_mismatch",
        "Exact preview digest conflict": "preview_digest_mismatch",
        "Canonical artifact digest conflict": "canonical_digest_mismatch",
        "Canonical revision changed during playback download": "revision_changed",
        "Independent media transport unverified": "preview_transport_unverified",
        "Independent media length conflict": "preview_length_mismatch",
        "Independent media transport unavailable": "preview_transport_unavailable",
        "QA response transport unverified": "identity_transport_unverified",
        "QA response unverified": "identity_response_unverified",
        "QA endpoint unavailable after bounded retry": "endpoint_retry_exhausted",
        "Expected exact vertical video and one audio stream": "stream_shape_mismatch",
        "Independent loudness measurement missing": "loudness_missing",
        "Independent media probe failed: ffprobe": "ffprobe_failed",
        "Independent media probe failed: ffmpeg": "ffmpeg_failed",
    }
    if message in fixed:
        return fixed[message]
    match = re.fullmatch(r"QA endpoint rejected request: HTTP ([1-5][0-9]{2}) \(transport=(verified|unverified)\)(?: \((encoding|header|identity|key_service(?:_network|_payload|_http_(?:[1-5][0-9]{2}|unknown))?|key_selection|signature)\))?", message)
    if match:
        return "_".join(part for part in ("http", *match.groups()) if part)
    preview = re.fullmatch(r"Independent media preview HTTP ([1-5][0-9]{2}) (unclassified|qa_preview_(?:identity_missing|length_invalid|body_missing|read_failed|digest_mismatch)|exact_preview_(?:size_unverified|bytes_unavailable)|preview_hash_does_not_match_render_receipt|preview_revision_changed_during_verification)(?: \(transport=(verified|unverified)\))?", message)
    if preview:
        return "preview_http_"+preview.group(1)+"_"+preview.group(2)+("_"+preview.group(3) if preview.group(3) else "")
    return "unclassified"


def run_media_manifest(data, call, download):
    validate_media_manifest(data)
    EVIDENCE.mkdir(exist_ok=True)
    failures = 0
    for x in data.get("media",[]):
        rid = x["record_id"]
        base = "corrective-media/"+rid+"/"
        phase = "identity_before"
        try:
            before = call(base+"identity")["identity"]
            if before.get("output_record_id")!=rid or before.get("job_id")!=x["job_id"] or before.get("revision_id")!=x["revision_id"]:
                raise RuntimeError("Canonical renderer identity changed")
            phase = "preview_download"
            content, sha = download(base+"preview")
            phase = "preview_digest"
            if len(content)<=1000 or len(content)>32*1024*1024 or hashlib.sha256(content).hexdigest()!=sha:
                raise RuntimeError("Exact preview digest conflict")
            if before.get("sha256") is not None and (before["sha256"]!=sha or before["size_bytes"]!=len(content)):
                raise RuntimeError("Canonical artifact digest conflict")
            phase = "identity_after"
            after = call(base+"identity")["identity"]
            if before!=after:
                raise RuntimeError("Canonical revision changed during playback download")
            path = EVIDENCE/(rid+".mp4")
            path.write_bytes(content)
            path.with_suffix(".identity.json").write_text(json.dumps(before,indent=2))
            phase = "decode_and_measure"
            observation, passed = inspect_video(path,before)
            print("Independent technical screen",rid,"PASS" if passed else "FAIL",flush=True)
            if not passed:
                failures += 1
                continue
            if x["revision_id"] is not None:
                phase = "technical_receipt"
                prior = before.get("technical_qa")
                if prior:
                    if any(prior.get(k)!=v for k,v in observation.items()):
                        raise RuntimeError("Existing technical receipt differs from exact observation")
                    receipt = prior
                else:
                    receipt = call(base+"observation",observation)["receipt"]
                if any(receipt.get(k)!=v for k,v in observation.items()) or receipt.get("actor")!="service:studio-quality-agent" or receipt.get("publishing_authorized") is not False:
                    raise RuntimeError("Independent technical receipt readback unverified")
                path.with_suffix(".receipt.json").write_text(json.dumps(receipt,indent=2))
        except Exception as e:
            # Avoid exception text containing a private URL, token or response.
            print("Independent media observation failed",rid,phase,safe_failure_detail(e),type(e).__name__,flush=True)
            failures += 1
    for x in data.get("creative_reviews",[]):
        rid = x["record_id"]
        base = "corrective-media/"+rid+"/"
        before = call(base+"identity")["identity"]
        if before.get("job_id")!=x["job_id"] or before.get("revision_id")!=x["revision_id"] or before.get("sha256")!=x["sha256"] or before.get("technical_qa",{}).get("github_run_id")!=x["technical_run_id"]:
            raise RuntimeError("Creative observation does not reference current technical proof")
        body = {k:v for k,v in x.items() if k!="record_id"}
        prior = before.get("creative_qa")
        if prior:
            if any(prior.get(k)!=v for k,v in body.items()):
                raise RuntimeError("Existing independent creative observation differs")
            receipt = prior
        else:
            receipt = call(base+"creative-observation",body)["receipt"]
        if any(receipt.get(k)!=v for k,v in body.items()) or receipt.get("actor")!="service:studio-quality-agent" or receipt.get("publishing_authorized") is not False:
            raise RuntimeError("Creative observation readback unverified")
        (EVIDENCE/(rid+".creative-receipt.json")).write_text(json.dumps(receipt,indent=2))
        print("Reviewed independent creative observation recorded",rid,flush=True)
    if failures:
        raise RuntimeError("Independent technical failures: "+str(failures))
