import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { runJob } from '../scripts/daily-job.ts';
import { at, useTempDataDir } from './helpers.ts';

beforeEach(() => { useTempDataDir(); });

function fakes(failTimes = 0) {
  const calls = { run: 0, open: 0, tries: 0 };
  return {
    calls,
    post: async () => { calls.tries++; if (calls.tries <= failTimes) throw new Error('ECONNREFUSED'); calls.run++; },
    open: async () => { calls.open++; },
    sleep: async () => {},
  };
}
const base = { fetchTime: '08:30', url: 'http://127.0.0.1:4577/' };

test('[S-04] 早於 8:30 什麼都不做', async () => {
  const f = fakes();
  assert.equal(await runJob({ ...base, ...f, now: at('2026-12-17 08:10') }), 'skipped-early');
  assert.equal(f.calls.tries, 0);
});

test('[S-05] 服務晚一點才起來：重試後觸發一次、開 Chrome 一次；同一天再跑不再開', async () => {
  const f = fakes(2);
  assert.equal(await runJob({ ...base, ...f, now: at('2026-12-17 08:52') }), 'done');
  assert.equal(f.calls.run, 1);
  assert.equal(f.calls.open, 1);
  const g = fakes();
  await runJob({ ...base, ...g, now: at('2026-12-17 13:00') });
  assert.equal(g.calls.run, 1);
  assert.equal(g.calls.open, 0);
});

test('[S-06] 服務一直連不上：丟錯、不開 Chrome', async () => {
  const f = fakes(1000);
  await assert.rejects(runJob({ ...base, ...f, now: at('2026-12-17 08:31') }), /SERVICE_DOWN/);
  assert.equal(f.calls.open, 0);
  assert.equal(f.calls.tries, 30);
});
