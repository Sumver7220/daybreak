# 資料來源格式

午餐、請假、消息這三張卡片，每個團隊的來源都不一樣。Daybreak 只認固定格式的 JSON，你把自己的資料轉成這個格式就能接上。

在 `config.json` 指定，可以是網址，也可以是本機檔案：

```json
{
  "sources": {
    "lunch": "~/daybreak-data/lunch.json",
    "leave": "http://127.0.0.1:8000/leave",
    "news": ""
  }
}
```

空字串代表不用，那張卡片會顯示「還沒設定資料來源」，其他卡片不受影響。三種格式的完整範例在 [`examples/`](../examples)。

## 午餐

```json
{ "days": [{ "date": "2026-12-17", "rows": [{ "category": "主菜", "dishes": ["三杯雞"] }] }] }
```

只會顯示今天所在那週的週一到週五。`category` 是 `主菜` 時會放大顯示。

## 請假

```json
{ "leaves": [{ "name": "小明", "from": "2026-12-17 09:00", "to": "2026-12-17 11:00", "agent": "阿華" }] }
```

時間是台北時間。`agent`（代理人）可以省略。

## 消息

```json
{
  "items": [{ "kind": "notice", "title": "系統維護通知", "date": "2026-12-16", "url": "https://example.com/1" }],
  "holidays": ["2026-12-31"]
}
```

`kind` 是 `notice`（公告）或 `forum`（討論）。`url` 只接受 http 和 https。`holidays` 可以省略，是公司自己多放的假，算剩餘工作天時會扣掉。

## 來源需要登入怎麼辦

Daybreak 不處理帳密。寫一支小程式登入、抓資料、轉成上面的格式，再存成檔案或開一個本機網址給它讀。帳密請放在系統的鑰匙圈，不要寫進檔案。
