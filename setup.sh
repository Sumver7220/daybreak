#!/bin/bash
# Daybreak 設定精靈：檢查環境 → 裝套件 → 問設定 → 安裝背景服務。
# 可以重複執行，之前的設定會當成預設值。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd -P)"
cd "$ROOT"
export PATH="$PATH:$HOME/.local/bin:$HOME/.claude/local:/opt/homebrew/bin:/usr/local/bin"

stop() { echo; echo "✗ $1"; exit 1; }
step() { echo; echo "── $1"; }

step "1/4 檢查環境"
[ "$(uname)" = Darwin ] || stop "Daybreak 只支援 macOS。"
case "$ROOT/" in
  "$HOME/Desktop/"*|"$HOME/Documents/"*|"$HOME/Downloads/"*|"$HOME/Library/Mobile Documents/"*)
    stop "資料夾不能放在桌面、文件、下載或 iCloud，macOS 會擋背景服務讀取。
  請先搬到家目錄再執行：
    mv \"$ROOT\" ~/daybreak
    bash ~/daybreak/setup.sh";;
esac
command -v node >/dev/null || stop "找不到 Node.js，請先安裝 24 以上的版本（brew install node）。"
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 24 ] || stop "Node.js 版本是 $(node -v)，需要 24 以上。"
command -v pnpm >/dev/null || stop "找不到 pnpm，請先安裝（brew install pnpm）。"
echo "✓ macOS、Node $(node -v)、pnpm $(pnpm -v)"
[ -d "/Applications/Google Chrome.app" ] || echo "! 找不到 Google Chrome：每天早上不會自動打開畫面"
command -v glab >/dev/null || echo "! 找不到 glab：MR 卡片會抓不到（之後 brew install glab 再重跑一次）"
command -v claude >/dev/null || echo "! 找不到 claude：不會產生 daily 提詞（其他卡片不受影響）"

step "2/4 安裝套件"
pnpm install --frozen-lockfile

step "3/4 設定（直接按 Enter 用括號裡的值）"
node scripts/configure.ts

step "4/4 安裝背景服務"
bash scripts/install.sh

echo
echo "正在抓第一次資料，大約一分鐘…"
node scripts/doctor.ts --fetch || true
URL="$(node -e "import('./src/config.ts').then(m=>console.log('http://127.0.0.1:'+m.loadConfig().port+'/'))")"
echo
echo "完成。畫面在 $URL"
echo "想變成獨立 app：用 Chrome 打開上面的網址 → 右上角 ⋮ → 投放、儲存及分享 → 安裝網頁為應用程式"
[ -d "/Applications/Google Chrome.app" ] && open -a "Google Chrome" "$URL" || true
