import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { readSessions, listWorkRepos, classifyProject } from '../src/sources/claude-mem.ts';
import { buildDailyPrompt, parseDailyOutput, runClaude, findRecordDate } from '../src/daily.ts';
import { emptyCalendar } from '../src/calendar.ts';

function makeDb(): string {
  const p = join(mkdtempSync(join(tmpdir(), 'wd-mem-')), 'mem.db');
  const db = new DatabaseSync(p);
  db.exec(`create table session_summaries (id integer primary key, project text, request text, investigated text,
    learned text, completed text, next_steps text, created_at text, created_at_epoch integer)`);
  const ins = db.prepare('insert into session_summaries (project, request, investigated, learned, completed, next_steps, created_at, created_at_epoch) values (?,?,?,?,?,?,?,?)');
  const row = (project: string, req: string, iso: string) => ins.run(project, req, '', '', `完成 ${req}`, `下一步 ${req}`, iso, Date.parse(iso));
  row('order-api', '修欄位驗證', '2026-12-16T02:00:00.000Z');
  row('daybreak', '做晨報', '2026-12-16T15:59:00.000Z'); // 台北 12/16 23:59
  row('playground', '整理索引', '2026-12-16T16:01:00.000Z'); // 台北 12/17 00:01
  db.close();
  return p;
}

test('[D-05] 依台北日期讀取工作摘要', () => {
  const db = makeDb();
  assert.deepEqual(readSessions(db, '2026-12-16').map((s) => s.project), ['order-api', 'daybreak']);
  assert.equal(readSessions(db, '2026-12-17').length, 1);
  assert.deepEqual(readSessions('/nonexistent/mem.db', '2026-12-16'), []);
});

test('[D-06] 專案分類：公司專案、個人、判斷不了', () => {
  const root = mkdtempSync(join(tmpdir(), 'wd-repos-'));
  mkdirSync(join(root, 'order-api'));
  const repos = listWorkRepos([root, '/nonexistent']);
  assert.equal(classifyProject('order-api', repos, []), 'work');
  assert.equal(classifyProject('daybreak', repos, ['daybreak']), 'personal');
  assert.equal(classifyProject('playground', repos, []), 'unknown');
});

test('[D-06][G-09] 提示詞排除個人專案、標註需判斷的、要求不寫個資', () => {
  const p = buildDailyPrompt({
    date: '2026-12-16',
    sessions: [
      { project: 'order-api', kind: 'work', request: '修欄位驗證', completed: 'A', nextSteps: 'B', investigated: '' },
      { project: 'daybreak', kind: 'personal', request: '做晨報', completed: 'C', nextSteps: 'D', investigated: '' },
      { project: 'playground', kind: 'unknown', request: '整理索引', completed: 'E', nextSteps: 'F', investigated: '' },
    ],
    events: [{ action: 'approved', target: 'MergeRequest', title: '修正運費', project: 'shop-web', createdAt: '2026-12-16T03:00:00Z' }],
  });
  assert.ok(p.includes('修欄位驗證'));
  assert.ok(!p.includes('做晨報'));
  assert.ok(p.includes('請判斷是否為工作'));
  assert.ok(p.includes('不得寫出任何客戶或個人資料'));
  assert.ok(p.includes('修正運費'));
});

test('[D-04] 解析 claude 輸出：取出 JSON', () => {
  const r = parseDailyOutput('好的\n```json\n{"yesterday":[{"text":"a","tag":"b"}],"today":[{"text":"c","tag":"d"}]}\n```');
  assert.deepEqual(r.yesterday, [{ text: 'a', tag: 'b' }]);
  assert.deepEqual(r.today, [{ text: 'c', tag: 'd' }]);
  assert.throws(() => parseDailyOutput('沒有 JSON'), /BAD_OUTPUT/);
  assert.throws(() => parseDailyOutput('{"yesterday":"x"}'), /BAD_OUTPUT/);
});

test('[D-08] claude 逾時或沒安裝時丟對應錯誤', async () => {
  await assert.rejects(runClaude('x', { timeoutMs: 10, exec: () => new Promise(() => {}) }), /TIMEOUT/);
  await assert.rejects(runClaude('x', { exec: async () => { throw Object.assign(new Error(), { code: 'ENOENT' }); } }), /NO_CLAUDE/);
  assert.equal(await runClaude('x', { exec: async (p) => `got ${p}` }), 'got x');
});

test('[D-09] 上一個工作日沒紀錄時往前找，最多 10 個工作日', async () => {
  const cal = emptyCalendar();
  const has = (dates: string[]) => async (d: string) => dates.includes(d);
  assert.equal(await findRecordDate('2026-12-17', cal, has(['2026-12-16'])), '2026-12-16');
  assert.equal(await findRecordDate('2026-12-17', cal, has(['2026-12-11'])), '2026-12-11');
  assert.equal(await findRecordDate('2026-12-17', cal, has(['2026-12-01'])), null);
});
