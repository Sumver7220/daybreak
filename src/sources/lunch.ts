import type { LunchDay, LunchRow } from '../dto/dashboard.dto.ts';
import { addDays, weekdayOf } from '../time.ts';
import { check, isDate, isObj, isStr } from './json-source.ts';

/** L-02：類別順序；不在清單內的類別照原順序排在後面 */
const CATEGORIES = ['副食', '主菜', '副菜', '青菜', '湯品', '甜湯', '水果', '其他'];
const rank = (c: string) => (CATEGORIES.includes(c) ? CATEGORIES.indexOf(c) : CATEGORIES.length);

/** 來源 JSON：{ days: [{ date, rows: [{ category, dishes }] }] } */
export type LunchInput = { days: { date: string; rows: { category: string; dishes: string[] }[] }[] };

export function parseLunch(raw: unknown): LunchInput {
  check(isObj(raw) && Array.isArray(raw.days));
  return {
    days: raw.days.map((d: unknown) => {
      check(isObj(d) && isDate(d.date) && Array.isArray(d.rows));
      return {
        date: d.date,
        rows: d.rows.map((r: unknown) => {
          check(isObj(r) && isStr(r.category) && Array.isArray(r.dishes) && r.dishes.every(isStr));
          return { category: r.category, dishes: r.dishes as string[] };
        }),
      };
    }),
  };
}

/** L-02～L-04：同類合併、空的略過、依類別順序 */
function rowsOf(rows: LunchInput['days'][number]['rows']): LunchRow[] {
  const byCat = new Map<string, string[]>();
  for (const r of rows) {
    const dishes = r.dishes.map((x) => x.trim()).filter(Boolean);
    if (dishes.length) byCat.set(r.category, [...(byCat.get(r.category) ?? []), ...dishes]);
  }
  return [...byCat].sort(([a], [b]) => rank(a) - rank(b))
    .map(([category, dishes]) => ({ category, dishes, main: category === '主菜' }));
}

/** L-01 L-05 L-06：今天所在那週的週一到週五；整週都沒有菜時回 [] */
export function lunchWeek(input: LunchInput, today: string): LunchDay[] {
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
  const days = ['一', '二', '三', '四', '五'].map((weekday, i) => {
    const date = addDays(monday, i);
    return { date, weekday, isToday: date === today, rows: rowsOf(input.days.filter((d) => d.date === date).flatMap((d) => d.rows)) };
  });
  return days.some((d) => d.rows.length) ? days : [];
}
