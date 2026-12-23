/** 設定精靈：問問題、寫 config.json。只改問到的欄位，其他設定保留 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { ROOT, expandHome, loadConfig } from '../src/config.ts';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isTime = (s: string) => TIME.test(s);
export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
export const splitList = (s: string) => s.split(/[,，]/).map((x) => x.trim()).filter(Boolean);
/** 三段時程要依序、不重疊 */
export const milestonesOk = (d: string[]) => d.every((x, i) => i === 0 || (i % 2 ? d[i - 1] <= x : d[i - 1] < x));

function gitlabUser(host: string): string {
  try {
    const out = execFileSync('glab', ['api', '--hostname', host, 'user'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 15000 });
    return JSON.parse(out).username ?? '';
  } catch { return ''; }
}

async function main(): Promise<void> {
  const file = join(ROOT, 'config.json');
  const cfg = loadConfig();
  let saved: Record<string, unknown> = {};
  if (existsSync(file)) {
    try { saved = JSON.parse(readFileSync(file, 'utf8')); } catch {
      throw new Error('config.json 格式壞了，請修好或刪掉後再跑一次');
    }
  }

  const rl = createInterface({ input: process.stdin, terminal: false });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (q: string, def: string, ok: (s: string) => boolean = () => true, hint = ''): Promise<string> => {
    for (;;) {
      process.stdout.write(`${q}（${def || '空白'}）：`);
      const r = await lines.next();
      if (r.done) throw new Error('設定被中斷，沒有寫入任何變更');
      const v = r.value.trim() || def;
      if (ok(v)) return v;
      console.log(`  格式不對，${hint}`);
    }
  };

  const host = await ask('GitLab 主機', cfg.gitlabHost);
  const detected = gitlabUser(host);
  if (!detected) console.log(`! 還沒登入 GitLab，MR 會抓不到。之後執行：glab auth login --hostname ${host}`);
  const user = await ask('GitLab 帳號', cfg.gitlabUser || detected);
  console.log('午餐、請假、消息的來源：網址或 JSON 檔路徑，格式見 docs/data-sources.md；沒有就按 Enter 跳過');
  const lunch = await ask('午餐來源', cfg.sources.lunch);
  const leave = await ask('請假來源', cfg.sources.leave);
  const news = await ask('消息來源', cfg.sources.news);
  const timeHint = '請用 HH:mm，例如 09:40';
  const daily = await ask('daily 開始時間', cfg.dailyTime, isTime, timeHint);
  const auto = await ask('幾點自動切到白天模式', cfg.autoSwitchTime, isTime, timeHint);
  const fetchTime = await ask('每天幾點抓資料並打開畫面', cfg.fetchTime, isTime, timeHint);
  const roots = await ask('公司專案的上層資料夾，多個用逗號分開（用來分辨 daily 是不是公事）',
    ((saved.workRepoRoots as string[] | undefined) ?? []).join(', '));
  for (const r of splitList(roots)) if (!existsSync(expandHome(r))) console.log(`  ! 找不到 ${r}，先照填的存`);

  const m = cfg.milestones;
  let ms = [m.devStart, m.devEnd, m.qaStart, m.qaEnd, m.bufferStart, m.bufferEnd];
  console.log(`時程：開發 ${ms[0]}～${ms[1]}、QA ${ms[2]}～${ms[3]}、緩衝 ${ms[4]}～${ms[5]}`);
  if (/^y/i.test(await ask('要改時程嗎？y/N', 'N'))) {
    const names = ['開發開始', '開發截止', 'QA 開始', 'QA 結束', '緩衝開始', '緩衝結束'];
    for (;;) {
      const next: string[] = [];
      for (const [i, n] of names.entries()) next.push(await ask(n, ms[i], isDate, '請用 YYYY-MM-DD，例如 2027-01-04'));
      if (milestonesOk(next)) { ms = next; break; }
      console.log('  日期順序不對，三段要依序而且不能重疊，請重填');
    }
  }
  rl.close();

  const self = basename(ROOT);
  const personal = [...new Set([...((saved.personalProjects as string[] | undefined) ?? []), self])];
  const next = {
    ...saved,
    demo: false, gitlabHost: host, gitlabUser: user, sources: { lunch, leave, news },
    dailyTime: daily, autoSwitchTime: auto, fetchTime,
    workRepoRoots: splitList(roots), personalProjects: personal,
    milestones: { devStart: ms[0], devEnd: ms[1], qaStart: ms[2], qaEnd: ms[3], bufferStart: ms[4], bufferEnd: ms[5] },
  };
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  console.log('✓ 已寫入 config.json');
}

if (import.meta.main) main().catch((e) => { console.error(`✗ ${(e as Error).message}`); process.exit(1); });
