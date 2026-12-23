import type { LeaveRow } from '../dto/dashboard.dto.ts';
import { taipeiDate, taipeiParts } from '../time.ts';
import { check, isObj, isStr } from './json-source.ts';

/** 來源 JSON：{ leaves: [{ name, from, to, agent? }] }，時間格式 YYYY-MM-DD HH:mm（台北時間） */
export type LeaveInput = { name: string; from: string; to: string; agent: string };

const DATETIME = /^(\d{4}-\d{2}-\d{2}) ([01]\d|2[0-3]):[0-5]\d$/;
const toDate = (s: string) => taipeiDate(s.slice(0, 10), s.slice(11));

export function parseLeave(raw: unknown): LeaveInput[] {
  check(isObj(raw) && Array.isArray(raw.leaves));
  return raw.leaves.map((r: unknown) => {
    check(isObj(r) && isStr(r.name) && isStr(r.from) && isStr(r.to) && DATETIME.test(r.from) && DATETIME.test(r.to));
    check(r.agent === undefined || isStr(r.agent));
    return { name: r.name.trim(), from: r.from, to: r.to, agent: (r.agent ?? '').trim() };
  });
}

const fmtTime = (d: Date) => { const t = taipeiParts(d); return `${t.hh}:${String(t.mm).padStart(2, '0')}`; };

/** A-01～A-04：某天有請假的人 */
export function leaveForDay(rows: LeaveInput[], date: string, hours: { start: string; end: string }): LeaveRow[] {
  const dayStart = taipeiDate(date, hours.start);
  const dayEnd = taipeiDate(date, hours.end);
  return rows.flatMap((r) => {
    const [from, to] = [toDate(r.from), toDate(r.to)];
    const start = from > dayStart ? from : dayStart;
    const end = to < dayEnd ? to : dayEnd;
    if (start >= end) return [];
    const full = from <= dayStart && to >= dayEnd;
    return [{ name: r.name, time: full ? '全天' : `${fmtTime(start)}–${fmtTime(end)}`, agent: r.agent }];
  });
}
