"""List, or resume once each, producer jobs that the Runner itself parked (#4874).

The Runner parks a job after eight turns without progress and then waits for an
explicit resume. `list` is read-only. `resume` sends one call per named request
to the Runner's own resume endpoint, which requeues the ORIGINAL job at its
checkpoint. The Runner keeps its own claim checks, so a render or voiceover that
already started is never started twice; it parks again if it cannot continue.

`queue` is read-only. It shows running and queued jobs, the Runner's admission
state, and compares two ways of counting unfinished posts for the intake limit.
`explain` is read-only. It takes output ids whose render was claimed but never
attached, and names the first check that keeps the Runner from continuing.
`voiceovers` is read-only. It takes Story output ids and says whether ElevenLabs
history holds the voiceover their earlier attempt asked for. It makes no audio.

It never edits the queue, Supabase, media, holds, approvals or schedules, and
never repeats a POST.
"""
import hashlib, json, os, re, sys, sqlite3, time
from pathlib import Path

RUNNER = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
PROJECT = "https://vkwvscgisqsbuwagdvtb.supabase.co"
LOCAL = "http://127.0.0.1:3350"
RENDERER = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\Remotion_Renderer")
REQUEST = re.compile(r"rec[A-Za-z0-9]{14}")
MAX_RESUME = 6
FENCES = {"database_circuit", "database_probe", "maintenance", "admission_paused", "preparation_owned"}
STOPPED = {"", "done", "blocked", "escalated", "failed", "error", "cancelled"}


def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def request_ids(raw):
    ids = [x for x in raw.split(",") if x]
    need(1 <= len(ids) <= MAX_RESUME and len(set(ids)) == len(ids)
         and all(REQUEST.fullmatch(x) for x in ids), "scope")
    return ids


def queue_state(row, minimum):
    """Only a job the Runner itself parked, with no owner, may be resumed."""
    if row is None:
        return "not_in_queue"
    state, token, lease, yields = row
    if state in ("queued", "running"):
        return "already_" + state
    if state != "paused":
        return "not_parked"
    return "parked" if token is None and lease is None and yields >= minimum else "parked_by_someone_else"


def job_state(job):
    """The original job must still be at a working step, with no error or pause."""
    if not re.fullmatch(r"spj-[0-9a-f]{12}", str(job.get("job_id") or "")):
        return "no_job"
    if job.get("error"):
        return "job_error"
    if job.get("paused"):
        return "job_paused"
    return "job_stopped" if str(job.get("step") or "") in STOPPED else "ready"


def canonical(value):
    """The renderer's own payload digest form (selected-photo-render-admission.js)."""
    if isinstance(value, dict):
        return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + canonical(value[k]) for k in sorted(value)) + "}"
    if isinstance(value, list):
        return "[" + ",".join(canonical(x) for x in value) + "]"
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return json.dumps(value, ensure_ascii=False)


def receipt(root, folder, key):
    path = root / folder / (hashlib.sha256(key.encode()).hexdigest() + ".json")
    if not path.is_file() or path.is_symlink() or path.stat().st_size > 4096:
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def explain(client, oid, root, health):
    """Repeat the Runner's reconcile checks without sending anything."""
    from r4.processor import render_snapshot_identity
    from render.fields import field_str
    from studio_produce import selected_photo_r4_launch as launch
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    from studio_produce.selected_photo_render import KEY, current_render_identity, render_identity_error
    row = client.get_record(PLATFORM_OUTPUTS_TABLE, oid)
    snap = row.get("_selected_photo_output_snapshot") or {}
    claim, props = launch.launch_claim(row), snap.get("remotion_props") or {}
    marker = props.get(launch.ADMISSION) or {}
    claim = claim if isinstance(claim, dict) else {}
    identity, now = None, render_snapshot_identity(row)
    try:
        identity = current_render_identity(client, row)
        problem = render_identity_error(client, row, identity, require_saved=True)
    except Exception as exc:
        problem = type(exc).__name__
    cid = str(claim.get("claim_id") or "")
    body = {**{k: v for k, v in props.items() if k not in {KEY, launch.ADMISSION}}, "artifactLifecycle": 1}
    ledger = receipt(root, "selected-photo-render-admission-v1", cid) if cid else None
    job = (ledger or {}).get("jobId")
    end = receipt(root, "selected-photo-terminal-journal-v1", job) if job else None
    live = [x.get("status") for x in health.get("remotionJobs") or [] if job and x.get("jobId") == job]
    return {"output": oid, "attached": bool(field_str(row, "Remotion_Job_ID")), "state": str(claim.get("state")),
            "claim_matches": bool(cid) and marker.get("claim_id") == cid,
            "identity_matches": bool(identity) and claim.get("identity") == identity,
            "identity_problem": re.sub(r"[^A-Za-z0-9_ ]", " ", str(problem or "none"))[:90],
            "package_unchanged": marker.get("snapshot_sha256") == launch.snapshot_digest(now),
            "package_filled": ",".join(str(i) for i, v in enumerate(now) if v),
            "renderer_ready": health.get("ok") is True and health.get("selectedPhotoAdmissionV1") is True,
            "receipt": bool(ledger),
            "payload_unchanged": bool(ledger) and ledger.get("digest") == hashlib.sha256(canonical(body).encode()).hexdigest(),
            "attempts": sum(bool(ledger and receipt(root, "selected-photo-render-admission-v1", f"execution-v1:{cid}:attempt-{n}")) for n in (1, 2, 3)),
            "render_started": bool(ledger and receipt(root, "selected-photo-render-admission-v1", f"execution-v1:{cid}:render-start")),
            "finished": str((end or {}).get("status") or "no_record"), "live": str(live[0]) if live else "not_listed"}


