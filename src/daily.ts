import { spawn } from 'node:child_process';
import type { DailyItem } from './dto/dashboard.dto.ts';
import { isWorkday, previousWorkday, type Calendar } from './calendar.ts';
import type { ProjectKind } from './sources/claude-mem.ts';
import type { GitlabEvent } from './sources/gitlab.ts';
import { ROOT } from './config.ts';

export type PromptSession = {
  project: string; kind: ProjectKind; request: string; investigated: string; completed: string; nextSteps: string;
};

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
/** 提示詞長度上限（字元） */
const MAX_PROMPT = 40000;

/** D-03～D-06、G-09 */
export function buildDailyPrompt(input: { date: string; sessions: PromptSession[]; events: GitlabEvent[] }): string {
  const sessions = input.sessions.filter((s) => s.kind !== 'personal');
  const parts = sessions.map((s, i) => [
    `### 工作階段 ${i + 1}（專案：${s.project}${s.kind === 'unknown' ? '；請判斷是否為工作，拿不準就保留' : ''}）`,
    `要求：${clip(s.request, 400)}`,
    s.investigated && `調查：${clip(s.investigated, 400)}`,
    `完成：${clip(s.completed, 600)}`,
    `下一步：${clip(s.nextSteps, 400)}`,
  ].filter(Boolean).join('\n'));
  const events = input.events.map((e) => `- ${e.project}｜${e.action} ${e.target}｜${e.title}`);

  const head = `你在幫一位工程師準備早上口頭站立會議（daily）要講的內容。以下是他 ${input.date} 的工作紀錄。

請只輸出一個 JSON，不要其他文字：
{"yesterday":[{"text":"…","tag":"…"}],"today":[{"text":"…","tag":"…"}]}

規則：
- yesterday：${input.date} 做了什麼，包含沒有 commit 的工作（測試、review、討論、規劃、調查）。同一件事的多個工作階段合併成一條。
- today：2～3 條，依各工作階段的「下一步」整理成今天預計要做的事。
- 每條 text 是一句講得出口的口語，繁體中文（台灣用語），不超過 40 字；最重要的放前面。
- tag 寫專案名，或類型：規劃、調查、測試、review、GitLab。
- 不寫 commit hash、分支名、檔案路徑。
- 不得寫出任何客戶或個人資料（真實姓名、證件號碼、帳號、聯絡方式）。
- 只寫公司工作；個人練習、履歷、個人工具不要寫。

`;
  let body = `## claude 工作紀錄\n${parts.join('\n\n') || '（無）'}\n\n## GitLab 活動\n${events.join('\n') || '（無）'}`;
  if (head.length + body.length > MAX_PROMPT) body = body.slice(0, MAX_PROMPT - head.length);
  return head + body;
}

export type DailyOutput = { yesterday: DailyItem[]; today: DailyItem[] };

function validItems(x: unknown): x is DailyItem[] {
  return Array.isArray(x) && x.every((i) => typeof i?.text === 'string' && typeof i?.tag === 'string');
}

export function parseDailyOutput(text: string): DailyOutput {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('BAD_OUTPUT');
  let j: { yesterday?: unknown; today?: unknown };
  try { j = JSON.parse(text.slice(start, end + 1)); } catch { throw new Error('BAD_OUTPUT'); }
  if (!validItems(j.yesterday) || !validItems(j.today ?? [])) throw new Error('BAD_OUTPUT');
  return { yesterday: j.yesterday, today: (j.today ?? []) as DailyItem[] };
}

export type ClaudeExec = (prompt: string) => Promise<string>;

/** claude -p，提示詞走 stdin；在專案資料夾執行（屬個人專案，不會回頭被 D-06 收進 daily） */
const defaultClaudeExec: ClaudeExec = (prompt) => new Promise((resolve, reject) => {
  const p = spawn('claude', ['-p', '--output-format', 'text'], { cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.on('error', reject);
  p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`EXIT_${code}`))));
  p.stdin.end(prompt);
});

export async function runClaude(prompt: string, o: { timeoutMs?: number; exec?: ClaudeExec } = {}): Promise<string> {
  const exec = o.exec ?? defaultClaudeExec;
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error('TIMEOUT')), o.timeoutMs ?? 180000); });
  try {
    return await Promise.race([exec(prompt), timeout]);
  } catch (e) {
    if ((e as { code?: string }).code === 'ENOENT') throw new Error('NO_CLAUDE');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** D-09：從上一個工作日往前找有紀錄的那天，最多 maxDays 個工作日 */
export async function findRecordDate(
  today: string, cal: Calendar, hasRecord: (date: string) => Promise<boolean>, maxDays = 10,
): Promise<string | null> {
  let d = today;
  for (let i = 0; i < maxDays; i++) {
    d = previousWorkday(d, cal);
    if (isWorkday(d, cal) && (await hasRecord(d))) return d;
  }
  return null;
}
