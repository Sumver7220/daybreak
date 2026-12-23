# 上班晨報 dashboard 開發規格

| 項目     | 內容 |
| -------- | ---- |
| 專案     | `daybreak`（個人工具，只在使用者自己的 Mac 上跑） |
| 範圍     | 後端：`src/`（Node 24 本機服務）；前端：`public/`（純 HTML／CSS／JS）；排程：`scripts/`、`launchd/` |
| 狀態     | 已實作 |
| 最後更新 | 2026-12-23（公開版：公司來源改為可替換的 JSON 來源、加展示模式） |


## 1. 範圍

**包含**：頁首（日期、天氣、專案時程）、daily 提詞、待辦、午餐、請假、MR、公司消息；早上／白天模式切換；每天 8:30 自動抓資料；手動重新整理。

**不含**：行事曆、信件、常用連結與小工具、特休餘額、手機版、多人使用。之後要加，走變更提案。

## 2. 名詞定義

| 名詞 | 定義 |
| ---- | ---- |
| daily | 每天 9:40 的口頭站立會議 |
| daily 提詞 | 「昨天」「今天預計」兩段條列，給使用者 daily 時看著講 |
| 講完了 | 使用者按下按鈕表示 daily 結束 |
| 今天預計 | daily 提詞中「今天」那段的項目 |
| 時程 | 設定檔裡的開發、QA、緩衝三段日期 |
| 依賴升版 MR | 機器人（例如 Renovate）開的升版 MR，分支以設定檔 `botBranchPrefix` 開頭 |

共用名詞見 domain.md。

## 3. 結構

### 3.0 畫面（設計基準 1900×1000；卡片放得下就不顯示捲軸，放不下時在卡片內捲動，見 Q-20）

早上模式：

```
┌ H 頁首：日期＋天氣(W)               專案時程條(H) ┐
├──────────────┬────────┬────────┬────────┤
│ D daily 提詞  │ T 待辦  │ L 午餐  │ M MR   │
│ （兩欄寬，    │        ├────────┤        │
│   整個高度）  │        │ A 請假  │        │
│              ├────────┴────────┴────────┤
│              │ N 公司消息（橫跨三格）       │
└──────────────┴──────────────────────────┘
                              R 頁尾：更新時間＋重新整理
```

白天模式：

```
┌ H 頁首 ──────────────────────────────────────────┐
├──────────────┬─────────────────┬────────┤
│ T 待辦        │ M MR（兩欄寬）    │ L 午餐  │
│ （兩欄寬，    │                 ├────────┤
│   整個高度）  │                 │ A 請假  │
│              ├─────────────────┴────────┤
│              │ N 公司消息（橫跨三格）       │
└──────────────┴──────────────────────────┘
```

視覺細節（顏色、字級、圓角、間距、圖示）以設計圖為準，見 U-01～U-05。

### 3.1 資料表

不使用資料庫。本機資料檔放 `data/`（不進版控）：

| 檔案 | 內容 |
| ---- | ---- |
| `data/cache.json` | 各資料來源最後一次成功的資料與時間、最後一次的錯誤；消息第一次看到的時間（N-02）；daily 產生日期（D-07）；假日抓取時間（S-07） |
| `data/todos.json` | 待辦清單（型別見 §6.6 `Todo`） |
| `data/state.json` | 基準時間、當天第一次打開時間、講完了的日期、開過 Chrome 的日期 |

讀取 claude-mem 的 `~/.claude-mem/claude-mem.db`（唯讀，表 `session_summaries`）。

### 3.2 後端資料流

```
launchd 每日工作 ─POST /api/daily-run─▶ refresh.runDaily ─▶ 各 source（lunch / news / leave / gitlab / holidays）
                                                       └▶ daily.generateDaily（claude-mem＋GitLab 活動 → claude -p）
前端 ─GET /api/dashboard─▶ buildDashboard（cache＋state＋todos＋calendar）
```

## 4. 規則

### U 視覺（以設計圖為準）