INTAKE = ("platform_outputs?select=id,parent:content_items!inner(producer:production_requests!content_items_production_request_id_fkey!inner(id))"
          "{filter}&test_run_id=is.null&do_not_publish=eq.false&published_at=is.null&platform_post_url=is.null"
          "&output_status=eq.In%20Production&limit=300")


def intake_filters(since):
    """The live filter, and the corrected one that also reads the job's own clock."""
    stamp = since.replace(":", "%3A")
    return {"by_row": "&parent.producer.updated_at=gte." + stamp,
            "by_row_or_job": f"&parent.producer.or=(updated_at.gte.{stamp},production_job->>updated_at.gte.{stamp})",
            "impossible": "&parent.producer.or=(updated_at.gte.2099-01-01T00%3A00%3A00Z,production_job->>updated_at.gte.2099-01-01T00%3A00%3A00Z)"}


def history_summary(items, text, voice, model, start, end):
    """Count exact takes of this sentence, and those made during the attempt."""
    same = [x for x in items if x.get("text") == text and x.get("voice_id") == voice and x.get("model_id") == model]
    return {"takes": len(same), "takes_in_attempt": sum(start - 60 <= int(x.get("date_unix") or 0) <= end + 300 for x in same)}


def history_search_summary(items, text, voice, model, start, end):
    """Report exact candidate identities separately from merely matching words."""
    in_window = [x for x in items if x.get("text") == text
                 and isinstance(x.get("date_unix"), (int, float))
                 and start - 60 <= x["date_unix"] <= end + 300]
    exact = [x for x in in_window if x.get("voice_id") == voice
             and x.get("model_id") == model and x.get("source") == "TTS"]
    ids = {x["history_item_id"] for x in exact
           if isinstance(x.get("history_item_id"), str)
           and re.fullmatch(r"[A-Za-z0-9_-]{8,128}", x["history_item_id"])}
    return {"search_text_in_attempt": len(in_window),
            "search_voice_in_attempt": sum(x.get("voice_id") == voice for x in in_window),
            "search_model_in_attempt": sum(x.get("model_id") == model for x in in_window),
            "search_source_in_attempt": sum(x.get("source") == "TTS" for x in in_window),
            "search_exact_in_attempt": len(exact),
            "search_unique_exact_ids": len(ids)}


def preclaim_story_candidate(page, text, voice, model, start):
    """A separately auditable prior take, never the receipt for a later claim."""
    if not isinstance(page, dict) or page.get("has_more") is not False:
        return {"preclaim_complete": False, "preclaim_exact_candidates": 0}, None
    history = page.get("history")
    if not isinstance(history, list) or len(history) > 20:
        return {"preclaim_complete": False, "preclaim_exact_candidates": 0}, None
    matches = [x for x in history if isinstance(x, dict) and x.get("text") == text
               and x.get("voice_id") == voice and x.get("model_id") == model
               and x.get("source") == "TTS" and type(x.get("date_unix")) is int
               and start - 600 <= x["date_unix"] < start - 60]
    out = {"preclaim_complete": True, "preclaim_exact_candidates": len(matches),
           "preclaim_is_claim_receipt": False}
    if len(matches) != 1:
        return out, None
    take = matches[0]
    if not all(isinstance(take.get(k), str) and re.fullmatch(r"[A-Za-z0-9_-]{8,128}", take[k])
               for k in ("history_item_id", "request_id")):
        return {**out, "preclaim_identity_verified": False}, None
    return {**out, "preclaim_identity_verified": True,
            "preclaim_provider_created_unix": take["date_unix"],
            "preclaim_milliseconds_before_claim": round((start - take["date_unix"]) * 1000)}, take


