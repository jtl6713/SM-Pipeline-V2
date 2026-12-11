"""Hermetic durable Story claim tests; no Supabase or TTS traffic."""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import hashlib
from threading import Lock
from types import SimpleNamespace
from urllib.parse import parse_qs
import pytest

from studio_produce import story_generation_claim as claims
from studio_produce.story_voiceover import fingerprint

PARENT="rec00000000000001"
OUTPUT="rec00000000000002"
PROFILE="00000000-0000-4000-8000-000000000001"
DIGEST=fingerprint(PARENT,"voice-id","Story text.",300/30)

class Store:
    def __init__(self):
        self.rows={}
        self.lock=Lock()
        self.output_updates={}
    def rest(self,settings,path,method,body=None,prefer=None):
        with self.lock:
            if method=="GET" and path.startswith("content_items?"):
                return [{"id":"parent","airtable_record_id":PARENT,"content_profile_id":PROFILE}]
            if method=="GET" and path.startswith("platform_outputs?"):
                return [{"airtable_record_id":OUTPUT,"content_item_id":"parent","content_profile_id":PROFILE,**self.output_updates}]
            if method=="GET" and path.startswith(claims.TABLE+"?"):
                q=parse_qs(path.partition("?")[2]); q.pop("limit",None)
                return [deepcopy(row) for row in self.rows.values() if all(str(row.get(k))==v[0][3:] for k,v in q.items())]
            if method=="POST":
                key=(body["content_record_id"],body["fingerprint"])
                if key in self.rows:
                    return []
                self.rows[key]=deepcopy(body)
                return [deepcopy(body)]
            if method=="PATCH":
                q=parse_qs(path.partition("?")[2])
                for row in self.rows.values():
                    if all(str(row.get(k))==v[0][3:] for k,v in q.items()):
                        row.update(deepcopy(body))
                        return [deepcopy(row)]
                return []
            raise AssertionError(path)

@pytest.fixture
def store(monkeypatch):
    from p2 import elevenlabs_client
    s=Store()
    monkeypatch.setattr(claims,"_authority",lambda client:{})
    monkeypatch.setattr(claims,"_rest",s.rest)
    monkeypatch.setattr(elevenlabs_client,"resolve_content_voice_identity",lambda *a,**kw:(PROFILE,"voice-id"))
    return s

def begin():
    return claims.StoryGenerationClaim.begin(SimpleNamespace(),{"id":PARENT},{"id":OUTPUT},"voice-id","Story text.",300,DIGEST)

def test_two_independent_workers_only_one_owns_generation(store):
    def attempt(_):
        try:
            return begin()
        except RuntimeError:
            return None
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(attempt,range(2)))
    assert sum(x is not None for x in results)==1
    assert len(store.rows)==1

def test_provider_timeout_does_not_release_claim(store):
    c=begin()
    c.fail()
    with pytest.raises(RuntimeError,match="already claimed"):
        begin()
    assert next(iter(store.rows.values()))["state"]=="failed"

def test_provider_receipt_and_normalized_audio_bound_to_same_claim(store):
    c=begin()
    raw,normalized=b"original",b"normalized"
    receipt={"provider":"elevenlabs","requested_voice_id":"voice-id","request_id":"req","history_item_id":"hist",
             "audio_sha256":hashlib.sha256(raw).hexdigest()}
    c.record_provider(receipt)
    with pytest.raises(RuntimeError,match="exact receipt"):
        c.prepare(b"changed",normalized)
    c.prepare(raw,normalized)
    with pytest.raises(RuntimeError,match="readback mismatch"):
        c.verify(b"wrong")
    c.verify(normalized)
    assert c.provenance()["voice_id"]=="voice-id"
    assert c.provenance()["provider_receipt"]==receipt
    assert next(iter(store.rows.values()))["state"]=="verified"

def test_wrong_voice_or_missing_provider_identity_is_not_verification(store):
    c=begin()
    r={"provider":"elevenlabs","requested_voice_id":"other","audio_sha256":"a"*64}
    with pytest.raises(RuntimeError,match="identity mismatch"):
        c.record_provider(r)
    r["requested_voice_id"]="voice-id"
    with pytest.raises(RuntimeError,match="request/history"):
        c.record_provider(r)
    assert next(iter(store.rows.values()))["state"]=="provider_returned"
    c.fail()
    with pytest.raises(RuntimeError,match="already claimed"):
        begin()


def test_wrong_fingerprint_cannot_claim(store):
    with pytest.raises(RuntimeError,match="fingerprint mismatch"):
        claims.StoryGenerationClaim.begin(SimpleNamespace(),{"id":PARENT},{"id":OUTPUT},"voice-id","Story text.",300,"a"*64)
    assert not store.rows


@pytest.mark.parametrize("changed",[{"review_status":"Approved"},{"output_status":"Published"},{"content_profile_id":"wrong"},{"remotion_job_id":"job"}])
def test_source_change_before_paid_call_fails_closed(store,changed):
    claim=begin()
    claim.assert_current_source(SimpleNamespace(),{"id":PARENT})
    store.output_updates.update(changed)
    with pytest.raises(RuntimeError,match="unapproved source revision"):
        claim.assert_current_source(SimpleNamespace(),{"id":PARENT})
    assert next(iter(store.rows.values()))["state"]=="claimed"


def test_missing_or_changed_claim_before_paid_call_fails_closed(store):
    claim=begin()
    next(iter(store.rows.values()))["state"]="failed"
    with pytest.raises(RuntimeError,match="ownership readback failed"):
        claim.assert_current_source(SimpleNamespace(),{"id":PARENT})


def test_recover_failed_receipt_without_new_generation(store):
    claim=begin()
    raw,normalized=b"original",b"normalized"
    receipt={"provider":"elevenlabs","requested_voice_id":"voice-id","request_id":"request-123",
             "history_item_id":"history-123","audio_sha256":hashlib.sha256(raw).hexdigest()}
    claim.record_provider(receipt)
    claim.fail()
    outputs=[{"state":"failed","claim_token":claim.identity["claim_token"]}]
    recovered=claims.load_receipted_story_recovery(SimpleNamespace(),{"id":PARENT},outputs,
        voice_id="voice-id",text="Story text.",frames=300,fingerprint=DIGEST)
    assert recovered.identity==claim.identity
    with pytest.raises(RuntimeError,match="exact receipt"):
        claims.prepare_receipted_story_recovery(recovered,b"wrong",normalized)
    digest=claims.prepare_receipted_story_recovery(recovered,raw,normalized)
    assert digest==hashlib.sha256(normalized).hexdigest()
    recovered.verify(normalized)
    assert recovered.provenance()["provider_receipt"]==receipt
    assert len(store.rows)==1
    with pytest.raises(RuntimeError,match="already claimed"):
        begin()
    resumed=claims.load_receipted_story_recovery(SimpleNamespace(),{"id":PARENT},outputs,
        voice_id="voice-id",text="Story text.",frames=300,fingerprint=DIGEST)
    assert resumed.state=="verified"
    with pytest.raises(RuntimeError,match="normalized checksum changed"):
        claims.prepare_receipted_story_recovery(resumed,raw,b"different")
