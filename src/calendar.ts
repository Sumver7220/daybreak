import type { TimelineDto, TimelineMark } from './dto/dashboard.dto.ts';
import type { Milestones } from './config.ts';
import { addDays, diffDays, md, weekdayOf } from './time.ts';

/** off：放假日；work：明確上班日（含補班） */
export type Calendar = { off: Set<string>; work: Set<string> };

export function emptyCalendar(): Calendar {
  return { off: new Set(), work: new Set() };
}

/** G-03：政府辦公日曆表 CSV（西元日期,星期,是否放假,備註；2 放假、0 上班） */
export function parseHolidayCsv(csv: string): Calendar {
  const cal = emptyCalendar();
  for (const line of csv.replace(/^﻿/, '').split(/\r?\n/)) {
    const [d, , flag] = line.split(',');
    if (!/^\d{8}$/.test(d ?? '')) continue;
    const date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    if (flag?.trim() === '2') cal.off.add(date);
    else if (flag?.trim() === '0') cal.work.add(date);
  }
  return cal;
}

/** 後面的覆蓋前面的；放假優先於上班（公司假日併入時用） */
export function mergeCalendars(...cals: Calendar[]): Calendar {
  const out = emptyCalendar();
  for (const c of cals) {
    for (const d of c.work) if (!out.off.has(d)) out.work.add(d);
    for (const d of c.off) { out.off.add(d); out.work.delete(d); }
  }
  return out;
}

/** G-02 */
export function isWorkday(date: string, cal: Calendar): boolean {
  if (cal.off.has(date)) return false;
  if (cal.work.has(date)) return true;
  const w = weekdayOf(date);
  return w !== 0 && w !== 6;
}

export function previousWorkday(date: string, cal: Calendar): string {
  let d = addDays(date, -1);
  for (let i = 0; i < 60 && !isWorkday(d, cal); i++) d = addDays(d, -1);
  return d;
}

/** H-05：from 到 to（含兩端）的工作日數 */
export function remainingWorkdays(from: string, to: string, cal: Calendar): number {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkday(d, cal)) n++;
  return n;
}

/** H-04：今天標記與其他標記距離小於此值時隱藏其他標記 */
const MARK_GAP = 0.08;

/** H-02～H-07 */
export function timelineModel(today: string, m: Milestones, cal: Calendar): TimelineDto {
  const total = diffDays(m.devStart, m.bufferEnd) + 1;
  const devDays = diffDays(m.devStart, m.devEnd) + 1;
  const qaDays = diffDays(m.qaStart, m.qaEnd) + 1;
  const bufferDays = diffDays(m.bufferStart, m.bufferEnd) + 1;
  const todayRatio = Math.min(1, Math.max(0, (diffDays(m.devStart, today) + 0.5) / total));
  const ratioOf = (d: string) => diffDays(m.devStart, d) / total;

  let status: string;
  if (today <= m.devEnd) status = `還有 ${remainingWorkdays(today < m.devStart ? m.devStart : today, m.devEnd, cal)} 個工作天`;
  else if (today <= m.qaEnd) status = 'QA 中';
  else status = '緩衝中';

  const fixed: TimelineMark[] = [
    { label: md(m.devStart), ratio: 0, isToday: false },
    { label: `QA ${md(m.qaStart)}`, ratio: ratioOf(m.qaStart), isToday: false },
    { label: md(m.bufferEnd), ratio: 1, isToday: false },
  ];
  const todayMark: TimelineMark = { label: `今天 ${md(today)}`, ratio: todayRatio, isToday: true };
  const marks = [...fixed.filter((x) => Math.abs(x.ratio - todayRatio) >= MARK_GAP), todayMark]
    .sort((a, b) => a.ratio - b.ratio);

  return {
    ended: today > m.bufferEnd,
    caption: `開發截止 ${md(m.devEnd)}，之後 QA 到 ${md(m.qaEnd)}、緩衝到 ${md(m.bufferEnd)}`,
    status,
    devDays, qaDays, bufferDays,
    todayRatio,
    marks,
  };
}
