/**
 * #4038 acceptance streak: durable daily evidence that Home APPROVED · PAST DUE
 * stayed at 0. N = 7 America/Chicago calendar days. Measure-only — no mutations.
 */
export const PAST_DUE_ZERO_STREAK_KEY = "studio/state/4038-past-due-zero-streak/v1.json";
export const PAST_DUE_ZERO_STREAK_DAYS = 7;
export const PAST_DUE_ZERO_STREAK_TZ = "America/Chicago";

const validCount = (n) => Number.isSafeInteger(n) && n >= 0;
const validTime = (t) => Number.isSafeInteger(t) && t > 0;

export function chicagoCalendarDay(ms, timeZone = PAST_DUE_ZERO_STREAK_TZ) {
  if (!validTime(ms)) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(ms));
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  if (!year || !month || !day) return null;
  return `${year}-${month}-${day}`;
}

function shiftChicagoDay(dayKey, deltaDays) {
  const [y, m, d] = String(dayKey || "").split("-").map(Number);
  if (![y, m, d].every(Number.isFinite) || !Number.isSafeInteger(deltaDays)) return null;
  let probe = Date.UTC(y, m - 1, d, 18, 0, 0) + deltaDays * 24 * 60 * 60 * 1000;
  // Nudge until the Chicago civil label moves the intended number of days.
  const start = chicagoCalendarDay(Date.UTC(y, m - 1, d, 18, 0, 0));
  if (!start) return null;
  for (let i = 0; i < 6; i++) {
    const label = chicagoCalendarDay(probe);
    if (!label) return null;
    if (deltaDays > 0 && label > start) return label;
    if (deltaDays < 0 && label < start) return label;
    if (deltaDays === 0) return label;
    probe += (deltaDays > 0 ? 1 : -1) * 6 * 60 * 60 * 1000;
  }
  return chicagoCalendarDay(probe);
}

export function consecutiveZeroStreakDays(zeroDays, endDay) {
  const set = new Set((zeroDays || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""))));
  if (!set.has(endDay)) return 0;
  let count = 0;
  let cursor = endDay;
  while (set.has(cursor)) {
    count += 1;
    cursor = shiftChicagoDay(cursor, -1);
    if (!cursor) break;
  }
  return count;
}

export function nextPastDueZeroStreak(prior, head, nowMs, {
  requiredDays = PAST_DUE_ZERO_STREAK_DAYS,
  timeZone = PAST_DUE_ZERO_STREAK_TZ,
} = {}) {
  if (!head || !validCount(head.homePastDueCount) || !validTime(head.observedAt) || head.observedAt > nowMs) {
    return null;
  }
  if (prior && validTime(prior.observedAt) && prior.observedAt >= head.observedAt) return null;
  const day = chicagoCalendarDay(head.observedAt, timeZone);
  if (!day) return null;

  const days = Array.isArray(prior?.zero_days)
    ? prior.zero_days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")))
    : [];

  if (head.homePastDueCount !== 0) {
    return {
      version: 1,
      status: "broken",
      observedAt: head.observedAt,
      count: head.homePastDueCount,
      zero_days: [],
      streak_days: 0,
      required_days: requiredDays,
      acceptance_met: false,
      broken_on: day,
      time_zone: timeZone,
    };
  }

  const nextDays = days.includes(day) ? days : [...days, day];
  const bounded = nextDays.length > Math.max(requiredDays + 14, 21)
    ? nextDays.slice(-Math.max(requiredDays + 14, 21))
    : nextDays;
  const streak = consecutiveZeroStreakDays(bounded, day);
  const acceptance = streak >= requiredDays;
  return {
    version: 1,
    status: acceptance ? "acceptance_met" : "tracking",
    observedAt: head.observedAt,
    count: 0,
    zero_days: bounded,
    streak_days: streak,
    required_days: requiredDays,
    acceptance_met: acceptance,
    time_zone: timeZone,
  };
}

export async function recordPastDueZeroStreak(bucket, head, {
  now = Date.now(),
  requiredDays = PAST_DUE_ZERO_STREAK_DAYS,
} = {}) {
  if (!bucket?.get || !bucket?.put) return { status: "unavailable" };
  const nowMs = typeof now === "function" ? now() : now;
  const priorObj = await bucket.get(PAST_DUE_ZERO_STREAK_KEY);
  let prior = null;
  if (priorObj) {
    try {
      prior = typeof priorObj.json === "function" ? await priorObj.json() : JSON.parse(await priorObj.text());
    } catch {
      prior = null;
    }
  }
  const next = nextPastDueZeroStreak(prior, head, nowMs, { requiredDays });
  if (!next) return { status: "no_new_verified_sample" };
  const saved = await bucket.put(PAST_DUE_ZERO_STREAK_KEY, JSON.stringify(next), {
    httpMetadata: { contentType: "application/json", cacheControl: "private, no-store" },
  });
  if (!saved) return { status: "contended" };
  return {
    status: next.status,
    streak_days: next.streak_days,
    acceptance_met: next.acceptance_met,
    zero_days: next.zero_days,
    observedAt: next.observedAt,
  };
}