def preclaim_metadata_readback(session, head, text, voice, model, start):
    """One exact ten-minute GET, plus bounded GET of the unique prior original.
    No claim settlement and no audio generation or storage writes.
    """
    base = "https://api.elevenlabs.io/v1/history"
    response = session.get(base, headers=head, timeout=(5, 20), allow_redirects=False,
                           params={"page_size": 20, "voice_id": voice, "model_id": model,
                                   "source": "TTS", "search": text,
                                   "date_after_unix": int(start) - 600,
                                   "date_before_unix": int(start) - 60})
    if response.status_code != 200:
        return {"preclaim_history_http": response.status_code, "preclaim_complete": False}
    out, take = preclaim_story_candidate(response.json(), text, voice, model, start)
    if take is None:
        return out
    item = take["history_item_id"]
    exact = session.get(base + "/" + item, headers=head, timeout=(5, 20), allow_redirects=False)
    if exact.status_code != 200:
        return {**out, "preclaim_exact_http": exact.status_code}
    current = exact.json()
    keys = ("history_item_id", "request_id", "text", "voice_id", "model_id", "source", "date_unix")
    if not isinstance(current, dict) or any(current.get(k) != take.get(k) for k in keys):
        return {**out, "preclaim_exact_metadata_match": False}
    # Only a bounded stream from the exact existing provider history item.
    # Hash for later independent reuse review; never expose the actual audio or provider ID.
    digest, size, first = hashlib.sha256(), 0, b""
    with session.get(base + "/" + item + "/audio", headers={**head, "Accept": "audio/mpeg"},
                     timeout=(5, 30), allow_redirects=False, stream=True) as audio:
        if audio.status_code != 200:
            return {**out, "preclaim_exact_metadata_match": True, "preclaim_audio_http": audio.status_code}
        for chunk in audio.iter_content(chunk_size=65536):
            if not chunk:
                continue
            size += len(chunk)
            if size > 2 * 1024 * 1024:
                return {**out, "preclaim_exact_metadata_match": True, "preclaim_audio_bounded": False}
            if len(first) < 3:
                first = (first + chunk)[:3]
            digest.update(chunk)
    mpeg = len(first) >= 3 and (first == b"ID3" or (first[0] == 255 and first[1] & 224 == 224))
    if not mpeg or size < 1024:
        return {**out, "preclaim_exact_metadata_match": True, "preclaim_audio_mpeg": False}
    return {**out, "preclaim_exact_metadata_match": True, "preclaim_audio_mpeg": True,
            "preclaim_audio_bytes": size, "preclaim_audio_sha256": digest.hexdigest()}


