import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.ts';
import { todayStr, taipeiParts, addDays, diffDays } from '../src/time.ts';
import { readJson, writeJson, dataDir } from '../src/store.ts';
import { useTempDataDir } from './helpers.ts';

test('[G-10] 設定檔只寫部分欄位時其他用預設值', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wd-cfg-'));
  const p = join(dir, 'config.json');
  writeFileSync(p, JSON.stringify({ port: 5000, milestones: { devEnd: '2026-12-24' } }));
  const c = loadConfig(p);
  assert.equal(c.port, 5000);
  assert.deepEqual(c.sources, { lunch: '', leave: '', news: '' });
  assert.equal(c.dailyTime, '09:40');
  assert.equal(c.milestones.devEnd, '2026-12-24');
  assert.equal(c.milestones.qaStart, '2026-12-24');
});

test('[G-10] 設定檔不存在時全部用預設值', () => {
  const c = loadConfig('/nonexistent/config.json');
  assert.equal(c.port, 4680);
  assert.ok(!c.claudeMemDb.startsWith('~'));
});

test('[G-01] 今天以台北時間判斷', () => {
  assert.equal(todayStr(new Date('2026-12-16T16:30:00Z')), '2026-12-17');
  assert.equal(taipeiParts(new Date('2026-12-17T01:40:00Z')).hh, 9);
  assert.equal(taipeiParts(new Date('2026-12-17T01:40:00Z')).weekday, 4);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(diffDays('2026-12-01', '2026-12-17'), 16);
});

test('資料檔讀寫、不存在與壞檔回 fallback', () => {
  useTempDataDir();
  assert.deepEqual(readJson('x', { none: true }), { none: true });
  writeJson('x', { a: 1 });
  assert.deepEqual(readJson('x', null), { a: 1 });
  writeFileSync(join(dataDir(), 'bad.json'), '{oops');
  assert.deepEqual(readJson('bad', []), []);
});
