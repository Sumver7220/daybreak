import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { MrItem } from '../dto/dashboard.dto.ts';
import { diffDays, taipeiParts, todayStr } from '../time.ts';

export type Glab = (path: string) => Promise<unknown>;

export function makeGlab(host: string): Glab {
  const run = promisify(execFile);
  return async (path) => {
    const { stdout } = await run('glab', ['api', '--hostname', host, path], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, timeout: 30000 });
    return JSON.parse(stdout);
  };
}

export type RawNote = { author: string; createdAt: string; system: boolean };
export type RawMr = {
  project: string; title: string; url: string; sourceBranch: string; createdAt: string; author: string;
  /** 核准者帳號 */
  approvedBy: string[];
  iApproved: boolean;
  pipelineStatus: string | null;
  notes: RawNote[];
};

type ApiMr = {
  project_id: number; iid: number; title: string; web_url: string; source_branch: string; created_at: string;
  author: { username: string }; references: { full: string };
};
type ApiApprovals = { approved_by?: { user: { username: string } }[]; user_has_approved?: boolean };
type ApiNote = { author: { username: string }; created_at: string; system: boolean };

const projectName = (m: ApiMr) => m.references.full.split('!')[0].split('/').pop() ?? '';

async function toRaw(g: Glab, m: ApiMr, withDetail: boolean): Promise<RawMr> {
  const base = `projects/${m.project_id}/merge_requests/${m.iid}`;
  const ap = (await g(`${base}/approvals`)) as ApiApprovals;
  let pipelineStatus: string | null = null;
  let notes: RawNote[] = [];
  if (withDetail) {
    const detail = (await g(base)) as { head_pipeline?: { status?: string } | null };
    pipelineStatus = detail.head_pipeline?.status ?? null;
    notes = ((await g(`${base}/notes?sort=desc&per_page=100`)) as ApiNote[])
      .map((n) => ({ author: n.author.username, createdAt: n.created_at, system: n.system }));
  }
  return {
    project: projectName(m), title: m.title, url: m.web_url, sourceBranch: m.source_branch,
    createdAt: m.created_at, author: m.author.username,
    approvedBy: (ap.approved_by ?? []).map((a) => a.user.username),
    iApproved: ap.user_has_approved ?? false,
    pipelineStatus, notes,
  };
}

export type MrInputs = { reviewMrs: RawMr[]; myMrs: RawMr[] };

export async function fetchMrInputs(g: Glab, me: string, botBranchPrefix: string): Promise<MrInputs> {
  if (!me) throw new Error('NO_GITLAB_USER');
  const review = (await g(`merge_requests?scope=all&state=opened&reviewer_username=${encodeURIComponent(me)}&per_page=100`)) as ApiMr[];
  const mine = (await g('merge_requests?scope=created_by_me&state=opened&per_page=100')) as ApiMr[];
  const isDep = (m: ApiMr) => m.source_branch.startsWith(botBranchPrefix);
  // 依賴升版機器人的 MR 只需要數量，不查細節
  const stub = (m: ApiMr): RawMr => ({
    project: projectName(m), title: m.title, url: m.web_url, sourceBranch: m.source_branch, createdAt: m.created_at,
    author: m.author.username, approvedBy: [], iApproved: false, pipelineStatus: null, notes: [],
  });
  return {
    reviewMrs: await Promise.all(review.map((m) => (isDep(m) ? stub(m) : toRaw(g, m, false)))),
    myMrs: await Promise.all(mine.map((m) => (isDep(m) ? stub(m) : toRaw(g, m, true)))),
  };
}

/** M-08：今天中午前建立寫「今早」；未滿 24 小時寫小時；其他寫日曆天數 */
export function mrAge(createdAt: string, now: Date): string {
  const created = new Date(createdAt);
  if (todayStr(created) === todayStr(now) && taipeiParts(created).hh < 12) return '今早';
  const hours = Math.max(1, Math.floor((now.getTime() - created.getTime()) / 3600000));
  return hours < 24 ? `${hours} 小時` : `${Math.max(1, diffDays(todayStr(created), todayStr(now)))} 天`;
}

export type MrClassified = {
  review: MrItem[]; mine: MrItem[]; waitingApproval: number; botMrs: number; count: number;
};

/** M-01～M-07 */
export function classifyMrs(
  input: MrInputs,
  o: { me: string; baseline: string; botBranchPrefix: string; now: Date },
): MrClassified {
  const isDep = (m: RawMr) => m.sourceBranch.startsWith(o.botBranchPrefix);
  const deps = new Set([...input.reviewMrs, ...input.myMrs].filter(isDep).map((m) => m.url));
  const item = (m: RawMr, level: MrItem['level'], note: string | null): MrItem => ({
    title: m.title, project: m.project, url: m.url, age: mrAge(m.createdAt, o.now), level, note,
  });

  const review = input.reviewMrs.filter((m) => !isDep(m) && !m.iApproved && m.author !== o.me)
    .map((m) => item(m, 'review', null));

  const mine: MrItem[] = [];
  let waitingApproval = 0;
  for (const m of input.myMrs.filter((x) => !isDep(x))) {
    const approved = m.approvedBy.length > 0;
    const myLast = m.notes.filter((n) => n.author === o.me).map((n) => n.createdAt).sort().at(-1) ?? '';
    const fresh = m.notes.filter((n) => !n.system && n.author !== o.me
      && Date.parse(n.createdAt) > Date.parse(o.baseline) && (!myLast || Date.parse(n.createdAt) > Date.parse(myLast)));
    if (approved && m.pipelineStatus === 'failed') mine.push(item(m, 'failed', '已核准，但 pipeline 失敗'));
    else if (fresh.length > 0) mine.push(item(m, 'comment', `${fresh.length} 則新留言`));
    else if (!approved) waitingApproval++;
  }
  return { review, mine, waitingApproval, botMrs: deps.size, count: review.length + mine.length };
}

export type GitlabEvent = { action: string; target: string; title: string; project: string; createdAt: string };

type ApiEvent = {
  action_name: string; target_type: string | null; target_title: string | null; project_id: number; created_at: string;
  push_data?: { ref?: string; commit_title?: string } | null;
};

/** D-05：某天的 GitLab 活動（after/before 為不含的日期） */
export async function fetchEvents(g: Glab, date: string, dayBefore: string, dayAfter: string): Promise<GitlabEvent[]> {
  const events = ((await g(`events?after=${dayBefore}&before=${dayAfter}&per_page=100`)) as ApiEvent[])
    .filter((e) => todayStr(new Date(e.created_at)) === date);
  const names = new Map<number, string>();
  for (const id of new Set(events.map((e) => e.project_id))) {
    try { names.set(id, ((await g(`projects/${id}`)) as { path: string }).path); } catch { names.set(id, ''); }
  }
  return events.map((e) => ({
    action: e.action_name,
    target: e.target_type ?? (e.push_data ? 'push' : ''),
    title: e.target_title ?? e.push_data?.commit_title ?? '',
    project: names.get(e.project_id) ?? '',
    createdAt: e.created_at,
  }));
}