| 編號 | 規則 |
| ---- | ---- |
| U-01 | 淺灰底、白色實心卡片；不用漸層、不用毛玻璃 |
| U-02 | 卡片標題左側為彩色小方塊＋白色線條圖示（daily 紫、待辦綠、午餐橘、請假青、公司消息藍）；MR 卡用 GitLab logo |
| U-03 | 按鈕 hover 上浮 1px、按下下沉縮小；可點的列 hover 換底色 |
| U-04 | 開頁時卡片依序淡入一次、時程條長出一次；系統設定減少動態時不播 |
| U-05 | 1900×1000 下整頁不捲動 |

### H 頁首與時程

| 編號 | 規則 |
| ---- | ---- |
| H-01 | 左側顯示日期（`12 月 17 日 星期四`），同一行接天氣（見 W-01）；不顯示問候語 |
| H-02 | 右側時程條分三段：開發、QA、緩衝，長度依**日曆天**比例 |
| H-03 | 開發段到今天為止深藍、之後淺藍；QA 黃；緩衝灰 |
| H-04 | 今天以黑色直線標示，下方標 `今天 M/D`；底下另標開發起日、QA 起日、時程最後一天，各自對準位置且不重疊 |
| H-05 | 上方一行左寫 `開發截止 M/D，之後 QA 到 M/D、緩衝到 M/D`，右寫 `還有 N 個工作天`；N＝今天到開發截止日（含兩端）的工作日數（domain.md G-02） |
| H-06 | 今天已超過時程最後一天時，時程條改為一行灰字 `時程已結束，請更新 config.json` |
| H-07 | 開發截止日已過、還在 QA 或緩衝期間時，右側改寫 `QA 中` 或 `緩衝中` |

### W 天氣

| 編號 | 規則 |
| ---- | ---- |
| W-01 | 顯示：線條圖示、目前溫度、天氣描述、最低–最高溫、降雨機率、地名 |
| W-02 | 位置用瀏覽器定位（第一次詢問權限）；拒絕、逾時 5 秒或失敗時用設定檔的預設地點 |
| W-03 | 資料來源 Open-Meteo（免 key）；地名用設定檔預設地名（不做反查） |
| W-04 | Open-Meteo 抓不到時，頁首天氣那段整段不顯示，只留日期 |
| W-05 | 溫度與描述是現況、最低–最高溫與降雨機率是今天整天的預報；按重新整理或自動重新整理（R-05）時天氣一起重抓；重抓失敗時保留上次的天氣，從沒成功過才依 W-04 不顯示 |

### V 模式切換

| 編號 | 規則 |
| ---- | ---- |
| V-01 | 預設為早上模式 |
| V-02 | 按「講完了」或台北時間到達 `autoSwitchTime`（10:00）時切成白天模式 |
| V-03 | 當天按過「講完了」後，重新整理或重新載入仍維持白天模式；隔天回到早上模式 |
| V-04 | 白天模式的待辦卡有「再看一次 daily」，只在前端暫時切回早上模式，不改變 V-03 的記錄 |
| V-05 | 頁面開著跨日時自動重新載入 |

### D daily 提詞

| 編號 | 規則 |
| ---- | ---- |
| D-01 | 標題 `今天 daily 要講的`，旁邊紫色小字：早於 `dailyTime` 顯示 `9:40 開始，還有 N 分鐘`，之後顯示 `進行中`；每分鐘更新 |
| D-02 | 「昨天」段落：上一個工作日（domain.md G-02）的工作，條列全部展開不收合（沒有紀錄時見 D-09） |
| D-03 | 「今天」段落：2～3 條，來自「昨天」段落所用那天各工作階段的「下一步」 |
| D-04 | 每條一句講得出口的話，下方小字標專案名或類型（規劃、調查、測試、review、GitLab）；最重要的放前面；不寫 commit hash、分支名 |
| D-05 | 資料來源：claude-mem `session_summaries`＋GitLab 活動（push、MR 開／合、approve、留言） |
| D-06 | 只寫工作相關：專案資料夾在 `workRepoRoots` 底下的算工作；在 `personalProjects` 的不算；其他（例如在家目錄開的 session）交給 `claude -p` 依內容判斷，拿不準就保留 |
| D-07 | 每天只產生一次（8:30 或當天第一次執行每日工作時）；重新整理不重新產生 |
| D-08 | 產生失敗時顯示上次成功的內容並標示（見 R-03）；從沒成功過顯示失敗原因 |
| D-09 | 上一個工作日沒有任何工作紀錄（claude-mem 與 GitLab 活動都沒有）時，往前逐個工作日找，用最近一個有紀錄的那天；段落標題改成那天的日期，例如 `12/11（五）`。最多往前找 10 個工作日，都沒有時「昨天」顯示 `最近兩週沒有工作紀錄`、「今天」不顯示 |

