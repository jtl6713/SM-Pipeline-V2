#!/usr/bin/env bash
# Exact expected statuses remain mandatory. Delay only edge-route 404
# propagation on scoped probes; no retry accepts an unexpected result.
expect_ready_diagnostic_http() {
  local expected="$1" method="$2" url="$3" code attempt
  case "$expected" in 400|405|404) ;; *) return 1 ;; esac
  case "$method" in GET|POST) ;; *) return 1 ;; esac
  for attempt in 1 2 3 4; do
    if ! code="$(curl -sS --max-time 15 -X "$method" -o /dev/null -w '%{http_code}' "$url")"; then
      echo "ready_diagnostic_negative_probe_transport_failed expected=$expected attempt=$attempt" >&2
      return 1
    fi
    if [[ "$code" == "$expected" ]]; then
      echo "ready_diagnostic_negative_probe_verified expected=$expected http=$code attempt=$attempt"
      return 0
    fi
    if [[ "$code" != "404" || "$expected" == "404" || "$attempt" == "4" ]]; then
      echo "ready_diagnostic_negative_probe_mismatch expected=$expected http=$code attempt=$attempt" >&2
      return 1
    fi
    echo "ready_diagnostic_scoped_bridge_not_ready expected=$expected http=$code attempt=$attempt"
    sleep 2
  done
  return 1
}

# A scoped positive GET can hit the same Cloudflare 1042 propagation window.
# Retry ONLY the exact platform error observed in protected deployment logs.
# 200 is returned to the caller's unchanged strict JSON schema/identity gate;
# malformed 200, ordinary 404, transport, auth or server errors never retry.
get_ready_diagnostic_200() {
  local url="$1" output="$2" code attempt
  for attempt in 1 2 3 4; do
    if ! code="$(curl -sS --max-time 60 -o "$output" -w '%{http_code}' "$url")"; then
      echo "ready_diagnostic_positive_transport_failed attempt=$attempt" >&2
      return 1
    fi
    if [[ "$code" == "200" ]]; then
      echo "ready_diagnostic_positive_http_verified attempt=$attempt" >&2
      return 0
    fi
    if [[ "$code" != "404" || "$attempt" == "4" ]] || [[ $(wc -c < "$output") -gt 32 || "$(cat "$output")" != "error code: 1042" ]]; then
      echo "ready_diagnostic_positive_probe_mismatch http=$code attempt=$attempt" >&2
      return 1
    fi
    echo "ready_diagnostic_positive_bridge_not_ready http=404 attempt=$attempt" >&2
    sleep 2
  done
  return 1
}