def voiceover(client, session, oid):
    """Look up the exact sentence of one Story. GET only."""
    from datetime import datetime
    from config import load_settings
    from p2.constants import ELEVENLABS_MODEL_ID
    from p2.elevenlabs_client import resolve_content_voice_id
    from render.fields import field, field_str, first_linked_id
    from studio_produce import story_voiceover as sv
    from studio_produce.constants import CONTENT_ITEMS_TABLE, PLATFORM_OUTPUTS_TABLE
    from supabase_pipeline import _rest
    row = client.get_record(PLATFORM_OUTPUTS_TABLE, oid)
    parent = client.get_record(CONTENT_ITEMS_TABLE, first_linked_id(field(row, "Content_Item")))
    voice, text = resolve_content_voice_id(parent, client=client), sv.story_text_for_output(row, parent)
    digest = sv.fingerprint(parent["id"], voice, text, sv.story_seconds(row))
    claims = _rest(client._settings, "studio_story_narration_claims?content_record_id=eq." + parent["id"]
                   + "&fingerprint=eq." + digest + "&limit=2", "GET")
    out = {"output": oid, "render": field_str(row, "Render_Status"), "words": len(text.split()), "letters": len(text),
           "attempt": str(claims[0].get("state")) if claims else "none",
           "receipt": bool(claims and claims[0].get("provider_receipt"))}
    unix = lambda v: datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp()
    start, end = (unix(claims[0]["created_at"]), unix(claims[0]["updated_at"])) if claims else (0, 0)
    key = str(load_settings().get("elevenlabs_api_key") or "").strip().strip("\"'")
    need(key, "voice_key_missing")
    head = {"xi-api-key": key, "Accept": "application/json"}

    def pages(**window):
        """Up to five pages; `complete` is False when more were left unread."""
        items, after = [], None
        for _ in range(5):
            res = session.get("https://api.elevenlabs.io/v1/history", headers=head, timeout=30, allow_redirects=False,
                              params={"page_size": 1000, "voice_id": voice, **window, **({"start_after_history_item_id": after} if after else {})})
            need(res.status_code == 200, "history_http_" + str(res.status_code))
            page = res.json()
            items += page.get("history") or []
            next_after = page.get("last_history_item_id")
            if page.get("has_more") is False:
                return items, True
            if page.get("has_more") is not True or not next_after or next_after == after:
                return items, False
            after = next_after
        return items, False

    if claims:
        near, whole = pages(date_after_unix=int(start) - 60, date_before_unix=int(end) + 300)
        out.update(window_entries=len(near), window_complete=whole, **history_summary(near, text, voice, ELEVENLABS_MODEL_ID, start, end))
    found, search_complete = pages(search=text, source="TTS")
    out["search_complete"] = search_complete
    if claims:
        out.update(history_search_summary(found, text, voice, ELEVENLABS_MODEL_ID, start, end))
    out["take_times"] = ",".join(time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(int(x.get("date_unix") or 0)))
                                 for x in found if x.get("text") == text)[:90]
    if (len(claims) == 1 and claims[0].get("state") == "claimed"
            and not claims[0].get("provider_receipt") and start > 0 and end >= start):
        out.update(preclaim_metadata_readback(session, head, text, voice, ELEVENLABS_MODEL_ID, start))
    item = str(((claims[0].get("provider_receipt") or {}) if claims else {}).get("history_item_id") or "")
    if re.fullmatch(r"[A-Za-z0-9_-]{8,128}", item):
        res = session.get("https://api.elevenlabs.io/v1/history/" + item, headers=head, timeout=30, allow_redirects=False)
        out["receipt_http"] = res.status_code
        if res.status_code == 200:
            kept = res.json()
            out.update(receipt_same_text=kept.get("text") == text, receipt_same_voice=kept.get("voice_id") == voice)
    return out


