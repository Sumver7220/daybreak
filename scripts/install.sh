#!/bin/bash
# 安裝 launchd LaunchAgent（S-02、S-03）。重複執行會先卸載再重新載入。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NODE="$(command -v node)"
LOGS="$HOME/Library/Logs/daybreak"
AGENTS="$HOME/Library/LaunchAgents"
UID_NUM="$(id -u)"
# launchd 環境沒有 shell 的 PATH；glab、claude 都要找得到
EXTRA=""
for c in glab claude; do
  p="$(command -v "$c" 2>/dev/null || true)"
  case "$p" in /*) EXTRA="$EXTRA$(dirname "$p"):";; esac
done
PATH_VALUE="$(dirname "$NODE"):$EXTRA$HOME/.local/bin:$HOME/.claude/local:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
FETCH_TIME="$(cd "$ROOT" && "$NODE" -e "import('./src/config.ts').then(m=>console.log(m.loadConfig().fetchTime))")"
HOUR="$((10#${FETCH_TIME%%:*}))"
MINUTE="$((10#${FETCH_TIME##*:}))"

mkdir -p "$LOGS" "$AGENTS"
for name in server daily; do
  label="dev.daybreak.$name"
  dest="$AGENTS/$label.plist"
  launchctl bootout "gui/$UID_NUM/$label" 2>/dev/null || true
  sed -e "s#__NODE__#$NODE#g" -e "s#__ROOT__#$ROOT#g" -e "s#__LOGS__#$LOGS#g" -e "s#__PATH__#$PATH_VALUE#g" \
      -e "s#__HOUR__#$HOUR#g" -e "s#__MINUTE__#$MINUTE#g" \
      "$ROOT/launchd/$label.plist.tmpl" > "$dest"
  plutil -lint "$dest" >/dev/null
  [ "$name" = daily ] && sleep 2   # 讓服務先起來
  launchctl bootstrap "gui/$UID_NUM" "$dest"
  echo "已載入 $label"
done

echo "完成。紀錄檔在 $LOGS"
