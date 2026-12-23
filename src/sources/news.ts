import type { NewsItem } from '../dto/dashboard.dto.ts';
import { emptyCalendar, type Calendar } from '../calendar.ts';
import { check, isDate, isObj, isStr } from './json-source.ts';

/** 來源 JSON：{ items: [{ kind, title, date, url }], holidays?: [YYYY-MM-DD] } */
export type NewsInput = { items: Omit<NewsItem, 'isNew'>[]; holidays: string[] };

export function parseNews(raw: unknown): NewsInput {
  check(isObj(raw) && Array.isArray(raw.items));
  const holidays = raw.holidays ?? [];
  check(Array.isArray(holidays) && holidays.every(isDate));
  const seen = new Set<string>();
  const items = raw.items.map((x: unknown) => {
    check(isObj(x) && (x.kind === 'notice' || x.kind === 'forum') && isStr(x.title) && isDate(x.date));
    // 網址會直接變成連結，只收 http(s)，擋 javascript: 之類的
    check(isStr(x.url) && /^https?:\/\//i.test(x.url));
    return { kind: x.kind as NewsItem['kind'], title: x.title.trim(), date: x.date, url: x.url };
  }).filter((x) => (seen.has(x.url) ? false : (seen.add(x.url), true)));
  return { items, holidays };
}

/** G-03：公司自訂假日 */
export function companyCalendar(n: NewsInput | null): Calendar {
  const cal = emptyCalendar();
  for (const d of n?.holidays ?? []) cal.off.add(d);
  return cal;
}
