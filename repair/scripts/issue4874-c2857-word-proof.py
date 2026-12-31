"""Exact provider-only evidence for the already observed C2857 claim.
No Supabase, media download, generation, paid provider mutation, or lease change.
Compare against the authoritative immutable canonical-script snapshot obtained
2026-12-31T01:19Z; a later changed script is not covered by this result.
"""
import hashlib
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
ID = "E2b0Ok6h6OtacRIgFEQT"
REQUEST = "pStbq4nvXpRRRvGbp3SU"
DATE = 1798669996
MODEL = "eleven_multilingual_v2"
CLAIM = "9643938b1ddf7e19"
CANONICAL_SCRIPT_SHA = "b0ee0db004c5a116901c066ee73718e345e3ba853c690b5b5826acc135d69b0a"
CANONICAL_WORDS = 62
CANONICAL_WORD_SHA = "fb993ea966f2481912dbae241e075b95a657481d25d6136b165bb728a60eece1"

def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()

def words(text):
    return re.findall(r"[^\W_]+",unicodedata.normalize("NFKC",text).casefold(),flags=re.UNICODE)

def compare(row):
    voice, text = row.get("voice_id"),row.get("text")
    if (row.get("history_item_id")!=ID or row.get("request_id")!=REQUEST or row.get("date_unix")!=DATE
            or row.get("model_id")!=MODEL or row.get("source")!="TTS" or row.get("content_type")!="audio/mpeg"
            or not isinstance(voice,str) or not isinstance(text,str) or not text.strip()):
        raise RuntimeError("provider_receipt_identity_changed")
    if digest(voice.strip()+"\n"+" ".join(text.split()))[:16]!=CLAIM:
        raise RuntimeError("provider_claim_fingerprint_changed")
    tokens=words(text)
    word_sha=digest(" ".join(tokens))
    return {"content":2857,"history_item_id":ID,"request_id":REQUEST,"observed_script_sha256":digest(text),
            "canonical_script_sha256":CANONICAL_SCRIPT_SHA,"provider_word_count":len(tokens),
            "canonical_word_count":CANONICAL_WORDS,"word_sequence_match":len(tokens)==CANONICAL_WORDS and word_sha==CANONICAL_WORD_SHA,
            "provider_word_sha256":word_sha,"canonical_word_sha256":CANONICAL_WORD_SHA,
            "state":"provider_receipt_word_comparison","snapshot":"2026-12-31T01:19Z"}

def main():
    import requests
    from dotenv import dotenv_values
    key=str(dotenv_values(ROOT/".env").get("ELEVENLABS_API_KEY") or "").strip().strip('"').strip("'")
    if not key: raise RuntimeError("required_credential_missing")
    session=requests.Session()
    session.trust_env=False
    data=bytearray()
    with session.get("https://api.elevenlabs.io/v1/history/"+ID,headers={"xi-api-key":key,"Accept":"application/json"},
                     timeout=(5,20),allow_redirects=False,stream=True) as response:
        if response.status_code!=200:
            print("NARRATION2857_HTTP=history:"+str(response.status_code),flush=True)
            raise RuntimeError("history_read_failed")
        for chunk in response.iter_content(4096):
            data.extend(chunk)
            if len(data)>65536: raise RuntimeError("history_response_limit")
    print("NARRATION2857="+json.dumps(compare(json.loads(data)),separators=(",",":")),flush=True)
    print('NARRATION2857_CALLS={"supabase":0,"history":1,"audio":0}',flush=True)
    print('NARRATION2857_BYTES='+json.dumps({"supabase":0,"history":len(data),"audio":0},separators=(",",":")),flush=True)
    print("NARRATION2857_READONLY_COMPLETE=PASS",flush=True)

def selftest():
    assert words("I’m Here — １２!") == ["i","m","here","12"]
    assert digest("a b")!=digest("b a")
    for invalid in ({},{"history_item_id":ID,"request_id":"foreign"},{"history_item_id":ID,"request_id":REQUEST,"date_unix":DATE,"model_id":MODEL,"source":"TTS","content_type":"audio/mpeg","voice_id":"different","text":"different"}):
        try: compare(invalid)
        except RuntimeError: pass
        else: raise AssertionError("unverified receipt accepted")
    print("NARRATION2857_SELFTEST=PASS")

if __name__=="__main__":
    if "--self-test" in sys.argv:selftest()
    else:main()