### T 待辦

| 編號 | 規則 |
| ---- | ---- |
| T-01 | 可新增（輸入後按 Enter）、打勾／取消打勾、刪除；刪除鈕在滑過該列時出現，按下直接刪除，不跳確認 |
| T-02 | 空白或只有空格的內容不新增 |
| T-03 | 已完成的項目保留到隔天第一次讀取時才移除 |
| T-04 | 每天產生 daily 提詞後，「今天預計」項目加入待辦最上面並標 `今天預計`；同一天同內容不重複加入 |
| T-05 | 早上模式不顯示「今天預計」項目，改在清單下方顯示 `daily 的「今天預計」講完後會加進來`；白天模式全部顯示 |
| T-06 | 標題右側顯示未完成件數 `N 件`（依目前模式實際顯示的項目計算） |

### L 午餐

| 編號 | 規則 |
| ---- | ---- |
| L-01 | 顯示今天所在那週的週一到週五，標題列用「一 二 三 四 五」分頁切換；預設選今天，今天是週末時預設週一；切換只在前端，重新載入回到預設 |
| L-02 | 類別在左、菜名在右；順序：副食、主菜、副菜、青菜、湯品、甜湯、水果、其他；不在清單內的類別排在最後 |
| L-03 | 同類多道菜用頓號接在同一行；主菜字放大加粗 |
| L-04 | 當天沒有菜的類別整行不顯示 |
| L-05 | 選到的那天沒有菜時顯示 `這天沒有菜單`；整週都沒有時不顯示分頁，只顯示 `沒有菜單` |
| L-06 | 分頁上今天那天有標示；午餐卡右上角有 `看全部`，點了開懸浮視窗，以表格列出整週（列＝類別、欄＝週一到週五），類別規則同 L-02～L-04（整週都沒菜的類別才不顯示），今天那欄底色標示 |
| L-07 | 懸浮視窗按 Esc、點背景或右上角關閉鈕都會關閉 |
| L-08 | 卡片高度固定為該週菜最多（最高）那天的高度，切換星期時卡片不變高變矮（2026-12-17） |

### A 請假

| 編號 | 規則 |
| ---- | ---- |
| A-01 | 從請假來源（P-01）取出今天有請假的人 |
| A-02 | 三欄：暱稱、時間、`代理 <代理人暱稱>`；不顯示分機 |
| A-03 | 請假期間完整涵蓋今天的上班時間（`workHours`，09:00–18:00）時，時間寫 `全天`；否則寫實際時段，例如 `9:00–11:00`（小時不補零） |
| A-04 | 跨多天請假，中間的日子依 A-03 判斷（必為全天） |
| A-05 | 沒有人請假時顯示 `今天沒有人請假` |
| A-06 | 來源沒設定或讀取失敗時依 P-02、R-03 顯示原因 |

### M MR

| 編號 | 規則 |
| ---- | ---- |
| M-01 | 「等你 review」：指定使用者為 reviewer、使用者尚未 approve 的 open MR，排除依賴升版 MR |
| M-02 | 「你發的」：使用者自己的 open MR，符合任一條就列：有新留言；已有人核准且 pipeline 失敗 |
| M-03 | 新留言＝別人的、非系統留言，時間晚於基準時間（domain.md G-04），且晚於使用者在該 MR 的最後一則留言；顯示 `N 則新留言`，藍點 |
| M-04 | 還沒有人核准時 pipeline 失敗一律不顯示；已有人核准且 pipeline 失敗時紅點、顯示 `已核准，但 pipeline 失敗` |
| M-05 | 同一支 MR 同時符合新留言與核准後失敗時只列一筆，以紅點為準 |
| M-06 | 底部摘要：`另有 N 支等核准`（使用者的 MR 中沒人核准且未列在 M-02 的數量）；`依賴升版 N 支，可以批次處理`（不論是否指定使用者為 reviewer，依賴升版 MR 只算在這裡）；數量為 0 的那行不顯示 |
| M-07 | 標題右側 `N 件要看`＝「等你 review」筆數＋「你發的」筆數 |
| M-08 | 每筆顯示：狀態點、標題、專案名、經過時間（`N 小時`、`N 天`；今天 12:00 前建立的寫 `今早`；24 小時以上以日曆天計）；點擊在新分頁開 MR |

