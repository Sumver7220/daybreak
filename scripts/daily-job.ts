/** S-03～S-06：launchd 每日工作 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { loadConfig } from '../src/config.ts';
import { chromeOpenedToday, markChromeOpened } from '../src/state.ts';
import { useDemoData } from '../src/store.ts';
import { hhmm } from '../src/time.ts';

/** 每 2 秒重試，最多 60 秒 */
const RETRY_MS = 2000;
const MAX_TRIES = 30;

export type JobDeps = {
  now: Date;
  fetchTime: string;
  url: string;
  post: (url: string) => Promise<void>;
  open: (url: string) => Promise<void>;
  sleep: (ms: number) => Promise<void>;
};

export async function runJob(d: JobDeps): Promise<'skipped-early' | 'done'> {
  if (hhmm(d.now) < d.fetchTime) return 'skipped-early';
  let ok = false;
  for (let i = 0; i < MAX_TRIES && !ok; i++) {
    try {
      await d.post(new URL('/api/daily-run', d.url).href);
      ok = true;
    } catch {
      if (i < MAX_TRIES - 1) await d.sleep(RETRY_MS);
    }
  }
  if (!ok) throw new Error('SERVICE_DOWN');
  if (!chromeOpenedToday(d.now)) {
    await d.open(d.url);
    markChromeOpened(d.now);
  }
  return 'done';
}

if (import.meta.main) {
  const cfg = loadConfig();
  if (cfg.demo) useDemoData();
  const url = `http://127.0.0.1:${cfg.port}/`;
  runJob({
    now: new Date(),
    fetchTime: cfg.fetchTime,
    url,
    post: async (u) => {
      const res = await fetch(u, { method: 'POST', signal: AbortSignal.timeout(300000) });
      if (!res.ok) throw new Error(`HTTP_${res.status}`);
    },
    // Q-21：有用 Chrome 安裝成 Daybreak app 就開 app（已開著只會叫到前面），沒有就用 Chrome 開
    open: async (u) => {
      const run = promisify(execFile);
      await run('open', ['-a', 'Daybreak']).catch(() => run('open', ['-a', 'Google Chrome', u]));
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  }).then((r) => console.log(`[${new Date().toISOString()}] daily-job ${r}`), (e) => {
    console.error(`[${new Date().toISOString()}] daily-job 失敗：${(e as Error).message}`);
    process.exit(1);
  });
}
