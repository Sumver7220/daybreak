import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type {
  DailyItem, DailyRunResponse, DashboardResponse, NewsItem, SourceStatus,
} from './dto/dashboard.dto.ts';
import type { Config } from './config.ts';
import { readJson, writeJson } from './store.ts';
import { addDays, md, todayStr, weekdayOf } from './time.ts';
import { mergeCalendars, parseHolidayCsv, previousWorkday, timelineModel, type Calendar } from './calendar.ts';
import { readSource } from './sources/json-source.ts';
import { lunchWeek, parseLunch, type LunchInput } from './sources/lunch.ts';
import { companyCalendar, parseNews, type NewsInput } from './sources/news.ts';
import { leaveForDay, parseLeave, type LeaveInput } from './sources/leave.ts';
import { classifyMrs, fetchEvents, fetchMrInputs, makeGlab, type MrInputs } from './sources/gitlab.ts';
import { fetchHolidayCsvs } from './sources/holidays.ts';
import { classifyProject, listWorkRepos, readSessions } from './sources/claude-mem.ts';
import { buildDailyPrompt, findRecordDate, parseDailyOutput, runClaude } from './daily.ts';
import { getState } from './state.ts';
import { listTodos, mergePlanTodos } from './todos.ts';

export type DailyData = { yesterdayDate: string | null; yesterday: DailyItem[]; today: DailyItem[] };

export type Deps = {
  /** 午餐、請假、消息回傳來源的原始 JSON，由 parse* 檢查格式（P-02） */
  fetchLunch: () => Promise<unknown>;
  fetchNews: () => Promise<unknown>;
  fetchLeave: () => Promise<unknown>;
  fetchMrs: () => Promise<MrInputs>;
  fetchHolidays: () => Promise<string[]>;
  generateDaily: (today: string, cal: Calendar) => Promise<DailyData>;
  /** S-08：用系統預設瀏覽器開網址 */
  openUrl: (url: string) => Promise<void>;
};

type Entry<T = unknown> = SourceStatus & { data: T | null };
type Cache = {
  sources: Record<string, Entry>;
  /** 消息網址第一次看到的時間 */
  seen: Record<string, string>;
  /** daily 是哪一天產生的 */
  dailyFor: string | null;
  holidaysFetchedAt: string | null;
};
const empty = (): Cache => ({ sources: {}, seen: {}, dailyFor: null, holidaysFetchedAt: null });
const loadCache = (): Cache => ({ ...empty(), ...readJson<Partial<Cache>>('cache', {}) });
const saveCache = (c: Cache) => writeJson('cache', c);

/** R-03 A-06 D-08：錯誤代碼轉中文 */
const ERRORS: Record<string, string> = {
  NOT_CONFIGURED: '還沒設定資料來源',
  NO_FILE: '找不到資料檔',
  BAD_FORMAT: '資料格式不對',
  NO_CLAUDE: '找不到 claude 指令',
  NO_GITLAB_USER: '還沒設定 GitLab 帳號',
  TIMEOUT: '整理逾時',
  BAD_OUTPUT: '整理結果格式不對',
};

/** G-06 R-03：單一來源抓取；失敗保留上次的資料 */
export async function runSource<T>(name: string, fn: () => Promise<T>, now: Date): Promise<Entry<T>> {
  let entry: Entry<T>;
  try {
    const data = await fn();
    entry = { ok: true, updatedAt: now.toISOString(), error: null, data };
  } catch (e) {
    const prev = loadCache().sources[name] as Entry<T> | undefined;
    const code = (e as Error).message;
    // 錯誤只記代碼，不記內容（G-08）
    console.error(`[${now.toISOString()}] ${name} 失敗：${code}`);
    entry = { ok: false, updatedAt: prev?.updatedAt ?? null, error: ERRORS[code] ?? '抓不到', data: prev?.data ?? null };
  }
  const cache = loadCache();
  cache.sources[name] = entry;
  saveCache(cache);
  return entry;
}

