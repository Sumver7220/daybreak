#!/bin/bash
# 移除 launchd LaunchAgent
set -uo pipefail
for name in server daily; do
  label="dev.daybreak.$name"
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null && echo "已卸載 $label"
  rm -f "$HOME/Library/LaunchAgents/$label.plist"
done
