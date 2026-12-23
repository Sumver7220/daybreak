import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leaveForDay, parseLeave } from '../src/sources/leave.ts';
import { MOCK_TODAY } from './helpers.ts';

const rows = parseLeave(JSON.parse(readFileSync(new URL('../examples/leave.json', import.meta.url), 'utf8')));
const hours = { start: '09:00', end: '18:00' };

test('[A-01][A-02][A-03] 今天請假的人：全天與部分時段，超出上班時間的截掉', () => {
  assert.deepEqual(leaveForDay(rows, MOCK_TODAY, hours), [
    { name: '小明', time: '全天', agent: '阿華' },
    { name: '小傑', time: '9:00–11:00', agent: '大衛' },
    { name: '小美', time: '15:00–18:00', agent: '' },
  ]);
});

test('[A-05] 不在請假期間的日子沒有人', () => {
  assert.deepEqual(leaveForDay(rows, '2026-12-21', hours), []);
});

test('[A-03][A-04] 跨日請假：頭尾顯示時段、中間全天', () => {
  const r = parseLeave({ leaves: [{ name: '小明', from: '2026-12-16 13:00', to: '2026-12-18 12:00', agent: '阿華' }] });
  assert.deepEqual(['2026-12-16', '2026-12-17', '2026-12-18'].map((d) => leaveForDay(r, d, hours)[0].time), ['13:00–18:00', '全天', '9:00–12:00']);
});

test('[P-02] 時間格式不對丟 BAD_FORMAT', () => {
  assert.throws(() => parseLeave({ leaves: [{ name: 'a', from: '2026/12/17', to: '2026-12-17 18:00' }] }), /BAD_FORMAT/);
  assert.throws(() => parseLeave([]), /BAD_FORMAT/);
});
