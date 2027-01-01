"""Exact GET-equivalent local journal observation; no TTS, DB API, or renderer action."""
import json
import os
import re
import sqlite3
import sys
from pathlib import Path

TARGETS={
    2890:("rec75ZlfietWJ7Z1h","724aa151a61c19469f1a7724dc1df24d22eaf1b132f26c6c2ac6cc58ba14d013"),
    2891:("recZQgylBRQlWVrM8","2dd9d7856d3f367cbf0e59fea6e7f9724d91e75e985ba1e12b52852ccf1f2d80"),
}
PROFILE="aa4b857d-e588-46aa-97ba-77cdd3c25dff"

def summarize(number,rows,state):
    content,generation=TARGETS[number]
    result={"content":number,"attemptRecords":len(rows),"receiptRecords":0,
            "selectedScenes":0,"ambiguousStarted":0,"state":"unverified"}
    if len(rows)>32:return {**result,"state":"bounded_journal_overflow"}
    selected=set();seen=set();identities=set()
    valid=True
    for scene,attempt,identity,voice,receipt,chosen in rows:
        try:
            ident=json.loads(identity)
            valid=valid and ident["content_id"]==content and ident["profile_id"]==PROFILE and ident["voice_id"]==voice                 and bool(re.fullmatch(r"[a-f0-9]{64}",ident["script_sha256"]))                 and bool(re.fullmatch(r"[a-f0-9]{64}",ident["timeline_sha256"]))
            identities.add(identity)
            if scene<1 or attempt<1 or (scene,attempt) in seen or chosen not in (0,1):valid=False
            seen.add((scene,attempt))
            if receipt:
                p=json.loads(receipt)
                if p.get("provider")!="elevenlabs" or p.get("requested_voice_id")!=voice or not p.get("history_item_id") or not p.get("request_id") or not re.fullmatch(r"[a-f0-9]{64}",p.get("audio_sha256") or ""):valid=False
                else:result["receiptRecords"]+=1
                if chosen:
                    if scene in selected:valid=False
                    selected.add(scene)
            else:
                result["ambiguousStarted"]+=1
                if chosen:valid=False
        except (ValueError,TypeError,KeyError,AttributeError):valid=False
    result["selectedScenes"]=len(selected)
    if len(identities)>1:valid=False
    result["identityMatches"]=bool(rows) and valid
    if not rows:result["state"]="no_exact_journal_rows"
    elif not valid:result["state"]="identity_or_receipt_conflict"
    elif not state:result["state"]="no_preupload_unwind_receipt"
    elif len(state)!=1 or state[0][1] not in identities or state[0][0] not in ("failed_before_upload","claimed"):result["state"]="unwind_conflict"
    elif result["ambiguousStarted"]:result["state"]="ambiguous_started_call"
    elif state[0][0]=="claimed":result["state"]="already_claimed_reconcile_only"
    else:result["state"]="unwound_persisted_receipts_current_script_still_requires_verification"
    return result

def main():
    from dotenv import dotenv_values
    root=Path(r"D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service")
    configured=os.getenv("STUDIO_GOVERNOR_DB_PATH") or dotenv_values(root/".env").get("STUDIO_GOVERNOR_DB_PATH")
    if not configured:raise RuntimeError("governor_path_unavailable")
    governor=Path(configured).expanduser()
    if not governor.is_absolute():raise RuntimeError("governor_path_not_absolute")
    path=governor.with_name("p2-narration-receipts.sqlite3")
    if not path.is_file():
        for number in TARGETS:print("JUDYLA="+json.dumps({"content":number,"state":"journal_file_unavailable"}),flush=True)
    else:
        with sqlite3.connect(path.as_uri()+"?mode=ro",uri=True,timeout=3) as db:
            db.execute("PRAGMA query_only=ON")
            for number,(_,generation) in TARGETS.items():
                rows=db.execute("SELECT scene,attempt,identity,voice_id,receipt,selected FROM p2_scene_attempt WHERE generation=? ORDER BY scene,attempt LIMIT 33",(generation,)).fetchall()
                states=db.execute("SELECT state,identity FROM p2_preupload_recovery WHERE generation=? LIMIT 2",(generation,)).fetchall()
                print("JUDYLA="+json.dumps(summarize(number,rows,states),separators=(",",":")),flush=True)
    print("JUDYLA_READONLY_COMPLETE=PASS",flush=True)

def selftest():
    assert summarize(2890,[],[])["state"]=="no_exact_journal_rows"
    assert summarize(2890,[(1,1,"{}", "v",None,0)],[])["state"]=="identity_or_receipt_conflict"
    identity=json.dumps(dict(content_id=TARGETS[2890][0],profile_id=PROFILE,voice_id="v",script_sha256="a"*64,timeline_sha256="b"*64))
    assert summarize(2890,[(1,1,identity,"v",None,0)],[("failed_before_upload",identity)])["state"]=="ambiguous_started_call"
    receipt=json.dumps(dict(provider="elevenlabs",requested_voice_id="v",history_item_id="h",request_id="r",audio_sha256="c"*64))
    assert summarize(2890,[(1,1,identity,"v",receipt,1)],[("failed_before_upload",identity)])["state"]=="unwound_persisted_receipts_current_script_still_requires_verification"
    assert summarize(2890,[(1,1,identity,"v",receipt,1)],[("claimed",identity)])["state"]=="already_claimed_reconcile_only"
    print("JUDYLA_SELFTEST=PASS")

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]:selftest()
    else:main()
