"""Ordinary R5 artifact admission: one durable canonical Drive ID per render.

No filename search, duplicate creates, fallback uploads, or state fabrication.
The selected-photo R5 path keeps its stronger lineage-specific reservation.
"""
from __future__ import annotations

import hashlib
import re
from urllib.parse import urlencode


class ArtifactReservationConflict(RuntimeError):
    pass


def _binding(output_record_id, job_id, status_url, folder_id, filename, content):
    if (not re.fullmatch(r"rec[A-Za-z0-9]{14}", str(output_record_id))
            or not re.fullmatch(r"job-[A-Za-z0-9_-]{1,200}", str(job_id))
            or status_url not in ("https://render.chicagoshining.com/status/" + job_id,
                                  "http://127.0.0.1:3333/status/" + job_id)
            or not folder_id or not filename or not content):
        raise ArtifactReservationConflict("R5 artifact identity incomplete")
    return {"output_record_id":output_record_id,"job_id":job_id,
            "status_url":status_url,"folder_id":folder_id,"filename":filename,
            "sha256":hashlib.sha256(content).hexdigest(),"size_bytes":len(content)}


def _checked(row, binding):
    if (not isinstance(row,dict)
            or any(row.get(k)!=v for k,v in binding.items())
            or not re.fullmatch(r"[0-9a-fA-F-]{36}",str(row.get("output_id") or ""))
            or not re.fullmatch(r"[A-Za-z0-9_-]{10,200}",str(row.get("drive_id") or ""))):
        raise ArtifactReservationConflict("R5 artifact reservation conflicts with current bytes")
    return row


def _read(client,binding):
    from supabase_pipeline import _rest
    path="studio_r5_final_artifact_reservations?"+urlencode({
        "output_record_id":"eq."+binding["output_record_id"],
        "job_id":"eq."+binding["job_id"],"select":"*","limit":"2"})
    rows=_rest(client._settings,path,"GET")
    if not isinstance(rows,list) or len(rows)>1:
        raise ArtifactReservationConflict("R5 artifact reservation read unavailable")
    return _checked(rows[0],binding) if rows else None


def reserve_artifact(client, *, output_record_id, job_id, status_url, folder_id, filename, content, allocate_id):
    from supabase_pipeline import _rest
    binding=_binding(output_record_id,job_id,status_url,folder_id,filename,content)
    prior=_read(client,binding)
    candidate=None if prior else allocate_id()
    if candidate is not None and not re.fullmatch(r"[A-Za-z0-9_-]{10,200}",str(candidate)):
        raise ArtifactReservationConflict("R5 reserved Drive identity invalid")
    args={"p_"+k:v for k,v in binding.items()}
    args["p_candidate_drive_id"]=candidate
    rows=_rest(client._settings,"rpc/studio_r5_reserve_final_artifact","POST",args,prefer="return=representation")
    if not isinstance(rows,list) or len(rows)!=1:
        raise ArtifactReservationConflict("R5 exact reservation not admitted")
    actual=_checked(rows[0],binding)
    if prior is not None and actual!=prior:
        raise ArtifactReservationConflict("R5 existing reservation changed")
    if _read(client,binding)!=actual:
        raise ArtifactReservationConflict("R5 durable reservation readback unverified")
    return actual


def verify_reservation(client,reservation,*,output_record_id,job_id,status_url,folder_id,filename,content):
    """Recheck the same immutable winner AND current output eligibility under lock."""
    from supabase_pipeline import _rest
    binding=_binding(output_record_id,job_id,status_url,folder_id,filename,content)
    exact=_checked(reservation,binding)
    if _read(client,binding)!=exact:
        raise ArtifactReservationConflict("R5 finalization reservation changed")
    args={"p_"+k:v for k,v in binding.items()}
    args["p_candidate_drive_id"]=None
    rows=_rest(client._settings,"rpc/studio_r5_reserve_final_artifact","POST",args,prefer="return=representation")
    if not isinstance(rows,list) or len(rows)!=1 or _checked(rows[0],binding)!=exact:
        raise ArtifactReservationConflict("R5 current artifact authority changed")
    return exact