### N 公司消息

| 編號 | 規則 |
| ---- | ---- |
| N-01 | 來源項目分 `notice`（標 `公告`）與 `forum`（標 `開講`），同網址只列一次，混排；新的（N-02）在前，同類依日期新到舊；最多 8 則，分兩欄各 4 則 |
| N-02 | 每則前面標 `公告` 或 `開講`；新的（domain.md G-05）前面有藍點，舊的灰字。來源只有發布日期，所以「時間」以服務第一次看到該則的時間為準；第一次使用時以發布日當天 23:59 計 |
| N-03 | 標題右側 `N 則新的`；點擊在新分頁開原文 |

### R 重新整理與錯誤

| 編號 | 規則 |
| ---- | ---- |
| R-01 | 頁尾顯示最後更新時間與「重新整理」按鈕 |
| R-02 | 重新整理會重抓午餐、消息、請假、MR；不重新產生 daily 提詞（D-07） |
| R-05 | 頁面開著、視窗看得到、且在上班時間（`workHours`，09:00–18:00）內時，距離上次更新滿 `autoRefreshMinutes`（預設 30）分鐘就自動重新整理（同 R-02，不重新產生 daily）；視窗從看不到變成看得到（例如打開螢幕）時也檢查一次；同一時間只跑一次 |
| R-03 | 某來源失敗時，該卡片顯示上次成功的資料，標題旁灰字 `抓不到，顯示 HH:mm 的資料`；從沒成功過時顯示失敗原因 |

### S 排程與啟動

| 編號 | 規則 |
| ---- | ---- |
| S-01 | 服務只綁定 `127.0.0.1`，只接受 Host 為 `127.0.0.1:<port>` 或 `localhost:<port>` 的請求，其他回 403 |
| S-02 | 服務由 launchd 在登入時啟動並常駐，程式結束時自動重啟 |
| S-03 | 每日工作由 launchd 在每天 8:30 執行，睡眠錯過時醒來補跑，登入時也執行 |
| S-04 | 每日工作在台北時間早於 `fetchTime` 時什麼都不做 |
| S-05 | 每日工作執行時：等服務可連線（每 2 秒重試，最多 60 秒）→ 觸發抓全部資料與 daily 提詞 → 當天還沒開過時打開頁面：有用 Chrome 安裝成 `Daybreak` app 就開 app，否則用 Chrome |
| S-06 | 服務 60 秒內都連不上時不開 Chrome，以非 0 結束碼結束 |
| S-07 | 假日資料快取超過 30 天才重抓 |
| S-08 | 頁面上的外部連結（MR、公司消息）點了一律交給系統預設瀏覽器開，不在 Daybreak 視窗或 Chrome 開；後端只接受 `http`／`https` 網址，且請求的 `Origin` 必須是本服務自己（擋其他網站叫它開網頁），不符回 400／403；呼叫失敗時前端退回 `window.open` |

### P 資料來源與展示模式

| 編號 | 規則 |
| ---- | ---- |
| P-01 | 午餐、請假、消息由設定檔 `sources` 指定，可以是網址或本機 JSON 檔；格式見 `docs/data-sources.md` |
| P-02 | 空字串顯示 `還沒設定資料來源`；檔案不存在 `找不到資料檔`；格式不符 `資料格式不對` 且不寫入快取；消息網址只接受 `http`／`https` |
| P-03 | 要登入的系統由使用者自己的轉接程式處理，本專案不處理帳密 |
| P-04 | `demo: true`（預設）或 `pnpm demo` 為展示模式：全部是虛構資料、日期跟著今天，不呼叫 GitLab 與 claude、不讀工作紀錄；不自動切換版面（V-02），按「講完了」才切；資料放 `data/demo/`，頁尾標示 |

## 5. 驗收情境（BDD）

