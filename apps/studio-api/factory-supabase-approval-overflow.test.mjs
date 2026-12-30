import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as mae from './mae-schedule.mjs';

const source = readFileSync(new URL('./factory-supabase-approval.mjs', import.meta.url), 'utf8');
const body = source.match(/async function factorySupabaseNextApprovedSlot[\s\S]*?\n}/)[0];
const base = Date.parse('2026-12-27T05:00:00Z');
class Clock extends Date {
  constructor(...args) { super(...(args.length ? args : [base])); }
}
function fixture(fullDays, limit = 90, saved = '30') {
  const rows = [];
  for (let day = 0; day < fullDays; day++) {
    for (let minute = 240; minute <= 1320; minute += 120) {
      rows.push({ scheduled_post_date: new Date(base + (1440 * day + minute) * 60000).toISOString() });
    }
  }
  const reads = [];
  async function supabaseRest(env, query) {
    const params = new URLSearchParams(query.split('?')[1]);
    const [lo, hi] = params.getAll('scheduled_post_date').map(v => Date.parse(v.slice(v.indexOf('.')+1)));
    reads.push([lo, hi]);
    return rows.filter(r => Date.parse(r.scheduled_post_date) >= lo && Date.parse(r.scheduled_post_date) < hi);
  }
  const scope = { ...mae, UUID: /./, Date: Clock, supabaseRest,
    readSupabasePipelineSetting: async () => saved === null ? null : { fields: { Setting_Value: saved } },
    seasonalWindow: (_, zone, days) => ({ horizonDays: Math.min(days, limit) }) };
  const pick = Function(...Object.keys(scope), 'return ' + body)(...Object.values(scope));
  return { reads, run: () => pick({}, { profileUuid: 'test', profileTimeZone: 'America/New_York',
    row: { platform: 'Instagram', airtable_record_id: 'target' } }) };
}
test('Factory reuses verified buffer for day 31 and reads only new dates beyond it', async () => {
  for (const days of [0, 30, 33]) {
    const { reads, run } = fixture(days);
    assert.equal(Math.floor((Date.parse((await run()).iso) - base) / 86400000), days);
    assert.equal(reads.length, days === 33 ? 2 : 1);
    if (reads.length === 2) assert.equal(reads[0][1], reads[1][0]);
  }
});
test('Factory respects the seasonal cutoff even when every gap is occupied', async () => {
  await assert.rejects(fixture(30, 30).run(), /no verified future MAE/);
});
test('Factory approval uses the saved publication window, and 90 days when it cannot be read', async () => {
  const taken = saved => fixture(0, 90, saved);
  for (const saved of ['90', null, 'bad']) {
    const f = taken(saved); await f.run();
    assert.equal(Math.round((f.reads[0][1] - f.reads[0][0]) / 86400000), 92);
  }
  const short = taken('45'); await short.run();
  assert.equal(Math.round((short.reads[0][1] - short.reads[0][0]) / 86400000), 47);
});
test('the Operations page loads the saved window instead of showing its built-in number', () => {
  const app = readFileSync(new URL('../studio-web/assets/app-item4-1008.js', import.meta.url), 'utf8');
  assert.match(app, /operationsControlTab === "global"\) \{[^}]*\}\); void loadOperationsScheduleSettings\(\); \}/);
  assert.equal(mae.MAE_SUGGEST_HORIZON_DAYS, 90);
});
