import { existsSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { addDays, taipeiDate } from '../time.ts';

export type MemSession = {
  project: string; request: string; investigated: string; completed: string; nextSteps: string; createdAt: string;
};

/** D-05：讀台北某天的 session_summaries（唯讀） */
export function readSessions(dbPath: string, date: string): MemSession[] {
  if (!existsSync(dbPath)) return [];
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const rows = db.prepare(`select project, request, investigated, completed, next_steps, created_at
      from session_summaries where created_at_epoch >= ? and created_at_epoch < ? order by created_at_epoch`)
      .all(taipeiDate(date).getTime(), taipeiDate(addDays(date, 1)).getTime()) as Record<string, string | null>[];
    return rows.map((r) => ({
      project: r.project ?? '', request: r.request ?? '', investigated: r.investigated ?? '',
      completed: r.completed ?? '', nextSteps: r.next_steps ?? '', createdAt: r.created_at ?? '',
    }));
  } finally {
    db.close();
  }
}

/** D-06：公司專案資料夾名稱 */
export function listWorkRepos(roots: string[]): Set<string> {
  const out = new Set<string>();
  for (const r of roots) {
    try {
      for (const e of readdirSync(r, { withFileTypes: true })) if (e.isDirectory()) out.add(e.name);
    } catch { /* 資料夾不存在就略過 */ }
  }
  return out;
}

export type ProjectKind = 'work' | 'personal' | 'unknown';

export function classifyProject(project: string, workRepos: Set<string>, personal: string[]): ProjectKind {
  if (personal.includes(project)) return 'personal';
  if (workRepos.has(project)) return 'work';
  return 'unknown';
}