```gherkin
Feature: 上班晨報 dashboard
  Background:
    Given 今天是 2026-12-17（週四）
    And 時程為開發 12/01–12/23、QA 12/24–12/29、緩衝 12/30–12/31
    And 12/25 為國定假日

  # H-05
  Scenario: 顯示剩餘工作天
    Then 時程條右側顯示「還有 5 個工作天」

  # H-06
  Scenario: 時程結束
    Given 今天是 2027-01-04
    Then 時程條改為「時程已結束，請更新 config.json」

  # D-02 G-02
  Scenario: 連假後的昨天
    Given 今天是 2026-12-28（週一）
    Then daily「昨天」整理的是 2026-12-24 的工作

  # V-02 V-03
  Scenario: 講完了之後重新整理
    Given 現在是 09:55，早上模式
    When 使用者按「講完了」並重新載入頁面
    Then 顯示白天模式
    And 隔天 08:40 打開時為早上模式

  # T-04 T-05
  Scenario: 今天預計併入待辦
    Given daily「今天」有 2 條
    Then 早上模式待辦不顯示這 2 條
    And 白天模式待辦最上面顯示這 2 條，標「今天預計」

  # T-03
  Scenario: 已完成待辦隔天消失
    Given 12/17 15:00 打勾「申請特休」
    Then 12/17 當天仍顯示（刪除線）
    And 12/18 第一次讀取時已移除

  # L-02 L-03 L-04
  Scenario: 週四午餐
    Then 午餐顯示「副食 南瓜燉飯」「主菜 三杯雞」「副菜 番茄炒蛋、滷海帶」「水果 芭樂」
    And 不顯示湯品（來源是空的）

  # L-01
  Scenario: 切換看別天的午餐
    When 點分頁「一」
    Then 午餐顯示 12/14（週一）的菜
    And 重新載入後回到「四」

  # L-01
  Scenario: 週末預設看週一
    Given 今天是 2026-12-19（週六）
    Then 午餐分頁預設選「一」，且沒有任何一天標示為今天

  # L-06 L-07
  Scenario: 看整週菜單
    When 點「看全部」
    Then 跳出懸浮視窗，表格列出週一到週五各類別的菜，週四那欄有底色
    When 按 Esc
    Then 懸浮視窗關閉

  # A-03 A-04
  Scenario: 跨日與部分時段請假
    Given 小明請假 12/16 09:00～12/18 18:00，代理人阿華
    And 小傑請假 12/17 09:00～11:00，代理人大衛
    Then 請假顯示「小明 全天 代理 阿華」「小傑 9:00–11:00 代理 大衛」

  # A-06 G-06
  Scenario: 請假來源沒設定
    Given `sources.leave` 是空字串
    Then 請假卡顯示「還沒設定資料來源」
    And 其他卡片正常顯示

  # M-04
  Scenario: 未核准的 pipeline 失敗不顯示
    Given 使用者的 MR 沒人核准、pipeline 失敗、沒有新留言
    Then 「你發的」不列這支
    And 底部顯示「另有 1 支等核准」

  # M-04 M-05
  Scenario: 核准後 pipeline 失敗
    Given 使用者的 MR 已有人核准、pipeline 失敗、也有新留言
    Then 「你發的」列一筆，紅點，顯示「已核准，但 pipeline 失敗」

  # M-01 M-06
  Scenario: 依賴升版 MR
    Given 有 7 支 依賴升版 MR，其中 1 支指定使用者為 reviewer
    Then 「等你 review」不列 依賴升版 MR
    And 底部顯示「依賴升版 7 支，可以批次處理」

  # D-09
  Scenario: 請假回來，昨天沒有紀錄
    Given 12/16 沒有任何工作紀錄，12/15 有
    Then daily 第一段標題為「12/15（二）」，內容為 12/15 的工作
    And 「今天」依 12/15 的下一步產生

  # R-03
  Scenario: 重新整理時 MR 抓不到
    Given 08:30 成功抓到 MR
    When 10:15 重新整理時 GitLab 無回應
    Then MR 卡顯示 08:30 的資料，標「抓不到，顯示 08:30 的資料」

  # S-04 S-05
  Scenario: 睡眠醒來補跑
    Given 8:30 時電腦在睡眠
    When 08:52 喚醒，每日工作補跑，服務第 3 次重試才連上
    Then 抓全部資料、產生 daily 提詞、打開 Chrome 一次
    And 當天再次執行時不再開 Chrome
```

## 6. API 與 DTO