def selftest():
    take = {"text": "Hi.", "voice_id": "v", "model_id": "m", "date_unix": 1000}
    assert history_summary([take, {**take, "date_unix": 5}, {**take, "text": "No."}], "Hi.", "v", "m", 990, 1010) == {"takes": 2, "takes_in_attempt": 1}
    assert history_summary([], "Hi.", "v", "m", 0, 0) == {"takes": 0, "takes_in_attempt": 0}
    search_take = {**take, "source": "TTS", "history_item_id": "history-001"}
    search = history_search_summary([search_take, search_take, {**search_take, "model_id": "other"},
                                     {**search_take, "voice_id": "other"}, {**search_take, "source": "STS"},
                                     {**search_take, "date_unix": 5}], "Hi.", "v", "m", 990, 1010)
    assert search == {"search_text_in_attempt": 5, "search_voice_in_attempt": 4,
                      "search_model_in_attempt": 4, "search_source_in_attempt": 4,
                      "search_exact_in_attempt": 2, "search_unique_exact_ids": 1}
    assert history_search_summary([], "Hi.", "v", "m", 0, 0)["search_unique_exact_ids"] == 0
    prior = {**search_take, "request_id": "request-001", "date_unix": 800}
    page = {"has_more": False, "history": [prior]}
    prior_audit, candidate = preclaim_story_candidate(page, "Hi.", "v", "m", 1000)
    assert candidate == prior and prior_audit["preclaim_milliseconds_before_claim"] == 200000
    assert prior_audit["preclaim_is_claim_receipt"] is False
    # The protected workflow only forwards flat, allowlisted JSON lines.
    fractional, _ = preclaim_story_candidate(page, "Hi.", "v", "m", 1000.021)
    assert fractional["preclaim_milliseconds_before_claim"] == 200021
    assert re.fullmatch(r'PARKED_JOBS?(_DONE)?=\{[A-Za-z0-9_:", -]+\}', "PARKED_JOB=" + json.dumps(fractional, sort_keys=True))
    for invalid_page in ({"has_more": True, "history": [prior]},
                         {"has_more": False, "history": [prior, prior]},
                         {"has_more": False, "history": [{**prior, "date_unix": 950}]},
                         {"has_more": False, "history": [{**prior, "voice_id": "other"}]},
                         {"has_more": False, "history": [{**prior, "model_id": "other"}]},
                         {"has_more": False, "history": [{**prior, "source": "STS"}]},
                         {"has_more": False, "history": [{**prior, "request_id": ""}]}):
        assert preclaim_story_candidate(invalid_page, "Hi.", "v", "m", 1000)[1] is None

    class FakeHistoryResponse:
        status_code = 200
        def __init__(self, payload=None, raw=b""):
            self.payload, self.raw = payload, raw
        def json(self):
            return self.payload
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False
        def iter_content(self, chunk_size):
            for i in range(0, len(self.raw), chunk_size):
                yield self.raw[i:i+chunk_size]
    class FakeHistorySession:
        def __init__(self, responses):
            self.responses, self.urls = list(responses), []
        def get(self, url, **kwargs):
            assert kwargs["allow_redirects"] is False
            self.urls.append(url)
            return self.responses.pop(0)
    raw = b"ID3" + b"x" * 2000
    session = FakeHistorySession([FakeHistoryResponse(page), FakeHistoryResponse(prior), FakeHistoryResponse(raw=raw)])
    audit = preclaim_metadata_readback(session, {}, "Hi.", "v", "m", 1000)
    assert audit["preclaim_audio_sha256"] == hashlib.sha256(raw).hexdigest()
    assert audit["preclaim_audio_bytes"] == len(raw) and not audit["preclaim_is_claim_receipt"]
    assert len(session.urls) == 3 and session.urls[-1].endswith("/audio")
    session = FakeHistorySession([FakeHistoryResponse(page), FakeHistoryResponse({**prior, "request_id": "request-002"})])
    assert not preclaim_metadata_readback(session, {}, "Hi.", "v", "m", 1000)["preclaim_exact_metadata_match"]
    assert len(session.urls) == 2
    session = FakeHistorySession([FakeHistoryResponse({"has_more": True, "history": [prior]})])
    assert not preclaim_metadata_readback(session, {}, "Hi.", "v", "m", 1000)["preclaim_complete"]
    assert len(session.urls) == 1
    session = FakeHistorySession([FakeHistoryResponse(page), FakeHistoryResponse(prior),
                                  FakeHistoryResponse(raw=b"ID3" + b"x" * (2 * 1024 * 1024))])
    assert not preclaim_metadata_readback(session, {}, "Hi.", "v", "m", 1000)["preclaim_audio_bounded"]
    assert "production_job->>updated_at.gte.2026-12-27T12%3A00%3A00Z" in intake_filters("2026-12-27T12:00:00Z")["by_row_or_job"]
    assert canonical({"b": [1.0, 0.6, None, True], "a": "é"}) == '{"a":"é","b":[1,0.6,null,true]}'
    a, b = "recGiZIybgyaCvSSr", "recTaRHSeIrTf6VjA"
    assert request_ids(a + "," + b) == [a, b]
    for bad in ("", "x", a + "," + a, a + ";" + b, ",".join("rec%014d" % i for i in range(7))):
        try:
            request_ids(bad)
        except RuntimeError:
            continue
        raise AssertionError(bad)
    assert queue_state(None, 8) == "not_in_queue"
    assert queue_state(("paused", None, None, 8), 8) == "parked"
    assert queue_state(("queued", None, None, 0), 8) == "already_queued"
    assert queue_state(("running", "t", 1, 0), 8) == "already_running"
    assert queue_state(("other", None, None, 8), 8) == "not_parked"
    for row in (("paused", "t", None, 8), ("paused", None, 1, 8), ("paused", None, None, 7)):
        assert queue_state(row, 8) == "parked_by_someone_else"
    job = {"job_id": "spj-649e38a7a82b", "step": "render"}
    assert job_state(job) == "ready"
    assert job_state({**job, "error": "x"}) == "job_error"
    assert job_state({**job, "paused": True}) == "job_paused"
    assert job_state({}) == "no_job"
    for step in STOPPED:
        assert job_state({**job, "step": step}) == "job_stopped"
    # The one-shot scope never admits the second family or a changed job.
    f=lambda r,k:r.get("fields",{}).get(k)
    fs=lambda r,k:str(f(r,k) or "")
    first=lambda a:a[0] if a else None
    req={"id":RELEASE_REQUEST,"fields":{"Request_Status":"Promoted","Promoted_Content_Item":[RELEASE_PARENT]}}
    job={"job_id":RELEASE_JOB,"step":"render"}
    parent={"id":RELEASE_PARENT,"fields":{"Voiceover_URL":"owned"}}
    done={"id":RELEASE_DONE,"fields":{"Render_Status":"Rendered","Output_Status":"Approved for Publishing","Final_File_URL":"present","Studio_Preview_URL":"present"}}
    targets=[{"id":oid,"fields":{"Output_ID":pin[0],"Platform":pin[1],"Studio_Output_Type":pin[2],"Content_Item":[RELEASE_PARENT],"Do_Not_Publish":False,"Auto_Publish_Enabled":False,"Output_Status":"In Production","Render_Status":"Ready for Render","Timing_Status":"Ready"}} for oid,pin in RELEASE_TARGETS.items()]
    assert release_candidate(req,job,parent,[done,*targets],f,fs,first)
    assert not release_candidate(req,{**job,"job_id":"other"},parent,[done,*targets],f,fs,first)
    assert not release_candidate(req,job,parent,[done,*targets,{"id":"unrelated"}],f,fs,first)
    targets[0]["fields"]["Do_Not_Publish"]=True
    assert not release_candidate(req,job,parent,[done,*targets],f,fs,first)
    print("PARKED_JOBS_FIXTURE=PASS")


