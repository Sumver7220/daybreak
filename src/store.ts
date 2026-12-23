import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './config.ts';

export function dataDir(): string {
  return process.env.DASHBOARD_DATA_DIR ?? join(ROOT, 'data');
}

/** P-04：展示模式的資料另外放，不和真的混在一起 */
export function useDemoData(): void {
  process.env.DASHBOARD_DATA_DIR ??= join(ROOT, 'data', 'demo');
}

/** 讀 data/<name>.json；不存在或壞掉時回 fallback */
export function readJson<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(join(dataDir(), `${name}.json`), 'utf8')) as T;
  } catch {
    return fallback;
  }
}

/** 寫暫存檔再 rename，避免寫到一半壞檔 */
export function writeJson(name: string, value: unknown): void {
  const dir = dataDir();
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2));
  renameSync(tmp, file);
}