DTO 程式檔放 `src/dto/`，開頭一行 `// 來源：docs/specs/dashboard.md §6.x`。

### 6.0 端點一覽

| 動作 | 方法與路徑 | Request | Response | 說明 |
| ---- | ---------- | ------- | -------- | ---- |
| 讀取畫面資料 | `GET /api/dashboard` | — | `DashboardResponse` | 不改變狀態 |
| 頁面開啟 | `POST /api/opened` | — | `DashboardResponse` | 依 G-04 更新基準時間 |
| 重新整理 | `POST /api/refresh` | — | `DashboardResponse` | R-02 |
| 每日工作 | `POST /api/daily-run` | — | `DailyRunResponse` | S-05，launchd 呼叫 |
| 講完了 | `POST /api/daily-done` | `DailyDoneRequest` | `DashboardResponse` | V-03 |
| 新增待辦 | `POST /api/todos` | `CreateTodoRequest` | `Todo[]` | T-01 T-02，空白回 400 |
| 更新待辦 | `PATCH /api/todos/:id` | `UpdateTodoRequest` | `Todo[]` | 找不到回 404 |
| 刪除待辦 | `DELETE /api/todos/:id` | — | `Todo[]` | 找不到回 404 |
| 開外部連結 | `POST /api/open-url` | `OpenUrlRequest` | `{ ok: true }` | S-08，非 http(s) 回 400，Origin 不符回 403 |
| 靜態頁面 | `GET /`、`/app.css`、`/app.js`、`/manifest.webmanifest`、`/icon-192.png`、`/icon-512.png` | — | 檔案 | `public/` |

### 6.1 共用

```ts
/** 每個資料來源的抓取狀態 */
export type SourceStatus = {
  /** 最近一次抓取是否成功 */
  ok: boolean;
  /** 最後一次成功的時間（ISO 8601）；從沒成功過為 null */
  updatedAt: string | null;
  /** 失敗原因（使用者看得懂的中文）；成功時為 null */
  error: string | null;
};
```

### 6.2 畫面資料

```ts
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
```

### 6.3 時程

```ts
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
```

### 6.4 daily 提詞

```ts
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
```

### 6.5 午餐、請假、MR、公司消息

```ts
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
```

### 6.6 待辦

```ts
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
```

## 7. 測試對應（TDD）

測試用 `node --test`（不用 Jest），測試檔在 `test/*.test.ts`，命名：中文敘述、`[規則編號]` 開頭，日期以 `MOCK_TODAY = '2026-12-17'` 為準。

| 測試對象 | 類型 | 覆蓋規則 |
| -------- | ---- | -------- |
| `src/calendar.ts` | 純函式 | G-02 G-03 H-02 H-04～H-07 D-02 |
| `src/sources/lunch.ts` | 純函式（`examples/`） | L-01～L-06 |
| `src/sources/json-source.ts` | 注入假 fetch | P-01 P-02 |
| `src/demo.ts` | 暫存資料夾 | P-04 |
| `src/refresh.ts`（午餐） | 注入假來源 | L-01 L-06（isToday） |
| `src/sources/news.ts` | 純函式（`examples/`） | N-01 G-03 P-02 |
| `src/sources/leave.ts` | 純函式（`examples/`） | A-01～A-05 P-02 |
| `src/sources/gitlab.ts` | 純函式（假資料） | M-01～M-08 |
| `src/sources/claude-mem.ts` | 純函式（暫存 SQLite） | D-05 D-06 |
| `src/daily.ts` | 純函式＋注入假 exec | D-03 D-04 D-06～D-09 G-09 |
| `src/state.ts` | 純函式（暫存資料夾） | G-04 V-03 |
| `src/todos.ts` | 純函式（暫存資料夾） | T-01～T-04 |
| `src/refresh.ts` | 注入假來源 | G-06 R-02 R-03 S-07 D-07 |
| `src/server.ts` | HTTP（隨機埠） | S-01 S-08 §6.0 |
| `scripts/daily-job.ts` | 注入假 fetch／exec／sleep | S-04～S-06 |
| `public/` | 瀏覽器手動驗證（1900×1000 截圖對照設計圖） | U-01～U-05 H-01 W-01～W-04 V-01～V-05 D-01 T-05 T-06 R-01 R-05 W-05 L-01 分頁切換 L-06 L-07 懸浮視窗 L-08 固定高度 |

