import { readFile } from 'node:fs/promises';
import { expandHome } from '../config.ts';

/** P-01～P-03：午餐、請假、消息的共用讀取方式。source 是網址或本機 JSON 檔路徑，空字串代表沒設定 */
export async function readSource(source: string, f: typeof fetch = fetch): Promise<unknown> {
  if (!source) throw new Error('NOT_CONFIGURED');
  let text: string;
  if (/^https?:\/\//i.test(source)) {
    const res = await f(source, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    text = await res.text();
  } else {
    text = await readFile(expandHome(source), 'utf8').catch(() => { throw new Error('NO_FILE'); });
  }
  try { return JSON.parse(text); } catch { throw new Error('BAD_FORMAT'); }
}

export type Obj = Record<string, unknown>;

/** 格式檢查：不符就丟 BAD_FORMAT，壞資料不進快取 */
export function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('BAD_FORMAT');
}
export const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
export const isStr = (x: unknown): x is string => typeof x === 'string';
export const isDate = (x: unknown): x is string => isStr(x) && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));
