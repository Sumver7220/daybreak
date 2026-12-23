import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseHolidayCsv, mergeCalendars, emptyCalendar, isWorkday, previousWorkday,
  remainingWorkdays, timelineModel,
} from '../src/calendar.ts';
import { pickCalendarUrls } from '../src/sources/holidays.ts';
import { MOCK_TODAY } from './helpers.ts';

const csv = (y: number) => readFileSync(new URL(`./fixtures/holidays-${y}.csv`, import.meta.url), 'utf8');
const cal = mergeCalendars(parseHolidayCsv(csv(2026)), parseHolidayCsv(csv(2027)));
const milestones = {
  devStart: '2026-12-01', devEnd: '2026-12-23', qaStart: '2026-12-24', qaEnd: '2026-12-29',
  bufferStart: '2026-12-30', bufferEnd: '2026-12-31',
};

test('[G-03] 解析辦公日曆表：國定假日與上班日', () => {
  assert.ok(cal.off.has('2026-12-25'));
  assert.ok(cal.off.has('2027-01-01'));
  assert.ok(cal.work.has('2026-12-17'));
});

test('[G-02] 工作日：週末、國定假日不算，平日算', () => {
  assert.equal(isWorkday('2026-12-19', cal), false);
  assert.equal(isWorkday('2026-12-25', cal), false);
  assert.equal(isWorkday(MOCK_TODAY, cal), true);
});

test('[G-02] 補班日算工作日', () => {
  const c = parseHolidayCsv('西元日期,星期,是否放假,備註\n20261219,六,0,補班\n');
  assert.equal(isWorkday('2026-12-19', c), true);
});

test('[G-03] 沒有假日資料時只扣週末', () => {
  const c = emptyCalendar();
  assert.equal(isWorkday('2026-12-25', c), true);
  assert.equal(isWorkday('2026-12-26', c), false);
});

test('[G-03] 公司假日併入', () => {
  const c = mergeCalendars(cal, { off: new Set(['2026-12-18']), work: new Set() });
  assert.equal(isWorkday('2026-12-18', c), false);
});

test('[D-02] 上一個工作日：週一看上週五、連假後跳過假日', () => {
  assert.equal(previousWorkday('2026-12-21', cal), '2026-12-18');
  assert.equal(previousWorkday('2026-12-28', cal), '2026-12-24');
  assert.equal(previousWorkday(MOCK_TODAY, cal), '2026-12-16');
});

test('[H-05] 剩餘工作天含今天與截止日', () => {
  assert.equal(remainingWorkdays(MOCK_TODAY, '2026-12-23', cal), 5);
  assert.equal(remainingWorkdays('2026-12-23', '2026-12-23', cal), 1);
});

test('[H-02][H-04][H-05] 時程條依日曆天比例', () => {
  const t = timelineModel(MOCK_TODAY, milestones, cal);
  assert.equal(t.ended, false);
  assert.equal(t.devDays, 23);
  assert.equal(t.qaDays, 6);
  assert.equal(t.bufferDays, 2);
  assert.ok(Math.abs(t.todayRatio - 16.5 / 31) < 1e-9);
  assert.equal(t.status, '還有 5 個工作天');
  assert.equal(t.caption, '開發截止 12/23，之後 QA 到 12/29、緩衝到 12/31');
  assert.deepEqual(t.marks.map((m) => m.label), ['12/1', '今天 12/17', 'QA 12/24', '12/31']);
  assert.equal(t.marks.find((m) => m.isToday)?.ratio, t.todayRatio);
});

test('[H-04] 今天標記太靠近其他標記時，其他標記不顯示', () => {
  const t = timelineModel('2026-12-23', milestones, cal);
  assert.deepEqual(t.marks.map((m) => m.label), ['12/1', '今天 12/23', '12/31']);
});

test('[H-07] QA 與緩衝期間改寫狀態', () => {
  assert.equal(timelineModel('2026-12-28', milestones, cal).status, 'QA 中');
  assert.equal(timelineModel('2026-12-30', milestones, cal).status, '緩衝中');
});

test('[H-06] 超過時程最後一天時標示結束', () => {
  assert.equal(timelineModel('2027-01-04', milestones, cal).ended, true);
  assert.equal(timelineModel('2026-12-31', milestones, cal).ended, false);
});

test('[S-07] 依年度挑出辦公日曆表檔案（排除 Google 專用，取最後更新）', () => {
  const ds = { result: { distribution: [
    { resourceDescription: '115年中華民國政府行政機關辦公日曆表', resourceDownloadUrl: 'u115' },
    { resourceDescription: '115年中華民國政府行政機關辦公日曆表_Google行事曆專用', resourceDownloadUrl: 'g115' },
    { resourceDescription: '115年中華民國政府行政機關辦公日曆表(1151020更新)', resourceDownloadUrl: 'u115b' },
    { resourceDescription: '116年中華民國政府行政機關辦公日曆表', resourceDownloadUrl: 'u116' },
  ] } };
  assert.deepEqual(pickCalendarUrls(ds, [2026, 2027, 2028]), { 2026: 'u115b', 2027: 'u116' });
});