/** 記錄第一次看到每則消息的時間（N-02） */
function recordSeen(news: NewsInput, now: Date): void {
  const cache = loadCache();
  const first = Object.keys(cache.seen).length === 0;
  for (const it of news.items) {
    if (!cache.seen[it.url]) {
      cache.seen[it.url] = first ? new Date(`${it.date}T23:59:00+08:00`).toISOString() : now.toISOString();
    }
  }
  saveCache(cache);
}

/** R-02 */
export async function refreshQuick(d: Deps, _cfg: Config, now: Date): Promise<Entry[]> {
  return Promise.all([
    runSource('lunch', async () => parseLunch(await d.fetchLunch()), now),
    runSource('news', async () => { const n = parseNews(await d.fetchNews()); recordSeen(n, now); return n; }, now),
    runSource('leave', async () => parseLeave(await d.fetchLeave()), now),
    runSource('mrs', d.fetchMrs, now),
  ]);
}

/** G-03：政府辦公日曆表＋消息來源附的公司假日 */
export function currentCalendar(): Calendar {
  const c = loadCache();
  const csvs = (c.sources.holidays?.data as string[] | null) ?? [];
  return mergeCalendars(...csvs.map(parseHolidayCsv), companyCalendar((c.sources.news?.data as NewsInput | null) ?? null));
}

const HOLIDAY_TTL = 30 * 86400000;
let running: Promise<DailyRunResponse> | null = null;

/** S-05 D-07 T-04 S-07：每日工作（同時只跑一個） */
export function runDaily(d: Deps, cfg: Config, now: Date): Promise<DailyRunResponse> {
  running ??= (async () => {
    try {
      const sources = await refreshQuick(d, cfg, now);
      const names = ['lunch', 'news', 'leave', 'mrs'];
      const out = names.map((name, i) => ({ name, status: statusOf(sources[i]) }));

      const cache = loadCache();
      const stale = !cache.holidaysFetchedAt || now.getTime() - Date.parse(cache.holidaysFetchedAt) > HOLIDAY_TTL;
      if (stale) {
        const h = await runSource('holidays', d.fetchHolidays, now);
        if (h.ok) { const c = loadCache(); c.holidaysFetchedAt = now.toISOString(); saveCache(c); }
        out.push({ name: 'holidays', status: statusOf(h) });
      }

      const today = todayStr(now);
      let generated = false;
      if (loadCache().dailyFor !== today) {
        const r = await runSource('daily', () => d.generateDaily(today, currentCalendar()), now);
        out.push({ name: 'daily', status: statusOf(r) });
        if (r.ok && r.data) {
          const c = loadCache(); c.dailyFor = today; saveCache(c);
          mergePlanTodos(r.data.today, today, now);
          generated = true;
        }
      }
      return { generated, sources: out };
    } finally {
      running = null;
    }
  })();
  return running;
}

const statusOf = (e?: Entry): SourceStatus => ({ ok: e?.ok ?? false, updatedAt: e?.updatedAt ?? null, error: e?.error ?? null });

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

/** D-09 */
export function yesterdayLabel(today: string, date: string | null, cal: Calendar): string {
  if (!date || date === previousWorkday(today, cal)) return '昨天';
  return `${md(date)}（${WEEK[weekdayOf(date)]}）`;
}

/** N-01 N-02 N-03：最多 8 則 */
const NEWS_LIMIT = 8;

