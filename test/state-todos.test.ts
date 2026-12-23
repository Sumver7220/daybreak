import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { markOpened, getState, setDailyDone, markChromeOpened, chromeOpenedToday } from '../src/state.ts';
import { listTodos, addTodo, setTodoDone, deleteTodo, mergePlanTodos } from '../src/todos.ts';
import { at, useTempDataDir } from './helpers.ts';

beforeEach(() => { useTempDataDir(); });

test('[G-04] 第一次打開：基準為 24 小時前；同一天不變；隔天改成前一次的第一次打開', () => {
  const b1 = markOpened(at('2026-12-17 09:00')).baseline;
  assert.equal(b1, at('2026-12-16 09:00').toISOString());
  assert.equal(markOpened(at('2026-12-17 11:00')).baseline, b1);
  assert.equal(getState(at('2026-12-17 15:00')).baseline, b1);
  assert.equal(markOpened(at('2026-12-18 08:50')).baseline, at('2026-12-17 09:00').toISOString());
});

test('[V-03] 講完了只在當天有效', () => {
  setDailyDone(true, at('2026-12-17 09:55'));
  assert.equal(getState(at('2026-12-17 14:00')).dailyDone, true);
  assert.equal(getState(at('2026-12-18 08:40')).dailyDone, false);
  setDailyDone(false, at('2026-12-17 14:00'));
  assert.equal(getState(at('2026-12-17 14:01')).dailyDone, false);
});

test('[S-05] 每天只開一次 Chrome', () => {
  assert.equal(chromeOpenedToday(at('2026-12-17 08:30')), false);
  markChromeOpened(at('2026-12-17 08:30'));
  assert.equal(chromeOpenedToday(at('2026-12-17 12:00')), true);
  assert.equal(chromeOpenedToday(at('2026-12-18 08:30')), false);
});

test('[T-01] 新增、打勾、刪除', () => {
  const now = at('2026-12-17 10:00');
  const [t] = addTodo('  申請特休 ', now);
  assert.equal(t.text, '申請特休');
  assert.equal(t.done, false);
  setTodoDone(t.id, true, now);
  assert.equal(listTodos(now)[0].done, true);
  assert.ok(listTodos(now)[0].doneAt);
  deleteTodo(t.id);
  assert.equal(listTodos(now).length, 0);
});

test('[T-01] 找不到的待辦丟 NOT_FOUND', () => {
  assert.throws(() => setTodoDone('nope', true, at('2026-12-17 10:00')), /NOT_FOUND/);
  assert.throws(() => deleteTodo('nope'), /NOT_FOUND/);
});

test('[T-02] 空白內容不新增', () => {
  assert.throws(() => addTodo('   ', at('2026-12-17 10:00')), /EMPTY/);
});

test('[T-03] 已完成的待辦隔天才移除，未完成的保留', () => {
  addTodo('留著', at('2026-12-17 10:00'));
  const done = addTodo('做完了', at('2026-12-17 10:00')).at(-1)!;
  setTodoDone(done.id, true, at('2026-12-17 15:00'));
  assert.equal(listTodos(at('2026-12-17 18:00')).length, 2);
  assert.deepEqual(listTodos(at('2026-12-18 08:00')).map((t) => t.text), ['留著']);
});

test('[T-04] 今天預計加到最上面、同一天不重複', () => {
  addTodo('手動', at('2026-12-17 08:00'));
  const items = [{ text: '看 MR', tag: 'review' }, { text: '寫測試', tag: 'opd' }];
  mergePlanTodos(items, '2026-12-17', at('2026-12-17 08:30'));
  mergePlanTodos(items, '2026-12-17', at('2026-12-17 09:00'));
  const list = listTodos(at('2026-12-17 09:00'));
  assert.deepEqual(list.map((t) => t.text), ['看 MR', '寫測試', '手動']);
  assert.equal(list[0].fromPlan, true);
  assert.equal(list[0].planDate, '2026-12-17');
  assert.equal(list[2].planDate, null);
});
