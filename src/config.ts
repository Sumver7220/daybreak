import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export type Milestones = {
  devStart: string; devEnd: string;
  qaStart: string; qaEnd: string;
  bufferStart: string; bufferEnd: string;
};

export type Config = {
  port: number;
  /** P-04 展示模式 */
  demo: boolean;
  milestones: Milestones;
  dailyTime: string;
  autoSwitchTime: string;
  fetchTime: string;
  workHours: { start: string; end: string };
  /** R-05 自動重新整理間隔（分鐘） */
  autoRefreshMinutes: number;
  weatherFallback: { lat: number; lon: number; label: string };
  /** P-01：午餐、請假、消息的來源，網址或 JSON 檔路徑；空字串＝沒設定 */
  sources: { lunch: string; leave: string; news: string };
  gitlabHost: string;
  gitlabUser: string;
  botBranchPrefix: string;
  holidayDatasetUrl: string;
  claudeMemDb: string;
  workRepoRoots: string[];
  personalProjects: string[];
};

const DEFAULTS: Config = JSON.parse(readFileSync(join(ROOT, 'config.example.json'), 'utf8'));

export function expandHome(p: string): string {
  return p.startsWith('~/') ? join(homedir(), p.slice(2)) : p;
}

/** G-10：讀 config.json，缺的欄位用 config.example.json 補齊 */
export function loadConfig(path: string = join(ROOT, 'config.json')): Config {
  let user: Partial<Config> = {};
  try {
    user = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    user = {};
  }
  const merged: Config = {
    ...DEFAULTS,
    ...user,
    milestones: { ...DEFAULTS.milestones, ...(user.milestones ?? {}) },
    workHours: { ...DEFAULTS.workHours, ...(user.workHours ?? {}) },
    sources: { ...DEFAULTS.sources, ...(user.sources ?? {}) },
    weatherFallback: { ...DEFAULTS.weatherFallback, ...(user.weatherFallback ?? {}) },
  };
  merged.claudeMemDb = expandHome(merged.claudeMemDb);
  merged.workRepoRoots = merged.workRepoRoots.map(expandHome);
  return merged;
}
