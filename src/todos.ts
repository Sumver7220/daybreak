import { randomUUID } from 'node:crypto';
import type { DailyItem, Todo } from './dto/dashboard.dto.ts';
import { readJson, writeJson } from './store.ts';
import { todayStr } from './time.ts';

const load = () => readJson<Todo[]>('todos', []);
const save = (t: Todo[]) => writeJson('todos', t);

/** T-03：先移除昨天以前完成的 */
export function listTodos(now: Date): Todo[] {
  const all = load();
  const today = todayStr(now);
  const kept = all.filter((t) => !(t.done && t.doneAt && todayStr(new Date(t.doneAt)) < today));
  if (kept.length !== all.length) save(kept);
  return kept;
}

/** T-01 T-02 */
export function addTodo(text: string, now: Date): Todo[] {
  const clean = text.trim();
  if (!clean) throw new Error('EMPTY');
  const list = listTodos(now);
  list.push({ id: randomUUID(), text: clean, done: false, createdAt: now.toISOString(), doneAt: null, fromPlan: false, planDate: null });
  save(list);
  return list;
}

export function setTodoDone(id: string, done: boolean, now: Date): Todo[] {
  const list = listTodos(now);
  const t = list.find((x) => x.id === id);
  if (!t) throw new Error('NOT_FOUND');
  t.done = done;
  t.doneAt = done ? now.toISOString() : null;
  save(list);
  return list;
}

export function deleteTodo(id: string): Todo[] {
  const list = load();
  const next = list.filter((x) => x.id !== id);
  if (next.length === list.length) throw new Error('NOT_FOUND');
  save(next);
  return next;
}

/** T-04：今天預計加到最上面，同一天同內容不重複 */
export function mergePlanTodos(items: DailyItem[], date: string, now: Date): Todo[] {
  const list = listTodos(now);
  const exists = new Set(list.filter((t) => t.planDate === date).map((t) => t.text));
  const added: Todo[] = items.filter((i) => i.text.trim() && !exists.has(i.text.trim())).map((i) => ({
    id: randomUUID(), text: i.text.trim(), done: false, createdAt: now.toISOString(), doneAt: null, fromPlan: true, planDate: date,
  }));
  const next = [...added, ...list];
  save(next);
  return next;
}
