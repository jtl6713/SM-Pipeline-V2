"""Hermetic tests: no real provider, database or business-output writes."""
import threading
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace

import pytest
import supabase_pipeline
from studio_produce import story_voice_claim as claims, story_voiceover as story

PARENT = "recAAAAAAAAAAAAAA"
OUTPUT = "recBBBBBBBBBBBBBB"
SIBLING = "recCCCCCCCCCCCCCC"
VOICE = "test-voice"
SCRIPT = "A complete short sentence."
CAP = 10.0
DIGEST = story.fingerprint(PARENT, VOICE, SCRIPT, CAP)


def claim(client, output=OUTPUT):
    return claims.claim_story_generation(client, parent_id=PARENT, output_id=output,
        digest=DIGEST, voice_id=VOICE, text=SCRIPT, seconds=CAP)


@pytest.fixture
def ledger(monkeypatch):
    client = SimpleNamespace(_settings={"authority": "test"})
    monkeypatch.setattr(supabase_pipeline, "studio_write_source", lambda _: "supabase")
    monkeypatch.setattr(supabase_pipeline, "supabase_configured", lambda _: True)
    rows = {}
    lock = threading.Lock()
    def rest(settings, path, method, body, *, prefer):
        with lock:
            if method == "POST":
                assert "resolution=ignore-duplicates" in prefer
                if body["fingerprint"] in rows:
                    return []
                row = {**body, "claimed_at":"2026-11-29T00:00:00Z", "provider_receipt":None}
                rows[body["fingerprint"]] = row
                return [dict(row)]
            assert method == "PATCH" and "&provider_receipt=is.null" in path
            row = rows[DIGEST]
            if row["provider_receipt"] is not None or row["attempt_id"] not in path:
                return []
            row.update(body)
            return [dict(row)]
    monkeypatch.setattr(supabase_pipeline, "_rest", rest)
    return client, rows


def test_cross_worker_sibling_claim_only_one_winner(ledger):
    client, rows = ledger
    def try_claim(output):
        try:
            return claim(client, output)
        except RuntimeError:
            return None
    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(try_claim, [OUTPUT, SIBLING]))
    assert sum(bool(r) for r in results) == 1
    assert len(rows) == 1
    with pytest.raises(RuntimeError):
        claim(client, SIBLING)


def test_ambiguous_insert_does_not_authorize_provider(ledger, monkeypatch):
    client, rows = ledger
    original = supabase_pipeline._rest
    def timeout_after_insert(*args, **kwargs):
        original(*args, **kwargs)
        raise RuntimeError("response lost")
    monkeypatch.setattr(supabase_pipeline, "_rest", timeout_after_insert)
    with pytest.raises(RuntimeError):
        claim(client)
    monkeypatch.setattr(supabase_pipeline, "_rest", original)
    with pytest.raises(RuntimeError):
        claim(client, SIBLING)
    assert len(rows) == 1


def test_receipt_only_exact_claim_and_voice_can_write_once(ledger):
    client, rows = ledger
    attempt = claim(client)
    receipt = {"provider":"elevenlabs", "requested_voice_id":VOICE,
        "request_id":"request-1", "history_item_id":"history-1", "audio_sha256":"a"*64}
    with pytest.raises(RuntimeError):
        claims.persist_story_provider_receipt(client, digest=DIGEST, attempt=attempt,
            voice_id=VOICE, receipt={**receipt,"requested_voice_id":"wrong"})
    assert rows[DIGEST]["provider_receipt"] is None
    value = claims.persist_story_provider_receipt(client, digest=DIGEST, attempt=attempt,
        voice_id=VOICE, receipt=receipt)
    assert value == receipt
    with pytest.raises(RuntimeError):
        claims.persist_story_provider_receipt(client, digest=DIGEST, attempt=attempt,
            voice_id=VOICE, receipt=receipt)
    proof = {"generation_attempt":attempt,"requested_voice_id":VOICE,"provider_receipt":receipt}
    assert claims.cached_story_provenance([proof,proof], VOICE) == proof
    assert claims.cached_story_provenance([{"sha256":"b"*64}], VOICE) == {}
    with pytest.raises(RuntimeError):
        claims.cached_story_provenance([proof,{**proof,"provider_receipt":{**receipt,"request_id":"other"}}], VOICE)


def test_noncanonical_authority_fails_closed(ledger, monkeypatch):
    client, rows = ledger
    monkeypatch.setattr(supabase_pipeline, "studio_write_source", lambda _: "airtable")
    with pytest.raises(RuntimeError):
        claim(client)
    assert not rows
