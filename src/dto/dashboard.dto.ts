// 來源：docs/specs/dashboard.md §6

/** 每個資料來源的抓取狀態 */
export type SourceStatus = {
  /** 最近一次抓取是否成功 */
  ok: boolean;
  /** 最後一次成功的時間（ISO 8601）；從沒成功過為 null */
  updatedAt: string | null;
  /** 失敗原因（使用者看得懂的中文）；成功時為 null */
  error: string | null;
};

/** GET /api/dashboard 等端點的回應 */
export type DashboardResponse = {
  /** 伺服器現在時間（ISO 8601） */
  now: string;
  /** 今天（YYYY-MM-DD，台北時間） */
  today: string;
  /** 是否為展示模式（假資料），P-04 */
  demo: boolean;
  /** 畫面相關設定 */
  settings: DashboardSettings;
  /** 基準時間（ISO 8601），G-04 */
  baseline: string;
  /** 今天是否按過「講完了」，V-03 */
  dailyDone: boolean;
  timeline: TimelineDto;
  daily: DailyCard;
  todos: Todo[];
  lunch: LunchCard;
  leave: LeaveCard;
  mrs: MrCard;
  news: NewsCard;
  /** 頁尾顯示的最後更新時間：各來源 updatedAt 的最大值；都沒有時為 null */
  lastUpdatedAt: string | null;
};

export type DashboardSettings = {
  /** daily 開始時間 HH:mm */
  dailyTime: string;
  /** 自動切換白天模式時間 HH:mm */
  autoSwitchTime: string;
  /** 天氣預設地點 */
  weatherFallback: WeatherFallback;
  /** 自動重新整理間隔（分鐘），R-05 */
  autoRefreshMinutes: number;
  /** 上班時間，只在這段時間內自動重新整理，R-05 */
  workHours: WorkHours;
};

export type WorkHours = {
  /** HH:mm */
  start: string;
  /** HH:mm */
  end: string;
};

export type WeatherFallback = {
  lat: number;
  lon: number;
  /** 顯示用地名，例如「台北」 */
  label: string;
};

export type TimelineDto = {
  /** 今天超過時程最後一天時為 true，H-06 */
  ended: boolean;
  /** 上方說明文字，例如「開發截止 12/23，之後 QA 到 12/29、緩衝到 12/31」 */
  caption: string;
  /** 右側文字：「還有 N 個工作天」／「QA 中」／「緩衝中」 */
  status: string;
  /** 三段日曆天數 */
  devDays: number;
  qaDays: number;
  bufferDays: number;
  /** 今天在整條上的位置 0～1（取當天中點） */
  todayRatio: number;
  /** 底下的日期標記 */
  marks: TimelineMark[];
};

export type TimelineMark = {
  /** 例如「12/1」「今天 12/17」「QA 12/24」「12/31」 */
  label: string;
  /** 位置 0～1 */
  ratio: number;
  /** 是否為今天的標記 */
  isToday: boolean;
};

export type DailyCard = {
  status: SourceStatus;
  /** 「昨天」段落實際使用的日期（YYYY-MM-DD）：上一個工作日，或 D-09 往前找到的那天；找不到為 null */
  yesterdayDate: string | null;
  /** 第一段標題：yesterdayDate 是上一個工作日時為「昨天」，否則為「12/15（二）」（D-09）；找不到紀錄時為「昨天」 */
  yesterdayLabel: string;
  yesterday: DailyItem[];
  today: DailyItem[];
};

export type DailyItem = {
  /** 一句講得出口的話 */
  text: string;
  /** 專案名或類型 */
  tag: string;
};

/** POST /api/daily-run 的回應 */
export type DailyRunResponse = {
  /** 本次是否新產生了 daily 提詞（當天已產生過則為 false） */
  generated: boolean;
  /** 各來源本次抓取結果 */
  sources: DailyRunSource[];
};

export type DailyRunSource = {
  /** lunch / news / leave / mrs / holidays / daily */
  name: string;
  status: SourceStatus;
};

export type DailyDoneRequest = {
  /** true：按下講完了 */
  done: boolean;
};

export type OpenUrlRequest = {
  /** 要用預設瀏覽器開的網址，只接受 http／https，S-08 */
  url: string;
};

export type LunchCard = {
  status: SourceStatus;
  /** 該週週一到週五，依日期排序；抓不到或解析不出來時為空陣列，L-05 */
  days: LunchDay[];
};

export type LunchDay = {
  /** YYYY-MM-DD */
  date: string;
  /** 一～五 */
  weekday: string;
  /** 是否為今天，L-06 */
  isToday: boolean;
  /** 空陣列代表這天沒有菜單，L-05 */
  rows: LunchRow[];
};

export type LunchRow = {
  /** 例如 副食／主菜／副菜／青菜／湯品；順序見 L-02 */
  category: string;
  dishes: string[];
  /** 主菜為 true */
  main: boolean;
};

export type LeaveCard = {
  status: SourceStatus;
  rows: LeaveRow[];
};

export type LeaveRow = {
  /** 請假者暱稱 */
  name: string;
  /** 「全天」或「9:00–11:00」 */
  time: string;
  /** 代理人暱稱 */
  agent: string;
};

export type MrCard = {
  status: SourceStatus;
  review: MrItem[];
  mine: MrItem[];
  /** M-06 等核准數 */
  waitingApproval: number;
  /** M-06 依賴升版機器人開的 MR 數 */
  botMrs: number;
  /** M-07 */
  count: number;
};

export type MrItem = {
  title: string;
  /** 專案名（GitLab path 最後一段） */
  project: string;
  url: string;
  /** 「5 小時」「2 天」「今早」 */
  age: string;
  /** review：等你 review；comment：有新留言；failed：核准後 pipeline 失敗 */
  level: 'review' | 'comment' | 'failed';
  /** 補充文字，例如「2 則新留言」；review 為 null */
  note: string | null;
};

export type NewsCard = {
  status: SourceStatus;
  items: NewsItem[];
  /** N-03 新的則數 */
  newCount: number;
};

export type NewsItem = {
  kind: 'notice' | 'forum';
  title: string;
  /** YYYY-MM-DD */
  date: string;
  url: string;
  isNew: boolean;
};

export type Todo = {
  /** UUID */
  id: string;
  text: string;
  done: boolean;
  /** 建立時間 ISO 8601 */
  createdAt: string;
  /** 完成時間 ISO 8601；未完成為 null */
  doneAt: string | null;
  /** 來自「今天預計」 */
  fromPlan: boolean;
  /** 來自哪一天的「今天預計」（YYYY-MM-DD）；手動新增為 null */
  planDate: string | null;
};

export type CreateTodoRequest = {
  /** 前後空白會去掉；去掉後為空回 400 */
  text: string;
};

export type UpdateTodoRequest = {
  done: boolean;
};
