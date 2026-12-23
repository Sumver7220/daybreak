/** P-04：展示模式。全部是虛構資料，日期跟著今天走；不呼叫 GitLab、claude，也不讀本機工作紀錄 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Config, Milestones } from './config.ts';
import { runDaily, realDeps, type Deps } from './refresh.ts';
import { previousWorkday } from './calendar.ts';
import type { RawMr } from './sources/gitlab.ts';
import { dataDir } from './store.ts';
import { addDays, todayStr, weekdayOf } from './time.ts';
import { addTodo } from './todos.ts';

const ME = 'demo';

function demoMilestones(today: string): Milestones {
  return {
    devStart: addDays(today, -15), devEnd: addDays(today, 7),
    qaStart: addDays(today, 8), qaEnd: addDays(today, 14),
    bufferStart: addDays(today, 15), bufferEnd: addDays(today, 17),
  };
}

/** 不自動切版面，任何時間打開都先看到 daily；按「講完了」再切 */
export function demoConfig(cfg: Config): Config {
  return Object.defineProperty({ ...cfg, demo: true, gitlabUser: ME, autoSwitchTime: '23:59' }, 'milestones', {
    enumerable: true, get: () => demoMilestones(todayStr()),
  });
}

const MENU: [string, string[]][][] = [
  [['主菜', ['蔥燒豆腐燉肉']], ['副菜', ['玉米炒蛋', '涼拌小黃瓜']], ['青菜', ['蒜炒高麗菜']], ['湯品', ['蘿蔔排骨湯']], ['水果', ['橘子']]],
  [['副食', ['番茄肉醬麵']], ['主菜', ['檸檬香煎雞排']], ['副菜', ['紅燒油豆腐', '毛豆玉米粒']], ['青菜', ['清炒菠菜']], ['湯品', ['紫菜蛋花湯']], ['甜湯', ['紅豆湯']]],
  [['主菜', ['味噌烤鯖魚']], ['副菜', ['麻婆豆腐', '芝麻牛蒡絲']], ['青菜', ['薑絲炒水蓮']], ['湯品', ['玉米濃湯']], ['水果', ['香蕉']]],
  [['副食', ['南瓜燉飯']], ['主菜', ['三杯雞']], ['副菜', ['番茄炒蛋', '滷海帶']], ['青菜', ['蒜香地瓜葉']], ['湯品', ['冬瓜蛤蜊湯']], ['水果', ['芭樂']]],
  [['主菜', ['泰式打拋豬', '香烤杏鮑菇（素）']], ['副菜', ['日式蒸蛋', '涼拌木耳']], ['青菜', ['清炒青江菜']], ['湯品', ['酸辣湯']], ['甜湯', ['綠豆薏仁湯']], ['其他', ['生菜沙拉']]],
];

const hoursAgo = (now: Date, h: number) => new Date(now.getTime() - h * 3600000).toISOString();

function mr(now: Date, id: number, p: Partial<RawMr> & { hours: number }): RawMr {
  const { hours, ...rest } = p;
  return {
    project: 'shop-web', title: '', url: `https://gitlab.example.com/demo/-/merge_requests/${id}`, sourceBranch: `feat/${id}`,
    createdAt: hoursAgo(now, hours), author: ME, approvedBy: [], iApproved: false, pipelineStatus: 'success', notes: [], ...rest,
  };
}

export function demoDeps(cfg: Config, clock: () => Date = () => new Date()): Deps {
  const today = () => todayStr(clock());
  return {
    openUrl: realDeps(cfg).openUrl,
    fetchLunch: async () => {
      const monday = addDays(today(), -((weekdayOf(today()) + 6) % 7));
      return { days: MENU.map((rows, i) => ({ date: addDays(monday, i), rows: rows.map(([category, dishes]) => ({ category, dishes })) })) };
    },
    fetchLeave: async () => ({ leaves: [
      { name: 'Mia', from: `${today()} 09:00`, to: `${addDays(today(), 1)} 18:00`, agent: 'Leo' },
      { name: 'Owen', from: `${today()} 09:00`, to: `${today()} 11:00`, agent: 'Nina' },
      { name: 'Ruby', from: `${today()} 15:00`, to: `${today()} 18:00`, agent: 'Owen' },
    ] }),
    fetchNews: async () => {
      const item = (id: number, kind: string, title: string, ago: number) =>
        ({ kind, title, date: addDays(today(), -ago), url: `https://intranet.example.com/news/${id}` });
      return { items: [
        item(1, 'notice', '下週三晚上 10 點系統維護，約 30 分鐘', 0),
        item(2, 'forum', '（售）人體工學椅，九成新，可面交', 0),
        item(3, 'notice', '年度健康檢查開始登記', 1),
        item(4, 'forum', '羽球社週五缺兩位，歡迎新手', 3),
        item(5, 'notice', '三樓會議室設備更新完成', 4),
        item(6, 'forum', '有人想一起團購咖啡豆嗎？', 5),
        item(7, 'notice', '新進同仁教育訓練教材已上架', 6),
        item(8, 'forum', '（送）螢幕支架一組，自取', 8),
      ] };
    },
    fetchMrs: async () => {
      const now = clock();
      return {
        reviewMrs: [
          mr(now, 101, { hours: 5, author: 'leo', title: 'feat: 購物車支援優惠券疊加' }),
          mr(now, 102, { hours: 50, author: 'nina', project: 'order-api', title: 'fix: 訂單匯出時區錯誤' }),
          ...[201, 202, 203].map((id) => mr(now, id, { hours: 20, author: 'renovate-bot', sourceBranch: `${cfg.botBranchPrefix}${id}`, title: 'chore(deps)' })),
        ],
        myMrs: [
          mr(now, 103, { hours: 26, title: 'feat: 結帳頁改用新版表單元件', notes: [
            { author: 'leo', createdAt: hoursAgo(now, 2), system: false }, { author: 'nina', createdAt: hoursAgo(now, 1), system: false }] }),
          mr(now, 104, { hours: 72, project: 'order-api', title: 'refactor: 拆分庫存檢查服務', approvedBy: ['mia'], pipelineStatus: 'failed' }),
          mr(now, 105, { hours: 8, title: 'test: 補上運費計算測試' }),
        ],
      };
    },
    fetchHolidays: async () => [],
    generateDaily: async (day, cal) => ({
      yesterdayDate: previousWorkday(day, cal),
      yesterday: [
        { text: '結帳頁換成新版表單元件，MR 已經送出', tag: 'shop-web' },
        { text: '查到訂單重複送出的原因，是按鈕沒有鎖住', tag: '調查' },
        { text: '跟 Nina 討論庫存服務怎麼拆，先切出檢查那段', tag: '規劃' },
        { text: 'review 了兩支優惠券相關的 MR', tag: 'review' },
      ],
      today: [
        { text: '修好庫存服務的 pipeline', tag: 'order-api' },
        { text: '回覆結帳頁 MR 的留言', tag: 'shop-web' },
        { text: '補訂單重複送出的測試', tag: '測試' },
      ],
    }),
  };
}

/** 啟動時先把資料填好，第一次打開就有完整畫面 */
export async function seedDemo(cfg: Config, deps: Deps, now: Date): Promise<void> {
  const first = !existsSync(join(dataDir(), 'todos.json'));
  await runDaily(deps, cfg, now);
  if (first) for (const t of ['整理下週展示用的截圖', '更新專案 README']) addTodo(t, now);
}