export function buildDashboard(cfg: Config, now: Date): DashboardResponse {
  const cache = loadCache();
  const today = todayStr(now);
  const { baseline, dailyDone } = getState(now);
  const s = (name: string) => cache.sources[name];
  const cal = currentCalendar();

  const lunchRaw = s('lunch')?.data as LunchInput | null;
  const leaveRaw = (s('leave')?.data as LeaveInput[] | null) ?? [];
  const mrRaw = (s('mrs')?.data as MrInputs | null) ?? { reviewMrs: [], myMrs: [] };
  const newsRaw = s('news')?.data as NewsInput | null;
  const daily = s('daily')?.data as DailyData | null;

  const mr = classifyMrs(mrRaw, { me: cfg.gitlabUser, baseline, botBranchPrefix: cfg.botBranchPrefix, now });

  let news: NewsItem[] = [];
  if (newsRaw) {
    news = newsRaw.items.map((it) => ({
      ...it, isNew: Date.parse(cache.seen[it.url] ?? now.toISOString()) > Date.parse(baseline),
    }));
    news.sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.date.localeCompare(a.date));
    news = news.slice(0, NEWS_LIMIT);
  }

  const updated = Object.values(cache.sources).map((e) => e.updatedAt).filter((x): x is string => !!x).sort();

  return {
    now: now.toISOString(),
    today,
    demo: cfg.demo,
    settings: { dailyTime: cfg.dailyTime, autoSwitchTime: cfg.autoSwitchTime, weatherFallback: cfg.weatherFallback, autoRefreshMinutes: cfg.autoRefreshMinutes, workHours: cfg.workHours },
    baseline,
    dailyDone,
    timeline: timelineModel(today, cfg.milestones, cal),
    daily: { status: statusOf(s('daily')), yesterdayDate: daily?.yesterdayDate ?? null, yesterdayLabel: yesterdayLabel(today, daily?.yesterdayDate ?? null, cal), yesterday: daily?.yesterday ?? [], today: daily?.today ?? [] },
    todos: listTodos(now),
    lunch: { status: statusOf(s('lunch')), days: lunchRaw ? lunchWeek(lunchRaw, today) : [] },
    leave: { status: statusOf(s('leave')), rows: leaveForDay(leaveRaw, today, cfg.workHours) },
    mrs: { status: statusOf(s('mrs')), ...mr },
    news: { status: statusOf(s('news')), items: news, newCount: news.filter((n) => n.isNew).length },
    lastUpdatedAt: updated.at(-1) ?? null,
  };
}

/** 用系統預設瀏覽器開網址的指令 */
const OPENERS: Record<string, string[]> = { darwin: ['open'], win32: ['rundll32', 'url.dll,FileProtocolHandler'] };

/** 真實來源 */
export function realDeps(cfg: Config): Deps {
  const glab = makeGlab(cfg.gitlabHost);
  return {
    openUrl: async (url) => {
      const [cmd, ...args] = OPENERS[process.platform] ?? ['xdg-open'];
      await promisify(execFile)(cmd, [...args, url]);
    },
    fetchLunch: () => readSource(cfg.sources.lunch),
    fetchNews: () => readSource(cfg.sources.news),
    fetchLeave: () => readSource(cfg.sources.leave),
    fetchMrs: () => fetchMrInputs(glab, cfg.gitlabUser, cfg.botBranchPrefix),
    fetchHolidays: () => {
      const y = new Date().getFullYear();
      return fetchHolidayCsvs(cfg.holidayDatasetUrl, [y - 1, y, y + 1]);
    },
    generateDaily: async (today, cal) => {
      const repos = listWorkRepos(cfg.workRepoRoots);
      const sessionsOf = (date: string) => readSessions(cfg.claudeMemDb, date)
        .map((x) => ({ ...x, kind: classifyProject(x.project, repos, cfg.personalProjects) }));
      const eventsOf = (date: string) => fetchEvents(glab, date, addDays(date, -1), addDays(date, 1)).catch(() => []);
      const date = await findRecordDate(today, cal, async (dt) =>
        sessionsOf(dt).some((x) => x.kind !== 'personal') || (await eventsOf(dt)).length > 0);
      if (!date) return { yesterdayDate: null, yesterday: [], today: [] };
      const out = parseDailyOutput(await runClaude(buildDailyPrompt({ date, sessions: sessionsOf(date), events: await eventsOf(date) })));
      return { yesterdayDate: date, yesterday: out.yesterday, today: out.today.slice(0, 3) };
    },
  };
}
