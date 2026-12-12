"""Durable Story narration claim and provider receipt. No provider calls here."""
from __future__ import annotations

import hashlib
import re
import uuid
from datetime import datetime, timezone
from urllib.parse import quote

TABLE = "studio_story_narration_claims"
HEX = re.compile(r"[a-f0-9]{64}")
RECORD = re.compile(r"rec[A-Za-z0-9]{14}")


def _now():
    return datetime.now(timezone.utc).isoformat()


def _hash(data: bytes):
    return hashlib.sha256(data).hexdigest()


def _authority(client):
    from supabase_pipeline import studio_write_source, supabase_configured
    settings = getattr(client, "_settings", {}) or {}
    if studio_write_source(settings) != "supabase" or not supabase_configured(settings):
        raise RuntimeError("Canonical Story narration claim authority unavailable")
    return settings


def _rest(settings, path, method, body=None, *, prefer=None):
    from supabase_pipeline import _rest as canonical_rest
    return canonical_rest(settings, path, method, body, prefer=prefer)


def _eq(name, value):
    return name + "=eq." + quote(str(value), safe="")


def _exact(settings, table, rid, select):
    rows = _rest(settings, table + "?" + _eq("airtable_record_id", rid)
                 + "&select=" + select + "&limit=2", "GET")
    if not isinstance(rows, list) or len(rows) != 1 or rows[0].get("airtable_record_id") != rid:
        raise RuntimeError("Exact Story narration identity unavailable")
    return rows[0]


def _assert_source(settings, client, parent, output_id, voice_id, expected_profile=None):
    from p2.elevenlabs_client import resolve_content_voice_identity
    parent_id = str(parent.get("id") or "")
    profile_id, current_voice = resolve_content_voice_identity(parent, client=client)
    if current_voice != voice_id or (expected_profile is not None and profile_id != expected_profile):
        raise RuntimeError("Canonical profile narrator changed before Story claim")
    content = _exact(settings, "content_items", parent_id, "id,airtable_record_id,content_profile_id")
    row = _exact(settings, "platform_outputs", output_id,
                 "airtable_record_id,content_item_id,content_profile_id,review_status,output_status,published_at,platform_post_url,final_file_url,remotion_job_id")
    if (not content.get("id") or content.get("content_profile_id") != profile_id
            or row.get("content_item_id") != content["id"] or row.get("content_profile_id") != profile_id
            or str(row.get("review_status") or "").strip().lower() == "approved"
            or str(row.get("output_status") or "").strip().lower() in {"published", "approved for publishing", "cancelled"}
            or any(row.get(k) for k in ("published_at", "platform_post_url", "final_file_url", "remotion_job_id"))):
        raise RuntimeError("Story generation no longer belongs to an unapproved source revision")
    return profile_id


