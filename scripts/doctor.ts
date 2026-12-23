/** 健康檢查：pnpm check。--fetch 會先重抓一次資料（含 daily）。只列狀態，不印出任何資料內容 */
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import type { DashboardResponse, SourceStatus } from '../src/dto/dashboard.dto.ts';
import { loadConfig } from '../src/config.ts';

const cfg = loadConfig();
if (cfg.demo) console.log('目前是展示模式（假資料），執行 bash setup.sh 改用自己的資料\n');
const base = `http://127.0.0.1:${cfg.port}`;
let bad = 0;
const show = (ok: boolean, name: string, fix = '') => {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${name}${!ok && fix ? `\n    → ${fix}` : ''}`);
};
const run = (cmd: string, args: string[]) =>
  promisify(execFile)(cmd, args, { timeout: 20000 }).then(() => true, () => false);

show(existsSync('/Applications/Google Chrome.app'), 'Google Chrome', '安裝 Chrome，早上才會自動打開畫面');
show(await run('glab', ['api', '--hostname', cfg.gitlabHost, 'user']), 'GitLab 登入', `brew install glab，再執行 glab auth login --hostname ${cfg.gitlabHost}`);
show(cfg.gitlabUser !== '', 'GitLab 帳號設定', '重跑 bash setup.sh 填帳號');
show(await run('claude', ['--version']), 'Claude Code（daily 提詞）', '安裝 Claude Code 並登入');
console.log(existsSync(cfg.claudeMemDb) ? '✓ claude-mem 紀錄（選用）' : '－ 沒有 claude-mem（選用），daily 只會根據 GitLab 紀錄整理');

let data: DashboardResponse | null = null;
for (let i = 0; i < 10 && !data; i++) {
  try {
    data = await (await fetch(`${base}/api/dashboard`, { signal: AbortSignal.timeout(5000) })).json() as DashboardResponse;
  } catch { await new Promise((r) => setTimeout(r, 1000)); }
}
show(!!data, `背景服務 ${base}`, '執行 bash scripts/install.sh，紀錄檔在 ~/Library/Logs/daybreak/');
if (data) {
  if (process.argv.includes('--fetch')) {
    await fetch(`${base}/api/daily-run`, { method: 'POST', signal: AbortSignal.timeout(300000) }).catch(() => {});
    data = await (await fetch(`${base}/api/dashboard`)).json() as DashboardResponse;
  }
  const cards: [string, SourceStatus][] = [['午餐', data.lunch.status], ['請假', data.leave.status], ['MR', data.mrs.status], ['公司消息', data.news.status], ['daily 提詞', data.daily.status]];
  for (const [name, s] of cards) show(s.ok, `資料：${name}`, s.error ?? '還沒抓過，在畫面按「重新整理」');
}
console.log(bad ? `\n有 ${bad} 項要處理；沒處理的只影響對應的卡片。` : '\n全部正常。');
process.exitCode = bad ? 1 : 0;
