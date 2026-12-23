import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.ts';
import { demoConfig, demoDeps, seedDemo } from '../src/demo.ts';
import { buildDashboard } from '../src/refresh.ts';
import { at, useTempDataDir } from './helpers.ts';

test('[P-04] 展示模式：平日、週末都有完整畫面', async () => {
  for (const time of ['2026-12-17 09:00', '2026-12-19 09:00', '2026-12-20 23:30', '2026-12-21 00:10']) {
    useTempDataDir();
    const now = at(time);
    const cfg = demoConfig(loadConfig('/nonexistent'));
    await seedDemo(cfg, demoDeps(cfg, () => now), now);
    const d = buildDashboard(cfg, now);
    assert.equal(d.demo, true);
    for (const card of [d.daily, d.lunch, d.leave, d.mrs, d.news]) assert.equal(card.status.ok, true, time);
    assert.equal(d.lunch.days.length, 5);
    assert.equal(d.leave.rows.length, 3);
    assert.deepEqual([d.mrs.review.length, d.mrs.mine.length, d.mrs.waitingApproval, d.mrs.botMrs], [2, 2, 1, 3]);
    assert.ok(d.news.newCount > 0 && d.news.items.length === 8);
    assert.equal(d.todos.length, 5);
  }
});
