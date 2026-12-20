"""Disposable service only: transaction order, allocation contention, quarantine."""
import os
import subprocess
import time

PSQL = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"]
P = "00000000-0000-4000-8000-000000000001"
TOKEN = "SELECT public.studio_home_scoped_revision_5098(ARRAY['rec00000000000001']);"

def run(sql):
    proc = subprocess.run(PSQL, input=sql, text=True, capture_output=True, check=True, timeout=30)
    return proc.stdout.strip()

def tx():
    return subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, text=True, bufsize=1)

def statement(proc, sql, marker):
    proc.stdin.write(sql + "\nSELECT '" + marker + "';\n")
    proc.stdin.flush()
    for line in proc.stdout:
        if line.strip() == marker:
            return
    raise RuntimeError(proc.stderr.read())

def finish(proc):
    statement(proc, "COMMIT;", "committed")
    proc.stdin.close()
    assert proc.wait(timeout=15) == 0, proc.stderr.read()

def token():
    result = run(TOKEN)
    assert len(result) == 64, f"expected valid receipt, got length {len(result)}"
    return result

base = token()
one, two = tx(), tx()
try:
    statement(one, f"BEGIN; INSERT INTO public.platform_outputs(content_profile_id) VALUES ('{P}');", "first")
    statement(two, f"BEGIN; INSERT INTO public.platform_outputs(content_profile_id) VALUES ('{P}');", "second")
    assert token() == base, "uncommitted changes must not alter digest"
    finish(two)
    second = token()
    assert second != base, "later-assigned transaction committed first"
    finish(one)
    assert token() not in (base, second), "later commit must not hide older xid or ABA"
finally:
    for proc in (one, two):
        if proc.poll() is None:
            proc.kill()
print("PASS reverse commit order and uncommitted visibility")

# Simulate the preferred stripe held by a different transaction. The writer
# must select a free stripe without waiting, even with a client-set GUC.
held, writer = tx(), tx()
try:
    statement(held, "BEGIN; SELECT pg_advisory_xact_lock(50985098,5);", "held")
    start = time.monotonic()
    statement(writer, f"BEGIN; SET LOCAL studio_home_revision_5098.stripe='5'; SET LOCAL lock_timeout='250ms'; INSERT INTO public.platform_outputs(content_profile_id) VALUES ('{P}');", "writer")
    finish(writer)
    elapsed = time.monotonic() - start
    assert elapsed < 5, f"unexpected allocation time {elapsed}"
    finish(held)
finally:
    for proc in (held, writer):
        if proc.poll() is None:
            proc.kill()
print("PASS occupied stripe falls back without lock wait")

# All writer stripes busy: source write is still successful and its committed
# quarantine marker disables proof. Roll back test only to leave fixture usable.
holder, overflow = tx(), tx()
try:
    baseline = token()
    statement(holder, "BEGIN; SELECT pg_advisory_xact_lock(50985098,i) FROM generate_series(0,127) i;", "held_all")
    statement(overflow, f"BEGIN; SET LOCAL lock_timeout='250ms'; INSERT INTO public.platform_outputs(content_profile_id) VALUES ('{P}');", "wrote")
    assert token() == baseline, "uncommitted quarantine must not invalidate"
    finish(overflow)
    assert run(TOKEN) == "", "committed exhaustion marker must disable certification"
    finish(holder)
finally:
    for proc in (holder, overflow):
        if proc.poll() is None:
            proc.kill()
print("PASS saturated allocation commits business write and fails certification closed")
# Test-only cleanup: never permitted on the production metadata table. The
# isolated database is disposed after tests; no runtime reset mechanism exists.
run("TRUNCATE studio_home_revision_5098.quarantine;")
assert len(token()) == 64