class StoryGenerationClaim:
    """Insert-once ownership; an ambiguous insert can never authorize TTS."""

    def __init__(self, settings, identity):
        self.settings = settings
        self.identity = identity
        self.state = "claimed"
        self.provider_receipt = None
        self.normalized_sha256 = None

    @classmethod
    def begin(cls, client, parent, output, voice_id, text, frames, fingerprint):
        from studio_produce.story_voiceover import fingerprint as story_fingerprint
        settings = _authority(client)
        parent_id, output_id = str(parent.get("id") or ""), str(output.get("id") or "")
        if (not RECORD.fullmatch(parent_id) or not RECORD.fullmatch(output_id)
                or not HEX.fullmatch(str(fingerprint or ""))
                or not isinstance(frames, int) or not 120 <= frames <= 450
                or not text or not voice_id):
            raise RuntimeError("Invalid Story narration claim identity")
        if story_fingerprint(parent_id, voice_id, text, frames / 30) != fingerprint:
            raise RuntimeError("Story narration fingerprint mismatch")
        profile_id = _assert_source(settings, client, parent, output_id, voice_id)
        identity = {"content_record_id": parent_id, "fingerprint": fingerprint,
                    "claim_token": str(uuid.uuid4()), "output_record_id": output_id,
                    "profile_id": profile_id, "voice_id": voice_id,
                    "script_sha256": _hash(text.encode("utf-8")), "timeline_frames": frames}
        rows = _rest(settings, TABLE + "?on_conflict=content_record_id,fingerprint", "POST",
                     {**identity, "state": "claimed"},
                     prefer="resolution=ignore-duplicates,return=representation")
        if (not isinstance(rows, list) or len(rows) != 1
                or any(rows[0].get(k) != v for k,v in identity.items())
                or rows[0].get("state") != "claimed"):
            raise RuntimeError("Story narration generation already claimed or ambiguous; reconcile, never retry")
        return cls(settings, identity)

    def assert_current_source(self, client, parent):
        if self.state != "claimed" or parent.get("id") != self.identity["content_record_id"]:
            raise RuntimeError("Story paid-generation claim is not current")
        _assert_source(self.settings, client, parent, self.identity["output_record_id"],
                       self.identity["voice_id"], self.identity["profile_id"])
        path = TABLE + "?" + "&".join(_eq(k,self.identity[k]) for k in ("content_record_id","fingerprint","claim_token")) + "&limit=2"
        rows = _rest(self.settings, path, "GET")
        if (not isinstance(rows,list) or len(rows)!=1 or rows[0].get("state")!="claimed"
                or any(rows[0].get(k)!=v for k,v in self.identity.items())
                or rows[0].get("provider_receipt") is not None or rows[0].get("normalized_sha256") is not None):
            raise RuntimeError("Story paid-generation ownership readback failed")

    def _transition(self, state, **fields):
        path = TABLE + "?" + "&".join(_eq(k,self.identity[k]) for k in ("content_record_id","fingerprint","claim_token"))
        path += "&" + _eq("state",self.state)
        rows = _rest(self.settings, path, "PATCH", {"state":state,"updated_at":_now(),**fields},
                     prefer="return=representation")
        if (not isinstance(rows,list) or len(rows)!=1
                or any(rows[0].get(k)!=v for k,v in self.identity.items())
                or rows[0].get("state")!=state or any(rows[0].get(k)!=v for k,v in fields.items())):
            raise RuntimeError("Story narration claim transition not durably verified")
        self.state=state

    def record_provider(self, receipt):
        if (self.state!="claimed" or not isinstance(receipt,dict)
                or receipt.get("provider")!="elevenlabs"
                or receipt.get("requested_voice_id")!=self.identity["voice_id"]
                or not HEX.fullmatch(str(receipt.get("audio_sha256") or ""))):
            raise RuntimeError("Story provider receipt identity mismatch")
        self._transition("provider_returned",provider_receipt=receipt)
        self.provider_receipt=receipt
        if not (receipt.get("request_id") or receipt.get("history_item_id")):
            raise RuntimeError("Story provider response lacks a request/history identifier")

    def prepare(self, raw, normalized):
        if (self.state!="provider_returned" or not raw or not normalized
                or self.provider_receipt.get("audio_sha256")!=_hash(raw)):
            raise RuntimeError("Story provider bytes lack exact receipt attribution")
        sha=_hash(normalized)
        self._transition("prepared",normalized_sha256=sha)
        self.normalized_sha256=sha

    def verify(self, readback):
        if self.state!="prepared" or not readback or _hash(readback)!=self.normalized_sha256:
            raise RuntimeError("Story normalized audio readback mismatch")
        self._transition("verified")

    def provenance(self):
        if self.state not in {"prepared","verified"}:
            raise RuntimeError("Story narration provenance is incomplete")
        return {"provenance_version":1,"claim_token":self.identity["claim_token"],
                "profile_id":self.identity["profile_id"],"voice_id":self.identity["voice_id"],
                "script_sha256":self.identity["script_sha256"],"timeline_frames":self.identity["timeline_frames"],
                "provider_receipt":self.provider_receipt}

    def fail(self):
        # Never release a paid-attempt claim, including after timeouts.
        if self.state not in {"failed","verified"}:
            self._transition("failed")

def verified_cached_provenance(client, parent, claims, *, voice_id, text, frames, fingerprint, audio_sha256):
    """Only a current durable receipt can upgrade a cached file to v1 provenance.

    Legacy receipts remain legacy; exact historical recovery is handled by its
    existing narrowly scoped path. A conflicting v1 receipt is never ignored.
    """
    candidates=[c for c in claims if c.get("provenance_version") is not None]
    if not candidates:
        return {}
    from p2.elevenlabs_client import resolve_content_voice_identity
    profile_id,current_voice=resolve_content_voice_identity(parent,client=client)
    if current_voice!=voice_id:
        raise RuntimeError("Canonical Story narrator changed during cache verification")
    expected={"profile_id":profile_id,"voice_id":voice_id,
              "script_sha256":_hash(text.encode("utf-8")),"timeline_frames":frames}
    first=candidates[0]
    token=first.get("claim_token")
    try:
        token=str(uuid.UUID(str(token)))
    except (ValueError,TypeError,AttributeError) as exc:
        raise RuntimeError("Invalid Story claim token") from exc
    keys=("provenance_version","claim_token","profile_id","voice_id","script_sha256","timeline_frames","provider_receipt")
    proof={k:first.get(k) for k in keys}
    provider=proof["provider_receipt"]
    if (proof["provenance_version"]!=1 or proof["claim_token"]!=token
        or any(proof[k]!=v for k,v in expected.items())
        or not isinstance(provider,dict) or provider.get("provider")!="elevenlabs"
        or provider.get("requested_voice_id")!=voice_id
        or not HEX.fullmatch(str(provider.get("audio_sha256") or ""))
        or not (provider.get("request_id") or provider.get("history_item_id"))
        or any(any(c.get(k)!=v for k,v in proof.items()) or c.get("sha256")!=audio_sha256 for c in candidates)):
        raise RuntimeError("Conflicting Story narration provenance")
    path=TABLE+"?"+ "&".join(_eq(k,v) for k,v in {
        "content_record_id":parent["id"],"fingerprint":fingerprint,"claim_token":token}.items())+"&limit=2"
    rows=_rest(_authority(client),path,"GET")
    if (not isinstance(rows,list) or len(rows)!=1 or rows[0].get("state") not in {"prepared","verified","failed"}
        or any(rows[0].get(k)!=v for k,v in expected.items())
        or rows[0].get("claim_token")!=token or rows[0].get("content_record_id")!=parent["id"]
        or rows[0].get("fingerprint")!=fingerprint
        or rows[0].get("provider_receipt")!=provider
        or rows[0].get("normalized_sha256")!=audio_sha256):
        raise RuntimeError("Cached Story narration lacks exact durable provider receipt")
    return proof


