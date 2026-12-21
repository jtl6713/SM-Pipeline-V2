#!/usr/bin/env bash
set -euo pipefail
test -n "$QA_BASE" && test -n "$QA_TOKEN"
command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null
base="$QA_BASE"
auth=(-H "Authorization: Bearer $QA_TOKEN")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p evidence-2593
failures=0
if curl --fail --silent --show-error --max-time 90 --max-filesize 30000000 "${auth[@]}" -H 'Accept: application/json' "$base/api/factory/desk" -o "$tmp/desk.json"; then
  if ! node - "$tmp/desk.json" <<'NODE'
const d=JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8'));
if(d.ok!==true||d.read_source!=='supabase') throw Error('Factory authority not verified');
const rows=Object.entries(d.lanes||{}).flatMap(([lane,cards])=>Array.isArray(cards)?cards.map(c=>({lane,c})):[]);
for(const [n,id,profile] of [[11032,'recXlCf1u9NOY5TRK','recT2rbKX3MF7cVFU'],[11035,'rec41qXdPgUTOF3p9','recpNlNn6U6eq0M9r'],[11036,'rec85K1JEs728lA8s','recpNlNn6U6eq0M9r']]){
  const matches=rows.filter(({c})=>Number(c.output_id)===n&&c.id===id);
  const c=matches[0]?.c;
  const result={output:n,matches:matches.length,lane:matches[0]?.lane||null,status:c?.output_status||null,can_preview:c?.can_preview===true,profile_verified:c?.profile_id===profile};
  console.log('2593_FACTORY='+JSON.stringify(result));
  if(matches.length!==1||!result.profile_verified||!result.can_preview)process.exitCode=1;
}
NODE
  then failures=$((failures+1)); fi
else
  echo '2593_FACTORY=authentication_or_route_unverified'
  failures=$((failures+1))
fi
for target in 11032:recXlCf1u9NOY5TRK 11035:rec41qXdPgUTOF3p9 11036:rec85K1JEs728lA8s; do
  IFS=: read -r n id <<< "$target"
  url="$base/api/factory/outputs/$id/preview"
  video="$tmp/$n.mp4"
  identity="$base/api/outputs/$id/creative"
  if ! curl --fail --silent --show-error --max-time 60 "${auth[@]}" "$identity" -o "$tmp/$n-before.json"; then
    echo "2593_MEDIA output=$n identity=FAIL"; failures=$((failures+1)); continue
  fi
  if ! curl --fail --silent --show-error --max-time 30 --max-filesize 1 "${auth[@]}" -H 'Range: bytes=0-0' -D "$tmp/$n-range.headers" "$url" -o "$tmp/$n-range"; then
    echo "2593_MEDIA output=$n range=FAIL"; failures=$((failures+1)); continue
  fi
  total=$(sed -nE 's/^[Cc]ontent-[Rr]ange: bytes 0-0\/([0-9]+)\r?$/\1/p' "$tmp/$n-range.headers")
  if [[ ! "$total" =~ ^[0-9]+$ ]] || [[ $(wc -c < "$tmp/$n-range") != 1 ]]; then
    echo "2593_MEDIA output=$n range_identity=FAIL"; failures=$((failures+1)); continue
  fi
  if ! curl --fail --silent --show-error --max-time 90 --max-filesize 50000000 "${auth[@]}" -H 'Accept: video/mp4' "$url" -o "$video"; then
    echo "2593_MEDIA output=$n preview=FAIL"; failures=$((failures+1)); continue
  fi
  if [[ $(wc -c < "$video") != "$total" ]] || ! curl --fail --silent --show-error --max-time 60 "${auth[@]}" "$identity" -o "$tmp/$n-after.json" || ! cmp -s "$tmp/$n-before.json" "$tmp/$n-after.json"; then
    echo "2593_MEDIA output=$n stable_revision=FAIL"; failures=$((failures+1)); continue
  fi
  jq -e --argjson n "$n" --arg id "$id" '.ok==true and .output_id==$n and .id==$id and (.job_id|type)=="string" and (.final_file_id|type)=="string"' "$tmp/$n-after.json" >/dev/null
  cp "$tmp/$n-after.json" "evidence-2593/$n-revision.json"
  sha=$(sha256sum "$video" | cut -d' ' -f1)
  printf 'output=%s sha256=%s bytes=%s\n' "$n" "$sha" "$(wc -c < "$video")" | tee "evidence-2593/$n-identity.txt"
  if ! ffprobe -v error -show_streams -show_format -of json "$video" > "evidence-2593/$n-probe.json" || ! ffmpeg -v error -xerror -i "$video" -map 0:v:0 -map 0:a:0 -f null - >/dev/null 2>&1; then
    echo "2593_MEDIA output=$n decode=FAIL"; failures=$((failures+1)); continue
  fi
  if ! ffmpeg -hide_banner -nostats -i "$video" -map 0:a:0 -af loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json -f null - 2> "$tmp/$n-loudness.log"; then
    echo "2593_MEDIA output=$n loudness_measure=FAIL"; failures=$((failures+1)); continue
  fi
  if ! python - "$tmp/$n-loudness.log" "evidence-2593/$n-probe.json" "evidence-2593/$n-loudness.json" <<'PY'
import json,math,re,sys
from pathlib import Path
raw=Path(sys.argv[1]).read_text()
blocks=re.findall(r'\{[^{}]*\}',raw,re.S)
matches=[json.loads(b) for b in blocks if 'input_i' in b]
if len(matches)!=1: raise SystemExit('Missing measured loudness')
m=matches[0]; Path(sys.argv[3]).write_text(json.dumps(m,indent=2))
probe=json.loads(Path(sys.argv[2]).read_text())
v=[s for s in probe.get('streams',[]) if s.get('codec_type')=='video']
a=[s for s in probe.get('streams',[]) if s.get('codec_type')=='audio']
i=float(m['input_i']); peak=float(m['input_tp'])
# Conservative incident-specific screening, not a universal creative standard.
ok=bool(v and a and v[0].get('width')==1080 and v[0].get('height')==1920 and math.isfinite(i) and i>=-24 and math.isfinite(peak) and peak<=0)
print(json.dumps({'integrated_lufs':i if math.isfinite(i) else None,'true_peak_db':peak if math.isfinite(peak) else None,'technical_audio_screen_pass':ok}))
if not ok: raise SystemExit(1)
PY
  then failures=$((failures+1)); fi
  if ! ffmpeg -v error -i "$video" -vf 'fps=1/3,scale=240:-2,tile=5x2' -frames:v 1 -y "evidence-2593/$n-contact.png"; then
    echo "2593_MEDIA output=$n contact_sheet=FAIL"; failures=$((failures+1))
  fi
done
echo "2593_TECHNICAL_FAILURES=$failures"
echo 'A technical pass is not a creative pass: compare actual SHA to corrected revision; inspect contact sheets, listen to audio and verify formal owner review separately.'
test "$failures" -eq 0
