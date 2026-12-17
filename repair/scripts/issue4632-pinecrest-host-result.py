"""Read-only, fixed-scope Pinecrest host observation; never invoke shell or mutate."""
import json,re,sys
IDS=("1d06b726-f01a-4496-8a59-68e31d6cd216","5030140b-883d-4063-a172-e144e2b67fe9")
def summarize(response, ident):
    job=response.get("job",{})
    if response.get("ok") is not True or job.get("id")!=ident:raise ValueError("unexpected_job_identity")
    log=str(job.get("log",""))
    matches={}
    for label,pattern in {
      "shell_timeout":r"shell timed out|execution timed out|command timed out|timeout expired",
      "preparation_slot":r"exact_preparation_slot|preparation.slot|workload_governor|governor.*(busy|denied|capacity)",
      "download_error":r"Invoke-WebRequest.*(error|failed|unable)|WebException|remote server returned an error|could not download",
      "connection_error":r"connection.*(timed out|reset|refused)|Unable to connect|NameResolution|DNS",
      "python_error":r"Traceback \(most recent call last\)|ModuleNotFoundError|ImportError|RuntimeError|SyntaxError",
      "powershell_error":r"CategoryInfo|FullyQualifiedErrorId|audit_python_failed|audit_source_hash_mismatch",
      "missing_table":r"request_http_404|PGRST205|pinecrest_scene8_replacement.*(not exist|not found)",
      "termination":r"terminated|killed|cancelled|interrupted|stopped",
      "capacity":r"health_or_governor|capacity_or_circuit|admission_paused|no capacity",
      "http_status":r"\b(?:HTTP|status code)\s*[:=]?\s*(?:401|403|404|408|429|5\d\d)\b",
    }.items():matches[label]=bool(re.search(pattern,log,re.I))
    markers=[]
    for line in log.splitlines():
      m=re.search(r'PINECREST_4632=(\{.*\})',line)
      if not m: continue
      try:
        item=json.loads(m.group(1))
        markers.append({k:item[k] for k in ("status","reason","scene","step","additional_paid_calls") if k in item and (isinstance(item[k],int) or re.fullmatch(r"[a-zA-Z0-9_ -]{1,100}",str(item[k])))})
      except (ValueError,TypeError):pass
    return {"id":ident,"status":job.get("status"),"exitCode":job.get("exitCode"),"startedAt":job.get("startedAt"),"endedAt":job.get("endedAt"),"log_bytes":len(log.encode()),"classification":matches,"markers":markers}
if __name__=="__main__":
  if sys.argv[1:]==["--self-test"]:
    a=summarize({"ok":True,"job":{"id":IDS[0],"status":"failed","exitCode":1,"log":"ERROR shell timed out after 180 seconds\nPINECREST_4632={\"status\":\"blocked\",\"reason\":\"health_or_governor\"}\nSECRET_TOKEN=never-print-me"}},IDS[0])
    assert a["classification"]["shell_timeout"] and a["classification"]["capacity"] and a["markers"][0]["reason"]=="health_or_governor"
    assert "never-print-me" not in json.dumps(a)
    try:summarize({"ok":True,"job":{"id":"other"}},IDS[0]);raise AssertionError("identity")
    except ValueError:pass
    print("PINECREST_READ_ONLY_HOST_RESULT_FIXTURE_PASS")
  else:
    ident=sys.argv[1]
    if ident not in IDS:raise ValueError("unapproved_job")
    print(json.dumps(summarize(json.load(sys.stdin),ident),separators=(",",":")))
