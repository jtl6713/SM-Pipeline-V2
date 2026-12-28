"""Read-only view of three pipeline states that live only in Cloudflare (#4874).

1. Scheduling lanes that are locked, and the reservation that locked each one.
2. Ready-production queue: counts by city and status, plus the exact ideas asked for.
3. Automatic pickers: when each one last ran and whether a run never finished.

Uses a short-lived helper Worker with GET-only code on an unguessable route,
deleted in `finally`. It writes nothing to storage, the database or a provider.
"""
import json, os, re, secrets, subprocess, sys, tempfile, time, urllib.error, urllib.request
from pathlib import Path

IDEA = re.compile(r"rec[A-Za-z0-9]{14}")
MAX_IDEAS = 60
SOURCE = """
const IDS=__IDS__, ROUTE=__ROUTE__;
const LANES='studio/state/schedule-reservation-lanes/v1/', JOBS='studio/state/ready-production/v1/jobs/';
const pick=(o,keys)=>o?Object.fromEntries(keys.map(k=>[k,o[k]??null])):null;
async function lanes(env){
  const list=await env.STUDIO_MEDIA.list({prefix:LANES,limit:100}), out=[];
  for(const o of list.objects){
    const s=JSON.parse(await (await env.STUDIO_MEDIA.get(o.key)).text());
    if(!s?.lane?.lock_key)continue;
    const ns=env.STUDIO_SCHEDULE_RESERVATIONS;
    const r=await ns.get(ns.idFromName(s.lane.lock_key)).fetch(new Request('https://schedule-reservation/status',{method:'GET'}));
    const live=r.ok?await r.json():null;
    if(live&&!live.quarantine)continue;
    out.push({lane:s.lane.lock_key,live:!!live,quarantine:live?.quarantine||null,
      lock:pick(live?.lock,['state','fencing_generation','reservation_id','platform_output_record_id','recovery_reason','last_error']),
      active:pick(live?.active_reservation,['reservation_id','fencing_generation','platform_output_record_id','action','state','selected_iso','previous_iso','authoritative_iso','commit_started_timestamp','recovery_reason','recovery_probe'])});
  }
  return {scanned:list.objects.length,truncated:list.truncated,locked:out};
}
async function queue(env){
  const counts={}; let cursor, total=0;
  for(let page=0;page<5;page++){
    const l=await env.STUDIO_MEDIA.list({prefix:JOBS,limit:1000,cursor,include:['customMetadata']});
    for(const o of l.objects){total++;const k=(o.customMetadata?.ready_profile||'?')+' '+(o.customMetadata?.ready_status||'?');counts[k]=(counts[k]||0)+1;}
    if(!l.truncated)break; cursor=l.cursor;
  }
  const jobs=[];
  for(const id of IDS){
    const o=await env.STUDIO_MEDIA.get(JOBS+id+'.json');
    jobs.push(o?{id,...pick(JSON.parse(await o.text()),['status','stage','attempts','next_attempt_ms','lease_expires_ms','last_error','updated_at'])}:{id,status:'no_job'});
  }
  return {total,counts,jobs};
}
async function pickers(env){
  const out=[];
  for(const lane of ['asset_ready_ideas','stuck_production','past_due','failed']){
    const o=await env.STUDIO_MEDIA.get('studio/state/recovery-4874/priority-admission-v1/'+lane+'.json');
    const s=o?JSON.parse(await o.text()):null;
    out.push({lane,...pick(s,['schema','owner','epoch','lastSlot']),in_flight:pick(s?.inFlight,['slot','startedAt']),
      last:pick(s?.lastReceipt,['slot','at','outcome']),native:pick(s?.lastReceipt?.native,['status','examined','queued','errors'])});
  }
  return out;
}
export default {async fetch(req,env){
  if(req.method!=='GET'||new URL(req.url).pathname!==ROUTE)return new Response('Not found',{status:404});
  try{return Response.json({read_only:true,lanes:await lanes(env),queue:await queue(env),pickers:await pickers(env)},{headers:{'Cache-Control':'no-store'}});}
  catch(e){return Response.json({read_only:true,error:String(e?.message||e).slice(0,200)});}
}};
"""


def ideas(raw):
    ids = [x for x in re.split(r"[\s,]+", raw.strip()) if x]
    if len(ids) > MAX_IDEAS or len(set(ids)) != len(ids) or not all(IDEA.fullmatch(x) for x in ids):
        raise ValueError("ideas must be up to 60 different record ids")
    return ids


def build(ids, route):
    return SOURCE.replace("__IDS__", json.dumps(ids)).replace("__ROUTE__", json.dumps(route))


