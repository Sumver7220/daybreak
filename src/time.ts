/** G-01：台北時間工具 */
const TZ = 'Asia/Taipei';

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
});
const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export type TaipeiParts = { y: number; m: number; d: number; hh: number; mm: number; weekday: number };

export function taipeiParts(now: Date = new Date()): TaipeiParts {
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute, weekday: WEEKDAYS[p.weekday] };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 今天（台北）YYYY-MM-DD */
export function todayStr(now: Date = new Date()): string {
  const t = taipeiParts(now);
  return `${t.y}-${pad(t.m)}-${pad(t.d)}`;
}

/** 台北時間 HH:mm */
export function hhmm(now: Date = new Date()): string {
  const t = taipeiParts(now);
  return `${pad(t.hh)}:${pad(t.mm)}`;
}

/** 台北某日某時（HH:mm）對應的 Date */
export function taipeiDate(date: string, time = '00:00'): Date {
  return new Date(`${date}T${time}:00+08:00`);
}

/** 日期字串加減天數 */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 兩個日期字串相差天數（b - a） */
export function diffDays(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/** 0=日 … 6=六 */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** M/D */
export function md(date: string): string {
  return `${+date.slice(5, 7)}/${+date.slice(8, 10)}`;
}
