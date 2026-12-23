import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readSource } from '../src/sources/json-source.ts';
import { lunchWeek, parseLunch } from '../src/sources/lunch.ts';
import { companyCalendar, parseNews } from '../src/sources/news.ts';
import { MOCK_TODAY } from './helpers.ts';

const file = (name: string) => fileURLToPath(new URL(`../examples/${name}.json`, import.meta.url));
const lunch = parseLunch(await readSource(file('lunch')));

test('[P-01] 來源：沒設定、檔案不存在、不是 JSON、HTTP 失敗各有對應錯誤', async () => {
  const reply = (body: string, status = 200) => (async () => new Response(body, { status })) as typeof fetch;
  await assert.rejects(readSource(''), /NOT_CONFIGURED/);
  await assert.rejects(readSource('/nonexistent.json'), /NO_FILE/);
  await assert.rejects(readSource('https://example.com/a', reply('<html>')), /BAD_FORMAT/);
  await assert.rejects(readSource('https://example.com/a', reply('', 500)), /HTTP_500/);
  assert.deepEqual(await readSource('https://example.com/a', reply('{"a":1}')), { a: 1 });
});

test('[L-02][L-03][L-04] 依類別順序、同類合併、空的略過、主菜標示', () => {
  assert.deepEqual(lunchWeek(lunch, MOCK_TODAY)[3].rows, [
    { category: '副食', dishes: ['南瓜燉飯'], main: false },
    { category: '主菜', dishes: ['三杯雞'], main: true },
    { category: '副菜', dishes: ['番茄炒蛋', '滷海帶'], main: false },
    { category: '水果', dishes: ['芭樂'], main: false },
  ]);
});

test('[L-02] 不在清單內的類別排在最後', () => {
  const w = lunchWeek(parseLunch({ days: [{ date: MOCK_TODAY, rows: [{ category: '點心', dishes: ['布丁'] }, { category: '主菜', dishes: ['咖哩'] }] }] }), MOCK_TODAY);
  assert.deepEqual(w[3].rows.map((r) => r.category), ['主菜', '點心']);
});

test('[L-01][L-05][L-06] 整週五天、今天標示；沒資料的那天為空', () => {
  const days = lunchWeek(lunch, MOCK_TODAY);
  assert.deepEqual(days.map((d) => [d.date, d.weekday, d.isToday, d.rows.length > 0]), [
    ['2026-12-14', '一', false, true], ['2026-12-15', '二', false, true], ['2026-12-16', '三', false, true],
    ['2026-12-17', '四', true, true], ['2026-12-18', '五', false, false],
  ]);
});

test('[L-01] 週末仍是同一週，沒有一天是今天；別週沒有資料回空陣列', () => {
  for (const d of ['2026-12-19', '2026-12-20']) {
    const days = lunchWeek(lunch, d);
    assert.equal(days[0].date, '2026-12-14');
    assert.ok(days.every((x) => !x.isToday));
  }
  assert.deepEqual(lunchWeek(lunch, '2026-12-21'), []);
});

test('[N-01][G-03] 消息：同網址只留一則；附的公司假日算放假', async () => {
  const n = parseNews(await readSource(file('news')));
  assert.equal(n.items.length, 2);
  assert.ok(companyCalendar(n).off.has('2026-12-31'));
  assert.equal(companyCalendar(null).off.size, 0);
});

test('[P-02] 消息網址只收 http(s)', () => {
  assert.throws(() => parseNews({ items: [{ kind: 'notice', title: 'x', date: MOCK_TODAY, url: 'javascript:alert(1)' }] }), /BAD_FORMAT/);
});