def selftest():
    assert ideas("") == [] and ideas("rec0dOQCoXXu6YSKw, rec1PWknOAkDmgDad") == ["rec0dOQCoXXu6YSKw", "rec1PWknOAkDmgDad"]
    for bad in ("nope", "rec0dOQCoXXu6YSKw rec0dOQCoXXu6YSKw", "rec1'];x//"):
        try:
            ideas(bad)
        except ValueError:
            continue
        raise AssertionError(bad)
    source = build(["rec0dOQCoXXu6YSKw"], "/x")
    for write in (".put(", ".delete(", "'POST'", "'PUT'", "'PATCH'", "'DELETE'"):
        assert write not in source, write
    with tempfile.TemporaryDirectory() as d:
        path = Path(d) / "worker.mjs"
        path.write_text(source)
        subprocess.run(["node", "--check", str(path)], check=True)
    print("selftest=PASS")


def main():
    ids = ideas(os.environ.get("IDEAS", ""))
    token = os.environ["CLOUDFLARE_API_TOKEN"]
    api = "https://api.cloudflare.com/client/v4/accounts/" + os.environ["CLOUDFLARE_ACCOUNT_ID"]

    def call(method, path, body=None):
        req = urllib.request.Request(api + path, data=body, method=method,
                                     headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=35) as res:
                return res.status, json.loads(res.read(1 << 20))
        except urllib.error.HTTPError as e:
            return e.code, None

    def need(result):
        status, data = result
        if status != 200 or not data or data.get("success") is not True:
            raise RuntimeError("cloudflare_%s" % status)
        return data["result"]

    live = "/workers/scripts/chicagoshining-studio-api"
    version = max(need(call("GET", live + "/deployments"))["deployments"][0]["versions"], key=lambda v: v["percentage"])["version_id"]
    bound = need(call("GET", live + "/versions/" + version))["resources"]["bindings"]
    bucket, = [b["bucket_name"] for b in bound if b["type"] == "r2_bucket" and b["name"] == "STUDIO_MEDIA"]
    space, = [b["namespace_id"] for b in bound if b["type"] == "durable_object_namespace" and b["name"] == "STUDIO_SCHEDULE_RESERVATIONS"]
    helper = "issue4874-state-readonly-%s-%s" % (os.environ["GITHUB_RUN_ID"], os.environ["GITHUB_RUN_ATTEMPT"])
    path, route = "/workers/scripts/" + helper, "/" + secrets.token_urlsafe(48)
    if call("GET", path + "/settings")[0] != 404:
        raise RuntimeError("helper_already_exists")
    meta = {"main_module": "worker.mjs", "compatibility_date": "2026-10-01", "bindings": [
        {"type": "r2_bucket", "name": "STUDIO_MEDIA", "bucket_name": bucket},
        {"type": "durable_object_namespace", "name": "STUDIO_SCHEDULE_RESERVATIONS", "namespace_id": space}]}
    result, owned = None, False
    try:
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "worker.mjs").write_text(build(ids, route))
            (Path(d) / "metadata.json").write_text(json.dumps(meta))
            owned = True
            put = subprocess.run(["curl", "-fsS", "--max-time", "45", "-X", "PUT", api + path + "/content",
                "-H", "Authorization: Bearer " + token, "-F", "metadata=@%s/metadata.json;type=application/json" % d,
                "-F", "worker.mjs=@%s/worker.mjs;type=application/javascript+module;filename=worker.mjs" % d], capture_output=True)
            if put.returncode or json.loads(put.stdout).get("success") is not True:
                raise RuntimeError("helper_upload_failed")
            need(call("POST", path + "/subdomain", b'{"enabled":true,"previews_enabled":false}'))
            domain = need(call("GET", "/workers/subdomain"))["subdomain"]
            out = Path(d) / "out.json"
            for _ in range(18):
                got = subprocess.run(["curl", "-sS", "--max-time", "60", "-o", str(out), "-w", "%{http_code}",
                    "https://%s.%s.workers.dev%s" % (helper, domain, route)], capture_output=True, text=True)
                if got.stdout.strip() == "200":
                    try:
                        result = json.loads(out.read_text())
                        break
                    except ValueError:
                        pass
                time.sleep(5)
    finally:
        if owned:
            call("DELETE", path)
            if call("GET", path + "/settings")[0] != 404:
                raise RuntimeError("helper_cleanup_unverified")
            print("helper_deleted=true")
    if not result or result.get("read_only") is not True or result.get("error"):
        raise RuntimeError("no_result " + str((result or {}).get("error")))
    for lane in result["lanes"]["locked"]:
        print("LANE_LOCKED=" + json.dumps(lane, separators=(",", ":")))
    for lane in result["pickers"]:
        print("PICKER=" + json.dumps(lane, separators=(",", ":")))
    print("LANES=" + json.dumps({k: result["lanes"][k] for k in ("scanned", "truncated")}))
    print("QUEUE=" + json.dumps({k: result["queue"][k] for k in ("total", "counts")}, sort_keys=True))
    for job in result["queue"]["jobs"]:
        print("JOB=" + json.dumps(job, separators=(",", ":")))


if __name__ == "__main__":
    selftest() if "--self-test" in sys.argv else main()
