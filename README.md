# Daybreak

每天早上自動打開的工作晨報，把開工前要看的東西放在同一頁。

*A local-first morning dashboard for developers: standup notes, todos, merge requests, lunch, leave, news, weather and a project timeline. TypeScript on Node 24, no runtime dependencies. UI in Traditional Chinese.*

![早上版面：daily 提詞為主](docs/screenshot.png)

![白天版面：待辦和 MR 為主](docs/screenshot-day.png)

<sub>畫面裡的人名、專案和內容都是虛構的。</sub>

## 先看看

需要 Node.js 24 以上和 pnpm。

```bash
pnpm install
pnpm demo
```

打開 http://127.0.0.1:4680/ 。展示模式不需要任何帳號，也不會讀你電腦上的資料。

## 功能

- **daily 提詞**：從 GitLab 活動和 [claude-mem](https://github.com/thedotmack/claude-mem) 的紀錄，用 Claude Code 整理出「昨天做了什麼、今天要做什麼」。上一個工作日沒紀錄，會自動往前找。
- **Merge Request**：只列要你處理的，也就是等你 review、有新留言、核准後 pipeline 卻失敗的。機器人的升版 MR 只顯示數量。
- **早上／白天兩種版面**：daily 講完按一下，版面就換成待辦和 MR 為主。
- **待辦**：daily 的「今天要做」會自動帶進來，完成的隔天清掉。
- **專案時程**：開發、QA、緩衝三段，顯示還有幾個工作天，會扣掉台灣的國定假日。
- **午餐、請假、消息**：接自己團隊的資料，見 [資料來源格式](docs/data-sources.md)。
- **某個來源掛掉不影響其他卡片**：顯示上次的資料並標出時間。

## 用自己的資料（macOS）

```bash
bash setup.sh
```

精靈會問設定、寫入 `config.json`，並安裝每天自動執行的背景服務。資料夾不要放在桌面、文件或下載，macOS 會擋背景服務讀取。

| 功能 | 需要 |
| --- | --- |
| MR、GitLab 活動 | [`glab`](https://gitlab.com/gitlab-org/cli)，並執行過 `glab auth login` |
| daily 提詞 | Claude Code；claude-mem 選用 |
| 早上自動打開畫面 | Google Chrome |

都不是必要的，缺哪個就只有那張卡片沒資料。用 `pnpm check` 可以看每一項的狀態，`bash scripts/uninstall.sh` 移除背景服務。

## 架構

```
launchd（每天 8:30）─▶ 本機服務 127.0.0.1 ─▶ GitLab／JSON 來源／假日／claude -p
                           │                          │
瀏覽器 ◀── /api/dashboard ──┴──── data/*.json 快取 ◀────┘
```

- **沒有執行期相依套件，也不需要編譯**：Node 24 直接執行 TypeScript，前端是原生 HTML、CSS、JavaScript。
- **規格驅動**：每條規則有編號（例如 `M-04`），[規格](docs/specs/dashboard.md)、測試名稱和程式註解用同一個編號互相對照。
- **來源可替換**：抓資料的函式都由外部注入，展示模式和測試用的就是同一個介面。

## 隱私與安全

- 服務只綁定 `127.0.0.1`，並檢查 `Host`，其他網站無法讀取。
- 資料存在本機的 `data/`，這個資料夾和 `config.json` 都不進版控。
- 使用 daily 提詞時，工作摘要會送到你自己的 Claude 帳號整理。
- 天氣由瀏覽器直接查 [Open-Meteo](https://open-meteo.com/)，同意定位時會送出約略座標。

## 開發

```bash
pnpm test
pnpm typecheck
```
