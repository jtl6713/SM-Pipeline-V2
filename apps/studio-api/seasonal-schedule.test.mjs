import test from "node:test";
import assert from "node:assert/strict";
import { seasonalWindow, inSeason, publicationSeason } from "./seasonal-schedule.mjs";
import { maeScheduleNextSlot } from "./mae-schedule.mjs";

const zone = "America/Chicago";
const winter = new Date("2026-12-27T16:00:00Z");
const row = (Output_Title, Output_Caption = "", Output_Notes = "") =>
  ({ fields: { Output_Title, Output_Caption, Output_Notes } });

for (const [name, month] of [["Buckingham Fountain", "06"], ["Nicholas J. Melas Centennial Fountain", "05"]]) {
  test(name + " shifts one bounded calendar and respects existing reservations", () => {
    const window = seasonalWindow(row(name), zone, 30, winter);
    assert.equal(window.deferred, true);
    assert.equal(window.horizonDays, 30);
    assert.equal(window.calendarStartMs, Date.parse("2027-" + month + "-01T05:00:00Z"));
    const slot = maeScheduleNextSlot({ timeZone: zone, ...window });
    assert.ok(slot.ok && slot.iso.startsWith("2027-" + month));
    const next = maeScheduleNextSlot({ timeZone: zone, ...window, platformOccupiedMs: [Date.parse(slot.iso)] });
    assert.ok(next.ok && next.iso !== slot.iso);
    assert.ok(inSeason(window.season, new Date(next.iso), zone));
  });
}
test("Chicago midnight and season end constrain overflow", () => {
  const r = row("Water cannon", "Centennial Fountain");
  const last = seasonalWindow(r, zone, 30, new Date("2026-10-01T04:40Z"));
  assert.equal(last.horizonDays, 1);
  assert.equal(maeScheduleNextSlot({ ...last, timeZone: zone }).ok, false);
  assert.equal(seasonalWindow(r, zone, 30, new Date("2026-10-01T05:00Z")).deferred, true);
});
test("explicit retrospective and preview are allowed, misleading current invitations are not", () => {
  for (const caption of ["A look back at last summer", "Not open yet, looking forward to spring", "Archival footage"]) {
    assert.equal(publicationSeason(row("Buckingham Fountain", caption)), null);
    assert.ok(publicationSeason(row("Buckingham Fountain", caption + ". Visit today!")));
  }
  assert.deepEqual(seasonalWindow(row("Grant Park"), zone, 30, winter), {});
});
test("annual internal season can span New Year without guessing from city or month", () => {
  const r = row("Ice skating", "", "Season: 11-15..02-28");
  assert.equal(seasonalWindow(r, zone, 30, winter).deferred, false);
  const next = seasonalWindow(r, zone, 30, new Date("2027-07-15T12:00Z"));
  assert.equal(next.now.toISOString(), "2027-11-15T06:00:00.000Z");
  assert.throws(() => publicationSeason(row("Ice", "", "Season: 11-15..02-31")));
});

import vm from "node:vm";
import fs from "node:fs";
import * as mae from "./mae-schedule.mjs";

test("Factory approval uses one shifted strict calendar, preserves conflicts and rejects out-of-season overrides", async () => {
  const source = n => fs.readFileSync(new URL("./worker-functions-0" + n + ".mjs", import.meta.url), "utf8");
  const approval = source(4).split("async function studioApproveOutputRecordAtomic")[1]
    .split("export async function approveOutputRecordForPublishing")[0];
  const fields = source(1).split("export function studioPublishScheduleFields")[1]
    .split("/*__STUDIO_WORKER_END:studioPublishScheduleFields")[0];
  const reads = [];
  const first = maeScheduleNextSlot({ timeZone: zone, ...seasonalWindow(row("Centennial Fountain"), zone, 30, winter) });
  const context = {
    ...mae, publicationSeason, inSeason,
    seasonalWindow: (record, tz, days) => seasonalWindow(record, tz, days, winter),
    HttpError: class extends Error { constructor(code, message) { super(message); this.code = code; } },
    f: (r, k) => r.fields[k],
    studioFirstLinkedId: () => null,
    studioEnsureNativePublishSlides: async (_, record) => record,
    studioInvalidateOccupiedScheduleCache: () => {},
    studioOccupiedSchedulesOrEmpty: async (_, options) => { reads.push(options); return {}; },
    studioOccupiedForLane: () => [],
    studioOccupiedForPlatform: () => [Date.parse(first.iso)],
    studioPublishHandoffFields: () => ({}),
    runAtomicScheduleTransaction: async (_, identity, handlers) => ({
      value: await handlers.plan({ occupied_reservations: [] }),
    }),
  };
  const approve = vm.runInNewContext("function studioPublishScheduleFields" + fields +
    "\n(async function studioApproveOutputRecordAtomic" + approval + ")", context);
  const record = { id: "fixture", fields: { Platform: "Instagram", Format: "Reel",
    Output_Title: "Centennial Fountain", Studio_Scheduled_At: "2026-12-30T17:00Z" } };
  const run = payload => approve({}, record, "", winter.toISOString(), payload,
    { profile: { id: "profile" }, timeZone: zone, horizonDays: 30 });
  const plan = await run({});
  assert.equal(reads.length, 1);
  assert.equal(reads[0].requireComplete, true);
  assert.equal(reads[0].calendarStartMs, Date.parse("2027-05-01T05:00Z"));
  assert.ok(plan.selectedIso.startsWith("2027-05-"));
  assert.notEqual(plan.selectedIso, first.iso);
  assert.equal(plan.patchFields.Studio_Scheduled_At, plan.selectedIso);
  await assert.rejects(run({ manual_schedule_override: true, scheduled_post_date: "2026-12-30T17:00Z" }),
    /Outside the seasonal window/);
});