def load_receipted_story_recovery(client, parent, claims, *, voice_id, text, frames, fingerprint):
    """Reopen the exact durable paid-attempt receipt, never insert a claim."""
    if len(claims)!=1 or claims[0].get("state") not in {"failed","generating"}:
        raise RuntimeError("Exact recoverable Story output receipt unavailable")
    from p2.elevenlabs_client import resolve_content_voice_identity
    profile_id,current_voice=resolve_content_voice_identity(parent,client=client)
    if current_voice!=voice_id:
        raise RuntimeError("Canonical Story narrator changed")
    try:
        token=str(uuid.UUID(str(claims[0].get("claim_token"))))
    except (ValueError,TypeError,AttributeError) as exc:
        raise RuntimeError("Invalid Story recovery claim token") from exc
    expected={"content_record_id":parent["id"],"fingerprint":fingerprint,"claim_token":token,
              "profile_id":profile_id,"voice_id":voice_id,"script_sha256":_hash(text.encode("utf-8")),
              "timeline_frames":frames}
    settings=_authority(client)
    path=TABLE+"?"+"&".join(_eq(k,expected[k]) for k in ("content_record_id","fingerprint","claim_token"))+"&limit=2"
    rows=_rest(settings,path,"GET")
    if not isinstance(rows,list) or len(rows)!=1 or any(rows[0].get(k)!=v for k,v in expected.items()):
        raise RuntimeError("Story durable recovery identity changed")
    row=rows[0]
    receipt=row.get("provider_receipt")
    sha=row.get("normalized_sha256")
    if (row.get("state") not in {"failed","provider_returned","prepared","verified"}
            or not RECORD.fullmatch(str(row.get("output_record_id") or ""))
            or not isinstance(receipt,dict) or receipt.get("provider")!="elevenlabs"
            or receipt.get("requested_voice_id")!=voice_id
            or not receipt.get("history_item_id") or not receipt.get("request_id")
            or not HEX.fullmatch(str(receipt.get("audio_sha256") or ""))
            or (sha is not None and not HEX.fullmatch(str(sha)))
            or (row["state"] in {"prepared","verified"} and not sha)):
        raise RuntimeError("Story durable provider receipt unavailable")
    _assert_source(settings,client,parent,row["output_record_id"],voice_id,profile_id)
    result=StoryGenerationClaim(settings,{**expected,"output_record_id":row["output_record_id"]})
    result.state=row["state"]
    result.provider_receipt=receipt
    result.normalized_sha256=sha
    return result


def prepare_receipted_story_recovery(claim, raw, normalized, *, history_container_verified=False):
    """Bind recovered bytes to the same claim; never authorize a provider POST.

    history_container_verified is only for a download whose history item,
    request, text, voice, and model already matched and whose body is MPEG.
    It does not accept a different take or a new synthesis.
    """
    if not raw or not normalized or claim.provider_receipt.get("audio_sha256")!=_hash(raw):
        from studio_produce.story_history_recovery import mpeg_audio
        if not (history_container_verified and mpeg_audio(raw) and normalized):
            raise RuntimeError("Story provider bytes lack exact receipt attribution")
    sha=_hash(normalized)
    if claim.normalized_sha256 is not None and sha!=claim.normalized_sha256:
        raise RuntimeError("Recovered Story normalized checksum changed")
    if claim.state in {"failed","provider_returned"}:
        claim._transition("prepared",normalized_sha256=sha)
        claim.normalized_sha256=sha
    elif claim.state not in {"prepared","verified"}:
        raise RuntimeError("Story recovery ownership changed")
    return sha
