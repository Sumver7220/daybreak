import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const MOCK_TODAY = '2026-12-17';

/** 台北時間 → Date，例如 at('2026-12-17 09:00') */
export function at(s: string): Date {
  return new Date(`${s.replace(' ', 'T')}:00+08:00`);
}

/** 每個測試檔用自己的暫存資料夾 */
export function useTempDataDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'wd-test-'));
  process.env.DASHBOARD_DATA_DIR = dir;
  return dir;
}
