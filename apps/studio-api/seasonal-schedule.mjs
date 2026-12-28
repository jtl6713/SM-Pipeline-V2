import { exactDay } from "./key-dates.mjs";
import { maeZonedDateTimeParts, maeZonedWallToUtcMs } from "./mae-schedule.mjs";

// Editorial windows, not assertions of actual operation or reopening dates.
// https://www.chicagoparkdistrict.com/parks-facilities/clarence-f-buckingham-memorial-fountain
// https://www.mwrd.org/what-we-do/reducing-flooding/chicago-area-waterway-system-caws/centennial-fountain
const rules = [
  [/\bbuckingham\s*(?:memorial\s*)?fountain\b/i, 601, 930],
  [/\bcentennial\s*fountain\b/i, 501, 930],
];

function monthDay(value) {
  const [month, day] = value.split("-").map(Number);
  const check = new Date(Date.UTC(2025, month - 1, day));
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day)
    throw new Error("Invalid annual season date");
  return month * 100 + day;
}

export function publicationSeason(record) {
  const fields = record?.fields || record || {};
  const exact=fields.Studio_Key_Date||fields.error_messages?.Studio_Key_Date;
  if(exact)return {exact};
  const title = String(fields.Output_Title || fields.output_title || "");
  const caption = String(fields.Output_Caption || fields.output_caption || "");
  const copy = (title + " " + caption).replace(/[’]/g, "'").replace(/\s+/g, " ");
  // Optional internal line for other subjects, including winter seasons.
  const tag = String(fields.Output_Notes || fields.error_messages?.Output_Notes || "").match(/^\s*Season:\s*(\d\d-\d\d)\.\.(\d\d-\d\d)\s*$/im);
  const rule = rules.find(([pattern]) => pattern.test(copy));
  if (!tag && !rule) return null;
  const retrospective = /\b(?:look(?:ing)? back|throwback|archiv(?:al|e) footage|footage from last (?:summer|winter|season)|flashback)\b/i;
  const preview = /\b(?:closed for (?:the )?(?:season|winter)|not open yet|off[- ]season|paused for winter|waiting for .* to return|looking forward to .*return|reopening preview)\b/i;
  const current = /\b(?:visit (?:now|today)|open (?:now|today)|now open|running (?:today|now)|see it (?:now|today)|this weekend|tonight|happening now)\b/i;
  if (!current.test(copy) && (retrospective.test(copy) || preview.test(copy))) return null;
  const [start, end] = tag ? tag.slice(1).map(monthDay) : rule.slice(1);
  return { start, end };
}

export function inSeason(season, date, zone) {
  if (!season) return true;
  if(season.exact){
    const {year,month,day}=maeZonedDateTimeParts(date,zone);
    return season.exact===[year,String(month).padStart(2,"0"),String(day).padStart(2,"0")].join("-");
  }
  const { month, day } = maeZonedDateTimeParts(date, zone);
  const md = month * 100 + day;
  return season.start <= season.end
    ? md >= season.start && md <= season.end
    : md >= season.start || md <= season.end;
}

// Shift the existing bounded occupancy read and MAE search together.
// Never assume far-future dates outside the calendar read are vacant.
export function seasonalWindow(record, zone, horizonDays, clock = new Date()) {
  const season = publicationSeason(record);
  if (!season) return {};
  if(season.exact)return exactDay(season.exact,zone,clock);
  const { year, month, day } = maeZonedDateTimeParts(clock, zone);
  const deferred = !inSeason(season, clock, zone);
  const firstYear = year + Number(deferred && month * 100 + day > season.start);
  const now = deferred ? new Date(maeZonedWallToUtcMs(firstYear,
    Math.floor(season.start / 100), season.start % 100, 0, 0, zone)) : clock;
  const first = maeZonedDateTimeParts(now, zone);
  const endYear = first.year + Number(first.month * 100 + first.day > season.end);
  const lastCivil = Date.UTC(endYear, Math.floor(season.end / 100) - 1, season.end % 100);
  const firstCivil = Date.UTC(first.year, first.month - 1, first.day);
  const remaining = 1 + (lastCivil - firstCivil) / 86400000;
  return { season, now, calendarStartMs: now.getTime(), deferred,
    horizonDays: Math.min(horizonDays, remaining) };
}