# The released four (#4874): this one-shot lane may resume only the audited
# three-output family. The other family has an independently held sibling and
# is read-only here. No replay of a completed/approved sibling is permitted.
RELEASE_REQUEST = "recMuLCzC7xTarQIP"
RELEASE_JOB = "spj-c12c3c336d7d"
RELEASE_PARENT = "recD6fiv0HoAIvRHu"
RELEASE_TARGETS = {"recpAouLyoF9QJmwD":("11812","TikTok","Video Draft"),
                   "rec6yrvoATvw4vxyA":("11813","YouTube","Short")}
RELEASE_DONE = "rec197jojFKXffAho"
STORY_REQUEST = "recxBaMwedgNizkuJ"
STORY_IDS = ("recd5JF2VttxqQqhn","recoCQazzkvwnDYOK")
FINAL_STALE = "recb8pbWzuM6ZA3Zm"

def release_candidate(request, job, parent, outputs, f, fs, first):
    if (request.get("id")!=RELEASE_REQUEST or job.get("job_id")!=RELEASE_JOB
            or job.get("step")!="render" or job.get("paused") or job.get("error")
            or fs(request,"Request_Status")!="Promoted" or fs(request,"Test_Run_ID")
            or parent.get("id")!=RELEASE_PARENT or not fs(parent,"Voiceover_URL")
            or first(f(request,"Promoted_Content_Item"))!=RELEASE_PARENT):
        return False
    rows={r.get("id"):r for r in outputs}
    if len(outputs)!=3 or set(rows)!=set(RELEASE_TARGETS)|{RELEASE_DONE}:return False
    def done(r):
        return (fs(r,"Render_Status")=="Rendered"
            and fs(r,"Output_Status") in ("Ready for Review","Approved for Publishing","Published")
            and fs(r,"Final_File_URL") and fs(r,"Studio_Preview_URL"))
    if not done(rows[RELEASE_DONE]):return False
    for oid,pin in RELEASE_TARGETS.items():
        r=rows[oid]
        if (tuple(fs(r,k) for k in ("Output_ID","Platform","Studio_Output_Type"))!=pin
                or first(f(r,"Content_Item"))!=RELEASE_PARENT or f(r,"Do_Not_Publish") is not False
                or f(r,"Studio_Render_Review_Hold_Active") is True
                or any(fs(r,k) for k in ("Publish_Hold_Reason","Studio_Review_Hold_ID","Studio_Render_Review_Hold_ID","Test_Run_ID"))):
            return False
        if done(r):continue
        if (fs(r,"Output_Status")!="In Production" or fs(r,"Render_Status") not in ("Ready for Render","Waiting in Render Queue")
                or fs(r,"Timing_Status")!="Ready" or f(r,"Auto_Publish_Enabled") is not False
                or any(fs(r,k) for k in ("Review_Status","Final_File_URL","Studio_Preview_URL","Published_At","Platform_Post_URL","Production_Approved_At"))):
            return False
    return not all(done(rows[oid]) for oid in RELEASE_TARGETS)

