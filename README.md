# Daybreak

自己上班用的小 dashboard。每天早上到公司要分頭看 daily 內容、待辦、MR、午餐和誰請假，乾脆做成一頁，早上自動打開。

這是照我自己的習慣做的個人專案，放上來當作紀錄，沒有打算做成通用工具，也不提供支援。

![早上版面：daily 提詞為主](docs/screenshot.png)

![白天版面：待辦和 MR 為主](docs/screenshot-day.png)

<sub>這個版本拿掉了公司相關的部分，畫面裡的人名、專案和內容都是虛構的。</sub>

## 做了什麼

- **daily 提詞**：用 GitLab 活動和 [claude-mem](https://github.com/thedotmack/claude-mem) 的紀錄，請 Claude Code 整理出昨天做了什麼、今天要做什麼。
- **Merge Request**：只列需要我處理的，機器人的升版 MR 只顯示數量。
- **兩種版面**：daily 講完按一下，就換成待辦和 MR 為主。
- **待辦**：daily 的「今天要做」會自動帶進來。
- **專案時程**：還剩幾個工作天，會扣掉國定假日。
- **午餐、請假、消息、天氣**：每天都會看的雜事。

## 怎麼做的

```
launchd（每天 8:30）─▶ 本機服務 127.0.0.1 ─▶ GitLab／JSON 來源／假日／claude -p
                           │                          │
瀏覽器 ◀── /api/dashboard ──┴──── data/*.json 快取 ◀────┘
```

- Node 24 直接執行 TypeScript，前端是原生 HTML、CSS、JavaScript，沒有執行期相依套件，也不用編譯。
- 先寫[規格](docs/specs/dashboard.md)再開發，每條規則有編號（例如 `M-04`），測試和程式註解用同一個編號對照。
- 某個來源抓不到時，只有那張卡片顯示上次的資料，其他不受影響。
- 服務只綁定 `127.0.0.1`，資料都留在本機的 `data/`。例外是 daily 提詞會把工作摘要送到自己的 Claude 帳號整理，天氣會向 [Open-Meteo](https://open-meteo.com/) 查詢，允許定位時會送出約略座標。

## 跑起來看看

需要 Node.js 24 以上和 pnpm。展示模式用的是假資料，不需要任何帳號。

```bash
pnpm install
pnpm demo
```

打開 http://127.0.0.1:4680/ 。

<details>
<summary>給自己的備忘：接真實資料、測試</summary>

```bash
bash setup.sh                # 設定並安裝背景服務（macOS，資料夾不要放桌面、文件、下載）
pnpm check                   # 看每個來源的狀態
bash scripts/uninstall.sh    # 移除背景服務
pnpm test
pnpm typecheck
```

MR 需要登入過的 `glab`，daily 提詞需要 Claude Code，自動開畫面需要 Chrome。午餐、請假、消息的格式見[資料來源格式](docs/data-sources.md)。

</details>
