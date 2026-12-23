import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runSource, refreshQuick, runDaily, buildDashboard, type Deps } from '../src/refresh.ts';
import { loadConfig } from '../src/config.ts';
import { at, useTempDataDir } from './helpers.ts';

const cfg = loadConfig('/nonexistent');
const example = (name: string) => JSON.parse(readFileSync(new URL(`../examples/${name}.json`, import.meta.url), 'utf8'));

function deps(over: Partial<Deps> = {}): Deps & { calls: Record<string, number> } {
  const calls: Record<string, number> = {};
  const count = <T>(name: string, v: () => Promise<T>) => async () => { calls[name] = (calls[name] ?? 0) + 1; return v(); };
  return {
    calls,
    fetchLunch: count('lunch', async () => example('lunch')),
    fetchNews: count('news', async () => example('news')),
    fetchLeave: count('leave', async () => ({ leaves: [{ name: '小明', from: '2026-12-17 09:00', to: '2026-12-17 11:00', agent: '大衛' }] })),
    fetchMrs: count('mrs', async () => ({ reviewMrs: [], myMrs: [] })),
    fetchHolidays: count('holidays', async () => [readFileSync(new URL('./fixtures/holidays-2026.csv', import.meta.url), 'utf8')]),
    generateDaily: count('daily', async () => ({ yesterdayDate: '2026-12-16', yesterday: [{ text: '修驗證', tag: 'doc' }], today: [{ text: '看 MR', tag: 'review' }] })),
    openUrl: async () => {},
    ...over,
  };
}

beforeEach(() => { useTempDataDir(); });

test('[R-03] 來源失敗時保留上次成功的資料與時間，錯誤轉成中文', async () => {
  const ok = await runSource('leave', async () => ['first'], at('2026-12-17 08:30'));
  assert.equal(ok.ok, true);
  const bad = await runSource('leave', async () => { throw new Error('NOT_CONFIGURED'); }, at('2026-12-17 10:15'));
  assert.equal(bad.ok, false);
  assert.equal(bad.error, '還沒設定資料來源');
  assert.equal(bad.updatedAt, at('2026-12-17 08:30').toISOString());
  assert.deepEqual(bad.data, ['first']);
});

test('[R-03] 從沒成功過時 updatedAt 為 null；未知錯誤顯示抓不到', async () => {
  const bad = await runSource('mrs', async () => { throw new Error('whatever'); }, at('2026-12-17 08:30'));
  assert.equal(bad.updatedAt, null);
  assert.equal(bad.error, '抓不到');
});

test('[G-06][R-02] 一個來源失敗不影響其他來源，也不重新產生 daily', async () => {
  const d = deps({ fetchMrs: async () => { throw new Error('boom'); } });
  await refreshQuick(d, cfg, at('2026-12-17 10:15'));
  const dash = buildDashboard(cfg, at('2026-12-17 10:15'));
  assert.equal(dash.mrs.status.ok, false);
  assert.equal(dash.lunch.status.ok, true);
  assert.equal(dash.leave.status.ok, true);
  assert.equal(d.calls.daily, undefined);
});

test('[D-07][T-04][S-07] 每日工作：同一天只產生一次 daily、今天預計併入待辦、假日只抓一次', async () => {
  const d = deps();
  const r1 = await runDaily(d, cfg, at('2026-12-17 08:30'));
  const r2 = await runDaily(d, cfg, at('2026-12-17 09:00'));
  assert.equal(r1.generated, true);
  assert.equal(r2.generated, false);
  assert.equal(d.calls.daily, 1);
  assert.equal(d.calls.holidays, 1);
  const dash = buildDashboard(cfg, at('2026-12-17 09:00'));
  assert.equal(dash.todos[0].text, '看 MR');
  assert.equal(dash.todos[0].fromPlan, true);
  assert.equal(dash.daily.yesterdayDate, '2026-12-16');
});