def release_readback(client, say, queue):
    from studio_produce.context import load_request, read_job
    from studio_produce.constants import PLATFORM_OUTPUTS_TABLE
    from studio_produce.selected_photo_identity import verify_selected_photo_acceptance, verify_selected_photo_job, needs_selected_photo_acceptance
    from studio_produce import parked_completed_recovery as completed
    from render.concurrent_claim import claim_marker, producer_claim_route
    from render.fields import field_str
    import requests
    h=requests.get("http://127.0.0.1:3333/health",timeout=10,allow_redirects=False)
    h.raise_for_status()
    say("PARKED_JOB", {"renderer_healthy": h.json().get("ok") is True})
    for oid in (*RELEASE_TARGETS,*STORY_IDS):
        try:
            row=client.get_record(PLATFORM_OUTPUTS_TABLE,oid)
            m=claim_marker(row) or {}
            say("PARKED_JOB",{"output":oid,"render":field_str(row,"Render_Status"),
                "timing":field_str(row,"Timing_Status"),"claim":str(m.get("state") or "none"),
                "route":str(producer_claim_route(row) or "none"),
                "attached":bool(field_str(row,"Remotion_Job_ID"))})
        except Exception as exc:
            say("PARKED_JOB",{"output":oid,"diagnostic":type(exc).__name__})
    say("PARKED_JOB",{"request":STORY_REQUEST,"queue":queue(STORY_REQUEST),"result":"held_sibling_preserved"})
    stage="load"
    try:
        req=load_request(client,FINAL_STALE);job=read_job(req)
        stage="identity";verify_selected_photo_acceptance(req);verify_selected_photo_job(req,job)
        stage="snapshot";snapshot=completed.snapshot(client,FINAL_STALE)
        stage="proof";proof=completed.proof(snapshot,FINAL_STALE,job)
        say("PARKED_JOB",{"request":FINAL_STALE,"queue":queue(FINAL_STALE),
            "job":str(job.get("job_id")),"versioned":needs_selected_photo_acceptance(req),
            "proof":len(proof or []),"stage":"proof_complete"})
    except Exception as exc:
        say("PARKED_JOB",{"request":FINAL_STALE,"stage":stage,"diagnostic":type(exc).__name__})