## 8. 決議與待確認事項

### 8.1 已決議

| 編號 | 議題 | 決議（含日期） | 影響規則 |
| ---- | ---- | -------------- | -------- |
| Q-01 | 做法 | 本機 Node 服務＋launchd；前端純 HTML，不用 Angular（2026-12-17） | §3 |
| Q-02 | daily 形式 | 口頭站立，不需要複製、勾選（2026-12-17） | D-04 |
| Q-03 | daily 範圍 | 包含沒有 commit 的工作；全部讀但只挑工作相關（2026-12-17） | D-05 D-06 |
| Q-04 | daily 收合 | 全部展開不收合（2026-12-17） | D-02 |
| Q-05 | 自動切換 | daily 9:40，10:00 自動切白天模式（2026-12-17） | V-02 D-01 |
| Q-06 | 請假欄位 | 只留人、時間（整天寫「全天」）、代理（2026-12-17） | A-02 A-03 |
| Q-07 | pipeline | 沒核准一定失敗，不顯示；核准後還失敗才標（2026-12-17） | M-04 |
| Q-08 | 開機方式 | 平常睡眠、週五關機；交給 launchd 排程，不做輪詢（2026-12-17） | S-02 S-03 |
| Q-09 | 視覺 | 白色卡片、無漸層、彩色圖示方塊、天氣放頁首（2026-12-17） | U-01～U-05 H-01 |
| Q-10 | 不做的功能 | 行事曆、信件、小工具（2026-12-17） | §1 |
| Q-11 | 程式語言 | TypeScript，以 Node 24 直接執行（type stripping），不需要編譯；DTO 才能用比對腳本檢查（2026-12-17） | §6 §7 |
| Q-12 | 待辦刪除方式 | 滑過出現刪除鈕，按了直接刪、不跳確認（2026-12-17） | T-01 |
| Q-13 | 公司消息顯示幾則 | 最多 8 則，兩欄各 4，新的優先（2026-12-17） | N-01 |
| Q-14 | 昨天沒有任何工作紀錄 | 往前找最近一個有紀錄的工作日，標出日期（2026-12-17） | D-02 D-03 D-09 |
| Q-15 | 天氣完全抓不到 | 頁首天氣那段整段不顯示（2026-12-17） | W-04 |
| Q-16 | 公司內部來源 | 改成固定格式的 JSON 來源，任何團隊都能自己轉接；沒設定時用展示模式（2026-12-23） | P-01～P-04 |
| Q-17 | 消息新舊判斷 | 來源沒有發布時間，改以第一次看到的時間判斷（2026-12-17） | N-02 |
| Q-18 | daily 第一段標題 | DTO 加 `yesterdayLabel`，由後端依假日判斷（2026-12-17） | D-09 §6.4 |
| Q-19 | 午餐可看別天 | 改成週一到週五分頁切換、預設今天，另有「看全部」懸浮視窗列整週（2026-12-17） | L-01 L-05～L-07 §6.5 |
| Q-20 | 卡片捲軸 | 放得下就不顯示捲軸；請假、MR、待辦、daily 太多時在卡片內捲動，用細捲軸，整頁不捲。午餐／請假那欄至少 320px，請假一人一行（2026-12-23 修訂） | §3.0 U |
| Q-22 | 連結用哪個瀏覽器開 | Daybreak 裡點連結改用系統預設瀏覽器（2026-12-17） | S-08 |
| Q-23 | 自動重新整理 | 要自動更新、不用太快（2026-12-17）；每 30 分鐘、只在上班時間且視窗看得到時跑。Q-08 的「不輪詢」指每日工作的排程，頁面開著時的低頻更新不衝突 | R-05 §6.2 |
| Q-24 | 副食要不要顯示 | 要，卡片與「看全部」表格都列，放最上面、照原始菜單順序（2026-12-21） | L-02 |
| Q-21 | 開啟方式 | 用 Chrome「安裝為應用程式」裝成 `Daybreak`（`public/manifest.webmanifest`＋圖示），每日工作優先開它（2026-12-17） | S-05 |

### 8.2 待確認

| 編號 | 議題 | 現況與建議 | 影響規則 |
| ---- | ---- | ---------- | -------- |
