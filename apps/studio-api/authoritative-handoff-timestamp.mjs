// Canonical UTC receipt timestamps may come from PostgreSQL (up to six
// fractional digits, +00:00) or the Worker (millisecond precision, Z).
// Preserve the original UTC instant, including microseconds; reject missing
// or non-UTC zones, impossible calendar dates and noncanonical coercions.
export function handoffTimestamp(value) {
  const m=typeof value==="string"&&value.match(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(?:Z|\+00:00)$/);
  if(!m)return NaN;
  const base=Date.parse(m[1]+".000Z");
  if(!Number.isFinite(base)||new Date(base).toISOString().slice(0,19)!==m[1])return NaN;
  const micros=base*1000+Number((m[2]||"").padEnd(6,"0"));
  return Number.isSafeInteger(micros)?micros/1000:NaN;
}
export function handoffIso(ms) {
  const micros=Math.round(ms*1000),floor=Math.floor(micros/1000),remainder=micros-floor*1000;
  const iso=new Date(floor).toISOString();
  return remainder?iso.slice(0,-1)+String(remainder).padStart(3,"0")+"Z":iso;
}
export function exactHandoffElapsedMs(end,start) {
  return (Math.round(end*1000)-Math.round(start*1000))/1000;
}