def main(mode, raw=""):
    need(mode in ("list", "resume", "explain", "queue", "voiceovers", "released"), "scope")
    need(mode != "released" or raw == "", "released_scope")
    ids = [RELEASE_REQUEST] if mode == "released" else ([] if mode in ("list", "queue") else request_ids(raw))
    import requests
    from dotenv import load_dotenv
    need((RUNNER / ".env").is_file(), "runner_env_missing")
    os.chdir(RUNNER)
    sys.path.insert(0, str(RUNNER))
    load_dotenv(RUNNER / ".env", override=False)
    # Ops starts scripts with a blank PORT; Runner settings need a number.
    os.environ["PORT"] = "3350"
    need(os.getenv("SUPABASE_URL", "").rstrip("/") == PROJECT, "wrong_project")
    from airtable.client import AirtableClient
    from studio_produce import workload_governor as g
    from studio_produce.context import load_request, read_job
    from supabase_pipeline import studio_write_source
    need(g.enabled() and not g.recovery_read_only_active(), "governor_unavailable")

    def say(kind, value):
        print(kind + "=" + json.dumps(value, sort_keys=True), flush=True)

    def rows(where, args=()):
        path = g.database_path()
        need(path.is_file(), "coordination_store_missing")
        with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=5) as db:
            return db.execute("SELECT request_id,state,token,lease_until,consecutive_yields FROM producer_jobs " + where, args).fetchall()

    def queue(rid):
        found = rows("WHERE request_id=?", (rid,))
        return queue_state(found[0][1:] if found else None, g.MAX_CONSECUTIVE_YIELDS)

    if mode == "list":
        found = rows("WHERE state='paused' ORDER BY request_id LIMIT 200")
        for rid, *row in found:
            say("PARKED_JOB", {"request": rid, "queue": queue_state(tuple(row), g.MAX_CONSECUTIVE_YIELDS)})
        return say("PARKED_JOBS_DONE", {"mode": mode, "count": len(found)})

    client = AirtableClient()
    need(studio_write_source(client._settings) == "supabase", "canonical_authority")
    headers = {"X-Pipeline-Secret": os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}
    if mode == "queue":
        now = time.time()
        with sqlite3.connect(g.database_path().resolve().as_uri() + "?mode=ro", uri=True, timeout=5) as db:
            found = db.execute("SELECT request_id,state,available_at,enqueued_at,consecutive_yields,resume_requested FROM producer_jobs "
                               "WHERE state IN ('running','queued') ORDER BY state DESC,available_at LIMIT 100").fetchall()
        for rid, state, ready, since, yields, asked in found:
            say("PARKED_JOB", {"request": rid, "queue": state, "ready_in_s": round(ready - now), "waiting_min": round((now - since) / 60),
                               "yields": yields, "resume": asked})
        with requests.Session() as session:
            session.trust_env = False
            res = session.get(LOCAL + "/admin/workload", headers={"X-Pipeline-Secret": os.environ["PIPELINE_RUNNER_SHARED_SECRET"]}, timeout=25, allow_redirects=False)
            res.raise_for_status()
        w = res.json()
        say("PARKED_JOB", {k: w.get(k) if isinstance(w.get(k), (bool, int)) else str(w.get(k)) for k in (
            "active_jobs", "active_worker_heavy", "queued_jobs", "runnable_queued_jobs", "paused_jobs", "max_jobs",
            "admission_paused", "exact_preparation_wait_reason", "database_circuit_phase")})
        from supabase_pipeline import _rest
        settings = AirtableClient()._settings
        since = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now - 6 * 3600))
        for name, text in intake_filters(since).items():
            try:
                count = len(_rest(settings, INTAKE.replace("{filter}", text), "GET"))
            except Exception as exc:
                count = type(exc).__name__
            say("PARKED_JOB", {"intake": name, "posts": count})
        return say("PARKED_JOBS_DONE", {"mode": mode, "count": len(found)})
    if mode == "voiceovers":
        with requests.Session() as session:
            session.trust_env = False
            for oid in ids:
                try:
                    say("PARKED_JOB", voiceover(client, session, oid))
                except Exception as exc:
                    say("PARKED_JOB", {"output": oid, "history": "unavailable", "why": type(exc).__name__})
        return say("PARKED_JOBS_DONE", {"mode": mode, "count": len(ids)})
    if mode == "explain":
        with requests.Session() as session:
            session.trust_env = False
            res = session.get("http://127.0.0.1:3333/health", timeout=10, allow_redirects=False)
            res.raise_for_status()
        for oid in ids:
            say("PARKED_JOB", explain(client, oid, RENDERER, res.json()))
        return say("PARKED_JOBS_DONE", {"mode": mode, "count": len(ids)})
    if mode == "released":
        release_readback(client, say, queue)
    with requests.Session() as session:
        session.trust_env = False

        def get(path):
            res = session.get(LOCAL + path, headers=headers, timeout=25, allow_redirects=False)
            res.raise_for_status()
            return res.json()

        def health():
            h, w = get("/health"), get("/admin/workload")
            need(h.get("ok") is True and h.get("studio_write_source") == "supabase"
                 and w.get("coordination_store_id") == g.coordination_store_id(), "live_authority")
            need(w.get("exact_preparation_wait_reason") not in FENCES, "governor_hard_fence")

        resumed = 0
        for rid in ids:
            health()
            req=load_request(client,rid);saved=read_job(req) or {}
            job, state = job_state(saved), queue(rid)
            if mode == "released" and state in ("parked","not_in_queue") and job=="ready":
                from studio_produce.context import load_parent,load_outputs,read_committed_fanout
                from render.fields import field,field_str,first_linked_id
                parent=load_parent(client,req) or {}
                outputs=load_outputs(client,rid,parent) if parent else []
                if (not release_candidate(req,saved,parent,outputs,field,field_str,first_linked_id)
                        or not read_committed_fanout(client,req,parent,outputs)
                        or read_job(load_request(client,rid))!=saved):
                    say("PARKED_JOB",{"request":rid,"result":"exact_family_refused"})
                    continue
            # A job at a working step that fell out of the queue has no owner
            # either; the Runner's endpoint admits it once (#4874).
            if state not in ("parked", "not_in_queue") or job != "ready":
                say("PARKED_JOB", {"request": rid, "queue": state, "job": job, "result": "left_alone"})
                continue
            res = session.post(LOCAL + "/jobs/studio-produce/resume", headers=headers,
                               json={"production_request_record_id": rid}, timeout=90, allow_redirects=False)
            # An unclear answer stops the batch; nothing is sent twice.
            need(res.status_code == 202, "resume_http_unconfirmed")
            value = res.json()
            need(value.get("ok") is True and value.get("accepted") is True, "resume_refused")
            state = queue(rid)
            need(state in ("already_queued", "already_running"), "resume_unverified")
            resumed += 1
            say("PARKED_JOB", {"request": rid, "queue": state, "job": job, "result": "resumed"})
        say("PARKED_JOBS_DONE", {"mode": mode, "count": resumed})


if __name__ == "__main__":
    if "--self-test" in sys.argv:
        selftest()
    else:
        try:
            main(*sys.argv[1:3])
        except Exception as exc:
            reason = str(exc) if isinstance(exc, RuntimeError) and re.fullmatch(r"[a-z0-9_]+", str(exc)) else type(exc).__name__
            print("PARKED_JOBS_BLOCKED=" + reason, flush=True)
            sys.exit(1)