test('[D-08] daily 產生失敗時保留上次內容並標示', async () => {
  await runDaily(deps(), cfg, at('2026-12-16 08:30'));
  await runDaily(deps({ generateDaily: async () => { throw new Error('TIMEOUT'); } }), cfg, at('2026-12-17 08:30'));
  const dash = buildDashboard(cfg, at('2026-12-17 08:31'));
  assert.equal(dash.daily.status.ok, false);
  assert.equal(dash.daily.status.error, '整理逾時');
  assert.equal(dash.daily.yesterday[0].text, '修驗證');
});

test('畫面資料：午餐、請假依今天解析；公司消息最多 8 則、新的在前', async () => {
  await runDaily(deps(), cfg, at('2026-12-17 08:30'));
  const dash = buildDashboard(cfg, at('2026-12-17 08:40'));
  assert.equal(dash.today, '2026-12-17');
  assert.equal(dash.lunch.days.length, 5);
  const today = dash.lunch.days.find((d) => d.isToday);
  assert.equal(today?.date, '2026-12-17');
  assert.equal(today?.rows.find((r) => r.main)?.dishes[0], '三杯雞');
  assert.deepEqual(dash.leave.rows, [{ name: '小明', time: '9:00–11:00', agent: '大衛' }]);
  assert.ok(dash.news.items.length <= 8);
  assert.equal(dash.timeline.status, '還有 5 個工作天');
  assert.equal(dash.settings.dailyTime, '09:40');
  assert.equal(dash.settings.autoRefreshMinutes, 30);
  assert.deepEqual(dash.settings.workHours, { start: '09:00', end: '18:00' });
  assert.ok(dash.lastUpdatedAt);
});

test('[N-02] 第一次抓到的消息以發布日判斷新舊，之後出現的以第一次看到的時間判斷', async () => {
  await runDaily(deps(), cfg, at('2026-12-17 08:30'));
  const dash = buildDashboard(cfg, at('2026-12-17 08:40'));
  const isNew = (title: string) => dash.news.items.find((i) => i.title === title)?.isNew;
  // 基準 12/16 08:40；第一次抓到時以發布日當天結束算：12/16 的算新、12/15 的不算
  assert.equal(isNew('系統維護通知'), true);
  assert.equal(isNew('（售）人體工學椅'), false);
  assert.equal(dash.news.newCount, dash.news.items.filter((i) => i.isNew).length);
  assert.ok(dash.news.items.findIndex((i) => !i.isNew) > dash.news.items.findLastIndex((i) => i.isNew));
});

test('[D-09] 第一段標題：上一個工作日寫昨天，往前找到的寫日期', async () => {
  const { yesterdayLabel } = await import('../src/refresh.ts');
  const { emptyCalendar } = await import('../src/calendar.ts');
  const cal = emptyCalendar();
  assert.equal(yesterdayLabel('2026-12-17', '2026-12-16', cal), '昨天');
  assert.equal(yesterdayLabel('2026-12-21', '2026-12-18', cal), '昨天');
  assert.equal(yesterdayLabel('2026-12-17', '2026-12-15', cal), '12/15（二）');
  assert.equal(yesterdayLabel('2026-12-17', null, cal), '昨天');
});

test('[P-02] 來源格式不對：標示錯誤並保留上次的資料', async () => {
  await refreshQuick(deps(), cfg, at('2026-12-17 08:30'));
  await refreshQuick(deps({ fetchLunch: async () => ({ menu: [] }) }), cfg, at('2026-12-17 10:00'));
  const dash = buildDashboard(cfg, at('2026-12-17 10:00'));
  assert.equal(dash.lunch.status.error, '資料格式不對');
  assert.equal(dash.lunch.days.length, 5);
});

test('[N-01] 消息超過 8 則時只留 8 則', async () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ kind: 'notice', title: `第 ${i} 則`, date: '2026-12-10', url: `https://intranet.example.com/${i}` }));
  await refreshQuick(deps({ fetchNews: async () => ({ items }) }), cfg, at('2026-12-17 08:30'));
  assert.equal(buildDashboard(cfg, at('2026-12-17 08:30')).news.items.length, 8);
});
