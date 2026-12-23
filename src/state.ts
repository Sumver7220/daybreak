import { readJson, writeJson } from './store.ts';
import { todayStr } from './time.ts';

type State = {
  firstOpenAt: string | null;
  firstOpenDate: string | null;
  baseline: string | null;
  dailyDoneDate: string | null;
  chromeOpenedDate: string | null;
};
const EMPTY: State = { firstOpenAt: null, firstOpenDate: null, baseline: null, dailyDoneDate: null, chromeOpenedDate: null };

const load = (): State => ({ ...EMPTY, ...readJson<Partial<State>>('state', {}) });
const save = (s: State) => writeJson('state', s);
const dayAgo = (now: Date) => new Date(now.getTime() - 86400000).toISOString();

/** G-04 */
export function markOpened(now: Date): { baseline: string } {
  const s = load();
  if (s.firstOpenDate !== todayStr(now)) {
    s.baseline = s.firstOpenAt ?? dayAgo(now);
    s.firstOpenAt = now.toISOString();
    s.firstOpenDate = todayStr(now);
    save(s);
  }
  return { baseline: s.baseline ?? dayAgo(now) };
}

export function getState(now: Date): { baseline: string; dailyDone: boolean } {
  const s = load();
  return { baseline: s.baseline ?? dayAgo(now), dailyDone: s.dailyDoneDate === todayStr(now) };
}

/** V-03 */
export function setDailyDone(done: boolean, now: Date): void {
  const s = load();
  s.dailyDoneDate = done ? todayStr(now) : null;
  save(s);
}

/** S-05 */
export function chromeOpenedToday(now: Date): boolean {
  return load().chromeOpenedDate === todayStr(now);
}

export function markChromeOpened(now: Date): void {
  const s = load();
  s.chromeOpenedDate = todayStr(now);
  save(s);
}
